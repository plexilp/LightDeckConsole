// LightDeck Console – Bereich „Ablauf“ (Cue-Liste): ein Chaser Schritt für Schritt, mit Notizen je Schritt.
// Neue Datei für LightDeck Console (Apache-2.0). API: cue.get/go/back/goto/stop, Ereignis cue.state.
// Sequenzen (QLC+): Schritte mit eigenen Werten, im Editor „📷 übernehmen“ (sequence.create, chaser.steps.set mit capture).
import { mountStepEditor } from './stepeditor.js';
import { trackCue, cueRemaining, fmtRemaining } from './cuetimer.js';
import { t, locale } from './i18n.js';
import { songOfChaser, onSongIndex, partsLine } from './songindex.js';
import { KINDS } from './songs.js';
import { fnOptions } from './fnselect.js';
import { uiSelect } from './uiselect.js';
import { emptyCard } from './pagekit.js';
import { frameFade, setBlindSource } from './statusframes.js';
import { stepLook, lookStore } from './core/probe.js';   /* 🎭 Probe: Schritt als Vorschau im Raumbild (Paket 3) */
import { openPrint } from './print.js';
import { stepTitle, stepText, fnNote, onFnNotes, songByChaser, songHasNotes, songNotesHtml, lineupSummary, notesShown, setNotesShown, onNotesToggle } from './notes.js';
import { uiPrompt } from './uidialog.js';
const PREF = 'ldc.cue.id';
const secs = (ms) => (ms >= 4294967294 ? '∞' : ms >= 60000 ? `${Math.round(ms / 60000)} min` : `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s`);

/**
 * @param {{api, st, $, esc, banner, askLogin, canOperate}} ctx
 */
export function mountCue(ctx) {
  const { api, st, $, esc, banner, askLogin, canOperate } = ctx;
  let cue = null;          // { id, name, running, step, count, steps: [{ index, name, note, fadeIn, hold }] }
  let wanted = localStorage.getItem(PREF);
  // ---- 🎭 Probe: Schritte nur hier im Browser durchgehen – keine Befehle ans Licht, das Raumbild zeigt den Schritt (st.preview)
  let probe = null;          // { step: -1 … count-1 } solange die Probe läuft
  const view = () => (probe ? { running: probe.step >= 0, step: probe.step, paused: false } : cue || { running: false, step: -1 });

  const chasers = () => (st.fnList || []).filter((f) => f.type === 'Chaser' || f.type === 'Sequence');

  function renderSelect() {
    const list = chasers();
    const sel = $('#cueSel');
    const id = list.some((f) => String(f.id) === wanted) ? wanted : (list[0] ? String(list[0].id) : '');
    /* gruppiert: „🎵 Lieder (› Ordner)“, „Abläufe (› Ordner)“, „Sequenzen“ – alphabetisch (fnselect.js) */
    sel.innerHTML = fnOptions(list, { selected: id, none: t('(kein Ablauf im Projekt)') });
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
  // ---- Lieder im Ablauf: Schritte, die ein Lied-Ablauf sind, zeigen 🎵, Titel und Teile; der laufende zeigt die Teile zum Antippen
  let song = null;   // letzter song.state (über die Lied-Ansicht, songview.js)
  const kindLabel = (k) => KINDS[k]?.label || k || '';
  const partName = (p) => p?.name || kindLabel(p?.kind);
  /** läuft dieses Lied gerade (song.state), und ist es der Schritt s? */
  const songLive = (s) => !!(song?.running && song.chaser === s.function);
  const stepName = (s) => { const sg = songOfChaser(s.function); return sg ? '🎵 ' + sg.title : isShow(s) ? '🎬 ' + (s.name || t('(leer)')) : (s.name || t('(leer)')); };
  // ---- Shows im Ablauf (showview.js): der laufende Show-Schritt zeigt Fortschritt, Zeit und Marker zum Springen
  const isShow = (s) => 'showAuto' in s || (st.fnList || []).some((f) => f.id === s.function && f.type === 'Show');
  const showPart = (s, isCur) => (isCur && isShow(s) && ctx.showView ? ctx.showView.host('inline', s.function) : '');
  const holdText = (s) => (isShow(s) && s.hold >= 4294967294 ? (s.showAuto ? t('nach Ende der Show weiter') : t('bis „Weiter“ (Show)')) : s.hold >= 4294967294 ? t('bis „Weiter“') : t('Halten {time}', { time: secs(s.hold) }));
  // ---- Notizen (notes.js): Schritt-Notiz (ab Zeile 2), Lied-Notizen mit Teil und Besetzung, Notiz der Funktion
  const showNotes = () => notesShown('cue');
  const hasNotes = (s) => !!(s && (stepText(s.note) || songHasNotes(songByChaser(s.function)) || fnNote(s.function)));
  /** ausführlicher Notiz-Block (aktueller Schritt) */
  function notesFor(s, isCur) {
    if (!s) return '';
    const out = [];
    const tx = stepText(s.note);
    if (tx) out.push(`<div class="nt-step nt-text">${esc(tx)}</div>`);
    const sg = songByChaser(s.function);
    if (sg) out.push(songNotesHtml(sg, isCur && songLive(s) ? song.part : null, { esc, bare: true }));
    const fn = fnNote(s.function);
    if (fn) out.push(`<div class="nt-fn"><small class="muted" translate="no">${esc(s.name || '')}:</small> <span class="nt-text">${esc(fn)}</span></div>`);
    return out.join('');
  }
  /** kurze Vorschau (nächster Schritt): eine Zeile Text */
  function notesShort(s) {
    if (!s) return '';
    const sg = songByChaser(s.function);
    return [stepText(s.note), sg?.notes, sg ? lineupSummary(sg.lineup) : '', fnNote(s.function)].filter((x) => x && String(x).trim())
      .map((x) => String(x).trim().replace(/\s*\n\s*/g, ' / ')).join(' · ');
  }
  function songParts(s, isCur) {
    const sg = songOfChaser(s.function); if (!sg) return '';
    if (isCur && songLive(s)) {
      const cur = song.index, nxt = song.next ? cur + 1 : -1;
      return `<div class="cuesongparts live" role="group" aria-label="${t('Teile – antippen springt dorthin')}">${(song.parts || []).map((p, i) => `<button type="button" data-cpart="${i}" class="${i === cur ? 'cur' : ''} ${i === nxt ? 'next' : ''}" style="--c:${esc(p.color || KINDS[p.kind]?.color || '#56607a')}" ${i === cur ? 'aria-current="step"' : ''}>${esc(partName(p))}</button>`).join('')}
        <span class="cuesongctl"><button type="button" data-csong="prev" aria-label="${t('voriger Teil')}" title="${t('voriger Teil')}" ${cur > 0 ? '' : 'disabled'}>◀</button><button type="button" data-csong="next" class="go" title="${t('nächster Teil im Lied')}" ${song.next ? '' : 'disabled'}>${t('Weiter')} ▶</button></span></div>`;
    }
    return `<div class="cuesongparts"><span class="muted small">${t('Lied')}: ${esc(partsLine(sg))}</span></div>`;
  }
  /** schmale Leiste oben (klebt beim Scrollen): laufendes Lied, Teil, als Nächstes, Zurück/Weiter */
  function renderSongBar() {
    const bar = $('#cueSongBar'); if (!bar) return;
    const on = !!(song?.running && song.song);
    bar.hidden = !on;
    if (!on) { bar._sig = ''; return; }
    const sg = songByChaser(song.chaser), nOpen = localStorage.getItem('ldc.cue.songnotes') === '1';
    const nHtml = songHasNotes(sg) ? songNotesHtml(sg, song.part, { esc, bare: true }) : '';
    const sig = JSON.stringify([song.title, song.index, song.name, song.kind, song.next, song.parts?.length, nHtml, nOpen]);
    if (bar._sig === sig) return;
    bar._sig = sig;
    bar.classList.toggle('hasnotes', !!nHtml);
    const cur = (song.parts || [])[song.index];
    bar.innerHTML = `<button type="button" class="csbinfo" data-csong="show" title="${t('Zum Lied in der Liste')}" style="--c:${esc(cur?.color || KINDS[song.kind]?.color || '#56607a')}">
        <span class="csbt">🎵 <b>${esc(song.title)}</b></span><span class="csbp">${esc(partName({ name: song.name, kind: song.kind }))}<small> · ${song.next ? esc(t('als Nächstes: {name}', { name: partName(song.next) })) : t('Ende des Lieds')}</small></span></button>
      <button type="button" data-csong="prev" aria-label="${t('voriger Teil')}" title="${t('voriger Teil')}" ${song.index > 0 ? '' : 'disabled'}>◀</button>
      <button type="button" data-csong="next" class="go" title="${t('nächster Teil im Lied')}" ${song.next ? '' : 'disabled'}><span>${t('Weiter')} ▶</span>${song.next ? `<small>${esc(partName(song.next))}</small>` : ''}</button>`
      + (nHtml ? `<button type="button" data-csong="notes" class="csbnbtn ${nOpen ? 'on' : ''}" aria-expanded="${nOpen}" aria-controls="cueSongNotes" title="${t('Notizen zum Lied ein-/ausklappen')}" aria-label="${t('Notizen zum Lied')}">📝</button>
        <div class="csbnotes notesblk" id="cueSongNotes" ${nOpen ? '' : 'hidden'}>${nHtml}</div>` : '');
  }
  function songAct(b) {
    const sv = ctx.songView; if (!sv) return;
    if (b.dataset.cpart !== undefined) sv.call('song.go', { song: song?.song, index: Number(b.dataset.cpart) });
    else if (b.dataset.csong === 'notes') { localStorage.setItem('ldc.cue.songnotes', localStorage.getItem('ldc.cue.songnotes') === '1' ? '0' : '1'); renderSongBar(); }
    else if (b.dataset.csong === 'show') $('#cueList li.cur')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    else if (b.dataset.csong) sv.call('song.' + b.dataset.csong);
  }
  let scrolledTo = null, fadeKey = null;
  /** kleine Vorschau des nächsten Schritts (Lampen von oben in ihren Farben) unter „Als Nächstes“ */
  let lastNext = null;
  window.addEventListener('ldc:minirot', () => renderNextPreview(lastNext));
  function renderNextPreview(next) {
    lastNext = next;
    const card = $('#areaCue .cuecard.next'); if (!card) return;
    let box = card.querySelector('.cuenextpv');
    if (!box) { box = document.createElement('div'); box.className = 'cuenextpv'; card.append(box); }
    const h = next ? ctx.frames?.miniFor(next.function) || '' : '';
    if (box._h !== h) { box._h = h; box.innerHTML = h; }
    box.hidden = !h;
  }
  function render() {
    trackCue(cue); renderTimer(); renderSongBar();
    const info = $('#cueInfo');
    if (!cue) {
      if (st.preview?.probe) st.preview = null;
      $('#cueCur').textContent = '–'; $('#cueCurNote').textContent = ''; $('#cueNext').textContent = '–'; $('#cueNextNote').textContent = '';
      $('#cueCurNotes').innerHTML = ''; $('#cueNextNotes').textContent = ''; renderNextPreview(null);
      $('#cueList').innerHTML = `<li class="emptyli">${emptyCard({ icon: '📋', title: t('Noch kein Ablauf'),
        text: t('Für einen Ablauf ein Lauflicht (Chaser) mit Schritten anlegen. Notizen je Schritt erscheinen hier groß.') + ' ' + t('Am schnellsten baust du ihn im Planer aus der Liedliste des Gottesdienstes.'),
        actions: [{ attrs: 'data-proxy="#cueNew"', role: 'technician', label: '＋ ' + t('Neuer Ablauf'), primary: true }, { attrs: 'data-planner', role: 'technician', label: '📋 ' + t('Im Planer bauen') }], topic: 'Ablauf' })}</li>`;
      info.textContent = '';
      return;
    }
    const v = view();
    const cur = v.running ? stepAt(v.step) : null;
    const nextIndex = v.running ? v.step + 1 : 0;
    const next = stepAt(nextIndex);
    $('#cueCur').textContent = cur ? `${v.step + 1}. ${stepName(cur)}${cur && !probe && songLive(cur) && song.name ? ' › ' + partName(song) : ''}` : (v.running ? '…' : probe ? t('Probe – noch vor dem ersten Schritt') : t('noch nicht gestartet'));
    $('#cueCurNote').textContent = cur ? stepTitle(cur.note) : '';
    /* in der Probe Notizen immer groß zeigen */
    { const h = (showNotes() || probe) && cur ? notesFor(cur, !probe) : ''; const el = $('#cueCurNotes'); if (el._h !== h) { el._h = h; el.innerHTML = h; } el.hidden = !h; }
    $('#cueNext').textContent = next ? `${nextIndex + 1}. ${stepName(next)}` : (v.running ? t('Ende des Ablaufs') : '–');
    $('#cueNextNote').textContent = next ? stepTitle(next.note) : '';
    { const tx = showNotes() || probe ? notesShort(next) : ''; $('#cueNextNotes').textContent = tx ? '📝 ' + tx : ''; $('#cueNextNotes').hidden = !tx; }
    renderNextPreview(next);
    renderProbe(cur);
    // Zustands-Rahmen: neuer Schritt mit Einblendzeit – Rahmen von „Jetzt“ und der Zeile füllt sich während des Einblendens
    const fk = (probe ? 'p' : '') + cue.id + ':' + (v.running ? v.step : -1);
    if (fk !== fadeKey && !probe) { if (fadeKey !== null && cur?.fadeIn > 0) { frameFade(`#cueList li[data-step="${cue.step}"]`, cur.fadeIn); frameFade('#areaCue .cuecard.cur', cur.fadeIn); } fadeKey = fk; }
    renderNotesToggle();
    info.textContent = t('{n} Schritte', { n: cue.count }) + (probe ? ' · ' + t('Probe – das Licht ändert sich nicht') : cue.running ? ' · ' + t('läuft') : '');
    $('#cueGo').textContent = v.running ? t('Weiter ▶') : t('Start ▶');
    $('#cueList').innerHTML = cue.steps.map((s) => { const isCur = v.running && s.index === v.step; return `<li data-step="${s.index}" class="${isCur ? 'cur' : ''} ${s.index === nextIndex && next ? 'next' : ''} ${songOfChaser(s.function) ? 'song' : ''} ${isShow(s) ? 'showstep' : ''}">
      <span class="n">${s.index + 1}</span><span><b>${esc(stepName(s))}</b>${hasNotes(s) ? ` <span class="ntmark" title="${t('hat Notizen')}" aria-label="${t('hat Notizen')}">📝</span>` : ''}${stepTitle(s.note) ? `<br><span class="note">${esc(stepTitle(s.note))}</span>` : ''}${showNotes() && stepText(s.note) ? `<span class="ntline">${esc(stepText(s.note))}</span>` : ''}${songParts(s, isCur && !probe)}${probe ? '' : showPart(s, isCur)}</span>
      <span class="t">${s.fadeIn ? t('Einblenden {time}', { time: secs(s.fadeIn) }) + ' · ' : ''}${holdText(s)}</span></li>`; }).join('');
    // nur bei einem neuen Schritt zur aktuellen Zeile scrollen – ein neuer Lied-Teil soll das Scrollen nicht stören
    const key = fk;
    if (key !== scrolledTo) {
      const first = scrolledTo === null; scrolledTo = key;
      /* neuer Schritt: nach oben zu „Jetzt / Als Nächstes“ (mit Notizen) scrollen, damit man sieht, was jetzt dran ist –
         nur wenn die Karten nicht schon ganz zu sehen sind; beim ersten Anzeigen nicht springen */
      const area = $('#areaCue'), big = area?.querySelector('.cuebig');
      if (!first && area && big && big.offsetParent !== null) {
        const top = big.getBoundingClientRect().top - area.getBoundingClientRect().top;
        /* auch wenn die Kopfzeile (Liste/Lied, Auswahl, Knöpfe) noch zu sehen ist: sie darf wegscrollen, die Karten kommen ganz nach oben */
        if (Math.abs(top - 6) > 4) area.scrollTo({ top: Math.max(0, area.scrollTop + top - 6), behavior: 'smooth' });
      } else if (first) $('#cueList li.cur')?.scrollIntoView({ block: 'nearest' });
    }
  }

  async function act(method, extra = {}) {
    // Auswahl gerade gewechselt, Daten noch unterwegs: erst den gewählten Ablauf laden – sonst ginge der Knopf an den alten
    // maßgeblich ist der gewünschte Ablauf (wanted) – die Auswahlliste kann einen eben angelegten noch nicht kennen
    const selId = Number(wanted || $('#cueSel')?.value);
    if (selId && cue?.id !== selId) await load(selId);
    const shown = Number($('#cueSel')?.value);
    if (!cue && shown && shown !== selId) { wanted = String(shown); await load(shown); }   // gewünschter Ablauf gelöscht: der angezeigte
    if (!cue) return;
    if (probe) { probeAct(method, extra); return; }   /* Probe: nur hier im Browser, nichts ans Licht */
    if (!canOperate()) { askLogin(); return; }
    try {
      const r = await api.call(method, { id: cue.id, ...extra });
      stateSeq++; cue.running = r.running; cue.step = r.step; if ('paused' in r) cue.paused = r.paused; render();
    } catch (e) { banner(t('Ablauf: {error}', { error: e.message }), 'bad'); }
  }
  // ---- 🎭 Probe
  function probeAct(method, extra) {
    const n = cue.steps.length;
    if (method === 'cue.go') probe.step = Math.min(n - 1, probe.step + 1);
    else if (method === 'cue.back') probe.step = Math.max(0, probe.step - 1);
    else if (method === 'cue.goto') probe.step = Math.max(0, Math.min(n - 1, Number(extra.step) || 0));
    else if (method === 'cue.stop') probe.step = -1;
    render();
  }
  /** Vorschau des Probe-Schritts im Raumbild und klein unter „Jetzt“ */
  function renderProbe(cur) {
    const card = $('#areaCue .cuecard.cur'); if (!card) return;
    let box = card.querySelector('.cueprobepv');
    if (!box) { box = document.createElement('div'); box.className = 'cueprobepv'; card.append(box); }
    if (!probe) { box.hidden = true; box._h = ''; probeKey = ''; if (st.preview?.probe) st.preview = null; return; }
    const look = cur ? stepLook(st.show, cur, cue) : null;
    const h = look ? ctx.frames?.miniRoom(look, t('Vorschau Schritt {n}', { n: probe.step + 1 })) || '' : `<p class="muted small">${cur ? t('Für diesen Schritt gibt es keine Vorschau (z. B. Effekt oder Show).') : t('„Start ▶“ zeigt den ersten Schritt – nur hier, nicht im Raum.')}</p>`;
    if (box._h !== h) { box._h = h; box.innerHTML = h; }
    box.hidden = false;
    const key = `${cue.id}:${probe.step}`;
    if (key !== probeKey || st.show !== probeShow || (look && !st.preview?.probe)) { probeKey = key; probeShow = st.show; st.preview = lookStore(st.show, look, st.store); }
  }
  let probeKey = '', probeShow = null;
  function setProbe(on) {
    if (on && !cue) return;
    probe = on ? { step: -1 } : null;
    document.body.classList.toggle('cue-probe', !!probe);
    const b = $('#cueProbe'); b.classList.toggle('on', !!probe); b.setAttribute('aria-pressed', String(!!probe));
    if (probe) ctx.ensureStage?.();
    render();
  }
  $('#cueProbe').onclick = () => setProbe(!probe);
  setBlindSource('probe', () => (probe && !$('#areaCue').hidden ? t('Probe: Schritt {n} von {m}', { n: Math.max(0, probe.step + 1), m: cue?.steps.length || 0 }) : false));
  // Bereich verlassen (anderer Bereich, Bediener-Modus): Probe beenden, sonst zeigte das Raumbild weiter den Probe-Schritt
  setInterval(() => { if (probe && ($('#areaCue').hidden || document.body.classList.contains('opmode'))) setProbe(false); }, 500);
  $('#cueCheat').onclick = () => openPrint(api, banner, { what: 'cheat', st });
  $('#cueRemote').onclick = () => ctx.remoteAdmin?.open({ chaser: cue?.id });

  // Countdown für Schritte mit fester Haltezeit (und Pause)
  function renderTimer() {
    const box = $('#cueTimer'); if (!box) return;
    const paused = !probe && !!(cue?.running && cue.paused);
    $('#cuePaused').hidden = !paused;
    $('#areaCue .cuecard.cur')?.classList.toggle('paused', paused);
    // Pause immer neben Weiter/Stopp (auch bei Schritten „bis Weiter“), solange der Ablauf läuft
    const pb = $('#cuePause');
    pb.disabled = !cue?.running || !!probe;
    pb.innerHTML = paused ? `▶<span class="lbl"> ${t('Fortsetzen')}</span>` : `<svg class="ic" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z"/></svg><span class="lbl"> ${t('Pause')}</span>`;
    pb.setAttribute('aria-label', paused ? t('Fortsetzen') : t('Pause'));
    pb.classList.toggle('paused', paused);
    const step = cue && cue.running && !probe ? stepAt(cue.step) : null;
    const left = step ? cueRemaining(cue, step) : null;
    box.hidden = left === null;
    if (left === null) return;
    const total = (Number(step.fadeIn) || 0) + Number(step.hold);
    $('#cueTimerBar').style.width = (total > 0 ? Math.max(0, Math.min(100, (left / total) * 100)) : 0) + '%';
    $('#cueTimerText').textContent = cue.paused ? t('angehalten – noch {time}', { time: fmtRemaining(left) }) : t('noch {time}', { time: fmtRemaining(left) });
    box.classList.toggle('paused', !!cue.paused);
  }
  setInterval(() => { if (!$('#areaCue').hidden) renderTimer(); }, 250);
  $('#cuePause').onclick = () => act('cue.pause', { on: !cue?.paused });   // ausdrücklich, kein Umschalten (doppelter Tipp)

  uiSelect($('#cueSel'), { acOf: (o) => (o.textContent.includes('🎵') ? 'song' : 'cue'), title: t('Ablauf wählen') });   /* eigenes Auswahlfeld (uiselect.js) */
  $('#cueSel').addEventListener('change', (e) => { wanted = e.target.value; localStorage.setItem(PREF, wanted); if (probe) probe.step = -1; load(wanted); });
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
  // Umschalter „Liste | Lied | Show“: Lied-Ansicht (songview.js) bzw. Show-Ansicht (showview.js) statt der Schrittliste;
  // jedes Gerät merkt sich seine Wahl
  const sv = ctx.songView, shv = ctx.showView;
  const savedMode = localStorage.getItem('ldc.cue.mode');
  let mode = savedMode === 'song' && sv ? 'song' : savedMode === 'show' && shv ? 'show' : 'list';
  function applyMode() {
    document.body.classList.toggle('cue-song', mode === 'song');
    document.body.classList.toggle('cue-show', mode === 'show');
    $('#songView').hidden = mode !== 'song';
    $('#showView').hidden = mode !== 'show';
    for (const b of $('#cueMode').querySelectorAll('button')) { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); }
    if (mode === 'song') { sv.render($('#songView')); sv.load(); }
    if (mode === 'show') shv.render($('#showView'));
  }
  $('#cueMode').hidden = !sv;
  $('#cueMode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]'); if (!b) return;
    mode = b.dataset.mode; localStorage.setItem('ldc.cue.mode', mode); applyMode();
  });
  $('#songView').addEventListener('click', (e) => sv?.act(e.target));
  $('#showView').addEventListener('click', (e) => shv?.act(e.target, e));
  sv?.onChange((d) => { song = d; render(); });
  onSongIndex(() => { renderSelect(); render(); });
  onFnNotes(() => render());
  // „📝 Notizen“ je Gerät (Ton-Pult zeigt sie, Licht-Pult kann sie ausblenden); gilt auch für die Lied-Ansicht
  function renderNotesToggle() {
    const b = $('#cueNotes'); if (!b) return;
    const on = showNotes();
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  }
  $('#cueNotes').addEventListener('click', () => setNotesShown('cue', !showNotes()));
  onNotesToggle(() => { render(); sv?.renderAll(); });
  renderNotesToggle();
  applyMode();
  $('#cueGo').onclick = () => act('cue.go');
  $('#cueBack').onclick = () => act('cue.back');
  $('#cueStop').onclick = () => act('cue.stop');
  $('#cueSongBar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) songAct(b); });
  $('#cueList').addEventListener('click', (e) => {
    if (e.target.closest('[data-planner]')) {   /* leerer Ablauf: zum Planer (Einrichten) */
      document.querySelector('#areas button[data-area="setup"]')?.click();
      const b = document.querySelector('#setupNav button[data-sub="planner"]'); b?.click(); return;
    }
    if (e.target.closest('[data-showview]')) { shv?.act(e.target, e); return; }   // Show-Schritt: Abspielen, Marker, Balken
    const sb = e.target.closest('button[data-cpart], button[data-csong]');
    if (sb) { if (!sb.disabled) songAct(sb); return; }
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
    const name = (await uiPrompt(t('Name der Kopie:'), t('{name} (Kopie)', { name: cue.name })));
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
    const name = (await uiPrompt(t('Name der neuen Sequenz – der erste Schritt speichert das Licht, wie es gerade ist:'), t('Sequenz {date}', { date: new Date().toLocaleDateString(locale()) })));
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
    const name = (await uiPrompt(t('Name des neuen Ablaufs:'), t('Gottesdienst {date}', { date: new Date().toLocaleDateString(locale()) })));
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
    refresh() { shv?.renderAll(); return load(renderSelect()); },
    /** Tasten im Bereich „Ablauf“ (auch Präsentations-Fernbedienungen: Bild ↑/↓) */
    key(e) {
      if (mode === 'show') return shv.key(e);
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
    /** 🎭 Probe an/aus (Tests, Bediener-Modus) */
    probe(on) { setProbe(on); },
    get probing() { return probe ? probe.step : null; },
  };
}
