// LightDeck Console – Show aus dem DMX Simulator importieren (Datei „dmx-show.json“ aus dem Simulator).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Ablauf: eigene Gerätedefinitionen in die Bibliothek legen (library.definition.store), aus der Show mit dem
// Export des Simulators ein QLC+-Projekt bauen (sim/qlcexport.js), Raum/Positionen/Layouts als Abschnitt <LightDeck>
// anhängen und das Projekt laden (project.import). Danach prüfen, ob alle Lampen und Funktionen angekommen sind.
import { buildQxw, ensureQlcIds, xmlEscape } from '../sim/qlcexport.js';
import { normalizeFixture } from '../sim/fixtures.js';
import { normalizeFunctions, ensureFunctionIds, extraFunctionIds } from '../sim/functions.js';
import { normalizeGroups, ensureGroupIds } from '../sim/groups.js';
import { normalizeVenue } from '../sim/venue.js';
import { normalizeLayouts } from '../sim/layouts.js';
import { simulatorExtra, fixtureKey, functionKey, groupKey } from './show.js';

/** Show-Objekt aus der Datei holen: direkt die Show oder { show, layouts } */
export function readSimulatorFile(json) {
  const src = json && Array.isArray(json.fixtures) ? json : json?.show;
  if (!src || !Array.isArray(src.fixtures)) throw new Error('Keine Show aus dem DMX Simulator (Lampen fehlen).');
  const show = {
    ...src,
    fixtures: src.fixtures.map(normalizeFixture),
    functions: normalizeFunctions(src.functions || []),
    groups: normalizeGroups(src.groups || [], src.fixtures),
    venue: normalizeVenue(src.venue || null),
  };
  ensureQlcIds(show.fixtures);
  ensureFunctionIds(show.functions, extraFunctionIds(show));
  ensureGroupIds(show.groups);
  const layouts = normalizeLayouts(json.layouts || src.layouts || []);
  return { show, layouts };
}

/** Layouts auf die stabilen Schlüssel von LightDeck Console umstellen (Funktionen, Lampen, Gruppen) */
export function remapLayouts(layouts, show) {
  const fn = new Map(show.functions.map((f) => [f.id, functionKey(f.qlcFid)]));
  const fx = new Map(show.fixtures.map((f) => [f.id, fixtureKey(f.qlcId)]));
  const gr = new Map(show.groups.map((g) => [g.id, groupKey(g.qlcGid)]));
  return layouts.map((l) => ({
    ...l,
    pages: l.pages.map((p) => ({
      ...p,
      items: p.items.map((it) => ({
        ...it,
        ...(it.fn !== undefined ? { fn: fn.get(it.fn) || it.fn } : {}),
        ...(Array.isArray(it.fixtures) ? { fixtures: it.fixtures.map((x) => fx.get(x) || x) } : {}),
        ...(Array.isArray(it.groups) ? { groups: it.groups.map((x) => gr.get(x) || x) } : {}),
      })),
    })),
  }));
}

/** Projekt-XML mit <LightDeck>-Abschnitt und die eigenen Gerätedefinitionen bauen (ohne Server, testbar) */
export function buildImport(json) {
  const { show, layouts } = readSimulatorFile(json);
  const { xml, customDefs } = buildQxw(show, { author: 'LightDeck Console' });
  const extra = { simulator: simulatorExtra(show), layouts: remapLayouts(layouts, show) };
  const section = ` <LightDeck Version="1">${xmlEscape(JSON.stringify(extra))}</LightDeck>\n`;
  const full = xml.replace(/<\/Workspace>\s*$/, section + '</Workspace>\n');
  return { show, layouts: extra.layouts, xml: full, customDefs };
}

const waitFor = (api, event, ms) => new Promise((resolve, reject) => {
  const off = api.on(event, (d) => { off(); clearTimeout(t); resolve(d); });
  const t = setTimeout(() => { off(); reject(new Error('keine Rückmeldung von LightDeck Console')); }, ms);
});

/**
 * @param {import('./ldc.js').LdcClient} api  angemeldet als Admin
 * @returns {Promise<{fixtures: number, functions: number, layouts: number, warnings: string[]}>}
 */
export async function importSimulatorShow(api, json) {
  const { show, layouts, xml, customDefs } = buildImport(json);
  for (const d of customDefs) await api.call('library.definition.store', { filename: d.filename, xml: d.xml });
  await api.subscribe(['project']);
  const loaded = waitFor(api, 'project.state', 20000);
  await api.call('project.import', { xml });
  await loaded;
  // prüfen, was angekommen ist (fehlende Gerätedefinitionen lässt QLC+ beim Laden weg)
  const [fx, fn] = await Promise.all([api.call('fixture.list'), api.call('function.list')]);
  const warnings = [];
  const have = new Set(fx.map((f) => f.id));
  const missing = show.fixtures.filter((f) => !have.has(f.qlcId));
  if (missing.length) warnings.push(`${missing.length} Lampen fehlen (Gerätedefinition nicht in der Bibliothek): ${missing.slice(0, 5).map((f) => f.name).join(', ')}${missing.length > 5 ? ' …' : ''}`);
  const fnHave = new Set(fn.map((f) => f.id));
  const fnMissing = show.functions.filter((f) => !fnHave.has(f.qlcFid));
  if (fnMissing.length) warnings.push(`${fnMissing.length} Funktionen fehlen`);
  return { fixtures: fx.length, functions: fn.length, layouts: layouts.length, warnings };
}
