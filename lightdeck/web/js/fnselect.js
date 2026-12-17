// LightDeck Console – Auswahlfelder für Funktionen: gruppiert und alphabetisch (überall, wo eine Szene, ein Ablauf … gewählt wird).
// Neue Datei für LightDeck Console (Apache-2.0).
// Reihenfolge der Gruppen: „🎵 Lieder (› Ordner)“ (Lied-Abläufe aus Einrichten › Lieder, nach dem Lied-Ordner), dann je Art
// „Szenen (› Ordner)“, „Abläufe (› Ordner)“, „Sequenzen“, „RGB-Muster“, „Bewegungen“, „Kollektionen“, „Shows“, „Skripte“ … nach dem
// QLC+-Funktionsordner (path), zuletzt die Teil-Szenen/-Kollektionen der Lieder („🎵 Lied-Teile › <Lied>“, auf Wunsch ausgeblendet).
// Innerhalb einer Gruppe nach Namen (natürliche Zahlenfolge, Sprache der Oberfläche).
// Funktionen aus function.list ({ id, name, type: 'Scene', path }) und aus der Show des Pults ({ id, qlcFid, name, type: 'scene' })
// gehen beide; Lieder kommen aus songindex.js (oder ausdrücklich über opts.songs, z. B. gerade frisch geladen).
import { t, locale } from './i18n.js';
import { songList } from './songindex.js';
import { isAiFn, isAiSong } from './aiindex.js';   // „🤖“ vor allem, was der KI-Assistent angelegt hat

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Art in der Schreibweise von QLC+ (function.list); die Show des Pults schreibt sie klein („matrix“ = RGBMatrix) */
const CANON = { scene: 'Scene', chaser: 'Chaser', sequence: 'Sequence', matrix: 'RGBMatrix', rgbmatrix: 'RGBMatrix', efx: 'EFX', collection: 'Collection',
  show: 'Show', script: 'Script', audio: 'Audio', video: 'Video' };
export const canonType = (type) => CANON[String(type || '').toLowerCase()] || String(type || '');
const TYPE_ORDER = ['Scene', 'Chaser', 'Sequence', 'RGBMatrix', 'EFX', 'Collection', 'Show', 'Script', 'Audio', 'Video'];
/** Überschrift je Art */
export function typeLabel(type) {
  switch (canonType(type)) {
    case 'Scene': return t('Szenen');
    case 'Chaser': return t('Abläufe');
    case 'Sequence': return t('Sequenzen');
    case 'RGBMatrix': return t('RGB-Muster');
    case 'EFX': return t('Bewegungen');
    case 'Collection': return t('Kollektionen');
    case 'Show': return t('Shows');
    case 'Script': return t('Skripte');
    case 'Audio': return t('Audio');
    case 'Video': return t('Video');
    default: return t('Funktionen');
  }
}
export const byName = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), locale(), { numeric: true, sensitivity: 'base' });

/**
 * Gruppen einer Funktionsliste (für <select> und für eigene Listen).
 * @param {object[]} fns  Funktionen
 * @param {object} [o]
 * @param {string[]} [o.types]  nur diese Arten (beliebige Schreibweise)
 * @param {(f) => boolean} [o.filter]  zusätzlich filtern
 * @param {boolean} [o.hideSongParts]  Teil-Szenen/-Kollektionen der Lieder weglassen (außer der gewählten)
 * @param {boolean} [o.songGroups=true]  Lied-Abläufe als „🎵 Lieder“ zusammenfassen (sonst unter „Abläufe“)
 * @param {*} [o.selected]  gewählter Wert (bleibt immer sichtbar)
 * @param {object[]} [o.songs]  Lied-Liste wie project.extra „songs“ (Standard: songindex.js)
 * @param {(f) => *} [o.value]  Wert (Standard f.id)
 * @param {(f, song) => string} [o.label]  Anzeige (Standard: „🎵 Lied-Titel“, „🎵 Teil“ bzw. der Name)
 * @param {(f) => string} [o.folder]  Ordner (Standard f.path)
 * @param {(f) => number} [o.qid]  QLC+-Nummer (Standard f.qlcFid ?? f.id)
 * @returns {{ label: string, kind: 'song'|'type'|'part', items: { f, value, label }[] }[]}
 */
export function fnGroups(fns, o = {}) {
  const want = o.types ? new Set(o.types.map(canonType)) : null;
  const value = o.value || ((f) => f.id), folder = o.folder || ((f) => f.path || ''), qid = o.qid || ((f) => Number(f.qlcFid ?? f.id));
  const isSel = (f) => o.selected !== undefined && o.selected !== null && String(value(f)) === String(o.selected);
  const chaserSong = new Map(), partSong = new Map();
  for (const s of (Array.isArray(o.songs) ? o.songs : songList())) {
    if (!s || typeof s !== 'object') continue;
    if (Number.isInteger(s.chaser)) chaserSong.set(s.chaser, s);
    for (const p of s.parts || []) for (const id of [p.scene, p.coll]) if (Number.isInteger(id) && id !== s.base) partSong.set(id, s);
  }
  const groups = new Map();
  const add = (key, sort, label, kind, f, text) => {
    if (!groups.has(key)) groups.set(key, { label, kind, sort, items: [] });
    groups.get(key).items.push({ f, value: value(f), label: text });
  };
  for (const f of fns || []) {
    const type = canonType(f.type);
    if (want && !want.has(type)) continue;
    if (o.filter && !o.filter(f)) continue;
    const id = qid(f);
    const song = o.songGroups !== false && type === 'Chaser' ? chaserSong.get(id) : null;
    const part = !song && partSong.get(id);
    if (song) {
      const k = song.folder || '';
      add('s|' + k, [0, 0, k], '🎵 ' + t('Lieder') + (k ? ' › ' + k : ''), 'song', f, o.label ? o.label(f, song) : (isAiSong(song.id) ? '🤖 ' : '') + '🎵 ' + (song.title || f.name));
    } else if (part) {
      if (o.hideSongParts && !isSel(f)) continue;
      add('p|' + part.id, [2, 0, part.title || ''], '🎵 ' + t('Lied-Teile') + ' › ' + (part.title || ''), 'part', f, o.label ? o.label(f, null) : (isAiFn(id) ? '🤖 ' : '') + '🎵 ' + f.name);
    } else {
      const k = folder(f) || '', ti = TYPE_ORDER.indexOf(type);
      add('t|' + type + '|' + k, [1, ti < 0 ? 99 : ti, k], typeLabel(type) + (k ? ' › ' + k : ''), 'type', f, o.label ? o.label(f, null) : (isAiFn(id) ? '🤖 ' : '') + f.name);
    }
  }
  const out = [...groups.values()].sort((a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1]
    || (a.sort[2] === '' ? -1 : 0) - (b.sort[2] === '' ? -1 : 0) || byName(a.sort[2], b.sort[2]));
  for (const g of out) g.items.sort((a, b) => byName(a.label, b.label));
  return out;
}

/**
 * <option>s für ein Auswahlfeld mit Funktionen, gruppiert (<optgroup>) und alphabetisch.
 * Optionen wie fnGroups, dazu:
 * @param {string} [o.empty]  erste Zeile mit Wert "" (HTML, schon übersetzt), z. B. „– keine –“
 * @param {string} [o.none]  Zeile, wenn die Liste leer ist (nur ohne o.empty)
 * @returns {string} HTML
 */
export function fnOptions(fns, o = {}) {
  const groups = fnGroups(fns, o);
  const opt = (x) => `<option value="${esc(x.value)}" ${o.selected !== undefined && o.selected !== null && String(x.value) === String(o.selected) ? 'selected' : ''}>${esc(x.label)}</option>`;
  const body = groups.map((g) => `<optgroup label="${esc(g.label)}">${g.items.map(opt).join('')}</optgroup>`).join('');
  if (o.empty !== undefined && o.empty !== null) return `<option value="">${o.empty}</option>` + body;
  return body || (o.none ? `<option value="">${o.none}</option>` : '');
}
