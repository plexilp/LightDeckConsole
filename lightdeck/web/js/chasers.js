// LightDeck Console – Einrichten › Abläufe und Einrichten › Sequenzen (Chaser-Editor wie in QLC+).
// Anlegen, umbenennen, duplizieren, löschen, Schritte bearbeiten, Wiederholen und Richtung, anspielen.
// Neue Datei für LightDeck Console (Apache-2.0). API: cue.get, chaser.create/steps.set, sequence.create, function.*.
import { mountStepEditor, stepsForSave } from './stepeditor.js';
import { listTools, sortedFor } from './listsort.js';

const ORDERS = [['single', 'einmal (bleibt am Ende stehen)'], ['loop', 'immer wieder (Schleife)'], ['pingpong', 'hin und zurück'], ['random', 'zufällig']];

/**
 * @param {{api, st, $, esc, banner}} ctx
 * @param {'Chaser'|'Sequence'} kind
 * @param {HTMLElement} box
 */
export function mountChasers(ctx, kind, box) {
  const { api, st, esc, banner } = ctx;
  const seq = kind === 'Sequence';
  const word = seq ? 'Sequenz' : 'Ablauf';
  box.innerHTML = `<div class="row">
      <label>${word} <select data-sel aria-label="${word}"></select></label>
      <button type="button" data-new class="primary">＋ ${seq ? 'Neue Sequenz' : 'Neuer Ablauf'}</button>
      <button type="button" data-ren title="Umbenennen">✎ Umbenennen</button>
      <button type="button" data-dup title="Kopie anlegen">⧉ Duplizieren</button>
      <button type="button" data-del class="danger" title="Löschen">🗑 Löschen</button>
      <span class="grow"></span>
      <button type="button" data-play title="Mit QLC+ abspielen">▶ Testen</button>
      <button type="button" data-cue title="Im Bereich „Ablauf“ Schritt für Schritt bedienen">⇢ Im Ablauf bedienen</button></div>
    <p class="muted small" data-intro>${seq
      ? 'Eine Sequenz speichert in jedem Schritt eigenes Licht: Licht einstellen (Bedienen, Gruppen, Mischpult …), dann „＋ Schritt“ oder beim Schritt „📷 übernehmen“.'
      : 'Ein Ablauf (Chaser) spielt vorhandene Szenen und Funktionen nacheinander ab. Halten leer = wartet auf „Weiter“ (z. B. im Gottesdienst).'}</p>
    <div class="row" data-optrow>
      <label>Wiederholen <select data-order>${ORDERS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <label>Richtung <select data-dir><option value="forward">vorwärts</option><option value="backward">rückwärts</option></select></label>
      <span class="muted small" data-info></span></div>
    <div class="cueeditor setupsteps" data-editor></div>
    <p class="muted" data-empty hidden></p>`;
  const q = (k) => box.querySelector(`[data-${k}]`);
  let list = [], cue = null, wanted = null, running = false;

  const editor = mountStepEditor(ctx, q('editor'), {
    cancelLabel: '↺ Verwerfen',
    extra: () => ({ runOrder: q('order').value, direction: q('dir').value }),
    onSaved: () => load(cue.id),
    onClose: () => { if (cue) editor.open(cue); },
  });

  async function refreshList() {
    st.fnList = await api.call('function.list');
    list = st.fnList.filter((f) => f.type === kind);
  }
  let loadSeq = 0, active = 0;
  // passive = Neuladen wegen Änderungen von außen: nie während eines eigenen Ladens und nie über einen Entwurf mit ungespeicherten Änderungen
  async function load(id, passive = false) {
    if (passive && (active || optPending)) return;
    const my = passive ? loadSeq : ++loadSeq;
    if (id !== undefined) wanted = id;
    const stale = () => my !== loadSeq || (passive && (active || optPending || editor.dirty));
    if (!passive) active++;
    try {
      await refreshList();
      if (stale()) return;
      const want = id ?? wanted ?? cue?.id ?? list[0]?.id;
      const sel = q('sel');
      sel.innerHTML = sortedFor(seq ? 'sequences' : 'chasers', list).map((f) => `<option value="${f.id}" ${f.id === want ? 'selected' : ''}>${esc(f.name)}</option>`).join('') || `<option value="">(noch ${seq ? 'keine Sequenz' : 'kein Ablauf'})</option>`;
      const f = list.find((x) => x.id === want) || list[0];
      const next = f ? await api.call('cue.get', { id: f.id }) : null;
      if (stale()) return;
      if (next && localOpts && localOpts.id === next.id) { next.runOrder = localOpts.runOrder; next.direction = localOpts.direction; }
      cue = next;
      wanted = cue?.id ?? null;
      running = !!cue?.running;
      render();
    } catch (e) { if (e.code !== 'closed') banner(`${word}: ${e.message}`, 'bad'); }
    finally { if (!passive) active--; }
  }
  function render() {
    const has = !!cue;
    for (const k of ['ren', 'dup', 'del', 'play', 'cue']) q(k).disabled = !has;
    q('optrow').hidden = !has;
    q('empty').hidden = has;
    q('empty').textContent = seq ? 'Noch keine Sequenz – „＋ Neue Sequenz“ speichert als ersten Schritt das Licht, wie es gerade ist.'
      : 'Noch kein Ablauf – „＋ Neuer Ablauf“.';
    if (!has) { editor.close(); return; }
    q('order').value = cue.runOrder || 'single';
    q('dir').value = cue.direction || 'forward';
    q('info').textContent = `${cue.count} Schritte`;
    q('play').textContent = running ? '■ Stopp' : '▶ Testen';
    editor.open(cue);
  }
  // Wiederholen/Richtung: sofort speichern (mit den gespeicherten Schritten, ein offener Entwurf bleibt erhalten)
  // nacheinander speichern; der gewählte Wert gilt sofort lokal (ein Neuladen dazwischen setzt die Auswahl nicht zurück)
  let optChain = Promise.resolve(), optPending = 0, localOpts = null;
  function saveOptions() {
    if (!cue) return;
    cue.runOrder = q('order').value; cue.direction = q('dir').value;
    const c = cue, want = { runOrder: c.runOrder, direction: c.direction };
    localOpts = { id: c.id, ...want };   // gilt, bis das Speichern durch ist – auch gegen ein Neuladen, das schon unterwegs war
    optPending++;
    optChain = optChain.then(async () => {
      try {
        const rev = (await api.call('function.get', { id: c.id })).rev;   // nur Wiederholen/Richtung: Schritte vom letzten Laden
        const r = await api.call('chaser.steps.set', { id: c.id, rev, ...want, steps: stepsForSave(c.steps) });
        if (cue && cue.id === c.id) cue.rev = r.rev;
      } catch (e) { banner(e.message, 'bad'); load(c.id); }
      finally { optPending--; if (!optPending) localOpts = null; }
    });
  }
  q('order').onchange = saveOptions;
  q('dir').onchange = saveOptions;

  const leaveDraft = () => !editor.dirty || confirm('Ungespeicherte Schritte verwerfen?');
  q('sel').onchange = (e) => { if (!leaveDraft()) { e.target.value = String(cue.id); return; } load(Number(e.target.value)); };
  q('new').onclick = async () => {
    if (!leaveDraft()) return;
    const name = prompt(seq ? 'Name der neuen Sequenz – der erste Schritt speichert das Licht, wie es gerade ist:' : 'Name des neuen Ablaufs:',
      (seq ? 'Sequenz ' : 'Ablauf ') + new Date().toLocaleDateString('de-DE'));
    if (!name) return;
    try {
      const c = seq ? await api.call('sequence.create', { name }) : await api.call('chaser.create', { name, steps: [] });
      await load(c.id);
      if (!seq) q('editor').querySelector('[data-add]').click();
    } catch (e) { banner(e.message, 'bad'); }
  };
  q('ren').onclick = async () => {
    const name = prompt('Neuer Name:', cue.name);
    if (!name || name === cue.name) return;
    try { await api.call('function.rename', { id: cue.id, name }); await load(cue.id); } catch (e) { banner(e.message, 'bad'); }
  };
  q('dup').onclick = async () => {
    const name = prompt('Name der Kopie:', cue.name + ' (Kopie)');
    if (!name) return;
    try { const c = await api.call('function.duplicate', { id: cue.id, name }); await load(c.id); banner(`Kopie „${c.name}“ angelegt.`); setTimeout(() => banner(''), 2500); }
    catch (e) { banner(e.message, 'bad'); }
  };
  q('del').onclick = async () => {
    if (!confirm(`„${cue.name}“ löschen?`)) return;
    try {
      await api.call('function.delete', { id: cue.id });   // eine Sequenz nimmt ihre versteckte Werte-Szene mit (Server)
      wanted = null; cue = null; await load();
    } catch (e) { banner(e.message, 'bad'); }
  };
  q('play').onclick = async () => {
    try { await api.call(running ? 'function.stop' : 'function.start', { id: cue.id }); } catch (e) { banner(e.message, 'bad'); }
  };
  q('cue').onclick = () => {
    window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: cue.id }));
    document.querySelector('#areas button[data-area="cue"]')?.click();
  };
  // anderswo angelegt/gelöscht/umbenannt: neu laden, solange nichts Ungespeichertes offen ist
  let listTimer = null;
  api.on('function.list', () => {
    if (box.hidden || editor.dirty) return;
    clearTimeout(listTimer); listTimer = setTimeout(() => load(undefined, true), 200);
  });
  api.on('function.state', (d) => { if (cue && d.id === cue.id) { running = d.running; q('play').textContent = running ? '■ Stopp' : '▶ Testen'; } });

  return {
    show() { if (!editor.dirty) load(); },
    select(id) { wanted = id; },
  };
}
