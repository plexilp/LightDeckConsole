# LightDeck Console selbst bauen

**Zum Benutzen musst du nichts bauen.** Fertige, getestete Pakete gibt es im
[Release „Entwicklungsstand“](https://github.com/plexilp/LightDeckConsole/releases/tag/entwicklungsstand)
(Windows-Installer, `.deb` für Raspberry Pi und Linux). Selbst bauen lohnt sich, wenn du etwas am Code ändern willst.

Alle drei Wege machen dasselbe wie die CI (`.github/workflows/`), die bei jedem Push baut und testet.

| Weg | für | Aufwand | Dauer |
|---|---|---|---|
| A. Debian-Pakete bauen | Raspberry Pi OS 64 Bit, Debian 12 | 4 Befehle | Pi 4/5: 1–2 Std., PC: 15–30 Min. |
| B. Docker | jeder Rechner mit Docker (auch Windows/Mac mit Docker Desktop) | 1 Befehl | 20–60 Min. |
| C. Windows nativ | Windows 10/11 | viel (MSYS2, Qt, NSIS) | 1–2 Std. beim ersten Mal |

---

## A. Raspberry Pi / Debian: Pakete bauen und installieren

Läuft auf Raspberry Pi OS (64 Bit, „Bookworm“) und Debian 12. Ubuntu 24.04 sollte auch gehen, wird aber nicht in der CI geprüft.

```sh
# 1. Werkzeuge und Quelltext
sudo apt install git devscripts equivs fakeroot cmake
git clone -b develop https://github.com/plexilp/LightDeckConsole.git
cd LightDeckConsole

# 2. Paketbeschreibung vorbereiten und alle Bau-Abhängigkeiten automatisch installieren
sh lightdeck/packaging/prepare-debian.sh
sudo mk-build-deps -i -r -t "apt-get -y --no-install-recommends" debian/control

# 3. Bauen (auf dem Pi mit wenig Speicher: --jobs=2 statt auto)
dpkg-buildpackage -rfakeroot -b -us -uc --jobs=auto

# 4. Installieren (die Pakete liegen eine Ebene höher)
sudo apt install ../lightdeck-console-data_*.deb ../lightdeck-console_*_$(dpkg --print-architecture).deb
```

Tipps für den Pi:
- Mit 2 GB RAM oder weniger braucht der Pi mehr Auslagerungsspeicher. In `/etc/dphys-swapfile` `CONF_SWAPSIZE=2048` setzen,
  dann `sudo systemctl restart dphys-swapfile`.
- Schneller geht es, auf einem Linux-PC zu bauen und nur die `.deb` auf den Pi zu kopieren. Das geht aber nur für dieselbe Architektur:
  ein PC baut `amd64`, der Pi braucht `arm64`. Für den Pi deshalb am Pi bauen oder die Pakete aus dem Release nehmen.

Danach starten, wie in der Anleitung beschrieben (in der App: ☰ › Hilfe):

```sh
sudo systemctl enable --now lightdeck-console@$USER   # als Dienst, startet beim Einschalten
cat ~/.qlcplus/lightdeck-first-login.txt              # erstes Admin-Passwort
```

Browser: `http://<IP-des-Rechners>:9999/app/`

Nach Änderungen am Code: `git pull`, dann Schritt 3 und 4 wiederholen, danach `sudo systemctl restart lightdeck-console@$USER`.

---

## B. Docker (jeder Rechner)

Voraussetzung: [Docker](https://docs.docker.com/get-docker/) bzw. Docker Desktop.

```sh
git clone -b develop https://github.com/plexilp/LightDeckConsole.git
cd LightDeckConsole
docker compose -f lightdeck/docker/docker-compose.yml up -d --build
```

- Oberfläche: `http://localhost:9060/app/`. Der Port ist absichtlich nur auf dem eigenen Rechner erreichbar; für Handys im WLAN
  in `docker-compose.yml` `127.0.0.1:` vor dem Port entfernen.
- Erstes Passwort: `docker exec lightdeck-console cat /home/lightdeck/.qlcplus/lightdeck-first-login.txt`
- USB-DMX im Container geht nur unter Linux (Eintrag `devices`). Unter Windows/Mac die Ausgabe über Art-Net oder sACN ins Netz schicken.

---

## C. Windows nativ

Ein Skript erledigt alles: Werkzeuge, Qt (ohne Qt-Konto), FTDI-SDK, Bauen und Einrichten. Die Windows-CI nutzt genau dieses Skript,
es ist also bei jedem Push getestet.

1. **MSYS2** installieren: https://www.msys2.org, Installer herunterladen und in den vorgeschlagenen Ordner **`C:\msys64`** installieren
   (QLC+ erwartet genau diesen Ordner).
2. Im Startmenü **„MSYS2 CLANG64“** öffnen (nicht „MSYS2 MSYS“ oder „UCRT64“). In den geklonten Ordner wechseln, z. B.:
   ```sh
   cd /c/Users/DEIN-NAME/Documents/GitHub/LightDeckConsole
   ```
   Laufwerk `C:` heißt dort `/c`, Rückwärts- werden Vorwärtsstriche. Ein Ordner lässt sich auch per Maus ins Fenster ziehen.
3. Bauen:
   ```sh
   git switch develop
   bash lightdeck/packaging/windows/windows-bauen.sh
   ```
   Beim ersten Mal lädt es Werkzeuge und Qt (etwa 2 GB) und baut alles: je nach Rechner 15–45 Minuten.
   Danach liegt das fertige Programm in **`C:\qlcplus`**.
4. Starten: im Explorer `C:\qlcplus\lightdeck-console-hintergrund.cmd` doppelklicken (ohne Fenster, öffnet den Browser)
   oder `lightdeck-console-fenster.cmd` (mit QLC+-Fenster). Oberfläche: `http://localhost:9999/app/`.
   Beim ersten Start fragt die Windows-Firewall: „Zugriff zulassen“.

Nach Änderungen am Code (oder `git pull`): Skript erneut starten. Es baut nur, was sich geändert hat (meist wenige Minuten).
Mit `--installer` am Ende entsteht zusätzlich ein Installer in `dist\`.

Hinweis: Ein vorhandenes LightDeck Console aus dem Installer liegt woanders (`%LOCALAPPDATA%\Programs\LightDeck Console`) und stört nicht;
beide nutzen dieselben Projekte und Einstellungen in `%USERPROFILE%\.qlcplus`. Nur eins von beiden gleichzeitig starten (Port 9999).
