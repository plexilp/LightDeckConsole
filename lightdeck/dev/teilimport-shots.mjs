// Bildschirmfotos Teil-Import und Geräte-Bibliothek (Handy, Tablet hoch/quer, PC) gegen ein laufendes LightDeck Console (run.sh).
//   node lightdeck/dev/teilimport-shots.mjs [Ordner]   (Standard /tmp/ldc-teilimport)
// Baut per API ein Quell-Projekt (Lied, Layout, Plan, Kanalgruppe), lädt es als Datei in „⊕ Aus anderem Projekt übernehmen“,
// hakt ein Lied an (Abhängigkeiten kommen automatisch), zeigt Konflikte/Zusammenfassung und das Ergebnis; dazu die Lieder-Bibliothek
// und Einrichten › Gerätetypen mit „Auf diesem Gerät“.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-teilimport';
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const sleep = (t) => new Promise((r) => setTimeout(r, t));
mkdirSync(OUT, { recursive: true });

const VIEWS = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, tabhoch: { width: 820, height: 1180, isMobile: true, hasTouch: true },
  tabquer: { width: 1180, height: 820, isMobile: true, hasTouch: true }, pc: { width: 1280, height: 800, hasTouch: true } };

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
  // Quelle bauen und als Datei ablegen, dann ein Ziel-Projekt mit Namenskonflikten
  const src = await page.evaluate(async () => {
    const api = window.ldc.api, c = (m, p) => api.call(m, p);
    await c('project.new'); await new Promise((r) => setTimeout(r, 1500));
    for (let i = 0; i < 4; i++) await c('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Par ' + (i + 1), universe: 1, address: 1 + i * 3, channels: 3 });
    const ids = (await c('fixture.list')).map((f) => f.id);
    const grp = await c('group.create', { name: 'Bühne', fixtures: ids });
    const base = await c('scene.create', { name: 'Ankommen (Basis)', values: ids.map((id) => ({ fixture: id, channel: 0, value: 180 })), autoLayouts: false });
    const part = await c('scene.create', { name: 'Ankommen › Refrain', values: ids.map((id) => ({ fixture: id, channel: 2, value: 220 })), autoLayouts: false });
    const ch = await c('chaser.create', { name: 'Lied: Ankommen', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] });
    const warm = await c('scene.create', { name: 'Warm', values: ids.map((id) => ({ fixture: id, channel: 0, value: 255 })), autoLayouts: false });
    await c('project.extra.set', { key: 'songs', value: [{ id: 'sAnk', title: 'Ankommen', base: base.id, chaser: ch.id, parts: [{ id: 'p1', kind: 'chorus', name: 'Refrain', color: '#ff7a00', scene: part.id, changes: { colors: [{ group: grp.id, color: '#ff7a00' }] } }], order: ['p1'] }] });
    await c('project.extra.set', { key: 'layouts', value: [{ id: 'lyB', name: 'Bühne', pages: [{ id: 'pg', name: 'Seite 1', items: [{ id: 'i1', type: 'fn', fn: String(warm.id) }] }] }] });
    return { xml: (await c('project.export')).xml };
  });
  writeFileSync(`${OUT}/quelle.qxw`, src.xml);
  await page.evaluate(async () => {
    const api = window.ldc.api;
    await api.call('project.new');
    await new Promise((r) => setTimeout(r, 1500));
    await api.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Par 1', universe: 1, address: 1, channels: 3 });
    await api.call('scene.create', { name: 'Warm', values: [{ fixture: 0, channel: 0, value: 255 }], autoLayouts: false });
    await api.call('project.extra.set', { key: 'layouts', value: [{ id: 'lyX', name: 'Bühne', pages: [{ id: 'p', name: 'S', items: [] }] }] });
  });
  await sleep(1500);

  for (const [name, vp] of Object.entries(VIEWS)) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await sleep(400);
    // Teil-Import: Baum mit automatisch mitgenommenen Abhängigkeiten
    await page.evaluate(() => document.getElementById('pjMerge').click());
    await page.waitForSelector('#dlgMerge[open] #pmFile');
    await (await page.$('#pmFile')).uploadFile(`${OUT}/quelle.qxw`);
    await page.waitForSelector('#dlgMerge [data-kind="songs"][data-id="sAnk"]', { timeout: 10000 })
      .catch(async (e) => { await page.screenshot({ path: `${OUT}/fehler.png` }); throw e; });
    await page.evaluate(() => document.querySelector('#dlgMerge [data-kind="songs"][data-id="sAnk"]').click());
    await page.waitForSelector('#dlgMerge [data-kind="functions"]:disabled:checked', { timeout: 5000 });
    await sleep(300);
    await page.screenshot({ path: `${OUT}/${name}-1-baum.png` });
    await page.evaluate(() => document.querySelector('#dlgMerge [data-kind="layouts"][data-id="lyB"]').click());
    await page.evaluate(() => document.querySelector('#dlgMerge [data-next]').click());
    await page.waitForSelector('#dlgMerge [data-step2]:not([hidden]) .pmsum');
    await sleep(300);
    await page.screenshot({ path: `${OUT}/${name}-2-konflikte.png` });
    if (name === 'pc') {
      await page.evaluate(() => document.querySelector('#dlgMerge [data-go]').click());
      await page.waitForSelector('#dlgMerge [data-res]:not([hidden])', { timeout: 10000 });
      await sleep(300);
      await page.screenshot({ path: `${OUT}/${name}-3-ergebnis.png` });
    }
    await page.evaluate(() => document.getElementById('dlgMerge').close());
    // Lieder-Bibliothek
    await page.evaluate(() => { document.querySelector('#areas button[data-area="setup"]')?.click(); });
    await sleep(300);
  }
  // Lied in die Bibliothek legen, Bibliothek ansehen (alle Größen)
  await page.evaluate(async () => {
    const { buildSongFile } = await import('./js/songtransfer.js');
    const songs = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value || [];
    if (songs[0]) await window.ldc.api.call('library.songs.put', { name: songs[0].title, data: await buildSongFile(window.ldc.api, [songs[0]]), overwrite: true });
  });
  for (const [name, vp] of Object.entries(VIEWS)) {
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await page.evaluate(() => { document.querySelector('#areas button[data-area="setup"]')?.click(); });
    await sleep(300);
    await page.evaluate(() => document.querySelector('#setupNav button[data-sub="songs"]')?.click());
    await page.waitForSelector('#setupSongs [data-libins]', { timeout: 8000 });
    await page.evaluate(() => document.querySelector('#setupSongs [data-libins]').click());
    await page.waitForSelector('#dlgSongLib[open] [data-file]', { timeout: 8000 });
    await page.evaluate(() => document.querySelector('#dlgSongLib [data-file]').click());
    await page.waitForFunction(() => !document.querySelector('#dlgSongLib [data-ins]').disabled, { timeout: 8000 });
    await sleep(300);
    await page.screenshot({ path: `${OUT}/${name}-4-bibliothek.png` });
    await page.evaluate(() => document.getElementById('dlgSongLib').close());
    await page.evaluate(() => document.querySelector('#setupNav button[data-sub="types"]')?.click());
    await page.waitForSelector('#setupTypes [data-src="device"]', { timeout: 8000 });
    await page.evaluate(() => document.querySelector('#setupTypes [data-src="device"]').click());
    await sleep(800);
    await page.screenshot({ path: `${OUT}/${name}-5-geraetetypen.png` });
  }
  console.log('Bilder in', OUT, errors.length ? 'Fehler: ' + errors.join(' | ') : '');
} finally {
  await browser.close();
}
