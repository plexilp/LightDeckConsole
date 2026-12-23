# Konzept: Redesign – aufgeräumt, sinnvoll bunt, für Einsteiger und Profis

Stand 2026-12-20, Branch `feature/redesign` (develop bleibt, wie er ist; Merge nach develop erst auf Ansage).
Auftrag des Users (sinngemäß): Es ist inzwischen überladen. Kein getrennter „Einsteiger-Modus“, der Funktionen wegnimmt –
stattdessen: klare Wörter, klare Absprünge, sinnvolle Farben, Vorschau überall gleich, Einstellungen gebündelt,
Verbindungs-/Lade-Zustand sichtbar. Theme bleibt Schwarz/Orange, darf aber **sinnvoll bunt** werden.

---

## Leitidee: ein Gerüst, drei Tiefen (statt Modi)
Jede Seite hat dieselbe Gliederung:
1. **Das Wichtigste** (sofort sichtbar, große Knöpfe, 1–3 Hauptaktionen) – reicht Einsteigern.
2. **Mehr** (aufklappbar „Mehr Optionen“, merkt sich je Gerät, ob offen) – für Fortgeschrittene.
3. **Profi** (selten Gebrauchtes hinter „⋯“-Menü je Element) – nichts geht verloren, es liegt nur nicht im Weg.
Kein Schalter „Einfach/Experte“ nötig; wer viel braucht, klappt einmal auf, und es bleibt offen.

## 1. Farben mit Bedeutung (Farb-System)
Grundton bleibt Schwarz + Orange (Marke, Hauptaktion). Dazu je **Bereich eine Akzentfarbe**, gleich überall
(Navigation, Überschriften, Chips, Kacheln, Absprung-Links):
| Bereich | Farbe | Beispiel |
|---|---|---|
| Szenen / Farben | Orange (Marke) | Szenen-Editor, Paletten |
| Lieder | Violett | Lieder, Lied-Ansicht, 🎵-Chips |
| Abläufe / Gottesdienst / Planer | Blau | Ablauf-Liste, Planer |
| Effekte / Muster / Bewegung | Türkis | RGB-Muster, EFX |
| Shows / Zeitleiste | Pink/Magenta | Show-Editor, Show-Ansicht |
| Raum / Geräte | Grün | Raum, Geräte, Gruppen |
| System / Einstellungen | Grau | Einstellungen, Updates |
| Gefahr / Live-Eingriff | Rot | Blackout, Löschen, Notfall |
**Knopf-Stufen** (überall gleich): *Haupt* (gefüllt, Bereichsfarbe/Orange) · *Neben* (Rahmen) · *leise* (nur Text/Icon) ·
*gefährlich* (rot) · *Umschalter* (Pille mit an/aus). Höchstens **ein** Hauptknopf je Bereich sichtbar.
**Bearbeiten-Modus** im Bedienen: großer, farbiger Umschalter „✎ Bearbeiten“ (immer an derselben Stelle);
im Bearbeiten-Modus farbiger Rahmen um die ganze Fläche + Leiste „Bearbeiten – fertig ✓“, damit man nie vergisst, wo man ist.

## 2. Orientierung und Absprünge
- **Brotkrumen-Zeile** (nur Einrichten/Raum, schmal, eine Zeile): „Einrichten › Lieder › Großer Gott › Refrain“ –
  jedes Glied antippbar; links „←“ zurück (zusätzlich zur Browser-Zurück-Taste). Im Bedienen/Layout **keine** Zeile.
- **Absprung-Chips** an jedem verknüpften Ding: „Szene ‚Warm‘ ↗“ öffnet den passenden Editor.
- **Rückweg-Chip**: nach einem Absprung oben „← zurück zu ‚Großer Gott › Refrain‘“ (Kontext-Stapel), auch nach mehreren Sprüngen.
- **Einrichten-Startseite** (statt nur Liste/Dropdown): Kacheln in Bereichsfarben, gruppiert (Aufbau · Licht · Gottesdienst ·
  Übersicht), je Kachel Zahl + Kurzbeschreibung („Lieder – 27, 11 ohne Licht ⚠“). Handy: Kacheln statt Dropdown,
  oben Suche „Was möchtest du einrichten?“. PC/Tablet quer: Navigation links bleibt, Startseite als Übersicht.
- **Globale Suche/Befehlspalette** (Profi, Strg+K / 🔍): Szenen, Lieder, Abläufe, Einstellungen direkt anspringen.

## 3. Lieder: Szene direkt im Lied gestalten
- **Anspielen einheitlich oben**: Kopf des Lied-Editors: „▶ Basis anspielen“ und „▶ Teil ‚Refrain‘ anspielen“ (gewählter Teil),
  plus Vorschau-Leiste (gibt es schon); unten im Teil bleibt ▶ zusätzlich.
- **Basis direkt hier bearbeiten** („Szene im Lied“): Gruppen-Farben/Helligkeit der Basis als kompakte Karte im Lied-Editor
  (gleiche Bausteine wie der Szenen-Editor, eingebettet) – kein Seitenwechsel nötig.
- **„⧉ Kopie für dieses Lied“**: wenn die Basis-Szene von mehreren Liedern benutzt wird: mit einem Tipp eine Kopie
  „<Lied> – Basis“ anlegen, zuordnen und direkt bearbeiten (statt: springen, duplizieren, ändern, zurück, austauschen).
- **Großer Editor als Schublade**: „Im Szenen-Editor öffnen“ öffnet ihn als **Overlay/Seitenleiste** über dem Lied
  (Tablet/PC rechts, Handy von unten); „Fertig“ schließt und man ist wieder im Lied.
- Hinweis-Chips: „von 3 Liedern benutzt“, „Lied hat kein Licht ⚠“.

## 4. Einstellungen bündeln (⚙-Dialog mit Reitern)
☰ › **⚙ Einstellungen** (Menü wird kürzer). Reiter:
- **Dieses Gerät**: Sprache, Notizen anzeigen, Raumbild-Qualität, Ton/Vibration bei Tippen, Statusanzeige (Ping zeigen),
  Bildschirm wach halten, Schriftgröße.
- **Projekt**: Automatisch speichern, „Alles aus“-Ausblendzeit, Weiß/Amber mischen, Start-Funktion, Notfall-Looks.
- **Verbindung & Geräte**: QR-Code/Link für Tablets, verbundene Geräte, (Profi) Verbindungsprüfung-Zeiten.
- **Zugang**: PINs, Rollen, KI-Assistent (MCP).
- **System** (Admin): Updates, Sicherungen, Neustart, Protokoll.
Hilfe, Projekte und Schnellzugriff bleiben im Menü.

## 5. Automatisch speichern bei Änderungen
- Neuer Modus „**bei jeder Änderung**“ (zusätzlich zu „alle N Minuten“): wenige Sekunden nach der letzten Änderung wird
  gespeichert (gebündelt, nicht bei jedem Regler-Ruck), vorige Fassung bleibt als Version.
- Anzeige oben: „✓ gespeichert“ / „● ungespeichert“ / „⟳ speichert …“ (statt nur „ungespeichert – speichern“).
- Nur für benannte Projekte; unbenannt → einmal nach Namen fragen.

## 6. Status oben: Verbindung, Laden, Reaktion
- Punkt neben „LightDeck“: **grün** gut · **gelb** langsam/holprig (Antwortzeit hoch, Aussetzer, App hängt kurz) ·
  **rot** getrennt · **blau pulsierend** lädt/speichert. Antippen → kleines Feld: Ping (ms), letzte Aussetzer, verbunden seit,
  Gerätezahl, „Neu verbinden“.
- Optional (Einstellung „Ping anzeigen“): Zahl „42 ms“ neben dem Punkt.
- **Hänger-Erkennung**: misst, ob die App selbst stockt (Event-Loop-Verzögerung); dann gelb + Hinweis.

## 7. Aufräumen der Knopf-Leisten
- Kopfzeile: links Bereiche, rechts nur **Status · ✎ Bearbeiten · ☰**; Sprechen, Gruppen, Stimmung speichern, Bühne, Vollbild,
  Neuladen wandern in ein Werkzeug-Menü bzw. in die Bereiche, wo sie gebraucht werden (Frage 3).
- Lange Knopfreihen (z. B. Ablauf-Kopf: Notizen, Neuer Ablauf, Sequenz, Bearbeiten, Duplizieren, Im Planer) → **Hauptaktion +
  „⋯ Mehr“**; seltene Aktionen ins Menü.

## Stufen (Vorschlag)
**Stand:** R1 umgesetzt (2026-12-20, Branch `feature/redesign`) – Farb-Tokens und Knopf-Stufen in `lightdeck/web/css/ui.css`,
„⋯ Mehr“/🧰 in `js/overflow.js`, Status-Punkt in `js/connstate.js`; Vorher/Nachher-Bilder in `lightdeck/docs/redesign/r1/README.md`.
R2 umgesetzt (2026-12-20): ⚙ Einstellungen (`js/settings.js`, Reiter Gerät · Projekt · Verbindung & Geräte · Zugang · System,
Deep-Link `#einstellungen/<reiter>`), ☰ gekürzt; Zugang überarbeitet (Rollen-Übersicht, angemeldete Geräte, `js/access.js`);
Autospeichern „bei jeder Änderung“ als Standard mit Versionen „Autosave“/„von Hand“ (`server/ldcapi_autosave.cpp`), Anzeige oben
(`js/savestate.js`); verbundene Geräte und Sitzungen (`server/ldcapi_sessions.cpp`); Bilder in `lightdeck/docs/redesign/r2/README.md`.
R3 umgesetzt (2026-12-20): Einrichten-Startseite „⌂ Übersicht“ (ohne gemerkten Unterbereich, Kacheln je Gruppe in Bereichsfarbe mit
Zahl, Kurztext und Warnungen, Suche „Was möchtest du einrichten?“ für Kacheln und Einträge), Brotkrumen-Zeile mit ← (nur Einrichten und
Raum), Absprung-Chips (`js/jumpchip.js`: Lied → Basis/Teil-Szene/Effekte/Lied-Ablauf, Ablauf-Schritt ↗, Layout-Element → Funktion,
Szene „Benutzt von“, Gruppe → Szenen), Rückweg-Chip mit Stapel, Suche/Befehlspalette Strg+K bzw. 🧰 › 🔍 (`js/orient.js`);
Bilder in `lightdeck/docs/redesign/r3/README.md`. Nebenbei geprüft: „Ablauf sprang 20 Schritte“ (gedrosselter Testlauf) war ein Klick
des Test-Browsers auf die Zeile unter dem klebenden „Weiter“, kein Fehler im Pult (Belastungstest `dev/stress-cuego.sh`).
R4 umgesetzt (2026-12-20): Lied-Editor mit „▶ Basis anspielen“, „▶ Teil „…“ anspielen“ und ■ Stopp oben (dieselbe eine Vorschau wie
▶ Probieren im Teil); **Vorschau folgt der Basis** – andere Szene, Kopie oder geänderte Werte schalten sofort sauber um (alte Funktion
ohne Ausblenden aus, neue an; Teil neu berechnet und neu gestartet). „Szene im Lied“ (`js/songbase.js`): Basis als kompakte Karte je
Gruppe (Farbe mit W/A/UV, Helligkeit, „Ausnahmen je Lampe“ mit Kanälen) – gleiche Bausteine wie der Szenen-Editor, dafür aus
`scenes.js` nach `js/scenegroups.js` herausgelöst; „von N Liedern benutzt“, geteilte Basis gesperrt mit „ändert auch: …“ und
„⧉ Kopie für dieses Lied“ („<Lied> – Basis“ im Ordner des Lieds, zugeordnet, Teile neu berechnet, ↶ Rückgängig) bzw. „Trotzdem hier
ändern“. Großer Szenen-Editor als **Schublade** (`js/drawer.js`, allgemein: hängt ein vorhandenes Editor-Element hinein und zurück –
für R5 wiederverwendbar; Tablet/PC rechts ~60 %, Handy von unten), „✓ Fertig“ zurück ins Lied beim selben Teil. Lied-Editor nach der
Leitidee: Wichtiges sichtbar, „Mehr“ (Energie je Gruppe, Kanäle, Effekte, Teil-Notiz; Notizen & Besetzung) je Gerät gemerkt
(`js/morefold.js`), Duplizieren/Exportieren/Neu berechnen/Löschen im „⋯“; Bilder in `lightdeck/docs/redesign/r4/README.md`.
R5 umgesetzt (2026-12-20): Durchgang durch alle Seiten nach der Leitidee mit gemeinsamen Bausteinen (`js/pagekit.js`): Seitenkopf
(ein Hauptknopf, höchstens ein, zwei Nebenknöpfe, ⓘ, Zähler, **⋯ immer rechts oben**) und Editor-Kopf (Name · Hauptaktion „▶ Anspielen“ ·
⋯ rechts oben, Linie in der Bereichsfarbe) in Geräte, Gerätetypen (auch ⋯ je Modus), Gruppen, Mischpult, Szenen, RGB-Muster,
Bewegungen, Kollektionen, Paletten, Abläufe, Sequenzen, Shows, Skripte, Audio & Video, Planer, Präsentation, Alle Funktionen (⋯ je Zeile),
Zeitpläne, Raum; Seltenes (Duplizieren, Umbenennen, Exportieren, Löschen, CSV/Drucken, Start-Blickwinkel …) im ⋯ – IDs/Daten-Attribute
blieben gleich. **Mehr** (`morefold.js`, je Gerät gemerkt): Ein-/Ausblenden + Notiz (Szene), Wiederholen/Richtung/Notiz (Ablauf, Sequenz),
Mischen/Wirkt auf/Dimmer/Notiz (RGB-Muster), Frequenz/Phase/Notiz (Bewegung), Raster und Einrasten (Show), „aus einem Ablauf füllen“ +
ChurchTools (Planer), Regeln (Präsentation), Tonausgang (Audio & Video). **Leere Zustände mit Anleitung** (Karte: was ist das, 1–2 Knöpfe,
„? In der Hilfe lesen“; Knöpfe lösen über `data-proxy` den vorhandenen Knopf der Seite aus) in allen Listen, im Ablauf und im Bedienen;
„📄 Beispiel laden“ für Skripte und Zeitpläne. **ⓘ-Hinweise** (antippen statt darüberfahren, Hilfe-Link mit Thema) an Seiten und
nicht selbsterklärenden Feldern (Blind, Ein-/Ausblenden, Mischen, Mehrere Lampen, Standard-Stimmung, Master, Alles aus, Live-Abschnitte,
Raum). **Schublade** allgemein (`ctx.openFnDrawer`): ✎ im Ablauf-Schritt öffnet Szene/RGB-Muster/Bewegung/Kollektion über dem Ablauf,
Effekt-Chips im Lied-Teil ebenso. Einheitlich „▶ Anspielen“ für Vorschauen (statt „Testen“/„Probieren“). Kleine Bedienelemente im
Szenen-Editor auf ≥ 36 px (Verlauf ✕/＋, Farbpunkte 40 px, Haken 22 px). Bilder in `lightdeck/docs/redesign/r5/README.md`.
**Zustands-Rahmen** umgesetzt (2026-12-22, `js/statusframes.js`, CSS am Ende von `css/ui.css`): die Bildsprache von „Blind“ (gestrichelt =
nur darübergelegt/vorgemerkt/als Nächstes, durchgezogen = wirkt wirklich, pulsierend = läuft, sich füllend = blendet ein/aus) überall:
Übersteuerung an Lampe (Raumbild, Live › Lampen) in der Farbe des Reglers mit „gesteuert durch …“ (Darüberfahren/Antippen), violetter
Blind-Rand mit Leiste „Blind – Publikum sieht das nicht“ (Szenen-Editor blind oder geänderte Szene läuft nicht, Basis im Lied ohne
Vorschau), laufende Kacheln/Schritte/Teile pulsieren, das Nächste gestrichelt, Ein-/Ausblenden füllt den Rahmen (Zeiten aus dem Projekt),
roter Bildschirmrand bei Blackout (durchgezogen) bzw. Vorrang (gestrichelt, nur Schnellzugriff/Mischpult – Fader regeln normal; Leiste antippen → Live), Mini-Raum des nächsten Ablauf-Schritts,
Vorher/Nachher im Szenen-Editor (blind, Raumbild) und in der Basis im Lied (Vorschau, Übersteuerung „songab“), gelber Punkt an Szenen
mit Entwürfen und am Schritt-Editor, kurz aufleuchtende geänderte Lampen im Raumbild, Probleme rot gestrichelt (kein Ausgang aus
health.state, Kanäle doppelt/über 512, gelöschte Funktion). Kein neuer Server-Zustand. Bilder in `lightdeck/docs/redesign/zustaende/README.md`.
**Bedienelemente** umgesetzt (2026-12-23): Suche findet eigene Inhalte (Pläne, Gerätetypen, Layouts, Kanalgruppen, Paletten,
Zeitpläne; Art als Schild in der Bereichsfarbe, keine einzelnen Lampen; `js/orient.js`), eigenes Auswahlfeld für Navigation
(`js/uiselect.js`: Einrichten, Layout, Ablauf), eigene Rückfragen statt alert/confirm/prompt (`js/uidialog.js`, alle 118 Stellen);
Bilder in `lightdeck/docs/redesign/bedienelemente/README.md`.
R1 Farb-System + Knopf-Stufen + Kopfzeile aufräumen + Status-Punkt (sichtbarste Wirkung, wenig Risiko)
R2 Einstellungs-Dialog + Autosave „bei jeder Änderung“
R3 Orientierung: Einrichten-Startseite, Brotkrumen, Absprünge + Rückweg
R4 Lieder: Anspielen oben, Basis im Lied bearbeiten, Kopie für dieses Lied, Editor als Schublade
R5 Durchgang alle Seiten: „Das Wichtigste / Mehr / ⋯“, leere Zustände mit Anleitung, ⓘ-Hinweise
Jede Stufe: Screenshots Handy/Tablet/PC **vorher/nachher** für den User, Tests, alle Sprachen.

## Entscheidungen des Users (2026-12-20)
- **Farben:** ja, Akzentfarbe je Bereich wie in der Tabelle (Schwarz/Orange bleibt Grundton).
- **Navigation Einrichten:** **beides** – Startseite mit farbigen Kacheln + Suche **und** das Auswahlfeld oben zum schnellen
  Springen; dazu die Brotkrumen-Zeile mit ←.
- **Lieder:** alles vier – Basis direkt im Lied bearbeiten, „⧉ Kopie für dieses Lied“, großer Editor als Schublade,
  Anspielen immer oben (unten zusätzlich).
- **Kopfzeile:** nur das Nötigste (Bereiche, Status, großer farbiger „✎ Bearbeiten“, ☰); Rest ins Werkzeug-Menü bzw. dorthin,
  wo es gebraucht wird.
- **Autosave:** standardmäßig **an**, wenige Sekunden nach der letzten Änderung. Diese Stände sind **Versionen mit Kennzeichen
  „Autosave“**; ein Speichern von Hand (Projekte › Speichern) ist ein **eigener Stand ohne dieses Kennzeichen**. In der
  Versionsliste nach Uhrzeit sortiert, beide Arten wiederherstellbar – so kommt man immer zu seinem letzten eigenen Stand zurück.
- **Status:** Farbe (grün/gelb/rot/blau) + Details beim Antippen; Ping-Zahl nur, wenn in den Einstellungen eingeschaltet.
- **Reihenfolge:** R1 → R2 → R3 → R4 → R5; nach jeder Stufe Vorher/Nachher-Bilder (im Branch unter `lightdeck/docs/redesign/`).

## Nachträge des Users (2026-12-20)
- **R2 – Zugang überarbeiten und in die Einstellungen:** „Zugang & PINs“ wird ein Reiter im ⚙-Dialog: Übersicht der Rollen
  (Gast · Bediener · Techniker · Admin) mit „darf …“ und gültigem PIN/Passwort, PINs setzen/ändern/entfernen mit Erklärung,
  „ohne Anmeldung erlaubt“ klar schaltbar, angemeldete Geräte (Rolle, seit wann, abmelden), KI-Assistent (MCP) mit Protokoll,
  Admin-Protokoll.
- **R4 – Vorschau folgt der Basis:** Läuft im Lied-Editor eine Vorschau (Basis oder Teil) und man ändert die Basis-Szene,
  wechselt das Licht sofort: alte Szene aus, neue an (keine Überlappung); ein Teil wird mit der neuen Basis neu berechnet und
  direkt wieder gezeigt.
- **Vorschau auf dem Server:** jede Stufe wird auf `feature/redesign` gepusht; CI baut das Image `redesign` und setzt den Branch
  `server-redesign` (Portainer-Stack mit `LIGHTDECK_IMAGE_TAG=redesign`, Reference `refs/heads/server-redesign`).
