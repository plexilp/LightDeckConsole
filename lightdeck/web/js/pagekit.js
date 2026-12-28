// LightDeck Console – Bausteine für den Seiten-Durchgang (Redesign R5): Seitenkopf, ⓘ-Hinweise, leere Zustände mit Anleitung, ⋯-Menüs.
// Neue Datei für LightDeck Console (Apache-2.0). Erklär-Modus (glossary.js): data-tiptitle, data-gterm. Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, „Leitidee“ und Stufe R5.
//
// Leitidee je Seite: **Das Wichtigste** sichtbar (ein Hauptknopf, Kernfelder), **Mehr** aufklappbar (js/morefold.js),
// **⋯** für Seltenes (Duplizieren, Exportieren, Umbenennen, Löschen …) – immer rechts oben im Kopf.
//
//   pageHead({ tip, topic, primary, more, info, extra })   Kopfzeile einer Unterseite: Hauptknopf · ⓘ · … · Info · ⋯
//   edHead({ name, primary, more, tip, topic, extra })      Kopf eines Editors: Name · Hauptaktion · ⓘ · ⋯
//   moreMenu(items, label)                                  „⋯“-Knopf mit Menü (js/overflow.js); items = HTML der Einträge
//   mi(attrs, icon, label, title?, cls?)                    ein Menü-Eintrag (behält IDs/Daten-Attribute für Tests)
//   infoTip(text, topic?)                                   ⓘ-Knopf: antippen zeigt eine kleine Erklärung (+ Link in die Hilfe)
//   emptyCard({ icon, title, text, actions, topic })        freundliche Karte für eine leere Liste
//     (Knopf mit attrs 'data-proxy="#scNew"' löst den vorhandenen Knopf der Seite aus)
// Die ⓘ-Erklärung öffnet ein Klick-Lauscher für die ganze Seite (touchfreundlich: Antippen statt Darüberfahren).
import { t } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** ein Eintrag im ⋯-Menü: attrs = z. B. 'id="scDup"' oder 'data-dup' */
export const mi = (attrs, icon, label, title = '', cls = '') =>
  `<button type="button" role="menuitem" ${attrs}${cls ? ` class="${cls}"` : ''}${title ? ` title="${esc(title)}"` : ''}>${icon} <span class="lbl">${label}</span></button>`;

/** „⋯“-Knopf mit Menü; leer, wenn es keine Einträge gibt */
export function moreMenu(items, label = t('Weitere Aktionen'), o = {}) {
  const html = Array.isArray(items) ? items.filter(Boolean).join('') : items;
  if (!html) return '';
  return `<span class="ovf pgmore"${o.role ? ` data-role="${o.role}"` : ''}><button type="button" class="ovfbtn"${o.id ? ` id="${o.id}"` : ''} aria-haspopup="menu" aria-expanded="false" title="${esc(label)}" aria-label="${esc(label)}">⋯</button>
    <div class="ovfmenu" role="menu" aria-label="${esc(label)}">${html}</div></span>`;
}

/** ⓘ-Knopf mit kurzer Erklärung; topic = Stichwort für „In der Hilfe lesen“ */
export const infoTip = (text, topic = '') =>
  `<button type="button" class="itip" data-tip="${esc(text)}"${topic ? ` data-help="${esc(topic)}"` : ''} aria-label="${esc(t('Erklärung'))}: ${esc(text)}">ⓘ</button>`;

/** Kopfzeile einer Unterseite: [Hauptknopf] [extra] ⓘ ……… [info] ⋯ */
export function pageHead({ primary = '', extra = '', tip = '', topic = '', info = '', more = '', cls = '' } = {}) {
  return `<div class="row pghead ${cls}">${primary}${extra}${tip ? infoTip(tip, topic) : ''}<span class="grow"></span>${info}${more}</div>`;
}

/** Kopf eines Editors: Name · Hauptaktion · ⓘ · ⋯ (rechts oben) */
export function edHead({ name = '', primary = '', extra = '', tip = '', topic = '', more = '', cls = '' } = {}) {
  return `<div class="row edhead ${cls}">${name}${primary}${extra}${tip ? infoTip(tip, topic) : ''}<span class="grow"></span>${more}</div>`;
}

/**
 * Karte „hier ist noch nichts“: was ist das, 1–2 Knöpfe zum Anfangen, Link in die Hilfe.
 * @param {{icon?: string, title: string, text: string, actions?: Array<{attrs: string, label: string, primary?: boolean, title?: string, role?: string}>, topic?: string, cls?: string}} o
 */
export function emptyCard(o) {
  const can = (r) => !r || !window.ldc?.api?.can || window.ldc.api.can(r);   /* Knöpfe, die die Rolle nicht darf, gar nicht zeigen */
  const btns = (o.actions || []).filter((a) => can(a.role)).map((a) => `<button type="button" ${a.attrs}${a.primary ? ' class="primary"' : ''}${a.title ? ` title="${esc(a.title)}"` : ''}>${a.label}</button>`).join('');
  return `<div class="emptycard ${o.cls || ''}" data-emptycard>
    <div class="emptyicon" aria-hidden="true">${o.icon || '✨'}</div>
    <div class="emptytext"><b>${o.title}</b><p>${o.text}</p>
      <div class="emptybtns">${btns}${o.topic ? `<button type="button" class="quiet linkbtn" data-help-topic="${esc(o.topic)}">? ${t('In der Hilfe lesen')}</button>` : ''}</div></div></div>`;
}

// ---------------------------------------------------------------- ⓘ-Erklärung (eine gleichzeitig, am Knopf ausgerichtet)
let pop = null, popFor = null, openedAt = 0;
function closeTip() { pop?.remove(); pop = null; popFor?.setAttribute('aria-expanded', 'false'); popFor = null; }
function openTip(btn) {
  closeTip();
  openedAt = performance.now();
  popFor = btn; btn.setAttribute('aria-expanded', 'true');
  pop = document.createElement('div');
  pop.className = 'itippop'; pop.setAttribute('role', 'tooltip');
  const ac = btn.closest('[data-ac]')?.dataset.ac; if (ac) pop.dataset.ac = ac;
  /* Begriff aus dem Erklär-Modus (js/glossary.js): Titel und Link „Alle Begriffe“ */
  pop.innerHTML = `${btn.dataset.tiptitle ? `<b class="itiptitle">${esc(btn.dataset.tiptitle)}</b>` : ''}<p>${esc(btn.dataset.tip)}</p>${btn.dataset.help ? `<button type="button" class="quiet linkbtn" data-help-topic="${esc(btn.dataset.help)}">? ${t('In der Hilfe lesen')} ›</button>` : ''}${
    btn.dataset.gterm ? `<button type="button" class="quiet linkbtn" data-gloss-open="${esc(btn.dataset.gterm)}">📖 ${t('Alle Begriffe')} ›</button>` : ''}`;
  document.body.append(pop);
  const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, vw - w - 8));
  const top = r.bottom + 6 + h > vh - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6;
  pop.style.left = Math.round(left) + 'px'; pop.style.top = Math.round(top) + 'px';
}
document.addEventListener('click', (e) => {
  const px = e.target.closest?.('[data-proxy]');   /* Knopf in einer leeren Karte löst den eigentlichen Knopf der Seite aus (gleiche Wege, gleiche Tests) */
  if (px) { e.preventDefault(); document.querySelector(px.dataset.proxy)?.click(); return; }
  const gl = e.target.closest?.('[data-gloss-open]');
  if (gl) { e.preventDefault(); const id = gl.dataset.glossOpen; closeTip(); window.ldcGlossary?.(id); return; }
  const h = e.target.closest?.('[data-help-topic]');
  if (h) { e.preventDefault(); const topic = h.dataset.helpTopic; closeTip(); window.ldcHelp?.(topic); return; }
  const b = e.target.closest?.('.itip');
  if (b) { e.preventDefault(); e.stopPropagation(); if (popFor === b) closeTip(); else openTip(b); return; }
  if (pop && !e.target.closest('.itippop')) closeTip();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { const b = popFor; closeTip(); b?.focus(); } }, true);
document.addEventListener('scroll', (e) => { if (pop && !pop.contains(e.target) && performance.now() - openedAt > 400) closeTip(); }, true);   /* nicht gleich nach dem Öffnen: das Antippen kann den Knopf noch ins Bild scrollen */
addEventListener('resize', closeTip);
