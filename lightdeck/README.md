# LightDeck Console (Fork von QLC+)

Alles zum Fork liegt in diesem Ordner, damit Änderungen am QLC+-Code klein und gebündelt bleiben.

- [docs/ANLEITUNG.md](docs/ANLEITUNG.md): Anleitung für Nutzer (Installieren, Bereiche, Ausgang, Speichern, Rollen)
- [KONZEPT.md](KONZEPT.md): Ziele, Architektur (API v2, Weboberfläche, DMX-Simulator-Integration), Phasen, Upstream-Strategie
- [docs/PI-TEST.md](docs/PI-TEST.md): Test auf dem Raspberry Pi, [docs/UPSTREAM-KANDIDATEN.md](docs/UPSTREAM-KANDIDATEN.md): gefundene QLC+-Fehler
- `web/`: neue Weboberfläche (ab Phase 2)
- `tests/`: API- und Browser-Tests (ab Phase 1)

**Herkunft:** basiert auf [QLC+](https://github.com/mcallegari/qlcplus) (Apache-2.0). Kein offizielles QLC+-Projekt.
**Branches:**
- `master` folgt dem Original (mcallegari/qlcplus).
- Unsere Arbeit liegt auf `develop`.
- Pull Requests an QLC+ kommen von eigenen, kleinen Feature-Branches.
