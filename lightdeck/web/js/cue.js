// LightDeck Console – Bereich „Ablauf“ (Cue-Liste): ein Chaser Schritt für Schritt, mit Notizen je Schritt.
// Neue Datei für LightDeck Console (Apache-2.0). API: cue.get/go/back/goto/stop, Ereignis cue.state.
// Sequenzen (QLC+): Schritte mit eigenen Werten, im Editor „📷 übernehmen“ (sequence.create, chaser.steps.set mit capture).
import { mountStepEditor } from './stepeditor.js';
import { trackCue, cueRemaining, fmtRemaining } from './cuetimer.js';
import { t, locale } from './i18n.js';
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
    sel.innerHTML = list.length ? list.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('') : `<option value="">${t('(kein Ablauf im Projekt)')}</option>`;
    const id = list.some((f) => String(f.id) === wanted) ? wanted : (list[0] ? String(list[0].id) : '');
    sel.value = id;
    return id;
  }

  // Zustand (läuft, Schritt, Pause) kommt auch über Ereignisse und Antworten; eine ältere Antwort von cue.get darf ihn nicht zurückdrehen
  let loadSeq = 0, stateSeq = 0;
  async function load(id) {
    const my = ++loadSeq, s0 = stateSeq;
    if (id === '' || id === null) { cue = null; render(); return; }
    let c = null;
    try { c = await api.call('cue.get', { id: Number(id) }); } catch (_) { c = null; }
    if (my !== loadSeq) return;
    if (c && cue && cue.id === c.id && s0 !== stateSeq) { c.running = cue.running; c.step = cue.step; c.paused = cue.paused; }
    cue = c;
    render();
  }

  const stepAt = (i) => (cue && i >= 0 && i < cue.steps.length ? cue.steps[i] : null);
  function render() {
    trackCue(cue); renderTimer();
    const info = $('#cueInfo');
    if (!cue) {
      $('#cueCur').textContent = '–'; $('#cueCurNote').textContent = ''; $('#cueNext').textContent = '–'; $('#cueNextNote').textContent = '';
      $('#cueList').innerHTML = `<li class="empty">${t('Für einen Ablauf ein Lauflicht (Chaser) mit Schritten anlegen. Notizen je Schritt erscheinen hier groß.')}</li>`;
      info.textContent = '';
      return;
    }
    const cur = cue.running ? stepAt(cue.step) : null;
    const nextIndex = cue.running ? cue.step + 1 : 0;
    const next = stepAt(nextIndex);
    $('#cueCur').textContent = cur ? `${cue.step + 1}. ${cur.name || t('(leer)')}` : (cue.running ? '…' : t('noch nicht gestartet'));
    $('#cueCurNote').textContent = cur?.note || '';
    $('#cueNext').textContent = next ? `${nextIndex + 1}. ${next.name || t('(leer)')}` : (cue.running ? t('Ende des Ablaufs') : '–');
    $('#cueNextNote').textContent = next?.note || '';
    info.textContent = t('{n} Schritte', { n: cue.count }) + (cue.running ? ' · ' + t('läuft') : '');
    $('#cueGo').textContent = cue.running ? t('Weiter ▶') : t('Start ▶');
    $('#cueList').innerHTML = cue.steps.map((s) => `<li data-step="${s.index}" class="${cue.running && s.index === cue.step ? 'cur' : ''} ${s.index === nextIndex && next ? 'next' : ''}">
      <span class="n">${s.index + 1}</span><span><b>${esc(s.name || t('(leer)'))}</b>${s.note ? `<br><span class="note">${esc(s.note)}</span>` : ''}</span>
      <span class="t">${s.fadeIn ? t('Einblenden {time}', { time: secs(s.fadeIn) }) + ' · ' : ''}${s.hold >= 4294967294 ? t('bis „Weiter“') : t('Halten {time}', { time: secs(s.hold) })}</span></li>`).join('');
    $('#cueList li.cur')?.scrollIntoView({ block: 'nearest' });
  }

  async function act(method, extra = {}) {
    // Auswahl gerade gewechselt, Daten noch unterwegs: erst den gewählten Ablauf laden – sonst ginge der Knopf an den alten
    // maßgeblich ist der gewünschte Ablauf (wanted) – die Auswahlliste kann einen eben angelegten noch nicht kennen
    const selId = Number(wanted || $('#cueSel')?.value);
    if (selId && cue?.id !== selId) await load(selId);
    const shown = Number($('#cueSel')?.value);
    if (!cue && shown && shown !== selId) { wanted = String(shown); await load(shown); }   // gewünschter Ablauf gelöscht: der angezeigte
    if (!cue) return;
    if (!canOperate()) { askLogin(); return; }
    try {
      const r = await api.call(method, { id: cue.id, ...extra });
      stateSeq++; cue.running = r.running; cue.step = r.step; if ('paused' in r) cue.paused = r.paused; render();
    } catch (e) { banner(t('Ablauf: {error}', { error: e.message }), 'bad'); }
  }
  // Countdown für Schritte mit fester Haltezeit (und Pause)
  function renderTimer() {
    const box = $('#cueTimer'); if (!box) return;
    const paused = !!(cue?.running && cue.paused);
    $('#cuePaused').hidden = !paused;
    $('#areaCue .cuecard.cur')?.classList.toggle('paused', paused);
    // Pause immer neben Weiter/Stopp (auch bei Schritten „bis Weiter“), solange der Ablauf läuft
    const pb = $('#cuePause');
    pb.disabled = !cue?.running;
    pb.innerHTML = paused ? `▶<span class="lbl"> ${t('Fortsetzen')}</span>` : `<svg class="ic" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z"/></svg><span class="lbl"> ${t('Pause')}</span>`;
    pb.setAttribute('aria-label', paused ? t('Fortsetzen') : t('Pause'));
    pb.classList.toggle('paused', paused);
    const step = cue && cue.running ? stepAt(cue.step) : null;
    const left = cueRemaining(cue, step);
    box.hidden = left === null;
    if (left === null) return;
    const total = (Number(step.fadeIn) || 0) + Number(step.hold);
    $('#cueTimerBar').style.width = (total > 0 ? Math.max(0, Math.min(100, (left / total) * 100)) : 0) + '%';
    $('#cueTimerText').textContent = cue.paused ? t('angehalten – noch {time}', { time: fmtRemaining(left) }) : t('noch {time}', { time: fmtRemaining(left) });
    box.classList.toggle('paused', !!cue.paused);
  }
  setInterval(() => { if (!$('#areaCue').hidden) renderTimer(); }, 250);
  $('#cuePause').onclick = () => act('cue.pause', { on: !cue?.paused });   // ausdrücklich, kein Umschalten (doppelter Tipp)

  $('#cueSel').addEventListener('change', (e) => { wanted = e.target.value; localStorage.setItem(PREF, wanted); load(wanted); });
  // aus „Einrichten › Alle Funktionen“: diesen Ablauf wählen
  window.addEventListener('ldc:cue-select', (e) => { wanted = String(e.detail); localStorage.setItem(PREF, wanted); renderSelect(); load(wanted); });
  // im Planer öffnen (Einrichten › Planer): gespeicherter Plan oder aus den Schritten gebaut
  $('#cuePlan').onclick = () => {
    if (!cue) return;
    document.querySelector('#areas button[data-area="setup"]')?.click();
    const b = document.querySelector('#setupNav button[data-sub="planner"]'), sel = document.querySelector('#setupNavSel');
    if (b && b.offsetParent) b.click(); else if (sel) { sel.value = 'planner'; sel.dispatchEvent(new Event('change')); }
    window.dispatchEvent(new CustomEvent('ldc:planner-open', { detail: cue.id }));
  };
  // Umschalter „Liste | Lied“: Lied-Ansicht (songview.js) statt der Schrittliste; jedes Gerät merkt sich seine Wahl
  const sv = ctx.songView;
  let mode = localStorage.getItem('ldc.cue.mode') === 'song' && sv ? 'song' : 'list';
  function applyMode() {
    document.body.classList.toggle('cue-song', mode === 'song');
    $('#songView').hidden = mode !== 'song';
    for (const b of $('#cueMode').querySelectorAll('button')) { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); }
    if (mode === 'song') { sv.render($('#songView')); sv.load(); }
  }
  $('#cueMode').hidden = !sv;
  $('#cueMode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]'); if (!b) return;
    mode = b.dataset.mode; localStorage.setItem('ldc.cue.mode', mode); applyMode();
  });
  $('#songView').addEventListener('click', (e) => sv?.act(e.target));
  applyMode();
  $('#cueGo').onclick = () => act('cue.go');
  $('#cueBack').onclick = () => act('cue.back');
  $('#cueStop').onclick = () => act('cue.stop');
  $('#cueList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-step]');
    if (li) act('cue.goto', { step: Number(li.dataset.step) });
  });

  // ---------------------------------------------------------------- Bearbeiten (ab Techniker): gemeinsamer Schritt-Editor
  const editor = mountStepEditor(ctx, $('#cueEditor'), {
    prefix: 'ce',
    onSaved: async () => { endEdit(); await load(String(cue.id)); },
    onClose: () => endEdit(),
  });
  function startEdit() { if (!cue) return; document.body.classList.add('cue-editing'); editor.open(cue); }
  function endEdit() { document.body.classList.remove('cue-editing'); editor.close(); }
  $('#cueEdit').onclick = () => (editor.isOpen ? endEdit() : startEdit());
  $('#cueDup').onclick = async () => {
    if (!cue) return;
    const name = prompt(t('Name der Kopie:'), t('{name} (Kopie)', { name: cue.name }));
    if (!name) return;
    try {
      const c = await api.call('function.duplicate', { id: cue.id, name });
      wanted = String(c.id); localStorage.setItem(PREF, wanted);
      st.fnList = await api.call('function.list');
      renderSelect(); await load(wanted);
      banner(t('Kopie „{name}“ angelegt.', { name: c.name })); setTimeout(() => banner(''), 2500);
    } catch (e) { banner(e.message, 'bad'); }
  };
  $('#cueNewSeq').onclick = async () => {
    const name = prompt(t('Name der neuen Sequenz – der erste Schritt speichert das Licht, wie es gerade ist:'), t('Sequenz {date}', { date: new Date().toLocaleDateString(locale()) }));
    if (!name) return;
    try {
      const c = await api.call('sequence.create', { name });
      wanted = String(c.id); localStorage.setItem(PREF, wanted);
      st.fnList = await api.call('function.list');
      renderSelect(); await load(wanted);
      startEdit();
      banner(t('Sequenz angelegt. Licht für den nächsten Schritt einstellen, dann „＋ Schritt“.')); setTimeout(() => banner(''), 5000);
    } catch (e) { banner(e.message, 'bad'); }
  };
  $('#cueNew').onclick = async () => {
    const name = prompt(t('Name des neuen Ablaufs:'), t('Gottesdienst {date}', { date: new Date().toLocaleDateString(locale()) }));
    if (!name) return;
    try {
      const c = await api.call('chaser.create', { name, steps: [] });
      wanted = String(c.id); localStorage.setItem(PREF, wanted);
      st.fnList = await api.call('function.list');
      renderSelect(); await load(wanted);
      startEdit(); $('#ceAdd').click();
    } catch (e) { banner(e.message, 'bad'); }
  };

  api.on('cue.state', (d) => { if (cue && d.id === cue.id) { stateSeq++; cue.running = d.running; cue.step = d.step; cue.paused = !!d.paused; render(); } });
  api.on('function.state', (d) => { if (cue && d.id === cue.id) { stateSeq++; cue.running = d.running; if (!d.running) cue.step = -1; render(); } });

  return {
    /** nach dem Laden der Show: Auswahl und Schritte neu holen */
    refresh() { return load(renderSelect()); },
    /** Tasten im Bereich „Ablauf“ (auch Präsentations-Fernbedienungen: Bild ↑/↓) */
    key(e) {
      if (mode === 'song') {
        if (['Enter', 'PageDown', 'ArrowRight'].includes(e.key)) { sv.call('song.next'); return true; }
        if (['PageUp', 'ArrowLeft'].includes(e.key)) { sv.call('song.prev'); return true; }
        return false;
      }
      if (['Enter', 'PageDown', 'ArrowRight'].includes(e.key)) { act('cue.go'); return true; }
      if (['PageUp', 'ArrowLeft'].includes(e.key)) { act('cue.back'); return true; }
      return false;
    },
    get current() { return cue; },
  };
}
