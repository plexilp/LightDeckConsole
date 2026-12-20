# Redesign R2 – Vorher / Nachher

Stufe R2 aus [KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md): **⚙ Einstellungen** mit Reitern, überarbeiteter **Zugang**,
**Autospeichern bei jeder Änderung** mit Versionen „Autosave“ / „von Hand“ und Speicher-Anzeige oben.
Beispiel: „Unsere Kirche“ (gespeichert, mit Versionen von Hand und automatisch). Bilder in Originalgröße (deviceScaleFactor 1);
Emojis fehlen in der Schrift des Test-Browsers (Kästchen) – auf Handy, Tablet und PC sind sie da.
Die Vorher-Bilder zeigen die alte Oberfläche mit dem neuen Server (daher stehen in der alten Versionsliste schon „-auto“-Namen).

Neu aufnehmen: LightDeck mit frischem Test-Home starten (`sh lightdeck/dev/run.sh -w`), dann
`node lightdeck/dev/redesign-shots.mjs lightdeck/docs/redesign/r2 nachher --r2`.

## Was sich geändert hat

- **☰ kürzer:** Projekt (Speichern, Rückgängig, Projekte), Hilfe, Andere Geräte (QR, Kiosk, Drucken), **⚙ Einstellungen …**.
  Sprache, Warnungen, Neu laden, Zugang & PINs, Passwort, Update, Protokoll & Neustart sind in die Einstellungen gewandert.
- **⚙ Einstellungen** (Handy: ganzer Bildschirm, Tablet/PC: großer Dialog), Reiter:
  **Dieses Gerät** (Sprache, Notizen, Raumbild-Qualität, Ping, Bildschirm wach halten, Schriftgröße, Vibration, Warnungen) ·
  **Projekt** (Autospeichern, Start-Funktion, „Alles aus“-Zeit, Weiß/Amber mischen, Notfall-Looks – dieselben Elemente wie in
  Einrichten › DMX & Eingänge) · **Verbindung & Geräte** (QR/Kiosk, verbundene Geräte, Zustand, Profi-Zeiten) ·
  **Zugang** (Rollen-Übersicht „Wer darf was?“, ohne Anmeldung als Schalter, PINs, Konten, angemeldete Geräte mit „Abmelden“,
  KI-Assistent, Admin-Protokoll) · **System** (Update, Sicherungen, Protokoll, Neu starten).
  Direkt: `/app/#einstellungen/zugang` usw.; alte Einstiege (z. B. „Erste Schritte“ → Zugang) öffnen den passenden Reiter.
- **Speichern:** Standard „bei jeder Änderung“ (5 s nach der letzten Änderung, spätestens 30 s). Oben „● ungespeichert – speichern“,
  „⟳ speichert …“ (Status-Punkt blau), „✓ gespeichert“. Versionsliste mit Ortszeit und Kennzeichen **Autosave** / **von Hand**.

## Kopfzeile (ungespeichert → gespeichert)

| Gerät | Vorher | Nachher (ungespeichert) | Nachher (gespeichert) |
|---|---|---|---|
| Handy 390×844 | ![vorher](vorher-kopfzeile-handy.png) | ![nachher](nachher-kopfzeile-handy.png) | ![nachher](nachher-kopfzeile-gespeichert-handy.png) |
| Tablet quer 1340×800 | ![vorher](vorher-kopfzeile-tablet.png) | ![nachher](nachher-kopfzeile-tablet.png) | ![nachher](nachher-kopfzeile-gespeichert-tablet.png) |
| PC 1280×800 | ![vorher](vorher-kopfzeile-pc.png) | ![nachher](nachher-kopfzeile-pc.png) | ![nachher](nachher-kopfzeile-gespeichert-pc.png) |

## Menü ☰

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy | ![vorher](vorher-menue-handy.png) | ![nachher](nachher-menue-handy.png) |
| Tablet | ![vorher](vorher-menue-tablet.png) | ![nachher](nachher-menue-tablet.png) |
| PC | ![vorher](vorher-menue-pc.png) | ![nachher](nachher-menue-pc.png) |

## Zugang (vorher eigenes Fenster, nachher Reiter in den Einstellungen)

| Gerät | Vorher | Nachher |
|---|---|---|
| Handy | ![vorher](vorher-zugang-handy.png) | ![nachher](nachher-einstellungen-zugang-handy.png) |
| Tablet | ![vorher](vorher-zugang-tablet.png) | ![nachher](nachher-einstellungen-zugang-tablet.png) |
| PC | ![vorher](vorher-zugang-pc.png) | ![nachher](nachher-einstellungen-zugang-pc.png) |

## ⚙ Einstellungen – alle Reiter (neu)

| Reiter | Handy | Tablet | PC |
|---|---|---|---|
| Dieses Gerät | ![](nachher-einstellungen-geraet-handy.png) | ![](nachher-einstellungen-geraet-tablet.png) | ![](nachher-einstellungen-geraet-pc.png) |
| Projekt | ![](nachher-einstellungen-projekt-handy.png) | ![](nachher-einstellungen-projekt-tablet.png) | ![](nachher-einstellungen-projekt-pc.png) |
| Verbindung & Geräte | ![](nachher-einstellungen-verbindung-handy.png) | ![](nachher-einstellungen-verbindung-tablet.png) | ![](nachher-einstellungen-verbindung-pc.png) |
| Zugang | ![](nachher-einstellungen-zugang-handy.png) | ![](nachher-einstellungen-zugang-tablet.png) | ![](nachher-einstellungen-zugang-pc.png) |
| System | ![](nachher-einstellungen-system-handy.png) | ![](nachher-einstellungen-system-tablet.png) | ![](nachher-einstellungen-system-pc.png) |

## Projekte › Versionen

| Gerät | Vorher | Nachher (Autosave / von Hand) |
|---|---|---|
| Handy | ![vorher](vorher-projekte-versionen-handy.png) | ![nachher](nachher-projekte-versionen-handy.png) |
| Tablet | ![vorher](vorher-projekte-versionen-tablet.png) | ![nachher](nachher-projekte-versionen-tablet.png) |
| PC | ![vorher](vorher-projekte-versionen-pc.png) | ![nachher](nachher-projekte-versionen-pc.png) |
