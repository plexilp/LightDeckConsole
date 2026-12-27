// LightDeck Console – Generator „Licht nach Musik“ und „Show aus Musik“: Vorschläge als reine Daten (ohne Browser, ohne API).
// Neue Datei für LightDeck Console (Apache-2.0). Oberfläche: js/musicassist.js (Live-Musik) und js/musicshow.js (Dateien);
// angelegt wird in js/musicapply.js über die API v2. Getestet in lightdeck/tests/audioanalysis.test.mjs.
//
// Live-Vorschlag: { mood, bands, functions: [{ key, on, kind: 'scene'|'sequence'|'matrix', name, … }],
//   triggers: [{ key, on, role, band, fn: <key> | <QLC+-ID>, action: 'trigger'|'fader', min, max }], page: { on, name, items: [key | ID] } }
// Show-Vorschlag: { mood, palette, bpm, beatMs, offset, duration, sections: [{ start, end, kind, level, scene: 'new:<art>' | ID,
//   effect: 'wave'|'sparkle'|'chase'|'strobe'|null, effectOn }], accents: [{ t }] }   (Zeiten in ms)

export const PALETTES = {
  party: ['#ff0040', '#00a0ff', '#ffd000', '#a000ff'],
  warm: ['#ff8a1f', '#ffb46b', '#ff3d00', '#ffd27a'],
  cold: ['#00c2ff', '#1a3cff', '#00ffd0', '#8a7dff'],
  sunset: ['#ff3d00', '#ff8a1f', '#7a2bff', '#ff2080'],
  fire: ['#ff1a00', '#ff7a00', '#ffc400', '#ff4000'],
  church: ['#ffb46b', '#fff4dc', '#6a2bd9', '#1f5bff'],
};

/** Stimmungen für Live-Musik: Schwellen (Pegel 0–255: aus unter min, an ab max), Tempo des Farbwechsels, Stil der Muster */
export const LIVE_MOODS = {
  calm: { volume: [150, 205], highs: [140, 200], mids: null, hold: 6000, fade: 3000, style: 'church', speed: 220, chase: false },
  mid: { volume: [120, 175], highs: [110, 170], mids: [130, 185], hold: 2000, fade: 800, style: 'stage', speed: 120, chase: true },
  party: { volume: [90, 140], highs: [80, 135], mids: [100, 150], hold: 500, fade: 0, style: 'party', speed: 70, chase: true },
};

/** Muster-Skripte (resources/rgbscripts/ldc*.js – Werte deutsch, wie in sim/exeffects.js) */
const SPARKLE = {
  church: { farbe: 'gewählte Farbe', dichte: '8', nachleuchten: '14', staerke: '80' },
  stage: { farbe: 'gewählte Farbe', dichte: '18', nachleuchten: '6' },
  party: { farbe: 'Regenbogen', dichte: '25', nachleuchten: '4' },
};
const STYLE_OF = { calm: 'church', mid: 'stage', party: 'party' };

/** Band des Toneingangs je Rolle (0 = Lautstärke, 1 = Bass … bands = Höhen) */
export function bandIndex(role, bands) {
  const b = Math.max(1, bands | 0);
  if (role === 'volume') return 0;
  if (role === 'bass') return 1;
  if (role === 'highs') return b;
  return Math.max(1, Math.min(b, Math.round(b * 0.4)));   // Mitten
}

/** freien Funktionsnamen finden (QLC+ verlangt eindeutige Namen); merkt ihn in taken */
export function uniqueName(base, taken) {
  const b = String(base).slice(0, 70);
  if (!taken.has(b)) { taken.add(b); return b; }
  for (let n = 2; n < 1000; n++) { const x = `${b} (${n})`; if (!taken.has(x)) { taken.add(x); return x; } }
  return b + ' ' + Date.now();
}

/**
 * Vorschlag für Live-Musik.
 * @param {{ mood: 'calm'|'mid'|'party', groups: { key, name, qlcGid, fixtures: string[] }[], palette: string[],
 *   names: { pulse, colors, chase, sparkle, wave, page, fmt: (what, group) => string }, taken?: Set<string>, bands?: number }} o
 */
export function liveProposal(o) {
  const m = LIVE_MOODS[o.mood] || LIVE_MOODS.mid;
  const pal = o.palette?.length ? o.palette : PALETTES.party;
  const taken = new Set(o.taken || []);
  const bands = [1, 2, 3, 4, 6, 8, 16].includes(o.bands) ? o.bands : 4;
  const groups = o.groups || [];
  const allGroups = groups.map((g) => g.key);
  const nm = o.names;
  const functions = [], triggers = [];
  const add = (f) => { functions.push({ on: true, ...f, name: uniqueName(f.name, taken) }); return f.key; };
  const trig = (role, fn, action, mm) => triggers.push({ key: 't' + triggers.length, on: true, role, band: bandIndex(role, bands), fn, action,
    min: action === 'fader' ? 0 : mm[0], max: action === 'fader' ? 255 : mm[1] });
  // Bass → Helligkeit eines Bausteins (alle gewählten Lampen in Farbe 1)
  trig('bass', add({ key: 'pulse', kind: 'scene', name: nm.pulse, colors: [pal[0], pal[1] || pal[0]], level: 255, groups: allGroups }), 'fader');
  // Lautstärke → Farbwechsel (Sequenz durch die Palette)
  trig('volume', add({ key: 'colors', kind: 'sequence', seqKind: 'colors', name: nm.colors, colors: pal.slice(0, 4), hold: m.hold, fade: m.fade, groups: allGroups }), 'trigger', m.volume);
  // Mitten → Lauflicht (Komet) auf der größten Gruppe; ruhig: weiche Farbwelle über die Lautstärke
  const big = [...groups].sort((a, b) => b.fixtures.length - a.fixtures.length)[0];
  if (big && m.chase) {
    trig('mids', add({ key: 'chase:' + big.key, kind: 'matrix', algorithm: 'Komet', name: nm.fmt(nm.chase, big.name), group: big.key,
      colors: [pal[1] || pal[0]], props: { schweif: '3', ablauf: 'hin und her' }, speed: m.speed }), 'trigger', m.mids);
  } else if (big) {
    add({ key: 'wave:' + big.key, kind: 'matrix', algorithm: 'Farbwelle', name: nm.fmt(nm.wave || 'Farbwelle', big.name), group: big.key,
      colors: [pal[0], pal[1] || pal[0]], props: { form: 'weich', feinheit: '40' }, speed: m.speed });
  }
  // Höhen → Funkeln je Gruppe (höchstens 4)
  for (const g of groups.slice(0, 4)) {
    trig('highs', add({ key: 'sparkle:' + g.key, kind: 'matrix', algorithm: 'Funkeln', name: nm.fmt(nm.sparkle, g.name), group: g.key,
      colors: [pal[2] || pal[0]], props: SPARKLE[m.style], speed: { church: 140, stage: 90, party: 60 }[m.style] }), 'trigger', m.highs);
  }
  return { mood: o.mood, bands, functions, triggers, page: { on: true, name: nm.page, items: functions.map((f) => f.key) } };
}

/** nur das Gewählte: abgewählte Funktionen fallen samt ihrer Auslöser und Kacheln weg; vorhandene Funktionen (Zahl) bleiben Ziel */
export function resolveLive(p) {
  const functions = p.functions.filter((f) => f.on);
  const keys = new Set(functions.map((f) => f.key));
  const ok = (fn) => (typeof fn === 'number' ? fn >= 0 : keys.has(fn));
  return { bands: p.bands, functions, triggers: p.triggers.filter((tr) => tr.on && ok(tr.fn)),
    page: p.page.on ? { name: p.page.name, items: p.page.items.filter(ok) } : null };
}

// ---------------------------------------------------------------- Show aus einer Datei

/** Effekt je Abschnittsart und Stimmung */
export const EFFECT_FOR = {
  calm: { quiet: null, mid: 'wave', loud: 'wave', build: 'sparkle', drop: 'chase', break: null },
  mid: { quiet: null, mid: 'wave', loud: 'chase', build: 'sparkle', drop: 'strobe', break: null },
  party: { quiet: 'sparkle', mid: 'chase', loud: 'chase', build: 'sparkle', drop: 'strobe', break: null },
};
export const EFFECT_KINDS = ['wave', 'sparkle', 'chase', 'strobe'];
const FADE = { calm: 2500, mid: 1200, party: 400 };
export const KIND_COLORS = { quiet: '#3fb6ff', mid: '#5fd068', loud: '#ffb020', build: '#b38cff', drop: '#ff5f8a', break: '#8a96a8' };

/** Farben und Helligkeit (0–255) der Stimmung einer Abschnittsart */
export function sceneSpec(kind, palette, mood = 'mid') {
  const p = palette?.length ? palette : PALETTES.party;
  const c = (i) => p[i % p.length];
  const base = {
    quiet: { colors: [c(1)], level: 120 }, mid: { colors: [c(0)], level: 190 }, loud: { colors: [c(0), c(2)], level: 255 },
    build: { colors: [c(2)], level: 200 }, drop: { colors: [p[3] ? c(3) : '#ffffff', c(0)], level: 255 }, break: { colors: [c(1)], level: 70 },
  }[kind] || { colors: [c(0)], level: 200 };
  const k = mood === 'calm' ? 0.75 : mood === 'party' ? 1.1 : 1;
  return { colors: base.colors, level: Math.max(20, Math.min(255, Math.round(base.level * k))) };
}

/** Effekt-Funktion: Muster (RGB-Matrix) oder Sequenz im Takt */
export function effectSpec(kind, palette, mood, beatMs) {
  const p = palette?.length ? palette : PALETTES.party;
  const beat = Math.max(150, Math.round(beatMs || 500));
  if (kind === 'wave') return { kind: 'matrix', algorithm: 'Farbwelle', colors: [p[0], p[1] || p[0]], props: { form: 'weich', feinheit: '40' }, speed: Math.round(beat / (mood === 'calm' ? 1 : 2)) };
  if (kind === 'sparkle') return { kind: 'matrix', algorithm: 'Funkeln', colors: [p[2] || p[0]], props: SPARKLE[STYLE_OF[mood] || 'stage'], speed: mood === 'calm' ? 140 : 70 };
  if (kind === 'strobe') return { kind: 'sequence', seqKind: 'alternate', colors: ['#ffffff', p[0]], hold: Math.round(beat / 2), fade: 0 };
  return { kind: 'sequence', seqKind: 'chase', colors: p.slice(0, 4), hold: beat, fade: mood === 'calm' ? Math.round(beat / 2) : 0 };
}

/**
 * Vorschlag einer Show aus der Analyse (core/audioanalysis.js analyse()).
 * @param {object} an  @param {{ mood?: string, palette?: string[], accents?: boolean, existing?: Object<string, number>|null }} o
 */
export function showProposal(an, o = {}) {
  const mood = EFFECT_FOR[o.mood] ? o.mood : 'mid';
  const beatMs = an.beatMs || 500;
  const sections = (an.sections?.length ? an.sections : [{ start: 0, end: an.duration, kind: 'mid', level: 0.5 }]).map((s) => {
    const effect = EFFECT_FOR[mood][s.kind] ?? null;
    return { start: s.start, end: s.end, kind: s.kind, level: s.level ?? 0.5, scene: sceneFor(o.existing, s.kind), effect, effectOn: !!effect };
  });
  const p = { mood, palette: o.palette?.length ? o.palette : PALETTES.party, bpm: an.bpm, beatMs, offset: an.offset || 0, duration: an.duration, sections, accents: [] };
  if (o.accents !== false && mood !== 'calm') {
    const min = mood === 'party' ? 0.4 : 0.7;
    p.accents = (an.peaks || []).filter((x) => x.strength >= min && ['mid', 'loud', 'drop'].includes(sectionAt(p, x.t)?.kind)).map((x) => ({ t: x.t }));
  }
  return p;
}
const sceneFor = (existing, kind) => (existing && Number.isInteger(existing[kind]) ? existing[kind] : 'new:' + kind);
export const sectionAt = (p, t) => p.sections.find((s) => t >= s.start && t < s.end) || null;

/** Arten, für die eine neue Stimmung angelegt werden muss */
export const scenesNeeded = (p) => [...new Set(p.sections.filter((s) => typeof s.scene === 'string').map((s) => s.scene.slice(4)))];
/** Effekte, die angelegt werden müssen */
export const effectsNeeded = (p) => [...new Set(p.sections.filter((s) => s.effectOn && s.effect).map((s) => s.effect))];

/** Einblenden eines Abschnitts (ins Laute hart, Aufbau langsam steigend) */
function fadeIn(p, i) {
  const s = p.sections[i], prev = p.sections[i - 1], d = s.end - s.start;
  if (s.kind === 'drop' || prev?.kind === 'build') return 0;
  if (s.kind === 'build') return Math.min(15000, Math.round(d * 0.6));
  return Math.min(FADE[p.mood] ?? 1200, Math.round(d * 0.4));
}
const nextBeat = (p, t) => { const k = Math.ceil((t - p.offset) / p.beatMs - 1e-6); return Math.round(p.offset + Math.max(0, k) * p.beatMs); };

/**
 * Spuren für show.set.
 * @param {object} p  Vorschlag
 * @param {{ audio: number, scenes: Object<string, number>, effects: Object<string, number>, accent?: number|null }} ids
 * @param {{ names: { music, light, effects, accents } }} o
 */
export function showTracks(p, ids, o) {
  const n = o.names;
  const tracks = [{ name: n.music, items: [{ function: ids.audio, start: 0, duration: p.duration }] }];
  const fins = p.sections.map((_, i) => fadeIn(p, i));
  const light = p.sections.map((s, i) => {
    const fn = typeof s.scene === 'number' ? s.scene : ids.scenes[s.scene.slice(4)];
    const last = i === p.sections.length - 1;
    return Number.isInteger(fn) ? { function: fn, start: Math.round(s.start), duration: Math.round(s.end - s.start), fadeIn: fins[i],
      fadeOut: last ? Math.min(3000, Math.round((s.end - s.start) * 0.3)) : fins[i + 1] } : null;
  }).filter(Boolean);
  tracks.push({ name: n.light, items: light });
  const fx = [];
  for (const s of p.sections) {
    const fn = s.effectOn && s.effect ? ids.effects[s.effect] : null;
    if (!Number.isInteger(fn)) continue;
    const st = nextBeat(p, s.start);
    if (s.end - st < 500) continue;
    fx.push({ function: fn, start: st, duration: Math.round(s.end - st), fadeIn: s.kind === 'build' ? Math.round((s.end - st) / 2) : 0, fadeOut: 300 });
  }
  if (fx.length) tracks.push({ name: n.effects, items: fx });
  if (Number.isInteger(ids.accent) && p.accents.length) {
    tracks.push({ name: n.accents, items: p.accents.map((a) => ({ function: ids.accent, start: Math.round(a.t), duration: 200, fadeIn: 0, fadeOut: 150 })) });
  }
  return tracks;
}

/** Marker an jedem Abschnitt (Name nach Art, gleiche Arten durchgezählt; erster/letzter ruhiger Teil = Intro/Outro) */
export function showMarkers(p, labels) {
  const count = {};
  return p.sections.map((s, i) => {
    let name;
    if (i === 0 && s.kind === 'quiet' && labels.intro) name = labels.intro;
    else if (i === p.sections.length - 1 && i > 0 && s.kind === 'quiet' && labels.outro) name = labels.outro;
    else { count[s.kind] = (count[s.kind] || 0) + 1; name = count[s.kind] > 1 ? `${labels[s.kind]} ${count[s.kind]}` : labels[s.kind]; }
    return { id: 'mg' + i, name: String(name).slice(0, 40), t: Math.round(s.start), color: KIND_COLORS[s.kind] || '#f0f0f0' };
  });
}

// ---------------------------------------------------------------- Vorschau bearbeiten (Grenzen, teilen, zusammenlegen, Art)
const MIN_SEC = 1000;
/** Anfang von Abschnitt i (ab 1) verschieben – zwischen Vorgänger und eigenem Ende */
export function moveBorder(p, i, t) {
  const s = p.sections[i], prev = p.sections[i - 1];
  if (!s || !prev) return false;
  const v = Math.round(Math.max(prev.start + MIN_SEC, Math.min(s.end - MIN_SEC, t)));
  s.start = v; prev.end = v;
  return true;
}
/** Abschnitt an der Stelle t teilen (nicht näher als 1 s an einer Grenze) */
export function splitSection(p, t) {
  const i = p.sections.findIndex((s) => t > s.start && t < s.end);
  const s = p.sections[i];
  if (!s || t - s.start < MIN_SEC || s.end - t < MIN_SEC) return false;
  p.sections.splice(i + 1, 0, { ...s, start: Math.round(t) });
  s.end = Math.round(t);
  return true;
}
/** Abschnitt i in den vorigen aufnehmen */
export function mergeSection(p, i) {
  const s = p.sections[i], prev = p.sections[i - 1];
  if (!s || !prev) return false;
  prev.end = s.end;
  p.sections.splice(i, 1);
  return true;
}
/** Art eines Abschnitts ändern: neue Stimmung und passender Effekt (vorhandene Szene bleibt) */
export function setKind(p, i, kind) {
  const s = p.sections[i];
  if (!s || !KIND_COLORS[kind]) return false;
  s.kind = kind;
  if (typeof s.scene === 'string') s.scene = 'new:' + kind;
  s.effect = EFFECT_FOR[p.mood][kind] ?? null;
  s.effectOn = !!s.effect;
  return true;
}

/** WAV-Datei (16 Bit, Mono) aus Abtastwerten – für Tests und Beispiele */
export function wavBytes(samples, rate) {
  const n = samples.length, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return b;
}
