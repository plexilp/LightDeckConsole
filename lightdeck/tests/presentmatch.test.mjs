// Offline-Test (Node, ohne Server): Zuordnung Präsentation → Lied + Teil (web/js/core/presentmatch.js, Paket 5).
//   node lightdeck/tests/presentmatch.test.mjs
import assert from 'node:assert';
import { normTitle, matchSong, parseLabel, choosePart, decide, cleanEvent, learnSong, learnPart, itemId, cleanText, LIMITS } from '../web/js/core/presentmatch.js';

// Titel normalisieren: Umlaute, Satzzeichen, Groß/klein, Nummern vorne, Klammern, Endungen
assert.strictEqual(normTitle('Großer Gott, wir loben dich!'), 'grosser gott wir loben dich');
assert.strictEqual(normTitle('GROSSER GOTT wir loben Dich'), 'grosser gott wir loben dich');
assert.strictEqual(normTitle('EG 331 – Großer Gott, wir loben dich'), 'grosser gott wir loben dich');
assert.strictEqual(normTitle('123. Herr, deine Güte (Live) [Kinder]'), 'herr deine guete');
assert.strictEqual(normTitle('Herr deine Guete.sng'), 'herr deine guete');
assert.strictEqual(normTitle('Señor, ten piedad'), 'senor ten piedad');
assert.strictEqual(normTitle('10.000 Reasons'), '10 000 reasons', 'Zahl als Teil des Titels bleibt');
assert.strictEqual(normTitle('Lied 12: Laudato si'), 'laudato si');

const songs = [
  { id: 'gg', title: 'Großer Gott, wir loben dich', parts: [{ kind: 'verse', name: 'Strophe' }, { kind: 'chorus', name: 'Refrain' }, { kind: 'verse', name: 'Strophe' }, { kind: 'chorus', name: 'Refrain' }, { kind: 'bridge', name: 'Bridge' }] },
  { id: 'hg', title: 'Herr, deine Güte', parts: [{ kind: 'intro', name: 'Intro' }, { kind: 'verse', name: 'Strophe 1' }, { kind: 'verse', name: 'Strophe 2' }, { kind: 'ending', name: 'Schluss' }] },
  { id: 'ls', title: 'Laudato si', parts: [{ kind: 'chorus', name: 'Refrain' }] },
  { id: 'a1', title: 'Amazing Grace', parts: [] },
  { id: 'a2', title: 'Amazing Love', parts: [] },
];

// Lied finden
assert.strictEqual(matchSong({ title: 'grosser gott wir loben dich' }, songs).how, 'exact');
assert.deepStrictEqual([matchSong({ title: 'Großer Got, wir lobn dich' }, songs).song, matchSong({ title: 'Großer Got, wir lobn dich' }, songs).how], ['gg', 'fuzzy'], 'Tippfehler');
assert.strictEqual(matchSong({ title: 'EG 331 Großer Gott' }, songs).song, 'gg', 'Anfang des Titels (ganze Wörter)');
assert.strictEqual(matchSong({ title: 'Amazing' }, songs).song, null, 'mehrdeutig → kein Treffer');
const unk = matchSong({ title: 'Amazing Grac' }, songs);
assert.strictEqual(unk.song, 'a1', 'ein klarer Tippfehler-Treffer');
const none = matchSong({ title: 'Ganz anderes Lied' }, songs);
assert.deepStrictEqual([none.song, none.how], [null, '']);
assert.ok(Array.isArray(none.suggest));
assert.strictEqual(matchSong({ title: 'Großer' }, songs).song, null, 'ein kurzes Wort reicht nicht');
// gelernt geht vor (Kennung, dann Titel)
const map = learnSong({}, { source: 'openlp', ref: 'item-7', title: 'Te Deum (deutsch)', song: 'gg' });
assert.deepStrictEqual(matchSong({ source: 'openlp', ref: 'item-7', title: 'egal' }, songs, map), { song: 'gg', title: 'Großer Gott, wir loben dich', how: 'learned', score: 1, suggest: [] });
assert.strictEqual(matchSong({ source: 'propresenter', title: 'Te Deum (Deutsch)' }, songs, map).song, 'gg', 'gelernter Titel, andere Quelle');
assert.strictEqual(matchSong({ title: 'x' }, songs, { songs: [{ title: 'x', song: 'gibtsnicht' }] }).song, null, 'gelerntes Lied gelöscht');

// Marken lesen (Quellen und Sprachen)
const L = (s) => { const r = parseLabel(s); return r ? `${r.kind || r.type}${r.num ? r.num : ''}` : null; };
for (const [lab, want] of [
  ['V1', 'verse1'], ['C1', 'chorus1'], ['B1', 'bridge1'], ['P', 'prechorus'], ['I', 'intro'], ['E', 'ending'], ['O', null],   // OpenLP
  ['Verse 1', 'verse1'], ['Chorus', 'chorus'], ['Pre-Chorus', 'prechorus'], ['Bridge 2', 'bridge2'], ['Tag', 'ending'], ['Outro', 'outro'], // ProPresenter
  ['Vers 1', 'verse1'], ['Refrain', 'chorus'], ['Strophe 2', 'verse2'], ['2. Strophe', 'verse2'], ['Brücke', 'bridge'], ['Schluss', 'ending'], // SongBeamer/deutsch
  ['[Refrain]', 'chorus'], ['[Lesung]', 'reading'], ['Ansage', 'other'], ['Predigt', 'other'],   // PowerPoint-Notizen
  ['Couplet 3', 'verse3'], ['Coro', 'chorus'], ['Estrofa 2', 'verse2'], ['Zwrotka 1', 'verse1'], ['Refren', 'chorus'], ['Puente', 'bridge'], ['Vorspiel', 'intro'],
  ['Zwischenspiel', 'instrumental'], ['S2', 'verse2'], ['R', 'chorus'], ['Hallo Welt', null], ['', null],
]) assert.strictEqual(L(lab), want, 'Marke ' + lab);
assert.strictEqual(parseLabel('Tag 2', { parts: [{ label: 'tag 2', kind: 'outro' }] }).kind, 'outro', 'gelernte Marke geht vor');

// Teil wählen: Drehbuch V1 → C1 → V2 → C1 → B1 (Teile „Strophe“/„Refrain“ mehrfach in der Reihenfolge)
const gg = songs[0].parts;
let cur = -1;
for (const [lab, want] of [['V1', 0], ['C1', 1], ['V2', 2], ['C1', 3], ['B1', 4], ['V1', 0], ['V2', 2], ['C1', 3]]) {
  cur = choosePart(gg, lab, null, cur); assert.strictEqual(cur, want, `${lab} → ${want}`);
}
assert.strictEqual(choosePart(gg, 'V2', null, 2), 2, 'gleiche Strophe, nächste Folie: bleibt');
// Vorkommen in der Präsentation (OpenLP/ProPresenter kennen die Folge): Sprung direkt zum zweiten Refrain
assert.strictEqual(choosePart(gg, 'Chorus', null, 0, 2), 3, 'zweiter Chorus = zweiter Refrain');
assert.strictEqual(choosePart(gg, 'C1', null, 3, 1), 1, 'zurück zum ersten Refrain');
assert.strictEqual(choosePart(gg, 'C1', null, 0, 5), 1, 'mehr Vorkommen als Teile: der nächste');
assert.strictEqual(decide({ title: 'Großer Gott, wir loben dich', label: 'Chorus', occ: 2 }, songs, null, { song: 'gg', index: 0 }).index, 3);
assert.strictEqual(cleanEvent({ occ: 'x' }).occ, 0);
assert.strictEqual(choosePart(gg, 'Chorus', null, 3), 3, 'gleicher Refrain bleibt');
assert.strictEqual(choosePart(gg, 'E', null, 1), -1, 'Art fehlt im Lied → Teil bleibt');
assert.strictEqual(choosePart(gg, 'Hallo', null, 1), -1);
// Teil mit Nummer im Namen
const hg = songs[1].parts;
assert.strictEqual(choosePart(hg, 'Verse 2', null, -1), 2);
assert.strictEqual(choosePart(hg, 'Strophe 1', null, 2), 1, 'gleicher Name');
assert.strictEqual(choosePart(hg, 'Ending', null, 0), 3);

// Entscheidung
const d1 = decide({ source: 'openlp', title: 'Großer Gott, wir loben dich', type: 'song', label: 'C1', ref: 'x1' }, songs, null, { song: 'gg', index: 0 });
assert.deepStrictEqual([d1.action, d1.song, d1.index, d1.partKind], ['part', 'gg', 1, 'chorus']);
assert.strictEqual(decide({ source: 'openlp', title: 'Unbekannt', type: 'song', label: 'V1' }, songs).action, 'unknown');
assert.strictEqual(decide({ source: 'openlp', title: 'Johannes 3,16', type: 'reading' }, songs).action, 'other');
assert.strictEqual(decide({ source: 'openlp', title: 'Johannes 3,16', type: 'reading' }, songs).type, 'reading');
assert.strictEqual(decide({ source: 'powerpoint', title: 'Gottesdienst', label: '[Lesung]' }, songs).type, 'reading', 'Art aus der Notiz-Marke');
assert.strictEqual(decide({ source: 'openlp', title: '', type: 'blank' }, songs).action, 'blank');
assert.strictEqual(decide({ source: 'songbeamer', title: 'Laudato si', label: 'Hallo' }, songs).action, 'song', 'Lied ohne passenden Teil');
assert.strictEqual(decide({ source: 'propresenter', title: 'Laudato si' }, songs).type, 'song', 'ohne Art: Lied');
// Nicht-Lied, aber gelernt → doch ein Lied
const m2 = learnSong(null, { source: 'openlp', ref: 'r9', title: 'Psalm 23', song: 'ls' });
assert.strictEqual(decide({ source: 'openlp', ref: 'r9', title: 'Psalm 23', type: 'other', label: 'C1' }, songs, m2).action, 'part');

// fremde Daten: gekürzt, ohne Steuerzeichen, Art nur bekannte Werte
const big = cleanEvent({ source: 'OpenLP', title: 'x'.repeat(5000) + '\u0000\u001b', label: 'y'.repeat(500), text: 'z'.repeat(9999), type: '<script>', index: 1e12, ref: 7 });
assert.deepStrictEqual([big.title.length, big.label.length, big.text.length, big.type, big.index, big.source, big.ref], [LIMITS.title, LIMITS.label, LIMITS.text, '', -1, 'openlp', '7']);
assert.strictEqual(cleanText('a\u0007b\nc\u200b'), 'a b c');
assert.strictEqual(itemId({ type: 'blank', title: 'x' }), '');
assert.strictEqual(itemId({ source: 'openlp', title: 'Großer Gott!' }), itemId({ source: 'openlp', title: 'grosser gott' }));

// Lernen: ersetzt gleiche Kennung/Titel, höchstens 500
let lm = {};
for (let i = 0; i < 520; i++) lm = learnSong(lm, { source: 'openlp', ref: 'r' + i, title: 'T' + i, song: 'gg' });
assert.strictEqual(lm.songs.length, 500);
lm = learnSong(lm, { source: 'openlp', ref: 'r519', title: 'neu', song: 'hg' });
assert.strictEqual(lm.songs.filter((x) => x.ref === 'r519').length, 1);
assert.strictEqual(lm.songs[0].song, 'hg');
lm = learnPart(lm, 'Tag', 'outro'); lm = learnPart(lm, 'tag', 'ending');
assert.deepStrictEqual(lm.parts, [{ label: 'tag', kind: 'ending' }]);
assert.deepStrictEqual(learnPart({}, 'x', 'nonsense').parts, [], 'nur bekannte Arten');

console.log('presentmatch: alle Prüfungen bestanden');
