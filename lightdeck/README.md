# LightDeck Console (Fork von QLC+)

Alles zum Fork liegt in diesem Ordner, damit Änderungen am QLC+-Code klein und gebündelt bleiben.

**Herunterladen** (neueste getestete Fassung, ohne Anmeldung – [Release „Entwicklungsstand“](https://github.com/plexilp/LightDeckConsole/releases/tag/entwicklungsstand)):
- Windows: [LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)
- Raspberry Pi (64 Bit): ein Befehl am Pi, siehe [Anleitung Raspberry Pi](web/hilfe/RASPBERRY-PI.md):
  `curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash`
- Pakete einzeln (Debian 12 „bookworm“): [lightdeck-console_arm64.deb](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-console_arm64.deb) + [lightdeck-console-data_all.deb](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-console-data_all.deb)
- Linux-PC: [lightdeck-console_amd64.deb](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-console_amd64.deb) + [lightdeck-console-data_all.deb](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-console-data_all.deb)

- [web/hilfe/ANLEITUNG.md](web/hilfe/ANLEITUNG.md): Anleitung für Nutzer (Installieren, Bereiche, Ausgang, Speichern, Rollen)
- [KONZEPT.md](KONZEPT.md): Ziele, Architektur (API v2, Weboberfläche, DMX-Simulator-Integration), Phasen, Upstream-Strategie
- [docs/SELBST-BAUEN.md](docs/SELBST-BAUEN.md): selbst bauen (Raspberry Pi/Debian, Docker, Windows)
- [web/hilfe/HTTPS.md](web/hilfe/HTTPS.md): HTTPS mit Caddy davor (für Mikrofon/Sprachbefehle und offene WLANs)
- [docs/PI-TEST.md](docs/PI-TEST.md): Test auf dem Raspberry Pi, [docs/UPSTREAM-KANDIDATEN.md](docs/UPSTREAM-KANDIDATEN.md): gefundene QLC+-Fehler
- `packaging/`: Debian-Paket, systemd-Dienst, Avahi, Windows-Installer (`packaging/windows/`)
- `web/`: neue Weboberfläche (ab Phase 2)
- `tests/`: API- und Browser-Tests (ab Phase 1)

**Herkunft:** basiert auf [QLC+](https://github.com/mcallegari/qlcplus) (Apache-2.0). Kein offizielles QLC+-Projekt.
**Fremder Code in `web/`:**
- `web/sim/`: Module aus dem DMX Simulator (MIT), unverändert.
- `web/lib/qrcode.js`: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 von Kazuhiko Arase (MIT), nur um einen ES-Modul-Export ergänzt.
**Branches:**
- `master`: stabile, freigegebene Fassung → Release „Stabil“.
- `develop`: laufende Arbeit → Release „Entwicklungsstand“ (nach grünen Tests automatisch).
- `qlcplus-original`: unveränderte Kopie des Originals (mcallegari/qlcplus), um dessen Neuerungen zu übernehmen.
- Pull Requests an QLC+ kommen von eigenen, kleinen Feature-Branches.
