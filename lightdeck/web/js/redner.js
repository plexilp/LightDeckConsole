// LightDeck Console – Redner-Fernbedienung (redner.html): PIN eingeben, dann nur „◀ Zurück“ und „Weiter ▶“ in einem Ablauf.
// Neue Datei für LightDeck Console (Apache-2.0). Server: lightdeck/server/ldcremote.cpp
//   POST /api/v2/remote/login { token, pin } → { session, … }   GET /api/v2/remote/state   POST /api/v2/remote/go | back
// Der Zugangs-Schlüssel (Token) steht im #-Teil der Adresse; die Sitzung bleibt nur in diesem Tab (sessionStorage).
// Bildschirm wach halten: wie ⚙ › Dieses Gerät („ldc.wakeLock“), hier standardmäßig an. Tasten: Bild ↓/→/Leertaste = Weiter,
// Bild ↑/← = Zurück (Präsentations-Klicker).
import { t, tServer, locale } from './i18n.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = (() => { try { return decodeURIComponent(location.hash.replace(/^#/, '')).trim(); } catch { return ''; } })();
const SKEY = 'ldc.redner.' + token.slice(0, 10);
const WAKE = 'ldc.wakeLock';
let session = sessionStorage.getItem(SKEY) || '';
let state = null, conn = 'wait', busy = false, pollTimer = null, failCount = 0;

document.title = t('LightDeck – Fernbedienung');

async function req(path, body) {
  const r = await fetch('/api/v2/remote/' + path, {
    method: body === undefined ? 'GET' : 'POST', cache: 'no-store', credentials: 'omit',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: 'Bearer ' + session } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  return { status: r.status, data: data || {} };
}

// ---------------------------------------------------------------- Bildschirm wach halten
let lock = null;
const wakeOn = () => localStorage.getItem(WAKE) !== '0';
async function applyWake() {
  if (!('wakeLock' in navigator)) return;
  if (wakeOn() && !lock && document.visibilityState === 'visible' && session) {
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
  } else if (!wakeOn() && lock) { try { await lock.release(); } catch { /* schon frei */ } lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { applyWake(); poll(); } });

// ---------------------------------------------------------------- Ansichten
function msg(title, text) {
  stopPoll();
  $('#rd').innerHTML = `<div class="rdmsg"><b>${esc(title)}</b><p class="muted">${esc(text)}</p></div>`;
}
function showPin(error = '') {
  stopPoll();
  $('#rd').innerHTML = `<form class="rdpin" data-pinform autocomplete="off"><h1>📣 ${esc(t('Fernbedienung'))}</h1>
      <p class="muted small" style="text-align:center">${esc(t('PIN eingeben (4–6 Ziffern) – du bekommst sie von der Technik.'))}</p>
      <input data-pin inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" aria-label="${esc(t('PIN'))}">
      <p class="rderr" data-err role="alert">${esc(error)}</p>
      <button class="rdok" type="submit">${esc(t('Verbinden'))}</button></form>`;
  const inp = $('[data-pin]');
  inp.focus();
  $('[data-pinform]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = inp.value.trim();
    if (!/^[0-9]{4,6}$/.test(pin)) { $('[data-err]').textContent = t('Die PIN hat 4–6 Ziffern.'); return; }
    const b = e.target.querySelector('button'); b.disabled = true;
    try {
      const r = await req('login', { token, pin });
      if (r.status === 200 && r.data.session) {
        session = r.data.session; sessionStorage.setItem(SKEY, session);
        state = r.data; conn = 'ok'; showControl(); applyWake(); return;
      }
      handleError(r, true);
    } catch { $('[data-err]').textContent = t('Keine Verbindung zum Pult. WLAN prüfen.'); }
    b.disabled = false;
  });
}
function handleError(r, atPin = false) {
  const m = tServer(r.data?.error?.message || '');
  if (r.status === 423) { forget(); msg(t('Link gesperrt'), t('Zu viele falsche PINs. Bitte bei der Technik einen neuen Link geben lassen.')); return; }
  if (r.status === 410) { forget(); msg(t('Link abgelaufen'), t('Bitte bei der Technik einen neuen Link geben lassen.')); return; }
  if (r.status === 404 && atPin) { forget(); msg(t('Link gilt nicht (mehr)'), t('Vielleicht wurde er erneuert. Bitte bei der Technik einen neuen Link geben lassen.')); return; }
  if (r.status === 401 && !atPin) { forget(); showPin(t('Bitte PIN neu eingeben.')); return; }
  if (r.status === 429) { const s = Number(r.data?.error?.message?.match(/\d+/)?.[0]) || 60; if (atPin) $('[data-err]').textContent = t('Zu viele falsche Versuche – bitte {s} s warten.', { s }); return; }
  if (atPin) { $('[data-err]').textContent = r.status === 401 ? t('PIN falsch.') : m || t('Fehler {code}', { code: r.status }); return; }
  if (m) flash(m);
}
function forget() { session = ''; sessionStorage.removeItem(SKEY); }
let flashTimer = null;
function flash(text) {
  const el = $('[data-flash]'); if (!el) return;
  el.textContent = text; el.hidden = false;
  clearTimeout(flashTimer); flashTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

function stepText(s) {
  if (!s) return { title: '', note: '' };
  const lines = String(s.note || '').split('\n');
  return { title: lines[0].trim() || s.name || '', note: lines.slice(1).join('\n').trim() };
}
function showControl() {
  $('#rd').innerHTML = `<div class="rdhead"><h1 data-title translate="no"></h1><span class="rdconn" data-conn><i></i><span data-conntext></span></span></div>
    <div class="rdinfo"><div class="rdcard rdcur"><span class="lbl">${esc(t('Jetzt'))}</span><b data-cur translate="no"></b><span class="rdnote" data-curnote translate="no"></span></div>
      <div class="rdcard rdnext"><span class="lbl">${esc(t('Als Nächstes'))}</span><b data-next translate="no"></b><span class="rdnote" data-nextnote translate="no" hidden></span></div>
      <p class="rdprog" data-prog></p><p class="rderr" data-flash hidden role="alert"></p></div>
    <div class="rdbtns"><button type="button" class="rdbtn" data-act="back" aria-label="${esc(t('Zurück'))}">◀ <span>${esc(t('Zurück'))}</span></button>
      <button type="button" class="rdbtn go" data-act="go"><span data-golabel>${esc(t('Weiter'))}</span> ▶</button></div>
    <div class="rdfoot"><label><input type="checkbox" data-wake ${wakeOn() ? 'checked' : ''}> ☀ ${esc(t('Bildschirm wach halten'))}</label><span data-expires></span></div>`;
  $('[data-wake]').addEventListener('change', (e) => { localStorage.setItem(WAKE, e.target.checked ? '1' : '0'); applyWake(); });
  for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('click', () => act(b.dataset.act));
  render(); startPoll();
}
function render() {
  if (!$('[data-cur]')) return;
  const s = state || {};
  $('[data-title]').textContent = s.name ? `📣 ${s.name}${s.cue ? ' – ' + s.cue : ''}` : '📣';
  const c = $('[data-conn]');
  c.className = 'rdconn ' + conn;
  $('[data-conntext]').textContent = conn === 'ok' ? t('verbunden') : conn === 'bad' ? t('keine Verbindung') : t('verbinde …');
  if (s.available === false) {
    $('[data-cur]').textContent = t('Ablauf nicht verfügbar'); $('[data-curnote]').textContent = t('Im Pult ist gerade ein anderes Projekt geöffnet.');
    $('[data-next]').textContent = '–'; $('[data-prog]').textContent = '';
    for (const b of document.querySelectorAll('[data-act]')) b.disabled = true;
    return;
  }
  const cur = stepText(s.current), next = stepText(s.next);
  $('[data-cur]').textContent = s.running && s.current ? `${s.current.index + 1}. ${cur.title}` : t('noch nicht gestartet');
  $('[data-curnote]').textContent = s.running ? cur.note : '';
  $('[data-next]').textContent = s.next ? `${s.next.index + 1}. ${next.title}` : s.running ? t('Ende des Ablaufs') : '–';
  const nn = $('[data-nextnote]'); nn.textContent = next.note; nn.hidden = !next.note;
  $('[data-prog]').textContent = s.count ? t('Schritt {n} von {m}', { n: s.running ? s.step + 1 : 0, m: s.count }) + (s.paused ? ' · ' + t('angehalten') : '') : '';
  $('[data-golabel]').textContent = s.running ? t('Weiter') : t('Start');
  $('[data-act="back"]').disabled = busy || !s.running || s.step <= 0 || conn === 'bad';
  $('[data-act="go"]').disabled = busy || conn === 'bad';
  $('[data-expires]').textContent = s.expires ? t('gültig bis {time}', { time: new Date(s.expires).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) : '';
}
async function act(which) {
  if (busy) return;
  busy = true; render();
  try {
    const r = await req(which, {});
    if (r.status === 200) { state = r.data; conn = 'ok'; failCount = 0; }
    else if (r.status === 409 && r.data?.name) { state = r.data; flash(tServer(r.data.error?.message || '')); }
    else handleError(r);
  } catch { conn = 'bad'; }
  /* kurz sperren: ein doppelter Tipp schaltet nicht zwei Schritte weiter */
  setTimeout(() => { busy = false; render(); }, 350);
  render();
}
async function poll() {
  if (!session || !$('[data-cur]')) return;
  try {
    const r = await req('state');
    if (r.status === 200) { state = r.data; conn = 'ok'; failCount = 0; } else { handleError(r); }
  } catch { if (++failCount >= 2) conn = 'bad'; }
  render();
}
function startPoll() { stopPoll(); pollTimer = setInterval(poll, 1500); }
function stopPoll() { clearInterval(pollTimer); pollTimer = null; }

document.addEventListener('keydown', (e) => {
  if (!$('[data-cur]') || e.target.closest?.('input')) return;
  if (['PageDown', 'ArrowRight', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); act('go'); }
  else if (['PageUp', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); act('back'); }
});

// ---------------------------------------------------------------- Start
if (!token || token.length < 20) msg(t('Link unvollständig'), t('Bitte den ganzen Link öffnen oder den QR-Code noch einmal scannen.'));
else if (session) {
  showControl();
  poll().then(() => applyWake());
} else showPin();
