// LightDeck Console – gemeinsamer Kern: Schritte einer Sequenz erzeugen (Lauflicht, Aufbauen, Welle …) und Lampen ordnen.
// Neue Datei für LightDeck Console (Apache-2.0). Ohne DOM (Node-Test: lightdeck/tests/seqgen.test.mjs); Regeln wie colorcore.js
// (kein Objekt-Spread, kein async …), damit der Kern bei Bedarf auch im Server laufen kann.
//
// Ablauf: orderSlots() macht aus Lampen + Reihenfolge eine Liste von „Plätzen“ (je Platz eine oder mehrere Lampen, z. B. eine ganze
// Reihe des Rasters), frames() rechnet je Schritt für jeden Platz Farbe + Helligkeit, makeSteps() daraus die Kanalwerte.
import { colorValues as coreColorValues } from './colorcore.js';

/** Arten (Schlüssel); Texte und Zusatz-Einstellungen stehen in seqgen.js */
export const KIND_KEYS = ['chase', 'pingpong', 'width', 'multi', 'trail', 'build', 'unbuild', 'centerout', 'outcenter', 'colors', 'alternate', 'rainbow', 'pulse', 'wave'];
/** welche Art welche Zusatz-Einstellung nutzt */
export const KIND_PARAMS = { width: ['width'], multi: ['runners'], trail: ['trail'], rainbow: ['count'], pulse: ['count'], wave: ['count'] };
/** Arten ohne Farbauswahl */
export const NO_COLORS = ['rainbow'];

/** Rollen, die Helligkeit oder Farbe machen (aus = 0) */
export const LIGHT = ['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow'];
const NONE_RX = /^\s*(no\s*function|nothing|none|off|kein|keine|aus|ohne|no\s*(macro|effect|program|strobe))\b/i;

export function hsvHex(h) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i, q = 1 - f;
  const rgb = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6];
  return '#' + rgb.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

/** Shutter/Strobe offen: Bereich „offen“ aus der Definition, sonst 0 (außer dort steht „zu“) */
export function openShutterValue(f) {
  const map = f.strobeMap;
  if (map && map.length) {
    const open = map.find((c) => c.kind === 'open');
    if (open) return open.min;
    const zero = map.find((c) => c.min <= 0 && c.max >= 0);
    return zero && zero.kind === 'closed' ? null : 0;
  }
  return 0;
}

/** Wert „keine Funktion“ eines Kanals mit benannten Bereichen (Makros, Programme …), sonst null */
export function noFunctionValue(ch) {
  const cap = (ch.caps || []).find((c) => NONE_RX.test(c.name || ''));
  return cap ? cap.min : null;
}

// ---------------------------------------------------------------- Reihenfolge

/** Reihenfolgen: Schlüssel → nutzt das Raster der Gruppe (grid) bzw. die Position im Raum (room) */
export const ORDER_KEYS = ['group', 'rev', 'snake', 'cols', 'rowsets', 'colsets', 'diag', 'spiral', 'room', 'roomrev', 'front', 'back', 'center', 'own'];

/**
 * Lampen ordnen und zu Plätzen zusammenfassen.
 * @param {object[]} fixtures  Lampen (mit qlcId, x, z)
 * @param {string} how         Schlüssel aus ORDER_KEYS
 * @param {Array<number[]>|null} grid  Raster der Gruppe [[x, y, qlcId, Kopf], …] (Lampen ohne Platz kommen ans Ende)
 * @param {number[]} [own]     eigene Reihenfolge (qlcIds), nur für „own“; nicht genannte Lampen kommen ans Ende
 * @returns {object[][]} Plätze, je Platz die Lampen
 */
export function orderSlots(fixtures, how, grid, own) {
  const list = fixtures.slice();
  const single = (arr) => arr.map((f) => [f]);
  if (how === 'own') {
    const pos = new Map((own || []).map((id, i) => [id, i]));
    const idx = new Map(list.map((f, i) => [f, i]));
    list.sort((a, b) => (pos.has(a.qlcId) ? pos.get(a.qlcId) : 1e6 + idx.get(a)) - (pos.has(b.qlcId) ? pos.get(b.qlcId) : 1e6 + idx.get(b)));
    return single(list);
  }
  if (['room', 'roomrev', 'front', 'back', 'center'].includes(how)) {
    const X = (f) => f.x || 0, Z = (f) => f.z || 0;
    if (how === 'room' || how === 'roomrev') {
      list.sort((a, b) => X(a) - X(b) || Z(a) - Z(b));
      if (how === 'roomrev') list.reverse();
      return single(list);
    }
    if (how === 'front' || how === 'back') {
      // vorne = Publikum/Eingang (großes z), hinten = Bühnenrückwand/Altar (z = 0); gleiche Tiefe (±0,25 m) = ein Platz
      list.sort((a, b) => Z(b) - Z(a) || X(a) - X(b));
      if (how === 'back') list.reverse();
      return bands(list, Z, 0.25);
    }
    // Mitte → außen: nach Abstand von der Mitte (links/rechts); gleicher Abstand (±0,15 m) = ein Platz
    const xs = list.map(X), mid = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
    const D = (f) => Math.abs(X(f) - mid);
    list.sort((a, b) => D(a) - D(b) || X(a) - X(b));
    return bands(list, D, 0.15);
  }
  // Raster der Gruppe: je Lampe der erste Platz (Kopf 0 bzw. kleinste Zelle)
  const cell = new Map();
  for (const c of (grid || []).slice().sort((p, q) => p[1] - q[1] || p[0] - q[0])) if (!cell.has(c[2])) cell.set(c[2], [c[0], c[1]]);
  const inGrid = list.filter((f) => cell.has(f.qlcId)), rest = list.filter((f) => !cell.has(f.qlcId));
  const P = (f) => cell.get(f.qlcId);
  const byRow = (a, b) => P(a)[1] - P(b)[1] || P(a)[0] - P(b)[0];
  const byCol = (a, b) => P(a)[0] - P(b)[0] || P(a)[1] - P(b)[1];
  let slots;
  if (how === 'cols') slots = single(inGrid.sort(byCol));
  else if (how === 'snake') {
    // Schlangenlinie: jede zweite Reihe rückwärts
    const rows = groupBy(inGrid.sort(byRow), (f) => P(f)[1]);
    slots = single([].concat.apply([], rows.map((r, i) => (i % 2 ? r.slice().reverse() : r))));
  } else if (how === 'rowsets') slots = groupBy(inGrid.sort(byRow), (f) => P(f)[1]);
  else if (how === 'colsets') slots = groupBy(inGrid.sort(byCol), (f) => P(f)[0]);
  else if (how === 'diag') slots = groupBy(inGrid.sort((a, b) => (P(a)[0] + P(a)[1]) - (P(b)[0] + P(b)[1]) || P(a)[1] - P(b)[1]), (f) => P(f)[0] + P(f)[1]);
  else if (how === 'spiral') slots = single(spiral(inGrid, P));
  else slots = single(inGrid.sort(byRow));   // group / rev: zeilenweise
  slots = slots.concat(single(rest));
  if (how === 'rev') slots.reverse();
  return slots;
}

function groupBy(sorted, key) {
  const out = [];
  let last;
  for (const f of sorted) {
    const k = key(f);
    if (!out.length || k !== last) out.push([]);
    out[out.length - 1].push(f);
    last = k;
  }
  return out;
}
function bands(sorted, key, tol) {
  const out = [];
  let start = null;
  for (const f of sorted) {
    const k = key(f);
    if (!out.length || Math.abs(k - start) > tol) { out.push([]); start = k; }
    out[out.length - 1].push(f);
  }
  return out;
}
/** Spirale: äußerer Ring im Uhrzeigersinn (oben links → rechts → unten → links), dann der nächste Ring nach innen */
function spiral(fixtures, P) {
  if (!fixtures.length) return [];
  const xs = fixtures.map((f) => P(f)[0]), ys = fixtures.map((f) => P(f)[1]);
  const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  const ring = (f) => { const p = P(f); return Math.min(p[0] - x0, x1 - p[0], p[1] - y0, y1 - p[1]); };
  // Position entlang des Rings: obere Kante, rechte Kante, untere Kante (rückwärts), linke Kante (aufwärts)
  const along = (f) => {
    const p = P(f), r = ring(f), l = x0 + r, rt = x1 - r, t = y0 + r, b = y1 - r, w = rt - l, h = b - t;
    if (p[1] === t) return p[0] - l;
    if (p[0] === rt) return w + (p[1] - t);
    if (p[1] === b) return w + h + (rt - p[0]);
    return 2 * w + h + (b - p[1]);
  };
  return fixtures.slice().sort((a, b) => ring(a) - ring(b) || along(a) - along(b));
}

// ---------------------------------------------------------------- Arten

/**
 * Bilder je Schritt: für jeden Platz [Farbe, Helligkeit 0–1] oder null (aus).
 * @param {{ kind: string, colors: string[], count?: number, width?: number, runners?: number, trail?: number }} o
 * @param {number} S  Anzahl der Plätze
 */
export function frames(o, S) {
  const colors = o.colors && o.colors.length ? o.colors : ['#ffffff'];
  const nc = colors.length, col = (i) => colors[((i % nc) + nc) % nc];
  const out = [];
  const mod = (i) => ((i % S) + S) % S;
  const blank = () => new Array(S).fill(null);
  const steps = Math.max(2, Math.min(120, Math.round(o.count || 12)));
  if (!S) return out;
  if (o.kind === 'chase') for (let k = 0; k < S; k++) { const f = blank(); f[k] = [col(k), 1]; out.push(f); }
  else if (o.kind === 'pingpong') {
    // vor und zurück, ohne die Enden doppelt (0 1 2 3 2 1 | 0 1 …)
    const seq = [];
    for (let k = 0; k < S; k++) seq.push(k);
    for (let k = S - 2; k > 0; k--) seq.push(k);
    seq.forEach((i, k) => { const f = blank(); f[i] = [col(k), 1]; out.push(f); });
  } else if (o.kind === 'width') {
    const w = Math.max(1, Math.min(S, Math.round(o.width || 2)));
    for (let k = 0; k < S; k++) { const f = blank(); for (let j = 0; j < w; j++) f[mod(k + j)] = [col(k), 1]; out.push(f); }
  } else if (o.kind === 'multi') {
    const n = Math.max(1, Math.min(S, Math.round(o.runners || 2)));
    const starts = [];
    for (let j = 0; j < n; j++) starts.push(Math.round(j * S / n));
    const len = S % n === 0 ? S / n : S;
    for (let k = 0; k < len; k++) { const f = blank(); starts.forEach((s0, j) => { f[mod(s0 + k)] = [col(j), 1]; }); out.push(f); }
  } else if (o.kind === 'trail') {
    const L = Math.max(1, Math.min(S - 1 || 1, Math.round(o.trail || 3)));
    for (let k = 0; k < S; k++) {
      const f = blank();
      for (let d = L; d >= 1; d--) f[mod(k - d)] = [col(k), 1 - d / (L + 1)];
      f[k] = [col(k), 1];
      out.push(f);
    }
  } else if (o.kind === 'build') for (let k = 0; k < S; k++) out.push(blank().map((_, i) => (i <= k ? [col(i), 1] : null)));
  else if (o.kind === 'unbuild') for (let k = 0; k < S; k++) out.push(blank().map((_, i) => (i >= k ? [col(i), 1] : null)));
  else if (o.kind === 'centerout' || o.kind === 'outcenter') {
    // Paare (i, S-1-i) gemeinsam; Mitte → außen beginnt beim innersten Paar
    const m = Math.ceil(S / 2);
    for (let k = 0; k < m; k++) {
      const j = o.kind === 'centerout' ? m - 1 - k : k, f = blank();
      f[j] = [col(k), 1]; f[S - 1 - j] = [col(k), 1];
      out.push(f);
    }
  } else if (o.kind === 'colors') for (const c of colors) out.push(blank().map(() => [c, 1]));
  else if (o.kind === 'alternate') for (const p of [0, 1]) out.push(blank().map((_, i) => (i % 2 === p ? [col(p), 1] : null)));
  else if (o.kind === 'pulse') {
    // alle gemeinsam: hell → dunkel → hell, weich über die Schritte
    for (let k = 0; k < steps; k++) { const lv = (1 + Math.cos(2 * Math.PI * k / steps)) / 2; out.push(blank().map((_, i) => [col(i), lv])); }
  } else if (o.kind === 'wave') {
    for (let k = 0; k < steps; k++) out.push(blank().map((_, i) => [col(i), (1 + Math.cos(2 * Math.PI * (i / S - k / steps))) / 2]));
  } else {   // Regenbogen-Lauf: ein ganzer Regenbogen über alle Plätze
    for (let k = 0; k < steps; k++) out.push(blank().map((_, i) => [hsvHex(i / S - k / steps), 1]));
  }
  return out;
}

/**
 * Schritte berechnen.
 * @param {{ kind: string, slots: object[][], all?: object[], colors: string[], count?: number, width?: number, runners?: number,
 *   trail?: number, fadeIn: number, hold: number|null, base: number[][], othersOff: boolean, level?: number, note?: string,
 *   colorValues?: Function }} o
 *   slots: Plätze aus orderSlots; all: alle bekannten Lampen der Sequenz (für „übrige aus“); base: Werte-Vorlage [[Lampe, Kanal, Wert]]
 * @returns {{ note: string, fadeIn: number, hold: number|null, values: number[][] }[]}
 */
export function makeSteps(o) {
  const cv = o.colorValues || coreColorValues;
  const level = o.level ?? 255;
  const byId = new Map();
  for (const f of (o.all || []).concat([].concat.apply([], o.slots))) byId.set(f.qlcId, f);
  // Kanäle, die nicht zur Helligkeit gehören, aber eine Lampe dunkel halten können: Shutter zu, Makro/Programm läuft
  const neutral = (f, ch) => {
    const c = f.channels[ch];
    if (!c) return null;
    if (c.role === 'strobe') return openShutterValue(f);
    if (c.role === 'other' || c.role === 'colorWheel' || c.role === 'cct') return noFunctionValue(c);
    return null;
  };
  const fr = frames(o, o.slots.length);
  return fr.map((frame, k) => {
    const vals = new Map();   // Lampe → Kanal → Wert
    frame.forEach((cell, i) => {
      for (const f of o.slots[i]) vals.set(f.qlcId, cell ? cv(f, cell[0], Math.round(level * cell[1])) : null);
    });
    const values = o.base.map((v) => {
      const f = byId.get(v[0]);
      if (!f) return [v[0], v[1], o.othersOff ? 0 : v[2]];   // unbekannte Lampe: wie früher
      const role = f.channels[v[1]] ? f.channels[v[1]].role : 'other';
      const lit = vals.get(v[0]);
      if (vals.has(v[0]) && lit) {
        const x = lit[v[1]];
        // Farbtemperatur als Programm-Kanal (benannte Stufen mit „Nothing“): aus, sonst mischen Warm-/Kaltweiß nicht selbst
        if (role === 'cct' && noFunctionValue(f.channels[v[1]]) !== null) return [v[0], v[1], noFunctionValue(f.channels[v[1]])];
        if (x !== null && x !== undefined && role !== 'strobe') return [v[0], v[1], x];
        const n = neutral(f, v[1]);
        return [v[0], v[1], n !== null ? n : v[2]];
      }
      // aus (in diesem Schritt) oder nicht gewählt und „übrige aus“: Helligkeit/Farbe 0, Shutter offen, Makros aus, Rest bleibt
      if (!vals.has(v[0]) && !o.othersOff) return [v[0], v[1], v[2]];
      if (LIGHT.includes(role)) return [v[0], v[1], 0];
      const n = neutral(f, v[1]);
      return [v[0], v[1], n !== null ? n : v[2]];
    });
    return { note: `${o.note || ''} ${k + 1}`.trim(), fadeIn: o.fadeIn, hold: o.hold, values };
  });
}
