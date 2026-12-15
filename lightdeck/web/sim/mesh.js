// LightDeck Console – eigene 3D-Modelle im Raum (Apache-2.0, neue Datei).
// Wavefront-.obj einlesen (nur v und f; Vielecke werden aufgefächert, negative Indizes erlaubt, Normalen/UV/Material ignoriert),
// auf eine handliche Größe bringen und kompakt speichern. Gespeichert wird im Raum (venue.meshes):
//   { id, name, n: Eckpunkte, t: Dreiecke, size: [Breite, Höhe, Tiefe] in m bei Maßstab 1,
//     v: Base64 von Int16 (little endian, Millimeter, x y z je Eckpunkt), f: Base64 von Uint16 (3 Indizes je Dreieck) }
// Ein Objekt vom Typ 'model' im Raum zeigt mit „mesh“ auf ein Modell, dazu rot (Grad um die Hochachse) und scale.
// Das Modell steht mit der Unterseite auf y = 0, Mitte der Grundfläche in (0, 0); größte Kante = DEFAULT_SIZE m.
import { t } from '../js/i18n.js';

export const MAX_TRIS = 5000;              // mehr Dreiecke werden vereinfacht (Eckpunkte zusammengelegt)
export const MAX_BYTES = 3 * 1024 * 1024;  // größte .obj-Datei
export const DEFAULT_SIZE = 2;             // größte Kante nach dem Einlesen (m)

let seq = 1;
export const newMeshId = () => 'me' + Date.now().toString(36) + (seq++);

/**
 * .obj-Text lesen.
 * @returns {{ pos: number[], tris: number[] }} Eckpunkte (x, y, z hintereinander) und Dreiecke (Indizes ab 0)
 */
export function parseObj(text) {
  const pos = [], tris = [];
  const lines = String(text).split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    let line = lines[li];
    while (line.endsWith('\\') && li + 1 < lines.length) line = line.slice(0, -1) + ' ' + lines[++li];   // Fortsetzungszeilen
    const s = line.trim();
    if (s.startsWith('v ') || s.startsWith('v\t')) {
      const p = s.split(/\s+/);
      const x = +p[1], y = +p[2], z = +p[3];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) throw new Error(t('Ungültiger Eckpunkt in Zeile {n}', { n: li + 1 }));
      pos.push(x, y, z);
    } else if (s.startsWith('f ') || s.startsWith('f\t')) {
      const nv = pos.length / 3;
      const idx = s.split(/\s+/).slice(1).filter(Boolean).map((w) => {
        const i = parseInt(w, 10);   // „7/2/3“, „7//3“ → 7
        if (!Number.isFinite(i) || i === 0) return NaN;
        return i < 0 ? nv + i : i - 1;
      });
      if (idx.length < 3 || idx.some((i) => !(i >= 0 && i < nv))) throw new Error(t('Ungültige Fläche in Zeile {n}', { n: li + 1 }));
      for (let k = 1; k + 1 < idx.length; k++) tris.push(idx[0], idx[k], idx[k + 1]);   // Vieleck auffächern
    }
  }
  if (!pos.length) throw new Error(t('Die Datei enthält keine Eckpunkte (v) – ist es eine Wavefront-.obj?'));
  if (!tris.length) throw new Error(t('Die Datei enthält keine Flächen (f) – nur Punkte oder Linien lassen sich nicht darstellen.'));
  return { pos, tris };
}

/** Eckpunkte in Zellen der Kantenlänge „cell“ zusammenlegen; entartete und doppelte Dreiecke fallen weg */
function cluster(pos, tris, cell) {
  const map = new Map(), sum = [], cnt = [], remap = new Int32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const key = cell > 0 ? `${Math.round(pos[i * 3] / cell)},${Math.round(pos[i * 3 + 1] / cell)},${Math.round(pos[i * 3 + 2] / cell)}`
      : `${pos[i * 3]},${pos[i * 3 + 1]},${pos[i * 3 + 2]}`;
    let j = map.get(key);
    if (j === undefined) { j = cnt.length; map.set(key, j); sum.push(0, 0, 0); cnt.push(0); }
    sum[j * 3] += pos[i * 3]; sum[j * 3 + 1] += pos[i * 3 + 1]; sum[j * 3 + 2] += pos[i * 3 + 2]; cnt[j]++;
    remap[i] = j;
  }
  const np = sum.map((v, k) => v / cnt[Math.floor(k / 3)]);
  const out = [], seen = new Set();
  for (let k = 0; k < tris.length; k += 3) {
    const a = remap[tris[k]], b = remap[tris[k + 1]], c = remap[tris[k + 2]];
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((x, y) => x - y).join(',') + (a < b ? '+' : '-');
    if (seen.has(key)) continue;
    seen.add(key); out.push(a, b, c);
  }
  // nicht mehr benutzte Eckpunkte entfernen
  const used = new Int32Array(cnt.length).fill(-1), fp = [];
  for (let k = 0; k < out.length; k++) {
    const i = out[k];
    if (used[i] < 0) { used[i] = fp.length / 3; fp.push(np[i * 3], np[i * 3 + 1], np[i * 3 + 2]); }
    out[k] = used[i];
  }
  return { pos: fp, tris: out };
}

/** Grenzen [min x, min y, min z, max x, max y, max z] */
function bbox(pos) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], pos[i + k]); b[k + 3] = Math.max(b[k + 3], pos[i + k]); }
  return b;
}

/** Unterseite auf y = 0, Grundfläche mittig, größte Kante = size (m); auf Millimeter runden */
function normalize(pos, size) {
  const b = bbox(pos), ext = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
  if (!(ext > 0) || !Number.isFinite(ext)) throw new Error(t('Das Modell hat keine Ausdehnung.'));
  const k = size / ext, cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2;
  const out = new Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = Math.round((pos[i] - cx) * k * 1000) / 1000;
    out[i + 1] = Math.round((pos[i + 1] - b[1]) * k * 1000) / 1000;
    out[i + 2] = Math.round((pos[i + 2] - cz) * k * 1000) / 1000;
  }
  return out;
}

/** Z-oben → Y-oben: 90° um die X-Achse kippen (x, y, z) → (x, z, −y); back = zurück (x, y, z) → (x, −z, y) */
function tilt(pos, back = false) {
  const out = new Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = pos[i];
    if (back) { out[i + 1] = -pos[i + 2]; out[i + 2] = pos[i + 1]; } else { out[i + 1] = pos[i + 2]; out[i + 2] = -pos[i + 1]; }
  }
  return out;
}

// ---------------------------------------------------------------- Base64 (Browser und Node)
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(str) {
  const s = atob(str), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

/** Eckpunkte (m) und Dreiecke in die gespeicherte Form bringen */
export function encodeMesh(pos, tris, { id = newMeshId(), name = '' } = {}) {
  const n = pos.length / 3;
  if (n > 65535) throw new Error(t('Das Modell hat zu viele Eckpunkte.'));
  const vb = new DataView(new ArrayBuffer(pos.length * 2));
  for (let i = 0; i < pos.length; i++) vb.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(pos[i] * 1000))), true);
  const fb = new DataView(new ArrayBuffer(tris.length * 2));
  for (let i = 0; i < tris.length; i++) fb.setUint16(i * 2, tris[i], true);
  const b = bbox(pos);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { id, name, n, t: tris.length / 3, size: [r3(b[3] - b[0]), r3(b[4] - b[1]), r3(b[5] - b[2])],
    v: toB64(new Uint8Array(vb.buffer)), f: toB64(new Uint8Array(fb.buffer)) };
}

const decoded = new WeakMap();
/** gespeichertes Modell → { pos: Float32Array (m), idx: Uint16Array } (zwischengespeichert); null bei kaputten Daten */
export function decodeMesh(mesh) {
  if (!mesh || typeof mesh.v !== 'string' || typeof mesh.f !== 'string') return null;
  let d = decoded.get(mesh);
  if (d && d.v === mesh.v && d.f === mesh.f) return d;
  try {
    const vb = fromB64(mesh.v), fb = fromB64(mesh.f);
    const vd = new DataView(vb.buffer), fd = new DataView(fb.buffer);
    const pos = new Float32Array(vb.length >> 1), idx = new Uint16Array(fb.length >> 1);
    for (let i = 0; i < pos.length; i++) pos[i] = vd.getInt16(i * 2, true) / 1000;
    for (let i = 0; i < idx.length; i++) idx[i] = fd.getUint16(i * 2, true);
    const n = pos.length / 3;
    if (idx.length % 3 || pos.length % 3 || idx.some((i) => i >= n)) return null;
    d = { v: mesh.v, f: mesh.f, pos, idx };
    decoded.set(mesh, d);
    return d;
  } catch { return null; }
}

/** gültiges gespeichertes Modell? (beim Laden des Raums) */
export const isMesh = (m) => !!m && typeof m.id === 'string' && typeof m.v === 'string' && typeof m.f === 'string';

/**
 * .obj-Text → gespeichertes Modell.
 * @param {{zUp?: boolean, name?: string, size?: number}} opts zUp: Datei ist „Z oben“ (viele CAD-/Blender-Exporte) → kippen
 * @returns {{ mesh: object, from: number }} from = Dreiecke vor dem Vereinfachen
 */
export function meshFromObj(text, { zUp = false, name = '', size = DEFAULT_SIZE } = {}) {
  if (String(text).length > MAX_BYTES) throw new Error(t('Die Datei ist zu groß (höchstens {mb} MB).', { mb: MAX_BYTES / 1024 / 1024 }));
  let { pos, tris } = parseObj(text);
  if (zUp) pos = tilt(pos);
  pos = normalize(pos, size);
  const from = tris.length / 3;
  let m = cluster(pos, tris, 0);   // gleiche Eckpunkte zusammenlegen
  // zu viele Dreiecke: Raster immer gröber, bis es passt
  for (let cell = size / 512; m.tris.length / 3 > MAX_TRIS; cell *= 1.4) {
    if (cell > size / 6) throw new Error(t('Das Modell hat {n} Dreiecke und lässt sich nicht auf {max} vereinfachen. Bitte vorher im 3D-Programm verkleinern (z. B. Blender: „Decimate“).', { n: from, max: MAX_TRIS }));
    m = cluster(pos, tris, cell);
  }
  if (!m.tris.length) throw new Error(t('Das Modell hat keine sichtbaren Flächen.'));
  // nach innen gekehrte Modelle (Rauminhalt negativ) umdrehen, damit die Außenseiten sichtbar sind
  let vol = 0;
  for (let k = 0; k < m.tris.length; k += 3) {
    const [a, b, c] = [m.tris[k] * 3, m.tris[k + 1] * 3, m.tris[k + 2] * 3], p = m.pos;
    vol += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  if (vol < 0) for (let k = 0; k < m.tris.length; k += 3) [m.tris[k + 1], m.tris[k + 2]] = [m.tris[k + 2], m.tris[k + 1]];
  const mesh = encodeMesh(normalize(m.pos, size), m.tris, { name });
  if (zUp) mesh.zUp = true;
  return { mesh, from };
}

/**
 * Modell um 90° kippen (Z-oben ↔ Y-oben), Größe bleibt; gibt ein neues gespeichertes Modell mit gleicher ID zurück.
 * Abwechselnd hin und zurück (zUp merkt die Richtung), zweimal drücken = wie vorher.
 */
export function tiltMesh(mesh) {
  const d = decodeMesh(mesh); if (!d) return mesh;
  const pos = tilt(Array.from(d.pos), !!mesh.zUp);
  const ext = Math.max(...(mesh.size || [DEFAULT_SIZE])) || DEFAULT_SIZE;
  const out = encodeMesh(normalize(pos, ext), Array.from(d.idx), { id: mesh.id, name: mesh.name });
  if (!mesh.zUp) out.zUp = true;
  return out;
}

/**
 * Außenmaße eines Modell-Objekts aus Maßstab und Drehung: w/d = achsparalleles Rechteck um die gedrehte Grundfläche, h = Höhe.
 * (Dreht man um 90°, tauschen w und d genau – passt zu rotate90.)
 */
export function fitModel(o, mesh) {
  const s = mesh?.size || [1, 1, 1], k = Math.max(0.01, +o.scale || 1);
  const a = ((+o.rot || 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
  const r2 = (v) => Math.round(v * 1000) / 1000;
  o.w = r2((c * s[0] + sn * s[2]) * k); o.d = r2((sn * s[0] + c * s[2]) * k); o.h = r2(s[1] * k);
  return o;
}
