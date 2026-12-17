// LightDeck Console – gemeinsamer Kern: Farbe/Helligkeit ↔ Kanalwerte einer Lampe (ohne DOM).
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt im Browser (Szenen-Editor, Lieder, Generator …) UND im Server
// (MCP-Werkzeuge über QJSEngine, lightdeck/server/ldcmcp_core.cpp) – gleiche Rechnung an beiden Stellen.
//
// WICHTIG für alle Dateien in js/core/: Der Server lädt sie mit QJSEngine (Qt 6.4 auf dem Pi). Dort gibt es KEIN
// Objekt-Spread/-Rest ({ ...a }), kein ||= / ??=, kein async/await, kein Array.flat/flatMap, kein Object.fromEntries,
// kein String.trimEnd, keine \p{…}-Klassen. Importe nur aus js/core/. Erlaubt: ?., ??, Array-Spread, Map/Set, Generatoren.
//
// Lampe („sim fixture“) = { channels: [{ role, head, name, caps? }], colorWheel: [{ min, max, color, macro?, keep? }] | null }
// (Rollen wie sim/qxf.js: red, green, blue, white, amber, uv, dimmer, pan, tilt, colorWheel, strobe, cct, other …)

/** Farbe der Amber-LED im Modell (Rot 255, Grün ≈ 191 = 0,75) – zum Zerlegen und zum Zurückrechnen (colorOf, MCP decodeValues) */
export const AMBER_G = 0.75;

/** Weiß/Amber automatisch mitmischen? mix = { auto: true|false } (project.extra „colorMix“) bzw. true/false; ohne Angabe: an */
export const autoMix = (mix) => !(mix === false || (mix && mix.auto === false));

/**
 * Farbe in Rot/Grün/Blau + Weiß + Amber zerlegen (für Lampen mit Weiß- und/oder Amber-Kanal, „Weiß und Amber automatisch
 * mitmischen“). Alle Werte 0–255, Modell: Weiß-LED = (1,1,1), Amber-LED = (1, 0,75, 0), Licht addiert sich.
 *   1. Weißanteil   w = min(R, G, B); R, G, B jeweils − w           (nur mit Weiß-Kanal; ohne bleibt er in R/G/B)
 *   2. Amberanteil  a = min(R', G' / 0,75) des Rests; R' − a, G' − 0,75·a (nur mit Amber-Kanal)
 *   3. Helligkeit:  alles mit p = max(R, G, B) / max(aller Ausgänge) hochskalieren – der stärkste Kanal steht so hoch wie bei
 *      reiner RGB-Mischung (gleiche Helligkeit am Regler, Farbton bleibt gleich, weil alle Teile im selben Verhältnis wachsen).
 * Rückweg (colorOf): R + w + a, G + w + 0,75·a, B + w, auf den stärksten Wert normiert → ungefähr die Ausgangsfarbe.
 * UV mischt die Automatik nie (kaum sichtbar, lässt Weißes leuchten) – nur von Hand (extraChannelValues).
 * @returns {{r, g, b, w, a}}  (nicht gerundet)
 */
export function splitColor(rgb, hasWhite, hasAmber) {
  let r = rgb[0], g = rgb[1], b = rgb[2], w = 0, a = 0;
  const peak = Math.max(r, g, b);
  const wp = Math.min(r, g, b);
  if (hasWhite) { w = wp; r -= wp; g -= wp; b -= wp; }
  if (hasAmber) {
    const base = hasWhite ? 0 : wp;   // ohne Weiß-Kanal: neutrales Weiß bleibt in R/G/B, Amber nur für den warmen Teil
    a = Math.max(0, Math.min(r - base, (g - base) / AMBER_G));
    r -= a; g -= a * AMBER_G;
  }
  const top = Math.max(r, g, b, w, a);
  const p = top > 0 ? peak / top : 0;
  return { r: r * p, g: g * p, b: b * p, w: w * p, a: a * p };
}

/**
 * Kanalwerte für eine Farbe (nur Helligkeits- und Farbkanäle, Rest null = nicht Teil der Szene)
 * @param {object} [mix]  { auto } – Weiß/Amber automatisch mitmischen (Standard an); aus = altes Verhalten (Weiß nur bei
 *   reinem Weiß, Amber 0). manual: ['w', 'a'] = diese Kanäle stellt jemand von Hand (extraChannelValues), die Automatik lässt
 *   ihren Anteil dann in R/G/B.
 */
export function colorValues(f, hex, level = 255, mix) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0;
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const hasRgb = f.channels.some((c) => ['red', 'green', 'blue'].includes(c.role));
  const white = Math.min(...rgb);
  const hasDimmer = f.channels.some((c) => c.role === 'dimmer');
  const k = level / 255;
  const man = (mix && mix.manual) || [];
  const auto = hasRgb && autoMix(mix);
  const sp = auto ? splitColor(rgb, f.channels.some((c) => c.role === 'white') && !man.includes('w'),
    f.channels.some((c) => c.role === 'amber') && !man.includes('a')) : null;
  const sc = (v) => Math.round(v * (hasDimmer ? 1 : k));
  let wheelVal = null;
  const macroWheel = f.colorWheel?.some((s) => s.macro || s.keep);
  if (f.colorWheel && macroWheel && hasRgb) {
    // LED-Lampe mit Farbmakro: Farbe über die Farbkanäle mischen, Makro aus („Nothing“)
    const keep = f.colorWheel.find((s) => s.keep);
    wheelVal = keep ? keep.min : 0;
  } else if (f.colorWheel && f.channels.some((c) => c.role === 'colorWheel')) {
    let best = Infinity;
    for (const slot of f.colorWheel) {
      const m = parseInt(String(slot.color).replace('#', ''), 16) || 0;
      const d = Math.abs(((m >> 16) & 255) - rgb[0]) + Math.abs(((m >> 8) & 255) - rgb[1]) + Math.abs((m & 255) - rgb[2]);
      if (d < best) { best = d; wheelVal = Math.round((slot.min + slot.max) / 2); }
    }
  }
  return f.channels.map((c) => {
    switch (c.role) {
      case 'dimmer': return level;
      case 'red': return sc(sp ? sp.r : rgb[0]);
      case 'green': return sc(sp ? sp.g : rgb[1]);
      case 'blue': return sc(sp ? sp.b : rgb[2]);
      case 'white': return hasRgb ? (sp ? sc(sp.w) : (white > 240 ? sc(255) : 0)) : level;
      case 'amber': return sp ? sc(sp.a) : 0;
      case 'uv': case 'lime': return 0;
      case 'cyan': return 255 - rgb[0]; case 'magenta': return 255 - rgb[1]; case 'yellow': return 255 - rgb[2];
      case 'strobe': return 0;
      case 'colorWheel': return wheelVal;
      case 'cct': return Math.round(255 * Math.max(0, Math.min(1, (rgb[2] - rgb[0]) / 255 * 0.5 + 0.5))); // warm (0) … kalt (255)
      default: return null;
    }
  });
}

const hex2 = (v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0');

/** sichtbare Farbe aus Rot/Grün/Blau + Weiß (1,1,1) + Amber (1; 0,75; 0), auf den stärksten Anteil normiert (ohne Helligkeit) */
export function lightHex(r, g, b, w, a) {
  const mixed = [r + w + a, g + w + a * AMBER_G, b + w];
  const peak = Math.max(...mixed, 1);
  return '#' + mixed.map((x) => hex2(Math.round((x / peak) * 255))).join('');
}

/**
 * aktuelle Farbe und Helligkeit einer Lampe in einer Szene (aus Rot/Grün/Blau bzw. Dimmer) – wie der Szenen-Editor sie zeigt:
 * Farbe ohne Helligkeit (heller Ton), Helligkeit über Dimmer bzw. stärksten Farbkanal.
 * @param {Map<number, number>} vals  Kanal → Wert
 */
export function colorOf(sf, vals) {
  const idx = (role) => sf?.channels.findIndex((c) => c.role === role) ?? -1;
  const v = (role) => { const i = idx(role); return i >= 0 ? (vals.get(i) ?? 0) : null; };
  const r = v('red'), g = v('green'), b = v('blue'), d = v('dimmer'), w = v('white') ?? 0, a = v('amber') ?? 0;
  const rgb = r !== null && g !== null && b !== null ? [r, g, b] : null;
  // Weiß und Amber leuchten mit (lightHex) – sonst sähe ein warmes Weiß orange aus (splitColor rückwärts)
  return { hex: rgb ? lightHex(r, g, b, w, a) : '#ffffff', level: d ?? (rgb ? Math.max(...rgb, w, a) : 0),
    hasColor: !!rgb, hasDimmer: d !== null };
}

/** Kürzel der Zusatzfarben in der Farbauswahl (colorpop.js) → Kanal-Rolle */
export const EXT_ROLE = { w: 'white', a: 'amber', uv: 'uv' };

/** Einstellung für colorValues: Projekt-Option (mix) und von Hand gesetzte Zusatzfarben ex ({ w, a, uv }, nur gesetzte zählen) */
export const mixWith = (mix, ex) => ({ auto: autoMix(mix), manual: ex ? Object.keys(ex).filter((k) => ex[k] !== undefined && ex[k] !== null) : [] });

/**
 * von Hand gesetzte Weiß/Amber/UV-Werte (Farbauswahl › Regler, 0–255) auf die Kanäle einer Lampe: ohne Dimmer mit der
 * Helligkeit skaliert (wie die Farbkanäle).
 * @param {{w?: number, a?: number, uv?: number}} ex
 * @returns {Map<number, number>} Kanal → Wert
 */
export function extraChannelValues(sf, ex, level) {
  const k = sf.channels.some((c) => c.role === 'dimmer') ? 1 : level / 255, out = new Map();
  sf.channels.forEach((c, i) => { for (const key of Object.keys(EXT_ROLE)) if (c.role === EXT_ROLE[key] && ex[key] !== undefined && ex[key] !== null) out.set(i, Math.round(Number(ex[key]) * k)); });
  return out;
}

// ---------------------------------------------------------------- Farbrad aus den Fähigkeiten eines Kanals (QLC+ Capabilities)
const COLOR_NAMES = {
  white: '#ffffff', weiss: '#ffffff', weiß: '#ffffff', red: '#ff2020', rot: '#ff2020', orange: '#ff8a00',
  yellow: '#ffe600', gelb: '#ffe600', green: '#20ff40', grün: '#20ff40', gruen: '#20ff40', blue: '#2040ff', blau: '#2040ff',
  cyan: '#20e0ff', magenta: '#ff30d0', pink: '#ff60b0', purple: '#9030ff', violet: '#9030ff', lila: '#9030ff',
  amber: '#ffb000', uv: '#6a20ff', lime: '#a0ff20', ctb: '#cfe0ff', cto: '#ffcf90', 'light blue': '#80c0ff',
};

/**
 * Farbrad/Farbmakros aus den Bereichen eines Kanals.
 * @param {{min, max, preset, color, name}[]} caps  color = Farbe aus der Gerätedatei (Res1/Res/Color) oder ''
 * @returns {object[]|null}
 */
export function wheelFromCaps(caps) {
  const out = [];
  for (const c of caps) {
    let color = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : null;
    const macro = c.preset === 'ColorMacro'; // Farbmakro einer LED-Lampe: setzt die Farbe direkt
    const n0 = c.name.toLowerCase();
    // „Nothing“, „kein Makro“, „aus“: Farbe aus den Farbkanälen bleibt unverändert
    if (!color && /^(nothing|no function|none|off|kein|aus|ohne)\b|^no (macro|effect)/.test(n0)) { out.push({ min: c.min, max: c.max, color: null, keep: true, name: c.name }); continue; }
    if (!color) {
      const n = n0;
      if (/rotat|scroll|rainbow|random|auto|sound/.test(n)) continue;
      const hit = Object.keys(COLOR_NAMES).sort((a, b) => b.length - a.length).find((k) => n.includes(k));
      if (hit) color = COLOR_NAMES[hit];
      else if (/open|no colou?r/.test(n)) color = '#ffffff';
    }
    if (color) {
      const slot = { min: c.min, max: c.max, color, name: c.name };
      if (macro) slot.macro = true;
      out.push(slot);
    }
  }
  return out.some((s) => s.color) ? out : null;
}

/** Index des Bereichs (Fähigkeit), in dem der Wert liegt (-1 = keiner) */
export const capIndex = (caps, v) => (caps || []).findIndex((c) => v >= c.min && v <= c.max);
/** Wert beim Wählen eines Bereichs: Anfang des Bereichs (Geschwindigkeit stellt man danach mit dem Regler ein) */
export const capValue = (caps, k) => caps[k]?.min ?? 0;

/**
 * Umgebung für die Rechnungen aus Server-Daten (MCP, ldcmcp_core.cpp): { fixtures (fixture.list), groups (group.list),
 * sim: { QLC-ID: { channels, wheelCaps } }, colorMix (project.extra „colorMix“) } → { fixtures, groups, simFx(qid), colorMix } wie in der
 * Oberfläche (st.show.fixtures).
 */
export function simEnv(data) {
  const sim = new Map();
  for (const k of Object.keys(data.sim || {})) {
    const d = data.sim[k];
    sim.set(Number(k), { qlcId: Number(k), channels: d.channels, colorWheel: d.wheelCaps ? wheelFromCaps(d.wheelCaps) : null });
  }
  return { fixtures: data.fixtures || [], groups: data.groups || [], simFx: (qid) => sim.get(qid) || null, colorMix: data.colorMix };
}
