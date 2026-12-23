// LightDeck Console – Umgebungen (Räume ohne Lampen) als Baukasten mit Reglern: Bühnen, Säle, Kirchen und Orte im Freien.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Jede Umgebung ist eine reine Funktion params → Raum (venue, wie in venue.js): gleiche Eingabe, gleicher Raum (nur die Objekt-IDs
// sind neu). Die Beispielprojekte (sim/examples.js) bauen mit denselben Funktionen und deren Vorgaben; die Prüfung steht in
// lightdeck/tests/rooms.test.mjs.
// Koordinaten wie in venue.js: x links/rechts (Mitte 0), y Höhe, z ab der Stirnwand (Bühnenrückwand/Altarwand, 0) Richtung Publikum.
// Objektnamen bleiben deutsch wie im Kirchen-Baukasten (die Beispiele finden Objekte über den Namen); Bezeichnungen der Umgebungen,
// Beschreibungen und Regler laufen über t().

import { t } from '../js/i18n.js';
import { createObject, venuePreset, churchLayout, CHURCH_DEFAULTS } from './venue.js';

const O = createObject;
const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sum = (a) => a.reduce((s, x) => s + x, 0);

/** Arten der Umgebungen (Reihenfolge = Reihenfolge in den Listen) */
export const ROOM_CATS = { stage: t('Bühnen'), hall: t('Säle'), church: t('Kirchen'), outdoor: t('Außen'), other: t('Vorlagen') };

// ---------------------------------------------------------------- Regler
const num = (k, label, min, max, step, def) => ({ k, label, min, max, step, def });
const bool = (k, label, def) => ({ k, label, bool: true, def });
const W = (def, min, max) => num('width', t('Breite (m)'), min, max, 0.5, def);
const D = (def, min, max) => num('depth', t('Länge/Tiefe (m)'), min, max, 0.5, def);
const H = (def, min, max, label = t('Höhe (m)')) => num('height', label, min, max, 0.5, def);
const STAGE_D = (def, min = 2, max = 8) => num('stageDepth', t('Bühnentiefe (m)'), min, max, 0.5, def);
const STAGE_H = (def, min = 0.2, max = 1.4) => num('stageHeight', t('Bühnenhöhe (m)'), min, max, 0.1, def);
const ROWS = (def, max = 30, label = t('Stuhlreihen')) => num('rows', label, 0, max, 1, def);

// ---------------------------------------------------------------- Bausteine
/** Raum mit Standardwerten; o überschreibt */
function shell(key, p, o) {
  return {
    preset: key, kind: ROOMS[key]?.cat || 'other', room: { type: key, params: { ...p } },
    roof: 'flat', eaves: o.height, walls: { front: true, back: true, left: true, right: true }, ceiling: true, ceilingColor: '',
    outdoor: false, site: null, groundColor: '', ...o,
  };
}
const cam = (dist, ty, tz, pitch = 0.12, yaw = 0) => ({ yaw, pitch, dist: r2(dist), tx: 0, ty: r2(ty), tz: r2(tz) });

/** Blöcke nebeneinander zwischen x0 und x1, getrennt durch Gänge (Breiten in „aisles“) */
function blocks(x0, x1, aisles = []) {
  const n = aisles.length + 1, w = (x1 - x0 - sum(aisles)) / n, out = [];
  let x = x0;
  for (let i = 0; i < n; i++) { out.push({ x: x + w / 2, w }); x += w + (aisles[i] || 0); }
  return out.filter((b) => b.w >= 0.6);
}
/** Sitzreihen (je Block eine lange Reihe als ein Objekt) von z0 in Schritten „gap“, höchstens bis z1; gibt die Zahl der Reihen zurück */
function seatRows(objs, { name, bl, z0, z1, gap = 0.95, count, color, d = 0.5, h = 0.9, y = 0, type = 'pew' }) {
  let n = 0;
  for (let r = 0; r < count; r++) {
    const z = z0 + r * gap;
    if (z + d / 2 > z1) break;
    bl.forEach((b, i) => objs.push(O(type, { name: `${name} ${bl.length > 1 ? `${i + 1}.` : ''}${r + 1}`, x: r2(b.x), y, z: r2(z), w: r2(b.w), d, h, color })));
    n++;
  }
  return n;
}
/** Fenster an einer Seitenwand (dunkles Glas bei Nacht) */
function sideWindows(objs, W, { z0, z1, y, h = 1.8, len = 1.4, color = '#1c2434', name = 'Fenster' }) {
  const n = Math.max(0, Math.floor((z1 - z0) / 3.2));
  for (let i = 0; i < n; i++) {
    const z = z0 + (i + 0.5) * ((z1 - z0) / n);
    for (const sx of [-1, 1]) objs.push(O('box', { name: `${name} ${sx < 0 ? 'links' : 'rechts'} ${i + 1}`, x: r2(sx * (W / 2 - 0.04)), y, z: r2(z), w: 0.08, d: len, h, color }));
  }
}
/** waagerechte Traverse (Lampen hängen darunter) */
const truss = (name, x, y, z, w) => O('truss', { name, x: r2(x), y: r2(y), z: r2(z), w: r2(w), d: 0.3, h: 0.3, color: '#8a909c' });
/** senkrechte Traversen-Stütze */
const leg = (name, x, y, z, h) => O('truss', { name, x: r2(x), y: r2(y), z: r2(z), w: 0.3, d: 0.3, h: r2(h), color: '#8a909c' });
const person = (name, x, y, z, color = '#7a6a5a') => O('person', { name, x: r2(x), y: r2(y), z: r2(z), color });

// ================================================================= Bühnen
function kleinkunst(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = Math.min(p.stageDepth, Dp * 0.4), sh = p.stageHeight;
  const o = [];
  o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: Wd, d: r2(sd), h: sh, color: '#1d1b1a' }));
  o.push(O('box', { name: 'Vorhang hinten', x: 0, y: sh, z: 0.12, w: r2(Wd - 0.4), d: 0.12, h: r2(Ht - sh - 0.25), color: '#3a1416' }));
  for (const sx of [-1, 1]) o.push(O('box', { name: `Seitenvorhang ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (Wd / 2 - 0.35)), y: sh, z: r2(sd * 0.55), w: 0.12, d: 1.2, h: r2(Ht - sh - 0.25), color: '#151417' }));
  o.push(O('box', { name: 'Barhocker', x: 0.5, y: sh, z: r2(sd * 0.55), w: 0.4, d: 0.4, h: 0.75, color: '#2b2b30' }));
  o.push(person('Künstler', -0.3, sh, sd * 0.6));
  const back = (p.bar ? 1.8 : 0.8);
  if (p.tables) {
    const n = Math.max(2, Math.floor((Wd - 1.6) / 2.2)), z0 = sd + 1.6;
    for (let r = 0; r < p.rows; r++) {
      const z = z0 + r * 2.0; if (z + 0.8 > Dp - back) break;
      for (let i = 0; i < n; i++) {
        const x = -Wd / 2 + 0.8 + (i + 0.5) * ((Wd - 1.6) / n);
        o.push(O('table', { name: `Bistrotisch ${r + 1}.${i + 1}`, x: r2(x), z: r2(z), w: 0.7, d: 0.7, h: 0.75, color: '#4a3424' }));
        o.push(O('pew', { name: `Stühle ${r + 1}.${i + 1}`, x: r2(x), z: r2(z + 0.65), w: 1.1, d: 0.45, h: 0.9, color: '#3b3f4a' }));
      }
    }
  } else seatRows(o, { name: 'Stuhlreihe', bl: [{ x: 0, w: Wd - 2.4 }], z0: sd + 1.6, z1: Dp - back, count: p.rows, color: '#3b3f4a' });
  if (p.bar) o.push(O('table', { name: 'Theke', x: r2(Wd / 2 - Math.min(4, Wd * 0.4) / 2 - 0.3), z: r2(Dp - 0.5), w: r2(Math.min(4, Wd * 0.4)), d: 0.7, h: 1.1, color: '#4a3424' }));
  o.push(O('table', { name: 'Technikpult', x: r2(-Wd / 2 + 1.1), z: r2(Dp - 0.6), w: 1.6, d: 0.8, h: 0.9, color: '#26262c' }));
  // Lichtstangen unter der Decke: über der Bühne und davor (Frontlicht)
  o.push(truss('Lichtstange Bühne', 0, Ht - 0.35, sd * 0.45, Wd - 1));
  o.push(truss('Lichtstange vorn', 0, Ht - 0.35, Math.min(sd + 2.5, Dp - 1), Wd - 1));
  return shell('kleinkunst', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#24232a', floorColor: '#2e2a25', ceilingColor: '#151418', objects: o,
    camera: cam(Dp * 0.85, Math.min(1.6, Ht / 3), sd * 0.9, 0.1) });
}

function theater(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = Math.min(p.stageDepth, Dp * 0.4), sh = p.stageHeight;
  const pw = Math.min(p.portalWidth, Wd - 2), ph = Math.min(p.portalHeight, Ht - sh - 1.5);
  const o = [];
  o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: Wd, d: r2(sd), h: sh, color: '#2a2622' }));
  o.push(O('podium', { name: 'Vorbühne', x: 0, z: r2(sd + 0.75), w: r2(pw + 1), d: 1.5, h: sh, color: '#2a2622' }));
  o.push(O('box', { name: 'Rundhorizont', x: 0, y: sh, z: 0.4, w: r2(Wd - 2), d: 0.1, h: r2(Ht - sh - 1), color: '#cfd3d8' }));
  // Portal: Wandstücke links und rechts, Blende oben (Licht von der Saalseite fällt nur durch die Öffnung)
  const pwW = (Wd - pw) / 2;
  for (const sx of [-1, 1]) o.push(O('box', { name: `Portal ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (pw / 2 + pwW / 2)), y: 0, z: r2(sd), w: r2(pwW), d: 0.6, h: Ht, color: '#5c2024' }));
  o.push(O('box', { name: 'Portalblende', x: 0, y: r2(sh + ph), z: r2(sd), w: r2(pw), d: 0.6, h: r2(Ht - sh - ph), color: '#5c2024' }));
  for (const [i, k] of [[1, 0.33], [2, 0.66]]) o.push(O('box', { name: `Soffitte ${i}`, x: 0, y: r2(sh + ph - 0.4), z: r2(sd * k + 0.4), w: r2(pw + 2), d: 0.1, h: 1.6, color: '#121214' }));
  o.push(person('Schauspieler', 0, sh, sd * 0.7));
  // Parkett mit Seitengängen; Rang hinten (Brüstung, eigene Reihen, Stützen)
  const bd = p.balcony ? Math.min(p.balconyDepth, (Dp - sd) * 0.4) : 0, by = 3.6;
  seatRows(o, { name: 'Parkett Reihe', bl: [{ x: 0, w: Wd - 2.8 }], z0: sd + 3.2, z1: Dp - 0.6, count: p.rows, color: '#7a1f24', d: 0.6 });
  if (bd > 0) {
    o.push(O('podium', { name: 'Rang', x: 0, y: by, z: r2(Dp - bd / 2), w: Wd, d: r2(bd), h: 0.4, color: '#4a2a22' }));
    o.push(O('box', { name: 'Rangbrüstung', x: 0, y: by + 0.4, z: r2(Dp - bd + 0.1), w: Wd, d: 0.2, h: 0.9, color: '#8a6a3a' }));
    seatRows(o, { name: 'Rang Reihe', bl: [{ x: 0, w: Wd - 3 }], z0: Dp - bd + 0.9, z1: Dp - 0.2, count: 8, color: '#7a1f24', d: 0.6, y: by + 0.4 });
    for (const sx of [-1, 1]) o.push(O('pillar', { name: `Rangstütze ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * Wd / 3), z: r2(Dp - bd + 0.4), w: 0.35, d: 0.35, h: by, color: '#8a6a3a' }));
  }
  o.push(truss('Beleuchterbrücke', 0, Ht - 1.2, Math.min(sd + 6, Dp - bd - 1), Wd - 2));
  o.push(truss('Oberlicht 1', 0, sh + ph + 1.2, sd * 0.66, pw + 1));
  o.push(truss('Oberlicht 2', 0, sh + ph + 1.2, sd * 0.33, pw + 1));
  return shell('theater', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#5a2a2c', floorColor: '#3a2a24', ceilingColor: '#2a2024', objects: o,
    camera: cam(Math.max(8, Dp - bd - 1.5 - sd * 0.6), 3, sd * 0.6, 0.1) });   // vor dem Rang (die Brüstung verdeckt sonst die Bühne)
}

function band(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = Math.min(p.stageDepth, Dp * 0.5), sh = p.stageHeight;
  const sw = Math.min(p.stageWidth, Wd), th = Math.min(p.trussHeight, Ht - 0.5);
  const o = [];
  o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: r2(sw), d: r2(sd), h: sh, color: '#18181a' }));
  o.push(O('box', { name: 'Bühnenrückwand', x: 0, y: sh, z: 0.15, w: r2(sw), d: 0.1, h: r2(Math.min(Ht - sh - 0.3, th - sh + 0.8)), color: '#111113' }));
  if (p.riser) {
    o.push(O('podium', { name: 'Drum-Riser', x: 0, y: sh, z: r2(Math.max(1.4, sd * 0.35)), w: 3, d: 2.4, h: 0.4, color: '#2a2a2e' }));
    o.push(O('box', { name: 'Schlagzeug', x: 0, y: r2(sh + 0.4), z: r2(Math.max(1.4, sd * 0.35)), w: 1.6, d: 1.2, h: 1.0, color: '#3a3a44' }));
  } else o.push(O('box', { name: 'Schlagzeug', x: 0, y: sh, z: r2(Math.max(1.4, sd * 0.35)), w: 1.6, d: 1.2, h: 1.0, color: '#3a3a44' }));
  for (const sx of [-1, 1]) o.push(O('speaker', { name: `Gitarrenverstärker ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * sw * 0.3), y: sh, z: 0.8, w: 0.8, d: 0.4, h: 1.2 }));
  o.push(O('piano', { name: 'Keyboard', x: r2(sw * 0.32), y: sh, z: r2(sd * 0.55), w: 1.4, d: 0.5, h: 0.95 }));
  for (const [n, x, z] of [['Sänger', 0, sd * 0.78], ['Gitarre', -sw * 0.28, sd * 0.6], ['Bass', sw * 0.12, sd * 0.5]]) o.push(person(n, x, sh, z));
  for (const sx of [-1, 1]) o.push(O('speaker', { name: `Monitor ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * 1.2), y: sh, z: r2(sd - 0.4), w: 0.7, d: 0.5, h: 0.4 }));
  // PA neben der Bühne (oder am Bühnenrand, wenn die Bühne so breit wie der Raum ist)
  const pax = sw + 2.6 <= Wd ? sw / 2 + 0.8 : sw / 2 - 0.6, pay = sw + 2.6 <= Wd ? 0 : sh;
  for (const sx of [-1, 1]) o.push(O('speaker', { name: `PA ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * pax), y: pay, z: r2(sd - 0.6), w: 1.0, d: 0.8, h: 2.6 }));
  // Traversen: vorn, Mitte (ab 6 m Tiefe), hinten – mit Stützen am Bühnenrand
  if (p.truss) {
    const lx = sw + 1.2 <= Wd ? sw / 2 + 0.35 : sw / 2 - 0.35, ly = sw + 1.2 <= Wd ? 0 : sh;
    const zs = [['vorn', sd - 0.6], ...(sd >= 6 ? [['Mitte', sd * 0.5]] : []), ['hinten', 1.2]];
    for (const [n, z] of zs) o.push(truss(`Traverse ${n}`, 0, th, z, 2 * lx + 0.3));
    for (const [n, z] of [['vorn', sd - 0.6], ['hinten', 1.2]]) for (const sx of [-1, 1]) o.push(leg(`Stütze ${n} ${sx < 0 ? 'links' : 'rechts'}`, sx * lx, ly, z, th + 0.3 - ly));
  } else for (const [n, z] of [['vorn', sd - 0.6], ['hinten', 1.2]]) o.push(truss(`Lichtstange ${n}`, 0, Ht - 0.4, z, sw));
  if (p.towers) for (const sx of [-1, 1]) o.push(leg(`Seitenturm ${sx < 0 ? 'links' : 'rechts'}`, sx * (sw / 2 - 0.4), sh, sd - 1.8, 2.6));
  o.push(O('box', { name: 'Absperrgitter', x: 0, z: r2(Math.min(sd + 1.3, Dp - 1)), w: r2(Math.min(sw, Wd - 1)), d: 0.1, h: 1.1, color: '#8a8a90' }));
  o.push(O('table', { name: 'FOH-Platz', x: 0, z: r2(sd + (Dp - sd) * 0.7), w: 2.4, d: 1.0, h: 1.0, color: '#26262c' }));
  o.push(O('table', { name: 'Theke', x: r2(-Wd / 2 + 2.4), z: r2(Dp - 0.5), w: 4, d: 0.7, h: 1.1, color: '#3a2a20' }));
  return shell('band', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#1c1c22', floorColor: '#222226', ceilingColor: '#111114', objects: o,
    camera: cam(Dp * 0.75, Math.min(2.6, Ht / 3), sd * 0.6, 0.1) });
}

// ================================================================= Säle
function gemeindesaal(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = p.stage ? Math.min(p.stageDepth, Dp * 0.35) : 0, sh = p.stageHeight;
  const o = [];
  const sw = Math.min(10, Wd - 2);
  if (p.stage) {
    o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: r2(sw), d: r2(sd), h: sh, color: '#5a4636' }));
    o.push(O('box', { name: 'Bühnenrückwand', x: 0, y: sh, z: 0.1, w: r2(sw), d: 0.1, h: r2(Ht - sh - 0.2), color: '#1e2a4a' }));
    for (const sx of [-1, 1]) o.push(O('box', { name: `Bühnenvorhang ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (sw / 2 - 0.35)), y: sh, z: r2(sd - 0.3), w: 0.7, d: 0.3, h: r2(Ht - sh - 0.2), color: '#7a1c22' }));
    o.push(O('lectern', { name: 'Rednerpult', x: r2(sw / 2 - 1.4), y: sh, z: r2(sd - 1), color: '#8a6e4c' }));
  } else o.push(O('lectern', { name: 'Rednerpult', x: 0, z: 1.5, color: '#8a6e4c' }));
  const z0 = (p.stage ? sd : 1) + 2, z1 = Dp - 1.2;
  const bl = blocks(-Wd / 2 + 0.8, Wd / 2 - 0.8, [1.4]);
  if (p.tables) {
    for (let r = 0; r < p.rows; r++) {
      const z = z0 + r * 2.4; if (z + 0.4 > z1) break;
      bl.forEach((b, i) => {
        o.push(O('table', { name: `Tischreihe ${i + 1}.${r + 1}`, x: r2(b.x), z: r2(z), w: r2(b.w), d: 0.8, h: 0.75, color: '#b8a080' }));
        o.push(O('pew', { name: `Stühle ${i + 1}.${r + 1} vorn`, x: r2(b.x), z: r2(z - 0.65), w: r2(b.w), d: 0.45, h: 0.9, color: '#5a6a8a' }));
        o.push(O('pew', { name: `Stühle ${i + 1}.${r + 1} hinten`, x: r2(b.x), z: r2(z + 0.65), w: r2(b.w), d: 0.45, h: 0.9, color: '#5a6a8a' }));
      });
    }
  } else seatRows(o, { name: 'Stuhlreihe', bl, z0, z1, count: p.rows, color: '#5a6a8a' });
  o.push(O('box', { name: 'Durchreiche Küche', x: r2(Wd / 4), y: 0.9, z: r2(Dp - 0.06), w: 2.4, d: 0.1, h: 1.0, color: '#a89880' }));
  o.push(O('table', { name: 'Kaffeetheke', x: r2(Wd / 4), z: r2(Dp - 0.6), w: 2.4, d: 0.7, h: 0.9, color: '#8a7058' }));
  sideWindows(o, Wd, { z0: 1, z1: Dp - 1, y: 1.0, h: Math.min(1.8, Ht - 1.6) });
  o.push(truss('Lichtschiene vorn', 0, Ht - 0.35, Math.min((p.stage ? sd : 1) + 2.5, Dp - 1), Math.min(10, Wd - 2)));
  return shell('gemeindesaal', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#d9d4c8', floorColor: '#8a6e4c', ceilingColor: '#eeeae2', objects: o,
    camera: cam(Dp * 0.8, Math.min(1.8, Ht / 3), Dp * 0.3, 0.14) });
}

function aula(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = p.stage ? Math.min(p.stageDepth, Dp * 0.3) : 0, sh = p.stageHeight;
  const sw = Math.min(12, Wd * 0.55), th = Math.min(5.5, Ht - 0.8);
  const o = [];
  if (p.court) {   // Spielfeld-Linien (sehr flach)
    const cw = Wd - 3, cd = Dp - 3, cz = Dp / 2, line = (name, x, z, w, d) => o.push(O('box', { name, x: r2(x), z: r2(z), w: r2(w), d: r2(d), h: 0.01, color: '#e8e8e0' }));
    line('Linie vorn', 0, cz - cd / 2, cw, 0.06); line('Linie hinten', 0, cz + cd / 2, cw, 0.06);
    line('Linie links', -cw / 2, cz, 0.06, cd); line('Linie rechts', cw / 2, cz, 0.06, cd); line('Mittellinie', 0, cz, cw, 0.06);
  }
  for (let i = 0; i < 4; i++) o.push(O('box', { name: `Sprossenwand ${i + 1}`, x: r2(-Wd / 2 + 0.1), z: r2(Dp * 0.35 + i * 1.1), w: 0.15, d: 1.0, h: 2.6, color: '#b08a50' }));
  // Fensterband oben an der rechten Seite
  o.push(O('box', { name: 'Fensterband', x: r2(Wd / 2 - 0.04), y: r2(Ht - 2.6), z: r2(Dp / 2), w: 0.08, d: r2(Dp - 4), h: 1.6, color: '#2a3448' }));
  if (p.stage) {
    o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2 + 0.5), w: r2(sw), d: r2(sd), h: sh, color: '#202024' }));
    o.push(O('box', { name: 'Bühnenrückwand', x: 0, y: sh, z: 0.6, w: r2(sw), d: 0.1, h: r2(th - sh + 0.5), color: '#121214' }));
    o.push(truss('Traverse vorn', 0, th, sd + 0.2, sw + 1));
    o.push(truss('Traverse hinten', 0, th, 1.2, sw + 1));
    for (const z of [sd + 0.2, 1.2]) for (const sx of [-1, 1]) o.push(leg(`Stütze ${z > 2 ? 'vorn' : 'hinten'} ${sx < 0 ? 'links' : 'rechts'}`, sx * (sw / 2 + 0.5), 0, z, th + 0.3));
    o.push(O('lectern', { name: 'Rednerpult', x: r2(sw / 2 - 1.2), y: sh, z: r2(sd - 0.4), color: '#8a6e4c' }));
  }
  const z0 = (p.stage ? sd + 0.5 : 1) + 3, gx = p.gallery ? 4.4 : 0;
  seatRows(o, { name: 'Stuhlreihe', bl: blocks(-Wd / 2 + 1.5, Wd / 2 - 1.5 - gx, [2]), z0, z1: Dp - 1.5, count: p.rows, color: '#3a5a8a' });
  if (p.gallery) {
    o.push(O('podium', { name: 'Tribüne', x: r2(Wd / 2 - 2), y: 0, z: r2(Dp / 2 + 2), w: 4, d: r2(Dp * 0.55), h: 0.9, color: '#6a6a70' }));
    seatRows(o, { name: 'Tribüne Reihe', bl: [{ x: Wd / 2 - 2, w: 0.6 }], z0: Dp / 2 + 2 - Dp * 0.25, z1: Dp / 2 + 2 + Dp * 0.27, count: 1, color: '#3a5a8a', y: 0.9, d: Dp * 0.5 });
  }
  o.push(O('table', { name: 'Technikpult', x: 0, z: r2(Dp - 0.8), w: 2, d: 0.8, h: 0.9, color: '#26262c' }));
  return shell('aula', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#c8c4b8', floorColor: '#b8884e', ceilingColor: '#d8d8d4', objects: o,
    camera: cam(Dp * 0.75, Math.min(2.5, Ht / 3), Dp * 0.3, 0.14) });
}

function festsaal(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = p.stage ? Math.min(p.stageDepth, Dp * 0.25) : 0;
  const o = [];
  if (p.stage) {
    o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: r2(Math.min(7, Wd - 4)), d: r2(sd), h: 0.4, color: '#3a2a22' }));
    o.push(O('box', { name: 'Bühnenrückwand', x: 0, y: 0.4, z: 0.1, w: r2(Math.min(7, Wd - 4)), d: 0.1, h: r2(Ht - 0.6), color: '#3a1a2a' }));
    o.push(person('Redner', 0, 0.4, sd * 0.6));
  }
  const df = p.danceFloor ? 5 : 0;
  if (df) o.push(O('box', { name: 'Tanzfläche', x: 0, z: r2(sd + 0.4 + df / 2), w: r2(Math.min(9, Wd - 4)), d: df, h: 0.02, color: '#26262c' }));
  // runde Tische im Raster (Tischdecken weiß), Buffet an der linken Wand, Kronleuchter
  const z0 = sd + (df ? df + 2 : 1.5) + 0.9, z1 = Dp - 1.6, x0 = -Wd / 2 + 2.2, x1 = Wd / 2 - 2.2;
  const rows = Math.max(1, Math.min(p.tableRows, Math.floor((z1 - z0) / 2.6) + 1)), cols = Math.max(1, Math.min(p.tableCols, Math.floor((x1 - x0) / 2.6) + 1));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = cols > 1 ? x0 + (c * (x1 - x0)) / (cols - 1) : 0, z = rows > 1 ? z0 + (r * (z1 - z0)) / (rows - 1) : (z0 + z1) / 2;
    o.push(O('roundTable', { name: `Tisch ${r * cols + c + 1}`, x: r2(x), z: r2(z) }));
  }
  for (let i = 0; i < 3; i++) o.push(O('table', { name: `Buffet ${i + 1}`, x: r2(-Wd / 2 + 0.6), z: r2(Dp * 0.4 + i * 1.7), w: 0.8, d: 1.6, h: 0.9, color: '#efe8da' }));
  for (let i = 0; i < 3; i++) o.push(O('cylinder', { name: `Kronleuchter ${i + 1}`, x: 0, y: r2(Ht - 1.3), z: r2(Dp * (0.3 + i * 0.25)), w: 1.1, d: 1.1, h: 0.9, color: '#d9c88c' }));
  sideWindows(o, Wd, { z0: 1.5, z1: Dp - 1, y: 0.6, h: Math.min(3, Ht - 1.4), len: 1.3, color: '#1a2030', name: 'Fenster' });
  return shell('festsaal', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#e3d6bf', floorColor: '#5a3a28', ceilingColor: '#efe8da', objects: o,
    camera: cam(Dp * 0.7, Math.min(1.8, Ht / 3), Dp * 0.4, 0.1) });
}

// ================================================================= Kirchen
function freikirche(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, sd = Math.min(p.stageDepth, Dp * 0.35), sh = p.stageHeight;
  const sw = Math.min(Wd - 2, 14), th = Math.min(p.trussHeight, Ht - 0.5);
  const o = [];
  o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: r2(sw), d: r2(sd), h: sh, color: '#1e1e22' }));
  o.push(O('podium', { name: 'Bühnenstufe', x: 0, z: r2(sd + 0.4), w: r2(sw * 0.5), d: 0.8, h: r2(sh / 2), color: '#1e1e22' }));
  if (p.screen) {
    const sWid = Math.min(p.screenWidth, sw - 1), sH = sWid * 9 / 16, y = clamp(Ht - 0.4 - sH, sh + 1.2, Math.max(sh + 1.2, Ht - sH - 0.3));
    o.push(O('screen', { name: 'Leinwand', x: 0, y: r2(y), z: 0.12, w: r2(sWid), d: 0.1, h: r2(Math.min(sH, Ht - y - 0.1)) }));
  }
  o.push(O('podium', { name: 'Drum-Riser', x: r2(sw * 0.25), y: sh, z: 1.6, w: 2.4, d: 2, h: 0.3, color: '#2a2a2e' }));
  o.push(O('box', { name: 'Schlagzeug', x: r2(sw * 0.25), y: r2(sh + 0.3), z: 1.6, w: 1.5, d: 1.1, h: 0.95, color: '#3a3a44' }));
  o.push(O('piano', { name: 'Keyboard', x: r2(-sw * 0.3), y: sh, z: 2.0, w: 1.4, d: 0.5, h: 0.95 }));
  o.push(person('Lobpreisleiter', 0, sh, sd * 0.65));
  o.push(O('lectern', { name: 'Rednerpult', x: -1.6, y: sh, z: r2(sd - 0.8), w: 0.6, d: 0.5, h: 1.15, color: '#cfd6de' }));
  seatRows(o, { name: 'Stuhlreihe', bl: blocks(-Wd / 2 + 0.8, Wd / 2 - 0.8, [1.4, 1.4]), z0: sd + 2.2, z1: Dp - 3.2, count: p.rows, color: '#4a4a58' });
  o.push(O('table', { name: 'Technikpult', x: 0, z: r2(Dp - 2), w: 3, d: 1.2, h: 0.95, color: '#26262c' }));
  if (p.truss) {
    o.push(truss('Traverse vorn', 0, th, Math.min(sd + 1.0, Dp - 4), sw));
    o.push(truss('Traverse hinten', 0, th, 1.4, sw));
  } else for (const [n, z] of [['vorn', sd + 1], ['hinten', 1.4]]) o.push(truss(`Lichtschiene ${n}`, 0, Ht - 0.3, z, sw));
  return shell('freikirche', p, { width: Wd, depth: Dp, height: Ht, wallColor: '#2c2c32', floorColor: '#3a3634', ceilingColor: '#1c1c20', objects: o,
    camera: cam(Dp * 0.8, Math.min(2.2, Ht / 3), sd * 0.9, 0.1) });
}

function kapelle(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, E = Math.min(p.eaves, Ht - 0.5);
  const ad = p.apse ? Math.min(p.apseDepth, Dp * 0.25) : 0, aw = Wd * 0.55;
  const o = [];
  if (ad > 0) for (const sx of [-1, 1]) {
    const w = Wd / 2 - aw / 2;
    o.push(O('box', { name: `Wand neben der Apsis ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (aw / 2 + w / 2)), y: 0, z: r2(ad / 2), w: r2(w), d: r2(ad), h: r2(E), color: '#e6e0d2' }));
  }
  const sz = ad + 1.6;   // Ende des Altarraums
  o.push(O('podium', { name: 'Altarstufe', x: 0, z: r2(sz / 2), w: r2(ad > 0 ? Math.min(aw + 2, Wd - 0.6) : Wd - 0.6), d: r2(sz), h: 0.2, color: '#9a8c7a' }));
  o.push(O('altar', { name: 'Altar', x: 0, y: 0.2, z: r2(ad > 0 ? ad + 0.2 : 1.0), w: 1.6, d: 0.8, h: 1.0, color: '#e8e4da' }));
  o.push(O('box', { name: 'Kreuz', x: 0, y: 2.1, z: 0.08, w: 0.1, d: 0.1, h: 1.4, color: '#3a2a1c' }));
  o.push(O('box', { name: 'Kreuz (Balken)', x: 0, y: 3.0, z: 0.08, w: 0.8, d: 0.1, h: 0.1, color: '#3a2a1c' }));
  for (const sx of [-1, 1]) o.push(O('box', { name: `Kerzenständer ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * 1.2), y: 0.2, z: r2(ad > 0 ? ad + 0.2 : 1.0), w: 0.15, d: 0.15, h: 1.2, color: '#c8a858' }));
  o.push(O('lectern', { name: 'Ambo', x: r2(Wd * 0.3), y: 0.2, z: r2(sz - 0.5), w: 0.6, d: 0.5, h: 1.15, color: '#8a6a48' }));
  o.push(O('piano', { name: 'Harmonium', x: r2(-Wd / 2 + 0.9), z: r2(sz + 0.6), w: 1.2, d: 0.6, h: 1.1, color: '#4a3020' }));
  const gd = p.gallery ? 2.5 : 0;
  seatRows(o, { name: 'Bank', bl: blocks(-Wd / 2 + 0.4, Wd / 2 - 0.4, [1.2]), z0: sz + 1.4, z1: Dp - 0.8 - gd * 0.4, count: p.rows, color: '#6b4630', gap: 0.95, d: 0.5 });
  if (gd) o.push(O('podium', { name: 'Empore', x: 0, y: r2(Math.min(2.6, E - 1.2)), z: r2(Dp - gd / 2), w: Wd, d: gd, h: 0.3, color: '#5a4030' }));
  sideWindows(o, Wd, { z0: sz, z1: Dp - 0.5, y: 1.4, h: Math.max(1, Math.min(2.4, E - 2)), len: 0.9, color: '#3a3460', name: 'Buntglasfenster' });
  return shell('kapelle', p, { width: Wd, depth: Dp, height: Ht, roof: 'gable', eaves: E, wallColor: '#e6e0d2', floorColor: '#7a6a5a', ceilingColor: '#5a3c24', objects: o,
    camera: cam(Dp * 0.85, Math.min(2, Ht / 3), Dp * 0.35, 0.12) });
}

function dom(p) {
  const nave = p.naveWidth, aw = p.aisles ? p.aisleWidth : 0, arm = p.transept ? p.transeptArm : 0;
  const Wd = nave + 2 * aw + 2 * arm, Dp = p.depth, Ht = p.height;
  const cd = Math.min(p.choirDepth, Dp * 0.3), td = p.transept ? Math.min(p.transeptDepth, Dp * 0.3) : 0, nz = cd + td;   // Chor, Querschiff, Langhaus ab nz
  const o = [], wall = '#d6cebe', hw = Wd / 2;
  // Mauerblöcke außerhalb des Kreuz-Grundrisses: neben dem Chor (alles außer dem Mittelschiff) und neben dem Langhaus (außerhalb der Seitenschiffe)
  if (hw - nave / 2 > 0.05) for (const sx of [-1, 1]) { const w = hw - nave / 2; o.push(O('box', { name: `Chorwand ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (nave / 2 + w / 2)), z: r2(cd / 2), w: r2(w), d: r2(cd), h: Ht, color: wall })); }
  if (arm > 0) for (const sx of [-1, 1]) o.push(O('box', { name: `Außenwand Langhaus ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (hw - arm / 2)), z: r2((nz + Dp) / 2), w: r2(arm), d: r2(Dp - nz), h: Ht, color: wall }));
  // Chor: Stufen, Hochaltar, Chorgestühl
  for (let k = 0; k < 3; k++) o.push(O('podium', { name: `Chorstufe ${k + 1}`, x: 0, y: r2(k * 0.18), z: r2((cd - k * 0.8) / 2), w: r2(nave - 0.6), d: r2(cd - k * 0.8), h: 0.18, color: k % 2 ? '#8c8678' : '#9a9486' }));
  o.push(O('altar', { name: 'Hochaltar', x: 0, y: 0.54, z: 2.2, w: 3, d: 1.2, h: 1.1, color: '#e6e1d4' }));
  o.push(O('box', { name: 'Altarbild', x: 0, y: 1.9, z: 0.15, w: 3.2, d: 0.2, h: 4.5, color: '#4a3420' }));
  for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) o.push(O('pew', { name: `Chorgestühl ${sx < 0 ? 'links' : 'rechts'} ${i + 1}`, x: r2(sx * (nave / 2 - 0.8 - i * 0.9)), y: 0.54, z: r2(cd * 0.6), w: 0.6, d: r2(cd * 0.45), h: 1.2, color: '#5a3a24' }));
  // Vierung: Altarinsel mit Volksaltar und Ambo
  const cz = p.transept ? cd + td / 2 : cd + 3;
  o.push(O('podium', { name: 'Altarinsel', x: 0, z: r2(cz), w: r2(Math.min(8, nave - 1)), d: r2(Math.min(6, (p.transept ? td : 4) - 0.6)), h: 0.36, color: '#a59f90' }));
  o.push(O('altar', { name: 'Volksaltar', x: 0, y: 0.36, z: r2(cz - 0.4), w: 2.2, d: 1.0, h: 1.0, color: '#ece8de' }));
  o.push(O('lectern', { name: 'Ambo', x: r2(Math.min(3, nave / 2 - 1.5)), y: 0.36, z: r2(cz + 1.2), color: '#c9bfa8' }));
  // Pfeiler: Vierung (kräftig) und Reihen zwischen Mittel- und Seitenschiff
  const px = p.aisles ? nave / 2 : nave / 2 - 0.6;
  if (p.transept) for (const z of [cd, nz]) for (const sx of [-1, 1]) o.push(O('pillar', { name: `Vierungspfeiler ${sx < 0 ? 'L' : 'R'}${z === cd ? 1 : 2}`, x: r2(sx * px), z: r2(z), w: 1.4, d: 1.4, h: Ht, color: '#a8a294' }));
  const pz0 = nz + 5, pz1 = Dp - 4, n = Math.max(0, Math.round(p.pillarsPerSide));
  for (let i = 0; i < n; i++) for (const sx of [-1, 1]) {
    const z = n > 1 ? pz0 + (i * (pz1 - pz0)) / (n - 1) : (pz0 + pz1) / 2;
    o.push(O('pillar', { name: `Pfeiler ${sx < 0 ? 'L' : 'R'}${i + 1}`, x: r2(sx * px), z: r2(z), w: 1.0, d: 1.0, h: Ht, color: '#b0aa9c' }));
  }
  o.push(O('box', { name: 'Kanzel', x: r2(-px + 0.9), y: 2.6, z: r2(pz0), w: 1.0, d: 1.0, h: 1.2, color: '#6a4a30' }));
  // Bänke im Mittelschiff (Mittelgang), Orgelempore hinten
  const gal = Math.min(5, (Dp - nz) * 0.2);
  seatRows(o, { name: 'Bank', bl: blocks(-nave / 2 + 0.7, nave / 2 - 0.7, [2.4]), z0: nz + 2.5, z1: Dp - gal - 0.6, gap: 1.0, count: p.rows, color: '#5a3c28', d: 0.55 });
  o.push(O('podium', { name: 'Orgelempore', x: 0, y: 6, z: r2(Dp - gal / 2), w: r2(nave + 2 * aw), d: r2(gal), h: 0.5, color: '#6a5a48' }));
  o.push(O('box', { name: 'Orgel', x: 0, y: 6.5, z: r2(Dp - 1.2), w: r2(Math.min(9, nave - 1)), d: 1.6, h: r2(Math.min(8, Ht - 7)), color: '#7a5634' }));
  return shell('dom', p, { width: r2(Wd), depth: Dp, height: Ht, wallColor: wall, floorColor: '#8a8478', ceilingColor: '#bdb3a0', objects: o,
    camera: cam(Dp * 0.45, Math.min(5, Ht / 3.5), Dp * 0.35, 0.12) });
}

// ================================================================= Außen
const NIGHT = { sky: '#0c1430', horizon: '#33365a' };
function openair(p) {
  const { width: Wd, depth: Dp } = p, sd = Math.min(p.stageDepth, Dp * 0.35), sh = p.stageHeight;
  const sw = Math.min(p.stageWidth, Wd - 6), th = p.trussHeight, Ht = th + 3;
  const o = [];
  o.push(O('podium', { name: 'Bühne', x: 0, z: r2(sd / 2), w: r2(sw), d: r2(sd), h: sh, color: '#1e1e22' }));
  o.push(O('box', { name: 'Bühnenrückwand', x: 0, y: sh, z: 0.2, w: r2(sw), d: 0.1, h: r2(th - sh + 0.6), color: '#101012' }));
  for (const sx of [-1, 1]) o.push(O('box', { name: `Seitenblende ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (sw / 2 - 0.05)), y: sh, z: r2(sd * 0.35), w: 0.1, d: r2(sd * 0.6), h: r2(th - sh), color: '#101012' }));
  o.push(O('podium', { name: 'Drum-Riser', x: 0, y: sh, z: r2(sd * 0.35), w: 3.5, d: 2.5, h: 0.5, color: '#2a2a2e' }));
  for (const [n, x, z] of [['Sänger', 0, sd * 0.8], ['Gitarre', -sw * 0.25, sd * 0.62], ['Bass', sw * 0.25, sd * 0.62]]) o.push(person(n, x, sh, z));
  // Traversen-Gerüst: vier Türme, drei Traversen; mit Dach darüber
  const lx = sw / 2 + 0.4;
  for (const z of [0.6, sd - 0.2]) for (const sx of [-1, 1]) o.push(leg(`Turm ${z < 1 ? 'hinten' : 'vorn'} ${sx < 0 ? 'links' : 'rechts'}`, sx * lx, 0, z, th + 1));
  for (const [n, z] of [['vorn', sd - 0.5], ['Mitte', sd * 0.5], ['hinten', 1.5]]) o.push(truss(`Traverse ${n}`, 0, th, z, 2 * lx + 0.3));
  if (p.roof) o.push(O('box', { name: 'Bühnendach', x: 0, y: r2(th + 1), z: r2((sd + 0.6) / 2), w: r2(sw + 1.6), d: r2(sd + 0.6), h: 0.25, color: '#26262c' }));
  if (p.wings) for (const sx of [-1, 1]) {
    o.push(leg(`PA-Turm ${sx < 0 ? 'links' : 'rechts'}`, sx * (sw / 2 + 2), 0, sd - 1, th));
    o.push(O('speaker', { name: `PA ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (sw / 2 + 2)), y: r2(th - 5.5), z: r2(sd - 0.6), w: 1.2, d: 0.9, h: 5 }));
    o.push(O('speaker', { name: `Subwoofer ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (sw / 2 + 2)), y: 0, z: r2(sd + 0.4), w: 1.6, d: 1.0, h: 1.2 }));
  }
  o.push(O('box', { name: 'Absperrung', x: 0, z: r2(sd + 1.6), w: r2(Math.min(sw + 4, Wd - 1)), d: 0.2, h: 1.2, color: '#9a9aa0' }));
  if (p.foh) {
    const fz = sd + (Dp - sd) * 0.5;
    o.push(O('podium', { name: 'FOH-Turm', x: 0, z: r2(fz), w: 4, d: 4, h: 1.2, color: '#3a3a40' }));
    o.push(O('table', { name: 'Mischpult', x: 0, y: 1.2, z: r2(fz + 0.6), w: 2.6, d: 1.0, h: 0.9, color: '#26262c' }));
    o.push(O('box', { name: 'FOH-Dach', x: 0, y: 4.2, z: r2(fz), w: 4.4, d: 4.4, h: 0.2, color: '#2a2a30' }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(leg(`FOH-Stütze ${sx < 0 ? 'L' : 'R'}${sz < 0 ? 1 : 2}`, sx * 1.9, 1.2, fz + sz * 1.9, 3));
  }
  for (const sx of [-1, 1]) o.push(O('box', { name: `Imbissstand ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (Wd / 2 - 2.5)), z: r2(Dp - 2.5), w: 3.5, d: 2.5, h: 2.6, color: '#6a4a2a' }));
  for (const sx of [-1, 1]) o.push(O('tree', { name: `Baum ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (Wd / 2 - 1.8)), z: r2(Dp * 0.45), w: 3.2, d: 3.2, h: 7, color: '#2c4a26' }));
  return shell('openair', p, { width: Wd, depth: Dp, height: Ht, walls: { front: false, back: false, left: false, right: false }, ceiling: false,
    outdoor: true, ...NIGHT, wallColor: '#3a3a40', floorColor: '#3e4a2c', groundColor: '#1f2a16', objects: o,
    camera: cam(Dp * 0.55, 4, sd * 0.8, 0.12) });
}

function hof(p) {
  const { width: Wd, depth: Dp } = p, fh = p.height, floors = Math.max(1, Math.round(p.floors));
  const o = [], stone = '#c2a982';
  o.push(O('box', { name: 'Sockel', x: 0, z: 0.15, w: Wd, d: 0.3, h: 1.0, color: '#9a8a70' }));
  const lvl = (fh - 1.6) / floors, nWin = Math.max(1, Math.floor((Wd - 4) / 3.2));
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < nWin; i++) {
      const x = -Wd / 2 + 2 + (i + 0.5) * ((Wd - 4) / nWin);
      if (f === 0 && Math.abs(x) < 1.8) continue;   // Portal
      o.push(O('box', { name: `Fenster ${f + 1}.${i + 1}`, x: r2(x), y: r2(1.2 + f * lvl + Math.max(0.2, (lvl - 2) / 2)), z: 0.06, w: 1.2, d: 0.12, h: r2(Math.min(2, lvl - 0.5)), color: '#2a3040' }));
    }
    if (f > 0) o.push(O('box', { name: `Gesims ${f}`, x: 0, y: r2(1.2 + f * lvl - 0.15), z: 0.15, w: Wd, d: 0.3, h: 0.15, color: '#d2bc96' }));
  }
  o.push(O('box', { name: 'Portal', x: 0, y: 0, z: 0.08, w: 2.4, d: 0.16, h: r2(Math.min(3.6, lvl + 1)), color: '#3a2a20' }));
  o.push(O('box', { name: 'Traufgesims', x: 0, y: r2(fh - 0.5), z: 0.3, w: Wd, d: 0.6, h: 0.4, color: '#d2bc96' }));
  if (p.sideBuildings) for (const sx of [-1, 1]) for (let i = 0; i < Math.floor((Dp - 4) / 4); i++) {
    o.push(O('box', { name: `Fenster Seite ${sx < 0 ? 'links' : 'rechts'} ${i + 1}`, x: r2(sx * (Wd / 2 - 0.06)), y: 1.6, z: r2(3 + i * 4), w: 0.12, d: 1.2, h: 1.9, color: '#2a3040' }));
  }
  if (p.stage) {
    o.push(O('podium', { name: 'Bühne', x: 0, z: r2(Math.min(5.5, Dp * 0.3)), w: r2(Math.min(8, Wd - 6)), d: 4, h: 0.8, color: '#2a2a2e' }));
    o.push(person('Sängerin', 0, 0.8, Math.min(5.5, Dp * 0.3)));
  }
  if (p.trees) for (const sx of [-1, 1]) for (const k of [0.45, 0.78]) o.push(O('tree', { name: `Baum ${sx < 0 ? 'links' : 'rechts'} ${k < 0.5 ? 1 : 2}`, x: r2(sx * (Wd / 2 - 3)), z: r2(Dp * k), w: 3.4, d: 3.4, h: 7.5, color: '#2c4a26' }));
  if (p.fountain) o.push(O('cylinder', { name: 'Brunnen', x: 0, z: r2(Dp * 0.68), w: 3.2, d: 3.2, h: 0.7, color: '#8a8478' }));
  for (const sx of [-1, 1]) o.push(O('pew', { name: `Parkbank ${sx < 0 ? 'links' : 'rechts'}`, x: r2(sx * (Wd / 2 - 1.5)), z: r2(Dp * 0.62), w: 0.6, d: 1.8, h: 0.8, color: '#5a4030' }));
  return shell('hof', p, { width: Wd, depth: Dp, height: r2(fh + 2), walls: { front: true, back: false, left: !!p.sideBuildings, right: !!p.sideBuildings }, ceiling: false,
    outdoor: true, ...NIGHT, wallColor: stone, floorColor: '#6a665e', groundColor: '#3a3833', objects: o,
    camera: cam(Math.max(Dp * 0.8, fh * 1.6), fh / 3, Dp * 0.25, 0.14) });
}

function garten(p) {
  const { width: Wd, depth: Dp, height: Ht } = p, E = Math.min(p.eaves, Ht - 0.8), g = p.garden;
  const o = [];
  // Zeltstangen an den Seiten (alle 3 m) und in der Giebelmitte
  const n = Math.max(1, Math.round(Dp / 3));
  for (let i = 0; i <= n; i++) for (const sx of [-1, 1]) o.push(O('pillar', { name: `Zeltstange ${sx < 0 ? 'L' : 'R'}${i + 1}`, x: r2(sx * (Wd / 2 - 0.08)), z: r2((i * Dp) / n), w: 0.1, d: 0.1, h: r2(E), color: '#d4d4d0' }));
  for (const z of [0.08, Dp - 0.08]) o.push(O('pillar', { name: `Firststange ${z < 1 ? 'vorn' : 'hinten'}`, x: 0, z: r2(z), w: 0.1, d: 0.1, h: r2(Ht), color: '#d4d4d0' }));
  o.push(O('podium', { name: 'Bühne', x: 0, z: 1.6, w: r2(Math.min(6, Wd * 0.5)), d: 3, h: 0.4, color: '#4a3a2a' }));
  o.push(person('Musiker', 0, 0.4, 1.8));
  // Biertischgarnituren: zwei Spalten (Mittelgang), Bänke beidseitig
  const bl = blocks(-Wd / 2 + 0.6, Wd / 2 - 0.6, [1.6]);
  for (let r = 0; r < p.tableRows; r++) {
    const z = 4.4 + r * 2.4; if (z + 0.8 > Dp - 0.6) break;
    bl.forEach((b, i) => {
      o.push(O('table', { name: `Biertisch ${i + 1}.${r + 1}`, x: r2(b.x), z: r2(z), w: r2(Math.min(b.w, 4.4)), d: 0.6, h: 0.76, color: '#a8865a' }));
      for (const dz of [-0.55, 0.55]) o.push(O('pew', { name: `Bierbank ${i + 1}.${r + 1}${dz < 0 ? 'a' : 'b'}`, x: r2(b.x), z: r2(z + dz), w: r2(Math.min(b.w, 4.4)), d: 0.28, h: 0.47, color: '#a8865a' }));
    });
  }
  o.push(O('table', { name: 'Ausschank', x: r2(-Wd / 2 + 1.1), z: 1.4, w: 1.6, d: 0.8, h: 1.0, color: '#6a4a2a' }));
  // Garten ringsum: Bäume und Hecke hinten
  const nt = Math.max(0, Math.round(p.trees));
  for (let i = 0; i < nt; i++) {
    const sx = i % 2 ? 1 : -1, k = Math.floor(i / 2), rows = Math.ceil(nt / 2);
    o.push(O('tree', { name: `Baum ${i + 1}`, x: r2(sx * (Wd / 2 + g * 0.55)), z: r2(-g * 0.3 + ((k + 0.5) * (Dp + g * 0.9)) / rows), w: r2(Math.min(4, g * 0.6)), d: r2(Math.min(4, g * 0.6)), h: 6.5, color: '#2c4a26' }));
  }
  o.push(O('box', { name: 'Hecke', x: 0, z: r2(-g + 0.6), w: r2(Wd + g * 1.6), d: 0.9, h: 1.6, color: '#2a4222' }));
  return shell('garten', p, { width: Wd, depth: Dp, height: Ht, roof: 'gable', eaves: E,
    walls: { front: true, back: false, left: !!p.sides, right: !!p.sides }, ceiling: true,
    outdoor: true, site: { x0: -Wd / 2 - g, x1: Wd / 2 + g, z0: -g, z1: Dp + g }, ...NIGHT,
    wallColor: '#eeece4', ceilingColor: '#f3f1ea', floorColor: '#8a7050', groundColor: '#2f4422', objects: o,
    camera: cam(Dp * 1.0, 2, Dp * 0.4, 0.16) });
}

// ================================================================= Vorhandene Vorlagen (venue.js) – Kirchen-Baukasten mit Reglern
function ourChurch(p) { const v = churchLayout(p); return { ...v, kind: 'church', room: { type: 'ourChurch', params: { ...p } } }; }
const preset = (kind) => () => ({ ...venuePreset(kind), room: { type: kind, params: {} } });

/**
 * Alle Umgebungen: Art, Name, Beschreibung, Regler (k, label, min, max, step, def bzw. bool) und Baufunktion (params → Raum).
 * Reihenfolge = Reihenfolge in der Auswahl.
 */
export const ROOMS = {
  kleinkunst: { cat: 'stage', label: t('Kleinkunstbühne'), desc: t('Kleine Bühne mit Vorhang, Stuhlreihen oder Bistrotischen, Theke – Kabarett, Lesung, Liedermacher.'),
    params: [W(10, 6, 16), D(14, 8, 24), H(4.5, 3, 7), STAGE_D(3.5, 2, 6), STAGE_H(0.5, 0.2, 1.2), ROWS(7, 14), bool('tables', t('Bistrotische statt Stuhlreihen'), false), bool('bar', t('Theke hinten'), true)],
    build: kleinkunst },
  theater: { cat: 'stage', label: t('Theater mit Portal und Rang'), desc: t('Guckkastenbühne hinter einem Portal, Rundhorizont, Parkett und Rang mit Brüstung.'),
    params: [W(18, 12, 30), D(26, 18, 45), H(13, 8, 18), STAGE_D(9, 5, 14), STAGE_H(1.0, 0.6, 1.4), num('portalWidth', t('Portalbreite (m)'), 6, 16, 0.5, 10),
      num('portalHeight', t('Portalhöhe (m)'), 4, 9, 0.5, 6.5), ROWS(14, 30, t('Reihen im Parkett')), bool('balcony', t('Rang'), true), num('balconyDepth', t('Tiefe des Rangs (m)'), 3, 8, 0.5, 5)],
    build: theater },
  band: { cat: 'stage', label: t('Band-Bühne mit Traversen'), desc: t('Club-Bühne mit Traversen, Drum-Riser, PA und Seitentürmen – Konzerte und Partys.'),
    params: [W(16, 10, 30), D(20, 12, 40), H(8, 5, 14), num('stageWidth', t('Bühnenbreite (m)'), 6, 24, 0.5, 12), STAGE_D(7, 4, 12), STAGE_H(1.0, 0.4, 2),
      bool('truss', t('Traversen'), true), num('trussHeight', t('Höhe der Traversen (m)'), 3.5, 10, 0.5, 6), bool('towers', t('Seitentürme'), true), bool('riser', t('Drum-Riser'), true)],
    build: band },
  stage: { cat: 'stage', label: t('Bühne (Guckkasten)'), desc: t('Einfache schwarze Bühne mit Rückwand (bisherige Vorlage).'), params: [], build: preset('stage') },
  gemeindesaal: { cat: 'hall', label: t('Gemeindesaal / Mehrzweckhalle'), desc: t('Heller Saal mit kleiner Bühne, Vorhang, Stuhl- oder Tischreihen und Küchendurchreiche.'),
    params: [W(14, 8, 24), D(22, 10, 36), H(4.5, 3, 8), bool('stage', t('Bühne'), true), STAGE_D(4, 2, 6), STAGE_H(0.6, 0.2, 1.2), ROWS(12, 24), bool('tables', t('Tischreihen statt Stuhlreihen'), false)],
    build: gemeindesaal },
  aula: { cat: 'hall', label: t('Aula / Sporthalle'), desc: t('Große Halle mit mobiler Bühne auf Traversen, Stuhlreihen, Spielfeld und Sprossenwand.'),
    params: [W(22, 14, 40), D(32, 20, 50), H(8, 5, 12), bool('stage', t('Bühne'), true), STAGE_D(6, 3, 10), STAGE_H(1.0, 0.4, 1.6), ROWS(16, 30),
      bool('court', t('Spielfeld-Linien'), true), bool('gallery', t('Tribüne an der Seite'), false)],
    build: aula },
  festsaal: { cat: 'hall', label: t('Festsaal mit runden Tischen'), desc: t('Hochzeit, Gala, Jubiläum: runde Tische, Tanzfläche, kleine Bühne, Buffet und Kronleuchter.'),
    params: [W(18, 12, 30), D(26, 14, 40), H(6, 4, 10), num('tableRows', t('Tischreihen'), 1, 8, 1, 4), num('tableCols', t('Tische je Reihe'), 2, 8, 1, 4),
      bool('danceFloor', t('Tanzfläche'), true), bool('stage', t('Bühne'), true), STAGE_D(3, 2, 5)],
    build: festsaal },
  hall: { cat: 'hall', label: t('Saal / Raum'), desc: t('Schlichter Raum mit Podest (bisherige Vorlage).'), params: [], build: preset('hall') },
  freikirche: { cat: 'church', label: t('Moderne Kirche / Freikirche'), desc: t('Dunkler Saal mit breiter Bühne, Leinwand, Band-Aufbau, Traversen und Technikpult.'),
    params: [W(20, 12, 32), D(24, 14, 40), H(7, 4.5, 12), STAGE_D(5, 3, 8), STAGE_H(0.6, 0.2, 1.2), ROWS(12, 30), bool('screen', t('Leinwand'), true),
      num('screenWidth', t('Breite der Leinwand (m)'), 3, 10, 0.5, 5), bool('truss', t('Traversen'), true), num('trussHeight', t('Höhe der Traversen (m)'), 3.5, 10, 0.5, 5)],
    build: freikirche },
  kapelle: { cat: 'church', label: t('Kleine Kapelle'), desc: t('Schmaler Raum mit Satteldach, Apsis, Altar, Kreuz und wenigen Bankreihen.'),
    params: [W(7, 5, 12), D(13, 8, 22), H(7, 5, 12, t('Höhe am First (m)')), num('eaves', t('Wandhöhe an den Seiten (m)'), 3, 8, 0.5, 4), ROWS(8, 18, t('Bankreihen')),
      bool('apse', t('Apsis (Altarnische)'), true), num('apseDepth', t('Tiefe der Apsis (m)'), 1.5, 4, 0.5, 2.5), bool('gallery', t('Empore'), false)],
    build: kapelle },
  dom: { cat: 'church', label: t('Große Kirche mit Querschiff'), desc: t('Kreuzförmiger Grundriss: Chor mit Stufen, Querschiff mit Altarinsel, Pfeiler, Seitenschiffe, Orgelempore.'),
    params: [num('naveWidth', t('Breite Mittelschiff (m)'), 10, 24, 0.5, 14), bool('aisles', t('Seitenschiffe'), true), num('aisleWidth', t('Breite der Seitenschiffe (m)'), 3, 8, 0.5, 5),
      D(52, 30, 90), H(20, 12, 35), bool('transept', t('Querschiff'), true), num('transeptArm', t('Querschiff: Länge je Seite (m)'), 4, 16, 0.5, 8),
      num('transeptDepth', t('Querschiff: Breite (m)'), 8, 20, 0.5, 12), num('choirDepth', t('Tiefe des Chors (m)'), 6, 20, 0.5, 14),
      num('pillarsPerSide', t('Pfeiler je Seite'), 0, 14, 1, 7), ROWS(22, 40, t('Bankreihen'))],
    build: dom },
  ourChurch: { cat: 'church', label: t('Unsere Kirche (Baukasten nach Fotos: Satteldach, Pfosten, Bänke, Altarinsel)'),
    desc: t('Der Kirchen-Baukasten: Langhaus mit Satteldach, Altarinsel, Holzpfosten, Bankblöcke und Empore.'),
    params: [W(CHURCH_DEFAULTS.width, 14, 40), D(CHURCH_DEFAULTS.depth, 10, 60), H(CHURCH_DEFAULTS.height, 8, 30, t('Höhe am First (m)')),
      num('eaves', t('Wandhöhe an den Seiten (m)'), 4, 20, 0.5, CHURCH_DEFAULTS.eaves), num('sanctuaryDepth', t('Altarraum-Tiefe (m)'), 2, 15, 0.5, CHURCH_DEFAULTS.sanctuaryDepth),
      num('pewBlocks', t('Bankblöcke nebeneinander'), 1, 6, 1, CHURCH_DEFAULTS.pewBlocks), num('pewRows', t('Bänke je Block (hintereinander)'), 0, 60, 1, CHURCH_DEFAULTS.pewRows),
      num('pillars', t('Pfosten/Säulen'), 0, 20, 2, CHURCH_DEFAULTS.pillars), num('gallery', t('Empore hinten, Tiefe (m, 0 = keine)'), 0, 10, 0.5, CHURCH_DEFAULTS.gallery)],
    build: ourChurch },
  church: { cat: 'church', label: t('Kirche (Langhaus mit Altarraum)'), desc: t('Langhaus mit Säulen und Altarraum (bisherige Vorlage).'), params: [], build: preset('church') },
  openair: { cat: 'outdoor', label: t('Open-Air-Bühne mit Traversen'), desc: t('Festivalbühne mit Dach auf vier Türmen, PA-Türmen, Absperrung, FOH-Turm und Wiese – ohne Wände und Decke.'),
    params: [num('width', t('Breite des Geländes (m)'), 20, 80, 1, 40), num('depth', t('Tiefe des Geländes (m)'), 25, 100, 1, 50), num('stageWidth', t('Bühnenbreite (m)'), 8, 24, 0.5, 16),
      STAGE_D(10, 6, 16), STAGE_H(1.8, 0.8, 2.5), num('trussHeight', t('Höhe der Traversen (m)'), 5, 12, 0.5, 9), bool('roof', t('Bühnendach'), true),
      bool('wings', t('PA-Türme'), true), bool('foh', t('FOH-Turm'), true)],
    build: openair },
  hof: { cat: 'outdoor', label: t('Hof / Platz mit Fassade'), desc: t('Gepflasterter Platz vor einer Fassade mit Fenstern, Portal und Gesimsen – zum Anstrahlen; Bäume, Bühne, Brunnen.'),
    params: [num('width', t('Breite des Platzes (m)'), 16, 60, 1, 30), num('depth', t('Tiefe des Platzes (m)'), 12, 50, 1, 26), num('height', t('Höhe der Fassade (m)'), 8, 25, 0.5, 14),
      num('floors', t('Stockwerke'), 1, 6, 1, 3), bool('sideBuildings', t('Seitenflügel (Wände links und rechts)'), false), bool('stage', t('Bühne'), true),
      bool('trees', t('Bäume'), true), bool('fountain', t('Brunnen'), false)],
    build: hof },
  garten: { cat: 'outdoor', label: t('Gartenfest / Zelt'), desc: t('Festzelt mit Biertischen und kleiner Bühne im Garten, Bäume ringsum, Seitenwände nach Wahl.'),
    params: [num('width', t('Zeltbreite (m)'), 6, 20, 0.5, 10), num('depth', t('Zeltlänge (m)'), 8, 40, 0.5, 18), num('height', t('Höhe am First (m)'), 3.5, 9, 0.5, 5.5),
      num('eaves', t('Seitenhöhe (m)'), 2, 4, 0.1, 2.5), bool('sides', t('Seitenwände'), false), num('tableRows', t('Tischreihen'), 0, 12, 1, 5),
      num('garden', t('Garten ringsum (m)'), 4, 20, 1, 9), num('trees', t('Bäume'), 0, 8, 1, 4)],
    build: garten },
};

/** Vorgaben einer Umgebung */
export function roomDefaults(key) {
  const r = ROOMS[key]; if (!r) return {};
  return Object.fromEntries(r.params.map((s) => [s.k, s.def]));
}
/** Regler-Werte prüfen: Zahlen auf den Bereich und das Raster, Schalter auf true/false; Fehlendes = Vorgabe */
export function roomParams(key, given = {}) {
  const r = ROOMS[key]; if (!r) return {};
  const out = {};
  for (const s of r.params) {
    const v = given?.[s.k];
    if (s.bool) { out[s.k] = v === undefined ? s.def : !!v; continue; }
    const n = Number.isFinite(+v) && v !== '' && v !== null ? +v : s.def;
    out[s.k] = r2(clamp(Math.round(n / s.step) * s.step, s.min, s.max));
  }
  return out;
}
/** Umgebung bauen (reine Funktion; unbekannte Art → Bühne) */
export function buildRoom(key, given = {}) {
  const r = ROOMS[key] || ROOMS.stage;
  const p = roomParams(ROOMS[key] ? key : 'stage', given);
  const v = r.build(p);
  if (r.params.length) v.room = { type: ROOMS[key] ? key : 'stage', params: p };
  return v;
}
/** Umgebungen nach Art geordnet: [[cat, label, [[key, room], …]], …] */
export function roomsByCat() {
  return Object.entries(ROOM_CATS).map(([cat, label]) => [cat, label, Object.entries(ROOMS).filter(([, r]) => r.cat === cat)]).filter(([, , l]) => l.length);
}

// ---------------------------------------------------------------- Lampen beim Wechsel der Umgebung
/**
 * Neue Lampen-Positionen, wenn sie mit dem Raum mitwandern sollen: x und z im Verhältnis zu Breite/Tiefe (bzw. Gelände), y im Verhältnis
 * zur Höhe (Lampen am Boden – unter 1,5 m – bleiben am Boden). Zielpunkte wandern genauso mit. Gibt neue Objekte zurück (ohne die alten zu ändern).
 * @returns {{id: string, x: number, y: number, z: number, target?: {x,y,z}}[]}
 */
export function scaleFixtures(fixtures, from, to) {
  const kx = to.width / Math.max(0.1, from.width), kz = to.depth / Math.max(0.1, from.depth), ky = to.height / Math.max(0.1, from.height);
  const y = (v) => (v < 1.5 ? v : Math.min(to.height - 0.1, v * ky));
  return fixtures.map((f) => ({ id: f.id, x: r2(f.x * kx), y: r2(y(f.y)), z: r2(f.z * kz),
    ...(f.target ? { target: { x: r2(f.target.x * kx), y: r2(y(f.target.y ?? 1)), z: r2(f.target.z * kz) } } : {}) }));
}
/** Lampen außerhalb eines Raums (Grundfläche samt Gelände im Freien, Höhe bis zur Decke – im Freien ohne Grenze nach oben) */
export function lampsOutside(fixtures, v) {
  const hw = v.width / 2, s = v.outdoor && v.site ? v.site : null;
  const x0 = Math.min(-hw, s ? s.x0 : -hw), x1 = Math.max(hw, s ? s.x1 : hw), z0 = Math.min(0, s ? s.z0 : 0), z1 = Math.max(v.depth, s ? s.z1 : v.depth);
  const e = 0.05;
  return fixtures.filter((f) => f.x < x0 - e || f.x > x1 + e || f.z < z0 - e || f.z > z1 + e || f.y < -e || (!v.outdoor && f.y > v.height + e));
}
