// LightDeck Console – Test Ausgang „Smart Home“ (Philips Hue, Stufe H1) gegen eine Hue-Attrappe (huemock.mjs). Apache-2.0.
// Der Server muss mit diesen Variablen gestartet sein (lightdeck/dev/test-api.sh, CI):
//   LDC_SMARTHOME_MDNS=127.0.0.1:9445 LDC_SMARTHOME_MDNS_MS=800 LDC_SMARTHOME_HUE_STREAM_PORT=9444 LDC_SMARTHOME_GRACE_MS=1500
//   LDC_SMARTHOME_TEST=1 (Loopback/andere Ports erlaubt) LDC_SMARTHOME_FILE=<Datei>   (für die Prüfung der Datei-Rechte; der Test liest denselben Wert)
// Prüft: Suchen (mDNS), Koppeln (Link-Knopf), Zertifikat gemerkt (fremdes wird abgelehnt), Bereich und „Als Lampen anlegen“,
// Stream startet erst bei Licht, Farbe kommt an (xy + Helligkeit), Nachlaufzeit, Knopf „Freigeben“, Blinken,
// Schlüssel nie in Antworten/Ereignissen/Export/MCP, Datei-Rechte 600.
// Typ-Erkennung mit echten Geräten (Gradient Lightstrip mit 7 Abschnitten, zwei E27-Birnen): ein Gerät je Hue-Gerät, Abschnitte →
// Köpfe → Entertainment-Kanäle, Stream-Werte je Abschnitt, eingebaute Gerätetypen (auch im Export für QLC+).
// Ohne Plugin (lokal ohne LDC_PLUGIN_DIR) wird übersprungen – außer mit LDC_EXPECT_SMARTHOME=1 (CI).
import WebSocket from 'ws';
import assert from 'node:assert';
import { statSync, existsSync, readFileSync } from 'node:fs';
import { startHueMock, startFakeBridge, AREA_ID, AREA2_ID, REAL } from './huemock.mjs';

const BASE = process.env.LDC || 'ws://127.0.0.1:9999';
const HTTP = BASE.replace(/^ws/, 'http');
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const EXPECT = process.env.LDC_EXPECT_SMARTHOME === '1';
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const PORTS = { httpsPort: 9443, dtlsPort: 9444, mdnsPort: 9445 };
const GRACE = Number(process.env.LDC_SMARTHOME_GRACE_MS || 1500);

const wire = [];   // alles, was über die API ankommt (Antworten und Ereignisse) – darin darf kein Schlüssel stehen
function client(headers = {}) {
  const ws = new WebSocket(BASE + '/api/v2', { headers });
  const events = [];
  const pending = new Map();
  let n = 0;
  ws.on('message', (m) => {
    const s = String(m); wire.push(s);
    const msg = JSON.parse(s);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.event) events.push(msg);
  });
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error('keine Antwort auf ' + method)); }, 20000);
    pending.set(id, (m) => { clearTimeout(t); ok(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, events, call, open };
}
async function login(body) {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['✔', name]); console.log('✔', name); } catch (e) { results.push(['✘', name]); console.log('✘', name, '\n   ', e.stack?.split('\n').slice(0, 3).join('\n    ')); }
};
const waitFor = async (pred, ms, what) => {
  const t0 = Date.now();
  for (;;) { const v = await pred(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('Zeit abgelaufen: ' + what); await sleep(50); }
};

const admin = await login({ user: 'admin', password: ADMIN_PW });
assert.strictEqual(admin.status, 200, 'Admin-Anmeldung');
const a = client({ Cookie: admin.cookie }); await a.open;
await a.call('subscribe', { topics: ['engine', 'project'] });
const api = async (method, params) => { const m = await a.call(method, params); if (m.error) throw new Error(`${method}: ${m.error.code} ${m.error.message}`); return m.result; };
const hue = (st) => st.backends.find((b) => b.id === 'hue');

const first = await api('smarthome.status');
if (!first.available) {
  if (EXPECT) { console.log('✘ Ausgang „Smart Home“ fehlt (Plugin nicht installiert)'); process.exit(1); }
  console.log('– Ausgang „Smart Home“ nicht geladen (lokal ohne LDC_PLUGIN_DIR?) – Test übersprungen');
  a.ws.close();
  process.exit(0);
}

const mock = await startHueMock({ ...PORTS, keepAlive: process.env.LDC_HUEMOCK_KEEPALIVE !== '0' }   /* wie eine echte Bridge: Verbindungen bleiben offen */);
const SECRETS = [mock.st.username, mock.st.clientkey, mock.st.clientkey.toLowerCase()];
const noSecret = (text, where) => { for (const s of SECRETS) assert.ok(!String(text).includes(s), `Schlüssel in ${where}`); };
let fixtures = [], uni = 0;
const OVR = 'shtest-' + Date.now();   /* eigener Schlüssel je Lauf */
const on = (fx, values) => api('engine.override.set', { key: OVR, values: values.map(([ch, v]) => ({ fixture: fx, channel: ch, value: v })) });
const off = () => api('engine.override.clear', { key: OVR });
// Zähler der Attrappe je Schritt relativ zum Stand am Anfang des Schritts: scheitert ein Schritt, reißt er die folgenden nicht mit
const counts = () => ({ starts: mock.st.starts, stops: mock.st.stops });
const status = async () => hue(await api('smarthome.status'));
/** Vorbedingung „frei“: kein Stream, nichts übernommen (z. B. nach dem Freigeben/der Nachlaufzeit des Schritts davor) */
// noHold: auch keine Sperre vom „Freigeben“ mehr (die hebt das Plugin erst nach 1 s „alles aus“ auf – nur solange ein Universe offen ist)
const idle = async (what, noHold = false) => {
  await waitFor(async () => { const h = await status(); return !h.inUse && h.state === 'idle' && !h.blinking && !mock.st.active && !(noHold && h.hold); }, GRACE + 8000, what + ': frei');
};
/** Vorbedingung „Licht an, Stream läuft“: Werte setzen (gleiche Werte = keine Änderung) und warten, bis das Plugin sie sieht */
const streaming = async (fx, values, what) => {
  await on(fx, values);
  await waitFor(async () => { const h = await status(); return h.active && h.inUse && h.state === 'streaming' && mock.st.active; }, 10000, what + ': Stream läuft');
};

try {
  await step('Smart Home: Plugin da, DTLS mit PSK möglich (Qt mit OpenSSL), Ausgang in der Auswahl, Gast darf Zustand sehen', async () => {
    assert.strictEqual(hue(first).dtls, true, 'QDtls mit PSK auf diesem System');
    const io = await api('io.get');
    assert.ok(JSON.stringify(io).includes('Smart Home') && JSON.stringify(io).includes('Philips Hue'), 'Ausgang „Smart Home › Philips Hue“ wählbar');
    const g = client(); await g.open;
    assert.ok((await g.call('smarthome.status')).result.backends, 'Gast: Zustand (für den Freigeben-Knopf)');
    assert.strictEqual((await g.call('smarthome.pair', { address: '127.0.0.1:9443' })).error.code, 'forbidden');
    assert.strictEqual((await g.call('smarthome.release')).error.code, 'forbidden', 'Freigeben ab Bediener');
    g.ws.close();
  });

  await step('Smart Home: Hinweis auf die Visual-C++-Laufzeit nur, wenn OpenSSL fehlt (erzwingbar mit LDC_SMARTHOME_VCHINT=1)', async () => {
    assert.ok(first.tls && Array.isArray(first.tls.backends), 'TLS-Diagnose im Zustand');
    const forced = process.env.LDC_SMARTHOME_VCHINT === '1';
    assert.strictEqual(first.hint, forced || (process.platform === 'win32' && !first.tls.backends.includes('openssl')) ? 'vcruntime' : undefined, JSON.stringify(first.tls));
    const g = client(); await g.open;
    const gs = (await g.call('smarthome.status')).result;
    assert.ok(!('tls' in gs) && !('hint' in gs), 'Gäste: Kurzfassung ohne Diagnose');
    g.ws.close();
  });

  await step('Smart Home: Bridge per mDNS finden (_hue._tcp), nur lokale Adressen', async () => {
    await api('smarthome.discover');
    const st = await waitFor(async () => { const s = await api('smarthome.status'); return !hue(s).discovering && hue(s).found.length ? s : null; }, 5000, 'Suche');
    assert.deepStrictEqual(hue(st).found[0], { address: '127.0.0.1:9443', id: 'ecb5fafffe1a2b3c', name: 'Hue Bridge - 1A2B3C' });
    const bad = await a.call('smarthome.pair', { address: '8.8.8.8' });
    assert.strictEqual(bad.error.code, 'invalid', 'Adresse im Internet abgelehnt');
    assert.strictEqual((await a.call('smarthome.pair', { address: 'bridge.example.com' })).error.code, 'invalid');
  });

  await step('Smart Home: Koppeln – ohne Link-Knopf „link“, mit Knopf gekoppelt, Zertifikat gemerkt, Bereich mit Lampennamen', async () => {
    await api('smarthome.pair', { address: '127.0.0.1:9443', bridgeId: 'ecb5fafffe1a2b3c' });
    let st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).pairing ? null : s; }, 10000, 'Kopplung');
    assert.strictEqual(hue(st).pairResult, 'link');
    assert.strictEqual(hue(st).paired, false);
    mock.pressLink();
    await api('smarthome.pair', { address: '127.0.0.1:9443', bridgeId: 'ecb5fafffe1a2b3c' });
    st = await waitFor(async () => { const s = await api('smarthome.status'); return !hue(s).pairing && hue(s).areas.length ? s : null; }, 10000, 'Kopplung + Bereiche');
    const h = hue(st);
    assert.deepStrictEqual([h.pairResult, h.paired, h.certPinned, h.ready], ['ok', true, true, true]);
    assert.deepStrictEqual(h.area, { id: AREA_ID, name: 'Wohnzimmer' }, 'einziger Bereich gleich gewählt');
    assert.deepStrictEqual(h.areas[0].channels, [{ lamp: 0, name: 'Stehlampe' }, { lamp: 1, name: 'Decke' }, { lamp: 2, name: 'Regal' }]);
    assert.strictEqual(h.state, 'idle', 'noch kein Stream');
    assert.strictEqual(mock.st.starts, 0);
  });

  await step('Smart Home: Schlüssel nur auf dem Server – Datei mit Rechten 600, nicht in Zustand/Ereignissen', async () => {
    const file = process.env.LDC_SMARTHOME_FILE;
    if (file && existsSync(file)) {
      const txt = readFileSync(file, 'utf8');
      assert.ok(txt.includes(mock.st.username) && txt.includes(mock.st.clientkey.toLowerCase()), 'Schlüssel in der Datei');
      if (process.platform !== 'win32') assert.strictEqual(statSync(file).mode & 0o777, 0o600, 'Datei-Rechte 600');
    } else if (EXPECT) throw new Error('LDC_SMARTHOME_FILE fehlt oder Datei nicht da: ' + file);
    noSecret(wire.join('\n'), 'API-Antworten/Ereignissen');
  });

  await step('Smart Home: fremdes Zertifikat unter derselben Adresse wird abgelehnt (Pinning), das gemerkte wieder angenommen', async () => {
    mock.useCert('other');
    await api('smarthome.areas');
    let st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).loadingAreas ? null : s; }, 10000, 'Bereiche laden');
    assert.strictEqual(hue(st).error, 'cert', JSON.stringify(hue(st)));
    mock.useCert('good');
    await api('smarthome.areas');
    st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).loadingAreas ? null : s; }, 10000, 'Bereiche laden');
    assert.strictEqual(hue(st).error, '');
  });

  await step('Smart Home: Neu-Koppeln mit fremdem Gerät scheitert → Adresse bleibt, Schlüssel geht nie an das fremde Gerät', async () => {
    const fake = await startFakeBridge(9446);
    try {
      await api('smarthome.pair', { address: '127.0.0.1:9446', bridgeId: 'fremd', bridgeName: 'Fremd' });
      let st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).pairing ? null : s; }, 15000, 'Kopplung mit fremdem Gerät');
      assert.strictEqual(hue(st).pairResult, 'link');
      assert.deepStrictEqual([hue(st).address, hue(st).bridgeId, hue(st).paired], ['127.0.0.1:9443', 'ecb5fafffe1a2b3c', true], 'gespeicherte Bridge unverändert');
      // danach alles, was den Schlüssel benutzt: Bereiche laden, Stream starten
      await api('smarthome.areas');
      await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).loadingAreas ? null : s; }, 10000, 'Bereiche');
      await api('smarthome.blink');
      await waitFor(() => mock.st.starts >= 1, 8000, 'Stream an der echten Bridge');
      await api('smarthome.release');
      await waitFor(() => mock.st.stops >= 1, 4000, 'stop');
      const leaked = fake.requests.filter((r) => r.headers['hue-application-key'] || SECRETS.some((x) => JSON.stringify(r).includes(x)));
      assert.deepStrictEqual(leaked, [], 'Schlüssel an das fremde Gerät gesendet');
      assert.deepStrictEqual(fake.requests.map((r) => r.url), ['/api'], 'nur die Kopplungs-Anfrage');
      if (process.env.LDC_SMARTHOME_FILE) {
        // Felder vergleichen statt im Text suchen: Schlüssel und Zertifikat-Prüfsumme sind zufälliges Hex und enthielten „9446“
        // gelegentlich zufällig (so einmal auf trixie gescheitert, Lauf 51996436283)
        const saved = JSON.parse(readFileSync(process.env.LDC_SMARTHOME_FILE, 'utf8')).hue || {};
        assert.deepStrictEqual([saved.address, saved.bridgeId], ['127.0.0.1:9443', 'ecb5fafffe1a2b3c'], 'Datei: Adresse der echten Bridge');
        const foreign = Object.entries(saved).filter(([, v]) => /:9446\b/.test(String(v)) || /^fremd$/i.test(String(v)));
        assert.deepStrictEqual(foreign, [], 'Datei: nichts vom fremden Gerät');
      }
    } finally {
      await fake.stop();
      mock.st.frames = 0; mock.st.events.length = 0;
    }
  });

  await step('Smart Home: Gäste sehen nur die Kurzfassung (keine Adresse, ID, Suchergebnisse, Fehlertexte)', async () => {
    const g = client(); await g.open;
    const st = (await g.call('smarthome.status')).result;
    const h = hue(st);
    for (const k of ['address', 'bridgeId', 'bridgeName', 'found', 'errorDetail', 'areas']) assert.ok(!(k in h), 'Gast sieht ' + k);
    assert.ok('inUse' in h && 'state' in h && st.summary);
    g.ws.close();
  });

  await step('Smart Home: „Als Lampen anlegen“ – Gerätetyp, eigenes Universe mit Ausgang „Smart Home“, 3 Lampen; zweimal = keine doppelten', async () => {
    await idle('vor dem Anlegen');
    const c0 = counts();
    const r = await api('smarthome.lamps.create', { mode: 'Farbe + Weiß' });
    assert.strictEqual(r.created, 3);
    uni = r.universe;
    assert.ok(uni >= 1);
    assert.deepStrictEqual(r.lamps.map((l) => [l.name, l.lamp, l.universe, l.address, l.mode]),
      [['Stehlampe', 0, uni, 1, 'Farbe + Weiß'], ['Decke', 1, uni, 6, 'Farbe + Weiß'], ['Regal', 2, uni, 11, 'Farbe + Weiß']]);
    fixtures = r.lamps.map((l) => l.fixture);
    const again = await api('smarthome.lamps.create', { mode: 'Farbe + Weiß' });
    assert.strictEqual(again.created, 0);
    const io = await api('io.get');
    assert.match(JSON.stringify(io), /Smart Home/);
    const list = await api('fixture.list');
    assert.strictEqual(list.filter((f) => f.model === 'Smart-Home-Lampe').length, 3);
    const st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).patched === 3 && hue(s).open ? s : null; }, 4000, 'Zuordnung im Plugin');
    assert.strictEqual(hue(st).inUse, false, 'alles aus → Lampen bleiben frei');
    await sleep(500);
    assert.strictEqual(mock.st.starts, c0.starts, 'kein Stream, solange alles aus ist');
  });

  await step('Smart Home: Zuordnung aus dem Projekt wird geprüft (doppelte/falsche Einträge, höchstens 256)', async () => {
    const good = (await api('project.extra.get', { key: 'smarthome' })).value;
    const junk = Array.from({ length: 5000 }, (_, i) => (i % 3 === 0 ? { fixture: fixtures[0], lamp: i % 300 } : i % 3 === 1 ? { fixture: 'x', lamp: 1 } : 7));
    await api('project.extra.set', { key: 'smarthome', value: { lamps: [...good.lamps, ...junk] } });
    const st = await api('smarthome.status');
    assert.strictEqual(st.lamps.length, 3, 'je Gerät einmal, Müll ignoriert');
    assert.ok(JSON.stringify(st).length < 20000, 'Antwort bleibt klein');
    await api('project.extra.set', { key: 'smarthome', value: good });
  });

  await step('Smart Home: Attrappe – DTLS-Empfänger antwortet (Gegenprobe mit openssl s_client)', async () => {
    const r = await mock.selfTest();
    console.log('    Gegenprobe:', JSON.stringify(r));
    assert.ok(r.ok, 'DTLS-Empfänger der Attrappe bekommt nichts');
  });

  await step('Smart Home: Licht an → Stream startet (start + DTLS), Farbe kommt als xy + Helligkeit an', async () => {
    await idle('vor „Licht an“', true);
    const c0 = counts();
    await on(fixtures[0], [[0, 255], [1, 255]]);   // Stehlampe: voll rot
    try {
      await waitFor(() => mock.st.starts === c0.starts + 1 && mock.st.frames > 3 && mock.st.last?.channels[0]?.bri > 0.99, 8000, 'Stream mit Rot');
    } catch (e) {
      const s = await api('smarthome.status'), h = hue(s);
      console.log('    Zustand:', JSON.stringify({ state: h.state, error: h.error, open: h.open, universes: h.universes, patched: h.patched, active: h.active,
        inUse: h.inUse, hold: h.hold, lamps: s.lamps, universe: s.universe, starts: mock.st.starts, frames: mock.st.frames, last: mock.st.last?.channels }));
      console.log('    Werte:', JSON.stringify((await a.call('universe.values', { universe: s.universe })).result).slice(0, 300));
      throw e;
    }
    const l = mock.st.last;
    assert.strictEqual(l.version, 2);
    assert.strictEqual(l.colorSpace, 1, 'Farbraum xy + Helligkeit');
    assert.strictEqual(l.area, AREA_ID);
    if (process.platform !== 'win32') {   // unter Windows wandelt openssl die Ausgabe (Zeilenenden) – dort nur zählen
      assert.ok(Math.abs(l.channels[0].x - 0.7006) < 0.002 && Math.abs(l.channels[0].y - 0.2993) < 0.002, JSON.stringify(l.channels[0]));
      assert.strictEqual(l.channels[1].bri, 0, 'andere Lampen aus');
    }
    const st = await waitFor(async () => { const x = await api('smarthome.status'); return hue(x).state === 'streaming' && hue(x).active ? x : null; }, 3000, 'Zustand streaming');
    assert.deepStrictEqual([hue(st).state, hue(st).inUse, hue(st).active, st.inUse], ['streaming', true, true, true]);
    const ev = a.events.filter((e) => e.event === 'smarthome.state');
    assert.ok(ev.some((e) => hue(e.data).state === 'streaming'), 'Ereignis smarthome.state');
    // halbe Helligkeit, Weiß über Farbtemperatur (kalt)
    await on(fixtures[0], [[0, 128], [1, 0], [4, 255]]);
    await waitFor(() => Math.abs((mock.st.last?.channels[0]?.bri ?? 0) - 128 / 255) < 0.01, 3000, 'halbe Helligkeit');
  });

  await step('Smart Home: gleichmäßiger Stream – unverändert weiter etwa 5 Nachrichten/s (Lebenszeichen), Änderungen sofort', async () => {
    await streaming(fixtures[0], [[0, 128], [1, 0], [4, 255]], 'gleichmäßiger Stream');
    const f0 = mock.st.frames;
    await sleep(1000);
    const n = mock.st.frames - f0;
    assert.ok(n >= 3 && n <= 15, 'Nachrichten in 1 s ohne Änderung: ' + n);
  });

  await step(`Smart Home: alles aus → nach der Nachlaufzeit (${GRACE} ms) Stream beendet, Lampen frei`, async () => {
    await streaming(fixtures[0], [[0, 128], [1, 0], [4, 255]], 'alles aus');
    const c0 = counts();
    await off();
    await sleep(Math.max(200, GRACE / 3));
    let st = await api('smarthome.status');
    assert.strictEqual(mock.st.stops, c0.stops, 'noch in der Nachlaufzeit');
    assert.ok(hue(st).inUse && hue(st).releaseInMs > 0, 'zählt herunter: ' + hue(st).releaseInMs);
    await waitFor(() => mock.st.stops === c0.stops + 1, GRACE + 3000, 'stop nach Nachlaufzeit');
    st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).inUse ? null : s; }, 2000, 'frei');
    assert.strictEqual(hue(st).state, 'idle');
    assert.strictEqual(mock.st.active, false);
  });

  await step('Smart Home: kurz an/aus innerhalb der Nachlaufzeit startet den Stream nicht neu', async () => {
    await idle('vor „kurz an/aus“', true);
    const c0 = counts();
    await on(fixtures[1], [[0, 255]]);
    await waitFor(() => mock.st.starts === c0.starts + 1, 8000, 'zweiter Start');
    await off(); await sleep(GRACE / 3);
    await on(fixtures[1], [[0, 200]]); await sleep(GRACE / 3);
    assert.strictEqual(mock.st.starts, c0.starts + 1);
    assert.strictEqual(mock.st.stops, c0.stops);
  });

  await step('Smart Home: Knopf „Freigeben“ → sofort stop; bleibt frei, solange noch Licht an ist; nach „alles aus“ wieder übernehmbar', async () => {
    // Vorbedingung: Licht an und vom Plugin gesehen – „Freigeben“ merkt sich die Sperre nur, wenn gerade Licht an ist (hold = active).
    // Bisher nur „kurz an/aus“ davor ohne Warten: auf langsamen Rechnern (arm64) war der Wert im Plugin noch nicht angekommen.
    await streaming(fixtures[1], [[0, 200]], 'Freigeben');
    const c0 = counts();
    const o = client({ Cookie: admin.cookie }); await o.open;
    const r = (await o.call('smarthome.release')).result;
    assert.ok(hue(r).hold, 'von Hand freigegeben');
    await waitFor(() => mock.st.stops === c0.stops + 1, 3000, 'stop nach Freigeben');
    await sleep(1200);
    assert.strictEqual(mock.st.starts, c0.starts, 'kein Neustart, obwohl noch Licht an ist');
    let st = await api('smarthome.status');
    assert.deepStrictEqual([hue(st).inUse, hue(st).hold, hue(st).state], [false, true, 'idle']);
    await off();
    st = await waitFor(async () => { const s = await api('smarthome.status'); return hue(s).hold ? null : s; }, 4000, 'Sperre aufgehoben (nach 1 s alles aus)');
    await on(fixtures[2], [[0, 255], [3, 255]]);
    await waitFor(() => mock.st.starts === c0.starts + 1, 8000, 'wieder übernommen');
    // „wieder übernehmen“ ohne Ausschalten
    await api('smarthome.release');
    await waitFor(() => mock.st.stops === c0.stops + 2, 3000, 'stop');
    await api('smarthome.resume');
    await waitFor(() => mock.st.starts === c0.starts + 2, 8000, 'nach „wieder übernehmen“');
    await off();
    await waitFor(() => mock.st.stops === c0.stops + 3, GRACE + 3000, 'stop nach Nachlaufzeit');
    o.ws.close();
  });

  await step('Smart Home: Test „alle kurz blinken“ übernimmt die Lampen kurz und gibt sie danach wieder frei', async () => {
    await off();
    await idle('vor dem Blinken');
    const c0 = counts(), f0 = mock.st.frames;
    await api('smarthome.blink');
    await waitFor(() => mock.st.starts === c0.starts + 1, 8000, 'Start zum Blinken');
    await waitFor(() => mock.st.frames > f0 + 5, 3000, 'Blink-Nachrichten');
    await waitFor(() => mock.st.stops === c0.stops + 1, 1800 + GRACE + 4000, 'danach frei');
  });

  await step('Smart Home: Hauptschalter aus – laufender Stream endet sofort, kein neuer trotz Licht, Einstellung in der Datei (ohne Schlüssel), wieder an', async () => {
    await off();
    await idle('vor dem Hauptschalter', true);
    await streaming(fixtures[0], [[0, 255], [1, 255]], 'Hauptschalter');
    const c0 = counts();
    const r = await api('smarthome.enable', { on: false });
    assert.strictEqual(r.enabled, false);
    await waitFor(() => mock.st.stops === c0.stops + 1, 3000, 'stop beim Ausschalten');
    await on(fixtures[0], [[0, 200], [1, 255]]);   // Licht bleibt an und ändert sich
    await sleep(1500);
    assert.strictEqual(mock.st.starts, c0.starts, 'ausgeschaltet: kein neuer Stream');
    const st = await api('smarthome.status');
    assert.deepStrictEqual([st.enabled, hue(st).inUse, hue(st).state], [false, false, 'idle']);
    assert.strictEqual((await a.call('smarthome.blink')).error?.code, 'invalid', 'Blinken geht nicht, solange aus');
    const g = client(); await g.open;
    const gs = (await g.call('smarthome.status')).result;
    assert.strictEqual(gs.enabled, false, 'Kurzfassung kennt den Schalter');
    assert.strictEqual((await g.call('smarthome.enable', { on: true })).error.code, 'forbidden', 'Gast darf nicht schalten');
    g.ws.close();
    assert.strictEqual((await a.call('smarthome.enable', {})).error.code, 'invalid');
    if (process.env.LDC_SMARTHOME_FILE) {
      const saved = JSON.parse(readFileSync(process.env.LDC_SMARTHOME_FILE, 'utf8'));
      assert.deepStrictEqual(saved.general, { enabled: false }, 'Gerät-Einstellung „general“ (übersteht den Neustart)');
      noSecret(JSON.stringify(saved.general), 'Abschnitt general');
    }
    // wieder an: Licht ist noch an → LightDeck übernimmt wieder
    await api('smarthome.enable', { on: true });
    await waitFor(() => mock.st.starts === c0.starts + 1, 8000, 'Stream nach dem Einschalten');
    await off();
    await waitFor(() => mock.st.stops === c0.stops + 2, GRACE + 4000, 'stop nach Nachlaufzeit');
  });

  await step('Smart Home: Schlüssel nicht im Projekt-Export, nicht in der Sicherung, nicht in API-Antworten', async () => {
    const xml = (await api('project.export')).xml;
    assert.match(xml, /Smart-Home-Lampe/);
    assert.match(xml, /Smart Home/);
    noSecret(xml, 'project.export');
    noSecret(JSON.stringify(await api('system.backup')), 'system.backup');
    noSecret(JSON.stringify(await api('project.extra.get', { key: 'smarthome' })), 'project.extra');
    noSecret(wire.join('\n'), 'API-Antworten/Ereignissen');
  });

  await step('Smart Home: Schlüssel nicht in MCP-Antworten (Überblick, Geräte, Ausgabe, Suche)', async () => {
    const before = await api('mcp.settings.get');
    await api('mcp.settings.set', { enabled: true });
    const { key } = await api('mcp.key.create');
    try {
      let id = 0;
      const mcp = async (method, params, session) => {
        const r = await fetch(HTTP + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
          Authorization: 'Bearer ' + key, ...(session ? { 'mcp-session-id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
        return { headers: r.headers, text: await r.text() };
      };
      const init = await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smarthome-test', version: '1' } });
      const session = init.headers.get('mcp-session-id');
      let all = init.text;
      for (const [name, args] of [['get_overview', {}], ['list_fixtures', {}], ['get_live_output', {}], ['find', { query: 'Hue' }], ['find', { query: 'Stehlampe' }]]) {
        const r = await mcp('tools/call', { name, arguments: args }, session);
        all += r.text;
      }
      assert.match(all, /Stehlampe/, 'MCP sieht die Lampen');
      noSecret(all, 'MCP-Antworten');
    } finally {
      await api('mcp.key.revoke');
      await api('mcp.settings.set', { enabled: !!before.enabled });
    }
  });

  await step('Smart Home: Typ-Erkennung – Gradient Lightstrip (7 Abschnitte) und zwei E27-Birnen aus Modell/Bauform/Abschnitten', async () => {
    await off();
    await idle('vor der Typ-Erkennung');
    mock.addRealDevices();
    await api('smarthome.areas');
    const st = await waitFor(async () => { const s = await api('smarthome.status'); return !hue(s).loadingAreas && hue(s).areas.some((x) => x.id === AREA2_ID) ? s : null; }, 10000, 'zweiter Bereich');
    const area = hue(st).areas.find((x) => x.id === AREA2_ID);
    const byLamp = new Map(area.channels.map((c) => [c.lamp, c]));
    for (let seg = 0; seg < REAL.gradient.segments; seg++) {
      const c = byLamp.get(REAL.segmentChannel(seg));
      assert.deepStrictEqual([c.kind, c.shape, c.family, c.model, c.segment, c.segments, c.base], ['gradient', 'strip', 'hue-gradient', 'LCX004', seg, 7, 'TV-Leiste'], JSON.stringify(c));
    }
    for (const b of REAL.bulbs) {
      const c = byLamp.get(b.channel);
      assert.deepStrictEqual([c.name, c.kind, c.shape, c.family, c.model], [b.name, 'color', 'bulb', 'hue-e27-color', b.model], JSON.stringify(c));
    }
    // der alte Bereich (Lampen ohne Geräte-Angaben) bleibt unbekannt → allgemeiner Typ
    assert.deepStrictEqual(hue(st).areas.find((x) => x.id === AREA_ID).channels[0], { lamp: 0, name: 'Stehlampe' });
    noSecret(JSON.stringify(st), 'smarthome.status');
  });

  let gradFx = 0;
  await step('Smart Home: „Als Lampen anlegen“ (automatisch) – Gradient = ein Gerät mit 7 Köpfen, Birnen = Hue E27, Zuordnung je Abschnitt', async () => {
    await api('smarthome.area.set', { id: AREA2_ID });
    const r = await api('smarthome.lamps.create', {});
    assert.strictEqual(r.created, 3, JSON.stringify(r));
    const list = await api('fixture.list');
    const grad = list.filter((f) => f.model === 'Gradient Lightstrip');
    assert.strictEqual(grad.length, 1);
    assert.deepStrictEqual([grad[0].manufacturer, grad[0].mode, grad[0].name, grad[0].channels], ['Philips Hue', '7 Abschnitte', 'TV-Leiste', 22]);
    gradFx = grad[0].id;
    const bulbs = list.filter((f) => f.model === 'White and Color Ambiance E27');
    assert.deepStrictEqual(bulbs.map((f) => [f.name, f.mode]).sort(), [['Sofa links', 'Farbe + Weiß'], ['Sofa rechts', 'Farbe + Weiß']]);
    fixtures.push(gradFx, ...bulbs.map((f) => f.id));
    const mine = r.lamps.filter((l) => l.fixture === gradFx).sort((x, y) => x.head - y.head);
    assert.deepStrictEqual(mine.map((l) => [l.head, l.lamp, l.shape]), Array.from({ length: 7 }, (_, k) => [k, REAL.segmentChannel(k), 'gradient']));
    assert.ok(r.lamps.filter((l) => bulbs.some((b) => b.id === l.fixture)).every((l) => l.shape === 'bulb' && l.head === undefined));
    // zweimal = nichts doppelt
    assert.strictEqual((await api('smarthome.lamps.create', {})).created, 0);
    // eingebaute Gerätetypen: in der Bibliothek, Datei lesbar, nicht „eigen“
    const def = await api('library.definition.get', { manufacturer: 'Philips Hue', model: 'Gradient Lightstrip' });
    assert.strictEqual(def.user, false);
    assert.match(def.xml, /<Model>Gradient Lightstrip<\/Model>/);
    assert.match(def.xml, /DmxConnector="Smart Home"/);
    // Export für QLC+: Gerätetypen liegen bei (QLC+ kennt sie nicht)
    const exp = await api('project.export', { definitions: true });
    assert.ok(exp.definitions >= 2, 'Gradient-Leiste und E27-Birne beigelegt: ' + exp.definitions);
    const xml = exp.xml;
    assert.match(xml, /<LightDeckFixtureDefs>[\s\S]*Model="Gradient Lightstrip"[\s\S]*<\/LightDeckFixtureDefs>/);
    await waitFor(async () => hue(await api('smarthome.status')).patched === 7 + 2, 4000, 'Zuordnung im Plugin: nur der gewählte Bereich (7 Abschnitte + 2 Birnen)');
  });

  await step('Smart Home: Gradient-Leiste – jeder Abschnitt bekommt seine eigene Farbe im Stream (Kopf → Entertainment-Kanal)', async () => {
    assert.ok(gradFx, 'Gradient-Leiste angelegt');
    // Helligkeit voll, Abschnitt 1 rot, Abschnitt 3 blau, alle anderen schwarz (= aus, nicht weiß)
    await on(gradFx, [[0, 255], [1, 255], [3 * 2 + 3, 255]]);
    const ch = (seg) => mock.st.last?.channels[REAL.segmentChannel(seg)];
    await waitFor(() => ch(0)?.bri > 0.99 && ch(2)?.bri > 0.99 && mock.st.last?.area === AREA2_ID, 10000, 'Stream mit zwei Abschnitten');
    if (process.platform !== 'win32') {
      assert.ok(Math.abs(ch(0).x - 0.7006) < 0.002, 'Abschnitt 1 rot: ' + JSON.stringify(ch(0)));
      assert.ok(Math.abs(ch(2).x - 0.1355) < 0.002, 'Abschnitt 3 blau: ' + JSON.stringify(ch(2)));
      for (const seg of [1, 3, 4, 5, 6]) assert.strictEqual(ch(seg).bri, 0, `Abschnitt ${seg + 1} aus`);
      for (const b of REAL.bulbs) assert.strictEqual(mock.st.last.channels[b.channel].bri, 0, 'Birnen aus');
    }
    // halbe Helligkeit wirkt auf alle Abschnitte
    await on(gradFx, [[0, 128], [1, 255], [3 * 2 + 3, 255]]);
    await waitFor(() => Math.abs((ch(0)?.bri ?? 0) - 128 / 255) < 0.01 && Math.abs((ch(2)?.bri ?? 0) - 128 / 255) < 0.01, 4000, 'halbe Helligkeit je Abschnitt');
    await off();
  });
} finally {
  // aufräumen: Lampen, Universe, Zuordnung, Kopplung (der API-Test danach erwartet ein leeres Pult)
  try {
    await off().catch(() => {});
    for (const id of fixtures) await a.call('fixture.remove', { id });
    if (uni) await a.call('io.universe.remove', { universe: uni });
    await a.call('project.extra.set', { key: 'smarthome', value: null });
    await a.call('smarthome.forget');
  } catch (e) { console.log('Aufräumen:', e.message); }
  await mock.stop();
  a.ws.close();
}

const bad = results.filter((r) => r[0] === '✘');
console.log(`\n${results.length - bad.length}/${results.length} Smart-Home-Tests bestanden`);
if (bad.length) {
  console.log('DTLS-Empfänger:', mock.dtlsLog().slice(-500), '| Nachrichten:', mock.st.frames, '| Ereignisse der Bridge:', JSON.stringify(mock.st.events.map((e) => e.e)));
  console.log('Zustände (smarthome.state):', JSON.stringify(a.events.filter((e) => e.event === 'smarthome.state').map((e) => { const h = hue(e.data); return [h.state, h.error, h.errorDetail]; }).slice(-12)));
  process.exit(1);
}
