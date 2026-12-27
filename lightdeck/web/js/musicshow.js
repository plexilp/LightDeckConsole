// LightDeck Console – „🎬 Show aus Musik erzeugen …“: eine hochgeladene Audio- oder Videodatei im Browser analysieren (Tempo,
// Lautstärke, Abschnitte, Spitzen – js/core/audioanalysis.js) und eine Show mit Zeitleiste vorschlagen (js/core/musicgen.js).
// Vorschau mit Wellenform, Abschnitten, Effekten, Akzenten und Abspielkopf zum Mithören; Grenzen ziehen, Art/Stimmung/Effekt je
// Abschnitt ändern, teilen, zusammenlegen. „Übernehmen“ legt alles als eine Aktion an (js/musicapply.js), mit „Rückgängig“.
// Neue Datei für LightDeck Console (Apache-2.0). Erreichbar aus Einrichten › Audio & Video und dem Show-Editor (Ereignis „ldc:music-show“).
//
// Speicher (Handy): die Datei wird mit einem OfflineAudioContext gleich auf 11025 Hz dekodiert (statt 44,1/48 kHz), dann in Stücken zu
// Mono gemischt; aufbewahrt werden nur Mono-Signal und Spitzenwerte (100 je Sekunde), je Datei einmal im Speicher.
import { t, tn } from './i18n.js';
import { analyse, mixDown, ANALYSIS_RATE } from './core/audioanalysis.js';
import { showProposal, sceneSpec, moveBorder, splitSection, mergeSection, setKind, sectionAt, scenesNeeded, effectsNeeded, KIND_COLORS, EFFECT_KINDS, PALETTES } from './core/musicgen.js';
import { computePeaks, drawWave } from './showwave.js';
import { applyShow, undoRun, colorGroups, createScene, lampsFor } from './musicapply.js';
import { uiPrompt } from './uidialog.js';
import { moodPicker, palettePicker, groupPicker, lampPicker, stepBar, handlePickers, KIND_LABEL, EFFECT_LABEL, fmtSec } from './musicui.js';

const cache = new Map();   // Datei|Größe → { an, peaks }

/** Datei laden und niedrig abgetastet dekodieren (Video: die Tonspur) */
async function decode(name, onStep) {
  onStep(t('Datei wird geladen …'));
  const r = await fetch('/api/v2/media/' + encodeURIComponent(name), { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const bytes = await r.arrayBuffer();
  onStep(t('Ton wird gelesen …'));
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let c = null;
  for (const rate of [ANALYSIS_RATE, 22050, 44100]) { try { c = new Off(1, 1, rate); break; } catch { /* ältere Browser: höhere Rate */ } }
  if (!c) throw new Error('Web Audio');
  const buf = await new Promise((res, rej) => { const pr = c.decodeAudioData(bytes, res, rej); if (pr?.then) pr.then(res, rej); });
  const chans = []; for (let i = 0; i < buf.numberOfChannels; i++) chans.push(buf.getChannelData(i));
  onStep(t('Musik wird analysiert …'));
  return mixDown(chans, buf.sampleRate, ANALYSIS_RATE);
}

/** @param {{api, st, esc, banner}} ctx  @param {{ openShow?: (id) => void }} hooks */
export function mountMusicShow(ctx, hooks = {}) {
  const { api, st, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgMusicShow'; dlg.className = 'assist musicgen mgshow'; dlg.dataset.ac = 'show';
  dlg.innerHTML = `<h2>${t('🎬 Show aus Musik erzeugen')}</h2><div data-steps></div><div class="asbody" data-body></div>
    <div class="row end mgfoot"><span class="muted small grow" data-info></span><button type="button" data-close>${t('Schließen')}</button>
      <button type="button" data-back>${t('◂ Zurück')}</button><button type="button" class="primary" data-next>${t('Weiter ▸')}</button></div>`;
  document.body.appendChild(dlg);
  const q = (s) => dlg.querySelector(s);
  const STEPS = [t('Datei & Stimmung'), t('Vorschau')];
  let step = 0, state = null, media = [], scenes = [], an = null, peaks = null, p = null, result = null, busy = false;
  let head = 0, sel = 0, player = null, raf = 0, drag = null, adopt = [];

  const fileInfo = () => media.find((m) => m.name === state.file);
  const info = (s) => { q('[data-info]').textContent = s; };

  function render() {
    q('[data-steps]').innerHTML = result ? '' : stepBar(STEPS, step);
    q('[data-back]').hidden = step === 0 || !!result;
    q('[data-next]').hidden = !!result;
    q('[data-next]').textContent = step === 1 ? t('✓ Übernehmen') : t('Analysieren ▸');
    q('[data-next]').disabled = !state.file;
    info('');
    const body = q('[data-body]');
    if (result) { renderResult(body); return; }
    if (step === 0) {
      const KL = KIND_LABEL();
      body.innerHTML = `<label>${t('Datei')} <select data-file aria-label="${t('Datei')}">${media.map((m) => `<option value="${esc(m.name)}" ${m.name === state.file ? 'selected' : ''}>${m.kind === 'video' ? '🎬' : '🎵'} ${esc(m.name)}</option>`).join('')
        || `<option value="">${t('(noch keine Datei – erst unter Audio & Video hochladen)')}</option>`}</select></label>
        <label>${t('Name der Show')} <input data-showname value="${esc(state.showName)}" maxlength="60"></label>
        <h3>${t('Stimmung')}</h3>${moodPicker(state.mood)}
        <h3>${t('Gruppen')}</h3>${groupPicker(colorGroups(st), state.groups, esc)}${lampPicker(st, state, esc)}
        <h3>${t('Farbpalette')}</h3>${palettePicker(state.palName, state.palette)}
        <label class="aschk"><input type="checkbox" data-accents ${state.accents ? 'checked' : ''}> ${t('Akzente: kurzer weißer Blitz auf besonders starken Schlägen')}</label>
        <details class="mgexist" ${Object.keys(state.existing).length ? 'open' : ''}><summary>${t('Vorhandene Szenen benutzen statt neue anzulegen')}</summary>
          <div class="grid2">${Object.keys(KL).map((k) => `<label>${KL[k]} <select data-exist="${k}"><option value="">${t('(neu anlegen)')}</option>${scenes.map((s) => `<option value="${s.id}" ${state.existing[k] === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`).join('')}</div></details>
        <p class="muted small">${t('Die Datei wird hier im Browser analysiert (Tempo, Lautstärke, Abschnitte) – auf dem Handy dauert das bei langen Stücken etwas.')}</p>`;
      return;
    }
    renderPreview(body);
  }

  // ---------------------------------------------------------------- Vorschau
  function renderPreview(body) {
    const KL = KIND_LABEL(), EL = EFFECT_LABEL();
    const groupsOk = colorGroups(st).some((g) => state.groups.includes(g.key));
    const effOpts = EFFECT_KINDS.filter((k) => groupsOk || !['wave', 'sparkle'].includes(k));
    body.innerHTML = `<div class="mginfo row"><span>${t('Länge')} <b>${fmtSec(p.duration)}</b></span>
        <label>${t('Tempo')} <input type="number" data-bpm min="40" max="240" step="0.1" class="tiny" value="${p.bpm ? Math.round(p.bpm * 10) / 10 : ''}"> ${t('BPM')}</label>
        <span class="muted small">${an.bpm ? (an.confidence >= 1.3 ? t('Schlag deutlich') : t('Schlag unsicher – ggf. Tempo prüfen')) : t('kein klarer Schlag gefunden')}</span>
        <span>${tn(p.sections.length, '1 Abschnitt', '{n} Abschnitte')}</span><span>${tn(p.accents.length, '1 Akzent', '{n} Akzente')}</span></div>
      <div class="mgtransport row"><button type="button" data-play class="primary">${player && !player.paused ? t('⏸ Pause') : t('▶ Anhören')}</button>
        <b data-time class="showtime">${fmtSec(head)}</b>
        <button type="button" data-split title="${t('Abschnitt am Abspielkopf teilen')}">${t('✂ Teilen')}</button>
        <span class="muted small grow">${t('Grenzen ziehen verschiebt sie, Tippen setzt den Abspielkopf.')}</span></div>
      <div class="mgtl"><canvas data-tl aria-label="${t('Zeitleiste mit Wellenform und Abschnitten')}"></canvas></div>
      <div class="mglegend small muted"><span><i class="mgfx"></i> ${t('Effekt')}</span><span><i class="mgacc"></i> ${t('Akzent')}</span>${Object.keys(KL).map((k) => `<span><i style="background:${KIND_COLORS[k]}"></i> ${KL[k]}</span>`).join('')}</div>
      <div class="mgsecs">${p.sections.map((s, i) => `<div class="mgsec ${i === sel ? 'sel' : ''}" data-s="${i}" style="--k:${KIND_COLORS[s.kind]}">
        <button type="button" class="mgsecno" data-pick title="${t('Abschnitt wählen und dorthin springen')}">${i + 1}</button>
        <span class="mgsectime small">${fmtSec(s.start)} – ${fmtSec(s.end)}</span>
        <select data-kind aria-label="${t('Art des Abschnitts')}">${Object.keys(KL).map((k) => `<option value="${k}" ${k === s.kind ? 'selected' : ''}>${KL[k]}</option>`).join('')}</select>
        <select data-scene aria-label="${t('Stimmung')}"><option value="new" ${typeof s.scene === 'string' ? 'selected' : ''}>${t('neue Stimmung „{kind}“', { kind: KL[s.kind] })}</option>${scenes.map((x) => `<option value="${x.id}" ${s.scene === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <button type="button" data-newscene title="${t('＋ Szene für diesen Abschnitt')}" aria-label="${t('＋ Szene für diesen Abschnitt')}">＋</button>
        <label class="aschk"><input type="checkbox" data-fxon ${s.effectOn ? 'checked' : ''}> ${t('Effekt')}</label>
        <select data-fx aria-label="${t('Effekt')}" ${s.effectOn ? '' : 'disabled'}>${effOpts.map((k) => `<option value="${k}" ${k === s.effect ? 'selected' : ''}>${EL[k]}</option>`).join('')}</select>
        ${i > 0 ? `<button type="button" data-merge title="${t('mit dem vorigen Abschnitt zusammenlegen')}" aria-label="${t('mit dem vorigen Abschnitt zusammenlegen')}">⤒</button>` : ''}</div>`).join('')}</div>`;
    sumInfo();
    requestAnimationFrame(draw);
  }
  function sumInfo() {
    const n = scenesNeeded(p).length, e = effectsNeeded(p).length;
    info(t('Wird angelegt: Show mit Musik, {scenes}, {effects}, {markers}', { scenes: tn(n, '1 neue Stimmung', '{n} neue Stimmungen'), effects: tn(e, '1 Effekt', '{n} Effekte'),
      markers: tn(p.sections.length, '1 Marker', '{n} Marker') }));
  }
  function draw() {
    const c = q('[data-tl]'); if (!c || !p) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const D = Math.max(1, p.duration), X = (tm) => (tm / D) * w;
    const wh = h - 30;
    drawWave(g, w, wh, peaks, 0, D, 'rgba(255,255,255,.55)');
    g.globalCompositeOperation = 'destination-over';
    p.sections.forEach((s, i) => { g.fillStyle = KIND_COLORS[s.kind] + (i === sel ? '77' : '3a'); g.fillRect(X(s.start), 0, X(s.end) - X(s.start), wh); });
    g.globalCompositeOperation = 'source-over';
    // Lautstärke
    g.strokeStyle = '#ffd36a'; g.lineWidth = 1.5; g.beginPath();
    an.curve.forEach((v, i) => { const x = X(i * 100), y = wh - v * (wh - 4) - 2; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
    // Schläge (nur wenn sie nicht verschwimmen), Takte kräftiger
    if (p.bpm && (p.beatMs / D) * w > 3) {
      for (let k = 0, tm = p.offset; tm < D; k++, tm += p.beatMs) { g.fillStyle = k % 4 ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.6)'; g.fillRect(X(tm), 0, 1, k % 4 ? 4 : 8); }
    }
    // Grenzen mit Griff, Namen
    g.font = '11px system-ui, sans-serif'; g.textBaseline = 'top';
    const KL = KIND_LABEL();
    p.sections.forEach((s, i) => {
      if (i) { g.fillStyle = '#fff'; g.fillRect(X(s.start) - 1, 0, 2, wh); g.fillRect(X(s.start) - 4, wh / 2 - 9, 8, 18); }
      if (X(s.end) - X(s.start) > 34) { g.fillStyle = '#fff'; g.fillText(`${i + 1} ${KL[s.kind]}`, X(s.start) + 5, 10); }
    });
    // Effekte und Akzente
    g.clearRect(0, wh, w, 30);
    for (const s of p.sections) if (s.effectOn) { g.fillStyle = '#c77dff'; g.fillRect(X(s.start) + 1, wh + 4, Math.max(2, X(s.end) - X(s.start) - 2), 10); }
    g.fillStyle = '#fff';
    for (const a of p.accents) g.fillRect(X(a.t) - 1, wh + 17, 2, 10);
    // Abspielkopf
    g.fillStyle = '#ff3b3b'; g.fillRect(X(head) - 1, 0, 2, h);
  }
  function setHead(tm, seek = true) {
    head = Math.max(0, Math.min(p.duration, tm));
    if (seek && player) try { player.currentTime = head / 1000; } catch { /* noch nicht geladen */ }
    const el = q('[data-time]'); if (el) el.textContent = fmtSec(head);
    draw();
  }
  function tick() {
    if (!player || player.paused) { raf = 0; const b = q('[data-play]'); if (b) b.textContent = t('▶ Anhören'); return; }
    setHead(player.currentTime * 1000, false);
    const s = sectionAt(p, head), i = s ? p.sections.indexOf(s) : -1;
    if (i >= 0 && i !== sel) { sel = i; dlg.querySelectorAll('.mgsec').forEach((x) => x.classList.toggle('sel', Number(x.dataset.s) === i)); }
    raf = requestAnimationFrame(tick);
  }
  function togglePlay() {
    if (!player) {
      player = document.createElement(fileInfo()?.kind === 'video' ? 'video' : 'audio');
      player.preload = 'auto'; player.src = '/api/v2/media/' + encodeURIComponent(state.file);
    }
    if (player.paused) {
      try { player.currentTime = head / 1000; } catch { /* später */ }
      player.play().then(() => { q('[data-play]').textContent = t('⏸ Pause'); if (!raf) raf = requestAnimationFrame(tick); })
        .catch((e) => info(t('Abspielen im Browser nicht möglich: {error}', { error: e.message })));
    } else player.pause();
  }
  function stopPlayer() { if (player) { player.pause(); player.removeAttribute('src'); player.load?.(); player = null; } cancelAnimationFrame(raf); raf = 0; }

  // Zeitleiste: Grenze ziehen oder Abspielkopf setzen
  function tlPos(e) { const c = q('[data-tl]'), r = c.getBoundingClientRect(); return { x: e.clientX - r.left, w: r.width, tm: ((e.clientX - r.left) / r.width) * p.duration }; }
  dlg.addEventListener('pointerdown', (e) => {
    if (!e.target.matches('[data-tl]')) return;
    const { x, w, tm } = tlPos(e), tol = e.pointerType === 'touch' ? 18 : 9;
    const i = p.sections.findIndex((s, k) => k > 0 && Math.abs((s.start / p.duration) * w - x) <= tol);
    if (i > 0) { drag = { i }; e.target.setPointerCapture(e.pointerId); e.preventDefault(); return; }
    const s = sectionAt(p, tm); sel = s ? p.sections.indexOf(s) : sel;
    setHead(tm);
    dlg.querySelectorAll('.mgsec').forEach((x2) => x2.classList.toggle('sel', Number(x2.dataset.s) === sel));
  });
  dlg.addEventListener('pointermove', (e) => { if (!drag) return; moveBorder(p, drag.i, tlPos(e).tm); draw(); });
  const endDrag = () => { if (drag) { drag = null; renderPreview(q('[data-body]')); } };
  dlg.addEventListener('pointerup', endDrag); dlg.addEventListener('pointercancel', endDrag);
  window.addEventListener('resize', () => { if (dlg.open && step === 1) draw(); });

  function renderResult(body) {
    const r = result;
    body.innerHTML = `<div class="mgresult"><p><b>${t('✓ Show „{name}“ angelegt.', { name: esc(r.show.name) })}</b></p>
      <p class="muted small">${esc([tn(r.tracks.length, '1 Spur', '{n} Spuren'), tn(r.markers.length, '1 Marker', '{n} Marker'), tn(r.rec.functions.length, '1 neue Funktion', '{n} neue Funktionen')].join(' · '))}.
        ${t('Im Show-Editor lässt sich alles wie gewohnt bearbeiten; das Raster (BPM) ist schon eingestellt.')}</p>
      <div class="row">${hooks.openShow ? `<button type="button" class="primary" data-openshow>${t('▸ Show öffnen')}</button>` : ''}<button type="button" data-undo>${t('↶ Rückgängig')}</button></div></div>`;
  }

  async function analyseNow() {
    const f = fileInfo(); if (!f) return;
    const k = f.name + '|' + f.size;
    if (!cache.has(k)) {
      const m = await decode(f.name, info);
      await new Promise((r) => setTimeout(r, 0));
      const a = analyse(m.data, m.rate);
      const pk = computePeaks({ duration: m.data.length / m.rate, sampleRate: m.rate, length: m.data.length, numberOfChannels: 1, getChannelData: () => m.data });
      cache.clear();   // nur eine Datei im Speicher
      cache.set(k, { an: a, peaks: pk });
    }
    ({ an, peaks } = cache.get(k));
    p = showProposal(an, { mood: state.mood, palette: state.palette, accents: state.accents, existing: state.existing });
    sel = 0; head = 0;
  }
  async function next() {
    if (busy) return;
    busy = true; q('[data-next]').disabled = true;
    try {
      if (step === 0) {
        if (!st.show?.fixtures?.length) { info(t('Im Projekt gibt es noch keine Lampen.')); return; }
        if (state.lamps && !state.lamps.length) { info(t('Bitte mindestens eine Lampe wählen.')); return; }
        await analyseNow(); step = 1; render(); return;
      }
      stopPlayer();
      const KL = KIND_LABEL(), EL = EFFECT_LABEL();
      const base = state.file.replace(/\.[^.]+$/, '');
      result = await applyShow(ctx, p, { file: state.file, video: fileInfo()?.kind === 'video', showName: state.showName || t('Show: {name}', { name: base }), groupKeys: state.groups, lampIds: state.lamps, adopt,
        onStep: (n) => info(t('Lege „{name}“ an …', { name: n })),
        names: { audio: base, scene: (k) => t('Musik: {kind}', { kind: KL[k] }), effect: (k) => t('Musik: {effect}', { effect: EL[k] }), accent: t('Musik: Blitz'),
          tracks: { music: t('Musik'), light: t('Licht'), effects: t('Effekte'), accents: t('Akzente') },
          markers: { ...KL, quiet: t('Ruhig'), mid: t('Mittel'), loud: t('Laut'), intro: t('Intro'), outro: t('Outro') } } });
      banner(t('Show „{name}“ angelegt.', { name: result.show.name })); setTimeout(() => banner(''), 4000);
      render();
    } catch (e) {
      info(step === 0 ? t('Datei konnte nicht analysiert werden: {error}', { error: e.message }) : e.message === 'no-lamps' ? t('Keine passenden Lampen in den gewählten Gruppen.') : t('Fehler: {error} – nichts wurde angelegt.', { error: e.message }));
    } finally { busy = false; if (q('[data-next]')) q('[data-next]').disabled = false; }
  }

  /** „＋ Szene für diesen Abschnitt“: Szene mit den Farben der Stimmung anlegen, im Szenen-Editor einstellen, im Abschnitt benutzen */
  async function newScene(i) {
    const s = p.sections[i], KL = KIND_LABEL();
    const name = await uiPrompt(t('Name der neuen Szene:'), t('Musik: {kind} {n}', { kind: KL[s.kind], n: i + 1 }));
    if (!name?.trim()) return;
    try {
      const spec = sceneSpec(s.kind, p.palette, p.mood);
      const sc = await createScene(ctx, name.trim(), lampsFor(st, state.groups, state.lamps), spec.colors, spec.level);
      adopt.push(sc.id);
      scenes.push({ id: sc.id, name: sc.name, type: 'Scene' });
      s.scene = sc.id;
      stopPlayer();
      if (ctx.openSceneDrawer) {
        dlg.close();
        ctx.openSceneDrawer(sc.id, { title: sc.name, hint: t('Szene für den Abschnitt einstellen – „Fertig“ führt zurück zur Vorschau.'),
          onClose: () => { if (!dlg.open) dlg.showModal(); render(); } });
      } else render();
    } catch (err) { info(err.message === 'no-lamps' ? t('Keine passenden Lampen in den gewählten Gruppen.') : err.message); }
  }

  dlg.addEventListener('click', async (e) => {
    const el = e.target;
    if (el.closest('[data-close]')) { dlg.close(); return; }
    if (el.closest('[data-back]')) { stopPlayer(); step = 0; render(); return; }
    if (el.closest('[data-next]')) { next(); return; }
    const g = el.closest('[data-goto]'); if (g && !g.disabled) { stopPlayer(); step = Number(g.dataset.goto); render(); return; }
    if (el.closest('[data-undo]')) {
      try { await undoRun(ctx, result.rec); banner(t('Zurückgenommen – Show und alles dafür Angelegte sind wieder weg.')); setTimeout(() => banner(''), 4000); dlg.close(); }
      catch (err) { info(err.message); }
      return;
    }
    if (el.closest('[data-openshow]')) { const id = result.show.id; dlg.close(); hooks.openShow(id); return; }
    if (step === 1 && p) {
      if (el.closest('[data-play]')) { togglePlay(); return; }
      if (el.closest('[data-split]')) { if (splitSection(p, head)) renderPreview(q('[data-body]')); else info(t('Zu nah an einer Grenze – Abspielkopf etwas verschieben.')); return; }
      const row = el.closest('[data-s]'); const i = row ? Number(row.dataset.s) : -1;
      if (el.closest('[data-merge]') && i > 0) { mergeSection(p, i); sel = Math.max(0, i - 1); renderPreview(q('[data-body]')); return; }
      if (el.closest('[data-newscene]') && i >= 0) { newScene(i); return; }
      if (el.closest('[data-pick]') && i >= 0) { sel = i; setHead(p.sections[i].start); renderPreview(q('[data-body]')); return; }
    }
    if (step === 0 && handlePickers(e, state)) render();
  });
  dlg.addEventListener('change', (e) => {
    const el = e.target;
    if (step === 0) {
      if (el.matches('[data-file]')) { const old = state.file.replace(/\.[^.]+$/, ''); state.file = el.value; if (!state.ownName || state.showName === t('Show: {name}', { name: old })) state.showName = t('Show: {name}', { name: el.value.replace(/\.[^.]+$/, '') }); render(); return; }
      if (el.matches('[data-showname]')) { state.showName = el.value.trim().slice(0, 60); state.ownName = true; return; }
      if (el.matches('[data-accents]')) { state.accents = el.checked; return; }
      if (el.matches('[data-exist]')) { if (el.value) state.existing[el.dataset.exist] = Number(el.value); else delete state.existing[el.dataset.exist]; return; }
      if (handlePickers(e, state) && !el.matches('[data-lamp]')) render();
      return;
    }
    const row = el.closest('[data-s]'); const i = row ? Number(row.dataset.s) : -1;
    if (el.matches('[data-bpm]')) {
      const b = Number(el.value);
      if (b >= 40 && b <= 240) { p.bpm = b; p.beatMs = 60000 / b; renderPreview(q('[data-body]')); }
      return;
    }
    const s = p.sections[i]; if (!s) return;
    if (el.matches('[data-kind]')) setKind(p, i, el.value);
    else if (el.matches('[data-scene]')) s.scene = el.value === 'new' ? 'new:' + s.kind : Number(el.value);
    else if (el.matches('[data-fxon]')) { s.effectOn = el.checked; if (s.effectOn && !s.effect) s.effect = 'chase'; }
    else if (el.matches('[data-fx]')) s.effect = el.value;
    renderPreview(q('[data-body]'));
  });
  dlg.addEventListener('close', () => stopPlayer());

  return {
    /** @param {{ file?: string }} [o] */
    async open(o = {}) {
      if (!api.can('technician')) { ctx.askLogin?.(); return; }
      try {
        const [m, list] = await Promise.all([api.call('media.list'), api.call('function.list')]);
        media = m.files.filter((f) => f.kind === 'audio' || f.kind === 'video');
        scenes = list.filter((f) => f.type === 'Scene');
      } catch (e) { banner(e.message, 'bad'); return; }
      const file = media.some((f) => f.name === o.file) ? o.file : media[0]?.name || '';
      state = { st, lamps: null, file, mood: 'mid', palName: 'party', palette: [...PALETTES.party], groups: colorGroups(st).map((g) => g.key), accents: true, existing: {},
        showName: file ? t('Show: {name}', { name: file.replace(/\.[^.]+$/, '') }) : '' };
      step = 0; result = null; p = null; head = 0; adopt = [];
      render();
      dlg.showModal();
    },
  };
}
