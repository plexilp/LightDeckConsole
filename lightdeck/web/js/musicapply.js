// LightDeck Console – Generator für Musik: Vorschläge (core/musicgen.js) über die API v2 anlegen und als Ganzes zurücknehmen.
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt von js/musicassist.js (Live-Musik) und js/musicshow.js (Show aus Datei).
//
// API: scene.create, sequence.create + chaser.steps.set, matrix.create + function.speed.set, collection.create, audio.create/
// video.create, show.create/show.set, project.extra.get/set ("audioTriggers", "layouts", "showMarkers", "showGrid") mit ifRev.
// Ein Lauf ist eine Aktion: geht unterwegs etwas schief, wird alles bisher Angelegte gleich wieder entfernt. Zurücknehmen später:
// der letzte Lauf steht in project.extra "musicGenUndo" { kind, at, name, functions: [IDs], bars: [Regeln], audioBefore, page, show }.
// Entfernt werden nur die eigenen Teile (eigene Funktionen, genau die eigenen Regeln, die eigene Seite) – was inzwischen sonst
// geändert wurde, bleibt.
import { colorValues } from '../sim/functions.js';
import { fnItem, uid } from '../sim/layouts.js';
import { orderSlots, makeSteps, openShutterValue, noFunctionValue } from './core/seqgencore.js';
import { uniqueName, effectSpec, sceneSpec, scenesNeeded, effectsNeeded, showTracks, showMarkers } from './core/musicgen.js';

export const UNDO_KEY = 'musicGenUndo';
const canColor = (f) => (f.channels || []).some((c) => ['red', 'green', 'blue', 'colorWheel', 'cyan', 'dimmer', 'white'].includes(c.role));

/** Gruppen mit Farb-Lampen (für Muster brauchen sie eine QLC+-Gruppe) */
export function colorGroups(st) {
  const fx = new Map((st.show?.fixtures || []).map((f) => [f.id, f]));
  return (st.show?.groups || []).filter((g) => Number.isInteger(g.qlcGid) && g.fixtures.some((id) => fx.get(id) && canColor(fx.get(id))))
    .map((g) => ({ key: g.id, name: g.name, qlcGid: g.qlcGid, fixtures: g.fixtures.filter((id) => fx.get(id) && canColor(fx.get(id))) }));
}
/** Lampen der Gruppen (ohne Gruppen: alle Farb-Lampen), ohne Vorrat */
export function lampsFor(st, groupKeys, lampIds) {
  const all = (st.show?.fixtures || []).filter((f) => canColor(f) && !f.pooled);
  if (lampIds?.length) return all.filter((f) => lampIds.includes(f.id));   /* einzelne Lampen gewählt */
  if (!groupKeys?.length) return all;
  const ids = new Set((st.show.groups || []).filter((g) => groupKeys.includes(g.id)).flatMap((g) => g.fixtures));
  return all.filter((f) => ids.has(f.id));
}

/** Szenen-Werte: Farben reihum je Lampe (von links nach rechts), Shutter offen, Makros aus */
export function sceneValues(lamps, colors, level) {
  const out = [];
  const sorted = [...lamps].sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.z ?? 0) - (b.z ?? 0));
  sorted.forEach((f, i) => {
    const v = colorValues(f, colors[i % colors.length], level);
    f.channels.forEach((c, ch) => {
      let x = v[ch];
      if ((x === null || x === undefined) && c.role === 'strobe') x = openShutterValue(f);
      if ((x === null || x === undefined) && (c.role === 'other' || c.role === 'colorWheel')) x = c.role === 'other' ? noFunctionValue(c) : null;
      if (x !== null && x !== undefined) out.push({ fixture: f.qlcId, channel: ch, value: Math.max(0, Math.min(255, Math.round(x))) });
    });
  });
  return out;
}

/** eine Szene direkt anlegen (Knopf „＋ Szene“ in den Assistenten) – danach im Szenen-Editor fertig bauen */
export async function createScene(ctx, name, lamps, colors, level = 255) {
  const taken = await freshTaken(ctx.api, ctx.st);
  const values = sceneValues(lamps, colors, level);
  if (!values.length) throw new Error('no-lamps');
  return ctx.api.call('scene.create', { name: uniqueName(name, taken), values, autoLayouts: false });
}

/** eine Funktion anlegen; spec aus core/musicgen.js. groups: Schlüssel → { qlcGid }. Gibt die QLC+-ID zurück */
async function createFn(api, spec, { st, lamps, groupOf, rec }) {
  const track = (id) => { rec.functions.push(id); return id; };
  if (spec.kind === 'scene') {
    const values = sceneValues(lamps, spec.colors, spec.level ?? 255);
    if (!values.length) throw new Error('no-lamps');
    return track((await api.call('scene.create', { name: spec.name, values, autoLayouts: false })).id);
  }
  if (spec.kind === 'sequence') {
    if (!lamps.length) throw new Error('no-lamps');
    const sq = track((await api.call('sequence.create', { name: spec.name, fixtures: lamps.map((f) => f.qlcId) })).id);
    const base = lamps.flatMap((f) => f.channels.map((_, ch) => [f.qlcId, ch, 0]));
    const steps = makeSteps({ kind: spec.seqKind, slots: orderSlots(lamps, 'room', null, null), all: lamps, colors: spec.colors, count: 12,
      fadeIn: spec.fade || 0, hold: spec.hold, base, othersOff: true, colorValues, note: spec.name });
    await api.call('chaser.steps.set', { id: sq, steps, runOrder: 'loop' });
    return sq;
  }
  if (spec.kind === 'matrix') {
    const g = groupOf(spec.group);
    if (!g) throw new Error('no-group');
    const m = track((await api.call('matrix.create', { name: spec.name, group: g.qlcGid, algorithm: spec.algorithm, colors: spec.colors, properties: spec.props || {} })).id);
    if (spec.speed) await api.call('function.speed.set', { id: m, duration: spec.speed }).catch(() => {});
    return m;
  }
  if (spec.kind === 'collection') return track((await api.call('collection.create', { name: spec.name, functions: spec.functions })).id);
  throw new Error('unknown kind ' + spec.kind);
}

/** project.extra lesen, ändern, mit ifRev schreiben (zwei Geräte gleichzeitig) */
async function extraUpdate(api, key, fn) {
  for (let i = 0; i < 4; i++) {
    const r = await api.call('project.extra.get', { key });
    const value = fn(r.value === undefined ? null : JSON.parse(JSON.stringify(r.value)));
    if (value === undefined) return;
    try { await api.call('project.extra.set', { key, value, ifRev: r.rev }); return; } catch (e) { if (e.code !== 'conflict' || i === 3) throw e; }
  }
}
const names = (st) => new Set([...(st.fnList || []).map((f) => f.name), ...(st.show?.functions || []).map((f) => f.name)]);
async function freshTaken(api, st) { const l = await api.call('function.list').catch(() => st.fnList || []); return new Set([...l.map((f) => f.name), ...names(st)]); }

/** zuletzt gespeicherter Lauf (oder null) */
export async function lastRun(api) {
  const r = await api.call('project.extra.get', { key: UNDO_KEY }).catch(() => null);
  return r?.value && typeof r.value === 'object' ? r.value : null;
}

/**
 * Live-Vorschlag anlegen (resolveLive()): Funktionen, Regeln für „Licht nach Musik“ (eingeschaltet), Bedienen-Seite.
 * @returns {Promise<{ rec: object, ids: Object<string, number> }>}
 */
export async function applyLive(ctx, r, { groupKeys, lampIds, adopt = [], onStep = () => {} } = {}) {
  const { api, st } = ctx;
  const rec = { kind: 'live', at: Date.now(), name: r.page?.name || '', functions: [], bars: [], audioBefore: null, page: null };
  const ids = {};
  const groups = colorGroups(st), groupOf = (k) => groups.find((g) => g.key === k);
  try {
    const taken = await freshTaken(api, st);
    for (const f of r.functions) {
      onStep(f.name);
      const spec = { ...f, name: uniqueName(f.name, taken) };
      ids[f.key] = await createFn(api, spec, { st, lamps: lampsFor(st, f.groups || groupKeys, lampIds), groupOf, rec });
    }
    const bars = r.triggers.map((tr) => ({ bar: tr.band, function: typeof tr.fn === 'number' ? tr.fn : ids[tr.fn], action: tr.action, min: tr.min, max: tr.max }))
      .filter((b) => Number.isInteger(b.function));
    if (bars.length) {
      await extraUpdate(api, 'audioTriggers', (cur) => {
        const cfg = cur && typeof cur === 'object' ? cur : { enabled: false, bands: r.bands, bars: [] };
        if (!Array.isArray(cfg.bars)) cfg.bars = [];
        rec.audioBefore = { had: !!cur, enabled: !!cfg.enabled, bands: cfg.bands };
        // Anzahl der Bänder wie im Assistenten gewählt; vorhandene Regeln höchstens bis zum letzten Band (wie Einrichten › Licht nach Musik)
        if ([1, 2, 3, 4, 6, 8, 16].includes(r.bands)) cfg.bands = r.bands;
        cfg.bars.forEach((b) => { if (b && Number.isInteger(b.bar)) b.bar = Math.min(b.bar, cfg.bands); });
        const own = bars.map((b) => ({ ...b, bar: Math.min(b.bar, cfg.bands) }));
        cfg.bars.push(...own); cfg.enabled = true;
        rec.bars = own;
        return cfg;
      });
    }
    if (r.page) {
      const page = { id: uid('pg'), name: r.page.name.slice(0, 40) || 'Musik', items: [
        { id: uid('wd'), type: 'audio', label: '', size: 'w' },
        ...r.page.items.map((k) => (typeof k === 'number' ? k : ids[k])).filter(Number.isInteger).map((id) => fnItem('fn' + id, { action: 'toggle' }))] };
      await extraUpdate(api, 'layouts', (cur) => {
        const list = Array.isArray(cur) ? cur : [];
        if (!list.length) { const l = { id: uid('ly'), name: page.name, pages: [page] }; list.push(l); rec.page = { layout: l.id, page: page.id, newLayout: true }; }
        else { list[0].pages = Array.isArray(list[0].pages) ? list[0].pages : []; list[0].pages.push(page); rec.page = { layout: list[0].id, page: page.id, newLayout: false }; }
        return list;
      });
    }
    rec.functions.unshift(...adopt);   // im Assistenten selbst angelegte Szenen gehören zum Lauf (erst nach Erfolg)
    await api.call('project.extra.set', { key: UNDO_KEY, value: rec });
    return { rec, ids };
  } catch (e) {
    await undoRun(ctx, rec).catch(() => {});
    throw e;
  }
}

/**
 * Show-Vorschlag anlegen.
 * @param {object} p  Vorschlag (core/musicgen.js showProposal, ggf. bearbeitet)
 * @param {{ file: string, video: boolean, showName: string, groupKeys: string[], names: object, onStep?: Function }} o
 *   names: { scene(kind), effect(kind), accent, audio, tracks: { music, light, effects, accents }, markers: {…} }
 */
export async function applyShow(ctx, p, o) {
  const { api, st } = ctx;
  const onStep = o.onStep || (() => {});
  const rec = { kind: 'show', at: Date.now(), name: o.showName, functions: [], show: null };
  const groups = colorGroups(st).filter((g) => !o.groupKeys?.length || o.groupKeys.includes(g.key));
  const groupOf = (k) => groups.find((g) => g.key === k);
  const lamps = lampsFor(st, o.groupKeys, o.lampIds);
  try {
    const taken = await freshTaken(api, st);
    // Musik/Video: vorhandene Funktion zur Datei nehmen, sonst anlegen
    const list = await api.call('function.list');
    let audio = null;
    for (const f of list.filter((x) => x.type === (o.video ? 'Video' : 'Audio'))) {
      const g = await api.call('media.get', { id: f.id }).catch(() => null);
      if (g?.file === o.file) { audio = f.id; break; }
    }
    if (audio === null) {
      onStep(o.file);
      audio = (await api.call(o.video ? 'video.create' : 'audio.create', { file: o.file, name: uniqueName(o.names.audio, taken) })).id;
      rec.functions.push(audio);
    }
    const ids = { audio, scenes: {}, effects: {}, accent: null };
    for (const kind of scenesNeeded(p)) {
      const spec = sceneSpec(kind, p.palette, p.mood);
      const name = uniqueName(o.names.scene(kind), taken); onStep(name);
      ids.scenes[kind] = await createFn(api, { kind: 'scene', name, ...spec }, { st, lamps, groupOf, rec });
    }
    for (const kind of effectsNeeded(p)) {
      const spec = effectSpec(kind, p.palette, p.mood, p.beatMs);
      const base = o.names.effect(kind);
      if (spec.kind === 'matrix') {
        if (!groups.length) continue;   // Muster brauchen eine Gruppe
        const parts = [];
        for (const g of groups.slice(0, 4)) {
          const name = uniqueName(groups.length > 1 ? `${base} – ${g.name}` : base, taken); onStep(name);
          parts.push(await createFn(api, { ...spec, name, group: g.key }, { st, lamps, groupOf, rec }));
        }
        ids.effects[kind] = parts.length > 1 ? await createFn(api, { kind: 'collection', name: uniqueName(base, taken), functions: parts }, { st, lamps, groupOf, rec }) : parts[0];
      } else {
        const name = uniqueName(base, taken); onStep(name);
        ids.effects[kind] = await createFn(api, { ...spec, name }, { st, lamps, groupOf, rec });
      }
    }
    if (p.accents.length) ids.accent = await createFn(api, { kind: 'scene', name: uniqueName(o.names.accent, taken), colors: ['#ffffff'], level: 255 }, { st, lamps, groupOf, rec });
    onStep(o.showName);
    const sh = await api.call('show.create', { name: uniqueName(o.showName, taken) });
    rec.functions.push(sh.id); rec.show = sh.id; rec.name = sh.name;
    const tracks = showTracks(p, ids, { names: o.names.tracks });
    await api.call('show.set', { id: sh.id, tracks });
    const markers = showMarkers(p, o.names.markers);
    await extraUpdate(api, 'showMarkers', (cur) => ({ ...(cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {}), [String(sh.id)]: markers }));
    if (p.bpm) await extraUpdate(api, 'showGrid', (cur) => ({ ...(cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {}),
      [String(sh.id)]: { bpm: Math.round(p.bpm * 100) / 100, num: 4, den: 4, offset: Math.round(p.offset) } }));
    rec.functions.unshift(...(o.adopt || []));
    await api.call('project.extra.set', { key: UNDO_KEY, value: rec });
    return { rec, ids, tracks, markers, show: sh };
  } catch (e) {
    await undoRun(ctx, rec).catch(() => {});
    throw e;
  }
}

/** einen Lauf zurücknehmen (eigene Funktionen löschen, eigene Regeln/Seite/Marker entfernen) */
export async function undoRun(ctx, rec) {
  const { api } = ctx;
  if (!rec) return;
  if (Number.isInteger(rec.show)) await api.call('show.stop', { id: rec.show }).catch(() => {});
  for (const id of [...(rec.functions || [])].reverse()) {
    await api.call('function.delete', { id }).catch((e) => { if (e.code !== 'notfound') throw e; });
  }
  if (rec.bars?.length) {
    await extraUpdate(api, 'audioTriggers', (cur) => {
      if (!cur || !Array.isArray(cur.bars)) return undefined;
      const left = [...cur.bars];
      for (const b of rec.bars) {
        const i = left.findIndex((x) => x.bar === b.bar && x.function === b.function && x.action === b.action && x.min === b.min && x.max === b.max);
        if (i >= 0) left.splice(i, 1);
      }
      if (!rec.audioBefore?.had && !left.length) return null;
      // Bänder wie vorher (die Zahl hat der Assistent gesetzt); übrige Regeln höchstens bis zum letzten Band
      const bands = rec.audioBefore?.bands ?? cur.bands;
      return { ...cur, bars: left.map((b) => (b && Number.isInteger(b.bar) ? { ...b, bar: Math.min(b.bar, bands) } : b)), enabled: rec.audioBefore ? rec.audioBefore.enabled : cur.enabled, bands };
    });
  }
  if (rec.page) {
    await extraUpdate(api, 'layouts', (cur) => {
      if (!Array.isArray(cur)) return undefined;
      if (rec.page.newLayout) return cur.filter((l) => l?.id !== rec.page.layout);
      return cur.map((l) => (l?.id === rec.page.layout ? { ...l, pages: (l.pages || []).filter((pg) => pg?.id !== rec.page.page) } : l));
    });
  }
  if (Number.isInteger(rec.show)) {
    for (const key of ['showMarkers', 'showGrid', 'showTracks']) {
      await extraUpdate(api, key, (cur) => {
        if (!cur || typeof cur !== 'object' || !(String(rec.show) in cur)) return undefined;
        const out = { ...cur }; delete out[String(rec.show)];
        return Object.keys(out).length ? out : null;
      });
    }
  }
  const last = await lastRun(api);
  if (last && last.at === rec.at) await api.call('project.extra.set', { key: UNDO_KEY, value: null });
}

