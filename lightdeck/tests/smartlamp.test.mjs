// Offline-Test (Node, ohne Server): Smart-Home-Lampen im Raumbild (web/sim/smartlamp.js) – welche Lampe eine Smart-Home-Lampe ist,
// Bauform aus Gerätetyp und Hue-Erkennung, Vorgaben je Bauform (Abstrahlwinkel, Reichweite, Länge), Abstrahlmodell (Reichweite,
// Abfall, Lichtfleck, Winkel), Leisten (Richtung, Lichtpunkte je Abschnitt). DMX-Scheinwerfer bleiben unberührt.
//   node lightdeck/tests/smartlamp.test.mjs
import assert from 'node:assert';
import { isSmart, defaultShape, smartLook, SHAPE_DEFAULTS, falloff, poolRadius, spotRadius, inBeam, stripAxis, emitters, stripEnds, setRotation } from '../web/sim/smartlamp.js';
import { createFixture, parseLayout } from '../web/sim/fixtures.js';

const near = (a, b, tol = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} ≈ ${b}`);
const lamp = (q, extra = {}) => ({ ...createFixture('rgb'), qxf: q, defOptics: { beamAngle: extra.beamAngle ?? 25 }, ...extra });
const gradLayout = (n) => parseLayout(['dimmer', ...Array.from({ length: n }, (_, k) => `red@${k + 1},green@${k + 1},blue@${k + 1}`)].join(','));

// --- welche Lampe ist eine Smart-Home-Lampe?
assert.strictEqual(isSmart(createFixture('par6')), false, 'DMX-PAR');
assert.strictEqual(smartLook(createFixture('wash')), null, 'Moving Head bleibt Scheinwerfer');
assert.ok(isSmart(lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Lampe' })), 'allgemeine Lampe (ältere Projekte)');
assert.ok(isSmart(lamp({ manufacturer: 'Philips Hue', model: 'Gradient Lightstrip' })));
assert.ok(isSmart(lamp({ manufacturer: 'Eigen', model: 'Wohnzimmer', connector: 'Smart Home' })), 'eigener Smart-Home-Gerätetyp');
assert.ok(isSmart({ ...createFixture('rgb'), smartMapped: true }), 'mit Hue verbunden');
assert.ok(!isSmart(lamp({ manufacturer: 'LightDeck', model: 'Theater-PAR' })));

// --- Bauform
assert.strictEqual(defaultShape(lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Lampe' })), 'bulb');
assert.strictEqual(defaultShape(lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Leiste', type: 'LED Bar (Beams)' })), 'strip');
assert.strictEqual(defaultShape({ ...lamp({ manufacturer: 'Philips Hue', model: 'Gradient Lightstrip' }), channels: gradLayout(7) }), 'gradient');
assert.strictEqual(defaultShape({ ...lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Leiste' }), channels: gradLayout(3) }), 'gradient', 'Leiste mit Köpfen');
assert.strictEqual(defaultShape(lamp({ manufacturer: 'Philips Hue', model: 'White and Color Ambiance E27' })), 'bulb');
assert.strictEqual(defaultShape({ ...lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Lampe' }), smartShape: 'spot' }), 'spot', 'Hue-Erkennung');

// --- Vorgaben je Bauform
{
  const old = smartLook(lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Lampe' }, { beamAngle: 180, defOptics: { beamAngle: 180 } }));
  assert.deepStrictEqual([old.shape, old.beamAngle, old.range, old.length], ['bulb', 300, 4, 0], 'ältere Lampe (Lens 180°) → Birne 300°, 4 m');
  const e27 = smartLook(lamp({ manufacturer: 'Philips Hue', model: 'White and Color Ambiance E27', connector: 'Smart Home' }, { beamAngle: 300, defOptics: { beamAngle: 300 } }));
  assert.deepStrictEqual([e27.shape, e27.beamAngle, e27.range], ['bulb', 300, 4]);
  const g = smartLook({ ...lamp({ manufacturer: 'Philips Hue', model: 'Gradient Lightstrip', connector: 'Smart Home' }, { beamAngle: 120, defOptics: { beamAngle: 120 }, defLength: 2 }), channels: gradLayout(7) });
  assert.deepStrictEqual([g.shape, g.beamAngle, g.range, g.length], ['gradient', 120, 1.5, 2]);
  // eigene Werte an der Lampe gehen vor
  const own = smartLook(lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Leiste' }, { beamAngle: 90, defOptics: { beamAngle: 120 }, range: 3, length: 5, rotation: 45 }));
  assert.deepStrictEqual([own.beamAngle, own.range, own.length, own.rotation], [90, 3, 5, 45]);
  // Bauform von Hand geändert → deren Winkel und Reichweite
  const spot = smartLook(lamp({ manufacturer: 'Philips Hue', model: 'White and Color Ambiance E27', connector: 'Smart Home' }, { beamAngle: 300, defOptics: { beamAngle: 300 }, shape: 'spot' }));
  assert.deepStrictEqual([spot.shape, spot.beamAngle, spot.range], ['spot', SHAPE_DEFAULTS.spot.beamAngle, SHAPE_DEFAULTS.spot.range]);
  // unsinnige Werte begrenzt
  const bad = smartLook(lamp({ manufacturer: 'LightDeck', model: 'Smart-Home-Leiste' }, { range: 1e9, length: -3 }));
  assert.deepStrictEqual([bad.range, bad.length], [30, 2]);
}

// --- Abstrahlmodell: Reichweite und Abfall
near(falloff(0, 4), 1); near(falloff(4, 4), 0); near(falloff(5, 4), 0); near(falloff(2, 4), Math.pow(0.5, 1.5));
assert.ok(falloff(1, 4) > falloff(2, 4) && falloff(2, 4) > falloff(3, 4), 'nimmt mit der Entfernung ab');
near(poolRadius(0, 4), 4); near(poolRadius(2.2, 4), Math.sqrt(16 - 2.2 * 2.2)); assert.strictEqual(poolRadius(4.5, 4), 0, 'Decke außer Reichweite: kein Fleck');
// Birne in 2,2 m Höhe: Fleck auf dem Boden ≈ 3,3 m Radius, nicht der ganze Raum; auf einer 6 m entfernten Wand nichts
assert.ok(poolRadius(2.2, 4) < 3.5 && poolRadius(6, 4) === 0);

// Fleck mit Abstrahlwinkel: Leiste 5 cm vor der Wand → schmaler Fleck (mind. 30 cm), Birne (300°) → nur Reichweite
near(spotRadius(0.05, 1.5, 120, 0.3), 0.3); near(spotRadius(0.6, 1.5, 120, 0.3), 0.6 * Math.tan(Math.PI / 3), 1e-9);
near(spotRadius(1.4, 1.5, 120, 0.3), poolRadius(1.4, 1.5), 1e-9, 'am Ende der Reichweite: Kugel kleiner als Kegel');
near(spotRadius(2.2, 4, 300), poolRadius(2.2, 4)); assert.strictEqual(spotRadius(5, 4, 40), 0);

// --- Winkel: Birne 300° (nach hinten zur Fassung dunkel), Leiste 120°, Spot 40°
const down = [0, -1, 0], up = [0, 1, 0], side = [1, 0, 0];
assert.ok(inBeam(down, down, 300) && inBeam(side, down, 300) && !inBeam(up, down, 300), 'Birne: nur genau nach hinten dunkel');
assert.ok(inBeam(up, down, 360), 'rundum');
assert.ok(inBeam(down, down, 120) && !inBeam(side, down, 120), 'Leiste: nicht zur Seite');
assert.ok(inBeam([Math.sin(0.3), -Math.cos(0.3), 0], down, 40) && !inBeam([Math.sin(0.4), -Math.cos(0.4), 0], down, 40), 'Spot 40° (Hälfte ≈ 0,35 rad)');

// --- Leisten: Richtung entlang der Drehung, quer zur Abstrahlrichtung; Lichtpunkte je Abschnitt
{
  const wall = [0, 0, -1];
  const a0 = stripAxis(0, wall), a90 = stripAxis(90, wall);
  near(a0[0], 1); near(a0[2], 0); near(Math.abs(a90[0]), 1, 1e-6, 'entlang der Abstrahlrichtung geht nicht → quer dazu');
  const a45 = stripAxis(45, wall); near(a45[0], 1, 1e-9, '45° zur Wand: auf die Wandebene gelegt');
  near(a90[0] * wall[0] + a90[1] * wall[1] + a90[2] * wall[2], 0, 1e-9, 'senkrecht zur Abstrahlrichtung');
  near(Math.hypot(...a90), 1);
  const dn = stripAxis(90, down);
  near(dn[2], 1, 1e-9, 'nach unten strahlend, 90° gedreht: entlang Z');
  const lk = { shape: 'gradient', length: 2, rotation: 0 };
  const ems = emitters([0, 1, 0.2], lk, 7, wall);
  assert.ok(ems.length >= 7, 'mindestens ein Lichtpunkt je Abschnitt');
  assert.deepStrictEqual([...new Set(ems.map((e) => e.head))], [0, 1, 2, 3, 4, 5, 6], 'alle Abschnitte, der Reihe nach');
  near(ems.reduce((s, e) => s + e.share, 0), 1, 1e-9, 'Helligkeit verteilt');
  near(ems[0].p[0], -1 + 1 / ems.length, 1e-9); near(ems[ems.length - 1].p[0], 1 - 1 / ems.length, 1e-9);
  const [e0, e1] = stripEnds([0, 1, 0.2], lk, wall);
  near(e1[0] - e0[0], 2); near(e0[1], 1);
  assert.deepStrictEqual(emitters([1, 2, 3], { shape: 'bulb', length: 0, rotation: 0 }, 1, down), [{ p: [1, 2, 3], head: 0, share: 1 }], 'Birne: ein Lichtpunkt');
}

// --- Drehen: Zielpunkt dreht mit (Leiste an der Stirnwand → 90° → strahlt zur rechten Wand), Werte 0–359
{
  const f = { x: 1, y: 1, z: 2, rotation: 0, target: { x: 1, y: 1, z: 0 } };
  setRotation(f, 90);
  assert.strictEqual(f.rotation, 90);
  near(f.target.x, 3, 1e-9); near(f.target.z, 2, 1e-9); near(f.target.y, 1);
  setRotation(f, -90);
  assert.strictEqual(f.rotation, 270);
  near(f.target.x, -1, 1e-9); near(f.target.z, 2, 1e-9);
  const g = { x: 0, y: 1, z: 0 }; setRotation(g, 405); assert.strictEqual(g.rotation, 45); assert.strictEqual(g.target, undefined);
}

console.log('smartlamp: alle Prüfungen bestanden');
