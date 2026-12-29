# Konzept: Liedtext-/Beamer-Anbindung – das Licht folgt der Folie (Paket 5)

Stand 2026-12-29 – Konzept; **B1, B2 und B3 gebaut** (Freigabe des Users vom 2026-12-29, B4 nicht). Umsetzung siehe Abschnitt 8.
Nachtrag: **Folien-Zuordnung für eine PowerPoint-Datei mit allen Liedern** gebaut (Abschnitt 9).
Herkunft: Ideen-Sammlung 3, Punkt E.15 „Beamer/Liedtext-Anbindung“ (`KONZEPT-IDEEN-3.md`, freigegeben als Paket 5), Notion-Ticket „Paket 5“.
Vorgänger: `KONZEPT-LIEDER-AUSWAHL.md` A.7 („Folien-Kopplung: Folienname ‚Refrain 1‘ → Teil ‚Refrain‘“).

## 1. Ziel

Wechselt im Liedtext-Programm (OpenLP, ProPresenter, SongBeamer, PowerPoint …) das Lied oder der Lied-Teil, schaltet
LightDeck **von selbst** den passenden Lied-Teil (Lieder mit Teilen, `songs.js` / API `song.go`) oder den nächsten
Ablauf-Schritt. Der Techniker muss im Gottesdienst nichts mehr drücken – kann aber jederzeit eingreifen.

## 2. Was es schon gibt (Stufe 0, auf `feature/redesign`)

Es gibt bereits eine **„Kopplung an die Präsentation“** (`server/ldcapi_present.cpp`, Oberfläche in `js/service.js`,
Einrichten › Gottesdienst, Schalter „Licht folgt der Präsentation“):

- **OpenLP**: fragt alle 0,7 s `/api/v2/controller/live-items` ab (Rückfall auf die alte API v1).
- **ProPresenter**: fragt alle 0,7 s `/v1/presentation/active` und `/v1/status/slide` ab.
- **Andere** melden sich per HTTP: `GET /api/v2/present?key=…&song=…&slide=…` (Schlüssel über `presentation.key.get`).
- Wirkung heute: neues Lied → **Stimmung** aus der Liste „Lied → Stimmung“ (genauer oder enthaltener Titel); jede neue
  Folie → **Ablauf weiter**; **Regeln** „Text im Titel/auf der Folie → Start/Stopp/Ablauf“. Ereignis `presentation.state`.

**Was fehlt** (und Paket 5 bringt):
1. **Lied-Teile**: Die Kopplung kennt nur Lied (Titel) und Folien-*Text*. Sie liest weder die Vers-Marke von OpenLP
   (`V1`, `C1` …) noch die Gruppe von ProPresenter („Verse 1“, „Chorus“) und schaltet nie `song.go` auf einen Teil.
2. **Lieder aus der Lied-Bibliothek** werden nur über „Lied → Stimmung“ gefunden, nicht über die Lieder mit Teilen.
3. Kein **Lernen** („einmal zuordnen, merken“), keine Umlaut-/Tippfehler-tolerante Suche.
4. Kein sichtbarer **„Folgen“-Zustand in Bedienen** (nur in Einrichten) und kein Schnell-Aus.
5. **SongBeamer** und **PowerPoint** gehen nur über die HTTP-Adresse – SongBeamer kann die aber gar nicht selbst aufrufen.
6. Auffällig (prüfen): Die öffentliche ProPresenter-API 7.9 (OpenAPI-Datei) nennt `/v1/presentation/current`;
   `/v1/presentation/active` steht erst in neueren Release-Notes (Version 22.2). Beide Wege beim Bau gegen echte Versionen prüfen.

Paket 5 baut also **auf Stufe 0 auf** und ersetzt sie nicht.

## 3. Ergebnis der Recherche je Programm

Alles unten stammt aus öffentlicher Doku oder öffentlichem Quellcode (Links in jeder Zeile). Was nicht belegt ist,
steht ausdrücklich als **„nicht geprüft“** da.

### 3.1 OpenLP (frei, GPL) – **direkt, sehr gut**
- **Weg:** eingebauter Web-Server. Standard-Port **4316** (HTTP), **4317** (WebSocket), lauscht auf `0.0.0.0`
  (Quelle: Standardwerte `api/port`, `api/websocket port`, `api/ip address` in
  [openlp/core/common/settings.py](https://gitlab.com/openlp/openlp/-/raw/master/openlp/core/common/settings.py)).
- **Lesen:** `GET /api/v2/controller/live-items` = ganzes Live-Element (Titel, alle Folien, gewählte mit
  `selected: true`); `GET /api/v2/controller/live-item` = nur die gewählte Folie
  ([controller.py](https://gitlab.com/openlp/openlp/-/raw/master/openlp/core/api/versions/v2/controller.py)).
- **Teil-Marke:** Bei Liedern ist das Feld `tag` der Folie die **Vers-Marke** in Großbuchstaben, z. B. `V1`, `C1`, `B1`
  ([serviceitem.py, `to_dict`](https://gitlab.com/openlp/openlp/-/raw/master/openlp/core/lib/serviceitem.py)). Die Arten sind
  Verse, Chorus, Bridge, Pre-Chorus, Intro, Ending, Other → Buchstaben v, c, b, p, i, e, o
  ([songs/lib/\_\_init\_\_.py, `VerseType`](https://gitlab.com/openlp/openlp/-/raw/master/openlp/plugins/songs/lib/__init__.py)).
  **Das passt fast 1:1 zu unseren Teil-Arten** (verse, chorus, bridge, prechorus, intro, ending).
- **Benachrichtigung:** Der WebSocket schickt einen Zustand `{results: {item, slide, service, counter, blank, …}}`,
  und zwar **nur bei Änderung** (Signale `slidecontroller_changed`, `servicemanager_changed`)
  ([websocketspoll.py](https://gitlab.com/openlp/openlp/-/raw/master/openlp/core/api/websocketspoll.py)).
  Ablauf: WebSocket meldet „anders“ → einmal `live-item` holen. Abfragen alle 0,7 s bleibt als Rückfall.
- **Anmeldung:** Lesen braucht **keine** Anmeldung; nur steuernde Aufrufe tragen `@login_required` (Kopfzeile
  `Authorization` mit Token, nur wenn in OpenLP eingeschaltet) ([lib.py](https://gitlab.com/openlp/openlp/-/raw/master/openlp/core/api/lib.py)).
- **Version:** API v2 + WebSocket = OpenLP 3.x (v1 wird laut Forum abgeschafft:
  [discuss.openlp.org/d/5955](https://discuss.openlp.org/d/5955-openlp-v1-api-eventually-going-away)). OpenLP 2.4 nur über v1
  (heute schon als Rückfall drin, ohne Vers-Marke – **nicht geprüft**, ob v1 die Marke liefert).
- **Erreichbar:** direkt vom Pult über das LAN (Pi, Docker, Windows). **Kein Hilfsprogramm.**

### 3.2 ProPresenter 7.9+ / 21 / 22 (kaufpflichtig) – **direkt, gut**
- **Weg:** offizielle HTTP-API seit 7.9 ([Blog 7.9](https://renewedvision.com/blog/propresenter-7-9/)). Einschalten unter
  Einstellungen › Netzwerk („Netzwerk aktivieren“, Port eintragen); die Doku öffnet ProPresenter dort über „API Documentation“
  ([Support: TCP/IP-API](https://support.renewedvision.com/hc/en-us/articles/31606866768147-TCP-IP-Connections-with-ProPresenter-API)).
  Ein fester Standard-Port ist **nicht dokumentiert** (heute im Code 1025 als Vorgabe – nicht belegt, Port aus ProPresenter abschreiben).
- **Lesen** (OpenAPI 7.9, gespiegelt in [jeffmikels/ProPresenter-API, pro7.9.openapi-spec.json](https://github.com/jeffmikels/ProPresenter-API/blob/master/pro7.9.openapi-spec.json);
  offiziell unter [openapi.propresenter.com](https://openapi.propresenter.com/)):
  - `GET /v1/presentation/current` (bzw. `/active` in neueren Versionen) → `presentation.id.name` (Titel), `groups[]` mit
    `name` (Beispiel „Verse 1“) und darin `slides[]` (Text, `label`, `enabled`, **Bild als Base64**).
  - `GET /v1/presentation/slide_index` → `presentation.index` und `presentation_id`.
  - `GET /v1/status/slide` → Text der aktuellen und nächsten Folie.
- **Teil-Marke:** = **Gruppen-Name** der Folie („Verse 1“, „Chorus“, frei benennbar). Folien-Index → Gruppe über die
  Reihenfolge der `groups[].slides`. Die Präsentation nur **einmal je Lied** holen (groß wegen Bildern) und merken.
- **Benachrichtigung:** jeder dieser Aufrufe kann mit `?chunked=true` **streamen** (eine Zeile je Änderung);
  `POST /v1/status/updates` bündelt mehrere Streams in einer Verbindung (OpenAPI). Dasselbe gibt es als TCP/IP-API
  (eine JSON-Zeile je Anfrage/Antwort, `"chunked": true`) ([Support-Artikel](https://support.renewedvision.com/hc/en-us/articles/31606866768147-TCP-IP-Connections-with-ProPresenter-API)).
  Release-Notes 22.2 erwähnen „Client subscribed to /v1/presentation/active“ ([Release-Notes](https://renewedvision.com/propresenter/release-notes)).
- **Anmeldung:** keine (die OpenAPI-Datei enthält keine `securitySchemes`). Wer im Netz ist, kann lesen **und steuern**.
- **Lizenz:** Ob die API eine bestimmte Lizenz/Abo-Stufe braucht, steht nicht in den gelesenen Quellen – **nicht geprüft**.
- **Erreichbar:** direkt vom Pult. **Kein Hilfsprogramm.**
- Nebenbei: ProPresenter kann selbst per DMX/Art-Net **gesteuert** werden, sendet aber kein Licht
  ([Support: Devices – DMX](https://support.renewedvision.com/hc/en-us/articles/360059980973-Devices-DMX)) – kein Weg für uns.

### 3.3 SongBeamer (kaufpflichtig, Windows) – **direkt per OSC, gut ab Version 6.04**
- **Weg:** **OSC über UDP**, Standard-Port **10023**, einschalten unter Extras › „Midi / OSC Setup“ (Doku-Paket
  [SongBeamer-OSC.zip → SongBeamer_OSC.docx](https://download.songbeamer.de/SongBeamer-OSC.zip); Forum
  [„Bitfocus Companion mit OSC für Songbeamer“](https://forum.songbeamer.de/viewtopic.php?t=4321)). Funktioniert wie beim
  Behringer-X32-Pult.
- **Lesen:**
  - `/presentation/pagecaption` = **„Aktueller Versmarker / Titel der Seite (z. B. Vers 1)“** – **ab SongBeamer 6.04**,
  - `/presentation/page`, `/presentation/pagecount` = Folien-Nummer und -Anzahl,
  - `/presentation/filename` = Datei (endet auf `.sng` → Lied; Dateiname ≈ Liedtitel),
  - `/playlist/itemindex`, `/playlist/items/<n>/caption` = Eintrag und Titel im Ablaufplan,
  - `/presentation/state` = schwarz / Hintergrund / Seite / Logo.
- **Benachrichtigung:** `/xremote` = „alle Updates abonnieren für 10 s“ – also **alle < 10 s erneuern**; einzeln
  `/subscribe <Adresse>` und `/renew`. Kein Abfragen nötig.
- **Anmeldung:** keine (UDP, nur „im vertrauten Netz“). Älterer Weg: „SongBeamer Remote“ mit XML über TCP **19150**
  ([SongBeamer Remote Introduction (PDF)](http://www.songbeamer.com/bin/tools/SongBeamer_Remote_EN.pdf)) – nur Rückfall, nicht geplant.
- Weitere Ausgaben: Text der aktuellen Folie in eine **Textdatei** (für OBS, seit 5.07,
  [Forum](https://forum.songbeamer.de/viewtopic.php?t=3988)) – ohne Versmarke, daher nur Notlösung.
- **Hinweis:** Im Forum wird OSC als „experimentell“ bezeichnet; Lizenzfrage (welche Ausgabe) **nicht geprüft**.
- **Erreichbar:** direkt vom Pult (UDP im LAN). **Kein Hilfsprogramm.**

### 3.4 PowerPoint (Microsoft) – **nur mit kleinem Helfer auf dem Präsentations-PC**
- PowerPoint hat **keinen Netzwerk-Zugang** von außen. Drei mögliche Wege:
  1. **COM-Automatisierung (Windows)** – Ereignis `SlideShowNextSlide` „unmittelbar vor dem Übergang zur nächsten Folie“
     ([Microsoft Learn](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.application.slideshownextslide)).
     Aus derselben Schnittstelle: aktuelle Position (`View.CurrentShowPosition`, siehe Beispiel dort), **Abschnitt** der Folie
     (`Slide.sectionIndex` → `SectionProperties.Name`,
     [sectionIndex](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.slide.sectionindex),
     [SectionProperties.Name](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.sectionproperties.name)), Folien-Titel und Notizen.
  2. **Office-Add-in (JavaScript)** – kennt für PowerPoint nur `ActiveViewChanged` (Bearbeiten ↔ Bildschirmpräsentation);
     `DocumentSelectionChanged` ist nur für Excel/Word beschrieben
     ([Office.EventType](https://learn.microsoft.com/en-us/javascript/api/office/office.eventtype)). Ein Folienwechsel in der
     Präsentation ist damit **nicht belegt erkennbar** → **nicht empfohlen**.
  3. **Tastendruck-Brücke** – Klicker/Taste geht an PowerPoint *und* LightDeck. LightDeck kennt dann nur „weiter/zurück“,
     nicht das Lied → nur als Notlösung (geht heute schon: Ablauf › Bild ↑/↓ für Präsentations-Fernbedienungen).
- **Vorschlag:** ein **kleines PowerShell-Skript** (Windows, Klartext, quelloffen im Repo, keine Installation), das per COM
  alle ~0,3 s die Position abfragt (einfacher und robuster als COM-Ereignisse in PowerShell) und bei Änderung an LightDeck
  meldet: Lied = **Abschnittsname** (sonst Dateiname), Teil = **Marke in den Notizen** (z. B. `[Refrain]`) oder Folientitel,
  dazu Folien-Nummer. Der Helfer **ruft LightDeck auf** (ausgehend), LightDeck muss den PC nicht erreichen.
- **Mac:** PowerPoint per AppleScript wäre denkbar – **nicht geprüft**, erst auf Nachfrage.

### 3.5 Weitere Programme

| Programm | Weg (belegt) | Lied / Teil / Folie | Meldung | Anmeldung | Einschätzung |
|---|---|---|---|---|---|
| **FreeShow** (frei) | WebSocket (Socket.IO) **5505**, REST **5506**, OSC; in „Connections“ einschalten ([freeshow.app/api](https://freeshow.app/api)) | `get_slide` (`showId: "active"`), `get_output`, `get_output_group_name`, `get_groups` | Push-Ereignisse **nicht dokumentiert** → abfragen | optionaler Schlüssel (Bearer / `auth`) | direkt, gut; Gruppen-Name = Teil |
| **Holyrics** | HTTP `POST /api/{action}?token=…` im LAN, Rechte je Token; Hash-Verfahren gegen Mitlesen ([holyrics/API-Server](https://github.com/holyrics/API-Server)) | `GetCurrentPresentation` (ab 2.19): `name`, `type` (song …), `slide_number`; mit `include_slides` je Folie `slide_description` („Verse 1“, „Chorus“, ab 2.21.1) | nur abfragen | Token | direkt, gut; Port in Holyrics ablesen (kein Standard belegt) |
| **Quelea** (frei) | HTTP „Mobile Lyrics“: `/title`, `/lyrics` ohne Anmeldung; „Remote Control“: `/status`, `/next` … mit Passwort je IP ([MobileLyricsServer.java](https://github.com/quelea-projection/Quelea/blob/master/Quelea/src/main/java/org/quelea/server/MobileLyricsServer.java), [RemoteControlServer.java](https://github.com/quelea-projection/Quelea/blob/master/Quelea/src/main/java/org/quelea/server/RemoteControlServer.java), [Doku](https://quelea-projection.github.io/docs/Mobile_Lyrics)) | Titel ja; Teil-Name in `/lyrics` **nicht geprüft** | nur abfragen | keine (Lyrics) | direkt, Titel sicher, Teil unsicher |
| **EasyWorship 7** | keine öffentliche API gefunden ([Forum-Wunsch nach API](https://support.easyworship.com/support/discussions/topics/6000033648)); MIDI **empfangen** belegt ([Blog](https://easyworship.com/blog/midi-integration-between-easyworship-and-other-apps)); „Send and receive MIDI cues“ laut [Produktseite](https://easyworship.com/software) – **was gesendet wird, nicht geprüft** | – | – | – | heute nicht machbar; evtl. MIDI-Ausgang → LightDeck „Tasten & Regler“ |
| **Presenter** (WorshipTools, früher Worship Extreme) | nur Fernbedienungs-App, keine öffentliche API gefunden ([App Store](https://apps.apple.com/us/app/-/id1547641184)) | – | – | – | heute nicht machbar; welches „Presenter“ gemeint ist, klären |
| **alle anderen** | vorhandene HTTP-Adresse `/api/v2/present` (Companion, Skripte) | was das Programm schickt | Push | Schlüssel | geht schon |

## 4. Zuordnung: Präsentation → LightDeck-Lied + Teil

### 4.1 Ein gemeinsames Ereignis
Jeder Anschluss liefert dasselbe kleine Ereignis (alles gekürzt und bereinigt, siehe 6.2):
`{ source, songTitle, songKey, itemType: "song"|"other"|"blank", partLabel, slideIndex, slideText }`
- `songKey` = stabile Kennung aus dem Programm (OpenLP-Element-ID, ProPresenter-UUID, SongBeamer-Dateiname, PowerPoint
  Datei+Abschnitt) – für das Lernen besser als der Titel.
- Die Zuordnung ist eine **reine Funktion** in `js/core/presentmatch.js` (neu), genutzt vom Server (QJSEngine, wie
  `songcore.js`) und von der Oberfläche (Vorschau „was würde passieren“). So gibt es nur **eine** Logik und Node-Unit-Tests.

### 4.2 Lied finden (in dieser Reihenfolge)
1. **Gelernt:** `songKey` oder normalisierter Titel steht in der Lern-Tabelle → dieses Lied.
2. **Gleicher Titel** nach Normalisierung: klein, Umlaute ä/ae, ö/oe, ü/ue, ß/ss gleich behandeln, Akzente weg,
   Satzzeichen und Klammern („(Live)“, „[Kinder]“) weg, Nummern vorne weg („EG 331 – “, „123. “), `.sng`/`.pptx` weg.
3. **Ähnlicher Titel:** Wort-Übereinstimmung + Tippfehler-Abstand; nur **ein klarer Treffer** (Schwelle z. B. 0,85 und deutlich
   vor dem zweiten) zählt. Sonst: **unbekannt** und Vorschlag in der Lern-Liste („Meintest du …?“).
4. **Danach** wie heute: „Lied → Stimmung“ (Stufe 0), dann die Regeln.

### 4.3 Teil finden
- **Marke lesen:** Wörterliste für Art + Nummer (DE/EN/NL/FR/ES/PT, erweiterbar):
  Strophe/Vers/Verse/Verso/Couplet/Estrofa/`V` → Strophe · Refrain/Chorus/Ref/Coro/`C` → Refrain ·
  Pre-Chorus/Prechorus/Vorrefrain/`P` → Pre-Chorus · Bridge/Brücke/Puente/Ponte/`B` → Bridge · Intro/Vorspiel/`I` → Intro ·
  Outro/Nachspiel → Outro · Ende/Ending/Schluss/Tag/`E` → Schluss · Instrumental/Zwischenspiel/Solo → Instrumental.
  Nummer aus „Strophe 2“, „Verse 2“, „V2“, „C1“.
- **Teil wählen:** Hat das Lied einen Teil mit genau diesem Namen („Strophe 2“) → der. Sonst der Teil dieser Art
  (bei mehreren: der mit gleicher Nummer, sonst der erste). Gibt es die Art nicht → **Teil bleibt**.
- **Ohne Marke** (PowerPoint ohne Notizen, Quelea): gelernte Zuordnung **Folien-Nummer → Teil**; sonst „jede neue Folie =
  nächster Teil in der Reihenfolge“ nur, wenn ausdrücklich eingeschaltet.
- Mehrere Folien in **derselben** Strophe (OpenLP teilt lange Strophen) → keine Änderung, kein Flackern.
- Schalten über die vorhandene API **`song.go { song, part }`** – damit gelten Gottesdienst-Ablauf, Überblendzeit je Teil
  und Ereignis `song.state` wie beim Antippen.

### 4.4 Lernen („einmal zuordnen, merken“)
- In Bedienen › Lied-Ansicht erscheint bei unbekanntem Lied ein kleiner Hinweis „Präsentation: ‚Großer Gott, wir loben dich‘ –
  ↔ zuordnen“. Ein Tipp öffnet die Lied-Liste (Vorschlag oben), Auswahl wird gemerkt.
- Ebenso „Teil ‚Tag‘ unbekannt → ↔ Teil wählen“.
- Gespeichert im Projekt, Schlüssel `presentMap`: `{ songs: [{ source, key, title, song }], parts: [{ label, kind }],
  slides: [{ source, key, index, part }] }`. Liste in Einrichten › Gottesdienst zum Ansehen/Löschen.

### 4.5 Unbekannte Lieder und andere Inhalte
- Einstellung **„Unbekanntes Lied“**: *Licht bleibt* (Vorgabe) oder *Grundstimmung* (eine Stimmung wählen).
- **Nicht-Lieder** (Bibeltext, Ansage, Bild; erkennbar an OpenLP-Elementart, Holyrics `type`, SongBeamer-Datei ≠ `.sng`):
  *Licht bleibt* oder eigene Stimmung („Lesung“). Leere/schwarze Folie: *Licht bleibt* (Vorgabe).

### 4.6 Folgen, Anzeige, Hand hat Vorrang
- **„Folgen“** = bestehender Schalter „Licht folgt der Präsentation“. Neu: auch in **Bedienen** (Lied-Ansicht und Ablauf)
  als Anzeige oben: grün „🔗 folgt OpenLP – Großer Gott · Refrain“, grau „Folgen aus“, rot „OpenLP nicht erreichbar“.
  Ein Tipp = **Folgen aus/an** (Rolle Bediener). Optional als Pad/Taste („Tasten & Regler“).
- **Hand hat Vorrang:** Tippt jemand selbst einen Teil an, pausiert das Folgen **bis zum nächsten Lied** (Vorgabe) –
  Anzeige „⏸ Hand – folgt ab nächstem Lied“. Wahlweise „sofort weiter folgen“.
- **Ruhe:** Änderungen erst nach 300 ms ohne neue Meldung übernehmen (schnelles Durchklicken), gleiche Meldung zweimal = nichts.
- Ist „Folgen“ aus, wird nur angezeigt (Lied/Teil der Präsentation), nie geschaltet. Im Probe-Modus (Ideen 3, Nr. 5): nur Vorschau.

## 5. Stufen (zur Freigabe)

| Stufe | Inhalt | Aufwand | Risiko |
|---|---|---|---|
| **B1 – Teile folgen: OpenLP + ProPresenter** | gemeinsames Ereignis, `js/core/presentmatch.js` (Titel, Teil, Lernen), `song.go`, Anzeige + Folgen-aus in Bedienen, Hand-Vorrang, „Unbekannt“-Einstellungen; OpenLP: `tag` lesen + WebSocket 4317 (Rückfall Abfrage); ProPresenter: Gruppen-Namen, Präsentation je Lied zwischenspeichern, `chunked`-Stream (Rückfall Abfrage), `/current` und `/active` beide unterstützen | **mittel** (ca. 4–5 Arbeitstage) | **niedrig–mittel**: ProPresenter-Versionen unterscheiden sich; Bilder in der Antwort groß |
| **B2 – SongBeamer (OSC)** | kleiner OSC-Kodierer (nur Strings/Ints), UDP an Port 10023, `/xremote` alle 8 s, `pagecaption`/`filename`/`page`/`playlist` auswerten; Hinweis „ab 6.04“ | **klein–mittel** (ca. 2 Tage) | **mittel**: OSC dort „experimentell“, braucht Test beim User |
| **B3 – PowerPoint-Helfer** | PowerShell-Skript im Repo + Download in LightDeck; neue Meldung `POST /api/v2/present` (JSON, Schlüssel in der Kopfzeile, `part`, `index`); Anleitung „Abschnitt = Lied, Notiz `[Refrain]` = Teil“; Lernen über Folien-Nummer | **mittel** (ca. 3 Tage) | **mittel–hoch**: Ausführungsrichtlinie/Virenscanner, Office-Versionen, nur Windows; Test nur beim User |
| **B4 – Weitere** | FreeShow, Holyrics, Quelea als zusätzliche Quellen (je Adapter klein); EasyWorship/Presenter nur, wenn der User sie nutzt und der MIDI-Weg geprüft ist | **je klein** (ca. 1 Tag pro Programm) | **mittel**: ohne echtes Programm nur Attrappen |

Reihenfolge-Vorschlag: B1 → B2 → B3 → B4 (nach Bedarf). Jede Stufe einzeln freigeben.

### 5.1 Testen ohne echte Software
- **Attrappen** (kleine Node-Server unter `lightdeck/tests/mocks/`, genau nach den oben verlinkten Quellen):
  OpenLP (HTTP 4316 + WebSocket 4317, Antworten wie `to_dict` / `create_state`), ProPresenter (Antworten nach OpenAPI 7.9,
  `chunked`-Stream, großes Bild-Feld), SongBeamer (UDP-OSC mit `/xremote`-Ablauf nach `SongBeamer_OSC.docx`),
  FreeShow/Holyrics/Quelea je nach Doku. Ein Drehbuch („Lied A: V1 → C1 → V2 → C1 → B1; Lesung; Lied B“) läuft
  gegen headless QLC+; geprüft wird `song.state` (richtiger Teil) und dass bei „Folgen aus“ nichts schaltet.
- **Unit-Tests** für `presentmatch.js` (Umlaute, Nummern, Tippfehler, mehrdeutige Titel, Marken in 6 Sprachen).
- **Störfälle:** Programm weg/kommt wieder, Müll-JSON, riesige Antwort, falscher Absender (UDP), sehr schnelles Durchklicken.
- **PowerPoint-Helfer:** Kernlogik (Notiz-Marke lesen, Meldung bauen) als eigene Funktion; echter Test nur auf Windows beim User.
- Echte Programme: OpenLP ist frei (Windows/Linux/Mac) → einmal echt testen möglich; ProPresenter/SongBeamer nur beim User.

## 6. Sicherheit

### 6.1 Verbindungen nach draußen (SSRF begrenzen)
- LightDeck verbindet sich **nur** mit der **eingestellten** Adresse und dem eingestellten Port (nur Admin darf sie ändern).
- Nur **LAN-Adressen** erlauben (private IPv4-Bereiche, `localhost`, IPv6 ULA/link-local); Namen werden aufgelöst und
  geprüft. Keine Weiterleitungen folgen, keine Pfade/Schemata aus Daten bauen (die Pfade sind fest im Code).
- Zeitlimit (wie heute 1,5 s), **Größenlimit** je Antwort (z. B. 8 MB wegen ProPresenter-Bildern, sonst 256 KB), höchstens eine
  offene Anfrage je Quelle, Wiederverbinden mit wachsender Pause.

### 6.2 Daten aus der Präsentation sind fremd
- Titel, Marken, Texte: auf Länge kürzen (Titel 200, Marke 40, Text 300 Zeichen), Steuerzeichen entfernen, nur als Text anzeigen
  (`textContent`, nie `innerHTML`), im Protokoll gekürzt.
- Fremde Daten **wählen nur aus** vorhandenen Liedern/Teilen; sie erzeugen nie Funktionen, IDs oder Dateien.
- Ein **Zähler** begrenzt Schaltvorgänge (z. B. höchstens 5 je Sekunde), damit ein fehlerhaftes Programm nicht flackern lässt.

### 6.3 Anmeldung
- OpenLP (lesen), ProPresenter, SongBeamer-OSC haben **keine** Anmeldung → jeder im Netz kann dort auch steuern. Das
  liegt bei diesen Programmen; in der Anleitung „nur im eigenen, geschützten Netz“ sagen.
- **UDP (SongBeamer):** nur Antworten von der eingestellten Adresse annehmen; trotzdem fälschbar im LAN → Wirkung ist auf
  „Teil umschalten bei Folgen an“ begrenzt.
- **Zugangsdaten** (Holyrics-Token, FreeShow-Schlüssel, ggf. OpenLP-Login) nur im Gerät (QSettings wie der ChurchTools-Token),
  nie an den Browser, nicht im Projekt-Export, nicht in MCP-Antworten.
- **Eingehende Meldungen** (`/api/v2/present`): Schlüssel neu erzeugbar; neu zusätzlich als `POST` mit Schlüssel in der
  Kopfzeile (nicht in der Adresse → nicht in Verläufen/Logs); über HTTPS, wo eingerichtet (`HTTPS.md`); Zähler wie oben.

### 6.4 Hilfsprogramm verteilen (PowerPoint)
- **Klartext-Skript** im öffentlichen Repo (Apache-2.0), lesbar und kurz; Download direkt aus LightDeck (gleiche Version wie
  das Pult) mit **SHA-256** im Hinweis. Keine `.exe`, kein Installer, keine Adminrechte, kein Autostart von selbst.
- Startweg in der Anleitung: `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1` oder signiertes Skript
  (Signatur-Zertifikat hat das Projekt noch nicht → offene Frage). Das Skript spricht **nur** die eingetragene LightDeck-Adresse an.
- Unabhängige Sicherheitsprüfung (Sub-Agent) vor jedem Merge, wie bei Smart Home.

## 7. Offene Fragen an den User
1. **Welche Programme** laufen bei euch wirklich (und in welcher Version)? Danach richtet sich die Reihenfolge B1–B4.
2. **ProPresenter:** Version (7.9+, 21, 22)? Gibt es eine Testmöglichkeit? Ist für die API eine bestimmte Lizenz nötig?
3. **SongBeamer:** Version **6.04 oder neuer** (für die Versmarke)? Ist OSC in eurer Ausgabe freigeschaltet?
4. **PowerPoint:** Wie sind Lieder aufgebaut (eine Datei je Lied? alle Lieder in einer Datei mit Abschnitten?) – passt
   „Abschnitt = Lied, Notiz `[Refrain]` = Teil“? Nur Windows oder auch Mac? Darf ein PowerShell-Skript laufen?
5. **Unbekanntes Lied:** Licht bleibt (Vorschlag) oder Grundstimmung?
6. **Hand hat Vorrang:** Folgen bis zum nächsten Lied pausieren (Vorschlag) oder sofort weiter folgen?
7. **Nicht-Lieder** (Lesung, Ansagen): eigene Stimmung oder Licht bleibt?
8. **„Presenter“:** Ist „Presenter“ von WorshipTools gemeint? Und wird **EasyWorship** genutzt (dann MIDI-Ausgang prüfen)?
9. Soll die alte Adresse mit Schlüssel in der URL (`GET …?key=`) bleiben oder nach einer Übergangszeit nur noch `POST` gelten?

## 8. Umsetzung (2026-12-29, Branch `feature/redesign`)

Entscheidungen des Users: B1 + B2 + B3 bauen, B4 nicht. Unbekanntes Lied → **Licht bleibt** mit Hinweis „zuordnen?“. Eingriff von
Hand → **einstellbar** (`manual`: `pause` = bis zum nächsten Lied pausieren – Vorgabe, weil sonst die nächste Folie die Entscheidung gleich
überschreibt; `follow` = sofort weiter folgen). Nicht-Lieder → **eigene Stimmung** (`otherMood`, für Lesungen optional `readingMood`).

| Teil | Datei |
|---|---|
| Zuordnung (rein, Unit-Test) | `web/js/core/presentmatch.js` – Titel normalisieren (Umlaute, Satzzeichen, Nummern, Endungen, Tippfehler), Teil-Marken DE/EN/NL/FR/ES/PL/PT, `occ` (das wievielte Vorkommen der Marke in der Folge → zweiter „Chorus“ = zweiter Refrain), Lernen (`presentMap`), `decide()` |
| Server: Ablauf, Folgen, Hand, Zähler, POST | `server/ldcapi_present.cpp` (ruft presentmatch über QJSEngine), `song.go` über `dispatchSongs`, Hand-Vorrang in `ldcapi.cpp` (song.*, cue.* bei „Ablauf“) |
| Quellen | `server/ldcpresentsrc.cpp/.h`: OpenLP (WebSocket 4317 → `live-items`, sonst Abfrage), ProPresenter (`slide_index?chunked=true`, sonst Abfrage; Präsentation über `/v1/presentation/{uuid}` → `/active` → `/current`, der erste Weg, der antwortet, wird gemerkt; ohne `slide_index` alter Weg), SongBeamer (OSC/UDP, `/xremote` alle 8 s) |
| PowerPoint-Helfer | `web/tools/lightdeck-powerpoint.ps1` (Download aus Einrichten, SHA-256 über `presentation.helper`) |
| Oberfläche | `web/js/service.js` (Einrichten › Gottesdienst › Präsentation), `web/js/presentchip.js` (Folgen-Leiste in Bedienen › Ablauf) |
| Tests | `tests/presentmatch.test.mjs` (Unit), `tests/present_follow.test.mjs` + `tests/mocks/presentmocks.mjs` (Attrappen gegen headless), Browser-Schritt „Präsentation folgen (Paket 5)“ in `tests/web_live.test.mjs`, Fotos `dev/present-shots.mjs` |

Neue API: `presentation.follow {on}` (Bediener, auch im Bediener-Modus), `presentation.map.set {song, title?, ref?, source?}` (Bediener),
`presentation.helper`, `presentation.test {source, host, port, wsPort}` (Techniker). `presentation.event` nimmt zusätzlich `part`, `type`, `ref`.
`POST /api/v2/present` (Kopfzeile `X-LightDeck-Key`, JSON); `GET …?key=` bleibt, Antwort mit `Deprecation: true`, in Oberfläche und Hilfe „veraltet“.

**ProPresenter-Pfad:** Die API-Spezifikation konnte aus dieser Umgebung nicht erneut abgerufen werden (Netzzugriff gesperrt). Deshalb werden
beide Pfade unterstützt (`/v1/presentation/active` und `/v1/presentation/current`, davor `/v1/presentation/{uuid}`) und der funktionierende gemerkt.
**Port:** Die Vorgabe 1025 ist entfernt (nicht belegt) – ohne Port meldet LightDeck „Port fehlt – in ProPresenter unter Einstellungen › Netzwerk ablesen“.

**Nicht geprüft** (nur mit echter Software beim User): echte Antworten von ProPresenter 7.9/21/22 und SongBeamer-OSC (6.04+), deutsche
Vers-Kürzel von OpenLP (berücksichtigt: V/S = Strophe, C/R = Refrain), OpenLP „schwarz“ ohne WebSocket (nur über den WebSocket erkannt),
der PowerShell-Helfer auf Windows/Office (COM: `SlideShowWindows`, `SectionProperties.Name`, Notizen-Platzhalter 2).

Sicherheit (Abschnitt 6): nur die eingestellte Adresse, nur LAN (Namen werden aufgelöst und geprüft, verbunden wird mit der IP), keine
Weiterleitungen, Zeitlimits, Größenlimits (OpenLP 4 MB, ProPresenter 8 MB, sonst 256 KB, OSC 8 KB, POST 64 KB), feste Pfade (UUID nur
`[0-9A-Fa-f-]`), fremde Texte gekürzt und ohne Steuerzeichen, Anzeige nur als Text, wählen nur vorhandene Lieder/Teile; UDP nur von Adresse
und Port der Einstellung; höchstens 5 Schaltvorgänge/s, 20 Meldungen/s, nach 10 falschen Schlüsseln/Minute eine Minute Sperre;
Zugangsdaten bleiben im Gerät (Schlüssel in QSettings, `presentMap` ohne Felder namens `key`).

**Unabhängige Sicherheitsprüfung (Sub-Agent, 2026-12-29) – Befunde und Behebung:**
1. OSC-Bündel mit riesiger Längenangabe → Ganzzahl-Überlauf, Absturz: Längen ohne Überlauf geprüft (Test mit kaputtem Bündel).
2. Zähler und Sperre waren global (ein Gerät im Netz hätte den PowerPoint-Helfer aussperren können): jetzt je Absender (20/s, Sperre
   nach 10 falschen Schlüsseln nur für diesen Absender), dazu 100/s für alle zusammen; Schlüsselvergleich in fester Zeit.
3. „Nur Admin ändert die Adresse“ war nicht erzwungen: `project.extra.set presentation` lehnt Änderungen an source/host/port/wsPort
   unter Admin ab, `presentation.test` nur Admin.
4. Schlüssel aus dem veralteten GET stand im Protokoll (qDebug der URL): `/api/v2/present` ohne Abfrage protokolliert; neu
   `presentation.key.renew` (Admin, „Neuen Schlüssel erzeugen“).
5. Unveränderte Abfragen liefen jedes Mal durch die Zuordnung: Quellen melden nur Änderungen, Server vergleicht die Rohmeldung vor der
   Zuordnung; `presentMap` für die Zuordnung auf 500 Einträge je Liste begrenzt. (Kein Watchdog für QJSEngine – Eingaben sind begrenzt.)
6. Stream wurde bei jedem Stück ganz neu durchsucht: Suchstand bleibt erhalten.
7. Regeln liefen mit Admin-Rolle: jetzt Bediener. (Gefälschte SongBeamer-Pakete können wie jede Meldung auch Nicht-Lied-Stimmung,
   Lied → Stimmung und Regeln auslösen – nicht nur Teile.)
8. „Hand hat Vorrang“ griff auch bei fehlgeschlagenen und automatischen Aufrufen: jetzt nur nach erfolgreichen Befehlen von
   Geräten (WebSocket), nicht von Redner-Fernbedienung, Tasten/MIDI, Zeitplänen oder KI; gelernt wird nur, wenn ein Lied gewählt wird
   (nicht beim Antippen eines Teils).
9. Kleinigkeiten: Protokollzeile mit „%1“ im Titel, UUID-Prüfung `anchoredPattern`, UDP-Flut wird im nächsten Durchlauf weiter gelesen,
   Fehlertexte auf 200 Zeichen gekürzt. Helfer: Schlüssel auch über `LIGHTDECK_KEY`, kein Proxy.

## 9. PowerPoint: Folien-Zuordnung für eine Datei mit allen Liedern (2026-12-29)

Notion-Ticket „PowerPoint: Folien-Zuordnung für eine Datei mit allen Liedern“ (Projekt LightDeck Console, gehört zu Paket 5).

### 9.1 Ausgangslage und freigegebenes Konzept
Rückmeldung des Users: meist **eine** PowerPoint-Datei mit allen Liedern in Reihenfolge, oft **ohne Liedtitel**; manchmal eine Titelfolie,
Trenner gemischt oder gar keine. Abschnitte und Notizen-Marken (B3) gibt es daher meist nicht. Freigegeben:
1. **Helfer** sendet zusätzlich (Start der Präsentation und bei Änderung) Folienzahl, Datei-Kennung (Dateiname + Prüfsumme aller Folientexte)
   und je Folie den kurzen sichtbaren Text (300 Zeichen je Folie, 200 000 zusammen) und „leer“. Die Liste nur einmal je Datei/Prüfsumme,
   danach nur die Nummer. POST mit Schlüssel in der Kopfzeile bleibt; SHA-256 in Oberfläche und Hilfe aktuell.
2. **Server** speichert Folienliste und Zuordnung je Datei im Projekt (begrenzt), prüft und kürzt alles (fremde Daten).
3. **Vorschlag** (reines Modul `js/core/slidemap.js`, Unit-Tests): Titelfolie = kurzer Text, der einem LightDeck-Lied ähnelt; leere Folie =
   Trenner; sonst Reihenfolge der Lieder im Gottesdienst-Ablauf und Zerlegung nach Text-Ähnlichkeit (Refrain-Wiederholung, Zahl der Lieder
   aus dem Ablauf als Vorgabe, dynamische Programmierung). Teile: wiederholter Block = Refrain, übrige der Reihe nach Strophe 1, 2, 3, kurze
   Ränder Intro/Schluss; knappe Stellen „unsicher“.
4. **Oberfläche** Einrichten › Gottesdienst › Präsentation › „Folien zuordnen“: Folien mit Textausschnitt, gruppiert und farbig je Lied mit
   Teil-Marken; Grenzen und Teil-Anfänge per Tippen oder Ziehen, Lied wählen, Teil ändern, Folie als kein Lied/Lesung/Ansage; „Vorschlag
   übernehmen“/„Neu vorschlagen“; je Datei gespeichert, gilt beim nächsten Mal sofort; andere Datei mit denselben Liedern → über die Liedtexte.
   Handy, Tablet und PC mit Touch.
5. **Einfacher Modus** „Neues Lied = nächster Ablauf-Schritt“: leere Folie oder Titelfolie schaltet den Ablauf weiter, sonst bleibt das Licht.
6. **Folgen** über die Zuordnung (Folie → Lied + Teil) auf dem vorhandenen Weg `song.go`, mit denselben Regeln (Hand hat Vorrang,
   Nicht-Lied-Stimmung, unbekannt → Licht bleibt).

### 9.2 Umsetzung
| Teil | Datei |
|---|---|
| Vorschlag, Prüfen, Folgen, Bearbeiten (rein) | `web/js/core/slidemap.js` – `cleanSlides/cleanFile/cleanStore` (Grenzen), `suggest`, `resolve`, `setBorder/moveBorder/removeBorder/setSong/setPart/setType`, `isBoundary` (einfacher Modus); `presentmatch.js`: `songId` (nur vom Server gesetzt), `textType` |
| Server | `server/ldcapi_present.cpp`: `presentJs` (eine QJSEngine für presentmatch.js + slidemap.js), `presentSlidesIncoming` (POST mit `file`/`slide`/`slides`, Antwort `want: "slides"` bei unbekannter Datei), `presentResolveSlide` (Folie → Lied/Teil vor `decide`, Kennung `fp#Liedanfang` für „nächstes Lied“), einfacher Modus `follow: "songs"`, API `presentation.slides.list/get/suggest/set/delete` (Techniker); `ldcapi_songs.cpp`: `presentPlans()` (Abläufe mit Liedern); Grenze für POST 1 MB (`qhttpconnection.cpp`) |
| Helfer | `web/tools/lightdeck-powerpoint.ps1`: Texte aller Formen je Folie (`Shapes…TextFrame.TextRange.Text`), Prüfsumme SHA-256 (32 Hex-Zeichen), Liste neu bei anderer Datei/Folienzahl bzw. alle 60 s, nur einmal gesendet (bzw. auf `want`) |
| Oberfläche | `web/js/slidemapui.js` (Liste, Tippen, ⇕ ziehen per Maus/Finger/Stift, ▲/▼, Auswahl Lied/Teil/Art, aktuelle Folie „◀ jetzt“), Einbindung in `service.js` (nur bei Programm „PowerPoint“; Folgen-Auswahl „einfach: …“), `css/ldc.css` |
| Hilfe/Übersetzung | `hilfe/*/ANLEITUNG.md` (Abschnitt „PowerPoint: eine Datei mit allen Liedern“), `lang/*/praesentation.json` |

**Speicher:** Projekt-Schlüssel `presentSlides` = `{ files: [{ fp, name, count, at, auto, plan, slides: [{ t, b, song, type, part, n, u }] }] }`,
neueste zuerst, höchstens 12 Dateien und 1 MB (ältere fallen weg). Texte kommen nur vom Helfer; die Oberfläche ändert nur die Zuordnung
(`presentation.slides.set` übernimmt die Texte aus dem gespeicherten Eintrag). Beim Lesen wird alles erneut bereinigt (nur vorhandene Lieder,
bekannte Arten und Teil-Marken `verse 2`, `chorus` …).

**Wie der Vorschlag zerlegt (ohne Titel und Trenner):**
1. Ähnlichkeit je Folienpaar: tf-idf-Kosinus über Wörter (ohne häufige Wörter in 6 Sprachen, einfacher Wortstamm), gleicher Text = 1;
   vorab berechnet für Folien bis 60 auseinander (QJSEngine: 400 Folien ≈ 0,1 s, 1000 Folien ≈ 0,35 s).
2. Gruppen gleicher Texte (Ähnlichkeit ≥ 0,8) = wiederkehrende Blöcke (Refrain).
3. Feste Grenzen: Titelfolie (kurz, passt zu einem Lied-Titel, kommt nicht wörtlich wieder), leere Folie, Lesung/Ansage zwischen leeren
   Folien („Lesung: …“, „Abkündigungen“ …), bekannte Liedtexte anderer, schon zugeordneter Dateien.
4. Zahl der Lieder k = Lieder des Ablaufs (beginnt die Datei mit einem erkannten Lied, zählen die davor nicht). Dynamische Programmierung
   über alle Zerlegungen in k Stücke: Kosten je Grenze = Ähnlichkeit, die über die Grenze reicht (Fenster 30 Folien, gleicher Text zählt 1,5),
   Bonus direkt nach dem letzten Refrain, kurzer Abschluss („Amen“) gehört zum Lied davor; sanfte Vorgabe ähnlicher Längen.
5. „Unsicher“: Grenze ein, zwei Folien daneben wäre kaum teurer (Abstand < 0,25), kurze Folie an der Grenze (Schluss oder Intro?), Lied ohne
   Wiederholung (Choral), ohne Ablauf nur geraten.
6. Lieder: Titel und bekannte Texte zuerst, die übrigen Stücke in der Reihenfolge des Ablaufs. Teile: häufigster wiederholter Block =
   Refrain, anderer wiederholter Block = Bridge, einmalige Blöcke Strophe 1, 2 … (zwei „volle“ Folien = zwei Strophen, halbe Strophen bleiben
   zusammen), kurzer Ruf vorne = Intro, kurzer letzter Block = Schluss; mehr Strophen als das Lied hat → Bridge bzw. Schluss des Lieds.

**Folgen:** Folie i → `resolve` → Lied-ID, Teil-Marke und Vorkommen (zweiter Refrain = zweiter Refrain des Lieds) → `presentmatch.decide` →
`song.go`. Leere Folie/kein Lied → Licht bleibt, Lesung/Ansage → eigene Stimmung. Eine gespeicherte Zuordnung geht vor Abschnitt/Notiz.
**Einfacher Modus** (`follow: "songs"`, Ablauf = „Ablauf“ der Einstellung): Grenze (leere Folie oder Titelfolie) → `cue.go`, einmal je
Grenze und nur vorwärts (zurückblättern schaltet nicht); nach einem Eingriff von Hand folgt er ab der nächsten Grenze wieder, ohne diesen
Schritt noch einmal zu machen.

**Grenzen (bewusst):** Lesungen/Ansagen ohne leere Folie davor und danach erkennt der Vorschlag nicht von selbst (antippen → Art).
Eine einmalige Folie zwischen dem letzten Refrain des einen und dem ersten Refrain des nächsten Lieds ist mehrdeutig; der Vorschlag
nimmt sie zum nächsten Lied (Strophe 1) und markiert knappe Fälle. Ohne Ablauf und ohne Titel/Trenner ist alles nur geraten (unsicher).
Schnelles Durchklicken (< 300 ms je Folie) über eine leere Folie hinweg verpasst im einfachen Modus die Grenze.

**Unabhängige Sicherheitsprüfung (Sub-Agent, 2026-12-29) – Befunde und Behebung:** kein XSS (alle Folientexte, Dateinamen und Titel über
`esc`), `songId`/`fp` nicht von außen setzbar (Ereignis aus fester Feldliste, `fp` nur Hex), ohne Schlüssel keine Wirkung.
1. Titel-Suche konnte bei großer Lied-Bibliothek und vielen kurzen Folien den Hauptfaden lange blockieren: häufige Wörter weg, Wort-Index statt
   Durchlauf aller Titel, Wörter in > 100 Titeln übersprungen, höchstens 20 Kandidaten je Folie und 400 geprüfte Folien je Vorschlag
   (Unit-Test: 2000 Lieder × 1000 kurze Folien ≈ 0,15 s in Node).
2. Neue Dateien konnten von Hand korrigierte Zuordnungen verdrängen und jedes Mal einen Vorschlag rechnen: von Hand zugeordnete Dateien
   bleiben (automatische fallen zuerst weg), höchstens eine neue Datei je Sekunde (Helfer schickt die Liste auf `want` noch einmal),
   „Neu vorschlagen“ höchstens 3/s.
3. Gäste konnten Folientexte (auch Ansagen) über `project.extra.get` lesen: Schlüssel `presentSlides` nur ab Techniker, nicht in der
   Gesamtausgabe ohne Schlüssel.
4. `project.extra.set presentSlides` ging ungeprüft und der Rohwert wurde je Meldung umgewandelt: Schreiben nur noch über
   `presentation.slides.set` (dort nur `null` = löschen); bereinigte Datei im Zwischenspeicher der QJSEngine je Stand (`extraRev`).
5. 1-MB-Grenze zählte Zeichen statt Bytes: jetzt UTF-8-Bytes.
6. Je Meldung unnötige Arbeit: einfacher Modus ohne Zuordnung, Grenzen je Folie zwischengespeichert.
7. Helfer schickte Text ausgeblendeter Folien/Formen: ausgeblendete Folien ohne Text, unsichtbare Formen übersprungen.
8. Protokoll: Dateiname bereinigt und gekürzt (unverändert).

### 9.3 Testen
- Unit `tests/slidemap.test.mjs`: vier Lieder ohne Titel/Trenner mit wiederholten Refrains → 100 % der Folien im richtigen Lied, Teile
  (Strophe 1/2, Refrain, Bridge, Intro, Schluss) richtig; mit Titelfolien; mit leeren Trennern (auch weniger Trenner als Lieder); Lesung
  zwischen Trennern; kurzer Abschluss „Amen“; andere Datei mit denselben Liedern in anderer Reihenfolge (über die Texte); „unsicher“
  (Choral ohne Refrain, ohne Ablauf); Bearbeiten (Grenze setzen/verschieben/entfernen, Lied, Teil, Art); feindliche Daten (1500 Folien à
  5000 Zeichen mit Steuerzeichen → 1000 Folien, je ≤ 300, zusammen ≤ 200 000; Kennung nur Hex; unbekannte Lieder/Arten/Teile verworfen;
  höchstens 12 Dateien/1 MB).
- API `tests/present_follow.test.mjs`: unbekannte Datei → `want: "slides"`; Liste → automatische Zuordnung nach Ablauf; Folgen schaltet
  Lied und Teil (Strophe, Refrain, zweiter Refrain, Bridge, zweites Lied); Zuordnung ändern (Lesung, unbekanntes Lied verworfen, Texte
  bleiben vom Helfer); dieselbe Datei nutzt die gespeicherte Zuordnung; Rechte (Gast nicht); „Neu vorschlagen“ speichert nicht; feindliche
  Liste (1200 Folien, Steuerzeichen, HTML, riesiger Name, falsche Kennung, > 1 MB, > 12 Dateien); einfacher Modus (leere Folie/Titel →
  nächster Schritt, nur einmal, nicht beim Zurückblättern).
- Browser `tests/web_live.test.mjs` „Folien zuordnen …“: Vorschlag mit zwei Liedern, Grenze per ▲ und per Ziehen verschieben, Teil ändern,
  gespeichert; dieselbe Datei → gespeicherte Zuordnung schaltet, aktuelle Folie markiert; Texte nur als Text.
- Fotos `dev/slidemap-shots.mjs` (Handy, Tablet hoch/quer, PC; Ziehen per Finger geprüft).
- Windows-CI prüft die Syntax des Helfers mit Windows PowerShell 5.1. **Nicht geprüft:** der Helfer mit echtem PowerPoint (COM:
  `Shapes`, `HasTextFrame`, `SlideIndex`) – nur beim User.

