# Konzept: Lieder mit Teilen, klare Gruppen-Auswahl, Lampen im Raum auswählen

Stand 2026-12-15, Auftrag des Users (Gespräch über „Ableton“-Shows: Live-Kirchenband ohne Klick/festes Tempo).
Leitlinien wie immer: alles über QLC+ (API v2), Handy/Tablet/PC gleichwertig (Handy darf mehr scrollen, aber nichts
braucht zwingend einen PC), großer Bildschirm wird ausgenutzt, verständlich für Ehrenamtliche.

---

## Teil A – Lieder mit Teilen („Lied-Ansicht“)

### A.1 Problem und Idee
Eine Zeitachse (Show) passt nicht: die Band spielt ohne Klick, mal schneller, mal langsamer, wiederholt spontan Refrains.
Deshalb: **Licht folgt dem Lied-Teil, nicht der Uhr.** Jemand tippt „Refrain“, das Licht blendet weich über. Weiter-Knopf für
die geplante Reihenfolge, freies Springen für Spontanes.

### A.2 Begriffe
- **Lied**: z. B. „Großer Gott, wir loben dich“. Wird einmal gepflegt und in vielen Gottesdiensten benutzt.
- **Teil**: Intro, Strophe, Pre-Chorus, Refrain, Bridge, Instrumental, Outro, Schluss (frei benennbar, Art aus einer Liste).
- **Basis**: die Grundstimmung des Lieds (eine Szene). Damit sieht das ganze Lied zusammenhängend aus.
- **Variation**: ein Teil = Basis + Änderungen (z. B. Refrain heller und mit Farbwelle, Bridge nur hinten blau).
- **Reihenfolge**: geplanter Ablauf der Teile im Lied (Strophe 1 → Refrain → Strophe 2 → Refrain → Bridge → Refrain → Schluss).
  Teile dürfen mehrfach vorkommen; es ist dieselbe Variation.
- **Gottesdienst-Ablauf**: die Lieder (und andere Punkte) in Reihenfolge – wie heute im Planer/Ablauf.

### A.3 Abbildung auf QLC+ (alles läuft in QLC+, auch ohne Browser)
- **Teil-Szene** je Variation: eine echte QLC+-Szene „Lied › Refrain“ = Basis-Werte + Änderungen, von LightDeck *berechnet*
  (materialisiert). Ändert man die Basis, rechnet LightDeck alle Teil-Szenen neu – nur die geänderten Kanäle eines Teils bleiben.
  (Collection aus Basis + Änderungs-Szene wäre auch denkbar, scheitert aber an HTP: ein Teil könnte nichts dunkler machen.)
- **Effekte** eines Teils (RGB-Muster, Bewegung, Lauflicht): als Kollektion „Lied › Refrain“ = Teil-Szene + Effekte.
- **Lied** = QLC+-Ablauf (Chaser) „Lied: Großer Gott“, Schritte = Teile in der Reihenfolge, **Halten ∞** (läuft nicht selbst
  weiter), Überblendzeit je Teil.
- **Gottesdienst-Ablauf** = Ablauf, dessen Schritte die Lied-Abläufe sind (QLC+ kann Abläufe in Abläufen). Der Planer legt
  ihn wie heute an; ein Lied mit Teilen ersetzt dort einfach die bisherige „Stimmung je Lied“ (songMoods → Lied-Ablauf).
- **Metadaten** (Art der Teile, Basis, Änderungen, Farbe der Kacheln) in `project.extra` „songs“ – die Wiedergabe braucht
  sie nicht, nur Pflege und Anzeige.

### A.4 Steuerung (Server, damit es auch per Numpad/MIDI ohne Browser geht)
Neue API `song.*` (Datei `ldcapi_songs.cpp`), Zustand als Ereignis `song.state` an alle Geräte:
- `song.go { song?, part? }` – Lied/Teil anspringen (startet bei Bedarf den Gottesdienst-Ablauf am passenden Lied).
- `song.next` – nächster Teil laut Reihenfolge; am Liedende: anhalten (Entscheidung des Users).
- `song.prev`, `song.nextSong`, `song.prevSong`, `song.stop`.
- Eingangs-Aktionen (Tasten & Regler, Numpad): Weiter, Zurück, nächstes/voriges Lied, Teil-Art direkt (z. B. Numpad 1 =
  Strophe, 2 = Refrain, 3 = Bridge – springt zum nächsten Vorkommen dieser Art).

### A.5 Pflege – Einrichten › Lieder
- **Liste der Lieder** (Suche, Ordner wie bei Szenen). „＋ Lied“, Duplizieren, Löschen. Aus dem Planer: unbekannter Titel →
  „als Lied anlegen“.
- **Lied-Editor** (eine Seite, von oben nach unten – passt aufs Handy, am PC zwei Spalten):
  1. **Basis**: vorhandene Szene wählen · „aktuelles Licht übernehmen“ · „neue Szene“ (öffnet den Szenen-Editor/Teil C).
  2. **Teile**: Kacheln mit Art + Name + Farbe; „＋ Teil“ mit Vorlagen (Strophe, Refrain, Bridge …). Je Teil:
     - „wie Basis“ oder Änderungen: **Energie** (dunkler/heller in Stufen), **Farbe für Gruppe/Auswahl** (Teil C),
       **Effekt dazu** (RGB-Muster/Bewegung/Lauflicht), **Überblendzeit**.
     - Anzeige, was sich gegenüber der Basis ändert („Refrain: +30 % · Bühne blau · Farbwelle“), ↺ zurück auf Basis.
     - ▶ Probieren (übersteuert nicht, spielt die Teil-Szene).
  3. **Reihenfolge**: Teile in eine Zeile ziehen/antippen (Strophe, Refrain, Strophe, Refrain …), Wiederholungen erlaubt.
- Vorlagen-Lied: „Neues Lied wie …“ übernimmt Teile und Reihenfolge eines anderen Lieds.

### A.6 Bedienen – Lied-Ansicht
Eigener Platz im Bereich **Ablauf** (Umschalter „Liste | Lied“) und als **Layout-Element „Lied“** (für Kiosk/Pi):
- Oben: aktuelles Lied groß, links/rechts „◀ voriges Lied / nächstes Lied ▶“, darunter die Lied-Liste des Gottesdienstes
  (klein, antippbar).
- Mitte: **Teil-Kacheln** in Reihenfolge (aktueller Teil hervorgehoben, nächster markiert) – große Tippflächen, Farbe je Art.
  Unter den Kacheln eine Zeile „Springen“ mit den Teil-Arten (Strophe · Refrain · Bridge …) für Spontanes.
- Unten: großer **Weiter**-Knopf (nächster Teil), Zurück, Anzeige „als Nächstes: Refrain“.
- Handy hoch: Kacheln zweispaltig, Weiter unten fixiert; Tablet/PC: Kacheln in Reihen, daneben die Lied-Liste.

### A.7 Später (nicht in der ersten Stufe)
- Folien-Kopplung: Folienname „Refrain 1“ (OpenLP/ProPresenter) → Teil „Refrain“.
- **Energie-Fader**: ein Regler skaliert Helligkeit/Effekt-Tempo des aktuellen Teils.
- In der Probe „mittippen“ und die Reihenfolge so übernehmen.

---

## Teil B – Klare Gruppen-Auswahl in Szenen

### B.1 Problem
Wählt man „Alle RGB“, werden auch „Links“, „Rechts“, „Vorne“, „Hinten“ und alle Lampen mit angehakt. Man sieht nicht, dass
man nur „Alle RGB“ gewählt hat; in der Szene gilt die zuerst gewählte Gruppe, ohne dass das sichtbar ist.

### B.2 Lösung
- **Auswahlliste mit drei Zuständen**: ✓ selbst gewählt (kräftig) · ◐ „enthalten über ‚Alle RGB‘“ (grau, mit Hinweis) · ☐.
  Antippen einer enthaltenen Untergruppe macht sie nicht zur eigenen Karte, sondern öffnet „Untergruppe anders färben?“.
- **Szene zeigt nur die selbst gewählten Gruppen als Karten.** Untergruppen erscheinen in der Karte als **Chips**
  (Links · Rechts · Vorne · Hinten): Chip antippen = diese Lampen auswählen und ihnen eine eigene Farbe/Helligkeit geben.
- **Ausnahmen sichtbar**: Lampen mit eigenen Werten bekommen in der Karte eine Markierung („eigene Farbe“) und „↺ wie Gruppe“.
- Überschrift der Karte zeigt, wo die Werte herkommen („Alle RGB – 12 Lampen, 2 mit eigener Farbe“).

---

## Teil C – Lampen im Raum auswählen (2D/3D) statt in der Liste

### C.1 Idee
Im Raumbild (Grundriss oder 3D) Lampen **antippen statt suchen** – auch bei 100 Lampen ohne Namen auswendig zu kennen.
Im Auswahl-Modus wird **nichts verschoben** (das bleibt der Raumeinrichtung vorbehalten).

### C.2 Bedienung
- **Antippen** = auswählen/abwählen (Mehrfachauswahl ist der Normalfall). Im **Grundriss** zusätzlich **Rechteck ziehen**.
- **Schnellwahl-Chips** über dem Bild: Gruppen („Alle RGB“, „Links“ …), „alle“, „keine“, „umkehren“, „gleiche Lampenart“.
- Ausgewählte Lampen leuchten im Bild mit Rahmen; die Liste darunter markiert dieselben (beides bleibt synchron).
- **Auswahl-Leiste** (unten fest, auf allen Geräten gleich): „5 Lampen“ · 🎨 Farbe · ☀ Helligkeit · Palette · Kanäle … · ✕.
  Farbe nutzt die bekannte Farbauswahl (mit nur den Reglern, die die gewählten Lampen haben).

### C.3 Wo es gilt
1. **Szenen-Editor** (Hauptfall): Werte gehen in die offene Szene (bzw. den offenen Lied-Teil, Teil A).
2. **Sequenz-Schritt** und **Lied-Teil** (Änderungen eines Teils).
3. **Schnellzugriff/Gruppen-Farbe** (Übersteuern live).
4. **Gruppe aus Auswahl anlegen**, **Fader-Ziel** aus Auswahl.

### C.4 Platz auf den Geräten
- **PC / Tablet quer**: Raumbild links groß, Liste/Editor rechts, Auswahl-Leiste unter dem Editor.
- **Tablet hoch / Handy**: Raumbild oben (Höhe ziehbar, einklappbar), Liste darunter, Auswahl-Leiste unten fixiert.
  Auf dem Handy startet der **Grundriss** (Lampen leichter zu treffen), 3D per Umschalter; zwei Finger = zoomen/schieben.
- Kleine Lampen-Ziele werden beim Antippen großzügig getroffen (nächste Lampe im Umkreis), Doppeltreffer → kleine Auswahlliste.

### C.5 Technik
- `sim/stage.js` hat schon Treffertest (Raum-Editor) → neuer Modus `select` (kein Ziehen), Rechteck im Grundriss.
- Gemeinsames Modul `js/lampselect.js`: Auswahl-Zustand, Chips, Auswahl-Leiste; Ereignis „Auswahl geändert“ für Szenen,
  Sequenzen, Lied-Teile, Schnellzugriff.

---

## Stufen

1. **B** – Gruppen-Auswahl klar machen (klein, sofort spürbar).
2. **C** – Lampen im Raum auswählen + Auswahl-Leiste im Szenen-Editor (danach in Sequenz/Schnellzugriff).
3. **A1** – Lieder: Datenmodell, Pflege (Basis, Teile, Reihenfolge), Teil-Szenen berechnen.
4. **A2** – Lied-Ansicht im Ablauf + Layout-Element + `song.*` im Server + Tasten/Numpad.
5. **A3** (später, auf Ansage) – Folien-Kopplung, Energie-Fader, Probe-Mitschnitt.

Jede Stufe: API-/Browser-Tests, Gerätecheck Handy/Tablet/PC, alle Sprachen (CI prüft streng), Hilfe, develop.

## Entscheidungen des Users (2026-12-15)
- Variationen: **Basis + Änderungen** (Basis ändern → Teile ziehen mit, außer ihren eigenen Änderungen).
- **Lied-Bibliothek**: Lieder einmal pflegen, der Planer nimmt sie für jeden Gottesdienst.
- „Weiter“ am Liedende: **anhalten**; „nächstes Lied ▶“ wechselt bewusst.
- Reihenfolge: **B → C → A**.

## Stand
- **B** erledigt (2026-12-15): selbst gewählte Gruppen markiert, „über …“, Teile anders färben, „eigene Farbe“ ↺.
- **C** erledigt für den Szenen-Editor (2026-12-15): `js/lampselect.js`, Auswahl-Modus in `sim/stage.js`, Auswahl-Leiste.
  Nachgezogen (2026-12-15): **„🎚 Kanäle …“** in der Leiste – Feld mit einem Regler je Kanalart der gewählten Lampen (Dimmer, Farben, Weiß/Amber/UV,
  Strobe, Pan/Tilt …, bei gleichen Bereichen auch die Auswahl der Programme; „2/5“ = nur manche Lampen haben den Kanal), nur bei Nutzern mit
  `chanValues`; **„＋ Gruppe“** legt aus der Auswahl eine Lampengruppe an (`group.create`, Name per Rückfrage, erscheint als Schnellwahl-Chip).
  **Sequenz-Schritt** (`seqlight.js`, „👆 Im Raum auswählen“ unter „Licht von Schritt …“): Auswahl im Raumbild ↔ Chips der Lampen, Leiste setzt
  Farbe/Helligkeit/Kanäle im Schritt (Lampen außerhalb der Sequenz werden genannt). **Schnellzugriff** (`quick.js`, „👆 Im Raum auswählen“):
  Farbknöpfe, Helligkeit, Leiste, Palette und Kanäle übersteuern die gewählten Lampen live (Schlüssel `quick-sel`, gesammelt bis „Freigeben“).
  **PC/Tablet quer** (ab 1000 px, quer): Raumbild links über die ganze Höhe (bei offenen „Kanälen“ darunter), Liste/Editor rechts, Leiste darunter.
  Die Auswahl endet beim Wechsel in einen anderen Bereich (`areaChanged`); Ereignis `ldc:lampselect` (window) bei jeder Änderung.
  Offen: Lied-Teil hat (noch) keine „Kanäle …“ (Änderungen eines Teils kennen nur Farbe/Helligkeit); „Fader-Ziel aus Auswahl“ (C.3.4).
- **A1** erledigt (2026-12-15): Einrichten › Gottesdienst › Lieder (`js/songs.js`), Daten in `project.extra` „songs“.
  Basis (Szene wählen, „📷 aktuelles Licht übernehmen“ über `scene.create` mit `capture`, „＋ neue Szene“ öffnet den Szenen-Editor),
  Teile mit Vorlagen (Art, Name, Kachelfarbe), Änderungen: Energie in 10-%-Stufen (Dimmer, ohne Dimmer die Farbkanäle), Farbe je Gruppe
  oder für eine Auswahl im Raumbild (`lampselect.js`), Effekte (RGB-Muster/Bewegung/Ablauf/Sequenz) → Kollektion „Lied › Teil ✦“,
  Überblendzeit, Zusammenfassung, ↺ wie Basis, ▶ Probieren. Reihenfolge mit Antippen/◀ ▶/✕ und Ziehen (PC).
  Berechnung im Browser: Teil-Szene „Lied › Teil“ = Basis + Änderungen (nur geänderte Werte werden geschrieben), Teile ohne Änderungen
  benutzen direkt die Basis-Szene; Lied = Ablauf „Lied: Titel“ (Halten ∞, Überblendzeit je Teil), alles im Ordner „Lieder/<Titel>“.
  Neu berechnet beim Öffnen, bei „⟳ neu berechnen“ und wenn sich die Basis-Szene ändert, während das Lied offen ist.
  Planer: gleicher Titel → Lied-Ablauf statt Stimmung (songMoods bleibt wie bisher), unbekannte Lieder „🎵＋ als Lied anlegen“. Kein neues C++.
  Offen: Teil-Szenen landen wie jede neue Szene in Layouts mit „Neue Szenen automatisch hierher“ (bräuchte eine kleine Server-Option);
  die Basis wird nur neu eingerechnet, solange LightDeck das Lied öffnet (Änderung der Basis im QLC+-Editor ohne offenes Lied → beim nächsten
  Öffnen); A2 (Lied-Ansicht, `song.*`, Tasten/Numpad) folgt.
- **A2** erledigt (2026-12-15): Server `song.*` in `lightdeck/server/ldcapi_songs.cpp` – `song.state` (Gast), `song.go {song?, part? | index?}`,
  `song.next`, `song.prev`, `song.nextSong`, `song.prevSong`, `song.stop`, `song.kind {kind}` (ab Bediener); Ereignis `song.state`
  (Thema „functions“, nur bei Änderungen) mit Lied, Teil, Art, nächstem Teil, Teilen, Lied-Liste und Gottesdienst-Stand – auch wenn ein Ablauf
  anders weiterläuft (Schritt-/Start-/Stopp-Signale, Änderung an „songs“). Index = Schritt im Lied-Ablauf.
  Entscheidungen: „Weiter“ am Liedende bleibt stehen, „Zurück“ am Anfang auch; `song.kind` sucht das nächste Vorkommen nach dem aktuellen
  Teil (rundherum im Lied). Aktuelles Lied = Lied im laufenden Gottesdienst-Ablauf (Ablauf mit Lied-Abläufen als Schritte), sonst ein laufendes
  Lied, sonst das zuletzt gewählte. **Springen im laufenden Gottesdienst:** läuft das Lied schon, bekommt nur der Lied-Ablauf den Schritt;
  sonst bekommt der Lied-Ablauf den Teil als Start-Schritt (QLC+ übernimmt ihn beim Start) und der Gottesdienst-Ablauf springt auf den Schritt
  mit dem Lied (ab dem aktuellen, sonst den ersten) – QLC+ beendet dabei das bisherige Lied selbst. Kommt das Lied im laufenden Gottesdienst nicht
  vor, wird der Gottesdienst-Ablauf gestoppt und das Lied läuft allein. Nächstes/voriges Lied: im Gottesdienst das nächste Lied nach dem
  aktuellen Schritt (andere Punkte übersprungen), sonst Reihenfolge der Bibliothek; am Ende bleibt es. Weiter auf einem Nicht-Lied-Punkt
  (z. B. Predigt) = nächstes Lied. Stopp beendet Lied (und Gottesdienst-Ablauf) – Ausblenden mit der Überblendzeit des Teils (`songs.js` setzt
  sie je Schritt jetzt auch als Ausblendzeit). `scene.create` kennt `autoLayouts: false` (Teil-Szenen landen nicht mehr in Layouts mit
  „Neue Szenen hierher“). Eingangs-Aktionen `song.next/prev/nextSong/prevSong/stop` und `song.kind:<Art>` (Tasten & Regler, Numpad, mit Auswahl der Art).
  Oberfläche: `js/songview.js` – Bedienen › Ablauf mit Umschalter „Liste | Lied“ (je Gerät gemerkt; Enter/Bild ↓ = Weiter) und Layout-Element
  „Lied“ (kompakt, Taste = Weiter). Handy: Lied-Liste als Zeile unter dem Titel, Kacheln zweispaltig, Weiter unten fixiert; Tablet/PC: Kacheln
  in Reihen, Lied-Liste daneben. Ohne laufenden Gottesdienst zeigt die Liste die Bibliothek.
  Offen: angehaltener Ablauf (Pause) wird beim Springen nicht fortgesetzt; ein Lied, das zweimal im Gottesdienst vorkommt, springt zum Vorkommen
  ab dem aktuellen Schritt.
- **Nachgezogen (2026-12-16):**
  - **Lied-Teil mehr als Farbe/Helligkeit:** `changes.energies: [{ group | fixtures, energy }]` („Energie für Gruppe …“, „＋ Energie für Auswahl“,
    Faktor je Lampe = alle × Gruppe/Auswahl) und `changes.chans: [{ group | fixtures, role, value }]` aus „🎚 Kanäle …“ der Auswahl-Leiste
    (Regler je Zeile, ✕). Gemerkt wird die **Kanalart** (role), nicht die Kanalnummer – passt nach Modus-Wechsel, neuer Basis und Export/Import
    (`songtransfer.js` schreibt nur Lampen-/Gruppen-IDs um). Entspricht die Auswahl genau einer Gruppe, wird die Gruppe gemerkt.
    Reihenfolge der Berechnung: Basis → Farben → Energie → Kanäle (Kanäle also genau wie eingestellt). Alte Lieder ohne die Felder bleiben gültig.
  - **„🎛 Fader“ aus der Auswahl (C.3.4):** Knopf in der Auswahl-Leiste (nur mit Einrichte-Rechten) → Dialog mit Beschriftung, Layout (vorgewählt
    das gezeigte, ohne Layout ein neues „Fader“) und Seite → Layout-Fader `kind: 'level'` (wie „Helligkeit bestimmter Lampen“ im Layout-Editor,
    `faderItem` aus `sim/layouts.js`, `ctx.addFader` in `live.js`). Der Level-Fader braucht keine Gruppe: Ziel sind die Lampen; ist die Auswahl genau
    eine Gruppe, zeigt er auf die Gruppe, sonst kann man im Dialog vorher eine Gruppe aus der Auswahl anlegen lassen (folgt dann deren Änderungen).
  - **Tablet quer / PC beim Auswählen:** ab 1100 px quer wird die Einrichten-Navigation beim Auswählen zum Auswahlfeld (wie am Handy), die Liste
    (Szenen, Lieder …) steht niedriger über dem Editor – der Editor bekommt die ganze rechte Spalte (1180×820: ~545 statt ~310 px).
    Am Handy steht der Helligkeits-Regler der Leiste jetzt in einer eigenen Zeile (mit „🎛 Fader“ wäre er sonst zu schmal).
  - **„eigene Farbe“ sofort:** Gruppen-Karte im Szenen-Editor führt „eigene Farbe“, ↺ und „n mit eigener Farbe“ gleich nach jeder Änderung einer
    Lampe nach (Farbe, Helligkeit, Kanal-Regler, Untergruppe, Leiste, ↺) – gleiche Regel wie beim Neuzeichnen (`refreshOwn` in `scenes.js`).
  - **Lied erneut importieren ohne Doppelte:** `project.merge(.preview)` kennt `reuseFunctions` (true oder Liste von Funktionen der Datei) und
    `reuseAvoid` (Funktionen des Projekts, die nicht in Frage kommen). Gleich = gleiche Art, gleicher Name, gleicher Inhalt nach der Zuordnung
    (Szenen über Werte/Lampen/Gruppen/Paletten/Zeiten, sonst über das gespeicherte XML ohne Kopf); Unterfunktionen zuerst, so wird auch ein Ablauf
    gleich, dessen Szenen weiterbenutzt werden. Die Vorschau spielt das mit `fixtureMap`/`reuseGroups` durch (neue Lampen/Gruppen/Paletten =
    Platzhalter) und meldet je Funktion `reuse`; der Dialog zeigt „vorhanden – wird benutzt“ und fragt nach jeder Änderung der Zuordnung neu.
    Teil-Szenen, Kollektionen und Lied-Ablauf gehören einem Lied: weiterbenutzt nur bei „vorhandenes Lied ersetzen“ (und dann nicht mit dem alten
    Lied gelöscht), nie die eines anderen Lieds im Projekt. Basis und Effekte werden immer weiterbenutzt, wenn gleich.
    Offen: Paletten werden weiterhin neu angelegt (Szenen mit Paletten sind deshalb nie „gleich“).
- **Nachgezogen (2026-12-16, Rückmeldung des Users):**
  - **Lieder im Ablauf sichtbar:** neues Modul `js/songindex.js` (Lied-Bibliothek aus `project.extra` „songs“, neu bei jeder Änderung, auch von
    anderen Geräten): Ablauf › Liste zeigt Lied-Schritte mit 🎵, Titel und Teilen („Strophe › Refrain …“, orange Kante), ebenso das Ablauf-Element
    im Layout, die Auswahl der Abläufe, der Schritt-Editor (🎵 in der Stimmungs-Auswahl, Teile darunter), Einrichten › Abläufe („Lied-Ablauf von …“)
    und Alle Funktionen (🎵 Lied / 🎵 Lied-Teil, Ordner eines Lieds mit 🎵).
  - **Liedsteuerung beim Scrollen (Ablauf › Liste):** im laufenden Lied-Eintrag die Teile als Chips zum Antippen (aktueller hell, nächster
    gestrichelt) mit ◀ / Weiter ▶; dazu eine schmale Leiste unter „Zurück/Weiter/Pause/Stopp“, die mit ihnen oben klebt („🎵 Titel · Refrain ·
    als Nächstes: Strophe“, ◀, „Weiter ▶“ mit dem nächsten Teil darunter). Alles aus `song.state` (Ereignis, kein Abfragen); `songview.js` meldet
    jeden Stand über `onChange`. Ein neuer Lied-Teil scrollt die Liste nicht mehr (nur ein neuer Ablauf-Schritt).
  - **Vorschau im Lied-Editor:** immer nur eine Vorschau (ein Teil); ein neuer Teil beendet die vorige. Leiste oben im Lieder-Bereich (klebt beim
    Scrollen): „▶ Vorschau läuft: Lied › Teil – ■ Vorschau beenden“, getrennt davon „🎵 Läuft live: Lied › Teil“ (aus `song.state`, mit Hinweis,
    dass sich beides mischt). Kachel und Knopf zeigen den Teil mit Vorschau. Lieder/Einrichten verlassen oder Seite schließen beendet die Vorschau
    (Hinweis). Lief die Funktion schon vorher (z. B. als Teil des laufenden Lieds), wird sie beim Beenden nicht gestoppt. Wird die Funktion von außen
    gestoppt (Live › Stopp, „Alles zurücksetzen“, anderes Gerät, der laufende Lied-Ablauf wechselt den Teil), verschwindet die Leiste.
    Live › Fehlersuche bleibt unverändert: die Vorschau endet beim Verlassen von Einrichten, auf demselben Gerät taucht sie dort also nie auf.
  - **Android: langes Drücken** (`js/touchguard.js` + `css/live.css`): `selectstart` außerhalb von Eingaben verhindert, Browser-Kontextmenü nach
    Berührung verhindert (Maus-Rechtsklick am PC bleibt, App-eigene Menüs bekommen das Ereignis weiter), vorhandene Markierung beim nächsten
    Antippen aufgehoben, `user-select: none` auch ausdrücklich für alle Kinder (außer Eingaben, contenteditable, Hilfe, Protokoll, `.selectable`),
    Bilder/Links nicht ziehbar. Headless Chromium markiert bei langem Drücken selbst nichts – der Test prüft deshalb die Abwehr (Ereignisse).
