// Vorher/Nachher-Bilder für das Redesign (lightdeck/docs/redesign/…): wichtige Ansichten auf Handy, Tablet quer (Lenovo) und PC.
// Gegen ein laufendes LightDeck Console mit frischem Test-Home (lightdeck/dev/run.sh -w):
//   node lightdeck/dev/redesign-shots.mjs <Zielordner> <vorher|nachher> [--extra]
// Legt beim ersten Gerät die Beispielkirche mit Liedern und einem Gottesdienst-Ablauf an. Bilder mit deviceScaleFactor 1, PNG;
// zu große Bilder (> 300 KB) werden verkleinert aufgenommen.
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-redesign';
const PREFIX = process.argv[3] || 'vorher';
const EXTRA = process.argv.includes('--extra');   // zusätzlich: Werkzeug-Menü, Bearbeiten-Modus
const R2 = process.argv.includes('--r2');         // Stufe R2: Menü, Einstellungen (alle Reiter), Zugang, Projekte/Versionen, Speicher-Anzeige
const R3 = process.argv.includes('--r3');         // Stufe R3: Einrichten-Start, Suche, Brotkrumen, Absprung Lied → Basis mit Rückweg, Befehlspalette
const R4 = process.argv.includes('--r4');         // Stufe R4: Lied-Editor oben (Anspielen), Basis-Karte, geteilte Basis, Szenen-Editor als Schublade
const R5 = process.argv.includes('--r5');         // Stufe R5: Durchgang alle Seiten (Geräte, Szenen, RGB-Muster, Abläufe, Shows, Planer, Live, Raum) + leere Zustände
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars', '--renderer-process-limit=1', '--num-raster-threads=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const errors = [];
const DEVICES = [
  ['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }],
  ['tablet', { width: 1340, height: 800, isMobile: true, hasTouch: true }],
  ['pc', { width: 1280, height: 800, isMobile: false, hasTouch: false }],
];
let prepared = false;
try {
  // erst alle Ansichten ohne Lieder-Editor (der kann die Lieder beim Öffnen umbauen), dann die Editoren
  for (const phase of [1, 2]) for (const [dev, vp] of DEVICES) {
    const page = await browser.newPage();
    await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
    page.on('pageerror', (e) => errors.push(dev + ': ' + e.message));
    page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? (d.defaultValue() || 'Test') : undefined).catch(() => {}));
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 20000 });
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
    await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 8000 }).catch(() => {});
    if (!prepared) {
      if (R3 || R4) await page.evaluate(() => { window.ldcShotsR3 = true; });
      if (R4) await page.evaluate(() => { window.ldcShotsR4 = true; });
      await page.evaluate(async () => {
        if ((await window.ldc.api.call('fixture.list')).length) return;
        const { ourChurchShow } = await import('./sim/demos.js'); const { createLayout } = await import('./sim/layouts.js'); const { importSimulatorShow } = await import('./js/simimport.js');
        const c = ourChurchShow(); await importSimulatorShow(window.ldc.api, { ...c, layouts: [createLayout('Gottesdienst', c.functions)] });
      });
      await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
      await sleep(1500);
      await page.evaluate(async () => {
        const api = window.ldc.api;
        const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').map((f) => f.qlcFid);
        const s = (i) => sc[i % sc.length];
        const step = (f) => ({ function: f, hold: null });
        const songs = [
          ['k1', 'Großer Gott, wir loben dich', [s(0), s(1), s(0), s(2)]],
          ['k2', 'Laudato si', [s(1), s(3), s(1), s(3)]],
          ['k3', 'Herr, deine Liebe', [s(2), s(4)]],
        ];
        const value = [];
        for (const [id, title, steps] of songs) {
          const ch = (await api.call('chaser.create', { name: 'Lied: ' + title, steps: steps.map(step) })).id;
          value.push({ id, title, folder: '', base: steps[0], chaser: ch,
            parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: steps[0], changes: {}, fadeMs: 0, effects: [], coll: null },
              { id: 'c', kind: 'chorus', name: 'Refrain', scene: steps[1], color: '#e08a1e', changes: {}, fadeMs: 0, effects: [], coll: null }],
            order: steps.length > 2 ? ['v', 'c', 'v', 'c'] : ['v', 'c'] });
        }
        if (window.ldcShotsR3) for (const x of value) for (const p of x.parts) p.scene = null;   /* R3: Teil-Szenen rechnet der Lied-Editor aus der Basis */
        if (window.ldcShotsR4) {   /* R4: „Laudato si“ teilt sich die Basis mit „Großer Gott“; Refrain etwas heller */
          value[1].base = value[0].base;
          for (const x of value) x.parts[1].changes = { energy: 2 };
        }
        await api.call('project.extra.set', { key: 'songs', value });
        await api.call('chaser.create', { name: 'Gottesdienst 4. Advent', steps: [
          { function: s(0), hold: null, note: 'Einzug' }, { function: s(1), hold: null, note: 'Begrüßung' }, { function: s(2), hold: null, note: 'Lesung' },
          { function: s(3), hold: null, note: 'Predigt' }, { function: s(4), hold: null, note: 'Fürbitten' }, { function: s(0), hold: null, note: 'Segen' }] });
      });
      if (R2) {   // benanntes Projekt mit Versionen von Hand und automatisch
        await page.evaluate(async () => {
          const api = window.ldc.api, wait = (t) => new Promise((r) => setTimeout(r, t));
          await api.call('project.autosave.set', { minutes: 0 });
          await api.call('project.save', { name: 'Unsere Kirche' });
          for (let i = 0; i < 4; i++) {
            await wait(1100);
            await api.call('scene.create', { name: 'Version ' + i });
            await api.call('project.save', i === 1 ? { name: 'Unsere Kirche' } : { autosave: true });
          }
          await api.call('project.autosave.set', { mode: 'change' }).catch(() => api.call('project.autosave.set', { minutes: 5 }));
        });
      }
      if (R5) {   // ein RGB-Muster über die erste Gruppe und eine Show mit zwei Szenen (die Beispielkirche hat keine)
        await page.evaluate(async () => {
          const api = window.ldc.api, fns = window.ldc.st.show.functions;
          const groups = await api.call('group.list').catch(() => []);
          const m = await api.call('matrix.create', { name: 'Lauflicht Wände' });
          if (groups[0]) await api.call('matrix.update', { id: m.id, group: groups[0].id }).catch(() => {});
          const sc = fns.filter((f) => f.type === 'scene').map((f) => f.qlcFid);
          const sh = await api.call('show.create', { name: 'Krippenspiel' });
          await api.call('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: sc[0], start: 0, duration: 8000 }, { function: sc[1], start: 8000, duration: 12000 }, { function: sc[2], start: 20000, duration: 6000 }] }] }).catch(() => {});
        });
      }
      await sleep(1500);
      prepared = true;
      await page.reload();
      await page.waitForFunction(() => window.ldc?.api.connected && window.ldc.st.show.functions.length > 0, { timeout: 20000 });
      await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 8000 }).catch(() => {});
    }
    await sleep(1200);
    const click = (sel) => page.evaluate((x) => { const e = document.querySelector(x); if (e) e.click(); return !!e; }, sel);
    const area = async (a) => { await click(`#areas button[data-area="${a}"]`); await sleep(700); };
    const sub = async (s) => {
      await area('setup');
      await page.evaluate((x) => { const sel = document.querySelector('#setupNavSel'); const b = document.querySelector(`#setupNav button[data-sub="${x}"]`); if (b && b.offsetParent) b.click(); else { sel.value = x; sel.dispatchEvent(new Event('change')); } }, s);
      await sleep(1200);
    };
    const shot = async (name) => {
      await sleep(700);
      const file = `${OUT}/${PREFIX}-${name}-${dev}.png`;
      for (const scale of [1, 0.85, 0.7, 0.55]) {
        await page.screenshot({ path: file, clip: { x: 0, y: 0, width: vp.width, height: vp.height, scale } });
        if (fs.statSync(file).size < 300 * 1024) break;
      }
      console.log(file, Math.round(fs.statSync(file).size / 1024) + ' KB');
    };
    const closeMenus = () => page.evaluate(() => { document.body.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    if (R3) {
      if (phase === 2) { await page.close(); continue; }
      // Einrichten öffnen wie beim ersten Mal (kein gemerkter Unterbereich)
      await area('play');
      await page.evaluate(() => localStorage.removeItem('ldc.setup.sub'));
      await page.reload();
      await page.waitForFunction(() => window.ldc?.api.connected && window.ldc.st.show.functions.length > 0, { timeout: 20000 });
      await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 8000 }).catch(() => {});
      await sleep(1200);
      await area('setup'); await sleep(1500);
      await shot('einrichten-start');
      if (await page.$('#homeQ')) {   // nachher: Suche auf der Startseite
        await page.focus('#homeQ'); await page.keyboard.type('gro', { delay: 40 }); await sleep(800);
        await shot('einrichten-suche');
        await page.evaluate(() => { const q = document.querySelector('#homeQ'); q.value = ''; q.dispatchEvent(new Event('input')); });
      }
      // Lied „Großer Gott“, Teil „Refrain“ (Brotkrumen-Zeile)
      await sub('songs');
      await page.evaluate(() => document.querySelector('#setupSongs [data-song="k1"]')?.click()); await sleep(1500);
      await page.evaluate(() => document.querySelector('#setupSongs [data-tile="c"]')?.click()); await sleep(1000);
      await page.evaluate(() => document.querySelector('#areaSetup').scrollTo(0, 0));
      await shot('lied');
      // Absprung zur Basis-Szene (vorher: „✎ Basis bearbeiten“), nachher mit Rückweg-Chip
      await page.evaluate(() => (document.querySelector('#setupSongs [data-basechip] .jchip') || document.querySelector('#setupSongs [data-editbase]'))?.click());
      await sleep(1800);
      await page.evaluate(() => document.querySelector('#areaSetup').scrollTo(0, 0));
      await shot('sprung-basis');
      if (await page.$('#crumbReturn:not([hidden])')) { await click('#crumbReturn'); await sleep(1500); await shot('rueckweg'); }
      // Befehlspalette (Strg+K)
      if (await page.$('#dlgPalette')) {
        await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await sleep(600);
        await page.keyboard.type('lau', { delay: 40 }); await sleep(800);
        await shot('suche-palette');
        await page.keyboard.press('Escape'); await sleep(300);
      }
      await area('play');
      await page.close();
      continue;
    }
    if (R4) {
      if (phase === 2) { await page.close(); continue; }
      const top = () => page.evaluate(() => document.querySelector('#areaSetup').scrollTo(0, 0));
      const into = (sel) => page.evaluate((x) => { const e = document.querySelector(x); if (!e) return false; const a = document.querySelector('#areaSetup'); a.scrollTop += e.getBoundingClientRect().top - a.getBoundingClientRect().top - 60; return true; }, sel);
      await sub('songs');
      // Lied mit eigener Basis, Teil „Refrain“, Basis angespielt (vorher: Teil probiert)
      await page.evaluate(() => document.querySelector('#setupSongs [data-song="k3"]')?.click()); await sleep(1500);
      await page.evaluate(() => document.querySelector('#setupSongs [data-tile="c"]')?.click()); await sleep(800);
      await page.evaluate(() => (document.querySelector('#setupSongs [data-playbase]') || document.querySelector('#setupSongs [data-ptry]'))?.click()); await sleep(1200);
      await top();
      await shot('lied-oben');
      // Basis im Lied (Karte) – vorher: nur die Auswahl
      await page.evaluate(() => document.querySelector('#setupSongs [data-basecard] .sgbcex')?.setAttribute('open', ''));
      await sleep(600);
      await into('#setupSongs .sgbase, #setupSongs [data-base]');
      await shot('lied-basis');
      await page.evaluate(() => (document.querySelector('#setupSongs [data-pvoff]') || document.querySelector('#setupSongs [data-pvstop]'))?.click()); await sleep(600);
      // geteilte Basis: „Großer Gott“ und „Laudato si“
      await page.evaluate(() => document.querySelector('#setupSongs [data-song="k1"]')?.click()); await sleep(1800);
      await into('#setupSongs .sgbase, #setupSongs [data-base]');
      await shot('lied-geteilt');
      // großer Szenen-Editor: nachher als Schublade über dem Lied, vorher Absprung auf die Seite Szenen
      await page.evaluate(() => (document.querySelector('#setupSongs [data-basedrawer]') || document.querySelector('#setupSongs [data-basechip] .jchip'))?.click());
      await sleep(2200);
      await top();
      await shot('schublade');
      await page.evaluate(() => document.querySelector('.drawer [data-drawerdone]')?.click()); await sleep(800);
      await page.evaluate(() => window.ldc.api.call('function.stopAll').catch(() => {}));
      await area('play');
      await page.close();
      continue;
    }
    if (R5) {
      if (phase === 2) { await page.close(); continue; }
      const top = () => page.evaluate(() => { for (const a of document.querySelectorAll('.area')) a.scrollTo(0, 0); });
      const pickFirst = (sel) => page.evaluate((x) => document.querySelector(x)?.click(), sel);
      const pickSel = (box, word) => page.evaluate((b, w) => { const s = document.querySelector(b + ' [data-sel]'); if (!s) return; const o = [...s.options].find((x) => x.textContent.includes(w)); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } }, box, word);
      await sub('patch'); await top(); await shot('geraete');
      await sub('scenes'); await pickFirst('#setupScenes .sclist button[data-id], #setupScenes .sclist li button'); await sleep(1200); await top(); await shot('szenen');
      await sub('matrix'); await pickFirst('#mxList button[data-id]'); await sleep(1200); await top(); await shot('rgb-muster');
      await sub('chaser'); await pickSel('#setupChaser', 'Advent'); await sleep(1200); await top(); await shot('ablaeufe');
      await sub('show'); await pickSel('#setupShow', 'Krippenspiel'); await sleep(1500); await top(); await shot('shows');
      await sub('planner'); await top(); await shot('planer');
      await sub('script'); await top(); await shot('leer-skripte');
      await sub('sched'); await top(); await shot('leer-zeitplaene');
      await area('live'); await sleep(800); await top(); await shot('live');
      await area('room'); await sleep(2500); await shot('raum');
      await area('play');
      await page.close();
      continue;
    }
    if (R2) {
      if (phase === 2) { await page.close(); continue; }
      await area('play');
      await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Ungespeichert ' + Date.now() }));   // Kopfzeile: ungespeichert
      await sleep(900);
      await shot('kopfzeile');
      await click('#tMenu'); await shot('menue'); await closeMenus();
      const settings = await page.evaluate(() => !!document.querySelector('#dlgSettings'));
      if (settings) {
        for (const tab of ['geraet', 'projekt', 'verbindung', 'zugang', 'system']) {
          await page.evaluate((x) => { location.hash = '#einstellungen/' + x; }, tab);
          await sleep(1300);
          await shot('einstellungen-' + tab);
        }
        await page.evaluate(() => document.querySelector('#dlgSettings').close());
        await page.evaluate(() => { history.replaceState(history.state, '', location.pathname + location.search); });
        await sleep(6500);   // Autosave nach der Änderung
        await shot('kopfzeile-gespeichert');
      } else {
        await click('#tMenu'); await click('#menu button[data-m="access"]'); await sleep(1300); await shot('zugang');
        await page.evaluate(() => document.querySelector('#dlgAccess').close());
      }
      await click('#tMenu'); await click('#menu button[data-m="projects"]'); await sleep(1200);
      await page.evaluate(() => document.querySelector('#pjList [data-versions]')?.click()); await sleep(1200);
      await page.evaluate(() => document.querySelector('#pjList .pjversions')?.scrollIntoView({ block: 'center' }));
      await shot('projekte-versionen');
      await page.evaluate(() => document.querySelector('#dlgProjects').close());
      await page.close();
      continue;
    }
    if (phase === 1) {
    // Bedienen (Layout)
    await area('play');
    await page.evaluate(() => { const s = document.querySelector('#layoutSel'); const o = [...s.options].find((x) => x.textContent === 'Gottesdienst'); if (o) { s.value = o.value; s.dispatchEvent(new Event('change')); } });
    await sleep(900);
    await shot('bedienen');
    // Kopfzeile mit offenem Menü
    await click('#tMenu'); await shot('menue'); await closeMenus();
    if (EXTRA) {
      if (await click('#tTools')) { await shot('werkzeuge'); await closeMenus(); }
      await click('#tEdit'); await sleep(600); await shot('bearbeiten');
      await page.evaluate(() => document.querySelector('#editBar [data-e="done"]')?.click());
      await sleep(500);
    }
    // Ablauf: Liste
    await area('cue');
    await click('#cueMode button[data-mode="list"]');
    await page.evaluate(() => { const s = document.querySelector('#cueSel'); const o = [...s.options].find((x) => x.textContent.includes('Advent')); if (o) { s.value = o.value; s.dispatchEvent(new Event('change')); } });
    await sleep(900);
    await shot('ablauf');
    if (EXTRA && await click('#cueMore')) { await shot('ablauf-mehr'); await closeMenus(); }
    // Lied-Ansicht
    await click('#cueMode button[data-mode="song"]');
    await sleep(800);
    await click('#songView [data-svsong="k1"]');
    await sleep(1200);
    await shot('lied');
    await page.evaluate(() => window.ldc.api.call('function.stopAll').catch(() => {}));
    await click('#cueMode button[data-mode="list"]');
    } else {
    // Einrichten › Lieder
    await sub('songs');
    await page.evaluate(() => { document.querySelector('#setupSongs [data-song="k1"]')?.click(); });
    await sleep(1200);
    await shot('einrichten-lieder');
    // Einrichten › Szenen
    await sub('scenes');
    await page.evaluate(() => document.querySelector('#setupScenes .sclist button')?.click());
    await sleep(1200);
    await shot('einrichten-szenen');
    }
    await area('play');
    await page.close();
  }
} finally {
  await browser.close();
}
if (errors.length) console.log('Fehler im Browser:\n' + errors.join('\n'));
