// API-Test Paket 3: Bediener-Modus (Freigaben im Projekt, Prüfung im Server) und Redner-Fernbedienung (Link + PIN, nur Weiter/Zurück).
//   LDC_ADMIN_PASSWORD=… node lightdeck/tests/operator_remote.test.mjs   (LDC=http://127.0.0.1:9999)
// Räumt hinterher auf (Bediener-Modus aus, Fernbedienungen, Funktionen und Bediener-PIN entfernt), damit api_v2.test.mjs danach unverändert läuft.
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const HTTP = process.env.LDC || 'http://127.0.0.1:9999';
const WSURL = HTTP.replace(/^http/, 'ws') + '/api/v2';
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function client(headers = {}) {
  const ws = new WebSocket(WSURL, { headers: { Origin: HTTP, ...headers } });
  const events = []; const pending = new Map(); let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.event) events.push(msg); });
  const call = (method, params = {}) => new Promise((ok) => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const ok = async (method, params) => { const r = await call(method, params); if (r.error) throw new Error(`${method}: ${r.error.code} ${r.error.message}`); return r.result; };
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('unexpected-response', (_q, res) => j(new Error('HTTP ' + res.statusCode))); ws.on('error', j); });
  return { ws, call, ok, open, events };
}
async function login(body) {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HTTP }, body: JSON.stringify(body) });
  assert.strictEqual(r.status, 200, 'Anmeldung ' + JSON.stringify(Object.keys(body)));
  return r.headers.get('set-cookie').split(';')[0];
}
async function remote(path, { body, session, origin } = {}) {
  const r = await fetch(HTTP + '/api/v2/remote/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: 'Bearer ' + session } : {}), ...(origin ? { Origin: origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = {}; try { data = await r.json(); } catch { /* leer */ }
  return { status: r.status, data, retry: r.headers.get('retry-after') };
}

let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { failed++; console.log('✘', name, '\n   ', e.stack || e.message); } };

const admin = client({ Cookie: await login({ user: 'admin', password: ADMIN_PW }) });
await admin.open;
const pinWasSet = (await admin.ok('auth.settings.get')).pins.operator;
const OP_PIN = '8642';
await admin.ok('auth.pin.set', { role: 'operator', pin: OP_PIN });
// Funktionen: zwei Szenen (eine frei, eine nicht), zwei Abläufe (einer frei)
const scFree = await admin.ok('scene.create', { name: 'P3 frei' });
const scLocked = await admin.ok('scene.create', { name: 'P3 gesperrt' });
const cueFree = await admin.ok('chaser.create', { name: 'P3 Ablauf frei', steps: [{ function: scFree.id, note: 'Begrüßung\nLicht warm' }, { function: scLocked.id, note: 'Predigt' }, { function: scFree.id, note: 'Segen' }] });
const cueOther = await admin.ok('chaser.create', { name: 'P3 Ablauf anders', steps: [{ function: scFree.id }, { function: scLocked.id }] });
const created = [scFree.id, scLocked.id, cueFree.id, cueOther.id];
await admin.ok('project.extra.set', { key: 'operatorMode', value: { enabled: true, functions: [scFree.id, cueFree.id] } });

const op = client({ Cookie: await login({ pin: OP_PIN }) });
await op.open;

await step('Bediener-Modus: Bediener startet nur freigegebene Funktionen, Abläufe nur freigegeben', async () => {
  assert.ok((await op.ok('function.start', { id: scFree.id })), 'freigegebene Szene');
  await op.ok('function.stop', { id: scFree.id });
  const r = await op.call('function.start', { id: scLocked.id });
  assert.strictEqual(r.error?.code, 'forbidden', 'nicht freigegebene Szene');
  assert.match(r.error.message, /Bediener-Modus/);
  assert.strictEqual((await op.call('function.toggle', { id: cueOther.id })).error?.code, 'forbidden', 'nicht freigegebener Ablauf per toggle');
  assert.strictEqual((await op.call('cue.go', { id: cueOther.id })).error?.code, 'forbidden', 'cue.go auf fremdem Ablauf');
  assert.strictEqual((await op.call('cue.go', { id: String(cueFree.id) })).error?.code, 'forbidden', 'ID als Text wird nicht angenommen');
  const g = await op.ok('cue.go', { id: cueFree.id });
  assert.strictEqual(g.step, 0);
  await op.ok('cue.stop', { id: cueFree.id });
  await sleep(400);   // Stopp wirkt im nächsten Takt der Engine
  // Blackout, Alles aus, lesen
  await op.ok('engine.blackout.set', { on: true }); await op.ok('engine.blackout.set', { on: false });
  await op.ok('function.stopAll', {}); await op.ok('engine.releaseAll', {});
  assert.ok(Array.isArray(await op.ok('function.list')));
});

await step('Bediener-Modus: Bediener kann nichts einrichten und keine anderen Bedien-Befehle', async () => {
  for (const [m, p] of [['scene.create', { name: 'x' }], ['project.extra.set', { key: 'operatorMode', value: { enabled: false } }], ['engine.level.set', { key: 'x', value: 10 }],
    ['engine.override.set', { key: 'quick-x', values: [] }], ['function.intensity.set', { id: scFree.id, value: 0.5 }], ['song.next', {}], ['fixture.identify', { id: 0 }],
    ['remote.create', { name: 'x', chaser: cueFree.id }], ['remote.list', {}], ['project.save', {}]]) {
    assert.strictEqual((await op.call(m, p)).error?.code, 'forbidden', m);
  }
  // alte Oberfläche / API v1: im Bediener-Modus für Bediener gesperrt
  const v1 = await fetch(HTTP + '/', { headers: { Authorization: 'Basic ' + Buffer.from('pin:' + OP_PIN).toString('base64') } });
  assert.strictEqual(v1.status, 401, 'alte Oberfläche');
});

await step('Bediener-Modus aus: Bediener darf wieder wie bisher', async () => {
  await admin.ok('project.extra.set', { key: 'operatorMode', value: { enabled: false, functions: [scFree.id, cueFree.id] } });
  await op.ok('function.start', { id: scLocked.id });
  await op.ok('function.stop', { id: scLocked.id });
  await admin.ok('project.extra.set', { key: 'operatorMode', value: { enabled: true, functions: [scFree.id, cueFree.id] } });
});

// ---------------------------------------------------------------- Redner-Fernbedienung
let rem, token, pin;
await step('Fernbedienung anlegen (ab Techniker): Link und PIN nur einmal, Liste ohne Geheimnisse', async () => {
  rem = await admin.ok('remote.create', { name: 'Pastor', chaser: cueFree.id, expiresSec: 3600 });
  token = rem.token; pin = rem.pin;
  assert.match(token, /^[A-Za-z0-9_-]{40,}$/);
  assert.match(pin, /^[0-9]{4}$/);
  const list = (await admin.ok('remote.list')).remotes;
  const me = list.find((x) => x.id === rem.id);
  assert.ok(me && me.valid && me.chaserName === 'P3 Ablauf frei');
  assert.ok(!JSON.stringify(list).includes(token) && !('pin' in me) && !('tokenHash' in me), 'keine Geheimnisse in remote.list');
  assert.strictEqual((await admin.call('remote.create', { name: 'x', chaser: cueFree.id, pin: '12' })).error?.code, 'invalid', 'PIN zu kurz');
  assert.strictEqual((await admin.call('remote.create', { name: 'x', chaser: scFree.id })).error?.code, 'invalid', 'Szene statt Ablauf');
});

let session;
await step('Fernbedienung: Token + PIN dürfen nur Weiter/Zurück in ihrem Ablauf', async () => {
  const l = await remote('login', { body: { token, pin } });
  assert.strictEqual(l.status, 200, JSON.stringify(l.data));
  session = l.data.session;
  assert.ok(session && l.data.cue === 'P3 Ablauf frei' && l.data.count === 3);
  const g1 = await remote('go', { body: {}, session });
  assert.strictEqual(g1.status, 200); assert.strictEqual(g1.data.step, 0); assert.strictEqual(g1.data.current.note, 'Begrüßung\nLicht warm');
  await sleep(150);
  const g2 = await remote('go', { body: {}, session });
  assert.strictEqual(g2.data.step, 1); assert.strictEqual(g2.data.next.index, 2);
  await sleep(150);
  const b = await remote('back', { body: {}, session });
  assert.strictEqual(b.data.step, 0, JSON.stringify([g1.data.step, g2.data.step, b.data]));
  await sleep(200);
  const st = await remote('state', { session });
  assert.strictEqual(st.status, 200); assert.ok(st.data.running); assert.strictEqual(st.data.step, 0);
  // die Sitzung ist keine Anmeldung: kein WebSocket mit Rechten, keine anderen Wege
  const w = client({ Authorization: 'Bearer ' + session }); await w.open;
  const hello = await new Promise((r) => { const t0 = Date.now(); const it = setInterval(() => { const e = w.events.find((x) => x.event === 'hello'); if (e || Date.now() - t0 > 3000) { clearInterval(it); r(e); } }, 30); });
  assert.notStrictEqual(hello?.data?.role, 'operator'); assert.notStrictEqual(hello?.data?.role, 'admin');
  assert.strictEqual((await w.call('function.start', { id: scFree.id })).error?.code, 'forbidden', 'WebSocket mit Sitzung der Fernbedienung');
  assert.strictEqual((await w.call('cue.go', { id: cueOther.id })).error?.code, 'forbidden');
  w.ws.close();
  const v1 = await fetch(HTTP + '/api/v2/backup', { headers: { Authorization: 'Bearer ' + session } });
  assert.ok(v1.status === 401 || v1.status === 403, 'Sicherung mit Sitzung: ' + v1.status);
  for (const p of ['list', 'start', 'goto', 'cue.go', 'go/x']) assert.strictEqual((await remote(p, { body: { id: cueOther.id }, session })).status, 404, p);
  // Parameter werden nicht beachtet: go mit fremder ID schaltet trotzdem nur den eigenen Ablauf
  const before = (await admin.ok('cue.get', { id: cueOther.id })).running;
  await remote('go', { body: { id: cueOther.id, chaser: cueOther.id }, session });
  await sleep(150);
  assert.strictEqual((await admin.ok('cue.get', { id: cueOther.id })).running, before, 'anderer Ablauf unverändert');
  assert.strictEqual((await remote('state', { session: 'falsch' })).status, 401);
  assert.strictEqual((await remote('go', { body: {} })).status, 401, 'ohne Sitzung');
  assert.strictEqual((await remote('go', { body: {}, session, origin: 'http://evil.example.com' })).status, 403, 'fremde Herkunft');
  assert.strictEqual((await remote('state', { body: {}, session })).status, 405, 'state nur GET');
  await admin.ok('cue.stop', { id: cueFree.id });
  // Protokoll
  const log = (await admin.ok('system.log', { limit: 50 })).entries;
  assert.ok(log.some((e) => e.action === 'cue.go' && /Redner: Pastor/.test(e.user)), 'Protokoll: Weiter durch den Redner');
  assert.ok(log.some((e) => e.action === 'remote.login' && /Redner: Pastor/.test(e.user)), 'Protokoll: Anmeldung');
});

await step('Neu erzeugen: alter Link und alte Sitzung gelten nicht mehr', async () => {
  const fresh = await admin.ok('remote.regenerate', { id: rem.id, pin: '24680' });
  assert.notStrictEqual(fresh.token, token); assert.strictEqual(fresh.pin, '24680');
  assert.strictEqual((await remote('state', { session })).status, 401, 'alte Sitzung');
  assert.strictEqual((await remote('login', { body: { token, pin } })).status, 404, 'alter Link');
  const l = await remote('login', { body: { token: fresh.token, pin: '24680' } });
  assert.strictEqual(l.status, 200);
  token = fresh.token; pin = '24680'; session = l.data.session;
});

await step('Abgelaufener Link geht nicht', async () => {
  const r = await admin.ok('remote.create', { name: 'Kurz', chaser: cueFree.id, expiresSec: 1, pin: '1357' });
  const l = await remote('login', { body: { token: r.token, pin: '1357' } });
  assert.strictEqual(l.status, 200);
  await sleep(1600);
  assert.strictEqual((await remote('login', { body: { token: r.token, pin: '1357' } })).status, 410, 'Anmeldung nach Ablauf');
  assert.strictEqual((await remote('go', { body: {}, session: l.data.session })).status, 410, 'Sitzung nach Ablauf');
  assert.ok((await admin.ok('remote.list')).remotes.find((x) => x.id === r.id).expired);
  await admin.ok('remote.delete', { id: r.id });
});

await step('Falsche PIN: nach 5 Versuchen je Minute gesperrt (429), auch die richtige', async () => {
  const r = await admin.ok('remote.create', { name: 'Raten', chaser: cueFree.id, pin: '9753' });
  for (let i = 0; i < 4; i++) assert.strictEqual((await remote('login', { body: { token: r.token, pin: '000' + i } })).status, 401, 'Versuch ' + (i + 1));
  const fifth = await remote('login', { body: { token: r.token, pin: '0004' } });
  assert.strictEqual(fifth.status, 429, '5. Versuch');
  assert.ok(Number(fifth.retry) >= 30, 'Retry-After');
  assert.strictEqual((await remote('login', { body: { token: r.token, pin: '9753' } })).status, 429, 'richtige PIN während der Sperre');
  // andere Fernbedienung (eigener Zähler) und bestehende Sitzungen bleiben nutzbar
  assert.strictEqual((await remote('state', { session })).status, 200);
  const log = (await admin.ok('system.log', { limit: 50 })).entries;
  const wrong = log.filter((e) => e.action === 'remote.login' && e.error === 'PIN falsch' && /Raten/.test(e.user)).reduce((n, e) => n + (e.count || 1), 0);
  assert.ok(wrong >= 5, 'Fehlversuche im Protokoll: ' + wrong);
  await admin.ok('remote.delete', { id: r.id });
});

await step('Löschen beendet die Sitzung', async () => {
  await admin.ok('remote.delete', { id: rem.id });
  assert.strictEqual((await remote('state', { session })).status, 401);
  assert.ok(!(await admin.ok('remote.list')).remotes.some((x) => x.id === rem.id));
});

// aufräumen
await admin.ok('project.extra.set', { key: 'operatorMode', value: null });
for (const id of created.reverse()) await admin.call('function.delete', { id });
if (!pinWasSet) await admin.ok('auth.pin.set', { role: 'operator', pin: null });
op.ws.close(); admin.ws.close();
console.log(failed ? `${failed} Test(s) fehlgeschlagen` : 'Bediener-Modus und Redner-Fernbedienung: alles in Ordnung');
process.exit(failed ? 1 : 0);
