// LightDeck Console – Verbindungsanzeige und Fehlerfänger der Oberfläche.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// - Punkt und Text oben links: verbunden / prüfe / „Verbindung weg – verbinde neu …“ mit „Stand vor 40 s“
// - ohne Verbindung (nach kurzer Schonfrist): body.offline – Bedienelemente grau und gesperrt, damit nichts bedienbar aussieht
// - länger ohne Verbindung: große Hinweistafel mit „Neu verbinden“ und „Seite neu laden“
// - Fehlerfänger: ungefangene Fehler zeigen einen kleinen Hinweis, die Oberfläche läuft weiter (Liste unter window.ldc.errors)
// - Status-Punkt (Redesign R1): grün gut · gelb langsam/holprig (hohe Antwortzeit, eben Aussetzer, App selbst hängt) · rot getrennt ·
//   blau pulsierend lädt/speichert. Antippen öffnet ein kleines Feld mit Antwortzeit, Aussetzern und „Neu verbinden“;
//   „Ping anzeigen“ (Gerät, localStorage) zeigt die Antwortzeit neben dem Punkt.
import { t, locale } from './i18n.js';

const GRACE_MS = 900;        // so lange ohne Verbindung, bevor die Bedienung gesperrt wird (Anmelden verbindet kurz neu)
const OVERLAY_MS = 12000;    // so lange ohne Verbindung, bevor die große Tafel erscheint
const STALE_WARN_MS = 7000;  // verbunden, aber so lange nichts gehört: gelber Punkt („prüfe …“)
const SLOW_RTT_MS = 400;     // mittlere Antwortzeit darüber: gelb („langsam“)
const RECENT_DROP_MS = 60000; // so lange nach einem Aussetzer bzw. Neuverbinden: gelb („holprig“)
const LAG_MS = 250;          // die App selbst stockt (Zeitgeber so viel zu spät): gelb
const LAG_SHOW_MS = 8000;    // … und zwar so lange nach dem letzten Stocken
export const PING_PREF = 'ldc.showPing';
/** Zeiten der Verbindungsprüfung (Einstellungen › Verbindung & Geräte › Profi, nur zum Ansehen) */
export const TIMINGS = { GRACE_MS, OVERLAY_MS, STALE_WARN_MS, SLOW_RTT_MS, RECENT_DROP_MS, LAG_MS };
const INTENTIONAL = new Set(['manual', 'relogin']);   // selbst neu verbunden (Anmelden, „Neu verbinden“): kein Aussetzer

/** Hänger-Erkennung: misst, wie verspätet ein regelmäßiger Zeitgeber läuft (Verzögerung der Ereignisschleife). Im Hintergrund
 *  gedrosselte Tabs und das Aufwachen nach dem Sperren zählen nicht. */
export function lagMonitor(every = 500) {
  const m = { last: 0, lastAt: 0, max: 0 };
  let due = performance.now() + every;
  setInterval(() => {
    const now = performance.now(), late = now - due;
    due = now + every;
    if (document.hidden || late > 10000) return;   // Hintergrund/Ruhezustand: keine Aussage über die App
    m.last = Math.max(0, Math.round(late));
    if (late > LAG_MS) { m.lastAt = Date.now(); m.max = Math.max(m.max, Math.round(late)); }
  }, every);
  document.addEventListener('visibilitychange', () => { due = performance.now() + every; });
  return m;
}

/** „vor 40 s“ / „vor 3 min“ */
export function agoText(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 120) return t('Stand vor {n} s', { n: s });
  if (s < 7200) return t('Stand vor {n} min', { n: Math.round(s / 60) });
  return t('Stand vor {n} h', { n: Math.round(s / 3600) });
}

/** Zustand für den Status-Punkt: 'ok' | 'slow' | 'off' | 'busy' und der Grund (für das Feld und Tests) */
export function connLevel({ connected, connecting, stale, rtt, dropAgo, openAgo, lagAgo, busy, hello }) {
  if (!connected) return { level: 'off', why: connecting ? 'connecting' : 'offline' };
  if (busy) return { level: 'busy', why: 'busy' };
  if (stale > STALE_WARN_MS) return { level: 'slow', why: 'stale' };
  if (rtt > SLOW_RTT_MS) return { level: 'slow', why: 'rtt' };
  if (lagAgo !== null && lagAgo < LAG_SHOW_MS) return { level: 'slow', why: 'lag' };
  if (hello && dropAgo !== null && dropAgo < RECENT_DROP_MS && openAgo !== null && openAgo < RECENT_DROP_MS) return { level: 'slow', why: 'drop' };
  return { level: 'ok', why: '' };
}

/** @param {{api, $, banner, isBusy?: () => boolean}} ctx */
export function mountConnState({ api, $, banner, isBusy = () => false }) {
  const errors = [];
  let overlayDismissed = false, shownText = '', lastErrBanner = 0;
  let quit = false;   // LightDeck wurde beendet (system.quit): klare Tafel statt „verbinde neu …“; startet es wieder, verbindet die Seite von selbst
  const lag = lagMonitor();
  let current = { level: 'ok', why: '' };
  const fmtTime = (ms) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const DROP_WHY = { offline: () => t('Gerät meldet kein Netz'), 'probe-silent': () => t('keine Antwort vom Pult'), 'probe-unanswered': () => t('Befehle kamen nicht mehr an'),
    'connect-timeout': () => t('Verbindungsaufbau dauerte zu lange'), 'hello-timeout': () => t('Pult hat nicht geantwortet'), manual: () => t('von Hand neu verbunden'), relogin: () => t('neu angemeldet'), drop: () => t('Verbindung abgebrochen') };
  const LEVEL_TEXT = { ok: () => t('Verbindung gut'), slow: () => t('Verbindung langsam oder holprig'), off: () => t('Keine Verbindung'), busy: () => t('Lädt oder speichert …') };
  const WHY_TEXT = { rtt: () => t('Antwortzeit hoch'), lag: () => t('Die App selbst stockt gerade (Gerät ausgelastet)'), drop: () => t('Eben gab es einen Aussetzer'),
    stale: () => t('keine Antwort – prüfe Verbindung …'), connecting: () => t('verbinde …'), offline: () => t('Keine Verbindung zum Pult') };
  const pingOn = () => localStorage.getItem(PING_PREF) === '1';

  function level() {
    const now = Date.now();
    return connLevel({ connected: api.connected, connecting: api.state === 'connecting', stale: api.staleMs, rtt: api.rtt || 0, hello: !!api.hello,
      dropAgo: api.lastDrop && !INTENTIONAL.has(api.lastDrop.why) ? now - api.lastDrop.at : null, openAgo: api.lastOpen ? now - api.lastOpen : null,
      lagAgo: lag.lastAt ? now - lag.lastAt : null,
      busy: isBusy() || [...(api.pending?.values?.() || [])].some((p) => p.heavy) });
  }

  function renderPanel() {
    const box = $('#connPanel'); if (!box || box.hidden) return;
    const now = Date.now();
    $('#cpState').innerHTML = `<span class="dot ${({ ok: 'live', slow: 'warn', off: 'bad', busy: 'busy' })[current.level]}"></span>`;
    $('#cpState').append(LEVEL_TEXT[current.level]() + (current.why && WHY_TEXT[current.why] && current.level !== 'busy' ? ' – ' + WHY_TEXT[current.why]() : ''));
    $('#cpRtt').textContent = api.connected && api.rtt ? Math.round(api.rtt) + ' ms' : '–';
    $('#cpLag').textContent = lag.lastAt && now - lag.lastAt < 60000 ? t('stockte vor {n} s ({ms} ms)', { n: Math.round((now - lag.lastAt) / 1000), ms: lag.max }) : t('flüssig');
    $('#cpSince').textContent = api.connected && api.lastOpen ? fmtTime(api.lastOpen) : '–';
    $('#cpDrop').textContent = api.lastDrop ? fmtTime(api.lastDrop.at) + ' · ' + (DROP_WHY[api.lastDrop.why]?.() || api.lastDrop.why) : t('keiner');
    $('#cpCounts').textContent = t('{c} Verbindungen · {d} Abbrüche · {o} ohne Antwort', { c: api.stats.connects, d: api.stats.drops, o: api.stats.timeouts });
  }

  function update() {
    const dot = $('#conn'), txt = $('#connText');
    const off = !api.connected, stale = api.staleMs;
    current = level();
    let cls = ({ ok: 'dot live', slow: 'dot warn', off: 'dot bad', busy: 'dot busy' })[current.level], text = '';
    if (off && quit) {
      cls = 'dot bad';
      text = t('LightDeck ist beendet');
    } else if (off) {
      cls = api.state === 'connecting' ? 'dot bad blink' : 'dot bad';
      if (!api.hello) text = t('verbinde …');
      else {
        const wait = api.retryAt ? Math.max(0, Math.ceil((api.retryAt - Date.now()) / 1000)) : 0;
        text = (api.state === 'connecting' || wait < 1 ? t('Verbindung weg – verbinde neu …') : t('Verbindung weg – neuer Versuch in {n} s', { n: wait }))
          + ' · ' + agoText(stale);
      }
    } else if (stale > STALE_WARN_MS) {
      text = t('keine Antwort – prüfe Verbindung …');
    }
    if (dot.className !== cls) dot.className = cls;
    const btn = $('#connBtn');
    if (btn) { btn.dataset.level = current.level; btn.title = LEVEL_TEXT[current.level]() + ' – ' + t('antippen für Details'); }
    const ping = $('#connPing');
    if (ping) {
      const show = pingOn() && api.connected && !!api.rtt;
      if (ping.hidden === show) ping.hidden = !show;
      if (show) { const ms = Math.round(api.rtt) + ' ms'; if (ping.textContent !== ms) ping.textContent = ms; ping.classList.toggle('slow', api.rtt > SLOW_RTT_MS); }
    }
    renderPanel();
    if (text !== shownText) { txt.textContent = text; shownText = text; }
    txt.classList.toggle('connwarn', !!text && !!api.hello);
    // gesperrt erst nach kurzer Schonfrist (neu Anmelden verbindet kurz neu – soll nicht flackern)
    const locked = off && (api.hello ? stale > GRACE_MS : true);
    document.body.classList.toggle('offline', locked);
    const box = $('#offlineBox');
    if (box) {
      const show = off && !!api.hello && (quit || stale > OVERLAY_MS) && !overlayDismissed;
      if (box.hidden === show) box.hidden = !show;
      box.classList.toggle('quit', quit);
      $('#offlineTitle').textContent = quit ? t('LightDeck ist beendet') : t('Keine Verbindung zum Pult');
      if (show) $('#offlineText').textContent = quit ? t('Am PC über das Startmenü wieder starten („LightDeck Console“). Diese Seite verbindet sich dann von selbst.')
        : agoText(stale) + ' · ' + t('{n} Versuche', { n: api.stats.connects });
    }
    if (!off) overlayDismissed = false;
  }
  setInterval(update, 500);
  api.on('state', update);
  api.on('system.quit', () => { quit = true; overlayDismissed = false; update(); });
  api.on('hello', () => { quit = false; });
  // Feld zum Status-Punkt
  const panel = $('#connPanel'), cbtn = $('#connBtn');
  const setPanel = (open) => {
    if (!panel || !cbtn) return;
    panel.hidden = !open; cbtn.setAttribute('aria-expanded', String(open));
    if (open) { $('#cpShowPing').checked = pingOn(); update(); }
  };
  cbtn?.addEventListener('click', (e) => { e.stopPropagation(); setPanel(panel.hidden); });
  document.addEventListener('click', (e) => { if (panel && !panel.hidden && !e.target.closest('#connPanel')) setPanel(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !panel.hidden) { setPanel(false); cbtn.focus(); } });
  $('#cpClose')?.addEventListener('click', () => setPanel(false));
  $('#cpShowPing')?.addEventListener('change', (e) => { localStorage.setItem(PING_PREF, e.target.checked ? '1' : '0'); update(); });
  $('#cpReconnect')?.addEventListener('click', () => {
    if (api.connected && api.ws) api.drop('manual');
    api.connectNow(); update();
  });
  $('#offRetry')?.addEventListener('click', () => { api.connectNow(); update(); });
  $('#offReload')?.addEventListener('click', () => { window.ldcReloading = true; location.reload(); });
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
  return { update, errors, caught, get level() { return current; }, lag, setPanel };
}
