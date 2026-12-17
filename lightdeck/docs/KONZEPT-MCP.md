# Konzept: MCP-Schnittstelle – KI-Assistent bereitet Licht vor

Stand 2026-12-17, Auftrag des Users. Ziel: Ein KI-Modell (z. B. Claude) liest über **MCP** (Model Context Protocol) alles, was es zum
Helfen braucht (Lampen, Gruppen, Fähigkeiten, Paletten, Szenen, Lieder, Abläufe, Planer …), und legt auf Wunsch **Szenen, Lieder,
Lied-Teile, Abläufe** an oder ändert sie – nach Best Practice (Gruppen statt Einzellampen, Paletten statt fester Werte, Basis +
Änderungen bei Liedern), damit Menschen es danach leicht weiter bearbeiten können. Jede Änderung ist **protokolliert und
rückgängig zu machen**, vorher wird automatisch gesichert.

Einsatz: **Vorbereitung zu Hause** (PC/Pi im Heimnetz) bzw. bei Gemeinden mit Internet. Auf dem öffentlichen Web-Server (Demo)
bleibt MCP aus. Standard: **aus**.

---

## 1. Wie die KI verbunden wird
- MCP über **HTTP** direkt im LightDeck-Server: `POST http://<gerät>:9999/mcp` (JSON-RPC 2.0, „Streamable HTTP“ der MCP-Spezifikation,
  Antworten als JSON). Kein zusätzliches Programm auf dem Pi nötig.
- **Anmeldung:** eigener **MCP-Schlüssel** (Bearer-Token), in Einrichten erzeugt/widerrufen; mit Rolle **„nur lesen“** oder
  **„vorbereiten“** (Techniker-Rechte ohne Admin: keine Zugänge, Updates, Netzwerk, Neustart).
- **Einrichten › Zugang › KI-Assistent (MCP):** Schalter an/aus, Schlüssel, Rolle, Anleitung zum Kopieren:
  - Claude Code: `claude mcp add --transport http lightdeck http://<ip>:9999/mcp --header "Authorization: Bearer <schlüssel>"`
  - Claude Desktop / andere: gleiche Adresse + Kopfzeile (ggf. über `mcp-remote`).
  - claude.ai (Web) braucht eine öffentliche HTTPS-Adresse mit OAuth – nicht Teil der ersten Stufe (Frage 1).
- Nur aus dem eigenen Netz (wie die Oberfläche); Grenzen gegen Überlastung (Anfragen/Minute, Größe).

## 2. Was die KI lesen kann (Werkzeuge „get_…“ bzw. MCP-Ressourcen)
- `overview` – Projekt in Kürze: Lampen nach Typ, Gruppen (mit Untergruppen), Paletten, Anzahl Szenen/Abläufe/Lieder, Raum ja/nein,
  **Hinweise zur Arbeitsweise** (Best Practice, s. 4).
- `fixtures` – Lampen mit Typ, Modus, Kanälen und **was sie können** (RGB/W/A/UV, Dimmer, Pan/Tilt, Farbrad, Programme/Caps),
  Platz im Raum (links/rechts/vorne/hinten, Höhe).
- `groups`, `palettes`, `scenes` (mit Werten **als Farben/Prozent je Gruppe/Lampe**, nicht nur DMX), `cuelists`, `effects`
  (RGB-Muster, Bewegungen), `songs` (Basis, Teile, Änderungen, Reihenfolge), `service_plans`, `layouts` (welche Knöpfe).
- `find` – Suche über alles (Name, Ordner).
- Werte werden **verständlich** geliefert: `#ff8800` + Helligkeit %, Weiß/Amber/UV in %, Positionen in Grad, Programme mit Namen.

## 3. Was die KI anlegen/ändern kann (Werkzeuge „create_…“, „update_…“)
Hohe, sinnvolle Bausteine statt roher DMX-Werte:
- `create_scene` – Name, Ordner, **Werte je Gruppe** (Farbe, Helligkeit, W/A/UV, Palette, Position, Programm) und nur als
  Ausnahme je Lampe; LightDeck rechnet in Kanäle um (wie der Szenen-Editor).
- `update_scene` – Gruppen/Lampen ändern, Ausnahmen entfernen.
- `create_song` / `update_song` – Titel, Ordner, **Basis** (vorhandene oder neue Szene), **Teile** (Art, Name, Farbe, Änderungen:
  Energie je Gruppe, Farbe je Gruppe, Kanäle, Effekte, Überblendzeit), **Reihenfolge**. Berechnet Teil-Szenen und Lied-Ablauf
  genau wie Einrichten › Lieder (gleiche Logik, s. 7).
- `create_effect` – RGB-Muster (Regenbogen, Farbwelle, Komet, Funkeln …) auf eine Gruppe mit Farben/Tempo; Bewegung für Moving Heads.
- `create_cuelist` / Planer: `plan_service` – Liedliste → Gottesdienst-Ablauf (wie der Planer, mit Liedern aus der Bibliothek).
- `create_group`, `create_palette` – nur wenn sinnvoll (Werkzeug-Beschreibung sagt: erst vorhandene nutzen).
- **Nicht erlaubt:** Lampen anlegen/löschen/umadressieren, Zugänge, Updates, Netzwerk, Projekt öffnen/ersetzen, System.
- Löschen nur für Dinge, die **diese KI-Sitzung selbst** angelegt hat (oder mit ausdrücklicher Bestätigung, Frage 3).

## 4. Best Practice – fest eingebaut und in den Beschreibungen
Die Werkzeug-Beschreibungen (und `overview`) erklären dem Modell, wie gute Projekte aussehen:
1. **Gruppen vor Einzellampen** („Alle RGB“ statt 12 Lampen einzeln); Ausnahmen nur, wo nötig.
2. **Vorhandenes wiederverwenden** (Szenen, Paletten, Gruppen) statt Duplikate; vorher `find`.
3. **Lieder = Basis + Änderungen**; Teile nur mit dem, was sich ändert.
4. **Sprechende Namen und Ordner** („Lieder/Advent“, „Szenen/Gottesdienst“), Präfix nur wo üblich.
5. Farben passend zu den Lampen (kein UV auf Lampen ohne UV; Weiß-Kanal für Weißtöne nutzen).
6. Ruhige Gottesdienst-Grundstimmung, Effekte sparsam; Helligkeit für Kamera/Livestream bedenken.
Zusätzlich prüft der Server: Werte an Gruppen, deren Lampen den Kanal nicht haben, gibt eine Warnung zurück.

## 5. Sicherheit: Sicherung, Protokoll, Rückgängig
- **Vor der ersten Änderung** einer MCP-Sitzung: automatische **Sicherung** des Projekts (wie Einrichten › Sicherungen), Name
  „vor KI-Änderung <Datum Uhrzeit>“.
- **MCP-Protokoll** (Einrichten › Zugang › KI-Assistent): jede Änderung mit Zeit, Werkzeug, Kurzbeschreibung, betroffenen Funktionen.
- **Rückgängig:** je Eintrag (über QLC+-Rückgängig bzw. gezielt die angelegte Funktion löschen/zurücksetzen) und „**alles aus
  dieser Sitzung zurücknehmen**“ (Sicherung zurückspielen – mit Rückfrage).
- Alles, was die KI anlegt, bekommt eine **Markierung** (Ordner „KI“ oder Kennzeichen „🤖 von KI“, bis ein Mensch es übernimmt) – Frage 3.
- **Live-Ausgabe:** Lesen der aktuellen Ausgabe ja; Licht **einschalten** nur, wenn erlaubt (Schalter „KI darf zum Ansehen Licht
  starten“, Standard aus; nie während ein Gottesdienst-Ablauf läuft).

## 6. „Wie sieht es aus?“
- **Bild vom Raum (2D-Grundriss)** – vom Server selbst gezeichnet (PNG): Raum, Lampen in ihrer Farbe/Helligkeit, Lichtkegel
  angedeutet. Geht immer, auch ohne Browser. Für eine **Szene/einen Lied-Teil** auch **ohne sie zu starten** (aus den Werten gerechnet).
- **3D-Bild** – wenn ein Browser mit LightDeck offen ist, kann der Server ihn bitten, ein Bild der 3D-Ansicht zu schicken
  (gleiches Licht, gewählter Blickwinkel). Fallback: 2D.
- Zusätzlich **Text-Beschreibung** („vorne warmweiß 80 %, Seiten blau 40 %, hinten aus“), damit auch Modelle ohne Bildverständnis
  urteilen können.
- Und natürlich: der Mensch schaut nach und gibt Korrekturen (Normalfall).

## 7. Technik
- Neue Datei `lightdeck/server/ldcmcp.cpp`: HTTP-Endpunkt `/mcp`, JSON-RPC (`initialize`, `tools/list`, `tools/call`,
  `resources/list`, `resources/read`, `prompts/list`), Werkzeuge rufen intern die vorhandene API v2 (gleiche Rechte, gleiche Logik).
- **Lied-/Szenen-Logik nur einmal:** die Berechnung der Teil-Szenen (heute in `songs.js`) und „Werte je Gruppe → Kanäle“
  (Szenen-Editor) kommen in ein reines JS-Modul ohne DOM, das der Browser **und** der Server (QJSEngine, wie bei Skripten) benutzen.
- Bilder: `QPainter` in ein `QImage` (offscreen geht auf dem Pi) → PNG, als MCP-Bild-Inhalt.
- Tests: MCP-Aufrufe in `api_v2.test.mjs` (initialize, tools/list, lesen, anlegen, Protokoll, Rückgängig, Rechte, aus = 404),
  ein Durchlauf mit dem offiziellen MCP-Inspector/SDK-Client als Gegenprobe.

## 8. Stufen
1. **M1 Lesen:** Schalter, Schlüssel, `/mcp`, alle Lese-Werkzeuge, Best-Practice-Text, Anleitung für Claude Code.
2. **M2 Anlegen:** Szenen, Lieder (gemeinsame Logik), Effekte, Planer; Sicherung, Protokoll, Rückgängig, Markierung.
3. **M3 Ansehen:** 2D-Bild, Text-Beschreibung, optional 3D-Bild über offenen Browser, optional Licht zum Ansehen starten.

## Offene Fragen an den User
1. Mit welchem Programm willst du dich verbinden (Claude Code, Claude Desktop, claude.ai im Browser, anderes)?
2. Sollen KI-Änderungen sofort gelten (mit Sicherung + Protokoll + Rückgängig) oder erst als **Vorschlag**, den du in LightDeck annimmst?
3. Darf die KI zum Ansehen Licht einschalten (zu Hause), oder nur Daten und Bilder?
4. Bilder: reicht der 2D-Grundriss vom Server, oder soll auch das 3D-Bild über einen offenen Browser kommen?

## Stand (2026-12-17)
- **M1 Lesen: umgesetzt** – `POST /mcp` (Streamable HTTP, JSON), Schalter (Standard aus), Schlüssel (einmal sichtbar, nur Hash
  gespeichert, widerrufbar), Rolle gespeichert, 15 Lese-Werkzeuge, Leitfaden (`instructions`, `get_overview`, Ressource),
  Vorlagen `plan_song`/`review_project`, Oberfläche in ☰ › Zugang & PINs, Tests (`mcp.test.mjs`, Browser-Schritt, SDK-Gegenprobe).
  Beschreibung: `MCP.md`. Abweichung von 7.: die Werkzeuge rufen die API v2 intern (`LdcApi::callInternal`) bzw. lesen direkt;
  Einstellungen in `lightdeck-mcp.json` statt in der Anmeldedatei.
- **M2 Anlegen: umgesetzt** – 12 Schreib-Werkzeuge (nur Rolle „vorbereiten“, API v2 mit Techniker-Rechten): `create_scene`,
  `update_scene`, `create_song`, `update_song`, `create_effect`, `create_cuelist`, `plan_service`, `create_group`, `create_palette`,
  `rename_function`, `move_to_folder`, `delete_function`. **Gemeinsame Logik** wie in 7. vorgesehen: `web/js/core/` (`colorcore`,
  `scenecore`, `songcore`, `plancore`) – die Oberfläche importiert die Module, der Server lädt sie mit QJSEngine; das Abbilden eines
  Lieds ist ein Generator, der API-Aufrufe liefert (Browser: `await api.call`, Server: API v2 direkt). Sicherung „ki-…“ vor der ersten
  Änderung je Sitzung, Protokoll mit Rückgängig je Eintrag und „Sitzung zurücknehmen“, Markierung `aiCreated` mit 🤖 und
  „✓ übernehmen“, Hinweis auf allen Geräten. Beschreibung: `MCP.md`. Tests: `mcp_write.test.mjs`, Browser-Schritt, SDK-Gegenprobe
  mit Schreib-Aufruf.
  Abweichungen/Grenzen: Protokoll nur im Speicher (nach einem Neustart weg – die Sicherungen bleiben); vom Server angelegte Namen
  sind deutsch („Lied: …“); Gelöschtes (`delete_function`) kommt nur über die Sitzung zurück.
- **Nachbesserung nach Sicherheitsprüfung (2026-12-17):** die KI ändert nur KI-Angelegtes; Szenen/Lieder von Menschen nur als Kopie
  „(KI)“ (`copy: true`) oder mit der Admin-Einstellung „KI darf auch vorhandene … ändern“ (Standard aus, höchstens 20 je Sitzung),
  `confirm` des Modells zählt nicht mehr; Schreiben nur in von `initialize` vergebenen Sitzungen; eindeutige Sicherungsnamen, vom
  Protokoll benutzte Sicherungen bleiben beim Aufräumen; Rückgängig überspringt danach Geändertes; Begrenzung erst nach dem
  Schlüssel (vorher nur Fehlversuche); Obergrenzen für angelegte Objekte, Teile je Lied, innere Listen, Rechenzeit des JS-Kerns.
- **M3 Ansehen: umgesetzt** – `render_plan` (2D-Grundriss als PNG vom Server, QPainter, auch für Szene/Lied-Teil ohne Starten),
  `describe_look` (Text je Bereich und Gruppe), `render_3d` (3D-Bild über einen offenen Browser: Ereignis an alle Geräte, das erste
  sichtbare antwortet, Handys warten; ohne Browser/nach 8 s Fehler mit Hinweis auf `render_plan`), `preview_live`/`stop_preview`
  (nur mit Schalter „KI darf zum Ansehen Licht einschalten“, Standard aus; nie während Gottesdienst-Ablauf oder Lied; endet von
  selbst; Protokoll; Hinweis mit Stopp auf allen Geräten). Beschreibung: `MCP.md`. Tests: `mcp_view.test.mjs`, Browser-Schritt,
  SDK-Gegenprobe mit Bild.
  Grenzen: Bilder zeigen den statischen Zustand (Effekte eines Lied-Teils nur als Hinweis); Moving Heads im Grundriss ohne
  berechneten Strahl (Text nennt Pan/Tilt); 3D-Bild nur, solange LightDeck in einem Browser offen ist.

## Entscheidungen des Users (2026-12-17)
1. Programm: **Claude Code** (Heimnetz, HTTP + Schlüssel). Claude Desktop/claude.ai später, falls gewünscht.
2. Änderungen gelten **sofort** – mit automatischer Sicherung, Protokoll, Rückgängig (einzeln/ganze Sitzung) und Markierung „🤖 von KI“.
3. Licht zum Ansehen einschalten: **nur mit Schalter** (Standard aus, nie während ein Gottesdienst-Ablauf läuft).
4. Bilder: **2D-Grundriss vom Server immer, 3D-Bild zusätzlich über einen offenen Browser**.
