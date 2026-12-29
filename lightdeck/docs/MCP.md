# MCP-Schnittstelle (KI-Assistent)

LightDeck Console bietet eine Schnittstelle nach dem **Model Context Protocol (MCP)**. Damit kann ein KI-Programm (z. B. Claude Code)
das Projekt lesen, beim Vorbereiten beraten und – mit der Rolle „vorbereiten“ – selbst Szenen, Lieder, Effekte, Abläufe, Gottesdienst-Pläne,
Gruppen und Paletten anlegen und sich das Licht **ansehen** (Bild vom Raum, Text-Beschreibung, 3D-Bild, auf Wunsch kurz auf den echten
Lampen). Konzept und Entscheidungen: `KONZEPT-MCP.md`. Umgesetzt sind **Stufe M1 (Lesen)**, **M2 (Anlegen)** und **M3 (Ansehen)**.

## Endpunkt
- `POST http://<gerät>:9999/mcp` – MCP-Transport „Streamable HTTP“, JSON-RPC 2.0, Antworten immer als `application/json` (kein SSE).
- `GET /mcp` → 405 (kein Ereignis-Strom), `DELETE /mcp` mit `Mcp-Session-Id` beendet die Sitzung (204).
- Protokoll-Versionen: `2025-11-25`, `2025-06-18`, `2025-03-26` (bei `initialize` ausgehandelt; unbekannte Version → neueste).
  Kopfzeile `MCP-Protocol-Version` wird geprüft (unbekannt → 400). `initialize` vergibt eine `Mcp-Session-Id` (128 Bit Zufall).
  **Lese-Werkzeuge** gehen auch ohne bzw. mit unbekannter Sitzung. **Schreib-Werkzeuge** nur mit einer Sitzung, die `initialize`
  vergeben hat und die noch gilt: ohne Kopfzeile → HTTP 400, unbekannte/abgelaufene Sitzung (z. B. nach einem Neustart, nach
  „Schlüssel widerrufen“ oder Ausschalten) → HTTP 404, beide mit JSON-RPC-Fehler `-32600` „initialize again“ (nach der Spezifikation
  beginnt der Client bei 404 eine neue Sitzung). Es gibt keinen gemeinsamen Schreib-Zustand ohne Sitzung.
- Methoden: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`;
  Benachrichtigungen (`notifications/initialized` …) → 202 ohne Inhalt. Stapel (Batches) werden nicht unterstützt.
- Ab Version 2025-06-18 enthält jedes Werkzeug-Ergebnis zusätzlich `structuredContent` (gleiche Daten wie der Text).
- Server-Code: `lightdeck/server/ldcmcp.cpp` (HTTP, JSON-RPC, Schlüssel), `ldcmcp_tools.cpp` (Lese-Werkzeuge, Umrechnung DMX →
  Farbe/%/Grad), `ldcmcp_write.cpp` (Werkzeuge zum Anlegen), `ldcmcp_core.cpp` (gemeinsamer JS-Kern über QJSEngine),
  `ldcmcp_changes.cpp` (Sicherung, Protokoll, Rückgängig, Markierung), `ldcmcp_view.cpp` (Ansehen: Bilder, Beschreibung, Licht
  zum Ansehen); im Browser `web/js/aiview.js` (3D-Bild, Hinweis „KI zeigt gerade …“).
  Die Werkzeuge lesen über die API v2 (`LdcApi::callInternal`, Rechte eines Gastes) bzw. direkt aus dem Projekt; Schreib-Werkzeuge
  rufen die API v2 mit **Techniker-Rechten** (nie Admin).

## Einschalten, Schlüssel, Rolle
- Standard **aus**: dann antwortet `/mcp` mit einem leeren 404 (verrät nicht, dass es den Endpunkt gibt). Einschalten in ☰ › „Zugang & PINs“ › „🤖 KI-Assistent (MCP)“ (nur Admin).
- **Schlüssel:** „Schlüssel erzeugen“ zeigt ihn **einmal** an (`ldc_…`, 256 Bit Zufall). Gespeichert wird nur sein SHA-256,
  der Vergleich läuft in konstanter Zeit. „Widerrufen“ sperrt sofort. Anmeldung: `Authorization: Bearer <schlüssel>`; fehlt er
  oder ist er falsch → HTTP 401 mit JSON-RPC-Fehler `-32001`.
- **Rolle:** „nur lesen“ (`read`) oder „vorbereiten“ (`prepare`): nur mit „vorbereiten“ erscheinen die Schreib-Werkzeuge in
  `tools/list`, sonst lehnt `tools/call` sie ab (`-32602`).
- Einstellungen liegen in `~/.qlcplus/lightdeck-mcp.json` (neben der Anmeldedatei, Rechte 0600, anderer Ort: `LDC_MCP_FILE`) –
  **nie im Projekt**, also auch nicht in Export oder Sicherung des Projekts. `LDC_MCP_DISABLED=1` schaltet MCP fest ab (Demo-Server).
- **Licht zum Ansehen** (`allowPreview`, Standard aus): Schalter „KI darf zum Ansehen Licht einschalten“ – siehe Stufe M3.
- **Vorhandenes ändern** (`allowEditHuman`, Standard aus): Schalter „KI darf auch vorhandene (von Menschen angelegte) Szenen und
  Lieder ändern“ – siehe „Eigentum“ unten.
- API v2 (nur Admin): `mcp.settings.get`, `mcp.settings.set { enabled?, role?, allowEditHuman?, allowPreview? }`, `mcp.key.create` (Antwort enthält einmal `key`),
  `mcp.key.revoke`, `mcp.changes.get` (Änderungsprotokoll: `entries` neueste zuerst, `sessions` mit Sicherung),
  `mcp.changes.undo { id }`, `mcp.session.revert { session }`; ab Techniker: `mcp.marks.accept { functions?, songs?, all? }`.
  Ereignis `mcp.change` (Thema `project`) an alle Geräte bei jeder KI-Änderung bzw. Rücknahme.
  Stufe M3: `mcp.snapshot.reply { id, png }` (ab Gast; nur für eine offene Anfrage, PNG geprüft, höchstens 6 MB, große Bilder werden
  verkleinert), `mcp.preview.get` (ab Gast), `mcp.preview.stop` (ab Bediener); Ereignisse `mcp.snapshot.request`,
  `mcp.snapshot.done`, `mcp.preview` (Thema `project`).

## Schutz
- **Herkunft:** Browser-Anfragen (mit `Origin`) nur von derselben, lokalen Adresse (wie die Oberfläche, Schutz vor DNS-Rebinding);
  Programme ohne `Origin` sind erlaubt, wenn der Name lokal ist (IP, `localhost`, `.local` …) oder in `LDC_ALLOWED_HOSTS` steht –
  das gilt seit dem allgemeinen DNS-Rebinding-Schutz für alle Anfragen.
- **Größe:** Anfragen bis 1 MB (die HTTP-Schicht bricht größere ab). Zusätzlich prüft der Server die Grenzen aus dem Schema selbst
  (`maxItems` auch in verschachtelten Listen: Farben, Kanäle, `groupEnergy`, Effekte, Ziele …; freie Objekte höchstens 32 Einträge,
  Texte höchstens 20 000 Zeichen) – die Fehlermeldung nennt Feld und Grenze („Too many entries in "parts[0].colors" (at most 16)“).
- **Begrenzung:** vor der Prüfung des Schlüssels zählen nur **falsche** Schlüssel je Adresse: nach 10 in einer Minute werden weitere
  falsche Versuche bis zum Ende der Minute mit 429 (`Retry-After`) abgewiesen – der richtige Schlüssel geht weiter (sonst könnte
  jemand hinter demselben Proxy/NAT den Assistenten aussperren). Erst **nach** der Anmeldung gilt die allgemeine Grenze von
  600 Anfragen/Minute je Sitzung (ohne Sitzung: je Schlüssel). Der Schlüssel (256 Bit) ist ohnehin nicht zu erraten.
- **Unverschlüsselt (Risiko im LAN):** im Heimnetz läuft `/mcp` über http – der Schlüssel und alle Projektdaten gehen im Klartext
  durchs Netz. Wer im selben (WLAN-)Netz mitliest, kann den Schlüssel abgreifen und damit lesen bzw. – mit Rolle „vorbereiten“ –
  anlegen. Darum nur im eigenen, vertrauten Netz verwenden (nicht im Gäste- oder Gemeinde-WLAN mit fremden Geräten), den Schlüssel
  nach der Vorbereitung widerrufen oder MCP ausschalten; über das Internet nur hinter HTTPS (siehe `HTTPS.md`).
- **Einstellungsdatei** wird nicht bei jedem `initialize` geschrieben (SD-Karte): beim ersten Programm, danach höchstens einmal je
  Minute und nur bei neuem Programmnamen bzw. nach einer Stunde.
- **Rechenzeit:** Aufrufe des JS-Kerns haben ein Zeitbudget (5 s, Lied abbilden 20 s); danach bricht `QJSEngine::setInterrupted`
  ab (wie bei Skripten) und das Werkzeug meldet einen Fehler.
- **Programmname** aus `initialize` wird von Steuerzeichen befreit (landet im Protokoll).
- **Protokoll:** jeder Werkzeug-Aufruf steht in ☰ › „Protokoll & Neustart“ (`mcp.<werkzeug>`, Programm, Dauer, Fehler) – ohne Schlüssel.

## Werkzeuge (Stufe M1, alle `readOnlyHint: true`)
| Werkzeug | Inhalt |
|---|---|
| `get_overview` | Projekt in Kürze: Zählungen, Lampen nach Typ/Modell, Gruppen mit Untergruppen, Paletten, Ordner, Lieder, Raum, was läuft, **Best-Practice-Leitfaden** |
| `list_fixtures` (`type`, `group`, `text`) | Lampen mit Modell/Modus/Adresse, Fähigkeiten (Farben, Dimmer, Pan/Tilt in Grad, Farbrad, Gobos, Programme), Platz im Raum |
| `get_fixture` (`id`/`name`) | alle Kanäle mit Rolle, Kopf und benannten Wertebereichen, Gruppen, Platz |
| `list_groups` | Gruppen mit Lampen, Untergruppen, übergeordneten Gruppen, gemeinsamen Fähigkeiten |
| `list_palettes` (`type`) | Paletten (Farbe hex, Dimmer, Pan/Tilt in Grad …) |
| `list_functions` (`type`, `folder`, `text`, `includeSongParts`, `limit`) | Lieder, Abläufe, übrige Funktionen (wie die Auswahl in der Oberfläche), Lied-Teile gekennzeichnet |
| `get_scene` (`id`/`name`, `detail`) | Werte **je Gruppe** (wo alle Lampen gleich sind: Farbe hex + Helligkeit %, Weiß/Amber/UV %, Pan/Tilt Grad, Farbrad, Gobo, Programme), Abweichungen je Lampe; `notes` = „📝 Notiz“ der Szene |
| `get_cuelist` (`id`/`name`) | Schritte mit Funktion, Titel (`note` = erste Zeile der Schritt-Notiz) und Notiz (`notes` = weitere Zeilen, für Ton/Licht), Ein-/Ausblenden und Halten in s (`null` = wartet auf Weiter), Lied-Ablauf, Planer, `notes` = Notiz des Ablaufs |
| `get_effect` (`id`/`name`) | RGB-Matrix (Muster, Farben, Eigenschaften, Gruppe, Tempo), EFX (Form, Größe, Lampen), Sammlung, Show (Spuren, Einträge, Marker, Raster und `playback`: läuft/pausiert, Position, was gerade läuft, nächster Wechsel); `notes` = Notiz |
| `list_songs` (`folder`, `text`) / `get_song` (`id`/`title`) | Lieder: Basis, Teile mit Änderungen (Energie %, Farben je Gruppe, Kanäle, Effekte, Überblendzeit), Reihenfolge; `notes` (Lied), `parts[].notes` (Teil), `lineup` = Besetzung `[{ name, role, place, note }]` |
| `list_service_plans` | Gottesdienst-Pläne mit Punkten und Lichtstimmung |
| `list_layouts` | Layouts mit Seiten, Knöpfen, Reglern, Elementen |
| `get_live_output` | was gerade läuft, Lied, Blackout/Master, Farben je Gruppe/Lampe aus der DMX-Ausgabe |
| `find` (`query`, `kinds`, `limit`) | Suche über Lampen, Gruppen, Funktionen, Lieder (auch Teile), Paletten, Layouts, Pläne |

Ressourcen: `lightdeck://guide` (Leitfaden, Markdown), `lightdeck://overview` (Übersicht, JSON).
Vorlagen (Prompts): `plan_song` („Lied einrichten“: `title`, `mood`, `structure`), `review_project` („Projekt prüfen“).

Die Umrechnung entspricht der Oberfläche (`web/sim/qxf.js` channelRole, `web/js/scenes.js` colorOf): Farbe ohne Helligkeit
(auf den stärksten Kanal normiert), Helligkeit über den Dimmer bzw. den stärksten Farbkanal. `dimmerNotSet: true` heißt: die Lampe
hat einen Dimmer, die Szene setzt ihn aber nicht. Raum: `x` Meter von der Mitte (+ = rechts vom Publikum aus gesehen),
`z` Meter von der Stirnwand (Bühne/Altar) Richtung Publikum, `y` Höhe.

## Werkzeuge zum Anlegen (Stufe M2, nur Rolle „vorbereiten“, `readOnlyHint: false`)
| Werkzeug | Inhalt |
|---|---|
| `create_scene` | Name, Ordner, **Werte je Gruppe** (`color` hex, `intensity` %, `white`/`amber`/`uv` %, `palette`, `pan`/`tilt` Grad, `program` = benannter Bereich), Ausnahmen je Lampe, Ein-/Ausblenden. Gruppen werden als Karten der Szene gesetzt. |
| `update_scene` (destruktiv, idempotent) | Gruppen-/Lampenwerte setzen, `clearGroups`/`clearFixtures`, `removeExceptions` (Lampe wieder wie ihre Gruppe), umbenennen, Ordner, Zeiten. Teil-Szenen von Liedern abgelehnt (→ `update_song`); ist die Szene Basis eines Lieds, werden dessen Teile neu berechnet. `copy: true` = Kopie „<Name> (KI)“ anlegen und diese ändern (nötig für Szenen von Menschen). |
| `create_song` | Titel, Lied-Ordner, Basis (vorhandene Szene oder `baseValues` je Gruppe → „<Titel> (Basis)“), Teile (`kind`, `name`, `energy` in Stufen à 10 %, `groupEnergy`, `colors`, `channels` nach Rolle, `effects`, `fade`, `notes`), Reihenfolge, `notes` (Notizen für Ton und Licht), `lineup` (Besetzung: `name`, `role`, `place`, `note`). |
| `update_song` (destruktiv) | Titel, Ordner, Basis, Teile ändern/anhängen (`parts`, nach Name/ID, auch `notes` je Teil), `removeParts`, `order`, `notes` (leer = löschen), `lineup` (ersetzt die ganze Liste, `[]` = löschen); höchstens 30 Teile je Lied (auch über mehrere Änderungen). `copy: true` = Kopie „<Titel> (KI)“ (gleiche Teile/Reihenfolge/Basis, eigene Teil-Szenen und eigener Lied-Ablauf) anlegen und diese ändern. |
| `create_effect` | `matrix`: RGB-Muster auf eine Gruppe (Muster nach Name, auch Regenbogen/Farbwelle/Komet/Funkeln), Farben, `stepSeconds`, Eigenschaften, Mischmodus; `movement`: EFX für Moving Heads (Form, `size` %, `cycleSeconds`). |
| `create_cuelist` | Ablauf aus vorhandenen Funktionen mit Titel (`note`) und optionaler Notiz (`notes`, steht ab der zweiten Zeile der Schritt-Notiz), Ein-/Ausblenden, Halten (`null` = wartet auf Weiter). |
| `plan_service` | Liedliste (Text) → Gottesdienst-Ablauf wie der Planer (Lieder aus der Bibliothek, Vorschläge, gespeicherter Plan, gemerkte Stimmungen), optional fehlende Lieder anlegen. |
| `create_group` / `create_palette` | nur wenn nötig; gleiche Lampen bzw. gleiche Werte oder gleicher Name → Fehler mit dem vorhandenen Namen. |
| `rename_function` / `move_to_folder` (idempotent) | nur für KI-Angelegtes (bzw. mit der Einstellung `allowEditHuman`); Lied-Funktionen → `update_song`. |
| `delete_function` (destruktiv) | nur, was eine KI angelegt hat und noch markiert ist (aus jeder Sitzung); sonst Fehler „nur der User kann löschen“. Nie Vorhandenes von Menschen – auch nicht mit der Einstellung. |

Nicht erlaubt (kein Werkzeug): Lampen anlegen/löschen/umadressieren, Zugänge, Updates, Netzwerk, System, Projekt öffnen/ersetzen.
Jede Antwort nennt, was angelegt/geändert wurde (IDs, Namen), `warnings` (z. B. „UV – keine Lampe der Gruppe hat UV“), die
Protokoll-Nummer `change` und `seeIt` (wo man es in LightDeck sieht). Grenzen: 64 Gruppen/Lampen je Szene, 30 Teile je Lied,
100 Schritte Reihenfolge, 200 Ablauf-Schritte, je Teil 16 Farben/Energien/Kanäle und 8 Effekte, Namen 80 Zeichen, Liedliste
20 000 Zeichen; je Sitzung höchstens 300 Änderungen und 300 neue Objekte (Szenen, Abläufe, Effekte, Lieder …); im Projekt höchstens
500 von der KI angelegte, noch nicht übernommene Dinge (dann erst prüfen/übernehmen lassen).

**Eigentum (Standard):** Die KI ändert, benennt um, verschiebt und löscht nur, was eine KI angelegt hat (Markierung `aiCreated`,
aus jeder Sitzung). Für Szenen und Lieder von Menschen lehnen `update_scene`/`update_song` mit einem klaren Hinweis ab und schlagen
`copy: true` vor: dann entsteht eine Kopie „<Name> (KI)“ (🤖) und nur diese wird geändert. Ein `confirm: true` des Modells zählt
nicht (das Modell bestätigt sich das selbst) – auch nicht bei `rename_function`/`move_to_folder`. Mit der Admin-Einstellung
`allowEditHuman` („KI darf auch vorhandene (von Menschen angelegte) Szenen und Lieder ändern“, Standard aus) darf die KI sie direkt
ändern – höchstens 20 verschiedene je Sitzung; löschen nie.

**Gemeinsamer Kern (keine zweite Umsetzung):** Die Rechnungen liegen als ES-Module ohne DOM in `web/js/core/`:
`colorcore.js` (Farbe ↔ Kanäle, Farbrad, Weiß/Amber/UV, Bereiche), `scenecore.js` (Werte je Gruppe → Szene wie der Szenen-Editor),
`songcore.js` (Teil-Szenen, Lied in QLC+ abbilden – als Generator, der API-Aufrufe liefert), `plancore.js` (Planer). Die Oberfläche
(`songs.js`, `scenes.js`, `service.js`, `caps.js`, `sim/qxf.js`, `sim/functions.js`) importiert sie; der Server lädt sie mit
QJSEngine (`importModule`) aus dem Web-Ordner und treibt den Generator mit der API v2 – im Browser treibt ihn `await api.call`.
Darum: Sprachumfang von Qt 6.4 (kein Objekt-Spread, kein `||=`, kein `flatMap` …, siehe Kopf von `colorcore.js`). Namen bildet der
Server auf Deutsch („Lied: …“, „Lieder/…“), wie die Oberfläche in der Grundsprache.

## Sicherung, Protokoll, Rückgängig, Markierung
- **Sicherung:** vor der ersten Änderung einer MCP-Sitzung `ki-<Datum>-<Zeit>-<ms>.json` (bei Gleichstand mit Nummer, also je
  Sitzung eine eigene Datei; wie ☰ › Projekte › Sicherungen, mit dem offenen Projekt; in der Liste „🤖 vor KI-Änderung“). Schlägt
  sie fehl, ändert die KI nichts. Beim Aufräumen (je Art die neuesten 10) bleiben `ki-…`-Sicherungen, auf die das Protokoll einer
  Sitzung noch verweist. Fehlt eine trotzdem (von Hand gelöscht), zeigt das Protokoll statt „⟲ Sitzung zurücknehmen“ einen Hinweis
  (`backupExists: false`).
- **Protokoll** (`mcp.changes.get`, im Speicher, höchstens 500 Einträge): Zeit, Sitzung, Programm, Werkzeug, deutsche Kurzbeschreibung
  (die Oberfläche übersetzt sie), angelegte/geänderte Funktionen und Lieder, Notiz. Zusätzlich im Admin-Protokoll (`mcp.change`).
- **Rückgängig je Eintrag** (`mcp.changes.undo`, Admin): Szenen auf die alten Werte/Namen/Ordner/Gruppen, Lied-Einträge auf den alten
  Stand (danach neu berechnet), Plan entfernen und gemerkte Stimmungen zurück, Umbenennen/Verschieben zurück; Angelegtes löschen –
  **nur**, wenn es noch die Markierung genau dieses Eintrags (bzw. bei Lied-Funktionen derselben Sitzung) trägt und die Art stimmt.
  Was ein Mensch übernommen oder geändert hat (oder eine inzwischen neu vergebene Nummer), bleibt und steht in der Notiz.
  Geändertes (Szene, Name, Ordner, Lied-Eintrag) wird nur zurückgesetzt, wenn es noch genau so ist wie nach der KI-Änderung
  (Fingerabdruck beim Schreiben gemerkt); sonst bleibt es und die Notiz sagt „Wurde danach geändert – nicht zurückgesetzt: …“.
  `delete_function` ist nicht einzeln rücknehmbar (nur über die Sitzung).
- **Ganze Sitzung** (`mcp.session.revert`, Admin, Rückfrage in der Oberfläche): lädt das Projekt aus der Sitzungs-Sicherung.
- **Markierung** `project.extra` „aiCreated“ `{ functions: { "<id>": { session, client, time, entry } }, songs: { … } }`; 🤖 in
  Auswahlfeldern (`fnselect.js`), Szenen- und Liederliste; „✓ übernehmen“ im Szenen-/Lied-Editor und „✓ Alles übernehmen“ im
  Protokoll entfernen sie, ebenso jede Änderung einer Funktion durch einen Menschen über die API v2 (`scene.values.set`,
  `function.rename`, `chaser.steps.set` …). Nicht im Namen der Funktion.
- **Oberfläche:** ☰ › Zugang & PINs › 🤖 KI-Assistent › „Änderungen durch die KI“ (je Sitzung, neueste zuerst, ↺ je Eintrag,
  ⟲ Sitzung zurücknehmen); Hinweis oben auf allen Geräten bei jeder KI-Änderung.

## Werkzeuge zum Ansehen (Stufe M3)
| Werkzeug | Inhalt |
|---|---|
| `render_plan` (`scene` \| `song` + `part`, `labels`) | **2D-Grundriss als PNG** (1024 px breit, meist 30–100 KB), vom Server gezeichnet (QPainter in ein QImage, geht offscreen auf dem Pi): Raum und Objekte aus `project.extra` „simulator“ (Bühne oben, Publikum unten, links/rechts vom Publikum aus), Lampen an ihrem Platz in Farbe/Helligkeit, Lichtfleck am Zielpunkt bzw. unter der Lampe, Kegel angedeutet (Farben addieren sich), Legende mit Gruppen, Hinweise, Maßstab; Lampen ohne Platz in einer Reihe unter dem Raum. Ohne `scene`/`song`: aktuelle Ausgabe. Antwort: MCP-Bild-Inhalt `{ type: "image", data, mimeType: "image/png" }` + Text (Titel, Größe, `positions` je Lampe in Pixeln, Hinweise). |
| `describe_look` (gleiche Angaben) | Text: je Bereich (vorne/Mitte/hinten × links/Mitte/rechts, wie `fixturePlace`) und je Gruppe Farbe in Worten + Helligkeit (`red 50 %`, `warm white 80 %`, `off`, „2 of 4 on“), wohin Moving Heads zeigen; zusätzlich als Liste (`areas`, `groups` mit Farbe hex). |
| `render_3d` (gleiche Angaben, `camera`: `front`/`top`/`side`) | **3D-Bild über einen offenen Browser**: Ereignis `mcp.snapshot.request { id, camera, live, universes }` an alle Geräte; ein sichtbares Gerät (kein Kiosk, Seite im Vordergrund; Handys warten 1,5 s, Tablets 0,5 s, damit ein PC zuerst antwortet) zeichnet die 3D-Ansicht (`sim/stage.js`) mit den Werten unsichtbar in einen eigenen Canvas 1024 × 640 – die Live-Ansicht bleibt, nichts wird gestartet – und antwortet mit `mcp.snapshot.reply`. Das erste Bild gilt, `mcp.snapshot.done` beendet die Anfrage überall. Die MCP-Antwort wartet ohne den Server anzuhalten; ohne Browser sofort, nach 8 s ohne Antwort mit Fehler und Hinweis auf `render_plan`. |
| `preview_live` (Rolle „vorbereiten“, `scene` \| `song` + `part`, `seconds` 10–300, Standard 120) | Szene bzw. Lied-Teil (mit Effekten: dessen Kollektion) **auf den echten Lampen** einschalten – nur mit dem Schalter `allowPreview` („KI darf zum Ansehen Licht einschalten“, Standard aus), **nie während ein Gottesdienst-Ablauf oder ein Lied live läuft** (Lied-Ablauf läuft, oder ein Ablauf aus dem Planer bzw. mit Liedern). Endet von selbst nach `seconds`, sofort, wenn ein Gottesdienst/Lied startet, der Schalter oder MCP ausgeht oder jemand die Funktion stoppt. Steht im Protokoll (nicht rückgängig, ändert nichts am Projekt), Hinweis „🤖 KI zeigt gerade: …“ mit ■ Stopp auf allen Geräten. Eine neue Vorschau ersetzt die alte. |
| `stop_preview` (Rolle „vorbereiten“) | schaltet die Vorschau wieder aus. |

Bilder und Beschreibung rechnen aus den Werten (gleiche Umrechnung DMX → Farbe/% wie `get_scene`); ein Lied-Teil ohne eigene
Änderungen zeigt die Basis, Effekte eines Teils sind im Bild nicht zu sehen (Hinweis). Hat eine Lampe einen Dimmer, den die Szene
nicht setzt, ist sie dunkel (wie auf den echten Lampen, Hinweis).

## Beispiele
Claude Code verbinden (Befehl steht fertig in der Oberfläche):
```
claude mcp add --transport http lightdeck http://192.168.1.20:9999/mcp --header "Authorization: Bearer ldc_…"
```
Von Hand:
```
curl -s http://192.168.1.20:9999/mcp -H "Authorization: Bearer ldc_…" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_scene","arguments":{"name":"Blau warm"}}}'
```
Antwort (gekürzt): `{"groups":[{"group":"Alle RGB","fixtures":4,"values":{"color":"#0040ff","intensity":100,"white":0}}],"fixtures":[] …}`

Anlegen (Rolle „vorbereiten“):
```
{"name":"create_scene","arguments":{"name":"Predigt warm","folder":"Szenen/Gottesdienst",
  "groups":[{"group":"Front","color":"#ffd8a0","intensity":75},{"group":"Seiten","color":"#3050ff","intensity":30}]}}
{"name":"create_song","arguments":{"title":"Großer Gott","base":"Predigt warm","parts":[
  {"kind":"verse","name":"Strophe"},{"kind":"chorus","name":"Refrain","energy":2,"colors":[{"group":"Seiten","color":"#ff8800"}]}],
  "order":["Strophe","Refrain","Strophe","Refrain"]}}
```

## Tests
- `lightdeck/tests/mcp.test.mjs` (Lesen) und `mcp_write.test.mjs` (Anlegen: Rechte, Werte wie der Szenen-Editor aus dem
  gemeinsamen Kern, Warnungen, Lied wie Einrichten › Lieder – im Test mit demselben Kern über die API v2 gebaut und verglichen –,
  Effekte, Planer, Duplikate, Löschen nur Eigenes, Sicherung, Protokoll, Rückgängig, Markierung, Sitzung zurücknehmen); beide laufen
  in `lightdeck/dev/test-api.sh` und in der CI vor `api_v2.test.mjs`.
- Browser-Schritte „Zugang › KI-Assistent (MCP)“ und „KI-Assistent (MCP Stufe 2)“ (Hinweis, 🤖, „✓ übernehmen“, Protokoll mit ↺)
  in `web_live.test.mjs`.
- `lightdeck/tests/mcp_view.test.mjs` (Ansehen: PNG gültig und 1024 px breit, rote Szene → rote Pixel an den Lampen, Lichtfleck am
  Zielpunkt, aus = dunkel, aktuelle Ausgabe; Text mit Bereichen/Gruppen/Lied-Teil; `render_3d` ohne Browser, mit „Browser“ über die
  API v2, Wartezeit; `preview_live` Schalter aus/an, nie während ein Lied läuft, Stopp, endet von selbst), in `test-api.sh` und CI.
- Browser-Schritt „KI-Assistent (MCP Stufe 3)“ in `web_live.test.mjs`: `render_3d` mit der echten 3D-Ansicht der offenen Seite,
  Hinweis „KI zeigt gerade …“ mit Stopp, Schalter in ☰ › Zugang & PINs.
- Gegenprobe mit dem offiziellen SDK-Client: `node lightdeck/dev/mcp-sdk-check.mjs` (lädt `@modelcontextprotocol/sdk` nach
  `/tmp/ldc-mcp-sdk`, keine Abhängigkeit des Projekts; Bild-Werkzeug `render_plan` und `describe_look`; ohne eigenen Schlüssel auch
  ein Schreib-Aufruf mit Rücknahme).

## Notizen (Ton, Licht, Besetzung)

- **Schritt eines Ablaufs:** QLC+ kennt je Schritt nur ein Notizfeld. LightDeck nutzt: erste Zeile = Titel (z. B. „Evangelium“, der Planer
  schreibt den Liedtitel hinein), alle weiteren Zeilen = Notiz. `get_cuelist` liefert beides getrennt (`note`, `notes`), `create_cuelist`
  nimmt beides an.
- **Lied:** `notes` (Text), `parts[].notes` (Text je Teil), `lineup` = `[{ name, role, place, note }]` – im Projekt unter „songs“.
- **Funktion:** `notes` in `get_scene`, `get_cuelist`, `get_effect` – im Projekt unter „fnNotes“ (`{ "<Funktions-ID>": "Text" }`),
  im Browser „📝 Notiz“ im jeweiligen Editor. Schreiben über MCP gibt es dafür (noch) nicht.
