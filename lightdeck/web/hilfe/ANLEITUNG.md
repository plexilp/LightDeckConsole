# LightDeck Console – Anleitung

LightDeck Console ist eine Lichtsteuerung für den Browser. Sie läuft auf einem kleinen Rechner (z. B. Raspberry Pi) ohne Bildschirm.
Bedient wird sie vom Handy, Tablet oder PC im selben WLAN. LightDeck Console ist ein **Fork von QLC+** (Q Light Controller Plus).
Die Lichttechnik dahinter ist QLC+, darauf kommt eine neue, einfache Oberfläche.

> Stand: Entwicklungsversion. Was noch fehlt, steht in `lightdeck/KONZEPT.md`, Abschnitt 10.1.

## 1. Installieren auf dem Raspberry Pi (64 Bit) oder Linux-PC

Schritt für Schritt, mit Speicherkarte, Touch-Display und VNC: **[Anleitung Raspberry Pi](RASPBERRY-PI.md)**.
Zum Vorführen auf einem Server mit Docker/Portainer: **[Anleitung Server](SERVER.md)**.

**Aktualisieren:** ☰ › Update zeigt, ob es eine neue Fassung gibt (roter Punkt am Menü). Auf dem Raspberry Pi und dem Server
reicht ein Tipp auf „Jetzt aktualisieren“, unter Windows gibt es dort den neuen Installer.

Kurzfassung: Raspberry Pi OS (64-bit) installieren, dann am Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Das lädt die fertigen Pakete (es wird nichts kompiliert), richtet den Dienst ein und zeigt das erste Passwort.
Aktualisieren später mit `lightdeck-update`. Ein vorhandenes QLC+ 5 wird ersetzt, QLC+ 4 bleibt unberührt.

## 1b. Installieren unter Windows (64 Bit)

1. Installer herunterladen: **[LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)** (immer die neueste getestete Fassung, ohne Anmeldung).
2. Installer starten. Er braucht keine Administratorrechte und installiert nach `%LOCALAPPDATA%\Programs\LightDeck Console`.
   Windows SmartScreen warnt evtl., weil der Installer nicht signiert ist: „Weitere Informationen“ → „Trotzdem ausführen“.
3. Starten über das Startmenü:
   - **LightDeck Console**: läuft im Hintergrund (ohne Fenster) und öffnet den Browser.
   - **LightDeck Console mit QLC+-Fenster**: zusätzlich die bekannte QLC+-Oberfläche.
   - **LightDeck Console beenden**.
   Wahlweise startet der Installer es auch beim Anmelden (Haken „Beim Anmelden automatisch starten“).
4. Beim ersten Start fragt die Windows-Firewall: **Zugriff zulassen** (privates Netzwerk), sonst erreichen Handys und Tablets den PC nicht.
5. Ein Passwort gibt es zunächst nicht, jeder darf alles (Schützen: siehe Abschnitt 7). Projekte und Einstellungen liegen in `%USERPROFILE%\.qlcplus`
   und bleiben beim Deinstallieren erhalten.
6. USB-DMX-Adapter (z. B. Enttec, Eurolite USB-DMX512 Pro) brauchen unter Windows meist den FTDI-Treiber vom Hersteller.

## 2. Im Browser öffnen

- `http://<IP-des-Pi>:9999/app/` – die LightDeck-Oberfläche. Die IP zeigt z. B. der Router oder am Pi `hostname -I`.
- Meist geht auch der Name: `http://<name-des-Pi>.local:9999/app/` (z. B. `raspberrypi.local`). Das Paket meldet LightDeck Console dazu per mDNS (Avahi) im Netz an; manche ältere Android-Handys kennen `.local` nicht – dann die IP oder den QR-Code nehmen.
- Sprachbefehle per Mikrofon brauchen HTTPS – siehe [HTTPS.md](HTTPS.md) (Caddy davor, ca. 5 Minuten).
- Nach der Installation ist LightDeck **offen**: Jeder im WLAN darf alles, ganz ohne Passwort.
- Schützen: ☰ › „Zugang & PINs“ › **„Zugang schützen“**, ein Admin-Passwort festlegen. Danach dürfen andere ohne Anmeldung nur zusehen
  (einstellbar bis „bedienen“), Admins melden sich oben rechts an. PINs für Bediener und Techniker gibt es zusätzlich.

**Auf dem Handy öffnen:** ☰ › „📱 Auf Handy/Tablet öffnen (QR-Code)“ zeigt einen QR-Code. Mit der Handy-Kamera scannen – das Handy muss im selben WLAN sein. Für Tablets am Pult gibt es unter ☰ › „Kiosk-Link für dieses Layout“ einen QR-Code, der nur das gewählte Layout zeigt.

**Assistenten** (☰ › „🪄 Assistenten“, alles optional, erst Vorschau): fertiges **Layout**, **Farbstimmungen** als Szenen (warm/kalt, Kirchenjahr, Komplementärfarben, Verlauf links→rechts, je Gruppe bunt), **Bewegungs-Effekte** für Moving Heads (Kreis, Acht, Welle, Fächer, Ballyhoo) und **Ablauf-Vorlagen** (Gottesdienst, Andacht, Konzert, Taufe – Stimmungen passend vorbelegt, jeder Schritt wartet auf „Weiter“).

**Neu hier?** ☰ › „✓ Erste Schritte“ führt Schritt für Schritt durch das Einrichten (Ausgang, Lampen, Gruppen, Raum, Szenen, Speichern, PIN) und zeigt, was schon erledigt ist.

**Zum Ausprobieren:** ☰ › „🎁 Beispielprojekt laden“ (als Admin) – „Unsere Kirche“, „Kirche mit Moving Heads“ oder „Bühne“ mit fertigen Lampen, Szenen und Lauflichtern. Ersetzt das laufende Projekt.

## 3. Die Bereiche

| Bereich | Wofür | Wer |
|---|---|---|
| **Bedienen** | Kacheln für Szenen und Lauflichter, Master, Blackout, Alles aus, Fader, Sprach-/Textbefehle („Gottesdienst an“, „Master 50 Prozent“, „Altar blau“, „Orgel Scheinwerfer 80 Prozent“, „Links freigeben“ – Namen müssen nicht genau stimmen: Bindestriche, zusammengesprochene Wörter und kleine Hörfehler gehen). **◐ Gruppen**: Gruppe antippen, Farbe und Helligkeit direkt – hat Vorrang vor Szenen, bis „Freigeben“. Eigene **Layouts** mit Seiten (✎ Bearbeiten): Buttons, Fader, Überschriften und unter „+ Weitere …“ **Solo-Gruppe** (immer nur eine Szene an; mit **Übergang** in Sekunden blendet die neue Szene ein, während die alte ausblendet), **XY-Feld** (Moving Heads ausrichten), **RGB-Muster** (Muster, Farbe, Helligkeit live), **Ablauf** (Weiter/Zurück im Pult; optional „Schritte anzeigen“: Liste im Element durchscrollen, Antippen springt zum Schritt), **Uhr** (Uhrzeit, Stoppuhr, Countdown), **Blackout/Alles aus**, **Master/Submaster**, **Licht nach Musik** und **Tempo** (im Takt tippen oder BPM einstellen – verknüpfte Abläufe, RGB-Muster und Bewegungen laufen mit). Im Bearbeiten-Modus Elemente **ziehen** zum Anordnen (am Rand scrollt die Seite mit; am Handy erst kurz halten, dann ziehen) oder im Menü **„⤵ Verschieben nach …“** direkt unter eine Überschrift, ganz nach oben oder unten setzen; **Rechtsklick/lange drücken** öffnet ein Menü (bearbeiten, Taste zuweisen, **🎛 Taste oder MIDI anlernen** – einfach die Taste am Controller oder auf der Tastatur drücken –, Szene in Einrichten öffnen …). **↶ ↷** in der Bearbeiten-Leiste (oder Strg+Z / Strg+Y) machen Änderungen am Layout rückgängig. Im Ablauf-Element läuft bei fester Haltezeit ein **Countdown** mit ⏸ Pause; mit „Schritte anzeigen“ springt ⏭ über den nächsten Schritt, ✎ ordnet Schritte um, ändert Notizen oder entfernt Schritte. Je Seite einstellbar: **nur eine Szene an**, **Überblenden** (z. B. 2 s) und **frei anordnen** (unter „⋯ Seite & Layout“): dann stehen die Elemente frei an beliebigen Stellen mit Lücken – ziehen setzt sie um, die Ecke ändert die Größe (auch bei Überschriften); am Handy rücken sie in Leserichtung zusammen. Der **🪄 Layout-Assistent** baut ein fertiges Layout (Gottesdienst, Lobpreis/Konzert oder einfach) aus dem, was es im Projekt gibt. Damit Farben leuchten, ein **Fader „Helligkeit (Dimmer) von Lampen/Gruppen“** – er regelt den Dimmer zusätzlich zur Farbe der Szene. | ab Bediener |
| **Ablauf** | Eine Ablaufliste für den Gottesdienst: „Jetzt“ und „Als Nächstes“ groß, Notizen je Schritt, **Weiter**. Funktioniert auch mit einer Präsentations-Fernbedienung (Bild ↓ = weiter). **＋ Sequenz**: Licht einstellen, „＋ Schritt“ speichert es als nächsten Schritt (ohne vorher Szenen anzulegen); „📷 übernehmen“ ersetzt das Licht eines Schritts. Hat ein Schritt eine feste Haltezeit, zeigt ein **Countdown**, wann es weitergeht; **⏸ Pause** hält den Ablauf an. | ab Bediener |
| **Live** | Hinweise (Blackout an? Master unten?), was gerade läuft, was **übersteuert** ist (Schnellzugriff, Mischpult … – mit „Freigeben“), jede Lampe mit Farbe und Helligkeit. **Lampe antippen**: was gerade auf sie wirkt, alle Kanäle, 💡 blinken lassen und **„Nur diese Lampe freigeben“**. Werte aus dem Mischpult der klassischen QLC+-Oberfläche erscheinen als „Mischpult der QLC+-Oberfläche (Simple Desk)“ und lassen sich hier freigeben. | alle |
| **Einrichten** | Geräte (Lampen hinzufügen, Adressen; Lampe nicht in der Bibliothek? „Eigenes Gerät anlegen“ mit der DMX-Tabelle aus der Bedienungsanleitung – nur Admin), **Szenen** bauen (oben eine Vorschau-Leiste mit allen Lampen; „＋ Lampen / Gruppen …“ öffnet eine Liste mit Häkchen – Häkchen setzen oder entfernen und übernehmen; jede hinzugefügte Gruppe ist eine Karte mit Farbe, Helligkeit und ✕ (sie bleibt so, auch wenn kleinere Gruppen dieselben Lampen enthalten), ihre Lampen klappen darin auf; **Farbverlauf** je Gruppe: zwei Farben oder Regenbogen, Richtung nach der Anordnung der Gruppe (links → rechts, rechts → links, oben → unten, unten → oben; gleiche Spalte bzw. Reihe = gleiche Farbe) oder nach DMX-Adresse auf-/absteigend, auch mit weiteren Farbpunkten (＋) und Helligkeits-Verlauf, als **💾 Vorlage** speicherbar, „🌈 Verlauf anwenden“; **👁 Vorschau im Raumbild** zeigt die Szene, wie sie aussehen wird, ohne den Raum zu ändern (im Blind-Modus immer an); **⇄ Vergleichen** stellt zwei Szenen nebeneinander und testet den Übergang; ein Tipp auf einen Farbpunkt öffnet die **große Farbauswahl** mit „Zuletzt benutzt“, „Eigene Farben“ (Paletten) und „＋ In die Palette“; jede Lampe eine Zeile mit Farbpunkt, Helligkeit und ✕, Kanäle und Palette aufklappbar; wirkt gerade etwas anderes auf eine Lampe, steht es darunter, z. B. „⚠ Vorrang: ◐ Altar (Farbe)“), **Abläufe** und **Sequenzen** (Schritte bearbeiten, wiederholen einmal/Schleife/hin und zurück/zufällig, Richtung, testen – bedient wird im Bereich „Ablauf“), **RGB-Muster**, **Bewegungen** (Moving Heads), **Kollektionen**, **Shows** (Zeitleiste: Szenen, Abläufe und Muster auf Spuren zu festen Zeiten, Balken ziehen, abspielen), **Audio & Video** (Musik oder Videos hochladen – werden zu Funktionen für Ablauf, Shows und Knöpfe; abgespielt auf dem Gerät; Tonausgang wählen; **Licht nach Musik**: mit Mikrofon am Gerät starten Bass, Mitten oder Lautstärke Szenen oder regeln ihre Helligkeit), **Skripte** (Abfolgen wie „Szene an, 10 s warten, nächste Szene“ – Befehle per Knopf einfügen; Programme starten ist aus Sicherheitsgründen gesperrt), **Paletten** (gespeicherte Farben, Helligkeiten, Positionen – in Szenen und im Schnellzugriff mit einem Tipp), **Zeitpläne** (z. B. sonntags 09:30 „Einlass“ starten – läuft auf dem Gerät, auch ohne offenen Browser; die Uhr des Pi muss stimmen), Gruppen, **DMX & Eingänge** (wohin das Licht geht; **USB-DMX-Adapter** suchen und Art einstellen, z. B. Enttec Pro oder Open DMX; bei Art-Net/sACN über ⚙ Ziel-IP und Universe; **Tasten & Regler**: MIDI-Controller oder Taster anlernen und auf Szenen, Ablauf „Weiter“, Master oder Blackout legen – wirkt auch ohne offenen Browser), **Mischpult** (alle DMX-Adressen als Regler, zeigt die Ausgabe von QLC+ – welche Lampe reagiert? – gesetzte Werte „Als Szene …“ speichern), **Alle Funktionen** mit Ordnern. Im **DMX-Plan** (unter Geräte) sind alle 512 Kanäle eines Universes ein Raster, jede Lampe ein farbiger Block: Block auf einen Kanal **ziehen** – oder antippen und dann den Kanal antippen – legt die Startadresse fest (grün = frei, rot = Überschneidung). Die ausgewählte Lampe zeigt, wie man die Adresse an der Lampe einstellt (Anzeige d001 bzw. **DIP-Schalter**). „Lückenlos verteilen“ legt alle Lampen eines Universes ohne Lücken hintereinander. In der Gerätetabelle lässt 💡 eine Lampe blinken, damit man sie im Raum findet; ⚙ öffnet die Kanal-Eigenschaften (Überblenden, Vorrang HTP/LTP, Kennlinie). **⇄ Gerät ersetzen**: einer Lampe einen anderen Gerätetyp geben (z. B. „Generic RGBW“ → das richtige Modell). Die Lampe bleibt dieselbe (Name, Gruppen, Platz im Raum, Layouts), Szenen werden umgerechnet (Rot → Rot, Dimmer → Dimmer); vorher zeigt eine Vorschau, was übernommen wird, was wegfällt und ob sich DMX-Adressen überschneiden (mit Vorschlag für eine freie Adresse). Hat nur die neue Lampe einen Dimmer, wird er in Szenen mit Licht geöffnet. ↶ in der Zeile macht das Ersetzen rückgängig. Bei Gruppen legt „Anordnung für RGB-Muster“ fest, wie die Lampen nebeneinander hängen: große Felder mit Name, Kopf und Adresse (gleiche Randfarbe = gleiche Lampe, 💡 lässt sie blinken), Lampen ziehen zum Tauschen, mit ＋/✕ an den Spalten- und Reihennummern leere Spalten/Reihen einfügen oder löschen, ohne den Rest neu anzuordnen. | ab Techniker |
| **Alles aus / Freigeben** | **„Alles aus“ gedrückt halten**, bis der Balken voll ist (Leertaste: sofort): stoppt alle Szenen und Abläufe und gibt alles frei – Gruppen-Farben, Mischpult (auch das Mischpult/Simple Desk der QLC+-Oberfläche) und Helligkeits-Fader. **„Alles freigeben“** (Live › Übersteuert und im ◐-Schnellzugriff) gibt nur frei, Szenen laufen weiter. Im Bereich **Live** steht je Lampe, was gerade auf sie wirkt (Szene, Gruppen-Farbe, Fader). | ab Bediener |
| **Raum** | Raum, Möbel und Lampenpositionen für das Raumbild. **Mehrere wählen**: Strg+Klick, Schalter „☐ Mehrere“ (Handy/Tablet) oder im Grundriss einen Rahmen aufziehen; Werte im Formular gelten dann für alle. **Nur eine Achse**: Umschalter „frei · X · Höhe · Tiefe“. **Anordnen** (ab zwei gewählten): zusammen, Reihe quer/Tiefe, gleiche X/Höhe/Tiefe, mittig, rückgängig. **Möbel** lassen sich auch in der **3D-Ansicht** antippen und auf dem Boden verschieben (Reiter „Möbel & Raum“, dann „3D“; Strg+Klick oder „Mehrere“ für mehrere, Achse X/Tiefe wie im Grundriss). Grundriss zoomen mit Mausrad oder zwei Fingern, verschieben mit einem Finger auf freier Fläche oder der rechten Maustaste, „⤢ Einpassen“ zeigt wieder alles. | ab Techniker |

Blackout, Alles aus und der Master sind in allen Bereichen rechts zu sehen.

## 4. Eine Show aus dem DMX Simulator übernehmen

Im DMX Simulator „Show speichern“ (Datei `dmx-show.json`). In LightDeck Console als Admin: ☰ → **Show aus dem DMX Simulator importieren …**.
Lampen, Szenen, Lauflichter, Raum und Layouts werden übernommen. Eigene Lampentypen aus dem Simulator werden als Gerätedefinitionen angelegt.

## 5. Ausgang zu den Lampen einstellen

Einrichten → **DMX & Eingänge**: je Universe einen Ausgang wählen, z. B. den USB-DMX-Adapter oder Art-Net. Das dürfen nur Admins.

## 5b. Gottesdienst: Planer, Präsentation, blind vorbereiten, Wartung

- **Planer** (Einrichten › Gottesdienst › Planer): Liedliste einfügen (eine Zeile je Lied oder Programmpunkt) oder aus **ChurchTools** holen
  (Adresse und Login-Token einmal als Admin eintragen; der Token bleibt auf dem Gerät). Je Lied eine Stimmung wählen –
  gemerkte Zuordnungen und Szenen, deren Name im Titel steckt, werden vorgeschlagen. **📷** je Zeile speichert das Licht, das gerade an ist, als neue Szene für diesen Punkt. „Ablauf erstellen“ legt einen Ablauf an
  (Notiz = Liedtitel, „Weiter“ wie gewohnt) und merkt sich die Zuordnung „Lied → Stimmung“.
- **Präsentation** (Einrichten › Gottesdienst › Präsentation): „Licht folgt der Präsentation“ einschalten.
  - **OpenLP**: Fernsteuerung in OpenLP einschalten, IP und Port 4316 eintragen.
  - **ProPresenter 7.9+**: unter Einstellungen › Netzwerk „Netzwerk aktivieren“, IP und Port eintragen.
  - **Andere Programme** (SongBeamer, Companion, Skripte): bei jedem Wechsel die angezeigte Adresse aufrufen
    (`/api/v2/present?key=…&song=…&slide=…`). OSC und MIDI gehen über DMX & Eingänge › Tasten & Regler (anlernen).
  - Liedwechsel startet die Stimmung aus „Lied → Stimmung“ (mit Übergang), optional „jede neue Folie: Ablauf weiter“,
    dazu Regeln wie „Folie enthält ‚Segen‘ → Szene starten“. Läuft im Gerät, auch ohne offenen Browser.
- **Blind** (Einrichten › Szenen, Schalter „🙈 Blind“): Änderungen werden nur vorgemerkt, im Raum bleibt alles, wie es ist –
  z. B. während der Predigt. „Übernehmen“ (oder „Alle übernehmen“ für mehrere Szenen) schickt sie an QLC+, „Verwerfen“ wirft sie weg.
- **Wartung**: Einrichten › Geräte › „Wartung – Betriebsstunden“ zählt je Lampe, wie lange sie geleuchtet hat (Zurücksetzen nach Tausch,
  Hinweis ab einer Stundenzahl). ⚠ in der Kopfzeile meldet, wenn ein Universe mit Lampen keinen Ausgang hat oder der DMX-Adapter fehlt
  (z. B. abgesteckt). DMX meldet nichts zurück – ob eine einzelne Lampe „antwortet“, ließe sich nur mit RDM-fähigen Lampen und Adaptern prüfen.

## 6. Speichern und Start-Projekt

☰ → **Projekte …** → Namen eingeben → **Speichern unter**. Danach genügt ☰ → **Projekt speichern**. Die vorige Fassung bleibt jeweils als
Version erhalten (bis zu 20). Mit **als Start-Projekt** wird das Projekt beim Hochfahren automatisch geladen.

**Ausdrucken:** ☰ › „🖨 Drucken / PDF“ öffnet eine Druckansicht mit Patchliste, Gruppen und Abläufen samt Notizen. Im Druckdialog des Browsers lässt sie sich auch „Als PDF speichern“.

**Sicherung:** ☰ › Projekte › „⬇ Sicherung des Geräts“ lädt alle Projekte, das Start-Projekt, eigene Gerätedefinitionen und Einstellungen in eine Datei. Auf einem neuen Pi mit „⬆ Sicherung einspielen“ zurückholen. Passwörter und PINs sind nicht enthalten – die danach neu setzen.

**Automatische Sicherung (Admin):** ☰ › Projekte › „Automatische Sicherung“ legt täglich (oder alle 12/6/1 Stunden) eine Sicherung im Gerät an – nur, wenn sich etwas geändert hat; die letzten 10 bleiben. Dort auch „jetzt sichern“ und eine ältere Sicherung zurückholen.

**Automatisch speichern:** Ein Projekt mit Namen wird bei Änderungen alle 5 Minuten gespeichert (einstellbar unter ☰ › Projekte, auch „aus“). Ist es das Start-Projekt, startet der Pi nach einem Stromausfall mit diesem Stand.

## 7. Rollen, PINs und Gastzugang

- **Gast** (ohne Anmeldung): nur ansehen. Lässt sich abschalten.
- **Bediener**: bedienen (Kacheln, Ablauf, Master, Blackout).
- **Techniker**: zusätzlich einrichten, speichern.
- **Admin**: zusätzlich DMX & Eingänge, Projekte öffnen/ersetzen, Benutzer und PINs.

Für den Alltag gibt es eine **PIN je Rolle** (z. B. für das Tablet am Altar): als Admin ☰ → **Zugang & PINs …**. Dort lässt sich auch
der Gastzugang abschalten. Das eigene Passwort ändert man unter ☰ → **Eigenes Passwort ändern …** (bitte gleich nach der ersten Anmeldung).

**Protokoll und Neustart (Admin):** ☰ › „Protokoll & Neustart“ zeigt, wer wann was geändert hat, dazu Anmeldungen und Fehlversuche. Läuft LightDeck Console als Dienst oder im Docker-Container, lässt es sich dort auch neu starten; die Browser verbinden sich danach von selbst wieder.

**Ohne Passwort:** ☰ › „Zugang & PINs“ › „Ohne Anmeldung darf man …“: nur zusehen (Standard), bedienen, bedienen und einrichten, oder alles. Bei „alles“ braucht niemand ein Passwort – dann kann aber jeder im WLAN alles ändern; nur in einem geschützten Netz verwenden.

**Warnungen:** Startet LightDeck neu (z. B. nach einem Update) oder verliert ein Universe mit Lampen seinen Ausgang (USB-DMX-Adapter abgezogen), erscheint oben ein Hinweis und das Handy vibriert. ☰ › „🔔 Warnungen als Mitteilung“ zeigt sie auch als Mitteilung des Systems, solange die App offen ist (nur über https).

## 8. Die bekannte QLC+-Oberfläche

Sie bleibt erreichbar unter `http://<IP-des-Pi>:9999/` (☰ → Klassische QLC+-Oberfläche). Oben in deren Leiste führt der Knopf **„LightDeck Console“** zurück zur App. Der Browser fragt dort nach Benutzer und Passwort.

## 9. Wenn etwas nicht geht

- Protokoll: `journalctl -u lightdeck-console@pi -f`
- Neustart: `sudo systemctl restart lightdeck-console@pi`
- Port belegt? Läuft noch ein anderes QLC+ (`pgrep -a qlcplus`)?
- Anmeldung gesperrt nach mehreren Fehlversuchen: kurz warten (die Sperre wächst bis 15 Minuten).
