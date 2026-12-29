// Bildschirmfotos Paket 5 (Licht folgt der Präsentation): Einrichten › Gottesdienst › Präsentation und die Folgen-Leiste in
// Bedienen › Ablauf – Handy (390), Tablet hoch/quer, PC. Gegen ein laufendes LightDeck (run.sh, Admin-Passwort LDC_ADMIN_PASSWORD).
//   node lightdeck/dev/present-shots.mjs [Ordner]     (Standard /tmp/p5shots)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/p5shots';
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
  // Beispiel: zwei Lieder mit Teilen, Stimmungen, Präsentation über den PowerPoint-Helfer
  await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = async (name) => (await api.call('scene.create', { name })).id;
    const v = await sc('Strophe warm'), c = await sc('Refrain hell'), b = await sc('Bridge blau'), les = await sc('Lesung'), an = await sc('Ansage');
    const step = (f) => ({ function: f, hold: null });
    const a = (await api.call('chaser.create', { name: 'Lied: Großer Gott', steps: [v, c, v, c, b].map(step) })).id;
    const l = (await api.call('chaser.create', { name: 'Lied: Laudato si', steps: [c, v, c].map(step) })).id;
    await api.call('project.extra.set', { key: 'songs', value: [
      { id: 's1', title: 'Großer Gott, wir loben dich', base: v, chaser: a, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: v }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: c }, { id: 'b', kind: 'bridge', name: 'Bridge', scene: b }], order: ['v', 'c', 'v', 'c', 'b'] },
      { id: 's2', title: 'Laudato si', base: c, chaser: l, parts: [{ id: 'c', kind: 'chorus', name: 'Refrain', scene: c }, { id: 'v', kind: 'verse', name: 'Strophe', scene: v }], order: ['c', 'v', 'c'] }] });
    await api.call('project.extra.set', { key: 'presentMap', value: { songs: [{ source: 'openlp', ref: 'x', title: 'Te Deum (deutsch)', song: 's1' }], parts: [{ label: 'Tag', kind: 'ending' }] } });
    await api.call('project.extra.set', { key: 'presentation', value: { enabled: true, source: 'powerpoint', follow: 'parts', manual: 'pause', learn: true, otherMood: an, readingMood: les, fade: 2, songMoods: true, rules: [] } });
  });
  const ev = (song, part) => page.evaluate((s, p) => window.ldc.api.call('presentation.event', { song: s, part: p, source: 'powerpoint' }), song, part);
  for (const [name, vp] of Object.entries(VIEWS)) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await sleep(400);
    // Einrichten › Präsentation mit Hinweis „unbekanntes Lied“
    await ev('Herr, deine Güte reicht', 'Strophe 1');
    await page.click('#areas button[data-area="setup"]');
    await page.evaluate(() => { const b = document.querySelector('#setupNav button[data-sub="present"]'); if (b && b.offsetParent) b.click(); else { const s = document.querySelector('#setupNavSel'); s.value = 'present'; s.dispatchEvent(new Event('change')); } });
    await page.waitForFunction(() => !document.querySelector('#setupPresent [data-unknown]').hidden && /[0-9a-f]{64}/.test(document.querySelector('#setupPresent [data-helper]').textContent), { timeout: 8000 });
    await page.evaluate(() => { document.querySelectorAll('#setupPresent details.morefold').forEach((d) => { d.open = true; }); window.scrollTo(0, 0); });
    await page.setViewport({ ...vp, height: 3200, deviceScaleFactor: 1 });   // ganze Seite (die Bereiche scrollen selbst)
    await sleep(700);
    await page.screenshot({ path: `${OUT}/${name}-einrichten.png` });
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    // Bedienen › Ablauf: folgt, Teil
    await page.click('#areas button[data-area="cue"]');
    await ev('Großer Gott, wir loben dich', 'Refrain');
    await page.waitForFunction(() => /Refrain/.test(document.querySelector('#presentChip')?.textContent || ''), { timeout: 5000 });
    await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('.area, main').forEach((e) => { e.scrollTop = 0; }); document.querySelector('#presentChip').scrollIntoView({ block: 'nearest' }); });
    await sleep(600);
    await page.screenshot({ path: `${OUT}/${name}-ablauf-folgt.png` });
    // unbekanntes Lied
    await ev('Ein neues Lied', 'Verse 1');
    await page.waitForSelector('#presentChip [data-pfsel]', { timeout: 5000 });
    await page.evaluate(() => document.querySelector('#presentChip').scrollIntoView({ block: 'center' }));
    await sleep(400);
    await page.screenshot({ path: `${OUT}/${name}-ablauf-unbekannt.png` });
    // Hand: pausiert
    await ev('Großer Gott, wir loben dich', 'Strophe 2');
    await page.evaluate(() => window.ldc.api.call('song.next'));
    await page.waitForFunction(() => document.querySelector('#presentChip')?.classList.contains('paused'), { timeout: 5000 });
    await page.evaluate(() => document.querySelector('#presentChip').scrollIntoView({ block: 'center' }));
    await sleep(400);
    await page.screenshot({ path: `${OUT}/${name}-ablauf-hand.png` });
    await page.evaluate(() => window.ldc.api.call('presentation.follow', { on: true }));
  }
  console.log('Bilder in', OUT, errors.length ? 'Fehler: ' + errors.join(' | ') : '');
} finally {
  await browser.close();
}
