# Konzept: Smart-Home-Lampen als Ausgang (Philips Hue, später Zigbee/WLED)

Stand 2026-12-22 – **Stufe H1 (Philips Hue) freigegeben und gebaut** (Branch `feature/redesign`), Stand in Abschnitt 9.
H2 (Zigbee) und H3 sind weiterhin nur Konzept.
Testen kann der User mit **Philips Hue** (Bridge + Lampen); Zigbee2MQTT/Home Assistant und WLED hat er nicht.

## 1. Ziel
Smart-Home-Lampen sollen sich in LightDeck Console wie normale Scheinwerfer verhalten: in Szenen, Liedern, Abläufen,
Layouts, Raumbild und Vorschau – ohne Sonderwege. Gedacht für Stimmungen, Farben und ruhige Übergänge (Wohnzimmer,
Gemeindesaal, Foyer, Deko neben der Bühne), nicht für schnelle Lauflichter oder Strobe.

## 2. Grundsatz: Licht immer über QLC+
Wie beim DMX Simulator: Das Pult steuert nur QLC+. Die Smart-Home-Lampen liegen in einem **eigenen Universe**; ein
**Ausgang „Smart Home“** liest die Werte dieses Universe (wie USB-DMX oder Art-Net) und übersetzt sie in Befehle an die
Lampen. Damit ändert sich an Szenen, Engine und Weboberfläche nichts.

```
Szenen/Abläufe/Fader ──► QLC+ (Universe 3 „Smart Home“) ──► Ausgang „Smart Home“ ──► Hue-Bridge ──► Lampen
```

## 3. Was heute schon geht (ohne Umbau)
- **WLED** (ESP32-LED-Streifen) versteht Art-Net und sACN (E1.31) direkt: Ausgang des Universe auf Art-Net/sACN stellen,
  in WLED „Sync → DMX“ einschalten, Startadresse eintragen. → nur eine Anleitung in `ANLEITUNG.md` (Stufe H1).
- Fremde Brücken (z. B. Art-Net → Hue) laufen außerhalb von LightDeck – nicht empfohlen, aber möglich.

## 4. Technik je System
| System | Weg | Tempo (Richtwert, vor dem Bau prüfen) | Bemerkung |
|---|---|---|---|
| **Philips Hue** | **Entertainment-API** (CLIP v2): Stream per DTLS 1.2 (PSK, UDP 2100) an die Bridge | ca. 25 Bilder/s, begrenzte Lampenzahl je Entertainment-Bereich | der richtige Weg; Kopplung per Link-Knopf liefert Benutzer-Schlüssel + Client-Key; Lampen müssen in einem Entertainment-Bereich (Hue-App) sein |
| Hue (Fallback) | normale REST-API (`/clip/v2/resource/light`) | nur wenige Befehle/s für alle Lampen | für Bridges/Lampen ohne Entertainment; nur Änderungen senden, mit Übergangszeit |
| Zigbee allgemein (IKEA, Tuya, Aqara …) | **Zigbee2MQTT** über MQTT oder **Home Assistant** (WebSocket-API) | wenige Änderungen/s je Lampe, Zigbee-Netz begrenzt | Übergangszeit an die Lampe geben statt viele Zwischenschritte |
| WLED | Art-Net/sACN (schon da) | schnell | siehe 3. |
| LIFX/Nanoleaf/Govee/Shelly | jeweils eigenes LAN-Protokoll | unterschiedlich | nur bei Bedarf (H3) |

## 5. Bausteine
1. **Gerätetyp „Smart-Home-Lampe“** (`lightdeck/geraete/`): Modi „Farbe + Weiß“ (Dimmer, Rot, Grün, Blau, Farbtemperatur)
   und „nur Weiß“ (Dimmer, Farbtemperatur) und „nur Helligkeit“. So zeigen Raumbild, Farbwähler und Vorschau die Lampe richtig.
2. **Ausgang „Smart Home“** als **eigenes QLC+-Ausgangs-Plugin** in `plugins/smarthome/` (neuer Ordner, nach dem Muster von
   `plugins/artnet` / `E1.31`): erscheint in Einrichten › DMX & Eingänge in der Ausgangs-Auswahl wie USB-DMX oder Art-Net.
   - nimmt die 512 Werte des Universe, rechnet je zugeordneter Lampe RGB/CT/Helligkeit → Hue-Farbe (xy + Helligkeit) um,
   - sendet nur bei Änderungen, mit fester Höchstrate je System, im Hue-Entertainment-Stream gleichmäßig,
   - Qt-Netzwerk: DTLS mit PSK über `QDtls` (Qt 6, OpenSSL) – **erste Aufgabe: auf Pi (bookworm/trixie), Docker und Windows
     prüfen, ob das geht**; sonst Plan B: kleiner Brücken-Dienst im LightDeck-Server.
   - Alternative ohne Plugin: Modul im LightDeck-Server, das die Ausgabe des Universe abgreift. Nachteil: taucht nicht in der
     normalen Ausgangs-Auswahl auf. → Empfehlung: **Plugin**.
3. **Einrichten › Smart Home** (Weboberfläche, API v2 `smarthome.*`):
   - Hue-Bridge im Netz finden (mDNS `_hue._tcp`, ersatzweise IP eingeben – keine Cloud-Suche nötig),
   - „Knopf auf der Bridge drücken“ → koppeln, Schlüssel nur im Projekt-/Server-Speicher, nie im Browser/Export,
   - Entertainment-Bereich wählen, Lampen auflisten, **„Als Lampen anlegen“**: legt je Hue-Lampe eine Smart-Home-Lampe mit
     fortlaufender Adresse im Smart-Home-Universe an (Name aus Hue übernommen),
   - Status: verbunden / Stream läuft / Bridge nicht erreichbar; Test-Knopf „alle kurz blinken“.
4. **Sicherheit:** Schlüssel wie Passwörter behandeln (nur Server, Datei-Rechte 600, nicht im `.qxw`-Export, nicht in MCP-Antworten);
   nur Geräte im lokalen Netz; Sicherheitsprüfung vor dem Merge wie üblich.
5. **Tests:** Hue-Bridge-Attrappe (kleiner Test-Server für REST + DTLS-Empfang) in den API-Tests; Umrechnung RGB/CT → xy als
   reine Funktion mit Unit-Tests; Browser-Test der Einrichten-Seite (Handy/Tablet/PC).

## 6. Grenzen (dem User so erklären)
- Smart-Home-Lampen reagieren mit Verzögerung (je nach System 50–300 ms) und können keine schnellen Effekte.
- Hue-Entertainment belegt die Lampen, solange der Stream läuft; die Hue-App/Automationen übernehmen erst danach wieder.
- Farben sehen je Lampe anders aus als bei DMX-Scheinwerfern (Farbraum der Lampe).

## 7. Stufen (zur Freigabe)
- **H1 – Philips Hue:** Gerätetyp, Plugin mit Hue-Entertainment, Einrichten › Smart Home (Suchen, Koppeln, Lampen anlegen,
  Status, Test), WLED-Anleitung. Vorher Machbarkeit `QDtls`+PSK auf allen Zielen prüfen.
- **H2 – Zigbee2MQTT / Home Assistant:** zweiter Weg im selben Plugin (MQTT bzw. HA-WebSocket), Übergangszeit statt Zwischenschritte.
  Kann der User nicht selbst testen → nur mit Attrappe/Testserver.
- **H3 – weitere WLAN-Lampen** (LIFX, Nanoleaf, Govee, Shelly) nur auf Nachfrage.

## 8. Fragen an den User (beantwortet am 2026-12-22, siehe 9.2)
1. H1 so bauen? (Hue Entertainment als Hauptweg, REST nur als Notlösung)
2. Soll der Hue-Stream nur laufen, solange im Smart-Home-Universe etwas an ist (Lampen danach wieder für die Hue-App frei),
   oder immer, solange LightDeck läuft?
3. H2 trotz fehlender Testmöglichkeit mit einplanen oder erst, wenn jemand danach fragt?

## 9. Stand H1 (2026-12-22)

### 9.1 Machbarkeit `QDtls` mit PSK
Geprüft mit einem kleinen Qt-Programm (DTLS 1.2, `PSK-AES128-GCM-SHA256`) gegen `openssl s_server -dtls1_2 -nocert -psk …`;
dauerhaft abgesichert durch `lightdeck/tests/smarthome.test.mjs` (Hue-Attrappe mit `openssl s_server` als DTLS-Empfänger), der in
jedem CI-Lauf gegen das **installierte Paket** läuft.

| Ziel | Qt / OpenSSL | Ergebnis |
|---|---|---|
| Lokal (~/ldcroot, Debian 12 bookworm) | Qt 6.4.2, OpenSSL 3.0 | Handshake + HueStream-Nachrichten kommen an ✔ |
| Debian 12 bookworm (Pi OS Legacy, amd64/arm64) | Qt 6.4, `libqt6network6` hängt von `libssl3` ab, OpenSSL-Backend `tls/libqopensslbackend.so` im selben Paket | ✔ (CI) |
| Debian 13 trixie (aktuelles Pi OS) | Qt 6.8, OpenSSL 3.5 | ✔ (CI) |
| Docker-Image | bookworm-slim + dieselben Pakete | wie bookworm ✔ |
| Windows (Qt 6.10 llvm-mingw von qt.io) | Standard-Backend Schannel kann **kein DTLS**; OpenSSL-Backend lädt OpenSSL 3 zur Laufzeit | ✔ erst, seit der Installer `libssl-3-x64.dll`/`libcrypto-3-x64.dll` (OpenSSL 3, von Qt gebaut, Werkzeug „OpenSSL v3“ über aqtinstall; MSYS2 hat inzwischen OpenSSL 4, das Qt 6.10 nicht lädt) und den Ordner `tls/` mitbringt (CI-Test unter Windows) |

Plan B (Brücken-Dienst im Server) war damit nicht nötig. Fehlt DTLS doch einmal (anderes Qt), meldet die Seite „Verschlüsselung fehlt“
(`dtls: false` im Zustand) statt still nichts zu tun.

### 9.2 Entscheidungen des Users (2026-12-22)
- H1 jetzt bauen. H2 (Zigbee) kommt später nach demselben Muster → im Plugin gibt es die Schnittstelle `SmartHomeBackend`
  (`plugins/smarthome/src/smarthomebackend.h`); H2 ist **nicht** gebaut.
- Der Hue-Stream läuft **nur, solange LightDeck die Lampen wirklich benutzt** (im Smart-Home-Universe ist eine zugeordnete Lampe an).
  Ist alles aus, endet der Stream nach einer **Nachlaufzeit von 10 s** – Hue-App und Automationen funktionieren dann wieder.
- Immer sichtbarer Knopf **„⏹ Hue freigeben“**, solange der Stream läuft: im Kopf (alle Bereiche) und auf Einrichten › Smart Home.
  Antippen beendet den Stream sofort und gibt die Lampen frei.
- Seite schließen beendet den Stream **nicht** (der Server läuft weiter). Vor dem Schließen fragt der Browser nach (`beforeunload`).
  Browser zeigen dabei nur ihren eigenen Text („Seite verlassen?“) und nur, wenn man die Seite vorher berührt hat; eigener Text ist
  nicht möglich. Deshalb wird der Knopf zusätzlich hervorgehoben, wenn man zur Seite zurückkehrt (`visibilitychange`/`pageshow`),
  ohne etwas zu blockieren. Im Kiosk und bei Neuladen durch LightDeck selbst (Update, Sprache, „Neu laden“) wird nicht gefragt.

### 9.3 So funktioniert es
- **Plugin** `plugins/smarthome/` (Ausgang „Smart Home“, Leitung „Philips Hue“): nimmt die Werte des Universe (MasterTimer-Thread),
  rechnet im eigenen Takt (50 Hz, Hauptthread) je zugeordneter Lampe die Farbe aus (`smarthomecolor.cpp`, reine Funktionen mit
  Unit-Tests: RGB → xy über die Wide-Gamut-Matrix, Farbtemperatur 0–255 = 2000–6500 K → xy auf der Planck-Kurve, Helligkeit × Dimmer).
- **Übernehmen/Freigeben** (Plugin, für alle Systeme gleich): etwas an → `acquire()` (Hue: `PUT …/entertainment_configuration/<id>
  {action:start}`, dann DTLS-Handshake). Alles aus → nach der Nachlaufzeit `release()` (DTLS schließen, `{action:stop}`).
  Knopf ⏹ → sofort `release()` und Sperre: erst wenn danach mindestens 1 s alles aus war (oder „↻ Wieder übernehmen“), übernimmt LightDeck wieder –
  sonst würde eine noch laufende Szene den Stream sofort neu starten. „✨ Alle kurz blinken“ übernimmt kurz (1,8 s) und gibt danach
  mit derselben Nachlaufzeit frei.
- **Stream** (HueStream v2, Farbraum xy + Helligkeit, 16 Bit je Wert, bis 20 Kanäle je Nachricht): Änderungen gehen im nächsten Takt
  raus (höchstens 50/s), Unverändertes wird alle 200 ms wiederholt (UDP kann verloren gehen; die Bridge beendet den Stream nach ~10 s
  ohne Daten). Bricht die Verbindung ab, versucht es LightDeck mit wachsender Pause erneut, solange Licht an ist.
- **Zuordnung:** `project.extra "smarthome" = { lamps: [{ fixture, lamp, backend }] }` (ohne Schlüssel, darf ins Projekt). Der Server
  rechnet daraus die Lage der Kanäle je Lampe (Dimmer/RGB/Farbtemperatur über Presets) und gibt sie dem Plugin
  (`ldcCommand("patch")`, sofort und zusätzlich jede Sekunde, falls Geräte verschoben wurden).
- **Schlüssel:** Benutzer-Schlüssel und Client-Key nur in `~/.qlcplus/lightdeck-smarthome.json` (Windows `%USERPROFILE%\QLC+\…`),
  Rechte 600, gesetzt bevor etwas hineingeschrieben wird. Nicht im Projekt/Export/Sicherung, nicht in API- oder MCP-Antworten
  (der Server filtert zusätzlich alle Felder mit Namen wie `user`, `clientkey`, `psk`).
- **Zertifikat:** Die Bridge hat ein Zertifikat ihrer Hersteller-CA bzw. ein selbst signiertes, ausgestellt auf die Bridge-ID statt die
  IP. Beim Koppeln wird es gemerkt (SHA-256), danach wird genau dieses verlangt: Fehler werden nur für die eine Antwort übergangen,
  deren Fingerabdruck stimmt, und **jede** Antwort wird in `finished()` noch einmal geprüft (auch über wiederverwendete Verbindungen,
  bei denen Qt weder `sslErrors` noch `encrypted` meldet) – sonst werden die Daten verworfen. Ein anderes Zertifikat unter derselben IP
  → Meldung „anderes Zertifikat“. Pinning über `QSslConfiguration::setCaCertificates({gemerktes Zertifikat})` geht hier nicht:
  das Blatt-Zertifikat der Bridge ist von der Signify-CA ausgestellt, und Qt prüft keine Teilketten (`X509_V_FLAG_PARTIAL_CHAIN`).
- **Koppeln** ändert nichts, bis es gelingt (Adresse, Bridge-ID, Schlüssel, Zertifikat, laufender Stream). Es läuft über einen
  eigenen, kurzlebigen Netzzugang; bei neuer Bridge und beim Entkoppeln wird der Verbindungs-Cache geleert. Gesamt-Zeitgrenze 12 s je
  Anfrage, Antworten höchstens 4 MB, höchstens 64 Bereiche mit je 20 Kanälen, Bereichs-ID nur als UUID.
- **Entkoppeln** löscht nur die Kopie in LightDeck; auf der Bridge bleibt der Schlüssel gültig (Hinweis in Oberfläche und Anleitung:
  Hue-App › Einstellungen › Apps).
- **Nur Port 443, keine Loopback-Adresse;** Ausnahmen (Attrappe auf 127.0.0.1, andere Ports, Stream-Port, mDNS-Ziel) nur mit
  `LDC_SMARTHOME_TEST=1` (Tests/CI).
- **Gäste und Bediener** bekommen von `smarthome.status` und im Ereignis `smarthome.state` nur eine Kurzfassung (Zustand, in Benutzung,
  Sperre) – ohne Adresse, ID, Suchergebnisse und Fehlertexte. Die Zuordnung aus dem Projekt wird geprüft (je Gerät einmal, höchstens 256).
- **Windows:** `qmlui/main.cpp` setzt `OPENSSL_CONF`/`OPENSSL_MODULES` auf den Programmordner (leere `openssl.cnf` liegt bei), damit
  OpenSSL keine Konfiguration oder Provider aus dem beim Bau festgelegten Ordner lädt.
- **Nur lokal:** Adressen nur aus privaten Netzen (10/8, 172.16/12, 192.168/16, 169.254/16, IPv6 fc00::/7, fe80::/10).
- **API v2:** `smarthome.status` (Gast), `.release`/`.resume` (Bediener), `.blink`/`.discover`/`.areas` (Techniker),
  `.pair`/`.forget`/`.area.set`/`.lamps.create` (Admin); Ereignis `smarthome.state` (Thema `engine`).
- **Weboberfläche:** `lightdeck/web/js/smarthome.js` (Kopf-Knopf, Seite Einrichten › Smart Home), Texte in 6 Sprachen,
  Anleitung `web/hilfe/ANLEITUNG.md` (Abschnitte „Smart Home: Philips Hue“ und „WLED“).
- **Tests:** Unit-Tests `plugins/smarthome/test` (Farbe, HueStream, mDNS, Datei-Rechte), API-Test `lightdeck/tests/smarthome.test.mjs`
  mit Hue-Attrappe `huemock.mjs` (CI: alle Debian-Läufe und Windows; DTLS-Gegenseite unter Linux `openssl s_server`, unter Windows der
  kleine Qt-Empfänger `plugins/smarthome/test/huedtlsrecv`, weil `openssl s_server` dort über Pipes nichts ausgibt), Browser-Prüfung `lightdeck/dev/smarthome-check.mjs`
  (Handy 390, Tablet hoch/quer, PC, Touch).

### 9.4 Quellen (Hue Entertainment API, geprüft 2026-12-22)
Die offizielle Dokumentation (developers.meethue.com, „Hue Entertainment API“) braucht ein Konto; geprüft wurde gegen öffentliche
Beschreibungen und quelloffene Umsetzungen:
- Philips Hue Developer – Hue Entertainment (Übersicht, Spiegel): https://unpkg.com/node-red-contrib-knx-ultimate@4.0.24/tutorial/HUEApiV2/developers.meethue.com/develop/hue-entertainment/index.html
- hue-entertainment-pykit (Python): Kopf „HueStream“, Version 2.0, Farbraum `0x00` RGB / `0x01` xy+Helligkeit, 36 Byte Bereichs-ID,
  je Kanal 1 Byte ID + 3 × 16 Bit Big Endian (Werte 0…1 × 65535), Keep-Alive < 10 s, Start/Stop über `action`:
  https://github.com/hrdasdominik/hue-entertainment-pykit (`streaming_service.py`, `converter.py`)
- Q42.HueApi (.NET, Entertainment v2): Aufbau der Nachricht, höchstens 20 Kanäle je Nachricht, `generateClientKey`:
  https://github.com/michielpost/Q42.HueApi (`StreamingGroup.cs`, `EntertainmentApi.md`)
- aiohue (Home Assistant): Felder von `entertainment_configuration` (`channels[].channel_id/members[].service.rid`, `status`,
  `configuration_type`, Aktionen `start`/`stop`) und `entertainment` (`renderer_reference`):
  https://github.com/home-assistant-libs/aiohue (`aiohue/v2/models/entertainment_configuration.py`, `entertainment.py`)
- phea.js (Node): Benutzer-Schlüssel (Identität) + 32-stelliger Hex-PSK, DTLS-Port 2100, Bildrate (Lampen ≈ 12,5–25 Bilder/s):
  https://github.com/EricRabil/phea.js
- pion/dtls Issue #77: Hue Entertainment nutzt `TLS_PSK_WITH_AES_128_GCM_SHA256`: https://github.com/pion/dtls/issues/77
- Hue-Sync (Node): Zertifikat der Bridge mit Bridge-ID als Common Name, Signify-CA: https://github.com/jdmg94/Hue-Sync
- mDNS-Dienst `_hue._tcp.local`: SmartThings-Doku (https://developer.smartthings.com/docs/edge-device-drivers/mdns.html) und
  deCONZ-Wiki „Bridge Discovery“.
- Umrechnung RGB → xy: Gamma und Wide-Gamut-Matrix wie in „RGB to xy Color conversion“ der Hue-Dokumentation;
  Planck-Kurve nach Kim et al. (2002).

### 9.5 Offen
- Test mit der echten Bridge des Users (Schritte in der Anleitung). Die Attrappe bildet nur die benutzten Endpunkte nach.
- Rate echter Lampen (≈ 25 Bilder/s über die Bridge, Zigbee-seitig weniger) – im Betrieb beobachten.
- Lampen, die in der Hue-App aus dem Bereich entfernt werden, bleiben als Geräte im Projekt (bekommen nur keine Daten mehr).
- H2 (Zigbee2MQTT/Home Assistant) und H3 nur auf Ansage.
- ~~Beim Testen gefunden: Übersteuerungen kamen nach Entfernen und Neuanlegen des letzten Universe dort nicht mehr an.~~
  Behoben (2026-12-23): `LdcLevels` merkt sich das Universe-Objekt seiner Fader und verwirft sie, wenn es gelöscht wurde;
  `universe.values` verwirft zwischengespeicherte Werte beim Entfernen/Anlegen. Regressionstest in `api_v2.test.mjs`.
- Sicherheitsprüfung (unabhängig) gemacht, Befunde behoben (2026-12-23).

## 10. Lampentypen, Gradient-Leiste, Darstellung im Raum (2026-12-27)

Rückmeldung nach dem ersten echten Hue-Test: eine Smart-Home-Lampe färbte die ganze Raum-Vorschau (allgemeine Lampe mit Lens 180° →
Lichtkegel mit unendlichem Radius). Umgesetzt (Branch `feature/redesign`):

- **Typ-Erkennung im Plugin** (`HueBackend::classifyLight/buildAreas`, Unit-Tests): zusätzlich `GET /clip/v2/resource/device`
  (`product_data.model_id/product_name/product_archetype`), aus `light` die Fähigkeiten (`color`, `color_temperature`, `gradient`),
  Gerät über `entertainment.owner` (sonst `light.owner`). Kanäle desselben Entertainment-Dienstes = Abschnitte eines Geräts
  (`members[].index` = Abschnitt) – so meldet Hue eine Gradient-Leiste im Entertainment-Bereich (aiohue `SegmentReference`, `segments`).
  Je Kanal: `kind` (gradient/color/ct/dim/„“), `shape` (bulb/strip/spot/table/bar), `family` (hue-gradient, hue-e27-color/-ct bei
  Archetyp classic/sultan… und Modell LCA/LCT bzw. LTA/LTW), `device`, `segment`, `segments`, `base`. Werte der Bridge sind fremd:
  Modell nur `[A-Za-z0-9._-]{1,24}`, Archetyp `[a-z0-9_]{1,40}`, Produktname ≤ 60, höchstens 1024 Einträge je Liste, 20 Kanäle.
- **Eingebaute Gerätetypen** (`lightdeck/geraete/*.qxf`, beim Bauen eingebettet, `ldcsmarthometypes.cpp`): Hue Gradient Lightstrip
  (Modi 3–16 Abschnitte, Kopf je Abschnitt), Hue White and Color Ambiance E27, Hue White Ambiance E27, Smart-Home-Birne,
  Smart-Home-Leiste; die bisherige „Smart-Home-Lampe“ bleibt (eigene Datei in der Benutzerbibliothek hat Vorrang). Beim Start im
  Speicher als Standard-Gerätetypen (nicht änderbar, kopierbar); Export für QLC+ legt sie bei (`<LightDeckFixtureDefs>`).
- **„Als Lampen anlegen“** mit `mode: "auto"` (Standard in der Oberfläche): Typ und Modus aus der Erkennung, Abschnitte eines Geräts =
  ein Gerät; Zuordnung `{ fixture, lamp, head, area, shape }` (head = Kopf → Entertainment-Kanal, area = Bereich, zu dem die
  Kanal-Nummer gehört). Fester Modus = wie bisher allgemeine Lampe. Der Server gibt dem Plugin je Kopf einen Eintrag (Kanäle des Kopfs,
  dazu die gemeinsame Helligkeit); Kopf ohne Farbe = aus.
- **Raumbild** (`web/sim/smartlamp.js`, Tests `smartlamp.test.mjs`): Bauform mit Vorgaben – Birne 300°/4 m, Leiste und
  Gradient-Leiste 120°/1,5 m/2 m, Spot 40°/6 m, Tischlampe 160°/2,5 m, Play-Leiste 110°/2 m/0,25 m. Licht nur bis zur Reichweite:
  Fleck auf jeder Fläche in Reichweite (Boden, Wände, Decke, Möbelseiten) mit Radius √(r² − t²), bei Winkeln < 180° höchstens
  t·tan(Winkel/2), Abfall (1 − t/r)^1,5, auf die Fläche begrenzt; Leisten mit Lichtpunkten entlang der Länge (je Abschnitt eigene Farbe).
  Je Lampe änderbar (Raum › Lampe): Bauform, Reichweite, Länge, Drehung (Zielpunkt dreht mit; Anfasser ⟳ im Grundriss, Taste R).
  DMX-Scheinwerfer unverändert.
- **Gerätetypen**: Reiter Alle / DMX / Smart Home (`library.search` `smarthome: true|false`, Feld `smarthome` je Eintrag).

## 11. Zustand auf einen Blick und Hauptschalter (2026-12-27)

- **Kopf-Chip „Smart Home“** (ersetzt den Knopf „⏹ Hue freigeben“, `smarthome.js` `smartState`/`mountSmartHomeChip`): sichtbar ab
  Bediener, sobald eine Bridge gekoppelt ist (Gäste sehen nichts). Zustände: **Smart Home aus** (grau, Hauptschalter aus), **bereit**
  (neutral, Hue-App steuert), **aktiv – LightDeck steuert** (grün, mit Countdown „frei in n s“ nach „alles aus“), **freigegeben**
  (gelb, bis „Wieder übernehmen“), **Fehler** (rot, Stream gescheitert/Bridge nicht erreichbar); nicht eingerichtet = unsichtbar.
  Antippen öffnet ein Feld: Zustand in Worten, Zahl der Hue-Lampen (`lampCount`), Bridge (ab Techniker), ⏹ Freigeben /
  ↺ Wieder übernehmen / ⚙ Einstellungen (→ Einrichten › Smart Home). Handy: nur das Symbol. Derselbe Zustand steht auf
  Einrichten › Smart Home und an den Hue-Lampen in der Lampen-Liste (Live: „Hue: LightDeck steuert“ / „Hue-App steuert“ / „aus“).
- **Hauptschalter „Smart Home aktiv“** (Einrichten › Smart Home, Admin; API `smarthome.enable { on }`, `smarthome.status.enabled`,
  auch in der Kurzfassung): aus = das Plugin startet nie einen Stream, ein laufender endet sofort, Blinken geht nicht; Lampen bleiben
  gepatcht, Szenen behalten ihre Werte, der Ausgang sendet nur nichts. Gespeichert im Gerät (Abschnitt `general` der Datei
  `lightdeck-smarthome.json`, kein Geheimnis, nicht im Projekt – ein fremdes Projekt kann ihn nicht einschalten), übersteht den
  Neustart (Unit-Test `enabledPersists`). Solange aus, fragt der Browser beim Schließen nie nach.
