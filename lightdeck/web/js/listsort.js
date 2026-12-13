// LightDeck Console – Sortierung und Suche für Listen in Einrichten (Szenen, RGB-Muster, Bewegungen, Abläufe …).
// Neue Datei für LightDeck Console (Apache-2.0). Die Wahl merkt sich jedes Gerät je Liste (localStorage „ldc.sort.<Liste>“).
// Standard: Name A–Z mit natürlicher Zahlenfolge („Lied 2“ vor „Lied 10“); „Neueste/Älteste zuerst“ nach der Funktionsnummer
// von QLC+ (= Reihenfolge des Anlegens).

const coll = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
export const SORTS = [['name', 'Name A–Z'], ['new', 'Neueste zuerst'], ['old', 'Älteste zuerst']];
const PREF = 'ldc.sort.';

export const sortMode = (key) => { const m = localStorage.getItem(PREF + key); return SORTS.some(([k]) => k === m) ? m : 'name'; };

/** sortierte Kopie; ohne Zahl als ID bleibt bei „neueste/älteste“ die bisherige Reihenfolge (umgedreht bzw. gleich) */
export function sortItems(items, mode = 'name', name = (x) => x.name, id = (x) => x.id) {
  const a = items.map((x, i) => ({ x, i }));
  const num = (o) => { const v = Number(id(o.x)); return Number.isFinite(v) ? v : o.i; };
  if (mode === 'new') a.sort((p, q) => num(q) - num(p));
  else if (mode === 'old') a.sort((p, q) => num(p) - num(q));
  else a.sort((p, q) => coll.compare(String(name(p.x) ?? ''), String(name(q.x) ?? '')) || p.i - q.i);
  return a.map((o) => o.x);
}
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

/**
 * Suche und Sortierung über einer Liste (<ul>) anlegen.
 * @param {HTMLElement} ul  die Liste
 * @param {string} key  Name für die gemerkte Sortierung
 * @param {() => void} onChange  Liste neu zeichnen
 * @returns {{ apply: (items, name?, id?) => any[] }}
 */
export function listTools(ul, key, onChange) {
  let bar = ul.previousElementSibling?.matches?.('.listtools') ? ul.previousElementSibling : null;
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'listtools';
    bar.innerHTML = `<input type="search" data-lq placeholder="Suchen …" aria-label="Liste durchsuchen">
      <select data-ls aria-label="Sortierung">${SORTS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>`;
    ul.before(bar);
    // Liste und Leiste in einer Spalte halten (die Liste steht in einem Raster neben dem Editor)
    const wrap = document.createElement('div');
    wrap.className = 'listwrap';
    bar.before(wrap); wrap.append(bar, ul);
  }
  const q = bar.querySelector('[data-lq]'), s = bar.querySelector('[data-ls]');
  s.value = sortMode(key);
  q.addEventListener('input', () => onChange());
  s.addEventListener('change', () => { localStorage.setItem(PREF + key, s.value); onChange(); });
  return {
    apply(items, name = (x) => x.name, id = (x) => x.id) {
      const t = norm(q.value.trim());
      const shown = t ? items.filter((x) => norm(name(x)).includes(t)) : items;
      return sortItems(shown, s.value, name, id);
    },
    get searching() { return !!q.value.trim(); },
  };
}

/** Optionen eines Auswahlfelds (Abläufe, Shows, Skripte) in der gemerkten Sortierung */
export const sortedFor = (key, items, name, id) => sortItems(items, sortMode(key), name, id);
