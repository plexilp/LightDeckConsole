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
import fs from 'node:fs';
import { bridgeDialogs } from './uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
// puppeteer-core: aus lightdeck/tests/node_modules (npm ci), sonst aus ~/chromeroot
let puppeteer;
// import() statt require: puppeteer-core ist ein ES-Modul (require geht damit erst ab Node 22, die CI hat Node 18)
try { puppeteer = (await import('puppeteer-core')).default; } catch (_) { puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core'); }
const R = os.homedir() + '/chromeroot/root';

const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const ADMIN_PW = process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin';
const shot = process.argv[2];
const results = [];
let page = null;
// LDC_ONLY=<Muster>: nur passende Schritte (plus Anmeldung und Import am Anfang) – zum Entwickeln; die CI lässt alle laufen
const ONLY = process.env.LDC_ONLY ? new RegExp(process.env.LDC_ONLY) : null;
let stepNo = 0;
// LDC_UNTIL=<Muster>: nach dem ersten passenden Schritt aufhören (zum Wiederholen eines Schritts samt allem davor, z. B. unter Last)
const UNTIL = process.env.LDC_UNTIL ? new RegExp(process.env.LDC_UNTIL) : null;
let untilHit = false;
// Fehlerbild im Moment des Fehlers: läuft eine Wartezeit der Hauptseite ab, wird sofort (vor dem Aufräumen im finally des Schritts)
// ein Bild samt Zustand festgehalten – sonst zeigt das Bild der CI nur den schon aufgeräumten Stand. Je Schritt das letzte.
let failSnap = null;
const snapNow = async (e) => {
  if (!page || !/Waiting failed|exceeded|TimeoutError/i.test(String(e?.message || '') + (e?.name || ''))) return;
  const f = `/tmp/ldc-fail-${results.length + 1}-moment.png`;
  const dbg = await page.evaluate(() => JSON.stringify({ ...window.ldc?.dbg?.(), area: document.querySelector('#areas button.on')?.dataset.area,
    sub: document.querySelector('#setupNav button.on')?.dataset.sub, dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.id),
    banner: document.querySelector('#banner')?.hidden ? '' : document.querySelector('#banner')?.textContent })).catch(() => null);
  const ok = await page.screenshot({ path: f }).then(() => true).catch(() => false);
  failSnap = { f: ok ? f : null, dbg, msg: String(e.message).split('\n')[0].slice(0, 160) };
};
const step = async (name, fn) => {
  if (untilHit || (ONLY && stepNo++ >= 3 && !ONLY.test(name))) return;
  if (UNTIL?.test(name)) untilHit = true;
  failSnap = null;
  const t0 = Date.now();
  try { await fn(); results.push(true); console.log('✔', name, process.env.LDC_STEP_TIMES ? `(${((Date.now() - t0) / 1000).toFixed(1)} s)` : ''); } catch (e) {
    results.push(false); console.log('✘', name, '\n   ', e.message.split('\n').filter(Boolean).slice(0, 6).join(' | '));
    const at = (e.stack || '').split('\n').find((l) => l.includes('web_live.test.mjs:') && !l.includes('ldcWrappedWait'));
    if (at) console.log('    Stelle:', at.trim().replace(/^at\s+/, '').replace(/.*web_live\.test\.mjs:/, 'web_live.test.mjs:'));
    if (failSnap) console.log('    Im Moment des Fehlers:', failSnap.msg, '|', failSnap.dbg, failSnap.f ? '| Bild: ' + failSnap.f : '');
    await page?.evaluate(() => JSON.stringify(window.ldc?.dbg?.())).then((d) => console.log('    Zustand:', d)).catch(() => {});
    const f = `/tmp/ldc-fail-${results.length}.png`;
    await page?.screenshot({ path: f }).then(() => console.log('    Bild:', f)).catch(() => {});
    // offene Dialoge schließen, damit ein Fehler nicht die folgenden Schritte mitreißt
    await page?.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close('cancel'))).catch(() => {});
  }
};

const browser = await puppeteer.launch({
  executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('../dev/chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote',
    '--renderer-process-limit=1', '--num-raster-threads=1', '--disable-extensions', '--disable-background-networking', '--disable-component-update'],
  // eigenes Chromium (LDC_CHROME, z. B. /usr/bin/chromium in der CI) braucht keine Bibliothekspfade
  env: process.env.LDC_CHROME ? process.env : { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/x86_64-linux-gnu/pulseaudio:${R}/usr/lib/chromium`,
    FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
// LDC_CPU_THROTTLE=4: Chromium rechnet 4× langsamer (wie ein schwacher CI-Rechner oder ein altes Tablet) – zum Nachstellen von Wettläufen
const THROTTLE = Number(process.env.LDC_CPU_THROTTLE) || 0;
if (THROTTLE > 1) {
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async () => { const p = await newPage(); const c = await p.createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); return p; };
}
// eigene Rückfragen der Oberfläche (uidialog.js) kommen wie Browser-Dialoge als Ereignis 'dialog' an jeder Seite an (uidialog-bridge.mjs)
{
  const newPage0 = browser.newPage.bind(browser);
  browser.newPage = async () => { const p = await newPage0(); await bridgeDialogs(p); return p; };
}
page = await browser.newPage();
// Wartezeiten der Hauptseite: bei Ablauf sofort Bild und Zustand festhalten (siehe snapNow)
for (const m of ['waitForFunction', 'waitForSelector']) {
  const orig = page[m].bind(page);
  page[m] = async function ldcWrappedWait(...a) { try { return await orig(...a); } catch (e) { await snapNow(e); throw e; } };
}
// Klick/Auswahl auf ein Element, das die Oberfläche gerade neu zeichnet (Ereignis vom Server, langsamer Rechner): Puppeteer bricht dann
// vor dem eigentlichen Klick ab („detached“, „not clickable“) – kurz warten, Element neu suchen und erneut versuchen
for (const m of ['click', 'select']) {
  const orig = page[m].bind(page);
  page[m] = async function ldcWrappedWait(sel, ...a) {
    for (let i = 1; ; i++) {
      try { return await orig(sel, ...a); } catch (e) {
        if (i >= 5 || !/detached|not clickable|Node is either not visible|not an HTMLElement/i.test(e.message)) throw e;
        await page.waitForSelector(sel, { timeout: T(3000) }).catch(() => {});
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  };
}
// Rückfragen (prompt/confirm) zentral beantworten: Standard = Vorgabe übernehmen bzw. bestätigen; je Schritt anpassbar
let dialogAnswer = {};
page.on('dialog', (d) => {
  const a = dialogAnswer;
  const done = d.type() === 'prompt' ? d.accept(a.prompt ?? d.defaultValue()) : (a.confirm === false ? d.dismiss() : d.accept());
  done.catch(() => {});
});
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
/** Wartezeiten skalieren (langsamere Rechner, z. B. CI: LDC_SLOW=3) */
const T = (ms) => ms * (Number(process.env.LDC_SLOW) || 1);
/** Feldwert setzen wie eine Eingabe (input + change), ersetzt den bisherigen Inhalt */
/** Unterbereich in „Einrichten“ öffnen (Klick auf das Element, unabhängig von Layoutverschiebungen) und warten, bis er sichtbar ist */
const subnav = async (name) => {
  await clickNow(`#setupNav button[data-sub="${name}"]`);
  await page.waitForFunction((n) => document.querySelector(`#setupNav button[data-sub="${n}"]`).classList.contains('on'), { timeout: T(3000) }, name);
};
/** Klick auf Elemente in Listen, die gerade neu gezeichnet werden können: bei „detached“ neu suchen und erneut klicken */
// Auswahl in einer Liste, die gerade neu gezeichnet werden kann: wählen, auf die Wirkung warten, sonst erneut
const selectRetry = async (sel, value, done, tries = 3, ...args) => {
  for (let i = 1; ; i++) {
    await page.waitForSelector(sel, { timeout: T(5000) });
    await page.select(sel, value);
    try { await page.waitForFunction(done, { timeout: T(3000), polling: 200 }, ...args); return; } catch (e) { if (i >= tries) throw e; }
  }
};
// Rechtsklick auf ein Element, das gerade neu gezeichnet werden kann: erneut versuchen, bis das Kontextmenü offen ist
const rightClickRetry = async (sel, tries = 5) => {
  for (let i = 1; ; i++) {
    try {
      await page.waitForSelector(sel, { timeout: T(3000) });
      await page.click(sel, { button: 'right' });
      await page.waitForSelector('#ctxMenu:not([hidden])', { timeout: T(1500) });
      return;
    } catch (e) { if (i >= tries) throw e; await sleep(200); }
  }
};
/** in einem Schritt suchen und klicken – page.$eval sucht und klickt getrennt; zeichnet die Seite dazwischen neu, geht der Klick ins Leere */
/** echter Mausklick an der aktuellen Stelle des Elements (für Elemente, die auf pointerdown reagieren und oft neu gezeichnet werden) */
const tapNow = async (sel) => {
  const r = await page.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
  if (!r) throw new Error('nicht gefunden: ' + sel);
  await page.mouse.click(r.x, r.y);
};
/** Knopf in einem „⋯ Mehr“- oder 🧰-Werkzeug-Menü (Redesign R1): Menü mit echtem Klick öffnen (falls zu), dann den Eintrag anklicken */
const menuClick = async (sel, p = page) => {
  /* Editoren zeichnen sich bei Ereignissen neu (gedrosselte CPU: gern genau zwischen Öffnen und Antippen) – dann noch einmal */
  for (let i = 1; ; i++) {
    try {
      const btn = await p.evaluate((x) => {
        const e = document.querySelector(x); if (!e) return null;
        const w = e.closest('.ovf'); if (!w || e.offsetParent !== null) return '';   /* sichtbar (Menü offen, Kiosk): direkt */
        const b = w.querySelector('.ovfbtn'); if (!b.id) b.id = 'ovfb' + Math.random().toString(36).slice(2, 8); return '#' + b.id;
      }, sel);
      if (btn === null) throw new Error('nicht gefunden: ' + sel);
      if (btn) { await p.click(btn); await p.waitForFunction((x) => document.querySelector(x)?.offsetParent !== null, { timeout: T(3000) }, sel); }
      await p.click(sel);
      return;
    } catch (e) {
      if (i >= 4 || !/nicht gefunden|No element found|detached|not clickable|Node is|Waiting failed|exceeded/i.test(e.message)) throw e;
      await p.evaluate(() => document.querySelectorAll('.ovf.open').forEach((w) => w.classList.remove('open'))).catch(() => {});
      await sleep(400);
    }
  }
};
/** Einrichten › Gerätetypen: suchen und einen Typ öffnen – die Liste zeichnet nach dem Suchen (und nach dem Laden der Benutzung) neu,
 *  ein Klick kann ins Leere gehen; wiederholen, bis die Kopfzeile genau diesen Typ zeigt (gedrosselte CPU) */
const openDevType = async (q, re, model) => {
  await setVal('#setupTypes [data-q]', q);
  for (let k = 0; ; k++) {
    await page.waitForFunction((r) => [...document.querySelectorAll('#setupTypes [data-pick]')].some((b) => new RegExp(r).test(b.textContent)), { timeout: T(5000) }, re);
    await page.evaluate((r) => [...document.querySelectorAll('#setupTypes [data-pick]')].find((b) => new RegExp(r).test(b.textContent))?.click(), re);
    const ok = await page.waitForFunction((m) => new RegExp(m).test(document.querySelector('#setupTypes .dthead h3')?.textContent || '') && document.querySelector('#setupTypes .dtmode tbody tr'), { timeout: T(3000) }, model).then(() => true).catch(() => false);
    if (ok) return;
    if (k >= 4) assert.fail(`Gerätetyp ${q} öffnet nicht`);
  }
};
const clickNow = async (sel) => { const ok = await page.evaluate((x) => { const e = document.querySelector(x); if (!e) return false; e.click(); return true; }, sel); if (!ok) throw new Error('nicht gefunden: ' + sel); };
/** Szenen-Editor: über „＋ Lampen / Gruppen …“ Lampen bzw. eine Gruppe hinzufügen und übernehmen */
const addToScene = async ({ fixtures = [], group = null }) => {
  await clickNow('#scPick');
  await page.waitForSelector('#scPicker', { timeout: T(3000) });
  await page.evaluate((fx, g) => {
    const tick = (sel) => { const c = document.querySelector(sel); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); };
    if (g !== null) tick(`#scPicker [data-pkg="${g}"]`);
    for (const f of fx) tick(`#scPicker [data-pkf="${f}"]`);
    document.querySelector('#pkApply').click();
  }, fixtures, group);
};
/** ⚙ Einstellungen über ☰ öffnen und einen Reiter wählen (Redesign R2) */
const openSettings = async (tab) => {
  await page.click('#tMenu'); await clickNow('#menu button[data-m="settings"]');
  await page.waitForSelector('#dlgSettings[open]', { timeout: T(5000) });
  if (tab) { await clickNow(`#dlgSettings .sttabs [data-tab="${tab}"]`); await page.waitForSelector(`#dlgSettings [data-panel="${tab}"]:not([hidden])`, { timeout: T(3000) }); }
};
const closeSettings = async () => { await clickNow('#stDone'); await page.waitForFunction(() => !document.querySelector('#dlgSettings').open, { timeout: T(3000) }); };
const clickRetry = async (sel, tries = 5) => {
  for (let i = 1; ; i++) {
    try { await page.waitForSelector(sel, { timeout: T(3000) }); await page.click(sel); return; } catch (e) {
      if (i >= tries || !/detached|not clickable|Node is/i.test(e.message)) throw e;
      await sleep(200);
    }
  }
};
// in einem Schritt suchen und setzen (zeichnet die Seite dazwischen neu, ginge die Eingabe sonst ins Leere)
const setVal = async (sel, v) => { const ok = await page.evaluate((x, val) => { const e = document.querySelector(x); if (!e) return false; e.value = val; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; }, sel, v); if (!ok) throw new Error('nicht gefunden: ' + sel); };
/** Feld setzen, bis die Wirkung da ist (das Feld kann gerade neu gezeichnet werden – die Eingabe ginge dann auf dem alten Element verloren) */
const setValRetry = async (sel, v, done, tries = 3) => {
  for (let i = 1; ; i++) {
    await page.waitForSelector(sel, { timeout: T(5000) });
    await setVal(sel, v);
    try { await page.waitForFunction(done, { timeout: T(3000), polling: 300 }); return; } catch (e) { if (i >= tries) throw e; }
  }
};
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('    JS-Fehler im Browser: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await step('Gast: Seite lädt, verbunden, nur ansehen', async () => {
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000) });
  assert.strictEqual(await page.evaluate(() => window.ldc.api.role), 'guest');
  assert.ok(await page.evaluate(() => document.body.classList.contains('readonly')), 'readonly');
  assert.strictEqual(await page.$eval('#roleName', (e) => e.textContent), 'Anmelden');
});

await step('Admin meldet sich an und importiert „Unsere Kirche“ aus dem DMX Simulator', async () => {
  await menuClick('#tUser');
  await page.waitForSelector('#dlgLogin[open]');
  await page.click('#lgAccount summary');
  await page.type('#lgUser', 'admin'); await page.type('#lgPass', ADMIN_PW);
  await page.click('#lgOk');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: T(10000) });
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
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 10, { timeout: T(15000) });
  const st = await page.evaluate(() => ({ fx: window.ldc.st.show.fixtures.length, layouts: window.ldc.st.layouts.map((l) => l.name), venue: window.ldc.st.show.venue.width }));
  assert.strictEqual(st.fx, 15); assert.deepStrictEqual(st.layouts, ['Gottesdienst']);
  assert.ok(st.venue > 5, 'Raum aus dem Import');
});

await step('Pad antippen startet die Szene in der Engine, Lampen leuchten', async () => {
  const name = await page.$eval('.pad.scene b', (e) => e.textContent);
  await page.click('.pad.scene');
  await page.waitForFunction(() => document.querySelector('.pad.scene.on'), { timeout: T(5000) });
  await page.waitForFunction(() => [...window.ldc.st.store.universes.values()].some((b) => b.some((v) => v > 0)), { timeout: T(5000) });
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
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 10, { timeout: T(5000) });
  const r = await page.evaluate(() => window.ldcCommand('alles aus'));
  assert.ok(r.actions.some((a) => a.kind === 'stopAll'), JSON.stringify(r));
  await sleep(500);
  const running = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.running).length));
  assert.strictEqual(running, 0);
});

await step('Sprachbefehle unscharf: Gruppe „Orgel-Scheinwerfer“ als „Orgel Scheinwerfer 100 %“ / „Orgelscheinwerfer blau“, Szene vor „Licht aus“', async () => {
  // reine Auswertung (ohne Netz)
  const v = await page.evaluate(async () => {
    const { matchName, parseCommands } = await import('/app/sim/voice.js');
    const g = [{ id: 1, name: 'Orgel-Scheinwerfer' }, { id: 2, name: 'Links' }];
    const fns = [{ id: 'a', name: 'Gottesdienst' }, { id: 'e', name: 'Abendmahl-Licht' }];
    return { a: matchName(g, 'Orgel Scheinwerfer 100%').hit?.id, b: matchName(g, 'Orgelscheinwerfer hundert Prozent').hit?.id, c: matchName(g, 'orgelscheinwerfa 50').hit?.id,
      d: parseCommands('Abendmahl Licht aus', { functions: fns }).actions[0], e: parseCommands('alles aus', { functions: fns }).actions[0]?.kind };
  });
  assert.deepStrictEqual([v.a, v.b, v.c], [1, 1, 1], JSON.stringify(v));
  assert.ok(v.d?.kind === 'fn' && v.d.id === 'e' && v.d.on === false, 'Szene mit „Licht“ im Namen: ' + JSON.stringify(v.d));
  assert.strictEqual(v.e, 'stopAll');
  // echt: Gruppe anlegen, per Text steuern
  const fx = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.slice(0, 2).map((f) => f.id)));
  const existing = await page.evaluate(() => window.ldc.api.call('group.list').then((l) => l.find((x) => x.name === 'Orgel-Scheinwerfer')));
  const g = existing || await page.evaluate((f) => window.ldc.api.call('group.create', { name: 'Orgel-Scheinwerfer', fixtures: f }), fx);
  await page.waitForFunction(() => (window.ldc.st.show.groups || []).some((x) => x.name === 'Orgel-Scheinwerfer'), { timeout: T(8000) });
  const quickKeys = () => page.evaluate(() => window.ldc.api.call('engine.get').then((e) => e.overrides.filter((k) => k.startsWith('quick-') && k !== 'quick-all')));
  let r = await page.evaluate(() => window.ldcCommand('Orgel Scheinwerfer 100%'));
  assert.ok(r.actions[0]?.kind === 'group' && /Orgel-Scheinwerfer: 100 %/.test(r.actions[0].text), JSON.stringify(r));
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.some((k) => k.startsWith('quick-') && k !== 'quick-all')), { timeout: T(5000), polling: 300 });
  r = await page.evaluate(() => window.ldcCommand('Orgelscheinwerfer blau 50 Prozent'));
  assert.ok(/blau 50 %/.test(r.actions[0]?.text || ''), JSON.stringify(r));
  r = await page.evaluate(() => window.ldcCommand('Orgel Scheinwerfer freigeben'));
  assert.ok(/freigegeben/.test(r.actions[0]?.text || ''), JSON.stringify(r));
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.some((k) => k.startsWith('quick-') && k !== 'quick-all')), { timeout: T(5000), polling: 300 });
  assert.deepStrictEqual(await quickKeys(), []);
  if (!existing) await page.evaluate((id) => window.ldc.api.call('group.delete', { id }), g.id);
  // Sprachbefehl hat die Gruppe im Schnellzugriff gewählt: zurück auf „Alle Lampen“, 100 %
  await page.evaluate(() => { const q = document.querySelector('#qLevel'); q.value = 255; document.querySelector('#tQuick').click(); document.querySelector('#qGroups button[data-g="all"]').click(); document.querySelector('#tQuick').click(); });
});

await step('„Stimmung speichern“ legt eine Szene an und ins Layout, Rückgängig über das Menü', async () => {
  await page.evaluate(() => window.ldc.api.call('function.start', { id: window.ldc.st.show.functions.find((f) => f.type === 'scene').qlcFid }));
  await sleep(500);
  dialogAnswer = { prompt: 'Test-Stimmung', confirm: false };
  const before = await page.evaluate(() => window.ldc.st.layouts[0].pages[0].items.length);
  await page.click('#tSnap');
  await page.waitForFunction(() => window.ldc.st.show.functions.some((f) => f.name === 'Test-Stimmung'), { timeout: T(8000) });
  dialogAnswer = {};
  await page.waitForFunction((n) => window.ldc.st.layouts[0].pages[0].items.length === n + 1, { timeout: T(3000) }, before);
  await page.waitForFunction(() => [...document.querySelectorAll('.pad b')].some((b) => b.textContent === 'Test-Stimmung'), { timeout: T(3000) });
  const sc = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Test-Stimmung')));
  const vals = (await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), sc.id)).values;
  assert.ok(vals.some((v) => v.value > 0), 'aufgenommene Werte');
  await page.click('#tMenu'); await page.click('#menu button[data-m="undo"]');
  await page.waitForFunction(() => !window.ldc.st.show.functions.some((f) => f.name === 'Test-Stimmung'), { timeout: T(8000) });
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
});

await step('Schnellzugriff Gruppen: alle Lampen blau, Helligkeit, freigeben', async () => {
  await page.click('#tQuick');
  await page.waitForFunction(() => !document.querySelector('#quick').hidden && document.querySelectorAll('#qColors button').length >= 10, { timeout: T(3000) });
  await page.click('#qColors button[data-c="#0040ff"]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.includes('quick-all')), { timeout: T(5000), polling: 300 });
  await sleep(400);
  // L1 (Vega Arc): Kanal 1 Dimmer, 2 Rot, 3 Grün, 4 Blau
  const v = await page.evaluate(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values.slice(0, 4)));
  assert.deepStrictEqual(v, [255, 0, 64, 255], 'L1 blau: ' + v);
  assert.ok(await page.$eval('#qGroups button[data-g="all"]', (b) => b.classList.contains('act')), 'als aktiv markiert');
  // Sprachbefehl „Links rot 50 Prozent“, dann „Links freigeben“
  const g = await page.evaluate(() => window.ldc.st.show.groups.find((x) => x.name === 'Links'));
  if (g) {
    const r = await page.evaluate(() => window.ldcCommand('Links rot 50 Prozent'));
    assert.strictEqual(r.actions[0].kind, 'group', JSON.stringify(r));
    await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.includes('quick-' + window.ldc.st.show.groups.find((x) => x.name === 'Links').id)), { timeout: T(5000), polling: 300 });
    await page.evaluate(() => window.ldcCommand('Links freigeben'));
  }
  for (let k = 0; ; k++) {   /* gedrosselte CPU: ein noch gebündelt wartendes Setzen kann nach dem Freigeben ankommen – dann noch einmal freigeben */
    await page.click('#qReleaseAll');
    const free = await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.length === 0), { timeout: T(5000), polling: 300 }).then(() => true, () => false);
    if (free) break;
    if (k >= 2) assert.fail('Schnellzugriff ließ sich nicht freigeben: ' + await page.evaluate(() => window.ldc.api.call('engine.get').then((e) => e.overrides.join(', '))));
  }
  await page.click('#tQuick');
});

await step('Fader „Lampen“ im Layout regelt die Helligkeit in der Engine', async () => {
  await page.evaluate(async () => {
    const l = { id: 'lyTest', name: 'Fader-Test', pages: [{ id: 'pg1', name: 'Seite', items: [
      { id: 'faAltar', type: 'fader', kind: 'level', fn: '', fixtures: ['fx0', 'fx7'], groups: [], label: 'Altar', color: '', size: 't' }] },
      // zweite Seite: Fader mit demselben Ziel (andere Reihenfolge) – läuft mit dem ersten gemeinsam
      { id: 'pg2', name: 'Zwei', items: [{ id: 'faAltar2', type: 'fader', kind: 'level', fn: '', fixtures: ['fx7', 'fx0'], groups: [], label: 'Altar auch', color: '', size: 't' }] }] };
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: [...(r.value || []), l] });
  });
  await page.waitForFunction(() => window.ldc.st.layouts.some((l) => l.id === 'lyTest'), { timeout: T(10000) })
    .catch(async (e) => { console.log('    DEBUG', JSON.stringify(await page.evaluate(() => window.ldc.dbg()))); throw e; });
  await page.select('#layoutSel', 'lyTest');
  await page.waitForSelector('.pad.lfader[data-item="faAltar"]:not(.missing)', { timeout: T(10000) })
    .catch(async (e) => { console.log('    DEBUG', JSON.stringify(await page.evaluate(() => ({ ...window.ldc.dbg(), layoutId: window.ldc.st.layoutId, pads: document.querySelectorAll('.pad').length, fx: window.ldc.st.show.fixtures.length })))); throw e; });
  const box = await (await page.$('.pad.lfader[data-item="faAltar"] .track')).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.5);
  await sleep(600);
  const eng = await page.evaluate(() => window.ldc.api.call('engine.get'));
  const LK = 'lv:f.fx0.fx7';   // Schlüssel aus dem Ziel (Lampen), nicht aus dem Element
  assert.ok(eng.levels[LK] > 100 && eng.levels[LK] < 160, JSON.stringify(eng.levels));
  const dimmer = await page.evaluate(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[0]));
  assert.strictEqual(dimmer, eng.levels[LK], 'Dimmer von L1 folgt dem Fader');
  // zweite Seite: der Fader mit demselben Ziel zeigt denselben Wert
  await clickNow('#pageBar button[data-page="pg2"]');
  await page.waitForSelector('.pad.lfader[data-item="faAltar2"]', { timeout: T(5000) });
  const pct = Math.round(eng.levels[LK] / 2.55) + '%';
  await page.waitForFunction((p) => document.querySelector('.pad.lfader[data-item="faAltar2"] .val')?.textContent === p, { timeout: T(5000) }, pct);
  await clickNow('#pageBar button[data-page="pg1"]');
  await page.waitForSelector('.pad.lfader[data-item="faAltar"]', { timeout: T(5000) });
  // zurück auf 0 und Layout wieder entfernen
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 1);
  await sleep(500);
  await page.evaluate(() => window.ldc.api.call('engine.level.set', { key: 'lv:f.fx0.fx7', fixtures: [], value: 0 }));
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => l.id !== 'lyTest') });
  });
  await page.select('#layoutSel', 'auto');
});

await step('Layout „Automatisch“: nur Seiten mit Inhalt, neue Szene ohne Neuladen auf „Stimmungen“, Effekt- und Gruppen-Fader wirken, als eigenes Layout kopieren', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  const pageIds = () => page.$$eval('#pageBar button[data-page]', (l) => l.map((b) => b.dataset.page));
  const openPage = async (id) => { await clickNow(`#pageBar button[data-page="${id}"]`); await page.waitForFunction((i) => document.querySelector(`#pageBar button[data-page="${i}"]`)?.classList.contains('on'), { timeout: T(3000) }, id); };
  await page.select('#layoutSel', 'auto');
  await page.waitForFunction(() => window.ldc.st.layoutId === 'auto' && !document.querySelector('#pageBar').hidden, { timeout: T(5000) });
  // Kopfzeile: statt ✎ Bearbeiten „Als Layout kopieren“ (das Layout entsteht automatisch), Hinweis in der Seitenleiste
  assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('#tEdit').offsetParent === null, document.querySelector('#tAutoCopy').offsetParent !== null, !!document.querySelector('#pageBar .autohint')]), [true, true, true], 'Kopieren statt Bearbeiten');
  /* „Als Layout kopieren“ gehört nur zu Bedienen: in anderen Bereichen ausgeblendet */
  await clickNow('#areas button[data-area="cue"]');
  await page.waitForFunction(() => document.body.classList.contains('area-cue') && document.querySelector('#tAutoCopy').offsetParent === null, { timeout: T(5000) });
  await clickNow('#areas button[data-area="play"]');
  await page.waitForFunction(() => document.body.classList.contains('area-play') && document.querySelector('#tAutoCopy').offsetParent !== null, { timeout: T(5000) });
  // Seiten: genau die mit Inhalt (aus dem Projekt gerechnet), „Alle Funktionen“ zuerst und mit Filter
  const expected = await page.evaluate(() => {
    const f = window.ldc.st.show.functions, has = (types) => f.some((x) => types.includes(x.type));
    return ['au-all', has(['scene']) && 'au-moods', has(['matrix', 'sequence', 'efx', 'collection']) && 'au-effects', (window.ldc.st.show.groups || []).some((g) => g.fixtures.length) && 'au-groups', has(['chaser', 'show']) && 'au-cues'].filter(Boolean);
  });
  assert.deepStrictEqual(await pageIds(), expected);
  assert.ok(!(await page.$eval('#filters', (e) => e.hidden)), 'Filter auf „Alle Funktionen“');
  assert.strictEqual(await page.$$eval('#pads .pad[data-id]', (l) => l.length), await page.evaluate(() => window.ldc.st.show.functions.length), 'alle Funktionen');
  // Musik: Seite erscheint mit der ersten Regel (ohne Neuladen) und verschwindet wieder
  const audioBefore = (await api('project.extra.get', { key: 'audioTriggers' })).value ?? null;
  const target = await page.evaluate(() => window.ldc.st.show.functions.find((f) => f.type === 'scene'));
  await page.evaluate(() => { window.__autoNoReload = 1; });
  await api('project.extra.set', { key: 'audioTriggers', value: { enabled: false, bands: 4, bars: [{ bar: 1, function: target.qlcFid, action: 'trigger', min: 120, max: 180 }] } });
  await page.waitForSelector('#pageBar button[data-page="au-music"]', { timeout: T(8000) });
  await openPage('au-music');
  await page.waitForSelector(`#pads .widget.waudio[data-item="aua-audio"]`, { timeout: T(3000) });
  await page.waitForSelector(`#pads .pad[data-item="aux-${target.id}"]`, { timeout: T(3000) });
  assert.ok(await page.$eval('#filters', (e) => e.hidden), 'Filter nur auf „Alle Funktionen“');
  await api('project.extra.set', { key: 'audioTriggers', value: audioBefore || { enabled: false, bands: 4, bars: [] } });
  await page.waitForFunction(() => !document.querySelector('#pageBar button[data-page="au-music"]') && document.querySelector('#pageBar button.on')?.dataset.page === 'au-all', { timeout: T(8000) });

  // Gruppen: Fader der ersten Gruppe auf etwa die Hälfte – Engine (gemeinsamer Schlüssel der Gruppe) und Dimmer im Universe
  await openPage('au-groups');
  const grp = await page.evaluate(() => {
    const st = window.ldc.st, g = st.show.groups.find((x) => x.fixtures.some((id) => st.show.fixtures.find((f) => f.id === id)?.channels.some((c) => c.role === 'dimmer')));
    const f = st.show.fixtures.find((x) => g.fixtures.includes(x.id) && x.channels.some((c) => c.role === 'dimmer'));
    return { id: g.id, uni: f.universe, ch: f.address - 1 + f.channels.findIndex((c) => c.role === 'dimmer') };
  });
  const GK = 'lv:g.' + grp.id.replace(/[^A-Za-z0-9_-]/g, '');
  const gsel = `#pads .pad.lfader[data-item="aug-${grp.id}"]`;
  await page.waitForSelector(gsel, { timeout: T(3000) });
  const gb = await (await page.$(gsel + ' .track')).boundingBox();
  await page.mouse.click(gb.x + gb.width * 0.5, gb.y + gb.height / 2);
  await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => e.levels[k] > 100 && e.levels[k] < 160), { timeout: T(5000), polling: 200 }, GK);
  const lv = (await api('engine.get')).levels[GK];
  await page.waitForFunction((u, c, v) => window.ldc.api.call('universe.values', { universe: u }).then((r) => r.values[c] === v), { timeout: T(5000), polling: 200 }, grp.uni, grp.ch, lv);
  // Gruppe: Farbe gilt wie der Schnellzugriff (Übersteuerung quick-<Gruppe>), „aus“ gibt Fader und Farbe frei
  const csel = `#pads .widget.wgcolor[data-item="auc-${grp.id}"]`;
  await page.waitForFunction((s) => document.querySelector(s)?.classList.contains('on'), { timeout: T(3000) }, csel);
  await page.click(csel + ' [data-gcolor="#0040ff"]');
  await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => (e.overrides || []).includes(k)), { timeout: T(5000), polling: 200 }, 'quick-' + grp.id);
  assert.strictEqual((await api('engine.get')).levels[GK], lv, 'Farbe ändert die Helligkeit nicht');

  // neue Szene: erscheint ohne Neuladen auf „Stimmungen“ (mit Farbfeld), die Fader-Stellung der Gruppe bleibt beim Neu-Erzeugen
  const builds = await page.evaluate(() => window.ldc.st.autoBuilds);
  const sc = await api('scene.create', { name: 'Auto-Test Stimmung', values: [], autoLayouts: false });
  await openPage('au-moods');
  await page.waitForFunction((q) => { const f = window.ldc.st.show.functions.find((x) => x.qlcFid === q); return f && document.querySelector(`#pads .pad[data-item="aum-${f.id}"] .scsw`); }, { timeout: T(8000) }, sc.id);
  assert.ok(await page.evaluate((b) => window.ldc.st.autoBuilds > b && window.__autoNoReload === 1, builds), 'neu erzeugt, Seite nicht neu geladen');
  await openPage('au-groups');
  await page.waitForFunction((s, p) => document.querySelector(s + ' .val')?.textContent === p, { timeout: T(3000) }, gsel, Math.round(lv / 2.55) + '%');
  await page.click(csel + ' [data-gon]');
  await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => !e.levels[k] && !(e.overrides || []).includes('quick-' + k.slice(5))), { timeout: T(5000), polling: 200 }, GK);
  await api('function.delete', { id: sc.id });

  // Effekte: RGB-Muster „Fill“ rot auf einer Gruppe – Knopf startet, Fader auf ~25 % senkt die Ausgabe (Intensität in QLC+)
  await api('function.stopAll', {}).catch(() => {});
  const qg = (await api('group.list'))[0];
  const mx = await api('matrix.create', { name: 'Auto-Test Fill', group: qg.id, algorithm: 'Fill', colors: ['#ff0000', null] });
  await page.waitForSelector('#pageBar button[data-page="au-effects"]', { timeout: T(8000) });
  await openPage('au-effects');
  const mxId = await page.waitForFunction((q) => window.ldc.st.show.functions.find((x) => x.qlcFid === q)?.id, { timeout: T(5000) }, mx.id).then((h) => h.jsonValue());
  await page.waitForSelector(`#pads .pad[data-item="aue-${mxId}"]`, { timeout: T(5000) });
  assert.ok(await page.$(`#pads .pad[data-item="aue-${mxId}"] canvas.mxpv`), 'Vorschau des Musters');
  await page.click(`#pads .pad[data-item="aue-${mxId}"]`);
  await page.waitForFunction((q) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === q)?.running), { timeout: T(5000), polling: 200 }, mx.id);
  // rote Kanäle der Lampen in der Gruppe des Musters
  const reds = await page.evaluate((name) => {
    const st = window.ldc.st, g = st.show.groups.find((x) => x.name === name);
    return st.show.fixtures.filter((f) => g.fixtures.includes(f.id)).flatMap((f) => f.channels.map((c, i) => (c.role === 'red' ? [f.universe, f.address - 1 + i] : null)).filter(Boolean));
  }, qg.name);
  assert.ok(reds.length > 0, 'Gruppe hat Lampen mit Rot');
  const redMax = () => page.evaluate(async (list) => {
    const unis = {}; for (const [u] of list) unis[u] ||= (await window.ldc.api.call('universe.values', { universe: u })).values;
    return Math.max(...list.map(([u, c]) => unis[u][c]));
  }, reds);
  await page.waitForFunction(async (list) => { for (const [u, c] of list) if ((await window.ldc.api.call('universe.values', { universe: u })).values[c] > 200) return true; return false; }, { timeout: T(5000), polling: 250 }, reds);
  const fsel = `#pads .pad.lfader[data-item="auf-${mxId}"]`;
  const fb = await (await page.$(fsel + ' .track')).boundingBox();
  await page.mouse.click(fb.x + fb.width * 0.25, fb.y + fb.height / 2);
  await page.waitForFunction((q) => window.ldc.api.call('function.list').then((l) => { const i = l.find((f) => f.id === q)?.intensity; return i > 0.15 && i < 0.35; }), { timeout: T(5000), polling: 200 }, mx.id);
  for (let i = 0; i < 25 && (await redMax()) > 100; i++) await sleep(200);
  const r25 = await redMax();
  assert.ok(r25 > 25 && r25 < 100, 'Rot folgt dem Fader (~25 %): ' + r25);
  await api('function.stop', { id: mx.id });
  await api('function.delete', { id: mx.id });

  // „Als Layout kopieren“: normales, bearbeitbares Layout; beim zweiten Mal Nachfrage (beide behalten = zweite Kopie)
  const before = await page.evaluate(() => window.ldc.st.layouts.length);
  dialogAnswer = { prompt: 'Auto-Kopie' };
  await clickNow('#tAutoCopy');
  await page.waitForFunction((n) => window.ldc.st.layouts.length === n + 1 && window.ldc.st.layoutId !== 'auto', { timeout: T(5000) }, before);
  const copy = await page.evaluate(() => window.ldc.st.layouts.find((l) => l.id === window.ldc.st.layoutId));
  assert.strictEqual(copy.name, 'Auto-Kopie');
  assert.ok(copy.autoCopy && copy.pages.length >= 2 && copy.pages[0].items.every((x) => x.type === 'fn'), 'Seiten kopiert: ' + copy.pages.map((p) => p.name));
  assert.ok(copy.pages.every((p) => p.items.every((x) => !/^au[a-z]-/.test(x.id))), 'eigene IDs');
  await page.waitForFunction((id) => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.some((l) => l.id === id && l.autoCopy)), { timeout: T(5000), polling: 300 }, copy.id);
  assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('#tEdit').offsetParent !== null, document.querySelector('#tAutoCopy').offsetParent === null]), [true, true], '✎ Bearbeiten wieder da');
  await page.click('#tEdit');
  await page.waitForFunction(() => document.body.classList.contains('editing'), { timeout: T(3000) });
  await clickNow('#editBar [data-e="done"]');
  await page.waitForFunction(() => !document.body.classList.contains('editing'), { timeout: T(3000) });
  await page.select('#layoutSel', 'auto');
  dialogAnswer = { prompt: 'Auto-Kopie 2' };
  await clickNow('#tAutoCopy');
  await page.waitForFunction((n) => window.ldc.st.layouts.filter((l) => l.autoCopy).length === 2 && window.ldc.st.layouts.length === n + 2, { timeout: T(5000) }, before);
  dialogAnswer = {};
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.filter((l) => l.autoCopy).length === 2 && !window.ldc.dbg().savePending), { timeout: T(5000), polling: 300 });
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => !l.autoCopy) });
  });
  await page.waitForFunction(() => !window.ldc.st.layouts.some((l) => l.autoCopy), { timeout: T(5000) });
  await page.select('#layoutSel', 'auto');
});

await step('Bereich „Ablauf“: Chaser wählen, Start und Weiter schalten in der Engine', async () => {
  await page.click('#areas button[data-area="cue"]');
  await page.waitForFunction(() => !document.querySelector('#areaCue').hidden && document.querySelectorAll('#cueList li[data-step]').length > 0, { timeout: T(5000) });
  const name = await page.$eval('#cueSel', (s) => s.options[s.selectedIndex].textContent);
  assert.strictEqual(name, 'Lobpreis Farbwechsel');
  assert.strictEqual(await page.$eval('#cueGo', (b) => b.textContent), 'Start ▶');
  await page.click('#cueGo');
  await page.waitForFunction(() => document.querySelector('#cueList li.cur'), { timeout: T(5000) });
  const id = await page.evaluate(() => Number(document.querySelector('#cueSel').value));
  // der Start läuft über den MasterTimer – bis „läuft“ gemeldet wird, kann es einen Takt dauern
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running), { timeout: T(5000), polling: 200 }, id);
  await page.keyboard.press('PageDown');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step >= 1), { timeout: T(5000), polling: 200 }, id);
  assert.match(await page.$eval('#cueCur', (e) => e.textContent), /^\d+\. /);
});

await step('Bereich „Live“: Hinweise, was läuft (mit Stopp), Lampenliste', async () => {
  try {
  await page.click('#areas button[data-area="live"]');
  await page.waitForFunction(() => document.querySelectorAll('#lampList .lamp').length === 15, { timeout: T(5000) });
  assert.ok(await page.$eval('#diag', (e) => e.children.length > 0));
  await page.waitForFunction(() => document.querySelector('#runningList button[data-stop]'), { timeout: T(3000) });
  // leuchtende Lampe in der Liste (der Farbwechsel blendet über – kurz kann alles dunkel sein)
  await page.waitForFunction(() => [...document.querySelectorAll('#lampList small')].some((s) => / %$/.test(s.textContent)), { timeout: T(5000), polling: 200 });
  // den Chaser stoppen (seine gerade laufende Schritt-Szene steht ebenfalls in der Liste)
  const chId = await page.evaluate(() => window.ldc.st.fnList.find((f) => f.type === 'Chaser').id);
  await page.waitForSelector(`#runningList button[data-stop="${chId}"]`, { timeout: T(3000) });
  await page.click(`#runningList button[data-stop="${chId}"]`);
  await page.waitForFunction((i) => !document.querySelector(`#runningList button[data-stop="${i}"]`), { timeout: T(3000) }, chId);
  await page.evaluate(() => window.ldc.api.call('engine.blackout.set', { on: true }));
  await page.waitForFunction(() => [...document.querySelectorAll('#diag li.bad')].some((li) => li.textContent.includes('Blackout')), { timeout: T(3000) });
  // ohne Ausgang (Test-Pult): Hinweis „keinen Ausgang“
  assert.ok(await page.$eval('#diag', (e) => e.textContent.includes('keinen Ausgang')), 'Hinweis fehlender Ausgang');
  await page.evaluate(() => window.ldc.api.call('engine.blackout.set', { on: false }));
  // Übersteuerung erscheint mit Namen und lässt sich freigeben
  await page.evaluate(() => window.ldc.api.call('engine.override.set', { key: 'dmxtest', values: [{ universe: 1, address: 510, value: 50 }] }));
  await page.waitForFunction(() => !document.querySelector('#ovSection').hidden && /Kanaltest/.test(document.querySelector('#ovList').textContent), { timeout: T(3000) });
  assert.ok(await page.$eval('#diag', (e) => /Übersteuerung/.test(e.textContent)), 'Hinweis Übersteuerung');
  await page.click('#ovList button[data-release="dmxtest"]');
  await page.waitForFunction(() => document.querySelector('#ovSection').hidden, { timeout: T(3000) });
  // DMX-Ansicht: je Lampe alle Kanäle mit Werten aus QLC+
  await page.click('#lampMode button[data-mode="dmx"]');
  await page.waitForFunction(() => document.querySelectorAll('#lampList .dmxfx').length === 15 && document.querySelectorAll('#lampList .ch').length > 15, { timeout: T(3000) });
  await page.click('#lampMode button[data-mode="color"]');
  await page.waitForFunction(() => document.querySelectorAll('#lampList .lamp').length === 15, { timeout: T(3000) });
  } finally {
    /* bei einem Fehler nicht den laufenden Farbwechsel, Blackout oder die Übersteuerung in die nächsten Schritte mitnehmen */
    await page.evaluate(async () => { const api = window.ldc.api, ch = window.ldc.st.fnList.find((f) => f.type === 'Chaser');
      if (ch) await api.call('function.stop', { id: ch.id }).catch(() => {});
      await api.call('engine.blackout.set', { on: false }).catch(() => {}); await api.call('engine.override.clear', { key: 'dmxtest' }).catch(() => {}); }).catch(() => {});
  }
  await page.click('#areas button[data-area="play"]');
});

await step('Ablauf im Browser anlegen und bearbeiten (Schritte, Notizen), dann abspielen', async () => {
  await page.click('#areas button[data-area="cue"]');
  dialogAnswer = { prompt: 'Test-Ablauf' };
  await menuClick('#cueNew');
  await page.waitForFunction(() => !document.querySelector('#cueEditor').hidden && document.querySelectorAll('#ceRows tr[data-i]').length === 1, { timeout: T(5000) });
  dialogAnswer = {};
  await page.click('#ceAdd');
  const scenes = await page.evaluate(() => window.ldc.st.fnList.filter((f) => f.type === 'Scene').slice(0, 2).map((f) => String(f.id)));
  await page.select('#ceRows tr[data-i="0"] select.fn', scenes[0]);
  await page.select('#ceRows tr[data-i="1"] select.fn', scenes[1]);
  await setVal('#ceRows tr[data-i="0"] input.note', 'Einzug');
  await setVal('#ceRows tr[data-i="1"] input.note', 'Predigt');
  await setVal('#ceRows tr[data-i="1"] input.fi', '2');
  await page.click('#ceSave');
  await page.waitForFunction(() => document.querySelector('#cueEditor').hidden, { timeout: T(5000) });
  const id = await page.evaluate(() => Number(document.querySelector('#cueSel').value));
  const c = await page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }), id);
  assert.strictEqual(c.name, 'Test-Ablauf');
  assert.deepStrictEqual(c.steps.map((s) => [String(s.function), s.note, s.fadeIn, s.hold]), [[scenes[0], 'Einzug', 0, 4294967294], [scenes[1], 'Predigt', 2000, 4294967294]]);
  await page.click('#cueGo');
  await page.waitForFunction(() => document.querySelector('#cueCurNote').textContent === 'Einzug', { timeout: T(5000) });
  await page.click('#cueGo');
  await page.waitForFunction(() => document.querySelector('#cueCurNote').textContent === 'Predigt', { timeout: T(5000) });
  await page.click('#cueStop');
  await page.click('#areas button[data-area="play"]');
});

await step('Ablauf: lange Liste scrollen – „Zurück / Weiter / Stopp“ bleibt oben sichtbar (sticky)', async () => {
  const id = await page.evaluate(async () => {
    const api = window.ldc.api; const sc = (await api.call('function.list')).filter((f) => f.type === 'Scene');
    return (await api.call('chaser.create', { name: 'Langer Ablauf', steps: Array.from({ length: 25 }, (_, i) => ({ function: sc[i % sc.length].id, note: 'Teil ' + (i + 1), hold: null })) })).id;
  });
  await page.evaluate((i) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: i })), id);
  await page.click('#areas button[data-area="cue"]');
  await page.waitForFunction(() => document.querySelectorAll('#cueList li[data-step]').length === 25, { timeout: T(5000) });
  await page.$eval('#areaCue', (a) => { a.scrollTop = a.scrollHeight; });
  await sleep(300);
  const r = await page.evaluate(() => { const a = document.querySelector('#areaCue'), g = document.querySelector('#cueGo').getBoundingClientRect();
    return { scrolled: a.scrollTop, goTop: g.top, areaTop: a.getBoundingClientRect().top, bottom: g.bottom, h: innerHeight }; });
  assert.ok(r.scrolled > 100, 'Liste lang genug zum Scrollen: ' + JSON.stringify(r));
  assert.ok(r.goTop >= r.areaTop - 2 && r.bottom <= r.h, '„Weiter“ bleibt sichtbar: ' + JSON.stringify(r));
  try {
    // und lässt sich drücken: an seiner Stelle liegt „Weiter“ obenauf (nicht die Zeile darunter). Ausgelöst wird per DOM-Klick –
    // ein Mausklick von Puppeteer auf ein klebendes Element in einem gescrollten Bereich traf bei gedrosselter CPU (4×) einmal die
    // Zeile 20 darunter (Server-Protokoll: „Starting from step 19“ = cue.goto), weil Lage-Berechnung und Klick auseinanderliefen
    const top = await page.evaluate(() => { const g = document.querySelector('#cueGo').getBoundingClientRect(); return document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2)?.id; });
    assert.strictEqual(top, 'cueGo', '„Weiter“ liegt über der Liste');
    await clickNow('#cueGo');
    await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step === 0), { timeout: T(5000), polling: 200 }, id);
  } finally {
    // aufräumen auch bei einem Fehler – sonst stört der weiterlaufende Ablauf die folgenden Schritte (Ausgabe, Auswahl)
    await page.evaluate((i) => window.ldc.api.call('cue.stop', { id: i }).then(() => window.ldc.api.call('function.delete', { id: i })), id).catch(() => {});
    await page.$eval('#areaCue', (a) => { a.scrollTop = 0; }).catch(() => {});
  }
  await page.click('#areas button[data-area="play"]');
});

await step('Sequenz: anlegen, Licht je Schritt übernehmen (📷), abspielen – QLC+ gibt die Schrittwerte aus', async () => {
  const light = (v) => page.evaluate((x) => window.ldc.api.call('engine.override.set', { key: 'seqtest', values: [{ universe: 1, address: 1, value: x }] }), v);
  await light(111); await sleep(300);
  await page.click('#areas button[data-area="cue"]');
  dialogAnswer = { prompt: 'Test-Sequenz' };
  await menuClick('#cueNewSeq');
  await page.waitForFunction(() => !document.querySelector('#cueEditor').hidden && document.querySelectorAll('#ceRows tr[data-i] button.cap').length === 1, { timeout: T(5000) });
  dialogAnswer = {};
  // anderes Licht einstellen, dann „＋ Schritt“ übernimmt es sofort
  await light(222); await sleep(300);
  await clickNow('#ceAdd');   // Hinweis-Banner verschiebt die Seite – direkt auslösen
  await page.waitForFunction(() => document.querySelectorAll('#ceRows tr[data-i]').length === 2, { timeout: T(5000) });
  await page.evaluate(() => window.ldc.api.call('engine.override.clear', { key: 'seqtest' }));
  await clickNow('#ceSave');
  await page.waitForFunction(() => document.querySelector('#cueEditor').hidden, { timeout: T(5000) });
  const id = await page.evaluate(() => Number(document.querySelector('#cueSel').value));
  const out = () => page.evaluate(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[0]));
  await page.click('#cueGo');
  await page.waitForFunction(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[0] === 111), { timeout: T(5000), polling: 200 });
  await page.click('#cueGo');
  await page.waitForFunction(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[0] === 222), { timeout: T(5000), polling: 200 });
  assert.strictEqual(await out(), 222);
  await page.click('#cueStop');
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), id);
  await page.click('#areas button[data-area="play"]');
});

await step('Sequenz-Editor: Schritt antippen = live, Licht direkt im Schritt (Gruppe/Farbe), Schritt aus Szene (Lampe aufnehmen), markierte Schritte gemeinsam', async () => {
  // zwei Lampen mit Rot/Grün/Blau; die Sequenz kennt erst die erste, die Szene nutzt die zweite
  const fx = await page.evaluate(() => window.ldc.st.show.fixtures.filter((f) => Number.isInteger(f.qlcId) && f.channels.some((c) => c.role === 'blue')).slice(0, 2)
    .map((f) => ({ q: f.qlcId, red: f.channels.findIndex((c) => c.role === 'red'), blue: f.channels.findIndex((c) => c.role === 'blue') })));
  assert.strictEqual(fx.length, 2, 'zwei Farb-Lampen im Testprojekt');
  const [A, B] = fx;
  const sq = await page.evaluate((a) => window.ldc.api.call('sequence.create', { name: 'Licht-Seq', fixtures: [a] }), A.q);
  const sc = await page.evaluate((b) => window.ldc.api.call('scene.create', { name: 'Szene-B', values: [{ fixture: b.q, channel: b.red, value: 200 }] }), B);
  const addrA = await page.evaluate((q) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === q).address), A.q);
  const outA = (ch) => page.evaluate((i) => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[i]), addrA - 1 + ch);
  await page.click('#areas button[data-area="setup"]');
  await subnav('seq');
  await page.waitForFunction((id) => document.querySelector('#setupSeq [data-sel]')?.value === String(id) || [...document.querySelectorAll('#setupSeq [data-sel] option')].some((o) => o.value === String(id)), { timeout: T(5000) }, sq.id);
  await page.select('#setupSeq [data-sel]', String(sq.id));
  // Schritt 1 ist gewählt, unten das Licht-Feld
  await page.waitForSelector('#setupSeq [data-seqlight]:not([hidden]) [data-sall]', { timeout: T(5000) });
  assert.ok(await page.$eval('#setupSeq [data-rows] tr[data-i="0"]', (tr) => tr.classList.contains('stepsel')));
  await clickNow('#setupSeq [data-seqlight] [data-sall]');
  await page.waitForSelector('#setupSeq [data-seqlight] [data-sc="#0040ff"]:not([disabled])', { timeout: T(3000) });
  await clickNow('#setupSeq [data-seqlight] [data-sc="#0040ff"]');
  // live: Blau der Lampe leuchtet, ohne dass die Sequenz läuft
  await page.waitForFunction((i) => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[i] === 255), { timeout: T(5000), polling: 200 }, addrA - 1 + A.blue);
  // neuer Schritt aus der Szene: Lampe B kommt in die Sequenz
  dialogAnswer = { confirm: true };
  await clickNow('#setupSeq [data-addscene]');
  await page.waitForSelector('dialog.sqscene[open] [data-plist] input', { timeout: T(5000) });
  await page.evaluate((id) => { document.querySelector(`dialog.sqscene [data-plist] input[value="${id}"]`).checked = true; }, sc.id);
  await clickNow('dialog.sqscene button[value="ok"]');
  await page.waitForFunction(() => document.querySelectorAll('#setupSeq [data-rows] tr[data-i]').length === 2 && document.querySelector('#setupSeq [data-rows] tr[data-i="1"]').classList.contains('stepsel'), { timeout: T(5000) });
  dialogAnswer = {};
  // beide markieren, Halten 2 s für beide
  for (const i of [0, 1]) await page.$eval(`#setupSeq [data-rows] tr[data-i="${i}"] [data-mark]`, (c) => c.click());
  await page.waitForSelector('#setupSeq [data-bulk]:not([hidden])', { timeout: T(3000) });
  await setVal('#setupSeq [data-bulkhold]', '2');
  await clickNow('#setupSeq [data-bulkapply]');
  await clickNow('#setupSeq [data-editor] [data-save]');
  await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((c) => c.steps.length === 2 && c.steps.every((x) => x.hold === 2000)), { timeout: T(5000), polling: 300 }, sq.id);
  const c = await page.evaluate((id) => window.ldc.api.call('cue.get', { id }), sq.id);
  const val = (st, q, ch) => st.values.find((v) => v[0] === q && v[1] === ch)?.[2];
  assert.strictEqual(val(c.steps[0], A.q, A.blue), 255, 'Schritt 1: Blau aus dem Licht-Feld');
  assert.strictEqual(val(c.steps[1], B.q, B.red), 200, 'Schritt 2: Rot aus der Szene');
  assert.strictEqual(val(c.steps[1], A.q, A.blue), 0, 'Schritt 2: übrige Lampen aus');
  assert.strictEqual(val(c.steps[0], B.q, B.red), 0, 'Lampe B in Schritt 1 aufgenommen (aus)');
  // Stufe 2: Gesamtdauer, Unterschied zum vorigen Schritt, Schritte erzeugen (Lauflicht über beide Lampen, angehängt)
  await page.waitForFunction(() => /Dauer: 4 s/.test(document.querySelector('#setupSeq [data-total]')?.textContent || ''), { timeout: T(5000) });
  assert.ok(await page.$eval('#setupSeq [data-rows] tr[data-i="1"]', (tr) => /Δ 2 Lampen/.test(tr.textContent)), 'Unterschied zu Schritt 1');
  await clickNow('#setupSeq [data-gen]');
  await page.waitForSelector('dialog.seqgen[open] [data-gkind]', { timeout: T(3000) });
  await page.select('dialog.seqgen [data-gkind]', 'chase');
  await clickNow('dialog.seqgen button[value="ok"]');
  await page.waitForFunction(() => document.querySelectorAll('#setupSeq [data-rows] tr[data-i]').length === 4 && /erzeugt/.test(document.querySelector('#setupSeq [data-rows] tr[data-i="2"]').textContent), { timeout: T(5000) });
  await page.waitForFunction(() => /Dauer: 7 s/.test(document.querySelector('#setupSeq [data-total]').textContent), { timeout: T(3000) });
  await clickNow('#setupSeq [data-editor] [data-save]');
  await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((x) => x.steps.length === 4), { timeout: T(5000), polling: 300 }, sq.id);
  const g = await page.evaluate((id) => window.ldc.api.call('cue.get', { id }), sq.id);
  const lit = (st) => [...new Set(st.values.filter((v) => v[2] > 0).map((v) => v[0]))];
  assert.strictEqual(lit(g.steps[2]).length, 1, 'Lauflicht: eine Lampe an');
  assert.strictEqual(lit(g.steps[3]).length, 1);
  assert.notDeepStrictEqual(lit(g.steps[2]), lit(g.steps[3]), 'nächste Lampe');
  // eigene Reihenfolge: erst Lampe B, dann A antippen; Zusatz-Einstellungen nur bei der passenden Art; bisherige ersetzen
  await clickNow('#setupSeq [data-gen]');
  await page.waitForSelector('dialog.seqgen[open] [data-gkind]', { timeout: T(3000) });
  await page.select('dialog.seqgen [data-gkind]', 'trail');
  assert.deepStrictEqual(await page.$$eval('dialog.seqgen [data-gpar]', (l) => l.filter((x) => !x.hidden).map((x) => x.dataset.gpar)), ['trail'], 'nur Schweif-Länge');
  await page.select('dialog.seqgen [data-gkind]', 'chase');
  assert.ok(await page.$eval('dialog.seqgen [data-gownwrap]', (x) => x.hidden), 'Antippen erst bei „eigene Reihenfolge“');
  await page.select('dialog.seqgen [data-gorder]', 'own');
  await page.waitForSelector(`dialog.seqgen [data-gown] [data-gownid="${B.q}"]`, { timeout: T(3000) });
  await clickNow(`dialog.seqgen [data-gown] [data-gownid="${B.q}"]`);
  await clickNow(`dialog.seqgen [data-gown] [data-gownid="${A.q}"]`);
  assert.deepStrictEqual(await page.$$eval('dialog.seqgen [data-gown] button.on b', (l) => l.map((b) => b.textContent).sort()), ['1', '2'], 'nummeriert');
  assert.strictEqual(await page.$eval(`dialog.seqgen [data-gown] [data-gownid="${B.q}"] b`, (b) => b.textContent), '1', 'B zuerst');
  await page.$eval('dialog.seqgen [data-greplace]', (c) => { c.checked = true; });
  dialogAnswer = { confirm: true };
  await clickNow('dialog.seqgen button[value="ok"]');
  await page.waitForFunction(() => document.querySelectorAll('#setupSeq [data-rows] tr[data-i]').length === 2, { timeout: T(5000) });
  dialogAnswer = {};
  await clickNow('#setupSeq [data-editor] [data-save]');
  await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((x) => x.steps.length === 2), { timeout: T(5000), polling: 300 }, sq.id);
  const o = await page.evaluate((id) => window.ldc.api.call('cue.get', { id }), sq.id);
  assert.deepStrictEqual([lit(o.steps[0]), lit(o.steps[1])], [[B.q], [A.q]], 'eigene Reihenfolge: B, dann A');
  // Editor verlassen → Live-Vorschau endet
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction((i) => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[i] === 0), { timeout: T(5000), polling: 300 }, addrA - 1 + A.blue);
  await page.evaluate((i) => Promise.all(i.map((id) => window.ldc.api.call('function.delete', { id }))), [sq.id, sc.id]);
  void outA;
});

await step('Einrichten › Abläufe und Sequenzen: anlegen, Schritte, Wiederholen/Richtung, umbenennen, löschen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="chaser"]');
  await page.waitForFunction(() => !document.querySelector('#setupChaser').hidden, { timeout: T(3000) });
  dialogAnswer = { prompt: 'Setup-Ablauf' };
  await clickNow('#setupChaser [data-new]');
  await page.waitForFunction(() => document.querySelectorAll('#setupChaser [data-rows] tr[data-i]').length === 1, { timeout: T(5000) });
  dialogAnswer = {};
  await clickNow('#setupChaser [data-add]');
  await clickNow('#setupChaser [data-rows] tr[data-i="1"] [data-dup]');
  await page.waitForFunction(() => document.querySelectorAll('#setupChaser [data-rows] tr[data-i]').length === 3, { timeout: T(3000) });
  assert.ok(await page.$eval('#setupChaser [data-editor]', (e) => e.classList.contains('dirty')), 'Änderung wird als ungespeichert markiert');
  await page.$eval('#setupChaser [data-rows] tr[data-i="2"] input.note', (e) => { e.value = 'Ende'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await clickNow('#setupChaser [data-save]');
  const id = await page.evaluate(() => Number(document.querySelector('#setupChaser [data-sel]').value));
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.count === 3 && c.steps[2].note === 'Ende'), { timeout: T(5000), polling: 300 }, id);
  await page.select('#setupChaser [data-order]', 'pingpong');
  await page.select('#setupChaser [data-dir]', 'backward');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.runOrder === 'pingpong' && c.direction === 'backward' && c.count === 3), { timeout: T(5000), polling: 300 }, id);
  dialogAnswer = { prompt: 'Setup-Ablauf 2' };
  await clickNow('#setupChaser [data-ren]');
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.name === 'Setup-Ablauf 2'), { timeout: T(5000), polling: 300 }, id);
  dialogAnswer = { confirm: true };
  await clickNow('#setupChaser [data-del]');
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.id === i)), { timeout: T(5000), polling: 300 }, id);
  dialogAnswer = {};
  // Sequenz: erster Schritt = Licht von jetzt
  await clickNow('#setupNav button[data-sub="seq"]');
  dialogAnswer = { prompt: 'Setup-Sequenz' };
  await clickNow('#setupSeq [data-new]');
  await page.waitForFunction(() => document.querySelectorAll('#setupSeq [data-rows] tr[data-i] button.cap').length === 1, { timeout: T(5000) });
  dialogAnswer = {};
  const sid = await page.evaluate(() => Number(document.querySelector('#setupSeq [data-sel]').value));
  assert.strictEqual(await page.evaluate((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.type), sid), 'Sequence');
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sid);
  await page.waitForFunction(() => document.querySelector('#setupSeq [data-optrow]').hidden, { timeout: T(5000) });   // Liste folgt Änderungen von außen
  await clickNow('#setupNav button[data-sub="patch"]');
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Geräte: Gerät über die Suche hinzufügen, Adresse ändern, löschen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 15, { timeout: T(5000) });
  // Patchliste als CSV: Download abfangen und prüfen
  const csv = await page.evaluate(async () => {
    let blob = null; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { blob = b; return orig.call(URL, b); };
    document.querySelector('#fxCsv').click();
    for (let i = 0; i < 50 && !blob; i++) await new Promise((r) => setTimeout(r, 100));
    URL.createObjectURL = orig;
    return blob ? blob.text() : '';
  });
  const lines = csv.trim().split('\r\n');
  assert.strictEqual(lines.length, 16, 'Kopfzeile + 15 Lampen');
  assert.match(lines[0], /^\ufeff?"Universe";"Adresse";"bis";"Kanäle";"Name"/); // text() entfernt das BOM beim Lesen
  assert.match(lines[1], /^"1";"1";"10";"10";"L1 Ecke hinter dem Altar"/);
  await page.click('#fxAdd');
  await page.waitForSelector('#dlgFxAdd[open]');
  await page.type('#faSearch', 'generic dimmer');
  // die Trefferliste kommt evtl. zweimal (leere Suche beim Öffnen, dann die getippte) – klicken, bis das Gerät gewählt ist
  for (let i = 1; ; i++) {
    await page.waitForSelector('#faHits button[data-generic]', { timeout: T(3000) });
    await clickNow('#faHits button[data-generic]');
    const ok = await page.waitForFunction(() => /Generic Dimmer/.test(document.querySelector('#faChosen').textContent) && /Vorschlag/.test(document.querySelector('#faMsg').textContent), { timeout: T(2000) }).then(() => true, () => false);
    if (ok) break;
    if (i >= 4) assert.fail('Generic Dimmer nicht gewählt: ' + await page.$eval('#faMsg', (e) => e.textContent));
  }
  await setVal('#faName', 'Saallicht');
  await setVal('#faQty', '2');
  await page.waitForFunction(() => Number(document.querySelector('#faAddr').value) > 1, { timeout: T(3000) }).catch(() => {});
  const addr = Number(await page.$eval('#faAddr', (e) => e.value));
  assert.ok(addr > 1, 'freie Adresse vorgeschlagen: ' + addr);
  await page.click('#faOk');
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 17, { timeout: T(5000) });
  const added = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.filter((f) => f.name.startsWith('Saallicht')).map((f) => f.address)));
  assert.strictEqual(added.length, 2); assert.strictEqual(added[0], addr);
  // Adresse in der Tabelle ändern
  const id = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.name.startsWith('Saallicht')).id));
  await page.$eval(`#fxRows tr[data-id="${id}"] input.addr`, (e) => { e.value = '500'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i).address === 500), { timeout: T(5000), polling: 300 }, id);
  await page.waitForFunction((i) => document.querySelector(`#fxRows tr[data-id="${i}"] input.addr`)?.value === '500', { timeout: T(5000) }, id);
  await sleep(300); // Tabelle nach dem Ereignis fixture.changed neu gezeichnet
  // löschen (Rückfrage bestätigen)
  dialogAnswer = {};
  await page.click(`#fxRows button[data-del="${id}"]`);
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 16, { timeout: T(5000) });
  dialogAnswer = {};
  assert.ok(await page.$eval('#patchPlan', (e) => e.querySelectorAll('.seg').length === 16));
});

await step('Einrichten › Geräte: eigenes Gerät anlegen (Kanäle, Namen), dann direkt hinzufügen', async () => {
  await page.click('#fxAdd');
  await page.waitForSelector('#dlgFxAdd[open]');
  await page.click('#faOwn');
  await page.waitForSelector('#dlgFxDef[open]');
  await setVal('#fdManu', 'Testwerk');
  await setVal('#fdModel', 'Kirchen-PAR 4');
  for (let i = 0; i < 4; i++) await page.click('#fdAddCh');
  const roles = ['dimmer', 'red', 'green', 'blue'];
  for (let i = 0; i < 4; i++) await page.$eval(`#fdRows tr[data-i="${i}"] select`, (e, r) => { e.value = r; e.dispatchEvent(new Event('change', { bubbles: true })); }, roles[i]);
  await page.$eval('#fdRows tr[data-i="0"] input[data-k="name"]', (e) => { e.value = 'Helligkeit'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.match(await page.$eval('#fdInfo', (e) => e.textContent), /^4 Kanäle/);
  await page.click('#fdSave');
  // danach öffnet „Gerät hinzufügen“ mit dem neuen Gerät ausgewählt
  await page.waitForSelector('#dlgFxAdd[open]', { timeout: T(5000) });
  await page.waitForFunction(() => /Testwerk Kirchen-PAR 4/.test(document.querySelector('#faChosen').textContent), { timeout: T(5000) });
  assert.match(await page.$eval('#faMode', (e) => e.selectedOptions[0]?.textContent || ''), /4 Kanäle/);
  await page.click('#faOk');
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 17, { timeout: T(5000) });
  const f = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.find((x) => x.manufacturer === 'Testwerk')));
  assert.ok(f, 'Gerät gepatcht'); assert.strictEqual(f.channels, 4); assert.strictEqual(f.model, 'Kirchen-PAR 4');
  const def = await page.evaluate(() => window.ldc.api.call('library.definition.get', { manufacturer: 'Testwerk', model: 'Kirchen-PAR 4' }));
  assert.match(JSON.stringify(def), /Helligkeit/);
  await page.evaluate((id) => window.ldc.api.call('fixture.remove', { id }), f.id);
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 16, { timeout: T(5000) });
});

await step('Einrichten › Geräte: Modus in der Tabelle umstellen', async () => {
  const id = await page.evaluate(async () => {
    const lib = (await window.ldc.api.call('library.search', { q: 'super strobe' })).items.find((i) => i.model === 'LED Super Strobe ABL');
    return (await window.ldc.api.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '22 Channel', name: 'Strobo', universe: 1, address: 450, force: true })).fixtures[0].id;
  });
  await page.waitForSelector(`#fxRows tr[data-id="${id}"] select.mode`, { timeout: T(5000) });
  dialogAnswer = {};
  await selectRetry(`#fxRows tr[data-id="${id}"] select.mode`, '7 Channel', `window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === ${id})?.channels === 7)`);
  // Kanal-Eigenschaften: Überblenden aus für Kanal 1, wirkt in QLC+
  await clickRetry(`#fxRows tr[data-id="${id}"] button[data-chan]`);
  await page.waitForSelector('#dlgChan[open] #chRows tr[data-i="0"] input[data-k="canFade"]', { timeout: T(5000) });
  await page.$eval('#chRows tr[data-i="0"] input[data-k="canFade"]', (e) => { e.checked = false; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((i) => window.ldc.api.call('fixture.channels.get', { id: i }).then((r) => r.channels[0].canFade === false), { timeout: T(5000), polling: 300 }, id);
  await clickNow('#dlgChan button[value="ok"]');
  await page.waitForFunction(() => !document.querySelector('#dlgChan').open, { timeout: T(3000) });
  await page.evaluate((i) => window.ldc.api.call('fixture.remove', { id: i }), id);
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 16, { timeout: T(5000) });
});

await step('Einrichten › Geräte am Handy: Zeile aufklappen zeigt Typ, Modus, Adresse (bearbeitbar), „Alle Details“ bleibt nach dem Neuladen', async () => {
  const id = await page.evaluate(async () => {
    const lib = (await window.ldc.api.call('library.search', { q: 'super strobe' })).items.find((i) => i.model === 'LED Super Strobe ABL');
    return (await window.ldc.api.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '22 Channel', name: 'Handy-Strobo', universe: 1, address: 440, force: true })).fixtures[0].id;
  });
  const row = `#fxRows tr[data-id="${id}"]`;
  const shown = (sel) => page.$eval(sel, (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });   /* ohne isMobile/hasTouch: Puppeteer lädt sonst neu */
  try {
    await page.evaluate(() => localStorage.removeItem('ldc.fx.details'));
    await page.waitForSelector(`${row} select.mode`, { timeout: T(5000) });
    // zugeklappt: Name, Kurzzeile „Hersteller Modell · Modus“ und „U1 · 440“; Spalten Gerät/Adresse ausgeblendet, nichts seitlich zu schieben
    const sum = await page.$eval(`${row} .fxsum`, (e) => e.textContent.replace(/\s+/g, ' '));
    assert.match(sum, /LED Super Strobe ABL · 22 Channel/, 'Typ und Modus zugeklappt: ' + sum);
    assert.match(sum, /U1 · 440/, 'Universe · Adresse zugeklappt: ' + sum);
    assert.ok(await shown(`${row} input.name`), 'Name sichtbar');
    assert.ok(!(await shown(`${row} td.dev`)) && !(await shown(`${row} input.addr`)), 'Details zugeklappt verborgen');
    assert.strictEqual(await page.$eval(`${row} .fxexpbtn`, (b) => b.getAttribute('aria-expanded')), 'false');
    const box = await page.$eval(`${row} .fxexpbtn`, (b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    assert.ok(box[0] >= 40 && box[1] >= 40, 'Knopf mind. 40 px: ' + box);
    // aufklappen (Antippen): Gerät mit Modus-Auswahl, Universe, Adresse, Kanäle, Gruppen untereinander
    await page.$eval(`${row} .fxexpbtn`, (b) => b.scrollIntoView({ block: 'center' }));
    await page.click(`${row} .fxexpbtn`);
    await page.waitForFunction((r) => document.querySelector(`${r} .fxexpbtn`).getAttribute('aria-expanded') === 'true', { timeout: T(3000) }, row);
    assert.ok(await shown(`${row} select.mode`), 'Modus-Auswahl aufgeklappt sichtbar');
    assert.match(await page.$eval(`${row} td.dev`, (e) => e.textContent), /LED Super Strobe ABL/);
    assert.strictEqual(await page.$eval(`${row} input.addr`, (e) => e.value), '440');
    assert.ok(await shown(`${row} input.addr`), 'Adresse aufgeklappt sichtbar');
    assert.match(await page.$eval(`${row} .fxinfo`, (e) => e.textContent), /Gruppen/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'kein seitliches Schieben');
    // bearbeitbar wie am PC (derselbe Handler): Adresse ändern
    await page.$eval(`${row} input.addr`, (e) => { e.value = '445'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i)?.address === 445), { timeout: T(5000), polling: 300 }, id);
    await page.waitForFunction((r) => /U1 · 445/.test(document.querySelector(`${r} .fxsum`)?.textContent || ''), { timeout: T(5000) }, row);
    assert.ok(await page.$eval(row, (e) => e.classList.contains('open')), 'bleibt nach dem Neuzeichnen aufgeklappt');
    // Tastatur: Pfeil links klappt zu
    // Die Zeile wird nach der Adressänderung noch einmal neu gezeichnet (Neuladen, Modi): fiel das zwischen Fokus und Taste, ging die
    // Taste ins Leere (so in der CI). Pfeil links klappt nur zu (kein Umschalten) – Wiederholen ist also unschädlich.
    for (let i = 1; ; i++) {
      await page.focus(`${row} .fxexpbtn`); await page.keyboard.press('ArrowLeft');
      if (await page.waitForFunction((r) => document.querySelector(`${r} .fxexpbtn`).getAttribute('aria-expanded') === 'false', { timeout: T(3000) }, row).then(() => true, () => false)) break;
      if (i >= 3) assert.fail('Pfeil links klappt nicht zu');
    }
    // „Alle Details“: alle Zeilen offen, gemerkt nach dem Neuladen
    await clickNow('#fxDetails');
    await page.waitForFunction(() => [...document.querySelectorAll('#fxRows tr[data-id]')].every((tr) => tr.classList.contains('open')), { timeout: T(3000) });
    assert.strictEqual(await page.$eval('#fxDetails', (b) => b.getAttribute('aria-pressed')), 'true');
    await page.evaluate(() => localStorage.setItem('ldc.setup.sub', 'patch'));
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.fx.details')), '1', '„Alle Details“ gemerkt');
    await page.reload();
    await page.waitForFunction(() => window.ldc?.api?.connected && !window.ldc.dbg().loading && window.ldc.api.role === 'admin', { timeout: T(15000) });
    await clickNow('#areas button[data-area="setup"]');
    await page.waitForFunction((r) => document.querySelector(r)?.classList.contains('open') && document.querySelector('#fxDetails').getAttribute('aria-pressed') === 'true', { timeout: T(8000) }, row);
    assert.ok(await shown(`${row} input.addr`), 'nach dem Neuladen aufgeklappt');
    await clickNow('#fxDetails');
    await page.waitForFunction(() => ![...document.querySelectorAll('#fxRows tr[data-id]')].some((tr) => tr.classList.contains('open')), { timeout: T(3000) });
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.fx.details')), '0');
  } finally {
    await page.evaluate(() => localStorage.removeItem('ldc.fx.details'));
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.evaluate((i) => window.ldc.api.call('fixture.remove', { id: i }), id).catch(() => {});
  }
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 16, { timeout: T(5000) });
  // PC: Tabelle wie bisher, ohne Aufklapp-Knöpfe
  assert.ok(!(await page.$eval('#fxRows tr[data-id] .fxexpbtn', (b) => b.getBoundingClientRect().width > 0)), 'am PC kein ▸');
});

await step('Einrichten › Geräte › DMX-Plan: Lampe auf einen Kanal ziehen, antippen + Kanal antippen, DIP-Schalter, Konflikt fragt, lückenlos verteilen', async () => {
  const add = (name, universe, address) => page.evaluate(async (n, u, a) => {
    const lib = (await window.ldc.api.call('library.search', { q: 'super strobe' })).items.find((i) => i.model === 'LED Super Strobe ABL');
    return (await window.ldc.api.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '7 Channel', name: n, universe: u, address: a, force: true })).fixtures[0].id;
  }, name, universe, address);
  const addr = (i) => page.evaluate((x) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === x)), i);
  const id = await add('Plan-Test', 1, 300);
  const blk = `#patchGrid .pfx.first[data-fid="${id}"]`;
  await page.waitForSelector(blk, { timeout: T(5000) });
  // erst messen, wenn das Neuladen nach dem Hinzufügen fertig ist (sonst verschiebt sich die Seite noch, z. B. „Erste Schritte“)
  await sleep(400); await page.waitForFunction(() => !window.ldc.dbg().loading, { timeout: T(5000) }); await sleep(300);
  await page.$eval(blk, (e) => e.scrollIntoView({ block: 'center' })); await sleep(300);
  // ziehen: Block am Anfang greifen, auf Kanal 400 loslassen
  const b = await (await page.$(blk)).boundingBox();
  // Kanalbereich steht vorn auf jeder Lampe (z. B. „1–4“)
  assert.ok(await page.$$eval('#patchGrid .pfx.first .rng', (l) => l.length > 0 && l.every((e) => /^\d+(–\d+)?$/.test(e.textContent))), 'Kanalbereich auf den Lampen');
  const c = await (await page.$('#patchGrid .pgcells i[data-ch="400"]')).boundingBox();
  await page.mouse.move(b.x + 3, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(c.x + 3, c.y + c.height / 2, { steps: 8 });
  assert.ok(await page.$eval('#patchGrid .pgcells i[data-ch="400"]', (e) => e.classList.contains('ok')), 'Ziel grün');
  await page.mouse.up();
  await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i).address === 400), { timeout: T(5000), polling: 300 }, id);
  // antippen: Auswahl mit DIP-Schaltern (400 = 16 + 128 + 256 → Schalter 5, 8, 9)
  await page.waitForSelector(blk, { timeout: T(5000) });
  await page.$eval(blk, (e) => e.scrollIntoView({ block: 'center' })); await sleep(200);
  await page.click(blk);
  await page.waitForSelector('#patchGrid [data-sel]:not([hidden]) .dip', { timeout: T(3000) });
  assert.deepStrictEqual(await page.$$eval('#patchGrid .dip i', (l) => l.map((x, n) => (x.classList.contains('on') ? n + 1 : 0)).filter(Boolean)), [5, 8, 9]);
  // dann Kanal antippen
  await page.$eval('#patchGrid .pgcells i[data-ch="420"]', (e) => e.scrollIntoView({ block: 'center' })); await sleep(200);
  await page.click('#patchGrid .pgcells i[data-ch="420"]');
  await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i).address === 420), { timeout: T(5000), polling: 300 }, id);
  // auf eine belegte Stelle (Kanal 1): Rückfrage, „Nein“ lässt alles, wie es ist
  dialogAnswer = { confirm: false };
  await page.waitForFunction(() => !document.querySelector('#patchGrid [data-sel]').hidden, { timeout: T(3000) });
  await clickNow('#patchGrid .pgcells i[data-ch="1"]');
  await sleep(600);
  assert.strictEqual((await addr(id)).address, 420, 'Konflikt abgelehnt');
  dialogAnswer = {};
  await page.evaluate((i) => window.ldc.api.call('fixture.remove', { id: i }), id);
  // lückenlos verteilen in Universe 2 (in der CI gibt es anfangs nur eins – dann anlegen)
  if ((await page.evaluate(() => window.ldc.api.call('project.info'))).universes < 2) await page.evaluate(() => window.ldc.api.call('io.universe.add', {}));
  const a1 = await add('Pack A', 2, 50), a2 = await add('Pack B', 2, 200);
  await page.waitForSelector('#patchGrid [data-u="2"]', { timeout: T(5000) });
  await clickNow('#patchGrid [data-u="2"]');
  await page.waitForSelector(`#patchGrid .pfx[data-fid="${a2}"]`, { timeout: T(5000) });
  await clickNow('#patchGrid [data-pack]');
  await page.waitForFunction((x, y) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === x).address === 1 && l.find((f) => f.id === y).address === 8), { timeout: T(5000), polling: 300 }, a1, a2);
  for (const i of [a1, a2]) await page.evaluate((x) => window.ldc.api.call('fixture.remove', { id: x }), i);
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 16, { timeout: T(5000) });
});

await step('Einrichten › Geräte: Duplizieren (Dialog mit Vorschau, Konflikt sperrt OK) und Vorrat im DMX-Plan (hinein-/herausziehen, Maus und Finger, Markierung in der Liste)', async () => {
  const list = () => page.evaluate(() => window.ldc.api.call('fixture.list'));
  const one = async (i) => (await list()).find((f) => f.id === i);
  const id = await page.evaluate(async () => {
    const lib = (await window.ldc.api.call('library.search', { q: 'super strobe' })).items.find((i) => i.model === 'LED Super Strobe ABL');
    return (await window.ldc.api.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '7 Channel', name: 'Vorrat-Test', universe: 1, address: 300, force: true })).fixtures[0].id;
  });
  const created = [];
  try {
    // Duplizieren über ⧉ in der Zeile: Vorschau mit Namen und Adressen
    await page.waitForSelector(`#fxRows tr[data-id="${id}"] button[data-dup]`, { timeout: T(5000) });
    await clickNow(`#fxRows tr[data-id="${id}"] button[data-dup]`);
    await page.waitForSelector('#dlgFxDup[open] .fxduplist li', { timeout: T(5000) });
    assert.deepStrictEqual(await page.$$eval('#dlgFxDup .fxduplist li', (l) => l.map((li) => [li.querySelector('.nm').textContent, li.querySelector('.ad').textContent])), [['Vorrat-Test 2', 'U1 · 307–313']]);
    assert.match(await page.$eval('#dlgFxDup .fxdupscenes', (e) => e.textContent), /Szenen werden nicht kopiert/);
    await setVal('#dlgFxDup [data-k="count"]', '2');
    await page.waitForFunction(() => document.querySelectorAll('#dlgFxDup .fxduplist li').length === 2 && !document.querySelector('#dlgFxDup [data-act="ok"]').disabled, { timeout: T(5000) });
    // ab Adresse: auf eine belegte Adresse → rot, OK gesperrt
    const taken = (await list()).find((f) => f.universe === 1 && f.id !== id);
    await page.$eval('#dlgFxDup input[name="fxdupMode"][value="manual"]', (r) => r.click());
    await setVal('#dlgFxDup [data-k="addr"]', String(taken.address));
    await page.waitForFunction(() => document.querySelector('#dlgFxDup .fxduplist li.bad') && document.querySelector('#dlgFxDup [data-act="ok"]').disabled, { timeout: T(5000) });
    assert.match(await page.$eval('#dlgFxDup .fxduplist li.bad', (e) => e.textContent), /belegt/);
    // zurück auf automatisch → anlegen
    await page.$eval('#dlgFxDup input[name="fxdupMode"][value="auto"]', (r) => r.click());
    await page.waitForFunction(() => !document.querySelector('#dlgFxDup .fxduplist li.bad') && !document.querySelector('#dlgFxDup [data-act="ok"]').disabled, { timeout: T(5000) });
    await clickNow('#dlgFxDup [data-act="ok"]');
    await page.waitForFunction(() => !document.querySelector('#dlgFxDup'), { timeout: T(5000) });
    const copies = (await list()).filter((f) => /^Vorrat-Test [23]$/.test(f.name)).sort((a, b) => a.address - b.address);
    created.push(...copies.map((f) => f.id));
    assert.deepStrictEqual(copies.map((f) => [f.name, f.address]), [['Vorrat-Test 2', 307], ['Vorrat-Test 3', 314]]);
    // in den Vorrat ziehen (Maus): Block im Raster auf den Vorrat-Kasten
    const c2 = copies[0].id;
    const blk = `#patchGrid .pfx.first[data-fid="${c2}"]`;
    await clickNow('#patchGrid [data-u="1"]');   /* der Schritt davor endet in Universe 2 */
    await page.waitForSelector(blk, { timeout: T(5000) });
    await sleep(300); await page.waitForFunction(() => !window.ldc.dbg().loading, { timeout: T(5000) }); await sleep(300);
    await page.$eval('#patchGrid [data-poolbox]', (e) => e.scrollIntoView({ block: 'start' })); await sleep(300);
    // Ziehen mit der Maus. Die Hinweiszeile oben („… liegt jetzt im Vorrat“, 3 s) verschob früher beim Erscheinen/Verschwinden die
    // ganze Seite (heute überlagert sie, geprüft unten); damals griff die Maus in der CI eine andere Lampe oder ließ neben dem Raster los.
    // Deshalb weiter: erst ohne Hinweiszeile messen, vor dem Drücken prüfen, dass unter der Maus wirklich `from` liegt, und erst loslassen,
    // wenn die Vorschau das Ziel zeigt (Kanal grün/rot markiert bzw. Vorrat hervorgehoben) – sonst neu messen und nachfahren.
    const drag = async (from, to) => {
      await page.waitForFunction(() => document.querySelector('#banner')?.hidden !== false, { timeout: T(8000), polling: 100 });
      const at = (x, start) => page.evaluate((s, st) => {
        const e = document.querySelector(s); if (!e) return null;
        const r = e.getBoundingClientRect();
        const p = st ? { x: r.x + 4, y: r.y + r.height / 2 } : { x: r.x + Math.min(20, r.width / 2), y: r.y + Math.min(14, r.height / 2) };
        return !st || document.elementFromPoint(p.x, p.y)?.closest(s) === e ? p : null;
      }, x, start);
      let a = null;
      for (let i = 0; i < 20 && !(a = await at(from, true)); i++) await sleep(150);
      if (!a) throw new Error('Ziehen: nicht greifbar ' + from);
      await page.mouse.move(a.x, a.y); await page.mouse.down();
      const hit = () => page.evaluate((s) => { const e = document.querySelector(s); return !!e && (e.matches('summary') ? e.closest('[data-poolbox]').classList.contains('drop') : e.classList.contains('ok') || e.classList.contains('no')); }, to);
      for (let i = 0; i < 5; i++) {
        const b = await at(to, false);
        await page.mouse.move(b.x, b.y, { steps: i ? 3 : 10 }); await sleep(100);
        if (await hit()) break;
      }
      await page.mouse.up();
    };
    await drag(blk, '#patchGrid [data-poolbox] > summary');
    await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i)?.pool), { timeout: T(5000), polling: 300 }, c2);
    // der Hinweis „… liegt jetzt im Vorrat“ überlagert die Seite: Raster bleibt stehen, wenn er erscheint und wieder verschwindet
    await page.waitForFunction(() => !document.querySelector('#banner').hidden && /Vorrat/.test(document.querySelector('#banner').textContent), { timeout: T(5000) });
    const gridTop = () => page.$eval('#patchGrid [data-cells]', (e) => Math.round(e.getBoundingClientRect().top));
    const topWith = await gridTop();
    await page.waitForFunction(() => document.querySelector('#banner').hidden, { timeout: T(8000), polling: 100 });
    assert.strictEqual(await gridTop(), topWith, 'Raster verschiebt sich nicht mit dem Hinweis');
    // Lampenliste: Chip „im Vorrat“, Vorrat-Kasten zählt
    await page.waitForSelector(`#fxRows tr[data-id="${c2}"] .fxchip.pool`, { timeout: T(5000) });
    await page.waitForFunction(() => document.querySelector('#patchGrid [data-poolcount]').textContent === '1', { timeout: T(5000) });
    // Zustand: keine Warnung „kein Ausgang“ für den Vorrat
    const info = await page.evaluate(() => window.ldc.api.call('project.info'));
    assert.ok(info.pool > 1, 'Vorrat angelegt');
    assert.ok(!(await page.evaluate(() => window.ldc.api.call('health.get'))).warnings.some((w) => w.universe === info.pool), 'keine Warnung für den Vorrat');
    assert.ok(!(await page.$$eval('#patchGrid [data-unis] button', (l) => l.map((b) => b.dataset.u))).includes(String(info.pool)), 'kein Reiter für den Vorrat');
    // zweite Kopie mit dem Finger (Zeigerereignisse „touch“, kurz halten, dann ziehen) in den Vorrat
    const c3 = copies[1].id;
    const blk3 = `#patchGrid .pfx.first[data-fid="${c3}"]`;
    await page.waitForSelector(blk3, { timeout: T(5000) });
    await page.waitForFunction(() => document.querySelector('#banner')?.hidden !== false, { timeout: T(8000), polling: 100 });   /* siehe drag() */
    await page.evaluate(async (from) => {
      const el = document.querySelector(from), r = el.getBoundingClientRect(), x = r.x + 4, y = r.y + r.height / 2;
      const t = document.querySelector('#patchGrid [data-poolbox] > summary').getBoundingClientRect();
      const ev = (type, target, cx, cy) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: cx, clientY: cy, button: 0, isPrimary: true }));
      ev('pointerdown', el, x, y);
      await new Promise((ok) => setTimeout(ok, 450));   /* kurz halten = anheben */
      for (let i = 1; i <= 8; i++) ev('pointermove', window, x + (t.x + 20 - x) * i / 8, y + (t.y + 12 - y) * i / 8);
      ev('pointerup', window, t.x + 20, t.y + 12);
    }, blk3);
    await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i)?.pool), { timeout: T(5000), polling: 300 }, c3);
    await page.waitForFunction(() => document.querySelector('#patchGrid [data-poolcount]').textContent === '2', { timeout: T(5000) });
    // aus dem Vorrat auf eine belegte Adresse: Rückfrage bietet die nächste freie an, „Nein“ lässt sie im Vorrat
    const chip = `#patchGrid .pchip[data-fid="${c2}"]`;
    await page.waitForSelector(chip, { timeout: T(5000) });
    const busyCh = (await list()).filter((f) => f.universe === 1 && !f.pool).sort((x, y) => x.address - y.address)[0].address;
    dialogAnswer = { confirm: false };
    await drag(chip, `#patchGrid .pgcells i[data-ch="${busyCh}"]`);
    await sleep(800);
    assert.ok((await one(c2)).pool, 'Konflikt: bleibt im Vorrat');
    dialogAnswer = {};
    // auf einen freien Kanal (480): liegt wieder in Universe 1
    await page.$eval('#patchGrid .pgcells i[data-ch="480"]', (e) => e.scrollIntoView({ block: 'center' })); await sleep(300);
    await page.waitForSelector(chip, { timeout: T(5000) });
    await page.$eval('#patchGrid [data-poolbox]', (e) => e.scrollIntoView({ block: 'start' })); await sleep(200);
    await page.evaluate(() => window.scrollBy(0, -10)); await sleep(100);
    const tgt = await page.evaluate(() => { const e = document.querySelector('#patchGrid .pgcells i[data-ch="480"]'); const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < window.innerHeight; });
    if (!tgt) await page.setViewport({ width: 1280, height: 1400, deviceScaleFactor: 1 });
    await sleep(300);
    await drag(chip, '#patchGrid .pgcells i[data-ch="480"]');
    await page.waitForFunction((i) => window.ldc.api.call('fixture.list').then((l) => { const f = l.find((x) => x.id === i); return f && !f.pool && f.universe === 1 && f.address === 480; }), { timeout: T(5000), polling: 300 }, c2);
    await page.waitForFunction((i) => !document.querySelector(`#fxRows tr[data-id="${i}"] .fxchip.pool`), { timeout: T(5000) }, c2);
  } finally {
    dialogAnswer = {};
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    for (const i of [id, ...created]) await page.evaluate((x) => window.ldc.api.call('fixture.remove', { id: x }), i).catch(() => {});
    // leeren Vorrat wieder entfernen (spätere Schritte zählen Universes)
    const pool = (await page.evaluate(() => window.ldc.api.call('project.info'))).pool;
    if (pool) await page.evaluate((u) => window.ldc.api.call('io.universe.remove', { universe: u }), pool).catch(() => {});
  }
  await page.waitForFunction(() => document.querySelectorAll('#fxRows tr[data-id]').length === 16, { timeout: T(5000) });
});

await step('Gottesdienst › Planer: Liedliste einfügen, Stimmung je Lied, Ablauf erstellen (Zuordnung wird gemerkt); Präsentation: Seite, Ausprobieren', async () => {
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="planner"]');
  await page.waitForSelector('#setupPlanner [data-def] option[value]:not([value=""])', { timeout: T(5000) });
  const scenes = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Scene').slice(0, 2)));
  await page.select('#setupPlanner [data-def]', String(scenes[0].id));
  await page.$eval('#setupPlanner [data-list]', (t) => { t.value = '1. Testlied Eins\nPredigt\n- Testlied Zwei'; });
  await clickNow('#setupPlanner [data-fromtext]');
  await page.waitForFunction(() => document.querySelectorAll('#setupPlanner [data-rows] tr[data-i]').length === 3, { timeout: T(3000) });
  const rows = await page.$$eval('#setupPlanner [data-rows] tr[data-i]', (l) => l.map((tr) => [tr.querySelector('[data-t]').value, tr.querySelector('[data-ty]').value, tr.querySelector('[data-m]').value]));
  assert.deepStrictEqual(rows.map((r) => [r[0], r[1]]), [['Testlied Eins', 'song'], ['Predigt', 'item'], ['Testlied Zwei', 'song']]);
  assert.strictEqual(rows[0][2], String(scenes[0].id), 'Lied bekommt die Standard-Stimmung');
  await page.select('#setupPlanner [data-rows] tr[data-i="2"] [data-m]', String(scenes[1].id));
  await setVal('#setupPlanner [data-name]', 'Planer-Test');
  await clickNow('#setupPlanner [data-create]');
  await page.waitForFunction(() => !document.querySelector('#areaCue').hidden, { timeout: T(5000) });
  const c = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Planer-Test')));
  const cue = await page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }), c.id);
  assert.deepStrictEqual(cue.steps.map((s) => [s.function, s.note]), [[scenes[0].id, 'Testlied Eins'], [scenes[1].id, 'Testlied Zwei']], 'Predigt ohne Stimmung übersprungen');
  const moods = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songMoods' }).then((r) => r.value));
  assert.ok(moods.some((m) => m.title === 'Testlied Zwei' && m.function === scenes[1].id), 'Zuordnung gemerkt');
  // Präsentation: Seite zeigt die gemerkte Zuordnung; „Ausprobieren“ startet die Stimmung zum Lied
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="present"]');
  await page.waitForSelector('#setupPresent [data-moods] tr[data-mo]', { timeout: T(5000) });
  await page.$eval('#setupPresent [data-c="enabled"]', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.select('#setupPresent [data-c="source"]', 'http');
  await page.waitForFunction(() => /\/api\/v2\/present\?key=/.test(document.querySelector('#setupPresent [data-helper]').textContent) && /X-LightDeck-Key/.test(document.querySelector('#setupPresent [data-helper]').textContent), { timeout: T(3000) });
  await page.evaluate(() => window.ldc.api.call('function.stopAll')); await sleep(300);
  await setVal('#setupPresent [data-tsong]', 'Testlied Zwei');
  await clickNow('#setupPresent [data-try]');
  await page.waitForFunction((i) => window.ldc.api.call('function.get', { id: i }).then((x) => x.running), { timeout: T(5000), polling: 200 }, scenes[1].id);
  await page.waitForFunction(() => /Testlied Zwei/.test(document.querySelector('#setupPresent [data-state]').textContent), { timeout: T(3000) });
  await page.$eval('#setupPresent [data-c="enabled"]', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.evaluate((i) => Promise.all([window.ldc.api.call('function.stopAll'), window.ldc.api.call('function.delete', { id: i })]), c.id);
  await clickNow('#setupNav button[data-sub="patch"]');
  await page.click('#areas button[data-area="play"]');
});

await step('Planer: gespeicherter Plan als Vorlage, aus „Ablauf“ im Planer öffnen und aktualisieren, frühere Stimmungen, Vorschlag beim Eintippen, als Text', async () => {
  const scenes = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Scene').slice(0, 2)));
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="planner"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#setupPlanner [data-plans] option')].some((o) => /Planer-Test/.test(o.textContent)), { timeout: T(5000) });
  const planId = await page.$$eval('#setupPlanner [data-plans] option', (l) => l.find((o) => /Planer-Test/.test(o.textContent)).value);
  await page.select('#setupPlanner [data-plans]', planId);
  await clickNow('#setupPlanner [data-pcopy]');
  assert.strictEqual(await page.$eval('#setupPlanner [data-list]', (t) => t.value), '1. Testlied Eins\nPredigt\n- Testlied Zwei', 'ursprüngliche Eingabe wieder da');
  const r0 = await page.$$eval('#setupPlanner [data-rows] tr[data-i]', (l) => l.map((tr) => [tr.querySelector('[data-t]').value, tr.querySelector('[data-m]').value]));
  assert.deepStrictEqual(r0, [['Testlied Eins', String(scenes[0].id)], ['Predigt', ''], ['Testlied Zwei', String(scenes[1].id)]]);
  await setVal('#setupPlanner [data-name]', 'Planer-Vorlage');
  await clickNow('#setupPlanner [data-create]');
  await page.waitForFunction(() => !document.querySelector('#areaCue').hidden, { timeout: T(5000) });
  const c = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Planer-Vorlage')));
  // im Ablauf: „Im Planer“ öffnet diesen Plan, Stimmung ändern, aktualisieren (kein zweiter Ablauf)
  await page.waitForFunction((i) => document.querySelector('#cueSel').value === String(i), { timeout: T(5000) }, c.id);
  const opened = () => page.evaluate(() => { window.__po = false; window.addEventListener('ldc:planner-opened', () => { window.__po = true; }, { once: true }); });
  // langsame Rechner: der Knopf reagiert manchmal erst beim zweiten Mal (Ablauf noch nicht fertig geladen)
  for (let k = 0; k < 3; k++) {
    await opened();
    await menuClick('#cuePlan');
    const ok = await page.waitForFunction(() => window.__po && /Geöffnet: „Planer-Vorlage“/.test(document.querySelector('#setupPlanner [data-pstate]').textContent), { timeout: T(5000) }).then(() => true).catch(() => false);
    if (ok) break;
    if (k === 2) assert.fail('„Im Planer“ öffnet den Plan nicht');
    await page.click('#areas button[data-area="cue"]'); await sleep(500);
  }
  await page.select('#setupPlanner [data-rows] tr[data-i="0"] [data-m]', String(scenes[1].id));
  // frühere Stimmung von „Testlied Eins“ (aus dem ersten Plan) wird angeboten
  await page.waitForSelector(`#setupPlanner [data-rows] tr[data-i="0"] [data-hist="${scenes[0].id}"]`, { timeout: T(3000) });
  // neue Zeile: bekannter Titel bekommt seine Stimmung vorgeschlagen
  await clickNow('#setupPlanner [data-add]');
  await page.$eval('#setupPlanner [data-rows] tr[data-i="3"] [data-t]', (e) => { e.value = 'Testlied Zwei'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.strictEqual(await page.$eval('#setupPlanner [data-rows] tr[data-i="3"] [data-m]', (e) => e.value), String(scenes[1].id), 'Vorschlag beim Eintippen');
  assert.ok(await page.$$eval('#plSongs option', (l) => l.some((o) => o.value === 'Testlied Zwei')), 'bekannte Lieder als Vorschlagsliste');
  await clickNow('#setupPlanner [data-create]');
  await page.waitForFunction(() => !document.querySelector('#areaCue').hidden, { timeout: T(5000) });
  const all = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.name === 'Planer-Vorlage')));
  assert.strictEqual(all.length, 1, 'aktualisiert statt neu angelegt');
  const cue = await page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }), c.id);
  assert.deepStrictEqual(cue.steps.map((x) => [x.function, x.note]), [[scenes[1].id, 'Testlied Eins'], [scenes[1].id, 'Testlied Zwei'], [scenes[1].id, 'Testlied Zwei']]);
  // als Text
  await opened();
  await menuClick('#cuePlan');
  await page.waitForFunction(() => window.__po, { timeout: T(5000) });
  await page.waitForFunction(() => document.querySelectorAll('#setupPlanner [data-rows] tr[data-i]').length === 4, { timeout: T(5000) });
  await clickNow('#setupPlanner [data-totext]');
  assert.strictEqual(await page.$eval('#setupPlanner [data-list]', (t) => t.value), 'Testlied Eins\nPredigt\nTestlied Zwei\nTestlied Zwei');
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), c.id);
  await clickNow('#setupNav button[data-sub="patch"]');
  await page.click('#areas button[data-area="play"]');
});

await step('Wartung: Betriebsstunden unter Geräte, Hinweis in der Kopfzeile (kein Ausgang) mit Dialog', async () => {
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="patch"]');
  await page.$eval('#fxHours details', (d) => { d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForFunction(() => document.querySelectorAll('#fxHours [data-rows] tr[data-id]').length >= 10, { timeout: T(5000) });
  assert.match(await page.$eval('#fxHours [data-rows] tr[data-id] td:nth-child(2)', (e) => e.textContent), /\d,\d h/);
  // ohne gewählten Ausgang: ⚠ in der Kopfzeile, Dialog mit Erklärung, ausblenden merkt sich der Browser
  await page.waitForSelector('#tHealth:not([hidden])', { timeout: T(8000) });
  await clickNow('#tHealth');
  await page.waitForSelector('#dlgHealth[open] .healthlist li.nooutput', { timeout: T(3000) });
  const n = await page.$$eval('#dlgHealth .healthlist li.nooutput', (l) => l.length);
  for (let i = 0; i < n; i++) await clickNow('#dlgHealth .healthlist li.nooutput:not(.off) [data-dismiss]');
  await page.waitForFunction(() => document.querySelector('#tHealth').hidden, { timeout: T(3000) });
  await clickNow('#dlgHealth button[value="ok"]');
  await page.evaluate(() => localStorage.removeItem('ldc.health.dismissed'));
  // bleibt in Einrichten › Geräte (die Druckansicht danach startet dort)
});

await step('Druckansicht: Patchliste je Universe, Abläufe mit Notizen (als PDF speicherbar)', async () => {
  await menuClick('#fxPrint');
  // Dialog mit Vorschau, startet mit der Projekt-Übersicht
  await page.waitForFunction(() => document.querySelector('#dlgPrint')?.open && document.querySelector('#dlgPrint [data-what="project"]').classList.contains('on')
    && /Patchliste/.test(document.querySelector('#dlgPrint iframe')?.contentDocument?.body?.textContent || ''), { timeout: T(10000) });
  const popupP = new Promise((r) => page.once('popup', r));
  await page.click('#dlgPrint [data-print]');
  const popup = await popupP;
  await popup.waitForFunction(() => /Patchliste/.test(document.body?.textContent || ''), { timeout: T(10000) });
  const text = await popup.evaluate(() => document.body.textContent);
  assert.match(text, /L1 Ecke hinter dem Altar/);
  assert.match(text, /Abläufe/);
  assert.ok(await popup.$('button[onclick="print()"]'), 'Knopf Drucken');
  await popup.close();
  await page.evaluate(() => { document.querySelector('#dlgPrint').close(); localStorage.removeItem('ldc.print.opts'); });
});

await step('Einrichten › Szenen: neue Szene, Lampe hinzufügen, Regler ändert die Szene in der Engine', async () => {
  await subnav('scenes');
  await page.waitForFunction(() => document.querySelectorAll('#scList button[data-id]').length >= 9, { timeout: T(5000) });
  dialogAnswer = { prompt: 'Testszene' };
  await clickNow('#scNew');
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Testszene', { timeout: T(5000) });
  dialogAnswer = {};
  const fxId = String(await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l[0].id)));
  await addToScene({ fixtures: [fxId] });
  await page.waitForSelector(`.scfx[data-fx="${fxId}"] input[type=range]`, { timeout: T(5000) });
  await page.$eval(`.scfx[data-fx="${fxId}"] input[type=range]`, (r) => { r.value = '200'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(600);
  const sc = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testszene')));
  const vals = (await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sc.id)).values;
  assert.ok(vals.some((v) => v.fixture === Number(fxId) && v.channel === 0 && v.value === 200), JSON.stringify(vals));
  // Farbe wählen: setzt die Farbkanäle der Lampe (Vega Arc: Dimmer, Rot, Grün, Blau, …)
  if (await page.$(`.scfx[data-fx="${fxId}"] .fxcolor`)) {
    await page.$eval(`.scfx[data-fx="${fxId}"] .fxcolor`, (e) => { e.value = '#ff0000'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval(`.scfx[data-fx="${fxId}"] .fxlevel`, (e) => { e.value = '255'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await sleep(700);
    const v2 = (await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sc.id)).values.filter((v) => v.fixture === Number(fxId));
    const ch = (n) => v2.find((v) => v.channel === n)?.value;
    assert.deepStrictEqual([ch(0), ch(1), ch(2), ch(3)], [255, 255, 0, 0], 'Dimmer voll, Rot: ' + JSON.stringify(v2));
  }
  // Blind: Szene läuft, Änderung bleibt vorgemerkt (Szene und Ausgabe unverändert), „Übernehmen“ schickt sie
  const fx = await page.evaluate((i) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === i)), Number(fxId));
  const outCh0 = () => page.evaluate((f) => window.ldc.api.call('universe.values', { universe: f.universe }).then((r) => r.values[f.address - 1]), fx);
  const sceneCh0 = () => page.evaluate((i, f) => window.ldc.api.call('scene.get', { id: i }).then((x) => x.values.find((v) => v.fixture === f && v.channel === 0)?.value), sc.id, Number(fxId));
  await page.evaluate((i) => window.ldc.api.call('function.start', { id: i }), sc.id);
  await page.waitForFunction((f, v) => window.ldc.api.call('universe.values', { universe: f.universe }).then((r) => r.values[f.address - 1] === v), { timeout: T(5000), polling: 200 }, fx, await sceneCh0());
  const before = await sceneCh0();
  await page.$eval('#scBlind', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForSelector(`.scfx[data-fx="${fxId}"] input[type=range][data-ch="0"]`, { timeout: T(3000) });
  await page.$eval(`.scfx[data-fx="${fxId}"] input[type=range][data-ch="0"]`, (r) => { r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForSelector('#scBlindBar:not([hidden]) #scBlindApply', { timeout: T(3000) });
  await sleep(600);
  assert.strictEqual(await sceneCh0(), before, 'Szene unverändert (blind)');
  assert.strictEqual(await outCh0(), before, 'Ausgabe unverändert (blind)');
  assert.ok(await page.$eval(`#scList button[data-id="${sc.id}"]`, (b) => b.classList.contains('draft')), 'Szene in der Liste markiert');
  await clickNow('#scBlindApply');
  // (die Ausgabe selbst kann ein Helligkeits-Fader aus einem früheren Schritt per HTP höher halten)
  await page.waitForFunction((i, f) => window.ldc.api.call('scene.get', { id: i }).then((x) => x.values.find((v) => v.fixture === f && v.channel === 0)?.value === 50),
    { timeout: T(5000), polling: 200 }, sc.id, Number(fxId));
  await page.waitForFunction(() => document.querySelector('#scBlindBar').hidden || !document.querySelector('#scBlindApply'), { timeout: T(3000) });
  await page.$eval('#scBlind', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  // Generator: Farbwechsel aus zwei Lampen → Szenen + wiederholendes Lauflicht
  await clickNow('#scGen');   // Hinweis-Banner nach „Übernehmen“ verschiebt die Seite
  await page.waitForSelector('#dlgGen[open]');
  await page.select('#genKind', 'colors');
  await setVal('#genName', 'Testwechsel');
  const two = await page.$$eval('#genFixtures input', (l) => l.slice(0, 2).map((i) => i.value));
  for (const v of two) await page.click(`#genFixtures input[value="${v}"]`);
  await page.click('#genOk');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name === 'Testwechsel' && f.type === 'Chaser')), { timeout: T(10000), polling: 500 });
  const gen = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testwechsel')));
  const steps = (await page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }), gen.id)).steps;
  assert.deepStrictEqual(steps.map((x) => x.name), ['Testwechsel 1', 'Testwechsel 2', 'Testwechsel 3'], 'drei Farben → drei Szenen');
  // umbenennen und anspielen
  await page.$eval('#scName', (e) => { e.value = 'Testszene 2'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => [...document.querySelectorAll('#scList button')].some((b) => b.textContent.startsWith('Testszene 2')), { timeout: T(5000) });
  const diag0 = await page.evaluate((i) => ({ st: window.ldc.st.running[i], btn: document.querySelector('#scPlay').textContent }), sc.id);
  await page.evaluate(() => { const c = window.ldc.api.call.bind(window.ldc.api); window.__c = []; window.ldc.api.call = (m, p, t) => { if (/^function\.(start|stop)/.test(m)) window.__c.push(m + ' ' + JSON.stringify(p)); return c(m, p, t); }; });
  await page.evaluate(() => document.querySelector('#scPlay').click());   // in einem Schritt (der Editor kann sich nach dem Umbenennen neu zeichnen)
  try { await page.waitForFunction((i) => window.ldc.st.running[i], { timeout: T(5000) }, sc.id); }
  catch (e) {
    const d = await page.evaluate(async (i) => ({ calls: window.__c, st: window.ldc.st.running[i], srv: (await window.ldc.api.call('function.list')).find((f) => f.id === i)?.running, btn: document.querySelector('#scPlay').textContent, cur: document.querySelector('#scName').value }), sc.id);
    throw new Error('DIAG ' + JSON.stringify({ diag0, d, sc: sc.id }));
  }
  await page.click('#scPlay');
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Szenen: Farbfeld je Szene (Hauptfarben, Helligkeit, aus) folgt Änderungen an der Szene', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  const sc = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testszene 2')));
  const fx = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l[0]));
  const sw = `#scList button[data-id="${sc.id}"] .scsw`;
  await page.waitForSelector(sw, { timeout: T(5000) });
  // Farbfelder werden nur für sichtbare Zeilen gerechnet: Zeile in den sichtbaren Bereich holen
  await page.$eval(`#scList button[data-id="${sc.id}"]`, (b) => b.scrollIntoView({ block: 'center' }));
  // gefüllt (nicht mehr „pending“), dekorativ, Text steht im title der Zeile; der Name der Zeile bleibt nur der Szenenname
  await page.waitForFunction((s) => { const e = document.querySelector(s); e?.scrollIntoView({ block: 'nearest' }); return e && !e.classList.contains('pending'); }, { timeout: T(8000) }, sw);
  assert.strictEqual(await page.$eval(sw, (e) => e.getAttribute('aria-hidden')), 'true');
  assert.ok(await page.$$eval('#scList .scsw.k-color, #scList .scsw.k-white', (l) => l.length) >= 3, 'Szenen des Projekts haben Farbfelder');
  const setVals = (v) => page.evaluate((id, f, vals) => window.ldc.api.call('scene.values.set', { id, values: vals.map((value, channel) => ({ fixture: f, channel, value })) }), sc.id, fx.id, v);
  const titleOf = () => page.$eval(`#scList button[data-id="${sc.id}"]`, (b) => b.title);
  // Vega Arc: Dimmer, Rot, Grün, Blau → grün, dann blau, dann Dimmer 0 = „aus“
  await setVals([255, 0, 255, 0]);
  // (beim Warten die Zeile jeweils sichtbar halten – Neuzeichnen von Liste/Editor kann den Bereich verschieben)
  const seen = (id, re) => { const b = document.querySelector(`#scList button[data-id="${id}"]`); b?.scrollIntoView({ block: 'nearest' }); return new RegExp(re).test(b?.title || ''); };
  await page.waitForFunction(seen, { timeout: T(10000), polling: 200 }, sc.id, 'Hauptfarbe: grün')
    .catch(async (e) => { throw new Error(e.message + ' title=' + await titleOf()); });
  assert.match(await page.$eval(sw, (e) => e.getAttribute('style')), /#00ff00/i, 'Farbe im Feld');
  await setVals([128, 0, 0, 255]);
  await page.waitForFunction(seen, { timeout: T(10000), polling: 200 }, sc.id, 'Hauptfarbe: blau · Helligkeit 50 %')
    .catch(async (e) => { throw new Error(e.message + ' title=' + await titleOf()); });
  await setVals([0, 0, 0, 255]);
  await page.waitForFunction((s) => { const e = document.querySelector(s); e?.scrollIntoView({ block: 'nearest' }); return e?.classList.contains('k-off'); }, { timeout: T(10000), polling: 200 }, sw);
  assert.ok(await page.$eval(`#scList button[data-id="${sc.id}"]`, (b) => b.textContent.trim().startsWith('Testszene 2')), 'Name unverändert');
  await page.click('#areas button[data-area="play"]');
});

await step('Zurück-Taste: innerhalb der App zurück (Bereiche, Unterbereiche, Dialog schließen)', async () => {
  /* Einrichten merkt sich den Unterbereich (vorher Szenen): erst einen anderen merken, sonst gibt es den Zwischenschritt nicht */
  await page.click('#areas button[data-area="setup"]');
  await subnav('patch');
  await page.click('#areas button[data-area="play"]');
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  await subnav('matrix');
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('#setupNav button[data-sub="scenes"]').classList.contains('on'), { timeout: T(3000) });
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector('#areaSetup').hidden && !document.querySelector('#setupNav button[data-sub="scenes"]').classList.contains('on'), { timeout: T(3000) });
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector('#areaPlay').hidden, { timeout: T(3000) });
  /* offener Dialog: Zurück schließt ihn, der Bereich bleibt */
  await page.click('#areas button[data-area="live"]');
  await page.click('#tMenu'); await clickNow('#menu button[data-m="connect"]');
  await page.waitForSelector('#dlgConnect[open]', { timeout: T(3000) });
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector('#dlgConnect').open && !document.querySelector('#areaLive').hidden, { timeout: T(3000) });
  await page.click('#areas button[data-area="play"]');
});

await step('Fehlersuche (☰ › Fehlersuche): Signal, verstellte Fader, einzeln zurück, alles zurücksetzen, nur Lampen mit Signal', async () => {
  const sc = await page.evaluate(async () => {
    const f = (await window.ldc.api.call('fixture.list'))[0];
    const s = await window.ldc.api.call('scene.create', { name: 'Fehlersuche-Test', values: [{ fixture: f.id, channel: 0, value: 200 }] });
    await window.ldc.api.call('function.start', { id: s.id });
    await window.ldc.api.call('function.intensity.set', { id: s.id, value: 0.5 });
    await window.ldc.api.call('engine.grandMaster.set', { value: 200 });
    return s;
  });
  await page.click('#tMenu'); await clickNow('#menu button[data-m="trouble"]');
  await page.waitForFunction(() => !document.querySelector('#areaLive').hidden, { timeout: T(3000) });
  await page.waitForFunction(() => /Wiedergabe-Fader „Fehlersuche-Test“ 50 %/.test(document.querySelector('#tsFaders').textContent)
    && /Master 78 %/.test(document.querySelector('#tsFaders').textContent), { timeout: T(5000) });
  assert.match(await page.$eval('#tsSum', (e) => e.textContent), /\d+ von \d+ Lampen leuchten/);
  // nur Lampen mit Signal
  await page.$eval('#lampSignal', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelectorAll('#lampList .lamp').length >= 1 && document.querySelectorAll('#lampList .lamp').length < window.ldc.st.show.fixtures.length, { timeout: T(3000) });
  await page.$eval('#lampSignal', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  // Master einzeln zurück
  await clickNow('#tsFaders button[data-ts="master"]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.grandMaster === 255), { timeout: T(5000), polling: 300 });
  // alles zurücksetzen
  dialogAnswer = { confirm: true };
  await clickNow('#tsReset');
  await page.waitForFunction((i) => window.ldc.api.call('function.get', { id: i }).then((f) => !f.running && f.intensity > 0.99), { timeout: T(5000), polling: 300 }, sc.id);
  dialogAnswer = {};
  await page.waitForFunction(() => / 0 läuft · 0 übersteuert · 0 Fader/.test(document.querySelector('#tsSum').textContent) && document.querySelector('#tsFaders').hidden, { timeout: T(5000) });
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sc.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Listen in Einrichten: Name A–Z mit Zahlenfolge, neueste/älteste zuerst (gemerkt), Suche', async () => {
  const ids = [];
  for (const n of ['Zz Lied 2', 'Zz Lied 10', 'Zz Lied 1']) ids.push((await page.evaluate((x) => window.ldc.api.call('scene.create', { name: x, values: [] }), n)).id);
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  await page.waitForSelector('#setupScenes .listtools [data-lq]', { timeout: T(5000) });
  await page.evaluate(() => localStorage.removeItem('ldc.sort.scenes'));
  await page.select('#setupScenes .listtools [data-ls]', 'name');
  await setVal('#setupScenes .listtools [data-lq]', 'zz lied');
  const names = () => page.$$eval('#scList button[data-id]', (l) => l.map((b) => b.textContent.trim()));
  await page.waitForFunction(() => document.querySelectorAll('#scList button[data-id]').length === 3, { timeout: T(5000) });
  assert.deepStrictEqual(await names(), ['Zz Lied 1', 'Zz Lied 2', 'Zz Lied 10'], 'natürliche Zahlenfolge');
  await page.select('#setupScenes .listtools [data-ls]', 'new');
  await page.waitForFunction(() => [...document.querySelectorAll('#scList button[data-id]')].map((b) => b.textContent.trim()).join() === 'Zz Lied 1,Zz Lied 10,Zz Lied 2', { timeout: T(3000) });
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.sort.scenes')), 'new', 'gemerkt');
  await page.select('#setupScenes .listtools [data-ls]', 'old');
  await page.waitForFunction(() => [...document.querySelectorAll('#scList button[data-id]')].map((b) => b.textContent.trim()).join() === 'Zz Lied 2,Zz Lied 10,Zz Lied 1', { timeout: T(3000) });
  await page.select('#setupScenes .listtools [data-ls]', 'name');
  /* Ordner: „📁 ＋ Ordner“, Szene per Ziehen hineinlegen → QLC+-Ordner (function.path); Auswahlfelder zeigen den Ordner als Überschrift */
  dialogAnswer = { prompt: 'Zz Advent' };
  await clickNow('#scFolder');
  await page.waitForSelector('#scList li.scfolder[data-folder="Zz Advent"]', { timeout: T(3000) });
  dialogAnswer = {};
  const src = await (await page.$(`#scList button[data-id="${ids[0]}"]`)).boundingBox();
  await page.$eval('#scList li.scfolder[data-folder="Zz Advent"]', (e) => e.scrollIntoView({ block: 'center' }));
  const src2 = await (await page.$(`#scList button[data-id="${ids[0]}"]`)).boundingBox();
  const dst = await (await page.$('#scList li.scfolder[data-folder="Zz Advent"]')).boundingBox();
  await page.mouse.move(src2.x + src2.width / 2, src2.y + src2.height / 2); await page.mouse.down();
  await page.mouse.move(dst.x + dst.width / 2, dst.y + dst.height / 2, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.path === 'Zz Advent'), { timeout: T(5000), polling: 300 }, ids[0]);
  await page.waitForFunction((i) => document.querySelector(`#scList li[data-f="Zz Advent"] button[data-id="${i}"]`), { timeout: T(3000) }, ids[0]);
  assert.ok(src.width > 0);
  // Ordner umbenennen
  dialogAnswer = { prompt: 'Zz Advent 2' };
  await clickNow('#scList [data-fren="Zz Advent"]');
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.path === 'Zz Advent 2'), { timeout: T(5000), polling: 300 }, ids[0]);
  dialogAnswer = {};
  // Auswahl der Szene im Schritt eines Ablaufs: Ordner als nicht wählbare Überschrift
  await page.evaluate(() => window.ldc.api.call('function.list').then((l) => { window.ldc.st.fnList = l; }));
  const og = await page.evaluate(async () => {
    const { fnOptions } = await import('/app/js/fnselect.js');
    const html = fnOptions(window.ldc.st.fnList, { types: ['Scene'] });
    const s = document.createElement('select'); s.innerHTML = html; return [...s.querySelectorAll('optgroup')].map((g) => [g.label, g.querySelectorAll('option').length]);
  });
  assert.ok(og.some(([l, n]) => l === 'Szenen › Zz Advent 2' && n === 1), JSON.stringify(og));
  await setVal('#setupScenes .listtools [data-lq]', '');
  await page.evaluate((l) => Promise.all(l.map((id) => window.ldc.api.call('function.delete', { id }))), ids);
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Szenen: ganze Gruppe hinzufügen, Farbe und Helligkeit für die Gruppe', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  dialogAnswer = { prompt: 'Gruppentest' };
  await clickNow('#scNew');
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Gruppentest', { timeout: T(10000) });
  dialogAnswer = {};
  const g = await page.evaluate(() => window.ldc.api.call('group.list').then((l) => l.find((x) => x.name === 'Links')));
  await addToScene({ group: g.id });
  await page.waitForFunction((n) => document.querySelectorAll('.scfx[data-fx]').length === n && document.querySelector('.scgrp'), { timeout: T(5000) }, g.fixtures.length);
  await page.$eval(`.scgrp[data-grp="${g.id}"] .grpcolor`, (e) => { e.value = '#ff0000'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval(`.scgrp[data-grp="${g.id}"] .grplevel`, (e) => { e.value = '255'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  // jede Lampe der Gruppe hat danach Werte > 0 in der Szene
  await page.waitForFunction((ids) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Gruppentest'))
    .then((s) => window.ldc.api.call('scene.get', { id: s.id })).then((sc) => ids.every((id) => sc.values.some((v) => v.fixture === id && v.value > 0))),
  { timeout: T(5000), polling: 300 }, g.fixtures);
  await page.click('#areas button[data-area="play"]');
});

await step('Szenen-Editor: große Gruppe bleibt eine Karte (Untergruppen nicht), Farbverlauf über die Gruppe, große Farbauswahl mit „zuletzt“ und „＋ In die Palette“', async () => {
  // nur Gruppen mit Farb-Lampen (Verlauf und Farbpunkt gibt es nur dort)
  const gl = await page.evaluate(async () => {
    const rgb = new Set(window.ldc.st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue')).map((f) => f.qlcId));
    return (await window.ldc.api.call('group.list')).filter((g) => g.fixtures.length && g.fixtures.every((id) => rgb.has(id)));
  });
  // große Gruppe, die eine kleinere ganz enthält
  const big = gl.filter((g) => gl.some((o) => o !== g && o.fixtures.length < g.fixtures.length && o.fixtures.every((id) => g.fixtures.includes(id)))).sort((a, b) => b.fixtures.length - a.fixtures.length)[0];
  assert.ok(big, 'Gruppe mit Untergruppe');
  const sc = await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Verlauf-Test' }));
  await subnav('scenes');
  await page.waitForFunction((n) => [...document.querySelectorAll('#scList button')].some((b) => b.textContent.startsWith(n)), { timeout: T(8000) }, 'Verlauf-Test');
  await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Verlauf-Test', { timeout: T(5000) });
  await addToScene({ group: big.id });
  await page.waitForSelector(`#scEdit .scgcard[data-grp="${big.id}"]`, { timeout: T(5000) });
  assert.strictEqual(await page.$$eval('#scEdit .scgcard', (l) => l.length), 1, 'nur die große Gruppe als Karte');
  assert.deepStrictEqual((await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sc.id)).groups, [big.id], 'Gruppe in der Szene gemerkt');
  // Auswahl zeigt: selbst gewählt (✓) vs. nur „über …“ enthalten
  const sub = gl.find((o) => o !== big && o.fixtures.length < big.fixtures.length && o.fixtures.every((id) => big.fixtures.includes(id)));
  await clickNow('#scPick');
  await page.waitForSelector('#scPicker', { timeout: T(3000) });
  assert.ok(await page.$eval(`#scPicker [data-pkg="${big.id}"]`, (c) => c.closest('.pkg').classList.contains('own')), 'große Gruppe als selbst gewählt markiert');
  assert.match(await page.$eval(`#scPicker [data-pkg="${sub.id}"]`, (c) => c.closest('.pkg').querySelector('.pkvia')?.textContent || ''), /über/, 'Untergruppe „über …“');
  await clickNow('#pkCancel');
  // Untergruppe in der Karte anders färben → ihre Lampen bekommen die Farbe, danach „eigene Farbe“, ↺ setzt zurück
  await page.$eval(`.scgcard[data-grp="${big.id}"] .scgbody`, (b) => { b.hidden = false; });
  // eine einzelne Lampe (die letzte der Karte) umfärben: „eigene Farbe“ und ↺ sofort, Karte zählt mit; ↺ nimmt beides sofort weg
  const lone = await page.$eval(`.scgcard[data-grp="${big.id}"]`, (c) => { const r = [...c.querySelectorAll('.scgbody > .scfx')].filter((x) => x.querySelector('.fxcolor')); return Number(r[r.length - 1].dataset.fx); });
  assert.ok(!(await page.$(`.scgcard[data-grp="${big.id}"] .ownbadge`)), 'vorher keine eigene Farbe');
  await page.$eval(`.scfx[data-fx="${lone}"] .fxcolor`, (c) => { c.value = '#ff00ff'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction((id, g) => document.querySelector(`.scfx[data-fx="${id}"] .ownbadge`) && document.querySelector(`.scfx[data-fx="${id}"] .likegrp`)
    && /1 mit eigener Farbe/.test(document.querySelector(`.scgcard[data-grp="${g}"] .scgtoggle small`).textContent), { timeout: T(2000) }, lone, big.id);
  assert.strictEqual(await page.$$eval(`.scgcard[data-grp="${big.id}"] .ownbadge`, (l) => l.length), 1, 'nur diese Lampe');
  await clickNow(`.scfx[data-fx="${lone}"] .likegrp`);
  await page.waitForFunction((id, g) => !document.querySelector(`.scfx[data-fx="${id}"] .ownbadge`) && !/eigener Farbe/.test(document.querySelector(`.scgcard[data-grp="${g}"] .scgtoggle small`).textContent), { timeout: T(2000) }, lone, big.id);
  await page.$eval(`.scgcard[data-grp="${big.id}"] .subcolor[data-sub="${sub.id}"]`, (c) => { c.value = '#00ff00'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.ok(await page.evaluate((ids) => ids.every((id) => document.querySelector(`.scfx[data-fx="${id}"] .fxcolor`)?.value === '#00ff00'), sub.fixtures), 'Untergruppe gefärbt');
  await page.waitForFunction((g) => document.querySelector(`.scgcard[data-grp="${g}"] .likegrp`) && /mit eigener Farbe/.test(document.querySelector(`.scgcard[data-grp="${g}"] .scgtoggle small`).textContent),
    { timeout: T(2000) }, big.id);   // „eigene Farbe“ und ↺ sofort, ohne Neuzeichnen
  await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);   // neu zeichnen
  await page.waitForFunction((g) => document.querySelector(`.scgcard[data-grp="${g}"] .likegrp`), { timeout: T(5000) }, big.id);
  await page.$eval(`.scgcard[data-grp="${big.id}"] .scgbody`, (b) => { b.hidden = false; });
  await clickNow(`.scgcard[data-grp="${big.id}"] .likegrp`);
  // Farbverlauf rot → blau
  await page.evaluate((g) => { const c = document.querySelector(`.scgcard[data-grp="${g}"]`); const gs = c.querySelectorAll('[data-gs]'); gs[0].value = '#ff0000'; gs[gs.length - 1].value = '#0000ff'; }, big.id);
  await page.select(`.scgcard[data-grp="${big.id}"] [data-gdir]`, 'dmxup');
  await clickNow(`#scEdit [data-gapply="${big.id}"]`);
  const cols = await page.evaluate((ids) => ids.map((id) => document.querySelector(`.scfx[data-fx="${id}"] .fxcolor`)?.value).filter(Boolean), big.fixtures);
  assert.ok(cols.length >= 2 && cols[0] === '#ff0000' && cols[cols.length - 1] === '#0000ff' && new Set(cols).size >= 2, 'Verlauf: ' + cols.join(' '));
  // DMX absteigend: höchste Adresse bekommt die Startfarbe
  const byAddr = await page.evaluate((ids) => window.ldc.api.call('fixture.list').then((l) => l.filter((f) => ids.includes(f.id)).sort((a, b) => (a.universe - b.universe) || (a.address - b.address)).map((f) => f.id)), big.fixtures);
  const colOf = (id) => page.$eval(`.scfx[data-fx="${id}"] .fxcolor`, (e) => e.value);
  await page.select(`.scgcard[data-grp="${big.id}"] [data-gdir]`, 'dmxdown');
  await clickNow(`#scEdit [data-gapply="${big.id}"]`);
  assert.deepStrictEqual([await colOf(byAddr[byAddr.length - 1]), await colOf(byAddr[0])], ['#ff0000', '#0000ff'], 'DMX absteigend');
  // rechts → links ist genau umgekehrt zu links → rechts
  /* Verlauf anwenden und warten, bis die Liste die neuen Farben zeigt (wird nach dem Anwenden neu gezeichnet – auf CI langsamer) */
  /* das Neuzeichnen nach dem vorigen Anwenden kann Auswahl/Klick verschlucken (CI, gedrosselt) – dann noch einmal anwenden */
  const run = async (dir, prev) => {
    for (let i = 1; i <= 3; i++) {
      await page.waitForSelector(`.scgcard[data-grp="${big.id}"] [data-gdir]`, { timeout: T(5000) });
      await page.select(`.scgcard[data-grp="${big.id}"] [data-gdir]`, dir); await clickNow(`#scEdit [data-gapply="${big.id}"]`);
      if (!prev) break;
      const changed = await page.waitForFunction((ids, c) => ids.some((id, k) => document.querySelector(`.scfx[data-fx="${id}"] .fxcolor`)?.value !== c[k]),
        { timeout: T(4000), polling: 100 }, byAddr, prev).then(() => true, () => false);
      if (changed) { await sleep(T(400)); break; }
    }
    return Promise.all(byAddr.map(colOf));
  };
  const lr = await run('lr'), rl = await run('rl', lr);
  const inv = (c) => c === '#ff0000' ? '#0000ff' : c === '#0000ff' ? '#ff0000' : null;
  assert.ok(lr.some((c, i) => inv(c) && rl[i] === inv(c)), 'links/rechts gespiegelt: ' + lr.join(' ') + ' | ' + rl.join(' '));
  // Vorschau oben: die Gruppe als Matrix in ihrer Anordnung (eine Zelle je Kopf an ihrer Stelle)
  const grid = (big.grid || []).filter((c) => big.fixtures.includes(c[2]));
  if (grid.length) {
    const pv = await page.evaluate(() => { const g = document.querySelector('#scPreview .scpvgrid'); return g && { cells: g.querySelectorAll('i').length, pos: [...g.querySelectorAll('i')].map((i) => [i.style.gridColumnStart, i.style.gridRowStart].join(',')) }; });
    assert.ok(pv, 'Vorschau als Matrix');
    assert.strictEqual(pv.cells, grid.length, 'eine Zelle je Kopf');
    assert.deepStrictEqual(pv.pos.sort(), grid.map((c) => [c[0] + 1, c[1] + 1].join(',')).sort(), 'Zellen an ihrer Stelle im Raster');
  }
  // läuft die Szene, zeigt die Ausgabe nach mehrmaligem Verlauf genau die Szenenwerte (vorher „höchster gewinnt“ → Pink)
  await page.evaluate((i) => window.ldc.api.call('function.start', { id: i }), sc.id);
  for (const dir of ['lr', 'rl', 'dmxup', 'tb']) { await page.select(`.scgcard[data-grp="${big.id}"] [data-gdir]`, dir); await clickNow(`#scEdit [data-gapply="${big.id}"]`); await sleep(350); }
  await page.waitForFunction(async (i, ids) => {
    const [scn, fl] = await Promise.all([window.ldc.api.call('scene.get', { id: i }), window.ldc.api.call('fixture.list')]);
    const uv = new Map();
    for (const f of fl.filter((x) => ids.includes(x.id))) {
      if (!uv.has(f.universe)) uv.set(f.universe, (await window.ldc.api.call('universe.values', { universe: f.universe })).values);
      for (const v of scn.values.filter((x) => x.fixture === f.id)) if (uv.get(f.universe)[f.address - 1 + v.channel] !== v.value) return false;
    }
    return true;
  }, { timeout: T(5000), polling: 400 }, sc.id, big.fixtures);
  await page.evaluate((i) => window.ldc.api.call('function.stop', { id: i }), sc.id);
  // große Farbauswahl: Farbpunkt antippen → Auswahl, Farbe wählen
  await clickNow(`#scEdit .scgcard[data-grp="${big.id}"] .grpcolor`);
  await page.waitForSelector('.colorpop:not([hidden]) .cpgrid.big .cpsw', { timeout: T(3000) });
  assert.ok(await page.$$eval('.colorpop .cpgrid.big .cpsw[data-c]', (l) => l.length) >= 20, 'Bühnenfarben');
  const pick = await page.$eval('.colorpop .cpgrid.big .cpsw:nth-child(5)', (b) => b.dataset.c);
  await clickNow('.colorpop .cpgrid.big .cpsw:nth-child(5)');
  assert.strictEqual(await page.$eval(`.scgcard[data-grp="${big.id}"] .grpcolor`, (e) => e.value), pick);
  assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ldc.recentColors'))[0]), pick, 'zuletzt benutzt');
  // ＋ In die Palette
  await clickNow(`#scEdit .scgcard[data-grp="${big.id}"] .grpcolor`);
  await page.waitForSelector('.colorpop:not([hidden]) [data-save]', { timeout: T(3000) });
  dialogAnswer = { prompt: 'Testfarbe' };
  await clickNow('.colorpop [data-save]');
  await page.waitForFunction(() => window.ldc.api.call('palette.list').then((l) => l.some((p) => p.name === 'Testfarbe')), { timeout: T(5000), polling: 300 });
  dialogAnswer = {};
  await page.waitForFunction((c) => [...document.querySelectorAll('.colorpop .cpsw')].some((b) => b.title === 'Testfarbe' && b.dataset.c === c), { timeout: T(3000) }, pick);
  await page.keyboard.press('Escape');
  // eigene Feinauswahl statt der des Geräts: Regler R/G/B wirken live (vor dem Loslassen) auf die Szene
  const gsel = `#scEdit .scgcard[data-grp="${big.id}"] .grpcolor`;
  await clickNow(gsel);
  await page.waitForSelector('.colorpop:not([hidden]) [data-tab="regler"]', { timeout: T(3000) });
  await clickNow('.colorpop [data-tab="regler"]');
  await page.waitForSelector('.colorpop [data-rgb="0"]', { timeout: T(3000) });
  const before = await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }).then((x) => JSON.stringify(x.values)), sc.id);
  // nur die Regler, die die Lampen der Gruppe haben
  const want = await page.$eval(gsel, (e) => (e.dataset.chans || 'r,g,b').split(',').map((k) => ({ r: '0', g: '1', b: '2' }[k] ?? k)));
  assert.deepStrictEqual(await page.$$eval('.colorpop [data-rgb], .colorpop [data-ext]', (l) => l.map((e) => e.dataset.rgb ?? e.dataset.ext)), want, 'Regler passend zu den Lampen');
  await page.evaluate(() => { for (const [k, v] of [[0, 10], [1, 200], [2, 30]]) { const r = document.querySelector(`.colorpop [data-rgb="${k}"]`); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); } });
  await page.waitForFunction((sel) => document.querySelector(sel).value === '#0ac81e', { timeout: T(3000) }, gsel);
  assert.strictEqual(await page.$eval('.colorpop .cphex', (e) => e.value), '#0ac81e');
  // live: Szene hat die neue Farbe schon (ohne change/Loslassen)
  await page.waitForFunction(async (i, b) => JSON.stringify((await window.ldc.api.call('scene.get', { id: i })).values) !== b, { timeout: T(5000), polling: 300 }, sc.id, before);
  // Farbfeld: von links nach rechts ziehen ändert den Farbton fortlaufend
  await clickNow('.colorpop [data-tab="feld"]');
  const fb = await (await page.waitForSelector('.colorpop [data-field]', { timeout: T(3000) })).boundingBox();
  await page.mouse.move(fb.x + 5, fb.y + 5); await page.mouse.down();
  const c1 = await page.$eval(gsel, (e) => e.value);
  await page.mouse.move(fb.x + fb.width * 0.66, fb.y + 5, { steps: 6 });
  const c2 = await page.$eval(gsel, (e) => e.value);
  await page.mouse.up();
  /* Helligkeit bleibt von der vorigen Farbe erhalten – geprüft wird der Farbton: links Rot, bei 2/3 Blau */
  const dom = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return v.indexOf(Math.max(...v)); };
  assert.ok(dom(c1) === 0 && c2 !== c1 && dom(c2) === 2, `Farbton folgt dem Ziehen: ${c1} → ${c2}`);
  assert.ok(await page.$('.colorpop:not([hidden])'), 'bleibt beim Ziehen offen');
  await clickNow('.colorpop [data-tab="farben"]');
  await page.keyboard.press('Escape');
  const pal = await page.evaluate(() => window.ldc.api.call('palette.list').then((l) => l.find((p) => p.name === 'Testfarbe')));
  await page.evaluate((a, b) => Promise.all([window.ldc.api.call('function.delete', { id: a }), window.ldc.api.call('palette.delete', { id: b })]), sc.id, pal.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Farbe: Weiß und Amber automatisch – Warmweiß auf RGBW-Lampen setzt Weiß, Regler zeigen „automatisch“, Hand-Wert bleibt, Option aus = nur RGB', async () => {
  await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'colorMix', value: null }));
  // Gruppe, deren Lampen alle Rot und Weiß haben (Arc Pro II: Dimmer, RGB, Weiß, Amber, UV)
  const gs = await page.evaluate(async () => {
    const ok = new Set(window.ldc.st.show.fixtures.filter((f) => ['red', 'white'].every((r) => f.channels.some((c) => c.role === r))).map((f) => f.qlcId));
    return (await window.ldc.api.call('group.list')).filter((x) => x.fixtures.length && x.fixtures.every((id) => ok.has(id))).sort((a, b) => a.fixtures.length - b.fixtures.length);
  });
  assert.ok(gs.length, 'Gruppe mit Weiß-Lampen');
  // Szene mit der Gruppe über die API anlegen (alle Kanäle 0, Gruppen-Karte), dann im Editor öffnen
  const g = gs[0];
  const sc = await page.evaluate(async (gr) => {
    const s = await window.ldc.api.call('scene.create', { name: 'WA-Test' });
    const fl = await window.ldc.api.call('fixture.list');
    const values = fl.filter((f) => gr.fixtures.includes(f.id)).flatMap((f) => Array.from({ length: f.channels }, (_, ch) => ({ fixture: f.id, channel: ch, value: 0 })));
    await window.ldc.api.call('scene.values.set', { id: s.id, values, groups: [gr.id] });
    return s;
  }, g);
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  const gsel = `#scEdit .scgcard[data-grp="${g.id}"] .grpcolor`;
  for (let k = 0; ; k++) {   // Editor kann kurz noch eine andere Szene neu zeichnen (vorige Schritte): öffnen, bis WA-Test mit der Gruppe steht
    await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: T(8000) }, sc.id);
    await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
    const ok = await page.waitForFunction((sel) => document.querySelector('#scName')?.value === 'WA-Test' && document.querySelector(sel), { timeout: T(3000) }, gsel).then(() => true, () => false);
    if (ok) { await sleep(T(300)); if (await page.evaluate((sel) => document.querySelector('#scName')?.value === 'WA-Test' && !!document.querySelector(sel), gsel)) break; }
    if (k >= 5) assert.fail('Szene WA-Test mit Gruppe im Editor');
  }
  await page.waitForSelector(gsel, { timeout: T(5000) });
  /** Wert einer Kanalart der ersten Lampe der Gruppe in der Szene (Server) */
  const roleVal = (role) => page.evaluate(async (i, q, r) => {
    const f = window.ldc.st.show.fixtures.find((x) => x.qlcId === q), ch = f.channels.findIndex((c) => c.role === r);
    return (await window.ldc.api.call('scene.get', { id: i })).values.find((v) => v.fixture === q && v.channel === ch)?.value;
  }, sc.id, g.fixtures[0], role);
  const waitRole = async (role, want, msg) => {
    for (let i = 0; i < 40; i++) { const v = await roleVal(role); if (want(v)) return v; await sleep(T(150)); }
    assert.fail(`${msg}: ${role} = ${await roleVal(role)}`);
  };
  const pickWarm = async () => {
    await clickNow(gsel);
    await page.waitForSelector('.colorpop:not([hidden]) [data-tab="farben"]', { timeout: T(3000) });
    await clickNow('.colorpop [data-tab="farben"]');
    await page.waitForSelector('.colorpop .cpsw[data-c="#ffd9a8"]', { timeout: T(3000) });
    await clickNow('.colorpop .cpsw[data-c="#ffd9a8"]');
  };
  await pickWarm();
  await waitRole('white', (v) => v === 255, 'Warmweiß: Weiß voll');
  assert.strictEqual(await roleVal('blue'), 0, 'Warmweiß: kein Blau');
  assert.ok((await roleVal('amber')) > 0, 'Warmweiß: etwas Amber');
  assert.strictEqual(await roleVal('uv'), 0, 'UV nie automatisch');
  // Regler: Weiß/Amber grau „automatisch“ mit den gerechneten Werten
  await clickNow(gsel);
  await page.waitForSelector('.colorpop:not([hidden]) [data-tab="regler"]', { timeout: T(3000) });
  await clickNow('.colorpop [data-tab="regler"]');
  await page.waitForSelector('.colorpop [data-extrow="w"]', { timeout: T(3000) });
  const rows = await page.$$eval('.colorpop [data-extrow]', (l) => Object.fromEntries(l.map((r) => [r.dataset.extrow, { auto: r.classList.contains('auto'), v: Number(r.querySelector('[data-ext]').value) }])));
  assert.deepStrictEqual([rows.w.auto, rows.w.v, rows.a.auto, rows.uv.auto], [true, 255, true, false], JSON.stringify(rows));
  assert.ok(rows.a.v > 0, 'Amber automatisch > 0');
  // von Hand: Weiß 100 → gilt, Amber bleibt automatisch, ↺ erscheint
  await page.$eval('.colorpop [data-ext="w"]', (r) => { r.value = '100'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitRole('white', (v) => v === 100, 'Weiß von Hand');
  assert.ok(await page.$('.colorpop [data-reauto]'), '↺ automatisch');
  assert.ok(await page.$eval('.colorpop [data-extrow="a"]', (r) => r.classList.contains('auto')), 'Amber bleibt automatisch');
  await page.keyboard.press('Escape');
  await clickNow(gsel);   // wieder öffnen: Hand-Wert bleibt
  await page.waitForSelector('.colorpop:not([hidden]) [data-extrow="w"]', { timeout: T(3000) });
  assert.deepStrictEqual(await page.$eval('.colorpop [data-extrow="w"]', (r) => [r.classList.contains('auto'), r.querySelector('[data-ext]').value]), [false, '100'], 'Hand-Wert bleibt');
  await clickNow('.colorpop [data-reauto]');
  await waitRole('white', (v) => v === 255, '↺ automatisch');
  await page.keyboard.press('Escape');
  // Vorlagen mit Zusatz-LEDs: nur, was die Lampen haben (UV nicht bei RGBW), „UV“ setzt den UV-Kanal
  const specialsShown = async () => {
    await clickNow(gsel);
    await page.waitForSelector('.colorpop:not([hidden]) [data-tab="farben"]', { timeout: T(3000) });
    await clickNow('.colorpop [data-tab="farben"]');
    await page.waitForSelector('.colorpop .cpgrid.big .cpsw[data-c]', { timeout: T(3000) });
    return page.$$eval('.colorpop [data-special]', (l) => l.map((b) => b.dataset.special));
  };
  const chOrig = await page.$eval(gsel, (e) => e.dataset.chans);
  await page.$eval(gsel, (e) => { e.dataset.chans = 'r,g,b,w'; });
  assert.deepStrictEqual(await specialsShown(), ['w', 'ww', 'cw'], 'RGBW: Weiß-Vorlagen, kein UV/Amber');
  await page.keyboard.press('Escape');
  await page.$eval(gsel, (e, c) => { e.dataset.chans = c; }, chOrig);
  const sp = await specialsShown();
  assert.ok(sp.includes('uv') && sp.includes('a'), 'RGBWA+UV: ' + sp);
  await clickNow('.colorpop [data-special="uv"]');
  await waitRole('uv', (v) => v === 255, 'Vorlage UV');
  assert.deepStrictEqual([await roleVal('white'), await roleVal('red'), await roleVal('blue')], [0, 32, 64], 'UV: dazu ein dunkles Violett aus RGB');
  await pickWarm();
  await waitRole('uv', (v) => v === 0, 'andere Farbe nimmt UV zurück');
  // Option aus (Einrichten › DMX & Eingänge) → wie früher nur RGB
  await subnav('io');
  await page.waitForFunction(() => { const c = document.querySelector('#colorMixAuto'); return c && c.checked && !c.disabled; }, { timeout: T(5000) });
  await clickNow('#colorMixAuto');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'colorMix' }).then((r) => r.value?.auto === false), { timeout: T(5000), polling: 300 });
  await subnav('scenes');
  await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
  await page.waitForSelector(gsel, { timeout: T(5000) });
  await pickWarm();
  await waitRole('white', (v) => v === 0, 'Option aus: kein Weiß');
  assert.strictEqual(await roleVal('blue'), 168, 'Option aus: Blau wie die Farbe');
  await subnav('io');
  await page.waitForSelector('#colorMixAuto', { timeout: T(3000) });
  await clickNow('#colorMixAuto');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'colorMix' }).then((r) => r.value?.auto === true), { timeout: T(5000), polling: 300 });
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sc.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Farbauswahl › Farbe holen: Bild (Fadenkreuz ziehen, Live-Vorschau auf der Ausgabe, Abbrechen/Übernehmen), Kamera (Ersatz-Stream), Hinweis ohne HTTPS', async () => {
  // Gruppe aus Lampen mit Rot und Blau, Szene mit der Gruppe (alles 0), läuft – so zeigt die Ausgabe (universe.values) die Live-Vorschau
  const g = await page.evaluate(async () => {
    const ok = new Set(window.ldc.st.show.fixtures.filter((f) => ['red', 'blue'].every((r) => f.channels.some((c) => c.role === r))).map((f) => f.qlcId));
    return (await window.ldc.api.call('group.list')).filter((x) => x.fixtures.length && x.fixtures.every((id) => ok.has(id))).sort((a, b) => a.fixtures.length - b.fixtures.length)[0];
  });
  assert.ok(g, 'Gruppe mit Farb-Lampen');
  const sc = await page.evaluate(async (gr) => {
    const s = await window.ldc.api.call('scene.create', { name: 'Farbe-holen-Test' });
    const fl = await window.ldc.api.call('fixture.list');
    const values = fl.filter((f) => gr.fixtures.includes(f.id)).flatMap((f) => Array.from({ length: f.channels }, (_, ch) => ({ fixture: f.id, channel: ch, value: 0 })));
    await window.ldc.api.call('scene.values.set', { id: s.id, values, groups: [gr.id] });
    await window.ldc.api.call('function.start', { id: s.id });
    return s;
  }, g);
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('scenes');
    const gsel = `#scEdit .scgcard[data-grp="${g.id}"] .grpcolor`;
    for (let k = 0; ; k++) {
      await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: T(8000) }, sc.id);
      await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
      const ok = await page.waitForFunction((sel) => document.querySelector('#scName')?.value === 'Farbe-holen-Test' && document.querySelector(sel), { timeout: T(3000) }, gsel).then(() => true, () => false);
      if (ok) { await sleep(T(300)); if (await page.evaluate((sel) => document.querySelector('#scName')?.value === 'Farbe-holen-Test' && !!document.querySelector(sel), gsel)) break; }
      if (k >= 5) assert.fail('Szene Farbe-holen-Test mit Gruppe im Editor');
    }
    const orig = await page.$eval(gsel, (e) => e.value);
    /** Ausgabe (universe.values) der ersten Lampe: Rot und Blau */
    const outRB = () => page.evaluate(async (q) => {
      const f = window.ldc.st.show.fixtures.find((x) => x.qlcId === q), fl = (await window.ldc.api.call('fixture.list')).find((x) => x.id === q);
      const v = (await window.ldc.api.call('universe.values', { universe: fl.universe })).values;
      const at = (r) => v[fl.address - 1 + f.channels.findIndex((c) => c.role === r)];
      return { r: at('red'), b: at('blue') };
    }, g.fixtures[0]);
    const waitOut = async (want, msg) => {
      for (let i = 0; i < 50; i++) { const o = await outRB(); if (want(o)) return o; await sleep(T(150)); }
      assert.fail(`${msg}: ${JSON.stringify(await outRB())}`);
    };
    const sceneRB = () => page.evaluate(async (i, q) => {
      const f = window.ldc.st.show.fixtures.find((x) => x.qlcId === q), vals = (await window.ldc.api.call('scene.get', { id: i })).values;
      const at = (r) => vals.find((v) => v.fixture === q && v.channel === f.channels.findIndex((c) => c.role === r))?.value;
      return { r: at('red'), b: at('blue') };
    }, sc.id, g.fixtures[0]);
    const openPop = async () => {
      await clickNow(gsel);
      await page.waitForSelector('.colorpop:not([hidden]) [data-pick="cam"]', { timeout: T(3000) });
    };
    /** im Browser ein PNG erzeugen (links gedecktes Rot, rechts gedecktes Blau) und in die Dateiwahl der Farbauswahl legen */
    const choosePng = () => page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 400; c.height = 300;
      const x = c.getContext('2d');
      x.fillStyle = 'rgb(150,50,55)'; x.fillRect(0, 0, 200, 300);
      x.fillStyle = 'rgb(70,90,140)'; x.fillRect(200, 0, 200, 300);
      const b = await new Promise((r) => c.toBlob(r, 'image/png'));
      const inp = document.querySelector('.colorpop [data-pickfile]:not([capture])');
      const dt = new DataTransfer(); dt.items.add(new File([b], 'farben.png', { type: 'image/png' }));
      inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const drag = async (fx, fy) => {   // Fadenkreuz von der Mitte an eine Stelle ziehen (Bruchteil der Bühne)
      const st = await (await page.waitForSelector('.cpick:not([hidden]) .cpkstage.img', { timeout: T(3000) })).boundingBox();
      await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2); await page.mouse.down();
      await page.mouse.move(st.x + st.width * fx, st.y + st.height * fy, { steps: 6 }); await page.mouse.up();
    };
    await openPop();
    assert.strictEqual(await page.$$eval('.colorpop [data-pickfile]', (l) => l.map((e) => e.getAttribute('capture')).join('|')), '|environment', 'Bild wählen + Foto aufnehmen');
    assert.ok(await page.$eval('.colorpop [data-pick="cam"]', (b) => !!b.getAttribute('aria-label')), 'Knopf mit Beschriftung');
    // ---- Bild: Fadenkreuz nach links (Rot) → Ausgabe rot, nach rechts (Blau) → Ausgabe blau; Abbrechen stellt alles wieder her
    await choosePng();
    await page.waitForFunction(() => /^#[0-9a-f]{6}$/.test(document.querySelector('.cpick:not([hidden]) .cpkhex')?.textContent || ''), { timeout: T(5000) });
    await drag(0.3, 0.5);
    await page.waitForFunction(() => document.querySelector('.cpick .cpkhex').textContent === '#ff000d', { timeout: T(3000) });
    assert.strictEqual(await page.$eval('.cpick .cpkmeas', (e) => e.textContent), '#963237', 'gemessen: Mittelwert des Bereichs');
    await waitOut((o) => o.r === 255 && o.b < 30, 'Live-Vorschau rot');
    assert.strictEqual(await page.$eval(gsel, (e) => e.value), '#ff000d', 'Farbpunkt zeigt die Vorschau');
    await drag(0.8, 0.4);
    await page.waitForFunction(() => document.querySelector('.cpick .cpkhex').textContent === '#1457ff', { timeout: T(3000) });
    await waitOut((o) => o.b === 255 && o.r < 40, 'Live-Vorschau blau');
    // Originalfarbe: unverändert, wieder aus
    await clickNow('.cpick [data-raw]');
    await page.waitForFunction(() => document.querySelector('.cpick .cpkhex').textContent === '#465a8c', { timeout: T(3000) });
    await clickNow('.cpick [data-raw]');
    await page.waitForFunction(() => document.querySelector('.cpick .cpkhex').textContent === '#1457ff', { timeout: T(3000) });
    // Lupe und Fadenkreuz folgen
    assert.ok(await page.$eval('.cpick .cpkloupe', (l) => l.offsetWidth > 50), 'Lupe sichtbar');
    await clickNow('.cpick .cpkbtns [data-k="cancel"]');
    await page.waitForFunction(() => document.querySelector('.cpick').hidden, { timeout: T(3000) });
    await waitOut((o) => o.r === 0 && o.b === 0, 'Abbrechen: Ausgabe wie vorher');
    assert.strictEqual(await page.$eval(gsel, (e) => e.value), orig, 'Abbrechen: Farbpunkt wie vorher');
    assert.ok(await page.$('.colorpop:not([hidden])'), 'Farbauswahl bleibt offen');
    await sleep(T(500));
    assert.deepStrictEqual(await sceneRB(), { r: 0, b: 0 }, 'Abbrechen: Szene unverändert');
    // ---- Bild: Rot wählen, Übernehmen → Szene hat Rot
    await choosePng();
    await page.waitForFunction(() => /^#/.test(document.querySelector('.cpick:not([hidden]) .cpkhex')?.textContent || ''), { timeout: T(5000) });
    await drag(0.2, 0.7);
    await page.waitForFunction(() => document.querySelector('.cpick .cpkhex').textContent === '#ff000d', { timeout: T(3000) });
    await clickNow('.cpick [data-k="ok"]');
    await page.waitForFunction((sel) => document.querySelector(sel)?.value === '#ff000d', { timeout: T(3000) }, gsel);
    for (let i = 0; i < 40 && (await sceneRB()).r !== 255; i++) await sleep(T(150));
    const sv = await sceneRB();
    assert.ok(sv.r === 255 && sv.b < 30, 'Übernehmen: Szene rot ' + JSON.stringify(sv));
    assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ldc.recentColors'))[0]), '#ff000d', 'zuletzt benutzt');
    // ---- Kamera: Ersatz-Stream (Canvas in gedecktem Blau) statt echter Kamera; Abbrechen stoppt die Kamera und stellt Rot wieder her
    await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 160; c.height = 120;
      const x = c.getContext('2d');
      const paint = () => { x.fillStyle = 'rgb(70,90,140)'; x.fillRect(0, 0, 160, 120); };
      paint(); window.__camPaint = setInterval(paint, 50);
      window.__camOrig = navigator.mediaDevices?.getUserMedia;
      navigator.mediaDevices.getUserMedia = async (o) => { window.__camAsk = o; const s = c.captureStream(20); window.__camTracks = s.getTracks(); return s; };
    });
    await clickNow('.colorpop [data-pick="cam"]');
    await page.waitForFunction(() => document.querySelector('.cpick .cpkhex')?.textContent === '#1457ff', { timeout: T(8000) });
    assert.strictEqual(await page.evaluate(() => window.__camAsk.video.facingMode.ideal), 'environment', 'Rückkamera bevorzugt');
    assert.ok(await page.$('.cpick .cpkstage.cam .cpkcross'), 'Fadenkreuz');
    await waitOut((o) => o.b === 255 && o.r < 40, 'Kamera: Live-Vorschau blau');
    await clickNow('.cpick .cpkbtns [data-k="cancel"]');
    await waitOut((o) => o.r === 255 && o.b < 30, 'Kamera abgebrochen: wieder rot');
    assert.ok(await page.evaluate(() => window.__camTracks.every((tr) => tr.readyState === 'ended')), 'Kamera gestoppt');
    await page.evaluate(() => { clearInterval(window.__camPaint); if (window.__camOrig) navigator.mediaDevices.getUserMedia = window.__camOrig; });
    // ---- ohne HTTPS: Hinweis mit Link zur Anleitung und Bild/Foto statt Kamera
    await page.evaluate(() => { window.__sc = Object.getOwnPropertyDescriptor(window, 'isSecureContext'); Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true }); });
    try {
      await clickNow('.colorpop [data-pick="cam"]');
      await page.waitForSelector('.cpick:not([hidden]) .cpkhint', { timeout: T(3000) });
      assert.match(await page.$eval('.cpick .cpkhint', (e) => e.textContent), /HTTPS/);
      assert.strictEqual(await page.$$eval('.cpick .cpkhint [data-pickfile]', (l) => l.length), 2, 'Bild/Foto angeboten');
      await clickNow('.cpick [data-help="HTTPS.md"]');
      await page.waitForFunction(() => document.querySelector('#dlgHelp')?.open && /Caddy/.test(document.querySelector('#hlBody')?.textContent || ''), { timeout: T(5000) });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#dlgHelp').open, { timeout: T(3000) });
      assert.ok(await page.$('.cpick:not([hidden]) .cpkhint'), 'Hinweis bleibt nach der Hilfe');
      await clickNow('.cpick .cpkhint [data-k="cancel"]');
      await page.waitForFunction(() => document.querySelector('.cpick').hidden, { timeout: T(3000) });
    } finally {
      await page.evaluate(() => { if (window.__sc) Object.defineProperty(window, 'isSecureContext', window.__sc); else delete window.isSecureContext; });
    }
    assert.strictEqual(await page.$eval(gsel, (e) => e.value), '#ff000d', 'Hinweis ändert nichts');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.colorpop').hidden, { timeout: T(3000) });
  } finally {
    await page.evaluate((i) => window.ldc.api.call('function.stop', { id: i }).catch(() => {}).then(() => window.ldc.api.call('function.delete', { id: i })), sc.id).catch(() => {});
  }
  await page.click('#areas button[data-area="play"]');
});

await step('Szenen-Editor: Lampen im Raumbild auswählen (Grundriss antippen, Rahmen), Leiste färbt sie in der Szene, nichts verschoben', async () => {
  await page.click('#areas button[data-area="setup"]');
  const sc = await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Raumwahl-Test' }));
  await subnav('scenes');
  await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: T(8000) }, sc.id);
  await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Raumwahl-Test', { timeout: T(5000) });
  await clickNow('#scRoomPick');
  await page.waitForFunction(() => !document.querySelector('#lsBar').hidden && window.ldc.stage.selectMode && !document.querySelector('#stageBox').hidden, { timeout: T(3000) });
  await clickNow('#lsChips [data-lsview="plan"]');
  await page.waitForFunction(() => window.ldc.stage.mode === 'plan', { timeout: T(2000) });
  await sleep(300);   // neu gezeichnet → Trefferliste des Grundrisses
  // zwei Farb-Lampen, die im Grundriss frei liegen (keine andere Lampe in der Nähe) und nicht unter den Chips
  const findFree = () => page.evaluate(() => {
    const s = window.ldc.stage, cr = s.canvas.getBoundingClientRect();
    const rgb = new Set(window.ldc.st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue')).map((f) => f.id));
    const free = s.hits.filter((h) => rgb.has(h.id) && s.hits.every((o) => o === h || Math.hypot(o.x - h.x, o.y - h.y) > 26))
      .map((h) => ({ id: h.id, qid: window.ldc.st.show.fixtures.find((f) => f.id === h.id).qlcId, ...s.screenOf(h.id) }))
      .filter((p) => p.x > cr.left + 20 && p.x < cr.right - 20 && p.y > cr.top + 20 && p.y < cr.bottom - 50);
    return { free: free.slice(0, 2), cx: cr.left + cr.width / 2, cy: cr.top + cr.height / 2 };
  });
  let { free: pick, cx, cy } = await findFree();
  for (let i = 0; i < 4 && pick.length < 2; i++) {   // zu eng beieinander: wie mit dem Mausrad heranzoomen
    await page.mouse.move(cx, cy); await page.mouse.wheel({ deltaY: -250 }); await sleep(300);
    ({ free: pick } = await findFree());
  }
  assert.strictEqual(pick.length, 2, 'zwei frei liegende Farb-Lampen im Grundriss');
  const before = await page.evaluate(() => JSON.stringify(window.ldc.st.show.fixtures.map((f) => [f.id, f.x, f.y, f.z, f.target || null])));
  // die erste Lampe ist schon in der Szene (Zeile in der Liste), die zweite kommt über die Leiste dazu
  await addToScene({ fixtures: [pick[0].qid] });
  await page.waitForSelector(`#scEdit .scfx[data-fx="${pick[0].qid}"]`, { timeout: T(5000) });
  for (const p of pick) await page.mouse.click(p.x, p.y);
  await page.waitForFunction((a) => a.every((id) => window.ldc.lampSelect.has(id)) && window.ldc.lampSelect.ids.size === 2, { timeout: T(3000) }, pick.map((p) => p.id));
  assert.match(await page.$eval('#lsCount', (e) => e.textContent), /2/, 'Leiste: 2 Lampen');
  assert.ok(await page.$eval(`#scEdit .scfx[data-fx="${pick[0].qid}"]`, (e) => e.classList.contains('sel')), 'Lampe in der Liste markiert');
  // Farbe über die Leiste: beide Lampen grün in der Szene (die zweite neu dazu)
  await setVal('#lsColor', '#00ff00');
  await page.waitForFunction(async (i, ps) => {
    const scn = await window.ldc.api.call('scene.get', { id: i });
    return ps.every((p) => {
      const f = window.ldc.st.show.fixtures.find((x) => x.id === p.id), ch = (role) => f.channels.findIndex((c) => c.role === role);
      const v = (role) => scn.values.find((x) => x.fixture === p.qid && x.channel === ch(role))?.value;
      return v('green') > 0 && !v('red');
    });
  }, { timeout: T(5000), polling: 300 }, sc.id, pick);
  await page.waitForFunction((q) => document.querySelector(`#scEdit .scfx[data-fx="${q}"]`)?.classList.contains('sel'), { timeout: T(5000) }, pick[1].qid);
  // Antippen in der Liste (Name) wählt ab, ✕ hebt alles auf
  await page.$eval(`#scEdit .scfx[data-fx="${pick[1].qid}"] .scname b`, (e) => e.click());
  await page.waitForFunction((id) => !window.ldc.lampSelect.has(id) && window.ldc.lampSelect.ids.size === 1, { timeout: T(2000) }, pick[1].id);
  await clickNow('#lsClear');
  await page.waitForFunction(() => window.ldc.lampSelect.ids.size === 0 && !document.querySelector('#scEdit .scfx.sel'), { timeout: T(2000) });
  // Rahmen ziehen im Grundriss wählt beide (und evtl. Lampen dazwischen)
  const [ax, bx] = [Math.min(pick[0].x, pick[1].x) - 12, Math.max(pick[0].x, pick[1].x) + 12], [ay, by] = [Math.min(pick[0].y, pick[1].y) - 12, Math.max(pick[0].y, pick[1].y) + 12];
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 }); await page.mouse.move(bx, by, { steps: 4 }); await page.mouse.up();
  await page.waitForFunction((a) => a.every((id) => window.ldc.lampSelect.has(id)), { timeout: T(2000) }, pick.map((p) => p.id));
  assert.strictEqual(await page.evaluate(() => JSON.stringify(window.ldc.st.show.fixtures.map((f) => [f.id, f.x, f.y, f.z, f.target || null]))), before, 'keine Lampe verschoben');
  await clickNow('#lsClear');
  // Auswahl aus → Raumbild wieder normal, Ansicht wie vorher
  await clickNow('#scRoomPick');
  await page.waitForFunction(() => document.querySelector('#lsBar').hidden && !window.ldc.stage.selectMode && window.ldc.stage.mode === '3d', { timeout: T(3000) });
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sc.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Tablet quer (1180×820): beim Auswählen im Raumbild wird die Einrichten-Navigation zum Auswahlfeld, der Editor hat Platz', async () => {
  let sc = null;
  try {
    await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 1 });
    await page.click('#areas button[data-area="setup"]');
    sc = (await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Tablet-quer-Test', autoLayouts: false }))).id;
    await subnav('scenes');
    await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: T(8000) }, sc);
    await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc);
    await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Tablet-quer-Test', { timeout: T(5000) });
    const vis = () => page.evaluate(() => ({ nav: getComputedStyle(document.querySelector('#setupNav')).display !== 'none', sel: getComputedStyle(document.querySelector('#setupNavSel').closest('.subnavsel')).display !== 'none',
      ed: Math.round(document.querySelector('#scEdit').getBoundingClientRect().width), over: document.documentElement.scrollWidth - innerWidth }));
    const before = await vis();
    assert.ok(before.nav && !before.sel, 'ohne Auswahl: Navigation als Spalte ' + JSON.stringify(before));
    if (!(await page.$eval('#scRoomPick', (b) => b.classList.contains('on')))) await clickNow('#scRoomPick');
    await page.waitForFunction(() => document.body.classList.contains('lampselecting') && getComputedStyle(document.querySelector('#setupNav')).display === 'none', { timeout: T(3000) });
    const during = await vis();
    console.log('    Editor-Breite ohne/mit Auswahl:', before.ed, during.ed);
    assert.ok(during.sel, 'Auswahlfeld statt Navigation');
    assert.ok(during.ed >= 420, 'Editor breit genug: ' + JSON.stringify(during));
    assert.ok(during.over <= 0, 'kein waagrechtes Scrollen');
    // Auswahlfeld wechselt den Unterbereich (Auswahl endet), danach ist die Navigation wieder da
    await page.select('#setupNavSel', 'groups');
    await page.waitForFunction(() => document.querySelector('#setupNav button[data-sub="groups"]').classList.contains('on') && !document.body.classList.contains('lampselecting')
      && getComputedStyle(document.querySelector('#setupNav')).display !== 'none', { timeout: T(3000) });
  } finally {
    await page.evaluate((i) => { window.ldc.lampSelect.deactivate(); return i !== null && window.ldc.api.call('function.delete', { id: i }); }, sc).catch(() => {});
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Auswahl im Raumbild: „Kanäle …“ in der Szene, „＋ Gruppe“ aus der Auswahl, Sequenz-Schritt und Schnellzugriff (live übersteuern)', async () => {
  const made = { scene: null, seq: null, group: null };
  try {
    await page.click('#areas button[data-area="setup"]');
    const env = await page.evaluate(() => window.ldc.st.show.fixtures.filter((f) => Number.isInteger(f.qlcId) && f.channels.some((c) => c.role === 'blue') && f.channels.some((c) => c.role === 'green')).slice(0, 2)
      .map((f) => ({ id: f.id, q: f.qlcId, blue: f.channels.findIndex((c) => c.role === 'blue'), green: f.channels.findIndex((c) => c.role === 'green') })));
    assert.strictEqual(env.length, 2, 'zwei Farb-Lampen');
    const ids = env.map((e) => e.id);
    // --- Szene: Kanäle … setzt Blau bei beiden gewählten Lampen (die fehlende kommt dazu)
    made.scene = (await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Kanäle-Test' }))).id;
    await subnav('scenes');
    await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: T(8000) }, made.scene);
    await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), made.scene);
    await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Kanäle-Test', { timeout: T(5000) });
    if (!(await page.$eval('#scRoomPick', (b) => b.classList.contains('on')))) await clickNow('#scRoomPick');
    await page.waitForFunction(() => !document.querySelector('#lsBar').hidden && !document.querySelector('#lsChans').hidden, { timeout: T(3000) });
    await page.evaluate((a) => window.ldc.lampSelect.set(a), ids);
    await page.waitForFunction(() => !document.querySelector('#lsChans').disabled, { timeout: T(2000) });
    await clickNow('#lsChans');
    await page.waitForSelector('#lsChanPanel:not([hidden]) [data-lsrole="blue"]', { timeout: T(3000) });
    assert.ok(await page.$('#lsChanPanel [data-lsrole="dimmer"], #lsChanPanel [data-lsrole="red"]'), 'Regler je Kanalart');
    await setVal('#lsChanPanel [data-lsrole="blue"]', '77');
    await page.waitForFunction(async (i, e) => { const s = await window.ldc.api.call('scene.get', { id: i }); return e.every((x) => s.values.find((v) => v.fixture === x.q && v.channel === x.blue)?.value === 77); },
      { timeout: T(6000), polling: 300 }, made.scene, env);
    // --- Gruppe aus der Auswahl (Name per Rückfrage), erscheint als Schnellwahl im Raumbild
    dialogAnswer = { prompt: 'Auswahl-Gruppe Test' };
    await clickNow('#lsGroup');
    await page.waitForFunction(() => [...document.querySelectorAll('#lsChips [data-lsg]')].some((b) => b.textContent === 'Auswahl-Gruppe Test'), { timeout: T(8000), polling: 200 });
    dialogAnswer = {};
    const g = await page.evaluate(() => window.ldc.api.call('group.list').then((l) => l.find((x) => x.name === 'Auswahl-Gruppe Test')));
    made.group = g.id;
    assert.deepStrictEqual([...g.fixtures].sort(), env.map((e) => e.q).sort(), 'Gruppe mit den gewählten Lampen');
    await clickNow('#scRoomPick');
    await page.waitForFunction(() => document.querySelector('#lsBar').hidden && document.querySelector('#lsChanPanel').hidden, { timeout: T(3000) });
    // --- Sequenz-Schritt: im Raumbild wählen ↔ Chips, Leiste färbt im Schritt, Kanäle … setzt Grün
    made.seq = (await page.evaluate((a) => window.ldc.api.call('sequence.create', { name: 'Raum-Seq-Test', fixtures: a }), env.map((e) => e.q))).id;
    await subnav('seq');
    await page.waitForFunction((id) => [...document.querySelectorAll('#setupSeq [data-sel] option')].some((o) => o.value === String(id)), { timeout: T(5000) }, made.seq);
    await page.select('#setupSeq [data-sel]', String(made.seq));
    await page.waitForSelector('#setupSeq [data-seqlight]:not([hidden]) [data-sroom]', { timeout: T(5000) });
    if (!(await page.$eval('#setupSeq [data-sroom]', (b) => b.classList.contains('on')))) await clickNow('#setupSeq [data-sroom]');
    await page.waitForFunction(() => !document.querySelector('#lsBar').hidden && window.ldc.stage.selectMode && !document.querySelector('#stageBox').hidden, { timeout: T(3000) });
    await page.evaluate((a) => window.ldc.lampSelect.set([a]), ids[0]);
    await page.waitForFunction((q) => document.querySelector(`#setupSeq [data-sf="${q}"]`)?.classList.contains('on'), { timeout: T(3000) }, env[0].q);
    /* CI: ein Neuladen der Sequenz (z. B. das verschobene Auffrischen nach dem Anmelden, hier: „Sequenzen“ erneut antippen) war noch unterwegs,
       als die Farbe kam – es überschrieb den Entwurf (Blau weg). Die Farbe kommt hier absichtlich, während das Neuladen läuft. */
    await page.evaluate(() => { document.querySelector('#setupNav button[data-sub="seq"]').click(); const e = document.querySelector('#lsColor'); e.value = '#0000ff'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
    await setVal('#lsColor', '#0000ff');
    await page.waitForFunction((q) => /rgb\(0, ?0, ?255\)/.test(document.querySelector(`#setupSeq [data-sf="${q}"] .sqsw`)?.style.getPropertyValue('--c') || ''), { timeout: T(3000) }, env[0].q);
    // Chip in der Liste antippen → auch im Raumbild gewählt
    await clickNow(`#setupSeq [data-sf="${env[1].q}"]`);
    await page.waitForFunction((id) => window.ldc.lampSelect.has(id) && window.ldc.lampSelect.ids.size === 2, { timeout: T(3000) }, ids[1]);
    await clickNow('#lsChans');
    await page.waitForSelector('#lsChanPanel:not([hidden]) [data-lsrole="green"]', { timeout: T(3000) });
    await setVal('#lsChanPanel [data-lsrole="green"]', '99');
    await clickNow('#setupSeq [data-editor] [data-save]');
    const seqSaved = (ms) => page.waitForFunction((id, e) => window.ldc.api.call('cue.get', { id }).then((c) => e.every((x) => c.steps[0]?.values.some((v) => v[0] === x.q && v[1] === x.green && v[2] === 99))
      && c.steps[0].values.some((v) => v[0] === e[0].q && v[1] === e[0].blue && v[2] === 255)), { timeout: T(ms), polling: 300 }, made.seq, env);
    /* CI (langsam, nach einem Neu-Verbinden): Speichern kam nicht an (z. B. Konflikt „woanders geändert“ – der Entwurf bleibt offen).
       Dann wie ein Nutzer erneut „Speichern“ – und sonst mit Zustand für die Fehlersuche abbrechen */
    await seqSaved(6000).catch(async (err) => {
      const diag = await page.evaluate(async (id, e) => ({ banner: document.querySelector('#banner')?.textContent || '', dirty: !!document.querySelector('#setupSeq [data-editor].dirty, #setupSeq .dirty'),
        step: (await window.ldc.api.call('cue.get', { id })).steps[0]?.values.filter((v) => e.some((x) => x.q === v[0] && (v[1] === x.green || v[1] === x.blue))) }), made.seq, env);
      console.log('    Sequenz-Schritt nach „Speichern“:', JSON.stringify(diag));
      if (!diag.dirty) throw err;
      await clickNow('#setupSeq [data-editor] [data-save]');
      await seqSaved(6000);
    });
    await clickNow('#setupSeq [data-sroom]');
    await page.waitForFunction(() => document.querySelector('#lsBar').hidden, { timeout: T(3000) });
    // --- Schnellzugriff: gewählte Lampen live übersteuern, Freigeben
    await page.click('#areas button[data-area="play"]');
    const quickWasOpen = !(await page.$eval('#quick', (e) => e.hidden));
    if (!quickWasOpen) await page.click('#tQuick');
    await page.waitForSelector('#qPick', { timeout: T(3000) });
    await clickNow('#qPick');
    await page.waitForFunction(() => !document.querySelector('#lsBar').hidden && window.ldc.stage.selectMode && !document.querySelector('#stageBox').hidden, { timeout: T(3000) });
    await page.evaluate((a) => window.ldc.lampSelect.set(a), ids);
    await page.waitForFunction(() => /2/.test(document.querySelector('#qPickInfo').textContent), { timeout: T(2000) });
    await clickNow('#qColors button[data-c="#0040ff"]');
    const addr = await page.evaluate((e) => window.ldc.api.call('fixture.list').then((l) => e.map((x) => { const f = l.find((y) => y.id === x.q); return { u: f.universe, i: f.address - 1 + x.blue }; })), env);
    await page.waitForFunction((a) => Promise.all(a.map((x) => window.ldc.api.call('universe.values', { universe: x.u }).then((r) => r.values[x.i]))).then((v) => v.every((y) => y === 255)), { timeout: T(6000), polling: 300 }, addr);
    assert.ok(await page.evaluate(() => window.ldc.api.call('engine.get').then((e) => JSON.stringify(e).includes('quick-sel'))), 'Übersteuerung „quick-sel“ aktiv');
    await clickNow('#qRelease');
    await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !JSON.stringify(e).includes('quick-sel')), { timeout: T(5000), polling: 300 });
    await clickNow('#qPick');
    await page.waitForFunction(() => document.querySelector('#lsBar').hidden && !window.ldc.stage.selectMode, { timeout: T(3000) });
    if (!quickWasOpen) await page.click('#tQuick');
  } finally {
    dialogAnswer = {};
    await page.evaluate((m) => {
      window.ldc.lampSelect.deactivate(); window.ldc.lampSelect.clear();
      const api = window.ldc.api;
      return Promise.all([m.scene !== null && api.call('function.delete', { id: m.scene }), m.seq !== null && api.call('function.delete', { id: m.seq }),
        m.group !== null && api.call('group.delete', { id: m.group }), api.call('engine.override.clear', { key: 'quick-sel' })].map((p) => Promise.resolve(p).catch(() => {})));
    }, made).catch(() => {});
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('„🎛 Fader“ aus der Auswahl im Raumbild: Dialog fragt Layout und Seite, Fader für genau diese Lampen bzw. neue Gruppe, regelt in der Engine', async () => {
  const made = { scene: null, group: null, key: null };
  try {
    await page.evaluate(async () => {
      const mk = (id, name, pages) => ({ id, name, pages: pages.map(([pid, pn]) => ({ id: pid, name: pn, items: [] })) });
      const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
      await window.ldc.api.call('project.extra.set', { key: 'layouts', value: [...(r.value || []), mk('lySfA', 'SelFader A', [['pA1', 'Eins']]), mk('lySfB', 'SelFader B', [['pB1', 'Eins'], ['pB2', 'Zwei']])] });
    });
    await page.waitForFunction(() => window.ldc.st.layouts.some((l) => l.id === 'lySfB'), { timeout: T(10000) });
    await page.select('#layoutSel', 'lySfB');
    await page.waitForSelector('#pageBar button[data-page="pB2"]', { timeout: T(5000) });
    await clickNow('#pageBar button[data-page="pB2"]');
    await page.waitForFunction(() => window.ldc.st.pageId === 'pB2', { timeout: T(3000) });
    // zwei Lampen, die zusammen keine Gruppe sind
    const env = await page.evaluate(() => {
      const show = window.ldc.st.show, groups = show.groups || [];
      const fx = show.fixtures.filter((f) => Number.isInteger(f.qlcId));
      for (let i = 0; i < fx.length; i++) for (let j = i + 1; j < fx.length; j++) {
        const pair = [fx[i].id, fx[j].id];
        if (!groups.some((g) => g.fixtures.length === 2 && pair.every((id) => g.fixtures.includes(id)))) return { ids: pair, q: [fx[i].qlcId, fx[j].qlcId] };
      }
      return null;
    });
    assert.ok(env, 'zwei Lampen');
    await page.click('#areas button[data-area="setup"]');
    made.scene = (await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Fader-Auswahl-Test', autoLayouts: false }))).id;
    await subnav('scenes');
    await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"]`), { timeout: T(8000) }, made.scene);
    await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), made.scene);
    await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Fader-Auswahl-Test', { timeout: T(5000) });
    if (!(await page.$eval('#scRoomPick', (b) => b.classList.contains('on')))) await clickNow('#scRoomPick');
    await page.waitForFunction(() => !document.querySelector('#lsBar').hidden && !document.querySelector('#lsFader').hidden, { timeout: T(3000) });
    await page.evaluate((a) => window.ldc.lampSelect.set(a), env.ids);
    await page.waitForFunction(() => !document.querySelector('#lsFader').disabled, { timeout: T(2000) });
    // 1. ohne Gruppe: Fader auf die beiden Lampen, im gezeigten Layout auf der gezeigten Seite
    await clickNow('#lsFader');
    await page.waitForSelector('#dlgSelFader[open]', { timeout: T(3000) });
    assert.deepStrictEqual(await page.evaluate(() => { const d = document.querySelector('#dlgSelFader'); return [d.querySelector('[data-fslayout]').value, d.querySelector('[data-fspage]').value, d.querySelector('[data-fslayout]').disabled, d.querySelector('[data-fsgrpwrap]').hidden]; }),
      ['lySfB', 'pB2', false, false], 'Layout/Seite vorgewählt, wählbar, Gruppe anbietbar');
    await setVal('#dlgSelFader [data-fsname]', 'Auswahl-Fader');
    await clickNow('#dlgSelFader [data-fsok]');
    await page.waitForFunction((a) => { const it = window.ldc.st.layouts.find((l) => l.id === 'lySfB')?.pages[1].items.find((x) => x.label === 'Auswahl-Fader');
      return it && it.type === 'fader' && it.kind === 'level' && JSON.stringify([...it.fixtures].sort()) === JSON.stringify([...a].sort()) && !it.groups.length; }, { timeout: T(5000) }, env.ids);
    // 2. mit neuer Gruppe, in Layout A
    await clickNow('#lsFader');
    await page.waitForSelector('#dlgSelFader[open]', { timeout: T(3000) });
    await page.select('#dlgSelFader [data-fslayout]', 'lySfA');
    assert.strictEqual(await page.$eval('#dlgSelFader [data-fspage]', (e) => e.value), 'pA1');
    await setVal('#dlgSelFader [data-fsname]', 'Fader-Gruppe Test');
    await page.$eval('#dlgSelFader [data-fsgrp]', (c) => { c.checked = true; });
    await clickNow('#dlgSelFader [data-fsok]');
    await page.waitForFunction(() => (window.ldc.st.show.groups || []).some((g) => g.name === 'Fader-Gruppe Test')
      && window.ldc.st.layouts.find((l) => l.id === 'lySfA')?.pages[0].items.some((x) => x.label === 'Fader-Gruppe Test' && x.groups.length === 1 && !x.fixtures.length), { timeout: T(8000), polling: 200 });
    made.group = await page.evaluate(() => window.ldc.api.call('group.list').then((l) => l.find((g) => g.name === 'Fader-Gruppe Test')?.id));
    // gespeichert (Server) und im Bedienen-Bereich: Fader regelt die Helligkeit genau dieser Lampen
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lySfB')?.pages[1].items.some((x) => x.label === 'Auswahl-Fader')), { timeout: T(5000), polling: 300 });
    await clickNow('#scRoomPick');
    await page.click('#areas button[data-area="play"]');
    await page.select('#layoutSel', 'lySfB');
    await clickNow('#pageBar button[data-page="pB2"]');
    const id = await page.evaluate(() => window.ldc.st.layouts.find((l) => l.id === 'lySfB').pages[1].items.find((x) => x.label === 'Auswahl-Fader').id);
    await page.waitForSelector(`.pad.lfader[data-item="${id}"]:not(.missing)`, { timeout: T(5000) });
    const box = await (await page.$(`.pad.lfader[data-item="${id}"] .track`)).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.5);
    made.key = 'lv:f.' + [...env.ids].sort().join('.');
    await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => e.levels[k] > 80), { timeout: T(5000), polling: 300 }, made.key)
      .catch(async (e) => { console.log('    levels', JSON.stringify(await page.evaluate(() => window.ldc.api.call('engine.get').then((x) => x.levels)))); throw e; });
  } finally {
    await page.evaluate(async (m) => {
      const api = window.ldc.api;
      window.ldc.lampSelect.deactivate(); window.ldc.lampSelect.clear();
      document.querySelector('#dlgSelFader')?.open && document.querySelector('#dlgSelFader').close();
      const r = await api.call('project.extra.get', { key: 'layouts' });
      await api.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => !['lySfA', 'lySfB'].includes(l.id)) });
      if (m.key) await api.call('engine.level.set', { key: m.key, fixtures: [], value: 0 }).catch(() => {});
      if (m.scene !== null) await api.call('function.delete', { id: m.scene }).catch(() => {});
      if (m.group !== null && m.group !== undefined) await api.call('group.delete', { id: m.group }).catch(() => {});
    }, made).catch(() => {});
    await page.select('#layoutSel', 'auto').catch(() => {});
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Einrichten › Lieder: Lied mit zwei Teilen, Reihenfolge, Teil-Szenen berechnet, Lied-Ablauf; Basis ändern → Teil neu, eigene Änderung bleibt; Planer nimmt das Lied', async () => {
  await page.click('#areas button[data-area="setup"]');
  // Basis: Lampe A (Farbe, nicht in Gruppe G) rot; G = Gruppe mit einer Farb-Lampe B
  const env = await page.evaluate(async () => {
    const api = window.ldc.api, show = window.ldc.st.show;
    const rgb = show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue') && f.channels.some((c) => c.role === 'red'));
    const groups = await api.call('group.list');
    for (const g of groups) {
      const b = rgb.find((f) => g.fixtures.includes(f.qlcId)), a = rgb.find((f) => !g.fixtures.includes(f.qlcId));
      if (a && b) {
        const role = (f, r) => f.channels.findIndex((c) => c.role === r);
        const lvl = (f) => (role(f, 'dimmer') >= 0 ? role(f, 'dimmer') : role(f, 'red'));
        return { g: g.id, a: { q: a.qlcId, n: a.channels.length, lvl: lvl(a), red: role(a, 'red') }, b: { q: b.qlcId, red: role(b, 'red'), blue: role(b, 'blue') } };
      }
    }
    return null;
  });
  assert.ok(env, 'Gruppe und Farb-Lampen für den Test');
  const baseVals = (v) => { const out = []; for (let ch = 0; ch < env.a.n; ch++) out.push({ fixture: env.a.q, channel: ch, value: ch === env.a.lvl || ch === env.a.red ? v : 0 }); return out; };
  const base = await page.evaluate((vals) => window.ldc.api.call('scene.create', { name: 'Lied-Basis-Test', values: vals }), baseVals(200));
  await subnav('songs');
  dialogAnswer = { prompt: 'Testlied A1' };
  await clickNow('#setupSongs [data-new]');
  dialogAnswer = {};
  const song = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).find((s) => s.title === 'Testlied A1')));
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).some((s) => s.title === 'Testlied A1' && s.chaser !== null && s.parts.length === 2)), { timeout: T(8000), polling: 300 });
  await page.waitForSelector('#setupSongs [data-base]', { timeout: T(3000) });
  await page.select('#setupSongs [data-base]', String(base.id));
  // Teil 1 (Strophe): halb so hell
  await page.waitForSelector('#setupSongs .sgtile.on', { timeout: T(3000) });
  for (let i = 0; i < 5; i++) await clickNow('#setupSongs [data-en="-1"]');
  await page.waitForFunction(() => document.querySelector('#setupSongs [data-ev]')?.textContent.includes('50'), { timeout: T(3000) });
  // Teil 2 (Refrain): Gruppe G blau
  await page.evaluate(() => document.querySelectorAll('#setupSongs .sgtile')[1].click());
  await page.waitForFunction(() => document.querySelectorAll('#setupSongs .sgtile')[1].classList.contains('on'), { timeout: T(3000) });
  await selectRetry('#setupSongs [data-cgroup]', String(env.g), () => !!document.querySelector('#setupSongs [data-ccol]'));
  await setVal('#setupSongs [data-ccol]', '#0000ff');
  assert.match(await page.$eval('#setupSongs [data-psum]', (e) => e.textContent), /blau/, 'Zusammenfassung nennt die Farbe');
  // Reihenfolge: Standard Strophe, Refrain, Strophe, Refrain → Refrain anhängen, ersten Schritt nach hinten, letzten entfernen
  await page.waitForSelector('#setupSongs [data-oadd]', { timeout: T(3000) });
  await page.evaluate(() => document.querySelectorAll('#setupSongs [data-oadd]')[1].click());
  await page.waitForFunction(() => document.querySelectorAll('#setupSongs [data-osel]').length === 5, { timeout: T(3000) });
  await clickNow('#setupSongs [data-osel="0"]');
  await clickNow('#setupSongs [data-omv="1"]');
  await clickNow('#setupSongs [data-osel="4"]');
  await clickNow('#setupSongs [data-orm]');
  await page.waitForFunction(() => document.querySelectorAll('#setupSongs [data-osel]').length === 4, { timeout: T(3000) });
  // gespeichert und in QLC+ abgebildet: Teil-Szenen, Lied-Ablauf
  let s = null;
  await page.waitForFunction(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'songs' }); const x = (r.value || []).find((y) => y.title === 'Testlied A1');
    if (!x || x.parts.some((p) => p.scene === null) || x.order.length !== 4) return false;
    const c = await window.ldc.api.call('cue.get', { id: x.chaser });
    return c.steps.length === 4 && c.steps[0].function === x.parts[1].scene;
  }, { timeout: T(10000), polling: 400 });
  s = await song();
  const [verse, chorus] = s.parts;
  assert.deepStrictEqual(s.order, [chorus.id, verse.id, verse.id, chorus.id], 'Reihenfolge');
  const cue = await page.evaluate((id) => window.ldc.api.call('cue.get', { id }), s.chaser);
  assert.deepStrictEqual(cue.steps.map((x) => x.function), [chorus.scene, verse.scene, verse.scene, chorus.scene], 'Schritte = Teil-Szenen');
  assert.strictEqual(cue.name, 'Lied: Testlied A1');
  assert.deepStrictEqual(cue.steps.map((x) => x.note), ['Refrain', 'Strophe', 'Strophe', 'Refrain']);
  const val = (sc, q, ch) => sc.values.find((v) => v.fixture === q && v.channel === ch)?.value;
  const get = (id) => page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), id);
  let vs = await get(verse.scene), cs = await get(chorus.scene);
  assert.strictEqual(vs.name, 'Testlied A1 › Strophe');
  assert.strictEqual(val(vs, env.a.q, env.a.lvl), 100, 'Strophe: halbe Helligkeit');
  assert.strictEqual(val(cs, env.a.q, env.a.lvl), 200, 'Refrain: Lampe A wie Basis');
  assert.ok(val(cs, env.b.q, env.b.blue) > 0 && !val(cs, env.b.q, env.b.red), 'Refrain: Gruppe blau');
  // Basis ändern → Teile ziehen mit, eigene Änderungen bleiben
  await page.evaluate((id, vals) => window.ldc.api.call('scene.values.set', { id, values: vals }), base.id, baseVals(120));
  await page.waitForFunction(async (id, q, ch) => (await window.ldc.api.call('scene.get', { id })).values.find((v) => v.fixture === q && v.channel === ch)?.value === 60,
    { timeout: T(8000), polling: 400 }, verse.scene, env.a.q, env.a.lvl);
  cs = await get(chorus.scene);
  assert.strictEqual(val(cs, env.a.q, env.a.lvl), 120, 'Refrain folgt der Basis');
  assert.ok(val(cs, env.b.q, env.b.blue) > 0 && !val(cs, env.b.q, env.b.red), 'Refrain bleibt blau');
  // Planer: gleicher Titel → Lied-Ablauf; unbekannter Titel → „als Lied anlegen“
  await subnav('planner');
  await page.waitForSelector('#setupPlanner [data-list]', { timeout: T(3000) });
  await setVal('#setupPlanner [data-list]', 'Testlied A1\nGanz neues Lied');
  await page.waitForFunction((c) => { document.querySelector('#setupPlanner [data-fromtext]').click(); return document.querySelector('#setupPlanner tr[data-i="0"] [data-m]')?.value === String(c); }, { timeout: T(5000), polling: 500 }, s.chaser);
  assert.ok(await page.$('#setupPlanner tr[data-i="1"] [data-mksong]'), 'unbekanntes Lied: als Lied anlegen');
  assert.ok(!(await page.$('#setupPlanner tr[data-i="0"] [data-mksong]')), 'bekanntes Lied: kein Anlegen');
  await clickNow('#setupPlanner tr[data-i="1"] [data-mksong]');
  /* legt das Lied an, ohne den Planer zu verlassen; „✎ bearbeiten“ öffnet es in Einrichten › Lieder */
  await page.waitForFunction(() => document.querySelector('#setupPlanner tr[data-i="1"] [data-edsong]') && !document.querySelector('#setupPlanner').hidden, { timeout: T(10000) });
  await clickNow('#setupPlanner tr[data-i="1"] [data-edsong]');
  await page.waitForFunction(() => document.querySelector('#setupSongs [data-title]')?.value === 'Ganz neues Lied' && !document.querySelector('#setupSongs').hidden, { timeout: T(8000) });
  // Löschen: Teil-Szenen und Lied-Ablauf weg, Basis bleibt
  for (const title of ['Ganz neues Lied', 'Testlied A1']) {
    const id = (await page.evaluate((x) => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value.find((y) => y.title === x)?.id), title));
    await page.waitForSelector(`#setupSongs [data-song="${id}"]`, { timeout: T(5000) });
    await clickNow(`#setupSongs [data-song="${id}"]`);
    await page.waitForFunction((x) => document.querySelector('#setupSongs [data-title]')?.value === x, { timeout: T(5000) }, title);
    await clickNow('#setupSongs [data-del]');
    await page.waitForFunction((x) => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => !r.value.some((y) => y.title === x)), { timeout: T(8000), polling: 300 }, title);
  }
  const left = await page.evaluate((ids) => window.ldc.api.call('function.list').then((l) => l.filter((f) => ids.includes(f.id)).map((f) => f.name)), [verse.scene, chorus.scene, s.chaser, base.id]);
  assert.deepStrictEqual(left, ['Lied-Basis-Test'], 'nur die Basis bleibt');
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), base.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Lied-Teil: Energie je Gruppe und für eine Auswahl, Kanäle aus „Kanäle …“ für eine Auswahl – in der Teil-Szene, Zusammenfassung, ↺', async () => {
  const made = { base: null };
  const title = 'Teil-Kanäle-Test';
  try {
    await page.click('#areas button[data-area="setup"]');
    const env = await page.evaluate(async () => {
      const api = window.ldc.api, show = window.ldc.st.show;
      const rgb = show.fixtures.filter((f) => Number.isInteger(f.qlcId) && f.channels.some((c) => c.role === 'blue') && f.channels.some((c) => c.role === 'red'));
      for (const g of await api.call('group.list')) {
        const b = rgb.find((f) => g.fixtures.includes(f.qlcId)), a = rgb.find((f) => !g.fixtures.includes(f.qlcId));
        if (!a || !b) continue;
        const info = (f) => { const r = (x) => f.channels.findIndex((c) => c.role === x); return { id: f.id, q: f.qlcId, lvl: r('dimmer') >= 0 ? r('dimmer') : r('red'), red: r('red'), blue: r('blue') }; };
        return { g: g.id, a: info(a), b: info(b) };
      }
      return null;
    });
    assert.ok(env, 'Gruppe und Farb-Lampen für den Test');
    const vals = [env.a, env.b].flatMap((x) => [...new Set([x.lvl, x.red])].map((ch) => ({ fixture: x.q, channel: ch, value: 200 })));
    made.base = (await page.evaluate((v) => window.ldc.api.call('scene.create', { name: 'Teil-Kanäle-Basis', values: v, autoLayouts: false }), vals)).id;
    await page.evaluate(async (t, base) => {
      const api = window.ldc.api, songs = (await api.call('project.extra.get', { key: 'songs' })).value || [];
      songs.push({ id: 'kX', title: t, folder: '', base, chaser: null, order: ['c'], parts: [{ id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null }] });
      await api.call('project.extra.set', { key: 'songs', value: songs });
    }, title, made.base);
    await subnav('songs');
    await page.waitForSelector('#setupSongs [data-song="kX"]', { timeout: T(5000) });
    await clickNow('#setupSongs [data-song="kX"]');
    await page.waitForSelector('#setupSongs [data-egroup]', { timeout: T(5000) });
    const part = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value.find((x) => x.id === 'kX').parts[0]));
    const sceneVal = (q, ch) => page.evaluate(async (qq, cc) => {
      const p = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value.find((x) => x.id === 'kX').parts[0];
      if (p.scene === null) return null;
      return (await window.ldc.api.call('scene.get', { id: p.scene })).values.find((v) => v.fixture === qq && v.channel === cc)?.value ?? null;
    }, q, ch);
    // Energie für Gruppe G: −30 % nur für Lampe B
    // der Editor kann gerade noch neu gezeichnet werden (Öffnen rechnet das Lied neu) – dann erneut wählen
    await selectRetry('#setupSongs [data-egroup]', String(env.g), () => !!document.querySelector('#setupSongs [data-ei="0"]'));
    await page.waitForFunction(async (q, ch) => {
      const p = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value.find((x) => x.id === 'kX').parts[0];
      return p.scene !== null && (await window.ldc.api.call('scene.get', { id: p.scene })).values.find((v) => v.fixture === q && v.channel === ch)?.value === 140;
    }, { timeout: T(8000), polling: 300 }, env.b.q, env.b.lvl);
    assert.strictEqual(await sceneVal(env.a.q, env.a.lvl), 200, 'Lampe A (nicht in der Gruppe) wie Basis');
    // eine Stufe heller → −20 %
    await clickNow('#setupSongs [data-ei="0"] [data-een="1"]');
    await page.waitForFunction(() => /−20 %/.test(document.querySelector('#setupSongs [data-psum]').textContent), { timeout: T(3000) });
    // Kanäle für eine Auswahl (Lampe A): Blau 50
    await clickNow('#setupSongs [data-pick]');
    await page.waitForFunction(() => !document.querySelector('#lsBar').hidden && !document.querySelector('#lsChans').hidden, { timeout: T(3000) });
    await page.evaluate((id) => window.ldc.lampSelect.set([id]), env.a.id);
    await page.waitForFunction(() => !document.querySelector('#lsChans').disabled, { timeout: T(2000) });
    await clickNow('#lsChans');
    await page.waitForSelector('#lsChanPanel:not([hidden]) [data-lsrole="blue"]', { timeout: T(3000) });
    await setVal('#lsChanPanel [data-lsrole="blue"]', '50');
    await page.waitForFunction(async (q, ch) => {
      const p = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value.find((x) => x.id === 'kX').parts[0];
      return p.scene !== null && (await window.ldc.api.call('scene.get', { id: p.scene })).values.find((v) => v.fixture === q && v.channel === ch)?.value === 50;
    }, { timeout: T(8000), polling: 300 }, env.a.q, env.a.blue);
    let p = await part();
    assert.deepStrictEqual(p.changes.chans, [{ fixtures: [env.a.q], role: 'blue', value: 50 }], 'Kanal je Kanalart gemerkt');
    await page.waitForSelector('#setupSongs [data-hi="0"] [data-hval]', { timeout: T(3000) });
    assert.match(await page.$eval('#setupSongs [data-psum]', (e) => e.textContent), /1 Lampe Blau 50/, 'Zusammenfassung nennt den Kanal');
    // Regler im Feld zeigt den gemerkten Wert (Leiste neu)
    assert.strictEqual(await page.$eval('#lsChanPanel [data-lsrole="blue"]', (e) => e.value), '50');
    // Energie für die Auswahl
    await clickNow('#setupSongs [data-esel]');
    await page.waitForSelector('#setupSongs [data-ei="1"]', { timeout: T(3000) });
    await page.waitForFunction((q) => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => {
      const e = r.value.find((x) => x.id === 'kX').parts[0].changes.energies || [];
      return e.length === 2 && e[1].energy === -3 && e[1].fixtures?.[0] === q;
    }), { timeout: T(5000), polling: 300 }, env.a.q);
    await page.waitForFunction(async (q, ch) => {
      const p = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value.find((x) => x.id === 'kX').parts[0];
      return p.scene !== null && (await window.ldc.api.call('scene.get', { id: p.scene })).values.find((v) => v.fixture === q && v.channel === ch)?.value === 140;
    }, { timeout: T(8000), polling: 300 }, env.a.q, env.a.lvl);
    assert.strictEqual(await sceneVal(env.a.q, env.a.blue), 50, 'Kanal nach der Energie: genau wie eingestellt');
    // Basis ändern → Kanäle und Energie bleiben
    await page.evaluate((id, q, ch) => window.ldc.api.call('scene.values.set', { id, values: [{ fixture: q, channel: ch, value: 100 }] }), made.base, env.b.q, env.b.lvl);
    await page.waitForFunction(async (q, ch) => {
      const p = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value.find((x) => x.id === 'kX').parts[0];
      return (await window.ldc.api.call('scene.get', { id: p.scene })).values.find((v) => v.fixture === q && v.channel === ch)?.value === 80;
    }, { timeout: T(8000), polling: 300 }, env.b.q, env.b.lvl);
    assert.strictEqual(await sceneVal(env.a.q, env.a.blue), 50, 'Kanal bleibt nach Änderung der Basis');
    // ↺ wie Basis: alles weg, Teil benutzt die Basis
    await clickNow('#setupSongs [data-preset]');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const x = r.value.find((y) => y.id === 'kX').parts[0]; return x.scene === null && !x.changes.chans && !x.changes.energies; }), { timeout: T(8000), polling: 300 });
    assert.ok(!(await page.$('#setupSongs [data-hi]')) && !(await page.$('#setupSongs [data-ei]')), 'keine Zeilen mehr');
  } finally {
    await page.evaluate(async (m, t) => {
      window.ldc.lampSelect.deactivate(); window.ldc.lampSelect.clear();
      const api = window.ldc.api, r = await api.call('project.extra.get', { key: 'songs' });
      await api.call('project.extra.set', { key: 'songs', value: (r.value || []).filter((x) => x.id !== 'kX') });
      for (const f of await api.call('function.list')) if (f.name.startsWith(t) || f.name === 'Lied: ' + t || f.id === m.base) await api.call('function.delete', { id: f.id }).catch(() => {});
    }, made, title).catch(() => {});
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Einrichten › Lieder: Lied exportieren (.ldcsong), löschen, wieder importieren – Lampe neu anlegen statt weiterbenutzen, Lied-Ablauf und Teil-Szenen stimmen', async () => {
  const file = `/tmp/ldc-lied-${process.pid}.ldcsong`;
  let fxBefore = null;
  const songsNow = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value || []));
  try {
    await page.click('#areas button[data-area="setup"]');
    fxBefore = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.map((f) => f.id)));
    const env = await page.evaluate(async () => {
      const api = window.ldc.api, show = window.ldc.st.show;
      const rgb = show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue') && f.channels.some((c) => c.role === 'red'));
      for (const g of await api.call('group.list')) {
        const b = rgb.find((f) => g.fixtures.includes(f.qlcId)), a = rgb.find((f) => !g.fixtures.includes(f.qlcId));
        if (!a || !b) continue;
        const red = a.channels.findIndex((c) => c.role === 'red'), blue = b.channels.findIndex((c) => c.role === 'blue');
        const base = await api.call('scene.create', { name: 'Export-Basis', values: [{ fixture: a.qlcId, channel: red, value: 180 }], autoLayouts: false });
        const part = await api.call('scene.create', { name: 'Export-Lied › Refrain', values: [{ fixture: a.qlcId, channel: red, value: 180 }, { fixture: b.qlcId, channel: blue, value: 255 }], autoLayouts: false });
        const ch = await api.call('chaser.create', { name: 'Lied: Export-Lied', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] });
        const songs = (await api.call('project.extra.get', { key: 'songs' })).value || [];
        songs.push({ id: 'eX', title: 'Export-Lied', folder: '', base: base.id, chaser: ch.id, order: ['v', 'c'], parts: [
          { id: 'v', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null },
          { id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: { colors: [{ group: g.id, hex: '#0000ff', level: 255 }],
            energies: [{ group: g.id, energy: 0 }], chans: [{ fixtures: [a.qlcId], role: 'red', value: 180 }] }, fadeMs: 0, effects: [], scene: part.id, coll: null }] });
        await api.call('project.extra.set', { key: 'songs', value: songs });
        return { a: a.qlcId, b: b.qlcId, red, blue, g: g.id, ids: [base.id, part.id, ch.id], fx: (await api.call('fixture.list')).length };
      }
      return null;
    });
    assert.ok(env, 'Gruppe und Farb-Lampen für den Test');
    await subnav('songs');
    await page.waitForSelector('#setupSongs [data-song="eX"]', { timeout: T(5000) });
    // Export aus der Liste („Alle exportieren“ nur mit diesem Lied gefiltert wäre umständlich) – im Editor
    await clickNow('#setupSongs [data-song="eX"]');
    await page.waitForSelector('#setupSongs [data-export]', { timeout: T(5000) });
    const json = await page.evaluate(async () => {
      let blob = null; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { blob = b; return orig.call(URL, b); };
      document.querySelector('#setupSongs [data-export]').click();
      for (let i = 0; i < 80 && !blob; i++) await new Promise((r) => setTimeout(r, 100));
      URL.createObjectURL = orig;
      return blob ? blob.text() : '';
    });
    const data = JSON.parse(json);
    assert.strictEqual(data.format, 'ldcsong');
    assert.deepStrictEqual(data.songs.map((x) => x.title), ['Export-Lied']);
    assert.ok(data.qxw.includes('Lied: Export-Lied') && data.qxw.includes('Export-Basis'), 'Funktionen in der Datei');
    fs.writeFileSync(file, json);
    // Lied mit allen Funktionen löschen
    await clickNow('#setupSongs [data-del]');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => !(r.value || []).some((y) => y.id === 'eX')), { timeout: T(8000), polling: 300 });
    await page.evaluate((id) => window.ldc.api.call('function.delete', { id }), env.ids[0]);
    // importieren: Lampe A neu anlegen, Rest weiterbenutzen
    await clickNow('#setupSongs [data-import]');
    await page.waitForSelector('#dlgSongImport[open]');
    await (await page.$('#sgImpFile')).uploadFile(file);
    await page.waitForSelector(`#dlgSongImport select[data-fx="${env.a}"]`, { timeout: T(8000) });
    assert.strictEqual(await page.$eval(`#dlgSongImport select[data-fx="${env.a}"]`, (e) => e.value), String(env.a), 'Vorschlag: gleiche Lampe weiterbenutzen');
    /* die Vorschau zeichnet nach dem Laden noch einmal neu (vorhandene Funktionen) – page.select auf die alte Auswahl ginge verloren (CI) */
    await selectRetry(`#dlgSongImport select[data-fx="${env.a}"]`, 'new', () => /1 neue Lampe/.test(document.querySelector('#dlgSongImport [data-sum]').textContent) && document.querySelector('#dlgSongImport [data-pv] .warn'));
    await clickNow('#dlgSongImport [data-go]');
    await page.waitForFunction(() => !document.querySelector('#dlgSongImport [data-res]').hidden, { timeout: T(10000) });
    await clickNow('#dlgSongImport [data-close]');
    const s = (await songsNow()).find((x) => x.title === 'Export-Lied');
    assert.ok(s && s.id !== 'eX', 'Lied wieder da (neue ID)');
    const fxl = await page.evaluate(() => window.ldc.api.call('fixture.list'));
    assert.strictEqual(fxl.length, env.fx + 1, 'eine Lampe neu');
    const newA = Math.max(...fxl.map((f) => f.id));
    const cue = await page.evaluate((id) => window.ldc.api.call('cue.get', { id }), s.chaser);
    assert.strictEqual(cue.name, 'Lied: Export-Lied');
    assert.deepStrictEqual(cue.steps.map((x) => x.function), [s.base, s.parts[1].scene], 'Schritte = neue Basis und Teil-Szene');
    const base = await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), s.base);
    assert.deepStrictEqual(base.values.filter((v) => v.value).map((v) => [v.fixture, v.channel, v.value]), [[newA, env.red, 180]], 'Basis zeigt auf die neue Lampe');
    const part = await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), s.parts[1].scene);
    assert.strictEqual(part.values.find((v) => v.fixture === env.b && v.channel === env.blue)?.value, 255, 'Teil-Szene: vorhandene Lampe B blau');
    assert.strictEqual(s.parts[1].changes.colors[0].group, env.g, 'gleiche Gruppe weiterbenutzt');
    assert.deepStrictEqual(s.parts[1].changes.energies, [{ group: env.g, energy: 0 }], 'Energie je Gruppe übernommen');
    assert.deepStrictEqual(s.parts[1].changes.chans, [{ fixtures: [newA], role: 'red', value: 180 }], 'Kanäle zeigen auf die neue Lampe');
  } finally {
    await page.evaluate(() => document.querySelector('#dlgSongImport')?.open && document.querySelector('#dlgSongImport').close()).catch(() => {});
    await page.evaluate(async (keep) => {
      const api = window.ldc.api;
      const r = await api.call('project.extra.get', { key: 'songs' });
      await api.call('project.extra.set', { key: 'songs', value: (r.value || []).filter((x) => x.title !== 'Export-Lied') });
      for (const f of await api.call('function.list')) if (/^(Export-Basis|Export-Lied|Lied: Export-Lied)/.test(f.name)) await api.call('function.delete', { id: f.id }).catch(() => {});
      if (keep) for (const f of await api.call('fixture.list')) if (!keep.includes(f.id)) await api.call('fixture.remove', { id: f.id }).catch(() => {});
    }, fxBefore).catch(() => {});
    if (fs.existsSync(file)) fs.unlinkSync(file);
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Lied erneut ins selbe Projekt importieren: Vorschau „vorhanden – wird benutzt“, ersetzen ohne „ (2)“, als neues Lied nur die Basis weiterbenutzt', async () => {
  const file = `/tmp/ldc-lied-re-${process.pid}.ldcsong`;
  const songsNow = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value || []));
  const fnNames = () => page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.map((f) => f.name).filter((n) => /Re-Lied/.test(n)).sort()));
  try {
    await page.click('#areas button[data-area="setup"]');
    const env = await page.evaluate(async () => {
      const api = window.ldc.api, show = window.ldc.st.show;
      const a = show.fixtures.find((f) => Number.isInteger(f.qlcId) && f.channels.some((c) => c.role === 'red'));
      const red = a.channels.findIndex((c) => c.role === 'red');
      const base = await api.call('scene.create', { name: 'Re-Lied (Basis)', values: [{ fixture: a.qlcId, channel: red, value: 150 }], autoLayouts: false });
      const part = await api.call('scene.create', { name: 'Re-Lied › Refrain', values: [{ fixture: a.qlcId, channel: red, value: 60 }], autoLayouts: false });
      const ch = await api.call('chaser.create', { name: 'Lied: Re-Lied', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] });
      const songs = (await api.call('project.extra.get', { key: 'songs' })).value || [];
      songs.push({ id: 'rX', title: 'Re-Lied', folder: '', base: base.id, chaser: ch.id, order: ['v', 'c'], parts: [
        { id: 'v', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null },
        { id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: { chans: [{ fixtures: [a.qlcId], role: 'red', value: 60 }] }, fadeMs: 0, effects: [], scene: part.id, coll: null }] });
      await api.call('project.extra.set', { key: 'songs', value: songs });
      return { base: base.id, part: part.id, ch: ch.id, nFn: (await api.call('function.list')).length };
    });
    await subnav('songs');
    await page.waitForSelector('#setupSongs [data-song="rX"]', { timeout: T(5000) });
    await clickNow('#setupSongs [data-song="rX"]');
    await page.waitForSelector('#setupSongs [data-export]', { timeout: T(5000) });
    // beim Öffnen rechnet das Lied seine Teil-Szene neu – erst danach exportieren (sonst wäre die Datei älter als das Projekt)
    await page.waitForFunction((id) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.some((v) => v.value === 60)), { timeout: T(5000), polling: 300 }, env.part);
    await sleep(800);
    const json = await page.evaluate(async () => {
      let blob = null; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { blob = b; return orig.call(URL, b); };
      document.querySelector('#setupSongs [data-export]').click();
      for (let i = 0; i < 80 && !blob; i++) await new Promise((r) => setTimeout(r, 100));
      URL.createObjectURL = orig;
      return blob ? blob.text() : '';
    });
    fs.writeFileSync(file, json);
    const namesBefore = await fnNames();
    const openImport = async () => {
      await clickNow('#setupSongs [data-import]');
      await page.waitForSelector('#dlgSongImport[open]');
      await (await page.$('#sgImpFile')).uploadFile(file);
      await page.waitForSelector('#dlgSongImport select[data-song="0"]', { timeout: T(8000) });
    };
    const reusedNames = () => page.$$eval('#dlgSongImport li.sgifn', (l) => l.filter((li) => li.querySelector('[data-reuse]')).map((li) => li.querySelector('span').textContent).sort());
    // 1. „vorhandenes Lied ersetzen“: alles gleich → alles weiterbenutzt, nichts doppelt
    await openImport();
    await page.waitForFunction(() => [...document.querySelectorAll('#dlgSongImport [data-reuse]')].length >= 1, { timeout: T(5000) });
    assert.deepStrictEqual(await reusedNames(), ['Re-Lied (Basis)'], 'als neues Lied: nur die Basis');
    assert.match(await page.$eval('#dlgSongImport [data-reuse]', (e) => e.textContent), /vorhanden – wird benutzt/);
    await page.select('#dlgSongImport select[data-song="0"]', 'replace');
    await page.waitForFunction(() => document.querySelectorAll('#dlgSongImport [data-reuse]').length === 3, { timeout: T(5000) });
    assert.match(await page.$eval('#dlgSongImport [data-sum]', (e) => e.textContent), /3 vorhandene Funktionen benutzt/);
    await clickNow('#dlgSongImport [data-go]');
    await page.waitForFunction(() => !document.querySelector('#dlgSongImport [data-res]').hidden, { timeout: T(10000) });
    await clickNow('#dlgSongImport [data-close]');
    let list = (await songsNow()).filter((x) => x.title.startsWith('Re-Lied'));
    assert.strictEqual(list.length, 1, 'ein Lied');
    assert.deepStrictEqual([list[0].base, list[0].chaser, list[0].parts[1].scene], [env.base, env.ch, env.part], 'dieselben Funktionen');
    assert.deepStrictEqual(await fnNames(), namesBefore, 'keine „ (2)“');
    // 2. als neues Lied dazunehmen: Basis weiterbenutzt, Teil-Szene und Ablauf gehören dem neuen Lied
    await openImport();
    await page.waitForFunction(() => document.querySelectorAll('#dlgSongImport [data-reuse]').length === 1, { timeout: T(5000) });
    await clickNow('#dlgSongImport [data-go]');
    await page.waitForFunction(() => !document.querySelector('#dlgSongImport [data-res]').hidden, { timeout: T(10000) });
    await clickNow('#dlgSongImport [data-close]');
    list = (await songsNow()).filter((x) => x.title.startsWith('Re-Lied'));
    const neu = list.find((x) => x.title === 'Re-Lied (2)');
    assert.ok(neu && neu.base === env.base && neu.chaser !== env.ch && neu.parts[1].scene !== env.part, JSON.stringify(neu));
    assert.ok(!(await fnNames()).includes('Re-Lied (Basis) (2)'), 'Basis nicht doppelt');
  } finally {
    await page.evaluate(() => document.querySelector('#dlgSongImport')?.open && document.querySelector('#dlgSongImport').close()).catch(() => {});
    await page.evaluate(async () => {
      const api = window.ldc.api, r = await api.call('project.extra.get', { key: 'songs' });
      await api.call('project.extra.set', { key: 'songs', value: (r.value || []).filter((x) => !x.title.startsWith('Re-Lied')) });
      for (const f of await api.call('function.list')) if (/Re-Lied/.test(f.name)) await api.call('function.delete', { id: f.id }).catch(() => {});
    }).catch(() => {});
    if (fs.existsSync(file)) fs.unlinkSync(file);
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Neuladen: bleibt auf der zuletzt gewählten Seite (Einrichten › Lieder)', async () => {
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    await page.reload();
    await page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading, { timeout: T(15000) });
    await page.waitForFunction(() => window.ldc.api.role === 'admin' && window.ldc.st.area === 'setup' && !document.querySelector('#setupSongs').hidden
      && document.querySelector('#setupNav button[data-sub="songs"]').classList.contains('on'), { timeout: T(8000) });
  } finally {
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Lied-Ansicht (Ablauf › Lied): Teil antippen, Weiter, am Ende stehen bleiben, Springen, Lied wechseln, Sync per Ereignis; Layout-Element „Lied“', async () => {
  const ids = await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.qlcFid);
    const step = (f) => ({ function: f, hold: null });
    const a = (await api.call('chaser.create', { name: 'Lied: Web-Lied A', steps: [sc[0], sc[1], sc[0], sc[2]].map(step) })).id;
    const b = (await api.call('chaser.create', { name: 'Lied: Web-Lied B', steps: [sc[1], sc[2]].map(step) })).id;
    await api.call('project.extra.set', { key: 'songs', value: [
      { id: 'wA', title: 'Web-Lied A', base: sc[0], chaser: a, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[0] }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: sc[1] }, { id: 'b', kind: 'bridge', name: 'Bridge', scene: sc[2] }], order: ['v', 'c', 'v', 'b'] },
      { id: 'wB', title: 'Web-Lied B', base: sc[1], chaser: b, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[1] }, { id: 'e', kind: 'ending', name: 'Schluss', scene: sc[2] }], order: ['v', 'e'] }] });
    return { a, b };
  });
  try {
  await page.click('#areas button[data-area="cue"]');
  await clickNow('#cueMode button[data-mode="song"]');
  await page.waitForFunction(() => !document.querySelector('#songView').hidden && document.querySelector('#cueList').offsetParent === null, { timeout: T(3000) });
  // noch kein Lied: Liste der Bibliothek, Lied antippen startet es
  await page.waitForSelector('#songView [data-svsong="wA"]', { timeout: T(5000) });
  await clickNow('#songView [data-svsong="wA"]');
  const view = () => page.evaluate(() => ({ title: document.querySelector('#songView .svtitle b')?.textContent, cur: [...document.querySelectorAll('#songView .svtile')].findIndex((x) => x.classList.contains('cur')),
    next: document.querySelector('#songView .svnext')?.textContent, go: document.querySelector('#songView [data-sv="next"]')?.disabled }));
  await page.waitForFunction(() => document.querySelector('#songView .svtile.cur')?.dataset.svgo === '0', { timeout: T(5000) });
  assert.strictEqual((await view()).title, 'Web-Lied A');
  assert.match((await view()).next, /Refrain/, 'als Nächstes: Refrain');
  assert.strictEqual(await page.$$eval('#songView .svjump button', (b) => b.length), 3, 'Springen: Strophe, Refrain, Bridge');
  const cueStep = (id) => page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running ? c.step : -1), id);
  // Weiter → Teil 2 (in QLC+)
  await clickNow('#songView [data-sv="next"]');
  await page.waitForFunction(() => document.querySelector('#songView .svtile.cur')?.dataset.svgo === '1', { timeout: T(5000) });
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.step === 1), { timeout: T(3000), polling: 200 }, ids.a);
  // Teil antippen, dann Springen „Bridge“ → letzter Teil, Weiter gesperrt, am Ende bleibt es stehen
  await clickNow('#songView [data-svgo="2"]');
  await page.waitForFunction(() => document.querySelector('#songView .svtile.cur')?.dataset.svgo === '2', { timeout: T(5000) });
  await clickNow('#songView [data-svkind="bridge"]');
  await page.waitForFunction(() => document.querySelector('#songView .svtile.cur')?.dataset.svgo === '3', { timeout: T(5000) });
  assert.strictEqual((await view()).go, true, 'Weiter am Liedende gesperrt');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step === 3), { timeout: T(3000), polling: 200 }, ids.a);
  await page.evaluate(() => window.ldc.api.call('song.next'));
  await sleep(T(400));
  assert.strictEqual(await cueStep(ids.a), 3, 'Weiter am Ende: bleibt auf dem letzten Teil');
  // anderes Gerät (hier: direkt über die API) wechselt das Lied → Ansicht folgt über song.state
  await page.evaluate(() => window.ldc.api.call('song.nextSong'));
  await page.waitForFunction(() => document.querySelector('#songView .svtitle b')?.textContent === 'Web-Lied B' && document.querySelector('#songView .svtile.cur')?.dataset.svgo === '0', { timeout: T(5000) });
  assert.ok(await page.$eval('#songView .svsongs [data-svsong="wB"]', (e) => e.classList.contains('cur')), 'Lied-Liste markiert das aktuelle Lied');
  // Tastatur im Bereich: Enter = Weiter
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#songView .svtile.cur')?.dataset.svgo === '1', { timeout: T(5000) });
  // Layout-Element „Lied“: gleiche Anzeige, Weiter und Teil antippen wirken
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lySong');
    layouts.push({ id: 'lySong', name: 'Lied', pages: [{ id: 'pgSong', name: 'Lied', items: [{ id: 'wSong', type: 'song', size: 'b' }] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lySong'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lySong');
  await page.waitForFunction(() => document.querySelector('.widget[data-item="wSong"] .svtitle b')?.textContent === 'Web-Lied B', { timeout: T(5000) });
  assert.strictEqual(await page.$eval('.widget[data-item="wSong"] .svtile.cur', (e) => e.dataset.svgo), '1');
  await clickRetry('.widget[data-item="wSong"] [data-svgo="0"]');
  await page.waitForFunction(() => document.querySelector('.widget[data-item="wSong"] .svtile.cur')?.dataset.svgo === '0', { timeout: T(5000) });
  await clickRetry('.widget[data-item="wSong"] [data-sv="next"]');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step === 1), { timeout: T(5000), polling: 200 }, ids.b);
  } finally {
  /* aufräumen – auch wenn ein Schritt fehlschlägt, damit die folgenden Tests die Liste sehen */
  await page.evaluate(async (ids) => {
    const api = window.ldc.api;
    await api.call('song.stop');
    const r = await api.call('project.extra.get', { key: 'layouts' });
    await api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((l) => l.id !== 'lySong') });
    await api.call('project.extra.set', { key: 'songs', value: null });
    for (const id of [ids.a, ids.b]) await api.call('function.delete', { id });
    localStorage.removeItem('ldc.cue.mode');
  }, ids);
  await page.click('#areas button[data-area="cue"]').catch(() => {});
  await clickNow('#cueMode button[data-mode="list"]').catch(() => {});
  await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Präsentation folgen (Paket 5): Einstellungen je Programm (Port, Test, Helfer mit Prüfsumme, Hand/Nicht-Lied), Folgen-Leiste in Ablauf (Teil, Folgen aus/an, unbekanntes Lied zuordnen), Zuordnungs-Tabelle', async () => {
  const ids = await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.qlcFid);
    const step = (f) => ({ function: f, hold: null });
    const a = (await api.call('chaser.create', { name: 'Lied: P5 Web A', steps: [sc[0], sc[1], sc[0], sc[2]].map(step) })).id;
    const b = (await api.call('chaser.create', { name: 'Lied: P5 Web B', steps: [sc[1], sc[2]].map(step) })).id;
    await api.call('project.extra.set', { key: 'songs', value: [
      { id: 'pA', title: 'Großer Gott, wir loben dich', base: sc[0], chaser: a, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[0] }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: sc[1] }, { id: 'b', kind: 'bridge', name: 'Bridge', scene: sc[2] }], order: ['v', 'c', 'v', 'b'] },
      { id: 'pB', title: 'Laudato si', base: sc[1], chaser: b, parts: [{ id: 'c', kind: 'chorus', name: 'Refrain', scene: sc[1] }, { id: 'v', kind: 'verse', name: 'Strophe', scene: sc[2] }], order: ['c', 'v'] }] });
    await api.call('project.extra.set', { key: 'presentMap', value: null });
    return { a, b, sc };
  });
  try {
    // Einrichten › Gottesdienst › Präsentation
    await page.click('#areas button[data-area="setup"]');
    await clickNow('#setupNav button[data-sub="present"]');
    await page.waitForSelector('#setupPresent [data-c="manual"]', { timeout: T(5000) });
    await page.$eval('#setupPresent [data-c="enabled"]', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
    const vis = (sel) => page.$eval(sel, (e) => !!(e.offsetWidth || e.offsetHeight));
    await page.select('#setupPresent [data-c="source"]', 'openlp');
    assert.strictEqual(await page.$eval('#setupPresent [data-c="port"]', (e) => e.value), '4316');
    assert.ok(await vis('#setupPresent [data-c="wsPort"]'), 'OpenLP: WebSocket-Port sichtbar');
    await page.select('#setupPresent [data-c="source"]', 'propresenter');
    assert.strictEqual(await page.$eval('#setupPresent [data-c="port"]', (e) => e.value), '', 'ProPresenter: kein Standard-Port');
    assert.ok(!(await vis('#setupPresent [data-c="wsPort"]')));
    await setVal('#setupPresent [data-c="host"]', '8.8.8.8'); await setVal('#setupPresent [data-c="port"]', '50001');
    await clickNow('#setupPresent [data-test]');
    await page.waitForFunction(() => /✕/.test(document.querySelector('#setupPresent [data-testres]').textContent), { timeout: T(6000) });
    await page.select('#setupPresent [data-c="source"]', 'songbeamer');
    assert.strictEqual(await page.$eval('#setupPresent [data-c="port"]', (e) => e.value), '10023');
    await page.select('#setupPresent [data-c="source"]', 'powerpoint');
    await page.waitForFunction(() => /[0-9a-f]{64}/.test(document.querySelector('#setupPresent [data-helper]').textContent), { timeout: T(5000) });
    const dl = await page.$eval('#setupPresent [data-helper] a[download]', (e) => e.getAttribute('href'));
    assert.strictEqual(dl, '/app/tools/lightdeck-powerpoint.ps1');
    assert.match(await page.$eval('#setupPresent [data-helper]', (e) => e.textContent), /X-LightDeck-Key/);
    assert.ok(!(await vis('#setupPresent [data-c="host"]')), 'PowerPoint: keine Adresse nötig');
    assert.deepStrictEqual(await page.$eval('#setupPresent [data-c="manual"]', (e) => [e.value, e.options.length]), ['pause', 2], 'Vorgabe: pausieren');
    await page.select('#setupPresent [data-c="otherMood"]', String(ids.sc[2]));
    await page.waitForFunction((m) => window.ldc.api.call('project.extra.get', { key: 'presentation' }).then((r) => r.value?.otherMood === m && r.value?.source === 'powerpoint'), { timeout: T(4000), polling: 200 }, ids.sc[2]);
    // unbekanntes Lied → Hinweis mit „Zuordnen“ in Einrichten
    await page.evaluate(() => window.ldc.api.call('presentation.event', { song: 'Holy, holy, holy', part: 'Verse 1', source: 'powerpoint' }));
    await page.waitForFunction(() => !document.querySelector('#setupPresent [data-unknown]').hidden, { timeout: T(4000) });
    await page.select('#setupPresent [data-assignsel]', 'pB');
    await clickNow('#setupPresent [data-assign]');
    await page.waitForFunction(() => [...document.querySelectorAll('#setupPresent [data-mapsongs] tr[data-ms]')].some((tr) => /Holy, holy, holy/.test(tr.textContent)), { timeout: T(4000) });
    await page.waitForFunction(() => window.ldc.api.call('song.state').then((s) => s.song === 'pB' && s.running && s.index === 1), { timeout: T(5000), polling: 200 });
    // eigene Teil-Marke
    await setVal('#setupPresent [data-newlabel]', 'Tag');
    await page.select('#setupPresent [data-newkind]', 'ending');
    await clickNow('#setupPresent [data-addpart]');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'presentMap' }).then((r) => r.value?.parts?.some((p) => p.label === 'Tag' && p.kind === 'ending')), { timeout: T(4000), polling: 200 });

    // Bedienen › Ablauf: Folgen-Leiste
    await page.click('#areas button[data-area="cue"]');
    await page.evaluate(() => window.ldc.api.call('presentation.event', { song: 'GROSSER GOTT wir loben Dich', part: 'Refrain', source: 'powerpoint' }));
    await page.waitForFunction(() => { const b = document.querySelector('#presentChip'); return b && !b.hidden && b.classList.contains('ok') && /Refrain/.test(b.textContent) && /Großer Gott/.test(b.textContent); }, { timeout: T(5000) });
    await page.waitForFunction(() => window.ldc.api.call('song.state').then((s) => s.song === 'pA' && s.index === 1), { timeout: T(5000), polling: 200 });
    await clickNow('#presentChip [data-pf="off"]');
    await page.waitForFunction(() => document.querySelector('#presentChip').classList.contains('off') && !!document.querySelector('#presentChip [data-pf="on"]'), { timeout: T(4000) });
    await page.evaluate(() => window.ldc.api.call('presentation.event', { song: 'Großer Gott, wir loben dich', part: 'Bridge', source: 'powerpoint' }));
    await sleep(500);
    assert.strictEqual(await page.evaluate(() => window.ldc.api.call('song.state').then((s) => s.index)), 1, 'Folgen aus: nichts geschaltet');
    await clickNow('#presentChip [data-pf="on"]');
    await page.waitForFunction(() => window.ldc.api.call('song.state').then((s) => s.song === 'pA' && s.index === 3), { timeout: T(5000), polling: 200 });
    // Hand: pausiert, Leiste zeigt „weiter folgen“
    await page.evaluate(() => window.ldc.api.call('song.go', { song: 'pA', index: 0 }));
    await page.waitForFunction(() => document.querySelector('#presentChip').classList.contains('paused') && !!document.querySelector('#presentChip [data-pf="on"]'), { timeout: T(4000) });
    await clickNow('#presentChip [data-pf="on"]');
    await page.waitForFunction(() => document.querySelector('#presentChip').classList.contains('ok'), { timeout: T(4000) });
    // unbekanntes Lied: Licht bleibt, Zuordnen direkt in der Leiste
    await page.evaluate(() => window.ldc.api.call('presentation.event', { song: 'Ganz neues Lied', part: 'Strophe', source: 'powerpoint' }));
    await page.waitForSelector('#presentChip [data-pfsel]', { timeout: T(4000) });
    await page.select('#presentChip [data-pfsel]', 'pB');
    await clickNow('#presentChip [data-pf="map"]');
    await page.waitForFunction(() => window.ldc.api.call('song.state').then((s) => s.song === 'pB' && s.index === 1), { timeout: T(5000), polling: 200 });
    await page.waitForFunction(() => !document.querySelector('#presentChip [data-pfsel]'), { timeout: T(4000) });
    // Text der Präsentation nur als Text (kein HTML)
    await page.evaluate(() => window.ldc.api.call('presentation.event', { song: '<img src=x onerror=window.__p5xss=1>', source: 'powerpoint' }));
    await page.waitForFunction(() => /<img/.test(document.querySelector('#presentChip').textContent), { timeout: T(4000) });
    assert.strictEqual(await page.evaluate(() => window.__p5xss || 0), 0);
    assert.strictEqual(await page.$('#presentChip img'), null);
  } finally {
    await page.evaluate(async (ids) => {
      const api = window.ldc.api;
      await api.call('project.extra.set', { key: 'presentation', value: { enabled: false } });
      await api.call('presentation.follow', { on: true });
      await api.call('song.stop');
      await api.call('project.extra.set', { key: 'songs', value: null });
      await api.call('project.extra.set', { key: 'presentMap', value: null });
      for (const id of [ids.a, ids.b]) await api.call('function.delete', { id });
    }, ids);
    await page.waitForFunction(() => document.querySelector('#presentChip').hidden, { timeout: T(4000) }).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Folien zuordnen (eine PowerPoint-Datei mit allen Liedern): Vorschlag aus dem Ablauf, Grenze verschieben (▲ und Ziehen), Teil ändern, gespeichert; dieselbe Datei nutzt die Zuordnung', async () => {
  const ids = await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.qlcFid);
    const step = (f) => ({ function: f, hold: null });
    const a = (await api.call('chaser.create', { name: 'Lied: SM Web A', steps: [sc[0], sc[1], sc[0], sc[1]].map(step) })).id;
    const b = (await api.call('chaser.create', { name: 'Lied: SM Web B', steps: [sc[2], sc[1], sc[2], sc[0]].map(step) })).id;
    await api.call('project.extra.set', { key: 'songs', value: [
      { id: 'smA', title: 'Licht der Welt', base: sc[0], chaser: a, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[0] }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: sc[1] }], order: ['v', 'c', 'v', 'c'] },
      { id: 'smB', title: 'Meer der Gnade', base: sc[2], chaser: b, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[2] }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: sc[1] }, { id: 'b', kind: 'bridge', name: 'Bridge', scene: sc[0] }], order: ['v', 'c', 'v', 'b'] }] });
    const plan = (await api.call('chaser.create', { name: 'SM Gottesdienst', steps: [a, b].map(step) })).id;
    await api.call('project.extra.set', { key: 'presentation', value: { enabled: true, source: 'powerpoint', follow: 'parts', manual: 'follow', fade: 0 } });
    await api.call('project.extra.set', { key: 'presentSlides', value: null });
    return { a, b, plan, sc };
  });
  const fp = '0badc0de0badc0de';
  const helper = (slide, withSlides) => page.evaluate(async (slide, withSlides, fp) => {
    const k = await window.ldc.api.call('presentation.key.get');
    const T = ['Am Morgen bricht der Tag heran\nDie Dunkelheit muss weichen\nDein Strahl erhellt den Lebensplan\nwir sehen deine Zeichen',
      'Du bist das Licht der Welt\ndas Licht, das niemals fällt\nDu leuchtest hell in uns hinein\nDu wirst mein Leuchten sein',
      'Wenn Schatten auf die Seele fällt\nund Nacht das Herz umgibt\ndann strahlt dein Glanz durch diese Welt\nweil uns dein Leuchten liebt',
      'Ich stand am Ufer, still und leer\nund sah die Wellen kommen\nDie Brandung rief mich übers Meer\nich hab sie angenommen',
      'Gnade wie ein weites Meer\nWellen tragen mich zu dir\nTiefe Gnade, Gnade so schwer\nflutet über mir',
      'Die Stürme toben um das Boot\ndie Gischt will mich verschlingen\ndoch du bist Anker in der Not\nich will von Rettung singen'];
    const slides = [T[0], T[1], T[2], T[1], T[3], T[4], T[5], T[4]].map((t) => ({ t, b: false }));
    const body = { source: 'powerpoint', song: 'Gottesdienst', slide, index: slide, file: { name: 'Gottesdienst.pptx', fp, count: 8 } };
    if (withSlides) body.slides = slides;
    const r = await fetch('/api/v2/present', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LightDeck-Key': k.key }, body: JSON.stringify(body) });
    return r.json();
  }, slide, withSlides, fp);
  const saved = () => page.evaluate((fp) => window.ldc.api.call('presentation.slides.get', { fp }).then((r) => r.file), fp);
  try {
    assert.deepStrictEqual(await helper(1, true), { ok: true, slides: 'new' });
    await page.click('#areas button[data-area="setup"]');
    await clickNow('#setupNav button[data-sub="present"]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPresent [data-slmap] .slrow').length === 8, { timeout: T(6000) });
    // Vorschlag: zwei Lieder in der Reihenfolge des Ablaufs, farbig, mit Teilen
    const heads = await page.$$eval('#setupPresent .slsong', (els) => els.map((e) => [e.dataset.head, e.querySelector('b').textContent]));
    assert.deepStrictEqual(heads, [['0', 'Licht der Welt'], ['4', 'Meer der Gnade']]);
    assert.match(await page.$eval('#setupPresent [data-slstate]', (e) => e.textContent), /8/);
    assert.ok(await page.$eval('#setupPresent [data-sltake]', (e) => !e.hidden), 'automatischer Vorschlag: „Vorschlag übernehmen“ sichtbar');
    // ▲ am zweiten Lied: Grenze eine Folie nach oben → gespeichert
    await clickNow('#setupPresent .slsong[data-head="4"] [data-mv="-1"]');
    await page.waitForFunction((fp) => window.ldc.api.call('presentation.slides.get', { fp }).then((r) => !r.file.auto && r.file.slides[3].n === 1 && r.file.slides[3].song === 'smB'), { timeout: T(5000), polling: 200 }, fp);
    await page.waitForFunction(() => /✓/.test(document.querySelector('#setupPresent [data-slstate]').textContent), { timeout: T(4000) });
    // Ziehen (⇕) wieder eine Folie nach unten: Grenze zurück auf Folie 5
    const grip = await page.$('#setupPresent .slsong[data-head="3"] .slgrip');
    await grip.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(200);
    const gb = await grip.boundingBox();
    const target = await page.$('#setupPresent .slrow[data-i="4"]');
    const tb = await target.boundingBox();
    await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
    await page.mouse.down();
    await page.mouse.move(tb.x + 40, tb.y + tb.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction((fp) => window.ldc.api.call('presentation.slides.get', { fp }).then((r) => r.file.slides[4].n === 1 && r.file.slides[3].song === 'smA' && !r.file.slides[3].n), { timeout: T(5000), polling: 200 }, fp);
    // Folie antippen → Teil ab hier: Bridge
    await clickNow('#setupPresent .slrow[data-i="6"]');
    await page.waitForSelector('#setupPresent .slact [data-apart]', { timeout: T(3000) });
    await page.select('#setupPresent .slact [data-apart]', 'bridge');
    await page.waitForFunction((fp) => window.ldc.api.call('presentation.slides.get', { fp }).then((r) => r.file.slides[6].part === 'bridge'), { timeout: T(5000), polling: 200 }, fp);
    const f = await saved();
    assert.deepStrictEqual(f.slides.map((s) => [s.song, s.part, s.n]), [['smA', 'verse 1', 1], ['smA', 'chorus', 0], ['smA', 'verse 2', 0], ['smA', '', 0],
      ['smB', 'verse 1', 1], ['smB', 'chorus', 0], ['smB', 'bridge', 0], ['smB', 'chorus', 0]]);
    // dieselbe Datei wieder (nur Folien-Nummer): gespeicherte Zuordnung gilt, Folie 7 = Bridge von „Meer der Gnade“, aktuelle Folie markiert
    assert.deepStrictEqual(await helper(7, false), { ok: true, slides: 'known' });
    await page.waitForFunction(() => window.ldc.api.call('song.state').then((s) => s.song === 'smB' && s.running && s.index === 3), { timeout: T(5000), polling: 200 });
    await page.waitForFunction(() => document.querySelector('#setupPresent .slrow.cur')?.dataset.i === '6', { timeout: T(4000) });
    // Folientexte nur als Text
    assert.strictEqual(await page.$('#setupPresent .slmap img'), null);
  } finally {
    await page.evaluate(async (ids) => {
      const api = window.ldc.api;
      await api.call('project.extra.set', { key: 'presentation', value: { enabled: false } });
      await api.call('song.stop');
      await api.call('project.extra.set', { key: 'songs', value: null });
      await api.call('project.extra.set', { key: 'presentSlides', value: null });
      for (const id of [ids.plan, ids.a, ids.b]) await api.call('function.delete', { id });
    }, ids);
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Ablauf › Liste mit Liedern: 🎵 Titel und Teile je Schritt, laufendes Lied mit Teilen zum Antippen, Lied-Leiste klebt beim Scrollen; 🎵 in Einrichten (Schritt-Editor, Abläufe, Alle Funktionen)', async () => {
  const ids = await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.qlcFid);
    const step = (f) => ({ function: f, hold: null });
    const a = (await api.call('chaser.create', { name: 'Lied: Liste-Lied A', steps: [sc[0], sc[1], sc[0], sc[2]].map(step) })).id;
    const b = (await api.call('chaser.create', { name: 'Lied: Liste-Lied B', steps: [sc[1], sc[2]].map(step) })).id;
    // Gottesdienst: Szene, Lied A, Szene, Lied B und viele weitere Punkte (damit die Liste scrollt)
    const svc = (await api.call('chaser.create', { name: 'Liste-Gottesdienst', steps: [sc[0], a, sc[1], b, ...Array(14).fill(sc[2])].map(step) })).id;
    await api.call('project.extra.set', { key: 'songs', value: [
      { id: 'lA', title: 'Liste-Lied A', base: sc[0], chaser: a, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[0] }, { id: 'c', kind: 'chorus', name: 'Refrain', scene: sc[1] }, { id: 'b', kind: 'bridge', name: 'Bridge', scene: sc[2] }], order: ['v', 'c', 'v', 'b'] },
      { id: 'lB', title: 'Liste-Lied B', base: sc[1], chaser: b, parts: [{ id: 'v', kind: 'verse', name: 'Strophe', scene: sc[1] }, { id: 'e', kind: 'ending', name: 'Schluss', scene: sc[2] }], order: ['v', 'e'] }] });
    window.ldc.st.fnList = await api.call('function.list');
    return { a, b, svc };
  });
  try {
    await page.click('#areas button[data-area="cue"]');
    await clickNow('#cueMode button[data-mode="list"]');
    await page.evaluate((id) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: id })), ids.svc);
    await page.waitForFunction(() => document.querySelector('#cueList li[data-step="1"]')?.classList.contains('song'), { timeout: T(8000) });
    const row = await page.$eval('#cueList li[data-step="1"]', (e) => e.textContent);
    assert.match(row, /🎵 Liste-Lied A/, 'Schritt zeigt 🎵 und Titel');
    assert.match(row, /Strophe › Refrain › Strophe › Bridge/, 'Teile in der Reihenfolge');
    assert.ok(!(await page.$eval('#cueList li[data-step="0"]', (e) => e.classList.contains('song'))), 'Szene ist kein Lied');
    assert.ok(await page.$$eval('#cueSel option', (l, a) => l.some((o) => o.value === String(a) && o.textContent.startsWith('🎵')), ids.a), '🎵 in der Auswahl der Abläufe');
    assert.ok(await page.$eval('#cueSongBar', (e) => e.hidden), 'Leiste nur, solange ein Lied läuft');
    // Gottesdienst auf Lied A → Teile im laufenden Eintrag zum Antippen, Leiste oben
    await clickNow('#cueList li[data-step="1"]');
    await page.waitForFunction(() => document.querySelector('#cueList li.cur .cuesongparts.live button.cur')?.dataset.cpart === '0', { timeout: T(8000) });
    await page.waitForFunction(() => !document.querySelector('#cueSongBar').hidden && /Liste-Lied A/.test(document.querySelector('#cueSongBar').textContent), { timeout: T(5000) });
    assert.match(await page.$eval('#cueSongBar', (e) => e.textContent), /Strophe.*Refrain/s, 'Leiste: Teil und als Nächstes');
    await clickNow('#cueList li.cur [data-cpart="2"]');
    await page.waitForFunction(() => document.querySelector('#cueList li.cur .cuesongparts.live button.cur')?.dataset.cpart === '2', { timeout: T(5000) });
    await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step === 1), { timeout: T(3000), polling: 200 }, ids.svc);   // Gottesdienst bleibt auf dem Lied
    // weit nach unten scrollen: Leiste bleibt sichtbar, Weiter wirkt
    await page.evaluate(() => { const a = document.querySelector('#areaCue'); a.scrollTop = a.scrollHeight; });
    await page.waitForFunction(() => document.querySelector('#areaCue').scrollTop > 100, { timeout: T(3000) });
    const vis = await page.evaluate(() => { const r = document.querySelector('#cueSongBar').getBoundingClientRect(), a = document.querySelector('#areaCue').getBoundingClientRect(); return r.height > 0 && r.top >= a.top - 1 && r.bottom <= a.bottom; });
    assert.ok(vis, 'Lied-Leiste klebt oben im Ablauf');
    await clickNow('#cueSongBar [data-csong="next"]');
    await page.waitForFunction(() => /Bridge/.test(document.querySelector('#cueSongBar .csbp')?.textContent) && document.querySelector('#cueSongBar [data-csong="next"]').disabled, { timeout: T(5000) });
    await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step === 3), { timeout: T(3000), polling: 200 }, ids.a);
    // Einrichten: Schritt-Editor (Abläufe) zeigt 🎵 und die Teile, Alle Funktionen markiert Lieder
    await page.click('#areas button[data-area="setup"]');
    await subnav('chaser');
    await selectRetry('#setupChaser [data-sel]', String(ids.svc), () => document.querySelectorAll('#setupChaser .stepsong').length === 2);
    assert.match(await page.$eval('#setupChaser .stepsong', (e) => e.textContent), /🎵.*Strophe › Refrain/);
    assert.ok(await page.$$eval('#setupChaser select.fn option', (l) => l.some((o) => o.selected && o.textContent.startsWith('🎵 Liste-Lied'))), '🎵 in der Auswahl der Stimmung');
    await selectRetry('#setupChaser [data-sel]', String(ids.a), () => /Lied-Ablauf von/.test(document.querySelector('#setupChaser [data-info]').textContent));
    await subnav('fn');
    await page.waitForFunction((a) => /🎵/.test(document.querySelector(`#setupFn tr[data-id="${a}"] .fnsong`)?.textContent || ''), { timeout: T(5000) }, ids.a);
  } finally {
    await page.evaluate(async (ids) => {
      const api = window.ldc.api;
      await api.call('song.stop').catch(() => {});
      await api.call('function.stop', { id: ids.svc }).catch(() => {});
      await api.call('project.extra.set', { key: 'songs', value: null });
      for (const id of [ids.svc, ids.a, ids.b]) await api.call('function.delete', { id }).catch(() => {});
      window.ldc.st.fnList = await api.call('function.list');
    }, ids);
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('📝 Notizen: Lied-Notizen, Teil-Notiz und Besetzung im Lied-Editor; Notiz der Szene; Ablauf zeigt sie (aktuell groß, nächster kurz, 📝, Lied-Leiste), Schalter je Gerät; Lied-Ansicht und Layout-Element; Schritt-Notiz Titel/Notiz übersteht Speichern, Neuladen und den Planer', async () => {
  const ids = await page.evaluate(async () => {
    /* nur Szenen, die es im Server noch gibt – st.show kann nach dem Aufräumen des vorigen Schritts noch kurz gelöschte enthalten */
    const live = new Set((await window.ldc.api.call('function.list')).filter((f) => f.type === 'Scene').map((f) => f.id));
    const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene' && live.has(f.qlcFid)).slice(0, 2).map((f) => f.qlcFid);
    const before = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value;
    localStorage.removeItem('ldc.notes.cue'); localStorage.removeItem('ldc.cue.songnotes');
    return { sc, before: Array.isArray(before) ? before : null, svc: null, song: null };
  });
  const songOf = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).find((s) => s.title === 'Notizlied') || null));
  try {
    // ---- Lied-Editor: Notizen, Teil-Notiz, Besetzung
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    dialogAnswer = { prompt: 'Notizlied' };
    await clickNow('#setupSongs [data-new]');
    dialogAnswer = {};
    /* Anlegen berechnet Teil-Szenen und Lied-Ablauf – auf CI kann das dauern; dann den Editor des neuen Lieds abwarten */
    await page.waitForFunction(() => document.querySelector('#setupSongs [data-title]')?.value === 'Notizlied' && document.querySelector('#setupSongs [data-snotes]'), { timeout: T(25000), polling: 300 })
      .catch(async (e) => { await page.screenshot({ path: '/tmp/ldc-fail-notizen.png' }).catch(() => {});
        const extra = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).map((x) => x.title), (er) => 'ERR ' + er.message)).catch(() => '?');
        const html = await page.evaluate(() => (document.querySelector('#setupSongs')?.innerHTML || '').replace(/\s+/g, ' ').slice(0, 600)).catch(() => '?');
        throw new Error(e.message + ' – songs=' + JSON.stringify(extra) + ' html=' + html + ' – ' + JSON.stringify(await page.evaluate(() => ({ title: document.querySelector('#setupSongs [data-title]')?.value ?? null,
        snotes: !!document.querySelector('#setupSongs [data-snotes]'), hidden: document.querySelector('#setupSongs')?.hidden, sub: document.querySelector('#setupNav button.on')?.dataset.sub,
        songs: [...document.querySelectorAll('#setupSongs [data-song]')].map((x) => x.textContent.trim().slice(0, 30)), dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.id), banner: document.querySelector('#banner')?.textContent })))); });
    /* der Lied-Editor kann direkt nach dem Anlegen noch einmal neu gezeichnet werden: Basis wählen, bis sie wirklich gesetzt ist */
    await page.waitForFunction((v) => { const e = document.querySelector('#setupSongs [data-base]'); if (!e) return false;
      if (e.value !== v) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } return e.value === v; }, { timeout: T(8000), polling: 300 }, String(ids.sc[0]))
      .catch(async (e) => { throw new Error(e.message + ' – ' + JSON.stringify({ sc: ids.sc, ...await page.evaluate(async () => ({ opts: [...(document.querySelector('#setupSongs [data-base]')?.options || [])].map((o) => o.value).slice(0, 30),
        songs: window.ldcSongsDbg?.(), server: ((await window.ldc.api.call('project.extra.get', { key: 'songs' })).value || []).map((x) => x.title),
        fns: (await window.ldc.api.call('function.list')).filter((f) => f.id < 3).map((f) => [f.id, f.type, f.name, f.path]) })) })); });
    await setVal('#setupSongs [data-snotes]', 'Schluss a cappella');
    await page.waitForSelector('#setupSongs .sgtile.on', { timeout: T(3000) });
    await setVal('#setupSongs [data-pnotes]', 'Leise beginnen');
    await clickNow('#setupSongs [data-luadd]');
    await setVal('#setupSongs [data-li="0"] [data-lu="name"]', 'Anna');
    await setVal('#setupSongs [data-li="0"] [data-lu="role"]', 'Gesang');
    await setVal('#setupSongs [data-li="0"] [data-lu="place"]', 'vorne Mitte');
    await setVal('#setupSongs [data-li="0"] [data-lu="note"]', 'Mikro 4');
    await clickNow('#setupSongs [data-luadd]');
    assert.ok(await page.$('#setupSongs #sgLuNames option[value="Anna"]'), 'benutzte Namen werden vorgeschlagen');
    assert.ok(await page.$('#setupSongs #sgLuRoles option[value="Gitarre"]'), 'Rollen werden vorgeschlagen');
    await setVal('#setupSongs [data-li="1"] [data-lu="name"]', 'Ben');
    await setVal('#setupSongs [data-li="1"] [data-lu="role"]', 'Gitarre');
    await clickNow('#setupSongs [data-li="1"] [data-lumv="-1"]');
    await page.waitForFunction(() => document.querySelector('#setupSongs [data-li="0"] [data-lu="name"]')?.value === 'Ben', { timeout: T(3000) });
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const s = (r.value || []).find((x) => x.title === 'Notizlied');
      return s && s.notes === 'Schluss a cappella' && s.parts[0].notes === 'Leise beginnen' && JSON.stringify((s.lineup || []).map((r) => [r.name, r.role, r.place, r.note])) === JSON.stringify([['Ben', 'Gitarre', '', ''], ['Anna', 'Gesang', 'vorne Mitte', 'Mikro 4']])
        && Number.isInteger(s.chaser); }), { timeout: T(8000), polling: 300 });
    const song = await songOf();
    ids.song = song.chaser;
    await page.waitForFunction((c) => window.ldc.api.call('cue.get', { id: c }).then((x) => x.steps.length === 4), { timeout: T(8000), polling: 300 }, song.chaser);
    // Ablauf: Szene mit Schritt-Notiz (Titel + Notiz), das Lied, Szene ohne Notiz
    ids.svc = await page.evaluate(async (x) => {
      const api = window.ldc.api;
      const c = await api.call('chaser.create', { name: 'Notiz-Gottesdienst', steps: [{ function: x.sc[0], note: 'Begrüßung\nMikro 1 an', hold: null }, { function: x.song, hold: null }, { function: x.sc[1], note: 'Segen', hold: null }] });
      window.ldc.st.fnList = await api.call('function.list');
      return c.id;
    }, ids);
    // ---- Notiz der Szene im Szenen-Editor
    await subnav('scenes');
    await page.waitForSelector(`#scList button[data-id="${ids.sc[0]}"]`, { timeout: T(5000) });
    await clickNow(`#scList button[data-id="${ids.sc[0]}"]`);
    await page.waitForSelector(`#scEdit textarea[data-fnnote="${ids.sc[0]}"]`, { timeout: T(5000) });
    await page.evaluate((id) => { const d = document.querySelector('#scEdit details.fnnote'); d.open = true; const ta = d.querySelector('textarea'); ta.focus(); ta.value = 'Nebel vorher an'; ta.dispatchEvent(new Event('input', { bubbles: true })); }, ids.sc[0]);
    await page.waitForFunction((id) => window.ldc.api.call('project.extra.get', { key: 'fnNotes' }).then((r) => r.value?.[String(id)] === 'Nebel vorher an'), { timeout: T(6000), polling: 300 }, ids.sc[0]);
    // ---- Bedienen › Ablauf
    await page.click('#areas button[data-area="cue"]');
    await clickNow('#cueMode button[data-mode="list"]');
    await page.evaluate((id) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: id })), ids.svc);
    await page.waitForFunction(() => document.querySelector('#cueList li[data-step="0"] .ntline')?.textContent === 'Mikro 1 an', { timeout: T(8000) });
    assert.ok(await page.$('#cueList li[data-step="1"] .ntmark'), 'Lied mit Notizen: 📝');
    assert.ok(!(await page.$('#cueList li[data-step="2"] .ntmark')), 'Schritt ohne Notizen: kein 📝');
    assert.strictEqual(await page.$eval('#cueList li[data-step="0"] .note', (e) => e.textContent), 'Begrüßung', 'Liste zeigt nur die erste Zeile als Titel');
    assert.ok(await page.$eval('#cueNotes', (b) => b.classList.contains('on')), 'Notizen standardmäßig an');
    await clickNow('#cueList li[data-step="0"]');
    await page.waitForFunction(() => document.querySelector('#cueCurNote').textContent === 'Begrüßung' && /Mikro 1 an/.test(document.querySelector('#cueCurNotes').textContent)
      && /Nebel vorher an/.test(document.querySelector('#cueCurNotes').textContent), { timeout: T(6000) });
    /* „Als Nächstes“ wird nach dem Sprung erst mit dem nächsten Ereignis neu gezeichnet – darauf warten statt sofort lesen */
    await page.waitForFunction(() => /Schluss a cappella/.test(document.querySelector('#cueNextNotes')?.textContent || ''), { timeout: T(6000) }).catch(() => {});
    const nxt = await page.$eval('#cueNextNotes', (e) => e.textContent);
    assert.match(nxt, /Schluss a cappella/); assert.match(nxt, /Ben \(Gitarre\)/);
    await clickNow('#cueList li[data-step="1"]');
    await page.waitForFunction(() => /Leise beginnen/.test(document.querySelector('#cueCurNotes').textContent)
      && [...document.querySelectorAll('#cueCurNotes .lineupchips li')].map((l) => l.textContent.trim()).some((x) => x.startsWith('Anna · Gesang · vorne Mitte')), { timeout: T(8000) });
    await page.waitForSelector('#cueSongBar [data-csong="notes"]', { timeout: T(5000) });
    assert.ok(await page.$eval('#cueSongNotes', (e) => e.hidden), 'Lied-Leiste: Notizen erst zugeklappt');
    await clickNow('#cueSongBar [data-csong="notes"]');
    await page.waitForFunction(() => { const e = document.querySelector('#cueSongNotes'); return e && !e.hidden && /Schluss a cappella/.test(e.textContent); }, { timeout: T(3000) });
    // nächster Teil: Notiz des Teils verschwindet (Refrain hat keine)
    await clickNow('#cueSongBar [data-csong="next"]');
    await page.waitForFunction(() => !/Leise beginnen/.test(document.querySelector('#cueCurNotes').textContent) && /Schluss a cappella/.test(document.querySelector('#cueCurNotes').textContent), { timeout: T(6000) });
    // Schalter je Gerät: aus → keine Notizen, an → wieder da
    await clickNow('#cueNotes');
    await page.waitForFunction(() => document.querySelector('#cueCurNotes').hidden && !document.querySelector('#cueList .ntline') && localStorage.getItem('ldc.notes.cue') === '0', { timeout: T(3000) });
    await clickNow('#cueNotes');
    await page.waitForFunction(() => !document.querySelector('#cueCurNotes').hidden && document.querySelector('#cueList .ntline'), { timeout: T(3000) });
    // Lied-Ansicht: Notizen unter dem Titel, Besetzung als Kärtchen
    await clickNow('#cueSongBar [data-csong="prev"]');
    await clickNow('#cueMode button[data-mode="song"]');
    await page.waitForFunction(() => /Leise beginnen/.test(document.querySelector('#songView .svnotes')?.textContent || '') && document.querySelectorAll('#songView .svnotes .lineupchips li').length === 2, { timeout: T(6000) });
    await clickNow('#cueNotes');
    await page.waitForFunction(() => !document.querySelector('#songView .svnotes'), { timeout: T(3000) });
    await clickNow('#cueNotes');
    await clickNow('#cueMode button[data-mode="list"]');
    // Layout-Element „Lied“ mit Einstellung „📝 Notizen anzeigen“
    await page.evaluate(async () => {
      const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
      const layouts = (r.value || []).filter((l) => l.id !== 'lyNotes');
      layouts.push({ id: 'lyNotes', name: 'Notizen', pages: [{ id: 'pgN', name: 'N', items: [{ id: 'wSongN', type: 'song', size: 'b', notes: true }, { id: 'wSongP', type: 'song', size: 'b' }] }] });
      await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
    });
    await page.click('#areas button[data-area="play"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyNotes'), { timeout: T(8000) });
    await page.select('#layoutSel', 'lyNotes');
    await page.waitForFunction(() => /Leise beginnen/.test(document.querySelector('.widget[data-item="wSongN"] .svnotes')?.textContent || '')
      && document.querySelector('.widget[data-item="wSongP"] .svtitle') && !document.querySelector('.widget[data-item="wSongP"] .svnotes'), { timeout: T(6000) });
    // ---- Schritt-Editor: Titel und Notiz getrennt, gespeichert als eine Schritt-Notiz
    await page.click('#areas button[data-area="setup"]');
    await subnav('chaser');
    await selectRetry('#setupChaser [data-sel]', String(ids.svc), () => document.querySelector('#setupChaser [data-rows] tr[data-i="0"] input.note')?.value === 'Begrüßung');
    assert.strictEqual(await page.$eval('#setupChaser [data-rows] tr[data-i="0"] textarea.ntext', (e) => e.value), 'Mikro 1 an');
    await setVal('#setupChaser [data-rows] tr[data-i="0"] input.note', 'Willkommen');
    await setVal('#setupChaser [data-rows] tr[data-i="0"] textarea.ntext', 'Kerze an\nGlocke');
    await clickNow('#setupChaser [data-save]');
    await page.waitForFunction((c) => window.ldc.api.call('cue.get', { id: c }).then((x) => x.steps[0].note === 'Willkommen\nKerze an\nGlocke'), { timeout: T(6000), polling: 300 }, ids.svc);
    // im gespeicherten Projekt (QLC+-XML) bleibt der Zeilenumbruch erhalten
    const fromXml = await page.evaluate(async (c) => {
      const r = await window.ldc.api.call('project.export');
      const doc = new DOMParser().parseFromString(r.xml, 'application/xml');
      const fn = [...doc.getElementsByTagName('Function')].find((f) => f.getAttribute('ID') === String(c));
      return fn ? [...fn.getElementsByTagName('Step')].map((s) => s.getAttribute('Note')) : null;
    }, ids.svc);
    assert.strictEqual(fromXml?.[0], 'Willkommen\nKerze an\nGlocke', 'XML: ' + JSON.stringify(fromXml));
    // Neuladen: Editor zeigt wieder Titel und Notiz getrennt
    await page.reload();
    await page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading && window.ldc.api.role === 'admin', { timeout: T(15000) });
    await page.evaluate(() => document.querySelector('#areas button[data-area="setup"]').click());
    await subnav('chaser');
    await selectRetry('#setupChaser [data-sel]', String(ids.svc), () => document.querySelector('#setupChaser [data-rows] tr[data-i="0"] input.note')?.value === 'Willkommen');
    assert.strictEqual(await page.$eval('#setupChaser [data-rows] tr[data-i="0"] textarea.ntext', (e) => e.value), 'Kerze an\nGlocke');
    // Planer: Zeile hat Titel und Notiz getrennt; Notiz ändern und speichern schreibt sie in den Schritt zurück
    await clickNow('#setupChaser [data-plan]');
    await page.waitForFunction(() => !document.querySelector('#setupPlanner').hidden && document.querySelectorAll('#setupPlanner tr[data-i]').length === 3, { timeout: T(8000) });
    assert.deepStrictEqual(await page.$$eval('#setupPlanner tr[data-i]', (l) => l.map((tr) => [tr.querySelector('[data-t]').value, tr.querySelector('[data-nt]').value])),
      [['Willkommen', 'Kerze an\nGlocke'], ['Notizlied', ''], ['Segen', '']]);
    await setVal('#setupPlanner tr[data-i="2"] [data-nt]', 'Licht langsam aus');
    await clickNow('#setupPlanner [data-create]');
    await page.waitForFunction((c) => window.ldc.api.call('cue.get', { id: c }).then((x) => x.steps.map((s) => s.note).join('|') === 'Willkommen\nKerze an\nGlocke|Notizlied|Segen\nLicht langsam aus'), { timeout: T(8000), polling: 300 }, ids.svc);
    // Druckansicht: Schritt-Notiz, Lied-Notizen und Besetzung, Notiz der Szene
    const printed = await page.evaluate(async () => { const m = await import('./js/print.js'); const d = document.createElement('div'); d.innerHTML = m.printHtml(await m.collectPrintData(window.ldc.api)); return d.textContent; });
    for (const rx of [/Kerze an/, /Schluss a cappella/, /Leise beginnen/, /vorne Mitte/, /Nebel vorher an/]) assert.match(printed, rx);
  } finally {
    await page.evaluate(async (x) => {
      const api = window.ldc.api;
      await api.call('song.stop').catch(() => {});
      if (x.svc) await api.call('function.stop', { id: x.svc }).catch(() => {});
      const plans = (await api.call('project.extra.get', { key: 'servicePlans' })).value;
      if (Array.isArray(plans)) await api.call('project.extra.set', { key: 'servicePlans', value: plans.filter((p) => p.chaser !== x.svc) });
      const r = await api.call('project.extra.get', { key: 'layouts' });
      await api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((l) => l.id !== 'lyNotes') });
      const songs = (await api.call('project.extra.get', { key: 'songs' })).value || [];
      for (const s of songs.filter((y) => y.title === 'Notizlied')) for (const id of [s.chaser, ...s.parts.flatMap((p) => [p.scene, p.coll])]) if (Number.isInteger(id)) await api.call('function.delete', { id }).catch(() => {});
      await api.call('project.extra.set', { key: 'songs', value: x.before });
      await api.call('project.extra.set', { key: 'fnNotes', value: null });
      if (x.svc) await api.call('function.delete', { id: x.svc }).catch(() => {});
      localStorage.removeItem('ldc.notes.cue'); localStorage.removeItem('ldc.cue.songnotes'); localStorage.removeItem('ldc.cue.mode');
      window.ldc.st.fnList = await api.call('function.list');
    }, ids).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Einrichten › Lieder: nur eine Vorschau (neuer Teil beendet den vorigen), Leiste „Vorschau läuft“ mit Beenden, Kachel markiert, „Läuft live“ getrennt, beim Verlassen aus', async () => {
  const env = await page.evaluate(async () => {
    const api = window.ldc.api;
    const fx = window.ldc.st.show.fixtures.find((f) => f.channels.some((c) => c.role === 'dimmer' || c.role === 'red'));
    const ch = Math.max(0, fx.channels.findIndex((c) => c.role === 'dimmer'));
    const base = await api.call('scene.create', { name: 'Vorschau-Basis', values: [{ fixture: fx.qlcId, channel: ch, value: 200 }], autoLayouts: false });
    await api.call('project.extra.set', { key: 'songs', value: [{ id: 'pv1', title: 'Vorschau-Lied', folder: '', base: base.id, chaser: null,
      parts: [{ id: 'v', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null },
        { id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: { energy: -3 }, fadeMs: 0, effects: [], scene: null, coll: null }], order: ['v', 'c'] }] });
    return { base: base.id };
  });
  const running = (id) => page.evaluate((i) => !!window.ldc.st.running[i], id);
  const partScene = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value?.[0]?.parts?.[1]?.scene ?? null));
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    await clickRetry('#setupSongs [data-song="pv1"]');
    await page.waitForFunction(() => document.querySelectorAll('#setupSongs .sgtile').length === 2, { timeout: T(5000) });
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => Number.isInteger(r.value?.[0]?.parts?.[1]?.scene)), { timeout: T(8000), polling: 300 });
    const sc = await partScene();
    assert.ok(await page.$eval('#setupSongs [data-pvbar]', (e) => e.hidden), 'ohne Vorschau keine Leiste');
    // Strophe probieren (= Basis)
    await clickNow('#setupSongs [data-ptry]');
    await page.waitForFunction(() => !document.querySelector('#setupSongs [data-pvbar]').hidden && /Vorschau-Lied › Strophe/.test(document.querySelector('#setupSongs [data-pvbar]').textContent), { timeout: T(5000) });
    await page.waitForFunction((i) => window.ldc.st.running[i], { timeout: T(5000) }, env.base);
    assert.ok(await page.$eval('#setupSongs .sgtile[data-tile="v"]', (e) => e.classList.contains('pv')), 'Kachel zeigt die Vorschau');
    assert.match(await page.$eval('#setupSongs [data-ptry]', (e) => e.textContent), /Vorschau beenden/);
    // Refrain probieren → Strophe (Basis) aus, nur noch eine Vorschau
    await clickNow('#setupSongs .sgtile[data-tile="c"]');
    await page.waitForFunction(() => /Anspielen/.test(document.querySelector('#setupSongs [data-ptry]')?.textContent || ''), { timeout: T(3000) });
    await clickNow('#setupSongs [data-ptry]');
    await page.waitForFunction((b, s) => !window.ldc.st.running[b] && window.ldc.st.running[s], { timeout: T(5000) }, env.base, sc);
    await page.waitForFunction(() => /Vorschau-Lied › Refrain/.test(document.querySelector('#setupSongs [data-pvbar]').textContent)
      && document.querySelectorAll('#setupSongs .sgtile.pv').length === 1 && document.querySelector('#setupSongs .sgtile.pv').dataset.tile === 'c', { timeout: T(5000) });
    // weit gescrollt: Leiste bleibt oben sichtbar
    await page.evaluate(() => { const a = document.querySelector('#areaSetup'), bx = document.querySelector('#setupSongs'); a.scrollTop += bx.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom; });
    await page.waitForFunction(() => document.querySelector('#areaSetup').scrollTop > 100, { timeout: T(3000) });
    const vis = await page.evaluate(() => { const r = document.querySelector('#setupSongs [data-pvbar]').getBoundingClientRect(), a = document.querySelector('#areaSetup').getBoundingClientRect(); return r.height > 0 && r.top >= a.top - 1 && r.bottom <= a.bottom; });
    assert.ok(vis, 'Vorschau-Leiste klebt oben ' + await page.evaluate(() => [...document.querySelector('#areaSetup').children].filter((e) => e.offsetHeight).map((e) => `${e.id}.${e.className}:${e.offsetHeight}`).join(' | ')));
    // „■ Vorschau beenden“ in der Leiste
    await clickNow('#setupSongs [data-pvstop]');
    await page.waitForFunction((s) => !window.ldc.st.running[s] && document.querySelector('#setupSongs [data-pvbar]').hidden, { timeout: T(5000) }, sc);
    // von außen gestoppt (Live › Stopp, anderes Gerät): Leiste verschwindet
    await clickNow('#setupSongs [data-ptry]');
    await page.waitForFunction((s) => window.ldc.st.running[s], { timeout: T(5000) }, sc);
    await page.evaluate((s) => window.ldc.api.call('function.stop', { id: s }), sc);
    await page.waitForFunction(() => document.querySelector('#setupSongs [data-pvbar]').hidden && !document.querySelector('#setupSongs .sgtile.pv'), { timeout: T(5000) });
    // Lied läuft live (Lied-Ablauf) → eigene Zeile „Läuft live“, keine Vorschau
    await page.evaluate(() => window.ldc.api.call('song.go', { song: 'pv1' }));
    await page.waitForFunction(() => /Läuft live/.test(document.querySelector('#setupSongs [data-pvbar] .live')?.textContent || '') && !document.querySelector('#setupSongs [data-pvbar] .pv'), { timeout: T(8000) });
    await page.evaluate(() => window.ldc.api.call('song.stop'));
    await page.waitForFunction(() => !document.querySelector('#setupSongs [data-pvbar] .live'), { timeout: T(8000) });
    // Vorschau an, Einrichten verlassen → Vorschau aus
    await clickNow('#setupSongs [data-ptry]');
    await page.waitForFunction((s) => window.ldc.st.running[s], { timeout: T(5000) }, sc);
    await page.click('#areas button[data-area="play"]');
    await page.waitForFunction((s) => !window.ldc.st.running[s], { timeout: T(5000) }, sc);
    assert.strictEqual(await running(env.base), false);
  } finally {
    await page.evaluate(async (env) => {
      const api = window.ldc.api;
      await api.call('song.stop').catch(() => {});
      const r = await api.call('project.extra.get', { key: 'songs' });
      const own = (r.value || []).flatMap((s) => [s.chaser, ...s.parts.flatMap((p) => [p.scene, p.coll])]).filter(Number.isInteger);
      await api.call('project.extra.set', { key: 'songs', value: null });
      for (const id of [...own, env.base]) await api.call('function.delete', { id }).catch(() => {});
    }, env);
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Android-Tablet: langes Drücken markiert keinen Text und öffnet kein Browser-Menü (Eingabefelder bleiben markierbar)', async () => {
  const p2 = await browser.newPage();
  try {
    await p2.setUserAgent('Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
    await p2.setViewport({ width: 1180, height: 820, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await p2.goto(BASE + '/app/', { waitUntil: 'domcontentloaded' });
    await p2.waitForFunction(() => window.ldc?.st && document.querySelector('#areas button[data-area="cue"]'), { timeout: T(10000) });
    await p2.evaluate(() => {
      const p = document.createElement('p'); p.id = 'lpText'; p.textContent = 'Langer Text zum Markieren beim langen Drücken';
      p.style.cssText = 'position:fixed;left:20px;top:300px;font-size:28px;z-index:9999;background:#000;color:#fff';
      const i = document.createElement('input'); i.id = 'lpInput'; i.value = 'Eingabe bleibt markierbar';
      i.style.cssText = 'position:fixed;left:20px;top:400px;font-size:28px;z-index:9999';
      document.body.append(p, i);
    });
    const cdp = await p2.createCDPSession();
    const longPress = async (x, y) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await sleep(1200);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    // headless Chromium markiert bei langem Drücken selbst nichts und zeigt kein Menü – geprüft wird, was die App dagegen tut:
    // nach einer Berührung wird „contextmenu“ außerhalb von Eingaben verhindert, vorhandene Markierung beim Antippen aufgehoben
    const lp = await p2.$eval('#lpText', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 }; });
    await longPress(lp.x, lp.y);
    assert.strictEqual(await p2.evaluate(() => window.getSelection().toString()), '', 'kein markierter Text');
    const ctxm = await p2.evaluate(() => ['#lpText', '#lpInput'].map((sel) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector(sel).dispatchEvent(e); return e.defaultPrevented; }));
    assert.deepStrictEqual(ctxm, [true, false], 'Browser-Menü nur außerhalb von Eingaben verhindert');
    await p2.evaluate(() => { document.querySelector('#lpText').style.userSelect = 'text'; const r = document.createRange(); r.selectNodeContents(document.querySelector('#lpText')); window.getSelection().removeAllRanges(); window.getSelection().addRange(r); });
    assert.ok(await p2.evaluate(() => window.getSelection().toString().length > 0));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: lp.x, y: lp.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p2.waitForFunction(() => window.getSelection().toString() === '', { timeout: T(3000) });
    await p2.evaluate(() => { document.querySelector('#lpText').style.userSelect = ''; });
    // Markieren per Programm/Ziehen außerhalb von Eingaben wird verhindert, in Eingaben nicht
    const ev = await p2.evaluate(() => {
      const fire = (el) => { const e = new Event('selectstart', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
      return { text: fire(document.querySelector('#lpText')), input: fire(document.querySelector('#lpInput')),
        css: getComputedStyle(document.querySelector('#lpText')).userSelect, inCss: getComputedStyle(document.querySelector('#lpInput')).userSelect };
    });
    assert.deepStrictEqual(ev, { text: true, input: false, css: 'none', inCss: 'text' });
    await p2.focus('#lpInput');
    await p2.evaluate(() => document.querySelector('#lpInput').select());
    assert.strictEqual(await p2.evaluate(() => { const i = document.querySelector('#lpInput'); return i.value.slice(i.selectionStart, i.selectionEnd); }), 'Eingabe bleibt markierbar');
  } finally { await p2.close().catch(() => {}); }
});

await step('Einrichten › Gruppen: neue Gruppe, Lampen wählen, umbenennen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('groups');
  dialogAnswer = { prompt: 'Altar' };
  await page.click('#grNew');
  await page.waitForFunction(() => document.querySelector('#grName')?.value === 'Altar', { timeout: T(5000) });
  dialogAnswer = {};
  const ids = await page.$$eval('#grEdit .grfx input', (l) => l.slice(0, 3).map((i) => i.value));
  for (const id of ids.slice(1)) await page.click(`#grEdit .grfx input[value="${id}"]`), await sleep(300);
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => g.find((x) => x.name === 'Altar')?.fixtures.length === 3), { timeout: T(5000), polling: 300 });
  await setVal('#grName', 'Altarraum');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => g.some((x) => x.name === 'Altarraum')), { timeout: T(5000), polling: 300 });
  await page.waitForFunction(() => window.ldc.st.show.groups.some((g) => g.name === 'Altarraum' && g.fixtures.length === 3), { timeout: T(5000) });
  // Anordnung für RGB-Muster: alle in eine Reihe
  await page.waitForSelector('#grEdit [data-g="row"]', { timeout: T(3000) });
  await page.$eval('#grEdit details.grgrid', (d) => { d.open = true; });
  await clickNow('#grEdit [data-g="row"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => { const x = g.find((y) => y.name === 'Altarraum'); return x.rows === 1 && x.columns === x.grid.length; }), { timeout: T(5000), polling: 300 });
  await page.waitForFunction(() => document.querySelectorAll('#grEdit .grtable td[data-y="0"]').length === 3 && !document.querySelector('#grEdit .grtable td[data-y="1"]'), { timeout: T(3000) });
  // große Felder mit Namen und Adresse, 💡 je Lampe
  assert.ok(await page.$eval('#grEdit .grtable td[data-fid] .gc', (d) => /U\d+ · \d+/.test(d.textContent) && !!d.querySelector('.gid')), 'Feld zeigt Universe/Adresse und 💡');
  // im Raster ziehen: erste Lampe auf die dritte → die beiden tauschen
  // erst messen, wenn das Neuladen nach dem Umstellen fertig ist (sonst zeichnet sich das Raster mitten im Ziehen neu)
  await sleep(400); await page.waitForFunction(() => !window.ldc.dbg().loading, { timeout: T(5000) }); await sleep(300);
  await page.$eval('#grEdit .grtable', (t) => t.scrollIntoView({ block: 'center' })); await sleep(300);
  const before = await page.$$eval('#grEdit .grtable td[data-fid]', (l) => l.map((td) => td.dataset.fid));
  const swapped = (b) => {
    const now = [...document.querySelectorAll('#grEdit .grtable td[data-fid]')].map((td) => td.dataset.fid);
    return now[0] === b[2] && now[2] === b[0] && now[1] === b[1];
  };
  // ziehen; zeichnet sich das Raster dabei neu (Live-Farben, langsamer Rechner), Positionen neu messen und noch einmal
  for (let attempt = 0; attempt < 2; attempt++) {
    const c0 = await (await page.$('#grEdit .grtable td[data-x="0"]')).boundingBox();
    const c2 = await (await page.$('#grEdit .grtable td[data-x="2"]')).boundingBox();
    await page.mouse.move(c0.x + c0.width / 2, c0.y + c0.height / 2); await page.mouse.down();
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2, { steps: 6 }); await page.mouse.up();
    if (await page.waitForFunction(swapped, { timeout: T(5000) }, before).then(() => true, () => false)) break;
    assert.ok(attempt === 0, 'Lampen im Raster getauscht');
    await sleep(500);
  }
  // 💡 in einem Feld: Drücken (mit leichtem Zittern) lässt genau diese Lampe blinken, nichts wird getauscht. Früher schrumpfte die
  // ganze Tabelle beim Drücken (.big:active aus live.css) – Knöpfe am Rand rutschten unter dem Zeiger weg, der Klick ging verloren.
  await page.evaluate(() => {
    window.__ident = []; window.__identCall = window.ldc.api.call; const c = window.ldc.api.call.bind(window.ldc.api);
    window.ldc.api.call = (m, p) => { if (m === 'fixture.identify') window.__ident.push(p.id); return c(m, p); };
  });
  try {
    for (const [x, edge] of [[2, 'right'], [0, 'left']]) {
      const sel = `#grEdit .grtable td[data-x="${x}"][data-y="0"] .gid`;
      const fids = await page.$$eval('#grEdit .grtable td[data-fid]', (l) => l.map((td) => td.dataset.fid).join());
      const fid = Number(await page.$eval(`#grEdit .grtable td[data-x="${x}"][data-y="0"]`, (td) => td.dataset.fid));
      const b = await (await page.$(sel)).boundingBox();
      const px = edge === 'right' ? b.x + b.width - 2 : b.x + 2, py = b.y + b.height / 2;
      await page.mouse.move(px, py); await page.mouse.down();
      const pressed = await page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return [r.x, r.width]; });
      assert.ok(Math.abs(pressed[0] - b.x) < 0.5 && Math.abs(pressed[1] - b.width) < 0.5, `💡 bleibt beim Drücken an seinem Platz: ${JSON.stringify([b.x, b.width, pressed])}`);
      await page.mouse.move(px + (edge === 'right' ? -1 : 1), py + 1); await page.mouse.up();
      await page.waitForFunction((f) => window.__ident.includes(f), { timeout: T(3000) }, fid);
      assert.strictEqual(await page.$$eval('#grEdit .grtable td[data-fid]', (l) => l.map((td) => td.dataset.fid).join()), fids, 'nichts getauscht');
    }
    await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.some((k) => k.startsWith('identify-'))), { timeout: T(8000), polling: 300 });
  } finally { await page.evaluate(() => { window.ldc.api.call = window.__identCall; }); }
  // Spalten und Reihen einzeln hinzufügen/löschen, ohne neu anzuordnen
  const gl = () => page.evaluate(() => window.ldc.api.call('group.list').then((g) => g.find((x) => x.name === 'Altarraum')));
  const order = (g) => [...g.grid].sort((p, q) => p[1] - q[1] || p[0] - q[0]).map((c) => `${c[0]}:${c[1]}:${c[2]}`).join(' ');
  let g0 = await gl();
  await clickNow('#grEdit [data-g="addcol"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => g.find((x) => x.name === 'Altarraum').columns === 4), { timeout: T(5000), polling: 300 });
  assert.strictEqual(order(await gl()), order(g0), 'Anordnung bleibt beim Anhängen');
  await page.waitForSelector('#grEdit [data-g="delcol"][data-i="3"]', { timeout: T(3000) });
  await clickNow('#grEdit [data-g="delcol"][data-i="3"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => g.find((x) => x.name === 'Altarraum').columns === 3), { timeout: T(5000), polling: 300 });
  await page.waitForSelector('#grEdit [data-g="inscol"][data-i="0"]', { timeout: T(3000) });
  await clickNow('#grEdit [data-g="inscol"][data-i="0"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => { const x = g.find((y) => y.name === 'Altarraum'); return x.columns === 4 && !x.grid.some((c) => c[0] === 0); }), { timeout: T(5000), polling: 300 });
  await page.waitForSelector('#grEdit [data-g="addrow"]', { timeout: T(3000) });
  await clickNow('#grEdit [data-g="addrow"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => g.find((x) => x.name === 'Altarraum').rows === 2), { timeout: T(5000), polling: 300 });
  // Reihe mit Lampen löschen: Rückfrage, Lampen wandern in freie Felder
  await page.waitForSelector('#grEdit [data-g="delrow"][data-i="0"].full', { timeout: T(3000) });
  await clickNow('#grEdit [data-g="delrow"][data-i="0"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => { const x = g.find((y) => y.name === 'Altarraum'); return x.rows === 1 && x.grid.length === 3; }), { timeout: T(5000), polling: 300 });
  g0 = await gl();
  assert.deepStrictEqual(g0.grid.map((c) => c[2]).sort(), before.map(Number).sort(), 'keine Lampe geht verloren');
  // Vorrat: eine Lampe ohne Platz im Raster (z. B. später hinzugefügt) erscheint oben und lässt sich auf ein freies Feld ziehen
  const outside = async () => {
    const g = await gl();
    const cells = g.grid.map((c, i) => (i === 0 ? [0, g.rows + 2, c[2], c[3]] : c));
    await page.evaluate((id, c, co, ro) => window.ldc.api.call('group.layout', { id, cells: c, columns: co, rows: ro }), g.id, cells, g.columns, g.rows);
    await page.waitForSelector('#grEdit .grpool .gpchip', { timeout: T(5000) });
  };
  await outside();
  const chip = await (await page.$('#grEdit .grpool .gpchip')).boundingBox();
  await page.$eval('#grEdit .grtable td.empty', (t) => t.scrollIntoView({ block: 'center' }));
  const chip2 = await (await page.$('#grEdit .grpool .gpchip')).boundingBox();
  const free = await (await page.$('#grEdit .grtable td.empty')).boundingBox();
  await page.mouse.move(chip2.x + chip2.width / 2, chip2.y + chip2.height / 2); await page.mouse.down();
  await page.mouse.move(free.x + free.width / 2, free.y + free.height / 2, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => { const x = g.find((y) => y.name === 'Altarraum'); return x.grid.length === 3 && x.grid.every((c) => c[0] < x.columns && c[1] < x.rows); }), { timeout: T(5000), polling: 300 });
  await page.waitForFunction(() => !document.querySelector('#grEdit .grpool'), { timeout: T(5000) });
  assert.ok(chip.width > 0);
  // „Alle einordnen“
  await outside();
  await clickNow('#grEdit [data-g="placeall"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => { const x = g.find((y) => y.name === 'Altarraum'); return x.grid.length === 3 && x.grid.every((c) => c[0] < x.columns && c[1] < x.rows); }), { timeout: T(5000), polling: 300 });
  g0 = await gl();
  // „wie im Raum“ ordnet nach den Plätzen im Raum
  await clickNow('#grEdit [data-g="room"]');
  await page.waitForFunction(() => window.ldc.api.call('group.list').then((g) => g.find((x) => x.name === 'Altarraum').grid.length === 3), { timeout: T(5000), polling: 300 });
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › RGB-Muster: anlegen, Muster und Farbe wählen, anspielen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('matrix');
  dialogAnswer = { prompt: 'Testmuster' };
  await page.waitForFunction(() => document.querySelector('#mxList li'), { timeout: T(10000) });
  await page.click('#mxNew');
  await page.waitForFunction(() => document.querySelector('#mxName')?.value === 'Testmuster', { timeout: T(10000) })
    .catch(async (e) => { console.log('    DEBUG', await page.$eval('#banner', (b) => b.textContent)); throw e; });
  dialogAnswer = {};
  const opts = await page.$$eval('#mxAlgo option', (l) => l.map((o) => o.value));
  const algo = opts.includes('Even/Odd') ? 'Even/Odd' : opts[1];
  await page.select('#mxAlgo', algo);
  await page.waitForFunction((x) => document.querySelector('#mxAlgo')?.value === x, { timeout: T(5000) }, algo);
  // erst wenn QLC+ das Muster übernommen hat, die Farbe ändern (sonst überholen sich die beiden Änderungen)
  await page.waitForFunction((x) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testmuster')).then((f) => window.ldc.api.call('matrix.get', { id: f.id })).then((m) => m.algorithm === x),
    { timeout: T(5000), polling: 300 }, algo);
  await sleep(300);   // Antwort und Neuzeichnen im Editor
  await page.$eval('#mxEdit input[data-color="0"]', (e) => { e.value = '#00ff00'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('#mxEdit input[data-color="0"]')?.value === '#00ff00', { timeout: T(5000) });
  const id = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testmuster').id));
  const m = await page.evaluate((i) => window.ldc.api.call('matrix.get', { id: i }), id);
  assert.deepStrictEqual([m.algorithm, m.colors[0]], [algo, '#00ff00']);
  await page.click('#mxPlay');
  await page.waitForFunction((i) => window.ldc.st.running[i], { timeout: T(5000) }, id);
  // Anordnung der Gruppe mit Live-Vorschau direkt im Editor: grüne Felder, während das Muster läuft
  await page.waitForSelector('#mxEdit .grtable.live td[data-fid]', { timeout: T(5000) });
  await page.waitForFunction(() => [...document.querySelectorAll('#mxEdit .grtable.live td[data-fid]')].some((td) => /^#00ff00$/i.test(td.style.getPropertyValue('--live'))), { timeout: T(8000) });
  assert.ok(await page.$('#mxEdit [data-g="room"]'), 'Anordnung lässt sich hier ändern');
  // Farb-Schnellwahl: feste Farbe, dann eigene Farbpalette (erscheint nach dem Anlegen in der Schnellwahl)
  await clickNow('#mxEdit [data-quick="#7a2cff"]');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.colors[0] === '#7a2cff'), { timeout: T(5000), polling: 300 }, id);
  // Liste: Vorschau-Streifen aus echten Bildern des Musters (matrix.preview), Schildchen mit Muster, Farben, Gruppe; läuft = Rahmen pulsiert
  await page.waitForFunction((i) => { const b = document.querySelector(`#mxList button[data-id="${i}"]`);
    return b && b.classList.contains('run') && b.querySelector('canvas.mxpv:not(.pending)') && /7a2cff/i.test(b.querySelector('.mxcols')?.innerHTML || ''); }, { timeout: T(8000) }, id);
  assert.ok(await page.$eval(`#mxList button[data-id="${id}"] .mxchips`, (c, a) => c.textContent.includes(a) && /Lampe/.test(c.textContent), algo), 'Schildchen: Muster und Lampen');
  const pv = await page.evaluate((i) => window.ldc.api.call('matrix.preview', { id: i, frames: 4 }), id);
  assert.ok(pv.frames.length >= 1 && pv.frames.length <= 4 && pv.frames.every((f) => f.length === pv.width * pv.height * 6) && pv.mask.length === pv.width * pv.height, JSON.stringify(pv).slice(0, 300));
  const pal = await page.evaluate(() => window.ldc.api.call('palette.create', { type: 'Color', name: 'Kirchenrot', values: ['#c81e3c'] }));
  await page.waitForSelector('#mxEdit .qsw.pal[data-quick="#c81e3c"]', { timeout: T(5000) });
  await clickNow('#mxEdit .qsw.pal[data-quick="#c81e3c"]');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.colors[0] === '#c81e3c'), { timeout: T(5000), polling: 300 }, id);
  await page.evaluate((p) => window.ldc.api.call('palette.delete', { id: p.id }), pal);
  // erst weiter, wenn der Editor nach dem Löschen neu gezeichnet hat (sonst setzt das Neuzeichnen die Auswahl unten zurück)
  await page.waitForFunction(() => !document.querySelector('#mxEdit .qsw.pal[data-quick="#c81e3c"]'), { timeout: T(5000) }); await sleep(300);
  // Geschwindigkeit nach Takt: Schläge wählen
  await page.select('#mxTempo', 'beats');
  await page.waitForSelector('#mxBeats', { timeout: T(5000) });
  await page.select('#mxBeats', '2000');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.tempoType === 'beats' && m.duration === 2000), { timeout: T(5000), polling: 300 }, id);
  await page.select('#mxTempo', 'time');
  await page.waitForSelector('#mxStep', { timeout: T(5000) });
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  // Muster malen: Musterfarbe in die erste Zelle, Kopie nach rechts geschoben, speichern → Muster wird gewählt
  await clickNow('#mxPaint');
  await page.waitForSelector('#dlgPainter[open] .ptc', { timeout: T(5000) });
  const cell0 = await page.$('#dlgPainter .ptc[data-i="0"]');
  const b0 = await cell0.boundingBox();
  await page.mouse.click(b0.x + b0.width / 2, b0.y + b0.height / 2);
  assert.ok(await page.$eval('#dlgPainter .ptc[data-i="0"]', (c) => c.classList.contains('pat')), 'Zelle mit Musterfarbe bemalt');
  await page.click('#dlgPainter [data-act="shift"][data-dx="1"]');
  assert.strictEqual(await page.$$eval('#ptFrames button', (l) => l.length), 2, 'zwei Bilder');
  await page.type('#ptName', 'Gemalt Test');
  await page.click('#ptSave');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.algorithm === 'Gemalt Test'), { timeout: T(8000), polling: 300 }, id);
  const pd = await page.evaluate(() => window.ldc.api.call('matrix.custom.list').then((l) => l.find((x) => x.name === 'Gemalt Test')));
  assert.strictEqual(pd.frames.length, 2);
  assert.deepStrictEqual([pd.frames[0][0], pd.frames[1][0]], [-1, 0], 'Bild 1 erste Zelle Musterfarbe, Bild 2 verschoben');
  if (pd.cols > 1) assert.strictEqual(pd.frames[1][1], -1);
  // bearbeiten und löschen (das RGB-Muster stellt vorher auf ein Standardmuster um)
  await page.waitForSelector('#mxPaintEdit', { timeout: T(5000) });
  await clickNow('#mxPaintEdit');
  await page.waitForSelector('#dlgPainter[open] #ptDel', { timeout: T(5000) });
  assert.strictEqual(await page.$$eval('#ptFrames button', (l) => l.length), 2, 'Bilder geladen');
  dialogAnswer = { confirm: true };
  await page.click('#ptDel');
  await page.waitForFunction(() => window.ldc.api.call('matrix.custom.list').then((l) => !l.length), { timeout: T(8000), polling: 300 });
  dialogAnswer = {};
  assert.notStrictEqual((await page.evaluate((i) => window.ldc.api.call('matrix.get', { id: i }), id)).algorithm, 'Gemalt Test');
  // Baukasten: Lauf links → rechts erzeugt ein Bild je Spalte (Kopf läuft einmal durch)
  await page.waitForSelector('#mxPaint', { timeout: T(5000) });
  await clickNow('#mxPaint');
  await page.waitForSelector('#dlgPainter[open] #kBuild', { timeout: T(5000) });
  const cols = await page.$$eval('#dlgPainter .ptc', (l) => Number(getComputedStyle(document.querySelector('#ptGrid')).getPropertyValue('--c')) || l.length);
  await page.select('#kMove', 'lr');
  await page.click('#kBuild');
  assert.strictEqual(await page.$$eval('#ptFrames button', (l) => l.length), cols, 'ein Bild je Spalte');
  assert.ok(await page.$eval('#ptName', (e) => e.value.includes('links')), 'Name vorgeschlagen');
  dialogAnswer = { confirm: true };
  await page.click('#ptCancel');
  await page.waitForFunction(() => !document.querySelector('#dlgPainter[open]'), { timeout: T(5000) });
  dialogAnswer = {};
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Bewegungen (EFX) und Kollektionen anlegen und bearbeiten', async () => {
  // ein Moving Head für die Bewegung
  await page.evaluate(async () => {
    const lib = (await window.ldc.api.call('library.search', { q: 'pin scan' })).items.find((i) => i.model === 'Pin Scan');
    await window.ldc.api.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: 'Standard', name: 'Mover', universe: 1, address: 300, force: true });
  });
  await page.click('#areas button[data-area="setup"]');
  await subnav('efx');
  await page.waitForFunction(() => document.querySelector('#setupEfx [data-list] li'), { timeout: T(10000) });
  dialogAnswer = { prompt: 'Testkreis' };
  await page.click('#setupEfx [data-new]');
  await page.waitForFunction(() => document.querySelector('#setupEfx [data-name]')?.value === 'Testkreis', { timeout: T(10000) });
  await page.select('#setupEfx select[data-k="algorithm"]', 'Eight');
  await page.waitForFunction(() => document.querySelector('#setupEfx select[data-k="algorithm"]')?.value === 'Eight', { timeout: T(5000) });
  await page.$eval('#setupEfx input[data-k="width"]', (e) => { e.value = '100'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(500);
  const e = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testkreis')).then((f) => window.ldc.api.call('efx.get', { id: f.id })));
  assert.deepStrictEqual([e.algorithm, e.width, e.fixtures.length >= 1], ['Eight', 100, true]);
  // Kollektion aus zwei Szenen
  await subnav('coll');
  await page.waitForFunction(() => document.querySelector('#setupColl [data-list] li'), { timeout: T(10000) });
  dialogAnswer = { prompt: 'Testkollektion' };
  await page.click('#setupColl [data-new]');
  await page.waitForFunction(() => document.querySelector('#setupColl [data-name]')?.value === 'Testkollektion', { timeout: T(10000) });
  dialogAnswer = {};
  for (let i = 0; i < 2; i++) {
    const v = await page.$eval('#setupColl select[data-add]', (s) => s.options[1].value);
    await page.select('#setupColl select[data-add]', v);
    await page.waitForFunction((n) => document.querySelectorAll('#setupColl .cuelist li button[data-rm]').length === n, { timeout: T(5000) }, i + 1);
  }
  await page.click('#setupColl [data-play]');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testkollektion')?.running), { timeout: T(5000), polling: 300 });
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Paletten: Farbe anlegen, ändern, ausprobieren, in einer Szene anwenden', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('pal');
  await page.waitForFunction(() => document.querySelector('#setupPal [data-list] li'), { timeout: T(10000) });
  await page.select('#setupPal [data-newtype]', 'Color');
  dialogAnswer = { prompt: 'Altarblau' };
  await page.click('#setupPal [data-new]');
  await page.waitForFunction(() => document.querySelector('#setupPal [data-name]')?.value === 'Altarblau', { timeout: T(10000) });
  dialogAnswer = {};
  await page.$eval('#setupPal [data-color]', (e) => { e.value = '#0000ff'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('palette.list').then((l) => l.find((p) => p.name === 'Altarblau')?.color === '#0000ff'), { timeout: T(5000), polling: 300 });
  // eigene Farbauswahl statt der des Browsers: Reiter „Regler“ hat R/G/B und Weiß, Amber, UV – UV setzen wird gespeichert
  await clickNow('#setupPal [data-color]');
  await page.waitForSelector('.colorpop:not([hidden]) [data-tab="regler"]', { timeout: T(3000) });
  await clickNow('.colorpop [data-tab="regler"]');
  assert.deepStrictEqual(await page.$$eval('.colorpop [data-rgb], .colorpop [data-ext]', (l) => l.map((e) => e.dataset.rgb ?? e.dataset.ext)), ['0', '1', '2', 'w', 'a', 'uv']);
  await page.$eval('.colorpop [data-ext="uv"]', (r) => { r.value = '200'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('palette.list').then((l) => /c8$/i.test(l.find((p) => p.name === 'Altarblau')?.values?.[0] || '')), { timeout: T(5000), polling: 300 })
    .catch(async () => assert.fail('UV nicht gespeichert: ' + JSON.stringify(await page.evaluate(() => window.ldc.api.call('palette.list').then((l) => l.find((p) => p.name === 'Altarblau'))))));
  await clickNow('.colorpop [data-tab="farben"]');
  await page.keyboard.press('Escape');
  // ausprobieren an der ersten Lampe: übersteuert, dann freigeben
  const opt = await page.$eval('#setupPal [data-prev]', (s) => [...s.options].find((o) => o.value.startsWith('f')).value);
  await page.select('#setupPal [data-prev]', opt);
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.includes('palette-preview')), { timeout: T(5000), polling: 300 });
  await page.click('#setupPal [data-release]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.includes('palette-preview')), { timeout: T(5000), polling: 300 });
  // in einer neuen Szene auf eine RGB-Lampe anwenden
  const rgbFx = await page.evaluate(() => window.ldc.st.show.fixtures.find((f) => f.channels.some((c) => c.role === 'blue') && Number.isInteger(f.qlcId))?.qlcId);
  assert.ok(rgbFx !== undefined, 'RGB-Lampe in der Show');
  await subnav('scenes');
  dialogAnswer = { prompt: 'Palettentest' };
  await clickNow('#scNew');
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Palettentest', { timeout: T(10000) });
  dialogAnswer = {};
  // in einem Schritt (der Editor kann sich nach dem Anlegen noch einmal neu zeichnen)
  await addToScene({ fixtures: [rgbFx] });
  await page.waitForSelector(`.scfx[data-fx="${rgbFx}"] select[data-palfx]`, { timeout: T(5000) });
  const palId = await page.evaluate(() => window.ldc.api.call('palette.list').then((l) => l.find((p) => p.name === 'Altarblau').id));
  await page.select(`.scfx[data-fx="${rgbFx}"] select[data-palfx]`, String(palId));
  const want = await page.evaluate((p, f) => window.ldc.api.call('palette.values', { id: p, fixtures: [f] }), palId, rgbFx);
  assert.ok(want.length >= 3, JSON.stringify(want));
  await page.waitForFunction((w) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Palettentest'))
    .then((s) => window.ldc.api.call('scene.get', { id: s.id })).then((sc) => w.every((v) => sc.values.some((x) => x.fixture === v.fixture && x.channel === v.channel && x.value === v.value))),
  { timeout: T(5000), polling: 300 }, want);
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Zeitpläne: anlegen, Tage und Uhrzeit, Aktion, löschen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('sched');
  await page.waitForFunction(() => /Uhr des Geräts/.test(document.querySelector('#setupSched [data-clock]')?.textContent || ''), { timeout: T(10000) });
  await page.click('#setupSched [data-new]');
  await page.waitForSelector('#setupSched tr[data-i="0"]', { timeout: T(5000) });
  await page.click('#setupSched tr[data-i="0"] button[data-day="6"]');
  await page.$eval('#setupSched tr[data-i="0"] input[data-k="time"]', (e) => { e.value = '18:45'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.select('#setupSched tr[data-i="0"] select[data-k="action"]', 'stopAll');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'schedules' }).then((r) => {
    const s = r.value?.[0]; return s && s.time === '18:45' && s.action === 'stopAll' && s.days.join() === '6,7';
  }), { timeout: T(5000), polling: 300 });
  assert.ok(!(await page.$('#setupSched tr[data-i="0"] select[data-k="function"]')), 'alles aus braucht keine Funktion');
  dialogAnswer = {};
  await page.click('#setupSched tr[data-i="0"] button[data-del]');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'schedules' }).then((r) => (r.value || []).length === 0), { timeout: T(5000), polling: 300 });
  await page.click('#areas button[data-area="play"]');
});

await step('Duplizieren: Szene im Editor und Ablauf im Bereich „Ablauf“', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  await page.waitForSelector('#scList button[data-id]', { timeout: T(5000) });
  const id = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Palettentest').id));
  await clickRetry(`#scList button[data-id="${id}"]`);
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Palettentest', { timeout: T(5000) });
  await menuClick('#scDup');
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Palettentest (Kopie)', { timeout: T(5000) });
  await page.click('#areas button[data-area="cue"]');
  await page.waitForFunction(() => document.querySelector('#cueSel')?.value, { timeout: T(5000) });
  const before = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Chaser').length));
  dialogAnswer = { prompt: 'Ablauf Kopie Test' };
  await menuClick('#cueDup');
  await page.waitForFunction((n) => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Chaser').length === n + 1 && l.some((f) => f.name === 'Ablauf Kopie Test')), { timeout: T(5000), polling: 300 }, before);
  dialogAnswer = {};
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Alle Funktionen: suchen, umbenennen, duplizieren, löschen, im Editor öffnen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('fn');
  await page.waitForFunction(() => document.querySelectorAll('#setupFn tr[data-id]').length > 5, { timeout: T(5000) });
  await page.type('#setupFn [data-q]', 'Palettentest (Kopie)');
  await page.waitForFunction(() => document.querySelectorAll('#setupFn tr[data-id]').length === 1, { timeout: T(3000) });
  const id = Number(await page.$eval('#setupFn tr[data-id]', (tr) => tr.dataset.id));
  await page.$eval('#setupFn tr[data-id] input.name', (e) => { e.value = 'Umbenannt'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.name === 'Umbenannt'), { timeout: T(5000), polling: 300 }, id);
  await page.$eval('#setupFn [data-q]', (e) => { e.value = 'Umbenannt'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelectorAll('#setupFn tr[data-id]').length === 1, { timeout: T(3000) });
  // Ordner setzen, dann über die Ordner-Auswahl filtern
  await page.$eval('#setupFn tr[data-id] input.path', (e) => { e.value = 'Probe'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.path === 'Probe'), { timeout: T(5000), polling: 300 }, id);
  await page.$eval('#setupFn [data-q]', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForSelector('#setupFn [data-folder] option[value="Probe"]', { timeout: T(5000) });
  await page.select('#setupFn [data-folder]', 'Probe');
  await page.waitForFunction(() => document.querySelectorAll('#setupFn tr[data-id]').length === 1, { timeout: T(3000) });
  await page.select('#setupFn [data-folder]', '');
  await page.$eval('#setupFn [data-q]', (e) => { e.value = 'Umbenannt'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelectorAll('#setupFn tr[data-id]').length === 1, { timeout: T(3000) });
  await menuClick('#setupFn tr[data-id] button[data-act="dup"]');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name === 'Umbenannt (Kopie)')), { timeout: T(5000), polling: 300 });
  await page.waitForFunction(() => document.querySelectorAll('#setupFn tr[data-id]').length === 2, { timeout: T(5000) });
  dialogAnswer = {};
  const copyId = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Umbenannt (Kopie)').id));
  await menuClick(`#setupFn tr[data-id="${copyId}"] button[data-act="del"]`);
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.name === 'Umbenannt (Kopie)')), { timeout: T(5000), polling: 300 });
  await page.waitForSelector(`#setupFn tr[data-id="${id}"] button[data-act="edit"]`, { timeout: T(5000) });
  await clickRetry(`#setupFn tr[data-id="${id}"] button[data-act="edit"]`);   // die Liste kann sich nach dem Löschen noch einmal neu zeichnen
  await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden && document.querySelector('#scName')?.value === 'Umbenannt', { timeout: T(5000) });
  await page.click('#areas button[data-area="play"]');
});

await step('Layout-Elemente: Solo-Gruppe, XY-Feld, RGB-Muster, Ablauf, Uhr – wirken in QLC+', async () => {
  const ids = await page.evaluate(() => {
    const st = window.ldc.st, fns = st.show.functions;
    return { scenes: fns.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.id), matrix: fns.find((f) => f.type === 'matrix')?.id,
      chaser: fns.find((f) => f.type === 'chaser')?.id, mover: st.show.fixtures.find((f) => f.channels.some((c) => c.role === 'pan'))?.id };
  });
  assert.ok(ids.scenes.length === 3 && ids.matrix && ids.chaser && ids.mover, JSON.stringify(ids));
  await page.evaluate(async (ids) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyW');
    layouts.push({ id: 'lyW', name: 'Elemente', pages: [{ id: 'pgW', name: 'Elemente', items: [
      { id: 'wSolo', type: 'solo', label: 'Stimmung', fns: ids.scenes, size: 'w' },
      { id: 'wXy', type: 'xy', label: 'Mover', fixtures: [ids.mover], groups: [], size: 'b' },
      { id: 'wMx', type: 'matrix', fn: ids.matrix, size: 'b' },
      { id: 'wCue', type: 'cue', fn: ids.chaser, size: 'b' },
      { id: 'wClk', type: 'clock', mode: 'stopwatch', size: 'w' },
      { id: 'wTmp', type: 'tempo', fns: [ids.matrix], bpm: 100, size: 'w' }] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  }, ids);
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyW'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyW');
  await page.waitForFunction(() => document.querySelectorAll('#pads .widget').length === 6, { timeout: T(5000) });
  const qid = (fid) => page.evaluate((f) => window.ldc.st.show.functions.find((x) => x.id === f).qlcFid, fid);
  // Solo-Gruppe: zweite Szene startet, erste geht aus
  const [s0, s1] = [await qid(ids.scenes[0]), await qid(ids.scenes[1])];
  await clickRetry(`.widget[data-item="wSolo"] [data-solo="${ids.scenes[0]}"]`);
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === i)?.running), { timeout: T(5000), polling: 200 }, s0);
  await clickRetry(`.widget[data-item="wSolo"] [data-solo="${ids.scenes[1]}"]`);
  await page.waitForFunction((a, b) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === b)?.running && !l.find((f) => f.id === a)?.running),
    { timeout: T(5000), polling: 200 }, s0, s1);
  // Solo-Gruppe bearbeiten: geordnete Liste – erste Szene nach unten schieben
  await page.click('#tEdit');
  await page.waitForFunction(() => document.body.classList.contains('editing'), { timeout: T(3000) });
  await page.$eval('.widget[data-item="wSolo"]', (el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })));
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  await page.waitForSelector('#dlgWidget[open] [data-solist] li[data-i="0"] [data-solo-mv="1"]', { timeout: T(3000) });
  await clickNow('#dlgWidget [data-solist] li[data-i="0"] [data-solo-mv="1"]');
  // Übergang: Schnellwahl „2 s“
  await clickNow('#dlgWidget [data-fadepre="2"]');
  assert.strictEqual(await page.$eval('#dlgWidget [data-wf="fade"]', (e) => e.value), '2');
  await clickNow('#dlgWidget button[value="ok"]');
  await page.waitForFunction((s) => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => {
    const it = r.value.find((l) => l.id === 'lyW').pages[0].items.find((x) => x.id === 'wSolo');
    return it.fns[0] === s[1] && it.fns[1] === s[0] && it.fade === 2;
  }), { timeout: T(5000), polling: 300 }, ids.scenes);
  await page.click('#tEdit');
  await page.waitForFunction(() => !document.body.classList.contains('editing'), { timeout: T(3000) });
  await page.waitForFunction(() => /2 s/.test(document.querySelector('.widget[data-item="wSolo"] .wfade')?.textContent || ''), { timeout: T(3000) });
  // Umschalten mit Übergang: neue Szene blendet in 2 s ein, die bisherige gleichzeitig in 2 s aus
  await page.evaluate(() => { const api = window.ldc.api; window.__calls = []; const orig = api.call.bind(api); api.__orig = orig;
    api.call = (m, p) => { if (/^function\.(start|stop)$/.test(m)) window.__calls.push([m, p]); return orig(m, p); }; });
  await clickRetry(`.widget[data-item="wSolo"] [data-solo="${ids.scenes[0]}"]`);
  await page.waitForFunction(() => window.__calls.length >= 2, { timeout: T(3000) });
  const calls = await page.evaluate(() => { window.ldc.api.call = window.ldc.api.__orig; return window.__calls; });
  assert.deepStrictEqual(calls.map(([m, p]) => [m, p.id, p.fadeIn, p.fadeOut]).sort(), [['function.start', s0, 2000, 2000], ['function.stop', s1, undefined, 2000]].sort());
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  // XY-Feld: übersteuert Pan/Tilt, „frei“ gibt frei
  let box = null;
  for (let i = 0; i < 10 && !box; i++) {   // nach dem Bearbeiten-Modus wird neu gezeichnet – auf ein sichtbares Feld warten
    await page.$eval('.widget[data-item="wXy"] .xyarea', (el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
    await sleep(200);
    box = await (await page.$('.widget[data-item="wXy"] .xyarea'))?.boundingBox();
  }
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.2);
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.includes('xy-wXy')), { timeout: T(5000), polling: 200 });
  await clickRetry('.widget[data-item="wXy"] [data-xyrel]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.includes('xy-wXy')), { timeout: T(5000), polling: 200 });
  // RGB-Muster: Farbe wählen setzt Farbe 1 und startet
  const mq = await qid(ids.matrix);
  await clickRetry('.widget[data-item="wMx"] [data-mxcolor="#ff0000"]');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.colors[0] === '#ff0000'), { timeout: T(5000), polling: 200 }, mq);
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => !!l.find((f) => f.id === i)?.running), { timeout: T(5000), polling: 200 }, mq);
  // gewählte Farbe ist markiert
  await page.waitForSelector('.widget[data-item="wMx"] .wsw.sel[data-mxcolor="#ff0000"]', { timeout: T(3000) });
  // eigene Farbe über ＋ (Farbwähler)
  await page.$eval('.widget[data-item="wMx"] [data-mxcustom]', (e) => { e.value = '#12ab34'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.colors[0] === '#12ab34'), { timeout: T(5000), polling: 200 }, mq);
  await page.waitForSelector('.widget[data-item="wMx"] .wsw.own.sel[data-mxcolor="#12ab34"]', { timeout: T(3000) });
  // Muster mit mehreren Farben: Farbe 2 wählen und setzen, Farbe 1 bleibt; Muster ohne wählbare Farben: Hinweis statt Knöpfe
  const algos = await page.evaluate(() => window.ldc.api.call('matrix.algorithms'));
  const multi = algos.find((a) => a.colors >= 2), none = algos.find((a) => a.colors === 0);
  if (multi) {
    await page.select('.widget[data-item="wMx"] [data-mxalgo]', multi.name);
    await page.waitForSelector('.widget[data-item="wMx"] [data-mxslot="1"]', { timeout: T(5000) });
    await page.$eval('.widget[data-item="wMx"] [data-mxslot="1"]', (b) => b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })));
    await page.waitForSelector('.widget[data-item="wMx"] .mxslot.on[data-mxslot="1"]', { timeout: T(3000) });
    await page.$eval('.widget[data-item="wMx"] [data-mxcolor="#0040ff"]', (b) => b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })));
    await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.colors[1] === '#0040ff' && m.colors[0] === '#12ab34'), { timeout: T(5000), polling: 200 }, mq);
  }
  if (none) {
    await page.select('.widget[data-item="wMx"] [data-mxalgo]', none.name);
    await page.waitForSelector('.widget[data-item="wMx"] .mxfixed', { timeout: T(5000) });
    assert.strictEqual(await page.$('.widget[data-item="wMx"] [data-mxcolor]'), null, 'keine Farbknöpfe bei festen Farben');
  }
  // Ablauf: Start schaltet den Chaser an
  const cq = await qid(ids.chaser);
  await clickRetry('.widget[data-item="wCue"] [data-cue="go"]');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running), { timeout: T(5000), polling: 200 }, cq);
  // Stoppuhr läuft
  await clickRetry('.widget[data-item="wClk"] [data-clk="toggle"]');
  await sleep(1300);
  assert.match(await page.$eval('.widget[data-item="wClk"] .wtime', (e) => e.textContent), /^0:0[1-9]$/);
  // Kacheln flackern nicht: Farbe und Tempo ändern bauen die Kacheln nicht neu auf (nur geänderte Teile)
  await page.evaluate(() => { window.__padRebuilds = 0; window.__padObs = new MutationObserver((l) => { for (const m of l) if (m.target.id === 'pads') window.__padRebuilds++; }); window.__padObs.observe(document.querySelector('#pads'), { childList: true }); });
  // Tempo: Faktor „×2“ (getippt bleibt 100, wirksam 200 BPM) → das RGB-Muster schaltet alle 300 ms weiter
  await clickRetry('.widget[data-item="wTmp"] [data-tf="2"]');
  await page.waitForFunction(() => /200 BPM/.test(document.querySelector('.widget[data-item="wTmp"] [data-eff]').textContent), { timeout: T(3000) });
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.duration === 300), { timeout: T(5000), polling: 200 }, mq);
  // der neue Wert bleibt – auch nachdem QLC+ die geänderten Muster meldet und die Show neu geladen wird
  await sleep(2500);
  assert.strictEqual(await page.$eval('.widget[data-item="wTmp"] [data-bpm]', (e) => e.textContent), '100', 'getipptes Tempo bleibt 100');
  assert.ok(await page.$eval('.widget[data-item="wTmp"] [data-tf="2"]', (e) => e.classList.contains('on')), 'Faktor ×2 markiert');
  assert.strictEqual(await page.evaluate(() => { window.__padObs.disconnect(); return window.__padRebuilds; }), 0, 'Kacheln nicht neu aufgebaut (kein Flackern)');
  // gespeichert als Live-Wert (nicht im Layout – sonst überschreiben sich Geräte gegenseitig das Layout)
  assert.strictEqual(await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layoutLive' }).then((r) => r.value?.['wTmp:f'])), 2, 'Faktor als Live-Wert gespeichert');
  // Faktor zurück auf 1× (weitere Schritte erwarten 100 BPM)
  await clickRetry('.widget[data-item="wTmp"] [data-tf="1"]');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.duration === 600), { timeout: T(5000), polling: 200 }, mq);
  assert.strictEqual(await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lyW').pages[0].items.find((x) => x.id === 'wTmp').bpm)), 100, 'Layout unverändert');
  // Tippen: zweimal im Abstand von ~0,5 s ergibt ungefähr 120 BPM
  // (der echte Abstand wird gemessen – auf einem ausgelasteten Rechner dauert ein Klick länger)
  const tapBox = await (await page.$('.widget[data-item="wTmp"] [data-tempo="tap"]')).boundingBox();
  const tx = tapBox.x + tapBox.width / 2, ty = tapBox.y + tapBox.height / 2;
  const tapAt = () => page.evaluate(() => performance.now());
  await page.mouse.click(tx, ty); const t1 = await tapAt(); await sleep(500);
  await page.mouse.click(tx, ty); const t2 = await tapAt();
  const bpm = Number(await page.$eval('.widget[data-item="wTmp"] [data-bpm]', (e) => e.textContent));
  const want = 60000 / (t2 - t1);
  assert.ok(Math.abs(bpm - want) / want < 0.25 && bpm > 40 && bpm < 125, `Tap-BPM ${bpm} (Abstand ${Math.round(t2 - t1)} ms)`);
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
});

await step('Einrichten › Shows: Show anlegen, Eintrag hinzufügen, Zeit ändern, ziehen, abspielen über QLC+', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('show');
  dialogAnswer = { prompt: 'Test-Show' };
  await clickNow('#setupShow [data-new]');   // „Erste Schritte“ verschiebt die Seite beim Laden
  await page.waitForFunction(() => [...document.querySelectorAll('#setupShow [data-sel] option')].some((o) => o.textContent === 'Test-Show' && o.selected), { timeout: T(5000) });
  dialogAnswer = {};
  const sid = await page.evaluate(() => Number(document.querySelector('#setupShow [data-sel]').value));
  await clickRetry('#setupShow [data-additem]');
  await page.waitForSelector('#setupShow .tlitem', { timeout: T(3000) });
  await page.waitForSelector('#setupShow [data-idur]', { timeout: T(3000) });
  await setValRetry('#setupShow [data-idur]', '2', `window.ldc.api.call('show.get', { id: ${sid} }).then((s) => s.tracks[0].items[0]?.duration === 2000)`);
  // Balken um ~1 s nach rechts ziehen (Zoom „mittel“ = 25 px je Sekunde)
  await page.$eval('#setupShow [data-tl]', (e) => e.scrollIntoView({ block: 'center' }));
  const bb = await (await page.$('#setupShow .tlitem')).boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down();   // Mitte (an den Rändern liegen die Griffe für die Länge)
  await page.mouse.move(bb.x + bb.width / 2 + 26, bb.y + bb.height / 2, { steps: 4 }); await page.mouse.up();
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks[0].items[0]?.start === 1000), { timeout: T(5000), polling: 300 }, sid);
  const fid = await page.evaluate((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks[0].items[0].function), sid);
  await page.click('#setupShow [data-play]');
  await page.waitForFunction((f) => window.ldc.api.call('function.get', { id: f }).then((x) => x.running), { timeout: T(5000), polling: 200 }, fid);
  await page.waitForFunction(() => !document.querySelector('#setupShow [data-playhead]').hidden, { timeout: T(3000) });
  await page.click('#setupShow [data-stop]');
  await page.waitForFunction((i) => window.ldc.api.call('function.get', { id: i }).then((x) => !x.running), { timeout: T(5000), polling: 200 }, sid);
  // umbenennen, duplizieren und löschen über die Knöpfe
  dialogAnswer = { prompt: 'Show neu' };
  await clickNow('#setupShow [data-sren]');
  await page.waitForFunction(() => [...document.querySelectorAll('#setupShow [data-sel] option')].some((o) => o.textContent === 'Show neu'), { timeout: T(5000) });
  await clickNow('#setupShow [data-sdup]');
  await page.waitForFunction((i) => { const s = document.querySelector('#setupShow [data-sel]'); return s.options.length >= 2 && Number(s.value) !== i; }, { timeout: T(5000) }, sid);
  const dupId = await page.$eval('#setupShow [data-sel]', (s) => Number(s.value));
  dialogAnswer = { confirm: true };
  await clickNow('#setupShow [data-sdel]');
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.id === i)), { timeout: T(5000), polling: 300 }, dupId);
  dialogAnswer = {};
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sid);
  await page.click('#areas button[data-area="play"]');
});

await step('Show-Editor (S1): Musik mit Wellenform, Tempo schätzen, Marker, Einrasten, Mehrfachauswahl, Kopieren/Einfügen/Löschen, Rückgängig, Abspielen ab Stelle/Pause/Schleife', async () => {
  // kleine WAV-Datei (6 s, Klicks im Takt von 120 BPM) erzeugen und hochladen
  const up = await page.evaluate(async () => {
    const rate = 8000, n = rate * 6, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const str = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const tb = (i % (rate / 2)) / rate; const s = tb < 0.04 ? Math.sin(i * 0.9) * Math.exp(-tb * 60) * 0.9 : (Math.random() - 0.5) * 0.01; v.setInt16(44 + i * 2, Math.round(s * 32000), true); }
    const r = await fetch('/api/v2/media?name=' + encodeURIComponent('S1 Test.wav'), { method: 'POST', body: buf, credentials: 'same-origin' });
    return r.status;
  });
  assert.strictEqual(up, 200, 'WAV hochgeladen');
  await page.click('#areas button[data-area="setup"]');
  await subnav('show');
  dialogAnswer = { prompt: 'S1-Show' };
  await clickNow('#setupShow [data-new]');
  await page.waitForFunction(() => [...document.querySelectorAll('#setupShow [data-sel] option')].some((o) => o.textContent === 'S1-Show' && o.selected), { timeout: T(5000) });
  dialogAnswer = {};
  const sid = await page.evaluate(() => Number(document.querySelector('#setupShow [data-sel]').value));
  const sget = () => page.evaluate((i) => window.ldc.api.call('show.get', { id: i }), sid);
  const extra = (key) => page.evaluate((k, i) => window.ldc.api.call('project.extra.get', { key: k }).then((r) => r.value?.[String(i)] ?? null), key, sid);
  // Musik hinzufügen: eigene Spur, Länge aus der Datei, Wellenform gezeichnet
  await clickRetry('#setupShow [data-addaudio]');
  await page.waitForFunction(() => [...document.querySelectorAll('#setupShow [data-afile] option')].some((o) => o.value === 'S1 Test.wav'), { timeout: T(5000) });
  await page.select('#setupShow [data-afile]', 'S1 Test.wav');
  await clickNow('#setupShow [data-aadd]');
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks.some((t) => t.items.some((x) => x.type === 'Audio' && Math.abs(x.duration - 6000) < 100))), { timeout: T(8000), polling: 300 }, sid);
  await page.waitForFunction(() => { const c = document.querySelector('#setupShow .tlitem.Audio canvas.tlwave[data-drawn]'); if (!c || !c.width) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 0; for (let i = 3; i < d.length; i += 4) a += d[i]; return a > 1000; }, { timeout: T(8000), polling: 200 });
  // Tempo aus der Musik schätzen (Klicks alle 0,5 s = 120 BPM)
  await setVal('#setupShow [data-bpm]', '90');
  await page.waitForFunction((i) => window.ldc.api.call('project.extra.get', { key: 'showGrid' }).then((r) => r.value?.[String(i)]?.bpm === 90), { timeout: T(5000), polling: 300 }, sid);
  await clickNow('#setupShow [data-estimate]');
  await page.waitForFunction((i) => window.ldc.api.call('project.extra.get', { key: 'showGrid' }).then((r) => r.value?.[String(i)]?.bpm !== 90), { timeout: T(8000), polling: 300 }, sid);
  const g = await extra('showGrid');
  assert.ok(Math.abs(g.bpm - 120) < 4 && g.offset < 100, 'geschätzt: ' + JSON.stringify(g));
  await setVal('#setupShow [data-bpm]', '120'); await setVal('#setupShow [data-offset]', '0');
  // Abspielkopf per Klick in die Zeitleiste (rastet auf Schläge: 2,04 s → 2,0 s), Marker dort setzen und umbenennen
  const lane = async () => page.evaluate(() => { document.querySelector('#setupShow [data-tl]').scrollIntoView({ block: 'center' }); const r = document.querySelector('#setupShow .tlmarks').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, px: Number(localStorage.getItem('ldc.show.zoom') || 25) / 1000 }; });
  let L = await lane();
  await page.mouse.click(L.x + 2040 * L.px, L.y);
  await page.waitForFunction(() => /^2\.0 s$/.test(document.querySelector('#setupShow [data-time]').textContent), { timeout: T(3000) });
  await clickNow('#setupShow [data-addmarker]');
  await page.waitForSelector('#setupShow [data-mname]', { timeout: T(3000) });
  await setVal('#setupShow [data-mname]', 'Refrain');
  await page.waitForFunction((i) => window.ldc.api.call('project.extra.get', { key: 'showMarkers' }).then((r) => r.value?.[String(i)]?.[0]?.name === 'Refrain'), { timeout: T(5000), polling: 300 }, sid);
  assert.strictEqual((await extra('showMarkers'))[0].t, 2000, 'Marker bei 2 s');
  assert.ok(await page.$('#setupShow .tlmktick'), 'Marker auch im Lineal');
  // Szene auf eine neue Spur, ziehen: rastet auf den Schlag (≈0,9 s → 1,0 s), ohne Schlag-Raster am Marker (≈1,96 s → 2,0 s)
  await clickNow('#setupShow [data-addtrack]');
  await clickRetry('#setupShow [data-additem]');
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks.length === 2 && s.tracks[1].items.length === 1), { timeout: T(5000), polling: 300 }, sid);
  const dragItem = async (sel, dx) => {
    await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center', inline: 'nearest' }));
    const bb = await (await page.$(sel)).boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2 + dx, bb.y + bb.height / 2, { steps: 5 }); await page.mouse.up();
  };
  L = await lane();
  await dragItem('#setupShow .tltrack[data-t="1"] .tlitem', 900 * L.px);
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks[1].items[0].start === 1000), { timeout: T(5000), polling: 300 }, sid);
  await clickNow('#setupShow [data-snap="beat"]');
  await dragItem('#setupShow .tltrack[data-t="1"] .tlitem', 960 * L.px);
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks[1].items[0].start === 2000), { timeout: T(5000), polling: 300 }, sid);
  await clickNow('#setupShow [data-snap="beat"]');
  // Mehrfachauswahl, Duplizieren (Strg+D), Kopieren/Einfügen am Abspielkopf, Löschen, Rückgängig/Wiederholen
  const count = () => sget().then((s) => s.tracks.reduce((n, t) => n + t.items.length, 0));
  const waitCount = (n) => page.waitForFunction((i, c) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks.reduce((m, t) => m + t.items.length, 0) === c), { timeout: T(5000), polling: 300 }, sid, n);
  await page.click('#setupShow .tltrack[data-t="1"] .tlitem');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyD'); await page.keyboard.up('Control');
  await waitCount(3);
  const s3 = await sget();
  assert.deepStrictEqual(s3.tracks[1].items.map((x) => x.start), [2000, 7000], 'Kopie direkt dahinter');
  // Rahmen aufziehen (Maus auf leerer Spur) wählt beide Szenen
  L = await lane();
  await sleep(300);
  const row = await (await page.$('#setupShow .tltrack[data-t="1"] .tllane')).boundingBox();
  await page.mouse.move(L.x + 14500 * L.px, row.y + row.height / 2); await page.mouse.down();
  await page.mouse.move(L.x + 1500 * L.px, row.y + row.height / 2, { steps: 6 }); await page.mouse.up();
  assert.strictEqual(await page.$$eval('#setupShow .tlitem.sel', (l) => l.length), 2, 'Rahmen wählt 2 Einträge');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyC'); await page.keyboard.up('Control');
  L = await lane();
  await page.mouse.click(L.x + 13000 * L.px, L.y);   // Abspielkopf auf 13 s
  await page.waitForFunction(() => /^13\.0 s$/.test(document.querySelector('#setupShow [data-time]').textContent), { timeout: T(3000) });
  await page.click('#setupShow .tltrack[data-t="1"] .tlname');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyV'); await page.keyboard.up('Control');
  await waitCount(5);
  assert.deepStrictEqual((await sget()).tracks[1].items.map((x) => x.start).sort((a, b) => a - b), [2000, 7000, 13000, 18000], 'eingefügt am Abspielkopf');
  assert.strictEqual(await page.$$eval('#setupShow .tlitem.sel', (l) => l.length), 2, 'Eingefügtes ist gewählt');
  await page.keyboard.press('Delete');
  await waitCount(3);
  await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control');
  await waitCount(5);
  await clickNow('#setupShow [data-redo]');
  await waitCount(3);
  // Ein-/Ausblenden und Farbe je Eintrag (in QLC+ gespeichert)
  await page.click('#setupShow .tltrack[data-t="1"] .tlitem');
  await page.waitForSelector('#setupShow [data-ifi]', { timeout: T(3000) });
  await setVal('#setupShow [data-ifi]', '0.5');
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks[1].items.some((x) => x.fadeIn === 500)), { timeout: T(5000), polling: 300 }, sid);
  // Spur stumm/solo per Knopf im Kopf
  await clickNow('#setupShow .tltrack[data-t="1"] [data-ts]');
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => s.tracks[0].mute && !s.tracks[1].mute), { timeout: T(5000), polling: 300 }, sid);
  await clickNow('#setupShow .tltrack[data-t="1"] [data-ts]');
  await page.waitForFunction((i) => window.ldc.api.call('show.get', { id: i }).then((s) => !s.tracks[0].mute && !s.tracks[1].mute), { timeout: T(5000), polling: 300 }, sid);
  // Abspielen ab Stelle (1 s), Pause (Leertaste), Fortsetzen, Schleife 1–3 s, Stopp
  await page.keyboard.press('Escape');
  L = await lane();
  await page.mouse.click(L.x + 1000 * L.px, L.y);
  await page.waitForFunction(() => /^1\.0 s$/.test(document.querySelector('#setupShow [data-time]').textContent), { timeout: T(3000) });
  const sst = () => page.evaluate((i) => window.ldc.api.call('show.state', { id: i }), sid);
  await page.click('#setupShow [data-play]');
  await page.waitForFunction((i) => window.ldc.api.call('show.state', { id: i }).then((s) => s.running && !s.paused && s.elapsed >= 1000), { timeout: T(5000), polling: 100 }, sid);
  const scene = s3.tracks[1].items[0].function;
  await page.waitForFunction((f) => window.ldc.api.call('function.get', { id: f }).then((x) => x.running), { timeout: T(5000), polling: 100 }, scene);
  await page.focus('#setupShow [data-tl]');
  await page.keyboard.press('Space');
  await page.waitForFunction((i) => window.ldc.api.call('show.state', { id: i }).then((s) => s.paused), { timeout: T(5000), polling: 100 }, sid);
  await page.waitForFunction(() => /Weiter/.test(document.querySelector('#setupShow [data-play]').textContent) || /Resume|▶/.test(document.querySelector('#setupShow [data-play]').textContent), { timeout: T(3000) });
  const p1 = (await sst()).elapsed; await sleep(400);
  assert.strictEqual((await sst()).elapsed, p1, 'Pause hält die Zeit an');
  L = await lane();
  await page.mouse.click(L.x + 1000 * L.px, L.y); await clickNow('#setupShow [data-loopa]');
  await page.mouse.click(L.x + 3000 * L.px, L.y); await clickNow('#setupShow [data-loopb]');
  await clickNow('#setupShow [data-loop]');
  await page.waitForFunction((i) => window.ldc.api.call('show.state', { id: i }).then((s) => s.loop?.from === 1000 && s.loop?.to === 3000), { timeout: T(5000), polling: 100 }, sid);
  assert.ok(await page.$('#setupShow .tlloop.on'), 'Schleife im Lineal');
  await page.keyboard.press('Space');
  await page.waitForFunction((i) => window.ldc.api.call('show.state', { id: i }).then((s) => s.running && !s.paused), { timeout: T(5000), polling: 100 }, sid);
  let maxE = 0, wrapped = false, last = 0;
  for (let i = 0; i < 30; i++) { await sleep(120); const s = await sst(); if (s.elapsed < last - 500) wrapped = true; last = s.elapsed; maxE = Math.max(maxE, s.elapsed); }
  assert.ok(wrapped && maxE <= 3000, `Schleife 1–3 s (max ${maxE})`);
  await clickNow('#setupShow [data-loop]');
  await clickNow('#setupShow [data-stop]');
  await page.waitForFunction((i) => window.ldc.api.call('show.state', { id: i }).then((s) => !s.running && !s.loop), { timeout: T(5000), polling: 100 }, sid);
  // aufräumen
  const audioFn = (await sget()).tracks[0].items[0].function;
  await page.evaluate(async (ids) => { for (const id of ids) await window.ldc.api.call('function.delete', { id }); await window.ldc.api.call('media.delete', { name: 'S1 Test.wav' }); }, [sid, audioFn]);
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Skripte: anlegen, Befehle per Knopf einfügen, Fehler anzeigen, ausführen in QLC+', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('script');
  dialogAnswer = { prompt: 'Test-Skript' };
  await clickNow('#setupScript [data-new]');
  await page.waitForFunction(() => [...document.querySelectorAll('#setupScript [data-sel] option')].some((o) => o.textContent === 'Test-Skript' && o.selected), { timeout: T(5000) });
  dialogAnswer = {};
  const fid = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.type === 'Scene').id));
  await page.select('#setupScript [data-fn]', String(fid));
  await page.click('#setupScript [data-ins="start"]');
  await setVal('#setupScript [data-sec]', '0.5');
  await page.click('#setupScript [data-ins="wait"]');
  await page.click('#setupScript [data-ins="stop"]');
  assert.match(await page.$eval('#setupScript [data-text]', (e) => e.value), /Engine\.startFunction\(\d+\);[\s\S]*Engine\.waitTime\(500\);[\s\S]*Engine\.stopFunction/);
  // ausführen speichert vorher
  await page.click('#setupScript [data-run]');
  await page.waitForFunction((f) => window.ldc.api.call('function.get', { id: f }).then((x) => x.running), { timeout: T(5000), polling: 100 }, fid);
  await page.waitForFunction((f) => window.ldc.api.call('function.get', { id: f }).then((x) => !x.running), { timeout: T(5000), polling: 200 }, fid);
  // Syntaxfehler wird angezeigt
  await page.$eval('#setupScript [data-text]', (e) => { e.value = 'Engine.startFunction(1'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#setupScript [data-save]');
  await page.waitForFunction(() => /⚠/.test(document.querySelector('#setupScript [data-err]').textContent), { timeout: T(5000) });
  const sid = await page.evaluate(() => Number(document.querySelector('#setupScript [data-sel]').value));
  // umbenennen und löschen über die Knöpfe
  dialogAnswer = { prompt: 'Test-Skript neu' };
  await clickNow('#setupScript [data-rename]');
  await page.waitForFunction(() => [...document.querySelectorAll('#setupScript [data-sel] option')].some((o) => o.textContent === 'Test-Skript neu'), { timeout: T(5000) });
  dialogAnswer = { confirm: true };
  await clickNow('#setupScript [data-del]');
  await page.waitForFunction((i) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.id === i)), { timeout: T(5000), polling: 200 }, sid);
  dialogAnswer = {};
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Gerätetypen: suchen, ansehen, als eigenes Gerät kopieren, Kanal ziehen, Modus duplizieren, speichern, löschen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('types');
  await openDevType('Generic RGBW', 'Generic RGBW', 'RGBW$');
  dialogAnswer = { prompt: 'RGBW Testkopie' };
  await clickNow('#setupTypes [data-copy]');
  await page.waitForFunction(() => document.querySelector('#setupTypes .dthead h3')?.textContent === 'RGBW Testkopie' && document.querySelector('#setupTypes .dthandle'), { timeout: T(8000) });
  dialogAnswer = {};
  const names = () => page.$$eval('#setupTypes .dtmode[data-mode="0"] [data-rname]', (l) => l.map((i) => i.value));
  const before = await names();
  assert.ok(before.length >= 2, JSON.stringify(before));
  // zweiten Kanal am Griff nach oben ziehen
  for (let k = 0; ; k++) {   /* gedrosselte CPU: die Zeilen können nach dem Kopieren noch einmal neu gezeichnet werden – Ziehen dann wiederholen */
    await page.$eval('#setupTypes .dtmode[data-mode="0"] tr[data-row="1"] .dthandle', (e) => e.scrollIntoView({ block: 'center' }));
    const h = await (await page.$('#setupTypes .dtmode[data-mode="0"] tr[data-row="1"] .dthandle')).boundingBox();
    const r0 = await (await page.$('#setupTypes .dtmode[data-mode="0"] tr[data-row="0"]')).boundingBox();
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2, r0.y + 4, { steps: 6 }); await page.mouse.up();
    const ok = await page.waitForFunction((b) => { const l = [...document.querySelectorAll('#setupTypes .dtmode[data-mode="0"] [data-rname]')].map((i) => i.value); return l[0] === b[1] && l[1] === b[0]; }, { timeout: T(3000) }, before).then(() => true).catch(() => false);
    if (ok) break;
    if (k >= 2) assert.fail('Kanal ließ sich nicht verschieben');
  }
  // Modus duplizieren, speichern
  await clickNow('#setupTypes [data-mdup="0"]');
  await page.waitForSelector('#setupTypes [data-save]:not([disabled])', { timeout: T(3000) });
  await clickNow('#setupTypes [data-save]');
  await page.waitForFunction(() => window.ldc.api.call('library.modes', { manufacturer: 'Generic', model: 'RGBW Testkopie' }).then((m) => m.modes.length >= 2).catch(() => false), { timeout: T(8000), polling: 300 });
  const xml = await page.evaluate(() => window.ldc.api.call('library.definition.get', { manufacturer: 'Generic', model: 'RGBW Testkopie' }).then((r) => r.xml));
  const first = /<Mode[^>]*>\s*<Channel Number="0">([^<]+)<\/Channel>/.exec(xml)?.[1];
  assert.strictEqual(first, before[1], 'gespeicherte Reihenfolge');
  // Export: ein Gerätetyp als .qxf, alle eigenen als ZIP (Downloads abfangen)
  await page.evaluate(() => {
    window.__dl = []; window.__origURL = URL.createObjectURL; window.__origClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (b) => { window.__dl.push({ blob: b }); return 'blob:test'; };
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl[window.__dl.length - 1].name = this.download; };
  });
  await page.waitForSelector('#setupTypes [data-export]', { timeout: T(8000) });
  await clickNow('#setupTypes [data-export]');
  await page.waitForFunction(() => window.__dl.length === 1 && window.__dl[0].name, { timeout: T(3000) });
  const one = await page.evaluate(async () => ({ name: window.__dl[0].name, text: await window.__dl[0].blob.text() }));
  assert.strictEqual(one.name, 'Generic-RGBW Testkopie.qxf');
  assert.match(one.text, /<Model>RGBW Testkopie<\/Model>/);
  await clickNow('#setupTypes [data-expall]');
  await page.waitForFunction(() => window.__dl.length === 2 && window.__dl[1].name, { timeout: T(8000) });
  const zipNames = await page.evaluate(async () => {
    const { readZip } = await import(new URL('js/zip.js', location.href).href);
    return (await readZip(await window.__dl[1].blob.arrayBuffer())).map((f) => f.name);
  });
  assert.ok(zipNames.includes('Generic-RGBW Testkopie.qxf') && zipNames.every((n) => n.endsWith('.qxf')), 'ZIP: ' + zipNames);
  await page.evaluate(() => { URL.createObjectURL = window.__origURL; HTMLAnchorElement.prototype.click = window.__origClick; });
  // löschen (keine Lampe benutzt das Gerät)
  dialogAnswer = { confirm: true };
  await page.waitForSelector('#setupTypes [data-deldef]', { timeout: T(5000) });
  await clickNow('#setupTypes [data-deldef]');
  await page.waitForFunction(() => window.ldc.api.call('library.search', { q: 'RGBW Testkopie' }).then((r) => r.items.length === 0), { timeout: T(5000), polling: 300 });
  dialogAnswer = {};
  // Import: die exportierte .qxf wieder einlesen → Gerätetyp ist wieder da (nur eigene)
  const { writeFileSync } = await import('node:fs');
  writeFileSync('/tmp/ldc-import-test.qxf', one.text);
  await clickNow('#setupTypes [data-impdef]');   // Fenster „Lampentyp hochladen“ mit Ablagefeld
  await page.waitForSelector('#dlgImpDef[open] [data-drop] [data-pick-file]', { timeout: T(3000) });
  await (await page.$('#setupTypes [data-impfile]')).uploadFile('/tmp/ldc-import-test.qxf');
  await page.waitForFunction(() => window.ldc.api.call('library.search', { q: 'RGBW Testkopie', user: true }).then((r) => r.items.length === 1), { timeout: T(8000), polling: 300 });
  await page.waitForFunction(() => /RGBW Testkopie – übernommen/.test(document.querySelector('#dlgImpDef [data-res]')?.textContent || ''), { timeout: T(5000) });
  // nochmal, diesmal per Ziehen auf das Ablagefeld: schon vorhanden → bleibt unverändert, Hinweis
  await page.evaluate((text) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], 'Generic-RGBW Testkopie.qxf', { type: 'application/xml' }));
    document.querySelector('#dlgImpDef [data-drop]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, one.text);
  await page.waitForFunction(() => /gibt es schon/.test(document.querySelector('#dlgImpDef [data-res]')?.textContent || ''), { timeout: T(8000), polling: 200 });
  // Avolites (.d4): wird auf dem Server umgewandelt; Hinweis auf die Open Fixture Library im Fenster
  assert.ok(await page.$('#dlgImpDef a[href="https://open-fixture-library.org"]'), 'Link zur Open Fixture Library');
  const d4 = fs.readFileSync(new URL('./fixtures/LightDeck-Test-Spot.d4', import.meta.url), 'utf8');
  await page.evaluate((text) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], 'LightDeck-Test-Spot.d4', { type: 'application/xml' }));
    document.querySelector('#dlgImpDef [data-drop]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, d4);
  await page.waitForFunction(() => /D4 Test Spot – übernommen/.test(document.querySelector('#dlgImpDef [data-res]')?.textContent || ''), { timeout: T(8000), polling: 200 });
  await page.evaluate(() => window.ldc.api.call('library.definition.delete', { manufacturer: 'LightDeck Test', model: 'D4 Test Spot' }));
  await clickNow('#dlgImpDef [data-close-imp]');
  await page.waitForFunction(() => !document.querySelector('#dlgImpDef').open, { timeout: T(3000) });
  await page.evaluate(() => window.ldc.api.call('library.definition.delete', { manufacturer: 'Generic', model: 'RGBW Testkopie' }));
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Gerätetypen: Bereiche eines Kanals und technische Daten ändern, speichern, im 3D-Modell übernommen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('types');
  await openDevType('Generic RGBW', 'Generic RGBW', 'RGBW$');   // die Liste wird nach dem Suchen neu gezeichnet – Klick wird wiederholt
  // Standard-Gerät: Bereiche und technische Daten nur ansehen
  assert.ok(await page.$('#setupTypes details.dtcap'), 'Kanäle und Bereiche sichtbar');
  // (im Testaufbau liegt Generic RGBW auch als eigenes Gerät vor – dann ist es änderbar)
  if (/Standard-Gerät/.test(await page.$eval('#setupTypes .dthead', (e) => e.textContent))) assert.strictEqual(await page.$('#setupTypes [data-capsplit], #setupTypes [data-phys]'), null, 'Standard-Gerät nicht änderbar');
  dialogAnswer = { prompt: 'RGBW Bereiche Test' };
  await clickNow('#setupTypes [data-copy]');
  await page.waitForFunction(() => document.querySelector('#setupTypes .dthead h3')?.textContent === 'RGBW Bereiche Test' && document.querySelector('#setupTypes [data-phys]'), { timeout: T(8000) });
  dialogAnswer = {};
  // neuer Kanal „Farbrad“ (eigene Bereiche) im ersten Modus
  await setVal('#setupTypes [data-addsel="0"]', 'group:Colour');
  const ci = await page.waitForFunction(() => [...document.querySelectorAll('#setupTypes details.dtcap')].find((d) => /Farbrad/.test(d.querySelector('summary').textContent))?.dataset.ci, { timeout: T(3000) }).then((h) => h.jsonValue());
  const cap = (x) => `#setupTypes details.dtcap[data-ci="${ci}"] ${x}`;
  await page.$eval(`#setupTypes details.dtcap[data-ci="${ci}"]`, (d) => { d.open = true; });
  // gleichmäßig in 4 Bereiche aufteilen
  await setVal(cap('[data-capn]'), '4');
  await clickNow(cap('[data-capsplit]'));
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 4, { timeout: T(3000) }, cap('[data-cmin]'));
  assert.deepStrictEqual(await page.$$eval(cap('[data-cmin]'), (l) => l.map((i) => i.value)), ['0', '64', '128', '192']);
  assert.ok(await page.$eval(`#setupTypes details.dtcap[data-ci="${ci}"]`, (d) => d.open), 'bleibt aufgeklappt');
  // Überschneidung wird gemeldet
  await setVal(cap('[data-cmax="0"]'), '70');
  await page.waitForFunction((s) => /überschneiden/.test(document.querySelector(s).textContent), { timeout: T(3000) }, cap('[data-caperrtext]'));
  await setVal(cap('[data-cmax="0"]'), '63');
  await page.waitForFunction((s) => document.querySelector(s).textContent === '', { timeout: T(3000) }, cap('[data-caperrtext]'));
  // Bereich 2: Name und Art „Farbe (Makro)“ mit Farbe
  await setVal(cap('[data-cname="1"]'), 'Rot');
  await setVal(cap('[data-ckind="1"]'), 'ColorMacro');
  await page.waitForSelector(cap('[data-ccol="1"]'), { timeout: T(3000) });
  await setVal(cap('[data-ccol="1"]'), '#ff0000');
  // Bereich 4 löschen, einen neuen anhängen (füllt die Lücke 192–255)
  await clickNow(cap('[data-cdel="3"]'));
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 3, { timeout: T(3000) }, cap('[data-cmin]'));
  await clickNow(cap('[data-capadd]'));
  await page.waitForFunction((s) => [...document.querySelectorAll(s)].map((i) => i.value).join() === '0,64,128,192', { timeout: T(3000) }, cap('[data-cmin]'));
  // technische Daten: Abstrahlwinkel max 33°, Pan max 400°, Breite 300 mm
  const physIdx = (label) => page.$$eval('#setupTypes .dtphysgrid label', (l, x) => l.findIndex((e) => e.textContent.includes(x)), label);
  await setVal(`#setupTypes [data-phys="${await physIdx('Abstrahlwinkel max')}"]`, '33');
  await setVal(`#setupTypes [data-phys="${await physIdx('Pan max')}"]`, '400');
  await setVal(`#setupTypes [data-phys="${await physIdx('Breite')}"]`, '300');
  await page.waitForSelector('#setupTypes [data-save]:not([disabled])', { timeout: T(3000) });
  await clickNow('#setupTypes [data-save]');
  // gespeicherte Definition prüfen (XML aus der Bibliothek)
  const res = await page.waitForFunction(() => window.ldc.api.call('library.definition.get', { manufacturer: 'Generic', model: 'RGBW Bereiche Test' }).then((r) => {
    const doc = new DOMParser().parseFromString(r.xml, 'application/xml');
    const kids = (el, tag) => [...el.children].filter((c) => c.localName === tag);
    const ch = kids(doc.documentElement, 'Channel').find((c) => c.getAttribute('Name') === 'Farbrad');
    if (!ch || kids(ch, 'Capability').length !== 4) return false;
    const gp = kids(doc.documentElement, 'Physical')[0];
    const mp = kids(doc.documentElement, 'Mode').map((m) => kids(m, 'Physical')[0]).filter(Boolean);
    return { caps: kids(ch, 'Capability').map((c) => [c.getAttribute('Min'), c.getAttribute('Max'), c.getAttribute('Preset') || '', c.getAttribute('Res1') || '', c.textContent.trim()]),
      lens: kids(gp, 'Lens')[0].getAttribute('DegreesMax'), pan: kids(gp, 'Focus')[0].getAttribute('PanMax'), width: kids(gp, 'Dimensions')[0].getAttribute('Width'),
      modesLens: mp.map((p) => kids(p, 'Lens')[0].getAttribute('DegreesMax')), xml: r.xml };
  }).catch(() => false), { timeout: T(8000), polling: 300 }).then((h) => h.jsonValue());
  assert.deepStrictEqual(res.caps.map((c) => c.slice(0, 2)), [['0', '63'], ['64', '127'], ['128', '191'], ['192', '255']]);
  assert.deepStrictEqual(res.caps[1].slice(2), ['ColorMacro', '#ff0000', 'Rot']);
  assert.strictEqual(res.lens, '33'); assert.strictEqual(res.pan, '400'); assert.strictEqual(res.width, '300');
  assert.ok(res.modesLens.length && res.modesLens.every((v) => v === '33'), 'auch in Modi mit eigenen Angaben: ' + res.modesLens);
  assert.match(res.xml, /<Manufacturer>Generic<\/Manufacturer>/, 'Rest unverändert');
  // 3D: Import der Definition liefert Lichtkegel, Pan-Bereich und Größe
  const fx = await page.evaluate(async (xml) => {
    const { parseQxf } = await import(new URL('sim/qxf.js', location.href).href);
    const f = parseQxf(xml).build(0);
    return { beamAngle: f.beamAngle, panRange: f.panRange, bodySize: f.bodySize, caps: f.channels.find((c) => c.name === 'Farbrad')?.caps?.length };
  }, res.xml);
  assert.strictEqual(fx.beamAngle, 33); assert.strictEqual(fx.panRange, 400); assert.ok(fx.bodySize > 0.2 && fx.bodySize < 0.5, 'Größe ' + fx.bodySize);
  assert.strictEqual(fx.caps, 4);
  // nach dem Speichern wieder geladen: Werte stehen im Formular, Bereiche wie gespeichert
  await page.waitForFunction((i) => document.querySelector(`#setupTypes [data-phys="${i}"]`)?.value === '33', { timeout: T(10000) }, await physIdx('Abstrahlwinkel max'));
  await page.evaluate(() => window.ldc.api.call('library.definition.delete', { manufacturer: 'Generic', model: 'RGBW Bereiche Test' }));
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Audio & Video: Datei hochladen (wird Funktion), abspielen in QLC+, löschen', async () => {
  const fs = await import('node:fs'); const os = await import('node:os');
  const n = 8000, wav = Buffer.alloc(44 + n);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(n, 40); wav.fill(128, 44);
  const file = os.tmpdir() + '/Glocken-Test.wav'; fs.writeFileSync(file, wav);
  await page.click('#areas button[data-area="setup"]');
  await subnav('media');
  await (await page.$('#setupMedia [data-file]')).uploadFile(file);
  await page.waitForSelector('#setupMedia tr[data-name="Glocken-Test.wav"] [data-play]', { timeout: T(8000) });
  const fid = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.type === 'Audio' && f.name === 'Glocken-Test')?.id));
  assert.ok(Number.isInteger(fid), 'Audio-Funktion angelegt');
  dialogAnswer = { confirm: true };
  await clickNow('#setupMedia tr[data-name="Glocken-Test.wav"] [data-del]');
  await page.waitForFunction(() => window.ldc.api.call('media.list').then((m) => m.files.length === 0), { timeout: T(5000), polling: 300 });
  dialogAnswer = {};
  assert.ok(!(await page.evaluate((i) => window.ldc.api.call('function.list').then((l) => l.some((f) => f.id === i)), fid)), 'Funktion mit gelöscht');
  // Licht nach Musik: Regel anlegen, Pegel vorgeben (wie vom Mikrofon) → Funktion an, Pegelanzeige bewegt sich
  await clickNow('#audioTrig [data-add]');
  await page.waitForSelector('#audioTrig tr[data-i="0"] select[data-k="function"]', { timeout: T(5000) });
  const tf = await page.$eval('#audioTrig tr[data-i="0"] select[data-k="function"]', (s) => Number(s.value));
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'audioTriggers' }).then((r) => r.value?.enabled && r.value.bars.length === 1), { timeout: T(5000), polling: 300 });
  await page.evaluate(() => window.ldc.api.call('audio.trigger.simulate', { levels: [100, 230, 0, 0, 0] }));
  await page.waitForFunction((f) => window.ldc.api.call('function.get', { id: f }).then((x) => x.running), { timeout: T(5000), polling: 200 }, tf);
  await page.waitForFunction(() => parseFloat(document.querySelector('#audioTrig [data-m="1"]').style.height) > 80, { timeout: T(3000) });
  await clickNow('#audioTrig tr[data-i="0"] [data-del]');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'audioTriggers' }).then((r) => r.value?.bars.length === 0), { timeout: T(5000), polling: 300 });
  await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'audioTriggers', value: null }).then(() => window.ldc.api.call('function.stopAll')));
  await page.click('#areas button[data-area="play"]');
});

await step('Layout: Kontextmenü (Rechtsklick), Taste zuweisen und drücken, Blackout-/Alles-aus-Knopf, Master und Submaster', async () => {
  const ids = await page.evaluate(() => window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 2).map((f) => f.id));
  await page.evaluate(async (ids) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyK');
    layouts.push({ id: 'lyK', name: 'Tasten', pages: [{ id: 'pgK', name: 'Tasten', items: [
      { id: 'kFn', type: 'fn', fn: ids[0], size: 's', action: 'toggle' },
      { id: 'kFn2', type: 'fn', fn: ids[1], size: 's', action: 'toggle' },
      { id: 'kBo', type: 'action', mode: 'blackout' }, { id: 'kAll', type: 'action', mode: 'stopall' },
      { id: 'kGm', type: 'master' }, { id: 'kSub', type: 'submaster', value: 100 }] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  }, ids);
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyK'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyK');
  await page.waitForSelector('.pad[data-item="kFn"]', { timeout: T(5000) });
  const q0 = await page.evaluate((i) => window.ldc.st.show.functions.find((f) => f.id === i).qlcFid, ids[0]);
  // Rechtsklick → Kontextmenü → Taste zuweisen (Prompt) → Taste drücken schaltet die Szene in QLC+
  await rightClickRetry('.pad[data-item="kFn"]');
  await page.waitForSelector('#ctxMenu:not([hidden]) button[data-ctx="key"]', { timeout: T(3000) });
  assert.ok(await page.$('#ctxMenu button[data-ctx="edit"]'), 'Bearbeiten im Menü');
  dialogAnswer = { prompt: 'k' };
  await clickNow('#ctxMenu button[data-ctx="key"]');
  await page.waitForSelector('.pad[data-item="kFn"] kbd.padkey', { timeout: T(5000) });
  dialogAnswer = {};
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lyK')?.keys?.kFn === 'k'), { timeout: T(5000), polling: 300 });
  for (let k = 0; ; k++) {   /* gedrosselte CPU: die Taste kann vor dem Neuzeichnen der Kacheln ankommen – nur nachdrücken, solange die Szene aus ist */
    await page.keyboard.press('k');
    const on = await page.waitForFunction((q) => window.ldc.api.call('function.get', { id: q }).then((x) => x.running), { timeout: T(5000), polling: 200 }, q0).then(() => true).catch(() => false);
    if (on) break;
    if (k >= 2) assert.fail('Taste „k“ schaltet die Szene nicht');
  }
  // Kontextmenü › Bearbeiten öffnet den Dialog des Elements
  await rightClickRetry('.pad[data-item="kFn"]');
  await clickNow('#ctxMenu button[data-ctx="edit"]');
  await page.waitForSelector('#dlgItem[open]', { timeout: T(3000) });
  // Absprung-Chip unter der Funktion (Redesign R3): „Szene „…“ ↗“ zeigt auf die Funktion des Elements
  const chip = await page.$eval('#itFnJump', (b) => ({ hidden: b.hidden, go: JSON.parse(b.dataset.jump || 'null'), txt: b.textContent }));
  assert.ok(!chip.hidden && chip.go?.fn === q0 && chip.txt.includes('↗'), 'Chip zur Funktion: ' + JSON.stringify(chip));
  await clickNow('#dlgItem button[value="cancel"]');
  // Escape schließt das Menü
  await rightClickRetry('.pad[data-item="kFn2"]');
  await page.waitForSelector('#ctxMenu:not([hidden])', { timeout: T(3000) });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#ctxMenu').hidden, { timeout: T(3000) });
  // Submaster dimmt die Funktionen dieser Seite, Master den Grand Master
  await page.$eval('.widget[data-item="kSub"] [data-wslider]', (r) => { r.value = '40'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction((q) => window.ldc.api.call('function.get', { id: q }).then((x) => Math.abs(x.intensity - 0.4) < 0.01), { timeout: T(5000), polling: 200 }, q0);
  await page.$eval('.widget[data-item="kSub"] [data-wslider]', (r) => { r.value = '100'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('.widget[data-item="kGm"] [data-wslider]', (r) => { r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => Math.abs(e.grandMaster - 128) <= 1), { timeout: T(5000), polling: 200 });
  await page.$eval('.widget[data-item="kGm"] [data-wslider]', (r) => { r.value = '100'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.grandMaster === 255), { timeout: T(5000), polling: 200 });
  // Blackout-Knopf und Alles aus im Layout
  await clickRetry('.widget[data-item="kBo"]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.blackout), { timeout: T(5000), polling: 200 });
  await clickRetry('.widget[data-item="kBo"]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.blackout), { timeout: T(5000), polling: 200 });
  await clickRetry('.widget[data-item="kAll"]');
  await page.waitForFunction((q) => window.ldc.api.call('function.get', { id: q }).then((x) => !x.running), { timeout: T(5000), polling: 200 }, q0);
  // Anordnen per Ziehen im Bearbeiten-Modus: „Blackout“ vor die erste Szene ziehen
  await page.click('#tEdit');
  await page.waitForFunction(() => document.body.classList.contains('editing'), { timeout: T(3000) });
  for (let k = 0; ; k++) {   /* Ziehen mit frisch gemessenen Positionen; ging es ins Leere (Seite zeichnete neu), noch einmal */
    const from = await (await page.$('.pad[data-item="kBo"]')).boundingBox();
    const to = await (await page.$('.pad[data-item="kFn"]')).boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
    await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 8 }); await page.mouse.up();
    const ok = await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lyK').pages[0].items[0].id === 'kBo'), { timeout: T(5000), polling: 300 }).then(() => true).catch(() => false);
    if (ok) break;
    if (k >= 2) assert.fail('Blackout-Knopf ließ sich nicht nach vorn ziehen');
    if (await page.$('#dlgItem[open]')) await clickNow('#dlgItem button[value="cancel"]');
  }
  // Seiten-Einstellungen: „nur eine an“ und Überblenden 0,5 s
  await page.$eval('#pgSolo', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.select('#pgFade', '500');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => { const o = r.value.find((l) => l.id === 'lyK').pageOpts?.pgK; return o?.solo === true && o.fade === 500; }), { timeout: T(5000), polling: 300 });
  // „neue Szenen hierher“: neue Szene (per API, wie von einem anderen Gerät) erscheint als Kachel auf dieser Seite
  await page.$eval('#pgAuto', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lyK').autoScenes === 'pgK'), { timeout: T(5000), polling: 300 });
  const autoSc = await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Auto-Kachel', values: [] }));
  await page.waitForFunction((id) => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => JSON.stringify(r.value.find((l) => l.id === 'lyK').pages[0].items).includes('"fn' + id + '"')), { timeout: T(5000), polling: 300 }, autoSc.id);
  await page.waitForFunction((n) => [...document.querySelectorAll('#pads .pad')].some((p) => p.textContent.includes(n)), { timeout: T(5000) }, 'Auto-Kachel');

  await page.$eval('#pgAuto', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => !r.value.find((l) => l.id === 'lyK').autoScenes), { timeout: T(5000), polling: 300 });
  await page.evaluate(async (id) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    for (const l of r.value) for (const p of l.pages) p.items = p.items.filter((it) => it.fn !== 'fn' + id);
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: r.value });
    await window.ldc.api.call('function.delete', { id });
  }, autoSc.id);
  // Größe am Griff ziehen: Blackout-Knopf größer → gespeichert, Schrift wächst mit
  const fs0 = await page.$eval('.pad[data-item="kBo"] b', (b) => parseFloat(getComputedStyle(b).fontSize));
  for (let k = 0; ; k++) {
    await page.$eval('.pad[data-item="kBo"]', (el) => el.scrollIntoView({ block: 'center' })); await sleep(200);
    const rz = await (await page.$('.pad[data-item="kBo"] .rsz')).boundingBox();
    await page.mouse.move(rz.x + rz.width / 2, rz.y + rz.height / 2); await page.mouse.down();
    await page.mouse.move(rz.x + 200, rz.y + 180, { steps: 8 }); await page.mouse.up();
    const ok = await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => { const sp = r.value.find((l) => l.id === 'lyK').spans?.kBo; return sp && sp[0] >= 4 && sp[1] >= 6; }), { timeout: T(5000), polling: 300 }).then(() => true).catch(() => false);
    if (ok) break;
    if (k >= 2) assert.fail('Größe ließ sich nicht ziehen');
    if (await page.$('#dlgItem[open]')) await clickNow('#dlgItem button[value="cancel"]');
  }
  await page.waitForSelector('.pad[data-item="kBo"] b', { timeout: T(3000) });
  const fs1 = await page.$eval('.pad[data-item="kBo"] b', (b) => parseFloat(getComputedStyle(b).fontSize));
  assert.ok(fs1 > fs0 + 4, `Schrift wächst mit (${fs0} → ${fs1} px)`);
  // Kontextmenü: Größe zurücksetzen
  await rightClickRetry('.pad[data-item="kBo"]');
  await clickNow('#ctxMenu button[data-ctx="unspan"]');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => !r.value.find((l) => l.id === 'lyK').spans?.kBo), { timeout: T(5000), polling: 300 });
  // einfaches Antippen öffnet weiterhin den Dialog
  await page.click('.pad[data-item="kFn2"]');
  await page.waitForSelector('#dlgItem[open]', { timeout: T(3000) });
  await clickNow('#dlgItem button[value="cancel"]');
  await page.click('#tEdit');
  await page.waitForFunction(() => !document.body.classList.contains('editing'), { timeout: T(3000) });
  // „nur eine an“: zweite Szene einschalten → die erste geht aus
  const q1 = await page.evaluate((i) => window.ldc.st.show.functions.find((f) => f.id === i).qlcFid, ids[1]);
  await clickRetry('.pad[data-item="kFn"]');
  await page.waitForFunction((q) => window.ldc.api.call('function.get', { id: q }).then((x) => x.running), { timeout: T(5000), polling: 200 }, q0);
  await clickRetry('.pad[data-item="kFn2"]');
  await page.waitForFunction((a, b) => Promise.all([a, b].map((q) => window.ldc.api.call('function.get', { id: q }))).then(([x, y]) => !x.running && y.running), { timeout: T(6000), polling: 200 }, q0, q1);
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  // Taste bleibt im gespeicherten Layout (auch nachdem Submaster & Co. das Layout erneut gespeichert haben)
  await sleep(2000);
  assert.strictEqual(await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => JSON.stringify(r.value.find((l) => l.id === 'lyK').keys))), '{"kFn":"k"}');
  // „ungespeichert“ ist ein Knopf: speichert direkt
  await page.waitForSelector('#unsaved:not([hidden])', { timeout: T(5000) });
  await clickNow('#unsaved');
  await page.waitForFunction(() => document.querySelector('#unsaved').hidden || document.querySelector('#dlgProjects').open, { timeout: T(5000) });
  if (await page.$eval('#dlgProjects', (d) => d.open)) await clickNow('#dlgProjects button[value="cancel"]');
  await page.select('#layoutSel', 'auto');
});

await step('Touch: kurz tippen schaltet beim Loslassen, lange drücken öffnet nur das Menü', async () => {
  await page.click('#areas button[data-area="play"]');
  await page.select('#layoutSel', 'auto').catch(() => {});
  await page.waitForSelector('.pad.scene[data-id]', { timeout: T(5000) });
  const fid = await page.$eval('.pad.scene[data-id]', (el) => el.dataset.id);
  const q = await page.evaluate((i) => window.ldc.st.show.functions.find((f) => f.id === i).qlcFid, fid);
  const touch = (type) => page.$eval(`.pad.scene[data-id="${fid}"]`, (el, t) => {
    const r = el.getBoundingClientRect();
    (t === 'pointerdown' ? el : window).dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', button: 0, clientX: r.left + 20, clientY: r.top + 20 }));
  }, type);
  await page.evaluate(() => window.ldc.api.call('function.stopAll')); await sleep(300);
  // lange drücken: Menü, Licht bleibt aus
  await touch('pointerdown'); await sleep(800);
  await page.waitForSelector('#ctxMenu:not([hidden])', { timeout: T(2000) });
  await touch('pointerup'); await sleep(400);
  assert.strictEqual(await page.evaluate((i) => window.ldc.api.call('function.get', { id: i }).then((x) => x.running), q), false, 'lange drücken schaltet nicht');
  await page.keyboard.press('Escape');
  // kurz tippen: schaltet
  for (let k = 0; ; k++) {   /* gedrosselte CPU: kommt das Loslassen erst nach der Lange-drücken-Zeit an, gilt es als langes Drücken – noch einmal tippen */
    await page.waitForFunction(() => document.querySelector('#ctxMenu').hidden, { timeout: T(3000) }).catch(() => {});
    await touch('pointerdown'); await sleep(120); await touch('pointerup');
    const on = await page.waitForFunction((i) => window.ldc.api.call('function.get', { id: i }).then((x) => x.running), { timeout: T(5000), polling: 200 }, q).then(() => true).catch(() => false);
    if (on) break;
    if (k >= 2) assert.fail('kurz tippen schaltet nicht');
    if (await page.$('#ctxMenu:not([hidden])')) await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
});

await step('3D-Ansicht: gedrehter Blickwinkel bleibt beim Wechsel der Bereiche und nach dem Neuladen der Show erhalten', async () => {
  await page.click('#areas button[data-area="play"]');
  // drehen wie mit der Maus (Kamera ist Teil der Show-Daten), dann wie nach einem Ziehen speichern
  await page.evaluate(() => { const c = window.ldc.st.show.venue.camera; c.yaw = 1.234; c.pitch = 0.3; window.ldc.stage.app.save(); });
  for (const a of ['setup', 'live', 'room', 'play']) { await page.click(`#areas button[data-area="${a}"]`); await sleep(300); }
  // Neuladen der Show erzwingen (wie nach einer Änderung im Projekt)
  await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'cameraTest', value: Date.now() }));
  await sleep(1500);
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.camera.yaw), 1.234, 'nach Bereichswechsel und Neuladen');
  assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ldc.camera')).yaw), 1.234, 'im Browser gemerkt');
  await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'cameraTest', value: null }));
  /* Start-Blickwinkel: im Bereich Raum speichern – nach dem Neuladen der Seite startet die 3D-Ansicht damit (auch wenn der Browser sich einen anderen gemerkt hat) */
  await page.click('#areas button[data-area="room"]');
  await page.click('#viewMode button[data-v="3d"]');
  await page.evaluate(() => { const c = window.ldc.st.show.venue.camera; c.yaw = 2.5; c.pitch = 0.4; });
  await clickNow('#camHome');
  await page.waitForFunction(() => window.ldc.st.show.venue.homeCamera?.yaw === 2.5 && !window.ldc.room.pending, { timeout: T(5000), polling: 200 });
  await sleep(800);
  await page.evaluate(() => localStorage.setItem('ldc.camera', JSON.stringify({ yaw: 1, pitch: 0.1, dist: 12, tx: 0, ty: 1, tz: 3 })));
  await page.reload();
  await page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading, { timeout: T(15000) });
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.camera.yaw), 2.5, 'Start-Blickwinkel nach dem Neuladen');
  /* die Auswahl gehört zum Bereich Raum und wird beim Öffnen des Bereichs gefüllt (nach dem Neuladen steht die Seite auf Bedienen) */
  await page.click('#areas button[data-area="room"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#camPreset option')].some((o) => o.value === 'home'), { timeout: T(5000), polling: 200 })
    .catch(() => assert.fail('„⌂ Start-Blickwinkel“ in der Auswahl'));
  /* Blickwinkel wie vor dem Start-Blickwinkel-Teil (spätere Schritte suchen Möbel im Bild) */
  await page.evaluate(() => { const v = window.ldc.st.show.venue; delete v.homeCamera; Object.assign(v.camera, { yaw: 1.234, pitch: 0.3 }); localStorage.setItem('ldc.camera', JSON.stringify(v.camera)); window.ldc.stage.app.save(); });
  await sleep(800);
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › Ein-/Ausgänge: Universes anzeigen, umbenennen, neues Universe', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('io');
  await page.waitForFunction(() => document.querySelectorAll('#ioRows tr[data-u]').length >= 1, { timeout: T(5000) });
  const n = await page.$$eval('#ioRows tr[data-u]', (l) => l.length);
  // Durchleitung
  await page.$eval('#ioRows tr[data-u="1"] input.pass', (e) => { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('io.get').then((r) => r.universes[0].passthrough), { timeout: T(5000), polling: 300 });
  await page.waitForSelector('#ioRows tr[data-u="1"] input.pass', { timeout: T(3000) });
  await page.$eval('#ioRows tr[data-u="1"] input.pass', (e) => { e.checked = false; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('io.get').then((r) => !r.universes[0].passthrough), { timeout: T(5000), polling: 300 });
  await page.click('#ioAdd');
  await page.waitForFunction((k) => document.querySelectorAll('#ioRows tr[data-u]').length === k + 1, { timeout: T(5000) }, n);
  await setVal(`#ioRows tr[data-u="${n + 1}"] input.uname`, 'Empore');
  await page.waitForFunction((k) => window.ldc.api.call('io.get').then((r) => r.universes[k].name === 'Empore'), { timeout: T(5000), polling: 300 }, n);
  // USB-DMX-Adapter: Abschnitt mit „Neu suchen“ ist da (Adapter selbst gibt es im Test nicht)
  await page.waitForSelector('#ioDmxUsb #duRescan', { timeout: T(5000) });
  // Master: wirkt auf alle Kanäle – und zurück
  await page.select('#gmChannel', 'all');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.grandMasterChannelMode === 'all'), { timeout: T(5000), polling: 300 });
  await page.select('#gmChannel', 'intensity');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.grandMasterChannelMode === 'intensity'), { timeout: T(5000), polling: 300 });
  // jeden angebotenen Ausgang und Eingang einmal wählen (alle Plugins/Adapter, die QLC+ gefunden hat) – kommt so in QLC+ an
  for (const kind of ['out', 'in']) {
    const opts = await page.$eval(`#ioRows tr[data-u="${n + 1}"] select.${kind}`, (s) => [...s.options].filter((o) => o.value).map((o) => [o.value, o.textContent]));
    // Die Zeile wird nach jeder Wahl zweimal neu gezeichnet (eigenes loadIo und Ereignis io.changed): ein page.select genau
    // dazwischen trifft das alte, schon ersetzte <select> und geht verloren – daher wie selectRetry erneut wählen
    const pick = async (v, pl, line) => {
      for (let i = 1; i <= 3; i++) {
        await page.waitForSelector(`#ioRows tr[data-u="${n + 1}"] select.${kind}`, { timeout: T(5000) });
        await page.select(`#ioRows tr[data-u="${n + 1}"] select.${kind}`, v);
        const ok = await page.waitForFunction((k, p, l, kd) => window.ldc.api.call('io.get').then((r) => { const x = kd === 'out' ? r.universes[k].outputs[0] : r.universes[k].input; return p ? x?.plugin === p && x.line === l : !x?.plugin; }),
          { timeout: T(3000), polling: 300 }, n, pl, line, kind).then(() => true, () => false);
        if (ok) return true;
      }
      return false;
    };
    for (const [v, label] of opts) {
      const ok = await pick(v, label.slice(0, label.indexOf(':')), Number(v.split(':')[1]));
      assert.ok(ok, `${kind === 'out' ? 'Ausgang' : 'Eingang'} „${label}“ ließ sich nicht wählen`);
    }
    if (opts.length) assert.ok(await pick('', null, null), `${kind === 'out' ? 'Ausgang' : 'Eingang'} ließ sich nicht auf „keiner“ zurücksetzen`);
    console.log(`    (${opts.length} ${kind === 'out' ? 'Ausgänge' : 'Eingänge'} gewählt und geprüft)`);
  }
  // Art-Net-Ausgang: ⚙ öffnet Ziel-IP/Universe, Änderung landet in QLC+ (nur wenn das Plugin da ist, z. B. im Paket)
  // (Auswahl per Text: früher steckte im Wert ein NUL-Zeichen, das der HTML-Parser ersetzt – Ausgang ließ sich nicht wählen)
  const art = await page.$eval(`#ioRows tr[data-u="${n + 1}"] select.out`, (s) => [...s.options].find((o) => o.textContent.startsWith('ArtNet:'))?.value);
  if (art) {
    /* wie oben: die Zeile wird nach jeder Wahl (zweimal) neu gezeichnet – wählen, aufklappen und eintragen jeweils wiederholen, bis es in QLC+ ankommt */
    for (let i = 1; ; i++) {
      await page.waitForSelector(`#ioRows tr[data-u="${n + 1}"] select.out`, { timeout: T(5000) });
      await page.select(`#ioRows tr[data-u="${n + 1}"] select.out`, art);
      if (await page.waitForFunction((k) => window.ldc.api.call('io.get').then((r) => r.universes[k].outputs[0]?.plugin === 'ArtNet'), { timeout: T(3000), polling: 300 }, n).then(() => true, () => false)) break;
      if (i >= 3) assert.fail('Art-Net-Ausgang ließ sich nicht wählen');
    }
    for (let i = 1; ; i++) {
      await page.waitForSelector(`#ioRows tr[data-u="${n + 1}"] .ioNet`, { timeout: T(5000) });
      if (!(await page.$(`#ioRows tr.ioNetRow[data-u="${n + 1}"] input[data-k="outputIP"]`))) await clickRetry(`#ioRows tr[data-u="${n + 1}"] .ioNet`);
      const shown = await page.waitForSelector(`#ioRows tr.ioNetRow[data-u="${n + 1}"] input[data-k="outputIP"]`, { timeout: T(3000) }).then(() => true, () => false);
      if (shown) {
        await setVal(`#ioRows tr.ioNetRow[data-u="${n + 1}"] input[data-k="outputIP"]`, '10.1.2.3').catch(() => {});
        if (await page.waitForFunction((k) => window.ldc.api.call('io.get').then((r) => r.universes[k].outputs[0]?.params?.outputIP === '10.1.2.3'), { timeout: T(3000), polling: 300 }, n).then(() => true, () => false)) break;
      }
      if (i >= 4) assert.fail('Ziel-IP für Art-Net kam nicht in QLC+ an');
    }
    // Knopf zeigt die neue IP, sobald die Zeile neu gezeichnet ist (kommt kurz nach der Änderung in QLC+)
    await page.waitForFunction((k) => /10\.1\.2\.3/.test(document.querySelector(`#ioRows tr[data-u="${k}"] .ioNet`)?.textContent || ''), { timeout: T(5000), polling: 200 }, n + 1);
  } else console.log('    (kein Art-Net-Plugin – Netzwerk-Einstellungen übersprungen)');
  // Tasten & Regler: „＋ Zuordnung“ lernt den nächsten Eingang, Aktion wählen, ▶ probiert aus
  await page.click('#ioInputs [data-learn]');
  await page.evaluate(() => window.ldc.api.call('input.simulate', { universe: 1, channel: 7, value: 127 }));
  await page.waitForSelector('#ioInputs tr[data-key="1:7"]', { timeout: T(5000) });
  await page.evaluate(() => window.ldc.api.call('input.simulate', { universe: 1, channel: 7, value: 0 }));
  const fid = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.type === 'Scene').id));
  await page.select('#ioInputs tr[data-key="1:7"] select[data-k="action"]', 'toggle');
  await page.waitForSelector('#ioInputs tr[data-key="1:7"] select[data-k="function"]', { timeout: T(3000) });
  await page.select('#ioInputs tr[data-key="1:7"] select[data-k="function"]', String(fid));
  await page.waitForFunction((f) => window.ldc.api.call('project.extra.get', { key: 'inputs' }).then((r) => r.value?.[0]?.function === f && r.value[0].action === 'toggle'), { timeout: T(5000), polling: 300 }, fid);
  await clickNow('#ioInputs tr[data-key="1:7"] [data-test]');
  await page.waitForFunction((f) => window.ldc.api.call('function.get', { id: f }).then((x) => x.running), { timeout: T(5000), polling: 200 }, fid);
  await page.waitForSelector('#ioInputs tr[data-key="1:7"] .led.on', { timeout: T(3000) });   // Rückmeldung: LED an
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  dialogAnswer = {};
  await clickNow('#ioInputs tr[data-key="1:7"] [data-del]');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'inputs' }).then((r) => !r.value), { timeout: T(5000), polling: 300 });
  // Numpad: Karte zum Wählen des Geräts (Linux), Taste lernen (Universe 0 = Numpad), Vorbelegung
  if ((await page.evaluate(() => window.ldc.api.call('keypad.get'))).supported) {
    await page.waitForSelector('#ioInputs [data-kp]:not([hidden]) [data-kpdev]', { timeout: T(5000) });
    await sleep(500);   // ▶ oben lässt die Taste 1:7 erst nach 300 ms los – sonst lernt „＋ Zuordnung“ dieses Loslassen
    await page.click('#ioInputs [data-learn]');
    await page.evaluate(() => window.ldc.api.call('input.simulate', { universe: 0, channel: 96, value: 255 }));
    await page.waitForSelector('#ioInputs tr[data-key="0:96"] .kpkey', { timeout: T(5000) });
    assert.match(await page.$eval('#ioInputs tr[data-key="0:96"] .kpkey', (e) => e.textContent), /Enter/);
    await page.evaluate(() => window.ldc.api.call('input.simulate', { universe: 0, channel: 96, value: 0 }));
    await clickNow('#ioInputs [data-kpdefault]');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'inputs' }).then((r) => r.value?.some((m) => m.universe === 0 && m.channel === 82 && m.action === 'stopAll')
      && r.value.filter((m) => m.universe === 0 && m.channel === 96).length === 1), { timeout: T(5000), polling: 300 });
    await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'inputs', value: null }));
  }
  // das neue (letzte) Universe wieder entfernen
  dialogAnswer = { confirm: true };
  await clickRetry(`#ioRows tr[data-u="${n + 1}"] .unirm`);
  await page.waitForFunction((k) => window.ldc.api.call('io.get').then((r) => r.universes.length === k), { timeout: T(5000), polling: 300 }, n);
  dialogAnswer = {};
  await page.click('#areas button[data-area="play"]');
});

await step('Einrichten › DMX & Eingänge: mehrere Ausgänge (＋/⏸/⬛/✕), Hinweis-Band, Rückmeldung, Karte „Ton“ (K2–K4)', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  const io0 = await api('io.get');
  const lb = io0.plugins.findIndex((p) => p.name === 'Loopback' && p.outputs.length >= 3);
  await page.click('#areas button[data-area="setup"]');
  await subnav('io');
  if (lb < 0) console.log('    (kein Loopback-Plugin – Ausgänge übersprungen)');
  else {
    const outs = () => api('io.get').then((r) => r.universes[0].outputs);
    await api('io.output.set', { universe: 1, index: 0, plugin: 'Loopback', line: 0 });
    await page.waitForSelector('#ioRows tr[data-u="1"] .ioOutAdd', { timeout: T(5000) });
    await clickRetry('#ioRows tr[data-u="1"] .ioOutAdd');
    await selectRetry('#ioRows tr[data-u="1"] select.outnew', `${lb}:1`,
      () => window.ldc.api.call('io.get').then((r) => r.universes[0].outputs.length === 2));
    await page.waitForFunction(() => document.querySelectorAll('#ioRows tr[data-u="1"] .ioout[data-i]').length === 2 && /dieselben|same/.test(document.querySelector('#ioRows tr[data-u="1"] .iohint')?.textContent || ''), { timeout: T(5000) });
    // belegte Leitung ist im zweiten Feld gesperrt
    assert.ok(await page.$eval('#ioRows tr[data-u="1"] select.outx[data-i="1"]', (s, v) => [...s.options].find((o) => o.value === v)?.disabled, `${lb}:0`), 'Leitung 0 gesperrt');
    // Pause am zweiten Ausgang: Zeile gelb gestrichelt, Hinweis-Band oben; noch einmal = weiter
    await clickRetry('#ioRows tr[data-u="1"] .ioPause[data-i="1"]');
    await page.waitForFunction(() => window.ldc.api.call('io.get').then((r) => r.universes[0].outputs[1].paused), { timeout: T(5000), polling: 200 });
    await page.waitForSelector('#ioRows tr[data-u="1"] .ioout.paused[data-i="1"]', { timeout: T(5000) });
    await page.waitForSelector('#sfBands [data-sfband="output"]', { timeout: T(5000) });
    await clickRetry('#ioRows tr[data-u="1"] .ioBo[data-i="0"]');
    await page.waitForFunction(() => window.ldc.api.call('io.get').then((r) => r.universes[0].outputs[0].blackout), { timeout: T(5000), polling: 200 });
    await page.waitForFunction(() => /2/.test(document.querySelector('#sfBands [data-sfband="output"]')?.textContent || ''), { timeout: T(5000) });
    await clickRetry('#ioRows tr[data-u="1"] .ioBo[data-i="0"]');
    await clickRetry('#ioRows tr[data-u="1"] .ioPause[data-i="1"]');
    await page.waitForFunction(() => !document.querySelector('#sfBands [data-sfband="output"]'), { timeout: T(5000) });
    // ✕ entfernt den zweiten Ausgang (Rückfrage)
    dialogAnswer = { confirm: true };
    await clickRetry('#ioRows tr[data-u="1"] .ioRm[data-i="1"]');
    await page.waitForFunction(() => window.ldc.api.call('io.get').then((r) => r.universes[0].outputs.length === 1), { timeout: T(5000), polling: 200 });
    dialogAnswer = {};
    assert.deepStrictEqual((await outs()).map((o) => o.line), [0]);
    // Eingang wählen → Rückmeldung passend dazu, Feld „Rückmeldung an“
    const inIdx = io0.plugins.findIndex((p) => p.name === 'Loopback');
    await selectRetry('#ioRows tr[data-u="1"] select.in', `${inIdx}:2`,
      () => window.ldc.api.call('io.get').then((r) => r.universes[0].feedback?.line === 2));
    await page.waitForSelector('#ioRows tr[data-u="1"] select.fb', { timeout: T(5000) });
    await selectRetry('#ioRows tr[data-u="1"] select.fb', '', () => window.ldc.api.call('io.get').then((r) => !r.universes[0].feedback));
    await api('io.input.set', { universe: 1, plugin: null });
    await api('io.output.set', { universe: 1, index: 0, plugin: null });
    // Ausgang weg, Universe 1 hat Lampen → Warnung (alerts.js). Danach ausblenden: sonst verdeckt sie bis zu 6 s den nächsten Hinweis
    await page.waitForFunction(() => !document.querySelector('#banner').hidden && /Universe 1 hat keinen Ausgang mehr/.test(document.querySelector('#banner').textContent), { timeout: T(5000) });
    await page.evaluate(() => { document.querySelector('#banner').hidden = true; });
    // keine weitere Warnung, solange der Ausgang fehlt – auch nicht, wenn das Universe ohne Ausgang neue Lampen bekommt
    const extra = (await api('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Ohne Ausgang', universe: 1, address: 500, channels: 1 })).fixtures[0];
    await page.waitForFunction((id) => window.ldc.st.show?.fixtures?.some((f) => f.qlcId === id), { timeout: T(5000) }, extra.id);
    await page.evaluate(() => window.ldc.alerts.check());
    assert.ok(await page.$eval('#banner', (b) => b.hidden || !/keinen Ausgang mehr/.test(b.textContent)), 'keine zweite Warnung');
    await api('fixture.remove', { id: extra.id });
    // ein Universe, das nie einen Ausgang hatte, bekommt Lampen (Projekt geladen, Lampe angelegt): keine Warnung „… mehr“
    // (früher kam sie hier und verdeckte z. B. den Hinweis im Schritt „KI-Assistent (MCP Stufe 2)“)
    const nu = (await api('project.info')).universes + 1;
    await api('io.universe.add', {});
    const fresh = (await api('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Neues Universe', universe: nu, address: 1, channels: 1 })).fixtures[0];
    await page.waitForFunction((id) => window.ldc.st.show?.fixtures?.some((f) => f.qlcId === id), { timeout: T(5000) }, fresh.id);
    await page.evaluate(() => window.ldc.alerts.check());
    assert.ok(await page.$eval('#banner', (b) => b.hidden || !/keinen Ausgang mehr/.test(b.textContent)), 'keine Warnung für ein Universe, das nie einen Ausgang hatte');
    await api('fixture.remove', { id: fresh.id });
    await api('io.universe.remove', { universe: nu });
  }
  // Karte „Ton“: Abtastrate wählen, kommt an; Medien verlinken hierher
  await page.waitForSelector('#ioAudio select[data-a="sampleRate"]', { timeout: T(5000) });
  await selectRetry('#ioAudio select[data-a="sampleRate"]', '48000', () => window.ldc.api.call('audio.devices').then((d) => d.sampleRate === 48000));
  await api('audio.device.set', { sampleRate: 44100 });
  await clickRetry('#ioAudio [data-preview]');
  await page.waitForFunction(() => window.ldc.api.call('audio.devices').then((d) => d.preview), { timeout: T(5000), polling: 200 });
  await clickRetry('#ioAudio [data-preview]');
  await page.waitForFunction(() => window.ldc.api.call('audio.devices').then((d) => !d.preview), { timeout: T(5000), polling: 200 });
  await subnav('media');
  await page.waitForSelector('#setupMedia [data-open-audio]', { timeout: T(5000) });
  await clickNow('#setupMedia [data-open-audio]');
  await page.waitForFunction(() => !document.querySelector('#setupIo').hidden, { timeout: T(5000) });
  await page.click('#areas button[data-area="play"]');
});

await step('Notfall-Looks: in Einrichten › DMX & Eingänge einrichten, Knopf 🆘 öffnet die Auswahl, Look stoppt alles andere', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('io');
    await page.waitForSelector('#ioEmergency [data-add]:not([disabled])', { timeout: T(5000) });
    await clickNow('#ioEmergency [data-add]');
    await page.waitForFunction(() => window.ldc.api.call('emergency.list').then((r) => r.looks.length === 1), { timeout: T(5000), polling: 200 });
    await page.waitForSelector('#ioEmergency li[data-i="0"] input[data-k="name"]', { timeout: T(3000) });
    await setVal('#ioEmergency li[data-i="0"] input[data-k="name"]', 'Saallicht Test');
    await page.waitForFunction(() => window.ldc.api.call('emergency.list').then((r) => r.looks[0]?.name === 'Saallicht Test'), { timeout: T(5000), polling: 200 });
    const look = (await api('emergency.list')).looks[0].function;
    const other = (await api('function.list')).find((f) => f.type === 'Scene' && f.id !== look).id;
    await api('function.start', { id: other });
    await page.waitForFunction((o) => window.ldc.api.call('function.get', { id: o }).then((x) => x.running), { timeout: T(5000), polling: 200 }, other);
    await page.click('#areas button[data-area="play"]');
    await page.waitForSelector('#bSos:not([hidden])', { timeout: T(5000) });
    await clickNow('#bSos');
    await page.waitForSelector('#dlgSos[open] .sosgo[data-i="1"]', { timeout: T(5000) });
    assert.match(await page.$eval('#dlgSos .sosgo[data-i="1"]', (e) => e.textContent), /Saallicht Test/);
    await clickNow('#dlgSos .sosgo[data-i="1"]');
    await page.waitForFunction((l) => window.ldc.api.call('function.get', { id: l }).then((x) => x.running), { timeout: T(5000), polling: 200 }, look);
    await page.waitForFunction((o) => window.ldc.api.call('function.get', { id: o }).then((x) => !x.running), { timeout: T(5000), polling: 200 }, other);
    await page.waitForFunction(() => !document.querySelector('#dlgSos').open, { timeout: T(3000) });
  } finally {
    await api('project.extra.set', { key: 'emergency', value: null }).catch(() => {});
    await api('function.stopAll').catch(() => {});
    await page.evaluate(() => document.querySelector('#dlgSos')?.open && document.querySelector('#dlgSos').close()).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Eingangs-Protokoll: aufklappen zeigt Signale mit Auslöser bzw. „nicht zugeordnet“, Anhalten, Leeren', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  const fn = (await api('function.list')).find((f) => f.type === 'Scene');
  try {
    await api('project.extra.set', { key: 'inputs', value: [{ universe: 0, channel: 50, action: 'toggle', function: fn.id }] });
    await page.click('#areas button[data-area="setup"]');
    await subnav('io');
    await page.waitForSelector('#ioInputs [data-log] > summary', { timeout: T(5000) });
    await page.evaluate(() => { const d = document.querySelector('#ioInputs [data-log]'); if (!d.open) d.querySelector('summary').click(); });
    await page.waitForFunction(() => /Noch keine Signale|Signal/.test(document.querySelector('#ioInputs [data-loginfo]')?.textContent + document.querySelector('#ioInputs [data-logrows]')?.textContent), { timeout: T(5000) });
    await clickNow('#ioInputs [data-logclear]');
    await page.waitForFunction(() => /Noch keine Signale/.test(document.querySelector('#ioInputs [data-logrows]').textContent), { timeout: T(5000), polling: 200 });
    await api('input.simulate', { universe: 0, channel: 50, value: 255 });
    await api('input.simulate', { universe: 0, channel: 51, value: 9 });
    await page.waitForFunction((name) => {
      const rows = [...document.querySelectorAll('#ioInputs [data-logrows] tr')].map((r) => r.textContent);
      return rows.length === 2 && /nicht zugeordnet/.test(rows[0]) && rows[1].includes(name) && /an\/aus/.test(rows[1]);
    }, { timeout: T(5000), polling: 200 }, fn.name);
    // Anhalten: neue Signale erscheinen erst nach „Weiter“
    await clickNow('#ioInputs [data-logpause]');
    await api('input.simulate', { universe: 0, channel: 52, value: 3 });
    await sleep(T(600));
    assert.strictEqual(await page.$$eval('#ioInputs [data-logrows] tr', (r) => r.length), 2, 'angehalten');
    await clickNow('#ioInputs [data-logpause]');
    await page.waitForFunction(() => document.querySelectorAll('#ioInputs [data-logrows] tr').length === 3, { timeout: T(5000), polling: 200 });
    await clickNow('#ioInputs [data-logclear]');
    await page.waitForFunction(() => /Noch keine Signale/.test(document.querySelector('#ioInputs [data-logrows]').textContent), { timeout: T(5000), polling: 200 });
  } finally {
    await page.evaluate(() => { const d = document.querySelector('#ioInputs [data-log]'); if (d?.open) d.querySelector('summary').click(); }).catch(() => {});
    await api('project.extra.set', { key: 'inputs', value: null }).catch(() => {});
    await api('function.stopAll').catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Gruppen & Paletten vorschlagen: Liste mit Haken, nur Angehaktes wird angelegt, danach als vorhanden ausgegraut', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  const g0 = await api('group.list'), p0 = await api('palette.list'), f0 = await api('function.list');
  let pick = null;
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('groups');
    await clickNow('#grSuggest');
    await page.waitForSelector('#dlgSuggest[open] [data-create]', { timeout: T(8000) });
    pick = await page.evaluate(() => {
      const d = document.querySelector('#dlgSuggest');
      d.querySelector('[data-none]').click();
      const g = [...d.querySelectorAll('input[data-key]:not(:disabled)')].find((b) => /^(type:|rgb|moving|dimmer|left|right|front|back)/.test(b.dataset.key));
      const p = d.querySelector('input[data-key="col:red"]:not(:disabled)') || d.querySelector('input[data-key^="dim:"]:not(:disabled)');
      for (const b of [g, p]) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); }
      return { group: g.closest('label').querySelector('span').firstChild.textContent.trim(), palette: p.closest('label').textContent.trim(), n: d.querySelector('[data-create]').textContent };
    });
    assert.match(pick.n, /2/, 'Knopf zählt die Haken');
    await clickNow('#dlgSuggest [data-create]');
    await page.waitForFunction((g, p) => Promise.all([window.ldc.api.call('group.list'), window.ldc.api.call('palette.list')]).then(([gl, pl]) => gl.length === g + 1 && pl.length === p + 1),
      { timeout: T(8000), polling: 300 }, g0.length, p0.length);
    await sleep(T(500));
    assert.strictEqual((await api('group.list')).length, g0.length + 1, 'nur eine Gruppe');
    assert.strictEqual((await api('palette.list')).length, p0.length + 1, 'nur eine Palette');
    assert.strictEqual((await api('function.list')).length, f0.length, 'keine Farbrad-Szenen ohne Haken');
    // nochmal öffnen: die angelegten sind ausgegraut
    await page.waitForFunction(() => !document.querySelector('#dlgSuggest'), { timeout: T(3000) });
    await clickNow('#grSuggest');
    await page.waitForSelector('#dlgSuggest[open] [data-create]', { timeout: T(8000) });
    const ex = await page.$$eval('#dlgSuggest label.exists', (l) => l.map((x) => x.textContent));
    assert.ok(ex.some((x) => x.includes(pick.group)) && ex.some((x) => x.includes(pick.palette)), 'als vorhanden markiert: ' + ex.join(' | '));
    await clickNow('#dlgSuggest [data-cancel]');
  } finally {
    await page.evaluate(() => document.querySelector('#dlgSuggest')?.close()).catch(() => {});
    for (const g of await api('group.list')) if (!g0.some((x) => x.id === g.id)) await api('group.delete', { id: g.id });
    for (const p of await api('palette.list')) if (!p0.some((x) => x.id === p.id)) await api('palette.delete', { id: p.id });
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Menü: QR-Code zum Öffnen auf dem Handy', async () => {
  await page.click('#tMenu');
  await page.click('#menu button[data-m="connect"]');
  await page.waitForSelector('#dlgConnect[open] #cnQr svg', { timeout: T(5000) });
  assert.match(await page.$eval('#cnUrl', (e) => e.textContent), /^http:\/\/.+\/app\/$/);
  await page.click('#dlgConnect button[value="ok"]');
  await page.waitForFunction(() => !document.querySelector('#dlgConnect').open, { timeout: T(3000) });
});

await step('Menü: Update zeigt die Fassung und ob es eine neuere gibt', async () => {
  await openSettings('system');
  await clickNow('#stUpdate');
  await page.waitForSelector('#dlgUpdate[open] #upBody table', { timeout: T(5000) });
  assert.match(await page.$eval('#upBody', (e) => e.textContent), /Diese Fassung/);
  /* Windows: Update direkt installieren, mit Fortschritt (Zustände wie vom Server; erneut senden, falls die eigene Prüfung dazwischenkommt) */
  const win = { available: true, running: false, current: { commit: 'alt0000', channel: 'entwicklungsstand' }, latest: { commit: 'neu1111' }, mode: 'installer',
    download: 'https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe' };
  /* die echte Prüfung des Servers (ohne Netz: „Keine Verbindung …“) kann zwischen Senden und Lesen ankommen – im selben Durchlauf lesen */
  const upHtml = await page.waitForFunction((s) => { window.ldc.api.emit('system.update', s); const h = document.querySelector('#upBody')?.innerHTML || '';
    return document.querySelector('#upBody #upRun') && /Update installieren/.test(h) ? h : null; }, { timeout: T(5000), polling: 300 }, win).then((h) => h.jsonValue());
  assert.match(upHtml, /Update installieren/);
  assert.match(upHtml, /SmartScreen/, 'Hinweis: Installer nicht signiert');
  assert.match(upHtml, /href="https:\/\/github\.com\/[^"]+LightDeck-Console-Windows\.exe"/, 'Download von Hand bleibt');
  await page.waitForFunction((s) => { window.ldc.api.emit('system.update', { ...s, running: true, progress: { phase: 'download', percent: 42 } });
    return /42 %/.test(document.querySelector('#upBody').textContent) && document.querySelector('#upBody progress')?.value === 42; }, { timeout: T(3000) }, win);
  await page.waitForFunction((s) => { window.ldc.api.emit('system.update', { ...s, running: true, progress: { phase: 'verify', percent: -1 } });
    return /Prüfsumme wird geprüft/.test(document.querySelector('#upBody').textContent); }, { timeout: T(3000) }, win);
  await page.waitForFunction((s) => { window.ldc.api.emit('system.update', { ...s, running: true, progress: { phase: 'install', percent: -1 } });
    return /startet gleich neu/.test(document.querySelector('#upBody').textContent) && !document.querySelector('#upBody #upRun'); }, { timeout: T(3000) }, win);
  await clickNow('#dlgUpdate button[value="ok"]');
  await page.waitForFunction(() => !document.querySelector('#dlgUpdate').open, { timeout: T(3000) });
  await closeSettings();
  /* Update verfügbar: roter Punkt am ☰ und an der Menüzeile, damit man sieht, wozu er gehört */
  await page.evaluate(() => window.ldc.api.emit('system.update', { available: true, current: { commit: 'alt0000' }, latest: { commit: 'neu1111' }, mode: 'download' }));
  await page.waitForFunction(() => document.querySelector('#tMenu').classList.contains('hasdot') && document.querySelector('#menu button[data-m="settings"]').classList.contains('hasdot')
    && document.querySelector('#dlgSettings [data-tab="system"]').classList.contains('hasdot'), { timeout: T(3000) });
  assert.match(await page.$eval('#stUpdate', (b) => b.textContent), /Update verfügbar/);
  await page.evaluate(() => window.ldc.api.emit('system.update', { available: false, current: { commit: 'alt0000' } }));
  await page.waitForFunction(() => !document.querySelector('#tMenu').classList.contains('hasdot') && !document.querySelector('#menu button[data-m="settings"]').classList.contains('hasdot'), { timeout: T(3000) });
});

await step('Menü: Protokoll zeigt Änderungen mit Namen, Suche', async () => {
  await openSettings('system');
  await clickNow('#dlgSettings [data-panel="system"] [data-m="log"]');
  await page.waitForFunction(() => document.querySelectorAll('#lgRows tr').length > 3, { timeout: T(5000) });
  assert.ok(await page.$eval('#lgRows', (e) => /Szene angelegt/.test(e.textContent)), 'Szene angelegt im Protokoll');
  await page.type('#lgFilter', 'Palette');
  assert.ok(await page.$eval('#lgRows', (e) => [...e.querySelectorAll('tr')].every((tr) => /Palette/i.test(tr.textContent))));
  await page.click('#dlgLog button[value="ok"]');
  await page.waitForFunction(() => !document.querySelector('#dlgLog').open, { timeout: T(3000) });
  await closeSettings();
});

await step('Einrichten › Mischpult (Kanaltest): Seitengröße, Ausgabe von QLC+, als Szene speichern, Lampe blinken lassen', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('dmx');
  await page.waitForSelector('#setupDmx input[data-addr="1"]', { timeout: T(5000) });
  // wie ein Mischpult: Regler je Lampe gruppiert, Name der Lampe darüber
  assert.strictEqual(await page.$eval('#setupDmx input[data-addr="1"]', (e) => e.closest('.dgroup').querySelector('.dghead').textContent), 'L1 Ecke hinter dem Altar');
  await page.$eval('#setupDmx [data-start]', (e) => { e.value = '497'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.$eval('#setupDmx input[data-addr="500"]', (e) => { e.value = '180'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[499] === 180), { timeout: T(5000), polling: 200 });
  // 64 je Seite ab Adresse 1; gesetzter Wert an einer Lampe als Szene speichern
  await page.select('#setupDmx [data-size]', '64');
  await page.$eval('#setupDmx [data-start]', (e) => { e.value = '1'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelectorAll('#setupDmx input[data-addr]').length === 64, { timeout: T(3000) });
  await page.$eval('#setupDmx input[data-addr="1"]', (e) => { e.value = '99'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  dialogAnswer = { prompt: 'Vom Mischpult' };
  await page.click('#setupDmx [data-scene]');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name === 'Vom Mischpult')), { timeout: T(5000), polling: 300 });
  dialogAnswer = {};
  const sid = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Vom Mischpult').id));
  const sv = await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sid);
  assert.deepStrictEqual(sv.values.map((v) => v.value), [99], 'nur die Adresse mit Lampe: ' + JSON.stringify(sv.values));
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sid);
  // Bereich wechseln gibt frei
  await subnav('patch');
  await page.waitForFunction(() => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => r.values[499] === 0), { timeout: T(5000), polling: 200 });
  // Blinken über die Gerätetabelle
  await page.waitForSelector('#fxRows button[data-ident]', { timeout: T(5000) });
  await clickRetry('#fxRows button[data-ident]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.some((k) => k.startsWith('identify-'))), { timeout: T(3000), polling: 100 });
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.some((k) => k.startsWith('identify-'))), { timeout: T(8000), polling: 300 });
  await page.click('#areas button[data-area="play"]');
});

await step('Erste Schritte: Stand wird erkannt, „Los“ springt an die richtige Stelle, Karte ausblenden', async () => {
  await page.click('#tMenu');
  await page.click('#menu button[data-m="first"]');
  await page.waitForFunction(() => document.querySelectorAll('#fsList li').length === 8, { timeout: T(5000) });
  const done = await page.$$eval('#fsList li', (l) => l.map((li) => li.classList.contains('done')));
  assert.strictEqual(done[1], true, 'Lampen sind da');
  assert.strictEqual(done[5], true, 'Szenen sind da');
  await page.click('#fsList li:nth-child(3) button[data-go]'); // Gruppen
  await page.waitForFunction(() => !document.querySelector('#areaSetup').hidden && !document.querySelector('#setupGroups').hidden && !document.querySelector('#dlgFirst').open, { timeout: T(5000) });
  // Karte in „Einrichten“ (nicht alles erledigt: z. B. kein Ausgang im Test) – ausblenden bleibt
  await page.waitForFunction(() => !document.querySelector('#setupFirst').hidden, { timeout: T(5000) });
  await page.click('#setupFirst [data-hide]');
  assert.ok(await page.$eval('#setupFirst', (e) => e.hidden));
  await page.click('#areas button[data-area="play"]');
  await page.click('#areas button[data-area="setup"]');
  await sleep(500);
  assert.ok(await page.$eval('#setupFirst', (e) => e.hidden), 'bleibt ausgeblendet');
  await page.click('#areas button[data-area="play"]');
});

await step('Menü: Hilfe zeigt die Anleitung, Verweis auf die HTTPS-Anleitung', async () => {
  await page.click('#tMenu');
  await page.click('#menu button[data-m="help"]');
  await page.waitForFunction(() => /Anleitung/.test(document.querySelector('#hlBody h2')?.textContent || ''), { timeout: T(5000) });
  assert.ok(await page.$eval('#hlBody', (e) => e.querySelectorAll('pre').length >= 1), 'Code');
  // aufklappbare Abschnitte, zu Beginn zu; Suche klappt die passenden auf und blendet die anderen aus
  const secs = await page.$$eval('#hlBody details.hsec', (l) => ({ n: l.length, open: l.filter((d) => d.open).length, faq: l.some((d) => /Häufige Fragen/.test(d.querySelector('summary').textContent)) }));
  assert.ok(secs.n >= 10 && secs.open === 0 && secs.faq, JSON.stringify(secs));
  await setVal('#hlSearch', 'Diktierfunktion');
  const found = await page.$$eval('#hlBody details.hsec', (l) => l.filter((d) => !d.hidden).map((d) => [d.querySelector('summary').textContent.trim(), d.open]));
  assert.ok(found.length >= 1 && found.length < secs.n && found.some(([t, o]) => /Sprache und Diktieren/.test(t) && o), JSON.stringify(found));
  await setVal('#hlSearch', '');
  await clickNow('#hlAll');
  assert.strictEqual(await page.$$eval('#hlBody details.hsec', (l) => l.filter((d) => !d.open).length), 0, 'alle aufgeklappt');
  await clickNow('#hlBody a[data-doc="HTTPS.md"]');
  await page.waitForFunction(() => /HTTPS/.test(document.querySelector('#hlBody h2')?.textContent || '') && !document.querySelector('#hlBack').hidden, { timeout: T(5000) });
  await page.click('#hlBack');
  await page.waitForFunction(() => /Anleitung/.test(document.querySelector('#hlBody h2')?.textContent || ''), { timeout: T(5000) });
  await page.click('#dlgHelp button[value="ok"]');
});

await step('Handy: Einrichten mit Auswahlfeld statt Knopfleiste, Bühne dort ausgeblendet', async () => {
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  try {
    await page.click('#areas button[data-area="setup"]');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.subnavsel')).display !== 'none' && document.querySelector('#stageBox').hidden, { timeout: T(5000) });
    await page.select('#setupNavSel', 'scenes');
    await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden, { timeout: T(5000) });
    await page.click('#areas button[data-area="play"]');
    // am Handy bleibt die Bühne aus, bis man sie einschaltet; Master, Blackout und „Alles aus“ verdecken nichts
    await sleep(300);
    assert.ok(await page.$eval('#stageBox', (e) => e.hidden), 'Bühne am Handy standardmäßig aus');
    await menuClick('#tStage');
    await page.waitForFunction(() => !document.querySelector('#stageBox').hidden, { timeout: T(3000) });
    await menuClick('#tStage');
    const overlap = await page.evaluate(() => {
      const m = document.querySelector('.master').getBoundingClientRect(), a = document.querySelector('#areaPlay').getBoundingClientRect();
      return a.bottom - m.top;
    });
    assert.ok(overlap <= 1, 'Inhalt endet über der Master-Leiste: ' + overlap);
  } finally {
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  }
});

await step('Neuigkeiten: Versions-Feed im Menü, nach einem Update einmal „Neu in dieser Fassung“, neue Fassung auf dem Gerät → Seite lädt neu', async () => {
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 1024, height: 760 });
  const feed = { commit: 'neu0000', date: '2026-12-31T10:00:00Z', channel: 'entwicklungsstand', changes: [
    { commit: 'neu0000', date: '2026-12-31T10:00:00Z', title: 'Solo-Gruppe: Übergang einstellbar – neue Szene blendet ein' },
    { commit: 'mitte00', date: '2026-12-30T10:00:00Z', title: 'DMX-Plan: Lampen per Ziehen zuordnen' },
    { commit: 'alt0000', date: '2026-12-01T10:00:00Z', title: 'schon bekannt' }] };
  await p2.setRequestInterception(true);
  p2.on('request', (r) => (r.url().endsWith('/app/build.json') ? r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(feed) }) : r.continue()));
  await p2.goto(BASE + '/app/');
  await p2.evaluate(() => localStorage.setItem('ldc.news.seen', 'alt0000'));
  await p2.reload();
  await p2.waitForSelector('#dlgNews[open] .newslist li', { timeout: T(10000) });
  assert.deepStrictEqual(await p2.$$eval('#dlgNews .newslist li b', (l) => l.map((b) => b.textContent)), ['Solo-Gruppe', 'DMX-Plan'], 'nur die neuen Einträge');
  assert.strictEqual(await p2.evaluate(() => localStorage.getItem('ldc.news.seen')), 'neu0000');
  await p2.$eval('#dlgNews button[value="ok"]', (b) => b.click());
  // im Menü: alle Einträge
  await p2.evaluate(() => { document.querySelector('#tMenu').click(); document.querySelector('#menu button[data-m="news"]').click(); });
  await p2.waitForFunction(() => document.querySelectorAll('#dlgNews[open] .newslist li').length === 3, { timeout: T(5000) });
  await p2.$eval('#dlgNews button[value="ok"]', (b) => b.click());
  // das Gerät meldet eine andere Fassung (wie nach einem Update): Tab kommt nach vorn → Seite lädt mit ?v= neu
  await p2.evaluate(() => { const api = window.ldc.api, orig = api.call.bind(api);
    api.call = (m, p) => (m === 'system.info' ? orig(m, p).then((r) => ({ ...r, build: 'andere1234567' })) : orig(m, p));
    document.dispatchEvent(new Event('visibilitychange')); });
  await p2.waitForFunction(() => /[?&]v=andere1/.test(location.search), { timeout: T(8000) });
  await p2.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000) });
  await p2.evaluate(() => localStorage.removeItem('ldc.news.seen'));   // gemeinsamer Speicher mit dem Haupt-Tab
  await p2.close();
});

await step('Handy, Layout bearbeiten mit dem Finger: wischen scrollt (nichts verschoben, nichts geöffnet), halten + ziehen verschiebt, tippen öffnet, halten + loslassen = Menü', async () => {
  // eigenes Layout mit vielen Knöpfen (damit es etwas zu scrollen gibt)
  await page.evaluate(async () => {
    const { createLayout } = await import('./sim/layouts.js');
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const l = createLayout('Touchtest', window.ldc.st.show.functions);
    l.id = 'lyTouch'; l.pages[0].items = [...l.pages[0].items, ...l.pages[0].items.map((x) => ({ ...x, id: x.id + 'b' }))].slice(0, 24);
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((x) => x.id !== 'lyTouch').concat([l]) });
  });
  const p2 = await browser.newPage();
  try {
  await p2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p2.goto(BASE + '/app/');
  await p2.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000) });
  await p2.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await p2.waitForFunction(() => window.ldc.api.role === 'admin' && window.ldc.st.layouts.some((l) => l.id === 'lyTouch'), { timeout: T(10000) });
  p2.on('dialog', (d) => d.dismiss().catch(() => {}));   // eine unbeantwortete Rückfrage hält den Test-Browser an
  // Layout wählen, bis es wirklich aktiv ist (ein Neuladen der Layouts kann die Auswahl kurz zurücksetzen)
  for (let i = 0; i < 10 && await p2.evaluate(() => window.ldc.st.layoutId) !== 'lyTouch'; i++) { await p2.select('#layoutSel', 'lyTouch'); await sleep(500); }
  await p2.waitForFunction(() => window.ldc.st.layoutId === 'lyTouch' && document.querySelectorAll('#pads .pad[data-item]').length >= 8, { timeout: T(5000) });
  await p2.$eval('#tEdit', (b) => b.click());
  await p2.waitForFunction(() => document.body.classList.contains('editing'), { timeout: T(3000) });
  await sleep(400);
  const cdp = await p2.createCDPSession();
  const touch = async (frames, holdMs = 0) => {
    const tp = (f) => f.map(([x, y], id) => ({ x, y, id }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(frames[0]) });
    if (holdMs) await sleep(holdMs);
    for (const f of frames.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(f) }); await sleep(20); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600);
  };
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [[a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]]);
  const order = () => p2.$$eval('#pads .pad[data-item]', (l) => l.map((e) => e.dataset.item).join(','));
  const centerOf = (sel) => p2.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  const openDialogs = () => p2.$$eval('dialog[open]', (l) => l.map((d) => d.id));
  // 1. wischen: scrollt, nichts verschoben, kein Dialog
  const o0 = await order();
  const pr = await p2.$eval('#pads', (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.bottom - 30, r.top + 40]; });
  await touch(line([pr[0], pr[1]], [pr[0], pr[2]]));
  assert.ok(await p2.$eval('#pads', (e) => e.scrollTop > 20), 'Kacheln scrollen beim Bearbeiten');
  assert.strictEqual(await order(), o0, 'wischen verschiebt nichts');
  assert.deepStrictEqual(await openDialogs(), [], 'wischen öffnet nichts');
  await p2.$eval('#pads', (e) => { e.scrollTop = 0; }); await sleep(300);
  // 2. halten und ziehen: erstes Element hinter das dritte
  const ids = o0.split(',');
  const a = await centerOf(`#pads .pad[data-item="${ids[0]}"]`), c = await centerOf(`#pads .pad[data-item="${ids[2]}"]`);
  await touch(line(a, [c[0] + 30, c[1]]), 450);
  const o1 = (await order()).split(',');
  assert.ok(o1.indexOf(ids[0]) > o1.indexOf(ids[1]), `halten + ziehen verschiebt: ${o1.slice(0, 4)}`);
  // 3. kurz tippen: Einstellungen des Elements
  const t = await centerOf(`#pads .pad[data-item="${o1[0]}"]`);
  await touch([[t], [t]]);
  assert.ok((await openDialogs()).includes('dlgItem'), 'tippen öffnet die Einstellungen');
  await p2.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close('cancel')));
  // 4. halten und loslassen ohne zu ziehen: Menü
  await touch([[t], [t]], 450);
  assert.ok(await p2.$eval('#ctxMenu', (m) => !m.hidden), 'halten + loslassen öffnet das Menü');
  } finally {
    await p2.close().catch(() => {});   // auch bei einem Fehler schließen – ein offener zweiter Tab hängt sonst den Test-Browser auf
  }
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((x) => x.id !== 'lyTouch') });
  });
});

await step('Zwei Geräte ändern gleichzeitig Layouts: verschiedene Layouts bleiben beide erhalten, dasselbe Layout meldet den Konflikt', async () => {
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const mk = (id, name) => ({ id, name, pages: [{ id: id + 'p', name: 'S', items: [] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((l) => !/^lyM[12]$/.test(l.id)).concat([mk('lyM1', 'Eins'), mk('lyM2', 'Zwei')]) });
  });
  const p2 = await browser.newPage();
  try {
    p2.on('dialog', (d) => d.dismiss().catch(() => {}));
    await p2.setViewport({ width: 1024, height: 700 });
    await p2.goto(BASE + '/app/');
    await p2.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000) });
    await p2.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
    for (const p of [page, p2]) await p.waitForFunction(() => window.ldc.st.layouts.some((l) => l.id === 'lyM2') && !window.ldc.dbg().savePending, { timeout: T(10000) });
    await sleep(500);
    // gleichzeitig: A ändert „Eins“, B ändert „Zwei“
    await Promise.all([
      page.evaluate(() => { window.ldc.st.layouts.find((l) => l.id === 'lyM1').name = 'Eins von A'; window.ldc.saveLayouts(); }),
      p2.evaluate(() => { window.ldc.st.layouts.find((l) => l.id === 'lyM2').name = 'Zwei von B'; window.ldc.saveLayouts(); }),
    ]);
    // bei Zeitüberschreitung: Stand im Server und auf beiden Geräten melden (Fehlersuche auf der CI)
    const lyState = async () => JSON.stringify(await Promise.all([page, p2].map((p) => p.evaluate(async () => ({
      server: Object.fromEntries(((await window.ldc.api.call('project.extra.get', { key: 'layouts' })).value || []).filter((l) => /^lyM/.test(l.id)).map((l) => [l.id, l.name])),
      local: Object.fromEntries(window.ldc.st.layouts.filter((l) => /^lyM/.test(l.id)).map((l) => [l.id, l.name])),
      dbg: (({ savePending, layoutsVersion, layoutsRev, layoutsUnsaved, loading }) => ({ savePending, layoutsVersion, layoutsRev, layoutsUnsaved, loading }))(window.ldc.dbg()),
      banner: document.querySelector('#banner').hidden ? '' : document.querySelector('#banner').textContent })).catch((e) => e.message))));
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => {
      const n = Object.fromEntries((r.value || []).map((l) => [l.id, l.name])); return n.lyM1 === 'Eins von A' && n.lyM2 === 'Zwei von B'; }), { timeout: T(8000), polling: 300 })
      .catch(async (e) => { throw new Error(e.message + ' – ' + await lyState()); });
    // beide Geräte zeigen danach beide Änderungen
    for (const p of [page, p2]) await p.waitForFunction(() => { const n = Object.fromEntries(window.ldc.st.layouts.map((l) => [l.id, l.name])); return n.lyM1 === 'Eins von A' && n.lyM2 === 'Zwei von B'; }, { timeout: T(8000) });
    // dasselbe Layout auf beiden: Hinweis auf dem Gerät, das zuletzt speichert
    await page.evaluate(() => { window.ldc.st.layouts.find((l) => l.id === 'lyM1').name = 'Eins A2'; window.ldc.saveLayouts(); });
    await sleep(120);
    await p2.evaluate(() => { window.ldc.st.layouts.find((l) => l.id === 'lyM1').name = 'Eins B2'; window.ldc.saveLayouts(); });
    await sleep(2500);
    const names = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lyM1').name));
    assert.ok(['Eins A2', 'Eins B2'].includes(names), names);
    const warned = await Promise.all([page, p2].map((p) => p.$eval('#banner', (b) => !b.hidden && /anderen Gerät/.test(b.textContent)).catch(() => false)));
    assert.ok(warned.some(Boolean) || names === 'Eins B2', 'Konflikt gemeldet oder sauber nacheinander');
  } finally { await p2.close().catch(() => {}); }
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((l) => !/^lyM[12]$/.test(l.id)) });
  });
});

await step('Kiosk-Modus: nur das gewählte Layout, ohne Bereiche und Menü', async () => {
  const id = await page.evaluate(() => window.ldc.st.layouts[0].id);
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 1024, height: 700 });
  const savedArea = await page.evaluate(() => localStorage.getItem('ldc.area'));
  await page.evaluate(() => localStorage.setItem('ldc.area', 'setup'));   // zuletzt gewählter Bereich gilt im Kiosk nicht
  await p2.goto(BASE + '/app/?kiosk=' + encodeURIComponent(id));
  await p2.waitForFunction(() => window.ldc?.st.show.functions.length > 0 && document.querySelectorAll('.pad[data-id]').length > 0, { timeout: T(15000) });
  assert.strictEqual(await p2.evaluate(() => window.ldc.st.layoutId), id);
  assert.ok(await p2.evaluate(() => getComputedStyle(document.querySelector('#areas')).display === 'none' && getComputedStyle(document.querySelector('#tMenu')).display === 'none'));
  assert.ok(await p2.evaluate(() => getComputedStyle(document.querySelector('#bBlackout')).display !== 'none'), 'Blackout bleibt');
  await sleep(500);
  assert.strictEqual(await p2.evaluate(() => window.ldc.st.area), 'play', 'Kiosk zeigt immer Bedienen');
  await p2.close();
  await page.evaluate((a) => (a === null ? localStorage.removeItem('ldc.area') : localStorage.setItem('ldc.area', a)), savedArea);
});

await step('Handy mit echtem Finger (Touch): 3D drehen und mit zwei Fingern zoomen, Kacheln wischen scrollt ohne zu schalten, Menü scrollt', async () => {
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p2.goto(BASE + '/app/');
  await p2.waitForFunction(() => window.ldc?.st.show.functions.length > 0 && document.querySelectorAll('#pads .pad[data-item]').length > 4, { timeout: T(15000) });
  const cdp = await p2.createCDPSession();
  const gesture = async (frames) => {
    const tp = (f) => f.map(([x, y], id) => ({ x, y, id }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(frames[0]) });
    for (const f of frames.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(f) }); await sleep(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
  };
  const line = (x0, y0, x1, y1) => Array.from({ length: 13 }, (_, i) => [[x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12]]);
  const rect = (sel) => p2.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  // Bühne einblenden (am Handy im Bereich Bedienen sonst aus)
  if (!(await rect('.stagebox canvas')).w) { await p2.$eval('#tStage', (b) => b.click()); await sleep(600); }
  const s = await rect('.stagebox canvas');
  const cam = () => p2.evaluate(() => ({ ...window.ldc.st.show.venue.camera }));
  const lsCam = await p2.evaluate(() => localStorage.getItem('ldc.camera'));   /* gleicher Browser wie page: gemerkten Blickwinkel danach zurück */
  const c0 = await cam();
  await gesture(line(s.x + s.w * 0.3, s.y + s.h * 0.5, s.x + s.w * 0.7, s.y + s.h * 0.6));
  const c1 = await cam();
  assert.ok(Math.abs(c1.yaw - c0.yaw) > 0.3, `ein Finger dreht (${c0.yaw} → ${c1.yaw})`);
  await gesture(Array.from({ length: 11 }, (_, i) => { const d = 40 + 14 * i; return [[s.x + s.w / 2 - d / 2, s.y + s.h / 2], [s.x + s.w / 2 + d / 2, s.y + s.h / 2]]; }));
  assert.ok((await cam()).dist < c1.dist * 0.8, 'zwei Finger auseinander zoomen hinein');
  // Kacheln: senkrecht wischen scrollt, schaltet nichts
  const before = await p2.evaluate(() => Object.values(window.ldc.st.running).filter(Boolean).length);
  const pr = await rect('#pads');
  if (await p2.$eval('#pads', (e) => e.scrollHeight > e.clientHeight + 20)) {
    await gesture(line(pr.x + pr.w / 2, pr.y + pr.h * 0.85, pr.x + pr.w / 2, pr.y + pr.h * 0.2));
    assert.ok(await p2.$eval('#pads', (e) => e.scrollTop > 20), 'Kacheln scrollen');
  }
  await sleep(500);
  assert.strictEqual(await p2.evaluate(() => Object.values(window.ldc.st.running).filter(Boolean).length), before, 'Wischen schaltet nichts');
  // Menü: bleibt im Bild und scrollt
  await p2.$eval('#tMenu', (b) => b.click()); await sleep(400);
  const m = await rect('#menu');
  assert.ok(m.y >= 0 && m.y + m.h <= 844, `Menü im Bild (${Math.round(m.y)}–${Math.round(m.y + m.h)})`);
  if (await p2.$eval('#menu', (e) => e.scrollHeight > e.clientHeight + 10)) {
    await gesture(line(m.x + m.w / 2, m.y + m.h - 30, m.x + m.w / 2, m.y + 30));
    assert.ok(await p2.$eval('#menu', (e) => e.scrollTop > 10), 'Menü scrollt');
  }
  await p2.evaluate((c) => { if (c === null) localStorage.removeItem('ldc.camera'); else localStorage.setItem('ldc.camera', c); }, lsCam);
  await p2.close();
});

await step('Layout frei anordnen: Umschalten behält das Aussehen, ziehen setzt an eine freie Stelle (Lücken), am Handy in Leserichtung', async () => {
  await page.click('#areas button[data-area="play"]');
  await page.evaluate(async () => {
    const fns = window.ldc.st.show.functions.slice(0, 4).map((f) => f.id);
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyF');
    layouts.push({ id: 'lyF', name: 'Frei', pages: [{ id: 'pgF', name: 'Frei', items: [{ id: 'fL', type: 'label', text: 'Oben' },
      ...fns.map((f, i) => ({ id: 'fB' + i, type: 'fn', fn: f, label: '', color: '', size: 's', action: 'default' }))] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyF'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyF');
  await page.waitForFunction(() => document.querySelectorAll('#pads .pad[data-item^="fB"]').length === 4, { timeout: T(5000) });
  await page.click('#tEdit');
  const rects = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#pads [data-item]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.item, [r.left, r.top, r.width, r.height].map(Math.round)]; })));
  const r0 = await rects();
  await page.$eval('#pgFree', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  const r1 = await rects();
  /* feines Raster (24 Spalten): Lage und Größe auf einen halben Rasterschritt genau, Nachbarn überlappen nie */
  const tol = await page.evaluate(() => Math.ceil(document.querySelector('#pads').clientWidth / 24 / 2) + 4);
  /* Kanten vergleichen (links, oben, rechts, unten): jede Kante wird für sich gerundet, die Breite kann daher bis zu einem ganzen Schritt abweichen */
  const edges = (q) => [q[0], q[1], q[0] + q[2], q[1] + q[3]];
  for (const id of Object.keys(r0)) assert.ok(edges(r0[id]).every((v, i) => Math.abs(v - edges(r1[id])[i]) <= tol), `${id} sieht gleich aus: ${r0[id]} → ${r1[id]}`);
  const ov = Object.entries(r1).filter(([id]) => id !== 'fL');
  for (const [a1, A] of ov) for (const [b1, B] of ov) if (a1 < b1) assert.ok(A[0] + A[2] <= B[0] + 1 || B[0] + B[2] <= A[0] + 1 || A[1] + A[3] <= B[1] + 1 || B[1] + B[3] <= A[1] + 1, `${a1} und ${b1} überlappen: ${A} / ${B}`);
  // fB0 nach rechts unten in eine Lücke ziehen – die anderen bleiben, wo sie sind
  const b = r1.fB0;
  await page.mouse.move(b[0] + b[2] / 2, b[1] + b[3] / 2); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(b[0] + b[2] / 2 + 70 * i, b[1] + b[3] / 2 + 40 * i);
  await page.mouse.up();
  await page.waitForFunction(() => window.ldc.dbg && !window.ldc.dbg().savePending, { timeout: T(5000) });
  const r2 = await rects();
  assert.ok(r2.fB0[0] - r1.fB0[0] > 300 && r2.fB0[1] - r1.fB0[1] > 150, 'fB0 verschoben ' + r2.fB0);
  for (const id of ['fB1', 'fB2', 'fB3', 'fL']) assert.deepStrictEqual(r2[id], r1[id], id + ' bleibt');
  const saved = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.id === 'lyF')));
  assert.ok(saved.pageOpts?.pgF?.free && saved.place?.fB0, 'frei + Position gespeichert');
  assert.ok(saved.designW >= 900, 'Breite beim Bearbeiten gemerkt: ' + saved.designW);
  // kleinerer Bildschirm (z. B. Pi): verkleinern (Standard) – alles im Bild, gleiche Anordnung
  await page.click('#tEdit');
  await page.setViewport({ width: 860, height: 700, deviceScaleFactor: 1 });
  await page.waitForFunction(() => { const b = document.querySelector('#pads'); return b.classList.contains('free') && b.classList.contains('scaled') && Number(b.style.zoom) < 0.9; }, { timeout: T(5000) });
  const fit = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#pads [data-item]')].map((e) => e.getBoundingClientRect().right)));
  assert.ok(fit <= 862, 'alles im Bild: ' + fit);
  // umbrechen: in Leserichtung wie am Handy; seitlich schieben: Originalbreite
  const setSmall = async (v) => {
    await page.click('#tEdit');
    await page.waitForSelector('#pgSmallWrap:not([hidden]) #pgSmall', { timeout: T(3000) });
    await page.select('#pgSmall', v);
    await page.waitForFunction((x) => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => (r.value.find((l) => l.id === 'lyF').small || 'scale') === x), { timeout: T(5000), polling: 300 }, v);
    await page.click('#tEdit');
  };
  await setSmall('wrap');
  await page.waitForFunction(() => !document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  /* Fenster größer/kleiner: wechselt zwischen frei und umbrochen ohne Neuladen */
  await page.setViewport({ width: 1280, height: 700, deviceScaleFactor: 1 });
  await page.waitForFunction(() => document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  await page.setViewport({ width: 860, height: 700, deviceScaleFactor: 1 });
  await page.waitForFunction(() => !document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  await setSmall('scroll');
  await page.waitForFunction(() => { const b = document.querySelector('#pads'); return b.classList.contains('hscroll') && b.scrollWidth > b.clientWidth + 50; }, { timeout: T(3000) });
  await setSmall('scale');
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.click('#tEdit');
  await page.waitForFunction(() => document.body.classList.contains('editing') && !document.querySelector('#pads').classList.contains('scaled'), { timeout: T(3000) });
  // Handy: in Leserichtung (fB0 steht jetzt ganz unten rechts → als Letztes)
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.waitForFunction(() => !document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  const order = await page.$$eval('#pads [data-item]', (l) => l.map((e) => e.dataset.item));
  assert.deepStrictEqual(order, ['fL', 'fB1', 'fB2', 'fB3', 'fB0']);
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.waitForFunction(() => document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  // zurück ins normale Raster: Reihenfolge wie frei angeordnet
  await page.$eval('#pgFree', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => !document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  assert.deepStrictEqual(await page.$$eval('#pads [data-item]', (l) => l.map((e) => e.dataset.item)), ['fL', 'fB1', 'fB2', 'fB3', 'fB0']);
  await page.click('#tEdit');
  await page.select('#layoutSel', 'auto');
});

await step('Layout: „Verschieben nach …“ unter eine andere Überschrift (normal und frei angeordnet am Handy), nach vorn/hinten', async () => {
  await page.click('#areas button[data-area="play"]');
  await page.evaluate(async () => {
    const fns = window.ldc.st.show.functions.slice(0, 4).map((f) => f.id);
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyM');
    const b = (i) => ({ id: 'mB' + i, type: 'fn', fn: fns[i], label: '', color: '', size: 's', action: 'default' });
    layouts.push({ id: 'lyM', name: 'Verschieben', pages: [{ id: 'pgM', name: 'Verschieben', items: [{ id: 'mA', type: 'label', text: 'Oben' }, b(0), b(1), { id: 'mU', type: 'label', text: 'Unten' }, b(2), b(3)] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyM'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyM');
  await page.waitForFunction(() => document.querySelectorAll('#pads .pad[data-item^="mB"]').length === 4, { timeout: T(5000) });
  await page.click('#tEdit');
  const order = () => page.$$eval('#pads [data-item]', (l) => l.map((e) => e.dataset.item).join(','));
  const moveTo = async (id, dst) => {
    await page.$eval(`#pads [data-item="${id}"]`, (e) => e.scrollIntoView({ block: 'center' }));
    await sleep(100);
    const r = await (await page.$(`#pads [data-item="${id}"]`)).boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
    await page.waitForSelector('#ctxMenu:not([hidden]) [data-ctx="moveto"]', { timeout: T(3000) });
    await clickNow('#ctxMenu [data-ctx="moveto"]');
    await page.waitForSelector(`#ctxMenu:not([hidden]) [data-ctx="mv:${dst}"]`, { timeout: T(3000) });
    await clickNow(`#ctxMenu [data-ctx="mv:${dst}"]`);
    await sleep(300);
  };
  // normal: B0 unter „Unten“ (als erstes Element dort)
  await moveTo('mB0', 'mU');
  assert.strictEqual(await order(), 'mA,mB1,mU,mB0,mB2,mB3');
  // sichtbar wirklich unter „Unten“ (nicht in eine Lücke darüber aufgefüllt)
  const below = await page.evaluate(() => { const u = document.querySelector('#pads [data-item="mU"]').getBoundingClientRect(); return ['mB0', 'mB2', 'mB3'].every((i) => document.querySelector(`#pads [data-item="${i}"]`).getBoundingClientRect().top >= u.bottom - 1); });
  assert.ok(below, 'Kacheln stehen sichtbar unter ihrer Überschrift');
  // frei angeordnet und am Handy: B3 ganz nach oben, B1 unter „Unten“
  await page.$eval('#pgFree', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.waitForFunction(() => !document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  await moveTo('mB3', 'top');
  assert.strictEqual(await order(), 'mB3,mA,mB1,mU,mB0,mB2', 'ganz nach oben (Handy, frei)');
  await moveTo('mB1', 'mU');
  assert.strictEqual(await order(), 'mB3,mA,mU,mB1,mB0,mB2', 'unter „Unten“ (Handy, frei)');
  // nach hinten: B1 hinter B0
  const r = await (await page.$('#pads [data-item="mB1"]')).boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  await page.waitForSelector('#ctxMenu:not([hidden]) [data-ctx="right"]', { timeout: T(3000) });
  await clickNow('#ctxMenu [data-ctx="right"]'); await sleep(300);
  assert.strictEqual(await order(), 'mB3,mA,mU,mB0,mB1,mB2', 'nach hinten (Handy, frei)');
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  // am PC: dieselbe Leserichtung, nichts überlappt
  await page.waitForFunction(() => document.querySelector('#pads').classList.contains('free'), { timeout: T(3000) });
  const boxes = await page.$$eval('#pads [data-item]', (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.item, r.left, r.top, r.right, r.bottom]; }));
  for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(!(a[1] < b[3] - 1 && b[1] < a[3] - 1 && a[2] < b[4] - 1 && b[2] < a[4] - 1), `überlappt: ${a[0]} / ${b[0]}`);
  await page.click('#tEdit');
  await page.select('#layoutSel', 'auto');
});

await step('Raum: Lampe wählen und verschieben, Raum ändern – bleibt nach dem Neuladen erhalten', async () => {
  await page.click('#areas button[data-area="room"]');
  await page.waitForFunction(() => !document.querySelector('#areaRoom').hidden, { timeout: T(3000) });
  await page.evaluate(() => window.ldc.room.select('fx0'));
  await page.waitForFunction(() => !document.querySelector('#fxForm').hidden, { timeout: T(3000) });
  await setVal('#fxForm input[name="x"]', '-3.25');
  await setVal('#fxForm input[name="y"]', '5.5');
  await page.click('#roomWhat button[data-w="room"]');
  await page.waitForFunction(() => !document.querySelector('#roomRoom').hidden && window.ldc.stage.mode === 'plan', { timeout: T(3000) });
  const w0 = await page.evaluate(() => window.ldc.st.show.venue.width);
  await page.evaluate(() => { document.querySelector('#roomSize').open = true; });
  await setVal('#venue_width', String(w0 + 1));
  await page.waitForFunction(() => document.querySelector('#roomSaved').textContent === 'gespeichert', { timeout: T(5000) });
  const extra = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((r) => r.value));
  assert.strictEqual(extra.fixtures['0'].x, -3.25); assert.strictEqual(extra.fixtures['0'].y, 5.5);
  assert.strictEqual(extra.venue.width, w0 + 1);
  await page.reload();
  await page.waitForFunction(() => window.ldc?.st.show.fixtures.length > 0, { timeout: T(15000) });
  const f = await page.evaluate(() => window.ldc.st.show.fixtures.find((x) => x.id === 'fx0'));
  assert.deepStrictEqual([f.x, f.y], [-3.25, 5.5]);
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.width), w0 + 1);
  await page.click('#areas button[data-area="play"]');
});

await step('Raum: mehrere Lampen wählen (Strg+Klick, Rahmen), nur entlang einer Achse ziehen (Grundriss und 3D), Grundriss zoomen und verschieben', async () => {
  // nach dem Neuladen im Schritt davor kann der erste Klick verpuffen (Seite baut noch auf, CI) – bis zu dreimal
  for (let k = 0; k < 3; k++) {
    await page.click('#areas button[data-area="room"]');
    if (await page.waitForFunction(() => !document.querySelector('#areaRoom').hidden, { timeout: T(3000) }).then(() => true, () => false)) break;
    assert.ok(k < 2, 'Bereich Raum öffnet sich nicht');
  }
  await page.click('#roomWhat button[data-w="lamps"]');
  await page.click('#viewMode button[data-v="plan"]');
  await page.click('#planFit');
  await new Promise((r) => setTimeout(r, 300));
  const at = (id) => page.evaluate((i) => {
    const h = window.ldc.stage.hits.find((x) => x.id === i), r = document.querySelector('#stage').getBoundingClientRect();
    return h && { x: r.left + h.x, y: r.top + h.y };
  }, id);
  const pos = () => page.evaluate(() => Object.fromEntries(window.ldc.st.show.fixtures.slice(0, 3).map((f) => [f.id, [f.x, f.y, f.z]])));
  const drag = async (p, dx, dy) => {
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(p.x + dx * i / 5, p.y + dy * i / 5);
    await page.mouse.up(); await new Promise((r) => setTimeout(r, 200));
  };
  // zwei Lampen: Klick + Strg+Klick
  const a = await at('fx1'); await page.mouse.click(a.x, a.y);
  const b = await at('fx2');
  await page.keyboard.down('Control'); await page.mouse.click(b.x, b.y); await page.keyboard.up('Control');
  assert.deepStrictEqual((await page.evaluate(() => window.ldc.room.selection())).sort(), ['fx1', 'fx2']);
  assert.match(await page.$eval('#fxTitle', (e) => e.textContent), /2 Lampen/);
  // Grundriss, nur X: beide gleich weit, Tiefe und Höhe bleiben
  await page.click('#roomAxis button[data-a="x"]');
  let p0 = await pos();
  await drag(await at('fx1'), 40, 30);
  let p1 = await pos();
  const dx1 = p1.fx1[0] - p0.fx1[0];
  assert.ok(Math.abs(dx1) > 0.2, 'quer verschoben');
  assert.ok(Math.abs(p1.fx2[0] - p0.fx2[0] - dx1) < 1e-6, 'zweite Lampe gleich weit');
  for (const id of ['fx1', 'fx2']) assert.deepStrictEqual(p1[id].slice(1), p0[id].slice(1), 'Höhe/Tiefe unverändert');
  assert.deepStrictEqual(p1.fx0, p0.fx0, 'nicht gewählte Lampe bleibt');
  // 3D, nur Höhe
  await page.click('#viewMode button[data-v="3d"]');
  await page.click('#roomAxis button[data-a="y"]');
  await new Promise((r) => setTimeout(r, 300));
  p0 = await pos();
  await drag(await at('fx1'), 0, 40);
  p1 = await pos();
  const dy = p1.fx1[1] - p0.fx1[1];
  assert.ok(Math.abs(dy) > 0.05, '3D: Höhe geändert');
  for (const id of ['fx1', 'fx2']) { assert.strictEqual(p1[id][0], p0[id][0]); assert.strictEqual(p1[id][2], p0[id][2]); }
  assert.deepStrictEqual(await page.evaluate(() => window.ldc.room.selection().sort()), ['fx1', 'fx2'], 'Auswahl bleibt nach dem Ziehen');
  // Anordnen (Leiste erscheint ab zwei gewählten): Reihe quer, zusammen, rückgängig, mittig
  assert.ok(await page.$eval('#arrangeBar', (e) => !e.hidden), 'Leiste „Anordnen“ sichtbar');
  await page.evaluate(() => window.ldc.room.selectMany(['fx0', 'fx1', 'fx2']));
  const P = () => page.evaluate(() => ['fx0', 'fx1', 'fx2'].map((i) => { const f = window.ldc.st.show.fixtures.find((x) => x.id === i); return [f.x, f.y, f.z]; }));
  await page.click('#arrangeBar [data-arr="rowx"]');
  let q = await P();
  assert.ok(q.every((p) => p[2] === q[2][2]), 'Reihe quer: gleiche Tiefe');
  const xs = q.map((p) => p[0]).sort((m, n) => m - n);
  assert.ok(Math.abs((xs[1] - xs[0]) - (xs[2] - xs[1])) < 0.02 && xs[1] - xs[0] > 0.3, 'gleiche Abstände ' + xs);
  await page.click('#arrangeBar [data-arr="gather"]');
  q = await P();
  assert.ok(q.every((p) => p.join() === q[2].join()), 'zusammen: alle an der Stelle des Bezugs');
  await page.click('#arrangeBar [data-arr="undo"]');
  assert.deepStrictEqual((await P()).map((p) => p[0]).sort((m, n) => m - n), xs, 'rückgängig: wieder die Reihe');
  await page.click('#arrangeBar [data-arr="center"]');
  q = await P();
  assert.ok(Math.abs(Math.min(...q.map((p) => p[0])) + Math.max(...q.map((p) => p[0]))) < 0.02, 'mittig: links/rechts gleich');
  await page.click('#arrangeBar [data-arr="aligny"]');
  q = await P();
  assert.ok(q.every((p) => p[1] === q[2][1]), 'gleiche Höhe');
  await page.waitForFunction(() => document.querySelector('#roomSaved').textContent === 'gespeichert', { timeout: T(5000) });
  // Möbel: zwei wählen, Reihe in die Tiefe
  await page.click('#roomWhat button[data-w="room"]');
  const two = await page.evaluate(() => { const e = window.ldc.stage.app.roomEdit; const ids = e.objects.slice(0, 2).map((o) => o.id); e.select(ids); return ids; });
  assert.ok(await page.$eval('#arrangeBar', (e) => !e.hidden) && await page.$eval('#arrangeBar [data-arr="aligny"]', (e) => e.hidden), 'Möbel: Leiste ohne Höhe');
  await page.click('#arrangeBar [data-arr="alignx"]');
  const ox2 = await page.evaluate((ids) => window.ldc.stage.app.roomEdit.objects.filter((o) => ids.includes(o.id)).map((o) => o.x), two);
  assert.strictEqual(ox2[0], ox2[1], 'Möbel: gleiche X');
  await page.click('#arrangeBar [data-arr="undo"]');
  await page.evaluate(() => window.ldc.stage.app.roomEdit.clear());
  await page.click('#roomWhat button[data-w="lamps"]');
  await page.evaluate(() => window.ldc.room.selectMany(['fx1', 'fx2']));
  // Werte im Formular gelten für alle: verschiedene Tiefe → Feld leer „verschieden“; X = 0 setzt beide auf 0
  await page.evaluate(() => { const l = window.ldc.st.show.fixtures; l.find((f) => f.id === 'fx1').z = 3; l.find((f) => f.id === 'fx2').z = 5; window.ldc.room.selectMany(['fx1', 'fx2']); });
  assert.deepStrictEqual(await page.$eval('#fxForm input[name="z"]', (e) => [e.value, e.placeholder]), ['', 'verschieden']);
  await setVal('#fxForm input[name="x"]', '0');
  assert.deepStrictEqual(await page.evaluate(() => ['fx1', 'fx2'].map((i) => window.ldc.st.show.fixtures.find((f) => f.id === i).x)), [0, 0], 'X für beide');
  // Grundriss zoomen (Rad), verschieben (rechte Taste), einpassen
  await page.click('#roomAxis button[data-a=""]');
  await page.click('#viewMode button[data-v="plan"]');
  const box = await page.$eval('#stage', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2);
  await page.mouse.wheel({ deltaY: -400 });
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(await page.evaluate(() => window.ldc.stage.planView.zoom > 1.3), 'herangezoomt');
  const ox = await page.evaluate(() => window.ldc.stage.planView.ox);
  await page.mouse.move(box.x + 10, box.y + 10); await page.mouse.down({ button: 'right' });
  await page.mouse.move(box.x + 60, box.y + 40); await page.mouse.up({ button: 'right' });
  assert.ok(await page.evaluate((o) => Math.abs(window.ldc.stage.planView.ox - o - 50) < 2, ox), 'verschoben');
  await page.click('#planFit');
  assert.strictEqual(await page.evaluate(() => window.ldc.stage.planView.zoom), 1);
  // Rahmen über das ganze Bild wählt alle Lampen
  await new Promise((r) => setTimeout(r, 200));
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); /* Ecken sind abgerundet */
  await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2); await page.mouse.move(box.x + box.w - 20, box.y + box.h - 20); await page.mouse.up();
  const nSel = await page.evaluate(() => window.ldc.room.selection().length), nFx = await page.evaluate(() => window.ldc.st.show.fixtures.length);
  assert.strictEqual(nSel, nFx, 'Rahmen wählt alle Lampen');
  // Möbel: nur Tiefe
  await page.click('#roomWhat button[data-w="room"]');
  assert.ok(await page.$eval('#roomAxis button[data-a="y"]', (e) => e.hidden), 'Möbel: keine Höhe');
  await page.click('#roomAxis button[data-a="z"]');
  await new Promise((r) => setTimeout(r, 300));
  const obj = await page.evaluate(() => {
    const s = window.ldc.stage, r = document.querySelector('#stage').getBoundingClientRect();
    const o = s.app.roomEdit.objects.find((q) => { const [x, y] = s.pp(q.x, q.z); return q.w * s.ps > 20 && q.d * s.ps > 12 && !s.hits.some((h) => Math.hypot(h.x - x, h.y - y) < 30); });
    const [x, y] = s.pp(o.x, o.z); return { id: o.id, x: r.left + x, y: r.top + y, ox: o.x, oz: o.z };
  });
  await drag(obj, 50, 30);
  const o2 = await page.evaluate((id) => window.ldc.stage.app.roomEdit.objects.find((q) => q.id === id), obj.id);
  assert.strictEqual(o2.x, obj.ox, 'Möbel: X bleibt');
  assert.ok(Math.abs(o2.z - obj.oz) > 0.05, 'Möbel: in der Tiefe verschoben');
  await page.click('#roomAxis button[data-a=""]');
  await page.click('#roomWhat button[data-w="lamps"]');
  await page.click('#areas button[data-area="play"]');
});

await step('Raum in 3D: Möbel antippen, mit Strg mehrere, nur in der Tiefe ziehen, Entf löscht nicht ohne Auswahl', async () => {
  await page.click('#areas button[data-area="room"]');
  await page.waitForFunction(() => !document.querySelector('#areaRoom').hidden, { timeout: T(3000) });
  await page.click('#roomWhat button[data-w="room"]');
  await page.click('#viewMode button[data-v="3d"]');
  await new Promise((r) => setTimeout(r, 400));
  // zwei Möbel finden, deren Oberseite im Bild auf sie selbst zeigt (nicht verdeckt)
  const pick = await page.evaluate(() => {
    const s = window.ldc.stage, r = document.querySelector('#stage').getBoundingClientRect(), out = [];
    for (const o of s.app.roomEdit.objects) {
      const p = s.project([o.x, o.y + o.h, o.z]); if (!p || p[0] < 5 || p[1] < 5 || p[0] > s.W - 5 || p[1] > s.H - 5) continue;
      if (s.objAt3d(p[0], p[1]) === o && !s.hits.some((h) => Math.hypot(h.x - p[0], h.y - p[1]) < 20)) out.push({ id: o.id, x: r.left + p[0], y: r.top + p[1], ox: o.x, oz: o.z });
      if (out.length === 2) break;
    }
    return out;
  });
  assert.strictEqual(pick.length, 2, 'zwei Möbel sichtbar');
  await page.mouse.click(pick[0].x, pick[0].y);
  await page.keyboard.down('Control'); await page.mouse.click(pick[1].x, pick[1].y); await page.keyboard.up('Control');
  assert.deepStrictEqual((await page.evaluate(() => [...window.ldc.stage.app.roomEdit.sel])).sort(), [pick[0].id, pick[1].id].sort());
  await page.click('#roomAxis button[data-a="z"]');
  const p0 = await page.evaluate((ids) => ids.map((i) => { const o = window.ldc.stage.app.roomEdit.objects.find((q) => q.id === i); return [o.x, o.z]; }), [pick[0].id, pick[1].id]);
  await page.mouse.move(pick[0].x, pick[0].y); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(pick[0].x + 10 * i, pick[0].y + 8 * i);
  await page.mouse.up(); await new Promise((r) => setTimeout(r, 200));
  const p1 = await page.evaluate((ids) => ids.map((i) => { const o = window.ldc.stage.app.roomEdit.objects.find((q) => q.id === i); return [o.x, o.z]; }), [pick[0].id, pick[1].id]);
  assert.ok(p1.every((p, i) => p[0] === p0[i][0]), 'X bleibt: ' + JSON.stringify([p0, p1]));
  const dz = p1[0][1] - p0[0][1];
  assert.ok(Math.abs(dz) >= 0.1 && Math.abs(p1[1][1] - p0[1][1] - dz) < 0.011, 'beide gleich weit in der Tiefe: ' + JSON.stringify([p0, p1]));
  await page.waitForFunction(() => document.querySelector('#roomSaved').textContent === 'gespeichert', { timeout: T(5000) });
  // Rückgängig (Strg+Z) stellt die Lage wieder her
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  const p2 = await page.evaluate((ids) => ids.map((i) => { const o = window.ldc.stage.app.roomEdit.objects.find((q) => q.id === i); return [o.x, o.z]; }), [pick[0].id, pick[1].id]);
  assert.deepStrictEqual(p2, p0, 'Strg+Z');
  await sleep(100); await page.waitForFunction(() => document.querySelector('#roomSaved').textContent === 'gespeichert', { timeout: T(5000) });   // Rückgängig ist gespeichert
  await page.click('#roomAxis button[data-a=""]');
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.$eval('#arrangeBar', (e) => e.getBoundingClientRect().height), 0, 'Leiste „Anordnen“ ohne Auswahl wirklich unsichtbar');
  await page.click('#roomWhat button[data-w="lamps"]');
  await page.click('#areas button[data-area="play"]');
});

await step('Raum: eigenes 3D-Modell (.obj) einlesen, im Projekt gespeichert, in 3D und Grundriss gezeigt, wieder entfernt', async () => {
  // Pyramide: viereckige Grundfläche (Vieleck) und Seiten mit negativen Indizes, dazu Normalen/UV, die ignoriert werden
  const objFile = os.tmpdir() + '/LDC-Pyramide.obj';
  fs.writeFileSync(objFile, ['# Testpyramide', 'o Pyramide', 'v -1 0 -1', 'v 1 0 -1', 'v 1 0 1', 'v -1 0 1', 'v 0 3 0', 'vn 0 1 0', 'vt 0 0',
    'usemtl Holz', 'f 1/1/1 2/1/1 3/1/1 4/1/1', 'f -5 -1 -4', 'f -4 -1 -3', 'f -3 -1 -2', 'f -2 -1 -5', ''].join('\n'));
  const e0 = errors.length;
  await page.click('#areas button[data-area="room"]');
  await page.waitForFunction(() => !document.querySelector('#areaRoom').hidden, { timeout: T(3000) });
  await page.click('#roomWhat button[data-w="room"]');
  await page.waitForFunction(() => !document.querySelector('#roomRoom').hidden, { timeout: T(3000) });
  const nObj = await page.evaluate(() => window.ldc.st.show.venue.objects.length);
  await (await page.$('#meshFile')).uploadFile(objFile);
  await page.waitForFunction(() => (window.ldc.st.show.venue.meshes || []).length === 1, { timeout: T(5000), polling: 200 });
  const m = await page.evaluate(() => {
    const v = window.ldc.st.show.venue, me = v.meshes[0], o = v.objects.find((x) => x.type === 'model');
    return { t: me.t, n: me.n, size: me.size, name: me.name, o: o && { id: o.id, mesh: o.mesh, w: o.w, h: o.h, sel: window.ldc.stage.app.roomEdit.sel.has(o.id) } };
  });
  assert.strictEqual(m.t, 6, 'Vieleck aufgefächert: 2 + 4 Dreiecke: ' + JSON.stringify(m));
  assert.strictEqual(m.n, 5);
  assert.ok(Math.abs(m.size[0] - 4 / 3) < 0.002 && m.size[1] === 2 && Math.abs(m.size[2] - 4 / 3) < 0.002, 'größte Kante 2 m: ' + JSON.stringify(m.size));
  assert.strictEqual(m.name, 'LDC-Pyramide');
  assert.ok(m.o && m.o.sel && m.o.h === 2, 'Objekt eingesetzt und gewählt: ' + JSON.stringify(m.o));
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.objects.length), nObj + 1);
  // im Projekt gespeichert (project.extra „simulator“)
  await page.waitForFunction((id) => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((r) => {
    const v = r.value?.venue; return !!v && v.meshes?.length === 1 && v.meshes[0].t === 6 && typeof v.meshes[0].v === 'string' && v.objects.some((o) => o.id === id && o.type === 'model');
  }), { timeout: T(5000), polling: 300 }, m.o.id);
  // Maßstab im Formular: Höhe 3 m
  await setVal('#objEdit [data-o="mh"]', '3');
  assert.strictEqual(await page.evaluate((id) => window.ldc.st.show.venue.objects.find((o) => o.id === id).h, m.o.id), 3, 'Höhe über den Maßstab');
  // 3D: zeichnen ohne Fehler, Licht trifft die echte Form (Spitze mitten über der Grundfläche, Rand niedriger)
  await page.click('#viewMode button[data-v="3d"]');
  await sleep(600);
  const ray = await page.evaluate((id) => {
    const s = window.ldc.stage, o = s.venue.objects.find((x) => x.id === id);
    const top = s.raycast([o.x + 0.02, 20, o.z + 0.01], [0, -1, 0], 40), side = s.raycast([o.x + o.w / 2 - 0.1, 20, o.z], [0, -1, 0], 40);
    const faces = []; s.setupCamera(); s.modelFaces(o, faces);
    return { top: top && top.p[1] - o.y, side: side && side.p[1] - o.y, faces: faces.length };
  }, m.o.id);
  assert.ok(ray.top > 2.9 && ray.side >= 0 && ray.side < 0.5, 'Strahl trifft die Pyramide: ' + JSON.stringify(ray));
  await page.click('#viewMode button[data-v="plan"]');
  await sleep(400);
  assert.deepStrictEqual(errors.slice(e0), [], 'keine Fehler beim Zeichnen');
  // Drehen (R) dreht das Modell mit
  await page.evaluate((id) => window.ldc.stage.app.roomEdit.select([id]), m.o.id);
  await page.keyboard.press('r');
  assert.strictEqual(await page.evaluate((id) => window.ldc.st.show.venue.objects.find((o) => o.id === id).rot, m.o.id), 90);
  // entfernen: Objekt weg, nicht mehr benutztes Modell fällt beim Speichern aus dem Projekt
  await page.keyboard.press('Delete');
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.objects.filter((o) => o.type === 'model').length), 0);
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((r) => {
    const v = r.value?.venue; return !!v && !(v.meshes || []).length && !v.objects.some((o) => o.type === 'model');
  }), { timeout: T(5000), polling: 300 });
  // ungültige Datei: klare Meldung, nichts eingefügt
  fs.writeFileSync(objFile, 'v 0 0 0\nv 1 0 0\n');
  await (await page.$('#meshFile')).uploadFile(objFile);
  await page.waitForFunction(() => /keine Flächen/.test(document.querySelector('#banner')?.textContent || ''), { timeout: T(3000) });
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.objects.length), nObj);
  await page.click('#roomWhat button[data-w="lamps"]');
  await page.click('#areas button[data-area="play"]');
});

await step('Neu: Planer 📷 Licht als Szene; Ablauf Countdown + Pause; Ablauf-Element Schritte bearbeiten/überspringen', async () => {
  const scenes = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Scene').slice(0, 3)));
  // Planer: Licht an, 📷 → Szene „Testlied Kamera“ angelegt und zugeordnet
  await page.evaluate((i) => window.ldc.api.call('function.start', { id: i }), scenes[0].id); await sleep(600);
  await page.click('#areas button[data-area="setup"]'); await subnav('planner');
  await page.waitForSelector('#setupPlanner [data-def] option[value]:not([value=""])', { timeout: T(5000) });
  await clickNow('#setupPlanner [data-pnew]');
  await clickNow('#setupPlanner [data-add]');
  await page.evaluate(() => { const e = document.querySelector('#setupPlanner [data-rows] tr[data-i="0"] [data-t]'); e.value = 'Testlied Kamera'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await clickNow('#setupPlanner [data-rows] tr[data-i="0"] [data-cap]');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name === 'Testlied Kamera' && f.type === 'Scene')), { timeout: T(5000), polling: 300 });
  const capId = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.name === 'Testlied Kamera').id));
  await page.waitForFunction((i) => document.querySelector('#setupPlanner [data-rows] tr[data-i="0"] [data-m]').value === String(i), { timeout: T(5000) }, capId);
  assert.ok((await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), capId)).values.length > 0, 'Szene enthält das Licht');
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  // Ablauf mit fester Haltezeit: Countdown und Pause im Bereich „Ablauf“
  const ch = await page.evaluate((ids) => window.ldc.api.call('chaser.create', { name: 'Countdown-Test', steps: ids.map((id, i) => ({ function: id, hold: 20000, note: 'S' + (i + 1) })) }), scenes.map((x) => x.id));
  await page.waitForFunction((n) => window.ldc.st.fnList?.some((f) => f.name === n), { timeout: T(8000) }, 'Countdown-Test');
  await page.evaluate((i) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: i })), ch.id);
  await page.click('#areas button[data-area="cue"]');
  await page.waitForFunction((i) => document.querySelector('#cueSel').value === String(i), { timeout: T(5000) }, ch.id);
  await clickNow('#cueGo');
  await page.waitForFunction(() => !document.querySelector('#cueTimer').hidden && /noch \d+ s/.test(document.querySelector('#cueTimerText').textContent), { timeout: T(5000) });
  await clickNow('#cuePause');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.paused), { timeout: T(5000), polling: 300 }, ch.id);
  await page.waitForFunction(() => /angehalten/.test(document.querySelector('#cueTimerText').textContent), { timeout: T(3000) });
  // deutlich sichtbar: Hinweis „Angehalten“, Karte „Jetzt“ markiert, Knopf zeigt ▶
  assert.ok(await page.evaluate(() => !document.querySelector('#cuePaused').hidden && document.querySelector('#areaCue .cuecard.cur').classList.contains('paused')
    && document.querySelector('#cuePause').classList.contains('paused') && /Fortsetzen/.test(document.querySelector('#cuePause').getAttribute('aria-label'))), 'Pause sichtbar');
  const t1 = await page.$eval('#cueTimerText', (e) => e.textContent); await sleep(1500);
  assert.strictEqual(await page.$eval('#cueTimerText', (e) => e.textContent), t1, 'angehalten: Zeit läuft nicht weiter');
  await clickNow('#cuePause');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => !c.paused), { timeout: T(5000), polling: 300 }, ch.id);
  await page.waitForFunction(() => document.querySelector('#cuePaused').hidden, { timeout: T(3000) });
  // angehalten + „Weiter“: setzt fort und geht zum nächsten Schritt
  await clickNow('#cuePause');
  await page.waitForFunction(() => !document.querySelector('#cuePaused').hidden, { timeout: T(3000) });
  await clickNow('#cueGo');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => !c.paused && c.step === 1), { timeout: T(5000), polling: 300 }, ch.id);
  await page.waitForFunction(() => document.querySelector('#cuePaused').hidden, { timeout: T(3000) });
  await clickNow('#cueBack');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.step === 0), { timeout: T(5000), polling: 300 }, ch.id);
  // Pause auch bei Schritten „bis Weiter“ (ohne Countdown) neben Weiter/Stopp
  const chW = await page.evaluate((ids) => window.ldc.api.call('chaser.create', { name: 'BisWeiter-Test', steps: ids.map((id) => ({ function: id, hold: null })) }), scenes.map((x) => x.id));
  await page.waitForFunction((n) => window.ldc.st.fnList?.some((f) => f.name === n), { timeout: T(8000) }, 'BisWeiter-Test');
  await page.evaluate((i) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: i })), chW.id);
  await page.waitForFunction((i) => document.querySelector('#cueSel').value === String(i), { timeout: T(5000) }, chW.id);
  await page.waitForFunction(() => document.querySelector('#cuePause').disabled, { timeout: T(3000) }).catch(() => assert.fail('Pause aus, solange der Ablauf nicht läuft'));
  await clickNow('#cueGo');
  await page.waitForFunction(() => !document.querySelector('#cuePause').disabled && document.querySelector('#cuePause').getBoundingClientRect().height > 0, { timeout: T(5000) });
  assert.ok(await page.$eval('#cueTimer', (e) => e.hidden), 'kein Countdown bei „bis Weiter“');
  await clickNow('#cuePause');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.paused), { timeout: T(5000), polling: 300 }, chW.id);
  await page.waitForFunction(() => !document.querySelector('#cuePaused').hidden, { timeout: T(3000) });
  await page.evaluate((i) => Promise.all([window.ldc.api.call('function.stopAll'), window.ldc.api.call('function.delete', { id: i })]), chW.id);
  await page.evaluate((i) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: i })), ch.id);
  await page.waitForFunction((i) => document.querySelector('#cueSel').value === String(i), { timeout: T(5000) }, ch.id);
  await clickNow('#cueGo');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running), { timeout: T(5000), polling: 300 }, ch.id);
  // Layout-Element Ablauf mit Schrittliste: überspringen, bearbeiten (umordnen, Notiz)
  await page.evaluate(async (fid) => {
    const f = window.ldc.st.show.functions.find((x) => x.qlcFid === fid);
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyCd');
    layouts.push({ id: 'lyCd', name: 'Countdown', pages: [{ id: 'pgCd', name: 'C', items: [{ id: 'wCd', type: 'cue', fn: f.id, size: 'b', steps: true }] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  }, ch.id);
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyCd'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyCd');
  await page.waitForSelector('.widget[data-item="wCd"] [data-cueskip]', { timeout: T(5000) });
  assert.ok(await page.$eval('.widget[data-item="wCd"] .wcuetimer', (e) => !e.hidden), 'Countdown im Element');
  await tapNow('.widget[data-item="wCd"] [data-cueskip]');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.step === 2), { timeout: T(5000), polling: 300 }, ch.id);
  // Pause im Element: Knopf neben Weiter/Stopp, Hinweis „Angehalten“ und lila Rahmen
  // antippen, bis der Zustand stimmt (auf langsamen Rechnern kann ein Tipp während des Neuzeichnens verpuffen)
  const tapUntil = async (sel, cond, what) => {
    for (let k = 0; k < 3; k++) {
      await tapNow(sel);
      if (await page.waitForFunction(cond, { timeout: T(4000) }).then(() => true, () => false)) return;
    }
    assert.fail(what);
  };
  await tapUntil('.widget[data-item="wCd"] .wrow .wpause', () => { const w = document.querySelector('.widget[data-item="wCd"]'); return w.classList.contains('cuepaused') && !w.querySelector('.wcuepaused').hidden && w.querySelector('.wpause').textContent === '▶'; }, 'Element angehalten');
  await tapUntil('.widget[data-item="wCd"] .wrow .wpause', () => !document.querySelector('.widget[data-item="wCd"]').classList.contains('cuepaused'), 'Element fortgesetzt');
  await tapUntil('.widget[data-item="wCd"] [data-cueedit]', () => !!document.querySelector('.widget[data-item="wCd"] [data-cuemv="0:1"]'), 'Element: Schritte bearbeiten');
  // Schritt 1 nach unten: nur erneut tippen, solange die Reihenfolge noch unverändert ist (ein Tipp während des Neuzeichnens
  // der Liste kann verpuffen; ein zweiter erfolgreicher Tipp würde zurücktauschen)
  const order = () => page.evaluate((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.steps.map((x) => x.note).join()), ch.id);
  for (let k = 0; k < 3 && (await order()) === 'S1,S2,S3'; k++) {
    await page.waitForSelector('.widget[data-item="wCd"] [data-cuemv="0:1"]:not([disabled])', { timeout: T(3000) });
    await tapNow('.widget[data-item="wCd"] [data-cuemv="0:1"]');
    await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.steps.map((x) => x.note).join() !== 'S1,S2,S3'), { timeout: T(3000), polling: 300 }, ch.id).catch(() => {});
  }
  assert.strictEqual(await order(), 'S2,S1,S3', 'Schritt 1 nach unten verschoben');
  await page.waitForSelector('.widget[data-item="wCd"] [data-cuenote="2"]', { timeout: T(3000) });
  await setVal('.widget[data-item="wCd"] [data-cuenote="2"]', 'Segen');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.steps[2].note === 'Segen'), { timeout: T(5000), polling: 300 }, ch.id);
  // von „außen“ gestoppt (anderes Gerät): das Ablauf-Element merkt es sofort
  await page.evaluate((i) => window.ldc.api.call('cue.go', { id: i }), ch.id);
  await page.waitForFunction(() => /\d+\. /.test(document.querySelector('.widget[data-item="wCd"] .wcuenow')?.textContent || ''), { timeout: T(5000) });
  await page.evaluate((i) => window.ldc.api.call('cue.stop', { id: i }), ch.id);
  await page.waitForFunction(() => /noch nicht gestartet/.test(document.querySelector('.widget[data-item="wCd"] .wcuenow')?.textContent || ''), { timeout: T(5000) });
  await page.evaluate((i) => Promise.all([window.ldc.api.call('function.stopAll'), window.ldc.api.call('function.delete', { id: i })]), ch.id);
  await page.select('#layoutSel', 'auto');
});

await step('Neu: Live – Lampe antippen (Details, nur diese Lampe freigeben); große Farbauswahl im Schnellzugriff; Warnung bei Server-Neustart', async () => {
  const fx = await page.evaluate(() => window.ldc.st.show.fixtures.find((f) => f.channels.some((c) => c.role === 'red')));
  await page.evaluate((q) => window.ldc.api.call('engine.override.set', { key: 'quick-lamptest', values: [{ fixture: q, channel: 0, value: 200 }] }), fx.qlcId);
  await page.click('#areas button[data-area="live"]');
  await page.select('#lampGroup', '');
  await page.waitForSelector(`#lampList .lamp[data-fid="${fx.id}"]`, { timeout: T(5000) });
  await clickNow(`#lampList .lamp[data-fid="${fx.id}"]`);
  await page.waitForSelector('#dlgLamp[open] .lampch tbody tr', { timeout: T(3000) });
  assert.strictEqual(await page.$$eval('#dlgLamp .lampch tbody tr', (l) => l.length), fx.channels.length, 'alle Kanäle');
  await clickNow('#dlgLamp [data-lrel]');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.includes('quick-lamptest')), { timeout: T(5000), polling: 300 });
  await clickNow('#dlgLamp [data-lclose]');
  // Schnellzugriff: eigene Farbe über die große Farbauswahl
  await page.click('#areas button[data-area="play"]');
  await clickNow('#tQuick');
  await page.waitForSelector('#qGroups button[data-g]', { timeout: T(5000) });
  await clickNow('#qGroups button[data-g]');
  let c = null;
  // die Leiste kann sich gerade neu zeichnen (dann landet die Wahl am alten Feld) – einmal wiederholen
  for (let i = 0; i < 2; i++) {
    await page.waitForSelector('#qCustom', { timeout: T(3000) }); await sleep(300);
    await clickNow('#qCustom');
    await page.waitForSelector('.colorpop:not([hidden]) .cpgrid.big .cpsw', { timeout: T(3000) });
    c = await page.$eval('.colorpop .cpgrid.big .cpsw:nth-child(3)', (b) => b.dataset.c);
    await clickNow('.colorpop .cpgrid.big .cpsw:nth-child(3)');
    const ok = await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => e.overrides.some((k) => k.startsWith('quick-'))), { timeout: T(4000), polling: 300 }).then(() => true, () => false);
    if (ok) break;
    assert.ok(i === 0, 'eigene Farbe im Schnellzugriff wirkt');
  }
  assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ldc.recentColors'))[0]), c);
  await page.evaluate(() => window.ldc.api.call('engine.releaseAll'));
  await page.evaluate(() => document.querySelector('#tQuick').click());
  // Warnung: andere Startzeit des Servers beim Wiederverbinden → Hinweis „neu gestartet“
  await page.evaluate(() => { localStorage.setItem('ldc.serverStarted', '1'); window.ldc.api.drop(); });
  await page.waitForFunction(() => /neu gestartet/.test(window.ldc.alerts.log()[0]?.text || ''), { timeout: T(10000) });
  await page.waitForFunction(() => window.ldc.api.connected, { timeout: T(10000) });
});

await step('Neu: Layout Rückgängig/Wiederholen; Taste und MIDI an der Kachel anlernen; Szenen vergleichen, Verlauf mit drei Farben und Helligkeit, Vorlage, Vorschau im Raumbild', async () => {
  const fns = await page.evaluate(() => window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.id));
  await page.evaluate(async (ids) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyU');
    layouts.push({ id: 'lyU', name: 'Undo', pages: [{ id: 'pgU', name: 'U', items: ids.map((id, i) => ({ id: 'u' + i, type: 'fn', fn: id, label: '', color: '', size: 's', action: 'default' })) }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  }, fns);
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyU'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyU');
  await page.waitForSelector('#pads .pad[data-item="u0"]', { timeout: T(5000) });
  await page.click('#tEdit');
  const order = () => page.$$eval('#pads [data-item]', (l) => l.map((e) => e.dataset.item).join());
  await rightClickRetry('#pads .pad[data-item="u0"]');
  await clickNow('#ctxMenu [data-ctx="right"]'); await sleep(300);
  assert.strictEqual(await order(), 'u1,u0,u2');
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await sleep(300);
  assert.strictEqual(await order(), 'u0,u1,u2', 'Strg+Z');
  await clickNow('#editBar [data-e="redo"]'); await sleep(300);
  assert.strictEqual(await order(), 'u1,u0,u2', 'Wiederholen');
  // Taste anlernen (Tastatur) und MIDI anlernen (Eingang simuliert)
  await rightClickRetry('#pads .pad[data-item="u2"]');
  await clickNow('#ctxMenu [data-ctx="learn"]');
  await page.waitForSelector('dialog.learndlg[open]', { timeout: T(3000) });
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.ldc.st.layouts.find((l) => l.id === 'lyU')?.keys?.u2 === 'q', { timeout: T(3000) });
  await rightClickRetry('#pads .pad[data-item="u1"]');
  await clickNow('#ctxMenu [data-ctx="learn"]');
  await page.waitForSelector('dialog.learndlg[open]', { timeout: T(3000) });
  await sleep(300);
  await page.evaluate(() => window.ldc.api.call('input.simulate', { universe: 1, channel: 77, value: 127 }));
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'inputs' }).then((r) => (r.value || []).some((m) => m.universe === 1 && m.channel === 77 && m.action === 'toggle')), { timeout: T(5000), polling: 300 });
  await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'inputs' }).then((r) => window.ldc.api.call('project.extra.set', { key: 'inputs', value: (r.value || []).filter((m) => m.channel !== 77) })));
  await page.click('#tEdit');
  await page.select('#layoutSel', 'auto');
  // Szenen-Editor: vergleichen, Verlauf mit drei Farben und Helligkeit, Vorlage, Vorschau im Raumbild
  const gl = await page.evaluate(async () => { const rgb = new Set(window.ldc.st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue')).map((f) => f.qlcId)); return (await window.ldc.api.call('group.list')).filter((g) => g.fixtures.length >= 3 && g.fixtures.every((id) => rgb.has(id))); });
  const g = gl[0]; assert.ok(g, 'Farb-Gruppe mit 3+ Lampen');
  const sc = await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Verlauf3-Test' }));
  await page.click('#areas button[data-area="setup"]'); await subnav('scenes');
  await page.waitForFunction((n) => [...document.querySelectorAll('#scList button')].some((b) => b.textContent.startsWith(n)), { timeout: T(8000) }, 'Verlauf3-Test');
  await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Verlauf3-Test', { timeout: T(5000) });
  await addToScene({ group: g.id });
  await page.waitForSelector(`#scEdit .scgcard[data-grp="${g.id}"] [data-gadd]`, { timeout: T(5000) });
  await clickNow(`#scEdit .scgcard[data-grp="${g.id}"] [data-gadd]`);
  await page.evaluate((gid) => { const c = document.querySelector(`.scgcard[data-grp="${gid}"]`); const s3 = c.querySelectorAll('[data-gs]'); s3[0].value = '#ff0000'; s3[1].value = '#00ff00'; s3[2].value = '#0000ff'; c.querySelector('[data-gdir]').value = 'dmxup'; c.querySelector('[data-gbr]').value = 'up'; c.querySelector('.grplevel').value = '255'; }, g.id);
  await clickNow(`#scEdit [data-gapply="${g.id}"]`);
  const r = await page.evaluate((ids) => ids.map((id) => { const s2 = document.querySelector(`.scfx[data-fx="${id}"]`); return s2 && [s2.querySelector('.fxcolor').value, Number(s2.querySelector('.fxlevel').value)]; }).filter(Boolean), g.fixtures);
  const byAddr = await page.evaluate((ids) => window.ldc.api.call('fixture.list').then((l) => l.filter((f) => ids.includes(f.id)).sort((a, b) => (a.universe - b.universe) || (a.address - b.address)).map((f) => f.id)), g.fixtures);
  const col = (id) => r[g.fixtures.indexOf(id)];
  assert.strictEqual(col(byAddr[0])[0], '#ff0000'); assert.strictEqual(col(byAddr[byAddr.length - 1])[0], '#0000ff');
  assert.ok(col(byAddr[0])[1] < col(byAddr[byAddr.length - 1])[1], 'heller werdend: ' + JSON.stringify(r));
  // danach „Helligkeit gleich“: alle Lampen wieder gleich hell (vorher blieb der Verlauf stehen)
  await page.evaluate((gid) => { const c = document.querySelector(`.scgcard[data-grp="${gid}"]`); c.querySelector('[data-gbr]').value = 'flat'; }, g.id);
  await clickNow(`#scEdit [data-gapply="${g.id}"]`);
  const flat = await page.evaluate((ids) => ids.map((id) => Number(document.querySelector(`.scfx[data-fx="${id}"] .fxlevel`)?.value)).filter((x) => !Number.isNaN(x)), g.fixtures);
  assert.ok(flat.length >= 3 && flat.every((x) => x === flat[0]) && flat[0] > 0, 'Helligkeit gleich: ' + JSON.stringify(flat));
  await page.evaluate((gid) => { const c = document.querySelector(`.scgcard[data-grp="${gid}"]`); c.querySelector('[data-gbr]').value = 'up'; }, g.id);
  await clickNow(`#scEdit [data-gapply="${g.id}"]`);
  dialogAnswer = { prompt: 'Ampel' };
  await clickNow(`#scEdit .scgcard[data-grp="${g.id}"] [data-gsave]`);
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'gradients' }).then((x) => (x.value || []).some((t) => t.name === 'Ampel' && t.stops.length === 3 && t.bright === 'up')), { timeout: T(5000), polling: 300 });
  dialogAnswer = {};
  // Vorschau im Raumbild: Szenenwerte stehen im Store des Raumbilds, obwohl die Szene nicht läuft
  await page.waitForFunction((i) => window.ldc.api.call('scene.get', { id: i }).then((x) => x.values.some((v) => v.value > 0)), { timeout: T(5000), polling: 300 }, sc.id);
  await page.$eval('#scPrev', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.body.classList.contains('scpreviewing') && !!window.ldc.st.preview, { timeout: T(3000) });
  const pv = await page.evaluate(async (i) => {
    const s2 = await window.ldc.api.call('scene.get', { id: i }), fl = await window.ldc.api.call('fixture.list');
    const v = s2.values.find((x) => x.value > 0), f = fl.find((x) => x.id === v.fixture);
    return [window.ldc.stage.app.store.get(f.universe)[f.address - 1 + v.channel], v.value, window.ldc.st.store.get(f.universe)[f.address - 1 + v.channel]];
  }, sc.id);
  assert.strictEqual(pv[0], pv[1], 'Raumbild zeigt die Szene: ' + JSON.stringify(pv));
  await page.$eval('#scPrev', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  // Vergleichen: Tabelle mit Unterschieden
  await clickNow('#scCmp');
  await page.waitForSelector('#scCmpBox .cmptable tbody tr', { timeout: T(5000) });
  assert.ok(await page.$$eval('#scCmpBox .cmptable tbody tr', (l) => l.length) >= 1);
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sc.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Neu: automatische Sicherung im Projekte-Dialog (jetzt sichern, Liste)', async () => {
  await clickNow('#tMenu'); await clickNow('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open]');
  await page.$eval('#pjAuto', (d) => { d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForFunction(() => document.querySelector('#pjAutoList li'), { timeout: T(5000) });
  const before = await page.$$eval('#pjAutoList [data-autorestore]', (l) => l.length);
  await clickNow('#pjAutoNow');
  await page.waitForFunction((n) => document.querySelectorAll('#pjAutoList [data-autorestore]').length > n || document.querySelectorAll('#pjAutoList [data-autorestore]').length >= 10, { timeout: T(5000) }, before);
  await page.evaluate(() => document.querySelector('#dlgProjects').close());
});

await step('Gerät ersetzen: ⇄ in der Gerätetabelle, Vorschau (übernommen, ergänzt, DMX), ersetzen, ↶ rückgängig', async () => {
  const fx = (await page.evaluate(() => window.ldc.api.call('fixture.add', { manufacturer: 'Generic', model: 'Generic RGBW', mode: 'RGBW', name: 'Tausch-Lampe', universe: 1, address: 400 }))).fixtures[0];
  const sc = await page.evaluate((id) => window.ldc.api.call('scene.create', { name: 'Tausch-Szene', values: [{ fixture: id, channel: 0, value: 200 }] }), fx.id);
  await page.click('#areas button[data-area="setup"]'); await subnav('patch');
  await page.waitForSelector(`#fxRows tr[data-id="${fx.id}"] [data-repl]`, { timeout: T(8000) });
  await clickNow(`#fxRows tr[data-id="${fx.id}"] [data-repl]`);
  await page.waitForSelector('#dlgFxRepl[open]', { timeout: T(3000) });
  await setVal('#frSearch', 'par 36 cob rgbw');
  await page.waitForFunction(() => [...document.querySelectorAll('#frHits button[data-hit]')].some((b) => /PAR 36 COB RGBW/.test(b.textContent)), { timeout: T(5000) });
  await page.evaluate(() => [...document.querySelectorAll('#frHits button[data-hit]')].find((b) => /PAR 36 COB RGBW/.test(b.textContent)).click());
  await page.waitForFunction(() => [...document.querySelectorAll('#frMode option')].some((o) => o.value === '8 Channel'), { timeout: T(5000) });
  await page.evaluate(() => { const s = document.querySelector('#frMode'); s.value = '8 Channel'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => !document.querySelector('#frOk').disabled && /Ergänzt:.*Dimmer/.test(document.querySelector('#frPreview').textContent), { timeout: T(5000) });
  assert.ok(await page.$eval('#frPreview', (e) => /Übernommen:.*Rot/.test(e.textContent) && /1 Szene/.test(e.textContent)), 'Vorschau');
  await clickNow('#frOk');
  await page.waitForFunction((id) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === id)?.channels === 8), { timeout: T(5000), polling: 300 }, fx.id);
  assert.ok((await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sc.id)).values.some((v) => v.fixture === fx.id && v.channel === 7 && v.value === 255), 'Dimmer in der Szene geöffnet');
  await page.waitForSelector(`#fxRows tr[data-id="${fx.id}"] [data-replundo]`, { timeout: T(5000) });
  await clickNow(`#fxRows tr[data-id="${fx.id}"] [data-replundo]`);
  await page.waitForFunction((id) => window.ldc.api.call('fixture.list').then((l) => l.find((f) => f.id === id)?.channels === 4), { timeout: T(5000), polling: 300 }, fx.id);
  await page.evaluate((a) => Promise.all([window.ldc.api.call('function.delete', { id: a.s }), window.ldc.api.call('fixture.remove', { id: a.f })]), { s: sc.id, f: fx.id });
  await page.waitForFunction((id) => !window.ldc.st.show.fixtures.some((f) => f.qlcId === id), { timeout: T(8000) }, fx.id);   // App hat es mitbekommen
  // mehrere auf einmal: drei gleiche Generic-Lampen – die anderen beiden sind vorgewählt
  const three = (await page.evaluate(() => window.ldc.api.call('fixture.add', { manufacturer: 'Generic', model: 'Generic RGBW', mode: 'RGBW', name: 'Mehrfach', universe: 1, address: 420, quantity: 3, gap: 4 }))).fixtures.map((f) => f.id);
  await page.waitForSelector(`#fxRows tr[data-id="${three[0]}"] [data-repl]`, { timeout: T(8000) });
  /* in der Liste markieren: eine Lampe, dann „alle gleichen markieren“ → „⇄ Markierte ersetzen …“ */
  await page.$eval(`#fxRows tr[data-id="${three[0]}"] input.mk`, (c) => c.click());
  await page.waitForSelector('#fxSelBar:not([hidden])', { timeout: T(3000) });
  await clickNow('#fxSelAll');
  await page.waitForFunction((ids) => ids.every((id) => document.querySelector(`#fxRows tr[data-id="${id}"] input.mk`)?.checked), { timeout: T(3000) }, three);
  await clickNow('#fxSelRepl');
  await page.waitForSelector('#dlgFxRepl[open]', { timeout: T(3000) });
  const pre = await page.$$eval('#frMulti input:checked', (l) => l.map((i) => Number(i.value)).sort((x, y) => x - y));
  assert.deepStrictEqual(pre, three.slice(1).sort((x, y) => x - y), 'markierte Lampen vorgewählt');
  await setVal('#frSearch', 'par 36 cob rgbw');
  await page.waitForFunction(() => [...document.querySelectorAll('#frHits button[data-hit]')].some((b) => /PAR 36 COB RGBW/.test(b.textContent)), { timeout: T(5000) });
  await page.evaluate(() => [...document.querySelectorAll('#frHits button[data-hit]')].find((b) => /PAR 36 COB RGBW/.test(b.textContent)).click());
  await page.waitForFunction(() => [...document.querySelectorAll('#frMode option')].some((o) => o.value === '8 Channel'), { timeout: T(5000) });
  await page.evaluate(() => { const s = document.querySelector('#frMode'); s.value = '8 Channel'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => !document.querySelector('#frOk').disabled && /Außerdem 2 weitere Lampen/.test(document.querySelector('#frPreview').textContent), { timeout: T(8000) });
  await clickNow('#frOk');
  await page.waitForFunction((ids) => window.ldc.api.call('fixture.list').then((l) => ids.every((id) => l.find((f) => f.id === id)?.channels === 8)), { timeout: T(8000), polling: 300 }, three);
  await page.evaluate((ids) => Promise.all(ids.map((id) => window.ldc.api.call('fixture.remove', { id }))), three);
  await page.click('#areas button[data-area="play"]');
});

await step('Lampen per Sprache / Text anlegen: Karten füllen sich (Gerät, Modus aus „8 Kanäle“, Adresse, Gruppe), „Lampe 2 …“ ändert, „fertig“ legt an', async () => {
  // reine Auswertung
  const p = await page.evaluate(async () => {
    const { parseSetup } = await import('/app/js/voicefx.js');
    let s = parseSetup('Neue Lampe Typ Stairville Par 36, Name Kanzel, Adresse sechsunddreißig');
    s = parseSetup('drei neue Lampen Typ Eurolite LED Par Gruppe Altar', s.drafts, s.cur);
    s = parseSetup('bei Lampe 1 Kanal 40 und 8 Kanäle', s.drafts, s.cur);
    return s;
  });
  assert.deepStrictEqual(p.drafts.map((d) => [d.type, d.name, d.address, d.quantity, d.group, d.modeChannels]),
    [['stairville par 36', 'Kanzel', 40, 1, undefined, 8], ['eurolite led par', undefined, undefined, 3, 'Altar', undefined]], JSON.stringify(p));
  // in der App
  await page.click('#areas button[data-area="setup"]'); await subnav('patch');
  await clickNow('#fxVoice');
  await page.waitForSelector('#dlgVoiceFx[open]', { timeout: T(3000) });
  const say = async (t) => { await page.evaluate((x) => { document.querySelector('#vfText').value = x; document.querySelector('#vfForm').requestSubmit(); }, t); };
  await say('Neue Lampe Typ Stairville Par 36 COB, Name Sprach-Kanzel, Adresse 450, 8 Kanäle');
  await page.waitForFunction(() => /bereit/.test(document.querySelector('.vfcard[data-i="0"]')?.textContent || '') && document.querySelector('.vfcard[data-i="0"] [data-k="mode"]')?.value === '8 Channel', { timeout: T(12000) });
  await say('neue Lampe Typ generic rgbw Gruppe Sprachgruppe');
  await page.waitForFunction(() => /bereit/.test(document.querySelector('.vfcard[data-i="1"]')?.textContent || '') && /frei: \d+/.test(document.querySelector('.vfcard[data-i="1"] [data-k="address"]')?.placeholder || ''), { timeout: T(12000) });
  await say('Lampe 2 Name Sprach-Altar');
  await page.waitForFunction(() => document.querySelector('.vfcard[data-i="1"] [data-k="name"]')?.value === 'Sprach-Altar', { timeout: T(5000) });
  // Gerät suchen ohne „Typ“: mehrere Treffer → Vorschläge, genauer sagen grenzt ein, „Nummer …“ wählt; ungenau („Eurolight“) findet trotzdem
  await say('neue Lampe Name Sprach-Suche');
  await page.waitForFunction(() => document.querySelectorAll('.vfcard').length === 3, { timeout: T(5000) });
  await say('led');
  await page.waitForFunction(() => document.querySelectorAll('.vfcard[data-i="2"] [data-vfpick]').length >= 2 && /fehlt: Gerät/.test(document.querySelector('.vfcard[data-i="2"]').textContent), { timeout: T(12000) });
  await say('eurolight super strobe abl');   /* eindeutig auch mit der ganzen Bibliothek (Paket-Test) */
  await page.waitForFunction(() => /Strobe/.test(document.querySelector('.vfcard[data-i="2"] [data-k="hit"]')?.selectedOptions[0]?.textContent || ''), { timeout: T(12000) });
  await say('led');
  await page.waitForFunction(() => document.querySelectorAll('.vfcard[data-i="2"] [data-vfpick]').length >= 2, { timeout: T(12000) });
  await sleep(600);   /* gedrosselte CPU: die Vorschläge können nach der Suche noch einmal neu gezeichnet werden */
  await page.waitForFunction(() => document.querySelectorAll('.vfcard[data-i="2"] [data-vfpick]').length >= 2, { timeout: T(12000) });
  const second = await page.$eval('.vfcard[data-i="2"] [data-vfpick="1"]', (b) => b.textContent.replace(/^\s*2\s*/, '').trim());
  await say('Nummer 2');
  await page.waitForFunction((t) => (document.querySelector('.vfcard[data-i="2"] [data-k="hit"]')?.selectedOptions[0]?.textContent || '').startsWith(t.split(' ')[0]), { timeout: T(12000) }, second);
  await page.evaluate(() => document.querySelector('.vfcard[data-i="2"] [data-vfdel="2"]').click());
  await page.waitForFunction(() => document.querySelectorAll('.vfcard').length === 2, { timeout: T(5000) });
  await say('fertig');
  await page.waitForFunction(() => !document.querySelector('#dlgVoiceFx').open, { timeout: T(20000) });
  const made = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.filter((f) => /^Sprach-/.test(f.name)).map((f) => ({ id: f.id, name: f.name, address: f.address, channels: f.channels, model: f.model }))));
  const k = made.find((f) => f.name === 'Sprach-Kanzel'), al = made.find((f) => f.name === 'Sprach-Altar');
  assert.ok(k && k.address === 450 && k.channels === 8 && /PAR 36 COB/.test(k.model), JSON.stringify(made));
  assert.ok(al && al.model === 'Generic RGBW', JSON.stringify(made));
  const g = await page.evaluate(() => window.ldc.api.call('group.list').then((l) => l.find((x) => x.name === 'Sprachgruppe')));
  assert.ok(g && g.fixtures.includes(al.id), 'Gruppe angelegt: ' + JSON.stringify(g));
  await page.evaluate(async (a) => { await window.ldc.api.call('group.delete', { id: a.g }); for (const id of a.f) await window.ldc.api.call('fixture.remove', { id }); }, { g: g.id, f: made.map((f) => f.id) });
  await page.waitForFunction(() => !window.ldc.st.show.fixtures.some((f) => /^Sprach-/.test(f.name)), { timeout: T(12000) });
  await page.click('#areas button[data-area="play"]');
});

await step('Raumbild: Höhe am Griff ziehen (je Bereich gemerkt, Doppeltipp zurück), als Layout-Element „Raumbild“ statt oben', async () => {
  await page.click('#areas button[data-area="play"]');
  await page.evaluate(() => { if (!window.ldc.st.prefs.stage) document.querySelector('#tStage').click(); });
  await page.waitForFunction(() => !document.querySelector('#stageBox').hidden && !document.querySelector('#stageGrip').hidden, { timeout: T(3000) });
  await sleep(300);   // Banner/Neuaufbau nach dem Bereichswechsel abwarten, sonst verfehlt der Griff (wackelte gelegentlich)
  let h0 = 0, h1 = 0;
  for (let k = 0; k < 3; k++) {
    await page.$eval('#stageGrip', (e) => e.scrollIntoView({ block: 'center' }));
    h0 = await page.$eval('#stageBox', (e) => e.getBoundingClientRect().height);
    const g = await (await page.$('#stageGrip')).boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 - 60, { steps: 5 }); await page.mouse.up();
    h1 = await page.$eval('#stageBox', (e) => e.getBoundingClientRect().height);
    if (h1 !== h0) break;
  }
  assert.ok(Math.abs(h1 - (h0 - 60)) <= 3, `kleiner gezogen: ${h0} → ${h1}`);
  assert.strictEqual(await page.evaluate(() => window.ldc.st.prefs.stageH?.play), Math.round(h1), 'gemerkt');
  await page.click('#areas button[data-area="live"]');
  assert.ok(Math.abs(await page.$eval('#stageBox', (e) => e.getBoundingClientRect().height) - h1) > 10, 'anderer Bereich: eigene Höhe');
  await page.click('#areas button[data-area="play"]');
  assert.ok(Math.abs(await page.$eval('#stageBox', (e) => e.getBoundingClientRect().height) - h1) <= 2, 'zurück: gemerkte Höhe');
  await page.evaluate(() => document.querySelector('#stageGrip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  assert.ok(Math.abs(await page.$eval('#stageBox', (e) => e.getBoundingClientRect().height) - h0) <= 2, 'Doppeltipp: zurückgesetzt');
  // als Element im Layout
  await page.evaluate(async () => {
    const fns = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 2).map((f) => f.id);
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyStage');
    layouts.push({ id: 'lyStage', name: 'Mit Raumbild', pages: [{ id: 'pgSt', name: 'S', items: [{ id: 'stW', type: 'stage', size: 'b' }, ...fns.map((id, i) => ({ id: 'stF' + i, type: 'fn', fn: id, label: '', color: '', size: 's', action: 'default' }))] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyStage'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyStage');
  await page.waitForFunction(() => !!document.querySelector('#pads .wstage [data-stagehost] #stageBox'), { timeout: T(5000) });
  const inW = await page.evaluate(() => { const b = document.querySelector('#stageBox').getBoundingClientRect(), w = document.querySelector('#pads .wstage').getBoundingClientRect(), c = document.querySelector('#stage').getBoundingClientRect(); return { grip: document.querySelector('#stageGrip').hidden, fill: Math.abs(b.width - w.width) < 4 && Math.abs(b.height - w.height) < 4, canvas: c.width > 50 && c.height > 50 }; });
  assert.ok(inW.grip && inW.fill && inW.canvas, 'Raumbild füllt das Element: ' + JSON.stringify(inW));
  // neu zeichnen (z. B. Layout-Änderung) behält es im Element; andere Seite/Layout: wieder oben
  await page.evaluate(() => window.ldc.saveLayouts());
  await sleep(600);
  assert.ok(await page.evaluate(() => !!document.querySelector('#pads .wstage #stageBox')), 'bleibt im Element');
  /* Element mit Ansicht „Grundriss“: im Element 2D, danach wieder 3D */
  assert.strictEqual(await page.evaluate(() => window.ldc.stage.mode), '3d');
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = r.value.map((l) => (l.id === 'lyStage' ? { ...l, pages: l.pages.map((p) => ({ ...p, items: p.items.map((it) => (it.id === 'stW' ? { ...it, view: 'plan' } : it)) })) } : l));
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.waitForFunction(() => window.ldc.stage.mode === 'plan' && !!document.querySelector('#pads .wstage #stageBox'), { timeout: T(8000) });
  await page.select('#layoutSel', 'auto');
  await page.waitForFunction(() => document.querySelector('#stageBox').parentElement.id === 'stageHome' && !document.querySelector('#stageBox').hidden, { timeout: T(5000) });
  assert.strictEqual(await page.evaluate(() => window.ldc.stage.mode), '3d', 'oben wieder 3D');
  await page.click('#areas button[data-area="live"]');
  assert.strictEqual(await page.evaluate(() => document.querySelector('#stageBox').parentElement.id), 'stageHome');
  await page.click('#areas button[data-area="play"]');
});

await step('Aussehen: Master-Leiste links, Bühne rechts/links/aus, Breite am Griff (nach Neuladen gemerkt), Vorgabe für alle Geräte, Handy hochkant bleibt oben', async () => {
  const ready = () => page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading && window.ldc.api.role === 'admin', { timeout: T(15000) });
  /** Lage von Bühne, Griff, Master-Leiste und sichtbarem Bereich */
  const geo = (p = page) => p.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) } : null; };
    const area = document.querySelector('main > .left > .area:not([hidden])');
    return { st: r('#stageBox'), grip: r('#stageGrip'), m: r('main > .master'), a: area ? r('#' + area.id) : null, hidden: document.querySelector('#stageBox').hidden,
      gripHidden: document.querySelector('#stageGrip').hidden, orient: document.querySelector('#stageGrip').getAttribute('aria-orientation'), vw: innerWidth };
  });
  try {
    for (const p of [{ width: 1280, height: 800 }, { width: 1180, height: 820, isMobile: true, hasTouch: true }]) {
      const tag = p.width + '×' + p.height;
      await page.setViewport({ ...p, deviceScaleFactor: 1 });
      if (p.hasTouch) { await page.reload(); await ready(); }
      await page.click('#areas button[data-area="play"]');
      await page.evaluate(() => { if (!window.ldc.st.prefs.stage) document.querySelector('#tStage').click(); });
      let g = await geo();
      const g0 = g;
      assert.ok(!g.hidden && g.m.x >= g.a.r - 1 && g.st.b <= g.a.y + 1, tag + ' vorher: Master rechts, Bühne oben ' + JSON.stringify(g));
      await openSettings('geraet');
      assert.strictEqual(await page.$eval('#stLayMaster', (s) => s.value), 'right');
      assert.strictEqual(await page.$eval('#stLayStage', (s) => s.value), 'top');
      await page.select('#stLayMaster', 'left');
      g = await geo();
      assert.ok(g.m.r <= g.a.x + 1 && g.m.x < 40, tag + ' Master-Leiste links: ' + JSON.stringify(g));
      await page.select('#stLayStage', 'right');
      g = await geo();
      assert.ok(g.st.x >= g.a.r && g.grip.x >= g.a.r - 1 && g.grip.r <= g.st.x + 1 && g.orient === 'vertical', tag + ' Bühne rechts, Griff dazwischen: ' + JSON.stringify(g));
      assert.ok(g.st.h > g.a.h * 0.8 && Math.abs(g.st.y - g.a.y) <= 2, tag + ' Bühne rechts in voller Höhe: ' + JSON.stringify(g));
      await page.select('#stLayStage', 'left');
      g = await geo();
      assert.ok(g.st.r <= g.a.x && g.st.x >= g.m.r && g.orient === 'vertical', tag + ' Bühne links (zwischen Master und Inhalt): ' + JSON.stringify(g));
      await page.select('#stLayStage', 'off');
      g = await geo();
      assert.ok(g.hidden && g.gripHidden && g.a.h > g0.a.h + 100, tag + ' Bühne aus: ' + JSON.stringify(g));
      // „Bühne“ im Werkzeug-Menü holt sie oben zurück
      await page.evaluate(() => document.querySelector('#tStage').click());
      assert.strictEqual(await page.$eval('#stLayStage', (s) => s.value), 'top', 'Knopf Bühne: wieder oben');
      await page.select('#stLayStage', 'left');
      await closeSettings();
      // Bereiche: Ablauf, Live, Einrichten, Raum – Bühne links neben dem Inhalt
      for (const ar of ['cue', 'live', 'setup', 'room']) {
        await page.click(`#areas button[data-area="${ar}"]`);
        await sleep(150);
        const h = await geo();
        if (h.hidden) { assert.ok(ar === 'setup', ar + ': Bühne fehlt'); continue; }   // Einrichten auf schmaleren Bildschirmen: eigene Einstellung
        assert.ok(h.st.r <= h.a.x && h.st.h > h.a.h * 0.8 && h.m.r <= h.st.x + 1, `${tag} ${ar}: Bühne links ` + JSON.stringify(h));
      }
      await page.click('#areas button[data-area="play"]');
      await sleep(150);
      // Breite am Griff ziehen (Maus bzw. Touch), gemerkt, nach dem Neuladen gleich, Doppeltipp zurück
      g = await geo();
      const w0 = g.st.w, cx = g.grip.x + g.grip.w / 2, cy = g.grip.y + g.grip.h / 2;
      if (p.hasTouch) {
        const c = await page.createCDPSession();
        const tp = (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: cy }] });
        await tp('touchStart', cx); for (let i = 1; i <= 5; i++) await tp('touchMove', cx + i * 24); await tp('touchEnd');
      } else {
        await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 120, cy, { steps: 6 }); await page.mouse.up();
      }
      g = await geo();
      const want = w0 + (p.hasTouch ? 120 : 120);
      assert.ok(Math.abs(g.st.w - want) <= 4, `${tag} breiter gezogen: ${w0} → ${g.st.w}`);
      const saved = await page.evaluate(() => window.ldc.st.prefs.stageW?.play);
      assert.ok(Math.abs(saved - g.st.w) <= 2, 'Breite gemerkt: ' + saved);
      await page.reload(); await ready();
      await page.waitForFunction(() => document.body.classList.contains('lay-stage-left') && !document.querySelector('#stageBox').hidden, { timeout: T(5000) });
      const g2 = await geo();
      assert.ok(Math.abs(g2.st.w - g.st.w) <= 2 && g2.m.x < 40, `${tag} nach Neuladen: Breite ${g2.st.w} (vorher ${g.st.w}), Master links`);
      await page.evaluate(() => document.querySelector('#stageGrip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
      assert.ok(Math.abs((await geo()).st.w - w0) <= 2, tag + ' Doppeltipp: Breite zurückgesetzt');
      // zurück auf die eingebaute Vorgabe
      await openSettings('geraet');
      await clickNow('#stLayReset');
      g = await geo();
      assert.ok(g.m.x >= g.a.r - 1 && g.st.b <= g.a.y + 1, tag + ' zurückgesetzt: Master rechts, Bühne oben ' + JSON.stringify(g));
      await closeSettings();
    }
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    // Vorgabe für alle Geräte: Admin speichert Master links + Bühne rechts; ein frisches Gerät übernimmt sie, ein offenes sofort.
    // Anderes Gerät = andere Adresse (localhost statt 127.0.0.1): eigener Speicher, nicht angemeldet (eigene Browser-Kontexte gehen
    // mit --single-process nicht)
    const OTHER = BASE.replace('127.0.0.1', 'localhost');
    const p2 = await browser.newPage();
    p2.on('dialog', (d) => d.dismiss().catch(() => {}));
    await p2.setViewport({ width: 1280, height: 800 });
    await p2.goto(OTHER + '/app/');
    await p2.evaluate(() => localStorage.clear()); await p2.reload();
    await p2.waitForFunction(() => window.ldc?.api?.connected && !!document.querySelector('main > .left > .area:not([hidden])'), { timeout: T(15000) });
    assert.ok(!(await p2.evaluate(() => document.body.classList.contains('lay-master-left'))), 'neues Gerät: noch keine Vorgabe');
    await page.bringToFront();   // Warten im Hintergrund-Tab steht sonst (requestAnimationFrame)
    await openSettings('geraet');
    await page.select('#stLayMaster', 'left'); await page.select('#stLayStage', 'right');
    dialogAnswer = {};
    await clickNow('#stLaySave');
    await page.waitForFunction(() => /Master-Leiste links, Bühne rechts/.test(document.querySelector('#stLayFrom').textContent) && /folgt der Vorgabe/.test(document.querySelector('#stLayFrom').textContent), { timeout: T(5000) });
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.layout')), null, 'dieses Gerät folgt selbst der Vorgabe');
    await closeSettings();
    await p2.bringToFront();
    await p2.waitForFunction(() => document.body.classList.contains('lay-master-left') && document.body.classList.contains('lay-stage-right'), { timeout: T(5000) });
    let q = await geo(p2);
    assert.ok(q.m.x < 40 && q.st.x >= q.a.r, 'offenes Gerät übernimmt die Vorgabe sofort ' + JSON.stringify(q));
    // ganz frisches Gerät (eigener Speicher)
    await p2.close();
    const p3 = await browser.newPage();
    p3.on('dialog', (d) => d.dismiss().catch(() => {}));
    await p3.setViewport({ width: 1180, height: 820 });
    await p3.goto(OTHER + '/app/');
    await p3.evaluate(() => localStorage.clear()); await p3.reload();
    await p3.waitForFunction(() => window.ldc?.api?.connected && document.body.classList.contains('lay-stage-right'), { timeout: T(15000) });
    q = await geo(p3);
    assert.ok(q.m.x < 40 && q.st.x >= q.a.r, 'frisches Gerät: Vorgabe gilt ' + JSON.stringify(q));
    // eigene Wahl auf p3 (Bühne oben) schlägt die Vorgabe, „Auf Vorgabe zurücksetzen“ holt sie zurück
    await p3.evaluate(() => { const s = document.querySelector('#stLayStage'); s.value = 'top'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    q = await geo(p3);
    assert.ok(q.st.b <= q.a.y + 1 && q.m.x < 40, 'eigene Wahl: Bühne oben, Master weiter links (Vorgabe) ' + JSON.stringify(q));
    await p3.evaluate(() => document.querySelector('#stLayReset').click());
    q = await geo(p3);
    assert.ok(q.st.x >= q.a.r && JSON.parse(await p3.evaluate(() => localStorage.getItem('ldc.layout') || 'null')) === null, 'zurückgesetzt: wieder Vorgabe ' + JSON.stringify(q));
    // Handy hochkant: Bühne oben, Master-Leiste unten – trotz Vorgabe links/rechts
    await p3.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p3.reload();
    await p3.waitForFunction(() => window.ldc?.api?.connected, { timeout: T(15000) });
    await p3.evaluate(() => { if (document.querySelector('#stageBox').hidden) document.querySelector('#tStage').click(); });
    q = await geo(p3);
    assert.ok(!q.hidden && q.st.b <= q.a.y + 1 && q.st.w > 300 && q.m.y >= q.a.b - 1 && q.orient === 'horizontal', 'Handy: Bühne oben, Master unten ' + JSON.stringify(q));
    // Tablet hochkant ebenso
    await p3.setViewport({ width: 820, height: 1180, isMobile: true, hasTouch: true });
    await sleep(300);
    q = await geo(p3);
    assert.ok(q.hidden || (q.st.b <= q.a.y + 1 && q.st.w > 600), 'Tablet hochkant: Bühne oben ' + JSON.stringify(q));
    assert.ok(q.m.y >= q.a.b - 1, 'Tablet hochkant: Master unten ' + JSON.stringify(q));
    await p3.close();
    await page.bringToFront();
  } finally {
    await page.bringToFront().catch(() => {});
    await page.evaluate(() => window.ldc.api.call('ui.defaults.set', { defaults: null })).catch(() => {});
    await page.evaluate(() => { localStorage.removeItem('ldc.layout'); }).catch(() => {});
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 }).catch(() => {});
    await page.reload().catch(() => {});
    await page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading, { timeout: T(15000) }).catch(() => {});
  }
});

await step('Pult am Pi-Bildschirm (?kiosk=pi): nur Kacheln, keine Bühne, kein Bearbeiten; mehrere Layouts per ☰ freigeben, oben umschalten', async () => {
  await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'pultLayouts', value: [] }));
  // zwei Layouts, eins davon mit Raumbild-Element
  await page.evaluate(async () => {
    const fns = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 3).map((f) => f.id);
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => !['lyP1', 'lyP2'].includes(l.id));
    layouts.push({ id: 'lyP1', name: 'Pult eins', pages: [{ id: 'pgP1', name: 'A', items: [{ id: 'p1S', type: 'stage', size: 'b' }, { id: 'p1F', type: 'fn', fn: fns[0], label: '', color: '', size: 's', action: 'default' }] }] });
    layouts.push({ id: 'lyP2', name: 'Pult zwei', pages: [{ id: 'pgP2', name: 'B', items: fns.map((id, i) => ({ id: 'p2F' + i, type: 'fn', fn: id, label: '', color: '', size: 's', action: 'default' })) }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyP1'), { timeout: T(8000) });
  const release = async (id) => {   // Layout wählen, ☰ › „Kiosk …“ und dort „am Bildschirm des Pi zeigen“ umschalten
    await page.bringToFront();   // Klicks auf eine Seite im Hintergrund hängen
    await page.select('#layoutSel', id);
    await clickNow('#tMenu'); await clickNow('#menu button[data-m="kiosk"]');
    await page.waitForSelector('#dlgConnect[open] #cnPi', { timeout: T(5000) });
    await clickNow('#cnPi');
    await sleep(300);
    await page.evaluate(() => document.querySelector('#dlgConnect').close());
  };
  const pultList = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'pultLayouts' }).then((r) => (r.value || []).join()));
  await release('lyP1');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'pultLayouts' }).then((r) => (r.value || []).join() === 'lyP1'), { timeout: T(5000), polling: 300 });
  // das Kiosk-Fenster zeigt den Zustand
  await clickNow('#tMenu'); await clickNow('#menu button[data-m="kiosk"]');
  await page.waitForSelector('#dlgConnect[open] #cnPi', { timeout: T(5000) });
  assert.ok(await page.$eval('#cnPi', (c) => c.checked), 'Kiosk-Fenster zeigt: am Pi freigegeben');
  await page.evaluate(() => document.querySelector('#dlgConnect').close());
  // das Pult (eigene Seite, kleiner Bildschirm wie am Pi)
  const pult = await browser.newPage();
  await pult.setViewport({ width: 800, height: 480, deviceScaleFactor: 1 });
  await pult.goto(BASE + '/app/?kiosk=pi');
  await pult.waitForFunction(() => window.ldc?.api.connected && document.querySelector('#pads .pad[data-item="p1F"]'), { timeout: T(15000) });
  const v = await pult.evaluate(() => ({ stage: !!document.querySelector('#stageBox')?.offsetParent, wstage: !!document.querySelector('#pads .wstage')?.offsetParent, grip: !!document.querySelector('#stageGrip')?.offsetParent,
    edit: !!document.querySelector('#tEdit')?.offsetParent, menu: !!document.querySelector('#tMenu')?.offsetParent, areas: !!document.querySelector('#areas')?.offsetParent,
    bar: !document.querySelector('#pultSel').hidden, reload: !!document.querySelector('#tReload')?.offsetParent, master: !!document.querySelector('#bBlackout')?.offsetParent && !!document.querySelector('#bStop')?.offsetParent }));
  assert.deepStrictEqual(v, { stage: false, wstage: false, grip: false, edit: false, menu: false, areas: false, bar: false, reload: true, master: true }, JSON.stringify(v));
  // Rechtsklick/lange drücken: nur Schalten, nichts bearbeiten
  const r = await (await pult.$('#pads .pad[data-item="p1F"]')).boundingBox();
  await pult.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' }); await sleep(300);
  assert.deepStrictEqual(await pult.$$eval('#ctxMenu:not([hidden]) [data-ctx]', (l) => l.map((b) => b.dataset.ctx)), ['play'], 'Menü nur „Ein-/Ausschalten“');
  await pult.keyboard.press('Escape');
  // zweites Layout freigeben → am Pult erscheint oben die Auswahl, Umschalten zeigt dessen Kacheln
  await release('lyP2');
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'pultLayouts' }).then((r2) => (r2.value || []).join() === 'lyP1,lyP2'), { timeout: T(5000), polling: 300 });
  await pult.bringToFront();
  await pult.waitForFunction(() => !document.querySelector('#pultSel').hidden && document.querySelectorAll('#pultSel option').length === 2 && !!document.querySelector('#pultSel').offsetParent, { timeout: T(8000) });
  await pult.select('#pultSel', 'lyP2');
  await pult.waitForFunction(() => document.querySelectorAll('#pads .pad[data-item^="p2F"]').length === 3 && document.querySelector('#pultSel').value === 'lyP2', { timeout: T(5000) });
  // wieder entfernen → Pult zeigt das verbleibende, ohne Auswahl
  await release('lyP2');
  await pult.bringToFront();
  await pult.waitForFunction(() => document.querySelector('#pads .pad[data-item="p1F"]') && document.querySelector('#pultSel').hidden, { timeout: T(8000) });
  assert.strictEqual(await pultList(), 'lyP1');
  await pult.close();
  await page.bringToFront();
  await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'pultLayouts', value: null }));
  await page.select('#layoutSel', 'auto');
});

await step('Projekte: speichern unter Namen, als Start-Projekt, wieder öffnen', async () => {
  const nFx = await page.evaluate(() => window.ldc.st.show.fixtures.length);
  await page.click('#tMenu'); await page.click('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open]');
  await setVal('#pjName', 'Unsere Kirche');
  await page.click('#pjSaveAs');
  await page.waitForFunction(() => [...document.querySelectorAll('#pjList b')].some((b) => b.textContent === 'Unsere Kirche'), { timeout: T(5000) });
  assert.ok(await page.$eval('#unsaved', (e) => e.hidden), 'nach dem Speichern kein Hinweis „ungespeichert“');
  // Autospeichern einstellen (Standard 5 Minuten; in der CI hat der API-Test es vorher abgeschaltet)
  assert.match(await page.$eval('#pjAutosaveMode', (e) => e.textContent), /Änderung|Minuten|aus/);
  await clickRetry('#pjList button[data-start="Unsere Kirche"]');
  await page.waitForFunction(() => document.querySelector('#pjList .ok')?.textContent === 'Start-Projekt', { timeout: T(5000) });
  dialogAnswer = {};
  await clickRetry('#pjList button[data-open="Unsere Kirche"]');
  await page.waitForFunction(() => !document.querySelector('#dlgProjects').open, { timeout: T(5000) });
  dialogAnswer = {};
  assert.strictEqual((await page.evaluate(() => window.ldc.api.call('project.info'))).name, 'Unsere Kirche');
  await page.waitForFunction((n) => window.ldc.st.show.fixtures.length === n, { timeout: T(8000) }, nFx);
});

await step('⚙ Einstellungen (R2): Reiter, Deep-Link, altes „Zugang“ öffnet den Reiter, Gerät-Einstellungen, Projekt-Block wandert mit', async () => {
  await openSettings();
  const tabs = await page.$$eval('#dlgSettings .sttabs [data-tab]', (l) => l.filter((b) => !b.hidden).map((b) => b.dataset.tab));
  assert.deepStrictEqual(tabs, ['geraet', 'projekt', 'verbindung', 'zugang', 'system'], 'alle Reiter für Admin');
  assert.strictEqual(await page.evaluate(() => location.hash), '#einstellungen/geraet', 'Adresse zeigt den Reiter');
  // Dieses Gerät: Ping (auch im Status-Feld), Raumbild-Qualität, Schriftgröße
  await clickNow('#stPing');
  await page.waitForFunction(() => !document.querySelector('#connPing').hidden || !window.ldc.api.rtt, { timeout: T(4000) });
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.showPing')), '1');
  await clickNow('#stPing');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.showPing')), '0');
  await page.select('#stStageQ', 'low');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.stageQuality')), 'low');
  await page.select('#stStageQ', 'auto');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.stageQuality')), null);
  await page.select('#stFont', 'big');
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('bigfont')));
  await page.select('#stFont', 'normal');
  assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains('bigfont'))));
  // Projekt: Block aus Einrichten › DMX & Eingänge wandert in den Dialog und beim Schließen zurück
  await clickNow('#dlgSettings .sttabs [data-tab="projekt"]');
  /* Auswahl zeigt den Modus des Pults (in der CI liefen davor die API-Tests gegen denselben Server – Standard prüft api_v2.test.mjs) */
  const mode = (await page.evaluate(() => window.ldc.api.call('project.info'))).autosaveMode;
  await page.waitForFunction((m) => document.querySelector('#projOpts').parentElement.id === 'stProjOpts' && document.querySelector('#stAutoMode').value === m, { timeout: T(5000) }, mode);
  assert.ok(await page.$('#stProjOpts #allOffFade') && await page.$('#stProjOpts #ioEmergency'));
  // Verbindung & Geräte: dieses Gerät in der Liste
  await clickNow('#dlgSettings .sttabs [data-tab="verbindung"]');
  await page.waitForFunction(() => document.querySelectorAll('#stClients li .me').length === 1, { timeout: T(5000) });
  await closeSettings();
  assert.strictEqual(await page.evaluate(() => document.querySelector('#projOpts').parentElement.id), 'projOptsHome', 'zurück in Einrichten');
  await page.waitForFunction(() => location.hash === '', { timeout: T(3000) }).catch(() => {});
  assert.strictEqual(await page.evaluate(() => location.hash), '', 'Adresse wieder ohne Reiter');
  // Deep-Link
  await page.evaluate(() => { location.hash = '#einstellungen/system'; });
  await page.waitForSelector('#dlgSettings[open] [data-panel="system"]:not([hidden])', { timeout: T(5000) });
  // „LightDeck beenden“ nur, wo das Programm sich beenden lässt (Windows) – hier (Linux) versteckt, „Neu starten“ sichtbar
  await sleep(500);
  assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('#stQuitRow').hidden, document.querySelector('#stRestart').closest('.strow').hidden]), [true, false]);
  await closeSettings();
  // alter Einstieg „Zugang & PINs“ (z. B. aus „Erste Schritte“) öffnet den Reiter Zugang mit Rollen-Übersicht und angemeldeten Geräten
  await page.evaluate(() => window.ldc.settings.open('zugang'));
  await page.waitForFunction(() => document.querySelectorAll('#acRoles tr').length === 4 && /Passwort gesetzt/.test(document.querySelector('#acRoles').textContent)
    && document.querySelector('#acSessions li .me'), { timeout: T(5000) });
  await closeSettings();
});

await step('Autospeichern bei jeder Änderung (R2): „● ungespeichert“ → „✓ gespeichert“, Versionen mit „Autosave“/„von Hand“, ohne Namen „Namen geben …“', async () => {
  /* Standard „bei jeder Änderung“ prüft api_v2.test.mjs am frischen Pult; hier unabhängig davon den Modus setzen, um den es geht */
  const before = (await page.evaluate(() => window.ldc.api.call('project.info'))).autosaveMode;
  if (before !== 'change') await page.evaluate(() => window.ldc.api.call('project.autosave.set', { mode: 'change' }));
  try {
  await page.waitForFunction(() => document.querySelector('#saveState').classList.contains('saved'), { timeout: T(8000) });
  await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'R2 Autosave Test' }));
  await page.waitForSelector('#unsaved:not([hidden])', { timeout: T(5000) });
  assert.ok(await page.$eval('#saveState', (e) => e.hidden), 'ungespeichert: kein „gespeichert“');
  await page.waitForFunction(() => document.querySelector('#unsaved').hidden && document.querySelector('#saveState').classList.contains('saved'), { timeout: T(15000) });
  assert.match(await page.$eval('#saveState', (e) => e.title), /Automatisch gespeichert/);
  // noch eine Änderung: der vorige (automatisch gespeicherte) Stand wird Version „Autosave“
  await sleep(1100);
  await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'R2 Autosave Test 2' }));
  await page.waitForSelector('#unsaved:not([hidden])', { timeout: T(5000) });
  await page.waitForFunction(() => document.querySelector('#unsaved').hidden && document.querySelector('#saveState').classList.contains('saved'), { timeout: T(15000) });
  // Versionen: Kennzeichen
  await page.click('#tMenu'); await page.click('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open]');
  await page.waitForFunction(() => /bei jeder Änderung/.test(document.querySelector('#pjAutosaveMode').textContent), { timeout: T(5000) });
  await clickRetry('#pjList button[data-versions="Unsere Kirche"]');
  await page.waitForFunction(() => document.querySelector('#pjList .pjversions .vbadge.auto') && document.querySelector('#pjList .pjversions .vbadge.manual'), { timeout: T(5000) });
  assert.strictEqual(await page.$eval('#pjList .pjversions .vbadge.auto', (e) => e.textContent), 'Autosave');
  await page.click('#dlgProjects button[value="cancel"]');
  // ohne Namen (hier nachgestellt): „● ungespeichert – Namen geben …“
  await page.evaluate(() => window.ldc.api.emit('project.state', { modified: true, named: false, autosaveMode: 'change' }));
  await page.waitForFunction(() => !document.querySelector('#unsaved').hidden && document.querySelector('#unsavedAct').textContent === 'Namen geben …', { timeout: T(3000) });
  await page.evaluate(() => window.ldc.api.call('project.info').then((i) => window.ldc.api.emit('project.state', i)));
  } finally {
    if (before !== 'change') await page.evaluate((m) => window.ldc.api.call('project.autosave.set', { mode: m }), before).catch(() => {});
  }
});

await step('Projekte: Hinweis „wird überschrieben“ beim Namen eines anderen Projekts, „💾 Hierher speichern“ mit Rückfrage', async () => {
  await page.click('#tMenu'); await page.click('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open]');
  await page.waitForFunction(() => [...document.querySelectorAll('#pjList b')].some((b) => b.textContent === 'Unsere Kirche'), { timeout: T(5000) });
  // zweites Projekt „Kirche Kopie“ (neu: Hinweis ohne Warnung)
  await setVal('#pjName', 'Kirche Kopie');
  assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('#pjNameHint').hidden, document.querySelector('#pjNameHint').classList.contains('warn'), document.querySelector('#pjSaveAs').textContent]), [false, false, 'Speichern unter'], 'neuer Name');
  await page.click('#pjSaveAs');
  await page.waitForFunction(() => [...document.querySelectorAll('#pjList b')].some((b) => b.textContent === 'Kirche Kopie'), { timeout: T(5000) });
  await page.waitForFunction(() => window.ldc.api.call('project.info').then((i) => i.name === 'Kirche Kopie'), { timeout: T(5000), polling: 300 });
  // Name eines anderen gespeicherten Projekts → Warnung, Knopf „Überschreiben“
  await setVal('#pjName', 'unsere kirche');
  await page.waitForFunction(() => document.querySelector('#pjNameHint').classList.contains('warn') && !document.querySelector('#pjNameHint').hidden && document.querySelector('#pjSaveAs').textContent === 'Überschreiben', { timeout: T(3000) });
  assert.match(await page.$eval('#pjNameHint', (e) => e.textContent), /Unsere Kirche.*überschrieben/);
  await setVal('#pjName', 'Kirche Kopie');   // das geöffnete: „Speichern“, keine Warnung
  assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('#pjNameHint').classList.contains('warn'), document.querySelector('#pjSaveAs').textContent]), [false, 'Speichern']);
  // „💾 Hierher speichern“ beim anderen Projekt: Rückfrage (bestätigen) → gespeichert unter „Unsere Kirche“
  /* Zeitstempel haben nur Sekunden – gespeichert kann es eben erst worden sein: daran erkennen, dass eine Version mehr da ist */
  const info0 = await page.evaluate(() => window.ldc.api.call('project.files.list').then((l) => l.files.find((f) => f.name === 'Unsere Kirche')));
  const t0 = info0.modified, v0 = info0.versions || 0;
  let asked = '';
  const onDlg = (d) => { if (d.type() === 'confirm') asked = d.message(); };
  page.on('dialog', onDlg);
  dialogAnswer = {};
  await clickRetry('#pjList button[data-saveto="Unsere Kirche"]');
  await page.waitForFunction(() => window.ldc.api.call('project.info').then((i) => i.name === 'Unsere Kirche'), { timeout: T(5000), polling: 300 });
  page.off('dialog', onDlg);
  assert.match(asked, /Unsere Kirche.*überschreiben/, 'Rückfrage: ' + asked);
  const info1 = await page.evaluate(() => window.ldc.api.call('project.files.list').then((l) => l.files.find((f) => f.name === 'Unsere Kirche')));
  assert.ok(info1.modified !== t0 || (info1.versions || 0) > v0, 'neu gespeichert: ' + JSON.stringify([info0, info1]));
  await page.waitForFunction(() => !document.querySelector('#pjList button[data-saveto="Unsere Kirche"]') && document.querySelector('#pjList button[data-saveto="Kirche Kopie"]'), { timeout: T(5000) });
  await page.evaluate(() => document.querySelector('#dlgProjects').close());
});

await step('Sicherung des Geräts herunterladen und wieder einspielen', async () => {
  await page.click('#tMenu'); await page.click('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open] #pjBackup');
  const json = await page.evaluate(async () => {
    let blob = null; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { blob = b; return orig.call(URL, b); };
    document.querySelector('#pjBackup').click();
    for (let i = 0; i < 50 && !blob; i++) await new Promise((r) => setTimeout(r, 100));
    URL.createObjectURL = orig;
    return blob ? blob.text() : '';
  });
  const b = JSON.parse(json);
  assert.ok(b.projects.some((p) => p.name === 'Unsere Kirche'), 'Projekt in der Sicherung');
  // als anderes Projekt wieder einspielen (Datei hochladen, Rückfragen bestätigen)
  b.projects = [{ name: 'Kirche aus Sicherung', xml: b.projects.find((p) => p.name === 'Unsere Kirche').xml }]; b.autostart = null;
  // größer als eine WebSocket-Nachricht (4 MB, z. B. mit der Lieder-Bibliothek): geht über HTTP (POST /api/v2/backup/restore)
  b.padding = 'x'.repeat(5 * 1024 * 1024);
  const file = `/tmp/ldc-sicherung-${process.pid}.json`;
  fs.writeFileSync(file, JSON.stringify(b));
  dialogAnswer = {};
  const input = await page.$('#pjRestoreFile');
  await input.uploadFile(file);
  await page.waitForFunction(() => [...document.querySelectorAll('#pjList b')].some((x) => x.textContent === 'Kirche aus Sicherung'), { timeout: T(8000) });
  fs.unlinkSync(file);
  await page.evaluate(() => document.querySelector('#dlgProjects').close());
});

await step('Projekte: Teil-Import aus anderem Projekt (Baum, Abhängigkeit automatisch und gesperrt, Suche, Weiter, gleiche Lampen benutzen, Übernehmen, Zurücknehmen)', async () => {
  // Quelle: das eigene Projekt als Datei – eine Szene daraus übernehmen, ihre Lampen kommen automatisch mit
  const xml = (await page.evaluate(() => window.ldc.api.call('project.export'))).xml;
  const file = `/tmp/ldc-merge-${process.pid}.qxw`;
  fs.writeFileSync(file, xml);
  const before = await page.evaluate(async () => ({ fx: (await window.ldc.api.call('fixture.list')).map((f) => f.id), fn: await window.ldc.api.call('function.list') }));
  let scene = null;
  for (const f of before.fn.filter((x) => x.type === 'Scene')) {
    if ((await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), f.id)).values.length) { scene = f; break; }
  }
  assert.ok(scene, 'Szene im Projekt');
  try {
    await page.click('#tMenu'); await page.click('#menu button[data-m="projects"]');
    await page.waitForSelector('#dlgProjects[open] #pjMerge');
    await clickNow('#pjMerge');
    await page.waitForSelector('#dlgMerge[open]');
    await (await page.$('#pmFile')).uploadFile(file);
    const box = `#dlgMerge input[data-kind="functions"][data-id="${scene.id}"]`;
    await page.waitForSelector(box, { timeout: T(8000) });
    // Suche filtert den Baum
    await page.$eval('#dlgMerge [data-q]', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, scene.name);
    await page.waitForFunction((n) => [...document.querySelectorAll('#dlgMerge [data-pv] li b')].every((b) => b.textContent.toLowerCase().includes(n.toLowerCase())), { timeout: T(3000) }, scene.name);
    await page.$eval(box, (b) => b.click());
    await page.$eval('#dlgMerge [data-q]', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
    // die gebrauchten Lampen sind jetzt angehakt und gesperrt, mit „gebraucht von …“
    await page.waitForFunction(() => document.querySelectorAll('#dlgMerge input[data-kind="fixtures"]:checked:disabled').length > 0, { timeout: T(3000) });
    const autoFx = await page.$$eval('#dlgMerge input[data-kind="fixtures"]:checked:disabled', (l) => l.length);
    assert.match(await page.$eval('#dlgMerge input[data-kind="fixtures"]:checked:disabled', (e) => e.closest('label').textContent), /gebraucht von|needed by/);
    assert.match(await page.$eval('#dlgMerge [data-sum]', (e) => e.textContent), /automatisch|automatically/);
    // Weiter: Konflikte – gleicher Name der Szene, gleiche Lampen (Vorschlag: vorhandene benutzen), Zusammenfassung
    await clickNow('#dlgMerge [data-next]');
    await page.waitForSelector('#dlgMerge [data-step2]:not([hidden]) .pmsum', { timeout: T(3000) });
    assert.strictEqual(await page.$eval(`#dlgMerge select[data-name="functions"][data-id="${scene.id}"]`, (e) => e.value), 'rename');
    const fxSel = await page.$$eval('#dlgMerge select[data-fx]', (l) => l.map((x) => x.value));
    assert.strictEqual(fxSel.length, autoFx, 'je Lampe eine Wahl');
    assert.ok(fxSel.every((v) => /^\d+$/.test(v)), 'gleiche Lampen: vorhandene benutzen ' + fxSel);
    await clickNow('#dlgMerge [data-go]');
    await page.waitForFunction(() => !document.querySelector('#dlgMerge [data-res]').hidden, { timeout: T(8000) });
    const after = await page.evaluate(async () => ({ fx: (await window.ldc.api.call('fixture.list')).length, fn: await window.ldc.api.call('function.list') }));
    assert.strictEqual(after.fx, before.fx.length, 'keine neuen Lampen');
    const copy = after.fn.find((f) => f.name === scene.name + ' (2)');
    assert.ok(copy, 'Szene mit Zusatz „(2)“ übernommen');
    const vals = (await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), copy.id)).values;
    assert.ok(vals.length && vals.every((v) => before.fx.includes(v.fixture)), 'Szene zeigt auf die vorhandenen Lampen');
    // Übernahme zurücknehmen (Rückfrage)
    dialogAnswer = { confirm: true };
    await clickNow('#dlgMerge [data-revert]');
    await page.waitForFunction((n) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.name === n)), { timeout: T(5000), polling: 300 }, scene.name + ' (2)');
    dialogAnswer = {};
    assert.strictEqual(await page.$eval('#dlgMerge [data-revert]', (e) => e.disabled), true, 'nur einmal');
    await clickNow('#dlgMerge [data-close]');
    await page.evaluate(() => document.querySelector('#dlgProjects').close());
  } finally {
    dialogAnswer = {};
    if (fs.existsSync(file)) fs.unlinkSync(file);
    await page.evaluate(() => { for (const id of ['dlgMerge', 'dlgProjects']) document.getElementById(id)?.open && document.getElementById(id).close(); }).catch(() => {});
  }
});

await step('Zugang & PINs: Bediener-PIN setzen, damit anmelden, Gastzugang abschalten', async () => {
  await openSettings('zugang');
  await setVal('#acPinOp', '2468');
  await page.click('#dlgSettings button[data-pin="operator"]');
  await page.waitForFunction(() => document.querySelector('#acPinOp').placeholder.startsWith('gesetzt'), { timeout: T(5000) });
  assert.strictEqual((await page.evaluate(() => window.ldc.api.call('auth.settings.get'))).pins.operator, true);
  // zweiter Browser-Tab: mit PIN anmelden → Bediener
  const p2 = await browser.newPage();
  await p2.goto(BASE + '/app/');
  await p2.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000) });
  assert.strictEqual(await p2.evaluate(() => window.ldc.api.login({ pin: '2468' }).then((r) => r.role)), 'operator');
  await p2.close();
  // Gastzugang aus und wieder an
  await page.click('#acGuest');
  await page.waitForFunction(() => window.ldc.api.call('auth.settings.get').then((s) => s.guest === false), { timeout: T(5000), polling: 300 });
  await page.click('#acGuest');
  await page.waitForFunction(() => window.ldc.api.call('auth.settings.get').then((s) => s.guest === true), { timeout: T(5000), polling: 300 });
  // Konto anlegen und wieder löschen
  await setVal('#acNewUser', 'Küster'); await setVal('#acNewPw', 'kerzenlicht'); await page.select('#acNewRole', 'operator');
  await page.click('#acAddUser');
  await page.waitForSelector('#acUsers button[data-rmuser="Küster"]', { timeout: T(5000) });
  await page.click('#acUsers button[data-rmuser="Küster"]');
  await page.waitForFunction(() => !document.querySelector('#acUsers button[data-rmuser="Küster"]'), { timeout: T(5000) });
  await page.click('#dlgSettings button[data-pindel="operator"]');
  await page.waitForFunction(() => window.ldc.api.call('auth.settings.get').then((s) => s.pins.operator === false), { timeout: T(5000), polling: 300 });
  await closeSettings();
});

await step('Zugang › KI-Assistent (MCP): einschalten, Schlüssel nur einmal sichtbar, Befehl mit Adresse, widerrufen', async () => {
  await openSettings('zugang');
  await page.waitForFunction(() => !document.querySelector('#acMcp').hidden && document.querySelector('#acMcpState').textContent, { timeout: T(5000) });
  assert.strictEqual(await page.$eval('#acMcpOn', (e) => e.checked), false, 'Standard aus');
  assert.strictEqual(await page.$eval('#acMcpNew', (e) => e.hidden), true);
  await page.click('#acMcpOn');
  await page.waitForFunction(() => window.ldc.api.call('mcp.settings.get').then((s) => s.enabled), { timeout: T(5000), polling: 300 });
  await page.click('#acMcpKey');
  await page.waitForFunction(() => !document.querySelector('#acMcpNew').hidden && document.querySelector('#acMcpKeyVal').value.startsWith('ldc_'), { timeout: T(5000) });
  const key = await page.$eval('#acMcpKeyVal', (e) => e.value);
  const cmd = await page.$eval('#acMcpCmd', (e) => e.value);
  const host = new URL(BASE).host;
  assert.strictEqual(cmd, `claude mcp add --transport http lightdeck http://${host}/mcp --header "Authorization: Bearer ${key}"`);
  // der Schlüssel funktioniert an /mcp
  const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
  assert.strictEqual(r.status, 200);
  // Fenster schließen und neu öffnen: Schlüssel nicht mehr sichtbar, Befehl mit Platzhalter
  await closeSettings();
  await openSettings('zugang');
  await page.waitForFunction(() => /…/.test(document.querySelector('#acMcpState').textContent), { timeout: T(5000) });
  assert.strictEqual(await page.$eval('#acMcpNew', (e) => e.hidden), true);
  assert.ok(!(await page.$eval('#acMcpCmd', (e) => e.value)).includes(key), 'Schlüssel nach dem Schließen nicht mehr sichtbar');
  assert.ok(!(await page.content()).includes(key));
  await page.click('#acMcpRevoke');   // Rückfrage bestätigt der Dialog-Handler
  await page.waitForFunction(() => window.ldc.api.call('mcp.settings.get').then((s) => !s.hasKey), { timeout: T(5000), polling: 300 });
  await page.click('#acMcpOn');
  await page.waitForFunction(() => window.ldc.api.call('mcp.settings.get').then((s) => !s.enabled), { timeout: T(5000), polling: 300 });
  assert.strictEqual((await fetch(BASE + '/mcp', { method: 'POST', body: '{}' })).status, 404);
  await closeSettings();
});

await step('Kollektion aus einem QLC+-Projekt erscheint als Kachel und startet ihre Funktionen', async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE Workspace>\n<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="VirtualConsole">
 <Creator><Name>Q Light Controller Plus</Name><Version>5.4.0</Version><Author>Test</Author></Creator>
 <Engine><InputOutputMap><Universe Name="Universe 1" ID="0"/></InputOutputMap>
  <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>3 Channel</Mode><ID>0</ID><Name>Lampe</Name><Universe>0</Universe><Address>0</Address><Channels>3</Channels></Fixture>
  <Function ID="0" Type="Scene" Name="Rot"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,255,1,0,2,0</FixtureVal></Function>
  <Function ID="1" Type="Scene" Name="Blau"><Speed FadeIn="0" FadeOut="0" Duration="0"/><FixtureVal ID="0">0,0,1,0,2,200</FixtureVal></Function>
  <Function ID="2" Type="Collection" Name="Rot und Blau"><Step Number="0">0</Step><Step Number="1">1</Step></Function>
 </Engine><VirtualConsole><Frame Caption=""/></VirtualConsole></Workspace>`;
  await page.evaluate((x) => window.ldc.api.call('project.import', { xml: x }), xml);
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 3, { timeout: T(15000) });
  if (await page.evaluate(() => window.ldc.st.layoutId !== 'auto')) await page.select('#layoutSel', 'auto');
  await page.waitForFunction(() => [...document.querySelectorAll('.pad .kind')].some((k) => k.textContent === 'Kollektion'), { timeout: T(5000) });
  await tapNow('.pad.collection');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === 2)?.running && l.find((f) => f.id === 0)?.running), { timeout: T(5000), polling: 300 });
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
});

await step('KI-Assistent (MCP Stufe 2): Hinweis bei KI-Änderung, 🤖 in Listen, „✓ übernehmen“, Protokoll mit ↺ rückgängig', async () => {
  const key = await page.evaluate(async () => { await window.ldc.api.call('mcp.settings.set', { enabled: true, role: 'prepare' }); return (await window.ldc.api.call('mcp.key.create')).key; });
  // Schreib-Werkzeuge nur in einer von initialize vergebenen Sitzung
  const init = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'web-test', version: '1' } } }) });
  const mcpSession = init.headers.get('mcp-session-id');
  const mcpCall = async (name, args) => {
    const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, 'Mcp-Session-Id': mcpSession },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const j = await r.json();
    assert.ok(j.result && !j.result.isError, JSON.stringify(j));
    return JSON.parse(j.result.content[0].text);   // ohne MCP-Protocol-Version (2025-03-26) gibt es kein structuredContent
  };
  const sc = await mcpCall('create_scene', { name: 'KI Abend', fixtures: [{ fixture: 'Lampe', color: '#ff8800', intensity: 60 }] });
  // Hinweis auf allen Geräten
  await page.waitForFunction(() => /🤖/.test(document.querySelector('#banner').textContent) && /KI Abend/.test(document.querySelector('#banner').textContent), { timeout: T(5000) });
  const song = await mcpCall('create_song', { title: 'KI Abendlied', base: 'Rot' });
  // 🤖 in den Auswahlfeldern (fnselect.js) und in der Szenen-Liste
  await page.waitForFunction(async (id) => { const { fnOptions } = await import('./js/fnselect.js'); const fns = await window.ldc.api.call('function.list'); return /🤖 KI Abend</.test(fnOptions(fns, { selected: id })); },
    { timeout: T(5000), polling: 300 }, sc.created.id);
  await clickNow('#areas button[data-area="setup"]');
  await subnav('scenes');
  await page.waitForFunction((id) => /🤖/.test(document.querySelector(`#scList button[data-id="${id}"]`)?.textContent || ''), { timeout: T(5000) }, sc.created.id);
  // Lied: 🤖 in der Liste, im Editor „✓ übernehmen“ → Markierung weg (Lied und seine Funktionen)
  await subnav('songs');
  const sid = song.created.song;
  await page.waitForFunction((x) => /🤖/.test(document.querySelector(`#setupSongs [data-song="${x}"]`)?.textContent || ''), { timeout: T(5000) }, sid);
  await clickNow(`#setupSongs [data-song="${sid}"]`);
  await page.waitForSelector('#setupSongs [data-aimark]:not([hidden]) .aiaccept', { timeout: T(5000) });
  await clickNow('#setupSongs [data-aimark] .aiaccept');
  await page.waitForFunction((x, c) => window.ldc.api.call('project.extra.get', { key: 'aiCreated' }).then((r) => !r.value?.songs?.[x] && !r.value?.functions?.[String(c)]),
    { timeout: T(5000), polling: 300 }, sid, song.created.cuelist.id);
  await page.waitForFunction((x) => !/🤖/.test(document.querySelector(`#setupSongs [data-song="${x}"]`)?.textContent || '🤖'), { timeout: T(5000) }, sid);
  // Protokoll in ☰ › Zugang & PINs: neueste zuerst, Szene zurücknehmen
  await openSettings('zugang');
  await page.waitForFunction(() => document.querySelectorAll('#acMcpChanges .mcpentry').length >= 2, { timeout: T(5000) });
  const texts = await page.$$eval('#acMcpChanges .mcpentry .mcptext', (l) => l.map((e) => e.textContent));
  assert.match(texts[0], /KI Abendlied/, 'neueste zuerst: ' + texts.join(' | '));
  const undoId = await page.evaluate(() => window.ldc.api.call('mcp.changes.get').then((r) => r.entries.find((e) => /KI Abend“/.test(e.summary)).id));
  await clickNow(`#acMcpChanges [data-mcpundo="${undoId}"]`);
  await page.waitForFunction((id) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.id === id)), { timeout: T(5000), polling: 300 }, sc.created.id);
  await page.waitForFunction(() => document.querySelector('#acMcpChanges .mcpentry.undone'), { timeout: T(5000) });
  assert.ok(await page.$('#acMcpChanges [data-mcprevert]'), 'Knopf „Sitzung zurücknehmen“');
  await closeSettings();
  await page.evaluate(async (x) => {
    const songs = (await window.ldc.api.call('project.extra.get', { key: 'songs' })).value.filter((s) => s.id !== x.sid);
    await window.ldc.api.call('project.extra.set', { key: 'songs', value: songs });
    await window.ldc.api.call('function.delete', { id: x.chaser });
    await window.ldc.api.call('mcp.key.revoke'); await window.ldc.api.call('mcp.settings.set', { enabled: false, role: 'read' });
  }, { sid, chaser: song.created.cuelist.id });
  await clickNow('#areas button[data-area="play"]');
});

await step('KI-Assistent (MCP Stufe 3): 3D-Bild über den offenen Browser, Licht zum Ansehen mit Hinweis und Stopp, Schalter', async () => {
  const key = await page.evaluate(async () => {
    await window.ldc.api.call('mcp.settings.set', { enabled: true, role: 'prepare', allowPreview: true });
    return (await window.ldc.api.call('mcp.key.create')).key;
  });
  const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, 'MCP-Protocol-Version': '2025-06-18' };
  const init = await fetch(BASE + '/mcp', { method: 'POST', headers: H,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'web-m3', version: '1' } } }) });
  H['Mcp-Session-Id'] = init.headers.get('mcp-session-id');
  const mcpCall = async (name, args) => {
    const r = await fetch(BASE + '/mcp', { method: 'POST', headers: H, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }) });
    const j = await r.json();
    assert.ok(j.result && !j.result.isError, JSON.stringify(j).slice(0, 400));
    return j.result;
  };
  // 3D-Bild: die offene Seite zeichnet die 3D-Ansicht unsichtbar mit den Werten der Szene und schickt es
  const r3 = await mcpCall('render_3d', { scene: 'Rot', camera: 'front' });
  const img = r3.content.find((c) => c.type === 'image');
  const png = Buffer.from(img.data, 'base64');
  assert.ok(png.subarray(1, 4).toString() === 'PNG', 'PNG');
  assert.strictEqual(png.readUInt32BE(16), 1024, 'Breite');
  assert.strictEqual(r3.structuredContent.camera, 'front');
  fs.writeFileSync('/tmp/m3-3d.png', png);
  assert.ok(!(await page.evaluate(() => window.ldc.api.call('function.list'))).some((f) => f.running), 'nichts gestartet');
  // Licht zum Ansehen: Hinweis mit Stopp auf allen Geräten
  await mcpCall('preview_live', { scene: 'Rot', seconds: 60 });
  await page.waitForFunction(() => !document.querySelector('#aiPreview').hidden && /Rot/.test(document.querySelector('#aiPreview').textContent), { timeout: T(5000) });
  assert.match(await page.$eval('#aiPreview', (e) => e.textContent), /🤖/);
  await clickNow('#aiPreview button');
  await page.waitForFunction(() => document.querySelector('#aiPreview').hidden, { timeout: T(5000) });
  await page.waitForFunction(() => window.ldc.api.call('mcp.preview.get').then((p) => !p.active), { timeout: T(5000), polling: 300 });
  // Schalter in ☰ › Zugang & PINs
  await openSettings('zugang');
  await page.waitForFunction(() => document.querySelector('#acMcpPreview').checked && !document.querySelector('#acMcpHuman').checked, { timeout: T(5000) });
  await page.click('#acMcpHuman');
  await page.waitForFunction(() => window.ldc.api.call('mcp.settings.get').then((s) => s.allowEditHuman), { timeout: T(5000), polling: 300 });
  await page.click('#acMcpPreview');
  await page.waitForFunction(() => window.ldc.api.call('mcp.settings.get').then((s) => !s.allowPreview), { timeout: T(5000), polling: 300 });
  await closeSettings();
  await page.evaluate(async () => {
    await window.ldc.api.call('mcp.key.revoke');
    await window.ldc.api.call('mcp.settings.set', { enabled: false, role: 'read', allowEditHuman: false, allowPreview: false });
  });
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

await step('Beispielprojekt über das Menü laden (Kirche mit Moving Heads)', async () => {
  await page.click('#tMenu');   // Beispielprojekt steckt im Fenster „Projekte“
  await page.click('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open] button[data-m="demo"]', { timeout: T(5000) });
  await clickNow('#dlgProjects button[data-m="demo"]');
  await page.waitForSelector('#dlgDemo[open]');
  dialogAnswer = {};
  await page.click('#dlgDemo button[data-demo="church2"]');
  await page.waitForFunction(() => window.ldc.api.call('fixture.list').then((l) => l.some((f) => /Spot Säule L/.test(f.name))), { timeout: T(20000), polling: 500 });
  await page.waitForFunction(() => window.ldc.st.show.functions.length > 0 && document.querySelectorAll('.pads .pad').length > 0, { timeout: T(15000) });
  const movers = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.filter((f) => /Spot/.test(f.name)).length));
  assert.strictEqual(movers, 2);
});

await step('Assistenten: Layout (frei, Fader je Gruppe), Farbstimmungen, Bewegungs-Effekte, Ablauf-Vorlage', async () => {
  await page.waitForFunction(() => window.ldc.st.show.groups?.length > 0 && window.ldc.st.show.fixtures.length > 0, { timeout: T(15000) });
  const open = async (tab) => {
    if (!(await page.$('#dlgAssist[open]'))) { await page.click('#tMenu'); await page.click('#menu button[data-m="assist"]'); await page.waitForSelector('#dlgAssist[open]'); }
    await page.click(`#asTabs button[data-t="${tab}"]`);
  };
  // Layout
  await open('layout');
  await page.$eval('#dlgAssist [data-k="name"]', (e) => { e.value = 'Assistent'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.match(await page.$eval('#asPrev', (e) => e.textContent), /Stimmungen: \d+.*Gruppen: \d+.*Allgemein: 3/);
  await page.click('#asGo');
  await page.waitForFunction(() => !document.querySelector('#dlgAssist').open && window.ldc.st.layouts.some((l) => l.name === 'Assistent'), { timeout: T(5000) });
  await page.waitForFunction(() => !window.ldc.dbg().savePending, { timeout: T(5000) });
  const ly = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value.find((l) => l.name === 'Assistent')));
  const pg = ly.pages[0];
  assert.ok(ly.pageOpts[pg.id].free, 'frei angeordnet');
  const nGroups = await page.evaluate(() => window.ldc.st.show.groups.length);
  assert.strictEqual(pg.items.filter((i) => i.type === 'fader' && i.kind === 'level').length, nGroups, 'ein Fader je Gruppe');
  assert.ok(pg.items.every((i) => ly.place[i.id]), 'jedes Element hat seinen Platz');
  assert.ok(await page.evaluate(() => document.querySelector('#pads').classList.contains('free') && document.querySelectorAll('#pads [data-item]').length > 5));
  // Farbstimmungen: nur Warmweiß
  await open('color');
  await page.$$eval('#dlgAssist [data-s]', (l) => l.forEach((c) => { c.checked = c.dataset.s === 'warm'; c.dispatchEvent(new Event('change', { bubbles: true })); }));
  assert.match(await page.$eval('#asPrev', (e) => e.textContent), /Warmweiß/);
  await page.click('#asGo');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name.startsWith('Warmweiß') && f.type === 'Scene')), { timeout: T(8000), polling: 300 });
  await page.waitForFunction(() => !document.querySelector('#dlgAssist').open, { timeout: T(8000) });   // Assistent ist ganz fertig
  // Bewegung: Kreis
  await open('move');
  await page.$$eval('#dlgAssist [data-m]', (l) => l.forEach((c) => { c.checked = c.dataset.m === 'circle'; c.dispatchEvent(new Event('change', { bubbles: true })); }));
  await page.click('#asGo');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name.startsWith('Bewegung: Kreis') && f.type === 'EFX')), { timeout: T(8000), polling: 300 });
  await page.waitForFunction(() => !document.querySelector('#dlgAssist').open, { timeout: T(8000) });   // Assistent ist ganz fertig
  // Ablauf-Vorlage: Andacht – sechs Schritte, jeder wartet auf „Weiter“
  await open('cue');
  await page.select('#dlgAssist [data-k="tpl"]', 'devotion');
  assert.strictEqual(await page.$$eval('#asPrev tr', (l) => l.length), 6);
  await page.click('#asGo');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.some((f) => f.name.startsWith('Andacht') && f.type === 'Chaser')), { timeout: T(8000), polling: 300 });
  const ch = await page.evaluate(async () => { const l = await window.ldc.api.call('function.list'); const f = l.filter((x) => x.name.startsWith('Andacht') && x.type === 'Chaser').pop(); return window.ldc.api.call('cue.get', { id: f.id }); });
  assert.strictEqual(ch.steps.length, 6);
  assert.deepStrictEqual(ch.steps.map((x) => x.note), ['Ankommen', 'Lied', 'Impuls', 'Stille / Gebet', 'Segen', 'Ende']);
  assert.ok(ch.steps.every((x) => x.hold === null || x.hold === undefined || x.hold < 0 || x.hold >= 4294967294), 'wartet auf Weiter: ' + JSON.stringify(ch.steps[0]));
  await page.select('#layoutSel', 'auto');
});

await step('Alles aus nur gedrückt halten (stoppt und gibt alles frei), Alles freigeben, Übersicht je Lampe, Ablauf-Element mit Schrittliste', async () => {
  await page.click('#areas button[data-area="play"]');
  await page.select('#layoutSel', 'auto').catch(() => {});
  const fx = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.slice(0, 2).map((f) => f.id)));
  const scenes = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Scene').slice(0, 3)));
  const sceneName = scenes[0].name;
  const setup = async () => {
    await page.evaluate(async (s, f) => {
      await window.ldc.api.call('function.start', { id: s });
      await window.ldc.api.call('engine.override.set', { key: 'quick-test', values: [{ fixture: f[0], channel: 0, value: 200 }] });
      await window.ldc.api.call('engine.level.set', { key: 'lvtest', value: 120, fixtures: [f[1]] });
    }, scenes[0].id, fx);
    await page.waitForFunction((s) => window.ldc.st.running[s] && window.ldc.st.overrides.has('quick-test'), { timeout: T(5000) }, scenes[0].id);
  };
  const state = () => page.evaluate((s) => window.ldc.api.call('engine.get').then((e) => ({ ov: e.overrides.length, lv: Object.keys(e.levels).length })).then(async (x) => ({ ...x, run: (await window.ldc.api.call('function.list')).find((f) => f.id === s).running })), scenes[0].id);
  // Antippen: nichts passiert (Hinweis)
  await setup();
  const b = await (await page.$('#bStop')).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(400);
  assert.deepStrictEqual(await state(), { ov: 1, lv: 1, run: true }, 'kurz angetippt: nichts aus');
  assert.match(await page.$eval('#banner', (e) => e.textContent).catch(() => ''), /gedrückt halten/i);
  // Übersicht je Lampe im Bereich Live
  await page.click('#areas button[data-area="live"]');
  await page.waitForFunction((n) => [...document.querySelectorAll('#lampList .lamp .src')].some((e) => e.textContent.includes(n)), { timeout: T(5000) }, sceneName);
  assert.ok(await page.$eval('#ovSection', (e) => !e.hidden), 'Übersteuert sichtbar');
  // Alles freigeben (Live): Übersteuerung und Fader weg, Szene läuft weiter
  await clickNow('#ovAll');
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.length && !Object.keys(e.levels).length), { timeout: T(5000), polling: 200 });
  assert.strictEqual((await state()).run, true, 'Freigeben stoppt keine Szene');
  // Gedrückt halten: alles aus und alles frei
  await setup();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(1100); await page.mouse.up();
  await page.waitForFunction(() => window.ldc.api.call('engine.get').then((e) => !e.overrides.length && !Object.keys(e.levels).length), { timeout: T(5000), polling: 200 });
  assert.strictEqual((await state()).run, false, 'gehalten: alles aus');
  // Ablauf-Element mit Schrittliste: Schritt antippen springt dorthin
  const ch = await page.evaluate((ids) => window.ldc.api.call('chaser.create', { name: 'Schrittliste-Test', steps: ids.map((id, i) => ({ function: id, note: 'Punkt ' + (i + 1), hold: null })) }), scenes.map((x) => x.id));
  await page.waitForFunction((n) => window.ldc.st.show.functions.some((f) => f.name === n), { timeout: T(8000) }, 'Schrittliste-Test');
  await page.evaluate(async () => {
    const f = window.ldc.st.show.functions.find((x) => x.name === 'Schrittliste-Test');
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lyS');
    layouts.push({ id: 'lyS', name: 'Schritte', pages: [{ id: 'pgS', name: 'S', items: [{ id: 'wCueS', type: 'cue', fn: f.id, size: 'b', steps: true }] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyS'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lyS');
  await page.waitForFunction(() => document.querySelectorAll('.widget[data-item="wCueS"] [data-cuestep]').length === 3, { timeout: T(5000) });
  await clickRetry('.widget[data-item="wCueS"] [data-cuestep="1"] b');
  await page.waitForFunction((i) => window.ldc.api.call('cue.get', { id: i }).then((c) => c.running && c.step === 1), { timeout: T(5000), polling: 200 }, ch.id);
  await page.waitForSelector('.widget[data-item="wCueS"] [data-cuestep="1"].cur', { timeout: T(3000) });
  await page.evaluate((i) => Promise.all([window.ldc.api.call('function.stopAll'), window.ldc.api.call('function.delete', { id: i })]), ch.id);
  await page.select('#layoutSel', 'auto');
});

await step('Szenen-Editor: Lampe und Gruppe wieder aus der Szene nehmen (auch im Server), Rückgängig', async () => {
  const sc = await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'Entfernen-Test' }));
  const g = await page.evaluate(() => window.ldc.api.call('group.list').then((l) => l.find((x) => x.fixtures.length >= 2)));
  assert.ok(g, 'Gruppe mit mindestens zwei Lampen');
  await subnav('scenes');
  await page.waitForFunction((n) => [...document.querySelectorAll('#scList button')].some((b) => b.textContent.startsWith(n)), { timeout: T(8000) }, 'Entfernen-Test');
  await page.evaluate((i) => document.querySelector(`#scList button[data-id="${i}"]`).click(), sc.id);
  await page.waitForFunction(() => document.querySelector('#scName')?.value === 'Entfernen-Test', { timeout: T(5000) });
  // Gruppe hinzufügen, dann eine einzelne Lampe herausnehmen
  await addToScene({ group: g.id });
  await page.waitForFunction((n) => document.querySelectorAll('#scEdit .scfx').length === n, { timeout: T(5000) }, g.fixtures.length);
  const one = g.fixtures[0];
  // Hinweis im Editor: Gruppen-Farbe mit Vorrang auf diesen Lampen
  await page.evaluate((f) => window.ldc.api.call('engine.override.set', { key: 'quick-all', values: [{ fixture: f, channel: 0, value: 50 }] }), one);
  await page.waitForFunction(() => [...document.querySelectorAll('#scEdit .scsrc.warn')].some((e) => /Vorrang/.test(e.textContent)), { timeout: T(5000) });
  await page.evaluate(() => window.ldc.api.call('engine.releaseAll'));
  await clickNow(`#scEdit [data-rmfx="${one}"]`);
  await page.waitForFunction((n) => document.querySelectorAll('#scEdit .scfx').length === n, { timeout: T(5000) }, g.fixtures.length - 1);
  const s1 = await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sc.id);
  assert.ok(!s1.fixtures.includes(one) && !s1.values.some((v) => v.fixture === one), 'Lampe auch im Server raus');
  // ganze Gruppe herausnehmen
  await page.waitForSelector(`#scEdit [data-rmgrp="${g.id}"]`, { timeout: T(3000) });
  await clickNow(`#scEdit [data-rmgrp="${g.id}"]`);
  await page.waitForFunction(() => document.querySelectorAll('#scEdit .scfx').length === 0, { timeout: T(5000) });
  const s2 = await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }), sc.id);
  assert.deepStrictEqual([s2.fixtures.length, s2.values.length], [0, 0], 'Szene leer');
  // Rückgängig bringt die Gruppe zurück
  await page.evaluate(() => window.ldc.api.call('project.undo'));
  await page.waitForFunction((i) => window.ldc.api.call('scene.get', { id: i }).then((x) => x.fixtures.length > 0 && x.values.length > 0), { timeout: T(5000), polling: 300 }, sc.id);
  await page.evaluate((i) => window.ldc.api.call('function.delete', { id: i }), sc.id);
  await page.click('#areas button[data-area="play"]');
});

await step('Solo-Gruppe mit vielen Szenen: Kacheln behalten ihre Größe, die Liste scrollt im Element (Mausrad im Element scrollt dort)', async () => {
  await page.click('#areas button[data-area="play"]');
  await page.evaluate(async () => {
    const fns = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 12).map((f) => f.id);
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const layouts = (r.value || []).filter((l) => l.id !== 'lySolo');
    layouts.push({ id: 'lySolo', name: 'Solo', pages: [{ id: 'pgSolo', name: 'S', items: [{ id: 'wSoloMany', type: 'solo', fns, size: 'b' }] }] });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
  });
  await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lySolo'), { timeout: T(8000) });
  await page.select('#layoutSel', 'lySolo');
  await page.waitForSelector('.widget[data-item="wSoloMany"] .wbtn.stile', { timeout: T(5000) });
  const m = await page.$eval('.widget[data-item="wSoloMany"] .wbtns', (e) => ({ n: e.querySelectorAll('.wbtn').length, minH: Math.min(...[...e.querySelectorAll('.wbtn')].map((b) => b.getBoundingClientRect().height)),
    scrolls: e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2, oy: getComputedStyle(e).overflowY, ox: getComputedStyle(e).overflowX }));
  assert.ok(m.n >= 8, 'viele Szenen: ' + m.n);
  assert.ok(m.minH >= 48, 'Kacheln nicht geschrumpft: ' + m.minH);
  assert.ok(m.scrolls && (m.oy === 'auto' || m.ox === 'auto'), 'Liste scrollt im Element: ' + JSON.stringify(m));
  // Position direkt vor dem Mausrad messen (eine Hinweis-Leiste vom vorigen Schritt kann die Seite noch verschieben)
  let scrolled = false;
  for (let i = 0; i < 2 && !scrolled; i++) {
    const r = await page.$eval('.widget[data-item="wSoloMany"] .wbtns', (e) => { e.scrollTop = 0; e.scrollLeft = 0; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await page.mouse.move(r.x, r.y); await page.mouse.wheel({ deltaY: 200 }); await sleep(300);
    scrolled = await page.$eval('.widget[data-item="wSoloMany"] .wbtns', (e) => e.scrollTop + e.scrollLeft > 0);
  }
  assert.ok(scrolled, 'Mausrad scrollt die Liste');
  await page.select('#layoutSel', 'auto');
});

await step('Paket A: ☆ Startfunktion und 🔍 „Wo benutzt?“ in Alle Funktionen, Seite per Taste blättern, RGB-Muster weich überblenden', async () => {
  const sc = await page.evaluate(() => window.ldc.api.call('scene.create', { name: 'PA-Web', values: [] }));
  await page.click('#areas button[data-area="setup"]');
  await subnav('fn');
  await page.waitForSelector(`#setupFn tr[data-id="${sc.id}"] [data-act="startup"]`, { timeout: T(5000) });
  await clickNow(`#setupFn tr[data-id="${sc.id}"] [data-act="startup"]`);
  await page.waitForFunction((i) => window.ldc.api.call('project.info').then((x) => x.startupFunction === i), { timeout: T(5000), polling: 300 }, sc.id);
  await page.waitForFunction((i) => document.querySelector(`#setupFn tr[data-id="${i}"] [data-act="startup"]`)?.classList.contains('on'), { timeout: T(5000) }, sc.id);
  assert.match(await page.$eval('#setupFn [data-startup]', (e) => e.textContent), /PA-Web/);
  await clickNow(`#setupFn tr[data-id="${sc.id}"] [data-act="usage"]`);
  await page.waitForSelector('dialog.usagedlg[open] .usage li', { timeout: T(5000) });
  assert.match(await page.$eval('dialog.usagedlg', (e) => e.textContent), /Startfunktion/);
  await clickNow('dialog.usagedlg [data-uclose]');
  await clickNow(`#setupFn tr[data-id="${sc.id}"] [data-act="startup"]`);
  await page.waitForFunction(() => window.ldc.api.call('project.info').then((x) => x.startupFunction === null), { timeout: T(5000), polling: 300 });
  // Seite per Taste (Numpad Bild↓ = „nächste Seite“) in Bedienen
  await page.evaluate(async () => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const l = { id: 'lyPg', name: 'Blättern', pages: [{ id: 'pgA', name: 'Erste', items: [{ id: 'hA', type: 'label', text: 'Erste Seite' }] }, { id: 'pgB', name: 'Zweite', items: [{ id: 'hB', type: 'label', text: 'Zweite Seite' }] }] };
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: [...(r.value || []), l] });
    const i = await window.ldc.api.call('project.extra.get', { key: 'inputs' });
    window.__inputsBefore = i.value ?? null;
    await window.ldc.api.call('project.extra.set', { key: 'inputs', value: [...(i.value || []), { universe: 0, channel: 109, action: 'page.next' }] });
  });
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => window.ldc.st.layouts.some((l) => l.id === 'lyPg'), { timeout: T(10000) });
  await page.select('#layoutSel', 'lyPg');
  await page.waitForFunction(() => /Erste Seite/.test(document.querySelector('#pads')?.textContent || ''), { timeout: T(5000) });
  await page.evaluate(() => window.ldc.api.call('input.simulate', { universe: 0, channel: 109, value: 255 }).then(() => window.ldc.api.call('input.simulate', { universe: 0, channel: 109, value: 0 })));
  await page.waitForFunction(() => /Zweite Seite/.test(document.querySelector('#pads')?.textContent || ''), { timeout: T(5000) });
  await page.evaluate(async () => {
    await window.ldc.api.call('project.extra.set', { key: 'inputs', value: window.__inputsBefore });
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => l.id !== 'lyPg') });
  });
  await page.select('#layoutSel', 'auto');
  // RGB-Muster: „weich überblenden“ (Regenbogen schaltet es selbst ein)
  const mx = await page.evaluate(async () => {
    const g = (await window.ldc.api.call('group.list'))[0];
    return window.ldc.api.call('matrix.create', { name: 'PA-Regenbogen', group: g.id, algorithm: 'One By One', colors: ['#ff0000', null] });
  });
  await page.click('#areas button[data-area="setup"]');
  await subnav('matrix');
  await page.waitForSelector(`#mxList button[data-id="${mx.id}"]`, { timeout: T(5000) });
  await clickNow(`#mxList button[data-id="${mx.id}"]`);
  await page.waitForSelector('#mxSmooth', { timeout: T(5000) });
  assert.strictEqual(await page.$eval('#mxSmooth', (c) => c.checked), false);
  await page.select('#mxAlgo', 'Regenbogen');
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.algorithm === 'Regenbogen' && m.fadeIn > 0 && m.fadeIn === m.duration), { timeout: T(5000), polling: 300 }, mx.id);
  await page.waitForFunction(() => document.querySelector('#mxSmooth')?.checked, { timeout: T(3000) });
  await page.$eval('#mxSmooth', (c) => { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((i) => window.ldc.api.call('matrix.get', { id: i }).then((m) => m.fadeIn === 0), { timeout: T(5000), polling: 300 }, mx.id);
  await page.evaluate(async (ids) => { for (const id of ids) await window.ldc.api.call('function.delete', { id }); }, [mx.id, sc.id]);
  await page.click('#areas button[data-area="play"]');
});

await step('Kanalgruppe anlegen (Einrichten › Gruppen) und Fader „Kanäle“ im Layout: Bereich, Übersteuerung, ganz unten freigeben', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('groups');
  await page.waitForSelector('#chGroups [data-cgrole]', { timeout: T(5000) });
  const roles = await page.$$eval('#chGroups [data-cgrole] option', (l) => l.map((o) => o.value));
  const role = roles.includes('dimmer') ? 'dimmer' : roles[0];
  await page.select('#chGroups [data-cgrole]', role);
  await page.$eval('#chGroups [data-cgname]', (i) => { i.value = 'Test-Fadergruppe'; });
  await clickNow('#chGroups [data-cgadd]');
  await page.waitForFunction(() => window.ldc.api.call('chgroup.list').then((l) => l.some((g) => g.name === 'Test-Fadergruppe')), { timeout: T(5000), polling: 300 });
  await page.waitForFunction(() => /Test-Fadergruppe/.test(document.querySelector('#chGroups .cglist')?.textContent || ''), { timeout: T(5000) });
  const cg = await page.evaluate(() => window.ldc.api.call('chgroup.list').then((l) => l.find((g) => g.name === 'Test-Fadergruppe')));
  // Layout mit Fader „Kanäle“: Bereich 50–150
  await page.evaluate(async (gid) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const l = { id: 'lyCf', name: 'Kanalfader', pages: [{ id: 'pgCf', name: 'S', items: [{ id: 'cfF', type: 'fader', kind: 'channels', chgroup: gid, min: 50, max: 150, invert: false, release0: true, fn: '', fixtures: [], groups: [], label: '', color: '', size: 't' }] }] };
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: [...(r.value || []), l] });
  }, cg.id);
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction(() => window.ldc.st.layouts.some((l) => l.id === 'lyCf') && window.ldc.st.chgroups?.length, { timeout: T(10000) });
  await page.select('#layoutSel', 'lyCf');
  await page.waitForSelector('.pad.lfader[data-item="cfF"]:not(.missing)', { timeout: T(5000) });
  const ch0 = cg.channels[0];
  const fxu = await page.evaluate((fid) => window.ldc.st.show.fixtures.find((f) => f.qlcId === fid), ch0.fixture);
  const out = () => page.evaluate((u, addr) => window.ldc.api.call('universe.values', { universe: u }).then((r) => r.values[addr - 1]), fxu.universe, fxu.address + ch0.channel);
  // Fader ganz nach oben ziehen → 150 (erst sichtbar scrollen; langsame Rechner: ein zweiter Versuch)
  let tr;
  for (let k = 0; k < 2; k++) {
    await page.$eval('.pad.lfader[data-item="cfF"]', (e) => e.scrollIntoView({ block: 'center' })); await sleep(300);
    tr = await (await page.$('.pad.lfader[data-item="cfF"] .track')).boundingBox();
    await page.mouse.move(tr.x + tr.width / 2, tr.y + tr.height - 2); await page.mouse.down();
    await page.mouse.move(tr.x + tr.width / 2, tr.y - 10, { steps: 6 }); await page.mouse.up();
    const ok = await page.waitForFunction(async (u, addr) => (await window.ldc.api.call('universe.values', { universe: u })).values[addr - 1] === 150,
      { timeout: T(5000), polling: 300 }, fxu.universe, fxu.address + ch0.channel).then(() => true).catch(() => false);
    if (ok) break;
    if (k === 1) assert.fail('Fader „Kanäle“ setzt nicht 150: ' + await out());
  }
  const cfk = `cf:${cg.id}:50-150`;   // gemeinsamer Schlüssel: Kanalgruppe + Einstellungen (Fader mit gleichem Ziel = ein Regler)
  assert.ok(await page.evaluate((k) => window.ldc.api.call('engine.get').then((e) => e.overrides.includes(k)), cfk), 'Übersteuerung aktiv');
  // ganz nach unten → freigegeben
  tr = await (await page.$('.pad.lfader[data-item="cfF"] .track')).boundingBox();
  await page.mouse.move(tr.x + tr.width / 2, tr.y + 5); await page.mouse.down();
  await page.mouse.move(tr.x + tr.width / 2, tr.y + tr.height + 20, { steps: 6 }); await page.mouse.up();
  await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => !e.overrides.includes(k)), { timeout: T(5000), polling: 300 }, cfk);
  assert.notStrictEqual(await out(), 150);
  await page.evaluate(async (gid) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => l.id !== 'lyCf') });
    await window.ldc.api.call('chgroup.delete', { id: gid });
  }, cg.id);
  await page.select('#layoutSel', 'auto');
});

await step('Kanalgruppe mit festen Begleitwerten: Vorlage „Dimmer + Weiß voll“, Kanal auf „fest“ stellen, Fader „Kanäle“ (1 % → Weiß voll), ganz unten Szene zurück', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api;
    const lib = (await a.call('library.search', { q: 'theatre 36x3w' })).items.find((i) => /36x3W CW\/WW/.test(i.model));
    const fx = [];
    for (const [n, adr] of [['COB-A', 500], ['COB-B', 505]]) fx.push((await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: 'Standard', name: n, universe: 1, address: adr, force: true })).fixtures[0].id);
    const g = await a.call('group.create', { name: 'COB-Test', fixtures: fx });
    // Szene: Dimmer 77, Warmweiß 33 – nach dem Freigeben wieder da
    const sc = await a.call('scene.create', { name: 'COB-Grund', values: fx.flatMap((f) => [{ fixture: f, channel: 2, value: 77 }, { fixture: f, channel: 1, value: 33 }]) });
    return { fx, grp: g.id, sc: sc.id };
  });
  await page.click('#areas button[data-area="setup"]');
  await subnav('groups');
  await page.waitForFunction(() => window.ldc.st.show.fixtures.some((f) => f.name === 'COB-B'), { timeout: T(10000) });
  const sgid = String(ids.grp);   // Lampengruppe aus QLC+ (eben angelegt – muss sofort wählbar sein)
  await page.waitForFunction((v) => [...document.querySelectorAll('#chGroups [data-cgsrc] option')].some((o) => o.value === v), { timeout: T(5000) }, sgid);
  await page.select('#chGroups [data-cgsrc]', sgid);
  await page.$eval('#chGroups [data-cgname]', (i) => { i.value = 'COB Dimmer + Weiß'; });
  await clickNow('#chGroups [data-cgpreset]');
  await page.waitForFunction(() => window.ldc.api.call('chgroup.list').then((l) => l.some((g) => g.name === 'COB Dimmer + Weiß')), { timeout: T(5000), polling: 300 });
  let cg = await page.evaluate(() => window.ldc.api.call('chgroup.list').then((l) => l.find((g) => g.name === 'COB Dimmer + Weiß')));
  const mode = (g, f, ch) => { const c = g.channels.find((x) => x.fixture === f && x.channel === ch); return c ? (c.mode === 'fixed' ? c.value : 'follow') : undefined; };
  for (const f of ids.fx) assert.deepStrictEqual([mode(cg, f, 2), mode(cg, f, 1), mode(cg, f, 0)], ['follow', 255, 0], 'Vorlage: Dimmer folgt, Warmweiß 255, Kaltweiß 0');
  // Editor ist aufgeklappt: Kaltweiß der ersten Lampe auf „fest 40“
  const row = `#chGroups [data-cgedit-of="${cg.id}"] .cgrow[data-k="${ids.fx[0]}:0"]`;
  await page.waitForSelector(row + ' [data-cgval]', { timeout: T(5000) });
  assert.strictEqual(await page.$eval(row + ' [data-cgmode]', (s) => s.value), 'fixed');
  await page.$eval(row + ' [data-cgval]', (i) => { i.value = '40'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction((gid, f) => window.ldc.api.call('chgroup.list').then((l) => l.find((g) => g.id === gid)?.channels.find((c) => c.fixture === f && c.channel === 0)?.value === 40), { timeout: T(5000), polling: 300 }, cg.id, ids.fx[0]);
  cg = await page.evaluate((gid) => window.ldc.api.call('chgroup.list').then((l) => l.find((g) => g.id === gid)), cg.id);
  // Layout mit Fader „Kanäle“ auf die Gruppe, Szene läuft
  await page.evaluate(async (gid, sc) => {
    const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
    const l = { id: 'lyCw', name: 'COB-Fader', pages: [{ id: 'pgCw', name: 'S', items: [{ id: 'cwF', type: 'fader', kind: 'channels', chgroup: gid, min: 0, max: 255, invert: false, release0: true, fn: '', fixtures: [], groups: [], label: '', color: '', size: 't' }] }] };
    await window.ldc.api.call('project.extra.set', { key: 'layouts', value: [...(r.value || []), l] });
    await window.ldc.api.call('function.start', { id: sc });
  }, cg.id, ids.sc);
  await page.click('#areas button[data-area="play"]');
  await page.waitForFunction((gid) => window.ldc.st.layouts.some((l) => l.id === 'lyCw') && window.ldc.st.chgroups?.some((g) => g.id === gid && g.channels.some((c) => c.value === 40)), { timeout: T(10000) }, cg.id);
  await page.select('#layoutSel', 'lyCw');
  await page.waitForSelector('.pad.lfader[data-item="cwF"]:not(.missing)', { timeout: T(5000) });
  const addr = await page.evaluate((l) => l.map((id) => window.ldc.st.show.fixtures.find((f) => f.qlcId === id).address), ids.fx);
  // je Lampe [Kaltweiß, Warmweiß, Dimmer]
  const vals = () => page.evaluate((as) => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => as.map((a) => [r.values[a - 1], r.values[a], r.values[a + 1]])), addr);
  const waitVals = async (ok, what) => {
    const t0 = Date.now();
    for (;;) { const v = await vals(); if (ok(v)) return v; if (Date.now() - t0 > T(6000)) assert.fail(what + ': ' + JSON.stringify(v)); await sleep(300); }
  };
  await waitVals((v) => v.every((x) => x[1] === 33 && x[2] === 77), 'Szene läuft');
  const drag = async (fromK, toK) => {
    await page.$eval('.pad.lfader[data-item="cwF"]', (e) => e.scrollIntoView({ block: 'center' })); await sleep(300);
    const tr = await (await page.$('.pad.lfader[data-item="cwF"] .track')).boundingBox();
    // über die Enden hinaus: weit außerhalb ziehen – verschiebt sich die Seite beim Ziehen (CI: 45 px), bleibt es trotzdem ganz oben/unten
    const y = (k) => (k > 1 ? tr.y - 150 : k < 0 ? tr.y + tr.height + 150 : tr.y + tr.height * (1 - k));
    await page.mouse.move(tr.x + tr.width / 2, y(fromK)); await page.mouse.down();
    await page.mouse.move(tr.x + tr.width / 2, y(toK), { steps: 6 }); await page.mouse.up();
  };
  // knapp über 0 (≈ 2 %): Dimmer klein, Warmweiß 255, Kaltweiß 0 bzw. 40
  let v;
  for (let k = 0; ; k++) {
    await drag(0.3, 0.02);
    v = await waitVals((x) => x.every((c) => c[1] === 255), 'Weiß voll bei kleinem Fader').catch((e) => (k ? Promise.reject(e) : null));
    if (v) break;
  }
  assert.deepStrictEqual(v.map((x) => [x[0], x[1]]), [[40, 255], [0, 255]], 'feste Werte');
  assert.ok(v.every((x) => x[2] > 0 && x[2] < 30), 'Dimmer folgt dem Fader (klein): ' + JSON.stringify(v));
  // ganz oben: Dimmer 255
  await drag(0.1, 1.1);
  await waitVals((x) => x.every((c) => c[2] === 255 && c[1] === 255), 'Fader oben');
  // ganz unten: freigegeben, Szene wieder da
  await drag(0.9, -0.2);
  await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => !e.overrides.includes(k)), { timeout: T(5000), polling: 300 }, `cf:${cg.id}:0-255`);
  await waitVals((x) => x.every((c) => c[0] === 0 && c[1] === 33 && c[2] === 77), 'freigegeben → Szene');
  await page.evaluate(async (gid, i) => {
    const a = window.ldc.api;
    const r = await a.call('project.extra.get', { key: 'layouts' });
    await a.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => l.id !== 'lyCw') });
    await a.call('function.stop', { id: i.sc }); await a.call('function.delete', { id: i.sc });
    await a.call('chgroup.delete', { id: gid });
    await a.call('group.delete', { id: i.grp });
    for (const f of i.fx) await a.call('fixture.remove', { id: f });
  }, cg.id, ids);
  await page.select('#layoutSel', 'auto');
});

await step('Kanal-Programme (Fähigkeiten aus der Gerätedatei): Auswahl im Szenen-Editor setzt den Bereich, Regler führt die Auswahl mit, Live zeigt das Programm', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api;
    const lib = (await a.call('library.search', { q: 'stairville par 36' })).items[0];
    const r = await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '8 Channel', name: 'Programm-Par', universe: 1, address: 480, force: true });
    const fid = (r.fixtures || [r])[0].id;
    const r2 = await a.call('fixture.add', { manufacturer: lib.manufacturer, model: lib.model, mode: '8 Channel', name: 'Programm-Par 2', universe: 1, address: 490, force: true });
    const fid2 = (r2.fixtures || [r2])[0].id;
    const sc = await a.call('scene.create', { name: 'Programm-Test', values: [{ fixture: fid, channel: 0, value: 0 }, { fixture: fid2, channel: 0, value: 0 }] });
    return { fid, fid2, sid: sc.id };
  });
  // Fähigkeiten kommen aus der Gerätedefinition in das Show-Modell
  await page.waitForFunction((fid) => window.ldc.st.show.fixtures.find((f) => f.qlcId === fid)?.channels?.[6]?.caps?.length === 8, { timeout: T(10000), polling: 300 }, ids.fid);
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  await page.waitForSelector(`#scList button[data-id="${ids.sid}"]`, { timeout: T(5000) });
  await clickNow(`#scList button[data-id="${ids.sid}"]`);
  const sel = `.scfx[data-fx="${ids.fid}"] select[data-capch="6"]`;
  await page.waitForSelector(sel, { timeout: T(5000) });
  await page.$eval(`.scfx[data-fx="${ids.fid}"] details.more`, (d) => { d.open = true; });
  assert.ok((await page.$$eval(`${sel} option`, (l) => l.map((o) => o.textContent))).some((x) => /Auto-mix effect/.test(x)), 'Programme aus der Datei');
  await page.select(sel, '4');   // Auto-mix effect: 128–159
  await page.waitForFunction((sid) => window.ldc.api.call('scene.get', { id: sid }).then((x) => x.values.some((v) => v.channel === 6 && v.value === 128)), { timeout: T(5000), polling: 300 }, ids.sid);
  assert.strictEqual(await page.$eval(`.scfx[data-fx="${ids.fid}"] input[data-ch="6"]`, (r) => r.value), '128');
  // Szenen aus Programmen: je Bereich eine Szene, Ordner = Kanalname
  await clickNow('#scCaps');
  await page.waitForSelector('dialog.capscenes[open] [data-ch]', { timeout: T(5000) });
  const chOpt = await page.$$eval('dialog.capscenes [data-ch] option', (l) => l.map((o) => o.value));
  assert.ok(chOpt.includes('Operating mode selection'), 'Kanal mit Programmen: ' + chOpt);
  await page.select('dialog.capscenes [data-ch]', 'Operating mode selection');
  await page.$eval('dialog.capscenes [data-folder]', (i) => { i.value = 'Programme Test'; });
  await clickNow('dialog.capscenes [data-go]');
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.path === 'Programme Test').length === 8), { timeout: T(10000), polling: 400 });
  const gen = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.path === 'Programme Test')));
  const auto = gen.find((f) => /Auto-mix/.test(f.name));
  assert.ok(await page.evaluate((i) => window.ldc.api.call('scene.get', { id: i }).then((x) => x.values.some((v) => v.channel === 6 && v.value === 128)), auto.id), 'Auto-mix = 128');
  await page.evaluate(async (ids) => { for (const id of ids) await window.ldc.api.call('function.delete', { id }); }, gen.map((f) => f.id));
  // Regler in einen anderen Bereich ziehen → Auswahl folgt (erst, wenn die Liste nach dem Erzeugen neu geladen ist)
  await sleep(1500);
  await page.waitForSelector(sel, { timeout: T(5000) });
  await page.$eval(`.scfx[data-fx="${ids.fid}"] input[data-ch="6"]`, (r) => { r.value = '200'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction((sid) => window.ldc.api.call('scene.get', { id: sid }).then((x) => x.values.some((v) => v.channel === 6 && v.value === 200)), { timeout: T(5000), polling: 300 }, ids.sid);
  await page.waitForFunction((x) => document.querySelector(x)?.value === '6', { timeout: T(5000) }, sel)
    .catch(async () => assert.strictEqual(await page.$eval(sel, (e) => e.value), '6', 'Chase (12 colours)'));
  // Werte kopieren und in eine zweite gleiche Lampe einfügen (gleiche Art: Kanal für Kanal)
  const fid2 = ids.fid2;
  await clickNow(`.scfx[data-fx="${ids.fid}"] [data-cpfx]`);
  await page.waitForSelector(`.scfx[data-fx="${fid2}"] [data-pafx]`, { timeout: T(5000) });
  await clickNow(`.scfx[data-fx="${fid2}"] [data-pafx]`);
  await page.waitForFunction((sid, f2) => window.ldc.api.call('scene.get', { id: sid }).then((x) => x.values.some((v) => v.fixture === f2 && v.channel === 6 && v.value === 200)), { timeout: T(5000), polling: 300 }, ids.sid, fid2);
  // Live: Lampe antippen zeigt das laufende Programm
  await page.evaluate((sid) => window.ldc.api.call('function.start', { id: sid }), ids.sid);
  await page.click('#areas button[data-area="live"]');
  await page.waitForSelector(`#lampList .lamp[data-fid="fx${ids.fid}"]`, { timeout: T(5000) });
  await clickNow(`#lampList .lamp[data-fid="fx${ids.fid}"]`);
  await page.waitForFunction(() => /Chase \(12 colours\)/.test(document.querySelector('#dlgLamp .lampch')?.textContent || ''), { timeout: T(5000) });
  await clickNow('#dlgLamp [data-lclose]');
  await page.evaluate(async (x) => { await window.ldc.api.call('function.stopAll'); await window.ldc.api.call('function.delete', { id: x.sid }); await window.ldc.api.call('fixture.remove', { id: x.fid }); await window.ldc.api.call('fixture.remove', { id: x.fid2 }); }, ids);
  await page.click('#areas button[data-area="play"]');
});

await step('Ablauf: nach „Weiter“ wieder zu „Jetzt / Als Nächstes“ (mit Notizen) gescrollt, wenn man in der Liste weit unten war', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api, sc = [];
    for (let i = 0; i < 20; i++) sc.push((await a.call('scene.create', { name: 'Scroll ' + i, values: [] })).id);
    const cue = (await a.call('chaser.create', { name: 'Scroll-Ablauf', steps: sc.map((f, i) => ({ function: f, note: 'Punkt ' + (i + 1) + (i === 2 ? '\nNotiz drei' : ''), hold: null })) })).id;
    return { sc, cue };
  });
  try {
    await page.click('#areas button[data-area="cue"]');
    await page.evaluate((i) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: i })), ids.cue);
    await page.waitForFunction((n) => (document.querySelector('#cueSel')?.selectedOptions[0]?.textContent || '').includes(n), { timeout: T(5000) }, 'Scroll-Ablauf');
    /* „Weiter“, bis der Schritt n angezeigt wird (ein Klick direkt nach dem Wechsel des Ablaufs kann auf CI verloren gehen) */
    const goTo = async (n) => {
      for (let k = 0; k < 4; k++) {
        if (new RegExp('^' + n + '\\.').test(await page.$eval('#cueCur', (e) => e.textContent))) return;
        await clickNow('#cueGo');
        const ok = await page.waitForFunction((x) => new RegExp('^' + x + '\\.').test(document.querySelector('#cueCur').textContent), { timeout: T(3000) }, n).then(() => true, () => false);
        if (ok) return;
      }
      throw new Error('Schritt ' + n + ' nicht erreicht: ' + await page.$eval('#cueCur', (e) => e.textContent));
    };
    await goTo(1); await goTo(2);
    await page.evaluate(() => { const a = document.querySelector('#areaCue'); a.scrollTop = a.scrollHeight; });
    await page.waitForFunction(() => { const a = document.querySelector('#areaCue'); return a.querySelector('.cuebig').getBoundingClientRect().bottom < a.getBoundingClientRect().top; }, { timeout: T(3000) });
    await clickNow('#cueGo');
    await page.waitForFunction(() => /^3\./.test(document.querySelector('#cueCur').textContent), { timeout: T(5000) });
    await page.waitForFunction(() => { const a = document.querySelector('#areaCue').getBoundingClientRect(), b = document.querySelector('#areaCue .cuebig').getBoundingClientRect(); return b.top >= a.top - 1 && b.top < a.top + 40; }, { timeout: T(4000) });
    assert.match(await page.$eval('#cueCurNotes', (e) => e.textContent), /Notiz drei/, 'Notiz des aktuellen Schritts zu sehen');
  } finally {
    await page.evaluate(async (x) => { const a = window.ldc.api; await a.call('function.stop', { id: x.cue }).catch(() => {}); for (const id of [x.cue, ...x.sc]) await a.call('function.delete', { id }).catch(() => {}); }, ids).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Planer aus einem Ablauf füllen: Ablauf-Editor „📋 Im Planer“, Text = aktuelle Schritte, Text ändern behält Stimmungen, speichern ändert denselben Ablauf; „Lied:“/„Punkt:“; Stimmungen gruppiert', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api;
    const sc = async (name, path) => { const r = await a.call('scene.create', { name, values: [] }); if (path) await a.call('function.path.set', { id: r.id, path }); return r.id; };
    const s1 = await sc('PL Altar warm', 'PL Ordner'), s2 = await sc('PL Predigtlicht'), b = await sc('PL Basis');
    const song = (await a.call('chaser.create', { name: 'Lied: PL Großer Gott', steps: [{ function: b, hold: null }] })).id;
    const before = (await a.call('project.extra.get', { key: 'songs' })).value;
    await a.call('project.extra.set', { key: 'songs', value: [...(Array.isArray(before) ? before : []), { id: 'plS', title: 'PL Großer Gott', folder: 'PL Themen', base: b, chaser: song, parts: [], order: [] }] });
    const cue = (await a.call('chaser.create', { name: 'PL Gottesdienst', steps: [
      { function: s1, note: 'Begrüßung', hold: null }, { function: song, hold: null }, { function: s2, note: 'Predigt', hold: null }] })).id;
    return { s1, s2, b, song, cue, before };
  });
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('chaser');
    await page.waitForFunction((c) => [...document.querySelectorAll('#setupChaser [data-sel] option')].some((o) => o.value === String(c)), { timeout: T(5000) }, ids.cue);
    await page.select('#setupChaser [data-sel]', String(ids.cue));
    await page.waitForFunction((c) => document.querySelector('#setupChaser [data-sel]').value === String(c), { timeout: T(3000) }, ids.cue);
    await clickNow('#setupChaser [data-plan]');
    await page.waitForFunction(() => !document.querySelector('#setupPlanner').hidden && document.querySelectorAll('#setupPlanner tr[data-i]').length === 3, { timeout: T(8000) });
    assert.strictEqual(await page.$eval('#setupPlanner [data-list]', (e) => e.value), 'Begrüßung\nPL Großer Gott\nPredigt', 'Text = aktuelle Schritte (Lied mit seinem Titel)');
    assert.strictEqual(await page.$eval('#setupPlanner [data-name]', (e) => e.value), 'PL Gottesdienst');
    // Stimmungen gruppiert: Lieder nach Ordnern vorn, Szenen nach Ordnern
    const groups = await page.$$eval('#setupPlanner tr[data-i="0"] [data-m] optgroup', (g) => g.map((x) => x.label));
    assert.ok(groups.indexOf('🎵 Lieder › PL Themen') >= 0 && groups.indexOf('🎵 Lieder › PL Themen') < groups.indexOf('Szenen › PL Ordner'), 'Lieder vor Szenen, nach Ordnern: ' + groups.join(' | '));
    // Text ändern (umstellen, „Punkt:“, „Lied:“ ohne Stimmung): vorhandene Zeilen behalten ihre Stimmung
    await setVal('#setupPlanner [data-list]', 'Predigt\nBegrüßung\nPL Großer Gott\nLied: Predigtlied\nPunkt: Kinder');
    await clickNow('#setupPlanner [data-fromtext]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPlanner tr[data-i]').length === 5, { timeout: T(3000) });
    const rows = await page.$$eval('#setupPlanner tr[data-i]', (l) => l.map((tr) => [tr.querySelector('[data-t]').value, tr.querySelector('[data-ty]').value, tr.querySelector('[data-m]').value]));
    assert.deepStrictEqual(rows, [['Predigt', 'item', String(ids.s2)], ['Begrüßung', 'item', String(ids.s1)], ['PL Großer Gott', 'song', String(ids.song)], ['Predigtlied', 'song', ''], ['Kinder', 'item', '']]);
    const nChasers = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Chaser').length));
    await clickNow('#setupPlanner [data-create]');
    await page.waitForFunction((c) => window.ldc.api.call('cue.get', { id: c }).then((x) => x.steps.map((s) => s.note).join('|') === 'Predigt|Begrüßung|PL Großer Gott'), { timeout: T(8000), polling: 300 }, ids.cue);
    assert.strictEqual(await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.filter((f) => f.type === 'Chaser').length)), nChasers, 'kein neuer Ablauf – derselbe geändert');
    // „Aus einem Ablauf füllen“: Punkte ohne Licht kommen aus dem gespeicherten Plan zurück; „Als Text“ schreibt „Lied:“/„Punkt:“
    await clickNow('#setupPlanner [data-pnew]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPlanner tr[data-i]').length === 0, { timeout: T(3000) });
    await page.select('#setupPlanner [data-fromcue]', String(ids.cue));
    await clickNow('#setupPlanner [data-loadcue]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPlanner tr[data-i]').length === 5, { timeout: T(8000) });
    assert.strictEqual(await page.$eval('#setupPlanner [data-list]', (e) => e.value), 'Predigt\nBegrüßung\nPL Großer Gott\nLied: Predigtlied\nPunkt: Kinder');
  } finally {
    await page.evaluate(async (x) => {
      const a = window.ldc.api;
      const plans = (await a.call('project.extra.get', { key: 'servicePlans' })).value;
      if (Array.isArray(plans)) await a.call('project.extra.set', { key: 'servicePlans', value: plans.filter((p) => p.chaser !== x.cue) });
      await a.call('project.extra.set', { key: 'songs', value: Array.isArray(x.before) ? x.before : null });
      for (const id of [x.cue, x.song, x.s1, x.s2, x.b]) await a.call('function.delete', { id }).catch(() => {});
    }, ids).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Auswahlfelder gruppiert: Bedienen › Ablauf, Einrichten › Abläufe, Schritt-Editor, Zeitplan – „🎵 Lieder › Ordner“ getrennt von „Abläufe › Ordner“, alphabetisch', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api;
    const b = (await a.call('scene.create', { name: 'GS Basis', values: [] })).id;
    const sc2 = (await a.call('scene.create', { name: 'GS Zweite', values: [] })).id;
    await a.call('function.path.set', { id: sc2, path: 'GS Ordner' });
    const song = (await a.call('chaser.create', { name: 'Lied: GS Lied', steps: [{ function: b, hold: null }] })).id;
    const c2 = (await a.call('chaser.create', { name: 'GS Ablauf 10', steps: [{ function: b, hold: null }] })).id;
    const c1 = (await a.call('chaser.create', { name: 'GS Ablauf 9', steps: [{ function: b, hold: null }] })).id;
    await a.call('function.path.set', { id: c1, path: 'GS Abl' }); await a.call('function.path.set', { id: c2, path: 'GS Abl' });
    const before = (await a.call('project.extra.get', { key: 'songs' })).value;
    await a.call('project.extra.set', { key: 'songs', value: [...(Array.isArray(before) ? before : []), { id: 'gsS', title: 'GS Lied', folder: 'GS Themen', base: b, chaser: song, parts: [], order: [] }] });
    window.ldc.st.fnList = await a.call('function.list');
    return { b, sc2, song, c1, c2, before };
  });
  const groups = (sel) => page.$$eval(sel + ' optgroup', (l) => l.map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
  try {
    // Bedienen › Ablauf
    await page.click('#areas button[data-area="cue"]');
    await page.waitForFunction((s, c) => { const o = [...document.querySelectorAll('#cueSel option')].map((x) => x.value); return o.includes(String(s)) && o.includes(String(c)); }, { timeout: T(8000) }, ids.song, ids.c1);
    let g = await groups('#cueSel');
    const labels = g.map((x) => x[0]);
    assert.ok(labels.indexOf('🎵 Lieder › GS Themen') >= 0 && labels.indexOf('🎵 Lieder › GS Themen') < labels.indexOf('Abläufe › GS Abl'), 'Lieder vor Abläufen: ' + labels.join(' | '));
    assert.deepStrictEqual(g.find((x) => x[0] === 'Abläufe › GS Abl')[1], ['GS Ablauf 9', 'GS Ablauf 10'], 'alphabetisch mit Zahlenfolge');
    assert.deepStrictEqual(g.find((x) => x[0] === '🎵 Lieder › GS Themen')[1], ['🎵 GS Lied']);
    // Einrichten › Abläufe
    await page.click('#areas button[data-area="setup"]');
    await subnav('chaser');
    await page.waitForFunction((c) => [...document.querySelectorAll('#setupChaser [data-sel] option')].some((o) => o.value === String(c)), { timeout: T(8000) }, ids.c1);
    g = await groups('#setupChaser [data-sel]');
    assert.ok(g.some((x) => x[0] === '🎵 Lieder › GS Themen') && g.some((x) => x[0] === 'Abläufe › GS Abl'), g.map((x) => x[0]).join(' | '));
    // Schritt-Editor: Szenen nach Ordnern
    await selectRetry('#setupChaser [data-sel]', String(ids.c1), () => document.querySelectorAll('#setupChaser select.fn').length === 1);
    g = await groups('#setupChaser select.fn');
    assert.ok(g.some((x) => x[0] === 'Szenen › GS Ordner' && x[1].includes('GS Zweite')), 'Schritt-Editor: ' + g.map((x) => x[0]).join(' | '));
    // dieselbe Hilfsfunktion: Arten-Filter und Lied-Teile
    const h = await page.evaluate(async (x) => {
      const { fnGroups } = await import('/app/js/fnselect.js');
      return fnGroups(window.ldc.st.fnList, { types: ['Chaser'] }).map((gr) => gr.label + ':' + gr.items.map((i) => i.value).join(','));
    }, ids);
    assert.ok(h.every((l) => !l.includes(String(ids.b))), 'nur Abläufe: ' + h.join(' | '));
  } finally {
    await page.evaluate(async (x) => {
      const a = window.ldc.api;
      await a.call('project.extra.set', { key: 'songs', value: Array.isArray(x.before) ? x.before : null });
      for (const id of [x.c1, x.c2, x.song, x.sc2, x.b]) await a.call('function.delete', { id }).catch(() => {});
    }, ids).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Planer: Liedname je Lied-Zeile (Nummer vorne weg, änderbar), „🎵 vorhanden“, „🎵＋ Alle neuen Lieder anlegen“ ohne den Planer zu verlassen', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api;
    const sc = (await a.call('scene.create', { name: 'PB Warm', values: [] })).id;
    const lauf = (await a.call('chaser.create', { name: 'PB Lauf', steps: [{ function: sc, hold: null }] })).id;   /* Stimmung, die keine Szene ist */
    const before = (await a.call('project.extra.get', { key: 'songs' })).value;
    const plans = (await a.call('project.extra.get', { key: 'servicePlans' })).value;
    return { sc, lauf, before, plans };
  });
  const songs = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (Array.isArray(r.value) ? r.value : [])));
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('planner');
    await page.waitForSelector('#setupPlanner [data-list]', { timeout: T(3000) });
    await clickNow('#setupPlanner [data-pnew]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPlanner tr[data-i]').length === 0, { timeout: T(3000) });
    await clickNow('#setupPlanner [data-add]'); await clickNow('#setupPlanner [data-add]'); await clickNow('#setupPlanner [data-add]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPlanner tr[data-i]').length === 3, { timeout: T(3000) });
    await setVal('#setupPlanner tr[data-i="0"] [data-t]', '1. PB Erstes Lied');
    await setVal('#setupPlanner tr[data-i="1"] [data-t]', 'EG 123: PB Zweites Lied');
    await setVal('#setupPlanner tr[data-i="2"] [data-t]', 'Nr. 4 – PB Drittes');
    await page.waitForFunction(() => document.querySelector('#setupPlanner tr[data-i="2"] [data-sn]')?.value === 'PB Drittes', { timeout: T(3000) });
    assert.strictEqual(await page.$eval('#setupPlanner tr[data-i="0"] [data-sn]', (e) => e.value), 'PB Erstes Lied', 'Nummer vorne weg');
    assert.strictEqual(await page.$eval('#setupPlanner tr[data-i="1"] [data-sn]', (e) => e.value), 'PB Zweites Lied');
    // Liedname ändern, Stimmung (Szene) als Basis
    await setVal('#setupPlanner tr[data-i="1"] [data-sn]', 'PB Zweites');
    await page.select('#setupPlanner tr[data-i="0"] [data-m]', String(ids.sc));
    await page.select('#setupPlanner tr[data-i="1"] [data-m]', '');
    await page.select('#setupPlanner tr[data-i="2"] [data-m]', String(ids.lauf));   /* Ablauf als Stimmung → wird Effekt im Lied */
    await page.waitForFunction(() => /\(3\)/.test(document.querySelector('#setupPlanner [data-mkall]')?.textContent || '') && !document.querySelector('#setupPlanner [data-mkall]').hidden, { timeout: T(3000) });
    await clickNow('#setupPlanner [data-mkall]');
    await page.waitForFunction(() => document.querySelectorAll('#setupPlanner [data-edsong]').length === 3, { timeout: T(20000), polling: 300 });
    assert.ok(!(await page.$eval('#setupPlanner', (e) => e.hidden)), 'Planer bleibt offen');
    assert.ok(await page.$eval('#setupPlanner [data-mkall]', (e) => e.hidden), 'nichts mehr anzulegen');
    const list = await songs();
    const by = (t) => list.find((x) => x.title === t);
    for (const t of ['PB Erstes Lied', 'PB Zweites', 'PB Drittes']) assert.ok(by(t)?.chaser, 'angelegt: ' + t);
    assert.ok(!by('PB Zweites Lied'), 'Liedname statt Titel');
    assert.strictEqual(by('PB Erstes Lied').base, ids.sc, 'Basis = gewählte Szene');
    assert.strictEqual(by('PB Drittes').base, null);
    assert.ok(by('PB Drittes').parts.every((p) => (p.effects || []).includes(ids.lauf)), 'Ablauf-Stimmung als Effekt in allen Teilen (Lied hat Licht)');
    assert.ok(by('PB Zweites').parts.every((p) => !(p.effects || []).length), 'ohne Stimmung: keine Effekte');
    assert.deepStrictEqual(by('PB Zweites').parts.map((p) => p.kind), ['verse', 'chorus'], 'wie „＋ Lied“');
    const moods = await page.$$eval('#setupPlanner tr[data-i] [data-m]', (l) => l.map((s) => s.value));
    assert.deepStrictEqual(moods, ['PB Erstes Lied', 'PB Zweites', 'PB Drittes'].map((t) => String(by(t).chaser)), 'Lied-Abläufe zugeordnet');
    assert.deepStrictEqual(await page.$$eval('#setupPlanner tr[data-i] [data-t]', (l) => l.map((e) => e.value)), ['1. PB Erstes Lied', 'EG 123: PB Zweites Lied', 'Nr. 4 – PB Drittes'], 'Titel bleibt');
    // speichern: Liedname im Plan, Notiz = Titel
    await setVal('#setupPlanner [data-name]', 'PB Plan');
    await clickNow('#setupPlanner [data-create]');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'servicePlans' }).then((r) => (r.value || []).some((p) => p.name === 'PB Plan')), { timeout: T(8000), polling: 300 });
    const plan = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'servicePlans' }).then((r) => r.value.find((p) => p.name === 'PB Plan')));
    assert.deepStrictEqual(plan.rows.map((r) => r.song), ['PB Erstes Lied', 'PB Zweites', 'PB Drittes']);
    ids.cue = plan.chaser;
    const cue = await page.evaluate((c) => window.ldc.api.call('cue.get', { id: c }), plan.chaser);
    assert.strictEqual(cue.steps[1].note, 'EG 123: PB Zweites Lied');
  } finally {
    await page.evaluate(async (x) => {
      const a = window.ldc.api;
      const now = (await a.call('project.extra.get', { key: 'songs' })).value || [];
      const keep = new Set((Array.isArray(x.before) ? x.before : []).map((s) => s.id));
      const fl = await a.call('function.list');
      for (const s of now) if (!keep.has(s.id)) for (const f of fl) if ((f.path || '') === 'Lieder/' + s.title) await a.call('function.delete', { id: f.id }).catch(() => {});
      await a.call('project.extra.set', { key: 'songs', value: Array.isArray(x.before) ? x.before : null });
      await a.call('project.extra.set', { key: 'servicePlans', value: Array.isArray(x.plans) ? x.plans : null });
      for (const id of [x.cue, x.lauf, x.sc]) if (id !== undefined) await a.call('function.delete', { id }).catch(() => {});
    }, ids).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Lied: Teil entfernen (✕ auf der Kachel und „✕ Teil entfernen“), Art/Name ändern – Reihenfolge, Teil-Szene und Lied-Ablauf folgen', async () => {
  const ids = await page.evaluate(async () => {
    const a = window.ldc.api;
    const before = (await a.call('project.extra.get', { key: 'songs' })).value;
    const base = (await a.call('scene.create', { name: 'TE Basis', values: [] })).id;
    return { before, base };
  });
  const song = () => page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).find((x) => x.title === 'TE Lied')));
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    dialogAnswer = { prompt: 'TE Lied' };
    await clickNow('#setupSongs [data-new]');
    await page.waitForFunction(() => document.querySelector('#setupSongs [data-title]')?.value === 'TE Lied', { timeout: T(8000) });
    dialogAnswer = {};
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).some((x) => x.title === 'TE Lied' && x.chaser)), { timeout: T(8000), polling: 300 });
    await selectRetry('#setupSongs [data-base]', String(ids.base), () => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).some((x) => x.title === 'TE Lied' && x.base !== null)));
    // Teile dazu: Bridge (mit Änderung → eigene Teil-Szene) und Schluss
    for (const k of ['bridge', 'ending']) { await page.select('#setupSongs [data-addpart]', k); await page.waitForFunction((n) => document.querySelectorAll('#setupSongs [data-tile]').length === n, { timeout: T(5000) }, k === 'bridge' ? 3 : 4); }
    const tiles = () => page.$$eval('#setupSongs [data-tile]', (l) => l.map((b) => b.dataset.tile));
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => (r.value || []).find((y) => y.title === 'TE Lied')?.parts.length === 4), { timeout: T(8000), polling: 300 });
    let s = await song();
    const bridge = s.parts.find((p) => p.kind === 'bridge'), ending = s.parts.find((p) => p.kind === 'ending');
    await clickNow(`#setupSongs [data-tile="${bridge.id}"]`);
    await clickNow('#setupSongs [data-en="1"]');
    await clickNow(`#setupSongs [data-oadd="${bridge.id}"]`); await clickNow(`#setupSongs [data-oadd="${ending.id}"]`); await clickNow(`#setupSongs [data-oadd="${bridge.id}"]`);
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const x = (r.value || []).find((y) => y.title === 'TE Lied'); return x && x.order.length === 7 && x.parts.find((p) => p.kind === 'bridge').scene; }), { timeout: T(10000), polling: 300 });
    s = await song();
    const bscene = s.parts.find((p) => p.kind === 'bridge').scene;
    // Art und Name eines Teils ändern (Schluss → Outro, Name „Ausklang“)
    await clickNow(`#setupSongs [data-tile="${ending.id}"]`);
    await page.waitForFunction(() => /Schluss/.test(document.querySelector('#setupSongs .sgph')?.textContent || ''), { timeout: T(3000) });
    await page.select('#setupSongs [data-pkind]', 'outro');
    await page.waitForFunction(() => /Outro/.test(document.querySelector('#setupSongs .sgph')?.textContent || ''), { timeout: T(3000) });
    await setVal('#setupSongs [data-pname]', 'Ausklang');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const p = (r.value || []).find((y) => y.title === 'TE Lied')?.parts.find((q) => q.name === 'Ausklang'); return p && p.kind === 'outro'; }), { timeout: T(8000), polling: 300 });
    // Bridge über das ✕ auf der Kachel entfernen (Rückfrage bestätigen)
    dialogAnswer = { confirm: true };
    await clickNow(`#setupSongs [data-tilerm="${bridge.id}"]`);
    await page.waitForFunction((id) => ![...document.querySelectorAll('#setupSongs [data-tile]')].some((b) => b.dataset.tile === id), { timeout: T(5000) }, bridge.id);
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const x = (r.value || []).find((y) => y.title === 'TE Lied'); return x && x.parts.length === 3 && x.order.length === 5; }), { timeout: T(8000), polling: 300 });
    await page.waitForFunction((id) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.id === id)), { timeout: T(8000), polling: 300 }, bscene);
    s = await song();
    const cue = await page.evaluate((c) => window.ldc.api.call('cue.get', { id: c }), s.chaser);
    assert.deepStrictEqual(cue.steps.map((x) => x.note), ['Strophe', 'Refrain', 'Strophe', 'Refrain', 'Ausklang'], 'Lied-Ablauf ohne Bridge');
    // „✕ Teil entfernen“ im Teil-Editor (abbrechen lässt ihn stehen)
    const out = s.parts.find((p) => p.name === 'Ausklang');
    await clickNow(`#setupSongs [data-tile="${out.id}"]`);
    await page.waitForFunction(() => /Ausklang/.test(document.querySelector('#setupSongs .sgph')?.textContent || ''), { timeout: T(3000) });
    dialogAnswer = { confirm: false };
    await clickNow('#setupSongs [data-part] [data-prm]');
    await sleep(500);
    assert.strictEqual((await tiles()).length, 3, 'Abbrechen: bleibt');
    dialogAnswer = { confirm: true };
    await clickNow('#setupSongs [data-part] [data-prm]');
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const x = (r.value || []).find((y) => y.title === 'TE Lied'); return x && x.parts.length === 2 && x.order.length === 4; }), { timeout: T(8000), polling: 300 });
    dialogAnswer = {};
    // auf dem Handy sichtbar: ✕ auf der Kachel mindestens 36 px
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await page.waitForFunction(() => { const r = document.querySelector('#setupSongs [data-tilerm]')?.getBoundingClientRect(); return r && r.width >= 36 && r.height >= 36; }, { timeout: T(3000) });
  } finally {
    dialogAnswer = {};
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 }).catch(() => {});
    await page.evaluate(async (x) => {
      const a = window.ldc.api;
      const now = (await a.call('project.extra.get', { key: 'songs' })).value || [];
      const s = now.find((y) => y.title === 'TE Lied');
      const fl = await a.call('function.list');
      if (s) for (const f of fl) if ((f.path || '') === 'Lieder/TE Lied') await a.call('function.delete', { id: f.id }).catch(() => {});
      await a.call('project.extra.set', { key: 'songs', value: Array.isArray(x.before) ? x.before : null });
      await a.call('function.delete', { id: x.base }).catch(() => {});
    }, ids).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Drucken: Dialog mit Vorschau – Ablauf mit Lied (Basis-Szene, Teile, Notizen, Besetzung), Platz für Notizen, Optionen, Lieder, Projekt-Übersicht', async () => {
  const ids = {};
  // Vorschau (iframe im Dialog) erfüllt die Bedingung src (Ausdruck mit d = Dokument der Vorschau)
  const pv = (src) => page.waitForFunction(`(() => { const d = document.querySelector('#dlgPrint iframe')?.contentDocument; return !!d?.body && (${src}); })()`, { timeout: T(6000), polling: 150 })
    .catch((e) => page.evaluate(() => (document.querySelector('#dlgPrint iframe')?.contentDocument?.body?.textContent || '-').replace(/\s+/g, ' ').slice(0, 600)).then((x) => { throw new Error(e.message + ' | ' + src + ' | ' + x); }));
  try {
    Object.assign(ids, await page.evaluate(async () => {
      const api = window.ldc.api;
      const fl = await api.call('function.list'), groups = await api.call('group.list');
      const sc = fl.filter((f) => f.type === 'Scene');
      const songs = (await api.call('project.extra.get', { key: 'songs' })).value;
      const fnNotes = (await api.call('project.extra.get', { key: 'fnNotes' })).value;
      const ch = await api.call('chaser.create', { name: 'Lied: PR Drucklied', steps: [{ function: sc[0].id, hold: null }] });
      const g = groups[0];
      const song = { id: 'prsong1', title: 'PR Drucklied', base: sc[0].id, chaser: ch.id,
        parts: [{ id: 'q1', kind: 'verse', name: 'PR Strophe', color: '#6aa84f', changes: {}, fadeMs: 2000, effects: [], notes: 'PR Teilnotiz leise' },
          { id: 'q2', kind: 'chorus', name: 'PR Refrain', color: '#e69138', changes: { energy: 2, ...(g ? { colors: [{ group: g.id, hex: '#0040ff', level: 255 }] } : {}) }, fadeMs: 1500, effects: [] }],
        order: ['q1', 'q2', 'q1', 'q2'], notes: 'PR Liednotiz a cappella', lineup: [{ name: 'PR Anna', role: 'Gesang', place: 'vorne Mitte', note: 'Headset 2' }] };
      await api.call('project.extra.set', { key: 'songs', value: [...(Array.isArray(songs) ? songs : []), song] });
      await api.call('project.extra.set', { key: 'fnNotes', value: { ...(fnNotes || {}), [sc[1].id]: 'PR Funktionsnotiz Nebel' } });
      const cue = await api.call('chaser.create', { name: 'PR Druckablauf', steps: [{ function: sc[1].id, note: 'PR Begrüßung\nPR Mikro 1 an', hold: null }, { function: ch.id, note: 'PR Drucklied', hold: null }] });
      localStorage.removeItem('ldc.print.opts');
      localStorage.setItem('ldc.cue.id', String(cue.id));
      window.ldc.st.fnList = await api.call('function.list');
      return { songs, fnNotes, songChaser: ch.id, cue: cue.id, base: sc[0].name, group: g?.name || '' };
    }));
    // ☰ › Drucken öffnet den Dialog, vorgewählt: der Ablauf aus Bedienen › Ablauf
    await clickNow('#tMenu');
    await clickNow('[data-m="print"]');
    await page.waitForFunction(() => document.querySelector('#dlgPrint')?.open, { timeout: T(5000) });
    await page.waitForFunction((c) => document.querySelector('#dlgPrint [data-sel="cue"]').value === String(c), { timeout: T(8000) }, ids.cue)
      .catch((e) => page.evaluate(() => [document.querySelector('#dlgPrint [data-sel="cue"]').value, document.querySelector('#dlgPrint [data-state]').textContent]).then((v) => { throw new Error(e.message + ' ' + JSON.stringify(v) + ' ' + ids.cue); }));
    assert.ok(await page.$eval('#dlgPrint [data-what="cue"]', (b) => b.classList.contains('on')), 'Ablauf gewählt');
    await pv(`/PR Begrüßung/.test(d.body.textContent) && /PR Drucklied/.test(d.body.textContent)`);
    const text = await page.$eval('#dlgPrint iframe', (f) => f.contentDocument.body.textContent);
    for (const s of ['PR Mikro 1 an', 'PR Funktionsnotiz Nebel', ids.base, 'PR Strophe', 'PR Refrain', 'PR Teilnotiz leise', 'PR Liednotiz a cappella', 'PR Anna', 'vorne Mitte', 'Headset 2', '+20 %']) assert.ok(text.includes(s), 'fehlt: ' + s);
    if (ids.group) assert.ok(text.includes(`${ids.group} blau`), 'Änderung des Refrains mit Gruppe und Farbe');
    // Teile in Reihenfolge (4 Einträge, Wiederholungen markiert), Platz für Notizen: 2 Schritte × 4 Linien
    assert.strictEqual(await page.$eval('#dlgPrint iframe', (f) => f.contentDocument.querySelectorAll('ol.parts li').length), 4);
    assert.strictEqual(await page.$eval('#dlgPrint iframe', (f) => f.contentDocument.querySelectorAll('.step .space .ln').length), 8);
    // Optionen schalten den Inhalt
    await clickNow('#dlgPrint input[data-o="lineup"]');
    await pv(`!/PR Anna/.test(d.body.textContent)`);
    await setVal('#dlgPrint select[data-o="space"]', 'l');
    await pv(`d.querySelectorAll('.step .space .ln').length === 14`);
    await setVal('#dlgPrint select[data-o="spaceStyle"]', 'box');
    await pv(`d.querySelectorAll('.step .space.box').length === 2 && !d.querySelector('.step .ln')`);
    await setVal('#dlgPrint select[data-o="space"]', 'none');
    await pv(`!d.querySelector('.step .space')`);
    await clickNow('#dlgPrint input[data-o="notePage"]');
    await pv(`!!d.querySelector('.notepage .ln')`);
    await clickNow('#dlgPrint input[data-o="bw"]');
    await pv(`!d.querySelector('.sw, .pk')`);
    await clickNow('#dlgPrint input[data-o="songParts"]');
    await pv(`!d.querySelector('ol.parts') && !/PR Teilnotiz/.test(d.body.textContent)`);
    await clickNow('#dlgPrint input[data-o="notes"]');
    await pv(`!/PR Mikro 1 an/.test(d.body.textContent) && /PR Begrüßung/.test(d.body.textContent)`);
    await setVal('#dlgPrint select[data-o="orient"]', 'landscape');
    await setVal('#dlgPrint input[data-o="header"]', 'PR Gottesdienst 24.12.');
    await pv(`/A4 landscape/.test(d.head.textContent) && /PR Gottesdienst 24\\.12\\./.test(d.querySelector('header.doc').textContent)`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ldc.print.opts')));
    assert.ok(saved.lineup === false && saved.space === 'none' && saved.bw === true && saved.orient === 'landscape', 'gemerkt: ' + JSON.stringify(saved));
    // zurück auf alles an: Einstellungen vergessen, Dialog neu öffnen
    await page.evaluate(() => { document.querySelector('#dlgPrint').close(); localStorage.removeItem('ldc.print.opts'); });
    await clickNow('#tMenu');
    await clickNow('[data-m="print"]');
    await pv(`/PR Mikro 1 an/.test(d.body.textContent) && d.querySelectorAll('ol.parts li').length === 4`);
    // Lied(er): ein Lied, Teil für Teil
    await clickNow('#dlgPrint [data-what="song"]');
    await setVal('#dlgPrint select[data-sel="song"]', 'prsong1');
    await pv(`/PR Drucklied/.test(d.querySelector('.songsheet h2')?.textContent || '') && d.querySelectorAll('.songsheet .step').length === 4`);
    // Projekt-Übersicht (Abschnitte wie bisher)
    await clickNow('#dlgPrint [data-what="project"]');
    await pv(`/Patchliste/.test(d.body.textContent) && /PR Druckablauf/.test(d.body.textContent)`);
    await clickNow('#dlgPrint input[data-p="patch"]');
    await pv(`!/Patchliste/.test(d.body.textContent)`);
    await clickNow('#dlgPrint input[data-p="patch"]');
    // Drucken: eigenes Fenster mit dem Dokument
    await clickNow('#dlgPrint [data-what="cue"]');
    const popupP = new Promise((r) => page.once('popup', r));
    await clickNow('#dlgPrint [data-print]');
    const popup = await popupP;
    await popup.waitForFunction(() => /PR Begrüßung/.test(document.body?.textContent || ''), { timeout: T(8000) });
    assert.ok(await popup.$('button[onclick="print()"]'), 'Knopf Drucken im Fenster');
    await popup.close();
    // Handy: Dialog läuft nicht über den Rand, Knöpfe groß genug
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await sleep(300);
    const bad = await page.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('#dlgPrint *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 1 && !e.closest('.prframe'); }).length; });
    assert.strictEqual(bad, 0, 'nichts über den Rand');
    const small = await page.$$eval('#dlgPrint button, #dlgPrint select, #dlgPrint label.prchk', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 36).length);
    assert.strictEqual(small, 0, 'Ziele mindestens 36 px');
  } finally {
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 }).catch(() => {});
    await page.evaluate(async (x) => {
      document.querySelector('#dlgPrint')?.close();
      const api = window.ldc.api;
      if (x.cue) await api.call('function.delete', { id: x.cue }).catch(() => {});
      if (x.songChaser) await api.call('function.delete', { id: x.songChaser }).catch(() => {});
      if ('songs' in x) await api.call('project.extra.set', { key: 'songs', value: Array.isArray(x.songs) ? x.songs : null });
      if ('fnNotes' in x) await api.call('project.extra.set', { key: 'fnNotes', value: x.fnNotes || null });
      localStorage.removeItem('ldc.print.opts'); localStorage.removeItem('ldc.cue.id');
      window.ldc.st.fnList = await api.call('function.list');
    }, ids).catch(() => {});
  }
});

await step('Show abspielen (S3): Bedienen › Ablauf › Show (Abspielen/Pause, Balken, Marker, Tasten, Abgleich per Ereignis), Show-Schritt im Ablauf mit „nach Ende weiter“, Layout-Element „Show“', async () => {
  const ids = await page.evaluate(async () => {
    const api = window.ldc.api;
    const sc = window.ldc.st.show.functions.filter((f) => f.type === 'scene').slice(0, 2).map((f) => f.qlcFid);
    const sh = (await api.call('show.create', { name: 'S3 Web-Show' })).id;
    await api.call('show.set', { id: sh, tracks: [{ name: 'Licht', items: [{ function: sc[0], start: 0, duration: 2500 }, { function: sc[1], start: 2500, duration: 2500 }] }] });
    await api.call('project.extra.set', { key: 'showMarkers', value: { [sh]: [{ id: 'm1', name: 'Strophe', t: 1000, color: '#33cc66' }, { id: 'm2', name: 'Refrain', t: 3000, color: '#ff5533' }] } });
    const cue = (await api.call('chaser.create', { name: 'S3 Ablauf mit Show', steps: [{ function: sh, hold: null }, { function: sc[0], hold: null }] })).id;
    return { sh, cue, sc, names: sc.map((id) => window.ldc.st.fnList.find((f) => f.id === id).name) };
  });
  const state = () => page.evaluate((i) => window.ldc.api.call('show.state', { id: i }), ids.sh);
  const waitState = (fnSrc, ms = 6000) => page.waitForFunction(new Function('i', `return window.ldc.api.call('show.state', { id: i }).then((s) => (${fnSrc})(s))`), { timeout: T(ms), polling: 200 }, ids.sh);
  /* Knopf drücken, bis die Wirkung da ist (ein Klick direkt nach einem Wechsel kann auf CI verloren gehen) */
  const pressUntil = async (sel, fnSrc, tries = 4) => {
    for (let k = 0; ; k++) {
      await clickNow(sel);
      if (await waitState(fnSrc, 2500).then(() => true, () => false)) return;
      if (k >= tries) throw new Error(sel + ': ' + JSON.stringify(await state()));
    }
  };
  try {
    // ---- große Show-Ansicht im Bereich „Ablauf“
    await page.click('#areas button[data-area="cue"]');
    await clickNow('#cueMode button[data-mode="show"]');
    await page.waitForSelector('#showView:not([hidden]) [data-shsel]', { timeout: T(5000) });
    await selectRetry('#showView [data-shsel]', String(ids.sh), () => document.querySelectorAll('#showView .shvmk').length === 2);
    assert.deepStrictEqual(await page.$$eval('#showView .shvmk span', (l) => l.map((e) => e.textContent)), ['Strophe', 'Refrain'], 'Marker-Knöpfe in Reihenfolge');
    assert.ok(await page.$eval('#areaCue #cueList', (e) => e.offsetParent === null), 'Schrittliste ausgeblendet');
    await pressUntil('#showView [data-sh="play"]', '(s) => s.running && !s.paused');
    await page.waitForSelector('#showView .shvstat.on', { timeout: T(5000) });
    await pressUntil('#showView [data-sh="play"]', '(s) => s.paused');
    await page.waitForSelector('#showView .shvstat.paused', { timeout: T(5000) });
    // Fortschrittsbalken antippen (bei 80 %): springt in der Pause dorthin
    for (let k = 0; ; k++) {
      const r = await page.$eval('#showView [data-shbar]', (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width * 0.8, y: b.top + b.height / 2 }; });
      await page.mouse.click(r.x, r.y);
      if (await waitState('(s) => s.paused && s.elapsed > 3700 && s.elapsed < 4300', 2500).then(() => true, () => false)) break;
      if (k >= 3) throw new Error('Balken: ' + JSON.stringify(await state()));
    }
    await page.waitForFunction(() => /^0:0[34]$/.test(document.querySelector('#showView [data-shtime]')?.textContent), { timeout: T(5000) });
    // Marker-Knopf: springt (bleibt angehalten), aktueller Marker leuchtet
    await pressUntil('#showView .shvmk[data-shmk="m1"]', '(s) => s.paused && s.elapsed === 1000');
    await page.waitForSelector('#showView .shvmk.cur[data-shmk="m1"]', { timeout: T(5000) });
    // anderes Gerät startet ab 3 s → Ansicht folgt über show.state (Refrain aktuell, „Jetzt läuft“ = zweite Szene)
    await page.evaluate((i) => window.ldc.api.call('show.play', { id: i, from: 3000 }), ids.sh);
    await page.waitForSelector('#showView .shvstat.on', { timeout: T(5000) });
    await page.waitForSelector('#showView .shvmk.cur[data-shmk="m2"]', { timeout: T(5000) });
    await page.waitForFunction((n) => document.querySelector('#showView .shvnow')?.textContent.includes(n) && /Ende der Show/.test(document.querySelector('#showView .shvnext').textContent), { timeout: T(5000) }, ids.names[1]);
    // Tasten: ← voriger Marker (weniger als 2 s im Refrain → Strophe), Leertaste = Pause
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('ArrowLeft');
    await waitState('(s) => s.running && s.elapsed < 2600');
    await page.keyboard.press(' ');
    await waitState('(s) => s.paused');
    await page.waitForFunction(() => document.querySelector('#showView .shvnow')?.textContent.length > 0, { timeout: T(3000) });
    await page.evaluate((i) => window.ldc.api.call('show.stop', { id: i }), ids.sh);
    await page.waitForFunction(() => !document.querySelector('#showView .shvstat.on, #showView .shvstat.paused'), { timeout: T(5000) });

    // ---- Show als Schritt im Ablauf: im Schritt-Editor „nach Ende der Show weiter“ anhaken
    await clickNow('#cueMode button[data-mode="list"]');
    await page.evaluate((i) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: i })), ids.cue);
    await page.waitForFunction((n) => (document.querySelector('#cueSel')?.selectedOptions[0]?.textContent || '').includes(n), { timeout: T(5000) }, 'S3 Ablauf mit Show');
    await page.waitForFunction(() => /🎬/.test(document.querySelector('#cueList li[data-step="0"]')?.textContent || ''), { timeout: T(5000) });
    await clickNow('#cueEdit');
    await page.waitForSelector('#cueEditor tr[data-i="0"] .showauto', { timeout: T(5000) });
    assert.strictEqual(await page.$('#cueEditor tr[data-i="1"] .showauto'), null, 'nur bei Show-Schritten');
    await page.evaluate(() => { const c = document.querySelector('#cueEditor tr[data-i="0"] .showauto'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => document.querySelector('#cueEditor tr[data-i="0"] .hold')?.disabled, { timeout: T(3000) });
    await clickNow('#ceSave');
    await page.waitForFunction((c, s) => window.ldc.api.call('project.extra.get', { key: 'showStepAuto' }).then((r) => JSON.stringify(r.value?.[c]) === JSON.stringify([s])), { timeout: T(5000), polling: 200 }, ids.cue, ids.sh);
    await page.waitForFunction(() => /nach Ende der Show weiter/.test(document.querySelector('#cueList li[data-step="0"] .t')?.textContent || ''), { timeout: T(5000) });
    // starten: der laufende Show-Schritt zeigt Zeit, Balken und Marker; Marker antippen springt
    for (let k = 0; ; k++) {
      await clickNow('#cueGo');
      if (await page.waitForFunction(() => document.querySelectorAll('#cueList li.cur .showview.inline .shvmk').length === 2, { timeout: T(3000) }).then(() => true, () => false)) break;
      if (k >= 3) throw new Error('Show-Schritt startet nicht: ' + await page.$eval('#cueCur', (e) => e.textContent));
    }
    await waitState('(s) => s.running');
    for (let k = 0; ; k++) {
      await clickNow('#cueList li.cur .shvmk[data-shmk="m2"]');
      if (await waitState('(s) => s.running && s.elapsed >= 3000', 2500).then(() => true, () => false)) break;
      if (k >= 3) throw new Error('Marker im Ablauf: ' + JSON.stringify(await state()));
    }
    // am Ende der Show geht der Ablauf von selbst weiter
    await page.waitForFunction(() => /^2\./.test(document.querySelector('#cueCur').textContent), { timeout: T(8000) });
    await waitState('(s) => !s.running');
    await clickNow('#cueStop');

    // ---- Layout-Element „Show“: Zeit, Abspielen/Pause, Marker
    await page.evaluate(async (sh) => {
      const r = await window.ldc.api.call('project.extra.get', { key: 'layouts' });
      const layouts = (r.value || []).filter((l) => l.id !== 'lyShow');
      layouts.push({ id: 'lyShow', name: 'Show', pages: [{ id: 'pgShow', name: 'Show', items: [{ id: 'wShow', type: 'show', size: 'b', fn: 'fn' + sh }] }] });
      await window.ldc.api.call('project.extra.set', { key: 'layouts', value: layouts });
    }, ids.sh);
    await page.click('#areas button[data-area="play"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyShow'), { timeout: T(8000) });
    await page.select('#layoutSel', 'lyShow');
    await page.waitForFunction(() => document.querySelector('.widget[data-item="wShow"] .shvname')?.textContent === 'S3 Web-Show' && document.querySelectorAll('.widget[data-item="wShow"] .shvmk').length === 2, { timeout: T(5000) });
    for (let k = 0; ; k++) {
      await tapNow('.widget[data-item="wShow"] [data-sh="play"]');
      if (await waitState('(s) => s.running && !s.paused', 2500).then(() => true, () => false)) break;
      if (k >= 3) throw new Error('Element: Abspielen');
    }
    await page.waitForFunction(() => document.querySelector('.widget[data-item="wShow"]')?.classList.contains('on'), { timeout: T(5000) });
    for (let k = 0; ; k++) {
      await tapNow('.widget[data-item="wShow"] .shvmk[data-shmk="m2"]');
      if (await waitState('(s) => s.elapsed >= 3000', 2500).then(() => true, () => false)) break;
      if (k >= 3) throw new Error('Element: Marker');
    }
    await page.waitForSelector('.widget[data-item="wShow"] .shvmk.cur[data-shmk="m2"]', { timeout: T(5000) });
  } finally {
    await page.evaluate(async (x) => {
      const api = window.ldc.api;
      await api.call('cue.stop', { id: x.cue }).catch(() => {}); await api.call('show.stop', { id: x.sh }).catch(() => {});
      const r = await api.call('project.extra.get', { key: 'layouts' });
      await api.call('project.extra.set', { key: 'layouts', value: (r.value || []).filter((l) => l.id !== 'lyShow') });
      await api.call('project.extra.set', { key: 'showMarkers', value: null });
      for (const id of [x.cue, x.sh]) await api.call('function.delete', { id }).catch(() => {});
      localStorage.removeItem('ldc.cue.mode');
    }, ids).catch(() => {});
    await page.click('#areas button[data-area="cue"]').catch(() => {});
    await clickNow('#cueMode button[data-mode="list"]').catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

// ---- Verbindung: Abbruch, Anzeige, Sperre, schnelle Fehler, Neuladen nach dem Wiederverbinden (Handy im Funkloch, Server neu gestartet)
/** Verbindungsfehler, die der Browser selbst ins Protokoll schreibt (offline), aus der Fehlerliste nehmen */
const dropNetErrors = (from) => { for (let i = errors.length - 1; i >= from; i--) if (/ERR_INTERNET_DISCONNECTED|WebSocket connection|Failed to load resource/.test(errors[i])) errors.splice(i, 1); };
/** zweiter Zugang (eigene Verbindung, gleiches Anmelde-Cookie) – ändert etwas, während die Seite offline ist */
async function sideCall(method, params) {
  const p2 = await browser.newPage();
  try {
    await p2.goto(BASE + '/app/icon.svg');
    return await p2.evaluate((m, pr, pw) => new Promise((ok, fail) => {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/v2');
      const tm = setTimeout(() => fail(new Error('keine Antwort')), 10000);
      ws.onmessage = (e) => {
        const d = JSON.parse(e.data);
        if (d.event === 'hello') ws.send(JSON.stringify({ id: 1, method: 'auth.login', params: { user: 'admin', password: pw } }));
        else if (d.id === 1) ws.send(JSON.stringify({ id: 2, method: m, params: pr }));
        else if (d.id === 2) { clearTimeout(tm); ws.close(); d.error ? fail(new Error(d.error.message)) : ok(d.result); }
      };
    }), method, params, ADMIN_PW);
  } finally { await p2.close(); }
}

await step('Verbindung weg: Anzeige „Verbindung weg – Stand vor …“, Bedienung gesperrt, Befehle scheitern sofort; Tafel nach 12 s; wieder online → alles neu geladen (offline angelegte Funktion erscheint)', async () => {
  const e0 = errors.length;
  let fnId = null;
  try {
    await page.click('#areas button[data-area="play"]');
    await page.waitForFunction(() => window.ldc.api.connected && !window.ldc.dbg().loading, { timeout: T(10000) });
    const r0 = await page.evaluate(() => window.ldc.dbg().resyncs);
    await page.setOfflineMode(true);
    await page.waitForFunction(() => !window.ldc.api.connected, { timeout: T(15000), polling: 200 });
    await page.waitForFunction(() => document.body.classList.contains('offline') && /Verbindung weg/.test(document.querySelector('#connText').textContent), { timeout: T(5000), polling: 200 });
    const s = await page.evaluate(async () => {
      const t0 = performance.now(); let code = '';
      try { await window.ldc.api.call('engine.blackout.set', { on: true }); } catch (e) { code = e.code; }
      return { code, ms: performance.now() - t0, pe: getComputedStyle(document.querySelector('main')).pointerEvents, dot: document.querySelector('#conn').className, text: document.querySelector('#connText').textContent };
    });
    assert.strictEqual(s.code, 'closed', 'Befehl ohne Verbindung');
    assert.ok(s.ms < 200, 'scheitert sofort: ' + s.ms);
    assert.strictEqual(s.pe, 'none', 'Bedienung gesperrt');
    assert.ok(/bad|warn/.test(s.dot), 'Punkt: ' + s.dot);
    assert.match(s.text, /Stand vor \d+ s/);
    // anderes Gerät legt inzwischen eine Funktion an
    fnId = (await sideCall('scene.create', { name: 'Offline-Neu', values: [] })).id;
    await page.waitForFunction(() => !document.querySelector('#offlineBox').hidden, { timeout: T(20000), polling: 300 });
    assert.match(await page.$eval('#offlineText', (e) => e.textContent), /Stand vor \d+ s/);
    await page.setOfflineMode(false);
    await page.waitForFunction(() => window.ldc.api.connected, { timeout: T(15000), polling: 200 });
    await page.waitForFunction((r) => window.ldc.dbg().resyncs > r && window.ldc.st.fnList.some((f) => f.name === 'Offline-Neu'), { timeout: T(15000), polling: 200 }, r0);
    await page.waitForFunction(() => !document.body.classList.contains('offline') && document.querySelector('#offlineBox').hidden && /\b(live|warn)\b/.test(document.querySelector('#conn').className), { timeout: T(5000) });   /* gelb: „eben Aussetzer“ (Redesign R1) */
    assert.match(await page.$eval('#banner', (e) => e.textContent), /Wieder verbunden/);
  } finally {
    await page.setOfflineMode(false).catch(() => {});
    await page.waitForFunction(() => window.ldc.api.connected, { timeout: T(15000) }).catch(() => {});
    if (fnId !== null) await page.evaluate((id) => window.ldc.api.call('function.delete', { id }), fnId).catch(() => {});
    dropNetErrors(e0);
  }
});

await step('Verbindung hängt (Server antwortet nicht mehr): Befehl endet mit Zeitüberschreitung, tote Verbindung wird erkannt und neu aufgebaut', async () => {
  const e0 = errors.length;
  try {
    const before = await page.evaluate(() => window.ldc.api.stats.drops), r0 = await page.evaluate(() => window.ldc.dbg().resyncs);
    const r = await page.evaluate(async () => {
      const api = window.ldc.api; api.ws.send = () => {};   // alles, was gesendet wird, verschwindet (halb offene Leitung)
      const t0 = performance.now(); let code = '';
      try { await api.call('function.list', {}, 1500); } catch (e) { code = e.code; }
      return { code, ms: performance.now() - t0 };
    });
    assert.strictEqual(r.code, 'timeout');
    assert.ok(r.ms >= 1400 && r.ms < 4000, 'Zeit: ' + r.ms);
    // Prüfung bekommt keine Antwort → Verbindung aufgegeben und neu aufgebaut (kommt gar nichts mehr: erst nach 12 s Stille, der Server
    // könnte auch nur beschäftigt sein)
    await page.waitForFunction((b) => window.ldc.api.stats.drops > b && window.ldc.api.connected, { timeout: T(30000), polling: 250 }, before);
    await page.waitForFunction((r) => window.ldc.dbg().resyncs > r && !window.ldc.dbg().loading, { timeout: T(15000), polling: 250 }, r0);   // fertig neu geladen
    assert.ok(Array.isArray(await page.evaluate(() => window.ldc.api.call('function.list'))));
  } finally { dropNetErrors(e0); }
});

await step('Server kurz beschäftigt (9 s gar keine Nachricht, danach alles auf einmal – Pi speichert/rechnet): Verbindung bleibt, nichts wird neu geladen', async () => {
  await page.waitForFunction(() => window.ldc.api.connected && !window.ldc.dbg().loading, { timeout: T(15000) });
  await sleep(1000);
  const r = await page.evaluate(async () => {
    const api = window.ldc.api, ws = api.ws, orig = ws.onmessage, held = [];
    const d0 = api.stats.drops, r0 = window.ldc.dbg().resyncs;
    ws.onmessage = (m) => { held.push(m); };   // alles Ankommende zurückhalten, als stünde der Server still
    api.heartbeat(true);                        // sofort prüfen (wie nach einem Befehl ohne Antwort)
    await new Promise((ok) => setTimeout(ok, 9000));
    if (api.ws === ws) { ws.onmessage = orig; for (const m of held) orig(m); }
    await new Promise((ok) => setTimeout(ok, 1500));
    return { drops: api.stats.drops - d0, same: api.ws === ws, connected: api.connected, resyncs: window.ldc.dbg().resyncs - r0, held: held.length, lastDrop: api.lastDrop };
  });
  assert.deepStrictEqual({ drops: r.drops, same: r.same, connected: r.connected, resyncs: r.resyncs }, { drops: 0, same: true, connected: true, resyncs: 0 }, JSON.stringify(r));
});

await step('Server neu gestartet (andere Startzeit in der Begrüßung): neu verbinden, Hinweis, alles neu geladen', async () => {
  const r0 = await page.evaluate(() => window.ldc.dbg().resyncs);
  await page.evaluate(() => { localStorage.setItem('ldc.serverStarted', '1'); window.ldc.api.hello.started = 1; window.ldc.st.info = { stale: true }; window.ldc.api.drop(); });
  await page.waitForFunction((r) => window.ldc.api.connected && window.ldc.dbg().resyncs > r, { timeout: T(15000), polling: 200 }, r0);
  assert.ok(await page.evaluate(() => window.ldc.dbg().lastOpen?.restarted === true), 'als Neustart erkannt');
  await page.waitForFunction(() => window.ldc.st.info && !window.ldc.st.info.stale && window.ldc.st.info.api, { timeout: T(5000) });
  await page.waitForFunction(() => /neu gestartet/.test(document.querySelector('#banner').textContent), { timeout: T(5000) });
  await page.evaluate(() => { document.querySelector('#banner').hidden = true; });
});

await step('Redesign R1: Kopfzeile (✎ Bearbeiten, 🧰 Werkzeuge), „⋯ Mehr“ im Ablauf, Bearbeiten-Rahmen, Status-Punkt (gelb/blau/rot) und Ping', async () => {
  await page.waitForFunction(() => window.ldc.api.connected && !window.ldc.dbg().loading, { timeout: T(15000) });
  if (await page.evaluate(() => window.ldc.api.role !== 'admin')) {   /* Technik-Knöpfe (✎, ⋯ Mehr) gibt es nur angemeldet */
    await page.evaluate(() => document.querySelector('#dlgLogin')?.close());
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), ADMIN_PW);
    await page.waitForFunction(() => window.ldc.api.connected && window.ldc.api.role === 'admin' && !window.ldc.dbg().loading, { timeout: T(15000) });
  }
  await page.evaluate(() => { document.querySelector('#banner').hidden = true; document.querySelector('#areas button[data-area="play"]').click(); });
  // Kopfzeile: nur Status, Bereiche, ✎ Bearbeiten, 🧰, ☰ (und ggf. ⚠) – der Rest steckt im Werkzeug-Menü.
  // Layout „Automatisch“ lässt sich nicht bearbeiten: dort steht „Als Layout kopieren“ an der Stelle von ✎; bei einem eigenen Layout ✎.
  const headVis = () => page.evaluate(() => [...document.querySelectorAll('header .tools > button, header .tools > .ovf > button')].filter((b) => b.offsetParent).map((b) => b.id).filter((x) => x !== 'tHealth'));
  if (await page.evaluate(() => window.ldc.st.layoutId !== 'auto')) await page.select('#layoutSel', 'auto');
  await page.waitForFunction(() => window.ldc.st.layoutId === 'auto' && document.querySelector('#tAutoCopy').offsetParent, { timeout: T(3000) });
  let vis = await headVis();
  assert.deepStrictEqual(vis, ['tAutoCopy', 'tTools', 'tMenu'], 'Kopfzeile (Automatisch): ' + vis);
  const own = await page.evaluate(() => window.ldc.st.layouts[0]?.id);
  assert.ok(own, 'eigenes Layout vorhanden');
  await page.select('#layoutSel', own);
  await page.waitForFunction(() => document.querySelector('#tEdit').offsetParent && !document.querySelector('#tAutoCopy').offsetParent, { timeout: T(3000) });
  vis = await headVis();
  assert.deepStrictEqual(vis, ['tEdit', 'tTools', 'tMenu'], 'Kopfzeile: ' + vis);
  await page.select('#layoutSel', 'auto');
  assert.ok(await page.evaluate(() => ['tVoice', 'tStage', 'tFull', 'tReload', 'tUser'].every((id) => document.getElementById(id).offsetParent === null)), 'Werkzeuge zu');
  assert.ok(await page.evaluate(() => !!document.querySelector('#playBar #tQuick') && !!document.querySelector('#playBar #tSnap') && !!document.querySelector('#playBar #layoutSel')), 'Gruppen, Stimmung speichern und Layout im Bedienen');
  // 🧰: öffnen, Einträge sichtbar, Escape schließt und gibt den Fokus zurück; Tipp daneben schließt
  const open = (sel) => page.evaluate((x) => document.querySelector(x).closest('.ovf').classList.contains('open'), sel);
  await page.click('#tTools');
  assert.ok(await open('#tTools') && await page.$eval('#tTools', (b) => b.getAttribute('aria-expanded')) === 'true', 'Werkzeuge offen');
  assert.ok(await page.evaluate(() => ['tVoice', 'tStage', 'tReload', 'tUser'].every((id) => document.getElementById(id).offsetParent !== null)), 'Einträge sichtbar');
  const mr = await page.$eval('#toolsMenu', (m) => { const r = m.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, h: [...m.children].filter((c) => c.offsetParent).every((c) => c.getBoundingClientRect().height >= 36) }; });
  assert.ok(mr.l >= 0 && mr.r <= await page.evaluate(() => document.documentElement.clientWidth) && mr.h, 'Menü im Bild, Einträge ≥ 36 px: ' + JSON.stringify(mr));
  await page.keyboard.press('ArrowDown');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('#toolsMenu')), 'Pfeiltaste wandert ins Menü');
  await page.keyboard.press('Escape');
  assert.ok(!(await open('#tTools')) && await page.evaluate(() => document.activeElement?.id) === 'tTools', 'Escape schließt, Fokus zurück');
  await page.click('#tTools'); await page.click('.brand > b');
  assert.ok(!(await open('#tTools')), 'Tipp daneben schließt');
  // Bühne über das Menü (Menü schließt danach), Taste S geht weiter
  const stageVis = () => page.evaluate(() => !document.querySelector('#stageBox').hidden);
  const s0 = await stageVis();
  await menuClick('#tStage');
  await page.waitForFunction((v) => document.querySelector('#stageBox').hidden === v, { timeout: T(3000) }, s0);
  assert.ok(!(await open('#tTools')), 'Menü nach der Wahl zu');
  await page.keyboard.press('s');
  await page.waitForFunction((v) => !document.querySelector('#stageBox').hidden === v, { timeout: T(3000) }, s0);
  assert.strictEqual(await stageVis(), s0);
  // ✎ Bearbeiten: großer Umschalter, farbiger Rahmen um die Fläche, Leiste „✎ Bearbeiten … ✓ Fertig“
  await page.evaluate(() => { const sel = document.querySelector('#layoutSel'); const o = [...sel.options].find((x) => x.value && x.value !== '__new' && !x.disabled && x.index > 0); if (o) { sel.value = o.value; sel.dispatchEvent(new Event('change')); } });
  await page.waitForFunction(() => window.ldc.st.layoutId && window.ldc.st.layouts.some((l) => l.id === window.ldc.st.layoutId), { timeout: T(3000) });
  await page.click('#tEdit');
  await page.waitForFunction(() => document.body.classList.contains('editing'), { timeout: T(3000) });
  const ed = await page.evaluate(() => ({ pressed: document.querySelector('#tEdit').getAttribute('aria-pressed'), bar: !document.querySelector('#editBar').hidden,
    frame: getComputedStyle(document.querySelector('.left'), '::after').borderTopWidth, title: document.querySelector('#editBar .edtitle').textContent.trim() }));
  assert.deepStrictEqual(ed, { pressed: 'true', bar: true, frame: '3px', title: '✎ Bearbeiten' }, JSON.stringify(ed));
  await clickNow('#editBar [data-e="done"]');
  await page.waitForFunction(() => !document.body.classList.contains('editing') && document.querySelector('#tEdit').getAttribute('aria-pressed') === 'false', { timeout: T(3000) });
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.left'), '::after').content), 'none', 'Rahmen weg');
  // Ablauf: Hauptaktionen sichtbar, Seltenes unter „⋯ Mehr“
  await page.click('#areas button[data-area="cue"]');
  await page.waitForFunction(() => !document.querySelector('#areaCue').hidden, { timeout: T(3000) });
  assert.ok(await page.evaluate(() => ['cueNotes', 'cueEdit', 'cueMore'].every((id) => document.getElementById(id).offsetParent) && ['cueNew', 'cueNewSeq', 'cueDup', 'cuePlan'].every((id) => !document.getElementById(id).offsetParent)), 'Ablauf-Kopf');
  await page.click('#cueMore');
  assert.ok(await page.evaluate(() => ['cueNew', 'cueNewSeq', 'cueDup', 'cuePlan'].every((id) => document.getElementById(id).offsetParent)), '⋯ Mehr zeigt die Einträge');
  await page.keyboard.press('Escape');
  assert.ok(!(await open('#cueMore')), '⋯ Mehr zu');
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('#areaCue')).getPropertyValue('--ac').trim()), '#5aaeff', 'Ablauf blau');
  await page.click('#areas button[data-area="play"]');
  // Status-Punkt: grün → gelb (Antwortzeit, App stockt, eben Aussetzer) → blau (lädt/speichert) → rot (getrennt)
  const lv = () => page.evaluate(() => { window.ldc.conn.update(); return { ...window.ldc.conn.level, cls: document.querySelector('#conn').className }; });
  await page.evaluate(() => { window.ldc.conn.lag.lastAt = 0; window.ldc.api.rtt = 10; });
  assert.deepStrictEqual(await lv(), { level: 'ok', why: '', cls: 'dot live' });
  await page.evaluate(() => { window.ldc.api.rtt = 900; });
  assert.deepStrictEqual(await lv(), { level: 'slow', why: 'rtt', cls: 'dot warn' });
  await page.evaluate(() => { window.ldc.api.rtt = 10; const t0 = performance.now(); while (performance.now() - t0 < 1300) { /* App hängt – länger als Takt (500 ms) + Schwelle, sonst hängt das Ergebnis davon ab, wann der Takt fällig war */ } });
  await page.waitForFunction(() => window.ldc.conn.lag.lastAt > 0, { timeout: T(3000) });
  assert.deepStrictEqual(await lv(), { level: 'slow', why: 'lag', cls: 'dot warn' });
  await page.evaluate(() => { window.ldc.conn.lag.lastAt = 0; window.ldc.api.pending.set(-77, { heavy: true, timer: 0, resolve() {}, reject() {}, sent: Date.now() }); });
  assert.deepStrictEqual(await lv(), { level: 'busy', why: 'busy', cls: 'dot busy' });
  await page.evaluate(() => window.ldc.api.pending.delete(-77));
  // Feld zum Punkt: Ping einschalten (Zahl neben dem Punkt), „Neu verbinden“ (selbst neu verbunden: danach nicht gelb)
  await page.click('#connBtn');
  await page.waitForFunction(() => !document.querySelector('#connPanel').hidden && /\d+ ms/.test(document.querySelector('#cpRtt').textContent), { timeout: T(3000) });
  await page.click('#cpShowPing');
  await page.waitForFunction(() => !document.querySelector('#connPing').hidden && /^\d+ ms$/.test(document.querySelector('#connPing').textContent), { timeout: T(3000) });
  const d0 = await page.evaluate(() => window.ldc.api.stats.connects);
  await page.click('#cpReconnect');
  await page.waitForFunction((n) => window.ldc.api.connected && window.ldc.api.stats.connects > n && !window.ldc.dbg().loading, { timeout: T(15000) }, d0);
  await page.evaluate(() => { window.ldc.api.rtt = 10; window.ldc.conn.lag.lastAt = 0; });
  assert.strictEqual((await lv()).level, 'ok', 'nach „Neu verbinden“ grün');
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(() => document.querySelector('#connPanel').hidden), 'Feld schließt mit Escape');
  // getrennt: rot; nach dem Wiederverbinden noch eine Weile gelb („eben Aussetzer“)
  const off = await page.evaluate(() => { window.ldc.api.drop('probe-silent'); window.ldc.conn.update(); return document.querySelector('#conn').className; });
  assert.match(off, /^dot bad/, 'getrennt rot: ' + off);
  await page.waitForFunction(() => window.ldc.api.connected && !window.ldc.dbg().loading, { timeout: T(15000) });
  await page.evaluate(() => { window.ldc.api.rtt = 10; window.ldc.conn.lag.lastAt = 0; });
  assert.deepStrictEqual(await lv(), { level: 'slow', why: 'drop', cls: 'dot warn' });
  await page.evaluate(() => { localStorage.removeItem('ldc.showPing'); window.ldc.api.lastDrop = null; window.ldc.conn.update(); });
  assert.ok(await page.evaluate(() => document.querySelector('#connPing').hidden), 'Ping wieder aus');
});

// ---------------------------------------------------------------- Redesign R3: Orientierung (orient.js, jumpchip.js)
let r3 = null;
const r3Crumbs = () => page.evaluate(() => [...document.querySelectorAll('#crumbs li')].map((li) => li.textContent.trim()).join(' › '));
/** warten, bis die Brotkrumen so lauten (Editoren laden ihren Eintrag nach) */
const r3WaitCrumbs = async (want) => {
  await page.waitForFunction((w) => [...document.querySelectorAll('#crumbs li')].map((li) => li.textContent.trim()).join(' › ') === w, { timeout: T(8000), polling: 100 }, want)
    .catch(async () => assert.strictEqual(await r3Crumbs(), want));
};
await step('Redesign R3: Einrichten-Startseite ohne gemerkten Unterbereich – Kacheln mit Zahlen und Warnungen, Suche filtert Kacheln und findet Einträge', async () => {
  const ready = () => page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading && window.ldc.api.role === 'admin', { timeout: T(15000) });
  // Testdaten: Szene mit Licht, Lied mit dieser Basis (Teile Strophe/Refrain), Lied ohne Licht, Gruppe, Ablauf mit der Szene als Schritt
  r3 = await page.evaluate(async () => {
    const api = window.ldc.api;
    const fx = (await api.call('fixture.list'))[0];
    const scene = (await api.call('scene.create', { name: 'R3 Basis', values: [{ fixture: fx.id, channel: 0, value: 200 }] })).id;
    const songs = (await api.call('project.extra.get', { key: 'songs' })).value || [];
    songs.push({ id: 'r3lied', title: 'R3 Lied', folder: '', base: scene, chaser: null, order: ['v', 'c', 'v'],
      parts: [{ id: 'v', kind: 'verse', name: 'Strophe', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null },
        { id: 'c', kind: 'chorus', name: 'Refrain', changes: { energy: 1 }, fadeMs: 0, effects: [], scene: null, coll: null }] },
      { id: 'r3leer', title: 'R3 ohne Licht', folder: '', base: null, chaser: null, order: [], parts: [] });
    await api.call('project.extra.set', { key: 'songs', value: songs });
    const group = (await api.call('group.create', { name: 'R3 Gruppe', fixtures: [fx.id] })).id;
    const chaser = (await api.call('chaser.create', { name: 'R3 Ablauf', steps: [{ function: scene, hold: null, note: 'Eins' }] })).id;
    return { scene, group, chaser, fx: fx.id, nSongs: songs.length };
  });
  // ohne gemerkten Unterbereich (wie beim ersten Mal) zeigt Einrichten die Startseite
  await page.evaluate(() => localStorage.removeItem('ldc.setup.sub'));
  await page.reload(); await ready();
  await page.click('#areas button[data-area="setup"]');
  await page.waitForFunction(() => !document.querySelector('#setupHome').hidden && document.querySelectorAll('#setupHome .htile').length >= 18, { timeout: T(8000) });
  assert.strictEqual(await page.$eval('#setupNav button.on', (b) => b.dataset.sub), 'home', '⌂ Übersicht gewählt');
  assert.strictEqual(await page.$eval('#setupNavSel', (s) => s.value), 'home', 'Auswahlfeld (Handy) steht auf Übersicht');
  assert.deepStrictEqual(await page.$$eval('#setupHome .hgrp h3', (l) => l.map((h) => h.textContent.trim())), ['Aufbau', 'Licht', 'Gottesdienst', 'Übersicht']);
  // Zahlen = Stand in QLC+ (nach dem Laden der Zahlen)
  const want = await page.evaluate(async () => {
    const api = window.ldc.api, fns = await api.call('function.list'), songs = (await api.call('project.extra.get', { key: 'songs' })).value;
    const part = new Set(songs.flatMap((x) => x.parts.flatMap((p) => [p.scene, p.coll]))), own = new Set(songs.map((x) => x.chaser));
    return { patch: (await api.call('fixture.list')).length, scenes: fns.filter((f) => f.type === 'Scene' && !part.has(f.id)).length, chaser: fns.filter((f) => f.type === 'Chaser' && !own.has(f.id)).length,
      songs: songs.length, noLight: songs.filter((x) => !(Number.isInteger(x.base) && fns.some((f) => f.id === x.base))).length };
  });
  const tileTxt = (sub) => page.$eval(`#setupHome .htile[data-hsub="${sub}"]`, (b) => ({ n: b.querySelector('.hcount')?.textContent, warn: b.querySelector('.hwarn')?.textContent || '', ac: b.dataset.ac }));
  await page.waitForFunction((n) => document.querySelector('#setupHome .htile[data-hsub="songs"] .hcount')?.textContent === String(n), { timeout: T(8000) }, want.songs);
  const pt = await tileTxt('patch');
  assert.ok(pt.n === String(want.patch) && pt.ac === 'room', 'Geräte: ' + JSON.stringify(pt));
  assert.strictEqual((await tileTxt('scenes')).n, String(want.scenes), 'Szenen');
  assert.strictEqual((await tileTxt('chaser')).n, String(want.chaser), 'Abläufe (ohne Lied-Abläufe)');
  const songsTile = await tileTxt('songs');
  assert.ok(want.noLight >= 1 && songsTile.warn.includes(`${want.noLight} ohne Licht`) && songsTile.ac === 'song', 'Lieder ohne Licht: ' + JSON.stringify(songsTile));
  // Suche: filtert die Kacheln …
  await page.focus('#homeQ'); await page.keyboard.type('lied');
  await page.waitForFunction(() => !document.querySelector('#setupHome .htile[data-hsub="songs"]').hidden && document.querySelector('#setupHome .htile[data-hsub="patch"]').hidden, { timeout: T(3000) });
  // … und findet Einträge: Szene antippen öffnet sie im Szenen-Editor
  await setVal('#homeQ', 'R3 Bas');
  await page.waitForFunction(() => [...document.querySelectorAll('#homeHits button')].some((b) => b.textContent.includes('R3 Basis')), { timeout: T(3000) });
  await page.evaluate(() => [...document.querySelectorAll('#homeHits button')].find((b) => b.textContent.includes('R3 Basis')).click());
  await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden && document.querySelector('#scName')?.value === 'R3 Basis', { timeout: T(8000) });
  // ⌂ Übersicht in der Navigation führt zurück zur Startseite
  await subnav('home');
  await page.waitForFunction(() => !document.querySelector('#setupHome').hidden && document.querySelector('#setupScenes').hidden, { timeout: T(3000) });
  // Touch-Ziele der Kacheln ≥ 36 px, nichts ragt über den Rand
  const geo = await page.evaluate(() => ({ minH: Math.min(...[...document.querySelectorAll('#setupHome .htile:not([hidden])')].map((b) => b.getBoundingClientRect().height)), over: document.querySelector('#areaSetup').scrollWidth - document.querySelector('#areaSetup').clientWidth }));
  assert.ok(geo.minH >= 36 && geo.over <= 1, JSON.stringify(geo));
});

await step('Redesign R3: Brotkrumen „Einrichten › Lieder › Lied › Teil“, Absprung Lied → Basis-Szene → Lied (zwei Ebenen) mit Rückweg-Chip, ← zurück, Ablauf-Schritt und Gruppe springen', async () => {
  assert.ok(r3, 'Testdaten aus dem vorigen Schritt');
  await subnav('songs');
  await page.waitForFunction(() => document.querySelector('#setupSongs [data-song="r3lied"]'), { timeout: T(8000) });
  await clickNow('#setupSongs [data-song="r3lied"]');
  await page.waitForFunction(() => document.querySelector('#setupSongs [data-tile="c"]') && document.querySelector('#setupSongs [data-title]')?.value === 'R3 Lied', { timeout: T(8000) });
  await clickNow('#setupSongs [data-tile="c"]');
  await page.waitForFunction(() => document.querySelector('#crumbs')?.textContent.includes('Refrain'), { timeout: T(5000) });
  await r3WaitCrumbs('Einrichten › Lieder › R3 Lied › Refrain');
  assert.ok(await page.evaluate(() => !document.querySelector('#crumbBar').hidden && document.querySelector('#crumbReturn').hidden), 'Zeile da, noch kein Rückweg');
  // Teil-Szene als Chip (Licht dieses Teils), Basis als Chip
  await page.waitForFunction(() => document.querySelector('#setupSongs [data-basechip] .jchip')?.textContent.includes('R3 Basis'), { timeout: T(8000) });
  // Absprung 1: Lied › Refrain → Basis-Szene
  await clickNow('#setupSongs [data-basechip] .jchip');
  await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden && document.querySelector('#scName')?.value === 'R3 Basis' && !document.querySelector('#crumbReturn').hidden, { timeout: T(8000) });
  assert.match(await page.$eval('#crumbReturn', (b) => b.textContent), /zurück zu „R3 Lied › Refrain“/);
  await page.waitForFunction(() => document.querySelector('#crumbs').textContent.includes('R3 Basis'), { timeout: T(5000) });
  await r3WaitCrumbs('Einrichten › Szenen › R3 Basis');
  // „Benutzt von“: das Lied und der Ablauf; Absprung 2: Szene → Lied
  await page.waitForFunction(() => [...document.querySelectorAll('#scUsedBy .jchip')].some((b) => b.textContent.includes('R3 Lied')) && [...document.querySelectorAll('#scUsedBy .jchip')].some((b) => b.textContent.includes('R3 Ablauf')), { timeout: T(8000) });
  await page.evaluate(() => [...document.querySelectorAll('#scUsedBy .jchip')].find((b) => b.textContent.includes('R3 Lied')).click());
  await page.waitForFunction(() => !document.querySelector('#setupSongs').hidden && document.querySelector('#setupSongs [data-title]')?.value === 'R3 Lied' && /R3 Basis/.test(document.querySelector('#crumbReturn').textContent), { timeout: T(8000) });
  assert.match(await page.$eval('#crumbReturn', (b) => b.textContent), /\(2\)/, 'zwei Ebenen');
  // Rückweg: erst zur Szene, dann genau zum Teil „Refrain“
  await clickNow('#crumbReturn');
  await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden && document.querySelector('#scName')?.value === 'R3 Basis' && /R3 Lied › Refrain/.test(document.querySelector('#crumbReturn').textContent), { timeout: T(8000) });
  await clickNow('#crumbReturn');
  await page.waitForFunction(() => !document.querySelector('#setupSongs').hidden && document.querySelector('#setupSongs .sgtile.on')?.dataset.tile === 'c' && document.querySelector('#crumbReturn').hidden, { timeout: T(8000) });
  await r3WaitCrumbs('Einrichten › Lieder › R3 Lied › Refrain');
  // selbst woandershin: der Rückweg-Chip verschwindet
  await clickNow('#setupSongs [data-basechip] .jchip');
  await page.waitForFunction(() => !document.querySelector('#crumbReturn').hidden && !document.querySelector('#setupScenes').hidden, { timeout: T(8000) });
  await subnav('patch');
  await page.waitForFunction(() => document.querySelector('#crumbReturn').hidden, { timeout: T(3000) });
  // ← zurück (wie die Zurück-Taste): wieder bei den Szenen
  await clickNow('#crumbBack');
  await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden, { timeout: T(5000) });
  // Brotkrumen antippen: „Einrichten“ → Startseite
  await page.evaluate(() => document.querySelector('#crumbs button[data-ci="0"]').click());
  await page.waitForFunction(() => !document.querySelector('#setupHome').hidden, { timeout: T(5000) });
  // Ablauf-Schritt → Szene (↗ neben der Auswahl)
  await subnav('chaser');
  /* erst klicken, wenn wirklich „R3 Ablauf“ geladen ist – vorher stehen noch die Zeilen des zuvor gewählten Ablaufs da */
  await selectRetry('#setupChaser [data-sel]', String(r3.chaser), (sid) => document.querySelector('#setupChaser [data-rows] tr[data-i="0"] select.fn')?.value === sid
    && document.querySelectorAll('#setupChaser [data-rows] tr[data-i]').length === 1, 3, String(r3.scene));
  await clickNow('#setupChaser [data-rows] tr[data-i="0"] [data-jumpsel]');
  await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden && document.querySelector('#scName')?.value === 'R3 Basis' && /R3 Ablauf/.test(document.querySelector('#crumbReturn').textContent), { timeout: T(8000) });
  // Gruppe: Szenen mit ihren Lampen als Chips
  await subnav('groups');
  await page.waitForFunction((g) => document.querySelector(`#grList button[data-gid="${g}"]`), { timeout: T(5000) }, r3.group);
  await clickNow(`#grList button[data-gid="${r3.group}"]`);
  await page.waitForFunction(() => [...document.querySelectorAll('#grUsedBy .jchip')].some((b) => b.textContent.includes('R3 Basis')), { timeout: T(5000) });
  await r3WaitCrumbs('Einrichten › Gruppen › R3 Gruppe');
  // nicht in Bedienen/Ablauf: keine Brotkrumen-Zeile
  await page.click('#areas button[data-area="cue"]');
  assert.ok(await page.evaluate(() => document.querySelector('#crumbBar').hidden || document.querySelector('#crumbBar').offsetParent === null), 'keine Zeile im Ablauf');
  await page.click('#areas button[data-area="room"]');
  await page.waitForFunction(() => !document.querySelector('#crumbBar').hidden && document.querySelector('#areaRoom').contains(document.querySelector('#crumbBar')) && document.querySelector('#crumbs').textContent.startsWith('Raum'), { timeout: T(5000) });
  await page.click('#areas button[data-area="play"]');
});

await step('Redesign R3: Suche/Befehlspalette – Strg+K und 🧰 › 🔍: Lied, Gruppe, Einstellungs-Reiter, Pfeiltasten und Enter springen dorthin', async () => {
  assert.ok(r3, 'Testdaten');
  const pal = async (q) => {
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
    await page.waitForFunction(() => document.querySelector('#dlgPalette').open && document.activeElement?.id === 'palQ', { timeout: T(3000) });
    await page.keyboard.type(q);
    await page.waitForFunction(() => document.querySelectorAll('#palList button[data-pi]').length > 0, { timeout: T(3000) });
  };
  // Lied aus Bedienen heraus: Enter springt in den Lied-Editor, Rückweg führt nach Bedienen
  await pal('R3 Lied');
  assert.match(await page.$eval('#palList button.sel', (b) => b.textContent), /Lied\s*R3 Lied/, 'erster Treffer: das Lied');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#dlgPalette').open && !document.querySelector('#setupSongs').hidden && document.querySelector('#setupSongs [data-title]')?.value === 'R3 Lied', { timeout: T(8000) });
  assert.match(await page.$eval('#crumbReturn', (b) => b.textContent), /zurück zu „Bedienen“/);
  // Gruppe mit Pfeiltaste: Treffer wählen
  await pal('R3 Gru');
  const items = await page.$$eval('#palList button[data-pi]', (l) => l.map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
  const gi = items.findIndex((x) => /^Gruppe\s*R3 Gruppe/.test(x));
  assert.ok(gi >= 0, 'Gruppe gefunden: ' + items);
  for (let i = 0; i < gi; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction((g) => !document.querySelector('#setupGroups').hidden && document.querySelector('#grList button.on')?.dataset.gid === String(g) && document.querySelector('#grName')?.value === 'R3 Gruppe', { timeout: T(8000) }, r3.group);
  // Einstellungs-Reiter über 🧰 › 🔍
  await menuClick('#tSearch');
  await page.waitForFunction(() => document.querySelector('#dlgPalette').open, { timeout: T(3000) });
  await page.keyboard.type('Zugang');
  await page.waitForFunction(() => [...document.querySelectorAll('#palList button')].some((b) => /Einstellungen/.test(b.textContent) && /Zugang/.test(b.textContent)), { timeout: T(3000) });
  await page.evaluate(() => [...document.querySelectorAll('#palList button')].find((b) => /Einstellungen/.test(b.textContent) && /Zugang/.test(b.textContent)).click());
  await page.waitForFunction(() => document.querySelector('#dlgSettings').open && document.querySelector('#dlgSettings .sttabs [data-tab="zugang"]').getAttribute('aria-selected') === 'true', { timeout: T(5000) });
  await page.evaluate(() => document.querySelector('#dlgSettings').close());
  // Escape schließt die Palette
  await pal('Szenen');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#dlgPalette').open, { timeout: T(3000) });
  await page.evaluate(async (x) => {
    const api = window.ldc.api;
    const all = (await api.call('project.extra.get', { key: 'songs' })).value, mine = all.filter((s) => s.id.startsWith('r3'));
    await api.call('project.extra.set', { key: 'songs', value: all.filter((s) => !s.id.startsWith('r3')) });
    const own = mine.flatMap((s) => [s.chaser, ...s.parts.flatMap((p) => [p.scene, p.coll])]).filter(Number.isInteger);
    for (const id of [...own, x.chaser, x.scene]) await api.call('function.delete', { id }).catch(() => {});
    await api.call('group.delete', { id: x.group }).catch(() => {});
  }, r3);
  await page.click('#areas button[data-area="play"]');
});

await step('Suche findet eigene Inhalte: Palette, Plan, Gerätetyp, Layout, Zeitplan – Art als Schild, Rangfolge, Öffnen; keine einzelnen Lampen', async () => {
  const x = await page.evaluate(async () => {
    const api = window.ldc.api;
    const keep = {};
    for (const key of ['servicePlans', 'schedules']) keep[key] = (await api.call('project.extra.get', { key }).catch(() => ({}))).value ?? null;
    const pal = await api.call('palette.create', { type: 'Color', name: 'Zq Suchpalette', values: ['#336699'] });
    await api.call('project.extra.set', { key: 'servicePlans', value: [...(Array.isArray(keep.servicePlans) ? keep.servicePlans : []), { id: 'plzq', name: 'Zq Suchplan', date: new Date().toISOString(), rows: [{ title: 'Zq Lied', type: 'song', mood: null }] }] });
    await api.call('project.extra.set', { key: 'schedules', value: [...(Array.isArray(keep.schedules) ? keep.schedules : []), { name: 'Zq Suchzeit', days: [1], time: '08:00', action: 'blackout', enabled: false }] });
    const fx = (await api.call('fixture.list'))[0];
    return { keep, pal: pal.id, fx: { manufacturer: fx.manufacturer, model: fx.model, name: fx.name }, layout: window.ldc.st.layouts[0] };
  });
  try {
    const pal = async (q) => {
      if (!await page.evaluate(() => document.querySelector('#dlgPalette').open)) {
        await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
        await page.waitForFunction(() => document.querySelector('#dlgPalette').open, { timeout: T(3000) });
      }
      await setVal('#palQ', q);
    };
    const hits = () => page.$$eval('#palList button[data-pi]', (l) => l.map((b) => [b.querySelector('.pl-kind').textContent, b.querySelector('.pl-label').textContent]));
    // Rangfolge: „beginnt so“ vor „Wortanfang“ vor „enthält“; Groß-/Kleinschreibung und Akzente egal
    await pal('ZQ SÜCH');
    await page.waitForFunction(() => ['Palette', 'Plan', 'Zeitplan'].every((k) => [...document.querySelectorAll('#palList .pl-kind')].some((e) => e.textContent === k)), { timeout: T(8000) });
    const h = await hits();
    assert.deepStrictEqual(h.slice(0, 3).map((r) => r[1]).sort(), ['Zq Suchpalette', 'Zq Suchplan', 'Zq Suchzeit'], 'Treffer: ' + JSON.stringify(h));
    // Schild in der Bereichsfarbe (Palette = Szenen/Orange)
    assert.deepStrictEqual(await page.evaluate(() => { const b = [...document.querySelectorAll('#palList button[data-pi]')].find((x) => x.textContent.includes('Zq Suchpalette'));
      return [b.dataset.ac, getComputedStyle(b.querySelector('.pl-kind')).color]; }), ['scene', 'rgb(255, 176, 0)']);
    assert.deepStrictEqual(await page.evaluate(() => {
      const r = [];
      const m = window.ldc.orient.search;
      for (const [q, label] of [['suchpal', 'Zq Suchpalette'], ['palette', 'Zq Suchpalette'], ['tte', 'Zq Suchpalette']]) r.push(m(q).findIndex((x) => x.label === label) >= 0);
      return r;
    }), [true, true, true]);
    // keine einzelnen Lampen
    assert.ok(!(await page.evaluate((n) => window.ldc.orient.search(n).some((x) => x.k === 'fixture'), x.fx.name)), 'keine Lampen in der Suche');
    // Palette öffnen
    await page.evaluate(() => [...document.querySelectorAll('#palList button[data-pi]')].find((b) => b.textContent.includes('Zq Suchpalette')).click());
    await page.waitForFunction(() => !document.querySelector('#setupPal').hidden && document.querySelector('#setupPal [data-name]')?.value === 'Zq Suchpalette', { timeout: T(8000) });
    // Plan öffnen
    await pal('Zq Suchplan');
    await page.waitForFunction(() => [...document.querySelectorAll('#palList .pl-label')].some((e) => e.textContent === 'Zq Suchplan'), { timeout: T(5000) });
    await page.evaluate(() => [...document.querySelectorAll('#palList button[data-pi]')].find((b) => b.textContent.includes('Zq Suchplan')).click());
    await page.waitForFunction(() => !document.querySelector('#setupPlanner').hidden && document.querySelector('#setupPlanner [data-name]')?.value === 'Zq Suchplan', { timeout: T(8000) });
    // Zeitplan: Zeile gezeigt
    await pal('Zq Suchzeit');
    await page.waitForFunction(() => [...document.querySelectorAll('#palList .pl-label')].some((e) => e.textContent === 'Zq Suchzeit'), { timeout: T(5000) });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('#setupSched').hidden && [...document.querySelectorAll('#setupSched tr[data-i] [data-k="name"]')].some((e) => e.value === 'Zq Suchzeit'), { timeout: T(8000) });
    // Gerätetyp (benutzter) mit Hersteller darunter
    await pal(x.fx.model);
    await page.waitForFunction(() => [...document.querySelectorAll('#palList .pl-kind')].some((e) => e.textContent === 'Gerätetyp'), { timeout: T(8000) });
    await page.evaluate(() => [...document.querySelectorAll('#palList button[data-pi]')].find((b) => b.querySelector('.pl-kind').textContent === 'Gerätetyp').click());
    await page.waitForFunction((m) => !document.querySelector('#setupTypes').hidden && document.querySelector('#setupTypes [data-pick].on')?.textContent.includes(m), { timeout: T(8000) }, x.fx.model);
    // Layout → Bedienen mit diesem Layout
    if (x.layout) {
      await pal(x.layout.name);
      await page.waitForFunction(() => [...document.querySelectorAll('#palList .pl-kind')].some((e) => e.textContent === 'Layout'), { timeout: T(5000) });
      await page.evaluate(() => [...document.querySelectorAll('#palList button[data-pi]')].find((b) => b.querySelector('.pl-kind').textContent === 'Layout').click());
      await page.waitForFunction((id) => !document.querySelector('#areaPlay').hidden && window.ldc.st.layoutId === id && document.querySelector('#layoutSel').value === id, { timeout: T(5000) }, x.layout.id);
    }
  } finally {
    await page.evaluate(async (y) => {
      const api = window.ldc.api;
      if (document.querySelector('#dlgPalette').open) document.querySelector('#dlgPalette').close();
      await api.call('palette.delete', { id: y.pal }).catch(() => {});
      for (const [key, value] of Object.entries(y.keep)) await api.call('project.extra.set', { key, value: value ?? [] }).catch(() => {});
    }, x);
    await page.click('#areas button[data-area="play"]');
  }
});

await step('Eigenes Auswahlfeld (uiselect.js): Layout-Auswahl mit Tastatur, Type-ahead, Esc, Danebenklicken; <select> bleibt Quelle (value, change)', async () => {
  await page.click('#areas button[data-area="play"]');
  const before = await page.evaluate(() => window.ldc.st.layoutId);
  const btn = '#playBar .uisel-btn';
  try {
    await page.waitForSelector(btn, { visible: true, timeout: T(5000) });
    const info = await page.evaluate((b) => { const e = document.querySelector(b), s = document.querySelector('#layoutSel');
      return { role: e.getAttribute('role'), exp: e.getAttribute('aria-expanded'), nativeShown: getComputedStyle(s).display !== 'none', text: e.textContent.trim(), cur: s.selectedOptions[0].textContent.trim(), n: s.options.length }; }, btn);
    assert.deepStrictEqual([info.role, info.exp, info.nativeShown, info.text.startsWith(info.cur)], ['combobox', 'false', false, true], JSON.stringify(info));
    assert.ok(info.n >= 3, 'mindestens zwei Layouts und „Neues Layout“');
    const pop = () => page.evaluate(() => { const p = [...document.querySelectorAll('.uisel-pop')].find((x) => !x.hidden); if (!p) return null;
      return { opts: [...p.querySelectorAll('[role="option"]')].map((o) => o.textContent.trim()), act: p.querySelector('.uisel-opt.act')?.textContent.trim(), ac: p.querySelector('[role="option"]').dataset.ac,
        exp: document.querySelector('#playBar .uisel-btn').getAttribute('aria-expanded'), focus: document.activeElement === document.querySelector('#playBar .uisel-btn') }; });
    // Klick öffnet: alle Zeilen, gewählte aktiv, Bereichsfarbe
    await page.click(btn);
    let p = await pop();
    assert.ok(p && p.opts.length === info.n && p.act === info.cur && p.exp === 'true' && p.ac === 'play', JSON.stringify(p));
    await page.keyboard.press('End'); assert.strictEqual((await pop()).act, p.opts[p.opts.length - 1]);
    await page.keyboard.press('Home'); assert.strictEqual((await pop()).act, p.opts[0]);
    await page.keyboard.press('ArrowDown');
    const want = (await pop()).act;
    // Enter wählt: <select> hat den Wert, change wirkt (Layout gewechselt), Liste zu, Fokus auf dem Knopf
    await page.keyboard.press('Enter');
    await page.waitForFunction((w) => { const s = document.querySelector('#layoutSel'); return s.selectedOptions[0].textContent.trim() === w && window.ldc.st.layoutId === s.value; }, { timeout: T(3000) }, want);
    p = await pop(); assert.strictEqual(p, null, 'Liste zu');
    assert.ok(await page.evaluate(() => document.activeElement === document.querySelector('#playBar .uisel-btn') && document.querySelector('#playBar .uisel-btn').textContent.includes(document.querySelector('#layoutSel').selectedOptions[0].textContent.trim())));
    // Esc schließt ohne Änderung
    await page.keyboard.press('ArrowDown');
    assert.ok(await pop(), 'Pfeil öffnet');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    assert.strictEqual(await pop(), null);
    assert.strictEqual(await page.$eval('#layoutSel', (s) => s.selectedOptions[0].textContent.trim()), want, 'Esc ändert nichts');
    // Type-ahead: erste Buchstaben springen zur passenden Zeile
    await page.click(btn);
    const target = p => p.opts.find((o) => /^[A-Za-z]/.test(o) && o !== want);
    p = await pop();
    const tgt = target(p);
    await page.keyboard.type(tgt.slice(0, 3).toLowerCase());
    assert.strictEqual((await pop()).act, tgt, 'Type-ahead');
    // Danebenklicken schließt
    await page.mouse.click(640, 120);
    await page.waitForFunction(() => ![...document.querySelectorAll('.uisel-pop')].some((x) => !x.hidden), { timeout: T(2000) });
    // value von außen: Knopf zieht mit
    await page.evaluate(() => { const s = document.querySelector('#layoutSel'); s.value = s.options[0].value; });
    assert.ok(await page.evaluate(() => document.querySelector('#playBar .uisel-btn').textContent.includes(document.querySelector('#layoutSel').options[0].textContent.trim())), 'Knopf folgt value');
    // Einrichten-Navigation (Handy): Auswahl mit Streifen je Bereich
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#setupNavSel option')].slice(0, 3).map((o) => o.dataset.ac)), ['sys', 'room', 'room']);
  } finally {
    await page.keyboard.press('Escape');
    await page.select('#layoutSel', before).catch(() => {});
  }
});

await step('Eigene Rückfragen (uidialog.js): Esc = Abbrechen, Gefahr rot mit Verb und Fokus auf Abbrechen, Danebentippen nur bei Hinweisen, Eingabe mit Vorgabe, kein Doppel-Auslösen, Stapeln über Dialogen', async () => {
  await page.evaluate(() => { window.ldc.dialogs.bridge = false; window.ldcDlgRes = []; });
  const open = (code) => page.evaluate((c) => { const d = window.ldc.dialogs; const p = new Function('d', 'return ' + c)(d); p.then((r) => window.ldcDlgRes.push(r)); }, code);
  const res = async (n) => { await page.waitForFunction((k) => window.ldcDlgRes.length >= k, { timeout: T(3000) }, n); return page.evaluate(() => window.ldcDlgRes.slice()); };
  const top = () => page.evaluate(() => { const l = window.ldc.dialogs.open; const d = l[l.length - 1]; if (!d) return null;
    return { kind: d.dataset.kind, focus: document.activeElement?.dataset?.uidlg || document.activeElement?.className, ok: d.querySelector('[data-uidlg="ok"]').textContent.trim(),
      okDanger: d.querySelector('[data-uidlg="ok"]').classList.contains('danger'), role: d.getAttribute('role'), modal: d.matches(':modal'), val: d.querySelector('input')?.value,
      sel: d.querySelector('input') ? [d.querySelector('input').selectionStart, d.querySelector('input').selectionEnd] : null }; });
  try {
    // gefährliche Rückfrage: roter Knopf mit Verb, Fokus auf Abbrechen, Esc = Abbrechen
    await open(`d.confirm('Szene „X“ löschen?', { danger: true, ok: 'Löschen' })`);
    await page.waitForSelector('dialog.uidlg[open]', { timeout: T(3000) });
    let x = await top();
    assert.deepStrictEqual([x.kind, x.focus, x.ok, x.okDanger, x.role, x.modal], ['confirm', 'cancel', 'Löschen', true, 'alertdialog', true], JSON.stringify(x));
    await page.keyboard.press('Escape');
    assert.deepStrictEqual(await res(1), [false], 'Esc = Abbrechen');
    // Danebentippen schließt eine Rückfrage nicht
    await open(`d.confirm('Wirklich?', { danger: true, ok: 'Überschreiben' })`);
    await page.waitForSelector('dialog.uidlg[open]', { timeout: T(3000) });
    await page.mouse.click(8, 790);
    await sleep(300);
    assert.ok(await top(), 'Rückfrage bleibt offen');
    // Enter auf dem Fokus (Abbrechen) bestätigt nicht
    await page.keyboard.press('Enter');
    assert.deepStrictEqual(await res(2), [false, false], 'Enter auf Abbrechen');
    // Doppelklick auf Bestätigen: nur einmal ausgelöst, Knöpfe gesperrt
    await open(`d.confirm('Weiter?')`);
    await page.waitForSelector('dialog.uidlg[open]', { timeout: T(3000) });
    assert.strictEqual((await top()).focus, 'ok', 'harmlose Rückfrage: Fokus auf OK');
    await page.evaluate(() => { const b = document.querySelector('dialog.uidlg[open] [data-uidlg="ok"]'); b.click(); b.click(); document.querySelector('[data-uidlg="cancel"]')?.click(); });
    assert.deepStrictEqual(await res(3), [false, false, true]);
    await sleep(200);
    assert.deepStrictEqual((await res(3)).length, 3, 'nur ein Ergebnis');
    // Hinweis: Danebentippen schließt
    await open(`d.alert('Gespeichert.')`);
    await page.waitForSelector('dialog.uidlg[open]', { timeout: T(3000) });
    await page.mouse.click(8, 790);
    assert.strictEqual((await res(4)).length, 4, "Hinweis durch Danebentippen geschlossen");
    // Eingabe: Vorgabe steht markiert, Enter bestätigt, Esc bricht ab
    await open(`d.prompt('Name:', 'Szene 7')`);
    await page.waitForSelector('dialog.uidlg[open] input', { timeout: T(3000) });
    x = await top();
    assert.deepStrictEqual([x.val, x.sel], ['Szene 7', [0, 7]], JSON.stringify(x));
    await page.keyboard.type('Abend');
    await page.keyboard.press('Enter');
    assert.strictEqual((await res(5))[4], 'Abend');
    await open(`d.prompt('Name:', 'Szene 8')`);
    await page.waitForSelector('dialog.uidlg[open] input', { timeout: T(3000) });
    await page.keyboard.press('Escape');
    assert.strictEqual((await res(6))[5], null);
    // Stapeln: aus einem offenen Dialog (Suche) heraus liegt die Rückfrage oben und bekommt Esc; danach ist die Suche noch offen
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
    await page.waitForFunction(() => document.querySelector('#dlgPalette').open, { timeout: T(3000) });
    await open(`d.confirm('Oben?', { danger: true, ok: 'Löschen' })`);
    await page.waitForSelector('dialog.uidlg[open]', { timeout: T(3000) });
    assert.ok(await page.evaluate(() => { const d = document.querySelector('dialog.uidlg[open]'); const r = d.getBoundingClientRect(); return d.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'Rückfrage liegt oben');
    await page.keyboard.press('Escape');
    assert.strictEqual((await res(7))[6], false);
    assert.ok(await page.evaluate(() => document.querySelector('#dlgPalette').open), 'Suche noch offen');
    await page.keyboard.press('Escape');
    // Rückfrage mit Auswahl (wie „LightDeck beenden“: Licht vorher aus / so lassen): Vorgabe gewählt, Wechsel, Abbrechen = null
    const choice = `d.confirmChoice('Beenden?', { danger: true, ok: 'Beenden', choice: 'off', choices: [{ value: 'off', label: 'Licht vorher aus' }, { value: 'keep', label: 'Licht so lassen' }] })`;
    await open(choice);
    await page.waitForSelector('dialog.uidlg[open] .uidlg-choices', { timeout: T(3000) });
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('dialog.uidlg[open] .uidlg-choices input')].map((i) => [i.value, i.checked])), [['off', true], ['keep', false]]);
    assert.deepStrictEqual([(await top()).focus, (await top()).okDanger], ['cancel', true], 'Gefahr: Fokus auf Abbrechen');
    await page.click('dialog.uidlg[open] .uidlg-choices input[value="keep"]');
    await page.click('dialog.uidlg[open] [data-uidlg="ok"]');
    assert.strictEqual((await res(8))[7], 'keep', 'gewählt: Licht so lassen');
    await open(choice);
    await page.waitForSelector('dialog.uidlg[open] .uidlg-choices', { timeout: T(3000) });
    await page.keyboard.press('Escape');
    assert.strictEqual((await res(9))[8], null, 'Abbrechen');
    // Testzugang autoAnswer
    await page.evaluate(() => { window.ldc.dialogs.autoAnswer = (i) => (i.type === 'prompt' ? 'auto ' + i.defaultValue : true); });
    await open(`d.prompt('Name:', 'X')`);
    assert.strictEqual((await res(10))[9], 'auto X');
  } finally {
    await page.evaluate(() => { window.ldc.dialogs.autoAnswer = null; window.ldc.dialogs.bridge = true; for (const d of window.ldc.dialogs.open) d.close(); });
  }
});

await step('Smart Home: Hinweis auf die Visual-C++-Laufzeit (Windows ohne OpenSSL) nur bei hint „vcruntime“', async () => {
  assert.deepStrictEqual(await page.evaluate(async () => { const m = await import('/app/js/smarthome.js'); return [m.platformHint({ hint: 'vcruntime' }), m.platformHint({ tls: {} }), m.platformHint(null)]; }),
    ['Für Philips Hue fehlt unter Windows die Visual-C++-Laufzeit – Installer erneut ausführen und „Smart Home (Philips Hue)“ ankreuzen.', '', '']);
});

// ---------------------------------------------------------------- Redesign R4: Lieder
/** zwei Lampen mit Helligkeitskanal (Dimmer, sonst Rot) und ihre Adresse – für Szenen, deren Licht sich nicht überschneidet */
const r4Env = () => page.evaluate(async () => {
  const api = window.ldc.api, show = window.ldc.st.show, list = await api.call('fixture.list');
  const out = [];
  for (const f of show.fixtures) {
    const ch = f.channels.findIndex((c) => c.role === 'dimmer') >= 0 ? f.channels.findIndex((c) => c.role === 'dimmer') : f.channels.findIndex((c) => c.role === 'red');
    const fx = list.find((x) => x.id === f.qlcId);
    if (ch >= 0 && fx && !out.some((o) => o.q === f.qlcId)) out.push({ q: f.qlcId, ch, uni: fx.universe, addr: fx.address - 1 + ch, n: fx.channels });
    if (out.length === 2) break;
  }
  return out;
});
/** Ausgabe von QLC+ (universe.values) an der Adresse einer Lampe */
const r4Out = (x) => page.evaluate((u, a) => window.ldc.api.call('universe.values', { universe: u }).then((r) => r.values[a]), x.uni, x.addr);
const r4Wait = (fn, args, ms = 8000) => page.waitForFunction(fn, { timeout: T(ms), polling: 250 }, ...args);
const r4Cleanup = (made) => page.evaluate(async (m) => {
  const api = window.ldc.api;
  await api.call('function.stopAll').catch(() => {});
  const r = await api.call('project.extra.get', { key: 'songs' });
  const mine = (r.value || []).filter((s) => m.songs.includes(s.id));
  const own = mine.flatMap((s) => [s.chaser, s.base, ...s.parts.flatMap((p) => [p.scene, p.coll])]).filter(Number.isInteger);
  await api.call('project.extra.set', { key: 'songs', value: (r.value || []).filter((s) => !m.songs.includes(s.id)) });
  for (const id of [...new Set([...own, ...m.fns])]) await api.call('function.delete', { id }).catch(() => {});
}, made);

await step('Redesign R4: Anspielen oben (Basis / Teil, eine Vorschau), Vorschau folgt der Basis – andere Szene: altes Licht aus, neues an (kein Mischen), auch für einen Teil; Werte anderswo geändert', async () => {
  const [fa, fb] = await r4Env();
  assert.ok(fa && fb, 'zwei Lampen mit Helligkeit');
  const made = { songs: ['r4a'], fns: [] };
  try {
    const ids = await page.evaluate(async (a, b) => {
      const api = window.ldc.api;
      const sa = await api.call('scene.create', { name: 'R4 Basis A', values: [{ fixture: a.q, channel: a.ch, value: 200 }], autoLayouts: false });
      const sb = await api.call('scene.create', { name: 'R4 Basis B', values: [{ fixture: b.q, channel: b.ch, value: 150 }], autoLayouts: false });
      const r = await api.call('project.extra.get', { key: 'songs' });
      await api.call('project.extra.set', { key: 'songs', value: [...(r.value || []), { id: 'r4a', title: 'R4 Anspielen', folder: '', base: sa.id, chaser: null,
        parts: [{ id: 'v', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null },
          { id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: { energy: -3 }, fadeMs: 0, effects: [], scene: null, coll: null }], order: ['v', 'c'] }] });
      return { sa: sa.id, sb: sb.id };
    }, fa, fb);
    made.fns.push(ids.sa, ids.sb);
    const run = (id) => page.evaluate((i) => !!window.ldc.st.running[i], id);
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    await clickRetry('#setupSongs [data-song="r4a"]');
    await page.waitForFunction(() => document.querySelectorAll('#setupSongs .sgtile').length === 2 && document.querySelector('#setupSongs [data-playbase]'), { timeout: T(5000) });
    await r4Wait(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => Number.isInteger(r.value.find((s) => s.id === 'r4a')?.parts[1].scene)), []);
    const partScene = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value.find((s) => s.id === 'r4a').parts[1].scene));
    // Kopf: „▶ Basis anspielen“, „▶ Teil „Strophe“ anspielen“, ■ Stopp (ohne Vorschau aus)
    assert.match(await page.$eval('#setupSongs [data-playpart]', (e) => e.textContent), /Teil „Strophe“ anspielen/);
    assert.ok(await page.$eval('#setupSongs [data-pvoff]', (e) => e.disabled), '■ ohne Vorschau aus');
    await clickNow('#setupSongs [data-playbase]');
    await r4Wait((a, u, ad) => window.ldc.st.running[a] && /R4 Anspielen › Basis/.test(document.querySelector('#setupSongs [data-pvbar]').textContent), [ids.sa]);
    await r4Wait((u, ad) => window.ldc.api.call('universe.values', { universe: u }).then((r) => r.values[ad] === 200), [fa.uni, fa.addr]);
    assert.ok(await page.$eval('#setupSongs [data-playbase]', (e) => e.classList.contains('on') && e.getAttribute('aria-pressed') === 'true'), 'Basis-Knopf zeigt die Vorschau');
    // andere Basis gewählt → A aus, B an, keine Mischung
    await page.select('#setupSongs [data-base]', String(ids.sb));
    await r4Wait((a, b) => !window.ldc.st.running[a] && window.ldc.st.running[b], [ids.sa, ids.sb]);
    await r4Wait((ua, aa, ub, ab) => Promise.all([window.ldc.api.call('universe.values', { universe: ua }), window.ldc.api.call('universe.values', { universe: ub })])
      .then(([x, y]) => x.values[aa] === 0 && y.values[ab] === 150), [fa.uni, fa.addr, fb.uni, fb.addr]);
    assert.match(await page.$eval('#setupSongs [data-pvbar]', (e) => e.textContent), /R4 Anspielen › Basis/, 'Vorschau bleibt die Basis');
    // Teil „Refrain“ oben anspielen → Basis-Vorschau aus, nur der Teil (aus B berechnet, −30 %)
    await clickNow('#setupSongs .sgtile[data-tile="c"]');
    await page.waitForFunction(() => /Teil „Refrain“ anspielen/.test(document.querySelector('#setupSongs [data-playpart]')?.textContent || ''), { timeout: T(3000) });
    await clickNow('#setupSongs [data-playpart]');
    await r4Wait((b, p) => !window.ldc.st.running[b] && window.ldc.st.running[p], [ids.sb, partScene]);
    await r4Wait((ub, ab) => window.ldc.api.call('universe.values', { universe: ub }).then((r) => r.values[ab] === 105), [fb.uni, fb.addr]);
    assert.ok(await page.$eval('#setupSongs .sgtile[data-tile="c"]', (e) => e.classList.contains('pv')), 'Kachel zeigt die Vorschau');
    assert.match(await page.$eval('#setupSongs [data-ptry]', (e) => e.textContent), /Vorschau beenden/, 'unten im Teil derselbe Zustand');
    // Basis zurück auf A, während der Teil läuft → Teil neu berechnet und neu gestartet: B aus, A −30 %
    await page.select('#setupSongs [data-base]', String(ids.sa));
    await r4Wait((ua, aa, ub, ab) => Promise.all([window.ldc.api.call('universe.values', { universe: ua }), window.ldc.api.call('universe.values', { universe: ub })])
      .then(([x, y]) => x.values[aa] === 140 && y.values[ab] === 0), [fa.uni, fa.addr, fb.uni, fb.addr]);
    assert.ok(await run(partScene), 'Teil läuft weiter');
    assert.match(await page.$eval('#setupSongs [data-pvbar]', (e) => e.textContent), /R4 Anspielen › Refrain/);
    // Basis anderswo geändert (anderes Gerät) → Teil folgt sofort
    await page.evaluate((id, a) => window.ldc.api.call('scene.values.set', { id, values: [{ fixture: a.q, channel: a.ch, value: 100 }] }), ids.sa, fa);
    await r4Wait((ua, aa) => window.ldc.api.call('universe.values', { universe: ua }).then((r) => r.values[aa] === 70), [fa.uni, fa.addr]);
    // ■ Stopp oben
    await clickNow('#setupSongs [data-pvoff]');
    await r4Wait((p) => !window.ldc.st.running[p] && document.querySelector('#setupSongs [data-pvbar]').hidden, [partScene]);
    await r4Wait((ua, aa) => window.ldc.api.call('universe.values', { universe: ua }).then((r) => r.values[aa] === 0), [fa.uni, fa.addr]);
  } finally {
    await r4Cleanup(made);
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Redesign R4: Basis direkt im Lied (Karte je Gruppe), geteilte Basis warnt („auch: …“), ⧉ Kopie für dieses Lied (Original bleibt, ↶), Szenen-Editor als Schublade mit „Fertig“', async () => {
  const env = await page.evaluate(async () => {
    const show = window.ldc.st.show, groups = await window.ldc.api.call('group.list');
    for (const f of show.fixtures) {
      const lvl = f.channels.findIndex((c) => c.role === 'dimmer') >= 0 ? f.channels.findIndex((c) => c.role === 'dimmer') : f.channels.findIndex((c) => c.role === 'red');
      if (lvl >= 0 && f.channels.some((c) => c.role === 'red') && groups.some((g) => g.fixtures.includes(f.qlcId))) return { q: f.qlcId, lvl, n: f.channels.length, red: f.channels.findIndex((c) => c.role === 'red') };
    }
    return null;
  });
  assert.ok(env, 'Farb-Lampe in einer Gruppe');
  const made = { songs: ['r4c', 'r4d'], fns: [] };
  const val = (id) => page.evaluate((i, q, ch) => window.ldc.api.call('scene.get', { id: i }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value ?? null), id, env.q, env.lvl);
  const songOf = (id) => page.evaluate((x) => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value.find((s) => s.id === x)), id);
  try {
    const base = await page.evaluate(async (e) => {
      const api = window.ldc.api, values = [];
      for (let ch = 0; ch < e.n; ch++) values.push({ fixture: e.q, channel: ch, value: ch === e.lvl || ch === e.red ? 200 : 0 });
      const sc = await api.call('scene.create', { name: 'R4 Geteilt', values, autoLayouts: false });
      const part = (id) => [{ id: 'v', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null },
        { id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: { energy: -3 }, fadeMs: 0, effects: [], scene: null, coll: null }];
      const r = await api.call('project.extra.get', { key: 'songs' });
      await api.call('project.extra.set', { key: 'songs', value: [...(r.value || []),
        { id: 'r4c', title: 'R4 Eigenes', folder: '', base: sc.id, chaser: null, parts: part(), order: ['v', 'c'] },
        { id: 'r4d', title: 'R4 Nachbar', folder: '', base: sc.id, chaser: null, parts: part(), order: ['v', 'c'] }] });
      return sc.id;
    }, env);
    made.fns.push(base);
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    await clickRetry('#setupSongs [data-song="r4c"]');
    const card = `#setupSongs [data-basecard] [data-bg]`;
    await page.waitForFunction((q) => [...document.querySelectorAll('#setupSongs [data-basecard] [data-bg]')].some((c) => c.dataset.ids.split(',').map(Number).includes(q)), { timeout: T(8000) }, env.q);
    const gsel = await page.evaluate((q) => { const c = [...document.querySelectorAll('#setupSongs [data-basecard] [data-bg]')].find((x) => x.dataset.ids.split(',').map(Number).includes(q)); return `#setupSongs [data-basecard] [data-bg="${c.dataset.bg}"]`; }, env.q);
    assert.ok(card);
    // geteilt: Hinweis mit dem anderen Lied, „von 2 Liedern benutzt“, Karte gesperrt
    assert.match(await page.$eval('#setupSongs [data-bcwarn]', (e) => e.textContent), /R4 Nachbar/);
    assert.match(await page.$eval('#setupSongs [data-baseusers]', (e) => e.textContent), /2/);
    assert.ok(await page.$eval('#setupSongs [data-basecard] .sgbcbody', (e) => e.inert), 'gesperrt bis „Trotzdem hier ändern“');
    await r4Wait(() => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => Number.isInteger(r.value.find((s) => s.id === 'r4c')?.parts[1].scene)), []);
    const partC = (await songOf('r4c')).parts[1].scene;
    // „Trotzdem hier ändern“ → Gruppe dunkler: Basis geändert, Teil neu berechnet (−30 %)
    await clickNow('#setupSongs [data-bcunlock]');
    await page.waitForFunction(() => !document.querySelector('#setupSongs [data-basecard] .sgbcbody').inert, { timeout: T(3000) });
    await setVal(`${gsel} [data-bglvl]`, '128');
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 128), [base, env.q, env.lvl]);
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 90), [partC, env.q, env.lvl]);
    // ⧉ Kopie für dieses Lied: zugeordnet, Ordner des Lieds, Teile aus der Kopie, Nachbar und Original unverändert
    await clickNow('#setupSongs [data-basecopy]');
    await r4Wait((b) => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => { const s = r.value.find((x) => x.id === 'r4c'); return s && s.base !== b && Number.isInteger(s.base); }), [base]);
    const copy = (await songOf('r4c')).base;
    made.fns.push(copy);
    const fn = await page.evaluate((id) => window.ldc.api.call('function.get', { id }), copy);
    assert.strictEqual(fn.name, 'R4 Eigenes – Basis');
    assert.match(fn.path, /Lieder\/R4 Eigenes/);
    assert.strictEqual((await songOf('r4d')).base, base, 'anderes Lied behält das Original');
    await page.waitForFunction(() => !document.querySelector('#setupSongs [data-bcwarn]') && document.querySelector('#setupSongs [data-copynote]')?.textContent.includes('R4 Eigenes – Basis')
      && !document.querySelector('#setupSongs [data-basecard] .sgbcbody').inert, { timeout: T(8000) });
    await page.waitForFunction((g) => !!document.querySelector(`${g} [data-bglvl]`), { timeout: T(5000) }, gsel);
    await setVal(`${gsel} [data-bglvl]`, '60');
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 60), [copy, env.q, env.lvl]);
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 42), [partC, env.q, env.lvl]);
    assert.strictEqual(await val(base), 128, 'Original unverändert');
    // ↶ Rückgängig: wieder das Original, Kopie gelöscht
    await clickNow('#setupSongs [data-copyundo]');
    await r4Wait((b) => window.ldc.api.call('project.extra.get', { key: 'songs' }).then((r) => r.value.find((x) => x.id === 'r4c')?.base === b), [base]);
    await r4Wait((c) => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.id === c)), [copy]);
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 90), [partC, env.q, env.lvl]);
    // Szenen-Editor als Schublade: Teil „Refrain“ gewählt, öffnen, ändern, „Fertig“ → wieder im Lied, Teil weiter gewählt, neu berechnet
    await clickNow('#setupSongs .sgtile[data-tile="c"]');
    await page.waitForFunction(() => document.querySelector('#setupSongs .sgtile[data-tile="c"]')?.classList.contains('on'), { timeout: T(3000) });
    await page.waitForSelector('#setupSongs [data-basedrawer]', { timeout: T(5000) });
    await clickNow('#setupSongs [data-basedrawer]');
    await page.waitForFunction((b) => document.querySelector('.drawer.shown #setupScenes.indrawer') && !document.querySelector('#setupScenes').hidden
      && document.querySelector('#scName')?.value === 'R4 Geteilt' && document.querySelector('#setupScenes .scgrp .grplevel'), { timeout: T(8000) }, base);
    assert.match(await page.$eval('.drawer .drawertitle', (e) => e.textContent), /Basis von „R4 Eigenes“[\s\S]*R4 Nachbar/, 'Titel mit „ändert auch“');
    const box = await page.evaluate(() => { const r = document.querySelector('.drawer .drawerpanel').getBoundingClientRect(); return { w: r.width, vw: innerWidth }; });
    assert.ok(box.w < box.vw && box.w >= box.vw * 0.5, 'PC: Seitenleiste rechts ' + JSON.stringify(box));
    await page.evaluate((q) => {
      const card = [...document.querySelectorAll('#setupScenes .scgrp[data-grp]')].find((c) => c.querySelector(`.scfx[data-fx="${q}"]`)) || document.querySelector('#setupScenes .scgrp[data-grp]');
      const r = card.querySelector('.grplevel'); r.value = '220'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true }));
    }, env.q);
    await clickNow('.drawer [data-drawerdone]');
    await page.waitForFunction(() => !document.querySelector('.drawer') && document.querySelector('#setupScenes').hidden && !document.querySelector('#setupSongs').hidden
      && document.querySelector('#setupSongs [data-title]')?.value === 'R4 Eigenes' && document.querySelector('#setupSongs .sgtile[data-tile="c"]')?.classList.contains('on'), { timeout: T(5000) });
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 220), [base, env.q, env.lvl]);
    await r4Wait((id, q, ch) => window.ldc.api.call('scene.get', { id }).then((s) => s.values.find((v) => v.fixture === q && v.channel === ch)?.value === 154), [partC, env.q, env.lvl]);
    await page.waitForFunction((g) => document.querySelector(`${g} [data-bglvl]`)?.value === '220', { timeout: T(5000) }, gsel);
    // „Mehr“-Abschnitt im Teil: je Gerät gemerkt
    const was = await page.evaluate(() => localStorage.getItem('ldc.more.song.partmore'));
    await page.evaluate(() => { const d = document.querySelector('#setupSongs details[data-more="song.partmore"]'); d.open = !d.open; });
    await page.waitForFunction((w) => localStorage.getItem('ldc.more.song.partmore') !== w, { timeout: T(3000) }, was);
    await page.evaluate((w) => { const d = document.querySelector('#setupSongs details[data-more="song.partmore"]'); d.open = w === '1'; }, was);
    // normale Seite Einrichten › Szenen geht weiter
    await subnav('scenes');
    await page.waitForFunction(() => !document.querySelector('#setupScenes').hidden && document.querySelector('#scList button[data-id]') && !document.querySelector('#setupScenes').classList.contains('indrawer'), { timeout: T(5000) });
  } finally {
    await r4Cleanup(made);
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Schublade: „Im Raum auswählen“ im Szenen-Editor über dem Lied – Raumbild und Leiste in der Schublade, Lampe antippen und färben, „Fertig“ → alles wieder an seinem Platz (PC und Handy mit Touch)', async () => {
  const env = await page.evaluate(() => {
    const f = window.ldc.st.show.fixtures.find((x) => x.channels.some((c) => c.role === 'blue') && x.channels.some((c) => c.role === 'green'));
    return f ? { q: f.qlcId, n: f.channels.length } : null;
  });
  assert.ok(env, 'Farb-Lampe');
  const made = { songs: ['r4dz'], fns: [] };
  let scId = null;
  const ready = () => page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading, { timeout: T(15000) });
  const homeOk = () => page.evaluate(() => {
    const h = document.querySelector('#stageHome'), box = document.querySelector('#stageBox'), bar = document.querySelector('#lsBar');
    return !document.querySelector('.drawer') && h.parentElement === document.querySelector('main > .left') && box.parentElement === h
      && bar.parentElement === document.querySelector('main > .left') && bar.hidden && !document.body.classList.contains('lampselecting')
      && !document.body.classList.contains('lampselect-drawer') && !window.ldc.stage.selectMode && document.querySelectorAll('#stageBox').length === 1 && document.querySelectorAll('#lsBar').length === 1;
  });
  /** eine Farb-Lampe, die im Grundriss frei liegt (nicht unter den Chips) */
  const findFree = () => page.evaluate(() => {
    const s = window.ldc.stage, cr = s.canvas.getBoundingClientRect();
    const rgb = new Set(window.ldc.st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'blue')).map((f) => f.id));
    const free = s.hits.filter((h) => rgb.has(h.id) && s.hits.every((o) => o === h || Math.hypot(o.x - h.x, o.y - h.y) > 26))
      .map((h) => ({ id: h.id, qid: window.ldc.st.show.fixtures.find((f) => f.id === h.id).qlcId, ...s.screenOf(h.id) }))
      .filter((p) => p.x > cr.left + 20 && p.x < cr.right - 20 && p.y > cr.top + 20 && p.y < cr.bottom - 50);
    return free[0] || null;
  });
  const flow = async (touch, shotName) => {
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    await clickRetry('#setupSongs [data-song="r4dz"]');
    await page.waitForSelector('#setupSongs [data-basedrawer]', { timeout: T(8000) });
    await clickNow('#setupSongs [data-basedrawer]');
    await page.waitForFunction(() => document.querySelector('.drawer.shown #setupScenes.indrawer') && document.querySelector('#scName')?.value === 'R4 Raumwahl'
      && document.querySelector('.drawer #scRoomPick'), { timeout: T(8000) });
    if (!(await page.$eval('#scRoomPick', (b) => b.classList.contains('on')))) await clickNow('#scRoomPick');
    // Raumbild oben in der Schublade, Leiste unten in der Schublade (nicht dahinter)
    await page.waitForFunction(() => document.querySelector('.drawer [data-drawerstage] #stageBox:not([hidden])') && document.querySelector('.drawer [data-drawerfoot] #lsBar:not([hidden])')
      && window.ldc.stage.selectMode && document.querySelector('#stageBox').getBoundingClientRect().height > 120, { timeout: T(3000) });
    const geo = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect(), p = r('.drawer .drawerpanel'), b = r('#stageBox'), bar = r('#lsBar'), body = r('.drawer .drawerbody');
      return { inPanel: b.left >= p.left - 1 && b.right <= p.right + 1 && bar.left >= p.left - 1 && bar.bottom <= p.bottom + 1, barBelow: bar.top >= body.bottom - 1, stageAbove: b.bottom <= body.top + 1, h: b.height, vh: innerHeight };
    });
    assert.ok(geo.inPanel && geo.barBelow && geo.stageAbove, 'Raumbild oben, Leiste unten in der Schublade ' + JSON.stringify(geo));
    if (page.viewport().width <= 640) await page.waitForFunction(() => window.ldc.stage.mode === 'plan', { timeout: T(2000) });   // Handy: Grundriss
    else { await clickNow('#lsChips [data-lsview="plan"]'); await page.waitForFunction(() => window.ldc.stage.mode === 'plan', { timeout: T(2000) }); }
    await sleep(300);
    let p = await findFree();
    for (let i = 0; i < 4 && !p; i++) { const c = await page.evaluate(() => { const r = window.ldc.stage.canvas.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await page.mouse.move(c.x, c.y); await page.mouse.wheel({ deltaY: -250 }); await sleep(300); p = await findFree(); }
    assert.ok(p, 'frei liegende Farb-Lampe im Grundriss');
    await page.evaluate(() => window.ldc.lampSelect.clear());   // Auswahl bleibt über Ein-/Ausschalten erhalten – hier frisch anfangen
    if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
    await page.waitForFunction((id) => window.ldc.lampSelect.has(id) && window.ldc.lampSelect.ids.size === 1, { timeout: T(3000) }, p.id);
    await setVal('#lsColor', '#00ff00');
    await page.waitForFunction(async (q, id) => {
      const v = await window.ldc.api.call('scene.get', { id });
      const f = window.ldc.st.show.fixtures.find((x) => x.qlcId === q), ch = (role) => f.channels.findIndex((c) => c.role === role);
      const val = (role) => v.values.find((x) => x.fixture === q && x.channel === ch(role))?.value;
      return val('green') > 0 && !val('red');
    }, { timeout: T(6000), polling: 300 }, p.qid, scId);
    if (shotName) await page.screenshot({ path: shotName });
    await clickNow('.drawer [data-drawerdone]');
    await page.waitForFunction(() => !document.querySelector('.drawer') && !document.querySelector('#setupSongs').hidden, { timeout: T(5000) });
    if (!await homeOk()) await page.waitForFunction(() => true).then(() => sleep(1000));
    assert.ok(await homeOk(), 'Raumbild und Leiste wieder an ihrem Platz, Auswahl aus: ' + await page.evaluate(() => JSON.stringify({ h: document.querySelector('#stageHome')?.parentElement?.className,
      bar: document.querySelector('#lsBar')?.parentElement?.className, barHidden: document.querySelector('#lsBar')?.hidden, body: document.body.className, sel: window.ldc.stage.selectMode })));
    return p;
  };
  try {
    const sc = await page.evaluate(async (e) => {
      const api = window.ldc.api;
      const s = await api.call('scene.create', { name: 'R4 Raumwahl', values: [{ fixture: e.q, channel: 0, value: 0 }], autoLayouts: false });
      const r = await api.call('project.extra.get', { key: 'songs' });
      await api.call('project.extra.set', { key: 'songs', value: [...(r.value || []), { id: 'r4dz', title: 'R4 Raumwahl', folder: '', base: s.id, chaser: null,
        parts: [{ id: 'v', kind: 'verse', name: 'Strophe', color: '#3b7bd8', changes: {}, fadeMs: 0, effects: [], scene: null, coll: null }], order: ['v'] }] });
      return s.id;
    }, env);
    made.fns.push(sc); scId = sc;
    const hBefore = await page.evaluate(() => document.querySelector('#stageBox').style.height);
    await flow(false, process.env.LDC_DZ_SHOTS ? '/tmp/dz-1280x800.png' : null);
    assert.strictEqual(await page.evaluate(() => document.querySelector('#stageBox').style.height), hBefore, 'Höhe wie vorher');
    // erneut öffnen (Auswahl ist noch eingeschaltet → Raumbild gleich in der Schublade), dann ausschalten: Raumbild zurück, Schublade bleibt
    await clickNow('#setupSongs [data-basedrawer]');
    await page.waitForFunction(() => document.querySelector('.drawer [data-drawerstage] #stageBox:not([hidden])') && document.querySelector('.drawer [data-drawerfoot] #lsBar'), { timeout: T(8000) });
    await clickNow('#scRoomPick');
    await page.waitForFunction(() => document.querySelector('.drawer.shown') && !document.querySelector('.drawer [data-drawerstage] #stageBox') && !document.querySelector('.drawer #lsBar')
      && document.querySelector('#stageBox').parentElement.id === 'stageHome' && document.querySelector('#stageHome').parentElement === document.querySelector('main > .left'), { timeout: T(3000) });
    await clickNow('.drawer [data-drawerdone]');
    await page.waitForFunction(() => !document.querySelector('.drawer'), { timeout: T(5000) });
    // Handy (390×844, Touch): Schublade von unten, Raumbild oben im Grundriss, Antippen wählt
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await ready();
    await flow(true, process.env.LDC_DZ_SHOTS ? '/tmp/dz-390x844.png' : null);
    // LDC_DZ_SHOTS=1: Bilder für die Geräteprüfung auch von Tablet hochkant und PC breit
    for (const [w, h, touch] of process.env.LDC_DZ_SHOTS ? [[820, 1180, true], [1340, 800, false]] : []) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
      await ready();
      await flow(touch, `/tmp/dz-${w}x${h}.png`);
    }
  } finally {
    await page.evaluate(() => localStorage.removeItem('ldc.roomPick'));
    if (page.viewport().width !== 1280) { await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 }); await ready(); }
    else if (await page.$('#scRoomPick.on')) await clickNow('#scRoomPick').catch(() => {});
    await r4Cleanup(made);
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Einrichten › Gerätetypen: eigenen Typ umbenennen (Lampen ziehen mit, Geräte-Liste zeigt den neuen Namen), Konflikt → zusammenführen', async () => {
  const qxf = (manu, model) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Creator><Name>LightDeck Console</Name><Version>1</Version><Author>Test</Author></Creator>
 <Manufacturer>${manu}</Manufacturer><Model>${model}</Model><Type>Color Changer</Type>
 <Channel Name="Warmweiß" Preset="IntensityAmber"/><Channel Name="Kaltweiß" Preset="IntensityWhite"/>
 <Mode Name="2 Kanal"><Channel Number="0">Warmweiß</Channel><Channel Number="1">Kaltweiß</Channel></Mode>
</FixtureDefinition>
`;
  const made = { fx: null };
  try {
    await page.evaluate(async (a, b) => {
      await window.ldc.api.call('library.definition.store', { filename: 'Webtest-BiColor.qxf', xml: a });
      await window.ldc.api.call('library.definition.store', { filename: 'Webtest-Ziel.qxf', xml: b });
    }, qxf('Webtest Thomann', 'Bi-Color PAR'), qxf('Webtest Eurolite', 'Ziel COB'));
    made.fx = await page.evaluate(() => window.ldc.api.call('fixture.add', { manufacturer: 'Webtest Thomann', model: 'Bi-Color PAR', mode: '2 Kanal', name: 'Umbenennen-Test', universe: 1, address: 505 }).then((r) => r.fixtures[0].id));
    await page.click('#areas button[data-area="setup"]');
    await subnav('types');
    await openDevType('Bi-Color PAR', 'Bi-Color PAR', '^Bi-Color PAR$');
    await page.waitForSelector('#setupTypes [data-rename]', { timeout: T(5000) });
    await clickNow('#setupTypes [data-rename]');
    await page.waitForSelector('#dlgRenDef[open] [data-rmodel]', { timeout: T(3000) });
    assert.ok(await page.$eval('#dlgRenDef [data-rprojects]', (e) => e.checked), 'andere Projekte: Vorgabe an');
    await setVal('#dlgRenDef [data-rmanu]', 'Webtest Eurolite');
    await setVal('#dlgRenDef [data-rmodel]', 'LED Theatre COB 200');
    await clickNow('#dlgRenDef [data-rgo]');
    await page.waitForFunction(() => /Umbenannt in „Webtest Eurolite LED Theatre COB 200“[\s\S]*1 Lampe der Show umgestellt/.test(document.querySelector('#dlgRenDef [data-rmsg]')?.textContent || ''), { timeout: T(8000) });
    await page.waitForFunction(() => document.querySelector('#setupTypes .dthead h3')?.textContent === 'LED Theatre COB 200', { timeout: T(8000) });
    const f = await page.evaluate((id) => window.ldc.api.call('fixture.list').then((l) => l.find((x) => x.id === id)), made.fx);
    assert.deepStrictEqual([f.manufacturer, f.model, f.mode, f.address], ['Webtest Eurolite', 'LED Theatre COB 200', '2 Kanal', 505]);
    await clickNow('#dlgRenDef [data-rclose]');
    await page.waitForFunction(() => !document.querySelector('#dlgRenDef').open, { timeout: T(3000) });
    // Geräte-Liste zeigt den neuen Typ
    await subnav('patch');
    await page.waitForFunction((id) => /Webtest Eurolite LED Theatre COB 200/.test(document.querySelector(`#fxRows tr[data-id="${id}"] .dev`)?.textContent || ''), { timeout: T(8000) }, made.fx);
    // Konflikt: Name gibt es schon → zusammenführen
    await subnav('types');
    await page.waitForSelector('#setupTypes [data-rename]', { timeout: T(5000) });
    await clickNow('#setupTypes [data-rename]');
    await page.waitForSelector('#dlgRenDef[open] [data-rmodel]', { timeout: T(3000) });
    await setVal('#dlgRenDef [data-rmodel]', 'Ziel COB');
    await clickNow('#dlgRenDef [data-rgo]');
    await page.waitForSelector('#dlgRenDef [data-rconflict]:not([hidden]) [data-rmerge]', { timeout: T(8000) });
    assert.match(await page.$eval('#dlgRenDef [data-rconflict]', (e) => e.textContent), /„Webtest Eurolite Ziel COB“ gibt es schon/);
    await clickNow('#dlgRenDef [data-rmerge]');
    await page.waitForFunction(() => /Lampen auf „Webtest Eurolite Ziel COB“ umgestellt/.test(document.querySelector('#dlgRenDef [data-rmsg]')?.textContent || ''), { timeout: T(8000) });
    assert.strictEqual(await page.evaluate((id) => window.ldc.api.call('fixture.list').then((l) => l.find((x) => x.id === id).model), made.fx), 'Ziel COB');
    assert.ok(await page.evaluate(() => window.ldc.api.call('library.definition.get', { manufacturer: 'Webtest Eurolite', model: 'LED Theatre COB 200' }).then(() => false).catch((e) => e.code === 'notfound')), 'alter Typ entfernt');
    await clickNow('#dlgRenDef [data-rclose]');
  } finally {
    await page.evaluate(async (id) => {
      const api = window.ldc.api;
      if (id != null) await api.call('fixture.remove', { id }).catch(() => {});
      for (const [m, mo] of [['Webtest Thomann', 'Bi-Color PAR'], ['Webtest Eurolite', 'LED Theatre COB 200'], ['Webtest Eurolite', 'Ziel COB']])
        await api.call('library.definition.delete', { manufacturer: m, model: mo }).catch(() => {});
      document.querySelector('#dlgRenDef')?.close();
    }, made.fx).catch(() => {});
    await page.click('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Redesign R5: Seitenkopf mit ⋯ rechts oben, ⓘ-Erklärung mit Hilfe-Link, leere Zustände mit Anleitung (Zeitpläne, Beispiel laden), Effekt/Szene aus dem Ablauf-Schritt als Schublade', async () => {
  await page.click('#areas button[data-area="setup"]');
  /** ⋯ sitzt rechts in seiner Zeile (Seitenkopf bzw. Editor-Kopf) */
  const moreRight = (box, head) => page.evaluate((b, h) => {
    const row = document.querySelector(`${b} .${h}`); const m = row?.querySelector(':scope > .ovf.pgmore');
    if (!row || !m || m.offsetParent === null) return 'fehlt';
    const r = row.getBoundingClientRect(), mr = m.getBoundingClientRect();
    return Math.abs(r.right - mr.right) <= 6 && mr.top - r.top < 50 ? 'ok' : `daneben (${Math.round(r.right - mr.right)} px, ${Math.round(mr.top - r.top)} px)`;
  }, box, head);
  for (const [sub, box] of [['scenes', '#setupScenes'], ['chaser', '#setupChaser'], ['show', '#setupShow'], ['script', '#setupScript'], ['patch', '#setupPatch']]) {
    await subnav(sub);
    await page.waitForFunction((b) => document.querySelector(`${b} .pghead .ovf.pgmore`)?.offsetParent, { timeout: T(5000) }, box);
    assert.strictEqual(await moreRight(box, 'pghead'), 'ok', `⋯ im Seitenkopf ${sub}`);
  }
  // Szenen-Editor: Name · ▶ Anspielen (Hauptknopf) · ⋯ rechts oben; Seltenes (Duplizieren, Löschen …) liegt im ⋯
  await subnav('scenes');
  await clickRetry('#scList button[data-id]');
  await page.waitForSelector('#scEdit .edhead #scName', { timeout: T(5000) });
  assert.strictEqual(await moreRight('#scEdit', 'edhead'), 'ok', '⋯ im Szenen-Editor');
  assert.ok(await page.$eval('#scPlay', (b) => b.classList.contains('primary') && b.closest('.edhead') !== null), '▶ Anspielen ist der Hauptknopf im Kopf');
  for (const id of ['scDup', 'scDel', 'scCmp', 'scCapture']) assert.ok(await page.$eval('#' + id, (b) => !!b.closest('.ovfmenu')), id + ' im ⋯');
  // ⓘ antippen: Erklärung am Knopf, „In der Hilfe lesen“ öffnet die Hilfe mit dem Thema
  await page.$eval('#setupScenes .pghead .itip', (b) => b.scrollIntoView({ block: 'center' })); await sleep(300);
  await page.click('#setupScenes .pghead .itip');
  await page.waitForSelector('.itippop', { timeout: T(3000) });
  assert.match(await page.$eval('.itippop', (e) => e.textContent), /Licht-Zustand/);
  await page.click('.itippop [data-help-topic]');
  await page.waitForFunction(() => document.querySelector('#dlgHelp').open && document.querySelector('#hlSearch').value === 'Szenen', { timeout: T(5000) });
  assert.strictEqual(await page.$('.itippop'), null, 'Erklärung geht zu');
  await page.click('#dlgHelp button[value="ok"]');
  // leerer Zustand: Zeitpläne ohne Einträge → Karte mit Anleitung; „Beispiel laden“ legt zwei an
  const saved = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'schedules' }).then((r) => r.value ?? null));
  try {
    await page.evaluate(() => window.ldc.api.call('project.extra.set', { key: 'schedules', value: [] }));
    await subnav('sched');
    await page.waitForSelector('#setupSched [data-emptycard] button.primary', { timeout: T(5000) });
    assert.ok(await page.$eval('#setupSched .sched', (t) => t.hidden), 'leere Tabelle versteckt');
    assert.ok(await page.$('#setupSched [data-emptycard] [data-help-topic]'), 'Link in die Hilfe');
    await page.click('#setupSched [data-emptycard] [data-example]');
    await page.waitForFunction(() => document.querySelectorAll('#setupSched tr[data-i]').length === 2 && !document.querySelector('#setupSched [data-emptycard]'), { timeout: T(5000) });
    await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'schedules' }).then((r) => (r.value || []).length === 2), { timeout: T(5000), polling: 300 });
  } finally {
    await page.evaluate((v) => window.ldc.api.call('project.extra.set', { key: 'schedules', value: v ?? [] }), saved);
  }
  // leerer Zustand mit Knopf, der den Knopf der Seite auslöst (gleicher Weg): Audio & Video ohne Dateien bzw. eine Liste mit Einträgen
  await subnav('media');
  await page.waitForFunction(() => document.querySelector('#setupMedia [data-rows] tr'), { timeout: T(5000) });
  if (await page.$('#setupMedia [data-emptycard]')) assert.ok(await page.$('#setupMedia [data-emptycard] [data-proxy="#setupMedia [data-file]"]'), 'Hochladen aus der Karte');
  // Ablauf-Schritt: ✎ öffnet die Szene als Schublade über dem Ablauf, „Fertig“ führt zurück
  await subnav('chaser');
  await page.waitForFunction(() => document.querySelector('#setupChaser [data-rows] tr[data-i] [data-drawersel]'), { timeout: T(8000) });
  await clickNow('#setupChaser [data-rows] tr[data-i] [data-drawersel]');
  await page.waitForFunction(() => document.querySelector('.drawer.shown .drawerbody > .indrawer'), { timeout: T(5000) });
  assert.ok(await page.evaluate(() => ['setupScenes', 'setupMatrix', 'setupEfx', 'setupColl'].includes(document.querySelector('.drawer .indrawer').id)), 'Editor in der Schublade');
  await clickNow('.drawer [data-drawerdone]');
  await page.waitForFunction(() => !document.querySelector('.drawer') && !document.querySelector('#setupChaser').hidden && document.querySelector('#setupScenes').parentElement.id === 'areaSetup', { timeout: T(5000) });
  await page.click('#areas button[data-area="play"]');
});

await step('Gemeinsame Fader: gleicher Kanäle-Fader auf zwei Layouts = ein Regler (zweites Gerät, Neuladen); andere Einstellungen → „gesteuert durch“, übernehmen, Freigeben lässt die anderen; Helligkeits-Fader doppelt', async () => {
  const env = await page.evaluate(async () => {
    const a = window.ldc.api, fx = window.ldc.st.show.fixtures.filter((f) => f.universe === 1 && f.channels.length).slice(0, 2);
    const ga = await a.call('chgroup.create', { name: 'Teilen-A', channels: [{ fixture: fx[0].qlcId, channel: 0 }] });
    const gb = await a.call('chgroup.create', { name: 'Teilen-B', channels: [{ fixture: fx[0].qlcId, channel: 0 }, { fixture: fx[1].qlcId, channel: 0 }] });
    const cf = (id, g, extra = {}) => ({ id, type: 'fader', kind: 'channels', chgroup: g, min: 0, max: 255, invert: false, release0: true, fn: '', fixtures: [], groups: [], label: '', color: '', size: 't', ...extra });
    const lv = (id) => ({ id, type: 'fader', kind: 'level', fn: '', fixtures: [fx[0].id], groups: [], label: 'Hell-' + id, color: '', size: 't' });
    const r = await a.call('project.extra.get', { key: 'layouts' });
    const ls = [{ id: 'lyShA', name: 'Abend', pages: [{ id: 'pShA', name: 'S', items: [cf('shA', ga.id), lv('shL1')] }] },
      { id: 'lyShB', name: 'Morgen', pages: [{ id: 'pShB', name: 'S', items: [cf('shB', ga.id), cf('shC', gb.id, { max: 200, label: 'Wand' }), lv('shL2')] }] }];
    await a.call('project.extra.set', { key: 'layouts', value: [...(r.value || []).filter((l) => !['lyShA', 'lyShB'].includes(l.id)), ...ls] });
    return { ga: ga.id, gb: gb.id, addr: fx.map((f) => f.address), lvKey: 'lv:f.' + String(fx[0].id).replace(/[^A-Za-z0-9_-]/g, '') };
  });
  const keyA = `cf:${env.ga}:0-255`, keyC = `cf:${env.gb}:0-200`;
  let p2 = null;
  const outs = (p) => p.evaluate((as) => window.ldc.api.call('universe.values', { universe: 1 }).then((r) => as.map((x) => r.values[x - 1])), env.addr);
  const waitOut = async (ok, what) => { const t0 = Date.now(); for (;;) { const v = await outs(page); if (ok(v)) return v; if (Date.now() - t0 > T(6000)) assert.fail(what + ': ' + JSON.stringify(v)); await sleep(250); } };
  const at = async (p, id, k) => {   // auf den Fader tippen: Stellung k (0–1)
    await p.$eval(`.pad.lfader[data-item="${id}"]`, (e) => e.scrollIntoView({ block: 'center' })); await sleep(200);
    const tr = await (await p.$(`.pad.lfader[data-item="${id}"] .track`)).boundingBox();
    await p.mouse.click(tr.x + tr.width / 2, tr.y + tr.height * (1 - k));
  };
  const val = (p, id) => p.$eval(`.pad.lfader[data-item="${id}"] .val`, (e) => e.textContent);
  const hint = (p, id) => p.$eval(`.pad.lfader[data-item="${id}"]`, (e) => ({ ctl: e.classList.contains('ctl'), ghost: e.classList.contains('ghosted'), text: e.querySelector('.hint').textContent }));
  const show = async (p, ly) => {
    await p.waitForFunction((l) => window.ldc?.st.layouts?.some((x) => x.id === l) && window.ldc.st.chgroups?.some((g) => g.name === 'Teilen-B'), { timeout: T(10000), polling: 250 }, ly)
      .catch(async (e) => { console.log('    show', ly, await p.evaluate(() => JSON.stringify({ l: window.ldc?.st.layouts?.map((x) => x.id), c: window.ldc?.st.chgroups?.map((g) => g.name), r: window.ldc?.api.role }))); throw e; });
    await p.select('#layoutSel', ly);
    await p.waitForSelector(`.pad.lfader[data-item="${ly === 'lyShA' ? 'shA' : 'shB'}"]:not(.missing)`, { timeout: T(5000), polling: 250 });
  };
  try {
    await page.click('#areas button[data-area="play"]');
    await show(page, 'lyShA');
    // 1. Fader A (Layout Abend) auf ~55 %: Licht folgt, Stellung gemeinsam gespeichert
    await at(page, 'shA', 0.55);
    await page.waitForFunction((k) => window.ldc.api.call('project.extra.get', { key: 'layoutLive' }).then((r) => r.value?.[k] > 100), { timeout: T(5000), polling: 300 }, keyA);
    const v1 = await page.evaluate((k) => window.ldc.api.call('project.extra.get', { key: 'layoutLive' }).then((r) => r.value[k]), keyA);
    await waitOut((o) => o[0] === v1, 'Licht folgt Fader A');
    const pct = await val(page, 'shA');
    assert.strictEqual(pct, Math.round(v1 / 2.55) + '%');
    // 2. zweites Gerät, anderes Layout: der gleiche Fader steht gleich
    p2 = await browser.newPage();
    await p2.setViewport({ width: 1280, height: 800 });
    await p2.goto(BASE + '/app/');
    await p2.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000), polling: 250 });
    await p2.evaluate(() => document.querySelector('#areas button[data-area="play"]').click());
    await show(p2, 'lyShB');
    await p2.waitForFunction((v) => document.querySelector('.pad.lfader[data-item="shB"] .val')?.textContent === v, { timeout: T(5000), polling: 250 }, pct);
    // live: Gerät 2 bewegt B → Gerät 1 zeigt A gleich (gemeinsamer Wert)
    await at(p2, 'shB', 0.3);
    const pct2 = await p2.waitForFunction((v) => { const x = document.querySelector('.pad.lfader[data-item="shB"] .val')?.textContent; return x !== v && x; }, { timeout: T(5000), polling: 250 }, pct).then((h) => h.jsonValue());
    await sleep(1200);   // Festhalten beim Schieben vorbei: angezeigt wird der gemeinsame Wert
    assert.strictEqual(await val(p2, 'shB'), pct2);
    await page.waitForFunction((v) => document.querySelector('.pad.lfader[data-item="shA"] .val')?.textContent === v, { timeout: T(5000), polling: 250 }, pct2);
    // 3. Neuladen behält die Stellung
    await page.reload();   // (Gerät 2 liegt vorn – im Hintergrund-Tab läuft requestAnimationFrame nicht: daher polling)
    await page.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000), polling: 250 });
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click());
    await show(page, 'lyShA');
    await page.waitForFunction((v) => document.querySelector('.pad.lfader[data-item="shA"] .val')?.textContent === v, { timeout: T(5000), polling: 250 }, pct2);
    // 4. anderer Fader (andere Einstellungen, überlappende Kanäle) auf Gerät 2: zuletzt bewegt gilt, A zeigt den Hinweis mit Layout
    await at(p2, 'shC', 0.8);
    const vC = await p2.evaluate(() => Math.round(0.8 * 200));
    const oC = await waitOut((o) => Math.abs(o[0] - vC) <= 4 && o[0] === o[1], 'Fader „Wand“ steuert beide Lampen');
    await page.waitForFunction(() => document.querySelector('.pad.lfader[data-item="shA"]')?.classList.contains('ctl'), { timeout: T(5000), polling: 250 });
    let h = await hint(page, 'shA');
    assert.strictEqual(h.text, 'gesteuert durch: ‚Wand‘ (Layout Morgen)');
    assert.ok(h.ghost, 'tatsächliche Ausgabe gestrichelt');
    assert.strictEqual(await val(page, 'shA'), pct2, 'eigene Stellung bleibt');
    // 5. übernehmen: A bewegen → A gilt wieder, „Wand“ zeigt den Hinweis
    const liveA = () => page.evaluate((k) => window.ldc.api.call('project.extra.get', { key: 'layoutLive' }).then((r) => r.value?.[k] ?? null), keyA);
    const prevA = await liveA();
    await at(page, 'shA', 0.45);
    // Stellung erst lesen, wenn der Server sie hat und sie sich nicht mehr ändert (Fader sendet gedrosselt; unter Last kam der Wert
    // 400 ms nach dem Tippen noch nicht an – dann wurde auf den alten Wert gewartet)
    let v2 = null;
    for (let t0 = Date.now(), last = null; ; await sleep(300)) {
      const v = await liveA();
      if (v !== null && v !== prevA && v === last) { v2 = v; break; }
      last = v;
      if (Date.now() - t0 > T(6000)) assert.fail('Fader A nach dem Übernehmen nicht beim Server: ' + v);
    }
    // und das Gerät selbst zeigt denselben Wert (früher las der Test nur diesen – er wurde aber gelegentlich vom Neuladen der Stellungen
    // eines anderen Geräts mit dem älteren Server-Stand überschrieben, live.js liveOwn)
    await page.waitForFunction((k, v) => window.ldc.st.layoutLive[k] === v, { timeout: T(5000), polling: 200 }, keyA, v2);
    await waitOut((o) => o[0] === v2 && o[1] === oC[1], 'A übernimmt seine Kanäle, die andere Lampe bleibt bei „Wand“');
    await page.waitForFunction(() => !document.querySelector('.pad.lfader[data-item="shA"]').classList.contains('ctl'), { timeout: T(5000), polling: 250 });
    await p2.waitForFunction(() => /gesteuert durch: ‚Teilen-A‘/.test(document.querySelector('.pad.lfader[data-item="shC"] .hint')?.textContent || ''), { timeout: T(5000), polling: 250 });
    await p2.waitForFunction(() => !document.querySelector('.pad.lfader[data-item="shB"]').classList.contains('ctl'), { timeout: T(5000), polling: 250 });
    // 6. A ganz unten freigeben: nur die eigenen Kanäle – „Wand“ hält die Lampe weiter
    await at(page, 'shA', -0.05);
    await page.waitForFunction((k) => window.ldc.api.call('engine.get').then((e) => !e.overrides.includes(k)), { timeout: T(5000), polling: 300 }, keyA);
    await waitOut((o) => o[0] === oC[0] && o[1] === oC[1], 'nach dem Freigeben gilt wieder „Wand“');
    assert.ok(await page.evaluate((k) => window.ldc.api.call('engine.get').then((e) => e.overrides.includes(k)), keyC), '„Wand“ bleibt aktiv');
    await p2.waitForFunction(() => !document.querySelector('.pad.lfader[data-item="shC"]').classList.contains('ctl'), { timeout: T(5000), polling: 250 });
    // 7. Helligkeits-Fader mit gleichem Ziel auf beiden Layouts: gleicher Wert auf beiden Geräten
    await at(page, 'shL1', 0.6);
    const lp = await page.waitForFunction(() => { const t = document.querySelector('.pad.lfader[data-item="shL1"] .val')?.textContent; return t !== '0%' && t; }, { timeout: T(5000), polling: 250 }).then((x) => x.jsonValue());
    await p2.waitForFunction((v) => document.querySelector('.pad.lfader[data-item="shL2"] .val')?.textContent === v, { timeout: T(5000), polling: 250 }, lp);
  } finally {
    await page.evaluate(async (e, ks) => {
      const a = window.ldc.api;
      for (const k of ks) await a.call('engine.override.clear', { key: k }).catch(() => {});
      await a.call('engine.level.set', { key: e.lvKey, fixtures: [], value: 0 }).catch(() => {});
      for (const k of ks) await a.call('project.live.set', { item: k, value: null }).catch(() => {});
      const r = await a.call('project.extra.get', { key: 'layouts' });
      await a.call('project.extra.set', { key: 'layouts', value: r.value.filter((l) => !['lyShA', 'lyShB'].includes(l.id)) });
      await a.call('chgroup.delete', { id: e.ga }).catch(() => {}); await a.call('chgroup.delete', { id: e.gb }).catch(() => {});
    }, env, [keyA, keyC]).catch(() => {});
    if (p2) await p2.close().catch(() => {});
    await page.select('#layoutSel', 'auto').catch(() => {});
  }
});

await step('Zustands-Rahmen: Übersteuerung an Lampe/Raumbild („gesteuert durch“), Blackout-/Vorrang-Rand, Blind-Leiste mit Vorher/Nachher, gelber Punkt, Probleme, Ablauf (nächster Schritt, Einblenden)', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  try {
    await api('function.stopAll'); await api('engine.releaseAll');
    // 1. Übersteuerung: Rahmen an der Lampen-Kachel (Live) und im Raumbild, Hinweis beim Darüberfahren; nach dem Freigeben weg
    await clickNow('#areas button[data-area="live"]');
    await page.waitForFunction(() => document.querySelectorAll('#lampList .lamp').length > 0 && !document.querySelector('#lampList .lamp.sf-ovr'), { timeout: T(5000) });
    const fx = await page.evaluate(() => window.ldc.st.show.fixtures[0]);
    await api('engine.override.set', { key: 'quick-all', values: [{ fixture: fx.qlcId, channel: 0, value: 255 }] });
    await page.waitForFunction((id) => { const l = document.querySelector(`#lampList .lamp[data-fid="${id}"]`); return l?.classList.contains('sf-ovr') && /gesteuert durch: Schnellzugriff/.test(l.textContent); }, { timeout: T(5000) }, fx.id);
    assert.ok(await page.evaluate((id) => window.ldc.frames.marks().some((m) => m.id === id && m.color && !m.dash), fx.id), 'Rahmen im Raumbild');
    // Vorrang: roter, gestrichelter Rand und Leiste (antippen → Live)
    await page.waitForFunction(() => document.body.classList.contains('sf-vorrang') && document.querySelector('[data-sfband="vorrang"]'), { timeout: T(3000) });
    // Hinweis im Raumbild (Maus über der Lampe)
    const pt = await page.waitForFunction((id) => window.ldc.stage.screenOf(id), { timeout: T(5000) }, fx.id).then((h) => h.jsonValue());
    await page.mouse.move(pt.x, pt.y);
    await page.waitForFunction(() => { const t = document.querySelector('.sftip'); return t && !t.hidden && /gesteuert durch/.test(t.textContent); }, { timeout: T(3000) });
    await page.mouse.move(5, 5);
    await api('engine.override.clear', { key: 'quick-all' });
    // Ein Fader (Kanalgruppe) regelt ganz normal: Rahmen an der Lampe, aber kein Vorrang-Rand
    await page.waitForFunction(() => !document.body.classList.contains('sf-vorrang'), { timeout: T(5000) });
    await api('engine.override.set', { key: 'cf:test:0-255', values: [{ fixture: fx.qlcId, channel: 0, value: 200 }] });
    await page.waitForFunction((id) => document.querySelector(`#lampList .lamp[data-fid="${id}"]`)?.classList.contains('sf-ovr'), { timeout: T(5000) }, fx.id);
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('sf-vorrang') || !!document.querySelector('[data-sfband="vorrang"]'))), 'Fader ist kein Vorrang');
    await api('engine.override.clear', { key: 'cf:test:0-255' });
    await page.waitForFunction((id) => !document.querySelector(`#lampList .lamp[data-fid="${id}"]`)?.classList.contains('sf-ovr') && !document.body.classList.contains('sf-vorrang')
      && !window.ldc.frames.marks().some((m) => m.id === id && !m.dash && !m.glow), { timeout: T(5000) }, fx.id);
    // 💡 Blinken: Rahmen in Warnfarbe, solange es blinkt
    await api('fixture.identify', { id: fx.qlcId });
    await page.waitForFunction((id) => /💡/.test(document.querySelector(`#lampList .lamp[data-fid="${id}"] .sfctl`)?.textContent || ''), { timeout: T(3000) }, fx.id);
    // 10. Probleme: ohne Ausgang (Test-Pult) rot gestrichelt mit kurzem Hinweis; „ausblenden“ im ⚠-Dialog nimmt es weg
    await page.waitForFunction(() => /kein DMX-Ausgang/.test(document.querySelector('#lampList .lamp.sf-bad')?.textContent || ''), { timeout: T(5000) });
    await page.waitForFunction(() => { const e = document.querySelector('#lampList .lamp.sf-bad'); return e && getComputedStyle(e).outlineStyle === 'dashed'; }, { timeout: T(3000) });   /* Liste zeichnet alle 250 ms neu */
    const keys = await page.evaluate(() => window.ldc.api.call('health.get').then((r) => r.warnings.filter((w) => w.kind === 'nooutput' || w.kind === 'missing').map((w) => `${w.kind}:${w.universe ?? ''}:${w.fixture ?? ''}`)));
    await page.evaluate((k) => { localStorage.setItem('ldc.health.dismissed', JSON.stringify(k)); window.ldc.frames.update(); }, keys);
    await page.waitForFunction(() => !document.querySelector('#lampList .lamp.sf-bad'), { timeout: T(3000) });
    await page.evaluate(() => { localStorage.removeItem('ldc.health.dismissed'); window.ldc.frames.update(); });
    await page.waitForSelector('#lampList .lamp.sf-bad', { timeout: T(3000) });
    // 4. Blackout: roter Rand und Leiste, danach weg
    await api('engine.blackout.set', { on: true });
    await page.waitForFunction(() => document.body.classList.contains('sf-blackout') && document.querySelector('[data-sfband="blackout"]'), { timeout: T(3000) });
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.body, '::before').borderTopStyle), 'solid');
    await api('engine.blackout.set', { on: false });
    await page.waitForFunction(() => !document.body.classList.contains('sf-blackout') && !document.querySelector('[data-sfband="blackout"]'), { timeout: T(3000) });
    // 2./7./8. Blind im Szenen-Editor: violetter Rand + Leiste, Vorher/Nachher, gelber Punkt an Liste und Kachel; Verwerfen → alles weg
    await clickNow('#areas button[data-area="setup"]');
    await subnav('scenes');
    const sid = await page.waitForFunction(() => { const b = document.querySelector('#scList button[data-id]'); return b && Number(b.dataset.id); }, { timeout: T(5000) }).then((h) => h.jsonValue());
    await clickNow(`#scList button[data-id="${sid}"]`);
    await page.waitForSelector('#scBlind', { timeout: T(5000) });
    await page.evaluate(() => { const b = document.querySelector('#scBlind'); if (!b.checked) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); } });
    await page.waitForFunction(() => document.body.classList.contains('sf-blind') && /Blind – Publikum sieht das nicht/.test(document.querySelector('[data-sfband="blind"]')?.textContent || ''), { timeout: T(3000) });
    await page.evaluate(() => { const r = [...document.querySelectorAll('#scEdit input[type=range]')].find((x) => !x.disabled); r.value = String((Number(r.value) + 77) % 256); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
    // 9. die geänderten Lampen leuchten im Raumbild kurz auf
    await page.waitForFunction(() => window.ldc.frames.marks().some((m) => m.glow > 0), { timeout: T(1500), polling: 50 });
    await page.waitForSelector('#scCmpBefore', { timeout: T(5000) });
    await page.waitForFunction((i) => document.querySelector(`#scList button[data-id="${i}"] .sfdot`) && /Nachher/.test(document.querySelector('[data-sfband="blind"]').textContent), { timeout: T(3000) }, sid);
    await clickNow('#scCmpBefore');
    await page.waitForFunction(() => /Vorher/.test(document.querySelector('[data-sfband="blind"]')?.textContent || '') && document.querySelector('#scBlindBar.before'), { timeout: T(3000) });
    await clickNow('#scCmpAfter');
    await page.waitForFunction(() => /Nachher/.test(document.querySelector('[data-sfband="blind"]')?.textContent || ''), { timeout: T(3000) });
    // Kachel in Bedienen trägt den Punkt ebenfalls
    assert.ok(await page.evaluate((i) => { const f = window.ldc.st.show.functions.find((x) => x.qlcFid === i); const p = f && document.querySelector(`#pads .pad[data-id="${f.id}"]`); return !p || !!p.querySelector('.sfdot'); }, sid), 'Punkt an der Kachel');
    dialogAnswer = { confirm: true };
    await clickNow('#scBlindDrop');
    await page.evaluate(() => { const b = document.querySelector('#scBlind'); if (b?.checked) { b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); } });
    await page.waitForFunction((i) => !document.body.classList.contains('sf-blind') && !document.querySelector(`#scList button[data-id="${i}"] .sfdot`), { timeout: T(5000) }, sid);
    // 3./5./6. Ablauf: nächster Schritt gestrichelt + Mini-Raum, laufende Zeile pulsiert, Einblenden füllt den Rahmen
    const ch = await page.evaluate(() => window.ldc.st.show.functions.find((f) => f.type === 'chaser' && f.steps?.length > 1 && f.steps[1].fadeIn > 300 && f.steps.every((s) => s.scene)));
    if (ch) {
      await clickNow('#areas button[data-area="cue"]');
      await selectRetry('#cueSel', String(ch.qlcFid), () => document.querySelectorAll('#cueList li[data-step]').length > 1);
      await page.waitForFunction((n) => document.querySelectorAll('#areaCue .cuenextpv .sfmini i').length === n, { timeout: T(5000) }, await page.evaluate(() => window.ldc.st.show.fixtures.length));
      await clickNow('#cueGo');
      await page.waitForFunction(() => document.querySelector('#cueList li.cur') && document.querySelector('#cueList li.next'), { timeout: T(5000) });
      await page.waitForFunction(() => { const e = document.querySelector('#cueList li.next'); return e && getComputedStyle(e).outlineStyle === 'dashed'; }, { timeout: T(3000) });   /* Liste zeichnet neu */
      /* läuft: pulsiert (während des Einblendens füllt sich stattdessen der Rahmen) */
      await page.waitForFunction(() => { const e = document.querySelector('#cueList li.cur'); return e && getComputedStyle(e).animationName !== 'none'; }, { timeout: T(5000) });
      await clickNow('#cueGo');
      await page.waitForFunction(() => document.querySelector('#cueList li.cur .sffade, #areaCue .cuecard.cur .sffade'), { timeout: T(3000), polling: 50 });
      // Bedienen: Kachel des nächsten Schritts gestrichelt
      await clickNow('#areas button[data-area="play"]');
      await page.waitForFunction(() => document.querySelector('#pads .pad.sf-next') || !document.querySelector('#pads .pad[data-id]'), { timeout: T(5000) });
    }
  } finally {
    await page.evaluate(async () => { const a = window.ldc.api; await a.call('function.stopAll').catch(() => {}); await a.call('engine.releaseAll').catch(() => {}); await a.call('engine.blackout.set', { on: false }).catch(() => {}); localStorage.removeItem('ldc.blind'); }).catch(() => {});
    dialogAnswer = {};
    await clickNow('#areas button[data-area="play"]').catch(() => {});
  }
});

await step('Für originales QLC+ (K1): Vorgabe in ⚙ › Projekt, Export-Dialog mit Show-Blenden und Wahl, ZIP; Begleitdatei nach Speichern im Original wiederherstellen', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  const fs = await import('node:fs');
  // Vorgabe „nur warnen“ in den Einstellungen
  await page.click('#tMenu'); await clickNow('#menu button[data-m="settings"]');
  await page.waitForSelector('#dlgSettings[open]', { timeout: T(5000) });
  await clickNow('#dlgSettings [data-tab="projekt"]');
  await selectRetry('#stQlcFades', 'warn', () => window.ldc.api.call('project.extra.get', { key: 'qlcExport' }).then((r) => r.value?.showFades === 'warn'));
  await page.evaluate(() => document.querySelector('#dlgSettings').close());
  const sc = (await api('function.list')).find((f) => f.type === 'Scene');
  const sh = await api('show.create', { name: 'Export-Show' });
  await api('show.set', { id: sh.id, tracks: [{ name: 'Licht', items: [{ function: sc.id, start: 0, duration: 2000, fadeIn: 1500 }] }] });
  await clickNow('#tMenu'); await clickNow('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open]');
  await clickNow('#pjQlcExport');
  await page.waitForSelector('#dlgQlcExport[open] .qxfades li', { timeout: T(5000) });
  // (das geladene Beispielprojekt bringt selbst eine Show mit Blenden mit – deshalb in der ganzen Liste suchen)
  assert.ok(await page.$$eval('#dlgQlcExport .qxfades li', (l) => l.some((e) => /Export-Show/.test(e.textContent))), 'Export-Show mit Blende in der Liste');
  assert.ok(await page.$eval('#dlgQlcExport input[name="qxFade"][value="warn"]', (e) => e.checked), 'Vorgabe aus den Einstellungen');
  await page.click('#dlgQlcExport input[name="qxFade"][value="bake"]');
  await page.waitForFunction(() => /eingerechnet|baked/.test(document.querySelector('#dlgQlcExport .qxwarn')?.textContent || ''), { timeout: T(3000) });
  await clickNow('#dlgQlcExport [data-zip]');
  await page.waitForFunction(() => (window.ldcLastQlcExport || []).some((n) => n.endsWith('.qxw')) && window.ldcLastQlcExport.some((n) => n.endsWith('.lightdeck.json')), { timeout: T(5000) });
  await page.evaluate(() => document.querySelector('#dlgProjects').close());
  await api('function.delete', { id: sh.id });
  await api('project.extra.set', { key: 'qlcExport', value: null });
  // Begleitdatei: speichern, „im originalen QLC+ speichern“ (ohne <LightDeck>), öffnen → Rückfrage → Daten wieder da
  await api('project.extra.set', { key: 'fnNotes', value: { [sc.id]: 'Web-Notiz' } });
  await api('project.save', { name: 'Web Begleit' });
  const dir = (await api('project.files.list')).dir;
  const file = `${dir}/Web Begleit.qxw`;
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\s*<LightDeck Version="1">[\s\S]*?<\/LightDeck>/, ''));
  dialogAnswer = { confirm: true };
  await api('project.open', { name: 'Web Begleit' });
  await page.waitForFunction((id) => window.ldc.api.call('project.extra.get', { key: 'fnNotes' }).then((r) => r.value?.[id] === 'Web-Notiz'), { timeout: T(10000), polling: 300 }, sc.id);
  dialogAnswer = {};
  await api('project.extra.set', { key: 'fnNotes', value: null });
});

// ---------------------------------------------------------------- Umgebungen und Beispielprojekte (sim/rooms.js, sim/examples.js)
/** erwartete Zahlen eines Beispiels (gleicher Baukasten wie im Fenster) */
const exampleCounts = (key) => page.evaluate(async (k) => {
  const { EXAMPLES } = await import('/app/sim/examples.js');
  const s = EXAMPLES[k].build();
  return { fx: s.fixtures.length, fn: s.functions.length, gr: s.groups.length, layout: s.layouts?.[0]?.name || null };
}, key);
/** warten, bis das Projekt diese Zahlen hat (Server und Oberfläche) */
const waitProject = async (c, label) => {
  await page.waitForFunction(async (c) => {
    const [fx, fn, gr] = await Promise.all([window.ldc.api.call('fixture.list'), window.ldc.api.call('function.list'), window.ldc.api.call('group.list')]);
    return fx.length === c.fx && fn.length === c.fn && gr.length === c.gr && window.ldc.st.show?.fixtures.length === c.fx;
  }, { timeout: T(30000), polling: 500 }, c).catch(async () => {
    const got = await page.evaluate(async () => [(await window.ldc.api.call('fixture.list')).length, (await window.ldc.api.call('function.list')).length, (await window.ldc.api.call('group.list')).length]);
    assert.fail(`${label}: erwartet ${JSON.stringify(c)}, ist ${got}`);
  });
};
const openDemoDialog = async () => {
  await page.click('#tMenu');
  await clickNow('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open] button[data-m="demo"]', { timeout: T(5000) });
  await clickNow('#dlgProjects button[data-m="demo"]');
  await page.waitForSelector('#dlgDemo[open] #demoList button[data-demo]', { timeout: T(5000) });
};

await step('Beispielprojekte: Fenster nach Bühnen/Säle/Kirchen/Außen gruppiert, jedes neue Beispiel über das Fenster laden (Lampen, Funktionen, Gruppen, Layout)', async () => {
  await openDemoDialog();
  const heads = await page.$$eval('#demoList .demohead', (l) => l.map((h) => h.textContent.trim()));
  assert.deepStrictEqual(heads, ['Bühnen', 'Säle', 'Kirchen', 'Außen']);
  const keys = await page.$$eval('#demoList button[data-demo]', (l) => l.map((b) => b.dataset.demo));
  for (const k of ['church', 'church2', 'stage']) assert.ok(keys.includes(k), 'bisheriges Beispiel ' + k);
  const fresh = ['kleinkunst', 'theater', 'band', 'gemeindesaal', 'aula', 'festsaal', 'freikirche', 'kapelle', 'dom', 'openair', 'hof', 'garten'];
  for (const k of fresh) assert.ok(keys.includes(k), 'neues Beispiel ' + k);
  // Knöpfe groß genug für Finger
  assert.ok(await page.$$eval('#demoList button', (l) => l.every((b) => b.getBoundingClientRect().height >= 44)), 'Knöpfe mindestens 44 px hoch');
  await page.evaluate(() => document.querySelector('#dlgDemo').close());
  await page.evaluate(() => document.querySelector('#dlgProjects').close());
  dialogAnswer = {};
  for (const k of fresh) {
    const c = await exampleCounts(k);
    await openDemoDialog();
    await clickNow(`#dlgDemo button[data-demo="${k}"]`);
    await waitProject(c, k);
    await page.waitForFunction((k) => window.ldc.st.show.venue?.preset === k, { timeout: T(10000) }, k);
    const extra = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }));
    assert.ok(extra.value.some((l) => l.name === c.layout && l.pages[0].items.some((it) => it.type === 'fader')), `${k}: Layout „${c.layout}“ mit Fadern`);
    const outdoor = await page.evaluate(() => !!window.ldc.st.show.venue.outdoor);
    assert.strictEqual(outdoor, ['openair', 'hof', 'garten'].includes(k), `${k}: im Freien`);
  }
});

await step('Beispielprojekt mit Effekten: Seite „Effekte“, RGB-Muster und Show starten, Licht nach Musik vorbereitet (aus)', async () => {
  // Beispiel „Kleine Kapelle“ (Kirche: dezente Muster) über das Fenster laden
  const c = await exampleCounts('kapelle');
  await openDemoDialog();
  dialogAnswer = {};
  await clickNow('#dlgDemo button[data-demo="kapelle"]');
  await waitProject(c, 'kapelle');
  const types = await page.evaluate(() => window.ldc.api.call('function.list').then((l) => l.map((f) => f.type)));
  for (const ty of ['RGBMatrix', 'Sequence', 'Collection', 'Show']) assert.ok(types.includes(ty), 'Funktionsart ' + ty);
  const audio = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'audioTriggers' }).then((r) => r.value));
  assert.ok(audio && audio.enabled === false && audio.bars.length >= 2, 'Licht nach Musik vorbereitet, aber aus: ' + JSON.stringify(audio));
  // Layout des Beispiels wählen, Seite „Effekte“
  const ly = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => r.value[0]));
  const pg = ly.pages.find((p) => p.name === 'Effekte');
  assert.ok(pg && ly.pages.length >= 3, 'Seite Effekte neben den bisherigen Seiten');
  // nach dem Laden ist Bedienen schon auf das Layout des Beispiels umgeschaltet (nicht „Alle Funktionen (automatisch)“)
  await page.waitForFunction((id) => document.querySelector('#layoutSel').value === id, { timeout: T(8000), polling: 200 }, ly.id);
  await page.waitForSelector(`#pageBar button[data-page="${pg.id}"]`, { timeout: T(5000) });
  await clickNow(`#pageBar button[data-page="${pg.id}"]`);
  await page.waitForSelector('#pads .widget.waudio', { timeout: T(5000) });
  // erstes RGB-Muster per Kachel starten: läuft in QLC+, die Gruppe bekommt Licht
  const fns = await page.evaluate(() => window.ldc.api.call('function.list'));
  const byKey = new Map(fns.map((f) => ['fn' + f.id, f]));
  const tile = pg.items.find((it) => it.type === 'fn' && byKey.get(it.fn)?.type === 'RGBMatrix');
  const mx = byKey.get(tile.fn);
  await page.waitForSelector(`.pad[data-item="${tile.id}"]`, { timeout: T(5000) });
  await page.click(`.pad[data-item="${tile.id}"]`);
  await page.waitForFunction((id) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === id)?.running), { timeout: T(8000), polling: 300 }, mx.id);
  const m = await page.evaluate((id) => window.ldc.api.call('matrix.get', { id }), mx.id);
  assert.ok(m.group !== null && m.group !== undefined && ['Funkeln', 'Farbwelle', 'Regenbogen'].includes(m.algorithm), 'Muster mit Gruppe und Skript: ' + m.algorithm);
  await page.waitForFunction(() => window.ldc.api.call('universe.values', { universe: 1 }).then((u) => u.values.some((v) => v > 0)), { timeout: T(8000), polling: 300 });
  await page.click(`.pad[data-item="${tile.id}"]`);
  await page.waitForFunction((id) => window.ldc.api.call('function.list').then((l) => !l.find((f) => f.id === id)?.running), { timeout: T(8000), polling: 300 }, mx.id);
  // Show im Element abspielen: läuft, Zeit läuft weiter, drei Marker, Spuren mit Ein-/Ausblenden
  const shw = pg.items.find((it) => it.type === 'show');
  const sid = byKey.get(shw.fn).id;
  const def = await page.evaluate((id) => window.ldc.api.call('show.get', { id }), sid);
  assert.ok(def.tracks.length >= 2 && def.tracks.some((tr) => tr.items.some((i) => i.fadeIn > 0)), 'Show mit Spuren und Einblenden');
  await page.waitForSelector(`.widget.wshow[data-item="${shw.id}"] [data-sh="play"]`, { timeout: T(5000) });
  await page.click(`.widget.wshow[data-item="${shw.id}"] [data-sh="play"]`);
  await page.waitForFunction((id) => window.ldc.api.call('show.get', { id }).then((s) => s.running && s.elapsed > 1000), { timeout: T(10000), polling: 300 }, sid);
  assert.strictEqual(await page.$$eval(`.widget.wshow[data-item="${shw.id}"] [data-shmk]`, (l) => l.length), 3, 'drei Marker zum Springen');
  await page.evaluate(() => window.ldc.api.call('function.stopAll'));
  await page.waitForFunction((id) => window.ldc.api.call('show.get', { id }).then((s) => !s.running), { timeout: T(8000), polling: 300 }, sid);
  await page.select('#layoutSel', 'auto');
});

await step('Handy: Show-Marker brechen um (kein seitliches Rollen), waagerechter Fader zeigt seinen Namen ganz', async () => {
  const api = (m, p) => page.evaluate((m, p) => window.ldc.api.call(m, p), m, p);
  const fns = await api('function.list');
  const show = fns.find((f) => f.type === 'Show'), scene = fns.find((f) => f.type === 'Scene');
  assert.ok(show && scene, 'Show und Szene im Beispiel');
  const marks = ['Intro', 'Strophe 1', 'Refrain', 'Strophe 2', 'Bridge', 'Refrain 2', 'Schluss'].map((name, i) => ({ id: 'tm' + i, name, t: i * 1000, color: '#4fa3ff' }));
  const markersBefore = (await api('project.extra.get', { key: 'showMarkers' })).value;
  await api('project.extra.set', { key: 'showMarkers', value: { ...(markersBefore || {}), [String(show.id)]: marks } });
  const layoutsBefore = (await api('project.extra.get', { key: 'layouts' })).value || [];
  const items = [{ id: 'tsh', type: 'show', fn: 'fn' + show.id, size: 'b' },
    { id: 'tfa', type: 'fader', kind: 'playback', fn: 'fn' + scene.id, fixtures: [], groups: [], label: 'Altarraum warmweiß Gottesdienst', color: '', size: 'w' }];
  await api('project.extra.set', { key: 'layouts', value: [...layoutsBefore, { id: 'lyphone', name: 'Handy-Prüfung', pages: [{ id: 'pgphone', name: 'P', items }] }] });
  try {
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });   /* ohne isMobile/hasTouch: Puppeteer lädt sonst neu */
    await page.click('#areas button[data-area="play"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#layoutSel option')].some((o) => o.value === 'lyphone'), { timeout: T(5000) });
    await page.select('#layoutSel', 'lyphone');
    await page.waitForFunction(() => document.querySelectorAll('.widget.wshow [data-shmk]').length === 7 && document.querySelector('.pad.lfader.horiz b'), { timeout: T(8000) });
    await sleep(300);
    const m = await page.$eval('.widget.wshow .shvmarks', (e) => ({ sw: e.scrollWidth, cw: e.clientWidth, rows: new Set([...e.querySelectorAll('[data-shmk]')].map((b) => b.offsetTop)).size }));
    assert.ok(m.sw <= m.cw + 1 && m.rows >= 2, 'Marker umgebrochen statt seitlich: ' + JSON.stringify(m));
    const f = await page.$eval('.pad.lfader.horiz', (p) => { const b = p.querySelector('b'), r = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
      return { inside: r.bottom <= pr.bottom - 2 && r.right <= pr.right + 1 && r.top >= pr.top, full: b.scrollHeight <= b.clientHeight + 1, title: b.title }; });
    assert.ok(f.inside && f.full && f.title === 'Altarraum warmweiß Gottesdienst', 'Fader-Name ganz sichtbar: ' + JSON.stringify(f));
  } finally {
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await api('project.extra.set', { key: 'layouts', value: layoutsBefore });
    await api('project.extra.set', { key: 'showMarkers', value: markersBefore ?? null });
    await page.select('#layoutSel', 'auto').catch(() => {});
  }
});

await step('Generator „Licht nach Musik einrichten“: Assistent aus Audio & Video, Vorschlag bearbeiten (abwählen, umbenennen, einzelne Lampen, ＋ Szene), Übernehmen (Funktionen, Auslöser, Seite „Musik“), Pegel lösen aus, Rückgängig', async () => {
  const api = (m, p) => page.evaluate((m, p) => window.ldc.api.call(m, p), m, p);
  const before = { fns: (await api('function.list')).length, audio: (await api('project.extra.get', { key: 'audioTriggers' })).value,
    layouts: JSON.stringify((await api('project.extra.get', { key: 'layouts' })).value) };
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="media"]');
  await page.waitForSelector('#setupMedia [data-musicassist]', { visible: true, timeout: T(5000) });
  await page.click('#setupMedia [data-musicassist]');
  await page.waitForSelector('#dlgMusicAssist[open]', { timeout: T(5000) });
  await page.waitForSelector('#dlgMusicAssist [data-preview]', { timeout: T(5000) });   // Schritt 1: Toneingang mit Pegel-Anzeige
  await page.click('#dlgMusicAssist [data-next]');
  await page.click('#dlgMusicAssist [data-mood="party"]');
  assert.strictEqual(await page.$eval('#dlgMusicAssist [data-mood="party"]', (b) => b.getAttribute('aria-checked')), 'true');
  await page.click('#dlgMusicAssist [data-next]');
  // Schritt 3: einzelne Lampen – nur die ersten beiden
  await page.waitForSelector('#dlgMusicAssist .mglamps', { timeout: T(5000) });
  await page.evaluate(() => { document.querySelector('#dlgMusicAssist .mglamps').open = true; });
  await page.click('#dlgMusicAssist [data-lamps="none"]');
  const lampIds = await page.$$eval('#dlgMusicAssist [data-lamp]', (l) => l.slice(0, 2).map((i) => i.dataset.lamp));
  for (const id of lampIds) await page.click(`#dlgMusicAssist [data-lamp="${id}"]`);
  await page.click('#dlgMusicAssist [data-next]');
  await page.waitForSelector('#dlgMusicAssist tr[data-f]', { timeout: T(5000) });
  const nF = await page.$$eval('#dlgMusicAssist tr[data-f]', (l) => l.length), nT = await page.$$eval('#dlgMusicAssist tr[data-t]', (l) => l.length);
  assert.ok(nF >= 3 && nT >= 3, `Vorschlag: ${nF} Funktionen, ${nT} Auslöser`);
  // Anzahl der Bänder wählen (Standard: wie eingestellt, sonst 4): 8 → Auslöser neu zugeordnet (Bass 1, Mitten 3, Höhen 8, Lautstärke 0)
  const bands0 = Number(await page.$eval('#dlgMusicAssist [data-bands]', (s) => s.value));
  assert.strictEqual(bands0, [1, 2, 3, 4, 6, 8, 16].includes(before.audio?.bands) ? before.audio.bands : 4, 'Bänder wie eingestellt bzw. 4');
  await page.select('#dlgMusicAssist [data-bands]', '8');
  await page.waitForFunction(() => [...document.querySelectorAll('#dlgMusicAssist [data-tband]')].every((s) => s.options.length === 9), { timeout: T(3000) });
  const tb = await page.$$eval('#dlgMusicAssist [data-tband]', (l) => l.map((s) => Number(s.value)));
  assert.ok(tb.includes(1) && tb.includes(8) && tb.includes(0) && tb.every((b) => b >= 0 && b <= 8), 'Bänder neu zugeordnet: ' + tb.join(','));
  // umbenennen und eine Funktion abwählen
  await page.$eval('#dlgMusicAssist tr[data-f="0"] [data-fname]', (i) => { i.value = 'Test Bass-Puls'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  const dropName = await page.$eval(`#dlgMusicAssist tr[data-f="${nF - 1}"] [data-fname]`, (i) => i.value);
  await page.click(`#dlgMusicAssist tr[data-f="${nF - 1}"] [data-fon]`);
  // ＋ Szene: Name abfragen, Schublade mit dem Szenen-Editor, „Fertig“ → zurück im Assistenten, Szene als Auslöser dabei
  dialogAnswer = { prompt: 'Test Musik-Szene' };
  await page.click('#dlgMusicAssist [data-newscene]');
  await page.waitForSelector('[data-drawerdone]', { visible: true, timeout: T(8000) });
  dialogAnswer = {};
  await sleep(400);
  await page.click('[data-drawerdone]');
  await page.waitForSelector('#dlgMusicAssist[open] tr[data-f]', { timeout: T(8000) });
  const own = await api('function.list').then((l) => l.find((f) => f.name === 'Test Musik-Szene'));
  assert.ok(own, 'Szene angelegt');
  assert.ok(await page.$$eval('#dlgMusicAssist [data-tfn]', (l, id) => l.some((s) => s.value === String(id)), own.id), 'eigene Szene als Auslöser');
  await page.click('#dlgMusicAssist [data-next]');   // Übernehmen
  await page.waitForSelector('#dlgMusicAssist [data-undo]', { timeout: T(30000) });
  const fns = await api('function.list');
  const bass = fns.find((f) => f.name === 'Test Bass-Puls');
  assert.ok(bass && bass.type === 'Scene', 'umbenannte Szene angelegt');
  assert.ok(!fns.some((f) => f.name === dropName), 'abgewählte Funktion nicht angelegt: ' + dropName);
  // nur die gewählten Lampen in der Szene
  const sc = await api('scene.get', { id: bass.id });
  const fxIn = [...new Set(sc.values.map((v) => 'fx' + v.fixture))].sort();
  assert.deepStrictEqual(fxIn, [...lampIds].sort(), 'einzelne Lampen');
  const audio = (await api('project.extra.get', { key: 'audioTriggers' })).value;
  assert.ok(audio.enabled, 'Licht nach Musik eingeschaltet');
  assert.strictEqual(audio.bands, 8, '8 Bänder übernommen');
  assert.ok(audio.bars.every((b) => Number.isInteger(b.bar) && b.bar >= 0 && b.bar <= 8), 'Regeln mit gültigen Bändern: ' + audio.bars.map((b) => b.bar).join(','));
  assert.ok(audio.bars.some((b) => b.function === bass.id && b.action === 'fader' && b.bar === 1), 'Bass → Helligkeit');
  assert.ok(audio.bars.some((b) => b.function === own.id), 'eigene Szene als Regel');
  const ly = (await api('project.extra.get', { key: 'layouts' })).value;
  const pg = ly.flatMap((l) => l.pages).find((p) => p.name === 'Musik');
  assert.ok(pg && pg.items.some((it) => it.type === 'audio') && pg.items.some((it) => it.fn === 'fn' + bass.id), 'Seite „Musik“ mit Kacheln');
  // Pegel vorgeben: Lautstärke über der Schwelle → Farbwechsel läuft
  const colors = fns.find((f) => f.type === 'Sequence' && /Farbwechsel/.test(f.name) && audio.bars.some((b) => b.function === f.id && b.bar === 0));
  await api('audio.trigger.simulate', { levels: [230, 200, 200, 200, 200] });
  await page.waitForFunction((id) => window.ldc.api.call('function.get', { id }).then((f) => f.running), { timeout: T(5000), polling: 200 }, colors.id);
  await api('function.stopAll');
  // zur Seite „Musik“: Kachel Licht nach Musik da
  await page.click('#dlgMusicAssist [data-gopage]');
  await page.waitForSelector('#pads .widget.waudio', { visible: true, timeout: T(8000) });
  // Rückgängig über Audio & Video (letzter Lauf)
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="media"]');
  await page.waitForSelector('#setupMedia [data-mgundo]:not([hidden])', { timeout: T(5000) });
  await page.click('#setupMedia [data-mgundo]');
  await page.waitForFunction((n) => window.ldc.api.call('function.list').then((l) => l.length === n), { timeout: T(15000), polling: 300 }, before.fns);
  const after = (await api('project.extra.get', { key: 'audioTriggers' })).value;
  assert.deepStrictEqual(after, before.audio, 'Licht nach Musik wie vorher');
  await page.waitForFunction((s) => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => JSON.stringify(r.value) === s), { timeout: T(5000), polling: 300 }, before.layouts);
  await page.waitForSelector('#setupMedia [data-mgundo][hidden]', { timeout: T(5000) });
  await page.select('#layoutSel', 'auto').catch(() => {});
});

await step('Generator „Show aus Musik erzeugen“: erzeugte WAV hochladen, im Browser analysieren (Tempo 120, Abschnitte), Vorschau bearbeiten, Übernehmen (Spuren, Marker, Überblenden, Raster), Rückgängig', async () => {
  const api = (m, p) => page.evaluate((m, p) => window.ldc.api.call(m, p), m, p);
  const nFns = (await api('function.list')).length;
  // 40 s bei 120 BPM: 16 s leise, 24 s laut (8000 Hz, Mono, 16 Bit – rund 640 KB, entsteht hier im Test)
  await page.evaluate(async () => {
    const { wavBytes } = await import('/app/js/core/musicgen.js');
    const R = 8000, sec = 40, n = R * sec, x = new Float32Array(n);
    let s = 5; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff * 2 - 1; };
    const amp = (t) => (t < 16 ? 0.06 : 0.6);
    for (let i = 0; i < n; i++) { const t = i / R; x[i] = amp(t) * (0.4 * Math.sin(2 * Math.PI * 110 * t) + 0.3 * rnd()); }
    for (let t = 0.05; t < sec; t += 0.5) { const i0 = Math.round(t * R); for (let j = 0; j < 240 && i0 + j < n; j++) x[i0 + j] += rnd() * amp(t) * 1.4 * Math.exp(-j / 48); }
    const r = await fetch('/api/v2/media?name=Generator-Test.wav', { method: 'POST', body: wavBytes(x, R), credentials: 'same-origin' });
    if (!r.ok) throw new Error('Hochladen ' + r.status);
  });
  await page.click('#areas button[data-area="setup"]');
  await clickNow('#setupNav button[data-sub="media"]');
  await page.waitForSelector('#setupMedia tr[data-name="Generator-Test.wav"] [data-mgshow]', { timeout: T(8000) });
  await page.click('#setupMedia tr[data-name="Generator-Test.wav"] [data-mgshow]');
  await page.waitForSelector('#dlgMusicShow[open] [data-file]', { timeout: T(5000) });
  assert.strictEqual(await page.$eval('#dlgMusicShow [data-file]', (s) => s.value), 'Generator-Test.wav', 'Datei vorgewählt');
  await page.click('#dlgMusicShow [data-mood="party"]');
  await page.click('#dlgMusicShow [data-next]');
  await page.waitForSelector('#dlgMusicShow [data-tl]', { timeout: T(30000) });
  const bpm = Number(await page.$eval('#dlgMusicShow [data-bpm]', (i) => i.value));
  assert.ok(Math.abs(bpm - 120) <= 2, 'Tempo ' + bpm);
  const nSec = await page.$$eval('#dlgMusicShow .mgsec', (l) => l.length);
  assert.strictEqual(nSec, 2, 'zwei Abschnitte (leise, laut)');
  // Teilen am Abspielkopf (Tippen auf die Zeitleiste bei 75 %), danach wieder zusammenlegen
  const box = await page.$eval('#dlgMusicShow [data-tl]', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.click(box.x + box.w * 0.75, box.y + box.h * 0.3);
  await page.click('#dlgMusicShow [data-split]');
  await page.waitForFunction(() => document.querySelectorAll('#dlgMusicShow .mgsec').length === 3, { timeout: T(3000) });
  await page.click('#dlgMusicShow .mgsec[data-s="2"] [data-merge]');
  await page.waitForFunction(() => document.querySelectorAll('#dlgMusicShow .mgsec').length === 2, { timeout: T(3000) });
  // Art des ersten Abschnitts bleibt „ruhig“, Effekt im zweiten an
  assert.strictEqual(await page.$eval('#dlgMusicShow .mgsec[data-s="0"] [data-kind]', (s) => s.value), 'quiet');
  assert.ok(await page.$eval('#dlgMusicShow .mgsec[data-s="1"] [data-fxon]', (i) => i.checked), 'Effekt im lauten Teil');
  await page.click('#dlgMusicShow [data-next]');
  await page.waitForSelector('#dlgMusicShow [data-openshow]', { timeout: T(30000) });
  const show = await api('function.list').then((l) => l.filter((f) => f.type === 'Show').find((f) => f.name === 'Show: Generator-Test'));
  assert.ok(show, 'Show angelegt');
  const def = await api('show.get', { id: show.id });
  assert.deepStrictEqual(def.tracks.map((t) => t.name).slice(0, 3), ['Musik', 'Licht', 'Effekte'], 'Spuren');
  assert.strictEqual(def.tracks[0].items[0].type, 'Audio');
  const light = def.tracks[1].items;
  assert.strictEqual(light.length, 2, 'eine Stimmung je Abschnitt');
  assert.strictEqual(light[0].fadeOut, light[1].fadeIn, 'Überblenden zwischen den Abschnitten');
  assert.ok(Math.abs(light[1].start - 16000) <= 1500, 'Grenze bei 16 s: ' + light[1].start);
  const fx = def.tracks[2].items[0];
  assert.ok(Math.abs(((fx.start - 50) / 500) - Math.round((fx.start - 50) / 500)) < 0.2, 'Effekt beginnt auf einem Schlag: ' + fx.start);
  const mk = (await api('project.extra.get', { key: 'showMarkers' })).value[String(show.id)];
  assert.strictEqual(mk.length, 2, 'Marker je Abschnitt'); assert.strictEqual(mk[0].t, 0);
  const grid = (await api('project.extra.get', { key: 'showGrid' })).value[String(show.id)];
  assert.ok(Math.abs(grid.bpm - 120) <= 2, 'Raster ' + grid.bpm);
  // im Show-Editor öffnen
  await page.click('#dlgMusicShow [data-openshow]');
  await page.waitForFunction((id) => document.querySelector('#setupShow [data-sel]')?.value === String(id), { timeout: T(8000), polling: 200 }, show.id);
  // Rückgängig über den letzten Lauf
  await clickNow('#setupNav button[data-sub="media"]');
  await page.waitForSelector('#setupMedia [data-mgundo]:not([hidden])', { timeout: T(5000) });
  await page.click('#setupMedia [data-mgundo]');
  await page.waitForFunction((n) => window.ldc.api.call('function.list').then((l) => l.length === n), { timeout: T(15000), polling: 300 }, nFns);
  const mk2 = (await api('project.extra.get', { key: 'showMarkers' })).value;
  assert.ok(!mk2 || !(String(show.id) in mk2), 'Marker entfernt');
  await api('media.delete', { name: 'Generator-Test.wav' });
});

await step('Neues Projekt mit Umgebung: Fenster mit Vorschau und Reglern, leeres Projekt mit dem gewählten Raum', async () => {
  await page.click('#tMenu');
  await clickNow('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open] #pjNew', { timeout: T(5000) });
  await clickNow('#pjNew');
  await page.waitForSelector('#dlgEnv[open] #envList button[data-env="empty"].on', { timeout: T(5000) });
  assert.ok(await page.$('#dlgEnv #envLamps[hidden]'), 'beim neuen Projekt keine Lampen-Wahl');
  await clickNow('#envList button[data-env="festsaal"]');
  await page.waitForSelector('#envParams input[data-k="tableRows"]', { timeout: T(3000) });
  // Regler: 6 Tischreihen, keine Tanzfläche – Vorschau zeigt es sofort
  await page.$eval('#envParams input[data-k="tableRows"]', (e) => { e.value = '6'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#envParams input[data-k="danceFloor"]', (e) => { e.click(); });
  assert.strictEqual(await page.$eval('#envParams input[data-k="tableRows"] + output', (o) => o.textContent), '6');
  await clickNow('#envOk');
  await page.waitForFunction(() => window.ldc.st.show.venue?.preset === 'festsaal' && window.ldc.st.show.fixtures.length === 0, { timeout: T(20000), polling: 300 });
  const v = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((r) => r.value.venue));
  assert.strictEqual(v.room.params.tableRows, 6);
  assert.strictEqual(v.room.params.danceFloor, false);
  assert.ok(!v.objects.some((o) => o.name === 'Tanzfläche'), 'ohne Tanzfläche');
  assert.ok(v.objects.filter((o) => o.type === 'roundTable').length >= 12, 'runde Tische');
  assert.strictEqual((await page.evaluate(() => window.ldc.api.call('fixture.list'))).length, 0, 'ohne Lampen');
});

await step('Lieder-Bibliothek: „⬆ In die Bibliothek“, neues Projekt, „⬇ Aus der Bibliothek einfügen“ (Vorschau der Teile, Lampen neu angelegt)', async () => {
  let file = null;
  try {
    // Lied mit Basis und Teil-Szene auf zwei Lampen
    const env = await page.evaluate(async () => {
      const api = window.ldc.api;
      const a = (await api.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Bib-A', universe: 1, address: 401, channels: 2 })).fixtures[0];
      const b = (await api.call('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'Bib-B', universe: 1, address: 403, channels: 2 })).fixtures[0];
      const base = await api.call('scene.create', { name: 'Bib-Lied (Basis)', values: [{ fixture: a.id, channel: 0, value: 170 }, { fixture: b.id, channel: 0, value: 60 }], autoLayouts: false });
      const part = await api.call('scene.create', { name: 'Bib-Lied › Refrain', values: [{ fixture: b.id, channel: 0, value: 240 }], autoLayouts: false });
      const ch = await api.call('chaser.create', { name: 'Lied: Bib-Lied', steps: [{ function: base.id, hold: null }, { function: part.id, hold: null }] });
      const songs = (await api.call('project.extra.get', { key: 'songs' })).value || [];
      songs.push({ id: 'bibL', title: 'Bib-Lied', folder: '', base: base.id, chaser: ch.id, order: ['c'], parts: [{ id: 'c', kind: 'chorus', name: 'Refrain', color: '#e08a1e', changes: {}, fadeMs: 0, effects: [], scene: part.id, coll: null }] });
      await api.call('project.extra.set', { key: 'songs', value: songs });
      return { a: a.id, b: b.id };
    });
    await page.click('#areas button[data-area="setup"]');
    await subnav('songs');
    await page.waitForSelector('#setupSongs [data-song="bibL"]', { timeout: T(5000) });
    await clickNow('#setupSongs [data-song="bibL"]');
    await page.waitForSelector('#setupSongs [data-libput]', { timeout: T(5000) });
    await clickNow('#setupSongs [data-libput]');
    await page.waitForFunction(() => window.ldc.api.call('library.songs.list').then((r) => r.songs.some((x) => x.name === 'Bib-Lied')), { timeout: T(8000), polling: 300 });
    file = 'Bib-Lied.ldcsong';
    // neues, leeres Projekt
    await page.evaluate(() => window.ldc.api.call('project.new'));
    await page.waitForFunction(() => window.ldc.api.call('fixture.list').then((l) => l.length === 0).catch(() => false), { timeout: T(15000), polling: 300 });
    await page.waitForFunction(() => window.ldc.st.show.fixtures.length === 0, { timeout: T(15000), polling: 300 });
    await subnav('songs');
    await clickNow('#setupSongs [data-libins]');
    await page.waitForSelector('#dlgSongLib[open] [data-file="Bib-Lied.ldcsong"]', { timeout: T(5000) });
    await clickNow('#dlgSongLib [data-file="Bib-Lied.ldcsong"]');
    await page.waitForFunction(() => /Refrain/.test(document.querySelector('#dlgSongLib [data-pv]').textContent) && !document.querySelector('#dlgSongLib [data-ins]').disabled, { timeout: T(5000) });
    await clickNow('#dlgSongLib [data-ins]');
    // Lampen-Zuordnung wie beim Lied-Import: hier gibt es keine Lampen → beide werden neu angelegt (die Basis braucht beide)
    await page.waitForSelector('#dlgSongImport[open] [data-go]:not([hidden])', { timeout: T(8000) });
    await page.waitForFunction(() => /2 neue Lampen|2 new fixtures/.test(document.querySelector('#dlgSongImport [data-sum]').textContent), { timeout: T(5000) })
      .catch(async () => { throw new Error('Zusammenfassung: ' + await page.$eval('#dlgSongImport [data-sum]', (e) => e.textContent) + ' / Lampen: ' + JSON.stringify(await page.evaluate(() => window.ldc.api.call('fixture.list')))); });
    await clickNow('#dlgSongImport [data-go]');
    await page.waitForFunction(() => !document.querySelector('#dlgSongImport [data-res]').hidden, { timeout: T(10000) });
    await clickNow('#dlgSongImport [data-close]');
    const s = (await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'songs' }))).value.find((x) => x.title === 'Bib-Lied');
    assert.ok(s, 'Lied eingefügt');
    const fx = await page.evaluate(() => window.ldc.api.call('fixture.list'));
    assert.deepStrictEqual(fx.map((f) => f.name).sort(), ['Bib-A', 'Bib-B']);
    const cue = await page.evaluate((id) => window.ldc.api.call('cue.get', { id }), s.chaser);
    /* Teil ohne Änderungen spielt die Basis (songs.js rechnet Teil-Szenen beim Öffnen neu) */
    assert.ok(cue.steps.length && cue.steps.every((x) => [s.base, s.parts[0].scene].includes(x.function)), 'Lied-Ablauf zeigt auf die eingefügten Szenen: ' + JSON.stringify(cue.steps));
    const base = await page.evaluate((id) => window.ldc.api.call('scene.get', { id }), s.base);
    assert.deepStrictEqual(base.values.filter((v) => v.value).map((v) => [fx.find((f) => f.id === v.fixture)?.name, v.value]).sort(), [['Bib-A', 170], ['Bib-B', 60]], 'Basis zeigt auf die neuen Lampen');
  } finally {
    await page.evaluate(() => { for (const id of ['dlgSongLib', 'dlgSongImport']) document.getElementById(id)?.open && document.getElementById(id).close(); }).catch(() => {});
    if (file) await page.evaluate((f) => window.ldc.api.call('library.songs.delete', { file: f }), file).catch(() => {});
    await page.evaluate(() => document.querySelector('#areas button[data-area="play"]').click()).catch(() => {});
  }
});

await step('Raum › Umgebung laden: ersetzt nur den Raum (Lampen, Szenen, Gruppen, Layouts bleiben), Nachfrage, Lampen außerhalb melden, mitwandern', async () => {
  // Projekt mit Lampen: Beispiel „Band-Bühne“ über die API
  const c = await exampleCounts('band');
  await page.evaluate(async () => {
    const { EXAMPLES } = await import('/app/sim/examples.js'); const { importSimulatorShow } = await import('/app/js/simimport.js');
    await importSimulatorShow(window.ldc.api, EXAMPLES.band.build());
  });
  await waitProject(c, 'Band');
  const before = await page.evaluate(() => window.ldc.st.show.fixtures.map((f) => [f.qlcId, f.name, f.x, f.y, f.z]));
  const layoutsBefore = await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => JSON.stringify(r.value)));
  await page.click('#areas button[data-area="room"]');
  await clickNow('#roomWhat button[data-w="room"]');
  const open = async (key) => {
    await clickNow('#venueEnv');
    await page.waitForSelector('#dlgEnv[open]', { timeout: T(5000) });
    assert.ok(!(await page.$('#dlgEnv #envLamps[hidden]')), 'Wahl „Lampen bleiben / wandern mit“');
    await clickNow(`#envList button[data-env="${key}"]`);
  };
  // 1) abbrechen in der Nachfrage: nichts ändert sich
  await open('aula');
  dialogAnswer = { confirm: false };
  await clickNow('#envOk');
  await sleep(800);
  dialogAnswer = {};
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.preset), 'band', 'Abbrechen lässt den Raum');
  // 2) Aula, 30 m breit, Lampen bleiben, wo sie sind
  await open('aula');
  await page.$eval('#envParams input[data-k="width"]', (e) => { e.value = '30'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await clickNow('#dlgEnv input[name="envKeep"][value="keep"]');
  await clickNow('#envOk');
  await page.waitForFunction(() => window.ldc.st.show.venue.preset === 'aula' && window.ldc.st.show.venue.width === 30, { timeout: T(5000) });
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((r) => r.value.venue?.preset === 'aula' && r.value.venue.width === 30),
    { timeout: T(10000), polling: 400 });
  await waitProject(c, 'nach Umgebung laden');
  const after = await page.evaluate(() => window.ldc.st.show.fixtures.map((f) => [f.qlcId, f.name, f.x, f.y, f.z]));
  assert.deepStrictEqual(after, before, 'Lampen an derselben Stelle');
  assert.strictEqual(await page.evaluate(() => window.ldc.api.call('project.extra.get', { key: 'layouts' }).then((r) => JSON.stringify(r.value))), layoutsBefore, 'Layouts unverändert');
  // nach dem Neuladen der Seite noch da (gespeichert im Projekt)
  await page.reload(); await page.waitForFunction(() => window.ldc?.st.show?.fixtures.length > 0, { timeout: T(20000) });
  assert.strictEqual(await page.evaluate(() => window.ldc.st.show.venue.preset), 'aula');
  await page.click('#areas button[data-area="room"]');
  await clickNow('#roomWhat button[data-w="room"]');
  // 3) Theater, Lampen wandern mit: alle im Raum, Positionen im Verhältnis
  const vBefore = await page.evaluate(() => ({ w: window.ldc.st.show.venue.width, d: window.ldc.st.show.venue.depth }));
  const f0 = await page.evaluate(() => { const f = window.ldc.st.show.fixtures[0]; return { x: f.x, z: f.z }; });
  await open('theater');
  await clickNow('#dlgEnv input[name="envKeep"][value="scale"]');
  await page.waitForFunction(() => document.querySelector('#envOutside').hidden, { timeout: T(3000) });
  await clickNow('#envOk');
  await page.waitForFunction(() => window.ldc.st.show.venue.preset === 'theater', { timeout: T(5000) });
  const r = await page.evaluate(async () => {
    const { lampsOutside } = await import('/app/sim/rooms.js');
    const s = window.ldc.st.show; return { out: lampsOutside(s.fixtures, s.venue).length, w: s.venue.width, d: s.venue.depth, x: s.fixtures[0].x, z: s.fixtures[0].z };
  });
  assert.strictEqual(r.out, 0, 'nach dem Mitwandern alle im Raum');
  assert.ok(Math.abs(r.x - Math.round(f0.x * r.w / vBefore.w * 100) / 100) < 0.02 && Math.abs(r.z - Math.round(f0.z * r.d / vBefore.d * 100) / 100) < 0.02, 'im Verhältnis: ' + JSON.stringify({ f0, r, vBefore }));
  await page.waitForFunction(() => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((x) => x.value.venue?.preset === 'theater'), { timeout: T(10000), polling: 400 });
  await waitProject(c, 'nach dem Mitwandern');
  // 4) kleine Kapelle: Lampen bleiben → viele stehen außerhalb → Hinweis mit Namen (schon in der Vorschau)
  await open('kapelle');
  await page.waitForFunction(() => !document.querySelector('#envOutside').hidden && /: \S/.test(document.querySelector('#envOutside').textContent), { timeout: T(3000) });
  const outNames = await page.evaluate(async () => {
    const { lampsOutside, buildRoom } = await import('/app/sim/rooms.js');
    return lampsOutside(window.ldc.st.show.fixtures, buildRoom('kapelle')).map((f) => f.name);
  });
  assert.ok(outNames.length > 0, 'Lampen außerhalb der Kapelle');
  await clickNow('#envOk');
  await page.waitForFunction(() => /außerhalb des Raums/.test(document.querySelector('#banner').textContent) && !document.querySelector('#banner').hidden, { timeout: T(5000) });
  assert.ok((await page.$eval('#banner', (b) => b.textContent)).includes(outNames[0]), 'Hinweis nennt die Lampen: ' + outNames.join(', '));
  await page.click('#areas button[data-area="play"]');
});

await step('Smart Home: Gerätetypen › Smart Home, Gradient-Leiste im Raum (Farbe je Abschnitt), Leiste im Grundriss am Anfasser drehen', async () => {
  const api = (m, p) => page.evaluate((mm, pp) => window.ldc.api.call(mm, pp), m, p);
  let id = 0;
  try {
    // eingebauter Gerätetyp (ohne Bridge anlegbar): 7 Abschnitte = 22 Kanäle, freie Adresse in Universe 1
    const busy = new Uint8Array(514);
    for (const f of await api('fixture.list')) if (f.universe === 1) for (let i = 0; i < f.channels; i++) busy[f.address + i] = 1;
    let addr = 1; while (addr + 21 <= 512 && busy.slice(addr, addr + 22).some(Boolean)) addr++;
    id = (await api('fixture.add', { manufacturer: 'Philips Hue', model: 'Gradient Lightstrip', mode: '7 Abschnitte', name: 'Test-Gradient', universe: 1, address: addr })).fixtures[0].id;
    await page.waitForFunction((q) => window.ldc.st.show.fixtures.some((f) => f.qlcId === q), { timeout: T(10000) }, id);
    // Gerätetypen: Reiter Smart Home zeigt die mitgelieferten Hue-Typen, keine DMX-Typen
    await clickNow('#areas button[data-area="setup"]');
    await subnav('types');
    await clickNow('#setupTypes [data-kind="smart"]');
    await page.waitForFunction(() => { const t = [...document.querySelectorAll('#setupTypes [data-list] .dtname')].map((e) => e.textContent); return t.some((x) => /Gradient Lightstrip/.test(x)) && t.some((x) => /White Ambiance E27/.test(x)); }, { timeout: T(8000) });
    const names = await page.$$eval('#setupTypes [data-list] .dtname', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    assert.ok(!names.some((x) => /Super Strobe|RGBW|Pin Scan/.test(x)), 'nur Smart Home: ' + names.join(' | '));
    await clickNow('#setupTypes [data-kind="dmx"]');
    await page.waitForFunction(() => { const t = [...document.querySelectorAll('#setupTypes [data-list] .dtname')].map((e) => e.textContent); return t.length && !t.some((x) => /Gradient Lightstrip/.test(x)); }, { timeout: T(8000) });
    await clickNow('#setupTypes [data-kind=""]');
    // Farben je Abschnitt: Abschnitt 1 rot, Abschnitt 7 blau
    await api('engine.override.set', { key: 'smartlamp-test', values: [[0, 255], [1, 255], [21, 255]].map(([c, v]) => ({ fixture: id, channel: c, value: v })) });
    await clickNow('#areas button[data-area="room"]');
    await clickNow('#roomWhat button[data-w="lamps"]');
    await clickNow('#viewMode button[data-v="3d"]');
    const fid = 'fx' + id;
    const pt = await page.waitForFunction((f) => window.ldc.stage.screenOf(f), { timeout: T(5000) }, fid).then((h) => h.jsonValue());
    await page.mouse.click(pt.x, pt.y);
    await page.waitForFunction(() => { const f = document.querySelector('#fxForm'); return !f.hidden && [...f.querySelectorAll('.smart')].some((e) => !e.hidden) && f.elements.range.placeholder === '1.5'; }, { timeout: T(5000) });
    // Grundriss: Leiste als Linie, je Abschnitt in seiner Farbe; Anfasser ⟳ um 90° ziehen
    await clickNow('#viewMode button[data-v="plan"]');
    // an die Leiste heranzoomen (in großen Räumen ist sie sonst nur ein paar Pixel lang), Maus weg (kein Hinweis darüber)
    await page.mouse.move(5, 5);
    await page.evaluate((f) => { const s = window.ldc.stage, fx = window.ldc.st.show.fixtures.find((x) => x.id === f); s.planReset(); s.planSetup(); const [x, y] = s.pp(fx.x, fx.z); s.planZoom(6, x, y); s.dirty = true; }, 'fx' + id);
    // Werte kommen über universe.values (QLC+) an – warten, bis Abschnitt 1 leuchtet, dann alle Abschnitte prüfen
    const sample = (f, wait) => {
      const s = window.ldc.stage, h = s.hits.find((x) => x.id === f && x.seg), r = s.rotHit;
      if (!h || !r) return null;
      const c = s.canvas, k = c.width / s.W, ctx = c.getContext('2d');
      const px = (t) => { const [ax, ay, bx, by] = h.seg; return [...ctx.getImageData(Math.round((ax + (bx - ax) * t) * k), Math.round((ay + (by - ay) * t) * k), 1, 1).data].slice(0, 3); };
      const out = { first: px(1 / 14), last: px(13 / 14), mid: px(3 / 14) };   /* mid: Abschnitt 2 (Mitte trägt Auswahlring und Zielpunkt) */
      return !wait || (out.first[0] > 200 && out.last[2] > 100) ? out : null;
    };
    const geo = await page.waitForFunction(sample, { timeout: T(8000), polling: 200 }, fid, true).then((h) => h.jsonValue())
      .catch(async () => page.evaluate(sample, fid, false));
    assert.ok(geo.first[0] > 200 && geo.first[1] < 60 && geo.first[2] < 60, 'Abschnitt 1 rot: ' + geo.first);
    assert.ok(geo.last[2] > 100 && geo.last[0] < 60 && geo.last[1] < 60, 'Abschnitt 7 blau: ' + geo.last);
    assert.ok(Math.max(...geo.mid) < 80, 'Abschnitt 2 aus: ' + geo.mid);
    const path = await page.evaluate((f) => {
      const s = window.ldc.stage, r = s.rotHit, fx = window.ldc.st.show.fixtures.find((x) => x.id === f);
      const [cx, cy] = s.pp(fx.x, fx.z), rad = Math.hypot(r.x - cx, r.y - cy), a0 = Math.atan2(r.y - cy, r.x - cx);
      return Array.from({ length: 10 }, (_, i) => { const a = a0 + (i / 9) * Math.PI / 2; return s.clientOf(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); });
    }, fid);
    const rot0 = await page.evaluate((f) => window.ldc.st.show.fixtures.find((x) => x.id === f).rotation || 0, fid);
    const under = await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.tagName, path[0]);
    assert.strictEqual(under, 'CANVAS', 'Anfasser liegt frei');
    await page.mouse.move(path[0].x, path[0].y); await page.mouse.down();
    for (const p of path.slice(1)) await page.mouse.move(p.x, p.y);
    await page.mouse.up();
    await page.waitForFunction((f, r0) => (((window.ldc.st.show.fixtures.find((x) => x.id === f).rotation || 0) - r0 + 360) % 360) === 90, { timeout: T(3000) }, fid, rot0);
    // gespeichert (Raum im Projekt, Schlüssel simulator)
    await page.waitForFunction((q, r) => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((x) => x.value?.fixtures?.[String(q)]?.rotation === r),
      { timeout: T(5000), polling: 300 }, id, (rot0 + 90) % 360);
    await clickNow('#viewMode button[data-v="3d"]');
  } finally {
    await api('engine.override.clear', { key: 'smartlamp-test' }).catch(() => {});
    if (id) await api('fixture.remove', { id }).catch(() => {});
  }
});

await step('Einstellungen › System › 🔒 HTTPS: einschalten, Zertifikat-Seite mit QR-Code, Download-Link und Fingerabdruck', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  let p2 = null;
  try {
    await openSettings('system');
    await page.waitForSelector('#stHttps:not([hidden]) #stHttpsOn:not([disabled])', { timeout: T(8000) });
    assert.strictEqual(await page.$eval('#stHttpsOn', (c) => c.checked), false, 'HTTPS ist anfangs aus');
    await clickNow('#stHttpsOn');
    await page.waitForFunction(() => /an – Port \d+/.test(document.querySelector('#stHttpsState')?.textContent || ''), { timeout: T(20000) });
    const st = await api('https.status');
    assert.ok(st.enabled && st.listening, 'HTTPS an: ' + JSON.stringify(st));
    const ui = await page.evaluate(() => ({ box: !document.querySelector('#stHttpsBox').hidden, port: document.querySelector('#stHttpsPort').value,
      info: document.querySelector('#stHttpsInfo').textContent, cert: document.querySelector('#stHttpsCert').getAttribute('aria-disabled') }));
    assert.ok(ui.box && Number(ui.port) === st.port && ui.cert === 'false', 'Bereich mit Port und Knöpfen: ' + JSON.stringify(ui));
    assert.ok(ui.info.includes(st.ca.fingerprint), 'Fingerabdruck in den Einstellungen');
    await closeSettings();
    // Zertifikat-Seite in einem eigenen Tab (der Test-Knopf meldet ohne installierte CA einen Netzwerkfehler in der Konsole)
    p2 = await browser.newPage();
    await p2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p2.goto(BASE + '/zertifikat');
    await p2.waitForSelector('#ztQr svg', { timeout: T(8000) });
    const zt = await p2.evaluate(() => ({ url: location.pathname, fp: document.querySelector('#ztFp').textContent.trim(),
      dl: document.querySelector('#ztDownload').getAttribute('href'), qrUrl: document.querySelector('#ztUrl').textContent,
      steps: document.querySelectorAll('#ztSteps li').length, tabs: document.querySelectorAll('.zttabs button').length }));
    assert.strictEqual(zt.url, '/app/zertifikat.html');
    assert.strictEqual(zt.fp, st.ca.fingerprint, 'Fingerabdruck auf der Seite');
    assert.match(zt.dl, /^\/zertifikat\/ca\.(crt|mobileconfig)$/, 'Download-Link');
    assert.match(zt.qrUrl, new RegExp(`^http://[^/]+:${st.httpPort}/zertifikat$`), 'QR-Code führt per HTTP zu dieser Seite: ' + zt.qrUrl);
    assert.ok(zt.steps >= 3 && zt.tabs === 3, 'Anleitung für Android, iPhone/iPad, Windows');
    const dl = await p2.evaluate(async (h) => { const r = await fetch(h); return { s: r.status, t: r.headers.get('content-type'), n: (await r.arrayBuffer()).byteLength }; }, '/zertifikat/ca.crt');
    assert.ok(dl.s === 200 && dl.t === 'application/x-x509-ca-cert' && dl.n > 200, 'Download: ' + JSON.stringify(dl));
    await p2.click('#ztTest');
    await p2.waitForFunction(() => /✓|Noch kein Vertrauen/.test(document.querySelector('#ztRes')?.textContent || ''), { timeout: T(10000) });
    if (shot) await p2.screenshot({ path: shot.replace(/\.png$/, '') + '-zertifikat.png', fullPage: true }).catch(() => {});
  } finally {
    await p2?.close().catch(() => {});
    await api('https.enable', { on: false }).catch(() => {});
  }
});

// ---------------------------------------------------------------- Paket 1 (Ideen-Sammlung 3): Bereit-Check, Erklär-Modus, Lampe finden
/** sauberes Projekt für Paket 1: neu, zwei Dimmer, Ausgang (nicht Loopback, wenn es einen gibt), mit Namen gespeichert */
let p1 = null;
await step('Bereit-Check: sauberes Projekt „Alles bereit ✓“, kaputtes (Überschneidung, Universe ohne Ausgang) mit Liste, Sprung „Beheben“ zu DMX & Eingänge, Licht-Test', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  await page.evaluate(() => window.ldc.api.call('project.new'));
  await page.waitForFunction(() => window.ldc.api.call('fixture.list').then((l) => l.length === 0).catch(() => false), { timeout: T(15000), polling: 300 });
  const a = (await api('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'P1 Links', universe: 1, address: 1, channels: 2 })).fixtures[0];
  const b = (await api('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'P1 Rechts', universe: 1, address: 3, channels: 2 })).fixtures[0];
  const io = await api('io.get');
  const plug = io.plugins.find((p) => p.name === 'ArtNet' && p.outputs.length) || io.plugins.find((p) => p.name === 'E1.31' && p.outputs.length)
    || io.plugins.find((p) => p.name !== 'Loopback' && p.name !== 'Smart Home' && p.outputs.length) || io.plugins.find((p) => p.outputs.length);
  assert.ok(plug, 'ein Ausgang zum Testen');
  await api('io.output.set', { universe: 1, index: 0, plugin: plug.name, line: 0 });
  await api('project.save', { name: 'Bereit Test' });
  await page.waitForFunction(() => window.ldc.api.call('project.info').then((i) => i.named && !i.modified), { timeout: T(10000), polling: 300 });
  await page.evaluate(() => localStorage.removeItem('ldc.ready.last'));
  p1 = { a: a.id, b: b.id };
  // Startseite: Knopf „Bereit für die Veranstaltung?“, noch nicht geprüft
  await page.click('#areas button[data-area="setup"]');
  await subnav('home');
  await page.waitForFunction(() => /Noch nicht geprüft/.test(document.querySelector('#homeReadyLast')?.textContent || ''), { timeout: T(5000) });
  await clickNow('#homeReady');
  await page.waitForSelector('#dlgReady[open] [data-rdready]', { timeout: T(10000) });
  if (plug.name !== 'Loopback') {
    // ein Rest kann sich noch ändern (Speichern läuft nach): bis zu dreimal „Nochmal prüfen“
    for (let i = 0; i < 3 && await page.$eval('#dlgReady [data-rdready]', (e) => e.dataset.rdready) !== '1'; i++) {
      await sleep(T(800)); await clickNow('#dlgReady [data-rdagain]');
      await page.waitForSelector('#dlgReady [data-rdready]', { timeout: T(10000) });
    }
    assert.strictEqual(await page.$eval('#dlgReady [data-rdready]', (e) => e.dataset.rdready), '1',
      'sauber: ' + JSON.stringify(await page.evaluate(() => window.ldc.ready.result.issues)));
    assert.match(await page.$eval('#dlgReady .rdall', (e) => e.textContent), /Alles bereit ✓/);
  } else console.log('    (nur Loopback – „Alles bereit“ nicht prüfbar, Hinweis „kein DMX-Adapter“ erwartet)');
  const passed = await page.evaluate(() => window.ldc.ready.result.passed.map((p) => p.id));
  for (const id of ['conn.ok', 'fx.addr', 'fx.types', 'proj.saved']) assert.ok(passed.includes(id), `bestanden: ${id} (${passed})`);
  assert.ok(!(await page.$('#dlgReady .rditem.error')), 'keine Fehler');
  await clickNow('#dlgReady button[value="ok"]');
  await page.waitForFunction(() => /Zuletzt geprüft/.test(document.querySelector('#homeReadyLast')?.textContent || ''), { timeout: T(3000) });
  assert.ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('ldc.ready.last'))?.at), 'letzte Prüfung gemerkt');
  // kaputt: Überschneidung (Adresse 4 in „P1 Rechts“) und Universe 2 ohne Ausgang
  const dup = (await api('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'P1 Doppelt', universe: 1, address: 10, channels: 1 })).fixtures[0];
  await api('fixture.update', { id: dup.id, address: 4, force: true });
  if ((await api('project.info')).universes < 2) await api('io.universe.add', {});
  const nu = 2;
  await api('fixture.add', { manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', name: 'P1 Ohne Ausgang', universe: nu, address: 1, channels: 1 });
  await api('io.output.set', { universe: nu, index: 0, plugin: null }).catch(() => {});
  await page.waitForFunction((u) => window.ldc.api.call('health.get').then((h) => h.warnings.some((w) => w.kind === 'nooutput' && w.universe === u)), { timeout: T(8000), polling: 300 }, nu);
  // aus dem Werkzeug-Menü öffnen
  await clickNow('#tReady');
  await page.waitForFunction(() => document.querySelector('#dlgReady[open] [data-rdready="0"]'), { timeout: T(10000) });
  const issues = await page.evaluate(() => window.ldc.ready.result.issues);
  const ov = issues.find((x) => x.id === 'fx.overlap');
  assert.ok(ov && ov.sev === 'error' && ov.vars.a === 'P1 Rechts' && ov.vars.b === 'P1 Doppelt', 'Überschneidung: ' + JSON.stringify(issues));
  const none = issues.find((x) => x.id === 'out.none');
  assert.ok(none && none.vars.u === nu && none.sev === 'error', 'Universe ohne Ausgang: ' + JSON.stringify(issues));
  // Liste nach Schwere: Fehler zuerst, mit Text und Knopf „Beheben“
  assert.strictEqual(await page.$eval('#dlgReady .rdh', (e) => e.classList.contains('error')), true);
  assert.match(await page.$eval('#dlgReady [data-rdid="fx.overlap"]', (e) => e.textContent), /„P1 Rechts“ und „P1 Doppelt“/);
  assert.match(await page.$eval('#dlgReady [data-rdid="out.none"]', (e) => e.textContent), new RegExp(`Universe ${nu} hat keinen Ausgang`));
  // Sprung: „Beheben“ bei „kein Ausgang“ → Einrichten › DMX & Eingänge, Rückweg-Chip
  await clickNow('#dlgReady [data-rdid="out.none"] [data-rdgo]');
  await page.waitForFunction(() => !document.querySelector('#dlgReady').open && document.querySelector('#setupNav button.on')?.dataset.sub === 'io' && !document.querySelector('#setupIo').hidden, { timeout: T(5000) });
  await page.waitForFunction(() => !document.querySelector('#crumbReturn').hidden, { timeout: T(3000) });
  // „Beheben“ bei der Überschneidung → Lampe in Einrichten › Geräte
  await clickNow('#tReady');
  await page.waitForSelector('#dlgReady[open] [data-rdid="fx.overlap"] [data-rdgo]', { timeout: T(10000) });
  await clickNow('#dlgReady [data-rdid="fx.overlap"] [data-rdgo]');
  await page.waitForFunction((id) => { const tr = document.querySelector(`#fxRows tr[data-id="${id}"]`), r = tr?.getBoundingClientRect();
    return document.querySelector('#setupNav button.on')?.dataset.sub === 'patch' && r && r.top >= 0 && r.bottom <= innerHeight; }, { timeout: T(5000) }, dup.id);
  // Licht-Test aus dem Fenster: Lampen blinken nacheinander, Leiste mit Namen
  await clickNow('#tReady');
  await page.waitForSelector('#dlgReady[open] [data-rdtest]', { timeout: T(10000) });
  await clickNow('#dlgReady [data-rdtest]');
  await page.waitForFunction(() => window.ldc.lampFind.active?.mode === 'test' && !document.querySelector('#lfBar').hidden && /P1 /.test(document.querySelector('#lfBar [data-lfname]').textContent), { timeout: T(5000) });
  await clickNow('#lfBar [data-lf="close"]');
  await page.waitForFunction(() => !window.ldc.lampFind.active && document.querySelector('#lfBar').hidden, { timeout: T(3000) });
});

await step('Erklär-Modus: ⓘ an „Universe“ (Geräte) öffnet die Erklärung, „Alle Begriffe“ in der Hilfe, Suche Strg+K findet Begriffe, Schalter „Erklärungen zeigen“ blendet aus und ein', async () => {
  await page.click('#areas button[data-area="setup"]');
  await subnav('patch');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.explain')), null, 'Vorgabe: an (nichts gespeichert)');
  await page.waitForSelector('#setupPatch thead .gtip[data-gterm="universe"]', { timeout: T(3000) });
  await page.waitForSelector('#crumbTerm .gtip[data-gterm="address"]', { timeout: T(3000) });
  await page.evaluate(() => document.querySelector('#setupPatch thead .gtip[data-gterm="universe"]').scrollIntoView({ block: 'center' }));
  await page.click('#setupPatch thead .gtip[data-gterm="universe"]');
  await page.waitForFunction(() => /DMX-Strang mit 512 Kanälen/.test(document.querySelector('.itippop')?.textContent || ''), { timeout: T(3000) });
  assert.strictEqual(await page.$eval('.itippop .itiptitle', (e) => e.textContent), 'Universe');
  await page.click('.itippop [data-gloss-open]');
  await page.waitForSelector('#dlgHelp[open] #hlBody details.gloss[data-gterm="universe"][open]', { timeout: T(3000) });
  assert.ok((await page.$$eval('#hlBody details.gloss', (l) => l.length)) >= 25, 'Begriffsliste');
  // Suche in der Hilfe filtert die Begriffe
  await setVal('#hlSearch', 'Kollektion');
  await page.waitForFunction(() => { const v = [...document.querySelectorAll('#hlBody details.gloss')].filter((d) => !d.hidden).map((d) => d.dataset.gterm); return v.includes('collection') && !v.includes('universe'); }, { timeout: T(3000) });
  await clickNow('#dlgHelp button[value="ok"]');
  await page.waitForFunction(() => !document.querySelector('#dlgHelp').open, { timeout: T(3000) });
  // Hilfe › 📖 Begriffe
  await page.click('#tMenu'); await clickNow('#menu button[data-m="help"]');
  await page.waitForSelector('#dlgHelp[open] #hlTerms', { timeout: T(3000) });
  await clickNow('#hlTerms');
  await page.waitForSelector('#hlBody details.gloss[data-gterm="chaser"]', { timeout: T(3000) });
  await clickNow('#dlgHelp button[value="ok"]');
  // Strg+K findet Begriffe
  await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
  await page.waitForSelector('#dlgPalette[open]', { timeout: T(3000) });
  await page.keyboard.type('Chaser');
  await page.waitForFunction(() => [...document.querySelectorAll('#palList button')].some((b) => /Begriff/.test(b.querySelector('.pl-kind')?.textContent) && /Ablauf/.test(b.textContent)), { timeout: T(3000) });
  await page.keyboard.press('Escape');
  // Schalter je Gerät: aus → keine ⓘ, an → wieder da
  await openSettings('geraet');
  assert.strictEqual(await page.$eval('#stExplain', (e) => e.checked), true);
  await page.click('#stExplain');
  await page.waitForFunction(() => !document.querySelector('.gtip.gmark') && localStorage.getItem('ldc.explain') === '0', { timeout: T(3000) });
  await closeSettings();
  await sleep(T(400));
  assert.ok(!(await page.$('#setupPatch thead .gtip')), 'aus: keine ⓘ an den Spalten');
  await openSettings('geraet');
  await page.click('#stExplain');
  await closeSettings();
  await page.waitForSelector('#setupPatch thead .gtip[data-gterm="address"]', { timeout: T(3000) });
});

await step('Lampe finden: „Wo hängt sie?“ platziert zwei Lampen per Antippen im Grundriss (gespeichert, Rückgängig), „Welche Lampe ist das?“ markiert die gewählte in Geräte', async () => {
  assert.ok(p1, 'Projekt aus dem Bereit-Check');
  await page.click('#areas button[data-area="room"]');
  await page.waitForSelector('#roomFind', { visible: true, timeout: T(5000) });
  await clickNow('#roomFind');
  await page.waitForSelector('#dlgLampFind[open] [data-lfgo="where"]', { timeout: T(5000) });
  await clickNow('#dlgLampFind [data-lfgo="where"]');
  await page.waitForFunction(() => window.ldc.lampFind.active?.mode === 'where' && window.ldc.stage.mode === 'plan' && !!window.ldc.stage.placeMode, { timeout: T(5000) });
  const first = await page.evaluate(() => window.ldc.lampFind.active);
  assert.strictEqual(first.i, 0);
  // zwei Stellen im Grundriss antippen (Maus; Touch geht denselben Weg über Pointer-Ereignisse)
  const box = await page.$eval('#stage', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const taps = [[box.x + box.w * 0.4, box.y + box.h * 0.35], [box.x + box.w * 0.6, box.y + box.h * 0.55]];
  const want = [];
  for (const [x, y] of taps) {
    want.push(await page.evaluate((cx, cy) => { const s = window.ldc.stage, r = s.canvas.getBoundingClientRect(); const [wx, wz] = s.unpp(cx - r.left, cy - r.top); return [wx, wz]; }, x, y));
    const before = await page.evaluate(() => window.ldc.lampFind.active.placed);
    await page.mouse.click(x, y);
    await page.waitForFunction((n) => (window.ldc.lampFind.active?.placed ?? 99) > n || !window.ldc.lampFind.active, { timeout: T(3000) }, before);
  }
  const ids = await page.evaluate(() => window.ldc.api.call('fixture.list').then((l) => l.filter((f) => !f.pool).sort((a, b) => a.universe - b.universe || a.address - b.address).map((f) => f.id)));
  // gespeichert im Projekt (Raum, Schlüssel „simulator“)
  await page.waitForFunction((id0, id1, w) => window.ldc.api.call('project.extra.get', { key: 'simulator' }).then((r) => {
    const f = r.value?.fixtures || {}, near = (p, q) => p && Math.abs(p.x - q[0]) < 0.06 && Math.abs(p.z - q[1]) < 0.06;
    return near(f[String(id0)], w[0]) && near(f[String(id1)], w[1]);
  }), { timeout: T(5000), polling: 300 }, ids[0], ids[1], want);
  // Rückgängig: zweite Lampe wieder an den alten Platz, wieder an der Reihe
  const posBefore = await page.evaluate((id) => { const f = window.ldc.st.show.fixtures.find((x) => x.id === 'fx' + id); return [f.x, f.z]; }, ids[1]);
  assert.ok(Math.abs(posBefore[0] - want[1][0]) < 0.06, 'zweite Lampe im Raumbild am getippten Platz');
  await clickNow('#lfBar [data-lf="undo"]');
  await page.waitForFunction((id) => window.ldc.lampFind.active?.i === 1 && window.ldc.lampFind.active.id === id && window.ldc.lampFind.active.placed === 1, { timeout: T(3000) }, ids[1]);
  await page.mouse.click(taps[1][0], taps[1][1]);
  await page.waitForFunction(() => window.ldc.lampFind.active?.placed === 2, { timeout: T(3000) });
  await clickNow('#lfBar [data-lf="close"]');
  await page.waitForFunction(() => !window.ldc.lampFind.active && !window.ldc.stage.placeMode, { timeout: T(3000) });
  // Welche Lampe ist das? – aus Einrichten › Geräte, schneller Takt; bei der zweiten anhalten und „Diese!“
  await page.evaluate(() => { window.ldc.lampFind.dwell = 700; });
  try {
    await page.click('#areas button[data-area="setup"]');
    await subnav('patch');
    await clickNow('#fxFind');
    await page.waitForSelector('#dlgLampFind[open] [data-lfgo="which"]', { timeout: T(5000) });
    await clickNow('#dlgLampFind [data-lfgo="which"]');
    await page.waitForFunction(() => window.ldc.lampFind.active?.mode === 'which' && window.ldc.lampFind.active.i >= 1, { timeout: T(8000) });
    await clickNow('#lfBar [data-lf="pause"]');
    const cur = await page.evaluate(() => window.ldc.lampFind.active);
    assert.match(await page.$eval('#lfBar [data-lfname]', (e) => e.textContent), new RegExp(cur.name));
    await clickNow('#lfBar [data-lf="this"]');
    await page.waitForFunction((id) => !window.ldc.lampFind.active && document.querySelector(`#fxRows tr[data-id="${id}"]`)?.classList.contains('marked')
      && document.querySelector(`#fxRows tr[data-id="${id}"] input.mk`).checked && document.querySelectorAll('#fxRows tr.marked').length === 1, { timeout: T(5000) }, cur.id);
    await clickNow('#fxSelNone');
  } finally {
    await page.evaluate(() => { window.ldc.lampFind.stop(); window.ldc.lampFind.dwell = 3200; }).catch(() => {});
  }
  await page.click('#areas button[data-area="play"]');
});

await step('Sprache: Englisch per ?lang=en (Bereiche, Menü, Live, Fehlersuche), zurück auf Deutsch über ☰ › 🌐', async () => {
  const ready = () => page.waitForFunction(() => window.ldc?.api?.connected && window.ldc.st.show?.fixtures?.length > 0 && !window.ldc.dbg().loading, { timeout: T(15000) });
  await page.goto(BASE + '/app/?lang=en'); await ready();
  assert.strictEqual(await page.evaluate(() => document.documentElement.lang), 'en');
  const areas = await page.$$eval('#areas button', (l) => l.map((b) => b.textContent.trim()));
  assert.deepStrictEqual(areas.slice(0, 5), ['Operate', 'Cue list', 'Live', 'Setup', 'Room'], 'Bereiche: ' + areas);
  await page.click('#areas button[data-area="live"]');
  await page.waitForFunction(() => /fixtures (are lit|lit)|of \d+ fixtures/i.test(document.querySelector('#tsSum')?.textContent || ''), { timeout: T(5000) })
    .catch(async () => assert.fail('Fehlersuche englisch: ' + await page.$eval('#tsSum', (e) => e.textContent)));
  // Meldungen vom Server kommen deutsch und werden beim Anzeigen übersetzt (fest und mit Namen darin)
  assert.strictEqual(await page.evaluate(() => window.ldc.api.call('function.get', { id: 987654 }).catch((e) => e.message)), 'Function not found');
  assert.strictEqual(await page.evaluate(() => window.ldc.api.call('function.get', {}).catch((e) => e.message)), '"id" missing');
  // Hilfe auf Englisch
  await page.click('#tMenu'); await clickNow('#menu button[data-m="help"]');
  await page.waitForFunction(() => /fixture|Operate|Setup/i.test(document.querySelector('#hlBody')?.textContent || ''), { timeout: T(5000) });
  await page.keyboard.press('Escape');
  // bleibt beim Neuladen englisch (gemerkt), Sprachwahl im Menü
  await page.goto(BASE + '/app/'); await ready();
  assert.strictEqual(await page.$eval('#areas button[data-area="play"]', (b) => b.textContent.trim()), 'Operate');
  await page.click('#tMenu'); await clickNow('#menu button[data-m="settings"]');
  await page.waitForSelector('#dlgSettings[open]', { timeout: T(5000) });
  assert.strictEqual(await page.$eval('#langSel', (s) => s.value), 'en');
  await Promise.all([page.waitForNavigation({ timeout: T(15000) }), page.select('#langSel', 'de')]);
  await ready();
  assert.strictEqual(await page.$eval('#areas button[data-area="play"]', (b) => b.textContent.trim()), 'Bedienen');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('ldc.lang')), 'de');
});

// ---------------------------------------------------------------- Paket 2 (Ideen-Sammlung 3): Einrichtungs-Assistent und Stimmungs-Pakete
await step('Assistent „In 5 Minuten zum Licht“: leeres Projekt → 2 Lampentypen, Ausgang, Adressen ohne Überschneidung, Gruppen, Grundstimmungen, Layout „Automatisch“, Test, Speichern, Bereit-Check ✓', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  await api('project.new');
  await page.waitForFunction(() => window.ldc.api.call('fixture.list').then((l) => l.length === 0).catch(() => false), { timeout: T(15000), polling: 300 });
  await page.click('#areas button[data-area="play"]');
  // leeres Projekt: Bedienen bietet den Assistenten an
  await page.waitForSelector('#pads [data-emptycard] [data-rigwizard]', { timeout: T(10000) });
  await clickNow('#pads [data-emptycard] [data-rigwizard]');
  await page.waitForSelector('#dlgRig[open] [data-rwstep="0"]', { timeout: T(5000) });
  // 1. Raum: schnell gewählt
  await clickNow('#dlgRig [data-rwroompick="kleinkunst"]');
  await page.waitForFunction(() => window.ldc.rigWizard.state.env.key === 'kleinkunst' && !!window.ldc.rigWizard.state.env.venue, { timeout: T(3000) });
  await clickNow('#dlgRig [data-rwnext]');
  // 2. Lampen: Suche in der Bibliothek + „weiß ich nicht“ (RGBW-PAR); Weiter erst mit Lampen
  await page.waitForSelector('#dlgRig [data-rwq]', { timeout: T(5000) });
  assert.ok(await page.$eval('#dlgRig [data-rwnext]', (b) => b.disabled), 'ohne Lampen kein Weiter');
  await page.type('#dlgRig [data-rwq]', 'super strobe');
  await page.waitForSelector('#dlgRig [data-rwhit="0"]', { timeout: T(10000) });
  await clickNow('#dlgRig [data-rwhit="0"]');
  await page.waitForSelector('#dlgRig [data-rwtype="0"]', { timeout: T(5000) });
  await clickNow('#dlgRig [data-rwgeneric]');
  await clickNow('#dlgRig [data-rwgen="rgbw"]');
  await page.waitForSelector('#dlgRig [data-rwtype="1"]', { timeout: T(5000) });
  await clickNow('#dlgRig [data-rwtype="1"] [data-rwcnt="1"]');   // 3 RGBW-PARs
  const types = await page.evaluate(() => window.ldc.rigWizard.state.types.map((x) => [x.model, x.count, x.zone, x.channels]));
  assert.strictEqual(types.length, 2, JSON.stringify(types));
  assert.deepStrictEqual(types[1], ['Generic RGBW', 3, 'front', 4]);
  // Foto vom Typenschild: bleibt im Browser (Objekt-URL)
  const input = await page.$('#dlgRig [data-rwphoto]');
  const png = '/tmp/ldc-p2-plate.png';
  (await import('node:fs')).writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  await input.uploadFile(png);
  await page.waitForFunction(() => /^blob:/.test(document.querySelector('#dlgRig [data-rwimg]')?.src || ''), { timeout: T(3000) });
  await clickNow('#dlgRig [data-rwnext]');
  // 3. Anschluss: Art-Net (sonst sACN, sonst später + Loopback über die API)
  await page.waitForSelector('#dlgRig [name="rwconn"]', { timeout: T(5000) });
  const conn = await page.evaluate(() => { const ok = (v) => { const r = document.querySelector(`#dlgRig [name="rwconn"][value="${v}"]`); return r && !r.disabled; };
    const v = ok('artnet') ? 'artnet' : ok('sacn') ? 'sacn' : 'none'; const r = document.querySelector(`#dlgRig [name="rwconn"][value="${v}"]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); return v; });
  await clickNow('#dlgRig [data-rwnext]');
  // 4. Adressen: fortlaufend, ohne Überschneidung, Liste mit Adresse an der Lampe
  await page.waitForSelector('#dlgRig [data-rwnooverlap]', { timeout: T(10000) });
  const plan = await page.evaluate(() => window.ldc.rigWizard.state.plan.lamps.map((l) => [l.universe, l.address, l.channels]));
  assert.strictEqual(plan.length, 5, JSON.stringify(plan));
  for (let i = 1; i < plan.length; i++) assert.strictEqual(plan[i][1], plan[i - 1][1] + plan[i - 1][2], 'fortlaufend: ' + JSON.stringify(plan));
  assert.strictEqual(await page.$$eval('#dlgRig .rwaddr tbody tr', (l) => l.length), 5);
  await clickNow('#dlgRig [data-rwnext]');
  // 5. Gruppen & Grundstimmungen: Vorschau mit Farbfeldern, Paket wählen, eine Szene abwählen
  await page.waitForSelector('#dlgRig [data-rwpack="service"]', { timeout: T(10000) });
  await clickNow('#dlgRig [data-rwpack="concert"]');
  await page.waitForSelector('#dlgRig [data-rwpack="concert"][aria-checked="true"]', { timeout: T(3000) });
  const groupsPlanned = await page.$$eval('#dlgRig [data-rwgroup]', (l) => l.map((x) => x.closest('label').querySelector('.mpname').textContent));
  assert.ok(groupsPlanned.length >= 2, 'Gruppen nach Typ: ' + groupsPlanned);
  assert.ok(await page.$$eval('#dlgRig [data-rwitem^="scene:"]', (l) => l.length) >= 5, 'Szenen in der Vorschau');
  assert.ok(await page.$$eval('#dlgRig .mpitem .scsw.k-color', (l) => l.length) >= 3, 'Farbfelder');
  await page.evaluate(() => { const c = document.querySelector('#dlgRig [data-rwitem="scene:ballad"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await clickNow('#dlgRig [data-rwapply]');
  // 6. Test: alles angelegt
  await page.waitForSelector('#dlgRig [data-rwapplied]', { timeout: T(60000) });
  const fx = await api('fixture.list');
  assert.strictEqual(fx.length, 5);
  const byU = new Map();
  for (const f of fx) for (let c = 0; c < f.channels; c++) { const k = f.universe + ':' + (f.address + c); assert.ok(!byU.has(k), 'Überschneidung bei ' + k); byU.set(k, f.id); }
  const groups = await api('group.list');
  assert.deepStrictEqual(groups.map((g) => g.name).sort(), groupsPlanned.slice().sort(), 'Gruppen wie geplant');
  const fns = await api('function.list');
  const names = fns.map((f) => f.name);
  for (const n of ['Einlass', 'Strophe', 'Refrain', 'Finale', 'Ablauf Konzert']) assert.ok(names.includes(n), `${n}: ${names}`);
  assert.ok(!names.includes('Ballade'), 'abgewählte Szene fehlt');
  assert.ok(fns.some((f) => f.type === 'Sequence' || f.type === 'RGBMatrix'), 'Effekt angelegt: ' + fns.map((f) => f.type));
  const cue = await api('cue.get', { id: fns.find((f) => f.name === 'Ablauf Konzert').id });
  assert.ok(cue.steps.length >= 5 && cue.steps.every((s) => fns.some((f) => f.id === s.function)), 'Ablauf mit Szenen');
  const sim = (await api('project.extra.get', { key: 'simulator' })).value;
  assert.ok(sim.venue && sim.venue.width > 0, 'Raum gespeichert');
  assert.ok(fx.every((f) => Number.isFinite(sim.fixtures[String(f.id)]?.x)), 'alle Lampen platziert');
  await page.waitForFunction(() => window.ldc.st.layoutId === 'auto' && window.ldc.st.show.fixtures.length === 5, { timeout: T(10000) });
  if (conn === 'none') await api('io.output.set', { universe: 1, index: 0, plugin: 'Loopback', line: 0 }).catch(() => {});
  else {
    const io = await api('io.get');
    assert.ok(io.universes[0].outputs.some((o) => o.plugin === (conn === 'artnet' ? 'ArtNet' : 'E1.31')), 'Ausgang gesetzt: ' + JSON.stringify(io.universes[0].outputs));
  }
  // Leuchtet die richtige? 💡 blinkt, ✓ markiert
  const first = fx.find((f) => f.name.startsWith('LED Super Strobe') || f.address === 1) || fx[0];
  await clickNow(`#dlgRig [data-rwblink="${first.id}"]`);
  await clickNow(`#dlgRig [data-rwok="${first.id}"]`);
  await page.waitForSelector(`#dlgRig li.ok[data-rwfx="${first.id}"]`, { timeout: T(3000) });
  const second = fx.find((f) => f.id !== first.id);
  await clickNow(`#dlgRig [data-rwbad="${second.id}"]`);
  await page.waitForFunction((id) => /Adresse \d{3} und Modus/.test(document.querySelector(`#dlgRig li[data-rwfx="${id}"] .rwhint`)?.textContent || ''), { timeout: T(3000) }, second.id);
  // ungespeichert → mit Namen speichern
  assert.strictEqual((await api('project.info')).modified !== false || !(await api('project.info')).named, true, 'noch nicht gespeichert');
  await page.evaluate(() => { document.querySelector('#dlgRig [data-rwname]').value = 'Assistent Test'; });
  await clickNow('#dlgRig [data-rwsave]');
  await page.waitForSelector('#dlgRig [data-rwsaved]', { timeout: T(10000) });
  await page.waitForFunction(() => window.ldc.api.call('project.info').then((i) => i.named && !i.modified), { timeout: T(10000), polling: 300 });
  // Bereit-Check aus dem Assistenten; danach „Zurück zum Assistenten“
  await clickNow('#dlgRig [data-rwready]');
  await page.waitForSelector('#dlgReady[open] [data-rdready]', { timeout: T(10000) });
  if (conn !== 'none') {
    for (let i = 0; i < 3 && await page.$eval('#dlgReady [data-rdready]', (e) => e.dataset.rdready) !== '1'; i++) {
      await sleep(T(800)); await clickNow('#dlgReady [data-rdagain]');
      await page.waitForSelector('#dlgReady [data-rdready]', { timeout: T(10000) });
    }
    assert.strictEqual(await page.$eval('#dlgReady [data-rdready]', (e) => e.dataset.rdready), '1', 'Bereit ✓: ' + JSON.stringify(await page.evaluate(() => window.ldc.ready.result.issues)));
  } else console.log('    (kein Netzwerk-Ausgang – „Alles bereit“ nicht prüfbar)');
  const passed = await page.evaluate(() => window.ldc.ready.result.passed.map((p) => p.id));
  for (const id of ['fx.addr', 'proj.saved']) assert.ok(passed.includes(id), `bestanden: ${id} (${passed})`);
  await clickNow('#dlgReady button[value="ok"]');
  await page.waitForSelector('#rwBack:not([hidden])', { timeout: T(3000) });
  await clickNow('#rwBack');
  await page.waitForSelector('#dlgRig[open] [data-rwapplied]', { timeout: T(3000) });
  await clickNow('#dlgRig [data-rwdone]');
  await page.waitForFunction(() => !document.querySelector('#dlgRig').open, { timeout: T(3000) });
  // Einstiege: ☰ › Projekte (Admin), Erste Schritte, leere Geräte-Liste
  await page.click('#tMenu'); await clickNow('#menu button[data-m="projects"]');
  await page.waitForSelector('#dlgProjects[open] #pjWizard:not([hidden])', { timeout: T(5000) });
  await clickNow('#dlgProjects #pjWizard');
  await page.waitForFunction(() => document.querySelector('#dlgRig').open && !document.querySelector('#dlgProjects').open && window.ldc.rigWizard.state.step === 0 && !window.ldc.rigWizard.state.types.length, { timeout: T(5000) });
  await page.evaluate(() => document.querySelector('#dlgRig').close());
  assert.ok(await page.$('#dlgFirst #fsWizard[data-rigwizard]'), 'Erste Schritte: Assistent');
});

await step('Stimmungs-Paket „Gottesdienst“ auf „Unsere Kirche“: Vorschau mit Farbfeldern, Szenen, Ablauf und Effekte anlegen, Rückgängig entfernt sie wieder', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  const c = await exampleCounts('church');
  await page.evaluate(async () => {
    const { EXAMPLES } = await import('/app/sim/examples.js'); const { importSimulatorShow } = await import('/app/js/simimport.js');
    await importSimulatorShow(window.ldc.api, EXAMPLES.church.build());
  });
  await waitProject(c, 'Unsere Kirche');
  const before = (await api('function.list')).map((f) => f.id).sort((a, b) => a - b);
  // Einstieg: Einrichten › Szenen „✨ Stimmungs-Paket …“
  await page.click('#areas button[data-area="setup"]');
  await subnav('scenes');
  await page.waitForSelector('#scMood', { visible: true, timeout: T(5000) });
  await clickNow('#scMood');
  await page.waitForSelector('#dlgMood[open] [data-mppack="service"]', { timeout: T(5000) });
  await clickNow('#dlgMood [data-mppack="service"]');
  await clickNow('#dlgMood [data-mppal="violet"]');
  await page.waitForSelector('#dlgMood [data-mppal="violet"][aria-checked="true"]', { timeout: T(3000) });
  assert.match(await page.$eval('#dlgMood .mpsum', (e) => e.textContent), /15 Lampen/);
  const items = await page.$$eval('#dlgMood [data-mpitem]', (l) => l.map((x) => x.dataset.mpitem));
  assert.ok(items.includes('scene:sermon') && items.includes('cue'), items.join());
  assert.ok(await page.$$eval('#dlgMood .mpitem .scsw.k-color, #dlgMood .mpitem .scsw.k-white', (l) => l.length) >= 5, 'Farbfelder der Szenen');
  // „Predigt“ abwählen
  await page.evaluate(() => { const c = document.querySelector('#dlgMood [data-mpitem="scene:sermon"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await clickNow('#dlgMood [data-mpapply]');
  await page.waitForSelector('#dlgMood [data-mpdone]', { timeout: T(60000) });
  const after = await api('function.list');
  const made = after.filter((f) => !before.includes(f.id));
  const madeNames = made.map((f) => f.name);
  for (const n of ['Grundlicht', 'Gebet', 'Lobpreis', 'Segen', 'Ablauf Gottesdienst']) assert.ok(madeNames.some((x) => x === n || x.startsWith(n + ' (')), `${n}: ${madeNames}`);
  assert.ok(!madeNames.some((x) => /^Predigt( \(\d+\))?$/.test(x)), 'Predigt abgewählt');
  const last = (await api('project.extra.get', { key: 'moodPackUndo' })).value;
  assert.deepStrictEqual(last.functions.slice().sort((a, b) => a - b), made.map((f) => f.id).sort((a, b) => a - b), 'Rückgängig kennt genau die neuen Funktionen');
  // eine Szene mit echten Werten: Lampen leuchten (Werte > 0)
  const grund = made.find((f) => f.name === 'Grundlicht' || f.name.startsWith('Grundlicht ('));
  const sc = await api('scene.get', { id: grund.id });
  assert.ok(sc.values.some((v) => v.value > 0), 'Grundlicht hat Werte');
  // Rückgängig
  await clickNow('#dlgMood [data-mpundo="done"]');
  await page.waitForFunction((b) => window.ldc.api.call('function.list').then((l) => l.length === b), { timeout: T(20000), polling: 300 }, before.length);
  assert.deepStrictEqual((await api('function.list')).map((f) => f.id).sort((a, b) => a - b), before, 'alles wieder wie vorher');
  assert.strictEqual((await api('project.extra.get', { key: 'moodPackUndo' })).value ?? null, null);
  await page.waitForSelector('#dlgMood [data-mpapply]', { timeout: T(5000) });
  await page.evaluate(() => document.querySelector('#dlgMood').close());
});

// ---------------------------------------------------------------- Paket 3: Bediener-Modus, Probe, Spickzettel, Redner-Fernbedienung
/** Paket 3: Projekt „Unsere Kirche“ mit eigenem Ablauf (Schritte bis „Weiter“, Notizen) */
const p3Setup = async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  if (!(await api('function.list')).some((f) => f.name === 'P3 Gottesdienst')) {
    const c = await exampleCounts('church');
    await page.evaluate(async () => {
      const { EXAMPLES } = await import('/app/sim/examples.js'); const { importSimulatorShow } = await import('/app/js/simimport.js');
      await importSimulatorShow(window.ldc.api, EXAMPLES.church.build());
    });
    await waitProject(c, 'Unsere Kirche');
    const fns = await api('function.list');
    const scenes = fns.filter((f) => f.type === 'Scene');
    // Szenen mit Licht (Werte > 0), damit Probe und Raumbild etwas zeigen
    const lit = [];
    for (const s of scenes) { const sc = await api('scene.get', { id: s.id }); if (sc.values.some((v) => v.value > 0)) lit.push(s); if (lit.length >= 3) break; }
    await api('chaser.create', { name: 'P3 Gottesdienst', steps: [
      { function: lit[0].id, note: 'Einzug\nOrgel spielt, Licht langsam hoch' }, { function: lit[1].id, note: 'Begrüßung\nPastor am Pult' }, { function: lit[2].id, note: 'Predigt' }] });
    await page.waitForFunction(() => window.ldc.st.fnList?.some((f) => f.name === 'P3 Gottesdienst'), { timeout: T(10000) });
  }
  const fns = await api('function.list');
  const cue = fns.find((f) => f.name === 'P3 Gottesdienst');
  const steps = (await api('cue.get', { id: cue.id })).steps;
  const scenes = fns.filter((f) => f.type === 'Scene');
  return { api, cue, steps, free: scenes.find((s) => s.id === steps[0].function), locked: scenes.find((s) => !steps.some((x) => x.function === s.id)) };
};

await step('Bediener-Modus: Freigaben in ⚙ › Projekt, Bediener (PIN) sieht nur große Kacheln der Freigaben + Ablauf, Server sperrt den Rest; Handy, Tablet, PC', async () => {
  const { api, cue, free, locked } = await p3Setup();
  await api('auth.pin.set', { role: 'operator', pin: '5151' });
  await api('function.stopAll', { fade: 0 });
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.running)), { timeout: T(10000), polling: 300 });
  // Freigaben über die Einstellung (Admin): Bediener-Modus an, eine Szene und den Ablauf freigeben
  await openSettings('projekt');
  await page.waitForSelector('#stOpMode #opmOn', { timeout: T(5000) });
  await page.evaluate((ids) => {
    const tick = (el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); };
    tick(document.querySelector('#opmOn'));
    for (const id of ids) tick(document.querySelector(`#stOpMode [data-opmfn="${id}"]`));
  }, [free.id, cue.id]);
  await page.waitForFunction((ids) => window.ldc.api.call('project.extra.get', { key: 'operatorMode' }).then((r) => r.value?.enabled && ids.every((i) => r.value.functions.includes(i))), { timeout: T(5000), polling: 300 }, [free.id, cue.id]);
  await page.screenshot({ path: '/tmp/p3-freigaben-pc.png' });
  await closeSettings();
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('opmode'))), 'Admin sieht die normale Oberfläche');
  // Bediener auf einem zweiten Tab. Chromium läuft hier mit --single-process (kein eigener Browser-Kontext möglich): das Cookie des
  // Bedieners ersetzt das des Admins – die offene Verbindung der Hauptseite bleibt Admin, am Ende meldet sie sich wieder als Admin an
  const p2 = await browser.newPage();
  const errs2 = []; p2.on('pageerror', (e) => errs2.push(e.message));
  try {
    await p2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p2.goto(BASE + '/app/');
    await p2.waitForFunction(() => window.ldc?.api.connected, { timeout: T(15000) });
    // ohne Gastzugang (früherer Schritt) fragt die Seite gleich nach der Anmeldung – wie ein Ehrenamtlicher mit der Bediener-PIN
    const asked = await p2.waitForSelector('#dlgLogin[open]', { timeout: T(5000) }).then(() => true).catch(() => false);
    if (asked) { await p2.type('#lgPin', '5151'); await p2.click('#lgOk'); } else await p2.evaluate((pin) => window.ldc.api.login({ pin }), '5151');
    await p2.waitForFunction(() => window.ldc.api.role === 'operator' && document.body.classList.contains('opmode') && document.querySelector('#opView [data-opcue]') && !document.querySelector('dialog[open]'), { timeout: T(15000) })
      .catch(async (e) => { console.log('    Bediener-Seite:', asked, await p2.evaluate(() => JSON.stringify({ role: window.ldc.api.role, op: document.body.className, dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.id + ':' + d.textContent.slice(0, 80)) }))); throw e; });
    const shown = await p2.evaluate(() => ({ tiles: [...document.querySelectorAll('#opView [data-opfn]')].map((b) => Number(b.dataset.opfn)),
      cues: [...document.querySelectorAll('#opView [data-opcue]')].map((b) => Number(b.dataset.opcue)), header: getComputedStyle(document.querySelector('body > header')).display,
      bars: [...document.querySelectorAll('#opView .opbar button:not([hidden])')].map((b) => b.textContent.trim()) }));
    assert.deepStrictEqual(shown.tiles, [free.id], 'nur die freigegebene Szene');
    assert.deepStrictEqual(shown.cues, [cue.id], 'nur der freigegebene Ablauf');
    assert.strictEqual(shown.header, 'none', 'kein Einrichten, keine normale Kopfzeile');
    assert.ok(shown.bars.some((x) => /Blackout/.test(x)) && shown.bars.some((x) => /Alles aus/.test(x)), shown.bars.join());
    await p2.waitForFunction(() => /bereit|Fehler|Warnung/i.test(document.querySelector('#opView [data-opready]').textContent), { timeout: T(15000) });
    // Kachel antippen startet die Szene, Weiter startet den Ablauf
    await p2.waitForSelector(`#opView [data-opfn="${free.id}"]:not(.on)`, { timeout: T(5000) });
    await p2.tap(`#opView [data-opfn="${free.id}"]`);
    await page.waitForFunction((id) => window.ldc.api.call('function.list').then((l) => l.find((f) => f.id === id)?.running), { timeout: T(5000), polling: 200 }, free.id);
    await p2.tap(`#opView [data-opcue="${cue.id}"] [data-opcueact="go"]`);
    await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((c) => c.running && c.step === 0), { timeout: T(5000), polling: 200 }, cue.id);
    await p2.waitForFunction(() => /Einzug/.test(document.querySelector('#opView .opnow b').textContent) && /Orgel/.test(document.querySelector('#opView .opnote')?.textContent || ''), { timeout: T(5000) });
    // Server: nicht Freigegebenes geht auch per API nicht
    const denied = await p2.evaluate((id) => window.ldc.api.call('function.start', { id }).then(() => 'ok', (e) => e.code), locked.id);
    assert.strictEqual(denied, 'forbidden');
    for (const [name, vp] of [['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet-hoch', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
      ['tablet-quer', { width: 1180, height: 820, isMobile: true, hasTouch: true }], ['pc', { width: 1280, height: 800, hasTouch: true }]]) {
      await p2.setViewport(vp); await sleep(400);
      // nichts ragt aus dem Bild, Knöpfe groß genug zum Tippen
      const lay = await p2.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
        small: [...document.querySelectorAll('#opView button:not([hidden])')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 40).map((b) => b.textContent.trim()) }));
      assert.ok(lay.over <= 1, `${name}: seitlich zu breit (${lay.over})`);
      assert.deepStrictEqual(lay.small, [], `${name}: zu kleine Knöpfe`);
      await p2.screenshot({ path: `/tmp/p3-bediener-${name}.png` });
    }
    // Abmelden zeigt wieder die Gast-Ansicht (ohne Bediener-Modus)
    await api('function.stop', { id: free.id }); await api('cue.stop', { id: cue.id });
    assert.deepStrictEqual(errs2, []);
  } finally {
    await p2.close();
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), ADMIN_PW);
    await page.waitForFunction(() => window.ldc.api.connected && window.ldc.api.role === 'admin', { timeout: T(10000) });
  }
});

await step('Bediener-Modus auf diesem Gerät: ⚙ › Dieses Gerät schaltet die einfache Ansicht, Verlassen ✕ (Admin)', async () => {
  await openSettings('geraet');
  await page.evaluate(() => { const c = document.querySelector('#stOpDevice'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await closeSettings();
  await page.waitForFunction(() => document.body.classList.contains('opmode') && !document.querySelector('#opView').hidden && !document.querySelector('#opView [data-opexit]').hidden, { timeout: T(5000) });
  await clickNow('#opView [data-opexit]');
  await page.waitForFunction(() => !document.body.classList.contains('opmode') && localStorage.getItem('ldc.opmode') === '0', { timeout: T(5000) });
});

await step('🎭 Probe im Ablauf: Weiter/Zurück nur im Browser – Ausgabe (Universe) unverändert, Raumbild zeigt den Schritt, Notizen groß, Blind-Leiste', async () => {
  const { api, cue, steps } = await p3Setup();
  await api('function.stopAll', { fade: 0 });
  await page.waitForFunction(() => window.ldc.api.call('function.list').then((l) => !l.some((f) => f.running)), { timeout: T(10000), polling: 300 });
  await page.click('#areas button[data-area="cue"]');
  await page.evaluate((id) => window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: id })), cue.id);
  await page.waitForFunction((id) => window.ldc.st && document.querySelector('#cueSel').value === String(id) && document.querySelectorAll('#cueList li[data-step]').length === 3, { timeout: T(5000) }, cue.id);
  const before = await api('universe.values', { universe: 1 });
  await clickNow('#cueProbe');
  await page.waitForFunction(() => document.body.classList.contains('cue-probe'), { timeout: T(3000) });
  await clickNow('#cueGo');
  await page.waitForFunction(() => /^1\./.test(document.querySelector('#cueCur').textContent) && /Einzug/.test(document.querySelector('#cueCurNote').textContent) && window.ldc.st.preview?.probe, { timeout: T(3000) });
  assert.match(await page.$eval('#cueCurNotes', (e) => e.textContent), /Orgel spielt/);
  await page.waitForFunction(() => /Probe/.test(document.querySelector('#sfBands').textContent), { timeout: T(3000) });
  // Raumbild zeigt den Schritt: die Vorschau hat Werte, die Ausgabe von QLC+ nicht
  assert.ok(await page.evaluate(() => { const s = window.ldc.st; return s.show.fixtures.some((f) => s.preview.get(f.universe).some((v) => v > 0)); }), 'Vorschau mit Licht');
  assert.ok(await page.$('#areaCue .cuecard.cur .cueprobepv .sfmini'), 'Mini-Vorschau unter „Jetzt“');
  await page.screenshot({ path: '/tmp/p3-probe-pc.png' });
  await clickNow('#cueGo'); await clickNow('#cueGo');
  await page.waitForFunction(() => /^3\./.test(document.querySelector('#cueCur').textContent), { timeout: T(3000) });
  await clickNow('#cueBack');
  await page.waitForFunction(() => /^2\./.test(document.querySelector('#cueCur').textContent), { timeout: T(3000) });
  await sleep(T(500));
  const after = await api('universe.values', { universe: 1 });
  assert.deepStrictEqual(after.values, before.values, 'Ausgabe unverändert');
  assert.strictEqual((await api('cue.get', { id: cue.id })).running, false, 'Ablauf läuft nicht');
  // Handy
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 }); await sleep(500);
  await page.screenshot({ path: '/tmp/p3-probe-handy.png' });
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 }); await sleep(300);
  await clickNow('#cueProbe');
  await page.waitForFunction(() => !document.body.classList.contains('cue-probe') && !window.ldc.st.preview, { timeout: T(3000) });
  assert.strictEqual(steps.length, 3);
});

await step('🗒 Spickzettel: Druckvorschau enthält alle Schritte mit Hinweis, „Start ▶“/„Weiter ▶“ und Notizen; große Schrift', async () => {
  const { cue } = await p3Setup();
  await clickNow('#cueCheat');
  await page.waitForSelector('#dlgPrint[open] [data-what="cheat"].on', { timeout: T(5000) });
  const txt = async () => page.evaluate(() => document.querySelector('#dlgPrint iframe').contentDocument?.body?.innerText || '');
  await page.waitForFunction(() => /Spickzettel/.test(document.querySelector('#dlgPrint iframe').contentDocument?.body?.innerText || ''), { timeout: T(10000) });
  await page.evaluate((id) => { const s = document.querySelector('#dlgPrint [data-sel="cue"]'); s.value = String(id); s.dispatchEvent(new Event('change', { bubbles: true })); }, cue.id);
  await page.waitForFunction(() => /P3 Gottesdienst/.test(document.querySelector('#dlgPrint iframe').contentDocument?.body?.innerText || ''), { timeout: T(5000) });
  const t1 = await txt();
  for (const w of ['Einzug', 'Begrüßung', 'Predigt', 'Start ▶', 'Weiter ▶', 'Orgel spielt']) assert.ok(t1.includes(w), `${w} fehlt: ${t1.slice(0, 300)}`);
  assert.strictEqual(await page.evaluate(() => document.querySelector('#dlgPrint iframe').contentDocument.querySelectorAll('table.cheat tbody tr').length), 3);
  await page.evaluate(() => { const s = document.querySelector('#dlgPrint [data-o="size"]'); s.value = 'large'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => /13pt/.test(document.querySelector('#dlgPrint iframe').srcdoc), { timeout: T(3000) });
  await page.screenshot({ path: '/tmp/p3-spickzettel.png' });
  await page.evaluate(() => { const s = document.querySelector('#dlgPrint [data-o="size"]'); s.value = 'normal'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.evaluate(() => document.querySelector('#dlgPrint').close());
});

await step('📣 Redner-Fernbedienung: anlegen (QR, PIN), Seite am Handy mit PIN, Weiter/Zurück schalten den Ablauf, Neu erzeugen sperrt den alten Link', async () => {
  const { api, cue } = await p3Setup();
  await api('cue.stop', { id: cue.id }); await sleep(T(300));
  for (const r of (await api('remote.list')).remotes) await api('remote.delete', { id: r.id });
  await clickNow('#cueRemote');
  await page.waitForSelector('#dlgRemote[open] [data-rmcreate]', { timeout: T(5000) });
  await page.evaluate((id) => { const s = document.querySelector('#dlgRemote [data-rmcue]'); s.value = String(id); }, cue.id);
  await clickNow('#dlgRemote [data-rmcreate]');
  await page.waitForSelector('#dlgRemote [data-rmfresh] [data-rmqr] svg', { timeout: T(5000) });
  const pin = await page.$eval('#dlgRemote [data-rmpin]', (e) => e.textContent.trim());
  const url = await page.$eval('#dlgRemote [data-rmurl]', (e) => e.href);
  assert.match(pin, /^\d{4}$/); assert.match(url, /\/app\/redner\.html#[A-Za-z0-9_-]{40,}$/);
  await page.screenshot({ path: '/tmp/p3-fernbedienung-einrichten.png' });
  const p2 = await browser.newPage();   /* die Redner-Seite schickt keine Cookies (credentials: 'omit') */
  const errs2 = []; p2.on('pageerror', (e) => errs2.push(e.message)); p2.on('console', (m) => { if (m.type() === 'error' && !/401|404|410|429/.test(m.text())) errs2.push(m.text()); });
  try {
    await p2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p2.goto(url.replace(/^https?:\/\/[^/]+/, BASE));
    await p2.waitForSelector('[data-pin]', { timeout: T(10000) }).catch(async (e) => { console.log('    Redner-Seite:', await p2.evaluate(() => document.body.innerText).catch(() => '?'), errs2); throw e; });
    await p2.type('[data-pin]', '0000'); await p2.click('.rdok');
    await p2.waitForFunction(() => /falsch/i.test(document.querySelector('[data-err]').textContent), { timeout: T(5000) });
    await p2.$eval('[data-pin]', (e) => { e.value = ''; });
    await p2.type('[data-pin]', pin); await p2.click('.rdok');
    await p2.waitForSelector('[data-act="go"]', { timeout: T(5000) });
    await p2.waitForFunction(() => document.querySelector('.rdconn').classList.contains('ok'), { timeout: T(5000) });
    await p2.tap('[data-act="go"]');
    await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((c) => c.running && c.step === 0), { timeout: T(5000), polling: 200 }, cue.id);
    await p2.waitForFunction(() => /Einzug/.test(document.querySelector('[data-cur]').textContent) && /Orgel/.test(document.querySelector('[data-curnote]').textContent), { timeout: T(5000) });
    await sleep(T(500));
    await p2.tap('[data-act="go"]');
    await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((c) => c.step === 1), { timeout: T(5000), polling: 200 }, cue.id);
    await p2.waitForFunction(() => /Begrüßung/.test(document.querySelector('[data-cur]').textContent) && /Predigt/.test(document.querySelector('[data-next]').textContent), { timeout: T(5000) });
    await sleep(T(500)); await p2.screenshot({ path: '/tmp/p3-redner-handy.png' });
    await sleep(T(500));
    await p2.tap('[data-act="back"]');
    await page.waitForFunction((id) => window.ldc.api.call('cue.get', { id }).then((c) => c.step === 0), { timeout: T(5000), polling: 200 }, cue.id);
    await p2.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true }); await sleep(400);
    await p2.screenshot({ path: '/tmp/p3-redner-quer.png' });
    await p2.setViewport({ width: 820, height: 1180, isMobile: true, hasTouch: true }); await sleep(400);
    await p2.screenshot({ path: '/tmp/p3-redner-tablet.png' });
    // Neu erzeugen: die Seite fällt auf „PIN neu eingeben“ bzw. ungültigen Link zurück
    const id = (await api('remote.list')).remotes[0].id;
    await api('remote.regenerate', { id });
    await p2.waitForSelector('[data-pin]', { timeout: T(8000) });
    assert.deepStrictEqual(errs2, []);
  } finally { await p2.close(); }
  for (const r of (await api('remote.list')).remotes) await api('remote.delete', { id: r.id });
  await api('cue.stop', { id: cue.id });
  await page.evaluate(() => document.querySelector('#dlgRemote').close());
  // aufräumen: Bediener-Modus aus, PIN weg
  await api('project.extra.set', { key: 'operatorMode', value: null });
  await api('auth.pin.set', { role: 'operator', pin: null });
});

// ---------------------------------------------------------------- Paket 4: Projekt-Vorlagen und Verlauf
const p4Shots = async (name) => {
  for (const [w, h, tag] of [[390, 844, 'handy'], [820, 1180, 'tablet'], [1180, 820, 'quer'], [1280, 800, 'pc']]) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); await sleep(T(350));
    await page.screenshot({ path: `/tmp/p4-${name}-${tag}.png` });
  }
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 }); await sleep(T(200));
};
await step('📤 Vorlage exportieren: Titel, Raumbild, Herunterladen und Link mit QR-Code; 📥 in leeres Projekt mit Zuordnung übernehmen, zurücknehmen', async () => {
  const { api } = await p3Setup();
  await clickNow('#dlgProjects [data-template="export"]');
  await page.waitForSelector('#dlgTplExport[open] [data-tt]', { timeout: T(5000) });
  await page.$eval('#dlgTplExport [data-tt]', (e) => { e.value = ''; });
  await page.type('#dlgTplExport [data-tt]', 'Kirche Grundlicht');
  await page.type('#dlgTplExport [data-td]', 'Grundstimmungen für Gottesdienste');
  await page.waitForSelector('#dlgTplExport [data-tpimg] img', { timeout: T(15000) });
  await clickNow('#dlgTplExport [data-tdl]');
  await page.waitForFunction(() => /Kirche Grundlicht\.ldctemplate/.test(document.querySelector('#banner').textContent), { timeout: T(8000) });
  await clickNow('#dlgTplExport [data-tsh]');
  await page.waitForSelector('#dlgTplExport [data-share] .rmqr svg', { timeout: T(8000) });
  const link = await page.$eval('#dlgTplExport [data-turl]', (e) => e.href);
  assert.match(link, /\/api\/v2\/template\/[A-Za-z0-9_-]{16,}$/);
  const dl = await page.evaluate(async (u) => { const r = await fetch(u); return { s: r.status, n: (await r.arrayBuffer()).byteLength }; }, link.replace(/^https?:\/\/[^/]+/, ''));
  assert.strictEqual(dl.s, 200); assert.ok(dl.n > 1000);
  await p4Shots('export');
  await clickNow('#dlgTplExport [data-tunshare]');
  await page.evaluate(() => document.querySelector('#dlgTplExport').close());
  // Vorlage als Datei (wie heruntergeladen) und eigenes Projekt mit einer Lampe gleichen Typs
  const tpl = await api('project.template.export', { title: 'Kirche Grundlicht', description: 'Grundstimmungen für Gottesdienste', author: 'Unsere Kirche', preview: await page.$eval('#dlgTplExport [data-tpimg] img', (e) => e.src).catch(() => undefined) });
  fs.writeFileSync('/tmp/p4-kirche.ldctemplate', Buffer.from(tpl.data, 'base64'));
  const srcFx = (await api('fixture.list'))[0];
  await api('project.new'); await sleep(T(800));
  const own = (await api('fixture.add', { manufacturer: srcFx.manufacturer, model: srcFx.model, mode: srcFx.mode, name: 'Meine Lampe', universe: 1, address: 300 })).fixtures[0];
  await page.waitForFunction(() => window.ldc.st.show?.fixtures.length === 1, { timeout: T(10000) });
  await clickNow('#dlgProjects [data-template="import"]');
  await page.waitForSelector('#dlgTplImport[open] [data-tfile]', { timeout: T(5000) });
  await (await page.$('#dlgTplImport [data-tfile]')).uploadFile('/tmp/p4-kirche.ldctemplate');
  await page.waitForSelector('#dlgTplImport .tplcard', { timeout: T(10000) });
  assert.match(await page.$eval('#dlgTplImport h2', (e) => e.textContent), /Kirche Grundlicht/);
  assert.ok(await page.$('#dlgTplImport .tplcard img'), 'Vorschaubild');
  await p4Shots('verwenden-karte');
  await clickNow('#dlgTplImport [data-tnext]');
  await page.waitForSelector('#dlgTplImport [data-tlist] select[data-tmap]', { timeout: T(10000) });
  const rows = await page.$$eval('#dlgTplImport [data-tfx]', (ls) => ls.map((l) => ({ id: Number(l.dataset.tfx), v: l.querySelector('select').value })));
  assert.ok(rows.some((r) => r.v === String(own.id)), 'eigene Lampe gleichen Typs vorgeschlagen');
  assert.ok(rows.filter((r) => r.v === 'new').length === rows.length - 1, 'die übrigen werden neu angelegt');
  // die letzte Lampe weglassen – über das eigene Auswahlfeld (uiselect) wie ein Mensch
  const last = rows[rows.length - 1].id;
  await page.evaluate((id) => { const s = document.querySelector(`#dlgTplImport [data-tfx="${id}"] select`); s.value = 'omit'; s.dispatchEvent(new Event('change', { bubbles: true })); }, last);
  assert.match(await page.$eval(`#dlgTplImport [data-tfx="${last}"] [data-thint]`, (e) => e.textContent), /fallen weg/);
  await p4Shots('zuordnen');
  await clickNow('#dlgTplImport [data-tnext]');
  await page.waitForSelector('#dlgTplImport [data-tgo]', { timeout: T(5000) });
  assert.match(await page.$eval('#dlgTplImport .impres', (e) => e.textContent), /weggelassen/);
  await clickNow('#dlgTplImport [data-tgo]');
  await page.waitForSelector('#dlgTplImport [data-tres] li', { timeout: T(20000) });
  const fx = await api('fixture.list');
  assert.strictEqual(fx.length, rows.length - 1, 'eigene + neue Lampen, eine weggelassen');
  assert.ok(fx.some((f) => f.id === own.id && f.name === 'Meine Lampe'));
  assert.ok((await api('function.list')).some((f) => f.name === 'P3 Gottesdienst'), 'Abläufe übernommen');
  await p4Shots('ergebnis');
  await clickNow('#dlgTplImport [data-trevert]');
  await page.waitForFunction(async () => (await window.ldc.api.call('fixture.list')).length === 1 && !(await window.ldc.api.call('function.list')).length, { timeout: T(10000), polling: 300 });
  await page.evaluate(() => document.querySelector('#dlgTplImport').close());
});
await step('🕘 Verlauf: letzte Änderungen mit Name und Gerät, Filter Bereich und Suche', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  await api('project.save', { name: 'P4 Verlauf Web' });
  await api('scene.create', { name: 'Advent hell' });
  await api('scene.create', { name: 'Advent dunkel' });
  await api('project.save', {});
  await page.evaluate(() => document.querySelector('#tMenu').click());
  await clickNow('#menu button[data-m="history"]');
  await page.waitForSelector('#dlgHistory[open] [data-hlist] li[data-ac]', { timeout: T(8000) });
  const txt = await page.$eval('#dlgHistory [data-hlist]', (e) => e.textContent);
  assert.match(txt, /Szene „Advent dunkel“ angelegt/); assert.match(txt, /Lampe „Meine Lampe“ hinzugefügt|Projekt/);
  await page.evaluate(() => { const s = document.querySelector('#dlgHistory select[data-hf="area"]'); s.value = 'scene'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => { const li = [...document.querySelectorAll('#dlgHistory [data-hlist] li[data-ac]')]; return li.length >= 2 && li.every((l) => /Szene/.test(l.textContent)); }, { timeout: T(5000) });
  await page.type('#dlgHistory [data-hq]', 'hell');
  await page.waitForFunction(() => { const li = [...document.querySelectorAll('#dlgHistory [data-hlist] li[data-ac]')]; return li.length === 1 && /Advent hell/.test(li[0].textContent); }, { timeout: T(5000) });
  await p4Shots('verlauf');
  await page.evaluate(() => document.querySelector('#dlgHistory').close());
});
await step('↶ Auf Stand zurück: Unterschiede einer älteren Version, Zurücksetzen (Admin) hebt den jetzigen Stand als Version auf', async () => {
  const api = (m, p) => page.evaluate((a, b) => window.ldc.api.call(a, b), m, p);
  await sleep(1100);
  await api('scene.create', { name: 'Später dazu' });
  await api('project.save', {});
  const before = (await api('project.versions.list', { name: 'P4 Verlauf Web' })).length;
  await page.evaluate(() => document.querySelector('#tMenu').click());
  await clickNow('#menu button[data-m="history"]');
  await page.waitForSelector('#dlgHistory[open] [data-hver]:not([hidden])', { timeout: T(8000) });
  await page.evaluate(() => { document.querySelector('#dlgHistory [data-hver]').open = true; });
  // älteste Version: nur „Meine Lampe“, ohne Szenen
  await page.evaluate(() => { const li = [...document.querySelectorAll('#dlgHistory [data-hv]')].pop(); li.querySelector('[data-hdiff]').click(); });
  await page.waitForSelector('#dlgHistory .histdiff', { timeout: T(8000) });
  assert.match(await page.$eval('#dlgHistory .histdiff', (e) => e.textContent), /fallen weg/);
  await p4Shots('zurueck');
  await page.evaluate(() => { const li = [...document.querySelectorAll('#dlgHistory [data-hv]')].pop(); li.querySelector('[data-hrestore]').click(); });
  await page.waitForFunction(() => /Zurückgesetzt/.test(document.querySelector('#banner').textContent), { timeout: T(10000) });
  await page.waitForFunction(async () => !(await window.ldc.api.call('function.list')).some((f) => /Advent|Später/.test(f.name)), { timeout: T(10000), polling: 300 });
  assert.ok((await api('project.versions.list', { name: 'P4 Verlauf Web' })).length > before, 'jetziger Stand als Version');
  await page.evaluate(() => document.querySelector('#dlgHistory').close());
});

await step('keine Fehler im Browser', async () => { assert.deepStrictEqual(errors, []); });
await browser.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} Browser-Test(s) fehlgeschlagen` : `\nAlle ${results.length} Browser-Tests ok`);
process.exit(failed ? 1 : 0);
