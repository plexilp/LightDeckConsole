# LightDeck Console – Konzept

> **LightDeck Console** ist ein **Fork von QLC+** (Q Light Controller Plus, https://github.com/mcallegari/qlcplus, Apache-2.0).
> Es ist **kein offizielles QLC+-Projekt** und steht in keiner Verbindung zu dessen Autoren.
> Ziel: QLC+ 5 bekommt eine **deutlich erweiterte Web-Schnittstelle (API v2)** und eine **neue, einsteigerfreundliche Weboberfläche**.
> Damit lässt sich alles im Browser bedienen, einrichten und live verfolgen: von jedem Handy, Tablet oder PC im WLAN, ohne App und ohne
> Zusatzserver. Der **DMX Simulator** (3D-Bühne/Raum, Planung ohne Hardware) wird Teil davon. Die schnittstellennahen Änderungen
> werden so gebaut, dass sie sich **später** als Pull Requests an QLC+ anbieten lassen. Ein PR ist vorerst nicht geplant (Abschnitt 9).
>
> Stand: 2026-12-06 (2) · Basis: QLC+ 5 (`master` von mcallegari/qlcplus, zuletzt 5.3.1) · Zielplattform: **Raspberry Pi 64-Bit ohne Bildschirm** und Linux-Rechner ·
> Status: **Phase 0 umgesetzt (Pi-Test steht aus), Phase 1 umgesetzt** – Stand der Umsetzung siehe Abschnitt 10.1

---

## 1. Ausgangslage

### 1.1 Was die QLC+-5-Weboberfläche heute kann

QLC+ startet mit `-w` einen Webserver auf Port 9999. Er liefert:
- **Virtual Console** (`/`): die in QLC+ gebauten Buttons, Fader, Cue-Listen, XY-Pads usw. bedienen. Seiten werden umgeschaltet.
- **Simple Desk** (`/simpleDesk`): Kanäle einzeln schieben.
- **Konfiguration** (`/config`, nur Admin): Ein-/Ausgänge je Universe, Projekt laden, Gerätedefinition hochladen.
- **System** (`/system`): Netzwerk/Hotspot (Linux), Benutzer der Web-Anmeldung, Neustart.
- **Anmeldung** (`-wa`): Benutzer mit Stufen (nur VC, VC + Simple Desk, Admin …).
- **API** (WebSocket `/qlcplusWS`, Textbefehle `QLC+API|…`):
  - Funktionen auflisten, Status abfragen, starten/stoppen
  - Widgets auflisten und bedienen
  - Kanalwerte lesen
  - Simple Desk zurücksetzen
  - `POST /loadProject`, `/loadFixture`

Quellen: `webaccess/src/*`, `webaccess/res/webaccess-v5.*`, `simpledesk-v5.*`.

### 1.2 Grenzen (gemessen im DMX Simulator an QLC+ 4.12.6 und 5.3.1)

- **Kein Export:** Das laufende Projekt lässt sich nicht auslesen. Speichern geht nur in der QLC+-Oberfläche.
- **Einrichten nur über die QLC+-Oberfläche:** Geräte, Szenen, Chaser, Effekte, Gruppen, Paletten, Virtual Console lassen sich über die Schnittstelle nicht
  anlegen oder ändern. Einziger Weg ist, ein ganzes Projekt zu laden, und dabei stoppen laufende Szenen.
- **Zustände nicht abfragbar:** Blackout und Grand Master lassen sich über die Web-API nicht abfragen. Die Engine kennt beide aber
  (`InputOutputMap::blackout()` + Signal `blackoutChanged`, Grand Master wird von QLC+ 5 schon als `GM_VALUE` an Browser gemeldet). Es fehlt
  also nur die Schnittstelle, keine Engine-Änderung. Der Blackout-Button der VC zeigt in QLC+ 5 den gesendeten Wert, nicht den echten Zustand.
- **Kanalwerte nur per Abfrage:** keine Meldung bei Änderung über die Web-API. Die Engine meldet Änderungen intern schon (Signal
  `universeWritten`, nur bei Änderung, ca. 50 Hz aus dem MasterTimer-Thread), es fehlt die Weitergabe an Browser.
- **Rechte:** Ohne `-wa` gibt es keine Prüfung, jeder im WLAN darf alles. Mit `-wa` gibt es nur HTTP-Basic-Anmeldung und Stufen 1/10/20/100.
  Ohne angelegten Admin bekommt jeder Admin-Rechte. Einen Gast ohne Anmeldung oder Token-Sitzungen gibt es nicht.
- **Uneinheitliches Textprotokoll:** Antworten nennen teils nicht, worauf sie sich beziehen. QLC+ 5 schickt Meldungen ungefragt.
  Toggle-Buttons in QLC+ 5 schalten bei jedem Befehl um (auch beim „Loslassen“).
- **Oberfläche:** bildet die QLC+-Virtual-Console nach. Ohne vorher in QLC+ gebaute VC gibt es wenig zu bedienen. Eine Live-Ansicht der
  Lampen fehlt, Einrichten geht nur am Rechner.

### 1.3 Was wir schon haben (DMX Simulator, `plexilp/DMXSimulator`)

Fertig und gegen echtes QLC+ 5 getestet:
- 3D-Bühne/Raum und Grundriss mit Lichtkegeln und Raum-Editor (Drag & Drop, Möbel, Satteldach, Nische)
- Patch mit QLC+-Gerätebibliothek
- Szenen (mit Aufnahme), Chaser, Effekte (EFX mit Vorschau), Generator, Gruppen
- „DMX Live“: Layouts mit Seiten, Buttons, Fadern, Master, Blackout, „Stimmung speichern“ und Sprach-/Textbefehle
- Import von `.qxw` mit Erhalt aller nicht bearbeitbaren Teile, Export
- Show „Unsere Kirche“ (13 lightmaXX Vega Arc Pro II, 2 Orgel-Scheinwerfer)

Heute braucht er einen eigenen Node-Server. Der gleicht die Grenzen aus 1.2 aus, etwa mit eigener Virtual Console, abgefangenem sACN und Projekt-Neuladen.

---

## 2. Ziele

1. **Alles im Browser:**
   - Bedienen, Live sehen, Einrichten, Projekt verwalten, System einstellen.
   - Am Handy, Tablet und PC, nur mit einem Browser im WLAN.
2. **Einsteigerfreundlich und geordnet:**
   - Klare Bereiche, Assistenten, Alltagssprache, große Bedienflächen.
   - Fortgeschrittenes ist erreichbar, aber nicht im Weg.
3. **Live-Ansicht:** jederzeit sehen, was die Lampen gerade tun, im Raumbild (2D/3D), als Lampenliste und als Kanäle.
4. **Simulation eingebaut:** ohne angeschlossene Hardware planen und üben (DMX Simulator).
5. **Rechte statt Chaos:** Jeder im WLAN *kann* bedienen. Was jemand darf (zusehen, bedienen, einrichten, verwalten), regeln Rollen.
6. **Nah an QLC+ bleiben:**
   - Möglichst wenig C++ ändern, die Schnittstellen-Änderungen als Pull Requests anbieten.
   - Neue QLC+-Versionen leicht übernehmen.
   - Alle Daten liegen im **normalen QLC+-Projekt** (`.qxw`), keine Nebendatenbank.
7. **Läuft auf dem Raspberry Pi** (und jedem Linux-Rechner) als Dienst, startet von selbst und öffnet das letzte Projekt.

**Nicht-Ziele (vorerst):** Windows/macOS-Pakete selbst bauen (die Weboberfläche funktioniert aber mit jedem Browser), Ersatz der
QLC+-Desktopoberfläche, Cloud-Zugriff von außerhalb des WLANs.

---

## 3. Name, Lizenz, Herkunft

- **Name:** „LightDeck Console“, Repo `plexilp/LightDeckConsole`.
  - „QLC+“ wird nicht als Produktname verwendet: Apache-2.0 §6 gibt keine Markenrechte.
  - In Beschreibungen heißt es „Fork von QLC+“ bzw. „basiert auf QLC+“.
- **Lizenz:** Apache-2.0 wie QLC+. Lizenz- und Copyright-Hinweise bleiben erhalten. Geänderte Dateien bekommen einen Vermerk („geändert für LightDeck
  Console“). Neue Dateien stehen ebenfalls unter Apache-2.0.
- **Sichtbar:**
  - In der Weboberfläche steht „LightDeck Console – basiert auf QLC+ <Version>“ mit Link zum Original.
  - Das Programm meldet sich mit eigener Versionskennung, z. B. `5.3.1-ldc.1`.
- **Eigene Pakete und Logo:** Pakete heißen `lightdeck-console` (mit `Conflicts`/`Replaces: qlcplus5`, damit sie das Original ersetzen, statt
  unter dessen Namen aufzutreten). Programmname, Fenstertitel und Logo werden durch eigene ersetzt, denn das QLC+-Logo gehört zur Marke.
- **Code aus dem DMX Simulator:** steht bisher unter MIT (package.json). Er wird beim Übernehmen vom Urheber (dir) zusätzlich unter Apache-2.0
  gestellt (MIT-Hinweis bleibt), damit der Fork einheitlich lizenziert ist.
- **Gerätebibliothek, Übersetzungen, Icons:** aus QLC+ (Apache-2.0). Eigene Geräte wie die lightmaXX kommen hinzu und werden auch
  Upstream angeboten.

---

## 4. Architektur

```
 Browser (Handy / Tablet / PC im WLAN)
 ┌───────────────────────────────────────────────────────────────────────────────┐
 │ LightDeck-Weboberfläche  (/app/ – statische Dateien, ES-Module, kein Build)     │
 │  Bedienen · Live · Einrichten · Raum/Bühne · Projekt · Ein-/Ausgänge · System   │
 │  Simulation (DMX Simulator: Lichtberechnung + 3D/2D-Darstellung im Browser)     │
 │  bisherige QLC+-Web-VC bleibt unter / erreichbar                                │
 └───────────────▲───────────────────────────────────────────────────────────────┘
                 │ WebSocket /api/v2  (JSON, Anfrage/Antwort + Ereignisse)   HTTP: Dateien, Up-/Download
 ┌───────────────┴───────────────────────────────────────────────────────────────┐
 │ QLC+ 5 (Fork)                                                                  │
 │  webaccess  ── bisherige API v1 (unverändert, kompatibel)                       │
 │             ── NEU api v2: JSON-RPC über WebSocket, Ereignisse, Rollen           │
 │             ── NEU liefert /app/ aus (aus share/…/web/lightdeck oder Ordner)     │
 │  engine     ── Doc, Fixtures, Functions, Universes, MonitorProperties (3D)      │
 │             ── kleine, gezielte Erweiterungen (Zustände, Ereignisse)            │
 └───────────────┬───────────────────────────────────────────────────────────────┘
                 │ USB-DMX / Art-Net / sACN
                 ▼
               Lampen
```

### 4.1 Grundsätze

- **API v2 neben v1:** Die alte Textschnittstelle bleibt unverändert, damit bestehende Werkzeuge weiter funktionieren. v2 ist neu,
  versioniert und hat ein einheitliches Format.
- **Licht immer über QLC+ (fester Grundsatz):** Das Pult sendet **nie** direkt an die Simulation oder an Lampen.
  - **Steuern:** Jede Bedienung geht per API v2 an den QLC+-Kern. Das gilt für Kacheln, Fader, Master, Blackout, Schnellzugriff, Szenen, Kanaltest und Zeitpläne.
  - **Anzeigen:** Die Live-Ansicht (Bühne, Raumbild, Lampenliste) liest **nur** die Ausgabe von QLC+ (`InputOutputMap::universeWritten` → Ereignis
    `universe.values`). Im Browser setzt allein dieses Ereignis die Werte der Bühne (`st.store`, `lightdeck/web/js/live.js`).
  - **Ausnahme:** Vorschauen aus gespeicherten Daten (z. B. die Farbe einer Szenen-Kachel) sind keine Live-Ansicht. Sie rechnen nur
    mit den Werten der Szene und verändern die Bühne nicht.
  - Ein externer DMX Simulator bekommt sein Signal ebenfalls nur aus QLC+ (Art-Net/sACN-Ausgang).
- **Die Engine ist die Wahrheit:**
  - Änderungen gehen über API v2 direkt in das laufende Projekt (`Doc`), ohne Neuladen.
  - Sie laufen über **dieselben Wege wie die QLC+-Oberfläche**: FunctionManager, FixtureManager und ContextManager in `qmlui`, bzw. deren Logik in die
    Engine verlagert. Nicht direkt über `Doc`, denn `Doc::deleteFunction` stoppt laufende Funktionen nicht, und beim Löschen entfernen Chaser, Kollektionen und
    Cue-Listen ihre Verweise.
  - **Ändern statt Neuanlegen:** ein temporäres Objekt aus JSON/XML erzeugen und `existing->copyFrom(tmp)` aufrufen. `Scene::loadXML` würde Werte nur
    dazumischen, und Löschen + Neuanlegen mit gleicher ID zerstört Verweise.
  - **Rückgängig/Wiederholen über Tardis:** QLC+ 5 hat mit `Tardis` schon eine Aktionsliste für Undo/Redo, mit Codes für Fixture, Function, Scene, Chaser, EFX,
    VC, Positionen und Generic Items. Sie verteilt Änderungen auch im Netz. API v2 schreibt Tardis-Einträge. Damit gibt es „Rückgängig“ ohne
    eigenes Undo, und die QML-Oberfläche bleibt synchron.
  - **Threads:** Schreibzugriffe nur im Hauptthread. Universe-Ereignisse kommen aus dem MasterTimer-Thread und werden per QueuedConnection übernommen,
    je Browser gedrosselt (Unterschiede, max. ~30/s). Ein langsamer Browser darf die Hauptschleife nicht bremsen (Puffergrenze, ältere Frames verwerfen).
  - **Mehrere Browser gleichzeitig:** Jedes Objekt hat eine Revisionsnummer. Eine Änderung mit veralteter Revision gibt den Fehler „Konflikt“ statt
    still zu überschreiben. Alle Browser bekommen Änderungsereignisse. „Ungespeichert“ gilt projektweit, wer speichert, speichert alles.
- **Speichern wie in QLC+:** `project.save` löst das Speichern über ein Signal aus (Muster wie `storeAutostartProject` → `App::slotSaveAutostart`).
  Das braucht nur Doc, VC und den aktuellen Kontext und funktioniert ohne Bildschirm. **Autosave gibt es schon** (`Doc::needAutosave` → `App::slotDocAutosave`).
  Neu sind nur Versionen (Kopien beim Speichern) und die Einstellung über die Weboberfläche.
- **Start-Projekt:** eine feste Datei `autostart.qxw` (vorhandener QLC+-Mechanismus), nicht `--openlast` (Liste zuletzt geöffneter Dateien). „Als Start-Projekt
  setzen“ kopiert bzw. speichert dorthin.
- **Raum und Positionen im Projekt:** Lampenpositionen, Drehung und Raum/Objekte werden in den **MonitorProperties** von QLC+ 5
  abgelegt (3D-Position, Rotation, Generic Items/Meshes, Bühnentyp). Was dort nicht hineinpasst (z. B. Satteldach-Parameter,
  Layouts der Bedienoberfläche, Objektarten, Zielpunkte), steht in einem eigenen, versionierten Abschnitt im Projekt (`<LightDeck>` unter `<Workspace>`).
  - **Geprüft:** Das Original-QLC+ überspringt unbekannte Abschnitte beim Laden und **schreibt sie beim Speichern nicht zurück** (`App::loadXML`/`saveXML`).
    Der Fork bekommt deshalb in `app.cpp` eine kleine Erweiterung zum Lesen und Schreiben, als Hook bzw. registrierbare Zusatz-Sektion.
  - **Folge für Nutzer:** Wer das Projekt mit dem Original-QLC+ speichert, verliert Layouts und Raum-Zusätze. Lampenpositionen in den MonitorProperties
    bleiben erhalten. Das steht in der Doku. Der Export „Show-Sicherung (JSON)“ enthält alles.
  - **Abbildung Raum → MonitorProperties** (Simulator rechnet in Metern ab Mitte/Stirnwand, QLC+ in mm ab Rasterecke): Lampen → Position/Rotation
    (Zielpunkt fester Lampen wird in eine Rotation umgerechnet und zusätzlich im `<LightDeck>`-Abschnitt gemerkt). Quader-Objekte → Generic Item
    `cube.obj` mit Skalierung und Farbe. Raumhülle, Satteldach, Nische, Empore und Objektarten (Bank, Podest, „steht auf“) gibt es nur im `<LightDeck>`-Abschnitt.
    In QLC+ erscheinen sie näherungsweise als Würfel und Ebenen. Bühnentyp nur Simple/Box/Rock/Theatre.
- **Rechnen im Browser, Wahrheit im Server:** Die Lichtberechnung für die Vorschau (Farbe, Kegel, Pan/Tilt) läuft im Browser
  (vorhandener Code). Echte Ausgangswerte kommen als Ereignisstrom vom Server.

### 4.2 API v2 – Entwurf

**Transport:**
- WebSocket `ws(s)://<host>:9999/api/v2`, Nachrichten als JSON.
- Anfrage: `{ "id": 17, "method": "function.list", "params": {…} }`
- Antwort: `{ "id": 17, "result": … }` oder `{ "id": 17, "error": { "code": …, "message": … } }`
- Ereignis: `{ "event": "function.state", "data": {…} }`
- Abo: `subscribe { topics: ["universe.1", "functions", "project"] }`; mit `"encoding": "base64"` kommen ganze Universes kompakt als
  `{ universe, b64 }` statt `{ universe, values }` (die Weboberfläche nutzt das, Änderungen weiter als `changes`)
- HTTP für Dateien: `GET /api/v2/project.qxw` (Download), `POST /api/v2/project` (Upload), Gerätedateien, Medien.

**Bereiche und Methoden (Auswahl, je mit Rolle):**

| Bereich | Methoden | Ereignisse |
|---|---|---|
| `system` | `info` (Version, Fork-Kennung, Fähigkeiten), `capabilities`, `log.tail`, `restart` | `system.status` |
| `auth` | `login`, `logout`, `whoami`, `users.list/add/update/remove` | |
| `project` | `get` (Übersicht), `export` (XML), `import`, `new`, `open(file)`, `save`, `saveAs`, `files.list`, `versions.list/restore`, `autosave.config` | `project.changed`, `project.saved` |
| `fixture` | `list`, `get`, `add`, `update` (Name, Adresse, Universe, Modus), `remove`, `position.set` (3D) | `fixture.*` |
| `library` | `manufacturers`, `search`, `definition.get`, `definition.upload`, `definition.create` (eigene Geräte im Browser anlegen) | |
| `group` | Gerätegruppen und Kanalgruppen: `list/add/update/remove` | `group.*` |
| `palette` | Farb-/Positions-/Dimmerpaletten: `list/add/update/remove`, `apply` | |
| `function` | `list`, `get`, `add`, `update`, `remove`, `clone`; Typen Szene, Chaser, Sequenz, EFX, Kollektion, RGB-Matrix, Show, Audio, Video, Skript; `start`, `stop`, `toggle`, `flash`, `intensity.set`, `stopAll` | `function.state`, `function.changed` |
| `scene` | `values.set`, `capture` (aktuellen Stand übernehmen), `preview` (Werte anzeigen, ohne zu speichern) | |
| `cue` | Ablauflisten/Cue-Stacks: `go`, `back`, `goto`, `stop`, Liste bearbeiten | `cue.state` |
| `vc` | Virtual Console lesen und bedienen (wie v1, aber strukturiert), später bearbeiten | `vc.widget` |
| `engine` | `blackout.get/set`, `grandmaster.get/set`, `tempo`, `simpleDesk.set/reset` | `engine.state` |
| `universe` | `list`, `values` (Momentaufnahme), Abo auf Änderungen (nur geänderte Kanäle, max. ~15/s) | `universe.values` |
| `io` | Plugins, Ein-/Ausgänge je Universe, Art-Net/sACN/USB-Adapter, Passthrough | `io.changed` |
| `monitor` | Raum/Bühne: Positionen, Objekte, Bühnentyp, Kamera | `monitor.changed` |
| `ui` | Layouts der Weboberfläche (im Projekt), Benutzer-Einstellungen | `ui.changed` |
| `schedule` (später) | Zeitpläne („Sonntag 9:30 Grundlicht“) | |

Fehlercodes sind einheitlich: unbekannt, ungültige Parameter, keine Berechtigung, nicht gefunden, Konflikt (Adressen belegt).

**Fähigkeiten-Abfrage:** `system.capabilities` liefert, welche Bereiche der Server kann. Die Weboberfläche passt sich an. Das ist wichtig, wenn
Teile davon Upstream übernommen werden und mit dem offiziellen QLC+ laufen sollen.

### 4.3 Rollen und Sicherheit

Aufbauend auf der vorhandenen Web-Anmeldung von QLC+ (`-wa`, Stufen) bekommt die API v2 Rollen:

| Rolle | darf |
|---|---|
| **Gast** (ohne Anmeldung; **standardmäßig an**, abschaltbar) | Live-Ansicht ansehen |
| **Bediener** | Layouts bedienen, Szenen starten/stoppen, Master, Blackout, Sprachbefehle |
| **Techniker** | zusätzlich Einrichten: Geräte, Szenen, Chaser, Effekte, Gruppen, Raum, Layouts; Projekt speichern |
| **Admin** | zusätzlich Ein-/Ausgänge, Benutzer, System, Projekte öffnen/ersetzen, Neustart |

- **Umbau der Anmeldung (geprüft: so wie heute geht es nicht):**
  - Die Prüfung wird pfadabhängig. `/app/` und `/api/v2` nutzen Token-Sitzungen (Cookie) und erlauben den Gast. Die alte Oberfläche und API v1 nutzen die alten Stufen.
  - **API v1 und `/loadProject`, `CH|` bekommen im LightDeck-Betrieb dieselbe Rollenprüfung** (v1-Bedienung = Bediener, Laden/Konfiguration =
    Admin) oder lassen sich abschalten. Sonst umgeht v1 die Rollen.
  - „Techniker“ wird eine Zwischenstufe (z. B. 50) zwischen VC + Simple Desk (20) und Admin (100). Das bleibt mit den `<`-Vergleichen von v1 verträglich.
  - Ohne angelegten Admin dürfen nicht alle Admin sein. Der erste Start verlangt ein Admin-Passwort bzw. erzeugt eines und zeigt es im Protokoll.
  - WebSocket: den `Origin`-Header prüfen (Schutz vor Cross-Site-WebSocket-Hijacking). PIN-Fehlversuche begrenzen.
  - Über reines HTTP gehen PINs und Passwörter im Klartext durchs WLAN. Das steht in der Doku, empfohlen ist HTTPS über Caddy.
  - Port 9998 (`-s`, natives QLC+-Netzwerk) bleibt aus.
  - Der Gast darf nur ansehen, sonst nichts.
- Anmeldung mit Benutzername/Passwort oder **PIN je Rolle**. Ein QR-Code an der Wand („Bedienen“) führt direkt zur Bedienseite mit
  Bediener-PIN.
- Sitzungen per Token (Cookie), abmeldbar.
- **HTTPS** optional: Zertifikat einspielen oder ein Reverse-Proxy (Caddy) davor. Die Sprachsteuerung im Browser braucht
  HTTPS oder `localhost`. Dafür wird eine Anleitung mitgeliefert, Option in Phase 7.

**Umsetzung (Phase 1, `lightdeck/server/ldcauth.*`):**
- Gestartet **ohne `-wa`** gilt die neue Anmeldung, mit `-wa` bleibt die alte QLC+-Anmeldung (API v2 übernimmt dann deren Stufen).
- Datei `~/.qlcplus/lightdeck-auth.json` (Rechte 0600): Konten (PBKDF2-SHA256), PIN-Hashes je Rolle, Gast an/aus, Sitzungen (nur Hash des Tokens).
- Erster Start: Konto `admin` mit Zufallspasswort, steht im Protokoll und in `~/.qlcplus/lightdeck-first-login.txt`. Die Datei wird beim Ändern des
  Admin-Passworts gelöscht. Für Tests: `LDC_ADMIN_PASSWORD`, anderer Ort: `LDC_AUTH_FILE`.
- Anmelden: `POST /api/v2/login` (`{user,password}` oder `{pin}`) setzt das Cookie `ldc_session` (HttpOnly, SameSite=Strict, 30 Tage ohne Nutzung).
  Alternativ `auth.login` über den WebSocket (Token für Skripte) bzw. `Authorization: Bearer`. Für die alte Oberfläche fragt der Browser per
  Basic nach Konto/Passwort (oder Benutzer `pin` + PIN). `POST /api/v2/logout` bzw. `auth.logout`.
- Alte Oberfläche und API v1 nur angemeldet: Bediener = Stufe 10, Techniker = 50, Admin = 100. `/loadProject` bleibt Admin.
- `/app/` und `/api/v2` auch als Gast; ist der Gast abgeschaltet, darf eine Verbindung nur `system.info`, `system.capabilities`, `auth.*`.
- Origin-Prüfung für `/api/v2`, `/qlcplusWS` und die Anmelde-POSTs. Fehlversuche je IP: 5 frei, dann Sperre ab 30 s, verdoppelt bis 15 min.
- Admin-Methoden schon jetzt: `auth.settings.get`, `auth.guest.set`, `auth.pin.set`; jeder mit Konto: `auth.password.set`. Konten anlegen/löschen
  und die Oberfläche dazu kommen in Phase 6.

---

## 5. Die Weboberfläche (Schwerpunkt)

### 5.1 Leitlinien

- **Einsteigerfreundlich:**
  - Alltagssprache statt Fachbegriffen, Fachbegriff in Klammern („Szene“, „Lauflicht (Chaser)“).
  - Leere Seiten erklären, was zu tun ist.
  - Assistenten für die ersten Schritte.
- **Geordnet:** feste Bereiche (5.2) mit gleichbleibender Navigation. Handy: unten Tabs. Tablet/PC: links Seitenleiste.
- **Schrittweise Tiefe:** Jede Ansicht zeigt zuerst das Wichtigste, „Mehr“ öffnet Details. Profi-Optionen (Fade-Kurven, Kanal-Modifier) sind
  erreichbar, aber eingeklappt.
- **Touch zuerst:** Bedienflächen mindestens 48 px, Wischen zwischen Seiten, kein Hover nötig, Bildschirm wach halten, Vollbild.
- **Sicher bedienen:**
  - Gefährliches (Projekt ersetzen, Löschen) mit Rückfrage und **Rückgängig**.
  - „Bedienen“ ist sperrbar, damit nichts verstellt wird.
  - Blackout/Alles aus immer sichtbar.
- **Live-Rückmeldung überall:** Buttons zeigen den echten Zustand aus QLC+, Fader folgen anderen Geräten, Konflikte werden angezeigt.
- **Barrierefrei:** Kontraste, Schriftgrößen, Bedienung per Tastatur, ARIA.
- **Sprachen:** Deutsch zuerst, alle Texte übersetzbar (QLC+ ist mehrsprachig; Pflicht für Upstream).
- **Kein Build-Schritt:** ES-Module und eigene kleine Komponenten wie im DMX Simulator. Das hält die Dateien klein und läuft auf dem Pi.

### 5.2 Bereiche

**1. Bedienen** (Start für Bediener)
- **Layouts** mit Seiten: Kacheln für Szenen, Chaser, Effekte und Kollektionen, Fader (Szene, Gruppe, Lampe), Überschriften, Farbwähler,
  Positionsfeld (XY), Tempo-Tap. Pro Person/Gerät wählbar und im Projekt gespeichert. Im Browser bearbeitbar (Drag & Drop).
- **Ablauf/Cue-Liste:** „Weiter“-Knopf, aktuelle und nächste Stimmung groß, Notizen je Schritt (z. B. „Evangelium“).
- **Master, Blackout, Alles aus**, „Stimmung speichern“ (aktuellen Stand als Szene).
- **Sprach- und Textbefehle** („Gottesdienst an“, „Master 50 Prozent“).
- **Schnellzugriff Gruppen:** Gruppe antippen, dann Helligkeit und Farbe direkt.
- **Kiosk-Modus:** nur ein Layout, ohne Navigation (Tablet an der Wand).

**2. Live**
- **Raumbild** 3D und Grundriss mit Lichtkegeln, Lichtflecken auf Boden/Wänden/Objekten, Nebel/Saallicht.
- **Lampenliste:** Farbe, Helligkeit und Zustand je Lampe, Filter nach Gruppe.
- **Kanalmonitor** je Universe, Werte und Herkunft (welche Funktion).
- **Diagnose:** Ausgang dunkel trotz laufender Szene (Blackout/Grand Master), Adresskonflikte, Ausgang nicht verbunden.
- **Was läuft gerade:** Liste aktiver Funktionen mit Stopp.

**3. Einrichten** (Techniker)
- **Assistent „Erste Schritte“:** Ein-/Ausgang wählen → Lampen hinzufügen → Raum zeichnen → Lampen platzieren → erste Szenen.
- **Geräte:**
  - Bibliothek durchsuchen (Hersteller, Modell, Typ, Kanäle), Modus wählen, Anzahl und Startadresse vorgeschlagen, Konfliktprüfung.
  - Patch-Tabelle und **Patch-Plan** (Universe-Belegung als Balken).
  - **Eigene Gerätedefinition im Browser anlegen** (Kanäle, Fähigkeiten, Fotos/Abmessungen).
- **Szenen:** Lampen antippen, Farbe/Helligkeit/Position setzen, live aufnehmen, Fade-Zeiten. Vergleich „Szene vs. jetzt“.
- **Lauflichter (Chaser) und Sequenzen:** Schritte per Drag & Drop, Zeiten, Vorschau.
- **Effekte (EFX):** Bahn zeichnen/auswählen mit Live-Vorschau im Raumbild.
- **RGB-Matrix:** Pixel-Effekte für LED-Bars/Matrizen mit Vorschau.
- **Kollektionen:** mehrere Funktionen zusammen starten.
- **Gruppen und Paletten:** Lampen gruppieren (auch im Raumbild per Rahmen), Farb-/Positionspaletten.
- **Generator:** Lauflicht, Farbwechsel, Regenbogen aus Gruppen erzeugen.

**4. Raum & Bühne**
- Raum-Editor aus dem Simulator: Vorlagen (Bühne, Kirche, Saal, „Unsere Kirche“), Möbel per Drag & Drop, Größe/Drehen,
  Satteldach, Nischen, Empore, Rückgängig.
- Lampen im Raum platzieren, **Zielpunkt ziehen** (feste Lampen), Höhe und Montage. Gespeichert wird in den QLC+-MonitorProperties.

**5. Projekt**
- **Öffnen/Speichern/Neu**, Liste der Projekte auf dem Gerät, **Versionen** (automatisch bei jedem Speichern) mit Wiederherstellen.
- **Import:**
  - `.qxw` hochladen,
  - Show aus dem DMX Simulator (JSON),
  - einzelne Geräte/Szenen aus einem anderen Projekt übernehmen.
- **Export:**
  - `.qxw` herunterladen,
  - Patchliste (CSV/PDF zum Ausdrucken),
  - Szenen-/Ablaufübersicht als PDF,
  - Raumplan als Bild,
  - JSON für den Simulator.
- **Autosave** und Hinweis „ungespeicherte Änderungen“.

**6. Ein-/Ausgänge**
- Universes anlegen/benennen, Ausgang je Universe (USB-DMX, Art-Net, sACN, …) mit verständlichen Namen, Test „Kanal 1 blinken lassen“.
- Eingänge (MIDI, OSC, Art-Net-In) und Feedback, Passthrough.
- sACN/Art-Net zur Simulation auf anderen Geräten.

**7. System** (Admin)
- Benutzer, Rollen, PINs, Gastzugang an/aus, QR-Codes für Rollen.
- Netzwerk (WLAN/Hotspot auf dem Pi, aus QLC+ übernommen), HTTPS-Hinweise, Name des Pults im Netz (mDNS).
- Start-Projekt, Autostart, Protokoll ansehen, Neustart, Version und Updates (Paketquelle).

**8. Simulation** (überall verfügbar, Schalter oben)
- **Ohne Hardware planen:** Die Oberfläche rechnet das Licht selbst aus. Szenen und Effekte lassen sich in 3D ansehen, auch wenn nichts angeschlossen ist.
- **Proben-Modus:** Bedienen wirkt nur auf die Simulation, nicht auf die echten Lampen (z. B. zum Üben während eines Gottesdienstes).
- Läuft auch **ohne Server** als statische Seite (GitHub Pages o. Ä.), um unterwegs Shows vorzubereiten. Die Show geht dann als Datei auf den Pi.

### 5.3 Darstellung je Gerät

| | Handy hochkant | Tablet quer | PC |
|---|---|---|---|
| Navigation | Tabs unten (Bedienen, Live, Einrichten, Mehr) | Seitenleiste | Seitenleiste |
| Bedienen | eine Spalte Kacheln, Master unten | Kacheln + Master rechts, optional Live-Bild | wie Tablet, mehrere Layouts nebeneinander |
| Live | Raumbild oben, Liste darunter | Raumbild groß, Liste rechts | frei anordenbar |
| Einrichten | Assistenten Schritt für Schritt | Liste + Editor nebeneinander | dreispaltig (Liste, Editor, Raumbild) |

---

## 6. Änderungen in QLC+ (C++) – möglichst klein

1. **`webaccess`:** neuer Endpunkt `/api/v2` (eigene Klasse `WebAccessApiV2`, damit der vorhandene Code kaum berührt wird), Auslieferung
   von `/app/`, Rollen-Mapping auf die vorhandenen Benutzerstufen.
2. **Engine:** kaum Änderungen nötig. Blackout (`blackoutChanged`), Grand Master und Universe-Änderungen (`universeWritten`) gibt es schon. Gebraucht
   werden ggf. JSON-Serialisierung einzelner Objekte und das Verlagern von Manager-Logik (Löschen mit Stopp und Verweis-Bereinigung) aus `qmlui` in
   wiederverwendbare Funktionen.
3. **Bearbeiten:** über FunctionManager/FixtureManager-Wege mit `copyFrom` und Tardis-Einträgen (siehe 4.1), im Hauptthread.
4. **Projekt speichern:** Signal `requestProjectSave(path)` nach dem Muster `storeAutostartProject` → `App`.
5. **`<LightDeck>`-Abschnitt:** Lesen/Schreiben in `App::loadXML`/`saveXML` per Hook.
6. **Anmeldung:** pfadabhängige Prüfung in `webaccessbase`/`webaccessauth`, Token-Sitzungen, Stufe Techniker, kein Admin-für-alle ohne Admin (siehe 4.3).
7. **Kommandozeile:** `--web-app-dir <Ordner>` zum Entwickeln, Fork-Kennung in `--version`.
8. **Tests:** QLC+ hat Unit-Tests (`unittest.sh`). Für API v2 kommen Tests mit einem echten Headless-QLC+ hinzu (wie bisher im Simulator).

Alles Weitere (Oberfläche, Simulation, Raum-Editor, Assistenten) ist **JavaScript** unter `lightdeck/web/` bzw. `webaccess/res/lightdeck/`.

---

## 7. Integration des DMX Simulators

| DMX Simulator heute | LightDeck Console |
|---|---|
| `public/js/*` (Oberfläche, 3D, Raum, Szenen, Live, Sprachbefehle) | wird übernommen nach `lightdeck/web/`, Datenzugriff über API v2 statt eigener Server-Endpunkte |
| `server.js` + `lib/*` (QLC+-Abfrage, eigene VC, sACN abfangen, Projekt neu laden, Layouts, Projekte auflisten) | **entfällt**: Das macht QLC+ selbst über API v2 (Zustände, Ereignisse, Speichern, Layouts im Projekt) |
| eigenes Show-JSON | Import/Export bleibt (Austausch), führend ist das QLC+-Projekt |
| `fixtures/` (lightmaXX) | in die Gerätebibliothek des Forks (und als PR an QLC+) |
| Docker (Simulator + QLC+-Container) | Docker-Image des Forks (QLC+ mit Weboberfläche, ein Container) |
| Tests (Nachbau QLC+ 4/5, echte QLC+-Tests, Browser-Abläufe) | werden übernommen und auf API v2 umgestellt |

Der DMX Simulator bleibt als Repo erhalten (Archiv bzw. Planungswerkzeug ohne QLC+), neue Arbeit findet im Fork statt.

---

## 8. Bauen, Ausliefern, Betrieb

- **CI (GitHub Actions):**
  - Linux x86_64 (vorhandener QLC+-Workflow, AppImage),
  - **Raspberry Pi / Linux arm64** (GitHub-ARM-Runner, Debian-Paket für Raspberry Pi OS 64-Bit),
  - Weboberflächen-Tests (Chromium) und API-Tests gegen das gebaute QLC+ (headless, offscreen).
- **Pakete:** `.deb` für Raspberry Pi OS (Bookworm, arm64) und Debian/Ubuntu (amd64), AppImage. Später eine eigene Paketquelle, damit
  `apt upgrade` Updates bringt.
- **Betrieb auf dem Pi (64-Bit, ohne Bildschirm – so läuft es bei euch):**
  - systemd-Dienst `lightdeck-console`: QLC+ mit `-w --no3d` und dem Start-Projekt `autostart.qxw`, Umgebung `QT_QPA_PLATFORM=offscreen`,
    `QT_QUICK_BACKEND=software`, `LIBGL_ALWAYS_SOFTWARE=1`, eigener Dienstbenutzer.
  - **Wichtig:** QLC+ 5 hat keinen echten Server-Modus (`-s` ist das native Netzwerk, nicht „ohne Oberfläche“). Die QML-Oberfläche läuft immer mit, nur
    unsichtbar, und `main.cpp` erzwingt OpenGL-RHI. In dieser Umgebung lief das auf x86_64. **Auf echter Pi-Hardware ist es noch nicht
    getestet.** Phase 0 ist erst abgeschlossen, wenn es auf eurem Pi läuft, mit gemessenem RAM und CPU im Leerlauf. Mindestmodell vorläufig Pi 4 mit 2 GB, Zero 2 wird
    nicht unterstützt. Ein echter Start ohne Oberfläche ist eine spätere Option und wegen der Manager-Logik in `qmlui` aufwendig.
  - Neustart und Netzwerk-Einstellungen nutzen `sudo` (`shutdown`, `nmcli`). Das Paket bringt dafür eine gezielte sudoers-Regel für den Dienstbenutzer mit.
    `nmcli` blockiert heute die Hauptschleife und muss asynchron werden.
  - mDNS-Name `lightdeck.local`.
  - Bedienung im Browser unter `http://lightdeck.local:9999/app/`.
- **Upstream-CI:** `build.yml` von QLC+ läuft bei jedem Push (Linux, Windows, macOS, Coverage). Sie wird im Fork per `gh workflow disable` abgeschaltet, ohne
  die Datei zu ändern, damit keine Merge-Konflikte entstehen. Unit-Tests (Linux, v5) laufen stattdessen in einem eigenen Workflow.
- **Paket-Build:** Das Debian-Rezept von QLC+ nennt `cmake` nicht als Build-Abhängigkeit, und `debian/changelog-v5` ist für `dpkg` fehlerhaft
  (im ersten CI-Lauf gefunden). Der eigene Workflow installiert `cmake` und erzeugt einen gültigen Changelog mit eigener Version (`…-ldc.N`).
- **Upstream-Pflege:** `qlcplus-original` folgt mcallegari/qlcplus (bis 2026-12-06 hieß dieser Spiegel `master`). Unsere Arbeit liegt auf
  `develop`, freigegebene Stände auf `master` (Standard-Branch). Neue QLC+-Versionen werden von `qlcplus-original` nach `develop` gemergt. Die C++-Änderungen bleiben klein und sind gebündelt (eigene Dateien statt verstreuter Änderungen).
- **Entwicklung hier:** Qt 6 und Abhängigkeiten als Debian-Pakete ohne root, Übersetzen mit begrenztem Speicher (2 GB:
  `-j2`, nur benötigte Ziele). Komplette Builds und Pakete macht die CI.

---

## 9. Upstream-Strategie (Pull Requests an QLC+)

**Stand (Entscheidung 2026-12-06): vorerst kein Pull Request und keine Anfrage beim Maintainer – „erst später vielleicht“.** Die folgenden
Punkte gelten, wenn es so weit ist. Bis dahin bauen wir so, dass ein PR jederzeit möglich bleibt (kleine, gebündelte C++-Änderungen, Stil von QLC+).

1. **Erst fragen, dann bauen:** Kurzes Issue bzw. Forumsbeitrag beim Maintainer (Massimo Callegari) mit dem Vorschlag API v2 (JSON, Ereignisse,
   Projekt speichern/exportieren, Funktionen bearbeiten). Es gibt dort schon den Wunsch nach mehr Web-Funktionen (z. B. Issue #1879).
2. **Klein schneiden:** einzelne PRs, die auch allein nützen:
   1. `project.export` + `project.save` (das häufigste Bedürfnis),
   2. Blackout/Grand-Master-Zustand + Ereignisse,
   3. Universe-Ereignisse statt Abfrage,
   4. Funktionen bearbeiten (Szene zuerst),
   5. Geräte bearbeiten.
3. **Stil von QLC+ einhalten:** Formatierung, Qt-Konventionen, Übersetzungen, Unit-Tests, keine neuen Abhängigkeiten.
4. **Die Weboberfläche selbst** bleibt im Fork, solange Upstream sie nicht möchte. Sie erkennt per `capabilities`, ob sie am
   Fork oder an einem offiziellen QLC+ mit übernommener API läuft.
5. **Gerätedefinitionen** (lightmaXX Vega Arc Pro II, Silent PAR) als eigener, einfacher PR an die Bibliothek.

---

## 10. Phasen

Jede Phase endet mit einem installierbaren Build aus der CI und Tests. Freigabe je Phase. Die Zeitangaben sind grobe Größenordnungen für die
reine Umsetzung, ohne Wartezeiten auf Tests am echten Pi.

| Phase | Inhalt | Ergebnis |
|---|---|---|
| **0 Fork einrichten** (ca. 1–2 Tage) | Fork, `develop`, README-Hinweis; Upstream-CI abschalten, eigener Unit-Test-Workflow; Paket-Workflow reparieren (cmake, Changelog, Paketname `lightdeck-console`); arm64- und amd64-Paket grün; lokaler Build; Headless-Test in der CI; **Test auf eurem Pi** (RAM/CPU messen) | eigener Build läuft auf dem Pi |
| **1 API v2 Grundlagen** | `/api/v2` (JSON, Anfrage/Antwort, Ereignisse, Abo), `system.info/capabilities`, Anmeldung neu (Token, Gast, Techniker, v1 mit Rollenprüfung), `function.list/start/stop`, `engine.blackout/grandmaster`, `universe`-Ereignisse (Thread-sicher, gedrosselt), Projekt `export/save` (Signal), `<LightDeck>`-Hook | erste Fähigkeiten, die die alte API nicht hat (ca. 1–2 Wochen) |
| **2 Weboberfläche „Bedienen & Live“** | DMX-Simulator-Oberfläche nach `/app/` übernehmen und auf API v2 umstellen: Layouts, Master, Blackout, Sprachbefehle, **Ablauf/Cue-Liste**, Raumbild live, Lampenliste, Diagnose; **Import bestehender Simulator-Shows** (JSON, „Unsere Kirche“ als Abnahmetest) | Bedienen im Browser ohne Node-Server (ca. 2 Wochen) |
| **3a Einrichten: Geräte & Szenen** | API: `fixture.*`, `library.*`, `group.*`, `scene.*` mit Manager-Wegen, `copyFrom`, Tardis, Revisionen; Oberfläche: Patch, Szenen, Gruppen; Rückgängig | Show-Grundlage im Browser, live wirksam (ca. 2 Wochen) |
| **3b Einrichten: Chaser, Effekte, Kollektionen** | API: `function.add/update` für Chaser, EFX, Kollektion; Oberfläche: Chaser, Effekte, Generator | (ca. 1–2 Wochen) |
| **4 Raum & Bühne** | Raum-Editor und Lampenpositionen über `monitor.*` in den QLC+-MonitorProperties, Abgleich mit dem 3D-Viewer von QLC+ 5 | Raum im Projekt, in QLC+ näherungsweise sichtbar (ca. 1 Woche) |
| **5 Projekt & Export** | Öffnen/Speichern/Versionen/Autosave, Import (qxw, Simulator-JSON), Export (qxw, CSV, PDF, Bild) | Daten sicher rein und raus |
| **6 Ein-/Ausgänge & System** | `io.*`, Benutzer/Rollen/PIN/QR, Netzwerk, Start-Projekt, Protokoll, mDNS | Pi komplett im Browser verwalten |
| **7 Komfort** | Kiosk-Modus, Paletten, RGB-Matrix-Editor, eigene Gerätedefinitionen im Browser, HTTPS-Anleitung, Zeitpläne | |
| **8 Pakete & Betrieb** | `.deb` für Pi/Debian, systemd-Dienst, Paketquelle, Docker-Image, Anleitung für eure Kirche | Installation per `apt` |
| **später, optional: Upstream** | erst nach ausdrücklicher Entscheidung: Anfrage beim Maintainer, dann PRs gemäß Abschnitt 9 | |

### 10.1 Stand der Umsetzung

| Phase | Stand |
|---|---|
| 0 | Fork, `develop`, Upstream-CI aus, Workflow „LightDeck – Pakete und Tests“ (arm64 + amd64 Debian 12, Unit-Tests, headless Test) grün, lokaler Build (`lightdeck/dev/`). **Offen: Test auf eurem Pi.** |
| 1 | `/api/v2` mit Anfrage/Antwort, Ereignissen, Abos; `system.*`, `function.list/get/start/stop/toggle/stopAll`, `engine.*`, `universe.*` (gedrosselt, nur Änderungen), `project.info/export/save`, `project.extra.*` mit `<LightDeck>`-Abschnitt; neue Anmeldung (4.3). Test `lightdeck/tests/api_v2.test.mjs` (17 Prüfungen) läuft auch in der CI gegen das Paket. Langsame Browser: Universe-Stände werden übersprungen, solange ihr Sendepuffer über 256 KB liegt. API-v2-Nachrichten landen nicht im Protokoll. **Noch nicht:** Revisionen/Konflikte (kommen mit den ersten Schreib-Methoden in 3a). |
| 3a | **in Arbeit.** API: `scene.get/create/values.set` (auch „Stimmung speichern“ per `capture`), `function.rename/delete`, `project.undo/redo` (Tardis), `library.search/modes`, `fixture.add/update/remove` mit Adresskonflikten (`conflict`, Einzelheiten in `error.data`), Revisionen je Funktion und Gerät. Anlegen/Löschen/Umbenennen über die Manager der QLC+-Oberfläche (App-Hook), damit Verweise, Rückgängig und die QLC+-Oberfläche stimmig bleiben. Oberfläche: Bereich **Einrichten** mit **Geräte** (Tabelle mit Namen/Adresse direkt ändern, Patch-Plan je Universe mit Konflikten, „Gerät hinzufügen“ mit Bibliothekssuche, Modus, Anzahl, Abstand, Vorschlag freie Adresse) und **Szenen** (Liste, neu, umbenennen, löschen, Lampen hinzufügen/entfernen, Regler je Kanal, anspielen), „Stimmung speichern“ und Rückgängig/Wiederholen im Bedienen-Bereich. Dazu `group.*` (Gruppen, auch in der Oberfläche), `engine.level.set` (Fader für Lampen/Gruppen, eigene DMX-Quelle im MasterTimer), `function.speed.set` (Zeiten), `chaser.create`/`chaser.steps.set` (Abläufe mit Notizen, aus 3b vorgezogen). Szenen-Editor mit **Farbe und Helligkeit je Lampe** (Einzelkanäle eingeklappt), **ganze Gruppen** hinzufügen und je Gruppe Farbe/Helligkeit auf einmal, „Jetzigen Stand übernehmen“ (`scene.capture`), Zeiten, Abläufe bearbeiten. Paletten (`palette.*`, als QLC+-Paletten; Einrichten › Paletten, in Szenen und im Schnellzugriff anwendbar). Modus und Universe eines Geräts ändern (`fixture.update` mit `mode`/`universe`, in der Gerätetabelle). Duplizieren von Funktionen (`function.duplicate`, wie QLC+ mit gebundener Szene bei Sequenzen; Knöpfe in Szenen, RGB-Muster, Bewegungen, Kollektionen, Abläufe). Übersicht **Einrichten › Alle Funktionen** (alle Arten, auch ohne eigenen Editor: suchen, umbenennen, anspielen, duplizieren, löschen, in den Editor springen). **Kanaltest** (Einrichten › Kanaltest: DMX-Adressen direkt setzen, auch ohne Gerät; `engine.override.set` mit `universe`/`address`) und **Lampe blinken lassen** (`fixture.identify`, 💡 in der Gerätetabelle: nur Helligkeits-/Farbkanäle, Shutter auf). **Offen:** „Szene vs. jetzt“. **Behoben (vermutete Ursache):** seltener `QList::erase`-Assert beim Stoppen eines Chasers und ein hängender CI-Test. `function.intensity.set` änderte die Attribut-Overrides einer Funktion im Hauptthread, während `ChaserRunner` und `postRun` sie im MasterTimer-Thread ändern (ohne Mutex in `Function`). Jetzt wie beim VC-Fader im MasterTimer-Thread (`LdcLevels::writeDMX`). Die CI gibt bei einem Hänger die Stapel aller Threads aus. |
| 2 | **weitgehend fertig.** `/app/` = Oberfläche „Bedienen & Live“ aus dem DMX Simulator (Module unverändert in `lightdeck/web/sim/`, MIT), Daten über API v2: Pads, Layouts (im Projekt), Master, Blackout, Alles aus, Fader für Funktionen (`function.intensity.set`), Sprach-/Textbefehle, Raumbild mit echten Ausgangswerten, Anmeldung (PIN/Konto), Import von Simulator-Shows (`library.definition.store`, `project.import`). Bereiche **Bedienen** (mit **Schnellzugriff Gruppen**: Farbe und Helligkeit per `engine.override.*` mit Vorrang vor Szenen), **Ablauf** (Cue-Liste über `cue.*`: Jetzt/Als Nächstes groß, Notizen, Weiter/Zurück/Sprung, Bild ↑/↓ für Präsentations-Fernbedienungen) und **Live** (Hinweise: Blackout, Master, dunkler Ausgang, Adresskonflikte; was läuft mit Stopp; Lampenliste mit Farbe/Helligkeit, Filter nach Gruppe). Abnahmetest „Unsere Kirche“ im Browser grün (`lightdeck/tests/web_live.test.mjs`, 9 Prüfungen). **Offen:** Fader für Lampen/Gruppen und „Stimmung speichern“ (brauchen Kanal- bzw. Szenen-Schreibzugriff, kommen mit 3a), Kanalmonitor, Hinweis „Ausgang nicht verbunden“ (braucht `io.*`, Phase 6), Kiosk-Modus. |
| 4 | **teilweise.** Bereich **Raum**: Raum-Editor, Kirchen-Baukasten, Möbel, Lampenpositionen/Zielpunkte aus dem DMX Simulator, gespeichert im Projekt (`<LightDeck>`). **Offen:** Übertragen in die QLC+-MonitorProperties (Abbildung Meter→mm ab Rasterecke, Achsen und Drehungen müssten an einer QLC+-Oberfläche geprüft werden). |
| 3b | **teilweise.** Abläufe/Lauflichter: `chaser.create`, `chaser.steps.set`, Oberfläche im Bereich „Ablauf“ (anlegen, Schritte mit Notizen/Zeiten bearbeiten) und in **Einrichten › Abläufe / Sequenzen** (gemeinsamer Schritt-Editor, dazu Wiederholen `runOrder` loop/single/pingpong/random und Richtung `direction` über `chaser.steps.set`, in `cue.get`). Effekte (`efx.*`, Einrichten › Bewegungen), Kollektionen (`collection.*`), RGB-Matrix (`matrix.*`, Einrichten › RGB-Muster), Szenen-Generator. **Offen:** Sequenzen, Shows (Zeitleiste). |
| 5 | **teilweise.** Projektordner `~/.qlcplus/lightdeck-projects`, Speichern unter Namen mit Versionen (20 je Projekt), Öffnen (auch alte Fassung), Neu, Start-Projekt (`autostart.qxw`), Import von Simulator-Shows, Export als `.qxw` über die API. Oberfläche: ☰ › Projekte. `.qxw` herunterladen/hochladen, Hinweis „ungespeichert“, Patchliste als CSV. Autospeichern (Standard alle 5 Minuten, ☰ › Projekte, `project.autosave.set`; nur benannte Projekte, aktualisiert auch das Start-Projekt, Versionen höchstens stündlich). Druckansicht (☰ › Drucken / PDF, Einrichten › Geräte): Patchliste je Universe, Gruppen, Abläufe mit Notizen und Zeiten, Funktionen, Paletten – über den Druckdialog auch als PDF. |
| 6 | **teilweise.** Ein-/Ausgänge (`io.*`, Einrichten › Ein-/Ausgänge, Hinweis „kein Ausgang“ im Live-Bereich), Zugang & PINs, Gastzugang, Konten anlegen/löschen, eigenes Passwort (☰). QR-Code zum Öffnen auf Handys/Tablets (☰ › „Auf Handy/Tablet öffnen“, Adressen über `system.network`, auch für Kiosk-Links). Protokoll für Admins (`system.log`: Änderungen mit Namen, Anmeldungen, Fehlversuche; Datei `~/.qlcplus/lightdeck-log.jsonl`) und Neustart (`system.restart`, Ende mit Code 75 – systemd/Docker starten neu). Unter Windows zusätzlich „LightDeck beenden“ (`system.quit`, nur Admin, wahlweise Licht vorher aus; `system.capabilities.canQuit`, sonst `unsupported`). mDNS: Avahi-Dienstdatei im Paket (`_http._tcp`, Pfad `/app/`), `<name>.local` als Adresse im QR-Dialog. **Sicherung des Geräts** (☰ › Projekte, `system.backup`/`system.restore`: alle Projekte, Start-Projekt, eigene Gerätedefinitionen, Einstellungen als JSON; ohne Zugänge; Einspielen wahlweise mit Überschreiben, alter Stand bleibt als Version). **Offen:** Netzwerk/WLAN einrichten (bewusst zurückgestellt: braucht Root-Rechte am Pi). |
| 7 | **teilweise.** **Hilfe in der App** (☰ › Hilfe: Anleitungen aus `web/hilfe/*.md`, eigener kleiner Markdown-Anzeiger). Assistent **Erste Schritte** (☰ und Karte in Einrichten: Ausgang, Lampen, Gruppen, Raum, Szenen, Speichern/Start-Projekt, Bediener-PIN – Stand wird erkannt, „Los“ springt hin). Kiosk-Modus (`/app/?kiosk=<Layout>`), Paletten, RGB-Matrix-Editor, eigene Gerätedefinitionen im Browser (Einrichten › Geräte › „Eigenes Gerät anlegen“: Kanäle mit Funktion, Namen, Köpfen, Vorlagen; erzeugt eine `.qxf` in der Benutzerbibliothek). Zeitpläne (Einrichten › Zeitpläne; im Projekt unter `schedules`, ausgeführt vom Server alle 15 s: Funktion starten/stoppen, Ablauf weiter, alles aus, Blackout; Wochentage, Uhrzeit des Geräts über `system.time`, höchstens 2 Minuten verspätet, einmal pro Tag, im Protokoll). HTTPS-Anleitung (`lightdeck/web/hilfe/HTTPS.md`: Caddy mit `tls internal` davor). |
| 8 | **teilweise.** **Windows-Installer** (x64, NSIS, ohne Adminrechte; CI-Workflow `lightdeck-windows.yml` baut mit MSYS2/Qt 6 wie Upstream, installiert still und testet die API ohne Fenster; Startmenü: im Hintergrund mit Browser, mit QLC+-Fenster, beenden, optional beim Anmelden). Pakete arm64/amd64 aus der CI (Test ohne Bildschirm über das Startskript, Speicher nach den Tests ca. 120 MB), `lightdeck-console-headless`, Dienst `lightdeck-console@<benutzer>`, Docker-Image (`lightdeck/docker/`, eigener Test-Workflow), Anleitung `lightdeck/web/hilfe/ANLEITUNG.md` (in der App unter ☰ › Hilfe). **Offen:** Paketquelle (apt), Test auf eurem Pi. |

**Abgleich mit den Leitlinien (5.1), Stand 2026-12-06:**
- erfüllt: echter Zustand über Ereignisse, Blackout/Alles aus immer sichtbar, Rückfrage beim Import, kein Build-Schritt, Rollen in der Oberfläche,
  Handy mit Tabs unten (mind. 48 px).
- offen: **Übersetzbarkeit** (Texte stehen noch fest im Code; vor einem Upstream-Angebot Pflicht), **Seitenleiste** für Tablet/PC (lohnt ab mehr
  Bereichen, Phase 3), **Rückgängig** (mit Tardis in 3a), Barrierefreiheit prüfen (ARIA, Tastatur).

---

### 10.2 Phase 9: die QLC+-Oberfläche vollständig ersetzen (Auftrag vom 2026-12-08)

Ziel des Users: Die Weboberfläche soll das Windows-/Desktop-Programm in **jedem Bereich** ersetzen, aber einfacher bedienbar sein.
Abgleich mit der QLC+-5-Oberfläche (Bilder des Users: Geräte & Funktionen, Virtuelle Konsole, Eingänge/Ausgänge):

| QLC+-Bereich | Was QLC+ kann | Stand LightDeck | Reihenfolge |
|---|---|---|---|
| Virtuelle Konsole | Knopf, Knopfmatrix, Schieberegler(-Matrix), Drehknopf, Rahmen, Seiten | Layouts mit Knöpfen, Fadern, Überschriften, Seiten | erledigt |
| | **Solo-Rahmen** (nur eine Funktion gleichzeitig) | erledigt (Layout-Element) | 1 |
| | **XY-Feld** (Pan/Tilt von Moving Heads) | erledigt (Layout-Element) | 1 |
| | **Animation** (RGB-Matrix: Muster, Farben, Helligkeit live) | erledigt (Layout-Element) | 1 |
| | **Cue-Liste** im Pult | erledigt (Layout-Element) | 1 |
| | **Uhr** (Uhrzeit, Stoppuhr, Countdown) | erledigt (Layout-Element) | 1 |
| | Geschwindigkeit/Tap-Tempo (BPM) | erledigt (Layout-Element „Tempo“) | 2 |
| | Audio-Trigger (Licht nach Musik) | erledigt (Audio & Video › Licht nach Musik: Bänder, Schwellen, Helligkeit, Pegelanzeige – braucht Toneingang am Gerät) | 4 |
| | externe Eingänge (MIDI/Taster) auf Widgets | erledigt (Ein-/Ausgänge › Tasten & Regler: lernen, Taste/Halten/Regler, Ablauf, Master, Blackout – wirkt ohne Browser) | 3 |
| Geräte & Funktionen | Szene, Chaser, EFX, Sammlung, RGB-Matrix, Paletten, Gruppen | erledigt | – |
| | **Sequenz** (Ablauf mit eigenen Werten je Schritt) | erledigt (Ablauf › „＋ Sequenz“, Licht je Schritt „📷 übernehmen“) | 2 |
| | **Ordner** für Funktionen | erledigt (Alle Funktionen: Ordner setzen, filtern) | 2 |
| | Show (Zeitleiste) | erledigt (Einrichten › Shows: Spuren, Balken ziehen, abspielen) | 3 |
| | Skript | erledigt (Einrichten › Skripte: Befehle per Knopf, Syntaxprüfung ohne Ausführen; systemCommand gesperrt) | 3 |
| | Audio, Video | erledigt (Einrichten › Audio & Video: hochladen bis 50 MB, wird Funktion, abspielen auf dem Gerät) | 4 |
| | DMX-Ansicht (Kanalwerte je Gerät live) | erledigt (Live › Lampen › „Kanäle“) | 2 |
| | 2D/3D-Ansicht | Bereich „Raum“ (Bühne 3D) | erledigt |
| Einfaches Mischpult | alle Kanäle eines Universums als Fader | erledigt (Einrichten › Mischpult: 16–512 je Seite, Ausgabe von QLC+, als Szene speichern) | 2 |
| Eingänge/Ausgänge | Ausgang je Universe, **Art-Net/sACN-Einstellungen**, Eingangsprofile, Feedback, Durchleitung | erledigt (Profile mit Tasten-Namen, LED-Rückmeldung, „durchleiten“) | 2 |
| Zugang | (QLC+: optional Web-Passwort) | offen als Standard, Rollen, PINs, Konten | erledigt |
| Geräte-Eigenschaften | Kanäle: Überblenden, HTP/LTP erzwingen, Kennlinien (Modifier) | erledigt (Geräte › ⚙) | – |
| Gruppen | Raster/Anordnung der Köpfe (für RGB-Matrix) | erledigt (Gruppen › Anordnung, Schlangenlinie) | – |
| Eigenschaften VC | Grand-Master-Art (Helligkeit/alle Kanäle, verringern/begrenzen) | erledigt (Ein-/Ausgänge › Master) | – |
| Audio | Tonausgang/-eingang wählen | erledigt (Audio & Video) | – |

Umsetzung jeweils mit API-v2-Methoden (Grundsatz 4.1: alles über QLC+), Browser-Test und Handy-Prüfung.

**Bewusst nicht übernommen** (lohnt im Browser nicht oder gibt es anders):
- Editor für Eingangsprofile und Kennlinien – mitgelieferte Profile/Kennlinien sind wählbar; eigene entstehen selten.
- Globale BPM mit Funktionen im Takt-Modus („Beats“) – das Element „Tempo“ deckt das im Alltag ab, ohne die Zeiten in allen Editoren
  zwischen Millisekunden und Schlägen umzustellen.
- RGB-Muster aus Bilddateien/Animationen (Algorithmus „Image“) – bräuchte Bild-Hochladen; Text- und Skript-Muster gehen.
- Einfaches Mischpult mit eigener Cue-Liste – gesetzte Werte lassen sich als Szene speichern, Sequenzen übernehmen das Licht je Schritt.
- Mehrseitige Rahmen der Virtuellen Konsole – Layouts haben Seiten.

### 10.3 Phase 10: Lücken zu QLC+ (Auftrag vom 2026-12-14)

Abgleich mit dem Original (Recherche 14.12.), vom User ausgewählt. Reihenfolge in Paketen, jedes getestet einzeln nach develop:

| Paket | Punkt | Stand |
|---|---|---|
| A | „Alles aus“: kürzere Haltezeit, weich ausblenden (Zeit einstellbar) | erledigt |
| A | Startfunktion (startet beim Laden des Projekts) | erledigt |
| A | Seite/Layout per Taste/MIDI, weitere Eingangs-Aktionen | erledigt |
| A | Tempo-Element mit mehr Faktoren | erledigt |
| A | Regenbogen fließend | erledigt |
| A | „Wo wird diese Funktion benutzt?“ | erledigt |
| B | Fader auf beliebige Kanäle + Kanalgruppen | erledigt (Einrichten › Gruppen › Kanalgruppen, Fader-Art „Kanäle“) |
| B | Werte zwischen Lampen kopieren (Szenen) | erledigt |
| B | Szenen automatisch aus Programmen/Farb-/Goborädern | erledigt |
| B | Mischmodi der RGB-Muster | erledigt |
| B | Programme (Capabilities) im Gerätetyp pflegen | erledigt |
| B | Abmessungen/Abstrahlwinkel im Gerätetyp → 3D | erledigt |
| C | Projekt zusammenführen (Funktionen/Lampen aus anderer Datei) | erledigt |
| C | Eigene 3D-Modelle im Raum | erledigt (.obj, max. 5000 Dreiecke) |
| C | Menü aufräumen (erst Vorschlag mit Bild) | erledigt |
| C | Sprachen Niederländisch, Französisch, Spanisch, Polnisch | erledigt |

## 11. Tests

- **C++:** QLC+-Unit-Tests müssen grün bleiben, neue Tests für API v2.
- **API-Tests (Node/WebSocket):** gegen den gebauten Fork headless (offscreen), inklusive Rechten, Ereignissen, Speichern und Neuladen.
- **Weboberfläche:** Chromium/puppeteer-Abläufe (wie im Simulator): Bedienen, Raum-Editor, Einrichten, Rollen; Handy- und Tablet-Größen.
- **Rückwärtskompatibilität:** Die alte API v1 und die alte Web-VC funktionieren unverändert (vorhandene Tests aus dem Simulator).
- **Release-Erreichbarkeit:** Jede Funktion ist im installierten Paket erreichbar, nicht nur im Entwicklungsmodus.

---

## 12. Risiken und offene Fragen

- **Pflegeaufwand des Forks:** Gegenmittel sind kleine, gebündelte C++-Änderungen, regelmäßiges Mergen und Upstream-PRs.
- **Qt-Version auf dem Pi:** Raspberry Pi OS Bookworm hat Qt 6.4. QLC+ 5 baut damit (Debian-12-Pakete existieren). In Phase 0 prüfen.
- **Leistung auf dem Pi:**
  - Universe-Ereignisse nur bei Änderung und gedrosselt.
  - 3D rechnet der Browser, nicht der Pi.
  - Mehrere gleichzeitige Clients in Phase 2 messen.
- **Eigener `<LightDeck>`-Abschnitt in der `.qxw`:** Geprüft: Das Original verwirft ihn beim Speichern, der Fork schreibt ihn per Hook (4.1). Das Risiko bleibt,
  dass jemand mit Original-QLC+ speichert (Doku, JSON-Sicherung).
- **Qt 6.4 (Bookworm):** Der Code hat nur Weichen für Qt 6.9. Dass QLC+ 5 mit 6.4 baut, ist noch nicht bestätigt. Der Paket-Lauf in Phase 0 klärt das.
  Notfalls auf Raspberry Pi OS Trixie (neueres Qt) ausweichen.
- **Upstream-Annahme:** offen. Der Fork funktioniert auch ohne Übernahme.

---

## 13. Entscheidungen

| Datum | Frage | Entscheidung |
|---|---|---|
| 2026-12-06 | Name | „LightDeck Console“, Repo `plexilp/LightDeckConsole`, als Fork von QLC+ gekennzeichnet (kein „QLC+“ im Namen) |
| 2026-12-06 | Plattform | Raspberry Pi **64-Bit, ohne Bildschirm** (headless); zusätzlich Linux-Rechner |
| 2026-12-06 | DMX Simulator | wird in den Fork integriert |
| 2026-12-06 | Pull Request an QLC+ | **vorerst nicht**, erst später vielleicht. Bis dahin PR-fähig bauen |
| 2026-12-06 | Gastzugang (nur ansehen) | **standardmäßig an** (abschaltbar) |
| 2026-12-06 | Reihenfolge nach Phase 2 | **erst Einrichten (3), dann Raum & Bühne (4)**: Ohne Geräte und Szenen gibt es im Raum nichts zu platzieren, das Raumbild läuft in Phase 2 schon mit vorhandenen Positionen, und Einrichten ist der größere Gewinn gegenüber der heutigen QLC+-Weboberfläche |

---

## 14. Prüfung des Konzepts (2026-12-06)

Ein unabhängiger Prüfer (Sub-Agent) hat das Konzept gegen den QLC+-Quellcode gelesen. Die Ergebnisse sind oben eingearbeitet. Kurzfassung:

| Befund | Folge im Konzept |
|---|---|
| `<LightDeck>`-Abschnitt wird von QLC+ beim Speichern verworfen (app.cpp `loadXML/saveXML`) | Hook im Fork, Doku zum Verlust bei Original-QLC+ (4.1) |
| Szene „als XML-Schnipsel neu laden“ mischt nur, Löschen + Neuanlegen zerstört Verweise, `Doc::deleteFunction` stoppt nicht | Bearbeiten über Manager-Wege mit `copyFrom` (4.1, 6) |
| Undo/Redo gibt es schon (Tardis, inkl. Positionen) | API v2 nutzt Tardis (4.1) |
| Blackout-Zustand, `universeWritten`, `GM_VALUE`, Autosave existieren bereits | 1.2/4.1/6 korrigiert: kaum Engine-Änderungen |
| Rollen nicht machbar ohne Umbau der Anmeldung, v1 umgeht Rollen, ohne Admin ist jeder Admin | Anmeldung neu, v1 mit Rollenprüfung, Origin-Prüfung, PIN-Limit (4.3) |
| Kein echter Server-Modus, OpenGL-RHI erzwungen, auf Pi ungetestet | Umgebung festgelegt, Abnahme auf eurem Pi, Mindestmodell (8) |
| Speichern über ein Signal nach dem Muster `storeAutostartProject` | 4.1, 6 |
| MonitorProperties bilden den Raum nur teilweise ab | Abbildungstabelle, „näherungsweise in QLC+ sichtbar“ (4.1, Phase 4) |
| Threads (MasterTimer), langsame Clients, `nmcli` blockiert | Hauptthread, gedrosselte Ereignisse, asynchrones nmcli, sudoers (4.1, 8) |
| Mehrere Browser ohne Konfliktschutz | Revisionen je Objekt, Fehler „Konflikt“ (4.1) |
| Migration bestehender Simulator-Shows fehlte | Import + Abnahmetest „Unsere Kirche“ in Phase 2 |
| Phase 3 zu groß, Cue-Liste falsch einsortiert, keine Aufwände | 3a/3b, Cue-Liste in Phase 2, grobe Aufwände (10) |
| Upstream-CI läuft bei jedem Push, Paketnamen `qlcplus5`, Logo, MIT-Code aus dem Simulator | CI abschalten, `lightdeck-console`-Paket, eigenes Logo, Lizenzhinweis (3, 8) |
| Paket-Workflow scheitert (cmake fehlt, Changelog fehlerhaft) | in Phase 0 reparieren (8) |
| Start-Projekt doppelt (`--openlast` vs. `autostart.qxw`) | `autostart.qxw` festgelegt (4.1) |

Noch unbestätigt, also in Phase 0/1 zu messen:
- Speicherbedarf und CPU auf dem Pi (offen, Anleitung `lightdeck/docs/PI-TEST.md`),
- ob `QT_QUICK_BACKEND=software` trotz erzwungenem OpenGL-RHI greift (**geklärt:** headless in der CI auf arm64 und amd64 mit Debian 12 läuft),
- ob Browser die Anmeldedaten beim WebSocket-Upgrade mitschicken (**umgangen:** Anmeldung per Cookie, das Browser beim WebSocket mitsenden),
- ob der Build mit Qt 6.4 klappt (**geklärt:** baut mit Debian 12 / Qt 6.4, Pakete und Unit-Tests grün).
