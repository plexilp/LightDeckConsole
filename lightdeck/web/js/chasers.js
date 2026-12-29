// LightDeck Console – Einrichten › Abläufe und Einrichten › Sequenzen (Chaser-Editor wie in QLC+).
// Anlegen, umbenennen, duplizieren, löschen, Schritte bearbeiten, Wiederholen und Richtung, anspielen.
// Neue Datei für LightDeck Console (Apache-2.0). API: cue.get, chaser.create/steps.set, sequence.create, function.*.
import { mountStepEditor, stepsForSave } from './stepeditor.js';
import { listTools } from './listsort.js';
import { fnOptions } from './fnselect.js';
import { t, tn, locale } from './i18n.js';
import { songOfChaser, partsLine, onSongIndex } from './songindex.js';
import { fnNoteField } from './notes.js';
import { pageHead, moreMenu, mi, emptyCard, infoTip } from './pagekit.js';
import { foldHtml } from './morefold.js';
import { uiConfirm, uiPrompt } from './uidialog.js';

const ORDERS = [['single', t('einmal (bleibt am Ende stehen)')], ['loop', t('immer wieder (Schleife)')], ['pingpong', t('hin und zurück')], ['random', t('zufällig')]];

/**
 * @param {{api, st, $, esc, banner}} ctx
 * @param {'Chaser'|'Sequence'} kind
 * @param {HTMLElement} box
 */
export function mountChasers(ctx, kind, box) {
  const { api, st, esc, banner } = ctx;
  const seq = kind === 'Sequence';
  const word = seq ? t('Sequenz') : t('Ablauf');
  box.innerHTML = `${pageHead({ primary: `<label>${word} <select data-sel aria-label="${word}" translate="no"></select></label>
      <button type="button" data-new class="primary">＋ ${seq ? t('Neue Sequenz') : t('Neuer Ablauf')}</button>`,
      tip: seq ? t('Eine Sequenz speichert in jedem Schritt eigenes Licht: Licht einstellen (Bedienen, Gruppen, Mischpult …), dann „＋ Schritt“ oder beim Schritt „📷 übernehmen“.')
        : t('Ein Ablauf (Chaser) spielt vorhandene Szenen und Funktionen nacheinander ab. Halten leer = wartet auf „Weiter“ (z. B. im Gottesdienst).'), topic: seq ? 'Sequenz' : 'Abläufe',
      info: `<button type="button" data-play title="${t('Mit QLC+ abspielen')}">▶ ${t('Anspielen')}</button>`,
      more: moreMenu([mi('data-cue', '⇢', t('Im Ablauf bedienen'), t('Im Bereich „Ablauf“ Schritt für Schritt bedienen')),
        seq ? '' : mi('data-plan', '📋', t('Im Planer öffnen'), t('Im Planer öffnen: Lieder und Stimmungen ändern, als Text ausgeben, als Vorlage kopieren')),
        mi('data-ren', '✎', t('Umbenennen')), mi('data-dup', '⧉', t('Duplizieren'), t('Kopie anlegen')), mi('data-del', '🗑', t('Löschen'), '', 'danger')], seq ? t('Weitere Aktionen für diese Sequenz') : t('Weitere Aktionen für diesen Ablauf')) })}
    ${foldHtml(seq ? 'seq.more' : 'chaser.more', `${t('Mehr: Wiederholen, Richtung, Notiz')} <small class="muted" data-info></small>`, `<div class="row" data-optrow>
      <label>${t('Wiederholen')} <select data-order>${ORDERS.map(([v, label]) => `<option value="${v}">${label}</option>`).join('')}</select></label>
      <label>${t('Richtung')} <select data-dir><option value="forward">${t('vorwärts')}</option><option value="backward">${t('rückwärts')}</option></select></label></div>
    <div data-fnnotebox></div>`, 'chmore')}
    <div class="cueeditor setupsteps" data-editor></div>
    <div data-empty hidden></div>`;
  const q = (k) => box.querySelector(`[data-${k}]`);
  let list = [], cue = null, wanted = null, running = false;

  const editor = mountStepEditor(ctx, q('editor'), {
    cancelLabel: '↺ ' + t('Verwerfen'),
    extra: () => ({ runOrder: q('order').value, direction: q('dir').value }),
    onSaved: () => load(cue.id),
    onClose: () => { if (cue) editor.open(cue); },
  });

  if (!seq) onSongIndex(() => { if (!box.closest('[hidden]') && !box.hidden) load(undefined, true); });   /* 🎵 in der Auswahl */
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
      /* gruppiert: „🎵 Lieder (› Ordner)“ und „Abläufe (› Ordner)“ bzw. „Sequenzen (› Ordner)“, alphabetisch (fnselect.js) */
      sel.innerHTML = fnOptions(list, { selected: want, none: seq ? t('(noch keine Sequenz)') : t('(noch kein Ablauf)') });
      const f = list.find((x) => x.id === want) || list[0];
      const next = f ? await api.call('cue.get', { id: f.id }) : null;
      if (stale()) return;
      /* derselbe Ablauf ist offen und hat inzwischen ungespeicherte Änderungen (das Laden war schon unterwegs, z. B. Auffrischen nach dem
         Wiederverbinden oder Unterbereich erneut angetippt): Entwurf und Revision vom Öffnen behalten, sonst gingen die Änderungen verloren */
      if (next && cue && next.id === cue.id && editor.dirty) { running = !!next.running; q('play').textContent = running ? '■ ' + t('Stopp') : '▶ ' + t('Anspielen'); return; }
      if (next && localOpts && localOpts.id === next.id) { next.runOrder = localOpts.runOrder; next.direction = localOpts.direction; }
      cue = next;
      wanted = cue?.id ?? null;
      running = !!cue?.running;
      render();
    } catch (e) { if (e.code !== 'closed') banner(seq ? t('Sequenz: {error}', { error: e.message }) : t('Ablauf: {error}', { error: e.message }), 'bad'); }
    finally { if (!passive) active--; }
  }
  function render() {
    const has = !!cue;
    for (const k of ['ren', 'dup', 'del', 'play', 'cue']) q(k).disabled = !has;
    q('optrow').hidden = !has;
    box.querySelector('.chmore').hidden = !has;
    q('empty').hidden = has;
    if (!has && !q('empty').firstChild) q('empty').innerHTML = seq ? emptyCard({ icon: '🎞', title: t('Noch keine Sequenz'),
      text: t('Noch keine Sequenz – „＋ Neue Sequenz“ speichert als ersten Schritt das Licht, wie es gerade ist.') + ' ' + t('Jeder Schritt hat sein eigenes Licht – gut für kleine Lichtfolgen, die keine eigenen Szenen brauchen.'),
      actions: [{ attrs: `data-proxy="#${box.id} [data-new]"`, label: '＋ ' + t('Erste Sequenz anlegen'), primary: true }], topic: 'Sequenz' })
      : emptyCard({ icon: '📋', title: t('Noch kein Ablauf'),
        text: t('Ein Ablauf spielt Szenen nacheinander ab – z. B. ein Gottesdienst von „Einzug“ bis „Segen“. Mit „Weiter“ geht es Schritt für Schritt. Am schnellsten baust du ihn im Planer aus der Liedliste.'),
        actions: [{ attrs: `data-proxy="#${box.id} [data-new]"`, label: '＋ ' + t('Ersten Ablauf anlegen'), primary: true }, { attrs: 'data-proxy="#setupNav button[data-sub=planner]"', label: '📋 ' + t('Im Planer bauen') }, { attrs: 'data-moodpack', label: '✨ ' + t('Stimmungs-Paket …') }], topic: 'Abläufe' });
    if (!has) { editor.close(); q('fnnotebox').innerHTML = ''; delete q('fnnotebox').dataset.id; return; }
    q('order').value = cue.runOrder || 'single';
    q('dir').value = cue.direction || 'forward';
    const sg = !seq && songOfChaser(cue.id);
    q('info').textContent = tn(cue.count, '1 Schritt', '{n} Schritte') + (sg ? ' · 🎵 ' + t('Lied-Ablauf von „{name}“ – Teile und Reihenfolge unter Einrichten › Lieder', { name: sg.title }) : '');
    q('play').textContent = running ? '■ ' + t('Stopp') : '▶ ' + t('Anspielen');
    { const nb = q('fnnotebox'); if (nb.dataset.id !== String(cue.id)) { nb.dataset.id = String(cue.id); nb.innerHTML = fnNoteField(cue.id); } }   /* 📝 Notiz zum Ablauf (notes.js) */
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

  const leaveDraft = async () => !editor.dirty || (await uiConfirm(t('Ungespeicherte Schritte verwerfen?'), { danger: true, ok: t('Verwerfen') }));
  q('sel').onchange = async (e) => { const want = Number(e.target.value); if (!(await leaveDraft())) { e.target.value = String(cue.id); return; } load(want); };
  q('new').onclick = async () => {
    if (!(await leaveDraft())) return;
    const date = new Date().toLocaleDateString(locale());
    const name = (await uiPrompt(seq ? t('Name der neuen Sequenz – der erste Schritt speichert das Licht, wie es gerade ist:') : t('Name des neuen Ablaufs:'),
      seq ? t('Sequenz {date}', { date }) : t('Ablauf {date}', { date })));
    if (!name) return;
    try {
      const c = seq ? await api.call('sequence.create', { name }) : await api.call('chaser.create', { name, steps: [] });
      await load(c.id);
      if (!seq) q('editor').querySelector('[data-add]').click();
    } catch (e) { banner(e.message, 'bad'); }
  };
  q('ren').onclick = async () => {
    const name = (await uiPrompt(t('Neuer Name:'), cue.name));
    if (!name || name === cue.name) return;
    try { await api.call('function.rename', { id: cue.id, name }); await load(cue.id); } catch (e) { banner(e.message, 'bad'); }
  };
  q('dup').onclick = async () => {
    const name = (await uiPrompt(t('Name der Kopie:'), t('{name} (Kopie)', { name: cue.name })));
    if (!name) return;
    try { const c = await api.call('function.duplicate', { id: cue.id, name }); await load(c.id); banner(t('Kopie „{name}“ angelegt.', { name: c.name })); setTimeout(() => banner(''), 2500); }
    catch (e) { banner(e.message, 'bad'); }
  };
  q('del').onclick = async () => {
    if (!(await uiConfirm(t('„{name}“ löschen?', { name: cue.name }), { danger: true, ok: t('Löschen') }))) return;
    try {
      await api.call('function.delete', { id: cue.id });   // eine Sequenz nimmt ihre versteckte Werte-Szene mit (Server)
      wanted = null; cue = null; await load();
    } catch (e) { banner(e.message, 'bad'); }
  };
  q('play').onclick = async () => {
    try { await api.call(running ? 'function.stop' : 'function.start', { id: cue.id }); } catch (e) { banner(e.message, 'bad'); }
  };
  if (q('plan')) q('plan').onclick = () => {   /* Liste dieses Ablaufs im Planer bearbeiten – „✓ Ablauf erstellen“ ändert ihn dann */
    if (!cue) return;
    const b = document.querySelector('#setupNav button[data-sub="planner"]'), sel = document.querySelector('#setupNavSel');
    if (b && b.offsetParent) b.click(); else if (sel) { sel.value = 'planner'; sel.dispatchEvent(new Event('change')); }
    window.dispatchEvent(new CustomEvent('ldc:planner-open', { detail: cue.id }));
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
  api.on('function.state', (d) => { if (cue && d.id === cue.id) { running = d.running; q('play').textContent = running ? '■ ' + t('Stopp') : '▶ ' + t('Anspielen'); } });

  return {
    show() { if (!editor.dirty) load(); },
    select(id) { wanted = id; },
  };
}
