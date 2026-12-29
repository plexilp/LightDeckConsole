// LightDeck Console – eingebautes HTTPS (ohne Caddy): einschalten, CA laden, TLS prüfen (Node tls/https mit der CA als „ca“),
// WebSocket über wss, erneuern (CA bleibt), Schlüssel nie sichtbar, Rollen, feindliche Eingaben, Handshake-Flut, Umleitung.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-HTTPS.md
//   LDC_HTTPS_TEST_PORT   TLS-Port für den Test (Standard 9443)
//   LDC_TLS_DIR_CHECK     Ordner der Schlüssel (~/.qlcplus/lightdeck-tls des Servers) – prüft Dateirechte (POSIX)
import assert from 'node:assert';
import tls from 'node:tls';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import crypto from 'node:crypto';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';

const HTTP = (process.env.LDC || 'ws://127.0.0.1:9999').replace(/^ws/, 'http');
const HTTP_PORT = Number(new URL(HTTP).port || 80);
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const PORT = Number(process.env.LDC_HTTPS_TEST_PORT || 9443);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const ok = (m) => console.log('✔ ' + m);

// ---------------------------------------------------------------- Verbindung (API v2 über WebSocket)
function client(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, opts);
    let n = 0;
    const pending = new Map();
    ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
    ws.on('open', () => resolve({
      ws,
      call: (method, params = {}) => new Promise((res, rej) => {
        const id = ++n;
        const t = setTimeout(() => rej(new Error('keine Antwort auf ' + method)), 30000);
        pending.set(id, (m) => { clearTimeout(t); res(m); });
        ws.send(JSON.stringify({ id, method, params }));
      }),
      close: () => ws.close(),
    }));
    ws.on('error', reject);
    ws.on('unexpected-response', (req, res) => reject(new Error('HTTP ' + res.statusCode)));
  });
}
async function login(base, agentOpts) {
  const body = JSON.stringify({ user: 'admin', password: ADMIN_PW });
  if (!base.startsWith('https')) {
    const r = await fetch(base + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.strictEqual(r.status, 200, 'Admin-Anmeldung');
    return (r.headers.get('set-cookie') || '').split(';')[0];
  }
  const r = await httpsReq(base + '/api/v2/login', { ...agentOpts, method: 'POST', headers: { 'Content-Type': 'application/json' } }, body);
  assert.strictEqual(r.status, 200, 'Admin-Anmeldung über HTTPS');
  assert.match(String(r.headers['set-cookie']), /;\s*Secure/i, 'Cookie über HTTPS mit „Secure“');
  return String(r.headers['set-cookie'] || '').split(';')[0];
}
function httpsReq(url, opts = {}, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { timeout: 8000, ...opts }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung')));
    req.end(body);
  });
}
function tlsConnect(opts) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ port: PORT, timeout: 8000, ...opts }, () => { const r = { authorized: s.authorized, error: s.authorizationError, protocol: s.getProtocol(), cert: s.getPeerCertificate() }; s.end(); resolve(r); });
    s.on('error', reject);
    s.on('timeout', () => s.destroy(new Error('Zeitüberschreitung')));
  });
}

const cookie = await login(HTTP);
const admin = await client(HTTP.replace(/^http/, 'ws') + '/api/v2', { headers: { Cookie: cookie } });
const guest = await client(HTTP.replace(/^http/, 'ws') + '/api/v2');

// ---------------------------------------------------------------- Rollen
for (const [m, p] of [['https.status', {}], ['https.enable', { on: true }], ['https.renew', {}]]) {
  const r = await guest.call(m, p);
  assert.strictEqual(r.error?.code, 'forbidden', `${m} für Gäste gesperrt: ${JSON.stringify(r)}`);
}
ok('Gäste dürfen HTTPS weder sehen noch schalten');

let st = (await admin.call('https.status')).result;
assert.ok(st && typeof st.available === 'boolean', 'https.status');
console.log('Status vorher:', JSON.stringify({ available: st.available, enabled: st.enabled, openssl: st.openssl, reason: st.unavailableReason }));
assert.strictEqual(st.available, true, 'OpenSSL (libcrypto) und TLS verfügbar: ' + st.unavailableReason);

// ---------------------------------------------------------------- feindliche Eingaben
const bad = [{}, { on: 'ja' }, { on: 1 }, { on: true, port: 80 }, { on: true, port: 70000 }, { on: true, port: 1023 }, { on: true, port: 9443.5 },
  { on: true, port: '9443' }, { on: true, port: -1 }, { on: true, port: HTTP_PORT }, { on: true, port: PORT, redirect: 'ja' }, { on: true, port: null }];
for (const p of bad) {
  const r = await admin.call('https.enable', p);
  assert.strictEqual(r.error?.code, 'invalid', 'abgelehnt: ' + JSON.stringify(p) + ' → ' + JSON.stringify(r));
}
assert.strictEqual((await admin.call('https.renew', { ca: 'ja' })).error?.code, 'invalid', 'renew mit falschem Typ');
const pre = await fetch(HTTP + '/zertifikat/ca.crt');
if (!st.enabled) assert.strictEqual(pre.status, 404, 'ohne HTTPS kein Download');
ok('ungültige Ports und Werte werden abgelehnt');

// ---------------------------------------------------------------- einschalten
let r = await admin.call('https.enable', { on: true, port: PORT, redirect: false });
assert.ok(!r.error, 'https.enable: ' + JSON.stringify(r.error));
st = r.result;
assert.strictEqual(st.enabled, true);
assert.strictEqual(st.listening, true, 'TLS-Port offen');
assert.strictEqual(st.port, PORT);
assert.match(st.ca?.fingerprint || '', /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, 'Fingerabdruck SHA-256');
assert.match(st.ca?.name || '', /^LightDeck Console lokale CA \(/, 'Name der CA');
assert.ok(st.cert.dns.includes('localhost') && st.cert.ips.includes('127.0.0.1'), 'localhost und 127.0.0.1 im Zertifikat: ' + JSON.stringify(st.cert));
const days = (new Date(st.cert.notAfter) - Date.now()) / 86400000;
assert.ok(days > 390 && days <= 398, 'Server-Zertifikat ~397 Tage (Apple ≤ 825): ' + days);
const caDays = (new Date(st.ca.notAfter) - Date.now()) / 86400000;
assert.ok(caDays > 3600, 'CA ~10 Jahre: ' + caDays);
ok(`HTTPS eingeschaltet auf Port ${PORT} (OpenSSL ${st.openssl})`);

// ---------------------------------------------------------------- CA laden (HTTP), Seite, Info
const der = Buffer.from(await (await fetch(HTTP + '/zertifikat/ca.crt')).arrayBuffer());
const pemRes = await fetch(HTTP + '/zertifikat/ca.pem');
assert.strictEqual(pemRes.status, 200);
const pem = await pemRes.text();
assert.match(pem, /^-----BEGIN CERTIFICATE-----/);
assert.ok(!/PRIVATE/.test(pem), 'kein Schlüssel im Download');
const x = new crypto.X509Certificate(der);
assert.strictEqual(x.fingerprint256, st.ca.fingerprint, 'DER-Download = Fingerabdruck');
assert.strictEqual(new crypto.X509Certificate(pem).fingerprint256, st.ca.fingerprint, 'PEM-Download = Fingerabdruck');
assert.ok(x.ca, 'CA:TRUE');
const caApi = (await guest.call('https.ca')).result;
assert.strictEqual(caApi.fingerprint, st.ca.fingerprint, 'https.ca (Gast)');
assert.ok(!/PRIVATE/.test(JSON.stringify(caApi)) && !/PRIVATE/.test(JSON.stringify(st)), 'API zeigt keinen Schlüssel');
const mc = await fetch(HTTP + '/zertifikat/ca.mobileconfig');
assert.strictEqual(mc.headers.get('content-type'), 'application/x-apple-aspen-config');
const mcText = await mc.text();
assert.ok(mcText.includes('com.apple.security.root') && mcText.includes(der.toString('base64').slice(0, 40)), 'Profil für iPhone/iPad');
const info = await (await fetch(HTTP + '/zertifikat/info')).json();
assert.strictEqual(info.enabled, true);
assert.strictEqual(info.fingerprint, st.ca.fingerprint);
assert.strictEqual(info.port, PORT);
const page = await fetch(HTTP + '/zertifikat', { redirect: 'manual' });
assert.strictEqual(page.status, 302);
assert.strictEqual(page.headers.get('location'), '/app/zertifikat.html');
assert.strictEqual((await fetch(HTTP + '/app/zertifikat.html')).status, 200, 'Zertifikat-Seite');
for (const p of ['/zertifikat/server.key', '/zertifikat/ca.key', '/zertifikat/../.qlcplus/lightdeck-tls/ca.key', '/app/../lightdeck-tls/ca.key', '/zertifikat/https.json'])
  assert.ok((await fetch(HTTP + p)).status >= 400 || !/PRIVATE/.test(await (await fetch(HTTP + p)).text()), 'kein Schlüssel unter ' + p);
assert.strictEqual((await fetch(HTTP + '/zertifikat/ca.crt', { method: 'POST' })).status, 405);
const rebindInfo = await new Promise((resolve) => {   // fremder Name (DNS-Rebinding): /zertifikat/* antwortet nicht
  const s = net.connect(HTTP_PORT, '127.0.0.1', () => s.write('GET /zertifikat/info HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n'));
  let d = ''; s.on('data', (c) => { d += c; if (d.includes('\r\n\r\n')) { s.destroy(); resolve(d); } }); s.on('error', () => resolve(d)); setTimeout(() => { s.destroy(); resolve(d); }, 5000);
});
assert.match(rebindInfo, /^HTTP\/1\.1 403/, '/zertifikat/info unter fremdem Namen gesperrt');
ok('CA über HTTP geladen (DER, PEM, Profil), Fingerabdruck stimmt, Seite erreichbar');

// ---------------------------------------------------------------- TLS mit der CA prüfen
const t1 = await tlsConnect({ host: '127.0.0.1', ca: pem });
assert.ok(t1.authorized, 'Zertifikat gilt für 127.0.0.1: ' + t1.error);
assert.ok(['TLSv1.2', 'TLSv1.3'].includes(t1.protocol), 'TLS 1.2+');
const t2 = await tlsConnect({ host: '127.0.0.1', servername: 'localhost', ca: pem });
assert.ok(t2.authorized, 'Zertifikat gilt für localhost: ' + t2.error);
assert.strictEqual(tls.checkServerIdentity('localhost', t2.cert), undefined, 'Name localhost');
assert.strictEqual(tls.checkServerIdentity('127.0.0.1', t1.cert), undefined, 'IP 127.0.0.1');
const lanIp = Object.values(os.networkInterfaces()).flat().find((a) => a && !a.internal && a.family === 'IPv4')?.address;
if (lanIp && st.cert.ips.includes(lanIp)) {
  const t3 = await tlsConnect({ host: lanIp, ca: pem });
  assert.ok(t3.authorized, `Zertifikat gilt für ${lanIp}: ` + t3.error);
  assert.strictEqual(tls.checkServerIdentity(lanIp, t3.cert), undefined, 'IP im Netz');
  ok('Zertifikat gilt auch für die Netz-Adresse ' + lanIp);
}
const noCa = await tlsConnect({ host: '127.0.0.1' }).catch((e) => ({ authorized: false, error: e.code }));
assert.strictEqual(noCa.authorized, false, 'ohne CA nicht vertrauenswürdig');
const old = await tlsConnect({ host: '127.0.0.1', ca: pem, maxVersion: 'TLSv1.1', minVersion: 'TLSv1', ciphers: 'DEFAULT@SECLEVEL=0' }).then(() => 'verbunden', (e) => e.code || e.message);
assert.notStrictEqual(old, 'verbunden', 'TLS 1.1 abgelehnt');
const cbc = await tlsConnect({ host: '127.0.0.1', ca: pem, maxVersion: 'TLSv1.2', ciphers: 'ECDHE-ECDSA-AES128-SHA:@SECLEVEL=0' }).then(() => 'verbunden', (e) => e.code || e.message);
assert.notStrictEqual(cbc, 'verbunden', 'TLS 1.2 ohne AEAD (CBC/SHA1) abgelehnt');
const gcm = await tlsConnect({ host: '127.0.0.1', ca: pem, maxVersion: 'TLSv1.2', ciphers: 'ECDHE-ECDSA-AES128-GCM-SHA256' });
assert.ok(gcm.authorized && gcm.protocol === 'TLSv1.2', 'TLS 1.2 mit AES-GCM');
ok(`TLS-Verbindung mit der CA geprüft (127.0.0.1, localhost; ${t1.protocol}); TLS 1.1 abgelehnt (${old})`);

// ---------------------------------------------------------------- HTTPS: Seite, API über wss
const base = `https://localhost:${PORT}`;
const agentOpts = { ca: pem, host: '127.0.0.1', servername: 'localhost', headers: { Host: `localhost:${PORT}` } };
const app = await httpsReq(base + '/app/', agentOpts);
assert.strictEqual(app.status, 200, '/app/ über HTTPS');
assert.match(app.body.toString(), /<html/i);
assert.strictEqual((await httpsReq(base + '/zertifikat/ping', agentOpts)).status, 200, 'Test-Adresse der Seite');
const tlsCookie = await login(base, { ca: pem, host: '127.0.0.1', servername: 'localhost' });
const wss = await client(`wss://localhost:${PORT}/api/v2`, { ca: pem, headers: { Cookie: tlsCookie, Origin: `https://localhost:${PORT}` } });
const viaTls = await wss.call('https.status');
assert.strictEqual(viaTls.result?.port, PORT, 'API-Aufruf über wss: ' + JSON.stringify(viaTls.error));
const info2 = await wss.call('project.info');
assert.ok(!info2.error, 'project.info über wss');
// große Nachricht über TLS: die Frame-Prüfung (4 MB) gilt auch hier
const big = await new Promise((resolve) => {
  wss.ws.on('close', () => resolve('getrennt'));
  wss.ws.send('x'.repeat(5 * 1024 * 1024), (e) => { if (e) resolve('getrennt'); });
  setTimeout(() => resolve('offen'), 8000);
});
assert.strictEqual(big, 'getrennt', 'zu große WebSocket-Nachricht über TLS trennt');
const foreign = await client(`wss://localhost:${PORT}/api/v2`, { ca: pem, headers: { Cookie: tlsCookie, Origin: 'https://evil.example' } }).then(() => 'offen', (e) => e.message);
assert.match(foreign, /403/, 'fremde Herkunft über wss abgelehnt');
const rebind = await client(`wss://localhost:${PORT}/api/v2`, { ca: pem, headers: { Host: `evil.example:${PORT}`, Origin: `https://evil.example:${PORT}` } }).then(() => 'offen', (e) => e.message);
assert.match(rebind, /403/, 'DNS-Rebinding über wss abgelehnt');
ok('Weboberfläche und API v2 über HTTPS/wss (Anmeldung, Aufruf, Größengrenze, Herkunftsprüfung)');

// ---------------------------------------------------------------- erneuern: CA bleibt
const before = t1.cert.fingerprint256;
r = await admin.call('https.renew');
assert.ok(!r.error, 'https.renew: ' + JSON.stringify(r.error));
assert.strictEqual(r.result.ca.fingerprint, st.ca.fingerprint, 'CA unverändert');
const t4 = await tlsConnect({ host: '127.0.0.1', ca: pem });
assert.ok(t4.authorized, 'neues Zertifikat mit alter CA gültig');
assert.notStrictEqual(t4.cert.fingerprint256, before, 'Server-Zertifikat neu ausgestellt');
ok('Zertifikat erneuert, CA blieb gleich');

// ---------------------------------------------------------------- Schlüssel: nicht in Export, Sicherung, Dateirechte
const caKeyHint = pem.split('\n')[3];
for (const [m, p] of [['project.export', {}], ['system.backup', {}]]) {
  const res = await admin.call(m, p);
  assert.ok(!res.error, m + ': ' + JSON.stringify(res.error));
  const s = JSON.stringify(res.result);
  assert.ok(!/PRIVATE KEY/.test(s) && !s.includes('lightdeck-tls') && !s.includes(caKeyHint), m + ' enthält nichts aus lightdeck-tls');
}
const dir = process.env.LDC_TLS_DIR_CHECK;
if (dir) {
  assert.ok(existsSync(join(dir, 'ca.key')) && existsSync(join(dir, 'server.key')), 'Schlüssel liegen in ' + dir);
  if (process.platform !== 'win32') {
    assert.strictEqual(statSync(dir).mode & 0o777, 0o700, 'Ordner 0700');
    for (const f of readdirSync(dir)) assert.strictEqual(statSync(join(dir, f)).mode & 0o777, 0o600, f + ' hat 0600');
  }
  ok('Schlüsseldateien nur für den Besitzer' + (process.platform === 'win32' ? ' (Windows: Benutzerprofil)' : ' (0700/0600)'));
}
ok('Schlüssel weder in Export noch in Sicherung oder API');

// ---------------------------------------------------------------- Handshake-Flut: HTTP bleibt erreichbar
const flood = [];
let closed = 0;
for (let i = 0; i < 60; i++) {
  const s = net.connect(PORT, '127.0.0.1');
  s.on('error', () => {});
  s.on('close', () => closed++);
  if (i % 3 === 0) s.on('connect', () => s.write(Buffer.alloc(300, 0x16)));   // Müll statt ClientHello
  flood.push(s);
}
await sleep(300);
const t0 = Date.now();
const h = await fetch(HTTP + '/app/', { signal: AbortSignal.timeout(5000) });
assert.strictEqual(h.status, 200);
assert.ok(Date.now() - t0 < 3000, 'HTTP antwortet trotz Flut zügig: ' + (Date.now() - t0) + ' ms');
// zu viele gleichzeitige Handshakes: der Rest wird sofort getrennt, hängende nach dem Zeitlimit
for (let i = 0; i < 40 && closed < flood.length; i++) await sleep(500);
assert.strictEqual(closed, flood.length, `alle Flut-Verbindungen getrennt (${closed}/${flood.length})`);
const t5 = await tlsConnect({ host: '127.0.0.1', ca: pem });
assert.ok(t5.authorized, 'nach der Flut wieder TLS');
ok('Handshake-Flut: HTTP blieb erreichbar, Verbindungen begrenzt und getrennt, danach wieder TLS');

// ---------------------------------------------------------------- Umleitung HTTP → HTTPS
r = await admin.call('https.enable', { on: true, port: PORT, redirect: true });
assert.strictEqual(r.result?.redirect, true);
// am Gerät selbst (localhost, Kiosk am Pi) nie umleiten – dessen Browser kennt die CA meist nicht
let rd = await fetch(HTTP + '/app/?x=1', { redirect: 'manual' });
assert.strictEqual(rd.status, 200, 'über localhost keine Umleitung');
if (lanIp) {
  rd = await fetch(`http://${lanIp}:${HTTP_PORT}/app/?x=1`, { redirect: 'manual' });
  assert.strictEqual(rd.status, 302, 'Seitenaufruf über die Netz-Adresse wird umgeleitet');
  assert.strictEqual(rd.headers.get('location'), `https://${lanIp}:${PORT}/app/?x=1`);
} else console.log('  (keine Netz-Adresse: Umleitung selbst nicht prüfbar)');
for (const p of ['/app/zertifikat.html', '/zertifikat/ca.crt', '/zertifikat/info', '/app/js/i18n.js', '/app/lib/qrcode.js'])
  assert.strictEqual((await fetch((lanIp ? `http://${lanIp}:${HTTP_PORT}` : HTTP) + p, { redirect: 'manual' })).status, 200, p + ' bleibt über HTTP erreichbar');
const evil = await new Promise((resolve) => {   // Host-Kopf mit fremdem Namen: keine Umleitung dorthin
  const s = net.connect(HTTP_PORT, '127.0.0.1', () => s.write('GET /app/ HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n'));
  let d = ''; s.on('data', (c) => { d += c; if (d.includes('\r\n\r\n')) { s.destroy(); resolve(d); } }); s.on('end', () => resolve(d)); s.on('error', () => resolve(d)); setTimeout(() => { s.destroy(); resolve(d); }, 5000);
});
assert.match(evil, /^HTTP\/1\.1 403/, 'fremder Host: abgewiesen (DNS-Rebinding), keine Umleitung');
assert.ok(!/Location: https:\/\/evil/i.test(evil), 'keine Umleitung auf fremde Namen');
const wsHttp = await client(HTTP.replace(/^http/, 'ws') + '/api/v2', { headers: { Cookie: cookie } });
assert.ok(!(await wsHttp.call('project.info')).error, 'API über HTTP bleibt (Werkzeuge, Companion)');
wsHttp.close();
r = await admin.call('https.enable', { on: true, redirect: false });
rd = await fetch((lanIp ? `http://${lanIp}:${HTTP_PORT}` : HTTP) + '/app/', { redirect: 'manual' });
assert.strictEqual(rd.status, 200, 'Umleitung wieder aus');
ok('Umleitung nur für Seitenaufrufe; Zertifikat-Seite, CA und API bleiben über HTTP');

// ---------------------------------------------------------------- Port 443: nur mit Berechtigung (sonst klare Meldung)
r = await admin.call('https.enable', { on: true, port: 443 });
if (r.error) {
  assert.strictEqual(r.error.code, 'failed');
  assert.match(r.error.message, /Port 443/, 'Meldung nennt den Port: ' + r.error.message);
  const s2 = (await admin.call('https.status')).result;
  assert.ok(s2.listening && s2.port === PORT, 'alter Port bleibt offen');
  ok('Port 443 ohne Berechtigung: ' + r.error.message);
} else {
  assert.strictEqual(r.result.port, 443);
  r = await admin.call('https.enable', { on: true, port: PORT });
  assert.ok(!r.error && r.result.port === PORT);
  ok('Port 443 darf dieser Prozess öffnen (z. B. root/Windows) – zurück auf ' + PORT);
}

// ---------------------------------------------------------------- ausschalten
// über HTTPS selbst ausschalten: Antwort kommt noch an, danach wird die eigene Verbindung getrennt, der Server läuft weiter
const wss2 = await client(`wss://localhost:${PORT}/api/v2`, { ca: pem, headers: { Cookie: tlsCookie, Origin: `https://localhost:${PORT}` } });
const wssClosed = new Promise((res) => wss2.ws.on('close', res));
r = await wss2.call('https.enable', { on: false });
assert.strictEqual(r.result?.enabled, false, 'Antwort über die eigene TLS-Verbindung: ' + JSON.stringify(r.error));
await Promise.race([wssClosed, sleep(5000).then(() => assert.fail('TLS-Verbindung nach „aus“ nicht getrennt'))]);
assert.strictEqual((await fetch(HTTP + '/app/')).status, 200, 'Server läuft weiter');
r = await admin.call('https.status');
assert.strictEqual(r.result?.listening, false);
const off = await tlsConnect({ host: '127.0.0.1', ca: pem }).then(() => 'verbunden', (e) => e.code || e.message);
assert.notStrictEqual(off, 'verbunden', 'TLS-Port zu');
assert.strictEqual((await fetch(HTTP + '/zertifikat/ca.crt')).status, 404, 'Download nur, solange HTTPS an ist');
assert.strictEqual((await (await fetch(HTTP + '/zertifikat/info')).json()).enabled, false);
ok('HTTPS ausgeschaltet, Port geschlossen');

admin.close(); guest.close(); wss.close();
for (const s of flood) s.destroy();
console.log('✔ eingebautes HTTPS: alle Prüfungen bestanden');
process.exit(0);
