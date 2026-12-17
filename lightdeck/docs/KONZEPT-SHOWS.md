# Konzept: Show-Planung und Abspielen überarbeiten

Stand 2026-12-18, Auftrag des Users. Heute: Einrichten › Shows = einfache Zeitleiste (Spuren, Einträge ziehen/Länge,
Abspielen/Stopp, 3 Zoom-Stufen; QLC+-Show-Funktion spielt ab). Leitlinien wie immer: alles über QLC+ (Show/Track/ShowFunction,
Audio-Funktionen), Handy/Tablet/PC gleichwertig, verständlich für Ehrenamtliche, Tests, alle Sprachen.

## Stand
- **S1 umgesetzt (2026-12-18, develop):** Editor `web/js/shows.js` (+ `showgrid.js` Raster/Einrasten, `showwave.js` Wellenform/Tempo),
  Server `server/ldcapi_showplay.cpp` (`show.play {id, from?}`, `show.pause`, `show.stop`, `show.seek {id, to}`, `show.loop {id, from, to}`,
  `show.state {id?}`, Ereignis `show.state` {id, running, paused, elapsed, duration, loop} bei jeder Änderung und ~1×/s – Grundlage für S3).
  - **In QLC+ (Projektdatei):** Spuren (Name, stumm, Reihenfolge), Einträge (Funktion, Start, Dauer, Farbe, Sperre), Audio-Funktion auf
    einer Spur; **Ein-/Ausblenden je Eintrag** ist eine kleine Ergänzung an `ShowFunction`/`ShowRunner` (Attribute `FadeIn`/`FadeOut`,
    siehe AENDERUNGEN-AN-QLCPLUS.md). Abspielen ab Stelle = `Function::start(…, startTime)` (Audio springt mit), Pause = `setPause`,
    Springen = stoppen + ab neuer Stelle starten (wie der Show-Manager von QLC+), Schleife A–B im Server (nur im Speicher).
  - **project.extra:** `showMarkers` {Show-ID: [{id, name, t, color}]}, `showGrid` {Show-ID: {bpm, num, den, offset}},
    `showTracks` {Show-ID: [{color, solo, mute}]} (Spurfarbe; Solo schaltet die anderen Spuren in QLC+ stumm, „mute“ merkt das eigene Stumm).
  - **Rückgängig:** eigener Verlauf im Editor (100 Schritte, Spuren/Einträge/Marker/Raster) – `show.set` ersetzt alle Spuren und ist
    kein Tardis-Schritt; Show löschen bleibt über ☰ › Rückgängig (QLC+).
  - Wellenform/Tempo im Browser (`decodeAudioData`, Spitzen je 10 ms, Tempo per Onset-Autokorrelation), gemerkt in IndexedDB
    (Name + Größe). Die Länge eines Musik-Eintrags kommt aus der Datei (ohne Audio-Plugin kennt QLC+ sie nicht).
  - Ändern während des Abspielens: Editor stoppt kurz, speichert, spielt an derselben Stelle weiter (QLC+ nimmt `show.set` nur im Stillstand).
  - MCP: `get_effect` liest Shows (Spuren, Einträge in Sekunden, Marker, Raster).
- **Offen für S3/S2:** Show-Ansicht unter Bedienen und Layout-Element (nutzen `show.state`/`show.seek`), Sprung zu Marker n/nächster
  Marker als Server-Methode und Eingangs-Aktion (heute: Marker nur in project.extra, Sprung über `show.seek`), Show im Ablauf;
  Stumm/Solo von außen (nicht im Editor) wirkt erst beim nächsten Start (ShowRunner liest stumme Spuren beim Start); Ausblenden läuft nach dem Ende des Eintrags
  (Fade-out der Funktion beim Stoppen); Schleife nur im Speicher des Servers; Raster je Show gilt nur für den Editor (nicht für
  Funktionen „nach Takt“ von QLC+).

## Einsatz (Antworten des Users – alle drei)
- **Licht zu Musik (Playback):** Audio-Datei läuft in LightDeck, Licht ist darauf getaktet.
- **Feste Abläufe mit Zeiten:** Krippenspiel/Theater/Countdown, ohne Musik.
- **Live-Band mit Taktgefühl:** Show als Gerüst, Springen zu Markern („Refrain“) statt fester Zeiten.

## S1 – Bearbeiten: Musik, Marker, Raster, Komfort
- **Audio-Spur** (QLC+ Audio-Funktion auf einer Spur, Dateien aus Einrichten › Audio & Video): **Wellenform** (im Browser aus der Datei
  berechnet, einmal je Datei zwischengespeichert), Länge der Show folgt der Musik.
- **Marker** (Name, Zeit, Farbe; gespeichert in project.extra "showMarkers" je Show): setzen am Abspielkopf, umbenennen, ziehen,
  löschen; Marker-Leiste über der Zeitleiste.
- **Raster:** BPM + Taktart + Startversatz je Show (Takt-/Schlaglinien), Einrasten an Schlag/Takt/Marker/Einträgen (umschaltbar);
  BPM tippen oder aus der Musik schätzen (Beat-Tracker von QLC+ bzw. im Browser).
- **Komfort:** Mehrfachauswahl (Rahmen/Strg/Langdruck), Kopieren/Einfügen/Duplizieren, Verschieben mehrerer, Rückgängig/Wiederholen
  (QLC+-Undo), Ein-/Ausblenden je Eintrag (Fade-in/out der ShowFunction), Spuren stumm/solo/umbenennen/Farbe/Reihenfolge,
  Zoom stufenlos (Mausrad, zwei Finger), Zeitleiste scrollt mit, Eintrag-Eigenschaften im Seitenpanel.
- **Abspielen ab Stelle:** in die Zeitleiste tippen setzt den Abspielkopf; ▶ ab Kopf, Pause/Fortsetzen, Bereich in Schleife
  (für Proben), Tastenkürzel (Leertaste, Pfeile).

## S2 – Mitschneiden live
- „⏺ Mitschneiden“: Show (mit Musik) läuft; Tippen auf große Knöpfe setzt **Marker** oder legt die gewählte Funktion/Szene ab
  dem Tipp auf eine Spur (vorige endet dort). Nachher feinjustieren (einrasten an Schlägen). Auch per Taste/Numpad/MIDI.

## S3 – Abspielen
- **Show-Ansicht unter Bedienen** (Bereich Ablauf, Umschalter „Liste | Lied | Show“ oder eigener Reiter): große Zeit (verstrichen /
  Rest), Play/Pause/Stopp, aktuell laufend + **als Nächstes** mit Countdown bis zum nächsten Wechsel/Marker, Marker-Knöpfe
  zum **Springen** (Live-Band: „Refrain ▶“), Fortschrittsbalken mit Markern, Notizen (wie im Ablauf).
- **Show im Ablauf:** Show als Schritt im Gottesdienst-Ablauf; „Weiter“ startet sie; nach Ende automatisch weiter oder warten
  (einstellbar); in der Ablauf-Liste Fortschritt.
- **Layout-Element „Show“** (Pi/Kiosk): Play/Pause, Zeit, Nächstes, Marker-Sprünge.
- **Server-API** `show.play/pause/seek/state`, Ereignis `show.state` (alle Geräte synchron), Eingangs-Aktionen (Taste/Numpad/MIDI/OSC):
  Start/Pause/Stopp, nächster/voriger Marker, Marker n.
- **Fremder Takt:** Start per Taste/MIDI/OSC (über Eingangs-Aktionen); **MIDI-Zeitcode (MTC)** als spätere Stufe S4.

## S4 (später) – Zeitcode
- MTC/LTC-Eingang → Show folgt der Zeit eines Mischpults/einer DAW (QLC+ hat MIDI-Plugin; prüfen, ob Zeitcode dort ankommt).

## Technik
- QLC+ Show: `Show` → `Track` → `ShowFunction` (Start, Dauer, Farbe, Sperre); Audio als `Audio`-Funktion auf einer Spur.
  Seek/Pause: prüfen, was ShowRunner kann (Start mit Startzeit `Function::start(…, startTime)`, Pause über `setPause`).
- Server: neue Datei `ldcapi_showplay.cpp` (oder Erweiterung `ldcapi_show.cpp`) für Abspielzustand, Seek, Marker-Sprünge, Ereignis.
- Web: `shows.js` (Editor) neu strukturiert, neues `showview.js` (Abspielen, auch Layout-Element), Wellenform per Web Audio API
  (`decodeAudioData`) im Browser, Ergebnis gecacht.
- MCP: Shows lesen (Spuren, Einträge, Marker) – Anlegen später.

## Reihenfolge
S1 → S3 → S2 → S4 (S4 nur auf Ansage). Jede Stufe: Tests (API + Browser), Gerätecheck Handy/Tablet/PC, alle Sprachen, Hilfe, develop.
