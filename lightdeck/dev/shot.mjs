// Bildschirmfoto der Weboberfläche gegen ein laufendes LightDeck Console (lokaler Build, siehe run.sh).
//   node lightdeck/dev/shot.mjs bild.png [--phone|--tablet] [--area=play|cue|live] [--church] [--start=<Funktions-ID>]
//   --click=s1,s2   nacheinander diese Elemente anklicken (CSS-Selektoren)
//   --js=f.js  Skript im Browser ausführen (vor --area/--click)
//   --full     ganze Seite (nicht nur den sichtbaren Ausschnitt)
//   --login    als Admin anmelden (auch bei --church und --start)
//   --church   meldet sich als Admin an (LDC_ADMIN_PASSWORD) und importiert „Unsere Kirche“ aus dem DMX Simulator
// Chromium wie in lightdeck/tests/web_live.test.mjs (~/chromeroot über den Subreaper).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--')) || '/tmp/ldc-shot.png';
const opt = (k) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : (args.includes('--' + k) ? true : undefined); };
const BASE = process.env.LDC || 'http://127.0.0.1:9999';

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
  await page.setViewport(opt('phone') ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
    : opt('tablet') ? { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { width: 1280, height: 800, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept().catch(() => {}));   // Bestätigungsfenster würden die Seite blockieren
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  if (opt('church') || opt('start') !== undefined || opt('login')) {
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
    await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
    await page.waitForFunction(() => window.ldc.st.fnList.length > 0 || !window.ldc.st.show, { timeout: 10000 }).catch(() => {});
  }
  if (opt('church')) {
    await page.evaluate(async () => {
      const { ourChurchShow } = await import('./sim/demos.js');
      const { createLayout } = await import('./sim/layouts.js');
      const { importSimulatorShow } = await import('./js/simimport.js');
      const church = ourChurchShow();
      await importSimulatorShow(window.ldc.api, { ...church, layouts: [createLayout('Gottesdienst', church.functions)] });
    });
    await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 15000 });
  }
  if (opt('start') !== undefined) await page.evaluate((id) => window.ldc.api.call('function.start', { id: Number(id) }), opt('start'));
  // --js=datei.js: Skript im Browser ausführen (async, z. B. Layout anlegen), danach weiter
  if (opt('js')) { const fs = await import('node:fs'); await page.evaluate(`(async () => { ${fs.readFileSync(opt('js'), 'utf8')} })()`); await new Promise((r) => setTimeout(r, 800)); }
  if (opt('area')) await page.click(`#areas button[data-area="${opt('area')}"]`);
  for (const sel of String(opt('click') || '').split(',').filter(Boolean)) { await page.click(sel); await new Promise((r) => setTimeout(r, 300)); }
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: out, fullPage: !!opt('full') });
  console.log('Bild:', out, errors.length ? 'Fehler: ' + errors.join(' | ') : '');
} finally {
  await browser.close();
}
