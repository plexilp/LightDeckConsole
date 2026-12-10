// LightDeck Console – Schritt-Editor für Abläufe (Chaser) und Sequenzen.
// Genutzt im Bereich „Ablauf“ und in Einrichten › Abläufe / Sequenzen.
// Neue Datei für LightDeck Console (Apache-2.0). API: chaser.steps.set, sequence.capture, function.get.
const INF = 4294967294;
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
  const q = (k) => box.querySelector(`[data-${k}]`);
  let cue = null, draft = null, dirty = false;
  const isSeq = () => !!cue?.sequence;
  const fnOptions = (sel) => (st.fnList || []).filter((f) => f.id !== cue?.id)
    .map((f) => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  const seqCell = (s) => {
    const on = (s.values || []).filter((v) => v[2] > 0).length;
    return `<button type="button" class="cap" title="Licht so übernehmen, wie es jetzt ist">📷 übernehmen</button>
      <span class="muted small">${s.fresh ? 'übernommen ✓ · ' : ''}${on} von ${(s.values || []).length} Kanälen an</span>`;
  };
  const markDirty = () => { dirty = true; box.classList.add('dirty'); };

  function render() {
    q('fnhead').textContent = isSeq() ? 'Licht' : 'Stimmung';
    q('hint').textContent = isSeq() ? 'Licht einstellen (Bedienen, Gruppen, Mischpult …), dann beim Schritt „📷 übernehmen“. Halten leer = bis „Weiter“'
      : 'Halten leer = bis „Weiter“ gedrückt wird';
    q('rows').innerHTML = draft.map((s, i) => `<tr data-i="${i}">
      <td>${i + 1}</td>
      <td data-l="${isSeq() ? 'Licht' : 'Stimmung'}">${isSeq() ? seqCell(s) : `<select class="fn" aria-label="Stimmung">${fnOptions(s.function)}</select>`}</td>
      <td data-l="Notiz"><input class="note" aria-label="Notiz Schritt ${i + 1}" value="${esc(s.note || '')}" placeholder="z. B. Evangelium" maxlength="200"></td>
      <td data-l="Einblenden (s)"><input class="fi num" aria-label="Einblenden in Sekunden, Schritt ${i + 1}" type="number" min="0" step="0.5" value="${sec(s.fadeIn)}"></td>
      <td data-l="Halten (s)"><input class="hold num" aria-label="Halten in Sekunden, Schritt ${i + 1}" type="number" min="0" step="0.5" value="${sec(s.hold)}" placeholder="bis Weiter"></td>
      <td class="mv"><button type="button" data-mv="-1" title="nach oben" aria-label="Schritt ${i + 1} nach oben">▲</button><button type="button" data-mv="1" title="nach unten" aria-label="Schritt ${i + 1} nach unten">▼</button><button type="button" data-dup title="Schritt doppeln" aria-label="Schritt ${i + 1} doppeln">⧉</button><button type="button" data-rm title="Schritt entfernen" aria-label="Schritt ${i + 1} entfernen">✕</button></td></tr>`).join('')
      || '<tr><td colspan="6" class="muted">Noch keine Schritte – „＋ Schritt“.</td></tr>';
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
    draft = c.steps.map((s) => ({ function: s.function, note: s.note, fadeIn: s.fadeIn, hold: s.hold >= INF ? null : s.hold, values: s.values }));
    dirty = false; box.classList.remove('dirty');
    box.hidden = false;
    render();
  }
  function close() { draft = null; cue = null; dirty = false; box.classList.remove('dirty'); box.hidden = true; }
  const capture = () => api.call('sequence.capture', { id: cue.id });

  q('add').onclick = () => {
    if (!draft) return;
    read(); markDirty();
    if (isSeq()) {   // neuer Schritt: das Licht von jetzt
      capture().then((r) => { read(); draft.push({ note: '', fadeIn: 0, hold: null, values: r.values, fresh: true }); render(); })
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
  q('rows').addEventListener('change', markDirty);
  q('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr || !draft) return;
    const i = Number(tr.dataset.i);
    const b = e.target.closest('button'); if (!b) return;
    read();
    if (b.dataset.mv) { const j = i + Number(b.dataset.mv); if (j >= 0 && j < draft.length) [draft[i], draft[j]] = [draft[j], draft[i]]; markDirty(); render(); }
    else if (b.hasAttribute('data-rm')) { draft.splice(i, 1); markDirty(); render(); }
    else if (b.hasAttribute('data-dup')) { draft.splice(i + 1, 0, { ...draft[i], fresh: false }); markDirty(); render(); }
    else if (b.classList.contains('cap')) {
      capture().then((r) => { draft[i].values = r.values; draft[i].fresh = true; markDirty(); render(); })
        .catch((err) => banner(err.message, 'bad'));
    }
  });
  q('save').onclick = async () => {
    if (!draft) return;
    read();
    try {
      // Revision vom Öffnen: hat jemand anders den Ablauf inzwischen gespeichert, meldet der Server einen Konflikt
      const rev = Number.isInteger(cue.rev) ? cue.rev : (await api.call('function.get', { id: cue.id })).rev;
      const r = await api.call('chaser.steps.set', { id: cue.id, rev, ...(opts.extra ? opts.extra() : {}), steps: draft.map(({ fresh, ...x }) => x) });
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
