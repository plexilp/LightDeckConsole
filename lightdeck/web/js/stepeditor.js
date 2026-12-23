// LightDeck Console – Schritt-Editor für Abläufe (Chaser) und Sequenzen.
// Genutzt im Bereich „Ablauf“ und in Einrichten › Abläufe / Sequenzen.
// Neue Datei für LightDeck Console (Apache-2.0). API: chaser.steps.set, sequence.capture, function.get.
import { mountSeqLight } from './seqlight.js';
import { mountSeqGen } from './seqgen.js';
import { sortedFor, byFolder } from './listsort.js';
import { fnOptions as fnSelectOptions } from './fnselect.js';
import { t, tn } from './i18n.js';
import { songOfChaser, songPartOf, partsLine } from './songindex.js';
import { splitNote, joinNote } from './core/notecore.js';
import { uiConfirm } from './uidialog.js';
const INF = 4294967294;
const PREVIEW_KEY = 'seqedit';   // Übersteuerung für „gewählten Schritt live zeigen“
const sec = (ms) => (ms === null || ms === undefined || ms >= INF ? '' : String(Math.round(ms / 100) / 10));

/** Schritte aus cue.get so umformen, wie chaser.steps.set sie erwartet */
export function stepsForSave(steps) {
  return steps.map((s) => ({ function: s.function, note: s.note, fadeIn: s.fadeIn, hold: s.hold === null || s.hold >= INF ? null : s.hold, values: s.values, ...('showAuto' in s ? { showAuto: !!s.showAuto } : {}) }));
}

/**
 * @param {{api, st, esc, banner}} ctx
 * @param {HTMLElement} box   Behälter; wird gefüllt, wenn leer
 * @param {{ prefix?: string, onSaved?: Function, onClose?: Function, extra?: Function, closeOnSave?: boolean, cancelLabel?: string }} opts
 *   prefix: IDs für die Elemente (z. B. „ce“ → #ceRows, #ceAdd, #ceSave …)
 *   extra(): zusätzliche Felder für chaser.steps.set (z. B. runOrder)
 */
export function mountStepEditor(ctx, box, opts = {}) {
  const { api, st, esc, banner } = ctx;
  const id = (n) => (opts.prefix ? `id="${opts.prefix}${n}"` : '');
  if (!box.children.length) {
    box.innerHTML = `<table class="fxtable"><thead><tr><th>#</th><th ${id('FnHead')} data-fnhead>${t('Stimmung')}</th><th>${t('Titel / Notiz')}</th><th>${t('Einblenden (s)')}</th><th>${t('Halten (s)')}</th><th></th></tr></thead><tbody ${id('Rows')} data-rows></tbody></table>
      <div class="row"><button type="button" ${id('Add')} data-add>＋ ${t('Schritt')}</button><span class="grow"></span><span class="muted small" ${id('Hint')} data-hint></span>
        <button type="button" ${id('Cancel')} data-cancel>${opts.cancelLabel || t('Abbrechen')}</button><button type="button" ${id('Save')} data-save class="primary">✓ ${t('Speichern')}</button></div>`;
  }
  if (!box.querySelector('[data-seqtools]')) {
    box.querySelector('[data-add]').insertAdjacentHTML('afterend', `<button type="button" data-gen hidden title="${t('Lauflicht, Aufbauen, Farbwechsel, Regenbogen … als Schritte erzeugen')}">🪄 ${t('Schritte erzeugen')}</button><span class="muted small" data-total></span>`
      + `<button type="button" data-addscene hidden title="${t('Neuer Schritt mit dem Licht einer oder mehrerer Szenen')}">🎬 ＋ ${t('Schritt aus Szene')}</button>`
      + `<label class="chk inline small" data-livewrap hidden title="${t('Der gewählte Schritt leuchtet auf den Lampen, solange der Editor offen ist')}"><input type="checkbox" data-live checked> ${t('gewählten Schritt live zeigen')}</label>`);
    box.insertAdjacentHTML('beforeend', `<div data-seqtools></div>
      <div class="row wrap stepbulk" data-bulk hidden><b data-bulkn></b>
        <label>${t('Einblenden (s)')} <input type="number" min="0" step="0.5" class="num" data-bulkfi placeholder="–"></label>
        <label>${t('Halten (s)')} <input type="number" min="0" step="0.5" class="num" data-bulkhold placeholder="${t('bis Weiter')}"></label>
        <button type="button" data-bulkapply>${t('Für markierte setzen')}</button><button type="button" data-bulknone>${t('Markierung aufheben')}</button></div>
      <div class="seqlight card" data-seqlight hidden></div>`);
  }
  const q = (k) => box.querySelector(`[data-${k}]`);
  let cue = null, draft = null, dirty = false, selIdx = null, previewOn = false;
  const isSeq = () => !!cue?.sequence;
  /* gruppiert und alphabetisch (fnselect.js): „🎵 Lieder“, „Szenen › Ordner“, „Abläufe“ …, Lied-Teile unter „🎵 Lied-Teile“ */
  const fnOptions = (sel) => fnSelectOptions((st.fnList || []).filter((f) => f.id !== cue?.id), { selected: sel });
  /** Lied-Ablauf als Schritt: 🎵 mit den Teilen unter der Auswahl */
  /** Funktion lässt sich als Schublade über dem Ablauf bearbeiten (Redesign R5): Szene, RGB-Muster, Bewegung, Kollektion – keine Lied-Teile */
  const drawerOk = (fid) => !!ctx.openFnDrawer && ['Scene', 'RGBMatrix', 'EFX', 'Collection'].includes((st.fnList || []).find((f) => f.id === fid)?.type) && !songPartOf(fid);
  const songHint = (fid) => { const sg = songOfChaser(fid); return sg ? `<small class="stepsong">🎵 ${t('Lied')}: ${esc(partsLine(sg))}</small>` : ''; };   /* Ordner als nicht wählbare Überschrift */
  // Lampen, die sich gegenüber dem vorigen Schritt ändern
  const changedFixtures = (s, prev) => {
    if (!prev) return null;
    const pv = new Map((prev.values || []).map((v) => [v[0] + ':' + v[1], v[2]]));
    const out = new Set();
    for (const v of s.values || []) if (pv.get(v[0] + ':' + v[1]) !== v[2]) out.add(v[0]);
    return out;
  };
  const seqCell = (s, i) => {
    const on = (s.values || []).filter((v) => v[2] > 0).length;
    const ch = changedFixtures(s, draft?.[i - 1]);
    const diff = ch === null ? '' : ch.size ? ` · <span class="stepdiff" title="${t('Lampen, die sich gegenüber Schritt {n} ändern', { n: i })}">Δ ${tn(ch.size, '1 Lampe', '{n} Lampen')}</span>` : ` · <span class="stepdiff same" title="${t('gleiches Licht wie der vorige Schritt')}">${t('= wie vorher')}</span>`;
    return `<button type="button" class="cap" title="${t('Licht so übernehmen, wie es jetzt ist')}">📷 ${t('übernehmen')}</button><button type="button" class="fromscene" title="${t('Licht einer oder mehrerer Szenen in diesen Schritt übernehmen')}">🎬 ${t('Szene')}</button>
      <span class="muted small">${s.fresh ? (typeof s.fresh === 'string' ? esc(s.fresh) + ' ✓ · ' : t('übernommen') + ' ✓ · ') : ''}${t('{on} von {n} Kanälen an', { on, n: (s.values || []).length })}${diff}</span>`;
  };
  const markDirty = () => { dirty = true; box.classList.add('dirty'); };
  /** Show als Schritt: „nach Ende der Show weiter“ statt Haltezeit (der Server schickt am Ende der Show „Weiter“) */
  const isShowFn = (fid) => (st.fnList || []).some((f) => f.id === Number(fid) && f.type === 'Show');
  const showAutoCell = (s, i) => (!isSeq() && isShowFn(s.function) ? `<label class="chk small stepshowauto" title="${t('Am Ende der Show geht der Ablauf von selbst zum nächsten Schritt – auch nach Pause oder Springen in der Show. Aus = warten auf „Weiter“.')}"><input type="checkbox" class="showauto" ${s.showAuto ? 'checked' : ''} aria-label="${t('Nach Ende der Show weiter, Schritt {n}', { n: i + 1 })}"> ⏭ ${t('nach Ende der Show weiter')}</label>` : '');

  function render() {
    q('fnhead').textContent = isSeq() ? t('Licht') : t('Stimmung');
    q('hint').textContent = isSeq() ? t('Schritt antippen, dann unten das Licht einstellen – oder „🎬 Szene“ / „📷 übernehmen“. Halten leer = bis „Weiter“')
      : t('Halten leer = bis „Weiter“ gedrückt wird');
    q('addscene').hidden = !isSeq(); q('livewrap').hidden = !isSeq(); q('gen').hidden = !isSeq();
    // Gesamtdauer: Einblenden + Halten; Schritte „bis Weiter“ warten auf den Knopf
    const waits = draft.filter((s) => s.hold === null || s.hold === undefined).length;
    const ms = draft.reduce((n, s) => n + (s.fadeIn || 0) + (s.hold ?? 0), 0);
    const fmt = (v) => { const x = Math.round(v / 100) / 10; return x >= 60 ? `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')} min` : `${x} s`; };
    q('total').textContent = draft.length ? (waits ? t('Dauer: {time} + {n}× bis „Weiter“', { time: fmt(ms), n: waits }) : t('Dauer: {time}', { time: fmt(ms) })) : '';
    if (selIdx !== null && selIdx >= draft.length) selIdx = draft.length ? draft.length - 1 : null;
    q('rows').innerHTML = draft.map((s, i) => `<tr data-i="${i}" class="${isSeq() && i === selIdx ? 'stepsel' : ''}">
      <td><label class="stepmk" title="${t('Markieren (mehrere Schritte gemeinsam ändern)')}"><input type="checkbox" data-mark ${s.mark ? 'checked' : ''} aria-label="${t('Schritt {n} markieren', { n: i + 1 })}"> ${i + 1}</label></td>
      <td data-cell="fn" data-l="${isSeq() ? t('Licht') : t('Stimmung')}">${isSeq() ? seqCell(s, i) : `<span class="stepfn"><select class="fn" aria-label="${t('Stimmung')}">${fnOptions(s.function)}</select><button type="button" class="jchip short" data-ac="sys" data-jumpsel title="${t('Gewählte Funktion öffnen (Szene, Lied, Show …)')}" aria-label="${t('Gewählte Funktion öffnen (Szene, Lied, Show …)')}">↗</button>${drawerOk(s.function) ? `<button type="button" class="jchip short" data-ac="scene" data-drawersel title="${t('Hier bearbeiten – der Editor öffnet sich als Schublade über dem Ablauf')}" aria-label="${t('Hier bearbeiten – der Editor öffnet sich als Schublade über dem Ablauf')}">✎</button>` : ''}</span>${songHint(s.function)}`}</td>
      <td data-l="${t('Titel / Notiz')}" class="stepnotecell"><input class="note" aria-label="${t('Titel Schritt {n}', { n: i + 1 })}" value="${esc(splitNote(s.note).title)}" placeholder="${t('z. B. Evangelium')}" maxlength="200">
        <textarea class="ntext" rows="${Math.min(4, Math.max(1, splitNote(s.note).text.split('\n').length))}" aria-label="${t('Notiz Schritt {n}', { n: i + 1 })}" placeholder="📝 ${t('Notiz (z. B. Ton: Mikro 3 an)')}" maxlength="400">${esc(splitNote(s.note).text)}</textarea></td>
      <td data-l="${t('Einblenden (s)')}"><input class="fi num" aria-label="${t('Einblenden in Sekunden, Schritt {n}', { n: i + 1 })}" type="number" min="0" step="0.5" value="${sec(s.fadeIn)}"></td>
      <td data-l="${t('Halten (s)')}"><input class="hold num" aria-label="${t('Halten in Sekunden, Schritt {n}', { n: i + 1 })}" type="number" min="0" step="0.5" value="${sec(s.hold)}" placeholder="${t('bis Weiter')}" ${s.showAuto && isShowFn(s.function) ? 'disabled' : ''}>${showAutoCell(s, i)}</td>
      <td class="mv"><button type="button" data-mv="-1" title="${t('nach oben')}" aria-label="${t('Schritt {n} nach oben', { n: i + 1 })}">▲</button><button type="button" data-mv="1" title="${t('nach unten')}" aria-label="${t('Schritt {n} nach unten', { n: i + 1 })}">▼</button><button type="button" data-dup title="${t('Schritt doppeln')}" aria-label="${t('Schritt {n} doppeln', { n: i + 1 })}">⧉</button><button type="button" data-rm title="${t('Schritt entfernen')}" aria-label="${t('Schritt {n} entfernen', { n: i + 1 })}">✕</button></td></tr>`).join('')
      || `<tr><td colspan="6" class="muted">${t('Noch keine Schritte – „＋ Schritt“.')}</td></tr>`;
    const marked = draft.filter((s) => s.mark).length;
    q('bulk').hidden = !marked; q('bulkn').textContent = t('{n} markiert:', { n: marked });
    light.render();
    preview();
  }
  function read() {
    for (const tr of q('rows').querySelectorAll('tr[data-i]')) {
      const s = draft[Number(tr.dataset.i)];
      if (!isSeq()) s.function = Number(tr.querySelector('.fn').value);
      s.note = joinNote(tr.querySelector('.note').value, tr.querySelector('.ntext')?.value);   /* erste Zeile Titel, dann die Notiz (core/notecore.js) */
      const fi = tr.querySelector('.fi').value, h = tr.querySelector('.hold').value;
      s.fadeIn = fi === '' ? 0 : Math.round(Number(fi) * 1000);
      s.hold = h === '' ? null : Math.round(Number(h) * 1000);
      const sa = tr.querySelector('.showauto');
      if (sa) { s.showAuto = sa.checked; if (sa.checked) s.hold = null; } else if ('showAuto' in s) s.showAuto = false;
    }
  }
  function open(c) {
    cue = c;
    draft = c.steps.map((s) => ({ function: s.function, note: s.note, fadeIn: s.fadeIn, hold: s.hold >= INF ? null : s.hold, values: (s.values || []).map((v) => [...v]), ...('showAuto' in s ? { showAuto: !!s.showAuto } : {}) }));
    dirty = false; box.classList.remove('dirty');
    selIdx = c.sequence && draft.length ? 0 : null;
    box.hidden = false;
    render();
  }
  function close() { stopPreview(); draft = null; cue = null; selIdx = null; dirty = false; box.classList.remove('dirty'); box.hidden = true; light.render(); }

  // ---- Licht des gewählten Schritts (nur Sequenzen) und Live-Vorschau
  const light = mountSeqLight(ctx, q('seqlight'), {
    step: () => (isSeq() && draft && selIdx !== null ? draft[selIdx] : null),
    prev: () => (isSeq() && draft && selIdx ? draft[selIdx - 1] : null),
    label: () => (splitNote(draft?.[selIdx]?.note).title ? t('Schritt {n} „{note}“', { n: selIdx + 1, note: splitNote(draft[selIdx].note).title }) : t('Schritt {n}', { n: selIdx + 1 })),
    changed: () => {
      markDirty(); preview();
      const s = draft?.[selIdx]; if (!s) return;
      s.fresh = t('eingestellt');
      // nur die Licht-Zelle dieser und der nächsten Zeile neu (Anzahl, Δ) – die ganze Liste neu zu zeichnen störte das Ziehen der Regler
      for (const i of [selIdx, selIdx + 1]) {
        const td = q('rows').querySelector(`tr[data-i="${i}"] td[data-cell="fn"]`);
        if (td && draft[i]) td.innerHTML = seqCell(draft[i], i);
      }
    },
  });
  let pvTimer = null, pvLast = 0;
  function preview() {
    const s = isSeq() && draft && selIdx !== null && q('live')?.checked && !box.hidden && !box.closest('[hidden]') ? draft[selIdx] : null;
    if (!s) { stopPreview(); return; }
    clearTimeout(pvTimer);
    const go = () => {
      pvLast = performance.now(); previewOn = true;
      api.call('engine.override.set', { key: PREVIEW_KEY, values: s.values.map(([fixture, channel, value]) => ({ fixture, channel, value })) }).catch(() => {});
    };
    if (performance.now() - pvLast > 90) go(); else pvTimer = setTimeout(go, 90);
  }
  function stopPreview() {
    clearTimeout(pvTimer);
    if (!previewOn) return;
    previewOn = false;
    api.call('engine.override.clear', { key: PREVIEW_KEY }).catch(() => {});
  }
  // Editor verlassen (anderer Bereich, Seite zu) → Vorschau beenden
  setInterval(() => { if (previewOn && (!box.isConnected || box.hidden || box.closest('[hidden]'))) stopPreview(); }, 700);
  window.addEventListener('pagehide', stopPreview);
  // „▶ Testen“ o. Ä.: die Sequenz läuft wirklich – dann darf die Vorschau sie nicht überdecken
  api.on('function.state', (d) => { if (cue && d.id === cue.id && d.running && previewOn) { stopPreview(); const l = q('live'); if (l) l.checked = false; banner(t('Live-Vorschau des Schritts aus, weil die Sequenz jetzt läuft.')); setTimeout(() => banner(''), 3000); } });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-live]')) { if (e.target.checked) preview(); else stopPreview(); } });

  // ---- Szene(n) übernehmen
  let pickDlg = null;
  function scenePicker() {
    if (!pickDlg) {
      pickDlg = document.createElement('dialog');
      pickDlg.className = 'sqscene';
      pickDlg.innerHTML = `<form method="dialog"><h3>${t('Szene übernehmen')}</h3>
        <p class="small muted" data-pinfo></p><input type="search" data-psearch placeholder="${t('Szene suchen')}" aria-label="${t('Szene suchen')}">
        <div class="pick sqpick" data-plist></div>
        <label class="chk"><input type="checkbox" data-pothers checked> ${t('übrige Lampen in diesem Schritt ausschalten')}</label>
        <div class="row end"><button value="cancel">${t('Abbrechen')}</button><button value="ok" class="primary">${t('Übernehmen')}</button></div></form>`;
      document.body.append(pickDlg);
      pickDlg.querySelector('[data-psearch]').addEventListener('input', (e) => {
        const qs = e.target.value.trim().toLowerCase();
        for (const l of pickDlg.querySelectorAll('[data-plist] label')) l.hidden = qs && !l.textContent.toLowerCase().includes(qs);
      });
    }
    return pickDlg;
  }
  async function fromScenes(target) {   // target: Index oder 'new'
    const scenes = (st.fnList || []).filter((f) => f.type === 'Scene' && !/ \(Werte\)$/.test(f.name));
    if (!scenes.length) { banner(t('Im Projekt gibt es noch keine Szene.'), 'bad'); return; }
    const dlg = scenePicker();
    dlg.querySelector('[data-pinfo]').textContent = target === 'new' ? t('Neuer Schritt bekommt das Licht der gewählten Szene(n). Bei mehreren gewinnt die spätere.')
      : t('Schritt {n} bekommt das Licht der gewählten Szene(n). Bei mehreren gewinnt die spätere.', { n: target + 1 });
    dlg.querySelector('[data-psearch]').value = '';
    dlg.querySelector('[data-plist]').innerHTML = byFolder(sortedFor('steps', scenes), (f) => f.path || '').map(([k, list]) => (k ? `<p class="sqfolder">📁 ${esc(k)}</p>` : '')
      + list.map((f) => `<label><input type="checkbox" value="${f.id}"> ${esc(f.name)}</label>`).join('')).join('');
    dlg.returnValue = '';
    dlg.showModal();
    await new Promise((r) => dlg.addEventListener('close', r, { once: true }));
    const ids = [...dlg.querySelectorAll('[data-plist] input:checked')].map((i) => Number(i.value));
    if (dlg.returnValue !== 'ok' || !ids.length || !draft) return;
    const others = dlg.querySelector('[data-pothers]').checked;
    try {
      const want = new Map();   // "Lampe:Kanal" → Wert
      const names = [];
      for (const id of ids) {
        const sc = await api.call('scene.get', { id });
        names.push(sc.name);
        for (const v of sc.values || []) want.set(`${v.fixture}:${v.channel}`, v.value);
      }
      read();
      // Lampen, die die Sequenz noch nicht hat, auf Wunsch aufnehmen (in allen Schritten mit 0)
      const have = new Set((draft[0]?.values || []).map((v) => v[0]));
      const missing = [...new Set([...want.keys()].map((k) => Number(k.split(':')[0])))].filter((f) => !have.has(f));
      if (missing.length && draft.length) {
        const nm = missing.map((id) => st.show.fixtures.find((f) => f.qlcId === id)?.name || `#${id}`).join(', ');
        if ((await uiConfirm(t('Diese Lampen sind noch nicht in der Sequenz: {list}.\nMit aufnehmen? (In den anderen Schritten bleiben sie aus.)', { list: nm }), { ok: t('Aufnehmen'), cancel: t('Nicht aufnehmen') }))) {
          const r = await api.call('sequence.fixtures.add', { id: cue.id, fixtures: missing });
          const zeros = (r.steps?.[0]?.values || []).filter((v) => missing.includes(v[0])).map(([f, c]) => [f, c, 0]);
          for (const s of draft) { s.values.push(...zeros.map((z) => [...z])); s.values.sort((a, b) => a[0] - b[0] || a[1] - b[1]); }
          cue.rev = r.rev;
        }
      }
      let s;
      if (target === 'new') {
        const base = draft[draft.length - 1];
        s = { note: names.join(' + ').slice(0, 200), fadeIn: base?.fadeIn ?? 0, hold: base ? base.hold : null, values: (base?.values || cue.steps?.[0]?.values || []).map((v) => [v[0], v[1], 0]) };
        if (!base) { const r = await api.call('sequence.capture', { id: cue.id }); s.values = r.values.map((v) => [v[0], v[1], 0]); }
        draft.push(s); selIdx = draft.length - 1;
      } else { s = draft[target]; selIdx = target; }
      for (const v of s.values) {
        const k = `${v[0]}:${v[1]}`;
        if (want.has(k)) v[2] = want.get(k); else if (others) v[2] = 0;
      }
      s.fresh = t('aus {list}', { list: names.map((n) => t('„{name}“', { name: n })).join(' + ') });
      markDirty(); render();
    } catch (err) { banner(err.message, 'bad'); }
  }
  q('addscene').onclick = () => fromScenes('new');
  const gen = mountSeqGen(ctx);
  q('gen').onclick = async () => {
    if (!draft) return;
    read();
    let base = draft[0]?.values;
    if (!base) { const r = await api.call('sequence.capture', { id: cue.id }).catch(() => null); base = r?.values || []; }
    // Lampen, die nicht mit allen Kanälen in der Sequenz sind (z. B. in QLC+ angelegt: Farbe ohne Dimmer), blieben dunkel –
    // fehlende Kanäle erst aufnehmen (mit 0, in allen Schritten), dann auch im Entwurf ergänzen
    const have = new Map();
    for (const v of base) have.set(v[0], (have.get(v[0]) || 0) + 1);
    const short = [...have.keys()].filter((q) => { const f = st.show.fixtures.find((x) => x.qlcId === q); return f && f.channels.length > have.get(q); });
    if (short.length) {
      const res = await api.call('sequence.fixtures.add', { id: cue.id, fixtures: short }).catch(() => null);
      const all = res?.steps?.[0]?.values;
      if (res?.channelsAdded && all) {
        if (res.rev !== undefined) cue.rev = res.rev;
        const fill = (vals) => { const k = new Set(vals.map((v) => v[0] + ':' + v[1])); for (const v of all) if (!k.has(v[0] + ':' + v[1])) vals.push([v[0], v[1], 0]); vals.sort((a, b) => a[0] - b[0] || a[1] - b[1]); };
        for (const s of draft) if (s.values) fill(s.values);
        if (base !== draft[0]?.values) fill(base);
      }
    }
    const r = await gen.open({ fixtureIds: [...new Set(base.map((v) => v[0]))], base });
    if (!r || !r.steps.length) return;
    if (r.replace) { if (draft.length && !(await uiConfirm(t('Die bisherigen {n} Schritte durch {m} neue ersetzen?', { n: draft.length, m: r.steps.length }), { danger: true, ok: t('Ersetzen') }))) return; draft.length = 0; }
    const first = draft.length;
    draft.push(...r.steps.map((x) => ({ ...x, fresh: t('erzeugt') })));
    selIdx = first; markDirty(); render();
  };
  q('bulkapply').onclick = () => {
    read();
    const fi = q('bulkfi').value, h = q('bulkhold').value;
    for (const s of draft) if (s.mark) {
      if (fi !== '') s.fadeIn = Math.round(Number(fi) * 1000);
      if (h !== '') s.hold = Math.round(Number(h) * 1000);
    }
    markDirty(); render();
  };
  q('bulknone').onclick = () => { read(); for (const s of draft) s.mark = false; render(); };
  // „📷 übernehmen“ liest die Ausgabe – die eigene Live-Vorschau vorher abschalten, sonst käme nur der gewählte Schritt zurück
  const capture = async () => {
    if (previewOn) { stopPreview(); await new Promise((r) => setTimeout(r, 150)); }
    return api.call('sequence.capture', { id: cue.id });
  };

  q('add').onclick = () => {
    if (!draft) return;
    read(); markDirty();
    if (isSeq()) {   // neuer Schritt: das Licht von jetzt
      capture().then((r) => { read(); draft.push({ note: '', fadeIn: 0, hold: null, values: r.values.map((v) => [...v]), fresh: true }); selIdx = draft.length - 1; render(); })
        .catch((err) => banner(err.message, 'bad'));
      return;
    }
    const last = draft[draft.length - 1];
    const first = (st.fnList || []).find((f) => f.type === 'Scene');
    draft.push({ function: last?.function ?? first?.id ?? 0, note: '', fadeIn: last?.fadeIn ?? 0, hold: last ? last.hold : null });
    render();
  };
  q('cancel').onclick = () => { const c = cue; if (opts.onClose) opts.onClose(c); else close(); };
  q('rows').addEventListener('input', (e) => { markDirty(); if (e.target.matches('.ntext')) e.target.rows = Math.min(4, Math.max(1, e.target.value.split('\n').length)); });
  q('rows').addEventListener('change', (e) => {
    if (e.target.matches('select.fn')) { const td = e.target.closest('td'); td.querySelector('.stepsong')?.remove(); e.target.insertAdjacentHTML('afterend', songHint(Number(e.target.value))); }
    markDirty(); if (e.target.matches('.fi, .hold, .showauto, select.fn') && draft && !isSeq()) { read(); render(); } else if (e.target.matches('.fi, .hold') && draft) { read(); render(); } });
  q('rows').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr || !draft) return;
    const i = Number(tr.dataset.i);
    if (e.target.matches('[data-mark]')) { read(); draft[i].mark = e.target.checked; render(); return; }
    const b = e.target.closest('button');
    if (!b) {   // Sequenz: Zeile antippen wählt den Schritt (Licht unten, live)
      if (isSeq() && !e.target.closest('input, select, label') && selIdx !== i) { read(); selIdx = i; render(); }
      return;
    }
    read();
    if (b.classList.contains('fromscene')) { fromScenes(i); return; }
    if (b.dataset.mv) { const j = i + Number(b.dataset.mv); if (j >= 0 && j < draft.length) [draft[i], draft[j]] = [draft[j], draft[i]]; markDirty(); render(); }
    else if (b.hasAttribute('data-rm')) { draft.splice(i, 1); markDirty(); render(); }
    else if (b.hasAttribute('data-dup')) { draft.splice(i + 1, 0, { ...draft[i], values: (draft[i].values || []).map((v) => [...v]), fresh: false, mark: false }); if (isSeq()) selIdx = i + 1; markDirty(); render(); }
    else if (b.classList.contains('cap')) {
      // nicht aus Versehen (Tipp neben den Text) ein eingestelltes Licht überschreiben
      if ((draft[i].values || []).some((v) => v[2] > 0) && !(await uiConfirm(t('Schritt {n}: das Licht von jetzt übernehmen? Das ersetzt das bisherige Licht dieses Schritts.', { n: i + 1 }), { danger: true, ok: t('Ersetzen') }))) return;
      capture().then((r) => { draft[i].values = r.values.map((v) => [...v]); draft[i].fresh = true; selIdx = i; markDirty(); render(); })
        .catch((err) => banner(err.message, 'bad'));
    }
  });
  q('save').onclick = async () => {
    if (!draft) return;
    read();
    try {
      // Revision vom Öffnen: hat jemand anders den Ablauf inzwischen gespeichert, meldet der Server einen Konflikt
      const rev = Number.isInteger(cue.rev) ? cue.rev : (await api.call('function.get', { id: cue.id })).rev;
      const r = await api.call('chaser.steps.set', { id: cue.id, rev, ...(opts.extra ? opts.extra() : {}), steps: draft.map(({ fresh, mark, ...x }) => x) });
      dirty = false; box.classList.remove('dirty');
      banner(t('Ablauf gespeichert.')); setTimeout(() => banner(''), 2500);
      opts.onSaved?.(r);
    } catch (e) {
      if (e.code === 'conflict') banner(t('Dieser Ablauf wurde inzwischen auf einem anderen Gerät geändert. Deine Schritte sind noch hier – „Verwerfen“ lädt den neuen Stand, erneut „Speichern“ überschreibt ihn.'), 'bad');
      else banner(t('Speichern: {error}', { error: e.message }), 'bad');
      if (e.code === 'conflict' && e.data?.rev !== undefined) cue.rev = e.data.rev;   // bewusst überschreiben: beim nächsten Speichern
      else if (e.code === 'conflict') cue.rev = undefined;
    }
  };

  return {
    open, close,
    get isOpen() { return !!draft; },
    get dirty() { return dirty; },
  };
}
