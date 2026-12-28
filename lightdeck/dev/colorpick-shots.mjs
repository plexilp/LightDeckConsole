// Bilder der Farbauswahl › Farbe holen (Kamera mit Fadenkreuz, Farbe aus Bild, Hinweis ohne HTTPS) auf Handy, Tablet hoch/quer und PC –
// gegen ein laufendes LightDeck Console mit frischem Test-Home (run.sh, LDC_ADMIN_PASSWORD). Kamera: Ersatzkamera von Chromium
// (--use-fake-device-for-media-stream), Bild: im Browser erzeugtes PNG. Prüft nebenbei, dass die Live-Vorschau die Ausgabe ändert.
//   node lightdeck/dev/colorpick-shots.mjs /tmp/out
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import fs from 'node:fs';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const outDir = process.argv[2] || '/tmp/ldc-colorpick';
fs.mkdirSync(outDir, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEWS = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, phonequer: { width: 844, height: 390, isMobile: true, hasTouch: true },
  tabhoch: { width: 820, height: 1180, isMobile: true, hasTouch: true }, tabquer: { width: 1180, height: 820, isMobile: true, hasTouch: true }, pc: { width: 1280, height: 800 } };

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const errors = [];
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewport({ ...VIEWS.pc, deviceScaleFactor: 1 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  const has = await page.evaluate(() => window.ldc.st.show?.fixtures?.length || 0);
  if (!has) {
    await page.evaluate(async () => {
      const { createLayout } = await import('./sim/layouts.js');
      const { importSimulatorShow } = await import('./js/simimport.js');
      const { ourChurchShow } = await import('./sim/demos.js');
      const show = ourChurchShow();
      await importSimulatorShow(window.ldc.api, { ...show, layouts: [createLayout('Test', show.functions)] });
    });
    await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
  }
  // Szene mit einer Gruppe aus RGB-Lampen, läuft
  const { sc, g } = await page.evaluate(async () => {
    const api = window.ldc.api;
    const rgb = new Set(window.ldc.st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue')).map((f) => f.qlcId));
    const g = (await api.call('group.list')).filter((x) => x.fixtures.length && x.fixtures.every((id) => rgb.has(id))).sort((a, b) => a.fixtures.length - b.fixtures.length)[0];
    const s = await api.call('scene.create', { name: 'Farbe-holen ' + Date.now() });
    const fl = await api.call('fixture.list');
    const values = fl.filter((f) => g.fixtures.includes(f.id)).flatMap((f) => Array.from({ length: f.channels }, (_, ch) => ({ fixture: f.id, channel: ch, value: 0 })));
    await api.call('scene.values.set', { id: s.id, values, groups: [g.id] });
    await api.call('function.start', { id: s.id });
    return { sc: s, g };
  });
  await page.evaluate(() => document.querySelector('#areas button[data-area="setup"]')?.click());
  await sleep(500);
  await page.evaluate(() => document.querySelector('#setupNav button[data-sub="scenes"]')?.click());
  await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: 8000 }, sc.id);
  const gsel = `#scEdit .scgcard[data-grp="${g.id}"] .grpcolor`;
  const openScene = async () => {
    for (let k = 0; k < 5; k++) {
      await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
      if (await page.waitForSelector(gsel, { timeout: 3000 }).then(() => true, () => false)) break;
      if (k === 4) { await page.screenshot({ path: outDir + '/fehler.png' }); throw new Error('Szene öffnet nicht: ' + await page.evaluate(() => document.querySelector('#scEdit')?.innerHTML.slice(0, 600))); }
    }
  };
  await openScene();
  const out = () => page.evaluate(async (fid) => {
    const f = (await window.ldc.api.call('fixture.list')).find((x) => x.id === fid);
    const v = (await window.ldc.api.call('universe.values', { universe: f.universe })).values;
    return v.slice(f.address - 1, f.address - 1 + f.channels).join(',');
  }, g.fixtures[0]);
  const makePng = () => page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
    const x = c.getContext('2d');
    x.fillStyle = 'rgb(150,50,55)'; x.fillRect(0, 0, 600, 900);
    x.fillStyle = 'rgb(70,90,140)'; x.fillRect(600, 0, 600, 450);
    x.fillStyle = 'rgb(220,170,140)'; x.fillRect(600, 450, 600, 450);
    const b = await new Promise((r) => c.toBlob(r, 'image/png'));
    const inp = document.querySelector('.colorpop [data-pickfile]');
    const dt = new DataTransfer(); dt.items.add(new File([b], 'test.png', { type: 'image/png' }));
    inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const openPop = async () => {
    await page.evaluate(() => document.querySelector('.colorpop:not([hidden]) [data-close]')?.click());
    await page.evaluate((s) => document.querySelector(s).click(), gsel);
    await page.waitForSelector('.colorpop:not([hidden]) [data-pick="cam"]', { timeout: 3000 });
  };
  for (const [name, vp] of Object.entries(VIEWS)) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await sleep(600);
    if (!await page.$(gsel)) await openScene();
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), gsel);
    await openPop();
    await page.screenshot({ path: `${outDir}/pop-${name}.png` });
    // Kamera (Ersatzkamera)
    const before = await out();
    await page.evaluate(() => document.querySelector('.colorpop [data-pick="cam"]').click());
    await page.waitForFunction(() => /^#/.test(document.querySelector('.cpick .cpkhex')?.textContent || ''), { timeout: 8000 });
    await sleep(1200);
    const during = await out();
    await page.screenshot({ path: `${outDir}/kamera-${name}.png` });
    await page.evaluate(() => document.querySelector('.cpick .cpkbtns [data-k="cancel"]').click());
    await sleep(600);
    const after = await out();
    console.log(name, 'Kamera: Ausgabe', before, '→', during, '→ Abbrechen', after, before === after ? 'ok' : 'ANDERS');
    // Bild
    await openPop();
    await makePng();
    await page.waitForFunction(() => /^#/.test(document.querySelector('.cpick .cpkhex')?.textContent || ''), { timeout: 8000 });
    const st = await (await page.$('.cpick .cpkstage')).boundingBox();
    if (vp.hasTouch) await page.touchscreen.tap(st.x + st.width * 0.7, st.y + st.height * 0.3);
    else { await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2); await page.mouse.down(); await page.mouse.move(st.x + st.width * 0.7, st.y + st.height * 0.3, { steps: 5 }); await page.mouse.up(); }
    await sleep(500);
    console.log(name, 'Bild:', await page.$eval('.cpick .cpkhex', (e) => e.textContent), await out());
    await page.screenshot({ path: `${outDir}/bild-${name}.png` });
    await page.evaluate(() => document.querySelector('.cpick .cpkbtns [data-k="cancel"]').click());
    // Hinweis ohne HTTPS
    await openPop();
    await page.evaluate(() => { window.__sc = Object.getOwnPropertyDescriptor(window, 'isSecureContext'); Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true }); document.querySelector('.colorpop [data-pick="cam"]').click(); });
    await page.waitForSelector('.cpick .cpkhint', { timeout: 3000 });
    await page.screenshot({ path: `${outDir}/hinweis-${name}.png` });
    await page.evaluate(() => { if (window.__sc) Object.defineProperty(window, 'isSecureContext', window.__sc); else delete window.isSecureContext; document.querySelector('.cpick [data-k="cancel"]').click(); });
    await page.evaluate(() => document.querySelector('.colorpop:not([hidden]) [data-close]')?.click());
  }
  await page.evaluate((i) => window.ldc.api.call('function.stop', { id: i }).then(() => window.ldc.api.call('function.delete', { id: i })), sc.id);
} finally {
  await browser.close();
}
console.log(errors.length ? 'Fehler im Browser:\n' + errors.join('\n') : 'keine Fehler im Browser');
