// Test der MCP-Schnittstelle (KI-Assistent, /mcp) von LightDeck Console gegen ein laufendes, headless gestartetes Programm.
//   LDC=ws://127.0.0.1:9999 LDC_ADMIN_PASSWORD=… node lightdeck/tests/mcp.test.mjs
// Prüft: aus = 404, Schlüssel (fehlt/falsch = 401, widerrufen), Herkunft (Origin), Protokoll-Version, initialize/
// notifications/tools/list, jedes Lese-Werkzeug mit einem kleinen Projekt (Gruppen, Szenen, Ablauf, Lied, Raum), Schlüssel
// nicht im Projekt-Export, Begrenzung falscher Schlüssel. Läuft vor api_v2.test.mjs (das endet mit einer Login-Sperre).
// Neue Datei für LightDeck Console (Apache-2.0).
import WebSocket from 'ws';
import assert from 'node:assert';
import http from 'node:http';

const BASE = process.env.LDC || 'ws://127.0.0.1:9999';
const HTTP = BASE.replace(/^ws/, 'http');
const MCP = HTTP + '/mcp';
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';

async function login(body) {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
function client(headers = {}) {
  const ws = new WebSocket(BASE + '/api/v2', { headers });
  const pending = new Map();
  let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error('keine Antwort auf ' + method)); }, 20000);
    pending.set(id, (m) => { clearTimeout(t); ok(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, open };
}

let rpcId = 0;
/** JSON-RPC an /mcp; liefert { status, headers, json } */
async function mcp(body, { key, headers = {}, method = 'POST' } = {}) {
  const h = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers };
  if (key) h.Authorization = 'Bearer ' + key;
  const r = await fetch(MCP, { method, headers: h, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) { /* kein JSON */ }
  return { status: r.status, headers: r.headers, json };
}
const req = (method, params = {}) => ({ jsonrpc: '2.0', id: ++rpcId, method, params });

const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['✔', name]); console.log('✔', name); } catch (e) { results.push(['✘', name]); console.log('✘', name, '\n   ', e.message); }
};

// kleines Projekt: 4 RGBW-Lampen (Gruppen Alle RGB, Links, Rechts), 1 Moving Head, Szenen, Ablauf, Sammlung
const qxw = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Workspace>
<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="VirtualConsole">
 <Creator><Name>Q Light Controller Plus</Name><Version>5.4.0</Version><Author>Test</Author></Creator>
 <Engine>
  <InputOutputMap><Universe Name="Universe 1" ID="0"/></InputOutputMap>
  ${[0, 1, 2, 3].map((i) => `<Fixture><Manufacturer>Generic</Manufacturer><Model>Generic RGBW</Model><Mode>RGBW</Mode><ID>${i}</ID><Name>PAR ${i + 1}</Name><Universe>0</Universe><Address>${i * 4}</Address><Channels>4</Channels></Fixture>`).join('\n  ')}
  <Fixture><Manufacturer>Clay Paky</Manufacturer><Model>Pin Scan</Model><Mode>Standard</Mode><ID>4</ID><Name>Spot Mitte</Name><Universe>0</Universe><Address>16</Address><Channels>3</Channels></Fixture>
  <FixtureGroup ID="0"><Name>Alle RGB</Name><Size X="4" Y="1"/>${[0, 1, 2, 3].map((i) => `<Head X="${i}" Y="0" Fixture="${i}">0</Head>`).join('')}</FixtureGroup>
  <FixtureGroup ID="1"><Name>Links</Name><Size X="2" Y="1"/><Head X="0" Y="0" Fixture="0">0</Head><Head X="1" Y="0" Fixture="1">0</Head></FixtureGroup>
  <FixtureGroup ID="2"><Name>Rechts</Name><Size X="2" Y="1"/><Head X="0" Y="0" Fixture="2">0</Head><Head X="1" Y="0" Fixture="3">0</Head></FixtureGroup>
  <Function ID="10" Type="Scene" Name="Blau warm" Path="Szenen/Gottesdienst"><Speed FadeIn="1000" FadeOut="0" Duration="0"/>${[0, 1, 2, 3].map((i) => `<FixtureVal ID="${i}">0,0,1,64,2,255,3,0</FixtureVal>`).join('')}</Function>
  <Function ID="11" Type="Scene" Name="Links rot rechts blau"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,255,1,0,2,0,3,0</FixtureVal><FixtureVal ID="1">0,255,1,0,2,0,3,0</FixtureVal><FixtureVal ID="2">0,0,1,0,2,255,3,0</FixtureVal><FixtureVal ID="3">0,0,1,0,2,255,3,0</FixtureVal></Function>
  <Function ID="12" Type="Scene" Name="Spot Kanzel"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="4">0,255,1,128,2,0</FixtureVal></Function>
  <Function ID="20" Type="Chaser" Name="Ablauf Gottesdienst"><Speed FadeIn="0" FadeOut="0" Duration="0"/><Direction>Forward</Direction><RunOrder>SingleShot</RunOrder>
   <SpeedModes FadeIn="PerStep" FadeOut="PerStep" Duration="PerStep"/>
   <Step Number="0" FadeIn="2000" Hold="4294967294" FadeOut="0" Note="Begrüßung">10</Step>
   <Step Number="1" FadeIn="500" Hold="3000" FadeOut="0" Note="Predigt">12</Step></Function>
  <Function ID="21" Type="Chaser" Name="Lied: Großer Gott"><Speed FadeIn="0" FadeOut="0" Duration="0"/><Direction>Forward</Direction><RunOrder>SingleShot</RunOrder>
   <SpeedModes FadeIn="PerStep" FadeOut="PerStep" Duration="PerStep"/>
   <Step Number="0" FadeIn="2000" Hold="4294967294" FadeOut="2000" Note="Strophe">11</Step></Function>
  <Function ID="30" Type="Collection" Name="Blau mit Spot"><Step Number="0">10</Step><Step Number="1">12</Step></Function>
 </Engine>
 <VirtualConsole><Frame Caption=""/></VirtualConsole>
</Workspace>
`;

const admin = await login({ user: 'admin', password: ADMIN_PW });
assert.strictEqual(admin.status, 200, 'Admin-Anmeldung');
const ws = client({ Cookie: admin.cookie });
await ws.open;
const api = async (method, params) => { const m = await ws.call(method, params); if (m.error) throw new Error(`${method}: ${m.error.message}`); return m.result; };
let key = '';

await step('MCP: Standard aus – /mcp antwortet 404, Einstellungen nur für Admins', async () => {
  const s = await api('mcp.settings.get');
  assert.strictEqual(s.enabled, false);
  assert.strictEqual(s.hasKey, false);
  const off = await mcp(req('ping'));
  assert.strictEqual(off.status, 404);
  assert.strictEqual(off.json, null, 'aus: 404 ohne Inhalt (verrät nichts)');
  const guest = client(); await guest.open;
  const g = await guest.call('mcp.settings.get');
  assert.strictEqual(g.error?.code, 'forbidden', JSON.stringify(g));
  const g2 = await guest.call('mcp.key.create');
  assert.strictEqual(g2.error?.code, 'forbidden');
  guest.ws.close();
});

await step('MCP: an ohne Schlüssel → 401; Schlüssel erzeugen (nur einmal sichtbar); falscher Schlüssel → 401', async () => {
  await api('mcp.settings.set', { enabled: true });
  let r = await mcp(req('ping'));
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.json.error.code, -32001);
  assert.match(r.headers.get('www-authenticate') || '', /^Bearer/);
  const created = await api('mcp.key.create');
  key = created.key;
  assert.match(key, /^ldc_[A-Za-z0-9_-]{40,}$/);
  assert.strictEqual(created.hasKey, true);
  assert.strictEqual(created.keyHint, key.slice(-4));
  const again = await api('mcp.settings.get');
  assert.ok(!('key' in again) && !JSON.stringify(again).includes(key), 'Schlüssel nur in der Antwort von mcp.key.create');
  r = await mcp(req('ping'), { key: key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A') });
  assert.strictEqual(r.status, 401);
  r = await mcp(req('ping'), { headers: { Authorization: 'Basic ' + Buffer.from('admin:' + ADMIN_PW).toString('base64') } });
  assert.strictEqual(r.status, 401, 'Admin-Passwort ist kein MCP-Schlüssel');
  r = await mcp(req('ping'), { key });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json, { jsonrpc: '2.0', id: rpcId, result: {} });
});

let session = '';
await step('MCP: initialize (Version aushandeln, Sitzung, instructions), notifications → 202, GET → 405', async () => {
  let r = await mcp(req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test-client\nGefälschte Zeile', version: '1.0' } }), { key });
  assert.strictEqual(r.status, 200);
  const res = r.json.result;
  assert.strictEqual(res.protocolVersion, '2025-06-18');
  assert.strictEqual(res.serverInfo.name, 'lightdeck-console');
  assert.ok(res.capabilities.tools && res.capabilities.resources && res.capabilities.prompts);
  assert.match(res.instructions, /Groups before single fixtures/);
  session = r.headers.get('mcp-session-id');
  assert.strictEqual((await api('mcp.settings.get')).lastClient, 'test-client Gefälschte Zeile 1.0', 'Steuerzeichen im Programmnamen entfernt');
  assert.match(session || '', /^[0-9a-f]{8,}$/);
  r = await mcp(req('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'alt' } }), { key });
  assert.strictEqual(r.json.result.protocolVersion, '2025-03-26');
  r = await mcp(req('initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: { name: 'x' } }), { key });
  assert.match(r.json.result.protocolVersion, /^20\d\d-\d\d-\d\d$/);
  assert.notStrictEqual(r.json.result.protocolVersion, '1999-01-01');
  r = await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, { key, headers: { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': '2025-06-18' } });
  assert.strictEqual(r.status, 202);
  r = await mcp(null, { key, method: 'GET' });
  assert.strictEqual(r.status, 405);
  r = await mcp(req('ping'), { key, headers: { 'MCP-Protocol-Version': '1900-01-01' } });
  assert.strictEqual(r.status, 400);
  r = await mcp('{kaputt', { key });
  assert.strictEqual(r.json.error.code, -32700);
  r = await mcp([req('ping')], { key });
  assert.strictEqual(r.json.error.code, -32600);
  r = await mcp(req('gibts/nicht'), { key });
  assert.strictEqual(r.json.error.code, -32601);
});

await step('MCP: Origin – fremde Seite 403, gleiche lokale Herkunft erlaubt, DNS-Rebinding-Name 403', async () => {
  let r = await mcp(req('ping'), { key, headers: { Origin: 'http://evil.example.com' } });
  assert.strictEqual(r.status, 403);
  r = await mcp(req('ping'), { key, headers: { Origin: HTTP } });
  assert.strictEqual(r.status, 200);
  // Rebinding: Origin und Host gleich, aber ein Name aus dem Internet
  const u = new URL(MCP);
  const status = await new Promise((ok, fail) => {
    const q = http.request({ host: u.hostname, port: u.port, path: '/mcp', method: 'POST', headers: { Host: 'rebind.example.com:' + u.port,
      Origin: 'http://rebind.example.com:' + u.port, 'Content-Type': 'application/json', Authorization: 'Bearer ' + key } }, (res) => { res.resume(); ok(res.statusCode); });
    q.on('error', fail); q.end(JSON.stringify(req('ping')));
  });
  assert.strictEqual(status, 403);
});

const H = () => ({ key, headers: { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': '2025-06-18' } });
let tools = [];
await step('MCP: tools/list – alle Werkzeuge mit Beschreibung, Schema und readOnlyHint', async () => {
  const r = await mcp(req('tools/list'), H());
  tools = r.json.result.tools;
  const names = tools.map((t) => t.name);
  for (const n of ['get_overview', 'list_fixtures', 'get_fixture', 'list_groups', 'list_palettes', 'list_functions', 'get_scene', 'get_cuelist',
    'get_effect', 'list_songs', 'get_song', 'list_service_plans', 'list_layouts', 'get_live_output', 'find']) assert.ok(names.includes(n), 'fehlt: ' + n);
  for (const t of tools) {
    assert.match(t.name, /^[a-z0-9_]+$/);
    assert.ok(t.description.length > 40, 'Beschreibung zu kurz: ' + t.name);
    assert.strictEqual(t.inputSchema.type, 'object', t.name);
    for (const [p, s] of Object.entries(t.inputSchema.properties || {})) assert.ok(s.description, `${t.name}.${p} ohne Beschreibung`);
    assert.strictEqual(t.annotations.readOnlyHint, true, t.name);
    assert.ok(t.title, t.name);
  }
});

const loadProject = async (xml) => {
  const b = '----ldc' + Date.now();
  const body = `--${b}\r\nContent-Disposition: form-data; name="qlcprj"; filename="mcp.qxw"\r\nContent-Type: application/octet-stream\r\n\r\n${xml}\r\n--${b}--\r\n`;
  const r = await fetch(HTTP + '/loadProject', { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${b}`, Cookie: admin.cookie }, body });
  assert.ok(r.ok, 'loadProject ' + r.status);
  for (let i = 0; i < 50; i++) { const f = await api('fixture.list'); if (f.length === 5) return; await new Promise((ok) => setTimeout(ok, 200)); }
  throw new Error('Projekt nicht geladen');
};
const call = async (name, args = {}) => {
  const r = await mcp(req('tools/call', { name, arguments: args }), H());
  assert.strictEqual(r.status, 200);
  const res = r.json.result;
  assert.ok(res, JSON.stringify(r.json));
  assert.strictEqual(res.content[0].type, 'text');
  if (!res.isError) assert.deepStrictEqual(JSON.parse(res.content[0].text), res.structuredContent, 'Text und structuredContent gleich');
  return res;
};
const data = async (name, args) => { const r = await call(name, args); assert.ok(!r.isError, name + ': ' + r.content[0].text); return r.structuredContent; };

await step('MCP: Testprojekt laden (Lampen, Gruppen, Szenen, Ablauf, Lied, Raum, Planer, Layout)', async () => {
  await loadProject(qxw);
  await api('project.extra.set', { key: 'songs', value: [{ id: 's1', title: 'Großer Gott', folder: 'Lobpreis', base: 10, chaser: 21,
    parts: [{ id: 'p1', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: { energy: -2, colors: [{ group: 1, hex: '#ff0000' }] }, fadeMs: 2000, effects: [], scene: 11, coll: null }],
    order: ['p1', 'p1'] }] });
  await api('project.extra.set', { key: 'simulator', value: { venue: { preset: 'church', width: 14, depth: 20, height: 8 },
    fixtures: { 0: { x: -5, y: 6, z: 3 }, 4: { x: 0, y: 7, z: 15, mount: 'truss' } } } });
  await api('project.extra.set', { key: 'servicePlans', value: [{ id: 'pl1', name: 'Sonntag', chaser: 20, date: '2026-12-20', fade: 2, text: '',
    rows: [{ title: 'Begrüßung', type: 'item', mood: 10 }, { title: 'Großer Gott', type: 'song', mood: 21, song: 'Großer Gott' }] }] });
  await api('project.extra.set', { key: 'layouts', value: [{ id: 'ly1', name: 'Gottesdienst', half: true, pages: [{ id: 'pg1', name: 'Start',
    items: [{ id: 'it1', type: 'fn', fn: 'fn10', label: 'Blau', color: '', size: 's', action: 'default' }, { id: 'it2', type: 'label', text: 'Predigt' },
      { id: 'it3', type: 'fader', kind: 'level', groups: ['gr0'], label: 'Alle' }] }] }] });
});

await step('MCP-Werkzeug get_overview: Zählungen, Gruppen mit Untergruppen, Raum, Leitfaden', async () => {
  const o = await data('get_overview');
  assert.strictEqual(o.counts.fixtures, 5);
  assert.strictEqual(o.counts.groups, 3);
  assert.strictEqual(o.counts.songs, 1);
  assert.strictEqual(o.counts.functions.Scene, 2, 'Lied-Teil (Szene 11) zählt nicht als normale Szene');
  assert.strictEqual(o.counts.functions.songParts, 1);
  const all = o.groups.find((g) => g.name === 'Alle RGB');
  assert.deepStrictEqual(all.contains.sort(), ['Links', 'Rechts']);
  assert.strictEqual(o.room.configured, true);
  assert.strictEqual(o.room.fixturesPlaced, 2);
  assert.ok(o.folders['Szenen/Gottesdienst'] >= 1, JSON.stringify(o.folders));
  assert.match(o.guide, /Songs \(Lieder\) = one calm base scene/);
  assert.ok(o.fixtures.some((f) => f.models.some((m) => /4 x Generic Generic RGBW/.test(m))), JSON.stringify(o.fixtures));
});

await step('MCP-Werkzeug list_fixtures/get_fixture: Fähigkeiten, Pan/Tilt in Grad, Platz im Raum', async () => {
  const l = await data('list_fixtures');
  assert.strictEqual(l.count, 5);
  const par = l.fixtures.find((f) => f.name === 'PAR 1');
  assert.deepStrictEqual(par.can.colors, ['red', 'green', 'blue', 'white']);
  assert.strictEqual(par.address, 1);
  assert.match(par.room.words, /^left, front/);
  const spot = l.fixtures.find((f) => f.name === 'Spot Mitte');
  assert.strictEqual(spot.can.panDegrees, 360);
  assert.strictEqual(spot.can.tiltDegrees, 227);
  assert.match(spot.room.words, /^centre, back/);
  const rechts = await data('list_fixtures', { group: 'Rechts' });
  assert.deepStrictEqual(rechts.fixtures.map((f) => f.name), ['PAR 3', 'PAR 4']);
  const f = await data('get_fixture', { name: 'Spot Mitte' });
  assert.deepStrictEqual(f.channels.map((c) => c.role), ['dimmer', 'pan', 'tilt']);
  assert.ok(f.channels[0].ranges?.length >= 2, 'Bereiche des Dimmer/Strobe-Kanals');
  const g = await data('get_fixture', { id: 0 });
  assert.deepStrictEqual(g.groups.map((x) => x.name).sort(), ['Alle RGB', 'Links']);
});

await step('MCP-Werkzeug list_groups/list_palettes/list_functions: Untergruppen, Lieder und Lied-Teile wie in der Oberfläche', async () => {
  const g = await data('list_groups');
  const links = g.groups.find((x) => x.name === 'Links');
  assert.deepStrictEqual(links.partOf.map((x) => x.name), ['Alle RGB']);
  assert.deepStrictEqual(links.allMembersCan.colors, ['blue', 'green', 'red', 'white']);
  const p = await data('list_palettes');
  assert.ok(Array.isArray(p.palettes));
  const fns = await data('list_functions');
  assert.deepStrictEqual(fns.songs.map((s) => [s.id, s.song]), [[21, 'Großer Gott']]);
  assert.deepStrictEqual(fns.cuelists.map((s) => s.name), ['Ablauf Gottesdienst']);
  assert.strictEqual(fns.hiddenSongParts, 1);
  assert.ok(!fns.functions.some((f) => f.id === 11), 'Lied-Teil ohne includeSongParts versteckt');
  assert.strictEqual(fns.functions.find((f) => f.id === 10).songBase, 'Großer Gott');
  const withParts = await data('list_functions', { includeSongParts: true, type: 'Scene' });
  assert.strictEqual(withParts.functions.find((f) => f.id === 11).songPart, 'Großer Gott');
  const folder = await data('list_functions', { folder: 'gottesdienst' });
  assert.deepStrictEqual(folder.functions.map((f) => f.name), ['Blau warm']);
});

await step('MCP-Werkzeug get_scene: Werte je Gruppe (Hex + %), Untergruppen, Moving Head in Grad', async () => {
  const s = await data('get_scene', { name: 'Blau warm' });
  assert.strictEqual(s.groups.length, 1, JSON.stringify(s.groups));
  assert.strictEqual(s.groups[0].group, 'Alle RGB');
  assert.deepStrictEqual(s.groups[0].values, { color: '#0040ff', intensity: 100, white: 0 });
  assert.strictEqual(s.fixtures.length, 0, 'alle Lampen durch die Gruppe beschrieben');
  assert.strictEqual(s.fadeIn, 1);
  assert.strictEqual(s.songBase, 'Großer Gott');
  const full = await data('get_scene', { id: 10, detail: 'full' });
  assert.strictEqual(full.fixtures.length, 4);
  const lr = await data('get_scene', { id: 11 });
  const byName = Object.fromEntries(lr.groups.map((g) => [g.group, g.values]));
  assert.strictEqual(byName.Links.color, '#ff0000');
  assert.strictEqual(byName.Rechts.color, '#0000ff');
  assert.deepStrictEqual(byName['Alle RGB'], { intensity: 100, white: 0 });
  assert.strictEqual(lr.songPart, 'Großer Gott');
  const spot = await data('get_scene', { name: 'spot kanz' });
  assert.deepStrictEqual(spot.fixtures[0].values.pan, { dmx: 128, deg: 180 });
  assert.strictEqual(spot.fixtures[0].values.intensity, 100);
  const bad = await call('get_scene', { id: 20 });
  assert.strictEqual(bad.isError, true);
  assert.match(bad.content[0].text, /No Scene with id 20/);
});

await step('MCP-Werkzeug get_cuelist/get_effect: Schritte mit Notizen und Zeiten, Lied-Ablauf, Sammlung', async () => {
  const c = await data('get_cuelist', { id: 20 });
  assert.strictEqual(c.steps.length, 2);
  assert.deepStrictEqual(c.steps[0], { step: 1, fadeIn: 2, hold: null, fadeOut: 0, note: 'Begrüßung', function: { id: 10, name: 'Blau warm', type: 'Scene' } });
  assert.strictEqual(c.steps[1].hold, 3);
  assert.strictEqual(c.servicePlan, 'Sonntag');
  const song = await data('get_cuelist', { name: 'Lied: Großer Gott' });
  assert.strictEqual(song.song, 'Großer Gott');
  const e = await data('get_effect', { id: 30 });
  assert.deepStrictEqual(e.functions.map((f) => f.name), ['Blau warm', 'Spot Kanzel']);
  // Show: Spuren, Einträge in Sekunden, Marker und Raster
  const sh = await api('show.create', { name: 'MCP-Show' });
  await api('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: 10, start: 1500, duration: 2000, fadeIn: 500 }] }] });
  await api('project.extra.set', { key: 'showMarkers', value: { [sh.id]: [{ id: 'm1', name: 'Refrain', t: 3000, color: '#ffb020' }] } });
  await api('project.extra.set', { key: 'showGrid', value: { [sh.id]: { bpm: 96, num: 3, den: 4, offset: 250 } } });
  const se = await data('get_effect', { id: sh.id });
  assert.deepStrictEqual(se.tracks[0].items[0], { function: 'Blau warm', type: 'Scene', startSeconds: 1.5, durationSeconds: 2, fadeInSeconds: 0.5 });
  assert.deepStrictEqual(se.markers, [{ name: 'Refrain', seconds: 3 }]);
  assert.deepStrictEqual(se.grid, { bpm: 96, timeSignature: '3/4', firstBeatSeconds: 0.25 });
  assert.deepStrictEqual(se.playback, { running: false, paused: false, elapsedSeconds: 0 }, 'Abspielzustand (gestoppt)');
  await api('show.play', { id: sh.id, from: 2000 }); await new Promise((r) => setTimeout(r, 200));
  const sp = (await data('get_effect', { id: sh.id })).playback;
  assert.ok(sp.running && sp.elapsedSeconds >= 2 && sp.now[0].function === 'Blau warm' && sp.now[0].track === 'Licht' && sp.next.kind === 'marker' && sp.next.name === 'Refrain',
    'Abspielzustand (läuft): ' + JSON.stringify(sp));
  await api('show.stop', { id: sh.id });
  await api('project.extra.set', { key: 'showMarkers', value: null }); await api('project.extra.set', { key: 'showGrid', value: null });
  await api('function.delete', { id: sh.id });
});

await step('MCP-Werkzeug list_songs/get_song/list_service_plans/list_layouts', async () => {
  const l = await data('list_songs');
  assert.deepStrictEqual(l.songs[0].order, ['Strophe', 'Strophe']);
  assert.strictEqual(l.songs[0].base.name, 'Blau warm');
  const s = await data('get_song', { title: 'großer' });
  assert.strictEqual(s.parts[0].changes.energyAll, '-20 %');
  assert.deepStrictEqual(s.parts[0].changes.colors, [{ target: 'Links', color: '#ff0000' }]);
  assert.strictEqual(s.parts[0].fadeSeconds, 2);
  const p = await data('list_service_plans');
  assert.deepStrictEqual(p.plans[0].items.map((i) => i.light?.name), ['Blau warm', 'Lied: Großer Gott']);
  const ly = await data('list_layouts');
  const items = ly.layouts[0].pages[0].items;
  assert.deepStrictEqual(items[0], { type: 'button', label: 'Blau', function: { id: 10, name: 'Blau warm', type: 'Scene' } });
  assert.deepStrictEqual(items[2].groups, ['Alle RGB']);
});

await step('MCP-Werkzeug get_live_output: laufende Szene, Farben je Gruppe aus der Ausgabe', async () => {
  await api('function.start', { id: 11 });
  let o;
  for (let i = 0; i < 30; i++) {
    o = await data('get_live_output');
    if (o.groups.some((g) => g.group === 'Links' && g.values.color === '#ff0000')) break;
    await new Promise((ok) => setTimeout(ok, 150));
  }
  assert.ok(o.running.some((f) => f.id === 11), JSON.stringify(o.running));
  assert.strictEqual(o.groups.find((g) => g.group === 'Links')?.values.color, '#ff0000', JSON.stringify(o.groups));
  assert.strictEqual(o.fixturesOn, 4);
  await api('function.stop', { id: 11 });
});

await step('MCP-Werkzeug find + Fehler (unbekanntes Werkzeug, fehlende Angabe)', async () => {
  const f = await data('find', { query: 'links' });
  assert.ok(f.results.some((x) => x.kind === 'group' && x.name === 'Links'));
  assert.ok(f.results.some((x) => x.kind === 'function' && x.name === 'Links rot rechts blau'));
  const songs = await data('find', { query: 'strophe', kinds: ['song'] });
  assert.deepStrictEqual(songs.results.map((x) => [x.kind, x.name, x.parts]), [['song', 'Großer Gott', ['Strophe']]]);
  const missing = await call('find', {});
  assert.strictEqual(missing.isError, true);
  const r = await mcp(req('tools/call', { name: 'delete_everything', arguments: {} }), H());
  assert.strictEqual(r.json.error.code, -32602);
});

await step('MCP: resources und prompts (Leitfaden, Übersicht, „Lied einrichten“)', async () => {
  let r = await mcp(req('resources/list'), H());
  assert.deepStrictEqual(r.json.result.resources.map((x) => x.uri), ['lightdeck://guide', 'lightdeck://overview']);
  r = await mcp(req('resources/read', { uri: 'lightdeck://overview' }), H());
  assert.strictEqual(JSON.parse(r.json.result.contents[0].text).counts.fixtures, 5);
  r = await mcp(req('prompts/list'), H());
  assert.ok(r.json.result.prompts.some((p) => p.name === 'plan_song'));
  r = await mcp(req('prompts/get', { name: 'plan_song', arguments: { title: 'Stille Nacht', mood: 'ruhig' } }), H());
  assert.match(r.json.result.messages[0].content.text, /Stille Nacht/);
  r = await mcp(req('prompts/get', { name: 'plan_song', arguments: {} }), H());
  assert.strictEqual(r.json.error.code, -32602);
});

await step('MCP: Aufrufe im Protokoll (ohne Schlüssel), Schlüssel nicht im Projekt-Export', async () => {
  const log = await api('system.log', { limit: 100 });
  const text = JSON.stringify(log);
  assert.ok(log.entries.some((e) => e.action === 'mcp.get_scene'), 'Werkzeug-Aufruf protokolliert');
  assert.ok(!text.includes(key), 'Schlüssel nicht im Protokoll');
  const ex = await api('project.export', {});
  assert.ok(!ex.xml.includes(key) && !/mcp/i.test(ex.xml.match(/<LightDeck[\s\S]*<\/LightDeck>/)?.[0] || ''), 'kein MCP im Projekt');
  const extra = await api('project.extra.get', {});
  assert.ok(!JSON.stringify(extra).includes(key));
});

await step('MCP: Rolle speichern, Schlüssel widerrufen → 401, aus → 404', async () => {
  let s = await api('mcp.settings.set', { role: 'prepare' });
  assert.strictEqual(s.role, 'prepare');
  const bad = await ws.call('mcp.settings.set', { role: 'gott' });
  assert.strictEqual(bad.error?.code, 'invalid');
  s = await api('mcp.settings.set', { role: 'read' });
  s = await api('mcp.key.revoke');
  assert.strictEqual(s.hasKey, false);
  assert.strictEqual((await mcp(req('ping'), { key })).status, 401);
  await api('mcp.settings.set', { enabled: false });
  assert.strictEqual((await mcp(req('ping'), { key })).status, 404);
});

await step('MCP: zu viele falsche Schlüssel → 429, der richtige Schlüssel geht weiter, danach aus', async () => {
  await api('mcp.settings.set', { enabled: true });
  const k = (await api('mcp.key.create')).key;
  let last = null;
  for (let i = 0; i < 12; i++) last = await mcp(req('ping'), { key: 'falsch' + i });
  assert.strictEqual(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) > 0);
  const r = await mcp(req('ping'), { key: k });
  assert.strictEqual(r.status, 200, 'wer den Schlüssel hat, wird nicht mit ausgesperrt');
  const odd = await mcp({ jsonrpc: '2.0', id: { x: 1 }, method: 'ping' }, { key: k });
  assert.strictEqual(odd.json.id, null, 'ungültige id wird nicht zurückgegeben');
  await api('mcp.key.revoke');
  await api('mcp.settings.set', { enabled: false });
});

ws.ws.close();
const failed = results.filter((r) => r[0] === '✘');
console.log(`\n${results.length - failed.length}/${results.length} MCP-Schritte bestanden`);
process.exit(failed.length ? 1 : 0);
