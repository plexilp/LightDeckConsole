// Offline-Test (Node, ohne Server): Farben einer Szene für das Farbfeld in Listen (web/js/scenecolor.js, sceneColors) –
// Hauptfarbe und Gewichte, Weiß/Farbtemperatur, aus, nur Bewegung, Mehrkopf-Lampen, Grenze von 4 Farben.
//   node lightdeck/tests/scenecolor.test.mjs
import assert from 'node:assert';
import { sceneColors, colorSummaryText } from '../web/js/scenecolor.js';
import { createFixture } from '../web/sim/fixtures.js';

const par = (n, addr) => createFixture('par6', { id: 'p' + n, address: addr });   // dimmer, r, g, b, w, strobe
const pars = [1, 2, 3, 4, 5, 6].map((n) => par(n, 1 + (n - 1) * 6));
const rgb = (r, g, b, d = 255) => [d, r, g, b, 0, 0];
const near = (hex, want, tol = 12) => {
  const a = parseInt(hex.slice(1), 16), b = parseInt(want.slice(1), 16);
  for (const sh of [16, 8, 0]) assert.ok(Math.abs(((a >> sh) & 255) - ((b >> sh) & 255)) <= tol, `${hex} ≈ ${want}`);
};

// 4× blau, 2× rot: Hauptfarbe blau mit Gewicht 2/3
{
  const vals = { p1: rgb(0, 0, 255), p2: rgb(0, 0, 255), p3: rgb(0, 0, 255), p4: rgb(0, 0, 255), p5: rgb(255, 0, 0), p6: rgb(255, 0, 0) };
  const s = sceneColors(pars, vals);
  assert.strictEqual(s.kind, 'color');
  assert.strictEqual(s.colors.length, 2);
  near(s.colors[0].hex, '#0000ff'); near(s.colors[1].hex, '#ff0000');
  assert.ok(Math.abs(s.colors[0].weight - 2 / 3) < 1e-6, 'Gewicht nach Anzahl der Lampen');
  assert.strictEqual(s.lit, 6); assert.strictEqual(s.total, 6);
  assert.ok(Math.abs(s.level - 1) < 1e-6);
  assert.match(colorSummaryText(s), /Hauptfarbe: blau, rot · Helligkeit 100 %/);
}
// ähnliche Farben fallen zusammen, Helligkeit = Mittel
{
  const s = sceneColors(pars, { p1: rgb(0, 0, 255, 255), p2: rgb(10, 0, 250, 127) });
  assert.strictEqual(s.colors.length, 1);
  assert.ok(Math.abs(s.level - (1 + 127 / 255) / 2) < 0.01);
}
// höchstens 4 Farben, Gewichte summieren zu 1
{
  const cols = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255]];
  const vals = Object.fromEntries(pars.map((f, i) => [f.id, rgb(...cols[i])]));
  const s = sceneColors(pars, vals);
  assert.strictEqual(s.colors.length, 4);
  assert.ok(Math.abs(s.colors.reduce((a, c) => a + c.weight, 0) - 1) < 1e-9);
  assert.strictEqual(sceneColors(pars, vals, { max: 2 }).colors.length, 2);
}
// Dimmer ab: Lampe zählt nicht als leuchtend; alles aus → off
{
  const s = sceneColors(pars, { p1: rgb(255, 0, 0, 0), p2: rgb(0, 0, 0, 255) });
  assert.strictEqual(s.kind, 'off'); assert.strictEqual(s.lit, 0); assert.strictEqual(s.total, 2);
  assert.strictEqual(s.colors.length, 0);
  assert.strictEqual(colorSummaryText(s), 'Alles aus');
}
// leere Szene
assert.strictEqual(sceneColors(pars, {}).kind, 'empty');
assert.strictEqual(sceneColors(pars, { p1: [null, null, null, null, null, null] }).kind, 'empty');
// Halogen-Dimmer (Lampenfarbe warm) → Weiß, warm
{
  const dim = [createFixture('dimmer', { id: 'd1', address: 100 }), createFixture('dimmer', { id: 'd2', address: 101 })];
  const s = sceneColors(dim, { d1: [255], d2: [128] });
  assert.strictEqual(s.kind, 'white'); assert.strictEqual(s.temp, 'warm');
  assert.match(colorSummaryText(s), /Warmweiß/);
}
// Farbtemperatur-Kanal: kalt
{
  const cct = [createFixture('cctSpot', { id: 'c1', address: 200 })];
  const s = sceneColors(cct, { c1: [255, 255] });
  assert.strictEqual(s.kind, 'white'); assert.strictEqual(s.temp, 'cool');
}
// RGB-Weiß (alle Farben voll) → Weiß, neutral
{
  const s = sceneColors(pars, { p1: rgb(255, 255, 255) });
  assert.strictEqual(s.kind, 'white'); assert.strictEqual(s.temp, 'neutral');
}
// Moving Head nur mit Position (Dimmer 0) → moving; mit Licht → Farbe und moving-Merkmal
{
  const mh = [createFixture('wash', { id: 'm1', address: 300 })];   // pan,panFine,tilt,tiltFine,ptSpeed,dimmer,strobe,r,g,b,w,zoom
  const pos = [128, 0, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const s = sceneColors(mh, { m1: pos });
  assert.strictEqual(s.kind, 'moving'); assert.ok(s.moving);
  const lit = sceneColors(mh, { m1: [128, 0, 90, 0, 0, 255, 0, 0, 255, 0, 0, 0] });
  assert.strictEqual(lit.kind, 'color'); assert.ok(lit.moving);
  near(lit.colors[0].hex, '#00ff00');
}
// Mehrkopf (LED-Bar 4×RGB): Köpfe anteilig – 3 Köpfe rot, 1 blau
{
  const bar = [createFixture('bar4', { id: 'b1', address: 400 })];
  const s = sceneColors(bar, { b1: [255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0, 255] });
  assert.strictEqual(s.lit, 1);
  near(s.colors[0].hex, '#ff0000');
  assert.ok(Math.abs(s.colors[0].weight - 0.75) < 1e-6);
}
console.log('scenecolor: ok');
