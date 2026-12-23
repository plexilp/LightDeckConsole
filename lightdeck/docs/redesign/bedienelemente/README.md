# Bedienelemente – Suche mit eigenen Inhalten, eigenes Auswahlfeld, eigene Rückfragen

Nachtrag zum Redesign ([KONZEPT-REDESIGN.md](../../KONZEPT-REDESIGN.md)), Branch `feature/redesign`.
Bilder auf Handy (390), Tablet hochkant und quer (iPad 820×1180) und PC (1280×800), Handy/Tablet mit Touch bedient.
Emojis fehlen in der Schrift des Test-Browsers (Kästchen).

Neu aufnehmen: LightDeck mit frischem Test-Home starten (`sh lightdeck/dev/run.sh -w`), dann
`node lightdeck/dev/ui-check.mjs lightdeck/docs/redesign/bedienelemente [--search] [--select] [--dialog]`.

## 1. Suche findet eigene Inhalte (`js/orient.js`)

Strg+K / 🧰 › 🔍 und die Suche der Einrichten-Startseite finden alles selbst Angelegte: Lieder, Szenen, Abläufe, Sequenzen, Shows,
RGB-Muster, Bewegungen, Kollektionen, Skripte, Audio/Video, gespeicherte **Pläne**, **Gerätetypen** (benutzte und eigene, auch
umbenannte – mit Hersteller daneben), **Layouts**, Gruppen, **Kanalgruppen**, **Paletten**, **Zeitpläne**. Einzelne Lampen nicht.
Unter jedem Treffer steht die Art als kleines Schild in der Bereichsfarbe. Rangfolge: beginnt so › jedes Wort am Wortanfang › enthält,
ohne Groß-/Kleinschreibung und Akzente. Antippen öffnet das Ding über die vorhandenen Wege (mit Rückweg-Chip).

| Handy | Tablet quer | PC |
|---|---|---|
| ![](suche-gott-handy.png) | ![](suche-gott-tablet-quer.png) | ![](suche-geraetetyp-pc.png) |

## 2. Eigenes Auswahlfeld (`js/uiselect.js`)

Für Navigations-Auswahlen: Einrichten (Handy, Tablet hochkant), Layout in Bedienen, Ablauf-Auswahl. Jede Zeile mit Streifen in ihrer
Bereichsfarbe; Handy: Blatt von unten mit großen Zeilen; PC/Tablet: Liste unter dem Knopf, Pfeiltasten, Pos1/Ende, Enter, Esc,
Buchstaben springen. Danebentippen schließt. Das `<select>` bleibt (unsichtbar) die Quelle – Wert und `change` wie bisher.

| Handy | Tablet hochkant | PC |
|---|---|---|
| ![](auswahl-offen-handy.png) | ![](auswahl-offen-tablet-hoch.png) | ![](auswahl-ablauf-pc.png) |
| ![](auswahl-layout-handy.png) | ![](auswahl-ablauf-tablet-hoch.png) | ![](auswahl-layout-pc.png) |

## 3. Eigene Rückfragen (`js/uidialog.js`)

Alle `alert`/`confirm`/`prompt` (118 Stellen) sind eigene Dialoge (`uiAlert`, `uiConfirm`, `uiPrompt`, Promise). Regeln:
Esc = Abbrechen; Danebentippen schließt nur Hinweise; Gefährliches mit rotem Knopf und klarem Verb („Löschen“, „Überschreiben“,
„Ersetzen“ …), Fokus zuerst auf „Abbrechen“; Eingaben mit markierter Vorgabe, Enter bestätigt; nach dem ersten Klick gesperrt;
liegen immer oben (auch über Schubladen und Dialogen). Nur „beforeunload“ (Smart Home) bleibt beim Browser.
Tests: `lightdeck/tests/uidialog-bridge.mjs` lässt die Rückfragen wie Browser-Dialoge über `page.on('dialog')` beantworten;
in der Seite gibt es `window.ldc.dialogs.autoAnswer`.

| Handy | Tablet quer | PC |
|---|---|---|
| ![](dialog-confirm-handy.png) | ![](dialog-prompt-tablet-quer.png) | ![](dialog-alert-pc.png) |
| ![](dialog-prompt-handy.png) | ![](dialog-confirm-tablet-quer.png) | ![](dialog-confirm-pc.png) |
