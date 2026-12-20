// LightDeck Console – Schublade (Redesign R4): ein vorhandener Editor öffnet sich über der aktuellen Seite, „✓ Fertig“ schließt
// und man ist wieder genau dort, wo man war (Auswahl, Scrollstand). Tablet/PC: Seitenleiste rechts (~60 % breit), Handy: von unten
// über die ganze Höhe. Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Abschnitt 3.
//
// Allgemein gehalten: openDrawer({ el }) hängt ein beliebiges Element (z. B. #setupScenes, den Szenen-Editor) in die Schublade und beim
// Schließen wieder an seinen Platz zurück – der Editor selbst bleibt derselbe (keine zweite Kopie, gleiche Ereignisse und IDs).
// Auswahl im Raumbild aus einem Editor in der Schublade: Raumbild oben (drawerSlots().stage), Leiste unten (drawerSlots().foot);
// Ereignisse 'ldc:draweropen' / 'ldc:drawerclose' (window) melden Öffnen und Schließen.
import { t } from './i18n.js';

let open = null;   // { wrap, el, mark, onClose, prevFocus }

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Schublade öffnen (eine gleichzeitig – eine offene wird vorher geschlossen).
 * @param {{el: HTMLElement, title: string, ac?: string, hint?: string, onClose?: (how: string) => (void|Promise<void>), beforeClose?: () => Promise<void>}} o
 *   el = Element, das in die Schublade wandert; ac = Bereichsfarbe; hint = kleiner Text unter dem Titel;
 *   beforeClose = vor dem Zurückhängen abwarten (z. B. Werte senden); onClose('done' | 'away') danach
 * @returns {{close: (how?: string) => Promise<void>, body: HTMLElement}}
 */
export function openDrawer(o) {
  if (open) closeDrawer('away');
  const wrap = document.createElement('div');
  wrap.className = 'drawer';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.dataset.ac = o.ac || 'sys';
  wrap.innerHTML = `<div class="drawerbg" data-drawerbg></div>
    <section class="drawerpanel" aria-labelledby="drawerTitle">
      <div class="drawerhead"><div class="drawertitle"><b id="drawerTitle" translate="no">${escHtml(o.title)}</b>${o.hint ? `<small class="muted">${escHtml(o.hint)}</small>` : ''}</div>
        <button type="button" class="primary drawerdone" data-drawerdone>✓ ${t('Fertig')}</button></div>
      <div class="drawerstage" data-drawerstage></div>
      <div class="drawerbody" data-drawerbody></div>
      <div class="drawerfoot" data-drawerfoot></div></section>`;
  const mark = document.createComment('drawer');
  o.el.before(mark);
  wrap.querySelector('[data-drawerbody]').append(o.el);
  o.el.classList.add('indrawer');
  document.body.append(wrap);
  document.body.classList.add('drawer-open');
  const st = { wrap, el: o.el, mark, onClose: o.onClose, beforeClose: o.beforeClose, prevFocus: document.activeElement };
  open = st;
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-drawerdone]') || e.target.matches('[data-drawerbg]')) closeDrawer('done'); });
  window.dispatchEvent(new Event('ldc:draweropen'));
  requestAnimationFrame(() => { wrap.classList.add('shown'); wrap.querySelector('[data-drawerdone]')?.focus({ preventScroll: true }); });
  return { close: (how) => closeDrawer(how || 'done'), body: wrap.querySelector('[data-drawerbody]') };
}

/** offene Schublade schließen: Element zurück an seinen Platz, dann onClose (how: 'done' = Fertig, 'away' = Seite verlassen) */
export async function closeDrawer(how = 'done') {
  const st = open; if (!st) return;
  open = null;
  // zuerst (synchron) melden: z. B. holt lampselect.js Raumbild und Auswahl-Leiste aus der Schublade zurück, bevor sie verschwindet
  window.dispatchEvent(new CustomEvent('ldc:drawerclose', { detail: { how, wrap: st.wrap } }));
  try { await st.beforeClose?.(); } catch { /* Senden scheiterte: Editor meldet es selbst */ }
  st.el.classList.remove('indrawer');
  st.mark.replaceWith(st.el);
  st.wrap.remove();
  document.body.classList.remove('drawer-open');
  if (how === 'done' && st.prevFocus?.isConnected) st.prevFocus.focus?.({ preventScroll: true });
  await st.onClose?.(how);
}

export const drawerOpen = () => !!open;
/**
 * Plätze in der offenen Schublade (oder null): stage = oben über dem Editor (Raumbild beim Auswählen, live.js placeStage),
 * foot = unten fest unter dem scrollenden Inhalt (Auswahl-Leiste und „Kanäle …“, lampselect.js)
 */
export const drawerSlots = () => (open ? { stage: open.wrap.querySelector('[data-drawerstage]'), foot: open.wrap.querySelector('[data-drawerfoot]') } : null);

// Escape schließt (Farbauswahl, Menüs und Dialoge fangen Escape vorher selbst ab)
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !open || document.querySelector('dialog[open], .colorpop:not([hidden]), .ovf.open')) return;
  e.preventDefault(); closeDrawer('done');
});
