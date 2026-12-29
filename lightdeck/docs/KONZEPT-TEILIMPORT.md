# Teil-Import aus Projektdateien und Geräte-Bibliothek

Stand 2026-12-27. Ticket „Teil-Import aus Projektdateien und Geräte-Bibliothek (Lampentypen, Lieder)“.

## Teil-Import (Projekte › „⊕ Aus anderem Projekt übernehmen“)

Oberfläche `web/js/projectmerge.js`, Server `server/ldcapi_merge.cpp` (QLC+-Teil) und `server/ldcmergeextra.cpp` (LightDeck-Daten).

1. **Auswahl:** Baum mit Häkchen je Eintrag, je Art „alle“/„keine“ und Suche. Arten: Lieder, Layouts, gespeicherte Abläufe (Pläne),
   Szenen, Abläufe/Cue-Listen, Sequenzen, RGB-Muster, EFX, Kollektionen, Shows, Skripte, Audio/Video, Paletten, Lampen, Gruppen,
   Kanalgruppen, Raum-Objekte, Licht nach Musik.
2. **Abhängigkeiten** kommen automatisch dazu und sind gesperrt („gebraucht von …“), solange etwas Gewähltes sie braucht:
   - Plan → Plan-Ablauf und Stimmungen → Lieder, deren Lied-Ablauf darin vorkommt
   - Lied → Basis, Teil-Szenen, Kollektionen, Effekte, Lied-Ablauf, Gruppen/Lampen der Änderungen
   - Layout → Funktionen der Kacheln (fn, fns), Lampen/Gruppen der Fader, Kanalgruppe des Kanäle-Faders
   - Funktion → Unterfunktionen (Chaser-Schritte, Kollektion, Show-Spuren, Skript-IDs), Sequenz → gebundene Szene, Lampen,
     Gruppen, Paletten, Kanalgruppen der Szene; Gruppe/Kanalgruppe → ihre Lampen
   Der Server vervollständigt die Auswahl genauso (`autoAdded`), der Client zeigt es nur an.
3. **Konflikte** (Schritt „Weiter ›“):
   - gleicher Name: umbenennen „ (2)“ (Standard) / vorhandenes benutzen / ersetzen. Ersetzen gibt es für Funktionen gleicher Art
     (nicht Shows; nicht, wenn sie sich danach selbst enthielten) sowie Lieder, Layouts und Pläne. „Vorhandenes benutzen“ nimmt
     nichts von dem mit, was der Eintrag sonst bräuchte.
   - Lampen: neu an der alten Adresse bzw. nächste freie (nie im Vorrat), neu in den Vorrat (`fixture.pool`-Universe ohne Ausgang)
     oder eine vorhandene Lampe gleichen Typs und Modus benutzen (Vorschlag bei gleichem Namen).
   - Gerätetypen aus der Datei: je Typ „💾 auf dem Gerät speichern“ (Standard an; nur Admins – für Techniker ignoriert der Server
     `installDefinitions`, die Lampen werden dann „Generic“). Höchstens 50 je Datei, Hersteller/Modell müssen zum Inhalt passen,
     eine vorhandene Datei gleichen Namens wird nie überschrieben.
   - Zusammenfassung vor dem Übernehmen.
4. **IDs umschreiben:** Funktionen, Lampen, Gruppen, Kanalgruppen über die Zuordnungen des Imports; Lieder-, Layout-, Plan- und
   Objekt-IDs werden neu vergeben, wenn es sie im Projekt schon gibt. Nicht Übernommenes fällt aus den Verweisen weg.
   Automatisch mit: Raum-Position neuer Lampen, Show-Marker/-Raster/-Spuren neuer Shows, Notizen neuer Funktionen, feste Werte
   neuer Kanalgruppen.

### Rückgängig

- Lampen, Gruppen, Paletten und neue Funktionen sind **ein** Schritt in ☰ › Rückgängig (TardisGroup).
- Nicht im Rückgängig von QLC+: Kanalgruppen (QLC+ kennt dafür keine Aktion), ersetzte Funktionen (Inhalt wird an Ort und Stelle
  ersetzt) und die LightDeck-Daten (project.extra). Dafür liefert `project.merge` `extraBefore` (alter Stand der geänderten
  Schlüssel) und `extraRevs`; der Knopf „↶ Übernahme zurücknehmen“ im Ergebnis ruft `project.undo` (nur wenn `undoable`) und setzt
  die Schlüssel mit `ifRev` zurück – wurde ein Schlüssel inzwischen anderswo geändert, bleibt er und es kommt ein Hinweis.
  `project.merge` liefert dazu `undoGroup` (Kennung des TardisGroup-Schritts); der Knopf ruft `project.undo {group}`. Das nimmt nur
  genau diesen Schritt zurück: ist er nicht mehr der letzte (jemand anderes hat inzwischen etwas geändert, auch auf einem anderen
  Gerät) oder wartet noch eine Änderung, lehnt der Server mit `conflict` ab und es wird nichts zurückgenommen (seit 2026-12-28;
  vorher traf `project.undo` den jeweils letzten Schritt, auch einen fremden). `extraBefore` kommt ohne Felder mit Geheimnis-Namen zurück.

### Feindliche Dateien

- Datei höchstens 64 MB (WebSocket-Nachricht ohnehin höchstens 4 MB), LightDeck-Abschnitt höchstens 8 MB, muss ein JSON-Objekt sein.
- Vor dem Laden grob gezählt: höchstens 10 000 Lampen, 20 000 Funktionen, 200 000 Schritte; Lampen nur in Universe 1–64.
  Nach dem Laden zusätzlich 2 000 Gruppen/Kanalgruppen, 5 000 Paletten.
- Verschachtelung (Ablauf → Ablauf → …) höchstens 200 tief (Rest mit Hinweis weggelassen), Hüllen der Pläne zusammen höchstens
  200 000 Funktionen; Skript-Verweise auf nicht Übernommenes werden ungültig (4294967295), nie eine fremde ID.
- `fixtureMap` nur auf Lampen mit gleicher Kanalzahl.
- Der API-Test misst die Zeiten (lokal: Vorschau 1000 Lieder ~20 ms, 3,6-MB-Abschnitt ~0,2 s, Kette mit 300 Abläufen ~0,15 s,
  Abweisung ungültiges Universe ~1 ms; Grenze im Test 5 s bzw. 1 s). Nachrichten über 4 MB testet er hier nicht: Die weist schon
  die Verbindung ab, und unter Windows blockierte Qt danach 50–80 s (UPSTREAM-KANDIDATEN Nr. 7) – das ließ den Windows-Lauf
  rot werden (2026-12-27). Seit 2026-12-28 trennt die Prüfung am Frame-Kopf sofort; geprüft im Schritt „Fehler: unbekannte Methode …“
  (u. a. Admin mit 5 MB JSON wie hier, andere Verbindungen antworten innerhalb von 2 s).
- Gelesen werden höchstens 1 000 Lieder, 200 Layouts (100 Seiten, 1 000 Elemente je Seite), 500 Pläne, 2 000 Raum-Objekte,
  200 3D-Modelle, 256 Regeln für Licht nach Musik, 500 IDs je Liste. IDs nur als Zahl oder Ziffern-Text, Einträge-IDs ohne Leerraum
  (≤ 64 Zeichen). Felder mit Geheimnis-Namen werden entfernt (`LdcProjectData::scrubSecrets`). Jeder geänderte Schlüssel ≤ 2 MB.

## Geräte-Bibliothek

Vorerst nur Lampentypen und Lieder (Entscheidung Niklas, 2026-12-27).

### Lampentypen (Einrichten › Gerätetypen)

- Herkunft: Alle / Mitgeliefert / 💾 Auf diesem Gerät (`library.search` mit `user: true|false`).
- „Nur im Projekt“: Gerätetypen im Abschnitt `<LightDeckFixtureDefs>` der Datei des laufenden Projekts bzw. einer gewählten .qxw
  (⋯ › „Gerätetypen aus Projektdatei …“), die hier fehlen → „💾 Auf dem Gerät speichern“ (`library.definition.project`, Techniker;
  `library.definition.install`, Admin). Im Teil-Import je Typ wählbar (`installDefinitions` als Liste).
- Löschen (Admin, nur wenn keine Lampe des laufenden Projekts den Typ nutzt): vorher `library.definition.usage` – Warnung mit den
  gespeicherten Projekten, die den Typ benutzen (höchstens 500 Dateien / 256 MB werden durchsucht).

### Lieder (Einrichten › Lieder)

- Ablage `~/.qlcplus/lightdeck-library/songs/<Name>.ldcsong` im Format des Lied-Exports (`songtransfer.js`), Datum = Dateizeit.
- `library.songs.list/get/put` ab Techniker, `put` mit `overwrite`, `rename` und `delete` nur Admin.
- Name → Dateiname: nur Buchstaben, Ziffern und ` ._()',&!+-` (Rest wird „-“), ≤ 80 Zeichen, keine Pfade, keine Verknüpfungen.
  Unter Windows reservierte Namen (CON, NUL, COM1 …) sind gesperrt. Je Datei ≤ 3,5 MB, höchstens 50 Lieder je Datei, 200 Dateien,
  20 MB gesamt (die Bibliothek ist Teil jeder Sicherung des Geräts).
- „⬆ In die Bibliothek“ (⋯ am Lied) und „⬇ Aus der Bibliothek einfügen …“ (Liste mit Suche, Vorschau der Teile, Umbenennen/Löschen
  für Admins); eingefügt wird über den Dialog „Lied importieren“ (Lampen zuordnen oder neu anlegen).
- Die Bibliothek gehört dem Gerät: nicht in `project.export`/Projektdateien, aber in der Sicherung des Geräts (`system.backup` ›
  `library.songs`, `system.restore` prüft Namen und Inhalt wie `put`). Weil die Sicherung damit größer als eine WebSocket-Nachricht
  (4 MB) werden kann, laden Herunterladen und Einspielen über HTTP (`GET /api/v2/backup`, `POST /api/v2/backup/restore`, bis 64 MB,
  nur Admin); automatische Sicherungen spielt `system.restore {name}` direkt auf dem Gerät ein.

## Projekt-Vorlagen (Paket 4, 2026-12-29)

- Datei `.ldctemplate` = ZIP ohne Kompression: `template.json` (Format `lightdeck-template`, Version 1, Titel, Beschreibung, Autor,
  Datum, Gerätetypen), `project.qxw`, optional `preview.jpg`/`.png`. Gebaut und geprüft im Server (`server/ldcapi_template.cpp`):
  `project.template.export` (Techniker; `share: true` legt die Datei 30 Minuten unter `/api/v2/template/<Zufall>` ab, höchstens 5,
  nur der SHA-256 des Zufalls im Speicher; `project.template.unshare`), `project.template.read` (Techniker).
- Inhalt nur: Lampen, Gruppen, Kanalgruppen, Paletten, Funktionen (ohne Skripte und Audio/Video), Universes nur mit Name/Nummer
  (keine Ein-/Ausgänge, Rückmeldungen), LightDeck-Schlüssel `songs`, `layouts`, `servicePlans`, `simulator`, `audioTriggers`,
  `colorMix` (ohne Geheimnis-Felder), `<LightDeckFixtureDefs>`. `read` bereinigt fremde Vorlagen genauso.
- Feindliche Vorlage: Datei ≤ 2,8 MB, ≤ 8 Einträge, nur die vier Namen (keine Pfade, `..`, `\`, `:`), jeder einmal, nur „stored“,
  unverschlüsselt, CRC, `template.json` ≤ 64 KB mit geprüften Typen, Bild nur JPEG/PNG ≤ 400 KB, Projekt wie beim Teil-Import grob
  gezählt; danach gelten die Grenzen von `project.merge`.
- Übernehmen über `project.merge` mit `compatible: true` in der Vorschau (je Lampe `caps` und `compatible`: passende Lampen, gleicher
  Typ zuerst) und den Zuordnungen `fixtureMap` (gleicher Typ), `fixtureConvert` (anderer Typ: Werte nach Bedeutung umgerechnet,
  `server/ldcfxconvert.cpp`) und `omitFixtures` (Lampe weglassen). Rückgängig wie oben (`undoGroup`, `extraBefore`).
