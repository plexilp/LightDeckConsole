// Offline-Test (Node, ohne Server): Schritte erzeugen für Sequenzen (web/js/core/seqgencore.js) – alle Arten, alle Reihenfolgen,
// Kanalwerte (Dimmer, RGBW, Warm-/Kaltweiß, Strobe offen, Makro aus), „übrige aus“.
//   node lightdeck/tests/seqgen.test.mjs
import assert from 'node:assert';
import { orderSlots, frames, makeSteps, KIND_KEYS, openShutterValue, noFunctionValue } from '../web/js/core/seqgencore.js';

// Lampe wie „Lightmaxx Vega Silent PAR“: Dimmer, Strobe, Makros, Makro-Tempo, R, G, B, W
const vega = (qlcId, x = 0, z = 0) => ({ qlcId, name: 'PAR ' + qlcId, x, z, strobeMap: null, colorWheel: null,
  channels: [{ role: 'dimmer' }, { role: 'strobe' }, { role: 'other', caps: [{ min: 0, max: 9, name: 'Kein Makro' }, { min: 10, max: 255, name: 'Farbwechsel' }] },
    { role: 'other' }, { role: 'red' }, { role: 'green' }, { role: 'blue' }, { role: 'white' }] });
// Warm-/Kaltweiß-Fluter: Dimmer, WW, CW, Strobe (0–9 zu, 10–19 offen, 20–255 Strobe)
const ww = (qlcId) => ({ qlcId, name: 'COB ' + qlcId, x: 0, z: 0, colorWheel: null,
  strobeMap: [{ min: 0, max: 9, kind: 'closed' }, { min: 10, max: 19, kind: 'open' }, { min: 20, max: 255, kind: 'strobe' }],
  channels: [{ role: 'dimmer' }, { role: 'white' }, { role: 'white' }, { role: 'strobe' }] });
const baseOf = (fx) => fx.flatMap((f) => f.channels.map((_, c) => [f.qlcId, c, 0]));
const ids = (slots) => slots.map((s) => s.map((f) => f.qlcId).join('+')).join(' ');

// ---------------------------------------------------------------- Reihenfolgen (Raster 3 × 2, Lampen 0–5; Lampe 6 ohne Platz)
const fx = [0, 1, 2, 3, 4, 5, 6].map((i) => vega(i, [-2, 0, 2, -2, 0, 2, 5][i], [0, 0, 0, 3, 3, 3, 1][i]));
const grid = [[0, 0, 2, 0], [1, 0, 0, 0], [2, 0, 1, 0], [0, 1, 3, 0], [1, 1, 5, 0], [2, 1, 4, 0]];   // absichtlich nicht nach ID
const shuffled = [fx[4], fx[6], fx[0], fx[2], fx[5], fx[1], fx[3]];
assert.strictEqual(ids(orderSlots(shuffled, 'group', grid)), '2 0 1 3 5 4 6', 'zeilenweise wie im Raster, ohne Platz ans Ende');
assert.strictEqual(ids(orderSlots(shuffled, 'rev', grid)), '6 4 5 3 1 0 2', 'umgekehrt');
assert.strictEqual(ids(orderSlots(shuffled, 'snake', grid)), '2 0 1 4 5 3 6', 'Schlangenlinie');
assert.strictEqual(ids(orderSlots(shuffled, 'cols', grid)), '2 3 0 5 1 4 6', 'spaltenweise');
assert.strictEqual(ids(orderSlots(shuffled, 'rowsets', grid)), '2+0+1 3+5+4 6', 'ganze Reihe je Schritt');
assert.strictEqual(ids(orderSlots(shuffled, 'colsets', grid)), '2+3 0+5 1+4 6', 'ganze Spalte je Schritt');
assert.strictEqual(ids(orderSlots(shuffled, 'diag', grid)), '2 0+3 1+5 4 6', 'diagonal');
assert.strictEqual(ids(orderSlots(shuffled, 'group', null)), '4 6 0 2 5 1 3', 'ohne Raster: Reihenfolge bleibt');
// Spirale: 4 × 3 → äußerer Ring im Uhrzeigersinn, dann innen
const g43 = []; const f43 = [];
for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) { const id = y * 4 + x; g43.push([x, y, id, 0]); f43.push(vega(id)); }
assert.strictEqual(ids(orderSlots(f43, 'spiral', g43)), '0 1 2 3 7 11 10 9 8 4 5 6', 'Spirale außen → innen');
// Raum
assert.strictEqual(ids(orderSlots(fx, 'room')), '0 3 1 4 2 5 6', 'links → rechts');
assert.strictEqual(ids(orderSlots(fx, 'roomrev')), '6 5 2 4 1 3 0', 'rechts → links');
assert.strictEqual(ids(orderSlots(fx, 'front')), '3+4+5 6 0+1+2', 'vorne (Publikum) → hinten, gleiche Tiefe zusammen');
assert.strictEqual(ids(orderSlots(fx, 'back')), '2+1+0 6 5+4+3', 'hinten → vorne');
const row = [-3, -1, 1, 3, 0].map((x, i) => vega(i, x, 0));
assert.strictEqual(ids(orderSlots(row, 'center')), '4 1+2 0+3', 'Mitte → außen: gleicher Abstand zusammen');
// eigene Reihenfolge
assert.strictEqual(ids(orderSlots(fx, 'own', null, [5, 2, 0])), '5 2 0 1 3 4 6', 'eigene Reihenfolge, Rest in Listenfolge');
assert.strictEqual(ids(orderSlots(fx, 'own', null, [])), '0 1 2 3 4 5 6', 'nichts angetippt: Liste');

// ---------------------------------------------------------------- Arten (Bilder je Schritt)
const R = '#ff0000', B = '#0000ff';
const lit = (fr) => fr.map((f) => f.map((c, i) => (c ? i : null)).filter((x) => x !== null).join('')).join(' ');
const F = (kind, S, extra = {}) => frames({ kind, colors: [R, B], ...extra }, S);
assert.strictEqual(lit(F('chase', 4)), '0 1 2 3');
assert.strictEqual(lit(F('pingpong', 4)), '0 1 2 3 2 1', 'Ping-Pong ohne doppelte Enden');
assert.strictEqual(lit(F('pingpong', 1)), '0');
assert.strictEqual(lit(F('width', 5, { width: 2 })), '01 12 23 34 04', 'breit, läuft rundum');
assert.strictEqual(lit(F('multi', 6, { runners: 2 })), '03 14 25', 'zwei Läufer gleichmäßig');
assert.strictEqual(lit(F('multi', 5, { runners: 2 })).split(' ').length, 5, 'ungerade: volle Runde');
const tr = F('trail', 5, { trail: 2 });
assert.deepStrictEqual(tr[2].map((c) => (c ? +c[1].toFixed(2) : 0)), [0.33, 0.67, 1, 0, 0], 'Nachleuchten: Schweif wird dunkler');
assert.deepStrictEqual(tr[0].map((c) => (c ? +c[1].toFixed(2) : 0)), [1, 0, 0, 0.33, 0.67], 'Schweif rundum');
assert.strictEqual(lit(F('build', 3)), '0 01 012');
assert.strictEqual(lit(F('unbuild', 3)), '012 12 2');
assert.strictEqual(lit(F('centerout', 6)), '23 14 05', 'Mitte → außen');
assert.strictEqual(lit(F('outcenter', 6)), '05 14 23', 'außen → Mitte');
assert.strictEqual(lit(F('centerout', 5)), '2 13 04', 'ungerade: Mitte allein');
assert.strictEqual(lit(F('colors', 3)), '012 012');
assert.strictEqual(lit(frames({ kind: 'alternate', colors: [R] }, 4)), '02 13', 'Wechselblinken mit 1 Farbe');
assert.ok(frames({ kind: 'alternate', colors: [R] }, 4).every((f) => f.every((c) => !c || c[0] === R)), '1 Farbe bleibt');
const rb = frames({ kind: 'rainbow', colors: [], count: 4 }, 3);
assert.strictEqual(rb.length, 4); assert.strictEqual(rb[0][0][0], '#ff0000', 'Regenbogen beginnt rot');
const pu = F('pulse', 4, { count: 4 });
assert.deepStrictEqual(pu.map((f) => +f[0][1].toFixed(2)), [1, 0.5, 0, 0.5], 'Pulsieren hell → dunkel → hell');
const wv = F('wave', 4, { count: 4 });
assert.ok(wv.every((f) => f.length === 4) && wv.length === 4, 'Welle: je Schritt alle Lampen');
assert.ok(Math.abs(wv[0][0][1] - 1) < 1e-9 && Math.abs(wv[1][1][1] - 1) < 1e-9, 'Welle wandert eine Lampe weiter');
for (const k of KIND_KEYS) assert.ok(frames({ kind: k, colors: [R], count: 6, width: 2, runners: 2, trail: 2 }, 5).length > 0, 'Art ' + k);

// ---------------------------------------------------------------- Kanalwerte
const two = [vega(10), vega(11)];
const base = baseOf(two).map(([f, c]) => [f, c, c === 1 ? 150 : c === 2 ? 200 : 0]);   // Szene: Strobe und Makro an
const steps = makeSteps({ kind: 'chase', slots: orderSlots(two, 'room'), all: two, colors: [R], fadeIn: 500, hold: 1000, base, othersOff: true, note: 'Lauflicht' });
assert.strictEqual(steps.length, 2); assert.strictEqual(steps[0].note, 'Lauflicht 1'); assert.strictEqual(steps[0].fadeIn, 500); assert.strictEqual(steps[0].hold, 1000);
const ch = (s, f) => s.values.filter((v) => v[0] === f).map((v) => v[2]);
assert.deepStrictEqual(ch(steps[0], 10), [255, 0, 0, 0, 255, 0, 0, 0], 'an: Dimmer voll, Strobe offen, Makro aus, rot');
assert.deepStrictEqual(ch(steps[0], 11), [0, 0, 0, 0, 0, 0, 0, 0], 'aus: dunkel, Strobe offen, Makro aus');
// übrige nicht aus: nicht gewählte Lampe bleibt wie in der Vorlage
const st2 = makeSteps({ kind: 'chase', slots: [[two[0]]], all: two, colors: [R], fadeIn: 0, hold: null, base, othersOff: false });
assert.deepStrictEqual(ch(st2[0], 11), [0, 150, 200, 0, 0, 0, 0, 0], 'nicht gewählt, übrige nicht aus: unverändert');
assert.strictEqual(st2[0].hold, null, 'bis Weiter');
// Warm-/Kaltweiß: Dimmer und beide Weiß an, Strobe auf „offen“ (10), nicht 0 (= zu)
const w = [ww(20)];
const sw = makeSteps({ kind: 'colors', slots: [[w[0]]], all: w, colors: ['#ffffff'], fadeIn: 0, hold: 0, base: baseOf(w), othersOff: true });
assert.deepStrictEqual(ch(sw[0], 20), [255, 255, 255, 10], 'WW/CW leuchtet, Shutter offen');
// Eurolite LED Theatre CW/WW: Farbtemperatur-Kanal mit Stufen („Nothing“ = 0) bleibt aus, sonst liefe Stufe 9 statt Weiß
const th = { qlcId: 30, name: 'COB', x: 0, z: 0, strobeMap: null, colorWheel: null, channels: [{ role: 'white' }, { role: 'white' }, { role: 'dimmer' }, { role: 'strobe' },
  { role: 'cct', caps: [{ min: 0, max: 0, name: 'Nothing' }, { min: 1, max: 15, name: 'Color temperature 1' }] }] };
const thb = baseOf([th]).map(([f, c]) => [f, c, c === 4 ? 128 : 0]);
assert.deepStrictEqual(ch(makeSteps({ kind: 'colors', slots: [[th]], all: [th], colors: ['#ffffff'], fadeIn: 0, hold: 0, base: thb, othersOff: true })[0], 30), [255, 255, 255, 0, 0], 'Theatre: weiß, Programm aus');
// Helligkeit (Nachleuchten) über den Dimmer
const tl = makeSteps({ kind: 'trail', trail: 1, slots: orderSlots(two, 'room'), all: two, colors: [R], fadeIn: 0, hold: 0, base: baseOf(two), othersOff: true });
assert.deepStrictEqual(ch(tl[0], 11).slice(0, 1), [128], 'Schweif: halbe Helligkeit');
// Hilfen
assert.strictEqual(openShutterValue({ strobeMap: null }), 0);
assert.strictEqual(openShutterValue({ strobeMap: [{ min: 0, max: 255, kind: 'closed' }] }), null);
assert.strictEqual(noFunctionValue({ caps: [{ min: 0, max: 5, name: 'Program 1' }, { min: 6, max: 9, name: 'No function' }] }), 6);
assert.strictEqual(noFunctionValue({}), null);
console.log('seqgen.test: alles ok');
