// LightDeck Console – Gesundheits-Check „Bereit für die Veranstaltung?“: Auswertung ohne Oberfläche (auch in Node testbar).
// Neue Datei für LightDeck Console (Apache-2.0). Oberfläche: js/healthcheck.js; Test: lightdeck/tests/healthcheck.test.mjs.
//
// evaluateHealth(d) bekommt alles Gesammelte als einfaches Objekt (fehlende Teile = nicht geprüft, z. B. ohne Admin-Rechte) und gibt
//   { issues: [{ id, sev: 'error'|'warn'|'info', vars, go }], passed: [{ id, vars }] }
// zurück. Die Texte macht die Oberfläche aus der id (übersetzt); go = Sprungziel zum Beheben:
//   { sub } Einrichten-Seite · { fixture } Lampe in Einrichten › Geräte · { settings } Reiter der Einstellungen · { menu } Menü-Aktion
//
// Eingaben (alle optional):
//   now            ms seit 1970 (Gerät)
//   conn           { connected, rtt, drops, timeouts }
//   fixtures       fixture.list (id, name, manufacturer, model, universe, address, channels, pool)
//   pool           Universe des Vorrats (1-basiert) oder null
//   io             io.status ([{ universe, outputs, names, held: [{ paused, blackout, name }] }])
//   warnings       health.get / health.state (kind missing | nooutput | service)
//   engine         engine.get ({ blackout, grandMaster })
//   project        project.info ({ modified, named, autosaveMode, loadErrors, lastSaved })
//   backups        system.backups.list ({ backups: [{ created }], enabled }) – nur Admin
//   smart          Zustand aus smartState() ('none'|'off'|'ready'|'on'|'hold'|'error')
//   https          https.status (nur Admin) und secure (Seite über https geöffnet)
//   audio          { enabled (Regeln eingeschaltet), rules (Anzahl), capturing }
//   battery        { level 0–1, charging } oder null (Browser kann es nicht)
//   wake           { supported, on }
//   serverTime     system.time ({ local, utcOffset }) und serverTimeAt (ms, Gerät, Mitte der Anfrage)
//   update         system.update.check ({ available })

/** Grenzen (zentral, damit Test und Oberfläche dieselben Werte kennen) */
export const LIMITS = {
  rttWarnMs: 300,            // Antwortzeit, ab der es „langsam“ heißt
  dropsWarn: 3,              // Abbrüche seit dem Öffnen der Seite
  clockWarnS: 120,           // Uhrzeit Gerät ↔ Pult (Zeitpläne!)
  backupWarnDays: 7,         // letzte Sicherung älter
  certWarnDays: 14,          // Zertifikat läuft bald ab
  batteryWarn: 0.2,          // Akku ohne Ladekabel
  batteryInfo: 0.5,
};

const DAY = 86400000;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Lampen, deren Kanäle sich überschneiden (gleiches Universe), und Lampen über Adresse 512 – ohne Vorrat */
export function addressProblems(fixtures, pool = null) {
  const list = (fixtures || []).filter((f) => !f.pool && f.universe !== pool);
  const overlaps = [], over512 = [];
  const byUni = new Map();
  for (const f of list) (byUni.get(f.universe) || byUni.set(f.universe, []).get(f.universe)).push(f);
  for (const arr of byUni.values()) {
    arr.sort((a, b) => a.address - b.address || a.id - b.id);
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i], aEnd = a.address + Math.max(1, a.channels) - 1;
      for (let j = i + 1; j < arr.length && arr[j].address <= aEnd; j++) overlaps.push([a, arr[j]]);
    }
  }
  for (const f of list) if (f.address + Math.max(1, f.channels) - 1 > 512) over512.push(f);
  return { overlaps, over512 };
}

/** Uhrzeit des Pults (system.time: Ortszeit + Abstand zu UTC in s) als ms seit 1970 */
export function serverEpoch(time) {
  if (!time?.local || !isNum(time.utcOffset)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(time.local);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - time.utcOffset * 1000;
}

/**
 * @param {object} d  siehe oben
 * @returns {{ issues: Array<{id: string, sev: string, vars?: object, go?: object}>, passed: Array<{id: string, vars?: object}> }}
 */
export function evaluateHealth(d = {}) {
  const issues = [], passed = [];
  const now = isNum(d.now) ? d.now : Date.now();
  const bad = (id, sev, vars, go) => issues.push({ id, sev, ...(vars ? { vars } : {}), ...(go ? { go } : {}) });
  const ok = (id, vars) => passed.push({ id, ...(vars ? { vars } : {}) });

  // ---------------------------------------------------------------- Verbindung zum Pult
  if (d.conn) {
    if (!d.conn.connected) bad('conn.off', 'error');
    else {
      const rtt = Math.round(d.conn.rtt || 0);
      if (rtt > LIMITS.rttWarnMs) bad('conn.slow', 'warn', { ms: rtt });
      if ((d.conn.drops || 0) >= LIMITS.dropsWarn) bad('conn.drops', 'warn', { n: d.conn.drops });
      if (rtt <= LIMITS.rttWarnMs && (d.conn.drops || 0) < LIMITS.dropsWarn) ok('conn.ok', { ms: rtt });
    }
  }
  const fixtures = Array.isArray(d.fixtures) ? d.fixtures : null;
  const pool = d.pool ?? null;
  const live = fixtures ? fixtures.filter((f) => !f.pool && f.universe !== pool) : [];

  // ---------------------------------------------------------------- Lampen und Adressen
  if (fixtures) {
    if (!live.length) bad('fx.none', 'warn', null, { sub: 'patch' });
    const { overlaps, over512 } = addressProblems(fixtures, pool);
    for (const [a, b] of overlaps) bad('fx.overlap', 'error', { a: a.name, b: b.name, u: a.universe, addr: b.address }, { fixture: b.id });
    for (const f of over512) bad('fx.over512', 'error', { name: f.name, u: f.universe, end: f.address + Math.max(1, f.channels) - 1 }, { fixture: f.id });
    if (live.length && !overlaps.length && !over512.length) ok('fx.addr', { n: live.length });
    let typeless = 0;
    for (const f of fixtures) {
      if (!f.manufacturer || !f.model) { bad('fx.notype', 'error', { name: f.name }, { fixture: f.id }); typeless++; }
    }
    const generic = live.filter((f) => /^generic$/i.test(f.manufacturer || '') && !/dimmer/i.test(f.model || ''));
    if (generic.length) bad('fx.generic', 'info', { n: generic.length, name: generic[0].name }, { fixture: generic[0].id });
    if (live.length && !typeless) ok('fx.types');
  }
  // Meldungen von QLC+ beim Laden (z. B. „Fixture definition … not found“): Gerätetyp fehlt in der Bibliothek
  const loadErr = String(d.project?.loadErrors || '').trim();
  if (loadErr) bad('fx.loaderrors', 'error', { text: loadErr.split('\n').filter(Boolean).slice(0, 3).join(' · ').slice(0, 300) }, { sub: 'types' });

  // ---------------------------------------------------------------- Ausgänge je benutztem Universe
  const used = [...new Set(live.map((f) => f.universe))].sort((a, b) => a - b);
  if (Array.isArray(d.warnings)) {
    for (const w of d.warnings) {
      if (w.kind === 'nooutput') bad('out.none', 'error', { u: w.universe }, { sub: 'io' });
      else if (w.kind === 'missing') bad('out.missing', 'error', { u: w.universe }, { sub: 'io' });
      else if (w.kind === 'service') bad('fx.service', 'info', { text: w.text }, { fixture: w.fixture });
    }
  }
  if (Array.isArray(d.io)) {
    const flagged = new Set((d.warnings || []).filter((w) => w.kind === 'nooutput' || w.kind === 'missing').map((w) => w.universe));
    let adapters = 0;
    for (const u of used) {
      const x = d.io.find((y) => y.universe === u);
      if (!x) continue;
      if (!x.outputs && !flagged.has(u) && !Array.isArray(d.warnings)) bad('out.none', 'error', { u }, { sub: 'io' });
      for (const h of x.held || []) {
        if (h.paused) bad('out.paused', 'warn', { u, name: h.name || '' }, { sub: 'io' });
        if (h.blackout) bad('out.blackout', 'warn', { u, name: h.name || '' }, { sub: 'io' });
      }
      const real = (x.names || []).filter((n) => !/loopback/i.test(n));
      adapters += real.length;
    }
    if (used.length && !adapters && !used.every((u) => flagged.has(u))) bad('out.noadapter', 'warn', null, { sub: 'io' });
    if (used.length && adapters && !issues.some((i) => i.id.startsWith('out.'))) {
      const names = [...new Set(used.flatMap((u) => (d.io.find((y) => y.universe === u)?.names || [])))];
      ok('out.ok', { n: used.length, names: names.slice(0, 3).join(', ') });
    }
  }
  if (d.engine) {
    if (d.engine.blackout) bad('engine.blackout', 'warn');
    if (isNum(d.engine.grandMaster) && d.engine.grandMaster === 0) bad('engine.master0', 'warn');
  }

  // ---------------------------------------------------------------- Projekt, Speichern, Sicherung
  if (d.project) {
    const p = d.project;
    if (!p.named) bad('proj.unnamed', 'warn', null, { menu: 'projects' });
    else if (p.modified) bad('proj.unsaved', 'warn', null, { menu: 'save' });
    else ok('proj.saved');
    if (p.named && p.autosaveMode === 'off') bad('proj.autosaveoff', 'warn', null, { settings: 'projekt' });
    else if (p.named) ok('proj.autosave');
  }
  if (d.backups) {
    const list = (d.backups.backups || []).map((b) => Date.parse(b.created)).filter(isNum);
    const newest = list.length ? Math.max(...list) : null;
    if (newest === null) bad('backup.none', d.backups.enabled === false ? 'warn' : 'info', null, { menu: 'projects' });
    else {
      const days = Math.floor((now - newest) / DAY);
      if (days >= LIMITS.backupWarnDays) bad('backup.old', 'info', { days }, { menu: 'projects' });
      else ok('backup.ok', { days });
    }
    if (d.backups.enabled === false && newest !== null) bad('backup.off', 'info', null, { menu: 'projects' });
  }

  // ---------------------------------------------------------------- Smart Home, HTTPS, Musik
  if (d.smart && d.smart !== 'none') {
    if (d.smart === 'error') bad('smart.error', 'warn', null, { sub: 'smart' });
    else if (d.smart === 'off') bad('smart.off', 'info', null, { sub: 'smart' });
    else ok('smart.ok');
  }
  if (d.https?.enabled) {
    const h = d.https;
    if (!h.listening || h.error) bad('https.down', 'error', { error: h.error || '' }, { settings: 'system' });
    else {
      const until = Date.parse(h.cert?.notAfter || '');
      const days = isNum(until) ? Math.floor((until - now) / DAY) : null;
      if (days !== null && days < 0) bad('https.expired', 'error', null, { settings: 'system' });
      else if (days !== null && days < LIMITS.certWarnDays) bad('https.soon', 'warn', { days }, { settings: 'system' });
      else ok('https.ok', { days: days ?? '?' });
    }
  }
  if (d.audio?.enabled && d.audio.rules > 0) {
    if (!d.audio.capturing) bad('audio.off', 'warn', null, { sub: 'media' });
    else ok('audio.ok');
  }

  // ---------------------------------------------------------------- dieses Gerät
  if (d.battery && isNum(d.battery.level)) {
    const pct = Math.round(d.battery.level * 100);
    if (!d.battery.charging && d.battery.level < LIMITS.batteryWarn) bad('dev.battery', 'warn', { pct });
    else if (!d.battery.charging && d.battery.level < LIMITS.batteryInfo) bad('dev.batterylow', 'info', { pct });
    else ok('dev.batteryok', { pct });
  }
  if (d.wake) {
    if (d.wake.supported && !d.wake.on) bad('dev.wake', 'info', null, { settings: 'geraet' });
    else if (d.wake.on) ok('dev.wakeok');
  }
  if (d.serverTime) {
    const srv = serverEpoch(d.serverTime);
    if (srv !== null) {
      const at = isNum(d.serverTimeAt) ? d.serverTimeAt : now;
      const skew = Math.round((at - srv) / 1000);
      if (Math.abs(skew) > LIMITS.clockWarnS) bad('dev.clock', 'warn', { s: Math.abs(skew), min: Math.round(Math.abs(skew) / 60) });
      else ok('dev.clockok');
    }
  }
  if (d.update?.available) bad('sys.update', 'info');

  const order = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => order[a.sev] - order[b.sev]);
  return { issues, passed };
}

/** Zusammenfassung: Anzahl je Schwere; ready = keine Fehler und keine Warnungen */
export function summarize(res) {
  const n = { error: 0, warn: 0, info: 0 };
  for (const i of res.issues) n[i.sev]++;
  return { ...n, ready: !n.error && !n.warn };
}
