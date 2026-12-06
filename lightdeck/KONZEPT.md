# LightDeck Console – Konzept

> **LightDeck Console** ist ein **Fork von QLC+** (Q Light Controller Plus, https://github.com/mcallegari/qlcplus, Apache-2.0).
> Es ist **kein offizielles QLC+-Projekt** und steht in keiner Verbindung zu dessen Autoren.
> Ziel: QLC+ 5 bekommt eine **deutlich erweiterte Web-Schnittstelle (API v2)** und eine **neue, einsteigerfreundliche Weboberfläche**.
> Damit lässt sich alles im Browser bedienen, einrichten und live verfolgen: von jedem Handy, Tablet oder PC im WLAN, ohne App und ohne
> Zusatzserver. Der **DMX Simulator** (3D-Bühne/Raum, Planung ohne Hardware) wird Teil davon. Die schnittstellennahen Änderungen
> werden so gebaut, dass sie sich **später** als Pull Requests an QLC+ anbieten lassen. Ein PR ist vorerst nicht geplant (Abschnitt 9).
>
> Stand: 2026-12-06 (2) · Basis: QLC+ 5 (`master` von mcallegari/qlcplus, zuletzt 5.3.1) · Zielplattform: **Raspberry Pi 64-Bit ohne Bildschirm** und Linux-Rechner ·
> Status: **Entscheidungen getroffen (Abschnitt 13), Phase 0 läuft**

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
- **Zustände fehlen:** Blackout und Grand Master sind nicht abfragbar. Der Blackout-Button der VC zeigt in QLC+ 5 den gesendeten Wert, nicht den echten Zustand.
- **Kanalwerte nur per Abfrage:** keine Meldung bei Änderung.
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
- **Die Engine ist die Wahrheit:**
  - Änderungen gehen über API v2 direkt in das laufende Projekt (`Doc`), ohne Neuladen.
  - Alle verbundenen Browser bekommen ein Ereignis und sind sofort auf demselben Stand.
- **Speichern wie in QLC+:** `project.save` schreibt die `.qxw`. Autosave und Versionen kommen hinzu (5.6).
- **Raum und Positionen im Projekt:** Lampenpositionen, Drehung und Raum/Objekte werden in den **MonitorProperties** von QLC+ 5
  abgelegt (3D-Position, Rotation, Generic Items/Meshes, Bühnentyp). Was dort nicht hineinpasst (z. B. Satteldach-Parameter,
  Layouts der Bedienoberfläche), steht in einem eigenen, versionierten Abschnitt im Projekt (`<LightDeck>` unter `<Workspace>`).
  QLC+ ohne Fork überspringt diesen Abschnitt beim Laden. Ob er beim Speichern erhalten bleibt, wird in Phase 1 geprüft.
- **Rechnen im Browser, Wahrheit im Server:** Die Lichtberechnung für die Vorschau (Farbe, Kegel, Pan/Tilt) läuft im Browser
  (vorhandener Code). Echte Ausgangswerte kommen als Ereignisstrom vom Server.

### 4.2 API v2 – Entwurf

**Transport:**
- WebSocket `ws(s)://<host>:9999/api/v2`, Nachrichten als JSON.
- Anfrage: `{ "id": 17, "method": "function.list", "params": {…} }`
- Antwort: `{ "id": 17, "result": … }` oder `{ "id": 17, "error": { "code": …, "message": … } }`
- Ereignis: `{ "event": "function.state", "data": {…} }`
- Abo: `subscribe { topics: ["universe.1", "functions", "project"] }`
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
| `universe` | `list`, `values` (Momentaufnahme), Abo auf Änderungen (nur geänderte Kanäle, max. ~30/s) | `universe.values` |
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

- Anmeldung mit Benutzername/Passwort oder **PIN je Rolle**. Ein QR-Code an der Wand („Bedienen“) führt direkt zur Bedienseite mit
  Bediener-PIN.
- Sitzungen per Token (Cookie), abmeldbar.
- **HTTPS** optional: Zertifikat einspielen oder ein Reverse-Proxy (Caddy) davor. Die Sprachsteuerung im Browser braucht
  HTTPS oder `localhost`. Dafür wird eine Anleitung mitgeliefert, Option in Phase 7.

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
2. **Engine:**
   - Signale bzw. Ereignisse, wo sie fehlen (Blackout/Grand-Master-Zustand, Universe-Änderungen gebündelt).
   - Hilfsfunktionen zum Serialisieren einzelner Objekte als XML/JSON. Die vorhandenen `saveXML/loadXML` der Klassen werden wiederverwendet: Eine
     Szene wird als XML-Schnipsel geändert und neu geladen. Das ist kein neues Datenmodell.
3. **Projekt speichern über die Schnittstelle:** `Doc` + vorhandene Speicherroutine der Oberfläche (`App::saveWorkspace`).
4. **Kommandozeile:** `--web-app-dir <Ordner>` zum Entwickeln, Fork-Kennung in `--version`.
5. **Tests:** QLC+ hat Unit-Tests (`unittest.sh`). Für API v2 kommen Tests mit einem echten Headless-QLC+ hinzu (wie bisher im Simulator).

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
  - systemd-Dienst `lightdeck-console`: QLC+ headless mit `-w --openlast --no3d` und Qt `offscreen`. Das ist in dieser Umgebung schon so erprobt.
  - mDNS-Name `lightdeck.local`.
  - Bedienung im Browser unter `http://lightdeck.local:9999/app/`.
- **Upstream-Pflege:** `master` folgt mcallegari/qlcplus. Unsere Arbeit liegt auf `develop`. Neue QLC+-Versionen werden nach `develop`
  gemergt. Die C++-Änderungen bleiben klein und sind gebündelt (eigene Dateien statt verstreuter Änderungen).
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

Jede Phase endet mit einem installierbaren Build aus der CI und Tests. Freigabe je Phase.

| Phase | Inhalt | Ergebnis |
|---|---|---|
| **0 Fork einrichten** | Fork, `develop`, README-Hinweis, CI für Linux x86_64 + **arm64-Debian-Paket für Raspberry Pi OS (Bookworm, ohne Bildschirm)** grün, lokaler Build der benötigten Teile, Headless-Test (Qt `offscreen`, `--no3d`) | eigener Build läuft auf dem Pi |
| **1 API v2 Grundlagen** | `/api/v2` (JSON, Anfrage/Antwort, Ereignisse, Abo), `system.info/capabilities`, Rollen auf Basis `-wa`, `function.list/start/stop`, `engine.blackout/grandmaster`, `universe`-Ereignisse, Projekt `export/save`; Prüfung des `<LightDeck>`-Abschnitts | erste Fähigkeiten, die die alte API nicht hat |
| **2 Weboberfläche „Bedienen & Live“** | DMX-Simulator-Oberfläche nach `/app/` übernehmen und auf API v2 umstellen: Layouts, Master, Blackout, Sprachbefehle, Raumbild live, Lampenliste, Diagnose | Bedienen im Browser ohne Node-Server |
| **3 Einrichten I** | API: `fixture.*`, `library.*`, `group.*`, `scene.*`, `function.add/update` (Szene, Chaser, EFX, Kollektion); Oberfläche: Patch, Szenen, Chaser, Effekte, Gruppen, Generator – alles ohne Projekt-Neuladen | Show im Browser bauen, live wirksam |
| **4 Raum & Bühne** | Raum-Editor und Lampenpositionen über `monitor.*` in den QLC+-MonitorProperties, Abgleich mit dem 3D-Viewer von QLC+ 5 | Raum im Projekt, auch in QLC+ sichtbar |
| **5 Projekt & Export** | Öffnen/Speichern/Versionen/Autosave, Import (qxw, Simulator-JSON), Export (qxw, CSV, PDF, Bild) | Daten sicher rein und raus |
| **6 Ein-/Ausgänge & System** | `io.*`, Benutzer/Rollen/PIN/QR, Netzwerk, Start-Projekt, Protokoll, mDNS | Pi komplett im Browser verwalten |
| **7 Komfort** | Ablauf/Cue-Liste, Kiosk-Modus, Paletten, RGB-Matrix-Editor, eigene Gerätedefinitionen im Browser, HTTPS-Anleitung, Zeitpläne | |
| **8 Pakete & Betrieb** | `.deb` für Pi/Debian, systemd-Dienst, Paketquelle, Docker-Image, Anleitung für eure Kirche | Installation per `apt` |
| **später, optional: Upstream** | erst nach ausdrücklicher Entscheidung: Anfrage beim Maintainer, dann PRs gemäß Abschnitt 9 | |

---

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
- **Eigener `<LightDeck>`-Abschnitt in der `.qxw`:** Prüfen, ob QLC+ ihn beim Speichern verwirft. Falls ja, Layouts in einer Nebendatei neben dem
  Projekt ablegen oder den Abschnitt Upstream vorschlagen.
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
