// Bildschirmfotos: Einrichtungs-Assistent „In 5 Minuten zum Licht“ und Stimmungs-Paket (Paket 2) auf PC, Handy (390), Tablet hoch/quer.
// Gegen ein laufendes LightDeck Console (lokaler Build, lightdeck/dev/run.sh -w). Legt ein neues Projekt an!
//   node lightdeck/dev/rigwizard-shots.mjs [Zielordner] [--only=pc|phone|tabp|tabl]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import fs from 'node:fs';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--')) || '/tmp/ldc-p2';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
fs.mkdirSync(dir, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEWS = {
  pc: { width: 1280, height: 800, deviceScaleFactor: 1 },
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  tabp: { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  tabl: { width: 1180, height: 820, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
};

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const errors = [];
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  for (const [name, vp] of Object.entries(VIEWS)) {
    if (only && only !== name) continue;
    await page.setViewport(vp);
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
    await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
    await page.evaluate(() => window.ldc.api.call('project.new'));
    await sleep(1500);
    const shot = async (n) => { await sleep(400); await page.screenshot({ path: `${dir}/${name}-${n}.png` }); };
    const click = async (sel) => { await page.waitForSelector(sel, { visible: true, timeout: 10000 }); await page.$eval(sel, (e) => e.click()); };
    // Bedienen, leeres Projekt: Angebot des Assistenten
    await shot('0-leer');
    await click('[data-rigwizard]');
    await page.waitForSelector('#dlgRig[open]');
    await shot('1-raum');
    await click('[data-rwnext]');
    await page.waitForSelector('[data-rwq]');
    await page.type('[data-rwq]', 'stairville par 36');
    await page.waitForSelector('[data-rwhit]', { timeout: 10000 });
    await shot('2a-suche');
    await click('[data-rwhit="0"]');
    await page.waitForSelector('[data-rwtype="0"]');
    await click('[data-rwgeneric]');
    await click('[data-rwgen="moving"]');
    await page.waitForSelector('[data-rwtype="1"]');
    await shot('2b-lampen');
    await click('[data-rwnext]');
    await page.waitForSelector('[name="rwconn"]');
    await shot('3-anschluss');
    await click('[data-rwnext]');
    await page.waitForSelector('[data-rwnooverlap]', { timeout: 10000 });
    await shot('4-adressen');
    await click('[data-rwnext]');
    await page.waitForSelector('[data-rwpack]', { timeout: 10000 });
    await shot('5-stimmungen');
    await click('[data-rwpack="concert"]');
    await shot('5b-konzert');
    await click('[data-rwapply]');
    await page.waitForSelector('[data-rwapplied]', { timeout: 60000 });
    await shot('6-test');
    await click('[data-rwdone]');
    await sleep(1500);
    await shot('7-bedienen');
    // Stimmungs-Paket über Einrichten › Szenen
    await page.evaluate(() => window.ldc.moodPack.open({ pack: 'wedding' }));
    await page.waitForSelector('#dlgMood[open] [data-mpapply]');
    await shot('8-stimmungspaket');
    await page.evaluate(() => document.querySelector('#dlgMood').close());
  }
} finally {
  await browser.close();
  console.log(errors.length ? 'Fehler im Browser:\n' + errors.join('\n') : 'keine Fehler im Browser');
}
