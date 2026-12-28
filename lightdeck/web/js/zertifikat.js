// LightDeck Console – Seite „Zertifikat installieren“ (zertifikat.html, Kurzadresse /zertifikat): QR-Code, Download der eigenen
// Zertifizierungsstelle (CA), Anleitung für Android, iPhone/iPad und Windows, Test „vertraut dieses Gerät?“, Fingerabdruck.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-HTTPS.md. Daten: GET /zertifikat/info (öffentlich).
/* iPhone/iPad: Profil ohne „download“ öffnen, sonst landet es in „Dateien“ statt in der Profil-Installation */
import qrcode from '../lib/qrcode.js';
import { t, locale } from './i18n.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const loopback = (h) => /^(localhost|127\.|\[?::1\]?$)/.test(h);

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

/** Plattform nach dem Browser vorauswählen */
function platform() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'windows';
}

const STEPS = {
  android: () => [
    t('„Zertifikat laden“ antippen und die Datei speichern.'),
    t('Einstellungen öffnen und nach „Zertifikat“ suchen – meist Sicherheit › Weitere Sicherheitseinstellungen › Verschlüsselung und Anmeldedaten › Zertifikat installieren › CA-Zertifikat.'),
    t('Die Warnung mit „Trotzdem installieren“ bestätigen und die Datei „lightdeck-ca.crt“ wählen.'),
    t('Zurück im Browser (Chrome) diese Seite neu laden und „Test“ antippen.'),
  ],
  ios: () => [
    t('In Safari „Zertifikat laden“ antippen und „Zulassen“ wählen – das Profil wird geladen.'),
    t('Einstellungen › Allgemein › VPN und Geräteverwaltung › Profil „LightDeck Console lokale CA“ › Installieren.'),
    t('Einstellungen › Allgemein › Info › Zertifikatsvertrauenseinstellungen: den Schalter für die LightDeck-CA einschalten.'),
    t('Diese Seite neu laden und „Test“ antippen.'),
  ],
  windows: () => [
    t('„Zertifikat laden“ klicken und die Datei öffnen.'),
    t('„Zertifikat installieren …“ › „Aktueller Benutzer“ › „Alle Zertifikate in folgendem Speicher speichern“ › „Vertrauenswürdige Stammzertifizierungsstellen“.'),
    t('Die Sicherheitswarnung mit „Ja“ bestätigen. Chrome und Edge nutzen das Zertifikat danach (eventuell Browser neu starten).'),
    t('Diese Seite neu laden und „Test“ klicken.'),
  ],
};
const NAMES = { android: () => 'Android', ios: () => t('iPhone/iPad'), windows: () => 'Windows' };

async function main() {
  let info;
  try { info = await (await fetch('/zertifikat/info', { cache: 'no-store' })).json(); } catch { info = { enabled: false }; }
  const head = `<div class="zthead"><h1>🔒 ${esc(t('Zertifikat installieren'))}</h1><a href="/app/">${esc(t('← zurück zu LightDeck'))}</a></div>`;
  if (!info.enabled) {
    $('#zt').innerHTML = head + `<section class="ztcard ztoff"><h2>${esc(t('HTTPS ist aus'))}</h2>
      <p>${esc(t('Ein Admin schaltet es in LightDeck unter ⚙ Einstellungen › System › HTTPS ein. Danach gibt es hier das Zertifikat.'))}</p></section>`;
    return;
  }
  // Adresse für das Handy: nicht „localhost“ (z. B. am Bildschirm des Pi), sondern eine Adresse im Netz
  const ips = (info.ips || []).filter((ip) => !loopback(ip));
  let host = location.hostname;
  if (loopback(host)) host = ips.find((ip) => !ip.includes(':')) || (ips[0] ? `[${ips[0]}]` : host);
  const pageUrl = `http://${host}:${info.httpPort}/zertifikat`;
  const httpsHost = loopback(location.hostname) ? host : location.hostname;
  const appUrl = `https://${httpsHost}:${info.port}/app/`;
  const sel = platform();

  $('#zt').innerHTML = head + `
    <p class="muted">${esc(t('Damit Browser die verschlüsselte Verbindung (HTTPS) ohne Warnung annehmen – nötig für Kamera und Mikrofon –, braucht jedes Gerät einmal das Zertifikat dieses Pults.'))}</p>
    <section class="ztcard"><div class="ztgrid">
      <div class="ztqr" id="ztQr" role="img" aria-label="${esc(t('QR-Code für das Handy'))}"></div>
      <div>
        <h2>${esc(t('1. Auf dem Handy oder Tablet öffnen'))}</h2>
        <p>${esc(t('QR-Code mit der Kamera scannen – dann öffnet sich diese Seite dort.'))}</p>
        <p><a class="zturl" id="ztUrl" href="${esc(pageUrl)}">${esc(pageUrl)}</a></p>
        <h2>${esc(t('2. Zertifikat laden'))}</h2>
        <div class="ztrow">
          <a class="ztbtn primary" id="ztDownload" href="${sel === 'ios' ? '/zertifikat/ca.mobileconfig' : '/zertifikat/ca.crt'}"${sel === 'ios' ? '' : ' download'}>⬇ ${esc(t('Zertifikat laden'))}</a>
        </div>
        <p class="small muted">${esc(t('Andere Formate:'))} <a href="/zertifikat/ca.crt" download>.crt</a> · <a href="/zertifikat/ca.pem" download>.pem</a> ·
          <a href="/zertifikat/ca.mobileconfig">${esc(t('Profil für iPhone/iPad'))}</a></p>
      </div>
    </div></section>
    <section class="ztcard">
      <h2>${esc(t('3. Installieren'))}</h2>
      <div class="zttabs" role="tablist">${Object.keys(STEPS).map((k) => `<button type="button" role="tab" data-p="${k}" aria-selected="${k === sel}">${esc(NAMES[k]())}</button>`).join('')}</div>
      <ol class="ztsteps" id="ztSteps"></ol>
    </section>
    <section class="ztcard">
      <h2>${esc(t('4. Testen'))}</h2>
      <div class="ztrow"><button type="button" class="ztbtn" id="ztTest">${esc(t('Test'))}</button><span class="ztres" id="ztRes" role="status"></span></div>
      <p class="small"><a href="${esc(appUrl)}" id="ztOpen">${esc(t('LightDeck über HTTPS öffnen'))} ↗</a></p>
    </section>
    <section class="ztcard">
      <h2>${esc(t('Fingerabdruck (SHA-256)'))}</h2>
      <p class="small muted">${esc(t('Zum Vergleichen: Er muss mit dem in den Einstellungen und auf dem Gerät angezeigten übereinstimmen.'))}</p>
      <div class="ztfp" id="ztFp" translate="no">${esc(info.fingerprint)}</div>
      <p class="small muted">${esc(info.name || '')} · ${esc(t('gültig bis {date}', { date: info.notAfter ? new Date(info.notAfter).toLocaleDateString(locale()) : '?' }))}</p>
    </section>`;
  $('#ztQr').innerHTML = qrSvg(pageUrl);

  const showSteps = (p) => {
    for (const b of document.querySelectorAll('.zttabs button')) b.setAttribute('aria-selected', String(b.dataset.p === p));
    $('#ztSteps').innerHTML = STEPS[p]().map((s) => `<li>${esc(s)}</li>`).join('');
  };
  document.querySelector('.zttabs').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) showSteps(b.dataset.p); });
  showSteps(sel);

  // Test: kommt von diesem Gerät eine HTTPS-Verbindung zustande? Ohne Vertrauen bricht der Browser sie ab (Fehler).
  $('#ztTest').addEventListener('click', async () => {
    const res = $('#ztRes');
    res.className = 'ztres';
    res.textContent = t('Prüfe …');
    try {
      await fetch(`https://${httpsHost}:${info.port}/zertifikat/ping?t=${Date.now()}`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(6000) });
      res.className = 'ztres ok';
      res.textContent = '✓ ' + t('Dieses Gerät vertraut dem Zertifikat.');
    } catch {
      res.className = 'ztres bad';
      res.textContent = t('Noch kein Vertrauen: Zertifikat installieren (Schritte oben) und die Seite neu laden. Bleibt es dabei, ist Port {port} vielleicht durch eine Firewall gesperrt.', { port: info.port });
    }
  });
}

main();
