// Bildschirmfotos „Folien zuordnen“ (eine PowerPoint-Datei mit allen Liedern, js/slidemapui.js): Liste mit Vorschlag, geöffnete
// Folie (Lied/Teil/Art), Ziehen per Finger – Handy (390), Tablet hoch/quer, PC. Gegen ein laufendes LightDeck (run.sh).
//   node lightdeck/dev/slidemap-shots.mjs [Ordner]     (Standard /tmp/slshots)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/slshots';
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const VIEWS = { handy: { width: 390, height: 844, isMobile: true, hasTouch: true }, tablet_hoch: { width: 820, height: 1180, isMobile: true, hasTouch: true },
  tablet_quer: { width: 1180, height: 820, isMobile: true, hasTouch: true }, pc: { width: 1280, height: 800 } };

const browser = await puppeteer.launch({
  executablePath: fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const errors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ ...VIEWS.pc, deviceScaleFactor: 1 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  // Beispiel: drei Lieder im Gottesdienst-Ablauf, eine Datei ohne Titel mit Lesung, leerer Folie und Ende „Amen“
  await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = async (name) => (await api.call('scene.create', { name })).id;
    const v = await sc('Strophe warm'), c = await sc('Refrain hell'), b = await sc('Bridge blau');
    const step = (f) => ({ function: f, hold: null });
    const mk = async (name, steps) => (await api.call('chaser.create', { name: 'Lied: ' + name, steps: steps.map(step) })).id;
    const a = await mk('Licht der Welt', [v, c, v, c]), m = await mk('Meer der Gnade', [v, c, v, c, b, c]), s = await mk('Segne uns, o Herr', [v, v, c]);
    const P = (id, kind, name, scene) => ({ id, kind, name, scene });
    await api.call('project.extra.set', { key: 'songs', value: [
      { id: 'l', title: 'Licht der Welt', base: v, chaser: a, parts: [P('v', 'verse', 'Strophe', v), P('c', 'chorus', 'Refrain', c)], order: ['v', 'c', 'v', 'c'] },
      { id: 'm', title: 'Meer der Gnade', base: v, chaser: m, parts: [P('v', 'verse', 'Strophe', v), P('c', 'chorus', 'Refrain', c), P('b', 'bridge', 'Bridge', b)], order: ['v', 'c', 'v', 'c', 'b', 'c'] },
      { id: 's', title: 'Segne uns, o Herr', base: v, chaser: s, parts: [P('v1', 'verse', 'Strophe 1', v), P('v2', 'verse', 'Strophe 2', v), P('c', 'chorus', 'Refrain', c)], order: ['v1', 'v2', 'c'] }] });
    await api.call('chaser.create', { name: 'Gottesdienst 3. Advent', steps: [a, m, s].map(step) });
    await api.call('project.extra.set', { key: 'presentation', value: { enabled: true, source: 'powerpoint', follow: 'parts', manual: 'pause', fade: 1 } });
    const T = {
      lv1: 'Am Morgen bricht der Tag heran\nDie Dunkelheit muss weichen\nDein Strahl erhellt den Lebensplan\nwir sehen deine Zeichen',
      lc: 'Du bist das Licht der Welt\ndas Licht, das niemals fällt\nDu leuchtest hell in uns hinein\nDu wirst mein Leuchten sein',
      lv2: 'Wenn Schatten auf die Seele fällt\nund Nacht das Herz umgibt\ndann strahlt dein Glanz durch diese Welt\nweil uns dein Leuchten liebt',
      mv1: 'Ich stand am Ufer, still und leer\nund sah die Wellen kommen\nDie Brandung rief mich übers Meer\nich hab sie angenommen',
      mc: 'Gnade wie ein weites Meer\nWellen tragen mich zu dir\nTiefe Gnade, Gnade so schwer\nflutet über mir',
      mv2: 'Die Stürme toben um das Boot\ndie Gischt will mich verschlingen\ndoch du bist Anker in der Not\nich will von Rettung singen',
      mb: 'Ozean, Ozean\nunendlich tief und weit\nOzean der Barmherzigkeit',
      les: 'Lesung: Jesaja 40, 1–11\nTröstet, tröstet mein Volk, spricht euer Gott',
      sv1: 'Behüte uns auf allen Wegen\nbewahre uns vor Leid\nbegleite uns mit deinem Segen\nin Zeit und Ewigkeit',
      sv2: 'Schenk Frieden unseren Häusern\nschenk Ruhe unsrer Stadt\nlass Liebe wachsen, Hoffnung keimen\nwo niemand Hoffnung hat',
      sc: 'Segne uns, o Herr, segne uns\nlass leuchten dein Gesicht\nSegne uns, o Herr, segne uns\nund gib uns dein Licht',
    };
    const slides = [T.lv1, T.lc, T.lv2, T.lc, T.lc, T.mv1, T.mc, T.mv2, T.mc, T.mb, T.mc, '', T.les, '', T.sv1, T.sv2, T.sc, T.sc, 'Amen, Amen'].map((t) => ({ t, b: !t }));
    const k = await api.call('presentation.key.get');
    await fetch('/api/v2/present', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LightDeck-Key': k.key },
      body: JSON.stringify({ source: 'powerpoint', song: 'Gottesdienst', slide: 7, index: 7, file: { name: 'Gottesdienst 3. Advent.pptx', fp: 'a1b2c3d4e5f60718', count: slides.length }, slides }) });
  });
  for (const [name, vp] of Object.entries(VIEWS)) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await sleep(400);
    await page.click('#areas button[data-area="setup"]');
    await page.evaluate(() => { const b = document.querySelector('#setupNav button[data-sub="present"]'); if (b && b.offsetParent) b.click(); else { const s = document.querySelector('#setupNavSel'); s.value = 'present'; s.dispatchEvent(new Event('change')); } });
    await page.waitForFunction(() => document.querySelectorAll('#setupPresent .slrow').length === 19, { timeout: 8000 });
    await page.evaluate(() => document.querySelector('#setupPresent [data-slmap]').scrollIntoView({ block: 'start' }));
    await sleep(600);
    await page.screenshot({ path: `${OUT}/${name}-liste.png` });
    // Folie 10 antippen (Touch auf Handy/Tablet): Lied, Teil ab hier, Art
    const row = await page.$('#setupPresent .slrow[data-i="9"]');
    await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(200);
    if (vp.hasTouch) await row.tap(); else await row.click();
    await page.waitForSelector('#setupPresent .slact', { timeout: 4000 });
    await page.evaluate(() => document.querySelector('#setupPresent .slact').scrollIntoView({ block: 'center' }));
    await sleep(400);
    await page.screenshot({ path: `${OUT}/${name}-folie-offen.png` });
    await page.evaluate(() => document.querySelector('#setupPresent .slrow[data-i="9"]').click());   // wieder zu
    // Ziehen mit dem Finger: Grenze von „Segne uns“ eine Folie nach oben und wieder zurück (▼)
    if (vp.hasTouch) {
      const grip = await page.$('#setupPresent .slsong[data-head="14"] .slgrip');
      await grip.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await sleep(200);
      const g = await grip.boundingBox(), t = await (await page.$('#setupPresent .slrow[data-i="13"]')).boundingBox();
      await page.touchscreen.touchStart(g.x + g.width / 2, g.y + g.height / 2);
      await page.touchscreen.touchMove(t.x + 60, t.y + t.height / 2);
      await page.screenshot({ path: `${OUT}/${name}-ziehen.png` });
      await page.touchscreen.touchEnd();
      await sleep(800);
      const moved = await page.evaluate(() => window.ldc.api.call('presentation.slides.get', { fp: 'a1b2c3d4e5f60718' }).then((r) => r.file.slides[13].n === 1));
      console.log(name, 'Ziehen per Finger:', moved ? 'ok' : 'NICHT verschoben');
      if (moved) await page.evaluate(() => document.querySelector('#setupPresent .slsong[data-head="13"] [data-mv="1"]')?.click());
      await sleep(800);
    }
  }
  console.log('Bilder in', OUT, errors.length ? 'Fehler: ' + errors.join(' | ') : '');
} finally {
  await browser.close();
}
