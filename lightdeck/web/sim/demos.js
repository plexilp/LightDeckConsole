// Beispiel-Shows: Bühne (wie bisher) und Kirche mit verteilten Lampen
import { createFixture, demoShow, normalizeFixture } from './fixtures.js';
import { demoFunctions, createScene, createChaser, createStep, colorValues } from './functions.js';
import { venuePreset, churchLayout, createObject } from './venue.js';
import { createGroup } from './groups.js';
import { t } from '../js/i18n.js';   // Namen von Szenen, Abläufen und Gruppen (Lampen- und Objektnamen bleiben: an ihnen hängen die Zuordnungen unten)

export function demoStage() {
  const fixtures = demoShow();
  const groups = [createGroup(t('PARs'), fixtures.filter((f) => f.type === 'par6').map((f) => f.id)), createGroup(t('Moving Heads'), fixtures.filter((f) => f.type === 'wash' || f.type === 'spot').map((f) => f.id))];
  return { fixtures, functions: demoFunctions(fixtures), groups, venue: venuePreset('stage') };
}

/**
 * Kirche: 13 m breit, 28 m lang, 11 m hoch. Altarraum vorn (z 0–5), Bänke ab z 7,5, Säulen an den Seiten.
 * Lampen: Wandfluter hinter dem Altar, Spots an den Säulen auf Altar und Ambo, Washes für das Langhaus,
 * Akzente an den Säulen, Halogen-Strahler (Dimmer) für den Altar.
 */
export function demoChurch() {
  const fx = [];
  let addr = 1;
  const add = (preset, opts) => { const f = createFixture(preset, { address: addr, ...opts }); addr += f.channels.length; fx.push(f); return f; };
  // 4 LED-Bars am Boden hinter dem Altar, fluten die Stirnwand
  [-4.5, -1.5, 1.5, 4.5].forEach((x, i) => add('bar4', { name: `Wandfluter ${i + 1}`, x, y: 0.7, z: 0.4, mount: 'floor', target: { x, y: 9, z: 0 } }));
  // 2 Moving-Head-Spots an den vorderen Säulen, auf Altar und Ambo
  add('spot', { name: 'Spot Säule L', x: -5.1, y: 6, z: 7, mount: 'truss', tiltRange: 270, panRange: 540 });
  add('spot', { name: 'Spot Säule R', x: 5.1, y: 6, z: 7, mount: 'truss', tiltRange: 270, panRange: 540 });
  // 2 Halogen-Strahler (Dimmer) für den Altar
  add('dimmer', { name: 'Altar L', x: -3, y: 7.5, z: 7, mount: 'truss', target: { x: 0, y: 1.6, z: 2.2 }, beamAngle: 18 });
  add('dimmer', { name: 'Altar R', x: 3, y: 7.5, z: 7, mount: 'truss', target: { x: 0, y: 1.6, z: 2.2 }, beamAngle: 18 });
  add('dimmer', { name: 'Ambo', x: 4.6, y: 5, z: 11.5, mount: 'truss', target: { x: 3.6, y: 1.8, z: 4.3 }, beamAngle: 14 });
  // 4 LED-PARs an den Säulen für das Langhaus (Bänke)
  [[-5.1, 11.5], [5.1, 11.5], [-5.1, 20.5], [5.1, 20.5]].forEach(([x, z], i) =>
    add('par6', { name: `Langhaus ${i + 1}`, x, y: 5.5, z, mount: 'truss', target: { x: x * -0.2, y: 0.9, z: z + 1 }, beamAngle: 40 }));
  // 4 LED-PARs am Boden an den Säulen, Akzente nach oben
  [[-5.1, 16], [5.1, 16], [-5.1, 25], [5.1, 25]].forEach(([x, z], i) =>
    add('par6', { name: `Säule ${i + 1}`, x: x * 0.88, y: 0.2, z: z + 0.6, mount: 'floor', target: { x: x * 1.05, y: 10, z }, beamAngle: 15 }));

  const by = (re) => fx.filter((f) => re.test(f.name));
  const scene = (name, parts) => {
    const s = createScene(name);
    for (const [list, color, level, extra] of parts) for (const f of list) {
      const v = colorValues(f, color, level);
      if (extra) Object.entries(extra).forEach(([role, val]) => { const i = f.channels.findIndex((c) => c.role === role); if (i >= 0) v[i] = val; });
      s.values[f.id] = v;
    }
    return s;
  };
  // Spot-Positionen: Pan/Tilt so, dass sie auf den Altarraum zeigen (feste Werte für die Demo)
  // berechnet: Spot auf 6 m an der Säule (x ±5,1, z 7) zielt auf den Altar (0 / 1,6 / 2,2): Pan ±133,3°, Tilt 57,9°
  const spotL = { pan: 190, panFine: 0, tilt: 182, tiltFine: 0, zoom: 90 }, spotR = { pan: 65, panFine: 0, tilt: 182, tiltFine: 0, zoom: 90 };
  const spots = (color, lvl) => [[by(/Spot Säule L/), color, lvl, spotL], [by(/Spot Säule R/), color, lvl, spotR]];
  const gottesdienst = scene(t('Gottesdienst'), [[by(/Wandfluter/), '#ffd9a0', 200], [by(/^Altar|Ambo/), '#ffffff', 255], [by(/Langhaus/), '#ffe2b8', 230], [by(/^Säule/), '#ffcf8a', 160], ...spots('#ffffff', 220)]);
  const andacht = scene(t('Andacht'), [[by(/Wandfluter/), '#ff9a40', 90], [by(/^Altar/), '#ffffff', 140], [by(/Ambo/), '#ffffff', 0], [by(/Langhaus/), '#ffb070', 50], [by(/^Säule/), '#ff8a30', 60], ...spots('#ffffff', 0)]);
  const lobpreis = scene(t('Lobpreis'), [[by(/Wandfluter/), '#4060ff', 255], [by(/^Altar|Ambo/), '#ffffff', 80], [by(/Langhaus/), '#7030ff', 160], [by(/^Säule/), '#ff30c0', 255], ...spots('#40e0ff', 255)]);
  const advent = scene(t('Advent'), [[by(/Wandfluter/), '#8020ff', 220], [by(/^Altar/), '#ffffff', 200], [by(/Ambo/), '#ffffff', 160], [by(/Langhaus/), '#ffd090', 120], [by(/^Säule/), '#a040ff', 200], ...spots('#ffffff', 0)]);
  const wechsel = createChaser(t('Lobpreis Farbwechsel'));
  const blau = scene(t('Wand Blau'), [[by(/Wandfluter|^Säule/), '#3050ff', 255]]);
  const lila = scene(t('Wand Lila'), [[by(/Wandfluter|^Säule/), '#b020ff', 255]]);
  const tuerkis = scene(t('Wand Türkis'), [[by(/Wandfluter|^Säule/), '#00d0d0', 255]]);
  wechsel.steps = [blau, lila, tuerkis].map((s) => ({ ...createStep(s.id, 3000), fadeIn: 2000 }));
  const groups = [
    createGroup(t('Wandfluter'), by(/Wandfluter/).map((f) => f.id)),
    createGroup(t('Altar'), by(/^Altar|Spot Säule/).map((f) => f.id)),
    createGroup(t('Langhaus'), by(/Langhaus/).map((f) => f.id)),
    createGroup(t('Säulen'), by(/^Säule/).map((f) => f.id)),
    createGroup(t('Moving Heads'), by(/Spot Säule/).map((f) => f.id)),
  ];
  return { fixtures: fx, functions: [gottesdienst, andacht, lobpreis, advent, blau, lila, tuerkis, wechsel], groups, venue: venuePreset('church') };
}

/**
 * Show für unsere Kirche (Vorlage „Unsere Kirche“):
 * 13 lightmaXX Vega Arc Pro II stehen am Boden und strahlen nach oben, links und rechts gleich (vom Altar aus gezählt):
 *   Ecke hinter dem Altar · 1. Pfeiler innen · 2. Pfeiler vorn · 3. Pfeiler vorn und hinten · 4. Pfeiler hinten,
 *   dazu eine in der Mitte hinter dem Altar („vorn“ = zum Eingang, „hinten“ = zum Altar).
 * 2 Scheinwerfer (Dimmer + Farbtemperatur) oben auf der Orgel, gerichtet auf den Bereich zwischen Altar und Bänken.
 * Adressen fortlaufend (Arc Pro II je 10 Kanäle, Orgel je 2) – im Patch an die echte Belegung in QLC+ anpassen.
 * @param {object} arc  Gerät aus der Bibliothek (parseQxf(…).build(0) der „Vega Arc Pro II“); ohne: gleiche Kanäle als eigene Belegung
 */
export function ourChurchShow(arc = null) {
  const venue = churchLayout();
  const obj = (name) => venue.objects.find((o) => o.name === name);
  const hw = venue.width / 2;
  const arcBase = arc || { type: 'custom', name: 'Vega Arc Pro II', beamAngle: 45,
    channels: ['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'strobe', 'other', 'other'].map((role) => ({ role, head: 0 })) };
  const fx = [];
  let addr = 1;
  const addArc = (name, x, z, target, y = 0.15) => {
    const f = normalizeFixture({ ...structuredClone(arcBase), id: 'arc' + fx.length + Date.now().toString(36), name, universe: 1, address: addr, mount: 'floor', x, y, z, target });
    addr += f.channels.length; fx.push(f); return f;
  };
  const off = 0.35; // Abstand Lampe – Pfeiler
  for (const [side, sx] of [['links', -1], ['rechts', 1]]) {
    const P = (k) => obj(`Pfeiler ${sx < 0 ? 'L' : 'R'}${k}`);
    const L = (k) => `${side === 'links' ? 'L' : 'R'}${k}`;
    // Ecke hinter dem Altar: in der Ecke der Altarnische (ohne Nische: Raumecke), strahlt die Ecke hinauf
    const cx = venue.church.nicheDepth > 0 ? Math.min(venue.church.nicheWidth, venue.width - 1) / 2 : hw;
    addArc(`${L(1)} Ecke hinter dem Altar`, sx * (cx - 0.4), 0.45, { x: sx * (cx - 0.05), y: 7, z: 0.05 });
    const p1 = P(1), p2 = P(2), p3 = P(3), p4 = P(4);
    // 1. Pfeiler, Innenseite (zum Mittelgang)
    addArc(`${L(2)} 1. Pfeiler innen`, p1.x - sx * off, p1.z, { x: p1.x - sx * 0.1, y: 7, z: p1.z });
    // 2. Pfeiler, Vorderseite (zum Eingang)
    addArc(`${L(3)} 2. Pfeiler vorn`, p2.x, p2.z + off, { x: p2.x, y: 7, z: p2.z + 0.1 });
    // 3. Pfeiler vorn und hinten
    addArc(`${L(4)} 3. Pfeiler vorn`, p3.x, p3.z + off, { x: p3.x, y: 7, z: p3.z + 0.1 });
    addArc(`${L(5)} 3. Pfeiler hinten`, p3.x, p3.z - off, { x: p3.x, y: 7, z: p3.z - 0.1 });
    // 4. Pfeiler, Rückseite (zum Altar)
    addArc(`${L(6)} 4. Pfeiler hinten`, p4.x, p4.z - off, { x: p4.x, y: 7, z: p4.z - 0.1 });
    if (side === 'links') {
      // Mitte hinter dem Altar (auf der Altarinsel), strahlt die Stirnwand mit dem Kreuz an
      const top = venue.objects.filter((o) => o.name.startsWith('Altarstufe')).reduce((m, o) => Math.max(m, o.y + o.h), 0);
      addArc('M Mitte hinter dem Altar', 0, 1.3, { x: 0, y: 5, z: 0.1 }, top + 0.15);
    }
  }
  // Orgel (auf der Empore) mit 2 Scheinwerfern obendrauf
  const empore = obj('Empore');
  const organTop = empore ? empore.y + empore.h + 2.6 : 6;
  if (empore) venue.objects.push(createObject('box', { name: 'Orgel', x: 0, y: empore.y + empore.h, z: venue.depth - 1.0, w: 4.5, d: 1.4, h: 2.6, color: '#6a4a30' }));
  const aim = { x: 0, y: 0.9, z: (obj('Altarstufe 1').z + obj('Altarstufe 1').d / 2 + venue.church.sanctuaryDepth + 1) / 2 }; // zwischen Altarinsel und Bänken
  for (const [n, x] of [['Orgel L', -1.6], ['Orgel R', 1.6]]) {
    const f = createFixture('cctSpot', { name: n, address: addr, x, y: organTop + 0.2, z: venue.depth - 1.0, mount: 'floor', target: { ...aim, x: x * 0.3 }, beamAngle: 25 });
    addr += f.channels.length; fx.push(f);
  }

  const by = (re) => fx.filter((f) => re.test(f.name));
  const arcs = by(/^[LMR]\d? |^M /), orgel = by(/^Orgel/);
  const scene = (name, parts) => {
    const s = createScene(name);
    for (const [list, color, level] of parts) for (const f of list) s.values[f.id] = colorValues(f, color, level);
    return s;
  };
  const pfeiler = by(/Pfeiler/), ecken = by(/Ecke|Mitte/);
  const grund = scene(t('Grundlicht warm'), [[arcs, '#ffd9a0', 170], [orgel, '#ffd9a0', 180]]);
  const gottesdienst = scene(t('Gottesdienst'), [[pfeiler, '#ffe2b8', 230], [ecken, '#ffd9a0', 210], [orgel, '#fff4e8', 255]]);
  const andacht = scene(t('Andacht'), [[pfeiler, '#ff9a40', 70], [ecken, '#ffb060', 140], [orgel, '#ffc890', 90]]);
  const advent = scene(t('Advent (violett)'), [[arcs, '#8020ff', 220], [orgel, '#ffd9a0', 150]]);
  const festlich = scene(t('Weihnachten / Ostern (gold)'), [[arcs, '#ffb040', 255], [orgel, '#ffe2b8', 255]]);
  const pfingsten = scene(t('Pfingsten (rot)'), [[arcs, '#ff2010', 230], [orgel, '#ffd9a0', 200]]);
  const blau = scene(t('Lobpreis Blau'), [[arcs, '#3050ff', 255], [orgel, '#e8f0ff', 80]]);
  const lila = scene(t('Lobpreis Lila'), [[arcs, '#b020ff', 255], [orgel, '#e8f0ff', 80]]);
  const tuerkis = scene(t('Lobpreis Türkis'), [[arcs, '#00d0d0', 255], [orgel, '#e8f0ff', 80]]);
  const wechsel = createChaser(t('Lobpreis Farbwechsel'));
  wechsel.steps = [blau, lila, tuerkis].map((s) => ({ ...createStep(s.id, 3000), fadeIn: 2000 }));
  const groups = [
    createGroup(t('Alle Arc Pro II'), arcs.map((f) => f.id)),
    createGroup(t('Links'), by(/^L\d/).map((f) => f.id)),
    createGroup(t('Rechts'), by(/^R\d/).map((f) => f.id)),
    createGroup(t('Hinter dem Altar'), ecken.map((f) => f.id)),
    createGroup(t('Pfeiler'), pfeiler.map((f) => f.id)),
    createGroup(t('Orgel-Scheinwerfer'), orgel.map((f) => f.id)),
  ];
  return { fixtures: fx, functions: [grund, gottesdienst, andacht, advent, festlich, pfingsten, blau, lila, tuerkis, wechsel], groups, venue };
}
