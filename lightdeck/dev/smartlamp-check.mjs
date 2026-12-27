// LightDeck Console – Browser-Prüfung Smart-Home-Lampen im Raum (Birne, Leiste, Gradient-Leiste) auf Handy (390), Tablet hoch/quer
// und PC, mit Touch. Neue Datei (Apache-2.0). Startet die Hue-Attrappe mit den echten Geräten (Gradient Lightstrip, zwei E27-Birnen),
// koppelt, legt die Lampen automatisch an, dazu eine Smart-Home-Leiste und einen DMX-PAR (zum Vergleich) – und macht Bilder.
// LightDeck muss mit Plugin laufen wie bei lightdeck/dev/smarthome-check.mjs (Variablen aus lightdeck/dev/test-api.sh).
//   node lightdeck/dev/smartlamp-check.mjs [Zielordner]      LDC_SCALE=2: Bilder in doppelter Auflösung (für den User)
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startHueMock, AREA2_ID } from '../tests/huemock.mjs';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-smartlamp';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const SCALE = Number(process.env.LDC_SCALE || 1);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const results = [], errors = [];
const ok = (name, cond, info = '') => { results.push(`${cond ? '✔' : '✘'} ${name}${info ? ' – ' + info : ''}`); };

const mock = await startHueMock({ httpsPort: 9443, dtlsPort: 9444, mdnsPort: 9445 });
mock.addRealDevices();
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
let setupPage = null;
try {
  // ---------------------------------------------------------------- einrichten (über die API)
  setupPage = await browser.newPage();
  await setupPage.goto(BASE + '/app/');
  await setupPage.waitForFunction(() => window.ldc?.api.connected);
  await setupPage.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), PW);
  await sleep(1200); await setupPage.waitForFunction(() => window.ldc?.api.connected && window.ldc.api.can('admin'), { timeout: 15000 });
  const call = (m, p = {}) => setupPage.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  const hue = (s) => s.backends.find((b) => b.id === 'hue');
  // Wohnzimmer: 6 × 5 m, 2,6 m hoch, Sideboard unter dem Fernseher (Gradient-Leiste dahinter), Sofa, Couchtisch
  await call('project.extra.set', { key: 'simulator', value: { venue: { preset: 'hall', width: 6, depth: 5, height: 2.6, roof: 'flat', ceiling: true,
    walls: { front: true, back: true, left: true, right: true }, floorColor: '#6b5a48', wallColor: '#d8d2c4', ceilingColor: '#e8e4dc',
    camera: { yaw: 0.45, pitch: 0.32, dist: 4.6, tx: 0, ty: 1.1, tz: 1.6 },
    objects: [{ type: 'box', name: 'Sideboard', x: -1.07, y: 0, z: 0.35, w: 1.8, d: 0.45, h: 0.55, color: '#4a3a2c' },
      { type: 'screen', name: 'Fernseher', x: -1.07, y: 0.62, z: 0.14, w: 1.4, d: 0.05, h: 0.8, color: '#111318' },
      { type: 'box', name: 'Sofa', x: 0, y: 0, z: 4.2, w: 2.4, d: 0.9, h: 0.8, color: '#3c4a66' },
      { type: 'table', name: 'Couchtisch', x: 0, y: 0, z: 2.8, w: 1.1, d: 0.6, h: 0.45, color: '#6a5034' }] }, fixtures: {} } });
  mock.pressLink();
  await call('smarthome.pair', { address: '127.0.0.1:9443', bridgeId: 'ecb5fafffe1a2b3c' });
  for (let i = 0; i < 60 && !hue(await call('smarthome.status')).areas?.some((a) => a.id === AREA2_ID); i++) await sleep(250);
  await call('smarthome.area.set', { id: AREA2_ID });
  const created = await call('smarthome.lamps.create', {});
  ok('Lampen automatisch angelegt (Gradient + 2 Birnen)', created.created === 3, JSON.stringify(created.lamps.map((l) => [l.name, l.model, l.head])));
  const lamps = await call('fixture.list');
  const grad = lamps.find((f) => f.model === 'Gradient Lightstrip'), bulbs = lamps.filter((f) => f.model === 'White and Color Ambiance E27');
  // zum Vergleich: eine einfarbige Leiste (eingebauter Typ) und ein DMX-PAR
  const strip = (await call('fixture.add', { manufacturer: 'LightDeck', model: 'Smart-Home-Leiste', mode: 'Farbe + Weiß', name: 'Regal-Leiste', universe: 1, address: 100 })).fixtures[0];
  const lib = (await call('library.search', { q: 'generic rgbw' })).items.find((i) => !i.smarthome);
  const libMode = lib ? (await call('library.modes', { manufacturer: lib.manufacturer, model: lib.model })).modes[0].name : '';
  const par = lib ? (await call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: libMode, name: 'DMX-PAR', universe: 1, address: 1 })).fixtures[0] : null;
  // Plätze im Wohnzimmer: Birnen an der Decke, Gradient-Leiste hinter dem Fernseher, Regal-Leiste an der rechten Wand, PAR an der Decke
  const sim = (await call('project.extra.get', { key: 'simulator' })).value;
  const place = { [grad.id]: { x: -1.07, y: 1.05, z: 0.05, mount: 'floor', target: { x: -1.07, y: 1.05, z: -1 } },
    [bulbs[0].id]: { x: -1.6, y: 2.3, z: 3.2, mount: 'truss', aimTilt: 0 }, [bulbs[1].id]: { x: 1.4, y: 2.3, z: 1.6, mount: 'truss', aimTilt: 0 },
    [strip.id]: { x: 2.85, y: 1.7, z: 2.6, mount: 'floor', rotation: 90, target: { x: 3, y: 1.7, z: 2.6 } }, ...(par ? { [par.id]: { x: 0.6, y: 2.5, z: 3.6, mount: 'truss', aimTilt: 0 } } : {}) };
  await call('project.extra.set', { key: 'simulator', value: { ...sim, fixtures: Object.fromEntries(Object.entries(place).map(([k, p]) => [k, p])) } });
  const v = (fx, list) => list.map(([c, val]) => ({ fixture: fx, channel: c, value: val }));
  const rainbow = [[0, 255], ...[[255, 0, 0], [255, 140, 0], [255, 255, 0], [0, 255, 0], [0, 200, 255], [0, 0, 255], [200, 0, 255]].flatMap((rgb, k) => rgb.map((x, j) => [1 + k * 3 + j, x]))];
  await call('engine.override.set', { key: 'slcheck', values: [...v(grad.id, rainbow), ...v(bulbs[0].id, [[0, 255], [1, 255], [2, 150], [3, 40]]), ...v(bulbs[1].id, [[0, 200], [4, 0]]),
    ...v(strip.id, [[0, 255], [1, 0], [2, 120], [3, 255]]), ...(par ? v(par.id, [[0, 255], [3, 255]]) : [])] });
  ok('DMX-PAR zum Vergleich', !!par);

  // ---------------------------------------------------------------- Ansichten
  const views = [['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
    ['tabletquer', { width: 1180, height: 820, isMobile: true, hasTouch: true }], ['pc', { width: 1440, height: 900 }]];
  const only = process.env.LDC_VIEWS ? process.env.LDC_VIEWS.split(',') : null;
  for (const [view, vp] of views.filter(([x]) => !only || only.includes(x))) {
    const page = await browser.newPage();
    await bridgeDialogs(page);
    page.on('pageerror', (e) => errors.push(view + ': ' + e.message));
    await page.setViewport({ ...vp, deviceScaleFactor: SCALE });
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => window.ldc?.api.connected);
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), PW);
    await sleep(1200);
    await page.waitForFunction(() => window.ldc.st.show?.fixtures?.length >= 5 && !window.ldc.dbg().loading, { timeout: 15000 });
    const shot = async (n) => { await sleep(600); await page.screenshot({ path: `${OUT}/${view}-${n}.png` }); };
    const tapAt = async (x, y) => { if (vp.hasTouch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await sleep(500); };
    // Kopf-Chip „Smart Home“: Zustand „aktiv“ (Licht an), antippen → Feld mit Lampen, ⏹ Freigeben, ⚙ Einstellungen
    await page.waitForFunction(() => document.querySelector('#shChip.sh-on'), { timeout: 10000 }).catch(() => {});
    const chipBox = await page.$eval('#shChip', (b) => { const r = b.getBoundingClientRect(); return { hidden: b.hidden, cls: b.className, x: r.x, right: r.right, h: r.height, w: innerWidth, text: b.textContent.trim() }; });
    ok(`${view}: Kopf-Chip „aktiv“ sichtbar und im Bild`, !chipBox.hidden && /sh-on/.test(chipBox.cls) && chipBox.x >= 0 && chipBox.right <= chipBox.w, JSON.stringify(chipBox));
    const cb = await page.$eval('#shChip', (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await tapAt(cb[0], cb[1]);
    const pan = await page.$eval('#shPanel', (p) => { const r = p.getBoundingClientRect(); return { hidden: p.hidden, x: r.x, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight, text: p.textContent.replace(/\s+/g, ' ').trim() }; });
    ok(`${view}: Feld zum Chip (Zustand, Lampen, Freigeben) ganz im Bild`, !pan.hidden && pan.x >= 0 && pan.right <= pan.w + 1 && pan.bottom <= pan.h && /Freigeben/.test(pan.text) && /3/.test(pan.text), JSON.stringify(pan));
    await shot('00-chip-feld');
    await tapAt(5, vp.height - 5);
    await page.evaluate(() => document.querySelector('#areas button[data-area="room"]').click());
    await sleep(800);
    // Blickwinkel: von vorne-oben auf die Lampen
    await page.evaluate(() => { const c = window.ldc.st.show.venue.camera; Object.assign(c, { yaw: 0.45, pitch: 0.32, dist: 4.6, tx: 0, ty: 1.1, tz: 1.6 }); window.ldc.stage.dirty = true; });
    await shot('01-raum-3d');
    const info = await page.evaluate(() => window.ldc.st.show.fixtures.map((f) => ({ name: f.name, x: f.x, y: f.y, z: f.z, smart: !!f.qxf && (f.qxf.connector || f.qxf.manufacturer) })));
    ok(`${view}: Lampen im Raum`, info.length >= 5, JSON.stringify(info));
    // Gradient-Leiste antippen → Formular mit Bauform, Reichweite, Länge, Drehung
    const pos = await page.evaluate((id) => window.ldc.stage.screenOf('fx' + id), grad.id);
    const sv = await page.evaluate(() => { const s = document.querySelector('#stage canvas, canvas'); return !!s; });
    ok(`${view}: Raumbild da`, sv);
    if (pos) await tapAt(pos.x, pos.y);
    await shot('02-leiste-gewaehlt');
    const form = await page.evaluate(() => { const f = document.querySelector('#fxForm'); return { hidden: f.hidden, shape: f.elements.shape?.value, range: f.elements.range?.placeholder, len: f.elements.length?.placeholder, rot: f.elements.rotation?.value, smartShown: [...f.querySelectorAll('.smart')].some((e) => !e.hidden) }; });
    ok(`${view}: Formular zeigt Smart-Home-Felder`, pos && !form.hidden && form.smartShown, JSON.stringify(form));
    // Grundriss, Leiste drehen am Anfasser (Ausgangslage 0°: Leiste an der Stirnwand)
    await page.evaluate(async (id) => { const m = await import('/app/sim/smartlamp.js'); m.setRotation(window.ldc.st.show.fixtures.find((x) => x.id === 'fx' + id), 0); window.ldc.stage.dirty = true; }, grad.id);
    await page.evaluate(() => document.querySelector('#viewMode button[data-v="plan"]').click());
    await sleep(800);
    await shot('03-grundriss');
    const rot0 = await page.evaluate((id) => window.ldc.st.show.fixtures.find((f) => f.id === 'fx' + id).rotation || 0, grad.id);
    // Anfasser ⟳ am Ende der Leiste um 90° weiterziehen (Kreisbogen um die Mitte)
    const h = await page.evaluate((id) => {
      const s = window.ldc.stage, r = s.rotHit, f = window.ldc.st.show.fixtures.find((x) => x.id === 'fx' + id);
      if (!r) return null;
      const [cx, cy] = s.pp(f.x, f.z), rad = Math.hypot(r.x - cx, r.y - cy), a0 = Math.atan2(r.y - cy, r.x - cx);
      return Array.from({ length: 10 }, (_, i) => { const a = a0 + (i / 9) * Math.PI / 2; return s.clientOf(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); });
    }, grad.id);
    if (h) {
      if (vp.hasTouch) { await page.touchscreen.touchStart(h[0].x, h[0].y); for (const p of h.slice(1)) { await page.touchscreen.touchMove(p.x, p.y); await sleep(30); } await page.touchscreen.touchEnd(); }
      else { await page.mouse.move(h[0].x, h[0].y); await page.mouse.down(); for (const p of h.slice(1)) { await page.mouse.move(p.x, p.y); await sleep(30); } await page.mouse.up(); }
      await sleep(900);
    }
    const rot1 = await page.evaluate((id) => window.ldc.st.show.fixtures.find((f) => f.id === 'fx' + id).rotation || 0, grad.id);
    ok(`${view}: Leiste im Grundriss um 90° gedreht`, !!h && (rot1 - rot0 + 360) % 360 === 90, `${rot0} → ${rot1}`);
    await shot('04-gedreht');
    await page.evaluate(() => document.querySelector('#viewMode button[data-v="3d"]').click());
    await shot('05-gedreht-3d');
    // Gerätetypen › Smart Home
    await page.evaluate(() => document.querySelector('#areas button[data-area="setup"]').click()); await sleep(400);
    await page.evaluate(() => { const sel = document.querySelector('#setupNavSel'); const b = document.querySelector('#setupNav button[data-sub="types"]'); if (b && b.offsetParent) b.click(); else { sel.value = 'types'; sel.dispatchEvent(new Event('change')); } });
    await sleep(800);
    await page.evaluate(() => document.querySelector('#setupTypes [data-kind="smart"]')?.click());
    await sleep(900);
    const list = await page.$$eval('#setupTypes [data-list] .dtname', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    ok(`${view}: Gerätetypen › Smart Home`, list.some((x) => /Gradient Lightstrip/.test(x)) && list.some((x) => /White Ambiance E27/.test(x)) && !list.some((x) => /RGBW/.test(x)), list.join(' | '));
    await shot('06-geraetetypen-smarthome');
    const over = await page.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('#setupTypes *, #fxForm *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 2 && !e.closest('table, .ovfmenu'); }).slice(0, 3).map((e) => e.className || e.tagName).join(' '); });
    ok(`${view}: nichts läuft seitlich über`, !over, over);
    // Einrichten › Smart Home: erkannte Typen
    await page.evaluate(() => { const sel = document.querySelector('#setupNavSel'); const b = document.querySelector('#setupNav button[data-sub="smart"]'); if (b && b.offsetParent) b.click(); else { sel.value = 'smart'; sel.dispatchEvent(new Event('change')); } });
    await sleep(1200);
    ok(`${view}: Smart Home zeigt erkannte Typen`, await page.$eval('#setupSmart', (e) => /Gradient/.test(e.textContent) && /E27/.test(e.textContent)));
    await shot('07-smarthome-typen');
    // Hauptschalter „Smart Home aktiv“ aus → Chip „Smart Home aus“ (grau), wieder an
    if (view === 'pc' || view === 'handy') {
      await page.evaluate(() => { const c = document.querySelector('#shEnable'); c.scrollIntoView({ block: 'center' }); });
      const eb = await page.$eval('#shEnable', (c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await tapAt(eb[0], eb[1]);
      await page.waitForFunction(() => document.querySelector('#shChip.sh-off'), { timeout: 5000 }).catch(() => {});
      ok(`${view}: Hauptschalter aus → Chip „Smart Home aus“`, await page.$eval('#shChip', (b) => /sh-off/.test(b.className) && !b.hidden));
      await shot('08-smarthome-aus');
      const eb2 = await page.$eval('#shEnable', (c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await tapAt(eb2[0], eb2[1]);
      await page.waitForFunction(() => !document.querySelector('#shChip.sh-off'), { timeout: 5000 }).catch(() => {});
    }
    await page.close();
  }
} finally {
  if (setupPage) await setupPage.evaluate(async (keep) => {   // LDC_KEEP=1: Lampen und Raum stehen lassen (zum Ansehen)
    const api = window.ldc.api;
    if (!keep) await api.call('engine.override.clear', { key: 'slcheck' }).catch(() => {});
    if (!keep) {
      const st = await api.call('smarthome.status');
      for (const l of st.lamps) await api.call('fixture.remove', { id: l.fixture }).catch(() => {});
      for (const f of await api.call('fixture.list')) if (['Regal-Leiste', 'DMX-PAR'].includes(f.name)) await api.call('fixture.remove', { id: f.id }).catch(() => {});
      if (st.universe) await api.call('io.universe.remove', { universe: st.universe }).catch(() => {});
      await api.call('project.extra.set', { key: 'smarthome', value: null }).catch(() => {});
      await api.call('smarthome.forget').catch(() => {});
    }
  }, !!process.env.LDC_KEEP).catch(() => {});
  await browser.close();
  await mock.stop();
}
console.log(results.join('\n'));
if (errors.length) console.log('Seitenfehler:\n' + errors.join('\n'));
console.log(`Bilder: ${OUT}`);
process.exit(results.some((r) => r.startsWith('✘')) || errors.length ? 1 : 0);
