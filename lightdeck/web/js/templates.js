// LightDeck Console – Projekt-Vorlagen: „📤 Als Vorlage exportieren“ (Datei oder Link mit QR-Code) und „📥 Vorlage verwenden“
// (neues Projekt oder ins laufende, je Lampe zuordnen). Neue Datei für LightDeck Console (Apache-2.0).
// Server: lightdeck/server/ldcapi_template.cpp (project.template.export/read/unshare), Übernehmen über den Teil-Import
// (project.merge mit fixtureMap, fixtureConvert, omitFixtures – ldcapi_merge.cpp, ldcfxconvert.cpp), Zurücknehmen wie dort.
import { t, tn, tServer, locale } from './i18n.js';
import { uiConfirm } from './uidialog.js';
import { uiSelect } from './uiselect.js';
import { candidateUrls, qrSvg } from './connect.js';
import { renderSnapshot } from './aiview.js';

const MAX_FILE = 2.8 * 1024 * 1024;   // wie der Server (kMaxZip, Base64 passt in eine WebSocket-Nachricht)
const CAP_NAMES = () => ({ dimmer: t('Dimmer'), rgb: t('RGB'), cmy: t('CMY'), white: t('Weiß'), amber: t('Bernstein'), uv: t('UV'),
  wheel: t('Farbrad'), ct: t('Farbtemperatur'), pan: t('Pan'), tilt: t('Tilt'), shutter: t('Shutter'), beam: t('Zoom/Fokus'), gobo: t('Gobo') });

const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
function downloadB64(data, name) {
  const bin = atob(data), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([u], { type: 'application/zip' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Raumbild verkleinert als JPEG (Vorschau der Vorlage) */
async function previewImage(st) {
  try {
    const big = renderSnapshot(st, { camera: 'front', live: true });
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = big; });
    const c = document.createElement('canvas'); c.width = 480; c.height = 300;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } catch { return ''; }
}

/** @param {{api, st, esc, banner, canSetup, askLogin}} ctx */
export function mountTemplates(ctx) {
  const { api, st, esc, banner } = ctx;

  // ------------------------------------------------------------------ Exportieren
  const ex = document.createElement('dialog');
  ex.id = 'dlgTplExport'; ex.className = 'impdef tpldlg'; ex.dataset.ac = 'sys';
  document.body.append(ex);
  let share = null, urls = [], addr = 0, preview = '';
  const shareUrl = () => (share ? (urls[addr]?.url || `${location.origin}/app/`).replace(/\/app\/?$/, '') + share.path : '');

  function renderExport(info) {
    ex.innerHTML = `<form method="dialog"><h2>📤 ${esc(t('Als Vorlage exportieren'))}</h2>
      <p class="muted small">${esc(t('Eine Vorlage enthält Szenen, Abläufe, Lieder, Layouts, Pläne und den Raum – zum Weitergeben an eine andere Gemeinde oder ein anderes Pult. Dort werden die Lampen den eigenen zugeordnet.'))}</p>
      <div class="tplform">
        <label>${esc(t('Titel'))} <input data-tt maxlength="120" required value="${esc(info?.name || '')}"></label>
        <label>${esc(t('Beschreibung'))} <textarea data-td maxlength="2000" rows="3" placeholder="${esc(t('Wofür ist die Vorlage? Welche Lampen braucht sie?'))}"></textarea></label>
        <label>${esc(t('Gemeinde / Autor (optional)'))} <input data-ta maxlength="120" value="${esc(localStorage.getItem('ldc.tpl.author') || '')}"></label>
        <label class="check"><input type="checkbox" data-tp checked> ${esc(t('Raumbild als Vorschau mitgeben'))}</label>
        <div class="tplprev" data-tpimg></div>
      </div>
      <p class="small muted">${esc(t('Nicht enthalten: Ausgänge und Anschlüsse, Smart Home, Fernbedienungen, Bediener-Freigaben, Zugänge, PINs und Schlüssel, Sicherungen, Versionen, HTTPS, Skripte, Audio und Video sowie die Besetzung der Lieder.'))}</p>
      <div data-share></div>
      <div class="row wrap end"><button type="button" class="primary" data-tdl>⬇ ${esc(t('Vorlage herunterladen'))}</button>
        <button type="button" data-tsh>🔗 ${esc(t('Als Link teilen (QR-Code)'))}</button><span class="grow"></span><button value="ok">${esc(t('Schließen'))}</button></div></form>`;
    showPreview();
  }
  function showPreview() {
    const box = ex.querySelector('[data-tpimg]');
    if (box) box.innerHTML = ex.querySelector('[data-tp]')?.checked && preview ? `<img src="${preview}" alt="${esc(t('Vorschau'))}">` : '';
  }
  function renderShare() {
    const box = ex.querySelector('[data-share]');
    if (!box) return;
    if (!share) { box.innerHTML = ''; return; }
    const url = shareUrl();
    box.innerHTML = `<section class="rmfresh tplshare"><div class="rmfreshgrid"><div class="rmqr">${qrSvg(url)}</div>
      <div class="rmfreshtext"><p class="small">${esc(t('Mit dem Handy oder Tablet scannen (gleiches Netz wie das Pult) – die Vorlage wird heruntergeladen. Der Link gilt 30 Minuten.'))}</p>
        ${urls.length > 1 ? `<label class="small">${esc(t('Adresse'))} <select data-taddr>${urls.map((u, i) => `<option value="${i}" ${i === addr ? 'selected' : ''}>${esc(u.label)} – ${esc(u.url)}</option>`).join('')}</select></label>` : ''}
        <a class="rmurl" href="${esc(url)}" translate="no" data-turl>${esc(url)}</a>
        <small class="muted">${esc(t('gilt bis {time}', { time: new Date(share.expires).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }))}</small>
        <div class="row wrap"><button type="button" data-tcopy>📋 ${esc(t('Link kopieren'))}</button><button type="button" class="danger" data-tunshare>${esc(t('Link beenden'))}</button></div></div></div></section>`;
  }
  async function exportTemplate(doShare) {
    const title = ex.querySelector('[data-tt]').value.trim();
    if (!title) { banner(t('Bitte einen Titel eingeben.'), 'bad'); ex.querySelector('[data-tt]').focus(); return null; }
    const author = ex.querySelector('[data-ta]').value.trim();
    localStorage.setItem('ldc.tpl.author', author);
    const params = { title, description: ex.querySelector('[data-td]').value.trim(), author, share: !!doShare };
    if (ex.querySelector('[data-tp]').checked && preview) params.preview = preview;
    try { return await api.call('project.template.export', params); }
    catch (e) { banner(t('Vorlage exportieren: {error}', { error: tServer(e.message) }), 'bad'); return null; }
  }
  ex.addEventListener('click', async (e) => {
    if (e.target.closest('[data-tdl]')) {
      const r = await exportTemplate(false);
      if (r) { downloadB64(r.data, r.name); banner(t('Vorlage „{name}“ gespeichert.', { name: r.name }), '', 5000); }
      return;
    }
    if (e.target.closest('[data-tsh]')) {
      if (share) await api.call('project.template.unshare', { path: share.path }).catch(() => {});
      const r = await exportTemplate(true);
      if (r?.share) { share = r.share; renderShare(); }
      return;
    }
    if (e.target.closest('[data-tcopy]')) {
      const b = e.target.closest('[data-tcopy]');
      try { await navigator.clipboard.writeText(shareUrl()); b.textContent = t('✓ Kopiert'); } catch { b.textContent = shareUrl(); }
      return;
    }
    if (e.target.closest('[data-tunshare]')) {
      await api.call('project.template.unshare', { path: share.path }).catch(() => {});
      share = null; renderShare();
    }
  });
  ex.addEventListener('change', (e) => {
    if (e.target.matches('[data-tp]')) showPreview();
    if (e.target.matches('[data-taddr]')) { addr = Number(e.target.value) || 0; renderShare(); }
  });
  ex.addEventListener('close', () => { share = null; });   /* der Link bleibt bis zum Ablauf gültig, „Link beenden“ widerruft */

  async function openExport() {
    if (!ctx.canSetup()) { ctx.askLogin(); return; }
    share = null; preview = '';
    const info = await api.call('project.info').catch(() => ({}));
    renderExport(info);
    if (!ex.open) ex.showModal();
    try { urls = candidateUrls(location, await api.call('system.network')); } catch { urls = []; }
    addr = 0;
    preview = await previewImage(st);
    showPreview();
  }

  // ------------------------------------------------------------------ Verwenden
  const im = document.createElement('dialog');
  im.id = 'dlgTplImport'; im.className = 'impdef pmerge tpldlg'; im.dataset.ac = 'sys';
  document.body.append(im);
  let tpl = null, pv = null, target = 'merge', choice = new Map(), own = [], last = null, step = 1;
  const admin = () => api.can?.('admin') ?? true;

  function capsText(list) { const n = CAP_NAMES(); return (list || []).map((c) => n[c] || c).join(', '); }
  /** Vorschlag je Lampe: gleicher Typ, sonst ähnlichste; jede vorhandene Lampe nur einmal */
  function suggest() {
    choice = new Map();
    const used = new Set();
    for (const f of pv.fixtures) {
      if (target === 'new') { choice.set(f.id, 'new'); continue; }
      const same = (f.compatible || []).find((c) => c.same && !used.has(c.id));
      const near = (f.compatible || []).find((c) => !used.has(c.id));
      const pick = same || near;
      if (pick) { used.add(pick.id); choice.set(f.id, pick.id); } else choice.set(f.id, 'new');
    }
  }
  function hintFor(f, c) {
    if (c === 'new') return t('neu: {type}, nächste freie Adresse', { type: `${f.manufacturer || ''} ${f.model || ''}`.trim() || t('Generic') });
    if (c === 'omit') return t('Werte dieser Lampe fallen weg');
    const m = (f.compatible || []).find((x) => x.id === c);
    if (m?.same) return t('gleicher Typ – Werte werden übernommen');
    const parts = [m?.colour === 'converted' ? t('Farbe wird umgerechnet') : m?.colour === 'direct' ? t('Farbe direkt') : t('Werte werden nach Bedeutung umgerechnet')];
    if (m?.missing?.length) parts.push(t('fehlt: {list}', { list: capsText(m.missing) }));
    if (!m) parts.push(t('anderer Typ'));
    return parts.join(' · ');
  }
  function rowHtml(f) {
    const c = choice.get(f.id), compatible = f.compatible || [], ids = new Set(compatible.map((x) => x.id));
    const opt = (v, label) => `<option value="${v}" ${String(c) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
    const where = (x) => t('U{u} · DMX {a}', { u: x.universe, a: x.address });
    return `<li data-tfx="${f.id}"><div class="tplrow"><div class="grow"><b translate="no">${esc(f.name)}</b>
        <small class="muted" translate="no">${esc(`${f.manufacturer || ''} ${f.model || ''}`.trim())}</small>
        <small class="muted">${esc(capsText(f.caps))}</small></div>
      <select data-tmap aria-label="${esc(t('Zuordnung für {name}', { name: f.name }))}">
        ${opt('new', t('＋ neu anlegen (Typ der Vorlage, Adresse automatisch)'))}${opt('omit', t('✕ weglassen'))}
        ${compatible.length ? `<optgroup label="${esc(t('Passend'))}">${compatible.map((x) => opt(x.id, `${x.same ? '✓' : '≈'} ${x.name} (${where(x)})`)).join('')}</optgroup>` : ''}
        ${own.filter((x) => !ids.has(x.id)).length ? `<optgroup label="${esc(t('Andere Lampen'))}">${own.filter((x) => !ids.has(x.id)).map((x) => opt(x.id, `${x.name} (${where(x)})`)).join('')}</optgroup>` : ''}
      </select></div><small class="muted tplhint" data-thint>${esc(hintFor(f, c))}</small></li>`;
  }
  function counts() {
    const v = [...choice.values()];
    return { neu: v.filter((x) => x === 'new').length, omit: v.filter((x) => x === 'omit').length,
      same: pv.fixtures.filter((f) => (f.compatible || []).some((c) => c.id === choice.get(f.id) && c.same)).length,
      conv: pv.fixtures.filter((f) => typeof choice.get(f.id) === 'number' && !(f.compatible || []).some((c) => c.id === choice.get(f.id) && c.same)).length };
  }
  function render() {
    const foot = (btns) => `<div class="row end wrap pmfoot"><span class="muted small grow" data-tsum></span>${btns}<button type="button" data-tclose>${esc(t('Schließen'))}</button></div>`;
    if (step === 1) {
      im.innerHTML = `<h2>📥 ${esc(t('Vorlage verwenden'))}</h2>
        <p class="muted small">${esc(t('Eine Vorlage (.ldctemplate) von einer anderen Gemeinde oder einem anderen Pult laden. Danach ordnest du ihre Lampen deinen eigenen zu.'))}</p>
        <div class="dropzone" data-tdrop tabindex="0" role="button" aria-label="${esc(t('Datei hierher ziehen oder antippen zum Auswählen'))}">
          <b>${esc(t('Vorlage hierher ziehen'))}</b><span class="muted small">${esc(t('oder'))}</span><button type="button" class="primary" data-tpick>${esc(t('📂 Datei auswählen …'))}</button></div>
        <input type="file" data-tfile accept=".ldctemplate,.zip,application/zip" hidden>
        ${foot('')}`;
      return;
    }
    if (step === 2) {
      const m = tpl.meta;
      im.innerHTML = `<h2>📥 ${esc(m.title)}</h2>
        <div class="tplcard">${tpl.preview ? `<img src="${esc(tpl.preview)}" alt="${esc(t('Vorschau'))}">` : ''}
          <div><p class="small">${esc(m.description || '')}</p>
          <p class="small muted">${esc([m.author, m.created ? new Date(m.created).toLocaleDateString(locale()) : ''].filter(Boolean).join(' · '))}</p>
          <p class="small">${esc([tn(m.fixtures, '1 Lampe', '{n} Lampen'), tn(m.functions, '1 Funktion', '{n} Funktionen'), tn(m.songs, '1 Lied', '{n} Lieder')].join(' · '))}</p>
          <ul class="small tpltypes">${(m.fixtureTypes || []).slice(0, 20).map((x) => `<li translate="no">${esc(`${x.count}× ${x.manufacturer} ${x.model}${x.mode ? ` (${x.mode})` : ''}`)}</li>`).join('')}</ul></div></div>
        <fieldset class="tpltarget"><legend>${esc(t('Wohin?'))}</legend>
          <label class="check"><input type="radio" name="tpltarget" value="merge" ${target === 'merge' ? 'checked' : ''}> ${esc(t('Ins laufende Projekt übernehmen'))}</label>
          <label class="check"><input type="radio" name="tpltarget" value="new" ${target === 'new' ? 'checked' : ''} ${admin() ? '' : 'disabled'}> ${esc(t('Als neues Projekt beginnen (das laufende wird geschlossen)'))}</label></fieldset>
        ${foot(`<button type="button" data-tback>${esc(t('‹ Zurück'))}</button><button type="button" class="primary" data-tnext>${esc(t('Weiter ›'))}</button>`)}`;
      return;
    }
    if (step === 3) {
      im.innerHTML = `<h2>📥 ${esc(t('Lampen zuordnen'))}</h2>
        <p class="muted small">${esc(t('Je Lampe der Vorlage: eine eigene Lampe benutzen, neu anlegen oder weglassen. Bei anderem Typ rechnet LightDeck Farben, Dimmer und Bewegung um.'))}</p>
        <div class="row wrap"><button type="button" data-tbulk="suggest">${esc(t('Vorschläge'))}</button><button type="button" data-tbulk="new">${esc(t('Alle neu anlegen'))}</button></div>
        <ul class="tplmap" data-tlist>${pv.fixtures.map(rowHtml).join('')}</ul>
        ${foot(`<button type="button" data-tback>${esc(t('‹ Zurück'))}</button><button type="button" class="primary" data-tnext>${esc(t('Weiter ›'))}</button>`)}`;
      for (const sel of im.querySelectorAll('select[data-tmap]')) uiSelect(sel, { title: sel.getAttribute('aria-label'), acOf: () => 'room' });
      updateSum();
      return;
    }
    if (step === 4) {
      const c = counts(), ex = pv.extra || {};
      const fnCount = (pv.functions || []).length;
      im.innerHTML = `<h2>📥 ${esc(t('Zusammenfassung'))}</h2>
        <ul class="impres">
          <li>${esc(t('Ziel: {target}', { target: target === 'new' ? t('neues Projekt') : t('laufendes Projekt') }))}</li>
          <li>${esc(tn(c.same, '1 Lampe gleichen Typs wird benutzt', '{n} Lampen gleichen Typs werden benutzt'))}</li>
          <li>${esc(tn(c.conv, '1 Lampe anderen Typs (Werte umgerechnet)', '{n} Lampen anderen Typs (Werte umgerechnet)'))}</li>
          <li>${esc(tn(c.neu, '1 Lampe wird neu angelegt', '{n} Lampen werden neu angelegt'))}</li>
          ${c.omit ? `<li class="warn">${esc(tn(c.omit, '1 Lampe wird weggelassen', '{n} Lampen werden weggelassen'))}</li>` : ''}
          <li>${esc([tn(fnCount, '1 Funktion', '{n} Funktionen'), tn((ex.songs || []).length, '1 Lied', '{n} Lieder'), tn((ex.layouts || []).length, '1 Layout', '{n} Layouts'), tn((ex.plans || []).length, '1 Plan', '{n} Pläne')].join(' · '))}</li>
        </ul>
        <p class="small muted">${esc(t('Gleiche Namen bekommen „ (2)“. Danach lässt sich alles mit „↶ Übernahme zurücknehmen“ in einem Schritt rückgängig machen.'))}</p>
        ${foot(`<button type="button" data-tback>${esc(t('‹ Zurück'))}</button><button type="button" class="primary" data-tgo>${esc(t('Übernehmen'))}</button>`)}`;
      return;
    }
    // Schritt 5: Ergebnis
    im.innerHTML = `<h2>📥 ${esc(t('Vorlage übernommen'))}</h2><ul class="impres" data-tres></ul>
      ${foot(`<button type="button" data-trevert>${esc(t('↶ Übernahme zurücknehmen'))}</button>`)}`;
  }
  function updateSum() {
    const s = im.querySelector('[data-tsum]'); if (!s || !pv) return;
    const c = counts();
    s.textContent = [tn(c.same + c.conv, '1 zugeordnet', '{n} zugeordnet'), tn(c.neu, '1 neu', '{n} neu'), c.omit ? tn(c.omit, '1 weggelassen', '{n} weggelassen') : ''].filter(Boolean).join(' · ');
  }

  async function load(file) {
    if (!file) return;
    if (file.size > MAX_FILE) { banner(t('„{name}“ ist zu groß (höchstens 2,8 MB).', { name: file.name }), 'bad'); return; }
    const zone = im.querySelector('[data-tdrop]'); zone?.classList.add('busy');
    try {
      tpl = await api.call('project.template.read', { data: b64(await file.arrayBuffer()) });
      target = 'merge'; step = 2; render();
    } catch (err) { banner(t('Vorlage lesen: {error}', { error: tServer(err.message) }), 'bad'); }
    finally { zone?.classList.remove('busy'); }
  }
  async function toMapping() {
    if (target === 'new') {
      if (!(await uiConfirm(t('Neues Projekt aus der Vorlage beginnen?\nDas laufende Projekt wird geschlossen – nicht gespeicherte Änderungen gehen verloren.'), { danger: true, ok: t('Neu beginnen') }))) return;
      try { await api.call('project.new'); } catch (e) { banner(tServer(e.message), 'bad'); return; }
    }
    try {
      [pv, own] = await Promise.all([api.call('project.merge.preview', { xml: tpl.xml, compatible: true, template: true }), api.call('fixture.list')]);
      own = (own || []).slice().sort((a, b) => a.universe - b.universe || a.address - b.address);
      for (const n of pv.notes || []) banner(tServer(n), 'bad');
      suggest(); step = 3; render();
    } catch (e) { banner(t('Vorlage lesen: {error}', { error: tServer(e.message) }), 'bad'); }
  }
  async function go() {
    const params = { xml: tpl.xml, template: true, templateTitle: tpl.meta.title, extra: {}, names: {}, fixtureMap: {}, fixtureConvert: {}, omitFixtures: [],
      installDefinitions: admin() ? (pv.definitions || []).filter((d) => !d.inLibrary).map((d) => `${d.manufacturer}\n${d.model}`) : false };
    params.fixtures = pv.fixtures.map((f) => f.id);
    for (const k of ['groups', 'channelGroups', 'palettes', 'functions']) params[k] = (pv[k] || []).map((x) => x.id);
    for (const k of ['songs', 'layouts', 'plans', 'room', 'audioTriggers']) params.extra[k] = (pv.extra?.[k] || []).map((x) => x.id);
    for (const f of pv.fixtures) {
      const c = choice.get(f.id);
      if (c === 'omit') params.omitFixtures.push(f.id);
      else if (typeof c === 'number') {
        const same = (f.compatible || []).some((x) => x.id === c && x.same);
        (same ? params.fixtureMap : params.fixtureConvert)[f.id] = c;
      }
    }
    const btn = im.querySelector('[data-tgo]'); if (btn) btn.disabled = true;
    try {
      last = await api.call('project.merge', params);
      step = 5; render();
      const made = (k) => (last[k] || []).filter((x) => !x.reused && !x.mode).length;
      const lines = [t('Übernommen: {list}.', { list: [tn(made('fixtures'), '1 Lampe', '{n} Lampen'), tn(made('functions'), '1 Funktion', '{n} Funktionen'),
        tn((last.extra?.songs || []).filter((x) => x.mode === 'new').length, '1 Lied', '{n} Lieder')].join(', ') }),
      ...(last.fixtures || []).filter((x) => x.converted).map((x) => t('≈ {name}: Werte umgerechnet', { name: x.name })),
      ...(last.installedDefinitions || []).map((d) => t('Gerätetyp „{name}“ auf dem Gerät gespeichert', { name: d })), ...(last.modeNotes || []).map(tServer), ...(last.notes || []).map(tServer)];
      im.querySelector('[data-tres]').innerHTML = lines.map((l, i) => `<li class="${i ? 'muted' : ''}">${i ? '' : '<b>'}${esc(l)}${i ? '' : '</b>'}</li>`).join('');
      im.querySelector('[data-trevert]').disabled = !last.undoable && !Object.keys(last.extraBefore || {}).length;
      banner(lines[0], '', 6000);
    } catch (err) { banner(t('Übernehmen: {error}', { error: tServer(err.message) }), 'bad'); if (btn) btn.disabled = false; }
  }
  /** wie im Teil-Import: genau diesen Rückgängig-Schritt (undoGroup) und den alten Stand der LightDeck-Daten */
  async function revert() {
    if (!last) return;
    if (!(await uiConfirm(t('Die gerade übernommenen Teile wieder entfernen?'), { danger: true, ok: t('Zurücknehmen') }))) return;
    const b = im.querySelector('[data-trevert]'); b.disabled = true;
    const problems = [];
    if (last.undoable) {
      try { await api.call('project.undo', last.undoGroup ? { group: last.undoGroup } : {}); }
      catch (e) {
        if (e.code === 'conflict') { banner(t('Übernahme nicht zurückgenommen: seitdem wurde etwas anderes geändert (auch auf einem anderen Gerät). Bitte von Hand entfernen oder über ☰ › Rückgängig.'), 'bad', 10000); b.disabled = false; return; }
        problems.push(tServer(e.message));
      }
    }
    for (const [key, value] of Object.entries(last.extraBefore || {})) {
      try { await api.call('project.extra.set', { key, value, ifRev: last.extraRevs?.[key] }); }
      catch (e) { problems.push(e.code === 'conflict' ? t('„{key}“ wurde inzwischen geändert – nicht zurückgesetzt', { key }) : tServer(e.message)); }
    }
    last = null;
    banner(problems.length ? problems.join(' · ') : t('Übernahme zurückgenommen.'), problems.length ? 'bad' : '', 6000);
    im.querySelector('[data-tres]').insertAdjacentHTML('afterbegin', `<li><b>${esc(t('Übernahme zurückgenommen.'))}</b></li>`);
  }

  im.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (e.target.closest('[data-tclose]') || e.target === im) { im.close(); return; }
    if (e.target.closest('[data-tdrop]') && !b) { im.querySelector('[data-tfile]').click(); return; }
    if (!b) return;
    if (b.matches('[data-tpick]')) im.querySelector('[data-tfile]').click();
    else if (b.matches('[data-tback]')) { step = step === 4 ? 3 : step === 3 ? 2 : 1; render(); }
    else if (b.matches('[data-tnext]')) { if (step === 2) toMapping(); else { step = 4; render(); } }
    else if (b.matches('[data-tgo]')) go();
    else if (b.matches('[data-trevert]')) revert();
    else if (b.dataset.tbulk) {
      if (b.dataset.tbulk === 'new') for (const f of pv.fixtures) choice.set(f.id, 'new'); else suggest();
      render();
    }
  });
  im.addEventListener('change', (e) => {
    if (e.target.matches('[data-tfile]')) { const f = e.target.files[0]; e.target.value = ''; load(f); return; }
    if (e.target.name === 'tpltarget') { target = e.target.value; return; }
    if (e.target.matches('[data-tmap]')) {
      const li = e.target.closest('[data-tfx]'), id = Number(li.dataset.tfx), v = e.target.value;
      choice.set(id, /^\d+$/.test(v) ? Number(v) : v);
      const f = pv.fixtures.find((x) => x.id === id);
      li.querySelector('[data-thint]').textContent = hintFor(f, choice.get(id));
      updateSum();
    }
  });
  im.addEventListener('keydown', (e) => { if (e.target.matches?.('[data-tdrop]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); im.querySelector('[data-tfile]').click(); } });
  for (const ev of ['dragenter', 'dragover']) im.addEventListener(ev, (e) => { if (step === 1) { e.preventDefault(); im.querySelector('[data-tdrop]')?.classList.add('over'); } });
  im.addEventListener('dragleave', (e) => { if (!im.contains(e.relatedTarget)) im.querySelector('[data-tdrop]')?.classList.remove('over'); });
  im.addEventListener('drop', (e) => { if (step !== 1) return; e.preventDefault(); load(e.dataTransfer?.files?.[0]); });

  function openImport() {
    if (!ctx.canSetup()) { ctx.askLogin(); return; }
    tpl = null; pv = null; last = null; step = 1; render();
    if (!im.open) im.showModal();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-template]'); if (!b) return;
    e.preventDefault();
    b.dataset.template === 'export' ? openExport() : openImport();
  });
  return { openExport, openImport };
}
