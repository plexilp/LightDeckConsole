# Zustands-Rahmen – Bilder

Umsetzung der zehn Ideen „in der Bildsprache von Blind“ (siehe [KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md), Stand-Absatz
„Zustands-Rahmen“): **durchgezogen** = wirkt wirklich, **gestrichelt** = nur darübergelegt / vorgemerkt / als Nächstes,
**pulsierend** = läuft, **sich füllend** = blendet ein/aus. Code: `lightdeck/web/js/statusframes.js`, CSS am Ende von `css/ui.css`.
Beispiel „Unsere Kirche“ aus dem DMX Simulator auf dem Test-Pult **ohne DMX-Ausgang** – daher sind die Lampen-Kacheln in Live rot
gestrichelt („⚠ kein DMX-Ausgang“; im ⚠-Dialog „ausblenden“ nimmt es weg). Emojis fehlen in der Schrift des Test-Browsers (Kästchen).

| Was | Handy 390×844 | Tablet 820×1180 / 1180×820 | PC 1280×800 |
|---|---|---|---|
| Bedienen: läuft = pulsierender Rahmen, nächster Ablauf-Schritt gestrichelt | ![](phone-bedienen.png) | ![](tabp-bedienen.png) ![](tabl-bedienen.png) | ![](pc-bedienen.png) |
| Ablauf: Einblenden füllt den Rahmen, nächster Schritt gestrichelt, Mini-Raum unter „Als Nächstes“ | ![](phone-ablauf.png) | ![](tabp-ablauf.png) | ![](pc-ablauf.png) |
| Übersteuerung: Lampe in der Farbe des Reglers, „gesteuert durch …“, Vorrang-Rand rot gestrichelt nur bei echtem Übersteuern (Schnellzugriff, Mischpult) – Fader und Vorschauen nicht | ![](phone-live-uebersteuert.png) | ![](tabp-live-uebersteuert.png) ![](tabl-live-uebersteuert.png) | ![](pc-live-uebersteuert.png) |
| Raumbild antippen (Touch): Hinweis „gesteuert durch …“ | | ![](tabp-tap.png) | |
| Blackout: roter Rand + Leiste | ![](phone-blackout.png) | | ![](pc-blackout.png) |
| Blind: violetter Rand + Leiste, gelber Punkt an der Szene, Vorher/Nachher | ![](phone-blind-nachher.png) | ![](tabl-blind-nachher.png) | ![](pc-blind-nachher.png) ![](pc-blind-vorher.png) |
| Basis im Lied: „◐ Vorher“ während der Vorschau (Lampen in Lied-Violett übersteuert) | | | ![](pc-lied-vorher.png) |
