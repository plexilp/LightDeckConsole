# LightDeck Console (Fork von QLC+)

Alles zum Fork liegt in diesem Ordner, damit Änderungen am QLC+-Code klein und gebündelt bleiben.

- [web/hilfe/ANLEITUNG.md](web/hilfe/ANLEITUNG.md): Anleitung für Nutzer (Installieren, Bereiche, Ausgang, Speichern, Rollen)
- [KONZEPT.md](KONZEPT.md): Ziele, Architektur (API v2, Weboberfläche, DMX-Simulator-Integration), Phasen, Upstream-Strategie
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
- `master` folgt dem Original (mcallegari/qlcplus).
- Unsere Arbeit liegt auf `develop`.
- Pull Requests an QLC+ kommen von eigenen, kleinen Feature-Branches.
