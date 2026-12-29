// Test „offener Zugang“ (Standard einer Neuinstallation ohne LDC_ADMIN_PASSWORD): jeder darf alles,
// bis ein Admin-Passwort gesetzt wird. Gegen einen frisch gestarteten Server ohne Anmeldedatei.
// Aufruf: node auth_open.test.mjs   (LDC=http://127.0.0.1:9999)
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const HTTP = process.env.LDC || 'http://127.0.0.1:9999';
const WSURL = HTTP.replace(/^http/, 'ws') + '/api/v2';
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function client(headers = {}) {
  const ws = new WebSocket(WSURL, { headers: { Origin: HTTP, ...headers } });
  const events = []; const pending = new Map(); let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.event) events.push(msg); });
  const call = (method, params = {}) => new Promise((ok) => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const until = async (pred, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const e = events.find(pred); if (e) return e; await sleep(30); } return null; };
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, until, open, events };
}

let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { failed++; console.log('✘', name, '\n   ', e.message); } };

await step('Neuinstallation: ohne Anmeldung Admin, keine Erstpasswort-Datei nötig', async () => {
  const g = client(); await g.open;
  assert.strictEqual((await g.until((e) => e.event === 'hello')).data.role, 'admin');
  const s = (await g.call('auth.settings.get')).result;
  assert.deepStrictEqual([s.guestRole, s.hasAdmin], ['admin', false]);
  assert.ok((await g.call('scene.create', { name: 'Offen angelegt' })).result, 'darf einrichten');
  // ohne Admin-Konto lässt sich der Zugang nicht einschränken (sonst Aussperrung)
  assert.strictEqual((await g.call('auth.guest.set', { role: 'guest' })).error.code, 'invalid');
  assert.strictEqual((await g.call('auth.guest.set', { enabled: false })).error.code, 'invalid');
  g.ws.close();
});

await step('DNS-Rebinding: fremder Domainname wird abgewiesen, lokale Namen gehen', async () => {
  const port = new URL(HTTP).port;
  const tryWs = (host) => new Promise((ok) => {
    const ws = new WebSocket(WSURL, { headers: { Origin: `http://${host}:${port}`, Host: `${host}:${port}` } });
    ws.on('open', () => { ws.close(); ok('offen'); }); ws.on('unexpected-response', (_q, r) => ok(r.statusCode)); ws.on('error', () => ok('fehler'));
  });
  assert.strictEqual(await tryWs('evil.example.com'), 403, 'fremde Domain');
  for (const h of ['127.0.0.1', 'localhost', 'raspberrypi', 'pult.local', 'licht.fritz.box']) assert.strictEqual(await tryWs(h), 'offen', h);
});

await step('DNS-Rebinding: auch normale Abrufe (Seiten, Medien, alte Oberfläche) nur unter lokalen Namen', async () => {
  const http = require('node:http');
  const u = new URL(HTTP);
  const get = (path, host) => new Promise((ok, fail) => {
    const headers = host === null ? {} : { Host: host };
    const rq = http.request({ hostname: u.hostname, port: u.port, path, method: 'GET', headers, setHost: host !== null }, (r) => {
      let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => ok({ status: r.statusCode, body: b }));
    });
    rq.on('error', fail); rq.end();
  });
  for (const path of ['/app/', '/app/index.html', '/', '/vc.json', '/api/v2/media/x.mp3', '/zertifikat/', '/api/v2/backup']) {
    const r = await get(path, `evil.example.com:${u.port}`);
    assert.strictEqual(r.status, 403, `${path} unter fremdem Namen`);
    assert.ok(r.body.includes('LDC_ALLOWED_HOSTS'), `${path}: Hinweis im Text`);
  }
  assert.strictEqual((await get('/app/', 'evil.example.com')).status, 403, 'ohne Port');
  assert.strictEqual((await get('/app/', `bad host:${u.port}`)).status, 403, 'kaputte Host-Kopfzeile');
  for (const h of [`EVIL.EXAMPLE.COM:${u.port}`, 'evil.com.', 'evil.firma.example.org', 'firma.example', 'x.local.evil.com'])
    assert.strictEqual((await get('/app/', h)).status, 403, h);
  // Punkt am Ende und Freigabe per Endung (LDC_ALLOWED_HOSTS=".firma.example,licht.example.org", siehe test-api.sh/CI)
  const allowed = process.env.LDC_ALLOWED_HOSTS ? [`pult.local.:${u.port}`, `PC.Firma.Example:${u.port}`, 'a.b.firma.example', 'licht.example.org'] : [`pult.local.:${u.port}`];
  for (const h of allowed) assert.strictEqual((await get('/app/', h)).status, 200, h);
  for (const h of [`127.0.0.1:${u.port}`, `localhost:${u.port}`, 'raspberrypi', `pult.local:${u.port}`, `[::1]:${u.port}`])
    assert.strictEqual((await get('/app/', h)).status, 200, h);
  assert.strictEqual((await get('/app/', null)).status, 200, 'ohne Host-Kopfzeile (Werkzeug)');
});

await step('Zugang schützen: Admin-Passwort, anmelden, danach dürfen Gäste nur zusehen', async () => {
  const g = client(); await g.open; await g.until((e) => e.event === 'hello');
  assert.strictEqual((await g.call('auth.users.add', { user: 'admin', password: 'geheim-123', role: 'admin' })).result !== undefined, true);
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HTTP }, body: JSON.stringify({ user: 'admin', password: 'geheim-123' }) });
  assert.strictEqual(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const a = client({ Cookie: cookie }); await a.open;
  assert.strictEqual((await a.until((e) => e.event === 'hello')).data.role, 'admin');
  assert.strictEqual((await a.call('auth.guest.set', { role: 'guest' })).result.guestRole, 'guest');
  assert.ok(await g.until((e) => e.event === 'hello' && e.data.role === 'guest'), 'offener Client wird Zuschauer');
  assert.strictEqual((await g.call('scene.create', { name: 'x' })).error.code, 'forbidden');
  // Neustart-fest: Einstellungen stehen in der Anmeldedatei
  assert.strictEqual((await a.call('auth.settings.get')).result.hasAdmin, true);
  a.ws.close(); g.ws.close();
});

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests „offener Zugang“ ok');
process.exit(failed ? 1 : 0);
