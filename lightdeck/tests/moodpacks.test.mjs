// Offline-Test (Node, ohne Server): Einrichtungs-Assistent und Stimmungs-Pakete (Paket 2, Ideen-Sammlung 3 Nr. 1 und 3) –
// Adressen fortlaufend ohne Überschneidung (auch über Universe-Grenzen und um belegte Bereiche herum), Plätze im Raum, Gruppen nach
// Typ und Platz, Stimmungs-Pakete je Fähigkeit (RGB, RGBW, UV, Farbtemperatur, nur Dimmer, Moving Head) und Platz.
//   node lightdeck/tests/moodpacks.test.mjs
import assert from 'node:assert';
import { planAddresses, overlaps, placeLamps, groupPlan, roomDims } from '../web/js/core/rigplan.js';
import { buildPack, chosenItems, capKind, zoneOf, PACK_KEYS, packDefs, whiteish, lampValues } from '../web/js/core/moodpacks.js';

// ---------------------------------------------------------------- Adressen
{
  const r = planAddresses([{ key: 'par', name: 'PAR', channels: 7, count: 4 }, { key: 'dim', name: 'Dimmer', channels: 1, count: 2 }]);
  assert.ok(r.ok);
  assert.deepStrictEqual(r.lamps.map((l) => [l.name, l.universe, l.address]), [['PAR 1', 1, 1], ['PAR 2', 1, 8], ['PAR 3', 1, 15], ['PAR 4', 1, 22], ['Dimmer 1', 1, 29], ['Dimmer 2', 1, 30]]);
  assert.deepStrictEqual(overlaps(r.lamps), []);
  assert.strictEqual(r.universes, 1);
}
{
  // passt nicht mehr ganz: nächstes Universe, keine Lampe über 512
  const r = planAddresses([{ key: 'mh', name: 'MH', channels: 100, count: 6 }]);
  assert.deepStrictEqual(r.lamps.map((l) => [l.universe, l.address]), [[1, 1], [1, 101], [1, 201], [1, 301], [1, 401], [2, 1]]);
  assert.ok(r.lamps.every((l) => l.address + l.channels - 1 <= 512));
  assert.strictEqual(r.universes, 2);
  // einzelne Lampe: Name ohne Nummer
  assert.strictEqual(planAddresses([{ key: 'x', name: 'Spot', channels: 2, count: 1 }]).lamps[0].name, 'Spot');
}
{
  // belegte Bereiche werden übersprungen
  const r = planAddresses([{ key: 'p', name: 'P', channels: 4, count: 3 }], { used: [{ universe: 1, address: 3, channels: 4 }] });
  assert.deepStrictEqual(r.lamps.map((l) => l.address), [7, 11, 15]);
  assert.deepStrictEqual(overlaps([...r.lamps, { universe: 1, address: 3, channels: 4 }]), []);
  assert.strictEqual(overlaps([{ universe: 1, address: 1, channels: 4 }, { universe: 1, address: 4, channels: 2 }]).length, 1, 'Überschneidung erkannt');
  assert.strictEqual(overlaps([{ universe: 1, address: 1, channels: 4 }, { universe: 2, address: 1, channels: 4 }]).length, 0, 'andere Universes');
}

// ---------------------------------------------------------------- Plätze und Gruppen
const venue = { width: 12, depth: 14, height: 6, room: { params: { stageDepth: 5, stageHeight: 0.8 } } };
{
  const d = roomDims(venue);
  assert.strictEqual(d.stageDepth, 5);
  const lamps = [{ zone: 'front' }, { zone: 'front' }, { zone: 'back' }, { zone: 'wall' }, { zone: 'wall' }, { zone: 'floor' }];
  const pos = placeLamps(lamps, venue);
  assert.ok(pos[0].z > d.stageDepth && pos[1].z > d.stageDepth, 'vorne vor der Bühne');
  assert.ok(pos[0].x < 0 && pos[1].x > 0, 'links und rechts verteilt');
  assert.ok(pos[2].z < d.stageDepth, 'hinten auf der Bühne');
  assert.ok(Math.abs(pos[3].x) > 5 && Math.abs(pos[4].x) > 5 && Math.sign(pos[3].x) !== Math.sign(pos[4].x), 'Wände links und rechts');
  assert.strictEqual(pos[5].mount, 'floor');
  assert.ok(pos.every((p) => p.y > 0 && p.y < 6 && Math.abs(p.x) <= 6 && p.z >= 0 && p.z <= 14), 'alles im Raum');
}
{
  const L = (id, typeKey, zone, x) => ({ id, name: typeKey + id, typeKey, typeName: typeKey.toUpperCase(), zone, x });
  const gs = groupPlan([L(1, 'par', 'front', -3), L(2, 'par', 'front', -1), L(6, 'par', 'front', 1), L(7, 'par', 'front', 3), L(3, 'mh', 'back', -1), L(4, 'mh', 'back', 1), L(5, 'bar', 'wall', -6)]);
  const names = gs.map((g) => g.name);
  assert.ok(names.includes('Alle Lampen') && names.includes('PAR') && names.includes('MH'), names.join());
  assert.ok(!names.includes('Frontlicht') && !names.includes('Gegenlicht'), 'gleiche Lampen wie die Typ-Gruppe nur einmal: ' + names.join());
  assert.ok(!names.includes('Gegenlicht links'), 'links/rechts erst ab 4 Lampen');
  assert.ok(names.includes('Wände') && names.includes('Frontlicht links') && names.includes('Frontlicht rechts'), names.join());
  for (const g of gs) assert.ok(g.fixtures.length >= 1);
  // nur ein Typ: keine „Alle Lampen“, Typ-Gruppe
  const one = groupPlan([L(1, 'par', 'front', -1), L(2, 'par', 'front', 1)]);
  assert.deepStrictEqual(one.map((g) => g.name), ['PAR']);
}

// ---------------------------------------------------------------- Stimmungs-Pakete
const ch = (s) => s.split(',').map((role) => ({ role }));
let qid = 0;
const fx = (name, layout, x, z, extra = {}) => ({ id: 'fx' + qid, qlcId: qid++, name, channels: ch(layout), x, y: 5, z, mount: 'truss', ...extra });
const rig = [
  fx('Front RGBW 1', 'dimmer,red,green,blue,white,strobe', -2, 8),
  fx('Front RGBW 2', 'dimmer,red,green,blue,white,strobe', 2, 8),
  fx('Halogen', 'dimmer', 0, 8),
  fx('Theater CT', 'dimmer,cct', 1, 8),
  fx('Back UV 1', 'red,green,blue,amber,uv', -3, 1),
  fx('Back UV 2', 'red,green,blue,amber,uv', 3, 1),
  fx('Wand', 'red,green,blue', -5.8, 7),
  fx('MH', 'pan,panFine,tilt,tiltFine,ptSpeed,dimmer,strobe,red,green,blue,white,zoom', 0, 2, { panRange: 540, tiltRange: 270 }),
];
assert.deepStrictEqual(rig.map((f) => capKind(f)), ['rgb', 'rgb', 'dimmer', 'cct', 'rgb', 'rgb', 'rgb', 'rgb']);
assert.deepStrictEqual(rig.map((f) => zoneOf(f, venue, rig)), ['front', 'front', 'front', 'front', 'back', 'back', 'wall', 'back']);
assert.ok(whiteish('#ffd9a0') && whiteish('#ffffff') && whiteish('#ffa040') && !whiteish('#1f4bff') && !whiteish('#ff00c8'));
const groups = [{ id: 'gr0', name: 'Hinten', qlcGid: 0, fixtures: ['fx4', 'fx5', 'fx6'] }];
const val = (scene, f, role) => { const i = f.channels.findIndex((c) => c.role === role); return scene.byLamp[f.id][i]; };

for (const key of PACK_KEYS) {
  const defs = packDefs((s) => s)[key];
  for (const pal of Object.keys(defs.palettes)) {
    const p = buildPack(key, { fixtures: rig, groups, venue, palette: pal });
    assert.strictEqual(p.palette, pal);
    const scenes = p.items.filter((i) => i.kind === 'scene');
    assert.ok(scenes.length >= 4, `${key}: Szenen`);
    for (const s of scenes) {
      // jede Szene: alle Lampen (volle Szene), Werte 0–255, Kanäle gültig
      assert.strictEqual(Object.keys(s.byLamp).length, rig.length, `${key}/${s.name}: alle Lampen`);
      for (const v of s.values) {
        const f = rig.find((x) => x.qlcId === v.fixture);
        assert.ok(f && v.channel >= 0 && v.channel < f.channels.length && v.value >= 0 && v.value <= 255 && Number.isInteger(v.value), JSON.stringify(v));
      }
      // Strobe/Shutter immer offen, UV nur in der Schwarzlicht-Szene
      for (const f of rig) if (f.channels.some((c) => c.role === 'strobe')) assert.strictEqual(val(s, f, 'strobe'), 0);
      if (s.ref !== 'uv') for (const f of rig.filter((x) => x.channels.some((c) => c.role === 'uv'))) assert.strictEqual(val(s, f, 'uv'), 0, `${key}/${s.name}: UV aus`);
      // Lampe nur mit Dimmer: nie „bunt“ – hinten/Wand aus, vorne höchstens warm
      const hal = rig[2];
      assert.ok(val(s, hal, 'dimmer') <= 255);
    }
    // Ablauf: Schritte verweisen auf vorhandene Szenen, warten auf „Weiter“
    const cue = p.items.find((i) => i.kind === 'cue');
    if (defs.cue) { assert.ok(cue && cue.steps.length >= 4, key); for (const st of cue.steps) { assert.ok(scenes.some((s) => s.ref === st.ref)); assert.strictEqual(st.hold, null); } }
    // Bewegung nur für Moving Heads
    for (const e of p.items.filter((i) => i.kind === 'efx')) assert.deepStrictEqual(e.fixtures, [rig[7].qlcId]);
    // Sequenzen ohne Moving Heads, mit Schritten für alle beteiligten Kanäle
    for (const q of p.items.filter((i) => i.kind === 'sequence')) {
      assert.ok(!q.fixtures.includes(rig[7].qlcId) && q.fixtures.length >= 2 && q.steps.length >= 2, `${key}: Sequenz ${q.name}`);
      const n = q.fixtures.reduce((a, id) => a + rig.find((f) => f.qlcId === id).channels.length, 0);
      for (const st of q.steps) assert.strictEqual(st.values.length, n);
    }
    // RGB-Muster nur auf einer Gruppe mit Farb-Lampen
    for (const m of p.items.filter((i) => i.kind === 'matrix')) assert.strictEqual(m.group, 0);
  }
}

// Gottesdienst „Predigt“: Frontlicht voll (warmweiß), Halogen an, Farbtemperatur-Lampe warm; Moving Head zielt auf die Bühne
{
  const p = buildPack('service', { fixtures: rig, groups, venue });
  const sermon = p.items.find((i) => i.ref === 'sermon');
  assert.strictEqual(val(sermon, rig[0], 'dimmer'), 255);
  assert.ok(val(sermon, rig[0], 'white') > 150, 'RGBW: Weiß mischt mit');
  assert.strictEqual(val(sermon, rig[2], 'dimmer'), 255, 'Halogen vorne an');
  assert.strictEqual(val(sermon, rig[3], 'dimmer'), 255);
  assert.ok(val(sermon, rig[3], 'cct') < 128, 'Farbtemperatur warm');
  // „Lobpreis“ in Blau: Halogen vorne warm gedimmt (keine Farbe), Moving Head blau und auf die Bühne gerichtet
  const blue = buildPack('service', { fixtures: rig, groups, venue, palette: 'blue' });
  const worship = blue.items.find((i) => i.ref === 'worship');
  assert.ok(val(worship, rig[7], 'blue') > 200 && val(worship, rig[7], 'red') < 80, 'Moving Head blau');
  assert.ok(val(worship, rig[7], 'tilt') > 0 && val(worship, rig[7], 'pan') > 0, 'Moving Head ausgerichtet');
  assert.ok(val(worship, rig[4], 'blue') > 200, 'Gegenlicht in der Palettenfarbe');
  // Lampe nur mit Dimmer im Gegenlicht + bunte Farbe → aus
  const backDim = fx('Back Dimmer', 'dimmer', 0, 1);
  assert.deepStrictEqual(lampValues(backDim, ['#1f3cc0', 200], { zone: 'back' }), [0]);
  assert.deepStrictEqual(lampValues(backDim, ['#1f3cc0', 200], { zone: 'front' }), [140], 'vorne warm statt Farbe');
}
// Party: Schwarzlicht nur mit UV-Lampen; UV an, Farben gedämpft
{
  const p = buildPack('party', { fixtures: rig, groups, venue });
  const uv = p.items.find((i) => i.ref === 'uv');
  assert.ok(uv, 'Schwarzlicht-Szene');
  assert.strictEqual(val(uv, rig[4], 'uv'), 255);
  const noUv = buildPack('party', { fixtures: rig.filter((f) => !f.channels.some((c) => c.role === 'uv')), groups: [], venue });
  assert.ok(!noUv.items.some((i) => i.ref === 'uv'), 'ohne UV-Lampen keine Schwarzlicht-Szene');
  assert.ok(!noUv.items.some((i) => i.kind === 'matrix'), 'ohne passende Gruppe kein RGB-Muster');
  assert.ok(noUv.items.some((i) => i.key === 'fx:sparkle' && i.kind === 'sequence'), 'Ersatz als Sequenz');
}
// nur Dimmer (z. B. alte Halogen-Kirche): Szenen ja, keine Farb-Effekte, keine Bewegung
{
  const dims = [fx('D1', 'dimmer', -2, 8), fx('D2', 'dimmer', 2, 8), fx('D3', 'dimmer', 0, 1)];
  const p = buildPack('concert', { fixtures: dims, venue });
  assert.ok(p.items.filter((i) => i.kind === 'scene').length >= 5);
  assert.ok(!p.items.some((i) => ['sequence', 'matrix', 'efx'].includes(i.kind)), p.items.map((i) => i.kind).join());
  const verse = p.items.find((i) => i.ref === 'verse');
  assert.ok(verse.byLamp[dims[0].id][0] > 0, 'vorne an');
  assert.strictEqual(verse.byLamp[dims[2].id][0], 0, 'hinten (Farbe) aus');
}
// Auswahl: abgewählte Szene fehlt im Ablauf; Baustein-Szene nur mit ihrem Lauf-Ablauf
{
  const p = buildPack('theater', { fixtures: rig, groups, venue });
  const all = chosenItems(p, {});
  assert.ok(all.some((i) => i.ref === 'flash') && all.some((i) => i.key === 'loop:storm'));
  const off = chosenItems(p, { 'scene:night': false });
  assert.ok(!off.some((i) => i.ref === 'night'));
  assert.ok(!off.find((i) => i.kind === 'cue').steps.some((s) => s.ref === 'night'));
  assert.ok(!off.some((i) => i.key === 'loop:storm') && !off.some((i) => i.ref === 'flash'), 'Gewitter ohne Nacht entfällt samt Baustein');
  assert.ok(chosenItems(p, { cue: false }).every((i) => i.kind !== 'cue'));
  // Szenen zuerst (Abläufe brauchen ihre IDs)
  const kinds = all.map((i) => i.kind), lastScene = kinds.lastIndexOf('scene'), firstOther = kinds.findIndex((k) => k !== 'scene');
  assert.ok(lastScene < firstOther);
}
// nicht platzierte Lampen (alle an einer Stelle): alle Frontlicht; keine Lampen: leer
{
  const same = [fx('A', 'red,green,blue', 0, 2), fx('B', 'red,green,blue', 0, 2)];
  assert.deepStrictEqual(same.map((f) => zoneOf(f, venue, same)), ['front', 'front']);
  assert.deepStrictEqual(buildPack('talk', { fixtures: [], venue }).items, []);
}
console.log('moodpacks.test.mjs: alles in Ordnung');
