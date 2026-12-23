// LightDeck Console – Zugang: Gastzugang, PIN je Rolle (Admin), eigenes Passwort ändern, angemeldete Geräte (Sitzungen).
// Seit Redesign R2 ein Reiter in ⚙ Einstellungen (#dlgSettings, Bereich „zugang“); settings.js ruft render() beim Öffnen des Reiters.
// Neue Datei für LightDeck Console (Apache-2.0). API: auth.settings.get, auth.guest.set, auth.pin.set, auth.password.set.
// KI-Assistent (MCP): mcp.settings.get/set, mcp.key.create/revoke – der Schlüssel wird nur einmal angezeigt.
// Änderungen durch die KI (Stufe M2): mcp.changes.get/undo, mcp.session.revert, mcp.marks.accept; Hinweis bei Ereignis mcp.change.
import { t, tServer, locale } from './i18n.js';
import { uiConfirm, uiPrompt } from './uidialog.js';

const ROLE = { operator: t('Bediener'), technician: t('Techniker'), admin: t('Admin') };

/** @param {{api, $, esc, banner}} ctx */
export function mountAccess(ctx) {
  const { api, $, esc, banner } = ctx;

  async function render() {
    try {
      const s = await api.call('auth.settings.get');
      $('#acGuest').checked = !!s.guest;
      $('#acGuestRole').value = s.guestRole || 'guest'; $('#acGuestRole').disabled = !s.guest || !s.hasAdmin;
      $('#acGuest').disabled = !s.hasAdmin;
      $('#acProtect').hidden = !!s.hasAdmin;
      showGuestWarn();
      $('#acGuestState').textContent = !s.hasAdmin ? t('(erst Zugang schützen)') : s.guest ? t('an') : t('aus – nur mit PIN oder Konto');
      // Eingaben nicht leeren: die Antwort kann kommen, während schon getippt wird (leeren beim Öffnen/nach dem Setzen)
      $('#acPinOp').placeholder = s.pins.operator ? t('gesetzt – neue eingeben zum Ändern') : t('nicht gesetzt');
      $('#acPinTech').placeholder = s.pins.technician ? t('gesetzt – neue eingeben zum Ändern') : t('nicht gesetzt');
      const me = api.hello?.user;
      $('#acUsers').innerHTML = s.users.map((u) => `<li><div class="pjrow"><b>${esc(u.user)}</b><small class="muted">${ROLE[u.role] || u.role}${u.user === me ? ' · ' + t('du') : ''}</small>
        <span class="grow"></span>${u.user === me ? '' : `<button type="button" data-rmuser="${esc(u.user)}">${t('Löschen')}</button>`}</div></li>`).join('');
    } catch (e) { banner(e.message, 'bad'); }
  }
  // Zugang schützen: Admin-Konto anlegen, damit anmelden, dann ohne Anmeldung nur noch zusehen
  const nextOpen = () => new Promise((res) => { const off = api.on('open', () => { off(); res(); }); setTimeout(() => { off(); res(); }, 5000); });
  $('#acProtectGo').onclick = async () => {
    const pw = $('#acProtectPw').value, pw2 = $('#acProtectPw2').value;
    if (pw.length < 8) { banner(t('Das Passwort braucht mindestens 8 Zeichen.'), 'bad'); return; }
    if (pw !== pw2) { banner(t('Die beiden Passwörter sind verschieden.'), 'bad'); return; }
    try {
      await api.call('auth.users.add', { user: 'admin', password: pw, role: 'admin' });
      const opened = nextOpen();
      await api.login({ user: 'admin', password: pw });
      await opened;
      await api.call('auth.guest.set', { role: 'guest' });
      $('#acProtectPw').value = ''; $('#acProtectPw2').value = '';
      banner(t('Zugang geschützt. Angemeldet als admin – andere dürfen ohne Anmeldung nur zusehen.')); setTimeout(() => banner(''), 5000);
    } catch (err) { banner(err.message, 'bad'); }
    render();
  };

  function showGuestWarn() {
    const r = $('#acGuestRole').value, w = $('#acGuestWarn');
    w.hidden = r === 'guest' || !$('#acGuest').checked;
    w.className = 'small ' + (r === 'admin' ? 'bad' : 'muted');
    w.textContent = r === 'admin'
      ? t('Jeder im WLAN kann alles ändern, auch Zugänge, Projekte und Ausgänge. Nur in einem geschützten Netz (z. B. eigenes Pult-WLAN) verwenden.')
      : r === 'technician' ? t('Jeder im WLAN kann Szenen, Lampen und Abläufe ändern. Zugänge und Ausgänge bleiben beim Admin.')
        : t('Jeder im WLAN kann Licht schalten, aber nichts einrichten.');
  }
  $('#acGuestRole').addEventListener('change', async (e) => {
    showGuestWarn();
    try { await api.call('auth.guest.set', { role: e.target.value }); } catch (err) { banner(err.message, 'bad'); }
    render();
  });
  $('#acGuest').addEventListener('change', async (e) => {
    try { await api.call('auth.guest.set', { enabled: e.target.checked }); } catch (err) { banner(err.message, 'bad'); }
    render();
  });
  $('#acAddUser').onclick = async () => {
    try {
      await api.call('auth.users.add', { user: $('#acNewUser').value.trim(), password: $('#acNewPw').value, role: $('#acNewRole').value });
      banner(t('Konto „{name}“ angelegt.', { name: $('#acNewUser').value.trim() })); setTimeout(() => banner(''), 2500);
      $('#acNewUser').value = ''; $('#acNewPw').value = '';
    } catch (e) { banner(e.message, 'bad'); }
    render();
  };
  $('#acUsers').addEventListener('click', async (e) => {
    const u = e.target.dataset.rmuser; if (!u) return;
    if (!(await uiConfirm(t('Konto „{name}“ löschen? Angemeldete Geräte mit diesem Konto werden abgemeldet.', { name: u }), { danger: true, ok: t('Löschen') }))) return;
    try { await api.call('auth.users.remove', { user: u }); } catch (err) { banner(err.message, 'bad'); }
    render();
  });
  $('#dlgSettings').addEventListener('click', async (e) => {
    const set = e.target.dataset.pin, del = e.target.dataset.pindel;
    if (!set && !del) return;
    const role = set || del;
    const input = role === 'operator' ? $('#acPinOp') : $('#acPinTech');
    if (set && input.value.trim().length < 4) { banner(t('Die PIN braucht 4–12 Zeichen.'), 'bad'); return; }
    try {
      await api.call('auth.pin.set', { role, pin: set ? input.value.trim() : null });
      input.value = '';
      banner(set ? t('{role}-PIN gesetzt.', { role: ROLE[role] }) : t('{role}-PIN gelöscht.', { role: ROLE[role] })); setTimeout(() => banner(''), 2500);
    } catch (err) { banner(err.message, 'bad'); }
    render();
  });

  // ---- KI-Assistent (MCP): Schalter, Rolle, Schlüssel (nur einmal sichtbar), Befehl für Claude Code
  let mcpKey = '';   // gerade erzeugter Schlüssel – nur bis das Fenster geschlossen wird
  let mcpIps = [];
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString() : '');
  const mcpUrl = (host) => `${location.protocol}//${host}/mcp`;
  const mcpCmd = (host) => `claude mcp add --transport http lightdeck ${mcpUrl(host)} --header "Authorization: Bearer ${mcpKey || t('DEIN-SCHLÜSSEL')}"`;
  async function copyText(text, btn) {
    const old = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = t('✓ Kopiert'); } catch (_) { (await uiPrompt(t('Zum Kopieren:'), text)); }
    setTimeout(() => { btn.textContent = old; }, 2000);
  }
  async function renderMcp() {
    let s;
    try { s = await api.call('mcp.settings.get'); } catch (e) { $('#acMcp').hidden = true; return; }
    $('#acMcp').hidden = false;
    $('#acMcpOn').checked = !!s.enabled; $('#acMcpOn').disabled = !!s.disabledByServer;
    $('#acMcpRole').value = s.role || 'read';
    $('#acMcpHuman').checked = !!s.allowEditHuman; $('#acMcpHuman').disabled = s.role !== 'prepare';
    $('#acMcpPreview').checked = !!s.allowPreview; $('#acMcpPreview').disabled = s.role !== 'prepare';
    $('#acMcpRevoke').disabled = !s.hasKey;
    $('#acMcpKey').textContent = '🔑 ' + (s.hasKey ? t('Neuen Schlüssel erzeugen') : t('Schlüssel erzeugen'));
    const st = s.disabledByServer ? t('Auf diesem Gerät abgeschaltet (vom Betreiber).')
      : !s.enabled ? t('Aus – die KI kann nicht zugreifen.')
        : !s.hasKey ? t('An, aber noch kein Schlüssel – erst einen erzeugen.')
          : t('An. Schlüssel endet auf „…{hint}“, erzeugt {time}.', { hint: s.keyHint, time: fmtTime(s.keyCreated) })
            + (s.lastUsed ? ' ' + t('Zuletzt benutzt {time} von {client}.', { time: fmtTime(s.lastUsed), client: s.lastClient || '?' }) : '');
    $('#acMcpState').textContent = st;
    $('#acMcpNew').hidden = !mcpKey; $('#acMcpKeyVal').value = mcpKey;
    $('#acMcpCmd').value = mcpCmd(location.host);
    const port = location.port ? ':' + location.port : '';
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    $('#acMcpIps').textContent = mcpIps.length
      ? (local ? t('Von einem anderen Rechner im Netz statt {host} eine dieser Adressen verwenden:', { host: location.host }) : t('Adressen dieses Geräts im Netz:'))
        + ' ' + mcpIps.map((ip) => mcpUrl(ip + port)).join(' · ')
      : '';
  }
  $('#acMcpOn').addEventListener('change', async (e) => {
    try { await api.call('mcp.settings.set', { enabled: e.target.checked }); } catch (err) { banner(err.message, 'bad'); }
    renderMcp();
  });
  $('#acMcpRole').addEventListener('change', async (e) => {
    try { await api.call('mcp.settings.set', { role: e.target.value }); } catch (err) { banner(err.message, 'bad'); }
    renderMcp();
  });
  $('#acMcpHuman').addEventListener('change', async (e) => {
    try { await api.call('mcp.settings.set', { allowEditHuman: e.target.checked }); } catch (err) { banner(err.message, 'bad'); }
    renderMcp();
  });
  $('#acMcpPreview').addEventListener('change', async (e) => {
    try { await api.call('mcp.settings.set', { allowPreview: e.target.checked }); } catch (err) { banner(err.message, 'bad'); }
    renderMcp();
  });
  $('#acMcpKey').onclick = async () => {
    if (!$('#acMcpRevoke').disabled && !(await uiConfirm(t('Neuen Schlüssel erzeugen? Der bisherige gilt dann nicht mehr – verbundene KI-Programme müssen neu eingerichtet werden.'), { danger: true, ok: t('Neu erzeugen') }))) return;
    try {
      const r = await api.call('mcp.key.create');
      mcpKey = r.key || '';
      if (!r.enabled && !r.disabledByServer) await api.call('mcp.settings.set', { enabled: true });
      banner(t('Schlüssel erzeugt. Er wird nur jetzt angezeigt – gleich kopieren.')); setTimeout(() => banner(''), 4000);
    } catch (err) { banner(err.message, 'bad'); }
    renderMcp();
  };
  $('#acMcpRevoke').onclick = async () => {
    if (!(await uiConfirm(t('Schlüssel widerrufen? Verbundene KI-Programme haben dann keinen Zugriff mehr.'), { danger: true, ok: t('Widerrufen') }))) return;
    try { await api.call('mcp.key.revoke'); mcpKey = ''; banner(t('Schlüssel widerrufen.')); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
    renderMcp();
  };
  $('#acMcpCopyKey').onclick = () => copyText(mcpKey, $('#acMcpCopyKey'));
  $('#acMcpCopyCmd').onclick = () => copyText($('#acMcpCmd').value, $('#acMcpCopyCmd'));
  $('#dlgSettings').addEventListener('close', () => { mcpKey = ''; $('#acMcpKeyVal').value = ''; $('#acMcpNew').hidden = true; $('#acMcpCmd').value = mcpCmd(location.host); });

  // ---- Änderungen durch die KI: Protokoll (neueste zuerst, je Sitzung), ↺ je Eintrag, „Sitzung zurücknehmen“, „✓ Alles übernehmen“
  const fmtShort = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const noteText = (n) => String(n).split(' · ').map((x) => tServer(x)).join(' · ');   /* Server hängt mehrere Notizen mit „ · “ an */
  async function renderChanges() {
    let r;
    try { r = await api.call('mcp.changes.get'); } catch (_) { $('#acMcpLog').hidden = true; return; }
    $('#acMcpLog').hidden = false;
    const sessions = new Map((r.sessions || []).map((x) => [x.session, x]));
    const order = [];
    for (const e of r.entries) if (!order.includes(e.session)) order.push(e.session);
    $('#acMcpChanges').innerHTML = order.map((sid) => {
      const ses = sessions.get(sid) || {};
      const list = r.entries.filter((e) => e.session === sid);
      const open = list.some((e) => !e.undone);
      return `<li class="mcpses"><div class="mcpseshead"><b>🤖 ${esc(ses.client || list[0]?.client || 'KI')}</b>
          <small class="muted">${t('Sitzung ab {time}', { time: fmtShort(ses.started || list[list.length - 1]?.time) })}${ses.reverted ? ' · ' + t('zurückgenommen') : ''}</small>
          <span class="grow"></span>${ses.backup && !ses.reverted ? (ses.backupExists === false ? `<small class="muted">${t('Sicherung nicht mehr vorhanden – nur einzeln zurücknehmen')}</small>`
            : `<button type="button" class="danger" data-mcprevert="${esc(sid)}" ${open ? '' : 'disabled'}>⟲ ${t('Sitzung zurücknehmen')}</button>`) : ''}</div>
        <ul>${list.map((e) => `<li class="mcpentry ${e.undone ? 'undone' : ''}"><span class="mcptime">${esc(fmtShort(e.time))}</span>
          <span class="mcptext" translate="no">${esc(tServer(e.summary))}${e.note ? `<small class="muted"> · ${esc(noteText(e.note))}</small>` : ''}</span>
          ${e.undone ? `<small class="muted">${t('zurückgenommen')}</small>` : e.undoable ? `<button type="button" data-mcpundo="${e.id}">↺ ${t('rückgängig')}</button>` : e.tool === 'preview_live' ? '' : `<small class="muted">${t('nur mit der ganzen Sitzung')}</small>`}</li>`).join('')}</ul></li>`;
    }).join('') || `<li class="muted small">${t('Noch keine Änderungen durch die KI.')}</li>`;
  }
  $('#acMcpReload').onclick = () => renderChanges();
  $('#acMcpAcceptAll').onclick = async () => {
    try { await api.call('mcp.marks.accept', { all: true }); banner(t('Alles von der KI Angelegte übernommen (🤖 entfernt).')); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
  };
  $('#acMcpChanges').addEventListener('click', async (e) => {
    const u = e.target.closest('[data-mcpundo]'), rv = e.target.closest('[data-mcprevert]');
    try {
      if (u) {
        u.disabled = true;
        const r = await api.call('mcp.changes.undo', { id: Number(u.dataset.mcpundo) });
        banner(t('Zurückgenommen: {text}', { text: tServer(r.summary) }) + (r.note ? ' – ' + noteText(r.note) : '')); setTimeout(() => banner(''), 4000);
      }
      if (rv) {
        if (!(await uiConfirm(t('Alle Änderungen dieser KI-Sitzung zurücknehmen?\nDas Projekt wird aus der Sicherung von vor der ersten Änderung geladen – auch Änderungen, die Menschen seitdem gemacht haben, gehen dabei verloren.'), { danger: true, ok: t('Zurücknehmen') }))) return;
        await api.call('mcp.session.revert', { session: rv.dataset.mcprevert });
        banner(t('Sitzung zurückgenommen – das Projekt wird aus der Sicherung geladen …')); setTimeout(() => banner(''), 5000);
      }
    } catch (err) { banner(err.message, 'bad'); }
    renderChanges();
  });
  // Hinweis auf allen Geräten, wenn die KI etwas geändert hat; offenes Protokoll nachführen
  api.on('mcp.change', (d) => {
    if (d.what !== 'undo' && d.what !== 'revert') banner('🤖 ' + t('Die KI hat etwas geändert: {text}', { text: tServer(d.summary) }), '', 6000);
    if ($('#dlgSettings').open && !$('#dlgSettings [data-panel="zugang"]').hidden) renderChanges();
  });

  $('#dlgPassword').addEventListener('close', async () => {
    if ($('#dlgPassword').returnValue !== 'ok') return;
    try {
      await api.call('auth.password.set', { old: $('#pwOld').value, new: $('#pwNew').value });
      banner(t('Passwort geändert. Andere Geräte mit diesem Konto müssen sich neu anmelden.')); setTimeout(() => banner(''), 4000);
    } catch (e) {
      $('#pwError').textContent = e.code === 'forbidden' ? t('Mit einer PIN angemeldet – Passwörter gibt es nur für Konten.') : e.message;
      $('#dlgPassword').showModal();
    }
  });

  // ---- angemeldete Geräte (Sitzungen): Rolle, seit wann, zuletzt aktiv, beenden (auth.sessions.list/revoke, nur Admin)
  const ROLE_ALL = { ...ROLE, guest: t('Gast') };
  async function renderSessions() {
    const box = $('#acSessions');
    try {
      const r = await api.call('auth.sessions.list');
      const list = r.sessions.sort((a, b) => (b.current - a.current) || String(b.lastSeen).localeCompare(String(a.lastSeen)));
      box.innerHTML = list.map((x) => `<li><b class="${x.current ? 'me' : ''}">${esc(ROLE_ALL[x.role] || x.role)}</b>
        <small class="muted">${x.user.startsWith('pin:') ? t('mit PIN') : esc(x.user)}${x.current ? ' · ' + t('dieses Gerät') : ''}${x.connected ? ' · ' + t('{n} verbunden', { n: x.connected }) : ''}</small>
        <span class="grow"></span><small class="muted">${t('angemeldet {time}', { time: fmtShort(x.created) })}</small>
        ${x.current ? '' : `<button type="button" class="danger" data-revoke="${esc(x.id)}">${t('Abmelden')}</button>`}</li>`).join('')
        || `<li class="muted small">${t('Niemand mit PIN oder Konto angemeldet.')}</li>`;
    } catch (e) { box.innerHTML = `<li class="muted small">${esc(e.message)}</li>`; }
  }
  $('#acSessReload').onclick = () => renderSessions();
  $('#acSessions').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-revoke]'); if (!b) return;
    if (!(await uiConfirm(t('Dieses Gerät abmelden? Es kann danach nur noch, was ohne Anmeldung erlaubt ist.'), { ok: t('Abmelden') }))) return;
    try { await api.call('auth.sessions.revoke', { session: b.dataset.revoke }); banner(t('Abgemeldet.')); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
    renderSessions();
  });

  return {
    /** Reiter „Zugang“ in ⚙ Einstellungen (nur Admin) neu füllen */
    render() {
      if (!api.can('admin')) return;
      $('#acPinOp').value = ''; $('#acPinTech').value = ''; render(); renderMcp(); renderChanges(); renderSessions();
      api.call('system.network').then((n) => { mcpIps = (n.addresses || []).map((a) => a.ip); renderMcp(); }).catch(() => {});
    },
    openPassword() { $('#pwOld').value = ''; $('#pwNew').value = ''; $('#pwError').textContent = ''; $('#dlgPassword').showModal(); },
  };
}
