// LightDeck Console – ⚙ Einstellungen (Redesign R2): ein Dialog mit Reitern statt vieler Menüpunkte.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Abschnitt 4 und Stufe R2.
//
// Reiter: Dieses Gerät (localStorage je Browser) · Projekt (ab Techniker) · Verbindung & Geräte · Zugang (access.js) · System.
// Direkt anspringen: #einstellungen/<reiter> in der Adresse (geraet, projekt, verbindung, zugang, system) oder open('zugang').
// Knöpfe mit data-m im Dialog führen dieselben Menü-Aktionen aus wie früher das Menü ☰ (runMenu in live.js).
// Die Projekt-Einstellungen aus Einrichten › DMX & Eingänge (Alles aus, Farbmischung, Notfall-Looks, Block #projOpts) wandern beim
// Öffnen des Reiters „Projekt“ in den Dialog und beim Schließen zurück – dieselben Elemente, dieselbe Logik (setup.js, emergency.js).
import { t, tn, locale } from './i18n.js';
import { notesShown, setNotesShown } from './notes.js';
import { PING_PREF, TIMINGS } from './connstate.js';
import { uiConfirm, uiConfirmChoice } from './uidialog.js';
import { layout, layoutDevice, layoutServer, setDeviceLayout, resetDeviceLayout, setServerLayout, onLayout } from './layout.js';

export const TABS = ['geraet', 'projekt', 'verbindung', 'zugang', 'system'];
const HASH = /^#einstellungen(?:\/([a-z]+))?$/;
export const STAGE_Q = 'ldc.stageQuality';    // auto | high | low (sim/stage.js und das Zeichnen in live.js lesen es)
const WAKE = 'ldc.wakeLock', FONT = 'ldc.fontSize', VIB = 'ldc.vibrate';
const ROLE_NAMES = { guest: () => t('Gast'), operator: () => t('Bediener'), technician: () => t('Techniker'), admin: () => t('Admin') };

/** Raumbild-Qualität dieses Geräts */
export const stageQuality = () => localStorage.getItem(STAGE_Q) || 'auto';

// ---------------------------------------------------------------- Einstellungen dieses Geräts, die sofort beim Laden gelten
function applyFont() { document.documentElement.classList.toggle('bigfont', localStorage.getItem(FONT) === 'big'); }
let wakeLock = null;
async function applyWake() {
  const on = localStorage.getItem(WAKE) === '1';
  if (!('wakeLock' in navigator)) return;
  if (on && !wakeLock && document.visibilityState === 'visible') {
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch { wakeLock = null; }
  } else if (!on && wakeLock) { try { await wakeLock.release(); } catch { /* schon frei */ } wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') applyWake(); });
document.addEventListener('pointerdown', (e) => {
  if (localStorage.getItem(VIB) !== '1' || typeof navigator.vibrate !== 'function') return;
  if (e.target.closest?.('button, .pad, [role="button"]')) { try { navigator.vibrate(8); } catch { /* nicht erlaubt */ } }
}, { capture: true, passive: true });
applyFont();
applyWake();

/**
 * @param {{api, $, esc, banner, conn, access, setupArea, runMenu: (m: string) => void, stageChanged: () => void}} ctx
 */
export function mountSettings(ctx) {
  const { api, $, esc, banner } = ctx;
  const dlg = $('#dlgSettings');
  let tab = 'geraet';
  const tabBtn = (name) => dlg.querySelector(`.sttabs [data-tab="${name}"]`);
  const visible = (name) => { const b = tabBtn(name); return !!b && !b.hidden; };

  let wanted = null;   // per Deep-Link gewünschter Reiter, der erst nach der Anmeldung sichtbar wird
  function showTab(name) {
    wanted = TABS.includes(name) && !visible(name) ? name : null;
    if (!TABS.includes(name) || !visible(name)) name = 'geraet';
    tab = name;
    for (const b of dlg.querySelectorAll('.sttabs [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    for (const p of dlg.querySelectorAll('.stpanel')) p.hidden = p.dataset.panel !== name;
    tabBtn(name)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    dlg.querySelector('.stbody').scrollTop = 0;
    if (name === 'projekt') renderProject(); else restoreProjOpts();
    if (name === 'geraet') renderDevice();
    if (name === 'verbindung') renderConn();
    if (name === 'zugang') renderAccess();
    if (name === 'system') renderSystem();
    if (dlg.open) setHash(name);
  }
  function setHash(name) {
    const url = location.pathname + location.search + '#einstellungen/' + name;
    if (location.hash !== '#einstellungen/' + name) history.replaceState(history.state, '', url);
  }
  function open(name = tab) {
    if (!dlg.open) dlg.showModal();
    showTab(name);
  }
  dlg.querySelector('.sttabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });
  dlg.querySelector('.sttabs').addEventListener('keydown', (e) => {   // Pfeiltasten zwischen den Reitern
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const list = TABS.filter(visible), i = list.indexOf(tab);
    const next = list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
    showTab(next); tabBtn(next)?.focus(); e.preventDefault();
  });
  const clearHash = () => { if (HASH.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search); };
  dlg.addEventListener('close', () => { restoreProjOpts(); clearHash(); });
  /* „Fertig“ (Formular method=dialog) und Escape: Adresse sofort zurücksetzen – das close-Ereignis kommt erst später (eigene Aufgabe),
     auf einem langsamen Gerät stand die Adresse sonst noch kurz auf dem Reiter (und ein Neuladen in dem Moment öffnete ihn wieder) */
  dlg.addEventListener('submit', clearHash);
  dlg.addEventListener('cancel', clearHash);
  // Menü-Aktionen im Dialog (Projekte, QR-Code, Update, Protokoll, Passwort …) – die Fenster öffnen sich über den Einstellungen
  dlg.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (m) { e.preventDefault(); ctx.runMenu(m); }
  });
  // Deep-Link: #einstellungen/zugang
  function fromHash() {
    const m = HASH.exec(location.hash);
    if (!m) return false;
    if (!api.hello) { const off = api.on('hello', () => { off?.(); setTimeout(fromHash, 0); }); return true; }   // erst nach der Begrüßung (Rechte)
    open(m[1] || 'geraet');
    return true;
  }
  addEventListener('hashchange', fromHash);
  setTimeout(fromHash, 0);

  // ---------------------------------------------------------------- Dieses Gerät
  function renderDevice() {
    $('#stNotes').checked = notesShown('cue');
    $('#stStageQ').value = stageQuality();
    $('#stPing').checked = localStorage.getItem(PING_PREF) === '1';
    const canWake = 'wakeLock' in navigator;
    $('#stWake').checked = canWake && localStorage.getItem(WAKE) === '1'; $('#stWake').disabled = !canWake;
    $('#stWakeInfo').textContent = canWake ? t('solange LightDeck offen und vorn ist') : t('kann dieser Browser nicht (z. B. ohne HTTPS) – Bildschirmsperre in den Geräte-Einstellungen verlängern');
    $('#stFont').value = localStorage.getItem(FONT) === 'big' ? 'big' : 'normal';
    $('#stVibRow').hidden = typeof navigator.vibrate !== 'function';
    $('#stVib').checked = localStorage.getItem(VIB) === '1';
    renderLayout();
  }
  $('#stNotes').addEventListener('change', (e) => setNotesShown('cue', e.target.checked));
  $('#stStageQ').addEventListener('change', (e) => {
    if (e.target.value === 'auto') localStorage.removeItem(STAGE_Q); else localStorage.setItem(STAGE_Q, e.target.value);
    ctx.stageChanged?.();
  });
  $('#stPing').addEventListener('change', (e) => { localStorage.setItem(PING_PREF, e.target.checked ? '1' : '0'); ctx.conn?.update(); });
  $('#stWake').addEventListener('change', (e) => { localStorage.setItem(WAKE, e.target.checked ? '1' : '0'); applyWake(); });
  $('#stFont').addEventListener('change', (e) => {
    if (e.target.value === 'big') localStorage.setItem(FONT, 'big'); else localStorage.removeItem(FONT);
    applyFont(); setTimeout(() => ctx.stageChanged?.(), 50);
  });
  $('#stVib').addEventListener('change', (e) => { localStorage.setItem(VIB, e.target.checked ? '1' : '0'); if (e.target.checked) try { navigator.vibrate?.(20); } catch { /* egal */ } });

  // ---------------------------------------------------------------- Aussehen (layout.js): je Gerät, Vorgabe für alle Geräte vom Pult
  const LAY_NAMES = { master: { left: () => t('links'), right: () => t('rechts') }, stage: { top: () => t('oben'), left: () => t('links'), right: () => t('rechts'), off: () => t('aus') } };
  function renderLayout() {
    const l = layout(), own = layoutDevice(), srv = layoutServer();
    $('#stLayMaster').value = l.master; $('#stLayStage').value = l.stage;
    const hasOwn = Object.keys(own).length > 0;
    $('#stLayReset').disabled = !hasOwn;
    const srvTxt = Object.keys(srv).length ? t('Vorgabe des Pults: Master-Leiste {m}, Bühne {s}.', { m: LAY_NAMES.master[srv.master || 'right'](), s: LAY_NAMES.stage[srv.stage || 'top']() }) : t('Keine Vorgabe des Pults gespeichert.');
    $('#stLayFrom').textContent = (hasOwn ? t('Eigene Wahl dieses Geräts.') : t('Dieses Gerät folgt der Vorgabe.')) + ' ' + srvTxt;
    $('#stLaySave').disabled = !api.can('admin');
  }
  onLayout(() => { if (dlg.open) renderLayout(); });
  $('#stLayMaster').addEventListener('change', (e) => setDeviceLayout({ master: e.target.value }));
  $('#stLayStage').addEventListener('change', (e) => setDeviceLayout({ stage: e.target.value }));
  $('#stLayReset').addEventListener('click', () => resetDeviceLayout());
  $('#stLaySave').addEventListener('click', async () => {
    const l = layout();
    if (!(await uiConfirm(t('Master-Leiste {m} und Bühne {s} als Vorgabe für alle Geräte speichern?\nGeräte mit eigener Wahl behalten sie.', { m: LAY_NAMES.master[l.master](), s: LAY_NAMES.stage[l.stage]() }), { ok: t('Speichern') }))) return;
    try {
      const r = await api.call('ui.defaults.set', { defaults: l });
      setServerLayout(r?.defaults);
      resetDeviceLayout();   // dieses Gerät folgt jetzt selbst der Vorgabe
      banner(t('Vorgabe für alle Geräte gespeichert.')); setTimeout(() => banner(''), 3000);
    } catch (e) { banner(t('Speichern ging nicht: {msg}', { msg: e.message }), 'bad'); }
  });

  // ---------------------------------------------------------------- Projekt
  const projOpts = $('#projOpts'), projHome = $('#projOptsHome');
  function restoreProjOpts() { if (projOpts && projHome && projOpts.parentElement !== projHome) projHome.prepend(projOpts); }
  async function renderProject() {
    if (projOpts && projOpts.parentElement !== $('#stProjOpts')) $('#stProjOpts').append(projOpts);
    ctx.setupArea?.loadProjectOpts?.();
    ctx.onProjectTab?.();   /* Bediener-Freigaben (opmode.js) */
    try {
      const [info, fns] = await Promise.all([api.call('project.info'), api.call('function.list')]);
      showAutosave(info);
      const sel = $('#stStartup'), cur = info.startupFunction ?? '';
      sel.innerHTML = `<option value="">${t('– keine –')}</option>` + fns.slice().sort((a, b) => a.name.localeCompare(b.name, locale()))
        .map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
      sel.value = String(cur); sel.disabled = !api.can('technician');
      // Export für originales QLC+: Vorgabe für Show-Blenden (project.extra „qlcExport“, qlcexportdlg.js)
      const qx = await api.call('project.extra.get', { key: 'qlcExport' }).catch(() => null);
      $('#stQlcFades').value = qx?.value?.showFades === 'warn' ? 'warn' : 'bake';
      $('#stQlcFades').disabled = !api.can('technician');
    } catch (e) { if (e.code !== 'closed') banner(e.message, 'bad'); }
  }
  function showAutosave(info) {
    const admin = api.can('admin'), mode = info.autosaveMode || (info.autosaveMinutes ? 'minutes' : 'off');
    $('#stAutoMode').value = mode; $('#stAutoMode').disabled = !admin;
    const min = $('#stAutoMin'), m = info.autosaveMinutes || 5;
    if (![...min.options].some((o) => Number(o.value) === m)) min.add(new Option(t('alle {n} Minuten', { n: m }), m));
    min.value = String(m); min.hidden = mode !== 'minutes'; min.disabled = !admin;
    const last = info.lastSaved ? new Date(info.lastSaved).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '';
    $('#stAutoInfo').textContent = [!admin ? t('ändern darf nur ein Admin') : '', mode !== 'off' && !info.named ? t('greift, sobald das Projekt einen Namen hat') : '',
      last ? (info.lastSaveKind === 'auto' ? t('zuletzt automatisch {time}', { time: last }) : t('zuletzt von Hand {time}', { time: last })) : ''].filter(Boolean).join(' · ');
  }
  async function setAutosave() {
    const mode = $('#stAutoMode').value;
    try {
      await api.call('project.autosave.set', mode === 'minutes' ? { mode, minutes: Number($('#stAutoMin').value) || 5 } : { mode });
      showAutosave(await api.call('project.info'));
    } catch (err) { banner(err.message, 'bad'); }
  }
  $('#stAutoMode').addEventListener('change', setAutosave);
  $('#stAutoMin').addEventListener('change', setAutosave);
  $('#stStartup').addEventListener('change', async (e) => {
    try { await api.call('project.startup.set', { id: e.target.value === '' ? null : Number(e.target.value) }); } catch (err) { banner(err.message, 'bad'); }
  });
  $('#stQlcFades').addEventListener('change', async (e) => {
    try { await api.call('project.extra.set', { key: 'qlcExport', value: { showFades: e.target.value } }); } catch (err) { banner(err.message, 'bad'); }
  });
  api.on('project.state', (d) => { if (dlg.open && tab === 'projekt' && d) showAutosave(d); });

  // ---------------------------------------------------------------- Verbindung & Geräte
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const who = (c) => (c.user ? (c.user.startsWith('pin:') ? t('mit {role}-PIN', { role: ROLE_NAMES[c.user.slice(4)]?.() || c.user.slice(4) }) : c.user) : t('ohne Anmeldung'));
  async function renderClients() {
    const box = $('#stClients');
    if (!api.can('technician')) { box.innerHTML = `<li class="muted small">${t('Die Liste sieht man ab der Rolle Techniker.')}</li>`; $('#stClientsN').textContent = ''; return; }
    try {
      const r = await api.call('system.clients');
      $('#stClientsN').textContent = '· ' + r.count;
      box.innerHTML = r.clients.sort((a, b) => (b.self - a.self) || String(a.since).localeCompare(String(b.since))).map((c) => `<li>
        <b class="${c.self ? 'me' : ''}">${esc(ROLE_NAMES[c.role]?.() || c.role)}</b><small class="muted">${esc(who(c))}${c.self ? ' · ' + t('dieses Gerät') : ''}</small>
        <span class="grow"></span><small class="muted">${t('seit {time}', { time: esc(fmtTime(c.since)) })}${c.ip ? ' · ' + esc(c.ip) : ''}</small></li>`).join('');
    } catch (e) { box.innerHTML = `<li class="muted small">${esc(e.message)}</li>`; }
  }
  function renderConnInfo() {
    if (!dlg.open || tab !== 'verbindung') return;
    const lv = ctx.conn?.level || { level: 'ok' };
    const st = { ok: t('Verbindung gut'), slow: t('Verbindung langsam oder holprig'), off: t('Keine Verbindung'), busy: t('Lädt oder speichert …') }[lv.level];
    $('#stConn').innerHTML = `<dt>${t('Zustand')}</dt><dd>${esc(st)}</dd><dt>${t('Antwortzeit')}</dt><dd>${api.connected && api.rtt ? Math.round(api.rtt) + ' ms' : '–'}</dd>
      <dt>${t('Verbunden seit')}</dt><dd>${api.connected && api.lastOpen ? new Date(api.lastOpen).toLocaleTimeString(locale()) : '–'}</dd>
      <dt>${t('Adresse')}</dt><dd translate="no">${esc(location.host)}</dd>`;
  }
  function renderConn() {
    renderConnInfo(); renderClients();
    const s = (ms) => (ms >= 1000 ? (ms / 1000).toLocaleString(locale()) + ' s' : ms + ' ms');
    $('#stTimings').innerHTML = [
      [t('Bedienung gesperrt nach'), s(TIMINGS.GRACE_MS)], [t('Hinweistafel nach'), s(TIMINGS.OVERLAY_MS)], [t('„keine Antwort“ (gelb) nach'), s(TIMINGS.STALE_WARN_MS)],
      [t('Antwortzeit „langsam“ ab'), s(TIMINGS.SLOW_RTT_MS)], [t('„holprig“ nach Aussetzer'), s(TIMINGS.RECENT_DROP_MS)], [t('App stockt ab'), s(TIMINGS.LAG_MS)],
    ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }
  setInterval(renderConnInfo, 1000);
  $('#stClientsReload').onclick = () => renderClients();
  $('#stReconnect').onclick = () => { if (api.connected && api.ws) api.drop('manual'); api.connectNow(); };

  // ---------------------------------------------------------------- Zugang (Übersicht der Rollen; Einstellungen des Admins in access.js)
  async function renderAccess() {
    const role = api.role;
    $('#acMe').textContent = (ROLE_NAMES[role]?.() || role) + (api.hello?.user ? ` (${api.hello.user.startsWith('pin:') ? t('PIN') : api.hello.user})` : '');
    $('#acPwBtn').hidden = !api.hello?.user || api.hello.user.startsWith('pin:');
    $('#acLogout').hidden = !api.hello?.user;
    let s = null;
    if (api.can('admin')) { try { s = await api.call('auth.settings.get'); } catch { s = null; } ctx.access?.render(); }
    const yes = (txt) => `<span class="ok">✓ ${esc(txt)}</span>`, no = (txt) => `<span class="no">${esc(txt)}</span>`;
    const accounts = (r) => (s ? s.users.filter((u) => u.role === r).length : 0);
    const acc = (r) => (s ? (accounts(r) ? yes(tn(accounts(r), '1 Konto', '{n} Konten')) : no(t('kein Konto'))) : '');
    const rows = [
      ['guest', t('zusehen: Licht, Ablauf und Raum ansehen, nichts schalten'),
        s ? (s.guest ? (s.guestRole !== 'guest' ? `<span class="warn">⚠ ${esc(t('ohne Anmeldung – darf sogar: {role}', { role: ROLE_NAMES[s.guestRole]?.() }))}</span>` : yes(t('ohne Anmeldung erlaubt'))) : no(t('ohne Anmeldung gesperrt'))) : ''],
      ['operator', t('bedienen: Szenen, Fader, Ablauf, Lieder, Notfall-Looks'), s ? [s.pins.operator ? yes(t('PIN gesetzt')) : no(t('keine PIN')), acc('operator')].join(' · ') : ''],
      ['technician', t('zusätzlich einrichten: Lampen, Szenen, Lieder, Raum, Projekte speichern'), s ? [s.pins.technician ? yes(t('PIN gesetzt')) : no(t('keine PIN')), acc('technician')].join(' · ') : ''],
      ['admin', t('alles: Zugänge, Ausgänge, Projekte öffnen, Updates, Sicherungen, KI-Assistent'), s ? (s.hasAdmin ? yes(t('Passwort gesetzt') + ' · ' + tn(accounts('admin'), '1 Konto', '{n} Konten')) : `<span class="warn">⚠ ${esc(t('kein Passwort – offen'))}</span>`) : ''],
    ];
    $('#acRoles').innerHTML = rows.map(([r, may, how]) => `<tr${r === role ? ' class="cur"' : ''}><td>${esc(ROLE_NAMES[r]())}${r === role ? ' ◀' : ''}</td><td>${esc(may)}</td><td>${how || `<span class="no">${esc(t('sieht nur der Admin'))}</span>`}</td></tr>`).join('');
  }
  $('#acLogout').onclick = async () => { try { await api.logout(); } catch (e) { banner(e.message, 'bad'); } setTimeout(() => { if (dlg.open) showTab(visible('zugang') ? 'zugang' : 'geraet'); }, 600); };
  api.on('hello', () => { if (dlg.open) setTimeout(() => showTab(wanted && visible(wanted) ? wanted : tab), 50); });

  // ---------------------------------------------------------------- System
  function renderSystem() {
    const i = ctx.st?.info;
    $('#stAbout').textContent = i ? t('{name} · API {api} · Basis QLC+ {qlc}', { name: i.name, api: i.api, qlc: i.qlcVersion }) : '';
    // „Beenden“ nur, wo es geht (Windows, kein Dienst) und nur für Admins
    $('#stQuitRow').hidden = true;
    loadHttps();
    if (api.can('admin')) api.call('system.capabilities').then((c) => { $('#stQuitRow').hidden = !(c.canQuit && api.can('admin')); }).catch(() => {});
  }
  // ---------------------------------------------------------------- System › HTTPS (nur Admin; lightdeck/server/ldchttps.cpp)
  let https = null;
  function showHttps(st, err) {
    if (st) https = st;
    const s = https;
    const box = $('#stHttpsBox'), on = $('#stHttpsOn');
    $('#stHttpsErr').hidden = !err && !s?.error;
    $('#stHttpsErr').textContent = err || s?.error || '';
    if (!s) return;
    on.checked = !!s.enabled;
    on.disabled = !s.available;
    box.hidden = !s.available;
    if (document.activeElement !== $('#stHttpsPort')) $('#stHttpsPort').value = s.port;
    $('#stHttpsRedirect').checked = !!s.redirect;
    const live = s.enabled && s.listening;
    $('#stHttpsState').textContent = !s.available ? t('nicht verfügbar: {reason}', { reason: s.unavailableReason || '?' })
      : live ? t('an – Port {port}', { port: s.port }) : t('aus – verschlüsselte Verbindung, nötig für Kamera und Mikrofon im Browser');
    const host = /^(localhost|127\.|\[?::1)/.test(location.hostname) ? (s.cert?.ips || []).find((ip) => !ip.includes(':') && !ip.startsWith('127.')) || location.hostname : location.hostname;
    const url = `https://${host}:${s.port}/app/`;
    $('#stHttpsOpen').href = url;
    for (const a of [$('#stHttpsOpen'), $('#stHttpsCert')]) a.setAttribute('aria-disabled', String(!live));
    $('#stHttpsRenew').disabled = !live;
    $('#stHttpsInfo').innerHTML = live && s.ca ? [
      esc(t('Adresse: {url}', { url })),
      esc(t('Gilt für: {names}', { names: [...(s.cert?.dns || []), ...(s.cert?.ips || [])].join(', ') })),
      esc(t('Zertifikat gültig bis {date} (erneuert sich selbst)', { date: new Date(s.cert?.notAfter).toLocaleDateString(locale()) })),
      `${esc(t('Fingerabdruck der CA (SHA-256):'))} <code translate="no">${esc(s.ca.fingerprint)}</code>`,
    ].join('<br>') : esc(t('Beim Einschalten erzeugt LightDeck eine eigene Zertifizierungsstelle. Sie bleibt nur auf diesem Gerät und kommt nie in Projekte oder Sicherungen.'));
  }
  async function loadHttps() {
    if (!api.can('admin')) return;
    try { showHttps(await api.call('https.status')); } catch (e) { showHttps(null, e.message); }
  }
  async function setHttps(params, busyText) {
    $('#stHttpsState').textContent = busyText || t('Speichere …');
    try { showHttps(await api.call('https.enable', params)); } catch (e) { showHttps(null, e.message); }
  }
  $('#stHttpsOn').onchange = () => {
    const port = Number($('#stHttpsPort').value) || https?.port || 9443;
    setHttps({ on: $('#stHttpsOn').checked, port }, $('#stHttpsOn').checked ? t('Erzeuge Zertifikat …') : undefined);
  };
  $('#stHttpsPort').onchange = () => {
    const port = Number($('#stHttpsPort').value);
    if (!Number.isInteger(port)) { showHttps(null, t('Port ungültig: erlaubt sind 443 und 1024–65535')); return; }
    setHttps({ on: !!https?.enabled, port });
  };
  $('#stHttpsRedirect').onchange = () => setHttps({ on: !!https?.enabled, redirect: $('#stHttpsRedirect').checked });
  $('#stHttpsRenew').onclick = async () => {
    if (!(await uiConfirm(t('Server-Zertifikat neu ausstellen (z. B. nach neuer IP-Adresse)?\nDie Zertifizierungsstelle bleibt gleich – installierte Geräte vertrauen weiter.'), { ok: t('Erneuern') }))) return;
    try { showHttps(await api.call('https.renew')); banner(t('Zertifikat erneuert.')); } catch (e) { showHttps(null, e.message); }
  };

  $('#stBackups').onclick = () => { ctx.runMenu('projects'); setTimeout(() => { const d = $('#pjAuto'); if (d) { d.open = true; d.scrollIntoView({ block: 'center' }); } }, 300); };
  $('#stRestart').onclick = async () => {
    if (!(await uiConfirm(t('LightDeck jetzt neu starten?\nDas Licht geht kurz aus, alle Geräte verbinden sich danach von selbst wieder.'), { danger: true, ok: t('Neu starten') }))) return;
    try { await api.call('system.restart'); banner(t('Startet neu … die Seite verbindet sich gleich wieder.')); dlg.close(); } catch (e) { banner(e.message, 'bad'); }
  };

  $('#stQuit').onclick = async () => {
    const lights = await uiConfirmChoice(t('LightDeck jetzt beenden?\nDanach ist das Pult von keinem Gerät mehr erreichbar (auch nicht von Handy oder Tablet), bis es am PC wieder gestartet wird.'),
      { danger: true, ok: t('Beenden'), choice: 'off', choices: [{ value: 'off', label: t('Licht vorher aus') }, { value: 'keep', label: t('Licht so lassen') }] });
    if (!lights) return;
    try {
      const af = await api.call('project.extra.get', { key: 'allOffFadeMs' }).catch(() => null);
      await api.call('system.quit', { lights, fade: typeof af?.value === 'number' ? af.value : 1000 });
      dlg.close();
    } catch (e) { banner(e.message, 'bad'); }
  };

  return { open, showTab, get tab() { return tab; }, get isOpen() { return dlg.open; } };
}
