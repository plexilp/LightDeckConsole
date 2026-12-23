// LightDeck Console – „Auf anderen Geräten öffnen“: Adresse als QR-Code und Link (auch Kiosk-Links für Tablets).
// Neue Datei für LightDeck Console (Apache-2.0). API: system.network. QR-Code: lib/qrcode.js (MIT).
import qrcode from '../lib/qrcode.js';
import { t } from './i18n.js';
import { uiPrompt } from './uidialog.js';

/** Adressen, unter denen andere Geräte im Netz die Oberfläche erreichen (beste zuerst) */
export function candidateUrls(loc, net) {
  const port = loc.port ? ':' + loc.port : '';
  const out = [];
  const add = (host, label) => { const u = `${loc.protocol}//${host}${port}/app/`; if (!out.some((x) => x.url === u)) out.push({ url: u, label }); };
  const local = /^(localhost|127\.|\[?::1\]?$)/.test(loc.hostname);
  if (!local) add(loc.host.replace(/:\d+$/, ''), t('diese Adresse'));
  const virtual = (a) => /^(docker|veth|br-|virbr|tun|tap|wg)/i.test(a.interface || '') || /^172\.(1[7-9]|2\d|3[01])\./.test(a.ip);
  const addrs = (net?.addresses || []).slice().sort((a, b) => virtual(a) - virtual(b));
  for (const a of addrs) add(a.ip, virtual(a) ? t('{name} (virtuell)', { name: a.interface || t('Netzwerk') }) : (a.interface || t('Netzwerk')));
  if (net?.hostname && !/^localhost/.test(net.hostname)) add(net.hostname + '.local', t('Name im Netz (geht nicht auf jedem Handy)'));
  return out;
}

/** QR-Code als SVG-Text */
export function qrSvg(text, cell = 6) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

/** @param {{api, $, esc, banner}} ctx */
export function mountConnect(ctx) {
  const { api, $, esc } = ctx;
  let urls = [], kiosk = null;
  const current = () => {
    const base = urls[Number($('#cnAddr').value) || 0]?.url || `${location.origin}/app/`;
    return kiosk ? `${base}?kiosk=${encodeURIComponent(kiosk.id)}` : base;
  };
  function draw() {
    const url = current();
    $('#cnQr').innerHTML = qrSvg(url);
    $('#cnUrl').textContent = url; $('#cnUrl').href = url;
  }
  $('#cnAddr').addEventListener('change', draw);
  $('#cnCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(current()); $('#cnCopy').textContent = t('✓ Kopiert'); }
    catch (_) { (await uiPrompt(t('Link zum Kopieren:'), current())); }
    setTimeout(() => { $('#cnCopy').textContent = t('Link kopieren'); }, 2000);
  };

  return {
    /** @param {{id, name}|null} layout  mit Layout: Kiosk-Link (nur dieses Layout, ohne Menü) */
    async open(layout = null, pi = null) {
      kiosk = layout;
      // Kiosk-Fenster: zusätzlich „am Bildschirm des Pi zeigen“ (Liste der freigegebenen Layouts)
      $('#cnPiWrap').hidden = !pi;
      if (pi) { $('#cnPi').checked = pi.pi; $('#cnPi').onchange = (e) => pi.setPi(e.target.checked); }
      $('#cnTitle').textContent = layout ? t('Kiosk für „{name}“', { name: layout.name }) : t('Auf anderen Geräten öffnen');
      $('#cnHint').innerHTML = layout
        ? t('Auf dem Tablet scannen: es zeigt nur dieses Layout, ohne Bereiche und Menü. Zum Bedienen dort einmal mit der <b>Bediener-PIN</b> anmelden.')
        : t('Mit der Handy-Kamera scannen. Das Handy muss im <b>selben WLAN</b> sein wie dieses Gerät.');
      let net = null;
      try { net = await api.call('system.network'); } catch (_) { /* ältere Version: nur die aktuelle Adresse */ }
      urls = candidateUrls(location, net);
      if (!urls.length) urls = [{ url: `${location.origin}/app/`, label: t('diese Adresse') }];
      $('#cnAddr').innerHTML = urls.map((u, i) => `<option value="${i}">${esc(u.url.replace(/\/app\/$/, ''))} – ${esc(u.label)}</option>`).join('');
      $('#cnAddrWrap').hidden = urls.length < 2;
      draw();
      $('#dlgConnect').showModal();
    },
  };
}
