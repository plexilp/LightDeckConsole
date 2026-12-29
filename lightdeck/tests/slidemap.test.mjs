// Offline-Test (Node, ohne Server): Folien-Zuordnung für eine PowerPoint-Datei mit allen Liedern (web/js/core/slidemap.js).
//   node lightdeck/tests/slidemap.test.mjs
import assert from 'node:assert';
import { suggest, resolve, cleanSlides, cleanFile, cleanStore, cleanFp, cleanLabel, isBoundary, titleSong, setBorder, moveBorder,
  removeBorder, setSong, setPart, setType, songRuns, SLIDE_LIMITS } from '../web/js/core/slidemap.js';
import { decide } from '../web/js/core/presentmatch.js';

const P = (kind, name) => ({ kind, name });
const songs = [
  { id: 'licht', title: 'Licht der Welt', parts: [P('verse', 'Strophe 1'), P('chorus', 'Refrain'), P('verse', 'Strophe 2'), P('chorus', 'Refrain')] },
  { id: 'meer', title: 'Meer der Gnade', parts: [P('verse', 'Strophe 1'), P('chorus', 'Refrain'), P('verse', 'Strophe 2'), P('chorus', 'Refrain'), P('bridge', 'Bridge'), P('chorus', 'Refrain')] },
  { id: 'berge', title: 'Über Berge und Täler', parts: [P('intro', 'Intro'), P('verse', 'Strophe 1'), P('chorus', 'Refrain'), P('verse', 'Strophe 2'), P('chorus', 'Refrain')] },
  { id: 'segen', title: 'Segne uns, o Herr', parts: [P('verse', 'Strophe 1'), P('verse', 'Strophe 2'), P('chorus', 'Refrain'), P('ending', 'Schluss')] },
  { id: 'anders', title: 'Ein ganz anderes Lied', parts: [P('verse', 'Strophe')] },
];

// vier Lieder ohne Titel und Trenner, Refrains wiederholt (so sieht die Datei des Users meist aus)
const L = {
  licht: {
    v1: 'Am Morgen bricht der Tag heran\nDie Dunkelheit muss weichen\nDein Strahl erhellt den Lebensplan\nwir sehen deine Zeichen',
    c: 'Du bist das Licht der Welt\ndas Licht, das niemals fällt\nDu leuchtest hell in uns hinein\nDu wirst mein Leuchten sein',
    v2: 'Wenn Schatten auf die Seele fällt\nund Nacht das Herz umgibt\ndann strahlt dein Glanz durch diese Welt\nweil uns dein Leuchten liebt',
  },
  meer: {
    v1a: 'Ich stand am Ufer, still und leer\nund sah die Wellen kommen',
    v1b: 'Die Brandung rief mich übers Meer\nich hab sie angenommen',
    c: 'Gnade wie ein weites Meer\nWellen tragen mich zu dir\nTiefe Gnade, Gnade so schwer\nflutet über mir',
    v2: 'Die Stürme toben um das Boot\ndie Gischt will mich verschlingen\ndoch du bist Anker in der Not\nich will von Rettung singen',
    b: 'Ozean, Ozean\nunendlich tief und weit\nOzean der Barmherzigkeit',
  },
  berge: {
    i: 'Hinauf!',
    v1: 'Der Weg ist steil, der Pfad ist schmal\ndie Füße werden müde\nich wandre durch das finstre Tal\nund suche deinen Frieden',
    c: 'Über Berge, über Täler\ngehst du mit mir Schritt für Schritt\nüber Gipfel, über Hänge\nnimmst du meine Lasten mit',
    v2: 'Wenn Felsen mir den Weg versperrn\nund Steine mich verletzen\ndann seh ich dich von fern so gern\nmeinen Fuß auf Pfade setzen',
  },
  segen: {
    v1: 'Behüte uns auf allen Wegen\nbewahre uns vor Leid\nbegleite uns mit deinem Segen\nin Zeit und Ewigkeit',
    v2: 'Schenk Frieden unseren Häusern\nschenk Ruhe unsrer Stadt\nlass Liebe wachsen, Hoffnung keimen\nwo niemand Hoffnung hat',
    c: 'Segne uns, o Herr, segne uns\nlass leuchten dein Gesicht\nSegne uns, o Herr, segne uns\nund gib uns dein Licht',
    e: 'Amen, Amen',
  },
};
const fileNoTitles = [
  L.licht.v1, L.licht.c, L.licht.v2, L.licht.c, L.licht.c,
  L.meer.v1a, L.meer.v1b, L.meer.c, L.meer.v2, L.meer.c, L.meer.b, L.meer.c,
  L.berge.i, L.berge.v1, L.berge.c, L.berge.v2, L.berge.c,
  L.segen.v1, L.segen.v2, L.segen.c, L.segen.c, L.segen.e,
].map((t) => ({ t }));
const plan = ['licht', 'meer', 'berge', 'segen'];

const want = [
  ['licht', 'verse 1'], ['licht', 'chorus'], ['licht', 'verse 2'], ['licht', 'chorus'], ['licht', ''],
  ['meer', 'verse 1'], ['meer', ''], ['meer', 'chorus'], ['meer', 'verse 2'], ['meer', 'chorus'], ['meer', 'bridge'], ['meer', 'chorus'],
  ['berge', 'intro'], ['berge', 'verse 1'], ['berge', 'chorus'], ['berge', 'verse 2'], ['berge', 'chorus'],
  ['segen', 'verse 1'], ['segen', 'verse 2'], ['segen', 'chorus'], ['segen', ''], ['segen', 'ending'],
];
/** Anteil richtiger Lieder je Folie */
const accuracy = (res, exp) => res.slides.filter((s, i) => s.song === exp[i][0]).length / exp.length;

// 1. ohne Titel und Trenner: Reihenfolge aus dem Ablauf, Zerlegung nach Wiederholungen
{
  const r = suggest(fileNoTitles, songs, { plan });
  assert.strictEqual(r.k, 4);
  assert.deepStrictEqual(r.segments.map((s) => [s.start, s.end, s.song, s.how]), [[0, 4, 'licht', 'plan'], [5, 11, 'meer', 'plan'], [12, 16, 'berge', 'plan'], [17, 21, 'segen', 'plan']]);
  assert.strictEqual(accuracy(r, want), 1);
  // Teile: Refrain = wiederholter Block, Strophen der Reihe nach, kurzes Intro/Schluss (einmaliger Block nach den Strophen = Bridge, weil das Lied eine hat)
  assert.deepStrictEqual(r.slides.map((s) => s.part), want.map((w) => w[1]));
  assert.deepStrictEqual(r.slides.map((s) => s.n), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  console.log(`ohne Titel/Trenner: ${Math.round(accuracy(r, want) * 100)} % der Folien im richtigen Lied, ${r.unsure} unsicher`);
  // Folgen: Folie → Lied + Teil (zweiter Refrain = zweites Vorkommen), über presentmatch.decide
  const file = { slides: fileNoTitles.map((s, i) => ({ t: s.t, b: false, song: r.slides[i].song, type: r.slides[i].type, part: r.slides[i].part, n: r.slides[i].n })) };
  assert.deepStrictEqual(resolve(file, 3), { type: 'song', songId: 'licht', label: 'chorus', occ: 2, start: 0 });
  assert.deepStrictEqual(resolve(file, 4), { type: 'song', songId: 'licht', label: 'chorus', occ: 2, start: 0 }, 'Refrain über zwei Folien: bleibt');
  assert.strictEqual(resolve(file, 99), null);
  const d = (i) => { const x = resolve(file, i); return decide({ source: 'powerpoint', type: 'song', songId: x.songId, label: x.label, occ: x.occ, ref: 'f#' + x.start }, songs, null, null); };
  assert.deepStrictEqual([d(3).action, d(3).song, d(3).index], ['part', 'licht', 3]);
  assert.deepStrictEqual([d(8).song, d(8).index, d(8).partName], ['meer', 2, 'Strophe 2']);
  assert.deepStrictEqual([d(12).song, d(12).index], ['berge', 0], 'Intro');
  assert.deepStrictEqual([d(21).song, d(21).index], ['segen', 3], 'Schluss');
}

// 1b. kurzer Abschluss nach dem letzten Refrain („Amen, Amen“) mitten in der Datei gehört zum Lied davor
{
  const f = [...fileNoTitles.slice(17), ...fileNoTitles.slice(0, 5)];   // Segen (endet mit „Amen, Amen“), dann Licht
  const r = suggest(f, songs, { plan: ['segen', 'licht'] });
  assert.deepStrictEqual(r.segments.map((s) => [s.start, s.end, s.song]), [[0, 4, 'segen'], [5, 9, 'licht']]);
  assert.strictEqual(r.slides[4].part, 'ending');
}

// 2. mit Titelfolien (ohne Ablauf): Titel = Liedanfang, Lied aus dem Titel; Titelfolie startet das Lied beim ersten Teil
{
  const f = [{ t: 'Licht der Welt' }, ...fileNoTitles.slice(0, 5), { t: 'Meer der Gnade\nText & Musik: A. Beispiel' }, ...fileNoTitles.slice(5, 12),
    { t: 'Über Berge und Täler' }, ...fileNoTitles.slice(12, 17), { t: 'Segne uns, o Herr' }, ...fileNoTitles.slice(17)];
  const r = suggest(f, songs, {});
  assert.deepStrictEqual(r.segments.map((s) => [s.start, s.song, s.how]), [[0, 'licht', 'title'], [6, 'meer', 'title'], [14, 'berge', 'title'], [20, 'segen', 'title']]);
  assert.strictEqual(r.unsure, 0, 'Titel: sicher');
  assert.deepStrictEqual([r.slides[0].part, r.slides[1].part, r.slides[2].part], ['', 'verse 1', 'chorus'], 'Titelfolie ohne Teil');
  // Titelfolie mitten im Ablauf: Reihenfolge danach weiter nach Ablauf
  const r2 = suggest([{ t: 'Meer der Gnade' }, ...fileNoTitles.slice(5)], songs, { plan });
  assert.deepStrictEqual(r2.segments.map((s) => s.song), ['meer', 'berge', 'segen']);
  assert.strictEqual(titleSong('Licht der Welt', songs), 'licht');
  assert.strictEqual(titleSong(L.licht.c, songs), '', 'Liedtext mit Titelworten ist keine Titelfolie (zu lang)');
  // gleiche Titelfolie zweimal (Refrain, der nur aus dem Titel besteht) ist kein Titel
  const r3 = suggest([{ t: L.licht.v1 }, { t: 'Licht der Welt' }, { t: L.licht.v2 }, { t: 'Licht der Welt' }], songs, { plan: ['licht'] });
  assert.deepStrictEqual(r3.segments.length, 1);
}

// 3. mit leeren Trennern (schwarze/leere Folie zwischen den Liedern)
{
  const blank = { t: '', b: true };
  const f = [...fileNoTitles.slice(0, 5), blank, ...fileNoTitles.slice(5, 12), { t: '   ' }, ...fileNoTitles.slice(12, 17), blank, blank, ...fileNoTitles.slice(17)];
  const r = suggest(f, songs, { plan });
  assert.deepStrictEqual(r.segments.map((s) => [s.start, s.end, s.song]), [[0, 4, 'licht'], [6, 12, 'meer'], [14, 18, 'berge'], [21, 25, 'segen']]);
  assert.deepStrictEqual([r.slides[5].type, r.slides[13].type, r.slides[19].type], ['none', 'none', 'none'], 'Trenner = kein Lied');
  assert.strictEqual(r.unsure, 0);
  // ohne Ablauf: Trenner allein ergeben die Lieder, aber welches Lied, ist unklar → unsicher
  const r2 = suggest(f, songs, {});
  assert.strictEqual(r2.segments.length, 4);
  assert.ok(r2.segments.every((s) => s.u === 1 && s.song === ''));
  // mehr Lieder im Ablauf als Trenner: Rest wird nach Text zerlegt
  const r3 = suggest([...fileNoTitles.slice(0, 12), blank, ...fileNoTitles.slice(12)], songs, { plan });
  assert.deepStrictEqual(r3.segments.map((s) => [s.start, s.song]), [[0, 'licht'], [5, 'meer'], [13, 'berge'], [18, 'segen']]);
}

// 3b. Lesung zwischen leeren Folien ist kein Lied und zählt nicht als Lied des Ablaufs
{
  const blank = { t: '', b: true };
  const f = [...fileNoTitles.slice(0, 12), blank, { t: 'Lesung: Jesaja 40, 1–11\nTröstet, tröstet mein Volk' }, blank, ...fileNoTitles.slice(17)];
  const r = suggest(f, songs, { plan: ['licht', 'meer', 'segen'] });
  assert.deepStrictEqual(r.segments.map((s) => [s.start, s.end, s.song]), [[0, 4, 'licht'], [5, 11, 'meer'], [15, 19, 'segen']]);
  assert.deepStrictEqual([r.slides[12].type, r.slides[13].type, r.slides[14].type], ['none', 'reading', 'none']);
  const file = { slides: f.map((x, i) => ({ t: x.t, b: !!x.b, song: r.slides[i].song, type: r.slides[i].type, part: r.slides[i].part, n: r.slides[i].n })) };
  assert.deepStrictEqual(resolve(file, 13), { type: 'reading' });
  // Grenze über die leere Folie nach oben ziehen und wieder zurück
  let m = moveBorder(file.slides, 15, 14);
  assert.deepStrictEqual([m[14].type, m[14].song, m[14].n, m[15].n, m[14].part], ['song', 'segen', 1, 0, 'verse 1']);
  m = moveBorder(m, 14, 15);
  assert.deepStrictEqual([m[14].type, m[15].n, m[15].song, m[15].part], ['none', 1, 'segen', 'verse 1']);
  // Liedtext, der mit „Segen“ beginnt, ohne Trenner: bleibt Lied
  assert.strictEqual(suggest([{ t: 'Segen auf dir\nSegen auf mir' }, ...fileNoTitles.slice(0, 5)], songs, { plan: ['licht'] }).slides[0].type, 'song');
}

// 4. unsicher: Lieder ohne Wiederholung (Choräle) und Grenzen ohne klaren Unterschied
{
  const hymn = (w, n) => Array.from({ length: n }, (_, i) => ({ t: `${w} Strophe ${i + 1} ${w}wort${i}a ${w}zeile${i}b ${w}klang${i}c` }));
  const r = suggest([...hymn('Alpha', 4), ...hymn('Beta', 4)], songs, { plan: ['licht', 'meer'] });
  assert.ok(r.unsure >= 1, 'ohne Refrain: unsicher');
  assert.ok(r.slides.some((s) => s.u));
  // mehr Ablauf-Lieder als Folien hergeben: keine Lieder erfunden
  const r2 = suggest(fileNoTitles.slice(0, 2), songs, { plan });
  assert.ok(r2.segments.length <= 2);
  // ohne Ablauf, ohne Titel, ohne Trenner: ein Lied, unsicher
  const r3 = suggest(fileNoTitles, songs, {});
  assert.deepStrictEqual([r3.segments.length, r3.segments[0].u, r3.segments[0].song], [1, 1, '']);
}

// 5. andere Datei mit denselben Liedern in anderer Reihenfolge: Lieder über die Texte der zugeordneten Datei wiedererkennen
{
  const r = suggest(fileNoTitles, songs, { plan });
  const saved = { fp: 'aaaa1111', auto: false, slides: fileNoTitles.map((s, i) => ({ t: s.t, b: false, song: r.slides[i].song, type: 'song', part: r.slides[i].part, n: r.slides[i].n })) };
  const other = [...fileNoTitles.slice(17), ...fileNoTitles.slice(0, 5), ...fileNoTitles.slice(12, 17)];   // Segen, Licht, Berge
  const r2 = suggest(other, songs, { files: [saved], plan: [] });
  assert.deepStrictEqual(r2.segments.map((s) => [s.start, s.song, s.how]), [[0, 'segen', 'known'], [5, 'licht', 'known'], [10, 'berge', 'known']]);
  // automatische Vorschläge anderer Dateien zählen nicht als gelernt
  const r3 = suggest(other, songs, { files: [{ ...saved, auto: true }] });
  assert.ok(r3.segments.every((s) => s.how !== 'known'));
}

// 6. Bearbeiten: Grenze setzen/verschieben/entfernen, Lied wählen, Teil, Art
{
  const r = suggest(fileNoTitles, songs, { plan });
  let s = fileNoTitles.map((x, i) => ({ t: x.t, b: false, song: r.slides[i].song, type: 'song', part: r.slides[i].part, n: r.slides[i].n, u: 0 }));
  s = moveBorder(s, 5, 7);   // Meer beginnt zwei Folien später
  assert.deepStrictEqual([s[5].song, s[6].song, s[7].song, s[7].n, s[5].n, s[7].part, s[5].part], ['licht', 'licht', 'meer', 1, 0, 'chorus', '']);
  s = moveBorder(s, 7, 5);   // und zurück
  assert.deepStrictEqual([s[5].song, s[6].song, s[5].n, s[7].n, s[5].part], ['meer', 'meer', 1, 0, 'chorus']);
  assert.deepStrictEqual(moveBorder(s, 5, 0), s, 'nicht über den Anfang des Lieds davor');
  s = setBorder(s, 8, 'anders');
  assert.deepStrictEqual(songRuns(s).map((x) => [x.start, x.song]), [[0, 'licht'], [5, 'meer'], [8, 'anders'], [12, 'berge'], [17, 'segen']]);
  s = removeBorder(s, 8);
  assert.deepStrictEqual(songRuns(s).map((x) => x.song), ['licht', 'meer', 'berge', 'segen']);
  s = setSong(s, 14, 'anders');
  assert.ok(s.slice(12, 17).every((x) => x.song === 'anders'));
  s = setPart(s, 2, 'bridge'); assert.strictEqual(s[2].part, 'bridge');
  s = setPart(s, 2, '<b>x'); assert.strictEqual(s[2].part, '');
  s = setType(s, 9, 'reading');
  assert.deepStrictEqual([s[9].type, s[9].song, s[10].n], ['reading', '', 1]);
  assert.deepStrictEqual(resolve({ slides: s }, 9), { type: 'reading' });
  assert.strictEqual(resolve({ slides: s }, 10).start, 10, 'nach der Lesung: neues Lied (Pause bis zum nächsten Lied endet)');
  s = setType(s, 0, 'none');
  assert.deepStrictEqual(resolve({ slides: s }, 0), { type: 'blank' });
}

// 7. einfacher Modus: leere Folie oder Titel = Grenze
assert.strictEqual(isBoundary({ t: '', b: true }, songs), true);
assert.strictEqual(isBoundary({ t: 'Meer der Gnade' }, songs), true);
assert.strictEqual(isBoundary({ t: L.meer.c }, songs), false);

// 8. fremde Daten: kürzen, Steuerzeichen, Größen, nur vorhandene Lieder, nur bekannte Arten/Teile
{
  const hostile = cleanSlides([...Array.from({ length: 1500 }, () => ({ t: 'x'.repeat(5000) + '\u0000\u001b[31m' })), 7]);
  assert.strictEqual(hostile.length, SLIDE_LIMITS.slides);
  assert.ok(hostile.every((s) => s.t.length <= SLIDE_LIMITS.text && !/[\u0000-\u0009\u000b-\u001f]/.test(s.t)));
  assert.ok(hostile.reduce((n, s) => n + s.t.length, 0) <= SLIDE_LIMITS.total, 'zusammen höchstens 200 000 Zeichen');
  assert.deepStrictEqual(cleanSlides('kaputt'), []);
  assert.strictEqual(cleanSlides([{ t: 'Zeile 1\r\nZeile\u00072' }])[0].t, 'Zeile 1\nZeile 2');
  assert.deepStrictEqual([cleanFp('ABCDEF0123'), cleanFp('../etc'), cleanFp('12')], ['abcdef0123', '', '']);
  assert.deepStrictEqual([cleanLabel('Verse 2'), cleanLabel('chorus'), cleanLabel('<script>'), cleanLabel('verse 999')], ['verse 2', 'chorus', '', '']);
  const ids = new Set(['licht']);
  const f = cleanFile({ fp: 'abc12345', name: 'n'.repeat(999), count: 1e9, plan: -3, slides: [{ t: 'a', song: 'licht', type: 'song', part: 'chorus', n: 1 }, { t: 'b', song: 'gibtsnicht', type: 'evil', part: 'x' }] }, ids);
  assert.deepStrictEqual([f.name.length, f.count, f.plan, f.slides[0].song, f.slides[1].song, f.slides[1].type, f.slides[1].part], [SLIDE_LIMITS.name, 2, null, 'licht', '', 'song', '']);
  assert.strictEqual(cleanFile({ fp: 'zz' }, ids), null);
  const many = cleanStore({ files: Array.from({ length: 30 }, (_, i) => ({ fp: 'f' + String(i).padStart(8, '0'), slides: [{ t: 'a' }] })) }, ids);
  assert.strictEqual(many.files.length, SLIDE_LIMITS.files);
  const huge = cleanStore({ files: Array.from({ length: 10 }, (_, i) => ({ fp: 'e' + String(i).padStart(8, '0'), slides: Array.from({ length: 1000 }, () => ({ t: 'y'.repeat(200) })) })) }, ids);
  assert.ok(JSON.stringify(huge).length <= SLIDE_LIMITS.bytes + 1000 && huge.files.length < 10, 'Größe begrenzt');
}

// 9. Rechenzeit (läuft im Server auf dem Hauptfaden): 2000 Lieder mit ähnlichen Titeln, 1000 kurze Folien
{
  const many = Array.from({ length: 2000 }, (_, i) => ({ id: 'x' + i, title: `Herr Gott Jesus Lied ${i} Licht Liebe`, parts: [] }));
  const short = Array.from({ length: 1000 }, (_, i) => ({ t: `Herr Gott Jesus Licht ${i}` }));
  const t0 = Date.now();
  suggest(short, many, { plan: many.slice(0, 20).map((x) => x.id) });
  const ms = Date.now() - t0;
  console.log(`schlimmster Fall (2000 Lieder, 1000 kurze Folien): ${ms} ms`);
  assert.ok(ms < 4000, 'zu langsam: ' + ms + ' ms');
}

console.log('slidemap: alle Prüfungen bestanden');
