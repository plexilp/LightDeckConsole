// LightDeck Console – gemeinsamer Kern: Werte je Gruppe/Lampe (Farbe, Helligkeit, Weiß/Amber/UV, Programme) → Kanalwerte einer
// Szene, genau wie der Szenen-Editor rechnet (scenes.js: ensureInScene, applyQuick, extraValues, Bereichs-Auswahl caps.js).
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt vom Server (MCP-Werkzeuge create_scene/update_scene/create_song über
// QJSEngine) und von den Tests (erwartete Werte). Regeln für js/core/ (Sprachumfang von QJSEngine/Qt 6.4): siehe colorcore.js.
import { colorValues, colorOf, extraChannelValues, capValue, simEnv, mixWith } from './colorcore.js';

const COLOR_ROLES = ['red', 'green', 'blue', 'cyan', 'magenta', 'yellow', 'colorWheel'];
const has = (sf, role) => sf.channels.some((c) => c.role === role);

/**
 * Ziele auf die Werte einer Szene anwenden (in der angegebenen Reihenfolge: erst Gruppen, dann Ausnahmen je Lampe).
 * @param {{fixture, channel, value}[]} current  bisherige Werte der Szene ([] bei einer neuen)
 * @param {object[]} targets  [{ label, fixtures: [QLC-IDs], hex?, level? (0–255), ex?: { w, a, uv } (0–255), caps?: [{ name }],
 *   chans?: [{ fixture, channel, value }] (schon umgerechnet, z. B. Paletten, Pan/Tilt), clear?: true (Lampen aus der Szene nehmen),
 *   likeGroup?: [QLC-IDs der übrigen Gruppe] (Lampe wieder wie ihre Gruppe) }]
 * @param {{fixtures: {id, name, channels}[], simFx: (qid) => object, colorMix?}} env  fixtures = fixture.list, colorMix = Projekt-Option
 * @returns {{values: {fixture, channel, value}[], warnings: string[]}}  values = vollständige neue Werte (value null = entfernt)
 */
export function applySceneSpec(current, targets, env) {
  const vals = new Map();
  for (const v of current) if (v.value !== null && v.value !== undefined) vals.set(v.fixture + ':' + v.channel, v.value);
  const before = new Map(vals);
  const warnings = [];
  const fxName = (qid) => env.fixtures.find((f) => f.id === qid)?.name || String(qid);
  const byFx = (qid) => { const m = new Map(); for (const [k, v] of vals) { const [f, c] = k.split(':').map(Number); if (f === qid) m.set(c, v); } return m; };
  const warnMissing = (tg, what, list) => {
    if (!list.length) return;
    const n = tg.fixtures.length;
    warnings.push(list.length === n ? `${tg.label}: ${what} – ${n === 1 ? 'the fixture has no such channel' : 'none of its ' + n + ' fixtures has such a channel'}, ignored.`
      : `${tg.label}: ${what} – only ${n - list.length} of ${n} fixtures have it (not: ${list.slice(0, 6).map(fxName).join(', ')}${list.length > 6 ? ' …' : ''}).`);
  };
  for (const tg of targets) {
    const noColor = [], noW = [], noA = [], noUv = [], noCap = [];
    for (const qid of tg.fixtures) {
      const sf = env.simFx(qid), fx = env.fixtures.find((f) => f.id === qid);
      if (!sf || !fx) { warnings.push(`${tg.label}: fixture ${qid} not found, skipped.`); continue; }
      if (tg.clear) { for (let ch = 0; ch < fx.channels; ch++) vals.delete(qid + ':' + ch); continue; }
      let have = byFx(qid);
      // Lampe kommt neu in die Szene: alle Kanäle 0 (wie „Lampen hinzufügen“ im Editor)
      if (!have.size) { for (let ch = 0; ch < fx.channels; ch++) vals.set(qid + ':' + ch, 0); have = byFx(qid); }
      let hex = tg.hex, level = tg.level, ex = tg.ex || null;
      if (tg.likeGroup) {   // „↺ wieder wie die Gruppe“: Farbe der ersten Lampe mit Farbe, Helligkeit der hellsten
        const cols = tg.likeGroup.filter((id) => id !== qid && byFx(id).size && env.simFx(id)).map((id) => colorOf(env.simFx(id), byFx(id)));
        const first = cols.find((c) => c.hasColor);
        if (!cols.length) { warnings.push(`${tg.label}: no other fixture of the group is in the scene, nothing to copy.`); continue; }
        hex = first ? first.hex : undefined;
        level = Math.max(0, ...cols.map((c) => Number(c.level) || 0));
        ex = null;
      }
      const cur = colorOf(sf, have);
      if (hex !== undefined || level !== undefined || ex) {
        if (hex !== undefined && !COLOR_ROLES.some((r) => has(sf, r)) && !(has(sf, 'white') && /^#?f{6}$/i.test(hex))) noColor.push(qid);
        let lv = level;
        if (lv === undefined) { lv = Number(cur.level) || 0; if (hex !== undefined && lv === 0) lv = 255; }   // Farbe auf eine dunkle Lampe: ganz hell
        const h = hex !== undefined ? hex : (cur.hasColor ? cur.hex : '#ffffff');
        colorValues(sf, h, lv, mixWith(env.colorMix, ex)).forEach((v, ch) => { if (v !== null && v !== undefined && ch < fx.channels) vals.set(qid + ':' + ch, v); });
        if (ex) {
          if (ex.w !== undefined && !has(sf, 'white')) noW.push(qid);
          if (ex.a !== undefined && !has(sf, 'amber')) noA.push(qid);
          if (ex.uv !== undefined && !has(sf, 'uv')) noUv.push(qid);
          extraChannelValues(sf, ex, lv).forEach((v, ch) => { if (ch < fx.channels) vals.set(qid + ':' + ch, Math.max(0, Math.min(255, v))); });
        }
      }
      for (const c of tg.chans || []) if (c.fixture === qid && c.channel < fx.channels) vals.set(qid + ':' + c.channel, Math.max(0, Math.min(255, Math.round(c.value))));
      for (const want of tg.caps || []) {
        const n = String(want.name || '').trim().toLowerCase();
        let hit = null;
        sf.channels.forEach((c, ch) => {
          if (hit || !c.caps || (want.channel && String(c.name || '').toLowerCase() !== String(want.channel).toLowerCase())) return;
          let k = c.caps.findIndex((x) => String(x.name || '').toLowerCase() === n);
          if (k < 0) k = c.caps.findIndex((x) => String(x.name || '').toLowerCase().includes(n));
          if (k >= 0) hit = { ch, v: capValue(c.caps, k) };
        });
        if (hit && hit.ch < fx.channels) vals.set(qid + ':' + hit.ch, hit.v); else if (!noCap.includes(qid)) noCap.push(qid);
      }
    }
    warnMissing(tg, 'colour', noColor);
    warnMissing(tg, 'white', noW);
    warnMissing(tg, 'amber', noA);
    warnMissing(tg, 'UV', noUv);
    if (noCap.length) warnMissing(tg, 'program "' + (tg.caps || []).map((c) => c.name).join('", "') + '"', noCap);
  }
  const values = [];
  for (const [k, value] of vals) { const [fixture, channel] = k.split(':').map(Number); values.push({ fixture, channel, value }); }
  for (const k of before.keys()) if (!vals.has(k)) { const [fixture, channel] = k.split(':').map(Number); values.push({ fixture, channel, value: null }); }
  values.sort((a, b) => a.fixture - b.fixture || a.channel - b.channel);
  return { values, warnings };
}

/** wie applySceneSpec, mit Server-Daten (simEnv, für MCP) */
export const applySceneSpecData = (current, targets, data) => applySceneSpec(current, targets, simEnv(data));
