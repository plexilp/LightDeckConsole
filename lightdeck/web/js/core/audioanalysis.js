// LightDeck Console – Musik analysieren (rein, ohne Browser): Tempo (BPM) mit Schlag-Raster, Lautstärkeverlauf, Abschnitte
// (ruhig, mittel, laut, Aufbau, Drop, Break) und Spitzen. Für den Generator „🎬 Show aus Musik erzeugen“ (js/musicshow.js).
// Neue Datei für LightDeck Console (Apache-2.0). Getestet mit künstlichen Signalen: lightdeck/tests/audioanalysis.test.mjs.
//
// Ablauf:
//   1. mixDown: alle Kanäle zu Mono und auf eine niedrige Abtastrate (Standard 11025 Hz) – in Stücken, damit ein Handy nicht hängt.
//   2. Energie je 10 ms → Lautstärke in dB → Anstiege (Onsets, adaptiv: minus gleitender Mittelwert).
//   3. Tempo: Autokorrelation der Anstiege über 60–200 BPM, Kamm aus 1-, 2- und 4-fachem Abstand, leichte Bevorzugung um 120 BPM
//      (gegen Oktavfehler), dann fein (Bruchteile eines 10-ms-Schritts). Phase des ersten Schlags: Kamm mit der größten Summe.
//   4. Abschnitte: Lautstärke je 100 ms, geglättet; Neuheit = Unterschied der Mittelwerte vor/nach einem Punkt (je 4 s); Spitzen der
//      Neuheit über 3 dB werden Grenzen (Mindestlänge, ähnliche Nachbarn zusammengelegt), auf den Takt gerückt; dann einordnen.

export const ANALYSIS_RATE = 11025;
export const FPS = 100;          // Onset-Bilder je Sekunde (10 ms)
export const CURVE_MS = 100;     // Auflösung des Lautstärkeverlaufs
export const KINDS = ['quiet', 'mid', 'loud', 'build', 'drop', 'break'];

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Kanäle zu Mono mit niedrigerer Abtastrate (Mittelwert je Block – reicht für Hüllkurven). In Stücken mit kurzen Pausen.
 * @param {Float32Array[]} channels  @param {number} inRate  @param {number} [outRate]
 * @returns {Promise<{ data: Float32Array, rate: number }>}
 */
export async function mixDown(channels, inRate, outRate = ANALYSIS_RATE, { chunk = 1 << 16, yieldEvery = tick } = {}) {
  const len = channels[0]?.length || 0;
  const step = Math.max(1, inRate / outRate);
  const rate = inRate / step;
  const n = Math.floor(len / step);
  const out = new Float32Array(n);
  const nc = channels.length || 1;
  for (let i0 = 0; i0 < n; i0 += chunk) {
    const i1 = Math.min(n, i0 + chunk);
    for (let i = i0; i < i1; i++) {
      const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
      let s = 0;
      for (const d of channels) for (let j = a; j < b; j++) s += d[j];
      out[i] = s / ((b - a) * nc);
    }
    if (i1 < n && yieldEvery) await yieldEvery();
  }
  return { data: out, rate };
}

/** Energie (mittleres Quadrat) je Block von hop Abtastwerten */
export function energy(mono, hop) {
  const n = Math.floor(mono.length / hop);
  const e = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let j = f * hop, end = j + hop; j < end; j++) s += mono[j] * mono[j];
    e[f] = s / hop;
  }
  return e;
}

/** Energie → dB, mit Boden 60 dB unter dem lautesten Wert (Rauschen in der Stille erzeugt sonst große Sprünge) */
export function toDb(e) {
  let max = 0;
  for (const v of e) if (v > max) max = v;
  const floor = Math.max(1e-12, max * 1e-6);
  const out = new Float32Array(e.length);
  for (let i = 0; i < e.length; i++) out[i] = 10 * Math.log10(e[i] + floor);
  return out;
}

/** Anstiege (Onset-Stärke): positive dB-Sprünge minus gleitender Mittelwert (1 s), nicht negativ */
export function onsets(db, win = FPS) {
  const n = db.length, d = new Float32Array(n), out = new Float32Array(n);
  for (let f = 1; f < n; f++) d[f] = Math.max(0, db[f] - db[f - 1]);
  let s = 0;
  const h = Math.floor(win / 2);
  for (let f = 0; f < Math.min(n, h); f++) s += d[f];
  for (let f = 0; f < n; f++) {
    if (f + h < n) s += d[f + h];
    if (f - h - 1 >= 0) s -= d[f - h - 1];
    const cnt = Math.min(n - 1, f + h) - Math.max(0, f - h) + 1;
    out[f] = Math.max(0, d[f] - s / cnt);
  }
  return out;
}

/** Autokorrelation bei gebrochenem Abstand (lineare Interpolation) */
function acf(on, lag) {
  const n = on.length, i = Math.floor(lag), fr = lag - i;
  if (i + 1 >= n) return 0;
  let s = 0;
  for (let f = i + 1; f < n; f++) s += on[f] * (on[f - i] * (1 - fr) + on[f - i - 1] * fr);
  return s / (n - i);
}
const prior = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.0) ** 2);

/**
 * Tempo aus der Onset-Kurve.
 * @param {Float32Array} on  @param {{ fps?: number, min?: number, max?: number }} [o]
 * @returns {{ bpm: number, beatMs: number, offset: number, confidence: number } | null}  offset = erster Schlag in ms
 */
export function tempo(on, { fps = FPS, min = 60, max = 200 } = {}) {
  if (on.length < fps * 3) return null;                       // unter 3 s: zu kurz
  const minLag = Math.floor((60 * fps) / max), maxLag = Math.ceil((60 * fps) / min);
  const top = Math.min(on.length - 2, maxLag * 4 + 2);
  const s = new Float32Array(top + 1);
  for (let lag = minLag; lag <= top; lag++) s[lag] = acf(on, lag);
  const at = (x) => { const i = Math.floor(x), fr = x - i; return i + 1 > top ? 0 : s[i] * (1 - fr) + s[i + 1] * fr; };
  const comb = (L) => at(L) + 0.5 * at(2 * L) + 0.25 * at(4 * L);
  let best = 0, bestL = 0, sum = 0, cnt = 0;
  for (let L = minLag; L <= maxLag; L++) {
    const c = comb(L) * prior((60 * fps) / L);
    sum += c; cnt++;
    if (c > best) { best = c; bestL = L; }
  }
  if (!bestL || best <= 0) return null;
  // fein: Kamm mit gebrochenem Abstand rund um den besten ganzzahligen
  const fine = (L) => acf(on, L) + 0.5 * acf(on, 2 * L) + 0.25 * acf(on, 4 * L);
  let fBest = -1, fL = bestL;
  for (let L = bestL - 1; L <= bestL + 1.0001; L += 0.02) {
    if (L < minLag - 1) continue;
    const c = fine(L);
    if (c > fBest) { fBest = c; fL = L; }
  }
  const period = fL;
  let bpm = (60 * fps) / period;
  // Phase: Summe der Anstiege auf dem Kamm (Nachbarn halb gewichtet – kleine Abweichungen der Musik)
  let bestPh = 0, bestPs = -1;
  for (let ph = 0; ph < period; ph += 0.5) {
    let v = 0;
    for (let x = ph; x < on.length - 1; x += period) { const i = Math.round(x); v += on[i] + 0.5 * ((on[i - 1] || 0) + (on[i + 1] || 0)); }
    if (v > bestPs) { bestPs = v; bestPh = ph; }
  }
  // Nachführen: je erwartetem Schlag den stärksten Anstieg in der Nähe suchen, Ausgleichsgerade durch (Nummer, Zeit) –
  // genauer als das 10-ms-Raster (zweimal, Fenster ±¼ bzw. ±⅛ Schlag)
  let ph = bestPh, per = period;
  let thr = 0; for (const v of on) thr += v; thr = (thr / on.length) * 3;
  for (const frac of [0.25, 0.125]) {
    const pts = [];
    for (let k = 0; ph + k * per < on.length - 1; k++) {
      const c = ph + k * per, w = Math.max(1, per * frac);
      let bi = -1, bv = thr;
      for (let i = Math.max(0, Math.ceil(c - w)); i <= Math.min(on.length - 1, Math.floor(c + w)); i++) if (on[i] > bv) { bv = on[i]; bi = i; }
      if (bi >= 0) pts.push([k, bi]);
    }
    if (pts.length < 4) break;
    let sk = 0, st = 0, skk = 0, skt = 0;
    for (const [k, x] of pts) { sk += k; st += x; skk += k * k; skt += k * x; }
    const d = pts.length * skk - sk * sk;
    if (!d) break;
    const np = (pts.length * skt - sk * st) / d, nph = (st - np * sk) / pts.length;
    if (!(np > per * 0.97 && np < per * 1.03)) break;
    per = np; ph = ((nph % per) + per) % per;
  }
  bpm = Math.round(((60 * fps) / per) * 100) / 100;
  return { bpm, beatMs: 60000 / bpm, offset: Math.round((ph * 1000) / fps), confidence: cnt ? Math.round((best / (sum / cnt)) * 100) / 100 : 0 };
}

/** gleitender Mittelwert (Fenster w, mittig) */
export function smooth(x, w) {
  const n = x.length, out = new Float32Array(n), h = Math.floor(w / 2);
  let s = 0, a = 0, b = -1;
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - h), hi = Math.min(n - 1, i + h);
    while (b < hi) s += x[++b];
    while (a < lo) s -= x[a++];
    out[i] = s / (hi - lo + 1);
  }
  return out;
}
const mean = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i]; return b > a ? s / (b - a) : 0; };
function percentile(arr, p) {
  const v = Array.from(arr).sort((x, y) => x - y);
  return v.length ? v[Math.min(v.length - 1, Math.max(0, Math.round((v.length - 1) * p)))] : 0;
}
/** Steigung (dB je Sekunde) der Kurve im Bereich [a, b) – Ausgleichsgerade */
function slope(x, a, b, perSec) {
  const n = b - a; if (n < 3) return 0;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = a; i < b; i++) { const t = (i - a) / perSec; sx += t; sy += x[i]; sxx += t * t; sxy += t * x[i]; }
  const d = n * sxx - sx * sx;
  return d ? (n * sxy - sx * sy) / d : 0;
}

/**
 * Abschnitte aus dem Lautstärkeverlauf (dB je CURVE_MS).
 * @param {Float32Array} curveDb
 * @param {{ minLenMs?: number, beatMs?: number, offset?: number, snapBars?: boolean, curveMs?: number }} [o]
 * @returns {{ start: number, end: number, kind: string, level: number, db: number }[]}  Zeiten in ms, level 0–1
 */
export function sections(curveDb, o = {}) {
  const cm = o.curveMs || CURVE_MS, perSec = 1000 / cm, n = curveDb.length;
  const dur = n * cm;
  if (!n) return [];
  const minLen = Math.round(Math.max(2000, Math.min(o.minLenMs ?? 8000, dur / 4)) / cm);
  const L = smooth(curveDb, Math.max(1, Math.round(perSec)));          // 1 s geglättet
  const W = Math.max(5, Math.min(Math.round(4 * perSec), Math.floor(minLen * 0.75)));
  // Neuheit: Mittelwert danach minus davor
  const nov = new Float32Array(n);
  for (let i = W; i < n - W; i++) nov[i] = mean(L, i, i + W) - mean(L, i - W, i);
  const cand = [];
  for (let i = W; i < n - W; i++) {
    const v = Math.abs(nov[i]);
    if (v >= 3 && v >= Math.abs(nov[i - 1]) && v >= Math.abs(nov[i + 1])) cand.push([i, v]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  const cuts = [];
  for (const [i] of cand) if (i >= minLen && n - i >= minLen && cuts.every((c) => Math.abs(c - i) >= minLen)) cuts.push(i);
  cuts.sort((a, b) => a - b);
  // auf den nächsten Takt rücken (4 Schläge), wenn das Tempo bekannt ist und der Takt nah liegt
  const bar = o.beatMs ? o.beatMs * 4 : 0;
  let edges = [0, ...cuts.map((c) => c * cm), dur];
  if (bar && o.snapBars !== false) {
    edges = edges.map((t, k) => {
      if (k === 0 || k === edges.length - 1) return t;
      const off = o.offset || 0, s = off + Math.round((t - off) / bar) * bar;
      return Math.abs(s - t) <= bar / 2 && s > 0 && s < dur ? Math.round(s) : t;
    });
  }
  let secs = [];
  for (let k = 0; k < edges.length - 1; k++) if (edges[k + 1] > edges[k]) secs.push({ start: edges[k], end: edges[k + 1] });
  const dbOf = (s) => mean(L, Math.floor(s.start / cm), Math.max(Math.floor(s.start / cm) + 1, Math.floor(s.end / cm)));
  // ähnliche Nachbarn zusammenlegen (unter 2 dB Unterschied), zu kurze an den ähnlicheren Nachbarn hängen
  for (let changed = true; changed && secs.length > 1;) {
    changed = false;
    for (let k = 0; k < secs.length; k++) {
      const s = secs[k], short = s.end - s.start < minLen * cm * 0.5;
      const prev = secs[k - 1], next = secs[k + 1];
      const dp = prev ? Math.abs(dbOf(prev) - dbOf(s)) : Infinity, dn = next ? Math.abs(dbOf(next) - dbOf(s)) : Infinity;
      if (dp < 2 || (short && dp <= dn)) { prev.end = s.end; secs.splice(k, 1); changed = true; break; }
      if (dn < 2 || (short && dn < dp)) { s.end = next.end; secs.splice(k + 1, 1); changed = true; break; }
    }
  }
  // einordnen: Pegel relativ zum Stück (10. bis 90. Perzentil, Stille ausgenommen)
  const loudest = percentile(L, 0.99);
  const voiced = Array.from(L).filter((v) => v > loudest - 50);
  const lo = percentile(voiced, 0.1), hi = percentile(voiced, 0.9);
  const span = Math.max(6, hi - lo);
  secs = secs.map((s) => {
    const db = dbOf(s);
    const level = Math.max(0, Math.min(1, (db - lo) / span));
    return { ...s, db: Math.round(db * 10) / 10, level: Math.round(level * 100) / 100, kind: level < 0.35 ? 'quiet' : level < 0.7 ? 'mid' : 'loud' };
  });
  if (secs.length === 1) { secs[0].kind = 'mid'; secs[0].level = 0.5; }   // ohne Wechsel: weder „ruhig“ noch „laut“ – mittel
  secs.forEach((s, k) => {
    const prev = secs[k - 1], next = secs[k + 1];
    const a = Math.floor(s.start / cm), b = Math.floor(s.end / cm), rise = slope(L, a, b, perSec) * ((b - a) / perSec);
    if (next && rise >= 6 && dbOf(next) > dbOf(s) + 1 && s.kind !== 'loud') s.kind = 'build';
    else if (prev && s.kind === 'loud' && (prev.kind === 'build' || dbOf(s) - dbOf(prev) >= 6)) s.kind = 'drop';
    else if (prev && next && s.kind === 'quiet' && ['mid', 'loud', 'drop'].includes(prev.kind) && dbOf(next) - dbOf(s) >= 4) s.kind = 'break';
  });
  return secs;
}

/**
 * Spitzen der Intensität: besonders starke Anstiege in lauten Stellen, höchstens einer je minGapMs.
 * @returns {{ t: number, strength: number }[]}
 */
export function peaks(on, db, { fps = FPS, minGapMs = 4000, max = 64 } = {}) {
  let s = 0, s2 = 0;
  for (const v of on) { s += v; s2 += v * v; }
  const m = s / (on.length || 1), sd = Math.sqrt(Math.max(0, s2 / (on.length || 1) - m * m));
  const loud = percentile(db, 0.6);
  const cand = [];
  for (let f = 1; f < on.length - 1; f++) {
    if (on[f] > m + 4 * sd && on[f] >= on[f - 1] && on[f] >= on[f + 1] && db[Math.min(db.length - 1, f + 2)] >= loud) cand.push([f, on[f]]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  const gap = (minGapMs * fps) / 1000, out = [];
  for (const [f, v] of cand) {
    if (out.length >= max) break;
    if (out.every((x) => Math.abs(x[0] - f) >= gap)) out.push([f, v]);
  }
  const top = out.length ? out[0][1] : 1;
  return out.sort((a, b) => a[0] - b[0]).map(([f, v]) => ({ t: Math.round((f * 1000) / fps), strength: Math.round((v / top) * 100) / 100 }));
}

/** Lautstärke je CURVE_MS in dB aus der 10-ms-Energie */
export function curve(e, perCurve = CURVE_MS / (1000 / FPS)) {
  const n = Math.floor(e.length / perCurve), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = mean(e, i * perCurve, (i + 1) * perCurve);
  return toDb(out);
}

/**
 * Ganze Analyse eines Mono-Signals.
 * @param {Float32Array} mono  @param {number} rate
 * @param {{ minLenMs?: number, bpm?: number }} [o]  bpm: festes Tempo (vom Benutzer), sonst geschätzt
 * @returns {{ duration: number, bpm: number|null, beatMs: number|null, offset: number, confidence: number, beats: number[],
 *   curve: number[], sections: object[], peaks: object[] }}  Zeiten in ms; curve 0–1 je CURVE_MS
 */
export function analyse(mono, rate, o = {}) {
  const hop = Math.max(1, Math.round(rate / FPS));
  const e = energy(mono, hop);
  const db = toDb(e);
  const on = onsets(db);
  let tp = tempo(on);
  if (o.bpm > 0) tp = { ...(tp || { offset: 0, confidence: 0 }), bpm: o.bpm, beatMs: 60000 / o.bpm };
  const duration = Math.round((mono.length / rate) * 1000);
  const beats = [];
  if (tp) for (let t = tp.offset; t < duration; t += tp.beatMs) beats.push(Math.round(t));
  const cdb = curve(e);
  const secs = sections(cdb, { minLenMs: o.minLenMs, beatMs: tp && tp.confidence >= 1.3 ? tp.beatMs : 0, offset: tp?.offset || 0 });
  if (secs.length) secs[secs.length - 1].end = duration;
  let mx = -Infinity;
  for (const v of cdb) if (v > mx) mx = v;
  const norm = Array.from(cdb, (v) => Math.round(Math.max(0, Math.min(1, (v - (mx - 50)) / 50)) * 1000) / 1000);
  return { duration, bpm: tp?.bpm ?? null, beatMs: tp?.beatMs ?? null, offset: tp?.offset ?? 0, confidence: tp?.confidence ?? 0,
    beats, curve: norm, sections: secs, peaks: peaks(on, db) };
}
