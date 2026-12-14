// LightDeck Console – Zugang: Gastzugang, PIN je Rolle (Admin), eigenes Passwort ändern.
// Neue Datei für LightDeck Console (Apache-2.0). API: auth.settings.get, auth.guest.set, auth.pin.set, auth.password.set.
import { t } from './i18n.js';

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
    if (!confirm(t('Konto „{name}“ löschen? Angemeldete Geräte mit diesem Konto werden abgemeldet.', { name: u }))) return;
    try { await api.call('auth.users.remove', { user: u }); } catch (err) { banner(err.message, 'bad'); }
    render();
  });
  $('#dlgAccess').addEventListener('click', async (e) => {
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

  return {
    openAccess() { $('#acPinOp').value = ''; $('#acPinTech').value = ''; $('#dlgAccess').showModal(); render(); },
    openPassword() { $('#pwOld').value = ''; $('#pwNew').value = ''; $('#pwError').textContent = ''; $('#dlgPassword').showModal(); },
  };
}
