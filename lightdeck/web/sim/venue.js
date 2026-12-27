// Raum (Venue): Abmessungen, Wände/Decke und Objekte (Podest, Altar, Bänke, Säulen …).
// Koordinaten in Metern: x = links/rechts (Mitte 0), y = Höhe (Boden 0), z = Tiefe (0 = Stirnwand: Bühnenrückwand bzw. Altarwand,
// wächst Richtung Publikum/Eingang).

import { t } from '../js/i18n.js';
import { isMesh } from './mesh.js';

export const VENUE_PRESETS = {
  stage: t('Bühne (Guckkasten)'),
  ourChurch: t('Unsere Kirche (Baukasten nach Fotos: Satteldach, Pfosten, Bänke, Altarinsel)'),
  church: t('Kirche (Langhaus mit Altarraum)'),
  hall: t('Saal / Raum'),
};
export const OBJECT_TYPES = {
  podium: { label: t('Podest'), w: 4, d: 3, h: 0.6, color: '#3a3430' },
  altar: { label: t('Altar'), w: 2, d: 1, h: 1, color: '#d8d2c4' },
  lectern: { label: t('Ambo / Pult'), w: 0.7, d: 0.6, h: 1.2, color: '#c9bfa8' },
  pew: { label: t('Bankreihe'), w: 4.5, d: 0.5, h: 0.9, color: '#5a3e2b' },
  chair: { label: t('Stuhl'), w: 0.45, d: 0.45, h: 0.9, color: '#6b5a48' },
  table: { label: t('Tisch'), w: 1.6, d: 0.8, h: 0.75, color: '#7a6248' },
  piano: { label: t('Klavier / Flügel'), w: 1.5, d: 1.4, h: 1.0, color: '#1c1c20' },
  pillar: { label: t('Säule'), w: 0.7, d: 0.7, h: 8, color: '#8a867e' },
  box: { label: t('Kasten'), w: 1, d: 1, h: 1, color: '#555a66' },
  person: { label: t('Person'), w: 0.5, d: 0.3, h: 1.75, color: '#7a6a5a' },
  // LightDeck Console: weitere Objekte für die Umgebungen (sim/rooms.js)
  truss: { label: t('Traverse'), w: 6, d: 0.3, h: 0.3, color: '#8a909c' },
  screen: { label: t('Leinwand'), w: 4, d: 0.1, h: 2.3, color: '#e4e7ee' },
  speaker: { label: t('Lautsprecher'), w: 0.6, d: 0.5, h: 1.0, color: '#1c1c20' },
  roundTable: { label: t('Runder Tisch'), w: 1.8, d: 1.8, h: 0.76, color: '#f1ece2' },
  cylinder: { label: t('Rundes Objekt'), w: 1, d: 1, h: 1, color: '#8a867e' },
  tree: { label: t('Baum'), w: 3, d: 3, h: 6, color: '#2f5a2a' },
};
/** LightDeck Console: rund gezeichnete Typen (Achteck statt Kasten) und Typen, durch die Licht hindurchgeht (Gitter der Traverse) */
export const ROUND = new Set(['roundTable', 'cylinder', 'tree']);
export const SEE_THROUGH = new Set(['truss']);
/** Typen, die auf einem Podest/einer Stufe stehen können (fallen beim Verschieben auf die Fläche darunter) */
export const STANDING = new Set(['podium', 'altar', 'lectern', 'pew', 'chair', 'table', 'piano', 'box', 'person', 'model', 'speaker', 'roundTable', 'cylinder', 'tree']);
/** LightDeck Console: eigenes 3D-Modell (Typ 'model', zeigt mit „mesh“ auf venue.meshes; siehe mesh.js) – nicht in der Palette */
export const MODEL_TYPE = { label: t('3D-Modell'), color: '#a89f91' };
/** Typen, auf die man etwas stellen kann */
export const SUPPORTS = new Set(['podium']);

/** Höhe der Fläche unter der Mitte eines Objekts (0 = Boden); ausgenommen die Objekte in „skip“ (IDs) */
export function supportTop(venue, o, skip = new Set()) {
  let top = 0;
  for (const p of venue.objects) {
    if (p === o || skip.has(p.id) || !SUPPORTS.has(p.type)) continue;
    if (Math.abs(o.x - p.x) <= p.w / 2 && Math.abs(o.z - p.z) <= p.d / 2) top = Math.max(top, p.y + p.h);
  }
  return Math.round(top * 1000) / 1000;
}
/** steht das Objekt gerade auf seiner Fläche (Boden oder Podest)? */
export const isStanding = (venue, o, skip) => STANDING.has(o.type) && Math.abs(o.y - supportTop(venue, o, skip)) < 0.02;
/** auf ein Raster runden (Meter) */
export const snap = (v, step = 0.1) => Math.round(v / step) * step;
/** um 90° drehen (Grundfläche quer stellen) */
export function rotate90(o) {
  [o.w, o.d] = [o.d, o.w];
  if (o.type === 'model') o.rot = ((+o.rot || 0) + 90) % 360;   // Modell dreht sich mit (Außenmaße tauschen genau, siehe fitModel)
}

let seq = 1;
export const newObjId = () => 'ob' + Date.now().toString(36) + (seq++);

export function createObject(type, opts = {}) {
  if (type === 'model') return { id: newObjId(), type, name: MODEL_TYPE.label, x: 0, y: 0, z: 2, w: 1, d: 1, h: 1, color: MODEL_TYPE.color, mesh: '', rot: 0, scale: 1, ...opts };
  const t = OBJECT_TYPES[type] || OBJECT_TYPES.box;
  return { id: newObjId(), type: OBJECT_TYPES[type] ? type : 'box', name: t.label, x: 0, y: 0, z: 2, w: t.w, d: t.d, h: t.h, color: t.color, ...opts };
}

/** Einstellungen des Kirchen-Baukastens (Maße in Metern) – Vorgabe nach den Fotos unserer Kirche (geschätzt) */
export const CHURCH_DEFAULTS = {
  width: 19, depth: 20.5, height: 13, // Langhaus samt Nische (Empore beginnt direkt hinter der letzten Bank); Höhe = First
  nicheDepth: 3, nicheWidth: 9,       // Altarnische hinter dem Altar (0 = keine): Tiefe und Breite
  roof: 'gable', eaves: 6.5,          // Satteldach mit Holzdecke, Wandhöhe an den Seiten
  pewBlocks: 4, pewRows: 10,          // Bankblöcke nebeneinander, Bänke je Block hintereinander
  outerPews: 0.6,                     // äußere Blöcke (an der Wand) so breit wie … × die mittleren
  steps: 3, stepHeight: 0.17,         // Altarstufen
  sanctuaryDepth: 6,                  // Tiefe des Altarraums ab Stirnwand
  islandWidth: 7,                     // Breite der Altarinsel (0 = ganze Breite)
  pillars: 8,                         // Holzpfeiler (4 je Seite, in den Seitengängen; vom Altar aus gezählt)
  gallery: 3.5,                       // Empore hinten: Tiefe (0 = keine)
};

/**
 * Kirche nach Baukasten: Altarinsel mit Stufen, Volksaltar, Ambo, Osterkerze, Tabernakel mit Kreuz, Seitenaltäre,
 * Bankblöcke mit Mittelgang (roter Teppich) und Seitengängen, Holzpfosten bis unters Dach, Empore.
 */
export function churchLayout(params = {}) {
  const p = { ...CHURCH_DEFAULTS, ...params };
  const W = p.width, D = p.depth, H = p.height, A = Math.min(p.sanctuaryDepth, D * 0.4), hw = W / 2;
  const gable = p.roof === 'gable', E = gable ? Math.min(p.eaves, H) : H;
  const roofY = (x) => (gable ? E + (H - E) * (1 - Math.min(1, Math.abs(x) / hw)) : H);
  const objects = [];
  // Altarinsel: jede Stufe etwas kleiner, nach oben ansteigend
  const IW = p.islandWidth > 0 ? Math.min(p.islandWidth, W - 1.2) : W - 1.2;
  for (let k = 0; k < p.steps; k++) {
    const d = Math.max(1.5, A - 0.6 - k * 0.45);
    objects.push(createObject('podium', { name: `Altarstufe ${k + 1}`, x: 0, y: k * p.stepHeight, z: d / 2 + 0.3, w: Math.max(2, IW - k * 0.6), d, h: p.stepHeight, color: k % 2 ? '#7d7f7c' : '#8c8e8a' }));
  }
  const top = p.steps * p.stepHeight;
  const islandZ = Math.max(1.5, A - 0.6) / 2 + 0.3;
  objects.push(createObject('altar', { name: 'Altar', x: 0, y: top, z: islandZ, w: 2.0, d: 1.0, h: 1, color: '#e6e3dc' }));
  objects.push(createObject('box', { name: 'Osterkerze', x: 1.6, y: top, z: islandZ - 0.2, w: 0.25, d: 0.25, h: 1.9, color: '#f2efe6' }));
  objects.push(createObject('lectern', { name: 'Ambo', x: Math.min(IW / 2 + 1.2, hw - 0.5), y: 0,   /* LightDeck Console: in schmalen Kirchen nicht durch die Wand */
     z: A - 0.6, w: 0.6, d: 0.6, h: 1.2, color: '#7a9aa8' }));
  // Altarnische: die Wandstücke links und rechts davon stehen als Objekte im Raum (halten Licht auf wie Wände)
  const NW = p.nicheDepth > 0 ? Math.min(Math.max(2, p.nicheWidth), W - 1) : W, ND = p.nicheDepth > 0 ? Math.min(p.nicheDepth, A) : 0;
  if (ND > 0) for (const sx of [-1, 1]) {
    const w = hw - NW / 2;
    objects.push(createObject('box', { name: `Wand neben der Nische ${sx < 0 ? 'links' : 'rechts'}`, x: sx * (NW / 2 + w / 2), y: 0, z: ND / 2, w, d: ND, h: E, color: '#c9ccc8' }));
  }
  // Stirnwand (in der Nische): Tabernakel mit Kreuz darüber; Seitenaltäre an den Wandstücken neben der Nische
  objects.push(createObject('box', { name: 'Tabernakel', x: 0, y: 1.0, z: 0.2, w: 1.0, d: 0.4, h: 1.2, color: '#3a2a1c' }));
  objects.push(createObject('box', { name: 'Kreuz', x: 0, y: 2.6, z: 0.1, w: 0.12, d: 0.12, h: 1.6, color: '#2a2420' }));
  objects.push(createObject('box', { name: 'Kreuz (Balken)', x: 0, y: 3.6, z: 0.1, w: 0.9, d: 0.12, h: 0.12, color: '#2a2420' }));
  for (const sx of [-1, 1]) {
    const x = sx * (ND > 0 ? NW / 2 + (hw - NW / 2) * 0.5 : IW / 2 + (hw - IW / 2) * 0.55);
    objects.push(createObject('altar', { name: `Seitenaltar ${sx < 0 ? 'links' : 'rechts'}`, x, y: 0, z: ND + 0.6, w: 1.8, d: 0.8, h: 1.0, color: '#cfcac0' }));
    objects.push(createObject('box', { name: `Altarbild ${sx < 0 ? 'links' : 'rechts'}`, x, y: 1.5, z: ND + 0.08, w: 1.3, d: 0.15, h: 1.8, color: '#3d2b1d' }));
  }
  // Bankblöcke: Mittelgang 2,2 m (Teppich), Seitengänge 1,4 m (mit Pfosten), 0,5 m Abstand zur Wand
  const n = Math.max(1, Math.round(p.pewBlocks));
  const gaps = [];
  for (let i = 0; i < n - 1; i++) gaps.push(n % 2 === 0 && i === n / 2 - 1 ? 2.2 : 1.4);
  const rel = Array.from({ length: n }, (_, i) => (n >= 4 && (i === 0 || i === n - 1) ? p.outerPews : 1));
  const unit = Math.max(0.5, (W - 1.0 - gaps.reduce((a, g) => a + g, 0)) / rel.reduce((a, r) => a + r, 0));
  const blocks = [];
  let x = -hw + 0.5;
  for (let i = 0; i < n; i++) { const w = rel[i] * unit; blocks.push({ x: x + w / 2, w }); x += w + (gaps[i] || 0); }
  const z0 = A + 1.0, rowGap = 1.0, z1 = D - (p.gallery > 0 ? Math.max(1, p.gallery * 0.6) : 1.5);
  const rows = Math.max(0, Math.min(Math.round(p.pewRows), Math.floor((z1 - z0) / rowGap) + 1));
  for (let r = 0; r < rows; r++) blocks.forEach((bk, i) => objects.push(createObject('pew', { name: `Bank ${i + 1}.${r + 1}`, x: bk.x, z: z0 + r * rowGap, w: bk.w, d: 0.55, color: '#6b4630' })));
  if (n % 2 === 0 && n >= 2) {
    const mid = (blocks[n / 2 - 1].x + blocks[n / 2 - 1].w / 2 + blocks[n / 2].x - blocks[n / 2].w / 2) / 2;
    objects.push(createObject('box', { name: 'Teppich Mittelgang', x: mid, y: 0, z: (A - 0.2 + D) / 2, w: 1.8, d: D - A + 0.2, h: 0.01, color: '#8a2c2c' }));
  }
  // Holzpfeiler paarweise in den Seitengängen (bei 4 Blöcken), bis unters Dach – vom Altar aus gezählt:
  // 1. auf Höhe der Altarerhöhung (vor der Nische), 2. wo die Bänke beginnen, weitere gleichmäßig bis zur letzten Bankreihe
  const pairs = Math.max(0, Math.round(p.pillars / 2));
  const px = n >= 4 ? (blocks[0].x + blocks[0].w / 2 + blocks[1].x - blocks[1].w / 2) / 2 : hw - 1.4;
  const islandFront = 0.3 + Math.max(1.5, A - 0.6);
  const zs = [];
  if (pairs >= 1) zs.push(Math.max(ND + 0.6, (ND + islandFront) / 2));
  if (pairs >= 2) zs.push(z0);
  const zEnd = Math.max(z0 + 2, z0 + (rows - 1) * rowGap + 1);
  for (let i = 1; i <= pairs - 2; i++) zs.push(z0 + (i * (zEnd - z0)) / (pairs - 2));
  zs.forEach((z, i) => {
    for (const sx of [-1, 1]) objects.push(createObject('pillar', { name: `Pfeiler ${sx < 0 ? 'L' : 'R'}${i + 1}`, x: sx * Math.abs(px), z: Math.round(z * 100) / 100, w: 0.3, d: 0.3, h: roofY(px), color: '#b07a45' }));
  });
  // Empore hinten
  if (p.gallery > 0) objects.push(createObject('podium', { name: 'Empore', x: 0, y: 3.2, z: D - p.gallery / 2, w: W, d: p.gallery, h: 0.35, color: '#5a4030' }));
  return { preset: 'ourChurch', width: W, depth: D, height: H, roof: gable ? 'gable' : 'flat', eaves: E,
    walls: { front: true, left: true, right: true, back: true }, ceiling: true,
    wallColor: '#c9ccc8', floorColor: '#5d605d', ceilingColor: gable ? '#4a301c' : '', objects, church: p,
    camera: { yaw: 0, pitch: 0.14, dist: D * 0.85, tx: 0, ty: Math.min(3, H / 4), tz: D * 0.35 } };
}

/** Vorlage erzeugen */
export function venuePreset(kind) {
  if (kind === 'ourChurch') return churchLayout();
  if (kind === 'church') {
    const W = 13, D = 28, H = 11;
    const objects = [
      createObject('podium', { name: 'Altarraum', x: 0, z: 2.5, w: W - 1, d: 5, h: 0.6 }),
      createObject('altar', { x: 0, y: 0.6, z: 2.2, w: 2.2, d: 1 }),
      createObject('box', { name: 'Ambo', x: 3.6, y: 0.6, z: 4.3, w: 0.7, d: 0.6, h: 1.2, color: '#c9bfa8' }),
    ];
    for (let i = 0; i < 14; i++) {
      const z = 7.5 + i * 1.1;
      objects.push(createObject('pew', { name: `Bank L${i + 1}`, x: -3.1, z, w: 4.6 }));
      objects.push(createObject('pew', { name: `Bank R${i + 1}`, x: 3.1, z, w: 4.6 }));
    }
    for (let i = 0; i < 5; i++) {
      const z = 7 + i * 4.5;
      objects.push(createObject('pillar', { name: `Säule L${i + 1}`, x: -W / 2 + 1.2, z, h: H }));
      objects.push(createObject('pillar', { name: `Säule R${i + 1}`, x: W / 2 - 1.2, z, h: H }));
    }
    return { preset: 'church', width: W, depth: D, height: H, walls: { front: true, left: true, right: true, back: true }, ceiling: true,
      wallColor: '#cfc8ba', floorColor: '#6e665c', objects, camera: { yaw: 0, pitch: 0.16, dist: 22, tx: 0, ty: 3, tz: 9 } };
  }
  if (kind === 'hall') {
    return { preset: 'hall', width: 16, depth: 20, height: 5, walls: { front: true, left: true, right: true, back: true }, ceiling: true,
      wallColor: '#b9bcc4', floorColor: '#4a4c52', objects: [createObject('podium', { name: 'Bühne', x: 0, z: 2.5, w: 10, d: 5, h: 0.8 })],
      camera: { yaw: 0, pitch: 0.18, dist: 20, tx: 0, ty: 1.6, tz: 7 } };
  }
  // Bühne wie bisher: 14 m breit, 8 m tief, nur Rückwand, Blick von vorn aus dem Publikum
  return { preset: 'stage', width: 14, depth: 8, height: 7.5, walls: { front: true, left: false, right: false, back: false }, ceiling: false,
    wallColor: '#23262d', floorColor: '#24252b', objects: [], camera: { yaw: 0, pitch: 0.06, dist: 13, tx: 0, ty: 2.9, tz: 3 } };
}

/** fehlende Felder ergänzen (ältere Shows haben keinen Raum -> Bühne) */
export function normalizeVenue(v) {
  const base = venuePreset(v?.preset in VENUE_PRESETS ? v.preset : 'stage');
  if (!v) return base;
  const num = (x, d, a, b) => (Number.isFinite(+x) ? Math.max(a, Math.min(b, +x)) : d);
  return {
    ...base, ...v,
    roof: v.roof === 'gable' ? 'gable' : 'flat', // ältere Räume ohne Angabe: flache Decke
    eaves: num(v.eaves, Math.min(base.eaves || 6, num(v.height, base.height, 2, 60)), 1, 60), ceilingColor: v.ceilingColor ?? '',
    width: num(v.width, base.width, 2, 200), depth: num(v.depth, base.depth, 2, 300), height: num(v.height, base.height, 2, 60),
    walls: { ...base.walls, ...(v.walls || {}) },
    camera: { ...base.camera, ...(v.camera || {}) },
    objects: (Array.isArray(v.objects) ? v.objects : base.objects).filter(Boolean).slice(0, 1000)   /* LightDeck Console: fremde Projekte – höchstens 1000 Objekte */
      .map((o) => ({ ...createObject(o.type), ...o, id: o.id || newObjId() })),
    meshes: (Array.isArray(v.meshes) ? v.meshes : []).filter(isMesh),   // LightDeck Console: eigene 3D-Modelle
    // LightDeck Console: im Freien (Himmel, Boden rundherum) und Gelände um den Raum (z. B. Garten um ein Zelt)
    outdoor: !!v.outdoor, site: normalizeSite(v.site),
    groundColor: /^#[0-9a-f]{6}$/i.test(v.groundColor || '') ? v.groundColor : '',
  };
}
function normalizeSite(s) {
  if (!s || typeof s !== 'object') return null;
  const n = (x, a, b) => Math.max(a, Math.min(b, Number.isFinite(+x) ? +x : 0));
  const out = { x0: n(s.x0, -300, 0), x1: n(s.x1, 0, 300), z0: n(s.z0, -300, 0), z1: n(s.z1, 0, 600) };
  return out.x1 - out.x0 >= 1 && out.z1 - out.z0 >= 1 ? out : null;
}
/** LightDeck Console: Fläche, auf der Objekte und Lampen stehen dürfen – der Raum, im Freien samt Gelände ringsum (site) */
export function siteBounds(v) {
  const hw = v.width / 2, r = { x0: -hw, x1: hw, z0: 0, z1: v.depth };
  if (!v.outdoor || !v.site) return r;
  return { x0: Math.min(r.x0, v.site.x0), x1: Math.max(r.x1, v.site.x1), z0: Math.min(r.z0, v.site.z0), z1: Math.max(r.z1, v.site.z1) };
}
/** LightDeck Console: Kirchenraum? (Beschriftung „Altar“/„Eingang“ statt „Bühne“/„Publikum“) */
export const isChurchVenue = (v) => v?.preset === 'church' || v?.preset === 'ourChurch' || v?.kind === 'church';

/** LightDeck Console: Raum zum Speichern – Modelle, die kein Objekt mehr benutzt, fallen weg (im Speicher bleiben sie für Rückgängig) */
export function venueForSave(v) {
  if (!v || !Array.isArray(v.meshes)) return v;
  const used = new Set(v.objects.filter((o) => o.type === 'model').map((o) => o.mesh));
  return v.meshes.every((m) => used.has(m.id)) ? v : { ...v, meshes: v.meshes.filter((m) => used.has(m.id)) };
}
/** LightDeck Console: Modell zu einem Objekt (oder null) */
export const meshOf = (v, o) => (o?.type === 'model' && v?.meshes?.find((m) => m.id === o.mesh)) || null;

/** Kamera-Blickwinkel für die Knöpfe „Ansicht“ */
export function cameraPresets(v) {
  const D = v.depth, H = v.height;
  return {
    front: { label: isChurchVenue(v) ? t('Vom Eingang') : t('Von vorn'), cam: { yaw: 0, pitch: 0.1, dist: Math.max(10, D * 0.75), tx: 0, ty: Math.min(3, H / 3), tz: D * 0.3 } },
    back: { label: isChurchVenue(v) ? t('Vom Altar') : t('Von hinten'), cam: { yaw: Math.PI, pitch: 0.12, dist: Math.max(10, D * 0.7), tx: 0, ty: Math.min(3, H / 3), tz: D * 0.6 } },
    side: { label: t('Von der Seite'), cam: { yaw: Math.PI / 2, pitch: 0.18, dist: Math.max(v.width, D) * 0.9, tx: 0, ty: H / 3, tz: D / 2 } },
    top: { label: t('Schräg oben'), cam: { yaw: 0.5, pitch: 0.75, dist: Math.max(v.width, D) * 1.15, tx: 0, ty: 0, tz: D / 2 } },
  };
}
