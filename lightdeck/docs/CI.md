# Testablauf auf GitHub (CI)

Bei jedem Push auf `feature/redesign`, `develop` und `master` laufen zwei Workflows: **Pakete und Tests** (Debian-Pakete, API-, Browser- und
Unit-Tests, Docker-Image, Release) und **Windows** (Installer bauen, installieren, testen).

## Neuer und alter Ablauf

| | neu (Standard) | alt |
|---|---|---|
| Bauen (Debian, Unit-Tests) | mit Zwischenspeicher (ccache), nur Geändertes wird neu übersetzt | immer komplett neu |
| Browser-Test | eigener Job neben den API-Tests | nach den API-Tests im Job „bookworm amd64“ |
| `develop`, wenn derselbe Inhalt auf `feature/redesign` schon grün ist | bauen, Start prüfen, veröffentlichen | alle Tests noch einmal |

`master` testet immer alles. Windows baut in beiden Abläufen mit Zwischenspeicher.

## Zurück zum alten Ablauf

- **Dauerhaft, ohne Code-Änderung:** auf GitHub unter *Settings → Secrets and variables → Actions → Variables* die Variable `LDC_CI` mit dem
  Wert `alt` anlegen. Gilt ab dem nächsten Lauf. Variable löschen (oder `neu`) = wieder der neue Ablauf.
- **Nur ein Lauf:** *Actions → Workflow wählen → Run workflow* und bei „Ablauf“ `alt` wählen.

Die Entscheidung trifft `lightdeck/packaging/ci-plan.sh` (Job „Ablauf festlegen“); das Ergebnis steht in der Zusammenfassung des Laufs.
