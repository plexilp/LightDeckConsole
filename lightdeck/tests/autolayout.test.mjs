// Offline-Test (Node, ohne Server): Layout „Automatisch“ (web/js/core/autolayout.js) – welche Seiten entstehen, leere fehlen,
// Ordner und Lieder auf „Stimmungen“, Knopf + Fader je Effekt, Fader + Farbe je Gruppe, Ablauf-/Show-Elemente, Musik nur mit Regeln,
// stabile IDs beim Neu-Erzeugen, Signatur, Kopie mit eigenen IDs.
//   node lightdeck/tests/autolayout.test.mjs
import assert from 'node:assert';
import { buildAutoPages, autoSignature, copyAutoPages } from '../web/js/core/autolayout.js';

const fn = (q, type, name, path = '') => ({ id: 'fn' + q, qlcFid: q, type, name, path });
const kinds = (pages) => pages.map((p) => p.kind);
const page = (pages, k) => pages.find((p) => p.kind === k);

// leeres Projekt: nur „Alle Funktionen“
assert.deepStrictEqual(kinds(buildAutoPages({ functions: [] })), ['all']);
assert.deepStrictEqual(kinds(buildAutoPages(null)), ['all']);

// nur Szenen ohne Ordner: Stimmungen ohne Überschriften, alphabetisch (natürlich: 2 vor 10)
{
  const p = buildAutoPages({ functions: [fn(1, 'scene', 'Szene 10'), fn(2, 'scene', 'Szene 2')] });
  assert.deepStrictEqual(kinds(p), ['all', 'moods']);
  assert.deepStrictEqual(page(p, 'moods').items.map((x) => [x.type, x.fn, x.sw]), [['fn', 'fn2', true], ['fn', 'fn1', true]]);
}

// volles Projekt
const functions = [
  fn(1, 'scene', 'Grundlicht'), fn(2, 'scene', 'Blau', 'Advent'), fn(3, 'scene', 'Strophe'), fn(4, 'scene', 'Refrain'),
  fn(5, 'matrix', 'Regenbogen'), fn(6, 'sequence', 'Lauf'), fn(7, 'collection', 'Alles'), fn(8, 'efx', 'Kreis'),
  fn(9, 'chaser', 'Lied 1'), fn(10, 'show', 'Konzert'), fn(11, 'collection', 'Lied-Teil'), fn(12, 'audio', 'Ton'),
];
const groups = [{ id: 'g1', name: 'Front', fixtures: ['fx1', 'fx2'] }, { id: 'g2', name: 'Leer', fixtures: [] }, { id: 'g3', name: 'Back', fixtures: ['fx3'] }];
const songs = [{ id: 's1', title: 'Halleluja', chaser: 9, order: ['b', 'a'], parts: [{ id: 'a', scene: 3 }, { id: 'b', scene: 4, coll: 11 }] }];
const src = { functions, groups, songs, audio: { bars: [{ function: 1 }, { function: 5 }, { function: 1 }, { function: 999 }] } };
const pages = buildAutoPages(src, { song: '♪ {title}' });
assert.deepStrictEqual(kinds(pages), ['all', 'moods', 'effects', 'groups', 'cues', 'music']);
assert.deepStrictEqual(pages.map((p) => p.id), ['au-all', 'au-moods', 'au-effects', 'au-groups', 'au-cues', 'au-music']);

// Stimmungen: ohne Ordner („Szenen“), Ordner „Advent“, dann das Lied in Lied-Reihenfolge (Refrain, Teil-Kollektion, Strophe)
assert.deepStrictEqual(page(pages, 'moods').items.map((x) => (x.type === 'label' ? '#' + x.text : x.fn)),
  ['#Szenen', 'fn1', '#Advent', 'fn2', '#♪ Halleluja', 'fn4', 'fn11', 'fn3']);
assert.strictEqual(page(pages, 'moods').items.find((x) => x.fn === 'fn11').sw, false, 'Kollektion ohne Farbfeld');

// Effekte: Tempo für Muster/Sequenz/Bewegung; je Effekt Knopf + Fader „Wiedergabe“; Lied-Kollektion nicht doppelt; Vorschau beim Muster
{
  const it = page(pages, 'effects').items;
  assert.deepStrictEqual(it[0], { id: 'aut-tempo', type: 'tempo', label: '', size: 'w', fns: ['fn8', 'fn6', 'fn5'], bpm: 120 });
  const fx = it.filter((x) => x.type === 'fn').map((x) => x.fn);
  assert.deepStrictEqual(fx, ['fn5', 'fn6', 'fn8', 'fn7']);
  for (const id of fx) {
    const i = it.findIndex((x) => x.type === 'fn' && x.fn === id);
    assert.deepStrictEqual([it[i + 1].type, it[i + 1].kind, it[i + 1].fn, it[i + 1].id], ['fader', 'playback', id, 'auf-' + id], 'Fader direkt nach dem Knopf');
  }
  assert.ok(it.find((x) => x.fn === 'fn5' && x.type === 'fn').pv && !it.find((x) => x.fn === 'fn6' && x.type === 'fn').pv);
  assert.strictEqual(it.filter((x) => x.type === 'label').length, 4);
}
// Gruppen: leere Gruppe fehlt; Überschrift, Fader „Helligkeit bestimmter Lampen“ mit der Gruppe, Farbe/an-aus
assert.deepStrictEqual(page(pages, 'groups').items.map((x) => [x.type, x.id, x.kind || x.group || x.text]),
  [['label', 'aul-groups-g1', 'Front'], ['fader', 'aug-g1', 'level'], ['gcolor', 'auc-g1', 'g1'], ['label', 'aul-groups-g3', 'Back'], ['fader', 'aug-g3', 'level'], ['gcolor', 'auc-g3', 'g3']]);
assert.deepStrictEqual(page(pages, 'groups').items[1].groups, ['g1']);
// Abläufe & Shows
assert.deepStrictEqual(page(pages, 'cues').items.map((x) => [x.type, x.fn || x.text]), [['label', 'Abläufe'], ['cue', 'fn9'], ['label', 'Shows'], ['show', 'fn10']]);
// Musik: Licht nach Musik + Ziele einmal, unbekannte Funktion fehlt
assert.deepStrictEqual(page(pages, 'music').items.map((x) => x.type + ':' + (x.fn || x.text || '')), ['audio:', 'label:Was die Musik startet', 'fn:fn1', 'fn:fn5']);
// ohne Regeln keine Musik-Seite, ohne Gruppen mit Lampen keine Gruppen-Seite
assert.deepStrictEqual(kinds(buildAutoPages({ ...src, audio: { bars: [] }, groups: [groups[1]] })), ['all', 'moods', 'effects', 'cues']);

// stabile IDs: neue Szene dazu – alle bisherigen Elemente behalten ihre IDs
{
  const ids = (ps) => new Set(ps.flatMap((p) => p.items.filter((x) => x.type !== 'label').map((x) => x.id)));
  const a = ids(pages), b = ids(buildAutoPages({ ...src, functions: [...functions, fn(13, 'scene', 'Neu')] }));
  for (const id of a) assert.ok(b.has(id), 'ID bleibt: ' + id);
  assert.ok(b.has('aum-fn13'));
  const all = pages.flatMap((p) => p.items.map((x) => x.id));
  assert.strictEqual(new Set(all).size, all.length, 'IDs eindeutig');
}

// Signatur: gleich bei gleichem Inhalt, anders bei neuer Szene, neuem Ordner, neuer Regel
{
  const s0 = autoSignature(src);
  assert.strictEqual(autoSignature({ ...src, functions: functions.map((f) => ({ ...f })) }), s0);
  assert.notStrictEqual(autoSignature({ ...src, functions: [...functions, fn(13, 'scene', 'Neu')] }), s0);
  assert.notStrictEqual(autoSignature({ ...src, functions: functions.map((f) => (f.qlcFid === 1 ? { ...f, path: 'X' } : f)) }), s0);
  assert.notStrictEqual(autoSignature({ ...src, audio: { bars: [{ function: 2 }] } }), s0);
}

// Kopie: „Alle Funktionen“ wird eine Seite mit allen Knöpfen, sonst gleiche Elemente mit neuen IDs, ohne Anzeige-Merker
{
  let n = 0;
  const named = pages.map((p) => ({ ...p, name: p.kind }));
  const c = copyAutoPages(named, functions, (pre) => pre + (++n));
  assert.strictEqual(c.length, pages.length);
  assert.deepStrictEqual(c[0].items.map((x) => x.fn), functions.map((f) => f.id));
  assert.ok(c.every((p) => p.items.every((x) => !/^au[a-z]-/.test(x.id) && !('sw' in x) && !('pv' in x))));
  assert.deepStrictEqual(c[3].items.map((x) => x.type), page(pages, 'groups').items.map((x) => x.type));
  assert.strictEqual(c[1].name, 'moods');
  c[2].items[0].fns.push('x');
  assert.strictEqual(page(pages, 'effects').items[0].fns.length, 3, 'tiefe Kopie');
}
console.log('autolayout: ok');
