// LightDeck Console – eigene Rückfragen statt alert/confirm/prompt des Browsers: im Stil der App, auf <dialog> gebaut, mit Promise.
// Neue Datei für LightDeck Console (Apache-2.0).
//
//   await uiAlert(text, { title? })                       Hinweis (ein Knopf „OK“)
//   await uiConfirm(text, { title?, ok?, cancel?, danger? }) → true/false
//   await uiPrompt(text, vorgabe, { title?, ok?, placeholder?, maxLength? }) → Text oder null
//
// Sicherheitsregeln:
// - Esc heißt immer „Abbrechen“ (nie „Ja“).
// - Danebentippen schließt nur reine Hinweise (uiAlert); Rückfragen bleiben offen.
// - Gefährliches (danger: true): roter Knopf mit klarem Verb (ok: „Löschen“, „Überschreiben“ …) statt „OK“, Fokus zuerst auf „Abbrechen“.
// - Eingabe: Vorgabe steht markiert im Feld, Enter bestätigt, Esc bricht ab.
// - Nach dem ersten Klick sind alle Knöpfe gesperrt (kein doppeltes Auslösen).
// - Jeder Dialog liegt mit showModal() in der obersten Ebene – auch über Schubladen und anderen Dialogen; mehrere stapeln sich.
// „beforeunload“ bleibt beim Browser (dort ist keine eigene Oberfläche möglich).
//
// Tests: dialogs.autoAnswer = (info) => Antwort | undefined (info: { type, message, defaultValue }; Antwort: true/false, Text oder
// { ok, value }) beantwortet direkt; sonst fragt window.__ldcDialog (tests/uidialog-bridge.mjs) den Test. Die Antwort wird wie von
// Hand eingegeben (Text ins Feld, Knopf drücken).
import { t } from './i18n.js';

/** Einstellungen und Testzugang (window.ldc.dialogs) */
export const dialogs = {
  /** @type {null | ((info: {type: string, message: string, defaultValue?: string}) => any)} */
  autoAnswer: null,
  /** false: Testbrücke (window.__ldcDialog) nicht fragen – z. B. für Bilder eines offenen Dialogs */
  bridge: true,
  alert: (m, o) => uiAlert(m, o),
  confirm: (m, o) => uiConfirm(m, o),
  prompt: (m, d, o) => uiPrompt(m, d, o),
  confirmChoice: (m, o) => uiConfirmChoice(m, o),
  /** offene eigene Dialoge (oberster zuletzt) */
  get open() { return [...document.querySelectorAll('dialog.uidlg[open]')]; },
};

let seq = 0;
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param {{type: 'alert'|'confirm'|'prompt', message: string, title?: string, ok?: string, cancel?: string, danger?: boolean,
 *          value?: string, placeholder?: string, maxLength?: number}} o
 * @returns {Promise<{ok: boolean, value?: string}>}
 */
function show(o) {
  return new Promise((resolve) => {
    const id = 'uidlg' + (++seq);
    const dlg = document.createElement('dialog');
    dlg.className = 'uidlg' + (o.danger ? ' danger' : '');
    dlg.dataset.kind = o.type;
    dlg.setAttribute('role', o.type === 'alert' ? 'dialog' : 'alertdialog');
    dlg.setAttribute('aria-describedby', id + 'm');
    if (o.title) dlg.setAttribute('aria-labelledby', id + 't'); else dlg.setAttribute('aria-label', o.type === 'alert' ? t('Hinweis') : t('Rückfrage'));
    const okLabel = o.ok || t('OK');
    dlg.innerHTML = `${o.title ? `<h2 id="${id}t" class="uidlg-title">${escHtml(o.title)}</h2>` : ''}
      <p id="${id}m" class="uidlg-msg">${escHtml(o.message)}</p>
      ${o.choices ? `<div class="uidlg-choices" role="radiogroup">${o.choices.map((c) => `<label><input type="radio" name="${id}c" value="${escHtml(c.value)}"${c.value === o.choice ? ' checked' : ''}> ${escHtml(c.label)}</label>`).join('')}</div>` : ''}
      ${o.type === 'prompt' ? `<input class="uidlg-in" type="text" autocomplete="off" spellcheck="false" aria-labelledby="${id}m" ${o.placeholder ? `placeholder="${escHtml(o.placeholder)}"` : ''} ${o.maxLength ? `maxlength="${Number(o.maxLength)}"` : ''}>` : ''}
      <div class="uidlg-btns">
        ${o.type === 'alert' ? '' : `<button type="button" class="secondary" data-uidlg="cancel">${escHtml(o.cancel || t('Abbrechen'))}</button>`}
        <button type="button" class="primary${o.danger ? ' danger' : ''}" data-uidlg="ok">${escHtml(okLabel)}</button>
      </div>`;
    const input = dlg.querySelector('.uidlg-in');
    if (input) input.value = o.value ?? '';
    const prevFocus = document.activeElement;
    /** Anfangsfokus: Eingabefeld (Text markiert), bei Gefahr „Abbrechen“, sonst der Bestätigen-Knopf */
    const focusStart = () => {
      if (input) { input.focus(); input.select(); return; }
      (dlg.querySelector(o.danger ? '[data-uidlg="cancel"]' : '[data-uidlg="ok"]') || dlg.querySelector('[data-uidlg="ok"]')).focus();
    };
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      for (const b of dlg.querySelectorAll('button')) b.disabled = true;   /* kein doppeltes Auslösen */
      const value = input ? input.value : undefined;
      if (dlg.open) dlg.close(ok ? 'ok' : 'cancel');
      dlg.remove();
      if (prevFocus?.isConnected && !dialogs.open.length) prevFocus.focus?.({ preventScroll: true });
      const choice = dlg.querySelector('.uidlg-choices input:checked')?.value;
      resolve(o.type === 'prompt' ? { ok, value } : { ok, choice });
    };
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-uidlg]');
      if (b) { e.preventDefault(); if (!b.disabled) finish(b.dataset.uidlg === 'ok'); return; }
      // Danebentippen (Klick auf den Hintergrund des Dialogs außerhalb des Kastens): nur reine Hinweise schließen
      if (e.target === dlg) {
        const r = dlg.getBoundingClientRect();
        const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        if (outside && o.type === 'alert') finish(true);
        else if (outside) { focusStart(); dlg.classList.remove('nudge'); void dlg.offsetWidth; dlg.classList.add('nudge'); }   /* Rückfrage bleibt: kurz anstupsen */
      }
    });
    // Esc: immer Abbrechen (Hinweis: einfach schließen)
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(o.type === 'alert'); });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(o.type === 'alert'); return; }
      if (e.key === 'Enter' && e.repeat) { e.preventDefault(); return; }   /* gehaltene Taste (vom Öffnen) beantwortet nichts */
      if (e.key === 'Enter' && e.target === input && !e.isComposing) { e.preventDefault(); finish(true); }
    });
    // von außen geschlossen (z. B. dialog.close() beim Aufräumen): wie Abbrechen
    dlg.addEventListener('close', () => { if (!done) finish(o.type === 'alert'); });
    document.body.append(dlg);
    dlg.showModal();
    focusStart();
    answerForTests(dlg, o, input, finish);
  });
}

/** Testzugang: Antwort holen und wie von Hand eingeben */
async function answerForTests(dlg, o, input, finish) {
  const info = { type: o.type, message: o.message, defaultValue: o.type === 'prompt' ? (o.value ?? '') : undefined };
  let a;
  try {
    if (typeof dialogs.autoAnswer === 'function') a = dialogs.autoAnswer(info);
    if (a === undefined && dialogs.bridge && typeof window.__ldcDialog === 'function') a = await window.__ldcDialog(info);
  } catch { return; }
  if (a === undefined || a === null || !dlg.isConnected) return;
  const r = typeof a === 'object' ? a : (typeof a === 'string' ? { ok: true, value: a } : { ok: !!a });
  if (input && r.ok && r.value !== undefined) input.value = r.value;
  if (r.choice !== undefined) { const c = [...dlg.querySelectorAll('.uidlg-choices input')].find((x) => x.value === r.choice); if (c) c.checked = true; }
  const b = dlg.querySelector(`[data-uidlg="${r.ok ? 'ok' : 'cancel'}"]`) || dlg.querySelector('[data-uidlg="ok"]');
  if (b) b.click(); else finish(r.ok);
}

/** Hinweis mit „OK“ – Danebentippen und Esc schließen */
export async function uiAlert(message, o = {}) { await show({ ...o, type: 'alert', message: String(message ?? '') }); }

/**
 * Rückfrage Ja/Nein.
 * @param {string} message
 * @param {{title?: string, ok?: string, cancel?: string, danger?: boolean}} [o] danger: roter Knopf (ok = klares Verb), Fokus auf Abbrechen
 * @returns {Promise<boolean>}
 */
export async function uiConfirm(message, o = {}) { return (await show({ ...o, type: 'confirm', message: String(message ?? '') })).ok; }

/**
 * Rückfrage mit Auswahl (Optionsfelder), z. B. „Licht so lassen“ / „Licht vorher aus“.
 * @param {string} message
 * @param {{choices: {value: string, label: string}[], choice?: string, title?: string, ok?: string, cancel?: string, danger?: boolean}} o
 * @returns {Promise<string|null>} gewählter Wert oder null (abgebrochen)
 */
export async function uiConfirmChoice(message, o) {
  const r = await show({ ...o, type: 'confirm', message: String(message ?? '') });
  return r.ok ? (r.choice ?? o.choice ?? null) : null;
}

/**
 * Eingabe (wie prompt): Vorgabe markiert, Enter bestätigt, Esc bricht ab.
 * @returns {Promise<string|null>} eingegebener Text oder null (abgebrochen)
 */
export async function uiPrompt(message, value = '', o = {}) {
  const r = await show({ ...o, type: 'prompt', message: String(message ?? ''), value: value == null ? '' : String(value) });
  return r.ok ? r.value : null;
}
