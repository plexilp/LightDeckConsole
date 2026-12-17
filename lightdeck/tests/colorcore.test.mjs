// Offline-Test (Node, ohne Server): Farbe ↔ Kanalwerte im gemeinsamen Kern (web/js/core/colorcore.js) – Weiß und Amber
// automatisch mitmischen (splitColor), Rückweg colorOf, Option aus = altes Verhalten, Hand-Werte, Lieder/Szenen-Kern.
//   node lightdeck/tests/colorcore.test.mjs
import assert from 'node:assert';
import { colorValues, colorOf, splitColor, mixWith, extraChannelValues } from '../web/js/core/colorcore.js';
import { applySceneSpec } from '../web/js/core/scenecore.js';
import { computePart } from '../web/js/core/songcore.js';

const mk = (...roles) => ({ channels: roles.map((role) => ({ role })), colorWheel: null });
const RGB = mk('red', 'green', 'blue');
const RGBD = mk('dimmer', 'red', 'green', 'blue');
const RGBW = mk('dimmer', 'red', 'green', 'blue', 'white');
const RGBW_ND = mk('red', 'green', 'blue', 'white');
const RGBA = mk('red', 'green', 'blue', 'amber');
const RGBWA = mk('dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv');
const asMap = (arr) => new Map(arr.map((v, i) => [i, v]).filter(([, v]) => v !== null));
const byRole = (f, arr) => Object.fromEntries(f.channels.map((c, i) => [c.role, arr[i]]));
const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const near = (a, b, tol, msg) => rgbOf(a).forEach((x, i) => assert.ok(Math.abs(x - rgbOf(b)[i]) <= tol, `${msg}: ${a} ≈ ${b}`));

const WARM = '#ffd9a8', COLD = '#dce8ff', GOLD = '#ffbf00';
const COLORS = ['#ffffff', WARM, COLD, GOLD, '#ffb46b', '#ff0000', '#00ff00', '#0000ff', '#ff8800', '#3060ff', '#ff00aa', '#808080', '#204060'];

// RGB-only: unverändert (auch mit Option an)
for (const hex of COLORS) {
  const n = rgbOf(hex);
  const v = byRole(RGB, colorValues(RGB, hex, 128, { auto: true }));
  assert.deepStrictEqual([v.red, v.green, v.blue], n.map((x) => Math.round(x * 128 / 255)), 'RGB ohne Dimmer: skaliert ' + hex);
  const d = byRole(RGBD, colorValues(RGBD, hex, 128, { auto: true }));
  assert.deepStrictEqual([d.red, d.green, d.blue, d.dimmer], [...n, 128], 'RGB mit Dimmer ' + hex);
}

// RGBW: Warmweiß nutzt die Weiß-LED, Rot/Grün nur für den warmen Teil, kein Blau
{
  const v = byRole(RGBW, colorValues(RGBW, WARM, 255));
  assert.strictEqual(v.white, 255, 'Warmweiß: Weiß voll');
  assert.strictEqual(v.blue, 0, 'Warmweiß: kein Blau');
  assert.ok(v.red > v.green && v.green > 0, 'Warmweiß: etwas Rot/Grün');
  const c = byRole(RGBW, colorValues(RGBW, COLD, 255));
  assert.ok(c.white === 255 && c.blue > c.green && c.red === 0, 'Kaltweiß: Weiß + etwas Blau');
  const w = byRole(RGBW, colorValues(RGBW, '#ffffff', 255));
  assert.deepStrictEqual([w.red, w.green, w.blue, w.white], [0, 0, 0, 255], 'Weiß: nur die Weiß-LED');
  const r = byRole(RGBW, colorValues(RGBW, '#ff0000', 255));
  assert.deepStrictEqual([r.red, r.green, r.blue, r.white], [255, 0, 0, 0], 'satte Farbe ohne Weiß');
}
// RGBA: Gold = nur Amber; Warmweiß: neutrales Weiß bleibt in RGB, Amber für den warmen Teil
{
  const g = byRole(RGBA, colorValues(RGBA, GOLD, 255));
  assert.deepStrictEqual([g.red, g.green, g.blue, g.amber], [0, 0, 0, 255], 'Gold: nur Amber');
  const w = byRole(RGBA, colorValues(RGBA, WARM, 255));
  assert.ok(w.amber > 0 && w.blue > 0 && w.red === 255, 'RGBA Warmweiß: RGB + Amber');
}
// RGBWA(+UV): Warmweiß = Weiß + Amber + etwas Rot, UV bleibt 0
{
  const v = byRole(RGBWA, colorValues(RGBWA, WARM, 200));
  assert.strictEqual(v.dimmer, 200);
  assert.ok(v.white === 255 && v.amber > 50 && v.red > 0 && v.red < v.amber && v.green === 0 && v.blue === 0, 'RGBWA Warmweiß ' + JSON.stringify(v));
  assert.strictEqual(v.uv, 0, 'UV nie automatisch');
}
// ohne Dimmer: mit der Helligkeit skaliert, auch Weiß/Amber
{
  const v = byRole(RGBW_ND, colorValues(RGBW_ND, WARM, 128));
  assert.strictEqual(v.white, 128, 'ohne Dimmer: Weiß mit Helligkeit');
  assert.strictEqual(colorOf(RGBW_ND, asMap(colorValues(RGBW_ND, WARM, 128))).level, 128, 'Helligkeit zurück');
}
// Rückweg: colorOf ≈ Ausgangsfarbe (Toleranz 3)
for (const f of [RGB, RGBD, RGBW, RGBW_ND, RGBA, RGBWA]) for (const hex of COLORS) {
  const peak = Math.max(...rgbOf(hex));
  const want = '#' + rgbOf(hex).map((x) => Math.round(x / peak * 255).toString(16).padStart(2, '0')).join('');
  const col = colorOf(f, asMap(colorValues(f, hex, 255)));
  near(col.hex, want, 3, `Rückweg ${f.channels.map((c) => c.role[0]).join('')} ${hex}`);
  assert.strictEqual(col.level, f.channels.some((c) => c.role === 'dimmer') ? 255 : peak, 'Helligkeit ' + hex);
}
// Option aus = altes Verhalten (Weiß nur bei reinem Weiß, Amber 0)
{
  const off = { auto: false };
  assert.deepStrictEqual(colorValues(RGBW, WARM, 255, off), [255, 255, 217, 168, 0], 'aus: Warmweiß nur RGB');
  assert.deepStrictEqual(colorValues(RGBW, '#ffffff', 255, off), [255, 255, 255, 255, 255], 'aus: Weiß = RGB + Weiß voll');
  assert.deepStrictEqual(colorValues(RGBWA, GOLD, 255, false), [255, 255, 191, 0, 0, 0, 0], 'aus (false): Gold nur RGB');
  assert.deepStrictEqual(colorValues(RGBW_ND, '#ffffff', 128, off), [128, 128, 128, 128], 'aus: ohne Dimmer skaliert');
}
// Hand-Werte: Weiß von Hand → Automatik lässt den Weißanteil in RGB, Amber weiter automatisch
{
  const v = byRole(RGBWA, colorValues(RGBWA, WARM, 255, mixWith({ auto: true }, { w: 40 })));
  assert.strictEqual(v.white, 0, 'Weiß von Hand: Automatik setzt kein Weiß');
  assert.ok(v.blue > 0 && v.amber > 0, 'Weißanteil in RGB, Amber automatisch');
  const ex = extraChannelValues(RGBWA, { w: 40 }, 255);
  assert.deepStrictEqual([...ex], [[4, 40]], 'Hand-Wert auf den Weiß-Kanal');
  assert.deepStrictEqual(mixWith(undefined, null), { auto: true, manual: [] });
}
// splitColor: Licht addiert sich zur Ausgangsfarbe
{
  const s = splitColor([255, 217, 168], true, true);
  assert.strictEqual(s.w, 255, 'splitColor skaliert auf den stärksten Kanal');
  const back = [s.r + s.w + s.a, s.g + s.w + s.a * 0.75, s.b + s.w], k = 255 / Math.max(...back);
  near('#' + back.map((x) => Math.round(x * k).toString(16).padStart(2, '0')).join(''), WARM, 1, 'splitColor Rückweg');
}

// Szenen-Kern (MCP create_scene) und Lieder-Kern (computePart) reichen die Option durch
{
  const env = (colorMix) => ({ fixtures: [{ id: 1, name: 'Par', channels: 5 }], groups: [{ id: 0, fixtures: [1] }], simFx: () => RGBW, colorMix });
  const on = applySceneSpec([], [{ label: 'g', fixtures: [1], hex: WARM, level: 255 }], env(undefined)).values;
  assert.strictEqual(on.find((v) => v.channel === 4).value, 255, 'Szene: Weiß automatisch');
  const off = applySceneSpec([], [{ label: 'g', fixtures: [1], hex: WARM, level: 255 }], env({ auto: false })).values;
  assert.strictEqual(off.find((v) => v.channel === 4).value, 0, 'Szene: Option aus');
  const man = applySceneSpec([], [{ label: 'g', fixtures: [1], hex: WARM, level: 255, ex: { w: 77 } }], env(undefined)).values;
  assert.strictEqual(man.find((v) => v.channel === 4).value, 77, 'Szene: Weiß von Hand gewinnt');
  const part = computePart([], { colors: [{ group: 0, hex: WARM, level: 255 }] }, env({ auto: true }));
  assert.strictEqual(part.get('1:4'), 255, 'Liedteil: Weiß automatisch');
  const partOff = computePart([], { colors: [{ group: 0, hex: WARM, level: 255 }] }, env({ auto: false }));
  assert.strictEqual(partOff.get('1:4'), 0, 'Liedteil: Option aus');
}
console.log('colorcore: alle Prüfungen bestanden');
