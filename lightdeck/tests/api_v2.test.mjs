// Test der API v2 von LightDeck Console gegen ein laufendes, headless gestartetes Programm.
//   LDC=ws://127.0.0.1:9999 node lightdeck/tests/api_v2.test.mjs
// Prüft: Info/Fähigkeiten, Projekt laden (über die alte Schnittstelle /loadProject), Funktionen auflisten/starten/stoppen
// mit Ereignissen, Blackout/Grand Master mit Ereignissen, Universe-Werte und -Ereignisse (nur Änderungen), Export,
// unbekannte Methode/ungültige Anfrage, und dass die alte API v1 weiter antwortet.
import WebSocket from 'ws';
import assert from 'node:assert';
import { readFileSync as readFileRen, writeFileSync as writeFileRen, rmSync as rmRen, existsSync as existsRen } from 'node:fs';

const BASE = process.env.LDC || 'ws://127.0.0.1:9999';
const HTTP = BASE.replace(/^ws/, 'http');
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const sleep = (t) => new Promise((r) => setTimeout(r, t));

// Anmeldung über HTTP: liefert Cookie und Token
async function login(body, headers = {}) {
  const r = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const json = await r.json();
  return { status: r.status, json, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

const recent = [];   // letzte empfangene Nachrichten aller Verbindungen (für Fehlermeldungen)
function client(headers = {}) {
  const ws = new WebSocket(BASE + '/api/v2', { headers });
  const events = [];
  const pending = new Map();
  let n = 0;
  ws.on('message', (m) => {
    const msg = JSON.parse(String(m));
    recent.push(String(m).slice(0, 240)); if (recent.length > 8) recent.shift();
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p(msg); } else if (msg.event) events.push(msg);
  });
  // jede Anfrage mit Zeitgrenze: ein hängender Server lässt den Schritt fehlschlagen statt den ganzen Test
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error(`keine Antwort auf ${method} nach 20 s (Server hängt?)`)); }, 20000);
    pending.set(id, (m) => { clearTimeout(t); ok(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const until = async (pred, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const e = events.find(pred); if (e) return e; await sleep(30); } return null; };
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('unexpected-response', (q, res) => j(new Error('HTTP ' + res.statusCode))); ws.on('error', j); });
  return { ws, events, call, until, open };
}

// kleine Show: 1 Generic-RGB-Gerät (3 Kanäle ab DMX 1), 2 Szenen
const qxw = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Workspace>
<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="VirtualConsole">
 <Creator><Name>Q Light Controller Plus</Name><Version>5.4.0</Version><Author>Test</Author></Creator>
 <Engine>
  <InputOutputMap><Universe Name="Universe 1" ID="0"/></InputOutputMap>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>0</ID><Name>Lampe</Name><Universe>0</Universe><Address>0</Address><Channels>3</Channels></Fixture>
  <Function ID="0" Type="Scene" Name="Rot"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,255,1,0,2,0</FixtureVal></Function>
  <Function ID="1" Type="Scene" Name="Blau"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,0,1,0,2,200</FixtureVal></Function>
 </Engine>
 <VirtualConsole><Frame Caption=""/></VirtualConsole>
</Workspace>
`;
let adminCookie = '';
async function loadProject(xml) {
  const b = '----ldc' + Date.now();
  const body = `--${b}\r\nContent-Disposition: form-data; name="qlcprj"; filename="test.qxw"\r\nContent-Type: application/octet-stream\r\n\r\n${xml}\r\n--${b}--\r\n`;
  const r = await fetch(HTTP + '/loadProject', { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${b}`, Cookie: adminCookie }, body });
  assert.ok(r.ok, 'loadProject ' + r.status);
}

const results = [];
const skip = process.env.LDC_SKIP ? new RegExp(process.env.LDC_SKIP) : null; // zum Eingrenzen: LDC_SKIP='Helligkeit|Gruppen'
const only = process.env.LDC_ONLY ? new RegExp(process.env.LDC_ONLY) : null; // nur diese Schritte: LDC_ONLY='Teil-Import'
const step = async (name, fn) => {
  if (skip?.test(name) || (only && !only.test(name))) { console.log('–', name, '(übersprungen)'); return; }
  recent.length = 0;
  try { await fn(); results.push(['✔', name]); console.log('✔', name); } catch (e) {
    results.push(['✘', name]); console.log('✘', name, '\n   ', e.message);
    // zur Fehlersuche: die letzten empfangenen Nachrichten (gekürzt)
    for (const r of recent) console.log('      <', r);
  }
};

await step('Weboberfläche: /app ohne Schrägstrich leitet auf /app/ um (sonst fehlen CSS und JavaScript)', async () => {
  const r = await fetch(HTTP + '/app?kiosk=x', { redirect: 'manual' });
  assert.strictEqual(r.status, 301);
  assert.strictEqual(r.headers.get('location'), '/app/?kiosk=x');
  const css = await fetch(HTTP + '/app/css/ldc.css');
  assert.ok(css.ok && /text\/css/.test(css.headers.get('content-type') || ''), 'CSS unter /app/css/');
});

await step('Gast: Begrüßung, system.info, capabilities, darf nur ansehen', async () => {
  const g = client(); await g.open;
  const hello = await g.until((e) => e.event === 'hello');
  assert.ok(hello && hello.data.api === '2.0' && hello.data.role === 'guest' && hello.data.login === true, JSON.stringify(hello));
  const info = (await g.call('system.info')).result;
  assert.strictEqual(info.name, 'LightDeck Console'); assert.strictEqual(info.fork, true); assert.match(info.qlcVersion, /^5\./);
  const cap = (await g.call('system.capabilities')).result;
  for (const m of ['function.list', 'function.start', 'engine.blackout.set', 'universe.values', 'project.export', 'auth.login']) assert.ok(cap.methods.includes(m), m);
  assert.strictEqual((await g.call('auth.whoami')).result.role, 'guest');
  const net = (await g.call('system.network')).result;
  assert.ok(Array.isArray(net.addresses) && typeof net.hostname === 'string', JSON.stringify(net));
  assert.ok(Array.isArray((await g.call('function.list')).result), 'Gast darf ansehen');
  assert.strictEqual((await g.call('function.start', { id: 0 })).error.code, 'forbidden');
  assert.strictEqual((await g.call('engine.blackout.set', { on: true })).error.code, 'forbidden');
  g.ws.close();
});

await step('Anmeldung als Admin (HTTP → Cookie), falsches Passwort, alte Oberfläche geschützt', async () => {
  assert.strictEqual((await login({ user: 'admin', password: 'falsch' })).status, 401);
  const r = await login({ user: 'admin', password: ADMIN_PW });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.role, 'admin'); assert.ok(r.cookie.startsWith('ldc_session='), r.cookie);
  adminCookie = r.cookie;
  assert.strictEqual((await fetch(HTTP + '/')).status, 401, 'alte Oberfläche ohne Anmeldung');
  assert.strictEqual((await fetch(HTTP + '/', { headers: { Cookie: adminCookie } })).status, 200, 'mit Cookie');
  // Standard-Weboberfläche von QLC+ hat einen Knopf zu LightDeck Console (/app/) – nur prüfbar, wo ihre Dateien installiert sind
  const old = await (await fetch(HTTP + '/', { headers: { Cookie: adminCookie } })).text();
  if (!old.includes('Missing webaccess-v5.html')) assert.ok(/id="ldcAppBtn"[^>]*href="\/app\/"|href="\/app\/"[^>]*id="ldcAppBtn"/.test(old), 'Knopf „LightDeck Console“ in der QLC+-Oberfläche');
  else console.log('    (QLC+-Weboberfläche hier nicht installiert – Knopf zur App wird im Paket geprüft)');
  const basic = 'Basic ' + Buffer.from('admin:' + ADMIN_PW).toString('base64');
  assert.strictEqual((await fetch(HTTP + '/', { headers: { Authorization: basic } })).status, 200, 'mit Basic');
  assert.strictEqual((await fetch(HTTP + '/', { headers: { Authorization: 'Bearer ' + r.json.token } })).status, 200, 'mit Bearer');
});

const a = client({ Cookie: adminCookie }); await a.open;
let autosaveBefore = 'change';
await step('Admin-Verbindung per Cookie', async () => {
  assert.strictEqual((await a.until((e) => e.event === 'hello')).data.role, 'admin');
  assert.deepStrictEqual((await a.call('auth.whoami')).result, { role: 'admin', user: 'admin', login: true });
  // frisches Pult: Autospeichern standardmäßig „bei jeder Änderung“ (Redesign R2)
  autosaveBefore = (await a.call('project.info')).result.autosaveMode;
  assert.strictEqual(autosaveBefore, 'change', 'Standard: bei jeder Änderung');
  // Autospeichern während der Tests aus (eigener Schritt unten; Takt im Test per LDC_AUTOSAVE_TICK_MS verkürzt) – am Ende wieder wie vorher,
  // denn die Einstellung bleibt im Pult gespeichert (die CI startet danach die Browser-Tests gegen denselben Server)
  assert.strictEqual((await a.call('project.autosave.set', { minutes: 0 })).result.autosaveMinutes, 0);
});

await step('Projekt laden (alte Schnittstelle) und Funktionen lesen', async () => {
  await a.call('subscribe', { topics: ['functions', 'engine', 'project', 'universe.1'] });
  await loadProject(qxw);
  await sleep(2500);
  const list = (await a.call('function.list')).result;
  assert.deepStrictEqual(list.map((f) => [f.id, f.name, f.type, f.running]), [[0, 'Rot', 'Scene', false], [1, 'Blau', 'Scene', false]]);
  assert.strictEqual((await a.call('function.get', { id: 1 })).result.name, 'Blau');
});

await step('Funktion starten/stoppen mit Ereignis, Kanalwerte als Änderungen', async () => {
  a.events.length = 0;
  const r = await a.call('function.start', { id: 0 });
  assert.deepStrictEqual(r.result, { id: 0, running: true });
  assert.ok(await a.until((e) => e.event === 'function.state' && e.data.id === 0 && e.data.running), 'Ereignis function.state');
  const uv = await a.until((e) => e.event === 'universe.values' && (e.data.changes?.some(([ch, v]) => ch === 1 && v === 255) || e.data.values?.[0] === 255));
  assert.ok(uv, 'Ereignis universe.values mit Kanal 1 = 255: ' + JSON.stringify(a.events.filter((e) => e.event === 'universe.values').slice(-2)));
  const vals = (await a.call('universe.values', { universe: 1 })).result.values;
  assert.deepStrictEqual(vals.slice(0, 3), [255, 0, 0]);
  await a.call('function.toggle', { id: 0 });
  assert.ok(await a.until((e) => e.event === 'function.state' && e.data.id === 0 && !e.data.running), 'gestoppt');
});

await step('Abo mit encoding base64: ganzes Universe kompakt als b64, nur neu abonnierte Universes werden voll geschickt', async () => {
  const c = client(); await c.open;
  await c.until((e) => e.event === 'hello');
  await c.call('function.start', { id: 0 }).catch(() => {});
  await c.call('subscribe', { topics: ['universe.1'], encoding: 'base64' });
  const full = await c.until((e) => e.event === 'universe.values' && e.data.universe === 1 && e.data.b64);
  assert.ok(full, 'b64 kommt: ' + JSON.stringify(c.events.slice(-2)));
  const bytes = Buffer.from(full.data.b64, 'base64');
  const vals = (await c.call('universe.values', { universe: 1 })).result.values;
  assert.ok(bytes.length >= 3 && bytes.length <= 512, 'Länge ' + bytes.length);
  assert.deepStrictEqual([...bytes], vals.slice(0, bytes.length));
  // erneutes Abo (anderes Thema) schickt das Universe nicht noch einmal voll
  c.events.length = 0;
  await c.call('subscribe', { topics: ['engine'] });
  await sleep(300);
  assert.ok(!c.events.some((e) => e.event === 'universe.values' && (e.data.b64 || e.data.values)), 'kein erneuter Voll-Stand');
  await a.call('function.stop', { id: 0 });
  c.ws.close();
});

await step('Oberfläche: Dateien komprimiert (deflate) mit Prüfwert, unverändert nur 304 ohne Inhalt, keine Speicherung ungeprüft', async () => {
  const r = await fetch(HTTP + '/app/js/live.js', { headers: { 'Accept-Encoding': 'deflate' } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers.get('content-encoding'), 'deflate');
  assert.strictEqual(r.headers.get('cache-control'), 'no-cache');
  const etag = r.headers.get('etag');
  assert.ok(etag, 'ETag');
  const text = await r.text();
  assert.ok(text.includes('LightDeck Console'), 'entpackt lesbar');
  assert.ok(Number(r.headers.get('content-length')) < text.length / 2, 'deutlich kleiner');
  const r2 = await fetch(HTTP + '/app/js/live.js', { headers: { 'If-None-Match': etag } });
  assert.strictEqual(r2.status, 304);
  const r3 = await fetch(HTTP + '/app/js/live.js', { headers: { 'Accept-Encoding': 'identity' } });
  assert.strictEqual(r3.headers.get('content-encoding'), null);
  assert.strictEqual((await r3.text()), text);
});

await step('Blackout und Grand Master mit Ereignissen', async () => {
  a.events.length = 0;
  let r = await a.call('engine.blackout.set', { on: true });
  assert.strictEqual(r.result.blackout, true);
  assert.ok(await a.until((e) => e.event === 'engine.state' && e.data.blackout === true), 'engine.state blackout');
  r = await a.call('engine.blackout.set', { on: false });
  assert.strictEqual(r.result.blackout, false);
  r = await a.call('engine.grandMaster.set', { value: 128 });
  assert.strictEqual(r.result.grandMaster, 128);
  assert.ok(await a.until((e) => e.event === 'engine.state' && e.data.grandMaster === 128), 'engine.state grandMaster');
  await a.call('engine.grandMaster.set', { value: 255 });
});

await step('Zweiter Browser bekommt dieselben Ereignisse, alles stoppen', async () => {
  const b = client(); await b.open;
  await b.call('subscribe', { topics: ['functions'] });
  await a.call('function.start', { id: 1 });
  assert.ok(await b.until((e) => e.event === 'function.state' && e.data.id === 1 && e.data.running), 'zweiter Client sieht Start');
  await a.call('function.stopAll');
  assert.ok(await b.until((e) => e.event === 'function.state' && e.data.id === 1 && !e.data.running), 'zweiter Client sieht Stopp');
  b.ws.close();
});

await step('Projekt exportieren (QLC+-XML), ohne das laufende Projekt zu verändern', async () => {
  const before = (await a.call('project.info')).result;
  const r = await a.call('project.export');
  assert.strictEqual(r.result.format, 'qxw');
  assert.match(r.result.xml, /<Workspace[\s\S]*<Function ID="1" Type="Scene" Name="Blau"/);
  const after = (await a.call('project.info')).result;
  assert.strictEqual(after.modified, before.modified, 'Geändert-Status unverändert');
});

await step('Eigene Projektdaten <LightDeck>: setzen, Ereignis, Export und Wiederladen', async () => {
  a.events.length = 0;
  const room = { width: 12.5, length: 24, roof: 'gable', name: 'Kirche ä€' };
  { const r = (await a.call('project.extra.set', { key: 'room', value: room })).result; assert.deepStrictEqual([r.key, r.saved, Number.isInteger(r.rev)], ['room', false, true]); }
  assert.ok(await a.until((e) => e.event === 'project.extra' && e.data.key === 'room'), 'Ereignis project.extra');
  assert.strictEqual((await a.call('project.info')).result.modified, true, 'Projekt gilt als geändert');
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'room' })).result.value, room);
  const xml = (await a.call('project.export')).result.xml;
  assert.match(xml, /<LightDeck Version="1">\{.*(&quot;|")room(&quot;|").*\}<\/LightDeck>/s, 'Abschnitt im Export');
  await loadProject(qxw); await sleep(2000); // Projekt ohne Abschnitt leert die Daten
  assert.deepStrictEqual((await a.call('project.extra.get')).result, {});
  await loadProject(xml); await sleep(2000); // exportiertes Projekt bringt sie zurück
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'room' })).result.value, room);
  assert.strictEqual((await a.call('project.extra.set', { key: 'room', value: null })).result.key, 'room');
  assert.deepStrictEqual((await a.call('project.extra.get')).result, {});
  assert.strictEqual((await a.call('project.extra.set', { key: '../x', value: 1 })).error.code, 'invalid');
  assert.strictEqual((await a.call('project.extra.set', { key: 'x' })).error.code, 'invalid');
});

await step('Geräte, Gerätedefinition aus der Bibliothek, Intensität einer Funktion', async () => {
  const fx = (await a.call('fixture.list')).result;
  assert.deepStrictEqual(fx.map((f) => [f.id, f.name, f.manufacturer, f.model, f.universe, f.address, f.channels]), [[0, 'Lampe', 'Generic', 'Generic', 1, 1, 3]]);
  // Herstellername: in der installierten Bibliothek aus FixturesMap.xml („Eurolite“), in der Benutzerbibliothek aus der Datei („EuroLite“)
  let def = await a.call('library.definition.get', { manufacturer: 'Eurolite', model: 'LED Super Strobe ABL' });
  if (def.error) def = await a.call('library.definition.get', { manufacturer: 'EuroLite', model: 'LED Super Strobe ABL' });
  if (process.env.LDC_EXPECT_LIBRARY === '1' || !def.error) assert.match(def.result?.xml || JSON.stringify(def), /<FixtureDefinition[\s\S]*LED Super Strobe ABL/);
  else console.log('    (Gerätebibliothek lokal nicht vorhanden – übersprungen)');
  assert.strictEqual((await a.call('library.definition.get', { manufacturer: 'Gibt', model: 'Esnicht' })).error.code, 'notfound');
  assert.strictEqual((await a.call('library.definition.get', {})).error.code, 'invalid');
  // eigene Gerätedefinition speichern (Admin), Dateiname wird geprüft
  const qxf = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE FixtureDefinition>\n<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">\n <Creator><Name>LightDeck Test</Name></Creator>\n <Manufacturer>LightDeck Test</Manufacturer>\n <Model>Testlampe</Model>\n <Type>Dimmer</Type>\n <Channel Name="Dimmer" Preset="IntensityDimmer"/>\n <Mode Name="1 Kanal">\n  <Channel Number="0">Dimmer</Channel>\n </Mode>\n</FixtureDefinition>\n';
  assert.strictEqual((await a.call('library.definition.store', { filename: '../boese.qxf', xml: qxf })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.definition.store', { filename: 'x.txt', xml: qxf })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.definition.store', { filename: 'ldc-test.qxf', xml: 'kein xml' })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.definition.store', { filename: 'ldc-test.qxf', xml: qxf })).result.stored, true);
  assert.match((await a.call('library.definition.get', { manufacturer: 'LightDeck Test', model: 'Testlampe' })).result.xml, /Testlampe/);
  // Intensität: Rot mit 50 % → Kanal 1 = 127/128
  a.events.length = 0;
  assert.strictEqual((await a.call('function.intensity.set', { id: 0, value: 0.5 })).result.intensity, 0.5);
  assert.ok(await a.until((e) => e.event === 'function.intensity' && e.data.id === 0 && e.data.intensity === 0.5));
  await a.call('function.start', { id: 0 });
  await sleep(400);
  const v = (await a.call('universe.values', { universe: 1 })).result.values[0];
  assert.ok(v >= 126 && v <= 128, 'Kanal 1 bei 50 %: ' + v);
  assert.strictEqual((await a.call('function.get', { id: 0 })).result.intensity, 0.5);
  // bleibt nach Stoppen und erneutem Start erhalten (QLC+ löscht beim Stoppen alle Overrides)
  await a.call('function.stop', { id: 0 }); await sleep(300);
  await a.call('function.start', { id: 0 }); await sleep(400);
  const v2 = (await a.call('universe.values', { universe: 1 })).result.values[0];
  assert.ok(v2 >= 126 && v2 <= 128, 'nach Neustart weiter 50 %: ' + v2);
  await a.call('function.intensity.set', { id: 0, value: 1 });
  await sleep(300);
  assert.strictEqual((await a.call('universe.values', { universe: 1 })).result.values[0], 255);
  await a.call('function.stopAll');
  assert.strictEqual((await a.call('function.intensity.set', { id: 0, value: 2 })).error.code, 'invalid');
  assert.strictEqual((await a.call('function.gibtsnicht', { id: 0 })).error.code, 'unknown', 'unbekannte function.* stoppt nichts');
});

await step('Projekt importieren über API v2 (Admin), Gast darf exportieren, nicht importieren', async () => {
  const g = client(); await g.open;
  assert.match((await g.call('project.export')).result.xml, /<Workspace/);
  assert.strictEqual((await g.call('project.import', { xml: qxw })).error.code, 'forbidden');
  g.ws.close();
  a.events.length = 0;
  const xml2 = qxw.replace('Name="Blau"', 'Name="Grün"');
  assert.deepStrictEqual((await a.call('project.import', { xml: xml2 })).result, { loading: true, installedDefinitions: [], modeNotes: [] });
  assert.ok(await a.until((e) => e.event === 'project.state', 5000), 'project.state nach Import');
  await sleep(500);
  assert.strictEqual((await a.call('function.get', { id: 1 })).result.name, 'Grün');
  assert.strictEqual((await a.call('project.import', { xml: 'kein projekt' })).error.code, 'invalid');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Wartung: Betriebsstunden zählen, solange eine Lampe leuchtet, zurücksetzen, Wartungsintervall, Warnungen', async () => {
  const lamp = async () => (await a.call('health.get')).result.lamps.find((l) => l.id === 0);
  await a.call('function.stopAll'); await sleep(400);
  const s0 = (await lamp()).seconds;
  await sleep(1200);
  assert.ok((await lamp()).seconds - s0 <= 1, 'aus: zählt nicht');
  await a.call('function.start', { id: 0 }); await sleep(2500);
  const s1 = (await lamp()).seconds;
  assert.ok(s1 - s0 >= 1, `an: zählt (${s0} → ${s1})`);
  await a.call('function.stopAll'); await sleep(400);
  const r = (await a.call('health.hours.reset', { id: 0 })).result;
  assert.strictEqual(r.lamps.find((l) => l.id === 0).seconds, 0);
  assert.strictEqual((await a.call('health.service.set', { hours: 500 })).result.serviceHours, 500);
  assert.strictEqual((await a.call('health.service.set', { hours: -1 })).error?.code, 'invalid');
  await a.call('health.service.set', { hours: 0 });
  // ohne gewählten Ausgang: Hinweis für das Universe mit Lampen
  const w = (await a.call('health.get')).result.warnings;
  assert.ok(Array.isArray(w) && w.every((x) => typeof x.text === 'string' && x.kind), JSON.stringify(w));
});

await step('Präsentation: Lied → Stimmung, Regel auf Folientext, HTTP-Auslöser mit Schlüssel, presentation.event', async () => {
  const running = async (id) => (await a.call('function.get', { id })).result.running;
  await a.call('function.stopAll'); await sleep(300);
  await a.call('project.extra.set', { key: 'songMoods', value: [{ title: 'Großer Gott', function: 0 }] });
  await a.call('project.extra.set', { key: 'presentation', value: { enabled: true, source: 'http', songMoods: true, fade: 0,
    rules: [{ when: 'slide', text: 'Segen', action: 'start', function: 1 }] } });
  const k = (await a.call('presentation.key.get')).result;
  assert.match(k.key, /^[a-z0-9]{16}$/);
  const hit = (q) => fetch(`${HTTP}/api/v2/present?${new URLSearchParams(q)}`);
  assert.strictEqual((await hit({ key: 'falsch', song: 'x' })).status, 403, 'falscher Schlüssel');
  const r1 = await (await hit({ key: k.key, song: 'Großer Gott, wir loben dich', slide: 'Strophe 1' })).json();
  assert.strictEqual(r1.ok, true);
  await sleep(300);
  assert.strictEqual(await running(0), true, 'Stimmung zum Lied läuft (Titel enthält den gemerkten)');
  assert.strictEqual(await running(1), false);
  await hit({ key: k.key, slide: 'Und nun der Segen' }); await sleep(300);
  assert.strictEqual(await running(1), true, 'Regel „Segen“ startet Funktion 1');
  const st = (await a.call('presentation.state')).result;
  assert.strictEqual(st.song, 'Großer Gott, wir loben dich');
  assert.strictEqual(st.mood, 'Rot');
  // Gast darf nicht auslösen
  const g = client(); await g.open;
  assert.strictEqual((await g.call('presentation.event', { song: 'x' })).error.code, 'forbidden');
  await a.call('project.extra.set', { key: 'presentation', value: { enabled: false } });
  assert.strictEqual((await hit({ key: k.key, song: 'y' })).status, 409, 'aus: abgelehnt');
  await a.call('function.stopAll'); await sleep(300);
});

await step('Planer: ChurchTools-Termine und Ablauf holen (Token bleibt im Gerät), Prüfungen', async () => {
  const http = await import('node:http');
  let auth = '';
  const srv = http.createServer((req, res) => {
    auth = req.headers.authorization || '';
    res.setHeader('Content-Type', 'application/json');
    if (auth !== 'Login geheim123') { res.statusCode = 401; res.end('{}'); return; }
    if (req.url.startsWith('/api/events?')) res.end(JSON.stringify({ data: [{ id: 42, name: 'Gottesdienst', startDate: '2026-12-13T09:30:00Z' }] }));
    else if (req.url === '/api/events/42/agenda') res.end(JSON.stringify({ data: { items: [
      { type: 'header', title: 'Beginn' }, { type: 'song', title: 'Lied', song: { title: 'Großer Gott' } }, { type: 'normal', title: 'Predigt', note: 'Pastor' }] } }));
    else { res.statusCode = 404; res.end('{}'); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.strictEqual((await a.call('planner.churchtools.settings.set', { url: 'ftp://x' })).error.code, 'invalid');
    const s = (await a.call('planner.churchtools.settings.set', { url: url + '/', token: 'geheim123' })).result;
    assert.deepStrictEqual(s, { url, hasToken: true }, 'Token wird nicht zurückgegeben');
    assert.deepStrictEqual((await a.call('planner.churchtools.settings.get')).result, { url, hasToken: true });
    const ev = (await a.call('planner.churchtools.events')).result;
    assert.deepStrictEqual(ev, [{ id: 42, name: 'Gottesdienst', start: '2026-12-13T09:30:00Z' }]);
    assert.strictEqual(auth, 'Login geheim123');
    const items = (await a.call('planner.churchtools.agenda', { event: 42 })).result;
    assert.deepStrictEqual(items.map((x) => [x.title, x.type]), [['Beginn', 'header'], ['Großer Gott', 'song'], ['Predigt', 'item']]);
    await a.call('planner.churchtools.settings.set', { url, token: 'falsch' });
    assert.strictEqual((await a.call('planner.churchtools.events')).error.code, 'forbidden', 'falscher Token');
    const g = client(); await g.open;
    assert.strictEqual((await g.call('planner.churchtools.events')).error.code, 'forbidden', 'Gast nicht');
  } finally {
    await a.call('planner.churchtools.settings.set', { url: '', token: '' });
    srv.close();
  }
});

await step('Abgleich: Layouts mit Revision (Konflikt statt still überschreiben), Live-Werte ab Bediener, Umbenennen meldet sich, cue.get mit rev', async () => {
  const g0 = (await a.call('project.extra.get', { key: 'layouts' })).result;
  assert.ok(Number.isInteger(g0.rev), 'Revision bei project.extra.get');
  const s1 = (await a.call('project.extra.set', { key: 'layouts', value: [{ id: 'A' }], ifRev: g0.rev })).result;
  assert.ok(s1.rev > g0.rev, 'neue Revision nach dem Speichern');
  const c = await a.call('project.extra.set', { key: 'layouts', value: [{ id: 'B' }], ifRev: g0.rev });   // veraltete Grundlage
  assert.strictEqual(c.error.code, 'conflict');
  assert.deepStrictEqual(c.error.data.value, [{ id: 'A' }], 'aktueller Stand im Konflikt mitgeliefert');
  assert.strictEqual(c.error.data.rev, s1.rev);
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'layouts' })).result.value, [{ id: 'A' }], 'nicht überschrieben');
  assert.ok((await a.call('project.extra.set', { key: 'layouts', value: [] })).result, 'ohne ifRev wie bisher');
  // Live-Werte (Tempo/Submaster): ab Bediener, nicht für Gäste
  await a.call('auth.pin.set', { role: 'operator', pin: '5656' });
  const o = client(); await o.open; await o.call('auth.login', { pin: '5656' });
  assert.deepStrictEqual((await o.call('project.live.set', { item: 'w1', value: 132 })).result, { item: 'w1', value: 132 });
  assert.strictEqual((await a.call('project.extra.get', { key: 'layoutLive' })).result.value.w1, 132);
  assert.strictEqual((await o.call('project.extra.set', { key: 'layouts', value: [] })).error.code, 'forbidden', 'Layouts weiter ab Techniker');
  const g = client(); await g.open;
  assert.strictEqual((await g.call('project.live.set', { item: 'w1', value: 1 })).error.code, 'forbidden');
  assert.strictEqual((await o.call('project.live.set', { item: 'w1', value: 'x' })).error.code, 'invalid');
  await o.call('project.live.set', { item: 'w1', value: null });
  o.ws.close(); g.ws.close(); await a.call('auth.pin.set', { role: 'operator', pin: null });
  // Umbenennen: anderes Gerät bekommt function.changed und function.list
  const b = client({ Cookie: adminCookie }); await b.open; await b.call('subscribe', { topics: ['functions'] });
  b.events.length = 0;
  await a.call('function.rename', { id: 1, name: 'Blau2' });
  assert.ok(await b.until((e) => e.event === 'function.changed' && e.data.id === 1, 3000), 'function.changed');
  assert.ok(await b.until((e) => e.event === 'function.list', 3000), 'function.list');
  await a.call('function.rename', { id: 1, name: 'Blau' });
  b.ws.close();
});

await step('Ablauf (Cue-Liste): Weiter, Zurück, Sprung, Notizen, Ereignis cue.state', async () => {
  const chaser = `  <Function ID="2" Type="Chaser" Name="Gottesdienst-Ablauf"><Speed FadeIn="0" FadeOut="0" Duration="4294967294"/>
   <Direction>Forward</Direction><RunOrder>SingleShot</RunOrder><SpeedModes FadeIn="Default" FadeOut="Default" Duration="Common"/>
   <Step Number="0" FadeIn="0" Hold="0" FadeOut="0" Note="Einzug">0</Step>
   <Step Number="1" FadeIn="0" Hold="0" FadeOut="0" Note="Evangelium">1</Step>
   <Step Number="2" FadeIn="0" Hold="0" FadeOut="0" Note="Segen">0</Step>
  </Function>
 </Engine>`;
  a.events.length = 0;
  await a.call('project.import', { xml: qxw.replace(' </Engine>', chaser) });
  assert.ok(await a.until((e) => e.event === 'project.state', 5000)); await sleep(800);
  const c = (await a.call('cue.get', { id: 2 })).result;
  assert.strictEqual(c.name, 'Gottesdienst-Ablauf'); assert.strictEqual(c.running, false); assert.strictEqual(c.step, -1);
  assert.deepStrictEqual(c.steps.map((s) => [s.index, s.name, s.note]), [[0, 'Rot', 'Einzug'], [1, 'Blau', 'Evangelium'], [2, 'Rot', 'Segen']]);
  assert.strictEqual((await a.call('cue.get', { id: 0 })).error.code, 'notfound', 'Szene ist kein Ablauf');
  a.events.length = 0;
  assert.deepStrictEqual((await a.call('cue.go', { id: 2 })).result, { id: 2, running: true, step: 0, paused: false });
  assert.ok(await a.until((e) => e.event === 'cue.state' && e.data.id === 2 && e.data.step === 0), 'cue.state Schritt 0');
  await sleep(300);
  assert.deepStrictEqual((await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3), [255, 0, 0], 'Rot');
  assert.strictEqual((await a.call('cue.go', { id: 2 })).result.step, 1);
  assert.ok(await a.until((e) => e.event === 'cue.state' && e.data.step === 1), 'cue.state Schritt 1');
  await sleep(300);
  assert.deepStrictEqual((await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3), [0, 0, 200], 'Blau');
  assert.strictEqual((await a.call('cue.back', { id: 2 })).result.step, 0);
  assert.ok(await a.until((e) => e.event === 'cue.state' && e.data.step === 0 && a.events.indexOf(e) > 1), 'zurück auf 0');
  assert.strictEqual((await a.call('cue.goto', { id: 2, step: 2 })).result.step, 2);
  assert.ok(await a.until((e) => e.event === 'cue.state' && e.data.step === 2), 'Sprung auf 2');
  assert.strictEqual((await a.call('cue.get', { id: 2 })).result.step, 2);
  assert.strictEqual((await a.call('cue.goto', { id: 2, step: 9 })).error.code, 'invalid');
  assert.strictEqual((await a.call('cue.stop', { id: 2 })).result.running, false);
  assert.ok(await a.until((e) => e.event === 'function.state' && e.data.id === 2 && !e.data.running), 'gestoppt');
  // schnell hintereinander (QLC+ springt erst im nächsten Takt): jedes „Weiter“ zählt, auch direkt nach dem Start
  await sleep(200);
  const quick = [];
  for (let i = 0; i < 3; i++) quick.push((await a.call('cue.go', { id: 2 })).result.step);
  assert.deepStrictEqual(quick, [0, 1, 2], 'drei schnelle „Weiter“: ' + quick);
  await sleep(300);
  assert.strictEqual((await a.call('cue.get', { id: 2 })).result.step, 2, 'QLC+ steht auf Schritt 2');
  assert.strictEqual((await a.call('cue.back', { id: 2 })).result.step, 1);
  assert.strictEqual((await a.call('cue.back', { id: 2 })).result.step, 0, 'zweimal schnell zurück');
  await sleep(300);
  assert.strictEqual((await a.call('cue.get', { id: 2 })).result.step, 0);
  await a.call('cue.stop', { id: 2 }); await sleep(200);
  const g = client(); await g.open;
  assert.strictEqual((await g.call('cue.go', { id: 2 })).error.code, 'forbidden', 'Gast darf nicht weiterschalten');
  assert.strictEqual((await g.call('cue.get', { id: 2 })).result.count, 3, 'Gast darf ansehen');
  g.ws.close();
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Einrichten: Szene anlegen, Werte ändern, aufnehmen, umbenennen, löschen, Rückgängig, Konflikt', async () => {
  a.events.length = 0;
  // anlegen mit Werten
  const s = (await a.call('scene.create', { name: 'Grün', values: [{ fixture: 0, channel: 1, value: 180 }] })).result;
  assert.strictEqual(s.name, 'Grün'); assert.deepStrictEqual(s.values, [{ fixture: 0, channel: 1, value: 180 }]);
  assert.ok(await a.until((e) => e.event === 'function.list'), 'function.list nach Anlegen');
  assert.strictEqual((await a.call('scene.create', { name: 'Grün' })).error.code, 'invalid', 'Name doppelt');
  assert.strictEqual((await a.call('scene.create', { name: 'X', values: [{ fixture: 0, channel: 9, value: 1 }] })).error.code, 'invalid', 'Kanal gibt es nicht');
  // Werte ändern (ein Kanal dazu, einer weg) mit Revision
  const rev = (await a.call('scene.get', { id: s.id })).result.rev;
  const s2 = (await a.call('scene.values.set', { id: s.id, rev, values: [{ fixture: 0, channel: 2, value: 50 }, { fixture: 0, channel: 1, value: null }] })).result;
  assert.deepStrictEqual(s2.values, [{ fixture: 0, channel: 2, value: 50 }]);
  assert.ok(s2.rev > rev, 'Revision steigt');
  assert.ok(await a.until((e) => e.event === 'function.changed' && e.data.id === s.id), 'function.changed');
  assert.strictEqual((await a.call('scene.values.set', { id: s.id, rev, values: [] })).error.code, 'conflict', 'alte Revision → Konflikt');
  // Rückgängig: Kanal 1 wieder da, Kanal 2 wieder weg (eine Änderung = ein Schritt)
  await a.call('project.undo'); await sleep(300);
  assert.deepStrictEqual((await a.call('scene.get', { id: s.id })).result.values, [{ fixture: 0, channel: 1, value: 180 }], 'nach Rückgängig');
  await a.call('project.redo'); await sleep(300);
  assert.deepStrictEqual((await a.call('scene.get', { id: s.id })).result.values, [{ fixture: 0, channel: 2, value: 50 }], 'nach Wiederholen');
  // umbenennen
  assert.strictEqual((await a.call('function.rename', { id: s.id, name: 'Grünlich' })).result.name, 'Grünlich');
  assert.strictEqual((await a.call('function.rename', { id: s.id, name: 'Rot' })).error.code, 'invalid', 'Name vergeben');
  // „Stimmung speichern“: Rot läuft → Aufnahme enthält Rot (vor dem Master)
  await a.call('function.start', { id: 0 }); await a.call('engine.grandMaster.set', { value: 100 }); await sleep(400);
  const cap = (await a.call('scene.create', { name: 'Stimmung 1', capture: {} })).result;
  assert.deepStrictEqual(cap.values, [{ fixture: 0, channel: 0, value: 255 }, { fixture: 0, channel: 1, value: 0 }, { fixture: 0, channel: 2, value: 0 }]);
  await a.call('function.stopAll'); await a.call('engine.grandMaster.set', { value: 255 }); await sleep(300);
  assert.strictEqual((await a.call('scene.create', { name: 'Stimmung 2', capture: {} })).error.code, 'invalid', 'nichts leuchtet');
  // vorhandene Szene mit dem jetzigen Stand füllen: Rot läuft, Fader für die Lampe auf 100
  await a.call('function.start', { id: 0 }); await sleep(400);
  const cap2 = (await a.call('scene.capture', { id: s.id })).result;
  assert.deepStrictEqual(cap2.values, [{ fixture: 0, channel: 0, value: 255 }, { fixture: 0, channel: 1, value: 0 }, { fixture: 0, channel: 2, value: 0 }], 'Stand übernommen');
  await a.call('function.stopAll'); await sleep(200);
  // Rechte: Bediener darf nicht einrichten
  await a.call('auth.pin.set', { role: 'operator', pin: '5555' });
  const o = client(); await o.open; await o.call('auth.login', { pin: '5555' });
  assert.strictEqual((await o.call('scene.create', { name: 'Y' })).error.code, 'forbidden');
  assert.strictEqual((await o.call('function.delete', { id: s.id })).error.code, 'forbidden');
  assert.strictEqual((await o.call('scene.get', { id: s.id })).result.name, 'Grünlich', 'ansehen darf jeder');
  o.ws.close(); await a.call('auth.pin.set', { role: 'operator', pin: null });
  // löschen (auch aus Chasern über den FunctionManager) und Rückgängig
  assert.deepStrictEqual((await a.call('function.delete', { id: s.id })).result, { id: s.id, deleted: true });
  assert.strictEqual((await a.call('scene.get', { id: s.id })).error.code, 'notfound');
  await a.call('project.undo'); await sleep(400);
  assert.strictEqual((await a.call('scene.get', { id: s.id })).result.name, 'Grünlich', 'Löschen rückgängig');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Patch: Bibliothek durchsuchen, Geräte anlegen/verschieben/umbenennen/löschen, Konflikte, Rückgängig', async () => {
  await a.call('subscribe', { topics: ['fixtures'] });
  // Bibliothek
  const hits = (await a.call('library.search', { q: 'super strobe abl' })).result;
  assert.ok(hits.total >= 1, JSON.stringify(hits));
  const lib = hits.items.find((i) => i.model === 'LED Super Strobe ABL');
  const modes = (await a.call('library.modes', { manufacturer: lib.manufacturer, model: lib.model })).result;
  assert.deepStrictEqual(modes.modes.slice(0, 2), [{ name: '7 Channel', channels: 7 }, { name: '13 Channel', channels: 13 }]);
  // anlegen: Konflikt mit „Lampe“ (Kanal 1–3) wird gemeldet
  a.events.length = 0;
  const c = await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '7 Channel', name: 'Strobe', universe: 1, address: 2 });
  assert.strictEqual(c.error.code, 'conflict'); assert.strictEqual(c.error.data.conflicts[0].name, 'Lampe');
  const add = (await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '7 Channel', name: 'Strobe', universe: 1, address: 10 })).result;
  assert.deepStrictEqual(add.fixtures.map((f) => [f.name, f.address, f.channels]), [['Strobe', 10, 7]]);
  assert.ok(await a.until((e) => e.event === 'fixture.list'), 'Ereignis fixture.list');
  // mehrere Dimmer mit Abstand
  const dims = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Dimmer', universe: 1, address: 20, channels: 2, quantity: 3, gap: 1 })).result;
  assert.deepStrictEqual(dims.fixtures.map((f) => [f.address, f.channels]), [[20, 2], [23, 2], [26, 2]]);
  // verschieben mit Konflikt, dann frei; umbenennen; Revision
  const strobe = add.fixtures[0];
  assert.strictEqual((await a.call('fixture.update', { id: strobe.id, address: 21 })).error.code, 'conflict');
  const up = (await a.call('fixture.update', { id: strobe.id, rev: strobe.rev, address: 40, name: 'Strobe Bühne' })).result;
  assert.deepStrictEqual([up.address, up.name], [40, 'Strobe Bühne']);
  assert.ok(up.rev > strobe.rev, 'Revision steigt');
  assert.strictEqual((await a.call('fixture.update', { id: strobe.id, rev: strobe.rev, name: 'X' })).error.code, 'conflict', 'alte Revision');
  assert.strictEqual((await a.call('fixture.update', { id: strobe.id, name: 'Lampe' })).error.code, 'invalid', 'Name vergeben');
  // Szene mit dem Strobe, dann Gerät löschen: Szenenwerte verschwinden mit (FixtureManager), Rückgängig holt beides zurück
  const sc = (await a.call('scene.create', { name: 'Blitz', values: [{ fixture: strobe.id, channel: 0, value: 255 }] })).result;
  assert.deepStrictEqual((await a.call('fixture.remove', { id: strobe.id })).result, { id: strobe.id, deleted: true });
  assert.deepStrictEqual((await a.call('scene.get', { id: sc.id })).result.values, [], 'Werte des gelöschten Geräts entfernt');
  assert.deepStrictEqual((await a.call('fixture.list')).result.map((f) => f.name).sort(), ['Dimmer [3]', 'Dimmer [4]', 'Dimmer [5]', 'Lampe'], 'nur das gewünschte Gerät gelöscht');
  await a.call('project.undo'); await sleep(400);
  assert.strictEqual((await a.call('fixture.list')).result.find((f) => f.id === strobe.id)?.name, 'Strobe Bühne', 'Gerät wieder da');
  assert.deepStrictEqual((await a.call('scene.get', { id: sc.id })).result.values, [{ fixture: strobe.id, channel: 0, value: 255 }], 'Szenenwert wieder da');
  // ungültige Eingaben
  assert.strictEqual((await a.call('fixture.add', { manufacturer: 'Gibt', model: 'Nicht', mode: 'x', name: 'a', universe: 1, address: 1 })).error.code, 'notfound');
  assert.strictEqual((await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '7 Channel', name: 'a', universe: 1, address: 510 })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '7 Channel', name: 'a', universe: 9, address: 1 })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.remove', { id: 999 })).error.code, 'notfound');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Kanal-Eigenschaften: Überblenden, HTP/LTP, Kennlinie – wirkt in QLC+', async () => {
  const g = (await a.call('fixture.channels.get', { id: 0 })).result;
  assert.strictEqual(g.channels.length, 3);
  assert.deepStrictEqual([g.channels[0].canFade, g.channels[0].precedence], [true, 'auto']);
  const r = (await a.call('fixture.channels.set', { id: 0, channels: [{ index: 0, canFade: false, precedence: g.channels[0].intensity ? 'ltp' : 'htp' }] })).result;
  assert.deepStrictEqual([r.channels[0].canFade, r.channels[0].precedence], [false, g.channels[0].intensity ? 'ltp' : 'htp']);
  assert.match((await a.call('project.export')).result.xml, g.channels[0].intensity ? /<ForcedLTP>0<\/ForcedLTP>/ : /<ForcedHTP>0<\/ForcedHTP>/);
  assert.strictEqual((await a.call('fixture.channels.set', { id: 0, channels: [{ index: 9 }] })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.channels.set', { id: 0, channels: [{ index: 0, precedence: 'x' }] })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.channels.set', { id: 0, channels: [{ index: 0, modifier: 'Gibt es nicht' }] })).error.code, 'notfound');
  if (process.env.LDC_EXPECT_PLUGINS === '1') assert.ok(g.modifiers.length > 0, 'mitgelieferte Kennlinien');
  const inv = g.modifiers.find((m) => /invert/i.test(m));
  if (inv) {
    await a.call('fixture.channels.set', { id: 0, channels: [{ index: 1, modifier: inv }] });
    await a.call('engine.override.set', { key: 'kl', values: [{ universe: 1, address: 2, value: 0 }] }); await sleep(300);
    assert.strictEqual((await a.call('universe.values', { universe: 1 })).result.values[1], 255, 'invertiert: 0 → 255');
    await a.call('engine.override.clear', { key: 'kl' });
  } else console.log('    (keine Kennlinien im lokalen Build – übersprungen)');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Gruppen: anlegen, umbenennen, Mitglieder ändern, löschen, Rückgängig', async () => {
  const d = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Wand', universe: 1, address: 30, channels: 1, quantity: 3 })).result.fixtures.map((f) => f.id);
  a.events.length = 0;
  const g = (await a.call('group.create', { name: 'Wandlicht', fixtures: [d[0], d[1]] })).result;
  assert.strictEqual(g.name, 'Wandlicht'); assert.deepStrictEqual(g.fixtures.slice().sort(), [d[0], d[1]].sort());
  assert.ok(await a.until((e) => e.event === 'group.list'), 'Ereignis group.list');
  assert.strictEqual((await a.call('group.create', { name: 'Wandlicht', fixtures: [d[2]] })).error.code, 'invalid', 'Name doppelt');
  assert.strictEqual((await a.call('group.create', { name: 'X', fixtures: [999] })).error.code, 'invalid', 'Gerät fehlt');
  const up = (await a.call('group.update', { id: g.id, name: 'Wände', fixtures: [d[1], d[2], 0] })).result;
  assert.strictEqual(up.name, 'Wände'); assert.deepStrictEqual(up.fixtures.slice().sort(), [0, d[1], d[2]].sort());
  await a.call('project.undo'); await sleep(300);
  const back = (await a.call('group.list')).result.find((x) => x.id === g.id);
  assert.deepStrictEqual([back.name, back.fixtures.slice().sort()], ['Wandlicht', [d[0], d[1]].sort()], 'Rückgängig: Name und Mitglieder');
  // Raster für RGB-Muster: 3 Lampen in 2 Spalten, als Schlangenlinie (2. Reihe rückwärts), nach Adresse sortiert
  await a.call('group.update', { id: g.id, fixtures: [d[2], d[0], d[1]] });
  const lay = (await a.call('group.layout', { id: g.id, columns: 2, snake: true })).result;
  assert.deepStrictEqual([lay.columns, lay.rows], [2, 2]);
  const at = (x, y) => lay.grid.find((c) => c[0] === x && c[1] === y)?.[2];
  assert.deepStrictEqual([at(0, 0), at(1, 0), at(1, 1)], [d[0], d[1], d[2]], JSON.stringify(lay.grid));
  const row = (await a.call('group.layout', { id: g.id, columns: 3 })).result;
  assert.deepStrictEqual([row.columns, row.rows, row.grid.map((c) => c[2])], [3, 1, [d[0], d[1], d[2]]]);
  assert.strictEqual((await a.call('group.layout', { id: g.id, columns: 0 })).error.code, 'invalid');
  // von Hand: Zellen frei setzen (z. B. nach Ziehen in der Oberfläche) – 2 × 2 mit einer Lücke
  const man = (await a.call('group.layout', { id: g.id, columns: 2, rows: 2, cells: [[1, 0, d[0], 0], [0, 1, d[1], 0], [1, 1, d[2], 0]] })).result;
  assert.deepStrictEqual([man.columns, man.rows, man.grid.map((c) => c.join(':')).sort()], [2, 2, [`0:1:${d[1]}:0`, `1:0:${d[0]}:0`, `1:1:${d[2]}:0`].sort()]);
  for (const bad of [[[0, 0, d[0], 0], [0, 0, d[1], 0]], [[0, 0, d[0], 0], [1, 0, d[0], 0]], [[1024, 0, d[0], 0]], [[0, 0, 999, 0]], [[0, 0, d[0], 3]]])
    assert.strictEqual((await a.call('group.layout', { id: g.id, columns: 2, rows: 2, cells: bad })).error.code, 'invalid', JSON.stringify(bad));
  // außerhalb des Rasters erlaubt: „noch nicht eingeordnet“, die Lampe bleibt in der Gruppe
  const out = (await a.call('group.layout', { id: g.id, columns: 2, rows: 2, cells: [[1, 0, d[0], 0], [0, 1, d[1], 0], [0, 5, d[2], 0]] })).result;
  assert.ok(out.grid.some((c) => c[2] === d[2] && c[1] === 5) && out.fixtures.includes(d[2]), JSON.stringify(out));
  assert.deepStrictEqual((await a.call('group.delete', { id: g.id })).result, { id: g.id, deleted: true });
  assert.deepStrictEqual((await a.call('group.list')).result, []);
  await a.call('project.undo'); await sleep(300);
  assert.strictEqual((await a.call('group.list')).result.length, 1, 'Löschen rückgängig');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Helligkeit für Lampen (engine.level.set): HTP mit Szenen, mehrere Fader, freigeben', async () => {
  a.events.length = 0;
  const uv = async () => (await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3);
  assert.deepStrictEqual((await a.call('engine.level.set', { key: 'fader-altar', fixtures: [0], value: 100 })).result, { key: 'fader-altar', value: 100 });
  assert.ok(await a.until((e) => e.event === 'engine.level' && e.data.key === 'fader-altar' && e.data.value === 100), 'Ereignis engine.level');
  await sleep(300);
  assert.deepStrictEqual(await uv(), [100, 100, 100]);
  await a.call('engine.level.set', { key: 'fader-2', fixtures: [0], value: 150 }); await sleep(300);
  assert.deepStrictEqual(await uv(), [150, 150, 150], 'höchster Wert gilt');
  await a.call('function.start', { id: 0 }); await sleep(300);
  assert.deepStrictEqual(await uv(), [255, 150, 150], 'HTP mit der Szene Rot');
  assert.deepStrictEqual((await a.call('engine.get')).result.levels, { 'fader-altar': 100, 'fader-2': 150 });
  await a.call('function.stopAll');
  await a.call('engine.level.set', { key: 'fader-2', fixtures: [0], value: 0 }); await sleep(300);
  assert.deepStrictEqual(await uv(), [100, 100, 100]);
  await a.call('engine.level.set', { key: 'fader-altar', fixtures: [], value: 0 }); await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 0, 0], 'freigegeben');
  assert.deepStrictEqual((await a.call('engine.get')).result.levels, {});
  assert.strictEqual((await a.call('engine.level.set', { key: 'x', fixtures: [999], value: 5 })).error.code, 'invalid');
  assert.strictEqual((await a.call('engine.level.set', { key: 'x y', fixtures: [0], value: 5 })).error.code, 'invalid');
  assert.strictEqual((await a.call('engine.level.set', { key: 'x', fixtures: [0], value: 300 })).error.code, 'invalid');
});

await step('Laufende Szene bearbeiten: niedrigere Werte kommen an (kein „höchster gewinnt“), Lampe herausnehmen wird dunkel; Gruppen der Szene', async () => {
  await a.call('function.stopAll'); await sleep(300);
  const s = (await a.call('scene.create', { name: 'LiveEdit', values: [{ fixture: 0, channel: 1, value: 200 }] })).result;
  const fx = (await a.call('fixture.list')).result.find((f) => f.id === 0);
  const ch1 = async () => (await a.call('universe.values', { universe: fx.universe })).result.values[fx.address];   // Kanal 1 = Adresse + 1
  await a.call('function.start', { id: s.id }); await sleep(500);
  assert.strictEqual(await ch1(), 200, 'läuft');
  await a.call('scene.values.set', { id: s.id, values: [{ fixture: 0, channel: 1, value: 30 }] }); await sleep(300);
  assert.strictEqual(await ch1(), 30, 'gesenkt kommt an');
  await a.call('scene.values.set', { id: s.id, values: [{ fixture: 0, channel: 1, value: 120 }] }); await sleep(300);
  assert.strictEqual(await ch1(), 120, 'erhöht kommt an');
  await a.call('scene.values.set', { id: s.id, values: [{ fixture: 0, channel: 1, value: null }] }); await sleep(300);
  assert.strictEqual(await ch1(), 0, 'herausgenommen: dunkel');
  assert.deepStrictEqual((await a.call('scene.get', { id: s.id })).result.fixtures, [], 'Lampe nicht mehr in der Szene');
  // Gruppen der Szene setzen (für die Gruppen-Karten im Editor)
  const g = (await a.call('group.list')).result[0];
  if (g) {
    assert.deepStrictEqual((await a.call('scene.values.set', { id: s.id, values: [], groups: [g.id] })).result.groups, [g.id]);
    assert.deepStrictEqual((await a.call('scene.get', { id: s.id })).result.groups, [g.id]);
  }
  assert.strictEqual((await a.call('scene.values.set', { id: s.id, values: [], groups: [9999] })).error.code, 'invalid', 'unbekannte Gruppe');
  await a.call('function.stop', { id: s.id }); await a.call('function.delete', { id: s.id }); await sleep(200);
});

await step('Alles freigeben (engine.releaseAll): Übersteuerungen und Helligkeits-Fader weg, Ereignisse an alle, Szenen laufen weiter; Rechte', async () => {
  const fx = (await a.call('fixture.list')).result.find((f) => f.id === 0);
  await a.call('function.start', { id: 0 });
  await a.call('engine.override.set', { key: 'quick-x', values: [{ fixture: 0, channel: 1, value: 99 }] });
  await a.call('engine.override.set', { key: 'dmxtest', values: [{ universe: fx.universe, address: fx.address + 2, value: 77 }] });
  await a.call('engine.level.set', { key: 'faX', value: 100, fixtures: [0] });
  await sleep(300);
  const e0 = (await a.call('engine.get')).result;
  assert.deepStrictEqual([e0.overrides.sort(), Object.keys(e0.levels)], [['dmxtest', 'quick-x'], ['faX']]);
  a.events.length = 0;
  const r = (await a.call('engine.releaseAll')).result;
  assert.deepStrictEqual([r.overrides.sort(), r.levels], [['dmxtest', 'quick-x'], ['faX']]);
  const e1 = (await a.call('engine.get')).result;
  assert.deepStrictEqual([e1.overrides, e1.levels], [[], {}], 'alles frei');
  assert.ok(await a.until((e) => e.event === 'engine.override' && e.data.key === 'quick-x' && e.data.active === false), 'Ereignis Übersteuerung frei');
  assert.ok(await a.until((e) => e.event === 'engine.level' && e.data.key === 'faX' && e.data.value === 0), 'Ereignis Fader frei');
  assert.strictEqual((await a.call('function.get', { id: 0 })).result.running, true, 'Szene läuft weiter');
  assert.deepStrictEqual((await a.call('engine.releaseAll')).result, { overrides: [], levels: [] }, 'nichts mehr zu tun');
  const g = client(); await g.open;
  assert.strictEqual((await g.call('engine.releaseAll')).error.code, 'forbidden', 'Gast darf nicht');
  g.ws.close();
  await a.call('function.stopAll');
});

await step('Mischpult der QLC+-Oberfläche (Simple Desk): erscheint als Übersteuerung, lässt sich über die App freigeben (einzeln und mit „Alles freigeben“)', async () => {
  await a.call('function.stopAll'); await sleep(200);
  const fx = (await a.call('fixture.list')).result.find((f) => f.id === 0);
  const addr = (fx.universe - 1) * 512 + fx.address + 1;   // Kanal 1 der Lampe, absolut ab 1
  const out = async () => (await a.call('universe.values', { universe: fx.universe })).result.values[fx.address];
  const v1 = new WebSocket(BASE + '/qlcplusWS', { headers: { Cookie: adminCookie } }); await new Promise((r) => v1.on('open', r));
  const setSd = async (v) => { v1.send(`CH|${addr}|${v}`); await sleep(400); };
  await setSd(180);
  assert.strictEqual(await out(), 180, 'Simple Desk wirkt');
  assert.ok((await a.call('engine.get')).result.overrides.includes('qlc-simpledesk'), 'als Übersteuerung sichtbar');
  // einzeln freigeben
  await a.call('engine.override.clear', { key: 'qlc-simpledesk' }); await sleep(400);
  assert.strictEqual(await out(), 0, 'freigegeben');
  assert.ok(!(await a.call('engine.get')).result.overrides.includes('qlc-simpledesk'));
  // „Alles freigeben“ nimmt es auch mit
  await setSd(90);
  assert.strictEqual(await out(), 90);
  const r = (await a.call('engine.releaseAll')).result;
  assert.ok(r.overrides.includes('qlc-simpledesk'), JSON.stringify(r)); await sleep(400);
  assert.strictEqual(await out(), 0, 'Alles freigeben');
  assert.strictEqual((await a.call('engine.override.set', { key: 'qlc-simpledesk', values: [{ fixture: 0, channel: 0, value: 1 }] })).error.code, 'invalid', 'nur freigeben');
  v1.close();
});

await step('Automatische Sicherung: jetzt sichern (mit geöffnetem Projekt), Liste, holen, Einstellungen, nur Admin', async () => {
  const r = (await a.call('system.backups.create')).result;
  assert.match(r.name, /^manuell-\d{8}-\d{6}\.json$/);
  const l = (await a.call('system.backups.list')).result;
  assert.ok(l.backups.some((b) => b.name === r.name && b.kind === 'manuell' && b.size > 0), 'in der Liste');
  assert.strictEqual(typeof l.enabled, 'boolean');
  const b = (await a.call('system.backups.get', { name: r.name })).result;
  assert.strictEqual(b.format, 'lightdeck-backup');
  assert.ok(b.current?.xml?.includes('<Workspace'), 'geöffnetes Projekt dabei');
  assert.strictEqual((await a.call('system.backups.get', { name: '../x.json' })).error.code, 'invalid', 'kein Pfad');
  const st = (await a.call('system.backups.settings', { enabled: true, hours: 6, keep: 5 })).result;
  assert.deepStrictEqual([st.enabled, st.hours, st.keep], [true, 6, 5]);
  await a.call('system.backups.settings', { hours: 24, keep: 10 });
  const g = client(); await g.open;
  assert.strictEqual((await g.call('system.backups.list')).error.code, 'forbidden', 'nur Admin');
  g.ws.close();
});

await step('Nur eine Lampe freigeben (engine.releaseFixture): Gruppen-Farbe und Kanaltest dieser Lampe weg, anderes bleibt', async () => {
  await a.call('function.stopAll'); await sleep(200);
  const f0 = (await a.call('fixture.list')).result.find((f) => f.id === 0);
  const val = async (addr) => (await a.call('universe.values', { universe: f0.universe })).result.values[addr - 1];
  const far = f0.address + 100;   // außerhalb der Lampe
  await a.call('engine.override.set', { key: 'quick-eine', values: [{ fixture: 0, channel: 1, value: 150 }] });
  await a.call('engine.override.set', { key: 'dmxtest', values: [{ universe: f0.universe, address: f0.address + 2, value: 70 }, { universe: f0.universe, address: far, value: 90 }] });
  await sleep(300);
  assert.deepStrictEqual([await val(f0.address + 1), await val(f0.address + 2), await val(far)], [150, 70, 90]);
  const r = (await a.call('engine.releaseFixture', { fixture: 0 })).result;
  assert.deepStrictEqual(r.overridesCleared, ['quick-eine'], 'Gruppen-Farbe hatte nur diese Lampe → weg');
  await sleep(300);
  assert.deepStrictEqual([await val(f0.address + 1), await val(f0.address + 2), await val(far)], [0, 0, 90], 'Lampe frei, anderer Kanaltest bleibt');
  assert.deepStrictEqual((await a.call('engine.get')).result.overrides, ['dmxtest']);
  await a.call('engine.releaseAll');
  assert.strictEqual((await a.call('engine.releaseFixture', { fixture: 999 })).error.code, 'invalid');
});

await step('Für Warnungen: Startzeit im hello, Ausgangs-Status je Universe (io.status) auch für Gäste; Ablauf pausieren (cue.pause)', async () => {
  const g = client(); await g.open;
  const hello = await g.until((e) => e.event === 'hello');
  assert.ok(Number.isInteger(hello.data.started) && hello.data.started > 1.7e12, 'Startzeit im hello: ' + JSON.stringify(hello.data));
  const io = (await g.call('io.status')).result;
  assert.ok(Array.isArray(io) && io[0].universe === 1 && Number.isInteger(io[0].outputs), JSON.stringify(io));
  g.ws.close();
  // Ablauf pausieren und fortsetzen
  const ch = (await a.call('chaser.create', { name: 'PauseTest', steps: [{ function: 0, hold: 5000 }, { function: 1, hold: 5000 }] })).result;
  await a.call('cue.go', { id: ch.id }); await sleep(300);
  assert.strictEqual((await a.call('cue.pause', { id: ch.id })).result.paused, true, 'pausiert');
  assert.strictEqual((await a.call('cue.get', { id: ch.id })).result.paused, true);
  assert.strictEqual((await a.call('cue.pause', { id: ch.id, on: false })).result.paused, false, 'fortgesetzt');
  await a.call('cue.stop', { id: ch.id }); await sleep(300);
  assert.strictEqual((await a.call('cue.pause', { id: ch.id })).error?.code, 'invalid', 'läuft nicht');
  // gleich nach dem Start (QLC+ startet erst beim nächsten Takt): Pause greift trotzdem
  await a.call('cue.go', { id: ch.id });
  assert.strictEqual((await a.call('cue.pause', { id: ch.id, on: true })).result?.paused, true, 'Pause direkt nach dem Start');
  // angehalten und „Weiter“: setzt fort und geht wirklich zum nächsten Schritt (QLC+ selbst ignoriert Schritte während der Pause)
  await sleep(300);
  const gone = (await a.call('cue.go', { id: ch.id })).result;
  assert.strictEqual(gone.paused, false, 'Weiter hebt die Pause auf');
  let c2; for (let i = 0; i < 20; i++) { c2 = (await a.call('cue.get', { id: ch.id })).result; if (c2.step === 1) break; await sleep(100); }
  assert.strictEqual(c2.step, 1, 'nach Pause + Weiter auf Schritt 2: ' + JSON.stringify(c2));
  assert.strictEqual(c2.paused, false);
  // angehalten und „Zurück“ ebenso
  await a.call('cue.pause', { id: ch.id, on: true }); await sleep(200);
  await a.call('cue.back', { id: ch.id });
  for (let i = 0; i < 20; i++) { c2 = (await a.call('cue.get', { id: ch.id })).result; if (c2.step === 0) break; await sleep(100); }
  assert.strictEqual(c2.step, 0, 'nach Pause + Zurück auf Schritt 1');
  await a.call('cue.stop', { id: ch.id }); await sleep(300);
  await a.call('function.delete', { id: ch.id });
});

await step('Ablauf anlegen und Schritte ändern (mit Notizen), Zeiten einer Szene, Rückgängig', async () => {
  const c = (await a.call('chaser.create', { name: 'Sonntag', steps: [
    { function: 0, note: 'Einzug' }, { function: 1, note: 'Lesung', fadeIn: 1000 }] })).result;
  assert.strictEqual(c.name, 'Sonntag');
  assert.deepStrictEqual(c.steps.map((s) => [s.name, s.note, s.fadeIn, s.hold === 4294967294]), [['Rot', 'Einzug', 0, true], ['Blau', 'Lesung', 1000, true]]);
  // läuft als Ablauf: bleibt auf Schritt 1 bis „Weiter“
  await a.call('cue.go', { id: c.id }); await sleep(800);
  assert.strictEqual((await a.call('cue.get', { id: c.id })).result.step, 0, 'wartet auf Weiter');
  await a.call('cue.stop', { id: c.id });
  // Schritte ersetzen (Reihenfolge, neue Notiz, feste Haltezeit), Revision
  const rev = (await a.call('function.get', { id: c.id })).result.rev;
  const c2 = (await a.call('chaser.steps.set', { id: c.id, rev, steps: [
    { function: 1, note: 'Evangelium' }, { function: 0, note: 'Segen', hold: 2000 }, { function: 1 }] })).result;
  assert.deepStrictEqual(c2.steps.map((s) => [s.name, s.note, s.hold]), [['Blau', 'Evangelium', 4294967294], ['Rot', 'Segen', 2000], ['Blau', '', 4294967294]]);
  assert.strictEqual((await a.call('chaser.steps.set', { id: c.id, rev, steps: [] })).error.code, 'conflict', 'alte Revision');
  assert.strictEqual((await a.call('chaser.steps.set', { id: c.id, steps: [{ function: 999 }] })).error.code, 'invalid');
  assert.strictEqual((await a.call('chaser.steps.set', { id: c.id, steps: Array.from({ length: 1001 }, () => ({ function: 0 })) })).error.code, 'invalid', 'höchstens 1000 Schritte');
  assert.strictEqual((await a.call('chaser.steps.set', { id: c.id, steps: [{ function: c.id }] })).error.code, 'invalid', 'nicht sich selbst');
  // Tempo (Tippen/BPM): Schritte mit fester Zeit dauern einen Schlag, „bis Weiter“ bleibt; Szenen werden übersprungen
  const tp = (await a.call('function.tempo.set', { ids: [c.id, 0], ms: 500 })).result;
  assert.deepStrictEqual([tp.bpm, tp.changed, tp.skipped], [120, [c.id], [0]]);
  assert.deepStrictEqual((await a.call('cue.get', { id: c.id })).result.steps.map((s) => s.hold), [4294967294, 500, 4294967294]);
  assert.strictEqual((await a.call('function.tempo.set', { ids: [c.id], ms: 10 })).error.code, 'invalid');
  // Rückgängig: wieder die zwei alten Schritte (ein Schritt)
  await a.call('project.undo'); await sleep(400);
  assert.deepStrictEqual((await a.call('cue.get', { id: c.id })).result.steps.map((s) => s.note), ['Einzug', 'Lesung']);
  // Zeiten einer Szene
  const sp = (await a.call('function.speed.set', { id: 0, fadeIn: 1500, fadeOut: 500 })).result;
  assert.deepStrictEqual([sp.fadeIn, sp.fadeOut], [1500, 500]);
  assert.strictEqual((await a.call('scene.get', { id: 0 })).result.fadeIn, 1500);
  assert.strictEqual((await a.call('function.speed.set', { id: 0, fadeIn: -5 })).error.code, 'invalid');
  await a.call('project.undo'); await sleep(300);
  assert.strictEqual((await a.call('scene.get', { id: 0 })).result.fadeIn, 0, 'Zeiten rückgängig');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Externe Eingänge (MIDI/Taster): Zuordnungen im Projekt, Umschalten, Halten, Regler, Master, Ablauf, Lernen', async () => {
  await a.call('subscribe', { topics: ['input'] });
  await a.call('project.extra.set', { key: 'inputs', value: [
    { universe: 1, channel: 1, action: 'toggle', function: 0 }, { universe: 1, channel: 2, action: 'flash', function: 1 },
    { universe: 1, channel: 3, action: 'fader', function: 0 }, { universe: 1, channel: 4, action: 'master' },
    { universe: 2, channel: 1, action: 'blackout' }] });
  const sim = (channel, value, universe = 1) => a.call('input.simulate', { universe, channel, value });
  const running = async (id) => (await a.call('function.get', { id })).result.running;
  await sim(1, 127); await sleep(200);
  assert.strictEqual(await running(0), true, 'Taste: an');
  assert.ok(await a.until((e) => e.event === 'input.value' && e.data.channel === 1 && e.data.value === 127), 'Ereignis zum Lernen');
  assert.ok(await a.until((e) => e.event === 'input.feedback' && e.data.universe === 1 && e.data.channel === 1 && e.data.value === 255), 'Rückmeldung: LED an');
  // Rückmeldung auch, wenn die Funktion anders gestartet/gestoppt wird (z. B. im Browser)
  await a.call('function.stop', { id: 0 });
  assert.ok(await a.until((e) => e.event === 'input.feedback' && e.data.channel === 1 && e.data.value === 0), 'Rückmeldung: LED aus');
  await sleep(200); await a.call('function.start', { id: 0 }); await sleep(300);
  await sim(1, 0); await sim(1, 127); await sleep(200);
  assert.strictEqual(await running(0), false, 'nochmal drücken: aus');
  await sim(1, 0);
  await sim(2, 127); await sleep(200); assert.strictEqual(await running(1), true, 'Halten: an');
  await sim(2, 0); await sleep(200); assert.strictEqual(await running(1), false, 'loslassen: aus');
  await sim(3, 128); await sleep(200);
  assert.strictEqual(await running(0), true, 'Regler hoch: an');
  assert.ok(Math.abs((await a.call('function.get', { id: 0 })).result.intensity - 128 / 255) < 0.01, 'Helligkeit');
  await sim(3, 0); await sleep(200); assert.strictEqual(await running(0), false, 'Regler unten: aus');
  await sim(4, 100); await sleep(100); assert.strictEqual((await a.call('engine.get')).result.grandMaster, 100);
  await sim(4, 255);
  await sim(1, 127, 2); await sleep(100); assert.strictEqual((await a.call('engine.get')).result.blackout, true);
  await sim(1, 0, 2); await sim(1, 127, 2); await sleep(100); assert.strictEqual((await a.call('engine.get')).result.blackout, false);
  assert.ok(await a.until((e) => e.event === 'input.feedback' && e.data.universe === 2 && e.data.channel === 1 && e.data.value === 255), 'Blackout-LED');
  await sim(1, 0, 2);
  assert.strictEqual((await a.call('input.simulate', { universe: 1, channel: 0, value: 1 })).error.code, 'invalid');
  await a.call('function.intensity.set', { id: 0, value: 1 });
  await a.call('project.extra.set', { key: 'inputs', value: null });
});

await step('Paket A: Alles aus weich (fade), Startfunktion, „Wo benutzt?“, Tasten-Aktionen für die Oberfläche, Tempo hält Überblenden', async () => {
  await a.call('subscribe', { topics: ['engine', 'project'] });
  const sc = (await a.call('scene.create', { name: 'PA-Szene', values: [{ fixture: 0, channel: 0, value: 200 }] })).result;
  // Alles aus mit Ausblendzeit: läuft kurz weiter, ist danach aus
  await a.call('function.start', { id: sc.id }); await sleep(300);
  assert.strictEqual((await a.call('function.stopAll', { fade: 1200 })).result, true);
  // QLC+ meldet die Funktion sofort als aus, die Ausgabe blendet aber über die Zeit aus
  const out0 = async () => (await a.call('universe.values', { universe: 1 })).result.values[0];
  await sleep(300);
  const mid = await out0();
  assert.ok(mid > 0 && mid < 200, 'blendet noch aus: ' + mid);
  await sleep(1600);
  assert.strictEqual(await out0(), 0, 'danach dunkel');
  // Startfunktion
  assert.strictEqual((await a.call('project.startup.set', { id: sc.id })).result.startupFunction, sc.id);
  assert.strictEqual((await a.call('project.info')).result.startupFunction, sc.id);
  assert.strictEqual((await a.call('project.startup.set', { id: 999999 })).error.code, 'invalid');
  // Wo benutzt: Startfunktion, Ablauf, Kollektion, Layout, Tasten & Regler
  const ch = (await a.call('chaser.create', { name: 'PA-Ablauf', steps: [{ function: sc.id }] })).result;
  const co = (await a.call('collection.create', { name: 'PA-Koll', functions: [sc.id] })).result;
  const before = { layouts: (await a.call('project.extra.get', { key: 'layouts' })).result.value, inputs: (await a.call('project.extra.get', { key: 'inputs' })).result.value };
  await a.call('project.extra.set', { key: 'layouts', value: [{ id: 'lyU', name: 'Gottesdienst', pages: [{ id: 'pgU', name: 'Beginn', items: [{ id: 'iU', type: 'fn', fn: 'fn' + sc.id, label: 'Kachel' }] }] }] });
  await a.call('project.extra.set', { key: 'inputs', value: [{ universe: 1, channel: 9, action: 'toggle', function: sc.id }, { universe: 0, channel: 104, action: 'page.next' }, { universe: 0, channel: 109, action: 'audio.toggle' }] });
  const u = (await a.call('function.usage', { id: sc.id })).result;
  const kinds = u.map((x) => x.kind === 'function' ? 'fn:' + x.name : x.kind === 'extra' ? x.area + ':' + x.path.join('/') : x.kind);
  for (const k of ['startup', 'fn:PA-Ablauf', 'fn:PA-Koll', 'layouts:Gottesdienst/Beginn/Kachel', 'inputs:U1/9']) assert.ok(kinds.includes(k), k + ' in ' + JSON.stringify(kinds));
  assert.deepStrictEqual((await a.call('function.usage', { id: co.id })).result, [], 'Kollektion: nirgends');
  assert.strictEqual((await a.call('function.usage', { id: 987654 })).error.code, 'notfound');
  // Tasten-Aktion für die Oberfläche: Ereignis input.action; Licht nach Musik an/aus schaltet im Projekt
  await a.call('input.simulate', { universe: 0, channel: 104, value: 255 }); await a.call('input.simulate', { universe: 0, channel: 104, value: 0 });
  assert.ok(await a.until((e) => e.event === 'input.action' && e.data.action === 'page.next'), 'input.action');
  const at0 = !!(await a.call('project.extra.get', { key: 'audioTriggers' })).result.value?.enabled;
  await a.call('input.simulate', { universe: 0, channel: 109, value: 255 }); await a.call('input.simulate', { universe: 0, channel: 109, value: 0 });
  assert.strictEqual(!!(await a.call('project.extra.get', { key: 'audioTriggers' })).result.value?.enabled, !at0, 'Licht nach Musik umgeschaltet');
  await a.call('input.simulate', { universe: 0, channel: 109, value: 255 }); await a.call('input.simulate', { universe: 0, channel: 109, value: 0 });
  // Tempo: RGB-Muster mit Überblenden behält Überblenden = Schrittdauer
  const fx = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'PA', universe: 1, address: 90, channels: 1, quantity: 3 })).result.fixtures.map((f) => f.id);
  const g = (await a.call('group.create', { name: 'PA', fixtures: fx })).result;
  const m = (await a.call('matrix.create', { name: 'PA-Muster', group: g.id, algorithm: 'Regenbogen', colors: ['#ff0000', null] })).result;
  await a.call('function.speed.set', { id: m.id, duration: 500, fadeIn: 500 });
  await a.call('function.tempo.set', { ids: [m.id], ms: 250 });
  const mm = (await a.call('matrix.get', { id: m.id })).result;
  assert.deepStrictEqual([mm.duration, mm.fadeIn], [250, 250], 'Überblenden folgt dem Tempo');
  // aufräumen
  await a.call('project.startup.set', { id: null });
  assert.strictEqual((await a.call('project.info')).result.startupFunction, null);
  await a.call('project.extra.set', { key: 'layouts', value: before.layouts ?? null });
  await a.call('project.extra.set', { key: 'inputs', value: before.inputs ?? null });
  for (const id of [m.id, ch.id, co.id, sc.id]) await a.call('function.delete', { id });
  await a.call('group.delete', { id: g.id });
  for (const id of fx) await a.call('fixture.remove', { id });
});

await step('Kanalgruppen: anlegen, ändern, prüfen, Ereignis, löschen (im Projekt gespeichert)', async () => {
  await a.call('subscribe', { topics: ['fixtures'] });
  const fx = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'CG', universe: 1, address: 120, channels: 1, quantity: 2 })).result.fixtures.map((f) => f.id);
  const g = (await a.call('chgroup.create', { name: 'Test-Kanäle', channels: fx.map((id) => ({ fixture: id, channel: 0 })) })).result;
  assert.deepStrictEqual([g.name, g.channels.length], ['Test-Kanäle', 2]);
  assert.ok(await a.until((e) => e.event === 'chgroup.list' && e.data.some((x) => x.id === g.id)), 'Ereignis chgroup.list');
  const u = (await a.call('chgroup.update', { id: g.id, name: 'Umbenannt', channels: [{ fixture: fx[0], channel: 0 }] })).result;
  assert.deepStrictEqual([u.name, u.channels], ['Umbenannt', [{ fixture: fx[0], channel: 0, mode: 'follow' }]]);
  assert.strictEqual((await a.call('chgroup.create', { name: 'x', channels: [{ fixture: fx[0], channel: 5 }] })).error.code, 'invalid', 'Kanal gibt es nicht');
  assert.strictEqual((await a.call('chgroup.create', { name: 'x', channels: [] })).error.code, 'invalid');
  assert.strictEqual((await a.call('chgroup.update', { id: 9999, name: 'y' })).error.code, 'notfound');
  // im Projekt gespeichert (QLC+ ChannelsGroup)
  const xml = (await a.call('project.export')).result.xml;
  assert.match(xml, /<ChannelsGroup[^>]*Name="Umbenannt"/);
  assert.ok((await a.call('chgroup.list')).result.some((x) => x.id === g.id));
  assert.deepStrictEqual((await a.call('chgroup.delete', { id: g.id })).result, { deleted: true });
  assert.ok(!(await a.call('chgroup.list')).result.some((x) => x.id === g.id));
  for (const id of fx) await a.call('fixture.remove', { id });
});

await step('Kanalgruppen mit festen Begleitwerten: folgt dem Fader / fest (Warmweiß 255 zum Dimmer), mehrere Lampen, im Projekt, löschen', async () => {
  const fx = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'CGM', universe: 1, address: 130, channels: 3, quantity: 2 })).result.fixtures.map((f) => f.id);
  // je Lampe: Kanal 0 = „Dimmer“ folgt, Kanal 1 = „Warmweiß“ fest 255, Kanal 2 = „Kaltweiß“ fest 0
  const chans = fx.flatMap((id) => [{ fixture: id, channel: 0, mode: 'follow' }, { fixture: id, channel: 1, mode: 'fixed', value: 255 }, { fixture: id, channel: 2, mode: 'fixed', value: 0 }]);
  const g = (await a.call('chgroup.create', { name: 'Dimmer + Weiß', channels: chans })).result;
  assert.deepStrictEqual(g.channels, chans, 'Modi und Werte zurück');
  assert.deepStrictEqual((await a.call('chgroup.list')).result.find((x) => x.id === g.id).channels, chans);
  // im Projekt: QLC+ ChannelsGroup + LightDeck-Abschnitt (nur die festen Kanäle)
  const modes = (await a.call('project.extra.get', { key: 'chgroupModes' })).result.value;
  assert.deepStrictEqual(modes[String(g.id)], { [`${fx[0]}:1`]: 255, [`${fx[0]}:2`]: 0, [`${fx[1]}:1`]: 255, [`${fx[1]}:2`]: 0 });
  assert.match((await a.call('project.export')).result.xml, /chgroupModes/);
  // Umbenennen ohne Kanäle lässt die Modi stehen; Kanäle ohne mode = folgt dem Fader
  assert.strictEqual((await a.call('chgroup.update', { id: g.id, name: 'DW' })).result.channels[1].mode, 'fixed');
  const u = (await a.call('chgroup.update', { id: g.id, channels: [{ fixture: fx[0], channel: 0 }, { fixture: fx[0], channel: 1, mode: 'fixed', value: 128 }] })).result;
  assert.deepStrictEqual(u.channels, [{ fixture: fx[0], channel: 0, mode: 'follow' }, { fixture: fx[0], channel: 1, mode: 'fixed', value: 128 }]);
  // ungültig
  for (const bad of [{ mode: 'fixed' }, { mode: 'fixed', value: 256 }, { mode: 'fixed', value: -1 }, { mode: 'irgendwas' }])
    assert.strictEqual((await a.call('chgroup.update', { id: g.id, channels: [{ fixture: fx[0], channel: 1, ...bad }] })).error.code, 'invalid', JSON.stringify(bad));
  // alles „folgt“ → Eintrag weg; Löschen räumt auf
  await a.call('chgroup.update', { id: g.id, channels: [{ fixture: fx[0], channel: 0 }] });
  assert.ok(!((await a.call('project.extra.get', { key: 'chgroupModes' })).result.value || {})[String(g.id)]);
  await a.call('chgroup.update', { id: g.id, channels: chans });
  await a.call('chgroup.delete', { id: g.id });
  assert.ok(!((await a.call('project.extra.get', { key: 'chgroupModes' })).result.value || {})[String(g.id)], 'Modi mit der Gruppe gelöscht');
  for (const id of fx) await a.call('fixture.remove', { id });
});

await step('Gerätedatei hochladen (library.definition.merge): neu anlegen, fehlende Modi ergänzen, gleiche überspringen, Namenskonflikt, Standard-Gerät', async () => {
  const mk = (model, modes) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>Q Light Controller Plus</Name><Version>5</Version><Author>Test</Author></Creator>
 <Manufacturer>Upload Test</Manufacturer>
 <Model>${model}</Model>
 <Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/>
 <Channel Name="Grün" Preset="IntensityGreen"/>
 <Channel Name="Blau" Preset="IntensityBlue"/>
 <Channel Name="Dimmer" Preset="IntensityMasterDimmer"/>
${modes.map(([n, chs]) => ` <Mode Name="${n}">\n${chs.map((c, i) => `  <Channel Number="${i}">${c}</Channel>`).join('\n')}\n </Mode>`).join('\n')}
</FixtureDefinition>
`;
  const up = (xml) => a.call('library.definition.merge', { xml });
  const r1 = (await up(mk('Par 1', [['3 Kanal', ['Rot', 'Grün', 'Blau']]]))).result;
  assert.deepStrictEqual([r1.status, r1.added], ['created', ['3 Kanal']]);
  // dieselbe Datei nochmal: nichts zu tun
  assert.strictEqual((await up(mk('Par 1', [['3 Kanal', ['Rot', 'Grün', 'Blau']]]))).result.status, 'same');
  // andere Datei: gleicher Modus unter anderem Namen (übersprungen), neuer Modus, gleicher Name mit anderen Kanälen
  const r2 = (await up(mk('Par 1', [['RGB', ['Rot', 'Grün', 'Blau']], ['4 Kanal', ['Dimmer', 'Rot', 'Grün', 'Blau']], ['3 Kanal', ['Blau', 'Grün', 'Rot']]]))).result;
  assert.strictEqual(r2.status, 'merged');
  assert.deepStrictEqual(r2.same, ['RGB']);
  assert.deepStrictEqual(r2.added, ['4 Kanal', '3 Kanal (hochgeladen)']);
  assert.deepStrictEqual(r2.renamed, { '3 Kanal': '3 Kanal (hochgeladen)' });
  const modes = (await a.call('library.modes', { manufacturer: 'Upload Test', model: 'Par 1' })).result.modes;
  assert.deepStrictEqual(modes.map((m) => [m.name, m.channels]), [['3 Kanal', 3], ['4 Kanal', 4], ['3 Kanal (hochgeladen)', 3]]);
  // Lampe mit dem neuen Modus anlegen geht
  const fx = (await a.call('fixture.add', { manufacturer: 'Upload Test', model: 'Par 1', mode: '4 Kanal', name: 'Upload', universe: 1, address: 300, force: true })).result;
  assert.ok(fx.fixtures?.length || fx.id !== undefined, JSON.stringify(fx));
  for (const f of fx.fixtures || [fx]) await a.call('fixture.remove', { id: f.id });
  assert.strictEqual((await up('<kaputt/>')).error.code, 'invalid');
  // Standard-Gerät mit fehlendem Modus → eigenes Gerät „… (eigene Modi)“ (nur mit Systembibliothek)
  let sysDone = false;
  for (const sys of (await a.call('library.search', { q: 'stairville par', limit: 50 })).result.items.filter((i) => !i.user)) {
    const xml = (await a.call('library.definition.get', { manufacturer: sys.manufacturer, model: sys.model })).result?.xml || '';
    const first = /<Mode[^>]*>([\s\S]*?)<\/Mode>/.exec(xml)?.[1] || '';
    const chs = [...first.matchAll(/<Channel Number="\d+"[^>]*>([^<]+)<\/Channel>/g)].map((m) => m[1]);
    if (chs.length < 2) continue;
    // neuer Modus: die ersten beiden Kanäle vertauscht (gibt es so sicher nicht)
    const extra = xml.replace(/<\/FixtureDefinition>/, ` <Mode Name="LDC Test Modus">\n  <Channel Number="0">${chs[1]}</Channel>\n  <Channel Number="1">${chs[0]}</Channel>\n </Mode>\n</FixtureDefinition>`);
    const r3 = await up(extra);
    assert.ok(r3.result, 'Standard-Gerät: ' + JSON.stringify(r3.error));
    assert.deepStrictEqual([r3.result.status, r3.result.original, r3.result.model, r3.result.added], ['copy', sys.model, `${sys.model} (eigene Modi)`, ['LDC Test Modus']]);
    await a.call('library.definition.delete', { manufacturer: sys.manufacturer, model: r3.result.model });
    sysDone = true;
    break;
  }
  if (!sysDone) console.log('    (keine Systembibliothek – Standard-Gerät übersprungen)');
  await a.call('library.definition.delete', { manufacturer: 'Upload Test', model: 'Par 1' });
});

await step('Neue Szenen automatisch ins Layout (autoScenes je Layout), auch Kopien und „addTo“, nicht doppelt', async () => {
  const before = (await a.call('project.extra.get', { key: 'layouts' })).result.value;
  const L = [
    { id: 'lyA', name: 'Bedienen', autoScenes: 'pgA2', pages: [{ id: 'pgA1', name: 'Eins', items: [] }, { id: 'pgA2', name: 'Szenen', items: [] }] },
    { id: 'lyB', name: 'Kiosk', autoScenes: 'weg', pages: [{ id: 'pgB1', name: 'Start', items: [{ id: 'x1', type: 'label', text: 'Hallo' }] }] },
    { id: 'lyC', name: 'Ohne', pages: [{ id: 'pgC1', name: 'Seite', items: [] }] }];
  await a.call('project.extra.set', { key: 'layouts', value: L });
  const fns = (pageOf) => pageOf.items.filter((i) => i.type === 'fn').map((i) => i.fn);
  const get = async () => (await a.call('project.extra.get', { key: 'layouts' })).result.value;
  const sc = (await a.call('scene.create', { name: 'Auto-Szene', values: [] })).result;
  let ls = await get();
  assert.deepStrictEqual(fns(ls[0].pages[1]), ['fn' + sc.id], 'Layout A: auf die gewählte Seite');
  assert.deepStrictEqual(fns(ls[0].pages[0]), []);
  assert.deepStrictEqual(fns(ls[1].pages[0]), ['fn' + sc.id], 'Layout B: Seite fehlt → erste Seite');
  assert.deepStrictEqual(fns(ls[2].pages[0]), [], 'Layout C: aus');
  const it = ls[0].pages[1].items[0];
  assert.deepStrictEqual([it.type, it.size, it.action], ['fn', 's', 'default']);
  // Kopie einer Szene ebenso, andere Funktionen nicht
  const cp = (await a.call('function.duplicate', { id: sc.id })).result;
  ls = await get();
  assert.ok(fns(ls[0].pages[1]).includes('fn' + cp.id), 'Kopie kommt dazu');
  // addTo: genau eine Seite eines Layouts ohne autoScenes; dort nicht doppelt
  const s3 = (await a.call('scene.create', { name: 'Auto-Szene 3', values: [], addTo: { layout: 'lyC', page: 'pgC1' } })).result;
  ls = await get();
  assert.deepStrictEqual(fns(ls[2].pages[0]), ['fn' + s3.id]);
  assert.strictEqual(fns(ls[0].pages[1]).filter((f) => f === 'fn' + s3.id).length, 1);
  for (const id of [sc.id, cp.id, s3.id]) await a.call('function.delete', { id });
  await a.call('project.extra.set', { key: 'layouts', value: before ?? null });
});

await step('Aussehen: Vorgabe für alle Geräte (ui.defaults) – nur Admin, nur bekannte Werte, Ereignis an alle, nicht im Projekt', async () => {
  const g = client(); await g.open; await g.until((e) => e.event === 'hello');
  assert.deepStrictEqual((await g.call('ui.defaults.get')).result, { defaults: {} });
  assert.strictEqual((await g.call('ui.defaults.set', { defaults: { master: 'left' } })).error.code, 'forbidden');
  for (const bad of [{}, { defaults: 'left' }, { defaults: [] }, { defaults: { master: 'oben' } }, { defaults: { stage: 'unten' } }, { defaults: { stage: 1 } }, { defaults: { theme: 'dark' } }])
    assert.strictEqual((await a.call('ui.defaults.set', bad)).error?.code, 'invalid', JSON.stringify(bad));
  await g.call('subscribe', { topics: ['project'] });
  const r = (await a.call('ui.defaults.set', { defaults: { master: 'left', stage: 'right' } })).result;
  assert.deepStrictEqual(r, { defaults: { master: 'left', stage: 'right' } });
  const ev = await g.until((e) => e.event === 'ui.defaults');
  assert.deepStrictEqual(ev?.data, r, 'Ereignis ui.defaults an andere Geräte');
  assert.deepStrictEqual((await g.call('ui.defaults.get')).result, r);
  assert.ok(!/uiDefaults|lay-stage/.test((await a.call('project.export')).result?.xml || ''), 'nicht im Projekt');
  assert.deepStrictEqual((await a.call('ui.defaults.set', { defaults: { stage: 'off' } })).result, { defaults: { stage: 'off' } });
  assert.deepStrictEqual((await a.call('ui.defaults.set', { defaults: null })).result, { defaults: {} });
  assert.deepStrictEqual((await g.call('ui.defaults.get')).result, { defaults: {} });
  g.ws.close();
});

await step('Numpad exklusiv: Geräte auflisten, wählen, Tasten wirken als Eingang (Universe 0), abwählen', async () => {
  const g = (await a.call('keypad.get')).result;
  assert.strictEqual(typeof g.supported, 'boolean');
  assert.ok(Array.isArray(g.devices));
  assert.strictEqual((await a.call('keypad.set', {})).error.code, 'invalid');
  // Taste per Simulation (auch ohne Gerät): Universe 0 = Numpad, Kanal = Tastencode (79 = Ziffernblock 1)
  await a.call('project.extra.set', { key: 'inputs', value: [{ universe: 0, channel: 79, action: 'toggle', function: 0 }] });
  const running = async () => (await a.call('function.get', { id: 0 })).result.running;
  await a.call('function.stopAll'); await sleep(200);
  await a.call('input.simulate', { universe: 0, channel: 79, value: 255 }); await sleep(200);
  assert.strictEqual(await running(), true, 'Numpad-Taste (simuliert) schaltet an');
  await a.call('input.simulate', { universe: 0, channel: 79, value: 0 });
  await a.call('function.stopAll'); await sleep(200);
  if (!process.env.LDC_KEYPAD_DIR || !g.supported) { console.log('    (kein Ersatz-Numpad eingerichtet – Gerätetest übersprungen)'); await a.call('project.extra.set', { key: 'inputs', value: null }); return; }
  // Geräteliste: Numpad und Tastatur, nicht die Ein/Aus-Taste
  assert.deepStrictEqual(g.devices.map((d) => [d.name, d.keypad, d.letters]), [['Test Numpad', true, false], ['Test Tastatur', false, true]]);
  const np = g.devices[0];
  assert.strictEqual(np.id, 'usb-Test_Numpad-event-kbd', 'stabiler Name aus by-id');
  assert.strictEqual(g.devices[1].id, 'name:Test Tastatur|', 'ohne by-id: Name');
  await a.call('subscribe', { topics: ['input'] });
  const s = (await a.call('keypad.set', { device: np.id })).result;
  assert.deepStrictEqual([s.selected, s.active, s.name, s.error], [np.id, true, 'Test Numpad', '']);
  assert.ok(await a.until((e) => e.event === 'keypad.state' && e.data.active), 'Ereignis keypad.state');
  // Tastendruck wie vom Gerät: struct input_event (64 Bit: 16 Byte Zeit, Typ, Code, Wert)
  const { openSync, writeSync, closeSync } = await import('node:fs');
  const ev = (type, code, value) => { const b = Buffer.alloc(24); b.writeUInt16LE(type, 16); b.writeUInt16LE(code, 18); b.writeInt32LE(value, 20); return b; };
  const fd = openSync(process.env.LDC_KEYPAD_DIR + '/event7', 'w');
  writeSync(fd, Buffer.concat([ev(4, 4, 458841), ev(1, 79, 1), ev(0, 0, 0)]));   // MSC_SCAN, Taste gedrückt, SYN
  assert.ok(await a.until((e) => e.event === 'input.value' && e.data.universe === 0 && e.data.channel === 79 && e.data.value === 255), 'Taste als Eingang');
  await sleep(200);
  assert.strictEqual(await running(), true, 'Numpad-Taste schaltet an');
  writeSync(fd, Buffer.concat([ev(1, 79, 2), ev(1, 79, 0), ev(0, 0, 0)]));   // gehalten (Wiederholung) und losgelassen
  await sleep(200);
  assert.strictEqual(await running(), true, 'Wiederholung zählt nicht als neuer Druck');
  writeSync(fd, Buffer.concat([ev(1, 79, 1), ev(0, 0, 0), ev(1, 79, 0)]));
  await sleep(300);
  assert.strictEqual(await running(), false, 'nochmal drücken: aus');
  closeSync(fd);
  // Anderes Gerät, das nicht steckt
  const off = (await a.call('keypad.set', { device: 'usb-Gibts_nicht-event-kbd' })).result;
  assert.deepStrictEqual([off.active, off.error], [false, 'Gerät nicht angeschlossen']);
  const none = (await a.call('keypad.set', { device: '' })).result;
  assert.deepStrictEqual([none.selected, none.active], ['', false]);
  await a.call('project.extra.set', { key: 'inputs', value: null });
});

await step('Show (Zeitleiste): anlegen, Spuren setzen, läuft zeitgenau in QLC+, Prüfungen', async () => {
  const sh = (await a.call('show.create', { name: 'Show Test' })).result;
  assert.deepStrictEqual([sh.name, sh.tracks.length, sh.tracks[0].items.length], ['Show Test', 1, 0]);
  assert.ok((await a.call('function.list')).result.some((f) => f.id === sh.id && f.type === 'Show'));
  const r = (await a.call('show.set', { id: sh.id, tracks: [
    { name: 'Licht', items: [{ function: 0, start: 0, duration: 800 }, { function: 1, start: 1200, duration: 800 }] },
    { name: 'leer', mute: true, items: [] }] })).result;
  assert.deepStrictEqual(r.tracks.map((t) => [t.name, t.mute, t.items.map((i) => [i.function, i.start, i.duration])]),
    [['Licht', false, [[0, 0, 800], [1, 1200, 800]]], ['leer', true, []]]);
  assert.strictEqual(r.duration, 2000);
  const run = async (id) => (await a.call('function.get', { id })).result.running;
  await a.call('function.start', { id: sh.id }); await sleep(400);
  assert.deepStrictEqual([await run(0), await run(1)], [true, false], 'bei 0,4 s: erste Szene');
  assert.strictEqual((await a.call('show.set', { id: sh.id, tracks: [{ items: [] }] })).error.code, 'running');
  await sleep(1000);
  assert.deepStrictEqual([await run(0), await run(1)], [false, true], 'bei 1,4 s: zweite Szene');
  const g = (await a.call('show.get', { id: sh.id })).result;
  assert.ok(g.running && g.elapsed > 1000, 'läuft, elapsed ' + g.elapsed);
  await a.call('function.stop', { id: sh.id }); await sleep(200);
  assert.strictEqual((await a.call('show.set', { id: sh.id, tracks: [{ items: [{ function: 999, start: 0 }] }] })).error.code, 'invalid');
  assert.strictEqual((await a.call('show.set', { id: sh.id, tracks: [{ items: [{ function: sh.id, start: 0 }] }] })).error.code, 'invalid');
  assert.strictEqual((await a.call('show.set', { id: sh.id, tracks: [] })).error.code, 'invalid');
  assert.strictEqual((await a.call('show.get', { id: 0 })).error.code, 'notfound', 'Szene ist keine Show');
  // gespeichert im Projekt (QLC+-Format)
  assert.match((await a.call('project.export')).result.xml, /<Function ID="\d+" Type="Show" Name="Show Test"[\s\S]*<Track ID="0" Name="Licht"/);
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Show abspielen: ab Stelle, Pause/Fortsetzen, Springen, Schleife A–B, Stopp, Ereignis show.state, Eintrag-Eigenschaften', async () => {
  const sh = (await a.call('show.create', { name: 'Show Abspielen' })).result;
  const r = (await a.call('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [
    { function: 0, start: 0, duration: 1000, color: '#ff8800', locked: true, fadeIn: 300, fadeOut: null },
    { function: 1, start: 2000, duration: 2000, fadeOut: 500 }] }] })).result;
  const i0 = r.tracks[0].items[0], i1 = r.tracks[0].items[1];
  assert.deepStrictEqual([i0.color, i0.locked, i0.fadeIn, i0.fadeOut, i1.locked, i1.fadeIn, i1.fadeOut], ['#ff8800', true, 300, null, false, null, 500]);
  assert.match((await a.call('project.export')).result.xml, /<ShowFunction[^>]*FadeIn="300"/, 'Einblendzeit im Projekt (QLC+-Format)');
  assert.strictEqual((await a.call('show.set', { id: sh.id, tracks: [{ items: [{ function: 0, start: 0, fadeIn: -1 }] }] })).error.code, 'invalid');
  const run = async (id) => (await a.call('function.get', { id })).result.running;
  const st0 = (await a.call('show.state', { id: sh.id })).result;
  assert.deepStrictEqual([st0.running, st0.paused, st0.elapsed, st0.duration, st0.loop], [false, false, 0, 4000, null]);
  a.events.length = 0;
  // ab 2,5 s: die zweite Szene läuft sofort, die erste nicht
  const p = (await a.call('show.play', { id: sh.id, from: 2500 })).result;
  assert.ok(p.running && !p.paused && p.elapsed >= 2500, JSON.stringify(p));
  const ev = await a.until((e) => e.event === 'show.state' && e.data.id === sh.id && e.data.running);
  assert.ok(ev && ev.data.elapsed >= 2500, 'Ereignis show.state: ' + JSON.stringify(ev?.data));
  await sleep(300);
  assert.deepStrictEqual([await run(0), await run(1)], [false, true], 'ab 2,5 s: zweite Szene');
  // Pause hält an (auch die Zeit), Fortsetzen geht weiter
  const pa = (await a.call('show.pause', { id: sh.id })).result;
  assert.ok(pa.running && pa.paused, JSON.stringify(pa));
  await sleep(300);
  const e1 = (await a.call('show.state', { id: sh.id })).result.elapsed; await sleep(500);
  const e2 = (await a.call('show.state', { id: sh.id })).result.elapsed;
  assert.ok(e2 === e1 && e1 >= 2500 && e1 < 3400, `Zeit steht in der Pause (${e1} → ${e2})`);
  // in der Pause springen: Position gemerkt, erst ▶ spielt dort
  const sk = (await a.call('show.seek', { id: sh.id, to: 200 })).result;
  assert.ok(sk.paused && sk.elapsed === 200, JSON.stringify(sk));
  await a.call('show.play', { id: sh.id }); await sleep(250);
  assert.deepStrictEqual([await run(0), await run(1)], [true, false], 'nach Sprung auf 0,2 s: erste Szene');
  // laufend springen
  await a.call('show.seek', { id: sh.id, to: 3000 }); await sleep(250);
  assert.deepStrictEqual([await run(0), await run(1)], [false, true], 'nach Sprung auf 3 s: zweite Szene');
  // Schleife 2,0–2,8 s: läuft über 2,8 s nicht hinaus
  assert.strictEqual((await a.call('show.loop', { id: sh.id, from: 2000, to: 2100 })).error.code, 'invalid', 'zu kurz');
  const lp = (await a.call('show.loop', { id: sh.id, from: 2000, to: 2800 })).result;
  assert.deepStrictEqual(lp.loop, { from: 2000, to: 2800 });
  await a.call('show.seek', { id: sh.id, to: 2000 });
  let maxSeen = 0, wrapped = false, last = 0;
  for (let i = 0; i < 25; i++) {
    await sleep(80);
    const s = (await a.call('show.state', { id: sh.id })).result;
    assert.ok(s.running, 'läuft in der Schleife weiter');
    if (s.elapsed < last - 300) wrapped = true;
    last = s.elapsed; maxSeen = Math.max(maxSeen, s.elapsed);
  }
  assert.ok(wrapped && maxSeen <= 2800, `Schleife springt zurück (max ${maxSeen})`);
  assert.strictEqual((await a.call('show.loop', { id: sh.id, from: null, to: null })).result.loop, null);
  // Stopp
  const so = (await a.call('show.stop', { id: sh.id })).result;
  assert.deepStrictEqual([so.running, so.elapsed], [false, 0]);
  await sleep(300);
  assert.deepStrictEqual([await run(sh.id), await run(1)], [false, false]);
  assert.ok(await a.until((e) => e.event === 'show.state' && e.data.id === sh.id && !e.data.running), 'Ereignis nach Stopp');
  // ohne id: Liste der laufenden Shows; Fehler
  assert.deepStrictEqual((await a.call('show.state')).result, []);
  assert.strictEqual((await a.call('show.seek', { id: sh.id, to: 100 })).error.code, 'notrunning');
  assert.strictEqual((await a.call('show.play', { id: sh.id, from: -5 })).error.code, 'invalid');
  assert.strictEqual((await a.call('show.play', { id: 0 })).error.code, 'notfound', 'Szene ist keine Show');
  await a.call('function.delete', { id: sh.id });
});

await step('Show abspielen (S3): Marker springen (nächster/voriger/Nr./ID, auch in der Pause), Zustand mit Markern/Jetzt/Als Nächstes/Notizen, Tasten, Show als Ablauf-Schritt mit „nach Ende weiter“', async () => {
  const sh = (await a.call('show.create', { name: 'Show S3' })).result;
  const fns = (await a.call('function.list')).result;
  const nm = (id) => fns.find((f) => f.id === id).name;
  await a.call('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: 0, start: 0, duration: 1500 }, { function: 1, start: 1500, duration: 1500 }] }] });
  const notesBefore = (await a.call('project.extra.get', { key: 'fnNotes' })).result.value;
  await a.call('project.extra.set', { key: 'showMarkers', value: { [sh.id]: [{ id: 'm2', name: 'Refrain', t: 2000, color: '#ff0000' }, { id: 'm1', name: 'Strophe', t: 500, color: '#00ff00' }] } });
  await a.call('project.extra.set', { key: 'fnNotes', value: { ...(notesBefore || {}), [sh.id]: 'Show-Notiz', 1: 'Notiz B' } });
  const state = async () => (await a.call('show.state', { id: sh.id })).result;
  let s = await state();
  assert.deepStrictEqual([s.name, s.markers.map((m) => [m.id, m.name, m.time, m.color]), s.marker, s.current, s.next, s.note],
    ['Show S3', [['m1', 'Strophe', 500, '#00ff00'], ['m2', 'Refrain', 2000, '#ff0000']], -1, [], null, 'Show-Notiz'], 'gestoppt: Marker sortiert, nichts läuft');
  // gestoppt + „nächster Marker“: spielt ab dem ersten Marker
  s = (await a.call('show.marker', { id: sh.id, next: true })).result;
  assert.ok(s.running && s.elapsed >= 500 && s.elapsed < 1200, JSON.stringify(s));
  await sleep(150);
  s = await state();
  assert.deepStrictEqual([s.marker, s.current.map((c) => [c.track, c.function, c.name, c.end]), s.next.kind, s.next.function, s.next.at],
    [0, [['Licht', 0, nm(0), 1500]], 'item', 1, 1500], 'Jetzt läuft / als Nächstes: ' + JSON.stringify(s));
  assert.ok(s.current[0].remaining > 0 && s.current[0].remaining <= 1000 && s.next.in > 0 && s.next.in <= 1000);
  // nächster Marker: Refrain; als Nächstes das Ende, die Notiz der laufenden Funktion kommt mit
  s = (await a.call('show.marker', { id: sh.id, next: true })).result;
  assert.ok(s.elapsed >= 2000 && s.elapsed < 2600 && s.marker === 1, JSON.stringify(s));
  assert.deepStrictEqual([s.current.map((c) => [c.function, c.note]), s.next.kind, s.next.at], [[[1, 'Notiz B']], 'end', 3000]);
  // nach dem letzten Marker: „nächster“ tut nichts
  s = (await a.call('show.marker', { id: sh.id, next: true })).result;
  assert.ok(s.running && s.elapsed >= 2000, 'bleibt');
  // voriger Marker (weniger als 2 s nach Refrain): Strophe
  s = (await a.call('show.marker', { id: sh.id, prev: true })).result;
  assert.ok(s.elapsed >= 500 && s.elapsed < 1100 && s.marker === 0, JSON.stringify(s));
  // Nr. (ab 0) und ID, Fehler
  s = (await a.call('show.marker', { id: sh.id, index: 1 })).result;
  assert.ok(s.elapsed >= 2000 && s.elapsed < 2600, JSON.stringify(s));
  assert.strictEqual((await a.call('show.marker', { id: sh.id, index: 5 })).error.code, 'invalid');
  assert.strictEqual((await a.call('show.marker', { id: sh.id, marker: 'gibts-nicht' })).error.code, 'notfound');
  assert.strictEqual((await a.call('show.marker', { id: sh.id })).error.code, 'invalid');
  // in der Pause: Position gemerkt, bleibt angehalten; ▶ spielt dort weiter
  await a.call('show.pause', { id: sh.id });
  s = (await a.call('show.marker', { id: sh.id, marker: 'm1' })).result;
  assert.deepStrictEqual([s.running, s.paused, s.elapsed, s.marker], [true, true, 500, 0]);
  // ohne id: die aktuelle Show; Pause umschalten (Taste)
  s = (await a.call('show.pause', { toggle: true })).result;
  assert.ok(s.running && !s.paused && s.elapsed >= 500 && s.elapsed < 1100, 'fortgesetzt am Marker: ' + JSON.stringify(s));
  // Wechsel zum nächsten Eintrag (1,5 s) wird sofort gemeldet, nicht erst im Sekundentakt
  a.events.length = 0;
  const chg = await a.until((e) => e.event === 'show.state' && e.data.id === sh.id && e.data.current?.[0]?.function === 1, 4000);
  assert.ok(chg && chg.data.elapsed < 2400, 'Wechsel gemeldet: ' + JSON.stringify(chg?.data));
  s = (await a.call('show.pause', {})).result;
  assert.ok(s.paused, 'Pause ohne id');
  s = (await a.call('show.stop', {})).result;
  assert.strictEqual(s.running, false);
  await sleep(200);
  assert.strictEqual((await a.call('show.marker', { next: true })).result.id, sh.id, 'ohne id: zuletzt gespielte Show');
  await a.call('show.stop', { id: sh.id }); await sleep(200);

  // Tasten & Regler / Numpad: show.play (Funktion), show.pause (Pause/Fortsetzen), show.marker.next/prev, show.marker:<n>, show.stop
  const inBefore = (await a.call('project.extra.get', { key: 'inputs' })).result.value;
  await a.call('project.extra.set', { key: 'inputs', value: [{ universe: 0, channel: 40, action: 'show.play', function: sh.id }, { universe: 0, channel: 41, action: 'show.pause' },
    { universe: 0, channel: 42, action: 'show.marker.next' }, { universe: 0, channel: 43, action: 'show.marker.prev' }, { universe: 0, channel: 44, action: 'show.marker:2' },
    { universe: 0, channel: 45, action: 'show.stop' }] });
  const press = async (ch) => { await a.call('input.simulate', { universe: 0, channel: ch, value: 255 }); await a.call('input.simulate', { universe: 0, channel: ch, value: 0 }); await sleep(200); };
  await press(40);
  s = await state(); assert.ok(s.running && !s.paused, 'Taste: Abspielen');
  await press(44);
  s = await state(); assert.ok(s.elapsed >= 2000 && s.marker === 1, 'Taste: Marker 2 ' + JSON.stringify(s));
  await press(43);
  s = await state(); assert.ok(s.elapsed >= 500 && s.elapsed < 1300, 'Taste: voriger Marker ' + s.elapsed);
  await press(41);
  s = await state(); assert.ok(s.paused, 'Taste: Pause');
  await press(42);
  s = await state(); assert.deepStrictEqual([s.paused, s.elapsed], [true, 2000], 'Taste: nächster Marker in der Pause');
  await press(41);
  s = await state(); assert.ok(s.running && !s.paused && s.elapsed >= 2000, 'Taste: Fortsetzen');
  await press(45);
  s = await state(); assert.strictEqual(s.running, false, 'Taste: Stopp');
  const log = (await a.call('input.log.get', { after: 0 })).result.entries.filter((e) => e.universe === 0 && e.channel === 40 && e.actions?.length);
  assert.ok(log.some((e) => e.actions[0].action === 'show.play' && e.actions[0].function === 'Show S3'), 'Protokoll nennt die Show');
  await a.call('project.extra.set', { key: 'inputs', value: inBefore ?? null });

  // Show als Schritt im Ablauf: „nach Ende weiter“ (Server schickt am Ende der Show cue.go), auch nach Springen in der Show
  const ch = (await a.call('chaser.create', { name: 'Ablauf mit Show', steps: [{ function: sh.id, hold: null, showAuto: true }, { function: 0, hold: null }] })).result;
  assert.deepStrictEqual(ch.steps.map((x) => x.showAuto), [true, undefined], 'cue.get meldet die Einstellung je Show-Schritt');
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'showStepAuto' })).result.value, { [ch.id]: [sh.id] });
  await a.call('cue.go', { id: ch.id }); await sleep(300);
  assert.ok((await state()).running, 'Weiter startet die Show');
  s = (await a.call('show.marker', { id: sh.id, index: 1 })).result;   // springen: die Show läuft weiter als Schritt des Ablaufs
  assert.ok(s.running && s.elapsed >= 2000);
  a.events.length = 0;
  assert.ok(await a.until((e) => e.event === 'cue.state' && e.data.id === ch.id && e.data.step === 1, 5000), 'am Ende der Show: weiter zu Schritt 2');
  await sleep(300);
  assert.strictEqual((await state()).running, false, 'Show ist aus');
  // „warten“: Einstellung aus (andere Aufrufer ohne showAuto lassen sie stehen)
  await a.call('chaser.steps.set', { id: ch.id, steps: [{ function: sh.id, hold: null }, { function: 0, hold: null }] });
  assert.ok((await a.call('cue.get', { id: ch.id })).result.steps[0].showAuto, 'ohne Feld: bleibt');
  await a.call('chaser.steps.set', { id: ch.id, steps: [{ function: sh.id, hold: null, showAuto: false }, { function: 0, hold: null }] });
  assert.strictEqual((await a.call('project.extra.get', { key: 'showStepAuto' })).result.value, undefined, 'aus: Eintrag weg');
  await a.call('cue.goto', { id: ch.id, step: 0 }); await sleep(300);
  await a.call('show.seek', { id: sh.id, to: 2700 });
  await sleep(1500);
  const c = (await a.call('cue.get', { id: ch.id })).result;
  assert.deepStrictEqual([c.running, c.step, (await state()).running], [true, 0, false], 'wartet auf Weiter');
  await a.call('cue.stop', { id: ch.id });
  // MCP-Lesen: get_effect zeigt den Abspielzustand (in mcp.test.mjs); hier nur: show.state ohne id listet laufende
  await a.call('project.extra.set', { key: 'fnNotes', value: notesBefore ?? null });
  await a.call('project.extra.set', { key: 'showMarkers', value: null });
  await a.call('function.delete', { id: ch.id });
  await a.call('function.delete', { id: sh.id });
});

await step('Skript: anlegen, Syntax prüfen ohne Ausführen, läuft in QLC+, systemCommand gesperrt', async () => {
  const sc = (await a.call('script.create', { name: 'Skript Test', text: 'Engine.startFunction(0);\nEngine.waitTime(500);\nEngine.stopFunction(0);' })).result;
  assert.deepStrictEqual([sc.name, sc.errors], ['Skript Test', []]);
  assert.match((await a.call('script.get', { id: sc.id })).result.text, /waitTime\(500\)/);
  const run = async (id) => (await a.call('function.get', { id })).result.running;
  await a.call('function.start', { id: sc.id }); await sleep(250);
  assert.strictEqual(await run(0), true, 'Skript startet Szene');
  await sleep(700);
  assert.strictEqual(await run(0), false, 'und stoppt sie nach der Wartezeit');
  const bad = (await a.call('script.set', { id: sc.id, text: 'Engine.startFunction(0' })).result;
  assert.ok(bad.errors.length === 1 && /Zeile/.test(bad.errors[0]), JSON.stringify(bad.errors));
  // aus dem Rahmen ausbrechen geht nicht: wird nur übersetzt, nie ausgeführt – der Server antwortet sofort weiter
  const t0 = Date.now();
  const esc = (await a.call('script.set', { id: sc.id, text: '}); while (true) {} (function () {' })).result;
  assert.ok(esc.errors.length >= 1 && Date.now() - t0 < 2000, 'kein Hänger');
  assert.ok((await a.call('system.info')).result, 'Server antwortet');
  for (const t of ['Engine.systemCommand("touch /tmp/x")', 'systemcommand:echo arg:1'])
    assert.strictEqual((await a.call('script.set', { id: sc.id, text: t })).error.code, 'invalid', t);
  assert.strictEqual((await a.call('script.create', { name: 'X', text: 'Engine.SYSTEMCOMMAND("x")' })).error.code, 'invalid');
  assert.strictEqual((await a.call('script.get', { id: 0 })).error.code, 'notfound');
  // Endlosschleife in einer Show (Länge 0 = „Länge der Funktion“ ließ QLC+ das Skript probeweise ausführen)
  const loop = (await a.call('script.create', { name: 'Schleife', text: 'while (true) {}' })).result;
  const shw = (await a.call('show.create', { name: 'Show mit Skript' })).result;
  let t1 = Date.now();
  const ss = (await a.call('show.set', { id: shw.id, tracks: [{ items: [{ function: loop.id, start: 0, duration: 0 }] }] })).result;
  assert.ok(Date.now() - t1 < 2000 && ss.tracks[0].items[0].duration === 5000, 'show.set führt das Skript nicht aus');
  // dasselbe aus einem importierten Projekt (Länge 0 im XML): die Engine bricht die Probe-Auswertung nach 0,5 s ab
  const xml0 = (await a.call('project.export')).result.xml.replace(/(<ShowFunction[^>]*Duration=")5000(")/, '$10$2');
  assert.match(xml0, /<ShowFunction[^>]*Duration="0"/, 'Länge 0 im Projekt');
  await a.call('project.import', { xml: xml0 }); await sleep(1500);
  t1 = Date.now();
  const g0 = (await a.call('show.get', { id: shw.id })).result;
  assert.ok(g0 && Date.now() - t1 < 3000, 'show.get kommt zurück (' + (Date.now() - t1) + ' ms)');
  assert.ok((await a.call('system.info')).result, 'Server läuft');
  // Skripte sehen nur die Skript-Befehle, nicht den Thread dahinter (terminate/deleteLater/start)
  const bad2 = (await a.call('script.create', { name: 'Thread', text: 'Engine.terminate(); Engine.deleteLater(); Engine.start();' })).result;
  await a.call('function.start', { id: bad2.id }); await sleep(800);
  assert.ok((await a.call('system.info')).result, 'Server läuft nach Engine.terminate()');
  await a.call('function.stopAll');
  // Projekt mit systemCommand von außen (Import): QLC+ führt den Befehl nicht aus
  const fs = await import('node:fs');
  const mark = '/tmp/ldc-sys-' + process.pid;
  await a.call('script.set', { id: sc.id, text: 'Engine.startFunction(0);\nEngine.stopFunction(0);' });
  const xml = (await a.call('project.export')).result.xml;
  const enc = encodeURIComponent('Engine.stopFunction(0);').replace(/[()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  assert.ok(xml.includes(enc), 'Skript im Export (Zeilen URL-kodiert)');
  const evil = xml.replace(enc, encodeURIComponent(`Engine.systemCommand("touch ${mark}");`));
  await a.call('project.import', { xml: evil }); await sleep(1500);
  assert.match((await a.call('script.get', { id: sc.id })).result.text, /systemCommand\("touch/, 'Befehl ist im importierten Skript');
  await a.call('function.start', { id: sc.id }); await sleep(800);
  if (!/^(http:\/\/)?(127\.0\.0\.1|localhost)/.test(HTTP.replace('http://', ''))) console.log('    (Server nicht lokal – Datei-Prüfung übersprungen)');
  else assert.ok(!fs.existsSync(mark), 'systemCommand wurde ausgeführt!');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Audio/Video: hochladen (HTTP), Liste, Audio-Funktion anlegen, Prüfungen, Größengrenze, löschen', async () => {
  // 0,3 s Stille als WAV (8 kHz, 8 Bit, mono)
  const n = 2400, wav = Buffer.alloc(44 + n);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(n, 40); wav.fill(128, 44);
  const up = (name, body, headers = {}) => fetch(HTTP + '/api/v2/media?name=' + encodeURIComponent(name), { method: 'POST', headers: { Origin: HTTP, Cookie: adminCookie, ...headers }, body });
  const r = await up('Einzug Orgel.wav', wav);
  assert.strictEqual(r.status, 200, await r.clone().text());
  assert.deepStrictEqual(await r.json(), { name: 'Einzug Orgel.wav', size: wav.length, kind: 'audio' });
  // Unicode: „ü“ als u + Trema (macOS) wird zum normalen „ü“
  const nfd = await up('Gru\u0308n.wav', wav);
  assert.strictEqual((await nfd.json()).name, 'Gr\u00fcn.wav', 'NFC');
  await a.call('media.delete', { name: 'Gr\u00fcn.wav' });
  for (const bad of ['../x.wav', 'a/b.wav', 'x.exe', '.wav', 'evil.sh', 'CON.mp3', 'com1.wav', 'Nul.mp4'])
    assert.strictEqual((await up(bad, wav)).status, 400, bad);
  assert.strictEqual((await fetch(HTTP + '/api/v2/media?name=g.wav', { method: 'POST', headers: { Origin: HTTP }, body: wav })).status, 403, 'Gast darf nicht');
  assert.strictEqual((await up('x.wav', wav, { Origin: 'http://evil.example' })).status, 403, 'fremde Herkunft');
  // andere Adressen: höchstens 8 MB je Anfrage (auch ohne Anmeldung)
  const big8 = await fetch(HTTP + '/api/v2/login', { method: 'POST', headers: { Origin: HTTP }, body: Buffer.alloc(9 * 1024 * 1024) }).then((x) => x.status).catch(() => 'getrennt');
  assert.ok(big8 === 'getrennt' || big8 >= 400, 'Grenze 8 MB: ' + big8);
  // über 64 MB: Verbindung wird getrennt, Server läuft weiter
  const big = await up('gross.wav', Buffer.alloc(70 * 1024 * 1024)).then((x) => x.status).catch(() => 'getrennt');
  assert.ok(big === 'getrennt' || big === 413, 'Grenze: ' + big);
  assert.ok((await a.call('system.info')).result, 'Server antwortet');
  const dl = await fetch(HTTP + '/api/v2/media/' + encodeURIComponent('Einzug Orgel.wav'), { headers: { Cookie: adminCookie } });
  assert.strictEqual(dl.status, 200);
  assert.ok(Buffer.from(await dl.arrayBuffer()).equals(wav), 'Herunterladen: gleiche Datei');
  assert.strictEqual((await fetch(HTTP + '/api/v2/media/' + encodeURIComponent('Einzug Orgel.wav'))).status, 403, 'Gast nicht');
  assert.strictEqual((await fetch(HTTP + '/api/v2/media/..%2Flightdeck-auth.json', { headers: { Cookie: adminCookie } })).status, 404, 'kein Pfad nach außen');
  const dev = (await a.call('audio.devices')).result;
  assert.ok(Array.isArray(dev.devices));
  assert.strictEqual((await a.call('audio.device.set', { output: 'gibt-es-nicht' })).error.code, 'notfound');
  assert.strictEqual((await a.call('audio.device.set', { output: '' })).result.output, '', 'Standardgerät');
  // Ton wie im Dialog von QLC+ 5 (K4): Abtastrate/Kanäle des Eingangs, Puffer des Ausgangs, Pegel-Vorschau
  assert.deepStrictEqual([dev.sampleRate, dev.channels, dev.outputBufferMs], [44100, 1, 100], 'Vorgaben wie QLC+');
  const ad = (await a.call('audio.device.set', { sampleRate: 48000, channels: 2, outputBufferMs: 250 })).result;
  assert.deepStrictEqual([ad.sampleRate, ad.channels, ad.outputBufferMs], [48000, 2, 250]);
  for (const bad of [{ sampleRate: 12345 }, { channels: 3 }, { outputBufferMs: 5 }, { outputBufferMs: 105 }, { outputBufferMs: 2000 }])
    assert.strictEqual((await a.call('audio.device.set', bad)).error.code, 'invalid', JSON.stringify(bad));
  const back = (await a.call('audio.device.set', { sampleRate: 44100, channels: 1, outputBufferMs: 100 })).result;
  assert.deepStrictEqual([back.sampleRate, back.channels, back.outputBufferMs], [44100, 1, 100]);
  assert.strictEqual((await a.call('audio.input.preview', { on: true })).result.preview, true);
  assert.strictEqual((await a.call('audio.devices')).result.preview, true);
  assert.strictEqual((await a.call('audio.input.preview', {})).error.code, 'invalid');
  assert.strictEqual((await a.call('audio.input.preview', { on: false })).result.preview, false);
  assert.strictEqual((await a.call('audio.devices')).result.preview, false);
  const list = (await a.call('media.list')).result;
  assert.deepStrictEqual(list.files.map((f) => [f.name, f.kind]), [['Einzug Orgel.wav', 'audio']]);
  const au = (await a.call('audio.create', { file: 'Einzug Orgel.wav' })).result;
  assert.deepStrictEqual([au.name, au.type], ['Einzug Orgel', 'Audio']);
  const mg = (await a.call('media.get', { id: au.id })).result;
  assert.deepStrictEqual([mg.file, mg.found, mg.path], ['Einzug Orgel.wav', true, undefined], 'kein Pfad auf dem Gerät');
  assert.strictEqual((await a.call('audio.create', { file: 'fehlt.wav' })).error.code, 'invalid');
  assert.strictEqual((await a.call('video.create', { file: 'Einzug Orgel.wav' })).error.code, 'invalid', 'kein Video');
  assert.strictEqual((await a.call('media.delete', { name: '../lightdeck-auth.json' })).error.code, 'notfound');
  await a.call('function.start', { id: au.id }); await sleep(800);   // ohne Tonausgabe darf nichts abstürzen
  await a.call('function.stop', { id: au.id });
  assert.strictEqual((await a.call('media.delete', { name: 'Einzug Orgel.wav' })).error.code, 'inuse', 'noch benutzt');
  await a.call('function.delete', { id: au.id }); await sleep(300);
  assert.strictEqual((await a.call('media.delete', { name: 'Einzug Orgel.wav' })).result?.deleted, true);
  assert.deepStrictEqual((await a.call('media.list')).result.files, []);
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Licht nach Musik: Band über Schwelle startet, darunter aus, Lautstärke regelt Helligkeit; ohne Mikrofon kein Absturz', async () => {
  await a.call('subscribe', { topics: ['audio'] });
  await a.call('project.extra.set', { key: 'audioTriggers', value: { enabled: true, bands: 4, bars: [
    { bar: 1, function: 0, action: 'trigger', min: 100, max: 200 }, { bar: 0, function: 1, action: 'fader' }] } });
  await sleep(1500);   // Aufnahme startet (in der CI ohne Toneingang) – der Server muss weiterlaufen
  assert.ok((await a.call('system.info')).result, 'Server läuft');
  const run = async (id) => (await a.call('function.get', { id })).result.running;
  const lv = (l) => a.call('audio.trigger.simulate', { levels: l });
  await lv([0, 220, 0, 0, 0]); await sleep(250);
  assert.strictEqual(await run(0), true, 'Bass laut: an');
  assert.ok(await a.until((e) => e.event === 'audio.levels' && e.data.levels[1] === 220), 'Pegel an die Oberfläche');
  await lv([0, 150, 0, 0, 0]); await sleep(250);
  assert.strictEqual(await run(0), true, 'zwischen den Schwellen: bleibt an');
  await lv([0, 50, 0, 0, 0]); await sleep(250);
  assert.strictEqual(await run(0), false, 'leise: aus');
  await lv([128, 0, 0, 0, 0]); await sleep(250);
  assert.strictEqual(await run(1), true, 'Lautstärke > 0: Funktion an');
  assert.ok(Math.abs((await a.call('function.get', { id: 1 })).result.intensity - 128 / 255) < 0.01, 'Helligkeit folgt der Lautstärke');
  assert.strictEqual((await a.call('audio.trigger.simulate', { levels: [] })).error.code, 'invalid');
  assert.strictEqual(typeof (await a.call('audio.trigger.state')).result.capturing, 'boolean');
  await a.call('project.extra.set', { key: 'audioTriggers', value: null }); await sleep(300);
  assert.strictEqual((await a.call('audio.trigger.state')).result.capturing, false, 'aus: Aufnahme beendet');
  await a.call('function.stopAll'); await a.call('function.intensity.set', { id: 1, value: 1 });
});

await step('Update: neue Fassung erkennen (build.json im Release) und über den Webhook anstoßen', async () => {
  // Ersatz für GitHub/Portainer: liefert eine „neuere“ build.json und merkt sich den Webhook-Aufruf (LDC_UPDATE_BASE/LDC_UPDATE_WEBHOOK)
  if (!process.env.LDC_UPDATE_TEST_PORT) { console.log('    (kein Update-Testserver eingerichtet – übersprungen)'); return; }
  const http = await import('node:http');
  let hooked = 0;
  // eigene Fassung für alle lesbar (Seite lädt bei neuer Fassung neu)
  const cur = (await a.call('system.info')).result.build;
  assert.ok(typeof cur === 'string' && cur.length > 0, 'system.info.build');
  // Versions-Feed der neuen Fassung: zwei neue Einträge, dann die installierte Fassung
  const feed = [{ commit: 'neu0000', date: '2026-12-31T00:00:00Z', title: 'Neu B: zweite Änderung' }, { commit: 'mitte00', date: '2026-12-30T00:00:00Z', title: 'Neu A' },
    { commit: cur, date: '2026-12-01T00:00:00Z', title: 'installiert' }, { commit: 'alt0000', date: '2026-11-01T00:00:00Z', title: 'älter' }];
  const srv = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url.endsWith('/build.json')) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ commit: 'neu0000', date: '2026-12-31T00:00:00Z', channel: 'entwicklungsstand', changes: feed })); return; }
    if (req.method === 'POST' && req.url === '/hook') { hooked++; res.statusCode = 204; res.end(); return; }
    res.statusCode = 404; res.end();
  });
  await new Promise((r) => srv.listen(Number(process.env.LDC_UPDATE_TEST_PORT), '127.0.0.1', r));
  try {
    a.events.length = 0;
    const s0 = (await a.call('system.update.check', { refresh: true })).result;
    assert.strictEqual(s0.mode, 'webhook');
    // Installer laden und starten gibt es nur unter Windows (update_installer.test.mjs); Linux bleibt bei Dienst/Webhook
    if (process.platform !== 'win32') assert.ok(!('download' in s0) && !('progress' in s0), 'kein Windows-Installer unter Linux');
    assert.ok(s0.current.commit, 'eigene Fassung bekannt: ' + JSON.stringify(s0.current));
    const ev = await a.until((e) => e.event === 'system.update' && e.data.latest, 8000);
    assert.ok(ev, 'Ergebnis als Ereignis');
    assert.deepStrictEqual([ev.data.available, ev.data.latest.commit], [true, 'neu0000']);
    assert.deepStrictEqual(ev.data.news.map((c) => c.title), ['Neu B: zweite Änderung', 'Neu A'], 'was das Update bringt');
    assert.ok(!('changes' in ev.data.latest) && !('changes' in ev.data.current), 'Feed nicht doppelt im Zustand');
    const r = (await a.call('system.update.run')).result;
    assert.strictEqual(r.running, true);
    for (let i = 0; i < 50 && !hooked; i++) await sleep(100);
    assert.strictEqual(hooked, 1, 'Webhook aufgerufen');
    assert.strictEqual((await a.call('system.update.run')).error.code, 'running', 'nicht doppelt');
  } finally { srv.close(); }
});

await step('Überblenden beim Starten (fadeIn/fadeOut wie in QLC+): Szene blendet in 2 s ein und wieder aus', async () => {
  const ch0 = async () => (await a.call('universe.values', { universe: 1 })).result.values[0];
  await a.call('function.stopAll'); await sleep(300);
  await a.call('function.start', { id: 0, fadeIn: 2000, fadeOut: 2000 }); await sleep(700);
  const mid = await ch0();
  assert.ok(mid > 0 && mid < 255, 'während des Einblendens: ' + mid);
  await sleep(1800);
  assert.strictEqual(await ch0(), 255, 'nach 2 s ganz an');
  await a.call('function.stop', { id: 0 }); await sleep(700);
  const out = await ch0();
  assert.ok(out > 0 && out < 255, 'während des Ausblendens: ' + out);
  await sleep(1800);
  assert.strictEqual(await ch0(), 0, 'nach 2 s aus');
  // ohne Angabe wie bisher (Zeiten der Szene, hier 0)
  await a.call('function.start', { id: 0 }); await sleep(300);
  assert.strictEqual(await ch0(), 255);
  // Ausblendzeit erst beim Stoppen angeben (Solo-Gruppe: Überblenden zur nächsten Szene)
  await a.call('function.stop', { id: 0, fadeOut: 2000 }); await sleep(700);
  const out2 = await ch0();
  assert.ok(out2 > 0 && out2 < 255, 'Stoppen mit fadeOut blendet aus: ' + out2);
  await sleep(1800);
  assert.strictEqual(await ch0(), 0, 'danach aus');
  await a.call('function.stopAll'); await sleep(300);
});

await step('Sequenz: anlegen (erster Schritt = aktuelle Ausgabe), Werte je Schritt, läuft in QLC+, Rückgängig', async () => {
  await a.call('function.start', { id: 0 }); await sleep(400);   // „Rot“ an → erster Schritt übernimmt die Ausgabe
  const before = (await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3);
  const sq = (await a.call('sequence.create', { name: 'Seq Test' })).result;
  await a.call('function.stopAll'); await sleep(300);
  assert.strictEqual(sq.sequence, true);
  assert.deepStrictEqual(sq.fixtures, [0]);
  assert.deepStrictEqual(sq.steps[0].values.map((v) => v[2]), before, 'Schritt 1 = Ausgabe');
  assert.ok(!(await a.call('function.list')).result.some((f) => f.id === sq.scene), 'Szene hinter der Sequenz bleibt versteckt');
  const r = (await a.call('chaser.steps.set', { id: sq.id, steps: [
    { values: [[0, 0, 10], [0, 1, 20], [0, 2, 30]], note: 'A' }, { values: [[0, 0, 200]], hold: 500, note: 'B' }] })).result;
  assert.deepStrictEqual(r.steps.map((x) => x.values.map((v) => v[2])), [[10, 20, 30], [200, 0, 0]]);
  await a.call('cue.go', { id: sq.id }); await sleep(500);
  assert.deepStrictEqual((await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3), [10, 20, 30], 'QLC+ gibt Schritt 1 aus');
  await a.call('cue.go', { id: sq.id }); await sleep(400);
  assert.strictEqual((await a.call('universe.values', { universe: 1 })).result.values[0], 200, 'Schritt 2');
  await a.call('cue.stop', { id: sq.id });
  await a.call('project.undo'); await sleep(300);
  assert.deepStrictEqual((await a.call('cue.get', { id: sq.id })).result.steps.length, 1, 'Rückgängig: wieder ein Schritt');
  assert.strictEqual((await a.call('sequence.create', { name: 'Seq Test' })).error.code, 'invalid', 'Name doppelt');
  assert.strictEqual((await a.call('sequence.create', { name: 'Leer', fixtures: [99] })).error.code, 'invalid');
  // weitere Lampe aufnehmen: in jedem Schritt mit 0
  const dm = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Seq-Dimmer', universe: 1, address: 500, channels: 2 })).result.fixtures[0];
  const add = (await a.call('sequence.fixtures.add', { id: sq.id, fixtures: [dm.id, dm.id] })).result;
  assert.strictEqual(add.added, 1);
  assert.ok(add.steps.every((x) => x.values.filter((v) => v[0] === dm.id).map((v) => v[2]).join() === '0,0'), JSON.stringify(add.steps));
  assert.strictEqual((await a.call('sequence.fixtures.add', { id: sq.id, fixtures: [dm.id] })).result.added, 0, 'schon drin');
  assert.strictEqual((await a.call('sequence.fixtures.add', { id: sq.id, fixtures: [999] })).error.code, 'invalid');
  assert.strictEqual((await a.call('sequence.fixtures.add', { id: 9999, fixtures: [dm.id] })).error.code, 'notfound');
  // Lampe mit fehlenden Kanälen (z. B. in QLC+ angelegt: nur Farbe, kein Dimmer): fehlende Kanäle kommen dazu, Werte bleiben
  const sr = (await a.call('scene.get', { id: sq.scene })).result;
  const rm = (await a.call('scene.values.set', { id: sq.scene, rev: sr.rev, values: [{ fixture: 0, channel: 0, value: null }] }));
  assert.ok(!rm.error, JSON.stringify(rm.error));
  const cur = (await a.call('cue.get', { id: sq.id })).result;
  await a.call('chaser.steps.set', { id: sq.id, rev: cur.rev, steps: [{ values: [[0, 1, 77]], hold: null }] });
  assert.ok(!(await a.call('cue.get', { id: sq.id })).result.steps[0].values.some((v) => v[0] === 0 && v[1] === 0), 'Kanal 0 fehlt');
  const fill = (await a.call('sequence.fixtures.add', { id: sq.id, fixtures: [0] })).result;
  assert.deepStrictEqual([fill.added, fill.channelsAdded], [0, 1], JSON.stringify(fill));
  assert.deepStrictEqual(fill.steps[0].values.filter((v) => v[0] === 0), [[0, 0, 0], [0, 1, 77], [0, 2, 0]], 'Kanal 0 ergänzt, Werte bleiben');
  await a.call('chaser.steps.set', { id: sq.id, rev: fill.rev, steps: [{ values: [[0, 0, 255], [0, 1, 77]], hold: null }] });
  await a.call('cue.go', { id: sq.id }); await sleep(400);
  assert.strictEqual((await a.call('universe.values', { universe: 1 })).result.values[0], 255, 'ergänzter Kanal leuchtet');
  await a.call('cue.stop', { id: sq.id });
  // löschen nimmt die versteckte Werte-Szene mit
  await a.call('function.delete', { id: sq.id }); await sleep(300);
  assert.strictEqual((await a.call('function.get', { id: sq.scene })).error?.code, 'notfound', 'Werte-Szene mit gelöscht');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Projekte: speichern unter Namen, Versionen, neu, öffnen, Version öffnen, Start-Projekt', async () => {
  await a.call('project.import', { xml: qxw }); await sleep(1500);
  assert.strictEqual((await a.call('project.save')).error.code, 'invalid', 'ohne Namen nach Import');
  assert.strictEqual((await a.call('project.save', { name: '../böse' })).error.code, 'invalid');
  assert.strictEqual((await a.call('project.save', { name: 'Gottesdienst Sonntag' })).result.name, 'Gottesdienst Sonntag');
  assert.strictEqual((await a.call('project.info')).result.name, 'Gottesdienst Sonntag');
  let files = (await a.call('project.files.list')).result.files;
  assert.deepStrictEqual(files.map((f) => [f.name, f.current, f.versions]), [['Gottesdienst Sonntag', true, 0]]);
  await sleep(1100); // Versionen tragen die Sekunde im Namen
  await a.call('scene.create', { name: 'Neu nach Speichern' });
  assert.strictEqual((await a.call('project.save')).result.name, 'Gottesdienst Sonntag', 'speichern ohne Namen = gleiche Datei');
  files = (await a.call('project.files.list')).result.files;
  assert.strictEqual(files[0].versions, 1, 'alte Fassung als Version');
  const versions = (await a.call('project.versions.list', { name: 'Gottesdienst Sonntag' })).result;
  assert.strictEqual(versions.length, 1);
  // Start-Projekt
  assert.strictEqual((await a.call('project.autostart.set', { name: 'Gottesdienst Sonntag' })).result.autostart, 'Gottesdienst Sonntag');
  assert.strictEqual((await a.call('project.files.list')).result.files[0].autostart, true);
  // neu → leer; öffnen → wieder da
  await a.call('project.new'); await sleep(1000);
  assert.deepStrictEqual((await a.call('function.list')).result, []);
  assert.strictEqual((await a.call('project.info')).result.name, null);
  await a.call('project.open', { name: 'Gottesdienst Sonntag' }); await sleep(1500);
  assert.ok((await a.call('function.list')).result.some((f) => f.name === 'Neu nach Speichern'));
  // alte Version öffnen: ohne die neue Szene, Name bleibt das Projekt
  await a.call('project.open', { name: 'Gottesdienst Sonntag', version: versions[0].version }); await sleep(1500);
  assert.ok(!(await a.call('function.list')).result.some((f) => f.name === 'Neu nach Speichern'), 'alte Fassung');
  assert.strictEqual((await a.call('project.info')).result.name, 'Gottesdienst Sonntag');
  assert.strictEqual((await a.call('project.open', { name: 'Gibt es nicht' })).error.code, 'notfound');
  assert.strictEqual((await a.call('project.autostart.set', { name: null })).result.autostart, null);
  // Rechte
  await a.call('auth.pin.set', { role: 'technician', pin: '7777' });
  const t = client(); await t.open; await t.call('auth.login', { pin: '7777' });
  assert.ok(Array.isArray((await t.call('project.files.list')).result.files), 'Techniker sieht Projekte');
  assert.strictEqual((await t.call('project.open', { name: 'Gottesdienst Sonntag' })).error.code, 'forbidden', 'öffnen nur Admin');
  assert.strictEqual((await t.call('project.save', { path: '/tmp/x.qxw' })).error.code, 'forbidden', 'Pfad nur Admin');
  t.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Ein-/Ausgänge: Universes, Plugins, Ausgang setzen und entfernen, Universe anlegen', async () => {
  const io = (await a.call('io.get')).result;
  assert.ok(io.universes.length >= 1 && io.universes[0].universe === 1, JSON.stringify(io.universes));
  const plugin = io.plugins.find((p) => ['Loopback', 'E1.31', 'ArtNet'].includes(p.name) && p.outputs.length);
  if (plugin) {
    const r = (await a.call('io.output.set', { universe: 1, plugin: plugin.name, line: 0 })).result;
    assert.strictEqual(r.universes[0].outputs[0].plugin, plugin.name);
    assert.strictEqual((await a.call('io.output.set', { universe: 1, plugin: plugin.name, line: 999 })).error.code, 'invalid');
    const r2 = (await a.call('io.output.set', { universe: 1, plugin: null })).result;
    assert.deepStrictEqual(r2.universes[0].outputs, []);
  } else if (process.env.LDC_EXPECT_PLUGINS === '1') assert.fail('keine Ausgabe-Plugins gefunden: ' + io.plugins.map((p) => p.name));
  else console.log('    (keine Plugins im lokalen Build – Ausgang setzen übersprungen)');
  // Netzwerk-Einstellungen (Art-Net / sACN) wie im Ausgangs-Dialog von QLC+
  for (const name of ['ArtNet', 'E1.31']) {
    const pl = io.plugins.find((p) => p.name === name && p.outputs.length);
    if (!pl) continue;
    await a.call('io.output.set', { universe: 1, plugin: name, line: 0 });
    const prm = name === 'ArtNet' ? { outputIP: '10.0.0.77', outputUni: 3, transmitMode: 'Partial' } : { multicast: false, ucastIP: '10.0.0.78', universe: 5, priority: 120 };
    const r = (await a.call('io.output.params.set', { universe: 1, params: prm })).result;
    const got = r.universes[0].outputs[0].params;
    for (const [k, v] of Object.entries(prm)) assert.strictEqual(String(got[k]), String(name === 'E1.31' && k === 'multicast' ? 0 : v), name + ' ' + k + ' ' + JSON.stringify(got));
    assert.strictEqual((await a.call('io.output.params.set', { universe: 1, params: { outputIP: '300.1.1.1', ucastIP: 'x' } })).error.code, 'invalid');
    assert.strictEqual((await a.call('io.output.params.set', { universe: 1, params: { boese: 1 } })).error.code, 'invalid');
    await a.call('io.output.set', { universe: 1, plugin: null });
  }
  assert.strictEqual((await a.call('io.output.params.set', { universe: 1, params: {} })).error.code, 'notfound');
  // USB-DMX-Adapter (Plugin „DMX USB“): Liste, Arten, Neu suchen; ohne angeschlossenen Adapter kein Setzen
  const du = (await a.call('io.dmxusb.get')).result;
  assert.strictEqual(du.types.length, 9);
  assert.ok(Array.isArray(du.adapters));
  if (process.env.LDC_EXPECT_PLUGINS === '1') {
    assert.strictEqual(du.available, true, 'Plugin DMX USB geladen');
    assert.ok(Array.isArray((await a.call('io.dmxusb.rescan')).result.adapters), 'Neu suchen');
    assert.strictEqual((await a.call('io.dmxusb.set', { serial: 'GIBTSNICHT', type: 1, frequency: 30 })).error.code, 'notfound');
  }
  assert.strictEqual((await a.call('io.dmxusb.set', { serial: 'X', type: 99, frequency: 30 })).error.code, du.available ? 'invalid' : 'notfound');
  // Durchleitung und Eingangsprofile
  assert.strictEqual((await a.call('io.universe.passthrough.set', { universe: 1, on: true })).result.universes[0].passthrough, true);
  assert.strictEqual((await a.call('io.universe.passthrough.set', { universe: 1, on: false })).result.universes[0].passthrough, false);
  assert.strictEqual((await a.call('io.universe.passthrough.set', { universe: 1 })).error.code, 'invalid');
  assert.ok(Array.isArray(io.profiles), 'Profile-Liste');
  if (process.env.LDC_EXPECT_PLUGINS === '1') assert.ok(io.profiles.length > 10, 'mitgelieferte Eingangsprofile: ' + io.profiles.length);
  assert.strictEqual((await a.call('io.input.profile.set', { universe: 1, profile: 'Gibt es nicht' })).error.code, 'notfound');
  const inPlug = io.plugins.find((p) => p.inputs.length);
  if (inPlug && io.profiles.length) {
    await a.call('io.input.set', { universe: 1, plugin: inPlug.name, line: 0 });
    const pr = (await a.call('io.input.profile.set', { universe: 1, profile: io.profiles[0] })).result;
    assert.strictEqual(pr.universes[0].input.profile, io.profiles[0]);
    await a.call('io.input.set', { universe: 1, plugin: null });
  }
  assert.strictEqual((await a.call('io.output.set', { universe: 1, plugin: 'GibtsNicht', line: 0 })).error.code, 'notfound');
  assert.strictEqual((await a.call('io.output.set', { universe: 99, plugin: null })).error.code, 'invalid');
  const n = io.universes.length;
  const add = (await a.call('io.universe.add', { name: 'Empore' })).result;
  assert.deepStrictEqual(add, { universe: n + 1, name: 'Empore' });
  assert.strictEqual((await a.call('io.universe.rename', { universe: n + 1, name: 'Empore links' })).result.name, 'Empore links');
  // Universe entfernen: nur das letzte, nicht mit Lampen
  assert.strictEqual((await a.call('io.universe.remove', { universe: 1 })).error.code, 'invalid', 'nicht das erste/mit Lampen');
  await a.call('io.universe.add', {});
  assert.strictEqual((await a.call('io.universe.remove', { universe: n + 2 })).result.universes.length, n + 1);
  // Master: Art und Wirkung (wie die Eigenschaften der Virtuellen Konsole)
  const gm = (await a.call('engine.grandMaster.mode', { valueMode: 'limit', channelMode: 'all' })).result;
  assert.deepStrictEqual([gm.grandMasterValueMode, gm.grandMasterChannelMode], ['limit', 'all']);
  assert.strictEqual((await a.call('engine.grandMaster.mode', { valueMode: 'x' })).error.code, 'invalid');
  assert.strictEqual((await a.call('project.extra.get', { key: 'grandMaster' })).result.value.valueMode, 'limit', 'im Projekt gespeichert');
  await a.call('engine.grandMaster.mode', { valueMode: 'reduce', channelMode: 'intensity' });
  // Rechte: Techniker sieht, ändert nicht
  await a.call('auth.pin.set', { role: 'technician', pin: '8888' });
  const t = client(); await t.open; await t.call('auth.login', { pin: '8888' });
  assert.ok((await t.call('io.get')).result.universes.length > n);
  assert.strictEqual((await t.call('io.output.set', { universe: 1, plugin: null })).error.code, 'forbidden');
  assert.strictEqual((await t.call('io.output.params.set', { universe: 1, params: {} })).error.code, 'forbidden');
  t.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Mehrere Ausgänge je Universe (K2): anhängen, doppelt abgelehnt, Pause/Blackout je Ausgang, entfernen, im Projekt als mehrere <Output>', async () => {
  const io = (await a.call('io.get')).result;
  const lb = io.plugins.find((p) => p.name === 'Loopback' && p.outputs.length >= 3);
  if (!lb) {
    if (process.env.LDC_EXPECT_PLUGINS === '1') assert.fail('Plugin Loopback fehlt');
    console.log('    (kein Loopback-Plugin – übersprungen)'); return;
  }
  const outs = async () => (await a.call('io.get')).result.universes[0].outputs;
  await a.call('io.output.set', { universe: 1, plugin: 'Loopback', line: 0 });
  const r = (await a.call('io.output.add', { universe: 1, plugin: 'Loopback', line: 1 })).result;
  assert.strictEqual(r.index, 1);
  assert.deepStrictEqual(r.universes[0].outputs.map((o) => [o.index, o.plugin, o.line, o.paused, o.blackout, o.missing]),
    [[0, 'Loopback', 0, false, false, false], [1, 'Loopback', 1, false, false, false]]);
  assert.strictEqual((await a.call('io.output.add', { universe: 1, plugin: 'Loopback', line: 1 })).error.code, 'conflict', 'gleiche Leitung zweimal');
  assert.strictEqual((await a.call('io.output.set', { universe: 1, index: 0, plugin: 'Loopback', line: 1 })).error.code, 'conflict', 'umstellen auf belegte Leitung');
  assert.strictEqual((await a.call('io.output.add', { universe: 1, plugin: 'Loopback', line: 99 })).error.code, 'invalid');
  assert.strictEqual((await a.call('io.output.add', { universe: 1, plugin: 'GibtsNicht', line: 0 })).error.code, 'notfound');
  assert.strictEqual((await a.call('io.output.add', { universe: 99, plugin: 'Loopback', line: 0 })).error.code, 'invalid');
  // Pause/Blackout je Ausgang (wie QLC+ 5): Zustand in io.get und io.status, nicht im Projekt
  a.events.length = 0;
  let st = (await a.call('io.output.state.set', { universe: 1, index: 1, paused: true })).result;
  assert.deepStrictEqual(st.universes[0].outputs.map((o) => o.paused), [false, true]);
  assert.ok(await a.until((e) => e.event === 'io.changed'), 'Ereignis io.changed');
  st = (await a.call('io.output.state.set', { universe: 1, index: 0, blackout: true })).result;
  assert.deepStrictEqual(st.universes[0].outputs.map((o) => o.blackout), [true, false]);
  const held = (await a.call('io.status')).result[0].held;
  assert.deepStrictEqual(held.map((h) => [h.index, h.paused, h.blackout]), [[0, false, true], [1, true, false]]);
  assert.strictEqual((await a.call('io.output.state.set', { universe: 1, index: 5, paused: true })).error.code, 'notfound');
  assert.strictEqual((await a.call('io.output.state.set', { universe: 1, index: 0 })).error.code, 'invalid');
  assert.strictEqual((await a.call('io.output.state.set', { universe: 1, index: 0, paused: 'ja' })).error.code, 'invalid');
  // allgemeiner Blackout aus hebt (wie in QLC+) auch die Blackouts je Ausgang auf
  await a.call('engine.blackout.set', { on: true }); await a.call('engine.blackout.set', { on: false });
  assert.deepStrictEqual((await outs()).map((o) => o.blackout), [false, false]);
  const xml = (await a.call('project.export')).result.xml;
  const uni = xml.match(/<Universe [^>]*ID="0"[\s\S]*?<\/Universe>/)[0];
  assert.strictEqual((uni.match(/<Output Plugin="Loopback"/g) || []).length, 2, uni);
  assert.ok(!/paused|Paused|Blackout=/.test(uni), 'Pause/Blackout nicht im Projekt');
  // Rechte: Techniker darf nicht
  await a.call('auth.pin.set', { role: 'technician', pin: '8887' });
  const t = client(); await t.open; await t.call('auth.login', { pin: '8887' });
  for (const [m, p] of [['io.output.add', { universe: 1, plugin: 'Loopback', line: 2 }], ['io.output.remove', { universe: 1, index: 0 }], ['io.output.state.set', { universe: 1, index: 0, paused: false }]])
    assert.strictEqual((await t.call(m, p)).error.code, 'forbidden', m);
  t.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  // entfernen: der zweite rückt nach vorn; Index außerhalb → notfound
  const rm = (await a.call('io.output.remove', { universe: 1, index: 0 })).result;
  assert.deepStrictEqual(rm.universes[0].outputs.map((o) => [o.index, o.line, o.paused]), [[0, 1, true]]);
  assert.strictEqual((await a.call('io.output.remove', { universe: 1, index: 3 })).error.code, 'notfound');
  await a.call('io.output.remove', { universe: 1, index: 0 });
  assert.deepStrictEqual(await outs(), []);
  // Warnung „Ausgang fehlt“: Universe mit Lampe ohne jeden Ausgang
  await sleep(1200);
  assert.ok((await a.call('health.get')).result.warnings.some((w) => w.kind === 'nooutput' && w.universe === 1), 'Warnung ohne Ausgang');
});

await step('Eingang, Rückmeldung (Feedback) und Durchleitung (K3): automatisch passend, von Hand, nur gleiches Plugin, ohne Eingang keine Rückmeldung', async () => {
  const io = (await a.call('io.get')).result;
  if (!io.plugins.some((p) => p.name === 'Loopback' && p.inputs.length >= 3)) {
    if (process.env.LDC_EXPECT_PLUGINS === '1') assert.fail('Plugin Loopback fehlt');
    console.log('    (kein Loopback-Plugin – übersprungen)'); return;
  }
  assert.strictEqual((await a.call('io.feedback.set', { universe: 1, plugin: 'Loopback', line: 0 })).error.code, 'invalid', 'ohne Eingang');
  let u = (await a.call('io.input.set', { universe: 1, plugin: 'Loopback', line: 1, feedback: 'auto' })).result.universes[0];
  assert.deepStrictEqual([u.feedback?.plugin, u.feedback?.line], ['Loopback', 1], 'automatisch: gleiche Leitung wie der Eingang');
  assert.ok(u.feedbackCandidates.length >= 3 && u.feedbackCandidates.find((c) => c.line === 1).matches);
  u = (await a.call('io.feedback.set', { universe: 1, plugin: 'Loopback', line: 2 })).result.universes[0];
  assert.strictEqual(u.feedback.line, 2);
  assert.strictEqual((await a.call('io.feedback.set', { universe: 1, plugin: 'Loopback', line: 99 })).error.code, 'invalid');
  const other = io.plugins.find((p) => p.name !== 'Loopback' && p.outputs.length);
  if (other) assert.strictEqual((await a.call('io.feedback.set', { universe: 1, plugin: other.name, line: 0 })).error.code, 'invalid', 'anderes Plugin');
  assert.match((await a.call('project.export')).result.xml, /<Feedback Plugin="Loopback"[^>]*Line="2"/);
  u = (await a.call('io.feedback.set', { universe: 1, plugin: null })).result.universes[0];
  assert.strictEqual(u.feedback, null);
  u = (await a.call('io.feedback.set', { universe: 1, auto: true })).result.universes[0];
  assert.strictEqual(u.feedback.line, 1);
  // Durchleitung bleibt eigenständig
  assert.strictEqual((await a.call('io.universe.passthrough.set', { universe: 1, on: true })).result.universes[0].passthrough, true);
  await a.call('io.universe.passthrough.set', { universe: 1, on: false });
  // Eingang weg → Rückmeldung weg
  u = (await a.call('io.input.set', { universe: 1, plugin: null })).result.universes[0];
  assert.deepStrictEqual([u.input, u.feedback, u.feedbackCandidates.length], [null, null, 0]);
  assert.ok(!/<Feedback /.test((await a.call('project.export')).result.xml.match(/<Universe [^>]*ID="0"[\s\S]*?<\/Universe>|<Universe [^>]*ID="0"[^>]*\/>/)[0]));
});

await step('Projekt aus dem originalen QLC+ mit 3 Ausgängen, Eingang, Feedback und Durchleitung bleibt beim Speichern unverändert', async () => {
  const { readFileSync } = await import('node:fs');
  const orig = readFileSync(new URL('./fixtures/original-3-ausgaenge.qxw', import.meta.url), 'utf8');
  const io0 = (await a.call('io.get')).result;
  const need = ['ArtNet', 'E1.31', 'Loopback'];
  if (!need.every((n) => io0.plugins.some((p) => p.name === n && p.outputs.length))) {
    if (process.env.LDC_EXPECT_PLUGINS === '1') assert.fail('Plugins fehlen: ' + need.join(', '));
    console.log('    (Art-Net/E1.31/Loopback fehlen – übersprungen)'); return;
  }
  await a.call('project.import', { xml: orig }); await sleep(2500);
  const u = (await a.call('io.get')).result.universes[0];
  // QLC+ sucht die Leitung über den Namen (127.0.0.1 kann je nach System eine andere Nummer haben, z. B. unter Windows)
  assert.deepStrictEqual(u.outputs.map((o) => [o.index, o.plugin, o.name]), [[0, 'ArtNet', '127.0.0.1'], [1, 'E1.31', '127.0.0.1'], [2, 'Loopback', 'Loopback 3']]);
  assert.deepStrictEqual([u.input?.plugin, u.input?.line, u.passthrough, u.feedback?.plugin, u.feedback?.line], ['Loopback', 1, true, 'Loopback', 1]);
  // beim Speichern ergänzt QLC+ 5 selbst „UniverseChannels“ (Kanäle in Benutzung), lässt Profile="None" weg und schreibt leere
  // <PluginParameters/> – gleichwertig, sonst gleich
  const norm = (x) => x.match(/<Universe [\s\S]*?<\/Universe>/)[0].replace(/ UniverseChannels="\d+"/g, '').replace(/ Profile="None"/g, '')
    .replace(/(Name="127\.0\.0\.1" UID="[^"]*") Line="\d+"/g, '$1')
    .replace(/>\s*<PluginParameters\s*\/>\s*<\/(Input|Output|Feedback)>/g, '/>')
    .replace(/<PluginParameters([^/]*)\/>/g, (m, at) => '<PluginParameters' + at.trim().split(/\s+(?=\w+=)/).sort().map((p) => ' ' + p).join('') + '/>').replace(/\s+/g, ' ');
  const xml = (await a.call('project.export')).result.xml;
  assert.strictEqual(norm(xml), norm(orig));
  await a.call('project.save', { name: 'Original Drei Ausgaenge' });
  const again = (await a.call('project.export')).result.xml;
  assert.strictEqual(norm(again), norm(orig), 'nach dem Speichern');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Begleitdatei <Projekt>.lightdeck.json (K1): beim Speichern geschrieben, ohne Geheimnisse; nach Speichern im originalen QLC+ wiederherstellen; fremde/feindliche Dateien', async () => {
  const fs = await import('node:fs');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const dir = (await a.call('project.files.list')).result.dir;
  const qxwPath = `${dir}/Begleit Test.qxw`, cPath = `${dir}/Begleit Test.lightdeck.json`;
  await a.call('project.extra.set', { key: 'songs', value: [{ id: 's1', title: 'Großer Gott', parts: [] }] });
  await a.call('project.extra.set', { key: 'fnNotes', value: { 0: 'Altar', password: 'geheim-123', nested: { apiKey: 'geheim-456', token: 'geheim-789' } } });
  const sh = (await a.call('show.create', { name: 'Show Begleit' })).result;
  await a.call('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: 0, start: 0, duration: 2000, fadeIn: 700, fadeOut: 300 }, { function: 1, start: 3000, duration: 1000 }] }] });
  await a.call('project.save', { name: 'Begleit Test' });
  assert.ok(fs.existsSync(cPath), 'Begleitdatei neben dem Projekt');
  const text = fs.readFileSync(cPath, 'utf8');
  assert.ok(!/geheim-/.test(text), 'keine Geheimnisse in der Begleitdatei');
  const c = JSON.parse(text);
  assert.deepStrictEqual([c.format, c.version, typeof c.projectId, c.projectId.length > 10], ['lightdeck-companion', 1, 'string', true]);
  assert.deepStrictEqual(c.data.songs, [{ id: 's1', title: 'Großer Gott', parts: [] }]);
  assert.strictEqual(c.data.fnNotes['0'], 'Altar');
  // project.extra.get gibt Felder mit Geheimnis-Namen nie heraus (auch nicht ohne Schlüssel, für Gäste)
  const g0 = client(); await g0.open;
  const allExtra = (await g0.call('project.extra.get')).result;
  assert.ok(!/geheim-/.test(JSON.stringify(allExtra)) && allExtra.fnNotes['0'] === 'Altar' && !('projectMeta' in allExtra), JSON.stringify(allExtra));
  assert.ok(!/geheim-/.test(JSON.stringify((await g0.call('project.extra.get', { key: 'fnNotes' })).result)));
  assert.strictEqual((await g0.call('project.extra.get', { key: 'apiKey' })).error.code, 'invalid');
  g0.ws.close();
  assert.ok(!('projectMeta' in c.data));
  assert.deepStrictEqual(c.showFades, [{ show: sh.id, function: 0, start: 0, fadeIn: 700, fadeOut: 300 }]);
  assert.match(fs.readFileSync(qxwPath, 'utf8'), new RegExp(c.projectId), 'Kennung auch im Projekt');
  assert.strictEqual((await a.call('project.info')).result.companion, null, 'frisch gespeichert: nichts anzubieten');
  // Export liefert sie mit
  assert.strictEqual((await a.call('project.export', { companion: true })).result.companion.projectId, c.projectId);

  // so speichert das originale QLC+: ohne <LightDeck>, ohne FadeIn/FadeOut am Show-Eintrag
  const original = fs.readFileSync(qxwPath, 'utf8').replace(/\s*<LightDeck Version="1">[\s\S]*?<\/LightDeck>/, '')
    .replace(/(<ShowFunction[^>]*?) FadeIn="\d+"/g, '$1').replace(/(<ShowFunction[^>]*?) FadeOut="\d+"/g, '$1');
  const reopen = async () => { await a.call('project.open', { name: 'Begleit Test' }); await sleep(2500); return (await a.call('project.info')).result.companion; };
  fs.writeFileSync(qxwPath, original);
  let offer = await reopen();
  assert.ok(offer?.available, 'Angebot nach Speichern im Original: ' + JSON.stringify(offer));
  assert.deepStrictEqual(Object.keys(offer).sort(), ['available', 'reason', 'saved'], 'project.state nur Kurzform');
  offer = (await a.call('project.companion.get')).result;
  assert.strictEqual(offer.reason, 'missing');
  assert.deepStrictEqual(offer.summary.map((x) => x.key).sort(), ['fnNotes', 'songs']);
  assert.strictEqual(offer.showFades, 1);
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'songs' })).result.value, undefined, 'nichts ungefragt übernommen');
  assert.strictEqual((await a.call('project.companion.restore', { saved: '2000-01-01T00:00:00Z' })).error.code, 'conflict');
  const r = (await a.call('project.companion.restore', { saved: offer.saved })).result;
  assert.deepStrictEqual([r.restored.sort(), r.showFades], [['fnNotes', 'songs'], 1]);
  assert.strictEqual((await a.call('project.extra.get', { key: 'songs' })).result.value[0].title, 'Großer Gott');
  const it0 = (await a.call('show.get', { id: sh.id })).result.tracks[0].items[0];
  assert.deepStrictEqual([it0.fadeIn, it0.fadeOut], [700, 300]);
  assert.strictEqual((await a.call('project.info')).result.companion, null, 'nach dem Wiederherstellen kein Angebot mehr');
  // „Nicht jetzt“: Angebot verwerfen
  fs.writeFileSync(qxwPath, original);
  offer = await reopen();
  assert.ok(offer?.available);
  assert.strictEqual((await a.call('project.companion.dismiss')).result.available, false);
  assert.strictEqual((await a.call('project.info')).result.companion, null);
  assert.strictEqual((await a.call('project.companion.restore', { saved: offer.saved })).error.code, 'notfound', 'nach „Nicht jetzt“ kein Wiederherstellen');

  // feindliche / fremde Begleitdateien: nie übernommen, nie Absturz
  const good = JSON.parse(text);
  const cases = [
    ['kaputtes JSON', '{"format": "lightdeck-companion", '],
    ['falsches Format', JSON.stringify({ ...good, format: 'anderes' })],
    ['zu groß', JSON.stringify({ ...good, pad: 'x'.repeat(4 * 1024 * 1024 + 10) })],
    ['anderes Projekt (Lampen/Funktionen passen nicht)', JSON.stringify({ ...good, functions: [[0, 'Show'], [77, 'Scene'], [78, 'Scene']], fixtures: [[0, 3, 400, 'X', 'Y']] })],
    ['kein Zeitpunkt', JSON.stringify({ ...good, saved: 'gestern' })],
  ];
  for (const [label, body] of cases) {
    fs.writeFileSync(qxwPath, original); fs.writeFileSync(cPath, body);
    offer = await reopen();
    assert.ok(!offer, `${label}: kein Angebot (${JSON.stringify(offer)})`);
    const g = (await a.call('project.companion.get')).result;
    assert.strictEqual(g.available, false, label);
    assert.strictEqual((await a.call('project.companion.restore', { saved: good.saved })).error.code, 'notfound', label);
  }
  // passt zum Projekt, aber mit bösen Inhalten: nur sichere Schlüssel/Werte werden übernommen
  const evil = { ...good, saved: new Date(Date.now() + 60000).toISOString(),
    data: { songs: [{ title: 'ok' }], '__proto__x': 1, 'a/b': 1, apiKey: 'x', password: 'x', groß: 1, layouts: { items: [{ token: 'weg', name: 'bleibt' }] }, riesig: 'y'.repeat(2 * 1024 * 1024 + 100) },
    showFades: [{ show: 9999, function: 0, start: 0, fadeIn: 1 }, { show: sh.id, function: 0, start: 0, fadeIn: 99999999 }, { show: 'x' }, 5],
    smarthomeOutputs: [999, -1, 'x', 0] };
  fs.writeFileSync(qxwPath, original); fs.writeFileSync(cPath, JSON.stringify(evil));
  offer = await reopen();
  assert.ok(offer?.available, 'passende Datei wird angeboten');
  offer = (await a.call('project.companion.get')).result;
  assert.ok(!offer.summary.some((x) => ['__proto__x', 'a/b', 'apiKey', 'password', 'groß'].includes(x.key)), JSON.stringify(offer.summary));
  const r2 = (await a.call('project.companion.restore', { saved: offer.saved })).result;
  assert.deepStrictEqual(r2.restored.sort(), ['layouts', 'songs'], 'nur sichere Schlüssel, zu große Werte nicht');
  assert.deepStrictEqual([r2.showFades, r2.smarthomeOutputs], [0, 0]);
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'layouts' })).result.value, { items: [{ name: 'bleibt' }] }, 'Geheimnis-Felder entfernt');
  assert.strictEqual((await a.call('project.extra.get', { key: 'riesig' })).result.value, undefined, 'riesig');
  for (const k of ['apiKey', 'password']) assert.strictEqual((await a.call('project.extra.get', { key: k })).error.code, 'invalid', k);
  assert.deepStrictEqual(Object.keys((await a.call('project.extra.get')).result).sort(), ['layouts', 'songs'], 'nichts Fremdes übernommen');
  assert.ok((await a.call('system.info')).result, 'Server läuft');
  // 10 000 unbekannte Schlüssel: nur bekannte Bereiche, Zusammenfassung kurz, project.state klein
  const many = { ...good, saved: new Date(Date.now() + 60000).toISOString(), data: { songs: [{ title: 'viel' }] } };
  for (let i = 0; i < 10000; i++) many.data['k' + i] = i;
  fs.writeFileSync(qxwPath, original); fs.writeFileSync(cPath, JSON.stringify(many));
  offer = await reopen();
  assert.ok(offer?.available && JSON.stringify(offer).length < 200, 'Kurzform: ' + JSON.stringify(offer));
  const full = (await a.call('project.companion.get')).result;
  assert.deepStrictEqual(full.summary.map((x) => x.key), ['songs'], 'nur bekannte Schlüssel');
  // Techniker: Smart-Home-Ausgang wird nicht angehängt (Ausgänge nur Admin), Daten schon
  const tech = { ...many, data: { songs: [{ title: 'tech' }] }, smarthomeOutputs: [2] };
  fs.writeFileSync(qxwPath, original); fs.writeFileSync(cPath, JSON.stringify(tech));
  offer = await reopen();
  while ((await a.call('io.get')).result.universes.length < 2) await a.call('io.universe.add', {});
  await a.call('auth.pin.set', { role: 'technician', pin: '6543' });
  const tc = client(); await tc.open; await tc.call('auth.login', { pin: '6543' });
  const tr = (await tc.call('project.companion.restore', { saved: offer.saved })).result;
  assert.deepStrictEqual([tr.restored, tr.smarthomeOutputs, typeof tr.smarthomeOutputsSkipped], [['songs'], 0, 'string'], JSON.stringify(tr));
  assert.ok(!(await a.call('io.get')).result.universes[1].outputs.some((o) => o.plugin === 'Smart Home'), 'kein Ausgang angehängt');
  tc.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  // Symlink: wird weder gelesen noch beim Speichern überschrieben
  const target = `${dir}/fremd-ziel.json`;
  fs.writeFileSync(target, JSON.stringify({ ...good, saved: new Date(Date.now() + 60000).toISOString() }));
  fs.writeFileSync(qxwPath, original); fs.rmSync(cPath, { force: true });
  let linked = true;
  try { fs.symlinkSync(target, cPath); } catch { linked = false; console.log('    (Symlink nicht möglich – übersprungen)'); }
  if (linked) {
    offer = await reopen();
    assert.ok(!offer, 'Symlink nicht angeboten');
    assert.match((await a.call('project.companion.get')).result.problem || '', /Symlink/);
    const before = fs.readFileSync(target, 'utf8');
    await a.call('project.save', { name: 'Begleit Test' });
    assert.ok(fs.lstatSync(cPath).isSymbolicLink() && fs.readFileSync(target, 'utf8') === before, 'nicht über den Verweis geschrieben');
    fs.rmSync(cPath, { force: true });
  }
  fs.rmSync(target, { force: true });
  // Projekt mit eigener Kennung: Begleitdatei eines anderen Projekts wird nicht angeboten
  await a.call('project.save', { name: 'Begleit Test' });
  const mine = JSON.parse(fs.readFileSync(cPath, 'utf8'));
  fs.writeFileSync(cPath, JSON.stringify({ ...mine, projectId: 'anderes-projekt', saved: new Date(Date.now() + 60000).toISOString() }));
  offer = await reopen();
  assert.ok(!offer, 'fremde Kennung');
  assert.match((await a.call('project.companion.get')).result.problem || '', /anderen Projekt/);
  // Rechte
  await a.call('auth.pin.set', { role: 'operator', pin: '4321' });
  const o = client(); await o.open; await o.call('auth.login', { pin: '4321' });
  assert.strictEqual((await o.call('project.companion.restore', { saved: 'x' })).error.code, 'forbidden');
  o.ws.close(); await a.call('auth.pin.set', { role: 'operator', pin: null });
  fs.rmSync(qxwPath, { force: true }); fs.rmSync(cPath, { force: true }); fs.rmSync(`${dir}/.versions/Begleit Test`, { recursive: true, force: true });
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Übersteuern (Schnellzugriff Farbe): hat Vorrang vor der laufenden Szene, freigeben stellt sie wieder her', async () => {
  const uv = async () => (await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3);
  await a.call('function.start', { id: 0 }); await sleep(300);           // Rot: 255,0,0
  assert.deepStrictEqual(await uv(), [255, 0, 0]);
  a.events.length = 0;
  const r = (await a.call('engine.override.set', { key: 'gruppe-altar', values: [{ fixture: 0, channel: 0, value: 0 }, { fixture: 0, channel: 2, value: 180 }] })).result;
  assert.deepStrictEqual(r, { key: 'gruppe-altar', active: true });
  assert.ok(await a.until((e) => e.event === 'engine.override' && e.data.key === 'gruppe-altar' && e.data.active));
  await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 0, 180], 'Übersteuern schlägt die Szene (auch nach unten)');
  assert.deepStrictEqual((await a.call('engine.get')).result.overrides, ['gruppe-altar']);
  await a.call('engine.override.clear', { key: 'gruppe-altar' }); await sleep(300);
  assert.deepStrictEqual(await uv(), [255, 0, 0], 'nach Freigeben wieder die Szene');
  await a.call('function.stopAll');
  assert.strictEqual((await a.call('engine.override.set', { key: 'x', values: [{ fixture: 0, channel: 9, value: 1 }] })).error.code, 'invalid');
  assert.strictEqual((await a.call('engine.override.set', { key: 'x', values: [] })).error.code, 'invalid');
});

await step('Übersteuern: letztes Universe entfernen und neu anlegen – neue Übersteuerungen kommen dort wieder an', async () => {
  const n = (await a.call('io.get')).result.universes.length;
  const u = (await a.call('io.universe.add', {})).result.universe;
  const uv = async () => (await a.call('universe.values', { universe: u })).result.values.slice(0, 2);
  await a.call('engine.override.set', { key: 'uni-neu', values: [{ universe: u, address: 1, value: 111 }, { universe: u, address: 2, value: 22 }] }); await sleep(300);
  assert.deepStrictEqual(await uv(), [111, 22], 'erstes Universe-Objekt');
  // Übersteuerung bleibt bestehen, während das Universe verschwindet (wie bei wiederholten Testläufen)
  assert.strictEqual((await a.call('io.universe.remove', { universe: u })).result.universes.length, n);
  assert.strictEqual((await a.call('io.universe.add', {})).result.universe, u);
  await sleep(300);
  assert.deepStrictEqual(await uv(), [111, 22], 'bestehende Übersteuerung auf dem neuen Universe');
  await a.call('engine.override.set', { key: 'uni-neu', values: [{ universe: u, address: 1, value: 33 }] }); await sleep(300);
  assert.deepStrictEqual(await uv(), [33, 0], 'neue Übersteuerung kommt an');
  await a.call('engine.override.clear', { key: 'uni-neu' }); await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 0], 'freigegeben');
  // ohne Übersteuerung: neu angelegtes Universe zeigt keine alten Werte
  await a.call('engine.override.set', { key: 'uni-neu', values: [{ universe: u, address: 1, value: 77 }] }); await sleep(300);
  await a.call('io.universe.remove', { universe: u });
  await a.call('engine.override.clear', { key: 'uni-neu' });
  await a.call('io.universe.add', {}); await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 0], 'keine Werte des alten Universe');
  assert.strictEqual((await a.call('io.universe.remove', { universe: u })).result.universes.length, n);
});

await step('Übersteuern: zuletzt berührt gilt (LTP), Freigeben lässt die Kanäle der anderen, Kanäle/Reihenfolge in engine.get und Ereignis', async () => {
  const uv = async () => (await a.call('universe.values', { universe: 1 })).result.values.slice(0, 3);
  a.events.length = 0;
  await a.call('engine.override.set', { key: 'cf:1:0-255', values: [{ fixture: 0, channel: 1, value: 100 }] });
  await a.call('engine.override.set', { key: 'cf:1:0-200', values: [{ fixture: 0, channel: 1, value: 200 }, { fixture: 0, channel: 2, value: 60 }] });
  await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 200, 60], 'zuletzt gesetzt gilt');
  await a.call('engine.override.set', { key: 'cf:1:0-255', values: [{ fixture: 0, channel: 1, value: 50 }] }); await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 50, 60], 'erneut berührt übernimmt – auch nach unten (nicht HTP)');
  const ev = await a.until((e) => e.event === 'engine.override' && e.data.key === 'cf:1:0-255' && e.data.values?.[0]?.[2] === 50);
  assert.ok(ev && ev.data.seq > 0 && ev.data.active, 'Ereignis mit Kanälen und Reihenfolge');
  assert.deepStrictEqual(ev.data.values, [[0, 1, 50]]);
  const info = (await a.call('engine.get')).result.overrideInfo;
  assert.ok(info['cf:1:0-255'].seq > info['cf:1:0-200'].seq, 'Reihenfolge in engine.get');
  assert.deepStrictEqual(info['cf:1:0-200'].values, [[0, 1, 200], [0, 2, 60]]);
  await a.call('engine.override.clear', { key: 'cf:1:0-255' }); await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 200, 60], 'Freigeben gibt nur die eigenen Kanäle frei – der andere hält seine');
  await a.call('engine.override.clear', { key: 'cf:1:0-200' }); await sleep(300);
  assert.deepStrictEqual(await uv(), [0, 0, 0]);
  assert.deepStrictEqual((await a.call('engine.get')).result.overrideInfo, {});
});

await step('RGB-Matrix: Muster auflisten, anlegen, Farben/Einstellungen ändern, läuft, Rückgängig', async () => {
  const algos = (await a.call('matrix.algorithms')).result;
  assert.ok(algos.some((x) => x.name === 'One By One' && x.type === 'script'), 'Skript-Muster: ' + algos.map((x) => x.name).slice(0, 8));
  assert.ok(algos.some((x) => x.type === 'plain'), 'Einfarbig');
  const fx = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Bar', universe: 1, address: 40, channels: 3, quantity: 2 })).result.fixtures.map((f) => f.id);
  const g = (await a.call('group.create', { name: 'Bar', fixtures: fx })).result;
  const m = (await a.call('matrix.create', { name: 'Lauf', group: g.id, algorithm: 'One By One', colors: ['#ff0000', null], controlMode: 4 })).result;
  assert.deepStrictEqual([m.group, m.algorithm, m.colors[0], m.controlMode], [g.id, 'One By One', '#ff0000', 4]);
  assert.strictEqual(m.dimmerControl, true, 'neue Muster steuern den Dimmer mit');
  // Vorschau für die Liste (matrix.preview): Bilder des Musters auf einer Kopie – Lauflicht = je Bild genau eine rote Zelle
  const pv = (await a.call('matrix.preview', { id: m.id, frames: 4 })).result;
  assert.deepStrictEqual([pv.groupName, pv.lamps, pv.algorithm], ['Bar', 2, 'One By One']);
  assert.ok(pv.steps >= 2 && pv.frames.length === Math.min(4, pv.steps), JSON.stringify(pv).slice(0, 300));
  assert.strictEqual(pv.mask.length, pv.width * pv.height);
  for (const f of pv.frames) {
    const cells = f.match(/.{6}/g);
    assert.strictEqual(cells.length, pv.width * pv.height);
    assert.deepStrictEqual(cells.filter((c) => c !== '000000'), ['ff0000'], f);
  }
  assert.notStrictEqual(pv.frames[0], pv.frames[1], 'Bilder unterscheiden sich');
  assert.strictEqual((await a.call('matrix.preview', { id: 0 })).error.code, 'notfound');
  assert.ok(Array.isArray(m.properties));
  const withProps = algos.find((x) => x.name === 'Stripes') ? 'Stripes' : null;
  if (withProps) {
    const m2 = (await a.call('matrix.update', { id: m.id, algorithm: withProps })).result;
    const p = m2.properties.find((x) => x.type === 'list');
    if (p) {
      const v = p.values[p.values.length - 1];
      const m3 = (await a.call('matrix.update', { id: m.id, properties: { [p.name]: v } })).result;
      assert.strictEqual(m3.properties.find((x) => x.name === p.name).value, v);
      assert.strictEqual((await a.call('matrix.update', { id: m.id, properties: { [p.name]: 'gibtsnicht' } })).error.code, 'invalid');
    }
    await a.call('project.undo'); await sleep(300);
  }
  // läuft und schreibt Werte in die Kanäle der Gruppe
  await a.call('function.start', { id: m.id }); await sleep(1200);
  const vals = (await a.call('universe.values', { universe: 1 })).result.values.slice(39, 45);
  assert.ok(vals.some((v) => v > 0), 'Matrix schreibt Werte: ' + vals);
  await a.call('function.stopAll');
  // nach Takt (wie in QLC+): Schrittzeit in Schlägen, folgt dem Tempo (function.tempo.set setzt auch den Takt von QLC+)
  assert.strictEqual(m.tempoType, 'time');
  await a.call('function.speed.set', { id: m.id, duration: 500 });
  const mb = (await a.call('matrix.update', { id: m.id, tempoType: 'beats' })).result;
  assert.strictEqual(mb.tempoType, 'beats');
  assert.strictEqual(mb.duration, Math.round(500 / (60000 / (mb.bpm || 120)) * 1000), `500 ms bei ${mb.bpm} BPM in Schlägen: ${mb.duration}`);
  await a.call('function.speed.set', { id: m.id, duration: 1000 });   // 1 Schlag
  const t = (await a.call('function.tempo.set', { ids: [m.id], ms: 250 })).result;   // 240 BPM
  assert.ok(t.changed.includes(m.id), 'folgt dem Tempo');
  const mt = (await a.call('matrix.get', { id: m.id })).result;
  assert.deepStrictEqual([mt.bpm, mt.duration, mt.tempoType], [240, 1000, 'beats'], 'Takt von QLC+ = Tempo, Schläge bleiben');
  assert.strictEqual((await a.call('matrix.update', { id: m.id, tempoType: 'egal' })).error.code, 'invalid');
  const mz = (await a.call('matrix.update', { id: m.id, tempoType: 'time' })).result;
  assert.deepStrictEqual([mz.tempoType, mz.duration], ['time', 250], 'zurück auf Zeit: 1 Schlag bei 240 BPM = 250 ms');
  assert.strictEqual((await a.call('matrix.update', { id: m.id, group: 999 })).error.code, 'invalid');
  assert.strictEqual((await a.call('matrix.update', { id: m.id, algorithm: 'Gibts nicht' })).error.code, 'invalid');
  assert.strictEqual((await a.call('matrix.get', { id: 0 })).error.code, 'notfound');
  // eigene Muster von LightDeck: Regenbogen (Art, Richtung), Komet, Funkeln, Farbwelle – laufen in QLC+
  for (const n of ['Regenbogen', 'Komet', 'Funkeln', 'Farbwelle']) assert.ok(algos.some((x) => x.name === n && x.type === 'script'), 'Muster ' + n);
  // Mischmodus (Blend): Standard normal, setzen, im Projekt gespeichert, Prüfung
  assert.strictEqual(m.blend, 'normal');
  assert.strictEqual((await a.call('matrix.update', { id: m.id, blend: 'add' })).result.blend, 'add');
  assert.match((await a.call('project.export')).result.xml, /BlendMode[^>]*>?[^<]*Additive|BlendMode="Additive"/);
  assert.strictEqual((await a.call('matrix.update', { id: m.id, blend: 'quatsch' })).error.code, 'invalid');
  await a.call('matrix.update', { id: m.id, blend: 'normal' });
  const rb = (await a.call('matrix.update', { id: m.id, algorithm: 'Regenbogen', controlMode: 4 })).result;
  const prop = (mm, nm) => mm.properties.find((p) => p.name === nm);
  assert.deepStrictEqual(prop(rb, 'dir').values.slice(0, 2), ['links → rechts', 'rechts → links']);
  assert.deepStrictEqual(prop(rb, 'art').values, ['wandernd', 'alle gleichzeitig', 'stehend']);
  const rb2 = (await a.call('matrix.update', { id: m.id, properties: { art: 'stehend', dir: 'rechts → links' } })).result;
  assert.deepStrictEqual([prop(rb2, 'art').value, prop(rb2, 'dir').value], ['stehend', 'rechts → links']);
  await a.call('function.start', { id: m.id }); await sleep(600);
  const uvs = (await a.call('universe.values', { universe: 1 })).result.values.slice(39, 45);
  assert.ok(uvs.some((v) => v > 0), 'Regenbogen gibt Licht aus: ' + uvs);
  await a.call('function.stopAll');
  for (const n of ['Komet', 'Funkeln', 'Farbwelle']) assert.ok((await a.call('matrix.update', { id: m.id, algorithm: n })).result.properties.some((p) => p.name === 'dir' || p.name === 'farbe'), n);
  // Funkeln: Stärke (wie viel Farbe ein Funke hat – auch fürs Abziehen), einstellbar und gespeichert
  const fk = (await a.call('matrix.update', { id: m.id, algorithm: 'Funkeln', properties: { staerke: '40' } })).result;
  assert.strictEqual(String(fk.properties.find((p) => p.name === 'staerke')?.value), '40', 'Funkeln: Stärke 40 %');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Gemalte RGB-Muster: speichern, abspielen (Bilder + Musterfarbe), ändern, löschen', async () => {
  const fx = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Mal', universe: 1, address: 60, channels: 1, quantity: 4 })).result.fixtures.map((f) => f.id);
  const g = (await a.call('group.create', { name: 'Mal', fixtures: fx })).result;
  // 4×1: Bild 1 = links an (Musterfarbe), Bild 2 = rechts an (weiß)
  const store = (p) => a.call('matrix.custom.store', p);
  const r = (await store({ name: 'Test "Mal"; =1', cols: 4, rows: 1, fade: 0, frames: [[-1, 0, 0, 0], [0, 0, 0, 0xffffff]] })).result;
  assert.deepStrictEqual(r, { stored: true, name: 'Test Mal 1' }, 'Name ohne Sonderzeichen');
  const list = (await a.call('matrix.custom.list')).result;
  assert.ok(list.some((x) => x.name === 'Test Mal 1' && x.cols === 4 && x.frames.length === 2), JSON.stringify(list));
  const algos = (await a.call('matrix.algorithms')).result;
  assert.ok(algos.some((x) => x.name === 'Test Mal 1' && x.type === 'script'), 'erscheint als Muster');
  const m = (await a.call('matrix.create', { name: 'Gemalt', group: g.id, algorithm: 'Test Mal 1', colors: ['#ffffff', null], controlMode: 4 })).result;
  await a.call('function.speed.set', { id: m.id, duration: 60000 });
  await a.call('function.start', { id: m.id }); await sleep(800);
  const v1 = (await a.call('universe.values', { universe: 1 })).result.values.slice(59, 63);
  assert.ok(v1[0] > 0 && v1[1] === 0 && v1[3] === 0, 'Bild 1: links an ' + v1);
  await a.call('function.stopAll');
  // ändern: Bild 1 jetzt rechts → laufende Matrizen lesen neu
  assert.ok((await store({ name: 'Test Mal 1', cols: 4, rows: 1, frames: [[0, 0, 0, -1]] })).result.stored);
  await a.call('function.start', { id: m.id }); await sleep(800);
  const v2 = (await a.call('universe.values', { universe: 1 })).result.values.slice(59, 63);
  assert.ok(v2[0] === 0 && v2[3] > 0, 'geändert: rechts an ' + v2);
  await a.call('function.stopAll');
  // falsche Daten
  for (const bad of [{ name: '', cols: 1, rows: 1, frames: [[0]] }, { name: 'x', cols: 0, rows: 1, frames: [[]] }, { name: 'x', cols: 2, rows: 1, frames: [[0]] }, { name: 'x', cols: 1, rows: 1, frames: [] }])
    assert.strictEqual((await store(bad)).error.code, 'invalid', JSON.stringify(bad));
  assert.strictEqual((await store({ name: 'Regenbogen', cols: 1, rows: 1, frames: [[0]] })).error.code, 'invalid', 'fremdes Muster nicht überschreiben');
  // löschen: erst, wenn es keiner mehr benutzt
  assert.strictEqual((await a.call('matrix.custom.delete', { name: 'Test Mal 1' })).error.code, 'invalid');
  await a.call('function.delete', { id: m.id });
  assert.ok((await a.call('matrix.custom.delete', { name: 'Test Mal 1' })).result.deleted);
  assert.ok(!(await a.call('matrix.algorithms')).result.some((x) => x.name === 'Test Mal 1'));
  assert.deepStrictEqual((await a.call('matrix.custom.list')).result, []);
  assert.strictEqual((await a.call('matrix.custom.delete', { name: 'Test Mal 1' })).error.code, 'notfound');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Effekte (EFX): anlegen mit Moving Heads, Form/Größe ändern, Pan/Tilt bewegt sich, Rückgängig', async () => {
  const lib = (await a.call('library.search', { q: 'pin scan' })).result.items.find((i) => i.model === 'Pin Scan');
  const mh = (await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: 'Standard', name: 'Mover', universe: 1, address: 100, quantity: 2 })).result.fixtures.map((f) => f.id);
  const e = (await a.call('efx.create', { name: 'Kreis', fixtures: mh, algorithm: 'Circle', width: 100, height: 100 })).result;
  assert.deepStrictEqual([e.algorithm, e.width, e.fixtures.length], ['Circle', 100, 2]);
  assert.ok(e.algorithms.includes('Eight') && e.algorithms.includes('Lissajous'));
  const e2 = (await a.call('efx.update', { id: e.id, rev: e.rev, algorithm: 'Eight', propagation: 'serial', xFrequency: 3, fixtures: [mh[0]] })).result;
  assert.deepStrictEqual([e2.algorithm, e2.propagation, e2.xFrequency, e2.fixtures.length], ['Eight', 'serial', 3, 1]);
  assert.strictEqual((await a.call('efx.update', { id: e.id, width: 500 })).error.code, 'invalid');
  assert.strictEqual((await a.call('efx.update', { id: e.id, algorithm: 'Spirale' })).error.code, 'invalid');
  // läuft: Pan/Tilt von Mover 1 (Kanäle 101/102) ändern sich
  await a.call('function.start', { id: e.id }); await sleep(300);
  const p1 = (await a.call('universe.values', { universe: 1 })).result.values.slice(100, 102);
  await sleep(700);
  const p2 = (await a.call('universe.values', { universe: 1 })).result.values.slice(100, 102);
  assert.notDeepStrictEqual(p1, p2, 'Pan/Tilt bewegt sich: ' + p1 + ' / ' + p2);
  await a.call('function.stopAll');
  await a.call('project.undo'); await sleep(300);
  const back = (await a.call('efx.get', { id: e.id })).result;
  assert.deepStrictEqual([back.algorithm, back.fixtures.length], ['Circle', 2], 'Rückgängig');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Kollektion: anlegen, Funktionen setzen, startet alle, Rückgängig', async () => {
  const c = (await a.call('collection.create', { name: 'Beide', functions: [0, 1] })).result;
  assert.deepStrictEqual(c.functions, [0, 1]);
  await a.call('function.start', { id: c.id }); await sleep(400);
  const run = (await a.call('function.list')).result.filter((f) => f.running).map((f) => f.id).sort();
  assert.deepStrictEqual(run, [0, 1, c.id].sort((x, y) => x - y));
  await a.call('function.stopAll');
  assert.deepStrictEqual((await a.call('collection.update', { id: c.id, functions: [1] })).result.functions, [1]);
  assert.strictEqual((await a.call('collection.update', { id: c.id, functions: [c.id] })).error.code, 'invalid');
  await a.call('project.undo'); await sleep(300);
  assert.deepStrictEqual((await a.call('collection.get', { id: c.id })).result.functions, [0, 1], 'Rückgängig');
  await a.call('project.import', { xml: qxw }); await sleep(2000);
});

await step('Paletten: Farbe und Helligkeit anlegen, für Lampen umrechnen, ändern, löschen, Rückgängig', async () => {
  const rgb = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE FixtureDefinition>\n<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">\n <Creator><Name>LightDeck Test</Name></Creator>\n <Manufacturer>LightDeck Test</Manufacturer>\n <Model>RGB-Test</Model>\n <Type>Color Changer</Type>\n'
    + ' <Channel Name="Rot" Preset="IntensityRed"/>\n <Channel Name="Grün" Preset="IntensityGreen"/>\n <Channel Name="Blau" Preset="IntensityBlue"/>\n <Mode Name="3 Kanal">\n  <Channel Number="0">Rot</Channel>\n  <Channel Number="1">Grün</Channel>\n  <Channel Number="2">Blau</Channel>\n </Mode>\n</FixtureDefinition>\n';
  assert.strictEqual((await a.call('library.definition.store', { filename: 'ldc-test-rgb.qxf', xml: rgb })).result.stored, true);
  const fx = (await a.call('fixture.add', { manufacturer: 'LightDeck Test', model: 'RGB-Test', mode: '3 Kanal', name: 'Pal', universe: 1, address: 300, quantity: 2 })).result.fixtures.map((f) => f.id);
  a.events.length = 0;
  const orange = (await a.call('palette.create', { type: 'Color', name: 'Orange', values: ['#ff8000'] })).result;
  assert.strictEqual(orange.type, 'Color'); assert.strictEqual(orange.color, '#ff8000');
  assert.ok(await a.until((e) => e.event === 'palette.list'), 'Ereignis palette.list');
  assert.strictEqual((await a.call('palette.create', { type: 'Color', name: 'X', values: ['rot'] })).error.code, 'invalid');
  assert.strictEqual((await a.call('palette.create', { type: 'Dimmer', name: 'X', values: [300] })).error.code, 'invalid');
  assert.strictEqual((await a.call('palette.create', { type: 'Quatsch', name: 'X', values: [1] })).error.code, 'invalid');
  const half = (await a.call('palette.create', { type: 'Dimmer', name: 'Halb', values: [128] })).result;
  const vals = (await a.call('palette.values', { id: orange.id, fixtures: fx })).result;
  const of = (f) => vals.filter((v) => v.fixture === f).sort((x, y) => x.channel - y.channel).map((v) => v.value);
  assert.deepStrictEqual(of(fx[0]), [255, 128, 0], JSON.stringify(vals)); assert.deepStrictEqual(of(fx[1]), [255, 128, 0]);
  assert.strictEqual((await a.call('palette.update', { id: orange.id, name: 'Rot', values: ['#ff0000'] })).result.color, '#ff0000');
  await a.call('project.undo'); await sleep(300);
  const back = (await a.call('palette.list')).result.find((p) => p.id === orange.id);
  assert.deepStrictEqual([back.name, back.color], ['Orange', '#ff8000'], 'Rückgängig der Änderung');
  assert.ok((await a.call('palette.list')).result.some((p) => p.id === half.id && p.values[0] === 128));
  assert.strictEqual((await a.call('palette.delete', { id: half.id })).result.deleted, half.id);
  assert.ok(!(await a.call('palette.list')).result.some((p) => p.id === half.id));
  await a.call('project.undo'); await sleep(300);
  assert.ok((await a.call('palette.list')).result.some((p) => p.id === half.id), 'Rückgängig des Löschens');
  assert.strictEqual((await a.call('palette.values', { id: 9999, fixtures: fx })).error.code, 'notfound');
  for (const id of fx) await a.call('fixture.remove', { id });
});

await step('Gerät umstellen: Modus (weniger Kanäle, Szenenwerte bereinigt) und Universe, mit Prüfung', async () => {
  const lib = (await a.call('library.search', { q: 'super strobe' })).result.items.find((i) => i.model === 'LED Super Strobe ABL');
  const f = (await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '22 Channel', name: 'Umsteller', universe: 1, address: 400, force: true })).result.fixtures[0];
  assert.strictEqual(f.channels, 22);
  const sc = (await a.call('scene.create', { name: 'Umstelltest' })).result;
  await a.call('scene.values.set', { id: sc.id, values: [{ fixture: f.id, channel: 2, value: 100 }, { fixture: f.id, channel: 20, value: 200 }] });
  assert.strictEqual((await a.call('fixture.update', { id: f.id, mode: 'Gibtsnicht' })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.update', { id: f.id, mode: '148 Channel' })).error.code, 'invalid', 'passt nicht mehr ins Universe');
  const m = (await a.call('fixture.update', { id: f.id, mode: '7 Channel' })).result;
  assert.deepStrictEqual([m.channels, m.mode], [7, '7 Channel']);
  const vals = (await a.call('scene.get', { id: sc.id })).result.values.filter((v) => v.fixture === f.id).map((v) => v.channel);
  assert.deepStrictEqual(vals, [2], 'Wert auf Kanal 21 entfernt');
  assert.strictEqual((await a.call('fixture.update', { id: f.id, universe: 99 })).error.code, 'invalid');
  const info = (await a.call('project.info')).result;
  if ((info.universes || 1) < 2) await a.call('io.universe.add', {});
  const u = (await a.call('fixture.update', { id: f.id, universe: 2, address: 1 })).result;
  assert.deepStrictEqual([u.universe, u.address], [2, 1]);
  const other = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'U2', universe: 2, address: 20, channels: 1 })).result.fixtures[0];
  assert.strictEqual((await a.call('fixture.update', { id: f.id, mode: '22 Channel' })).error.code, 'conflict', 'Konflikt mit U2 auf Adresse 20');
  for (const id of [f.id, other.id]) await a.call('fixture.remove', { id });
  await a.call('function.delete', { id: sc.id });
});

await step('Protokoll für Admins: Änderungen mit Namen, fehlgeschlagene Anmeldung, nichts Geheimes', async () => {
  const sc = (await a.call('scene.create', { name: 'Protokolltest' })).result;
  for (let i = 0; i < 5; i++) await a.call('engine.grandMaster.set', { value: 200 + i });
  await a.call('engine.grandMaster.set', { value: 255 });
  await a.call('function.delete', { id: sc.id });
  await login({ user: 'admin', password: 'ganz-falsch' });
  const log = (await a.call('system.log', { limit: 50 })).result;
  assert.strictEqual(typeof log.restartable, 'boolean');
  const e = log.entries;
  assert.ok(e.some((x) => x.action === 'scene.create' && /Protokolltest/.test(x.detail) && x.user === 'admin'), JSON.stringify(e.slice(0, 6)));
  assert.ok(e.some((x) => x.action === 'function.delete' && /„Protokolltest“/.test(x.detail)), 'Name beim Löschen');
  const gm = e.filter((x) => x.action === 'engine.grandMaster.set');
  assert.ok(gm.length >= 1 && gm[0].count >= 2, 'Regler zusammengefasst: ' + JSON.stringify(gm));
  assert.ok(e.some((x) => x.action === 'auth.login.failed' && x.user === 'admin'), 'Fehlversuch');
  assert.ok(!JSON.stringify(e).includes('ganz-falsch') && !JSON.stringify(e).includes(ADMIN_PW), 'keine Passwörter');
  const g = client(); await g.open; await g.until((x) => x.event === 'hello');
  assert.strictEqual((await g.call('system.log')).error.code, 'forbidden');
  assert.strictEqual((await g.call('system.restart')).error.code, 'forbidden');
  assert.strictEqual((await g.call('system.quit', { lights: 'keep' })).error.code, 'forbidden', 'Beenden nur für Admins');
  g.ws.close();
});

await step('Beenden (system.quit): nur unter Windows ohne Dienst, sonst „unsupported“', async () => {
  const cap = (await a.call('system.capabilities')).result;
  assert.strictEqual(typeof cap.canQuit, 'boolean');
  assert.ok(cap.methods.includes('system.quit') && cap.events.includes('system.quit'));
  assert.strictEqual(cap.canQuit, process.platform === 'win32', 'canQuit nur unter Windows');
  assert.strictEqual((await a.call('system.quit', { lights: 'falsch' })).error.code, cap.canQuit ? 'invalid' : 'unsupported');
  if (!cap.canQuit) assert.strictEqual((await a.call('system.quit', { lights: 'keep' })).error.code, 'unsupported');
  // das echte Beenden prüft die Windows-CI am Ende (quit.test.mjs)
});

await step('Autospeichern: benanntes Projekt wird nach der eingestellten Zeit gespeichert, Protokoll', async () => {
  assert.strictEqual((await a.call('project.autosave.set', { minutes: 500 })).error.code, 'invalid');
  assert.strictEqual((await a.call('project.save', { name: 'Autosavetest' })).result.saved, true);
  await a.call('scene.create', { name: 'ungespeichert' });
  assert.strictEqual((await a.call('project.info')).result.modified, true);
  await a.call('project.autosave.set', { minutes: 1 });
  let info = null;
  for (let i = 0; i < 40 && (!info || info.modified); i++) { await sleep(250); info = (await a.call('project.info')).result; }
  assert.strictEqual(info.modified, false, 'automatisch gespeichert (Takt per LDC_AUTOSAVE_TICK_MS)');
  assert.ok(info.lastAutosave && info.autosaveMinutes === 1, JSON.stringify(info));
  assert.ok((await a.call('system.log')).result.entries.some((e) => e.action === 'project.autosave'));
  await a.call('project.autosave.set', { minutes: 0 });
  await a.call('project.import', { xml: qxw }); await sleep(2000); // Testprojekt für die folgenden Schritte
});

await step('Autospeichern bei jeder Änderung (R2): Autosave-Versionen gekennzeichnet, von Hand getrennt, Höchstabstand, Grenzen, wiederherstellen', async () => {
  // Ruhezeit/Höchstabstand im Test per LDC_AUTOSAVE_QUIET_MS / LDC_AUTOSAVE_MAX_MS verkürzt (test-api.sh)
  assert.strictEqual((await a.call('project.autosave.set', { mode: 'bogus' })).error.code, 'invalid');
  assert.strictEqual((await a.call('project.autosave.set', {})).error.code, 'invalid');
  assert.strictEqual((await a.call('project.save', { name: 'Autosave R2' })).result.saved, true);   // erster Stand: von Hand
  const r = (await a.call('project.autosave.set', { mode: 'change' })).result;
  assert.strictEqual(r.autosaveMode, 'change');
  let info = (await a.call('project.info')).result;
  assert.strictEqual(info.autosaveMode, 'change'); assert.strictEqual(info.named, true); assert.strictEqual(info.lastSaveKind, 'manual');
  const saved = async (ms = 8000) => { let i = null; const t0 = Date.now(); while (Date.now() - t0 < ms) { await sleep(150); i = (await a.call('project.info')).result; if (!i.modified) return i; } return i; };
  const versions = async () => (await a.call('project.versions.list', { name: 'Autosave R2' })).result;
  await sleep(1100);
  await a.call('scene.create', { name: 'Auto 1' });
  const saving = a.until((e) => e.event === 'project.saving' && e.data.kind === 'auto', 8000);
  info = await saved();
  assert.strictEqual(info.modified, false, 'nach der Ruhezeit automatisch gespeichert');
  assert.strictEqual(info.lastSaveKind, 'auto');
  assert.ok(await saving, 'Ereignis project.saving');
  let v = await versions();
  assert.deepStrictEqual(v.map((x) => x.kind), ['manual'], 'vorheriger Stand (von Hand) als Version');
  assert.ok(/^\d{8}-\d{6}$/.test(v[0].version) && /^\d{4}-\d\d-\d\dT/.test(v[0].time), JSON.stringify(v[0]));
  await sleep(1100);
  await a.call('scene.create', { name: 'Auto 2' });
  await saved();
  v = await versions();
  assert.deepStrictEqual(v.map((x) => x.kind), ['auto', 'manual'], 'Autosave-Stand gekennzeichnet');
  assert.ok(v[0].version.endsWith('-auto'));
  // von Hand speichern: eigener Stand ohne Kennzeichen
  await sleep(1100);
  await a.call('scene.create', { name: 'Hand 1' });
  assert.strictEqual((await a.call('project.save')).result.saved, true);
  assert.strictEqual((await a.call('project.info')).result.lastSaveKind, 'manual');
  await sleep(1100);
  await a.call('scene.create', { name: 'Auto 3' });
  await saved();
  v = await versions();
  assert.deepStrictEqual(v.map((x) => x.kind), ['manual', 'auto', 'auto', 'manual'], JSON.stringify(v));
  // Dauer-Änderungen: spätestens nach dem Höchstabstand gespeichert
  const before = (await a.call('project.info')).result.lastAutosave;
  let changedWhileBusy = false;
  for (let i = 0; i < 14; i++) {
    await a.call('scene.create', { name: 'Dauer ' + i }); await sleep(450);
    if ((await a.call('project.info')).result.lastAutosave !== before) { changedWhileBusy = true; break; }
  }
  assert.ok(changedWhileBusy, 'Höchstabstand: gespeichert, obwohl weiter geändert wurde');
  await saved();
  // Wiederherstellen: letzter Stand von Hand (mit „Hand 1“, ohne „Auto 3“)
  await a.call('project.autosave.set', { mode: 'off' });
  v = await versions();
  const hand = v.find((x) => x.kind === 'manual');
  await a.call('project.open', { name: 'Autosave R2', version: hand.version }); await sleep(1500);
  let names = (await a.call('function.list')).result.map((f) => f.name);
  assert.ok(names.includes('Hand 1') && !names.includes('Auto 3'), 'Stand von Hand wiederhergestellt');
  const auto = v.filter((x) => x.kind === 'auto').pop();   // ältester Autosave-Stand: nach „Auto 1“
  await a.call('project.open', { name: 'Autosave R2', version: auto.version }); await sleep(1500);
  names = (await a.call('function.list')).result.map((f) => f.name);
  assert.ok(names.includes('Auto 1') && !names.includes('Auto 2') && !names.includes('Hand 1'), 'Autosave-Stand wiederhergestellt: ' + auto.version);
  assert.strictEqual((await a.call('project.open', { name: 'Autosave R2', version: '20260101-000000-x' })).error.code, 'invalid');
  // Grenze: höchstens 20 Autosave-Versionen, die von Hand bleiben
  const manualBefore = (await versions()).filter((x) => x.kind === 'manual').length;
  for (let i = 0; i < 22; i++) {
    await a.call('scene.create', { name: 'Grenze ' + i });
    await a.call('project.save', { autosave: true });
    await sleep(1020);   // Versionen tragen die Sekunde im Namen
  }
  v = await versions();
  assert.ok(v.filter((x) => x.kind === 'auto').length === 20, 'höchstens 20 Autosave-Versionen: ' + v.filter((x) => x.kind === 'auto').length);
  assert.ok(v.filter((x) => x.kind === 'manual').length >= manualBefore, 'Versionen von Hand bleiben');
  // Rechte: einstellen nur Admin
  await a.call('auth.pin.set', { role: 'technician', pin: '7777' });
  const t = client(); await t.open; await t.call('auth.login', { pin: '7777' });
  assert.strictEqual((await t.call('project.autosave.set', { mode: 'change' })).error.code, 'forbidden');
  t.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  assert.strictEqual((await a.call('project.info')).result.named, false, 'importiert = ohne Namen');
});

await step('Verbundene Geräte und Sitzungen (R2): Liste ohne Token, IP nur für Admin, Sitzung beenden meldet das Gerät ab', async () => {
  await a.call('auth.pin.set', { role: 'operator', pin: '4321' });
  await a.call('auth.pin.set', { role: 'technician', pin: '8765' });
  const op = client(); await op.open; await op.until((e) => e.event === 'hello');
  assert.strictEqual((await op.call('auth.login', { pin: '4321' })).result.role, 'operator');
  const tech = client(); await tech.open; await tech.call('auth.login', { pin: '8765' });
  // verbundene Geräte: ab Techniker, IP nur Admin
  assert.strictEqual((await op.call('system.clients')).error.code, 'forbidden');
  const ct = (await tech.call('system.clients')).result;
  assert.ok(ct.count >= 3 && ct.clients.every((c) => !('ip' in c) && !('token' in c)), JSON.stringify(ct));
  assert.ok(ct.clients.some((c) => c.self && c.role === 'technician' && c.user === 'pin:technician'));
  const ca = (await a.call('system.clients')).result;
  assert.ok(ca.clients.every((c) => typeof c.ip === 'string' && /^\d{4}-/.test(c.since)), JSON.stringify(ca.clients[0]));
  // Sitzungen: nur Admin, ohne Token
  assert.strictEqual((await tech.call('auth.sessions.list')).error.code, 'forbidden');
  assert.strictEqual((await tech.call('auth.sessions.revoke', { session: 'x' })).error.code, 'forbidden');
  const list = (await a.call('auth.sessions.list')).result.sessions;
  const json = JSON.stringify(list);
  assert.ok(!json.includes('token') && !json.includes(ADMIN_PW), 'keine Geheimnisse');
  const mine = list.find((s) => s.current);
  assert.ok(mine && mine.user === 'admin' && mine.id.length === 16 && mine.created, json);
  const opSes = list.find((s) => s.user === 'pin:operator' && s.connected >= 1);
  assert.ok(opSes && opSes.role === 'operator', json);
  assert.strictEqual((await a.call('auth.sessions.revoke', { session: mine.id })).error.code, 'invalid', 'eigene Sitzung über Abmelden');
  assert.strictEqual((await a.call('auth.sessions.revoke', { session: '0123456789abcdef' })).error.code, 'notfound');
  assert.strictEqual((await a.call('auth.sessions.revoke', {})).error.code, 'invalid');
  const n0 = op.events.length;
  const r = (await a.call('auth.sessions.revoke', { session: opSes.id })).result;
  assert.ok(r.revoked && r.disconnected >= 1, JSON.stringify(r));
  assert.ok(await op.until((e, i) => e.event === 'hello' && op.events.indexOf(e) >= n0 && e.data.role !== 'operator', 3000), 'Gerät bekommt neue Rolle');
  assert.notStrictEqual((await op.call('auth.whoami')).result.role, 'operator');
  assert.ok(!(await a.call('auth.sessions.list')).result.sessions.some((s) => s.id === opSes.id), 'Sitzung weg');
  assert.ok((await a.call('system.log')).result.entries.some((e) => e.action === 'auth.sessions.revoke'), 'im Protokoll');
  op.ws.close(); tech.ws.close();
  await a.call('auth.pin.set', { role: 'operator', pin: null });
  await a.call('auth.pin.set', { role: 'technician', pin: null });
});

await step('Zeitpläne: zur Uhrzeit des Geräts starten, anderer Wochentag nicht, einmal pro Tag, Protokoll', async () => {
  await a.call('function.stopAll');
  const t = (await a.call('system.time')).result;
  assert.ok(t.weekday >= 1 && t.weekday <= 7 && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(t.local), JSON.stringify(t));
  const hhmm = t.local.slice(11, 16);
  const other = (t.weekday % 7) + 1;
  a.events.length = 0;
  await a.call('project.extra.set', { key: 'schedules', value: [
    { id: 'x1', name: 'Jetzt an', enabled: true, days: [t.weekday], time: hhmm, action: 'start', function: 0 },
    { id: 'x2', name: 'Anderer Tag', enabled: true, days: [other], time: hhmm, action: 'start', function: 1 },
    { id: 'x3', name: 'Aus', enabled: false, days: [], time: hhmm, action: 'start', function: 1 }] });
  assert.ok(await a.until((e) => e.event === 'schedule.fired' && e.data.id === 'x1', 8000), 'Ereignis schedule.fired');
  // der Start läuft über den MasterTimer: kurz warten, bis die Funktion als laufend gemeldet wird
  let run = [];
  for (let i = 0; i < 20 && !run.length; i++) { await sleep(100); run = (await a.call('function.list')).result.filter((f) => f.running).map((f) => f.id); }
  await sleep(600); // x2/x3 hätten inzwischen auch gefeuert
  run = (await a.call('function.list')).result.filter((f) => f.running).map((f) => f.id);
  assert.deepStrictEqual(run, [0], 'nur der passende Zeitplan');
  await a.call('function.stopAll'); await sleep(1500);
  assert.ok(!(await a.call('function.list')).result.some((f) => f.running), 'nicht erneut am selben Tag');
  assert.ok((await a.call('system.log')).result.entries.some((e) => e.user === 'Zeitplan' && /Jetzt an/.test(e.detail)));
  await a.call('project.extra.set', { key: 'schedules', value: null });
});

await step('Duplizieren: Szene mit Werten kopieren, Name automatisch, Rückgängig', async () => {
  const sc = (await a.call('scene.create', { name: 'Original' })).result;
  await a.call('scene.values.set', { id: sc.id, values: [{ fixture: 0, channel: 0, value: 77 }] });
  const c1 = (await a.call('function.duplicate', { id: sc.id })).result;
  assert.deepStrictEqual([c1.name, c1.type], ['Original (Kopie)', 'Scene']);
  const v = (await a.call('scene.get', { id: c1.id })).result.values;
  assert.deepStrictEqual(v.map((x) => [x.fixture, x.channel, x.value]), [[0, 0, 77]]);
  assert.strictEqual((await a.call('function.duplicate', { id: sc.id })).result.name, 'Original (Kopie 2)');
  assert.strictEqual((await a.call('function.duplicate', { id: sc.id, name: 'Original' })).error.code, 'invalid');
  const named = (await a.call('function.duplicate', { id: sc.id, name: 'Weihnachten' })).result;
  await a.call('project.undo'); await sleep(300);
  assert.ok(!(await a.call('function.list')).result.some((f) => f.id === named.id), 'Rückgängig entfernt die Kopie');
  assert.strictEqual((await a.call('function.duplicate', { id: 9999 })).error.code, 'notfound');
  // Ordner (wie im Funktions-Manager von QLC+): bereinigt, Rückgängig, im Export
  const p1 = (await a.call('function.path.set', { id: sc.id, path: ' Gottesdienst / Advent// ' })).result;
  assert.strictEqual(p1.path, 'Gottesdienst/Advent');
  assert.strictEqual((await a.call('function.list')).result.find((f) => f.id === sc.id).path, 'Gottesdienst/Advent');
  assert.match((await a.call('project.export')).result.xml, /Path="Gottesdienst\/Advent"/);
  await a.call('project.undo'); await sleep(300);
  assert.strictEqual((await a.call('function.list')).result.find((f) => f.id === sc.id).path, '', 'Rückgängig nimmt den Ordner zurück');
  assert.strictEqual((await a.call('function.path.set', { id: sc.id, path: 'a/b/c/d/e' })).error.code, 'invalid');
  assert.strictEqual((await a.call('function.path.set', { id: 9999, path: 'x' })).error.code, 'notfound');
  await a.call('project.import', { xml: qxw }); await sleep(2000); // Testprojekt für die folgenden Schritte
});

await step('Kanaltest (absolute Adresse, auch ohne Gerät) und Lampe blinken lassen', async () => {
  await a.call('function.stopAll');
  const val = async (addr) => (await a.call('universe.values', { universe: 1 })).result.values[addr - 1];
  assert.strictEqual((await a.call('engine.override.set', { key: 'dmxtest', values: [{ universe: 1, address: 600, value: 1 }] })).error.code, 'invalid');
  await a.call('engine.override.set', { key: 'dmxtest', values: [{ universe: 1, address: 500, value: 200 }] });
  let v = 0;
  for (let i = 0; i < 20 && v !== 200; i++) { await sleep(100); v = await val(500); }
  assert.strictEqual(v, 200, 'ungepatchte Adresse 500 übersteuert');
  await a.call('engine.override.clear', { key: 'dmxtest' });
  for (let i = 0; i < 20 && v !== 0; i++) { await sleep(100); v = await val(500); }
  assert.strictEqual(v, 0, 'freigegeben');
  // Blinken: Lampe 0 (Dimmer) geht an und am Ende wieder aus
  const fx0 = (await a.call('fixture.list')).result[0];
  const r = (await a.call('fixture.identify', { id: fx0.id, blinks: 2 })).result;
  assert.strictEqual(r.blinks, 2);
  let seen = false;
  for (let i = 0; i < 15 && !seen; i++) { await sleep(50); seen = (await val(fx0.address)) === 255; }
  assert.ok(seen, 'Lampe leuchtet beim Blinken');
  await sleep(1800);
  assert.strictEqual(await val(fx0.address), 0, 'nach dem Blinken wieder aus');
  assert.ok(!(await a.call('engine.get')).result.overrides.some((k) => k.startsWith('identify-')));
});

await step('Lampe blinken lassen trotz Szene mit Makro/Strobe und Kanalgruppen-Fader; danach wie vorher', async () => {
  // eigene Definition wie beim Anwender (Lightmaxx Vega Silent PAR): Dimmer, Strobe (Kanal-Preset), Makros, Makro-Tempo, RGBW
  const vega = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE FixtureDefinition>\n<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">\n <Creator><Name>LightDeck Test</Name></Creator>\n'
    + ' <Manufacturer>LightDeck Test</Manufacturer>\n <Model>Vega-Test</Model>\n <Type>Color Changer</Type>\n'
    + ' <Channel Name="Dimmer" Preset="IntensityMasterDimmer"/>\n <Channel Name="Strobe" Preset="ShutterStrobeSlowFast"/>\n'
    + ' <Channel Name="Makros">\n  <Group Byte="0">Effect</Group>\n  <Capability Min="0" Max="9">Kein Makro</Capability>\n  <Capability Min="10" Max="255">Farbwechsel</Capability>\n </Channel>\n'
    + ' <Channel Name="Makros Geschwindigkeit">\n  <Group Byte="0">Speed</Group>\n  <Capability Min="0" Max="255">Langsam bis schnell</Capability>\n </Channel>\n'
    + ' <Channel Name="Rot" Preset="IntensityRed"/>\n <Channel Name="Grün" Preset="IntensityGreen"/>\n <Channel Name="Blau" Preset="IntensityBlue"/>\n <Channel Name="Weiß" Preset="IntensityWhite"/>\n'
    + ' <Mode Name="8 Kanal">\n' + ['Dimmer', 'Strobe', 'Makros', 'Makros Geschwindigkeit', 'Rot', 'Grün', 'Blau', 'Weiß'].map((c, i) => `  <Channel Number="${i}">${c}</Channel>\n`).join('')
    + ' </Mode>\n</FixtureDefinition>\n';
  assert.strictEqual((await a.call('library.definition.store', { filename: 'ldc-test-vega.qxf', xml: vega })).result.stored, true);
  const fx = (await a.call('fixture.add', { manufacturer: 'LightDeck Test', model: 'Vega-Test', mode: '8 Kanal', name: 'Vega', universe: 1, address: 401, quantity: 2 })).result.fixtures;
  const [f0, f1] = fx;
  const val = async (f) => (await a.call('universe.values', { universe: 1 })).result.values.slice(f.address - 1, f.address + 7);
  // Szene: Lampe 1 mit Makro, Lampe 2 mit Strobe, beide blau; dazu ein Kanalgruppen-Fader auf beiden Dimmern
  const sc = (await a.call('scene.create', { name: 'Vega blau', values: [[f0, 0, 180], [f0, 2, 200], [f0, 3, 100], [f0, 6, 255], [f1, 0, 180], [f1, 1, 150], [f1, 6, 255]]
    .map(([f, channel, value]) => ({ fixture: f.id, channel, value })) })).result;
  try {
    await a.call('function.start', { id: sc.id });
    await a.call('engine.override.set', { key: 'cf:vega', values: [f0, f1].map((f) => ({ fixture: f.id, channel: 0, value: 60 })) });
    const before = [[60, 0, 200, 100, 0, 0, 255, 0], [60, 150, 0, 0, 0, 0, 255, 0]];
    let v0 = [];
    for (let i = 0; i < 20 && JSON.stringify(v0) !== JSON.stringify(before[0]); i++) { await sleep(100); v0 = await val(f0); }
    assert.deepStrictEqual(v0, before[0], 'Ausgangslage Lampe 1');
    assert.deepStrictEqual(await val(f1), before[1], 'Ausgangslage Lampe 2');
    for (const [i, f] of [f0, f1].entries()) {
      assert.strictEqual((await a.call('fixture.identify', { id: f.id, blinks: 2 })).result.blinks, 2);
      const seen = new Set();
      for (let k = 0; k < 14; k++) { seen.add((await val(f)).join('.')); await sleep(60); }
      const sp = before[i][3];   // Makro-Tempo bleibt, wie es ist
      assert.ok(seen.has(`255.0.0.${sp}.255.255.255.255`), `Lampe ${i + 1} leuchtet voll, Strobe offen, kein Makro: ${[...seen].join(' | ')}`);
      assert.ok(seen.has(`0.0.0.${sp}.0.0.0.0`), `Lampe ${i + 1} dunkel dazwischen: ${[...seen].join(' | ')}`);
      let back = [];
      for (let k = 0; k < 40 && JSON.stringify(back) !== JSON.stringify(before[i]); k++) { await sleep(100); back = await val(f); }
      assert.deepStrictEqual(back, before[i], `Lampe ${i + 1} danach wie vorher (Szene + Fader)`);
    }
    // zweimal schnell hintereinander: das zweite Blinken läuft ganz durch (das erste gibt nicht vorzeitig frei)
    a.events.length = 0;
    const ends = () => a.events.filter((e) => e.event === 'engine.override' && e.data.key === 'identify-' + f0.id && !e.data.active).length;
    await a.call('fixture.identify', { id: f0.id, blinks: 3 }); await sleep(500);
    await a.call('fixture.identify', { id: f0.id, blinks: 3 });
    for (let k = 0; k < 40 && !ends(); k++) await sleep(100);
    await sleep(800);
    assert.strictEqual(ends(), 1, 'nur ein Ende (das erste Blinken wurde abgelöst)');
    assert.deepStrictEqual(await val(f0), before[0], 'danach wie vorher');
  } finally {
    await a.call('engine.override.clear', { key: 'cf:vega' });
    await a.call('function.stop', { id: sc.id });
    await a.call('function.delete', { id: sc.id });
    for (const f of fx) await a.call('fixture.remove', { id: f.id });
    await a.call('library.definition.delete', { manufacturer: 'LightDeck Test', model: 'Vega-Test' });
  }
});

await step('Sicherung: Projekte, Start-Projekt, eigene Gerätedefinitionen; Wiederherstellen ohne/mit Überschreiben', async () => {
  assert.strictEqual((await a.call('project.save', { name: 'Sicherungstest' })).result.saved, true);
  await a.call('project.autostart.set', { name: 'Sicherungstest' });
  const b = (await a.call('system.backup')).result;
  assert.strictEqual(b.format, 'lightdeck-backup');
  assert.ok(b.projects.some((p) => p.name === 'Sicherungstest' && p.xml.includes('<Workspace')), 'Projekt enthalten');
  assert.strictEqual(b.autostart, 'Sicherungstest');
  assert.ok(b.fixtureDefinitions.some((d) => d.filename === 'ldc-test.qxf'), 'eigene Definition enthalten');
  assert.ok(!JSON.stringify(b).includes(ADMIN_PW), 'keine Zugänge');
  // ohne Überschreiben: vorhandene bleiben
  const r1 = (await a.call('system.restore', { backup: b })).result;
  assert.ok(r1.projects.skipped.includes('Sicherungstest') && r1.projects.written.length === 0, JSON.stringify(r1));
  // umbenannt einspielen = neues Projekt
  const b2 = { ...b, projects: [{ name: 'Aus Sicherung', xml: b.projects.find((p) => p.name === 'Sicherungstest').xml }], autostart: 'Aus Sicherung' };
  const r2 = (await a.call('system.restore', { backup: b2 })).result;
  assert.deepStrictEqual(r2.projects.written, ['Aus Sicherung']); assert.strictEqual(r2.autostart, 'Aus Sicherung');
  assert.ok((await a.call('project.files.list')).result.files.some((f) => f.name === 'Aus Sicherung' && f.autostart));
  const r3 = (await a.call('system.restore', { backup: b2, overwrite: true })).result;
  assert.deepStrictEqual(r3.projects.written, ['Aus Sicherung']);
  assert.strictEqual((await a.call('system.restore', { backup: { format: 'x' } })).error.code, 'invalid');
  await a.call('project.autostart.set', { name: null });
});

await step('Fehler: unbekannte Methode, fehlende Parameter, kein JSON', async () => {
  assert.strictEqual((await a.call('gibtsnicht')).error.code, 'unknown');
  assert.strictEqual((await a.call('function.start', {})).error.code, 'invalid');
  assert.strictEqual((await a.call('function.start', { id: 999 })).error.code, 'notfound');
  assert.strictEqual((await a.call('engine.grandMaster.set', { value: 300 })).error.code, 'invalid');
  assert.strictEqual((await a.call('subscribe', { topics: ['universe.99'] })).error.code, 'invalid');
  // Ereignisse (z. B. Autospeichern) können dazwischenkommen – auf die Antwort ohne "event" warten
  const bad = await new Promise((ok) => {
    const h = (m) => { const j = JSON.parse(String(m)); if (j.event) return; a.ws.off('message', h); ok(j); };
    a.ws.on('message', h); a.ws.send('kein json');
  });
  assert.strictEqual(bad.error.code, 'parse');
  // zu große Nachricht (über 4 MB): die Verbindung wird sofort getrennt (Prüfung am Frame-Kopf), alle anderen Verbindungen
  // antworten weiter innerhalb von 2 s – auch unter Windows (früher 50–80 s Pause, UPSTREAM-KANDIDATEN Nr. 7).
  // Fälle: Gast mit 5 MB Text, Admin mit 5 MB JSON (wie beim Teil-Import), Nachricht aus 5 Teilen à 1 MB
  const quick = async (what, p, ms = 2000) => {
    const t0 = Date.now();
    const r = await Promise.race([p, sleep(ms).then(() => null)]);
    console.log(`    (${what}: ${Date.now() - t0} ms)`);
    assert.ok(r, `${what}: keine Antwort nach ${ms} ms`);
    return r;
  };
  const cases = [
    ['Gast, 5 MB', {}, (ws) => ws.send('x'.repeat(5 * 1024 * 1024))],
    ['Admin, 5 MB JSON', { Cookie: adminCookie }, (ws) => ws.send(JSON.stringify({ id: 1, method: 'project.merge.preview', params: { xml: 'x'.repeat(5 * 1024 * 1024) } }))],
    ['5 Teile à 1 MB', { Cookie: adminCookie }, (ws) => { for (let i = 0; i < 5; i++) ws.send('x'.repeat(1024 * 1024), { fin: i === 4 }); }],
  ];
  const near = JSON.stringify({ pad: 'y'.repeat(1024 * 1024) });
  for (const [what, headers, send] of cases) {
    const big = client(headers); await big.open;
    const closed = new Promise((ok) => big.ws.on('close', (code) => ok(code)));
    send(big.ws);
    assert.ok([1006, 1009].includes(await quick(`${what}: Verbindung getrennt`, closed)), 'Verbindung wegen zu großer Nachricht geschlossen');
    const info = await quick(`${what}: andere Verbindung antwortet`, a.call('system.info'));
    assert.strictEqual(info.result?.name, 'LightDeck Console', 'Server antwortet weiter');
    // große, erlaubte Nachricht (1 MB) auf der anderen Verbindung und eine neue Verbindung
    assert.ok((await quick(`${what}: 1 MB auf anderer Verbindung`, a.call('system.info', { pad: near }))).result, 'große erlaubte Nachricht');
    const fresh = client({ Cookie: adminCookie });
    await quick(`${what}: neue Verbindung`, fresh.open.then(() => true));
    assert.ok((await quick(`${what}: neue Verbindung antwortet`, fresh.call('subscribe', { topics: ['engine'] }))).result, 'neue Verbindung');
    const freshClosed = new Promise((ok) => fresh.ws.on('close', ok)); fresh.ws.close(); await freshClosed;
  }
  // rohe Verbindung: Handshake und Kopf eines zu großen Frames in einem Paket bzw. ungültiger Kopf (RSV-Bit, Steuer-Frame über
  // 125 Bytes) → sofort getrennt, und die Verbindung bleibt nicht als Gerät hängen (system.clients wie vorher)
  const { connect } = await import('node:net');
  const port = Number(new URL(HTTP).port || 80);
  const clientsNow = async () => (await a.call('system.clients')).result.count;
  await sleep(300);   // gerade geschlossene Verbindungen sind sonst evtl. noch gezählt
  const count0 = await clientsNow();
  const mask = Buffer.from([1, 2, 3, 4]);
  const heads = {
    'Kopf 5 MB im Handshake-Paket': Buffer.concat([Buffer.from([0x81, 0xFF]), Buffer.from([0, 0, 0, 0, 0, 0x50, 0, 0]), mask]),
    'RSV-Bit gesetzt': Buffer.concat([Buffer.from([0xC1, 0x81]), mask, Buffer.from('x')]),
    'Ping über 125 Bytes': Buffer.concat([Buffer.from([0x89, 0xFE, 0x01, 0x00]), mask]),
  };
  for (const [what, frame] of Object.entries(heads)) {
    const sock = connect(port, '127.0.0.1');
    await new Promise((ok) => sock.on('connect', ok));
    const closedRaw = new Promise((ok) => { sock.on('close', () => ok(true)); sock.on('error', () => {}); });
    sock.write(Buffer.concat([Buffer.from('GET /api/v2 HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
      + 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n'), frame]));
    assert.ok(await quick(`${what}: getrennt`, closedRaw), what);
    assert.ok((await quick(`${what}: andere Verbindung antwortet`, a.call('system.info'))).result, what);
  }
  let countN = await clientsNow();
  for (let i = 0; i < 20 && countN > count0; i++) { await sleep(100); countN = await clientsNow(); }
  assert.ok(countN <= count0, `keine hängenden Verbindungen (${count0} → ${countN})`);
  // knapp unter der Grenze geht weiter durch
  assert.ok((await quick('knapp unter 4 MB', a.call('system.info', { pad: 'z'.repeat(4 * 1024 * 1024 - 200) }), 5000)).result, 'knapp unter der Grenze erlaubt');
});

await step('Alte API v1 antwortet weiter (und bekommt keine v2-Nachrichten)', async () => {
  const anon = new WebSocket(BASE + '/qlcplusWS');
  assert.match(await new Promise((r) => { anon.on('unexpected-response', (q, res) => r('HTTP ' + res.statusCode)); anon.on('open', () => r('offen')); }), /401/, 'v1 ohne Anmeldung');
  const v1 = new WebSocket(BASE + '/qlcplusWS', { headers: { Cookie: adminCookie } }); await new Promise((r) => v1.on('open', r));
  const msgs = []; v1.on('message', (m) => msgs.push(String(m)));
  v1.send('QLC+API|getFunctionsList');
  await sleep(500);
  assert.ok(msgs.some((m) => m === 'QLC+API|getFunctionsList|0|Rot|1|Blau'), JSON.stringify(msgs));
  assert.ok(!msgs.some((m) => m.startsWith('{')), 'v1 bekommt kein JSON');
  v1.close();
});

await step('Weboberfläche /app/ wird ausgeliefert, kein Zugriff außerhalb', async () => {
  const r = await fetch(HTTP + '/app/');
  assert.strictEqual(r.status, 200); assert.match(await r.text(), /LightDeck Console/);
  const bad = await fetch(HTTP + '/app/../../../../etc/passwd');
  assert.notStrictEqual(bad.status, 200);
});

await step('PIN je Rolle: Bediener darf bedienen, nicht einrichten; Abmelden', async () => {
  assert.strictEqual((await a.call('auth.pin.set', { role: 'operator', pin: '4711' })).result.pins.operator, true);
  assert.strictEqual((await a.call('auth.pin.set', { role: 'admin', pin: '1234' })).error.code, 'invalid');
  const o = client(); await o.open;
  const r = (await o.call('auth.login', { pin: '4711' })).result;
  assert.strictEqual(r.role, 'operator'); assert.strictEqual(r.user, 'pin:operator');
  assert.deepStrictEqual((await o.call('function.start', { id: 0 })).result, { id: 0, running: true });
  await o.call('function.stopAll');
  assert.strictEqual((await o.call('project.save')).error.code, 'forbidden');
  assert.strictEqual((await o.call('auth.settings.get')).error.code, 'forbidden');
  // Token aus der WebSocket-Anmeldung gilt auch für HTTP (Bearer) bis zum Abmelden
  assert.strictEqual((await fetch(HTTP + '/', { headers: { Authorization: 'Bearer ' + r.token } })).status, 200);
  assert.strictEqual((await o.call('auth.logout')).result.role, 'guest');
  assert.strictEqual((await fetch(HTTP + '/', { headers: { Authorization: 'Bearer ' + r.token } })).status, 401, 'Token nach Abmelden ungültig');
  assert.strictEqual((await o.call('function.start', { id: 0 })).error.code, 'forbidden');
  o.ws.close();
  await a.call('auth.pin.set', { role: 'operator', pin: null });
});

await step('Konten: anlegen (Techniker), anmelden, Rechte, löschen, letzter Admin geschützt', async () => {
  const r = (await a.call('auth.users.add', { user: 'Lisa', password: 'lichtlicht', role: 'technician' })).result;
  assert.ok(r.users.some((u) => u.user === 'Lisa' && u.role === 'technician'));
  assert.strictEqual((await a.call('auth.users.add', { user: 'x', password: 'kurz', role: 'operator' })).error.code, 'invalid', 'Passwort zu kurz');
  assert.strictEqual((await a.call('auth.users.add', { user: '../x', password: 'langgenug', role: 'operator' })).error.code, 'invalid', 'Name');
  assert.strictEqual((await a.call('auth.users.add', { user: 'y', password: 'langgenug', role: 'gott' })).error.code, 'invalid', 'Rolle');
  const l = await login({ user: 'Lisa', password: 'lichtlicht' });
  assert.strictEqual(l.json.role, 'technician');
  const t = client({ Cookie: l.cookie }); await t.open;
  assert.strictEqual((await t.call('auth.whoami')).result.user, 'Lisa');
  assert.strictEqual((await t.call('auth.users.add', { user: 'z', password: 'langgenug', role: 'admin' })).error.code, 'forbidden', 'Techniker legt keine Konten an');
  t.ws.close();
  assert.strictEqual((await a.call('auth.users.remove', { user: 'admin' })).error.code, 'invalid', 'eigenes Konto');
  assert.strictEqual((await a.call('auth.users.remove', { user: 'Lisa' })).result.users.some((u) => u.user === 'Lisa'), false);
  assert.strictEqual((await fetch(HTTP + '/', { headers: { Cookie: l.cookie } })).status, 401, 'Sitzung des gelöschten Kontos ungültig');
  assert.strictEqual((await a.call('auth.users.remove', { user: 'Gibtsnicht' })).error.code, 'notfound');
  assert.strictEqual((await a.call('auth.users.add', { user: 'admin', password: ADMIN_PW, role: 'operator' })).error.code, 'invalid', 'letzten Admin nicht herabstufen');
});

await step('Gerät ersetzen: Generic RGBW → Modell mit Dimmer (Szenen umgerechnet, Dimmer geöffnet), Gruppe bleibt, Rückgängig, Dimmer einrechnen, Adresskonflikt', async () => {
  const P = { manufacturer: 'Stairville', model: 'LED PAR 36 COB RGBW 12W', mode: '8 Channel' };
  const fx = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic RGBW', mode: 'RGBW', name: 'Ersatz', universe: 1, address: 300 })).result.fixtures[0];
  assert.strictEqual(fx.channels, 4);
  const sc = (await a.call('scene.create', { name: 'Ersatz-Szene', values: [{ fixture: fx.id, channel: 0, value: 200 }, { fixture: fx.id, channel: 1, value: 0 }, { fixture: fx.id, channel: 2, value: 100 }, { fixture: fx.id, channel: 3, value: 50 }] })).result;
  const grp = (await a.call('group.create', { name: 'Ersatz-Gruppe', fixtures: [fx.id] })).result;
  // Vorschau
  const dry = (await a.call('fixture.replace', { id: fx.id, ...P, dryRun: true })).result;
  assert.deepStrictEqual(dry.mapped.map((m) => [m.from, m.to]), [['Red', 'Red'], ['Green', 'Green'], ['Blue', 'Blue'], ['White', 'White']], JSON.stringify(dry));
  assert.deepStrictEqual(dry.filled.map((x) => x.name), ['Dimmer']);
  assert.strictEqual(dry.scenes, 1); assert.deepStrictEqual(dry.conflicts, []); assert.deepStrictEqual(dry.dropped, []);
  assert.strictEqual((await a.call('fixture.list')).result.find((f) => f.id === fx.id).channels, 4, 'Vorschau ändert nichts');
  // ersetzen
  const r = (await a.call('fixture.replace', { id: fx.id, ...P })).result;
  assert.ok(r.replaced && r.fixture.channels === 8 && r.fixture.model === P.model && r.fixture.name === 'Ersatz', JSON.stringify(r.fixture));
  const vals = (await a.call('scene.get', { id: sc.id })).result.values.filter((v) => v.fixture === fx.id).map((v) => [v.channel, v.value]);
  assert.deepStrictEqual(vals, [[0, 200], [1, 0], [2, 100], [3, 50], [7, 255]], 'umgerechnet, Dimmer offen');
  assert.ok((await a.call('group.list')).result.find((g) => g.id === grp.id).fixtures.includes(fx.id), 'Gruppe bleibt');
  // Rückgängig: genau der alte Stand
  const u = (await a.call('fixture.replace.undo', { id: fx.id })).result;
  assert.ok(u.undone && u.channels === 4 && u.model === 'Generic RGBW', JSON.stringify(u));
  assert.deepStrictEqual((await a.call('scene.get', { id: sc.id })).result.values.filter((v) => v.fixture === fx.id).map((v) => [v.channel, v.value]), [[0, 200], [1, 0], [2, 100], [3, 50]]);
  assert.strictEqual((await a.call('fixture.replace.undo', { id: fx.id })).error?.code, 'invalid', 'nur einmal');
  // Dimmer der alten Lampe wird in die Farben eingerechnet (neue Lampe ohne Dimmer)
  await a.call('fixture.update', { id: fx.id, mode: 'RGBW Dimmer', force: true });
  await a.call('scene.values.set', { id: sc.id, values: [{ fixture: fx.id, channel: 0, value: 200 }, { fixture: fx.id, channel: 4, value: 128 }] });
  const d2 = (await a.call('fixture.replace', { id: fx.id, manufacturer: 'Generic', model: 'Generic RGBW', mode: 'WRGB' })).result;
  assert.ok(d2.dropped.some((x) => x.name === 'Dimmer'), JSON.stringify(d2.dropped));
  const red = (await a.call('scene.get', { id: sc.id })).result.values.find((v) => v.fixture === fx.id && v.channel === 1);
  assert.strictEqual(red?.value, 100, 'Rot 200 × Dimmer 128/255, im Modus WRGB auf Kanal 2: ' + JSON.stringify(red));
  // Adresskonflikt: dahinter liegt ein anderes Gerät
  const nb = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic RGBW', mode: 'RGBW', name: 'Nachbar', universe: 1, address: 304 })).result.fixtures[0];
  const c = await a.call('fixture.replace', { id: fx.id, ...P });
  assert.strictEqual(c.error?.code, 'conflict'); assert.strictEqual(c.error.data.conflicts[0].name, 'Nachbar');
  assert.ok(c.error.data.suggestAddress > 0, 'freie Adresse vorgeschlagen');
  const moved = (await a.call('fixture.replace', { id: fx.id, ...P, address: c.error.data.suggestAddress })).result;
  assert.strictEqual(moved.fixture.address, c.error.data.suggestAddress);
  await a.call('function.delete', { id: sc.id });
  await a.call('group.delete', { id: grp.id });
  await a.call('fixture.remove', { id: nb.id }); await a.call('fixture.remove', { id: fx.id });
  // „Generic“-Dimmerpack (lauter gleiche Dimmer-Kanäle): Zuordnung nach Kanalnummer voreingestellt, Werte bleiben genau
  const gd = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Dimmerpack', universe: 1, address: 320, channels: 4 })).result.fixtures[0];
  const sg = (await a.call('scene.create', { name: 'Dimmerpack-Szene', values: [0, 1, 2, 3].map((c) => ({ fixture: gd.id, channel: c, value: 50 + c * 40 })) })).result;
  const to = { id: gd.id, manufacturer: 'Generic', model: 'Generic RGBW', mode: 'RGBW Dimmer' };
  const auto = (await a.call('fixture.replace', { ...to, dryRun: true })).result;
  assert.strictEqual(auto.mapping, 'index', 'Generic → nach Kanalnummer');
  assert.deepStrictEqual(auto.mapped.map((m) => [m.fromIndex, m.toIndex]), [[0, 0], [1, 1], [2, 2], [3, 3]]);
  const mean = (await a.call('fixture.replace', { ...to, dryRun: true, mapping: 'meaning' })).result;
  assert.ok(mean.mapping === 'meaning' && mean.manyToOne === 3, 'nach Bedeutung: alle 4 auf den Dimmer → Warnung: ' + JSON.stringify(mean));
  await a.call('fixture.replace', to);
  assert.deepStrictEqual((await a.call('scene.get', { id: sg.id })).result.values.filter((v) => v.fixture === gd.id).map((v) => [v.channel, v.value]), [[0, 50], [1, 90], [2, 130], [3, 170]], 'Werte je Kanalnummer');
  await a.call('function.delete', { id: sg.id }); await a.call('fixture.remove', { id: gd.id });
  // Generic-Lampen in einer Gruppe mit RGB-Muster: eine ersetzen – die anderen laufen weiter, der Server bleibt stabil
  // (früher wurde die alte Generic-Definition sofort gelöscht, Zeiger darauf liefen ins Leere)
  const gp = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Pack', universe: 1, address: 440, channels: 10, quantity: 3 })).result.fixtures.map((f) => f.id);
  const gg = (await a.call('group.create', { name: 'Packs', fixtures: gp })).result;
  const plain = (await a.call('matrix.algorithms')).result.find((x) => x.type === 'plain').name;
  const mx = (await a.call('matrix.create', { name: 'Packs-Muster', group: gg.id, algorithm: plain, colors: ['#ff8000', null], controlMode: 4 })).result;
  const lit = async () => { const v = (await a.call('universe.values', { universe: 1 })).result.values; return [v[439], v[449]]; };
  await a.call('function.start', { id: mx.id });
  for (let i = 0; i < 40 && (await lit())[1] === 0; i++) await sleep(50);
  assert.ok((await lit())[1] > 0, 'Muster läuft vorher: ' + await lit());
  const rp = await a.call('fixture.replace', { id: gp[0], manufacturer: 'Stairville', model: 'LED PAR 36 COB RGBW 12W', mode: '8 Channel', mapping: 'index', force: true });
  assert.ok(rp.result?.replaced, JSON.stringify(rp));
  // Ersetzen hält alles an – auf langsamen Rechnern (Windows-CI) kann das noch nachlaufen: erst aus, dann neu starten
  for (let i = 0; i < 60 && (await a.call('function.get', { id: mx.id })).result.running; i++) await sleep(50);
  for (let k = 0; k < 3 && (await lit())[1] === 0; k++) {
    await a.call('function.start', { id: mx.id });
    for (let i = 0; i < 40 && (await lit())[1] === 0; i++) await sleep(50);
  }
  for (let i = 0; i < 6; i++) {   // ein paar Runden: der Fehler zeigte sich als Absturz erst nach einiger Zeit
    assert.ok((await lit())[1] > 0, 'zweite Lampe bekommt weiter das Muster');
    assert.ok((await a.call('fixture.list')).result.length >= 3, 'Server antwortet');
    await sleep(150);
  }
  await a.call('function.stopAll');
  await a.call('function.delete', { id: mx.id }); await a.call('group.delete', { id: gg.id });
  for (const id of gp) await a.call('fixture.remove', { id });
});

await step('Eigene Gerätetypen: ändern (Lampen und Szenen ziehen mit), Modus umbenennen, Rückgängig, Standard geschützt, löschen', async () => {
  const qxf = (modes) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>LdcTest</Manufacturer>
 <Model>Par Edit</Model>
 <Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/>
 <Channel Name="Grün" Preset="IntensityGreen"/>
 <Channel Name="Blau" Preset="IntensityBlue"/>
 <Channel Name="Dimmer" Preset="IntensityMasterDimmer"/>
${modes.map(([name, chs]) => ` <Mode Name="${name}">\n${chs.map((c, i) => `  <Channel Number="${i}">${c}</Channel>`).join('\n')}\n </Mode>`).join('\n')}
</FixtureDefinition>
`;
  const M = 'LdcTest', MO = 'Par Edit';
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Par-Edit.qxf', xml: qxf([['4 Kanal', ['Rot', 'Grün', 'Blau', 'Dimmer']]]) })).result.stored);
  const fx = (await a.call('fixture.add', { manufacturer: M, model: MO, mode: '4 Kanal', name: 'Eigen', universe: 1, address: 480 })).result.fixtures[0];
  const sc = (await a.call('scene.create', { name: 'Eigen-Szene', values: [10, 20, 30, 40].map((v, c) => ({ fixture: fx.id, channel: c, value: v })) })).result;
  const vals = async () => (await a.call('scene.get', { id: sc.id })).result.values.filter((v) => v.fixture === fx.id).map((v) => [v.channel, v.value]);
  // Dimmer nach vorn, zweiter Modus dazu
  const v2 = qxf([['4 Kanal', ['Dimmer', 'Rot', 'Grün', 'Blau']], ['3 Kanal', ['Rot', 'Grün', 'Blau']]]);
  const dry = (await a.call('library.definition.update', { manufacturer: M, model: MO, xml: v2, dryRun: true })).result;
  assert.deepStrictEqual(dry.fixtures.map((f) => [f.id, f.mode, f.toMode]), [[fx.id, '4 Kanal', '4 Kanal']]);
  assert.deepStrictEqual(dry.missing, []);
  assert.deepStrictEqual(await vals(), [[0, 10], [1, 20], [2, 30], [3, 40]], 'Vorschau ändert nichts');
  const up = (await a.call('library.definition.update', { manufacturer: M, model: MO, xml: v2 })).result;
  assert.ok(up.updated && up.fixtures.includes(fx.id) && up.canUndo, JSON.stringify(up));
  assert.deepStrictEqual(await vals(), [[0, 40], [1, 10], [2, 20], [3, 30]], 'Werte wandern mit ihrem Kanal');
  assert.deepStrictEqual((await a.call('library.modes', { manufacturer: M, model: MO })).result.modes.map((m) => m.name), ['4 Kanal', '3 Kanal']);
  // Modus umbenennen: ohne Angabe fehlt er für die Lampe, mit „modes“ geht es
  const v3 = qxf([['Vier', ['Dimmer', 'Rot', 'Grün', 'Blau']]]);
  assert.deepStrictEqual((await a.call('library.definition.update', { manufacturer: M, model: MO, xml: v3, dryRun: true })).result.missing.map((x) => x.id), [fx.id]);
  assert.strictEqual((await a.call('library.definition.update', { manufacturer: M, model: MO, xml: v3 })).error.code, 'invalid');
  assert.ok((await a.call('library.definition.update', { manufacturer: M, model: MO, xml: v3, modes: { '4 Kanal': 'Vier' } })).result.updated);
  assert.strictEqual((await a.call('fixture.list')).result.find((f) => f.id === fx.id).mode, 'Vier');
  // Rückgängig: vorige Fassung
  assert.ok((await a.call('library.definition.undo', { manufacturer: M, model: MO, modes: {} })).error, 'ohne Modus-Zuordnung kein Rückgängig (Lampe steht auf „Vier“)');
  assert.ok((await a.call('library.definition.undo', { manufacturer: M, model: MO, modes: { Vier: '4 Kanal' } })).result.updated);
  assert.strictEqual((await a.call('fixture.list')).result.find((f) => f.id === fx.id).mode, '4 Kanal');
  assert.deepStrictEqual(await vals(), [[0, 40], [1, 10], [2, 20], [3, 30]], 'nach Rückgängig gleiche Werte');
  assert.strictEqual((await a.call('library.definition.undo', { manufacturer: M, model: MO })).error.code, 'invalid', 'nur einmal');
  // Hersteller/Modell ändern ist hier nicht erlaubt, kaputtes XML auch nicht
  assert.strictEqual((await a.call('library.definition.update', { manufacturer: M, model: MO, xml: v3.replace('Par Edit', 'Anders') })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.definition.update', { manufacturer: M, model: MO, xml: '<FixtureDefinition>' })).error.code, 'invalid');
  // Standard-Geräte sind geschützt
  const sys = (await a.call('library.search', { q: '', limit: 500 })).result.items.find((x) => !x.user);
  if (sys) assert.strictEqual((await a.call('library.definition.update', { ...sys, xml: v3 })).error.code, 'forbidden');
  // Server läuft stabil weiter, Lampe benutzbar
  assert.strictEqual((await a.call('fixture.list')).result.find((f) => f.id === fx.id).channels, 4);
  // löschen: nur, wenn keine Lampe ihn benutzt
  assert.strictEqual((await a.call('library.definition.delete', { manufacturer: M, model: MO })).error.code, 'invalid');
  await a.call('function.delete', { id: sc.id }); await a.call('fixture.remove', { id: fx.id });
  assert.ok((await a.call('library.definition.delete', { manufacturer: M, model: MO })).result.deleted);
  assert.ok(!(await a.call('library.search', { q: 'LdcTest' })).result.items.length, 'aus der Bibliothek entfernt');
});

await step('Eigenen Gerätetyp umbenennen: Lampen und Szenen bleiben, andere Projekte umgeschrieben (mit Version), Konflikt + Zusammenführen, Standard geschützt, Export', async () => {
  const qxf = (manu, model, modes) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>${manu}</Manufacturer>
 <Model>${model}</Model>
 <Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/>
 <Channel Name="Grün" Preset="IntensityGreen"/>
 <Channel Name="Blau" Preset="IntensityBlue"/>
 <Channel Name="Dimmer" Preset="IntensityMasterDimmer"/>
${modes.map(([name, chs]) => ` <Mode Name="${name}">\n${chs.map((c, i) => `  <Channel Number="${i}">${c}</Channel>`).join('\n')}\n </Mode>`).join('\n')}
</FixtureDefinition>
`;
  const M = 'LdcTest Thomann', MO = 'Bi-Color PAR WW/CW (00131472)', NM = 'LdcTest Eurolite', NMO = 'LED Theatre COB 200 WW/CW';
  const four = ['4 Kanal', ['Rot', 'Grün', 'Blau', 'Dimmer']];
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Thomann-BiColor.qxf', xml: qxf(M, MO, [four]) })).result.stored);
  const fx = (await a.call('fixture.add', { manufacturer: M, model: MO, mode: '4 Kanal', name: 'Bi-Color', universe: 1, address: 470 })).result.fixtures[0];
  const sc = (await a.call('scene.create', { name: 'Bi-Color-Szene', values: [11, 22, 33, 44].map((v, c) => ({ fixture: fx.id, channel: c, value: v })) })).result;
  const vals = async () => (await a.call('scene.get', { id: sc.id })).result.values.filter((v) => v.fixture === fx.id).map((v) => [v.channel, v.value]);
  const fxNow = async () => (await a.call('fixture.list')).result.find((f) => f.id === fx.id);
  // ein anderes gespeichertes Projekt, das den Typ benutzt
  const dir = (await a.call('project.files.list')).result.dir;
  const other = `${dir}/Umbenennen Andere.qxw`;
  writeFileRen(other, (await a.call('project.export')).result.xml);
  assert.ok(readFileRen(other, 'utf8').includes('<Model>Bi-Color PAR WW/CW (00131472)</Model>'));
  // Standard-Geräte sind geschützt, leere/ungültige Namen nicht erlaubt, Gast darf nicht
  const sys = (await a.call('library.search', { q: '', limit: 500 })).result.items.find((x) => !x.user);
  if (sys) assert.strictEqual((await a.call('library.definition.rename', { ...sys, newManufacturer: 'X', newModel: 'Y' })).error.code, 'forbidden');
  assert.strictEqual((await a.call('library.definition.rename', { manufacturer: M, model: MO, newManufacturer: M, newModel: '' })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.definition.rename', { manufacturer: M, model: MO, newManufacturer: M, newModel: '<b>' })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.definition.rename', { manufacturer: M, model: MO, newManufacturer: M, newModel: MO })).error.code, 'invalid', 'unverändert');
  // umbenennen
  const r = (await a.call('library.definition.rename', { manufacturer: M, model: MO, newManufacturer: NM, newModel: NMO, projects: true })).result;
  assert.ok(r.renamed && r.fixtures.includes(fx.id), JSON.stringify(r));
  assert.deepStrictEqual(r.projects.find((p) => p.name === 'Umbenennen Andere'), { name: 'Umbenennen Andere', fixtures: 1 });
  assert.ok(/^[A-Za-z0-9][A-Za-z0-9._ -]*\.qxf$/.test(r.filename) && !r.filename.includes('/'), r.filename);
  const f1 = await fxNow();
  assert.deepStrictEqual([f1.manufacturer, f1.model, f1.mode, f1.address, f1.channels], [NM, NMO, '4 Kanal', 470, 4]);
  assert.deepStrictEqual(await vals(), [[0, 11], [1, 22], [2, 33], [3, 44]], 'Szenenwerte unverändert');
  assert.strictEqual((await a.call('library.definition.get', { manufacturer: M, model: MO })).error.code, 'notfound', 'alter Name weg');
  const got = (await a.call('library.definition.get', { manufacturer: NM, model: NMO })).result;
  assert.ok(got.user && got.xml.includes(`<Model>${NMO}</Model>`) && got.xml.includes(`<Manufacturer>${NM}</Manufacturer>`));
  // anderes Projekt umgeschrieben, bisheriger Stand als Version
  const otherText = readFileRen(other, 'utf8');
  assert.ok(otherText.includes(`<Manufacturer>${NM}</Manufacturer>`) && otherText.includes(`<Model>${NMO}</Model>`) && !otherText.includes('00131472'));
  assert.strictEqual((await a.call('project.versions.list', { name: 'Umbenennen Andere' })).result.length, 1, 'Version behalten');
  // Export enthält die Definition unter dem neuen Namen
  const ex = (await a.call('project.export', { definitions: true })).result;
  assert.ok(ex.xml.includes(`Model="${NMO}"`) && ex.xml.includes(`Manufacturer="${NM}"`) && !ex.xml.includes('00131472'), 'Export');
  // Konflikt: Name gibt es schon
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Ohne-Modus.qxf', xml: qxf(NM, 'Ohne Modus', [['Anders', ['Dimmer']]]) })).result.stored);
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Ziel.qxf', xml: qxf(NM, 'Ziel Par', [['4 Kanal', ['Dimmer', 'Rot', 'Grün', 'Blau']]]) })).result.stored);
  const c1 = await a.call('library.definition.rename', { manufacturer: NM, model: NMO, newManufacturer: NM, newModel: 'ziel par' });
  assert.strictEqual(c1.error.code, 'conflict');
  assert.deepStrictEqual([c1.error.data.existing.model, c1.error.data.fixtures], ['Ziel Par', 1]);
  // zusammenführen: Modus fehlt → abgelehnt, nichts geändert
  const c2 = await a.call('library.definition.rename', { manufacturer: NM, model: NMO, newManufacturer: NM, newModel: 'Ohne Modus', merge: true });
  assert.strictEqual(c2.error.code, 'invalid');
  assert.match(c2.error.message, /4 Kanal/);
  assert.strictEqual((await fxNow()).model, NMO);
  // zusammenführen: Lampen auf den vorhandenen Typ (Werte wandern mit ihrem Kanal), alter Typ entfernt
  const mg = (await a.call('library.definition.rename', { manufacturer: NM, model: NMO, newManufacturer: NM, newModel: 'Ziel Par', merge: true, projects: true })).result;
  assert.ok(mg.merged && mg.fixtures.includes(fx.id), JSON.stringify(mg));
  assert.strictEqual((await fxNow()).model, 'Ziel Par');
  assert.deepStrictEqual(await vals(), [[0, 44], [1, 11], [2, 22], [3, 33]], 'Werte nach Kanal umgerechnet');
  assert.strictEqual((await a.call('library.definition.get', { manufacturer: NM, model: NMO })).error.code, 'notfound', 'alter Typ entfernt');
  assert.ok(readFileRen(other, 'utf8').includes('<Model>Ziel Par</Model>'));
  assert.strictEqual((await a.call('project.versions.list', { name: 'Umbenennen Andere' })).result.length >= 1, true);
  // aufräumen
  await a.call('function.delete', { id: sc.id }); await a.call('fixture.remove', { id: fx.id });
  for (const mo of ['Ziel Par', 'Ohne Modus']) assert.ok((await a.call('library.definition.delete', { manufacturer: NM, model: mo })).result.deleted);
  rmRen(other, { force: true }); rmRen(`${dir}/.versions/Umbenennen Andere`, { recursive: true, force: true });
  assert.ok(!existsRen(other));
});

await step('Projekt herunterladen/hochladen: eigene Geräte kommen mit (sonst würden die Lampen „Generic“)', async () => {
  const xmlDef = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>LdcTest</Manufacturer><Model>Par Export</Model><Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/><Channel Name="Grün" Preset="IntensityGreen"/><Channel Name="Blau" Preset="IntensityBlue"/>
 <Mode Name="3 Kanal"><Channel Number="0">Rot</Channel><Channel Number="1">Grün</Channel><Channel Number="2">Blau</Channel></Mode>
</FixtureDefinition>
`;
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Par-Export.qxf', xml: xmlDef })).result.stored);
  const fx = (await a.call('fixture.add', { manufacturer: 'LdcTest', model: 'Par Export', mode: '3 Kanal', name: 'Export-Par', universe: 1, address: 490 })).result.fixtures[0];
  const plain = (await a.call('project.export')).result;
  assert.ok(!plain.xml.includes('LightDeckFixtureDefs'), 'ohne Angabe nichts extra');
  const ex = (await a.call('project.export', { definitions: true })).result;
  assert.strictEqual(ex.definitions, 1);
  assert.ok(ex.xml.includes('<LightDeckFixtureDefs>') && ex.xml.includes('Model="Par Export"'));
  // auf einem „anderen Gerät“: Definition weg, Datei hochladen → Definition wieder da, Lampe ist kein Generic
  await a.call('fixture.remove', { id: fx.id });
  assert.ok((await a.call('library.definition.delete', { manufacturer: 'LdcTest', model: 'Par Export' })).result.deleted);
  const im = (await a.call('project.import', { xml: ex.xml })).result;
  assert.deepStrictEqual(im.installedDefinitions, ['LdcTest Par Export']);
  let back = null;
  for (let i = 0; i < 40 && !back; i++) { await sleep(150); back = (await a.call('fixture.list')).result.find((f) => f.name === 'Export-Par'); }
  assert.ok(back, 'Lampe nach dem Laden da');
  assert.deepStrictEqual([back.manufacturer, back.model, back.mode], ['LdcTest', 'Par Export', '3 Kanal']);
  // nochmal hochladen: Definition gibt es schon → bleibt, nichts doppelt
  assert.deepStrictEqual((await a.call('project.import', { xml: ex.xml })).result.installedDefinitions, []);
  await sleep(1500);
  assert.strictEqual((await a.call('project.info')).result.loadErrors, '', 'keine Meldungen beim Laden');
  // Gerätetyp gibt es hier schon, aber der Modus heißt anders („3 Kanäle“ statt „3 Kanal“, gleiche Kanäle) → Lampen trotzdem richtig
  const back2 = (await a.call('fixture.list')).result.find((f) => f.name === 'Export-Par');
  await a.call('fixture.remove', { id: back2.id });
  assert.ok((await a.call('library.definition.update', { manufacturer: 'LdcTest', model: 'Par Export', xml: xmlDef.replace('<Mode Name="3 Kanal">', '<Mode Name="3 Kanäle">') })).result.updated);
  const im2 = (await a.call('project.import', { xml: ex.xml })).result;
  assert.ok(im2.modeNotes.some((x) => /„3 Kanal“ heißt hier „3 Kanäle“/.test(x)), JSON.stringify(im2));
  let back3 = null;
  for (let i = 0; i < 40 && !back3; i++) { await sleep(150); back3 = (await a.call('fixture.list')).result.find((f) => f.name === 'Export-Par'); }
  assert.deepStrictEqual([back3.model, back3.mode], ['Par Export', '3 Kanäle'], 'nicht Generic');
  // ohne gleichwertigen Modus: Hinweis, und QLC+ meldet es beim Laden
  const bad = ex.xml.replace('<Mode>3 Kanal</Mode>', '<Mode>Gibts nicht</Mode>');
  const im3 = (await a.call('project.import', { xml: bad })).result;
  assert.ok(im3.modeNotes.some((x) => /„Gibts nicht“ gibt es hier nicht/.test(x)), JSON.stringify(im3));
  await sleep(1500);
  assert.match((await a.call('project.info')).result.loadErrors, /Gibts nicht/);
  // andere Kanäle: Modus aus der Datei wird zum eigenen Gerät dazugelegt (vorhandene Modi bleiben)
  const def2 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>LdcTest</Manufacturer><Model>Par Export</Model><Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/><Channel Name="Weiß" Preset="IntensityWhite"/>
 <Mode Name="2 Kanal"><Channel Number="0">Rot</Channel><Channel Number="1">Weiß</Channel></Mode>
</FixtureDefinition>
`;
  const b64 = Buffer.from(def2, 'utf8').toString('base64');
  const x4 = ex.xml.replace(/(<Definition [^>]*>)[^<]*(<\/Definition>)/, `$1${b64}$2`).replace('<Mode>3 Kanal</Mode>', '<Mode>2 Kanal</Mode>').replace(/(<Name>Export-Par<\/Name>[\s\S]*?<Channels>)3(<\/Channels>)/, '$12$2');
  const im4 = (await a.call('project.import', { xml: x4 })).result;
  assert.ok(im4.modeNotes.some((x) => /„2 Kanal“ aus der Datei zum eigenen Gerät dazugelegt/.test(x)), JSON.stringify(im4));
  let back4 = null;
  for (let i = 0; i < 40 && !back4; i++) { await sleep(150); back4 = (await a.call('fixture.list')).result.find((f) => f.name === 'Export-Par' && f.mode === '2 Kanal'); }
  assert.ok(back4 && back4.model === 'Par Export' && back4.channels === 2, 'Lampe mit neuem Modus');
  assert.deepStrictEqual((await a.call('library.modes', { manufacturer: 'LdcTest', model: 'Par Export' })).result.modes.map((m) => m.name), ['3 Kanäle', '2 Kanal'], 'alter Modus bleibt, neuer dazu');
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Projekt zusammenführen: Vorschau, Abhängigkeiten, neue IDs/Adressen, Namen, gleiche Lampen, Rückgängig, eigene Gerätetypen', async () => {
  // Quelle bauen: Testprojekt + Spot + Gruppe + Palette + Chaser, dann exportieren
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const spot = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Spot', universe: 1, address: 10, channels: 2 })).result.fixtures[0];
  const grp = (await a.call('group.create', { name: 'Alle', fixtures: [0, spot.id] })).result;
  const pal = (await a.call('palette.create', { type: 'Color', name: 'Warm', values: ['#ff8000'] })).result;
  const gruen = (await a.call('scene.create', { name: 'Spot hell', values: [{ fixture: spot.id, channel: 0, value: 200 }] })).result;
  const lauf = (await a.call('chaser.create', { name: 'Lauf', steps: [{ function: 0, hold: 1000 }, { function: gruen.id, hold: 1000 }] })).result;
  await a.call('scene.create', { name: 'Nicht gewählt', values: [{ fixture: 0, channel: 2, value: 9 }] });
  const koll = (await a.call('collection.create', { name: 'Koll', functions: [gruen.id, lauf.id] })).result;
  const skript = (await a.call('script.create', { name: 'Skript', text: `Engine.startFunction(${gruen.id});\nEngine.setFixture(${spot.id}, 0, 100);` })).result;
  const seq = (await a.call('sequence.create', { name: 'Seq', fixtures: [spot.id] })).result;
  await a.call('chaser.steps.set', { id: seq.id, steps: [{ values: [[spot.id, 0, 77], [spot.id, 1, 0]] }] });
  const src = (await a.call('project.export')).result.xml;

  // Ziel: das kleine Testprojekt (Lampe auf DMX 1–3, Szenen „Rot“/„Blau“)
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  assert.strictEqual((await a.call('project.merge.preview', { xml: 'kein projekt' })).error.code, 'invalid');
  const g = client(); await g.open;
  assert.strictEqual((await g.call('project.merge.preview', { xml: src })).error.code, 'forbidden', 'Gast darf nicht');
  g.ws.close();
  const pv = (await a.call('project.merge.preview', { xml: src })).result;
  assert.deepStrictEqual(pv.fixtures.map((f) => [f.id, f.name, f.universe, f.address, f.channels, f.known]), [[0, 'Lampe', 1, 1, 3, true], [spot.id, 'Spot', 1, 10, 2, true]]);
  assert.strictEqual(pv.fixtures[0].match, 0, 'gleiche Lampe im Ziel erkannt');
  assert.deepStrictEqual(pv.groups.map((x) => [x.name, x.fixtures]), [['Alle', [0, spot.id]]]);
  assert.deepStrictEqual(pv.palettes.map((x) => [x.name, x.type]), [['Warm', 'Color']]);
  const pl = pv.functions.find((f) => f.id === lauf.id);
  assert.deepStrictEqual([pl.type, pl.uses], ['Chaser', [0, gruen.id]], JSON.stringify(pl));
  assert.deepStrictEqual(pv.functions.find((f) => f.id === gruen.id).fixtures, [spot.id]);
  assert.strictEqual((await a.call('project.info')).result.functions, 2, 'Vorschau ändert nichts');

  // nur den Chaser wählen → Szenen und Lampen kommen automatisch mit
  assert.strictEqual((await a.call('project.merge', { xml: src })).error.code, 'invalid', 'nichts gewählt');
  const m = (await a.call('project.merge', { xml: src, functions: [lauf.id] })).result;
  assert.deepStrictEqual(m.autoAdded.functions.sort(), [0, gruen.id].sort(), JSON.stringify(m.autoAdded));
  assert.deepStrictEqual(m.autoAdded.fixtures.sort(), [0, spot.id].sort());
  assert.ok(m.notes.some((n) => /automatisch mit übernommen/.test(n)), JSON.stringify(m.notes));
  const fxl = (await a.call('fixture.list')).result;
  assert.strictEqual(fxl.length, 3);
  // keine Überschneidung der Adressen
  const used = new Set();
  for (const f of fxl) for (let c = 0; c < f.channels; c++) { const k = f.universe * 1000 + f.address + c; assert.ok(!used.has(k), 'Adresse doppelt: ' + f.name); used.add(k); }
  const lampe2 = m.fixtures.find((x) => x.from === 0);
  assert.ok(lampe2.to !== 0 && lampe2.name === 'Lampe (2)' && !lampe2.reused, JSON.stringify(lampe2));
  assert.strictEqual(m.fixtures.find((x) => x.from === spot.id).address, 10, 'freie alte Adresse bleibt');
  const rot2 = m.functions.find((x) => x.from === 0), spot2 = m.functions.find((x) => x.from === gruen.id), lauf2 = m.functions.find((x) => x.from === lauf.id);
  assert.strictEqual(rot2.name, 'Rot (2)', 'Name doppelt → (2)');
  assert.ok(rot2.to !== 0 && spot2 && lauf2.name === 'Lauf');
  const rotScene = (await a.call('scene.get', { id: rot2.to })).result;
  assert.deepStrictEqual([...new Set(rotScene.values.map((v) => v.fixture))], [lampe2.to], 'Szene zeigt auf die neue Lampe');
  assert.deepStrictEqual(rotScene.values.map((v) => v.value), [255, 0, 0]);
  assert.deepStrictEqual((await a.call('cue.get', { id: lauf2.to })).result.steps.map((s) => s.function), [rot2.to, spot2.to], 'Chaser-Schritte auf neue Szenen');
  assert.strictEqual((await a.call('function.list')).result.length, 5, 'nicht gewählte Szene fehlt');

  // Gruppe + Palette, gleiche Lampen weiterbenutzen; danach rückgängig
  const m2 = (await a.call('project.merge', { xml: src, groups: [grp.id], palettes: [pal.id], matchExisting: true })).result;
  assert.ok(m2.fixtures.every((x) => x.reused), JSON.stringify(m2.fixtures));
  assert.deepStrictEqual(m2.fixtures.map((x) => [x.from, x.to]).sort(), [[0, 0], [spot.id, m.fixtures.find((x) => x.from === spot.id).to]].sort());
  const g2 = (await a.call('group.list')).result.find((x) => x.id === m2.groups[0].to);
  assert.ok(g2 && g2.name === 'Alle' && g2.fixtures.length === 2, JSON.stringify(g2));
  assert.ok((await a.call('palette.list')).result.some((p) => p.name === 'Warm'));
  assert.strictEqual((await a.call('fixture.list')).result.length, 3, 'keine neuen Lampen');
  await a.call('project.undo'); await sleep(400);
  assert.ok(!(await a.call('group.list')).result.some((x) => x.name === 'Alle'), 'Gruppe rückgängig');
  assert.ok(!(await a.call('palette.list')).result.some((p) => p.name === 'Warm'), 'Palette rückgängig');
  await a.call('project.undo'); await sleep(400);
  assert.strictEqual((await a.call('fixture.list')).result.length, 1, 'erstes Zusammenführen rückgängig (Lampen)');
  assert.strictEqual((await a.call('function.list')).result.length, 2, 'erstes Zusammenführen rückgängig (Funktionen)');

  // Sammlung, Skript (JavaScript mit IDs) und Sequenz (Werte je Schritt, Szene dahinter)
  const m4 = (await a.call('project.merge', { xml: src, functions: [koll.id, skript.id, seq.id] })).result;
  const to = (id) => m4.functions.find((x) => x.from === id).to;
  const spotTo = m4.fixtures.find((x) => x.from === spot.id).to;
  assert.deepStrictEqual((await a.call('collection.get', { id: to(koll.id) })).result.functions, [to(gruen.id), to(lauf.id)]);
  assert.strictEqual((await a.call('script.get', { id: to(skript.id) })).result.text.trimEnd(), `Engine.startFunction(${to(gruen.id)});\nEngine.setFixture(${spotTo}, 0, 100);`);
  const seq2 = (await a.call('cue.get', { id: to(seq.id) })).result;
  assert.deepStrictEqual(seq2.steps[0].values, [[spotTo, 0, 77], [spotTo, 1, 0]], JSON.stringify(seq2.steps));
  assert.ok(m4.functions.some((x) => x.from === seq.scene), 'Szene hinter der Sequenz mitgenommen');
  await a.call('project.undo'); await sleep(400);

  // eigener Gerätetyp in der Datei (project.export mit definitions): fehlt hier → wird installiert, Lampe ist kein Generic
  const def = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>LdcTest</Manufacturer><Model>Merge Par</Model><Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/><Channel Name="Grün" Preset="IntensityGreen"/>
 <Mode Name="2 Kanal"><Channel Number="0">Rot</Channel><Channel Number="1">Grün</Channel></Mode>
</FixtureDefinition>
`;
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Merge-Par.qxf', xml: def })).result.stored);
  const mp = (await a.call('fixture.add', { manufacturer: 'LdcTest', model: 'Merge Par', mode: '2 Kanal', name: 'Merge-Par', universe: 1, address: 100 })).result.fixtures[0];
  const ex = (await a.call('project.export', { definitions: true })).result.xml;
  await a.call('fixture.remove', { id: mp.id });
  assert.ok((await a.call('library.definition.delete', { manufacturer: 'LdcTest', model: 'Merge Par' })).result.deleted);
  const pv2 = (await a.call('project.merge.preview', { xml: ex })).result.fixtures.find((f) => f.name === 'Merge-Par');
  assert.ok(pv2.known && pv2.embedded && pv2.model === 'Merge Par', JSON.stringify(pv2));
  const m3 = (await a.call('project.merge', { xml: ex, fixtures: [pv2.id] })).result;
  assert.deepStrictEqual(m3.installedDefinitions, ['LdcTest Merge Par']);
  const back = (await a.call('fixture.list')).result.find((f) => f.id === m3.fixtures[0].to);
  assert.deepStrictEqual([back.manufacturer, back.model, back.mode, back.name], ['LdcTest', 'Merge Par', '2 Kanal', 'Merge-Par']);
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Lied weitergeben: project.export.subset (nur Gebrauchtes) → project.merge mit Zuordnung (fixtureMap), gleiche Gruppen, IDs umgeschrieben', async () => {
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const spot = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Spot', universe: 1, address: 20, channels: 2 })).result.fixtures[0];
  const grp = (await a.call('group.create', { name: 'Bühne', fixtures: [0, spot.id] })).result;
  const base = (await a.call('scene.create', { name: 'Lied-X (Basis)', values: [{ fixture: 0, channel: 0, value: 100 }], autoLayouts: false })).result;
  const part = (await a.call('scene.create', { name: 'Lied-X › Refrain', values: [{ fixture: spot.id, channel: 0, value: 222 }], autoLayouts: false })).result;
  const ch = (await a.call('chaser.create', { name: 'Lied: Lied-X', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] })).result;
  await a.call('scene.create', { name: 'Fremd', values: [{ fixture: 0, channel: 2, value: 9 }] });
  assert.strictEqual((await a.call('project.export.subset', {})).error.code, 'invalid', 'nichts gewählt');
  const ex = (await a.call('project.export.subset', { functions: [ch.id], groups: [grp.id] })).result;
  assert.strictEqual(ex.format, 'qxw');
  assert.deepStrictEqual(ex.functions, [base.id, part.id, ch.id].sort((x, y) => x - y), 'Chaser + Szenen');
  assert.deepStrictEqual(ex.fixtures, [0, spot.id]);
  assert.ok(!ex.xml.includes('Fremd') && ex.xml.includes('<Workspace') && ex.xml.includes('Bühne'), 'nur Gebrauchtes');
  const g = client(); await g.open;   // wie project.export: auch Gäste dürfen exportieren
  assert.ok((await g.call('project.export.subset', { functions: [ch.id] })).result.xml.includes('Lied: Lied-X'));
  g.ws.close();

  // Ziel: Testprojekt mit „Lampe“ (gleicher Typ wie in der Datei) – Spot fehlt
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const pv = (await a.call('project.merge.preview', { xml: ex.xml })).result;
  const pl = pv.fixtures.find((f) => f.name === 'Lampe'), ps = pv.fixtures.find((f) => f.name === 'Spot');
  assert.deepStrictEqual(pl.candidates.map((c) => c.id), [0], 'gleicher Typ im Ziel');
  assert.strictEqual(pl.free, false, 'alte Adresse belegt');
  assert.strictEqual(ps.free, true);
  assert.ok(pl.inLibrary && ps.inLibrary);
  assert.strictEqual(pv.functions.length, 3);
  // ohne Zuordnung: alles neu
  const all = { xml: ex.xml, functions: pv.functions.map((f) => f.id), groups: pv.groups.map((x) => x.id), fixtures: pv.fixtures.map((f) => f.id), reuseGroups: true };
  const m1 = (await a.call('project.merge', all)).result;
  assert.ok(m1.fixtures.every((x) => !x.reused) && m1.fixtures.length === 2, JSON.stringify(m1.fixtures));
  assert.strictEqual((await a.call('fixture.list')).result.length, 3);
  await a.call('project.undo'); await sleep(400);
  assert.strictEqual((await a.call('fixture.list')).result.length, 1, 'rückgängig');
  // „Lampe“ der vorhandenen Lampe zuordnen, Spot neu
  const m = (await a.call('project.merge', { ...all, fixtureMap: { [pl.id]: 0 } })).result;
  const fxTo = Object.fromEntries(m.fixtures.map((x) => [x.from, x]));
  assert.ok(fxTo[pl.id].reused && fxTo[pl.id].to === 0, JSON.stringify(m.fixtures));
  assert.ok(!fxTo[ps.id].reused && fxTo[ps.id].address === 20);
  const fnTo = Object.fromEntries(m.functions.map((x) => [x.from, x.to]));
  assert.deepStrictEqual((await a.call('scene.get', { id: fnTo[base.id] })).result.values.map((v) => [v.fixture, v.channel, v.value]), [[0, 0, 100]]);
  assert.deepStrictEqual((await a.call('scene.get', { id: fnTo[part.id] })).result.values.map((v) => [v.fixture, v.value]), [[fxTo[ps.id].to, 222]]);
  assert.deepStrictEqual((await a.call('cue.get', { id: fnTo[ch.id] })).result.steps.map((x) => x.function), [fnTo[base.id], fnTo[part.id]]);
  const gTo = m.groups[0];
  assert.ok(!gTo.reused && (await a.call('group.list')).result.find((x) => x.id === gTo.to).fixtures.length === 2);
  // nochmal übernehmen: Gruppe gleich → weiterbenutzt (reuseGroups), Lampen über matchExisting
  const m2 = (await a.call('project.merge', { ...all, matchExisting: true })).result;
  assert.ok(m2.groups[0].reused && m2.groups[0].to === gTo.to, JSON.stringify(m2.groups));
  assert.ok(m2.fixtures.every((x) => x.reused));
  assert.ok(m2.functions.find((x) => x.from === ch.id).name === 'Lied: Lied-X (2)');
  // „Übernahme zurücknehmen“ trifft genau diesen Schritt (undoGroup): ändert ein anderes Gerät inzwischen etwas, wird abgelehnt
  assert.ok(m2.undoable && Number.isInteger(m2.undoGroup) && m2.undoGroup > 0 && m2.undoGroup !== m.undoGroup, JSON.stringify([m.undoGroup, m2.undoGroup]));
  const other = client({ Cookie: adminCookie }); await other.open;
  const ch2 = m2.functions.find((x) => x.from === ch.id).to;
  await sleep(300);
  await other.call('function.rename', { id: 0, name: 'Rot (anderes Gerät)' }); await sleep(400);
  const refused = await a.call('project.undo', { group: m2.undoGroup });
  assert.strictEqual(refused.error?.code, 'conflict', 'fremder Schritt dazwischen: ' + JSON.stringify(refused));
  await sleep(300);
  const fl = (await a.call('function.list')).result;
  assert.ok(fl.some((f) => f.id === ch2) && fl.find((f) => f.id === 0).name === 'Rot (anderes Gerät)', 'nichts zurückgenommen');
  assert.strictEqual((await a.call('project.undo', { group: 'x' })).error.code, 'invalid');
  // das andere Gerät nimmt seins zurück → jetzt ist die Übernahme wieder der letzte Schritt
  await other.call('project.undo'); await sleep(400);
  other.ws.close();
  assert.strictEqual((await a.call('function.list')).result.find((f) => f.id === 0).name, 'Rot');
  assert.ok((await a.call('project.undo', { group: m2.undoGroup })).result.ok); await sleep(400);
  assert.ok(!(await a.call('function.list')).result.some((f) => f.id === ch2), 'Übernahme zurückgenommen');
  // danach ist die frühere Übernahme (m) der letzte Schritt; ein zweites Mal geht nicht (schon zurückgenommen)
  assert.ok((await a.call('project.undo', { group: m.undoGroup })).result.ok, 'm ist jetzt der letzte Schritt'); await sleep(400);
  assert.strictEqual((await a.call('project.undo', { group: m.undoGroup })).error.code, 'conflict', 'schon zurückgenommen');
  assert.strictEqual((await a.call('function.list')).result.length, 2, 'alles rückgängig');
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Lied erneut importieren (gleiches Projekt): reuseFunctions benutzt gleiche Funktionen weiter (Vorschau „reuse“), reuseAvoid, geänderter Inhalt → neu', async () => {
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const spot = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Spot', universe: 1, address: 20, channels: 2 })).result.fixtures[0];
  const grp = (await a.call('group.create', { name: 'Bühne', fixtures: [0, spot.id] })).result;
  const base = (await a.call('scene.create', { name: 'Lied-R (Basis)', values: [{ fixture: 0, channel: 0, value: 100 }, { fixture: spot.id, channel: 1, value: 50 }], autoLayouts: false })).result;
  const part = (await a.call('scene.create', { name: 'Lied-R › Refrain', values: [{ fixture: spot.id, channel: 0, value: 222 }], autoLayouts: false })).result;
  const ch = (await a.call('chaser.create', { name: 'Lied: Lied-R', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] })).result;
  const ex = (await a.call('project.export.subset', { functions: [ch.id], groups: [grp.id] })).result;
  const fixtureMap = { 0: 0, [spot.id]: spot.id };
  const reuseOf = (pv) => Object.fromEntries(pv.functions.map((f) => [f.name, f.reuse]));
  // ohne reuseFunctions: keine Angabe
  assert.ok((await a.call('project.merge.preview', { xml: ex.xml })).result.functions.every((f) => f.reuse === null), 'ohne Wunsch nichts');
  // alles gleich (Lampen zugeordnet): jede Funktion würde die vorhandene benutzen
  let pv = (await a.call('project.merge.preview', { xml: ex.xml, fixtureMap, reuseGroups: true, reuseFunctions: true })).result;
  assert.deepStrictEqual(reuseOf(pv), { 'Lied-R (Basis)': base.id, 'Lied-R › Refrain': part.id, 'Lied: Lied-R': ch.id }, JSON.stringify(pv.functions));
  // Spot neu angelegt → Szenen mit Spot sind nicht gleich, der Ablauf auch nicht
  pv = (await a.call('project.merge.preview', { xml: ex.xml, fixtureMap: { 0: 0 }, reuseGroups: true, reuseFunctions: true })).result;
  assert.deepStrictEqual(reuseOf(pv), { 'Lied-R (Basis)': null, 'Lied-R › Refrain': null, 'Lied: Lied-R': null });
  // reuseAvoid: Teil-Szene gehört einem anderen Lied → neu, der Ablauf damit auch; Basis weiter benutzt
  pv = (await a.call('project.merge.preview', { xml: ex.xml, fixtureMap, reuseGroups: true, reuseFunctions: true, reuseAvoid: [part.id] })).result;
  assert.deepStrictEqual(reuseOf(pv), { 'Lied-R (Basis)': base.id, 'Lied-R › Refrain': null, 'Lied: Lied-R': null });
  // übernehmen: nur Basis und Teil-Szene dürfen weiterbenutzt werden, der Ablauf kommt neu (zeigt auf die vorhandenen Szenen)
  const nBefore = (await a.call('function.list')).result.length;
  const m = (await a.call('project.merge', { xml: ex.xml, functions: pv.functions.map((f) => f.id), groups: pv.groups.map((x) => x.id), fixtures: pv.fixtures.map((f) => f.id),
    fixtureMap, reuseGroups: true, reuseFunctions: [base.id, part.id] })).result;
  const to = Object.fromEntries(m.functions.map((x) => [x.from, x]));
  assert.ok(to[base.id].reused && to[base.id].to === base.id && to[part.id].reused && to[part.id].to === part.id, JSON.stringify(m.functions));
  assert.ok(!to[ch.id].reused && to[ch.id].name === 'Lied: Lied-R (2)');
  assert.deepStrictEqual((await a.call('cue.get', { id: to[ch.id].to })).result.steps.map((x) => x.function), [base.id, part.id], 'neuer Ablauf zeigt auf die vorhandenen Szenen');
  assert.strictEqual((await a.call('function.list')).result.length, nBefore + 1, 'nur der Ablauf kam dazu');
  assert.ok(m.groups[0].reused && m.fixtures.every((x) => x.reused));
  await a.call('project.undo'); await sleep(400);
  assert.strictEqual((await a.call('function.list')).result.length, nBefore, 'rückgängig nimmt nur Neues zurück');
  assert.ok((await a.call('scene.get', { id: base.id })).result, 'weiterbenutzte Basis bleibt');
  // Inhalt geändert → nicht mehr gleich
  await a.call('scene.values.set', { id: base.id, values: [{ fixture: 0, channel: 0, value: 101 }] });
  pv = (await a.call('project.merge.preview', { xml: ex.xml, fixtureMap, reuseGroups: true, reuseFunctions: true })).result;
  assert.deepStrictEqual(reuseOf(pv), { 'Lied-R (Basis)': null, 'Lied-R › Refrain': part.id, 'Lied: Lied-R': null });
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Teil-Import: Lieder → Szenen → Lampen, Pläne, Layout-Kacheln, Kanalgruppen, Raum, Licht nach Musik, Namenskonflikte, Vorrat, Zurücknehmen', async () => {
  // Quelle: Testprojekt + Spot, Gruppe, Kanalgruppe, Lied (Basis, Teil-Szene, Lied-Ablauf), Plan, Layout, Raum, Licht nach Musik
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const spot = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Spot', universe: 1, address: 30, channels: 2 })).result.fixtures[0];
  const grp = (await a.call('group.create', { name: 'Bühne', fixtures: [0, spot.id] })).result;
  const cg = (await a.call('chgroup.create', { name: 'Spot-Kanal', channels: [{ fixture: spot.id, channel: 1 }] })).result;
  const base = (await a.call('scene.create', { name: 'Lied X (Basis)', values: [{ fixture: 0, channel: 0, value: 100 }], autoLayouts: false })).result;
  const part = (await a.call('scene.create', { name: 'Lied X › Strophe', values: [{ fixture: spot.id, channel: 0, value: 222 }], autoLayouts: false })).result;
  const ch = (await a.call('chaser.create', { name: 'Lied: Lied X', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] })).result;
  const planCh = (await a.call('chaser.create', { name: 'Sonntag', steps: [{ function: ch.id, hold: null }] })).result;
  await a.call('scene.values.set', { id: 0, values: [{ fixture: 0, channel: 0, value: 128 }] });   // „Rot“ der Datei weicht ab (für „ersetzen“)
  const song = { id: 'sX', title: 'Lied X', base: base.id, chaser: ch.id, parts: [{ id: 'p1', kind: 'verse', name: 'Strophe', color: '#ff0000', scene: part.id, coll: null, effects: [9999],
    changes: { colors: [{ group: grp.id, color: '#ff0000' }], energies: [{ fixtures: [spot.id, 4711], level: 50 }] } }], order: ['p1', 'gibtsnicht'] };
  const extra = {
    songs: [song],
    servicePlans: [{ id: 'plX', name: 'Sonntag', chaser: planCh.id, rows: [{ title: 'Lied X', type: 'song', mood: ch.id }] }],
    layouts: [{ id: 'lyX', name: 'Bühne', pages: [{ id: 'pg1', name: 'S1', items: [{ id: 'i1', type: 'fn', fn: '1' }, { id: 'i2', type: 'fader', kind: 'channels', chgroup: cg.id, fn: '', fixtures: [], groups: [] },
      { id: 'i3', type: 'fader', kind: 'level', fn: '', fixtures: [String(spot.id)], groups: [String(grp.id)] }, { id: 'i4', type: 'solo', fns: ['0', '1', '-1', '1e3', '99999999999'] }] }] }],
    simulator: { venue: { width: 10, depth: 8, height: 5, objects: [{ id: 'ob1', type: 'box', name: 'Altar', x: 0, y: 0, z: 2, w: 1, d: 1, h: 1, color: '#fff' }] }, fixtures: { [spot.id]: { x: 1.5, y: 2, z: 3 } } },
    audioTriggers: { enabled: true, bands: 4, bars: [{ bar: 1, function: 1, action: 'trigger', min: 100, max: 200 }] },
    fnNotes: { [part.id]: 'Notiz zur Strophe' },
  };
  for (const [key, value] of Object.entries(extra)) assert.ok((await a.call('project.extra.set', { key, value })).result, key);
  const src = (await a.call('project.export')).result.xml;
  assert.ok(src.includes('<LightDeck') && src.includes('Notiz zur Strophe'), 'LightDeck-Abschnitt im Export');

  // Ziel: Testprojekt (Lampe 0 auf DMX 1–3, „Rot“ 0, „Blau“ 1) mit einem Layout „Bühne“ (Namenskonflikt) und einem Lied gleicher ID
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  await a.call('project.extra.set', { key: 'layouts', value: [{ id: 'lyX', name: 'Bühne', pages: [{ id: 'p', name: 'S', items: [] }] }] });
  await a.call('project.extra.set', { key: 'songs', value: [{ id: 'sX', title: 'Anderes Lied', base: null, chaser: null, parts: [], order: [] }] });
  const pv = (await a.call('project.merge.preview', { xml: src })).result;
  const ps = pv.extra.songs[0];
  assert.deepStrictEqual([ps.id, ps.name, ps.clash], ['sX', 'Lied X', null], JSON.stringify(ps));
  assert.deepStrictEqual(ps.functions.sort((x, y) => x - y), [base.id, part.id, ch.id, 9999].sort((x, y) => x - y));
  assert.deepStrictEqual([ps.groups, ps.fixtures], [[grp.id], [spot.id, 4711]]);
  const pl = pv.extra.layouts[0];
  assert.ok(pl.clash === 'lyX' && pl.chgroups[0] === cg.id && pl.functions.includes(1) && pl.fixtures.includes(spot.id), JSON.stringify(pl));
  assert.deepStrictEqual(pv.extra.plans[0].songs, ['sX'], 'Plan bringt das Lied mit');
  assert.deepStrictEqual(pv.extra.room.map((x) => [x.id, x.name]), [['ob1', 'Altar']]);
  assert.deepStrictEqual(pv.extra.audioTriggers.map((x) => [x.id, x.functions]), [['b0', [1]]]);
  assert.deepStrictEqual(pv.channelGroups.map((x) => [x.name, x.fixtures]), [['Spot-Kanal', [spot.id]]]);
  const blauPv = pv.functions.find((f) => f.id === 1);
  assert.ok(blauPv.clash && blauPv.clash.id === 1 && blauPv.clash.sameType && blauPv.clash.replace, JSON.stringify(blauPv.clash));
  assert.strictEqual(pv.functions.find((f) => f.id === ch.id).clash, null);
  assert.strictEqual(pv.fixtures.find((f) => f.id === 0).free, false);

  // nur Plan + Layout wählen; „Blau“ vorhandene benutzen, Layout umbenennen, Spot in den Vorrat
  const nFn = (await a.call('function.list')).result.length;
  const m = (await a.call('project.merge', { xml: src, extra: { plans: ['plX'], layouts: ['lyX'], room: ['ob1'], audioTriggers: ['b0'] },
    names: { functions: { 1: 'existing' }, layouts: { lyX: 'rename' } }, addressing: { [spot.id]: 'pool' } })).result;
  assert.deepStrictEqual(m.autoAdded.songs, ['sX'], JSON.stringify(m.autoAdded));
  const fnTo = Object.fromEntries(m.functions.map((x) => [x.from, x]));
  assert.ok(fnTo[1].reused && fnTo[1].to === 1 && fnTo[1].mode === 'existing', 'Blau: vorhandene benutzt');
  for (const id of [base.id, part.id, ch.id, planCh.id]) assert.ok(fnTo[id] && !fnTo[id].reused, 'neu: ' + id);
  assert.ok(fnTo[0] && !fnTo[0].reused && fnTo[0].name === 'Rot (2)', 'Rot (aus der Solo-Kachel) neu als „Rot (2)“');
  assert.strictEqual((await a.call('function.list')).result.length, nFn + 5, 'Basis, Teil, Lied-Ablauf, Plan-Ablauf, Rot (2) neu – Blau nicht doppelt');
  const fxTo = Object.fromEntries(m.fixtures.map((x) => [x.from, x]));
  assert.ok(fxTo[spot.id].pool, 'Spot im Vorrat: ' + JSON.stringify(fxTo[spot.id]));
  assert.ok(fxTo[0].to !== 0 && !fxTo[0].pool, 'Lampe: neue Adresse');
  const info = (await a.call('project.info')).result;
  assert.ok(info.pool && fxTo[spot.id].universe === info.pool, 'Vorrat angelegt');
  const grpTo = m.groups[0].to, cgTo = m.channelGroups[0].to;
  assert.deepStrictEqual((await a.call('chgroup.list')).result.find((g) => g.id === cgTo).channels.map((c) => [c.fixture, c.channel]), [[fxTo[spot.id].to, 1]]);
  // Lied: alle Verweise umgeschrieben, Lied-ID frei gemacht
  const songs = (await a.call('project.extra.get', { key: 'songs' })).result.value;
  const ns = songs.find((s) => s.title === 'Lied X');
  assert.ok(ns && ns.id !== 'sX', 'neue Lied-ID: ' + JSON.stringify(songs.map((s) => s.id)));
  assert.deepStrictEqual([ns.base, ns.chaser, ns.parts[0].scene, ns.parts[0].effects], [fnTo[base.id].to, fnTo[ch.id].to, fnTo[part.id].to, []]);
  assert.deepStrictEqual(ns.parts[0].changes.colors, [{ group: grpTo, color: '#ff0000' }]);
  assert.deepStrictEqual(ns.parts[0].changes.energies[0].fixtures, [fxTo[spot.id].to], 'unbekannte Lampe fällt weg');
  assert.deepStrictEqual(ns.order, ['p1']);
  assert.deepStrictEqual((await a.call('scene.get', { id: fnTo[part.id].to })).result.values.map((v) => [v.fixture, v.value]), [[fxTo[spot.id].to, 222]], 'Lied → Szene → Lampe');
  const plan = (await a.call('project.extra.get', { key: 'servicePlans' })).result.value[0];
  assert.deepStrictEqual([plan.name, plan.chaser, plan.rows[0].mood], ['Sonntag', fnTo[planCh.id].to, fnTo[ch.id].to]);
  // Layout: umbenannt, neue ID, Kacheln zeigen auf das Übernommene
  const lys = (await a.call('project.extra.get', { key: 'layouts' })).result.value;
  const ly = lys.find((l) => l.name === 'Bühne (2)');
  assert.ok(ly && ly.id !== 'lyX' && lys.length === 2, JSON.stringify(lys.map((l) => [l.id, l.name])));
  const items = Object.fromEntries(ly.pages[0].items.map((it) => [it.id, it]));
  assert.strictEqual(items.i1.fn, '1', 'Kachel auf vorhandenes „Blau“');
  assert.strictEqual(items.i2.chgroup, cgTo);
  assert.deepStrictEqual([items.i3.fixtures, items.i3.groups], [[String(fxTo[spot.id].to)], [String(grpTo)]]);
  assert.deepStrictEqual(items.i4.fns, [String(fnTo[0].to), '1'], 'ungültige IDs fallen weg');
  // Raum, Positionen, Licht nach Musik, Notizen
  const sim = (await a.call('project.extra.get', { key: 'simulator' })).result.value;
  assert.deepStrictEqual(sim.venue.objects.map((o) => o.name), ['Altar']);
  assert.deepStrictEqual(sim.fixtures[String(fxTo[spot.id].to)], { x: 1.5, y: 2, z: 3 }, 'Raum-Position der neuen Lampe');
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'audioTriggers' })).result.value.bars.map((b) => b.function), [1]);
  assert.strictEqual((await a.call('project.extra.get', { key: 'fnNotes' })).result.value[String(fnTo[part.id].to)], 'Notiz zur Strophe');
  assert.ok(m.undoable && ['songs', 'layouts', 'servicePlans', 'simulator', 'audioTriggers', 'fnNotes'].every((k) => k in m.extraBefore), JSON.stringify(Object.keys(m.extraBefore)));

  // zurücknehmen: project.undo + alter Stand der LightDeck-Daten (mit ifRev)
  await a.call('project.undo'); await sleep(400);
  for (const [key, value] of Object.entries(m.extraBefore)) assert.ok((await a.call('project.extra.set', { key, value, ifRev: m.extraRevs[key] })).result, 'zurück: ' + key);
  assert.strictEqual((await a.call('fixture.list')).result.length, 1, 'Lampen zurück');
  assert.strictEqual((await a.call('function.list')).result.length, nFn, 'Funktionen zurück');
  assert.deepStrictEqual((await a.call('project.extra.get', { key: 'songs' })).result.value.map((s) => s.id), ['sX']);
  assert.ok((await a.call('project.extra.get', { key: 'servicePlans' })).result.value == null, 'Pläne wieder leer');

  // Lied gleichen Titels: „vorhandenes benutzen“ bringt nichts mit, „ersetzen“ behält ID und Titel
  await a.call('project.extra.set', { key: 'songs', value: [{ id: 'sAlt', title: 'lied x ', base: null, chaser: null, parts: [], order: [] }] });
  const pv2 = (await a.call('project.merge.preview', { xml: src })).result;
  assert.strictEqual(pv2.extra.songs[0].clash, 'sAlt', 'Titel ohne Groß-/Kleinschreibung');
  assert.strictEqual((await a.call('project.merge', { xml: src, extra: { songs: ['sX'] }, names: { songs: { sX: 'existing' } } })).result.functions.length, 0, 'vorhandenes Lied: nichts mitgenommen');
  const m3 = (await a.call('project.merge', { xml: src, extra: { songs: ['sX'] }, names: { songs: { sX: 'replace' } }, fixtureMap: { 0: 0 } })).result;
  assert.deepStrictEqual(m3.extra.songs.map((x) => [x.to, x.mode]), [['sAlt', 'replace']]);
  const rs = (await a.call('project.extra.get', { key: 'songs' })).result.value;
  assert.ok(rs.length === 1 && rs[0].id === 'sAlt' && rs[0].title === 'lied x ' && rs[0].chaser === m3.functions.find((x) => x.from === ch.id).to, JSON.stringify(rs));
  await a.call('project.undo'); await sleep(400);

  // Funktion ersetzen: Inhalt von „Rot“ (ID 0) kommt aus der Datei, ID und Verweise bleiben
  const m4 = (await a.call('project.merge', { xml: src, functions: [0], names: { functions: { 0: 'replace' } }, fixtureMap: { 0: 0 } })).result;
  assert.deepStrictEqual(m4.functions.map((x) => [x.to, x.mode]), [[0, 'replace']]);
  assert.strictEqual((await a.call('scene.get', { id: 0 })).result.values.find((v) => v.channel === 0).value, 128);
  assert.strictEqual((await a.call('function.list')).result.length, nFn);
  assert.ok(m4.notes.some((n) => /ersetzt/.test(n)) && !m4.undoable, JSON.stringify(m4.notes));
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Teil-Import: feindliche Datei (kaputter/zu großer LightDeck-Abschnitt, Unmengen, fremde IDs, unbekannte Auswahl)', async () => {
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  // Server muss feindliche Dateien schnell abweisen bzw. fertig lesen (nie lange blockieren)
  const timed = async (what, p, ms = 5000) => { const t0 = Date.now(); const r = await p; const dt = Date.now() - t0; console.log(`    (${what}: ${dt} ms)`); assert.ok(dt < ms, `${what} dauerte ${dt} ms`); return r; };
  const withSection = (json) => qxw.replace('</Workspace>', ` <LightDeck Version="1">${json}</LightDeck>\n</Workspace>`);
  // kein JSON → Hinweis, Rest geht
  const p1 = (await a.call('project.merge.preview', { xml: withSection('{kaputt') })).result;
  assert.ok(p1.notes.some((n) => /fehlerhaft/.test(n)) && p1.functions.length === 2 && p1.extra.songs.length === 0, JSON.stringify(p1.notes));
  // Unmengen und seltsame IDs: höchstens 1000 Lieder, IDs mit Leerzeichen/zu lang fallen weg
  const many = Array.from({ length: 1500 }, (_, i) => ({ id: 'z' + i, title: 'L' + i, chaser: 0, parts: [] }));
  many.push({ id: 'mit leer', title: 'x' }, { id: 'y'.repeat(100), title: 'y' }, { id: { a: 1 }, title: 'z' }, 'kein Objekt');
  const big = withSection(JSON.stringify({ songs: many.slice(0, 1000).concat(many.slice(1500)), layouts: [{ id: 'ly', name: 'L', pages: Array.from({ length: 300 }, () => ({ items: [{ type: 'fn', fn: { $ne: 1 } }] })) }] }).replace(/</g, '&lt;'));
  const p2 = (await timed('Vorschau 1000 Lieder, 300 Seiten', a.call('project.merge.preview', { xml: big }))).result;
  assert.strictEqual(p2.extra.songs.length, 1000);
  assert.strictEqual(p2.extra.layouts[0].pages, 100, 'Seiten begrenzt');
  // großer Abschnitt knapp unter der Grenze je Nachricht (4 MB): schnell gelesen bzw. abgewiesen. Über 4 MB weist schon die
  // Verbindung ab (geprüft im Schritt „Fehler: unbekannte Methode …“)
  const near = withSection(JSON.stringify({ songs: [{ id: 'a', title: 'x'.repeat(3600 * 1024) }] }));
  const p3 = (await timed('Vorschau 3,6-MB-Abschnitt', a.call('project.merge.preview', { xml: near }))).result;
  assert.ok(p3.extra.songs.length === 1 && p3.extra.songs[0].name.length === 200, 'Titel gekürzt');
  // unbekannte Auswahl → Hinweis, nichts angelegt; Lied mit Verweisen auf fremde IDs → Verweise null
  const r = (await timed('Übernehmen aus 1000 Liedern', a.call('project.merge', { xml: big, extra: { songs: ['z1', '../../etc', 'mit leer'] }, functions: [424242], names: { songs: 'quatsch', functions: [1, 2] } }))).result;
  assert.ok(r.notes.some((n) => /gibt es in der Datei nicht/.test(n)), JSON.stringify(r.notes));
  const z1 = (await a.call('project.extra.get', { key: 'songs' })).result.value.find((s) => s.title === 'L1');
  assert.ok(z1 && z1.chaser !== 0 && z1.chaser === r.functions.find((x) => x.from === 0)?.to, 'Lied-Ablauf 0 (= „Rot“) übernommen und umgeschrieben: ' + JSON.stringify(z1));
  assert.strictEqual((await a.call('project.merge', { xml: big, extra: { songs: ['gibtsnicht'] } })).error.code, 'invalid', 'nichts Gültiges gewählt');
  // ungültiges Universe, tiefe Kette (Stapel), Skript mit fremden IDs, Zuordnung auf Lampe mit anderer Kanalzahl
  assert.strictEqual((await timed('Universe abgewiesen', a.call('project.merge.preview', { xml: qxw.replace('<Universe>0</Universe>', '<Universe>5000000</Universe>') }), 1000)).error.code, 'invalid', 'Universe');
  const chain = Array.from({ length: 300 }, (_, i) => `<Function ID="${100 + i}" Type="Chaser" Name="K${i}"><Speed FadeIn="0" FadeOut="0" Duration="0"/><Direction>Forward</Direction><RunOrder>Loop</RunOrder>`
    + (i ? `<Step Number="0" FadeIn="0" Hold="0" FadeOut="0">${99 + i}</Step>` : '') + '</Function>').join('\n')
    + `<Function ID="50" Type="Script" Name="Skript-X"><Speed FadeIn="0" FadeOut="0" Duration="0"/><Command>startfunction%3A1</Command><Command>startfunction%3A77</Command><Command>setfixture%3A0%201%20255</Command><Command>setfixture%3A9%201%20255</Command></Function>`;
  const deep = qxw.replace('</Engine>', chain + '\n </Engine>');
  const d = (await timed('Übernehmen Kette mit 300 Abläufen', a.call('project.merge', { xml: deep, functions: [399, 50], fixtureMap: { 0: 0 } }))).result;
  // ohne tiefe Rekursion (höchstens 200 Ebenen je Aufruf, von unten aufgebaut): ganze Kette da, Verweise stimmen
  const kTo = Object.fromEntries(d.functions.map((x) => [x.from, x.to]));
  assert.ok(kTo[100] !== undefined && kTo[399] !== undefined, 'ganze Kette übernommen');
  assert.deepStrictEqual((await a.call('cue.get', { id: kTo[399] })).result.steps.map((x) => x.function), [kTo[398]]);
  assert.ok((await timed('Vorschau Kette mit reuseFunctions', a.call('project.merge.preview', { xml: deep, reuseFunctions: true }))).result.functions.length === 303, 'Vorschau mit reuseFunctions');
  assert.ok((await a.call('project.info')).result.loaded, 'Server läuft weiter');
  const sk = (await a.call('script.get', { id: d.functions.find((x) => x.from === 50).to })).result.text;
  assert.ok(sk.includes('4294967295') && !/[(:]\s*(77|9)\b/.test(sk), 'fremde IDs ungültig: ' + sk);
  await a.call('project.import', { xml: qxw }); await sleep(1500);
  const other = (await a.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Zwei', universe: 1, address: 100, channels: 2 })).result.fixtures[0];
  const fm = (await a.call('project.merge', { xml: qxw, functions: [0], fixtureMap: { 0: other.id } })).result;
  assert.ok(fm.fixtures.every((x) => x.to !== other.id && !x.reused), 'Lampe mit anderer Kanalzahl nicht zugeordnet: ' + JSON.stringify(fm.fixtures));
  // alter Stand für „Zurücknehmen“ ohne Geheimnis-Felder
  await a.call('project.extra.set', { key: 'songs', value: [{ id: 'g', title: 'G', password: 'geheim', parts: [] }] });
  const sc = (await a.call('project.merge', { xml: big, extra: { songs: ['z2'] } })).result;
  assert.ok(sc.extraBefore.songs && !JSON.stringify(sc.extraBefore).includes('geheim'), JSON.stringify(sc.extraBefore));
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Geräte-Bibliothek: Lieder (library.songs.*), Pfade, Grenzen, Rechte, Sicherung; Gerätetypen aus Projektdatei speichern, Verwendung, löschen', async () => {
  await a.call('project.import', { xml: qxw }); await sleep(2000);
  const ch = (await a.call('chaser.create', { name: 'Lied: Bib', steps: [{ function: 0, hold: null }] })).result;
  const sub = (await a.call('project.export.subset', { functions: [ch.id] })).result;
  const data = { format: 'ldcsong', version: 1, app: 'LightDeck Console', exported: new Date().toISOString(),
    songs: [{ id: 'sB', title: 'Bib-Lied', base: 0, chaser: ch.id, parts: [{ id: 'p', name: 'Refrain', scene: 1 }], order: ['p'], password: 'geheim' }], qxw: sub.xml };
  const before = (await a.call('library.songs.list')).result;
  assert.ok(Array.isArray(before.songs) && before.max === 200);
  const put = (await a.call('library.songs.put', { name: 'Bib-Lied', data })).result;
  assert.deepStrictEqual([put.file, put.name], ['Bib-Lied.ldcsong', 'Bib-Lied']);
  assert.ok((await a.call('library.songs.list')).result.songs.some((x) => x.file === 'Bib-Lied.ldcsong' && x.saved));
  const got = (await a.call('library.songs.get', { file: 'Bib-Lied.ldcsong' })).result;
  assert.ok(got.data.songs[0].title === 'Bib-Lied' && !('password' in got.data.songs[0]) && got.data.qxw.includes('Lied: Bib'), 'Inhalt, ohne Geheimnis-Felder');
  assert.strictEqual((await a.call('library.songs.put', { name: 'Bib-Lied', data })).error.code, 'exists');
  assert.ok((await a.call('library.songs.put', { name: 'Bib-Lied', data, overwrite: true })).result, 'Admin überschreibt');
  // Pfade: nie außerhalb des Bibliotheksordners
  for (const file of ['../Bib-Lied.ldcsong', '..%2Fx.ldcsong', '/etc/passwd', '..\\..\\x.ldcsong', 'Bib-Lied.ldcsong/../../x', '', 'a.qxw'])
    assert.strictEqual((await a.call('library.songs.get', { file })).error?.code, 'notfound', 'Pfad: ' + file);
  const trav = (await a.call('library.songs.put', { name: '../../etc/passwd', data })).result;
  assert.ok(trav.file === 'etc-passwd.ldcsong', 'Name ohne Pfad: ' + trav.file);
  assert.strictEqual((await a.call('library.songs.put', { name: '../..', data })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.songs.put', { name: 'NUL', data })).error.code, 'invalid', 'unter Windows reservierter Name');
  assert.strictEqual((await a.call('library.songs.rename', { file: trav.file, name: '../böse' })).result.file, 'böse.ldcsong');
  assert.ok((await a.call('library.songs.delete', { file: 'böse.ldcsong' })).result.deleted);
  // Inhalt prüfen
  assert.strictEqual((await a.call('library.songs.put', { name: 'x', data: { ...data, format: 'anders' } })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.songs.put', { name: 'x', data: { ...data, qxw: 'kein Projekt' } })).error.code, 'invalid');
  assert.strictEqual((await a.call('library.songs.put', { name: 'x', data: { ...data, songs: [] } })).error.code, 'invalid');
  const tooBig = await a.call('library.songs.put', { name: 'x', data: { ...data, qxw: sub.xml + ' '.repeat(3700 * 1024) } }).catch((e) => ({ error: { code: 'closed', message: e.message } }));
  assert.ok(tooBig.error, 'zu groß abgelehnt');
  assert.ok(!(await a.call('library.songs.list')).result.songs.some((x) => x.file === 'x.ldcsong'), 'nichts gespeichert');
  // Rechte: Gast nichts, Techniker ablegen ja, löschen/umbenennen/überschreiben nein
  const g = client(); await g.open;
  assert.strictEqual((await g.call('library.songs.list')).error.code, 'forbidden');
  g.ws.close();
  await a.call('auth.pin.set', { role: 'technician', pin: '6161' });
  const tc = client(); await tc.open; await tc.call('auth.login', { pin: '6161' });
  assert.ok((await tc.call('library.songs.put', { name: 'Vom Techniker', data })).result);
  assert.strictEqual((await tc.call('library.songs.put', { name: 'Vom Techniker', data, overwrite: true })).error.code, 'forbidden');
  assert.strictEqual((await tc.call('library.songs.delete', { file: 'Vom Techniker.ldcsong' })).error.code, 'forbidden');
  assert.strictEqual((await tc.call('library.songs.rename', { file: 'Vom Techniker.ldcsong', name: 'y' })).error.code, 'forbidden');
  tc.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  assert.ok((await a.call('library.songs.delete', { file: 'Vom Techniker.ldcsong' })).result.deleted);
  // Sicherung des Geräts: Bibliothek dabei; Einspielen prüft Namen und Inhalt
  const b = (await a.call('system.backup')).result;
  assert.ok(b.library.songs.some((x) => x.file === 'Bib-Lied.ldcsong' && x.data.songs[0].title === 'Bib-Lied'), 'Bibliothek in der Sicherung');
  assert.ok(!(await a.call('project.export')).result.xml.includes('Bib-Lied'), 'nicht im Projekt-Export');
  const evil = { ...b, projects: [], fixtureDefinitions: [], library: { songs: [{ file: '../böse.ldcsong', data }, { file: 'Gut.ldcsong', data }, { file: 'Kaputt.ldcsong', data: { format: 'x' } }] } };
  const rr = (await a.call('system.restore', { backup: evil })).result;
  assert.deepStrictEqual([rr.librarySongs.written, rr.librarySongs.skipped.sort()], [['Gut.ldcsong'], ['../böse.ldcsong', 'Kaputt.ldcsong']]);
  for (const file of ['Gut.ldcsong', 'Bib-Lied.ldcsong']) await a.call('library.songs.delete', { file });

  // große Sicherung (über 4 MB, mehr als eine WebSocket-Nachricht): herunterladen und einspielen über HTTP, nur Admin
  const pad = (n) => ({ ...data, qxw: sub.xml + ' '.repeat(n) });
  for (const name of ['Groß 1', 'Groß 2']) assert.ok((await a.call('library.songs.put', { name, data: pad(2400 * 1024) })).result, name);
  const dl = await fetch(HTTP + '/api/v2/backup', { headers: { Cookie: adminCookie } });
  assert.strictEqual(dl.status, 200);
  assert.match(dl.headers.get('content-disposition') || '', /^attachment; filename\*=UTF-8''lightdeck-sicherung-/);
  const bigText = await dl.text();
  assert.ok(bigText.length > 4.5 * 1024 * 1024, 'Sicherung größer als 4 MB: ' + bigText.length);
  const bigB = JSON.parse(bigText);
  assert.ok(['Groß 1.ldcsong', 'Groß 2.ldcsong'].every((f) => bigB.library.songs.some((x) => x.file === f)), 'beide Lieder in der Sicherung');
  assert.ok(!bigText.includes(ADMIN_PW), 'keine Zugänge');
  assert.strictEqual((await fetch(HTTP + '/api/v2/backup')).status, 403, 'Gast darf nicht herunterladen');
  for (const f of ['Groß 1.ldcsong', 'Groß 2.ldcsong']) await a.call('library.songs.delete', { file: f });
  const post = (q, body, headers = {}) => fetch(HTTP + '/api/v2/backup/restore' + q, { method: 'POST', headers: { Origin: HTTP, Cookie: adminCookie, 'Content-Type': 'application/json', ...headers }, body });
  assert.strictEqual((await fetch(HTTP + '/api/v2/backup/restore', { method: 'POST', headers: { Origin: HTTP }, body: bigText })).status, 403, 'Gast darf nicht einspielen');
  assert.strictEqual((await post('', bigText, { Origin: 'http://boese.example' })).status, 403, 'fremde Herkunft');
  assert.strictEqual((await fetch(HTTP + '/api/v2/backup', { method: 'POST', headers: { Origin: HTTP, Cookie: adminCookie }, body: '{}' })).status, 405);
  assert.strictEqual((await post('', '{kaputt')).status, 400, 'kein JSON');
  // DNS-Rebinding: fremder Name im Host (im offenen Zustand wäre jeder Gast Admin) → abgewiesen, auch beim Herunterladen
  const { request } = await import('node:http');
  const viaHost = (method, host) => new Promise((ok, fail) => {
    const r = request(HTTP + '/api/v2/backup', { method, headers: { Host: host, Cookie: adminCookie } }, (res) => { res.resume(); ok(res.statusCode); });
    r.on('error', fail); r.end();
  });
  assert.strictEqual(await viaHost('GET', 'boese.example:9999'), 403, 'fremder Host');
  assert.strictEqual(await viaHost('GET', 'localhost:9999'), 200, 'lokaler Name');
  assert.strictEqual((await (await post('', JSON.stringify({ format: 'lightdeck-backup', version: 1, projects: Array.from({ length: 1001 }, () => ({})) }))).json()).error.code, 'invalid', 'zu viele Einträge');
  assert.strictEqual((await (await post('', JSON.stringify({ format: 'x' }))).json()).error.code, 'invalid', 'keine Sicherung');
  const t0 = Date.now();
  const up = await post('?overwrite=0', bigText);
  const upJ = await up.json();
  assert.strictEqual(up.status, 200, JSON.stringify(upJ));
  console.log(`    (Sicherung ${Math.round(bigText.length / 1024)} KB eingespielt: ${Date.now() - t0} ms)`);
  assert.deepStrictEqual(upJ.result.librarySongs.written.filter((f) => f.startsWith('Groß')).sort(), ['Groß 1.ldcsong', 'Groß 2.ldcsong'], JSON.stringify(upJ.result.librarySongs));
  assert.ok(upJ.result.projects.written.length === 0, 'ohne Überschreiben bleiben vorhandene Projekte');
  // Einspielen prüft weiter Namen und Inhalt (auch über HTTP)
  const evilBig = JSON.stringify({ ...bigB, projects: [{ name: '../böse', xml: '<Workspace/>' }], fixtureDefinitions: [], library: { songs: [{ file: '../böse.ldcsong', data }] } });
  const ev = (await (await post('?overwrite=1', evilBig)).json()).result;
  assert.deepStrictEqual([ev.projects.skipped, ev.librarySongs.skipped], [['../böse'], ['../böse.ldcsong']]);
  for (const f of ['Groß 1.ldcsong', 'Groß 2.ldcsong']) assert.ok((await a.call('library.songs.delete', { file: f })).result.deleted, f);
  // automatische Sicherung direkt auf dem Gerät einspielen (system.restore {name}), ohne sie erst herunterzuladen
  const mine = (await a.call('system.backups.create')).result.name;
  const byName = (await a.call('system.restore', { name: mine })).result;
  assert.ok(byName.projects.written.length === 0 && byName.projects.skipped.length > 0, JSON.stringify(byName.projects));
  assert.strictEqual((await a.call('system.restore', { name: '../lightdeck-auth.json' })).error.code, 'invalid');
  assert.strictEqual((await a.call('system.restore', { name: 'auto-20000101-000000.json' })).error.code, 'notfound');

  // Gerätetypen: nur in der Projektdatei → auf dem Gerät speichern; Verwendung in gespeicherten Projekten; löschen
  const def = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>LdcTest</Manufacturer><Model>Bib Par</Model><Type>Color Changer</Type>
 <Channel Name="Rot" Preset="IntensityRed"/>
 <Mode Name="1 Kanal"><Channel Number="0">Rot</Channel></Mode>
</FixtureDefinition>
`;
  assert.ok((await a.call('library.definition.store', { filename: 'LdcTest-Bib-Par.qxf', xml: def })).result.stored);
  const fx = (await a.call('fixture.add', { manufacturer: 'LdcTest', model: 'Bib Par', mode: '1 Kanal', name: 'Bib', universe: 1, address: 200 })).result.fixtures[0];
  const ex = (await a.call('project.export', { definitions: true })).result.xml;
  assert.ok((await a.call('project.save', { name: 'Bib-Projekt' })).result);
  const use = (await a.call('library.definition.usage', { manufacturer: 'LdcTest', model: 'Bib Par' })).result;
  assert.ok(use.projects.includes('Bib-Projekt') && use.current === 1, JSON.stringify(use));
  await a.call('fixture.remove', { id: fx.id });
  assert.ok((await a.call('library.definition.delete', { manufacturer: 'LdcTest', model: 'Bib Par' })).result.deleted);
  const pd = (await a.call('library.definition.project', { xml: ex })).result.definitions.find((d) => d.model === 'Bib Par');
  assert.ok(pd && !pd.inLibrary && pd.key === 'LdcTest\nBib Par', JSON.stringify(pd));
  assert.strictEqual((await a.call('library.definition.install', { xml: ex })).error.code, 'invalid', 'ohne keys');
  assert.deepStrictEqual((await a.call('library.definition.install', { xml: ex, keys: [pd.key] })).result.installed, ['LdcTest Bib Par']);
  assert.ok((await a.call('library.search', { q: 'Bib Par', user: true })).result.items.length === 1, 'auf dem Gerät');
  assert.strictEqual((await a.call('library.search', { q: 'Bib Par', user: false })).result.items.length, 0, 'nicht bei den mitgelieferten');
  const g2 = client(); await g2.open;
  assert.strictEqual((await g2.call('library.definition.install', { xml: ex, keys: [pd.key] })).error.code, 'forbidden');
  g2.ws.close();
  // Techniker: Übernehmen installiert keine Gerätetypen (nur Admins), Hinweis
  assert.ok((await a.call('library.definition.delete', { manufacturer: 'LdcTest', model: 'Bib Par' })).result.deleted);
  await a.call('auth.pin.set', { role: 'technician', pin: '6162' });
  const tm = client(); await tm.open; await tm.call('auth.login', { pin: '6162' });
  const tr = (await tm.call('project.merge', { xml: ex, fixtures: (await tm.call('project.merge.preview', { xml: ex })).result.fixtures.filter((f) => f.model === 'Bib Par').map((f) => f.id) })).result;
  assert.ok(tr.installedDefinitions.length === 0 && tr.notes.some((n) => /nur Admins/.test(n)), JSON.stringify(tr));
  assert.strictEqual((await a.call('library.search', { q: 'Bib Par', user: true })).result.items.length, 0, 'nicht installiert');
  tm.ws.close(); await a.call('auth.pin.set', { role: 'technician', pin: null });
  await a.call('project.undo'); await sleep(300);
  assert.ok((await a.call('library.definition.install', { xml: ex, keys: [pd.key] })).result.installed.length === 1);
  assert.ok((await a.call('library.definition.delete', { manufacturer: 'LdcTest', model: 'Bib Par' })).result.deleted);
  await a.call('project.import', { xml: qxw }); await sleep(1500);
});

await step('Lieder bedienen (song.*): Weiter bleibt am Liedende, Zurück, Teil-Art, Lied-Wechsel, im Gottesdienst-Ablauf, Stopp, Ereignis, Tasten', async () => {
  await a.call('subscribe', { topics: ['functions'] });
  const fx = (await a.call('fixture.list')).result[0];
  const sc = async (name, v) => (await a.call('scene.create', { name, values: [{ fixture: fx.id, channel: 0, value: v }], autoLayouts: false })).result.id;
  // autoLayouts: false – berechnete Teil-Szenen landen nicht in Layouts mit „Neue Szenen automatisch hierher“
  const lyBefore = (await a.call('project.extra.get', { key: 'layouts' })).result.value;
  await a.call('project.extra.set', { key: 'layouts', value: [{ id: 'lyS', name: 'S', autoScenes: 'pgS', pages: [{ id: 'pgS', name: 'S', items: [] }] }] });
  const s1 = await sc('Lied-T › Strophe', 40), s2 = await sc('Lied-T › Refrain', 80), s3 = await sc('Lied-T › Bridge', 120);
  assert.strictEqual((await a.call('project.extra.get', { key: 'layouts' })).result.value[0].pages[0].items.length, 0, 'autoLayouts: false');
  await a.call('project.extra.set', { key: 'layouts', value: lyBefore ?? null });
  const hold = null;
  const chA = (await a.call('chaser.create', { name: 'Lied: Lied-T', steps: [s1, s2, s1, s2, s3].map((f) => ({ function: f, hold })) })).result.id;
  const chB = (await a.call('chaser.create', { name: 'Lied: Lied-U', steps: [s2, s1].map((f) => ({ function: f, hold })) })).result.id;
  const songs = [
    { id: 'sgT', title: 'Lied-T', base: null, chaser: chA, parts: [{ id: 'p1', kind: 'verse', name: 'Strophe', scene: s1 }, { id: 'p2', kind: 'chorus', name: 'Refrain', scene: s2 }, { id: 'p3', kind: 'bridge', name: 'Bridge', scene: s3 }], order: ['p1', 'p2', 'p1', 'p2', 'p3'] },
    { id: 'sgU', title: 'Lied-U', base: null, chaser: chB, parts: [{ id: 'q1', kind: 'verse', name: 'Strophe', scene: s2 }, { id: 'q2', kind: 'ending', name: 'Schluss', scene: s1 }], order: ['q1', 'q2'] },
  ];
  await a.call('project.extra.set', { key: 'songs', value: songs });
  const st0 = (await a.call('song.state')).result;
  assert.strictEqual(st0.songs.length, 2, 'Bibliothek als Liste');
  assert.strictEqual(st0.service, null);
  const cue = async (id) => (await a.call('cue.get', { id })).result;
  const r = async (m, p) => { const x = await a.call(m, p); assert.ok(!x.error, m + ': ' + JSON.stringify(x.error)); return x.result; };
  const ev = (pred) => a.until((e) => e.event === 'song.state' && pred(e.data), 3000);
  let s = await r('song.go', { song: 'sgT' });
  assert.deepStrictEqual([s.song, s.index, s.running, s.part, s.next.kind], ['sgT', 0, true, 'p1', 'chorus']);
  assert.ok(await ev((d) => d.song === 'sgT' && d.running && d.index === 0), 'Ereignis song.state');
  assert.strictEqual(s.parts.length, 5);
  s = await r('song.next'); assert.deepStrictEqual([s.index, s.kind], [1, 'chorus']);
  s = await r('song.kind', { kind: 'bridge' }); assert.deepStrictEqual([s.index, s.next], [4, null]);
  await sleep(150);
  s = await r('song.next'); assert.strictEqual(s.index, 4, 'Weiter am Liedende bleibt stehen');
  await sleep(300);
  const c4 = await cue(chA); assert.deepStrictEqual([c4.running, c4.step], [true, 4], 'Lied-Ablauf läuft weiter auf dem letzten Teil');
  s = await r('song.prev'); assert.strictEqual(s.index, 3);
  await sleep(150);
  s = await r('song.kind', { kind: 'verse' }); assert.strictEqual(s.index, 0, 'Teil-Art: rundherum im Lied');
  s = await r('song.go', { part: 'p2' }); assert.strictEqual(s.index, 1, 'Teil: erstes Vorkommen');
  // schnell hintereinander (QLC+ springt erst im nächsten Takt): jeder Befehl rechnet vom eben befohlenen Teil aus
  s = await r('song.next'); assert.strictEqual(s.index, 2, 'Weiter direkt nach dem Sprung');
  s = await r('song.next'); assert.strictEqual(s.index, 3, 'und gleich noch einmal');
  await sleep(300);
  assert.strictEqual((await cue(chA)).step, 3, 'QLC+ steht auf dem zuletzt befohlenen Teil');
  s = await r('song.go', { part: 'p2' });
  assert.strictEqual((await a.call('song.kind', { kind: 'outro' })).error.code, 'invalid');
  assert.strictEqual((await a.call('song.go', { song: 'gibtsnicht' })).error.code, 'invalid');
  // nächstes/voriges Lied ohne Gottesdienst: Reihenfolge der Bibliothek, das andere Lied wird beendet
  s = await r('song.nextSong'); assert.deepStrictEqual([s.song, s.index], ['sgU', 0]);
  await sleep(300);
  assert.strictEqual((await cue(chA)).running, false, 'voriges Lied gestoppt');
  s = await r('song.nextSong'); assert.strictEqual(s.song, 'sgU', 'am Ende der Liste: bleibt');
  s = await r('song.prevSong'); assert.strictEqual(s.song, 'sgT');
  await a.call('function.stopAll'); await sleep(300);
  // Gottesdienst-Ablauf: Predigt (Szene), Lied T, Lied U
  const gd = (await a.call('chaser.create', { name: 'GD-Lieder', steps: [s3, chA, chB].map((f) => ({ function: f, hold })) })).result.id;
  await a.call('cue.go', { id: gd });
  assert.ok(await ev((d) => d.service?.chaser === gd && d.service.step === 0), 'Gottesdienst erkannt');
  s = (await a.call('song.state')).result;
  assert.deepStrictEqual([s.service.count, s.service.songIndex, s.running, s.songs.map((x) => x.step)], [2, -1, false, [1, 2]]);
  s = await r('song.next'); assert.deepStrictEqual([s.song, s.service.step, s.service.songIndex], ['sgT', 1, 0], 'Weiter auf der Predigt: nächstes Lied');
  assert.ok(await ev((d) => d.song === 'sgT' && d.running && d.service?.step === 1));
  await sleep(200);
  s = await r('song.go', { index: 4 });
  await sleep(300);
  assert.deepStrictEqual([(await cue(chA)).step, (await cue(gd)).step], [4, 1], 'Teil innerhalb des laufenden Gottesdienstes');
  s = await r('song.go', { song: 'sgU', index: 1 });
  assert.deepStrictEqual([s.song, s.index, s.service.step], ['sgU', 1, 2]);
  await sleep(400);
  const cb = await cue(chB), cg = await cue(gd);
  assert.deepStrictEqual([cb.running, cb.step, cg.step, (await cue(chA)).running], [true, 1, 2, false], 'Gottesdienst springt zum Lied, Lied startet beim Teil');
  assert.ok(await ev((d) => d.song === 'sgU' && d.index === 1 && d.service?.songIndex === 1));
  s = await r('song.prevSong'); assert.deepStrictEqual([s.song, s.index, s.service.step], ['sgT', 0, 1]);
  await sleep(300);
  s = await r('song.stop'); assert.strictEqual(s.running, false);
  await sleep(300);
  assert.deepStrictEqual([(await cue(gd)).running, (await cue(chA)).running], [false, false], 'Stopp beendet Lied und Gottesdienst');
  assert.ok(await ev((d) => d.song === 'sgT' && !d.running && d.service === null));
  // Tasten & Regler / Numpad: song.next und song.kind:<Art>
  const inBefore = (await a.call('project.extra.get', { key: 'inputs' })).result.value;
  await a.call('project.extra.set', { key: 'inputs', value: [{ universe: 0, channel: 30, action: 'song.next' }, { universe: 0, channel: 31, action: 'song.kind:bridge' }] });
  const press = async (ch) => { await a.call('input.simulate', { universe: 0, channel: ch, value: 255 }); await a.call('input.simulate', { universe: 0, channel: ch, value: 0 }); await sleep(150); };
  await press(30);
  assert.ok(await ev((d) => d.song === 'sgT' && d.running && d.index === 0), 'Taste: Weiter startet das gewählte Lied');
  await press(31);
  assert.ok(await ev((d) => d.song === 'sgT' && d.index === 4), 'Taste: zur Bridge');
  await a.call('project.extra.set', { key: 'inputs', value: inBefore ?? null });
  await a.call('function.stopAll');
  await a.call('project.extra.set', { key: 'songs', value: null });
  for (const id of [gd, chA, chB, s1, s2, s3]) await a.call('function.delete', { id });
});

await step('Notfall-Looks (emergency.*): einrichten, prüfen, Look stoppt alles andere und hebt Blackout auf, per Taste', async () => {
  await a.call('subscribe', { topics: ['functions', 'engine'] });
  const fx = (await a.call('fixture.list')).result[0];
  const sc = async (name, v) => (await a.call('scene.create', { name, values: [{ fixture: fx.id, channel: 0, value: v }], autoLayouts: false })).result.id;
  const other = await sc('NL-Andere', 50), look1 = await sc('NL-Saallicht', 200), look2 = await sc('NL-Bühne', 150);
  const running = async (id) => (await a.call('function.get', { id })).result.running;
  const waitRun = async (id, want, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await running(id) === want) return true; await sleep(50); } return false; };
  const inBefore = (await a.call('project.extra.get', { key: 'inputs' })).result.value;
  try {
    assert.strictEqual((await a.call('emergency.list')).result.looks.length, 0, 'anfangs keine');
    assert.strictEqual((await a.call('emergency.set', { looks: [{ function: 999999 }] })).error.code, 'invalid', 'unbekannte Funktion');
    assert.strictEqual((await a.call('emergency.set', { looks: Array(5).fill({ function: look1 }) })).error.code, 'invalid', 'höchstens 4');
    const set = (await a.call('emergency.set', { looks: [{ function: look1, name: 'Saallicht' }, { function: look2 }] })).result;
    assert.deepStrictEqual(set.looks.map((l) => [l.index, l.name, l.valid]), [[1, 'Saallicht', true], [2, 'NL-Bühne', true]], 'Name aus der Funktion');
    assert.deepStrictEqual((await a.call('project.extra.get', { key: 'emergency' })).result.value.map((l) => l.function), [look1, look2], 'im Projekt');
    assert.strictEqual((await a.call('emergency.go', { index: 3 })).error.code, 'notfound');
    // läuft etwas anderes und ist Blackout an: Look 1 stoppt es, hebt Blackout auf und startet
    await a.call('project.extra.set', { key: 'allOffFadeMs', value: 200 });
    await a.call('function.start', { id: other });
    assert.ok(await waitRun(other, true), 'andere Szene läuft');
    await a.call('engine.blackout.set', { on: true });
    a.events.length = 0;
    const r = (await a.call('emergency.go', { index: 1 })).result;
    assert.deepStrictEqual([r.index, r.name, r.function, r.fade], [1, 'Saallicht', look1, 200]);
    assert.ok(await waitRun(look1, true), 'Look läuft');
    assert.strictEqual(await running(other), false, 'das andere ist gestoppt');
    assert.strictEqual((await a.call('engine.get')).result.blackout, false, 'Blackout aufgehoben');
    assert.ok(await a.until((e) => e.event === 'emergency.fired' && e.data.index === 1), 'Ereignis emergency.fired');
    // Taste (Numpad) auf Notfall-Look 2
    await a.call('project.extra.set', { key: 'inputs', value: [{ universe: 0, channel: 40, action: 'emergency:2' }] });
    await a.call('input.simulate', { universe: 0, channel: 40, value: 255 }); await a.call('input.simulate', { universe: 0, channel: 40, value: 0 });
    assert.ok(await waitRun(look2, true), 'Taste startet Look 2');
    assert.ok(await waitRun(look1, false), 'Look 1 gestoppt');
    // gelöschte Funktion: Look ungültig
    await a.call('function.delete', { id: look2 });
    assert.strictEqual((await a.call('emergency.list')).result.looks[1].valid, false);
    assert.strictEqual((await a.call('emergency.go', { index: 2 })).error.code, 'notfound');
    assert.strictEqual((await a.call('emergency.set', { looks: [] })).result.looks.length, 0, 'leeren');
  } finally {
    await a.call('engine.blackout.set', { on: false });
    await a.call('project.extra.set', { key: 'inputs', value: inBefore ?? null });
    await a.call('project.extra.set', { key: 'emergency', value: null });
    await a.call('project.extra.set', { key: 'allOffFadeMs', value: null });
    await a.call('function.stopAll'); await sleep(200);
    for (const id of [other, look1, look2]) await a.call('function.delete', { id });
  }
});

await step('Eingangs-Protokoll (input.log.*): nur für Abonnenten ab Techniker, mit ausgelöster Aktion bzw. „nicht zugeordnet“, Leeren', async () => {
  const fx = (await a.call('fixture.list')).result[0];
  const scn = (await a.call('scene.create', { name: 'Protokoll-Szene', values: [{ fixture: fx.id, channel: 0, value: 90 }], autoLayouts: false })).result.id;
  const inBefore = (await a.call('project.extra.get', { key: 'inputs' })).result.value;
  const g = client(); await g.open;
  const quiet = client({ Cookie: adminCookie }); await quiet.open;
  try {
    assert.strictEqual((await g.call('subscribe', { topics: ['inputlog'] })).error?.code, 'forbidden', 'Gast darf nicht mitlesen');
    assert.strictEqual((await g.call('input.log.get')).error?.code, 'forbidden');
    assert.ok(!(await a.call('subscribe', { topics: ['inputlog'] })).error);
    await a.call('input.log.clear');
    await a.call('project.extra.set', { key: 'inputs', value: [{ universe: 0, channel: 41, action: 'toggle', function: scn }] });
    a.events.length = 0; quiet.events.length = 0;
    await a.call('input.simulate', { universe: 0, channel: 41, value: 255 });
    await a.call('input.simulate', { universe: 0, channel: 41, value: 0 });
    await a.call('input.simulate', { universe: 0, channel: 42, value: 7 });
    const all = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 4000 && all.length < 3) {
      await sleep(50);
      for (const e of a.events.splice(0)) if (e.event === 'input.log') all.push(...e.data.entries);
    }
    assert.strictEqual(all.length, 3, 'drei Signale gebündelt als input.log: ' + JSON.stringify(all));
    const [p, rel, un] = all;
    assert.deepStrictEqual([p.universe, p.channel, p.value, p.source, p.via, p.mapped], [0, 41, 255, 'Numpad', 'test', true]);
    assert.deepStrictEqual(p.actions, [{ action: 'toggle', function: 'Protokoll-Szene' }], 'Taste hat die Szene umgeschaltet');
    assert.ok(typeof p.time === 'number' && p.seq < rel.seq && rel.seq < un.seq, 'Zeit und Reihenfolge');
    assert.deepStrictEqual([rel.mapped, rel.actions.length], [true, 0], 'Loslassen: zugeordnet, löst nichts aus');
    assert.deepStrictEqual([un.channel, un.value, un.mapped, un.actions.length], [42, 7, false, 0], 'nicht zugeordnet');
    assert.ok(!quiet.events.some((e) => e.event === 'input.log'), 'ohne Abo keine Ereignisse');
    const got = (await a.call('input.log.get')).result;
    assert.deepStrictEqual(got.entries.map((e) => e.channel), [41, 41, 42], 'Ringpuffer');
    assert.deepStrictEqual((await a.call('input.log.get', { after: p.seq })).result.entries.length, 2, 'nur neuere');
    // Ringpuffer hält höchstens 200
    for (let i = 0; i < 205; i++) await a.call('input.simulate', { universe: 0, channel: 43, value: i % 2 });
    assert.strictEqual((await a.call('input.log.get')).result.entries.length, 200);
    await a.call('input.log.clear');
    assert.strictEqual((await a.call('input.log.get')).result.entries.length, 0, 'geleert');
    await a.call('unsubscribe', { topics: ['inputlog'] });
    await sleep(200); a.events.length = 0;
    await a.call('input.simulate', { universe: 0, channel: 42, value: 1 });
    await sleep(400);
    assert.ok(!a.events.some((e) => e.event === 'input.log'), 'nach dem Abbestellen keine Ereignisse mehr');
  } finally {
    g.ws.close(); quiet.ws.close();
    await a.call('unsubscribe', { topics: ['inputlog'] });
    await a.call('project.extra.set', { key: 'inputs', value: inBefore ?? null });
    await a.call('function.stopAll');
    await a.call('function.delete', { id: scn });
  }
});

await step('Avolites-Gerätedatei (.d4) hochladen: umgewandelt und wie .qxf übernommen, zweites Mal „same“, kaputte Datei abgewiesen', async () => {
  const { readFileSync } = await import('node:fs');
  const d4 = readFileSync(new URL('./fixtures/LightDeck-Test-Spot.d4', import.meta.url), 'utf8');
  try {
    const r = (await a.call('library.definition.merge', { d4 })).result;
    assert.deepStrictEqual([r.status, r.manufacturer, r.model], ['created', 'LightDeck Test', 'D4 Test Spot']);
    const m = (await a.call('library.modes', { manufacturer: 'LightDeck Test', model: 'D4 Test Spot' })).result;
    assert.deepStrictEqual(m.modes.map((x) => [x.name, x.channels]).sort(), [['7 Kanal', 7], ['Basis', 3]], 'Modi mit 16-Bit-Pan');
    const def = (await a.call('library.definition.get', { manufacturer: 'LightDeck Test', model: 'D4 Test Spot' })).result;
    assert.match(def.xml, /Moving Head/, 'Art erkannt');
    assert.match(def.xml, /Colour Wheel/);
    assert.strictEqual((await a.call('library.definition.merge', { d4 })).result.status, 'same', 'nochmal: nichts zu tun');
    assert.strictEqual((await a.call('library.definition.merge', { d4: '<Fixture Name="x"></Fixture>' })).error.code, 'invalid', 'ohne Hersteller');
    assert.strictEqual((await a.call('library.definition.merge', { d4: 'kein xml' })).error.code, 'invalid');
  } finally {
    await a.call('library.definition.delete', { manufacturer: 'LightDeck Test', model: 'D4 Test Spot' });
  }
});

// Duplizieren und Vorrat (ldcapi_pool.cpp): eigenes kleines Projekt, am Ende wieder das Test-Projekt
const qxwPool = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Workspace>
<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="VirtualConsole">
 <Creator><Name>Q Light Controller Plus</Name><Version>5.4.0</Version><Author>Test</Author></Creator>
 <Engine>
  <InputOutputMap><Universe Name="Universe 1" ID="0"/><Universe Name="Universe 2" ID="1"/></InputOutputMap>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>0</ID><Name>PAR 3</Name><Universe>0</Universe><Address>0</Address><Channels>3</Channels></Fixture>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>1</ID><Name>PAR 4</Name><Universe>0</Universe><Address>3</Address><Channels>3</Channels></Fixture>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>2</ID><Name>Spot</Name><Universe>0</Universe><Address>20</Address><Channels>3</Channels></Fixture>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>3</ID><Name>Voll</Name><Universe>0</Universe><Address>30</Address><Channels>3</Channels></Fixture>
  <FixtureGroup ID="0"><Name>Front</Name><Size X="2" Y="1"/><Head X="0" Y="0" Fixture="0">0</Head><Head X="1" Y="0" Fixture="1">0</Head></FixtureGroup>
  <Function ID="0" Type="Scene" Name="Rot"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,255,1,0,2,0</FixtureVal><FixtureVal ID="2">0,10,1,20,2,30</FixtureVal></Function>
 </Engine>
 <VirtualConsole><Frame Caption=""/></VirtualConsole>
</Workspace>
`;
await step('Duplizieren (fixture.duplicate): Namen weiterzählen, automatisch ohne Überschneidung, ab Adresse mit Abstand, Konflikt abgewiesen, Gruppen, Raum, Rückgängig', async () => {
  await loadProject(qxwPool); await sleep(2500);
  await a.call('project.extra.set', { key: 'simulator', value: { venue: { width: 8 }, fixtures: { 0: { x: 1, y: 3, z: 2 }, 1: { x: 3.7, y: 3, z: 2 } } } });
  const list = async () => (await a.call('fixture.list')).result;
  // Namen: „PAR 3“ → „PAR 5, PAR 6“ (PAR 4 gibt es schon), „Spot“ → „Spot 2“
  const dry = (await a.call('fixture.duplicate', { ids: [0], count: 2, dryRun: true })).result;
  assert.deepStrictEqual(dry.items.map((i) => i.name), ['PAR 5', 'PAR 6']);
  // automatisch: hinter der Vorlage, frei, keine Überschneidung (3–5 belegt durch PAR 4 → 7 und 10)
  assert.deepStrictEqual(dry.items.map((i) => [i.universe, i.address]), [[1, 7], [1, 10]]);
  assert.strictEqual(dry.ok, true);
  assert.strictEqual((await list()).length, 4, 'dryRun legt nichts an');
  const r = (await a.call('fixture.duplicate', { ids: [0, 2], count: 2 })).result;
  assert.deepStrictEqual(r.fixtures.map((f) => [f.name, f.universe, f.address, f.channels, f.model, f.mode]),
    [['PAR 5', 1, 7, 3, 'Generic', '3 Channel'], ['PAR 6', 1, 10, 3, 'Generic', '3 Channel'], ['Spot 2', 1, 24, 3, 'Generic', '3 Channel'], ['Spot 3', 1, 27, 3, 'Generic', '3 Channel']]);
  const all = await list();
  for (const x of all) for (const y of all) if (x.id < y.id && x.universe === y.universe) assert.ok(x.address + x.channels <= y.address || y.address + y.channels <= x.address, `keine Überschneidung ${x.name}/${y.name}`);
  const par5 = r.fixtures[0].id;
  // Gruppen: Kopien von PAR 3 in „Front“, Spot war in keiner Gruppe
  const front = (await a.call('group.list')).result.find((g) => g.name === 'Front');
  assert.deepStrictEqual(front.fixtures.sort((x, y) => x - y), [0, 1, par5, r.fixtures[1].id]);
  // Raum: 0,5 m daneben, im Raum (Breite 8 → |x| ≤ 3,8)
  const sim = (await a.call('project.extra.get', { key: 'simulator' })).result.value.fixtures;
  assert.deepStrictEqual([sim[par5].x, sim[r.fixtures[1].id].x, sim[par5].y], [1.5, 2, 3]);
  assert.strictEqual(sim[r.fixtures[2].id], undefined, 'Spot hatte keinen Platz');
  // Szenen: Kopien bekommen keine Werte
  assert.ok(!(await a.call('scene.get', { id: 0 })).result.values.some((v) => r.fixtures.some((f) => f.id === v.fixture)), 'keine Szenenwerte');
  // Rückgängig: ein Schritt nimmt alle vier Kopien (und die Gruppen-Änderung) zurück
  await a.call('project.undo'); await sleep(600);
  assert.deepStrictEqual((await list()).map((f) => f.name).sort(), ['PAR 3', 'PAR 4', 'Spot', 'Voll']);
  assert.deepStrictEqual((await a.call('group.list')).result.find((g) => g.name === 'Front').fixtures.sort(), [0, 1]);
  // ab Adresse mit Abstand: Vorschau mit Konflikt (Voll liegt auf 31–33) und über 512
  const man = (await a.call('fixture.duplicate', { ids: [0], count: 3, addressing: 'manual', universe: 1, address: 25, step: 4, dryRun: true })).result;
  assert.deepStrictEqual(man.items.map((i) => [i.address, i.conflicts, i.overflow]), [[25, [], false], [29, ['Voll'], false], [33, ['Voll'], false]]);
  assert.strictEqual(man.ok, false);
  const bad = await a.call('fixture.duplicate', { ids: [0], count: 3, addressing: 'manual', universe: 1, address: 25, step: 4 });
  assert.strictEqual(bad.error.code, 'conflict', 'Konflikt wird abgewiesen');
  assert.strictEqual((await list()).length, 4, 'nichts halb angelegt');
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [0], count: 2, addressing: 'manual', universe: 1, address: 511, step: 3, dryRun: true })).result.items[0].overflow, true, 'über 512');
  // Abstand mit Lücken, anderes Universe
  const m2 = (await a.call('fixture.duplicate', { ids: [0, 1], count: 2, addressing: 'manual', universe: 2, address: 1, step: 5 })).result;
  assert.deepStrictEqual(m2.fixtures.map((f) => [f.name, f.universe, f.address]), [['PAR 5', 2, 1], ['PAR 6', 2, 6], ['PAR 7', 2, 11], ['PAR 8', 2, 16]]);
  // Grenzen und ungültige Eingaben
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [0], count: 65 })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [0], count: 0 })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [999], count: 1 })).error.code, 'notfound');
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [0], count: 1, addressing: 'manual', universe: 7, address: 1 })).error.code, 'invalid');
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [0], count: 1, addressing: 'quer' })).error.code, 'invalid');
  // automatisch, kein Platz mehr im Universe: weiter im nächsten (und so gemeldet)
  const big = (await a.call('fixture.duplicate', { ids: [0, 1, 2], count: 64, dryRun: true })).result;
  assert.ok(big.ok && !big.items[0].spill && big.items.some((i) => i.spill && i.universe === 2), 'nächstes Universe erst, wenn kein Platz');
  assert.strictEqual(big.spill, true);
});

await step('Vorrat: in den Vorrat und zurück (Szenenwerte, Gruppen, Namen bleiben), Adressen lückenlos, keine Warnung „kein Ausgang“, Duplizieren in den Vorrat, Rückgängig', async () => {
  await loadProject(qxwPool); await sleep(2500);
  assert.strictEqual((await a.call('project.info')).result.pool, null, 'noch kein Vorrat');
  const before = (await a.call('scene.get', { id: 0 })).result.values;
  // PAR 3 und Spot in den Vorrat: Universe wird angelegt (ohne Ausgang), Adressen 1–3, 4–6
  const r = (await a.call('fixture.pool', { ids: [2, 0] })).result;
  assert.strictEqual(r.pool, 3);
  const info = (await a.call('project.info')).result;
  assert.deepStrictEqual([info.pool, info.universes], [3, 3]);
  const io = (await a.call('io.get')).result.universes.find((u) => u.universe === 3);
  assert.deepStrictEqual([io.name, io.pool, io.outputs.length], ['Vorrat', true, 0]);
  const fx = async () => (await a.call('fixture.list')).result;
  let l = await fx();
  assert.deepStrictEqual(l.filter((f) => f.pool).map((f) => [f.name, f.universe, f.address]), [['PAR 3', 3, 1], ['Spot', 3, 4]]);
  assert.deepStrictEqual((await a.call('scene.get', { id: 0 })).result.values, before, 'Szenenwerte bleiben');
  assert.deepStrictEqual((await a.call('group.list')).result[0].fixtures.sort(), [0, 1], 'Gruppe bleibt');
  // Zustand: keine Warnung „kein Ausgang“ für den Vorrat
  const w = (await a.call('health.get')).result.warnings;
  assert.ok(!w.some((x) => x.universe === 3), 'keine Warnung für den Vorrat: ' + JSON.stringify(w));
  // aus dem Vorrat zurück auf eine Adresse; Vorrat rückt zusammen (Spot jetzt auf 1)
  assert.strictEqual((await a.call('fixture.update', { id: 0, universe: 1, address: 3 })).error.code, 'conflict', 'belegt → abgewiesen');
  const back = (await a.call('fixture.update', { id: 0, universe: 1, address: 100 })).result;
  assert.deepStrictEqual([back.universe, back.address, back.pool, back.name], [1, 100, false, 'PAR 3']);
  l = await fx();
  assert.deepStrictEqual(l.filter((f) => f.pool).map((f) => [f.name, f.address]), [['Spot', 1]], 'lückenlos');
  assert.deepStrictEqual((await a.call('scene.get', { id: 0 })).result.values, before, 'Szenenwerte nach dem Zurückholen');
  // fixture.update auf das Vorrat-Universe = in den Vorrat (Adresse vergibt der Vorrat)
  const up = (await a.call('fixture.update', { id: 1, universe: 3, address: 400 })).result;
  assert.deepStrictEqual([up.universe, up.address, up.pool], [3, 4, true]);
  // Rückgängig: PAR 4 wieder in Universe 1 auf 4
  await a.call('project.undo'); await sleep(600);
  const p4 = (await fx()).find((f) => f.id === 1);
  assert.deepStrictEqual([p4.universe, p4.address, p4.pool], [1, 4, false], 'Rückgängig bringt Universe und Adresse zurück');
  // Duplizieren in den Vorrat
  const d = (await a.call('fixture.duplicate', { ids: [3], count: 2, addressing: 'pool' })).result;
  assert.deepStrictEqual(d.fixtures.map((f) => [f.name, f.universe, f.address, f.pool]), [['Voll 2', 3, 4, true], ['Voll 3', 3, 7, true]]);
  // Kopie einer Lampe im Vorrat: automatisch wieder in den Vorrat
  const d2 = (await a.call('fixture.duplicate', { ids: [2], count: 1 })).result;
  assert.deepStrictEqual(d2.fixtures.map((f) => [f.name, f.universe, f.pool]), [['Spot 2', 3, true]]);
  // umbenanntes Vorrat-Universe bleibt der Vorrat (Kennung im Projekt)
  await a.call('io.universe.rename', { universe: 3, name: 'Lager' });
  assert.strictEqual((await a.call('project.info')).result.pool, 3);
  // Projekt speichern und neu laden (Export): Vorrat bleibt erkannt
  const xml = (await a.call('project.export')).result.xml;
  assert.match(xml, /<Universe Name="Lager"/);
  await loadProject(xml); await sleep(2500);
  assert.strictEqual((await a.call('project.info')).result.pool, 3, 'nach dem Laden');
  assert.ok((await fx()).find((f) => f.name === 'Spot').pool);
  // voll: mehr als 512 Kanäle passen nicht hinein
  assert.strictEqual((await a.call('fixture.duplicate', { ids: [0], count: 64, addressing: 'pool', dryRun: true })).result.ok, true);
  const full = (await a.call('fixture.duplicate', { ids: [0, 1, 3], count: 64, addressing: 'pool', dryRun: true })).result;
  assert.ok(!full.ok && full.items.at(-1).overflow, 'Vorrat voll');
  await loadProject(qxw); await sleep(2500);
});

await step('Gastzugang abschaltbar', async () => {
  assert.strictEqual((await a.call('auth.guest.set', { enabled: false })).result.guest, false);
  const n = client(); await n.open;
  assert.strictEqual((await n.until((e) => e.event === 'hello')).data.role, 'none');
  assert.strictEqual((await n.call('system.info')).result.name, 'LightDeck Console');
  assert.strictEqual((await n.call('function.list')).error.code, 'forbidden');
  n.ws.close();
  await a.call('auth.guest.set', { enabled: true });
});

await step('Ohne Anmeldung bedienen (Rolle für Gäste einstellbar), verbundene Gäste bekommen sie sofort', async () => {
  const g = client(); await g.open;
  assert.strictEqual((await g.until((e) => e.event === 'hello')).data.role, 'guest');
  assert.strictEqual((await g.call('function.start', { id: 0 })).error.code, 'forbidden');
  assert.strictEqual((await a.call('auth.guest.set', { role: 'quatsch' })).error.code, 'invalid');
  assert.strictEqual((await a.call('auth.guest.set', { role: 'operator' })).result.guestRole, 'operator');
  assert.ok(await g.until((e) => e.event === 'hello' && e.data.role === 'operator'), 'verbundener Gast wird Bediener');
  assert.ok((await g.call('function.start', { id: 0 })).result, 'darf jetzt bedienen');
  assert.strictEqual((await g.call('scene.create', { name: 'x' })).error.code, 'forbidden', 'aber nicht einrichten');
  const n = client(); await n.open;
  assert.strictEqual((await n.until((e) => e.event === 'hello')).data.role, 'operator', 'neue Verbindung ohne Anmeldung');
  // alte Oberfläche ohne Anmeldung erreichbar, wenn Gäste bedienen dürfen
  assert.strictEqual((await fetch(HTTP + '/')).status, 200);
  await a.call('auth.guest.set', { role: 'admin' });
  assert.ok(await g.until((e) => e.event === 'hello' && e.data.role === 'admin'));
  assert.strictEqual((await a.call('auth.guest.set', { role: 'guest' })).result.guestRole, 'guest');
  assert.ok(await g.until((e) => e.event === 'hello' && e.data.role === 'guest'));
  assert.strictEqual((await fetch(HTTP + '/')).status, 401, 'zurück: alte Oberfläche wieder nur mit Anmeldung');
  await a.call('function.stopAll');
  g.ws.close(); n.ws.close();
});

await step('Fremde Herkunft (Origin) wird abgewiesen, gleiche erlaubt', async () => {
  const host = new URL(HTTP).host;
  await assert.rejects(client({ Origin: 'http://evil.example' }).open, /403/);
  const same = client({ Origin: 'http://' + host }); await same.open; same.ws.close();
  assert.strictEqual((await login({ user: 'admin', password: ADMIN_PW }, { Origin: 'http://evil.example' })).status, 403);
  // alte Schnittstelle: POST von fremder Herkunft (z. B. Formular einer fremden Seite mit gespeicherter Basic-Anmeldung) abgewiesen
  const basic = 'Basic ' + Buffer.from('admin:' + ADMIN_PW).toString('base64');
  const r = await fetch(HTTP + '/loadProject', { method: 'POST', headers: { Authorization: basic, Origin: 'http://evil.example', 'Content-Type': 'multipart/form-data; boundary=x' }, body: '--x--\r\n' });
  assert.strictEqual(r.status, 403, '/loadProject von fremder Herkunft');
});

await step('Passwort ändern (mind. 8 Zeichen) und zurück', async () => {
  assert.strictEqual((await a.call('auth.password.set', { old: ADMIN_PW, new: 'kurz' })).error.code, 'failed');
  assert.strictEqual((await a.call('auth.password.set', { old: ADMIN_PW, new: 'neues-passwort-1' })).result.changed, true);
  assert.strictEqual((await login({ user: 'admin', password: ADMIN_PW })).status, 401);
  const r = await login({ user: 'admin', password: 'neues-passwort-1' });
  assert.strictEqual(r.status, 200);
  const b = client({ Cookie: r.cookie }); await b.open;
  assert.strictEqual((await b.call('auth.password.set', { old: 'neues-passwort-1', new: ADMIN_PW })).result.changed, true);
  b.ws.close();
});

await step('Autospeichern wieder wie vor den Tests (bleibt im Pult gespeichert)', async () => {
  assert.strictEqual((await a.call('project.autosave.set', { mode: autosaveBefore || 'change' })).result.autosaveMode, autosaveBefore || 'change');
  assert.strictEqual((await a.call('project.info')).result.autosaveMode, autosaveBefore || 'change');
});

// zuletzt, weil es 127.0.0.1 kurz sperrt
await step('Fehlversuche werden begrenzt (Sperre nach 5)', async () => {
  for (let i = 0; i < 4; i++) assert.strictEqual((await login({ pin: '0000' })).status, 401);
  const r5 = await login({ pin: '0000' });
  assert.strictEqual(r5.status, 401);
  const r6 = await login({ user: 'admin', password: ADMIN_PW });
  assert.strictEqual(r6.status, 429, 'gesperrt, auch mit richtigem Passwort');
  assert.strictEqual(r6.json.error.code, 'locked');
});

a.ws.close();
const failed = results.filter(([s]) => s === '✘').length;
console.log(failed ? `\n${failed} API-v2-Test(s) fehlgeschlagen` : `\nAlle ${results.length} API-v2-Tests ok`);
process.exit(failed ? 1 : 0);
