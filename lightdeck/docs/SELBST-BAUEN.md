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

## C. Windows nativ (für Entwickler)

Das ist der Weg der CI (`.github/workflows/lightdeck-windows.yml`). Er braucht einige Werkzeuge. Wer nur testen will, nimmt den Installer aus dem Release.

1. **MSYS2** installieren (https://www.msys2.org), dann in der Konsole „MSYS2 CLANG64“:
   ```sh
   pacman -S --needed git wget unzip mingw-w64-clang-x86_64-{clang,llvm-tools,tools,cmake,ninja,libsndfile,lame,flac,libusb,nsis}
   ```
2. **Qt 6.10** mit dem Qt-Online-Installer (https://www.qt.io/download-qt-installer, kostenloses Konto nötig):
   Variante „LLVM-MinGW 64-bit“ und die Module Qt 3D, Qt Image Formats, Qt Multimedia, Qt Serial Port, Qt WebSockets.
3. Quelltext holen und bauen (Pfad zu Qt anpassen). Wie in der CI vorher das Velleman-Plugin abschalten (dessen Treiber-DLL fehlt)
   und das FTDI-SDK nach `C:\projects\D2XXSDK` legen (Schritt „D2XX SDK“ im Workflow), sonst bricht das USB-DMX-Plugin ab:
   ```sh
   git clone -b develop https://github.com/plexilp/LightDeckConsole.git && cd LightDeckConsole
   sed -i -e 's/    add_subdirectory(velleman)/#    add_subdirectory(velleman)/' plugins/CMakeLists.txt
   export QTDIR=/c/Qt/6.10.2/llvm-mingw_64
   cmake -S . -B build -G Ninja -DCMAKE_PREFIX_PATH="$QTDIR/lib/cmake" -Dqmlui=ON -DCMAKE_BUILD_TYPE=Release
   cmake --build build && cmake --install build          # installiert nach C:\qlcplus
   ```
4. Qt-Laufzeit dazulegen und starten:
   ```sh
   cd /c/qlcplus
   $QTDIR/bin/windeployqt --no-compiler-runtime --qmldir ~/LightDeckConsole/qmlui/qml qlcplus5.exe qlcplusengine.dll plugins/dmxusb.dll
   cp $QTDIR/plugins/platforms/qoffscreen.dll platforms/
   ./qlcplus5.exe --web        # mit Fenster; Oberfläche zusätzlich unter http://localhost:9999/app/
   ```
5. Optional Installer bauen: `cp ~/LightDeckConsole/lightdeck/packaging/windows/* .` und
   `makensis -DLDC_SRC="C:\Pfad\zu\LightDeckConsole" lightdeck-console.nsi`.

Für USB-DMX-Adapter mit FTDI-Chip (Enttec Open DMX, viele Eurolite-Adapter) zusätzlich den FTDI-D2XX-Treiber installieren.
Die CI lädt dafür das SDK, siehe den Schritt „D2XX SDK“ im Workflow.
