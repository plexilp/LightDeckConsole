// LightDeck Console – Absprung-Chips (Redesign R3): „Szene „Warm“ ↗“ öffnet den passenden Editor mit diesem Eintrag.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Abschnitt 2 und Stufe R3.
//
// Ein Chip ist ein Knopf mit data-jump='{"fn":12}' (bzw. {"song":"…","part":"…"}, {"group":3}, {"fixture":5}, {"sub":"scenes"}).
// Den Klick fängt orient.js für die ganze Seite ab: merkt sich, wo man war (Rückweg-Chip), und springt.
// data-jumpsel statt data-jump: Ziel ist die Funktion, die im Auswahlfeld daneben gerade gewählt ist (Schritt-Editor).
import { t } from './i18n.js';

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Bereichsfarbe (data-ac) je QLC+-Funktionsart */
export const AC_OF_TYPE = { Scene: 'scene', Chaser: 'cue', Sequence: 'cue', Collection: 'cue', RGBMatrix: 'fx', EFX: 'fx', Show: 'show', Audio: 'show', Video: 'show', Script: 'sys' };
/** kurzer Name der Art für den Chip */
export function kindWord(type) {
  return ({ Scene: t('Szene'), Chaser: t('Ablauf'), Sequence: t('Sequenz'), Collection: t('Kollektion'), RGBMatrix: t('RGB-Muster'), EFX: t('Bewegung'),
    Show: t('Show'), Audio: t('Audio'), Video: t('Video'), Script: t('Skript'), song: t('Lied'), group: t('Gruppe'), fixture: t('Gerät') })[type] || t('Funktion');
}

/**
 * HTML eines Absprung-Chips.
 * @param {object} target  {fn} | {song, part?} | {group} | {fixture} | {sub}
 * @param {string} name    Name des Ziels (wird escaped)
 * @param {string} type    Art (QLC+-Typ oder 'song'/'group'/'fixture') – bestimmt Wort und Farbe
 * @param {{attrs?: string, short?: boolean}} [o]  short: nur „↗“ (mit Name als Beschriftung für Screenreader)
 */
export function jumpChip(target, name, type, o = {}) {
  const ac = AC_OF_TYPE[type] || ({ song: 'song', group: 'room', fixture: 'room' })[type] || 'sys';
  const label = t('{kind} „{name}“', { kind: kindWord(type), name: escHtml(name) });
  const title = t('{what} öffnen', { what: label });
  return `<button type="button" class="jchip${o.short ? ' short' : ''}" data-ac="${ac}" data-jump='${escHtml(JSON.stringify(target))}' title="${title}"${o.short ? ` aria-label="${title}"` : ''} ${o.attrs || ''}>${o.short ? '' : `<span translate="no">${label}</span> `}↗</button>`;
}

/** Chip, der in ein vorhandenes Element (Knopf) geschrieben wird – für statische Dialoge in index.html */
export function setJumpChip(btn, target, name, type) {
  if (!btn) return;
  if (!target) { btn.hidden = true; btn.removeAttribute('data-jump'); return; }
  const tmp = document.createElement('div');
  tmp.innerHTML = jumpChip(target, name, type);
  const src = tmp.firstElementChild;
  btn.hidden = false;
  /* Dialog öffnet gerade (Tippen auf ein Element): der Klick, der vom Antippen noch kommt, darf den Chip nicht auslösen */
  btn._ldcArmAt = performance.now() + 500;
  btn.className = src.className;
  for (const a of ['data-ac', 'data-jump', 'title']) btn.setAttribute(a, src.getAttribute(a));
  btn.innerHTML = src.innerHTML;
}
