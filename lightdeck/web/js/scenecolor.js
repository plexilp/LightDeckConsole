// LightDeck Console – Farbmuster einer Szene: welche Farben sie je Lampe erzeugt (gleiches Lichtmodell wie Raumbild und Mini-Raum,
// sim/fixtures.js evaluate), zusammengefasst zu den häufigsten Farben mit Gewicht, dazu Helligkeit. Daraus ein kleines Farbfeld
// (Swatch) für Listen: Einrichten › Szenen, Suche. Neue Datei für LightDeck Console (Apache-2.0).
//
// sceneColors() ist rein (ohne DOM) und getestet (lightdeck/tests/scenecolor.test.mjs).
// swatchHtml()/sceneSwatch() bauen das Farbfeld; die Zusammenfassung wird je Szene zwischengespeichert, solange sich Lampen und
// Werte (Objekte aus st.show, nach jedem Neuladen neu) nicht ändern.
import { evaluate, isMoving } from '../sim/fixtures.js';
import { t } from './i18n.js';

const COLOR_ROLES = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow', 'colorWheel'];
const rgbOfHex = (hex) => { const n = parseInt(String(hex).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (rgb) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** grober Name einer Farbe („blau“) – auch für die Zusammenfassung der Lieder */
export function colorName(hex) {
  const [r, g, b] = rgbOfHex(hex), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 30) return t('dunkel');
  if ((mx - mn) / mx < 0.2) return t('weiß');
  let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
  h = (h * 60 + 360) % 360;
  return h < 15 || h >= 335 ? t('rot') : h < 40 ? t('orange') : h < 70 ? t('gelb') : h < 160 ? t('grün') : h < 200 ? t('türkis')
    : h < 255 ? t('blau') : h < 290 ? t('lila') : t('pink');
}

const sat = (c) => { const mx = Math.max(...c), mn = Math.min(...c); return mx > 0 ? (mx - mn) / mx : 0; };

/**
 * Farben einer Szene.
 * @param {object[]} fixtures  Lampen wie st.show.fixtures (id, address, channels, lampColor …)
 * @param {Object<string, (number|null)[]>} values  Werte der Szene je Lampe (Show-ID → Wert je Kanal, wie st.show.functions[].values)
 * @param {{max?: number}} [o]  max: höchstens so viele Farben (Standard 4)
 * @returns {{kind: 'color'|'white'|'off'|'moving'|'empty', colors: {hex: string, weight: number, level: number}[], level: number,
 *   lit: number, total: number, moving: boolean, temp: 'warm'|'cool'|'neutral'|null}}
 *   kind: color = farbig, white = nur Weiß (Dimmer, Farbtemperatur, ungesättigt), off = alles aus, moving = nur Moving Heads ohne Licht
 *   (z. B. Positionen), empty = Szene ohne Werte. colors: nach Gewicht (Anteil der leuchtenden Lampen, Summe 1); level: mittlere
 *   Helligkeit der leuchtenden Lampen 0…1; lit/total: leuchtende / beteiligte Lampen; moving: alle beteiligten Lampen sind Moving Heads.
 */
export function sceneColors(fixtures, values, o = {}) {
  const max = o.max || 4;
  const clusters = [];   // { rgb (0…1, gewichtet aufsummiert), w, lv, white }
  let total = 0, lit = 0, allMoving = true, levelSum = 0, weightSum = 0;
  for (const f of fixtures || []) {
    const vals = values?.[f.id];
    if (!vals || !vals.some((v) => v !== null && v !== undefined)) continue;
    total++;
    if (!isMoving(f)) allMoving = false;
    const buf = new Uint8Array(512);
    f.channels.forEach((c, i) => { const a = f.address - 1 + i; if (a < 512) buf[a] = vals[i] ?? (c.role === 'dimmer' ? 255 : 0); });
    const s = evaluate(f, buf, 0.05);
    const heads = s.heads.filter((h) => h.intensity > 0.02);
    if (!heads.length) continue;
    lit++;
    const noColor = !f.channels.some((c) => COLOR_ROLES.includes(c.role));
    for (const h of heads) {
      const w = 1 / s.heads.length;   // jede Lampe zählt einmal, Mehrkopf-Lampen anteilig je Kopf
      const m = Math.max(1e-6, ...h.rgb), rgb = h.rgb.map((x) => x / m);
      const white = sat(rgb) < 0.2 || (noColor && sat(rgb) < 0.6);
      levelSum += h.intensity * w; weightSum += w;
      let best = null, bd = 0.2;
      for (const c of clusters) {
        const cr = c.rgb.map((x) => x / c.w);
        const d = Math.hypot(cr[0] - rgb[0], cr[1] - rgb[1], cr[2] - rgb[2]);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) { best = { rgb: [0, 0, 0], w: 0, lv: 0, white: true }; clusters.push(best); }
      best.rgb = best.rgb.map((x, i) => x + rgb[i] * w);
      best.w += w; best.lv += h.intensity * w; best.white = best.white && white;
    }
  }
  clusters.sort((a, b) => b.w - a.w || b.lv - a.lv);
  const top = clusters.slice(0, max), sum = top.reduce((a, c) => a + c.w, 0) || 1;
  const colors = top.map((c) => ({ hex: toHex(c.rgb.map((x) => (x / c.w) * 255)), weight: c.w / sum, level: c.lv / c.w }));
  const level = weightSum ? levelSum / weightSum : 0;
  let kind = 'color';
  if (!total) kind = 'empty';
  else if (!lit) kind = allMoving ? 'moving' : 'off';
  else if (top.every((c) => c.white)) kind = 'white';
  let temp = null;
  if (kind === 'white') {
    const avg = [0, 1, 2].map((i) => top.reduce((a, c) => a + c.rgb[i], 0) / sum);
    temp = avg[0] - avg[2] > 0.12 ? 'warm' : avg[2] - avg[0] > 0.05 ? 'cool' : 'neutral';
  }
  return { kind, colors, level, lit, total, moving: total > 0 && allMoving, temp };
}

/** Text zum Farbfeld („Hauptfarbe: blau · Helligkeit 80 %“) – für title/aria-label */
export function colorSummaryText(s) {
  if (!s) return '';
  if (s.kind === 'empty') return t('Szene ohne Werte');
  if (s.kind === 'off') return t('Alles aus');
  if (s.kind === 'moving') return t('Nur Bewegung (Moving Heads ohne Licht)');
  const main = s.kind === 'white' ? (s.temp === 'warm' ? t('Warmweiß') : s.temp === 'cool' ? t('Kaltweiß') : t('weiß')) : colorName(s.colors[0].hex);
  const more = s.colors.slice(1).filter((c) => c.weight >= 0.1).map((c) => colorName(c.hex)).filter((n, i, a) => n !== main && a.indexOf(n) === i);
  return t('Hauptfarbe: {color}', { color: main }) + (more.length ? ', ' + more.join(', ') : '')
    + ' · ' + t('Helligkeit {n} %', { n: Math.round(s.level * 100) });
}

/** CSS-Hintergrund des Farbfelds: harte Abschnitte nach Gewicht (links die Hauptfarbe) */
function swatchBackground(s) {
  if (!s.colors.length) return '';
  let at = 0;
  const stops = s.colors.map((c, i) => {
    const from = at; at = i === s.colors.length - 1 ? 100 : at + c.weight * 100;
    return `${c.hex} ${from.toFixed(1)}% ${at.toFixed(1)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/**
 * Farbfeld als HTML (dekorativ, aria-hidden). Leeres Feld mit data-scsw, wenn die Zusammenfassung (noch) fehlt.
 * @param {ReturnType<typeof sceneColors>|null} s
 * @param {number|string} [id]  QLC+-ID (zum späteren Füllen)
 */
export function swatchHtml(s, id = '') {
  const attrs = `class="scsw${s ? ' k-' + s.kind + (s.moving && s.kind !== 'moving' ? ' mv' : '') : ' pending'}" data-scsw="${id}" aria-hidden="true"`;
  if (!s) return `<i ${attrs}></i>`;
  const bg = swatchBackground(s);
  /* „aus“ über CSS (attr), nicht als Text: der Name der Zeile (textContent) bleibt nur der Szenenname */
  return `<i ${attrs} style="${bg ? `--bg:${bg};` : ''}--lv:${Math.round(s.level * 100)}%"${s.kind === 'off' || s.kind === 'empty' ? ` data-t="${t('aus')}"` : ''}></i>`;
}
/** vorhandenes Farbfeld-Element aktualisieren (ohne die Liste neu zu zeichnen) */
export function fillSwatch(el, s) {
  const tmp = document.createElement('template');
  tmp.innerHTML = swatchHtml(s, el.dataset.scsw);
  const n = tmp.content.firstElementChild;
  el.className = n.className; el.setAttribute('style', n.getAttribute('style') || '');
  if (n.dataset.t) el.dataset.t = n.dataset.t; else delete el.dataset.t;
  const host = el.closest('button, [role=option]');
  if (host) host.title = colorSummaryText(s);
}

// ---------------------------------------------------------------- Zwischenspeicher je Szene (QLC+-ID)
const cache = new Map();   // QLC+-ID → { fx, vals, s }
/** Zusammenfassung einer Szene aus der Show des Pults (st.show); null, wenn es die Szene dort (noch) nicht gibt */
export function sceneSummary(show, qlcFid) {
  const fn = show?.functions?.find((f) => f.qlcFid === qlcFid && f.type === 'scene');
  if (!fn) return null;
  const c = cache.get(qlcFid);
  if (c && c.fx === show.fixtures && c.vals === fn.values) return c.s;
  const s = sceneColors(show.fixtures, fn.values || {});
  cache.set(qlcFid, { fx: show.fixtures, vals: fn.values, s });
  return s;
}
/** nur, wenn schon berechnet (für synchrones Zeichnen ohne Rechnen) */
export function cachedSummary(show, qlcFid) {
  const c = cache.get(qlcFid);
  const fn = c && show?.functions?.find((f) => f.qlcFid === qlcFid && f.type === 'scene');
  return c && fn && c.fx === show.fixtures && c.vals === fn.values ? c.s : null;
}
export function invalidateSummary(qlcFid) { if (qlcFid === undefined) cache.clear(); else cache.delete(qlcFid); }

/**
 * Farbfelder in einem Container nachfüllen: nur sichtbare (IntersectionObserver), gerechnet in Leerlauf-Häppchen
 * (requestIdleCallback) – auch bei 100+ Szenen und 50+ Lampen bleibt die Liste flüssig.
 * @param {HTMLElement} root  Liste (Scroll-Container)
 * @param {() => object} getShow  liefert st.show
 * @returns {{scan: (force?: boolean) => void}}  scan: neue/veraltete Felder anmelden (nach dem Zeichnen, nach Neuladen der Show)
 */
export function swatchFiller(root, getShow) {
  const queue = new Set();
  let idle = 0;
  const ric = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 16));
  const run = (dl) => {
    idle = 0;
    for (const el of queue) {
      if (dl.timeRemaining() < 2) break;
      queue.delete(el);
      if (!el.isConnected) continue;
      const s = sceneSummary(getShow(), Number(el.dataset.scsw));
      if (s) { fillSwatch(el, s); el._scsw = s; }
    }
    if (queue.size) idle = ric(run, { timeout: 500 });
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { queue.add(e.target); io.unobserve(e.target); }
    if (queue.size && !idle) idle = ric(run, { timeout: 500 });
  }, { root: null, rootMargin: '200px' });
  return {
    scan(force = false) {
      const show = getShow();
      for (const el of root.querySelectorAll('[data-scsw]')) {
        const id = Number(el.dataset.scsw);
        const c = cachedSummary(show, id);
        if (c) { if (force || el._scsw !== c) { fillSwatch(el, c); el._scsw = c; } continue; }
        io.observe(el);
      }
    },
  };
}
