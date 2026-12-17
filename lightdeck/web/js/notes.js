// LightDeck Console – Notizen: Notiz je Funktion (Szene, Ablauf, Effekt …), Anzeige der Lied-Notizen und der Besetzung im Betrieb,
// Schalter „📝 Notizen anzeigen“ je Gerät.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Daten: project.extra „fnNotes“ = { "<Funktions-ID>": "Text" } (Notiz je Funktion; Notizen gelöschter Funktionen räumt jedes
// Bearbeiter-Gerät beim nächsten Laden der Funktionsliste weg). Lied-Notizen und Besetzung stehen im Lied (project.extra „songs“:
// notes, parts[].notes, lineup) – siehe songs.js. Schritt-Notizen (Titel + Notiz) im Schritt selbst – siehe core/notecore.js.
import { t } from './i18n.js';
import { songList } from './songindex.js';
import { splitNote, stepTitle, stepText, joinNote, lineupLine } from './core/notecore.js';

export { splitNote, stepTitle, stepText, joinNote, lineupLine };

const FN_NOTE_MAX = 1000;
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- Schalter je Gerät
const PREF = 'ldc.notes.';
/** Notizen auf diesem Gerät zeigen? scope: 'cue' (Bereich Ablauf, Standard an) */
export function notesShown(scope = 'cue') { return localStorage.getItem(PREF + scope) !== '0'; }
export function setNotesShown(scope, on) {
  localStorage.setItem(PREF + scope, on ? '1' : '0');
  for (const fn of toggleSubs) { try { fn(scope, on); } catch (e) { console.error(e); } }
}
const toggleSubs = new Set();
export function onNotesToggle(fn) { toggleSubs.add(fn); return () => toggleSubs.delete(fn); }

// ---------------------------------------------------------------- Notiz je Funktion (project.extra „fnNotes“)
let fnNotes = {}, rev = null, api = null, bannerFn = null;
const subs = new Set();
/** Notiz einer Funktion ('' = keine) */
export const fnNote = (id) => (id === null || id === undefined ? '' : String(fnNotes[String(id)] || ''));
export function onFnNotes(fn) { subs.add(fn); return () => subs.delete(fn); }
function changed() { for (const fn of subs) { try { fn(); } catch (e) { console.error(e); } } }

/** Lesen-Ändern-Schreiben mit ifRev (zwei Geräte gleichzeitig: nichts geht verloren) */
async function update(mutate) {
  for (let i = 0; i < 4; i++) {
    const r = await api.call('project.extra.get', { key: 'fnNotes' });
    const cur = r.value && typeof r.value === 'object' && !Array.isArray(r.value) ? { ...r.value } : {};
    if (!mutate(cur)) { fnNotes = cur; rev = r.rev; return; }
    try {
      const w = await api.call('project.extra.set', { key: 'fnNotes', value: Object.keys(cur).length ? cur : null, ifRev: r.rev });
      fnNotes = cur; rev = w.rev; changed();
      return;
    } catch (e) { if (e.code !== 'conflict') throw e; }
  }
}
/** Notiz einer Funktion speichern ('' löscht); Notizen gelöschter Funktionen gleich mit wegräumen */
export async function setFnNote(id, text) {
  const v = String(text || '').replace(/\r\n?/g, '\n').replace(/^\s+|\s+$/g, '').slice(0, FN_NOTE_MAX);
  fnNotes = { ...fnNotes }; if (v) fnNotes[String(id)] = v; else delete fnNotes[String(id)];
  changed();
  const alive = await api.call('function.list').then((l) => new Set(l.map((f) => String(f.id)))).catch(() => null);
  await update((cur) => {
    let dirty = false;
    if ((cur[String(id)] || '') !== v) { if (v) cur[String(id)] = v; else delete cur[String(id)]; dirty = true; }
    if (alive) for (const k of Object.keys(cur)) if (!alive.has(k)) { delete cur[k]; dirty = true; }
    return dirty;
  });
}
/** Notizen gelöschter Funktionen wegräumen (nur Bearbeiter dürfen schreiben) */
async function prune(list) {
  if (!['technician', 'admin'].includes(api.role)) return;
  const alive = new Set(list.map((f) => String(f.id)));
  if (!Object.keys(fnNotes).some((k) => !alive.has(k))) return;
  await update((cur) => { let d = false; for (const k of Object.keys(cur)) if (!alive.has(k)) { delete cur[k]; d = true; } return d; }).catch(() => {});
}

/**
 * Notizen laden (beim Verbinden und wenn „fnNotes“ sich ändert) und Notiz-Felder der Editoren bedienen:
 * jedes Element mit data-fnnote="<ID>" (siehe fnNoteField) speichert beim Tippen (verzögert) und beim Verlassen.
 */
export function mountFnNotes(theApi, banner) {
  api = theApi; bannerFn = banner || null;
  let seq = 0;
  const load = async () => {
    const my = ++seq;
    const r = await api.call('project.extra.get', { key: 'fnNotes' }).catch(() => null);
    if (my !== seq || !r) return;
    if (r.rev === rev && rev !== null) return;
    fnNotes = r.value && typeof r.value === 'object' && !Array.isArray(r.value) ? r.value : {};
    rev = r.rev;
    changed();
    refreshFields();
  };
  api.on('hello', load);
  api.on('project.extra', (d) => { if (!d?.key || d.key === 'fnNotes') load(); });
  let pruneTimer = null;
  api.on('function.list', () => { clearTimeout(pruneTimer); pruneTimer = setTimeout(() => api.call('function.list').then(prune).catch(() => {}), 1500); });
  const timers = new Map();
  const flush = (el) => {
    const id = el.dataset.fnnote; clearTimeout(timers.get(id)); timers.delete(id);
    if (fnNote(id) === el.value.trim()) return;
    setFnNote(id, el.value).catch((e) => { if (bannerFn) bannerFn(t('Notiz: {error}', { error: e.message }), 'bad'); });
  };
  document.addEventListener('input', (e) => {
    const el = e.target.closest?.('textarea[data-fnnote]'); if (!el) return;
    clearTimeout(timers.get(el.dataset.fnnote));
    timers.set(el.dataset.fnnote, setTimeout(() => flush(el), 700));
    el.closest('details')?.querySelector('[data-fnnotemark]')?.toggleAttribute('hidden', !el.value.trim());
  });
  document.addEventListener('change', (e) => { const el = e.target.closest?.('textarea[data-fnnote]'); if (el) flush(el); });
  return { load };
}
/** offene Notiz-Felder mit dem neuen Stand füllen (nicht das, in dem gerade getippt wird) */
function refreshFields() {
  for (const el of document.querySelectorAll('textarea[data-fnnote]')) {
    if (el === document.activeElement) continue;
    el.value = fnNote(el.dataset.fnnote);
    el.closest('details')?.querySelector('[data-fnnotemark]')?.toggleAttribute('hidden', !el.value.trim());
  }
}
/** Editor neu zeichnen, ohne ein Notiz-Feld zu stören, in dem gerade getippt wird (Fokus, Text und Auswahl bleiben) */
export function keepNoteFocus(redraw) {
  const ae = document.activeElement;
  const keep = ae && ae.matches?.('textarea[data-fnnote]') ? { id: ae.dataset.fnnote, v: ae.value, a: ae.selectionStart, b: ae.selectionEnd } : null;
  redraw();
  if (!keep) return;
  const el = document.querySelector(`textarea[data-fnnote="${CSS.escape(keep.id)}"]`);
  if (!el || el === document.activeElement) return;
  el.value = keep.v; el.closest('details')?.setAttribute('open', '');
  el.focus(); try { el.setSelectionRange(keep.a, keep.b); } catch { /* egal */ }
}
/** Notiz-Feld für einen Editor („📝 Notiz“ zum Aufklappen; offen, wenn es schon eine Notiz gibt) */
export function fnNoteField(id) {
  if (id === null || id === undefined) return '';
  const v = fnNote(id);
  return `<details class="fnnote" ${v ? 'open' : ''}><summary>📝 ${t('Notiz')} <span class="muted small" data-fnnotemark ${v ? '' : 'hidden'}>●</span></summary>
    <textarea data-fnnote="${escH(id)}" rows="3" maxlength="${FN_NOTE_MAX}" placeholder="${escH(t('z. B. Ton: Mikro 3 an, Hall weg – erscheint im Ablauf bei diesem Schritt'))}" aria-label="${escH(t('Notiz'))}">${escH(v)}</textarea></details>`;
}

// ---------------------------------------------------------------- Lied-Notizen und Besetzung anzeigen
/** Lied aus der Bibliothek (project.extra „songs“) nach ID */
export const songById = (id) => (id ? songList().find((s) => s && s.id === id) || null : null);
/** Lied, dessen Lied-Ablauf die Funktion ist */
export const songByChaser = (fid) => songList().find((s) => s && s.chaser === Number(fid)) || null;
/** hat das Lied Notizen oder eine Besetzung (oder ein Teil Notizen)? */
export const songHasNotes = (s) => !!(s && ((s.notes || '').trim() || (s.lineup || []).length || (s.parts || []).some((p) => (p.notes || '').trim())));
/** Besetzung als Chips („Anna · Gesang · vorne Mitte“) */
export function lineupChips(lineup, esc = escH) {
  const list = (lineup || []).filter((r) => lineupLine(r));
  if (!list.length) return '';
  return `<ul class="lineupchips" aria-label="${esc(t('Besetzung'))}">${list.map((r) => `<li translate="no" ${r.note ? `title="${esc(r.note)}"` : ''}><span class="lu-n">${esc(r.name || '–')}</span>${r.role ? ` · <span class="lu-r">${esc(r.role)}</span>` : ''}${r.place ? ` · <span class="lu-p">${esc(r.place)}</span>` : ''}${r.note ? ` <small class="lu-x">(${esc(r.note)})</small>` : ''}</li>`).join('')}</ul>`;
}
/** Besetzung als eine kurze Zeile („Anna (Gesang), Ben (Gitarre) …“) */
export function lineupSummary(lineup, max = 4) {
  const list = (lineup || []).filter((r) => r.name || r.role);
  const parts = list.slice(0, max).map((r) => (r.name && r.role ? `${r.name} (${r.role})` : r.name || r.role));
  return parts.length ? parts.join(', ') + (list.length > max ? ' …' : '') : '';
}
/**
 * Notiz-Block eines Lieds: Lied-Notizen, Notiz des aktuellen Teils (hervorgehoben), Besetzung.
 * @param {object} s  Lied (Eintrag aus „songs“)
 * @param {string|null} partId  aktueller Teil (oder null)
 * @param {{esc?, lineup?: boolean, compact?: boolean, bare?: boolean}} o  bare: ohne umschließenden Block
 */
export function songNotesHtml(s, partId, o = {}) {
  if (!s) return '';
  const esc = o.esc || escH;
  const p = partId ? (s.parts || []).find((x) => x.id === partId) : null;
  const out = [];
  if (p && (p.notes || '').trim()) out.push(`<div class="nt-part"><b translate="no">${esc(p.name || '')}:</b> <span class="nt-text">${esc(p.notes.trim())}</span></div>`);
  if ((s.notes || '').trim()) out.push(`<div class="nt-song nt-text">${esc(s.notes.trim())}</div>`);
  if (o.lineup !== false) { const c = lineupChips(s.lineup, esc); if (c) out.push(c); }
  if (o.bare) return out.join('');
  return out.length ? `<div class="notesblk${o.compact ? ' compact' : ''}" aria-label="${esc(t('Notizen'))}">${out.join('')}</div>` : '';
}
