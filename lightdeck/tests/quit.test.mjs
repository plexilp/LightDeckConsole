// LightDeck Console – Beenden über die API (system.quit, nur Windows): Ereignis an alle, Licht aus, Programm endet. Apache-2.0.
// Läuft in der Windows-CI zuletzt (danach ist der Server weg). Ob der Prozess wirklich endet, prüft der Aufrufer (tasklist).
import WebSocket from 'ws';
import assert from 'node:assert';

const HTTP = (process.env.LDC || 'ws://127.0.0.1:9999').replace(/^ws/, 'http');
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: 'admin', password: ADMIN_PW }) });
assert.strictEqual(r.status, 200, 'Admin-Anmeldung');
const open = (headers) => new Promise((ok, fail) => { const w = new WebSocket(HTTP.replace(/^http/, 'ws') + '/api/v2', { headers }); w.on('open', () => ok(w)); w.on('error', fail); });
const ws = await open({ Cookie: (r.headers.get('set-cookie') || '').split(';')[0] });
const other = await open({});   // zweites Gerät (Gast) sieht das Beenden
const got = { ws: [], other: [] };
let closed = false;
ws.on('message', (m) => got.ws.push(JSON.parse(String(m))));
other.on('message', (m) => got.other.push(JSON.parse(String(m))));
other.on('close', () => { closed = true; });
let n = 0;
const call = (w, method, params = {}) => new Promise((ok) => { const id = ++n; const h = (m) => { const x = JSON.parse(String(m)); if (x.id === id) { w.off('message', h); ok(x); } }; w.on('message', h); w.send(JSON.stringify({ id, method, params })); });
await call(ws, 'subscribe', { topics: ['project'] });
await call(other, 'subscribe', { topics: ['project'] });
assert.strictEqual((await call(ws, 'system.capabilities')).result.canQuit, true, 'canQuit unter Windows');
assert.strictEqual((await call(other, 'system.quit', { lights: 'keep' })).error.code, 'forbidden', 'Gast darf nicht beenden');
const res = await call(ws, 'system.quit', { lights: 'off', fade: 0 });
assert.strictEqual(res.result?.quitting, true, JSON.stringify(res));
for (let i = 0; i < 100 && !closed; i++) await new Promise((t) => setTimeout(t, 100));
assert.ok(got.other.some((x) => x.event === 'system.quit' && x.data.lights === 'off'), 'Ereignis system.quit beim anderen Gerät');
assert.ok(closed, 'Verbindung beendet (Programm zu)');
console.log('✔ Beenden über die API: Ereignis, Verbindung zu');
process.exit(0);
