// LightDeck Console – Farbe aus Kamera oder Bild messen (gemeinsamer Kern, ohne DOM, auch in Node testbar).
// Neue Datei für LightDeck Console (Apache-2.0). Benutzt von js/colorpick.js (Farbauswahl › Kamera / Bild):
//   1. averageRegion: Mittelwert eines kleinen Bereichs (z. B. 15 × 15 Pixel um das Fadenkreuz) – Rauschen und Muster mitteln sich weg.
//   2. emaRgb: zeitlich glätten (Kamera, je Bild), damit die Lampen nicht flackern.
//   3. normalizeColor: aus „Kamerafarbe“ eine Lichtfarbe machen – Helligkeit voll, Sättigung angehoben (ein roter Pullover im
//      Zimmerlicht misst etwa 150/50/55 und soll auf der Bühne klar rot leuchten), Graues/Weißes bleibt weiß, sehr Dunkles = aus.
//      raw: Farbe unverändert übernehmen („Originalfarbe“).

/** Seitenlänge des Messbereichs in Pixeln (Kamera: im Videobild; Bild: im verkleinerten Bild) */
export const SAMPLE_SIZE = 15;
/** größte Kantenlänge eines gewählten Fotos (Speicher auf dem Handy: 1600 × 1200 × 4 Byte ≈ 7,7 MB) */
export const MAX_IMAGE = 1600;
/** Schwellen: darunter gilt eine Farbe als schwarz (Helligkeit) bzw. als Weiß/Grau (Sättigung) */
export const BLACK_V = 0.1;
export const GREY_S = 0.15;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Mittelwert eines Quadrats (Seitenlänge size, Mitte cx/cy) in RGBA-Pixeldaten (ImageData.data), am Rand abgeschnitten.
 * Durchsichtige Pixel zählen nach ihrer Deckkraft (ein PNG mit Loch misst sonst schwarz). Ergebnis [r, g, b] als Kommazahlen.
 * @param {Uint8ClampedArray|number[]} data  @param {number} width  @param {number} height
 */
export function averageRegion(data, width, height, cx, cy, size = SAMPLE_SIZE) {
  const h = Math.floor(size / 2);
  const x0 = clamp(Math.round(cx) - h, 0, width - 1), x1 = clamp(Math.round(cx) - h + size - 1, 0, width - 1);
  const y0 = clamp(Math.round(cy) - h, 0, height - 1), y1 = clamp(Math.round(cy) - h + size - 1, 0, height - 1);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * width + x) * 4, a = data[i + 3] / 255;
      r += data[i] * a; g += data[i + 1] * a; b += data[i + 2] * a; n += a;
    }
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}

/** zeitlich glätten (exponentieller gleitender Mittelwert): alpha = Anteil des neuen Werts (0..1); ohne Vorwert der neue */
export function emaRgb(prev, next, alpha = 0.3) {
  if (!prev) return next.slice();
  const a = clamp(alpha, 0, 1);
  return prev.map((p, i) => p + (next[i] - p) * a);
}

export function rgbToHsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
export function hsvToRgb(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}
export const rgbToHex = (rgb) => '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

/**
 * Gemessene Farbe → Lichtfarbe.
 * - sehr dunkel (Helligkeit < BLACK_V): schwarz (Lampen aus) – im Dunkeln hat die Kamera keinen verlässlichen Farbton
 * - fast grau (Sättigung < GREY_S): Weiß mit dem leichten Farbstich (warmes Licht auf der weißen Wand = Warmweiß)
 * - sonst: Sättigung oberhalb von GREY_S × 2,2 (gedeckelt bei 1), Farbton bleibt
 * - Helligkeit immer voll – wie hell, regelt der Helligkeitsregler der Lampen
 * @param {number[]} rgb  @param {{raw?: boolean}} [o]  raw: unverändert (nur gerundet)
 * @returns {number[]} [r, g, b] ganzzahlig
 */
export function normalizeColor(rgb, { raw = false } = {}) {
  if (raw) return rgb.map((v) => clamp(Math.round(v), 0, 255));
  const [h, s, v] = rgbToHsv(rgb);
  if (v < BLACK_V) return [0, 0, 0];
  const s2 = s < GREY_S ? s : Math.min(1, GREY_S + (s - GREY_S) * 2.2);
  return hsvToRgb(h, s2, 1).map((x) => clamp(Math.round(x), 0, 255));
}

/** Zielgröße eines Bildes (Seitenverhältnis bleibt, längste Kante höchstens max, nie vergrößert) */
export function fitSize(w, h, max = MAX_IMAGE) {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
