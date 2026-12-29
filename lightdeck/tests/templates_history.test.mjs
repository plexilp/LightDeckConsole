// API-Test Paket 4: Projekt-Vorlagen (project.template.*, Zuordnung beim Übernehmen über project.merge mit fixtureMap /
// fixtureConvert / omitFixtures, Rückgängig), feindliche Vorlagen, Änderungs-Verlauf (history.list, Obergrenze) und
// „Auf Stand von … zurück“ (project.version.diff/restore).
//   LDC_ADMIN_PASSWORD=… node lightdeck/tests/templates_history.test.mjs   (LDC=http://127.0.0.1:9999; Server mit LDC_HISTORY_MAX=60)
// Stellt am Ende das vorher geladene Projekt wieder her, damit api_v2.test.mjs danach unverändert läuft.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const HTTP = process.env.LDC || 'http://127.0.0.1:9999';
const WSURL = HTTP.replace(/^http/, 'ws') + '/api/v2';
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function client(headers = {}) {
  const ws = new WebSocket(WSURL, { headers: { Origin: HTTP, 'User-Agent': 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Mobile', ...headers }, maxPayload: 64 * 1024 * 1024 });
  const pending = new Map(); let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
  const call = (method, params = {}) => new Promise((ok) => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const ok = async (method, params) => { const r = await call(method, params); if (r.error) throw new Error(`${method}: ${r.error.code} ${r.error.message}`); return r.result; };
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('unexpected-response', (_q, res) => j(new Error('HTTP ' + res.statusCode))); ws.on('error', j); });
  return { ws, call, ok, open };
}
async function login(body) {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HTTP }, body: JSON.stringify(body) });
  assert.strictEqual(r.status, 200, 'Anmeldung');
  return r.headers.get('set-cookie').split(';')[0];
}

// --- ZIP ohne Kompression (wie web/js/zip.js), zum Lesen der Vorlage und zum Bauen feindlicher Dateien
const CRC = (() => { const tab = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tab[n] = c >>> 0; } return tab; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function makeZip(files, { method = 0 } = {}) {
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data), crc = crc32(data);
    const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x0800, 6); loc.writeUInt16LE(method, 8);
    loc.writeUInt32LE(crc, 14); loc.writeUInt32LE(data.length, 18); loc.writeUInt32LE(data.length, 22); loc.writeUInt16LE(name.length, 26);
    parts.push(loc, name, data);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(method, 10);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(off, 42);
    central.push(cen, name); off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
function readZip(buf) {
  const out = {}; let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < buf.readUInt16LE(eocd + 10); i++) {
    const size = buf.readUInt32LE(p + 24), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    assert.strictEqual(buf.readUInt16LE(p + 10), 0, 'nur „stored“');
    const name = buf.subarray(p + 46, p + 46 + nlen).toString();
    const data = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    out[name] = buf.subarray(data, data + size);
    p += 46 + nlen + xlen + clen;
  }
  return out;
}
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=', 'base64');

let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { failed++; console.log('✘', name, '\n   ', e.stack || e.message); } };

const admin = client({ Cookie: await login({ user: 'admin', password: ADMIN_PW }) });
await admin.open;
// vorher geladenes Projekt merken (am Ende wiederherstellen)
const before = await admin.ok('project.export', { definitions: true });
const beforeInfo = await admin.ok('project.info');
const pinsBefore = (await admin.ok('auth.settings.get')).pins;

const fxId = (r) => r.fixtures[0].id;
const addFx = (model, mode, name, address, extra = {}) => admin.ok('fixture.add', { manufacturer: 'Generic', model, mode, name, universe: 1, address, ...extra }).then(fxId);
const SUFFIX = String(Date.now()).slice(-6);
const SRC = 'P4 Vorlage ' + SUFFIX, DST = 'P4 Ziel ' + SUFFIX, VER = 'P4 Verlauf ' + SUFFIX;

// ---------------------------------------------------------------- Vorlage bauen
await admin.ok('project.new');
await sleep(300);
const A = await addFx('Generic RGBW', 'RGBW', 'TA', 1);
const B = await addFx('Generic RGBW', 'Dimmer RGBW', 'TB', 10);
const C = await admin.ok('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', channels: 1, name: 'TC', universe: 1, address: 20 }).then(fxId);
const advent = await admin.ok('scene.create', { name: 'Advent', values: [
  { fixture: A, channel: 0, value: 255 }, { fixture: B, channel: 0, value: 255 }, { fixture: B, channel: 1, value: 200 }, { fixture: C, channel: 0, value: 128 }] });
const seq = await admin.ok('sequence.create', { name: 'Lauflicht', fixtures: [B] });
await admin.ok('chaser.steps.set', { id: seq.id, steps: Array.from({ length: 600 }, (_, i) => ({ values: [[B, 0, i % 2 ? 128 : 255], [B, 1, i % 256]], hold: 100 })) });
await admin.ok('script.create', { name: 'P4 Skript', text: 'systemcommand:/bin/true' }).catch(() => null);
await admin.ok('project.extra.set', { key: 'songs', value: [{ id: 's1', title: 'Stille Nacht', parts: [] }] });
await admin.ok('project.extra.set', { key: 'operatorMode', value: { enabled: true, functions: [advent.id] } });
await admin.ok('project.extra.set', { key: 'myToken', value: { apiToken: 'GEHEIM-123' } });
await admin.ok('project.extra.set', { key: 'smarthome', value: { bridge: 'b1', lamps: [] } });
await admin.ok('project.save', { name: SRC });

let tpl = null, files = null;
await step('Vorlage exportieren: Datei mit template.json, project.qxw, Vorschaubild', async () => {
  tpl = await admin.ok('project.template.export', { title: 'Advent-Vorlage', description: 'Für Gottesdienste im Advent', author: 'Gemeinde Test',
    preview: 'data:image/jpeg;base64,' + JPEG.toString('base64') });
  assert.match(tpl.name, /\.ldctemplate$/);
  files = readZip(Buffer.from(tpl.data, 'base64'));
  assert.deepStrictEqual(Object.keys(files).sort(), ['preview.jpg', 'project.qxw', 'template.json']);
  const meta = JSON.parse(files['template.json']);
  assert.strictEqual(meta.format, 'lightdeck-template');
  assert.strictEqual(meta.title, 'Advent-Vorlage');
  assert.strictEqual(meta.author, 'Gemeinde Test');
  assert.strictEqual(meta.fixtures, 3);
  assert.ok(meta.fixtureTypes.some((x) => x.model === 'Generic RGBW' && x.mode === 'Dimmer RGBW'), 'Gerätetypen');
  assert.ok(files['preview.jpg'].equals(JPEG));
});
await step('Vorlage ohne Ausgänge, Schlüssel, PINs, Konten, Smart Home, Bediener-Freigaben und Skripte', async () => {
  const qxw = files['project.qxw'].toString();
  assert.ok(qxw.includes('<Workspace') && qxw.includes('Advent'), 'Projekt enthalten');
  for (const bad of ['<Output', '<Input ', '<Feedback', 'operatorMode', 'myToken', 'GEHEIM', 'smarthome', 'P4 Skript', 'systemcommand', '<VirtualConsole', 'password', 'pin"'])
    assert.ok(!qxw.includes(bad), `enthält nicht ${bad}`);
  assert.ok(qxw.includes('Stille Nacht'), 'Lieder enthalten');
  const all = Buffer.from(tpl.data, 'base64').toString('latin1');
  assert.ok(!all.includes('GEHEIM') && !all.includes(ADMIN_PW), 'nirgends Geheimnisse');
});
await step('Vorlage teilen: Link 30 Minuten, ohne Anmeldung herunterladbar, widerrufbar', async () => {
  const s = await admin.ok('project.template.export', { title: 'Geteilt', share: true });
  assert.match(s.share.path, /^\/api\/v2\/template\/[A-Za-z0-9_-]{16,64}$/);
  const r = await fetch(HTTP + s.share.path);
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-disposition') || '', /Geteilt\.ldctemplate/);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(s.data, 'base64')), 'gleiche Datei');
  assert.strictEqual((await fetch(HTTP + s.share.path.slice(0, -2) + 'xx')).status, 404, 'falscher Link');
  assert.strictEqual((await fetch(HTTP + '/api/v2/template/../backup')).status !== 200, true);
  await admin.ok('project.template.unshare', { path: s.share.path });
  assert.strictEqual((await fetch(HTTP + s.share.path)).status, 404, 'nach Widerruf');
});

// ---------------------------------------------------------------- Vorlage verwenden
let readRes = null, merged = null, X = 0, Y = 0;
await step('Vorlage lesen: Titel, Beschreibung, Vorschau, bereinigtes Projekt', async () => {
  readRes = await admin.ok('project.template.read', { data: tpl.data });
  assert.strictEqual(readRes.meta.title, 'Advent-Vorlage');
  assert.strictEqual(readRes.meta.description, 'Für Gottesdienste im Advent');
  assert.match(readRes.preview, /^data:image\/jpeg;base64,/);
  assert.ok(readRes.xml.includes('Advent') && !readRes.xml.includes('<Output'));
});
await step('Übernehmen mit Zuordnung: gleicher Typ weiterbenutzt, anderer RGB-Typ umgerechnet, weggelassen fällt weg', async () => {
  await admin.ok('project.new');
  await sleep(300);
  X = await addFx('Generic RGBW', 'RGBW', 'Eigene A', 101);
  Y = await addFx('Generic RGBW', 'WRGB', 'Eigene B', 110);
  await admin.ok('project.save', { name: DST });
  const pv = await admin.ok('project.merge.preview', { xml: readRes.xml, compatible: true });
  const pa = pv.fixtures.find((f) => f.name === 'TA'), pb = pv.fixtures.find((f) => f.name === 'TB'), pc = pv.fixtures.find((f) => f.name === 'TC');
  assert.ok(pa.compatible.some((c) => c.id === X && c.same), 'gleicher Typ vorgeschlagen');
  assert.ok(pb.compatible.some((c) => c.id === Y && !c.same && c.compatible), 'ähnlicher Typ vorgeschlagen');
  assert.ok(pb.caps.includes('rgb') && pb.caps.includes('dimmer'), 'Fähigkeiten');
  const tMerge = Date.now();
  merged = await admin.ok('project.merge', { xml: readRes.xml, templateTitle: 'Advent-Vorlage', fixtures: pv.fixtures.map((f) => f.id), functions: pv.functions.map((f) => f.id),
    extra: { songs: pv.extra.songs.map((s) => s.id) }, fixtureMap: { [pa.id]: X }, fixtureConvert: { [pb.id]: Y }, omitFixtures: [pc.id] });
  assert.ok(Date.now() - tMerge < 5000, 'Übernehmen schnell: ' + (Date.now() - tMerge) + ' ms');
  const fl = await admin.ok('fixture.list');
  assert.strictEqual(fl.length, 2, 'keine neuen Lampen');
  const sc = (await admin.ok('function.list')).find((f) => f.name === 'Advent');
  assert.ok(sc, 'Szene übernommen');
  const vals = (await admin.ok('scene.get', { id: sc.id })).values;
  const v = (fx, ch) => vals.find((x) => x.fixture === fx && x.channel === ch)?.value;
  assert.strictEqual(v(X, 0), 255, 'gleicher Typ: Rot');
  assert.strictEqual(v(Y, 1), 200, 'WRGB: Rot auf Kanal 2 (Dimmer eingerechnet)');
  assert.ok(vals.every((x) => x.fixture === X || x.fixture === Y), 'weggelassene Lampe fällt weg');
  assert.ok(merged.fixtures.some((x) => x.converted && x.to === Y));
  // Sequenz auf der umgerechneten Lampe: alle Schritte mit denselben Kanälen, Rot mit Dimmer verrechnet
  const sq = (await admin.ok('function.list')).find((f) => f.name === 'Lauflicht');
  const steps = (await admin.ok('cue.get', { id: sq.id })).steps;
  assert.strictEqual(steps.length, 600);
  const chans = (st) => st.values.map((v) => `${v[0]}:${v[1]}`).join(',');
  assert.ok(steps.every((st) => chans(st) === chans(steps[0])), 'gleiche Kanäle in jedem Schritt');
  const red = (st) => st.values.find((v) => v[0] === Y && v[1] === 1)?.[2];
  assert.strictEqual(red(steps[3]), Math.round(3 * 128 / 255), 'Rot × Dimmer');
  assert.strictEqual(red(steps[4]), 4);
  const songs = (await admin.ok('project.extra.get', { key: 'songs' })).value;
  assert.ok(songs.some((s) => s.title === 'Stille Nacht'), 'Lied übernommen');
  assert.ok(merged.undoable && merged.undoGroup, 'ein Rückgängig-Schritt');
});
await step('Übernahme zurücknehmen (undoGroup + extraBefore)', async () => {
  await admin.ok('project.undo', { group: merged.undoGroup });
  for (const [key, value] of Object.entries(merged.extraBefore || {})) await admin.ok('project.extra.set', { key, value, ifRev: merged.extraRevs?.[key] });
  assert.ok(!(await admin.ok('function.list')).some((f) => f.name === 'Advent'), 'Szene entfernt');
  const songs = (await admin.ok('project.extra.get', { key: 'songs' })).value || [];
  assert.ok(!songs.some((s) => s.title === 'Stille Nacht'), 'Lied entfernt');
  assert.strictEqual((await admin.ok('fixture.list')).length, 2, 'eigene Lampen bleiben');
});
await step('Übernehmen in ein leeres Projekt: Lampen neu angelegt', async () => {
  await admin.ok('project.new');
  await sleep(300);
  const pv = await admin.ok('project.merge.preview', { xml: readRes.xml, compatible: true });
  await admin.ok('project.merge', { xml: readRes.xml, fixtures: pv.fixtures.map((f) => f.id), functions: pv.functions.map((f) => f.id) });
  const fl = await admin.ok('fixture.list');
  assert.strictEqual(fl.length, 3);
  assert.ok((await admin.ok('function.list')).some((f) => f.name === 'Advent'));
  assert.ok(!(await admin.ok('function.list')).some((f) => f.type === 'Script'), 'kein Skript aus der Vorlage');
});

// ---------------------------------------------------------------- Feindliche Vorlagen
const META = JSON.stringify({ format: 'lightdeck-template', version: 1, title: 'X' });
const QXW = '<?xml version="1.0"?><!DOCTYPE Workspace><Workspace><Engine></Engine></Workspace>';
const rejects = async (label, data, rx) => {
  const r = await admin.call('project.template.read', { data });
  assert.strictEqual(r.error?.code, 'invalid', label + ': ' + JSON.stringify(r.error || r.result).slice(0, 120));
  if (rx) assert.match(r.error.message, rx, label);
};
await step('Feindliche Vorlagen: zu groß, zu viele Einträge, Pfade, falsche JSON-Typen, komprimiert, kaputt', async () => {
  const t0 = Date.now();
  await rejects('zu groß', makeZip([{ name: 'template.json', data: META }, { name: 'project.qxw', data: Buffer.alloc(2_950_000, 32) }]).toString('base64'), /zu groß/);
  await rejects('zu viele Einträge', makeZip(Array.from({ length: 9 }, (_, i) => ({ name: i ? `x${i}` : 'template.json', data: META }))).toString('base64'), /zu viele/);
  for (const name of ['../evil.qxw', '/etc/passwd', 'sub/project.qxw', 'C:\\x', 'project.qxw\u0000.txt', 'evil.sh'])
    await rejects('Pfad ' + JSON.stringify(name), makeZip([{ name: 'template.json', data: META }, { name, data: QXW }]).toString('base64'), /unbekannte|Pfad/);
  await rejects('doppelt', makeZip([{ name: 'template.json', data: META }, { name: 'template.json', data: META }, { name: 'project.qxw', data: QXW }]).toString('base64'), /doppelt/);
  await rejects('komprimiert', makeZip([{ name: 'template.json', data: META }, { name: 'project.qxw', data: QXW }], { method: 8 }).toString('base64'), /komprimiert/);
  const z = makeZip([{ name: 'template.json', data: META }, { name: 'project.qxw', data: QXW }]); z[50] ^= 0xff;   /* im Inhalt von template.json */
  await rejects('Prüfsumme', z.toString('base64'), /beschädigt/);
  for (const [label, meta] of [['Titel als Zahl', { format: 'lightdeck-template', version: 1, title: 5 }], ['Titel fehlt', { format: 'lightdeck-template', version: 1 }],
    ['Format falsch', { format: 'x', version: 1, title: 'X' }], ['Version Text', { format: 'lightdeck-template', version: '1', title: 'X' }],
    ['Typen kein Array', { format: 'lightdeck-template', version: 1, title: 'X', fixtureTypes: 'a' }], ['Typ ohne Modell', { format: 'lightdeck-template', version: 1, title: 'X', fixtureTypes: [{ manufacturer: 'a' }] }],
    ['Beschreibung Objekt', { format: 'lightdeck-template', version: 1, title: 'X', description: { a: 1 } }]])
    await rejects(label, makeZip([{ name: 'template.json', data: JSON.stringify(meta) }, { name: 'project.qxw', data: QXW }]).toString('base64'));
  await rejects('JSON-Array', makeZip([{ name: 'template.json', data: '[1,2]' }, { name: 'project.qxw', data: QXW }]).toString('base64'));
  await rejects('Bild falsch', makeZip([{ name: 'template.json', data: META }, { name: 'project.qxw', data: QXW }, { name: 'preview.png', data: '<svg onload=alert(1)>' }]).toString('base64'), /Vorschaubild/);
  await rejects('zu viele Lampen', makeZip([{ name: 'template.json', data: META }, { name: 'project.qxw', data: '<Workspace>' + '<Fixture>'.repeat(10001) + '</Workspace>' }]).toString('base64'), /zu viele/);
  await rejects('keine Vorlage', Buffer.from('hallo').toString('base64'));
  await rejects('data Zahl', 42);
  assert.ok(Date.now() - t0 < 5000, 'schnell abgewiesen');
  const r = await admin.call('project.template.export', { title: 'x', preview: 'data:image/svg+xml;base64,PHN2Zz4=' });
  assert.strictEqual(r.error?.code, 'invalid', 'Export: nur JPEG/PNG als Vorschau');
});
await step('Fremde Vorlage wird bereinigt: Anmeldename (Creator), Monitor-Pfade, Netzwerkpfade in Bild-Mustern, Skripte, Steuerzeichen', async () => {
  const qxw = `<?xml version="1.0"?><!DOCTYPE Workspace><Workspace><Creator><Name>Q Light Controller Plus</Name><Version>5</Version><Author>Max Mustermann</Author></Creator>
    <Engine><InputOutputMap><Universe Name="U1" ID="0" Passthrough="1"><Output Plugin="ArtNet" Line="0"><PluginParameters outputIP="10.9.8.7"/></Output></Universe></InputOutputMap>
    <Function ID="1" Type="RGBMatrix" Name="Bild"><Speed FadeIn="0" FadeOut="0" Duration="500"/><Direction>Forward</Direction><RunOrder>Loop</RunOrder>
      <Algorithm Type="Image"><Filename>\\\\angreifer\\freigabe\\bild.png</Filename><Animation>Static</Animation></Algorithm><FixtureGroup>0</FixtureGroup></Function>
    <Function ID="2" Type="Script" Name="Böse"><Command>systemcommand:rm</Command></Function>
    <Monitor DisplayMode="0"><Background>/home/max/geheim.png</Background></Monitor></Engine></Workspace>`;
  const r = await admin.ok('project.template.read', { data: makeZip([{ name: 'template.json', data: JSON.stringify({ format: 'lightdeck-template', version: 1, title: 'A\u202Egnp.exe\u200B' }) }, { name: 'project.qxw', data: qxw }]).toString('base64') });
  for (const bad of ['Mustermann', 'angreifer', 'freigabe', 'Monitor', 'geheim', 'systemcommand', '10.9.8.7', '<Output']) assert.ok(!r.xml.includes(bad), 'nicht enthalten: ' + bad);
  assert.ok(r.xml.includes('<Filename>bild.png</Filename>'), 'nur der Dateiname');
  assert.strictEqual(r.meta.title, 'Agnp.exe', 'keine Richtungs-/unsichtbaren Zeichen');
});
await step('Feindliche Zuordnung: fixtureConvert/omitFixtures mit falschen Typen werden ignoriert', async () => {
  const pv = await admin.ok('project.merge.preview', { xml: readRes.xml });
  const r = await admin.call('project.merge', { xml: readRes.xml, functions: pv.functions.map((f) => f.id), fixtureConvert: { a: 'b', 1: -5, 99999: 1 }, omitFixtures: ['x', -1, 1e20] });
  assert.ok(!r.error, JSON.stringify(r.error));
});

// ---------------------------------------------------------------- Verlauf
await step('Verlauf: typische Aktionen mit Name, Gerät, Konto; keine Geheimnisse', async () => {
  const h = await admin.ok('history.list', { project: SRC });
  const has = (area, act, name) => h.entries.some((e) => e.area === area && e.act === act && (name === undefined || e.name === name));
  assert.ok(has('scene', 'created', 'Advent'), 'Szene angelegt');
  assert.ok(has('song', 'created', 'Stille Nacht'), 'Lied angelegt');
  assert.ok(has('fixture', 'added', 'TA'), 'Lampe hinzugefügt');
  assert.ok(has('project', 'saved'), 'gespeichert');
  const e = h.entries[0];
  assert.strictEqual(e.user, 'admin'); assert.strictEqual(e.device, 'iPad'); assert.ok(e.time);
  assert.ok(!JSON.stringify(h).includes('GEHEIM'), 'keine Werte');
  // Umbenennen und Duplizieren
  const sc = (await admin.ok('function.list')).find((f) => f.name === 'Advent');
  await admin.ok('function.rename', { id: sc.id, name: 'Advent 2' });
  await admin.ok('fixture.duplicate', { ids: (await admin.ok('fixture.list')).map((f) => f.id).slice(0, 2) }).catch(() => null);
  const cur = await admin.ok('history.list');
  assert.ok(cur.entries.some((x) => x.act === 'renamed' && x.name === 'Advent' && x.to === 'Advent 2'), 'umbenannt');
  // Filter
  const f = await admin.ok('history.list', { area: 'scene' });
  assert.ok(f.entries.length && f.entries.every((x) => x.area === 'scene'), 'Filter Bereich');
  const q = await admin.ok('history.list', { project: '*', q: 'stille' });
  assert.ok(q.entries.length && q.entries.every((x) => /stille/i.test(x.name + x.to)), 'Suche');
  assert.strictEqual((await admin.ok('history.list', { since: Date.now() + 60000 })).entries.length, 0, 'Zeitraum');
  // Live-Bedienung steht nicht im Verlauf
  const n0 = (await admin.ok('history.list', { project: '*' })).total;
  await admin.ok('function.start', { id: sc.id }); await admin.ok('function.stop', { id: sc.id });
  await admin.ok('engine.grandMaster.set', { value: 200 }).catch(() => null);
  assert.strictEqual((await admin.ok('history.list', { project: '*' })).total, n0, 'Bedienen nicht im Verlauf');
});
await step('Verlauf: Obergrenze wird eingehalten (LDC_HISTORY_MAX)', async () => {
  const id = (await admin.ok('scene.create', { name: 'Zähler 0' })).id;
  for (let i = 1; i <= 80; i++) await admin.ok('function.rename', { id, name: 'Zähler ' + i });
  const h = await admin.ok('history.list', { project: '*', limit: 500 });
  assert.ok(h.max >= 5 && h.max <= 200, 'Test-Server mit kleiner Grenze (LDC_HISTORY_MAX) – ist ' + h.max);
  assert.ok(h.total <= h.max, `höchstens ${h.max} Einträge, sind ${h.total}`);
  assert.ok(h.entries[0].name === 'Zähler 79' && h.entries[0].to === 'Zähler 80', 'neueste bleiben');
});
await step('Verlauf nur ab Techniker', async () => {
  await admin.ok('auth.pin.set', { role: 'operator', pin: '7531' });
  const op = client({ Cookie: await login({ pin: '7531' }) });
  await op.open;
  assert.strictEqual((await op.call('history.list')).error?.code, 'forbidden');
  op.ws.close();
  const h = await admin.ok('history.list', { project: '*' });
  assert.ok(!JSON.stringify(h).includes('7531'), 'PIN nicht im Verlauf');
  assert.ok(h.entries.some((e) => e.area === 'access'), 'Zugang geändert steht drin');
  if (!pinsBefore.operator) await admin.ok('auth.pin.set', { role: 'operator', pin: null });
});

// ---------------------------------------------------------------- Zurück auf einen Stand
await step('Auf Stand zurück: Unterschiede, nur Admin mit Bestätigung, jetziger Stand wird vorher Version', async () => {
  await admin.ok('project.new');
  await sleep(300);
  await admin.ok('scene.create', { name: 'Eins' });
  await admin.ok('project.save', { name: VER });
  await sleep(1100);
  await admin.ok('scene.create', { name: 'Zwei' });
  await admin.ok('project.save', { name: VER });
  await sleep(1100);
  await admin.ok('scene.create', { name: 'Drei (ungespeichert)' });
  const versions = await admin.ok('project.versions.list', { name: VER });
  assert.ok(versions.length >= 1);
  const old = versions[versions.length - 1].version;   // nur „Eins“
  const d = await admin.ok('project.version.diff', { name: VER, version: old });
  assert.strictEqual(d.functions.lost, 2, 'Zwei und Drei fallen weg: ' + JSON.stringify(d.functions));
  assert.deepStrictEqual(d.functions.lostNames.sort(), ['Drei (ungespeichert)', 'Zwei']);
  assert.strictEqual(d.functions.back, 0);
  // Techniker darf nicht
  await admin.ok('auth.pin.set', { role: 'technician', pin: '86420' });
  const tech = client({ Cookie: await login({ pin: '86420' }) });
  await tech.open;
  assert.strictEqual((await tech.call('project.version.restore', { name: VER, version: old, confirm: true })).error?.code, 'forbidden');
  assert.ok((await tech.ok('project.version.diff', { name: VER, version: old })).functions, 'Unterschiede ab Techniker');
  tech.ws.close();
  if (!pinsBefore.technician) await admin.ok('auth.pin.set', { role: 'technician', pin: null });
  // ohne Bestätigung nicht
  assert.strictEqual((await admin.call('project.version.restore', { name: VER, version: old })).error?.code, 'invalid');
  assert.strictEqual((await admin.call('project.version.restore', { name: VER, version: '../../x' })).error?.code, 'invalid');
  const r = await admin.ok('project.version.restore', { name: VER, version: old, confirm: true });
  assert.ok(r.restored && r.savedAs, JSON.stringify(r));
  await sleep(500);
  const names = (await admin.ok('function.list')).map((f) => f.name);
  assert.ok(names.includes('Eins') && !names.includes('Zwei') && !names.includes('Drei (ungespeichert)'), 'alter Stand: ' + names);
  const saved = await admin.ok('project.version.diff', { name: VER, version: r.savedAs });
  assert.deepStrictEqual(saved.functions.backNames.sort(), ['Drei (ungespeichert)', 'Zwei'], 'jetziger Stand als Version aufgehoben');
  const h = await admin.ok('history.list', { project: VER });
  assert.ok(h.entries.some((e) => e.act === 'restored'), 'im Verlauf');
});

// ---------------------------------------------------------------- Aufräumen: vorheriges Projekt wieder laden, eigene Projekte löschen
await admin.ok('project.import', { xml: before.xml });
await sleep(1500);
// api_v2.test.mjs erwartet einen leeren Projektordner (Server und Test laufen auf demselben Rechner)
const dir = (await admin.ok('project.files.list')).dir;
for (const n of [SRC, DST, VER]) for (const f of [`${n}.qxw`, `${n}.lightdeck.json`, `.versions/${n}`]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
assert.ok(!(await admin.ok('project.files.list')).files.some((f) => f.name.startsWith('P4 ')), 'Projekte des Tests gelöscht');
const after = await admin.ok('project.info');
const pinsAfter = (await admin.ok('auth.settings.get')).pins;
assert.deepStrictEqual(pinsAfter, pinsBefore, 'PINs wie vorher');
if (beforeInfo.fixtures !== undefined) assert.strictEqual(after.fixtures, beforeInfo.fixtures);
admin.ws.close();
console.log(failed ? `${failed} Schritt(e) fehlgeschlagen` : 'Alle Schritte bestanden');
process.exit(failed ? 1 : 0);
