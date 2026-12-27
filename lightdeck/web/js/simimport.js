// LightDeck Console – Show aus dem DMX Simulator importieren (Datei „dmx-show.json“ aus dem Simulator).
// Neue Datei für LightDeck Console (Apache-2.0). Weitere Funktionsarten (RGB-Muster, Sequenz, Kollektion, Show) über js/simextras.js.
//
// Ablauf: eigene Gerätedefinitionen in die Bibliothek legen (library.definition.store), aus der Show mit dem
// Export des Simulators ein QLC+-Projekt bauen (sim/qlcexport.js), Raum/Positionen/Layouts als Abschnitt <LightDeck>
// anhängen und das Projekt laden (project.import). Danach prüfen, ob alle Lampen und Funktionen angekommen sind.
import { buildQxw, ensureQlcIds, xmlEscape, needsCustomDef } from '../sim/qlcexport.js';
import { normalizeFixture } from '../sim/fixtures.js';
import { normalizeFunctions, ensureFunctionIds, extraFunctionIds } from '../sim/functions.js';
import { normalizeGroups, ensureGroupIds } from '../sim/groups.js';
import { normalizeVenue } from '../sim/venue.js';
import { normalizeLayouts } from '../sim/layouts.js';
import { simulatorExtra, fixtureKey, functionKey, groupKey } from './show.js';
import { normalizeExtFunctions, ensureExtIds, extFunctionsXml, extProjectExtra, normalizeAudioTriggers, keepWidgets } from './simextras.js';
// i18n.js braucht den Browser (document); unter Node (tests/web_import.test.mjs) bleiben die Texte deutsch
const fillDe = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s);
const { t, tn } = typeof document !== 'undefined' ? await import('./i18n.js')
  : { t: fillDe, tn: (n, one, many, v) => fillDe(n === 1 ? one : many, { n, ...v }) };

/** Show-Objekt aus der Datei holen: direkt die Show oder { show, layouts } */
export function readSimulatorFile(json) {
  const src = json && Array.isArray(json.fixtures) ? json : json?.show;
  if (!src || !Array.isArray(src.fixtures)) throw new Error(t('Keine Show aus dem DMX Simulator (Lampen fehlen).'));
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
  // RGB-Muster, Sequenzen, Kollektionen, Shows (js/simextras.js): IDs hinter allen anderen Funktionen
  show.extFunctions = normalizeExtFunctions(src.functions || [], show);
  ensureExtIds(show.extFunctions, [...extraFunctionIds(show), ...show.functions.map((f) => f.qlcFid)]);
  show.audioTriggers = normalizeAudioTriggers(src.audioTriggers, new Set([...show.functions, ...show.extFunctions].map((f) => f.id)));
  const layouts = keepWidgets(json.layouts || src.layouts || [], normalizeLayouts);
  return { show, layouts };
}

/** Layouts auf die stabilen Schlüssel von LightDeck Console umstellen (Funktionen, Lampen, Gruppen) */
export function remapLayouts(layouts, show) {
  const fn = new Map([...show.functions, ...(show.extFunctions || [])].map((f) => [f.id, functionKey(f.qlcFid)]));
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

/**
 * Gerätedefinitionen aus der Bibliothek mit dem Server abgleichen: QLC+ findet sie nur unter genau dem Namen, den es selbst
 * verwendet (z. B. „Eurolite“ statt „EuroLite“). Fehlt eine Definition, wird aus der Kanalbelegung im Simulator eine eigene.
 * @returns {Promise<string[]>} Namen der Lampen, für die eine eigene Definition angelegt wird
 */
export async function resolveLibrary(api, show) {
  const cache = new Map();
  const replaced = [];
  for (const f of show.fixtures) {
    if (needsCustomDef(f)) continue;
    const key = f.qxf.manufacturer + '\u0000' + f.qxf.model;
    if (!cache.has(key)) cache.set(key, api.call('library.definition.get', { manufacturer: f.qxf.manufacturer, model: f.qxf.model }).catch(() => null));
    const r = await cache.get(key);
    if (r) f.qxf = { ...f.qxf, manufacturer: r.manufacturer, model: r.model };
    else { f.qxf = null; replaced.push(f.name); }
  }
  return replaced;
}

/** Projekt-XML mit <LightDeck>-Abschnitt und die eigenen Gerätedefinitionen bauen (ohne Server, testbar) */
export function buildImport(json, prepared = null) {
  const { show, layouts } = prepared || readSimulatorFile(json);
  const ext = show.extFunctions || [];
  const qlcShow = ext.length ? { ...show, qlcExtra: { ...show.qlcExtra, functions: [...(show.qlcExtra?.functions || []), ...extFunctionsXml(ext, show)] } } : show;
  const { xml, customDefs } = buildQxw(qlcShow, { author: 'LightDeck Console' });
  const extra = { simulator: simulatorExtra(show), layouts: remapLayouts(layouts, show), ...extProjectExtra(show, ext, show.audioTriggers) };
  const section = ` <LightDeck Version="1">${xmlEscape(JSON.stringify(extra))}</LightDeck>\n`;
  const full = xml.replace(/<\/Workspace>\s*$/, section + '</Workspace>\n');
  return { show, layouts: extra.layouts, xml: full, customDefs };
}

const waitFor = (api, event, ms) => new Promise((resolve, reject) => {
  const off = api.on(event, (d) => { off(); clearTimeout(timer); resolve(d); });
  const timer = setTimeout(() => { off(); reject(new Error(t('keine Rückmeldung von LightDeck Console'))); }, ms);
});

/**
 * @param {import('./ldc.js').LdcClient} api  angemeldet als Admin
 * @returns {Promise<{fixtures: number, functions: number, layouts: number, warnings: string[]}>}
 */
export async function importSimulatorShow(api, json) {
  const prepared = readSimulatorFile(json);
  const replaced = await resolveLibrary(api, prepared.show);
  const { show, layouts, xml, customDefs } = buildImport(json, prepared);
  for (const d of customDefs) await api.call('library.definition.store', { filename: d.filename, xml: d.xml });
  await api.subscribe(['project']);
  const loaded = waitFor(api, 'project.state', 20000);
  await api.call('project.import', { xml });
  await loaded;
  // prüfen, was angekommen ist (fehlende Gerätedefinitionen lässt QLC+ beim Laden weg)
  const [fx, fn] = await Promise.all([api.call('fixture.list'), api.call('function.list')]);
  const warnings = [];
  if (replaced.length) warnings.push(tn(replaced.length, '1 Lampe ohne Gerätedefinition in der Bibliothek – eigene Definition aus dem Simulator angelegt: {names}',
    '{n} Lampen ohne Gerätedefinition in der Bibliothek – eigene Definition aus dem Simulator angelegt: {names}', { names: replaced.slice(0, 5).join(', ') + (replaced.length > 5 ? ' …' : '') }));
  const have = new Set(fx.map((f) => f.id));
  const missing = show.fixtures.filter((f) => !have.has(f.qlcId));
  if (missing.length) {
    warnings.push(tn(missing.length, '1 Lampe fehlt (Gerätedefinition nicht in der Bibliothek): {names}', '{n} Lampen fehlen (Gerätedefinition nicht in der Bibliothek): {names}',
      { names: missing.slice(0, 5).map((f) => f.name).join(', ') + (missing.length > 5 ? ' …' : '') }));
  }
  const fnHave = new Set(fn.map((f) => f.id));
  const fnMissing = [...show.functions, ...(show.extFunctions || [])].filter((f) => !fnHave.has(f.qlcFid));
  if (fnMissing.length) warnings.push(tn(fnMissing.length, '1 Funktion fehlt', '{n} Funktionen fehlen'));
  return { fixtures: fx.length, functions: fn.length, layouts: layouts.length, warnings };
}
