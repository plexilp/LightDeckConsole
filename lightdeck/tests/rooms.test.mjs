// Offline-Test (Node, ohne Server): Umgebungen (web/sim/rooms.js) und Beispielprojekte (web/sim/examples.js).
// Maße der Regler werden eingehalten, alle Objekte liegen im Raum (im Freien: auf dem Gelände), Regler werden begrenzt,
// Lampen der Beispiele hängen im Raum, Adressen überschneiden sich nicht, Szenen/Abläufe/Gruppen/Layouts zeigen auf Vorhandenes,
// Moving Heads zielen wirklich auf ihren Punkt, Lampen wandern beim Wechsel der Umgebung mit; Effekte (RGB-Muster, Sequenz, Kollektionen,
// Show, Licht nach Musik, Seite „Effekte“) je Beispiel samt Import.
//   node lightdeck/tests/rooms.test.mjs
import assert from 'node:assert';
import { ROOMS, ROOM_CATS, buildRoom, roomDefaults, roomParams, roomsByCat, scaleFixtures, lampsOutside } from '../web/sim/rooms.js';
import { EXAMPLES, aimAt } from '../web/sim/examples.js';
import { siteBounds, normalizeVenue, OBJECT_TYPES } from '../web/sim/venue.js';
import { evaluate, beamDirection, findConflicts, createFixture } from '../web/sim/fixtures.js';
import { buildImport } from '../web/js/simimport.js';

const E = 0.011;
let checks = 0;
const ok = (c, msg) => { checks++; assert.ok(c, msg); };

/** Objekte im Raum: Grundfläche im Gelände, Höhe zwischen Boden und Decke (im Freien außerhalb des Raums bis 30 m: Bäume) */
function checkVenue(v, label) {
  const b = siteBounds(v), hw = v.width / 2;
  ok(v.width > 0 && v.depth > 0 && v.height > 0, `${label}: Maße`);
  for (const o of v.objects) {
    const where = `${label}: ${o.name} (x ${o.x}, y ${o.y}, z ${o.z}, ${o.w}×${o.d}×${o.h})`;
    ok(OBJECT_TYPES[o.type], `${where}: Typ ${o.type}`);
    ok(o.w > 0 && o.d > 0 && o.h > 0, `${where}: Größe > 0`);
    ok(o.x - o.w / 2 >= b.x0 - E && o.x + o.w / 2 <= b.x1 + E, `${where}: x im Raum`);
    ok(o.z - o.d / 2 >= b.z0 - E && o.z + o.d / 2 <= b.z1 + E, `${where}: z im Raum`);
    ok(o.y >= -E, `${where}: nicht unter dem Boden`);
    const inside = Math.abs(o.x) <= hw + E && o.z >= -E && o.z <= v.depth + E;
    ok(o.y + o.h <= (v.outdoor && !inside ? 30 : v.height) + E, `${where}: nicht über der Decke (${v.height})`);
  }
}

// ---------------------------------------------------------------- Umgebungen: Vorgaben
const cats = new Set(Object.keys(ROOM_CATS));
for (const [key, r] of Object.entries(ROOMS)) {
  ok(cats.has(r.cat) && r.label && r.desc, `${key}: Art, Name, Beschreibung`);
  const v = buildRoom(key);
  checkVenue(v, key);
  const p = roomDefaults(key);
  for (const k of ['width', 'depth', 'height']) if (k in p && key !== 'hof') ok(Math.abs(v[k] - p[k]) < E, `${key}: ${k} = ${p[k]} (ist ${v[k]})`);
  if (r.params.length) ok(v.room?.type === key && JSON.stringify(v.room.params) === JSON.stringify(roomParams(key, p)), `${key}: Regler im Raum gemerkt`);
  // rein: gleiche Eingabe → gleicher Raum (bis auf die Objekt-IDs)
  const strip = (x) => JSON.stringify({ ...x, objects: x.objects.map(({ id, ...o }) => o) });
  ok(strip(buildRoom(key, p)) === strip(buildRoom(key, p)), `${key}: reine Funktion`);
  // übersteht normalizeVenue (so wird er gespeichert und geladen)
  const n = normalizeVenue(JSON.parse(JSON.stringify(v)));
  ok(n.objects.length === v.objects.length && n.outdoor === !!v.outdoor && n.width === v.width, `${key}: normalizeVenue`);
}
ok(roomsByCat().map(([c]) => c).join() === 'stage,hall,church,outdoor,other'.split(',').filter((c) => Object.values(ROOMS).some((r) => r.cat === c)).join(), 'Reihenfolge der Arten');
// Kategorien laut Auftrag: je drei neue Umgebungen in Bühnen, Säle, Kirchen, Außen
for (const [cat, keys] of Object.entries({ stage: ['kleinkunst', 'theater', 'band'], hall: ['gemeindesaal', 'aula', 'festsaal'], church: ['freikirche', 'kapelle', 'dom'], outdoor: ['openair', 'hof', 'garten'] })) {
  for (const k of keys) ok(ROOMS[k]?.cat === cat, `${k} in ${cat}`);
}
// im Freien: ohne Decke (das Zelt hat ein Dach), Himmel und Boden
for (const k of ['openair', 'hof', 'garten']) { const v = buildRoom(k); ok(v.outdoor && v.groundColor && v.sky, `${k}: im Freien`); }
ok(!buildRoom('openair').ceiling && !Object.values(buildRoom('openair').walls).some(Boolean), 'Open Air: keine Wände, keine Decke');
ok(buildRoom('hof').walls.front && !buildRoom('hof').ceiling, 'Hof: nur die Fassade');
ok(buildRoom('garten').site && buildRoom('garten').objects.some((o) => o.type === 'tree' && Math.abs(o.x) > buildRoom('garten').width / 2), 'Garten: Bäume auf dem Gelände um das Zelt');

// ---------------------------------------------------------------- Umgebungen: zufällige Regler (fest gesät)
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
for (const [key, r] of Object.entries(ROOMS)) {
  if (!r.params.length) continue;
  for (let i = 0; i < 40; i++) {
    const g = {};
    for (const s of r.params) g[s.k] = s.bool ? rnd() < 0.5 : s.min + rnd() * (s.max - s.min);
    const p = roomParams(key, g);
    for (const s of r.params) if (!s.bool) ok(p[s.k] >= s.min - E && p[s.k] <= s.max + E, `${key}: ${s.k} im Bereich`);
    const v = buildRoom(key, g);
    checkVenue(v, `${key} #${i} ${JSON.stringify(p)}`);
    for (const k of ['width', 'depth']) if (k in p) ok(Math.abs(v[k] - p[k]) < E, `${key} #${i}: ${k}`);
    if ('height' in p && key !== 'hof' && key !== 'openair') ok(Math.abs(v.height - p.height) < E, `${key} #${i}: height`);
    if ('rows' in p && p.rows === 0) ok(!v.objects.some((o) => /^(Stuhlreihe|Parkett Reihe|Bank) /.test(o.name)), `${key} #${i}: 0 Reihen`);
  }
}
// Regler begrenzen: zu groß/klein, Text, fehlend
{
  const p = roomParams('theater', { width: 999, depth: -5, height: 'x', balcony: 0 });
  ok(p.width === 30 && p.depth === 18 && p.height === 13 && p.balcony === false, 'Regler begrenzt: ' + JSON.stringify(p));
  ok(!buildRoom('theater', { balcony: false }).objects.some((o) => o.name === 'Rang'), 'Theater ohne Rang');
  ok(buildRoom('dom', { transept: false }).width === 14 + 10, 'Dom ohne Querschiff: Mittelschiff + Seitenschiffe');
  ok(buildRoom('dom').width === 14 + 10 + 16, 'Dom mit Querschiff');
  ok(buildRoom('band', { truss: false }).objects.every((o) => !/^Traverse /.test(o.name)), 'Band ohne Traversen');
  ok(buildRoom('unbekannt').preset === 'stage', 'unbekannte Art → Bühne');
}

// ---------------------------------------------------------------- Beispielprojekte
const isMovingF = (f) => f.channels.some((c) => c.role === 'pan');
for (const [key, ex] of Object.entries(EXAMPLES)) {
  ok(cats.has(ex.cat) && ex.label && ex.desc, `${key}: Art, Name, Beschreibung`);
  const show = ex.build();
  const v = normalizeVenue(show.venue);
  ok(show.fixtures.length > 0 && show.functions.length > 0 && show.groups.length > 0, `${key}: Lampen, Funktionen, Gruppen`);
  const n = /^(\d+) Lampen/.exec(ex.desc); if (n) ok(Number(n[1]) === show.fixtures.length, `${key}: Beschreibung nennt ${n[1]} Lampen, es sind ${show.fixtures.length}`);
  if (ROOMS[key]?.params.length) {
    ok(JSON.stringify(show.venue.room.params) === JSON.stringify(roomParams(key, roomDefaults(key))), `${key}: Umgebung mit den Vorgaben`);
    checkVenue(v, `Beispiel ${key}`);
    ok(show.functions.some((f) => f.type === 'chaser'), `${key}: mindestens ein Ablauf`);
    ok(show.layouts?.length === 1, `${key}: Layout`);
  }
  const out = lampsOutside(show.fixtures, v);
  ok(!out.length, `${key}: Lampen außerhalb: ${out.map((f) => `${f.name} (${f.x}/${f.y}/${f.z})`).join(', ')}`);
  ok(findConflicts(show.fixtures).size === 0, `${key}: Adressen ohne Überschneidung`);
  ok(new Set(show.fixtures.map((f) => f.name)).size === show.fixtures.length, `${key}: Lampennamen eindeutig`);
  const fx = new Set(show.fixtures.map((f) => f.id)), fn = new Map(show.functions.map((f) => [f.id, f]));
  for (const f of show.functions) {
    if (f.type === 'scene') {
      for (const [id, vals] of Object.entries(f.values)) {
        ok(fx.has(id), `${key}/${f.name}: Lampe ${id}`);
        const lamp = show.fixtures.find((x) => x.id === id);
        ok(vals.length === lamp.channels.length && vals.every((x) => x === null || (Number.isInteger(x) && x >= 0 && x <= 255)), `${key}/${f.name}: Werte für ${lamp.name}`);
      }
    } else if (f.type === 'chaser') {
      ok(f.steps.length >= 2 && f.steps.every((s) => fn.get(s.scene)?.type === 'scene'), `${key}/${f.name}: Schritte zeigen auf Szenen`);
    }
  }
  for (const g of show.groups) ok(g.fixtures.length && g.fixtures.every((id) => fx.has(id)), `${key}: Gruppe ${g.name}`);
  for (const l of show.layouts || []) for (const p of l.pages) for (const it of p.items) {
    if (it.type === 'fn') ok(fn.has(it.fn), `${key}: Layout-Knopf ${it.fn}`);
    if (it.type === 'fader') ok(it.groups.every((id) => show.groups.some((g) => g.id === id)), `${key}: Layout-Fader`);
  }
  // baut ein gültiges Projekt für QLC+ (wie der Import beim Laden)
  const { xml } = buildImport({ ...show, layouts: show.layouts || [] });
  ok((xml.match(/<Fixture>/g) || []).length === show.fixtures.length, `${key}: alle Lampen im Projekt`);
  // je Sequenz kommt eine versteckte gebundene Szene dazu (wie sequence.create in QLC+)
  const nSeq = show.functions.filter((f) => f.type === 'sequence').length;
  ok((xml.match(/<Function ID="\d+" Type=/g) || []).length === show.functions.length + nSeq, `${key}: alle Funktionen im Projekt (+${nSeq} gebundene Szene)`);
  ok((xml.match(/<Function ID="\d+" Type="Scene"[^>]*Hidden="True"/g) || []).length === nSeq, `${key}: gebundene Szenen versteckt`);
  checkEffects(key, show, xml);
  // Moving Heads: Pan/Tilt der Szenen zeigen in die Richtung des Ziels (hier: jede Szene mit Position, Strahl nach unten/vorn plausibel)
  for (const f of show.fixtures.filter(isMovingF)) {
    for (const s of show.functions.filter((x) => x.type === 'scene' && x.values[f.id])) {
      const vals = s.values[f.id], ip = f.channels.findIndex((c) => c.role === 'pan');
      if (vals[ip] === null) continue;
      const dmx = new Uint8Array(512); vals.forEach((x, i) => { dmx[f.address - 1 + i] = x ?? 0; });
      const st = evaluate(f, dmx, 0), d = beamDirection(f, st.pan, st.tilt);
      ok(Math.abs(Math.hypot(...d) - 1) < 1e-6 && Math.abs(st.tilt) <= f.tiltRange / 2 + 0.5, `${key}/${s.name}: ${f.name} Tilt im Bereich`);
    }
  }
}

// ---------------------------------------------------------------- Effekte der Beispiele (sim/exeffects.js, Import js/simextras.js)
/** RGB-Muster, Sequenz, Kollektionen, Show, Licht nach Musik und Seite „Effekte“: vorhanden, Verweise lösen sich auf, Import schreibt alles */
function checkEffects(key, show, xml) {
  const fn = new Map(show.functions.map((f) => [f.id, f])), fx = new Map(show.fixtures.map((f) => [f.id, f])), gr = new Map(show.groups.map((g) => [g.id, g]));
  const of = (type) => show.functions.filter((f) => f.type === type);
  const church = EXAMPLES[key].cat === 'church';
  // RGB-Muster: auf einer vorhandenen Gruppe mit farbigen Lampen, Skript bekannt; Kirchen nur dezente Muster
  const pats = of('matrix');
  ok(pats.length >= 1, `${key}: mindestens ein RGB-Muster`);
  for (const m of pats) {
    const g = gr.get(m.group);
    ok(g && g.fixtures.length && g.fixtures.every((id) => fx.get(id).channels.some((c) => c.role === 'red')), `${key}/${m.name}: Gruppe mit RGB-Lampen`);
    ok(['Regenbogen', 'Komet', 'Funkeln', 'Farbwelle', 'One By One', 'Alternate'].includes(m.algorithm) && m.duration >= 40, `${key}/${m.name}: Skript ${m.algorithm}, Tempo`);
    if (church) ok(['Funkeln', 'Farbwelle', 'Regenbogen'].includes(m.algorithm) && (m.algorithm !== 'Regenbogen' || m.properties.art === 'alle gleichzeitig') && m.duration >= 120, `${key}/${m.name}: in der Kirche dezent`);
    if (g.grid) ok(new Set(Object.values(g.grid.pos).map(String)).size === g.fixtures.length, `${key}/${g.name}: Raster ohne doppelte Plätze`);
  }
  if (!church) ok(pats.some((m) => ['Regenbogen', 'Komet', 'One By One'].includes(m.algorithm) && m.properties.art !== 'alle gleichzeitig'), `${key}: kräftiges Muster (Regenbogen/Komet/Lauflicht)`);
  // Sequenz: ≥2 Schritte, Werte nur für ihre Lampen, passende Kanalzahl
  const seqs = of('sequence');
  ok(seqs.length >= 1, `${key}: Sequenz`);
  for (const q of seqs) {
    ok(q.steps.length >= 2 && q.fixtures.every((id) => fx.has(id)), `${key}/${q.name}: Schritte und Lampen`);
    ok(q.steps.every((st) => Object.entries(st.values).every(([id, v]) => q.fixtures.includes(id) && v.length === fx.get(id).channels.length)), `${key}/${q.name}: Werte je Lampe`);
  }
  // Kollektionen: ≥2 Funktionen, alle vorhanden
  ok(of('collection').length >= 1, `${key}: Kollektion`);
  for (const c of of('collection')) ok(c.functions.length >= 2 && c.functions.every((id) => fn.has(id)), `${key}/${c.name}: Funktionen vorhanden`);
  // Show: ≥2 Spuren, ≥2 Einträge, Ein-/Ausblenden, Marker, Verweise
  const shows = of('show');
  ok(shows.length === 1, `${key}: eine Show`);
  for (const sh of shows) {
    const items = sh.tracks.flatMap((tr) => tr.items);
    ok(sh.tracks.length >= 2 && items.length >= 2, `${key}/${sh.name}: Spuren und Einträge`);
    ok(items.every((it) => fn.has(it.fn) && it.fn !== sh.id && it.duration > 0), `${key}/${sh.name}: Einträge zeigen auf Funktionen`);
    ok(items.some((it) => it.fadeIn > 0) && items.some((it) => it.fadeOut > 0), `${key}/${sh.name}: Ein- und Ausblendzeiten`);
    ok(sh.markers.length >= 2 && sh.markers.every((m) => m.name && m.t >= 0), `${key}/${sh.name}: Marker`);
  }
  // Licht nach Musik: vorbereitet, aber aus
  const at = show.audioTriggers;
  ok(at && at.enabled === false && at.bars.length >= 2 && at.bars.every((b) => fn.has(b.fn) && b.bar >= 0 && b.bar <= at.bands), `${key}: Licht nach Musik (aus) mit Regeln`);
  // Seite „Effekte“: Muster, Sequenz, Kollektionen, Licht nach Musik, Show
  const page = show.layouts[0].pages.find((p) => p.name === 'Effekte');
  ok(page, `${key}: Seite Effekte`);
  const tiles = new Set(page.items.filter((it) => it.type === 'fn').map((it) => it.fn));
  ok([...pats, ...seqs, ...of('collection')].every((f) => tiles.has(f.id)), `${key}: Kacheln für Muster, Sequenz, Kollektionen`);
  ok(page.items.some((it) => it.type === 'audio') && page.items.some((it) => it.type === 'show' && it.fn === shows[0].id), `${key}: Licht nach Musik und Show auf der Seite`);
  ok(show.layouts[0].pages.length >= 2 && show.layouts[0].pages[0].name !== 'Effekte', `${key}: bisherige Seiten bleiben`);
  // Import: XML und <LightDeck>-Abschnitt
  const imp = buildImport({ ...show, layouts: show.layouts });
  const ids = new Map([...imp.show.functions, ...imp.show.extFunctions].map((f) => [f.id, f.qlcFid]));
  ok(imp.show.extFunctions.length === pats.length + seqs.length + of('collection').length + shows.length, `${key}: Import übernimmt alle weiteren Funktionen`);
  ok(new Set(ids.values()).size === ids.size, `${key}: Funktions-IDs eindeutig`);
  const groupIds = new Set([...xml.matchAll(/<FixtureGroup ID="(\d+)">/g)].map((m) => m[1]));
  for (const m of xml.matchAll(/Type="RGBMatrix"[\s\S]*?<FixtureGroup>(\d+)<\/FixtureGroup>/g)) ok(groupIds.has(m[1]), `${key}: Muster zeigt auf Gruppe ${m[1]}`);
  ok((xml.match(/Type="RGBMatrix"/g) || []).length === pats.length && (xml.match(/<Algorithm Type="Script">/g) || []).length === pats.length, `${key}: Muster im Projekt`);
  for (const q of seqs) ok(new RegExp(`<Function ID="${ids.get(q.id)}" Type="Sequence"[^>]*BoundScene="\\d+"`).test(xml), `${key}: Sequenz mit gebundener Szene`);
  ok(/<ShowFunction ID="\d+" StartTime="\d+" Duration="\d+"[^>]*FadeIn="\d+"/.test(xml) && (xml.match(/<Track ID=/g) || []).length >= 2, `${key}: Show mit Spuren und Ein-/Ausblenden`);
  const raw = xml.match(/<LightDeck Version="1">([\s\S]*)<\/LightDeck>/)[1].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const extra = JSON.parse(raw), qids = new Set(ids.values());
  ok(extra.audioTriggers?.enabled === false && extra.audioTriggers.bars.every((b) => qids.has(b.function)), `${key}: Licht nach Musik im Projekt (QLC+-IDs)`);
  ok(extra.showMarkers?.[String(ids.get(shows[0].id))]?.length >= 2, `${key}: Show-Marker im Projekt`);
  const ep = extra.layouts[0].pages.find((p) => p.name === 'Effekte');
  ok(ep.items.some((it) => it.type === 'audio') && ep.items.some((it) => it.type === 'show' && it.fn === 'fn' + ids.get(shows[0].id)), `${key}: Elemente der Seite Effekte überstehen den Import`);
}

// ---------------------------------------------------------------- aimAt: Strahl trifft den Zielpunkt
for (const [mount, pos, tgt] of [['truss', [-5.1, 6, 7], [0, 1.6, 2.2]], ['truss', [3, 8.75, 1.5], [6, 0, 28]], ['floor', [8, 3, 18], [4, 8, 0]], ['truss', [0, 5, 2], [0, 0, 2.001]]]) {
  for (const preset of ['wash', 'spot']) {
    const f = createFixture(preset, { x: pos[0], y: pos[1], z: pos[2], mount, address: 1 });
    const a = aimAt(f, { x: tgt[0], y: tgt[1], z: tgt[2] });
    const dmx = new Uint8Array(512);
    f.channels.forEach((c, i) => { if (a[c.role] !== undefined) dmx[i] = a[c.role]; });
    const st = evaluate(f, dmx, 0), d = beamDirection(f, st.pan, st.tilt);
    const w = tgt.map((x, i) => x - pos[i]), l = Math.hypot(...w);
    const cos = (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) / l;
    ok(cos > 0.9999, `aimAt ${preset} ${mount} → ${tgt}: cos ${cos}`);
  }
}

// ---------------------------------------------------------------- Lampen beim Wechsel der Umgebung
{
  const from = buildRoom('kleinkunst'), to = buildRoom('aula');
  const lamps = [{ id: 'a', name: 'oben', x: 4, y: 4, z: 6, target: { x: 0, y: 1, z: 2 } }, { id: 'b', name: 'Boden', x: -4.5, y: 0.2, z: 1 }];
  const s = scaleFixtures(lamps, from, to);
  ok(Math.abs(s[0].x - 4 * to.width / from.width) < 0.01 && Math.abs(s[0].z - 6 * to.depth / from.depth) < 0.01, 'mitwandern: x/z im Verhältnis');
  ok(Math.abs(s[0].y - 4 * to.height / from.height) < 0.01 && s[1].y === 0.2, 'mitwandern: Höhe im Verhältnis, Boden bleibt Boden');
  ok(s[0].target && Math.abs(s[0].target.z - 2 * to.depth / from.depth) < 0.01, 'mitwandern: Zielpunkt');
  ok(lampsOutside(s, to).length === 0, 'nach dem Mitwandern im Raum');
  const far = [{ id: 'c', name: 'weit', x: 20, y: 3, z: 5 }, { id: 'd', name: 'hoch', x: 0, y: 9, z: 5 }];
  ok(lampsOutside(far, from).map((f) => f.name).join() === 'weit,hoch', 'außerhalb: seitlich und über der Decke');
  ok(lampsOutside([{ id: 'e', name: 'Baum', x: -12, y: 0.2, z: -3 }], buildRoom('garten')).length === 0, 'Garten: Lampe auf dem Gelände ist drin');
  ok(lampsOutside([{ id: 'f', name: 'Turm', x: 0, y: 40, z: 5 }], buildRoom('openair')).length === 0, 'im Freien: keine Decke');
}

console.log(`Umgebungen ok: ${Object.keys(ROOMS).length} Umgebungen, ${Object.keys(EXAMPLES).length} Beispiele, ${checks} Prüfungen`);
