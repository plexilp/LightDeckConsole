// Bildschirmfotos zum eingebauten HTTPS (Einstellungen › System › HTTPS und Seite „Zertifikat installieren“) auf Handy (390),
// Tablet hoch/quer und PC – gegen ein laufendes LightDeck Console (lokaler Build, run.sh). Neue Datei für LightDeck Console (Apache-2.0).
//   node lightdeck/dev/https-shots.mjs [Zielordner]      (Standard /tmp/ldc-https-shots)
// Schaltet HTTPS für die Bilder ein und danach wieder aus.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const OUT = process.argv[2] || '/tmp/ldc-https-shots';
mkdirSync(OUT, { recursive: true });
const SIZES = {
  handy: { width: 390, height: 844, isMobile: true, hasTouch: true },
  tablet_hoch: { width: 820, height: 1180, isMobile: true, hasTouch: true },
  tablet_quer: { width: 1180, height: 820, isMobile: true, hasTouch: true },
  pc: { width: 1280, height: 800 },
};
const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: process.env.LDC_CHROME ? process.env : { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const page = await browser.newPage();
const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
try {
  await page.setViewport(SIZES.pc);
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  await api('https.enable', { on: true });
  for (const [name, vp] of Object.entries(SIZES)) {
    await page.setViewport(vp);
    await page.goto(BASE + '/app/#einstellungen/system');
    await page.waitForFunction(() => document.querySelector('#dlgSettings')?.open && /Port \d+/.test(document.querySelector('#stHttpsState')?.textContent || ''), { timeout: 15000 });
    await page.evaluate(() => document.querySelector('#stHttps').scrollIntoView({ block: 'start' }));
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `${OUT}/einstellungen-${name}.png` });
    const p2 = await browser.newPage();
    await p2.setViewport(vp);
    if (name === 'handy') await p2.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
    if (name === 'tablet_hoch') await p2.setUserAgent('Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36');
    await p2.goto(BASE + '/zertifikat');
    await p2.waitForSelector('#ztQr svg', { timeout: 8000 });
    await p2.screenshot({ path: `${OUT}/zertifikat-${name}.png`, fullPage: true });
    await p2.close();
  }
  // ausgeschaltet: Seite mit Hinweis
  await api('https.enable', { on: false });
  const p3 = await browser.newPage();
  await p3.setViewport(SIZES.handy);
  await p3.goto(BASE + '/zertifikat');
  await p3.waitForSelector('.ztoff', { timeout: 8000 });
  await p3.screenshot({ path: `${OUT}/zertifikat-aus-handy.png` });
  console.log('Bilder in', OUT);
} finally {
  await api('https.enable', { on: false }).catch(() => {});
  await browser.close();
}
