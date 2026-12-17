// LightDeck Console – Lieder erkennen: welcher Ablauf (Chaser) ist ein Lied, welche Funktion gehört als Teil zu einem Lied.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-LIEDER-AUSWAHL.md.
// Quelle: project.extra „songs“ (gepflegt in songs.js). Genutzt in der Ablauf-Liste (cue.js), im Schritt-Editor (stepeditor.js),
// in Einrichten › Abläufe (chasers.js) und in „Alle Funktionen“ (functions.js) – dort sind Lieder mit 🎵 und ihren Teilen markiert.
import { KINDS } from './songs.js';
import { t } from './i18n.js';

let byChaser = new Map();   // Ablauf-ID → { id, title, chaser, notes, lineup, parts: [{ id, name, kind, color, notes }] in der Reihenfolge }
let byFn = new Map();       // Teil-Szene/-Kollektion → { song, part }
let raw = [];               // Lied-Liste, wie sie in project.extra „songs“ steht (für die gruppierten Auswahlfelder, fnselect.js)
const subs = new Set();

/** Lied, dessen Lied-Ablauf diese Funktion ist (oder null) */
export const songOfChaser = (id) => byChaser.get(Number(id)) || null;
/** Lied und Teil, zu dem eine Teil-Szene bzw. -Kollektion gehört (oder null) */
export const songPartOf = (id) => byFn.get(Number(id)) || null;
/** Anzeigename mit 🎵 für Lied-Abläufe und Lied-Teile, sonst der Name */
export function songMark(f) {
  if (!f) return '';
  if (byChaser.has(f.id)) return '🎵 ' + f.name;
  if (byFn.has(f.id)) return '🎵 ' + f.name;
  return f.name;
}
/** Teile eines Lieds als kurze Zeile („Strophe › Refrain › Strophe …“) */
export const partsLine = (song, max = 8) => {
  const names = song.parts.map((p) => p.name || KINDS[p.kind]?.label || '');
  return names.length ? names.slice(0, max).join(' › ') + (names.length > max ? ' …' : '') : t('noch keine Teile');
};
/** die Lied-Liste (project.extra „songs“) zuletzt geladen */
export const songList = () => raw;
/** bei jeder Änderung der Lied-Bibliothek aufrufen */
export function onSongIndex(fn) { subs.add(fn); return () => subs.delete(fn); }

/** Index aus der Lied-Liste (project.extra „songs“) bauen */
export function setSongs(list) {
  const bc = new Map(), bf = new Map();
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== 'object') continue;
    const parts = new Map((s.parts || []).map((p) => [p.id, p]));
    const song = { id: s.id, title: s.title || '', folder: s.folder || '', base: s.base ?? null, chaser: s.chaser,
      notes: typeof s.notes === 'string' ? s.notes : '', lineup: Array.isArray(s.lineup) ? s.lineup : [],   /* Notizen und Besetzung (notes.js) */
      parts: (s.order || []).map((pid) => parts.get(pid)).filter(Boolean).map((p) => ({ id: p.id, name: p.name, kind: p.kind, color: p.color || KINDS[p.kind]?.color || '#56607a', notes: typeof p.notes === 'string' ? p.notes : '' })) };
    if (Number.isInteger(s.chaser)) bc.set(s.chaser, song);
    for (const p of s.parts || []) for (const id of [p.scene, p.coll]) if (Number.isInteger(id)) bf.set(id, { song, part: p.name });
  }
  byChaser = bc; byFn = bf; raw = Array.isArray(list) ? list : [];
  for (const fn of subs) { try { fn(); } catch (e) { console.error(e); } }
}

/** beim Verbinden und bei jeder Änderung von „songs“ (auch von anderen Geräten) neu laden */
export function mountSongIndex(api) {
  let seq = 0;
  const load = async () => {
    const my = ++seq;
    const r = await api.call('project.extra.get', { key: 'songs' }).catch(() => null);
    if (my === seq && r) setSongs(r.value);
  };
  api.on('hello', load);
  api.on('project.extra', (d) => { if (!d?.key || d.key === 'songs') load(); });
  return { load };
}
