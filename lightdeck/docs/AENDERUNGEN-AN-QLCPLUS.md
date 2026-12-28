# Was LightDeck Console am originalen QLC+ ändert

Stand 2026-12-18, verglichen mit `qlcplus-original` (Spiegel von mcallegari/qlcplus, Stand 70af838b5).
Erzeugen: `git diff --stat $(git merge-base develop origin/qlcplus-original) develop -- . ':!lightdeck'`

**Grundsatz:** Fast alles Eigene liegt im Ordner `lightdeck/` (Server-Erweiterung, Weboberfläche, Tests, Pakete – rund 69 000 Zeilen,
27 C++-Dateien, 65 JS-Module). Am QLC+-Kern selbst sind es **42 Dateien, ca. 1 700 Zeilen** – davon ein Großteil CI/README und vier
eigene RGB-Skripte. Jede geänderte Stelle ist mit „LightDeck Console“ markiert.

## 1. Fehler in QLC+ behoben (Absturz/Sicherheit)
| Datei | Was | Warum |
|---|---|---|
| `engine/src/chaser.cpp` | `Chaser::stepAt` sperrt die Schrittliste | Absturz, wenn ein Ablauf läuft/endet und gleichzeitig Schritte geändert oder rückgängig gemacht werden. **Inzwischen auch im offiziellen QLC+.** |
| `engine/src/chaser.{h,cpp}` | Der laufende Ablauf erfährt Schrittänderungen nur noch unter den Sperren von `write()` (`slotUpdateRunner`) | Absturz/zerstörter Speicher, wenn Schritte eines laufenden Ablaufs geändert oder rückgängig gemacht werden. |
| `engine/src/scene.cpp` | Fader-Liste der Szene nur unter Sperre | Absturz, wenn eine laufende Szene geändert wird, während sie startet/endet. |
| `engine/src/mastertimer.{h,cpp}`, `doc.cpp` | Löschen wartet, bis der MasterTimer die Funktion nicht mehr benutzt (`postRun`, blitzende Szene abmelden); hört sie nicht rechtzeitig auf, wird sie nicht gelöscht | Absturz beim Löschen einer gerade gestarteten, laufenden oder blitzenden Funktion. |
| `engine/src/doc.{h,cpp}` | Funktionsliste beim Einfügen/Entfernen gesperrt (`m_functionsMutex`) | Der MasterTimer sucht in jedem Takt Funktionen darin, während im Hauptthread angelegt/gelöscht wird. |
| `engine/src/showrunner.{h,cpp}` (Test `showrunner_test.cpp`) | Laufende Funktionen der Show als IDs statt Zeigern | Absturz, wenn eine Funktion gelöscht wird, die eine laufende Show gestartet hat. |
| `engine/src/scene.cpp`, `chaser.cpp`, `sequence.cpp` | Geräte/Gruppen/Paletten der Szene und Schrittlisten (`copyFrom`, Gerät entfernt) nur unter Sperre ändern; `~Chaser` löscht den Runner selbst | Wettläufe mit dem MasterTimer-Thread beim Ändern laufender Szenen/Abläufe. |
| `engine/src/universe.{h,cpp}` | Sperre um die Liste der Ausgänge | Absturz/Hänger, wenn man im Betrieb den Ausgang (z. B. Art-Net) umstellt, während gerade gesendet wird. |
| `engine/src/fixture.{h,cpp}`, `qlcfixturedefcache.{h,cpp}` | Gerätedefinition tauschen, ohne die alte sofort zu löschen | Beim Ersetzen/Neuladen eines Gerätetyps zeigten Lampen, Szenen und Oberfläche noch auf die gelöschte Definition → Absturz. |
| `engine/src/scriptrunner.{h,cpp}` | Skripte sehen nur noch die Skript-Befehle (nicht den Thread selbst); Prüfung bricht Endlosschleifen nach 500 ms ab; `systemCommand` nur mit `LDC_SCRIPT_SYSTEM=1` | Ein Skript konnte QLC+ anhalten/abstürzen lassen; ein fremdes Projekt hätte über den Browser Programme auf dem Gerät starten können. |
| `engine/src/rgbmatrix.cpp` | „Dimmer mitsteuern“ wirkt auch im RGB-Modus | Lampen mit eigenem Dimmerkanal blieben bei RGB-Mustern dunkel. |
| `engine/src/rgbmatrix.{h,cpp}` | Ausblendzeit nur, wenn der ganze Kopf dunkel wird; geht bei einem Farbwechsel nur ein Farbkanal auf 0, gilt die Einblendzeit | Regenbogen & Co. sprangen an Blau, Rot und Grün hart statt überzublenden (Ausblendzeit meist 0). |
| `qmlui/fixturemanager.cpp` | Baum der Oberfläche nur anfassen, wenn es ihn gibt | Absturz ohne Bildschirm (Pi) bzw. wenn Lampen über die Web-API geändert werden. |
| `webaccess/src/qhttpserver/*` | Größenbegrenzung für Anfragen (8 MB, Upload und Sicherung einspielen 64 MB, `/mcp` 1 MB, gesamt 160 MB) und WebSocket-Nachrichten (4 MB, schon am Frame-Kopf geprüft, Verbindung sofort getrennt); tote Verbindungen nach ~25 s ohne Antwort schließen | Ein Gerät im Netz konnte den Speicher füllen; gesperrte Handys hielten Verbindungen minutenlang offen, Ereignisse stauten sich; nach einer zu großen Nachricht antwortete der Server unter Windows 50–80 s nicht (Qt). |

Kandidaten für Beiträge ans Original stehen in `lightdeck/docs/UPSTREAM-KANDIDATEN.md` (PRs ans Original nur auf Ansage).

## 2. Anschlüsse für LightDeck (ohne geändertes Verhalten von QLC+)
- **`webaccess/src/CMakeLists.txt`:** nimmt außerdem `ldcapi_smarthome.cpp`, `ldcapi_outputs.cpp` (mehrere Ausgänge je Universe,
  Pause/Blackout je Ausgang, Rückmeldung) und `ldcapi_companion.cpp` (Begleitdatei `<Projekt>.lightdeck.json`) auf und legt den Gerätetyp
  `lightdeck/geraete/LightDeck-Smart-Home-Lampe.qxf` als Text in den Server (`ldcsmarthomedef.h`, erzeugt beim Konfigurieren).
- **`webaccess/src/webaccess-qml.cpp`, `webaccessbase.cpp`, `CMakeLists.txt`:** hängen die API v2 (`lightdeck/server`) und die
  Oberfläche unter `/app/` an den eingebauten Webserver; eigene Anmeldung mit Rollen/PINs (ohne `-wa`), Schutz gegen fremde
  Webseiten (nur gleiche Herkunft für WebSocket/POST), Upload von Audio/Video, KI-Assistent `/mcp` (`lightdeck/server/ldcmcp*.cpp`, Standard aus; rechnet Lieder/Szenen/Planer mit den Modulen `lightdeck/web/js/core/` über QJSEngine, zeichnet Bilder vom Raum mit QPainter; `CMakeLists.txt` nimmt dafür `ldcmcp_view.cpp` auf). Die alte Weboberfläche und API v1 bleiben unverändert.
- **Eingebautes HTTPS** (`lightdeck/server/ldchttps.cpp`, `ldctlscert.cpp`, Konzept `KONZEPT-HTTPS.md`):
  `webaccess/src/webaccess-qml.{h,cpp}` legt den zusätzlichen TLS-Port an (Standard aus) und beantwortet `/zertifikat…` vor der Anmeldung;
  `webaccess/src/qhttpserver/qhttprequest.h` und `qhttpconnection.cpp` merken nur, ob eine Anfrage über TLS kam (`QHttpRequest::isSecure()`,
  für die Umleitung HTTP → HTTPS). Die TLS-Verbindungen laufen nach dem Handshake durch dieselbe `QHttpConnection` wie HTTP (gleiche
  Größengrenzen und WebSocket-Frame-Prüfung). `CMakeLists.txt` nimmt die beiden Dateien auf.
- **`qmlui/main.cpp`** (nur Windows): `OPENSSL_CONF`/`OPENSSL_MODULES` auf den Programmordner, bevor Qt OpenSSL lädt (Hue-Stream).
- **`qmlui/app.{h,cpp}`:** Aktionen der API v2 laufen über die Manager der QLC+-Oberfläche (Funktion/Lampe/Gruppe anlegen, löschen,
  umbenennen, verschieben, Ordner, Projekt öffnen/neu/speichern) – so bleiben Rückgängig, Verweise und Funktionsbaum stimmig.
  Eigener Abschnitt `<LightDeck>` in der Projektdatei (Layouts, Raum, Lieder …), Projekt als XML für Export/Sicherung.
- **`qmlui/tardis/networkmanager.{h,cpp}`:** Export/Speichern aus der API v2 direkt über App.
- **`qmlui/tardis/tardis.{h,cpp}`, `qmlui/app.cpp`:** neuer Rückgängig-Schritt `FixtureSetUniverse` (Universe einer Lampe; im Original
  ging ein Universe-Wechsel nicht rückgängig zu machen) – angehängt am Ende des Geräte-Blocks, die übrigen Codes bleiben gleich.
  Aktion `fixture.clone` (Lampe über ihr Projekt-XML kopieren, mit neuem Namen/Adresse; für „Duplizieren“, `lightdeck/server/ldcapi_pool.cpp`).
  `Tardis::activeGroup()` und `Tardis::undoGroup(group)`: genau einen bestimmten Rückgängig-Schritt (TardisGroup) zurücknehmen, nur wenn
  er der letzte ist und nichts mehr wartet – für „↶ Übernahme zurücknehmen“ beim Teil-Import (`project.undo {group}`); vorher konnte
  der Knopf den Schritt eines anderen Geräts treffen.
- **`plugins/dmxusb/src/dmxusb.{h,cpp}`:** USB-DMX-Adapter auflisten, Art/Senderate setzen, neu suchen – für die Weboberfläche
  (vorher nur über den Qt-Dialog der Desktop-Oberfläche).
- **`engine/src/rgbscriptscache.{h,cpp}`:** Skript aus dem Cache entfernen (für gelöschte gemalte Muster).
- **`engine/src/showfunction.{h,cpp}`, `showrunner.cpp`** (Test `showfunction_test.cpp`): Ein-/Ausblendzeit je Show-Eintrag
  (`ShowFunction::setFadeIn/setFadeOut`, im Projekt als Attribute `FadeIn`/`FadeOut` – nur wenn gesetzt, das originale QLC+ ignoriert
  sie). Der ShowRunner übergibt sie beim Start der Funktion (`Function::start(…, fadeIn, fadeOut)`); ohne Angabe gelten wie bisher
  die Zeiten der Funktion. Für den Show-Editor (Stufe S1, `lightdeck/docs/KONZEPT-SHOWS.md`).
- **`webaccess/res/webaccess-v5.{html,css}`:** Link „LightDeck Console“ in der alten Weboberfläche.
- **`CMakeLists.txt`:** baut den Ordner `lightdeck/` mit.

## 3. Zusätzliche Dateien (neu, ändern nichts Vorhandenes)
- `resources/rgbscripts/ldcrainbow.js`, `ldcwave.js`, `ldccomet.js`, `ldcsparkle.js`: eigene RGB-Muster Regenbogen, Farbwelle, Komet, Funkeln.
- `plugins/smarthome/` (neu, eingebunden in `plugins/CMakeLists.txt`): Ausgangs-Plugin **„Smart Home“** für Philips Hue über die
  Entertainment-API (CLIP v2 per HTTPS mit gemerktem Bridge-Zertifikat, Stream per DTLS 1.2 mit PSK über `QDtls`). Schnittstelle
  `SmartHomeBackend` für weitere Systeme. Unit-Tests `plugins/smarthome/test` (in `platforms/linux/unittest.sh` aufgenommen).
  Gesteuert vom LightDeck-Server (`lightdeck/server/ldcapi_smarthome.cpp`) über `QMetaObject::invokeMethod("ldcCommand")`;
  Schlüssel nur in `~/.qlcplus/lightdeck-smarthome.json` (Rechte 600). Konzept: `lightdeck/docs/KONZEPT-SMARTHOME.md`.
  Windows-Installer bringt dafür OpenSSL 3 (`libssl-3-x64.dll`, `libcrypto-3-x64.dll`) und den Qt-Ordner `tls/` mit.
- `.github/workflows/lightdeck-*.yml`: CI (Pakete, Tests, Windows, Docker); `README.md`, `CLAUDE.md`, `.gitignore`, `.dockerignore`.

## 4. Was nicht geändert ist
Lichtberechnung (MasterTimer, Szenen, Abläufe, Effekte, Ausgabe), Plugins außer DMX-USB (das neue Plugin „Smart Home“ ändert keine vorhandenen), Gerätebibliothek, Projektformat (nur der
eigene Abschnitt kommt dazu – das originale QLC+ ignoriert ihn), die QML-Desktop-Oberfläche (bis auf die Absturz-Korrektur oben).
Neue QLC+-Versionen werden aus `qlcplus-original` nach `develop` gemergt.
