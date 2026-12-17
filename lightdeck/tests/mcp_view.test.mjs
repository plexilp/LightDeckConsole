// Test der MCP-Schnittstelle Stufe M3 („Ansehen“) gegen ein laufendes, headless gestartetes Programm.
//   LDC=ws://127.0.0.1:9999 LDC_ADMIN_PASSWORD=… node lightdeck/tests/mcp_view.test.mjs   (läuft in test-api.sh nach mcp_write.test.mjs)
// Prüft: render_plan (gültiges PNG, Größe, rote Szene → rote Pixel an der Lampe, aus = dunkel, aktuelle Ausgabe), describe_look
// (Bereiche, Gruppen, Farben in Worten, Lied-Teil), render_3d (ohne Browser sofort Fehler, mit „Browser“ über die API v2 ein Bild,
// ohne Antwort nach 8 s Fehler mit Hinweis auf render_plan), preview_live (Schalter aus → abgelehnt, während ein Lied läuft →
// abgelehnt, an → Licht an, Hinweis an alle, stop_preview, endet von selbst).
// Neue Datei für LightDeck Console (Apache-2.0).
import WebSocket from 'ws';
import assert from 'node:assert';
import { inflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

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
  const handlers = [];
  let n = 0;
  ws.on('message', (m) => {
    const msg = JSON.parse(String(m));
    if (msg.event) { events.push(msg); for (const h of handlers) h(msg); }
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error('keine Antwort auf ' + method)); }, 30000);
    pending.set(id, (m) => { clearTimeout(t); ok(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, open, events, onEvent: (h) => handlers.push(h) };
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
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** kleiner PNG-Leser (8 Bit, RGB/RGBA, ohne Interlace): { width, height, px(x, y) → [r, g, b] } */
export function decodePng(buf) {
  assert.ok(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'PNG-Kopf');
  let off = 8, width = 0, height = 0, type = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), kind = buf.toString('latin1', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); assert.strictEqual(data[8], 8, 'Bit-Tiefe'); type = data[9]; assert.strictEqual(data[12], 0, 'kein Interlace'); }
    if (kind === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
  assert.ok(bpp, 'Farbtyp ' + type);
  const raw = inflateSync(Buffer.concat(idat)), stride = width * bpp, out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * stride + x] = (line[x] + pred) & 255;
    }
  }
  return { width, height, px: (x, y) => [0, 1, 2].map((i) => out[y * stride + x * bpp + i]) };
}

// Projekt: 4 RGBW-Lampen (Alle RGB, Links, Rechts), 1 Moving Head; Szenen „Rot“ (alle rot), „Nur Links“ (Links blau, Rechts aus)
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
  <Function ID="10" Type="Scene" Name="Rot"><Speed FadeIn="0" FadeOut="0" Duration="0"/>${[0, 1, 2, 3].map((i) => `<FixtureVal ID="${i}">0,255,1,0,2,0,3,0</FixtureVal>`).join('')}</Function>
  <Function ID="11" Type="Scene" Name="Nur Links"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,0,1,0,2,255,3,0</FixtureVal><FixtureVal ID="1">0,0,1,0,2,255,3,0</FixtureVal><FixtureVal ID="2">0,0,1,0,2,0,3,0</FixtureVal><FixtureVal ID="3">0,0,1,0,2,0,3,0</FixtureVal></Function>
 </Engine>
 <VirtualConsole><Frame Caption=""/></VirtualConsole>
</Workspace>
`;
// Raum 12 × 10 m, Podest vorne, Lampen links/rechts vorne, Spot hinten Mitte
const simulator = {
  venue: { preset: 'stage', width: 12, depth: 10, height: 5, objects: [{ type: 'podium', name: 'Bühne', x: 0, z: 2, w: 8, d: 4, h: 0.6, color: '#888888' }] },
  fixtures: { 0: { x: -4, y: 4, z: 6, target: { x: -3, y: 0, z: 2 } }, 1: { x: -2, y: 4, z: 6 }, 2: { x: 2, y: 4, z: 6 }, 3: { x: 4, y: 4, z: 6 }, 4: { x: 0, y: 5, z: 9 } },
};

const admin = await login({ user: 'admin', password: ADMIN_PW });
assert.strictEqual(admin.status, 200, 'Admin-Anmeldung');
const ws = client({ Cookie: admin.cookie });
await ws.open;
const api = async (method, params) => { const m = await ws.call(method, params); if (m.error) throw new Error(`${method}: ${m.error.message}`); return m.result; };
await api('subscribe', { topics: ['project', 'functions'] });

let key = '', session = '';
const H = () => ({ key, headers: { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': '2025-06-18' } });
const call = async (name, args = {}) => {
  const r = await mcp(req('tools/call', { name, arguments: args }), H());
  if (r.json.error) return { isError: true, text: r.json.error.message, status: r.status };
  const res = r.json.result;
  return { isError: res.isError, content: res.content, text: res.content.find((c) => c.type === 'text')?.text, data: res.structuredContent };
};
const data = async (name, args) => { const r = await call(name, args); assert.ok(!r.isError, name + ': ' + r.text); return r; };
const fails = async (name, args, rx) => { const r = await call(name, args); assert.ok(r.isError, name + ' hätte abgelehnt werden müssen: ' + r.text); if (rx) assert.match(r.text, rx); return r.text; };
const image = (r) => { const c = r.content.find((x) => x.type === 'image'); assert.ok(c, 'Bild-Inhalt'); assert.strictEqual(c.mimeType, 'image/png'); return Buffer.from(c.data, 'base64'); };

await step('M3: Vorbereitung – MCP an (vorbereiten), Projekt mit Raum laden', async () => {
  await api('mcp.settings.set', { enabled: true, role: 'prepare', allowPreview: false });
  key = (await api('mcp.key.create')).key;
  const b = '----ldc' + Date.now();
  const body = `--${b}\r\nContent-Disposition: form-data; name="qlcprj"; filename="m3.qxw"\r\nContent-Type: application/octet-stream\r\n\r\n${qxw}\r\n--${b}--\r\n`;
  const r = await fetch(HTTP + '/loadProject', { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${b}`, Cookie: admin.cookie }, body });
  assert.ok(r.ok);
  for (let i = 0; i < 50 && (await api('fixture.list')).length !== 5; i++) await sleep(200);
  await api('project.extra.set', { key: 'simulator', value: simulator });
  const init = await mcp(req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'm3-test', version: '1' } }), { key });
  session = init.headers.get('mcp-session-id');
  const tools = (await mcp(req('tools/list'), H())).json.result.tools.map((t) => t.name);
  for (const n of ['render_plan', 'describe_look', 'render_3d', 'preview_live', 'stop_preview']) assert.ok(tools.includes(n), 'fehlt: ' + n);
});

await step('M3: render_plan – gültiges PNG (~1024 px), rote Szene → rote Pixel an jeder Lampe, Legende/Hinweise', async () => {
  const r = await data('render_plan', { scene: 'Rot' });
  const png = image(r);
  writeFileSync('/tmp/m3-plan.png', png);
  const img = decodePng(png);
  assert.strictEqual(img.width, 1024);
  assert.strictEqual(img.width, r.data.width);
  assert.strictEqual(img.height, r.data.height);
  assert.ok(img.height >= 500 && img.height <= 1400, 'Höhe ' + img.height);
  assert.ok(png.length < 400000, 'klein: ' + png.length);
  assert.match(r.data.title, /Scene "Rot"/);
  assert.strictEqual(r.data.fixturesOn, 4);
  for (const f of r.data.positions.filter((p) => p.id <= 3)) {
    const [R, G, B] = img.px(f.px[0], f.px[1]);
    assert.ok(R > 150 && G < 90 && B < 90, `${f.name} rot: ${[R, G, B]}`);
    assert.strictEqual(f.color, '#ff0000');
  }
  const spot = r.data.positions.find((p) => p.id === 4);
  const [R, G, B] = img.px(spot.px[0], spot.px[1]);
  assert.ok(R < 80 && G < 80 && B < 80, 'Spot aus (dunkel): ' + [R, G, B]);
  // Lichtfleck am Zielpunkt von PAR 1 (x −3, 2 m von vorne) – rötlich, auch ohne Lampe dort
  const p0 = r.data.positions.find((p) => p.id === 0), p1 = r.data.positions.find((p) => p.id === 1);
  const sPerM = (p1.px[0] - p0.px[0]) / 2;
  const [tr, tg] = img.px(Math.round(p0.px[0] + sPerM), Math.round(p0.px[1] - 4 * sPerM));
  assert.ok(tr > 60 && tr > tg * 2, 'Lichtfleck am Ziel: ' + [tr, tg]);
});

await step('M3: render_plan – „Nur Links“ (rechts aus), aktuelle Ausgabe ohne Angabe, Szene unbekannt → Fehler', async () => {
  const r = await data('render_plan', { scene: 'Nur Links', labels: false });
  const img = decodePng(image(r));
  const p = (id) => r.data.positions.find((x) => x.id === id).px;
  const [lr, lg, lb] = img.px(...p(0));
  assert.ok(lb > 150 && lr < 90, 'Links blau: ' + [lr, lg, lb]);
  const [rr, rg, rb] = img.px(...p(3));
  assert.ok(rr < 80 && rg < 80 && rb < 80, 'Rechts aus: ' + [rr, rg, rb]);
  await api('function.start', { id: 10 });
  for (let i = 0; i < 20; i++) { await sleep(100); if ((await api('universe.values', { universe: 1 })).values[0] === 255) break; }
  const live = await data('render_plan', {});
  assert.match(live.data.title, /Live output/);
  assert.strictEqual(live.data.fixturesOn, 4);
  await api('function.stop', { id: 10 });
  /* Stoppen wirkt erst im nächsten Takt (auf langsamen CI-Maschinen auch später): warten, bis wirklich nichts mehr läuft */
  for (let i = 0; i < 50 && (await api('function.list')).some((f) => f.running); i++) await sleep(100);
  await fails('render_plan', { scene: 'Gibtsnicht' }, /No Scene named/);
});

await step('M3: describe_look – Bereiche (vorne/hinten, links/rechts), Gruppen, Farben in Worten, Lied-Teil', async () => {
  const r = (await data('describe_look', { scene: 'Nur Links' })).data;
  assert.match(r.description, /Scene "Nur Links": 2 of 5 fixtures on/);
  assert.match(r.description, /Links: blue 100 %/);
  assert.match(r.description, /Rechts: off/);
  assert.match(r.description, /Alle RGB: blue 100 % \(2 of 4 on\)/);
  assert.ok(r.areas.some((a) => a.area === 'middle left' && /blue/.test(a.look.text)), JSON.stringify(r.areas));
  assert.ok(r.areas.some((a) => a.area === 'back centre' && a.look.text === 'off'), JSON.stringify(r.areas));
  assert.ok(r.groups.find((g) => g.group === 'Links').look.color === '#0000ff');
  // Lied: Basis „Nur Links“, Refrain färbt Rechts rot – ohne etwas zu starten
  await data('create_song', { title: 'Ansehen Lied', base: 'Nur Links', parts: [{ kind: 'verse', name: 'Strophe' }, { kind: 'chorus', name: 'Refrain', colors: [{ group: 'Rechts', color: '#ff0000', intensity: 50 }] }] });
  const s = (await data('describe_look', { song: 'Ansehen Lied', part: 'Refrain' })).data;
  assert.match(s.title, /Song "Ansehen Lied" > Refrain/);
  assert.match(s.description, /Rechts: red 50 %/);
  assert.match(s.description, /Links: blue 100 %/);
  const v = (await data('describe_look', { song: 'Ansehen Lied' })).data;
  assert.match(v.title, /> Strophe/);
  assert.match(v.description, /Rechts: off/);
  const running = (await api('function.list')).filter((f) => f.running);
  assert.strictEqual(running.length, 0, 'nichts gestartet: ' + running.map((f) => f.name).join(', '));
  await fails('describe_look', { song: 'Ansehen Lied', part: 'Gibtsnicht' }, /Strophe, Refrain/);
});

await step('M3: render_3d – ohne Browser sofort Fehler, mit Browser ein Bild, ohne Antwort nach 8 s Fehler mit Hinweis auf render_plan', async () => {
  await api('unsubscribe', { topics: ['project'] });
  const none = await fails('render_3d', { scene: 'Rot' }, /render_plan/);
  assert.match(none, /No LightDeck browser/);
  await api('subscribe', { topics: ['project'] });
  // „Browser“: antwortet auf die Anfrage mit einem PNG (hier das 2D-Bild); prüft die mitgeschickten Werte
  const plan = image(await data('render_plan', { scene: 'Rot' }));
  let seen = null;
  ws.onEvent(async (m) => {
    if (m.event !== 'mcp.snapshot.request' || seen) return;
    seen = m.data;
    await ws.call('mcp.snapshot.reply', { id: 'falsch', png: plan.toString('base64') });   // unbekannte Anfrage: abgelehnt, egal
    await ws.call('mcp.snapshot.reply', { id: m.data.id, png: 'data:image/png;base64,' + plan.toString('base64') });
  });
  const r = await data('render_3d', { scene: 'Rot', camera: 'top' });
  assert.ok(seen, 'Anfrage an die Browser');
  assert.strictEqual(seen.camera, 'top');
  assert.strictEqual(seen.live, false);
  assert.deepStrictEqual(seen.universes['1'].slice(0, 8), [255, 0, 0, 0, 255, 0, 0, 0], 'Werte der Szene, nichts gestartet');
  const img = decodePng(image(r));
  assert.strictEqual(img.width, 1024);
  assert.strictEqual(r.data.camera, 'top');
  assert.ok(ws.events.some((e) => e.event === 'mcp.snapshot.done' && e.data.id === seen.id));
  // kaputtes Bild wird abgelehnt
  const bad = await ws.call('mcp.snapshot.reply', { id: seen.id, png: 'abc' });
  assert.ok(bad.error);
  // niemand antwortet → nach 8 s Fehler
  const t0 = Date.now();
  seen = { skip: true };
  await fails('render_3d', {}, /render_plan/);
  assert.ok(Date.now() - t0 >= 7500, 'Wartezeit ' + (Date.now() - t0));
});

await step('M3: preview_live – Schalter aus → abgelehnt; an → Licht an, Hinweis, stop_preview; nie während ein Lied läuft; endet von selbst', async () => {
  await fails('preview_live', { scene: 'Rot' }, /not allowed/);
  assert.strictEqual((await api('universe.values', { universe: 1 })).values[0], 0);
  await api('mcp.settings.set', { allowPreview: true });
  const p = await data('preview_live', { scene: 'Rot', seconds: 60 });
  assert.strictEqual(p.data.seconds, 60);
  for (let i = 0; i < 20; i++) { await sleep(100); if ((await api('universe.values', { universe: 1 })).values[0] === 255) break; }
  assert.strictEqual((await api('universe.values', { universe: 1 })).values[0], 255, 'echtes Licht an');
  const st = await api('mcp.preview.get');
  assert.ok(st.active && /Rot/.test(st.name) && st.seconds > 50, JSON.stringify(st));
  assert.ok(ws.events.some((e) => e.event === 'mcp.preview' && e.data.active), 'Hinweis an alle Geräte');
  const log = await api('mcp.changes.get');
  const entry = log.entries.find((e) => e.tool === 'preview_live');
  assert.ok(entry && !entry.undoable, 'im Protokoll, nicht rückgängig');
  await data('stop_preview');
  assert.strictEqual((await api('mcp.preview.get')).active, false);
  for (let i = 0; i < 20; i++) { await sleep(100); if ((await api('universe.values', { universe: 1 })).values[0] === 0) break; }
  assert.ok(!(await api('function.list')).find((f) => f.id === 10).running, 'aus');
  // ein Lied läuft live → nie
  const song = (await api('project.extra.get', { key: 'songs' })).value.find((s) => s.title === 'Ansehen Lied');
  await api('function.start', { id: song.chaser });
  await sleep(300);
  await fails('preview_live', { scene: 'Rot' }, /running live/);
  await api('function.stop', { id: song.chaser });
  await sleep(300);
  // Bedienung stoppt (mcp.preview.stop), dann: endet von selbst
  await data('preview_live', { song: 'Ansehen Lied', part: 'Refrain', seconds: 10 });
  const t0 = Date.now();
  let active = true;
  while (active && Date.now() - t0 < 14000) { await sleep(500); active = (await api('mcp.preview.get')).active; }
  assert.ok(!active, 'nach 10 s von selbst aus');
  assert.ok(Date.now() - t0 >= 8500, 'nicht zu früh: ' + (Date.now() - t0));
  assert.ok(ws.events.some((e) => e.event === 'mcp.preview' && !e.data.active && e.data.reason === 'timeout'));
  await data('preview_live', { scene: 'Rot' });
  await api('mcp.preview.stop');
  assert.strictEqual((await api('mcp.preview.get')).active, false);
  await fails('preview_live', {}, /scene/);
});

await step('M3: Aufräumen – Schalter aus, Rolle lesen, Schlüssel widerrufen, aus', async () => {
  await api('mcp.settings.set', { role: 'read', enabled: false, allowPreview: false, allowEditHuman: false });
  await api('mcp.key.revoke');
});

ws.ws.close();
const failed = results.filter((r) => r[0] === '✘');
console.log(`\n${results.length - failed.length}/${results.length} MCP-M3-Tests bestanden`);
process.exit(failed.length ? 1 : 0);
