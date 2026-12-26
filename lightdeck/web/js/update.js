// LightDeck Console – Menü › Update: zeigt, ob es eine neuere Fassung gibt, und stößt das Aktualisieren an
// (Docker/Portainer über Webhook, Raspberry Pi über den Update-Dienst, Windows: Installer laden, prüfen und still starten).
// Neue Datei für LightDeck Console (Apache-2.0). API: system.update.check/run, Ereignis system.update.

import { splitTitle } from './news.js';
import { t, locale, tServer } from './i18n.js';
import { uiConfirm } from './uidialog.js';

const short = (c) => (c ? String(c).slice(0, 7) : '–');
const when = (d) => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? '' : x.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }); };
const CHANNEL = { entwicklungsstand: t('Entwicklungsstand'), stabil: t('Stabil'), dev: t('selbst gebaut') };

/** @param {{api, $, esc, banner}} ctx */
export function mountUpdate(ctx) {
  const { api, $, esc, banner } = ctx;
  let state = null;

  function render() {
    // roter Punkt am Menü ☰ und an der Zeile „Update verfügbar“ (damit man sieht, wozu der Punkt gehört) –
    // nur für Rollen, die den Menüpunkt auch sehen
    const show = !!state?.available && api.can('technician');
    // seit Redesign R2 liegt „Update“ unter ⚙ Einstellungen › System: Punkt am ☰, an „⚙ Einstellungen“, am Reiter und am Knopf
    $('#tMenu').classList.toggle('hasdot', show);
    for (const el of document.querySelectorAll('#menu button[data-m="settings"], #dlgSettings [data-tab="system"], #stUpdate')) el.classList.toggle('hasdot', show);
    const item = document.querySelector('#stUpdate');
    if (item) item.textContent = state?.available ? t('⬆ Update verfügbar …') : t('⬆ Update …');
    if (!$('#dlgUpdate').open || !state) return;
    const cur = state.current || {}, lat = state.latest;
    const admin = api.can('admin');
    let action = '';
    const pr = state.progress;
    if (state.running && pr) action = `<p><b>${esc(pr.phase === 'download' ? t('Installer wird geladen … {pc} %', { pc: Math.max(0, pr.percent) })
      : pr.phase === 'verify' ? t('Prüfsumme wird geprüft …') : t('LightDeck wird aktualisiert und startet gleich neu'))}</b></p>
      ${pr.phase === 'download' ? `<progress max="100" value="${Math.max(0, pr.percent)}"></progress>` : ''}
      <p class="muted small">${t('Die Seite verbindet sich danach von selbst wieder.')}</p>`;
    else if (state.running) action = `<p>${t('<b>Das Update läuft.</b> LightDeck startet gleich neu – die Seite verbindet sich danach von selbst wieder.')}</p>`;
    else if (state.available && state.mode === 'webhook') action = `<button type="button" id="upRun" class="primary" ${admin ? '' : 'disabled'}>${t('⬆ Jetzt aktualisieren')}</button>
      <p class="muted small">${t('Der Server holt die neue Fassung und startet LightDeck neu (etwa 1–2 Minuten). Das Licht geht dabei kurz aus.')}</p>`;
    else if (state.available && state.mode === 'service') action = `<button type="button" id="upRun" class="primary" ${admin ? '' : 'disabled'}>${t('⬆ Jetzt aktualisieren')}</button>
      <p class="muted small">${t('Das Gerät lädt die neue Fassung und startet LightDeck neu (einige Minuten). Das Licht geht dabei kurz aus.')}</p>`;
    else if (state.available && state.mode === 'installer') action = `<button type="button" id="upRun" class="primary" ${admin ? '' : 'disabled'}>${t('⬆ Update installieren')}</button>
      <p class="muted small">${t('LightDeck lädt den neuen Installer, prüft ihn und installiert ihn im selben Ordner; danach startet LightDeck neu (einige Minuten). Das Licht geht dabei kurz aus.')}</p>
      <p class="muted small">${t('Der Installer ist nicht signiert: Windows SmartScreen oder ein Virenscanner fragt evtl. nach.')}</p>
      <a class="btnlink" href="${esc(state.download)}">${t('⤓ Installer von Hand herunterladen')}</a>`;
    else if (state.available && state.mode === 'download') action = `<a class="btnlink primary" href="${esc(state.download)}">${t('⤓ Neuen Installer herunterladen')}</a>
      <p class="muted small">${t('Installer starten, er ersetzt die alte Fassung. Projekte und Einstellungen bleiben erhalten.')}</p>`;
    else if (state.available) action = `<p class="muted small">${t('Auf diesem Gerät ist kein Update-Weg eingerichtet – siehe Hilfe (Raspberry Pi: <code>lightdeck update</code>; Server: Webhook in Portainer).')}</p>`;
    else if (cur.channel === 'dev') action = `<p class="muted small">${t('Diese Fassung ist selbst gebaut – Updates kommen über Git.')}</p>`;
    else if (lat) action = `<p>${t('✓ Das ist die neueste Fassung.')}</p>`;
    // Prüfung gescheitert (z. B. ältere Windows-Fassung ohne TLS-Unterstützung): von Hand aktualisieren
    if (state.error && (state.mode === 'download' || state.mode === 'installer') && !state.available && state.download) action += `<a class="btnlink" href="${esc(state.download)}">${t('⤓ Installer von Hand herunterladen')}</a>
      <p class="muted small">${t('Installer starten, er ersetzt die alte Fassung. Projekte und Einstellungen bleiben erhalten.')}</p>`;
    const tls = state.tls;
    $('#upBody').innerHTML = `<table class="kv">
        <tr><td>${t('Diese Fassung')}</td><td><b>${esc(CHANNEL[cur.channel] || cur.channel || '')}</b> · ${esc(short(cur.commit))} ${esc(when(cur.date))}</td></tr>
        <tr><td>${t('Neueste')}</td><td>${lat ? `${esc(short(lat.commit))} ${esc(when(lat.date))}` : (state.checking ? t('wird geprüft …') : '–')}</td></tr></table>
      ${state.error ? `<p class="bad small">${esc(tServer(state.error))}</p>` : ''}${action}
      ${tls ? `<p class="muted small">${t('Verschlüsselung (TLS):')} ${esc(tls.ssl ? `${tls.active} · ${tls.library || '–'}` : t('nicht verfügbar'))}</p>` : ''}
      ${state.available && state.news?.length ? `<h4>${t('Was das Update bringt')}</h4><ol class="newslist">${state.news.slice(0, 20).map((c) => {
        const [h, rest] = splitTitle(c.title); return `<li><small class="muted">${esc(when(c.date))}</small><b>${esc(h)}</b>${rest ? `<span>${esc(rest)}</span>` : ''}</li>`; }).join('')}</ol>` : ''}`;
  }
  async function check(refresh) {
    try { state = await api.call('system.update.check', { refresh }); render(); } catch (e) { if (e.code !== 'forbidden' && e.code !== 'closed') banner(e.message, 'bad'); }
  }
  $('#dlgUpdate').addEventListener('click', async (e) => {
    if (e.target.id === 'upCheck') { check(true); return; }
    if (e.target.id !== 'upRun') return;
    if (!(await uiConfirm(t('Jetzt aktualisieren? LightDeck startet dabei neu, das Licht geht kurz aus.'), { danger: true, ok: t('Aktualisieren') }))) return;
    try { state = await api.call('system.update.run'); render(); } catch (err) { banner(err.message, 'bad'); }
  });
  api.on('system.update', (d) => { state = d; render(); });
  api.on('hello', () => { if (api.can('technician')) check(false); });
  return { open() { $('#dlgUpdate').showModal(); render(); check(true); } };
}
