// Offline-Test (Node, ohne Server): Farbe aus Kamera/Bild messen (web/js/core/colorsample.js) – Mittelwert eines Bereichs,
// zeitliche Glättung, Ausgleich (Sättigung/Helligkeit) für Rot, Blau, Hautton, Schwarz und Weiß, Verkleinern großer Fotos.
//   node lightdeck/tests/colorsample.test.mjs
import assert from 'node:assert';
import { averageRegion, emaRgb, normalizeColor, fitSize, rgbToHex, rgbToHsv, SAMPLE_SIZE, MAX_IMAGE } from '../web/js/core/colorsample.js';

/** RGBA-Pixeldaten w × h, Farbe je Pixel aus fn(x, y) → [r, g, b, a?] */
const img = (w, h, fn) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x, y); d.set([c[0], c[1], c[2], c[3] ?? 255], (y * w + x) * 4); }
  return d;
};
const near = (a, b, tol, msg) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${msg}: [${a.map(Math.round)}] ≈ [${b}]`));

// ---- Mittelwert eines Bereichs
{
  const d = img(40, 30, (x) => (x < 20 ? [200, 0, 0] : [0, 0, 200]));
  near(averageRegion(d, 40, 30, 5, 15), [200, 0, 0], 0, 'ganz links rot');
  near(averageRegion(d, 40, 30, 35, 15), [0, 0, 200], 0, 'ganz rechts blau');
  // Mitte auf der Grenze (x 20): Bereich x 13..27 = 7 Pixel rot, 8 blau
  near(averageRegion(d, 40, 30, 20, 15), [200 * 7 / 15, 0, 200 * 8 / 15], 0.01, 'Grenze gemischt');
  assert.strictEqual(SAMPLE_SIZE, 15);
  // Schachbrett (Muster/Rauschen) mittelt sich weg
  const c = img(40, 40, (x, y) => ((x + y) % 2 ? [255, 255, 255] : [0, 0, 0]));
  near(averageRegion(c, 40, 40, 20, 20), [127.5, 127.5, 127.5], 10, 'Schachbrett ≈ grau');
  // Rand: Bereich wird abgeschnitten, nicht außerhalb gelesen
  const e = img(10, 10, (x, y) => (x === 0 && y === 0 ? [255, 0, 0] : [0, 255, 0]));
  const r = averageRegion(e, 10, 10, 0, 0);
  assert.ok(r[0] > 0 && r[1] > 0 && Number.isFinite(r[2]), 'Ecke: ' + r);
  near(averageRegion(e, 10, 10, -50, 999), averageRegion(e, 10, 10, 0, 9), 0, 'außerhalb → Rand');
  // durchsichtige Pixel zählen nicht (PNG mit Loch)
  const t = img(20, 20, (x) => (x < 10 ? [0, 0, 0, 0] : [0, 200, 0]));
  near(averageRegion(t, 20, 20, 10, 10), [0, 200, 0], 0, 'transparent ignoriert');
  near(averageRegion(img(4, 4, () => [9, 9, 9, 0]), 4, 4, 2, 2), [0, 0, 0], 0, 'ganz transparent → schwarz');
}

// ---- zeitlich glätten (EMA)
{
  assert.deepStrictEqual(emaRgb(null, [10, 20, 30]), [10, 20, 30], 'ohne Vorwert');
  near(emaRgb([0, 0, 0], [100, 200, 50], 0.25), [25, 50, 12.5], 1e-9, 'ein Schritt');
  let v = [0, 0, 0];
  for (let i = 0; i < 30; i++) v = emaRgb(v, [255, 0, 0], 0.3);
  near(v, [255, 0, 0], 1, 'nähert sich dem Ziel');
  // einzelner Ausreißer (Reflex) bewegt nur wenig
  const o = emaRgb([200, 0, 0], [0, 255, 0], 0.2);
  assert.ok(o[0] > 150 && o[1] < 60, 'Ausreißer gedämpft: ' + o);
  near(emaRgb([1, 2, 3], [9, 9, 9], 7), [9, 9, 9], 0, 'alpha begrenzt');
}

// ---- Ausgleich: aus Kamerafarben werden klare Lichtfarben
{
  // roter Pullover im Zimmerlicht → klares Rot
  const red = normalizeColor([150, 50, 55]);
  assert.strictEqual(red[0], 255, 'Rot voll: ' + red);
  assert.ok(red[1] <= 5 && red[2] <= 20, 'Rot ohne Grau: ' + red);
  // gedecktes Blau (Jeans) → Blau
  const blue = normalizeColor([70, 90, 140]);
  assert.strictEqual(blue[2], 255, 'Blau voll: ' + blue);
  assert.ok(blue[0] < 40 && blue[1] < blue[2] * 0.7, 'klar blau: ' + blue);
  near([rgbToHsv(blue)[0]], [rgbToHsv([70, 90, 140])[0]], 0.5, 'Farbton bleibt');
  // Hautton → warmes Orange/Pfirsich: kräftiger, aber nicht reines Rot und nicht grau
  const skin = normalizeColor([220, 170, 140]);
  const [sh, ss, sv] = rgbToHsv(skin);
  assert.strictEqual(skin[0], 255, 'Haut hell: ' + skin);
  assert.ok(sh > 15 && sh < 35, 'Haut Farbton warm: ' + sh);
  assert.ok(ss > rgbToHsv([220, 170, 140])[1] && ss < 0.85, 'Haut Sättigung angehoben, nicht voll: ' + ss);
  assert.strictEqual(sv, 1);
  // Schwarz → aus, Weiß/Grau → Weiß (leichter Farbstich bleibt), Rauschen im Dunkeln → aus
  assert.deepStrictEqual(normalizeColor([0, 0, 0]), [0, 0, 0], 'schwarz');
  assert.deepStrictEqual(normalizeColor([18, 10, 14]), [0, 0, 0], 'fast schwarz mit Farbrauschen');
  assert.deepStrictEqual(normalizeColor([128, 128, 128]), [255, 255, 255], 'grau → weiß');
  assert.deepStrictEqual(normalizeColor([255, 255, 255]), [255, 255, 255], 'weiß bleibt weiß');
  const warm = normalizeColor([230, 220, 200]);   // weiße Wand im warmen Licht
  assert.ok(warm[0] === 255 && warm[2] < 255 && warm[2] > 200, 'warme Wand → Warmweiß: ' + warm);
  // stetig an der Grau-Schwelle (kein Sprung)
  const a = rgbToHsv(normalizeColor([200, 172, 172]))[1], b = rgbToHsv(normalizeColor([200, 168, 168]))[1];
  assert.ok(Math.abs(a - b) < 0.06, `stetig: ${a} / ${b}`);
  // Originalfarbe: unverändert (gerundet, begrenzt)
  assert.deepStrictEqual(normalizeColor([150.4, 50.6, 55], { raw: true }), [150, 51, 55], 'raw');
  assert.deepStrictEqual(normalizeColor([300, -4, 10], { raw: true }), [255, 0, 10], 'raw begrenzt');
  assert.strictEqual(rgbToHex(normalizeColor([150, 50, 55])), '#ff000d');
}

// ---- große Fotos verkleinern
{
  assert.strictEqual(MAX_IMAGE, 1600);
  assert.deepStrictEqual(fitSize(4032, 3024), [1600, 1200], 'Handyfoto quer');
  assert.deepStrictEqual(fitSize(3024, 4032), [1200, 1600], 'Handyfoto hoch');
  assert.deepStrictEqual(fitSize(800, 600), [800, 600], 'klein bleibt');
  assert.deepStrictEqual(fitSize(5000, 10), [1600, 3], 'Streifen');
  assert.deepStrictEqual(fitSize(0, 0), [1, 1], 'leer');
}

console.log('colorsample: alle Tests ok');
