# Konzept: Ideen aus anderen Lichtpulten (Auswahl des Users)

Stand 2026-12-17. Grundlage: Recherche zu grandMA3, ChamSys MagicQ, Avolites Titan, Obsidian Onyx, ETC Eos/ColorSource, Lightkey,
SoundSwitch, LightShark u. a. (Quellen im Gespräch). Leitlinien wie immer: alles über QLC+ (API v2), Handy/Tablet/PC gleichwertig,
verständlich für Ehrenamtliche, jede Stufe mit Tests, Gerätecheck und allen Sprachen. Das Aussehen bleibt vorerst, wie es ist.

Gewählt: Fächern/Spiegeln, Auto-Gruppen/-Paletten, BPM aus dem Live-Ton, Live-Regler, Vorrang-Knopf, Notfall-Looks,
Move in Dark, andere Gerätedatei-Formate, OSC/Stream Deck, Eingangs-Protokoll, MIDI-Clock/Ableton Link.

---

## 1. Fächern und Spiegeln (Avolites „Fan“, grandMA3 „MAtricks“)
Werte über mehrere Lampen verteilen statt für jede einzeln: z. B. Helligkeit 20 → 100 % von links nach rechts, Farbe verlaufend,
Pan/Tilt aufgefächert.
- **Wo:** Auswahl-Leiste (Lampen im Raum / Gruppe) und Szenen-Editor: Knopf „↔ Fächern“ neben Farbe/Helligkeit/Kanäle.
- **Arten:** linear (von–bis), **Spiegeln** (Mitte → außen bzw. außen → Mitte, beide Seiten gleich), **Flügel** (2/3/4 Teile, jeder für
  sich), **Blöcke** (je n Lampen gleich), Reihenfolge nach Anordnung der Gruppe bzw. Raum (wie bei den RGB-Mustern).
- **Für:** Helligkeit, Farbe (zwei Farben → Verlauf), jeder Kanal aus „Kanäle …“ (Pan/Tilt, Zoom …). Vorschau sofort im Raumbild.
- Rein im Browser, schreibt normale Szenenwerte. *Aufwand mittel.*

## 2. Automatische Gruppen und Paletten
Nach dem Anlegen von Lampen (und auf Knopfdruck „✨ Gruppen & Paletten vorschlagen“):
- **Gruppen** je Lampentyp („Alle Par LED“, „Alle Moving Heads“), dazu „Alle RGB“, „Alle Dimmer“; links/rechts/vorne/hinten aus dem Raum.
- **Paletten:** Farben (Grundfarben + Warmweiß/Kaltweiß, je nach Kanälen der Lampen), Helligkeit (25/50/75/100 %),
  Moving Heads: Positionen „Mitte“, „Publikum“, „Bühne“, „Decke“ (grob, anpassbar), Farbrad-Farben aus der Gerätedatei.
- Vorschlagsliste mit Haken, nichts wird ohne Bestätigung angelegt; Vorhandenes wird nicht doppelt angelegt.
- Auch als Schritt in „Erste Schritte“. *Aufwand klein–mittel.*

## 3. BPM aus dem Live-Ton
QLC+ hat in der Audio-Aufnahme schon einen Beat-Tracker (`AudioCapture::beatDetected(bpm)`).
- **Server:** Audio-Eingang wählen, BPM-Erkennung an/aus, erkannte BPM + Sicherheit als Ereignis; „Tempo folgt der Musik“ setzt das
  Projekt-Tempo (wie Tap) – geglättet, mit Grenzen (z. B. 60–180) und „festhalten“, wenn die Erkennung unsicher ist.
- **Anzeige:** Tempo-Element im Layout zeigt „♩ 92 (Ton)“ und pulsiert; Tap überstimmt jederzeit.
- **Test:** mit Testdateien (Klick-Spur in festen BPM). *Aufwand mittel; offene Frage, wie gut es bei leiser Lobpreis-Musik klappt.*

## 4. Live-Regler über das, was läuft (Lightkey „Live Modifiers“)
Regler, die auf **alles gerade Laufende** wirken, ohne die Szenen zu ändern:
- **Helligkeit** (wie ein Unter-Master für laufende Abläufe/Effekte), **Tempo** (Faktor auf Effekte/Abläufe), **Überblendzeit**
  (für das nächste „Weiter“), **Farbe** (Tönung / Sättigung).
- Als Layout-Element „Live-Regler“ und in der Lied-Ansicht (A3 „Energie-Regler“ geht darin auf).
- Grenzen je Regler (z. B. Helligkeit nie unter 30 %), „↺ zurück“. Technik: QLC+ Funktions-Attribute (Intensität, Tempo) und
  Override-Faktoren im Server. *Aufwand mittel.*

## 5. Vorrang-Knopf („Sprecher-Spot“)
Ein Pad, das **immer gewinnt**, egal was läuft (Onyx „Override“, Lightkey-Priorität): z. B. Ambo-Spot 100 % für Lesung/Predigt.
- Pad-Option „Vorrang“: seine Kanäle überschreiben alles (LTP statt HTP, auch gegen Blackout? → Frage), beim Ausschalten weich zurück.
- Mehrere Vorrang-Pads möglich; Anzeige „Vorrang aktiv“ oben. *Aufwand mittel.*

## 6. Notfall-Looks
Wenige Rettungs-Stimmungen, **immer erreichbar** (auch ohne Layout, auch im Kiosk):
- Einstellung: 1–4 Notfall-Looks (Szenen/Abläufe) mit Namen, z. B. „Saallicht“, „Bühne hell“, „Gottesdienst Grund“.
- Knopf „🆘“ oben neben Blackout/Alles aus → großer Auswahl-Dialog; per Taste/Numpad belegbar.
- Startet den Look mit kurzer Blende und stoppt alles andere (wie „Alles aus“ + Look). *Aufwand klein.*

## 7. Move in Dark
Moving Heads fahren **im Dunkeln vor**: Wenn ein Ablauf-Schritt eine Lampe aus (Helligkeit 0) lässt, setzt LightDeck schon deren
Position/Farbe für den nächsten Schritt, in dem sie wieder leuchtet – so sieht man kein Schwenken.
- Option je Ablauf „Move in Dark“ (Standard aus). Technik: beim Speichern des Ablaufs die Werte in den dunklen Schritt übernehmen
  (materialisiert, wie bei den Liedern) – QLC+ muss dafür nichts Neues können.
- Kann der User nicht testen → genaue Tests mit Simulation/Werten. *Aufwand mittel.*

## 8. Andere Gerätedatei-Formate
- **Avolites (.d4):** QLC+ hat schon einen Einleser (`avolitesd4parser`) → in den Import-Dialog. *klein*
- **GDTF (.gdtf, offener Standard, viele Hersteller liefern es):** ZIP mit description.xml → Kanäle, Modi, Bereiche, Abmessungen. *mittel*
- **Open Fixture Library:** Hinweis/Link, dort gibt es fast alles als QLC+-Datei (.qxf). *klein*
- Weitere (Sunlite .ssl2, Freestyler .fxt) nur, wenn gewünscht. *je mittel*

## 9. Verbindungen
- **OSC (Stream Deck / Bitfocus Companion, TouchOSC):** QLC+ hat ein OSC-Plugin (Eingang). LightDeck: OSC als Eingang in
  „Tasten & Regler“ (lernen wie bei MIDI), feste OSC-Adressen für die Aktionen (`/ldc/song/next`, `/ldc/cue/go`, `/ldc/pad/<n>` …),
  Rückmeldung an das Gerät (Knopf leuchtet). Dazu kurze Anleitung „Stream Deck mit Companion“. *mittel*
- **Eingangs-Protokoll:** Live-Liste aller eingehenden MIDI/OSC/DMX/Tasten-Signale mit Zeit, Kanal, Wert und was es ausgelöst hat
  (Einrichten › DMX & Eingänge). *klein*
- **MIDI-Clock:** das MIDI-Plugin versteht Beat-Clock schon → „Tempo folgt MIDI-Clock“ (z. B. vom Keyboard/Drum-Computer). *klein–mittel*
- **Ableton Link:** Tempo im WLAN mit Apps (z. B. Ableton, viele iPad-Apps) teilen. **Achtung Lizenz:** Link ist GPLv2+ (oder kostenpflichtig);
  LightDeck Console ist Apache-2.0 – einbinden würde die ganze Verteilung unter GPL stellen. → Frage an den User. *mittel*

---

## Vorschlag Reihenfolge
1. **Stufe I (schnell spürbar):** 6 Notfall-Looks, 9b Eingangs-Protokoll, 2 Auto-Gruppen/-Paletten, 8a Avolites-Import.
2. **Stufe II (Bühnenbilder):** 1 Fächern/Spiegeln, 5 Vorrang-Knopf.
3. **Stufe III (Band ohne Klick):** 4 Live-Regler, 3 BPM aus dem Ton, 9c MIDI-Clock.
4. **Stufe IV:** 9a OSC/Companion, 8b GDTF, 7 Move in Dark, ggf. Ableton Link.

## Offene Fragen an den User
- Vorrang-Knopf: auch gegen Blackout/„Alles aus“ – oder gewinnen die immer?
- Notfall-Looks: stoppt ein Notfall-Look alles andere, oder legt er sich nur darüber?
- Ableton Link: wegen GPL weglassen, oder als getrenntes Zusatzpaket?
- Live-Regler: wirken auf alles Laufende, oder nur auf das Lied / den Ablauf, der gerade läuft?

## Entscheidungen des Users (2026-12-17)
- Vorrang-Knopf: **Blackout und „Alles aus“ gewinnen** immer (auch gegen Vorrang).
- Notfall-Looks: **stoppen alles andere**, dann der Look.
- Ableton Link: **erstmal weglassen** (Lizenz); MIDI-Clock und BPM aus dem Ton reichen vorerst.
- Live-Regler: wirken auf **alles Laufende**.
- Reihenfolge wie vorgeschlagen (Stufe I → IV). QR-Code zum Verbinden gibt es schon. Aussehen bleibt vorerst (vielleicht später ein Redesign).

## Stand
**Stufe I umgesetzt (2026-12-17, develop):**
- **6 Notfall-Looks:** Server `lightdeck/server/ldcapi_emergency.cpp` (`emergency.list`/`set`/`go`, im Projekt unter `project.extra "emergency"`,
  höchstens 4). `emergency.go` macht „Alles aus“ (Ausblendzeit `allOffFadeMs`, sonst 1,5 s) samt Freigeben, **hebt einen Blackout auf** (ein
  Rettungs-Look soll sichtbar sein) und startet dann den Look; Ereignis `emergency.fired`. Knopf „🆘“ unter „Alles aus“ (Handy/Tablet hochkant
  daneben, nur als Symbol), in allen Bereichen und im Kiosk; ohne eingerichtete Looks nur für Techniker sichtbar. Einstellung in
  Einrichten › DMX & Eingänge direkt unter „Alles aus blendet aus in“ (gruppierte Funktionsauswahl). Tasten & Regler: Aktion
  „Taste: Notfall-Look 🆘“ (gespeichert als `emergency:<1–4>`), wirkt ohne Browser. (`web/js/emergency.js`)
- **9b Eingangs-Protokoll:** `lightdeck/server/ldcapi_inputlog.cpp` – Ringpuffer der letzten 200 Signale (immer, ohne JSON), `input.log.get`
  (`after` = nur neuere) / `input.log.clear`; Ereignis `input.log` (gebündelt alle 120 ms) nur an Abonnenten des Themas `inputlog`, das erst ab
  Techniker abonniert werden darf. Je Signal: Zeit, Universe/Kanal, Wert, Quelle (Plugin: Eingang bzw. Numpad, „▶ ausprobiert“), Name aus dem
  Eingangsprofil, ausgelöste Aktionen (mit Funktion, ggf. Fehler) bzw. „nicht zugeordnet“ / „zugeordnet – hier nichts“ (Loslassen).
  Oberfläche: aufklappbar unten in „Tasten & Regler“ (abonniert nur, solange offen), Anhalten/Weiter, Leeren.
- **2 Auto-Gruppen/-Paletten:** `web/js/suggest.js`, Knopf „✨ Gruppen & Paletten vorschlagen“ in Gruppen und Paletten, neuer Schritt in
  „Erste Schritte“. Gruppen je Lampentyp, „Alle RGB“, „Alle Dimmer“ (reine Dimmer), „Alle Moving Heads“, Links/Rechts/Vorne/Hinten (nur mit
  mind. 4 im Raum platzierten Lampen; X < −0,3 m = links vom Saal aus, vorne = nahe der Stirnwand); Paletten: 8 Grundfarben, Weiß/Warmweiß/
  Kaltweiß (mit Weiß-/Amber-Kanal, wenn vorhanden), Helligkeit 25/50/75/100 %, Positionen Mitte/Publikum/Bühne/Decke (grob, für hängende Köpfe).
  **Farbrad-Farben werden Szenen** im Ordner „Farbrad“ – QLC+-Paletten können keine Farbrad-Stellung speichern. Vorhandenes (gleicher Name
  oder gleicher Inhalt) ist ausgegraut; nur Angehaktes wird angelegt.
- **8a Avolites .d4:** `library.definition.merge` nimmt `d4` statt `xml` (Einleser von QLC+, dann wie eine hochgeladene .qxf inkl. Modi-
  Zusammenführung); Datei ohne Modus bekommt „Standard“ mit allen Kanälen; mit Pan und Tilt immer Moving Head (QLC+-Erkennung schwach,
  Upstream-Kandidat 16). Import-Fenster unter Gerätetypen nimmt .d4 (auch im ZIP) und verweist auf die Open Fixture Library (.qxf).
  Beispieldatei für Tests: `lightdeck/tests/fixtures/LightDeck-Test-Spot.d4` (von Hand nach dem Format des Einlesers).
- Tests: API (`api_v2.test.mjs`: Notfall-Looks, Eingangs-Protokoll, .d4) und Browser (`web_live.test.mjs`: 🆘-Dialog, Protokoll, Vorschläge,
  .d4 per Ziehen). Hilfe in allen 6 Sprachen.
