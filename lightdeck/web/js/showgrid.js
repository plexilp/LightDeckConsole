// LightDeck Console – Show-Editor: Raster (BPM/Taktart/Versatz), Einrasten, Zeitformat. Reine Rechnungen ohne DOM.
// Neue Datei für LightDeck Console (Apache-2.0).

/** Standard-Raster einer Show: 120 BPM, 4/4, Start bei 0 ms */
export const DEFAULT_GRID = Object.freeze({ bpm: 120, num: 4, den: 4, offset: 0 });
/** Taktarten zur Auswahl */
export const SIGNATURES = ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4', '7/8'];

/** Raster prüfen und auffüllen (aus project.extra "showGrid") */
export function normGrid(g) {
  const o = g && typeof g === 'object' ? g : {};
  const num = Math.round(Number(o.num)), den = Math.round(Number(o.den));
  return {
    bpm: Math.min(400, Math.max(20, Number(o.bpm) || DEFAULT_GRID.bpm)),
    num: num >= 1 && num <= 16 ? num : DEFAULT_GRID.num,
    den: [2, 4, 8, 16].includes(den) ? den : DEFAULT_GRID.den,
    offset: Math.max(0, Math.min(600000, Math.round(Number(o.offset) || 0))),
  };
}
/** Länge eines Schlags (ms) – BPM zählt die Note der Taktart (bei 6/8 Achtel) */
export const beatMs = (g) => 60000 / g.bpm;
export const barMs = (g) => beatMs(g) * g.num;

/** Schlag- und Taktlinien im Bereich [from, to] (ms): [{ t, bar, n }] (n = Taktnummer ab 1 bei Taktlinien) */
export function gridLines(g, from, to, minGapMs = 0) {
  const b = beatMs(g), out = [];
  const beats = b >= minGapMs;   // zu eng: nur Takte
  let i = Math.floor((from - g.offset) / b);
  if (i < 0) i = 0;
  for (; ; i++) {
    const t = g.offset + i * b;
    if (t > to) break;
    if (t < from) continue;
    const bar = i % g.num === 0;
    if (bar || beats) out.push({ t, bar, n: bar ? i / g.num + 1 : 0 });
    if (out.length > 5000) break;
  }
  return out;
}

/**
 * Zeit einrasten.
 * @param {number} t      Zeit (ms)
 * @param {object} o      { grid, snap: { beat, bar, marker, edge }, markers: [ms], edges: [ms], tolMs, freeMs }
 * Schlag/Takt rastet immer auf die nächste Linie; Marker/Kanten nur in der Nähe (tolMs, z. B. 12 px) und haben Vorrang.
 */
export function snapTime(t, o) {
  const best = magnetTime(t, o);
  if (best !== null) return Math.max(0, Math.round(best));
  if (o.grid && (o.snap?.beat || o.snap?.bar)) {
    const step = o.snap.beat ? beatMs(o.grid) : barMs(o.grid);
    const k = Math.round((t - o.grid.offset) / step);
    const v = o.grid.offset + k * step;
    return Math.max(0, Math.round(v < 0 ? o.grid.offset + Math.ceil(-o.grid.offset / step) * step : v));
  }
  const free = o.freeMs ?? 10;
  return Math.max(0, Math.round(t / free) * free);
}

/** nächster Marker/nächste Kante in der Nähe (o.tolMs), sonst null */
export function magnetTime(t, o) {
  const tol = o.tolMs ?? 0;
  let best = null, bestD = Infinity;
  const near = (c) => { const d = Math.abs(c - t); if (d <= tol && d < bestD) { best = c; bestD = d; } };
  if (o.snap?.marker) for (const m of o.markers || []) near(m);
  if (o.snap?.edge) for (const e of o.edges || []) near(e);
  return best;
}

/** Zeit für Anzeige: 1:05.3 bzw. 4.5 s; mit bars: Takt.Schlag dahinter */
export function fmtTime(ms, withTenths = true) {
  const neg = ms < 0; ms = Math.abs(ms);
  const s = ms / 1000, m = Math.floor(s / 60);
  const sec = withTenths ? (Math.floor((s % 60) * 10) / 10).toFixed(1) : String(Math.floor(s % 60));
  return (neg ? '−' : '') + (m ? `${m}:${sec.padStart(withTenths ? 4 : 2, '0')}` : `${sec} s`);
}
/** Position als Takt.Schlag (ab 1.1) */
export function barBeat(ms, g) {
  const b = Math.floor((ms - g.offset) / beatMs(g) + 1e-6);
  if (b < 0) return '–';
  return `${Math.floor(b / g.num) + 1}.${(b % g.num) + 1}`;
}
/** Abstand der Zeitbeschriftung (ms), damit Beschriftungen mindestens minPx auseinander liegen */
export function labelStep(pxPerMs, minPx = 70) {
  for (const s of [100, 250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000]) if (s * pxPerMs >= minPx) return s;
  return 1200000;
}

/** BPM aus Tipp-Zeitpunkten (ms, aufsteigend); null bei zu wenigen. Nimmt die letzten 8, verwirft Ausreißer */
export function tapBpm(times) {
  const ts = times.slice(-8);
  if (ts.length < 2) return null;
  const d = [];
  for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
  const sorted = [...d].sort((a, b) => a - b), med = sorted[sorted.length >> 1];
  const ok = d.filter((x) => Math.abs(x - med) < med * 0.3);
  const avg = ok.reduce((a, b) => a + b, 0) / ok.length;
  return Math.round(Math.min(400, Math.max(20, 60000 / avg)) * 10) / 10;
}
