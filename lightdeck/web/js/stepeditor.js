// LightDeck Console – Schritt-Editor für Abläufe (Chaser) und Sequenzen.
// Genutzt im Bereich „Ablauf“ und in Einrichten › Abläufe / Sequenzen.
// Neue Datei für LightDeck Console (Apache-2.0). API: chaser.steps.set, sequence.capture, function.get.
import { mountSeqLight } from './seqlight.js';
import { mountSeqGen } from './seqgen.js';
import { sortedFor, optionsByFolder, byFolder } from './listsort.js';
const INF = 4294967294;
const PREVIEW_KEY = 'seqedit';   // Übersteuerung für „gewählten Schritt live zeigen“
const sec = (ms) => (ms === null || ms === undefined || ms >= INF ? '' : String(Math.round(ms / 100) / 10));

/** Schritte aus cue.get so umformen, wie chaser.steps.set sie erwartet */
export function stepsForSave(steps) {
  return steps.map((s) => ({ function: s.function, note: s.note, fadeIn: s.fadeIn, hold: s.hold === null || s.hold >= INF ? null : s.hold, values: s.values }));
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
    box.innerHTML = `<table class="fxtable"><thead><tr><th>#</th><th ${id('FnHead')} data-fnhead>Stimmung</th><th>Notiz</th><th>Einblenden (s)</th><th>Halten (s)</th><th></th></tr></thead><tbody ${id('Rows')} data-rows></tbody></table>
      <div class="row"><button type="button" ${id('Add')} data-add>＋ Schritt</button><span class="grow"></span><span class="muted small" ${id('Hint')} data-hint></span>
        <button type="button" ${id('Cancel')} data-cancel>${opts.cancelLabel || 'Abbrechen'}</button><button type="button" ${id('Save')} data-save class="primary">✓ Speichern</button></div>`;
  }
  if (!box.querySelector('[data-seqtools]')) {
    box.querySelector('[data-add]').insertAdjacentHTML('afterend', '<button type="button" data-gen hidden title="Lauflicht, Aufbauen, Farbwechsel, Regenbogen … als Schritte erzeugen">🪄 Schritte erzeugen</button><span class="muted small" data-total></span>'
      + '<button type="button" data-addscene hidden title="Neuer Schritt mit dem Licht einer oder mehrerer Szenen">🎬 ＋ Schritt aus Szene</button>'
      + '<label class="chk inline small" data-livewrap hidden title="Der gewählte Schritt leuchtet auf den Lampen, solange der Editor offen ist"><input type="checkbox" data-live checked> gewählten Schritt live zeigen</label>');
    box.insertAdjacentHTML('beforeend', `<div data-seqtools></div>
      <div class="row wrap stepbulk" data-bulk hidden><b data-bulkn></b>
        <label>Einblenden (s) <input type="number" min="0" step="0.5" class="num" data-bulkfi placeholder="–"></label>
        <label>Halten (s) <input type="number" min="0" step="0.5" class="num" data-bulkhold placeholder="bis Weiter"></label>
        <button type="button" data-bulkapply>Für markierte setzen</button><button type="button" data-bulknone>Markierung aufheben</button></div>
      <div class="seqlight card" data-seqlight hidden></div>`);
  }
  const q = (k) => box.querySelector(`[data-${k}]`);
  let cue = null, draft = null, dirty = false, selIdx = null, previewOn = false;
  const isSeq = () => !!cue?.sequence;
  const fnOptions = (sel) => optionsByFolder(sortedFor('steps', (st.fnList || []).filter((f) => f.id !== cue?.id)),
    { folder: (f) => f.path || '', value: (f) => f.id, label: (f) => f.name, selected: (f) => f.id === sel });   /* Ordner als nicht wählbare Überschrift */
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
    const diff = ch === null ? '' : ch.size ? ` · <span class="stepdiff" title="Lampen, die sich gegenüber Schritt ${i} ändern">Δ ${ch.size} Lampe${ch.size === 1 ? '' : 'n'}</span>` : ' · <span class="stepdiff same" title="gleiches Licht wie der vorige Schritt">= wie vorher</span>';
    return `<button type="button" class="cap" title="Licht so übernehmen, wie es jetzt ist">📷 übernehmen</button><button type="button" class="fromscene" title="Licht einer oder mehrerer Szenen in diesen Schritt übernehmen">🎬 Szene</button>
      <span class="muted small">${s.fresh ? (typeof s.fresh === 'string' ? esc(s.fresh) + ' ✓ · ' : 'übernommen ✓ · ') : ''}${on} von ${(s.values || []).length} Kanälen an${diff}</span>`;
  };
  const markDirty = () => { dirty = true; box.classList.add('dirty'); };

  function render() {
    q('fnhead').textContent = isSeq() ? 'Licht' : 'Stimmung';
    q('hint').textContent = isSeq() ? 'Schritt antippen, dann unten das Licht einstellen – oder „🎬 Szene“ / „📷 übernehmen“. Halten leer = bis „Weiter“'
      : 'Halten leer = bis „Weiter“ gedrückt wird';
    q('addscene').hidden = !isSeq(); q('livewrap').hidden = !isSeq(); q('gen').hidden = !isSeq();
    // Gesamtdauer: Einblenden + Halten; Schritte „bis Weiter“ warten auf den Knopf
    const waits = draft.filter((s) => s.hold === null || s.hold === undefined).length;
    const ms = draft.reduce((n, s) => n + (s.fadeIn || 0) + (s.hold ?? 0), 0);
    const fmt = (t) => { const x = Math.round(t / 100) / 10; return x >= 60 ? `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')} min` : `${x} s`; };
    q('total').textContent = draft.length ? `Dauer: ${fmt(ms)}${waits ? ` + ${waits}× bis „Weiter“` : ''}` : '';
    if (selIdx !== null && selIdx >= draft.length) selIdx = draft.length ? draft.length - 1 : null;
    q('rows').innerHTML = draft.map((s, i) => `<tr data-i="${i}" class="${isSeq() && i === selIdx ? 'stepsel' : ''}">
      <td><label class="stepmk" title="Markieren (mehrere Schritte gemeinsam ändern)"><input type="checkbox" data-mark ${s.mark ? 'checked' : ''} aria-label="Schritt ${i + 1} markieren"> ${i + 1}</label></td>
      <td data-l="${isSeq() ? 'Licht' : 'Stimmung'}">${isSeq() ? seqCell(s, i) : `<select class="fn" aria-label="Stimmung">${fnOptions(s.function)}</select>`}</td>
      <td data-l="Notiz"><input class="note" aria-label="Notiz Schritt ${i + 1}" value="${esc(s.note || '')}" placeholder="z. B. Evangelium" maxlength="200"></td>
      <td data-l="Einblenden (s)"><input class="fi num" aria-label="Einblenden in Sekunden, Schritt ${i + 1}" type="number" min="0" step="0.5" value="${sec(s.fadeIn)}"></td>
      <td data-l="Halten (s)"><input class="hold num" aria-label="Halten in Sekunden, Schritt ${i + 1}" type="number" min="0" step="0.5" value="${sec(s.hold)}" placeholder="bis Weiter"></td>
      <td class="mv"><button type="button" data-mv="-1" title="nach oben" aria-label="Schritt ${i + 1} nach oben">▲</button><button type="button" data-mv="1" title="nach unten" aria-label="Schritt ${i + 1} nach unten">▼</button><button type="button" data-dup title="Schritt doppeln" aria-label="Schritt ${i + 1} doppeln">⧉</button><button type="button" data-rm title="Schritt entfernen" aria-label="Schritt ${i + 1} entfernen">✕</button></td></tr>`).join('')
      || '<tr><td colspan="6" class="muted">Noch keine Schritte – „＋ Schritt“.</td></tr>';
    const marked = draft.filter((s) => s.mark).length;
    q('bulk').hidden = !marked; q('bulkn').textContent = `${marked} markiert:`;
    light.render();
    preview();
  }
  function read() {
    for (const tr of q('rows').querySelectorAll('tr[data-i]')) {
      const s = draft[Number(tr.dataset.i)];
      if (!isSeq()) s.function = Number(tr.querySelector('.fn').value);
      s.note = tr.querySelector('.note').value.trim();
      const fi = tr.querySelector('.fi').value, h = tr.querySelector('.hold').value;
      s.fadeIn = fi === '' ? 0 : Math.round(Number(fi) * 1000);
      s.hold = h === '' ? null : Math.round(Number(h) * 1000);
    }
  }
  function open(c) {
    cue = c;
    draft = c.steps.map((s) => ({ function: s.function, note: s.note, fadeIn: s.fadeIn, hold: s.hold >= INF ? null : s.hold, values: (s.values || []).map((v) => [...v]) }));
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
    label: () => `Schritt ${selIdx + 1}${draft?.[selIdx]?.note ? ' „' + draft[selIdx].note + '“' : ''}`,
    changed: () => {
      markDirty(); preview();
      const s = draft?.[selIdx]; if (!s) return;
      s.fresh = 'eingestellt';
      // nur die Licht-Zelle dieser und der nächsten Zeile neu (Anzahl, Δ) – die ganze Liste neu zu zeichnen störte das Ziehen der Regler
      for (const i of [selIdx, selIdx + 1]) {
        const td = q('rows').querySelector(`tr[data-i="${i}"] td[data-l="Licht"]`);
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
  api.on('function.state', (d) => { if (cue && d.id === cue.id && d.running && previewOn) { stopPreview(); const l = q('live'); if (l) l.checked = false; banner('Live-Vorschau des Schritts aus, weil die Sequenz jetzt läuft.'); setTimeout(() => banner(''), 3000); } });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-live]')) { if (e.target.checked) preview(); else stopPreview(); } });

  // ---- Szene(n) übernehmen
  let pickDlg = null;
  function scenePicker() {
    if (!pickDlg) {
      pickDlg = document.createElement('dialog');
      pickDlg.className = 'sqscene';
      pickDlg.innerHTML = `<form method="dialog"><h3>Szene übernehmen</h3>
        <p class="small muted" data-pinfo></p><input type="search" data-psearch placeholder="Szene suchen" aria-label="Szene suchen">
        <div class="pick sqpick" data-plist></div>
        <label class="chk"><input type="checkbox" data-pothers checked> übrige Lampen in diesem Schritt ausschalten</label>
        <div class="row end"><button value="cancel">Abbrechen</button><button value="ok" class="primary">Übernehmen</button></div></form>`;
      document.body.append(pickDlg);
      pickDlg.querySelector('[data-psearch]').addEventListener('input', (e) => {
        const t = e.target.value.trim().toLowerCase();
        for (const l of pickDlg.querySelectorAll('[data-plist] label')) l.hidden = t && !l.textContent.toLowerCase().includes(t);
      });
    }
    return pickDlg;
  }
  async function fromScenes(target) {   // target: Index oder 'new'
    const scenes = (st.fnList || []).filter((f) => f.type === 'Scene' && !/ \(Werte\)$/.test(f.name));
    if (!scenes.length) { banner('Im Projekt gibt es noch keine Szene.', 'bad'); return; }
    const dlg = scenePicker();
    dlg.querySelector('[data-pinfo]').textContent = (target === 'new' ? 'Neuer Schritt' : `Schritt ${target + 1}`) + ' bekommt das Licht der gewählten Szene(n). Bei mehreren gewinnt die spätere.';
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
        if (confirm(`Diese Lampen sind noch nicht in der Sequenz: ${nm}.\nMit aufnehmen? (In den anderen Schritten bleiben sie aus.)`)) {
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
      s.fresh = 'aus ' + names.map((n) => '„' + n + '“').join(' + ');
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
    const r = await gen.open({ fixtureIds: [...new Set(base.map((v) => v[0]))], base });
    if (!r || !r.steps.length) return;
    if (r.replace) { if (draft.length && !confirm(`Die bisherigen ${draft.length} Schritte durch ${r.steps.length} neue ersetzen?`)) return; draft.length = 0; }
    const first = draft.length;
    draft.push(...r.steps.map((x) => ({ ...x, fresh: 'erzeugt' })));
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
  q('rows').addEventListener('input', markDirty);
  q('rows').addEventListener('change', (e) => { markDirty(); if (e.target.matches('.fi, .hold') && draft) { read(); render(); } });
  q('rows').addEventListener('click', (e) => {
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
      if ((draft[i].values || []).some((v) => v[2] > 0) && !confirm(`Schritt ${i + 1}: das Licht von jetzt übernehmen? Das ersetzt das bisherige Licht dieses Schritts.`)) return;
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
      banner('Ablauf gespeichert.'); setTimeout(() => banner(''), 2500);
      opts.onSaved?.(r);
    } catch (e) {
      if (e.code === 'conflict') banner('Dieser Ablauf wurde inzwischen auf einem anderen Gerät geändert. Deine Schritte sind noch hier – „Verwerfen“ lädt den neuen Stand, erneut „Speichern“ überschreibt ihn.', 'bad');
      else banner('Speichern: ' + e.message, 'bad');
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
