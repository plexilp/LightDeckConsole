// LightDeck Console – Browser-Prüfung Smart Home (Philips Hue, Stufe H1) auf Handy (390), Tablet hoch/quer und PC, mit Touch.
// Neue Datei (Apache-2.0). Startet die Hue-Attrappe (lightdeck/tests/huemock.mjs) selbst; LightDeck muss mit Plugin und
// den Variablen aus lightdeck/dev/test-api.sh laufen (LDC_PLUGIN_DIR, LDC_SMARTHOME_TEST=1, LDC_SMARTHOME_MDNS, …_HUE_STREAM_PORT, …_GRACE_MS).
//   node lightdeck/dev/smarthome-check.mjs [Zielordner]
// Prüft: Seite Einrichten › Smart Home (Suchen, Koppeln, Bereich, Als Lampen anlegen), Kopf-Knopf „⏹ Hue“ erscheint bei
// laufendem Stream, liegt im Bild, Antippen gibt frei; Nachfrage beim Schließen (beforeunload); kein Überlaufen zur Seite.
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startHueMock } from '../tests/huemock.mjs';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-smarthome';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const results = [], errors = [];
const ok = (name, cond, info = '') => { results.push(`${cond ? '✔' : '✘'} ${name}${info ? ' – ' + info : ''}`); };

const mock = await startHueMock({ httpsPort: 9443, dtlsPort: 9444, mdnsPort: 9445 });
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
try {
  const views = [['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
    ['tabletquer', { width: 1180, height: 820, isMobile: true, hasTouch: true }], ['pc', { width: 1440, height: 900 }]];
  let first = true;
  const only = process.env.LDC_VIEWS ? process.env.LDC_VIEWS.split(',') : null;   // z. B. LDC_VIEWS=tablet,pc
  for (const [view, vp] of views.filter(([v]) => !only || only.includes(v))) {
    const page = await browser.newPage();
    await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
    page.on('pageerror', (e) => errors.push(view + ': ' + e.message));
    await page.setViewport(vp);
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => window.ldc?.api.connected);
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), PW);
    await sleep(1200);
    const call = (m, p = {}) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
    const status = () => call('smarthome.status');
    const hue = (s) => s.backends.find((b) => b.id === 'hue');
    const shot = async (n) => { await sleep(400); await page.screenshot({ path: `${OUT}/${view}-${n}.png` }); };
    const sub = async (s) => {
      await page.evaluate(() => document.querySelector('#areas button[data-area="setup"]').click()); await sleep(400);
      await page.evaluate((x) => { const sel = document.querySelector('#setupNavSel'); const b = document.querySelector(`#setupNav button[data-sub="${x}"]`); if (b && b.offsetParent) b.click(); else { sel.value = x; sel.dispatchEvent(new Event('change')); } }, s);
      await sleep(900);
    };
    const overflow = () => page.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('#setupSmart *, header *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 2 && !e.closest('table, .ovfmenu, .menu, #connPanel'); }).slice(0, 3).map((e) => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().right)).join(' '); });
    const tap = async (sel) => {
      const [x, y] = await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      if (vp.hasTouch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await sleep(700);
    };

    if (first) {   // sauberer Anfang (z. B. nach einem abgebrochenen Lauf)
      const st0 = await status();
      for (const l of st0.lamps) await call('fixture.remove', { id: l.fixture });
      if (st0.universe) await call('io.universe.remove', { universe: st0.universe });
      await call('project.extra.set', { key: 'smarthome', value: null });
      await call('smarthome.forget');
    }
    await sub('smart');
    if (first) {
      // Einrichten über die Seite selbst (Touch): suchen, Knopf drücken, koppeln, Lampen anlegen
      await shot('01-leer');
      ok(`${view}: Seite Smart Home sichtbar`, await page.$eval('#setupSmart', (e) => !e.hidden && e.textContent.includes('Hue')));
      await tap('#setupSmart [data-sh="discover"]');
      await page.waitForFunction(() => document.querySelector('#setupSmart [data-pair]'), { timeout: 8000 }).catch(() => {});
      await shot('02-gefunden');
      ok(`${view}: Bridge gefunden (mDNS)`, !!(await page.$('#setupSmart [data-pair]')));
      mock.pressLink();
      await tap('#setupSmart [data-pair]');
      await page.waitForFunction(() => /Stehlampe/.test(document.querySelector('#setupSmart').textContent), { timeout: 10000 }).catch(() => {});
      await shot('03-gekoppelt');
      ok(`${view}: gekoppelt, Bereich mit Lampen`, hue(await status()).paired);
      await tap('#setupSmart [data-sh="create"]');
      await page.waitForFunction(() => document.querySelector('#setupSmart .shlamps'), { timeout: 8000 }).catch(() => {});
      ok(`${view}: Als Lampen anlegen`, (await status()).lamps.length === 3);
      first = false;
    }
    // Licht an → Stream läuft → Kopf-Knopf
    const lamps = (await status()).lamps;
    await call('smarthome.resume');
    await call('engine.override.set', { key: 'shcheck-' + view, values: [{ fixture: lamps[0].fixture, channel: 0, value: 255 }, { fixture: lamps[0].fixture, channel: 2, value: 200 }] });
    await page.waitForFunction(() => document.querySelector('#shChip.sh-on'), { timeout: 10000 }).catch(() => {});
    await sleep(800);
    await shot('04-stream');
    const chip = await page.$eval('#shChip', (b) => { const r = b.getBoundingClientRect(); return { hidden: b.hidden, x: Math.round(r.x), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: innerWidth, text: b.textContent.trim() }; });
    ok(`${view}: Kopf-Knopf „⏹ Hue“ sichtbar und ganz im Bild`, !chip.hidden && chip.x >= 0 && chip.right <= chip.w && chip.top >= 0, JSON.stringify(chip));
    if (vp.hasTouch) ok(`${view}: Kopf-Knopf groß genug zum Tippen`, chip.h >= 34, 'Höhe ' + chip.h);
    ok(`${view}: nichts läuft seitlich über`, !(await overflow()), await overflow());
    ok(`${view}: Seite zeigt „Stream läuft“`, await page.$eval('#setupSmart .shstate', (e) => e.classList.contains('on')));
    // andere Bereiche: Knopf bleibt sichtbar
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()); await sleep(500);
    ok(`${view}: Kopf-Knopf auch in „Bedienen“`, await page.$eval('#shChip', (b) => !b.hidden && b.getBoundingClientRect().width > 0));
    await shot('05-bedienen');
    // Nachfrage beim Schließen (beforeunload) – nur nach einer Berührung der Seite (sonst lässt Chromium sie weg)
    let asked = '';
    page.once('dialog', async (d) => { asked = d.type(); await d.dismiss(); });
    await tap('#areas button[data-area="play"]');
    await page.close({ runBeforeUnload: true }).catch(() => {});
    await sleep(800);
    ok(`${view}: beim Schließen fragt der Browser nach`, asked === 'beforeunload', asked || 'keine Nachfrage');
    // Seite ist noch offen (abgelehnt) → Knopf antippen gibt frei
    const stopsBefore = mock.st.stops;
    if (process.env.LDC_DEBUG) console.log(view, 'vor dem Antippen', JSON.stringify((({ state, inUse, hold, active }) => ({ state, inUse, hold, active }))(hue(await status()))));
    await tap('#shChip');   // Kopf-Chip öffnet das Feld mit ⏹ Freigeben
    await tap('#shPanel [data-shp="release"]');
    if (process.env.LDC_DEBUG) for (let i = 0; i < 6; i++) { console.log(view, 'nach', i, JSON.stringify((({ state, inUse, hold, active }) => ({ state, inUse, hold, active }))(hue(await status()))), mock.st.events.slice(-3)); await sleep(300); }
    await page.waitForFunction(() => document.querySelector('#shChip.sh-hold'), { timeout: 5000 }).catch(() => {});
    await sleep(500);
    const s = hue(await status());
    ok(`${view}: Antippen gibt frei (Stream beendet, Sperre bis „alles aus“)`, s.hold && !s.inUse && mock.st.stops > stopsBefore, JSON.stringify({ hold: s.hold, inUse: s.inUse, stops: mock.st.stops }));
    await shot('06-freigegeben');
    await sub('smart');
    await shot('07-seite-freigegeben');
    // nach dem Freigeben: keine Nachfrage mehr
    asked = '';
    page.once('dialog', async (d) => { asked = d.type(); await d.accept(); });
    await call('engine.override.clear', { key: 'shcheck-' + view });
    await page.close({ runBeforeUnload: true });
    await sleep(600);
    ok(`${view}: ohne Stream keine Nachfrage beim Schließen`, asked === '', asked);
  }
} finally {
  // aufräumen wie smarthome.test.mjs
  const page = await browser.newPage();
  await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected);
  await page.evaluate(async (pw) => {
    const api = window.ldc.api; await api.login({ user: 'admin', password: pw }).catch(() => {});
    const st = await api.call('smarthome.status');
    for (const l of st.lamps) await api.call('fixture.remove', { id: l.fixture }).catch(() => {});
    if (st.universe) await api.call('io.universe.remove', { universe: st.universe }).catch(() => {});
    await api.call('project.extra.set', { key: 'smarthome', value: null }).catch(() => {});
    await api.call('smarthome.forget').catch(() => {});
  }, PW).catch(() => {});
  await browser.close();
  await mock.stop();
}
console.log(results.join('\n'));
if (errors.length) console.log('Seitenfehler:\n' + errors.join('\n'));
console.log(`Bilder: ${OUT}`);
process.exit(results.some((r) => r.startsWith('✘')) || errors.length ? 1 : 0);
