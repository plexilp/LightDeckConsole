// Bilder der Farbfelder (Szenen) und Vorschau-Streifen (RGB-Muster) auf Handy, Tablet hoch/quer und PC – gegen ein laufendes
// LightDeck Console mit frischem Test-Home (run.sh, LDC_ADMIN_PASSWORD). Lädt „Unsere Kirche“ bzw. ein Beispiel (--example=festsaal)
// und legt ein paar RGB-Muster auf vorhandene Gruppen.
//   node lightdeck/dev/swatch-shots.mjs /tmp/out [--example=festsaal]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import fs from 'node:fs';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const args = process.argv.slice(2);
const outDir = args.find((a) => !a.startsWith('--')) || '/tmp/ldc-swatch';
const example = (args.find((a) => a.startsWith('--example=')) || '').slice(10);
fs.mkdirSync(outDir, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEWS = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, tabhoch: { width: 820, height: 1180, isMobile: true, hasTouch: true },
  tabquer: { width: 1180, height: 820, isMobile: true, hasTouch: true }, pc: { width: 1280, height: 800 } };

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
  await page.setViewport({ ...VIEWS.pc, deviceScaleFactor: 1 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  await page.evaluate(async (ex) => {
    const { createLayout } = await import('./sim/layouts.js');
    const { importSimulatorShow } = await import('./js/simimport.js');
    let show;
    if (ex) { const { EXAMPLES } = await import('./sim/examples.js'); show = EXAMPLES[ex].build(); }
    else { const { ourChurchShow } = await import('./sim/demos.js'); show = ourChurchShow(); }
    await importSimulatorShow(window.ldc.api, { ...show, layouts: show.layouts || [createLayout('Test', show.functions)] });
  }, example);
  await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
  // RGB-Muster auf die Gruppen
  const made = await page.evaluate(async () => {
    const api = window.ldc.api;
    const groups = await api.call('group.list');
    const algos = ['One By One', 'Regenbogen', 'Plasma', 'Farbwelle', 'Random Single', 'Text'];
    const cols = [['#ff2000', '#0040ff'], [], ['#ff00c8', '#00e5ff'], ['#ffb000', '#7a2cff'], ['#ffffff'], ['#00ff60', '#003020']];
    const out = [];
    for (let i = 0; i < algos.length && groups.length; i++) {
      const g = groups[i % groups.length];
      try { out.push(await api.call('matrix.create', { name: algos[i] + ' – ' + g.name, group: g.id, algorithm: algos[i], ...(cols[i].length ? { colors: cols[i] } : {}) })); } catch (e) { out.push(e.message); }
    }
    if (out[0]?.id !== undefined) await api.call('function.start', { id: out[0].id });
    return out.map((m) => m.id ?? m);
  });
  console.log('Muster:', made.join(', '));
  await sleep(1500);
  const go = async (sub) => {
    await page.evaluate(() => document.querySelector('#areas button[data-area="setup"]')?.click());
    await sleep(400);
    await page.evaluate((s) => document.querySelector(`#setupNav button[data-sub="${s}"]`)?.click(), sub);
    await sleep(1800);
  };
  for (const [name, vp] of Object.entries(VIEWS)) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await sleep(500);
    for (const sub of ['scenes', 'matrix']) {
      await go(sub);
      // Überlauf prüfen: keine Zeile breiter als die Liste
      const over = await page.evaluate((s) => { const l = document.querySelector(s === 'scenes' ? '#scList' : '#mxList');
        return [...l.querySelectorAll('button[data-id]')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim().slice(0, 30)); }, sub);
      const file = `${outDir}/${example || 'kirche'}-${sub}-${name}.png`;
      await page.screenshot({ path: file });
      console.log(file, over.length ? 'ÜBERLAUF: ' + over.join(' | ') : '');
    }
  }
  // Suche auf der Startseite von Einrichten: Szenen mit Farbfeld
  await page.setViewport({ ...VIEWS.pc, deviceScaleFactor: 1 });
  await go('home');
  await page.focus('#homeQ');
  await page.keyboard.type(example ? 'e' : 'Lobpreis');
  await sleep(900);
  await page.evaluate(() => document.querySelector('#homeQ').scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: `${outDir}/${example || 'kirche'}-suche-pc.png` });
  console.log('Suche: Farbfelder', await page.$$eval('#homeHits .scsw', (l) => l.length));
} finally {
  await browser.close();
  console.log(errors.length ? 'Fehler: ' + errors.join(' | ') : 'keine Seitenfehler');
}
