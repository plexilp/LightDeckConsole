// Lampengruppen, z. B. „Altar“, „Langhaus“, „Wandfluter“: zum schnellen Auswählen in Fadern, Generator, Effekten und Szenen.
// Werden als QLC+-Gerätegruppen (FixtureGroup) mit exportiert und beim Import übernommen.
//
// Gruppe: { id, name, fixtures: [Lampen-IDs], qlcGid }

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
  }));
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
    out.push(`  <FixtureGroup ID="${g.qlcGid}">`, `   <Name>${esc(g.name)}</Name>`, `   <Size X="${heads.length}" Y="1"/>`,
      ...heads.map(([fid, h], x) => `   <Head X="${x}" Y="0" Fixture="${fid}">${h}</Head>`), '  </FixtureGroup>');
  }
  return out;
}
