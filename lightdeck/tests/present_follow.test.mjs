// API-Test Paket 5: Licht folgt der Präsentation – OpenLP (HTTP + WebSocket), ProPresenter (HTTP + Stream), SongBeamer (OSC/UDP)
// und der PowerPoint-Helfer (POST) als Attrappen (mocks/presentmocks.mjs) gegen headless gestartetes LightDeck.
//   LDC_ADMIN_PASSWORD=… node lightdeck/tests/present_follow.test.mjs   (LDC=http://127.0.0.1:9999)
// Räumt hinterher auf (Lieder, Funktionen, Einstellungen), damit api_v2.test.mjs danach unverändert läuft.
import assert from 'node:assert';
import dgram from 'node:dgram';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startOpenLP, startProPresenter, startSongBeamer, osc } from './mocks/presentmocks.mjs';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const HTTP = process.env.LDC || 'http://127.0.0.1:9999';
const WSURL = HTTP.replace(/^http/, 'ws') + '/api/v2';
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const P = { olHttp: 9611, olWs: 9612, pro: 9613, pro2: 9614, sb: 9615 };

function client(headers = {}) {
  const ws = new WebSocket(WSURL, { headers: { Origin: HTTP, ...headers } });
  const events = []; const pending = new Map(); let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.event) events.push(msg); });
  const call = (method, params = {}) => new Promise((ok) => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const ok = async (method, params) => { const r = await call(method, params); if (r.error) throw new Error(`${method}: ${r.error.code} ${r.error.message}`); return r.result; };
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, ok, open, events };
}
async function login(body) {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HTTP }, body: JSON.stringify(body) });
  assert.strictEqual(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}
let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { failed++; console.log('✘', name, '\n   ', e.stack || e.message); } };
/** wartet, bis fn() wahr ist (Zustand statt fester Zeit); Meldung mit dem letzten Stand */
async function until(fn, ms = 5000, what = '') {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(100); }
  throw new Error('Zeit abgelaufen: ' + what);
}

const a = client({ Cookie: await login({ user: 'admin', password: ADMIN_PW }) });
await a.open;
const pstate = () => a.ok('presentation.state');
const sstate = () => a.ok('song.state');
const running = async (id) => (await a.ok('function.get', { id })).running;
const cfgBase = { enabled: true, follow: 'parts', manual: 'pause', learn: true, fade: 0, songMoods: true, rules: [] };
const setCfg = (c) => a.ok('project.extra.set', { key: 'presentation', value: { ...cfgBase, ...c } });
/** Lied und Teil abwarten (song.state) */
const songIs = async (song, index, what) => {
  try { return await until(async () => { const s = await sstate(); return s.song === song && s.running && s.index === index ? s : null; }, 5000, what); }
  catch (e) { const s = await sstate(); const p = await pstate(); throw new Error(`${what}: erwartet ${song}/${index}, ist ${s.song}/${s.running}/${s.index} · Präsentation ${JSON.stringify(p)}`); }
};

// ---- Lieder (wie Einrichten › Lieder): Großer Gott (Strophe, Refrain, Strophe, Refrain, Bridge), Herr deine Güte (Intro, Strophe 1, Strophe 2, Schluss)
const fnIds = [];
// eine Lampe, damit Szenen wirklich laufen (leere Szenen beendet QLC+ sofort)
const fx = (await a.ok('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', channels: 1, name: 'P5 Dimmer', universe: 1, address: 500 })).fixtures[0].id;
let val = 10;
const sc = async (name) => { const id = (await a.ok('scene.create', { name, autoLayouts: false, values: [{ fixture: fx, channel: 0, value: val += 20 }] })).id; fnIds.push(id); return id; };
const sV = await sc('P5 Strophe'), sC = await sc('P5 Refrain'), sB = await sc('P5 Bridge'), sI = await sc('P5 Intro'), sE = await sc('P5 Schluss');
const moodRead = await sc('P5 Lesung'), moodOther = await sc('P5 Ansage');
const chA = (await a.ok('chaser.create', { name: 'Lied: P5 Großer Gott', steps: [sV, sC, sV, sC, sB].map((f) => ({ function: f, hold: null })) })).id;
const chB = (await a.ok('chaser.create', { name: 'Lied: P5 Herr deine Güte', steps: [sI, sV, sV, sE].map((f) => ({ function: f, hold: null })) })).id;
fnIds.push(chA, chB);
const songsBefore = (await a.ok('project.extra.get', { key: 'songs' })).value ?? null;
const moodsBefore = (await a.ok('project.extra.get', { key: 'songMoods' })).value ?? null;
await a.ok('project.extra.set', { key: 'songs', value: [
  { id: 'p5gg', title: 'Großer Gott, wir loben dich', base: null, chaser: chA, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sV }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: sC }, { id: 'b', kind: 'bridge', name: 'Bridge', scene: sB }], order: ['v', 'c', 'v', 'c', 'b'] },
  { id: 'p5hg', title: 'Herr, deine Güte', base: null, chaser: chB, parts: [{ id: 'i', kind: 'intro', name: 'Intro', scene: sI }, { id: 'v1', kind: 'verse', name: 'Strophe 1', scene: sV }, { id: 'v2', kind: 'verse', name: 'Strophe 2', scene: sV }, { id: 'e', kind: 'ending', name: 'Schluss', scene: sE }], order: ['i', 'v1', 'v2', 'e'] },
] });
await a.ok('project.extra.set', { key: 'songMoods', value: [] });
await a.ok('project.extra.set', { key: 'presentMap', value: null });

const GG = { id: 'olp-1', title: 'Großer Gott, wir loben dich', name: 'songs', slides: [{ tag: 'V1', text: 'Großer Gott' }, { tag: 'V1', text: 'Herr, wir preisen' }, { tag: 'C1', text: 'Refrain' }, { tag: 'V2', text: 'Alles was dich preisen kann' }, { tag: 'C1', text: 'Refrain' }, { tag: 'B1', text: 'Bridge' }] };
const HG = { id: 'olp-2', title: 'EG 277 – Herr, deine Güte reicht', name: 'songs', slides: [{ tag: 'I1', text: '' }, { tag: 'V1', text: 'Herr deine Güte' }, { tag: 'V2', text: 'Deine Gerechtigkeit' }, { tag: 'E1', text: '' }] };

await step('OpenLP (WebSocket + live-items): Strophe/Refrain/Bridge schalten den richtigen Lied-Teil, lange Strophe über zwei Folien bleibt', async () => {
  const ol = await startOpenLP({ httpPort: P.olHttp, wsPort: P.olWs });
  try {
    ol.setLive(GG, 0);
    await setCfg({ source: 'openlp', host: '127.0.0.1', port: P.olHttp, wsPort: P.olWs, otherMood: moodOther, readingMood: moodRead });
    await until(async () => { const s = await pstate(); return s.connected && s.transport === 'websocket'; }, 6000, 'verbunden über WebSocket');
    await songIs('p5gg', 0, 'V1');
    const st = await pstate();
    assert.deepStrictEqual([st.enabled, st.follow, st.paused, st.source, st.item.label, st.match.song, st.part.kind], [true, true, false, 'openlp', 'V1', 'p5gg', 'verse']);
    const hits = ol.hits;
    ol.select(1); await sleep(700);
    assert.strictEqual((await sstate()).index, 0, 'zweite Folie derselben Strophe: bleibt');
    assert.ok(ol.hits > hits, 'WebSocket-Meldung → live-items geholt');
    for (const [slide, idx, what] of [[2, 1, 'C1'], [3, 2, 'V2'], [4, 3, 'C1 nochmal'], [5, 4, 'B1']]) { ol.select(slide); await songIs('p5gg', idx, what); }
    // schnelles Durchklicken: nur der letzte Stand zählt (Ruhe 300 ms)
    ol.select(0); ol.select(2); ol.select(3);
    await songIs('p5gg', 2, 'Durchklicken → V2');
  } finally { await ol.close(); }
});

await step('OpenLP: unbekanntes Lied → Licht bleibt, Hinweis „zuordnen?“; Zuordnen merkt es im Projekt und schaltet', async () => {
  const ol = await startOpenLP({ httpPort: P.olHttp, wsPort: P.olWs });
  try {
    ol.setLive(GG, 2);
    await songIs('p5gg', 1, 'Ausgang C1');
    ol.setLive({ id: 'olp-9', title: 'Ein ganz neues Lied', name: 'songs', slides: [{ tag: 'V1', text: 'neu' }] }, 0);
    const st = await until(async () => { const s = await pstate(); return s.unknown ? s : null; }, 5000, 'Hinweis unbekannt');
    assert.strictEqual(st.unknown.title, 'Ein ganz neues Lied');
    assert.strictEqual(st.action, 'unknown');
    await sleep(400);
    const s = await sstate();
    assert.deepStrictEqual([s.song, s.index, s.running], ['p5gg', 1, true], 'Licht bleibt');
    // Bediener darf zuordnen (Gast nicht)
    const g = client(); await g.open;
    assert.strictEqual((await g.call('presentation.map.set', { song: 'p5hg' })).error?.code, 'forbidden');
    assert.strictEqual((await a.call('presentation.map.set', { song: 'gibtsnicht' })).error?.code, 'invalid', 'nur vorhandene Lieder');
    await a.ok('presentation.map.set', { song: 'p5hg' });
    await songIs('p5hg', 1, 'nach Zuordnen: Lied mit V1 = Strophe 1');
    const map = (await a.ok('project.extra.get', { key: 'presentMap' })).value;
    assert.deepStrictEqual([map.songs[0].title, map.songs[0].ref, map.songs[0].source, map.songs[0].song], ['Ein ganz neues Lied', 'olp-9', 'openlp', 'p5hg']);
    assert.strictEqual((await pstate()).unknown, null);
    g.ws.close();
  } finally { await ol.close(); }
});

await step('OpenLP: Lesung (bibles) und Ansage (custom) starten ihre Stimmung, leere Folie lässt das Licht, nächstes Lied beendet die Stimmung', async () => {
  const ol = await startOpenLP({ httpPort: P.olHttp, wsPort: P.olWs });
  try {
    ol.setLive(HG, 2);
    await songIs('p5hg', 2, 'V2 = Strophe 2');
    // „schwarz“ meldet OpenLP nur über den WebSocket: auf die neue Verbindung warten (nach Ausfall 5–15 s)
    await until(async () => (await pstate()).transport === 'websocket', 20000, 'WebSocket wieder da');
    ol.setLive({ id: 'olp-b', title: 'Johannes 3,16', name: 'bibles', slides: [{ tag: '1', text: 'Denn also hat Gott' }] }, 0);
    await until(() => running(moodRead), 5000, 'Lesung-Stimmung');
    await until(async () => !(await sstate()).running, 3000, 'Lied ausgeblendet');
    ol.setLive({ id: 'olp-c', title: 'Abkündigungen', name: 'custom', slides: [{ tag: '1', text: 'Termine' }] }, 0);
    await until(() => running(moodOther), 5000, 'Nicht-Lied-Stimmung');
    await until(async () => !(await running(moodRead)), 3000, 'Lesung aus');
    const st = await pstate();
    assert.deepStrictEqual([st.action, st.other.type, st.other.mood], ['other', 'other', 'P5 Ansage']);
    ol.setBlank(true);
    await until(async () => (await pstate()).action === 'blank', 4000, 'schwarz erkannt');
    assert.strictEqual(await running(moodOther), true, 'schwarz: Licht bleibt');
    ol.setLive(GG, 0);
    await songIs('p5gg', 0, 'zurück zum Lied');
    await until(async () => !(await running(moodOther)), 3000, 'Stimmung aus');
  } finally { await ol.close(); }
});

await step('Hand hat Vorrang: „pausieren bis zum nächsten Lied“ und „sofort weiter folgen“', async () => {
  const ol = await startOpenLP({ httpPort: P.olHttp, wsPort: P.olWs });
  try {
    ol.setLive(GG, 0);
    await songIs('p5gg', 0, 'Start');
    await a.ok('song.go', { song: 'p5gg', index: 4 });   // von Hand: Bridge
    assert.strictEqual((await pstate()).paused, true, 'pausiert');
    ol.select(2); await sleep(1000);
    assert.strictEqual((await sstate()).index, 4, 'Folie wechselt, Hand bleibt');
    ol.setLive(HG, 1);   // nächstes Lied: folgt wieder
    await songIs('p5hg', 1, 'nächstes Lied');
    assert.strictEqual((await pstate()).paused, false);
    // Einstellung „sofort weiter folgen“
    await setCfg({ source: 'openlp', host: '127.0.0.1', port: P.olHttp, wsPort: P.olWs, manual: 'follow', otherMood: moodOther, readingMood: moodRead });
    await a.ok('song.go', { song: 'p5hg', index: 3 });
    assert.strictEqual((await pstate()).paused, false, 'nicht pausiert');
    ol.select(2);
    await songIs('p5hg', 2, 'gleich weiter gefolgt');
    // in Bedienen: „▶ weiter folgen“ nach Pause
    await setCfg({ source: 'openlp', host: '127.0.0.1', port: P.olHttp, wsPort: P.olWs, otherMood: moodOther, readingMood: moodRead });
    await a.ok('song.next');
    assert.strictEqual((await pstate()).paused, true);
    const r = await a.ok('presentation.follow', { on: true });
    assert.strictEqual(r.paused, false);
    await songIs('p5hg', 2, 'weiter folgen übernimmt sofort den Stand der Präsentation');
  } finally { await ol.close(); }
});

await step('„Folgen aus“ stoppt das Schalten (zeigt nur noch), „Folgen an“ übernimmt; Gast darf nicht', async () => {
  const ol = await startOpenLP({ httpPort: P.olHttp, wsPort: P.olWs });
  try {
    ol.setLive(GG, 0);
    await songIs('p5gg', 0, 'Start');
    const g = client(); await g.open;
    assert.strictEqual((await g.call('presentation.follow', { on: false })).error?.code, 'forbidden');
    assert.strictEqual((await a.call('presentation.follow', {})).error?.code, 'invalid');
    assert.strictEqual((await a.ok('presentation.follow', { on: false })).follow, false);
    ol.select(5);
    await until(async () => (await pstate()).item?.label === 'B1', 4000, 'Anzeige folgt weiter');
    await sleep(400);
    assert.strictEqual((await sstate()).index, 0, 'aus: nichts geschaltet');
    await a.ok('presentation.follow', { on: true });
    await songIs('p5gg', 4, 'an: aktueller Stand');
    g.ws.close();
  } finally { await ol.close(); }
});

await step('OpenLP ohne WebSocket: Abfrage alle 0,7 s; zu große Antwort wird verworfen', async () => {
  const ol = await startOpenLP({ httpPort: P.olHttp, wsPort: P.olWs, ws: false });
  try {
    ol.setLive(HG, 0);
    await songIs('p5hg', 0, 'Intro per Abfrage');
    assert.strictEqual((await pstate()).transport, 'abfrage');
    ol.setBig(true);
    await until(async () => { const s = await pstate(); return !s.connected && /zu groß|abgebrochen/.test(s.error || '') ? s : null; }, 6000, 'Fehler „zu groß“');
    ol.setBig(false);
    ol.select(3);
    await songIs('p5hg', 3, 'danach wieder normal');
  } finally { await ol.close(); }
});

await step('ProPresenter: Stream (slide_index?chunked=true), Gruppen-Namen → Teile; /v1/presentation/active', async () => {
  const pp = await startProPresenter({ port: P.pro, paths: ['active'] });
  try {
    const pres = { uuid: 'A1B2C3D4-0000-1111-2222-333344445555', name: 'Herr, deine Güte', groups: [{ name: 'Intro', slides: 1 }, { name: 'Verse 1', slides: 2 }, { name: 'Verse 2', slides: 2 }, { name: 'Tag', slides: 1 }] };
    pp.setPresentation(pres, 0);
    await a.ok('project.extra.set', { key: 'presentMap', value: { songs: [], parts: [{ label: 'Tag', kind: 'ending' }] } });   // gelernte Marke
    await setCfg({ source: 'propresenter', host: '127.0.0.1', port: P.pro, otherMood: moodOther });
    await until(async () => { const s = await pstate(); return s.connected && s.transport === 'stream'; }, 6000, 'Stream');
    await songIs('p5hg', 0, 'Intro');
    pp.select(2); await songIs('p5hg', 1, 'Verse 1 (zweite Folie)');
    pp.select(3); await songIs('p5hg', 2, 'Verse 2');
    pp.select(5); await songIs('p5hg', 3, 'Tag (gelernt) = Schluss');
    assert.ok(pp.seen.includes('/v1/presentation/active'), 'Präsentation über /active');
    assert.ok(!pp.seen.some((x) => x.includes('{') || x.includes('..')), 'nur feste Pfade');
  } finally { await pp.close(); }
});

await step('ProPresenter ohne Stream: Abfrage, Rückfall /v1/presentation/current; zu große Präsentation wird verworfen', async () => {
  const pp = await startProPresenter({ port: P.pro2, stream: false, paths: ['current'] });
  try {
    pp.setPresentation({ uuid: 'B1', name: 'Großer Gott, wir loben dich', groups: [{ name: 'Verse 1', slides: 1 }, { name: 'Chorus', slides: 1 }, { name: 'Verse 2', slides: 1 }, { name: 'Chorus', slides: 1 }, { name: 'Bridge', slides: 1 }] }, 0);
    await setCfg({ source: 'propresenter', host: '127.0.0.1', port: P.pro2, otherMood: moodOther });
    await songIs('p5gg', 0, 'Verse 1');
    assert.strictEqual((await pstate()).transport, 'abfrage');
    pp.select(3); await songIs('p5gg', 3, 'zweiter Chorus');
    assert.ok(pp.seen.includes('/v1/presentation/current'), 'Rückfall /current');
    pp.setBig(true);
    pp.setPresentation({ uuid: 'B2', name: 'Riesig', groups: [] }, 0);
    await until(async () => /zu groß|abgebrochen/.test((await pstate()).error || ''), 8000, 'zu groß');
    assert.deepStrictEqual([(await sstate()).song, (await sstate()).index], ['p5gg', 3], 'Licht bleibt');
  } finally { await pp.close(); }
});

await step('ProPresenter: Port ist Pflicht (kein Standard-Port), nur Adressen im lokalen Netz', async () => {
  await setCfg({ source: 'propresenter', host: '127.0.0.1' });
  await until(async () => /Port fehlt/.test((await pstate()).error || ''), 3000, 'Port fehlt');
  await setCfg({ source: 'propresenter', host: '8.8.8.8', port: 1025 });
  await until(async () => /lokalen Netz/.test((await pstate()).error || ''), 3000, 'nur LAN');
  const t = await a.ok('presentation.test', { source: 'openlp', host: '93.184.216.34', port: 4316 });
  assert.deepStrictEqual([t.ok, /lokalen Netz/.test(t.error)], [false, true], 'Test: fremdes Netz abgelehnt');
  const t2 = await a.ok('presentation.test', { source: 'openlp', host: '127.0.0.1', port: 1 });
  assert.strictEqual(t2.ok, false, 'Test: nichts erreichbar');
});

await step('SongBeamer (OSC über UDP): /xremote, Versmarker schaltet Teile, fremder Absender und Übergroßes werden verworfen', async () => {
  const sb = await startSongBeamer({ port: P.sb });
  try {
    await setCfg({ source: 'songbeamer', host: '127.0.0.1', port: P.sb, otherMood: moodOther });
    await until(() => sb.client, 4000, '/xremote kommt an');
    assert.ok(sb.queries.includes('/presentation/pagecaption'), 'fragt den Stand ab');
    sb.show('C:\\Lieder\\Großer Gott, wir loben dich.sng', 'Vers 1', 1);
    await songIs('p5gg', 0, 'Vers 1');
    assert.strictEqual((await pstate()).item.title, 'Großer Gott, wir loben dich', 'nur Dateiname, ohne Ordner');
    sb.page('Refrain', 2); await songIs('p5gg', 1, 'Refrain');
    sb.page('Vers 2', 3); await songIs('p5gg', 2, 'Vers 2');
    // fremder Absender (andere Adresse) und übergroßes Paket: nichts
    // (127.0.0.2 gibt es nicht überall – dann ein fremder Port auf derselben Adresse: auch der wird abgelehnt)
    let evil = dgram.createSocket('udp4');
    try { await new Promise((r, j) => { evil.once('error', j); evil.bind(0, '127.0.0.2', r); }); }
    catch { evil = dgram.createSocket('udp4'); await new Promise((r) => evil.bind(0, '127.0.0.1', r)); }
    const send = (buf) => new Promise((r) => evil.send(buf, sb.client.port, '127.0.0.1', r));
    await send(osc('/presentation/pagecaption', 'Bridge'));
    sb.raw(Buffer.concat([osc('/presentation/pagecaption', 'Bridge'), Buffer.alloc(9000)]));
    await sleep(1000);
    assert.strictEqual((await sstate()).index, 2, 'fremde/übergroße Pakete ändern nichts');
    evil.close();
    // Bündel mit riesiger Längenangabe (Überlauf) darf nichts kaputt machen
    const bad = Buffer.concat([Buffer.from('#bundle\0'), Buffer.alloc(8), Buffer.from([0x7f, 0xff, 0xff, 0xf0]), Buffer.alloc(16)]);
    sb.raw(bad); sb.raw(Buffer.concat([Buffer.from('#bundle\0'), Buffer.alloc(4)]));
    await sleep(500);
    assert.strictEqual((await sstate()).index, 2, 'nach kaputten Bündeln läuft alles weiter');
    sb.show('Predigt.ppt', '', 1);
    await until(() => running(moodOther), 5000, 'andere Datei = Nicht-Lied');
    assert.ok(await until(() => sb.xremotes >= 2, 10000, '/xremote erneuert'), 'Abo erneuert');
  } finally { await sb.close(); }
});

await step('PowerPoint-Helfer (POST, Schlüssel in der Kopfzeile): Abschnitt = Lied, [Refrain] = Teil; Prüfsumme; Zähler; veraltetes GET geht noch', async () => {
  await setCfg({ source: 'powerpoint', otherMood: moodOther, readingMood: moodRead });
  const k = await a.ok('presentation.key.get');
  assert.strictEqual(k.header, 'X-LightDeck-Key');
  const post = (body, headers = { 'X-LightDeck-Key': k.key }, raw) => fetch(HTTP + '/api/v2/present', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: raw ?? JSON.stringify(body) });
  // so meldet lightdeck-powerpoint.ps1 (Send-State)
  const helper = (song, part, index, type = '') => post({ source: 'powerpoint', song, part, index, type, ref: 'Gottesdienst#' + song });
  assert.strictEqual((await helper('Großer Gott, wir loben dich', 'Strophe 1', 3)).status, 200);
  await songIs('p5gg', 0, 'Strophe 1');
  await helper('Großer Gott, wir loben dich', 'Refrain', 4); await songIs('p5gg', 1, 'Refrain');
  await helper('Gottesdienst', 'Lesung', 7); await until(() => running(moodRead), 5000, '[Lesung] = Lesung');
  // Schlüssel: falsch, fehlt, in der Adresse bei POST → abgelehnt
  assert.strictEqual((await post({ song: 'x' }, { 'X-LightDeck-Key': 'falsch' })).status, 403);
  assert.strictEqual((await post({ song: 'x' }, {})).status, 403);
  assert.strictEqual((await fetch(`${HTTP}/api/v2/present?key=${k.key}`, { method: 'POST', body: '{}' })).status, 403, 'POST nur mit Kopfzeile');
  assert.strictEqual((await post(null, undefined, '{kaputt')).status, 400);
  // übergroß: die Verbindung wird getrennt (Grenze 64 KB) bzw. 413
  const big = await post({ song: 'x'.repeat(100 * 1024) }).then((r) => r.status).catch(() => 'getrennt');
  assert.ok(big === 413 || big === 'getrennt', 'übergroß: ' + big);
  // Zähler: höchstens 20 Meldungen je Sekunde
  await sleep(1100);
  const codes = await Promise.all(Array.from({ length: 30 }, () => post({ song: 'Gottesdienst', part: 'Lesung' }).then((r) => r.status)));
  assert.ok(codes.includes(429) && codes.filter((c) => c === 200).length <= 20, 'Zähler: ' + codes.join(','));
  await sleep(1100);
  // veraltetes GET mit Schlüssel in der Adresse geht noch (mit Hinweis „Deprecation“)
  const g = await fetch(`${HTTP}/api/v2/present?${new URLSearchParams({ key: k.key, song: 'Herr, deine Güte', slide: 'x' })}`);
  assert.strictEqual(g.status, 200);
  assert.strictEqual(g.headers.get('deprecation'), 'true');
  await songIs('p5hg', 0, 'GET: Lied ohne Teil-Marke startet beim ersten Teil');
  // Helfer zum Herunterladen: gleiche Prüfsumme wie die Datei im Repo
  const h = await a.ok('presentation.helper');
  const file = readFileSync(new URL('../web/tools/lightdeck-powerpoint.ps1', import.meta.url));
  assert.strictEqual(h.sha256, createHash('sha256').update(file).digest('hex'));
  const dl = await fetch(HTTP + h.path);
  assert.strictEqual(dl.status, 200);
  assert.strictEqual(createHash('sha256').update(Buffer.from(await dl.arrayBuffer())).digest('hex'), h.sha256, 'ausgeliefert = geprüft');
  // Sperre nach 10 falschen Schlüsseln (im Test kurz: LDC_PRESENT_BLOCK_MS)
  for (let i = 0; i < 11; i++) await post({ song: 'x' }, { 'X-LightDeck-Key': 'falsch' + i });
  assert.strictEqual((await helper('Gottesdienst', 'Lesung', 1)).status, 429, 'gesperrt, auch mit richtigem Schlüssel');
  await sleep(Number(process.env.LDC_PRESENT_BLOCK_MS || 2000) + 300);
  assert.strictEqual((await helper('Gottesdienst', 'Lesung', 1)).status, 200, 'Sperre vorbei');
});

await step('Ablauf-Schritte folgen (follow: cues): jede neue Folie = Ablauf weiter, Hand pausiert', async () => {
  const cue = (await a.ok('chaser.create', { name: 'P5 Gottesdienst', steps: [sV, sC, sB, sE].map((f) => ({ function: f, hold: null })) })).id;
  fnIds.push(cue);
  await a.ok('function.stopAll'); await sleep(300);
  await setCfg({ source: 'http', follow: 'cues', slideCue: cue });
  await a.ok('cue.go', { id: cue });   // Hand: pausiert
  assert.strictEqual((await pstate()).paused, true);
  await a.ok('presentation.follow', { on: true });
  await sleep(300);
  const step0 = (await a.ok('cue.get', { id: cue })).step;
  await a.ok('presentation.event', { song: 'Lied A', slide: 'Folie 1' });
  await until(async () => (await a.ok('cue.get', { id: cue })).step === step0 + 1, 3000, `Ablauf weiter (von ${step0}, ist ${(await a.ok('cue.get', { id: cue })).step})`);
  await a.ok('presentation.event', { song: 'Lied A', slide: 'Folie 2' });
  await until(async () => (await a.ok('cue.get', { id: cue })).step === step0 + 2, 3000, 'noch einmal weiter');
  assert.strictEqual((await sstate()).running, false, 'kein Lied-Teil geschaltet');
});

await step('Rechte: Programm/Rechner/Port und „Verbindung testen“ nur Admin; neuer Schlüssel nur Admin', async () => {
  await setCfg({ source: 'openlp', host: '127.0.0.1', port: P.olHttp, wsPort: P.olWs });
  const TPIN = '7531';
  await a.ok('auth.pin.set', { role: 'technician', pin: TPIN });
  try {
    const tc = client({ Cookie: await login({ pin: TPIN }) }); await tc.open;
    const cur = (await tc.ok('project.extra.get', { key: 'presentation' })).value;
    assert.strictEqual((await tc.call('project.extra.set', { key: 'presentation', value: { ...cur, host: '192.168.1.99' } })).error?.code, 'forbidden', 'Rechner nur Admin');
    assert.strictEqual((await tc.call('project.extra.set', { key: 'presentation', value: { ...cur, port: 4400 } })).error?.code, 'forbidden', 'Port nur Admin');
    assert.ok(!(await tc.call('project.extra.set', { key: 'presentation', value: { ...cur, manual: 'follow' } })).error, 'Verhalten darf der Techniker');
    assert.strictEqual((await tc.call('presentation.test', { source: 'openlp', host: '127.0.0.1', port: 22 })).error?.code, 'forbidden');
    assert.strictEqual((await tc.call('presentation.key.renew')).error?.code, 'forbidden');
    tc.ws.close();
  } finally { await a.ok('auth.pin.set', { role: 'technician', pin: null }); }
  const k1 = (await a.ok('presentation.key.get')).key;
  const k2 = (await a.ok('presentation.key.renew')).key;
  assert.ok(k1 !== k2 && /^[a-z0-9]{16}$/.test(k2));
  await setCfg({ source: 'powerpoint' });
  const r = await fetch(HTTP + '/api/v2/present', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LightDeck-Key': k1 }, body: '{"song":"x"}' });
  assert.strictEqual(r.status, 403, 'alter Schlüssel gilt nicht mehr');
});

// ---- aufräumen
await a.ok('project.extra.set', { key: 'presentation', value: { enabled: false } });
await a.ok('presentation.follow', { on: true });
await a.ok('function.stopAll'); await sleep(300);
await a.ok('project.extra.set', { key: 'songs', value: songsBefore });
await a.ok('project.extra.set', { key: 'songMoods', value: moodsBefore });
await a.ok('project.extra.set', { key: 'presentMap', value: null });
for (const id of fnIds.reverse()) await a.call('function.delete', { id });
await a.call('fixture.remove', { id: fx });
a.ws.close();
if (failed) { console.log(`\n${failed} Fehler`); process.exit(1); }
console.log('\nPaket 5 (Präsentation folgen): alle Prüfungen bestanden');
process.exit(0);
