#!/bin/sh
# LightDeck Console: Fassung für den Update-Knopf festhalten (lightdeck/web/build.json, wird mit der Weboberfläche installiert).
# Aufruf in der CI vor dem Bauen:  sh lightdeck/packaging/write-buildinfo.sh [<Commit> [<Branch>]]
# Kanal: master → stabil, sonst entwicklungsstand. Lokal gebaute Fassungen haben keine Datei („Entwicklerversion“).
cd "$(dirname "$0")/../.."
COMMIT="${1:-${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null)}}"
BRANCH="${2:-${GITHUB_REF_NAME:-develop}}"
case "$BRANCH" in master) CHANNEL=stabil ;; *) CHANNEL=entwicklungsstand ;; esac
DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '{"commit":"%s","date":"%s","channel":"%s"}\n' "$COMMIT" "$DATE" "$CHANNEL" > lightdeck/web/build.json
cat lightdeck/web/build.json
