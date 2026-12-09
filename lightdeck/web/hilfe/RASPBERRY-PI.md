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
lightdeck-update --vnc
```

Alternativ von Hand: `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Am PC verbinden:**

1. **RealVNC Viewer** installieren: https://www.realvnc.com/de/connect/download/viewer/ (kostenlos, ohne Konto nutzbar).
   Mit „Use RealVNC Viewer without signing in“ überspringen.
2. Oben ins Adressfeld **`lichtpult.local`** eintippen, oder die IP des Pi (z. B. `192.168.178.78`). Enter.
3. Benutzername und Passwort **des Pi** eingeben, also die aus dem Raspberry Pi Imager, nicht das LightDeck-Passwort.
4. Der Bildschirm des Pi erscheint, bei laufendem Vollbild mit LightDeck. **Vollbild verlassen:** `Alt+F4`.

**Wenn es nicht klappt:**
- „Verbindung abgelehnt“: VNC läuft nicht. Am Pi `lightdeck-update --vnc` ausführen, danach `sudo reboot`.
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
   lightdeck-update --vnc-browser
   sudo reboot
   ```
2. Im Browser öffnen: **`https://lichtpult.local:6080`**. Achtung: **https**, nicht http.
3. Der Browser warnt beim ersten Mal („Verbindung ist nicht privat“), weil der Pi sein Zertifikat selbst ausgestellt hat.
   *Erweitert* → *Weiter zu lichtpult.local* wählen. Das ist nur einmal nötig.
4. Benutzername und Passwort **des Pi** eingeben. Dann erscheint der Desktop.

Warum https: Die VNC-Verschlüsselung von Raspberry Pi OS braucht im Browser Funktionen, die es nur über https gibt.
Abschalten: `lightdeck-update --kein-vnc-browser`.

## 5. Aktualisieren

```sh
ssh licht@lichtpult.local
lightdeck-update
```

Das holt die neueste getestete Fassung und startet LightDeck neu. Projekte und Einstellungen bleiben erhalten.
Einstellungen der Installation ändern, z. B.:

```sh
lightdeck-update --kiosk          # Vollbild am Display einschalten   (--kein-kiosk: aus)
lightdeck-update --vnc            # VNC einschalten
lightdeck-update --vnc-browser    # Bildschirm des Pi im Browser (https://lichtpult.local:6080)
lightdeck-update --bildschirm-aus # Bildschirm bei Nichtbenutzung abschalten (--bildschirm-an: immer an)
lightdeck-update --auto-update    # jede Nacht aktualisieren (--kein-auto-update: aus)
lightdeck-update --stabil         # nur freigegebene Fassungen (--entwicklung: neuester getesteter Stand)
```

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

## Wenn etwas nicht geht

- Läuft der Dienst? `systemctl status lightdeck-console@$USER`
- Protokoll ansehen: `journalctl -u lightdeck-console@$USER -n 100`
- Neu starten: `sudo systemctl restart lightdeck-console@$USER`, oder in LightDeck unter ☰ › „Protokoll & Neustart“.
- `lichtpult.local` nicht erreichbar: IP-Adresse des Pi im Router nachsehen, oder am Pi `hostname -I`.
