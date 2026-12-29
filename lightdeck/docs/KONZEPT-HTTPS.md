# Konzept: HTTPS direkt in LightDeck (ohne Caddy)

Stand 2026-12-28. Ticket „HTTPS direkt in LightDeck (ohne Caddy), Zertifikat-Seite mit QR-Code“.
Anleitung für Nutzer: [`../web/hilfe/HTTPS.md`](../web/hilfe/HTTPS.md) (in der App: ☰ › Hilfe).

## Ziel

Kamera und Mikrofon im Browser gibt es nur über HTTPS. Bisher brauchte man dafür Caddy als Vermittler. Jetzt schaltet ein Admin
HTTPS in der App ein (⚙ Einstellungen › System › 🔒 HTTPS) – ohne Internet, ohne zusätzliche Programme. Jedes Handy installiert einmal
das Zertifikat der eigenen Zertifizierungsstelle (CA) über die Seite `/zertifikat` (QR-Code, Anleitung, Test).

## Aufbau

| Teil | Datei | Aufgabe |
|---|---|---|
| Schlüssel/Zertifikate | `lightdeck/server/ldctlscert.{h,cpp}` | EC-Schlüssel P-256, CA und Server-Zertifikat mit OpenSSL libcrypto (zur Laufzeit geladen) |
| HTTPS-Verwaltung | `lightdeck/server/ldchttps.{h,cpp}` | Einstellung, Dateien, TLS-Port (`LdcTlsServer`), `/zertifikat…`, Umleitung, API `https.*` |
| Anschluss | `webaccess/src/webaccess-qml.cpp` | legt `LdcHttps` an, verbindet dessen Anfragen mit denselben Slots wie HTTP |
| Kennzeichen TLS | `webaccess/src/qhttpserver/qhttprequest.h`, `qhttpconnection.cpp` | `QHttpRequest::isSecure()` |
| Oberfläche | `web/index.html`, `web/js/settings.js` (System › HTTPS), `web/zertifikat.html`, `web/js/zertifikat.js`, `web/css/zertifikat.css` | Schalter, Seite „Zertifikat installieren“ |
| Pi | `lightdeck/packaging/pi/lightdeck-installieren.sh` | `--https-443`: Dienst darf Port 443 öffnen |
| Tests | `lightdeck/tests/https_builtin.test.mjs`, Browser-Test in `web_live.test.mjs` | siehe unten |

## Schlüssel erzeugen: warum libcrypto zur Laufzeit

Qt kann Zertifikate lesen und TLS sprechen, aber keine Schlüssel oder Zertifikate erzeugen. Geprüfte Wege:

| Weg | Pi (bookworm/trixie) | Docker | Windows | Ergebnis |
|---|---|---|---|---|
| **libcrypto zur Laufzeit laden** (`QLibrary`) | `libcrypto.so.3` ist da (Abhängigkeit von Qt Network) | ebenso (Debian-Pakete) | `libcrypto-3-x64.dll` liegt im Programmordner (für Qts OpenSSL-Backend, Hue-DTLS) | **gewählt** |
| beim Bauen gegen OpenSSL binden | braucht `libssl-dev` und neue Paket-Abhängigkeit | ebenso | Import-Bibliothek/Header für LLVM-MinGW fehlen im Qt-Paket | aufwendig, mehr Teile, die brechen können |
| Programm `openssl` aufrufen | oft da, aber nicht sicher (Paket `openssl` ist optional) | im schlanken Image nicht vorhanden | nicht vorhanden | als Rückfall verworfen: zweiter Weg mit eigenen Fehlern, Schlüssel über Zwischendateien |

Die Hilfe lädt genau die libcrypto, die auch Qts TLS-Backend nutzt (unter Windows nur aus dem Programmordner, nicht über den Suchpfad –
Schutz vor untergeschobenen DLLs). Sie braucht gut 30 Funktionen, alle seit OpenSSL 3.0 vorhanden; die ABI von 3.x ist stabil. Keine
Header, keine neue Abhängigkeit, auf allen Zielen derselbe Code. Fehlt libcrypto, meldet die App den Grund (`https.status.unavailableReason`).

## Zertifikate

- **CA:** EC P-256, selbst signiert, 10 Jahre, `CN=LightDeck Console lokale CA (<hostname>)`, `O=LightDeck Console`, `OU=ID <8 Hex zufällig>`
  (zwei Pis gleichen Namens haben verschiedene CAs), `basicConstraints=critical,CA:TRUE,pathlen:0`, `keyUsage=critical,keyCertSign,cRLSign`.
  Bleibt beim Erneuern gleich – sonst müssten alle Geräte neu installieren. Neu nur per `https.renew {ca:true}` (nur API, für „Gerät weitergeben“).
- **Server:** neuer EC-Schlüssel je Ausstellung, **397 Tage** (Apple: höchstens 825 Tage für selbst installierte CAs, 398 für öffentliche),
  `extendedKeyUsage=serverAuth`, `keyUsage=critical,digitalSignature`, SAN: Hostname, `<hostname>.local`, Kurzname, `localhost`,
  Namen aus `LDC_ALLOWED_HOSTS`, alle IPv4/IPv6-Adressen außer Loopback und IPv6-link-local, dazu `127.0.0.1` und `::1`.
  Seriennummer 128 Bit zufällig, gültig ab 1 h vor jetzt (Uhren der Handys).
- **Erneuern:** beim Start und alle 10 Minuten: fehlt ein aktueller Name/eine Adresse im Zertifikat oder läuft es in 30 Tagen ab,
  wird es neu ausgestellt (gilt für neue Verbindungen). Wegfallende Adressen lösen nichts aus (kein Neuausstellen bei wackelndem WLAN).
  Knopf „Zertifikat erneuern“ = `https.renew`.
- **Bewusst nicht:** `nameConstraints` in der CA. Sie würden den Schaden begrenzen, falls der CA-Schlüssel gestohlen wird, aber eine Adresse
  außerhalb der Liste (z. B. globale IPv6) macht dann das ganze Zertifikat ungültig, und die Unterstützung in iOS/Android ließ sich hier nicht
  testen. Schutz stattdessen: Schlüssel nur auf dem Gerät, nur für den Benutzer lesbar; Hinweis in der Hilfe, die CA beim Weitergeben des
  Geräts von den Handys zu entfernen.

## Ablage

`~/.qlcplus/lightdeck-tls/` (Windows `%USERPROFILE%\.qlcplus\lightdeck-tls\`, neben `lightdeck-auth.json`; Test: `LDC_TLS_DIR`):
`ca.key`, `ca.crt`, `server.key`, `server.crt`, `https.json` (`{enabled, port, redirect}` – Einstellung des Geräts, nicht des Projekts).
Ordner 0700, Dateien 0600, geschrieben mit `umask(077)` über `QSaveFile` (wie `smarthomestore.cpp`); zu offene Rechte werden beim Lesen
zurückgesetzt. Unter Windows schützt das Benutzerprofil (ACL). Schlüssel kommen nie in API-Antworten, Protokoll, Export, Sicherung oder MCP
(Sicherung/Export bauen aus Projektdaten, nicht aus Ordnern; `/app/` liefert nur Dateien aus dem App-Ordner).

## TLS-Port

- Zusätzlicher Port, Vorgabe **9443**, erlaubt 1024–65535 und 443 (nicht der HTTP-Port). 443 nur, wenn der Prozess ihn öffnen darf –
  sonst klare Meldung mit Hinweis auf `lightdeck-update --https-443`; der vorige Port bleibt dann offen.
- `LdcTlsServer` (QTcpServer) verschlüsselt jede Verbindung mit `QSslSocket::startServerEncryption()` und gibt sie erst nach dem Handshake an
  `QHttpConnection` – dieselbe Klasse wie beim HTTP-Port. Damit gelten unverändert: Größengrenzen der Anfragen, WebSocket-Frame-Prüfung
  (Commit 7956a757, `QSslSocket` liefert entschlüsselte Bytes an `peek()`/`bytesAvailable()`), Anmeldung, Rollen, Herkunfts- und
  DNS-Rebinding-Prüfung (`LdcAuth::originAllowed` vergleicht Host und Port, `https://…:9443` passt also von selbst).
- `QSsl::TlsV1_2OrLater`; bei TLS 1.2 nur ECDHE mit AES-GCM oder ChaCha20-Poly1305 (kein CBC/SHA1), TLS 1.3 wie von OpenSSL; keine
  Kompression, keine alte Neuaushandlung, keine Client-Zertifikate.
- Überlastschutz: höchstens 32 gleichzeitige Handshakes (8 je Adresse), Handshake-Zeitlimit 10 s (`LDC_HTTPS_HANDSHAKE_MS`), höchstens 256
  offene TLS-Verbindungen (48 je Adresse), Verbindung ohne erste Anfrage nach 30 s getrennt; vor dem Handshake höchstens 64 KB Lesepuffer.
  Der HTTP-Port ist davon unabhängig.
- Anmeldung über HTTPS setzt das Sitzungs-Cookie mit `Secure` – der Browser schickt es dann nie im Klartext an den HTTP-Port.
- „HTTPS aus“/anderer Port trennt die offenen TLS-Verbindungen erst nach 300 ms (die Antwort an den Admin, der das über HTTPS tut, geht
  noch hinaus; die API räumt die eigene Verbindung nicht mitten im Aufruf ab).
- QSslServer (Qt ≥ 6.4) wurde nicht genommen: Handshake-Zeitlimit erst ab Qt 6.7, keine Begrenzung je Adresse – bookworm hat Qt 6.4.

## Seite „Zertifikat installieren“ und Umleitung

- `/zertifikat` und `/app/zertifikat` → `/app/zertifikat.html`. Öffentlich (ohne Anmeldung), auch über HTTP:
  `/zertifikat/info` (JSON: an?, Port, Fingerabdruck, Namen), `/zertifikat/ca.crt` (DER), `ca.pem`, `ca.mobileconfig` (Profil für
  iPhone/iPad, unsigniert), `/zertifikat/ping` (Test). Nur das öffentliche CA-Zertifikat, nur solange HTTPS an ist.
- Die Seite zeigt einen QR-Code (vorhandener Generator `lib/qrcode.js`) zur Seite selbst über HTTP – so landet man auf dem Handy bei
  Download, Anleitung **und** Test (der Test muss auf dem Gerät selbst laufen). Der Download-Link steht daneben.
- Test: `fetch('https://<host>:<port>/zertifikat/ping', {mode:'no-cors'})` – klappt nur, wenn der Browser dem Zertifikat vertraut.
- `/zertifikat/*` antwortet nur unter lokalen Namen im Host-Kopf (`hostLooksLocal`) – eine fremde Webseite kann per DNS-Rebinding nichts auslesen.
- Seit dem allgemeinen Schutz prüft `WebAccessQml::slotHandleHTTPRequest` den Host-Kopf **jeder** Anfrage (`LdcAuth::requestHostLocal`,
  auch HTTPS-Port und WebSocket-Upgrade); die Einzelprüfungen hier und bei der Sicherung bleiben als zweite Schicht. `LDC_ALLOWED_HOSTS`
  kennt Endungen (`.firma.de`). Restrisiko: `.lan` und `.intranet` sind bei der ICANN nicht reserviert – würden sie je vergeben,
  wären Namen darunter keine lokalen mehr. In der Praxis nötig, deshalb erlaubt.
- Umleitung HTTP → HTTPS (Schalter, Standard aus): nur Seitenaufrufe (GET ohne WebSocket, `/`, `/app/`, `*.html` außer der Zertifikat-Seite),
  nur zu lokalen Namen aus dem Host-Kopf (`LdcAuth::hostLooksLocal`, kein offener Umleiter), nie über `localhost`/Loopback (Kiosk am Pi:
  dessen Browser kennt die CA nicht). API v2, `/mcp`, Downloads, Skripte und
  Companion bleiben über HTTP erreichbar – die Umleitung ist Komfort, keine Sperre (Sperren: Firewall, siehe HTTPS.md).

## API v2

| Methode | Rolle | |
|---|---|---|
| `https.status` | Admin | an/aus, Port, Umleitung, lauscht?, Fehler, OpenSSL-Fassung, CA (Name, Fingerabdruck, Ablauf), Zertifikat (Ablauf, Namen, IPs) |
| `https.enable {on, port?, redirect?}` | Admin | Typen streng geprüft (Port Ganzzahl, 443 oder 1024–65535, ≠ HTTP-Port) |
| `https.renew {ca?}` | Admin | Server-Zertifikat neu (CA bleibt; `ca:true` = neue CA) |
| `https.ca` | Gast | öffentliches CA-Zertifikat (PEM) und Fingerabdruck |

## Tests

- `lightdeck/tests/https_builtin.test.mjs` (Linux-CI auf allen Distributionen/Architekturen, `test-api.sh`, Windows-CI):
  Rollen, feindliche Eingaben, einschalten, CA über HTTP laden (DER/PEM/Profil, Fingerabdruck), TLS mit Node `tls` und der CA als `ca`
  für 127.0.0.1, localhost und die Netz-Adresse, TLS 1.1 abgelehnt, `/app/` und Anmeldung über HTTPS, API über `wss`, 5-MB-Nachricht
  trennt, fremde Herkunft/DNS-Rebinding über `wss` abgelehnt, erneuern (CA bleibt), keine Schlüssel in API/Export/Sicherung,
  Dateirechte 0700/0600, Handshake-Flut (HTTP bleibt erreichbar, Verbindungen werden getrennt), Umleitung, Port 443, ausschalten.
- Windows-CI: derselbe Test gegen die installierte Fassung – beweist, dass libcrypto aus dem Programmordner Schlüssel erzeugt.
- Browser-Test (`web_live.test.mjs`): Schalter in Einstellungen › System, Seite mit QR-Code, Download-Link und Fingerabdruck.

## Sicherheitsprüfung (2026-12-28)

Unabhängige Prüfung (Sub-Agent, nur lesend) des Diffs. Behoben: Zugriff auf freigegebenen Speicher, wenn ein Admin HTTPS über HTTPS
ausschaltet (verzögertes Trennen, `LdcApi::handleMessage` sucht den Eintrag nach dem Aufruf neu); Cookie ohne `Secure`; Umleitung legte
den Kiosk (localhost) lahm; keine Grenze offener Verbindungen je Adresse und kein Leerlauf-Zeitlimit; `/zertifikat/info` per DNS-Rebinding
lesbar; endloses Neuausstellen bei ungültigen Namen in `LDC_ALLOWED_HOSTS`; CBC/SHA1-Verfahren bei TLS 1.2.
Bewusst offen (Entscheidung des Users): `nameConstraints` (siehe oben), prozessweites `umask(077)` beim Schreiben (gleiches Muster wie
`smarthomestore.cpp`, nur Millisekunden), `AmbientCapabilities` ohne `NoNewPrivileges` (würde Hilfsprogramme mit sudo im Dienst brechen;
Wirkung nur: Ports unter 1024 öffnen), Abgleich Schlüssel ↔ Zertifikat nach Absturz beim Schreiben (Abhilfe: „Zertifikat erneuern“).
