// LightDeck Console – Bausteine der Gruppen-Karten einer Szene: welche Lampe in welche Karte gehört, Farbe/Helligkeit einer Gruppe,
// „eigene Farbe“, Regler der Farbauswahl (W/A/UV) und die Kanalwerte zu Farbe + Helligkeit einer Lampe.
// Neue Datei für LightDeck Console (Apache-2.0). Herausgelöst aus scenes.js (Redesign R4), damit der Szenen-Editor und die eingebettete
// Basis-Karte im Lied-Editor (songbase.js) dieselben Regeln benutzen – nicht doppelt gepflegt.
import { ROLE_LABELS } from '../sim/fixtures.js';
import { colorValues, colorOf, extraChannelValues, EXT_ROLE, mixWith } from './core/colorcore.js';
import { colorMix, manualExtra, rgbFor } from './colormix.js';
import { t, tn } from './i18n.js';

/** Werte einer Szene (scene.get) je Lampe: Map(QLC-ID → Map(Kanal → Wert)); Lampen ohne Werte mit leerer Map */
export function sceneByFx(sc) {
  const byFx = new Map();
  for (const v of sc?.values || []) { if (!byFx.has(v.fixture)) byFx.set(v.fixture, new Map()); byFx.get(v.fixture).set(v.channel, v.value); }
  for (const id of sc?.fixtures || []) if (!byFx.has(id)) byFx.set(id, new Map());
  return byFx;
}

/** Name eines Kanals („Rot“, „Dimmer 2“, sonst „Kanal 5“) */
export function channelName(sf, ch) {
  const c = sf?.channels?.[ch];
  if (!c || c.role === 'other') return t('Kanal {n}', { n: ch + 1 });
  return (ROLE_LABELS[c.role] || c.role) + (c.head ? ' ' + c.head : '');
}

/** Farbauswahl: welche Regler die Lampen haben (r,g,b + w/a/uv) und die aktuellen Werte von Weiß/Amber/UV */
export function chanInfo(sfs, valsList) {
  const roles = new Set(sfs.flatMap((sf) => (sf?.channels || []).map((c) => c.role)));
  const ch = [...(['red', 'green', 'blue'].some((r) => roles.has(r)) ? ['r', 'g', 'b'] : []), ...Object.keys(EXT_ROLE).filter((k) => roles.has(EXT_ROLE[k]))];
  const ex = Object.keys(EXT_ROLE).filter((k) => roles.has(EXT_ROLE[k])).map((k) => {
    let v = 0;
    sfs.some((sf, i) => { const idx = (sf?.channels || []).findIndex((c) => c.role === EXT_ROLE[k]); if (idx < 0) return false; v = valsList[i]?.get(idx) ?? 0; return true; });
    return `${k}:${v}`;
  });
  return { chans: ch.join(','), extra: ex.join(',') };
}
/** data-chans/data-extra für ein Farbfeld mit data-pop (colorpop.js zeigt dann nur die passenden Regler) */
export function chanAttrs(sfs, valsList) { const i = chanInfo(sfs, valsList); return `data-chans="${i.chans}" data-extra="${i.extra}"`; }

/** Lampe weicht von der Gruppe ab (Farbe oder Helligkeit, mit etwas Toleranz) */
export function differs(col, grp) {
  if (Math.abs((Number(col.level) || 0) - (Number(grp.level) || 0)) > 3) return true;
  if (!col.hasColor || !grp.hasColor) return false;
  const a = parseInt(col.hex.slice(1), 16), b = parseInt(grp.hex.slice(1), 16);
  return [16, 8, 0].some((sh) => Math.abs(((a >> sh) & 255) - ((b >> sh) & 255)) > 6);
}
/** Text unter dem Gruppennamen („3 Lampen · 1 mit eigener Farbe · automatisch zugeordnet“) */
export const grpSub = (n, nOwn, chosen) => tn(n, '1 Lampe', '{n} Lampen') + (nOwn && nOwn < n ? ' · ' + tn(nOwn, '1 mit eigener Farbe', '{n} mit eigener Farbe') : '') + (chosen ? '' : ' · ' + t('automatisch zugeordnet'));

/**
 * Lampen der Szene auf Gruppen-Karten verteilen: der Szene hinzugefügte Gruppen zuerst (ihre Lampen bleiben bei ihnen), übrige Lampen in
 * die kleinste (genaueste) Gruppe, die sie enthält; Lampen ohne Gruppe einzeln.
 * @returns {{cards: {g, ids: number[], chosen: boolean}[], single: number[]}}
 */
export function groupLayout(byFx, groups, sceneGroups) {
  const added = (sceneGroups || []).map((id) => groups.find((g) => g.id === id)).filter(Boolean);
  const home = new Map();
  for (const id of byFx.keys()) {
    const g = added.find((x) => x.fixtures.includes(id)) || groups.filter((x) => x.fixtures.includes(id)).sort((a, b) => a.fixtures.length - b.fixtures.length)[0];
    if (g) home.set(id, g.id);
  }
  const shown = new Set(), cards = [];
  for (const g of [...added, ...groups.filter((x) => !added.includes(x))]) {
    const ids = g.fixtures.filter((id) => byFx.has(id) && home.get(id) === g.id); if (!ids.length) continue;
    ids.forEach((id) => shown.add(id));
    cards.push({ g, ids, chosen: added.includes(g) });
  }
  return { cards, single: [...byFx.keys()].filter((id) => !shown.has(id)) };
}
/**
 * Farbe/Helligkeit einer Gruppen-Karte: Farbe der ersten Lampe, die Farbe kann (sonst der ersten), Helligkeit der hellsten Lampe.
 * @param {(qid: number) => object} sfOf  Lampe der Simulation zur QLC-ID
 */
export function groupInfo(ids, byFx, sfOf) {
  const cols = ids.map((id) => colorOf(sfOf(id), byFx.get(id) || new Map()));
  const col = cols.find((c) => c.hasColor) || cols[0];
  const level = Math.max(0, ...cols.map((c) => Number(c.level) || 0));
  const grp = { hex: col.hex, level, hasColor: col.hasColor };
  return { cols, grp, nOwn: cols.filter((c) => differs(c, grp)).length, anyColor: cols.some((c) => c.hasColor) };
}

/** von Hand gesetzte Weiß/Amber/UV-Werte (Farbauswahl › Regler) auf die Kanäle einer Lampe */
export function extraValues(sf, input, level) {
  const ex = manualExtra(input);   // nur die von Hand gestellten (data-extra-man), der Rest kommt aus der Automatik
  return ex ? extraChannelValues(sf, ex, level) : new Map();   // gemeinsamer Kern (auch im Server)
}
/**
 * Kanalwerte einer Lampe zu Farbfeld (mit W/A/UV von Hand, Vorlage mit Zusatz-LEDs) und Helligkeit – wie „Farbe/Helligkeit“ im
 * Szenen-Editor. Map(Kanal → Wert); Kanäle ohne Bezug zur Farbe fehlen.
 */
export function quickValues(sf, input, level) {
  const out = new Map();
  if (!sf) return out;
  const man = extraValues(sf, input, level);
  colorValues(sf, rgbFor(input), level, mixWith(colorMix(), manualExtra(input))).forEach((v0, ch) => {
    const v = man.has(ch) ? man.get(ch) : v0;
    if (v !== null && v !== undefined) out.set(ch, v);
  });
  return out;
}
