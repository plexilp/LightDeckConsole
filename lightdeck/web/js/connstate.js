// LightDeck Console – Verbindungsanzeige und Fehlerfänger der Oberfläche.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// - Punkt und Text oben links: verbunden / prüfe / „Verbindung weg – verbinde neu …“ mit „Stand vor 40 s“
// - ohne Verbindung (nach kurzer Schonfrist): body.offline – Bedienelemente grau und gesperrt, damit nichts bedienbar aussieht
// - länger ohne Verbindung: große Hinweistafel mit „Neu verbinden“ und „Seite neu laden“
// - Fehlerfänger: ungefangene Fehler zeigen einen kleinen Hinweis, die Oberfläche läuft weiter (Liste unter window.ldc.errors)
import { t } from './i18n.js';

const GRACE_MS = 900;        // so lange ohne Verbindung, bevor die Bedienung gesperrt wird (Anmelden verbindet kurz neu)
const OVERLAY_MS = 12000;    // so lange ohne Verbindung, bevor die große Tafel erscheint
const STALE_WARN_MS = 7000;  // verbunden, aber so lange nichts gehört: gelber Punkt („prüfe …“)

/** „vor 40 s“ / „vor 3 min“ */
export function agoText(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 120) return t('Stand vor {n} s', { n: s });
  if (s < 7200) return t('Stand vor {n} min', { n: Math.round(s / 60) });
  return t('Stand vor {n} h', { n: Math.round(s / 3600) });
}

/** @param {{api, $, banner}} ctx */
export function mountConnState({ api, $, banner }) {
  const errors = [];
  let overlayDismissed = false, shownText = '', lastErrBanner = 0;

  function update() {
    const dot = $('#conn'), txt = $('#connText');
    const off = !api.connected, stale = api.staleMs;
    let cls = 'dot live', text = '';
    if (off) {
      cls = api.state === 'connecting' ? 'dot warn blink' : 'dot bad';
      if (!api.hello) text = t('verbinde …');
      else {
        const wait = api.retryAt ? Math.max(0, Math.ceil((api.retryAt - Date.now()) / 1000)) : 0;
        text = (api.state === 'connecting' || wait < 1 ? t('Verbindung weg – verbinde neu …') : t('Verbindung weg – neuer Versuch in {n} s', { n: wait }))
          + ' · ' + agoText(stale);
      }
    } else if (stale > STALE_WARN_MS) {
      cls = 'dot warn'; text = t('keine Antwort – prüfe Verbindung …');
    }
    if (dot.className !== cls) dot.className = cls;
    if (text !== shownText) { txt.textContent = text; shownText = text; }
    txt.classList.toggle('connwarn', !!text && !!api.hello);
    // gesperrt erst nach kurzer Schonfrist (neu Anmelden verbindet kurz neu – soll nicht flackern)
    const locked = off && (api.hello ? stale > GRACE_MS : true);
    document.body.classList.toggle('offline', locked);
    const box = $('#offlineBox');
    if (box) {
      const show = off && !!api.hello && stale > OVERLAY_MS && !overlayDismissed;
      if (box.hidden === show) box.hidden = !show;
      if (show) $('#offlineText').textContent = agoText(stale) + ' · ' + t('{n} Versuche', { n: api.stats.connects });
    }
    if (!off) overlayDismissed = false;
  }
  setInterval(update, 1000);
  api.on('state', update);
  $('#offRetry')?.addEventListener('click', () => { api.connectNow(); update(); });
  $('#offReload')?.addEventListener('click', () => location.reload());
  $('#offHide')?.addEventListener('click', () => { overlayDismissed = true; update(); });

  // ---- Fehlerfänger: nichts darf die Oberfläche stehen lassen
  function caught(err, where) {
    const msg = String(err?.message || err || '?').slice(0, 300);
    errors.push({ at: new Date().toISOString(), where: where || '', msg, stack: String(err?.stack || '').split('\n').slice(0, 4).join(' | ') });
    if (errors.length > 50) errors.splice(0, errors.length - 50);
    console.error('[LightDeck]', where || '', err);
    // höchstens alle 10 s ein Hinweis
    if (Date.now() - lastErrBanner > 10000) {
      lastErrBanner = Date.now();
      banner(t('Interner Fehler: {error} – die Oberfläche läuft weiter. Falls etwas hängt: ☰ › Seite neu laden.', { error: msg.slice(0, 120) }), 'bad', 6000);
    }
  }
  const harmless = (e) => e && (e.code === 'closed' || e.code === 'timeout' || e.name === 'AbortError');
  window.addEventListener('error', (e) => {
    if (!e.error && !e.message) return;              // Ladefehler von Bildern o. Ä.
    if (/ResizeObserver loop/.test(e.message || '')) return;   // harmloser Hinweis der Browser
    caught(e.error || e.message, 'error');
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (harmless(e.reason)) { e.preventDefault(); return; }   // Verbindung: zeigt die Verbindungsanzeige
    caught(e.reason, 'promise');
  });
  api.onError = (e, where) => caught(e, where);

  update();
  return { update, errors, caught };
}
