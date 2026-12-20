# Redesign R4 – Vorher / Nachher

Stufe R4 aus [KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md): **Lieder** – Anspielen oben, Vorschau folgt der Basis, Basis direkt im
Lied bearbeiten, „⧉ Kopie für dieses Lied“, großer Szenen-Editor als Schublade.
Beispiel: „Unsere Kirche“ aus dem DMX Simulator mit drei Liedern; „Großer Gott“ und „Laudato si“ teilen sich die Basis „Grundlicht warm“.
Bilder in Originalgröße (deviceScaleFactor 1); Emojis und ⓘ fehlen in der Schrift des Test-Browsers (Kästchen) – auf Handy, Tablet und PC sind sie da.

Neu aufnehmen: LightDeck mit frischem Test-Home starten (`sh lightdeck/dev/run.sh -w`), dann
`node lightdeck/dev/redesign-shots.mjs lightdeck/docs/redesign/r4 nachher --r4` (die Vorher-Bilder mit der Weboberfläche vor R4,
`LDC_WEB_DIR=<alter Stand>/lightdeck/web`).

## Was sich geändert hat

- **Anspielen oben:** im Kopf des Lieds „▶ Basis anspielen“, „▶ Teil „Refrain“ anspielen“ (gewählter Teil) und ■ Stopp – dieselbe eine
  Vorschau wie ▶ Probieren unten im Teil (bleibt), Leiste „Vorschau läuft“ wie bisher.
- **Vorschau folgt der Basis:** andere Szene gewählt, Kopie angelegt oder Werte geändert (auch auf einem anderen Gerät) – das Licht
  wechselt sofort sauber: alte Funktion ohne Ausblenden aus, neue an, kein Mischen; ein Teil wird neu berechnet und neu gestartet.
- **Szene im Lied:** die Basis als kompakte Karte je Gruppe – Farbe (Weiß/Amber/UV über die Farbauswahl) und Helligkeit, „Ausnahmen je
  Lampe“ eingeklappt (Farbe, Helligkeit, Kanäle). Gleiche Bausteine wie der Szenen-Editor (`js/scenegroups.js`). Die Teile ziehen mit.
- **Geteilte Basis:** „von 2 Liedern benutzt“; die Karte ist gesperrt und nennt die anderen Lieder – **„⧉ Kopie für dieses Lied“**
  (Kopie „Lied – Basis“ im Ordner des Lieds, zugeordnet, Teile neu berechnet, ↶ Rückgängig) oder „Trotzdem hier ändern“.
- **Szenen-Editor als Schublade:** „⤢ Im Szenen-Editor öffnen“ legt den vollen Szenen-Editor über das Lied (Tablet/PC rechts, Handy von
  unten über die ganze Höhe), Titel „Basis von …“ mit „ändert auch: …“; „✓ Fertig“ führt zurück zum selben Teil. Vorher: Absprung auf
  die Seite Szenen.
- **Das Wichtigste / Mehr / ⋯:** Energie je Gruppe, Kanäle, Effekte und Teil-Notiz unter „Mehr“, Notizen & Besetzung des Lieds
  aufklappbar (je Gerät gemerkt); Duplizieren, Exportieren, Neu berechnen, Löschen im „⋯“; ⓘ-Hinweise.

## Lied-Editor oben (Basis angespielt)

| Gerät | Vorher (Teil probiert) | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-lied-oben-handy.png) | ![nachher](nachher-lied-oben-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-lied-oben-tablet.png) | ![nachher](nachher-lied-oben-tablet.png) |
| PC 1280×800 | ![vorher](vorher-lied-oben-pc.png) | ![nachher](nachher-lied-oben-pc.png) |

## Basis im Lied

| Gerät | Vorher (nur Auswahl) | Nachher (Karte, Ausnahmen aufgeklappt) |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-lied-basis-handy.png) | ![nachher](nachher-lied-basis-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-lied-basis-tablet.png) | ![nachher](nachher-lied-basis-tablet.png) |
| PC 1280×800 | ![vorher](vorher-lied-basis-pc.png) | ![nachher](nachher-lied-basis-pc.png) |

## Geteilte Basis („Großer Gott“ und „Laudato si“)

| Gerät | Vorher | Nachher (Hinweis, Kopie für dieses Lied) |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-lied-geteilt-handy.png) | ![nachher](nachher-lied-geteilt-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-lied-geteilt-tablet.png) | ![nachher](nachher-lied-geteilt-tablet.png) |
| PC 1280×800 | ![vorher](vorher-lied-geteilt-pc.png) | ![nachher](nachher-lied-geteilt-pc.png) |

## Großer Szenen-Editor

| Gerät | Vorher (Absprung auf die Seite Szenen) | Nachher (Schublade über dem Lied) |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-schublade-handy.png) | ![nachher](nachher-schublade-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-schublade-tablet.png) | ![nachher](nachher-schublade-tablet.png) |
| PC 1280×800 | ![vorher](vorher-schublade-pc.png) | ![nachher](nachher-schublade-pc.png) |
