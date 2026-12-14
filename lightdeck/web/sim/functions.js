// Szenen und Chaser: Datenmodell, Vorschau-Wiedergabe im Browser und Export als QLC+-Funktionen.
//
// Szene:  { id, qlcFid, type: 'scene', name, fadeIn, fadeOut, values: { <fixtureId>: [Wert je Kanal] } }
//         (Wert null = Kanal gehört nicht zur Szene, z. B. Pan/Tilt bei einer reinen Farbszene)
// Chaser: { id, qlcFid, type: 'chaser', name, direction, runOrder, steps: [{ scene, fadeIn, hold, fadeOut }] }
// EFX:    { id, qlcFid, type: 'efx', name, algorithm, width, height, xOffset, yOffset, rotation, xFreq, yFreq, xPhase, yPhase,
//           duration, fadeIn, fadeOut, direction, runOrder, propagation, fixtures: [{ id, direction, startOffset }] }
// Zeiten in Millisekunden (wie in QLC+).

import { xmlEscape } from './qlcexport.js';
import { t } from '../js/i18n.js';

export const DIRECTIONS = { Forward: t('vorwärts'), Backward: t('rückwärts') };
export const RUN_ORDERS = { Loop: t('Schleife'), SingleShot: t('einmal'), PingPong: t('Ping-Pong'), Random: t('zufällig') };

let seq = 1;
const newFnId = () => 'fn' + Date.now().toString(36) + (seq++);

export function createScene(name, values = {}) {
  return { id: newFnId(), type: 'scene', name, fadeIn: 0, fadeOut: 0, values };
}
export function createChaser(name) {
  return { id: newFnId(), type: 'chaser', name, direction: 'Forward', runOrder: 'Loop', steps: [] };
}
export function createStep(sceneId, hold = 1000) { return { scene: sceneId, fadeIn: 0, hold, fadeOut: 0 }; }

/** Fehlende Felder ergänzen, kaputte Einträge entfernen */
export function normalizeFunctions(list) {
  const out = [];
  for (const f of Array.isArray(list) ? list : []) {
    if (!f || !['scene', 'chaser', 'efx'].includes(f.type)) continue;
    const base = { id: f.id || newFnId(), qlcFid: f.qlcFid, type: f.type, name: String(f.name || ({ scene: 'Szene', chaser: 'Chaser', efx: 'Effekt' }[f.type])) };
    if (f.type === 'efx') { out.push({ ...base, ...normalizeEfx(f) }); continue; }
    if (f.type === 'scene') {
      const values = {};
      for (const [fx, arr] of Object.entries(f.values || {})) if (Array.isArray(arr)) values[fx] = arr.map((v) => (v === null ? null : clampByte(v)));
      out.push({ ...base, fadeIn: ms(f.fadeIn), fadeOut: ms(f.fadeOut), values });
    } else {
      out.push({
        ...base, direction: DIRECTIONS[f.direction] ? f.direction : 'Forward', runOrder: RUN_ORDERS[f.runOrder] ? f.runOrder : 'Loop',
        steps: (f.steps || []).filter((s) => s && s.scene).map((s) => ({ scene: s.scene, fadeIn: ms(s.fadeIn), hold: ms(s.hold ?? 1000), fadeOut: ms(s.fadeOut) })),
      });
    }
  }
  return out;
}
const ms = (v) => Math.max(0, Math.min(3_600_000, Math.round(+v || 0)));
const clampByte = (v) => Math.max(0, Math.min(255, Math.round(+v || 0)));

/** Szene aus dem aktuellen DMX-Stand der gewählten Geräte bauen */
export function captureValues(fixtures, store) {
  const values = {};
  for (const f of fixtures) {
    const buf = store.get(f.universe);
    values[f.id] = f.channels.map((_, i) => (f.address - 1 + i < 512 ? buf[f.address - 1 + i] : 0));
  }
  return values;
}

/** Schreibt die Werte einer Szene in einen DMX-Speicher (optional überblendet: k = 0..1 von "from" zur Szene) */
export function writeScene(scene, fixtures, store, k = 1, from = null) {
  for (const f of fixtures) {
    const vals = scene?.values?.[f.id];
    if (!vals) continue;
    const buf = store.get(f.universe);
    const prev = from?.values?.[f.id];
    for (let i = 0; i < f.channels.length && i < vals.length; i++) {
      const a = f.address - 1 + i;
      if (a >= 512) break;
      if (vals[i] === null || vals[i] === undefined) continue;
      const start = prev && prev[i] != null ? prev[i] : buf[a];
      buf[a] = k >= 1 ? vals[i] : Math.round(start + (vals[i] - start) * k);
    }
  }
}

export function chaserDuration(ch) { return ch.steps.reduce((s, st) => s + st.fadeIn + st.hold, 0); }

/**
 * Vorschau einer Szene oder eines Chasers im Browser (schreibt in den manuellen DMX-Speicher).
 * Annäherung an QLC+: Schritt = Einblenden (fadeIn) + Halten (hold), Überblendung linear vom vorherigen Schritt.
 */
export class Preview {
  constructor() { this.fn = null; }
  start(fn, show, now) {
    // Startzeit kommt vom ersten tick() (gleiche Uhr wie die Bildzeit von requestAnimationFrame)
    this.fn = fn; this.t0 = null; this.show = show; this.fromValues = null; this.order = null; this.lastIndex = -1;
    if (fn.type === 'chaser') this.order = this.buildOrder(fn);
  }
  stop() { this.fn = null; }
  get running() { return !!this.fn; }

  buildOrder(ch) {
    const idx = ch.steps.map((_, i) => i);
    if (ch.direction === 'Backward') idx.reverse();
    if (ch.runOrder === 'PingPong' && idx.length > 2) return [...idx, ...idx.slice(1, -1).reverse()];
    return idx;
  }
  /** @returns {{step:number, progress:number}|null} Zustand für die Anzeige */
  tick(now, store) {
    const fn = this.fn;
    if (!fn) return null;
    if (this.t0 === null || now < this.t0) this.t0 = now;
    const scenes = new Map(this.show.functions.filter((f) => f.type === 'scene').map((f) => [f.id, f]));
    const fixtures = this.show.fixtures;
    if (fn.type === 'efx') {
      const done = writeEfx(fn, fixtures, store, now - this.t0, true);
      if (done) this.stop();
      return { step: 0, progress: ((now - this.t0) % fn.duration) / fn.duration };
    }
    if (fn.type === 'scene') {
      const k = fn.fadeIn > 0 ? Math.min(1, (now - this.t0) / fn.fadeIn) : 1;
      if (!this.fromValues) this.fromValues = { values: captureValues(fixtures, store) };
      writeScene(fn, fixtures, store, k, this.fromValues);
      if (k >= 1) { this.fromValues = null; this.stop(); }
      return { step: 0, progress: k };
    }
    const order = this.order;
    if (!order.length) { this.stop(); return null; }
    const steps = order.map((i) => fn.steps[i]);
    const total = steps.reduce((s, st) => s + Math.max(1, st.fadeIn + st.hold), 0);
    let t = now - this.t0;
    if (fn.runOrder === 'SingleShot' && t >= total) { const last = steps.at(-1); writeScene(scenes.get(last.scene), fixtures, store); this.stop(); return null; }
    let n = 0;
    if (fn.runOrder === 'Random') {
      // zufällige Reihenfolge: pro Runde neu würfeln
      const round = Math.floor(t / total);
      if (this.randRound !== round) { this.randRound = round; this.randOrder = shuffle(order.slice(), round); }
      t %= total;
      const list = this.randOrder.map((i) => fn.steps[i]);
      for (; n < list.length - 1 && t >= Math.max(1, list[n].fadeIn + list[n].hold); n++) t -= Math.max(1, list[n].fadeIn + list[n].hold);
      return this.render(list, n, t, scenes, fixtures, store, order.length);
    }
    t %= total;
    for (; n < steps.length - 1 && t >= Math.max(1, steps[n].fadeIn + steps[n].hold); n++) t -= Math.max(1, steps[n].fadeIn + steps[n].hold);
    return this.render(steps, n, t, scenes, fixtures, store, order.length);
  }
  render(steps, n, t, scenes, fixtures, store) {
    const st = steps[n];
    const prev = steps[(n - 1 + steps.length) % steps.length];
    const k = st.fadeIn > 0 ? Math.min(1, t / st.fadeIn) : 1;
    writeScene(scenes.get(st.scene), fixtures, store, k, n === 0 && this.lastIndex === -1 ? null : scenes.get(prev.scene));
    this.lastIndex = n;
    return { step: this.fn.steps.indexOf(st), progress: k };
  }
}
function shuffle(arr, seed) {
  let s = (seed * 9301 + 49297) % 233280;
  for (let i = arr.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

/** IDs der aus QLC+ übernommenen, im Simulator nicht bearbeitbaren Funktionen (show.qlcExtra) */
export const extraFunctionIds = (show) => (show?.qlcExtra?.functions || []).map((f) => f.fid).filter(Number.isInteger);

/** Vergibt dauerhafte QLC+-Funktions-IDs (reserved: belegt durch übernommene Funktionen) */
export function ensureFunctionIds(functions, reserved = []) {
  const taken = new Set(reserved);
  let next = Math.max(-1, ...reserved, ...functions.map((f) => (Number.isInteger(f.qlcFid) ? f.qlcFid : -1))) + 1;
  for (const f of functions) {
    if (!Number.isInteger(f.qlcFid) || f.qlcFid < 0 || taken.has(f.qlcFid)) f.qlcFid = next++;
    taken.add(f.qlcFid);
  }
}

/** QLC+-XML der Funktionen (innerhalb von <Engine>). Format gemäß QLC+ 4.12.6 (scene.cpp, chaser.cpp, chaserstep.cpp). */
export function functionsXml(show) {
  const functions = show.functions || [];
  ensureFunctionIds(functions, extraFunctionIds(show));
  const fixById = new Map(show.fixtures.map((f) => [f.id, f]));
  const scenes = new Map(functions.filter((f) => f.type === 'scene').map((f) => [f.id, f]));
  const out = [];
  // Szenen zuerst, Chaser verweisen darauf
  const order = { scene: 0, efx: 1, chaser: 2 };
  for (const fn of [...functions].sort((a, b) => order[a.type] - order[b.type] || a.qlcFid - b.qlcFid)) {
    if (fn.type === 'scene') {
      out.push(`  <Function ID="${fn.qlcFid}" Type="Scene" Name="${xmlEscape(fn.name)}">`,
        `   <Speed FadeIn="${fn.fadeIn}" FadeOut="${fn.fadeOut}" Duration="0"/>`);
      for (const [fxId, vals] of Object.entries(fn.values)) {
        const fx = fixById.get(fxId);
        if (!fx) continue; // Gerät gelöscht
        const pairs = [];
        for (let i = 0; i < fx.channels.length; i++) if (vals[i] !== null) pairs.push(i, vals[i] ?? 0);
        if (!pairs.length) continue;
        out.push(`   <FixtureVal ID="${fx.qlcId}">${pairs.join(',')}</FixtureVal>`);
      }
      out.push('  </Function>');
    } else if (fn.type === 'efx') {
      out.push(...efxXml(fn, fixById));
    } else {
      out.push(`  <Function ID="${fn.qlcFid}" Type="Chaser" Name="${xmlEscape(fn.name)}">`,
        '   <Speed FadeIn="0" FadeOut="0" Duration="0"/>',
        `   <Direction>${fn.direction}</Direction>`,
        `   <RunOrder>${fn.runOrder}</RunOrder>`,
        '   <SpeedModes FadeIn="PerStep" FadeOut="PerStep" Duration="PerStep"/>');
      let n = 0;
      for (const st of fn.steps) {
        const sc = scenes.get(st.scene);
        if (!sc) continue;
        out.push(`   <Step Number="${n++}" FadeIn="${st.fadeIn}" Hold="${st.hold}" FadeOut="${st.fadeOut}">${sc.qlcFid}</Step>`);
      }
      out.push('  </Function>');
    }
  }
  // aus QLC+ übernommene, hier nicht bearbeitbare Funktionen (Kollektion, RGB-Matrix, Sequenz, Skript, Audio …) unverändert
  for (const x of show.qlcExtra?.functions || []) if (x?.xml) out.push('  ' + x.xml);
  return out;
}

/** Beispiel-Szenen und -Chaser zur Demo-Bühne */
export function demoFunctions(fixtures) {
  const pars = fixtures.filter((f) => f.type === 'par6');
  const washes = fixtures.filter((f) => f.type === 'wash');
  const scene = (name, parVals, washVals) => {
    const s = createScene(name);
    for (const f of pars) s.values[f.id] = parVals;
    // Wash: pan,panF,tilt,tiltF,speed,dimmer,strobe,R,G,B,W,zoom
    washes.forEach((f, i) => { if (washVals) s.values[f.id] = washVals(i); });
    return s;
  };
  const warm = scene(t('Warm'), [255, 255, 120, 20, 180, 0], (i) => [i ? 150 : 106, 0, 150, 0, 0, 255, 0, 255, 140, 40, 120, 90]);
  const red = scene(t('Rot'), [255, 255, 0, 0, 0, 0], (i) => [i ? 160 : 96, 0, 170, 0, 0, 255, 0, 255, 0, 0, 0, 60]);
  const blue = scene(t('Blau'), [255, 0, 0, 255, 0, 0], (i) => [i ? 96 : 160, 0, 170, 0, 0, 255, 0, 0, 0, 255, 0, 160]);
  const chase = createChaser(t('Rot/Blau'));
  chase.steps = [createStep(red.id, 800), createStep(blue.id, 800)];
  chase.steps.forEach((s) => { s.fadeIn = 400; });
  return [warm, red, blue, chase];
}

// ===================================================================== EFX (Bewegungseffekte)
// Formeln wie in QLC+ 4.12.6 (engine/src/efx.cpp): Punkt auf der Form, dann gedreht, skaliert (Breite/Höhe 0–127)
// und verschoben (Mitte 0–255). Ein Durchlauf dauert "duration" Millisekunden.
export const EFX_ALGORITHMS = {
  Circle: t('Kreis'), Eight: t('Acht'), Line: t('Linie'), Line2: t('Linie (Sägezahn)'), Diamond: t('Raute'), Square: t('Quadrat'),
  SquareChoppy: t('Quadrat (Sprünge)'), Leaf: t('Blatt'), Lissajous: t('Lissajous'),
};
export const PROPAGATION = { Parallel: t('alle gleich'), Serial: t('nacheinander'), Asymmetric: t('versetzt') };

export function createEfx(name, fixtureIds = []) {
  return { ...normalizeEfx({ id: newFnId(), fixtures: fixtureIds.map((id) => ({ id })) }), name };
}
function normalizeEfx(f) {
  const n = (v, d, a, b) => { const x = Number.isFinite(+v) && v !== null && v !== '' ? +v : d; return Math.max(a, Math.min(b, Math.round(x))); };
  return {
    id: f.id || newFnId(), type: 'efx',
    algorithm: EFX_ALGORITHMS[f.algorithm] ? f.algorithm : 'Circle',
    // Startwerte: kleiner Kreis, leicht zum Publikum geneigt (0–255 = ganzer Schwenkbereich, z. B. 540° Pan)
    width: n(f.width, 20, 0, 127), height: n(f.height, 24, 0, 127), xOffset: n(f.xOffset, 127, 0, 255), yOffset: n(f.yOffset, 150, 0, 255),
    rotation: n(f.rotation, 0, 0, 359), xFreq: n(f.xFreq, 2, 0, 32), yFreq: n(f.yFreq, 3, 0, 32), xPhase: n(f.xPhase, 90, 0, 359), yPhase: n(f.yPhase, 0, 0, 359),
    duration: n(f.duration, 4000, 100, 3_600_000), fadeIn: ms(f.fadeIn), fadeOut: ms(f.fadeOut),
    direction: DIRECTIONS[f.direction] ? f.direction : 'Forward', runOrder: ['Loop', 'SingleShot', 'PingPong'].includes(f.runOrder) ? f.runOrder : 'Loop',
    propagation: PROPAGATION[f.propagation] ? f.propagation : 'Parallel',
    fixtures: (f.fixtures || []).filter((x) => x && x.id).map((x) => ({ id: x.id, direction: DIRECTIONS[x.direction] ? x.direction : 'Forward', startOffset: n(x.startOffset, 0, 0, 359) })),
  };
}

/** Punkt der Grundform (–1…1) für Winkel i (0…2π) */
function shape(e, i) {
  const c = Math.cos, P = Math.PI;
  switch (e.algorithm) {
    case 'Eight': return [c(2 * i + P / 2), c(i)];
    case 'Line': return [c(i), c(i)];
    case 'Line2': return [i / P - 1, i / P - 1];
    case 'Diamond': return [c(i - P / 2) ** 3, c(i) ** 3];
    case 'Square': {
      const q = (i / (2 * P)) * 4, k = q % 1;  // vier Seiten
      if (q < 1) return [-1 + 2 * k, -1]; if (q < 2) return [1, -1 + 2 * k]; if (q < 3) return [1 - 2 * k, 1]; return [-1, 1 - 2 * k];
    }
    case 'SquareChoppy': return [Math.round(c(i)), Math.round(Math.sin(i))];
    case 'Leaf': return [c(i + P / 2) ** 5, c(i)];
    case 'Lissajous': {
      const tri = (ph) => { const t = (ph % (2 * P)) / (2 * P); return 4 * Math.abs(t - 0.5) - 1; };
      const xp = e.xPhase * P / 180, yp = e.yPhase * P / 180;
      return [e.xFreq > 0 ? c(e.xFreq * i - xp) : tri(i + xp), e.yFreq > 0 ? c(e.yFreq * i - yp) : tri(i + yp)];
    }
    default: return [c(i + P / 2), c(i)]; // Circle
  }
}

/** Pan/Tilt (0–255, mit Nachkommastellen) für Winkel i */
export function efxPoint(e, i) {
  const [xx, yy] = shape(e, i);
  const r = e.rotation * Math.PI / 180, cr = Math.cos(r), sr = Math.sin(r);
  const x = e.xOffset + xx * cr * e.width + yy * sr * e.height;
  const y = e.yOffset - xx * sr * e.width + yy * cr * e.height;
  return [Math.max(0, Math.min(255, x)), Math.max(0, Math.min(255, y))];
}

/**
 * Winkel eines Geräts zum Zeitpunkt t (ms seit Start); null = Gerät hat noch nicht begonnen (nacheinander).
 * Versatz gemessen an echtem QLC+ 4.12.6: Gerät k von n eilt um k·360°/(n+1) voraus ("versetzt" und "nacheinander"),
 * bei "nacheinander" startet Gerät k zusätzlich erst nach k/(n+1) eines Durchlaufs.
 */
export function efxAngle(e, t, index, count) {
  const d = e.duration;
  let tt = t;
  if (e.propagation === 'Serial' && count > 1 && t < index * d / (count + 1)) return null;
  if (e.runOrder === 'SingleShot' && tt > d) tt = d;
  let cycle = Math.floor(tt / d);
  let i = ((tt % d) / d) * 2 * Math.PI;
  const fx = e.fixtures[index];
  let dir = fx?.direction || 'Forward';
  if (e.runOrder === 'PingPong' && cycle % 2 === 1) dir = dir === 'Forward' ? 'Backward' : 'Forward';
  if (dir !== e.direction) i = e.algorithm === 'Line' ? (i > Math.PI ? i - Math.PI : i + Math.PI) : 2 * Math.PI - i;
  let off = fx?.startOffset || 0;
  if (e.propagation !== 'Parallel' && count > 1) off += (index * 360) / (count + 1);
  i += (off % 360) * Math.PI / 180;
  return i % (2 * Math.PI);
}

/**
 * schreibt Pan/Tilt aller EFX-Geräte in den DMX-Speicher; true = einmaliger Ablauf beendet.
 * light: dunkle Geräte für die Vorschau hell schalten (ein EFX in QLC+ ändert nur Pan/Tilt –
 * ohne Licht sähe man in der Vorschau nichts)
 */
export function writeEfx(e, fixtures, store, t, light = false) {
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const list = e.fixtures.filter((x) => byId.has(x.id));
  list.forEach((x, k) => {
    const f = byId.get(x.id);
    const i = efxAngle({ ...e, fixtures: list }, t, k, list.length);
    if (i === null) return;
    const [px, py] = efxPoint(e, i);
    const buf = store.get(f.universe);
    const put = (role, v) => { const c = f.channels.findIndex((ch) => ch.role === role); if (c >= 0 && f.address - 1 + c < 512) buf[f.address - 1 + c] = v; };
    if (light) {
      const get = (role) => { const c = f.channels.findIndex((ch) => ch.role === role); return c >= 0 ? buf[f.address - 1 + c] : undefined; };
      const dark = ['dimmer', 'red', 'green', 'blue', 'white'].every((r) => !get(r));
      if (dark) for (const r of ['dimmer', 'white']) put(r, 255);
      if (dark && get('white') === undefined) for (const r of ['red', 'green', 'blue']) put(r, 255);
    }
    put('pan', Math.floor(px)); put('panFine', Math.round((px % 1) * 255));
    put('tilt', Math.floor(py)); put('tiltFine', Math.round((py % 1) * 255));
  });
  return e.runOrder === 'SingleShot' && t > e.duration * (e.propagation === 'Serial' ? 2 : 1);
}

function efxXml(e, fixById) {
  const out = [`  <Function ID="${e.qlcFid}" Type="EFX" Name="${xmlEscape(e.name)}">`];
  for (const x of e.fixtures) {
    const f = fixById.get(x.id);
    if (!f || !f.channels.some((c) => c.role === 'pan' || c.role === 'tilt')) continue;
    out.push('   <Fixture>', `    <ID>${f.qlcId}</ID>`, '    <Head>0</Head>', '    <Mode>0</Mode>',
      `    <Direction>${x.direction}</Direction>`, `    <StartOffset>${x.startOffset}</StartOffset>`, '   </Fixture>');
  }
  out.push(`   <PropagationMode>${e.propagation}</PropagationMode>`,
    `   <Speed FadeIn="${e.fadeIn}" FadeOut="${e.fadeOut}" Duration="${e.duration}"/>`,
    `   <Direction>${e.direction}</Direction>`, `   <RunOrder>${e.runOrder}</RunOrder>`,
    `   <Algorithm>${e.algorithm}</Algorithm>`, `   <Width>${e.width}</Width>`, `   <Height>${e.height}</Height>`, `   <Rotation>${e.rotation}</Rotation>`,
    '   <Axis Name="X">', `    <Offset>${e.xOffset}</Offset>`, `    <Frequency>${e.xFreq}</Frequency>`, `    <Phase>${e.xPhase}</Phase>`, '   </Axis>',
    '   <Axis Name="Y">', `    <Offset>${e.yOffset}</Offset>`, `    <Frequency>${e.yFreq}</Frequency>`, `    <Phase>${e.yPhase}</Phase>`, '   </Axis>',
    '  </Function>');
  return out;
}

// ===================================================================== Generator: Lauflicht / Farbwechsel
/** Kanalwerte für eine Farbe (nur Helligkeits- und Farbkanäle, Rest null = nicht Teil der Szene) */
export function colorValues(f, hex, level = 255) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0;
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const hasRgb = f.channels.some((c) => ['red', 'green', 'blue'].includes(c.role));
  const white = Math.min(...rgb);
  const hasDimmer = f.channels.some((c) => c.role === 'dimmer');
  const k = level / 255;
  let wheelVal = null;
  const macroWheel = f.colorWheel?.some((s) => s.macro || s.keep);
  if (f.colorWheel && macroWheel && hasRgb) {
    // LED-Lampe mit Farbmakro: Farbe über die Farbkanäle mischen, Makro aus („Nothing“)
    const keep = f.colorWheel.find((s) => s.keep);
    wheelVal = keep ? keep.min : 0;
  } else if (f.colorWheel && f.channels.some((c) => c.role === 'colorWheel')) {
    let best = Infinity;
    for (const slot of f.colorWheel) {
      const m = parseInt(String(slot.color).replace('#', ''), 16) || 0;
      const d = Math.abs(((m >> 16) & 255) - rgb[0]) + Math.abs(((m >> 8) & 255) - rgb[1]) + Math.abs((m & 255) - rgb[2]);
      if (d < best) { best = d; wheelVal = Math.round((slot.min + slot.max) / 2); }
    }
  }
  return f.channels.map((c) => {
    switch (c.role) {
      case 'dimmer': return level;
      case 'red': return Math.round(rgb[0] * (hasDimmer ? 1 : k));
      case 'green': return Math.round(rgb[1] * (hasDimmer ? 1 : k));
      case 'blue': return Math.round(rgb[2] * (hasDimmer ? 1 : k));
      case 'white': return hasRgb ? (white > 240 ? Math.round(255 * (hasDimmer ? 1 : k)) : 0) : level;
      case 'amber': case 'uv': case 'lime': return 0;
      case 'cyan': return 255 - rgb[0]; case 'magenta': return 255 - rgb[1]; case 'yellow': return 255 - rgb[2];
      case 'strobe': return 0;
      case 'colorWheel': return wheelVal;
      case 'cct': return Math.round(255 * Math.max(0, Math.min(1, (rgb[2] - rgb[0]) / 255 * 0.5 + 0.5))); // warm (0) … kalt (255)
      default: return null;
    }
  });
}

export const GENERATORS = {
  chase: t('Lauflicht (ein Gerät nach dem anderen)'),
  colors: t('Farbwechsel (alle Geräte gemeinsam)'),
  alternate: t('Wechselblinken (gerade/ungerade)'),
  rainbow: t('Regenbogen-Lauf (Farben wandern über die Geräte)'),
};

/**
 * Erzeugt Szenen + Chaser.
 * @param {{kind, name, fixtures, colors: string[], hold, fade}} o
 * @returns {object[]} neue Funktionen (Szenen zuerst, Chaser zuletzt)
 */
export function generate(o) {
  const fx = o.fixtures;
  const colors = o.colors.length ? o.colors : ['#ffffff'];
  const scenes = [];
  const scene = (name, fn) => { const s = createScene(name); fx.forEach((f, i) => { s.values[f.id] = fn(f, i); }); scenes.push(s); return s; };
  const off = (f) => colorValues(f, '#000000', 0);
  if (o.kind === 'chase') {
    fx.forEach((on, k) => scene(`${o.name} ${k + 1}`, (f, i) => (i === k ? colorValues(f, colors[k % colors.length]) : off(f))));
  } else if (o.kind === 'colors') {
    colors.forEach((c, k) => scene(`${o.name} ${k + 1}`, (f) => colorValues(f, c)));
  } else if (o.kind === 'alternate') {
    [0, 1].forEach((p) => scene(`${o.name} ${p ? 'B' : 'A'}`, (f, i) => (i % 2 === p ? colorValues(f, colors[0]) : off(f))));
  } else { // rainbow
    const n = Math.max(colors.length, 2);
    for (let k = 0; k < n; k++) scene(`${o.name} ${k + 1}`, (f, i) => colorValues(f, colors[(i + k) % colors.length]));
  }
  const ch = createChaser(o.name);
  ch.steps = scenes.map((s) => ({ ...createStep(s.id, o.hold), fadeIn: o.fade }));
  return [...scenes, ch];
}

// ===================================================================== Virtual Console (Buttons in QLC+)
const VC_COLORS = { scene: 0xff2d4f7c, chaser: 0xff5b3a78, efx: 0xff2f6b4a };
/**
 * Virtual Console mit einem Button je Funktion, „Alles stoppen“, „Blackout“ und Submaster „Master“.
 * Erscheint auch in der Web-Oberfläche von QLC+. Die Bedienoberfläche (live.html) steuert QLC+ über diese Buttons,
 * weil nur dann der Master wirkt und QLC+ den Zustand je Button meldet (getWidgetStatus).
 * Fader aus den Layouts der Bedienoberfläche kommen dazu (opts.faders):
 *   { id, kind: 'playback', fn }          Helligkeit einer Szene/eines Chasers/Effekts (startet sie ab > 0, gemessen an QLC+ 4.12.6)
 *   { id, kind: 'level', fixtures: [...] } Helligkeit bestimmter Lampen (Dimmer-Kanäle; ohne Dimmer: Farbkanäle)
 * @returns {{lines: string[], map: {functions: Object<string, {widget:number, action:string}>, faders: Object<string, number>, stopAll:number, blackout:number, master:number}}}
 */
export function virtualConsoleXml(show, { faders = [] } = {}) {
  const fns = show.functions || [];
  const W = 130, H = 64, GAP = 8, COLS = 6;
  const appearance = (bg) => ['    <Appearance>', '     <FrameStyle>None</FrameStyle>', '     <ForegroundColor>4294967295</ForegroundColor>',
    `     <BackgroundColor>${bg ?? 'Default'}</BackgroundColor>`, '     <BackgroundImage>None</BackgroundImage>', '     <Font>Default</Font>', '    </Appearance>'];
  const out = [' <VirtualConsole>', '  <Frame Caption="">', '   <Appearance>', '    <FrameStyle>None</FrameStyle>', '    <ForegroundColor>Default</ForegroundColor>',
    '    <BackgroundColor>Default</BackgroundColor>', '    <BackgroundImage>None</BackgroundImage>', '    <Font>Default</Font>', '   </Appearance>'];
  let id = 0;
  const map = { functions: {}, faders: {}, stopAll: -1, blackout: -1, master: -1 };
  const button = (caption, x, y, inner, bg) => {
    out.push(`   <Button Caption="${xmlEscape(caption)}" ID="${id++}" Icon="">`,
      `    <WindowState Visible="False" X="${x}" Y="${y}" Width="${W}" Height="${H}"/>`, ...appearance(bg), ...inner, '   </Button>');
  };
  fns.forEach((f, k) => {
    const x = GAP + (k % COLS) * (W + GAP), y = GAP + Math.floor(k / COLS) * (H + GAP);
    map.functions[f.qlcFid] = { widget: id, action: f.liveAction === 'Flash' ? 'Flash' : 'Toggle' };
    button(f.name, x, y, [`    <Function ID="${f.qlcFid}"/>`, `    <Action>${f.liveAction === 'Flash' ? 'Flash' : 'Toggle'}</Action>`, '    <Intensity Adjust="False">100</Intensity>'], VC_COLORS[f.type]);
  });
  const rows = Math.ceil(fns.length / COLS);
  const yCtl = GAP + rows * (H + GAP) + GAP;
  map.stopAll = id;
  button('■ Alles stoppen', GAP, yCtl, ['    <Function ID="4294967295"/>', '    <Action>StopAll</Action>', '    <Intensity Adjust="False">100</Intensity>'], 0xff7a2020);
  map.blackout = id;
  button('Blackout', GAP + (W + GAP), yCtl, ['    <Function ID="4294967295"/>', '    <Action>Blackout</Action>', '    <Intensity Adjust="False">100</Intensity>'], 0xff202020);
  // Submaster: dimmt alle Funktionen, die über Buttons in diesem Rahmen laufen (0–255)
  map.master = id;
  out.push(`   <Slider Caption="Master" ID="${id++}" WidgetStyle="Slider" InvertedAppearance="false">`,
    `    <WindowState Visible="False" X="${GAP + COLS * (W + GAP)}" Y="${GAP}" Width="70" Height="${Math.max(240, rows * (H + GAP) + H)}"/>`, ...appearance(null),
    '    <SliderMode ValueDisplayStyle="Percentage">Submaster</SliderMode>', '    <Level LowLimit="0" HighLimit="255" Value="255"/>',
    '    <Playback>', '     <Function>4294967295</Function>', '    </Playback>', '   </Slider>');
  // Fader aus den Layouts (Reihe unter den Buttons)
  const byFn = new Map(fns.map((f) => [f.id, f]));
  const byFx = new Map(show.fixtures.map((f) => [f.id, f]));
  const INTENSITY = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime'];
  let fx = 0;
  for (const fd of faders) {
    let mode, level = '    <Level LowLimit="0" HighLimit="255" Value="0"/>', fid = 4294967295;
    if (fd.kind === 'playback') {
      const f = byFn.get(fd.fn); if (!f) continue;
      mode = 'Playback'; fid = f.qlcFid;
    } else {
      const ch = [];
      for (const id of fd.fixtures || []) {
        const f = byFx.get(id); if (!f) continue;
        let idx = f.channels.map((c, i) => (c.role === 'dimmer' ? i : -1)).filter((i) => i >= 0);
        if (!idx.length) idx = f.channels.map((c, i) => (INTENSITY.includes(c.role) ? i : -1)).filter((i) => i >= 0);
        for (const i of idx) ch.push(`     <Channel Fixture="${f.qlcId}">${i}</Channel>`);
      }
      if (!ch.length) continue;
      mode = 'Level'; level = ['    <Level LowLimit="0" HighLimit="255" Value="0">', ...ch, '    </Level>'].join('\n');
    }
    map.faders[fd.id] = id;
    out.push(`   <Slider Caption="${xmlEscape(fd.name || 'Fader')}" ID="${id++}" WidgetStyle="Slider" InvertedAppearance="false">`,
      `    <WindowState Visible="False" X="${GAP + fx * 78}" Y="${yCtl + H + GAP * 2}" Width="70" Height="240"/>`, ...appearance(null),
      `    <SliderMode ValueDisplayStyle="Percentage">${mode}</SliderMode>`, level,
      '    <Playback>', `     <Function>${fid}</Function>`, '    </Playback>', '   </Slider>');
    fx++;
  }
  out.push('  </Frame>', '  <Properties>', '   <Size Width="1920" Height="1080"/>', '   <GrandMaster ChannelMode="Intensity" ValueMode="Reduce" SliderMode="Normal"/>', '  </Properties>', ' </VirtualConsole>');
  return { lines: out, map };
}
