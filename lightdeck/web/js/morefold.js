// LightDeck Console – „Mehr“-Abschnitte (Leitidee des Redesigns: „Das Wichtigste / Mehr / ⋯“): aufklappbar, je Gerät gemerkt.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, „Leitidee“.
//
// Markup: <details class="morefold" data-more="<schlüssel>" [open]><summary>…</summary>…</details> – foldHtml() baut es mit dem
// gemerkten Zustand; das Auf-/Zuklappen merkt sich ein Ereignis-Lauscher für die ganze Seite (localStorage „ldc.more.<schlüssel>“).
const KEY = 'ldc.more.';

/** ist der Abschnitt auf diesem Gerät aufgeklappt? */
export const foldOpen = (key) => localStorage.getItem(KEY + key) === '1';

/**
 * HTML eines „Mehr“-Abschnitts.
 * @param {string} key      Schlüssel (je Gerät gemerkt)
 * @param {string} summary  Kopfzeile (HTML)
 * @param {string} body     Inhalt (HTML)
 * @param {string} [cls]    zusätzliche Klassen
 */
export function foldHtml(key, summary, body, cls = '') {
  return `<details class="morefold ${cls}" data-more="${key}" ${foldOpen(key) ? 'open' : ''}><summary>${summary}</summary><div class="morebody">${body}</div></details>`;
}

// toggle steigt nicht auf – daher in der Einfangphase für die ganze Seite
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d instanceof HTMLDetailsElement && d.dataset.more) localStorage.setItem(KEY + d.dataset.more, d.open ? '1' : '0');
}, true);
