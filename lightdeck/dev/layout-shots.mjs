// Bildschirmfotos zu Einstellungen › Aussehen (layout.js): Master-Leiste links/rechts, Bühne oben/links/rechts/aus,
// je Gerät (Handy, Tablet hoch/quer mit Touch, PC) und Bereich (Bedienen, Ablauf, Live, Einrichten, Raum), dazu Szenen-Editor mit
// „Im Raum auswählen“, Bearbeiten-Modus und Blackout-Rahmen. Gegen ein laufendes LightDeck Console mit frischem Test-Home:
//   LDC_HOME=~/ldctest-shots sh lightdeck/dev/run.sh -w &   dann   node lightdeck/dev/layout-shots.mjs /tmp/ldc-layout
// Neue Datei für LightDeck Console (Apache-2.0).
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-layout';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
const errors = [];
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  if (!(await page.evaluate(() => window.ldc.st.show?.functions?.length > 0))) {
    await page.evaluate(async () => {
      const { ourChurchShow } = await import('./sim/demos.js');
      const { createLayout } = await import('./sim/layouts.js');
      const { importSimulatorShow } = await import('./js/simimport.js');
      const church = ourChurchShow();
      await importSimulatorShow(window.ldc.api, { ...church, layouts: [createLayout('Gottesdienst', church.functions)] });
    });
    await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 15000 });
  }
  const setLayout = (l) => page.evaluate(async (v) => { const m = await import('./js/layout.js'); m.resetDeviceLayout(); m.setDeviceLayout(v); }, l);
  const area = async (a) => { await page.click(`#areas button[data-area="${a}"]`); await sleep(700); };
  const shot = async (name) => { await sleep(500); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log(`${OUT}/${name}.png`); };
  const DEVICES = [
    ['pc', { width: 1440, height: 900 }],
    ['tablet-quer', { width: 1180, height: 820, isMobile: true, hasTouch: true }],
    ['tablet-hoch', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
    ['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }],
  ];
  for (const [dev, vp] of DEVICES) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await page.reload(); await page.waitForFunction(() => window.ldc?.api.connected && window.ldc.st.show?.functions?.length > 0, { timeout: 15000 });
    await page.evaluate(() => { const p = window.ldc.st.prefs; p.stage = true; p.stagePhone = true; p.stageSetup = true; });
    const looks = dev === 'pc' || dev === 'tablet-quer'
      ? [['links-links', { master: 'left', stage: 'left' }], ['rechts-rechts', { master: 'right', stage: 'right' }], ['links-rechts', { master: 'left', stage: 'right' }]]
      : [['links-links', { master: 'left', stage: 'left' }]];   // schmal: muss aussehen wie bisher
    for (const [look, l] of looks) {
      await setLayout(l);
      for (const a of ['play', 'cue', 'live', 'setup', 'room']) { await area(a); await shot(`${dev}-${look}-${a}`); }
    }
    if (dev === 'pc' || dev === 'tablet-quer') {
      await setLayout({ master: 'left', stage: 'off' }); await area('play'); await shot(`${dev}-bühne-aus`);
      // Szenen-Editor: Lampen im Raum auswählen (Aufteilung bleibt die aus „Im Raum auswählen“, bei „rechts“ gespiegelt)
      await setLayout({ master: 'left', stage: 'right' });
      await area('setup');
      await page.evaluate(() => document.querySelector('#setupNav button[data-sub="scenes"]')?.click());
      await page.waitForSelector('#scList button[data-id]', { timeout: 8000 });
      await page.evaluate(() => document.querySelector('#scList button[data-id]').click());
      await sleep(800);
      await page.evaluate(() => document.querySelector('#scRoomPick')?.click());
      await sleep(800);
      await shot(`${dev}-szene-im-raum-rechts`);
      await page.evaluate(() => document.querySelector('#scRoomPick.on')?.click());
      // Bearbeiten-Modus und Blackout-Rahmen mit Bühne links
      await setLayout({ master: 'left', stage: 'left' });
      await area('play');
      await page.evaluate(() => document.querySelector('#tEdit')?.click()); await shot(`${dev}-bearbeiten`);
      await page.evaluate(() => document.querySelector('.editbar [data-e="done"]')?.click());
      await page.evaluate(() => document.querySelector('#bBlackout').click()); await shot(`${dev}-blackout`);
      await page.evaluate(() => document.querySelector('#bBlackout').click());
      // Einstellungen › Aussehen
      await page.click('#tMenu'); await page.evaluate(() => document.querySelector('#menu button[data-m="settings"]').click());
      await page.waitForSelector('#dlgSettings[open]');
      await page.evaluate(() => document.querySelector('#stLayStage').scrollIntoView({ block: 'center' }));
      await shot(`${dev}-einstellungen`);
      await page.evaluate(() => document.querySelector('#stDone').click());
    }
  }
  await page.evaluate(async () => (await import('./js/layout.js')).resetDeviceLayout());
} finally {
  await browser.close();
}
console.log(errors.length ? 'Fehler: ' + errors.join(' | ') : 'keine Fehler');
