// Gegenprobe der MCP-Schnittstelle mit dem offiziellen SDK-Client (@modelcontextprotocol/sdk, StreamableHTTPClientTransport).
// Das SDK ist keine Abhängigkeit des Projekts: es wird bei Bedarf in einen eigenen Ordner außerhalb des Repos geladen.
//   LDC_MCP_KEY=ldc_… node lightdeck/dev/mcp-sdk-check.mjs [http://127.0.0.1:9999/mcp]
//   ohne LDC_MCP_KEY: meldet sich mit LDC_ADMIN_PASSWORD an, schaltet MCP ein (Rolle „vorbereiten“), erzeugt einen Schlüssel,
//   probiert ein Schreib-Werkzeug (create_scene, danach über das Protokoll zurückgenommen) und widerruft den Schlüssel am Ende.
// Neue Datei für LightDeck Console (Apache-2.0).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const URL_MCP = process.argv[2] || 'http://127.0.0.1:9999/mcp';
const SDK_DIR = process.env.LDC_MCP_SDK_DIR || '/tmp/ldc-mcp-sdk';
if (!existsSync(join(SDK_DIR, 'node_modules/@modelcontextprotocol/sdk'))) {
  mkdirSync(SDK_DIR, { recursive: true });
  console.log('lade @modelcontextprotocol/sdk nach', SDK_DIR);
  execFileSync('npm', ['install', '--prefix', SDK_DIR, '--no-audit', '--no-fund', '@modelcontextprotocol/sdk'], { stdio: 'inherit' });
}
const sdk = (p) => import(pathToFileURL(join(SDK_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm', p)).href);
const { Client } = await sdk('client/index.js');
const { StreamableHTTPClientTransport } = await sdk('client/streamableHttp.js');

// Schlüssel besorgen (über API v2 als Admin), wenn keiner angegeben ist
let key = process.env.LDC_MCP_KEY, cleanup = null, apiCall = null;
if (!key) {
  const base = new URL(URL_MCP);
  const login = await fetch(new URL('/api/v2/login', base), { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: 'admin', password: process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin' }) });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  const { default: WebSocket } = await import(pathToFileURL(join(process.cwd(), 'lightdeck/tests/node_modules/ws/wrapper.mjs')).href);
  const ws = new WebSocket(`ws://${base.host}/api/v2`, { headers: { Cookie: cookie } });
  await new Promise((ok, fail) => { ws.on('open', ok); ws.on('error', fail); });
  let n = 0;
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const on = (m) => { const msg = JSON.parse(String(m)); if (msg.id !== id) return; ws.off('message', on); msg.error ? fail(new Error(msg.error.message)) : ok(msg.result); };
    ws.on('message', on);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const before = await call('mcp.settings.get');
  await call('mcp.settings.set', { enabled: true, role: 'prepare' });
  key = (await call('mcp.key.create')).key;
  apiCall = call;
  cleanup = async () => { await call('mcp.key.revoke'); await call('mcp.settings.set', { enabled: before.enabled, role: before.role }); ws.close(); };
}

const client = new Client({ name: 'ldc-sdk-check', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL(URL_MCP), { requestInit: { headers: { Authorization: 'Bearer ' + key } } });
let ok = true;
try {
  await client.connect(transport);
  const info = client.getServerVersion();
  console.log('verbunden:', info.name, info.version, '· Protokoll', transport.protocolVersion ?? '(Standard)', '· Sitzung', transport.sessionId);
  console.log('Hinweise (instructions):', (client.getInstructions() || '').split('\n')[0]);
  const { tools } = await client.listTools();
  console.log(`${tools.length} Werkzeuge:`, tools.map((t) => t.name).join(', '));
  for (const name of ['get_overview', 'list_groups', 'list_functions', 'get_live_output']) {
    const r = await client.callTool({ name, arguments: {} });
    if (r.isError) { ok = false; console.log('✘', name, r.content[0].text); continue; }
    console.log('✔', name, JSON.stringify(r.structuredContent).length, 'Zeichen');
  }
  const fns = (await client.callTool({ name: 'list_functions', arguments: { type: 'Scene' } })).structuredContent;
  const scene = fns.functions[0];
  if (scene) {
    const r = await client.callTool({ name: 'get_scene', arguments: { id: scene.id } });
    console.log(r.isError ? '✘' : '✔', 'get_scene', scene.name, JSON.stringify(r.structuredContent?.groups ?? r.content[0].text).slice(0, 200));
    ok = ok && !r.isError;
  }
  // Bild-Werkzeug (Stufe M3): 2D-Grundriss als MCP-Bild-Inhalt (image/png) + Text
  if (tools.some((t) => t.name === 'render_plan')) {
    const r = await client.callTool({ name: 'render_plan', arguments: scene ? { scene: scene.id } : {} });
    const img = r.content?.find((c) => c.type === 'image');
    const png = img ? Buffer.from(img.data, 'base64') : Buffer.alloc(0);
    const good = !r.isError && img?.mimeType === 'image/png' && png.subarray(1, 4).toString() === 'PNG';
    console.log(good ? '✔' : '✘', 'render_plan', good ? `${png.readUInt32BE(16)}×${png.readUInt32BE(20)} px, ${png.length} Bytes` : (r.content?.[0]?.text || 'kein Bild'));
    ok = ok && good;
    const d = await client.callTool({ name: 'describe_look', arguments: scene ? { scene: scene.id } : {} });
    console.log(d.isError ? '✘' : '✔', 'describe_look', (d.structuredContent?.description || d.content[0].text).slice(0, 160));
    ok = ok && !d.isError;
  }
  // Schreib-Werkzeug (nur mit Rolle „vorbereiten“): Szene je Gruppe anlegen, im Protokoll wieder zurücknehmen
  if (apiCall && tools.some((t) => t.name === 'create_scene')) {
    const groups = (await client.callTool({ name: 'list_groups', arguments: {} })).structuredContent.groups || [];
    const fixtures = (await client.callTool({ name: 'list_fixtures', arguments: {} })).structuredContent.fixtures || [];
    const args = { name: 'SDK-Probe ' + Date.now().toString(36), folder: 'Test' };
    if (groups[0]) args.groups = [{ group: groups[0].name, color: '#ffa040', intensity: 60 }];
    else if (fixtures[0]) args.fixtures = [{ fixture: fixtures[0].id, intensity: 60 }];
    if (args.groups || args.fixtures) {
      const r = await client.callTool({ name: 'create_scene', arguments: args });
      const c = r.structuredContent;
      console.log(r.isError ? '✘' : '✔', 'create_scene', r.isError ? r.content[0].text : `${c.created.name} (id ${c.created.id}), Warnungen: ${c.warnings.length}, Protokoll-Eintrag ${c.change}`);
      ok = ok && !r.isError;
      if (!r.isError) { const u = await apiCall('mcp.changes.undo', { id: c.change }); console.log('✔ zurückgenommen:', u.summary); }
    } else console.log('– keine Lampen im Projekt, Schreib-Werkzeug übersprungen');
  }
  const { resources } = await client.listResources();
  const { prompts } = await client.listPrompts();
  console.log('Ressourcen:', resources.map((r) => r.uri).join(', '), '· Vorlagen:', prompts.map((p) => p.name).join(', '));
  await client.ping();
  await transport.terminateSession();
  await client.close();
} catch (e) {
  ok = false;
  console.log('✘ Fehler:', e.message);
}
if (cleanup) await cleanup();
console.log(ok ? 'SDK-Gegenprobe bestanden' : 'SDK-Gegenprobe fehlgeschlagen');
process.exit(ok ? 0 : 1);
