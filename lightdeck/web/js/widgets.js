// LightDeck Console – weitere Elemente für Layouts (wie in der Virtuellen Konsole von QLC+):
//   Solo-Gruppe (nur eine Funktion gleichzeitig), XY-Feld (Pan/Tilt), RGB-Muster (Animation), Ablauf (Cue-Liste), Uhr,
//   Tempo (Tippen/BPM wie „Geschwindigkeit“), Blackout-/Alles-aus-Knopf, Master und Submaster (Regler), Licht nach Musik.
// Tasten: je Layout eine Zuordnung Taste → Element (layout.keys), wie „Taste“ an den Elementen der Virtuellen Konsole.
// Neue Datei für LightDeck Console (Apache-2.0). Alles geht über die API v2 an QLC+ (Konzept 4.1).
// Die Layouts selbst normalisiert sim/layouts.js (DMX Simulator, unverändert) – es kennt diese Arten nicht. Deshalb werden sie
// hier vorher herausgenommen, geprüft und an derselben Stelle wieder eingesetzt (normLayouts).
import { songOfChaser } from './songindex.js';
import { stepTitle, stepText, joinNote } from './core/notecore.js';
/** Schritt-Name im Ablauf-Element: Lied-Abläufe mit 🎵 und Titel */
const songName = (x) => { const sg = songOfChaser(x?.function); return sg ? '🎵 ' + sg.title : x?.name; };
import { colorPalettes } from './palettes.js';
import { trackCue, cueRemaining, fmtRemaining } from './cuetimer.js';
import { rememberColor } from './colorpop.js';
import { folderOf } from './listsort.js';
import { fnOptions } from './fnselect.js';
import { t, locale } from './i18n.js';
import { colorValues } from '../sim/functions.js';   /* Gruppe: Farbe (wie der Schnellzugriff) */
import { levelKey } from './lampsources.js';
// Symbole als SVG: ⏸/⏭ fehlen in den Schriften vieler Geräte (z. B. Raspberry Pi) und blieben dort leer
const ICON_PAUSE = '<svg class="ic" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z"/></svg>';
const ICON_SKIP = '<svg class="ic" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M1 2l6 6-6 6zM7 2l6 6-6 6zM13 2h2v12h-2z"/></svg>';

export const WIDGET_TYPES = {
  solo: { label: t('Solo-Gruppe'), hint: t('mehrere Szenen – immer nur eine an (wie ein Solo-Rahmen)'), size: 'w' },
  xy: { label: t('XY-Feld'), hint: t('Moving Heads mit dem Finger ausrichten (Pan/Tilt)'), size: 'b' },
  matrix: { label: t('RGB-Muster'), hint: t('Muster, Farbe und Helligkeit live (Animation)'), size: 'b' },
  cue: { label: t('Ablauf'), hint: t('Cue-Liste mit Weiter/Zurück im Pult'), size: 'b' },
  clock: { label: t('Uhr'), hint: t('Uhrzeit, Stoppuhr oder Countdown'), size: 'w' },
  tempo: { label: t('Tempo'), hint: t('im Takt tippen – Abläufe, Lauflichter und Muster laufen mit (BPM)'), size: 'w' },
  action: { label: t('Blackout / Alles aus'), hint: t('Knopf für Blackout oder „alles aus“ (wie in der Virtuellen Konsole)'), size: 's' },
  master: { label: t('Master-Regler'), hint: t('Grand Master als Regler im Layout'), size: 't' },
  submaster: { label: t('Submaster'), hint: t('Regler, der alles auf dieser Seite gemeinsam dimmt'), size: 't' },
  audio: { label: t('Licht nach Musik'), hint: t('an/aus und Pegelanzeige (Regeln unter Einrichten › Audio & Video)'), size: 'w' },
  song: { label: t('Lied'), hint: t('aktuelles Lied mit Teilen (Strophe, Refrain …) und Weiter – z. B. für Kiosk/Pi'), size: 'b' },
  show: { label: t('Show'), hint: t('Show abspielen: Play/Pause, Zeit, als Nächstes, Marker zum Springen – z. B. für Kiosk/Pi'), size: 'b' },
  gcolor: { label: t('Gruppe: Farbe und an/aus'), hint: t('Farbe einer Gruppe wählen und sie an- oder ausschalten – die Helligkeit regelt ein Gruppen-Fader daneben'), size: 'w' },
  stage: { label: t('Raumbild'), hint: t('die Bühne (3D-Ansicht) als Element – Breite und Höhe wie bei jeder Kachel; oben verschwindet sie dann'), size: 'b' },
};
/** Elemente, die eine Taste bekommen können (Knöpfe) */
export const KEYABLE = ['fn', 'action', 'tempo', 'cue', 'solo', 'song', 'show'];
/** Tasten, die LightDeck selbst belegt (Leertaste = alles aus, B, S, V, /, Ziffern 0–9) */
export const RESERVED_KEYS = [' ', 'b', 's', 'v', '/', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const audioIn = { none: false, capturing: null };   // Licht nach Musik: none = Gerät hat sicher keinen Toneingang (nur ab Techniker bekannt)
const TEMPO_TYPES = ['chaser', 'sequence', 'matrix', 'efx'];
const SIZE_OK = ['s', 'w', 't', 'b'];
const COLORS = ['#ff0000', '#ff7a00', '#ffd400', '#00d000', '#00e5ff', '#0040ff', '#8a2be2', '#ff00c8', '#ffc985', '#ffffff'];
let seq = 0;
const uid = () => 'wd' + Date.now().toString(36) + (seq++).toString(36);

export const isWidget = (it) => !!it && Object.prototype.hasOwnProperty.call(WIDGET_TYPES, it.type);

/** ein Element prüfen und bereinigen (null = verwerfen) */
export function normalizeWidget(it) {
  if (!isWidget(it)) return null;
  const ids = (a) => (Array.isArray(a) ? a.map(String).slice(0, 64) : []);
  const base = { id: String(it.id || uid()), type: it.type, label: String(it.label || '').slice(0, 40), size: SIZE_OK.includes(it.size) ? it.size : WIDGET_TYPES[it.type].size };
  if (it.type === 'solo') {
    const fade = it.fade === '' || it.fade === null || it.fade === undefined ? NaN : Number(it.fade);
    return { ...base, fns: ids(it.fns), ...(Number.isFinite(fade) ? { fade: Math.max(0, Math.min(60, Math.round(fade * 10) / 10)) } : {}) };
  }
  if (it.type === 'xy') return { ...base, fixtures: ids(it.fixtures), groups: ids(it.groups),
    presets: (Array.isArray(it.presets) ? it.presets : []).slice(0, 12).map((p, i) => ({ name: String(p?.name || 'P' + (i + 1)).slice(0, 12),
      x: Math.max(0, Math.min(1, Number(p?.x) || 0)), y: Math.max(0, Math.min(1, Number(p?.y) || 0)) })) };
  if (it.type === 'action') return { ...base, mode: it.mode === 'stopall' ? 'stopall' : 'blackout' };
  if (it.type === 'stage') return { ...base, ...(it.view === 'plan' ? { view: 'plan' } : {}) };   // view: Grundriss statt 3D
  if (it.type === 'master' || it.type === 'audio') return base;
  if (it.type === 'song') return { ...base, ...(it.notes ? { notes: true } : {}) };   // notes: Notizen und Besetzung des Lieds im Element zeigen
  if (it.type === 'submaster') return { ...base, value: Math.max(0, Math.min(100, Number.isFinite(Number(it.value)) ? Number(it.value) : 100)) };
  if (it.type === 'matrix') return { ...base, fn: String(it.fn || '') };
  if (it.type === 'gcolor') return { ...base, group: String(it.group || '') };   // LightDeck Console: Gruppe (Farbe wie der Schnellzugriff, Schlüssel quick-<Gruppe>)
  if (it.type === 'show') return { ...base, fn: String(it.fn || ''), ...(it.notes ? { notes: true } : {}) };   // notes: Notizen der Show und der laufenden Funktionen
  if (it.type === 'cue') return { ...base, fn: String(it.fn || ''), ...(it.steps ? { steps: true } : {}), ...(it.pick ? { pick: true } : {}) };   // pick: Ablauf per Auswahl wechselbar   // steps: Schrittliste im Element
  if (it.type === 'tempo') return { ...base, fns: ids(it.fns), bpm: Math.round(Math.max(1, Math.min(1200, Number(it.bpm) || 120)) * 10) / 10 };
  if (it.type === 'clock') return { ...base, mode: ['time', 'stopwatch', 'countdown'].includes(it.mode) ? it.mode : 'time', minutes: Math.max(1, Math.min(600, Number(it.minutes) || 5)) };
  return null;
}

/** Spalten des feinen Rasters bei frei angeordneten Seiten */
export const FREE_COLS = 24;
/** Layouts normalisieren: eigene Elemente behalten, den Rest wie bisher über sim/layouts.js */
export function normLayouts(list, simNormalize) {
  const kept = new Map();   // Platzhalter-ID → Element
  const copy = (Array.isArray(list) ? list : []).map((l) => ({
    ...l,
    pages: (Array.isArray(l?.pages) ? l.pages : []).map((p) => ({
      ...p,
      items: (Array.isArray(p?.items) ? p.items : []).map((it) => {
        const w = normalizeWidget(it);
        if (!w) return it;
        const ph = 'wdph' + kept.size;
        kept.set(ph, w);
        return { id: ph, type: 'label', text: ph };
      }),
    })),
  }));
  const out = simNormalize(copy);
  for (const l of out) for (const p of l.pages) p.items = p.items.map((it) => (it.type === 'label' && kept.has(it.text) ? kept.get(it.text) : it));
  // Tasten je Layout (die Normalisierung aus dem Simulator kennt sie nicht): nur einzelne Zeichen, nur vorhandene Elemente
  for (const l of out) {
    const src = (Array.isArray(list) ? list : []).find((x) => x?.id === l.id)?.keys;
    const items = new Set(l.pages.flatMap((p) => p.items.map((it) => it.id)));
    const keys = {};
    for (const [id, k] of Object.entries(src && typeof src === 'object' ? src : {})) {
      const key = String(k || '').toLowerCase();
      if (items.has(id) && key.length === 1 && !RESERVED_KEYS.includes(key)) keys[id] = key;
    }
    if (Object.keys(keys).length) l.keys = keys;
    // Seiten-Einstellungen: nur eine Szene an (Solo) und Überblendzeit (ms) – je Seiten-ID
    const po = (Array.isArray(list) ? list : []).find((x) => x?.id === l.id)?.pageOpts;
    const pages = new Set(l.pages.map((p) => p.id));
    const opts = {};
    for (const [id, o] of Object.entries(po && typeof po === 'object' ? po : {})) {
      if (!pages.has(id) || !o || typeof o !== 'object') continue;
      const e = {};
      if (o.solo === true) e.solo = true;
      if (o.free === true) e.free = true;   // Seite frei angeordnet (Positionen in l.place)
      if (Number.isFinite(Number(o.fade)) && o.fade !== null && o.fade !== '') e.fade = Math.max(0, Math.min(600000, Number(o.fade)));
      if (Object.keys(e).length) opts[id] = e;
    }
    if (Object.keys(opts).length) l.pageOpts = opts;
    // freie Größen (im Bearbeiten-Modus am Griff gezogen): Spalten × Rasterzeilen je Element
    // Spalten in halben Schritten (feineres Raster, LightDeck ab 12/2026): ältere Layouts (ohne „half“) verdoppeln
    const srcL = (Array.isArray(list) ? list : []).find((x) => x?.id === l.id);
    const sp = srcL?.spans, k = srcL?.half ? 1 : 2;
    const spans = {};
    for (const [id, v] of Object.entries(sp && typeof sp === 'object' ? sp : {})) {
      if (!items.has(id) || !Array.isArray(v)) continue;
      const c = Math.round(Number(v[0])) * k, r = Math.round(Number(v[1]));
      if (c >= 1 && c <= 16 && r >= 1 && r <= 30) spans[id] = [c, r];
    }
    if (Object.keys(spans).length) l.spans = spans;
    l.half = true;
    // freie Anordnung: Position und Größe je Element im feinen Raster [Spalte, Zeile, Breite, Höhe] (FREE_COLS Spalten)
    const pl = (Array.isArray(list) ? list : []).find((x) => x?.id === l.id)?.place;
    const place = {};
    for (const [id, v] of Object.entries(pl && typeof pl === 'object' ? pl : {})) {
      if (!items.has(id) || !Array.isArray(v) || v.length !== 4) continue;
      const [c, r, w, h] = v.map((x) => Math.round(Number(x)));
      if (c >= 1 && w >= 1 && c + w - 1 <= FREE_COLS && r >= 1 && r <= 2000 && h >= 1 && h <= 200) place[id] = [c, r, w, h];
    }
    if (Object.keys(place).length) l.place = place;
    // freie Anordnung auf kleineren Bildschirmen: Breite beim Bearbeiten (px) und was dann passiert
    const dw = Math.round(Number(srcL?.designW));
    if (dw >= 320 && dw <= 8000) l.designW = dw;
    if (['scale', 'wrap', 'scroll'].includes(srcL?.small)) l.small = srcL.small;
    // neue Szenen automatisch auf diese Seite (Seiten-ID; der Server legt sie hinein)
    if (typeof srcL?.autoScenes === 'string' && pages.has(srcL.autoScenes)) l.autoScenes = srcL.autoScenes;
    if (srcL?.autoCopy === true) l.autoCopy = true;   // Kopie des Layouts „Automatisch“ (beim nächsten Kopieren: überschreiben oder beide)
  }
  return out;
}

/**
 * @param {{api, st, $, esc, banner, canOperate, askLogin, fnById, saveLayouts, buildPads, curPage, moveItem, wake}} ctx
 */
export function mountWidgets(ctx) {
  const { api, st, $, esc, banner } = ctx;
  const matrixCache = new Map();    // QLC-ID → matrix.get
  const cueCache = new Map();       // QLC-ID → cue.get
  // Live-Werte (Tempo-BPM, Submaster) liegen nicht im Layout, sondern in project.extra „layoutLive“ (ab Bediener, ohne
  // das Layout zu speichern – sonst überschrieben sich Geräte gegenseitig). Der Wert im Layout ist der Ausgangswert.
  const liveHold = new Map();      // Element → { v, until } (eigene Änderung gilt, bis sie gespeichert ist)
  const liveOf = (it, fallback) => { const h = liveHold.get(it.id); if (h && performance.now() < h.until) return h.v; const v = st.layoutLive?.[it.id]; return Number.isFinite(v) ? v : fallback; };
  const bpmOf = (it) => liveOf(it, it.bpm);
  // Faktor des Tempos (wie die Multiplikatoren am Speed Dial von QLC+): wirksames Tempo = getipptes Tempo × Faktor
  const FACTORS = [[0.25, '¼'], [0.5, '½'], [1, '1×'], [2, '×2'], [4, '×4']];
  const factorOf = (it) => liveOf({ id: it.id + ':f' }, 1);
  const effBpm = (it) => Math.round(bpmOf(it) * factorOf(it) * 10) / 10;
  const effText = (it) => (factorOf(it) === 1 ? '' : t('{factor} → {bpm} BPM', { factor: FACTORS.find(([f]) => f === factorOf(it))?.[1] || '×' + factorOf(it), bpm: effBpm(it) }));
  const subOf = (it) => liveOf(it, it.value);
  const liveSend = new Map();
  /** Live-Werte (Tempo, Submaster) neu anzeigen – ohne das Layout neu zu zeichnen */
  function refreshLive() {
    for (const it of ctx.curPage?.()?.items || []) {
      const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"]`); if (!el) continue;
      if (it.type === 'tempo') {
        const b = el.querySelector('[data-bpm]'); if (b) b.textContent = bpmOf(it);
        const e = el.querySelector('[data-eff]'); if (e) e.textContent = effText(it);
        el.querySelectorAll('[data-tf]').forEach((x) => x.classList.toggle('on', Number(x.dataset.tf) === factorOf(it)));
      }
      if (it.type === 'submaster') { const r = el.querySelector('[data-wslider]'); if (r && document.activeElement !== r) { r.value = subOf(it); el.querySelector('.wval').textContent = subOf(it) + ' %'; } }
    }
  }
  function setLive(it, v) {
    liveHold.set(it.id, { v, until: performance.now() + 3000 });
    (st.layoutLive ||= {})[it.id] = v;
    clearTimeout(liveSend.get(it.id));
    liveSend.set(it.id, setTimeout(() => api.call('project.live.set', { item: it.id, value: v }).catch((e) => banner(e.message, 'bad')), 250));
  }
  let algorithms = null;
  // eigene Farbpaletten (Einrichten › Paletten) zusätzlich zu den festen Farben im RGB-Muster-Element
  let colorPals = [];
  const loadPals = async () => {
    colorPals = await colorPalettes(api);
    if (curItems().some((x) => x.type === 'matrix' || x.type === 'gcolor')) ctx.buildPads?.();
  };
  const curItems = () => ctx.curPage?.()?.items || [];
  api.on('palette.list', loadPals);
  api.on('open', loadPals);
  const clocks = new Map();         // Element-ID → { start, acc, running }
  const xyPos = new Map();          // Element-ID → { x, y }
  let xyDrag = null, xySend = { last: 0, timer: null };
  let edit = null;
  const taps = new Map();           // Element-ID → Zeitpunkte der letzten Taps

  const fn = (id) => ctx.fnById(id);
  // Ablauf-Element mit Auswahl („pick“): jedes Gerät merkt sich seinen Ablauf (das Layout bleibt unverändert)
  const PICK_PREF = 'ldc.cuepick.';
  const pickedFn = (it) => { const id = localStorage.getItem(PICK_PREF + it.id); return id && fn(id) ? id : it.fn; };
  const fnOf = (it) => fn(it.type === 'cue' && it.pick ? pickedFn(it) : it.fn);
  const title = (it, f) => esc(it.label || f?.name || WIDGET_TYPES[it.type].label);
  const fmt = (ms) => { const sec = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0'); };

  // ------------------------------------------------------------ Darstellung
  function html(it) {
    const head = (kind, name, extra = '') => `<span class="top"><span class="kind">${kind}</span>${extra}</span><b>${name}</b>`;
    if (it.type === 'solo') {
      // jede Szene als eigene Kachel in ihrer Farbe (wie die normalen Knöpfe), die aktive leuchtet
      const btns = it.fns.map((id) => {
        const f = fn(id); if (!f) return '';
        const c = ctx.padColors?.(f);
        return `<button class="wbtn stile" data-solo="${esc(id)}" ${c ? `style="--padbg:${c.bg};--glow:${c.glow};--edge:${c.edge}"` : ''}><span>${esc(f.name)}</span><i class="sdot"></i></button>`;
      }).join('');
      // Handy: Szenen zweispaltig untereinander – Höhe nach Anzahl (--srows, siehe ldc.css)
      return `<div class="pad widget solo ${it.size}" data-item="${it.id}" style="--srows:${Math.min(13, 3 + 2 * Math.ceil(Math.max(1, it.fns.length) / 2))}">${head(t('Solo-Gruppe'), esc(it.label || t('nur eine gleichzeitig')), Number.isFinite(it.fade) ? `<span class="wfade" title="${t('Übergang beim Umschalten')}">⇄ ${it.fade ? String(it.fade).replace('.', ',') + ' s' : t('hart')}</span>` : '')}
        <div class="wbtns">${btns || `<span class="muted small">${t('Keine Szenen gewählt (✎ Bearbeiten)')}</span>`}</div></div>`;
    }
    if (it.type === 'xy') {
      const p = xyPos.get(it.id) || { x: 0.5, y: 0.5 };
      return `<div class="pad widget xy ${it.size}" data-item="${it.id}">${head(t('XY-Feld'), title(it), `<button class="wmini" data-xyrel title="${t('Freigeben')}">${t('frei')}</button>`)}
        <div class="xyarea"><span class="xycross"></span><span class="xydot" style="left:${p.x * 100}%;top:${p.y * 100}%"></span></div>
        <div class="wpresets">${it.presets.map((q, i) => `<button class="wmini" data-xypre="${i}" title="${t('Position {name}', { name: esc(q.name) })}">${esc(q.name)}</button>`).join('')}<button class="wmini" data-xysave title="${t('aktuelle Position merken')}">＋</button></div></div>`;
    }
    if (it.type === 'matrix') {
      const f = fnOf(it);
      return `<div class="pad widget wmatrix ${it.size}" data-item="${it.id}" data-qid="${f?.qlcFid ?? ''}">${head(t('RGB-Muster'), title(it, f), '<span class="state"></span>')}
        <div class="mxbar" aria-hidden="true"></div>
        <div class="wrow"><button class="wbtn mxplay" data-mxplay>${t('▶ Start')}</button><select data-mxalgo aria-label="${t('Muster')}"></select></div>
        <div class="mxslots"></div>
        <div class="wcolors"></div>
        <label class="wlevel">${t('Hell')} <input type="range" min="0" max="100" data-mxlevel></label></div>`;
    }
    if (it.type === 'cue') {
      const f = fnOf(it);
      const name = it.pick ? `<select class="wcuepick" data-cuepick aria-label="${t('Ablauf wählen')}">${fnOptions(st.show.functions, { types: ['chaser', 'sequence'], selected: f?.id, folder: (x) => folderOf(x, st.fnList) })}</select>` : title(it, f);
      return `<div class="pad widget wcue ${it.size}${it.pick ? ' wcuehaspick' : ''}" data-item="${it.id}" data-qid="${f?.qlcFid ?? ''}">${head(t('Ablauf'), name, it.steps ? `<button class="wmini" data-cueedit title="${t('Schritte bearbeiten (umordnen, Notiz, entfernen)')}">✎</button>` : '')}
        <div class="wcuenow">–</div><div class="wcuenext muted small"></div>
        <div class="wcuepaused" hidden><svg class="ic" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z"/></svg> ${t('Angehalten')}</div>
        <div class="wcuetimer" hidden><span class="bar"><i></i></span><span class="t"></span></div>
        ${it.steps ? `<ol class="wcuesteps" data-cuesteps aria-label="${t('Schritte – antippen springt dorthin')}"></ol>` : ''}
        <div class="wrow"><button class="wbtn" data-cue="back" aria-label="${t('Zurück')}" title="${t('Zurück')}">◀</button><button class="wbtn go" data-cue="go" aria-label="${t('Weiter')}"><span class="wlbl">${t('Weiter')} </span>▶</button><button class="wbtn wpause" data-cue="pause" aria-label="${t('Pause')}" title="${t('Anhalten / fortsetzen')}">${ICON_PAUSE}</button><button class="wbtn" data-cue="stop" aria-label="${t('Stopp')}" title="${t('Stopp')}">■</button></div></div>`;
    }
    if (it.type === 'tempo') {
      const names = it.fns.map((id) => fn(id)?.name).filter(Boolean);
      return `<div class="pad widget wtempo ${it.size}" data-item="${it.id}">${head(t('Tempo'), esc(it.label || (names.length ? names.join(', ') : t('nichts verknüpft (✎)'))))}
        <div class="wbpm"><span data-bpm>${bpmOf(it)}</span> <small>BPM</small> <small class="weff" data-eff>${effText(it)}</small></div>
        <div class="wrow"><button class="wbtn" data-tempo="-" title="${t('langsamer')}">−</button>
          <button class="wbtn go wtap" data-tempo="tap" aria-label="${t('Im Takt tippen')}">${t('Tippen')}</button>
          <button class="wbtn" data-tempo="+" title="${t('schneller')}">+</button></div>
        <div class="wrow wfactors" role="group" aria-label="${t('Faktor')}">${FACTORS.map(([f, l]) => `<button class="wbtn ${f === factorOf(it) ? 'on' : ''}" data-tf="${f}" title="${f < 1 ? t('langsamer als getippt') : f > 1 ? t('schneller als getippt') : t('wie getippt')}">${l}</button>`).join('')}</div></div>`;
    }
    if (it.type === 'action') {
      const bo = it.mode === 'blackout';
      return `<div class="pad widget waction ${bo ? 'blackout' : 'stopall'} ${it.size}" data-item="${it.id}">${head(bo ? t('Blackout') : t('Alles aus'), esc(it.label || (bo ? t('Blackout') : t('Alles aus'))))}
        <span class="state"></span></div>`;
    }
    if (it.type === 'master' || it.type === 'submaster') {
      const m = it.type === 'master';
      return `<div class="pad widget wslider ${it.size}" data-item="${it.id}">${head(m ? t('Master') : t('Submaster'), esc(it.label || (m ? t('Master') : t('diese Seite'))))}
        <input type="range" class="wvslider" min="0" max="100" value="${m ? Math.round((st.gm ?? 255) / 2.55) : subOf(it)}" data-wslider aria-label="${m ? t('Master') : t('Submaster')}">
        <span class="wval">${m ? Math.round((st.gm ?? 255) / 2.55) : subOf(it)} %</span></div>`;
    }
    if (it.type === 'song') return `<div class="pad widget wsong ${it.size}" data-item="${it.id}">${ctx.songView ? ctx.songView.host(true, !!it.notes) : ''}</div>`;   /* Lied-Ansicht (songview.js) */
    if (it.type === 'show') { const f = fnOf(it); return `<div class="pad widget wshow ${it.size}" data-item="${it.id}">${ctx.showView && f ? ctx.showView.host('compact', f.qlcFid, !!it.notes) : `<span class="muted small">${t('Keine Show gewählt (✎ Bearbeiten).')}</span>`}</div>`; }   /* Show-Ansicht (showview.js) */
    if (it.type === 'gcolor') {
      const g = grpOf(it), cur = gColor.get(it.group) || '';
      const sw = (c, extra = '', lbl = '') => `<button type="button" class="wsw ${extra} ${norm(c) === norm(cur) ? 'sel' : ''}" data-gcolor="${c}" style="--c:${c}" title="${esc(lbl || c)}" aria-label="${esc(lbl || c)}"></button>`;
      return `<div class="pad widget wgcolor ${it.size}${g ? '' : ' missing'}" data-item="${it.id}"><span class="top"><b>${esc(it.label || g?.name || t('(fehlt)'))}</b><button type="button" class="wbtn wgon" data-gon aria-pressed="false">${t('an/aus')}</button></span>
        <div class="wcolors">${COLORS.map((c) => sw(c)).join('')}${colorPals.map((p) => sw(p.color, 'pal', t('Palette „{name}“', { name: p.name }))).join('')}<label class="wsw custom" title="${t('Eigene Farbe wählen')}">+<input type="color" data-pop data-gcustom value="${cur || '#ff0000'}"></label></div></div>`;
    }
    if (it.type === 'stage') return `<div class="pad widget wstage ${it.size}" data-item="${it.id}"><div class="wstagehost" data-stagehost></div></div>`;
    if (it.type === 'audio') {
      return `<div class="pad widget waudio ${it.size}" data-item="${it.id}">${head(t('Licht nach Musik'), esc(it.label || ''))}
        <div class="wmeters">${Array.from({ length: 5 }, (_, i) => `<i data-wm="${i}"></i>`).join('')}</div>
        <button class="wbtn" data-audio>${t('an/aus')}</button><small class="wahint" data-ahint hidden></small></div>`;
    }
    if (it.type === 'clock') {
      const name = { time: t('Uhr'), stopwatch: t('Stoppuhr'), countdown: t('Countdown') }[it.mode];
      const ctl = it.mode === 'time' ? '' : `<div class="wrow"><button class="wbtn" data-clk="toggle" aria-label="${t('Start/Pause')}" title="${t('Start/Pause')}">▶</button><button class="wbtn" data-clk="reset" aria-label="${t('Zurücksetzen')}" title="${t('Zurücksetzen')}">↺</button></div>`;
      return `<div class="pad widget wclock ${it.size}" data-item="${it.id}">${head(name, esc(it.label || ''))}<div class="wtime">–</div>${ctl}</div>`;
    }
    return '';
  }

  // ------------------------------------------------------------ Zustand anzeigen (nach Ereignissen und jede Sekunde)
  async function loadMatrix(qid, force = false) {
    if (!force && matrixCache.has(qid)) return matrixCache.get(qid);
    const m = await api.call('matrix.get', { id: qid }).catch(() => null);
    if (m) matrixCache.set(qid, m);
    return m;
  }
  async function loadCue(qid) {
    const c = await api.call('cue.get', { id: qid }).catch(() => null);
    if (c) cueCache.set(qid, c);
    return c;
  }
  function update() {
    const items = (ctx.curPage()?.items || []).filter(isWidget);
    for (const it of items) {
      const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"]`); if (!el) continue;
      if (it.type === 'solo') for (const b of el.querySelectorAll('[data-solo]')) { const f = fn(b.dataset.solo); b.classList.toggle('on', !!(f && st.running[f.qlcFid])); }
      if (it.type === 'matrix') {
        const f = fnOf(it); if (!f) continue;
        const on = !!st.running[f.qlcFid];
        el.classList.toggle('on', on); el.querySelector('[data-mxplay]').textContent = on ? t('■ Stopp') : t('▶ Start');
        const m = matrixCache.get(f.qlcFid);
        if (!m) { loadMatrix(f.qlcFid).then((x) => { if (x) update(); }); } else renderMxColors(it, el, m, on);
        const lv = el.querySelector('[data-mxlevel]'); if (document.activeElement !== lv) lv.value = Math.round((st.intensity[f.qlcFid] ?? 1) * 100);
        const sel = el.querySelector('[data-mxalgo]');
        if (!sel.options.length) fillAlgos(sel, f.qlcFid);
      }
      if (it.type === 'cue') {
        const f = fnOf(it); if (!f) continue;
        const c = cueCache.get(f.qlcFid);
        if (!c) { loadCue(f.qlcFid).then(() => update()); continue; }
        const cur = c.running && c.step >= 0 ? c.steps?.[c.step] : null;
        const nxt = c.steps?.[c.running ? (c.step + 1) % Math.max(1, c.count) : 0];
        el.querySelector('.wcuenow').textContent = cur ? `${c.step + 1}. ${songName(cur)}${stepTitle(cur.note) ? ' – ' + stepTitle(cur.note) : ''}` : t('noch nicht gestartet');
        el.querySelector('.wcuenext').textContent = nxt ? t('als Nächstes: {name}', { name: songName(nxt) }) : '';
        { const g = el.querySelector('[data-cue="go"]'), lbl = c.running ? t('Weiter') : t('Start'); if (g.dataset.t !== lbl) { g.dataset.t = lbl; g.innerHTML = `<span class="wlbl">${lbl} </span>▶`; g.setAttribute('aria-label', lbl); } }
        el.classList.toggle('on', !!c.running);
        trackCue({ ...c, id: f.qlcFid }); tickCue(el, { ...c, id: f.qlcFid });
        // Schrittliste: nur bei Änderung neu zeichnen (sonst springt die Liste beim Durchscrollen), aktuellen Schritt sichtbar halten
        const list = el.querySelector('[data-cuesteps]');
        if (list) {
          const curIdx = c.running ? c.step : -1, nextIdx = c.running ? c.step + 1 : 0;
          const editing = cueEditing.has(it.id) && c.type !== 'Sequence';
          el.classList.toggle('cueediting', editing);
          const sig = JSON.stringify([(c.steps || []).map((x) => [songName(x), x.note]), curIdx, editing]);
          if (list.dataset.sig !== sig && !(editing && list.contains(document.activeElement))) {
            list.dataset.sig = sig;
            const n = (c.steps || []).length;
            list.innerHTML = (c.steps || []).map((x, i) => editing
              ? `<li class="ed ${i === curIdx ? 'cur' : ''}"><span class="n">${i + 1}</span><span><b>${esc(x.name || t('(leer)'))}</b><input data-cuenote="${i}" value="${esc(stepTitle(x.note))}" placeholder="${t('Titel')}" maxlength="200" aria-label="${t('Titel Schritt {n}', { n: i + 1 })}"></span>
                <span class="cueedbtns"><button class="wbtn" data-cuemv="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="${t('Schritt {n} nach oben', { n: i + 1 })}">▲</button><button class="wbtn" data-cuemv="${i}:1" ${i === n - 1 ? 'disabled' : ''} aria-label="${t('Schritt {n} nach unten', { n: i + 1 })}">▼</button><button class="wbtn" data-cuerm="${i}" aria-label="${t('Schritt {n} entfernen', { n: i + 1 })}">✕</button></span></li>`
              : `<li data-cuestep="${i}" class="${i === curIdx ? 'cur' : ''} ${i === nextIdx ? 'next' : ''}"><span class="n">${i + 1}</span><span><b>${esc(songName(x) || t('(leer)'))}</b>${stepTitle(x.note) ? `<small>${esc(stepTitle(x.note))}</small>` : ''}${stepText(x.note) ? ' <small class="ntmark" title="' + esc(stepText(x.note)) + '">📝</small>' : ''}</span>${i === nextIdx && c.running && i < n - 1 ? `<button class="wbtn wskip" data-cueskip title="${t('Diesen Schritt überspringen')}">` + ICON_SKIP + '</button>' : ''}</li>`).join('');
            const li = list.querySelector('li.cur') || list.querySelector('li.next');
            if (li && (li.offsetTop < list.scrollTop || li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = Math.max(0, li.offsetTop - list.clientHeight / 3);
            // nächster Schritt (mit „Überspringen“) ganz sichtbar – auf kleinen Bildschirmen (Pi) wichtiger als Platz über dem aktuellen
            const nx = list.querySelector('li.next');
            if (nx && nx.offsetTop + nx.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = nx.offsetTop + nx.offsetHeight - list.clientHeight + 2;   /* +2: Rand/Rundung */
          }
        }
      }
      if (it.type === 'song') { const h = el.querySelector('[data-songview]'); if (h) ctx.songView?.render(h); }
      if (it.type === 'show') { const h = el.querySelector('[data-showview]'); if (h) ctx.showView?.render(h); }
      if (it.type === 'clock') tickClock(it, el);
      if (it.type === 'action') el.classList.toggle('on', it.mode === 'blackout' && !!st.blackout);
      if (it.type === 'gcolor') { const on = gOn(it); el.classList.toggle('on', on); const b = el.querySelector('[data-gon]'); if (b) { b.textContent = on ? t('■ aus') : t('▶ an'); b.setAttribute('aria-pressed', String(on)); } }
      if (it.type === 'master') {
        const r = el.querySelector('[data-wslider]'); const v = Math.round((st.gm ?? 255) / 2.55);
        if (document.activeElement !== r) { r.value = v; el.querySelector('.wval').textContent = v + ' %'; }
      }
      if (it.type === 'audio') {
        el.classList.toggle('on', !!audioCfg?.enabled);
        // ohne Toneingang: Hinweis; ausgeschaltet und sicher kein Eingang da → Knopf gesperrt (einschalten brächte nichts)
        const hint = !audioCfg?.bars?.length ? t('noch keine Regeln') : audioIn.none ? t('kein Toneingang am Gerät') : audioCfg.enabled && audioIn.capturing === false ? t('kein Toneingang gefunden') : '';
        const h = el.querySelector('[data-ahint]'); if (h) { h.textContent = hint; h.hidden = !hint; }
        const b = el.querySelector('[data-audio]'); if (b) { b.disabled = !audioCfg?.enabled && (audioIn.none || !audioCfg?.bars?.length); b.title = hint ? t('{hint} – Einrichten › DMX & Eingänge › 🔊 Ton bzw. Audio & Video', { hint }) : ''; }
      }
    }
  }
  // ---- Gruppe: Farbe und an/aus (Element „gcolor“). Farbe = Übersteuerung „quick-<Gruppe>“ wie im Schnellzugriff (dieselbe
  // Steuerung, kein zweiter Regler); Helligkeit = Gruppen-Fader (engine.level.set mit levelKey). Lampen mit Dimmer bekommen nur die
  // Farbkanäle (der Fader regelt den Dimmer), Lampen ohne Dimmer die Farbe in der Helligkeit des Faders (beim Schieben nachgeführt).
  const gColor = new Map();   // Gruppen-ID → zuletzt gewählte Farbe (dieses Gerät)
  const grpOf = (it) => (st.show.groups || []).find((g) => g.id === it.group) || null;
  const gKey = (gid) => levelKey({ groups: [gid], fixtures: [] });
  const gOn = (it) => !!(st.overrides?.has('quick-' + it.group) || st.levels?.[gKey(it.group)] > 0);
  function gValues(gid, hex) {
    const g = (st.show.groups || []).find((x) => x.id === gid); if (!g) return [];
    const lvl = st.levels?.[gKey(gid)] ?? 0, out = [];
    for (const f of st.show.fixtures.filter((x) => g.fixtures.includes(x.id) && Number.isInteger(x.qlcId))) {
      const dim = f.channels.some((c) => c.role === 'dimmer');
      colorValues(f, hex, dim ? 255 : lvl).forEach((v, ch) => { if (v !== null && v !== undefined && !(dim && f.channels[ch].role === 'dimmer')) out.push({ fixture: f.qlcId, channel: ch, value: v }); });
    }
    return out;
  }
  async function groupColor(it, hex) {
    gColor.set(it.group, hex);
    if (!(st.levels?.[gKey(it.group)] > 0)) ctx.setGroupLevel?.(it.group, 255);   // Farbe gewählt: Gruppe geht an
    const values = gValues(it.group, hex);
    if (!values.length) { banner(t('Diese Lampen haben keine Farb- oder Dimmerkanäle.'), 'bad'); return; }
    await api.call('engine.override.set', { key: 'quick-' + it.group, values });
    ctx.buildPads?.();
  }
  async function groupOnOff(it, on) {
    if (on) { ctx.setGroupLevel?.(it.group, 255); await groupColor(it, gColor.get(it.group) || '#ffffff'); return; }
    ctx.setGroupLevel?.(it.group, 0);
    await api.call('engine.override.clear', { key: 'quick-' + it.group });
    update();
  }
  // Gruppen-Fader geschoben: Lampen ohne Dimmer bekommen die Farbe in der neuen Helligkeit (höchstens ~10× je Sekunde)
  const gSend = new Map();
  function levelChanged(key) {
    for (const [gid, hex] of gColor) {
      if (gKey(gid) !== key || !st.overrides?.has('quick-' + gid)) continue;
      const g = (st.show.groups || []).find((x) => x.id === gid);
      if (!g || st.show.fixtures.filter((f) => g.fixtures.includes(f.id)).every((f) => f.channels.some((c) => c.role === 'dimmer'))) continue;
      const s = gSend.get(gid) || { last: 0, timer: null };
      clearTimeout(s.timer);
      const go = () => { s.last = performance.now(); const values = gValues(gid, hex); if (values.length) api.call('engine.override.set', { key: 'quick-' + gid, values }).catch(() => {}); };
      if (performance.now() - s.last > 100) go(); else s.timer = setTimeout(go, 100);
      gSend.set(gid, s);
    }
  }
  document.addEventListener('change', async (e) => {
    if (!e.target.matches?.('.widget.wgcolor [data-gcustom]')) return;
    const el = e.target.closest('.widget'), it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item);
    if (!it || !need()) return;
    try { rememberColor(e.target.value.toLowerCase()); await groupColor(it, e.target.value.toLowerCase()); } catch (err) { banner(err.message, 'bad'); }
  });

  // RGB-Muster: welche Farbe (1, 2, …) die Knöpfe gerade setzen – je Element
  const mxSlot = new Map();
  const norm = (c) => String(c || '').toLowerCase();
  function renderMxColors(it, el, m, on) {
    const n = Math.max(0, Math.min(m.acceptColors || 0, 5));
    let slot = Math.min(mxSlot.get(it.id) ?? 0, Math.max(0, n - 1));
    const cols = (m.colors || []).slice(0, n);
    const sig = JSON.stringify([n, cols, slot, colorPals.map((p) => p.color)]);
    const bar = el.querySelector('.mxbar');
    const set = cols.filter(Boolean);
    bar.style.background = n === 0 ? 'linear-gradient(90deg,#ff0000,#ffd400,#00d000,#00e5ff,#0040ff,#c000ff,#ff0000)'
      : set.length > 1 ? `linear-gradient(90deg,${set.join(',')})` : (set[0] || '#222');
    bar.classList.toggle('run', on);
    if (el.dataset.mxsig === sig) return;
    el.dataset.mxsig = sig;
    el.querySelector('.mxslots').innerHTML = n > 1 ? Array.from({ length: n }, (_, i) => `<button type="button" class="mxslot ${i === slot ? 'on' : ''}" data-mxslot="${i}"
        title="${t('Farbe {n} wählen', { n: i + 1 })}">${i + 1}<i style="--c:${cols[i] || 'transparent'}" class="${cols[i] ? '' : 'none'}"></i>${i > 0 && i === slot && cols[i] ? `<b data-mxclear title="${t('Farbe entfernen')}">✕</b>` : ''}</button>`).join('') : '';
    const cur = norm(cols[slot]);
    const sw = (c, extra = '', label = '') => `<button type="button" class="wsw ${extra} ${norm(c) === cur ? 'sel' : ''}" data-mxcolor="${c}" style="--c:${c}" title="${esc(label || c)}"></button>`;
    el.querySelector('.wcolors').innerHTML = n === 0
      ? `<span class="muted small mxfixed">${t('Dieses Muster bringt seine Farben selbst mit (z. B. Regenbogen).')}</span>`
      : COLORS.map((c) => sw(c)).join('') + colorPals.map((p) => sw(p.color, 'pal', t('Palette „{name}“', { name: p.name }))).join('')
        + (cur && !COLORS.includes(cur) && !colorPals.some((p) => p.color === cur) ? sw(cur, 'own', t('eigene Farbe')) : '')
        + `<label class="wsw custom" title="${t('Eigene Farbe wählen')}">+<input type="color" data-pop data-mxcustom value="${cur || '#ff0000'}"></label>`;
  }
  async function setMxColor(it, f, c) {
    const m = matrixCache.get(f.qlcFid) || await loadMatrix(f.qlcFid);
    const n = Math.max(1, m?.acceptColors || 1);
    const slot = Math.min(mxSlot.get(it.id) ?? 0, n - 1);
    const cols = Array.from({ length: n }, (_, i) => m?.colors?.[i] ?? null);
    cols[slot] = c;
    matrixCache.set(f.qlcFid, await api.call('matrix.update', { id: f.qlcFid, colors: cols }));
    if (!st.running[f.qlcFid]) await start(f, true);
    update();
  }
  async function fillAlgos(sel, qid) {
    algorithms ||= await api.call('matrix.algorithms').catch(() => []);
    const m = await loadMatrix(qid);
    sel.innerHTML = (algorithms || []).map((a) => `<option ${m?.algorithm === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  }
  function tickClock(it, el) {
    const c = clocks.get(it.id) || { acc: 0, start: 0, running: false };
    let txt;
    if (it.mode === 'time') txt = new Date().toLocaleTimeString(locale());
    else {
      const ms = c.acc + (c.running ? Date.now() - c.start : 0);
      txt = it.mode === 'stopwatch' ? fmt(ms) : fmt(it.minutes * 60000 - ms);
      el.classList.toggle('alarm', it.mode === 'countdown' && it.minutes * 60000 - ms <= 0);
      const b = el.querySelector('[data-clk="toggle"]'); if (b) b.textContent = c.running ? '❚❚' : '▶';
    }
    el.querySelector('.wtime').textContent = txt;
  }
  setInterval(() => { for (const it of (ctx.curPage()?.items || []).filter((x) => x.type === 'clock')) { const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"]`); if (el) tickClock(it, el); } }, 500);
  // Licht nach Musik: Zustand und Pegel
  let audioCfg = null;
  const loadAudio = () => api.call('project.extra.get', { key: 'audioTriggers' }).then(async (r) => {
    audioCfg = r.value || null;
    const [stt, dev] = await Promise.all([api.call('audio.trigger.state').catch(() => null), api.can('technician') ? api.call('audio.devices').catch(() => null) : null]);
    audioIn.capturing = stt ? !!stt.capturing : null;
    audioIn.none = !!dev && Array.isArray(dev.devices) && !dev.devices.some((d) => d.input);
    update();
  }).catch(() => {});
  api.on('hello', () => { loadAudio(); api.subscribe(['audio']).catch(() => {}); });
  api.on('project.extra', (d) => { if (!d.key || d.key === 'audioTriggers') loadAudio(); });
  api.on('audio.levels', (d) => {
    for (const el of document.querySelectorAll('.widget.waudio')) d.levels.slice(0, 5).forEach((v, i) => { const m = el.querySelector(`[data-wm="${i}"]`); if (m) m.style.height = (v / 2.55) + '%'; });
  });
  api.on('cue.state', (d) => { const c = cueCache.get(d.id); if (c) { c.running = d.running; c.step = d.step; c.paused = !!d.paused; update(); } });
  // gestoppt (anderes Gerät, „Alles aus“, Ablauf zu Ende): Ablauf-Element sofort zurücksetzen; gestartet: Stand holen
  api.on('function.state', (d) => {
    const c = cueCache.get(d.id); if (!c) return;
    if (!d.running) { c.running = false; c.step = -1; c.paused = false; update(); }
    else loadCue(d.id).then(update).catch(() => {});
  });
  // Notiz im Ablauf-Element ändern (Bearbeiten-Zustand)
  const cueEditing = new Set();
  document.addEventListener('change', async (e) => {
    const inp = e.target.closest?.('.widget.wcue [data-cuenote]'); if (!inp) return;
    const el = inp.closest('.widget'), it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item), f = it && fnOf(it); if (!f) return;
    const c = cueCache.get(f.qlcFid); if (!c?.steps) return;
    const steps = c.steps.map((x, i) => ({ function: x.function, note: i === Number(inp.dataset.cuenote) ? joinNote(inp.value, stepText(x.note)) : (x.note || ''), fadeIn: x.fadeIn, fadeOut: x.fadeOut, hold: x.hold >= 4294967294 ? null : x.hold }));
    try { await api.call('chaser.steps.set', { id: f.qlcFid, steps }); await loadCue(f.qlcFid); update(); } catch (err) { banner(err.message, 'bad'); }
  });
  // Countdown im Ablauf-Element (Schritte mit fester Haltezeit), 4× je Sekunde
  function tickCue(el, c) {
    const box = el.querySelector('.wcuetimer'); if (!box) return;
    const step = c?.running ? c.steps?.[c.step] : null, left = cueRemaining(c, step);
    const paused = !!(c?.running && c.paused);
    el.classList.toggle('cuepaused', paused);
    const badge = el.querySelector('.wcuepaused'); if (badge) badge.hidden = !paused;
    const pb = el.querySelector('.wpause');
    if (pb) { pb.innerHTML = paused ? '▶' : ICON_PAUSE; pb.disabled = !c?.running; pb.classList.toggle('paused', paused); pb.setAttribute('aria-label', paused ? t('Fortsetzen') : t('Pause')); }
    box.hidden = left === null; if (left === null) return;
    const total = (Number(step.fadeIn) || 0) + Number(step.hold);
    box.querySelector('.bar i').style.width = (total > 0 ? Math.max(0, Math.min(100, (left / total) * 100)) : 0) + '%';
    box.querySelector('.t').textContent = (c.paused ? '‖ ' : '') + fmtRemaining(left);
    box.classList.toggle('paused', !!c.paused);
  }
  setInterval(() => {
    for (const it of (ctx.curPage()?.items || []).filter((x) => x.type === 'cue')) {
      const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"]`), f = fnOf(it);
      if (el && f) tickCue(el, cueCache.get(f.qlcFid));
    }
  }, 250);
  api.on('function.changed', (d) => { matrixCache.delete(d.id); if (cueCache.has(d.id)) loadCue(d.id).then(update); });

  // ------------------------------------------------------------ Bedienen
  const need = () => { if (!ctx.canOperate()) { ctx.askLogin(); return false; } return true; };
  // fade in Sekunden (optional): Einblenden beim Starten, Ausblenden beim Stoppen
  async function start(f, on, fade) {
    st.running[f.qlcFid] = on;
    const p = { id: f.qlcFid };
    if (Number.isFinite(fade)) { const ms = Math.round(fade * 1000); if (on) { p.fadeIn = ms; p.fadeOut = ms; } else p.fadeOut = ms; }
    await api.call(on ? 'function.start' : 'function.stop', p);
  }
  /** Übergang der Solo-Gruppe: eigener Wert, sonst „Überblenden“ der Seite, sonst wie in der Szene eingestellt */
  const soloFade = (it) => (Number.isFinite(it.fade) ? it.fade : (Number.isFinite(ctx.pageOpts?.()?.fade) ? ctx.pageOpts().fade / 1000 : undefined));
  async function pointerdown(e, el, it) {
    const tg = e.target;
    try {
      if (it.type === 'solo') {
        const b = tg.closest('[data-solo]'); if (!b || !need()) return;
        const f = fn(b.dataset.solo); if (!f) return;
        const fade = soloFade(it);
        if (st.running[f.qlcFid]) { await start(f, false, fade); update(); return; }
        // Überblenden: neue einblenden und gleichzeitig die anderen der Gruppe ausblenden (kein dunkler Moment)
        await Promise.all([start(f, true, fade), ...it.fns.map(fn).filter((o) => o && o !== f && st.running[o.qlcFid]).map((o) => start(o, false, fade))]);
        update(); return;
      }
      if (it.type === 'xy') {
        if (tg.closest('[data-xyrel]')) { if (need()) { await api.call('engine.override.clear', { key: 'xy-' + it.id }); } return; }
        const pre = tg.closest('[data-xypre]');
        if (pre) { if (!need()) return; const q = it.presets[Number(pre.dataset.xypre)]; if (q) xyGoto(it, tg.closest('.widget'), q.x, q.y); return; }
        if (tg.closest('[data-xysave]')) {
          if (!need()) return;
          const p = xyPos.get(it.id); if (!p) { banner(t('Erst im Feld eine Position wählen, dann „＋“.'), 'bad'); return; }
          if (it.presets.length >= 12) { banner(t('Höchstens 12 Positionen – im Bearbeiten-Dialog löschen.'), 'bad'); return; }
          it.presets.push({ name: 'P' + (it.presets.length + 1), x: p.x, y: p.y }); ctx.saveLayouts(); ctx.buildPads(); return;
        }
        const area = tg.closest('.xyarea'); if (!area || !need()) return;
        xyDrag = { it, area }; area.setPointerCapture?.(e.pointerId); xyMove(e); ctx.wake?.(); return;
      }
      if (it.type === 'matrix') {
        const f = fnOf(it); if (!f || !need()) return;
        if (tg.closest('[data-mxplay]')) { await start(f, !st.running[f.qlcFid]); update(); return; }
        if (tg.closest('[data-mxclear]')) {   // optionale Farbe (2, 3 …) entfernen
          const m = matrixCache.get(f.qlcFid); const slot = mxSlot.get(it.id) ?? 0;
          const cols = Array.from({ length: m.acceptColors }, (_, i) => (i === slot ? null : m.colors[i] ?? null));
          matrixCache.set(f.qlcFid, await api.call('matrix.update', { id: f.qlcFid, colors: cols })); update(); return;
        }
        const sl = tg.closest('[data-mxslot]');
        if (sl) { mxSlot.set(it.id, Number(sl.dataset.mxslot)); update(); return; }
        const c = tg.closest('[data-mxcolor]')?.dataset.mxcolor;
        if (c) { rememberColor(c); await setMxColor(it, f, c); }   // nur die gewählte Farbe (1, 2, …) – die anderen bleiben
        return;
      }
      if (it.type === 'cue') {
        const f0 = fnOf(it);
        if (tg.closest('[data-cuenote]')) return;   // Notiz tippen, nicht springen
        if (tg.closest('[data-cueedit]')) {
          if (!ctx.canSetup?.()) { ctx.askLogin(); return; }
          if (cueEditing.has(it.id)) cueEditing.delete(it.id); else cueEditing.add(it.id);
          update(); return;
        }
        const mv = tg.closest('[data-cuemv]'), rm = tg.closest('[data-cuerm]');
        if ((mv || rm) && f0) {
          const c = cueCache.get(f0.qlcFid); if (!c?.steps) return;
          const steps = c.steps.map((x) => ({ function: x.function, note: x.note || '', fadeIn: x.fadeIn, fadeOut: x.fadeOut, hold: x.hold >= 4294967294 ? null : x.hold }));
          if (mv) { const [i, d] = mv.dataset.cuemv.split(':').map(Number); const j = i + d; if (j < 0 || j >= steps.length) return; [steps[i], steps[j]] = [steps[j], steps[i]]; }
          else { if (steps.length <= 1) { banner(t('Ein Ablauf braucht mindestens einen Schritt.'), 'bad'); return; } steps.splice(Number(rm.dataset.cuerm), 1); }
          try { await api.call('chaser.steps.set', { id: f0.qlcFid, steps }); await loadCue(f0.qlcFid); update(); } catch (err) { banner(err.message, 'bad'); }
          return;
        }
        if (tg.closest('[data-cueskip]') && f0) {   // nächsten Schritt überspringen
          if (!need()) return;
          const c = cueCache.get(f0.qlcFid); if (!c?.running) return;
          const r = await api.call('cue.goto', { id: f0.qlcFid, step: Math.min(c.count - 1, c.step + 2) });
          if (r) cueCache.set(f0.qlcFid, { ...c, ...r });
          await loadCue(f0.qlcFid); update(); return;
        }
        const li = tg.closest('[data-cuestep]');
        if (li && f0) {   // Schritt angetippt: dorthin springen (startet den Ablauf, falls er noch nicht läuft)
          if (!need()) return;
          const c = await api.call('cue.goto', { id: f0.qlcFid, step: Number(li.dataset.cuestep) });
          if (c) { const old = cueCache.get(f0.qlcFid); cueCache.set(f0.qlcFid, { ...(old || {}), ...c }); }
          await loadCue(f0.qlcFid); update(); return;
        }
        const a = tg.closest('[data-cue]')?.dataset.cue; const f = fnOf(it); if (!a || !f || !need()) return;
        // Pause: ausdrücklich anhalten bzw. fortsetzen (nach dem angezeigten Zustand) statt umschalten – ein doppelter Tipp schaltet nicht hin und her
        const c = await api.call('cue.' + a, { id: f.qlcFid, ...(a === 'pause' ? { on: !cueCache.get(f.qlcFid)?.paused } : {}) });
        if (c) { const old = cueCache.get(f.qlcFid); cueCache.set(f.qlcFid, { ...(old || {}), ...c }); }
        await loadCue(f.qlcFid); update(); return;
      }
      if (it.type === 'tempo') {
        const tf = tg.closest('[data-tf]')?.dataset.tf;
        if (tf && need()) {   // Faktor wählen (bleibt, bis ein anderer gewählt wird – auch beim Tippen)
          setLive({ id: it.id + ':f' }, Number(tf)); refreshLive(); await applyTempo(it); return;
        }
        const a = tg.closest('[data-tempo]')?.dataset.tempo; if (!a || !need()) return;
        let bpm = bpmOf(it);
        if (a === 'tap') {
          // Mittel der letzten Abstände; nach 2 s Pause neu anfangen
          const now = performance.now(); const l = (taps.get(it.id) || []).filter((x) => now - x < 2000 * 4);
          if (l.length && now - l[l.length - 1] > 2000) l.length = 0;
          l.push(now); taps.set(it.id, l.slice(-5));
          if (l.length < 2) { const w = tg.closest('.widget'); w.classList.add('tapping'); clearTimeout(w._tt); w._tt = setTimeout(() => w.classList.remove('tapping'), 300); return; }
          const d = (l[l.length - 1] - l[Math.max(0, l.length - 5)]) / (Math.min(l.length, 5) - 1);
          bpm = 60000 / d;
        } else if (a === '+') bpm += 1; else if (a === '-') bpm -= 1; else if (a === 'half') bpm /= 2; else if (a === 'double') bpm *= 2;
        bpm = Math.round(Math.max(5, Math.min(1200, bpm)) * 10) / 10;
        setLive(it, bpm);
        const el = tg.closest('.widget'); el.querySelector('[data-bpm]').textContent = bpm; el.querySelector('[data-eff]').textContent = effText(it);
        el.classList.add('tapping'); clearTimeout(el._tt); el._tt = setTimeout(() => el.classList.remove('tapping'), 300);
        await applyTempo(it);
        return;
      }
      if (it.type === 'song') { ctx.songView?.act(tg); return; }   // Rechte prüft die Lied-Ansicht
      if (it.type === 'show') { ctx.showView?.act(tg, e); return; }   // Rechte prüft die Show-Ansicht
      if (it.type === 'action') { if (!need()) return; await runAction(it); return; }
      if (it.type === 'gcolor') {
        if (tg.closest('[data-gcustom]')) return;   // eigene Farbe: change-Ereignis
        const c = tg.closest('[data-gcolor]')?.dataset.gcolor;
        if (tg.closest('[data-gon]')) { if (!need()) return; await groupOnOff(it, !gOn(it)); return; }
        if (c) { if (!need()) return; rememberColor(c); await groupColor(it, c); }
        return;
      }
      if (it.type === 'audio') {
        if (!tg.closest('[data-audio]') || !need()) return;
        if (!audioCfg?.bars?.length) { banner(t('Noch keine Regeln – unter Einrichten › Audio & Video › Licht nach Musik anlegen.'), 'bad'); return; }
        await api.call('project.extra.set', { key: 'audioTriggers', value: { ...audioCfg, enabled: !audioCfg.enabled } });
        return;
      }
      if (it.type === 'clock') {
        const a = tg.closest('[data-clk]')?.dataset.clk; if (!a) return;
        const c = clocks.get(it.id) || { acc: 0, start: 0, running: false };
        if (a === 'toggle') { if (c.running) { c.acc += Date.now() - c.start; c.running = false; } else { c.start = Date.now(); c.running = true; } }
        if (a === 'reset') { c.acc = 0; c.start = Date.now(); }
        clocks.set(it.id, c); update(); return;
      }
    } catch (err) { banner(err.message, 'bad'); ctx.resync?.(); }
  }
  // Tempo an QLC+ senden (Schrittzeit = ein Schlag), Layout verzögert speichern
  async function applyTempo(it) {
    const ids = it.fns.map((id) => fn(id)?.qlcFid).filter((x) => Number.isInteger(x));
    if (!ids.length) { banner(t('Mit dem Tempo ist nichts verknüpft (✎ Bearbeiten).'), 'bad'); return; }
    await api.call('function.tempo.set', { ids, ms: Math.round(60000 / effBpm(it)) });
  }
  // Ablauf-Element: anderen Ablauf gewählt (nur dieses Gerät, das Layout bleibt) – neu zeichnen und Stand holen
  document.addEventListener('change', (e) => {
    if (!e.target.matches?.('[data-cuepick]')) return;
    const el = e.target.closest('.widget'); if (!el) return;
    localStorage.setItem(PICK_PREF + el.dataset.item, e.target.value);
    ctx.buildPads();
  });
  // Auswahl und Regler im RGB-Muster (change/input statt pointerdown)
  document.addEventListener('change', async (e) => {
    const el = e.target.closest?.('.widget.wmatrix'); if (!el) return;
    const it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item); const f = it && fnOf(it); if (!f || !need()) return;
    try {
      if (e.target.matches('[data-mxalgo]')) { matrixCache.set(f.qlcFid, await api.call('matrix.update', { id: f.qlcFid, algorithm: e.target.value })); update(); }
      if (e.target.matches('[data-mxcustom]')) await setMxColor(it, f, e.target.value.toLowerCase());
    } catch (err) { banner(err.message, 'bad'); }
  });
  let lvTimer = null;
  document.addEventListener('input', (e) => {
    if (!e.target.matches?.('.widget.wmatrix [data-mxlevel]')) return;
    const el = e.target.closest('.widget'); const it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item); const f = it && fnOf(it);
    if (!f || !ctx.canOperate()) return;
    st.intensity[f.qlcFid] = e.target.value / 100;
    clearTimeout(lvTimer);
    lvTimer = setTimeout(() => api.call('function.intensity.set', { id: f.qlcFid, value: e.target.value / 100 }).catch((err) => banner(err.message, 'bad')), 60);
  });

  async function runAction(it) {
    if (it.mode === 'blackout') await api.call('engine.blackout.set', { on: !st.blackout });
    else await ctx.stopAll();   // wie der Knopf „Alles aus“: stoppen und alles freigeben
  }
  // Master/Submaster: Regler (input), höchstens ~20 Befehle je Sekunde
  const slSend = new Map();
  document.addEventListener('input', (e) => {
    if (!e.target.matches?.('.widget.wslider [data-wslider]')) return;
    const el = e.target.closest('.widget'); const it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item); if (!it || !ctx.canOperate()) return;
    const v = Number(e.target.value); el.querySelector('.wval').textContent = v + ' %';
    const s = slSend.get(it.id) || { last: 0, timer: null };
    clearTimeout(s.timer);
    const go = () => {
      s.last = performance.now();
      if (it.type === 'master') api.call('engine.grandMaster.set', { value: Math.round(v * 2.55) }).catch((err) => banner(err.message, 'bad'));
      else submaster(it, v);
    };
    if (performance.now() - s.last > 50) go(); else s.timer = setTimeout(go, 50);
    slSend.set(it.id, s);
  });
  // Submaster: alle Funktionen auf dieser Seite (Knöpfe, Fader, RGB-Muster, Abläufe, Solo-Gruppen, Tempo) gemeinsam dimmen
  function submaster(it, v) {
    setLive(it, v);   // Live-Wert (nicht im Layout)
    const ids = new Set();
    for (const x of ctx.curPage()?.items || []) for (const id of [x.fn, ...(x.fns || [])]) { const f = id && fn(id); if (f) ids.add(f.qlcFid); }
    for (const q of ids) { st.intensity[q] = v / 100; api.call('function.intensity.set', { id: q, value: v / 100 }).catch((e) => { banner(t('Submaster: {error}', { error: e.message }), 'bad'); ctx.resync?.(); }); }
  }
  function xyGoto(it, el, x, y) {
    const area = el.querySelector('.xyarea'); const r = area.getBoundingClientRect();
    xyDrag = { it, area }; xyMove({ clientX: r.left + x * r.width, clientY: r.top + y * r.height }); xyDrag = null;
  }
  /** Taste gedrückt (down) bzw. losgelassen: Elemente mit eigener Bedienung */
  async function key(it, down) {
    if (!down) return;
    try {
      if (it.type === 'action') { if (need()) await runAction(it); }
      else if (it.type === 'tempo') { const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"] [data-tempo="tap"]`); if (el) await pointerdown({ target: el }, el.closest('.widget'), it); }
      else if (it.type === 'song') ctx.songView?.call('song.next');
      else if (it.type === 'show') { const f = fnOf(it); const s = f && ctx.showView?.state(f.qlcFid); if (f) ctx.showView?.call(s?.running && !s.paused ? 'show.pause' : 'show.play', { id: f.qlcFid }); }   /* Taste: Abspielen/Pause */
      else if (it.type === 'cue') { const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"] [data-cue="go"]`); if (el) await pointerdown({ target: el }, el.closest('.widget'), it); }
      else if (it.type === 'solo') {
        // Solo-Gruppe: Taste schaltet zur nächsten Szene der Gruppe weiter
        const ids = it.fns.filter((id) => fn(id)); if (!ids.length || !need()) return;
        const cur = ids.findIndex((id) => st.running[fn(id).qlcFid]);
        const next = fn(ids[(cur + 1) % ids.length]);
        const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"] [data-solo="${CSS.escape(next.id)}"]`);
        if (el) await pointerdown({ target: el }, el.closest('.widget'), it);
      }
    } catch (err) { banner(err.message, 'bad'); }
  }

  // XY: Pan/Tilt der gewählten Lampen (16 Bit, wenn die Lampe Feinkanäle hat) mit Vorrang vor Szenen setzen
  function xyFixtures(it) {
    const ids = new Set(it.fixtures);
    for (const g of st.show.groups || []) if (it.groups.includes(g.id)) g.fixtures.forEach((id) => ids.add(id));
    return st.show.fixtures.filter((f) => ids.has(f.id) && Number.isInteger(f.qlcId) && f.channels.some((c) => c.role === 'pan' || c.role === 'tilt'));
  }
  function xyMove(e) {
    if (!xyDrag) return;
    const r = xyDrag.area.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    xyPos.set(xyDrag.it.id, { x, y });
    const dot = xyDrag.area.querySelector('.xydot'); dot.style.left = x * 100 + '%'; dot.style.top = y * 100 + '%';
    const values = [];
    for (const f of xyFixtures(xyDrag.it)) {
      f.channels.forEach((c, ch) => {
        const v = c.role.startsWith('pan') ? x : c.role.startsWith('tilt') ? 1 - y : null;
        if (v === null) return;
        const w = Math.round(v * 65535);
        if (c.role === 'pan' || c.role === 'tilt') values.push({ fixture: f.qlcId, channel: ch, value: w >> 8 });
        if (c.role === 'panFine' || c.role === 'tiltFine') values.push({ fixture: f.qlcId, channel: ch, value: w & 255 });
      });
    }
    if (!values.length) { banner(t('Im XY-Feld sind keine Lampen mit Pan/Tilt gewählt (✎ Bearbeiten).'), 'bad'); xyDrag = null; return; }
    const key = 'xy-' + xyDrag.it.id;
    clearTimeout(xySend.timer);
    const go = () => { xySend.last = performance.now(); api.call('engine.override.set', { key, values }).catch((err) => banner(err.message, 'bad')); };
    if (performance.now() - xySend.last > 50) go(); else xySend.timer = setTimeout(go, 50);
  }
  const pointermove = (e) => { if (xyDrag) xyMove(e); };
  const release = () => { xyDrag = null; };

  // ------------------------------------------------------------ Hinzufügen und Bearbeiten
  function add() {
    $('#wdAddList').innerHTML = Object.entries(WIDGET_TYPES).map(([k, w]) => `<button type="button" data-wadd="${k}"><b>${w.label}</b><small>${w.hint}</small></button>`).join('');
    $('#dlgWidgetAdd').showModal();
  }
  $('#dlgWidgetAdd').addEventListener('click', (e) => {
    const k = e.target.closest('[data-wadd]')?.dataset.wadd; if (!k) return;
    $('#dlgWidgetAdd').close();
    const pg = ctx.curPage(); if (!pg) return;
    const firstOf = (types) => st.show.functions.find((f) => types.includes(f.type))?.id || '';
    const it = normalizeWidget({ type: k, id: uid(), group: k === 'gcolor' ? (st.show.groups || [])[0]?.id || '' : '', fn: k === 'matrix' ? firstOf(['matrix']) : k === 'cue' ? firstOf(['chaser', 'sequence']) : k === 'show' ? firstOf(['show']) : '',
      fns: k === 'solo' ? st.show.functions.filter((f) => f.type === 'scene').slice(0, 4).map((f) => f.id)
        : k === 'tempo' ? st.show.functions.filter((f) => ['chaser', 'matrix'].includes(f.type)).slice(0, 2).map((f) => f.id) : [], mode: 'time', notes: k === 'song' });   /* neues Lied-Element: Notizen an */
    pg.items.push(it); ctx.saveLayouts(); ctx.buildPads(); open(it);
  });
  function open(it) {
    edit = it;
    const opt = (types) => fnOptions(st.show.functions, { types, selected: it.fn, folder: (f) => folderOf(f, st.fnList) });   /* gruppiert, alphabetisch (fnselect.js) */
    const checks = (list, sel, attr) => list.map((x) => `<label><input type="checkbox" ${attr} value="${esc(x.id)}" ${sel.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('');
    let body = `<label>${t('Beschriftung')} <input data-wf="label" value="${esc(it.label)}" maxlength="40"></label>
      <label>${t('Größe')} <select data-wf="size">${[['s', t('normal')], ['w', t('breit')], ['t', t('hoch')], ['b', t('groß')]].map(([k, v]) => `<option value="${k}" ${it.size === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
    if (it.type === 'solo') { soloDraft = [...it.fns]; body += `<p class="small muted">${t('Szenen, Chaser oder Effekte – immer nur eine davon an. Reihenfolge mit ▲▼ ändern.')}</p>
      <ol class="solist" data-solist></ol>
      <div class="row"><select data-soloadd aria-label="${t('Szene hinzufügen')}"></select><button type="button" data-soloadd-go>${t('＋ hinzufügen')}</button></div>
      <label>${t('Übergang (s)')} <input type="number" data-wf="fade" min="0" max="60" step="0.5" value="${Number.isFinite(it.fade) ? it.fade : ''}" placeholder="${t('wie die Seite / Szene')}" class="tiny"></label>
      <div class="row fadepre">${[0, 1, 2, 3, 5].map((v) => `<button type="button" data-fadepre="${v}">${v ? v + ' s' : t('hart')}</button>`).join('')}<button type="button" data-fadepre="">${t('Standard')}</button></div>
      <p class="small muted">${t('Beim Umschalten blendet die neue Szene in dieser Zeit ein und die bisherige gleichzeitig aus. Leer = „Überblenden“ der Seite bzw. die Zeiten der Szene.')}</p>`; }
    if (it.type === 'xy') body += `<p class="small muted">${t('Lampen mit Pan/Tilt:')}</p><div class="pick">${checks(st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'pan' || c.role === 'tilt')), it.fixtures, 'data-wfx')}</div>
      <p class="small muted">${t('oder Gruppen:')}</p><div class="pick">${checks(st.show.groups || [], it.groups, 'data-wgr')}</div>`;
    if (it.type === 'matrix') body += `<label>${t('RGB-Muster')} <select data-wf="fn">${opt(['matrix']) || `<option value="">${t('(keins im Projekt – erst unter Einrichten anlegen)')}</option>`}</select></label>`;
    if (it.type === 'gcolor') body += `<label>${t('Gruppe')} <select data-wf="group">${(st.show.groups || []).map((g) => `<option value="${esc(g.id)}" ${g.id === it.group ? 'selected' : ''}>${esc(g.name)}</option>`).join('') || `<option value="">${t('(keine Gruppe im Projekt)')}</option>`}</select></label>
      <p class="small muted">${t('Farbe gilt wie im Schnellzugriff „Gruppen“ (Vorrang vor Szenen), „aus“ gibt die Gruppe wieder frei. Für die Helligkeit einen Fader „Helligkeit bestimmter Lampen“ mit derselben Gruppe daneben setzen.')}</p>`;
    if (it.type === 'stage') body += `<label>${t('Ansicht')} <select data-wf="view"><option value="3d" ${it.view !== 'plan' ? 'selected' : ''}>3D</option><option value="plan" ${it.view === 'plan' ? 'selected' : ''}>${t('Grundriss (2D, von oben)')}</option></select></label>
      <p class="small muted">${t('Der Blickwinkel beim Öffnen lässt sich unter <b>Raum</b> mit „⌂ Als Start-Blickwinkel“ festlegen.')}</p>`;
    if (it.type === 'cue') body += `<label>${t('Ablauf')} <select data-wf="fn">${opt(['chaser', 'sequence']) || `<option value="">${t('(keiner im Projekt)')}</option>`}</select></label>
      <label class="chk"><input type="checkbox" data-wsteps ${it.steps ? 'checked' : ''}> ${t('Schritte anzeigen – zum Durchscrollen, Antippen springt zum Schritt')}</label>
      <label class="chk"><input type="checkbox" data-wpick ${it.pick ? 'checked' : ''}> ${t('Ablauf per Auswahl wechseln – oben im Element ein Dropdown mit allen Abläufen (jedes Gerät merkt sich seine Wahl)')}</label>`;
    if (it.type === 'tempo') body += `<p class="small muted">${t('Abläufe, RGB-Muster und Bewegungen, die im Takt laufen sollen (ein Schritt = ein Schlag, eine Bewegung = 4 Schläge; Schritte „bis Weiter“ bleiben):')}</p>
      <div class="pick">${checks(st.show.functions.filter((f) => TEMPO_TYPES.includes(f.type)), it.fns, 'data-wfns')}</div>
      <label>BPM <input type="number" data-wf="bpm" min="5" max="1200" step="0.1" value="${it.bpm}"></label>`;
    if (it.type === 'action') body += `<label>${t('Knopf')} <select data-wf="mode"><option value="blackout" ${it.mode === 'blackout' ? 'selected' : ''}>${t('Blackout (an/aus)')}</option>
      <option value="stopall" ${it.mode === 'stopall' ? 'selected' : ''}>${t('Alles aus')}</option></select></label>`;
    if (it.type === 'xy' && it.presets.length) body += `<p class="small muted">${t('Gemerkte Positionen (Haken weg = löschen):')}</p><div class="pick">${it.presets.map((q, i) =>
      `<label><input type="checkbox" data-wpre="${i}" checked> <input class="tiny" data-wprename="${i}" value="${esc(q.name)}" maxlength="12"></label>`).join('')}</div>`;
    if (it.type === 'submaster') body += `<p class="small muted">${t('Dimmt alle Funktionen auf dieser Seite gemeinsam (Knöpfe, Fader, Muster, Abläufe).')}</p>`;
    if (it.type === 'show') body += `<label>${t('Show')} <select data-wf="fn">${opt(['show']) || `<option value="">${t('(keine Show im Projekt)')}</option>`}</select></label>
      <label class="chk"><input type="checkbox" data-wnotes ${it.notes ? 'checked' : ''}> 📝 ${t('Notizen anzeigen – Notizen der Show und der gerade laufenden Szenen')}</label>
      <p class="small muted">${t('Zeigt Zeit, Fortschritt (antippen springt), was als Nächstes kommt und die Marker zum Springen. Shows legt man unter Einrichten › Shows an.')}</p>`;
    if (it.type === 'song') body += `<label class="chk"><input type="checkbox" data-wnotes ${it.notes ? 'checked' : ''}> 📝 ${t('Notizen anzeigen – Notizen zum Lied und zum Teil, Besetzung (z. B. für das Ton-Pult)')}</label>`;
    if (it.type === 'song') body += `<p class="small muted">${t('Zeigt das laufende Lied (im Gottesdienst-Ablauf oder allein) mit seinen Teilen. Antippen springt zum Teil, „Weiter“ geht zum nächsten. Lieder pflegt man unter Einrichten › Lieder.')}</p>`;
    if (it.type === 'audio') body += `<p class="small muted">${t('Schaltet „Licht nach Musik“ an und aus und zeigt die Pegel. Die Regeln (welches Band welche Szene startet) stehen unter Einrichten › Audio &amp; Video.')}</p>`;
    if (it.type === 'clock') body += `<label>${t('Art')} <select data-wf="mode">${[['time', t('Uhrzeit')], ['stopwatch', t('Stoppuhr')], ['countdown', t('Countdown')]].map(([k, v]) => `<option value="${k}" ${it.mode === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>${t('Countdown-Minuten')} <input type="number" data-wf="minutes" min="1" max="600" value="${it.minutes}"></label>`;
    $('#wdTitle').textContent = WIDGET_TYPES[it.type].label;
    $('#wdBody').innerHTML = body;
    if (it.type === 'solo') renderSolo();
    $('#dlgWidget').showModal();
  }
  $('#dlgWidget').addEventListener('close', () => {
    if ($('#dlgWidget').returnValue !== 'ok' || !edit) return;
    const box = $('#wdBody');
    const sizeEl = box.querySelector('[data-wf="size"]');
    if (sizeEl && sizeEl.value !== edit.size) ctx.clearSpan?.(edit.id);   // Größe im Dialog gewählt: gilt statt der gezogenen
    for (const el of box.querySelectorAll('[data-wf]')) edit[el.dataset.wf] = el.type === 'number' ? (el.value === '' ? undefined : Number(el.value)) : el.value;
    if (edit.type === 'solo') edit.fns = [...soloDraft];
    if (edit.type === 'cue') {
      if (box.querySelector('[data-wsteps]')?.checked) edit.steps = true; else delete edit.steps;
      if (box.querySelector('[data-wpick]')?.checked) edit.pick = true; else delete edit.pick;
    }
    else if (edit.type === 'song' || edit.type === 'show') { if (box.querySelector('[data-wnotes]')?.checked) edit.notes = true; else delete edit.notes; }
    else if (edit.type === 'tempo') edit.fns = [...box.querySelectorAll('[data-wfns]:checked')].map((i) => i.value);
    if (edit.type === 'xy') {
      edit.fixtures = [...box.querySelectorAll('[data-wfx]:checked')].map((i) => i.value); edit.groups = [...box.querySelectorAll('[data-wgr]:checked')].map((i) => i.value);
      edit.presets = edit.presets.map((q, i) => ({ ...q, name: box.querySelector(`[data-wprename="${i}"]`)?.value.trim() || q.name, keep: !!box.querySelector(`[data-wpre="${i}"]:checked`) }))
        .filter((q) => q.keep).map(({ keep, ...q }) => q);
    }
    Object.assign(edit, normalizeWidget(edit));
    // im Dialog eingestellte BPM gilt wieder als aktueller Wert
    if (edit.type === 'tempo' && st.layoutLive?.[edit.id] !== undefined) { delete st.layoutLive[edit.id]; liveHold.delete(edit.id); api.call('project.live.set', { item: edit.id, value: null }).catch(() => {}); }
    ctx.saveLayouts(); ctx.buildPads();
  });
  // Solo-Gruppe im Dialog: geordnete Liste statt Häkchen
  let soloDraft = [];
  function renderSolo() {
    const box = $('#wdBody');
    box.querySelector('[data-solist]').innerHTML = soloDraft.map((id, i) => { const f = fn(id); return `<li data-i="${i}"><span>${esc(f?.name || t('(gelöscht)'))}</span>
      <button type="button" data-solo-mv="-1" title="${t('nach oben')}" ${i ? '' : 'disabled'}>▲</button><button type="button" data-solo-mv="1" title="${t('nach unten')}" ${i < soloDraft.length - 1 ? '' : 'disabled'}>▼</button>
      <button type="button" data-solo-rm class="danger" title="${t('entfernen')}">✕</button></li>`; }).join('') || `<li class="muted">${t('Noch keine – unten hinzufügen.')}</li>`;
    const free = st.show.functions.filter((f) => !soloDraft.includes(f.id));
    box.querySelector('[data-soloadd]').innerHTML = fnOptions(free, { folder: (f) => folderOf(f, st.fnList), none: t('(alle schon drin)') });
  }
  $('#wdBody').addEventListener('click', (e) => {
    const pre = e.target.closest('[data-fadepre]');
    if (pre) { const inp = $('#wdBody [data-wf="fade"]'); if (inp) inp.value = pre.dataset.fadepre; return; }
    if (!edit || edit.type !== 'solo') return;
    const li = e.target.closest('li[data-i]'); const i = li ? Number(li.dataset.i) : -1;
    if (e.target.matches('[data-solo-mv]')) { const j = i + Number(e.target.dataset.soloMv); [soloDraft[i], soloDraft[j]] = [soloDraft[j], soloDraft[i]]; renderSolo(); }
    else if (e.target.matches('[data-solo-rm]')) { soloDraft.splice(i, 1); renderSolo(); }
    else if (e.target.matches('[data-soloadd-go]')) { const v = $('#wdBody [data-soloadd]').value; if (v && soloDraft.length < 32) { soloDraft.push(v); renderSolo(); } }
  });
  $('#wdLeft').onclick = () => { if (edit && ctx.moveItem(ctx.curPage(), edit.id, -1)) { ctx.saveLayouts(); ctx.buildPads(); } $('#dlgWidget').close('moved'); };
  $('#wdRight').onclick = () => { if (edit && ctx.moveItem(ctx.curPage(), edit.id, 1)) { ctx.saveLayouts(); ctx.buildPads(); } $('#dlgWidget').close('moved'); };
  $('#wdDel').onclick = () => { const pg = ctx.curPage(); pg.items = pg.items.filter((x) => x !== edit); ctx.saveLayouts(); ctx.buildPads(); $('#dlgWidget').close('deleted'); };

  return { html, update, pointerdown, pointermove, release, add, open, key, refreshLive, levelChanged };
}
