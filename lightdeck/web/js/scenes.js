// LightDeck Console – Szenen einrichten: Liste, neue Szene, umbenennen, löschen, Lampen mit Reglern je Kanal, anspielen.
// Neue Datei für LightDeck Console (Apache-2.0). API: function.list, scene.get/create/values.set, function.rename/delete/start/stop.
import { ROLES } from '../sim/fixtures.js';
import { colorValues } from '../sim/functions.js';
import { mountGenerator } from './generator.js';
import { PALETTE_TYPES, paletteSummary } from './palettes.js';

const hex2 = (v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0');

/**
 * @param {{api, st, $, esc, banner}} ctx
 */
export function mountScenes(ctx) {
  const { api, st, $, esc, banner } = ctx;
  const gen = mountGenerator(ctx);
  let scenes = [];       // [{ id, name, running }]
  // läuft? – Live-Zustand der Bedienseite (per Ereignis aktuell); die Liste kann älter sein (Wettlauf beim Neuladen)
  const isOn = (id) => (st.running && id in st.running ? !!st.running[id] : !!scenes.find((s) => s.id === id)?.running);
  let current = null;    // scene.get
  let fixtures = [];     // fixture.list
  let palettes = [];     // palette.list
  let groups = [];       // group.list
  const box = $('#setupScenes');

  box.innerHTML = `
    <div class="row"><button id="scNew" class="primary">＋ Neue Szene</button><button id="scGen">✨ Generator …</button><span class="grow"></span><span id="scInfo" class="muted small"></span></div>
    <div class="scgrid">
      <ul id="scList" class="sclist" aria-label="Szenen"></ul>
      <div id="scEdit" class="scedit"><p class="muted">Links eine Szene wählen oder eine neue anlegen.</p></div>
    </div>`;

  const simFx = (fx) => st.show.fixtures.find((f) => f.qlcId === fx.id);
  /** aktuelle Farbe und Helligkeit einer Lampe in der Szene (aus Rot/Grün/Blau bzw. Dimmer) */
  function colorOf(sf, vals) {
    const idx = (role) => sf?.channels.findIndex((c) => c.role === role) ?? -1;
    const v = (role) => { const i = idx(role); return i >= 0 ? (vals.get(i) ?? 0) : null; };
    const r = v('red'), g = v('green'), b = v('blue'), d = v('dimmer');
    const rgb = r !== null && g !== null && b !== null ? [r, g, b] : null;
    const peak = rgb ? Math.max(...rgb, 1) : 255;
    // Farbe ohne Helligkeit anzeigen (heller Ton), Helligkeit über Dimmer bzw. stärksten Farbkanal
    return { hex: rgb ? '#' + rgb.map((x) => hex2(Math.round((x / peak) * 255))).join('') : '#ffffff', level: d ?? (rgb ? Math.max(...rgb) : 0),
      hasColor: !!rgb, hasDimmer: d !== null };
  }
  const chName = (fx, ch) => {
    const sf = simFx(fx);
    const c = sf?.channels?.[ch];
    if (!c || c.role === 'other') return `Kanal ${ch + 1}`;
    return (ROLES[c.role] || c.role) + (c.head ? ' ' + c.head : '');
  };

  /** Auswahl „Palette anwenden“ (leer, wenn es keine Paletten gibt) */
  const palSelect = (attr, label) => (palettes.length ? `<select ${attr} class="palsel" aria-label="${label}"><option value="">🎨 ${label} …</option>${
    palettes.map((p) => `<option value="${p.id}">${PALETTE_TYPES[p.type]?.icon || ''} ${esc(p.name)} (${esc(paletteSummary(p))})</option>`).join('')}</select>` : '');

  /** Gruppen, deren Lampen (teilweise) in der Szene sind: Farbe und Helligkeit für alle auf einmal */
  function groupRows(byFx) {
    const inScene = groups.map((g) => ({ g, ids: g.fixtures.filter((id) => byFx.has(id)) })).filter((x) => x.ids.length);
    if (!inScene.length) return '';
    return `<div class="scgroups"><span class="muted small">Gruppen in dieser Szene – Farbe und Helligkeit für alle Lampen der Gruppe:</span>${inScene.map(({ g, ids }) => {
      const sf = simFx(fixtures.find((f) => f.id === ids[0]));
      const col = colorOf(sf, byFx.get(ids[0]) || new Map());
      return `<div class="scgrp" data-grp="${g.id}"><span class="scgname"><b>${esc(g.name)}</b> <small class="muted">${ids.length} Lampen</small>
        <button type="button" class="rmgrp" data-rmgrp="${g.id}" title="Alle Lampen dieser Gruppe aus der Szene nehmen" aria-label="Gruppe ${esc(g.name)} aus der Szene nehmen">✕</button></span>
        <label>Farbe <input type="color" class="grpcolor" value="${col.hex}"></label>
        <label class="lvl">Helligkeit <input type="range" class="grplevel" min="0" max="255" value="${col.level}"><b>${Math.round(col.level / 2.55)} %</b></label></div>`;
    }).join('')}</div>`;
  }
  /** Farbe/Helligkeit einer Gruppe auf alle ihre Lampen in der Szene (und deren Regler) übertragen */
  function applyGroup(row) {
    const g = groups.find((x) => x.id === Number(row.dataset.grp)); if (!g) return;
    const hex = row.querySelector('.grpcolor').value, level = Number(row.querySelector('.grplevel').value);
    row.querySelector('.lvl b').textContent = Math.round(level / 2.55) + ' %';
    for (const id of g.fixtures) {
      const section = box.querySelector(`.scfx[data-fx="${id}"]`); if (!section) continue;
      const c = section.querySelector('.fxcolor'), l = section.querySelector('.fxlevel');
      if (c) c.value = hex; if (l) l.value = level;
      applyQuick(section);
    }
  }

  async function loadList(keep = true) {
    const [list, fx, pal, grp] = await Promise.all([api.call('function.list'), api.call('fixture.list'), api.call('palette.list').catch(() => []),
      api.call('group.list').catch(() => [])]);
    scenes = list.filter((f) => f.type === 'Scene');
    palettes = pal; groups = grp;
    fixtures = fx;
    $('#scList').innerHTML = scenes.map((s) => `<li><button data-id="${s.id}" class="${current?.id === s.id ? 'on' : ''}">${esc(s.name)}${isOn(s.id) ? ' <small>· an</small>' : ''}</button></li>`).join('')
      || '<li class="muted small">Noch keine Szenen.</li>';
    $('#scInfo').textContent = `${scenes.length} Szenen`;
    updateBlindBar();
    if (keep && current && scenes.some((s) => s.id === current.id)) await open(current.id);
    else if (current && !scenes.some((s) => s.id === current.id)) { current = null; renderEdit(); }
  }

  async function open(id) {
    try {
      const sc = await api.call('scene.get', { id });
      // eine Antwort, die älter ist als der inzwischen angezeigte Stand (eigene Änderung dazwischen), nicht übernehmen
      if (!(current && current.id === sc.id && Number.isInteger(current.rev) && sc.rev < current.rev)) current = sc;
      const d = drafts.get(current.id); if (d?.size) patchLocal(current, [...d.values()]);
    } catch (e) { banner(e.message, 'bad'); current = null; }
    for (const b of document.querySelectorAll('#scList button')) b.classList.toggle('on', Number(b.dataset.id) === id);
    renderEdit();
  }

  function renderEdit() {
    const el = $('#scEdit');
    if (!current) { el.innerHTML = '<p class="muted">Links eine Szene wählen oder eine neue anlegen.</p>'; return; }
    const running = isOn(current.id);
    const byFx = new Map();
    for (const v of current.values) { if (!byFx.has(v.fixture)) byFx.set(v.fixture, new Map()); byFx.get(v.fixture).set(v.channel, v.value); }
    for (const id of current.fixtures) if (!byFx.has(id)) byFx.set(id, new Map());
    const free = fixtures.filter((f) => !byFx.has(f.id));
    el.innerHTML = `
      <div class="row"><input id="scName" value="${esc(current.name)}" aria-label="Name der Szene" maxlength="60">
        <button id="scPlay" class="${running ? 'on' : ''}">${running ? '■ Aus' : '▶ Anspielen'}</button>
        <button id="scCapture" title="Die Werte, die gerade an die Lampen dieser Szene gehen (z. B. nach dem Einstellen mit Fadern), übernehmen">⤓ Jetzigen Stand übernehmen</button>
        <button id="scDup" title="Kopie unter neuem Namen anlegen">⧉ Duplizieren</button><button id="scDel" class="danger">Löschen</button>
        <label class="blindsw" title="Blind: Änderungen nur vormerken – im Raum ändert sich nichts, bis „Übernehmen“"><input type="checkbox" id="scBlind" ${blind ? 'checked' : ''}> 🙈 Blind</label></div>
      <div id="scBlindBar" class="blindbar" hidden></div>
      <div class="row times"><label>Einblenden <input id="scFadeIn" class="num" type="number" min="0" step="0.5" value="${current.fadeIn / 1000}"> s</label>
        <label>Ausblenden <input id="scFadeOut" class="num" type="number" min="0" step="0.5" value="${current.fadeOut / 1000}"> s</label></div>
      <div class="row"><select id="scAddFx" aria-label="Lampe hinzufügen"><option value="">＋ Lampe in die Szene …</option>${free.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select>
        ${groups.length ? `<select id="scAddGroup" aria-label="Gruppe hinzufügen"><option value="">＋ Gruppe in die Szene …</option>${groups.map((g) => `<option value="${g.id}">${esc(g.name)} (${g.fixtures.length})</option>`).join('')}</select>` : ''}
        ${byFx.size ? palSelect('id="scPalAll"', 'Palette auf alle Lampen') : ''}</div>
      ${groupRows(byFx)}
      ${[...byFx.entries()].map(([fxId, vals]) => {
        const fx = fixtures.find((f) => f.id === fxId);
        if (!fx) return '';
        const sf = simFx(fx), col = colorOf(sf, vals);
        return `<section class="scfx" data-fx="${fxId}"><h4>${esc(fx.name)} <small class="muted">U${fx.universe}·${fx.address}</small>${palSelect(`data-palfx="${fxId}"`, 'Palette')}<button data-rmfx="${fxId}" title="Lampe aus der Szene nehmen">✕</button></h4>
          ${sf && (col.hasColor || col.hasDimmer) ? `<div class="quick">${col.hasColor ? `<label>Farbe <input type="color" class="fxcolor" value="${col.hex}"></label>` : ''}
            <label class="lvl">Helligkeit <input type="range" class="fxlevel" min="0" max="255" value="${col.level}"><b>${Math.round(col.level / 2.55)} %</b></label></div>` : ''}
          <details class="more" ${sf && (col.hasColor || col.hasDimmer) ? '' : 'open'}><summary>Einzelne Kanäle</summary>
          <div class="chans">${Array.from({ length: fx.channels }, (_, ch) => {
            const has = vals.has(ch), v = vals.get(ch) ?? 0;
            return `<label class="${has ? '' : 'unset'}"><span>${esc(chName(fx, ch))}</span><input type="range" min="0" max="255" value="${v}" data-ch="${ch}"><b>${has ? v : '–'}</b></label>`;
          }).join('')}</div></details></section>`;
      }).join('') || '<p class="muted">Diese Szene hat noch keine Lampen. Oben eine Lampe hinzufügen.</p>'}`;
    updateBlindBar();
  }

  // „Blind“: Änderungen nur vormerken (je Szene), im Raum ändert sich nichts – erst „Übernehmen“ schickt sie an QLC+
  let blind = localStorage.getItem('ldc.blind') === '1';
  const drafts = new Map();   // Szenen-ID -> Map("fixture:channel" -> { fixture, channel, value })
  /** Werte lokal in eine scene.get-Antwort einrechnen (null = Kanal raus; ohne Kanäle ist die Lampe raus) */
  function patchLocal(sc, values) {
    const map = new Map(sc.values.map((v) => [v.fixture + ':' + v.channel, v]));
    const fx = new Set(sc.fixtures);
    for (const v of values) {
      const k = v.fixture + ':' + v.channel;
      if (v.value === null) map.delete(k); else { map.set(k, { fixture: v.fixture, channel: v.channel, value: v.value }); fx.add(v.fixture); }
    }
    const withVals = new Set([...map.values()].map((v) => v.fixture));
    for (const v of values) if (v.value === null && !withVals.has(v.fixture)) fx.delete(v.fixture);
    sc.values = [...map.values()]; sc.fixtures = [...fx];
    return sc;
  }
  /** alle Wertänderungen der Szene laufen hierüber */
  async function setVals(values, withRev = false) {
    if (blind) {
      if (!drafts.has(current.id)) drafts.set(current.id, new Map());
      const d = drafts.get(current.id);
      for (const v of values) d.set(v.fixture + ':' + v.channel, v);
      patchLocal(current, values);
      updateBlindBar();
      return current;
    }
    current = await api.call('scene.values.set', { id: current.id, ...(withRev ? { rev: current.rev } : {}), values });
    return current;
  }
  async function applyDrafts(ids) {
    let n = 0;
    for (const id of ids) {
      const d = drafts.get(id); if (!d?.size) { drafts.delete(id); continue; }
      const r = await api.call('scene.values.set', { id, values: [...d.values()] });
      drafts.delete(id); n++;
      if (current?.id === id) current = r;
    }
    return n;
  }
  const draftCount = () => [...drafts.values()].filter((d) => d.size).length;
  function updateBlindBar() {
    const bar = $('#scBlindBar'); if (!bar) return;
    const d = current && drafts.get(current.id), n = draftCount();
    bar.innerHTML = blind || n ? `<span class="bl">🙈 Blind</span><span class="muted small">${d?.size ? `${d.size} Änderungen an dieser Szene vorgemerkt – im Raum unverändert.` : 'Änderungen werden nur vorgemerkt, im Raum bleibt alles, wie es ist.'}</span>
      <span class="grow"></span>
      ${d?.size ? '<button id="scBlindApply" class="primary">✓ Übernehmen</button><button id="scBlindDrop">✕ Verwerfen</button>' : ''}
      ${n > 1 || (n === 1 && !d?.size) ? `<button id="scBlindAll" class="primary">✓ Alle übernehmen (${n} Szenen)</button>` : ''}` : '';
    bar.hidden = !(blind || n);
    for (const b of document.querySelectorAll('#scList button[data-id]')) b.classList.toggle('draft', !!drafts.get(Number(b.dataset.id))?.size);
    $('#scEdit').classList.toggle('blind', blind);
  }

  // Werte senden: je Regler höchstens ~10 Befehle pro Sekunde, der letzte Wert kommt immer an
  const pending = new Map(); let sendTimer = null;
  function queueValue(fixture, channel, value) {
    pending.set(fixture + ':' + channel, { fixture, channel, value });
    if (sendTimer) return;
    sendTimer = setTimeout(flush, 100);
  }
  // immer nur eine Sendung unterwegs: die nächste erst nach der Antwort (mit der neuen Revision) – sonst gibt es bei langsamer
  // Verbindung falsche Konflikte „woanders geändert“; Werte, die bei einem Verbindungsfehler nicht ankamen, bleiben vorgemerkt
  let inFlight = null;
  async function flush() {
    sendTimer = null;
    if (inFlight) { await inFlight.catch(() => {}); if (sendTimer || !pending.size) return; }
    if (!current || !pending.size) return;
    const sceneId = current.id;
    const values = [...pending.values()]; pending.clear();
    inFlight = setVals(values, true);
    try {
      await inFlight;
    } catch (e) {
      if (e.code === 'closed' || e.code === 'timeout') {
        for (const v of values) { const k = v.fixture + ':' + v.channel; if (!pending.has(k)) pending.set(k, v); }   // nicht verlieren
        banner('Szene noch nicht gespeichert – Verbindung wird geprüft.', 'bad');
      } else if (e.code === 'conflict') { banner('Die Szene wurde gerade woanders geändert – neu geladen.', 'bad'); if (current?.id === sceneId) await open(sceneId); }
      else banner(e.message, 'bad');
    } finally { inFlight = null; }
    if (pending.size && !sendTimer && current?.id === sceneId && api.connected) sendTimer = setTimeout(flush, 100);
  }
  // nach dem Wiederverbinden Vorgemerktes senden
  api.on('open', () => { if (pending.size && !sendTimer) sendTimer = setTimeout(flush, 300); });

  // Farbe/Helligkeit: alle passenden Kanäle der Lampe auf einmal (colorValues aus dem DMX Simulator)
  function applyQuick(section) {
    const fxId = Number(section.dataset.fx);
    const fx = fixtures.find((f) => f.id === fxId), sf = fx && simFx(fx);
    if (!sf) return;
    const hex = section.querySelector('.fxcolor')?.value || '#ffffff';
    const level = Number(section.querySelector('.fxlevel')?.value ?? 255);
    colorValues(sf, hex, level).forEach((v, ch) => {
      if (v === null || v === undefined) return;
      queueValue(fxId, ch, v);
      const r = section.querySelector(`input[type=range][data-ch="${ch}"]`);
      if (r) { r.value = v; r.nextElementSibling.textContent = v; r.parentElement.classList.remove('unset'); }
    });
    const lv = section.querySelector('.lvl b'); if (lv) lv.textContent = Math.round(level / 2.55) + ' %';
  }
  box.addEventListener('input', (e) => {
    if (e.target.classList.contains('fxcolor') || e.target.classList.contains('fxlevel')) { if (current) applyQuick(e.target.closest('.scfx')); return; }
    if (e.target.classList.contains('grpcolor') || e.target.classList.contains('grplevel')) { if (current) applyGroup(e.target.closest('.scgrp')); return; }
    const r = e.target.closest('input[type=range]'); if (!r || !current) return;
    const fx = Number(r.closest('.scfx').dataset.fx);
    r.nextElementSibling.textContent = r.value; r.parentElement.classList.remove('unset');
    queueValue(fx, Number(r.dataset.ch), Number(r.value));
  });
  box.addEventListener('change', async (e) => {
    if (e.target.id === 'scBlind') {
      await flush();
      blind = e.target.checked; localStorage.setItem('ldc.blind', blind ? '1' : '0');
      if (!blind && draftCount()) banner('Blind aus – vorgemerkte Änderungen bleiben vorgemerkt, bis „Übernehmen“ oder „Verwerfen“.');
      updateBlindBar(); return;
    }
    if (e.target.id === 'scName' && current) {
      try { await api.call('function.rename', { id: current.id, name: e.target.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); e.target.value = current.name; }
    }
    if ((e.target.id === 'scFadeIn' || e.target.id === 'scFadeOut') && current) {
      const ms = Math.max(0, Math.round(Number(e.target.value || 0) * 1000));
      try {
        await api.call('function.speed.set', { id: current.id, [e.target.id === 'scFadeIn' ? 'fadeIn' : 'fadeOut']: ms });
        current = await api.call('scene.get', { id: current.id });
      } catch (err) { banner(err.message, 'bad'); }
    }
    if ((e.target.id === 'scPalAll' || e.target.dataset.palfx !== undefined) && current && e.target.value) {
      const ids = e.target.id === 'scPalAll' ? [...new Set([...current.fixtures, ...current.values.map((v) => v.fixture)])] : [Number(e.target.dataset.palfx)];
      try {
        await flush();
        const values = await api.call('palette.values', { id: Number(e.target.value), fixtures: ids });
        if (!values.length) { banner('Diese Lampen haben keine passenden Kanäle für die Palette.', 'bad'); e.target.value = ''; return; }
        await setVals(values);
        renderEdit();
      } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (e.target.id === 'scAddGroup' && current && e.target.value) {
      // alle Lampen der Gruppe, die noch nicht in der Szene sind, mit 0 hinzufügen
      const g = groups.find((x) => x.id === Number(e.target.value));
      const have = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      const values = [];
      for (const id of g?.fixtures || []) {
        const fx = fixtures.find((f) => f.id === id);
        if (fx && !have.has(id)) for (let ch = 0; ch < fx.channels; ch++) values.push({ fixture: id, channel: ch, value: 0 });
      }
      if (!values.length) { banner('Alle Lampen dieser Gruppe sind schon in der Szene.'); setTimeout(() => banner(''), 2500); renderEdit(); return; }
      try { await flush(); await setVals(values); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (e.target.id === 'scAddFx' && current && e.target.value) {
      const fx = fixtures.find((f) => f.id === Number(e.target.value));
      try { await setVals(Array.from({ length: fx.channels }, (_, ch) => ({ fixture: fx.id, channel: ch, value: 0 }))); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  box.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('#scList button[data-id]')) { await flush(); open(Number(t.closest('button').dataset.id)); return; }
    if (t.id === 'scGen') { gen.open(); return; }
    if (t.id === 'scNew') {
      const name = prompt('Name der neuen Szene:', 'Neue Szene');
      if (!name) return;
      try { const s = await api.call('scene.create', { name }); current = s; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'scBlindAll') {
      try { await flush(); const n = await applyDrafts([...drafts.keys()]); renderEdit(); await loadList(false); banner(`${n} Szenen übernommen.`); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (t.id === 'scBlindApply') {
      try { await applyDrafts([current.id]); renderEdit(); banner('Übernommen – jetzt im Raum sichtbar (wenn die Szene läuft).'); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'scBlindDrop') {
      if (!confirm('Vorgemerkte Änderungen an dieser Szene verwerfen?')) return;
      drafts.delete(current.id); await open(current.id); return;
    }
    if (t.id === 'scPlay') {
      const running = isOn(current.id);
      try { await api.call(running ? 'function.stop' : 'function.start', { id: current.id }); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'scCapture' && (blind || drafts.get(current.id)?.size)) { banner('Im Blind-Modus erst übernehmen oder verwerfen – „Jetzigen Stand“ schreibt direkt in die Szene.', 'bad'); return; }
    if (t.id === 'scCapture') {
      if (!confirm(`Die aktuellen Werte der ${current.fixtures.length} Lampen in „${current.name}“ übernehmen? (Rückgängig über ☰)`)) return;
      try { current = await api.call('scene.capture', { id: current.id }); renderEdit(); banner('Stand übernommen.'); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'scDup') {
      try { const c = await api.call('function.duplicate', { id: current.id }); await loadList(false); await open(c.id); banner(`Kopie „${c.name}“ angelegt.`); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'scDel') {
      if (!confirm(`Szene „${current.name}“ löschen? Sie verschwindet auch aus Lauflichtern (Rückgängig über ☰).`)) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(false); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    const rg = t.closest('button[data-rmgrp]')?.dataset.rmgrp;
    if (rg !== undefined) {   // Gruppe aus der Szene: alle ihre Lampen, die drin sind, herausnehmen
      const g = groups.find((x) => x.id === Number(rg)); if (!g) return;
      const inScene = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      const values = [];
      for (const id of g.fixtures) { const fx = fixtures.find((f) => f.id === id); if (fx && inScene.has(id)) for (let ch = 0; ch < fx.channels; ch++) values.push({ fixture: id, channel: ch, value: null }); }
      try { await flush(); await setVals(values); renderEdit(); banner(`Gruppe „${g.name}“ aus der Szene genommen (Rückgängig über ☰).`); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    const rm = t.closest('button[data-rmfx]')?.dataset.rmfx;
    if (rm !== undefined) {
      const fx = fixtures.find((f) => f.id === Number(rm));
      try { await setVals(Array.from({ length: fx.channels }, (_, ch) => ({ fixture: fx.id, channel: ch, value: null }))); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
    }
  });

  api.on('function.state', (d) => {
    const s = scenes.find((x) => x.id === d.id); if (!s) return;
    s.running = d.running;
    if (current?.id === d.id && !$('#areaSetup').hidden) setTimeout(renderEdit, 0); // nach live.js (st.running)
  });
  // von anderen Geräten oder über Rückgängig geändert: neu laden (eigene Änderungen haben die Revision schon)
  api.on('function.changed', (d) => { if (current?.id === d.id && d.rev !== current.rev && !pending.size && !sendTimer && !$('#setupScenes').hidden) open(d.id); });
  api.on('function.list', () => { if (!$('#setupScenes').hidden) loadList(); });

  return {
    show() { loadList().catch((e) => banner(e.message, 'bad')); },
    /** beim nächsten show() diese Szene öffnen */
    select(id) { current = { id }; },
  };
}
