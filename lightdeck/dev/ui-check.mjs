// Bilder und Sichtprüfung der Bedienelemente: Suche mit eigenen Inhalten, eigenes Auswahlfeld (uiselect.js), eigene Rückfragen
// (uidialog.js) – auf Handy (390), Tablet hochkant und quer (iPad) und PC, mit Touch auf Handy/Tablet.
// Gegen ein laufendes LightDeck Console mit frischem Test-Home (lightdeck/dev/run.sh -w):
//   node lightdeck/dev/ui-check.mjs <Zielordner> [--search] [--select] [--dialog]   (ohne Angabe: alles)
// Neue Datei für LightDeck Console (Apache-2.0). Legt beim ersten Gerät die Beispielkirche und ein paar eigene Dinge an.
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-ui';
const flags = process.argv.slice(3);
const want = (f) => !flags.some((x) => x.startsWith('--')) || flags.includes(f);
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const errors = [];
const DEVICES = [
  ['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }],
  ['tablet-hoch', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
  ['tablet-quer', { width: 1180, height: 820, isMobile: true, hasTouch: true }],
  ['pc', { width: 1280, height: 800, isMobile: false, hasTouch: false }],
];
let prepared = false;
try {
  for (const [dev, vp] of DEVICES) {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(dev + ': ' + e.message));
    await bridgeDialogs(page);
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 20000 });
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
    await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 8000 }).catch(() => {});
    if (!prepared) {
      await page.evaluate(async () => {
        const api = window.ldc.api;
        if ((await api.call('fixture.list')).length) return;
        const { ourChurchShow } = await import('./sim/demos.js'); const { createLayout } = await import('./sim/layouts.js'); const { importSimulatorShow } = await import('./js/simimport.js');
        const c = ourChurchShow(); await importSimulatorShow(api, { ...c, layouts: [createLayout('Gottesdienst', c.functions), createLayout('Gemeindefest', c.functions)] });
      });
      await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
      await page.evaluate(async () => {
        const api = window.ldc.api;
        if ((await api.call('palette.list')).some((p) => p.name === 'Gotteslob-Gold')) return;   /* schon vorbereitet */
        const sc = (await api.call('function.list')).filter((f) => f.type === 'Scene').map((f) => f.id);
        const ch = (await api.call('chaser.create', { name: 'Lied: Großer Gott, wir loben dich', steps: [{ function: sc[0] }, { function: sc[1] }] })).id;
        await api.call('project.extra.set', { key: 'songs', value: [{ id: 'k1', title: 'Großer Gott, wir loben dich', folder: '', base: sc[0], chaser: ch, parts: [], order: [] },
          { id: 'k2', title: 'Gott ist gegenwärtig', folder: '', base: sc[1], chaser: null, parts: [], order: [] }] });
        await api.call('palette.create', { type: 'Color', name: 'Gotteslob-Gold', values: ['#ffbb33'] });
        await api.call('show.create', { name: 'Gottesdienst-Show' });
        const g = await api.call('chaser.create', { name: 'Gottesdienst 4. Advent', steps: [{ function: sc[0] }, { function: sc[1] }] });
        await api.call('project.extra.set', { key: 'servicePlans', value: [{ id: 'pl1', name: 'Gottesdienst Heiligabend', chaser: g.id, date: new Date().toISOString(), rows: [] }] });
        await api.call('project.extra.set', { key: 'schedules', value: [{ name: 'Glocken vor dem Gottesdienst', days: [7], time: '09:45', action: 'start', function: sc[0], enabled: true }] });
      });
      await sleep(1500);
      prepared = true;
      await page.reload();
      await page.waitForFunction(() => window.ldc?.api.connected && window.ldc.st.show.functions.length > 0, { timeout: 20000 });
      await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 8000 }).catch(() => {});
    }
    await sleep(1200);
    const click = (sel) => page.evaluate((x) => { const e = document.querySelector(x); if (e) e.click(); return !!e; }, sel);
    const tap = async (sel) => {
      const r = await page.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
      if (!r) throw new Error('nicht gefunden: ' + sel);
      if (vp.hasTouch) await page.touchscreen.tap(r.x, r.y); else await page.mouse.click(r.x, r.y);
    };
    const area = async (a) => { await click(`#areas button[data-area="${a}"]`); await sleep(700); };
    const shot = async (name) => {
      await sleep(500);
      const file = `${OUT}/${name}-${dev}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    };
    if (want('--search')) {
      await area('play');
      await page.evaluate(() => window.ldc.orient.palette());
      await page.waitForFunction(() => document.querySelector('#dlgPalette').open, { timeout: 5000 });
      await page.keyboard.type('gott');
      await page.waitForFunction(() => [...document.querySelectorAll('#palList .pl-kind')].some((k) => k.textContent === 'Plan'), { timeout: 8000 });
      await shot('suche-gott');
      const kinds = await page.$$eval('#palList button[data-pi]', (l) => l.map((b) => b.querySelector('.pl-kind').textContent + ': ' + b.querySelector('.pl-label').textContent));
      console.log('  Treffer „gott“:', kinds.join(' | '));
      await page.evaluate(() => { const q = document.querySelector('#palQ'); q.value = ''; q.dispatchEvent(new Event('input')); });
      await page.keyboard.type('rgbw');
      await page.waitForFunction(() => [...document.querySelectorAll('#palList .pl-kind')].some((k) => k.textContent === 'Gerätetyp'), { timeout: 5000 }).catch(() => {});
      await shot('suche-geraetetyp');
      await page.keyboard.press('Escape');
    }
    if (want('--select')) {
      await area('setup');
      await sleep(800);
      if (await page.$('#setupNavSel + .uisel:not([hidden]), .subnavsel .uisel-btn')) {
        const vis = await page.evaluate(() => { const b = document.querySelector('.subnavsel .uisel-btn'); return !!b && b.offsetParent !== null; });
        if (vis) {
          await shot('auswahl-zu');
          await tap('.subnavsel .uisel-btn');
          await page.waitForSelector('.uisel-pop:not([hidden])', { timeout: 3000 });
          await shot('auswahl-offen');
          await page.keyboard.press('Escape');
        }
      }
      // Layout (Bedienen) und Ablauf: gleiche Auswahl
      for (const [a, sel, name] of [['play', '#playBar .uisel-btn', 'layout'], ['cue', '.cuehead .uisel-btn', 'ablauf']]) {
        await area(a);
        await sleep(600);
        if (!await page.$(sel)) { console.log('  fehlt:', sel); continue; }
        await tap(sel);
        await page.waitForSelector('.uisel-pop:not([hidden])', { timeout: 3000 });
        await shot('auswahl-' + name);
        if (vp.hasTouch) { await page.touchscreen.tap(5, 5); } else await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.uisel-pop:not([hidden])'), { timeout: 3000 });
      }
    }
    if (want('--dialog')) {
      await area('play');
      const open = (kind) => page.evaluate((k) => {
        const d = window.ldc.dialogs;
        if (k === 'alert') d.alert('Das Projekt wurde gespeichert.', { title: 'Gespeichert' });
        if (k === 'confirm') d.confirm('Szene „Warm“ löschen? Sie wird auch aus 2 Abläufen entfernt.', { danger: true, ok: 'Löschen' });
        if (k === 'prompt') d.prompt('Name der neuen Szene:', 'Szene 7');
      }, kind);
      for (const k of ['alert', 'confirm', 'prompt']) {
        await page.evaluate(() => { window.ldc.dialogs.bridge = false; });
        await open(k);
        await page.waitForSelector('dialog.uidlg[open]', { timeout: 3000 });
        await shot('dialog-' + k);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('dialog.uidlg[open]'), { timeout: 3000 });
      }
      await page.evaluate(() => { window.ldc.dialogs.bridge = true; });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
if (errors.length) { console.log('Fehler auf der Seite:\n' + errors.join('\n')); process.exitCode = 1; }
