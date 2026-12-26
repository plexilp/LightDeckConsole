// LightDeck Console – Vorschau-Streifen eines RGB-Musters für die Liste unter Einrichten › RGB-Muster.
// Neue Datei für LightDeck Console (Apache-2.0).
// Die Bilder rechnet der Server mit dem Muster selbst (API matrix.preview, ldcapi_matrixpreview.cpp: rgbMap von QLC+ auf einer Kopie
// des Musters) – im Browser läuft kein Skript. Gruppe in einer Reihe (LED-Bars): Zeit läuft nach unten, je Bild eine Zeile
// („Lauflicht“ wird zur Diagonale); Raster: Bilder nebeneinander. Beim Zeigen/Fokussieren laufen die Bilder sanft weiter
// (nicht bei „Bewegung reduzieren“). Ohne Bilder (Musik, keine Gruppe, sehr großes Raster): Verlauf aus den Farben des Musters.
import { t, tn, locale } from './i18n.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const INF = 4294967294;
export const TYPE_ICON = { script: '✨', text: '🔤', plain: '▬', image: '🖼', audio: '🎵' };

/** Zelle i eines Bildes als CSS-Farbe; null = keine Lampe an dieser Stelle */
function cell(d, f, i) {
  if (d.mask && d.mask[i] !== '1') return null;
  const hex = f.substr(i * 6, 6);
  return hex === '000000' ? '#1b1e25' : '#' + hex;
}

/**
 * Vorschau auf eine Leinwand zeichnen.
 * @param {HTMLCanvasElement} cv
 * @param {object} d  Antwort von matrix.preview
 * @param {number} [shift]  um so viele Bilder weiter (Animation)
 */
export function drawPreview(cv, d, shift = 0) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(40, cv.clientWidth || 160), H = Math.max(10, cv.clientHeight || 18);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const frames = d?.frames || [];
  if (!frames.length) {   // Ersatz: Farben des Musters als Verlauf
    const cols = (d?.colors || []).filter(Boolean);
    const gr = g.createLinearGradient(0, 0, W, 0);
    (cols.length ? cols : ['#3a3f4a', '#2a2e36']).forEach((c, i, a) => gr.addColorStop(a.length > 1 ? i / (a.length - 1) : 0, c));
    if (cols.length === 1) gr.addColorStop(1, cols[0]);
    g.fillStyle = gr; g.globalAlpha = 0.85; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    return;
  }
  const n = frames.length;
  const fr = (k) => frames[(k + shift) % n];
  let w = d.width, h = d.height, at = (x, y) => y * d.width + x;
  if (w === 1 && h > 1) { w = h; h = 1; at = (x) => x * d.width; }   // eine Spalte: wie eine Reihe zeigen
  if (h === 1) {   // Reihe: je Bild eine Zeile, Zeit nach unten
    const rh = H / n, cw = W / w;
    for (let k = 0; k < n; k++) {
      const f = fr(k);
      for (let x = 0; x < w; x++) {
        const c = cell(d, f, at(x, 0)); if (!c) continue;
        g.fillStyle = c; g.fillRect(x * cw + 0.5, k * rh + 0.5, Math.max(1, cw - 1), Math.max(1, rh - 1));
      }
    }
    return;
  }
  // Raster: Bilder nebeneinander, so viele wie hineinpassen
  const gap = 3, fh = H, fw = Math.max(4, (fh * w) / h);
  const count = Math.max(1, Math.min(n, Math.floor((W + gap) / (fw + gap))));
  const cs = Math.min(fw / w, fh / h);
  for (let k = 0; k < count; k++) {
    const f = fr(k), ox = k * (fw + gap);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = cell(d, f, at(x, y)); if (!c) continue;
      g.fillStyle = c; g.fillRect(ox + x * cs, y * cs, Math.max(1, cs - (cs > 3 ? 1 : 0)), Math.max(1, cs - (cs > 3 ? 1 : 0)));
    }
  }
}

/** Geschwindigkeit als kurzer Text („0,5 s“, „1 Schlag“, „weich“) */
export function speedText(d) {
  if (!d || d.duration === undefined || d.duration >= INF) return '';
  const soft = d.fadeIn > 0 && d.fadeIn < INF;
  const v = d.tempoType === 'beats' ? tn(Math.round(d.duration / 1000 * 100) / 100, '1 Schlag', '{n} Schläge')
    : (d.duration / 1000).toLocaleString(locale(), { maximumFractionDigits: 2 }) + ' s';
  return v + (soft ? ' · ' + t('weich') : '');
}

/** Schildchen: Muster, Farben, Tempo, Gruppe mit Lampenzahl */
export function chipsHtml(d, esc) {
  if (!d) return '';
  const cols = (d.colors || []).slice(0, d.acceptColors || 0).filter(Boolean);
  const chips = [`<span class="mxchip" translate="no">${TYPE_ICON[d.algorithmType] || ''} ${esc(d.algorithm || '–')}</span>`];
  if (cols.length) chips.push(`<span class="mxchip mxcols" title="${esc(t('Farben'))}">${cols.map((c) => `<i style="--c:${c}"></i>`).join('')}</span>`);
  const sp = speedText(d); if (sp) chips.push(`<span class="mxchip">⏱ ${esc(sp)}</span>`);
  chips.push(d.groupName ? `<span class="mxchip"><span translate="no">${esc(d.groupName)}</span> · ${tn(d.lamps || 0, '1 Lampe', '{n} Lampen')}</span>`
    : `<span class="mxchip warn">${t('keine Gruppe')}</span>`);
  return chips.join('');
}

/**
 * Lädt und zeichnet Vorschauen in einer Liste: nur sichtbare Zeilen (IntersectionObserver), je Muster zwischengespeichert,
 * ungültig bei function.changed. Animation beim Zeigen/Fokussieren.
 * @param {HTMLElement} root  Liste
 * @param {{api, esc}} o
 */
export function mxPreviews(root, { api, esc }) {
  const cache = new Map();   // QLC+-ID → Promise<Daten>
  const load = (id) => {
    if (!cache.has(id)) cache.set(id, api.call('matrix.preview', { id, frames: 6 }).catch(() => cache.delete(id) && null));
    return cache.get(id);
  };
  const fill = async (row) => {
    const id = Number(row.dataset.id), d = await load(id);
    if (!d || !row.isConnected) return;
    row._mx = d;
    const cv = row.querySelector('canvas.mxpv'); if (cv) { cv.classList.remove('pending'); drawPreview(cv, d); }
    const ch = row.querySelector('.mxchips'); if (ch) ch.innerHTML = chipsHtml(d, esc);
  };
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }, { rootMargin: '200px' });
  // sanft weiterlaufen beim Zeigen/Fokussieren
  let anim = null;
  const stop = () => { if (!anim) return; clearInterval(anim.timer); const cv = anim.row.querySelector('canvas.mxpv'); if (cv && anim.row._mx) drawPreview(cv, anim.row._mx); anim = null; };
  const start = (row) => {
    if (anim?.row === row || reduced() || !row._mx?.frames?.length) return;
    stop();
    let k = 0;
    anim = { row, timer: setInterval(() => { const cv = row.querySelector('canvas.mxpv'); if (!cv || !row.isConnected) { stop(); return; } drawPreview(cv, row._mx, ++k); }, 450) };
  };
  root.addEventListener('pointerover', (e) => { const r = e.target.closest?.('button[data-id]'); if (r && e.pointerType === 'mouse') start(r); });
  root.addEventListener('pointerleave', stop);
  root.addEventListener('focusin', (e) => { const r = e.target.closest?.('button[data-id]'); if (r) start(r); });
  root.addEventListener('focusout', stop);
  return {
    /** nach dem Zeichnen der Liste: Zeilen anmelden (schon geladene sofort zeichnen) */
    scan() {
      stop();
      for (const row of root.querySelectorAll('button[data-id]')) io.observe(row);
    },
    invalidate(id) { if (id === undefined) cache.clear(); else cache.delete(id); },
    has: (id) => cache.has(id),
  };
}
