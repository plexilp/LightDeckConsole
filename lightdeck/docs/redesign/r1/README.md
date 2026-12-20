# Redesign R1 – Vorher / Nachher

Stufe R1 aus [KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md): Farb-System je Bereich, Knopf-Stufen, aufgeräumte Kopfzeile, Status-Punkt.
Beispiel: „Unsere Kirche“ mit drei Liedern und dem Ablauf „Gottesdienst 4. Advent“. Bilder in Originalgröße (deviceScaleFactor 1);
Emojis fehlen in der Schrift des Test-Browsers (Kästchen) – auf Handy, Tablet und PC sind sie da.

Neu aufnehmen: LightDeck mit frischem Test-Home starten (`sh lightdeck/dev/run.sh -w`), dann
`node lightdeck/dev/redesign-shots.mjs lightdeck/docs/redesign/r1 nachher --extra`.

## Was sich geändert hat

- **Kopfzeile:** nur Status-Punkt + „LightDeck“, Bereiche, großer **✎ Bearbeiten** (nur im Bedienen), **🧰 Werkzeuge**, **☰**.
  In 🧰: Anmelden/Abmelden, 🎤 Sprechen (V), ▭ Bühne (S), Vollbild, Neu laden. Nicht angemeldet: „🔑 Anmelden“ direkt oben.
- **Bedienen:** eigene Leiste über den Kacheln – Layout-Auswahl, Filter, ◐ Gruppen, ＋ Stimmung speichern.
- **Ablauf:** sichtbar bleiben 📝 Notizen und ✎ Bearbeiten; Neuer Ablauf, Sequenz, Duplizieren, Im Planer unter **⋯ Mehr**.
- **Bearbeiten-Modus:** oranger Rahmen um die ganze Fläche, Leiste „✎ Bearbeiten … ✓ Fertig“.
- **Farben:** Orange Szenen/Bedienen/Hauptknöpfe · Violett Lieder · Blau Abläufe/Planer · Türkis Effekte/Live · Pink Shows ·
  Grün Raum/Geräte/Gruppen · Grau System · Rot Gefahr. Reiter, Einrichten-Navigation, Überschriften, gewählte Einträge und Rahmen in der Bereichsfarbe.
- **Status-Punkt:** grün gut · gelb langsam/holprig (Antwortzeit, Aussetzer, App stockt) · rot getrennt · blau lädt/speichert;
  antippen → Feld mit Antwortzeit, letztem Aussetzer, „Neu verbinden“ und „Ping anzeigen“.

## Bedienen (Layout „Gottesdienst“)

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-bedienen-handy.png) | ![nachher](nachher-bedienen-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![vorher](vorher-bedienen-tablet.png) | ![nachher](nachher-bedienen-tablet.png) |
| PC 1280×800 | ![vorher](vorher-bedienen-pc.png) | ![nachher](nachher-bedienen-pc.png) |

## Kopfzeile mit offenem Menü ☰

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-menue-handy.png) | ![nachher](nachher-menue-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![vorher](vorher-menue-tablet.png) | ![nachher](nachher-menue-tablet.png) |
| PC 1280×800 | ![vorher](vorher-menue-pc.png) | ![nachher](nachher-menue-pc.png) |

## Ablauf: Liste

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-ablauf-handy.png) | ![nachher](nachher-ablauf-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![vorher](vorher-ablauf-tablet.png) | ![nachher](nachher-ablauf-tablet.png) |
| PC 1280×800 | ![vorher](vorher-ablauf-pc.png) | ![nachher](nachher-ablauf-pc.png) |

## Ablauf › Lied

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-lied-handy.png) | ![nachher](nachher-lied-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![vorher](vorher-lied-tablet.png) | ![nachher](nachher-lied-tablet.png) |
| PC 1280×800 | ![vorher](vorher-lied-pc.png) | ![nachher](nachher-lied-pc.png) |

## Einrichten › Lieder

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-einrichten-lieder-handy.png) | ![nachher](nachher-einrichten-lieder-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![vorher](vorher-einrichten-lieder-tablet.png) | ![nachher](nachher-einrichten-lieder-tablet.png) |
| PC 1280×800 | ![vorher](vorher-einrichten-lieder-pc.png) | ![nachher](nachher-einrichten-lieder-pc.png) |

## Einrichten › Szenen

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy 390×844 | ![vorher](vorher-einrichten-szenen-handy.png) | ![nachher](nachher-einrichten-szenen-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![vorher](vorher-einrichten-szenen-tablet.png) | ![nachher](nachher-einrichten-szenen-tablet.png) |
| PC 1280×800 | ![vorher](vorher-einrichten-szenen-pc.png) | ![nachher](nachher-einrichten-szenen-pc.png) |

## 🧰 Werkzeuge offen

| Gerät | Nachher |
|---|---|
| Handy 390×844 | ![nachher](nachher-werkzeuge-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![nachher](nachher-werkzeuge-tablet.png) |
| PC 1280×800 | ![nachher](nachher-werkzeuge-pc.png) |

## Ablauf: „⋯ Mehr“ offen

| Gerät | Nachher |
|---|---|
| Handy 390×844 | ![nachher](nachher-ablauf-mehr-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![nachher](nachher-ablauf-mehr-tablet.png) |
| PC 1280×800 | ![nachher](nachher-ablauf-mehr-pc.png) |

## ✎ Bearbeiten: Rahmen und Leiste

| Gerät | Nachher |
|---|---|
| Handy 390×844 | ![nachher](nachher-bearbeiten-handy.png) |
| Tablet quer 1340×800 (Lenovo) | ![nachher](nachher-bearbeiten-tablet.png) |
| PC 1280×800 | ![nachher](nachher-bearbeiten-pc.png) |
