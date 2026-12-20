// Belastungstest „Weiter“ (cue.go) während Autospeichern: ein benanntes Projekt wird ständig geändert (Autosave „bei jeder
// Änderung“ mit kurzer Ruhezeit speichert also laufend), gleichzeitig drückt eine zweite Verbindung „Weiter“ – einzeln und in
// schnellen Salven. Jede Salve aus n × „Weiter“ muss genau n Schritte weiter führen (nie mehr, nie weniger).
// Aufruf: sh lightdeck/dev/stress-cuego.sh [Sekunden]   (startet den Server mit offenem Zugang und kurzer Autosave-Ruhezeit)
import { createRequire } from 'node:module';
const require = createRequire(new URL('../tests/', import.meta.url));
const WebSocket = require('ws');

const HTTP = process.env.LDC || 'http://127.0.0.1:9999';
const WSURL = HTTP.replace(/^http/, 'ws') + '/api/v2';
const SECONDS = Number(process.env.LDC_STRESS_SECONDS || 60);
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function client() {
  const ws = new WebSocket(WSURL, { headers: { Origin: HTTP } });
  const pending = new Map(); let n = 0;
  const events = [];
  ws.on('message', (m) => {
    const msg = JSON.parse(String(m));
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.event) events.push(msg.event);
  });
  const call = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error(`keine Antwort auf ${method}`)); }, 20000);
    pending.set(id, (m) => { clearTimeout(t); if (m.error) fail(new Error(method + ': ' + m.error.message)); else ok(m.result); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, open, events };
}

const a = client(); const b = client();
await a.open; await b.open;
await a.call('subscribe', { topics: ['project'] });
await a.call('project.autosave.set', { mode: 'change' });
const fx = await a.call('fixture.list');
let scenes = (await a.call('function.list')).filter((f) => f.type === 'Scene');
if (!scenes.length) scenes = [await a.call('scene.create', { name: 'S1', values: fx.length ? [{ fixture: fx[0].id, channel: 0, value: 200 }] : [] })];
await a.call('project.save', { name: 'Stress Weiter' });
const N = 25;
const ch = (await a.call('chaser.create', { name: 'Stress-Ablauf', steps: Array.from({ length: N }, (_, i) => ({ function: scenes[i % scenes.length].id, note: 'T' + (i + 1), hold: null })) })).id;

// Änderungen am Projekt, damit Autosave laufend speichert
let churning = true, changes = 0;
const churn = (async () => {
  while (churning) {
    const s = await a.call('scene.create', { name: 'Churn ' + changes, values: [] }).catch(() => null);
    if (s) await a.call('function.delete', { id: s.id }).catch(() => {});
    changes++;
    await sleep(40 + Math.random() * 120);
  }
})();

const settle = async () => {
  // bis QLC+ den letzten Sprung ausgeführt hat (MasterTimer-Takt) – Schritt bleibt stabil
  let last = null;
  for (let i = 0; i < 40; i++) {
    const c = await b.call('cue.get', { id: ch });
    if (last && c.step === last.step && c.running === last.running) return c;
    last = c; await sleep(60);
  }
  return last;
};
let bursts = 0, errors = 0, gos = 0;
const t0 = Date.now();
while (Date.now() - t0 < SECONDS * 1000) {
  await b.call('cue.stop', { id: ch }); await sleep(30);
  const n = 1 + Math.floor(Math.random() * 6);   // 1–6 × Weiter
  const gap = Math.random() < 0.5 ? 0 : Math.floor(Math.random() * 40);
  for (let i = 0; i < n; i++) { const p = b.call('cue.go', { id: ch }); gos++; if (gap) { await p; await sleep(gap); } else await p; }
  const c = await settle();
  const want = Math.min(n - 1, N - 1);
  if (!c.running || c.step !== want) { errors++; console.log(`FEHLER: ${n} × Weiter (Abstand ${gap} ms) → Schritt ${c.step} (erwartet ${want}), läuft ${c.running}`); }
  bursts++;
}
churning = false; await churn;
await b.call('cue.stop', { id: ch });
const saves = a.events.filter((e) => e === 'project.saving').length;
console.log(`${bursts} Salven, ${gos} × Weiter, ${changes} Änderungen, ${saves} × gespeichert (Autosave), Fehler: ${errors}`);
a.ws.close(); b.ws.close();
process.exit(errors ? 1 : 0);
