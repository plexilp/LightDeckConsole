// LightDeck Console – Tablet/Handy (auch Android Chrome): langes Drücken markiert keinen Text und öffnet kein Kontextmenü des Browsers.
// Neue Datei für LightDeck Console (Apache-2.0). Ergänzt die CSS-Regeln in css/live.css (user-select, -webkit-touch-callout):
// Android Chrome markiert bei langem Drücken je nach Version/WebView trotzdem Wörter und zeigt das Menü (Kopieren, Suchen …).
// Eingabefelder, Textbereiche, contenteditable, Hilfe (.helpdoc), Protokoll (.logwrap), code.sel und .selectable bleiben markierbar.
// Eigene Kontextmenüs der App (z. B. Kacheln im Layout) hören weiter auf „contextmenu“ – hier wird nur das Browser-Menü verhindert.
const EDITABLE = 'input:not([type=range]):not([type=color]):not([type=checkbox]):not([type=radio]):not([type=button]), textarea, [contenteditable], [contenteditable] *, .helpdoc, .helpdoc *, .logwrap, .logwrap *, code.sel, .selectable, .selectable *';
/** darf an dieser Stelle Text markiert werden? */
export const selectableAt = (el) => !!(el && el.nodeType === 1 ? el : el?.parentElement)?.closest?.(EDITABLE);

export function mountTouchGuard(doc = document) {
  let touch = false;   // letzte Berührung mit dem Finger (Maus: Rechtsklick-Menü bleibt am PC, z. B. „Untersuchen“)
  doc.addEventListener('pointerdown', (e) => { touch = e.pointerType === 'touch' || e.pointerType === 'pen'; }, { capture: true, passive: true });
  doc.addEventListener('touchstart', () => { touch = true; }, { capture: true, passive: true });
  // Markieren beginnt nur in Eingaben und markierbaren Bereichen
  doc.addEventListener('selectstart', (e) => { if (!selectableAt(e.target)) e.preventDefault(); }, { capture: true });
  // langes Drücken mit dem Finger: kein Browser-Menü außerhalb von Eingaben (die App-Menüs bekommen das Ereignis trotzdem)
  doc.addEventListener('contextmenu', (e) => { if (touch && !selectableAt(e.target)) e.preventDefault(); }, { capture: true });
  // schon markierter Text außerhalb von Eingaben (z. B. durch einen Doppeltipp) wird beim nächsten Antippen aufgehoben
  doc.addEventListener('pointerup', (e) => {
    if (!touch || selectableAt(e.target)) return;
    const sel = doc.getSelection?.();
    if (sel && !sel.isCollapsed && !selectableAt(sel.anchorNode)) sel.removeAllRanges();
  }, { capture: true, passive: true });
}
