// LightDeck Console – Effekte für die Beispielprojekte (sim/examples.js): RGB-Muster auf den Gruppen, eine Sequenz aus dem
// Sequenz-Generator (js/core/seqgencore.js), Kollektionen, eine kurze Show mit Spuren, Ein-/Ausblendzeiten und Markern,
// vorbereitetes „Licht nach Musik“ (aus) und die Bedienen-Seite „Effekte“.
// Neue Datei für LightDeck Console (Apache-2.0). Format der weiteren Funktionsarten: js/simextras.js (dort auch der Import).
// Kirchen dezent (Funkeln, Farbwelle, langsamer Farbverlauf), Bühnen/Party/Festival kräftiger (Lauflicht, Regenbogen, Komet).

import { createScene, colorValues } from './functions.js';
import { createLayout, fnItem, labelItem, newPage } from './layouts.js';
import { orderSlots, frames } from '../js/core/seqgencore.js';
import { t } from '../js/i18n.js';

let seq = 1;
const newId = () => 'fx' + Date.now().toString(36) + 'e' + (seq++);

/**
 * Muster je Art und Stil: Skript (eigene LightDeck-Muster bzw. eingebaute von QLC+), Schrittzeit (ms) und Einstellungen des Skripts.
 * Die Werte der Einstellungen sind die Texte aus den Skripten (resources/rgbscripts/ldc*.js) – sie bleiben deutsch.
 */
const PATTERNS = {
  rainbow: { label: t('Regenbogen'), algorithm: 'Regenbogen', speed: { stage: 110, party: 70 }, props: { art: 'wandernd', feinheit: '36' } },
  fade: { label: t('Farbverlauf'), algorithm: 'Regenbogen', speed: { church: 250, stage: 150, party: 120 }, props: { art: 'alle gleichzeitig', feinheit: '120', saettigung: '55' } },
  comet: { label: t('Komet'), algorithm: 'Komet', speed: { stage: 110, party: 80 }, props: { schweif: '3', ablauf: 'hin und her' } },
  sparkle: { label: t('Funkeln'), algorithm: 'Funkeln', speed: { church: 140, stage: 90, party: 60 },
    props: { church: { farbe: 'gewählte Farbe', dichte: '8', nachleuchten: '14', staerke: '80' }, stage: { farbe: 'gewählte Farbe', dichte: '18', nachleuchten: '6' },
      party: { farbe: 'Regenbogen', dichte: '25', nachleuchten: '4' } } },
  wave: { label: t('Farbwelle'), algorithm: 'Farbwelle', speed: { church: 220, stage: 90, party: 60 }, props: { form: 'weich', feinheit: '40' } },
  chase: { label: t('Lauflicht'), algorithm: 'One By One', speed: { stage: 180, party: 120 }, props: {} },
  alternate: { label: t('Wechselblinker'), algorithm: 'Alternate', speed: { stage: 500, party: 350 }, props: {} },
};

/** Name einer Funktion „Muster – Gruppe“ (übersetzbar) */
const named = (what, group) => t('{effect} – {group}', { effect: what, group });

/**
 * RGB-Muster auf einer Gruppe.
 * @param {'church'|'stage'|'party'} style
 * @param {{ kind: string, group: object, colors?: string[], props?: object, speed?: number, dir?: string, name?: string }} p
 */
export function pattern(style, p) {
  const P = PATTERNS[p.kind];
  const perStyle = P.props.church || P.props.stage || P.props.party;
  const props = { ...(perStyle ? P.props[style] || P.props.stage : P.props), ...(p.dir ? { dir: p.dir } : {}), ...(p.props || {}) };
  return { id: newId(), type: 'matrix', name: p.name || named(P.label, p.group.name), group: p.group.id, algorithm: P.algorithm,
    colors: p.colors || [], properties: props, duration: p.speed || P.speed[style] || P.speed.stage || 120, fadeIn: 0, fadeOut: 0, direction: 'Forward', runOrder: 'Loop' };
}

const SEQ_KINDS = { chase: t('Lauflicht'), trail: t('Lauflicht mit Schweif'), build: t('Aufbauen'), centerout: t('Mitte nach außen'), wave: t('Welle'), pulse: t('Atmen') };
/**
 * Sequenz aus dem Sequenz-Generator: Lampen ordnen (orderSlots), Bilder rechnen (frames), Werte je Lampe.
 * @param {{ lamps: object[], kind: string, colors: string[], order?: string, hold?: number, fade?: number, count?: number, trail?: number, name?: string, group?: string }} o
 */
export function sequence(o) {
  const slots = orderSlots(o.lamps, o.order || 'room', null, null);
  const fr = frames({ kind: o.kind, colors: o.colors, count: o.count || 12, trail: o.trail || 3 }, slots.length);
  const steps = fr.map((frame, k) => {
    const values = {};
    frame.forEach((cell, i) => { for (const f of slots[i]) values[f.id] = cell ? colorValues(f, cell[0], Math.round(255 * cell[1])) : colorValues(f, '#000000', 0); });
    return { fadeIn: o.fade ?? 0, hold: o.hold ?? 400, fadeOut: 0, note: `${SEQ_KINDS[o.kind]} ${k + 1}`, values };
  });
  return { id: newId(), type: 'sequence', name: o.name || named(SEQ_KINDS[o.kind], o.group || ''), fixtures: o.lamps.map((f) => f.id), steps, direction: 'Forward', runOrder: 'Loop' };
}

export const collection = (name, fns) => ({ id: newId(), type: 'collection', name, functions: fns.map((f) => f.id) });

/** Raster einer Gruppe für die Muster: Lampen nach Position (x = links → rechts, y = Bühne/Altar → Publikum) */
export function gridByPos(group, fixtures, { cols, key = (f) => f.x, row = (f) => f.z } = {}) {
  const lamps = group.fixtures.map((id) => fixtures.find((f) => f.id === id));
  const xs = [...new Set(lamps.map(key).map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);
  const ys = [...new Set(lamps.map(row).map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);
  const pos = {};
  for (const f of lamps) pos[f.id] = [xs.indexOf(Math.round(key(f) * 10) / 10), ys.indexOf(Math.round(row(f) * 10) / 10)];
  if (new Set(Object.values(pos).map(String)).size !== lamps.length) return null;   // zwei Lampen auf einem Platz: lieber eine Reihe
  group.grid = { w: cols || xs.length, h: ys.length, pos };
  return group.grid;
}
/** Gruppe in eine sinnvolle Reihenfolge bringen (eine Reihe): nach x, nach z oder im Kreis um die Mitte */
export function arrange(group, fixtures, how = 'x') {
  const by = new Map(fixtures.map((f) => [f.id, f]));
  const cx = 0, cz = group.fixtures.reduce((s, id) => s + by.get(id).z, 0) / (group.fixtures.length || 1);
  const key = { x: (f) => f.x * 100 + f.z, z: (f) => f.z * 100 + f.x, ring: (f) => -Math.atan2(f.x - cx, cz - f.z) }[how];
  group.fixtures.sort((a, b) => key(by.get(a)) - key(by.get(b)));
}

const SECTIONS = {
  church: [t('Einzug'), t('Lied'), t('Auszug')],
  stage: [t('Eröffnung'), t('Song'), t('Finale')],
  party: [t('Eröffnung'), t('Song'), t('Finale')],
};
/**
 * Kurze Show: Spur „Licht“ (Stimmungen mit Ein-/Ausblenden), Spur „Effekte“ (Muster/Sequenz/Ablauf), Marker an den Teilen.
 * @param {{ intro: object, song: object[], finale: object, fxIntro?: object, fxSong: object[], fxFinale: object }} s
 */
export function exampleShow(style, name, s) {
  const [a, b, c] = SECTIONS[style];
  const intro = 12000, part = style === 'church' ? 10000 : 8000, songEnd = intro + s.song.length * part, end = songEnd + 12000;
  const light = [{ fn: s.intro.id, start: 0, duration: intro, fadeIn: 3000, fadeOut: 1000 },
    ...s.song.map((f, i) => ({ fn: f.id, start: intro + i * part, duration: part, fadeIn: style === 'church' ? 2000 : 800, fadeOut: 600 })),
    { fn: s.finale.id, start: songEnd, duration: end - songEnd, fadeIn: 500, fadeOut: 4000 }];
  const fx = [...(s.fxIntro ? [{ fn: s.fxIntro.id, start: 2000, duration: intro - 2000, fadeIn: 2000, fadeOut: 1500 }] : []),
    ...s.fxSong.map((f, i, l) => ({ fn: f.id, start: intro + (i * (songEnd - intro)) / l.length, duration: (songEnd - intro) / l.length, fadeIn: 1500, fadeOut: 1500 })),
    { fn: s.fxFinale.id, start: songEnd + 1000, duration: end - songEnd - 1000, fadeIn: 1000, fadeOut: 3000 }];
  return { id: newId(), type: 'show', name, tracks: [{ name: t('Licht'), items: light }, { name: t('Effekte'), items: fx }],
    markers: [{ name: a, t: 0, color: '#4aa3ff' }, { name: b, t: intro, color: '#e8a33d' }, { name: c, t: songEnd, color: '#e0457b' }] };
}

/**
 * Effekte zu einem fertigen Beispiel hinzufügen (ändert show).
 * @param {object} show  { fixtures, functions, groups, layouts? }
 * @param {{ style, patterns: object[], seq: object, bump: [object[], string, number?], chase: object, collections: [object, number|'seq'][],
 *   intro, song, finale, layoutName?: string }} o
 *   patterns: Muster (pattern()); erstes = Effekt im Lied, letztes = Finale; ein „Funkeln“ wird das Ziel für die Höhen
 */
export function addEffects(show, o) {
  const { style } = o;
  const pats = o.patterns.map((p) => pattern(style, p));
  const sq = sequence({ ...o.seq });
  // Bass-Puls: Baustein (nur die genannten Lampen), Helligkeit folgt dem Bass
  const [bumpLamps, bumpColor, bumpLevel = 255] = o.bump;
  const bump = createScene(t('Bass-Puls'));
  for (const f of bumpLamps) bump.values[f.id] = colorValues(f, bumpColor, bumpLevel);
  // Kollektionen: Stimmung + Muster (bzw. Sequenz), z. B. „Grundlicht + Funkeln – Pfeiler“
  const colls = o.collections.map(([mood, i]) => { const x = i === 'seq' ? sq : pats[i]; return collection(t('{a} + {b}', { a: mood.name, b: x.name }), [mood, x]); });
  const sparkle = pats.find((p) => p.algorithm === 'Funkeln') || pats[0];
  const sh = exampleShow(style, t('Show: {name}', { name: o.showName }), { intro: o.intro, song: o.song, finale: o.finale, fxIntro: style === 'church' ? sparkle : sq,
    fxSong: [pats[0], o.chase || sq], fxFinale: pats[pats.length - 1] });
  show.functions.push(bump, ...pats, sq, ...colls, sh);
  // Licht nach Musik: vorbereitet, aber aus (braucht einen Toneingang); 4 Bänder: 1 Bass … 4 Höhen, 0 = Lautstärke
  show.audioTriggers = { enabled: false, bands: 4, bars: [
    { bar: 1, fn: bump.id, action: 'fader', min: 0, max: 255 },
    { bar: 0, fn: (o.chase || sq).id, action: 'trigger', min: style === 'church' ? 140 : 110, max: style === 'church' ? 200 : 170 },
    { bar: 4, fn: sparkle.id, action: 'trigger', min: 90, max: 150 }] };
  // Layout: vorhandenes behalten (ohne: wie das Fenster „Beispielprojekte“ es bisher baute), Seite „Effekte“ dazu
  if (!show.layouts?.length) {
    const l = createLayout(o.layoutName, show.functions.filter((f) => ['scene', 'chaser', 'efx'].includes(f.type) && f !== bump));
    l.pages[0].name = t('Seite {n}', { n: 1 });
    show.layouts = [l];
  }
  const p = newPage(t('Effekte'));
  p.items = [labelItem(t('RGB-Muster')), ...pats.map((f) => fnItem(f.id)),
    labelItem(t('Sequenz und Kollektionen')), fnItem(sq.id, { size: 'w' }), ...colls.map((f) => fnItem(f.id, { size: 'w' })),
    labelItem(t('Licht nach Musik – Toneingang nötig: Einrichten › DMX & Eingänge › 🔊 Ton')),
    { id: newId(), type: 'audio', label: '', size: 'w' }, fnItem(bump.id),
    labelItem(t('Show')), { id: newId(), type: 'show', fn: sh.id, label: '', size: 'b' }];
  show.layouts[0].pages.push(p);
  return show;
}
