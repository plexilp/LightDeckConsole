// Test der MCP-Schnittstelle Stufe M2 (KI legt an) gegen ein laufendes, headless gestartetes Programm.
//   LDC=ws://127.0.0.1:9999 LDC_ADMIN_PASSWORD=… node lightdeck/tests/mcp_write.test.mjs   (läuft in test-api.sh nach mcp.test.mjs)
// Prüft: Schreib-Werkzeuge nur mit Rolle „vorbereiten“, create_scene (Werte wie der Szenen-Editor – Erwartung aus dem gemeinsamen
// Kern web/js/core), Warnungen für fehlende Kanäle, create_song (gleich wie Einrichten › Lieder: derselbe Kern, im Test über die
// API v2 wie der Browser getrieben), update_song, create_effect, create_cuelist, plan_service, Duplikate, Löschen nur Eigenes,
// Sicherung einmal je Sitzung, Protokoll, Rückgängig je Eintrag, Markierung „von KI“, ganze Sitzung zurücknehmen.
// Neue Datei für LightDeck Console (Apache-2.0).
import WebSocket from 'ws';
import assert from 'node:assert';
import { applySceneSpec } from '../web/js/core/scenecore.js';
import { buildSong, materializeSteps, plainT, KIND_DEFS } from '../web/js/core/songcore.js';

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
  const events = [];
  let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.event) events.push(msg); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error('keine Antwort auf ' + method)); }, 30000);
    pending.set(id, (m) => { clearTimeout(t); ok(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, open, events };
}
let rpcId = 0;
async function mcp(body, { key, headers = {} } = {}) {
  const h = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers };
  if (key) h.Authorization = 'Bearer ' + key;
  const r = await fetch(MCP, { method: 'POST', headers: h, body: JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, headers: r.headers, json: text ? JSON.parse(text) : null };
}
const req = (method, params = {}) => ({ jsonrpc: '2.0', id: ++rpcId, method, params });
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['✔', name]); console.log('✔', name); } catch (e) { results.push(['✘', name]); console.log('✘', name, '\n   ', e.stack?.split('\n').slice(0, 3).join('\n    ')); }
};
const pct = (p) => Math.round(p * 2.55);   // % → 0–255 wie der Server (lround)
/** JSON mit sortierten Schlüsseln (das Projekt speichert Objekte sortiert) */
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]])) : x));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Projekt: 4 RGBW-Lampen (Gruppen Alle RGB, Links, Rechts), 1 Moving Head, Szene „Blau warm“ (von Hand)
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
  <Function ID="10" Type="Scene" Name="Blau warm" Path="Szenen/Gottesdienst"><Speed FadeIn="1000" FadeOut="0" Duration="0"/>${[0, 1, 2, 3].map((i) => `<FixtureVal ID="${i}">0,0,1,64,2,200,3,0</FixtureVal>`).join('')}</Function>
 </Engine>
 <VirtualConsole><Frame Caption=""/></VirtualConsole>
</Workspace>
`;

// Lampen wie in der Oberfläche (sim/qxf.js): Generic RGBW = Rot, Grün, Blau, Weiß
const RGBW = { channels: ['red', 'green', 'blue', 'white'].map((role) => ({ role, head: 0 })), colorWheel: null };
const fixturesFor = (list) => list.map((f) => ({ id: f.id, name: f.name, channels: f.channels }));
const simFx = (qid) => (qid <= 3 ? RGBW : { channels: [{ role: 'other' }, { role: 'pan' }, { role: 'tilt' }], colorWheel: null });

const admin = await login({ user: 'admin', password: ADMIN_PW });
assert.strictEqual(admin.status, 200, 'Admin-Anmeldung');
const ws = client({ Cookie: admin.cookie });
await ws.open;
const api = async (method, params) => { const m = await ws.call(method, params); if (m.error) throw new Error(`${method}: ${m.error.message}`); return m.result; };
await api('subscribe', { topics: ['project', 'functions'] });

let key = '', session = '';
const H = () => ({ key, headers: { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': '2025-06-18' } });
const initialize = async (name = 'm2-test') => {
  const r = await mcp(req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1' } }), { key });
  return r.headers.get('mcp-session-id');
};
const call = async (name, args = {}, h = H()) => {
  const r = await mcp(req('tools/call', { name, arguments: args }), h);
  assert.ok(r.status === 200 || r.json?.error, 'HTTP ' + r.status);
  if (r.json.error) return { isError: true, rpcError: r.json.error, text: r.json.error.message };
  const res = r.json.result;
  return { isError: res.isError, text: res.content[0].text, data: res.structuredContent };
};
const data = async (name, args) => { const r = await call(name, args); assert.ok(!r.isError, name + ': ' + r.text); return r.data; };
const fails = async (name, args, rx) => { const r = await call(name, args); assert.ok(r.isError, name + ' hätte abgelehnt werden müssen: ' + r.text); if (rx) assert.match(r.text, rx); return r.text; };
const fnByName = async (name) => (await api('function.list')).find((f) => f.name === name);
const valuesOf = async (id) => (await api('scene.get', { id })).values.filter((v) => v.value !== null).map((v) => `${v.fixture}:${v.channel}=${v.value}`).sort();
const kiBackups = async () => (await api('system.backups.list')).backups.filter((b) => b.kind === 'ki');

await step('M2: Vorbereitung – MCP an, Schlüssel, Projekt laden', async () => {
  await api('mcp.settings.set', { enabled: true, role: 'read' });
  key = (await api('mcp.key.create')).key;
  const b = '----ldc' + Date.now();
  const body = `--${b}\r\nContent-Disposition: form-data; name="qlcprj"; filename="m2.qxw"\r\nContent-Type: application/octet-stream\r\n\r\n${qxw}\r\n--${b}--\r\n`;
  const r = await fetch(HTTP + '/loadProject', { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${b}`, Cookie: admin.cookie }, body });
  assert.ok(r.ok);
  for (let i = 0; i < 50 && (await api('fixture.list')).length !== 5; i++) await sleep(200);
  assert.strictEqual((await api('fixture.list')).length, 5);
  session = await initialize();
});

await step('M2: Rolle „nur lesen“ – keine Schreib-Werkzeuge in tools/list, Aufruf abgelehnt', async () => {
  const r = await mcp(req('tools/list'), H());
  const names = r.json.result.tools.map((t) => t.name);
  for (const n of ['create_scene', 'update_scene', 'create_song', 'update_song', 'create_effect', 'create_cuelist', 'plan_service', 'create_group',
    'create_palette', 'rename_function', 'move_to_folder', 'delete_function']) assert.ok(!names.includes(n), 'sichtbar trotz nur lesen: ' + n);
  const c = await call('create_scene', { name: 'X', groups: [{ group: 'Alle RGB', color: '#ffffff' }] });
  assert.ok(c.isError && c.rpcError?.code === -32602, JSON.stringify(c));
  assert.strictEqual((await api('function.list')).length, 1, 'nichts angelegt');
  const g = client(); await g.open;
  for (const m of ['mcp.changes.undo', 'mcp.session.revert', 'mcp.marks.accept']) assert.strictEqual((await g.call(m, {})).error?.code, 'forbidden', m);
  g.ws.close();
});

await step('M2: Rolle „vorbereiten“ – Schreib-Werkzeuge mit Hinweisen (readOnly/destructive/idempotent), Leitfaden', async () => {
  await api('mcp.settings.set', { role: 'prepare' });
  const init = await mcp(req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'm2-test', version: '1' } }), { key });
  session = init.headers.get('mcp-session-id');
  assert.match(init.json.result.instructions, /Role "prepare"/);
  const tools = (await mcp(req('tools/list'), H())).json.result.tools;
  const t = Object.fromEntries(tools.map((x) => [x.name, x]));
  for (const n of ['create_scene', 'update_scene', 'create_song', 'update_song', 'create_effect', 'create_cuelist', 'plan_service', 'create_group',
    'create_palette', 'rename_function', 'move_to_folder', 'delete_function']) {
    assert.ok(t[n], 'fehlt: ' + n);
    assert.strictEqual(t[n].annotations.readOnlyHint, false, n);
    assert.ok(t[n].description.length > 80, n);
    for (const [p, s] of Object.entries(t[n].inputSchema.properties || {})) assert.ok(s.description || s.type === 'object', `${n}.${p} ohne Beschreibung`);
  }
  assert.strictEqual(t.delete_function.annotations.destructiveHint, true);
  assert.strictEqual(t.create_scene.annotations.destructiveHint, false);
  assert.strictEqual(t.rename_function.annotations.idempotentHint, true);
  assert.strictEqual(t.get_scene.annotations.readOnlyHint, true);
  assert.match(t.create_scene.description, /find/);
  assert.ok(!tools.some((x) => /^(fixture_|add_fixture|remove_fixture|readdress|project_open|open_project|network|system_|update_software|access)/.test(x.name)), 'keine Admin-Werkzeuge');
});

let warmId = null, beforeWarm = null;
await step('M2: create_scene – Werte je Gruppe wie der Szenen-Editor (gemeinsamer Kern), Ausnahme, UV-Warnung, Ordner, Gruppen, Sicherung', async () => {
  assert.strictEqual((await kiBackups()).length, 0);
  const d = await data('create_scene', { name: 'KI Warm', folder: 'Szenen/KI-Test', fadeIn: 1.5,
    groups: [{ group: 'Alle RGB', color: '#ff8000', intensity: 80 }], fixtures: [{ fixture: 'PAR 1', color: '#0000ff', intensity: 50, uv: 30 }] });
  warmId = d.created.id;
  assert.ok(d.warnings.some((w) => /UV/.test(w) && /PAR 1/.test(w)), JSON.stringify(d.warnings));
  assert.match(d.seeIt, /Einrichten > Szenen/);
  // erwartete Werte: gleicher Kern wie die Oberfläche
  const fx = fixturesFor(await api('fixture.list'));
  const exp = applySceneSpec([], [{ label: 'G', fixtures: [0, 1, 2, 3], hex: '#ff8000', level: pct(80) }, { label: 'F', fixtures: [0], hex: '#0000ff', level: pct(50), ex: { uv: pct(30) } }],
    { fixtures: fx, simFx });
  const got = await valuesOf(warmId), want = exp.values.filter((v) => v.value !== null).map((v) => `${v.fixture}:${v.channel}=${v.value}`).sort();
  assert.deepStrictEqual(got, want, JSON.stringify({ got, want }));
  assert.deepStrictEqual(await valuesOf(warmId), ['0:0=0', '0:1=0', '0:2=127', '0:3=0', '1:0=204', '1:1=102', '1:2=0', '1:3=0', '2:0=204', '2:1=102', '2:2=0', '2:3=0', '3:0=204', '3:1=102', '3:2=0', '3:3=0']);
  const sc = await api('scene.get', { id: warmId });
  assert.deepStrictEqual(sc.groups, [0], 'Gruppen-Karte im Editor');
  const f = (await api('function.list')).find((x) => x.id === warmId);
  assert.strictEqual(f.path, 'Szenen/KI-Test');
  assert.strictEqual(sc.fadeIn, 1500);
  assert.strictEqual((await kiBackups()).length, 1, 'Sicherung vor der ersten Änderung');
  const marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(marks.functions[String(warmId)], 'Markierung „von KI“');
  assert.ok(ws.events.some((e) => e.event === 'mcp.change' && /KI Warm/.test(e.data.summary)), 'Ereignis an alle Geräte');
});

await step('M2: Warmweiß auf RGBW nutzt den Weiß-Kanal (Weiß und Amber automatisch), get_scene zeigt Warmweiß; Option aus = nur RGB', async () => {
  const d = await data('create_scene', { name: 'KI Warmweiß', groups: [{ group: 'Alle RGB', color: '#ffd9a8', intensity: 100 }] });
  const v = await valuesOf(d.created.id);
  assert.ok(v.includes('0:3=255') && v.includes('0:2=0'), 'Weiß voll, kein Blau: ' + v.join(' '));
  const g = (await data('get_scene', { id: d.created.id })).groups[0].values;
  const [r, gg, b] = [1, 3, 5].map((o) => parseInt(g.color.slice(o, o + 2), 16));
  assert.ok(r === 255 && Math.abs(gg - 0xd9) <= 3 && Math.abs(b - 0xa8) <= 3, 'Farbe Warmweiß, nicht orange: ' + g.color);
  await api('project.extra.set', { key: 'colorMix', value: { auto: false } });
  try {
    const o = await data('create_scene', { name: 'KI Warmweiß alt', groups: [{ group: 'Alle RGB', color: '#ffd9a8', intensity: 100 }] });
    const vo = await valuesOf(o.created.id);
    assert.ok(vo.includes('0:3=0') && vo.includes('0:2=168'), 'Option aus: nur RGB ' + vo.join(' '));
  } finally { await api('project.extra.set', { key: 'colorMix', value: null }); }
  for (const id of [d.created.id]) await api('function.delete', { id }).catch(() => {});
  const alt = await fnByName('KI Warmweiß alt'); if (alt) await api('function.delete', { id: alt.id }).catch(() => {});
});

await step('M2: Warnung für Farbe ohne Farbkanäle, Pan/Tilt in Grad, Duplikat abgelehnt, nur eine Sicherung je Sitzung', async () => {
  const d = await data('create_scene', { name: 'KI Spot', fixtures: [{ fixture: 'Spot Mitte', color: '#ff0000', pan: 270, tilt: 135 }] });
  assert.ok(d.warnings.some((w) => /colour/.test(w)), JSON.stringify(d.warnings));
  const v = await valuesOf(d.created.id);
  assert.ok(v.some((x) => /^4:1=([1-9]\d*)$/.test(x)) && v.some((x) => /^4:2=([1-9]\d*)$/.test(x)), 'Pan/Tilt gesetzt: ' + v);
  await fails('create_scene', { name: 'KI Warm', groups: [{ group: 'Links', color: '#ffffff' }] }, /already exists \(id \d+, Scene\)/);
  await fails('create_scene', { name: 'KI Leer' }, /groups/);
  await fails('create_scene', { name: 'KI Gibtsnicht', groups: [{ group: 'Gibtsnicht', color: '#ffffff' }] }, /Alle RGB/);
  await fails('create_scene', { name: 'KI Viele', groups: Array.from({ length: 70 }, () => ({ group: 'Links', color: '#ffffff' })) }, /Too many/);
  assert.strictEqual((await kiBackups()).length, 1);
});

let updEntry = null;
await step('M2: update_scene – Gruppe ändern, Ausnahme entfernen (wie die Gruppe), Protokoll, Rückgängig stellt den Stand her', async () => {
  beforeWarm = await valuesOf(warmId);
  const d = await data('update_scene', { id: warmId, groups: [{ group: 'Rechts', intensity: 40 }], removeExceptions: [{ fixture: 'PAR 1' }] });
  const now = await valuesOf(warmId);
  assert.ok(now.includes('2:0=102') && now.includes('3:0=102'), 'Rechts 40 %: ' + now);
  assert.ok(now.includes('0:0=204') && now.includes('0:2=0'), 'PAR 1 wie die Gruppe (orange, hellste): ' + now);
  updEntry = d.change;
  const log = await api('mcp.changes.get');
  assert.strictEqual(log.entries[0].id, updEntry, 'neueste zuerst');
  assert.match(log.entries[0].summary, /Szene „KI Warm“ geändert/);
  assert.strictEqual(log.entries[0].tool, 'update_scene');
  assert.strictEqual(log.entries[0].client, 'm2-test');
  assert.ok(log.sessions.some((s) => s.session === session && /^ki-/.test(s.backup)));
  await api('mcp.changes.undo', { id: updEntry });
  assert.deepStrictEqual(await valuesOf(warmId), beforeWarm, 'Werte wie vorher');
  const again = await ws.call('mcp.changes.undo', { id: updEntry });
  assert.ok(again.error, 'zweimal geht nicht');
});

let songA = null;
await step('M2: create_song – gleich wie Einrichten › Lieder (Teil-Szenen, Kollektion, Lied-Ablauf, Ordner, Eintrag)', async () => {
  const parts = [{ kind: 'verse', name: 'Strophe', energy: -1 }, { kind: 'chorus', name: 'Refrain', energy: 2, colors: [{ group: 'Links', color: '#ff0000' }] },
    { kind: 'outro', name: 'Schluss', energy: -3, fade: 4, channels: [{ group: 'Rechts', role: 'white', value: 200 }] }];
  const d = await data('create_song', { title: 'KI Lied', folder: 'Test', base: 'Blau warm', parts, order: ['Strophe', 'Refrain', 'Strophe', 'Refrain', 'Schluss'] });
  songA = d.created.song;
  assert.match(d.seeIt, /Einrichten > Lieder/);
  // dasselbe Lied „von Hand“: gleicher Kern, über die API v2 getrieben wie im Browser (songs.js)
  const fx = fixturesFor(await api('fixture.list')), groups = await api('group.list');
  const s = buildSong('Hand Lied', null, 10, (k) => KIND_DEFS[k].label);
  s.parts = []; s.order = [];
  const mk = (kind, name, changes, fadeMs) => { const p = { id: 'p' + name, kind, name, color: KIND_DEFS[kind].color, changes, fadeMs, effects: [], scene: null, coll: null }; s.parts.push(p); return p; };
  const p1 = mk('verse', 'Strophe', { energy: -1 }, 2000), p2 = mk('chorus', 'Refrain', { energy: 2, colors: [{ group: 1, hex: '#ff0000' }] }, 2000);
  const p3 = mk('outro', 'Schluss', { energy: -3, chans: [{ group: 2, role: 'white', value: 200 }] }, 4000);
  s.order = [p1.id, p2.id, p1.id, p2.id, p3.id];
  const gen = materializeSteps(s, { t: plainT, env: () => ({ fixtures: fx, groups, simFx }) });
  let r = gen.next();
  while (!r.done) { const m = await ws.call(r.value.method, r.value.params || {}); r = m.error && !r.value.soft ? gen.throw(new Error(m.error.message)) : gen.next(m.error ? undefined : m.result); }
  const songs = (await api('project.extra.get', { key: 'songs' })).value;
  const a = songs.find((x) => x.id === songA);
  // Eintrag: gleiche Felder, gleiche Teile/Änderungen
  assert.deepStrictEqual(Object.keys(a).sort(), ['base', 'chaser', 'folder', 'id', 'order', 'parts', 'title']);
  assert.deepStrictEqual(a.parts.map((p) => Object.keys(p).sort()), s.parts.map((p) => Object.keys(p).sort()), JSON.stringify([a.parts, s.parts]));
  assert.deepStrictEqual(a.parts.map((p) => [p.kind, p.name, p.color, p.fadeMs, canon(p.changes)]), s.parts.map((p) => [p.kind, p.name, p.color, p.fadeMs, canon(p.changes)]), JSON.stringify([a.parts, s.parts]));
  assert.strictEqual(a.base, 10);
  assert.strictEqual(a.folder, 'Test');
  const fns = await api('function.list');
  const nameOf = (id) => fns.find((f) => f.id === id);
  for (let i = 0; i < 3; i++) {
    assert.deepStrictEqual(await valuesOf(a.parts[i].scene), await valuesOf(s.parts[i].scene), 'Teil-Szene ' + a.parts[i].name);
    assert.strictEqual(nameOf(a.parts[i].scene).name, 'KI Lied › ' + a.parts[i].name);
    assert.strictEqual(nameOf(a.parts[i].scene).path, 'Lieder/KI Lied');
  }
  assert.strictEqual(nameOf(a.chaser).name, 'Lied: KI Lied');
  assert.strictEqual(nameOf(a.chaser).path, 'Lieder/KI Lied');
  const ca = await api('cue.get', { id: a.chaser }), cb = await api('cue.get', { id: s.chaser });
  assert.deepStrictEqual(ca.steps.map((x) => [x.note, x.fadeIn, x.fadeOut, x.hold]), cb.steps.map((x) => [x.note, x.fadeIn, x.fadeOut, x.hold]));
  assert.deepStrictEqual(ca.steps.map((x) => nameOf(x.function).name.replace('KI Lied', 'X')), cb.steps.map((x) => nameOf(x.function).name.replace('Hand Lied', 'X')));
  const marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(marks.songs[songA] && marks.functions[String(a.chaser)], 'Lied und Funktionen markiert');
  await fails('create_song', { title: 'ki lied' }, /already exists/);
  // Aufräumen: das „von Hand“ gebaute Lied (nur Funktionen, nie im Eintrag)
  for (const id of [s.chaser, ...s.parts.map((p) => p.scene)]) await api('function.delete', { id });
});

let updSongEntry = null;
await step('M2: update_song – Teil dazu, Teil entfernen (Szene gelöscht), Rückgängig stellt Eintrag und Teil-Szene her', async () => {
  const before = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === songA);
  const schlussScene = before.parts.find((p) => p.name === 'Schluss').scene;
  const d = await data('update_song', { id: songA, parts: [{ name: 'Bridge', kind: 'bridge', energy: -2 }], removeParts: ['Schluss'] });
  updSongEntry = d.change;
  const now = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === songA);
  assert.deepStrictEqual(now.parts.map((p) => p.name), ['Strophe', 'Refrain', 'Bridge']);
  assert.strictEqual(now.order.length, 5, 'Schluss raus, Bridge angehängt');
  assert.ok(!(await api('function.list')).some((f) => f.id === schlussScene), 'Teil-Szene „Schluss“ gelöscht');
  const bridge = now.parts.find((p) => p.name === 'Bridge');
  assert.ok((await fnByName('KI Lied › Bridge'))?.id === bridge.scene);
  await api('mcp.changes.undo', { id: updSongEntry });
  const back = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === songA);
  assert.deepStrictEqual(back.parts.map((p) => p.name), ['Strophe', 'Refrain', 'Schluss']);
  assert.ok(await fnByName('KI Lied › Schluss'), 'Teil-Szene wieder da');
  assert.ok(!(await fnByName('KI Lied › Bridge')), 'Bridge-Szene weg');
});

await step('M2: create_effect – RGB-Muster (LightDeck-Skript) auf eine Gruppe, Bewegung für Moving Heads', async () => {
  const m = await data('create_effect', { kind: 'matrix', name: 'KI Regenbogen', group: 'Alle RGB', algorithm: 'regenbogen', colors: ['#ff0000'], stepSeconds: 1 });
  const mx = await api('matrix.get', { id: m.created.id });
  assert.strictEqual(mx.algorithm, 'Regenbogen');
  assert.strictEqual(mx.group, 0);
  const e = await data('create_effect', { kind: 'movement', name: 'KI Kreis', group: 'Alle RGB', fixtures: ['Spot Mitte'], algorithm: 'circle', size: 20, cycleSeconds: 10 });
  assert.ok(e.warnings.some((w) => /without pan\/tilt/.test(w)));
  const ef = await api('efx.get', { id: e.created.id });
  assert.deepStrictEqual(ef.fixtures.map((x) => x.fixture), [4]);
  assert.strictEqual(ef.algorithm, 'Circle');
  assert.strictEqual(ef.duration, 10000);
  await fails('create_effect', { kind: 'matrix', name: 'KI X', group: 'Alle RGB', algorithm: 'Gibtsnicht' }, /Available/);
  await fails('create_effect', { kind: 'movement', name: 'KI Y', group: 'Links', algorithm: 'Circle' }, /moving heads/);
});

await step('M2: create_song mit Basis aus Werten je Gruppe und Effekt – Basis-Szene „(Basis)“, Kollektion „✦“; Grenzen', async () => {
  const d = await data('create_song', { title: 'KI Lied 2', baseValues: { groups: [{ group: 'Alle RGB', color: '#ffffff', intensity: 60 }] },
    parts: [{ kind: 'chorus', name: 'Refrain', energy: 1, effects: ['KI Regenbogen'] }] });
  const base = await fnByName('KI Lied 2 (Basis)');
  assert.ok(base && d.created.base.id === base.id, 'Basis-Szene angelegt');
  assert.ok((await valuesOf(base.id)).includes('0:3=153'), 'Weiß-Kanal für reines Weiß: ' + (await valuesOf(base.id)));
  const coll = await fnByName('KI Lied 2 › Refrain ✦');
  assert.ok(coll, 'Kollektion mit Effekt');
  const c = await api('collection.get', { id: coll.id });
  assert.deepStrictEqual(c.functions, [(await fnByName('KI Lied 2 › Refrain')).id, (await fnByName('KI Regenbogen')).id]);
  await fails('create_song', { title: 'KI Zu viel', parts: [{ kind: 'verse', colors: Array.from({ length: 20 }, () => ({ group: 'Links', color: '#ff0000' })) }] }, /at most 16/);
  await fails('create_song', { title: 'KI Doppelt', parts: [{ kind: 'verse', name: 'A' }, { kind: 'chorus', name: 'a' }] }, /Two parts/);
  // von Hand gelöscht → Markierung weg (eine neue Funktion mit derselben Nummer bekäme sonst 🤖)
  await api('function.delete', { id: coll.id });
  const marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(!marks.functions[String(coll.id)]);
});

await step('M2: create_cuelist und plan_service (wie der Planer, mit Liedern aus der Bibliothek, neue Lieder anlegen)', async () => {
  const c = await data('create_cuelist', { name: 'KI Ablauf', steps: [{ function: 'Blau warm', note: 'Begrüßung' }, { function: 'KI Warm', note: 'Predigt', hold: 5, fadeIn: 1 }] });
  const cue = await api('cue.get', { id: c.created.id });
  assert.deepStrictEqual(cue.steps.map((s) => [s.note, s.fadeIn, s.hold >= 4294967294 ? null : s.hold]), [['Begrüßung', 2000, null], ['Predigt', 1000, 5000]], JSON.stringify(cue.steps));
  const p = await data('plan_service', { list: '1. KI Lied\nPredigt\nEG 123: Halleluja Gesang', name: 'KI Gottesdienst', fade: 3, defaultMood: 'Blau warm', createMissingSongs: true });
  const songs = (await api('project.extra.get', { key: 'songs' })).value;
  const a = songs.find((x) => x.id === songA), neu = songs.find((x) => x.title === 'Halleluja Gesang');
  assert.ok(neu, 'neues Lied angelegt');
  assert.strictEqual(neu.base, 10, 'Basis = vorgeschlagene Szene');
  assert.deepStrictEqual(neu.parts.map((x) => x.name), ['Strophe', 'Refrain']);
  const cue2 = await api('cue.get', { id: p.created.cuelist.id });
  assert.deepStrictEqual(cue2.steps.map((s) => [s.note, s.function, s.fadeIn]), [['KI Lied', a.chaser, 3000], ['Halleluja Gesang', neu.chaser, 3000]], JSON.stringify(cue2.steps));
  const plans = (await api('project.extra.get', { key: 'servicePlans' })).value;
  const plan = plans.find((x) => x.chaser === p.created.cuelist.id);
  assert.deepStrictEqual(plan.rows.map((r) => [r.title, r.type, r.song ?? null]), [['KI Lied', 'song', 'KI Lied'], ['Predigt', 'item', null], ['Halleluja Gesang', 'song', 'Halleluja Gesang']], JSON.stringify(plan.rows));
  const moods = (await api('project.extra.get', { key: 'songMoods' })).value;
  assert.ok(moods.some((m) => m.title === 'KI Lied' && m.function === a.chaser));
});

await step('M2: create_group/create_palette – Duplikate mit Hinweis abgelehnt, neue angelegt', async () => {
  await fails('create_group', { name: 'Neu Links', fixtures: ['PAR 2', 'PAR 1'] }, /"Links".*already contains exactly these fixtures/);
  await fails('create_group', { name: 'links', fixtures: ['PAR 3'] }, /already exists/);
  const g = await data('create_group', { name: 'Mitte', fixtures: ['PAR 2', 'PAR 3'] });
  assert.ok((await api('group.list')).some((x) => x.id === g.created.id && x.name === 'Mitte'));
  const p = await data('create_palette', { name: 'KI Warmweiß', type: 'Color', color: '#ffd8a0', white: 50 });
  assert.strictEqual(p.created.values[0], '#ffd8a07f0000');
  await fails('create_palette', { name: 'Anders', type: 'Color', color: '#FFD8A0', white: 50 }, /already has exactly these values/);
  await fails('create_palette', { name: 'ki warmweiß', type: 'Dimmer', intensity: 50 }, /already exists/);
});

await step('M2: rename/move nur für KI-Angelegtes (confirm vom Modell zählt nicht), delete_function nur KI-Angelegtes', async () => {
  await fails('rename_function', { name: 'Blau warm', newName: 'Blau kalt' }, /made by a person/);
  await fails('rename_function', { name: 'Blau warm', newName: 'Blau kalt', confirm: true }, /made by a person/);
  await data('rename_function', { name: 'KI Spot', newName: 'KI Spot Mitte' });
  await fails('rename_function', { name: 'Lied: KI Lied', newName: 'X' }, /update_song/);
  await fails('move_to_folder', { name: 'Blau warm', folder: 'X', confirm: true }, /made by a person/);
  const mv = await data('move_to_folder', { name: 'KI Spot Mitte', folder: 'Szenen/KI-Test' });
  assert.strictEqual(mv.moved.length, 1);
  await fails('delete_function', { name: 'Blau warm' }, /only the user can delete|Only the user/i);
  await fails('delete_function', { name: 'KI Lied › Strophe' }, /update_song/);
  // andere Sitzung: Menschen-Angelegtes bleibt tabu
  const first = session;
  session = await initialize('m2-zweite');
  await fails('delete_function', { name: 'Blau warm' }, /Only the user/i);
  session = first;
  const del = await data('delete_function', { name: 'KI Spot Mitte' });
  assert.ok(!(await fnByName('KI Spot Mitte')));
  const log = await api('mcp.changes.get');
  assert.strictEqual(log.entries.find((e) => e.id === del.change).undoable, false);
});

await step('Notizen: Lied (notes, Teil-Notizen, Besetzung) über create_song/update_song, Schritt-Notiz (Titel + notes), Notiz je Funktion in get_*', async () => {
  const d = await data('create_song', { title: 'KI Notizlied', base: 'Blau warm', notes: 'Schluss a cappella\nleise enden',
    parts: [{ kind: 'verse', name: 'Strophe' }, { kind: 'chorus', name: 'Refrain', energy: 1, notes: 'Chor hoch, mehr Hall' }],
    lineup: [{ name: 'Anna', role: 'Gesang', place: 'vorne Mitte', note: 'Mikro 4' }, { name: 'Ben', role: 'Gitarre' }, { name: '' }] });
  const sid = d.created.song;
  let entry = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === sid);
  assert.strictEqual(entry.notes, 'Schluss a cappella\nleise enden');
  assert.deepStrictEqual(entry.lineup, [{ name: 'Anna', role: 'Gesang', place: 'vorne Mitte', note: 'Mikro 4' }, { name: 'Ben', role: 'Gitarre', place: '', note: '' }], 'leere Zeile weg');
  assert.strictEqual(entry.parts.find((p) => p.name === 'Refrain').notes, 'Chor hoch, mehr Hall');
  const g = await data('get_song', { id: sid });
  assert.strictEqual(g.notes, 'Schluss a cappella\nleise enden');
  assert.strictEqual(g.lineup.length, 2);
  assert.strictEqual(g.parts.find((p) => p.name === 'Refrain').notes, 'Chor hoch, mehr Hall');
  assert.ok(!('notes' in g.parts.find((p) => p.name === 'Strophe')));
  const l = await data('list_songs', { text: 'Notizlied' });
  assert.strictEqual(l.songs[0].notes, 'Schluss a cappella\nleise enden');
  assert.strictEqual(l.songs[0].lineup[0].name, 'Anna');
  // ändern: nur Notizen (kein Licht) – Besetzung leeren, Teil-Notiz ändern
  await data('update_song', { id: sid, notes: 'neu', lineup: [], parts: [{ name: 'Refrain', notes: 'Hall weg' }] });
  entry = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === sid);
  assert.strictEqual(entry.notes, 'neu');
  assert.ok(!('lineup' in entry), 'Besetzung gelöscht');
  assert.strictEqual(entry.parts.find((p) => p.name === 'Refrain').notes, 'Hall weg');
  await data('update_song', { id: sid, notes: '' });
  entry = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === sid);
  assert.ok(!('notes' in entry), 'leere Notiz löscht');
  // Schritt-Notiz: erste Zeile Titel, weitere Zeilen Notiz – in QLC+ ein Feld
  const c = await data('create_cuelist', { name: 'KI Notizablauf', steps: [{ function: 'Blau warm', note: 'Begrüßung', notes: 'Mikro 1 an\nKerzen' }, { function: 'Blau warm', note: 'Segen' }] });
  const cue = await api('cue.get', { id: c.created.id });
  assert.deepStrictEqual(cue.steps.map((x) => x.note), ['Begrüßung\nMikro 1 an\nKerzen', 'Segen']);
  // Notiz je Funktion (project.extra „fnNotes“, im Browser „📝 Notiz“)
  const blau = await fnByName('Blau warm');
  await api('project.extra.set', { key: 'fnNotes', value: { [String(blau.id)]: 'Nebel vorher an', [String(c.created.id)]: 'für den Ton' } });
  const gc = await data('get_cuelist', { id: c.created.id });
  assert.deepStrictEqual([gc.steps[0].note, gc.steps[0].notes, gc.steps[1].note, 'notes' in gc.steps[1]], ['Begrüßung', 'Mikro 1 an\nKerzen', 'Segen', false]);
  assert.strictEqual(gc.notes, 'für den Ton');
  assert.strictEqual((await data('get_scene', { name: 'Blau warm' })).notes, 'Nebel vorher an');
  await api('project.extra.set', { key: 'fnNotes', value: null });
  assert.ok(!('notes' in (await data('get_scene', { name: 'Blau warm' }))));
});

await step('Sicherheit: Schreiben nur mit einer von initialize vergebenen Sitzung (Lesen geht ohne)', async () => {
  const none = await call('create_scene', { name: 'KI Ohne', groups: [{ group: 'Links', color: '#ffffff' }] }, { key, headers: { 'MCP-Protocol-Version': '2025-06-18' } });
  assert.ok(none.rpcError && /initialize/.test(none.text), JSON.stringify(none));
  const raw = await mcp(req('tools/call', { name: 'create_scene', arguments: { name: 'KI Erfunden', groups: [{ group: 'Links', color: '#ffffff' }] } }),
    { key, headers: { 'Mcp-Session-Id': 'abc123selbstausgedacht', 'MCP-Protocol-Version': '2025-06-18' } });
  assert.strictEqual(raw.status, 404, 'unbekannte Sitzung → 404 (Client beginnt neu)');
  assert.match(raw.json.error.message, /initialize/);
  assert.ok(!(await fnByName('KI Ohne')) && !(await fnByName('KI Erfunden')));
  const rd = await call('list_groups', {}, { key, headers: { 'MCP-Protocol-Version': '2025-06-18' } });
  assert.ok(!rd.isError, 'Lesen ohne Sitzung: ' + rd.text);
});

await step('Sicherheit: von Menschen angelegte Szene/Lied nur als Kopie „(KI)“, Einstellung erlaubt es, höchstens 20 je Sitzung', async () => {
  const blau = await valuesOf(10);
  await fails('update_scene', { name: 'Blau warm', groups: [{ group: 'Links', color: '#ff0000' }] }, /made by a person.*copy: true/s);
  await fails('update_scene', { name: 'Blau warm', groups: [{ group: 'Links', color: '#ff0000' }], confirm: true }, /made by a person/);
  const c = await data('update_scene', { name: 'Blau warm', copy: true, groups: [{ group: 'Links', color: '#ff0000', intensity: 100 }] });
  assert.strictEqual(c.changed.name, 'Blau warm (KI)');
  assert.strictEqual(c.changed.copyOf, 'Blau warm');
  assert.deepStrictEqual(await valuesOf(10), blau, 'Original unverändert');
  const copyVals = await valuesOf(c.changed.id);
  assert.ok(copyVals.includes('0:0=255') && copyVals.includes('2:1=64'), 'Kopie: Links rot, Rest wie das Original: ' + copyVals);
  assert.strictEqual((await api('function.list')).find((f) => f.id === c.changed.id).path, 'Szenen/Gottesdienst', 'Ordner wie das Original');
  let marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(marks.functions[String(c.changed.id)], 'Kopie 🤖');
  // Lied eines Menschen (KI-Lied übernommen) → nur Kopie
  const s = await data('create_song', { title: 'Menschen Lied', base: 'Blau warm', parts: [{ kind: 'verse', name: 'Strophe' }, { kind: 'chorus', name: 'Refrain', energy: 2 }] });
  await api('mcp.marks.accept', { songs: [s.created.song] });
  const before = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === s.created.song);
  await fails('update_song', { id: s.created.song, parts: [{ name: 'Refrain', energy: 4 }] }, /made by a person.*copy: true/s);
  await fails('update_song', { id: s.created.song, removeParts: ['Strophe'] }, /made by a person/);
  const sc = await data('update_song', { id: s.created.song, copy: true, parts: [{ name: 'Refrain', energy: 4 }] });
  assert.strictEqual(sc.changed.title, 'Menschen Lied (KI)');
  const songs = (await api('project.extra.get', { key: 'songs' })).value;
  assert.deepStrictEqual(songs.find((x) => x.id === s.created.song), before, 'Original-Lied unverändert');
  const cp = songs.find((x) => x.id === sc.changed.song);
  assert.deepStrictEqual(cp.parts.map((p) => [p.name, p.changes.energy]), [['Strophe', undefined], ['Refrain', 4]]);
  assert.ok(cp.parts.every((p) => p.scene === null || !before.parts.some((q) => q.scene === p.scene)), 'eigene Teil-Szenen');
  assert.ok(cp.parts.find((p) => p.name === 'Refrain').scene !== null);
  assert.ok(await fnByName('Lied: Menschen Lied (KI)'));
  marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(marks.songs[sc.changed.song], 'Kopie 🤖');
  // Einstellung „KI darf vorhandene ändern“: dann geht es direkt, höchstens 20 verschiedene je Sitzung
  await api('mcp.settings.set', { allowEditHuman: true });
  assert.strictEqual((await api('mcp.settings.get')).allowEditHuman, true);
  await data('update_song', { id: s.created.song, parts: [{ name: 'Refrain', energy: 3 }] });
  await data('rename_function', { name: 'Blau warm', newName: 'Blau kalt' });
  await data('rename_function', { name: 'Blau kalt', newName: 'Blau warm' });
  for (let i = 0; i < 19; i++) await api('scene.create', { name: 'Hand ' + i, values: [{ fixture: 0, channel: 0, value: i }] });
  for (let i = 0; i < 18; i++) await data('rename_function', { name: 'Hand ' + i, newName: 'Hand ' + i + 'x' });
  await fails('rename_function', { name: 'Hand 18', newName: 'Hand 18x' }, /max 20/);
  await api('mcp.settings.set', { allowEditHuman: false });
  for (let i = 0; i < 19; i++) await api('function.delete', { id: (await fnByName('Hand ' + i + (i < 18 ? 'x' : ''))).id });
});

await step('Sicherheit: Rückgängig überschreibt keine spätere Handänderung („wurde danach geändert“)', async () => {
  const k = await data('create_scene', { name: 'KI Undo-Probe', groups: [{ group: 'Alle RGB', color: '#00ff00', intensity: 50 }] });
  const u = await data('update_scene', { id: k.created.id, groups: [{ group: 'Links', color: '#0000ff' }] });
  const r = await data('rename_function', { id: k.created.id, newName: 'KI Undo-Probe 2' });
  await api('scene.values.set', { id: k.created.id, values: [{ fixture: 3, channel: 3, value: 99 }] });   // Mensch
  await api('function.rename', { id: k.created.id, name: 'Von Hand' });
  const hand = await valuesOf(k.created.id);
  const a = await api('mcp.changes.undo', { id: u.change });
  assert.match(a.note, /Wurde danach geändert – nicht zurückgesetzt: Von Hand/);
  assert.deepStrictEqual(await valuesOf(k.created.id), hand, 'Handänderung bleibt');
  const b = await api('mcp.changes.undo', { id: r.change });
  assert.match(b.note, /danach geändert/);
  assert.ok(await fnByName('Von Hand'));
  await api('function.delete', { id: k.created.id });
});

await step('Sicherheit: Grenzen (Teile je Lied über mehrere Änderungen, innere Listen, Sitzungs-Sicherung eindeutig)', async () => {
  const s = await data('create_song', { title: 'KI Viele Teile', parts: Array.from({ length: 28 }, (_, i) => ({ kind: 'verse', name: 'T' + i })) });
  await data('update_song', { id: s.created.song, parts: [{ name: 'T28', kind: 'verse' }, { name: 'T29', kind: 'verse' }] });
  await fails('update_song', { id: s.created.song, parts: [{ name: 'T30', kind: 'verse' }] }, /at most 30 parts/);
  await fails('create_song', { title: 'KI Zu viele Energien', parts: [{ kind: 'verse', groupEnergy: Array.from({ length: 17 }, () => ({ group: 'Links', energy: 1 })) }] }, /groupEnergy.*at most 16/);
  await fails('create_effect', { kind: 'matrix', name: 'KI Farben', group: 'Alle RGB', algorithm: 'Fill', colors: Array(6).fill('#ff0000') }, /colors.*at most 5/);
  await fails('create_scene', { name: 'KI Ausnahmen', groups: [{ group: 'Links', color: '#ffffff' }], fixtures: Array(65).fill({ fixture: 'PAR 1', color: '#ff0000' }) }, /fixtures.*at most 64/);
  await fails('update_scene', { name: 'KI Warm', clearFixtures: Array(65).fill('PAR 1') }, /clearFixtures.*at most 64/);
  // zwei Sitzungen in derselben Sekunde: zwei verschiedene Sicherungen
  const first = session;
  const s1 = await initialize('m2-a'), s2 = await initialize('m2-b');
  session = s1; const n1 = (await kiBackups()).length;
  const [x, y] = await Promise.all([call('create_palette', { name: 'KI P1', type: 'Dimmer', intensity: 11 }, H()),
    (session = s2, call('create_palette', { name: 'KI P2', type: 'Dimmer', intensity: 12 }, H()))]);
  assert.ok(!x.isError && !y.isError, x.text + y.text);
  const sess = (await api('mcp.changes.get')).sessions;
  const b1 = sess.find((z) => z.session === s1).backup, b2 = sess.find((z) => z.session === s2).backup;
  assert.notStrictEqual(b1, b2);
  assert.match(b1, /^ki-\d{8}-\d{6}-\d{3}(-\d+)?\.json$/);
  assert.ok(sess.find((z) => z.session === s1).backupExists);
  assert.strictEqual((await kiBackups()).length, n1 + 2);
  session = first;
});

await step('M2: Markierung – Änderung durch einen Menschen und „✓ übernehmen“ entfernen sie; Rückgängig lässt Übernommenes stehen', async () => {
  let marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  const cuelist = await fnByName('KI Ablauf');
  assert.ok(marks.functions[String(cuelist.id)]);
  await api('scene.values.set', { id: warmId, values: [{ fixture: 3, channel: 3, value: 10 }] });
  marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(!marks.functions[String(warmId)], 'von Hand geändert → nicht mehr markiert');
  await api('mcp.marks.accept', { functions: [cuelist.id] });
  marks = (await api('project.extra.get', { key: 'aiCreated' })).value;
  assert.ok(!marks.functions[String(cuelist.id)], 'übernommen');
  const entry = (await api('mcp.changes.get')).entries.find((e) => /Ablauf „KI Ablauf“/.test(e.summary));
  const r = await api('mcp.changes.undo', { id: entry.id });
  assert.ok(await fnByName('KI Ablauf'), 'übernommener Ablauf bleibt');
  assert.match(r.note, /KI Ablauf/);
});

await step('M2: Rückgängig „Lied angelegt“ löscht Lied, Teil-Szenen und Ablauf – nie Funktionen von Menschen', async () => {
  const entry = (await api('mcp.changes.get')).entries.find((e) => /Lied „KI Lied“ angelegt/.test(e.summary));
  const song = (await api('project.extra.get', { key: 'songs' })).value.find((x) => x.id === songA);
  // ein Mensch hat die Basis „Blau warm“; der Ablauf des Lieds steckt im Gottesdienst-Plan – Lied trotzdem zurücknehmen
  await api('mcp.changes.undo', { id: entry.id });
  const songs = (await api('project.extra.get', { key: 'songs' })).value;
  assert.ok(!songs.some((x) => x.id === songA), 'Lied-Eintrag weg');
  const fns = await api('function.list');
  for (const id of [song.chaser, ...song.parts.map((p) => p.scene)]) assert.ok(!fns.some((f) => f.id === id), 'gelöscht: ' + id);
  assert.ok(fns.some((f) => f.id === 10), 'Basis „Blau warm“ (von Hand) bleibt');
  const marks = (await api('project.extra.get', { key: 'aiCreated' })).value || { songs: {} };
  assert.ok(!marks.songs?.[songA], 'Markierung weg');
});

await step('M2: ganze Sitzung zurücknehmen – Projekt aus der Sicherung (vor der ersten KI-Änderung)', async () => {
  const kiCount = (await api('function.list')).length;
  assert.ok(kiCount > 1);
  const r = await api('mcp.session.revert', { session });
  assert.match(r.backup, /^ki-/);
  for (let i = 0; i < 50; i++) { await sleep(200); const f = await api('function.list').catch(() => []); if (f.length === 1) break; }
  const fns = await api('function.list');
  assert.deepStrictEqual(fns.map((f) => f.name), ['Blau warm']);
  assert.strictEqual((await api('group.list')).length, 3, 'Gruppe „Mitte“ weg');
  const log = await api('mcp.changes.get');
  assert.ok(log.entries.filter((e) => e.session === session).every((e) => e.undone));
  assert.ok(log.sessions.find((s) => s.session === session).reverted);
  await fails('create_scene', { name: 'KI Nachher', groups: [{ group: 'Links', color: '#ffffff' }] }, /undone by the user/);
});

await step('M2: Aufräumen – Rolle lesen, Schlüssel widerrufen, aus', async () => {
  await api('mcp.settings.set', { role: 'read', enabled: false });
  await api('mcp.key.revoke');
});

ws.ws.close();
const failed = results.filter((r) => r[0] === '✘');
console.log(`\n${results.length - failed.length}/${results.length} MCP-M2-Tests bestanden`);
process.exit(failed.length ? 1 : 0);
