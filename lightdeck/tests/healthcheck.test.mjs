// Offline-Test (Node, ohne Server): Gesundheits-Check „Bereit für die Veranstaltung?“ (web/js/core/healthcheck.js) –
// sauberes Projekt = bereit, Überschneidung und Kanäle über 512, Universe ohne Ausgang, Ausgang pausiert, Gerätetyp fehlt,
// ungespeichert, Sicherung alt, Zertifikat, Akku, Uhrzeit, Verbindung; Sprungziele und Reihenfolge nach Schwere.
//   node lightdeck/tests/healthcheck.test.mjs
import assert from 'node:assert';
import { evaluateHealth, summarize, addressProblems, serverEpoch, LIMITS } from '../web/js/core/healthcheck.js';

const NOW = Date.UTC(2026, 11, 28, 18, 0, 0);
const fx = (id, name, universe, address, channels, extra = {}) => ({ id, name, manufacturer: 'Eurolite', model: 'LED PAR', universe, address, channels, pool: false, ...extra });
const clean = () => ({
  now: NOW,
  conn: { connected: true, rtt: 40, drops: 0 },
  fixtures: [fx(0, 'PAR 1', 1, 1, 8), fx(1, 'PAR 2', 1, 9, 8)],
  pool: null,
  io: [{ universe: 1, outputs: 1, names: ['DMX USB Pro'], held: [] }],
  warnings: [],
  engine: { blackout: false, grandMaster: 255 },
  project: { named: true, modified: false, autosaveMode: 'change', loadErrors: '' },
  backups: { enabled: true, backups: [{ created: new Date(NOW - 86400000).toISOString() }] },
  smart: 'none',
  battery: { level: 0.9, charging: false },
  wake: { supported: true, on: true },
  serverTime: { local: '2026-12-28T19:00:10', utcOffset: 3600 }, serverTimeAt: NOW,
});
const ids = (r) => r.issues.map((i) => i.id);

// sauberes Projekt: bereit, nichts zu tun, viele bestandene Prüfungen
{
  const r = evaluateHealth(clean());
  assert.deepStrictEqual(r.issues, [], JSON.stringify(r.issues));
  assert.ok(summarize(r).ready);
  for (const id of ['conn.ok', 'fx.addr', 'fx.types', 'out.ok', 'proj.saved', 'proj.autosave', 'backup.ok', 'dev.batteryok', 'dev.wakeok', 'dev.clockok']) assert.ok(r.passed.some((p) => p.id === id), id);
}

// Adressen: Überschneidung (mit Sprung zur Lampe), über 512; Vorrat zählt nicht
{
  const d = clean();
  d.fixtures = [fx(0, 'A', 1, 1, 8), fx(1, 'B', 1, 5, 8), fx(2, 'C', 1, 510, 8), fx(3, 'D', 2, 1, 8), fx(4, 'Vorrat', 3, 1, 8, { pool: true }), fx(5, 'V2', 3, 3, 8)];
  d.pool = 3;
  d.io.push({ universe: 2, outputs: 1, names: ['ArtNet'], held: [] });
  const r = evaluateHealth(d);
  const ov = r.issues.filter((i) => i.id === 'fx.overlap');
  assert.strictEqual(ov.length, 1);
  assert.deepStrictEqual(ov[0].vars, { a: 'A', b: 'B', u: 1, addr: 5 });
  assert.deepStrictEqual(ov[0].go, { fixture: 1 });
  assert.strictEqual(ov[0].sev, 'error');
  const o5 = r.issues.find((i) => i.id === 'fx.over512');
  assert.deepStrictEqual([o5.vars.name, o5.vars.end, o5.go.fixture], ['C', 517, 2]);
  assert.ok(!summarize(r).ready);
  assert.strictEqual(addressProblems(d.fixtures, 3).overlaps.length, 1);
  // genau angrenzend ist keine Überschneidung
  assert.strictEqual(addressProblems([fx(0, 'A', 1, 1, 8), fx(1, 'B', 1, 9, 8)]).overlaps.length, 0);
}

// Universe ohne Ausgang (health.state), Ausgang fehlt, pausiert, eigener Blackout, nur Loopback, Blackout an, Master 0
{
  const d = clean();
  d.fixtures.push(fx(7, 'Spot', 2, 1, 4));
  d.io.push({ universe: 2, outputs: 0, names: [], held: [] });
  d.warnings = [{ kind: 'nooutput', universe: 2, text: '…' }];
  d.io[0].held = [{ paused: true, blackout: false, name: 'DMX USB Pro' }];
  d.engine = { blackout: true, grandMaster: 0 };
  const r = evaluateHealth(d);
  const none = r.issues.find((i) => i.id === 'out.none');
  assert.deepStrictEqual([none.sev, none.vars.u, none.go.sub], ['error', 2, 'io']);
  assert.strictEqual(r.issues.filter((i) => i.id === 'out.none').length, 1, 'nicht doppelt (health + io.status)');
  assert.ok(ids(r).includes('out.paused'));
  assert.ok(ids(r).includes('engine.blackout'));
  assert.ok(ids(r).includes('engine.master0'));
  assert.ok(!r.passed.some((p) => p.id === 'out.ok'));
}
{
  const d = clean(); d.warnings = [{ kind: 'missing', universe: 1, text: '…' }];
  assert.ok(ids(evaluateHealth(d)).includes('out.missing'));
  const d2 = clean(); d2.io[0].names = ['Loopback 1'];
  assert.ok(ids(evaluateHealth(d2)).includes('out.noadapter'));
  // ohne health-Liste: io.status allein erkennt „kein Ausgang“
  const d3 = clean(); delete d3.warnings; d3.io[0] = { universe: 1, outputs: 0, names: [], held: [] };
  assert.ok(ids(evaluateHealth(d3)).includes('out.none'));
}

// Gerätetyp fehlt / Ladefehler / Generic
{
  const d = clean();
  d.fixtures.push(fx(9, 'Unbekannt', 1, 30, 1, { manufacturer: '', model: '' }), fx(10, 'Gen', 1, 40, 3, { manufacturer: 'Generic', model: 'Generic RGB' }));
  d.project.loadErrors = 'Fixture definition for Foo Bar not found';
  const r = evaluateHealth(d);
  assert.deepStrictEqual(r.issues.find((i) => i.id === 'fx.notype').go, { fixture: 9 });
  assert.ok(ids(r).includes('fx.loaderrors'));
  assert.strictEqual(r.issues.find((i) => i.id === 'fx.generic').sev, 'info');
}

// Projekt: ohne Namen, ungespeichert, Autospeichern aus; Sicherung alt / keine
{
  const d = clean(); d.project = { named: false, modified: true, autosaveMode: 'change' };
  assert.deepStrictEqual(evaluateHealth(d).issues.find((i) => i.id === 'proj.unnamed').go, { menu: 'projects' });
  const d2 = clean(); d2.project.modified = true; d2.project.autosaveMode = 'off';
  const r2 = evaluateHealth(d2);
  assert.ok(ids(r2).includes('proj.unsaved') && ids(r2).includes('proj.autosaveoff'));
  const d3 = clean(); d3.backups.backups = [{ created: new Date(NOW - 10 * 86400000).toISOString() }];
  assert.strictEqual(evaluateHealth(d3).issues.find((i) => i.id === 'backup.old').vars.days, 10);
  const d4 = clean(); d4.backups = { enabled: false, backups: [] };
  assert.strictEqual(evaluateHealth(d4).issues.find((i) => i.id === 'backup.none').sev, 'warn');
}

// HTTPS, Smart Home, Musik
{
  const d = clean(); d.https = { enabled: true, listening: true, cert: { notAfter: new Date(NOW + 5 * 86400000).toISOString() } };
  assert.strictEqual(evaluateHealth(d).issues.find((i) => i.id === 'https.soon').vars.days, 5);
  d.https = { enabled: true, listening: false, error: 'Port belegt' };
  assert.strictEqual(evaluateHealth(d).issues[0].id, 'https.down');
  d.https = { enabled: false };
  assert.ok(!ids(evaluateHealth(d)).some((x) => x.startsWith('https')));
  const s = clean(); s.smart = 'error'; assert.ok(ids(evaluateHealth(s)).includes('smart.error'));
  const a = clean(); a.audio = { enabled: true, rules: 2, capturing: false }; assert.ok(ids(evaluateHealth(a)).includes('audio.off'));
  a.audio = { enabled: false, rules: 2, capturing: false }; assert.ok(!ids(evaluateHealth(a)).includes('audio.off'));
}

// Gerät: Akku, Bildschirm wach, Uhrzeit; Verbindung
{
  const d = clean(); d.battery = { level: 0.1, charging: false }; d.wake = { supported: true, on: false };
  d.serverTime = { local: '2026-12-28T19:05:00', utcOffset: 3600 };   // Pult 5 min vor
  const r = evaluateHealth(d);
  assert.strictEqual(r.issues.find((i) => i.id === 'dev.battery').vars.pct, 10);
  assert.ok(ids(r).includes('dev.wake'));
  assert.strictEqual(r.issues.find((i) => i.id === 'dev.clock').vars.min, 5);
  d.battery.charging = true; assert.ok(!ids(evaluateHealth(d)).includes('dev.battery'));
  assert.strictEqual(serverEpoch({ local: '2026-12-28T19:00:00', utcOffset: 3600 }), NOW);
  assert.strictEqual(serverEpoch({}), null);
  const c = clean(); c.conn = { connected: false };
  assert.strictEqual(evaluateHealth(c).issues[0].id, 'conn.off');
  c.conn = { connected: true, rtt: LIMITS.rttWarnMs + 50, drops: 5 };
  const rc = evaluateHealth(c);
  assert.ok(ids(rc).includes('conn.slow') && ids(rc).includes('conn.drops'));
}

// Reihenfolge: Fehler vor Warnungen vor Hinweisen; ohne Angaben nichts
{
  const d = clean(); d.wake.on = false; d.engine.blackout = true; d.fixtures.push(fx(3, 'X', 1, 2, 2));
  const sev = evaluateHealth(d).issues.map((i) => i.sev);
  assert.deepStrictEqual(sev, [...sev].sort((a, b) => ['error', 'warn', 'info'].indexOf(a) - ['error', 'warn', 'info'].indexOf(b)));
  assert.deepStrictEqual(evaluateHealth({}), { issues: [], passed: [] });
}
console.log('healthcheck.test.mjs: alles bestanden');
