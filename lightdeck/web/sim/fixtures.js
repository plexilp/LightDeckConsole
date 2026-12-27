// Lampentypen, Kanalrollen und die Umrechnung DMX-Werte -> Licht (Farbe, Helligkeit, Richtung)

import { t } from '../js/i18n.js';

/** Kanalrollen mit deutschem Namen – so landen sie auch als Kanalnamen in exportierten Gerätedefinitionen (.qxf), daher nicht übersetzt */
export const ROLES = {
  dimmer: 'Dimmer', red: 'Rot', green: 'Grün', blue: 'Blau', white: 'Weiß', amber: 'Amber',
  uv: 'UV', lime: 'Lime', cyan: 'Cyan', magenta: 'Magenta', yellow: 'Gelb',
  pan: 'Pan', panFine: 'Pan fein', tilt: 'Tilt', tiltFine: 'Tilt fein', ptSpeed: 'P/T-Speed',
  strobe: 'Strobe/Shutter', colorWheel: 'Farbrad', gobo: 'Gobo', prism: 'Prisma',
  zoom: 'Zoom', focus: 'Fokus', cct: 'Farbtemperatur (warm → kalt)', other: 'Sonstiges',
};
/** dieselben Rollen zum Anzeigen, in der Sprache der Oberfläche (LightDeck Console) */
export const ROLE_LABELS = {
  dimmer: t('Dimmer'), red: t('Rot'), green: t('Grün'), blue: t('Blau'), white: t('Weiß'), amber: t('Amber'),
  uv: t('UV'), lime: t('Lime'), cyan: t('Cyan'), magenta: t('Magenta'), yellow: t('Gelb'),
  pan: t('Pan'), panFine: t('Pan fein'), tilt: t('Tilt'), tiltFine: t('Tilt fein'), ptSpeed: t('P/T-Speed'),
  strobe: t('Strobe/Shutter'), colorWheel: t('Farbrad'), gobo: t('Gobo'), prism: t('Prisma'),
  zoom: t('Zoom'), focus: t('Fokus'), cct: t('Farbtemperatur (warm → kalt)'), other: t('Sonstiges'),
};

const SPOT_WHEEL = [
  { min: 0, max: 15, color: '#ffffff', name: 'Weiß' }, { min: 16, max: 31, color: '#ff2020', name: 'Rot' },
  { min: 32, max: 47, color: '#ff8a00', name: 'Orange' }, { min: 48, max: 63, color: '#ffe600', name: 'Gelb' },
  { min: 64, max: 79, color: '#20ff40', name: 'Grün' }, { min: 80, max: 95, color: '#2040ff', name: 'Blau' },
  { min: 96, max: 111, color: '#20e0ff', name: 'Cyan' }, { min: 112, max: 127, color: '#ff30d0', name: 'Magenta' },
];

/** Vorlagen. layout: Kanalrollen in DMX-Reihenfolge, "rolle@kopf" für Mehrkopf-Geräte. */
export const PRESETS = {
  dimmer: { label: 'Dimmer / Halogen-PAR (1 Kanal)', layout: 'dimmer', lampColor: '#ffc27a', beamAngle: 30 },
  rgb: { label: 'Generic RGB (3 Kanal)', layout: 'red,green,blue', beamAngle: 25 },
  rgbw: { label: 'Generic RGBW (4 Kanal)', layout: 'red,green,blue,white', beamAngle: 25 },
  par6: { label: 'LED-PAR RGBW (6 Kanal)', layout: 'dimmer,red,green,blue,white,strobe', beamAngle: 25 },
  par7: { label: 'LED-PAR RGBWA+UV (7 Kanal)', layout: 'dimmer,red,green,blue,white,amber,uv', beamAngle: 25 },
  wash: { label: 'Moving Head Wash RGBW (12 Kanal)', layout: 'pan,panFine,tilt,tiltFine,ptSpeed,dimmer,strobe,red,green,blue,white,zoom', zoomMin: 8, zoomMax: 40 },
  spot: { label: 'Moving Head Spot (11 Kanal)', layout: 'pan,panFine,tilt,tiltFine,ptSpeed,dimmer,strobe,colorWheel,gobo,prism,zoom', zoomMin: 10, zoomMax: 24, colorWheel: SPOT_WHEEL },
  bar4: { label: 'LED-Bar 4×RGB (12 Kanal)', layout: 'red@1,green@1,blue@1,red@2,green@2,blue@2,red@3,green@3,blue@3,red@4,green@4,blue@4', beamAngle: 30 },
  strobe: { label: 'Strobe (2 Kanal: Dimmer, Rate)', layout: 'dimmer,strobe', lampColor: '#eef4ff', beamAngle: 70, strobeFrom: 1 },
  blinder: { label: 'Blinder 2-fach (2 Kanal)', layout: 'dimmer@1,dimmer@2', lampColor: '#ffb560', beamAngle: 60 },
  cctSpot: { label: 'Scheinwerfer: Dimmer + Farbtemperatur (2 Kanal)', layout: 'dimmer,cct', lampColor: '#fff1dc', beamAngle: 25 },
};
/** Namen der Vorlagen zum Anzeigen (label oben bleibt deutsch: daraus entsteht der Modellname exportierter Gerätedefinitionen) */
export const PRESET_LABELS = {
  dimmer: t('Dimmer / Halogen-PAR (1 Kanal)'), rgb: t('Generic RGB (3 Kanal)'), rgbw: t('Generic RGBW (4 Kanal)'),
  par6: t('LED-PAR RGBW (6 Kanal)'), par7: t('LED-PAR RGBWA+UV (7 Kanal)'), wash: t('Moving Head Wash RGBW (12 Kanal)'),
  spot: t('Moving Head Spot (11 Kanal)'), bar4: t('LED-Bar 4×RGB (12 Kanal)'), strobe: t('Strobe (2 Kanal: Dimmer, Rate)'),
  blinder: t('Blinder 2-fach (2 Kanal)'), cctSpot: t('Scheinwerfer: Dimmer + Farbtemperatur (2 Kanal)'),
};

/** Farbtemperatur-Kanal: 0 = warm (ca. 2700 K) … 1 = kalt (ca. 6500 K), als Lichtfarbe */
const CCT_WARM = [1, 0.66, 0.35], CCT_COLD = [0.8, 0.87, 1];
export const cctColor = (k) => CCT_WARM.map((w, i) => w + (CCT_COLD[i] - w) * Math.max(0, Math.min(1, k)));

export function parseLayout(text) {
  return String(text).split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).map((tok) => {
    const [role, head] = tok.split('@');
    const r = ROLES[role] ? role : (Object.keys(ROLES).find((k) => k.toLowerCase() === role.toLowerCase()) || 'other');
    return { role: r, head: head ? Math.max(1, parseInt(head, 10) || 1) : 0 };
  });
}
export function layoutToText(channels) {
  return channels.map((c) => c.role + (c.head ? '@' + c.head : '')).join(', ');
}

let nextId = 1;
export function newId() { return 'fx' + Date.now().toString(36) + (nextId++); }

export function createFixture(presetKey, opts = {}) {
  const p = PRESETS[presetKey] || PRESETS.par6;
  return normalizeFixture({
    id: newId(), name: opts.name || p.label.replace(/\s*\(.*\)$/, ''), type: presetKey,
    universe: 1, address: 1, channels: parseLayout(p.layout),
    lampColor: p.lampColor || '#ffffff', beamAngle: p.beamAngle || 25,
    zoomMin: p.zoomMin || 10, zoomMax: p.zoomMax || 35, colorWheel: p.colorWheel ? structuredClone(p.colorWheel) : null,
    strobeFrom: p.strobeFrom ?? 10,
    ...opts,
  });
}

/** Fehlende Felder ergänzen (auch für geladene Shows älterer Versionen). */
export function normalizeFixture(f) {
  const d = {
    name: 'Lampe', type: 'custom', universe: 1, address: 1, channels: [], x: 0, y: 5.5, z: 2,
    mount: 'truss', panRange: 540, tiltRange: 270, invertPan: false, invertTilt: false,
    aimPan: 0, aimTilt: 30, lampColor: '#ffffff', beamAngle: 25, zoomMin: 10, zoomMax: 35,
    colorWheel: null, strobeFrom: 10, strobeMap: null, cellWidth: 0.25,
  };
  const out = { ...d, ...f };
  out.id = out.id || newId();
  out.universe = clampInt(out.universe, 1, 63999);
  out.address = clampInt(out.address, 1, 512);
  return out;
}
const clampInt = (v, a, b) => Math.max(a, Math.min(b, parseInt(v, 10) || a));

export const headCount = (f) => Math.max(1, ...f.channels.map((c) => c.head || 0));
export const hasRole = (f, role) => f.channels.some((c) => c.role === role);
export const isMoving = (f) => hasRole(f, 'pan') || hasRole(f, 'tilt');
export const footprint = (f) => f.channels.length;

/** Liest einen Wert 0..1 für eine Rolle. Kopf-spezifisch zuerst, dann gerätweit. undefined wenn nicht vorhanden. */
function reader(f, dmx) {
  const base = f.address - 1;
  const idx = {};
  f.channels.forEach((c, i) => { idx[c.role + '@' + (c.head || 0)] ??= i; });
  const raw = (role, head = 0) => {
    let i = idx[role + '@' + head];
    if (i === undefined && head) i = idx[role + '@0'];
    if (i === undefined) return undefined;
    const a = base + i;
    return a < 512 ? dmx[a] : 0;
  };
  return { raw, val: (role, head = 0) => { const v = raw(role, head); return v === undefined ? undefined : v / 255; }, has: (r, h = 0) => idx[r + '@' + h] !== undefined || idx[r + '@0'] !== undefined };
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [1, 1, 1];
  const n = parseInt(m[1], 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

/** Shutter/Strobe: 0 = zu, 1 = offen. Generische Regel: < strobeFrom offen, sonst Strobe 1–25 Hz. */
function shutter(f, v, t) {
  if (v === undefined) return 1;
  if (f.strobeMap) {
    const cap = f.strobeMap.find((c) => v >= c.min && v <= c.max);
    if (cap) {
      if (cap.kind === 'closed') return 0;
      if (cap.kind === 'strobe') {
        const k = cap.max > cap.min ? (v - cap.min) / (cap.max - cap.min) : 0.5;
        return strobeWave(cap.reverse ? 1 - k : k, t);
      }
      return 1;
    }
    return 1;
  }
  if (v < f.strobeFrom) return 1;
  return strobeWave((v - f.strobeFrom) / Math.max(1, 255 - f.strobeFrom), t);
}
function strobeWave(k, t) {
  const hz = 1 + k * 24;
  return ((t * hz) % 1) < 0.18 ? 1 : 0;
}

/**
 * Berechnet den Lichtzustand eines Geräts.
 * @returns {{heads: {rgb:number[], intensity:number}[], pan:number, tilt:number, beamAngle:number, gobo:number, prism:boolean}}
 * pan/tilt in Grad relativ zur Mitte.
 */
export function evaluate(f, dmx, t) {
  const r = reader(f, dmx);
  const n = headCount(f);
  const heads = [];
  const colorRoles = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow'];
  for (let h = 1; h <= n; h++) {
    const hh = n > 1 ? h : 0;
    let rgb;
    const anyColor = colorRoles.some((c) => r.has(c, hh));
    // LightDeck Console: Smart-Home-Lampe „Farbe + Weiß“ ohne Farbe = Weiß in Farbtemperatur (wie der Ausgang „Smart Home“ sie sendet)
    const ctWhite = f.ctWhite && anyColor && r.has('cct', hh) && !['red', 'green', 'blue'].some((c) => (r.raw(c, hh) || 0) > 0);
    if (ctWhite) rgb = cctColor(r.val('cct', hh) ?? 0);
    else if (anyColor) {
      const R = r.val('red', hh) || 0, G = r.val('green', hh) || 0, B = r.val('blue', hh) || 0;
      const W = r.val('white', hh) || 0, A = r.val('amber', hh) || 0, U = r.val('uv', hh) || 0, L = r.val('lime', hh) || 0;
      rgb = [R + W + A + U * 0.35 + L * 0.6, G + W + A * 0.72 + L, B + W + U * 0.9 + L * 0.1];
      if (r.has('cyan', hh) || r.has('magenta', hh) || r.has('yellow', hh)) {
        const C = r.val('cyan', hh) || 0, M = r.val('magenta', hh) || 0, Y = r.val('yellow', hh) || 0;
        const base = (r.has('red', hh) || r.has('green', hh) || r.has('blue', hh)) ? rgb : [1 + W, 1 + W, 1 + W];
        rgb = [base[0] * (1 - C), base[1] * (1 - M), base[2] * (1 - Y)];
      }
    } else if (r.has('cct', hh)) {
      rgb = cctColor(r.val('cct', hh) ?? 0); // weißes Licht mit einstellbarer Farbtemperatur
    } else {
      rgb = hexToRgb(f.lampColor);
    }
    if (f.colorWheel && r.has('colorWheel')) {
      const v = r.raw('colorWheel', hh);
      const slot = f.colorWheel.find((c) => v >= c.min && v <= c.max);
      if (slot?.keep) { /* „Nothing“: Farbe aus den Farbkanälen */ }
      else if (slot?.macro) rgb = hexToRgb(slot.color); // Farbmakro setzt die Farbe direkt
      else if (slot) { const c = hexToRgb(slot.color); rgb = [rgb[0] * c[0], rgb[1] * c[1], rgb[2] * c[2]]; }
      else rgb = hsl((t * 0.25) % 1); // Farbrad-Rotation bzw. Farbwechsel-Makro
    }
    const m = Math.max(rgb[0], rgb[1], rgb[2], 1e-6);
    let intensity = m < 1e-5 ? 0 : Math.min(1, m); // RGB ohne Dimmer: Helligkeit steckt in der Farbe
    rgb = rgb.map((c) => c / m);
    const dimHead = r.has('dimmer', hh) ? (r.val('dimmer', hh) ?? 1) : 1;
    const dimMaster = (hh && f.channels.some((c) => c.role === 'dimmer' && !c.head) && f.channels.some((c) => c.role === 'dimmer' && c.head))
      ? r.val('dimmer', 0) : 1;
    intensity *= dimHead * dimMaster;
    intensity *= shutter(f, r.raw('strobe', hh), t);
    heads.push({ rgb, intensity });
  }
  const pos16 = (c, fine) => { const a = r.raw(c); if (a === undefined) return 0.5; const b = r.raw(fine) || 0; return (a * 256 + b) / 65535; };
  let pan = 0, tilt = 0;
  if (isMoving(f)) {
    pan = (pos16('pan', 'panFine') - 0.5) * f.panRange * (f.invertPan ? -1 : 1);
    tilt = (pos16('tilt', 'tiltFine') - 0.5) * f.tiltRange * (f.invertTilt ? -1 : 1);
  }
  pan += f.aimPan || 0;
  if (!isMoving(f)) tilt = f.aimTilt || 0;
  const zoom = r.val('zoom');
  const beamAngle = zoom === undefined ? f.beamAngle : f.zoomMin + (f.zoomMax - f.zoomMin) * zoom;
  const goboV = r.raw('gobo');
  const gobo = goboV === undefined ? 0 : Math.floor(goboV / 20);
  const prism = (r.raw('prism') || 0) > 20;
  return { heads, pan, tilt, beamAngle, gobo, prism };
}

function hsl(h) {
  const f = (n) => { const k = (n + h * 12) % 12; return 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}

/** Richtung des Lichtstrahls in Weltkoordinaten (x rechts, y oben, z zum Publikum). */
export function beamDirection(f, pan, tilt) {
  const p = pan * Math.PI / 180, t = tilt * Math.PI / 180;
  const down = f.mount === 'truss' ? -1 : 1;
  return [Math.sin(t) * Math.sin(p), down * Math.cos(t), Math.sin(t) * Math.cos(p)];
}

/** Überschneidungen im Patch finden. */
export function findConflicts(fixtures) {
  const used = new Map();
  const conflicts = new Set();
  for (const f of fixtures) {
    for (let i = 0; i < footprint(f); i++) {
      const key = f.universe + ':' + (f.address + i);
      if (f.address + i > 512) conflicts.add(f.id);
      const other = used.get(key);
      if (other && other !== f.id) { conflicts.add(f.id); conflicts.add(other); }
      used.set(key, f.id);
    }
  }
  return conflicts;
}

export function nextFreeAddress(fixtures, universe, size) {
  const busy = new Uint8Array(513);
  for (const f of fixtures) if (f.universe === universe) for (let i = 0; i < footprint(f); i++) busy[f.address + i] = 1;
  for (let a = 1; a + size - 1 <= 512; a++) {
    let ok = true;
    for (let i = 0; i < size; i++) if (busy[a + i]) { ok = false; break; }
    if (ok) return a;
  }
  return 1;
}

/** Demo-Bühne – passt zu tools/test-signal.js */
export function demoShow() {
  const fx = [
    createFixture('wash', { name: 'Wash L', address: 1, x: -3.5, y: 5.5, z: 2 }),
    createFixture('wash', { name: 'Wash R', address: 13, x: 3.5, y: 5.5, z: 2 }),
    createFixture('spot', { name: 'Spot M', address: 25, x: 0, y: 5.5, z: 2 }),
    ...[0, 1, 2, 3].map((i) => createFixture('par6', { name: 'PAR ' + (i + 1), address: 41 + i * 6, x: -4.5 + i * 3, y: 5.5, z: 5, aimTilt: -25 })),
    createFixture('bar4', { name: 'LED-Bar', address: 65, x: 0, y: 0.2, z: 0.6, mount: 'floor', aimTilt: -10 }),
    createFixture('strobe', { name: 'Strobe', address: 81, x: -1.8, y: 5.5, z: 2 }),
    createFixture('blinder', { name: 'Blinder', address: 85, x: 1.8, y: 5.5, z: 5, aimTilt: 70, cellWidth: 0.35 }),
  ];
  return fx;
}
