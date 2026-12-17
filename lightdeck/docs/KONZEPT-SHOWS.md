# Konzept: Show-Planung und Abspielen überarbeiten

Stand 2026-12-18, Auftrag des Users. Heute: Einrichten › Shows = einfache Zeitleiste (Spuren, Einträge ziehen/Länge,
Abspielen/Stopp, 3 Zoom-Stufen; QLC+-Show-Funktion spielt ab). Leitlinien wie immer: alles über QLC+ (Show/Track/ShowFunction,
Audio-Funktionen), Handy/Tablet/PC gleichwertig, verständlich für Ehrenamtliche, Tests, alle Sprachen.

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
