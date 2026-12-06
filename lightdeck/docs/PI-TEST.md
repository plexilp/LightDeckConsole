# Test auf dem Raspberry Pi (Phase 0)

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

```sh
export QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software LIBGL_ALWAYS_SOFTWARE=1
qlcplus5 --web --no3d &
sleep 20
```

Beim ersten Start legt LightDeck Console ein Konto **admin** mit einem zufälligen Passwort an. Es steht in der Ausgabe und in einer Datei:

```sh
cat ~/.qlcplus/lightdeck-first-login.txt
```

Dann im Browser am Handy oder PC:

- `http://<IP-des-Pi>:9999/app/` – neue Oberfläche (noch ein Platzhalter), ohne Anmeldung als Gast.
- `http://<IP-des-Pi>:9999/` – die bekannte QLC+-Weboberfläche. Der Browser fragt nach Benutzer und Passwort: `admin` und das Passwort aus der Datei.

## 6. Messen (nach 1 Minute Leerlauf)

```sh
ps -o rss=,pcpu=,cmd= -C qlcplus5 | awk '{ printf "Speicher: %.0f MB, CPU: %s %%\n", $1/1024, $2 }'
top -b -n 3 -d 5 -p "$(pgrep -f 'qlcplus5 --web')" | grep qlcplus5
free -h
```

Bitte die Ausgabe schicken. Danach beenden:

```sh
pkill -f 'qlcplus5 --web'
```

Wenn etwas nicht klappt: die letzten Zeilen der Ausgabe von Schritt 5 bzw. `journalctl -xe` mitschicken.
