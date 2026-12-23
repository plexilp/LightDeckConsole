// Geräte-Prüfung für den Seiten-Durchgang (Redesign R5): Handy 390×844, Tablet hoch 820×1180, Tablet quer 1340×800, PC 1280×800.
// Je Seite (alle Unterseiten von Einrichten, Bedienen, Ablauf, Live, Raum, dazu der Szenen-Editor mit Farbverlauf): läuft etwas über den
// Rand, und welche sichtbaren Bedienelemente sind kleiner als 36 px (Ziel zum Antippen)?
// Gegen ein laufendes LightDeck Console mit Beispieldaten (z. B. nach lightdeck/dev/redesign-shots.mjs):
//   node lightdeck/dev/r5-check.mjs [--all]     (--all: auch kleine Elemente außerhalb der R5-Bausteine und des Szenen-Editors melden)
import { createRequire } from 'node:module';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(os.homedir() + '/chromeroot/tools/node_modules/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const ALL = process.argv.includes('--all');
const browser = await puppeteer.launch({ executablePath: process.env.LDC_CHROME || fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--hide-scrollbars', '--renderer-process-limit=1'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' } });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const SUBS = ['patch', 'types', 'groups', 'io', 'dmx', 'scenes', 'matrix', 'efx', 'pal', 'chaser', 'seq', 'coll', 'show', 'script', 'media', 'planner', 'songs', 'present', 'fn', 'sched'];
let bad = 0;
try {
  for (const [name, vp] of [['handy', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet-hoch', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
    ['tablet-quer', { width: 1340, height: 800, isMobile: true, hasTouch: true }], ['pc', { width: 1280, height: 800 }]]) {
    const page = await browser.newPage();
    await bridgeDialogs(page);   // eigene Rückfragen (uidialog.js) wie Browser-Dialoge
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.setViewport(vp);
    await page.goto(BASE + '/app/');
    await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 20000 });
    await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }).catch(() => {}), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
    await sleep(1500);
    const check = (label) => page.evaluate((lbl, all) => {
      const vw = document.documentElement.clientWidth, out = [], small = [];
      const area = document.querySelector('.area:not([hidden])');
      for (const el of area ? area.querySelectorAll('*') : []) {
        if (el.offsetParent === null || el.closest('.drawer, dialog, .ovfmenu, svg, canvas, .stage, .grtable, .dtch, .pgcells, .tl, .timeline, .dmxgrid')) continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.right > vw + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('[style*="overflow"], .scroll, .tablewrap, .fxtable, .cuelist, .subnav')) out.push(el.tagName + (el.id ? '#' + el.id : '') + '.' + [...el.classList].join('.'));
        const tag = el.tagName, interactive = tag === 'BUTTON' || tag === 'SELECT' || tag === 'SUMMARY' || (tag === 'INPUT' && ['checkbox', 'color', 'radio'].includes(el.type));
        if (!interactive) continue;
        const scoped = all || el.closest('.pghead, .edhead, .edtoggles, .emptycard, .morefold, #scEdit, .itip');
        if (!scoped) continue;
        /* Haken/Radio: Ziel ist das Label drumherum */
        const tgt = (tag === 'INPUT' && el.closest('label')) || el, tr = tgt.getBoundingClientRect();
        if (tr.height < 35.5 || tr.width < 35.5) small.push(`${tag}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} ${Math.round(tr.width)}×${Math.round(tr.height)} „${(tgt.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}“`);
      }
      return { lbl, out: [...new Set(out)].slice(0, 8), small: [...new Set(small)].slice(0, 12), docOver: document.documentElement.scrollWidth > vw + 1 };
    }, label, ALL);
    const report = (r) => {
      const ok = !r.out.length && !r.small.length && !r.docOver;
      if (!ok) bad++;
      console.log(`${ok ? '✔' : '✘'} ${name} ${r.lbl}${r.docOver ? ' – Seite breiter als der Bildschirm' : ''}${r.out.length ? ' – über den Rand: ' + r.out.join(', ') : ''}${r.small.length ? ' – < 36 px: ' + r.small.join(' · ') : ''}`);
    };
    const area = async (a) => { await page.evaluate((x) => document.querySelector(`#areas button[data-area="${x}"]`).click(), a); await sleep(900); };
    for (const a of ['play', 'cue', 'live', 'room']) { await area(a); report(await check(a)); }
    await area('setup');
    for (const s of SUBS) {
      await page.evaluate((x) => { const b = document.querySelector(`#setupNav button[data-sub="${x}"]`); b.click(); }, s);
      await sleep(1100);
      if (['scenes', 'matrix', 'efx', 'coll', 'pal', 'groups'].includes(s)) {   /* ersten Eintrag öffnen */
        await page.evaluate(() => document.querySelector('#areaSetup > .sub:not([hidden]) .sclist button[data-id], #areaSetup > .sub:not([hidden]) .sclist button[data-gid]')?.click());
        await sleep(1100);
      }
      if (s === 'scenes') {   /* Gruppen-Karte mit Farbverlauf aufklappen */
        await page.evaluate(() => { const g = document.querySelector('#scEdit [data-gtoggle]'); if (g && g.getAttribute('aria-expanded') !== 'true') g.click(); document.querySelector('#scEdit .scgrad')?.setAttribute('open', ''); });
        await sleep(600);
      }
      report(await check('Einrichten › ' + s));
    }
    await page.close();
  }
} finally { await browser.close(); }
console.log(bad ? `\n${bad} Ansichten mit Befunden` : '\nAlles ok');
