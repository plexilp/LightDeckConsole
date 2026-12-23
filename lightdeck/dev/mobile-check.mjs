// Handy- und Tablet-Prüfung (390×844 und 820×1180) mit echten Touch-Gesten: DMX-Plan ziehen/antippen, Gruppen-Anordnung tauschen,
// Szenen blind, Abläufe, Planer, Präsentation, Hinweise, Layout-Größe ziehen; prüft, dass nichts über den Rand läuft, und macht Bilder.
// Gegen ein laufendes LightDeck Console (lightdeck/dev/run.sh -w):  node lightdeck/dev/mobile-check.mjs [Zielordner]
// Nach jeder Änderung an der Oberfläche laufen lassen und die Bilder ansehen.
import { createRequire } from 'node:module';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const OUT = process.argv[2] || '/tmp/ldc-mobile';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const errors = [];
const results = [];
const ok = (name, cond, info = '') => results.push(`${cond ? '✔' : '✘'} ${name}${info ? ' – ' + info : ''}`);
for (const [view, vp] of [['handy', { width: 390, height: 844 }], ['tablet', { width: 820, height: 1180 }], ['tabletquer', { width: 1080, height: 810 }]]) {
  const page = await browser.newPage();
  await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
  page.on('pageerror', (e) => errors.push(view + ': ' + e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? (d.defaultValue() || 'Test') : undefined).catch(() => {}));
  await page.setViewport({ ...vp, isMobile: true, hasTouch: true });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected);
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await sleep(800);
  if (view === 'handy') await page.evaluate(async () => {
    const { ourChurchShow } = await import('./sim/demos.js'); const { createLayout } = await import('./sim/layouts.js'); const { importSimulatorShow } = await import('./js/simimport.js');
    const c = ourChurchShow(); await importSimulatorShow(window.ldc.api, { ...c, layouts: [createLayout('Gottesdienst', c.functions)] });
  });
  await page.waitForFunction(() => window.ldc.st.show.functions.length > 0, { timeout: 20000 });
  await sleep(1500);
  const cdp = await page.createCDPSession();
  const gesture = async (frames, hold = 0) => {
    const tp = (f) => f.map(([x, y], id) => ({ x, y, id }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(frames[0]) });
    if (hold) await sleep(hold);
    for (const f of frames.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(f) }); await sleep(20); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600);
  };
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [[a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]]);
  const center = (sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height]; });
  const shot = async (n) => { await sleep(500); await page.screenshot({ path: `${OUT}/${view}-${n}.png` }); };
  const area = (a) => page.evaluate((x) => document.querySelector(`#areas button[data-area="${x}"]`).click(), a);
  const sub = async (s) => { await area('setup'); await sleep(400); await page.evaluate((x) => { const sel = document.querySelector('#setupNavSel'); const b = document.querySelector(`#setupNav button[data-sub="${x}"]`); if (b && b.offsetParent) b.click(); else { sel.value = x; sel.dispatchEvent(new Event('change')); } }, s); await sleep(900); };
  const scrollTo = (sel) => page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel);
  // horizontal überlaufen? (Seite breiter als der Bildschirm)
  const overflow = () => page.evaluate(() => { const w = document.documentElement.clientWidth; const bad = [...document.querySelectorAll('#areaSetup .sub:not([hidden]) *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 2 && !e.closest('.pgwrap, .gridwrap, .tlwrap, .timeline, table, .fxtable, .chans'); }); return bad.slice(0, 3).map((e) => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().right)).join(' '); });

  // Kopfzeile: ☰-Menü ganz im Bild
  const menuBtn = await page.$eval('#tMenu', (b) => { const r = b.getBoundingClientRect(); return { right: Math.round(r.right), w: innerWidth }; });
  ok(`${view}: ☰ ganz sichtbar`, menuBtn.right <= menuBtn.w, JSON.stringify(menuBtn));
  // DMX-Plan: Lampe mit dem Finger ziehen
  await sub('patch');
  await scrollTo('#patchGrid');
  await shot('01-dmxplan');
  ok(`${view}: DMX-Plan ohne Überlauf`, !(await overflow()), await overflow());
  const fid = await page.$eval('#patchGrid .pfx.first', (e) => Number(e.dataset.fid));
  const before = await page.evaluate((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i).address), fid);
  await center(`#patchGrid .pfx.first[data-fid="${fid}"]`);
  const pos = await page.evaluate((i) => { const r = (e) => e.getBoundingClientRect(); const b = r(document.querySelector(`#patchGrid .pfx.first[data-fid="${i}"]`));
    const t = r(document.querySelector('#patchGrid .pgcells i[data-ch="60"]')); return [b.x + 4, b.y + b.height / 2, t.x + 3, t.y + t.height / 2]; }, fid);
  // erst wischen (scrollen) – darf nichts verschieben
  const addrBefore = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.map((f) => f.address).join(',')));
  const area0 = await page.$eval('#areaSetup', (e) => e.scrollTop);
  await gesture(line([pos[0], pos[1] + 60], [pos[0], pos[1] - 140]));
  await sleep(500);
  ok(`${view}: DMX-Plan – wischen verschiebt nichts`, await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.map((f) => f.address).join(','))) === addrBefore);
  ok(`${view}: DMX-Plan – wischen scrollt`, (await page.$eval('#areaSetup', (e) => e.scrollTop)) !== area0);
  await center(`#patchGrid .pfx.first[data-fid="${fid}"]`);
  const pos2 = await page.evaluate((i) => { const r = (e) => e.getBoundingClientRect(); const b = r(document.querySelector(`#patchGrid .pfx.first[data-fid="${i}"]`));
    const t = r(document.querySelector('#patchGrid .pgcells i[data-ch="60"]')); return [b.x + 4, b.y + b.height / 2, t.x + 3, t.y + t.height / 2]; }, fid);
  pos.splice(0, 4, ...pos2);
  await gesture(line([pos[0], pos[1]], [pos[2], pos[3]]), 450);   // kurz halten, dann ziehen
  await sleep(800);
  const after = await page.evaluate((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i).address), fid);
  ok(`${view}: DMX-Plan – Lampe mit dem Finger auf Kanal 60 gezogen`, after === 60, `${before} → ${after}`);
  if (after !== before) await page.evaluate((i, a) => window.ldc.api.call('fixture.update', { id: i, address: a, force: true }), fid, before);
  await sleep(600);
  // antippen = auswählen (Feld mit DIP)
  const b2 = await center(`#patchGrid .pfx.first[data-fid="${fid}"]`);
  await gesture([[[b2[0], b2[1]]], [[b2[0], b2[1]]]]);
  ok(`${view}: DMX-Plan – antippen wählt die Lampe`, await page.$eval('#patchGrid [data-sel]', (e) => !e.hidden));
  await scrollTo('#patchGrid [data-sel]'); await shot('02-dmxplan-auswahl');
  // Wartung
  await page.$eval('#fxHours details', (d) => { d.open = true; d.dispatchEvent(new Event('toggle')); }); await sleep(600);
  await scrollTo('#fxHours'); await shot('03-wartung');
  // Gruppen: Anordnung, Lampe mit dem Finger tauschen
  await sub('groups');
  await page.evaluate(() => document.querySelector('#grList button[data-gid]')?.click()); await sleep(900);
  await page.$eval('#grEdit details.grgrid', (d) => { d.open = true; });
  await scrollTo('#grEdit details.grgrid'); await shot('04-gruppe-anordnung');
  const cells = await page.$$eval('#grEdit .grtable td[data-fid]', (l) => l.slice(0, 2).map((t) => t.dataset.fid));
  await center('#grEdit .grtable td[data-fid][data-x="0"]');
  const [c0, c1] = await page.evaluate(() => ['0', '1'].map((x) => { const r = document.querySelector(`#grEdit .grtable td[data-x="${x}"][data-y="0"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  // wischen über die Anordnung: nichts tauschen
  await gesture(line([c0[0], c0[1] + 40], [c0[0], c0[1] - 120]));
  ok(`${view}: Gruppe – wischen tauscht nichts`, (await page.$$eval('#grEdit .grtable td[data-fid]', (l) => l.slice(0, 2).map((t) => t.dataset.fid))).join() === cells.join());
  await center('#grEdit .grtable td[data-fid][data-x="0"]');
  const [d0, d1] = await page.evaluate(() => ['0', '1'].map((x) => { const r = document.querySelector(`#grEdit .grtable td[data-x="${x}"][data-y="0"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  c0.splice(0, 2, ...d0); c1.splice(0, 2, ...d1);
  await gesture(line([c0[0], c0[1]], [c1[0], c1[1]]), 450);   // kurz halten, dann ziehen
  await sleep(800);
  const now = await page.$$eval('#grEdit .grtable td[data-fid]', (l) => l.slice(0, 2).map((t) => t.dataset.fid));
  ok(`${view}: Gruppe – Lampe mit dem Finger getauscht`, now[0] === cells[1] && now[1] === cells[0], `${cells} → ${now}`);
  ok(`${view}: Gruppe ohne Überlauf`, !(await overflow()), await overflow());
  // Mischpult: wischen über die Regler verstellt nichts, am Griff ziehen schon
  await sub('dmx'); await sleep(800);
  if (await page.$('#setupDmx .strip input.vfader')) {
    const vals = () => page.$$eval('#setupDmx .strip input.vfader', (l) => l.slice(0, 6).map((r) => r.value).join(','));
    const v0 = await vals();
    const st0 = await center('#setupDmx .strip:nth-child(2) input.vfader');
    await gesture(line([st0[0], st0[1] - 30], [st0[0] - 120, st0[1] - 90]));
    await gesture(line([st0[0], st0[1] - 40], [st0[0], st0[1] - 200]));
    ok(`${view}: Mischpult – wischen verstellt keinen Fader`, (await vals()) === v0, `${v0} → ${await vals()}`);
    const knob = await page.$eval('#setupDmx .strip:nth-child(2) input.vfader', (r) => { r.scrollIntoView({ block: 'center', inline: 'nearest' }); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.bottom - (Number(r.value) / 255) * b.height - 2]; });
    await sleep(300);
    await gesture(line(knob, [knob[0], knob[1] - 80]));
    const after = await page.$eval('#setupDmx .strip:nth-child(2) input.vfader', (r) => Number(r.value));
    ok(`${view}: Mischpult – am Griff ziehen bewegt den Fader`, after > 30, String(after));
    await shot('04b-mischpult');
    await page.evaluate(() => window.ldc.api.call('engine.override.clear', { key: 'dmxtest' }).catch(() => {}));
  }
  // Szenen blind
  await sub('scenes');
  await page.evaluate(() => document.querySelector('#scList button[data-id]')?.click()); await sleep(900);
  await page.$eval('#scBlind', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.$eval('.scfx input[type=range][data-ch="0"]', (r) => { r.value = '40'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(500);
  await scrollTo('#scEdit'); await shot('05-szene-blind');
  ok(`${view}: Szenen – Blind-Leiste sichtbar`, await page.$eval('#scBlindBar', (e) => !e.hidden && e.getBoundingClientRect().height > 20));
  ok(`${view}: Szenen ohne Überlauf`, !(await overflow()), await overflow());
  await page.$eval('#scBlindDrop', (b) => b.click()); await sleep(500);
  await page.$eval('#scBlind', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  // Abläufe, Planer, Präsentation
  // RGB-Muster: Geschwindigkeit nach Takt
  await page.evaluate(async () => {   // ein Muster anlegen, falls das Projekt keins hat
    const api = window.ldc.api;
    if ((await api.call('function.list')).some((f) => f.type === 'RGBMatrix')) return;
    const g = (await api.call('group.list'))[0]; const al = await api.call('matrix.algorithms');
    if (g) await api.call('matrix.create', { name: 'Prüfmuster', group: g.id, algorithm: al[0].name, colors: ['#ff0000'] });
  });
  await sub('matrix');
  await page.evaluate(() => document.querySelector('#mxList button[data-id]')?.click()); await sleep(900);
  if (await page.$('#mxTempo')) {
    await page.select('#mxTempo', 'beats'); await sleep(900);
    await scrollTo('#mxTempo'); await shot('05b-rgb-takt');
    ok(`${view}: RGB-Muster – Schläge wählbar`, !!(await page.$('#mxBeats')));
    ok(`${view}: RGB-Muster ohne Überlauf`, !(await overflow()), await overflow());
    await page.select('#mxTempo', 'time'); await sleep(600);
  }
  // Shows: Balken auf der Zeitleiste – wischen verschiebt nicht, halten + ziehen schon
  const showId = await page.evaluate(async () => {
    const api = window.ldc.api; const sc = (await api.call('function.list')).find((f) => f.type === 'Scene');
    const sh = await api.call('show.create', { name: 'Prüfshow ' + Math.random().toString(36).slice(2, 6) });
    await api.call('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: sc.id, start: 2000, duration: 6000 }] }] });
    return sh.id;
  });
  await sub('show');
  await page.evaluate((id) => { const sel = document.querySelector('#setupShow [data-sel]'); sel.value = String(id); sel.dispatchEvent(new Event('change', { bubbles: true })); }, showId);
  await sleep(1000);
  const startOf = () => page.evaluate((id) => window.ldc.api.call('show.get', { id }).then((x) => x.tracks[0].items[0].start), showId);
  const bar = await center('#setupShow .tlitem');
  await gesture(line([bar[0] - 20, bar[1]], [bar[0] + 40, bar[1] - 160]));
  ok(`${view}: Show – wischen verschiebt den Balken nicht`, (await startOf()) === 2000);
  const bar2 = await center('#setupShow .tlitem');
  await gesture(line([bar2[0] - 20, bar2[1]], [bar2[0] + 60, bar2[1]]), 450);
  await sleep(800);
  ok(`${view}: Show – halten + ziehen verschiebt den Balken`, (await startOf()) > 2000, String(await startOf()));
  await page.evaluate((id) => window.ldc.api.call('function.delete', { id }), showId);
  await sub('chaser'); await scrollTo('#setupChaser'); await shot('06-ablaeufe');
  ok(`${view}: Abläufe ohne Überlauf`, !(await overflow()), await overflow());
  await sub('planner');
  await page.$eval('#setupPlanner [data-list]', (t) => { t.value = 'Großer Gott, wir loben dich\nBegrüßung\n10.000 Reasons\nPredigt\nSegen'; });
  await page.$eval('#setupPlanner [data-fromtext]', (b) => b.click()); await sleep(500);
  await scrollTo('#setupPlanner'); await shot('07-planer');
  await scrollTo('#setupPlanner .plrows'); await shot('08-planer-liste');
  ok(`${view}: Planer ohne Überlauf`, !(await overflow()), await overflow());
  await sub('io'); await scrollTo('#setupIo'); await shot('09a-dmx-eingaenge');
  ok(`${view}: DMX & Eingänge – Adapter-Abschnitt oben`, await page.$eval('#ioDmxUsb', (e) => e.getBoundingClientRect().height > 30 && e.compareDocumentPosition(document.querySelector('#ioRows')) & Node.DOCUMENT_POSITION_FOLLOWING));
  ok(`${view}: DMX & Eingänge ohne Überlauf`, !(await overflow()), await overflow());
  // mehrere Ausgänge je Universe (KONZEPT-QLC-KOMPATIBILITAET K2/K3): ＋ antippen, zweiter Ausgang, ⏸ antippen → gelbe Zeile und Band
  const lb = await page.evaluate(() => window.ldc.api.call('io.get').then((r) => r.plugins.findIndex((p) => p.name === 'Loopback' && p.outputs.length >= 3)));
  if (lb >= 0) {
    await page.evaluate(() => window.ldc.api.call('io.output.set', { universe: 1, index: 0, plugin: 'Loopback', line: 0 })); await sleep(800);
    await page.tap('#ioRows tr[data-u="1"] .ioOutAdd'); await sleep(600);
    await page.select('#ioRows tr[data-u="1"] select.outnew', `${lb}:1`); await sleep(900);
    await page.tap('#ioRows tr[data-u="1"] .ioPause[data-i="1"]'); await sleep(1200);
    await scrollTo('#ioRows'); await shot('09b-mehrere-ausgaenge');
    const right = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#ioRows tr[data-u="1"] *')].map((e) => e.getBoundingClientRect().right)) - document.documentElement.clientWidth);
    ok(`${view}: Ausgänge-Zeilen passen in die Breite`, right <= 2, `${Math.round(right)} px zu breit`);
    ok(`${view}: Band „Ausgang pausiert“`, !!(await page.$('#sfBands [data-sfband="output"]')));
    const pauseBox = await page.$eval('#ioRows tr[data-u="1"] .ioPause[data-i="1"]', (b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    ok(`${view}: Knöpfe groß genug für Touch`, pauseBox[0] >= 40 && pauseBox[1] >= 40, pauseBox.join('×'));
    await page.evaluate(() => window.ldc.api.call('io.output.remove', { universe: 1, index: 1 }).then(() => window.ldc.api.call('io.output.remove', { universe: 1, index: 0 }))); await sleep(600);
  }
  await scrollTo('#ioAudio'); await shot('09c-ton');
  ok(`${view}: Karte „Ton“ ohne Überlauf`, await page.$eval('#ioAudio', (e) => e.getBoundingClientRect().right <= document.documentElement.clientWidth + 2));
  await sub('present'); await scrollTo('#setupPresent'); await shot('09-praesentation');
  ok(`${view}: Präsentation ohne Überlauf`, !(await overflow()), await overflow());
  // Hinweis-Dialog
  if (await page.$('#tHealth:not([hidden])')) { await page.$eval('#tHealth', (b) => b.click()); await sleep(500); await shot('10-hinweise'); await page.$eval('#dlgHealth button[value="ok"]', (b) => b.click()); }
  else ok(`${view}: ⚠ Hinweis-Knopf sichtbar`, false, 'nicht sichtbar');
  // Ablauf: lange Liste wischen – „Zurück / Weiter / Stopp“ bleibt oben im Bereich sichtbar (sticky)
  const longId = await page.evaluate(async () => {
    const api = window.ldc.api; const sc = (await api.call('function.list')).filter((f) => f.type === 'Scene');
    const c = await api.call('chaser.create', { name: 'Langer Ablauf ' + Math.random().toString(36).slice(2, 6), steps: Array.from({ length: 15 }, (_, i) => ({ function: sc[i % sc.length].id, note: 'Teil ' + (i + 1), hold: null })) });
    return c.id;
  });
  await page.evaluate((id) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: id })), longId);
  await area('cue'); await sleep(1200);
  // im sichtbaren Teil des Ablauf-Bereichs wischen (unten liegen Master/Blackout)
  const lr = await page.$eval('#areaCue', (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.bottom - 30, Math.max(r.top + 20, r.bottom - 330)]; });
  await gesture(line([lr[0], lr[1]], [lr[0], lr[2]]));
  await gesture(line([lr[0], lr[1]], [lr[0], lr[2]]));
  const st = await page.evaluate(() => { const a = document.querySelector('#areaCue').getBoundingClientRect(), g = document.querySelector('#cueGo').getBoundingClientRect();
    return { scrolled: document.querySelector('#areaCue').scrollTop, goTop: Math.round(g.top), areaTop: Math.round(a.top), visible: g.top >= a.top - 2 && g.bottom <= innerHeight }; });
  ok(`${view}: Ablauf – nach dem Wischen bleibt „Weiter“ oben sichtbar`, st.scrolled > 50 && st.visible, JSON.stringify(st));
  await shot('13-ablauf-sticky');
  await page.evaluate((id) => window.ldc.api.call('function.delete', { id }), longId);
  // Layout-Fader (Bedienen): wischen verstellt nichts, am Griff ziehen schon
  await page.evaluate(async () => {
    const api = window.ldc.api; const fx = window.ldc.st.show.fixtures.slice(0, 3).map((f) => f.id);
    const r = await api.call('project.extra.get', { key: 'layouts' });
    const fns = window.ldc.st.show.functions.filter((f) => f.type === 'scene').map((f) => f.id);
    const l = { id: 'lyFader', name: 'Fadertest', pages: [{ id: 'pgF', name: 'F', items: [{ id: 'fd1', type: 'fader', kind: 'level', fixtures: fx, groups: [], label: 'Altar', size: 't' },
      { id: 'so1', type: 'solo', label: 'Stimmung', fns: fns.slice(0, 4), size: 'w' }, { id: 'fl1', type: 'fn', fn: fns[4], size: 'w', action: 'Flash' },
      ...window.ldc.st.show.functions.slice(0, 8).map((f, i) => ({ id: 'ff' + i, type: 'fn', fn: f.id, size: 's', action: 'toggle' }))] }] };
    await api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((x) => x.id !== 'lyFader').concat([l]) });
  });
  await area('play'); await sleep(800);
  for (let i = 0; i < 8 && await page.evaluate(() => window.ldc.st.layoutId) !== 'lyFader'; i++) { await page.select('#layoutSel', 'lyFader').catch(() => {}); await sleep(500); }
  const lvl = () => page.evaluate(() => Math.round(Object.values(window.ldc.st.levels || {}).reduce((a, b) => Math.max(a, b), 0)));
  const tr = await page.$eval('#pads .pad.lfader .track', (t) => { t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.top, r.bottom]; }).catch(() => null);
  if (tr) {
    await sleep(300);
    const l0 = await lvl();
    const y0 = l0 > 127 ? tr[2] - 8 : tr[1] + 8;   // weit weg vom Griff anfangen
    await gesture(line([tr[0], y0], [tr[0], y0 + (l0 > 127 ? -150 : 150)]));
    ok(`${view}: Layout-Fader – wischen verstellt nichts`, (await lvl()) === l0, `${l0} → ${await lvl()}`);
    const tr2 = await page.$eval('#pads .pad.lfader .track', (t) => { t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.top, r.bottom]; });
    await sleep(300);
    const l1 = await lvl(), ky = tr2[2] - (l1 / 255) * (tr2[2] - tr2[1]);   // Griff
    await gesture(line([tr2[0], ky], [tr2[0], ky + (l1 > 127 ? 90 : -90)]));
    ok(`${view}: Layout-Fader – am Griff ziehen regelt`, Math.abs((await lvl()) - l1) > 20, `${l1} → ${await lvl()}`);
    await page.evaluate(() => window.ldc.api.call('engine.level.set', { key: 'lfader-fd1', value: 0, fixtures: [] }).catch(() => {}));
  }
  // Solo-Gruppe und Flash-Kachel: wischen schaltet nichts (auch nicht kurz), tippen schon
  await page.evaluate(() => { const api = window.ldc.api; if (!api.__count) { const o = api.call.bind(api); api.__starts = 0; api.__count = true;
    api.call = (m, p) => { if (m === 'function.start') api.__starts++; return o(m, p); }; } api.__starts = 0; return api.call('function.stopAll'); });
  for (const sel of ['.widget[data-item="so1"] [data-solo]', '.pad[data-item="fl1"]']) {
    const r = await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }).catch(() => null);
    if (!r) { ok(`${view}: ${sel} vorhanden`, false); continue; }
    await sleep(300);
    await page.evaluate(() => { window.ldc.api.__starts = 0; });
    await gesture(line([r[0], r[1]], [r[0], r[1] - 160]));
    await sleep(500);
    ok(`${view}: ${sel.includes('solo') ? 'Solo-Gruppe' : 'Flash-Kachel'} – wischen schaltet nichts`, (await page.evaluate(() => window.ldc.api.__starts)) === 0);
    const r2 = await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    await sleep(300);
    await gesture([[r2], [r2]]);
    await sleep(500);
    ok(`${view}: ${sel.includes('solo') ? 'Solo-Gruppe' : 'Flash-Kachel'} – tippen schaltet`, (await page.evaluate(() => window.ldc.api.__starts)) >= 1);
    await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  }
  // „Alles aus“: kurz tippen schaltet nichts, mit dem Finger halten schaltet alles aus und gibt frei
  {
    await area('play'); await sleep(400);
    const sc = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.type === 'Scene').id));
    await page.evaluate(async (id) => { await window.ldc.api.call('function.start', { id }); const f = (await window.ldc.api.call('fixture.list'))[0]; await window.ldc.api.call('engine.override.set', { key: 'quick-mc', values: [{ fixture: f.id, channel: 0, value: 99 }] }); }, sc);
    await sleep(500);
    const bs = await page.$eval('#bStop', (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await gesture([[bs], [bs]]);
    const tapRun = await page.evaluate((id) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === id).running), sc);
    ok(`${view}: „Alles aus“ kurz getippt – nichts aus`, tapRun === true);
    await area('live'); await sleep(900); await shot('17-live-uebersicht'); await area('play'); await sleep(300);
    await gesture([[bs], [bs]], 1100);
    await sleep(500);
    const after = await page.evaluate((id) => Promise.all([window.ldc.api.call('function.list'), window.ldc.api.call('engine.get')]).then(([l, e]) => ({ run: l.find((f) => f.id === id).running, ov: e.overrides.length })), sc);
    ok(`${view}: „Alles aus“ gehalten – alles aus und freigegeben`, !after.run && after.ov === 0, JSON.stringify(after));
  }
  // Layout bearbeiten: Größe mit dem Finger ziehen
  await area('play'); await sleep(600);
  await page.select('#layoutSel', await page.$eval('#layoutSel option:not([value="auto"])', (o) => o.value)).catch(() => {});
  await sleep(600);
  await page.evaluate(() => document.querySelector('#tEdit')?.click()); await sleep(700);
  await shot('11-layout-bearbeiten');
  const room = await page.evaluate(() => ({ pads: Math.round(document.querySelector('#pads').getBoundingClientRect().height), vh: innerHeight }));
  ok(`${view}: Layout bearbeiten – genug Platz für die Elemente`, room.pads >= room.vh * 0.4, JSON.stringify(room));
  // Handy: Element anheben und an den unteren Rand ziehen – die Seite scrollt mit, das Element landet weiter unten
  if (view === 'handy' && await page.evaluate(() => window.ldc.st.editing)) {
    const ord = () => page.$$eval('#pads [data-item]', (l) => l.map((e) => e.dataset.item));
    const o0 = await ord();
    const first = await page.evaluate((id) => { const e = document.querySelector(`#pads [data-item="${id}"]`); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, o0.find((id) => !id.startsWith('lb')) || o0[0]);
    await sleep(400);
    const scrollOf = () => page.evaluate(() => { for (let n = document.querySelector('#pads'); n && n !== document.body; n = n.parentElement) { const oy = getComputedStyle(n).overflowY; if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 2) return [n.scrollTop, n.scrollHeight - n.clientHeight]; } return [window.scrollY, document.documentElement.scrollHeight - innerHeight]; });
    const [s0] = await scrollOf();
    const edge = await page.evaluate(() => { let b = innerHeight; for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if (p !== 'fixed' && p !== 'sticky') continue; const r = el.getBoundingClientRect(); if (r.height && r.height < innerHeight / 2 && r.top > innerHeight / 2) b = Math.min(b, r.top); } return b; });
    const scBottom = await page.evaluate(() => { for (let n = document.querySelector('#pads'); n && n !== document.body; n = n.parentElement) { const oy = getComputedStyle(n).overflowY; if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n.getBoundingClientRect().bottom; } return innerHeight; });
    const target = [first[0], Math.min(edge, scBottom) - 25];
    const tp = (pt) => [{ x: pt[0], y: pt[1], id: 0 }];
    const under = await page.evaluate((x, y) => document.elementFromPoint(x, y)?.closest('[data-item]')?.dataset.item || document.elementFromPoint(x, y)?.tagName, first[0], first[1]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(first) }); await sleep(450);
    for (const f of [...line(first, target, 10), ...Array.from({ length: 50 }, () => [target])].slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(f[0]) }); await sleep(20); }
    const pre = await page.evaluate(() => ({ lifted: !!document.querySelector('#pads .dragging'), ziel: document.querySelector('#pads .droptarget')?.dataset.item || null }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(700);
    const [s1, sMax] = await scrollOf(), o1 = await ord();
    ok(`${view}: Layout – beim Ziehen an den Rand scrollt die Seite mit`, s1 > s0 + 100 || (s1 >= sMax - 2 && s1 > s0), `${Math.round(s0)} → ${Math.round(s1)} (max ${Math.round(sMax)})`);
    ok(`${view}: Layout – Element landet weiter unten`, o1.indexOf(o0[o0.indexOf(o0.find((id) => !id.startsWith('lb')) || o0[0])]) > o0.indexOf(o0.find((id) => !id.startsWith('lb')) || o0[0]), `${o0.slice(0, 3)} → ${o1.slice(0, 3)}`);
    await shot('11c-layout-autoscroll');
  }
  const more = await page.$('#editBar .edmorebtn');
  if (more && await more.isVisible()) {
    const m = await center('#editBar .edmorebtn');
    await gesture([[[m[0], m[1]]], [[m[0], m[1]]]]);
    ok(`${view}: „⋯ Seite & Layout“ zeigt Seiten-Funktionen`, await page.$eval('#editBar [data-e="addPage"]', (b) => b.getBoundingClientRect().height > 0));
    await shot('11b-layout-mehr');
    await gesture([[[m[0], m[1]]], [[m[0], m[1]]]]);
  }
  const it = await page.$eval('#pads .pad[data-item] .rsz', (e) => e.closest('.pad').dataset.item).catch(() => null);
  if (it) {
    const r = await center(`#pads .pad[data-item="${it}"] .rsz`);
    await gesture(line([r[0], r[1]], [r[0] + 120, r[1] + 140]));
    await sleep(800);
    const span = await page.evaluate((x) => { const l = window.ldc.st.layouts.find((y) => y.id === window.ldc.st.layoutId); return l?.spans?.[x] || null; }, it);
    ok(`${view}: Layout – Größe mit dem Finger gezogen`, !!span, JSON.stringify(span));
    await shot('12-layout-groesse');
  } else ok(`${view}: Layout – Griff vorhanden`, false);
  // freie Anordnung: einschalten, mit dem Finger halten + ziehen setzt das Element an eine neue Stelle (nur Tablet; Handy = Leserichtung)
  if (view === 'tablet' && await page.evaluate(() => window.ldc.st.editing)) {
    await page.evaluate(() => { const c = document.querySelector('#pgFree'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await sleep(800);
    const it = await page.evaluate(() => [...document.querySelectorAll('#pads .pad[data-item]')].pop()?.dataset.item);
    const p0 = await page.evaluate((x) => window.ldc.st.layouts.find((l) => l.id === window.ldc.st.layoutId)?.place?.[x], it);
    const c0 = await center(`#pads .pad[data-item="${it}"]`);
    await gesture(line([c0[0], c0[1]], [c0[0] - 80, c0[1] + 90]), 450);
    await sleep(800);
    const p1 = await page.evaluate((x) => window.ldc.st.layouts.find((l) => l.id === window.ldc.st.layoutId)?.place?.[x], it);
    ok(`${view}: Layout frei – halten + ziehen setzt das Element um`, !!p0 && !!p1 && (p1[0] !== p0[0] || p1[1] !== p0[1]), JSON.stringify([p0, p1]));
    await shot('12b-layout-frei');
    await page.evaluate(() => { const c = document.querySelector('#pgFree'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await sleep(600);
  }
  await page.evaluate(() => document.querySelector('#tEdit')?.click());
  await sleep(600);

  // Raum: Grundriss mit dem Finger verschieben/zoomen, „Mehrere“ antippen, nur entlang einer Achse ziehen
  await area('room'); await sleep(600);
  await page.evaluate(() => { document.querySelector('#roomWhat button[data-w="lamps"]').click(); document.querySelector('#viewMode button[data-v="plan"]').click(); document.querySelector('#planFit').click(); });
  await scrollTo('#areaRoom'); await sleep(500);
  const cv = await page.$eval('#stage', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const free = [cv.x + 14, cv.y + cv.h / 2];  // Rand neben dem Raum
  const pv0 = await page.evaluate(() => ({ ...window.ldc.stage.planView }));
  await gesture(line(free, [free[0] + 60, free[1] + 30]));
  const pv1 = await page.evaluate(() => ({ ...window.ldc.stage.planView }));
  ok(`${view}: Raum-Grundriss – Finger auf freier Fläche verschiebt die Ansicht`, Math.abs(pv1.ox - pv0.ox) > 30, `${Math.round(pv0.ox)} → ${Math.round(pv1.ox)}`);
  const mid = [cv.x + cv.w / 2, cv.y + cv.h / 2];
  await gesture(Array.from({ length: 11 }, (_, i) => [[mid[0] - 30 - i * 6, mid[1]], [mid[0] + 30 + i * 6, mid[1]]]));
  const z = await page.evaluate(() => window.ldc.stage.planView.zoom);
  ok(`${view}: Raum-Grundriss – zwei Finger zoomen`, z > 1.3, z.toFixed(2));
  await shot('14-raum-zoom');
  await page.evaluate(() => document.querySelector('#planFit').click()); await sleep(300);
  const hit = (id) => page.evaluate((i) => { const h = window.ldc.stage.hits.find((x) => x.id === i), r = document.querySelector('#stage').getBoundingClientRect(); return h && [r.left + h.x, r.top + h.y]; }, id);
  const ids = await page.evaluate(() => { const s = window.ldc.stage; return [...s.hits].filter((h) => !s.hits.some((o) => o !== h && Math.hypot(o.x - h.x, o.y - h.y) < 34)).sort((a, b) => Math.hypot(a.x - s.W / 2, a.y - s.H / 2) - Math.hypot(b.x - s.W / 2, b.y - s.H / 2)).slice(0, 2).map((h) => h.id); });
  await gesture([[await hit(ids[0])]]);
  await page.evaluate(() => document.querySelector('#roomMulti').click());
  await gesture([[await hit(ids[1])]]);
  const selN = await page.evaluate(() => window.ldc.room.selection().length);
  ok(`${view}: Raum – „Mehrere“ + antippen wählt zwei Lampen`, selN === 2, String(selN));
  await page.evaluate(() => { document.querySelector('#roomMulti').click(); document.querySelector('#roomAxis button[data-a="z"]').click(); });
  const rBefore = await page.evaluate((l) => l.map((i) => { const f = window.ldc.st.show.fixtures.find((x) => x.id === i); return [f.x, f.z]; }), ids);
  const h0 = await hit(ids[0]);
  await gesture(line(h0, [h0[0] + 40, h0[1] - 40]));
  const rAfter = await page.evaluate((l) => l.map((i) => { const f = window.ldc.st.show.fixtures.find((x) => x.id === i); return [f.x, f.z]; }), ids);
  ok(`${view}: Raum – mit dem Finger nur in der Tiefe verschoben (beide)`, rAfter.every((p, i) => p[0] === rBefore[i][0] && Math.abs(p[1] - rBefore[i][1]) > 0.1), JSON.stringify([rBefore, rAfter]));
  await page.evaluate(() => document.querySelector('#roomAxis button[data-a=""]').click());
  await scrollTo('.roombar'); await shot('15-raum-mehrere');
  // Möbel in 3D: antippen wählt, mit dem Finger ziehen verschiebt (auf dem Boden)
  await page.evaluate(() => { document.querySelector('#roomWhat button[data-w="room"]').click(); document.querySelector('#viewMode button[data-v="3d"]').click(); });
  await scrollTo('#areaRoom'); await sleep(600);
  const ob = await page.evaluate(() => {
    const s = window.ldc.stage, r = document.querySelector('#stage').getBoundingClientRect();
    for (const o of s.app.roomEdit.objects) {
      const p = s.project([o.x, o.y + o.h, o.z]); if (!p || p[0] < 30 || p[1] < 30 || p[0] > s.W - 30 || p[1] > s.H - 60) continue;
      if (s.objAt3d(p[0], p[1]) === o && !s.hits.some((h) => Math.hypot(h.x - p[0], h.y - p[1]) < 24)) return { id: o.id, x: r.left + p[0], y: r.top + p[1], ox: o.x, oz: o.z };
    }
    return null;
  });
  if (ob) {
    await gesture(line([ob.x, ob.y], [ob.x + 40, ob.y + 30]));
    const o2 = await page.evaluate((i) => { const o = window.ldc.stage.app.roomEdit.objects.find((q) => q.id === i); return { x: o.x, z: o.z, sel: window.ldc.stage.app.roomEdit.sel.has(i) }; }, ob.id);
    ok(`${view}: Raum 3D – Möbel mit dem Finger gewählt und verschoben`, o2.sel && (o2.x !== ob.ox || o2.z !== ob.oz), JSON.stringify([ob.ox, ob.oz, o2]));
    await shot('16-raum-moebel-3d');
    await page.evaluate(() => { window.ldc.stage.app.roomEdit.undo(); window.ldc.stage.app.roomEdit.clear(); });
  } else ok(`${view}: Raum 3D – Möbel sichtbar`, false);
  await page.evaluate(() => document.querySelector('#roomWhat button[data-w="lamps"]').click());
  await page.close();
}
await browser.close();
console.log(results.join('\n'));
console.log(`Bilder in ${OUT}`);
console.log(errors.length ? 'Fehler im Browser:\n' + [...new Set(errors)].join('\n') : '(keine Fehler im Browser)');
