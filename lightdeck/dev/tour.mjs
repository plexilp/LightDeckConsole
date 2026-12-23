// Rundgang durch die ganze Weboberfläche: Bilder aller Bereiche, Einrichten-Seiten und wichtigen Dialoge (PC und Handy).
// Zum Durchsehen nach größeren Änderungen. Gegen ein laufendes LightDeck Console (lightdeck/dev/run.sh -w).
//   node lightdeck/dev/tour.mjs [Zielordner]   (Standard /tmp/tour)   – LDC_ADMIN_PASSWORD wie bei shot.mjs
// Legt die „Unsere Kirche“-Show an und dazu je ein RGB-Muster, eine Show, ein Skript und ein Layout mit Elementen.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/tour';
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const errors = [];
let n = 0;
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Rundgang' : undefined).catch(() => {}));
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await sleep(1000);
  // Show und Beispieldaten
  await page.evaluate(async () => {
    const { ourChurchShow } = await import('./sim/demos.js');
    const { createLayout } = await import('./sim/layouts.js');
    const { importSimulatorShow } = await import('./js/simimport.js');
    const church = ourChurchShow();
    await importSimulatorShow(window.ldc.api, { ...church, layouts: [createLayout('Gottesdienst', church.functions)] });
  });
  await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
  await page.evaluate(async () => {
    const api = window.ldc.api, st = window.ldc.st;
    const groups = await api.call('group.list'); const fns = await api.call('function.list');
    const scenes = fns.filter((f) => f.type === 'Scene');
    const algo = (await api.call('matrix.algorithms')).find((a) => a.type === 'script') || (await api.call('matrix.algorithms'))[0];
    const m = await api.call('matrix.create', { name: 'Lauflicht', group: groups[0].id, algorithm: algo.name, colors: ['#ff3000'] });
    const sh = await api.call('show.create', { name: 'Konzert' });
    await api.call('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: scenes[0].id, start: 0, duration: 8000 }, { function: scenes[1].id, start: 8000, duration: 6000 }] },
      { name: 'Effekte', items: [{ function: m.id, start: 3000, duration: 7000 }] }] });
    await api.call('script.create', { name: 'Einlass', text: `Engine.startFunction(${scenes[0].id});\nEngine.waitTime(10000);\nEngine.stopFunction(${scenes[0].id});` });
    const sim = st.show.functions.filter((f) => f.type === 'scene').slice(0, 4).map((f) => f.id);
    const r = await api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).concat([{ id: 'lyTour', name: 'Elemente', pages: [{ id: 'pgT', name: 'Elemente', items: [
      { id: 't1', type: 'solo', label: 'Stimmung', fns: sim, size: 'w' }, { id: 't2', type: 'action', mode: 'blackout' }, { id: 't3', type: 'master' },
      { id: 't4', type: 'submaster', value: 80 }, { id: 't5', type: 'clock', mode: 'time' }, { id: 't6', type: 'tempo', fns: [], bpm: 120 },
      { id: 't7', type: 'fn', fn: sim[0], size: 's', action: 'toggle' }, { id: 't8', type: 'fader', kind: 'level', fixtures: [], groups: [], label: 'Altar' }] }] }]);
    await api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await sleep(1500);

  const shot = async (name) => { await sleep(700); await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` }); };
  const area = async (a) => { await page.evaluate((x) => document.querySelector(`#areas button[data-area="${x}"]`).click(), a); await sleep(500); };
  const sub = async (s) => { await page.evaluate((x) => { const b = document.querySelector(`#setupNav button[data-sub="${x}"]`); if (b && b.offsetParent) b.click(); else { const sel = document.querySelector('#setupNavSel'); sel.value = x; sel.dispatchEvent(new Event('change')); } }, s); await sleep(900); };
  const scrollTo = (sel) => page.evaluate((x) => document.querySelector(x)?.scrollIntoView({ block: 'start' }), sel);
  const menu = async (m) => { await page.evaluate((x) => { document.querySelector('#tMenu').click(); document.querySelector(`#menu button[data-m="${x}"]`)?.click(); }, m); await sleep(900); };
  const closeDialogs = () => page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close('cancel')));

  for (const view of ['pc', 'handy']) {
    if (view === 'handy') await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await area('play'); await shot(`${view}-bedienen`);
    await page.select('#layoutSel', 'lyTour').catch(() => {}); await sleep(800); await shot(`${view}-layout-elemente`);
    await page.evaluate(() => document.querySelector('#tEdit')?.click()); await sleep(600); await shot(`${view}-layout-bearbeiten`);
    await page.evaluate(() => document.querySelector('#tEdit')?.click());
    await area('cue'); await shot(`${view}-ablauf`);
    await area('live'); await shot(`${view}-live`);
    await area('room'); await shot(`${view}-raum`);
    await area('setup');
    for (const s of ['patch', 'groups', 'io', 'dmx', 'scenes', 'matrix', 'efx', 'pal', 'chaser', 'seq', 'coll', 'show', 'script', 'media', 'fn', 'sched']) {
      await sub(s);
      if (s === 'groups') await page.evaluate(() => document.querySelector('#grList button[data-gid]')?.click());
      if (s === 'scenes') await page.evaluate(() => document.querySelector('#scList button[data-id]')?.click());
      if (s === 'matrix') await page.evaluate(() => document.querySelector('#mxList button[data-id]')?.click());
      await sleep(400);
      await scrollTo('#areaSetup .sub:not([hidden])');
      await shot(`${view}-einrichten-${s}`);
      if (view === 'pc' && ['groups', 'matrix', 'scenes', 'io'].includes(s)) { await page.evaluate(() => window.scrollBy(0, 700)); await shot(`${view}-einrichten-${s}-unten`); }
    }
    if (view === 'pc') {
      for (const m of ['projects', 'access', 'log', 'update', 'help', 'connect', 'first']) { await area('play'); await menu(m); await shot(`${view}-menue-${m}`); await closeDialogs(); }
      await area('play'); await page.evaluate(() => { document.querySelector('#tMenu').click(); }); await sleep(400); await shot(`${view}-menue`); await page.evaluate(() => document.querySelector('#tMenu').click());
    }
  }
} finally {
  await browser.close();
  console.log(`${n} Bilder in ${OUT}`, errors.length ? '\nFehler im Browser:\n' + [...new Set(errors)].join('\n') : '(keine Fehler im Browser)');
}
