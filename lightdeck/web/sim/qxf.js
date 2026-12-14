// Import von QLC+-Gerätedefinitionen (.qxf) – so passen Kanalbelegung und Modus exakt zu dem, was in QLC+ gepatcht ist.

import { t } from '../js/i18n.js';

const PRESET_ROLE = {
  IntensityMasterDimmer: 'dimmer', IntensityDimmer: 'dimmer',
  IntensityRed: 'red', IntensityGreen: 'green', IntensityBlue: 'blue', IntensityWhite: 'white',
  IntensityAmber: 'amber', IntensityUV: 'uv', IntensityLime: 'lime', IntensityCyan: 'cyan',
  IntensityMagenta: 'magenta', IntensityYellow: 'yellow',
  PositionPan: 'pan', PositionPanFine: 'panFine', PositionTilt: 'tilt', PositionTiltFine: 'tiltFine',
  SpeedPanTiltSlowFast: 'ptSpeed', SpeedPanTiltFastSlow: 'ptSpeed',
  ColorWheel: 'colorWheel', ColorMacro: 'colorWheel', ColorWheelFine: 'other',
  GoboWheel: 'gobo', GoboIndex: 'other',
  BeamZoomSmallBig: 'zoom', BeamZoomBigSmall: 'zoom', BeamZoomFine: 'other', BeamFocusNearFar: 'focus', BeamFocusFarNear: 'focus',
  ShutterStrobeSlowFast: 'strobe', ShutterStrobeFastSlow: 'strobe', ShutterIrisMinToMax: 'other',
  PrismRotationSlowFast: 'prism', PrismRotationFastSlow: 'prism',
  ColorCTCMixer: 'cct', ColorCTOMixer: 'cct', ColorCTBMixer: 'cct',
};
const COLOUR_ROLE = { red: 'red', green: 'green', blue: 'blue', white: 'white', amber: 'amber', uv: 'uv', lime: 'lime', cyan: 'cyan', magenta: 'magenta', yellow: 'yellow', indigo: 'uv' };
const COLOR_NAMES = {
  white: '#ffffff', weiss: '#ffffff', weiß: '#ffffff', red: '#ff2020', rot: '#ff2020', orange: '#ff8a00',
  yellow: '#ffe600', gelb: '#ffe600', green: '#20ff40', grün: '#20ff40', gruen: '#20ff40', blue: '#2040ff', blau: '#2040ff',
  cyan: '#20e0ff', magenta: '#ff30d0', pink: '#ff60b0', purple: '#9030ff', violet: '#9030ff', lila: '#9030ff',
  amber: '#ffb000', uv: '#6a20ff', lime: '#a0ff20', ctb: '#cfe0ff', cto: '#ffcf90', 'light blue': '#80c0ff',
};

const kids = (el, tag) => [...el.children].filter((c) => c.tagName === tag);
const kid = (el, tag) => kids(el, tag)[0];
const txt = (el, tag) => kid(el, tag)?.textContent.trim() || '';

function channelRole(ch) {
  const name = ch.getAttribute('Name') || '';
  const preset = ch.getAttribute('Preset');
  if (preset && PRESET_ROLE[preset]) return PRESET_ROLE[preset];
  const group = kid(ch, 'Group');
  const g = group?.textContent.trim();
  const fine = group?.getAttribute('Byte') === '1' || /fine/i.test(name);
  const n = name.toLowerCase();
  if (g === 'Intensity') {
    if (fine) return 'other';
    const colour = txt(ch, 'Colour').toLowerCase();
    if (COLOUR_ROLE[colour]) return COLOUR_ROLE[colour];
    for (const k of Object.keys(COLOUR_ROLE)) if (n.includes(k)) return COLOUR_ROLE[k];
    return 'dimmer';
  }
  if (g === 'Pan') return fine ? 'panFine' : 'pan';
  if (g === 'Tilt') return fine ? 'tiltFine' : 'tilt';
  if (/farbtemp|colou?r ?temp|\bcct\b|\bct[cob]\b|kelvin/.test(n)) return fine ? 'other' : 'cct';
  if (g === 'Colour') return fine ? 'other' : 'colorWheel';
  if (g === 'Gobo') return fine ? 'other' : 'gobo';
  if (g === 'Shutter') return /iris/.test(n) ? 'other' : 'strobe';
  if (g === 'Speed') return /pan|tilt|p\/t|move/.test(n) ? 'ptSpeed' : 'other';
  if (g === 'Prism') return 'prism';
  if (g === 'Beam') return /zoom/.test(n) ? 'zoom' : /focus/.test(n) ? 'focus' : 'other';
  // Fallback über den Namen
  if (/pan/.test(n)) return fine ? 'panFine' : 'pan';
  if (/tilt/.test(n)) return fine ? 'tiltFine' : 'tilt';
  if (/dimmer|intensity/.test(n)) return fine ? 'other' : 'dimmer';
  if (/strobe|shutter/.test(n)) return 'strobe';
  if (/zoom/.test(n)) return 'zoom';
  return 'other';
}

function capabilities(ch) {
  return kids(ch, 'Capability').map((c) => ({
    min: +c.getAttribute('Min'), max: +c.getAttribute('Max'), preset: c.getAttribute('Preset') || '',
    color: c.getAttribute('Res1') || c.getAttribute('Res') || c.getAttribute('Color') || '', name: c.textContent.trim(),
  }));
}

function wheelFromCaps(caps) {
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
    if (color) out.push({ min: c.min, max: c.max, color, name: c.name, ...(macro ? { macro: true } : {}) });
  }
  return out.some((s) => s.color) ? out : null;
}

function strobeFromCaps(caps) {
  if (!caps.length) return null;
  return caps.map((c) => {
    const n = c.name.toLowerCase(), p = c.preset;
    let kind = 'open';
    // Reihenfolge wichtig: „Kein Strobe“ / „No strobe“ / Preset ShutterOpen ist offen, obwohl „strobe“ im Namen steht
    if (p === 'ShutterOpen' || /\b(no|kein|ohne|without)\b\s*(strob|effect|flash)|\bopen\b|\boffen\b/.test(n)) kind = 'open';
    else if (p === 'ShutterClose' || /close|blackout|\boff\b|\bzu\b|no output/.test(n)) kind = 'closed';
    else if (/^Strobe|^Pulse|^Ramp/.test(p) || /strob|pulse|flash|random|blitz/.test(n)) kind = 'strobe';
    const reverse = p === 'StrobeFastToSlow' || /fast.*slow|schnell.*langsam/.test(n);
    return { min: c.min, max: c.max, kind, reverse };
  });
}

/** @returns {{manufacturer, model, modes: {name, channels: string[]}[], build(modeIndex): object}} */
export function parseQxf(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error(t('Datei ist kein gültiges XML.'));
  const root = doc.documentElement;
  if (root.tagName !== 'FixtureDefinition') throw new Error(t('Keine QLC+-Gerätedefinition (FixtureDefinition fehlt).'));
  const manufacturer = txt(root, 'Manufacturer'), model = txt(root, 'Model');
  const channels = new Map(kids(root, 'Channel').map((c) => [c.getAttribute('Name'), c]));
  const globalPhys = kid(root, 'Physical');
  const modes = kids(root, 'Mode').map((m) => ({
    el: m, name: m.getAttribute('Name'),
    channels: kids(m, 'Channel').sort((a, b) => +a.getAttribute('Number') - +b.getAttribute('Number')).map((c) => c.textContent.trim()),
    heads: kids(m, 'Head').map((h) => kids(h, 'Channel').map((c) => +c.textContent)),
  }));
  if (!modes.length) throw new Error(t('Die Definition enthält keinen Modus.'));

  function build(modeIndex) {
    const mode = modes[modeIndex];
    const headOf = new Map();
    if (mode.heads.length > 1) mode.heads.forEach((list, h) => list.forEach((i) => headOf.set(i, h + 1)));
    let colorWheel = null, strobeMap = null;
    const chans = mode.channels.map((name, i) => {
      const el = channels.get(name);
      const role = el ? channelRole(el) : 'other';
      const perHead = ['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow', 'strobe'].includes(role);
      if (el && role === 'colorWheel' && !colorWheel) colorWheel = wheelFromCaps(capabilities(el));
      if (el && role === 'strobe' && !strobeMap) strobeMap = strobeFromCaps(capabilities(el));
      // LightDeck Console: Fähigkeiten des Kanals (Programme, Farbmakros, Geschwindigkeit …) für die Auswahl in Szenen – nur, wenn
      // der Kanal wirklich mehrere benannte Bereiche hat (nicht 0–255 „Intensität“)
      const caps = el ? capabilities(el).filter((c) => c.max >= c.min).map(({ min, max, name: n, preset }) => ({ min, max, name: n, ...(preset ? { preset } : {}) })) : [];
      return { role, head: perHead ? (headOf.get(i) || 0) : 0, name, ...(caps.length >= 2 ? { caps } : {}) };
    });
    const phys = kid(mode.el, 'Physical') || globalPhys;
    const focus = phys && kid(phys, 'Focus');
    const lens = phys && kid(phys, 'Lens');
    const dMin = +(lens?.getAttribute('DegreesMin') || 0), dMax = +(lens?.getAttribute('DegreesMax') || 0);
    const fx = {
      name: model || 'Import', type: 'qxf', channels: chans, colorWheel, strobeMap,
      qxf: { manufacturer, model, mode: mode.name },
      panRange: +(focus?.getAttribute('PanMax') || 540) || 540,
      tiltRange: +(focus?.getAttribute('TiltMax') || 270) || 270,
    };
    if (dMax > 0) { fx.beamAngle = dMax; fx.zoomMin = dMin || dMax; fx.zoomMax = dMax; }
    // LightDeck Console: Größe des Gehäuses (größte Kante aus <Dimensions>, mm → m) für die Darstellung im Raum
    const dim = phys && kid(phys, 'Dimensions');
    const edge = Math.max(0, ...['Width', 'Height', 'Depth'].map((k) => +(dim?.getAttribute(k) || 0) || 0));
    if (edge > 0) fx.bodySize = Math.min(1.2, Math.max(0.08, edge / 1000));
    if (!chans.some((c) => ['red', 'green', 'blue', 'white', 'amber', 'cyan'].includes(c.role)) && !colorWheel) fx.lampColor = '#fff4e0';
    return fx;
  }
  return { manufacturer, model, modes: modes.map((m) => ({ name: m.name, channels: m.channels })), build };
}
