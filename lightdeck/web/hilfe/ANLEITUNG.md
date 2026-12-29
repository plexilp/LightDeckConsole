# LightDeck Console – Anleitung

LightDeck Console ist eine Lichtsteuerung für den Browser. Sie läuft auf einem kleinen Rechner (z. B. Raspberry Pi) ohne Bildschirm.
Bedient wird sie vom Handy, Tablet oder PC im selben WLAN. LightDeck Console ist ein **Fork von QLC+** (Q Light Controller Plus).
Die Lichttechnik dahinter ist QLC+, darauf kommt eine neue, einfache Oberfläche.

Tippe auf einen Abschnitt, um ihn aufzuklappen, oder suche oben nach einem Stichwort (z. B. „Pause“, „Mikrofon“, „Adresse“).

## Im Browser öffnen

- `http://<IP-des-Pi>:9999/app/` – die LightDeck-Oberfläche. Die IP zeigt z. B. der Router oder am Pi `hostname -I`.
- Meist geht auch der Name: `http://<name-des-Pi>.local:9999/app/` (z. B. `raspberrypi.local`). Das Paket meldet LightDeck Console dazu per mDNS (Avahi) im Netz an; manche ältere Android-Handys kennen `.local` nicht – dann die IP oder den QR-Code nehmen.
- Das 🎙-Mikrofon braucht HTTPS – siehe [HTTPS.md](HTTPS.md) (Caddy davor, ca. 5 Minuten). Die Diktierfunktion der Handy-Tastatur geht auch ohne.
- Nach der Installation ist LightDeck **offen**: Jeder im WLAN darf alles, ganz ohne Passwort.
- Schützen: ⚙ Einstellungen › „Zugang“ › **„Zugang schützen“**, ein Admin-Passwort festlegen. Danach dürfen andere ohne Anmeldung nur zusehen
  (einstellbar bis „bedienen“), Admins melden sich oben rechts an. PINs für Bediener und Techniker gibt es zusätzlich.

**Auf dem Handy öffnen:** ☰ › „📱 Auf Handy/Tablet öffnen (QR-Code)“ zeigt einen QR-Code. Mit der Handy-Kamera scannen – das Handy muss im selben WLAN sein. Für Tablets am Pult gibt es unter ☰ › „Kiosk-Link für dieses Layout“ einen QR-Code, der nur das gewählte Layout zeigt.

**Assistenten** (☰ › „🪄 Assistenten“, alles optional, erst Vorschau): fertiges **Layout**, **Farbstimmungen** als Szenen (warm/kalt, Kirchenjahr, Komplementärfarben, Verlauf links→rechts, je Gruppe bunt), **Bewegungs-Effekte** für Moving Heads (Kreis, Acht, Welle, Fächer, Ballyhoo) und **Ablauf-Vorlagen** (Gottesdienst, Andacht, Konzert, Taufe – Stimmungen passend vorbelegt, jeder Schritt wartet auf „Weiter“).

**Zurück-Taste** (Browser bzw. Handy): geht innerhalb der App zurück – zum vorigen Bereich bzw. Unterbereich in Einrichten; ist ein Dialog offen, schließt sie ihn.

**Neu hier?** ☰ › „✓ Erste Schritte“ führt Schritt für Schritt durch das Einrichten (Ausgang, Lampen, Gruppen, Raum, Szenen, Speichern, PIN) und zeigt, was schon erledigt ist.

**Zum Ausprobieren:** ☰ › **Projekte …** › „🎁 Beispielprojekt laden“ (als Admin) – „Unsere Kirche“, „Kirche mit Moving Heads“ oder „Bühne“ mit fertigen Lampen, Szenen und Lauflichtern. Ersetzt das laufende Projekt. Dazu je drei Beispiele für **Bühnen** (Kleinkunst, Theater, Band), **Säle** (Gemeindesaal, Aula, Festsaal), **Kirchen** (moderne Kirche, Kapelle, große Kirche mit Querschiff) und **Außen** (Open Air, Hof mit Fassade, Gartenfest).

**Nur den Raum (Umgebung) wählen:** beim neuen Projekt (☰ › Projekte › „Neues Projekt …“) oder später unter Raum › Möbel & Raum › „🏛 Umgebung laden …“ – mit Reglern (Größe, Reihen, Rang, Traversen, Querschiff, Zeltgröße …) und Vorschau in 3D oder im Grundriss. Lampen, Szenen, Gruppen und Layouts bleiben; auf Wunsch wandern die Lampen im Verhältnis mit, Lampen außerhalb des neuen Raums werden genannt. Orte im Freien haben Himmel und Boden statt Wänden und Decke.

## Bedienen (ab Bediener)

Blackout, Alles aus und der Master sind in allen Bereichen rechts (am Handy unten) zu sehen.

### Kopfzeile, Werkzeuge und Farben

Oben stehen nur: der **Status-Punkt** mit „LightDeck“, die Bereiche (Bedienen, Ablauf, Live, Einrichten, Raum), im Bedienen der große
**✎ Bearbeiten**, **🧰 Werkzeuge** und **☰**. Unter 🧰 liegen 👤 Anmelden/Abmelden, 🎤 Sprechen (Taste V), ▭ Bühne (Taste S), Vollbild und
Neu laden. Nicht angemeldet steht **🔑 Anmelden** direkt oben. Layout-Auswahl, **◐ Gruppen** und **＋ Stimmung speichern** stehen im Bedienen
über den Kacheln. Lange Knopfreihen zeigen die Hauptaktionen, Seltenes liegt unter **⋯ Mehr** (antippen öffnet, daneben tippen oder Escape schließt).
Im Bearbeiten-Modus hat die ganze Fläche einen **orangen Rahmen** und oben die Leiste „✎ Bearbeiten … ✓ Fertig“.

Jeder Bereich hat eine Farbe – in Reitern, Navigation, Überschriften und Verweisen gleich: **Orange** Szenen, Farben, Bedienen (und alle
Hauptknöpfe) · **Violett** Lieder · **Blau** Abläufe, Sequenzen, Planer · **Türkis** Effekte, Bewegungen, Live · **Pink** Shows, Audio & Video ·
**Grün** Raum, Geräte, Gruppen · **Grau** System · **Rot** Gefahr (Löschen, Blackout, Notfall).

### Kacheln, Master, Blackout

Jede Szene und jedes Lauflicht ist eine Kachel: antippen schaltet ein bzw. aus. Der **Master** regelt alles zusammen,
**Blackout** macht sofort dunkel (noch einmal tippen: wieder an).

### Gruppen-Schnellzugriff (◐)

Gruppe antippen, dann Farbe und Helligkeit direkt wählen. Das hat **Vorrang vor Szenen**, bis „Freigeben“.
Ein Tipp auf das Farbfeld ganz rechts öffnet die **große Farbauswahl** mit „Zuletzt benutzt“ und eigenen Farben (Paletten).
Die Farbauswahl hat drei Reiter (im Reiter **Regler** nur die Kanäle, die die Lampe hat – bei Lampen mit Weiß, Amber oder UV auch diese; Paletten zeigen alle): **Farben** (Vorlagen, zuletzt benutzt, Paletten), **Farbfeld** (Farbton und Sättigung mit dem Finger
ziehen, darunter die Helligkeit) und **Regler** (Rot, Grün, Blau einzeln, auch als Zahl; oben der Hex-Wert). Farbfeld und Regler wirken
**sofort** – in einer Szene siehst du die Farbe schon beim Ziehen. Das gilt überall, wo ein Farbpunkt ist (Szenen, Gruppen, RGB-Muster, Layout).

**Weiß und Amber automatisch:** Lampen mit Weiß- und/oder Amber-Kanal nutzen diese LEDs von selbst, wenn du eine Farbe wählst. Der Weißanteil
der Farbe (der kleinste der drei Werte Rot/Grün/Blau) kommt auf die Weiß-LED, der warme Rest (Rot mit etwas Grün) auf Amber, nur der Rest bleibt
in Rot/Grün/Blau – so leuchtet „Warmweiß“ mit Weiß und etwas Amber, „Gold“ mit Amber, „Kaltweiß“ mit Weiß und etwas Blau. Der stärkste Kanal
steht dabei so hoch wie bei reiner RGB-Mischung. **UV** mischt die Automatik nie dazu (kaum sichtbar, lässt Weißes leuchten) – UV nur von Hand.
Im Reiter **Regler** stehen Weiß und Amber dann grau mit „automatisch“; ziehst du einen davon, gilt dein Wert („von Hand“), **↺ automatisch**
nimmt das zurück. Ausschalten (für das ganze Projekt): **Einrichten › DMX & Eingänge › Weiß und Amber automatisch mitmischen** – dann mischt
nur Rot/Grün/Blau wie früher. Vorhandene Szenen behalten ihre Werte, bis du die Farbe neu setzt; Liedteile werden beim Bearbeiten neu berechnet.
Paletten (Farbe) speichern Weiß/Amber/UV fest – sie wendet QLC+ selbst an, ohne Automatik. Im Reiter **Farben** stehen kräftige Bühnenfarben im Farbkreis und vier Weißtöne (Kerzenlicht bis Kaltweiß); darunter, nur wenn die Lampen den Kanal haben, Vorlagen **mit den Zusatz-LEDs**: W, WW, KW (Weiß-LED pur, warm, kalt), A (Amber-LED) und UV bzw. UV+B (UV voll mit einem dunklen Violett bzw. Blau).

### Farbe holen: Pipette, Kamera, Bild

Unten in der Farbauswahl (überall, wo ein Farbpunkt ist) holst du eine Farbe aus der Wirklichkeit:

- **📷 Kamera:** Rückkamera mit Fadenkreuz in der Mitte. Auf etwas Farbiges richten (Pullover, Stoff, Blumen) – die gewählten Lampen
  zeigen die Farbe **sofort** (höchstens 10-mal je Sekunde). **„✓ Übernehmen“** friert die Farbe ein, **„Abbrechen“** stellt die vorige
  Farbe wieder her. Die Kamera geht im Browser nur über **HTTPS** oder direkt am Gerät (`localhost`); sonst erscheint ein Hinweis mit Link
  zur [Anleitung HTTPS](HTTPS.md) und die Möglichkeit, ein Bild zu nehmen.
- **🖼 Bild / 📸 Foto:** ein Bild wählen oder ein Foto aufnehmen (geht auch ohne HTTPS), dann ins Bild tippen oder das Fadenkreuz ziehen.
  Die Lupe zeigt die Stelle vergrößert, der Rahmen darin den Messbereich. Das Bild bleibt auf dem Gerät, es wird nicht hochgeladen;
  große Fotos werden verkleinert.
- **💧 Pipette** (nur Chrome/Edge am PC): eine Farbe irgendwo vom Bildschirm nehmen, z. B. aus einem Bild oder einer Webseite.

Gemessen wird der **Mittelwert eines kleinen Bereichs** (15 × 15 Bildpunkte), bei der Kamera zusätzlich über die Zeit geglättet. Danach
wird die Farbe für Licht **verstärkt**: volle Helligkeit (wie hell, regelt der Helligkeitsregler) und kräftigere Sättigung – ein roter
Pullover im Zimmerlicht wird klar rot statt grau-rot. Fast Graues wird Weiß (ein leichter Farbstich bleibt, z. B. Warmweiß), sehr Dunkles
wird Schwarz (Lampen aus). **„Originalfarbe (nicht verstärkt)“** nimmt die Farbe genau so, wie gemessen. Weiß, Amber und UV der Lampen
mischt LightDeck wie bei jeder anderen Farbe dazu.

### Layout „Automatisch“

Ohne eigenes Layout zeigt Bedienen das Layout **Automatisch**. Es entsteht aus dem Projekt und bleibt von selbst aktuell – eine neue Szene,
Gruppe oder Regel erscheint sofort, ohne Neuladen. Seiten ohne Inhalt fehlen. Die Seiten:

- **Alle Funktionen** – alle Kacheln mit Filter (Szenen, Chaser, Effekte), wie bisher.
- **Stimmungen** – die Szenen als Kacheln mit Farbfeld, gruppiert nach Ordnern und Liedern.
- **Effekte** – RGB-Muster (mit kleiner Vorschau), Sequenzen, Bewegungen und Kollektionen: Kachel zum Starten/Stoppen, daneben ein Fader für
  die Intensität, oben ein **Tempo**-Element für alles mit Tempo.
- **Gruppen** – je Gruppe ein Helligkeits-Fader (derselbe Regler wie jeder Gruppen-Fader) und **Farbe** mit **an/aus**. Die Farbe wirkt wie
  im Gruppen-Schnellzugriff (Vorrang vor Szenen), „aus“ gibt die Gruppe wieder frei.
- **Abläufe & Shows** – je Ablauf ein Ablauf-Element, je Show ein Show-Element.
- **Musik** – „Licht nach Musik“ an/aus und die Szenen, die die Regeln starten.

Bearbeiten lässt sich „Automatisch“ nicht. Statt ✎ steht oben **Als Layout kopieren**: Das macht daraus ein normales Layout, das du frei
änderst (neue Szenen kommen dort nicht mehr von selbst dazu). Gibt es schon eine Kopie, fragt LightDeck: überschreiben oder beide behalten.

### Eigene Layouts bearbeiten

✎ **Bearbeiten**: Buttons, Fader und Überschriften hinzufügen, Seiten anlegen.
- **Anordnen:** Elemente ziehen (am Rand scrollt die Seite mit; am Handy erst kurz halten, dann ziehen), oder im Menü **„⤵ Verschieben nach …“**
  direkt unter eine Überschrift, ganz nach oben oder unten.
- **Menü** (Rechtsklick bzw. lange drücken): bearbeiten, Taste zuweisen, **🎛 Taste oder MIDI anlernen** (einfach die Taste am Controller
  oder auf der Tastatur drücken), Szene in Einrichten öffnen …
- **↶ ↷** in der Bearbeiten-Leiste (oder Strg+Z / Strg+Y) machen Änderungen am Layout rückgängig.
- **Neue Szenen hierher** (unter „⋯ Seite & Layout“): jede neu angelegte Szene kommt automatisch als Kachel auf diese Seite – auch wenn sie
  auf einem anderen Gerät, per Sprache oder als Kopie entsteht. Geht in mehreren Layouts gleichzeitig (je Layout eine Seite).
- **Je Seite** (unter „⋯ Seite & Layout“): **nur eine Szene an**, **Überblenden** (z. B. 2 s) und **frei anordnen**: Elemente stehen frei mit Lücken,
  ziehen setzt sie um, die Ecke ändert die Größe. Am Handy rücken sie in Leserichtung zusammen.
- **Größe ziehen** geht in halben Schritten (eine Kachel kann z. B. 1½ breit sein). Kleine Kacheln rutschen in Lücken neben großen.
- **Frei angeordnet, aber auf einem kleineren Bildschirm** (z. B. am PC gebaut, am Pi benutzt): unter „Kleinere Bildschirme“ wählen –
  **verkleinern** (Standard: alles gleichmäßig kleiner, Anordnung wie gebaut), **umbrechen** (in Leserichtung untereinander) oder
  **seitlich schieben** (Originalgröße). Maßgeblich ist die Breite, bei der zuletzt Positionen geändert wurden.
- Ablauf- und Tempo-Element passen sich kleinen Kacheln an: erst verschwinden Nebensachen (als Nächstes, Notizen), dann werden die Knöpfe zu Symbolen.
- **🪄 Layout-Assistent:** baut ein fertiges Layout (Gottesdienst, Lobpreis/Konzert oder einfach) aus dem, was es im Projekt gibt.

### Besondere Layout-Elemente („+ Weitere …“)

- **Solo-Gruppe:** immer nur eine Szene an; mit **Übergang** blendet die neue Szene ein, während die alte ausblendet.
- **Ablauf:** Weiter/Zurück/⏸ Pause/Stopp im Pult. Optional „Schritte anzeigen“: Liste durchscrollen, Antippen springt zum Schritt,
  ⏭ überspringt den nächsten Schritt, ✎ ordnet Schritte um, ändert Notizen oder entfernt Schritte. Bei fester Haltezeit läuft ein Countdown.
- **XY-Feld** (Moving Heads ausrichten), **RGB-Muster** (Muster, Farbe, Helligkeit live), **Uhr** (Uhrzeit, Stoppuhr, Countdown),
  **Blackout/Alles aus**, **Master/Submaster**, **Licht nach Musik**, **Tempo** (im Takt tippen oder BPM einstellen – verknüpfte Abläufe,
  RGB-Muster und Bewegungen laufen mit).
- **Fader „Helligkeit (Dimmer) von Lampen/Gruppen“:** regelt den Dimmer zusätzlich zur Farbe der Szene – damit Farben leuchten.
- **Gleiche Fader = ein Regler:** Fader mit demselben Ziel und denselben Einstellungen (z. B. „Kanäle“ auf dieselbe Kanalgruppe mit gleichem
  von/bis) teilen sich einen Wert – auf allen Layouts und Geräten steht der Knopf gleich, auch nach dem Neuladen. Steuern Fader mit anderen
  Einstellungen, der Schnellzugriff oder ein Kanaltest dieselben Kanäle, zeigt der Fader **„gesteuert durch: …“** und gestrichelt die
  tatsächliche Ausgabe. Es gilt der **zuletzt bewegte** (LTP): Schieben übernimmt die Kanäle wieder. Ganz unten freigeben gibt nur die
  eigenen Kanäle frei – was ein anderer Fader noch hält, bleibt. Helligkeits-Fader mischen sich (der hellste gilt).
- **Show:** gewählte Show mit ▶/⏸, ■, Zeit, Fortschritt (antippen springt), „als Nächstes“ und kleinen Marker-Knöpfen; Notizen optional.
  Eine Taste am Element schaltet Abspielen/Pause.
- **Raumbild:** die Bühne (3D-Ansicht) als Kachel – Breite und Höhe wie bei jeder Kachel an der Ecke ziehen. Steht es auf der Seite, verschwindet das große Raumbild oben. In seinen Einstellungen (✎) **Ansicht: 3D oder Grundriss**.

### Kiosk am Bildschirm des Pi

Der kleine Bildschirm am Pi zeigt im Vollbild nur Kacheln, Master, Blackout und Alles aus – ohne Bühne, Bearbeiten und Menü.
Welche Layouts: Layout wählen, dann ☰ › **„🖥 Kiosk …“** › Haken **„Dieses Layout auch am Bildschirm des Pi zeigen“**. Sind mehrere freigegeben, schaltet man am Kiosk oben um.
Einschalten am Pi: `lightdeck kiosk an` (siehe [Anleitung Raspberry Pi](RASPBERRY-PI.md)).

### Raumbild oben: Höhe und ein/aus

Unter dem Raumbild ist ein **Griff** (kleiner Balken): ziehen ändert die Höhe, je Bereich (Bedienen, Ablauf, Live …) und Gerät gemerkt;
**Doppeltipp** setzt sie zurück. 🧰 Werkzeuge › „▭ Bühne“ (oder Taste S) blendet es ganz aus. Platz sparen am Tablet: Raumbild als Kachel ins Layout setzen.

### Aussehen: Master-Leiste links, Bühne links oder rechts

⚙ Einstellungen › 📱 Dieses Gerät › **🪟 Aussehen**:

- **Master-Leiste** (Master, Blackout, Alles aus, Notfall): rechts (wie bisher) oder links.
- **Bühne** (3D-Raumbild): oben (wie bisher), links, rechts oder aus. Links/rechts steht sie neben dem Inhalt – wie beim „Im Raum auswählen“
  im Szenen-Editor. Der senkrechte **Griff** daneben ändert die Breite (je Bereich gemerkt), **Doppeltipp** setzt sie zurück.
- Gilt sofort und nur für dieses Gerät. Links/rechts gilt ab Tablet quer bzw. PC; auf dem Handy und hochkant bleibt die Bühne oben und die
  Master-Leiste unten.
- **Als Vorgabe für alle Geräte speichern** (Admin): Geräte ohne eigene Wahl übernehmen sie sofort, auch neue. Sie liegt auf dem Pult, nicht im
  Projekt. **↺ Auf Vorgabe zurücksetzen** vergisst die eigene Wahl dieses Geräts.

## Ablauf (ab Bediener)

Eine Ablaufliste für den Gottesdienst: „Jetzt“ und „Als Nächstes“ groß, Notizen je Schritt, **Weiter**.
- Geht auch mit einer **Präsentations-Fernbedienung** (Bild ↓ = weiter).
- **⏸ Pause** neben Weiter/Stopp hält den Ablauf an – deutlich markiert („⏸ Angehalten“, lila Rahmen). ▶ setzt fort,
  „Weiter“ geht gleich zum nächsten Schritt.
- Hat ein Schritt eine feste Haltezeit, zeigt ein **Countdown**, wann es weitergeht.
- **＋ Sequenz:** Licht einstellen, „＋ Schritt“ speichert es als nächsten Schritt (ohne vorher Szenen anzulegen); „📷 übernehmen“ ersetzt das Licht eines Schritts.
- **⋯ Mehr** › 📋 **Im Planer** öffnet den Ablauf im Gottesdienst-Planer. Unter **⋯ Mehr** stehen auch ＋ Neuer Ablauf, ＋ Sequenz und ⧉ Duplizieren.
- **Show-Ansicht** (Umschalter oben „Liste | Lied | **Show**“): Show wählen, große Zeit (verstrichen und Rest), **▶ Abspielen / ⏸ Pause**,
  **■ Stopp**, Fortschrittsbalken mit Marker-Strichen (antippen springt dorthin), große **Marker-Knöpfe** in ihrer Reihenfolge
  („Refrain ▶“ – der aktuelle leuchtet; für die Live-Band: springen statt fester Zeiten), **Jetzt läuft** (Spur · Szene, wie lange noch)
  und **Als Nächstes** mit Countdown bis zum nächsten Eintrag oder Marker, dazu die 📝 Notizen der Show und der laufenden Szenen.
  Alle Geräte zeigen denselben Stand. Tasten: Leertaste ▶/⏸, ←/→ voriger/nächster Marker (voriger: mehr als 2 s im Abschnitt = an seinen Anfang).
- **Show als Schritt im Ablauf:** eine Show einfach als Schritt wählen (🎬). Läuft sie, zeigt die Liste dort Zeit, Fortschritt (antippen
  springt) und die Marker-Knöpfe. Im Schritt-Editor bei der Show: **„⏭ nach Ende der Show weiter“** – am Ende geht der Ablauf von selbst zum
  nächsten Schritt (auch nach Pause oder Springen in der Show); ohne Haken wartet er auf „Weiter“.

### 📝 Notizen und Besetzung (für Ton und Licht)

Wer auch den Ton macht, braucht je Lied und je Schritt etwas zum Nachlesen – und wer mitspielt (Mikros, Spots auf Solisten).
- **Lied** (Einrichten › Lieder, Abschnitt „4. Notizen & Besetzung“): Notizen zum Lied und eine **Besetzung** – je Person Name,
  Instrument/Rolle, Platz (optional) und eine kurze Notiz („Mikro 4“). Namen und Rollen werden vorgeschlagen; „⧉ Besetzung von …“
  übernimmt die Besetzung eines anderen Lieds. **Notizen je Teil** („Refrain: Chor hoch, mehr Hall“) stehen beim Teil.
- **Schritt eines Ablaufs** (Schritt-Editor, Planer): Titel (eine Zeile, z. B. „Evangelium“) und darunter eine **Notiz** (📝).
- **Szenen, Abläufe, RGB-Muster, Bewegungen, Kollektionen:** „📝 Notiz“ im jeweiligen Editor.
- **Im Betrieb:** Bedienen › Ablauf zeigt beim aktuellen Schritt alle Notizen groß (Schritt, Lied und aktueller Teil, Besetzung,
  Notiz der Stimmung), beim nächsten eine kurze Vorschau; Einträge mit Notizen haben 📝. In der Lied-Leiste klappt 📝 die
  Lied-Notizen auf. Die Lied-Ansicht zeigt sie unter dem Titel, die Besetzung als Kärtchen („Anna · Gesang · vorne Mitte“).
- **📝 Notizen** oben im Ablauf schaltet die Anzeige **je Gerät** ein oder aus (z. B. am Ton-Tablet an, am Licht-Pult aus).
  Im Layout-Element „Lied“: Haken „📝 Notizen anzeigen“ in den Einstellungen des Elements.
- Die Druckansicht enthält die Notizen und die Besetzung; beim Export/Import eines Lieds gehen sie mit.

## Live (alle)

- **🩺 Fehlersuche** (oben in Live, auch über ☰ › Fehlersuche): wie viele Lampen gerade Signal bekommen, was läuft, was übersteuert ist
  und welche Fader nicht in Grundstellung stehen (Helligkeits-Fader, Wiedergabe-Fader einer Szene unter 100 %, Master, Blackout) –
  jeden einzeln mit ↺ zurück oder **🧯 Alles zurücksetzen**: alles aus, alle Freigaben (auch Mischpult), alle Fader zurück, Master 100 %,
  Blackout aus. Bei den Lampen zeigt **„nur mit Signal“** nur die, die gerade einen Wert bekommen; Antippen zeigt, was auf sie wirkt.
- Hinweise (Blackout an? Master unten?) und was gerade läuft (mit Stopp).
- **Übersteuert:** Schnellzugriff, Mischpult, Fader … – einzeln „Freigeben“ oder **„Alles freigeben“**. Werte aus dem Mischpult der klassischen
  QLC+-Oberfläche stehen als „Mischpult der QLC+-Oberfläche (Simple Desk)“ dabei.
- Jede Lampe mit Farbe und Helligkeit. **Lampe antippen:** was gerade auf sie wirkt, alle Kanäle, 💡 blinken lassen, **„Nur diese Lampe freigeben“**.

## Alles aus und Freigeben

- **„Alles aus“ gedrückt halten**, bis der Balken voll ist (Leertaste: sofort): stoppt alle Szenen und Abläufe und gibt alles frei – Gruppen-Farben,
  Mischpult (auch das der QLC+-Oberfläche) und Helligkeits-Fader.
  Kurz halten genügt (knapp eine halbe Sekunde). Das Licht **blendet weich aus** – die Zeit (sofort bis 5 s, Standard 1,5 s) unter
  Einrichten › DMX & Eingänge bei „Master“; sie gilt auch für „Alles aus“ per Taste/MIDI.
- **„Alles freigeben“** (Live › Übersteuert und im ◐-Schnellzugriff) gibt nur frei, Szenen laufen weiter.
- **🆘 Notfall-Look** (unter „Alles aus“, am Handy daneben): großer Auswahl-Dialog mit bis zu 4 Rettungs-Stimmungen, z. B. „Saallicht“.
  Ein Tipp stoppt alles andere (wie „Alles aus“, mit derselben Ausblendzeit), hebt einen Blackout auf und startet den Look – auch im Kiosk.
  Einrichten unter Einrichten › DMX & Eingänge › „🆘 Notfall-Looks“; per Taste, Numpad oder MIDI unter „Tasten & Regler“ („Taste: Notfall-Look 🆘“).
  Der Knopf erscheint für Bediener erst, wenn mindestens ein Look eingerichtet ist.

## Einrichten (ab Techniker)

### Orientierung: Übersicht, Brotkrumen, Absprünge, Suche

- **⌂ Übersicht:** Einrichten öffnet beim ersten Mal (und über „⌂ Übersicht“ oben in der Navigation bzw. im Auswahlfeld) eine Startseite mit
  farbigen Kacheln, gruppiert nach Aufbau · Licht · Gottesdienst · Übersicht. Jede Kachel zeigt die Anzahl und Hinweise, z. B.
  „Lieder 27 · 11 ohne Licht ⚠“ oder „Geräte 13 · 2 ohne Platz im Raum“. Das Suchfeld **„Was möchtest du einrichten?“** filtert die
  Kacheln und findet auch Szenen, Lieder, Abläufe, Gruppen und Geräte – antippen öffnet sie.
- **Brotkrumen-Zeile** (nur in Einrichten und Raum): „Einrichten › Lieder › Großer Gott › Refrain“ – jedes Glied lässt sich antippen,
  **←** geht einen Schritt zurück (wie die Zurück-Taste des Handys oder Browsers).
- **Absprung-Chips** „Szene „Warm“ ↗“: überall, wo etwas auf etwas anderes verweist (Lied → Basis, Teil-Szene, Effekte, Lied-Ablauf;
  Ablauf-Schritt → Szene/Lied/Show; Element im Layout → Funktion; Szene → „Benutzt von“; Gruppe → Szenen mit ihren Lampen).
  Antippen öffnet den passenden Editor mit genau diesem Eintrag.
- **Rückweg-Chip:** nach einem Absprung steht oben „← zurück zu „Großer Gott › Refrain““ – er führt genau dorthin zurück, auch über
  mehrere Absprünge. Wechselt man selbst in einen anderen Bereich, verschwindet er.
- **Suchen und springen (Strg+K** oder 🧰 › 🔍 Suchen): Szenen, Lieder, Abläufe, Shows, Gruppen, Geräte, Einstellungs-Reiter und
  Hilfe-Themen finden; ↑ ↓ wählen, Enter springt hin, Esc schließt.

### Aufbau jeder Seite: Das Wichtigste, Mehr, ⋯

Alle Seiten in Einrichten (und Raum, Live, Ablauf) sind gleich aufgebaut – nichts ist weggefallen, Seltenes liegt nur nicht mehr im Weg:

- **Das Wichtigste** steht oben: ein gefüllter **Hauptknopf** (z. B. „＋ Neue Szene“, „▶ Anspielen“), daneben höchstens ein, zwei
  weitere Knöpfe (z. B. „✨ Generator …“, „🎙 Per Sprache / Text“).
- **ⓘ** neben dem Hauptknopf und an Feldern, die nicht selbsterklärend sind: antippen zeigt eine kurze Erklärung, „? In der Hilfe lesen“
  öffnet diese Anleitung beim passenden Abschnitt.
- **⋯** steht immer **rechts oben** – im Kopf der Seite und im Kopf des Editors: Duplizieren, Umbenennen, Exportieren, Löschen und
  andere seltene Aktionen. Beispiele: Szenen › ⋯ „Jetzigen Stand übernehmen“, „Vergleichen …“; Abläufe › ⋯ „Im Ablauf bedienen“,
  „Im Planer öffnen“; Geräte › ⋯ „Patchliste (CSV)“, „Drucken / PDF“; Gerätetypen › ⋯ „Lampentyp hochladen“, „Eigene exportieren“;
  Planer › ⋯ „Als Vorlage“, „Als Text“, „Plan vergessen“; Raum › ⋯ „Als Start-Blickwinkel“; Alle Funktionen: ⋯ je Zeile
  („Wo benutzt?“, Duplizieren, Löschen).
- **Mehr …** (aufklappbar, merkt sich je Gerät, ob offen) für Fortgeschrittenes: z. B. Ein-/Ausblenden und Notiz einer Szene,
  Wiederholen/Richtung eines Ablaufs, Mischen/Wirkt auf/Dimmer eines RGB-Musters, Raster und Einrasten einer Show, „aus einem Ablauf
  füllen“ und ChurchTools im Planer, Regeln der Präsentation.
- **Leere Seiten erklären sich:** solange es noch nichts gibt, steht dort eine Karte – was das ist, ein, zwei Knöpfe zum Anfangen
  („＋ Erste Szene anlegen“, „✨ Vorschlagen …“, „📄 Beispiel laden“) und der Weg in die Hilfe.
- **Vorschau heißt überall „▶ Anspielen“** (Szene, Muster, Bewegung, Ablauf, Lied-Teil).
- **Schublade:** im Schritt eines Ablaufs öffnet **✎** neben der Auswahl die Szene, das RGB-Muster, die Bewegung oder Kollektion als
  Schublade über dem Ablauf (Tablet/PC rechts, Handy von unten); „✓ Fertig“ führt zurück. Im Lied-Teil öffnen die Effekt-Chips
  („Lauflicht ✎“) genauso. **↗** springt wie bisher auf die Seite des Editors.

### Geräte, DMX-Plan

- **＋ Gerät hinzufügen:** aus der Bibliothek suchen, Modus, Anzahl und Adresse wählen. Nicht in der Bibliothek? „Eigenes Gerät anlegen“ mit der
  DMX-Tabelle aus der Bedienungsanleitung (nur Admin).
- **🎙 Per Sprache / Text:** Lampen ansagen oder tippen – siehe „Sprache und Diktieren“.
- In der Tabelle: 💡 lässt eine Lampe blinken (im Raum finden), ⚙ öffnet die Kanal-Eigenschaften (Überblenden, Vorrang HTP/LTP, Kennlinie).
- **Handy/Tablet hochkant:** jede Lampe zeigt Name, Typ mit Modus und „U1 · 33“ (Universe · Adresse). **▸** klappt eine Zeile auf: Gerät, Modus, Universe, Adresse, Kanäle, Gruppen, Platz im Raum und Probleme untereinander, alles bearbeitbar. **Alle Details** klappt alle Zeilen auf (merkt sich das Gerät).
- **DMX-Plan:** alle 512 Kanäle eines Universes als Raster, jede Lampe ein farbiger Block. Block auf einen Kanal **ziehen** (oder antippen, dann den
  Kanal antippen) legt die Startadresse fest – grün = frei, rot = Überschneidung. Die gewählte Lampe zeigt, wie man die Adresse an der Lampe
  einstellt (Anzeige d001 bzw. **DIP-Schalter**). „Lückenlos verteilen“ legt alle Lampen ohne Lücken hintereinander.

### Gerät ersetzen (⇄)

Einer Lampe einen anderen Gerätetyp geben, z. B. „Generic RGBW“ → das richtige Modell. Die Lampe bleibt dieselbe (Name, Gruppen, Platz im Raum,
Layouts), **Szenen werden umgerechnet** (Rot → Rot, Dimmer → Dimmer).
- Vorher zeigt eine **Vorschau**, was übernommen wird, was wegfällt und ob sich DMX-Adressen überschneiden – mit Vorschlag für eine freie Adresse in der Nähe.
- Hat nur die neue Lampe einen Dimmer, wird er in Szenen mit Licht geöffnet (sonst bliebe sie dunkel).
- **↶** in der Zeile macht das Ersetzen rückgängig (bis zum nächsten Neustart).
- **Mehrere auf einmal:** unter „Weitere Lampen mit ersetzen“ sind gleiche Lampen (gleicher Typ und Modus) schon angehakt – z. B. alle 13
  „Generic“ auf einmal zum richtigen Modell. Kam die alte Lampe als „Generic“ ohne Kanalbedeutung, **nach Kanalnummer** zuordnen (1 → 1).

### Gerätetypen

Einrichten › **Gerätetypen** zeigt alle Modelle der Bibliothek mit ihren Modi und Kanälen (Suche, „nur eigene“, „nur in der Show“). ✎ in der
Geräteliste öffnet den Typ einer Lampe.
- **Standard-Geräte** nur ansehen – „⧉ Als eigenes Gerät kopieren“ macht eine änderbare Kopie.
- **Eigene Geräte:** Modi anlegen, duplizieren, umbenennen, löschen; Kanäle am Griff ⠿ verschieben, hinzufügen, umbenennen, Kopf festlegen.
- **Kanäle und Bereiche:** je Kanal aufklappen und die Bereiche (Werte von–bis mit Name, z. B. „0–9 Aus, 10–255 Strobe langsam → schnell“)
  bearbeiten: ＋ Bereich, ✕ löschen, **Aufteilen** in n gleich große Bereiche, dazu eine Art (z. B. Shutter offen/zu, Strobe, Farbe mit Farbwahl).
  Bereiche liegen zwischen 0 und 255 und dürfen sich nicht überschneiden (Fehler stehen direkt darunter). Ein Kanal gilt für **alle Modi**,
  die ihn benutzen. Kanäle mit fester QLC+-Funktion (z. B. „Rot“) haben keine eigenen Bereiche – **Bereiche selbst festlegen** wandelt sie um.
  Standard-Geräte zeigen ihre Bereiche nur an.
- **Technische Daten:** Maße (mm), Gewicht, Abstrahlwinkel min/max, Pan/Tilt max, Leistung und Farbtemperatur. Der 3D-Raum nutzt den
  Abstrahlwinkel (Lichtkegel, Zoom), Pan/Tilt max (Bewegungsbereich) und die Maße (Größe der Lampe). Haben einzelne Modi eigene Angaben,
  werden geänderte Werte dort mit eingetragen. Hat man eine Lampe im Raum selbst anders eingestellt (z. B. Abstrahlwinkel), gilt dort weiter
  dieser Wert; sonst nach dem Speichern der Wert des Gerätetyps.
- **Speichern:** Lampen der Show, die den Typ benutzen, bekommen die neue Fassung, ihre Szenenwerte wandern mit dem Kanal mit. **↶ Rückgängig**
  nimmt die letzte gespeicherte Änderung zurück.
- **✎ Umbenennen** (eigene Geräte, ab Techniker): Hersteller und Modell ändern, z. B. ein importiertes „Thomann – Bi-Color PAR WW/CW“ →
  „Eurolite – LED Theatre COB 200 WW/CW“. Lampen der Show behalten Adresse, Modus, Szenen, Gruppen und Platz. Mit „auch in den anderen
  gespeicherten Projekten umbenennen“ (Vorgabe) werden die anderen Projekte im Projektordner mit umgeschrieben – sonst fänden sie den Typ
  nicht mehr und ihre Lampen würden „Generic“; der bisherige Stand jedes Projekts bleibt als Version erhalten. Gibt es den neuen Namen schon,
  kann man die Lampen auf den vorhandenen Typ umstellen (Modi nach Namen) und den alten entfernen. Zurück geht es durch erneutes Umbenennen.
  Standard-Geräte erst als eigenes Gerät kopieren.
- Beim **Herunterladen eines Projekts** kommen eigene Geräte mit in die Datei und werden beim Hochladen auf einem anderen Gerät zuerst installiert.
- **⬆ Lampentyp hochladen:** eigene Lampentypen aus QLC+ (**.qxf**, z. B. mit dem Fixture Editor von QLC+ gebaut) oder ein ZIP mit mehreren –
  im Fenster in das Feld ziehen oder **📂 Datei auswählen** (öffnet den Datei-Explorer, auch am Pi). Man kann die Datei auch direkt auf die Liste
  ziehen. Gibt es den Typ schon (gleicher Hersteller und Modell), kommen nur **fehlende Modi** dazu (Modi mit denselben Kanälen werden
  übersprungen; gleicher Name mit anderen Kanälen bekommt den Zusatz „(hochgeladen)“). Bei einem Standard-Gerät, das man nicht ändern kann,
  entsteht ein eigenes Gerät „… (eigene Modi)“.
- **⬇ Eigene exportieren** lädt alle eigenen Typen als ZIP, **⬇ Exportieren** beim einzelnen Typ eine .qxf – für QLC+ oder ein anderes LightDeck.
- **Avolites (.d4)** gehen im selben Fenster: LightDeck wandelt sie um (danach Kanäle und Modi kurz prüfen). Fehlt eine Lampe ganz: In der
  [Open Fixture Library](https://open-fixture-library.org) gibt es fast jede – dort „Download“ › „QLC+ (.qxf)“ und die Datei hier hochladen.

### Szenen

- Oben eine **Vorschau-Leiste** mit allen Lampen (in der Anordnung der Gruppen).
- **„＋ Lampen / Gruppen …“** öffnet eine Liste mit Häkchen. Jede Gruppe ist eine Karte mit Farbe, Helligkeit und ✕, ihre Lampen klappen darin auf.
  Selbst gewählte Gruppen sind in der Liste kräftig markiert, Untergruppen, die nur mit drin sind, grau mit „über „Alle RGB““.
  In der Karte färben die Knöpfe unter **„Teile anders färben“** (z. B. Links, Rechts) nur diese Lampen; Lampen mit eigener Farbe zeigen
  **„eigene Farbe“** und **↺** (wieder wie die Gruppe).
- **Farbverlauf** je Gruppe: Farben (＋ für mehr), Regenbogen, Richtung (links → rechts, oben → unten … oder nach DMX-Adresse) und Helligkeit
  (gleich, heller, dunkler …); als **💾 Vorlage** speicherbar, „🌈 Verlauf anwenden“.
- **👆 Im Raum auswählen:** Lampen im Raumbild antippen statt suchen (Grundriss: Rahmen ziehen; liegen Lampen übereinander, kommt eine kleine Liste),
  Chips wählen alle, keine, umkehren, gleiche Lampenart oder eine Gruppe. Die Leiste unten gibt den gewählten Lampen Farbe, Helligkeit oder Palette
  in dieser Szene (fehlende kommen dazu). Dabei wird nichts verschoben; zwei Finger zoomen, am Handy startet der Grundriss.
  **🎚 Kanäle …** öffnet Regler für die Kanäle der gewählten Lampen (Dimmer, Farben, Weiß/Amber/UV, Pan/Tilt …), **＋ Gruppe** legt aus der
  Auswahl eine neue Gruppe an. Dasselbe gibt es unter „Licht von Schritt …“ einer Sequenz (Werte landen im Schritt) und im ◐-Schnellzugriff
  (übersteuert die gewählten Lampen live bis „Freigeben“). Am PC und Tablet quer steht das Raumbild dabei links, die Liste rechts.
  **🎛 Fader** (mit Einrichte-Rechten) legt im Layout einen Helligkeits-Fader für genau die gewählten Lampen an – Layout und Seite fragt ein
  kleiner Dialog (vorgewählt: das gezeigte), wahlweise wird vorher eine Gruppe daraus angelegt, dann folgt der Fader späteren Änderungen der Gruppe.
- **👁 Vorschau im Raumbild** zeigt die Szene, ohne den Raum zu ändern. **🙈 Blind:** Änderungen nur vormerken, später „Übernehmen“.
- **⇄ Vergleichen** stellt zwei Szenen nebeneinander und testet den Übergang.
- **Ordner:** „📁 ＋ Ordner“ legt einen Ordner an (z. B. „Advent“), Szenen per **Ziehen** auf die Ordner-Überschrift einsortieren
  (Handy/Tablet: kurz halten, dann ziehen), ✎ an der Überschrift benennt um. In allen Auswahlfeldern (Ablauf-Schritte, Layout-Knöpfe,
  „+ Buttons“) stehen die Szenen dann unter ihrem Ordner. Es sind die Ordner von QLC+ – auch unter „Alle Funktionen“ zu sehen.
- Wirkt gerade etwas anderes auf eine Lampe, steht es darunter (z. B. „⚠ Vorrang: ◐ Altar (Farbe)“).

### Abläufe, Sequenzen, Effekte, Shows

- **Abläufe und Sequenzen:** Schritte bearbeiten, wiederholen (einmal, Schleife, hin und zurück, zufällig), testen – bedient wird im Bereich „Ablauf“.
- **Sequenz bauen ohne Hin und Her:** Schritt antippen – er leuchtet sofort (Schalter „gewählten Schritt live zeigen“). Darunter „Licht von
  Schritt N“: Gruppe oder Lampen wählen, dann Farbe, Helligkeit, Aus, Shutter, Pan/Tilt – landet direkt im Schritt. **🎬 Szene** übernimmt das
  Licht einer oder mehrerer Szenen (fehlende Lampen nimmt die Sequenz nach Rückfrage auf). **🪄 Schritte erzeugen:** Lauflicht, Aufbauen,
  Abbauen, Farbwechsel, Regenbogen-Lauf, Wechselblinken – Reihenfolge nach der Gruppe oder nach der Position im Raum. Häkchen an der Nummer
  markiert Schritte, um Einblenden/Halten für alle zu setzen. „Δ“ zeigt, wie viele Lampen sich gegenüber dem vorigen Schritt ändern; oben steht
  die Gesamtdauer.
- **RGB-Muster**, **Bewegungen** (Moving Heads), **Kollektionen**. Eigene Muster von LightDeck: **Regenbogen** (wandernd, alle gleichzeitig
  oder stehend), **Farbwelle** (zwischen zwei Farben), **Komet** (Lichtpunkt mit Schweif), **Funkeln** (mit „Stärke in Prozent“: wie viel Farbe ein Funke hat – mit der Mischart „Abziehen“ also, wie viel er wegnimmt). Unter „Mehr Einstellungen“ die
  **Richtung** (links → rechts, rechts → links, oben/unten, Mitte → außen …) – sie folgt der Anordnung der Gruppe; für „nach der Position im
  Raum“ die Gruppe mit **wie im Raum** anordnen.
- **🎨 Muster malen** (im RGB-Muster neben der Musterauswahl): ein eigenes Muster Bild für Bild auf dem Raster der Gruppe malen – Pinselfarben,
  „Aus“ zum Radieren und die **Musterfarbe** (die stellst du danach ganz normal im RGB-Muster ein). Bilder kopieren, um eine Spalte/Reihe
  verschieben oder mit **„⧉ Lauf →“** einmal durchlaufen lassen; Übergang hart oder weich, ▶ Vorschau. Nach dem Speichern steht es in der
  Auswahl unter **„🎨 Gemalt“**; **„✏️ Bilder bearbeiten“** ändert oder löscht es. Es läuft in QLC+ wie jedes andere Muster.
  **🧩 Baukasten** im selben Fenster: Bewegung (Lauf, hin und her, Mitte → außen, Füllen, Wechselblinken, Funkeln …), Breite, Wiederholen
  und Schweif wählen, „Erzeugen“ – die Bilder entstehen in der Pinselfarbe und lassen sich danach von Hand nachmalen.
- **Listen** (Szenen, Muster, Bewegungen …) haben oben eine Suche und die Sortierung „Name A–Z“, „Neueste zuerst“ oder „Älteste zuerst“.
- **Shows:** Zeitleiste mit Szenen, Abläufen, Mustern und Musik auf Spuren – QLC+ spielt sie ab (auch über Layout-Knöpfe, Zeitpläne, Tasten).
  - **♪ Musik:** legt eine Datei aus Einrichten › Audio & Video auf eine eigene Spur, mit **Wellenform** (im Browser berechnet und gemerkt).
    Die Länge der Show folgt der Musik (rote Linie „Ende“).
  - **Abspielkopf:** in das Lineal oder eine leere Spur tippen. **▶** spielt ab dort, noch einmal = **⏸ Pause**, **■** stoppt und springt
    zurück zum Start. **A**/**B** setzen den Bereich, **⟲ Schleife** wiederholt ihn (Proben; ohne A/B: gewählte Einträge oder bis zum
    nächsten Marker). Tippen während des Abspielens springt dorthin – alle Geräte sehen dieselbe Stelle.
  - **Marker** (Name, Farbe): **＋ Marker** am Abspielkopf, antippen zum Umbenennen/Löschen, ziehen zum Verschieben.
  - **Raster:** BPM, Taktart und Start (erster Schlag); **👆 Tippen** im Takt oder **♪ Aus der Musik schätzen**. **Einrasten** an
    Schlag, Takt, Marker und Kanten anderer Einträge (Knöpfe ein/aus).
  - **Bearbeiten:** Balken ziehen verschiebt (auch auf eine andere Spur), die Griffe am Rand ändern die Länge. Mehrere wählen mit
    Strg/Umschalt, Rahmen aufziehen (Maus) oder langem Drücken (Touch); gewählte zusammen verschieben, kopieren, löschen. Rechts bzw.
    unten: Funktion, Start, Dauer, **Ein-/Ausblenden** (leer = Zeiten der Funktion), Farbe, Sperre. Spuren: Name, Farbe, **M** stumm,
    **S** solo, Reihenfolge. **↶ ↷** macht Änderungen an der Show rückgängig. Zoom: −/＋, Strg+Mausrad oder zwei Finger.
  - **Tasten:** Leertaste ▶/⏸, Pfeile verschieben (Umschalt: Takt), Entf löscht, Strg+C/V/D kopieren/einfügen am Abspielkopf/duplizieren,
    Strg+Z/Y, M setzt einen Marker. Ändern während des Abspielens: die Show hält kurz an, speichert und spielt an derselben Stelle weiter.
  - **Tasten & Regler** (auch Numpad, MIDI, OSC): „Show: Abspielen“ (Show wählen), „Pause/Fortsetzen“, „Stopp“, „nächster/voriger Marker“
    und „zu Marker Nr. … springen“ – ohne Show-Wahl wirken sie auf die zuletzt gestartete Show. Abspielen zeigen: Bedienen › Ablauf › Show.
- **Audio & Video:** Musik oder Videos hochladen (abgespielt auf dem Gerät). **Licht nach Musik:** mit Mikrofon am Gerät starten Bass, Mitten oder
  Lautstärke Szenen oder regeln ihre Helligkeit.
  - **🎛 Licht nach Musik einrichten …** (Audio & Video, Licht nach Musik, Karte 🔊 Ton): Assistent in vier Schritten – Toneingang wählen und
    Pegel prüfen, Stimmung (ruhig, mittel, Party), Gruppen oder **einzelne Lampen** und Farbpalette, dann der **Vorschlag**: Bass → Helligkeit
    („Bass-Puls“), Lautstärke → Farbwechsel, Mitten → Lauflicht, Höhen → Funkeln, dazu eine Bedienen-Seite „Musik“ mit der Kachel „Licht
    nach Musik“ (an/aus, Pegel). Oben im Vorschlag die Zahl der **Bänder** (1–16, wie eingestellt bzw. 4): ändern ordnet die Auslöser neu zu, Übernehmen stellt sie für Licht nach Musik ein. Alles abwählbar, Namen, Ziele und Schwellen änderbar; **＋ Szene …** legt eine eigene Szene an und öffnet sie im
    Szenen-Editor. **Übernehmen** legt alles auf einmal an, **↶ Rückgängig** nimmt es wieder zurück.
  - **🎬 Show aus Musik erzeugen …** (Audio & Video, 🎬 je Datei, Show-Editor „🎬 Aus Musik …“): die Datei wird im Browser analysiert –
    Tempo (BPM) und Schlag-Raster, Lautstärkeverlauf, Abschnitte (ruhig, mittel, laut, Aufbau, Drop, Break) und Spitzen. Die **Vorschau** zeigt
    Wellenform und Abschnitte: Grenzen ziehen, **✂ Teilen**, **⤒** zusammenlegen, Art, Stimmung (neu oder vorhandene Szene, **＋** für eine eigene
    Szene) und Effekt je Abschnitt wählen, **▶ Anhören** mit Abspielkopf. **Übernehmen** legt die Show an: Spur Musik, Licht (Überblenden zwischen
    den Abschnitten), Effekte im Takt, Akzente auf starken Schlägen, Marker je Abschnitt und das Raster (BPM). Danach im Show-Editor wie gewohnt
    bearbeiten. **↶ Letzten Generator-Lauf zurücknehmen** (Audio & Video) entfernt den letzten Lauf samt allem dafür Angelegten.
  - **Kachel „Licht nach Musik“** (Bedienen › ✎ › Element hinzufügen): schaltet die Regeln an/aus und zeigt die Pegel; ohne Toneingang am Gerät
    gesperrt mit Hinweis.
- **Skripte:** Abfolgen wie „Szene an, 10 s warten, nächste Szene“ (Programme starten ist aus Sicherheitsgründen gesperrt).
- **Paletten:** gespeicherte Farben, Helligkeiten, Positionen – in Szenen und im Schnellzugriff mit einem Tipp. Beim **Ausprobieren** an
  einer Lampe stellt der Regler „Helligkeit“ den Dimmer dafür ein (sonst bliebe eine Farbe dunkel).
- **Zeitpläne:** z. B. sonntags 09:30 „Einlass“ starten – läuft auf dem Gerät, auch ohne offenen Browser (die Uhr des Pi muss stimmen).
- **Alle Funktionen** mit Ordnern. **☆ Startfunktion:** antippen (★) – die Funktion startet beim Laden des Projekts (z. B. Grundbeleuchtung).
  **🔍 Wo benutzt?** zeigt, wo die Funktion vorkommt: Abläufe, Kollektionen, Shows, Skripte, Layouts (Seite/Kachel), Tasten & Regler,
  Zeitpläne, Licht nach Musik.
- **RGB-Muster › Weich überblenden:** fließender Übergang zwischen den Schritten (bei Regenbogen und Farbwelle automatisch an).
- **Tempo-Element:** Faktor ¼ · ½ · 1× · ×2 · ×4 auf das getippte Tempo.
- **Szenen:** ⧉ bei einer Lampe kopiert ihre Werte, 📋 fügt sie bei einer anderen Lampe oder einer ganzen Gruppe ein (gleiche Lampenart:
  Kanal für Kanal, sonst nach Bedeutung – Rot auf Rot, Pan auf Pan). **🪄 Aus Programmen …** legt je Programm, Farbe oder Gobo eines Kanals
  eine Szene an (auf Wunsch in einem Ordner und mit einem Ablauf).
- **RGB-Muster › Mischen:** normal, addieren, abziehen oder Maske – zum Übereinanderlegen mehrerer Muster.
- **Kanalgruppen** (Einrichten › Gruppen, unten): benannte Kanäle, z. B. „alle Pan“ – Lampen (alle oder eine Gruppe) und Kanalart wählen.
  Im Layout ein **Fader „Kanäle“** darauf: Bereich von/bis, umkehren, ganz unten freigeben. Er übersteuert die Szenen (wie Gruppen-Farben).
  **⚙ je Kanal:** „folgt dem Fader“ (0–100 %) oder „fest“ mit Wert 0–255 – der feste Wert gilt, sobald der Fader über 0 steht; ganz unten
  ist alles freigegeben (laufende Szenen gelten wieder). Beispiel Eurolite LED Theatre COB 200 WW/CW: Dimmer folgt, Warmweiß fest 255,
  Kaltweiß fest 0 – so leuchtet die Lampe schon bei 1 %. **＋ Dimmer + Weiß voll** legt so eine Kanalgruppe aus den gewählten Lampen an.
- **Tasten & Regler:** außerdem nächste/vorige Seite, nächstes Layout, Tempo tippen und Licht nach Musik an/aus per Taste oder MIDI.

### Gruppen

„Anordnung für RGB-Muster“ legt fest, wie die Lampen nebeneinander hängen: große Felder mit Name, Kopf und Adresse, Lampen ziehen zum Tauschen,
mit ＋/✕ an den Spalten- und Reihennummern leere Spalten/Reihen einfügen oder löschen. Später zur Gruppe hinzugefügte Lampen ohne Platz stehen
oben unter **„Noch nicht eingeordnet“** – aufs Raster ziehen oder „Alle einordnen“ (sonst bekommen sie kein RGB-Muster).

**✨ Gruppen & Paletten vorschlagen** (auch unter Paletten und in „Erste Schritte“): LightDeck schlägt aus den Lampen Gruppen je Lampentyp,
„Alle RGB“, „Alle Dimmer“, „Alle Moving Heads“ und – wenn die Lampen im Raum platziert sind – Links/Rechts/Vorne/Hinten vor, dazu Paletten für
Farben (Grundfarben, Weiß, Warm- und Kaltweiß je nach Kanälen), Helligkeit 25/50/75/100 % und grobe Positionen für Moving Heads (Mitte,
Publikum, Bühne, Decke – danach anpassen). Farbrad-Farben aus der Gerätedatei werden kleine Szenen im Ordner „Farbrad“. Nur Angehaktes wird
angelegt; was es schon gibt (gleicher Name oder Inhalt), ist ausgegraut.

### DMX & Eingänge, Mischpult

- **DMX & Eingänge:** wohin das Licht geht; **USB-DMX-Adapter** suchen und Art einstellen (z. B. Enttec Pro oder Open DMX); Art-Net/sACN über ⚙.
- **Mehrere Ausgänge je Universe** (wie in QLC+): mit **＋ Ausgang** z. B. USB-DMX zu den Lampen **und** Art-Net zu einem Visualizer – alle
  Ausgänge bekommen dieselben Werte. Je Ausgang ⚙ Einstellungen, ⏸ Pause (hält die letzten Werte), ⬛ Blackout nur für diesen Ausgang und ✕ Entfernen.
  Pause und Blackout gelten bis zum Neustart (wie in QLC+ 5) und zeigen oben ein gelbes Band. Beim Eingang wählt LightDeck die **Rückmeldung**
  (LEDs/Motorfader am Pult) passend dazu, änderbar unter „Rückmeldung an“.
- **🔊 Ton** (unten in DMX & Eingänge): Tonausgang mit Puffer, Toneingang mit Abtastrate, Mono/Stereo und Pegel-Anzeige. Gilt für das Gerät, nicht fürs Projekt.
- **Für originales QLC+:** Projekte › **⬇ Für originales QLC+ (ZIP)** packt Projekt, eigene Gerätetypen, Anleitung und die Begleitdatei
  `<Projekt>.lightdeck.json` zusammen und warnt, was QLC+ nicht kennt (Show-Blenden „einrechnen“ oder „nur warnen“, Vorgabe unter ⚙ › Projekt).
  Wurde ein Projekt im originalen QLC+ gespeichert, holt LightDeck Layouts, Lieder & Co. beim Öffnen nach Rückfrage aus der Begleitdatei zurück.
- **Tasten & Regler:** MIDI-Controller oder Taster anlernen und auf Szenen, Ablauf „Weiter“, Master oder Blackout legen – wirkt auch ohne offenen Browser.
- **⌨ Numpad nur für LightDeck** (Linux/Raspberry Pi, oben in „Tasten & Regler“): ein USB- oder Funk-Numpad auswählen – dann gehört es ganz
  LightDeck und tippt **nirgends mehr hinein** (auch nicht am Bildschirm des Pi). Die Tasten belegst du wie bei einem Controller
  (＋ Zuordnung, Taste drücken) oder per **Vorbelegung**: Enter = Ablauf weiter, − = zurück, 0 = alles aus, Komma = Blackout, 1–9 = Szenen an/aus.
  Abziehen und wieder einstecken geht jederzeit; „– kein Numpad –“ gibt es wieder frei.
- **Mischpult:** alle DMX-Adressen als Regler, zeigt die Ausgabe von QLC+ (welche Lampe reagiert?), gesetzte Werte „Als Szene …“ speichern.
- **🆘 Notfall-Looks** (unter „Alles aus blendet aus in“): bis zu 4 Szenen oder Abläufe mit Namen – siehe „Alles aus und Freigeben“.
- **📋 Eingangs-Protokoll** (unten in „Tasten & Regler“, aufklappen): zeigt live alle ankommenden Signale – MIDI, OSC, DMX-Eingang, Taster,
  Numpad – mit Uhrzeit, Quelle, Kanal, Wert und was sie ausgelöst haben (oder „nicht zugeordnet“). Gut zum Prüfen, ob eine Taste überhaupt ankommt.
  **⏸ Anhalten** friert die Liste ein, **🗑 Leeren** leert sie. Der Server schickt die Signale nur, solange das Protokoll offen ist.

### Smart Home: Philips Hue

Hue-Lampen lassen sich wie Scheinwerfer steuern – in Szenen, Liedern, Abläufen, Layouts und im Raumbild. Gedacht für Stimmungen und
ruhige Übergänge (Wohnzimmer, Gemeindesaal, Foyer), nicht für schnelle Lauflichter oder Strobe: Hue-Lampen reagieren mit kurzer
Verzögerung, und ihre Farben sehen etwas anders aus als bei DMX-Scheinwerfern.

**Einmal einrichten** (Einrichten › **Smart Home**, Koppeln nur als Admin):
1. In der **Hue-App** unter Einstellungen › **Entertainment-Bereiche** einen Bereich mit den Lampen anlegen, die LightDeck steuern soll.
2. In LightDeck **🔍 Bridge im Netz suchen** – oder die IP-Adresse eingeben (steht in der Hue-App unter Einstellungen › Bridges › ⓘ).
3. Den **runden Knopf oben auf der Bridge** drücken und innerhalb von 30 Sekunden **Koppeln** tippen. LightDeck merkt sich dabei das
   Zertifikat der Bridge und spricht danach nur noch mit genau dieser Bridge.
4. **Entertainment-Bereich** wählen (bei nur einem Bereich geschieht das von selbst).
5. **Als Lampen anlegen** (Modus „Farbe + Weiß“, „nur Weiß“ oder „nur Helligkeit“): Je Hue-Lampe entsteht eine „Smart-Home-Lampe“ mit
   dem Namen aus der Hue-App – in einem eigenen Universe „Smart Home“, dessen Ausgang schon richtig eingestellt ist.
6. **✨ Alle kurz blinken** zeigt, ob alles ankommt.

**Lampentypen (Modus „Automatisch“):** LightDeck erkennt beim Anlegen den Typ aus den Angaben der Bridge. Eine **Gradient-Leiste**
(Hue Gradient Lightstrip) wird **ein** Gerät mit einem Kopf je Abschnitt – jeder Abschnitt bekommt seine eigene Farbe, in Szenen,
Farbwähler und Mustern wie eine LED-Bar. **E27-Birnen** werden „White and Color Ambiance E27“ bzw. „White Ambiance E27“, unbekannte
Lampen wie bisher „Smart-Home-Lampe“. Die Typen stehen unter Einrichten › Gerätetypen › **Smart Home**.

**Im Raumbild** leuchten Smart-Home-Lampen nur ihre Umgebung aus: Birne fast rundum (300°) mit etwa 4 m Reichweite, Leiste breit zu
einer Seite (120°) mit 1,5 m, Spot eng (40°) mit 6 m, Tischlampe 160° mit 2,5 m. Im Bereich **Raum** die Lampe antippen: **Bauform**,
**Reichweite**, bei Leisten **Länge** und **Drehung** (⟳ 90°, Taste R oder im Grundriss am blauen Anfasser ⟳ ziehen). Die Richtung
(z. B. zur Wand hinter dem Fernseher) legt wie bei Scheinwerfern der **Zielpunkt** fest.

**Wann gehören die Lampen LightDeck?** Nur solange in LightDeck eine dieser Lampen **an** ist. Dann läuft der Hue-Stream und die
Hue-App kann die Lampen nicht steuern. Ist in LightDeck alles aus, gibt LightDeck die Lampen nach **10 Sekunden** wieder frei –
Hue-App, Schalter und Automationen funktionieren dann wieder.

**⏹ Hue freigeben:** Solange der Stream läuft, steht oben im Kopf ein roter Knopf **⏹ Hue**. Antippen gibt die Lampen sofort frei
(ab Bediener). LightDeck übernimmt sie erst wieder, wenn danach alles aus war und wieder etwas eingeschaltet wird – oder mit
**↻ Wieder übernehmen** auf der Seite Smart Home.

**Seite schließen:** Der Stream läuft auf dem Server weiter, auch wenn der Browser zu ist. Beim Schließen fragt der Browser deshalb nach
(„Seite verlassen?“ – den Text kann LightDeck dort nicht ändern). Wer die Lampen zurückgeben will, tippt vorher auf **⏹ Hue**.

**Sicherheit:** Die Schlüssel der Bridge liegen nur auf dem LightDeck-Gerät (Datei `lightdeck-smarthome.json` im Ordner `.qlcplus`,
nur für den Besitzer lesbar). Sie stehen nicht im Projekt, nicht im Export, nicht in der Sicherung und kommen nie im Browser an.
LightDeck spricht nur mit Bridges im lokalen Netz.

**Meldungen:** „Knopf nicht gedrückt“ → Knopf drücken, noch einmal Koppeln. „anderes Zertifikat“ → ist es wirklich deine Bridge?
Sonst Entkoppeln und neu koppeln. „Stream abgelehnt“ → läuft gerade Hue Sync oder eine andere Entertainment-App?

**Entkoppeln:** löscht nur die Kopie des Schlüssels in LightDeck. Auf der Bridge bleibt er gültig – in der Hue-App unter
Einstellungen › **Apps** den Eintrag „lightdeck_console“ entfernen, wenn LightDeck die Bridge nicht mehr nutzen soll.

### WLED (LED-Streifen) über Art-Net oder sACN

WLED (ESP32/ESP8266-LED-Steuerung) versteht DMX über das Netzwerk direkt – dafür braucht es keinen Smart-Home-Ausgang:
1. Einrichten › **DMX & Eingänge**: für ein Universe den Ausgang **Art-Net** oder **E1.31 (sACN)** wählen (IP des WLED-Geräts bzw. Broadcast).
2. In WLED unter **Config › Sync Interfaces › Realtime** „Receive UDP realtime“ einschalten, Typ **E1.31 (sACN)** oder **Art-Net**,
   **Universe** und **DMX start address** eintragen, **DMX mode** z. B. „Multi RGB“ (je LED-Gruppe 3 Kanäle) oder „Single RGB“ (ganzer Streifen eine Farbe).
3. In LightDeck passende Lampen anlegen (z. B. „Generic RGB“ je LED-Gruppe) ab dieser Adresse.

## Raum (ab Techniker)

Raum, Möbel und Lampenpositionen für das Raumbild.
- **Mehrere wählen:** Strg+Klick, Schalter „☐ Mehrere“ (Handy/Tablet) oder im Grundriss einen Rahmen aufziehen; Werte im Formular gelten dann für alle.
- **Nur eine Achse:** Umschalter „frei · X · Höhe · Tiefe“. **Anordnen** (ab zwei gewählten): zusammen, Reihe, gleiche X/Höhe/Tiefe, mittig.
- **Möbel** lassen sich auch in der **3D-Ansicht** antippen und verschieben (Reiter „Möbel & Raum“, dann „3D“).
- Grundriss zoomen mit Mausrad oder zwei Fingern, verschieben mit einem Finger auf freier Fläche; „⤢ Einpassen“ zeigt wieder alles.
- **⌂ Als Start-Blickwinkel** (3D): den gerade eingestellten Blickwinkel speichern – damit beginnt die 3D-Ansicht beim Öffnen oder
  Neuladen, auf allen Geräten. Unter „Blickwinkel …“ springt „⌂ Start-Blickwinkel“ jederzeit dorthin zurück.

### Eigene 3D-Modelle (Altar, Orgel, Kanzel, Traverse, Bühnenbild …)

Reiter „Möbel & Raum“ › **„＋ Eigenes 3D-Modell …“** und eine **Wavefront-Datei (.obj)** wählen – oder die Datei in den Grundriss ziehen.
Solche Dateien exportieren z. B. Blender, SketchUp oder viele Modell-Seiten im Internet.
- Das Modell steht danach auf dem Boden (bzw. dem Podest darunter), mittig im Raum, **größte Kante 2 m**. Die richtige Größe über
  **Maßstab** oder **Höhe (m)** einstellen; **Drehung (°)** frei, <kbd>R</kbd> dreht um 90°. Farbe, Name, Verschieben, Duplizieren,
  Löschen wie bei den anderen Möbeln. Licht fällt auf die echte Form des Modells und wird von ihr aufgehalten.
- **Liegt das Modell auf der Seite?** Viele Exporte haben „Z nach oben“: vorher „Z zeigt nach oben“ anhaken oder danach
  „↻ Kippen“ drücken (noch einmal = zurück).
- Grenzen: Datei höchstens **3 MB**, höchstens **5000 Dreiecke** – mehr wird beim Einlesen automatisch vereinfacht (grober);
  geht das nicht, vorher im 3D-Programm verkleinern (Blender: „Decimate“). Gelesen werden nur die Form (v/f), keine Texturen
  oder Materialfarben.
- Ein Modell lässt sich mehrfach aufstellen: Knopf mit seinem Namen unter „Eigene Modelle“. Gespeichert wird es kompakt im
  Projekt (auf Millimeter gerundet); wird es nirgends mehr benutzt, fällt es beim Speichern weg.

## Sprache und Diktieren

Überall, wo LightDeck Sprache versteht, kann man auch **tippen** – und am Handy einfach die **Diktierfunktion der Tastatur** (🎤 auf der
Tastatur) benutzen: Dann schreibt das Handy das Gesagte ins Feld, und LightDeck wertet es aus.

**Das 🎙-Mikrofon von LightDeck** nutzt die Spracherkennung des Browsers:
- **Chrome/Edge** schicken die Sprache dafür an den Dienst von Google bzw. Microsoft – das braucht **Internet**. Ohne Internet: Diktierfunktion der Tastatur oder tippen.
- Das Mikrofon geht nur über **https** (siehe [HTTPS.md](HTTPS.md)). Die Diktierfunktion der Tastatur geht immer.
- Firefox hat keine Spracherkennung – dort tippen oder diktieren.

### Befehle beim Bedienen (🎙 oben bzw. Befehlsfeld)

- „**Gottesdienst an**“, „Lobpreis Blau aus“, „Abendmahl-Licht aus“ – Szenen und Abläufe
- „**Master 50 Prozent**“, „heller“, „dunkler“, „**Blackout**“, „Blackout aus“, „**alles aus**“
- „**Altar blau**“, „Pfeiler warmweiß 50 Prozent“, „**Orgel Scheinwerfer 80 Prozent**“, „Links aus“, „**Links freigeben**“, „alle rot“ – Gruppen
- „Fader Altar auf 70“ – Fader aus einem Layout
- Mehreres auf einmal: „Gottesdienst an und Master 80“

Namen müssen nicht genau stimmen: Bindestriche, zusammengesprochene Wörter („Orgelscheinwerfer“) und kleine Hörfehler gehen.
Passen mehrere Szenen („Lobpreis an“), fragt LightDeck nach.

### Lampen anlegen (Einrichten › Geräte › 🎙 Per Sprache / Text)

Jede Ansage füllt Karten („Lampe 1“, „Lampe 2“ …); was fehlt, ist gelb markiert. Erst „fertig“ (oder der Knopf) legt die Lampen an.
- „**Neue Lampe** Typ Stairville Par 36, Name Kanzel, Adresse 40“
- „**3 neue Lampen** Typ Eurolite LED Par, Gruppe Altar“ – drei gleiche Lampen hintereinander, gleich in eine Gruppe
- „**Lampe 2** Adresse 50“, „Lampe 2 Name Taufbecken“, „Universe 2“, „8 Kanäle“ (wählt den Modus mit 8 Kanälen)
- „lösche Lampe 3“, „von vorne“, „**fertig**“

Ohne Adresse nimmt LightDeck die nächste freie.

**Gerät suchen:** einfach Hersteller oder Modell sagen, auch ohne „Typ“ – z. B. „Lightmaxx“. Passen mehrere Geräte, zeigt die Karte
nummerierte **Vorschläge**. Genauer sagen („Lightmaxx Vega“) grenzt sie ein; passt nur noch eins, ist es gewählt. Sonst antippen oder
„**Nummer 2**“ / „den zweiten“ sagen. Ungenau Gehörtes („Eurolight“) findet trotzdem das Richtige.

## Gottesdienst: Planer, Präsentation, blind vorbereiten, Wartung

- **Planer** (Einrichten › Gottesdienst › Planer): Liedliste einfügen (eine Zeile je Lied oder Programmpunkt) oder aus **ChurchTools** holen
  (Adresse und Login-Token einmal als Admin eintragen; der Token bleibt auf dem Gerät). Je Lied eine Stimmung wählen –
  gemerkte Zuordnungen und Szenen, deren Name im Titel steckt, werden vorgeschlagen. **📷** je Zeile speichert das Licht, das gerade an ist, als neue Szene für diesen Punkt. „Ablauf erstellen“ legt einen Ablauf an
  (Notiz = Liedtitel, „Weiter“ wie gewohnt) und merkt sich die Zuordnung „Lied → Stimmung“.
  - **So wird erkannt:** Zeilen, die mit Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl, Taufe,
    Anspiel, Pause, Moderation, Vorspiel oder Nachspiel anfangen, sind Programmpunkte; alles andere ist ein Lied. Selbst festlegen:
    „Lied: …“ oder „Punkt: …“ vorne an die Zeile. Ein Titel wie in Einrichten › Lieder (Groß-/Kleinschreibung egal) nimmt das Lied mit Teilen.
    „So schreibst du die Liste“ unter dem Textfeld zeigt das mit Beispiel.
  - Die **Stimmungs-Auswahl** ist gruppiert und alphabetisch: zuerst 🎵 Lieder (nach ihren Ordnern), dann Szenen, Abläufe, Muster …
    jeweils nach Ordnern. Lieder bekommen einen Ordner im Lied-Editor (Feld „Ordner“), z. B. für Themen wie „Advent“.
- **Lieder** (Einrichten › Gottesdienst › Lieder): jedes Lied einmal pflegen, der Planer nimmt es für jeden Gottesdienst.
  **Basis** = Grundstimmung des Lieds (Szene wählen, „📷 aktuelles Licht übernehmen“ oder „＋ neue Szene“). **Teile** (Intro, Strophe,
  Refrain, Bridge …) bauen auf der Basis auf: „wie Basis“ oder Änderungen – **Energie** dunkler/heller in Stufen von 10 %, **Farbe** für eine
  Gruppe oder für Lampen, die man im Raumbild antippt (🎯), **Effekte** (RGB-Muster, Bewegung, Lauflicht) und die Überblendzeit.
  Die Kachel zeigt, was sich ändert („−50 % · Bühne blau“), ↺ setzt den Teil auf die Basis zurück, ▶ Anspielen spielt ihn als **Vorschau** – es läuft immer nur eine: ein neuer Teil beendet die vorige. Die Leiste oben („Vorschau läuft: Lied › Teil – ■ Vorschau beenden“) bleibt beim Scrollen sichtbar, die Kachel ist markiert; wer Lieder oder Einrichten verlässt, beendet die Vorschau. Läuft ein Lied gerade im Gottesdienst, steht das getrennt darunter („Läuft live: …“).
  **Anspielen oben:** im Kopf des Lieds „▶ Basis anspielen“ und „▶ Teil „Refrain“ anspielen“ (der gewählte Teil) und ■ Stopp – dieselbe eine Vorschau wie ▶ Anspielen unten im Teil. Ändert man während der Vorschau die Basis (andere Szene, Kopie, Werte), wechselt das Licht sofort sauber: die alte Szene geht aus, die neue an; ein Teil wird mit der neuen Basis neu berechnet und gleich wieder gezeigt.
  **Szene im Lied:** unter der Basis steht ihre Karte – je Gruppe Farbe (mit Weiß/Amber/UV in der Farbauswahl) und Helligkeit, „Ausnahmen je Lampe“ aufklappbar (Farbe, Helligkeit, Kanäle). Änderungen gehen direkt in die Basis-Szene, die Teile ziehen mit. Benutzen mehrere Lieder dieselbe Basis („von 3 Liedern benutzt“), ist die Karte gesperrt und nennt die anderen Lieder: **„⧉ Kopie für dieses Lied“** legt mit einem Tipp eine Kopie „Lied – Basis“ im Ordner des Lieds an, nimmt sie als Basis und gibt die Karte frei (↶ Rückgängig nimmt wieder die alte Basis und löscht die Kopie); „Trotzdem hier ändern“ ändert die gemeinsame Szene.
  **„⤢ Im Szenen-Editor öffnen“** öffnet den großen Szenen-Editor als Schublade über dem Lied (Tablet/PC rechts, Handy von unten); „✓ Fertig“ schließt sie, man ist wieder im Lied beim selben Teil. Selten Gebrauchtes liegt unter „Mehr“ (Energie je Gruppe, Kanäle, Effekte, Notiz im Teil; Notizen & Besetzung des Lieds) – aufgeklappt bleibt es auf diesem Gerät offen. Duplizieren, Exportieren, Neu berechnen und Löschen stehen im „⋯“ neben dem Titel.
  **Energie für Gruppe …** bzw. **＋ Energie für Auswahl** macht nur diese Lampen heller/dunkler („Bühne −30 %“), **Kanäle**: Lampen im Raumbild
  wählen und in der Leiste „🎚 Kanäle …“ einstellen (z. B. Strobe oder Weiß nur für diese Lampen) – gemerkt wird die Kanalart, so passt es auch
  nach einer neuen Basis oder auf einem anderen Gerät.
  **Reihenfolge**: Teile antippen, um sie anzuhängen (Wiederholungen erlaubt), verschieben per Ziehen (PC) oder antippen und ◀ ▶.
  **Teil entfernen** (z. B. Pre-Chorus, Bridge, Schluss): „✕“ oben rechts auf der Kachel oder „✕ Teil entfernen“ im Teil – nach der Rückfrage verschwindet er aus der Reihenfolge, seine Teil-Szene wird gelöscht und der Lied-Ablauf neu gebaut. Name und Art eines Teils ändert man im Teil (Felder „Name“ und „Art“).
  Daraus entstehen in QLC+ echte Szenen „Lied › Teil“ (mit Effekten eine Kollektion „Lied › Teil ✦“) und ein Ablauf „Lied: Titel“
  (ein Schritt je Teil, wartet auf „Weiter“). Ändert man die Basis, rechnet LightDeck die Teile neu – ihre eigenen Änderungen bleiben.
  Im **Planer** bekommt ein Lied mit gleichem Titel automatisch seinen Lied-Ablauf. Jede Lied-Zeile ohne Lied zeigt das Feld **Liedname** – vorbelegt mit dem Titel ohne Nummer vorne („1.“, „EG 123:“, „Nr. 4 –“), änderbar. Gibt es ein Lied mit diesem Namen schon, steht dort „🎵 vorhanden“ und es wird genommen. „**🎵＋ Alle neuen Lieder anlegen (n)**“ legt alle fehlenden Lieder auf einmal an (Strophe + Refrain, Basis = gewählte Szene), ohne den Planer zu verlassen, und nimmt sie als Stimmung; „🎵＋ als Lied anlegen“ macht das für eine Zeile, „✎ bearbeiten“ öffnet das Lied. Der Titel der Zeile (Notiz im Ablauf) bleibt, wie er ist.
- **Auswahlfelder mit Funktionen** (Bedienen › Ablauf, Einrichten › Abläufe, Schritt-Editor, Layout-Elemente, Planer, Zeitpläne, Tasten & Regler, Präsentation, Lieder …) sind überall gleich gruppiert und alphabetisch: „🎵 Lieder (› Ordner)“ getrennt von echten Abläufen („Abläufe › Ordner“), dann Szenen, Sequenzen, RGB-Muster, Bewegungen, Kollektionen, Shows … jeweils nach Ordnern.
- **Lieder weitergeben** (Einrichten › Gottesdienst › Lieder): „⬇ Exportieren“ im Lied (bzw. „⬇ Alle exportieren“ über der Liste) lädt eine Datei
  `<Titel>.ldcsong` herunter – mit Basis, Teil-Szenen, Effekten, Lied-Ablauf, den benutzten Lampen und Gruppen und eigenen Gerätetypen.
  „⬆ Lied importieren …“ auf einem anderen Gerät oder in einem anderen Projekt zeigt erst, was passiert: je Lampe „vorhandene Lampe
  benutzen“ (gleicher Typ, gleiche Lampe ist vorgewählt) oder „＋ neu anlegen“ (mit Adresse; ist sie belegt, die nächste freie), fehlende
  Gerätetypen aus der Datei übernehmen, und bei gleichem Titel „als … (2) dazunehmen“ oder „vorhandenes Lied ersetzen“. Erst „Importieren“
  legt alles an. Lampen und Funktionen lassen sich in einem Schritt über ☰ › Rückgängig zurücknehmen, der Eintrag in der Liederliste bleibt
  (dann das Lied löschen).
  Gibt es Szenen oder Abläufe aus der Datei schon genauso (z. B. erneuter Import ins selbe Projekt), steht „vorhanden – wird benutzt“ dabei: sie werden
  weiterbenutzt statt als „… (2)“ kopiert. Teil-Szenen und Lied-Ablauf gehören dem Lied – weiterbenutzt nur beim „vorhandenes Lied ersetzen“.
- **Lied-Ansicht** (Ablauf › Umschalter „Liste | Lied“, auch als Layout-Element „Lied“ für Kiosk/Pi): das laufende Lied groß mit seinen Teilen
  als Kacheln in der Reihenfolge (aktueller Teil hell, nächster gestrichelt). Antippen springt zum Teil, **Weiter** geht zum nächsten – am Liedende
  bleibt es stehen; „nächstes Lied ▶“ wechselt bewusst. „Springen“ geht zum nächsten Teil einer Art (z. B. Refrain). Läuft der Gottesdienst-Ablauf
  aus dem Planer, springt LightDeck darin zum Lied; sonst läuft das Lied allein. Alle Geräte zeigen denselben Stand. Unter Tasten & Regler
  (auch Numpad) gibt es dafür „Lied: Weiter/Zurück/nächstes/voriges Lied/Stopp“ und „Lied: zu Teil-Art springen“.
- **Lieder im Ablauf** (Ablauf › Liste): Schritte, die ein Lied sind, zeigen 🎵, Titel und Teile („Strophe › Refrain …“). Im laufenden Lied stehen die Teile zum Antippen (aktueller hell, nächster gestrichelt) mit ◀ und Weiter ▶, und eine schmale Leiste oben („🎵 Titel · Refrain · als Nächstes: Strophe“, ◀, Weiter ▶) bleibt beim Scrollen sichtbar – Weiter dort geht zum nächsten Teil, der große Weiter-Knopf zum nächsten Punkt des Gottesdienstes. Auch im Schritt-Editor, in Einrichten › Abläufe und unter Alle Funktionen sind Lieder und Lied-Teile mit 🎵 markiert.
- **Präsentation – Licht folgt der Folie** (Einrichten › Gottesdienst › Präsentation): „Licht folgt der Präsentation“ einschalten, Programm wählen.
  Wechselt im Liedtext-Programm das Lied oder der Teil (Strophe, Refrain …), schaltet LightDeck den passenden Teil des Lieds aus
  Einrichten › Lieder (wie Antippen in der Lied-Ansicht, mit Gottesdienst-Ablauf und Überblendzeit). „Verbindung testen“ prüft Adresse und Port.
  - **OpenLP 3.x**: Einstellungen › Fernsteuerung, Netzwerkzugriff einschalten. Port 4316 (HTTP) und 4317 (WebSocket, meldet sofort;
    ohne ihn fragt LightDeck alle 0,7 s). Teil = Vers-Marke (V1, C1, B1 …). Lesungen (Bibel) und eigene Folien gelten als Nicht-Lied.
  - **ProPresenter 7.9 oder neuer**: Einstellungen › Netzwerk › „Netzwerk aktivieren“, den dort angezeigten Port eintragen (es gibt keinen
    festen Standard-Port). Teil = Gruppen-Name der Folie („Verse 1“, „Chorus“, „Strophe 2“). Mit Stream (sofort), sonst Abfrage.
  - **SongBeamer 6.04 oder neuer**: Extras › „Midi / OSC Setup“, OSC einschalten, Port 10023. Teil = Versmarker („Vers 1“, „Refrain“),
    Lied = `.sng`-Datei; andere Dateien = Nicht-Lied. LightDeck erneuert das Abo (`/xremote`) alle 8 s und nimmt nur Antworten vom eingestellten Rechner an.
  - **PowerPoint (Windows)**: PowerPoint hat keinen Netzwerk-Zugang – ein kleiner Helfer (`lightdeck-powerpoint.ps1`, PowerShell, Klartext,
    keine Installation) läuft auf dem Präsentations-PC. In LightDeck herunterladen (Programm „PowerPoint“) und die angezeigte **SHA-256**-Prüfsumme
    vergleichen: `Get-FileHash lightdeck-powerpoint.ps1`. Starten im Ordner der Datei:
    `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://<LightDeck>:9999 -Key <Schlüssel>` (Windows-PowerShell 5.1;
    „Bypass“ gilt nur für diesen Aufruf, die Richtlinie des PCs bleibt). Aufbau: ein **Abschnitt** je Lied (Start › Abschnitt), sonst zählt der
    Dateiname; Teil = Marke in den **Notizen** in eckigen Klammern, z. B. `[Refrain]`, `[Strophe 2]`; `[Lesung]`/`[Ansage]` = Nicht-Lied.
    Autostart: Verknüpfung mit diesem Befehl in `shell:startup` legen. Beenden: Strg+C oder Fenster schließen. Statt `-Key` geht auch die Umgebungsvariable `LIGHTDECK_KEY` (dann steht der Schlüssel nicht in der Prozessliste). „Neuen Schlüssel erzeugen“ (nur Admin) macht den alten ungültig. Programm, Rechner und Port ändert nur ein Admin.
  - **PowerPoint: eine Datei mit allen Liedern** (auch ohne Titel, ohne Abschnitte und Notizen – Einrichten › Gottesdienst › Präsentation ›
    **Folien zuordnen**): Der Helfer schickt je Datei einmal Folienzahl, Dateiname, eine Prüfsumme der Texte und den kurzen sichtbaren Text jeder Folie
    (höchstens 300 Zeichen je Folie), danach nur noch die Folien-Nummer. LightDeck schlägt vor, welche Folien zu welchem Lied gehören:
    eine **Titelfolie**, die zu einem Lied aus Einrichten › Lieder passt, beginnt dieses Lied; eine **leere/schwarze Folie** trennt Lieder;
    ohne beides gilt die **Reihenfolge der Lieder im Gottesdienst-Ablauf** (oben wählbar, Vorgabe: der laufende bzw. neueste Ablauf mit Liedern),
    und die Grenzen landen dort, wo der Text nicht mehr zum Lied passt (wiederkehrender Refrain hält ein Lied zusammen). Teile: der wiederholte
    Block = **Refrain**, die übrigen der Reihe nach **Strophe 1, 2, 3**; ein kurzer erster/letzter Block = Intro/Schluss. Knappe Stellen sind
    mit ⚠ **unsicher** markiert – bitte ansehen. Die Liste zeigt jede Folie mit Textanfang, farbig je Lied. **Antippen** einer Folie:
    „Neues Lied ab hier“, Lied wählen, „Teil ab hier“, Art (Lied, kein Lied, Lesung, Ansage). Die Grenze eines Lieds verschiebt **⇕ ziehen**
    oder ▲/▼. „Neu vorschlagen“ rechnet neu (z. B. nach Wahl eines anderen Ablaufs), „Vorschlag übernehmen“ speichert. Gespeichert wird **je Datei**;
    kommt dieselbe Datei wieder, gilt die Zuordnung sofort. Eine andere Datei mit denselben Liedern (andere Reihenfolge) erkennt LightDeck an den
    Liedtexten schon zugeordneter Dateien. Beim Folgen schaltet die Folie dann Lied und Teil wie oben (Hand hat Vorrang, Nicht-Lied, unbekannt → Licht bleibt).
    **Einfacher Modus** (Folgen: „einfach: neues Lied … = nächster Ablauf-Schritt“): eine leere Folie oder eine Titelfolie schaltet den gewählten
    Ablauf einen Schritt weiter (einmal je Grenze, nur vorwärts), sonst bleibt das Licht.
  - **Andere Programme und Skripte**: `POST /api/v2/present` mit Kopfzeile `X-LightDeck-Key: <Schlüssel>` und JSON
    `{"song": "…", "part": "Refrain", "index": 3, "type": "song|reading|other|blank"}`. **Veraltet:** `GET /api/v2/present?key=…&song=…&slide=…`
    (der Schlüssel landet in Verläufen und Protokollen) – geht noch, bitte auf POST umstellen. OSC und MIDI gehen über DMX & Eingänge › Tasten & Regler.
  - **Folgen**: „den Lied-Teilen“ (Vorgabe) oder „dem Ablauf: jede neue Folie = Ablauf weiter“ (bisheriges Verhalten).
    **Unbekanntes Lied**: das Licht bleibt, Hinweis „Unbekanntes Lied – zuordnen?“ (Bedienen › Ablauf und Einrichten); ein Tipp merkt die Zuordnung
    im Projekt (auch: Lied von Hand wählen, während ein unbekanntes gezeigt wird). Titel werden ohne Umlaut-, Satzzeichen- und kleine Tippfehler-Unterschiede
    verglichen. **Nicht-Lied** (Lesung, Ansage, Predigt): eigene Stimmung, für Lesungen auf Wunsch eine zweite; leere/schwarze Folie: Licht bleibt.
    Unter „Zuordnungen“ stehen gelernte Lieder und eigene Teil-Marken (z. B. „Tag“ = Schluss) zum Ändern und Löschen.
  - **Hand hat Vorrang**: Wer selbst einen Teil oder ein Lied antippt, pausiert das Folgen **bis zum nächsten Lied** (Vorgabe; sonst würde die nächste
    Folie die Entscheidung gleich überschreiben) – oder, einstellbar, es folgt sofort weiter. In **Bedienen › Ablauf** zeigt eine Leiste
    „🔗 folgt OpenLP – Lied · Teil“ mit **⏸ Folgen aus** (Schnell-Aus, ab Bediener) bzw. **▶ weiter folgen**.
  - Lied → Stimmung (für Lieder, die nicht in Einrichten › Lieder stehen) und Regeln wie „Folie enthält ‚Segen‘ → Szene starten“ gelten weiter.
    Läuft im Gerät, auch ohne offenen Browser. **Sicherheit**: LightDeck verbindet sich nur mit dem eingestellten Rechner im lokalen Netz, folgt keinen
    Weiterleitungen, begrenzt Zeit und Größe; Daten der Präsentation wählen nur vorhandene Lieder und Teile aus. OpenLP, ProPresenter und SongBeamer
    haben selbst keine Anmeldung – nur im eigenen, geschützten Netz betreiben.
- **Blind** (Einrichten › Szenen, Schalter „🙈 Blind“): Änderungen werden nur vorgemerkt, im Raum bleibt alles, wie es ist –
  z. B. während der Predigt. „Übernehmen“ (oder „Alle übernehmen“ für mehrere Szenen) schickt sie an QLC+, „Verwerfen“ wirft sie weg.
- **Wartung**: Einrichten › Geräte › „Wartung – Betriebsstunden“ zählt je Lampe, wie lange sie geleuchtet hat (Zurücksetzen nach Tausch,
  Hinweis ab einer Stundenzahl). ⚠ in der Kopfzeile meldet, wenn ein Universe mit Lampen keinen Ausgang hat oder der DMX-Adapter fehlt
  (z. B. abgesteckt). DMX meldet nichts zurück – ob eine einzelne Lampe „antwortet“, ließe sich nur mit RDM-fähigen Lampen und Adaptern prüfen.

## Speichern und Start-Projekt

☰ → **Projekte …** → Namen eingeben → **Speichern unter**. Danach genügt ☰ → **💾 Speichern**. Die vorige Fassung bleibt jeweils als
Version erhalten (bis zu 20). Mit **als Start-Projekt** wird das Projekt beim Hochfahren automatisch geladen.

**Ausdrucken:** ☰ › „🖨 Drucken / PDF …“ öffnet einen Dialog mit Vorschau. Oben wählen, was gedruckt wird:
- **Ablauf** – ein Ablauf Schritt für Schritt (vorgewählt ist der unter Bedienen › Ablauf gewählte): Nummer, Titel, Schritt-Notiz, Funktion
  und Notiz der Funktion. Ist ein Schritt ein Lied, stehen darunter die Basis-Szene mit ihren Farben je Gruppe („Links: Warmweiß 67 %“),
  die Teile in ihrer Reihenfolge mit den Änderungen („Refrain – +20 % · Links gelb“) und Überblendzeit, die Lied- und Teil-Notizen und die Besetzung.
- **Lied(er)** – ein Lied oder alle Lieder der Bibliothek, Teil für Teil.
- **Projekt-Übersicht** – Patchliste, Gruppen, Abläufe, Szenen, Paletten (einzeln abwählbar).

Darunter, was draufsteht: Notizen, Besetzung, Basis-Szene, Lied-Teile, Zeiten (Einblenden/Halten), Farbfelder oder **schwarz-weiß-freundlich**
(nur Farbnamen), **Platz für eigene Notizen** je Schritt (kein/wenig/mittel/viel, als Linien oder leerer Kasten; im Querformat rechts neben dem Schritt),
auf Wunsch eine ganze Seite Notizen am Ende, jedes Lied auf neuer Seite, Hoch- oder Querformat, große Schrift und ein Zusatz in der Kopfzeile
(z. B. „Gottesdienst 24.12., 16 Uhr“). Das Gerät merkt sich die Einstellungen. „🖨 Drucken / Als PDF speichern“ öffnet das Dokument und den Druckdialog
des Browsers – dort lässt es sich auch „Als PDF speichern“. Einrichten › Geräte › „🖨 Drucken / PDF“ startet mit der Projekt-Übersicht.

**Aus anderem Projekt übernehmen (Techniker):** ☰ › Projekte › „⊕ Aus anderem Projekt übernehmen …“ holt Teile einer anderen Projektdatei (.qxw, z. B. „⬇ Als .qxw herunterladen“ von einem anderen Gerät) ins laufende Projekt, ohne es zu ersetzen. Datei hineinziehen oder auswählen, dann Lampen, Gruppen, Funktionen und Paletten anhaken. Was eine Funktion braucht (Unterfunktionen, Lampen, Gruppen, Paletten), wird automatisch mit angehakt („wird gebraucht“). Neue Lampen bekommen freie DMX-Adressen (wenn möglich die alten), doppelte Namen den Zusatz „(2)“. Mit „Gleiche Lampen weiterbenutzen“ zeigen übernommene Szenen auf vorhandene Lampen mit gleichem Namen, Typ und Modus, statt sie doppelt anzulegen. Eigene Gerätetypen aus der Datei kommen in die Bibliothek. Nicht übernommen werden Kanalgruppen, Layouts und Raum-Positionen. ☰ › Rückgängig nimmt alles in einem Schritt zurück.

**Sicherung:** ☰ › Projekte › „⬇ Sicherung des Geräts“ lädt alle Projekte, das Start-Projekt, eigene Gerätedefinitionen und Einstellungen in eine Datei. Auf einem neuen Pi mit „⬆ Sicherung einspielen“ zurückholen. Passwörter und PINs sind nicht enthalten – die danach neu setzen.

**Automatische Sicherung (Admin):** ☰ › Projekte › „Automatische Sicherung“ legt täglich (oder alle 12/6/1 Stunden) eine Sicherung im Gerät an – nur, wenn sich etwas geändert hat; die letzten 10 bleiben. Dort auch „jetzt sichern“ und eine ältere Sicherung zurückholen.

**Automatisch speichern:** Standard ist **„bei jeder Änderung“**: wenige Sekunden nach der letzten Änderung (bei Dauer-Änderungen spätestens nach 30 s) wird ein Projekt mit Namen gespeichert. Oben steht dann **„✓ gespeichert“**, während des Speicherns **„⟳ speichert …“** (der Status-Punkt pulsiert blau), bei offenen Änderungen **„● ungespeichert – speichern“**. Jeder automatische Stand bleibt unter ☰ › Projekte › Versionen als Version mit dem Kennzeichen **„Autosave“**; Speichern von Hand (💾 Speichern oder „ungespeichert – speichern“) legt einen eigenen Stand **„von Hand“** an. Beide lassen sich öffnen – so kommt man immer zu seinem letzten eigenen Stand zurück. Es bleiben die letzten 20 Autosave- und die letzten 20 Stände von Hand. Ein Projekt ohne Namen wird nicht automatisch gespeichert; dann erscheint einmal der Hinweis „Namen geben …“. Umstellen (Admin) unter ⚙ Einstellungen › Projekt: „bei jeder Änderung“, „alle N Minuten“ oder „aus“. Ist es das Start-Projekt, startet der Pi nach einem Stromausfall mit dem zuletzt gespeicherten Stand.

## ⚙ Einstellungen

☰ › **⚙ Einstellungen …** bündelt alles, was man selten ändert, in Reitern (auf dem Handy als ganzer Bildschirm). Direkt aufrufen geht auch mit der Adresse, z. B. `…/app/#einstellungen/zugang`.

- **📱 Dieses Gerät** (gilt nur für diesen Browser): Sprache, 📝 Notizen anzeigen, Raumbild-Qualität (automatisch, hoch, sparsam – sparsam schont Akku und ältere Tablets), Ping neben dem Status-Punkt, Bildschirm wach halten (wenn der Browser das kann, meist nur über https), Schriftgröße (normal/groß), Vibration beim Tippen (Android), 🔔 Warnungen als Mitteilung.
- **📁 Projekt** (ab Techniker): Automatisch speichern, Start-Funktion, „Alles aus“-Ausblendzeit, Weiß/Amber mitmischen und die Notfall-Looks. Die letzten drei gibt es auch unter Einrichten › DMX & Eingänge – es sind dieselben Einstellungen.
- **📶 Verbindung & Geräte:** QR-Code und Link für Tablets, Kiosk-Link, Liste der verbundenen Geräte (ab Techniker; Rolle, wer, seit wann – die IP-Adresse sieht nur der Admin), Zustand dieser Verbindung und „Neu verbinden“; unter „Profi“ die Zeiten der Verbindungsprüfung.
- **🔐 Zugang:** wer gerade angemeldet ist (eigenes Passwort ändern, Abmelden) und die Übersicht **„Wer darf was?“** – siehe unten.
- **🛠 System:** Update, Sicherungen, Protokoll, Neu starten, klassische QLC+-Oberfläche.

## Rollen, PINs und Gastzugang

**Zugang in den Einstellungen (Admin):** ⚙ Einstellungen › Zugang zeigt oben eine Tabelle **„Wer darf was?“**: Gast (zusehen), Bediener (bedienen), Techniker (zusätzlich einrichten), Admin (alles) – je Rolle, ob eine PIN oder ein Konto mit Passwort eingerichtet ist. Darunter: „**Ohne Anmeldung erlaubt**“ als Schalter (und was man ohne Anmeldung darf), PINs setzen/ändern/löschen, Konten mit Passwort, **Angemeldete Geräte** (Rolle, seit wann, „Abmelden“ beendet die Anmeldung dieses Geräts sofort), der KI-Assistent und das Admin-Protokoll.

- **Gast** (ohne Anmeldung): nur ansehen. Lässt sich abschalten.
- **Bediener**: bedienen (Kacheln, Ablauf, Master, Blackout).
- **Techniker**: zusätzlich einrichten, speichern.
- **Admin**: zusätzlich DMX & Eingänge, Projekte öffnen/ersetzen, Benutzer und PINs.

Für den Alltag gibt es eine **PIN je Rolle** (z. B. für das Tablet am Altar): als Admin **⚙ Einstellungen › Zugang**. Dort lässt sich auch
der Gastzugang abschalten. Das eigene Passwort ändert man unter ☰ → **Eigenes Passwort ändern …** (bitte gleich nach der ersten Anmeldung).

**Protokoll und Neustart (Admin):** ⚙ Einstellungen › System › „Protokoll“ zeigt, wer wann was geändert hat, dazu Anmeldungen und Fehlversuche. Läuft LightDeck Console als Dienst oder im Docker-Container, lässt es sich dort auch neu starten; die Browser verbinden sich danach von selbst wieder.

**Ohne Passwort:** ⚙ Einstellungen › „Zugang“ › „Ohne Anmeldung darf man …“: nur zusehen (Standard), bedienen, bedienen und einrichten, oder alles. Bei „alles“ braucht niemand ein Passwort – dann kann aber jeder im WLAN alles ändern; nur in einem geschützten Netz verwenden.

**Warnungen:** Startet LightDeck neu (z. B. nach einem Update) oder verliert ein Universe mit Lampen seinen Ausgang (USB-DMX-Adapter abgezogen), erscheint oben ein Hinweis und das Handy vibriert. ⚙ Einstellungen › Dieses Gerät › „🔔 Warnungen als Mitteilung“ zeigt sie auch als Mitteilung des Systems, solange die App offen ist (nur über https).

## KI-Assistent (MCP)

Ein KI-Programm wie **Claude Code** kann dein Projekt lesen und beim Vorbereiten beraten: welche Gruppen und Paletten es gibt,
was eine Szene zeigt (Farben und Helligkeit je Gruppe), wie ein Lied aufgebaut ist, was gerade leuchtet. Es arbeitet nach den
Regeln von LightDeck (Gruppen statt einzelner Lampen, Vorhandenes wiederverwenden, Lieder = Basis + Änderungen). Mit der Rolle
**„vorbereiten“** legt sie auf Wunsch auch selbst an (siehe unten).

**Einrichten (Admin):** **⚙ Einstellungen › Zugang** › Abschnitt **🤖 KI-Assistent (MCP)**:
1. **KI-Zugang erlauben** einschalten (Standard: aus – dann gibt es die Schnittstelle gar nicht).
2. **🔑 Schlüssel erzeugen**. Der Schlüssel wird **nur einmal** angezeigt – gleich kopieren. Später lässt sich nur ein neuer erzeugen.
3. Den fertigen **Befehl für Claude Code** kopieren und auf dem Rechner, auf dem Claude Code läuft, im Terminal ausführen:
   `claude mcp add --transport http lightdeck http://<gerät>:9999/mcp --header "Authorization: Bearer <schlüssel>"`.
   Steht im Befehl `127.0.0.1` oder `localhost`, für einen anderen Rechner eine der darunter angezeigten Adressen nehmen.
4. In Claude Code z. B. fragen: „Schau dir mein Licht-Projekt an und schlag mir für ‚Großer Gott‘ eine ruhige Lied-Stimmung vor.“

**Sicherheit:** Nur im eigenen Netz verwenden (z. B. zu Hause). Den Schlüssel wie ein Passwort behandeln, nicht weitergeben und
nicht in Projekte oder Chats kopieren – er wird nie mit dem Projekt gespeichert oder exportiert. **Schlüssel widerrufen** sperrt
sofort alle verbundenen Programme; Ausschalten macht die Schnittstelle unsichtbar. Jeder Zugriff steht in ⚙ Einstellungen › System › „Protokoll“.
Zu viele falsche Schlüssel sperren die Adresse für eine Minute. Die Rolle „vorbereiten“ erlaubt der KI das Anlegen (siehe unten), nie aber Zugänge, Netzwerk, Updates, Projekte öffnen oder Lampen patchen.

**Vorbereiten lassen (Rolle „vorbereiten“):** Die KI legt Szenen (Werte je Gruppe), Lieder (Basis + Teile, genau wie in
Einrichten › Lieder), RGB-Muster und Bewegungen, Abläufe, Gottesdienst-Pläne (wie der Planer), Gruppen und Paletten an. Das gilt
sofort – abgesichert so:
- Vor der **ersten Änderung** einer KI-Sitzung sichert LightDeck das Projekt (☰ › Projekte › Sicherungen, „🤖 vor KI-Änderung“).
- Alles Angelegte trägt ein **🤖** (in Listen und Auswahlfeldern). Im Szenen- bzw. Lied-Editor **„✓ übernehmen“** entfernt es;
  ändert ein Mensch die Szene, verschwindet es ebenfalls.
- Bei jeder KI-Änderung erscheint oben ein Hinweis. In ⚙ Einstellungen › Zugang › **Änderungen durch die KI** steht jede Änderung
  (neueste zuerst) mit **↺ rückgängig**; **⟲ Sitzung zurücknehmen** lädt das Projekt aus der Sicherung (nach Rückfrage – auch
  spätere Änderungen von Menschen gehen dabei verloren). Rückgängig löscht nie, was ein Mensch übernommen oder geändert hat.
- **Vorhandenes bleibt geschützt:** Die KI ändert, benennt um, verschiebt oder löscht nur, was eine KI angelegt hat (🤖). Bei deinen
  Szenen und Liedern legt sie eine Kopie „… (KI)“ an und ändert diese. Der Schalter **„KI darf auch vorhandene (von Menschen
  angelegte) Szenen und Lieder ändern“** (Standard aus) erlaubt es direkt – höchstens 20 Dinge je Sitzung. Löschen darf sie
  Vorhandenes nie. Eine „Zusage“ der KI selbst zählt dabei nicht.
- **↺ rückgängig** setzt nichts zurück, was danach (von dir oder einer späteren KI-Änderung) geändert wurde – im Protokoll steht
  dann „Wurde danach geändert – nicht zurückgesetzt“. Ist die Sicherung einer Sitzung inzwischen gelöscht, geht nur noch das
  einzelne Zurücknehmen.

**Ansehen:** Die KI kann sich das Licht ansehen, ohne etwas einzuschalten: ein **Bild vom Raum von oben** (zeichnet LightDeck selbst,
für die aktuelle Ausgabe oder eine Szene bzw. einen Lied-Teil), eine **Beschreibung in Worten** (vorne/hinten, links/rechts, je
Gruppe) und – wenn LightDeck gerade in einem Browser offen ist – ein **3D-Bild** wie in der Ansicht Raum (das Gerät zeichnet es
unsichtbar, die Anzeige ändert sich nicht; ein PC antwortet vor Handy und Tablet). Mit dem Schalter **„KI darf zum Ansehen Licht
einschalten“** (Standard aus) darf sie eine Szene kurz auf den **echten Lampen** zeigen: oben erscheint auf allen Geräten
„🤖 KI zeigt gerade: …“ mit **■ Stopp**; nach höchstens 5 Minuten geht es von selbst aus, und nie, während ein Gottesdienst-Ablauf
oder ein Lied läuft.

## In 5 Minuten zum Licht: Assistent und Stimmungs-Pakete

### 🪄 Einrichtungs-Assistent „In 5 Minuten zum Licht“

Für neue Projekte: **☰ › Projekte › 🪄 Neues Projekt mit Assistent …**, **☰ › Erste Schritte** oder der Knopf auf einem leeren Projekt
(Bedienen, Einrichten › Geräte). Sechs Schritte, oben siehst du, wo du bist; **◀ Zurück** geht jederzeit.

1. **Raum:** einen Raum wählen, der deinem ähnelt (Schnellwahl oder **Raum wählen …** mit Reglern für die Maße) – oder ohne Raum.
2. **Lampen:** nach Hersteller oder Modell suchen (Reiter **DMX** oder **🏠 Smart Home**), Anzahl, Modus und **Wo hängen sie?**
   (vorne, hinten/über der Bühne, an den Wänden, am Boden). **📷 Foto vom Typenschild** zeigt das Foto neben der Suche, damit du Hersteller
   und Modell abschreiben kannst – das Foto bleibt auf dem Gerät. **🤷 Weiß ich nicht** bietet RGB-PAR, RGBW-PAR, Dimmer und Moving Head
   mit Hinweis, welchen Modus du an der Lampe einstellst.
3. **Anschluss:** USB-DMX-Adapter (ein eingesteckter Adapter ist schon gewählt), Art-Net, sACN, Smart Home (**Hue koppeln …** springt
   zur Smart-Home-Seite, **🪄 Zurück zum Assistenten** unten rechts führt zurück) oder „Später einrichten“.
4. **Adressen:** fortlaufend und ohne Überschneidung, als Liste mit der Adresse, die du an jeder Lampe einstellst (**🖨 drucken**).
5. **Gruppen & Stimmungen:** Gruppen nach Lampentyp und Platz, dazu ein Stimmungs-Paket (siehe unten) mit Vorschau. Zum Bedienen gibt
   es das Layout „Automatisch“. **✓ Übernehmen** legt alles an – vorher ändert sich nichts. Ist das Projekt nicht leer, wird es nach
   Rückfrage ersetzt (nur Admins).
6. **Test:** **💡** lässt eine Lampe blinken – leuchtet die richtige, **✓**, sonst **✗** (dann Adresse und Modus an der Lampe prüfen).
   **🔎 Alle nacheinander blinken** und **✓ Bereit für die Veranstaltung?** prüfen den Rest. Das Projekt ist danach **noch nicht
   gespeichert**: mit Namen **💾 Speichern** – oder **↶ Verwerfen**, dann ist das Projekt wieder leer.

### ✨ Stimmungs-Pakete nach Anlass

**Einrichten › Szenen › ✨ Stimmungs-Paket …** (auch auf leeren Seiten und im Assistenten). Anlass wählen – **Gottesdienst, Konzert,
Theater, Vortrag, Party, Hochzeit** – und eine Farbpalette. Ein Tipp legt für die **vorhandenen** Lampen und Gruppen an:

- **Szenen** (z. B. Grundlicht, Predigt, Gebet, Lobpreis, Segen), passend zum Platz der Lampe: **Frontlicht** (vor der Bühne, für
  Gesichter warmweiß), **Gegenlicht** (über/auf der Bühne, in Farbe), **Wand** (Fluter an den Seitenwänden). Lampen ohne Farbmischung
  (Dimmer, Halogen, Farbtemperatur) bekommen Weiß bzw. bleiben bei Farbe dunkel, UV nur in „Schwarzlicht“, Moving Heads zielen auf die
  Bühnenmitte.
- einen **Ablauf** mit Notizen (z. B. von „Vorspiel / Einzug“ bis „Nachspiel / Auszug“, wartet auf „Weiter“), bei Konzert und Party
  einen **Farbwechsel** in Schleife, beim Theater ein **Gewitter**.
- **Effekte:** Sequenzen (Lauflicht, Welle, Regenbogen), ein RGB-Muster auf einer Gruppe mit Farb-Lampen und Bewegungen für Moving Heads.

Vorher siehst du alles mit Namen und Farbfeld und kannst einzelne Teile abhaken. **↶ Rückgängig** (gleich danach oder später über
„Zuletzt angelegt … ↶ Zurücknehmen“) löscht genau die angelegten Teile wieder.

## Vor der Veranstaltung: Bereit-Check, Lampe finden, Begriffe

### ✓ Bereit für die Veranstaltung? (Gesundheits-Check)

Ein Knopf prüft alles, was vor einem Gottesdienst oder Konzert schiefgehen kann: **🧰 Werkzeuge › ✓ Bereit für die Veranstaltung?**,
**☰ › Hilfe** oder ganz oben auf **Einrichten › ⌂ Übersicht** (dort steht auch, wann zuletzt geprüft wurde).

- **Geprüft wird:** Verbindung zum Pult (Antwortzeit, Abbrüche), ob jedes benutzte Universe einen Ausgang hat und der Ausgang nicht
  pausiert oder abgedunkelt ist, ob es einen echten DMX-Adapter oder Netzwerk-Ausgang gibt, Blackout und Master, Adressen
  (Überschneidungen, Kanäle über 512), Lampen ohne Gerätetyp, ob das Projekt einen Namen hat und gespeichert ist, automatisches
  Speichern, Alter der letzten Sicherung (Admin), Smart Home und HTTPS-Zertifikat (wenn eingerichtet), Toneingang (wenn „Licht nach
  Musik“ an ist), Akku und „Bildschirm wach halten“ dieses Geräts und ob die Uhr von Pult und Gerät übereinstimmt.
- **Ergebnis:** „Alles bereit ✓“ oder eine Liste nach **Fehler**, **Warnung** und **Hinweis** mit kurzer Erklärung. **Beheben ↗**
  springt direkt an die Stelle (z. B. Einrichten › DMX & Eingänge oder die Lampe in der Geräte-Liste) – das dürfen Techniker und
  Admins; alle anderen sehen das Ergebnis und geben Bescheid. Unter „✓ … Prüfungen in Ordnung“ steht, was passt.
- **💡 Licht-Test:** alle Lampen blinken nacheinander kurz, der Name steht groß unten – so siehst du, ob alle leuchten.
- Freien Speicher auf dem Pult zeigt der Check (noch) nicht.

### 🔎 Lampe finden

**Einrichten › Geräte › 🔎 Lampe finden** oder **Raum › 🔎 Lampe finden …** – zwei Wege:

- **Welche Lampe ist das?** Alle Lampen blinken nacheinander, der Name steht groß unten. Wenn die gesuchte Lampe an der Decke blinkt,
  **✓ Diese!** tippen – sie wird in der Geräte-Liste markiert (bzw. im Raum gewählt). ◀ ▶ blättern, ⏸ hält an.
- **Wo hängt sie?** Eine Lampe blinkt; im **Grundriss** die Stelle antippen, an der sie hängt. Der Platz wird gespeichert, die nächste
  blinkt. **Überspringen**, **◀** zurück und **↶ Rückgängig** gehen jederzeit, zwei Finger verschieben und zoomen den Grundriss.
  So entsteht der Raum nebenbei. Mit „nur Lampen ohne Platz im Raum“ kommen nur die, die noch nicht platziert sind.
- Lampen im Vorrat blinken nicht mit. Die Höhe bleibt, wie sie ist – im Raum lässt sie sich danach einstellen.

### 📖 Begriffe und Erklär-Modus

Fachwörter wie **Universe**, **DMX-Adresse**, **Modus**, **Kanal**, **Gerätetyp**, **Szene**, **Ablauf (Chaser)**, **Sequenz**,
**Kollektion**, **RGB-Muster**, **Bewegung (EFX)**, **Show**, **Übersteuerung**, **Blackout**, **Vorrang (HTP/LTP)**, **Überblenden**,
**Palette**, **Gruppe**, **Kanalgruppe**, **Layout**, **Art-Net**, **sACN** und **Rückmeldung** sind in einfachen Worten erklärt:

- **Hilfe › 📖 Begriffe** zeigt die ganze Liste (mit Suche); die Suche **Strg+K** findet Begriffe ebenfalls.
- Kleine **ⓘ** stehen neben den Begriffen in Spaltenköpfen und Überschriften (z. B. Einrichten › Geräte: Universe, Adresse, Kanäle) und
  in der Zeile oben neben der Einrichten-Seite (Szenen → „Szene“ …). Antippen zeigt die Erklärung, „📖 Alle Begriffe“ öffnet die Liste.
- **⚙ Einstellungen › Dieses Gerät › Erklärungen zeigen** schaltet die ⓘ aus und ein. Vorgabe ist **an** – LightDeck ist für Leute
  ohne Licht-Vorwissen gemacht; wer die Wörter kennt, schaltet sie einmal aus. Im Kiosk gibt es keine ⓘ.

## Im Ernstfall: Bediener-Modus, Probe, Spickzettel, Redner-Fernbedienung

### 🙋 Bediener-Modus „Nur das Nötigste“

Für Ehrenamtliche, die nur bedienen sollen: **⚙ Einstellungen › Projekt › 🙋 Bediener-Modus** (ab Techniker). **Bediener-Modus an**
und darunter abhaken, was erscheinen soll – Stimmungen (Szenen), Abläufe und Effekte.

- Wer mit der **Bediener-PIN** oder einem Bediener-Konto angemeldet ist (oder ohne Anmeldung „bedienen“ darf), sieht dann nur noch
  **große Kacheln** der Freigaben, je freigegebenem Ablauf **Jetzt / Als Nächstes** mit **◀ Zurück** und **Weiter ▶**, unten
  **Blackout**, **■ Alles aus** (gedrückt halten) und **🆘 Notfall**, oben die Verbindung und das Ergebnis von **✓ Bereit?**.
  Einrichten gibt es dort nicht.
- Auch das Pult selbst lässt Bedienern dann nur die Freigaben zu (dazu Blackout, Alles aus, Notfall-Looks) – nichts anderes, auch nicht
  über andere Programme. Die klassische QLC+-Oberfläche ist für Bediener dann gesperrt.
- Ein Gerät lässt sich fest auf diese Ansicht stellen: **⚙ › Dieses Gerät › 🙋 Bediener-Modus auf diesem Gerät** (z. B. das Tablet am
  Altar). **✕ Bediener-Modus verlassen** geht nur mit Techniker- oder Admin-Rechten.

### 🎭 Probe und 🗒 Spickzettel

- **Ablauf › 🎭 Probe:** den Ablauf vorher blind durchgehen. **Start ▶ / Weiter ▶ / ◀ / ■** schalten nur auf diesem Gerät, das Licht im
  Raum ändert sich **nicht**. Das Raumbild und die kleine Vorschau unter „Jetzt“ zeigen, wie der Schritt aussieht, die Notizen stehen
  groß, oben steht „Blind – Probe: Schritt …“. Noch einmal **🎭 Probe** (oder ein anderer Bereich) beendet die Probe.
- **Ablauf › 🗒 Spickzettel** (oder **☰ › 🖨 Drucken › 🗒 Spickzettel**): „wann was drücken“ zum Ausdrucken – je Schritt Nummer,
  Hinweis (Notiz, Lied mit Teilen), was zu drücken ist (**Start ▶**, **Weiter ▶** oder „läuft von selbst“) und die Zeiten. Hoch- oder
  Querformat, **Schrift groß** für schlechtes Licht am Pult.

### 📣 Redner-Fernbedienung

Ein eigener Link mit PIN für Redner, Pastor oder Moderation: nur **Weiter** und **Zurück** in **einem** Ablauf. Einrichten (ab
Techniker): **Ablauf › ⋯ › 📣 Redner-Fernbedienung** oder **⚙ › Verbindung & Geräte**. Name, Ablauf, PIN (leer = zufällig, 4 Ziffern;
eigene 4–6 Ziffern) und **Gültig** (z. B. 12 Stunden) wählen, **＋ Anlegen**.

- Danach stehen **QR-Code, Link und PIN** da – **nur jetzt**. Mit dem Handy scannen (gleiches WLAN wie das Pult), PIN eingeben.
  Die Seite zeigt groß **Jetzt** und **Als Nächstes** mit Notizen, **◀ Zurück** und **Weiter ▶** und ob die Verbindung steht.
  Der Bildschirm bleibt an (abschaltbar), Präsentations-Klicker (Bild ↑/↓) gehen auch. Funktioniert über HTTP und HTTPS.
- Der Link kann **nichts anderes** – keine anderen Abläufe, keine Szenen, kein Einrichten. Falsche PINs werden gebremst (nach 5
  Versuchen in einer Minute gesperrt, nach 100 falschen PINs ganz – dann **⟳ Neu erzeugen**), alles steht im Admin-Protokoll.
- **⟳ Neu erzeugen** gibt einen neuen Link und eine neue PIN – der alte Link und verbundene Handys gelten sofort nicht mehr.
  **Löschen** beendet die Fernbedienung. Nach Ablauf der Gültigkeit geht der Link nicht mehr.

## Weitergeben und nachvollziehen: Vorlagen, Verlauf, alter Stand

### 📤 Projekt als Vorlage weitergeben

**📁 Projekte › 📤 Als Vorlage exportieren** (ab Techniker): Titel, Beschreibung und – wenn gewünscht – Gemeinde oder Autor eintragen.
Das Raumbild kommt als Vorschau mit (abschaltbar).

- **⬇ Vorlage herunterladen** speichert eine Datei **.ldctemplate**. Sie enthält Szenen, Abläufe, Effekte, Paletten, Gruppen, Lieder,
  Layouts, Pläne, den Raum und die benutzten Gerätetypen (eigene Gerätetypen samt Definition).
- **Nicht** enthalten ist alles, was nur zu diesem Pult gehört: Ausgänge und Anschlüsse, Smart Home, Redner-Fernbedienungen,
  Bediener-Freigaben, Zugänge, PINs und Schlüssel, Sicherungen, Versionen, HTTPS – dazu keine Skripte und kein Audio/Video.
- **🔗 Als Link teilen (QR-Code):** Ein anderes Gerät im selben Netz scannt den Code und lädt die Vorlage herunter. Der Link gilt
  30 Minuten, **Link beenden** schaltet ihn sofort ab.

### 📥 Vorlage verwenden

**📁 Projekte › 📥 Vorlage verwenden**: Datei wählen oder hineinziehen. Danach siehst du Titel, Beschreibung, Vorschau und die
Gerätetypen der Vorlage und wählst **Ins laufende Projekt übernehmen** oder **Als neues Projekt beginnen** (nur Admin).

- **Lampen zuordnen:** Für jede Lampe der Vorlage wählst du eine **eigene Lampe**, **＋ neu anlegen** (Typ der Vorlage, nächste
  freie Adresse) oder **✕ weglassen**. LightDeck schlägt vor: gleicher Typ (✓) zuerst, sonst eine ähnliche Lampe (≈) – darunter steht,
  was passiert, z. B. „Farbe wird umgerechnet · fehlt: Pan, Tilt“.
- Bei **anderem Typ** werden Szenen nach der Bedeutung der Kanäle umgerechnet (Rot → Rot, Dimmer → Dimmer, Pan → Pan); fehlt eine
  Farbart, wird die Farbe umgerechnet (RGB, CMY, Weiß, Farbrad). Weggelassene Lampen fallen aus Szenen und Gruppen.
- Vor dem Übernehmen kommt eine **Zusammenfassung**. Danach nimmt **↶ Übernahme zurücknehmen** alles in einem Schritt zurück.

### 🕘 Verlauf: wer hat wann was geändert

**☰ › 🕘 Verlauf** oder **📁 Projekte › 🕘 Verlauf** (ab Techniker) zeigt die Änderungen am geöffneten Projekt – von allen Geräten:
z. B. „Szene „Advent“ geändert“, „3 Lampen dupliziert“, „Lied „Stille Nacht“ angelegt“, mit Zeit, Konto, Rolle und Gerät (iPad,
Android-Handy, Windows-PC …; Änderungen der KI als „KI“).

- Filter nach **Bereich**, **Gerät** und **Zeitraum**, dazu die Suche. Mehrere gleiche Änderungen kurz hintereinander (Regler ziehen)
  stehen als ein Eintrag mit „×3“.
- Bedienen (Starten, Regler, Ablauf weiter) steht nicht im Verlauf. Gespeichert werden nur Bereich, Aktion und Name – nie PINs,
  Passwörter oder Schlüssel. Das Pult hebt höchstens 3 000 Einträge und 180 Tage auf.

### ↶ Auf Stand von … zurück

Unten im Verlauf stehen die gespeicherten Stände des Projekts (von Hand und Autospeichern). **Unterschiede** zeigt, was beim
Zurücksetzen zurückkommt, wegfällt oder anders ist (Funktionen, Lampen, Lieder). **↶ Zurück auf diesen Stand** (nur Admin, mit
Rückfrage) speichert zuerst den jetzigen Stand als Version – so lässt sich auch das Zurücksetzen wieder rückgängig machen.

## Häufige Fragen

### Die Lampe leuchtet nicht, obwohl die Szene an ist

Im Bereich **Live** die Lampe antippen: Dort steht, was auf sie wirkt. Häufige Gründe: **Blackout** an, **Master** unten, eine Gruppen-Farbe
mit 0 % hat Vorrang (◐ › Freigeben), die Lampe hat einen **Dimmer-Kanal**, den die Szene nicht setzt (Fader „Helligkeit (Dimmer)“ nehmen oder
den Dimmer in der Szene aufziehen), oder der **Ausgang** fehlt (⚠ oben in der Kopfzeile, Einrichten › DMX & Eingänge).

### Eine Lampe macht etwas anderes als im Raumbild

Meist stimmt die **DMX-Adresse** oder der **Modus** nicht mit der Einstellung an der Lampe überein. Einrichten › Geräte: 💡 lässt die Lampe blinken,
der DMX-Plan zeigt, wie die Adresse an der Lampe eingestellt wird.

### Ich habe eine Lampe als „Generic“ angelegt und kenne jetzt das Modell

Einrichten › Geräte › **⇄** in der Zeile – die Szenen werden umgerechnet, siehe „Gerät ersetzen“.

### Etwas wurde aus Versehen geändert

☰ › **Rückgängig** (für Szenen, Geräte, Gruppen …), im Layout-Editor ↶. Ältere Stände: ☰ › Projekte (Versionen) oder die automatische Sicherung.

### Vollbild geht auf dem iPad/iPhone nicht

Apple erlaubt Webseiten kein Vollbild. Stattdessen: Teilen-Knopf ⬆︎ › **„Zum Home-Bildschirm“** – dann startet LightDeck über das neue Symbol
wie eine App ohne Adressleiste (der ⛶-Knopf erklärt das auch). Auf Android und am PC geht ⛶ direkt.

### Das Mikrofon geht nicht

Siehe „Sprache und Diktieren“: braucht https und meist Internet. Die Diktierfunktion der Handy-Tastatur geht immer.

### Der Ablauf geht nicht weiter

Steht oben „⏸ Angehalten“? Dann ▶ (Fortsetzen) oder „Weiter“ tippen. Schritte mit „bis Weiter“ warten auf „Weiter“, nur Schritte mit
Haltezeit laufen von selbst weiter (Countdown).

### Ein Wert aus der klassischen QLC+-Oberfläche bleibt hängen

Live › Übersteuert › „Mischpult der QLC+-Oberfläche (Simple Desk)“ freigeben, oder „Alles freigeben“.

## Verbindung

Der **Status-Punkt** oben links: **grün** = alles gut · **gelb** = langsam oder holprig (Antwortzeit hoch, eben ein Aussetzer, oder
das Gerät selbst stockt) · **rot** = keine Verbindung · **blau pulsierend** = lädt oder speichert. **Antippen** öffnet ein Feld mit
Antwortzeit (ms), App-Reaktion, „verbunden seit“, letztem Aussetzer mit Grund, Zählern und **⟳ Neu verbinden**. Dort lässt sich je Gerät
**„Ping neben dem Punkt anzeigen“** einschalten (dann steht z. B. „42 ms“ daneben).

Ohne Verbindung blinkt der Punkt rot, solange LightDeck neu verbindet, und daneben steht z. B. „Verbindung weg – verbinde neu … · Stand vor 40 s“.

- Ohne Verbindung sind Kacheln, Fader und Knöpfe **grau und gesperrt** – angezeigt wird der zuletzt bekannte Stand, das Licht kann inzwischen anders sein.
  Befehle werden **nicht** aufgehoben und später nachgeschickt (ein verspäteter Lichtbefehl wäre gefährlicher als keiner).
- LightDeck verbindet sich von selbst neu – sofort, wenn das Handy entsperrt wird, der Tab wieder vorn ist oder das WLAN zurückkommt,
  sonst in wachsenden Abständen (bis 10 s). Danach wird alles neu geladen und kurz „Wieder verbunden“ gezeigt.
- Dauert es länger, erscheint eine Tafel mit **„Neu verbinden“** und **„Seite neu laden“**. Hinter einer Anmeldeseite (z. B. Authelia)
  hilft nach langer Pause meist „Seite neu laden“.
- Wurde LightDeck inzwischen neu gestartet, erscheint ein Hinweis; ist die Anmeldung abgelaufen, öffnet sich die Anmeldung.
- Eine tote Verbindung (Handy im Funkloch) wird nach etwa 10 Sekunden erkannt.

## Wenn etwas nicht geht

- Am Pi (per ssh): `lightdeck status`, `lightdeck protokoll`, `lightdeck neustart` – alle Befehle: `lightdeck hilfe`
  (siehe [Anleitung Raspberry Pi](RASPBERRY-PI.md), Abschnitt 5)
- Port belegt? Läuft noch ein anderes QLC+ (`pgrep -a qlcplus`)?
- Anmeldung gesperrt nach mehreren Fehlversuchen: kurz warten (die Sperre wächst bis 15 Minuten).

## Ausgang zu den Lampen einstellen

Einrichten → **DMX & Eingänge**: je Universe einen Ausgang wählen, z. B. den USB-DMX-Adapter oder Art-Net. Das dürfen nur Admins.

## Eine Show aus dem DMX Simulator übernehmen

Im DMX Simulator „Show speichern“ (Datei `dmx-show.json`). In LightDeck Console als Admin: ☰ → **Projekte …** → **Show aus dem DMX Simulator importieren …**.
Lampen, Szenen, Lauflichter, Raum und Layouts werden übernommen. Eigene Lampentypen aus dem Simulator werden als Gerätedefinitionen angelegt.

## Die bekannte QLC+-Oberfläche

Sie bleibt erreichbar unter `http://<IP-des-Pi>:9999/` (☰ → Klassische QLC+-Oberfläche). Oben in deren Leiste führt der Knopf **„LightDeck Console“** zurück zur App. Der Browser fragt dort nach Benutzer und Passwort.

## Installieren auf dem Raspberry Pi (64 Bit) oder Linux-PC

Schritt für Schritt, mit Speicherkarte, Touch-Display und VNC: **[Anleitung Raspberry Pi](RASPBERRY-PI.md)**.
Zum Vorführen auf einem Server mit Docker/Portainer: **[Anleitung Server](SERVER.md)**.

**Aktualisieren:** ⚙ Einstellungen › System › Update zeigt, ob es eine neue Fassung gibt (roter Punkt am Menü). Auf dem Raspberry Pi und dem Server
reicht ein Tipp auf „Jetzt aktualisieren“, unter Windows gibt es dort den neuen Installer.

Kurzfassung: Raspberry Pi OS (64-bit) installieren, dann am Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Das lädt die fertigen Pakete (es wird nichts kompiliert), richtet den Dienst ein und zeigt das erste Passwort.
Aktualisieren später mit `lightdeck update` (alle Befehle: `lightdeck hilfe`). Ein vorhandenes QLC+ 5 wird ersetzt, QLC+ 4 bleibt unberührt.

## Installieren unter Windows (64 Bit)

1. Installer herunterladen: **[LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)** (immer die neueste getestete Fassung, ohne Anmeldung).
2. Installer starten. Er braucht keine Administratorrechte und installiert nach `%LOCALAPPDATA%\Programs\LightDeck Console`.
   Windows SmartScreen warnt evtl., weil der Installer nicht signiert ist: „Weitere Informationen“ → „Trotzdem ausführen“.
3. Starten über das Startmenü:
   - **LightDeck Console**: läuft im Hintergrund (ohne Fenster) und öffnet den Browser.
   - **LightDeck Console mit QLC+-Fenster**: zusätzlich die bekannte QLC+-Oberfläche.
   - **LightDeck Console beenden**.
   Wahlweise startet der Installer es auch beim Anmelden (Haken „Beim Anmelden automatisch starten“).
4. Beim ersten Start fragt die Windows-Firewall: **Zugriff zulassen** (privates Netzwerk), sonst erreichen Handys und Tablets den PC nicht.
5. Ein Passwort gibt es zunächst nicht, jeder darf alles (Schützen: siehe „Rollen, PINs und Gastzugang“). Projekte und Einstellungen liegen in `%USERPROFILE%\.qlcplus`
   und bleiben beim Deinstallieren erhalten.
6. USB-DMX-Adapter (z. B. Enttec, Eurolite USB-DMX512 Pro) brauchen unter Windows meist den FTDI-Treiber vom Hersteller.
