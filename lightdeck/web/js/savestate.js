// LightDeck Console – Speicher-Anzeige oben (Redesign R2): „✓ gespeichert“ / „● ungespeichert“ / „⟳ speichert …“; ein Projekt ohne
// Namen (wird nicht automatisch gespeichert) zeigt oben „● ungespeichert – Namen geben …“ – antippen öffnet Projekte mit dem Namensfeld.
// Neue Datei für LightDeck Console (Apache-2.0). „● ungespeichert – speichern“ ist der Knopf #unsaved (live.js), hier kommt #saveState dazu.
// Server: Ereignis project.saving vor jedem Speichern (von Hand oder automatisch), danach project.state mit lastSaved/lastSaveKind.
import { t, locale } from './i18n.js';

const SHOW_SAVING_MS = 700;   // „⟳ speichert …“ mindestens so lange zeigen (Speichern selbst dauert oft nur Millisekunden)

/** @param {{api, $, openProjects: () => void}} ctx */
export function mountSaveState(ctx) {
  const { api, $ } = ctx;
  const el = $('#saveState'), act = $('#unsavedAct');
  let info = null, savingUntil = 0, savingTimer = null, saving = false;

  function render() {
    const show = !!info && api.can('technician');
    const now = Date.now();
    saving = now < savingUntil;
    let state = '';
    if (show && saving) state = 'saving';
    else if (show && info.named && !info.modified) state = 'saved';
    el.hidden = !state;
    el.className = 'savestate ' + state;
    if (state === 'saving') el.innerHTML = `<span aria-hidden="true">⟳</span><span class="ulong">${t('speichert …')}</span>`;
    if (state === 'saved') {
      el.innerHTML = `<span aria-hidden="true">✓</span><span class="ulong">${t('gespeichert')}</span>`;
      const time = info.lastSaved ? new Date(info.lastSaved).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '';
      el.title = time ? (info.lastSaveKind === 'auto' ? t('Automatisch gespeichert um {time}', { time }) : t('Von Hand gespeichert um {time}', { time })) : t('Alle Änderungen sind gespeichert');
    } else el.title = state === 'saving' ? t('Projekt wird gespeichert …') : '';
    // ohne Namen: der Knopf „● ungespeichert“ fragt nach einem Namen (automatisch gespeichert wird erst mit Namen)
    const needName = show && !info.named;
    const label = needName ? t('Namen geben …') : t('speichern');
    if (act && act.textContent !== label) act.textContent = label;
    $('#unsaved').title = needName ? t('Das Projekt hat noch keinen Namen – automatisch gespeichert wird erst mit Namen.') : t('Änderungen noch nicht gespeichert – antippen zum Speichern');
  }
  function saveStarted() {
    savingUntil = Date.now() + SHOW_SAVING_MS;
    render();
    clearTimeout(savingTimer);
    savingTimer = setTimeout(render, SHOW_SAVING_MS + 20);
  }
  api.on('project.saving', saveStarted);
  api.on('project.state', (d) => { if (d) { info = { ...info, ...d }; render(); } });
  const load = () => api.call('project.info').then((i) => { info = i; render(); }).catch(() => {});
  api.on('open', load);
  api.on('hello', () => setTimeout(render, 0));

  return { get saving() { return saving; }, refresh: load };
}
