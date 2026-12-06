# Test auf dem Raspberry Pi

Ziel: Prüfen, ob LightDeck Console (Fork von QLC+ 5) auf eurem Pi **ohne Bildschirm** läuft. Gemessen werden Speicher und CPU.
Dauer: ca. 15 Minuten. Am Pi brauchst du ein Terminal, z. B. per SSH vom PC: `ssh benutzer@<IP-des-Pi>`.

## 1. Welcher Pi ist es?

```sh
cat /proc/device-tree/model; echo
free -h
uname -m
cat /etc/os-release | grep PRETTY
```

- `uname -m` muss `aarch64` zeigen (64-Bit). Bei `armv7l` läuft ein 32-Bit-System, dann bitte melden.
- Schick mir die Ausgabe (Modell, Speicher, System).

## 2. Paket holen

1. Auf GitHub: [plexilp/LightDeckConsole → Actions](https://github.com/plexilp/LightDeckConsole/actions) → oberster grüner Lauf
   „LightDeck – Pakete und Tests“ → unten bei *Artifacts* **lightdeck-console-deb-arm64** herunterladen (ZIP).
2. ZIP auf den Pi kopieren und entpacken, z. B. vom PC aus:
   ```sh
   scp lightdeck-console-deb-arm64.zip benutzer@<IP-des-Pi>:
   ```
   Am Pi:
   ```sh
   unzip lightdeck-console-deb-arm64.zip -d ldc
   ```

## 3. Ein laufendes QLC+ vorher beenden

Läuft auf dem Pi schon QLC+ (z. B. als Autostart), bitte vorher beenden. Sonst ist Port 9999 belegt. Prüfen:

```sh
pgrep -a qlcplus
```

## 4. Installieren

```sh
sudo apt install ./ldc/lightdeck-console-data_*.deb ./ldc/lightdeck-console_*.deb
```

Das Paket **ersetzt** ein installiertes QLC+ 5 (`qlcplus5`). Zurück zum Original geht es mit `sudo apt install qlcplus5` aus eurer bisherigen Quelle.
QLC+ 4 (`qlcplus`) bleibt unberührt.

## 5. Ohne Bildschirm starten

Zum Ausprobieren im Terminal (beenden mit Strg+C):

```sh
lightdeck-console-headless
```

Oder gleich als Dienst, der beim Einschalten des Pi startet (statt `pi` den eigenen Benutzernamen):

```sh
sudo systemctl enable --now lightdeck-console@pi
journalctl -u lightdeck-console@pi -f      # Protokoll ansehen, beenden mit Strg+C
```

Beim ersten Start legt LightDeck Console ein Konto **admin** mit einem zufälligen Passwort an. Es steht im Protokoll und in einer Datei:

```sh
cat ~/.qlcplus/lightdeck-first-login.txt
```

Dann im Browser am Handy oder PC:

- `http://<IP-des-Pi>:9999/app/` – neue Oberfläche (Bedienen, Ablauf, Live, Einrichten), ohne Anmeldung als Gast. Oben rechts „Anmelden“ mit `admin` und dem Passwort.
- `http://<IP-des-Pi>:9999/` – die bekannte QLC+-Weboberfläche. Der Browser fragt nach Benutzer und Passwort.

Unter ☰ › Projekte lässt sich das Projekt speichern und als **Start-Projekt** setzen; der Dienst lädt es beim nächsten Start.
Anderer Port oder weitere Optionen: `/etc/default/lightdeck-console` (siehe Kopf von `/usr/bin/lightdeck-console-headless`).

## 6. Messen (nach 1 Minute Leerlauf)

```sh
ps -o rss=,pcpu=,cmd= -C qlcplus5 | awk '{ printf "Speicher: %.0f MB, CPU: %s %%\n", $1/1024, $2 }'
top -b -n 3 -d 5 -p "$(pgrep -f qlcplus5)" | grep qlcplus5
free -h
```

Bitte die Ausgabe schicken.

## 7. Was nur am echten Pi geprüft werden kann (wenn Zeit ist)

Diese Punkte laufen in der CI ohne echte Hardware und ohne systemd. Kurz ausprobieren, Ergebnis melden („geht“ / „geht nicht“ mit Bild):

1. **Name im Netz:** am Handy `http://<name-des-Pi>.local:9999/app/` öffnen (Name: `hostname` am Pi). Braucht `avahi-daemon`, bei Raspberry Pi OS ist es dabei.
2. **QR-Code:** ☰ › „Auf Handy/Tablet öffnen“ – zeigt der Code die richtige IP? Mit der Handy-Kamera scannen.
3. **Neustart als Dienst:** ☰ › „Protokoll & Neustart“ › „Neu starten“. Nach etwa 5 Sekunden ist die Seite wieder verbunden (nur, wenn als Dienst gestartet, Schritt 5).
4. **Uhrzeit für Zeitpläne:** Einrichten › Zeitpläne zeigt „Uhr des Geräts“. Stimmt sie (Zeitzone)? Sonst `sudo raspi-config` › Localisation › Timezone.
   Test: einen Zeitplan auf die nächste Minute stellen, z. B. eine Szene starten.
5. **Autospeichern und Strom weg:** Projekt unter Namen speichern und als Start-Projekt setzen, etwas ändern, 6 Minuten warten,
   dann dem Pi den Strom nehmen und wieder einschalten. Ist die Änderung noch da?
6. **USB-DMX:** Einrichten › Ein-/Ausgänge › Ausgang für Universe 1 wählen. Mit Einrichten › Kanaltest eine Adresse hochziehen: Reagiert die Lampe?
   In der Gerätetabelle 💡 drücken: Blinkt die richtige Lampe?

Danach beenden:

```sh
sudo systemctl stop lightdeck-console@pi     # bzw. Strg+C im Terminal
```

Wenn etwas nicht klappt: die letzten Zeilen der Ausgabe von Schritt 5 bzw. `journalctl -xe` mitschicken.
