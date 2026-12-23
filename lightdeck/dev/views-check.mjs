// Alle Ansichten auf Handy, Tablet (hoch und quer, iPad-Größe) und PC: Bereiche, Einrichten-Unterseiten, Dialoge und die neueren
// Funktionen (Ablauf angehalten, Raumbild als Element und Griff, Gerät ersetzen, Lampen per Sprache/Text, Hilfe mit Suche).
// Prüft je Ansicht: nichts läuft seitlich aus dem Bild, Knöpfe der Dialoge sind erreichbar, keine Fehler im Browser – und macht Bilder.
// Gegen ein laufendes LightDeck Console mit frischem Test-Home (lightdeck/dev/run.sh -w), Gerätedateien Generic RGBW und
// Stairville LED PAR 36 COB RGBW 12W in der Benutzerbibliothek:  node lightdeck/dev/views-check.mjs [Zielordner]
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-views';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const results = [], errors = [];
const ok = (name, cond, info = '') => results.push(`${cond ? '✔' : '✘'} ${name}${info ? ' – ' + info : ''}`);

// eigene Größen: LDC_VIEWS="pi7:800x480:touch,pi7b:1024x600:touch" (touch = Touch-Gerät)
const VIEWS = process.env.LDC_VIEWS ? process.env.LDC_VIEWS.split(',').map((v) => { const [n, wh, t] = v.split(':'); const [w, h] = wh.split('x').map(Number); return [n, { width: w, height: h, isMobile: t === 'touch', hasTouch: t === 'touch' }]; }) : [
  ['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }],
  ['tablet-hoch', { width: 810, height: 1080, isMobile: true, hasTouch: true }],
  ['tablet-quer', { width: 1080, height: 810, isMobile: true, hasTouch: true }],
  ['pc', { width: 1440, height: 900, isMobile: false, hasTouch: false }],
];
let prepared = false;
for (const [view, vp] of VIEWS) {
  const page = await browser.newPage();
  await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
  page.on('pageerror', (e) => errors.push(view + ': ' + e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? (d.defaultValue() || 'Test') : undefined).catch(() => {}));
  await page.setViewport({ ...vp, deviceScaleFactor: 1 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected);
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 5000 }).catch(() => {});
  if (!prepared) {
    // Beispielkirche, ein Ablauf mit Haltezeit, ein Layout mit Raumbild, Ablauf und RGB-Muster
    await page.evaluate(async () => {
      if (!(await window.ldc.api.call('fixture.list')).length) {
        const { ourChurchShow } = await import('./sim/demos.js'); const { createLayout } = await import('./sim/layouts.js'); const { importSimulatorShow } = await import('./js/simimport.js');
        const c = ourChurchShow(); await importSimulatorShow(window.ldc.api, { ...c, layouts: [createLayout('Gottesdienst', c.functions)] });
      }
    });
    await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
    await sleep(1500);
    await page.evaluate(async () => {
      const api = window.ldc.api;
      const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 6);
      const ch = await api.call('chaser.create', { name: 'Prüf-Ablauf', steps: sc.slice(0, 3).map((f, i) => ({ function: f.qlcFid, hold: i === 1 ? null : 30000, note: ['Einzug', 'Predigt', 'Segen'][i] })) });
      await new Promise((r) => setTimeout(r, 1200));
      const chf = window.ldc.st.show.functions.find((f) => f.qlcFid === ch.id);
      const mx = window.ldc.st.show.functions.find((f) => f.type === 'matrix');
      const r = await api.call('project.extra.get', { key: 'layouts' });
      const layouts = (r.value || []).filter((l) => l.id !== 'lyView');
      layouts.push({ id: 'lyView', name: 'Prüf-Layout', pages: [{ id: 'pgV', name: 'Main', items: [
        { id: 'vS', type: 'stage', size: 'b' }, { id: 'vC', type: 'cue', fn: chf?.id || '', size: 'b', steps: true },
        ...(mx ? [{ id: 'vM', type: 'matrix', fn: mx.id, size: 'b' }] : []),
        ...sc.map((f, i) => ({ id: 'vF' + i, type: 'fn', fn: f.id, label: '', color: '', size: 's', action: 'default' }))] }] });
      await api.call('project.extra.set', { key: 'layouts', value: layouts });
      await api.call('cue.go', { id: ch.id }); await new Promise((r2) => setTimeout(r2, 300)); await api.call('cue.pause', { id: ch.id, on: true });
      localStorage.setItem('ldc.cue.id', String(ch.id));
    });
    prepared = true;
    await page.reload(); await page.waitForFunction(() => window.ldc?.api.connected); await sleep(1500);
  }
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const shot = async (n) => { await sleep(600); await page.screenshot({ path: `${OUT}/${view}-${n}.png` }); };
  const area = async (a) => { await page.evaluate((x) => document.querySelector(`#areas button[data-area="${x}"]`).click(), a); await sleep(700); };
  const sub = async (s) => { await area('setup'); await page.evaluate((x) => { const sel = document.querySelector('#setupNavSel'); const b = document.querySelector(`#setupNav button[data-sub="${x}"]`); if (b && b.offsetParent) b.click(); else { sel.value = x; sel.dispatchEvent(new Event('change')); } }, s); await sleep(900); };
  // seitlicher Überlauf (ohne Bereiche, die absichtlich seitlich scrollen)
  const overflow = () => page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scope = document.querySelector('dialog[open]') || document.body;
    const bad = [...scope.querySelectorAll('*')].filter((e) => {
      if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') return false;
      const r = e.getBoundingClientRect();
      if (!r.width || r.right <= w + 2) return false;
      for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p !== document.body && p !== document.documentElement) return false; }
      return true;
    });
    return bad.slice(0, 3).map((e) => (e.id || String(e.className).slice(0, 30) || e.tagName) + ':' + Math.round(e.getBoundingClientRect().right)).join(' ');
  });
  // Dialog: Knöpfe unten erreichbar (sichtbar oder per Bildlauf im Dialog)
  const dialogOk = () => page.evaluate(() => {
    const d = document.querySelector('dialog[open]'); if (!d) return 'kein Dialog';
    const r = d.getBoundingClientRect();
    if (r.bottom > innerHeight + 2 && getComputedStyle(d).overflowY === 'visible') return 'Dialog höher als der Bildschirm';
    return '';
  });
  const check = async (name) => { const o = await overflow(); ok(`${view}: ${name} – nichts ragt seitlich heraus`, !o, o); };

  // ---- Bereiche
  await area('play'); await page.select('#layoutSel', 'auto').catch(() => {}); await sleep(800);
  await shot('01-bedienen'); await check('Bedienen');
  await page.select('#layoutSel', 'lyView').catch(() => {}); await sleep(1500);
  await shot('02-layout-raumbild-ablauf');
  ok(`${view}: Raumbild im Element`, await page.evaluate(() => !!document.querySelector('#pads .wstage #stageBox')));
  // zeichnet das Raumbild (nicht schwarz)? – Pixel aus der Mitte des Bildes lesen
  const px = await page.screenshot({ clip: await page.$eval('#pads .wstage', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width * 0.3, y: r.y + r.height * 0.4, width: Math.max(4, r.width * 0.4), height: Math.max(4, r.height * 0.3) }; }), encoding: 'base64' });
  ok(`${view}: Raumbild im Element zeichnet`, px.length > 2500, 'Bildgröße ' + px.length);   // schwarz ergibt ein winziges Bild
  ok(`${view}: Ablauf-Element zeigt „Angehalten“`, await page.evaluate(() => !document.querySelector('.widget[data-item="vC"] .wcuepaused')?.hidden));
  await check('Layout mit Raumbild');
  await page.evaluate(() => document.querySelector('#tQuick').click()); await sleep(600);
  await shot('03-gruppen-schnellzugriff'); await check('Gruppen-Schnellzugriff');
  await page.evaluate(() => document.querySelector('#tQuick').click());
  await page.evaluate(() => document.querySelector('#tEdit').click()); await sleep(800);
  await shot('04-layout-bearbeiten'); await check('Layout bearbeiten');
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll('#editBar > button')].filter((x) => x.offsetParent).map((x) => Math.round(x.getBoundingClientRect().top))).size);
  ok(`${view}: Bearbeiten-Leiste höchstens 2 Zeilen`, rows <= 2, String(rows));
  await page.evaluate(() => document.querySelector('#editBar [data-e="done"]:not([hidden])')?.click() || document.querySelector('#tEdit').click()); await sleep(600);
  await page.select('#layoutSel', 'auto').catch(() => {});
  await area('cue'); await shot('05-ablauf-angehalten'); await check('Ablauf');
  ok(`${view}: Ablauf – Pause-Knopf sichtbar`, await page.evaluate(() => { const b = document.querySelector('#cuePause'); const r = b.getBoundingClientRect(); return !!b.offsetParent && r.width > 30 && r.bottom <= innerHeight; }));
  ok(`${view}: Ablauf – Hinweis „Angehalten“`, await page.evaluate(() => !document.querySelector('#cuePaused').hidden));
  await area('live'); await shot('06-live'); await check('Live');
  await area('room'); await shot('07-raum'); await check('Raum');
  // Griff unter dem Raumbild (oben)
  await area('play');
  ok(`${view}: Griff unter dem Raumbild`, await page.evaluate(() => { const b = document.querySelector('#stageBox'); const g = document.querySelector('#stageGrip'); return b.hidden ? g.hidden : (!g.hidden && g.getBoundingClientRect().height >= 14); }));

  // ---- Einrichten
  for (const [s, n] of [['patch', '10-geraete'], ['scenes', '11-szenen'], ['chaser', '12-ablaeufe'], ['groups', '13-gruppen'], ['dmx', '14-dmx'], ['planner', '15-planer']]) {
    await sub(s); await shot(n); await check('Einrichten › ' + s);
  }
  // Szene öffnen (Gruppen-Karten, Verlauf)
  await sub('scenes');
  await page.evaluate(() => document.querySelector('#setupScenes .sclist button, #scList button')?.click()); await sleep(1200);
  await shot('16-szene-offen'); await check('Szenen-Editor');

  // ---- Dialoge der neuen Funktionen
  await sub('patch');
  await page.evaluate(() => document.querySelector('#fxVoice').click()); await sleep(500);
  for (const t of ['Neue Lampe Typ Stairville Par 36, Name Kanzel, Adresse 300, 8 Kanäle', 'zwei neue Lampen Typ generic rgbw Gruppe Altar']) {
    await page.evaluate((x) => { document.querySelector('#vfText').value = x; document.querySelector('#vfForm').requestSubmit(); }, t); await sleep(1500);
  }
  await shot('20-sprache-anlegen'); await check('Lampen per Sprache'); ok(`${view}: Sprache-Dialog passt`, !(await dialogOk()), await dialogOk());
  await page.evaluate(() => document.querySelector('#dlgVoiceFx').close());
  const fxId = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.find((f) => /RGB/.test(f.model + f.name))?.id ?? l[0].id));
  await page.evaluate((id) => document.querySelector(`#fxRows tr[data-id="${id}"] [data-repl]`)?.click(), fxId); await sleep(500);
  await page.evaluate(() => { const s = document.querySelector('#frSearch'); s.value = 'par 36 cob'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => [...document.querySelectorAll('#frHits button[data-hit]')].some((x) => /PAR 36 COB/.test(x.textContent)), { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => [...document.querySelectorAll('#frHits button[data-hit]')].find((x) => /PAR 36 COB/.test(x.textContent))?.click()); await sleep(1500);
  await page.evaluate(() => { const m = document.querySelector('#frMode'); if ([...m.options].some((o) => o.value === '8 Channel')) { m.value = '8 Channel'; m.dispatchEvent(new Event('change', { bubbles: true })); } }); await sleep(1500);
  ok(`${view}: Ersetzen – Vorschau da`, await page.evaluate(() => /Übernommen/.test(document.querySelector('#frPreview').textContent)));
  await shot('21-geraet-ersetzen'); await check('Gerät ersetzen'); ok(`${view}: Ersetzen-Dialog passt`, !(await dialogOk()), await dialogOk());
  await page.evaluate(() => document.querySelector('#dlgFxRepl').close());
  // Hilfe
  await page.evaluate(() => { document.querySelector('#tMenu').click(); document.querySelector('#menu button[data-m="help"]').click(); }); await sleep(900);
  await shot('22-hilfe'); await check('Hilfe');
  await page.evaluate(() => { const s = document.querySelector('#hlSearch'); s.value = 'pause'; s.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(400);
  await shot('23-hilfe-suche');
  await page.evaluate(() => document.querySelector('#dlgHelp').close());
  // Menü
  await page.evaluate(() => document.querySelector('#tMenu').click()); await sleep(500);
  await shot('24-menue'); await check('Menü');
  await page.close();
}
await browser.close();
console.log(results.join('\n'));
if (errors.length) console.log('\nFehler im Browser:\n' + errors.join('\n')); else console.log('(keine Fehler im Browser)');
console.log(`Bilder in ${OUT}`);
