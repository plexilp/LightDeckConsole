// LightDeck Console – gemeinsamer Kern der Lieder (Einrichten › Lieder): Teil-Szenen berechnen und ein Lied in QLC+ abbilden.
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt von songs.js (Browser) UND vom Server (MCP-Werkzeuge create_song/
// update_song über QJSEngine, lightdeck/server/ldcmcp_core.cpp) – so entsteht an beiden Stellen genau dasselbe.
// Regeln für js/core/ (Sprachumfang von QJSEngine/Qt 6.4): siehe colorcore.js.
//
// Daten (Projekt, Schlüssel "songs"): siehe songs.js. Abbildung auf QLC+: je Teil mit Änderungen eine Szene „<Lied> › <Teil>“
// (Basis + Änderungen, berechnet), mit Effekten eine Kollektion „<Lied> › <Teil> ✦“, das Lied als Ablauf „Lied: <Titel>“ mit den
// Teilen in der Reihenfolge (Halten ∞, Überblendzeit je Teil), alles im Ordner „Lieder/<Titel>“.
import { colorValues, simEnv } from './colorcore.js';

/** Arten von Teilen: deutsche Grundbezeichnung (Anzeige übersetzt songs.js) und Standardfarbe der Kachel */
export const KIND_DEFS = {
  intro: { label: 'Intro', color: '#6b7a99' },
  verse: { label: 'Strophe', color: '#3b7bd8' },
  prechorus: { label: 'Pre-Chorus', color: '#2aa198' },
  chorus: { label: 'Refrain', color: '#e08a1e' },
  bridge: { label: 'Bridge', color: '#9b59b6' },
  instrumental: { label: 'Instrumental', color: '#3fa34d' },
  outro: { label: 'Outro', color: '#7f8c8d' },
  ending: { label: 'Schluss', color: '#b8433a' },
};
export const ENERGY_STEP = 10;   // Prozent je Stufe
const SCALE_ROLES = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow'];
export const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const normT = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Platzhalter füllen wie i18n.js (für den Server: deutsche Texte ohne Übersetzung) */
export const plainT = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : String(s));

/** hat der Teil Änderungen gegenüber der Basis? */
export const hasChanges = (p) => !!(p.changes?.energy || p.changes?.colors?.length || p.changes?.energies?.some((e) => Number(e.energy)) || p.changes?.chans?.length);
/** Lampen (QLC-IDs) eines Ziels { group } bzw. { fixtures } */
export const targetIds = (c, groups) => (c.group !== undefined && c.group !== null ? (groups.find((g) => g.id === c.group)?.fixtures || []) : (c.fixtures || []));

/**
 * Werte einer Teil-Szene berechnen: Basis-Werte + Farben (je Gruppe/Auswahl) + Energie (alle und je Gruppe/Auswahl) + Kanäle.
 * @param {{fixture, channel, value}[]} baseValues  Werte der Basis-Szene
 * @param {object} changes  part.changes
 * @param {{fixtures: {id, channels}[], groups: {id, fixtures}[], simFx: (qid) => object, colorMix?}} env  colorMix = Projekt-Option „Weiß und Amber automatisch“
 * @returns {Map<string, number>}  "Lampe:Kanal" → Wert
 */
export function computePart(baseValues, changes, env) {
  const vals = new Map();
  for (const v of baseValues) if (v.value !== null && v.value !== undefined) vals.set(v.fixture + ':' + v.channel, v.value);
  const byFx = (qid) => { const m = new Map(); for (const [k, v] of vals) { const [f, c] = k.split(':').map(Number); if (f === qid) m.set(c, v); } return m; };
  for (const c of changes?.colors || []) {
    for (const qid of targetIds(c, env.groups)) {
      const sf = env.simFx(qid), fx = env.fixtures.find((f) => f.id === qid);
      if (!sf || !fx) continue;
      const have = byFx(qid);
      // Helligkeit: eigene, sonst die der Lampe in der Basis (Dimmer bzw. stärkster Farbkanal), dunkle Lampen ganz hell
      let level = c.level;
      if (level === undefined || level === null) {
        const di = sf.channels.findIndex((x) => x.role === 'dimmer');
        level = di >= 0 ? (have.get(di) ?? 0) : Math.max(0, ...sf.channels.map((x, i) => (['red', 'green', 'blue', 'white', 'amber'].includes(x.role) ? have.get(i) ?? 0 : 0)));
        if (!level) level = 255;
      }
      if (!have.size) for (let ch = 0; ch < fx.channels; ch++) vals.set(qid + ':' + ch, 0);
      colorValues(sf, c.hex || '#ffffff', level, env.colorMix).forEach((v, ch) => { if (v !== null && v !== undefined && ch < fx.channels) vals.set(qid + ':' + ch, v); });
    }
  }
  // Energie: Faktor je Lampe = alle × Gruppe/Auswahl (mehrere Einträge für dieselbe Lampe multiplizieren sich)
  const factor = (steps) => Math.max(0, 1 + ((Number(steps) || 0) * ENERGY_STEP) / 100);
  const seen = new Set([...vals.keys()].map((key) => Number(key.split(':')[0])));
  const kOf = new Map();
  if (Number(changes?.energy)) for (const qid of seen) kOf.set(qid, factor(changes.energy));
  for (const en of changes?.energies || []) {
    if (!Number(en.energy)) continue;
    for (const qid of targetIds(en, env.groups)) if (seen.has(qid)) kOf.set(qid, (kOf.get(qid) ?? 1) * factor(en.energy));
  }
  for (const [qid, k] of kOf) {
    if (k === 1) continue;
    const sf = env.simFx(qid); if (!sf) continue;
    const dim = sf.channels.some((x) => x.role === 'dimmer');
    sf.channels.forEach((x, ch) => {
      if (dim ? x.role !== 'dimmer' : !SCALE_ROLES.includes(x.role)) return;
      const key = qid + ':' + ch;
      if (vals.has(key)) vals.set(key, Math.max(0, Math.min(255, Math.round(vals.get(key) * k))));
    });
  }
  // Kanäle (Feld „Kanäle …“ der Auswahl-Leiste): genaue Werte je Kanalart, nach der Energie (so, wie eingestellt)
  for (const c of changes?.chans || []) {
    const v = Math.max(0, Math.min(255, Math.round(Number(c.value) || 0)));
    for (const qid of targetIds(c, env.groups)) {
      const sf = env.simFx(qid), fx = env.fixtures.find((f) => f.id === qid);
      if (!sf || !fx || !sf.channels.some((x) => x.role === c.role)) continue;
      if (![...vals.keys()].some((k) => k.startsWith(qid + ':'))) for (let ch = 0; ch < fx.channels; ch++) vals.set(qid + ':' + ch, 0);
      sf.channels.forEach((x, ch) => { if (x.role === c.role && ch < fx.channels) vals.set(qid + ':' + ch, v); });
    }
  }
  return vals;
}

// ---------------------------------------------------------------- neue Lieder und Teile
/** freier Name für einen neuen Teil („Strophe“, „Strophe 2“ …); label = Anzeige der Art */
export function nextPartName(s, label) {
  const names = new Set(s.parts.map((p) => p.name));
  if (!names.has(label)) return label;
  for (let i = 2; ; i++) if (!names.has(`${label} ${i}`)) return `${label} ${i}`;
}
/** neuen Teil anhängen (wie „＋ Teil“); label = Anzeige der Art */
export function newPart(s, kind, label) {
  const p = { id: uid('p'), kind, name: nextPartName(s, label), color: KIND_DEFS[kind]?.color || '#888888', changes: {}, fadeMs: 2000, effects: [], scene: null, coll: null };
  s.parts.push(p);
  return p;
}
/**
 * neues Lied (noch nicht gespeichert): wie „like“ oder mit Strophe + Refrain in der Reihenfolge S R S R.
 * @param {(kind: string) => string} kindLabel  Anzeige einer Art (übersetzt)
 */
export function buildSong(title, like, base, kindLabel) {
  const s = { id: uid('s'), title: title.slice(0, 120), folder: like?.folder || '', base: like?.base ?? base ?? null, chaser: null, parts: [], order: [] };
  if (like) {
    const map = new Map();
    for (const p of like.parts) { const np = Object.assign(JSON.parse(JSON.stringify(p)), { id: uid('p'), scene: null, coll: null }); map.set(p.id, np.id); s.parts.push(np); }
    s.order = like.order.map((pid) => map.get(pid)).filter(Boolean);
    /* Notizen und Besetzung gehen mit (Teil-Notizen stecken schon in den kopierten Teilen) */
    if (typeof like.notes === 'string' && like.notes) s.notes = like.notes;
    if (Array.isArray(like.lineup) && like.lineup.length) s.lineup = JSON.parse(JSON.stringify(like.lineup));
  } else {
    const v = newPart(s, 'verse', kindLabel('verse')), c = newPart(s, 'chorus', kindLabel('chorus'));
    s.order = [v.id, c.id, v.id, c.id];
  }
  return s;
}
/** Stimmung, die keine Szene ist (Ablauf, RGB-Muster, Bewegung …), als Effekt in alle Teile eines neuen Lieds übernehmen */
export function applyLook(s, look) {
  if (look === null || look === undefined || !Number.isInteger(look)) return s;
  for (const p of s.parts) if ((p.effects || []).indexOf(look) < 0) p.effects = (p.effects || []).concat([look]);
  return s;
}
/** Funktionen, die zu einem Lied gehören (Lied-Ablauf, Teil-Szenen, Kollektionen – nicht die Basis) */
export const ownIds = (s) => new Set([s.chaser].concat(...s.parts.map((p) => [p.scene, p.coll])).filter((x) => x !== null && x !== undefined));

// ---------------------------------------------------------------- in QLC+ abbilden (Teil-Szenen, Kollektionen, Lied-Ablauf)
/**
 * Ein Lied in QLC+ abbilden – als Generator: liefert API-Aufrufe { method, params, soft } und bekommt deren Ergebnis zurück
 * (soft: Fehler egal, Ergebnis undefined). Der Browser treibt ihn mit await api.call, der Server direkt mit der API v2.
 * Teil-Szenen neu berechnen (nur geänderte Werte schreiben), Kollektionen, Lied-Ablauf, Namen und Ordner nachführen.
 * @param {object} s  Lied (wird geändert: p.scene, p.coll, s.chaser)
 * @param {{t: Function, env: () => object, setFns?: (fns) => void}} ctx  t = Übersetzung („Lieder“, „Lied: {title}“);
 *   env() wie computePart (zum Zeitpunkt der Berechnung); setFns bekommt die aktuelle Funktionsliste (wird hier fortgeschrieben)
 * @returns {boolean} true = Lied-Eintrag geändert (neue/entfernte Funktionen) – dann speichern
 */
export function* materializeSteps(s, ctx) {
  const t = ctx.t;
  const fns = yield { method: 'function.list' };
  if (ctx.setFns) ctx.setFns(fns);
  const exists = (id, type) => fns.some((f) => f.id === id && (!type || f.type === type));
  const folderPath = () => (t('Lieder') + '/' + String(s.title || '').replace(/\//g, '-')).slice(0, 110);
  const uniqueName = (want, ownId) => {
    const taken = new Set(fns.filter((f) => f.id !== ownId).map((f) => f.name));
    let n = want.slice(0, 120);
    for (let i = 2; taken.has(n); i++) n = `${want.slice(0, 110)} (${i})`;
    return n;
  };
  function* ensureName(id, want) {
    const f = fns.find((x) => x.id === id);
    if (!f || f.name === want || f.name.startsWith(want + ' (')) return;
    const name = uniqueName(want, id);
    yield { method: 'function.rename', params: { id, name } }; f.name = name;
  }
  function* ensurePath(id) {
    const f = fns.find((x) => x.id === id), path = folderPath();
    if (f && (f.path || '') !== path) { yield { method: 'function.path.set', params: { id, path }, soft: true }; f.path = path; }
  }
  function* create(method, want, params) {
    const name = uniqueName(want);
    const r = yield { method, params: Object.assign({ name }, params) };
    fns.push({ id: r.id, name: r.name || name, type: method === 'scene.create' ? 'Scene' : method === 'collection.create' ? 'Collection' : 'Chaser', path: '' });
    yield* ensurePath(r.id);
    return r.id;
  }
  let changed = false;
  const base = exists(s.base, 'Scene') ? yield { method: 'scene.get', params: { id: s.base } } : null;
  for (const p of s.parts) {
    const title = `${s.title} › ${p.name}`;
    // Teil-Szene
    if (hasChanges(p)) {
      if (!base) continue;   // ohne Basis nichts berechnen (die Teil-Szene bleibt, wie sie ist)
      const want = computePart(base.values, p.changes, ctx.env());
      const values = [...want].map(([k, value]) => { const [fixture, channel] = k.split(':').map(Number); return { fixture, channel, value }; });
      if (exists(p.scene, 'Scene')) {
        const have = yield { method: 'scene.get', params: { id: p.scene } };
        const old = new Map(have.values.map((v) => [v.fixture + ':' + v.channel, v.value]));
        const diff = values.filter((v) => old.get(v.fixture + ':' + v.channel) !== v.value);
        for (const k of old.keys()) if (!want.has(k)) { const [fixture, channel] = k.split(':').map(Number); diff.push({ fixture, channel, value: null }); }
        if (diff.length) yield { method: 'scene.values.set', params: { id: p.scene, values: diff } };
        yield* ensureName(p.scene, title);
      } else { p.scene = yield* create('scene.create', title, { values, autoLayouts: false }); changed = true; }   /* berechnet: nicht in Layouts mit „Neue Szenen hierher“ */
    } else if (p.scene !== null && p.scene !== undefined) {
      if (exists(p.scene)) yield { method: 'function.delete', params: { id: p.scene }, soft: true };
      p.scene = null; changed = true;
    }
    // Effekte → Kollektion aus Teil-Szene (bzw. Basis) und Effekten
    const effects = (p.effects || []).filter((id) => exists(id));
    const main = p.scene ?? (base ? base.id : null);
    if (effects.length) {
      const list = (main !== null ? [main] : []).concat(effects);
      if (exists(p.coll, 'Collection')) { yield { method: 'collection.update', params: { id: p.coll, functions: list } }; yield* ensureName(p.coll, title + ' ✦'); }
      else { p.coll = yield* create('collection.create', title + ' ✦', { functions: list }); changed = true; }
    } else if (p.coll !== null && p.coll !== undefined) {
      if (exists(p.coll)) yield { method: 'function.delete', params: { id: p.coll }, soft: true };
      p.coll = null; changed = true;
    }
  }
  // Lied-Ablauf: Teile in der Reihenfolge, Halten ∞, Überblendzeit je Teil
  const steps = [];
  for (const pid of s.order) {
    const p = s.parts.find((x) => x.id === pid); if (!p) continue;
    const fn = p.coll ?? p.scene ?? (base ? base.id : null);
    if (fn !== null && fn !== undefined) { const fade = Math.max(0, Number(p.fadeMs) || 0); steps.push({ function: fn, note: p.name, fadeIn: fade, fadeOut: fade, hold: null }); }   /* Ausblenden (Stopp) wie Einblenden */
  }
  const cname = t('Lied: {title}', { title: s.title });
  if (exists(s.chaser, 'Chaser')) {
    yield { method: 'chaser.steps.set', params: { id: s.chaser, steps, runOrder: 'single' } };
    yield* ensureName(s.chaser, cname);
  } else { s.chaser = yield* create('chaser.create', cname, { steps }); changed = true; }
  for (const id of ownIds(s)) yield* ensurePath(id);
  return changed;
}

/**
 * Generator (materializeSteps) mit einer synchronen API treiben (Server). call(method, params) liefert das Ergebnis oder
 * wirft einen Fehler; bei soft wird der Fehler verschluckt.
 */
export function driveSync(gen, call) {
  let r = gen.next();
  while (!r.done) {
    const op = r.value;
    let res, err = null;
    try { res = call(op.method, op.params || {}); } catch (e) { err = e; }
    if (err && !op.soft) r = gen.throw(err);
    else r = gen.next(err ? undefined : res);
  }
  return r.value;
}

/** Kontext für materializeSteps im Server: deutsche Namen („Lieder/…“, „Lied: …“), Umgebung aus Server-Daten (simEnv) */
export function serverContext(data) {
  const env = simEnv(data);
  return { t: plainT, env: () => env };
}
/** Anzeige einer Art im Server (deutsch) */
export const kindLabelDe = (kind) => KIND_DEFS[kind]?.label || 'Teil';
/** neues Lied im Server (wie „＋ Lied“): Strophe + Refrain, S R S R – oder ohne Teile (parts selbst angeben) */
export const buildSongDe = (title, base, empty) => {
  const s = buildSong(title, null, base, kindLabelDe);
  if (empty) { s.parts = []; s.order = []; }
  return s;
};
/** Teil anhängen im Server (Standardwerte wie „＋ Teil“) */
export function addPartDe(s, kind) { return newPart(s, KIND_DEFS[kind] ? kind : 'verse', kindLabelDe(KIND_DEFS[kind] ? kind : 'verse')); }
/** neues Lied im Server mit Teilen der angegebenen Arten (leer = Strophe + Refrain, S R S R wie „＋ Lied“) */
export function buildSongSpec(title, base, kinds) {
  const s = buildSong(title, null, base, kindLabelDe);
  if (kinds && kinds.length) {
    s.parts = []; s.order = [];
    for (const k of kinds) addPartDe(s, k);
    s.order = s.parts.map((p) => p.id);
  }
  return s;
}
/** Kopie eines Lieds im Server (wie „Lied kopieren“): gleiche Teile/Reihenfolge/Basis/Ordner, neue IDs, ohne Funktionen */
export function copySongSpec(like, title) { return buildSong(title, like, null, kindLabelDe); }
/** Teil anhängen im Server, gibt das ganze Lied zurück (JSON hin und zurück) */
export function songAddPart(s, kind) { addPartDe(s, kind); return s; }
