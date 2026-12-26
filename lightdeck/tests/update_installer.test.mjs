// LightDeck Console – Update unter Windows direkt in der App (system.update.run, Modus „installer“). Apache-2.0.
// Läuft in der Windows-CI gegen die installierte Fassung, gestartet mit LDC_UPDATE_TEST=1 und
// LDC_UPDATE_BASE = LDC_UPDATE_TEST_BASE = http://127.0.0.1:<LDC_UPDATE_TEST_PORT> (Test-Release statt GitHub).
// Der Aufrufer hat die installierte build.json auf eine alte Fassung gestellt; das Test-Release bietet den frisch gebauten
// Installer (LDC_INSTALLER) an. Ablauf:
//   1. falsche Prüfsumme → Datei verworfen, nichts installiert, klare Fehlermeldung, LightDeck läuft weiter
//   2. richtige Prüfsumme → Fortschritt (Laden, Prüfen, Installieren), LightDeck startet neu, system.info.build = LDC_EXPECT_BUILD
import WebSocket from 'ws';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const HTTP = (process.env.LDC || 'ws://127.0.0.1:9999').replace(/^ws/, 'http');
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const PORT = Number(process.env.LDC_UPDATE_TEST_PORT || 9988);
const EXE = process.env.LDC_INSTALLER, EXPECT = process.env.LDC_EXPECT_BUILD;
assert.ok(EXE && fs.existsSync(EXE) && EXPECT, 'LDC_INSTALLER und LDC_EXPECT_BUILD angeben');
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const exe = fs.readFileSync(EXE);
const goodSha = crypto.createHash('sha256').update(exe).digest('hex');
let sha = crypto.createHash('sha256').update('etwas anderes').digest('hex');
const hits = { exe: 0, sha: 0 };

const NAME = 'LightDeck-Console-Windows.exe';
const srv = http.createServer((req, res) => {
  console.log('  Test-Release:', req.method, req.url);
  if (req.url === '/entwicklungsstand/build.json') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ commit: EXPECT, date: new Date().toISOString(), channel: 'entwicklungsstand', changes: [] })); return; }
  if (req.url === `/entwicklungsstand/${NAME}.sha256`) { hits.sha++; res.end(`${sha}  ${NAME}\n`); return; }
  if (req.url === `/entwicklungsstand/${NAME}`) { hits.exe++; res.setHeader('Content-Length', exe.length); res.end(exe); return; }
  res.statusCode = 404; res.end();
});
await new Promise((r) => srv.listen(PORT, '127.0.0.1', r));

async function connect() {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: 'admin', password: ADMIN_PW }) });
  assert.strictEqual(r.status, 200, 'Admin-Anmeldung');
  const ws = new WebSocket(HTTP.replace(/^http/, 'ws') + '/api/v2', { headers: { Cookie: (r.headers.get('set-cookie') || '').split(';')[0] } });
  await new Promise((ok, fail) => { ws.on('open', ok); ws.on('error', fail); });
  const c = { ws, events: [], closed: false, n: 0, pending: new Map() };
  ws.on('message', (m) => { const x = JSON.parse(String(m)); if (x.id && c.pending.has(x.id)) { c.pending.get(x.id)(x); c.pending.delete(x.id); } else if (x.event) c.events.push(x); });
  ws.on('close', () => { c.closed = true; });
  ws.on('error', () => {});
  c.call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++c.n, t = setTimeout(() => fail(new Error('keine Antwort auf ' + method)), 20000);
    c.pending.set(id, (x) => { clearTimeout(t); ok(x); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await c.call('subscribe', { topics: ['project'] });
  return c;
}
const until = async (c, pred, ms) => { for (let i = 0; i < ms / 100; i++) { const e = c.events.find(pred); if (e) return e; await sleep(100); } return null; };
const updateDirs = () => fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('lightdeck-update-'));

try {
  let a = await connect();
  const oldBuild = (await a.call('system.info')).result.build;
  assert.notStrictEqual(oldBuild, EXPECT, 'installierte Fassung vorher auf „alt“ gestellt');
  // Prüfung gegen das Test-Release: neue Fassung verfügbar, Modus „installer“, Link zum Installer als Rückfall
  let s = (await a.call('system.update.check', { refresh: true })).result;
  for (let i = 0; i < 60 && (s.checking || !s.latest); i++) { await sleep(250); s = (await a.call('system.update.check')).result; }
  console.log('Update:', JSON.stringify({ mode: s.mode, available: s.available, latest: s.latest, error: s.error, download: s.download }));
  assert.strictEqual(s.mode, 'installer', 'Windows aktualisiert direkt');
  assert.strictEqual(s.available, true, 'neue Fassung angeboten');
  assert.match(s.download || '', /^https:\/\/github\.com\/plexilp\/LightDeckConsole\/releases\/download\/entwicklungsstand\/LightDeck-Console-Windows\.exe$/, 'Download von Hand bleibt');

  // 1. falsche Prüfsumme
  a.events.length = 0;
  const r1 = await a.call('system.update.run');
  assert.strictEqual(r1.result?.running, true, JSON.stringify(r1));
  assert.strictEqual((await a.call('system.update.run')).error?.code, 'running', 'nicht doppelt');
  const failed = await until(a, (e) => e.event === 'system.update' && e.data.error, 120000);
  assert.ok(failed, 'Fehler gemeldet');
  console.log('Fehler (falsche Prüfsumme):', failed.data.error);
  assert.match(failed.data.error, /Prüfsumme des Installers stimmt nicht.*nichts installiert/);
  assert.strictEqual(failed.data.running, false, 'darf erneut versuchen');
  assert.ok(!failed.data.progress, 'kein Fortschritt mehr');
  assert.ok(a.events.some((e) => e.data?.progress?.phase === 'download'), 'Fortschritt „Laden“ gemeldet');
  assert.ok(a.events.some((e) => e.data?.progress?.phase === 'verify'), 'Fortschritt „Prüfen“ gemeldet');
  assert.ok(!a.events.some((e) => e.data?.progress?.phase === 'install'), 'nicht gestartet');
  assert.deepStrictEqual([hits.sha, hits.exe], [1, 1], 'Prüfsumme und Installer geladen');
  for (const d of updateDirs()) assert.ok(!fs.existsSync(path.join(os.tmpdir(), d, NAME)), 'verworfene Datei gelöscht: ' + d);
  await sleep(3000);
  assert.ok(!a.closed, 'LightDeck läuft weiter');
  assert.strictEqual((await a.call('system.info')).result.build, oldBuild, 'nichts installiert');
  console.log('✔ falsche Prüfsumme: verworfen, nichts installiert');

  // 2. richtige Prüfsumme: Installer läuft still, LightDeck startet neu
  sha = goodSha;
  a.events.length = 0;
  assert.strictEqual((await a.call('system.update.run')).result?.running, true);
  const phases = [];
  for (let i = 0; i < 1200 && !a.closed; i++) {
    for (const e of a.events.splice(0)) {
      if (e.event !== 'system.update') continue;
      assert.ok(!e.data.error, 'kein Fehler: ' + e.data.error);
      const p = e.data.progress?.phase;
      if (p && phases.at(-1) !== p) phases.push(p);
    }
    await sleep(100);
  }
  console.log('Phasen:', phases.join(' → '));
  assert.deepStrictEqual(phases, ['download', 'verify', 'install'], 'Fortschritt vollständig');
  assert.ok(a.closed, 'alte Fassung vom Installer beendet');
  let build = null;
  for (let i = 0; i < 180 && build !== EXPECT; i++) {
    await sleep(1000);
    try { const b = await connect(); build = (await b.call('system.info')).result.build; b.ws.close(); } catch { /* startet noch */ }
  }
  console.log('laufende Fassung nach dem Update:', build);
  assert.strictEqual(build, EXPECT, 'neue Fassung läuft (system.info.build)');
  console.log('✔ Update über die App: geladen, geprüft, still installiert, neu gestartet');
} finally { srv.close(); }
process.exit(0);
