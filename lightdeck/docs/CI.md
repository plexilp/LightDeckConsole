# Testablauf auf GitHub (CI)

Bei jedem Push auf `feature/redesign`, `develop` und `master` laufen zwei Workflows: **Pakete und Tests** (Debian-Pakete, API-, Browser- und
Unit-Tests, Docker-Image, Release) und **Windows** (Installer bauen, installieren, testen).

## Neuer und alter Ablauf

| | neu (Standard) | alt |
|---|---|---|
| Bauen (Debian, Unit-Tests) | mit Zwischenspeicher (ccache), nur Geändertes wird neu übersetzt | immer komplett neu |
| Browser-Test | eigener Job neben den API-Tests | nach den API-Tests im Job „bookworm amd64“ |
| `develop`, wenn derselbe Inhalt auf `feature/redesign` schon grün ist | bauen, Start prüfen, veröffentlichen | alle Tests noch einmal |

`master` und `feature/redesign` testen immer alles. Windows baut in beiden Abläufen mit Zwischenspeicher.

## Was wo läuft

| Job | Tests (Stand nicht schon grün) | Stand schon grün (nur `develop`, neuer Ablauf) |
|---|---|---|
| Debian-Paket je Distribution/Architektur | Start, `/app/`, API v1 (`smoke_api_v1.py`), Übersetzungen (`i18n-check`), MCP, Smart Home, Bediener-Modus/Fernbedienung (`operator_remote`), Vorlagen/Verlauf (`templates_history`), Präsentation folgen (`present_follow`, `presentmatch`, `slidemap`), API v2 (mit Update-Test), `web_import`, `qlcexport`, `colorcore`, `colorsample`, `scenecolor`, `autolayout`, `healthcheck`, `moodpacks`, `seqgen`, `audioanalysis`, `rooms`, offener Zugang (`auth_open`) | Start, `/app/`, API v1, Übersetzungen, offener Zugang |
| Debian-Paket bookworm amd64 (Browser-Test) | Start, API v1, Übersetzungen, Browser-Test `web_live` (frischer Server, wie lokal `lightdeck/dev/test-web.sh`), offener Zugang | entfällt |
| Unit-Tests QLC+ 5 | `cmake --build build --target check` | übersprungen |
| Windows | Syntax des PowerPoint-Helfers (Windows PowerShell 5.1); alte Fassung installieren und laufend überinstallieren (Smart Home `/SMARTHOME=1`, Neustart, Fassung prüfen); danach ohne Fenster: Smart Home, HTTPS-Update-Prüfung, `operator_remote`, `templates_history`, `present_follow`, API v2, `web_import` … `rooms`; Update aus der App; Installation nach „Prüfung Ä“ (`/SMARTHOME=0`, Umlaute); HTTPS, Hue-DTLS, Beenden (`quit`), Gegenprobe ohne `tls\` | nur Bauen, alte Fassung überinstallieren, Neustart und Fassung prüfen |

Docker-Image und Releases (Debian-Pakete, Windows-Installer samt `.sha256`) werden in beiden Fällen veröffentlicht – nur aus
`develop` und `master` (Image auch aus `feature/redesign`). Ein Lauf von Hand aus einem anderen Branch veröffentlicht nichts.

## Zwischenspeicher (ccache)

- Je Debian-Job (Distribution/Architektur) und für die Unit-Tests ein Eintrag `ccache-deb-…` bzw. `ccache-unit-…`, höchstens 500 MB;
  Windows: `lightdeck-windows…` (hendrikmuhs/ccache-action). Der Browser-Test-Job liest nur und speichert nicht.
- GitHub gibt einem Lauf nur Zwischenspeicher aus demselben Branch oder aus `master` (Standard-Branch). `develop` füllt also seinen
  eigenen; der erste Lauf eines Branches baut komplett.
- Höchstens 10 GB je Repository, ältere Einträge löscht GitHub selbst (zuletzt benutzte bleiben). Ein Lauf legt etwa 1 GB neu an
  (4 × ~250 MB Debian, ~25 MB Unit-Tests), Windows 100–400 MB. Übersicht:
  `gh api repos/plexilp/LightDeckConsole/actions/cache/usage` und `gh api repos/plexilp/LightDeckConsole/actions/caches`.

## Gemessen (Dezember 2026, Branch `ci/beschleunigen`)

| Lauf | Pakete und Tests | Windows |
|---|---|---|
| alt (bisher, `develop`/`feature/redesign`) | 27–37 Min. (bookworm amd64 ~23 Min.) | 14–21 Min. |
| neu, leerer Zwischenspeicher | ~23 Min. (Treffer 0–10 %) | ~30 Min. (Treffer 11 %) |
| neu, gefüllter Zwischenspeicher | ~10 Min. (Treffer 98–99 %) | ~12 Min. (Treffer 97 %) |
| neu, Stand schon grün (`develop`) | ~4 Min. je Job | ~6 Min. |

Der Browser-Test läuft im neuen Ablauf gegen ein frisches Pult. Dabei fiel ein echter Fehler auf (`fixture.add` mit dem Herstellernamen
aus FixturesMap.xml, z. B. „Eurolite“ statt „EuroLite“ aus der Datei), den vorher der API-Test verdeckt hatte.

## Zurück zum alten Ablauf

- **Dauerhaft, ohne Code-Änderung:** auf GitHub unter *Settings → Secrets and variables → Actions → Variables* die Variable `LDC_CI` mit dem
  Wert `alt` anlegen. Gilt ab dem nächsten Lauf. Variable löschen (oder `neu`) = wieder der neue Ablauf.
- **Nur ein Lauf:** *Actions → Workflow wählen → Run workflow* und bei „Ablauf“ `alt` wählen.

Die Entscheidung trifft `lightdeck/packaging/ci-plan.sh` (Job „Ablauf festlegen“); das Ergebnis steht in der Zusammenfassung des Laufs.
