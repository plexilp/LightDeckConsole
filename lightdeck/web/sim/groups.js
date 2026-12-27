// Lampengruppen, z. B. „Altar“, „Langhaus“, „Wandfluter“: zum schnellen Auswählen in Fadern, Generator, Effekten und Szenen.
// Werden als QLC+-Gerätegruppen (FixtureGroup) mit exportiert und beim Import übernommen.
// Geändert für LightDeck Console: optionales Raster je Gruppe (grid) für RGB-Muster.
//
// Gruppe: { id, name, fixtures: [Lampen-IDs], qlcGid, grid? }  (grid: Ergänzung von LightDeck Console)

import { headCount } from './fixtures.js';

let seq = 1;
export const newGroupId = () => 'gr' + Date.now().toString(36) + (seq++).toString(36);
export const createGroup = (name, fixtures = []) => ({ id: newGroupId(), name: name || 'Gruppe', fixtures: [...fixtures] });

/** aufräumen: Lampen, die es nicht mehr gibt, entfernen */
export function normalizeGroups(list, fixtures = null) {
  const ids = fixtures ? new Set(fixtures.map((f) => f.id)) : null;
  return (Array.isArray(list) ? list : []).filter((g) => g && typeof g.name === 'string').map((g) => ({
    id: g.id || newGroupId(), name: g.name.slice(0, 60), qlcGid: Number.isInteger(g.qlcGid) ? g.qlcGid : undefined,
    fixtures: [...new Set((g.fixtures || []).map(String))].filter((id) => !ids || ids.has(id)),
    ...(normalizeGrid(g.grid) ? { grid: normalizeGrid(g.grid) } : {}),
  }));
}
/** LightDeck Console: Anordnung im Raster (für RGB-Muster) { w, h, pos: { Lampen-ID: [x, y] } } – ohne: alle Köpfe in einer Reihe */
function normalizeGrid(gr) {
  if (!gr || typeof gr !== 'object' || !gr.pos) return null;
  const w = Math.max(1, Math.min(256, Math.round(+gr.w || 0))), h = Math.max(1, Math.min(256, Math.round(+gr.h || 0))), pos = {};
  for (const [id, p] of Object.entries(gr.pos)) if (Array.isArray(p) && p[0] >= 0 && p[0] < w && p[1] >= 0 && p[1] < h) pos[id] = [Math.round(p[0]), Math.round(p[1])];
  return Object.keys(pos).length ? { w, h, pos } : null;
}

/** Lampen-IDs aus Gruppen und einzelnen Lampen zusammenführen (ohne Doppelte) */
export function resolveFixtures(groups, groupIds = [], fixtureIds = []) {
  const out = new Set(fixtureIds);
  for (const g of groups || []) if (groupIds.includes(g.id)) g.fixtures.forEach((id) => out.add(id));
  return [...out];
}

export function ensureGroupIds(groups) {
  const taken = new Set();
  let next = Math.max(-1, ...groups.map((g) => (Number.isInteger(g.qlcGid) ? g.qlcGid : -1))) + 1;
  for (const g of groups) {
    if (!Number.isInteger(g.qlcGid) || g.qlcGid < 0 || taken.has(g.qlcGid)) g.qlcGid = next++;
    taken.add(g.qlcGid);
  }
}

/** QLC+-Gerätegruppen (innerhalb <Engine>), Format wie QLC+ 4.12.6 (fixturegroup.cpp): Köpfe nebeneinander in einer Reihe */
export function groupsXml(show, esc) {
  const groups = show.groups || [];
  ensureGroupIds(groups);
  const byId = new Map(show.fixtures.map((f) => [f.id, f]));
  const out = [];
  for (const g of groups) {
    const heads = [];
    for (const id of g.fixtures) {
      const f = byId.get(id); if (!f) continue;
      for (let h = 0; h < headCount(f); h++) heads.push([f.qlcId, h]);
    }
    if (!heads.length) continue;
    // Raster (LightDeck Console): einköpfige Lampen an ihren Platz; ohne Raster alle Köpfe in einer Reihe
    const grid = g.grid && g.fixtures.every((id) => !byId.get(id) || (g.grid.pos[id] && headCount(byId.get(id)) === 1)) ? g.grid : null;
    const cells = grid ? heads.map(([fid]) => grid.pos[g.fixtures.find((id) => byId.get(id)?.qlcId === fid)]) : heads.map((_, x) => [x, 0]);
    out.push(`  <FixtureGroup ID="${g.qlcGid}">`, `   <Name>${esc(g.name)}</Name>`, `   <Size X="${grid ? grid.w : heads.length}" Y="${grid ? grid.h : 1}"/>`,
      ...heads.map(([fid, h], i) => `   <Head X="${cells[i][0]}" Y="${cells[i][1]}" Fixture="${fid}">${h}</Head>`), '  </FixtureGroup>');
  }
  return out;
}
