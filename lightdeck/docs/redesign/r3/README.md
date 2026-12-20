# Redesign R3 – Vorher / Nachher

Stufe R3 aus [KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md): **Orientierung** – Einrichten-Startseite, Brotkrumen-Zeile,
Absprung-Chips mit Rückweg und Suche/Befehlspalette.
Beispiel: „Unsere Kirche“ aus dem DMX Simulator mit drei Liedern (Teile Strophe/Refrain, Teil-Szenen aus der Basis berechnet).
Bilder in Originalgröße (deviceScaleFactor 1); Emojis fehlen in der Schrift des Test-Browsers (Kästchen) – auf Handy, Tablet und PC sind sie da.

Neu aufnehmen: LightDeck mit frischem Test-Home starten (`sh lightdeck/dev/run.sh -w`), dann
`node lightdeck/dev/redesign-shots.mjs lightdeck/docs/redesign/r3 nachher --r3` (die Vorher-Bilder mit der Weboberfläche vor R3,
`LDC_WEB_DIR=<alter Stand>/lightdeck/web`).

## Was sich geändert hat

- **Einrichten-Startseite (⌂ Übersicht):** ohne gemerkten Unterbereich (erstes Öffnen) und über „⌂ Übersicht“ oben in der Navigation bzw.
  im Auswahlfeld. Kacheln in der Bereichsfarbe, gruppiert wie die Navigation (Aufbau · Licht · Gottesdienst · Übersicht), je Kachel
  Anzahl, Kurzbeschreibung und Warnungen („Lieder 3 · 1 ohne Licht ⚠“, „Geräte 15 · 2 ohne Platz im Raum“, Adresskonflikte, leere Gruppen).
  Suchfeld **„Was möchtest du einrichten?“** filtert die Kacheln und findet Szenen, Lieder, Abläufe, Gruppen, Geräte – antippen öffnet sie.
  Auswahlfeld (Handy) und Navigation links (PC) bleiben zum schnellen Wechseln.
- **Brotkrumen-Zeile** (nur Einrichten und Raum): „Einrichten › Lieder › Großer Gott › Refrain“, jedes Glied antippbar, **←** zurück
  (gleiche Geschichte wie die Zurück-Taste). Handy: die letzten zwei Glieder.
- **Absprung-Chips** „Szene „Grundlicht warm“ ↗“ in der Farbe des Ziels: Lied → Basis, Teil-Szene, Effekte, Lied-Ablauf; Ablauf-Schritt ↗
  (Szene, Lied, Show); Layout-Element → Funktion (Element-Dialog, Kontextmenü); Szene → „Benutzt von“ (Lieder, Abläufe, Kollektionen,
  Shows); Gruppe → Szenen mit ihren Lampen. Ersetzt „✎ Basis bearbeiten“.
- **Rückweg-Chip** oben: „← zurück zu „Großer Gott, wir loben dich › Refrain““ – genau dorthin zurück, mehrere Ebenen (Zahl in Klammern);
  verschwindet, sobald man selbst woandershin wechselt.
- **Suchen und springen** (Profi): **Strg+K** oder 🧰 › 🔍 Suchen – Szenen, Lieder, Abläufe, Shows, Gruppen, Geräte, Unterbereiche,
  Bereiche, Einstellungs-Reiter und Hilfe-Themen; ↑ ↓ Enter, Esc.

## Einrichten öffnen

| Gerät | Vorher | Nachher | Nachher: Suche „gro“ |
|---|---|---|---|
| Handy 390×844 | ![vorher](vorher-einrichten-start-handy.png) | ![nachher](nachher-einrichten-start-handy.png) | ![nachher](nachher-einrichten-suche-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-einrichten-start-tablet.png) | ![nachher](nachher-einrichten-start-tablet.png) | ![nachher](nachher-einrichten-suche-tablet.png) |
| PC 1280×800 | ![vorher](vorher-einrichten-start-pc.png) | ![nachher](nachher-einrichten-start-pc.png) | ![nachher](nachher-einrichten-suche-pc.png) |

## Lied mit Brotkrumen-Zeile

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-lied-handy.png) | ![nachher](nachher-lied-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-lied-tablet.png) | ![nachher](nachher-lied-tablet.png) |
| PC 1280×800 | ![vorher](vorher-lied-pc.png) | ![nachher](nachher-lied-pc.png) |

## Absprung Lied → Basis-Szene, Rückweg

| Gerät | Vorher („✎ Basis bearbeiten“) | Nachher (Chip, oben „← zurück zu …“) | Nachher: zurück im Lied, Teil „Refrain“ |
|---|---|---|---|
| Handy 390×844 | ![vorher](vorher-sprung-basis-handy.png) | ![nachher](nachher-sprung-basis-handy.png) | ![nachher](nachher-rueckweg-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-sprung-basis-tablet.png) | ![nachher](nachher-sprung-basis-tablet.png) | ![nachher](nachher-rueckweg-tablet.png) |
| PC 1280×800 | ![vorher](vorher-sprung-basis-pc.png) | ![nachher](nachher-sprung-basis-pc.png) | ![nachher](nachher-rueckweg-pc.png) |

## Suchen und springen (Strg+K, „lau“)

| Handy 390×844 | Tablet quer 1340×800 | PC 1280×800 |
|---|---|---|
| ![nachher](nachher-suche-palette-handy.png) | ![nachher](nachher-suche-palette-tablet.png) | ![nachher](nachher-suche-palette-pc.png) |
