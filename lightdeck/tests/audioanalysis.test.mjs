// Offline-Test (Node, ohne Server): Musik-Analyse (web/js/core/audioanalysis.js) und Vorschläge des Generators
// (web/js/core/musicgen.js) mit künstlichen Signalen – Klick-Spuren mit bekanntem Tempo, laute/leise Blöcke, Aufbau mit Drop.
// Klein gehalten (8000 Hz, kurze Stücke), damit es im Container mit wenig Speicher schnell läuft.
//   node lightdeck/tests/audioanalysis.test.mjs
import assert from 'node:assert';
import { analyse, mixDown, tempo, onsets, toDb, energy } from '../web/js/core/audioanalysis.js';
import { liveProposal, resolveLive, showProposal, showTracks, showMarkers, moveBorder, splitSection, mergeSection, setKind, bandIndex,
  sceneSpec, effectsNeeded, scenesNeeded, LIVE_MOODS, uniqueName, wavBytes } from '../web/js/core/musicgen.js';

const RATE = 8000;
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };

/** Klick-Spur: kurze, abklingende Rausch-Stöße je Schlag, leises Grundrauschen; amp(t) = Lautstärke je Sekunde */
function clicks(bpm, sec, amp = () => 0.6, offset = 0.05) {
  const n = Math.round(sec * RATE), out = new Float32Array(n), period = 60 / bpm;
  for (let i = 0; i < n; i++) out[i] = rnd() * 0.01;
  for (let t = offset; t < sec; t += period) {
    const a = amp(t), i0 = Math.round(t * RATE);
    for (let j = 0; j < RATE * 0.03 && i0 + j < n; j++) out[i0 + j] += rnd() * a * Math.exp(-j / (RATE * 0.006));
  }
  return out;
}
/** Musikartig: Ton + Rauschen in der Lautstärke amp(t), dazu Schläge */
function blocks(bpm, sec, amp) {
  const c = clicks(bpm, sec, (t) => amp(t) * 1.2);
  for (let i = 0; i < c.length; i++) { const t = i / RATE; c[i] += amp(t) * (0.5 * Math.sin(2 * Math.PI * 220 * t) + 0.3 * rnd()); }
  return c;
}
let ok = 0;
const check = (name, fn) => { fn(); ok++; console.log('✔', name); };

// ---------------------------------------------------------------- Tempo
for (const bpm of [90, 120, 128]) {
  check(`Tempo ${bpm} BPM aus Klick-Spur (±2)`, () => {
    const a = analyse(clicks(bpm, 30), RATE);
    assert.ok(Math.abs(a.bpm - bpm) <= 2, `geschätzt ${a.bpm}`);
    assert.ok(Math.abs(a.bpm - bpm) <= 0.5, `fein: ${a.bpm}`);
    // erster Schlag bei 50 ms (± 20 ms) und Raster passt über das ganze Stück
    const beatMs = 60000 / bpm;
    const off = ((a.offset - 50) % beatMs + beatMs) % beatMs;
    assert.ok(off < 20 || beatMs - off < 20, `Versatz ${a.offset}`);
    const last = a.beats[a.beats.length - 1], k = Math.round((last - 50) / beatMs);
    assert.ok(Math.abs(last - (50 + k * beatMs)) < 60, `letzter Schlag ${last} weicht ab`);
    assert.ok(a.confidence > 1.3, 'deutlicher Schlag: ' + a.confidence);
  });
}
check('Tempo: zu kurz → null', () => { assert.strictEqual(tempo(onsets(toDb(energy(clicks(120, 2), 80)))), null); });
check('Tempo mit Musik-Blöcken (Ton, Rauschen, Schläge) 100 BPM', () => {
  const a = analyse(blocks(100, 40, (t) => (Math.floor(t / 10) % 2 ? 0.5 : 0.15)), RATE);
  assert.ok(Math.abs(a.bpm - 100) <= 2, 'geschätzt ' + a.bpm);
});

// ---------------------------------------------------------------- Mono, niedrigere Abtastrate
{
  const L = new Float32Array(32000).fill(0.5), R = new Float32Array(32000).fill(-0.1);
  let yields = 0;
  const m = await mixDown([L, R], 32000, 8000, { chunk: 1000, yieldEvery: async () => { yields++; } });
  assert.strictEqual(m.rate, 8000); assert.strictEqual(m.data.length, 8000);
  assert.ok(Math.abs(m.data[100] - 0.2) < 1e-6); assert.ok(yields >= 7, 'Pausen zwischen den Stücken');
  const same = await mixDown([L], 8000, 11025);
  assert.strictEqual(same.rate, 8000, 'nie hochrechnen');
  ok++; console.log('✔ mixDown: Stereo 32 kHz → Mono 8 kHz (Mittelwert), in Stücken');
}

// ---------------------------------------------------------------- Abschnitte
const kinds = (a) => a.sections.map((s) => s.kind).join(' ');
check('Abschnitte: leise/laut/leise/laut je 20 s → 4 Abschnitte, Grenzen ±1,5 s, Break in der Mitte', () => {
  const a = analyse(blocks(120, 80, (t) => (Math.floor(t / 20) % 2 ? 0.6 : 0.06)), RATE);
  assert.strictEqual(a.sections.length, 4, kinds(a) + ' ' + JSON.stringify(a.sections.map((s) => s.start)));
  [0, 20000, 40000, 60000].forEach((t, i) => assert.ok(Math.abs(a.sections[i].start - t) <= 1500, `Grenze ${i}: ${a.sections[i].start}`));
  assert.strictEqual(a.sections[3].end, a.duration);
  assert.strictEqual(a.sections[0].kind, 'quiet');
  assert.ok(['loud', 'drop'].includes(a.sections[1].kind), kinds(a));
  assert.strictEqual(a.sections[2].kind, 'break', kinds(a));
  assert.ok(['loud', 'drop'].includes(a.sections[3].kind), kinds(a));
  assert.ok(a.curve.length >= 790 && a.curve.every((v) => v >= 0 && v <= 1), 'Verlauf 0–1 je 100 ms');
});
check('Abschnitte: Grenzen auf den Takt gerückt (120 BPM → 2-s-Takte)', () => {
  const a = analyse(blocks(120, 60, (t) => (t >= 31 ? 0.6 : 0.06)), RATE);
  assert.strictEqual(a.sections.length, 2, kinds(a));
  const bar = 2000, s = a.sections[1].start - a.offset;
  assert.ok(Math.abs(s / bar - Math.round(s / bar)) < 0.01, 'auf Takt: ' + a.sections[1].start);
});
check('Abschnitte: Aufbau (lauter werdend) und danach Drop', () => {
  const a = analyse(blocks(128, 64, (t) => (t < 16 ? 0.05 : t < 40 ? 0.05 + (t - 16) / 24 * 0.25 : 0.7)), RATE);
  const k = a.sections.map((s) => s.kind);
  assert.ok(k.includes('build'), 'Aufbau: ' + k);
  assert.strictEqual(k[k.length - 1], 'drop', 'Drop am Ende: ' + k);
});
check('Abschnitte: gleichmäßig laut → ein Abschnitt; kurze Datei bleibt heil', () => {
  const one = analyse(blocks(120, 40, () => 0.5), RATE);
  assert.strictEqual(one.sections.length, 1); assert.strictEqual(one.sections[0].kind, 'mid', 'gleichmäßig: mittel');
  const a = analyse(clicks(120, 5), RATE);
  assert.ok(a.sections.length >= 1 && a.sections[0].start === 0);
});
check('Spitzen: einzelne laute Schläge werden gefunden', () => {
  const sig = blocks(120, 40, () => 0.2);
  for (const t of [10, 25]) for (let j = 0; j < 400; j++) sig[t * RATE + j] += Math.exp(-j / 80) * (j % 2 ? 1 : -1);
  const a = analyse(sig, RATE);
  for (const t of [10000, 25000]) assert.ok(a.peaks.some((p) => Math.abs(p.t - t) < 100), `Spitze bei ${t}: ${JSON.stringify(a.peaks)}`);
});

// ---------------------------------------------------------------- Vorschlag Live-Musik
const names = { pulse: 'Bass-Puls', colors: 'Farbwechsel', chase: 'Lauflicht', sparkle: 'Funkeln', page: 'Musik', fmt: (a, g) => `${a} – ${g}` };
const groups = [{ key: 'gr0', name: 'Front', qlcGid: 0, fixtures: ['fx0', 'fx1', 'fx2'] }, { key: 'gr1', name: 'Decke', qlcGid: 1, fixtures: ['fx3', 'fx4'] }];
const pal = ['#ff0040', '#00a0ff', '#ffd000', '#a000ff'];
check('Band je Rolle (Lautstärke 0, Bass 1, Höhen = letztes Band)', () => {
  assert.deepStrictEqual(['volume', 'bass', 'mids', 'highs'].map((r) => bandIndex(r, 4)), [0, 1, 2, 4]);
  assert.deepStrictEqual(['volume', 'bass', 'mids', 'highs'].map((r) => bandIndex(r, 1)), [0, 1, 1, 1]);
  assert.deepStrictEqual(['bass', 'mids', 'highs'].map((r) => bandIndex(r, 16)), [1, 6, 16]);
});
check('Live-Vorschlag je Stimmung: Funktionen, Auslöser, Seite; Schwellen ruhig > mittel > Party', () => {
  const p = { calm: null, mid: null, party: null };
  for (const m of Object.keys(p)) p[m] = liveProposal({ mood: m, groups, palette: pal, names, taken: new Set(['Bass-Puls']) });
  const party = p.party;
  assert.ok(party.functions.some((f) => f.kind === 'scene' && f.name === 'Bass-Puls (2)'), 'freier Name');
  assert.ok(party.functions.filter((f) => f.kind === 'matrix' && f.algorithm === 'Funkeln').length === 2, 'Funkeln je Gruppe');
  assert.ok(party.functions.some((f) => f.kind === 'sequence'), 'Farbwechsel als Sequenz');
  const bass = party.triggers.find((tr) => tr.band === 1);
  assert.strictEqual(bass.action, 'fader'); assert.strictEqual(party.functions.find((f) => f.key === bass.fn).kind, 'scene');
  const vol = (m) => p[m].triggers.find((tr) => tr.band === 0 && tr.action === 'trigger');
  assert.ok(vol('calm').max > vol('mid').max && vol('mid').max > vol('party').max, 'Schwellen');
  assert.ok(p.party.triggers.length > p.calm.triggers.length, 'Party mehr Auslöser');
  assert.ok(p.calm.functions.find((f) => f.kind === 'sequence').hold > p.party.functions.find((f) => f.kind === 'sequence').hold, 'ruhig langsamer');
  assert.strictEqual(party.page.name, 'Musik'); assert.ok(party.page.on);
  assert.deepStrictEqual(Object.keys(LIVE_MOODS), ['calm', 'mid', 'party']);
});
check('Live-Vorschlag bearbeiten: Funktion abwählen → Auslöser fällt weg, vorhandene Funktion als Ziel bleibt', () => {
  const p = liveProposal({ mood: 'mid', groups, palette: pal, names, bands: 4 });
  const sp = p.functions.find((f) => f.algorithm === 'Funkeln'); sp.on = false;
  p.triggers[0].fn = 77;   // vorhandene Funktion (QLC+-ID)
  const r = resolveLive(p);
  assert.ok(!r.functions.includes(sp));
  assert.ok(!r.triggers.some((tr) => tr.fn === sp.key));
  assert.ok(r.triggers.some((tr) => tr.fn === 77));
  assert.ok(!r.page.items.includes(sp.key));
  p.page.on = false; assert.strictEqual(resolveLive(p).page, null);
  assert.strictEqual(uniqueName('A', new Set(['A', 'A (2)'])), 'A (3)');
});

// ---------------------------------------------------------------- Vorschlag Show
const an = analyse(blocks(120, 80, (t) => (Math.floor(t / 20) % 2 ? 0.6 : 0.06)), RATE);
check('Show-Vorschlag: Stimmung je Abschnitt, Effekte, Spuren mit Musik/Licht/Effekte/Akzente, Marker, Überblenden', () => {
  const p = showProposal(an, { mood: 'party', palette: pal, accents: true });
  assert.strictEqual(p.sections.length, 4);
  assert.ok(p.sections.every((s) => s.scene === 'new:' + s.kind));
  assert.ok(p.sections.some((s) => s.effect && s.effectOn), 'Effekte in lauten Teilen');
  assert.ok(scenesNeeded(p).includes('quiet') && effectsNeeded(p).length);
  const ids = { audio: 5, scenes: Object.fromEntries(scenesNeeded(p).map((k, i) => [k, 100 + i])),
    effects: Object.fromEntries(effectsNeeded(p).map((k, i) => [k, 200 + i])), accent: 300 };
  const tr = showTracks(p, ids, { names: { music: 'Musik', light: 'Licht', effects: 'Effekte', accents: 'Akzente' } });
  assert.deepStrictEqual(tr.map((x) => x.name), p.accents.length ? ['Musik', 'Licht', 'Effekte', 'Akzente'] : ['Musik', 'Licht', 'Effekte']);
  assert.deepStrictEqual(tr[0].items, [{ function: 5, start: 0, duration: an.duration }]);
  const light = tr[1].items;
  assert.strictEqual(light.length, 4);
  light.forEach((it, i) => { assert.strictEqual(it.start, p.sections[i].start); assert.strictEqual(it.duration, p.sections[i].end - p.sections[i].start); });
  // Überblenden: Ausblenden des einen = Einblenden des nächsten; ins Laute (Drop) ohne Einblenden
  for (let i = 0; i < 3; i++) assert.strictEqual(light[i].fadeOut, light[i + 1].fadeIn);
  assert.ok(light[1].fadeIn <= 400);
  const mk = showMarkers(p, { quiet: 'Ruhig', mid: 'Mittel', loud: 'Laut', build: 'Aufbau', drop: 'Drop', break: 'Break', intro: 'Intro', outro: 'Outro' });
  assert.strictEqual(mk.length, 4); assert.strictEqual(mk[0].name, 'Intro'); assert.strictEqual(mk[2].name, 'Break');
  assert.ok(mk.every((m, i) => m.t === p.sections[i].start && /^#[0-9a-f]{6}$/.test(m.color)));
  // Effekte im Takt: Start auf einem Schlag
  for (const it of tr[2].items) { const k = (it.start - p.offset) / p.beatMs; assert.ok(Math.abs(k - Math.round(k)) < 0.01 || it.start === 0, 'auf Schlag ' + it.start); }
});
check('Show-Vorschlag: vorhandene Szenen statt neuer, ruhig ohne Akzente', () => {
  const p = showProposal(an, { mood: 'calm', palette: pal, accents: true, existing: { quiet: 11, loud: 12, drop: 12 } });
  assert.strictEqual(p.sections[0].scene, 11); assert.ok(p.sections.some((s) => s.scene === 12));
  assert.ok(!scenesNeeded(p).includes('quiet'));
  assert.strictEqual(p.accents.length, 0, 'ruhig: keine Akzente');
});
check('Show bearbeiten: Grenze verschieben (begrenzt), teilen, zusammenlegen, Art ändern', () => {
  const p = showProposal(an, { mood: 'mid', palette: pal });
  moveBorder(p, 1, 25000); assert.strictEqual(p.sections[1].start, 25000); assert.strictEqual(p.sections[0].end, 25000);
  moveBorder(p, 1, 999999); assert.ok(p.sections[1].start <= p.sections[1].end - 1000, 'nicht über den nächsten Abschnitt');
  moveBorder(p, 1, 25000);
  const n = p.sections.length;
  splitSection(p, 30000); assert.strictEqual(p.sections.length, n + 1); assert.strictEqual(p.sections[2].start, 30000);
  splitSection(p, 30200); assert.strictEqual(p.sections.length, n + 1, 'zu nah an einer Grenze: nicht teilen');
  mergeSection(p, 2); assert.strictEqual(p.sections.length, n); assert.strictEqual(p.sections[1].end, p.sections[2].start);
  setKind(p, 0, 'drop'); assert.strictEqual(p.sections[0].kind, 'drop'); assert.strictEqual(p.sections[0].scene, 'new:drop');
  assert.ok(p.sections.every((s, i) => i === 0 || s.start === p.sections[i - 1].end));
});
check('Szenen-Farben je Art und Stimmung (ruhig dunkler)', () => {
  const q = sceneSpec('quiet', pal, 'calm'), l = sceneSpec('loud', pal, 'party');
  assert.ok(q.level < l.level); assert.ok(l.colors.length >= 2); assert.ok(q.colors.every((c) => /^#[0-9a-f]{6}$/.test(c)));
});
check('WAV erzeugen (für Browser-Test): Kopf und Länge', () => {
  const b = wavBytes(new Float32Array(800).fill(0.5), 8000);
  assert.strictEqual(b.length, 44 + 1600);
  assert.strictEqual(String.fromCharCode(...b.slice(0, 4)), 'RIFF'); assert.strictEqual(String.fromCharCode(...b.slice(8, 12)), 'WAVE');
});
console.log(`\nAlle ${ok} Prüfungen ok`);
