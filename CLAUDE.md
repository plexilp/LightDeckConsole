# Arbeitsregeln LightDeck Console (Fork von QLC+)

- **Herkunft:** Fork von mcallegari/qlcplus (Apache-2.0). Lizenz- und Copyright-Hinweise nie entfernen. Geänderte Dateien bekommen einen Vermerk.
  Der Name „QLC+“ ist nicht der Produktname, wir verwenden „LightDeck Console“.
- **Branches:**
  - `develop` = Arbeit. Jeder grüne Stand landet automatisch im Release „Entwicklungsstand“.
  - `master` = **stabile Version** (Standard-Branch auf GitHub). Ein Merge `develop` → `master` erfolgt **nur auf ausdrückliche Ansage des Users**.
    Ein grüner Stand dort wird als Release „Stabil“ veröffentlicht.
  - `qlcplus-original` = unveränderter Spiegel von `upstream/master` (mcallegari/qlcplus), dort nichts Eigenes committen.
    Neue QLC+-Versionen von dort nach `develop` mergen.
  - **Vorerst Pull Requests nur im eigenen Repo** (`plexilp/LightDeckConsole`), nicht an das offizielle QLC+ (`mcallegari/qlcplus`) –
    auch keine kleinen Fehler-Fixes. Später möchte der User wieder Beiträge ans Original machen können: dann nur auf seine ausdrückliche
    Ansage. Bei `gh pr create` immer `-R` angeben. Bis dahin gefundene QLC+-Fehler in `lightdeck/docs/UPSTREAM-KANDIDATEN.md` sammeln.
    Die Fork-Verbindung auf GitHub bleibt bestehen (nicht „Leave fork network“).
- **Licht immer über QLC+:** Das Pult sendet nie direkt an die Simulation. Steuern nur über API v2 an QLC+, die Live-Ansicht liest nur
  die Ausgabe von QLC+ (`universe.values`). Siehe `lightdeck/KONZEPT.md` 4.1.
- **Umfang:** nur freigegebene Phasen aus `lightdeck/KONZEPT.md` umsetzen. Nächste Schritte vorher fragen. Oft laufen parallel andere Sessions.
- **C++ klein halten:** neue Dateien statt verstreuter Änderungen, Stil von QLC+ (Qt-Konventionen, 4 Leerzeichen, Übersetzungen über tr()).
  Eigene Web-Dateien liegen unter `lightdeck/`.
- **Committen:** nach jedem fertigen, getesteten Teilschritt committen und pushen. Änderungen liegen oft auch außerhalb von `lightdeck/`
  (`qmlui/`, `webaccess/`, CMake): vor dem Commit `git status` prüfen und alle betroffenen Ordner aufnehmen.
- **Ressourcen (Container 2 GB RAM / 512 Prozesse):**
  - höchstens 1–2 Agents, kein Chromium parallel zu Agents,
  - C++ mit `-j2` und nur den nötigen Zielen bauen,
  - komplette Builds macht die CI.
- **Tests:** QLC+-Unit-Tests grün halten. API- und Browser-Tests gegen headless gestartetes QLC+ (Qt offscreen). Die alte API v1 muss unverändert
  funktionieren. Jede Funktion muss im installierten Paket erreichbar sein.
- **Wissen aus dem DMX Simulator** (`plexilp/DMXSimulator`): Eigenheiten von QLC+ 4/5 stehen in dessen README („QLC+ 4 und QLC+ 5“) sowie in `lib/live.js` und `lib/qlcpoll.js`.
