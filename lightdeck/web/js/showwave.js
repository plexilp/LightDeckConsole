// LightDeck Console – Show-Editor: Wellenform und Tempo aus einer Audiodatei (im Browser, Web Audio decodeAudioData).
// Neue Datei für LightDeck Console (Apache-2.0).
// Die Datei kommt über GET /api/v2/media/<Name> (ab Techniker). Spitzenwerte werden einmal je Datei berechnet und im Browser
// gemerkt: im Speicher und in IndexedDB („ldc-waves“, Schlüssel Name + Größe) – beim nächsten Öffnen ohne erneutes Laden.

export const PEAKS_PER_SEC = 100;
const mem = new Map();        // Schlüssel → Promise<{ duration, min: Int8Array, max: Int8Array, bpm }>
const DB = 'ldc-waves', STORE = 'peaks';

function idb() {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}
async function idbGet(key) {
  const db = await idb(); if (!db) return null;
  return new Promise((resolve) => {
    try {
      const q = db.transaction(STORE).objectStore(STORE).get(key);
      q.onsuccess = () => { resolve(q.result || null); db.close(); };
      q.onerror = () => { resolve(null); db.close(); };
    } catch { resolve(null); }
  });
}
async function idbPut(key, val) {
  const db = await idb(); if (!db) return;
  try { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(val, key); tx.oncomplete = () => db.close(); } catch { /* voll/privat */ }
}

/** Spitzenwerte (min/max je 10 ms, −127…127) aus einem AudioBuffer */
export function computePeaks(buf) {
  const n = Math.max(1, Math.ceil(buf.duration * PEAKS_PER_SEC));
  const min = new Int8Array(n), max = new Int8Array(n);
  const per = buf.sampleRate / PEAKS_PER_SEC;
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = 0;
    const a = Math.floor(i * per), b = Math.min(buf.length, Math.floor((i + 1) * per));
    for (const d of chans) for (let j = a; j < b; j++) { const v = d[j]; if (v < lo) lo = v; else if (v > hi) hi = v; }
    min[i] = Math.max(-127, Math.round(lo * 127)); max[i] = Math.min(127, Math.round(hi * 127));
  }
  return { min, max };
}

/**
 * Tempo schätzen: Lautstärke-Anstiege (Onsets) in 10-ms-Schritten, Autokorrelation über 60–200 BPM, dann den Versatz
 * des ersten Schlags (Phase mit den stärksten Anstiegen). Einfach, aber für Musik mit klarem Schlag brauchbar.
 * @returns {{ bpm: number, offset: number, confidence: number } | null}
 */
export function estimateTempo(buf) {
  const hop = Math.round(buf.sampleRate / 100);   // 10 ms
  const frames = Math.floor(buf.length / hop);
  if (frames < 300) return null;                    // unter 3 s: zu kurz
  const d0 = buf.getChannelData(0), d1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let j = f * hop, end = j + hop; j < end; j++) { const v = d1 ? (d0[j] + d1[j]) / 2 : d0[j]; e += v * v; }
    env[f] = Math.log1p(e * 100);
  }
  const on = new Float32Array(frames);
  for (let f = 1; f < frames; f++) on[f] = Math.max(0, env[f] - env[f - 1]);
  let mean = 0; for (const v of on) mean += v; mean /= frames;
  for (let f = 0; f < frames; f++) on[f] = Math.max(0, on[f] - mean);
  const minLag = Math.floor(6000 / 200), maxLag = Math.ceil(6000 / 60);   // in 10-ms-Schritten
  let best = 0, bestLag = 0, sum = 0, cnt = 0;
  const score = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let f = lag; f < frames; f++) s += on[f] * on[f - lag];
    score[lag] = s / (frames - lag);
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    // Oktavfehler verringern: Schläge im halben Abstand zählen mit
    const s = score[lag] + 0.5 * (lag * 2 <= maxLag + 1 ? score[lag * 2] : 0);
    sum += s; cnt++;
    if (s > best) { best = s; bestLag = lag; }
  }
  if (!bestLag || best <= 0) return null;
  // feiner: Parabel durch die Nachbarn
  const a = score[bestLag - 1] || 0, b = score[bestLag], c = score[bestLag + 1] || 0;
  const den = a - 2 * b + c, frac = den ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
  let bpm = 6000 / (bestLag + frac);
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  bpm = Math.round(bpm * 10) / 10;
  // Versatz: Phase mit der größten Summe an Anstiegen
  const period = 6000 / bpm;
  let bestPh = 0, bestPs = -1;
  for (let ph = 0; ph < period; ph++) {
    let s = 0;
    for (let x = ph; x < frames; x += period) s += on[Math.round(x)] || 0;
    if (s > bestPs) { bestPs = s; bestPh = ph; }
  }
  return { bpm, offset: Math.round(bestPh * 10), confidence: cnt ? Math.round((best / (sum / cnt)) * 100) / 100 : 0 };
}

let ctx = null;
function audioCtx() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) throw new Error('Web Audio fehlt');
  if (!ctx) ctx = new C();
  return ctx;
}

/**
 * Wellenform (und Tempo) einer Mediendatei. size = Dateigröße aus media.list (gehört zum Schlüssel: neue Datei gleichen Namens).
 * @returns {Promise<{ duration: number, min: Int8Array, max: Int8Array, tempo: object|null }>}
 */
export function wave(name, size) {
  const key = `${name}|${size ?? ''}`;
  if (mem.has(key)) return mem.get(key);
  const p = (async () => {
    const hit = await idbGet(key);
    if (hit?.min && hit?.max) return { duration: hit.duration, min: new Int8Array(hit.min), max: new Int8Array(hit.max), tempo: hit.tempo || null };
    const r = await fetch('/api/v2/media/' + encodeURIComponent(name), { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = await audioCtx().decodeAudioData(await r.arrayBuffer());
    const { min, max } = computePeaks(buf);
    let tempo = null;
    try { tempo = estimateTempo(buf); } catch { tempo = null; }
    const out = { duration: Math.round(buf.duration * 1000), min, max, tempo };
    idbPut(key, { duration: out.duration, min: min.buffer, max: max.buffer, tempo });
    try { localStorage.setItem('ldc.wave.' + name, JSON.stringify({ size, duration: out.duration })); } catch { /* voll */ }
    return out;
  })();
  mem.set(key, p);
  p.then((d) => { p.done = d; }, () => mem.delete(key));
  return p;
}
/** schon im Speicher? (zum Zeichnen ohne zu warten) */
export function waveNow(name, size) {
  const p = mem.get(`${name}|${size ?? ''}`);
  return p?.done ?? null;
}
/** zeichnen: Ausschnitt [t0, t1] (ms) einer Wellenform in ein Canvas (Breite w, Höhe h, Pixel) */
export function drawWave(g, w, h, data, t0, t1, color = 'rgba(255,255,255,.75)') {
  g.clearRect(0, 0, w, h);
  if (!data) return;
  const n = data.min.length, mid = h / 2;
  g.fillStyle = color;
  const perPx = (t1 - t0) / w / (1000 / PEAKS_PER_SEC);
  for (let x = 0; x < w; x++) {
    const a = Math.floor((t0 / 1000) * PEAKS_PER_SEC + x * perPx), b = Math.max(a + 1, Math.floor((t0 / 1000) * PEAKS_PER_SEC + (x + 1) * perPx));
    if (a >= n) break;
    let lo = 0, hi = 0;
    for (let i = Math.max(0, a); i < Math.min(n, b); i++) { if (data.min[i] < lo) lo = data.min[i]; if (data.max[i] > hi) hi = data.max[i]; }
    const y0 = mid - (hi / 127) * mid, y1 = mid - (lo / 127) * mid;
    g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
  }
}
