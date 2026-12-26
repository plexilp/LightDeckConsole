# Konzept: Verträglichkeit mit dem originalen QLC+ und mehrere Ein-/Ausgänge je Universe

Stand 2026-12-23. **Alle Stufen K1–K4 vom User freigegeben (2026-12-23)**, Entscheidungen in Abschnitt 6. Reihenfolge der Umsetzung: K2 → K3 → K4 → K1.

**Kurz gesagt**

- Ein Projekt aus LightDeck Console lässt sich im originalen QLC+ 4.12.6 und 5.3.1 öffnen. Szenen, Abläufe, Shows, Universes und
  Art-Net/sACN-Ausgänge kommen an. **Eigene Gerätetypen fehlen dort aber**, die Lampen werden dann zu „Generic“-Dimmern.
  Außerdem gehen alle LightDeck-Daten verloren (Layouts, Lieder, Raum …), ebenso die Ein-/Ausblendzeiten je Show-Eintrag und der Ausgang „Smart Home“.
- Speichert man das Projekt im originalen QLC+ und öffnet es wieder in LightDeck, **sind diese Dinge endgültig weg**.
- Das originale QLC+ kann je Universe **mehrere Ausgänge**, **einen Eingang**, **eine Rückmeldung (Feedback)** und **Durchleitung**.
  Die Engine von LightDeck kann das genauso, und die API v2 kann mehrere Ausgänge schon setzen. Die Weboberfläche zeigt aber nur den
  ersten Ausgang. Weitere Ausgänge **bleiben beim Speichern erhalten**, sind aber unsichtbar. Das Feedback kann man in LightDeck gar nicht einstellen.

---

## 1. So wurde getestet

**Werkzeuge:** das lokal gebaute LightDeck Console (`lightdeck/dev/run.sh`, Stand `feature/redesign` 82224034c) sowie die originalen
Programme QLC+ 4.12.6 (`~/qlcroot`) und QLC+ 5.3.1 (`~/qlc5root`). Alle liefen ohne Bildschirm (Qt offscreen), jedes mit einem
**leeren eigenen Benutzerordner**. So lagen im Original keine eigenen Gerätetypen herum, genau wie bei jemandem, der die Datei nur zugeschickt bekommt.

**Testprojekt „Kompat-Test“** über API v2 angelegt (Skript außerhalb des Repos, Ablauf wie `lightdeck/tests/web_import.test.mjs`):

| Inhalt | Wie angelegt |
|---|---|
| 15 Lampen „Unsere Kirche“ mit 2 eigenen Gerätetypen aus dem DMX Simulator, 9 Szenen, Ablauf „Lobpreis Farbwechsel“, Raum, Layout „Gottesdienst“ | `sim/demos.js` → `buildImport` → `library.definition.store` + `project.import` |
| 2 × Thomann Bi-Color PAR (`lightdeck/geraete/…qxf`), danach Gerätetyp **umbenannt** in „Gemeinde / Kanzel PAR warm-kalt“ | `fixture.add`, `library.definition.rename` |
| Kanalgruppe „Altar-Dimmer“ | `chgroup.create` |
| Lied „Großer Gott“ (Ablauf `Lied: …` + `songs` im Abschnitt `<LightDeck>`) | `chaser.create`, `project.extra.set` |
| Show „Krippenspiel“ mit 3 Einträgen, **FadeIn/FadeOut je Eintrag** (2000/1500, 500/–, –/3000) | `show.create`, `show.set` |
| Universe 1: Art-Net (IP 192.168.1.255, Art-Net-Universe 3, Partial) **und zweiter Ausgang Loopback** | `io.output.set` (zweimal, `index: 1`), `io.output.params.set` |
| Universe 2 „Empore“: sACN/E1.31 Unicast 192.168.1.50, Universe 7, Priorität 120, **Durchleitung an** | `io.output.set`, `io.output.params.set`, `io.universe.passthrough.set` |
| Universe 3 „Smart Home“: Ausgang **Smart Home** + 2 Smart-Home-Lampen (wie `smarthome.lamps.create`) | `io.output.set`, `fixture.add`, `project.extra.set smarthome` |
| Autosave an, gespeichert als `Kompat-Test.qxw`, Versionen (`.versions/`), Sicherung (`system.backup`), Export mit Gerätetypen (`project.export {definitions:true}`) | |

**Drei Varianten im Original geöffnet** (mit `-o <Datei>`; ausgelesen über API v1 `getFunctionsList`, `getChannelsValues` und die
Seite `/config` sowie über das Debug-Protokoll `-d`):

- **V1:** nur die `.qxw`, wie gespeichert.
- **V2:** Export „mit Gerätetypen“ (`<LightDeckFixtureDefs>` in der Datei).
- **V3:** `.qxw` plus die Gerätedateien **daneben im selben Ordner**, benannt nach der QLC+-Regel `Hersteller-Modell.qxf` (Leerzeichen → `-`), siehe 2.3.

**Rückweg:** Aus dem Original kann man ohne Bildschirm nicht speichern, weder in API v1 noch auf der Weboberfläche. Deshalb wurde die Datei,
die das Original schreiben würde, aus seinem Quellcode nachgebaut (`App::saveXML`, `ShowFunction::saveXML`, `Fixture::saveXML`,
`InputOutputMap::setOutputPatch` im Zweig `qlcplus-original`) und in LightDeck geöffnet. Außerdem wurde ein von Hand gebautes
„Original“-Projekt mit 3 Ausgängen, Eingang, Feedback und Durchleitung in LightDeck geöffnet, gespeichert und über die API umgestellt.

---

## 2. Teil A – Ergebnisse: LightDeck-Projekt im originalen QLC+

### 2.1 Was ankommt

| | QLC+ 4.12.6 | QLC+ 5.3.1 |
|---|---|---|
| Datei lädt | V1: ja, aber erst ein **Fehlerdialog** zu den fehlenden Gerätetypen. Ohne Bildschirm blieb QLC+ 4 daran hängen, die Weboberfläche startete nicht (vermutlich wartete das Programm auf den Dialog). V3: ja, ohne Fehler | ja (V1, V2, V3), Fehlerliste nur im Protokoll |
| Funktionen (Szenen, Abläufe, Lied-Ablauf, Show) | alle 12 | alle 12 |
| Lampen mit eigenem Gerätetyp | V1/V2: **„Generic“-Dimmer** (alle Kanäle Helligkeit, keine Farben). V3: richtiger Typ (Rot/Grün/Blau/Weiß/Amber/UV/Strobe erkannt) | wie 4.12.6 |
| Umbenannter Typ „Gemeinde / Kanzel PAR“ | nur mit V3 | nur mit V3 |
| Smart-Home-Lampen | V3: Typ da, aber **kein Ausgang** | wie 4.12.6 |
| Universes, Namen, Durchleitung | ja | ja |
| Art-Net-/sACN-Einstellungen (IP, Universe, Priorität, Partial) | ja (zusätzlich Warnung „UniverseChannels is not a valid ArtNet output parameter“, harmlos; der Parameter kommt aus QLC+ 5) | ja |
| Zweiter Ausgang (Loopback) am Universe 1 | Engine lädt ihn. Die Oberfläche von QLC+ 4 und die Web-Seite `/config` zeigen nur den ersten | geladen, in der QML-Oberfläche sichtbar, in `/config` nur der erste |
| Ausgang „Smart Home“ | **fehlt** (Plugin gibt es nicht) | **fehlt** |
| Ein-/Ausblendzeit je Show-Eintrag (`FadeIn`/`FadeOut`) | wird **überlesen**, die Show blendet mit den Zeiten der Funktion | wird überlesen |
| Abschnitt `<LightDeck>` (Layouts, Lieder, Raum, Smart-Home-Zuordnung …) | überlesen („Unknown Workspace tag“) | überlesen |
| Abschnitt `<LightDeckFixtureDefs>` (V2) | überlesen, hilft dem Original **nicht** | überlesen |
| Kanalgruppe | ja (ohne LightDeck-Modus `chgroupModes`, der steht in `<LightDeck>`) | ja |
| Virtuelle Konsole | Rahmen lädt (LightDeck nutzt sie kaum) | ja (Warnungen zu unbekannten Rahmen-Tags, harmlos) |

**Autosave und Versionen** (`lightdeck-projects/.versions/<Name>/*.qxw`) sind normale `.qxw`-Dateien. Für sie gilt dasselbe wie für das Projekt.
**Sicherungen** (`lightdeck-sicherungen/*.json`, `system.backup`) sind JSON-Dateien. Darin stecken das Projekt als Text und die Gerätetypen.
Das Original kann sie **nicht** öffnen, man müsste sie erst auspacken.

### 2.2 Rückweg: im Original gespeichert, wieder in LightDeck geöffnet

Das originale QLC+ schreibt beim Speichern nur, was es selbst kennt (`App::saveXML` merkt sich keine unbekannten Abschnitte).
Nachgestellt und in LightDeck geöffnet:

| Was | Ergebnis in LightDeck |
|---|---|
| `<LightDeck>` | **weg**: `project.extra.get` liefert `{}`. Verloren sind Layouts/Seiten, Lieder und ihre Stimmungen, Gottesdienst-Abläufe (Planer), Raum und 3D-Positionen, Smart-Home-Zuordnung, Notfall-Looks, Eingangs-Zuordnungen (`inputs`), Zeitpläne, Klang-Auslöser, Kanalgruppen-Modi, Notizen, Präsentation, „Alles aus“-Zeit, Farbmischung |
| FadeIn/FadeOut der Show-Einträge | **weg** (`fadeIn/fadeOut = null`) |
| Ausgang „Smart Home“ | **weg** (das Original legt für ein fehlendes Plugin keinen Ausgang an und speichert ihn deshalb auch nicht) |
| Lampen, deren Typ im Original fehlte (V1) | als **„Generic / Generic“** gespeichert, also für immer nur Dimmer. Szenenwerte bleiben (Kanalnummern), Farben/Funktionen der Kanäle sind weg |
| Mehrere Ausgänge, Eingang, Feedback, Durchleitung, Art-Net-/sACN-Parameter | bleiben (gleicher Engine-Code) |

Eine **Version von vor dem Speichern** gibt es nur, wenn LightDeck selbst gespeichert hat (`.versions/`). Wenn die Datei extern
überschrieben wurde, merkt LightDeck das heute nicht.

### 2.3 Eine Fundstelle im Original: Gerätetypen neben der Projektdatei

`Fixture::loadXML` (QLC+ 4 und 5): Fehlt ein Gerätetyp, sucht QLC+ eine Datei
**`<Ordner der .qxw>/<Hersteller>-<Modell>.qxf`**, wobei nur Leerzeichen zu `-` werden. Im Test (V3) hat das in **beiden** Versionen
alle eigenen Typen geladen. Grenzen:

- geht nur beim Öffnen **aus einer Datei** (`-o`, „Öffnen“). Über das Web-Hochladen (`/loadProject`) gibt es keinen Projektordner.
- Der Name muss sich als Datei anlegen lassen. `/` im Modellnamen geht nirgends: Das Original-Modell „Bi-Color PAR WW/CW (00131472)“
  wäre `Thomann-Bi-Color-PAR-WW/CW-(00131472).qxf`. `:` geht unter Windows nicht, und die Simulator-Typen heißen z. B.
  „Scheinwerfer: Dimmer + Farbtemperatur 2ch #dd6f27“.
- Zuverlässig für jede Version ist nur, die `.qxf` in den **Benutzerordner für Geräte** zu kopieren.
  Unter Linux ist das `~/.qlcplus/fixtures`, unter Windows `%USERPROFILE%\QLC+\Fixtures` und unter macOS
  `~/Library/Application Support/QLC+/Fixtures`.

### 2.4 Liste der Unverträglichkeiten

| Nr. | Unverträglichkeit | Ursache | Folge | Vorschlag |
|---|---|---|---|---|
| A1 | Eigene/umbenannte Gerätetypen fehlen | Sie liegen nur in der Benutzerbibliothek von LightDeck. `<LightDeckFixtureDefs>` kennt das Original nicht | Lampen werden „Generic“-Dimmer. In QLC+ 4 blockiert erst ein Fehlerdialog. Speichert man im Original, ist der Typ für immer verloren | **Export „für originales QLC+“** als ZIP: `.qxw` + `<Hersteller>-<Modell>.qxf` daneben (wenn der Name als Datei geht) + Ordner `Geräte zum Installieren/` mit allen `.qxf` und einer kurzen Anleitung (Pfad je System). Bei Namen mit `/ \ : * ? " < > \|` vorher Hinweis und Angebot, den Typ umzubenennen (`library.definition.rename` gibt es schon) |
| A2 | `<LightDeck>`-Daten gehen beim Speichern im Original verloren | Das Original speichert keine unbekannten Abschnitte | Layouts, Lieder, Raum … weg | (a) **Begleitdatei** `<Projekt>.lightdeck.json` neben der `.qxw` mitschreiben (Inhalt wie `<LightDeck>` plus Prüfsumme/Liste der Funktions- und Lampen-IDs). Öffnet LightDeck eine `.qxw` ohne `<LightDeck>` und es gibt eine passende Begleitdatei, fragt es „Daten aus der Begleitdatei übernehmen?“. QLC+ behält IDs von Lampen und Funktionen, deshalb passen die Verweise meist noch. (b) Zusätzlich die letzte Version (`.versions/`) anbieten. (c) Verworfen: Daten in einer QLC+-Skriptfunktion „verstecken“ (würde mitgespeichert, ist aber für Nutzer sichtbar, kann von QLC+ ausgeführt/verändert werden und ist zu groß) |
| A3 | FadeIn/FadeOut je Show-Eintrag | Eigene Erweiterung der Engine (`ShowFunction`), das Original überliest die Attribute | Show blendet im Original anders, nach Speichern im Original sind die Zeiten weg | Beim Export „für originales QLC+“ wahlweise **einrechnen**: für Einträge mit eigener Zeit eine Kopie der Funktion „<Name> (Show 2 s/1,5 s)“ mit diesen Zeiten anlegen und im Export eintragen. Sonst nur Warnung. Dauerhaft: Upstream-Kandidat (A7) |
| A4 | Ausgang „Smart Home“ | Eigenes Plugin, gibt es im Original nicht | Universe ohne Ausgang, nach Speichern im Original auch in LightDeck weg | Warnung im Export. Smart-Home-Universe wird nach dem Öffnen in LightDeck **automatisch wiederhergestellt**, wenn `<LightDeck>.smarthome.lamps` (oder die Begleitdatei) noch da ist |
| A5 | Externe Änderung wird nicht erkannt | LightDeck kann am `Creator` nicht sehen, wer zuletzt gespeichert hat (beide schreiben „Q Light Controller Plus“) | Datenverlust fällt erst später auf | Beim Öffnen: fehlt `<LightDeck>`, gibt es aber eine Version/Begleitdatei mit `<LightDeck>`, dann Hinweis „Diese Datei wurde zuletzt mit einem anderen Programm gespeichert …“ mit Knopf „wiederherstellen“ |
| A6 | Sicherungen (`.json`) | Eigenes Format | Original kann sie nicht öffnen | In „Sicherung herunterladen“ zusätzlich „Projekt für QLC+ (ZIP)“ anbieten (= A1-Export) |
| A7 | Ein-/Ausblendzeit je Show-Eintrag nur in LightDeck | Engine-Erweiterung | wie A3 | **Upstream-Kandidat** (Funktion, kein Fehler): Attribute `FadeIn`/`FadeOut` in `ShowFunction` + Übergabe im `ShowRunner`. Erst nach Entscheidung des Users |
| A8 | QLC+ 4 hängt ohne Bildschirm beim Öffnen per `-o`, wenn Gerätetypen fehlen | Modaler Fehlerdialog vor dem Start der Weboberfläche | Pi/Kiosk mit QLC+ 4 startet scheinbar nicht | Durch A1 vermieden. Als Beobachtung in `UPSTREAM-KANDIDATEN.md` (Nr. 27) |
| A9 | Datei-Rückfall `<Hersteller>-<Modell>.qxf` versagt bei `/` (überall) und `:` (Windows) | Name wird nur von Leerzeichen bereinigt | Eigener Typ trotz beigelegter Datei nicht gefunden | A1 prüft die Namen. Upstream-Kandidat Nr. 28 (Namen bereinigen oder alle `.qxf` im Projektordner einlesen) |
| A10 | „Vorrat“ (Lampen, die gerade nicht hängen; Einrichten › Geräte › DMX-Plan) | QLC+ braucht für jede Lampe eine Adresse. LightDeck legt geparkte Lampen deshalb in ein eigenes Universe **„Vorrat“ ohne Ausgang** (`lightdeck/server/ldcapi_pool.cpp`). Erkannt wird es an `<LightDeck>` `pool: { universe: n }`; fehlt die Kennung (nach Speichern im Original), gilt ein Universe namens „Vorrat“ ohne Ausgang als Vorrat | Im Original ist es **einfach ein weiteres Universe** mit Lampen ohne Ausgang: nichts geht verloren (Szenenwerte, Gruppen, Namen bleiben), die Lampen leuchten dort nur nirgends. Hängt man im Original einen Ausgang an und benennt es um, ist es für LightDeck wieder ein normales Universe | Kein Handlungsbedarf. Ein Original-Nutzer sieht ein Universe „Vorrat“ – der Name erklärt es |

**Was ausdrücklich verträglich ist** (kein Handlungsbedarf): Szenen, Abläufe, Sequenzen, Shows (ohne Eintrags-Blenden), Lampen aus der
Bibliothek, Gruppen, Kanalgruppen, Paletten, Universes mit Namen, mehrere Ausgänge, Eingang/Profil, Feedback, Durchleitung,
Art-Net-/sACN-Einstellungen, Funktionsordner (`Path`).

---

## 3. Teil B – Ein- und Ausgänge je Universe, Ton ein/aus

### 3.1 Was das originale QLC+ wirklich kann (aus dem Code)

**Engine** (`engine/src/universe.*`, `inputoutputmap.*`, gleich in QLC+ 4.12.6 und 5. Die Symbole `Universe::outputPatchesCount` und
`setOutputPatch(…, int index)` sind in der 4.12.6-Bibliothek vorhanden):

- **Ausgänge: 0 bis n je Universe** (`QList<OutputPatch*> m_outputPatchList`). Jeder Ausgang hat eigenes Plugin, eigene Leitung (Line)
  und eigene Parameter (`PluginParameters`). `Universe::dumpOutput()` schickt **dieselben Daten an alle Ausgänge** in einem Durchlauf.
  Genau das braucht der Fall „Art-Net zum Visualizer **und** USB-DMX zu den Lampen“.
- **Eingang: höchstens einer** (`InputPatch *m_inputPatch`) mit Eingangsprofil.
- **Rückmeldung (Feedback): höchstens eine** (`m_fbPatch`), ein Ausgang, der Werte an das Eingabegerät zurückschickt (Motorfader, LEDs).
- **Durchleitung (Passthrough)**: Eingangswerte gehen unverändert in die Ausgabe.
- Je Ausgang zur Laufzeit **Pause** und **Blackout** (`OutputPatch::paused/blackout`). Beides wird **nicht** im Projekt gespeichert.
- Einschränkung: Gleiches Plugin und gleiche Leitung zweimal im selben Universe ergibt keinen zweiten Sender. Das Plugin hat je
  Universe und Leitung nur einen Eintrag. Zwei Art-Net-Ziele am selben Netzwerkanschluss gehen also nicht als zwei Ausgänge, sondern über Broadcast.

**Projektformat** (`Universe::saveXML/loadXML`):

```xml
<Universe Name="Bühne" ID="0" Passthrough="True">
  <Input Plugin="MIDI" Name="…" UID="" Line="1" Profile="Behringer BCF2000"/>
  <Output Plugin="ArtNet" Name="192.168.1.10" UID="" Line="0">
    <PluginParameters outputIP="192.168.1.255" outputUni="3"/>
  </Output>
  <Output Plugin="DMX USB" Name="…" UID="…" Line="0"/>      <!-- zweiter Ausgang: einfach ein weiteres <Output> -->
  <Feedback Plugin="MIDI" Name="…" UID="" Line="1"/>
</Universe>
```

Die Reihenfolge der `<Output>` ist der Index. Fehlt beim Laden ein Plugin, wird dieser Ausgang ausgelassen, die folgenden rücken auf.

**Oberflächen:**

- **QLC+ 4 (Desktop, `ui/src/inputoutputpatcheditor.cpp`):** je Universe **ein** Ausgang (Index 0), ein Eingang, Feedback, Profil,
  Durchleitung. Weitere Ausgänge aus einer QLC+-5-Datei bleiben in der Engine erhalten, man sieht sie aber nicht.
- **QLC+ 5 (QML, `qmlui/inputoutputmanager.*`, `qml/inputoutput/*`):** **mehrere Ausgänge** je Universe (Ziehen & Ablegen,
  `setOutputPatch(universe, plugin, line, index)`, `removeOutputPatch(universe, index)`), je Ausgang Pause/Blackout-Schalter, ein
  Eingang mit Profil, Feedback ein/aus und Wahl der Feedback-Leitung (`setFeedbackPatch`, `setFeedbackLine`), Durchleitung.
- **Web-Konfiguration von QLC+ (API v1, `/config`, `QLC+IO|OUTPUT|…`):** nur **ein** Ausgang (Index 0), Eingang, Feedback, Profil,
  Durchleitung, Ton-Eingang/-Ausgang.

**Ton** (`engine/audio/src/audiocapture.h`, `audiorenderer.h`, QLC+ 5 `InputOutputManager`):

- Ton-**Eingang** (`audio/input`), Abtastrate (`audio/samplerate`), Kanäle (`audio/channels`), Pegel-Vorschau.
- Ton-**Ausgang** (`audio/output`), Puffer (`audio/outputBufferMs`).
- Gespeichert in den **Programmeinstellungen (QSettings) des Geräts, nicht im Projekt**. Für die Dateiverträglichkeit ist der Ton deshalb kein Thema.

### 3.2 Was LightDeck heute anbietet

**API v2** (`lightdeck/server/ldcapi.cpp`, `dispatchIo`):

| Methode | Kann | Lücke |
|---|---|---|
| `io.get` | alle Ausgänge je Universe (`outputs[]` mit Plugin, Line, Name, Parametern), Eingang mit Profil, Durchleitung, Plugins mit Leitungen | **kein `index`** je Ausgang, **kein Feedback**, keine Pause/Blackout je Ausgang |
| `io.output.set` | `index` 0–15: ersetzen, anhängen (Index ≥ Anzahl) oder mit `plugin: null` löschen | ohne `index` immer Index 0. Doppelte Plugin/Leitung wird nicht abgefangen |
| `io.output.params.set` | Art-Net/sACN-Parameter je `index` | – |
| `io.input.set`, `io.input.profile.set`, `io.universe.passthrough.set` | ja | Feedback wird nie gesetzt |
| `audio.devices`, `audio.device.set {output, input}` | Ton-Ein-/Ausgang wählen | keine Abtastrate/Kanäle/Puffer, keine Pegel-Vorschau |

**Weboberfläche** (`lightdeck/web/js/setup.js`, `loadIo`): Einrichten › DMX & Eingänge zeigt je Universe **ein** Auswahlfeld
„Ausgang“ (`u.outputs[0]`), Netzwerk-⚙ nur für diesen, ein Feld „Eingang“ mit Profil und „durchleiten“. Den Ton-Ausgang wählt man unter
Medien (`media.js`), den Ton-Eingang unter „Licht nach Musik“ (`audiotrigger.js`). Das sind zwei getrennte Stellen.

**Weitere Stellen, die nur Index 0 kennen:**

- `healthWarnings()` (`ldcapi_health.cpp`) prüft nur den ersten Ausgang. Fehlt der USB-Adapter am zweiten Ausgang, gibt es **keine Warnung**.
- `io.dmxusb.set/rescan` trennt und verbindet nur Ausgang 0 neu. Ein USB-DMX-Adapter als **zweiter** Ausgang wird beim Umstellen nicht
  getrennt und nicht wieder verbunden. Je nachdem, was das Plugin dabei tut, ist er danach ohne Ausgang oder hängt an einem neu angelegten Adapter.
- `smartHomeStatus()` (`ldcapi_smarthome.cpp`) findet das Smart-Home-Universe nur, wenn „Smart Home“ der erste Ausgang ist.

### 3.3 Getestet: Projekt aus dem Original mit 3 Ausgängen in LightDeck

Datei: Universe „Bühne“ mit Eingang Loopback 2, Ausgängen **Art-Net + E1.31 + Loopback 3**, Feedback Loopback 2, Durchleitung an.

| Schritt | Ergebnis |
|---|---|
| Öffnen (`project.import`) | `io.get`: `ArtNet:0, E1.31:0, Loopback:2`, Eingang `Loopback:1`, Durchleitung an. Feedback ist da, aber in `io.get` nicht sichtbar |
| Speichern (`project.save`) | 3 × `<Output>`, `<Input>`, `<Feedback>` und alle Parameter in der Datei. **Nichts verloren** |
| Weboberfläche | zeigt nur „Art-Net“. E1.31 und Loopback sind **unsichtbar** |
| Ausgang im Web umstellen (Auswahl → `io.output.set` ohne `index`) | nur Index 0 ersetzt: `Loopback:0, E1.31:0, Loopback:2`. Die anderen bleiben, aber unbemerkt |
| Ausgang im Web auf „– kein –“ | Index 0 gelöscht, **E1.31 rückt nach vorn und erscheint jetzt im Feld „Ausgang“**. Wer „kein Ausgang“ wählt, sieht danach trotzdem einen Ausgang. Das verwirrt |

**Fazit:** Heute gehen **keine Daten verloren**, aber Ausgänge ab dem zweiten und das Feedback sind unsichtbar und lassen sich nicht bedienen.
Wartung, USB-DMX und Smart Home behandeln sie falsch (3.2).

### 3.4 Entwurf

#### API v2 (abwärtsverträglich, alte Aufrufe bleiben gültig)

- `io.get`: je Ausgang zusätzlich `index`, `paused`, `blackout`, `missing` (Leitung gibt es nicht mehr, z. B. Adapter abgesteckt).
  Je Universe zusätzlich `feedback: { plugin, line, name } | null` und `feedbackCandidates` (Leitungen, die Feedback können, wie
  `universeFeedbackSources` in QLC+ 5). Ausgänge **auch dann liefern, wenn sie nicht verbunden sind**, damit der Index immer zur Engine passt.
- `io.output.add { universe, plugin, line }` → hängt an, Antwort mit neuem `index`. Lehnt doppelt Plugin+Leitung im selben Universe ab
  (`conflict`, mit Hinweis „Broadcast verwenden“). Grenze 8 Ausgänge je Universe.
- `io.output.set { universe, index, plugin, line }` wie heute (Index 0 bleibt der Standard).
- `io.output.remove { universe, index }`: ausdrücklich löschen statt `plugin: null`. Das alte `plugin: null` bleibt, die Oberfläche benutzt es nicht mehr.
- `io.output.state.set { universe, index, paused?, blackout? }`: Pause/Blackout je Ausgang, nur zur Laufzeit wie in QLC+. Auf Wunsch
  in `<LightDeck>` merken (Frage 6).
- `io.feedback.set { universe, plugin|null, line }`. `io.input.set` bekommt `feedback: "auto"` (Standard in der Oberfläche): passende
  Leitung desselben Plugins suchen wie `InputOutputManager::setFeedbackPatch`.
- `io.dmxusb.set/rescan`, `healthWarnings`, `smartHomeStatus` auf **alle** Ausgänge umstellen. `io.status` liefert je Ausgang
  `missing`, damit die Warnung „Ausgang fehlt“ auch für den zweiten Ausgang kommt.
- Ereignis `io.changed` wie bisher.

#### Ton

- `audio.devices` liefert zusätzlich `sampleRate`, `channels`, `outputBufferMs` und die Auswahl.
  `audio.device.set` bekommt diese Felder (erlaubte Werte wie in den Einstellungen von QLC+ 5, vor der Umsetzung dort nachsehen).
- `audio.input.preview { on }` + Ereignis `audio.inputLevel` (Pegelanzeige beim Einrichten, wie `enableAudioInputPreview`). Beendet sich nach 60 s ohne Abruf von selbst.
- Gespeichert wie im Original in den Geräte-Einstellungen, nicht im Projekt.

#### Oberfläche (Einrichten › DMX & Eingänge)

Je Universe eine **Karte** statt einer Tabellenzeile:

```
┌ Universe 1 · „Bühne“ ─────────────────────────────── ✎ ─┐
│ Ausgänge                                                   │
│  ● USB-DMX  Enttec Pro (EN123456)        ⏸  ✕             │
│  ● Art-Net  eth0 → 192.168.1.255, Uni 3  ⚙  ⏸  ✕          │
│  ＋ Ausgang hinzufügen                                      │
│ Eingang   [ MIDI: BCF2000 ▾ ]  Profil [ BCF2000 ▾ ]        │
│ Rückmeldung an [ automatisch ▾ ]   ☐ durchleiten           │
└────────────────────────────────────────────────────────────┘
```

- **＋ Ausgang hinzufügen** öffnet eine Auswahl: Plugin → Leitung, bei Art-Net/sACN gleich die Netzwerk-Felder. Bereits benutzte
  Plugin+Leitung ist ausgegraut („schon in diesem Universe“).
- Jede Ausgangszeile: Plugin/Leitung (antippen = ändern), ⚙ Parameter, ⏸ Pause, ✕ Entfernen (mit Rückfrage, wenn es der letzte ist:
  „Dann geht das Licht dieses Universe nirgends hin“). Ein abgesteckter Adapter erscheint rot mit „nicht gefunden“.
- Hinweis unter der Liste, wenn mehrere Ausgänge da sind: „Alle Ausgänge bekommen dieselben Werte.“
- **Handy (hoch):** Karten untereinander, Zeilen umbrechen (Plugin oben, Knöpfe darunter), Knöpfe ≥ 44 px. Die ⚙-Einstellungen
  öffnen als Blatt von unten.
- **Tablet (hoch/quer, iPad):** zwei Spalten mit Karten im Querformat, eine im Hochformat.
- **PC:** Karten in einem Raster (2–3 Spalten). Optional bleibt eine kompakte Tabellenansicht mit aufklappbaren Ausgängen.
- **Ton:** neue Karte „Ton“ in Einrichten › DMX & Eingänge mit Ausgang, Eingang, Abtastrate, Kanälen, Puffer und Pegel-Balken.
  Die Auswahl in Medien und „Licht nach Musik“ bleibt als Kurzweg und zeigt auf dieselben Werte.
- „Erste Schritte“ (Ausgang wählen) bleibt einfach: ein Ausgang. Der Link „weiteren Ausgang hinzufügen“ führt zur Karte.

#### Abbildung auf das QLC+-Format

Es kommt **nichts Neues** in die Datei. Mehrere Ausgänge sind mehrere `<Output>` in Reihenfolge des Index, das Feedback ist `<Feedback>`,
die Durchleitung das Attribut `Passthrough`. Das ist genau das Format von QLC+ 4 und 5, Dateien bleiben in beiden Richtungen verträglich.
QLC+ 4 zeigt weitere Ausgänge nur nicht an, behält sie aber. Einzige Ausnahme sind Pause/Blackout je Ausgang: QLC+ speichert sie nicht.
Falls gewünscht, legt LightDeck sie in `<LightDeck>` ab (Frage 6).

#### Tests

- **API (`lightdeck/tests/api_v2.test.mjs`):** 2 Ausgänge anlegen (Loopback + Art-Net), Parameter je Index, doppelt → `conflict`,
  Index 0 entfernen → Index 1 rückt nach, Export enthält 2 × `<Output>`, Neu-Laden gleich. Feedback setzen/auto/entfernen.
  Warnung „Ausgang fehlt“ für den zweiten Ausgang. Smart Home als zweiter Ausgang wird gefunden. Universe-Werte kommen an beiden Loopback-Ausgängen gleich an.
- **Testdatei** `lightdeck/tests/fixtures/original-2ausgaenge.qxw` (wie in 3.3): öffnen, speichern, Vergleich der `<Universe>`-Abschnitte.
- **Gegen das Original** (wie `real-qlc-test` im DMX Simulator, nur lokal/auf Wunsch in der CI): LightDeck-Datei mit 2 Ausgängen in
  QLC+ 4.12.6 und 5.3.1 öffnen, `/config` und Debug-Protokoll prüfen.
- **Browser** (`lightdeck/dev/mobile-check.mjs`): Karte auf Handy, Tablet (hoch/quer) und PC, ＋/✕ per Touch, Blatt für ⚙.
- **Export für QLC+ (K1):** ZIP prüfen (Dateinamen, alle Typen enthalten), danach V3-Test gegen QLC+ 4.12.6 und 5.3.1 automatisch:
  alle Lampen mit richtigem Typ, keine „Generic“.

---

## 4. Stufen

| Stufe | Inhalt | Aufwand | Risiko |
|---|---|---|---|
| **K1 – Verträglichkeit** | Export „für originales QLC+“ (ZIP mit `.qxw` + `.qxf` daneben + Ordner zum Installieren + Anleitung, Prüfung der Dateinamen mit Umbenennen-Angebot). Warnliste vor dem Export (Smart Home, Show-Blenden, LightDeck-Daten). Wahlweise Show-Blenden einrechnen (A3). Begleitdatei `<Projekt>.lightdeck.json` + Erkennen und Wiederherstellen nach externem Speichern (A2/A5). Smart-Home-Ausgang automatisch wiederherstellen (A4) | mittel: 2–3 Tage, nur `lightdeck/` (Server + Web) | gering. Die Begleitdatei braucht klare Regeln, wann sie gilt (IDs prüfen) |
| **K2 – Mehrere Ausgänge** | `io.get` mit Index/Zustand, `io.output.add/remove/state.set`, Doppelte abfangen, Wartung/USB-DMX/Smart Home für alle Ausgänge, Karten-Oberfläche auf Handy/Tablet/PC, Tests | mittel: 2–3 Tage | mittel. USB-DMX neu verbinden mit mehreren Ausgängen braucht Tests mit echtem Adapter (Pi) |
| **K3 – Eingang, Feedback, Durchleitung** | Feedback anzeigen/setzen/automatisch, Durchleitung in der Karte, Kandidaten-Liste, Tests mit Loopback/MIDI | klein: 1 Tag | gering (Engine-Funktionen vorhanden) |
| **K4 – Ton** | Ton-Karte mit Abtastrate/Kanälen/Puffer, Pegel-Vorschau, gleiche Werte in Medien/„Licht nach Musik“ | klein bis mittel: 1–2 Tage | mittel: Pegel-Vorschau und Neustart der Aufnahme dürfen „Licht nach Musik“ nicht stören. Ohne Tonkarte (Docker) nur eingeschränkt testbar |

Keine Stufe braucht Änderungen an der Engine. **Upstream** (nur notiert, kein PR, siehe `UPSTREAM-KANDIDATEN.md`): Show-Eintrag-Blenden
(A7) als Funktion; Nr. 27 (QLC+ 4 hängt ohne Bildschirm am Fehlerdialog); Nr. 28 (Datei-Rückfall für Gerätetypen mit `/`/`:`).

## 5. Offene Fragen an den User

1. **Wie wichtig ist der Weg zurück?** Reicht „Export für QLC+“ (Einbahnstraße mit Warnung), oder soll ein im Original bearbeitetes Projekt
   mit Begleitdatei wieder vollständig in LightDeck werden (A2/A5)?
2. **Show-Blenden beim Export:** einrechnen (Kopien der Funktionen anlegen) oder nur warnen?
3. **Gerätetypen mit `/` oder `:` im Namen:** beim Export automatisch einen Dateinamen bilden und nur die Installations-Anleitung beilegen,
   oder vorher zum Umbenennen auffordern?
4. **Begleitdatei** immer mitschreiben (eine Datei mehr im Projektordner) oder nur beim Export?
5. **Mehrere Ausgänge in „Erste Schritte“** anbieten oder nur unter Einrichten?
6. **Pause/Blackout je Ausgang** anbieten? Wenn ja: im Projekt (`<LightDeck>`) merken oder wie im Original nur bis zum Neustart?
7. **Ton-Einstellungen**: zentrale Karte unter Einrichten genügt, oder sollen Abtastrate/Puffer zusätzlich in Medien sichtbar sein?
8. Reihenfolge: zuerst **K2** (der konkrete Fall Visualizer + USB-DMX) oder zuerst **K1**?

## 6. Entscheidungen des Users (2026-12-23)

Alle Stufen K1–K4 sind freigegeben. Reihenfolge **K2 → K3 → K4 → K1**. Jede Stufe wird nach dem Test einzeln committet, gepusht wird gesammelt.

| Frage | Entscheidung |
|---|---|
| 1. Rückweg | **Begleitdatei immer** schreiben: `<Projekt>.lightdeck.json` neben jeder gespeicherten Projektdatei und im Export-ZIP. Beim Öffnen eines Projekts, dessen `<LightDeck>`-Daten fehlen oder älter sind als die Begleitdatei, bietet LightDeck **„Wiederherstellen“** an und fasst klar zusammen, was übernommen wird. Die Begleitdatei gilt als **fremde Eingabe**: prüfen, Größe begrenzen, nie ungefragt überschreiben, dem Projekt zuordnen (Projekt-Kennung, Prüfsumme, Lampen/Funktionen). **Keine Geheimnisse** (Smart-Home-Schlüssel o. Ä.) |
| 2. Show-Blenden beim Export | **Beides anbieten.** Die Warnliste nennt die betroffenen Show-Einträge, jeder Export fragt „einrechnen“ (Kopien der Funktionen mit diesen Zeiten) oder „nur warnen“. Die Vorgabe kommt aus einer neuen Einstellung im Einstellungs-Fenster: „Beim Export für originales QLC+: Show-Blenden einrechnen / nur warnen“ |
| 3. Gerätetypen mit `/` oder `:` | Im Export-Dialog **Umbenennen anbieten**, Installations-Anleitung immer beilegen |
| 4. Begleitdatei | immer (siehe 1) |
| 5. Mehrere Ausgänge in „Erste Schritte“ | nein, dort einfach bleiben (ein Ausgang) |
| 6. Pause/Blackout je Ausgang | **unterstützen** („QLC+-Funktionen unterstützen statt ignorieren“). Verhalten wie QLC+ 5: **nicht** im Projekt gespeichert, Dateien bleiben verträglich. Zustand deutlich an der Ausgangszeile zeigen, dazu ein Hinweis-Band im Stil der Zustands-Rahmen (`statusframes.js`), solange ein Ausgang pausiert oder im Blackout ist |
| 7. Ton-Einstellungen | **eine zentrale Stelle** unter Einrichten › DMX & Eingänge, verlinkt aus Medien und „Licht nach Musik“ |
| 8. Reihenfolge | K2 → K3 → K4 → K1 |

Abweichung vom Entwurf in 3.4: Die Universes bleiben eine Tabelle, damit vorhandene Tests und Gewohnheiten bleiben. Auf dem Handy wird sie
schon heute als Karte je Universe gezeigt. In der Spalte „Ausgänge“ steht je Ausgang eine Zeile mit ⚙ / ⏸ / ⬛ / ✕, darunter „＋ Ausgang“.

## 7. Umsetzung (Stand 2026-12-23)

| Stufe | Was gebaut ist | Dateien | Tests |
|---|---|---|---|
| **K2** Mehrere Ausgänge | `io.output.add/remove/state.set`; `io.get` liefert je Ausgang `index`, `paused`, `blackout`, `missing`; gleiche Leitung zweimal → `conflict`; höchstens 8 je Universe; neuer Ausgang übernimmt einen laufenden Blackout. Warnung „Ausgang fehlt“, USB-DMX umstellen und Smart Home beachten alle Ausgänge. Pause/Blackout je Ausgang nur zur Laufzeit (wie QLC+ 5), `io.status` meldet sie (`held`), oben erscheint ein gelbes Band (Zustands-Rahmen). Oberfläche: je Ausgang eine Zeile mit ⚙ / ⏸ / ⬛ / ✕, darunter „＋ Ausgang“ und „Alle Ausgänge bekommen dieselben Werte“ | `lightdeck/server/ldcapi_outputs.cpp` (neu), `ldcapi.cpp`, `ldcapi_health.cpp`, `ldcapi_smarthome.cpp`, `web/js/setup.js`, `statusframes.js`, `alerts.js`, `css/ldc.css`, `css/ui.css` | API: „Mehrere Ausgänge je Universe (K2)“, „Projekt aus dem originalen QLC+ mit 3 Ausgängen …“ (Testdatei `tests/fixtures/original-3-ausgaenge.qxw`, gleich nach dem Speichern); Browser: „… mehrere Ausgänge (＋/⏸/⬛/✕), Hinweis-Band …“; `dev/mobile-check.mjs` (Handy/Tablet, Touch) |
| **K3** Eingang, Rückmeldung, Durchleitung | `io.feedback.set` (von Hand, `auto`, `null`); `io.input.set { feedback: "auto" }` wählt die passende Leitung wie QLC+ 5; ohne Eingang keine Rückmeldung; nur Leitungen desselben Plugins. `io.get` liefert `feedback` und `feedbackCandidates`. Oberfläche: „Rückmeldung an“ neben dem Eingang | `ldcapi_outputs.cpp`, `ldcapi.cpp`, `setup.js` | API „Eingang, Rückmeldung (Feedback) und Durchleitung (K3)“; Browser (im K2-Schritt) |
| **K4** Ton | `audio.devices`/`audio.device.set` mit `sampleRate`, `channels`, `outputBufferMs` (Werte wie im Ton-Dialog von QLC+ 5, in den Geräte-Einstellungen); `audio.input.preview` (Pegel als `audio.levels`, endet nach 60 s); „Licht nach Musik“-Auslöser nur, wenn eingeschaltet. Karte „🔊 Ton“ unter Einrichten › DMX & Eingänge; Medien und „Licht nach Musik“ zeigen nur das Gerät und verlinken dorthin | `ldcapi_media.cpp`, `ldcapi_audiotrigger.cpp`, `web/js/audiosetup.js` (neu), `media.js`, `audiotrigger.js`, `index.html` | API (Schritt „Audio/Video …“); Browser (im K2-Schritt: Abtastrate, Pegel, Link aus Medien) |
| **K1** Verträglichkeit | Begleitdatei `<Projekt>.lightdeck.json` bei jedem Speichern (ohne Geheimnisse, Kennung `projectMeta` im Projekt); beim Öffnen Angebot `project.state.companion` (fehlend/älter, Zusammenfassung, Show-Blenden, Smart-Home-Ausgang, Hinweis auf „Generic“-Lampen); `project.companion.get/restore/dismiss`; solange das Angebot offen ist, wird die Begleitdatei nicht überschrieben; nach „Version öffnen“ kein Angebot. Export „⬇ Für originales QLC+ (ZIP)“: Projekt, `<Hersteller>-<Modell>.qxf` daneben, Ordner zum Installieren, Begleitdatei, LIESMICH; Warnliste; Show-Blenden „einrechnen“/„nur warnen“ mit Vorgabe unter ⚙ › Projekt; Umbenennen von Gerätetypen mit `/ \ : * ? " < > \|` | `lightdeck/server/ldcapi_companion.cpp` (neu), `ldcprojectdata.h`, `ldcapi.cpp`, `web/js/qlcexport.js`, `qlcexportdlg.js`, `companion.js` (neu), `projects.js`, `settings.js`, `live.js`, `index.html` | `tests/qlcexport.test.mjs` (offline, ZIP); API „Begleitdatei … feindliche Dateien“; Browser „Für originales QLC+ (K1)“ |

Mit echter Hardware zu prüfen (im Container nicht möglich): USB-DMX-Adapter als zweiter Ausgang (Umstellen der Adapter-Art verbindet
alle Ausgänge des Plugins wieder, sie landen dabei hinten in der Liste), Rückmeldung an ein echtes MIDI-Pult, Tonkarten
(Abtastrate/Kanäle/Puffer, Pegel-Anzeige mit Mikrofon).

**Nach der Sicherheitsprüfung (2026-12-23):** Die Begleitdatei übernimmt nur bekannte Bereiche (`LdcProjectData::knownKeys`, höchstens 64),
die Zusammenfassung höchstens 50 Einträge, `project.state` trägt nur `{ available, saved, reason }` (Einzelheiten über
`project.companion.get` ab Techniker); Wiederherstellen setzt alles mit einem einzigen Ereignis, geht nur, solange das Angebot gilt
(nicht nach „Nicht jetzt“), und hängt den Ausgang „Smart Home“ nur für Admins an (sonst „übersprungen“). Eine gemeinsame Liste der
Geheimnis-Namen (`LdcProjectData::isSecretKey`) gilt für Begleitdatei, Smart-Home-Zustand und `project.extra.get`; Begleitdateien als
Symlink werden weder gelesen noch beschrieben; ohne Projekt-Kennung braucht die Zuordnung mindestens 3 gleiche Lampen/Funktionen.
Der Export hängt an unter Windows reservierte Namen (CON, PRN, AUX, NUL, COM1–9, LPT1–9) ein „_“ an.
