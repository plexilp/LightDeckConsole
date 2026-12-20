# Redesign R5 – Vorher / Nachher

Stufe R5 aus [KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md): **Durchgang alle Seiten** – „Das Wichtigste / Mehr / ⋯“, einheitlicher
Seiten- und Editor-Kopf (⋯ immer rechts oben), leere Zustände mit Anleitung, ⓘ-Hinweise, Schublade aus dem Ablauf-Schritt, „▶ Anspielen“.
Beispiel: „Unsere Kirche“ aus dem DMX Simulator, dazu ein RGB-Muster „Lauflicht Wände“ und eine Show „Krippenspiel“.
Bilder in Originalgröße (deviceScaleFactor 1); Emojis und ⓘ fehlen in der Schrift des Test-Browsers (Kästchen) – auf Handy, Tablet und PC sind sie da.

Neu aufnehmen: LightDeck mit frischem Test-Home starten (`sh lightdeck/dev/run.sh -w`), dann
`node lightdeck/dev/redesign-shots.mjs lightdeck/docs/redesign/r5 nachher --r5` (die Vorher-Bilder mit der Weboberfläche vor R5,
`LDC_WEB_DIR=<alter Stand>/lightdeck/web`). Geräte-Prüfung (Überlauf, Ziele ≥ 36 px auf 390×844, 820×1180, 1340×800, 1280×800):
`node lightdeck/dev/r5-check.mjs --all`.

## Geräte

„＋ Gerät hinzufügen“ als Hauptknopf, „🎙 Per Sprache / Text“ daneben, ⓘ; Patchliste (CSV) und Drucken im ⋯ rechts oben.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-geraete-handy.png) | ![nachher](nachher-geraete-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-geraete-tablet.png) | ![nachher](nachher-geraete-tablet.png) |
| PC 1280×800 | ![vorher](vorher-geraete-pc.png) | ![nachher](nachher-geraete-pc.png) |

## Szenen (Szene gewählt)

Seitenkopf: „＋ Neue Szene“, „✨ Generator …“, ⓘ, ⋯ (Aus Programmen, Ordner). Editor-Kopf: Name · „▶ Anspielen“ (Hauptknopf) · ⋯ (Jetzigen Stand übernehmen, Duplizieren, Vergleichen, Löschen); Blind/Vorschau darunter mit ⓘ; Ein-/Ausblenden und Notiz unter „Mehr“.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-szenen-handy.png) | ![nachher](nachher-szenen-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-szenen-tablet.png) | ![nachher](nachher-szenen-tablet.png) |
| PC 1280×800 | ![vorher](vorher-szenen-pc.png) | ![nachher](nachher-szenen-pc.png) |

## RGB-Muster (Muster gewählt)

Erklärung im ⓘ statt Fließtext; Editor-Kopf mit „▶ Anspielen“ und ⋯ (Duplizieren, Löschen); Mischen, Wirkt auf, Dimmer, Notiz unter „Mehr“ (mit ⓘ zu „Mischen“).

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-rgb-muster-handy.png) | ![nachher](nachher-rgb-muster-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-rgb-muster-tablet.png) | ![nachher](nachher-rgb-muster-tablet.png) |
| PC 1280×800 | ![vorher](vorher-rgb-muster-pc.png) | ![nachher](nachher-rgb-muster-pc.png) |

## Abläufe (Gottesdienst gewählt)

Auswahl + „＋ Neuer Ablauf“, ⓘ, „▶ Anspielen“ (statt „Testen“), ⋯ (Im Ablauf bedienen, Im Planer öffnen, Umbenennen, Duplizieren, Löschen); Wiederholen/Richtung/Notiz unter „Mehr“; ✎ je Schritt öffnet die Szene als Schublade.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-ablaeufe-handy.png) | ![nachher](nachher-ablaeufe-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-ablaeufe-tablet.png) | ![nachher](nachher-ablaeufe-tablet.png) |
| PC 1280×800 | ![vorher](vorher-ablaeufe-pc.png) | ![nachher](nachher-ablaeufe-pc.png) |

## Shows (Krippenspiel)

Umbenennen/Duplizieren/Löschen im ⋯, Bedienhinweise im ⓘ; Raster und Einrasten unter „Mehr“ (je Gerät gemerkt) – mehr Platz für die Zeitleiste.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-shows-handy.png) | ![nachher](nachher-shows-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-shows-tablet.png) | ![nachher](nachher-shows-tablet.png) |
| PC 1280×800 | ![vorher](vorher-shows-pc.png) | ![nachher](nachher-shows-pc.png) |

## Planer

Gespeicherte Abläufe + Öffnen, ⓘ, „＋ Neuer Plan“, ⋯ (Als Vorlage, Als Text, Plan vergessen); „aus einem Ablauf füllen“ und ChurchTools unter „Mehr“; ⓘ zu Standard-Stimmung und Übergang.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-planer-handy.png) | ![nachher](nachher-planer-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-planer-tablet.png) | ![nachher](nachher-planer-tablet.png) |
| PC 1280×800 | ![vorher](vorher-planer-pc.png) | ![nachher](nachher-planer-pc.png) |

## Leerer Zustand: Skripte

Karte statt leerem Editor: was ein Skript ist, „＋ Erstes Skript anlegen“, „📄 Beispiel laden“, „? In der Hilfe lesen“.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-leer-skripte-handy.png) | ![nachher](nachher-leer-skripte-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-leer-skripte-tablet.png) | ![nachher](nachher-leer-skripte-tablet.png) |
| PC 1280×800 | ![vorher](vorher-leer-skripte-pc.png) | ![nachher](nachher-leer-skripte-pc.png) |

## Leerer Zustand: Zeitpläne

Karte statt leerer Tabelle mit Beispiel, „＋ Ersten Zeitplan anlegen“, „📄 Beispiel laden“ (sonntags 09:30 Einlass, 12:00 alles aus).

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-leer-zeitplaene-handy.png) | ![nachher](nachher-leer-zeitplaene-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-leer-zeitplaene-tablet.png) | ![nachher](nachher-leer-zeitplaene-tablet.png) |
| PC 1280×800 | ![vorher](vorher-leer-zeitplaene-pc.png) | ![nachher](nachher-leer-zeitplaene-pc.png) |

## Live

ⓘ an „Hinweise“, „Was läuft“ und „Lampen“; „nichts“ sagt jetzt, wie man etwas startet.

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-live-handy.png) | ![nachher](nachher-live-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-live-tablet.png) | ![nachher](nachher-live-tablet.png) |
| PC 1280×800 | ![vorher](vorher-live-pc.png) | ![nachher](nachher-live-pc.png) |

## Raum

ⓘ zu „Lampen / Möbel & Raum“; „⌂ Als Start-Blickwinkel“ wanderte ins ⋯ rechts (dort auch „? In der Hilfe lesen“).

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-raum-handy.png) | ![nachher](nachher-raum-handy.png) |
| Tablet 1340×800 | ![vorher](vorher-raum-tablet.png) | ![nachher](nachher-raum-tablet.png) |
| PC 1280×800 | ![vorher](vorher-raum-pc.png) | ![nachher](nachher-raum-pc.png) |
