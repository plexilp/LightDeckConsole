// LightDeck Console – Dauertest „Handy“ (nicht in der CI): bedient die Oberfläche 20–30 Minuten mit Handy-Emulation
// (390×844, Touch, CPU ×4 gedrosselt), misst jede Minute den JS-Speicher und simuliert Verbindungsabbrüche.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Ablauf:
//   - nichts parallel laufen lassen (2 GB RAM): kein Build, keine anderen Tests, keine Agents
//   - Server mit frischem Test-Home starten:
//       sh lightdeck/dev/stop.sh
//       LDC_HOME=$HOME/ldcsoak LDC_ADMIN_PASSWORD=ldc-test-admin sh lightdeck/dev/run.sh -w > /tmp/ldcsoak.log 2>&1 &
//   - Dauertest:
//       LDC_HOME=$HOME/ldcsoak LDC_SOAK_MIN=25 node lightdeck/dev/soak-mobile.mjs [--iphone] [--restart] [--clients=3] [--net=bad]
//     Hauptgerät: Android-Handy (Pixel, Chrome) – mit --iphone ein iPhone
//     --restart: startet den Server in Minute ~12 neu (stop.sh + run.sh mit demselben LDC_HOME) und prüft das Wiederverbinden
//     --clients=N: N−1 weitere Geräte schauen nur zu (Lenovo-Tablet quer 1340×800 mit Raumbild, weiteres Handy), CPU ×6;
//                  das zweite Zusatzgerät ist alle 3 Minuten 8 s offline (Funkloch)
//     --net=bad: volles WLAN nachstellen – 600 ms Verzögerung, 200 kbit/s runter, 100 kbit/s hoch, 2 % Paketverlust (alle Geräte)
//   Gemessen wird auch der Datenverkehr je Gerät (WebSocket-Rahmen über CDP) und der Speicher des Servers.
//   - am Ende: sh lightdeck/dev/stop.sh
// Ergebnis: Tabelle je Minute (JS-Speicher, DOM-Knoten, Ereignis-Empfänger, Bilder des Raumbilds, Verbindungen) und die
// gemessenen Zeiten bis zum Erkennen/Wiederverbinden; dazu /tmp/ldc-soak.json.
// Erwartung: Speicher und DOM-Knoten bleiben flach (kein stetiges Wachsen), jeder Abbruch wird angezeigt und behoben.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';

const require = createRequire(import.meta.url);
const TESTS = fileURLToPath(new URL('../tests/', import.meta.url));
let puppeteer;
try { puppeteer = require(TESTS + 'node_modules/puppeteer-core'); } catch (_) { puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core'); }
const WebSocket = require(TESTS + 'node_modules/ws');
const R = os.homedir() + '/chromeroot/root';
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const MINUTES = Number(process.env.LDC_SOAK_MIN) || 25;
const ANDROID = !process.argv.includes('--iphone');
const CLIENTS = Number((process.argv.find((a) => a.startsWith('--clients=')) || '=1').split('=')[1]) || 1;
const BADNET = process.argv.includes('--net=bad');
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const UA_TABLET = 'Mozilla/5.0 (Linux; Android 13; Lenovo TB-X6C6F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const serverRss = () => { try { const pid = fs.readFileSync((process.env.LDC_HOME || os.homedir() + '/ldcsoak') + '/ldc.pid', 'utf8').trim();
  return Math.round(Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync('/proc/' + pid + '/status', 'utf8'))[1]) / 1024); } catch (_) { return null; } };
/** Netzbedingungen je Gerät; Datenverkehr über WebSocket-Rahmen zählen */
async function netSetup(cdp, traffic) {
  await cdp.send('Network.enable');
  cdp.on('Network.webSocketFrameReceived', (e) => { traffic.in += e.response.payloadData.length; traffic.msgs++; });
  cdp.on('Network.webSocketFrameSent', (e) => { traffic.out += e.response.payloadData.length; });
  if (BADNET) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 600, downloadThroughput: 200000 / 8, uploadThroughput: 100000 / 8, packetLoss: 2 })
    .catch(() => cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 600, downloadThroughput: 200000 / 8, uploadThroughput: 100000 / 8 }));
}
const RESTART = process.argv.includes('--restart');
const REPO = fileURLToPath(new URL('../../', import.meta.url));
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---- Ereignisse vom Server: zweiter Zugang (Node) schaltet laufend Funktionen (function.state, universe.values …)
function driver() {
  let ws = null, n = 0, fns = [], timer = null, stopped = false;
  const call = (method, params = {}) => new Promise((ok) => {
    if (!ws || ws.readyState !== 1) { ok(null); return; }
    const id = ++n; const t = setTimeout(() => ok(null), 5000);
    const on = (m) => { const d = JSON.parse(String(m)); if (d.id === id) { clearTimeout(t); ws.off('message', on); ok(d.result ?? null); } };
    ws.on('message', on); ws.send(JSON.stringify({ id, method, params }));
  });
  function open() {
    if (stopped) return;
    ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/api/v2', { headers: { Origin: BASE } });
    ws.on('open', async () => {
      await call('auth.login', { user: 'admin', password: PW });
      fns = ((await call('function.list')) || []).filter((f) => f.type === 'scene').map((f) => f.id);
    });
    ws.on('close', () => { if (!stopped) setTimeout(open, 1000); });
    ws.on('error', () => {});
  }
  open();
  timer = setInterval(async () => {
    if (!fns.length) { fns = ((await call('function.list')) || []).filter((f) => f.type === 'scene').map((f) => f.id); return; }
    const id = fns[Math.floor(Math.random() * fns.length)];
    await call(Math.random() < 0.5 ? 'function.start' : 'function.stop', { id });
  }, 700);
  return { stop() { stopped = true; clearInterval(timer); try { ws?.close(); } catch (_) { /* egal */ } }, refresh() { fns = []; } };
}

function restartServer() {
  execFileSync('sh', [REPO + 'lightdeck/dev/stop.sh'], { stdio: 'ignore' });
  const out = fs.openSync('/tmp/ldcsoak-restart.log', 'a');
  spawn('sh', [REPO + 'lightdeck/dev/run.sh', '-w'], { detached: true, stdio: ['ignore', out, out],
    env: { ...process.env, LDC_HOME: process.env.LDC_HOME || os.homedir() + '/ldcsoak', LDC_ADMIN_PASSWORD: PW } }).unref();
}

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || REPO + 'lightdeck/dev/chromium-reap.sh', headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--renderer-process-limit=1',
    '--num-raster-threads=1', '--disable-extensions', '--disable-background-networking', '--enable-precise-memory-info', '--js-flags=--expose-gc'],
  env: process.env.LDC_CHROME ? process.env : { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`,
    FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const rows = [], events = [];
let drv = null;
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulate({
    viewport: ANDROID ? { width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true } : { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    userAgent: ANDROID ? UA_ANDROID
      : 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  });
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  const traffic = { in: 0, out: 0, msgs: 0 }, lastTraffic = { in: 0, msgs: 0 };
  await page.goto(BASE + '/app/', { timeout: 180000 });
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 180000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), PW);
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  const ensureShow = async () => {
    const n = await page.evaluate(() => window.ldc.st.show.fixtures.length);
    if (n) return;
    log('Beispiel „Unsere Kirche“ wird geladen');
    await page.evaluate(async () => {
      const { ourChurchShow } = await import('./sim/demos.js');
      const { createLayout } = await import('./sim/layouts.js');
      const { importSimulatorShow } = await import('./js/simimport.js');
      const church = ourChurchShow();
      await importSimulatorShow(window.ldc.api, { ...church, layouts: [createLayout('Gottesdienst', church.functions)] });
    });
    await page.waitForFunction(() => window.ldc.st.show.fixtures.length > 0 && !window.ldc.dbg().loading, { timeout: 30000 });
  };
  await ensureShow();
  await netSetup(cdp, traffic);   // schlechtes Netz erst nach dem Laden des Beispiels (das Hauptgerät richtet ein)
  // Raumbild einschalten (größter Speicher-/Rechenverbraucher)
  await page.evaluate(() => { if (document.querySelector('#stageBox').hidden) document.querySelector('#tStage')?.click(); });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  drv = driver();
  // weitere Geräte, die nur zuschauen (Tablet mit Raumbild, Handy)
  const viewers = [];
  for (let i = 1; i < CLIENTS; i++) {
    const p = await browser.newPage();
    await bridgeDialogs(p);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
    p.on('pageerror', (e) => errors.push('Gerät ' + (i + 1) + ': ' + e.message));
    const tablet = i % 2 === 1;
    await p.emulate({ viewport: tablet ? { width: 1340, height: 800, deviceScaleFactor: 2, isMobile: false, hasTouch: true } : { width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true },
      userAgent: tablet ? UA_TABLET : UA_ANDROID });
    const c = await p.createCDPSession();
    await c.send('Performance.enable');
    const tr = { in: 0, out: 0, msgs: 0 };
    await netSetup(c, tr);
    await c.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await p.goto(BASE + '/app/', { timeout: 180000 });
    await p.waitForFunction(() => window.ldc?.api.connected, { timeout: 180000 });
    viewers.push({ p, c, tr, last: { in: 0, msgs: 0 }, name: tablet ? 'Tablet' : 'Handy ' + (i + 1), offlineAt: 0 });
  }

  const metrics = async (minute) => {
    await page.evaluate(() => window.gc?.()).catch(() => {});
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const d = await page.evaluate(() => ({ ...window.ldc.dbg(), heap: performance.memory?.usedJSHeapSize || 0, errs: window.ldc.errors.length })).catch(() => ({}));
    const row = { minute, heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), perfMemMB: +((d.heap || 0) / 1048576).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents,
      frames: d.frames, connects: d.stats?.connects, drops: d.stats?.drops, resyncs: d.resyncs, appErrors: d.errs, conn: d.conn,
      kbitIn: Math.round((traffic.in - lastTraffic.in) * 8 / 60 / 1000), msgPerS: +((traffic.msgs - lastTraffic.msgs) / 60).toFixed(1), serverMB: serverRss() };
    lastTraffic.in = traffic.in; lastTraffic.msgs = traffic.msgs;
    for (const v of viewers) {
      const vd = await v.p.evaluate(() => ({ conn: window.ldc.api.state, stale: window.ldc.api.staleMs, drops: window.ldc.api.stats.drops, connects: window.ldc.api.stats.connects, text: document.querySelector('#connText').textContent })).catch((e) => ({ err: e.message }));
      row[v.name] = { kbitIn: Math.round((v.tr.in - v.last.in) * 8 / 60 / 1000), msgPerS: +((v.tr.msgs - v.last.msgs) / 60).toFixed(1), ...vd };
      v.last.in = v.tr.in; v.last.msgs = v.tr.msgs;
    }
    rows.push(row);
    log(JSON.stringify(row));
  };
  const actions = [
    async () => page.tap('#areas button[data-area="play"]'),
    async () => page.tap('#areas button[data-area="cue"]'),
    async () => page.tap('#areas button[data-area="live"]'),
    async () => { await page.tap('#areas button[data-area="play"]'); const pads = await page.$$('#pads .pad'); if (pads.length) await pads[Math.floor(Math.random() * pads.length)].tap(); },
    async () => { await page.tap('#areas button[data-area="cue"]'); await page.$eval('#cueGo', (b) => b.click()); },
    async () => { await page.tap('#areas button[data-area="cue"]'); await page.$eval('#cueMode button[data-mode="song"]', (b) => b.click()); await sleep(800); await page.$eval('#cueMode button[data-mode="list"]', (b) => b.click()); },
    async () => page.evaluate(() => window.scrollBy(0, (Math.random() - 0.5) * 600)),
    async () => page.evaluate(() => window.scrollTo(0, 0)),
  ];
  /** Abbruch simulieren und messen: bis „getrennt“ angezeigt, bis wieder verbunden, bis neu geladen */
  async function outage(name, start, end) {
    const r0 = await page.evaluate(() => window.ldc.dbg().resyncs);
    const t0 = Date.now();
    await start();
    await page.waitForFunction(() => !window.ldc.api.connected, { timeout: 60000, polling: 200 });
    const detect = Date.now() - t0;
    await page.waitForFunction(() => document.body.classList.contains('offline') && /Verbindung weg|Connection lost/.test(document.querySelector('#connText').textContent), { timeout: 10000, polling: 200 });
    const indicator = Date.now() - t0;
    await sleep(15000);
    const overlay = await page.evaluate(() => !document.querySelector('#offlineBox').hidden);
    const t1 = Date.now();
    await end();
    await page.waitForFunction(() => window.ldc.api.connected, { timeout: 90000, polling: 200 });
    const back = Date.now() - t1;
    await page.waitForFunction((r) => window.ldc.dbg().resyncs > r && !window.ldc.dbg().loading, { timeout: 60000, polling: 200 }, r0);
    const resynced = Date.now() - t1;
    const ev = { name, detectMs: detect, indicatorMs: indicator, overlay, reconnectMs: back, resyncMs: resynced, unlocked: await page.evaluate(() => !document.body.classList.contains('offline')) };
    events.push(ev); log('Abbruch', JSON.stringify(ev));
  }

  const t0 = Date.now();
  let minute = 0, did = new Set();
  await metrics(0);
  while (Date.now() - t0 < MINUTES * 60000) {
    try { await actions[Math.floor(Math.random() * actions.length)](); } catch (e) { /* Element gerade neu gezeichnet o. Ä. */ }
    await sleep(2500 + Math.random() * 1500);
    const m = Math.floor((Date.now() - t0) / 60000);
    if (m > minute) { minute = m; await metrics(m); }
    // zweites Zusatzgerät: alle 3 Minuten 8 s Funkloch; danach muss es sich selbst erholen
    const v2 = viewers[1];
    if (v2 && m > 0 && m % 3 === 0 && v2.offlineAt !== m) {
      v2.offlineAt = m;
      await v2.p.setOfflineMode(true); await sleep(8000);
      const shown = await v2.p.evaluate(() => document.body.classList.contains('offline') || !window.ldc.api.connected).catch(() => null);
      await v2.p.setOfflineMode(false);
      if (BADNET) await v2.c.send('Network.emulateNetworkConditions', { offline: false, latency: 600, downloadThroughput: 200000 / 8, uploadThroughput: 100000 / 8 }).catch(() => {});
      const t1 = Date.now();
      const ok = await v2.p.waitForFunction(() => window.ldc.api.connected && !window.ldc.dbg().loading, { timeout: 60000, polling: 300 }).then(() => true, () => false);
      const ev = { name: v2.name + ': 8 s Funkloch', shownOffline: shown, recovered: ok, recoverMs: Date.now() - t1 };
      events.push(ev); log(JSON.stringify(ev));
    }
    // Abbrüche zu festen Zeiten
    if (m >= 4 && !did.has('offline')) { did.add('offline'); await outage('Netz weg (offline, 15 s)', () => page.setOfflineMode(true), async () => { await page.setOfflineMode(false); if (BADNET) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 600, downloadThroughput: 200000 / 8, uploadThroughput: 100000 / 8 }).catch(() => {}); }); }
    if (m >= 8 && !did.has('halfopen')) {
      did.add('halfopen');
      await outage('halb offene Leitung (nichts kommt mehr an)', () => page.evaluate(() => { window.ldc.api.ws.send = () => {}; window.ldc.api.ws.onmessage = null; }), async () => {});
    }
    if (RESTART && m >= 12 && !did.has('restart')) {
      did.add('restart');
      await outage('Server-Neustart', async () => restartServer(), async () => {});
      await ensureShow(); drv.refresh();
    }
    if (m >= 16 && !did.has('hidden')) {   // Handy gesperrt: Seite unsichtbar, dann wieder vorn
      did.add('hidden');
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false }).catch(() => {});
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      const f0 = await page.evaluate(() => window.ldc.dbg().frames); await sleep(10000);
      const f1 = await page.evaluate(() => window.ldc.dbg().frames);
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
      events.push({ name: 'Seite unsichtbar 10 s', framesWhileHidden: f1 - f0 }); log('unsichtbar: Bilder', f1 - f0);
    }
  }
  await metrics(minute + 1);
  const heap = rows.map((r) => r.heapMB);
  const firstHalf = heap.slice(1, Math.ceil(heap.length / 2)), secondHalf = heap.slice(Math.ceil(heap.length / 2));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const summary = { minutes: MINUTES, device: ANDROID ? 'android' : 'iphone', heapStartMB: heap[0], heapEndMB: heap[heap.length - 1], heapMaxMB: Math.max(...heap),
    heapAvgFirstHalf: +avg(firstHalf).toFixed(1), heapAvgSecondHalf: +avg(secondHalf).toFixed(1), nodesStart: rows[0].nodes, nodesEnd: rows[rows.length - 1].nodes,
    listenersStart: rows[0].listeners, listenersEnd: rows[rows.length - 1].listeners, pageErrors: errors, events };
  fs.writeFileSync('/tmp/ldc-soak.json', JSON.stringify({ summary, rows }, null, 1));
  console.log('\nMinute | Heap MB | Knoten | Empfänger | Bilder | Verb. | Abbr.');
  for (const r of rows) console.log([r.minute, r.heapMB, r.nodes, r.listeners, r.frames, r.connects, r.drops].join(' | '));
  console.log('\n' + JSON.stringify(summary, null, 1));
} finally {
  drv?.stop();
  await browser.close();
}
