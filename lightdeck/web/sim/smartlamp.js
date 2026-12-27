// LightDeck Console – Smart-Home-Lampen im Raumbild: Bauform (Birne, Leiste, Gradient-Leiste, Spot, Tischlampe, Play-Leiste) und
// Abstrahlung (Winkel, Richtung, Reichweite). Neue Datei für LightDeck Console (Apache-2.0).
//
// Anders als Bühnenscheinwerfer (Lichtkegel bis zur nächsten Wand) leuchten Smart-Home-Lampen nur ihre Umgebung aus: Licht reicht
// höchstens `range` Meter weit und wird zum Rand hin schwächer. Auf einer Fläche im Abstand t entsteht ein Lichtfleck mit dem
// Radius √(range² − t²) (alle Punkte der Fläche, die noch in Reichweite sind), Helligkeit (1 − t/range)^1,5.
// Reine Funktionen (ohne DOM) – getestet in lightdeck/tests/smartlamp.test.mjs.
import { headCount } from './fixtures.js';

/** Bauformen in der Reihenfolge der Auswahl */
export const SHAPES = ['bulb', 'strip', 'gradient', 'spot', 'table', 'bar'];
/** Vorgaben je Bauform: Abstrahlwinkel (°), Reichweite (m), Länge (m, Leisten) */
export const SHAPE_DEFAULTS = {
  bulb: { beamAngle: 300, range: 4, length: 0 },         // E27-Birne: fast rundum, nach hinten (Fassung) dunkel
  strip: { beamAngle: 120, range: 1.5, length: 2 },      // LED-Leiste: breit und flach zu einer Seite, kurze Reichweite
  gradient: { beamAngle: 120, range: 1.5, length: 2 },   // wie Leiste, Farbe je Abschnitt
  spot: { beamAngle: 40, range: 6, length: 0 },          // Spot (GU10): enger Kegel, weiter
  table: { beamAngle: 160, range: 2.5, length: 0 },      // Tischlampe mit Schirm: vor allem nach unten
  bar: { beamAngle: 110, range: 2, length: 0.25 },       // Play-Leiste: kurz, zur Wand
};
const LONG = new Set(['strip', 'gradient', 'bar']);
export const isLong = (shape) => LONG.has(shape);

/** Smart-Home-Lampe? (Bauform gesetzt, Hue-Zuordnung, Gerätetyp für den Ausgang „Smart Home“) */
export function isSmart(f) {
  if (!f) return false;
  if (SHAPES.includes(f.shape) || f.smartMapped) return true;
  const q = f.qxf || {};
  if (q.connector === 'Smart Home' || q.manufacturer === 'Philips Hue') return true;
  return q.manufacturer === 'LightDeck' && /^Smart-Home/.test(q.model || '');
}

/** Bauform ohne eigene Angabe: erkannte (Hue), sonst aus Modellname und Gerätetyp */
export function defaultShape(f) {
  const multi = headCount(f) > 1;
  let s = SHAPES.includes(f.smartShape) ? f.smartShape : '';
  if (!s) {
    const q = f.qxf || {}, name = `${q.model || ''} ${q.type || ''}`;
    if (/gradient/i.test(name)) s = 'gradient';
    else if (/play/i.test(q.model || '')) s = 'bar';
    else if (/leiste|strip|LED Bar/i.test(name)) s = 'strip';
    else if (/spot/i.test(q.model || '')) s = 'spot';
    else if (/tisch|table/i.test(q.model || '')) s = 'table';
    else s = 'bulb';
  }
  if (s === 'strip' && multi) s = 'gradient';
  return s;
}

/**
 * Darstellung einer Smart-Home-Lampe oder null (keine Smart-Home-Lampe).
 * @returns {{shape: string, beamAngle: number, range: number, length: number, rotation: number}|null}
 */
export function smartLook(f) {
  if (!isSmart(f)) return null;
  const shape = SHAPES.includes(f.shape) ? f.shape : defaultShape(f);
  const d = SHAPE_DEFAULTS[shape];
  // Abstrahlwinkel: eigener Wert an der Lampe, sonst der des Smart-Home-Gerätetyps (Lens), sonst die Vorgabe der Bauform
  // (ältere allgemeine Lampe mit Lens 180°, von Hand gewählte Bauform)
  const own = !!f.defOptics && Number.isFinite(f.beamAngle) && f.beamAngle !== f.defOptics.beamAngle;
  let beamAngle = d.beamAngle;
  if (own) beamAngle = f.beamAngle;
  else if (!SHAPES.includes(f.shape) && f.qxf?.connector === 'Smart Home' && Number.isFinite(f.beamAngle)) beamAngle = f.beamAngle;
  const range = Number.isFinite(f.range) && f.range > 0 ? f.range : d.range;
  const length = isLong(shape) ? (Number.isFinite(f.length) && f.length > 0 ? f.length : (f.defLength > 0.15 ? f.defLength : d.length)) : 0;
  return { shape, beamAngle: clamp(beamAngle, 5, 360), range: clamp(range, 0.2, 30), length: clamp(length, 0, 20), rotation: Number(f.rotation) || 0 };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Helligkeit in der Entfernung t (0 … 1, außerhalb der Reichweite 0) */
export function falloff(t, range) {
  if (!(range > 0) || t >= range) return 0;
  return Math.pow(1 - Math.max(0, t) / range, 1.5);
}

/** Radius des Lichtflecks auf einer Fläche im Abstand t (Kugel der Reichweite geschnitten mit der Fläche); 0 = nicht erreicht */
export function poolRadius(t, range) {
  return t >= range ? 0 : Math.sqrt(Math.max(0, range * range - t * t));
}

/**
 * Radius des Lichtflecks für eine Lampe mit Abstrahlwinkel: höchstens die Reichweite (√(range² − t²)), bei Winkeln unter 180° auch
 * höchstens der Kegel (t · tan(Winkel/2), mindestens minR) – eine Leiste dicht vor der Wand macht dort schmale Farbflecken
 */
export function spotRadius(t, range, beamAngle, minR = 0.15) {
  const r = poolRadius(t, range);
  if (beamAngle >= 180 || r <= 0) return r;
  return Math.min(r, Math.max(minR, t * Math.tan((beamAngle / 2) * Math.PI / 180)));
}

/** liegt die Richtung d (Einheitsvektor) im Abstrahlwinkel um die Hauptrichtung dir? */
export function inBeam(d, dir, beamAngle) {
  if (beamAngle >= 359) return true;
  const half = (beamAngle / 2) * Math.PI / 180;
  return d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2] >= Math.cos(half) - 1e-9;
}

/**
 * Richtung der Leiste (Einheitsvektor) – waagerecht nach Drehung (° um die Senkrechte, 0 = entlang X),
 * senkrecht zur Abstrahlrichtung dir gemacht (die Leiste strahlt quer zu ihrer Länge)
 */
export function stripAxis(rotation, dir) {
  const r = (rotation || 0) * Math.PI / 180;
  let a = [Math.cos(r), 0, Math.sin(r)];
  const k = a[0] * dir[0] + a[1] * dir[1] + a[2] * dir[2];
  a = [a[0] - dir[0] * k, a[1] - dir[1] * k, a[2] - dir[2] * k];
  let l = Math.hypot(a[0], a[1], a[2]);
  if (l < 0.1) { a = [-dir[2], 0, dir[0]]; l = Math.hypot(a[0], a[2]) || 1; if (l < 1e-6) { a = [1, 0, 0]; l = 1; } }
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * Lichtpunkte einer Lampe: Birne/Spot/Tischlampe einer, Leisten mehrere entlang der Länge (je etwa 35 cm, mindestens einer je Kopf).
 * @returns {{p: number[], head: number, share: number}[]}  head: Index in den Köpfen (Farbe), share: Anteil an der Helligkeit
 */
export function emitters(pos, look, heads, dir) {
  if (!isLong(look.shape) || look.length <= 0) return [{ p: pos, head: 0, share: 1 }];
  const axis = stripAxis(look.rotation, dir);
  const n = Math.min(32, Math.max(heads, Math.round(look.length / 0.35), 1));
  const out = [];
  for (let k = 0; k < n; k++) {
    const off = ((k + 0.5) / n - 0.5) * look.length;
    out.push({ p: [pos[0] + axis[0] * off, pos[1] + axis[1] * off, pos[2] + axis[2] * off], head: Math.min(heads - 1, Math.floor((k * heads) / n)), share: 1 / n });
  }
  return out;
}

/** Enden einer Leiste [p0, p1] (für Körper, Anfasser zum Drehen) */
export function stripEnds(pos, look, dir) {
  const a = stripAxis(look.rotation, dir), h = look.length / 2;
  return [[pos[0] - a[0] * h, pos[1] - a[1] * h, pos[2] - a[2] * h], [pos[0] + a[0] * h, pos[1] + a[1] * h, pos[2] + a[2] * h]];
}

/**
 * Leiste drehen (° um die Senkrechte, 0–359): ein Zielpunkt dreht um die Mitte der Lampe mit – so strahlt eine Leiste an der Wand
 * nach dem Drehen weiter von sich weg (z. B. zur Nachbarwand) statt seitlich an ihr entlang
 */
export function setRotation(f, deg) {
  const to = ((Math.round(Number(deg) || 0) % 360) + 360) % 360;
  const delta = ((to - (Number(f.rotation) || 0)) * Math.PI) / 180;
  if (f.target && delta) {
    const dx = f.target.x - f.x, dz = f.target.z - f.z, c = Math.cos(delta), s = Math.sin(delta);
    f.target = { ...f.target, x: Math.round((f.x + dx * c - dz * s) * 1000) / 1000, z: Math.round((f.z + dx * s + dz * c) * 1000) / 1000 };
  }
  f.rotation = to;
}
