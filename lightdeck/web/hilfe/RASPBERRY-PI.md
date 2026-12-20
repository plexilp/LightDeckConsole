# LightDeck Console auf dem Raspberry Pi

So wird ein Raspberry Pi 4 oder 5 zum Lichtpult. Gebaut wird nichts auf dem Pi: Er lädt fertige, getestete Pakete von GitHub.
Updates kommen mit einem Befehl.

Was am Ende läuft:
- LightDeck Console als Dienst. Er startet mit dem Pi, auch ohne Bildschirm.
- Bedienung im Browser von jedem Handy, Tablet oder PC im selben WLAN: `http://lichtpult.local:9999/app/`.
- Auf Wunsch zeigt das Touch-Display am Pi LightDeck im Vollbild als Lichtpult.
- Auf Wunsch VNC: den Bildschirm des Pi vom PC aus sehen und bedienen.

## 1. Speicherkarte vorbereiten (am PC, ca. 10 Minuten)

1. **Raspberry Pi Imager** installieren: https://www.raspberrypi.com/software/
2. Gerät wählen (Raspberry Pi 4 oder 5), Betriebssystem **„Raspberry Pi OS (64-bit)“**. Mit Display die Fassung **mit Desktop** nehmen,
   ohne Display reicht „Lite“. Speicherkarte wählen.
3. Bei „Einstellungen anpassen“ (Zahnrad bzw. „Bearbeiten“):
   - **Hostname:** `lichtpult`. Dann heißt der Pi im Netz `lichtpult.local`.
   - **Benutzername und Passwort** festlegen, z. B. `licht`.
   - **WLAN** eintragen (SSID und Passwort), Land `DE`.
   - Reiter „Dienste“: **SSH aktivieren** (mit Passwort).
4. Schreiben, Karte in den Pi, einschalten. Der erste Start dauert 2–3 Minuten.

## 2. LightDeck Console installieren (ein Befehl, ca. 5 Minuten)

Am PC ein Terminal öffnen. Unter Windows z. B. „Windows PowerShell“, dann:

```sh
ssh licht@lichtpult.local
```

Beim ersten Mal die Frage mit `yes` beantworten und das Passwort eingeben. Dann auf dem Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Das Skript fragt kurz nach:
- **Vollbild am Display:** Der Bildschirm am Pi zeigt nach dem Start LightDeck (Touch-Display als Lichtpult).
- **Bildschirm abschalten** nach 10 Minuten ohne Bedienung. Antippen weckt ihn.
- **VNC** einschalten.
- **Automatische Updates** jede Nacht um 3:30. Empfehlung: aus, lieber selbst aktualisieren, damit sich vor einem Gottesdienst nichts ändert.

Am Ende zeigt es die Adresse. **Ein Passwort gibt es zunächst nicht:** Jeder im WLAN darf alles. Schützen lässt sich das jederzeit in
LightDeck unter ☰ › „Zugang & PINs“ › „Zugang schützen“, mit Admin-Passwort, PINs und Rollen.
Mit Display danach einmal neu starten: `sudo reboot`.

Wer erst sehen will, was passiert: an den Befehl `-s -- --probelauf` anhängen (`… | bash -s -- --probelauf`). Dann wird nichts geändert.

## 3. Bedienen

- Im Browser: **`http://lichtpult.local:9999/app/`**. Falls `.local` am Handy nicht geht: die IP-Adresse, die das Skript angezeigt hat.
- In LightDeck unter ☰ › „Auf Handy/Tablet öffnen“ gibt es einen QR-Code zum Abscannen.
- Am Touch-Display: läuft im Vollbild. Verlassen mit `Alt+F4` (Tastatur oder per VNC).
- **Zum Ausprobieren:** ☰ › „🎁 Beispielprojekt laden“ (als Admin) lädt eine fertige Kirche mit Lampen, Szenen und Lauflicht.

## 4. Per VNC auf den Bildschirm des Pi

VNC zeigt am PC den Bildschirm des Pi und lässt ihn mit Maus und Tastatur bedienen. Für die Lichtsteuerung selbst braucht es das
nicht, das geht im Browser. VNC lohnt sich, um am Pi etwas einzustellen (WLAN, Bildschirm, Vollbild beenden).

**Am Pi einschalten** (falls bei der Installation nicht schon mit „ja“ beantwortet):

```sh
lightdeck vnc an
sudo reboot
```

Alternativ von Hand: `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Am PC verbinden:**

1. **RealVNC Viewer** installieren: https://www.realvnc.com/de/connect/download/viewer/ (kostenlos, ohne Konto nutzbar).
   Mit „Use RealVNC Viewer without signing in“ überspringen.
2. Oben ins Adressfeld **`lichtpult.local`** eintippen, oder die IP des Pi (z. B. `192.168.178.78`). Enter.
3. Benutzername und Passwort **des Pi** eingeben, also die aus dem Raspberry Pi Imager, nicht das LightDeck-Passwort.
4. Der Bildschirm des Pi erscheint, bei laufendem Vollbild mit LightDeck. **Vollbild verlassen:** `Alt+F4`.

**Wenn es nicht klappt:**
- „Verbindung abgelehnt“: VNC läuft nicht. Am Pi `lightdeck vnc an` ausführen, danach `sudo reboot`.
- Prüfen, ob VNC läuft: `ss -ltn | grep 5900`. Eine Zeile mit `:5900` heißt: VNC wartet auf Verbindungen.
- Schwarzes oder winziges Bild bei einem Pi **ohne** angeschlossenen Bildschirm: `sudo raspi-config` → *Display Options* →
  *VNC Resolution* → z. B. 1920x1080, dann neu starten.
- Der Pi muss mit Desktop laufen („Raspberry Pi OS with desktop“) und sich automatisch anmelden. Das ist beim Imager Standard.
  Bei „Lite“ gibt es keinen Bildschirm, den VNC zeigen könnte.
- Statt RealVNC geht auch **TigerVNC Viewer**. Adresse dann `lichtpult.local:5900`.

### 4b. Bildschirm des Pi im Browser (ohne Viewer-Programm, auch ohne Monitor am Pi)

Für einen Pi **ohne angeschlossenen Bildschirm**: Der Desktop des Pi erscheint im Browser, am PC wie am Tablet.
Voraussetzung ist „Raspberry Pi OS (64-bit)“ **mit Desktop**.

1. Am Pi einschalten (bei der Erstinstallation wird danach gefragt):
   ```sh
   lightdeck vnc-browser an
   sudo reboot
   ```
2. Im Browser öffnen: **`https://lichtpult.local:6080`**. Achtung: **https**, nicht http.
3. Der Browser warnt beim ersten Mal („Verbindung ist nicht privat“), weil der Pi sein Zertifikat selbst ausgestellt hat.
   *Erweitert* → *Weiter zu lichtpult.local* wählen. Das ist nur einmal nötig.
4. Benutzername und Passwort **des Pi** eingeben. Dann erscheint der Desktop.

Warum https: Die VNC-Verschlüsselung von Raspberry Pi OS braucht im Browser Funktionen, die es nur über https gibt.
Abschalten: `lightdeck vnc-browser aus`.

> **Bekanntes Problem:** Mit der Standard-Einstellung von Raspberry Pi OS (wayvnc) kann es sein, dass der Browser die Anmeldung ablehnt
> („Failed to connect to server“, in der Konsole „Unsupported security types (types: 262)“). Bis das gelöst ist: den
> **RealVNC Viewer** nehmen (Abschnitt 4), der klappt mit derselben Einstellung.

## 5. Der Befehl `lightdeck` – alles am Pi

Per `ssh` auf den Pi (z. B. `ssh licht@lichtpult.local`), dann – **ohne sudo**, der Befehl fragt selbst, wenn nötig:

```sh
lightdeck hilfe               # alle Befehle anzeigen
lightdeck status              # läuft LightDeck? Fassung, Adressen, Einstellungen
lightdeck adresse             # Adressen für Handy, Tablet und PC
lightdeck version

lightdeck start | stopp | neustart
lightdeck autostart an|aus    # mit dem Pi starten
lightdeck protokoll           # Protokoll live (Strg+C beendet)

lightdeck update              # neueste Fassung holen – Projekte und Einstellungen bleiben
lightdeck fassung stabil      # künftig nur freigegebene Fassungen (… entwicklung: neuester getesteter Stand)

lightdeck kiosk an|aus        # Bildschirm am Pi zeigt den Kiosk im Vollbild (nur Kacheln, ohne Bühne und Bearbeiten)
lightdeck kiosk neu           # Kiosk auf dem Bildschirm neu öffnen (z. B. nach Alt+F4)
lightdeck bildschirm-aus an|aus   # Bildschirm nach 10 Minuten ohne Bedienung abschalten
lightdeck vnc an|aus          # VNC (Abschnitt 4)
lightdeck vnc-browser an|aus  # Bildschirm des Pi im Browser (Abschnitt 4b)
lightdeck auto-update an|aus  # jede Nacht um 3:30 aktualisieren
lightdeck einstellungen       # gespeicherte Einstellungen

lightdeck deinstallieren          # LightDeck entfernen, Projekte bleiben erhalten
lightdeck deinstallieren --alles  # zusätzlich Projekte und Einstellungen löschen (vorher sichern!)
```

Nach `kiosk` oder `vnc` einmal neu starten: `sudo reboot`.

**Kiosk auf neueren Pi (Wayland-Desktop):** LightDeck erscheint als maximiertes Fenster ohne Adressleiste, die Taskleiste bleibt
sichtbar. Echtes Vollbild bleibt dort mit Chromium auf manchen Displays leer. Wer es trotzdem probieren will:
`echo LDC_KIOSK_VOLLBILD=1 > ~/.config/lightdeck/kiosk.env`, dann `lightdeck kiosk neu`.

**Was der Kiosk zeigt:** nur die Kacheln – ohne Bühne, Bearbeiten und Menü. Welche Layouts, legt man in der App fest: Layout wählen,
dann ☰ › „🖥 Für den Kiosk freigeben“ (noch einmal: „Vom Kiosk entfernen“). Sind mehrere freigegeben, schaltet man am Kiosk oben zwischen ihnen um.
Ohne Freigabe zeigt der Kiosk das erste eigene Layout.

**Symbole auf dem Desktop des Pi** (bei Pi mit Desktop, einmal angelegt): *LightDeck Console* (App im Fenster), *LightDeck Kiosk*
(Vollbild), *LightDeck Befehle* (Status und Befehlsübersicht im Terminal), *LightDeck Update*, *LightDeck neu starten*.
Gelöschte kommen beim Update nicht wieder; neu anlegen mit `lightdeck desktop-symbole`.

Aktualisieren geht auch in der App: ☰ › Update. Der ältere Befehl `lightdeck-update` (mit Optionen wie `--kiosk`) funktioniert weiterhin.

## 6. Lampen anschließen

1. **USB-DMX-Adapter** (z. B. Enttec DMX USB Pro, Enttec Open DMX, Eurolite USB-DMX512 Pro, DMXKing) in den Pi stecken,
   das DMX-Kabel zur ersten Lampe.
2. In LightDeck unter **Einrichten › DMX & Eingänge** bei „USB-DMX-Adapter“ auf **↻ Neu suchen** tippen. Der Adapter erscheint
   mit Name und Seriennummer.
3. Oben in der Tabelle bei **Universe 1** unter „Ausgang“ den Adapter wählen.
4. Unter **Einrichten › Mischpult** Adresse 1 hochziehen: Reagiert die Lampe?
   - **Nein?** Bei „USB-DMX-Adapter“ die **Art** umstellen und erneut probieren. Faustregel:
     Enttec **DMX USB Pro** und DMXKing ultraDMX → „Pro RX/TX“ · Enttec **Open DMX** und günstige Adapter ohne Display → „Open TX“ ·
     Eurolite USB-DMX512 PRO → „Eurolite“ · Enttec Pro Mk2 → „Pro Mk2“.
   - Flackern bei „Open TX“? Die **Senderate** auf 30 Hz oder weniger stellen.
   - Taucht der Adapter gar nicht auf: anderen USB-Anschluss probieren, Pi neu starten (Menü › Neustart).
5. **Art-Net/sACN** (Netzwerk-Knoten statt USB): ebenfalls unter Einrichten › DMX & Eingänge, über ⚙ Ziel-IP und Universe einstellen.

## 7. WLAN in vollen Räumen

Viele Menschen im Raum heißt viele Handys im 2,4-GHz-Funk – die Verbindung zu Tablet und Handy wird dann langsam oder reißt ab.
LightDeck zeigt das oben links an („Verbindung weg … Stand vor …“) und verbindet sich selbst neu. Besser ist, es gar nicht so weit kommen zu lassen:

- **Stromsparen des WLAN am Pi ausschalten.** Raspberry Pi OS schaltet es ab Werk ein; der Pi antwortet dann verzögert und
  Verbindungen reißen ab.
  **Das macht der LightDeck-Installer automatisch** (bei neuer Installation bzw. erneutem Ausführen des Installers). Von Hand, falls nötig:
  ```
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/lightdeck-wifi-powersave.conf
  sudo iw dev wlan0 set power_save off
  ```
  Prüfen: `iw dev wlan0 get power_save` zeigt `Power save: off`.
- **Eigener WLAN-Router/Access Point statt Hotspot des Pi.** Der eingebaute Funk des Pi ist schwach. Besser: ein kleiner Router
  nur für die Technik, der Pi per **Netzwerkkabel** daran.
- **5 GHz** verwenden (eigener Name für das 5-GHz-Netz, Tablet und Handy dort anmelden). Im 2,4-GHz-Band einen festen Kanal
  (1, 6 oder 11) wählen.
- **Aufstellung:** Router bzw. Pi erhöht und mit Sichtverbindung zum Pult, nicht im Metallgehäuse, nicht hinter dem Rack oder unter dem Tisch.
- In der Oberfläche spart es Daten, das **Raumbild auszublenden**, wenn es nicht gebraucht wird – dann schickt LightDeck dem Gerät
  keine laufenden Lichtwerte.

## Wenn etwas nicht geht

- Läuft LightDeck? `lightdeck status`
- Protokoll ansehen: `lightdeck protokoll`
- Neu starten: `lightdeck neustart`, oder in LightDeck unter ☰ › „Protokoll & Neustart“.
- Kiosk am Bildschirm weg (nur Hintergrundbild zu sehen): `lightdeck kiosk neu`
- `lichtpult.local` nicht erreichbar: IP-Adresse des Pi im Router nachsehen, oder am Pi `lightdeck adresse`.
