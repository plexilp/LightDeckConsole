// Browser-Test (Chromium über puppeteer-core) der Weboberfläche /app/ gegen ein laufendes LightDeck Console:
// Gast sieht nur, Admin importiert „Unsere Kirche“ aus dem DMX Simulator, Pads schalten Funktionen in der Engine,
// Bühne bekommt Ausgangswerte, Master und Blackout wirken, Layout aus dem Import ist da.
//   LDC=http://127.0.0.1:9999 LDC_ADMIN_PASSWORD=… node lightdeck/tests/web_live.test.mjs [screenshot.png]
// Chromium: LDC_CHROME (Pfad), sonst ~/chromeroot (siehe DMX Simulator tools/dev/chromium-userland.sh), gestartet über
// lightdeck/dev/chromium-reap.sh, damit im Container keine Zombie-Prozesse zurückbleiben. puppeteer-core: PUPPETEER_DIR.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';
import os from 'node:os';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';

const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const shot = process.argv[2];
const results = [];
const step = async (name, fn) => { try { await fn(); results.push(true); console.log('✔', name); } catch (e) { results.push(false); console.log('✘', name, '\n   ', e.message.split('\n')[0]); } };

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('../dev/chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote',
    '--renderer-process-limit=1', '--num-raster-threads=1', '--disable-extensions', '--disable-background-networking', '--disable-component-update'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/x86_64-linux-gnu/pulseaudio:${R}/usr/lib/chromium`,
    FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await step('Gast: Seite lädt, verbunden, nur ansehen', async () => {
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  assert.strictEqual(await page.evaluate(() => window.ldc.api.role), 'guest');
  assert.ok(await page.evaluate(() => document.body.classList.contains('readonly')), 'readonly');
  assert.strictEqual(await page.$eval('#roleName', (e) => e.textContent), 'Anmelden');
});

await step('Admin meldet sich an und importiert „Unsere Kirche“ aus dem DMX Simulator', async () => {
  await page.click('#tUser');
  await page.waitForSelector('#dlgLogin[open]');
  await page.click('#lgAccount summary');
  await page.type('#lgUser', 'admin'); await page.type('#lgPass', ADMIN_PW);
  await page.click('#lgOk');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  const r = await page.evaluate(async () => {
    const { ourChurchShow } = await import('./sim/demos.js');
    const { createLayout } = await import('./sim/layouts.js');
    const { importSimulatorShow } = await import('./js/simimport.js');
    const church = ourChurchShow();
    return importSimulatorShow(window.ldc.api, { ...church, layouts: [createLayout('Gottesdienst', church.functions)] });
  });
  assert.deepStrictEqual(r.warnings, []);
  assert.strictEqual(r.fixtures, 15); assert.strictEqual(r.functions, 10); assert.strictEqual(r.layouts, 1);
});

await step('Pads und Bühne zeigen die importierte Show', async () => {
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 10, { timeout: 15000 });
  const st = await page.evaluate(() => ({ fx: window.ldc.st.show.fixtures.length, layouts: window.ldc.st.layouts.map((l) => l.name), venue: window.ldc.st.show.venue.width }));
  assert.strictEqual(st.fx, 15); assert.deepStrictEqual(st.layouts, ['Gottesdienst']);
  assert.ok(st.venue > 5, 'Raum aus dem Import');
});

await step('Pad antippen startet die Szene in der Engine, Lampen leuchten', async () => {
  const name = await page.$eval('.pad.scene b', (e) => e.textContent);
  await page.click('.pad.scene');
  await page.waitForFunction(() => document.querySelector('.pad.scene.on'), { timeout: 5000 });
  await page.waitForFunction(() => [...window.ldc.st.store.universes.values()].some((b) => b.some((v) => v > 0)), { timeout: 5000 });
  const running = await page.evaluate(() => (window.ldc.api.call('function.list')).then((l) => l.filter((f) => f.running).map((f) => f.name)));
  assert.ok(running.includes(name.trim()), `läuft: ${running} / ${name}`);
});

await step('Master und Blackout wirken in der Engine', async () => {
  const box = await (await page.$('#fader')).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.5);
  await sleep(400);
  const gm = await page.evaluate(() => window.ldc.api.call('engine.get'));
  assert.ok(gm.grandMaster > 100 && gm.grandMaster < 160, 'Master ~50 %: ' + gm.grandMaster);
  await page.click('#bBlackout');
  await sleep(300);
  assert.strictEqual((await page.evaluate(() => window.ldc.api.call('engine.get'))).blackout, true);
  await page.click('#bBlackout');
  await sleep(300);
  assert.strictEqual((await page.evaluate(() => window.ldc.api.call('engine.get'))).blackout, false);
  await page.evaluate(() => window.ldc.api.call('engine.grandMaster.set', { value: 255 }));
});

await step('Layout „Gottesdienst“ wählen, Sprachbefehl als Text', async () => {
  const id = await page.evaluate(() => window.ldc.st.layouts[0].id);
  await page.select('#layoutSel', id);
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 10, { timeout: 5000 });
  const r = await page.evaluate(() => window.ldcCommand('alles aus'));
  assert.ok(r.actions.some((a) => a.kind === 'stopAll'), JSON.stringify(r));
  await sleep(500);
  const running = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.running).length));
  assert.strictEqual(running, 0);
});

await step('„Stimmung speichern“ legt eine Szene an und ins Layout, Rückgängig über das Menü', async () => {
  await page.evaluate(() => window.ldc.api.call('function.start', { id: window.ldc.st.show.functions.find((f) => f.type === 'scene').qlcFid }));
  await sleep(500);
  const answers = (d) => (d.type() === 'prompt' ? d.accept('Test-Stimmung') : d.dismiss());
  page.on('dialog', answers);
  const before = await page.evaluate(() => window.ldc.st.layouts[0].pages[0].items.length);
  await page.click('#tSnap');
  await page.waitForFunction(() => window.ldc.st.show.functions.some((f) => f.name === 'Test-Stimmung'), { timeout: 8000 });
  page.off('dialog', answers);
  await page.waitForFunction((n) => window.ldc.st.layouts[0].pages[0].items.length === n + 1, { timeout: 3000 }, before);
  await page.waitForFunction(() => [...document.querySelectorAll('.pad b')].some((b) => b.textContent === 'Test-Stimmung'), { timeout: 3000 });
  const sc = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Test-Stimmung')));
  const vals = (await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), sc.id)).values;
  assert.ok(vals.some((v) => v.value > 0), 'aufgenommene Werte');
  await page.click('#tMenu'); await page.click('#menu button[data-m="undo"]');
  await page.waitForFunction(() => !window.ldc.st.show.functions.some((f) => f.name === 'Test-Stimmung'), { timeout: 8000 });
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
});

await step('Bereich „Ablauf“: Chaser wählen, Start und Weiter schalten in der Engine', async () => {
  await page.click('#areas button[data-area="cue"]');
  await page.waitForFunction(() => !document.querySelector('#areaCue').hidden && document.querySelectorAll('#cueList li[data-step]').length > 0, { timeout: 5000 });
  const name = await page.$eval('#cueSel', (s) => s.options[s.selectedIndex].textContent);
  assert.strictEqual(name, 'Lobpreis Farbwechsel');
  assert.strictEqual(await page.$eval('#cueGo', (b) => b.textContent), 'Start ▶');
  await page.click('#cueGo');
  await page.waitForFunction(() => document.querySelector('#cueList li.cur'), { timeout: 5000 });
  const id = await page.evaluate(() => Number(document.querySelector('#cueSel').value));
  assert.strictEqual((await page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }), id)).running, true);
  await page.keyboard.press('PageDown');
  await sleep(400);
  const c = await page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }), id);
  assert.ok(c.running && c.step >= 1, 'weiter per Bild ↓: ' + c.step);
  assert.match(await page.$eval('#cueCur', (e) => e.textContent), /^\d+\. /);
});

await step('Bereich „Live“: Hinweise, was läuft (mit Stopp), Lampenliste', async () => {
  await page.click('#areas button[data-area="live"]');
  await page.waitForFunction(() => document.querySelectorAll('#lampList .lamp').length === 15, { timeout: 5000 });
  assert.ok(await page.$eval('#diag', (e) => e.children.length > 0));
  await page.waitForFunction(() => document.querySelector('#runningList button[data-stop]'), { timeout: 3000 });
  assert.ok(await page.$eval('#lampList', (e) => [...e.querySelectorAll('small')].some((s) => / %$/.test(s.textContent))), 'leuchtende Lampe in der Liste');
  // den Chaser stoppen (seine gerade laufende Schritt-Szene steht ebenfalls in der Liste)
  const chId = await page.evaluate(() => window.ldc.st.fnList.find((f) => f.type === 'Chaser').id);
  await page.waitForSelector(`#runningList button[data-stop="${chId}"]`, { timeout: 3000 });
  await page.click(`#runningList button[data-stop="${chId}"]`);
  await page.waitForFunction((i) => !document.querySelector(`#runningList button[data-stop="${i}"]`), { timeout: 3000 }, chId);
  await page.evaluate(() => window.ldc.api.call('engine.blackout.set', { on: true }));
  await page.waitForFunction(() => document.querySelector('#diag li.bad')?.textContent.includes('Blackout'), { timeout: 3000 });
  await page.evaluate(() => window.ldc.api.call('engine.blackout.set', { on: false }));
  await page.click('#areas button[data-area="play"]');
});

await step('Import mit Bibliotheksgerät (andere Schreibweise) und fehlender Definition', async () => {
  const r = await page.evaluate(async () => {
    const { importSimulatorShow } = await import('./js/simimport.js');
    const ch = (n) => Array.from({ length: n }, () => ({ role: 'other', head: 0 }));
    const show = { fixtures: [
      { id: 'a', name: 'Strobe links', universe: 1, address: 1, channels: ch(7), qxf: { manufacturer: 'eurolite', model: 'led super strobe abl', mode: '7 Channel' } },
      { id: 'b', name: 'Unbekannt', universe: 1, address: 20, channels: [{ role: 'dimmer', head: 0 }], qxf: { manufacturer: 'Gibt', model: 'Es nicht', mode: '1' } },
    ], functions: [], groups: [] };
    const res = await importSimulatorShow(window.ldc.api, show);
    const fx = await window.ldc.api.call('fixture.list');
    return { res, fx: fx.map((f) => [f.name, f.manufacturer, f.model, f.channels]) };
  });
  assert.strictEqual(r.res.fixtures, 2, JSON.stringify(r));
  assert.ok(/^euro ?lite$/i.test(r.fx[0][1]) && r.fx[0][2] === 'LED Super Strobe ABL' && r.fx[0][3] === 7, 'Bibliotheksgerät: ' + JSON.stringify(r.fx[0]));
  assert.strictEqual(r.fx[1][1], 'DMX Simulator', 'eigene Definition für das unbekannte Gerät');
  assert.ok(r.res.warnings.some((w) => /eigene Definition/.test(w)), JSON.stringify(r.res.warnings));
});

if (shot) {
  await page.evaluate(() => window.ldc.api.call('function.start', { id: window.ldc.st.show.functions.find((f) => f.type === 'scene').qlcFid }));
  await sleep(1200);
  await page.screenshot({ path: shot });
  console.log('Bild:', shot);
}

await step('keine Fehler im Browser', async () => { assert.deepStrictEqual(errors, []); });
await browser.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} Browser-Test(s) fehlgeschlagen` : `\nAlle ${results.length} Browser-Tests ok`);
process.exit(failed ? 1 : 0);
