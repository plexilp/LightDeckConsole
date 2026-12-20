# Übersetzen (Weboberfläche)

Deutsch ist die Grundsprache. Weitere Sprachen liegen als JSON unter `lightdeck/web/lang/<code>/` (je Bereich eine Datei:
`core`, `bedienen`, `einrichten`, `einrichten2`, `server`, `sim`, `lieder`, `ki`, `shows`, `einstellungen`). Der **deutsche Text ist der Schlüssel**; fehlt eine Übersetzung, erscheint Deutsch.

## Im Code

```js
import { t, tn, locale } from './i18n.js';      // aus sim/: '../js/i18n.js'

t('Szene gespeichert')                               // einfacher Text
t('Szene „{name}“ gespeichert', { name: esc(n) })    // Platzhalter; in HTML die Werte selbst escapen
tn(count, '1 Lampe', '{n} Lampen')                   // Einzahl/Mehrzahl ({n} = count)
t('Eingang@@Tür')                                    // gleiches Wort, andere Bedeutung: deutsch „Eingang“, eigener Schlüssel
x.toLocaleString(locale(), { … })                    // statt 'de-DE'
```

Regeln:
- **Ganze Sätze** mit Platzhaltern statt zusammengesetzter Stücke (`t('{n} von {m} Lampen leuchten', …)`, nicht `n + t(' von ') + …`).
- **Nicht übersetzen:** selbst vergebene Namen (Szenen, Lampen, Gruppen, Layouts …), Methoden- und Ereignisnamen der API, Schlüssel,
  CSS-Klassen, `data-*`-Werte, localStorage-Schlüssel, Werte, die mit dem Server oder in Vergleichen benutzt werden.
- Steht HTML im Text (`<b>…</b>`), muss die Übersetzung dieselben Tags haben (die Prüfung meldet das).
- Texte in `confirm()`, `prompt()`, `banner()`, `title=`, `placeholder=`, `aria-label=` gehören dazu.
- Konstanten auf Modulebene dürfen `t()` benutzen: `i18n.js` lädt die Sprache, bevor andere Module laufen.
- **Meldungen vom Server** bleiben im Server deutsch; die Oberfläche übersetzt sie beim Anzeigen mit `tServer(msg)` (genauer Text oder
  Vorlage, `%1` → `{1}`). Die Prüfung sammelt sie aus `lightdeck/server/*.cpp` (Datei `server.json`).
- Statische Texte in `index.html` brauchen kein `t()` – `translateDom()` übersetzt sie beim Start. Bereiche mit selbst
  vergebenen Namen bekommen `translate="no"`.

## Prüfen

```sh
node lightdeck/tools/i18n-check.mjs              # Übersicht je Sprache, die ersten fehlenden Texte
node lightdeck/tools/i18n-check.mjs --all        # alle fehlenden
node lightdeck/tools/i18n-check.mjs --missing en # fehlende als JSON zum Ausfüllen
node lightdeck/tools/i18n-check.mjs --scan js/quick.js   # deutsche Texte, die noch kein t() haben (Heuristik)
node lightdeck/tools/i18n-check.mjs --strict     # CI: Fehler, wenn etwas fehlt oder Platzhalter/Tags nicht passen
```

## Neue Sprache

1. Ordner `lightdeck/web/lang/<code>/` mit denselben Dateien wie `en/` anlegen.
2. In `lightdeck/web/js/i18n.js` bei `LANGS` (Name der Sprache in ihr selbst) und `LOCALES` eintragen.
3. `--missing <code>` ausgeben lassen und ausfüllen, bis `--strict` grün ist.
