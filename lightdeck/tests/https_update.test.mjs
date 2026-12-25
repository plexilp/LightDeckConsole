// LightDeck Console – Update-Prüfung über echtes HTTPS (GitHub-Release) und TLS-Diagnose. Apache-2.0.
// Läuft in der Windows-CI gegen die installierte Fassung (ohne LDC_UPDATE_BASE, also gegen github.com).
//   LDC_EXPECT_OPENSSL=1     OpenSSL muss das aktive Backend sein (Hue-Stream braucht DTLS) und openssl.cnf gefunden werden
//   LDC_UPDATE_DIAG_ONLY=1   nur ausgeben, nichts prüfen (ältere installierte Fassung vor dem Update)
//   LDC_EXPECT_TLS_MISSING=1 Gegenprobe ohne Ordner tls\: Fehlertext mit Hinweis und Download-Link (wie Fassungen bis 13.12.2026)
import assert from 'node:assert';

const HTTP = (process.env.LDC || 'ws://127.0.0.1:9999').replace(/^ws/, 'http');
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const MISSING = process.env.LDC_EXPECT_TLS_MISSING === '1';
const sleep = (t) => new Promise((r) => setTimeout(r, t));

const login = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ user: 'admin', password: ADMIN_PW }) });
assert.strictEqual(login.status, 200, 'Admin-Anmeldung');
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const WebSocket = (await import('ws')).default;
const ws = new WebSocket(HTTP.replace(/^http/, 'ws') + '/api/v2', { headers: { Cookie: cookie } });
await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
let n = 0;
const pending = new Map();
ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
const call = (method, params = {}) => new Promise((ok, fail) => {
  const id = ++n;
  const t = setTimeout(() => fail(new Error('keine Antwort auf ' + method)), 20000);
  pending.set(id, (m) => { clearTimeout(t); m.error ? fail(new Error(`${method}: ${m.error.code} ${m.error.message}`)) : ok(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});

let s = await call('system.update.check', { refresh: true });
for (let i = 0; i < 60 && (s.checking || !s.checked); i++) { await sleep(500); s = await call('system.update.check', { refresh: false }); }
console.log('TLS:', JSON.stringify(s.tls));
console.log('Update:', JSON.stringify({ mode: s.mode, channel: s.current?.channel, current: s.current?.commit, latest: s.latest, error: s.error, download: s.download }));
if (process.env.LDC_UPDATE_DIAG_ONLY === '1') { ws.close(); process.exit(0); }
assert.ok(s.checked && !s.checking, 'Prüfung abgeschlossen');
assert.ok(s.tls && Array.isArray(s.tls.backends), 'TLS-Diagnose im Update-Zustand');
if (MISSING) {
  assert.strictEqual(s.tls.ssl, false, 'ohne tls\\ kein TLS');
  assert.match(s.error || '', /TLS-Unterstützung.*von Hand/, 'Hinweis auf den Installer');
  assert.match(s.download || '', /^https:\/\/github\.com\/.+\/LightDeck-Console-Windows\.exe$/, 'Download-Link');
} else {
  assert.strictEqual(s.tls.ssl, true, 'TLS verfügbar: ' + JSON.stringify(s.tls));
  assert.ok(s.tls.backends.includes('schannel') || process.platform !== 'win32', 'Schannel als Rückfall verfügbar');
  if (process.env.LDC_EXPECT_OPENSSL === '1') {
    assert.strictEqual(s.tls.active, 'openssl', 'OpenSSL aktiv (Hue-Stream)');
    assert.match(s.tls.library, /^OpenSSL 3\./, 'OpenSSL 3 geladen');
    assert.strictEqual(s.tls.opensslConf, true, 'openssl.cnf im Programmordner gefunden');
  }
  assert.strictEqual(s.error, null, 'kein Fehler: ' + s.error);
  assert.match(s.latest?.commit || '', /^[0-9a-f]{7,40}$/, 'build.json aus dem Release über HTTPS gelesen');
}
console.log('✔ Update-Prüfung über HTTPS' + (MISSING ? ' (Gegenprobe ohne TLS)' : ''));
ws.close();
