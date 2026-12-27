// LightDeck Console – Beispielprojekte: Umgebung (sim/rooms.js, mit den Vorgaben der Regler) plus Lampen, Szenen, Abläufe, Gruppen
// und ein Layout. Nur eingebaute Lampenvorlagen (sim/fixtures.js). Lampen hängen dort, wo man sie wirklich hinhängt: Traversen,
// Frontlicht-Stangen, Seitentürme, Bodenfluter, Rangbrüstung, Pfeiler.
// Neue Datei für LightDeck Console (Apache-2.0). Bisherige Beispiele (sim/demos.js) sind mit aufgeführt.
// Lampen- und Objektnamen bleiben deutsch (wie in demos.js); Szenen, Abläufe, Gruppen und Texte laufen über t().

import { createFixture, isMoving } from './fixtures.js';
import { createScene, createChaser, createStep, colorValues } from './functions.js';
import { createGroup } from './groups.js';
import { createLayout, fnItem, labelItem, faderItem, newPage } from './layouts.js';
import { createObject } from './venue.js';
import { buildRoom } from './rooms.js';
import { ourChurchShow, demoChurch, demoStage } from './demos.js';
import { addEffects, gridByPos, arrange } from './exeffects.js';
import { t } from '../js/i18n.js';

// ---------------------------------------------------------------- Werkzeuge
/** Lampen nacheinander adressieren (passt eine nicht mehr ins Universe, geht es im nächsten weiter) */
function rig() {
  const fx = [];
  let uni = 1, addr = 1;
  const add = (preset, name, x, y, z, opts = {}) => {
    const f = createFixture(preset, { name, x: r2(x), y: r2(y), z: r2(z), ...opts });
    if (addr + f.channels.length - 1 > 512) { uni++; addr = 1; }
    f.universe = uni; f.address = addr; addr += f.channels.length;
    if (opts.target) f.target = { x: r2(opts.target.x), y: r2(opts.target.y), z: r2(opts.target.z) };
    fx.push(f);
    return f;
  };
  return { fx, add };
}
const r2 = (v) => Math.round(v * 100) / 100;
const at = (x, y, z) => ({ x, y, z });
const floor = (target, beamAngle) => ({ mount: 'floor', target, ...(beamAngle ? { beamAngle } : {}) });
const hang = (target, beamAngle) => ({ mount: 'truss', target, ...(beamAngle ? { beamAngle } : {}) });

/** Pan/Tilt (16 bit) für einen Moving Head, damit er auf den Punkt p zeigt (Umkehrung von beamDirection in fixtures.js) */
export function aimAt(f, p) {
  const d = [p.x - f.x, p.y - f.y, p.z - f.z], l = Math.hypot(...d) || 1;
  const down = f.mount === 'truss' ? -1 : 1;
  const tilt = (Math.acos(Math.max(-1, Math.min(1, (down * d[1]) / l))) * 180) / Math.PI;
  const pan = (Math.atan2(d[0], d[2]) * 180) / Math.PI - (f.aimPan || 0);
  const v16 = (deg, range) => Math.round(Math.max(0, Math.min(1, deg / range + 0.5)) * 65535);
  const P = v16(pan * (f.invertPan ? -1 : 1), f.panRange), T = v16(tilt * (f.invertTilt ? -1 : 1), f.tiltRange);
  return { pan: P >> 8, panFine: P & 255, tilt: T >> 8, tiltFine: T & 255 };
}

/**
 * Szenen-Baukasten. parts: [lampen, farbe, helligkeit, extra] – extra: { rolle: wert } oder (f) => { … } bzw. ein Zielpunkt { at: {x,y,z},
 * zoom? } für Moving Heads. Volle Szenen setzen alle übrigen Lampen dunkel (Positionen bleiben frei); Bausteine (partial) nur die genannten.
 */
function sceneKit(fx) {
  return (name, parts, { partial = false, fade = 0 } = {}) => {
    const s = createScene(name);
    s.fadeIn = fade;
    for (const [list, color, level, extra] of parts) for (const f of list) {
      const v = colorValues(f, color, level);
      let ex = typeof extra === 'function' ? extra(f) : extra;
      if (ex?.at) ex = { ...(isMoving(f) ? aimAt(f, ex.at) : {}), ...(ex.zoom !== undefined ? { zoom: ex.zoom } : {}), ...(ex.gobo !== undefined ? { gobo: ex.gobo } : {}) };
      if (ex) for (const [role, val] of Object.entries(ex)) { const i = f.channels.findIndex((c) => c.role === role); if (i >= 0) v[i] = val; }
      s.values[f.id] = v;
    }
    if (!partial) for (const f of fx) if (!s.values[f.id]) s.values[f.id] = colorValues(f, '#000000', 0);
    return s;
  };
}
function chaser(name, scenes, hold, fade = 0, opts = {}) {
  const c = createChaser(name);
  c.steps = scenes.map((s, i) => ({ ...createStep(s.id, Array.isArray(hold) ? hold[i] : hold), fadeIn: fade }));
  Object.assign(c, opts);
  return c;
}
/** Layout: Seite 1 Stimmungen, Abläufe und ein Fader je Gruppe; Seite 2 die Bausteine der Abläufe */
function exampleLayout(name, { moods, chasers, groups, parts = [] }) {
  const l = createLayout(name, []);
  l.pages[0].name = t('Bedienen');
  l.pages[0].items = [labelItem(t('Stimmungen')), ...moods.map((s) => fnItem(s.id)),
    ...(chasers.length ? [labelItem(t('Abläufe')), ...chasers.map((c) => fnItem(c.id, { size: 'w' }))] : []),
    ...(groups.length ? [labelItem(t('Gruppen')), ...groups.slice(0, 8).map((g) => faderItem({ kind: 'level', groups: [g.id], label: g.name }))] : [])];
  if (parts.length) { const p = newPage(t('Bausteine')); p.items = parts.map((s) => fnItem(s.id)); l.pages.push(p); }
  return l;
}
/** fertiges Beispiel zusammensetzen */
function finish(venue, fx, { moods, chasers = [], parts = [], groups }, layoutName) {
  const g = groups.filter((x) => x.fixtures.length);
  return { fixtures: fx, functions: [...moods, ...parts, ...chasers], groups: g, venue,
    layouts: [exampleLayout(layoutName, { moods, chasers, groups: g, parts })] };
}
const ids = (l) => l.map((f) => f.id);
const obj = (v, name) => v.objects.find((o) => o.name === name);
const xs = (n, span) => Array.from({ length: n }, (_, i) => (n > 1 ? -span / 2 + (i * span) / (n - 1) : 0));

const WARM = '#ffd9a0', WARMW = '#ffe2b8', WHITE = '#ffffff';

// ================================================================= Bühnen
export function exKleinkunst() {
  const v = buildRoom('kleinkunst'), p = v.room.params, sd = p.stageDepth, sh = p.stageHeight, yb = p.height - 0.6;
  const zf = obj(v, 'Lichtstange vorn').z, zb = obj(v, 'Lichtstange Bühne').z;
  const { fx, add } = rig();
  const front = xs(4, 6).map((x, i) => add('dimmer', `Front ${i + 1}`, x, yb, zf, hang(at(x * 0.4, sh + 1.1, sd * 0.55), 28)));
  const spot = [add('cctSpot', 'Spot Mitte', 0, yb, zf, hang(at(0, sh + 1.1, sd * 0.6), 14))];
  const top = xs(4, 6.6).map((x, i) => add('par6', `Oberlicht ${i + 1}`, x, yb, zb, hang(at(x, sh, zb + 0.3), 35)));
  const back = [-2, 2].map((x, i) => add('bar4', `Vorhang ${i + 1}`, x, sh + 0.1, 0.6, floor(at(x, p.height - 0.6, 0.12), 30)));
  const sc = sceneKit(fx);
  const moods = [
    sc(t('Einlass'), [[back, '#ff7a30', 130], [top, '#ffb060', 60]], { fade: 2000 }),
    sc(t('Sprechtheater'), [[front, WARMW, 255], [spot, WARM, 120], [top, WARM, 120], [back, '#a04020', 60]], { fade: 1000 }),
    sc(t('Lesung'), [[spot, WARMW, 255], [front, WARM, 70], [back, '#3050ff', 70]], { fade: 1500 }),
    sc(t('Musik warm'), [[top, '#ff6020', 210], [front, WARM, 150], [back, '#c02060', 200]], { fade: 1000 }),
    sc(t('Musik blau'), [[top, '#2040ff', 220], [front, WARM, 130], [back, '#20c0ff', 200]], { fade: 1000 }),
    sc(t('Applaus'), [[front, WARMW, 255], [spot, WARMW, 255], [top, WARMW, 255], [back, '#ffb060', 255]]),
  ];
  const parts = [sc(t('Oberlicht Rot'), [[top, '#ff2010', 230]], { partial: true }), sc(t('Oberlicht Blau'), [[top, '#2040ff', 230]], { partial: true }),
    sc(t('Oberlicht Lila'), [[top, '#a020ff', 230]], { partial: true })];
  const chasers = [chaser(t('Farbwechsel'), parts, 2500, 1500)];
  const groups = [createGroup(t('Frontlicht'), ids([...front, ...spot])), createGroup(t('Oberlicht'), ids(top)), createGroup(t('Vorhang'), ids(back))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Kleinkunst'));
}

export function exTheater() {
  const v = buildRoom('theater'), p = v.room.params, sd = p.stageDepth, sh = p.stageHeight, pw = Math.min(p.portalWidth, p.width - 2);
  const bridge = obj(v, 'Beleuchterbrücke'), b1 = obj(v, 'Oberlicht 1'), b2 = obj(v, 'Oberlicht 2'), rang = obj(v, 'Rangbrüstung');
  const { fx, add } = rig();
  const front = xs(4, 9).map((x, i) => add('cctSpot', `Front ${i + 1}`, x, bridge.y - 0.3, bridge.z, hang(at(x * 0.5, sh + 0.7, sd * 0.72), 22)));
  const rail = rang ? [-1, 1].map((sx) => add('dimmer', `Rang ${sx < 0 ? 'L' : 'R'}`, sx * 5, rang.y + rang.h + 0.15, rang.z, floor(at(sx * 1.5, sh + 0.8, sd * 0.85), 16))) : [];
  const portal = [];
  for (const sx of [-1, 1]) for (const [k, y] of [[1, sh + 1.5], [2, sh + 3.5]]) portal.push(add('par6', `Portal ${sx < 0 ? 'L' : 'R'}${k}`, sx * (pw / 2 - 0.4), y, sd - 0.8, hang(at(-sx * 1.2, sh + 0.9, sd * 0.6), 30)));
  const top = [];
  for (const [b, n] of [[b1, 1], [b2, 2]]) xs(4, 7.2).forEach((x, i) => top.push(add('par6', `Oberlicht ${n}.${i + 1}`, x, b.y - 0.25, b.z, hang(at(x, sh, b.z + 0.2), 32))));
  const wash = [-1, 1].map((sx) => add('wash', `Wash ${sx < 0 ? 'L' : 'R'}`, sx * 4.8, b1.y - 0.3, b1.z));
  const cyc = xs(4, 12).map((x, i) => add('bar4', `Horizont ${i + 1}`, x, sh + 0.1, 1.6, floor(at(x, p.height - 2, 0.45), 40)));
  const sc = sceneKit(fx), center = { at: at(0, sh, sd * 0.7) };
  const moods = [
    sc(t('Einlass'), [[front, WARM, 50], [cyc, '#203080', 110]], { fade: 3000 }),
    sc(t('Grundlicht'), [[front, WARMW, 220], [top, WARMW, 180], [portal, WARM, 150], [cyc, '#7090c0', 120], [rail, WARM, 160]], { fade: 2000 }),
    sc(t('Tag'), [[front, '#fff4e8', 255], [top, '#fff8f0', 230], [portal, WHITE, 180], [cyc, '#80c8ff', 255], [rail, WARMW, 200]], { fade: 3000 }),
    sc(t('Nacht'), [[front, WARM, 30], [top, '#1830a0', 140], [portal, '#2040c0', 90], [cyc, '#0a1660', 200], [wash, '#3050ff', 120, center]], { fade: 4000 }),
    sc(t('Sonnenuntergang'), [[cyc, '#ff5010', 255], [top, '#ff9040', 160], [front, '#ffc080', 150], [portal, '#ff6020', 200]], { fade: 5000 }),
    sc(t('Monolog'), [[wash, WHITE, 255, { at: at(0, sh, sd * 0.7), zoom: 0 }], [front.slice(1, 3), WARM, 120], [cyc, '#101850', 80]], { fade: 2000 }),
    sc(t('Applaus'), [[front, WARMW, 255], [top, WARMW, 255], [portal, WARMW, 255], [cyc, WHITE, 200], [rail, WARMW, 255], [wash, WARMW, 200, center]], { fade: 500 }),
  ];
  const flash = sc(t('Blitz'), [[[...top, ...portal, ...cyc], WHITE, 255]], { partial: true });
  const dark = sc(t('Nacht (Baustein)'), [[[...top, ...portal, ...cyc], '#1830a0', 60]], { partial: true });
  const chasers = [chaser(t('Gewitter'), [dark, flash, dark, flash, dark], [1500, 120, 300, 80, 4000])];
  const groups = [createGroup(t('Frontlicht'), ids(front)), createGroup(t('Rang'), ids(rail)), createGroup(t('Portal'), ids(portal)),
    createGroup(t('Oberlicht'), ids(top)), createGroup(t('Horizont'), ids(cyc)), createGroup(t('Moving Heads'), ids(wash))];
  return finish(v, fx, { moods, chasers, parts: [flash, dark], groups }, t('Theater'));
}

export function exBand() {
  const v = buildRoom('band'), p = v.room.params, sd = Math.min(p.stageDepth, p.depth * 0.5), sh = p.stageHeight, sw = Math.min(p.stageWidth, p.width);
  const tf = obj(v, 'Traverse vorn'), tm = obj(v, 'Traverse Mitte') || tf, tb = obj(v, 'Traverse hinten'), y = tf.y - 0.3;
  const { fx, add } = rig();
  const washes = xs(4, 9).map((x, i) => add('wash', `Wash hinten ${i + 1}`, x, y, tb.z));
  const pars = xs(4, 9).map((x, i) => add('par7', `PAR Mitte ${i + 1}`, x, y, tm.z, hang(at(x, sh, tm.z + 0.4), 30)));
  const spots = [-1, 1].map((sx) => add('spot', `Spot vorn ${sx < 0 ? 'L' : 'R'}`, sx * 3, y, tf.z));
  const front = [-1, 1].map((sx) => add('cctSpot', `Front weiß ${sx < 0 ? 'L' : 'R'}`, sx * 1.3, y, tf.z, hang(at(sx * 0.4, sh + 1.2, sd * 0.75), 26)));
  const blind = [-1, 1].map((sx) => add('blinder', `Blinder ${sx < 0 ? 'L' : 'R'}`, sx * 5.2, y, tf.z, { mount: 'truss', target: at(sx * 5, 1.6, p.depth - 4), cellWidth: 0.35 }));
  const towers = [];
  for (const sx of [-1, 1]) for (const [k, yy] of [[1, sh + 1.0], [2, sh + 2.2]]) towers.push(add('par6', `Turm ${sx < 0 ? 'L' : 'R'}${k}`, sx * (sw / 2 - 0.65), yy, sd - 1.8, hang(at(-sx * 2, sh + 1, sd * 0.55), 25)));
  const floorL = xs(4, 9).map((x, i) => add('bar4', `Floor ${i + 1}`, x, sh + 0.1, 0.55, floor(at(x, p.trussHeight, 0.15), 30)));
  const strobes = [-1, 1].map((sx) => add('strobe', `Strobe ${sx < 0 ? 'L' : 'R'}`, sx * 6, y, tb.z, hang(at(sx * 3, sh, sd * 0.5))));
  const sc = sceneKit(fx), singer = { at: at(0, sh + 1.2, sd * 0.78) }, drums = { at: at(0, sh + 1.4, Math.max(1.4, sd * 0.35)) };
  const spread = (f) => aimAt(f, at(f.x * 0.6, sh, sd * 0.6));
  const moods = [
    sc(t('Intro'), [[washes, '#2040ff', 200, spread], [floorL, '#2040ff', 150], [spots, WHITE, 200, drums]], { fade: 2000 }),
    sc(t('Strophe'), [[pars, '#ff3010', 200], [washes, '#ff8020', 160, spread], [front, WARM, 140], [towers, '#ff4020', 150], [floorL, '#ff3000', 120]], { fade: 800 }),
    sc(t('Refrain'), [[pars, '#ff00a0', 255], [washes, '#20a0ff', 255, spread], [spots, WHITE, 255, singer], [front, WARMW, 220], [towers, '#ff00ff', 220], [floorL, '#00ffff', 200]], { fade: 300 }),
    sc(t('Ballade'), [[washes, '#ff9030', 120, spread], [front, WARM, 160], [floorL, '#ff6020', 80], [spots, WHITE, 200, singer]], { fade: 3000 }),
    sc(t('Rock'), [[pars, '#ff0000', 255], [washes, WHITE, 255, (f) => aimAt(f, at(f.x * 1.5, 1.5, p.depth * 0.6))], [towers, '#ff2000', 255], [floorL, '#ff0000', 255], [front, WARMW, 200]]),
    sc(t('Frontlicht weiß'), [[front, WARMW, 255], [pars, WARM, 90]], { fade: 1000 }),
  ];
  const blinder = sc(t('Blinder'), [[blind, WARM, 255]], { partial: true });
  const blindOff = sc(t('Blinder aus'), [[blind, WARM, 0]], { partial: true });
  const strobe = sc(t('Strobe'), [[strobes, WHITE, 255, { strobe: 200 }]], { partial: true });
  const red = sc(t('Rot'), [[[...pars, ...towers, ...floorL], '#ff1010', 255]], { partial: true });
  const blue = sc(t('Blau'), [[[...pars, ...towers, ...floorL], '#1030ff', 255]], { partial: true });
  const amber = sc(t('Amber'), [[[...pars, ...towers, ...floorL], '#ff9000', 255]], { partial: true });
  const chasers = [chaser(t('Farbwechsel'), [red, blue, amber], 1000, 200), chaser(t('Blinder-Hit'), [blinder, blindOff], [250, 100], 0, { runOrder: 'SingleShot' })];
  const groups = [createGroup(t('Frontlicht'), ids(front)), createGroup(t('Washes'), ids(washes)), createGroup(t('Spots'), ids(spots)), createGroup(t('PARs'), ids(pars)),
    createGroup(t('Seitentürme'), ids(towers)), createGroup(t('Floor'), ids(floorL)), createGroup(t('Blinder'), ids(blind)), createGroup(t('Strobes'), ids(strobes))];
  return finish(v, fx, { moods, chasers, parts: [red, blue, amber, blinder, blindOff, strobe], groups }, t('Konzert'));
}

// ================================================================= Säle
export function exGemeindesaal() {
  const v = buildRoom('gemeindesaal'), p = v.room.params, sd = p.stageDepth, sh = p.stageHeight, H = p.height;
  const rail = obj(v, 'Lichtschiene vorn'), y = rail.y - 0.25, pult = obj(v, 'Rednerpult');
  const { fx, add } = rig();
  const front = xs(4, 7.2).map((x, i) => add('par6', `Front ${i + 1}`, x, y, rail.z, hang(at(x * 0.5, sh + 1, sd * 0.6), 30)));
  const spots = [add('cctSpot', 'Spot Rednerpult', 3, y, rail.z, hang(at(pult.x, sh + 1.4, pult.z), 18)), add('cctSpot', 'Spot Mitte', -0.6, y, rail.z, hang(at(0, sh + 1.2, sd * 0.5), 18))];
  const back = [-1, 1].map((sx) => add('bar4', `Bühne hinten ${sx < 0 ? 'L' : 'R'}`, sx * 2.5, sh + 0.1, 0.5, floor(at(sx * 2.5, H - 0.4, 0.1), 30)));
  const hall = [];
  for (const z of [p.depth * 0.45, p.depth * 0.75]) for (const sx of [-1, 1]) hall.push(add('par6', `Saal ${hall.length + 1}`, sx * 3.5, H - 0.25, z, hang(at(sx * 3.5, 0, z), 50)));
  const sc = sceneKit(fx);
  const moods = [
    sc(t('Saal hell'), [[hall, '#fff0dc', 255], [front, WARMW, 120]], { fade: 1000 }),
    sc(t('Vortrag'), [[spots.slice(0, 1), WARMW, 255], [front, WARM, 150], [hall, '#fff0dc', 90], [back, '#3050c0', 80]], { fade: 1500 }),
    sc(t('Theater'), [[front, WARMW, 220], [spots.slice(1), WARM, 160], [back, '#ff8040', 180]], { fade: 2000 }),
    sc(t('Feier'), [[front, '#ff60a0', 160], [back, '#ff2080', 200], [hall, '#ffb060', 160]], { fade: 1000 }),
    sc(t('Kinderdisco'), [[front, '#20ff40', 220], [hall, '#4060ff', 220], [back, '#ff00ff', 255]]),
  ];
  const all = [...front, ...hall, ...back];
  const parts = [sc(t('Disco Rot'), [[all, '#ff1010', 230]], { partial: true }), sc(t('Disco Grün'), [[all, '#10ff20', 230]], { partial: true }), sc(t('Disco Blau'), [[all, '#1030ff', 230]], { partial: true })];
  const chasers = [chaser(t('Disco'), parts, 700)];
  const groups = [createGroup(t('Frontlicht'), ids(front)), createGroup(t('Spots'), ids(spots)), createGroup(t('Bühne'), ids(back)), createGroup(t('Saal'), ids(hall))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Gemeindesaal'));
}

export function exAula() {
  const v = buildRoom('aula'), p = v.room.params, sd = p.stageDepth, sh = p.stageHeight, H = p.height;
  const tf = obj(v, 'Traverse vorn'), tb = obj(v, 'Traverse hinten'), y = tf.y - 0.25, mid = sd / 2 + 0.5;
  const { fx, add } = rig();
  const front = xs(6, 10).map((x, i) => add('par6', `Front ${i + 1}`, x, y, tf.z, hang(at(x * 0.6, sh + 0.8, mid), 30)));
  const spots = [-1, 1].map((sx) => add('cctSpot', `Spot ${sx < 0 ? 'L' : 'R'}`, sx * 2, y, tf.z, hang(at(sx * 0.6, sh + 1.4, mid + 0.8), 18)));
  const washes = xs(4, 9).map((x, i) => add('wash', `Wash ${i + 1}`, x, y, tb.z));
  const back = [-1, 1].map((sx) => add('bar4', `Rückwand ${sx < 0 ? 'L' : 'R'}`, sx * 3, sh + 0.1, 1.0, floor(at(sx * 3, tf.y, 0.65), 30)));
  const hall = [];
  for (const z of [p.depth * 0.4, p.depth * 0.72]) for (const sx of [-1, 1]) hall.push(add('dimmer', `Hallenlicht ${hall.length + 1}`, sx * 5, H - 0.4, z, hang(at(sx * 5, 0, z), 60)));
  const sc = sceneKit(fx), stage = (f) => aimAt(f, at(f.x * 0.5, sh, mid)), crowd = (f) => aimAt(f, at(f.x * 1.6, 0, p.depth * 0.45));
  const moods = [
    sc(t('Hallenlicht'), [[hall, WHITE, 255], [front, WARMW, 100]], { fade: 1000 }),
    sc(t('Schulfeier'), [[front, WARMW, 230], [spots, WARMW, 200], [back, '#2050ff', 160], [hall, WHITE, 80]], { fade: 1500 }),
    sc(t('Theater'), [[front, WARM, 200], [washes, '#ff8040', 160, stage], [back, '#ff5020', 180]], { fade: 2000 }),
    sc(t('Konzert'), [[washes, '#8020ff', 220, stage], [front, '#2060ff', 180], [back, '#ff00a0', 220], [spots, WARMW, 200]], { fade: 800 }),
    sc(t('Abschlussball'), [[washes, '#ff40c0', 200, crowd], [front, '#ffb060', 150], [back, '#ff40c0', 200], [hall, WHITE, 40]], { fade: 2000 }),
    sc(t('Siegerehrung'), [[spots, WHITE, 255], [front, WHITE, 255], [washes, '#ffd040', 255, (f) => aimAt(f, at(0, sh, mid))]], { fade: 500 }),
  ];
  const all = [...front, ...back];
  const parts = [sc(t('Party Pink'), [[all, '#ff20a0', 230], [washes, '#ff20a0', 230, crowd]], { partial: true }),
    sc(t('Party Blau'), [[all, '#2040ff', 230], [washes, '#2040ff', 230, stage]], { partial: true }),
    sc(t('Party Gelb'), [[all, '#ffc000', 230], [washes, '#ffc000', 230, crowd]], { partial: true })];
  const chasers = [chaser(t('Party'), parts, 1200, 300)];
  const groups = [createGroup(t('Frontlicht'), ids(front)), createGroup(t('Spots'), ids(spots)), createGroup(t('Washes'), ids(washes)),
    createGroup(t('Rückwand'), ids(back)), createGroup(t('Hallenlicht'), ids(hall))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Aula'));
}

export function exFestsaal() {
  const v = buildRoom('festsaal'), p = v.room.params, W = p.width, D = p.depth, H = p.height, sd = p.stageDepth;
  const { fx, add } = rig();
  const pins = v.objects.filter((o) => o.type === 'roundTable').map((o, i) => add('dimmer', `Pinspot ${i + 1}`, o.x, H - 0.3, o.z, hang(at(o.x, o.h, o.z), 8)));
  const up = [];
  for (const sx of [-1, 1]) for (const k of [0.2, 0.4, 0.6, 0.8]) up.push(add('par6', `Uplight ${sx < 0 ? 'L' : 'R'}${Math.round(k * 5)}`, sx * (W / 2 - 0.3), 0.15, D * k, floor(at(sx * W / 2, H - 1.5, D * k), 30)));
  for (const sx of [-1, 1]) up.push(add('par6', `Uplight hinten ${sx < 0 ? 'L' : 'R'}`, sx * 4, 0.15, D - 0.3, floor(at(sx * 4, H - 1.5, D), 30)));
  const df = obj(v, 'Tanzfläche'), dz = df ? df.z : D / 2;
  const wash = [-1, 1].map((sx) => add('wash', `Wash ${sx < 0 ? 'L' : 'R'}`, sx * 3, H - 0.4, dz));
  const stage = [-1, 1].map((sx) => add('cctSpot', `Bühne ${sx < 0 ? 'L' : 'R'}`, sx * 2.5, H - 0.4, sd + 3, hang(at(sx * 0.5, 1.6, sd * 0.6), 24)));
  const sc = sceneKit(fx), dance = { at: at(0, 0, dz), zoom: 60 };
  const moods = [
    sc(t('Empfang'), [[up, '#ffb060', 200], [pins, WARM, 160], [stage, WARM, 80]], { fade: 2000 }),
    sc(t('Dinner'), [[up, '#ff9040', 150], [pins, WARM, 255], [stage, WARM, 60]], { fade: 3000 }),
    sc(t('Rede'), [[stage, WARMW, 255], [pins, WARM, 120], [up, '#ffb060', 90]], { fade: 1500 }),
    sc(t('Eröffnungstanz'), [[wash, WHITE, 255, { at: at(0, 0, dz), zoom: 0 }], [up, '#ff6090', 70], [pins, WARM, 40]], { fade: 2500 }),
    sc(t('Party'), [[up, '#c020ff', 255], [wash, '#20a0ff', 255, dance], [pins, WARM, 60]], { fade: 500 }),
  ];
  const parts = [sc(t('Uplights Lila'), [[up, '#a020ff', 255]], { partial: true }), sc(t('Uplights Blau'), [[up, '#2040ff', 255]], { partial: true }),
    sc(t('Uplights Pink'), [[up, '#ff2090', 255]], { partial: true })];
  const chasers = [chaser(t('Party Farbwechsel'), parts, 2500, 1500)];
  const groups = [createGroup(t('Uplights'), ids(up)), createGroup(t('Pinspots'), ids(pins)), createGroup(t('Tanzfläche'), ids(wash)), createGroup(t('Bühne'), ids(stage))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Festsaal'));
}

// ================================================================= Kirchen
export function exFreikirche() {
  const v = buildRoom('freikirche'), p = v.room.params, sd = p.stageDepth, sh = p.stageHeight, H = p.height;
  const tf = obj(v, 'Traverse vorn'), tb = obj(v, 'Traverse hinten'), y = tf.y - 0.25, pult = obj(v, 'Rednerpult');
  const { fx, add } = rig();
  const front = xs(4, 9).map((x, i) => add('par6', `Front ${i + 1}`, x, y, tf.z, hang(at(x * 0.6, sh + 1, sd * 0.65), 30)));
  const preach = [-1, 1].map((sx) => add('cctSpot', `Predigt ${sx < 0 ? 'L' : 'R'}`, sx * 2.2, y, tf.z, hang(at(pult.x, sh + 1.5, pult.z), 16)));
  const washes = [-5, -2, 2, 5].map((x, i) => add('wash', `Wash ${i + 1}`, x, y, tb.z));
  const wall = [-6, -4.2, 4.2, 6].map((x, i) => add('bar4', `Wand ${i + 1}`, x, sh + 0.1, 0.5, floor(at(x, H - 1, 0.05), 30)));
  const hall = [];
  for (const z of [p.depth * 0.5, p.depth * 0.78]) for (const sx of [-1, 1]) hall.push(add('dimmer', `Saal ${hall.length + 1}`, sx * 4.5, H - 0.3, z, hang(at(sx * 4.5, 0, z), 55)));
  const sc = sceneKit(fx), band = (f) => aimAt(f, at(f.x * 0.5, sh, sd * 0.5));
  const moods = [
    sc(t('Ankommen'), [[hall, WARM, 200], [wall, '#ff9a40', 160], [front, WARM, 60], [washes, '#ff6020', 100, band]], { fade: 2000 }),
    sc(t('Lobpreis'), [[washes, '#3050ff', 220, band], [front, WARMW, 180], [wall, '#8020ff', 255], [hall, WARM, 40]], { fade: 1000 }),
    sc(t('Lobpreis ruhig'), [[washes, '#ff9040', 120, band], [front, WARM, 140], [wall, '#2040c0', 160], [hall, WARM, 20]], { fade: 3000 }),
    sc(t('Predigt'), [[preach, WARMW, 255], [front, WARM, 120], [wall, '#203060', 80], [hall, WARM, 120]], { fade: 2000 }),
    sc(t('Gebet'), [[wall, '#4020a0', 120], [washes, '#3040a0', 60, band], [front, WARM, 50], [hall, WARM, 30]], { fade: 4000 }),
    sc(t('Abendmahl'), [[front, WARM, 150], [wall, '#ffb060', 180], [hall, WARM, 90], [washes, WARM, 160, (f) => aimAt(f, at(0, sh, sd * 0.7))]], { fade: 3000 }),
  ];
  const parts = [sc(t('Wand Blau'), [[wall, '#3050ff', 255]], { partial: true }), sc(t('Wand Lila'), [[wall, '#b020ff', 255]], { partial: true }),
    sc(t('Wand Türkis'), [[wall, '#00d0d0', 255]], { partial: true })];
  const chasers = [chaser(t('Lobpreis Farbwechsel'), parts, 3000, 2000)];
  const groups = [createGroup(t('Frontlicht'), ids(front)), createGroup(t('Predigt'), ids(preach)), createGroup(t('Washes'), ids(washes)),
    createGroup(t('Wand'), ids(wall)), createGroup(t('Saal'), ids(hall))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Gottesdienst'));
}

export function exKapelle() {
  const v = buildRoom('kapelle'), p = v.room.params, W = p.width, E = Math.min(p.eaves, p.height - 0.5);
  const altar = obj(v, 'Altar'), ambo = obj(v, 'Ambo'), aw = W * 0.55;
  const { fx, add } = rig();
  const alt = [-1, 1].map((sx) => add('cctSpot', `Altar ${sx < 0 ? 'L' : 'R'}`, sx * (W / 2 - 0.2), E - 0.4, altar.z + 3.5, hang(at(0, 1.2, altar.z), 20)));
  const amboL = [add('cctSpot', 'Ambo', -(W / 2 - 0.2), E - 0.4, ambo.z + 1.2, hang(at(ambo.x, 1.4, ambo.z), 16))];
  const apse = [-1, 1].map((sx) => add('par6', `Apsis ${sx < 0 ? 'L' : 'R'}`, sx * (p.apse ? aw / 2 - 0.4 : W / 2 - 0.6), 0.35, 0.4, floor(at(sx * 0.6, E - 0.4, 0.05), 40)));
  const cross = [add('bar4', 'Kreuz', 0, 0.3, Math.max(0.6, altar.z - 0.8), floor(at(0, 2.6, 0.08), 15))];
  const nave = [0.5, 0.8].map((k, i) => add('dimmer', `Schiff ${i ? 'hinten' : 'vorn'}`, 0, E + 0.8, p.depth * k, hang(at(0, 0.9, p.depth * k), 70)));
  const sc = sceneKit(fx);
  const moods = [
    sc(t('Andacht'), [[apse, '#ffb060', 150], [cross, WARM, 200], [alt, WARM, 90], [nave, WARM, 40]], { fade: 3000 }),
    sc(t('Gottesdienst'), [[alt, WARMW, 230], [amboL, WARMW, 200], [apse, WARMW, 200], [cross, WARM, 220], [nave, WARM, 200]], { fade: 2000 }),
    sc(t('Hochzeit'), [[alt, WHITE, 255], [apse, '#ffb0c0', 220], [cross, '#fff0e0', 200], [nave, WARM, 180], [amboL, WARMW, 150]], { fade: 3000 }),
    sc(t('Taufe'), [[alt, WARMW, 220], [apse, '#a0d0ff', 160], [cross, WARMW, 200], [nave, WARM, 160]], { fade: 2000 }),
    sc(t('Kerzenlicht'), [[apse, '#ff8020', 90], [cross, '#ff9a40', 120], [nave, WARM, 20]], { fade: 4000 }),
  ];
  const fl = [...apse, ...cross];
  const parts = [70, 95, 80].map((l, i) => sc(t('Flackern {n}', { n: i + 1 }), [[fl, '#ff8a30', l]], { partial: true }));
  const chasers = [chaser(t('Kerzenflackern'), parts, 300, 250, { runOrder: 'Random' })];
  const groups = [createGroup(t('Altar'), ids([...alt, ...amboL])), createGroup(t('Apsis'), ids([...apse, ...cross])), createGroup(t('Kirchenschiff'), ids(nave))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Gottesdienst'));
}

export function exDom() {
  const v = buildRoom('dom'), p = v.room.params;
  const va = obj(v, 'Volksaltar'), ha = obj(v, 'Hochaltar'), orgel = obj(v, 'Orgel'), emp = obj(v, 'Orgelempore');
  const { fx, add } = rig();
  const vier = (n) => obj(v, `Vierungspfeiler ${n}`);
  const altar = ['L2', 'R2'].map((n) => { const o = vier(n); return add('cctSpot', `Altar ${n[0]}`, o.x - Math.sign(o.x) * 0.9, 8, o.z - 0.9, hang(at(0, 1.4, va.z), 16)); });
  const choir = ['L1', 'R1'].map((n) => { const o = vier(n); return add('cctSpot', `Chor ${n[0]}`, o.x - Math.sign(o.x) * 0.9, 9, o.z - 0.9, hang(at(0, 1.6, ha.z), 18)); });
  const choirUp = [-6, -3, 3, 6].map((x, i) => add('bar4', `Chorwand ${i + 1}`, x, 0.6, 1.0, floor(at(x, p.height * 0.7, 0.05), 35)));
  const pillars = v.objects.filter((o) => /^Pfeiler [LR]\d+$/.test(o.name))
    .map((o) => add('par6', `Pfeiler ${o.name.slice(8)}`, o.x - Math.sign(o.x) * 0.8, 0.15, o.z, floor(at(o.x, p.height * 0.75, o.z), 15)));
  const wash = [-1, 1].map((sx) => add('wash', `Wash Vierung ${sx < 0 ? 'L' : 'R'}`, sx * 4, Math.min(14, p.height - 2), va.z + 0.4));
  const nave = [];
  for (const k of [0.25, 0.5, 0.75]) for (const sx of [-1, 1]) {
    const z = obj(v, 'Altarinsel').z + 6 + k * (p.depth - obj(v, 'Altarinsel').z - 12);
    nave.push(add('dimmer', `Langhaus ${nave.length + 1}`, sx * 3, 9, z, hang(at(sx * 3, 0.9, z), 60)));
  }
  const org = [-1, 1].map((sx) => add('cctSpot', `Orgel ${sx < 0 ? 'L' : 'R'}`, sx * 4, emp.y + emp.h + 0.2, emp.z - emp.d / 2 + 0.3, floor(at(sx * 1.2, orgel.y + orgel.h * 0.6, orgel.z), 30)));
  const sc = sceneKit(fx), cross = { at: at(0, 0.4, va.z) };
  const moods = [
    sc(t('Gottesdienst'), [[altar, WARMW, 255], [choir, WARMW, 230], [choirUp, WARM, 200], [pillars, WARMW, 160], [nave, WARM, 220], [org, WARM, 120]], { fade: 2000 }),
    sc(t('Hochamt (festlich)'), [[choirUp, '#ffb040', 255], [pillars, '#ffc060', 220], [altar, WARMW, 255], [choir, WARMW, 255], [nave, WARM, 255], [wash, WARM, 200, cross], [org, WARM, 200]], { fade: 3000 }),
    sc(t('Andacht'), [[choirUp, '#ff9a40', 120], [pillars, '#ff8a30', 60], [altar, WARM, 140], [nave, WARM, 40]], { fade: 4000 }),
    sc(t('Advent'), [[pillars, '#8020ff', 220], [choirUp, '#6010d0', 200], [altar, WARMW, 200], [nave, WARM, 80]], { fade: 3000 }),
    sc(t('Ostern'), [[pillars, '#fff0c0', 255], [choirUp, '#ffd040', 255], [altar, WHITE, 255], [choir, WHITE, 230], [nave, WARM, 200], [wash, WHITE, 220, cross]], { fade: 3000 }),
    sc(t('Orgelkonzert'), [[org, WARMW, 255], [pillars, '#2040ff', 200], [choirUp, '#8020ff', 160], [nave, WARM, 30]], { fade: 4000 }),
    sc(t('Konzert'), [[pillars, '#ff2080', 220], [wash, '#40c0ff', 220, cross], [choirUp, '#2040ff', 220], [choir, WARMW, 180]], { fade: 1500 }),
  ];
  const parts = [sc(t('Pfeiler Blau'), [[pillars, '#2040ff', 255]], { partial: true }), sc(t('Pfeiler Lila'), [[pillars, '#a020ff', 255]], { partial: true }),
    sc(t('Pfeiler Gold'), [[pillars, '#ffb040', 255]], { partial: true })];
  const chasers = [chaser(t('Konzert Farbwechsel'), parts, 4000, 2500)];
  const groups = [createGroup(t('Altar'), ids(altar)), createGroup(t('Chor'), ids([...choir, ...choirUp])), createGroup(t('Pfeiler'), ids(pillars)),
    createGroup(t('Langhaus'), ids(nave)), createGroup(t('Moving Heads'), ids(wash)), createGroup(t('Orgel-Scheinwerfer'), ids(org))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Gottesdienst'));
}

// ================================================================= Außen
export function exOpenair() {
  const v = buildRoom('openair'), p = v.room.params, sd = p.stageDepth, sh = p.stageHeight;
  const tf = obj(v, 'Traverse vorn'), tm = obj(v, 'Traverse Mitte'), tb = obj(v, 'Traverse hinten'), y = tf.y - 0.25;
  const { fx, add } = rig();
  const spots = xs(4, 12).map((x, i) => add('spot', `Spot hinten ${i + 1}`, x, y, tb.z));
  const pars = [-7.5, -4, 4, 7.5].map((x, i) => add('par7', `PAR hinten ${i + 1}`, x, y, tb.z, hang(at(x * 0.8, sh, sd * 0.5), 30)));
  const washes = xs(6, 14).map((x, i) => add('wash', `Wash Mitte ${i + 1}`, x, y, tm.z));
  const front = xs(4, 12).map((x, i) => add('cctSpot', `Front ${i + 1}`, x, y, tf.z, hang(at(x * 0.5, sh + 1.5, sd * 0.75), 22)));
  const blind = [-7.5, -4, 4, 7.5].map((x, i) => add('blinder', `Blinder ${i + 1}`, x, y, tf.z, { mount: 'truss', target: at(x * 1.5, 1.6, sd + 15), cellWidth: 0.35 }));
  const floorL = xs(6, 14).map((x, i) => add('bar4', `Floor ${i + 1}`, x, sh + 0.1, 0.8, floor(at(x, p.trussHeight, 0.25), 30)));
  const strobes = [-1, 1].map((sx) => add('strobe', `Strobe ${sx < 0 ? 'L' : 'R'}`, sx * 7.8, y, tm.z, hang(at(sx * 4, sh, sd * 0.6))));
  const foh = obj(v, 'FOH-Turm');
  const follow = foh ? [-1, 1].map((sx) => add('spot', `Verfolger ${sx < 0 ? 'L' : 'R'}`, sx * 1.2, foh.y + foh.h + 1.6, foh.z - 1.2, { mount: 'floor' })) : [];
  const sc = sceneKit(fx), singer = { at: at(0, sh + 1.2, sd * 0.8), zoom: 60 };
  const stage = (f) => aimAt(f, at(f.x * 0.6, sh, sd * 0.6)), crowd = (f) => aimAt(f, at(f.x * 2, 0, sd + 18));
  const moods = [
    sc(t('Einlass'), [[floorL, '#ff6010', 180], [washes, '#ff9030', 120, stage], [pars, '#ff5010', 100]], { fade: 3000 }),
    sc(t('Opener'), [[washes, WHITE, 255, crowd], [spots, WHITE, 255, crowd], [floorL, '#2040ff', 255]], { fade: 200 }),
    sc(t('Strophe'), [[washes, '#2040ff', 200, stage], [pars, '#00c0ff', 200], [front, WARMW, 180], [floorL, '#0030ff', 150], [spots, '#20e0ff', 200, stage]], { fade: 800 }),
    sc(t('Refrain'), [[washes, '#ff00a0', 255, stage], [pars, WHITE, 255], [floorL, '#ff00ff', 255], [front, WARMW, 230], [spots, WHITE, 255, crowd]], { fade: 300 }),
    sc(t('Ballade'), [[washes, '#ff9030', 120, stage], [front, WARM, 160], [follow, WHITE, 255, singer], [floorL, '#ff6020', 80]], { fade: 3000 }),
    sc(t('Finale'), [[washes, WARMW, 255, crowd], [spots, WHITE, 255, crowd], [pars, WARMW, 255], [front, WARMW, 255], [floorL, '#ffb040', 255], [blind, WARM, 255], [follow, WHITE, 255, singer]]),
  ];
  const cols = [...washes, ...pars, ...floorL];
  const red = sc(t('Rot'), [[cols, '#ff1010', 255]], { partial: true }), blue = sc(t('Blau'), [[cols, '#1030ff', 255]], { partial: true });
  const green = sc(t('Grün'), [[cols, '#10ff30', 255]], { partial: true });
  const blinder = sc(t('Blinder'), [[blind, WARM, 255]], { partial: true }), blindOff = sc(t('Blinder aus'), [[blind, WARM, 0]], { partial: true });
  const strobe = sc(t('Strobe'), [[strobes, WHITE, 255, { strobe: 200 }]], { partial: true });
  const chasers = [chaser(t('Farbwechsel'), [red, blue, green], 1000, 300), chaser(t('Blinder-Hit'), [blinder, blindOff], [250, 100], 0, { runOrder: 'SingleShot' })];
  const groups = [createGroup(t('Frontlicht'), ids(front)), createGroup(t('Spots'), ids(spots)), createGroup(t('Washes'), ids(washes)), createGroup(t('PARs'), ids(pars)),
    createGroup(t('Floor'), ids(floorL)), createGroup(t('Blinder'), ids(blind)), createGroup(t('Strobes'), ids(strobes)), createGroup(t('Verfolger'), ids(follow))];
  return finish(v, fx, { moods, chasers, parts: [red, blue, green, blinder, blindOff, strobe], groups }, t('Konzert'));
}

export function exHof() {
  const v = buildRoom('hof'), p = v.room.params, W = p.width, fh = p.height;
  const { fx, add } = rig();
  const facade = xs(8, W - 4).map((x, i) => add('par6', `Fassade ${i + 1}`, x, 0.15, 2.0, floor(at(x, fh * 0.7, 0.05), 40)));
  const portal = [-1, 1].map((sx) => add('bar4', `Portal ${sx < 0 ? 'L' : 'R'}`, sx * 1.8, 0.15, 1.2, floor(at(sx * 0.6, 3.4, 0.1), 25)));
  // Moving Heads und Bühnenlicht auf Stativen
  const stand = (name, x, z, h) => v.objects.push(createObject('pillar', { name, x: r2(x), z: r2(z), w: 0.12, d: 0.12, h: r2(h), color: '#3a3a40' }));
  const gz = Math.min(p.depth - 4, 18), gobo = [-1, 1].map((sx) => { stand(`Stativ Gobo ${sx < 0 ? 'L' : 'R'}`, sx * 8, gz, 2.7); return add('spot', `Gobo ${sx < 0 ? 'L' : 'R'}`, sx * 8, 3, gz, { mount: 'floor' }); });
  const bz = obj(v, 'Bühne') ? obj(v, 'Bühne').z : 5.5;
  const stage = [-1, 1].map((sx) => { stand(`Stativ Bühne ${sx < 0 ? 'L' : 'R'}`, sx * 5, bz + 5.5, 3.3); return add('cctSpot', `Bühne ${sx < 0 ? 'L' : 'R'}`, sx * 5, 3.5, bz + 5.5, floor(at(0, 2.4, bz), 25)); });
  const trees = v.objects.filter((o) => o.type === 'tree').map((o, i) => add('par6', `Baum ${i + 1}`, o.x - Math.sign(o.x) * (o.w / 2 + 0.3), 0.15, o.z, floor(at(o.x, o.h * 0.6, o.z), 35)));
  const sc = sceneKit(fx), onFacade = (f) => ({ ...aimAt(f, at(f.x * 0.6, fh * 0.55, 0)), gobo: 60 });
  const moods = [
    sc(t('Fassade warm'), [[facade, '#ffc070', 255], [portal, WARM, 200], [trees, '#40ff60', 120]], { fade: 3000 }),
    sc(t('Fassade blau'), [[facade, '#2040ff', 255], [portal, '#80a0ff', 200], [trees, '#20c0ff', 150]], { fade: 3000 }),
    sc(t('Stadtfarben rot-weiß'), [[facade.filter((_, i) => i % 2 === 0), '#ff1010', 255], [facade.filter((_, i) => i % 2), WHITE, 230], [portal, WHITE, 200]], { fade: 2000 }),
    sc(t('Gobo-Show'), [[gobo, WHITE, 255, onFacade], [facade, '#3020a0', 120], [trees, '#2040ff', 100]], { fade: 2000 }),
    sc(t('Konzert'), [[stage, WARMW, 255], [facade, '#8020ff', 180], [trees, '#20ff80', 160], [gobo, '#20e0ff', 200, onFacade]], { fade: 1500 }),
    sc(t('Grundlicht'), [[facade, WARMW, 150], [stage, WARM, 150], [trees, '#80ff80', 100], [portal, WARM, 150]], { fade: 2000 }),
  ];
  const parts = [sc(t('Fassade Rot'), [[facade, '#ff2010', 255]], { partial: true }), sc(t('Fassade Gold'), [[facade, '#ffb030', 255]], { partial: true }),
    sc(t('Fassade Blau'), [[facade, '#2040ff', 255]], { partial: true })];
  const chasers = [chaser(t('Fassade Farbwechsel'), parts, 5000, 3000)];
  const groups = [createGroup(t('Fassade'), ids(facade)), createGroup(t('Portal'), ids(portal)), createGroup(t('Gobos'), ids(gobo)),
    createGroup(t('Bühne'), ids(stage)), createGroup(t('Bäume'), ids(trees))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Fassade'));
}

export function exGarten() {
  const v = buildRoom('garten'), p = v.room.params, D = p.depth, H = p.height, E = Math.min(p.eaves, H - 0.8);
  const { fx, add } = rig();
  const tent = [0.22, 0.44, 0.66, 0.88].map((k, i) => add('par6', `Zelt ${i + 1}`, 0, H - 0.5, D * k, hang(at(0, 0.76, D * k), 60)));
  const stage = [-1, 1].map((sx) => add('cctSpot', `Bühne ${sx < 0 ? 'L' : 'R'}`, sx * (p.width / 2 - 0.25), E - 0.2, 4.2, hang(at(0, 1.4, 1.8), 25)));
  const back = [add('bar4', 'Bühne hinten', 0, 0.5, 0.4, floor(at(0, H - 1, 0.05), 35))];
  const trees = v.objects.filter((o) => o.type === 'tree').map((o, i) => add('par6', `Baum ${i + 1}`, o.x - Math.sign(o.x) * (o.w / 2 + 0.3), 0.15, o.z, floor(at(o.x, o.h * 0.6, o.z), 35)));
  const sc = sceneKit(fx);
  const moods = [
    sc(t('Nachmittag'), [[tent, '#fff0dc', 160], [stage, WARM, 80]], { fade: 2000 }),
    sc(t('Abend'), [[tent, '#ffc070', 200], [trees, '#30ff60', 200], [stage, WARM, 150], [back, '#ff9040', 160]], { fade: 4000 }),
    sc(t('Party'), [[tent, '#ff30a0', 220], [trees, '#3060ff', 255], [back, '#ff00ff', 255], [stage, WARM, 160]], { fade: 500 }),
    sc(t('Rede'), [[stage, WARMW, 255], [tent, WARM, 140], [trees, '#30ff60', 120]], { fade: 1500 }),
    sc(t('Romantik'), [[tent, '#ff9060', 120], [trees, '#ff60c0', 160], [back, '#ff6080', 120]], { fade: 4000 }),
  ];
  const cols = [...tent, ...trees, ...back];
  const parts = [sc(t('Party Pink'), [[cols, '#ff20a0', 230]], { partial: true }), sc(t('Party Blau'), [[cols, '#2040ff', 230]], { partial: true }),
    sc(t('Party Gelb'), [[cols, '#ffc000', 230]], { partial: true })];
  const chasers = [chaser(t('Party Farbwechsel'), parts, 2000, 1000)];
  const groups = [createGroup(t('Zelt'), ids(tent)), createGroup(t('Bühne'), ids([...stage, ...back])), createGroup(t('Bäume'), ids(trees))];
  return finish(v, fx, { moods, chasers, parts, groups }, t('Gartenfest'));
}

// ================================================================= Effekte je Beispiel (sim/exeffects.js)
// RGB-Muster auf den vorhandenen Gruppen (Raster bzw. Reihenfolge nach Position), eine Sequenz, zwei Kollektionen, eine kurze Show,
// „Licht nach Musik“ (aus) und die Bedienen-Seite „Effekte“. Gruppen und Funktionen über ihre (übersetzten) Namen.
const G = (s, n) => s.groups.find((g) => g.name === t(n));
const L = (s, ...n) => n.flatMap((x) => G(s, x).fixtures.map((id) => s.fixtures.find((f) => f.id === id)));
const F = (s, n) => s.functions.find((f) => f.name === t(n));
const CH = (s, n) => s.functions.find((f) => f.type === 'chaser' && (!n || f.name === t(n)));

const FX = {
  kleinkunst: (s) => ({ style: 'stage', showName: t('Kabarettabend'),
    patterns: [{ kind: 'wave', group: G(s, 'Oberlicht'), colors: ['#ff6020', '#c02060'], dir: 'Mitte → außen' },
      { kind: 'sparkle', group: G(s, 'Vorhang'), colors: ['#ffb060'] }, { kind: 'comet', group: G(s, 'Vorhang'), colors: ['#ff3010'] }],
    seq: { lamps: L(s, 'Oberlicht'), kind: 'build', colors: ['#ffb060'], order: 'room', hold: 600, fade: 300, group: t('Oberlicht') },
    bump: [L(s, 'Oberlicht'), '#ff9040'], chase: CH(s), intro: F(s, 'Einlass'), song: [F(s, 'Musik warm'), F(s, 'Musik blau')], finale: F(s, 'Applaus'),
    collections: [[F(s, 'Einlass'), 1], [F(s, 'Musik warm'), 0]] }),
  theater: (s) => { gridByPos(G(s, 'Oberlicht'), s.fixtures); return { style: 'stage', showName: t('Vorstellung'),
    patterns: [{ kind: 'wave', group: G(s, 'Oberlicht'), colors: ['#1830a0', '#6020c0'], dir: 'oben → unten', speed: 160 },
      { kind: 'sparkle', group: G(s, 'Horizont'), colors: ['#c0d8ff'], props: { dichte: '10', nachleuchten: '10' } },
      { kind: 'fade', group: G(s, 'Horizont'), props: { saettigung: '70' } }, { kind: 'comet', group: G(s, 'Horizont'), colors: ['#ffb060'], props: { schweif: '5' } }],
    seq: { lamps: L(s, 'Portal'), kind: 'trail', colors: ['#ff6020'], order: 'room', hold: 500, fade: 300, group: t('Portal') },
    bump: [L(s, 'Oberlicht'), '#fff4e8', 200], chase: CH(s), intro: F(s, 'Einlass'), song: [F(s, 'Tag'), F(s, 'Sonnenuntergang'), F(s, 'Nacht')], finale: F(s, 'Applaus'),
    collections: [[F(s, 'Nacht'), 1], [F(s, 'Grundlicht'), 2]] }; },
  band: (s) => { gridByPos(G(s, 'Seitentürme'), s.fixtures, { row: (f) => -f.y }); return { style: 'party', showName: t('Konzert'),
    patterns: [{ kind: 'rainbow', group: G(s, 'Floor') }, { kind: 'comet', group: G(s, 'PARs'), colors: ['#ff2000'] },
      { kind: 'sparkle', group: G(s, 'Seitentürme') }, { kind: 'chase', group: G(s, 'Floor'), colors: ['#ff8000'] }],
    seq: { lamps: L(s, 'PARs'), kind: 'centerout', colors: ['#ff1010', '#2040ff'], order: 'room', hold: 250, group: t('PARs') },
    bump: [L(s, 'Washes'), '#ffffff'], chase: CH(s, 'Farbwechsel'), intro: F(s, 'Intro'), song: [F(s, 'Strophe'), F(s, 'Refrain'), F(s, 'Rock')], finale: F(s, 'Refrain'),
    collections: [[F(s, 'Strophe'), 0], [F(s, 'Refrain'), 2]] }; },
  stage: (s) => ({ style: 'stage', showName: t('Bühne'), layoutName: t('Bühne'),
    patterns: [{ kind: 'rainbow', group: G(s, 'PARs') }, { kind: 'comet', group: G(s, 'PARs'), colors: ['#ff2000'] }, { kind: 'sparkle', group: G(s, 'PARs'), colors: ['#ffffff'] }],
    seq: { lamps: L(s, 'PARs'), kind: 'chase', colors: ['#2040ff'], order: 'room', hold: 300, fade: 100, group: t('PARs') },
    bump: [L(s, 'PARs'), '#ffffff'], chase: CH(s), intro: F(s, 'Warm'), song: [F(s, 'Rot'), F(s, 'Blau')], finale: F(s, 'Warm'),
    collections: [[F(s, 'Warm'), 2], [F(s, 'Blau'), 1]] }),
  gemeindesaal: (s) => { gridByPos(G(s, 'Saal'), s.fixtures); return { style: 'stage', showName: t('Gemeindefest'),
    patterns: [{ kind: 'rainbow', group: G(s, 'Frontlicht') }, { kind: 'sparkle', group: G(s, 'Saal') }, { kind: 'comet', group: G(s, 'Bühne'), colors: ['#20c0ff'] }],
    seq: { lamps: L(s, 'Saal'), kind: 'chase', colors: ['#ff20a0', '#20ff60'], order: 'room', hold: 400, group: t('Saal') },
    bump: [L(s, 'Saal'), '#ffffff', 220], chase: CH(s), intro: F(s, 'Saal hell'), song: [F(s, 'Feier'), F(s, 'Kinderdisco')], finale: F(s, 'Kinderdisco'),
    collections: [[F(s, 'Feier'), 1], [F(s, 'Theater'), 2]] }; },
  aula: (s) => ({ style: 'party', showName: t('Abschlussball'),
    patterns: [{ kind: 'rainbow', group: G(s, 'Frontlicht') }, { kind: 'comet', group: G(s, 'Washes'), colors: ['#ff20a0'] },
      { kind: 'sparkle', group: G(s, 'Rückwand') }, { kind: 'alternate', group: G(s, 'Frontlicht'), colors: ['#ff20a0', '#2040ff'] }],
    seq: { lamps: L(s, 'Frontlicht'), kind: 'centerout', colors: ['#ffc000'], order: 'room', hold: 300, fade: 100, group: t('Frontlicht') },
    bump: [L(s, 'Washes'), '#ffffff'], chase: CH(s), intro: F(s, 'Schulfeier'), song: [F(s, 'Konzert'), F(s, 'Abschlussball')], finale: F(s, 'Siegerehrung'),
    collections: [[F(s, 'Abschlussball'), 2], [F(s, 'Konzert'), 0]] }),
  festsaal: (s) => { arrange(G(s, 'Uplights'), s.fixtures, 'ring'); return { style: 'party', showName: t('Hochzeitsfeier'),
    patterns: [{ kind: 'wave', group: G(s, 'Uplights'), colors: ['#a020ff', '#ff2080'], speed: 120 }, { kind: 'comet', group: G(s, 'Uplights'), colors: ['#ffc040'], props: { schweif: '4', ablauf: 'durchlaufen' } },
      { kind: 'sparkle', group: G(s, 'Uplights') }, { kind: 'rainbow', group: G(s, 'Uplights') }],
    seq: { lamps: L(s, 'Uplights'), kind: 'trail', colors: ['#ffb040'], order: 'own', hold: 200, group: t('Uplights') },
    bump: [L(s, 'Tanzfläche'), '#ffffff'], chase: CH(s), intro: F(s, 'Empfang'), song: [F(s, 'Eröffnungstanz'), F(s, 'Party')], finale: F(s, 'Party'),
    collections: [[F(s, 'Dinner'), 0], [F(s, 'Party'), 2]] }; },
  freikirche: (s) => ({ style: 'church', showName: t('Gottesdienst'),
    patterns: [{ kind: 'wave', group: G(s, 'Wand'), colors: ['#3050ff', '#b020ff'], dir: 'Mitte → außen' }, { kind: 'sparkle', group: G(s, 'Wand'), colors: ['#ffe2b8'] },
      { kind: 'fade', group: G(s, 'Wand') }],
    seq: { lamps: L(s, 'Frontlicht'), kind: 'pulse', colors: ['#ffd9a0'], order: 'room', hold: 150, fade: 150, count: 16, group: t('Frontlicht') },
    bump: [L(s, 'Washes'), '#7030ff', 180], chase: CH(s), intro: F(s, 'Ankommen'), song: [F(s, 'Lobpreis'), F(s, 'Lobpreis ruhig')], finale: F(s, 'Gebet'),
    collections: [[F(s, 'Ankommen'), 1], [F(s, 'Lobpreis'), 0]] }),
  kapelle: (s) => { arrange(G(s, 'Apsis'), s.fixtures, 'x'); return { style: 'church', showName: t('Hochzeit'),
    patterns: [{ kind: 'sparkle', group: G(s, 'Apsis'), colors: ['#ffc080'] }, { kind: 'wave', group: G(s, 'Apsis'), colors: ['#ffb060', '#ff6080'], dir: 'Mitte → außen' },
      { kind: 'fade', group: G(s, 'Apsis'), props: { saettigung: '35' } }],
    seq: { lamps: L(s, 'Apsis'), kind: 'pulse', colors: ['#ffb060'], order: 'room', hold: 200, fade: 200, count: 16, group: t('Apsis') },
    bump: [L(s, 'Apsis'), '#ffd0a0', 160], chase: CH(s), intro: F(s, 'Kerzenlicht'), song: [F(s, 'Hochzeit'), F(s, 'Gottesdienst')], finale: F(s, 'Hochzeit'),
    collections: [[F(s, 'Andacht'), 0], [F(s, 'Kerzenlicht'), 1]] }; },
  dom: (s) => { gridByPos(G(s, 'Pfeiler'), s.fixtures); return { style: 'church', showName: t('Festgottesdienst'),
    patterns: [{ kind: 'wave', group: G(s, 'Pfeiler'), colors: ['#ffb040', '#8020ff'], dir: 'unten → oben' }, { kind: 'sparkle', group: G(s, 'Pfeiler'), colors: ['#fff0d0'] },
      { kind: 'fade', group: G(s, 'Pfeiler') }],
    seq: { lamps: L(s, 'Pfeiler'), kind: 'build', colors: ['#ffc060'], order: 'back', hold: 700, fade: 600, group: t('Pfeiler') },
    bump: [L(s, 'Pfeiler'), '#ffd9a0', 180], chase: CH(s), intro: F(s, 'Gottesdienst'), song: [F(s, 'Hochamt (festlich)'), F(s, 'Orgelkonzert')], finale: F(s, 'Ostern'),
    collections: [[F(s, 'Gottesdienst'), 1], [F(s, 'Advent'), 0]] }; },
  church: (s) => { gridByPos(G(s, 'Pfeiler'), s.fixtures); return { style: 'church', showName: t('Gottesdienst'), layoutName: t('Gottesdienst'),
    patterns: [{ kind: 'wave', group: G(s, 'Pfeiler'), colors: ['#ffb040', '#ff6020'], dir: 'unten → oben' }, { kind: 'sparkle', group: G(s, 'Alle Arc Pro II'), colors: ['#ffe2b8'] },
      { kind: 'fade', group: G(s, 'Hinter dem Altar') }],
    seq: { lamps: L(s, 'Pfeiler'), kind: 'build', colors: ['#ffd090'], order: 'back', hold: 700, fade: 600, group: t('Pfeiler') },
    bump: [L(s, 'Hinter dem Altar'), '#ffd9a0', 200], chase: CH(s), intro: F(s, 'Grundlicht warm'), song: [F(s, 'Gottesdienst'), F(s, 'Advent (violett)')], finale: F(s, 'Weihnachten / Ostern (gold)'),
    collections: [[F(s, 'Grundlicht warm'), 1], [F(s, 'Andacht'), 0]] }; },
  church2: (s) => { gridByPos(G(s, 'Säulen'), s.fixtures); return { style: 'church', showName: t('Gottesdienst'), layoutName: t('Gottesdienst'),
    patterns: [{ kind: 'wave', group: G(s, 'Wandfluter'), colors: ['#4060ff', '#b020ff'], dir: 'Mitte → außen' }, { kind: 'sparkle', group: G(s, 'Säulen'), colors: ['#ffcf8a'] },
      { kind: 'fade', group: G(s, 'Wandfluter') }],
    seq: { lamps: L(s, 'Langhaus'), kind: 'pulse', colors: ['#ffe2b8'], order: 'front', hold: 150, fade: 150, count: 16, group: t('Langhaus') },
    bump: [L(s, 'Säulen'), '#ff30c0', 200], chase: CH(s), intro: F(s, 'Andacht'), song: [F(s, 'Gottesdienst'), F(s, 'Lobpreis')], finale: F(s, 'Advent'),
    collections: [[F(s, 'Gottesdienst'), 1], [F(s, 'Andacht'), 0]] }; },
  openair: (s) => ({ style: 'party', showName: t('Festival'),
    patterns: [{ kind: 'rainbow', group: G(s, 'Floor') }, { kind: 'comet', group: G(s, 'Washes'), colors: ['#00e0ff'] },
      { kind: 'sparkle', group: G(s, 'PARs') }, { kind: 'chase', group: G(s, 'Floor'), colors: ['#ff2000'] }],
    seq: { lamps: L(s, 'Washes'), kind: 'centerout', colors: ['#ff00c8', '#00e5ff'], order: 'room', hold: 250, group: t('Washes') },
    bump: [L(s, 'PARs'), '#ffffff'], chase: CH(s, 'Farbwechsel'), intro: F(s, 'Einlass'), song: [F(s, 'Opener'), F(s, 'Strophe'), F(s, 'Refrain')], finale: F(s, 'Finale'),
    collections: [[F(s, 'Strophe'), 0], [F(s, 'Refrain'), 1]] }),
  hof: (s) => { arrange(G(s, 'Fassade'), s.fixtures, 'x'); gridByPos(G(s, 'Bäume'), s.fixtures); return { style: 'stage', showName: t('Stadtfest'),
    patterns: [{ kind: 'wave', group: G(s, 'Fassade'), colors: ['#ff1010', '#ffffff'], speed: 120 }, { kind: 'rainbow', group: G(s, 'Fassade') },
      { kind: 'sparkle', group: G(s, 'Bäume'), colors: ['#80ff80'] }, { kind: 'comet', group: G(s, 'Fassade'), colors: ['#ffb030'] }],
    seq: { lamps: L(s, 'Fassade'), kind: 'build', colors: ['#ffb030'], order: 'room', hold: 400, fade: 300, group: t('Fassade') },
    bump: [L(s, 'Portal'), '#ffffff'], chase: CH(s), intro: F(s, 'Fassade warm'), song: [F(s, 'Stadtfarben rot-weiß'), F(s, 'Konzert')], finale: F(s, 'Gobo-Show'),
    collections: [[F(s, 'Grundlicht'), 2], [F(s, 'Konzert'), 1]] }; },
  garten: (s) => { arrange(G(s, 'Zelt'), s.fixtures, 'z'); gridByPos(G(s, 'Bäume'), s.fixtures); return { style: 'party', showName: t('Gartenfest'),
    patterns: [{ kind: 'rainbow', group: G(s, 'Zelt') }, { kind: 'sparkle', group: G(s, 'Bäume') }, { kind: 'comet', group: G(s, 'Zelt'), colors: ['#ff20a0'] }],
    seq: { lamps: L(s, 'Zelt'), kind: 'chase', colors: ['#ffc000', '#ff20a0'], order: 'back', hold: 350, group: t('Zelt') },
    bump: [L(s, 'Zelt'), '#ffffff', 220], chase: CH(s), intro: F(s, 'Nachmittag'), song: [F(s, 'Abend'), F(s, 'Party')], finale: F(s, 'Party'),
    collections: [[F(s, 'Abend'), 1], [F(s, 'Romantik'), 0]] }; },
};
/** Beispiel bauen und die Effekte dazunehmen */
const withFx = (key, build) => () => { const s = build(); return addEffects(s, FX[key](s)); };

/**
 * Alle Beispielprojekte nach Art (ROOM_CATS in rooms.js). church/church2/stage sind die bisherigen Beispiele (Schlüssel bleiben).
 * build() → { fixtures, functions, groups, venue, layouts? }; ohne layouts baut der Aufrufer eines mit allen Funktionen (layout = Name).
 */
export const EXAMPLES = {
  kleinkunst: { cat: 'stage', label: t('Kleinkunstbühne'), desc: t('11 Lampen: Frontlicht und Spot von der Stange vor der Bühne, LED-PARs von oben, Vorhang-Fluter; Szenen für Lesung, Kabarett und Musik.'), build: withFx('kleinkunst', exKleinkunst) },
  theater: { cat: 'stage', label: t('Theater mit Portal und Rang'), desc: t('24 Lampen: Frontlicht von der Beleuchterbrücke, Rangbrüstung, Portaltürme, Oberlicht, Horizont, zwei Moving Heads; Tag, Nacht, Sonnenuntergang, Gewitter.'), build: withFx('theater', exTheater) },
  band: { cat: 'stage', label: t('Band-Bühne mit Traversen'), desc: t('24 Lampen auf drei Traversen und Seitentürmen: Washes, Spots, PARs, Blinder, Strobes, Floor-Bars; Strophe, Refrain, Ballade, Farbwechsel.'), build: withFx('band', exBand) },
  stage: { cat: 'stage', label: t('Bühne'), desc: t('Kleine Bühne mit Frontlicht, Farbe und Effekten'), build: withFx('stage', demoStage), layout: t('Bühne') },
  gemeindesaal: { cat: 'hall', label: t('Gemeindesaal / Mehrzweckhalle'), desc: t('12 Lampen an der Lichtschiene und unter der Decke: Vortrag, Theater, Feier und Kinderdisco.'), build: withFx('gemeindesaal', exGemeindesaal) },
  aula: { cat: 'hall', label: t('Aula / Sporthalle'), desc: t('18 Lampen: Bühnentraversen mit PARs, Spots und Washes, Hallenlicht; Schulfeier, Konzert, Abschlussball, Siegerehrung.'), build: withFx('aula', exAula) },
  festsaal: { cat: 'hall', label: t('Festsaal mit runden Tischen'), desc: t('30 Lampen: Uplights an den Wänden, Pinspot über jedem Tisch, Washes über der Tanzfläche; Empfang, Dinner, Eröffnungstanz, Party.'), build: withFx('festsaal', exFestsaal) },
  freikirche: { cat: 'church', label: t('Moderne Kirche / Freikirche'), desc: t('18 Lampen: Traversen mit Frontlicht, Predigt-Spots und Washes, Wandfluter neben der Leinwand, Saallicht; Lobpreis, Predigt, Gebet.'), build: withFx('freikirche', exFreikirche) },
  kapelle: { cat: 'church', label: t('Kleine Kapelle'), desc: t('8 Lampen: Altar- und Ambo-Licht von den Wänden, Apsis-Fluter, Kreuz, Pendelleuchten; Andacht, Hochzeit, Taufe, Kerzenflackern.'), build: withFx('kapelle', exKapelle) },
  dom: { cat: 'church', label: t('Große Kirche mit Querschiff'), desc: t('32 Lampen: Spots an den Vierungspfeilern, Chorwand-Fluter, Pfeiler-Uplights, Langhaus, Orgel; Hochamt, Advent, Ostern, Orgelkonzert.'), build: withFx('dom', exDom) },
  church: { cat: 'church', label: t('Unsere Kirche'), desc: t('15 Lampen (LED-PARs, Orgel-Scheinwerfer), Szenen für Gottesdienst, Advent, Weihnachten, Pfingsten, ein Lobpreis-Lauflicht'), build: withFx('church', () => ourChurchShow()), layout: t('Gottesdienst') },
  church2: { cat: 'church', label: t('Kirche mit Moving Heads'), desc: t('Wandfluter (LED-Leisten), zwei Spots mit Bewegung, Altar- und Ambo-Licht'), build: withFx('church2', demoChurch), layout: t('Gottesdienst') },
  openair: { cat: 'outdoor', label: t('Open-Air-Bühne mit Traversen'), desc: t('32 Lampen unter dem Bühnendach: Spots, Washes, PARs, Front, Blinder, Floor-Bars, zwei Verfolger am FOH-Turm; vom Einlass bis zum Finale.'), build: withFx('openair', exOpenair) },
  hof: { cat: 'outdoor', label: t('Hof / Platz mit Fassade'), desc: t('18 Lampen: Fassadenfluter, Portal, Gobo-Projektoren auf Stativen, Bühnenlicht, Bäume; Stadtfarben, Gobo-Show, Konzert.'), build: withFx('hof', exHof) },
  garten: { cat: 'outdoor', label: t('Gartenfest / Zelt'), desc: t('11 Lampen: LED-PARs unter dem Zeltfirst, Bühnenlicht an den Zeltstangen, angestrahlte Bäume; Abend, Party, Rede, Romantik.'), build: withFx('garten', exGarten) },
};
