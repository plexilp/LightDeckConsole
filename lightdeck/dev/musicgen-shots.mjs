// Bildschirmfotos des Generators für Musik (Licht nach Musik einrichten, Show aus Musik erzeugen) gegen ein laufendes LightDeck Console.
//   node lightdeck/dev/musicgen-shots.mjs [--phone|--tablet|--landscape] [--out=/tmp/mg]   (Server: run.sh -w, Admin-Passwort LDC_ADMIN_PASSWORD)
// Lädt das Beispiel „Band“, lädt eine erzeugte WAV-Datei hoch, geht beide Assistenten durch und nimmt am Ende alles zurück.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { bridgeDialogs } from '../tests/uidialog-bridge.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require((process.env.PUPPETEER_DIR || os.homedir() + '/chromeroot/tools/node_modules') + '/puppeteer-core');
const R = os.homedir() + '/chromeroot/root';
const args = process.argv.slice(2);
const opt = (k) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : args.includes('--' + k); };
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const dev = opt('phone') ? 'phone' : opt('tablet') ? 'tablet' : opt('landscape') ? 'landscape' : 'pc';
const out = (opt('out') || '/tmp/mg') + '-' + dev;
const vp = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, tablet: { width: 820, height: 1180, isMobile: true, hasTouch: true },
  landscape: { width: 1180, height: 820, isMobile: true, hasTouch: true }, pc: { width: 1366, height: 860, hasTouch: true } }[dev];

const browser = await puppeteer.launch({
  executablePath: fileURLToPath(new URL('./chromium-reap.sh', import.meta.url)), headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--single-process', '--no-zygote', '--renderer-process-limit=1', '--num-raster-threads=1', '--autoplay-policy=no-user-gesture-required'],
  env: { ...process.env, LD_LIBRARY_PATH: `${R}/usr/lib/x86_64-linux-gnu:${R}/lib/x86_64-linux-gnu:${R}/usr/lib/chromium`, FONTCONFIG_FILE: os.homedir() + '/chromeroot/fonts.conf' },
});
const errors = [];
try {
  const page = await browser.newPage();
  await bridgeDialogs(page);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ ...vp, deviceScaleFactor: 1 });
  await page.goto(BASE + '/app/');
  await page.waitForFunction(() => window.ldc?.api.connected, { timeout: 15000 });
  await page.evaluate((pw) => window.ldc.api.login({ user: 'admin', password: pw }), process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin');
  await page.waitForFunction(() => window.ldc.api.role === 'admin', { timeout: 10000 });
  const click = (sel) => page.evaluate((x) => { const e = document.querySelector(x); if (!e) throw new Error('fehlt: ' + x); e.click(); }, sel);
  const shot = async (name) => { await new Promise((r) => setTimeout(r, 400)); await page.screenshot({ path: `${out}-${name}.png` }); console.log(`${out}-${name}.png`); };
  // Beispiel „Band“ laden (wenn noch keine Lampen da sind)
  if (!(await page.evaluate(() => window.ldc.st.show?.fixtures?.length))) {
    await click('#tMenu'); await click('#menu button[data-m="projects"]');
    await page.waitForSelector('#dlgProjects[open] button[data-m="demo"]'); await click('#dlgProjects button[data-m="demo"]');
    await page.waitForSelector('#dlgDemo[open] button[data-demo="band"]'); await click('#dlgDemo button[data-demo="band"]');
    await page.waitForFunction(() => window.ldc.st.show?.fixtures?.length > 0 && window.ldc.st.show.groups.length > 0, { timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1500));
  }
  // Test-Musik erzeugen und hochladen: 16 s leise, 16 s Aufbau, 24 s laut (Drop), 12 s leise – 120 BPM
  await page.evaluate(async () => {
    const { wavBytes } = await import('/app/js/core/musicgen.js');
    const RATE = 8000, sec = 68, n = RATE * sec, x = new Float32Array(n);
    let seed = 3; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
    const amp = (t) => (t < 16 ? 0.05 : t < 32 ? 0.05 + (t - 16) / 16 * 0.25 : t < 56 ? 0.7 : 0.06);
    for (let i = 0; i < n; i++) { const t = i / RATE; x[i] = amp(t) * (0.4 * Math.sin(2 * Math.PI * 110 * t) + 0.3 * rnd()); }
    for (let t = 0.05; t < sec; t += 0.5) { const i0 = Math.round(t * RATE); for (let j = 0; j < 240 && i0 + j < n; j++) x[i0 + j] += rnd() * amp(t) * 1.4 * Math.exp(-j / 48); }
    const r = await fetch('/api/v2/media?name=Testlied.wav', { method: 'POST', body: wavBytes(x, RATE), credentials: 'same-origin' });
    if (!r.ok) throw new Error('Hochladen: ' + r.status);
  });
  await click('#areas button[data-area="setup"]');
  await click('#setupNav button[data-sub="media"]');
  await page.waitForSelector('#setupMedia [data-musicassist]', { visible: true });
  await shot('0-medien');
  // Live-Assistent
  await click('#setupMedia [data-musicassist]');
  await page.waitForSelector('#dlgMusicAssist[open]');
  await shot('1-ton');
  for (const n of ['2-stimmung', '3-lampen', '4-vorschlag']) { await click('#dlgMusicAssist [data-next]'); await shot(n); }
  await click('#dlgMusicAssist [data-next]');
  await page.waitForSelector('#dlgMusicAssist [data-undo]', { timeout: 30000 });
  await shot('5-ergebnis');
  await click('#dlgMusicAssist [data-gopage]');
  await page.waitForSelector('#pads .widget.waudio', { timeout: 10000 }).catch(() => {});
  await shot('6-seite-musik');
  // Show aus Musik
  await click('#areas button[data-area="setup"]'); await click('#setupNav button[data-sub="media"]');
  await page.waitForSelector('#setupMedia [data-musicshow]', { visible: true });
  await click('#setupMedia [data-musicshow]');
  await page.waitForSelector('#dlgMusicShow[open]');
  await shot('7-show-optionen');
  await click('#dlgMusicShow [data-next]');
  await page.waitForSelector('#dlgMusicShow [data-tl]', { timeout: 60000 });
  await shot('8-show-vorschau');
  await page.evaluate(() => document.querySelector('#dlgMusicShow .mgsecs').scrollIntoView());
  await shot('8b-show-abschnitte');
  await page.evaluate(() => document.querySelector('#dlgMusicShow [data-tl]').scrollIntoView());
  await click('#dlgMusicShow [data-play]');
  await new Promise((r) => setTimeout(r, 2500));
  await shot('9-show-anhoeren');
  await click('#dlgMusicShow [data-play]');
  await click('#dlgMusicShow [data-next]');
  await page.waitForSelector('#dlgMusicShow [data-openshow]', { timeout: 60000 });
  await shot('10-show-ergebnis');
  await click('#dlgMusicShow [data-openshow]');
  await new Promise((r) => setTimeout(r, 2500));
  await shot('11-show-editor');
  console.log('Fehler im Browser:', JSON.stringify(errors));
} finally { await browser.close(); }
