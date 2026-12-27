// LightDeck Console – Show für die Darstellung aus dem laufenden Projekt aufbauen.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Quelle ist das Projekt in QLC+ (API v2 project.export), gelesen mit dem Import des DMX Simulators (sim/qxwimport.js).
// Gerätedefinitionen kommen aus der QLC+-Bibliothek (library.definition.get). Was QLC+ nicht speichert (Raum, Positionen,
// Lampenoptik), steht im Projekt im Abschnitt <LightDeck> unter dem Schlüssel "simulator":
//   { venue: {…}, fixtures: { "<QLC+-Geräte-ID>": { x, y, z, mount, aimPan, … } } }
// IDs werden stabil aus den QLC+-IDs gebildet ("fx<ID>", "fn<ID>", "gr<ID>"), damit Layouts sie dauerhaft referenzieren können.
import { importQxw } from '../sim/qxwimport.js';
import { normalizeVenue, venueForSave } from '../sim/venue.js';
import { normalizeGroups } from '../sim/groups.js';
import { normalizeFixture } from '../sim/fixtures.js';

/** Eigenschaften einer Lampe, die nur LightDeck kennt (alles außer Patch und Name) */
export const VISUAL_KEYS = ['x', 'y', 'z', 'mount', 'panRange', 'tiltRange', 'invertPan', 'invertTilt', 'aimPan', 'aimTilt', 'lampColor',
  'beamAngle', 'zoomMin', 'zoomMax', 'colorWheel', 'strobeFrom', 'strobeMap', 'cellWidth', 'type', 'channels', 'target', 'standsOn', 'rotation',
  'shape', 'range', 'length'];   // Smart-Home-Lampen: Bauform, Reichweite (m), Länge einer Leiste (m) – sim/smartlamp.js

/**
 * Werte, die aus der Gerätedefinition (<Physical>: Lens, Focus) kommen. Sie werden im Projekt nur gespeichert, wenn sie an der Lampe im Raum
 * geändert wurden (≠ Definition) – sonst gilt nach dem Neuladen immer der Wert aus der Definition, auch wenn der Gerätetyp unter
 * Einrichten › Gerätetypen geändert wurde. Ältere Projekte speicherten diese Werte immer mit: Dort gilt der gespeicherte Wert, bis der Raum
 * das nächste Mal gespeichert wird und er gleich dem Wert der Definition ist.
 */
const DEF_KEYS = ['panRange', 'tiltRange', 'beamAngle', 'zoomMin', 'zoomMax'];

export const fixtureKey = (qlcId) => 'fx' + qlcId;
/** QLC+-Funktionsart → Art in der Oberfläche für Funktionen ohne Simulator-Gegenstück */
const OTHER_TYPES = { Collection: 'collection', RGBMatrix: 'matrix', Show: 'show', Audio: 'audio', Video: 'video', Script: 'script', Sequence: 'sequence' };
export const functionKey = (qlcFid) => 'fn' + qlcFid;
export const groupKey = (qlcGid) => 'gr' + qlcGid;

/**
 * @param {import('./ldc.js').LdcClient} api
 * @returns {Promise<{show: {fixtures, functions, groups, venue}, extra: object, report: object}>}
 */
export async function loadShow(api) {
  const [{ xml }, extra, fnList, info] = await Promise.all([api.call('project.export'), api.call('project.extra.get'), api.call('function.list'),
    api.call('project.info').catch(() => ({}))]);
  const sim = extra.simulator || {};
  const venue = normalizeVenue(sim.venue || null);
  const defs = new Map();
  const loadDef = async (manufacturer, model) => {
    const key = manufacturer + '\u0000' + model;
    if (!defs.has(key)) defs.set(key, api.call('library.definition.get', { manufacturer, model }).then((r) => r.xml).catch(() => null));
    return defs.get(key);
  };
  // Smart-Home-Lampen: Zuordnung zur Hue-Bridge (erkannte Bauform) – vor dem Platzieren, damit sie als Smart-Home-Lampen gelten
  const smart = new Map();
  for (const l of Array.isArray(extra.smarthome?.lamps) ? extra.smarthome.lamps.slice(0, 1024) : []) {
    if (!Number.isInteger(l?.fixture)) continue;
    const prev = smart.get(l.fixture);
    smart.set(l.fixture, prev || (typeof l.shape === 'string' ? l.shape.slice(0, 12) : ''));
  }
  const imp = await importQxw(xml, { loadDef, venue, smart });
  const show = stabilize(imp, sim);
  show.venue = venue;
  // LightDeck Console: Lampen im Vorrat (Universe ohne Ausgang, ldcapi_pool.cpp) hängen gerade nicht – das Raumbild zeichnet sie nicht
  for (const f of show.fixtures) f.pooled = !!info?.pool && f.universe === info.pool;
  // Funktionsarten, die der Simulator nicht kennt (Kollektion, RGB-Matrix, Show, Audio, Video, Skript, Sequenz):
  // als einfache Kacheln (Start/Stopp), damit sie in Bedienen und Layouts verfügbar sind
  // versteckte Szenen (gebundene Werte einer Sequenz, „… (Werte)“) zeigt function.list nicht – hier auch nicht als Kachel
  if (fnList.length) { const visible = new Set(fnList.map((f) => f.id)); show.functions = show.functions.filter((f) => f.type !== 'scene' || visible.has(f.qlcFid)); }
  const known = new Set(show.functions.map((f) => f.qlcFid));
  for (const f of fnList) {
    if (known.has(f.id)) continue;
    show.functions.push({ id: functionKey(f.id), qlcFid: f.id, type: OTHER_TYPES[f.type] || 'other', qlcType: f.type, name: f.name });
  }
  return { show, extra, report: imp.report };
}

/** IDs auf QLC+-IDs umstellen und gespeicherte Positionen/Optik übernehmen */
function stabilize(imp, sim) {
  const fxMap = new Map(), fnMap = new Map(), grMap = new Map();
  const fixtures = imp.fixtures.map((f) => {
    const id = fixtureKey(f.qlcId);
    fxMap.set(f.id, id);
    const saved = sim.fixtures?.[String(f.qlcId)];
    const out = { ...f, id };
    // Werte der Gerätedefinition merken (Vergleich beim Speichern, siehe DEF_KEYS)
    if (f.qxf) out.defOptics = Object.fromEntries(DEF_KEYS.filter((k) => f[k] !== undefined).map((k) => [k, f[k]]));
    if (saved) {
      if (saved.target === undefined) delete out.target;   // Zielpunkt der ersten Platzierung (Smart-Home-Leisten) nicht zurückholen
      for (const k of VISUAL_KEYS) {
        if (saved[k] === undefined) continue;
        // eigene Kanalbelegung nur, wenn sie zur Kanalzahl in QLC+ passt
        if (k === 'channels' && (!Array.isArray(saved.channels) || saved.channels.length !== f.channels.length)) continue;
        out[k] = saved[k];
      }
      // Fähigkeiten der Kanäle kommen immer aus der Gerätedefinition (werden nicht im Projekt gespeichert)
      if (out.channels !== f.channels) out.channels = out.channels.map((c, i) => (f.channels[i]?.caps ? { ...c, caps: f.channels[i].caps } : c));
    }
    return normalizeFixture(out);
  });
  for (const fn of imp.functions) fnMap.set(fn.id, functionKey(fn.qlcFid));
  const functions = imp.functions.map((fn) => {
    const out = { ...fn, id: fnMap.get(fn.id) };
    if (fn.values) out.values = Object.fromEntries(Object.entries(fn.values).map(([k, v]) => [fxMap.get(k) || k, v]));
    if (fn.steps) out.steps = fn.steps.map((s) => ({ ...s, scene: fnMap.get(s.scene) || s.scene }));
    if (fn.fixtures) out.fixtures = fn.fixtures.map((x) => ({ ...x, id: fxMap.get(x.id) || x.id }));
    return out;
  });
  const groups = normalizeGroups((imp.groups || []).map((g) => {
    const id = Number.isInteger(g.qlcGid) ? groupKey(g.qlcGid) : g.id;
    grMap.set(g.id, id);
    return { ...g, id, fixtures: g.fixtures.map((x) => fxMap.get(x) || x) };
  }));
  return { fixtures, functions, groups };
}

/** Raum und Lampen-Eigenschaften (aus simulatorExtra) auf eine Show übertragen – z. B. noch nicht gespeicherte eigene Änderungen */
export function applySimulatorExtra(show, sim) {
  if (sim.venue) show.venue = sim.venue;
  for (const f of show.fixtures) {
    const saved = sim.fixtures?.[String(f.qlcId)];
    if (!saved) continue;
    for (const k of VISUAL_KEYS) {
      if (k === 'channels') continue;
      if (saved[k] !== undefined) f[k] = saved[k];
      else if (f.defOptics?.[k] !== undefined) f[k] = f.defOptics[k];   // nicht gespeichert = Wert der Gerätedefinition
      else delete f[k];
    }
  }
  return show;
}

/** Raum und Lampen-Eigenschaften für den <LightDeck>-Abschnitt (Schlüssel "simulator") */
export function simulatorExtra(show) {
  const fixtures = {};
  for (const f of show.fixtures) {
    const qlcId = Number.isInteger(f.qlcId) ? f.qlcId : Number(String(f.id).replace(/^fx/, ''));
    if (!Number.isInteger(qlcId)) continue;
    const o = {};
    for (const k of VISUAL_KEYS) {
      if (f[k] === undefined) continue;
      if (DEF_KEYS.includes(k) && f.defOptics?.[k] === f[k]) continue;   // wie in der Gerätedefinition → nicht festschreiben
      o[k] = f[k];
    }
    if (Array.isArray(o.channels)) o.channels = o.channels.map(({ caps, ...c }) => c);   // Fähigkeiten nicht ins Projekt
    fixtures[String(qlcId)] = o;
  }
  return { venue: venueForSave(show.venue), fixtures };   // nicht mehr benutzte 3D-Modelle nicht mitspeichern
}
