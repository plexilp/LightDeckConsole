// LightDeck Console – Bereich „Ablauf“ (Cue-Liste): ein Chaser Schritt für Schritt, mit Notizen je Schritt.
// Neue Datei für LightDeck Console (Apache-2.0). API: cue.get/go/back/goto/stop, Ereignis cue.state.
// Sequenzen (QLC+): Schritte mit eigenen Werten, im Editor „📷 übernehmen“ (sequence.create, chaser.steps.set mit capture).
const PREF = 'ldc.cue.id';
const secs = (ms) => (ms >= 4294967294 ? '∞' : ms >= 60000 ? `${Math.round(ms / 60000)} min` : `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s`);

/**
 * @param {{api, st, $, esc, banner, askLogin, canOperate}} ctx
 */
export function mountCue(ctx) {
  const { api, st, $, esc, banner, askLogin, canOperate } = ctx;
  let cue = null;          // { id, name, running, step, count, steps: [{ index, name, note, fadeIn, hold }] }
  let wanted = localStorage.getItem(PREF);

  const chasers = () => (st.fnList || []).filter((f) => f.type === 'Chaser' || f.type === 'Sequence');

  function renderSelect() {
    const list = chasers();
    const sel = $('#cueSel');
    sel.innerHTML = list.length ? list.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('') : '<option value="">(kein Ablauf im Projekt)</option>';
    const id = list.some((f) => String(f.id) === wanted) ? wanted : (list[0] ? String(list[0].id) : '');
    sel.value = id;
    return id;
  }

  async function load(id) {
    if (id === '' || id === null) { cue = null; render(); return; }
    try { cue = await api.call('cue.get', { id: Number(id) }); } catch (_) { cue = null; }
    render();
  }

  const stepAt = (i) => (cue && i >= 0 && i < cue.steps.length ? cue.steps[i] : null);
  function render() {
    const info = $('#cueInfo');
    if (!cue) {
      $('#cueCur').textContent = '–'; $('#cueCurNote').textContent = ''; $('#cueNext').textContent = '–'; $('#cueNextNote').textContent = '';
      $('#cueList').innerHTML = '<li class="empty">Für einen Ablauf ein Lauflicht (Chaser) mit Schritten anlegen. Notizen je Schritt erscheinen hier groß.</li>';
      info.textContent = '';
      return;
    }
    const cur = cue.running ? stepAt(cue.step) : null;
    const nextIndex = cue.running ? cue.step + 1 : 0;
    const next = stepAt(nextIndex);
    $('#cueCur').textContent = cur ? `${cue.step + 1}. ${cur.name || '(leer)'}` : (cue.running ? '…' : 'noch nicht gestartet');
    $('#cueCurNote').textContent = cur?.note || '';
    $('#cueNext').textContent = next ? `${nextIndex + 1}. ${next.name || '(leer)'}` : (cue.running ? 'Ende des Ablaufs' : '–');
    $('#cueNextNote').textContent = next?.note || '';
    info.textContent = `${cue.count} Schritte${cue.running ? ' · läuft' : ''}`;
    $('#cueGo').textContent = cue.running ? 'Weiter ▶' : 'Start ▶';
    $('#cueList').innerHTML = cue.steps.map((s) => `<li data-step="${s.index}" class="${cue.running && s.index === cue.step ? 'cur' : ''} ${s.index === nextIndex && next ? 'next' : ''}">
      <span class="n">${s.index + 1}</span><span><b>${esc(s.name || '(leer)')}</b>${s.note ? `<br><span class="note">${esc(s.note)}</span>` : ''}</span>
      <span class="t">${s.fadeIn ? 'Einblenden ' + secs(s.fadeIn) + ' · ' : ''}${s.hold >= 4294967294 ? 'bis „Weiter“' : 'Halten ' + secs(s.hold)}</span></li>`).join('');
    $('#cueList li.cur')?.scrollIntoView({ block: 'nearest' });
  }

  async function act(method, extra = {}) {
    if (!cue) return;
    if (!canOperate()) { askLogin(); return; }
    try {
      const r = await api.call(method, { id: cue.id, ...extra });
      cue.running = r.running; cue.step = r.step; render();
    } catch (e) { banner('Ablauf: ' + e.message, 'bad'); }
  }

  $('#cueSel').addEventListener('change', (e) => { wanted = e.target.value; localStorage.setItem(PREF, wanted); load(wanted); });
  // aus „Einrichten › Alle Funktionen“: diesen Ablauf wählen
  window.addEventListener('ldc:cue-select', (e) => { wanted = String(e.detail); localStorage.setItem(PREF, wanted); renderSelect(); load(wanted); });
  $('#cueGo').onclick = () => act('cue.go');
  $('#cueBack').onclick = () => act('cue.back');
  $('#cueStop').onclick = () => act('cue.stop');
  $('#cueList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-step]');
    if (li) act('cue.goto', { step: Number(li.dataset.step) });
  });

  // ---------------------------------------------------------------- Bearbeiten (ab Techniker)
  let draft = null;   // [{ function, note, fadeIn, hold }] in ms, hold null = bis „Weiter“
  const fnOptions = (sel) => (st.fnList || []).filter((f) => f.type !== 'Chaser' || f.id !== cue?.id)
    .map((f) => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  const sec = (ms) => (ms === null || ms === undefined || ms >= 4294967294 ? '' : String(Math.round(ms / 100) / 10));
  // Sequenz: jeder Schritt hat eigene Werte – „📷 Licht übernehmen“ speichert, was QLC+ gerade ausgibt
  const isSeq = () => !!cue?.sequence;
  const seqCell = (s) => {
    const on = (s.values || []).filter((v) => v[2] > 0).length;
    return `<button class="cap" title="Licht so übernehmen, wie es jetzt ist">📷 übernehmen</button>
      <span class="muted small">${s.fresh ? 'übernommen ✓ · ' : ''}${on} von ${(s.values || []).length} Kanälen an</span>`;
  };
  function renderEditor() {
    $('#ceFnHead').textContent = isSeq() ? 'Licht' : 'Stimmung';
    $('#ceHint').textContent = isSeq() ? 'Licht einstellen (Bedienen, Gruppen, Mischpult …), dann beim Schritt „📷 übernehmen“. Halten leer = bis „Weiter“'
      : 'Halten leer = bis „Weiter“ gedrückt wird';
    $('#ceRows').innerHTML = draft.map((s, i) => `<tr data-i="${i}">
      <td>${i + 1}</td>
      <td>${isSeq() ? seqCell(s) : `<select class="fn" aria-label="Stimmung">${fnOptions(s.function)}</select>`}</td>
      <td><input class="note" value="${esc(s.note || '')}" placeholder="z. B. Evangelium" maxlength="200"></td>
      <td><input class="fi num" type="number" min="0" step="0.5" value="${sec(s.fadeIn)}"></td>
      <td><input class="hold num" type="number" min="0" step="0.5" value="${sec(s.hold)}" placeholder="bis Weiter"></td>
      <td class="mv"><button data-mv="-1" title="nach oben">▲</button><button data-mv="1" title="nach unten">▼</button><button data-rm title="Schritt entfernen">✕</button></td></tr>`).join('')
      || '<tr><td colspan="6" class="muted">Noch keine Schritte – „＋ Schritt“.</td></tr>';
  }
  function readEditor() {
    for (const tr of document.querySelectorAll('#ceRows tr[data-i]')) {
      const s = draft[Number(tr.dataset.i)];
      if (!isSeq()) s.function = Number(tr.querySelector('.fn').value);
      s.note = tr.querySelector('.note').value.trim();
      const fi = tr.querySelector('.fi').value, h = tr.querySelector('.hold').value;
      s.fadeIn = fi === '' ? 0 : Math.round(Number(fi) * 1000);
      s.hold = h === '' ? null : Math.round(Number(h) * 1000);
    }
  }
  function startEdit() {
    if (!cue) return;
    draft = cue.steps.map((s) => ({ function: s.function, note: s.note, fadeIn: s.fadeIn, hold: s.hold >= 4294967294 ? null : s.hold, values: s.values }));
    document.body.classList.add('cue-editing'); $('#cueEditor').hidden = false;
    renderEditor();
  }
  function endEdit() { draft = null; document.body.classList.remove('cue-editing'); $('#cueEditor').hidden = true; }
  $('#cueEdit').onclick = () => (draft ? endEdit() : startEdit());
  $('#ceCancel').onclick = endEdit;
  $('#ceAdd').onclick = () => {
    readEditor();
    if (isSeq()) {   // neuer Schritt: das Licht von jetzt
      api.call('sequence.capture', { id: cue.id }).then((r) => { readEditor(); draft.push({ note: '', fadeIn: 0, hold: null, values: r.values, fresh: true }); renderEditor(); })
        .catch((err) => banner(err.message, 'bad'));
      return;
    }
    else { const first = (st.fnList || []).find((f) => f.type === 'Scene'); draft.push({ function: first?.id ?? 0, note: '', fadeIn: 0, hold: null }); }
    renderEditor();
  };
  $('#ceRows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const i = Number(tr.dataset.i);
    readEditor();
    if (e.target.dataset.mv) { const j = i + Number(e.target.dataset.mv); if (j >= 0 && j < draft.length) [draft[i], draft[j]] = [draft[j], draft[i]]; renderEditor(); }
    if (e.target.hasAttribute('data-rm')) { draft.splice(i, 1); renderEditor(); }
    if (e.target.classList.contains('cap')) {
      api.call('sequence.capture', { id: cue.id }).then((r) => { draft[i].values = r.values; delete draft[i].capture; draft[i].fresh = true; renderEditor(); })
        .catch((err) => banner(err.message, 'bad'));
    }
  });
  $('#ceSave').onclick = async () => {
    readEditor();
    try {
      const rev = (await api.call('function.get', { id: cue.id })).rev;
      await api.call('chaser.steps.set', { id: cue.id, rev, steps: draft.map(({ fresh, ...x }) => x) });
      endEdit(); await load(String(cue.id));
      banner('Ablauf gespeichert.'); setTimeout(() => banner(''), 2500);
    } catch (e) { banner('Speichern: ' + e.message, 'bad'); }
  };
  $('#cueDup').onclick = async () => {
    if (!cue) return;
    const name = prompt('Name der Kopie:', cue.name + ' (Kopie)');
    if (!name) return;
    try {
      const c = await api.call('function.duplicate', { id: cue.id, name });
      wanted = String(c.id); localStorage.setItem(PREF, wanted);
      st.fnList = await api.call('function.list');
      renderSelect(); await load(wanted);
      banner(`Kopie „${c.name}“ angelegt.`); setTimeout(() => banner(''), 2500);
    } catch (e) { banner(e.message, 'bad'); }
  };
  $('#cueNewSeq').onclick = async () => {
    const name = prompt('Name der neuen Sequenz – der erste Schritt speichert das Licht, wie es gerade ist:', 'Sequenz ' + new Date().toLocaleDateString('de-DE'));
    if (!name) return;
    try {
      const c = await api.call('sequence.create', { name });
      wanted = String(c.id); localStorage.setItem(PREF, wanted);
      st.fnList = await api.call('function.list');
      renderSelect(); await load(wanted);
      startEdit();
      banner('Sequenz angelegt. Licht für den nächsten Schritt einstellen, dann „＋ Schritt“.'); setTimeout(() => banner(''), 5000);
    } catch (e) { banner(e.message, 'bad'); }
  };
  $('#cueNew').onclick = async () => {
    const name = prompt('Name des neuen Ablaufs:', 'Gottesdienst ' + new Date().toLocaleDateString('de-DE'));
    if (!name) return;
    try {
      const c = await api.call('chaser.create', { name, steps: [] });
      wanted = String(c.id); localStorage.setItem(PREF, wanted);
      st.fnList = await api.call('function.list');
      renderSelect(); await load(wanted);
      startEdit(); $('#ceAdd').click();
    } catch (e) { banner(e.message, 'bad'); }
  };

  api.on('cue.state', (d) => { if (cue && d.id === cue.id) { cue.running = d.running; cue.step = d.step; render(); } });
  api.on('function.state', (d) => { if (cue && d.id === cue.id) { cue.running = d.running; if (!d.running) cue.step = -1; render(); } });

  return {
    /** nach dem Laden der Show: Auswahl und Schritte neu holen */
    refresh() { return load(renderSelect()); },
    /** Tasten im Bereich „Ablauf“ (auch Präsentations-Fernbedienungen: Bild ↑/↓) */
    key(e) {
      if (['Enter', 'PageDown', 'ArrowRight'].includes(e.key)) { act('cue.go'); return true; }
      if (['PageUp', 'ArrowLeft'].includes(e.key)) { act('cue.back'); return true; }
      return false;
    },
    get current() { return cue; },
  };
}
