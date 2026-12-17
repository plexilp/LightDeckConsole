// Belastungstest: Abläufe/Sequenzen anlegen, laufen lassen, Schritte ändern, Rückgängig/Wiederholen, löschen – in einer
// engen Schleife, während der MasterTimer die Abläufe abspielt. Sucht Wettläufe zwischen Web-API (Haupt-Thread) und
// MasterTimer-Thread (Absturz „malloc_consolidate(): invalid chunk size“ bei project.undo).
// Dazu: blitzende Szene löschen (VC-Knopf „Flash“ über API v1), Funktion einer laufenden Show löschen,
// viele Szenen/Paletten anlegen und löschen, während Abläufe laufen.
// Aufruf über lightdeck/dev/stress-undo.sh (startet den Server, optional unter gdb), direkt:
//   LDC=http://127.0.0.1:9999 LDC_STRESS_SECONDS=600 node lightdeck/dev/stress-undo.mjs
// Server mit offenem Zugang (ohne LDC_ADMIN_PASSWORD) starten.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../tests/', import.meta.url));
const WebSocket = require('ws');

const HTTP = process.env.LDC || 'http://127.0.0.1:9999';
const WSURL = HTTP.replace(/^http/, 'ws') + '/api/v2';
const SECONDS = Number(process.env.LDC_STRESS_SECONDS || 120);
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function client() {
  const ws = new WebSocket(WSURL, { headers: { Origin: HTTP } });
  const pending = new Map(); let n = 0;
  ws.on('message', (m) => { const msg = JSON.parse(String(m)); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
  ws.on('close', () => { for (const p of pending.values()) p({ error: { code: 'closed' } }); pending.clear(); closed = true; });
  let closed = false;
  const call = (method, params = {}) => new Promise((ok, fail) => {
    if (closed) return fail(new Error('Verbindung zu (Server abgestürzt?)'));
    const id = ++n;
    const t = setTimeout(() => { pending.delete(id); fail(new Error(`keine Antwort auf ${method} nach 20 s`)); }, 20000);
    pending.set(id, (m) => { clearTimeout(t); if (m.error?.code === 'closed') fail(new Error('Verbindung zu (Server abgestürzt?)')); else ok(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, call, open };
}

// 2 RGB-Lampen, 4 Szenen
const scene = (id, name, v) => `<Function ID="${id}" Type="Scene" Name="${name}"><Speed FadeIn="0" FadeOut="0" Duration="0"/>` +
  `<FixtureVal ID="0">0,${v[0]},1,${v[1]},2,${v[2]}</FixtureVal><FixtureVal ID="1">0,${v[2]},1,${v[0]},2,${v[1]}</FixtureVal></Function>`;
const qxw = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Workspace>
<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="VirtualConsole">
 <Creator><Name>Q Light Controller Plus</Name><Version>5.4.0</Version><Author>Test</Author></Creator>
 <Engine>
  <InputOutputMap><Universe Name="Universe 1" ID="0"/></InputOutputMap>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>0</ID><Name>L1</Name><Universe>0</Universe><Address>0</Address><Channels>3</Channels></Fixture>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>1</ID><Name>L2</Name><Universe>0</Universe><Address>3</Address><Channels>3</Channels></Fixture>
  ${scene(0, 'Rot', [255, 0, 0])}${scene(1, 'Gruen', [0, 255, 0])}${scene(2, 'Blau', [0, 0, 255])}${scene(3, 'Weiss', [200, 200, 200])}
  ${scene(4, 'Blitz', [255, 255, 255])}
 </Engine>
 <VirtualConsole><Frame Caption="">
  <Button Caption="Blitz" ID="10"><Function ID="4"/><Action>Flash</Action><WindowState Width="70" X="10" Y="10" Height="50" Visible="True"/></Button>
 </Frame></VirtualConsole>
</Workspace>
`;

const rnd = (n) => Math.floor(Math.random() * n);
const randSteps = () => Array.from({ length: 1 + rnd(6) }, () => ({ function: rnd(4), fadeIn: rnd(3) * 20, hold: rnd(4) === 0 ? null : 10 + rnd(40), fadeOut: rnd(2) * 20, note: 'n' + rnd(9) }));
const randSeqSteps = () => Array.from({ length: 1 + rnd(5) }, () => ({ values: [[rnd(2), rnd(3), rnd(256)], [rnd(2), rnd(3), rnd(256)]], hold: 10 + rnd(40), fadeIn: rnd(2) * 20 }));

const a = client(); await a.open;
const b = client(); await b.open;   // zweite Verbindung: Abläufe weiterschalten, während a ändert
await a.call('project.import', { xml: qxw }); await sleep(2000);
// API v1 (VC-Knöpfe): „10|255“ drücken, „|0“ loslassen
const v1 = new WebSocket(HTTP.replace(/^http/, 'ws') + '/qlcplusWS', { headers: { Origin: HTTP } });
await new Promise((r, j) => { v1.on('open', r); v1.on('error', j); });
const flash = (on) => v1.send(`10|${on ? 255 : 0}`);
let flashes = 0, showDeletes = 0, churn = 0;

const t0 = Date.now();
let it = 0, calls = 0;
const ids = [];
try {
  while (Date.now() - t0 < SECONDS * 1000) {
    it++;
    const p = [];
    const c = (cl, m, prm) => { calls++; const q = cl.call(m, prm); p.push(q); return q; };
    // neuer Ablauf (wiederholend, kurze Schritte) oder Sequenz, sofort starten
    const isSeq = it % 3 === 0;
    const r = isSeq ? await c(a, 'sequence.create', { name: 'Seq' + it, fixtures: [0, 1] })
                    : await c(a, 'chaser.create', { name: 'Ablauf' + it, loop: true, steps: randSteps() });
    const id = r.result?.id;
    if (id === undefined) throw new Error('Anlegen fehlgeschlagen: ' + JSON.stringify(r).slice(0, 200));
    ids.push(id);
    if (isSeq) await c(a, 'chaser.steps.set', { id, steps: randSeqSteps(), runOrder: 'loop' });
    c(a, 'function.start', { id });
    for (let k = 0; k < 12; k++) {
      // Schritte ändern, während er läuft; dazu Weiter/Schritt wählen über die zweite Verbindung
      c(a, 'chaser.steps.set', { id, steps: isSeq ? randSeqSteps() : randSteps(), runOrder: ['loop', 'pingpong', 'random'][rnd(3)] });
      c(b, 'cue.go', { id });
      c(b, 'cue.goto', { id, step: 0 });
      if (rnd(2)) c(a, 'function.tempo.set', { ids: [id], ms: 50 + rnd(200) });
      c(a, 'project.undo');
      if (rnd(2)) c(a, 'project.redo');
      c(b, 'cue.get', { id });
      c(a, 'scene.values.set', { id: rnd(4), values: [{ fixture: rnd(2), channel: rnd(3), value: rnd(256) }] });
      if (rnd(4) === 0) c(b, 'function.intensity.set', { id, value: Math.random() });
      if (rnd(5) === 0) c(a, 'project.undo');
      await Promise.all(p.splice(0));
      if (rnd(3) === 0) await sleep(rnd(30));
    }
    // ältere Abläufe löschen, während sie laufen; manchmal Löschen rückgängig und wieder starten
    if (ids.length > 4) {
      const old = ids.shift();
      c(a, 'function.start', { id: old });
      await c(a, 'function.delete', { id: old });
      if (rnd(2)) { c(a, 'project.undo'); c(a, 'function.start', { id: old }); c(a, 'project.redo'); }
    }
    // ein Ablauf, der einen anderen Ablauf als Schritt enthält
    if (ids.length > 2 && rnd(3) === 0) {
      const outer = await c(a, 'chaser.create', { name: 'Aussen' + it, loop: true, steps: [{ function: ids[0], hold: 30 }, { function: rnd(4), hold: 30 }] });
      if (outer.result) { c(a, 'function.start', { id: outer.result.id }); ids.push(outer.result.id); await c(b, 'function.delete', { id: ids[0] }); c(a, 'project.undo'); }
    }
    // blitzende Szene löschen: Knopf drücken, Szene 4 löschen, Löschen rückgängig (gleiche ID), Knopf loslassen
    if (rnd(2) === 0) {
      flash(true); await sleep(rnd(40));
      await c(a, 'function.delete', { id: 4 });
      if (rnd(3) === 0) await sleep(rnd(30));
      await c(a, 'project.undo');
      flash(false); flashes++;
    }
    // Funktion löschen, die eine laufende Show gestartet hat (ShowRunner hielt einen Zeiger darauf)
    if (rnd(3) === 0) {
      const sc = await c(a, 'scene.create', { name: 'ShowSz' + it, values: [{ fixture: 0, channel: rnd(3), value: 1 + rnd(255) }] });
      const ch = await c(a, 'chaser.create', { name: 'ShowAbl' + it, loop: true, steps: randSteps() });
      const sh = await c(a, 'show.create', { name: 'Show' + it });
      if (sc.result && ch.result && sh.result) {
        const items = [{ function: sc.result.id, start: 0, duration: 3000 }, { function: ch.result.id, start: rnd(20), duration: 3000 },
          { function: rnd(4), start: 0, duration: 3000 }];
        await c(a, 'show.set', { id: sh.result.id, tracks: [{ items: items.slice(0, 2) }, { items: items.slice(2) }] });
        await c(a, 'function.start', { id: sh.result.id });
        await sleep(20 + rnd(60));
        await c(a, 'function.delete', { id: sc.result.id });
        await c(b, 'function.delete', { id: ch.result.id });
        if (rnd(2)) { await c(a, 'project.undo'); await sleep(rnd(40)); await c(a, 'project.redo'); }
        await sleep(rnd(40));
        await c(a, 'function.delete', { id: sh.result.id });
        showDeletes++;
      }
    }
    // viele Szenen und Paletten anlegen und löschen, während Abläufe laufen
    for (let k = 0; k < 6; k++) {
      const sc = await c(a, 'scene.create', { name: `Wirbel${it}_${k}`, values: [{ fixture: rnd(2), channel: rnd(3), value: rnd(256) }] });
      if (sc.result) {
        if (rnd(2)) c(b, 'function.start', { id: sc.result.id });
        c(a, 'scene.values.set', { id: sc.result.id, values: [{ fixture: rnd(2), channel: rnd(3), value: rnd(256) }] });
        await c(rnd(2) ? a : b, 'function.delete', { id: sc.result.id });
      }
      const pal = await c(a, 'palette.create', { type: 'Dimmer', name: `P${it}_${k}`, values: [rnd(256)] });
      if (pal.result) await c(a, 'palette.delete', { id: pal.result.id });
      churn++;
    }
    await Promise.all(p.splice(0));
    if (it % 20 === 0) {
      c(a, 'function.stopAll', {});
      console.log(`${Math.round((Date.now() - t0) / 1000)} s: ${it} Runden, ${calls} Aufrufe, ${flashes} Blitze, ${showDeletes} Shows, ${churn} Anlegen/Löschen`);
    }
  }
} catch (e) {
  console.log(`FEHLER nach ${Math.round((Date.now() - t0) / 1000)} s, Runde ${it}, ${calls} Aufrufe: ${e.message}`);
  process.exit(1);
}
const st = await a.call('function.get', { id: 4 });
if (!st.result) { console.log('FEHLER: Szene 4 nach Löschen + Rückgängig nicht wieder da (Blitz-Test unwirksam)'); process.exit(1); }
console.log(`OK: ${it} Runden, ${calls} Aufrufe, ${flashes} Blitze, ${showDeletes} Shows, ${churn} Anlegen/Löschen in ${Math.round((Date.now() - t0) / 1000)} s`);
a.ws.close(); b.ws.close(); v1.close();
process.exit(0);
