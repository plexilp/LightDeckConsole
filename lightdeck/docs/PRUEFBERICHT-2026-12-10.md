# Prüfbericht 10.12.2026 – Bedienung (PC, Tablet, Handy) und Verbindung

**Stand 10.12. abends: alles behoben außer V10 (Authelia, bewusst zurückgestellt)** – siehe Abschnitt „Behoben“ am Ende. Kennung: **V** = Verbindung/Abgleich (Prüfung durch einen Unteragenten,
mit echten Tests gegen den Server), **U** = Oberfläche (eigene Prüfung im Browser: PC 1366×768 mit Maus und Tastatur,
Tablet 820×1180 und Handy 390×844 mit Touch, 69 Seiten/Bereiche, 33 Dialoge). [TEST] = durch einen Test belegt,
[CODE] = aus dem Code gelesen, [BILD] = auf Bildschirmfotos gesehen.

## Schwerwiegend

- **V1 Halb offene Verbindung hängt unbemerkt** [TEST] – Handy gesperrt/WLAN kurz weg: die Seite zeigt weiter „verbunden“
  (grüner Punkt), Tippen zeigt sofort „an“, der Befehl kommt aber nie an; kein Zeitlimit, kein Fehler, bis der Browser
  nach Minuten selbst trennt. (ldc.js `call()` ohne Zeitlimit, kein Herzschlag, keine Prüfung bei „Tab wieder vorn“.)
- **V5 Layouts: zwei Geräte überschreiben sich** [TEST] – Layouts werden immer als Ganzes gespeichert, ohne Prüfung, ob sich
  inzwischen etwas geändert hat; wer zuletzt speichert, gewinnt, der andere merkt nichts. Verschärft: Tempo- und
  Submaster-Bedienung speichert jedes Mal das ganze Layout – ein Handy im Gottesdienst kann Layout-Änderungen vom Laptop
  zurückdrehen.

## Mittel

- **V2 Anzeige wird bei Fehlern nicht zurückgesetzt** [CODE] – scheitert ein Befehl, bleibt die Kachel „an“, Blackout
  markiert usw., nur ein Banner für 6 s.
- **V3 Fehler stumm verschluckt** [CODE] – Grand Master und Submaster: Fehler ohne Hinweis, Regler zeigt einen Wert, der
  nicht gilt.
- **V4 Element „Licht nach Musik“ und Update-Prüfung starten nie** [TEST] – ein Ereignis („hello“), auf das beide warten,
  wird nie ausgelöst: das Audio-Element zeigt „aus“, auch wenn es an ist; die automatische Update-Prüfung beim Verbinden
  läuft nicht (der rote Punkt am Menü kommt erst nach Öffnen von ☰ › Update).
- **V6 Tempo/Submaster als Bediener (PIN): Fehler „Layout nicht gespeichert“** [CODE] – Speichern von Layouts braucht
  Techniker-Rechte; der BPM-/Submaster-Wert geht beim Neuladen verloren.
- **V7 Layout-Änderung beim Verbindungsabbruch still verloren** [CODE] – nach dem Wiederverbinden wird der Server-Stand
  geladen, die eigene Änderung ist weg.
- **V8 Szenen-Editor: falsche „woanders geändert“-Meldung bei langsamer Verbindung** [TEST] – Regler senden alle 100 ms,
  ohne auf die Antwort zu warten; über die öffentliche Domain kommt es zu Konflikten, Neuladen, Reglerwert weg.
- **V9 Abläufe: Konfliktprüfung wirkungslos** [CODE] – bearbeiten zwei Geräte denselben Ablauf, überschreibt der zweite
  den ersten ohne Hinweis.
- **U1 Einrichten auf dem Tablet: kaum Platz für den Inhalt** [BILD] – Bühne, „Erste Schritte“ und drei Reihen Navigation
  belegen oben gut die Hälfte, unten Master-Leiste, Blackout/Alles aus und Bereiche (~200 px) – für Editor und Listen
  bleiben ~300 px (Hochformat). Am PC ähnlich (Inhalt beginnt erst bei ~550 von 768 px).
- **U2 Layout-Elemente schneiden Inhalt ab** [BILD] – „Ablauf“ in Größe „breit“: die Knöpfe Zurück/Start/Stopp sind unten
  abgeschnitten (PC und Tablet); Raster mit großen Lücken und ungleichen Höhen (Tablet).
- **U3 Kacheln nicht per Tastatur bedienbar** [TEST] – am PC erreicht die Tab-Taste die Kacheln/Elemente im Layout nicht
  (nicht fokussierbar); nur über zugewiesene Tasten.
- **U4 Uneinheitliche Knöpfe** [TEST] – 48 verschiedene Knopf-Stile, 7 Eckenrundungen (Pillen in Navigation, 10 px
  Werkzeuge, 8 px in Editoren, 6 px Raster-Knöpfe …), unterschiedliche Höhen (22–48 px) für gleiche Aufgaben.

## Leicht

- **V10 Anmeldung bei Authelia abgelaufen: endlos „getrennt“** [CODE, Verdacht] – kein Hinweis „Seite neu laden/anmelden“.
- **V11 Server erkennt verschwundene Handys spät** [CODE] – kein Prüfen der Ping-Antworten; Ereignisse ohne Puffergrenze.
- **V12 Jede kleine Änderung lädt auf allen Geräten das ganze Projekt neu** [TEST] – 20 Szenenwerte → 60 Neuladungen auf
  dem anderen Gerät (auch Autospeichern löst es aus); Last auf dem Pi, Neuzeichnen mitten in der Bedienung.
- **V13 Umbenennen kommt in Einrichten-Listen des anderen Geräts nicht an** [TEST] (in den Kacheln schon).
- **U5 Handy: Solo-Gruppe läuft rechts aus dem Bild** [BILD] – vierte Szene halb sichtbar, dass man seitlich wischen kann,
  ist nicht erkennbar.
- **U6 Handy: „Farben/Kanäle“ im Bereich Live abgeschnitten** [BILD] („Kan…“).
- **U7 Zu kleine Tippflächen** [TEST] – „ungespeichert – speichern“ (24 px hoch, überall), XY-Feld „Freigeben“/„merken“
  (20 px), 💡 in der Gruppen-Anordnung (17 px), ▲▼⧉ im Schritt-Editor (26–28 px), Auswahl „Gruppe“ im Bereich Live (27 px).
- **U8 Tablet hochkant: Kopfzeile bricht unschön um** [BILD] – ⚠ und ☰ allein in einer zweiten Zeile.
- **U9 Raum am Handy: Lampen-Beschriftungen überlappen** [BILD] und sind am Rand abgeschnitten.
- **U10 Eingabefelder ohne Beschriftung für Vorleser/Screenreader** [TEST] – „Einblenden“ im Schritt-Editor; Symbol-Knöpfe
  ohne Namen in Stoppuhr (▶ ↺) und Ablauf-Element (◀ ■).
- **U11 Planer: Feld „Login-Token“ anders gestaltet** [BILD] (grau, niedriger) als die übrigen Felder.

## Detail

- **V14** Nach dem Wiederverbinden wird dreimal abonniert (jedes Mal alle Universes neu); offene Editoren (Szene, Ablauf)
  laden nach einer Pause nicht nach; Grand-Master-Regler ohne „Abbruch“-Behandlung (kann festhängen); nach einem
  Server-Neustart (Update) laufen keine Szenen mehr, Master/Blackout zurückgesetzt – gut zu wissen für den Gottesdienst.
- **U12** ldc.css ist durch viele nachträgliche Blöcke gewachsen (882 Zeilen, Regeln überschreiben sich gegenseitig) –
  macht Design-Änderungen fehleranfällig.

## Geprüft und in Ordnung

- **Abgleich zweier Geräte (PC + Handy, über die Oberfläche)** [TEST]: Szene an (0,15 s), Alles aus, Master, Blackout,
  neues Layout, umbenannte Szene in den Kacheln (0,3 s), Ablauf weiter – alles kam an.
- **Wiederverbinden** [TEST]: Backoff 0,5–5 s, nach Server-Neustart von selbst zurück, Rolle bleibt; offene Befehle werden
  beim Trennen sofort abgelehnt; ohne Verbindung sind Kacheln/Fader gesperrt (sofern die Trennung erkannt wird, siehe V1).
- **Nach dem Wiederverbinden** wird der ganze Zustand nachgeladen (laufende Funktionen, Master, Blackout, Fader, Layouts …).
- **Fader-Spam** [TEST]: 900 Nachrichten ohne Warten – am Server stimmt der letzte Wert, Reihenfolge bleibt.
- **Viele Verbindungen** [TEST]: 300 Verbindungen auf/ab, Abbrüche mitten in einer Antwort – Server stabil (Speicher,
  Dateien); ein langsamer Leser bremst andere nicht.
- **Dialoge** [TEST]: alle 33 passen auf PC, Tablet und Handy ins Bild, lassen sich schließen, Esc schließt.
- **Erreichbarkeit** [TEST]: in allen Bereichen und Einrichten-Seiten lässt sich bis zum letzten Element scrollen, nichts
  bleibt hinter Master-Leiste oder Bereichs-Tabs; kein Überlauf nach rechts außer U5/U6.
- **Tastatur** [TEST]: Tab-Reihenfolge sinnvoll (Bereiche → Werkzeuge → Inhalt), Fokus fast überall sichtbar, Esc schließt.
- **Touch** (frühere Prüfungen): Wischen löst nichts aus, Halten zum Verschieben, Fader am Griff, 3D-Bühne mit Finger.
- **Keine JavaScript-Fehler** in allen 69 Ansichten.

## Behoben (10.12.2026)

- **V1, V11, V14:** Zeitlimit je Befehl (6 s, Import/Export länger), Herzschlag alle 10 s und beim Zurückkehren in den Tab; der Server
  trennt stumme Verbindungen nach 25 s. Nach dem Wiederverbinden nur ein Abonnement; Regler mit Abbruch-Behandlung.
- **V2, V3:** scheitert ein Befehl, wird die Anzeige sofort mit dem Server abgeglichen (Kacheln, Fader, Master, Blackout).
- **V4:** das Ereignis „hello“ wird wieder ausgelöst (Licht nach Musik, Update-Prüfung).
- **V5, V7:** Layouts mit Revision: gleichzeitige Änderungen an verschiedenen Layouts werden zusammengeführt, beim selben Layout
  Hinweis; Änderungen ohne Verbindung werden nach dem Wiederverbinden nachgereicht.
- **V6:** Tempo und Submaster als eigene Live-Werte (Bediener darf sie setzen), das Layout bleibt unangetastet.
- **V8:** Szenen-Editor sendet immer nur einen Stand zur Zeit, nichts geht verloren. **V9:** Konfliktprüfung im Ablauf-Editor wirkt.
- **V12:** Neuladen nur noch, wenn sich die Projekt-Struktur ändert. **V13:** Umbenennen kommt überall an.
- **U1:** Einrichten am Tablet/PC: Bühne standardmäßig aus (per „Bühne“ zuschaltbar), Navigation als Auswahl bzw. ab 1100 px als Seitenleiste.
- **U2/U5:** Ablauf-Element hoch genug; Solo-Gruppe am Handy zweispaltig. **U3:** Kacheln per Tab erreichbar, Enter/Leertaste schaltet.
- **U4:** allgemeine Knöpfe einheitlich (10 px Rundung, Höhe 34–40 px, gleiche Fläche), Gelb nur für die Hauptaktion; Pillen für
  Bereiche/Umschalter; Layout-Kacheln und -Elemente behalten bewusst ihren farbigen Stil.
- **U6–U11:** Farben/Kanäle bricht um, größere Tippflächen bei Touch, Tablet-Kopfzeile einzeilig, Raum-Beschriftungen ohne Überlappung,
  Beschriftungen für Vorleser, Login-Token-Feld wie die übrigen.
- **U12 (teilweise):** doppelte Regeln für Hauptknöpfe zusammengefasst; eine komplette Neuordnung von ldc.css steht noch aus.
