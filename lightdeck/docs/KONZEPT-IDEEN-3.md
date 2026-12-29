# Ideen-Sammlung 3: alltagstauglich für die breite Masse

Stand 2026-12-25 – gesammelt. **Freigabe 2026-12-28:** 1–9, 11 und 13, aufgeteilt in Pakete 1–5 (je ein Ticket in Notion); 10 und 12 nicht.
**Paket 1** (2 Lampe finden, 7 Erklär-Modus, 8 Gesundheits-Check) ist auf `feature/redesign` umgesetzt (js/lampfind.js, js/glossary.js,
js/healthcheck.js + js/core/healthcheck.js).
**Paket 2** (1 Einrichtungs-Assistent, 3 Stimmungs-Pakete) ist auf `feature/redesign` umgesetzt (js/rigwizard.js + js/core/rigplan.js,
js/moodpack.js + js/core/moodpacks.js).
**Paket 5** (Beamer/Liedtext): Konzept und Machbarkeit in KONZEPT-BEAMER.md (noch nicht gebaut).
**Paket 4** (10 Vorlagen teilen, 12 Verlauf) ist auf `feature/redesign` umgesetzt (server/ldcapi_template.cpp, ldcfxconvert.cpp,
ldchistory.cpp + ldcapi_history.cpp; js/templates.js, js/history.js; Abschnitt „Vorlagen“ in KONZEPT-TEILIMPORT.md). Vor dem Bau der übrigen Pakete je ein kurzes Konzept im Ticket.
Zielgruppe: Ehrenamtliche, Gemeinden, Vereine, Schulen, kleine Bühnen.

## A. Einstieg ohne Vorwissen
1. **Einrichtungs-Assistent „In 5 Minuten zum Licht“** – fragt Raum, Lampen (Foto vom Typenschild / Suche / „weiß ich nicht“),
   Anschluss; legt Adressen, Gruppen, Grundstimmungen und Layout an; testet jede Lampe mit 💡 („Leuchtet die richtige?“).
2. **„Lampe finden“ per Adress-Lauf** – unbekannte Lampe blinkt, im Raumbild antippen, wo sie hängt; Raum entsteht nebenbei.
3. **Stimmungs-Pakete nach Anlass** – Gottesdienst, Konzert, Theater, Vortrag, Party, Hochzeit: ein Tipp legt passende Szenen
   für die vorhandenen Lampen an.

## B. Bedienen im Ernstfall
4. **Bediener-Modus „Nur das Nötigste“** – riesige Knöpfe, nur freigegebene Stimmungen, kein Einrichten (Rollen gibt es schon).
5. **Spickzettel und Probe-Modus** – Ablauf vorher blind durchgehen (nur Vorschau), Spickzettel „wann was drücken“ drucken.
6. **Fernbedienung für Redner/Pastor** – Link nur mit „Weiter/Zurück“ für den Ablauf.

## C. Weniger Technik-Wissen nötig
7. **Farbe per Foto oder Stimmungswort** – Foto/Plakat → passende Szene; oder „warm“, „kalt“, „festlich“, „ruhig“.
8. **Erklär-Modus** – ⓘ überall erklärt Begriffe (Universe, Modus, Chaser …) in einem Satz.
9. **Gesundheits-Check vor der Veranstaltung** – Verbindung, Ausgänge, Adress-Überschneidungen, Lampen (wo möglich),
   Akku/WLAN des Tablets, gespeichert? → „Alles bereit ✓“ oder genau, was fehlt.

## D. Zusammenarbeit und Sicherheit
10. **Projekt-Vorlagen teilen** – Gemeinde exportiert als Vorlage, andere lädt und passt nur Adressen an.
11. **Automatische Sicherung nach draußen** – Nextcloud oder USB-Stick am Pi.
12. **„Was wurde geändert?“-Verlauf** – mit Name und Zeit, „auf Stand von Sonntag zurück“.

## E. Mehr Wow für wenig Aufwand
13. **Licht nach Musik ohne Einstellen** – nur „ruhig / mittel / Party“, Beat aus dem Mikrofon.
14. **Kalender-Anbindung** – Google/ChurchTools-Termine: Grundstimmung zur Uhrzeit oder Erinnerung.
15. **Beamer/Liedtext-Anbindung** – OpenLP, ProPresenter, Songbeamer: Folie/Strophe schaltet den passenden Lied-Teil.

## Bereits geplant (KONZEPT-IDEEN-2.md, zurückgestellt)
Stufe II (Fächern/Spiegeln, Vorrang-Knopf), Stufe III (Live-Regler, BPM aus dem Ton, MIDI-Clock),
Stufe IV (OSC/Companion, GDTF, Move in Dark), Show-Stufe S2.

## Empfehlung (2026-12-25)
Zuerst 1 (Assistent), 9 (Gesundheits-Check), 15 (Liedtexte steuern Licht); 4 (Bediener-Modus) ist schnell gemacht.
