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

Am Ende zeigt es die Adresse und das **erste Admin-Passwort**, bitte notieren. Später steht es auch in `~/.qlcplus/lightdeck-first-login.txt`.
Mit Display danach einmal neu starten: `sudo reboot`.

Wer erst sehen will, was passiert: an den Befehl `-s -- --probelauf` anhängen (`… | bash -s -- --probelauf`). Dann wird nichts geändert.

## 3. Bedienen

- Im Browser: **`http://lichtpult.local:9999/app/`**. Falls `.local` am Handy nicht geht: die IP-Adresse, die das Skript angezeigt hat.
- In LightDeck unter ☰ › „Auf Handy/Tablet öffnen“ gibt es einen QR-Code zum Abscannen.
- Am Touch-Display: läuft im Vollbild. Verlassen mit `Alt+F4` (Tastatur oder per VNC).

## 4. Per VNC auf den Bildschirm des Pi

1. Am PC einen VNC-Viewer installieren: **RealVNC Viewer** (https://www.realvnc.com/de/connect/download/viewer/) oder TigerVNC.
2. Verbinden mit `lichtpult.local` und mit Benutzername und Passwort des Pi anmelden.

Für die Lichtsteuerung braucht es VNC nicht: Der Browser am PC kann alles. VNC lohnt sich, um am Pi selbst etwas einzustellen,
etwa WLAN, Bildschirm oder Updates.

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
lightdeck-update --bildschirm-aus # Bildschirm bei Nichtbenutzung abschalten (--bildschirm-an: immer an)
lightdeck-update --auto-update    # jede Nacht aktualisieren (--kein-auto-update: aus)
lightdeck-update --stabil         # nur freigegebene Fassungen (--entwicklung: neuester getesteter Stand)
```

## 6. Lampen anschließen

- **USB-DMX-Adapter** (z. B. Enttec Open DMX USB, Eurolite USB-DMX512 Pro) einstecken und in LightDeck unter
  Einrichten › Ein-/Ausgänge für Universe 1 auswählen.
- Unter Einrichten › Kanaltest eine Adresse hochziehen und prüfen, ob die Lampe reagiert.
- **Art-Net/sACN** (Netzwerk-Knoten): ebenfalls unter Einrichten › Ein-/Ausgänge.

## Wenn etwas nicht geht

- Läuft der Dienst? `systemctl status lightdeck-console@$USER`
- Protokoll ansehen: `journalctl -u lightdeck-console@$USER -n 100`
- Neu starten: `sudo systemctl restart lightdeck-console@$USER`, oder in LightDeck unter ☰ › „Protokoll & Neustart“.
- `lichtpult.local` nicht erreichbar: IP-Adresse des Pi im Router nachsehen, oder am Pi `hostname -I`.
