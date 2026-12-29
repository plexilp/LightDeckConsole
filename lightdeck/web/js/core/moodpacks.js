// LightDeck Console – gemeinsamer Kern: Stimmungs-Pakete nach Anlass (Gottesdienst, Konzert, Theater, Vortrag, Party, Hochzeit).
// Neue Datei für LightDeck Console (Apache-2.0). Ohne DOM (Node-Test: lightdeck/tests/moodpacks.test.mjs); Regeln wie colorcore.js
// (kein Objekt-Spread, kein async, kein flatMap …). Freigabe: Notion „Paket 2“, Ideen-Sammlung 3 Nr. 3.
//
// Aus den VORHANDENEN Lampen und Gruppen wird ein Vorschlag berechnet: Szenen (je Lampe nach Platz im Raum – Frontlicht, Gegenlicht,
// Wand – und nach Fähigkeit: Farbe, Weiß, Amber, UV, Farbtemperatur, nur Dimmer, Moving Head), ein Ablauf (Cue-Liste mit Notizen,
// wartet auf „Weiter“), Lauf-Abläufe und Effekte (Sequenz aus seqgencore, RGB-Muster auf einer Gruppe, Bewegung für Moving Heads).
// Anlegen und Rückgängig: js/moodpack.js (Muster wie js/musicapply.js).
import { colorValues as coreColorValues } from './colorcore.js';
import { orderSlots, makeSteps, openShutterValue, noFunctionValue } from './seqgencore.js';
import { roomDims, stageCenter } from './rigplan.js';

export const PACK_KEYS = ['service', 'concert', 'theater', 'talk', 'party', 'wedding'];
export const NAMED = { warm: '#ffd9a0', warmw: '#ffe2b8', white: '#ffffff', cold: '#dce8ff', off: '#000000' };

/**
 * Pakete. Szene: { key, name, front, back, wall, move?: [Farbe, Helligkeit], fade, uv?, needs? } – Farbe als Palettenschlüssel
 * (main, accent, back, wall), Name aus NAMED oder #rrggbb; fehlt ein Bereich, bleibt er dunkel. needs: 'uv' | 'moving' | 'color'.
 * Ablauf (cue): Schritte [Notiz, Szene]; Lauf-Abläufe (loops): Szenen im Wechsel. Effekte: seq (Sequenz), matrix (RGB-Muster auf
 * einer Gruppe, sonst als Sequenz), efx (Bewegung, nur mit Moving Heads).
 * @param {Function} t  Übersetzung
 */
export function packDefs(t) {
  return {
    service: {
      icon: '⛪', label: t('Gottesdienst'), desc: t('Ruhiges Grundlicht, Predigt, Gebet, Lobpreis und Segen – mit Ablauf vom Einzug bis zum Auszug.'),
      palettes: {
        warm: { label: t('Warm und festlich'), main: '#ffa040', accent: '#ffd27a', back: '#ff8c30', wall: '#ffb060' },
        violet: { label: t('Violett (Advent, Passion)'), main: '#7a3cff', accent: '#c9a0ff', back: '#5b1f8f', wall: '#6a2bd9' },
        blue: { label: t('Blau und ruhig'), main: '#3a6bff', accent: '#8fb4ff', back: '#1f3cc0', wall: '#2a50e0' },
      },
      scenes: [
        { key: 'base', name: t('Grundlicht'), front: ['warmw', 200], back: ['back', 110], wall: ['wall', 110], fade: 2000 },
        { key: 'sermon', name: t('Predigt'), front: ['warmw', 255], back: ['back', 50], wall: ['wall', 60], fade: 1500 },
        { key: 'prayer', name: t('Gebet'), front: ['warm', 80], back: ['main', 90], wall: ['wall', 70], fade: 3000 },
        { key: 'worship', name: t('Lobpreis'), front: ['warm', 160], back: ['main', 230], wall: ['accent', 200], move: ['main', 220], fade: 1000 },
        { key: 'blessing', name: t('Segen'), front: ['warmw', 230], back: ['accent', 200], wall: ['accent', 150], fade: 2000 },
        { key: 'out', name: t('Ein- und Auszug'), front: ['warm', 140], back: ['back', 160], wall: ['wall', 160], fade: 3000 },
      ],
      cue: { name: t('Ablauf Gottesdienst'), steps: [[t('Vorspiel / Einzug'), 'out'], [t('Begrüßung'), 'base'], [t('Lied'), 'worship'], [t('Gebet'), 'prayer'],
        [t('Lesung'), 'base'], [t('Predigt'), 'sermon'], [t('Lied'), 'worship'], [t('Segen'), 'blessing'], [t('Nachspiel / Auszug'), 'out']] },
      effects: [{ key: 'glow', kind: 'seq', name: t('Sanftes Wogen'), seqKind: 'wave', colors: ['main', 'accent'], hold: 500, fade: 500, zones: ['back', 'wall'] }],
    },
    concert: {
      icon: '🎸', label: t('Konzert'), desc: t('Einlass, Strophe, Refrain, Ballade, Finale und Blitz – dazu Farbwechsel, Lauflicht und Bewegung.'),
      palettes: {
        fire: { label: t('Rot und Gold'), main: '#ff3010', accent: '#ffb000', back: '#ff1a40', wall: '#ff6a00' },
        ocean: { label: t('Blau und Türkis'), main: '#1f4bff', accent: '#00d5ff', back: '#3a20ff', wall: '#00a0ff' },
        neon: { label: t('Pink und Cyan'), main: '#ff00c8', accent: '#00e5ff', back: '#8a00ff', wall: '#ff2090' },
      },
      scenes: [
        { key: 'doors', name: t('Einlass'), front: ['warm', 40], back: ['back', 120], wall: ['wall', 140], fade: 3000 },
        { key: 'verse', name: t('Strophe'), front: ['warmw', 180], back: ['main', 200], wall: ['wall', 150], move: ['accent', 200], fade: 800 },
        { key: 'chorus', name: t('Refrain'), front: ['warmw', 230], back: ['accent', 255], wall: ['main', 220], move: ['main', 255], fade: 300 },
        { key: 'ballad', name: t('Ballade'), front: ['warm', 150], back: ['back', 120], wall: ['wall', 90], move: ['accent', 120], fade: 2500 },
        { key: 'finale', name: t('Finale'), front: ['white', 255], back: ['main', 255], wall: ['accent', 255], move: ['white', 255], fade: 200 },
        { key: 'flash', name: t('Blitz'), front: ['white', 255], back: ['white', 255], wall: ['white', 255], move: ['white', 255], fade: 0 },
      ],
      cue: { name: t('Ablauf Konzert'), steps: [[t('Einlass'), 'doors'], [t('Intro'), 'ballad'], [t('Strophe'), 'verse'], [t('Refrain'), 'chorus'],
        [t('Ballade'), 'ballad'], [t('Finale'), 'finale'], [t('Auslass'), 'doors']] },
      loops: [{ key: 'swap', name: t('Farbwechsel'), steps: ['verse', 'chorus'], hold: 2000, fade: 800 }],
      effects: [
        { key: 'chase', kind: 'seq', name: t('Lauflicht'), seqKind: 'chase', colors: ['main', 'accent'], hold: 180, fade: 0 },
        { key: 'rainbow', kind: 'matrix', name: t('Regenbogen'), algorithm: 'Regenbogen', props: { art: 'wandernd', feinheit: '36' }, speed: 110, fallback: 'rainbow' },
        { key: 'circle', kind: 'efx', name: t('Bewegung Kreis'), algorithm: 'Circle', size: 50, duration: 6000 },
      ],
    },
    theater: {
      icon: '🎭', label: t('Theater'), desc: t('Einlass, Grundlicht, Tag, Nacht, Sonnenuntergang und Monolog – mit Ablauf und Gewitter.'),
      palettes: {
        classic: { label: t('Klassisch'), main: '#ff8a30', accent: '#80c8ff', back: '#1830a0', wall: '#ff5010' },
        cool: { label: t('Kühl'), main: '#40a0ff', accent: '#c0e0ff', back: '#0a1660', wall: '#3050ff' },
      },
      scenes: [
        { key: 'doors', name: t('Einlass'), front: ['warm', 50], back: ['back', 110], wall: ['back', 90], fade: 3000 },
        { key: 'base', name: t('Grundlicht'), front: ['warmw', 220], back: ['warmw', 170], wall: ['warm', 120], fade: 2000 },
        { key: 'day', name: t('Tag'), front: ['white', 255], back: ['accent', 230], wall: ['accent', 200], fade: 3000 },
        { key: 'night', name: t('Nacht'), front: ['warm', 30], back: ['back', 170], wall: ['back', 140], move: ['back', 120], fade: 4000 },
        { key: 'sunset', name: t('Sonnenuntergang'), front: ['warm', 150], back: ['main', 230], wall: ['wall', 255], fade: 5000 },
        { key: 'mono', name: t('Monolog'), front: ['warmw', 255], back: ['back', 40], move: ['white', 255], center: true, fade: 2000 },
        { key: 'bow', name: t('Applaus'), front: ['warmw', 255], back: ['warmw', 255], wall: ['warm', 200], move: ['warmw', 200], fade: 500 },
      ],
      cue: { name: t('Ablauf Theater'), steps: [[t('Einlass'), 'doors'], [t('Szene 1'), 'base'], [t('Szene 2'), 'day'], [t('Abend'), 'sunset'],
        [t('Nacht'), 'night'], [t('Monolog'), 'mono'], [t('Applaus'), 'bow']] },
      loops: [{ key: 'storm', name: t('Gewitter'), steps: ['night', 'flash', 'night', 'flash'], hold: [1500, 100, 300, 80], fade: 0,
        extra: { key: 'flash', name: t('Blitz (Baustein)'), front: ['white', 255], back: ['white', 255], wall: ['white', 255], fade: 0 } }],
      effects: [],
    },
    talk: {
      icon: '🎤', label: t('Vortrag'), desc: t('Helles Licht für Redner, Präsentation mit Leinwand, Diskussion und Pause.'),
      palettes: {
        neutral: { label: t('Neutral'), main: '#5f8cff', accent: '#ffffff', back: '#3050c0', wall: '#6080d0' },
        warm: { label: t('Warm'), main: '#ff9a40', accent: '#ffe2b8', back: '#c06020', wall: '#ffb060' },
      },
      scenes: [
        { key: 'doors', name: t('Einlass'), front: ['warm', 120], back: ['back', 100], wall: ['wall', 140], fade: 2000 },
        { key: 'talk', name: t('Vortrag'), front: ['white', 255], back: ['back', 60], wall: ['wall', 80], fade: 1500 },
        { key: 'slides', name: t('Präsentation (Leinwand)'), front: ['warmw', 120], wall: ['wall', 40], fade: 1500 },
        { key: 'panel', name: t('Diskussion'), front: ['warmw', 230], back: ['main', 120], wall: ['wall', 110], fade: 1500 },
        { key: 'break', name: t('Pause'), front: ['warm', 150], back: ['back', 120], wall: ['wall', 160], fade: 3000 },
      ],
      cue: { name: t('Ablauf Vortrag'), steps: [[t('Einlass'), 'doors'], [t('Begrüßung'), 'talk'], [t('Präsentation'), 'slides'], [t('Fragen'), 'panel'],
        [t('Pause'), 'break'], [t('Diskussion'), 'panel'], [t('Ende'), 'doors']] },
      effects: [],
    },
    party: {
      icon: '🎉', label: t('Party'), desc: t('Warm-up, bunte Tanzfläche, Schwarzlicht und Blitz – mit Regenbogen, Lauflicht, Funkeln und Bewegung.'),
      palettes: {
        rainbow: { label: t('Bunt'), main: '#ff00c8', accent: '#00e5ff', back: '#ffd000', wall: '#20ff40' },
        hot: { label: t('Heiß'), main: '#ff2000', accent: '#ffb000', back: '#ff0060', wall: '#ff6000' },
        cool: { label: t('Kühl'), main: '#0040ff', accent: '#00ffd0', back: '#8000ff', wall: '#00a0ff' },
      },
      scenes: [
        { key: 'warmup', name: t('Warm-up'), front: ['warm', 60], back: ['main', 160], wall: ['wall', 180], fade: 2000 },
        { key: 'dance', name: t('Tanzfläche'), front: ['off', 0], back: ['main', 255], wall: ['accent', 255], move: ['accent', 255], fade: 300 },
        { key: 'colors', name: t('Bunt'), front: ['accent', 120], back: ['back', 255], wall: ['main', 255], move: ['main', 255], fade: 500 },
        { key: 'uv', name: t('Schwarzlicht'), front: ['off', 0], back: ['#3000ff', 120], wall: ['#3000ff', 120], uv: true, needs: 'uv', fade: 1000 },
        { key: 'flash', name: t('Blitz'), front: ['white', 255], back: ['white', 255], wall: ['white', 255], move: ['white', 255], fade: 0 },
        { key: 'speech', name: t('Ansage'), front: ['warmw', 230], back: ['main', 60], wall: ['wall', 60], fade: 800 },
      ],
      loops: [{ key: 'swap', name: t('Farbwechsel'), steps: ['dance', 'colors'], hold: 1000, fade: 300 }],
      effects: [
        { key: 'rainbow', kind: 'seq', name: t('Regenbogen-Lauf'), seqKind: 'rainbow', colors: [], hold: 150, fade: 100 },
        { key: 'sparkle', kind: 'matrix', name: t('Funkeln'), algorithm: 'Funkeln', props: { farbe: 'Regenbogen', dichte: '25', nachleuchten: '4' }, speed: 60, fallback: 'alternate', colors: ['main', 'accent'] },
        { key: 'chase', kind: 'seq', name: t('Lauflicht'), seqKind: 'pingpong', colors: ['main'], hold: 120, fade: 0 },
        { key: 'bally', kind: 'efx', name: t('Bewegung Ballyhoo'), algorithm: 'Lissajous', size: 70, duration: 4000, xFrequency: 2, yFrequency: 3 },
      ],
    },
    wedding: {
      icon: '💍', label: t('Hochzeit'), desc: t('Empfang, Trauung, Dinner, Eröffnungstanz, Party und Kerzenschein – sanft und festlich.'),
      palettes: {
        rose: { label: t('Rosé und Gold'), main: '#ff6fa0', accent: '#ffd27a', back: '#e0409a', wall: '#ff9ab8' },
        champagne: { label: t('Champagner'), main: '#ffc070', accent: '#fff0d0', back: '#e09040', wall: '#ffd8a0' },
        lavender: { label: t('Lavendel'), main: '#a080ff', accent: '#ffe0f0', back: '#7050e0', wall: '#c0a0ff' },
      },
      scenes: [
        { key: 'welcome', name: t('Empfang'), front: ['warm', 160], back: ['back', 150], wall: ['wall', 200], fade: 3000 },
        { key: 'vows', name: t('Trauung'), front: ['warmw', 240], back: ['accent', 150], wall: ['wall', 120], fade: 3000 },
        { key: 'dinner', name: t('Dinner'), front: ['warm', 110], back: ['back', 90], wall: ['wall', 170], fade: 4000 },
        { key: 'firstdance', name: t('Eröffnungstanz'), front: ['warm', 60], back: ['main', 200], wall: ['main', 120], move: ['accent', 200], center: true, fade: 3000 },
        { key: 'party', name: t('Party'), front: ['off', 0], back: ['main', 255], wall: ['accent', 255], move: ['main', 255], fade: 500 },
        { key: 'candle', name: t('Kerzenschein'), front: ['#ffb060', 60], back: ['#ff9030', 50], wall: ['#ffa040', 90], fade: 5000 },
      ],
      cue: { name: t('Ablauf Hochzeit'), steps: [[t('Empfang'), 'welcome'], [t('Einzug'), 'vows'], [t('Trauung'), 'vows'], [t('Dinner'), 'dinner'],
        [t('Reden'), 'vows'], [t('Eröffnungstanz'), 'firstdance'], [t('Party'), 'party'], [t('Ausklang'), 'candle']] },
      effects: [
        { key: 'glow', kind: 'seq', name: t('Sanfter Farbverlauf'), seqKind: 'wave', colors: ['main', 'accent'], hold: 700, fade: 700, zones: ['back', 'wall'] },
        { key: 'eight', kind: 'efx', name: t('Bewegung Acht'), algorithm: 'Eight', size: 35, duration: 9000, xFrequency: 2, yFrequency: 1 },
      ],
    },
  };
}

// ---------------------------------------------------------------- Lampen: Fähigkeit und Platz

/** Fähigkeiten einer Lampe aus den Kanalrollen */
export function capsOf(f) {
  const r = {};
  for (const c of f.channels || []) r[c.role] = true;
  return {
    color: !!(r.red || r.green || r.blue || r.cyan || r.magenta || r.colorWheel),
    white: !!r.white, amber: !!r.amber, uv: !!r.uv, cct: !!r.cct, dimmer: !!r.dimmer,
    moving: !!(r.pan || r.tilt),
    light: !!(r.red || r.green || r.blue || r.cyan || r.colorWheel || r.white || r.amber || r.uv || r.dimmer || r.cct || r.lime),
  };
}
/** kurzer Schlüssel der Fähigkeit (für Anzeige und Test): rgb, white, cct, dimmer, uv, none (+ moving) */
export function capKind(f) {
  const c = capsOf(f);
  if (c.color) return 'rgb';
  if (c.cct) return 'cct';
  if (c.white || c.amber) return 'white';
  if (c.dimmer) return 'dimmer';
  if (c.uv) return 'uv';
  return 'none';
}

/**
 * Platz einer Lampe: 'front' (vor der Bühne / über dem Publikum), 'back' (über oder auf der Bühne, Gegenlicht), 'wall' (an den
 * Seitenwänden, Fluter). Ohne verschiedene Plätze (alle Lampen an derselben Stelle, nicht platziert) gelten alle als Frontlicht.
 */
export function zoneOf(f, venue, all) {
  const d = roomDims(venue);
  if (all && all.length > 1 && all.every((g) => Math.abs((g.x || 0) - (f.x || 0)) < 0.01 && Math.abs((g.z || 0) - (f.z || 0)) < 0.01)) return 'front';
  const x = Math.abs(f.x || 0), z = f.z || 0;
  if (x >= d.width / 2 - 1.2 && !capsOf(f).moving) return 'wall';
  return z >= d.stageDepth ? 'front' : 'back';
}

// ---------------------------------------------------------------- Farben

const hexRgb = (h) => { const n = parseInt(String(h).replace('#', ''), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** weiß oder warm (Glühlampen-Ton): so auch mit Lampen ohne Farbmischung sinnvoll */
export function whiteish(hex) {
  const c = hexRgb(hex), mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
  if (mx < 1) return true;
  if ((mx - mn) / mx < 0.45) return true;
  return c[0] === mx && c[1] >= 0.45 * c[0] && c[2] <= c[1];
}
/** Farbe aus Palette, Namen oder #rrggbb */
export function resolveColor(tok, pal) {
  if (typeof tok !== 'string') return NAMED.off;
  if (tok.charAt(0) === '#') return tok;
  if (pal && typeof pal[tok] === 'string') return pal[tok];
  return NAMED[tok] || NAMED.white;
}

/** Pan/Tilt (16 bit) für einen Moving Head auf den Punkt p (wie aimAt in sim/examples.js) */
export function aimValues(f, p) {
  const d = [p.x - (f.x || 0), p.y - (f.y || 0), p.z - (f.z || 0)], l = Math.hypot(d[0], d[1], d[2]) || 1;
  const down = f.mount === 'floor' ? 1 : -1;
  const tilt = (Math.acos(Math.max(-1, Math.min(1, (down * d[1]) / l))) * 180) / Math.PI;
  const pan = (Math.atan2(d[0], d[2]) * 180) / Math.PI - (f.aimPan || 0);
  const v16 = (deg, range) => Math.round(Math.max(0, Math.min(1, deg / (range || 540) + 0.5)) * 65535);
  const P = v16(pan * (f.invertPan ? -1 : 1), f.panRange), T = v16(tilt * (f.invertTilt ? -1 : 1), f.tiltRange || 270);
  return { pan: P >> 8, panFine: P & 255, tilt: T >> 8, tiltFine: T & 255 };
}

/**
 * Kanalwerte einer Lampe für einen Bereich einer Szene.
 * @param {object} f  Lampe (channels, x, y, z …)
 * @param {[string, number]|undefined} part  [Farbe, Helligkeit]; fehlt = dunkel
 * @returns {(number|null)[]}  je Kanal (null = nicht Teil der Szene)
 */
export function lampValues(f, part, o) {
  const caps = capsOf(f);
  let hex = part ? resolveColor(part[0], o.palette) : NAMED.off;
  let level = part ? Math.max(0, Math.min(255, Math.round(part[1]))) : 0;
  if (hex === NAMED.off) level = 0;
  if (level > 0 && !caps.color && !whiteish(hex)) {
    // Lampe ohne Farbmischung: Farbe geht nicht – vorne trotzdem warm (Gesichter), sonst aus
    if (o.zone === 'front') { hex = NAMED.warm; level = Math.round(level * 0.7); } else level = 0;
  }
  const cv = o.colorValues || coreColorValues;
  const v = cv(f, level > 0 ? hex : NAMED.off, level, o.mix);
  const out = [];
  for (let i = 0; i < f.channels.length; i++) {
    const c = f.channels[i];
    let x = v[i];
    if (c.role === 'strobe') x = openShutterValue(f);
    else if ((x === null || x === undefined) && (c.role === 'other' || c.role === 'colorWheel')) x = noFunctionValue(c);
    if (c.role === 'uv') x = o.uv && level > 0 ? 255 : 0;
    if (c.role === 'dimmer' && o.uv && caps.uv && !caps.color) x = level > 0 ? 255 : 0;
    out.push(x === undefined ? null : x);
  }
  if (caps.moving && level > 0 && o.aim) {
    const a = aimValues(f, o.aim);
    f.channels.forEach((c, i) => { if (a[c.role] !== undefined) out[i] = a[c.role]; });
  }
  return out;
}

// ---------------------------------------------------------------- Vorschlag

const uniq = (list) => list.filter((x, i) => list.indexOf(x) === i);

/**
 * Stimmungs-Paket für die vorhandenen Lampen berechnen.
 * @param {string} key  Paket (PACK_KEYS)
 * @param {{fixtures: object[], groups?: object[], venue?: object, palette?: string, mix?: object, t?: Function, colorValues?: Function}} o
 *   fixtures: Lampen wie st.show.fixtures (id, qlcId, name, channels, x, y, z, mount, pooled); groups: { id, name, fixtures (Lampen-IDs), qlcGid }
 * @returns {{key, label, palette: string, palettes: object, items: object[], lamps: object[], zones: object}}
 *   items: { key, kind: 'scene'|'cue'|'loop'|'sequence'|'matrix'|'efx', name, on, colors: [hex], … } – scene: values [{fixture, channel, value}]
 *   und byLamp (Lampen-ID → Werte je Kanal, für das Farbfeld); cue/loop: steps [{ref, note, hold, fadeIn}]; sequence: fixtures, steps;
 *   matrix: group (QLC+-ID), algorithm, colors, props, speed; efx: fixtures, params, duration
 */
export function buildPack(key, o) {
  const t = o.t || fill;
  const defs = packDefs(t);
  const def = defs[key];
  if (!def) throw new Error('unknown pack ' + key);
  const palKey = def.palettes[o.palette] ? o.palette : Object.keys(def.palettes)[0];
  const pal = def.palettes[palKey];
  const lamps = (o.fixtures || []).filter((f) => !f.pooled && Number.isInteger(f.qlcId) && capsOf(f).light);
  const d = roomDims(o.venue);
  const center = stageCenter(d);
  const zones = {};
  for (const f of lamps) zones[f.id] = zoneOf(f, o.venue, lamps);
  const hasUv = lamps.some((f) => capsOf(f).uv);
  const movers = lamps.filter((f) => capsOf(f).moving);
  const items = [];
  const sceneItem = (s) => {
    const byLamp = {}, values = [], colors = [];
    for (const f of lamps) {
      const z = zones[f.id];
      const mv = capsOf(f).moving;
      let part = mv && s.move ? s.move : s[z];
      if (s.center && !mv && z === 'front' && part) {
        // nur die mittleren Frontlampen (Monolog, Eröffnungstanz): außen dunkler
        const fr = lamps.filter((g) => zones[g.id] === 'front' && !capsOf(g).moving).map((g) => Math.abs(g.x || 0)).sort((a, b) => a - b);
        const lim = fr.length > 2 ? fr[Math.floor((fr.length - 1) / 2)] + 0.01 : Infinity;
        if (Math.abs(f.x || 0) > lim) part = [part[0], Math.round(part[1] * 0.25)];
      }
      const v = lampValues(f, part, { palette: pal, zone: z, mix: o.mix, uv: !!s.uv, colorValues: o.colorValues, aim: mv ? center : null });
      byLamp[f.id] = v;
      v.forEach((x, ch) => { if (x !== null && x !== undefined) values.push({ fixture: f.qlcId, channel: ch, value: Math.max(0, Math.min(255, Math.round(x))) }); });
      if (part && part[1] > 0 && part[0] !== 'off') colors.push(resolveColor(part[0], pal));
    }
    return { key: 'scene:' + s.key, ref: s.key, kind: 'scene', name: s.name, on: true, colors: uniq(colors), values: values, byLamp: byLamp, fade: s.fade || 0 };
  };
  if (!lamps.length) return { key: key, label: def.label, palette: palKey, palettes: def.palettes, items: [], lamps: [], zones: zones };
  for (const s of def.scenes) {
    if (s.needs === 'uv' && !hasUv) continue;
    items.push(sceneItem(s));
  }
  const sceneKeys = items.map((x) => x.ref);
  if (def.cue) {
    items.push({ key: 'cue', kind: 'cue', name: def.cue.name, on: true, colors: [],
      steps: def.cue.steps.filter((st) => sceneKeys.indexOf(st[1]) >= 0).map((st) => ({ ref: st[1], note: st[0], hold: null, fadeIn: 0 })) });
  }
  for (const lp of def.loops || []) {
    if (lp.extra && sceneKeys.indexOf(lp.extra.key) < 0) { const ex = sceneItem(lp.extra); ex.part = true; items.push(ex); sceneKeys.push(lp.extra.key); }
    const steps = lp.steps.filter((k) => sceneKeys.indexOf(k) >= 0).map((k, i) => ({ ref: k, note: '', hold: Array.isArray(lp.hold) ? lp.hold[i] : lp.hold, fadeIn: lp.fade || 0 }));
    if (steps.length >= 2) items.push({ key: 'loop:' + lp.key, kind: 'loop', name: lp.name, on: true, colors: [], steps: steps });
  }
  // Effekte
  const colorLamps = lamps.filter((f) => capsOf(f).color && !capsOf(f).moving);
  const seqItem = (e, seqKind, cols) => {
    let list = colorLamps.filter((f) => !e.zones || e.zones.indexOf(zones[f.id]) >= 0);
    if (list.length < 2) list = colorLamps;
    if (list.length < 2) return null;
    const base = [];
    for (const f of list) for (let ch = 0; ch < f.channels.length; ch++) base.push([f.qlcId, ch, 0]);
    const cv = o.colorValues || ((f, hex, level) => coreColorValues(f, hex, level, o.mix));
    const steps = makeSteps({ kind: seqKind, slots: orderSlots(list, 'room', null, null), all: list, colors: cols.length ? cols : ['#ffffff'], count: 12,
      fadeIn: e.fade || 0, hold: e.hold || 500, base: base, othersOff: true, colorValues: cv, note: e.name });
    return { key: 'fx:' + e.key, kind: 'sequence', name: e.name, on: true, colors: seqKind === 'rainbow' ? ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'] : cols,
      fixtures: list.map((f) => f.qlcId), steps: steps };
  };
  for (const e of def.effects || []) {
    const cols = (e.colors || []).map((c) => resolveColor(c, pal));
    if (e.kind === 'seq') { const it = seqItem(e, e.seqKind, cols); if (it) items.push(it); continue; }
    if (e.kind === 'matrix') {
      const colorIds = {};
      for (const f of colorLamps) colorIds[f.id] = true;
      const groups = (o.groups || []).filter((g) => Number.isInteger(g.qlcGid) && g.fixtures.length >= 3 && g.fixtures.every((id) => colorIds[id]))
        .sort((a, b) => b.fixtures.length - a.fixtures.length);
      if (groups.length) {
        items.push({ key: 'fx:' + e.key, kind: 'matrix', name: t('{effect} – {group}', { effect: e.name, group: groups[0].name }), on: true,
          colors: cols.length ? cols : ['#ff0000', '#00ff00', '#0000ff'], group: groups[0].qlcGid, algorithm: e.algorithm, props: e.props || {}, speed: e.speed || 0,
          matrixColors: cols.length ? [cols[0], cols[1] || null] : null });
      } else if (e.fallback) {
        const it = seqItem(e, e.fallback, cols.length ? cols : [pal.main, pal.accent]);
        if (it) items.push(it);
      }
      continue;
    }
    if (e.kind === 'efx' && movers.length) {
      const sz = e.size || 50, line = e.algorithm === 'Line';
      const params = { algorithm: e.algorithm, width: sz, height: line ? 0 : Math.round(sz * 0.8) };
      if (e.xFrequency) params.xFrequency = e.xFrequency;
      if (e.yFrequency) params.yFrequency = e.yFrequency;
      items.push({ key: 'fx:' + e.key, kind: 'efx', name: e.name, on: true, colors: [], fixtures: movers.map((f) => f.qlcId), params: params, duration: e.duration || 6000 });
    }
  }
  return { key: key, label: def.label, palette: palKey, palettes: def.palettes, items: items, lamps: lamps, zones: zones };
}

/** gewählte Teile: abhängige Abläufe verlieren Schritte abgewählter Szenen (weniger als 1 bzw. 2 Schritte = Ablauf entfällt) */
export function chosenItems(pack, on) {
  const isOn = (it) => (on && on[it.key] !== undefined ? !!on[it.key] : it.on);
  const scenes = {};
  for (const it of pack.items) if (it.kind === 'scene' && (isOn(it) || it.part)) scenes[it.ref] = true;
  const out = [];
  const usedParts = {};
  for (const it of pack.items) {
    if (it.kind === 'scene') continue;
    if (!isOn(it)) continue;
    if (it.kind === 'cue' || it.kind === 'loop') {
      const steps = it.steps.filter((s) => scenes[s.ref]);
      if (it.kind === 'loop' ? uniq(steps.map((s) => s.ref)).length < 2 : !steps.length) continue;
      for (const s of steps) usedParts[s.ref] = true;
      out.push(copyWith(it, 'steps', steps));
    } else out.push(it);
  }
  const sc = pack.items.filter((it) => it.kind === 'scene' && (it.part ? usedParts[it.ref] : isOn(it)));
  return sc.concat(out);
}

function copyWith(o, k, v) { const r = {}; for (const x in o) r[x] = o[x]; r[k] = v; return r; }
function fill(s, v) { return v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s; }
