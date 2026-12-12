// LightDeck Console – Countdown für Abläufe: wie lange der aktuelle Schritt noch läuft (feste Haltezeit), Pausen herausgerechnet.
// Neue Datei für LightDeck Console (Apache-2.0). Gemessen ab dem Schrittwechsel (cue.state kommt sofort an alle Geräte).
const clocks = new Map();   // Ablauf-ID → { step, start, pausedAt }

/** Zustand eines Ablaufs übernehmen ({ id, step, running, paused }) – bei jedem cue.state/cue.get aufrufen */
export function trackCue(c) {
  if (!c || c.id === undefined) return null;
  const now = performance.now();
  let k = clocks.get(c.id);
  if (!c.running) { clocks.delete(c.id); return null; }
  if (!k || k.step !== c.step) { k = { step: c.step, start: now, pausedAt: c.paused ? now : null }; clocks.set(c.id, k); return k; }
  if (c.paused && k.pausedAt === null) k.pausedAt = now;
  if (!c.paused && k.pausedAt !== null) { k.start += now - k.pausedAt; k.pausedAt = null; }
  return k;
}
/** verbleibende Zeit des aktuellen Schritts in ms – null, wenn er auf „Weiter“ wartet */
export function cueRemaining(c, step) {
  if (!c?.running || !step) return null;
  const hold = Number(step.hold);
  if (!Number.isFinite(hold) || hold >= 4294967294) return null;
  const k = clocks.get(c.id); if (!k || k.step !== c.step) return null;
  const el = (k.pausedAt ?? performance.now()) - k.start;
  return Math.max(0, (Number(step.fadeIn) || 0) + hold - el);
}
export const fmtRemaining = (ms) => { const s = Math.ceil(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`; };
