// LightDeck Console – Einrichten › Shows: Zeitleiste mit Spuren (wie der Show-Manager von QLC+), Musik mit Wellenform,
// Marker, Raster (BPM/Taktart), Einrasten, Mehrfachauswahl, Kopieren/Einfügen, Rückgängig, Abspielen ab Stelle, Schleife.
// QLC+ spielt die Show ab (Konzept 4.1, KONZEPT-SHOWS.md Stufe S1).
import { t, tn } from './i18n.js';
import { pageHead, moreMenu, mi, emptyCard } from './pagekit.js';
import { foldOpen } from './morefold.js';
import { fnOptions } from './fnselect.js';
import { normGrid, beatMs, barMs, gridLines, snapTime, magnetTime, fmtTime, barBeat, labelStep, tapBpm, SIGNATURES } from './showgrid.js';
import { wave, waveNow, drawWave } from './showwave.js';
import { uiConfirm, uiPrompt } from './uidialog.js';
// Neue Datei für LightDeck Console (Apache-2.0).
// API: show.get/create/set (Spuren, Einträge mit Farbe, Sperre, Ein-/Ausblenden – alles in QLC+ gespeichert),
//      show.play/pause/stop/seek/loop/state und Ereignis show.state (ldcapi_showplay.cpp), media.list/media.get/audio.create.
// Nur im Projekt-Abschnitt von LightDeck (project.extra), weil QLC+ es nicht kennt:
//   "showMarkers" { "<Show-ID>": [{ id, name, t, color }] }
//   "showGrid"    { "<Show-ID>": { bpm, num, den, offset } }
//   "showTracks"  { "<Show-ID>": [{ color, solo, mute }] }   (Farbe/Solo je Spur nach Reihenfolge; „mute“ = eigenes Stumm bei Solo)
// Rückgängig: eigener Verlauf im Editor (show.set ersetzt alle Spuren, das ist kein Schritt im Rückgängig von QLC+).

const ZOOM_MIN = 2, ZOOM_MAX = 500;          // Pixel je Sekunde
const MIN_DUR = 100;                          // kürzester Eintrag (ms)
const MK_COLORS = ['#ffb020', '#3fb6ff', '#5fd068', '#ff5f8a', '#b38cff', '#f0f0f0'];
const TRK_COLORS = ['', '#3a5bd9', '#2f7d4a', '#7d5a2f', '#7d2f6d', '#2f6d7d', '#8a3b3b', '#5c5c5c'];
let clip = null;                              // Zwischenablage (über Shows hinweg)
const clone = (x) => JSON.parse(JSON.stringify(x));
let uidN = 0;
const uid = () => 'k' + (++uidN);

/** @param {{api, $, esc, banner}} ctx */
export function mountShows(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupShow');
  const pref = (k, d) => { try { const v = JSON.parse(localStorage.getItem('ldc.show.' + k)); return v ?? d; } catch { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem('ldc.show.' + k, JSON.stringify(v)); } catch { /* voll */ } };
  let zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(pref('zoom', 25)) || 25));
  const snap = Object.assign({ beat: true, bar: false, marker: true, edge: true }, pref('snap', {}));
  let follow = pref('follow', true) !== false;

  box.innerHTML = `${pageHead({ primary: `<label>${t('Show')} <select data-sel aria-label="${t('Show')}" translate="no"></select></label>
      <button type="button" data-new>${t('＋ Neue Show')}</button>`,
      tip: t('Eine Show ist eine Zeitleiste: Szenen, Effekte und Musik liegen auf Spuren und laufen auf die Sekunde genau ab – z. B. für ein Krippenspiel oder ein Lied mit festem Licht. Tippen auf die Zeitleiste setzt den Abspielkopf. Balken ziehen verschiebt (am Rand: Länge), Strg/Umschalt oder langes Drücken wählt mehrere. Zoom: Strg+Mausrad oder zwei Finger.'), topic: 'Shows',
      more: moreMenu([mi('data-sren', '✎', t('Umbenennen'), t('Show umbenennen')), mi('data-sdup', '⧉', t('Duplizieren'), t('Kopie der Show anlegen')), mi('data-sdel', '🗑', t('Löschen'), t('Show löschen'), 'danger')], t('Weitere Aktionen für diese Show')) })}
    <div class="shbar" data-transport>
      <button type="button" data-home title="${t('Abspielkopf an den Anfang')}" aria-label="${t('Abspielkopf an den Anfang')}">⏮</button>
      <button type="button" data-play class="primary" title="${t('Abspielen ab Abspielkopf (Leertaste)')}">${t('▶ Abspielen')}</button><button type="button" data-stop title="${t('Stopp – Abspielkopf zurück zum Start')}">${t('■ Stopp')}</button>
      <b data-time class="showtime">0.0 s</b>
      <span class="shgap"></span>
      <button type="button" data-loopa title="${t('Schleife: Anfang am Abspielkopf')}">A</button><button type="button" data-loopb title="${t('Schleife: Ende am Abspielkopf')}">B</button><button type="button" data-loop title="${t('Bereich in Schleife abspielen (für Proben)')}">${t('⟲ Schleife')}</button>
      <span class="shgap"></span>
      <button type="button" data-addmarker title="${t('Marker am Abspielkopf setzen')}">${t('＋ Marker')}</button>
      <button type="button" data-undo title="${t('Rückgängig (Strg+Z)')}" aria-label="${t('Rückgängig')}">↶</button><button type="button" data-redo title="${t('Wiederholen (Strg+Y)')}" aria-label="${t('Wiederholen')}">↷</button></div>
    <div class="shbar">
      <button type="button" data-addtrack>${t('＋ Spur')}</button><button type="button" data-additem title="${t('Eintrag auf der gewählten Spur ans Ende setzen')}">${t('＋ Eintrag')}</button><button type="button" data-addaudio title="${t('Musik aus „Audio & Video“ auf eine Spur legen')}">${t('♪ Musik')}</button><button type="button" data-musicshow title="${t('Neue Show aus einer Musik- oder Videodatei vorschlagen lassen (Tempo, Abschnitte, Stimmungen, Effekte)')}">${t('🎬 Aus Musik …')}</button>
      <span class="shgap"></span>
      <span class="shzoom"><button type="button" data-zout aria-label="${t('Verkleinern')}">−</button><input type="range" data-zoom min="0" max="1000" aria-label="${t('Zoom')}"><button type="button" data-zin aria-label="${t('Vergrößern')}">＋</button></span>
      <button type="button" data-follow title="${t('Zeitleiste folgt beim Abspielen')}">${t('⇥ Folgen')}</button></div>
    <details class="shgrid morefold" data-gridbox data-more="show.grid"><summary data-gridsum></summary><div class="shbar">      
      <span class="shsnap" role="group" aria-label="${t('Einrasten')}">${t('Einrasten:')}
        <button type="button" data-snap="beat">${t('Schlag')}</button><button type="button" data-snap="bar">${t('Takt')}</button><button type="button" data-snap="marker">${t('Marker')}</button><button type="button" data-snap="edge">${t('Kanten')}</button></span>
      </div><div class="shbar">
      <label>${t('BPM')} <input type="number" data-bpm min="20" max="400" step="0.1" class="tiny"></label>
      <button type="button" data-tap title="${t('Im Takt tippen')}">${t('👆 Tippen')}</button>
      <button type="button" data-estimate title="${t('Tempo und ersten Schlag aus der Musik der Show schätzen')}">${t('♪ Aus der Musik schätzen')}</button>
      <label>${t('Taktart')} <select data-sig>${SIGNATURES.map((s) => `<option>${s}</option>`).join('')}</select></label>
      <label>${t('Start (s)')} <input type="number" data-offset min="0" step="0.01" class="tiny" title="${t('Zeit des ersten Schlags (Takt 1)')}"></label>
      </div></details><span class="muted small shpos" data-pos></span>
    <div class="shmain">
      <div class="timeline" data-tl tabindex="0"></div>
      <div class="showedit shside" data-edit></div>
    </div>
`;
  const tl = box.querySelector('[data-tl]');
  box.querySelector('[data-gridbox]').open = foldOpen('show.grid');   // „Mehr“: Raster und Einrasten, je Gerät gemerkt (anfangs zu – spart Platz über der Zeitleiste)
  const ed = box.querySelector('[data-edit]');

  // ---------- Zustand
  let shows = [], fns = [], show = null;            // show: { id, name, duration, tracks: [{ _k, name, mute, solo, color, items: [...] }] }
  let markers = [], grid = normGrid(null);
  let selTrack = 0, sel = new Set(), selMk = null;  // sel: Schlüssel (_k) der gewählten Einträge
  let head = 0, playStart = 0;                      // Abspielkopf (ms)
  let st = { running: false, paused: false, elapsed: 0, loop: null, at: 0 };
  let loopA = null, loopB = null;
  let saveTimer = null, saving = 0, metaTimers = {}, metaSaving = 0;
  let hist = { undo: [], redo: [] };
  let audioFiles = new Map();                       // Funktions-ID → { file, size }
  let media = [];                                   // media.list (Audio)
  let panel = null;                                 // 'audio' = Musik wählen
  const visible = () => !box.closest('.sub')?.hidden && box.offsetParent !== null;
  const px = () => zoom / 1000;
  const allItems = () => (show ? show.tracks.flatMap((trk, ti) => trk.items.map((it) => ({ it, ti, trk }))) : []);
  const findItem = (k) => allItems().find((x) => x.it._k === k);
  const selItems = () => allItems().filter((x) => sel.has(x.it._k));
  const showLen = () => (show ? show.tracks.reduce((m, trk) => trk.items.reduce((n, i) => Math.max(n, i.start + i.duration), m), 0) : 0);
  const laneLeft = () => (tl.querySelector('.tlmarks')?.getBoundingClientRect().left ?? 0);
  const timeAt = (clientX) => Math.max(0, (clientX - laneLeft()) / px());
  const zoomToSlider = (z) => Math.round((Math.log(z / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN)) * 1000);
  const sliderToZoom = (v) => ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, v / 1000);

  // ---------- Laden
  let editSeq = 0;   // zählt eigene Änderungen: ein Laden, das währenddessen lief, darf sie nicht überschreiben
  async function load(keepId) {
    const seq0 = editSeq;
    try {
      fns = await api.call('function.list');
      shows = fns.filter((f) => f.type === 'Show');
      const sel0 = box.querySelector('[data-sel]');
      const want = keepId ?? (show?.id ?? shows[0]?.id);
      const fresh = shows.some((f) => f.id === want) ? await api.call('show.get', { id: want }) : null;   // erst laden, dann Auswahl umstellen
      sel0.innerHTML = fnOptions(shows, { selected: want, none: t('(noch keine Show)') });   /* nach Ordnern, alphabetisch */
      if ((saveTimer || saving) && show && fresh?.id === show.id) return;   // eigene Änderung unterwegs – nicht mit altem Stand überschreiben
      const switched = !show || !fresh || fresh.id !== show.id;
      if (switched) { hist = { undo: [], redo: [] }; sel.clear(); selMk = null; head = 0; playStart = 0; loopA = loopB = null; panel = null; }
      if (fresh) {
        const extra = await loadMeta(fresh.id);
        if (!switched && (editSeq !== seq0 || saveTimer || saving || Object.keys(metaTimers).length || metaSaving)) return;
        show = fromServer(fresh, extra.tracks);
        markers = extra.markers; grid = extra.grid;
        if (selTrack >= show.tracks.length) selTrack = 0;
        await audioInfo();
        const s = await api.call('show.state', { id: show.id }).catch(() => null);
        if (s) setState(s, false);
      } else show = null;
      render();
      for (const b of box.querySelectorAll('[data-sren], [data-sdup], [data-sdel]')) b.disabled = !show;
    } catch (e) { if (e.code !== 'closed') banner(t('Shows: {error}', { error: e.message }), 'bad'); }
  }
  async function loadMeta(id) {
    const get = (key) => api.call('project.extra.get', { key }).then((r) => (r.value && typeof r.value === 'object' ? r.value[String(id)] : null)).catch(() => null);
    const [mk, gr, tr] = await Promise.all([get('showMarkers'), get('showGrid'), get('showTracks')]);
    return {
      markers: (Array.isArray(mk) ? mk : []).filter((m) => m && Number.isFinite(Number(m.t)))
        .map((m) => ({ id: String(m.id || uid()), name: String(m.name || '').slice(0, 40), t: Math.max(0, Math.round(Number(m.t))), color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : MK_COLORS[0] })),
      grid: normGrid(gr),
      tracks: Array.isArray(tr) ? tr : [],
    };
  }
  function fromServer(s, meta = []) {
    const anySolo = meta.some((m) => m?.solo);
    return {
      id: s.id, name: s.name, duration: s.duration,
      tracks: s.tracks.map((trk, ti) => {
        const m = meta[ti] || {};
        return { _k: uid(), name: trk.name, color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '', solo: !!m.solo,
          mute: anySolo ? !!m.mute : !!trk.mute, items: trk.items.map((i) => ({ _k: uid(), ...i })) };
      }),
    };
  }
  async function audioInfo() {
    const ids = new Set(allItems().filter((x) => x.it.type === 'Audio' && !audioFiles.has(x.it.function)).map((x) => x.it.function));
    if (!ids.size) return;
    try {
      media = (await api.call('media.list')).files.filter((f) => f.kind === 'audio');
      for (const id of ids) {
        const g = await api.call('media.get', { id }).catch(() => null);
        if (g?.file) audioFiles.set(id, { file: g.file, size: media.find((m) => m.name === g.file)?.size ?? null });
      }
    } catch { /* ohne Rechte: keine Wellenform */ }
  }

  // ---------- Speichern
  const effMute = (trk) => (show.tracks.some((x) => x.solo) ? trk.mute || !trk.solo : trk.mute);
  function payload() {
    return show.tracks.map((trk) => ({ name: trk.name, mute: effMute(trk), items: trk.items.map((i) => ({
      function: i.function, start: Math.round(i.start), duration: Math.round(i.duration), color: i.color || '', locked: !!i.locked,
      fadeIn: Number.isFinite(i.fadeIn) ? Math.round(i.fadeIn) : null, fadeOut: Number.isFinite(i.fadeOut) ? Math.round(i.fadeOut) : null })) }));
  }
  function save() {
    clearTimeout(saveTimer);
    const id = show.id;
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      if (!show || show.id !== id) return;
      saving++;
      try {
        // während die Show läuft, nimmt QLC+ keine Änderung an: kurz stoppen, speichern, an derselben Stelle weiter
        const resume = st.running && !st.paused ? pos() : null;
        if (st.running) await api.call('show.stop', { id });
        const r = await api.call('show.set', { id, tracks: payload() });
        if (show?.id === id) {
          r.tracks.forEach((trk, ti) => trk.items.forEach((i, ii) => { const mine = show.tracks[ti]?.items[ii]; if (mine) Object.assign(mine, { duration: i.duration, name: i.name, type: i.type, color: i.color }); }));
          show.duration = r.duration;
          render();
        }
        if (resume !== null) await api.call('show.play', { id, from: Math.round(resume) });
      } catch (e) { banner(e.message, 'bad'); load(id); }
      finally { saving--; }
    }, 300);
  }
  function saveMeta(key) {
    if (!show) return;
    const id = show.id;
    const value = key === 'showMarkers' ? (markers.length ? clone(markers) : null)
      : key === 'showGrid' ? { ...grid }
        : (show.tracks.some((x) => x.color || x.solo) ? show.tracks.map((x) => ({ color: x.color || '', solo: !!x.solo, mute: !!x.mute })) : null);
    clearTimeout(metaTimers[key]);
    metaTimers[key] = setTimeout(async () => {
      delete metaTimers[key];
      metaSaving++;
      try {
        const alive = new Set(shows.map((s) => String(s.id)));
        for (let i = 0; i < 4; i++) {   // Lesen-Ändern-Schreiben mit ifRev (zwei Geräte gleichzeitig)
          const r = await api.call('project.extra.get', { key });
          const cur = r.value && typeof r.value === 'object' && !Array.isArray(r.value) ? { ...r.value } : {};
          if (value === null) delete cur[String(id)]; else cur[String(id)] = value;
          for (const k of Object.keys(cur)) if (!alive.has(k)) delete cur[k];   // gelöschte Shows aufräumen
          try { await api.call('project.extra.set', { key, value: Object.keys(cur).length ? cur : null, ifRev: r.rev }); break; } catch (e) { if (e.code !== 'conflict') throw e; }
        }
      } catch (e) { banner(e.message, 'bad'); }
      finally { metaSaving--; }
    }, 250);
  }
  /** Änderung mit Rückgängig-Schritt: fn ändert show/markers/grid; parts = was gespeichert wird */
  const snapshot = () => JSON.stringify({ tracks: show.tracks, markers, grid });
  function change(fn, parts = ['show']) {
    if (!show) return;
    editSeq++;
    const before = snapshot();
    if (fn() === false) return;
    if (snapshot() === before) { render(); return; }
    hist.undo.push(before); if (hist.undo.length > 100) hist.undo.shift();
    hist.redo = [];
    render(); persist(parts);
  }
  function persist(parts) {
    if (parts.includes('show')) { save(); saveMeta('showTracks'); }
    if (parts.includes('markers')) saveMeta('showMarkers');
    if (parts.includes('grid')) saveMeta('showGrid');
  }
  function undo(redo = false) {
    const from = redo ? hist.redo : hist.undo, to = redo ? hist.undo : hist.redo;
    if (!show || !from.length) return;
    editSeq++;
    to.push(snapshot());
    const s = JSON.parse(from.pop());
    show.tracks = s.tracks; markers = s.markers; grid = normGrid(s.grid);
    const keys = new Set(allItems().map((x) => x.it._k));
    for (const k of [...sel]) if (!keys.has(k)) sel.delete(k);
    if (selMk && !markers.some((m) => m.id === selMk)) selMk = null;
    if (selTrack >= show.tracks.length) selTrack = 0;
    render(); persist(['show', 'markers', 'grid']);
  }

  // ---------- Zeichnen
  function render() {
    renderBars();
    if (!show) { tl.innerHTML = emptyCard({ icon: '🎬', title: t('Noch keine Show'),
      text: t('Eine Show ist eine Zeitleiste mit Spuren: Szenen, Effekte und Musik laufen auf die Sekunde genau ab – z. B. ein Krippenspiel oder ein Lied mit festem Licht zur Musik.'),
      actions: [{ attrs: 'data-proxy="#setupShow [data-new]"', label: '＋ ' + t('Erste Show anlegen'), primary: true }], topic: 'Shows' }); ed.innerHTML = ''; return; }
    const p = px();
    const end = showLen();
    const len = Math.max(60000, end + 20000, head + 10000);
    const step = labelStep(p);
    const labels = [];
    for (let ms = 0; ms <= len; ms += step) labels.push(`<span style="left:${ms * p}px">${fmtTime(ms, step < 1000)}</span>`);
    const lines = gridLines(grid, 0, len, 6 / p).map((l) => `<i class="${l.bar ? 'bar' : ''}" style="left:${l.t * p}px">${l.bar && (l.n - 1) % Math.max(1, Math.ceil(40 / (barMs(grid) * p))) === 0 ? `<b>${l.n}</b>` : ''}</i>`);
    const loop = st.loop || (loopA !== null && loopB !== null ? { from: Math.min(loopA, loopB), to: Math.max(loopA, loopB) } : null);
    const scrollL = tl.scrollLeft;
    tl.innerHTML = `<div class="tlinner" style="width:calc(var(--tlh) + ${len * p + 40}px)">
      <div class="tlrow tlmkrow"><span class="tlhead">${t('Marker')}</span><div class="tlmklane" data-ruler>${markers.map((m) => `<button type="button" class="tlmk ${m.id === selMk ? 'sel' : ''}" data-mk="${esc(m.id)}" style="left:${m.t * p}px;--mk:${m.color}" title="${esc(m.name)} · ${fmtTime(m.t)}"><span>${esc(m.name || '◆')}</span></button>`).join('')}</div></div>
      <div class="tlrow tlscale"><span class="tlhead" data-headtime></span><div class="tlmarks" data-ruler>${labels.join('')}
        ${loop ? `<div class="tlloop ${st.loop ? 'on' : ''}" style="left:${loop.from * p}px;width:${(loop.to - loop.from) * p}px"></div>` : ''}
        ${markers.map((m) => `<em class="tlmktick" style="left:${m.t * p}px;--mk:${m.color}"></em>`).join('')}
        ${end ? `<em class="tlend" style="left:${end * p}px" title="${t('Ende der Show')}">${t('Ende')}</em>` : ''}</div></div>
      <div class="tlgrid" style="left:var(--tlh)">${lines.join('')}${markers.map((m) => `<s style="left:${m.t * p}px;--mk:${m.color}"></s>`).join('')}${end ? `<s class="end" style="left:${end * p}px"></s>` : ''}</div>
      ${show.tracks.map((trk, ti) => `<div class="tlrow tltrack ${ti === selTrack ? 'sel' : ''} ${effMute(trk) ? 'mute' : ''}" data-t="${ti}" style="${trk.color ? `--trk:${trk.color}` : ''}">
        <div class="tlhead" data-thead><span class="tlname">${esc(trk.name)}</span>
          <span class="tlms"><button type="button" data-tm class="${trk.mute ? 'on' : ''}" title="${t('Stumm')}" aria-label="${t('Stumm')}">M</button><button type="button" data-ts class="${trk.solo ? 'on' : ''}" title="${t('Solo')}" aria-label="${t('Solo')}">S</button></span></div>
        <div class="tllane">${trk.items.map((it) => itemHtml(it, p)).join('')}</div></div>`).join('')}
      <div class="tlplay" data-playhead style="left:calc(var(--tlh) + ${head * p}px)"></div><div class="tlbox" data-boxsel hidden></div></div>`;
    tl.scrollLeft = scrollL;
    renderEdit(); renderTime(); drawWaves();
  }
  function itemHtml(it, p) {
    const w = Math.max(6, it.duration * p), one = sel.size === 1 && sel.has(it._k);
    const fi = Number.isFinite(it.fadeIn) ? Math.min(w, it.fadeIn * p) : 0, fo = Number.isFinite(it.fadeOut) ? Math.min(w, it.fadeOut * p) : 0;
    return `<div class="tlitem ${esc(it.type)} ${sel.has(it._k) ? 'sel' : ''} ${it.locked ? 'locked' : ''} ${w < 108 ? 'narrow' : ''}" data-k="${it._k}"
      style="left:${it.start * p}px;width:${w}px;${it.color ? `background:${esc(it.color)}` : ''}" title="${esc(it.name)} · ${fmtTime(it.start)} – ${fmtTime(it.start + it.duration)}">
      ${it.type === 'Audio' ? '<canvas class="tlwave"></canvas>' : ''}
      ${fi ? `<i class="tlfade in" style="width:${fi}px"></i>` : ''}${fo ? `<i class="tlfade out" style="width:${fo}px"></i>` : ''}
      <span>${it.locked ? '🔒 ' : ''}${esc(it.name)}</span>
      ${one && !it.locked ? '<i class="tlgrip l" data-grip="l"></i><i class="tlgrip r" data-grip="r"></i>' : ''}</div>`;
  }
  function renderBars() {
    for (const b of box.querySelectorAll('[data-snap]')) b.classList.toggle('on', !!snap[b.dataset.snap]);
    box.querySelector('[data-follow]').classList.toggle('on', follow);
    box.querySelector('[data-zoom]').value = zoomToSlider(zoom);
    const bpm = box.querySelector('[data-bpm]'), sig = box.querySelector('[data-sig]'), off = box.querySelector('[data-offset]');
    if (document.activeElement !== bpm) bpm.value = grid.bpm;
    if (document.activeElement !== off) off.value = Math.round(grid.offset) / 1000;
    const s = `${grid.num}/${grid.den}`;
    if (![...sig.options].some((o) => o.value === s)) sig.insertAdjacentHTML('beforeend', `<option>${s}</option>`);
    sig.value = s;
    box.querySelector('[data-gridsum]').textContent = t('Mehr: Raster ({bpm} BPM · {sig}) und Einrasten', { bpm: grid.bpm, sig: s });
    box.querySelector('[data-undo]').disabled = !hist.undo.length;
    box.querySelector('[data-redo]').disabled = !hist.redo.length;
    const lb = box.querySelector('[data-loop]');
    lb.classList.toggle('on', !!st.loop);
    box.querySelector('[data-loopa]').classList.toggle('on', loopA !== null);
    box.querySelector('[data-loopb]').classList.toggle('on', loopB !== null);
    const play = box.querySelector('[data-play]');
    play.textContent = st.running && !st.paused ? t('⏸ Pause') : st.paused ? t('▶ Weiter') : t('▶ Abspielen');
    play.classList.toggle('on', st.running && !st.paused);
    for (const b of box.querySelectorAll('[data-transport] button, .shbar button, .shbar input, .shbar select')) if (!b.matches('[data-new]')) b.disabled = !show || (b.matches('[data-undo]') && !hist.undo.length) || (b.matches('[data-redo]') && !hist.redo.length);
  }
  function renderTime() {
    const ms = st.running ? pos() : head;
    box.querySelector('[data-time]').textContent = fmtTime(ms);
    box.querySelector('[data-pos]').textContent = show ? t('Takt {bar} · Länge {len}', { bar: barBeat(ms, grid), len: fmtTime(showLen()) }) : '';
    const h = tl.querySelector('[data-playhead]');
    if (h) { h.style.left = `calc(var(--tlh) + ${ms * px()}px)`; h.classList.toggle('run', st.running && !st.paused); }
    const ht = tl.querySelector('[data-headtime]'); if (ht) ht.textContent = barBeat(ms, grid);
  }
  // Wellenform nur im sichtbaren Ausschnitt zeichnen (lange Lieder bei großem Zoom sprengen sonst jedes Canvas)
  let waveRaf = 0;
  function drawWaves() {
    cancelAnimationFrame(waveRaf);
    waveRaf = requestAnimationFrame(() => {
      const view = tl.getBoundingClientRect(), left = laneLeft();
      for (const el of tl.querySelectorAll('.tlitem.Audio')) {
        const x = findItem(el.dataset.k); if (!x) continue;
        const info = audioFiles.get(x.it.function);
        const cv = el.querySelector('canvas'); if (!cv || !info) continue;
        const data = waveNow(info.file, info.size);
        if (!data) { wave(info.file, info.size).then(() => drawWaves(), () => { el.classList.add('nowave'); }); continue; }
        const r = el.getBoundingClientRect();
        const x0 = Math.max(r.left, view.left, left), x1 = Math.min(r.right, view.right);
        if (x1 <= x0) { cv.style.display = 'none'; continue; }
        const w = Math.round(x1 - x0), hgt = Math.round(r.height - 4), dpr = window.devicePixelRatio || 1;
        cv.style.display = ''; cv.style.left = (x0 - r.left) + 'px'; cv.style.width = w + 'px'; cv.style.height = hgt + 'px';
        cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr);
        const t0 = (x0 - r.left) / px(), t1 = t0 + w / px();
        drawWave(cv.getContext('2d'), cv.width, cv.height, data, t0, t1);
        cv.dataset.drawn = '1';
      }
    });
  }
  tl.addEventListener('scroll', drawWaves, { passive: true });
  window.addEventListener('resize', () => { if (visible()) drawWaves(); });

  // ---------- Seitenpanel
  function renderEdit() {
    if (!show) { ed.innerHTML = ''; return; }
    if (panel === 'audio') {
      ed.innerHTML = `<h4>${t('♪ Musik hinzufügen')}</h4>
        ${media.length ? `<label>${t('Datei')} <select data-afile>${media.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join('')}</select></label>
        <div class="row"><button type="button" data-aadd class="primary">${t('＋ Hinzufügen')}</button><button type="button" data-aclose>${t('Abbrechen')}</button></div>
        <p class="muted small">${t('Die Musik kommt an den Anfang einer eigenen Spur. Die Länge der Show folgt der Musik.')}</p>`
        : `<p class="muted">${t('Noch keine Musik – erst unter Einrichten › Audio & Video hochladen.')}</p><button type="button" data-aclose>${t('Schließen')}</button>`}`;
      return;
    }
    const mk = markers.find((m) => m.id === selMk);
    if (mk) {
      ed.innerHTML = `<h4>${t('Marker')}</h4>
        <label>${t('Name')} <input data-mname value="${esc(mk.name)}" maxlength="40"></label>
        <label>${t('Zeit (s)')} <input type="number" data-mtime min="0" step="0.01" value="${mk.t / 1000}" class="tiny"></label>
        <div class="shcolors" data-mcolors>${MK_COLORS.map((c) => `<button type="button" data-mcol="${c}" class="${c === mk.color ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
        <div class="row"><button type="button" data-mplay>${t('▶ ab hier')}</button><button type="button" data-mdel class="danger">${t('Marker löschen')}</button></div>`;
      return;
    }
    const items = selItems();
    const usable = fns.filter((f) => f.type !== 'Show' || f.id !== show.id);
    const sec = (v) => (Number.isFinite(v) ? Math.round(v) / 1000 : '');
    if (items.length === 1) {
      const it = items[0].it;
      ed.innerHTML = `<h4>${t('Eintrag')}</h4>
        <label>${t('Funktion')} <select data-ifn aria-label="${t('Funktion')}">${fnOptions(usable, { selected: it.function })}</select></label>
        <div class="shfields"><label>${t('Start (s)')} <input data-istart type="number" min="0" step="0.1" value="${sec(it.start)}" class="tiny"></label>
        <label>${t('Dauer (s)')} <input data-idur type="number" min="0.1" step="0.1" value="${sec(it.duration)}" class="tiny"></label>
        <label>${t('Einblenden (s)')} <input data-ifi type="number" min="0" step="0.1" value="${sec(it.fadeIn)}" placeholder="${t('Standard')}" class="tiny"></label>
        <label>${t('Ausblenden (s)')} <input data-ifo type="number" min="0" step="0.1" value="${sec(it.fadeOut)}" placeholder="${t('Standard')}" class="tiny"></label></div>
        <div class="shfields"><label>${t('Farbe')} <input type="color" data-icol value="${esc(it.color || '#3a5bd9')}"></label>
        <label class="chk"><input type="checkbox" data-ilock ${it.locked ? 'checked' : ''}> ${t('gesperrt')}</label></div>
        <div class="row"><button type="button" data-copy>${t('⧉ Kopieren')}</button><button type="button" data-dup>${t('Duplizieren')}</button>
        <button type="button" data-idel class="danger">${t('Eintrag löschen')}</button></div>
        <p class="muted small">${t('Ein-/Ausblenden leer = Zeiten der Funktion.')}</p>`;
      return;
    }
    if (items.length > 1) {
      ed.innerHTML = `<h4>${tn(items.length, '1 Eintrag gewählt', '{n} Einträge gewählt')}</h4>
        <div class="shfields"><label>${t('Einblenden (s)')} <input data-ifi type="number" min="0" step="0.1" placeholder="${t('Standard')}" class="tiny"></label>
        <label>${t('Ausblenden (s)')} <input data-ifo type="number" min="0" step="0.1" placeholder="${t('Standard')}" class="tiny"></label>
        <label>${t('Farbe')} <input type="color" data-icol value="${esc(items[0].it.color || '#3a5bd9')}"></label></div>
        <div class="row"><button type="button" data-nudge="-1" aria-label="${t('Früher')}">◀</button><button type="button" data-nudge="1" aria-label="${t('Später')}">▶</button>
        <button type="button" data-lockall>${t('🔒 Sperren')}</button><button type="button" data-unlockall>${t('Entsperren')}</button></div>
        <div class="row"><button type="button" data-copy>${t('⧉ Kopieren')}</button><button type="button" data-dup>${t('Duplizieren')}</button>
        <button type="button" data-idel class="danger">${t('Löschen')}</button></div>`;
      return;
    }
    const trk = show.tracks[selTrack];
    if (!trk) { ed.innerHTML = ''; return; }
    ed.innerHTML = `<h4>${t('Spur')}</h4>
      <label>${t('Name')} <input data-tname value="${esc(trk.name)}" maxlength="60" aria-label="${t('Name der Spur')}"></label>
      <div class="shcolors">${TRK_COLORS.map((c) => `<button type="button" data-tcol="${c}" class="${c === (trk.color || '') ? 'on' : ''}" style="background:${c || 'transparent'}" aria-label="${c || t('ohne Farbe')}">${c ? '' : '∅'}</button>`).join('')}</div>
      <div class="row"><label class="chk"><input type="checkbox" data-tmute ${trk.mute ? 'checked' : ''}> ${t('stumm')}</label>
        <label class="chk"><input type="checkbox" data-tsolo ${trk.solo ? 'checked' : ''}> ${t('solo')}</label></div>
      <div class="row"><button type="button" data-tup title="${t('Spur nach oben')}" aria-label="${t('Spur nach oben')}">▲</button><button type="button" data-tdown title="${t('Spur nach unten')}" aria-label="${t('Spur nach unten')}">▼</button>
        <button type="button" data-tdel class="danger" ${show.tracks.length < 2 ? 'disabled' : ''}>${t('Spur löschen')}</button></div>
      ${clip ? `<div class="row"><button type="button" data-paste>${t('Einfügen am Abspielkopf')}</button></div>` : ''}
      <p class="muted small">${t('Einen Balken antippen, um ihn zu bearbeiten.')}</p>`;
  }

  // ---------- Abspielen (Zustand kommt von QLC+, Ereignis show.state)
  const pos = () => (st.running && !st.paused ? Math.min(st.elapsed + (performance.now() - st.at), Math.max(st.elapsed, showLen())) : st.elapsed);
  function setState(d, draw = true) {
    const wasRunning = st.running;
    st = { running: !!d.running, paused: !!d.paused, elapsed: Number(d.elapsed) || 0, loop: d.loop || null, at: performance.now() };
    if (st.loop) { loopA = st.loop.from; loopB = st.loop.to; }
    if (st.running) head = st.elapsed;
    else if (wasRunning) head = playStart;
    if (draw) { renderBars(); render(); }
    if (st.running && !st.paused) tick();
  }
  let raf = 0;
  function tick() {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!show || !st.running || st.paused) return;
      if (!visible()) { raf = requestAnimationFrame(step); return; }
      const ms = pos();
      renderTime();
      if (follow) {
        const x = ms * px(), w = tl.clientWidth - tl.querySelector('.tlhead')?.offsetWidth;
        if (x < tl.scrollLeft || x > tl.scrollLeft + w * 0.85) { tl.scrollLeft = Math.max(0, x - w * 0.2); }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  api.on('show.state', (d) => { if (show && d.id === show.id && !seeking) setState(d); });   // während eines Sprungs: ältere Meldungen überspringen
  api.on('function.state', (d) => { if (show && d.id === show.id) api.call('show.state', { id: show.id }).then((s) => setState(s)).catch(() => {}); });
  async function playPause() {
    if (!show) return;
    try {
      if (st.running && !st.paused) setState(await api.call('show.pause', { id: show.id }));
      else if (st.paused) setState(await api.call('show.play', { id: show.id }));
      else { playStart = head; setState(await api.call('show.play', { id: show.id, from: Math.round(head) })); }
    } catch (e) { banner(e.message, 'bad'); }
  }
  let seekSeq = 0, seeking = 0;
  async function setHead(ms) {
    head = Math.max(0, Math.round(ms));
    if (st.running) {
      st.elapsed = head; st.at = performance.now();
      const my = ++seekSeq;   // nur die Antwort auf den letzten Sprung zählt (schnell hintereinander getippt)
      seeking++;
      try { const r = await api.call('show.seek', { id: show.id, to: head }); if (my === seekSeq) setState(r); } catch (e) { banner(e.message, 'bad'); }
      finally { seeking--; }
    } else { playStart = head; renderTime(); }
  }
  async function toggleLoop() {
    if (!show) return;
    try {
      if (st.loop) { setState(await api.call('show.loop', { id: show.id, from: null, to: null })); loopA = loopB = null; render(); return; }
      let a = loopA, b = loopB;
      if (a === null || b === null || Math.abs(b - a) < 500) {
        // ohne A/B: gewählte Einträge, sonst zwischen den Markern um den Abspielkopf, sonst 4 Takte ab Kopf
        const it = selItems();
        if (it.length) { a = Math.min(...it.map((x) => x.it.start)); b = Math.max(...it.map((x) => x.it.start + x.it.duration)); }
        else {
          const ts = markers.map((m) => m.t).sort((x, y) => x - y);
          const before = ts.filter((x) => x <= head).pop(), after = ts.find((x) => x > head);
          a = before ?? head; b = after ?? a + 4 * barMs(grid);
        }
      }
      setState(await api.call('show.loop', { id: show.id, from: Math.round(Math.min(a, b)), to: Math.round(Math.max(a, b)) }));
    } catch (e) { banner(e.message, 'bad'); }
  }

  // ---------- Bearbeiten
  function snapOpts(excludeKeys = new Set()) {
    const edges = [];
    for (const { it } of allItems()) if (!excludeKeys.has(it._k)) edges.push(it.start, it.start + it.duration);
    return { grid, snap, markers: markers.map((m) => m.t), edges: snap.edge ? [...edges, head] : [], tolMs: 12 / px(), freeMs: 10 };
  }
  function addItemAtEnd() {
    const trk = show.tracks[selTrack]; if (!trk) return;
    const first = fns.find((f) => f.type === 'Scene') || fns.find((f) => f.id !== show.id && f.type !== 'Show');
    if (!first) { banner(t('Erst eine Szene oder andere Funktion anlegen.'), 'bad'); return; }
    const end = trk.items.reduce((m, i) => Math.max(m, i.start + i.duration), 0);
    const it = { _k: uid(), function: first.id, name: first.name, type: first.type, start: end, duration: 5000, color: '', locked: false, fadeIn: null, fadeOut: null };
    change(() => { trk.items.push(it); sel = new Set([it._k]); selMk = null; });
  }
  function deleteSelected() {
    const items = selItems(); if (!items.length) return;
    const locked = items.filter((x) => x.it.locked).length;
    change(() => { for (const { it, trk } of items) if (!it.locked) trk.items.splice(trk.items.indexOf(it), 1); sel = new Set(items.filter((x) => x.it.locked).map((x) => x.it._k)); });
    if (locked) banner(tn(locked, '1 gesperrter Eintrag bleibt.', '{n} gesperrte Einträge bleiben.'));
  }
  function copySelected() {
    const items = selItems(); if (!items.length) return false;
    const t0 = Math.min(...items.map((x) => x.it.start)), tr0 = Math.min(...items.map((x) => x.ti));
    clip = { items: items.map(({ it, ti }) => ({ dt: ti - tr0, rel: it.start - t0, ...clone({ ...it, _k: undefined }) })), span: Math.max(...items.map((x) => x.it.start + x.it.duration)) - t0 };
    return true;
  }
  function paste(at, trackIdx = selTrack) {
    if (!clip || !show) return;
    change(() => {
      const keys = [];
      for (const c of clip.items) {
        const ti = Math.min(show.tracks.length - 1, trackIdx + c.dt);
        const { dt, rel, ...rest } = c;
        const it = { ...rest, _k: uid(), start: Math.max(0, Math.round(at + rel)), locked: false };
        show.tracks[ti].items.push(it); keys.push(it._k);
      }
      sel = new Set(keys); selMk = null;
    });
  }
  function duplicate() {
    const items = selItems(); if (!items.length) return;
    copySelected();
    const end = Math.max(...items.map((x) => x.it.start + x.it.duration));
    paste(end, Math.min(...items.map((x) => x.ti)));
  }
  function nudge(dir, big) {
    const items = selItems().filter((x) => !x.it.locked); if (!items.length) return;
    const step = snap.beat || snap.bar ? (big || snap.bar && !snap.beat ? barMs(grid) : beatMs(grid)) : (big ? 1000 : 100);
    change(() => { for (const { it } of items) it.start = Math.max(0, Math.round(it.start + dir * step)); });
  }
  function addMarker() {
    const n = markers.length + 1;
    const m = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: t('Marker {n}', { n }), t: Math.round(st.running ? pos() : head), color: MK_COLORS[(n - 1) % MK_COLORS.length] };
    change(() => { markers.push(m); markers.sort((a, b) => a.t - b.t); selMk = m.id; sel.clear(); }, ['markers']);
  }
  async function addAudio(file) {
    try {
      banner(t('Musik wird gelesen …'));
      // vorhandene Audio-Funktion zu dieser Datei nehmen, sonst anlegen
      let fn = null;
      for (const f of fns.filter((x) => x.type === 'Audio')) {
        if (!audioFiles.has(f.id)) { const g = await api.call('media.get', { id: f.id }).catch(() => null); if (g?.file) audioFiles.set(f.id, { file: g.file, size: media.find((m) => m.name === g.file)?.size ?? null }); }
        if (audioFiles.get(f.id)?.file === file) { fn = f; break; }
      }
      if (!fn) {
        const base = file.replace(/\.[^.]+$/, '');
        fn = await api.call('audio.create', { file }).catch(() => api.call('audio.create', { file, name: `${base} ♪` }));
        fns = await api.call('function.list');
      }
      const size = media.find((m) => m.name === file)?.size ?? null;
      audioFiles.set(fn.id, { file, size });
      let dur = 0;
      try { dur = (await wave(file, size)).duration; } catch { dur = 0; }   // Länge aus der Datei (sonst die von QLC+)
      change(() => {
        let ti = selTrack;
        if (show.tracks[ti]?.items.length) { show.tracks.unshift({ _k: uid(), name: t('Musik'), color: '', solo: false, mute: false, items: [] }); ti = 0; }
        const it = { _k: uid(), function: fn.id, name: fn.name, type: 'Audio', start: 0, duration: dur, color: '', locked: false, fadeIn: null, fadeOut: null };
        show.tracks[ti].items.push(it); selTrack = ti; sel = new Set([it._k]); selMk = null; panel = null;
      });
      banner('');
    } catch (e) { banner(e.message, 'bad'); }
  }
  async function estimate() {
    const a = allItems().find((x) => x.it.type === 'Audio' && audioFiles.has(x.it.function));
    if (!a) { banner(t('Keine Musik in dieser Show – erst „♪ Musik“ hinzufügen.'), 'bad'); return; }
    try {
      banner(t('Musik wird gelesen …'));
      const info = audioFiles.get(a.it.function), w = await wave(info.file, info.size);
      if (!w.tempo) { banner(t('Kein klarer Schlag gefunden – bitte im Takt tippen.'), 'bad'); return; }
      change(() => { grid = normGrid({ ...grid, bpm: w.tempo.bpm, offset: a.it.start + w.tempo.offset }); }, ['grid']);
      banner(t('Geschätzt: {bpm} BPM, erster Schlag bei {t}', { bpm: w.tempo.bpm, t: fmtTime(grid.offset) }));
      setTimeout(() => banner(''), 4000);
    } catch (e) { banner(t('Musik konnte nicht gelesen werden: {error}', { error: e.message }), 'bad'); }
  }
  let taps = [];
  function tap() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    const bpm = tapBpm(taps);
    if (bpm) change(() => { grid = normGrid({ ...grid, bpm }); }, ['grid']);
  }
  function setZoom(z, anchorClientX) {
    const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    if (Math.abs(nz - zoom) < 0.01) return;
    const ax = anchorClientX ?? (laneLeft() + (tl.clientWidth - (tl.querySelector('.tlhead')?.offsetWidth || 0)) / 2);
    const tAt = timeAt(ax);
    zoom = nz; setPref('zoom', Math.round(zoom * 100) / 100);
    render();
    // Zeitpunkt unter dem Finger/der Maus bleibt an seiner Stelle
    const base = laneLeft() + tl.scrollLeft;
    tl.scrollLeft = Math.max(0, tAt * px() + base - ax);
    drawWaves();
  }

  // ---------- Knöpfe
  box.querySelector('[data-sel]').addEventListener('change', (e) => { sel.clear(); selMk = null; selTrack = 0; load(Number(e.target.value)); });
  box.querySelector('[data-zoom]').addEventListener('input', (e) => setZoom(sliderToZoom(Number(e.target.value))));
  box.addEventListener('click', async (e) => {
    const el = e.target.closest('button') || e.target;
    try {
      if (el.matches('[data-new]')) {
        const name = (await uiPrompt(t('Name der neuen Show:'), t('Show {n}', { n: shows.length + 1 }))); if (!name) return;
        const s = await api.call('show.create', { name: name.trim() }); selTrack = 0; sel.clear(); await load(s.id); return;
      }
      if (el.matches('[data-musicshow]')) {   /* Generator (musicshow.js): Musik dieser Show vorwählen */
        const a = allItems().find((x) => ['Audio', 'Video'].includes(x.it.type));
        const g = a ? await api.call('media.get', { id: a.it.function }).catch(() => null) : null;
        document.dispatchEvent(new CustomEvent('ldc:music-show', { detail: { file: g?.file } })); return;
      }
      if (!show) return;
      // immer die Show, die in der Auswahl steht (nach Duplizieren zeigt sie die Kopie schon, bevor deren Daten geladen sind)
      const curId = Number(box.querySelector('[data-sel]').value) || show.id;
      const nm = fns.find((f) => f.id === curId)?.name || t('Show');
      if (el.matches('[data-sren]')) {
        const n = (await uiPrompt(t('Neuer Name der Show:'), nm)); if (!n?.trim() || n.trim() === nm) return;
        await api.call('function.rename', { id: curId, name: n.trim() }); await load(curId); return;
      }
      if (el.matches('[data-sdup]')) { const c = await api.call('function.duplicate', { id: curId }); selTrack = 0; sel.clear(); await load(c.id); return; }
      if (el.matches('[data-sdel]')) {
        if (!(await uiConfirm(t('Show „{name}“ löschen? (Rückgängig über ☰)', { name: nm }), { danger: true, ok: t('Löschen') }))) return;
        const id = curId; show = null; selTrack = 0; sel.clear();
        await api.call('function.delete', { id }); await load(); return;
      }
      if (el.matches('[data-play]')) { await playPause(); return; }
      if (el.matches('[data-stop]')) { setState(await api.call('show.stop', { id: show.id })); return; }
      if (el.matches('[data-home]')) { await setHead(0); tl.scrollLeft = 0; return; }
      if (el.matches('[data-loopa]')) { loopA = Math.round(st.running && !st.paused ? pos() : head); if (st.loop && loopB !== null && Math.abs(loopB - loopA) >= 500) setState(await api.call('show.loop', { id: show.id, from: Math.min(loopA, loopB), to: Math.max(loopA, loopB) })); else render(); return; }
      if (el.matches('[data-loopb]')) { loopB = Math.round(st.running && !st.paused ? pos() : head); if (st.loop && loopA !== null && Math.abs(loopB - loopA) >= 500) setState(await api.call('show.loop', { id: show.id, from: Math.min(loopA, loopB), to: Math.max(loopA, loopB) })); else render(); return; }
      if (el.matches('[data-loop]')) { await toggleLoop(); return; }
      if (el.matches('[data-addmarker]')) { addMarker(); return; }
      if (el.matches('[data-undo]')) { undo(false); return; }
      if (el.matches('[data-redo]')) { undo(true); return; }
      if (el.matches('[data-snap]')) { snap[el.dataset.snap] = !snap[el.dataset.snap]; setPref('snap', snap); renderBars(); return; }
      if (el.matches('[data-follow]')) { follow = !follow; setPref('follow', follow); renderBars(); return; }
      if (el.matches('[data-zin], [data-zout]')) { setZoom(zoom * (el.matches('[data-zin]') ? 1.5 : 1 / 1.5)); return; }
      if (el.matches('[data-tap]')) { tap(); return; }
      if (el.matches('[data-estimate]')) { await estimate(); return; }
      if (el.matches('[data-addtrack]')) { change(() => { show.tracks.push({ _k: uid(), name: t('Spur {n}', { n: show.tracks.length + 1 }), color: '', solo: false, mute: false, items: [] }); selTrack = show.tracks.length - 1; sel.clear(); selMk = null; }); return; }
      if (el.matches('[data-additem]')) { addItemAtEnd(); return; }
      if (el.matches('[data-addaudio]')) {
        media = (await api.call('media.list')).files.filter((f) => f.kind === 'audio');
        panel = 'audio'; renderEdit(); ed.scrollIntoView?.({ block: 'nearest' }); return;
      }
      if (el.matches('[data-aclose]')) { panel = null; renderEdit(); return; }
      if (el.matches('[data-aadd]')) { await addAudio(ed.querySelector('[data-afile]').value); return; }
      // Marker
      const mk = markers.find((m) => m.id === selMk);
      if (el.matches('[data-mcol]') && mk) { change(() => { mk.color = el.dataset.mcol; }, ['markers']); return; }
      if (el.matches('[data-mdel]') && mk) { change(() => { markers = markers.filter((m) => m !== mk); selMk = null; }, ['markers']); return; }
      if (el.matches('[data-mplay]') && mk) { await setHead(mk.t); if (!st.running || st.paused) await playPause(); return; }
      // Einträge
      if (el.matches('[data-idel]')) { deleteSelected(); return; }
      if (el.matches('[data-copy]')) { if (copySelected()) { banner(tn(clip.items.length, '1 Eintrag kopiert.', '{n} Einträge kopiert.')); setTimeout(() => banner(''), 2000); } return; }
      if (el.matches('[data-dup]')) { duplicate(); return; }
      if (el.matches('[data-paste]')) { paste(head); return; }
      if (el.matches('[data-nudge]')) { nudge(Number(el.dataset.nudge), false); return; }
      if (el.matches('[data-lockall], [data-unlockall]')) { const v = el.matches('[data-lockall]'); change(() => { for (const { it } of selItems()) it.locked = v; }); return; }
      // Spuren
      const trk = show.tracks[selTrack];
      const row = el.closest('.tltrack');
      if (el.matches('[data-tm], [data-ts]') && row) {
        const tr = show.tracks[Number(row.dataset.t)];
        change(() => { if (el.matches('[data-tm]')) tr.mute = !tr.mute; else tr.solo = !tr.solo; });
        return;
      }
      if (el.matches('[data-tcol]') && trk) { change(() => { trk.color = el.dataset.tcol; }); return; }
      if (el.matches('[data-tdel]') && trk) {
        if (!(await uiConfirm(tn(trk.items.length, 'Spur „{name}“ mit 1 Eintrag löschen?', 'Spur „{name}“ mit {n} Einträgen löschen?', { name: trk.name }), { danger: true, ok: t('Löschen') }))) return;
        const at = show.tracks.indexOf(trk); if (at < 0) return;   /* während der Rückfrage neu geladen */
        change(() => { show.tracks.splice(at, 1); selTrack = Math.max(0, at - 1); sel.clear(); }); return;
      }
      if (el.matches('[data-tup], [data-tdown]') && trk) {
        const j = selTrack + (el.matches('[data-tup]') ? -1 : 1); if (j < 0 || j >= show.tracks.length) return;
        change(() => { [show.tracks[selTrack], show.tracks[j]] = [show.tracks[j], show.tracks[selTrack]]; selTrack = j; }); return;
      }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('change', (e) => {
    const el = e.target; if (!show) return;
    const trk = show.tracks[selTrack], items = selItems(), it = items.length === 1 ? items[0].it : null;
    const mk = markers.find((m) => m.id === selMk);
    const sec = (v, min = 0) => (el.value === '' ? null : Math.max(min, Math.round(Number(el.value) * 1000)));
    if (el.matches('[data-bpm]')) change(() => { grid = normGrid({ ...grid, bpm: Number(el.value) }); }, ['grid']);
    else if (el.matches('[data-sig]')) { const [num, den] = el.value.split('/').map(Number); change(() => { grid = normGrid({ ...grid, num, den }); }, ['grid']); }
    else if (el.matches('[data-offset]')) change(() => { grid = normGrid({ ...grid, offset: sec(el) ?? 0 }); }, ['grid']);
    else if (el.matches('[data-mname]') && mk) change(() => { mk.name = el.value.trim().slice(0, 40); }, ['markers']);
    else if (el.matches('[data-mtime]') && mk) change(() => { mk.t = sec(el) ?? 0; markers.sort((a, b) => a.t - b.t); }, ['markers']);
    else if (el.matches('[data-tname]') && trk) change(() => { trk.name = el.value.trim() || trk.name; });
    else if (el.matches('[data-tmute]') && trk) change(() => { trk.mute = el.checked; });
    else if (el.matches('[data-tsolo]') && trk) change(() => { trk.solo = el.checked; });
    else if (el.matches('[data-ifn]') && it) { const f = fns.find((x) => x.id === Number(el.value)); change(() => { Object.assign(it, { function: f.id, name: f.name, type: f.type }); }); audioInfo().then(drawWaves); }
    else if (el.matches('[data-istart]') && it) change(() => { it.start = sec(el) ?? 0; });
    else if (el.matches('[data-idur]') && it) change(() => { it.duration = Math.max(MIN_DUR, sec(el) ?? MIN_DUR); });
    else if (el.matches('[data-ifi]') && items.length) change(() => { for (const x of items) x.it.fadeIn = sec(el); });
    else if (el.matches('[data-ifo]') && items.length) change(() => { for (const x of items) x.it.fadeOut = sec(el); });
    else if (el.matches('[data-icol]') && items.length) change(() => { for (const x of items) x.it.color = el.value; });
    else if (el.matches('[data-ilock]') && it) change(() => { it.locked = el.checked; });
  });

  // ---------- Zeigen, Ziehen, Auswählen
  let drag = null, armed = null;
  const disarm = () => { if (armed) { clearTimeout(armed.timer); armed = null; } };
  tl.addEventListener('pointerdown', (e) => {
    if (!show || e.button > 0) return;
    if (pinch) return;
    const touch = e.pointerType === 'touch';
    const mkEl = e.target.closest('.tlmk'), itEl = e.target.closest('.tlitem'), ruler = e.target.closest('[data-ruler]');
    const headEl = e.target.closest('[data-thead]'), lane = e.target.closest('.tllane');
    if (e.target.closest('button[data-tm], button[data-ts]')) return;
    if (mkEl) {
      const m = markers.find((x) => x.id === mkEl.dataset.mk); if (!m) return;
      const was = selMk === m.id;
      selMk = m.id; sel.clear(); panel = null;
      if (!was) { render(); }
      if (touch && !was) return;   // Touch: erst antippen (wählt), dann ziehen
      drag = { kind: 'marker', m, t0: m.t, x: e.clientX, before: snapshot(), moved: false };
      capture(e); e.preventDefault(); return;
    }
    if (itEl) {
      const x = findItem(itEl.dataset.k); if (!x) return;
      const k = x.it._k, grip = e.target.dataset.grip;
      selTrack = x.ti; selMk = null; panel = null;
      if (e.ctrlKey || e.metaKey || e.shiftKey) { if (sel.has(k)) sel.delete(k); else sel.add(k); render(); return; }
      if (touch && !sel.has(k)) {
        // Touch: antippen wählt, langes Drücken nimmt dazu (Mehrfachauswahl), wischen scrollt
        disarm();
        armed = { x: e.clientX, y: e.clientY, k, timer: setTimeout(() => { const a = armed; armed = null; if (!a) return; navigator.vibrate?.(15); sel.add(a.k); armed = { done: true }; render(); }, 450) };
        return;
      }
      if (!sel.has(k)) { sel = new Set([k]); render(); }
      if (x.it.locked) return;
      const moving = grip ? [x] : selItems().filter((y) => !y.it.locked);
      drag = { kind: grip ? 'resize' : 'move', grip, prim: x, x: e.clientX, y: e.clientY, before: snapshot(), moved: false,
        orig: moving.map((y) => ({ it: y.it, ti: y.ti, start: y.it.start, dur: y.it.duration })), excl: new Set(moving.map((y) => y.it._k)), dt: 0 };
      capture(e); e.preventDefault(); return;
    }
    if (headEl) { const ti = Number(headEl.closest('.tltrack').dataset.t); selTrack = ti; sel.clear(); selMk = null; panel = null; render(); return; }
    if (ruler) {
      if (touch) { armed = { x: e.clientX, y: e.clientY, tap: true, ruler: true, timer: 0 }; return; }   // erst beim Loslassen (Wischen scrollt)
      setHeadFromX(e.clientX);
      if (!touch) { drag = { kind: 'scrub' }; capture(e); e.preventDefault(); }
      return;
    }
    if (lane) {
      const ti = Number(lane.closest('.tltrack').dataset.t);
      if (touch) { armed = { x: e.clientX, y: e.clientY, tap: true, ti, timer: 0 }; return; }
      const r = tl.querySelector('.tlinner').getBoundingClientRect();
      drag = { kind: 'box', x: e.clientX, y: e.clientY, ox: r.left, oy: r.top, ti, add: e.ctrlKey || e.metaKey, base: new Set(sel), moved: false };
      capture(e); e.preventDefault();
    }
  });
  const capture = (e) => { try { e.target.setPointerCapture?.(e.pointerId); } catch { /* ohne aktiven Zeiger */ } };
  function setHeadFromX(clientX) {
    const raw = timeAt(clientX);
    setHead(snap.marker || snap.beat || snap.bar ? snapTime(raw, { ...snapOpts(), edges: [] }) : raw);
  }
  tl.addEventListener('pointermove', (e) => {
    if (armed && !armed.done && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 10) disarm();
    if (!drag) return;
    const p = px();
    if (drag.kind === 'scrub') { setHeadFromX(e.clientX); return; }
    if (drag.kind === 'marker') {
      const d = (e.clientX - drag.x) / p;
      if (Math.abs(e.clientX - drag.x) > 3) drag.moved = true;
      drag.m.t = snapTime(drag.t0 + d, { ...snapOpts(), markers: markers.filter((m) => m !== drag.m).map((m) => m.t) });
      const el = tl.querySelector(`.tlmk[data-mk="${CSS.escape(drag.m.id)}"]`); if (el) el.style.left = drag.m.t * p + 'px';
      return;
    }
    if (drag.kind === 'box') {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5 && !drag.moved) return;
      drag.moved = true;
      const b = tl.querySelector('[data-boxsel]');
      const x0 = Math.min(drag.x, e.clientX), x1 = Math.max(drag.x, e.clientX), y0 = Math.min(drag.y, e.clientY), y1 = Math.max(drag.y, e.clientY);
      const r = tl.querySelector('.tlinner').getBoundingClientRect();
      Object.assign(b.style, { left: x0 - r.left + 'px', top: y0 - r.top + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px' }); b.hidden = false;
      sel = new Set(drag.add ? drag.base : []);
      for (const el of tl.querySelectorAll('.tlitem')) {
        const q = el.getBoundingClientRect();
        const hit = q.right >= x0 && q.left <= x1 && q.bottom >= y0 && q.top <= y1;
        el.classList.toggle('sel', hit || sel.has(el.dataset.k));
        if (hit) sel.add(el.dataset.k);
      }
      return;
    }
    const d = (e.clientX - drag.x) / p;
    if (!drag.moved && Math.abs(e.clientX - drag.x) < 3 && Math.abs(e.clientY - drag.y) < 3) return;
    drag.moved = true;
    const opts = snapOpts(drag.excl);
    const pr = drag.orig.find((o) => o.it === drag.prim.it) || drag.orig[0];
    if (drag.kind === 'resize') {
      const o = drag.orig[0], end0 = o.start + o.dur;
      if (drag.grip === 'l') { const s = Math.min(end0 - MIN_DUR, snapTime(o.start + d, opts)); o.it.start = Math.max(0, s); o.it.duration = end0 - o.it.start; }
      else { const en = Math.max(o.start + MIN_DUR, snapTime(end0 + d, opts)); o.it.duration = en - o.start; }
    } else {
      // Anfang einrasten; liegt das Ende näher an einem Marker/einer Kante, das Ende
      let ns = snapTime(pr.start + d, opts);
      const endMag = magnetTime(pr.start + pr.dur + d, opts), startMag = magnetTime(pr.start + d, opts);
      if (endMag !== null && (startMag === null || Math.abs(endMag - (pr.start + pr.dur + d)) < Math.abs(startMag - (pr.start + d)))) ns = endMag - pr.dur;
      let delta = ns - pr.start;
      const minStart = Math.min(...drag.orig.map((o) => o.start));
      if (minStart + delta < 0) delta = -minStart;
      for (const o of drag.orig) o.it.start = Math.round(o.start + delta);
      // Spur wechseln (senkrecht ziehen)
      const rowEl = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tltrack');
      if (rowEl) {
        let dt = Number(rowEl.dataset.t) - pr.ti;
        const tis = drag.orig.map((o) => o.ti);
        if (Math.min(...tis) + dt < 0 || Math.max(...tis) + dt >= show.tracks.length) dt = drag.dt;
        drag.dt = dt;
      }
    }
    const rowH = tl.querySelector('.tltrack')?.offsetHeight || 56;
    for (const o of drag.orig) {
      const el = tl.querySelector(`.tlitem[data-k="${o.it._k}"]`); if (!el) continue;
      el.style.left = o.it.start * p + 'px'; el.style.width = Math.max(6, o.it.duration * p) + 'px';
      el.style.transform = drag.dt ? `translateY(${drag.dt * rowH}px)` : '';
    }
    box.querySelector('[data-time]').textContent = fmtTime(pr.it.start);
  });
  function endDrag(cancelled) {
    const dg = drag; drag = null;
    if (!dg) return;
    if (dg.kind === 'scrub') return;
    if (dg.kind === 'box') {
      tl.querySelector('[data-boxsel]').hidden = true;
      if (!dg.moved) { sel = dg.add ? dg.base : new Set(); selMk = null; selTrack = dg.ti; panel = null; setHeadFromX(dg.x); }
      render(); return;
    }
    if (cancelled || !dg.moved) {
      if (dg.kind === 'marker') dg.m.t = dg.t0; else for (const o of dg.orig || []) { o.it.start = o.start; o.it.duration = o.dur; }
      render(); return;
    }
    editSeq++;
    if (dg.kind === 'marker') { markers.sort((a, b) => a.t - b.t); hist.undo.push(dg.before); hist.redo = []; render(); persist(['markers']); return; }
    if (dg.dt) {
      // Einträge auf andere Spuren umsetzen
      for (const o of dg.orig) { const from = show.tracks[o.ti].items; from.splice(from.indexOf(o.it), 1); }
      for (const o of dg.orig) show.tracks[o.ti + dg.dt].items.push(o.it);
      selTrack = dg.prim.ti + dg.dt;
    }
    hist.undo.push(dg.before); hist.redo = [];
    render(); persist(['show']);
  }
  tl.addEventListener('pointerup', (e) => {
    if (armed?.tap && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) < 10) {
      // Touch: auf leere Spur getippt – Auswahl aufheben, Spur wählen, Abspielkopf setzen
      const a = armed; armed = null;
      if (a.ruler) { setHeadFromX(a.x); return; }
      sel.clear(); selMk = null; selTrack = a.ti; panel = null; setHeadFromX(a.x); render(); return;
    }
    if (armed && !armed.done && armed.k) {
      // Touch: kurz angetippt – nur diesen Eintrag wählen
      const k = armed.k; disarm(); sel = new Set([k]); selMk = null; panel = null; render(); return;
    }
    armed = null;
    endDrag(false);
  });
  tl.addEventListener('pointercancel', () => { disarm(); endDrag(true); });
  window.addEventListener('pointerup', () => { if (armed && !armed.tap && !armed.k) armed = null; });
  tl.addEventListener('touchmove', (e) => { if ((drag || pinch) && e.cancelable) e.preventDefault(); }, { passive: false });
  tl.addEventListener('dblclick', async (e) => {
    const mkEl = e.target.closest('.tlmk'); if (!mkEl) return;
    const m = markers.find((x) => x.id === mkEl.dataset.mk); if (!m) return;
    const id = m.id, n = (await uiPrompt(t('Name des Markers:'), m.name)); if (n === null) return;
    const mk = markers.find((x) => x.id === id); if (!mk) return;   /* während der Eingabe neu geladen: den aktuellen Marker ändern */
    change(() => { mk.name = n.trim().slice(0, 40); }, ['markers']);
  });

  // Zoom: Strg+Mausrad (auch Zwei-Finger-Zoom am Touchpad) und zwei Finger auf dem Bildschirm
  tl.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.002), e.clientX);
  }, { passive: false });
  let pinch = null;
  tl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    disarm(); if (drag) endDrag(true);
    const [a, b] = e.touches;
    pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zoom, cx: (a.clientX + b.clientX) / 2 };
  }, { passive: true });
  tl.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    const [a, b] = e.touches;
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinch.d > 10) setZoom(pinch.z * d / pinch.d, pinch.cx);
  }, { passive: false });
  tl.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });

  // Tastenkürzel (nur wenn die Show-Seite sichtbar ist und kein Eingabefeld den Fokus hat)
  document.addEventListener('keydown', (e) => {
    if (!show || !visible() || e.target.closest?.('input, select, textarea, [contenteditable]') || document.querySelector('dialog[open]')) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    let done = true;
    if (k === ' ' && !ctrl) playPause();
    else if (ctrl && k === 'z' && !e.shiftKey) undo(false);
    else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) undo(true);
    else if (ctrl && k === 'c') copySelected();
    else if (ctrl && k === 'x') { if (copySelected()) deleteSelected(); }
    else if (ctrl && k === 'v') paste(head);
    else if (ctrl && k === 'd') duplicate();
    else if (ctrl && k === 'a') { sel = new Set(allItems().map((x) => x.it._k)); selMk = null; render(); }
    else if ((k === 'delete' || k === 'backspace') && (sel.size || selMk)) {
      if (sel.size) deleteSelected(); else change(() => { markers = markers.filter((m) => m.id !== selMk); selMk = null; }, ['markers']);
    } else if ((k === 'arrowleft' || k === 'arrowright') && sel.size) nudge(k === 'arrowleft' ? -1 : 1, e.shiftKey);
    else if ((k === 'arrowleft' || k === 'arrowright') && !sel.size) setHead(head + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? barMs(grid) : beatMs(grid)));
    else if (k === 'm' && !ctrl) addMarker();
    else if (k === 'escape') { sel.clear(); selMk = null; render(); }
    else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }   // nicht zusätzlich die Tasten des Pults (Leertaste = alles aus, V = Sprechen …)
  });

  api.on('function.list', () => { if (visible() && !saveTimer && !saving) load(); });
  api.on('project.extra', (d) => {
    // ein anderes Gerät hat Marker/Raster/Spurfarben geändert (eigene Speicherung läuft: nicht dazwischenfunken)
    if (!show || !visible() || metaSaving || Object.keys(metaTimers).length || saveTimer || saving) return;
    if (d?.key && !['showMarkers', 'showGrid', 'showTracks'].includes(d.key)) return;
    const seq0 = editSeq;
    loadMeta(show.id).then((m) => {
      if (metaSaving || Object.keys(metaTimers).length || editSeq !== seq0) return;
      markers = m.markers; grid = m.grid;
      m.tracks.forEach((x, i) => { const trk = show.tracks[i]; if (trk && x) { trk.color = x.color || ''; trk.solo = !!x.solo; } });
      render();
    });
  });
  return {
    show: () => load(),
    /** aus „Alle Funktionen“: diese Show öffnen */
    select(id) { selTrack = 0; sel.clear(); selMk = null; hist = { undo: [], redo: [] }; show = { id, tracks: [] }; },
    /** für Tests */
    _dbg: () => ({ show, markers, grid, sel: [...sel], selMk, head, st, zoom, hist: hist.undo.length }),
  };
}
