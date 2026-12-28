// LightDeck Console – automatisches Layout „Automatisch“ in Bedienen: Seiten aus dem Projekt erzeugen (ohne Bearbeiten).
// Neue Datei für LightDeck Console (Apache-2.0). Rein (kein DOM, keine Texte aus i18n): live.js gibt Funktionen, Gruppen, Lieder
// und „Licht nach Musik“ hinein und bekommt Seiten mit Elementen der bekannten Arten (Knopf, Fader, Überschrift, Elemente aus
// widgets.js) zurück. IDs der Elemente sind stabil (aus Funktions- bzw. Gruppen-ID) – beim Neu-Erzeugen bleiben Fader-Stellungen,
// Tempo und Zustände erhalten. Leere Seiten fehlen (außer „Alle Funktionen“).
//
// Seiten: all (Alle Funktionen, wie bisher mit Filter), moods (Szenen nach Ordnern/Liedern), effects (RGB-Muster, Sequenzen,
// Kollektionen, Bewegungen: Knopf + Fader, ein Tempo-Element), groups (je Gruppe Helligkeits-Fader + Farbe/an-aus),
// cues (Ablauf-Element je Chaser, Show-Element je Show), music (Licht nach Musik + die Ziele der Regeln).

export const AUTO_PAGES = ['all', 'moods', 'effects', 'groups', 'cues', 'music'];
/** Seiten-ID im Layout aus der Art (au-moods …) */
export const autoPageId = (kind) => 'au-' + kind;
const TEMPO = ['matrix', 'sequence', 'efx'];
const EFFECT_ORDER = ['matrix', 'sequence', 'efx', 'collection'];
const NAMES = { scenes: 'Szenen', song: '🎵 {title}', matrix: 'RGB-Muster', sequence: 'Sequenzen', efx: 'Bewegungen', collection: 'Kollektionen',
  chasers: 'Abläufe', shows: 'Shows', targets: 'Was die Musik startet', brightness: 'Helligkeit', color: 'Farbe', audio: 'Licht nach Musik' };
const coll = typeof Intl !== 'undefined' ? new Intl.Collator('de', { numeric: true, sensitivity: 'base' }) : { compare: (a, b) => (a < b ? -1 : a > b ? 1 : 0) };
const byName = (a, b) => coll.compare(a.name || '', b.name || '');

/**
 * @param {object} src
 * @param {{id: string, qlcFid: number, type: string, name: string}[]} src.functions  Funktionen des Show-Modells (st.show.functions)
 * @param {{id: string, name: string, fixtures: string[]}[]} [src.groups]
 * @param {object[]} [src.songs]  project.extra „songs“ (Lieder mit chaser und parts[].scene/coll)
 * @param {{bars?: {function: number}[]}|null} [src.audio]  project.extra „audioTriggers“
 * @param {(f: object) => string} [src.folderOf]  Ordner einer Funktion
 * @param {object} [names]  Überschriften (übersetzt), Schlüssel wie NAMES
 * @returns {{id: string, kind: string, items: object[]}[]}
 */
export function buildAutoPages(src, names = {}) {
  const N = { ...NAMES, ...names };
  const fns = Array.isArray(src?.functions) ? src.functions : [];
  const folderOf = typeof src?.folderOf === 'function' ? src.folderOf : (f) => f.path || '';
  const byQ = new Map(fns.map((f) => [f.qlcFid, f]));
  const pages = [{ id: autoPageId('all'), kind: 'all', items: [] }];
  const label = (pg, key, text) => ({ id: 'aul-' + pg + '-' + key, type: 'label', text: String(text).slice(0, 80) });

  // ---- Stimmungen: Szenen ohne Ordner, dann je Ordner, dann je Lied (Teil-Szenen und -Kollektionen in Lied-Reihenfolge)
  const inSong = new Map();   // QLC+-ID → Lied (erstes)
  const songs = [];
  for (const s of Array.isArray(src?.songs) ? src.songs : []) {
    if (!s || typeof s !== 'object') continue;
    const parts = new Map((s.parts || []).map((p) => [p?.id, p]));
    const order = (Array.isArray(s.order) && s.order.length ? s.order.map((id) => parts.get(id)) : s.parts || []).filter(Boolean);
    const list = [];
    for (const p of order) for (const q of [p.scene, p.coll]) {
      const f = byQ.get(q);
      if (f && (f.type === 'scene' || f.type === 'collection') && !inSong.has(q) && !list.includes(f)) { list.push(f); inSong.set(q, s); }
    }
    if (list.length) songs.push({ title: String(s.title || ''), id: String(s.id ?? songs.length), list });
  }
  const scenes = fns.filter((f) => f.type === 'scene' && !inSong.has(f.qlcFid));
  const folders = new Map();
  for (const f of scenes) { const k = folderOf(f) || ''; if (!folders.has(k)) folders.set(k, []); folders.get(k).push(f); }
  const fkeys = [...folders.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : coll.compare(a, b)));
  const moods = [];
  const sections = fkeys.length + songs.length;
  fkeys.forEach((k, i) => {
    if (sections > 1) moods.push(label('moods', 'f' + i, k || N.scenes));
    for (const f of folders.get(k).sort(byName)) moods.push({ id: 'aum-' + f.id, type: 'fn', fn: f.id, label: '', color: '', size: 's', action: 'default', sw: true });
  });
  songs.sort((a, b) => coll.compare(a.title, b.title)).forEach((s, i) => {
    moods.push(label('moods', 's' + i, N.song.replace('{title}', s.title)));
    for (const f of s.list) moods.push({ id: 'aum-' + f.id, type: 'fn', fn: f.id, label: '', color: '', size: 's', action: 'default', sw: f.type === 'scene' });
  });
  if (moods.length) pages.push({ id: autoPageId('moods'), kind: 'moods', items: moods });

  // ---- Effekte: je Funktion Knopf (Start/Stopp) und Fader (Intensität), oben ein Tempo-Element für alles mit Tempo
  const fx = fns.filter((f) => EFFECT_ORDER.includes(f.type) && !(f.type === 'collection' && inSong.has(f.qlcFid)));
  if (fx.length) {
    const items = [];
    const tempo = fx.filter((f) => TEMPO.includes(f.type)).sort(byName).map((f) => f.id);
    if (tempo.length) items.push({ id: 'aut-tempo', type: 'tempo', label: '', size: 'w', fns: tempo, bpm: 120 });
    const kinds = EFFECT_ORDER.filter((k) => fx.some((f) => f.type === k));
    for (const k of kinds) {
      if (kinds.length > 1 || tempo.length) items.push(label('effects', k, N[k]));
      for (const f of fx.filter((x) => x.type === k).sort(byName)) {
        items.push({ id: 'aue-' + f.id, type: 'fn', fn: f.id, label: '', color: '', size: 's', action: 'toggle', ...(f.type === 'matrix' ? { pv: true } : {}) });
        items.push({ id: 'auf-' + f.id, type: 'fader', kind: 'playback', fn: f.id, fixtures: [], groups: [], label: '', color: '', size: 'w' });
      }
    }
    pages.push({ id: autoPageId('effects'), kind: 'effects', items });
  }

  // ---- Gruppen: Helligkeits-Fader (gemeinsamer Schlüssel je Gruppe, wie jeder Fader „Gruppe“) und Farbe/an-aus
  const groups = (Array.isArray(src?.groups) ? src.groups : []).filter((g) => g && g.id && Array.isArray(g.fixtures) && g.fixtures.length);
  if (groups.length) {
    const items = [];
    for (const g of groups) {   // je Gruppe eine Zeile: Überschrift, Fader, Farbe (Überschriften halten Fader und Farbe nebeneinander)
      if (groups.length > 1) items.push(label('groups', g.id, g.name || ''));
      items.push({ id: 'aug-' + g.id, type: 'fader', kind: 'level', fn: '', fixtures: [], groups: [String(g.id)], label: groups.length > 1 ? N.brightness : '', color: '', size: 'w' });
      items.push({ id: 'auc-' + g.id, type: 'gcolor', label: groups.length > 1 ? N.color : '', size: 'w', group: String(g.id) });
    }
    pages.push({ id: autoPageId('groups'), kind: 'groups', items });
  }

  // ---- Abläufe & Shows: Ablauf-Element je Chaser (alphabetisch), Show-Element je Show
  const chasers = fns.filter((f) => f.type === 'chaser').sort(byName);
  const shows = fns.filter((f) => f.type === 'show').sort(byName);
  if (chasers.length || shows.length) {
    const items = [];
    if (chasers.length && shows.length) items.push(label('cues', 'c', N.chasers));
    for (const f of chasers) items.push({ id: 'auq-' + f.id, type: 'cue', label: '', size: 'b', fn: f.id, steps: true });   // mit Schrittliste (antippen springt)
    if (chasers.length && shows.length) items.push(label('cues', 's', N.shows));
    for (const f of shows) items.push({ id: 'aus-' + f.id, type: 'show', label: '', size: 'b', fn: f.id });
    pages.push({ id: autoPageId('cues'), kind: 'cues', items });
  }

  // ---- Musik: nur, wenn es Regeln gibt – „Licht nach Musik“ an/aus und die Ziele der Regeln als Knöpfe
  const bars = Array.isArray(src?.audio?.bars) ? src.audio.bars : [];
  if (bars.length) {
    const items = [{ id: 'aua-audio', type: 'audio', label: N.audio, size: 'w' }];
    const seen = new Set();
    const targets = [];
    for (const b of bars) { const f = byQ.get(Number(b?.function)); if (f && !seen.has(f.id)) { seen.add(f.id); targets.push(f); } }
    if (targets.length) items.push(label('music', 't', N.targets));
    for (const f of targets) items.push({ id: 'aux-' + f.id, type: 'fn', fn: f.id, label: '', color: '', size: 's', action: 'default', ...(f.type === 'scene' ? { sw: true } : {}) });
    pages.push({ id: autoPageId('music'), kind: 'music', items });
  }
  return pages;
}

/** Signatur der Eingaben: nur neu erzeugen, wenn sie sich ändert (Namen, Arten, Ordner, Gruppen, Lieder, Regeln) */
export function autoSignature(src) {
  const folderOf = typeof src?.folderOf === 'function' ? src.folderOf : (f) => f.path || '';
  return JSON.stringify([
    (src?.functions || []).map((f) => [f.id, f.qlcFid, f.type, f.name, folderOf(f)]),
    (src?.groups || []).map((g) => [g.id, g.name, (g.fixtures || []).length]),
    (Array.isArray(src?.songs) ? src.songs : []).map((s) => [s?.id, s?.title, s?.order, (s?.parts || []).map((p) => [p?.id, p?.scene, p?.coll])]),
    (Array.isArray(src?.audio?.bars) ? src.audio.bars : []).map((b) => b?.function),
  ]);
}

/**
 * Kopie als eigenes, bearbeitbares Layout: „Alle Funktionen“ wird eine Seite mit allen Knöpfen, sonst gleiche Elemente mit neuen IDs.
 * @param {{id, kind, name, items}[]} pages  Seiten mit Namen (name)
 * @param {object[]} functions  alle Funktionen (für „Alle Funktionen“)
 * @param {() => string} uid  neue Element-IDs
 */
export function copyAutoPages(pages, functions, uid) {
  return pages.map((p) => ({
    id: uid('pg'), name: String(p.name || '').slice(0, 40),
    items: p.kind === 'all'
      ? functions.map((f) => ({ id: uid('it'), type: 'fn', fn: f.id, label: '', color: '', size: 's', action: 'default' }))
      : p.items.map(({ sw, pv, ...it }) => ({ ...JSON.parse(JSON.stringify(it)), id: uid(it.type === 'fader' ? 'fa' : it.type === 'fn' || it.type === 'label' ? 'it' : 'wd') })),
  }));
}
