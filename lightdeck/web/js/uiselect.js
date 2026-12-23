// LightDeck Console – eigenes Auswahlfeld im Stil der App für Navigations-Auswahlen (Einrichten, Layout, Ablauf).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// uiSelect(select, { acOf? }) legt über ein vorhandenes <select> einen Knopf (role="combobox") mit eigener Liste (role="listbox"):
// - jede Zeile hat links einen Streifen in ihrer Bereichsfarbe (option.dataset.ac, sonst acOf(option), sonst die des <optgroup>);
// - Handy: Liste als Blatt von unten mit großen Zeilen; PC/Tablet: Liste unter dem Knopf;
// - Tastatur: ↑ ↓ Pos1 Ende Bild↑ Bild↓, Enter/Leertaste wählt, Esc schließt, Buchstaben springen (Type-ahead), Tab schließt;
// - Danebentippen schließt.
// Das <select> bleibt im Dokument (unsichtbar) und ist die Quelle der Wahrheit: Optionen, value, change-Ereignis – vorhandener Code und
// Tests (page.select, sel.value = …) arbeiten unverändert. Wählen im eigenen Feld setzt value und löst input + change aus.
import { t } from './i18n.js';

let seq = 0;
let openOne = null;   // gerade offene Liste (nur eine gleichzeitig)
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sheetMode = () => matchMedia('(max-width: 640px)').matches;
const PROTO = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const PROTO_IDX = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');

/**
 * @param {HTMLSelectElement} sel
 * @param {{acOf?: (o: HTMLOptionElement) => string|undefined, title?: string}} [opt]  title: Überschrift im Blatt (Handy)
 * @returns {{refresh: () => void, open: () => void, close: () => void, button: HTMLButtonElement}}
 */
export function uiSelect(sel, opt = {}) {
  if (sel._uisel) return sel._uisel;
  const id = 'uisel' + (++seq);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'uisel-btn';
  btn.setAttribute('role', 'combobox');
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', id + 'l');
  const lab = sel.getAttribute('aria-label') || sel.title || '';
  if (lab) btn.setAttribute('aria-label', lab);
  if (sel.title) btn.title = sel.title;
  btn.innerHTML = '<span class="uisel-cur"></span><span class="uisel-arr" aria-hidden="true">▾</span>';
  sel.classList.add('uisel-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  sel.after(btn);

  const pop = document.createElement('div');
  pop.className = 'uisel-pop';
  pop.hidden = true;
  pop.innerHTML = `<div class="uisel-sheethead"><b>${escHtml(opt.title || lab)}</b><button type="button" class="quiet" data-uiselx aria-label="${escHtml(t('Schließen'))}">✕</button></div>
    <div class="uisel-list" role="listbox" id="${id}l" ${lab ? `aria-label="${escHtml(lab)}"` : ''} tabindex="-1"></div>`;
  const list = pop.querySelector('.uisel-list');
  const bg = document.createElement('div');
  bg.className = 'uisel-bg';
  bg.hidden = true;
  let items = [], active = -1;

  const acOf = (o) => o.dataset.ac || opt.acOf?.(o) || o.parentElement?.dataset?.ac || '';
  /** Knopf zeigt die gewählte Zeile */
  function refresh() {
    const o = sel.options[PROTO_IDX.get.call(sel)];
    const cur = btn.querySelector('.uisel-cur');
    cur.textContent = o ? o.textContent.trim() : '';
    const ac = o ? acOf(o) : '';
    if (ac) btn.dataset.ac = ac; else btn.removeAttribute('data-ac');
    btn.disabled = sel.disabled;
    btn.hidden = sel.hidden;
    if (sel.hasAttribute('translate')) cur.setAttribute('translate', sel.getAttribute('translate'));
    if (!pop.hidden) build();
  }
  // value/selectedIndex von außen (sel.value = …) ändern kein Ereignis aus – hier abfangen, damit der Knopf mitzieht
  Object.defineProperty(sel, 'value', { configurable: true, get() { return PROTO.get.call(this); }, set(v) { PROTO.set.call(this, v); refresh(); } });
  Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return PROTO_IDX.get.call(this); }, set(v) { PROTO_IDX.set.call(this, v); refresh(); } });
  sel.addEventListener('change', refresh);
  new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'label', 'hidden'] });

  function build() {
    items = [];
    const cur = PROTO_IDX.get.call(sel);
    let html = '';
    const row = (o) => {
      const i = items.length; items.push(o);
      const ac = acOf(o);
      return `<div role="option" id="${id}o${i}" data-i="${i}" class="uisel-opt${o.disabled ? ' dis' : ''}" ${ac ? `data-ac="${escHtml(ac)}"` : ''}
        aria-selected="${o.index === cur}" ${o.disabled ? 'aria-disabled="true"' : ''}><span class="uisel-ol">${escHtml(o.textContent.trim())}</span></div>`;
    };
    for (const c of sel.children) {
      if (c.tagName === 'OPTGROUP') {
        html += `<div role="group" aria-label="${escHtml(c.label)}" class="uisel-grp" ${c.dataset.ac ? `data-ac="${escHtml(c.dataset.ac)}"` : ''}><div class="uisel-gl" aria-hidden="true">${escHtml(c.label)}</div>${[...c.children].filter((o) => !o.hidden).map(row).join('')}</div>`;
      } else if (c.tagName === 'OPTION' && !c.hidden) html += row(c);
    }
    list.innerHTML = html;
    if (sel.hasAttribute('translate')) list.setAttribute('translate', sel.getAttribute('translate'));
    const at = items.findIndex((o) => o.index === cur);
    setActive(at >= 0 ? at : items.findIndex((o) => !o.disabled), false);
  }
  function setActive(i, scroll = true) {
    list.querySelector('.uisel-opt.act')?.classList.remove('act');
    active = i;
    const el = i >= 0 ? list.querySelector(`[data-i="${i}"]`) : null;
    if (el) { el.classList.add('act'); btn.setAttribute('aria-activedescendant', el.id); if (scroll) el.scrollIntoView({ block: 'nearest' }); }
    else btn.removeAttribute('aria-activedescendant');
  }
  function place() {
    const sheet = sheetMode();
    pop.classList.toggle('sheet', sheet);
    bg.hidden = !sheet;
    if (sheet) { pop.style.cssText = ''; return; }
    const r = btn.getBoundingClientRect(), vh = innerHeight, vw = innerWidth;
    const below = vh - r.bottom - 8, above = r.top - 8;
    const up = below < 240 && above > below;
    pop.style.cssText = `left:0; min-width:${Math.max(r.width, 220)}px; max-width:${Math.min(460, vw - 16)}px; max-height:${Math.max(160, Math.min(440, up ? above : below))}px;`
      + (up ? `bottom:${vh - r.top + 4}px; top:auto;` : `top:${r.bottom + 4}px; bottom:auto;`);
    pop.style.left = Math.max(8, Math.min(r.left, vw - pop.offsetWidth - 8)) + 'px';
  }
  function open() {
    if (sel.disabled || !pop.hidden) return;
    if (openOne && openOne !== api) openOne.close(false);
    openOne = api;
    // in einem offenen modalen Dialog: Liste in den Dialog hängen (sonst läge sie unter der obersten Ebene)
    const host = btn.closest('dialog[open]') || document.body;
    host.append(bg, pop);
    build();
    pop.hidden = false;
    place();
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('open');
    list.querySelector('.uisel-opt.act')?.scrollIntoView({ block: 'center' });
    if (sheetMode()) list.focus({ preventScroll: true }); else btn.focus({ preventScroll: true });
  }
  function close(focus = true) {
    if (pop.hidden) return;
    pop.hidden = true; bg.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.removeAttribute('aria-activedescendant');
    btn.classList.remove('open');
    if (openOne === api) openOne = null;
    if (focus) btn.focus({ preventScroll: true });
  }
  function choose(i) {
    const o = items[i]; if (!o || o.disabled) return;
    close();
    if (o.index === PROTO_IDX.get.call(sel)) return;
    PROTO_IDX.set.call(sel, o.index);
    refresh();
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const step = (from, d) => {
    for (let i = from + d; i >= 0 && i < items.length; i += d) if (!items[i].disabled) return i;
    return from;
  };
  let typed = '', typedAt = 0;
  function typeAhead(ch) {
    const now = performance.now();
    typed = (now - typedAt > 700 ? '' : typed) + ch.toLowerCase();
    typedAt = now;
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^[^\p{L}\p{N}]+/u, '');
    const q = norm(typed);
    const n = items.length;
    const start = typed.length === 1 ? active + 1 : active;
    for (let k = 0; k < n; k++) {
      const i = (Math.max(0, start) + k) % n;
      if (!items[i].disabled && norm(items[i].textContent.trim()).startsWith(q)) return i;
    }
    return -1;
  }
  function onKey(e) {
    const isOpen = !pop.hidden;
    // Tasten, die das Feld bedient, gehen nicht weiter an die Kurztasten des Pults (Leertaste = alles aus, B = Blackout …) –
    // wie beim <select>, das die Kurztasten ebenfalls auslässt
    if ((e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) || ['ArrowDown', 'ArrowUp', 'Enter', 'Home', 'End', 'PageUp', 'PageDown', 'F4'].includes(e.key)
      || (e.key === 'Escape' && isOpen)) e.stopPropagation();
    if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); if (isOpen) close(); else open(); return; }
    if (!isOpen) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' ', 'F4'].includes(e.key)) { e.preventDefault(); open(); return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && /\S/.test(e.key)) {   /* zu: Buchstabe wählt direkt (wie beim <select>) */
        build(); const i = typeAhead(e.key); if (i >= 0) { e.preventDefault(); choose(i); }
      }
      return;
    }
    const page = Math.max(1, Math.floor(list.clientHeight / 44));
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive(step(active, 1)); break;
      case 'ArrowUp': e.preventDefault(); setActive(step(active, -1)); break;
      case 'Home': e.preventDefault(); setActive(step(-1, 1)); break;
      case 'End': e.preventDefault(); setActive(step(items.length, -1)); break;
      case 'PageDown': e.preventDefault(); { let i = active; for (let k = 0; k < page; k++) i = step(i, 1); setActive(i); } break;
      case 'PageUp': e.preventDefault(); { let i = active; for (let k = 0; k < page; k++) i = step(i, -1); setActive(i); } break;
      case 'Enter': case ' ':
        if (e.key === ' ' && performance.now() - typedAt < 700) { e.preventDefault(); const i = typeAhead(' '); if (i >= 0) setActive(i); break; }
        e.preventDefault(); choose(active); break;
      case 'Escape': e.preventDefault(); e.stopPropagation(); close(); break;
      case 'Tab': close(false); break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { const i = typeAhead(e.key); if (i >= 0) { e.preventDefault(); setActive(i); } }
    }
  }
  btn.addEventListener('click', () => { if (pop.hidden) open(); else close(); });
  btn.addEventListener('keydown', onKey);
  list.addEventListener('keydown', onKey);
  pop.addEventListener('click', (e) => {
    if (e.target.closest('[data-uiselx]')) { close(); return; }
    const o = e.target.closest('.uisel-opt'); if (o) choose(Number(o.dataset.i));
  });
  pop.addEventListener('pointermove', (e) => { const o = e.target.closest('.uisel-opt'); if (o && e.pointerType === 'mouse' && Number(o.dataset.i) !== active) setActive(Number(o.dataset.i), false); });
  bg.addEventListener('click', () => close());
  // Danebentippen schließt (PC-Liste); Blatt: über den Hintergrund
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target) && e.target !== bg) close(false); }, true);
  addEventListener('resize', () => { if (!pop.hidden) place(); });
  document.addEventListener('scroll', (e) => { if (!pop.hidden && !pop.contains(e.target) && !sheetMode()) close(false); }, true);
  // ein Label um das <select> fokussiert beim Antippen den Knopf
  sel.closest('label')?.addEventListener('click', (e) => { if (e.target === sel.closest('label')) { e.preventDefault(); btn.focus(); } });

  const api = { refresh, open, close, button: btn };
  sel._uisel = api;
  refresh();
  return api;
}
