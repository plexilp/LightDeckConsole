// LightDeck Console – „📣 Redner-Fernbedienung“ einrichten (Ideen-Sammlung 3, Nr. 6; Notion „Paket 3“).
// Neue Datei für LightDeck Console (Apache-2.0).
// Ab Techniker: je Fernbedienung ein Ablauf, ein Zufalls-Link (QR-Code) und eine kurze PIN, optional mit Ablaufzeit.
// Link und PIN zeigt der Server nur beim Anlegen bzw. „⟳ Neu erzeugen“ (gespeichert sind nur Hashes) – danach nur neu erzeugen.
// API: remote.list/create/regenerate/delete (lightdeck/server/ldcremote.cpp). Die Seite für den Redner: redner.html + js/redner.js.
import { t, tn, tServer, locale } from './i18n.js';
import { candidateUrls, qrSvg } from './connect.js';
import { fnOptions } from './fnselect.js';
import { uiConfirm } from './uidialog.js';

const EXPIRY = () => [[0, t('ohne Ablauf')], [3 * 3600, t('3 Stunden')], [12 * 3600, t('12 Stunden')], [86400, t('1 Tag')], [7 * 86400, t('7 Tage')]];

/** Link zur Redner-Seite (Token im #-Teil: er geht nicht an den Server und steht in keinem Protokoll) */
export function remoteUrl(base, token) { return `${base.replace(/\/app\/?$/, '')}/app/redner.html#${token}`; }

/** @param {{api, st, $, esc, banner, canSetup, askLogin}} ctx */
export function mountRemoteAdmin(ctx) {
  const { api, st, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgRemote'; dlg.className = 'wide rmdlg';
  document.body.append(dlg);
  let list = [], fresh = null, urls = [], addr = 0, preset = null;

  const fmt = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const chasers = () => (st.fnList || []).filter((f) => f.type === 'Chaser' || f.type === 'Sequence');
  const base = () => (urls[addr]?.url || `${location.origin}/app/`);

  function freshHtml() {
    if (!fresh) return '';
    const url = remoteUrl(base(), fresh.token);
    return `<section class="rmfresh" data-rmfresh><h3>📣 ${esc(fresh.name)} <small class="muted" translate="no">${esc(fresh.chaserName || '')}</small></h3>
      <div class="rmfreshgrid"><div class="rmqr" data-rmqr>${qrSvg(url)}</div>
        <div class="rmfreshtext"><p class="small">${esc(t('Mit dem Handy scannen oder den Link schicken. Dann die PIN eingeben.'))}</p>
          <div class="rmpin"><span class="muted small">${esc(t('PIN'))}</span><b data-rmpin translate="no">${esc(fresh.pin)}</b></div>
          ${urls.length > 1 ? `<label class="small">${esc(t('Adresse'))} <select data-rmaddr>${urls.map((u, i) => `<option value="${i}" ${i === addr ? 'selected' : ''}>${esc(u.label)} – ${esc(u.url)}</option>`).join('')}</select></label>` : ''}
          <a class="rmurl" data-rmurl href="${esc(url)}" target="_blank" rel="noopener" translate="no">${esc(url)}</a>
          <div class="row wrap"><button type="button" data-rmcopy>📋 ${esc(t('Link kopieren'))}</button></div>
          <p class="small warn">${esc(t('Link und PIN sind nur jetzt sichtbar. Später lassen sie sich nur neu erzeugen – der alte Link gilt dann nicht mehr.'))}</p></div></div></section>`;
  }
  function render() {
    const ex = EXPIRY();
    dlg.innerHTML = `<form method="dialog"><h2>📣 ${esc(t('Redner-Fernbedienung'))}</h2>
      <p class="muted small">${esc(t('Ein Link mit PIN für Redner, Pastor oder Moderation: nur „Weiter“ und „Zurück“ in einem Ablauf – sonst nichts. Funktioniert im WLAN des Pults, über HTTP und HTTPS.'))}</p>
      ${freshHtml()}
      <h3 class="sth">${esc(t('Fernbedienungen'))}</h3>
      <ul class="pjlist rmlist">${list.map((r) => `<li data-rmid="${esc(r.id)}"><div class="pjrow"><b>${esc(r.name)}</b>
          <small class="muted" translate="no">${esc(r.chaserName || '')}</small>${r.valid ? '' : `<small class="bad">${esc(t('Ablauf fehlt im geöffneten Projekt'))}</small>`}
          <span class="grow"></span><button type="button" data-rmregen>⟳ ${esc(t('Neu erzeugen'))}</button><button type="button" class="danger" data-rmdel>${esc(t('Löschen'))}</button></div>
          <small class="muted">${esc([r.expired ? t('abgelaufen') : r.expires ? t('gilt bis {time}', { time: fmt(r.expires) }) : t('ohne Ablauf'),
            r.lastUsed ? t('zuletzt benutzt {time}', { time: fmt(r.lastUsed) }) : t('noch nicht benutzt'),
            r.sessions ? tn(r.sessions, '1 Gerät verbunden', '{n} Geräte verbunden') : '', r.locked ? t('gesperrt (zu viele falsche PINs)') : ''].filter(Boolean).join(' · '))}</small></li>`).join('')
        || `<li class="muted small">${esc(t('Noch keine Fernbedienung.'))}</li>`}</ul>
      <h3 class="sth">${esc(t('Neue Fernbedienung'))}</h3>
      <div class="rmform">
        <label>${esc(t('Name'))} <input data-rmname maxlength="60" value="${esc(t('Redner'))}"></label>
        <label>${esc(t('Ablauf'))} <select data-rmcue>${fnOptions(chasers(), { selected: preset ?? localStorage.getItem('ldc.cue.id') ?? '', none: t('(kein Ablauf im Projekt)') })}</select></label>
        <label>${esc(t('PIN'))} <input data-rmownpin inputmode="numeric" maxlength="6" pattern="[0-9]{4,6}" placeholder="${esc(t('leer = zufällig (4 Ziffern)'))}" autocomplete="off"></label>
        <label>${esc(t('Gültig'))} <select data-rmexp>${ex.map(([v, l]) => `<option value="${v}" ${v === 12 * 3600 ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      </div>
      <div class="row wrap end"><button type="button" class="primary" data-rmcreate ${chasers().length ? '' : 'disabled'}>＋ ${esc(t('Anlegen'))}</button>
        <span class="grow"></span><button value="ok">${esc(t('Schließen'))}</button></div></form>`;
  }
  async function load() {
    try { list = (await api.call('remote.list')).remotes || []; } catch (e) { list = []; banner(tServer(e.message), 'bad'); }
    render();
  }
  const pinOk = (p) => !p || /^[0-9]{4,6}$/.test(p);
  dlg.addEventListener('click', async (e) => {
    const q = (s) => dlg.querySelector(s);
    if (e.target.closest('[data-rmcreate]')) {
      const pin = q('[data-rmownpin]').value.trim();
      if (!pinOk(pin)) { banner(t('Die PIN braucht 4–6 Ziffern.'), 'bad'); return; }
      try {
        fresh = await api.call('remote.create', { name: q('[data-rmname]').value.trim(), chaser: Number(q('[data-rmcue]').value), expiresSec: Number(q('[data-rmexp]').value), ...(pin ? { pin } : {}) });
      } catch (err) { banner(tServer(err.message), 'bad'); return; }
      await load(); return;
    }
    if (e.target.closest('[data-rmcopy]')) {
      const url = remoteUrl(base(), fresh.token), b = e.target.closest('[data-rmcopy]');
      try { await navigator.clipboard.writeText(url); b.textContent = t('✓ Kopiert'); } catch { b.textContent = url; }
      return;
    }
    const li = e.target.closest('[data-rmid]'); if (!li) return;
    const r = list.find((x) => x.id === li.dataset.rmid); if (!r) return;
    if (e.target.closest('[data-rmregen]')) {
      if (!(await uiConfirm(t('Neuen Link und neue PIN für „{name}“ erzeugen? Der bisherige Link gilt dann nicht mehr, verbundene Geräte müssen neu scannen.', { name: r.name }), { ok: t('Neu erzeugen') }))) return;
      try { fresh = await api.call('remote.regenerate', { id: r.id }); } catch (err) { banner(tServer(err.message), 'bad'); return; }
      await load(); return;
    }
    if (e.target.closest('[data-rmdel]')) {
      if (!(await uiConfirm(t('Fernbedienung „{name}“ löschen? Der Link gilt dann nicht mehr.', { name: r.name }), { danger: true, ok: t('Löschen') }))) return;
      try { await api.call('remote.delete', { id: r.id }); } catch (err) { banner(tServer(err.message), 'bad'); return; }
      if (fresh?.id === r.id) fresh = null;
      await load();
    }
  });
  dlg.addEventListener('change', (e) => {
    if (e.target.matches('[data-rmaddr]')) {
      addr = Number(e.target.value) || 0;
      const url = remoteUrl(base(), fresh.token);
      dlg.querySelector('[data-rmqr]').innerHTML = qrSvg(url);
      const a = dlg.querySelector('[data-rmurl]'); a.href = url; a.textContent = url;
    }
  });
  dlg.addEventListener('close', () => { fresh = null; dlg.innerHTML = ''; });   /* Link und PIN nicht im Speicher der Seite lassen */

  async function open(o = {}) {
    if (!ctx.canSetup()) { ctx.askLogin(); return; }
    preset = o.chaser ?? null; fresh = null;
    render();
    if (!dlg.open) dlg.showModal();
    try { urls = candidateUrls(location, await api.call('system.network')); } catch { urls = []; }
    addr = 0;
    await load();
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-remote]'); if (b) { e.preventDefault(); open({ chaser: b.dataset.remote ? Number(b.dataset.remote) : undefined }); } });
  return { open };
}
