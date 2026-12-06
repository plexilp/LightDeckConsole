// Test der API v2 von LightDeck Console gegen ein laufendes, headless gestartetes Programm.
//   LDC=ws://127.0.0.1:9999 node lightdeck/tests/api_v2.test.mjs
// Prüft: Info/Fähigkeiten, Projekt laden (über die alte Schnittstelle /loadProject), Funktionen auflisten/starten/stoppen
// mit Ereignissen, Blackout/Grand Master mit Ereignissen, Universe-Werte und -Ereignisse (nur Änderungen), Export,
// unbekannte Methode/ungültige Anfrage, und dass die alte API v1 weiter antwortet.
import WebSocket from 'ws';
import assert from 'node:assert';

const BASE = process.env.LDC || 'ws://127.0.0.1:9999';
const HTTP = BASE.replace(/^ws/, 'http');
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function client() {
  const ws = new WebSocket(BASE + '/api/v2');
  const events = [];
  const pending = new Map();
  let n = 0;
  ws.on('message', (m) => {
    const msg = JSON.parse(String(m));
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p(msg); } else if (msg.event) events.push(msg);
  });
  const call = (method, params = {}) => new Promise((ok) => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const until = async (pred, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const e = events.find(pred); if (e) return e; await sleep(30); } return null; };
  return { ws, events, call, until, open: new Promise((r) => ws.on('open', r)) };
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
async function loadProject(xml) {
  const b = '----ldc' + Date.now();
  const body = `--${b}\r\nContent-Disposition: form-data; name="qlcprj"; filename="test.qxw"\r\nContent-Type: application/octet-stream\r\n\r\n${xml}\r\n--${b}--\r\n`;
  const r = await fetch(HTTP + '/loadProject', { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${b}` }, body });
  assert.ok(r.ok, 'loadProject ' + r.status);
}

const results = [];
const step = async (name, fn) => { try { await fn(); results.push(['✔', name]); console.log('✔', name); } catch (e) { results.push(['✘', name]); console.log('✘', name, '\n   ', e.message); } };

const a = client(); await a.open;
await step('Begrüßung, system.info, capabilities, whoami', async () => {
  const hello = await a.until((e) => e.event === 'hello');
  assert.ok(hello && hello.data.api === '2.0', JSON.stringify(hello));
  const info = (await a.call('system.info')).result;
  assert.strictEqual(info.name, 'LightDeck Console'); assert.strictEqual(info.fork, true); assert.match(info.qlcVersion, /^5\./);
  const cap = (await a.call('system.capabilities')).result;
  for (const m of ['function.list', 'function.start', 'engine.blackout.set', 'universe.values', 'project.export']) assert.ok(cap.methods.includes(m), m);
  assert.strictEqual((await a.call('auth.whoami')).result.role, 'admin', 'ohne -wa: Admin wie bisher');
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
  assert.deepStrictEqual((await a.call('project.extra.set', { key: 'room', value: room })).result, { key: 'room', saved: false });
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

await step('Fehler: unbekannte Methode, fehlende Parameter, kein JSON', async () => {
  assert.strictEqual((await a.call('gibtsnicht')).error.code, 'unknown');
  assert.strictEqual((await a.call('function.start', {})).error.code, 'invalid');
  assert.strictEqual((await a.call('function.start', { id: 999 })).error.code, 'notfound');
  assert.strictEqual((await a.call('engine.grandMaster.set', { value: 300 })).error.code, 'invalid');
  assert.strictEqual((await a.call('subscribe', { topics: ['universe.99'] })).error.code, 'invalid');
  const bad = await new Promise((ok) => { a.ws.once('message', (m) => ok(JSON.parse(String(m)))); a.ws.send('kein json'); });
  assert.strictEqual(bad.error.code, 'parse');
});

await step('Alte API v1 antwortet weiter (und bekommt keine v2-Nachrichten)', async () => {
  const v1 = new WebSocket(BASE + '/qlcplusWS'); await new Promise((r) => v1.on('open', r));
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

a.ws.close();
const failed = results.filter(([s]) => s === '✘').length;
console.log(failed ? `\n${failed} API-v2-Test(s) fehlgeschlagen` : `\nAlle ${results.length} API-v2-Tests ok`);
process.exit(failed ? 1 : 0);
