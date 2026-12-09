#!/bin/sh
# LightDeck Console: Fassung für den Update-Knopf festhalten (lightdeck/web/build.json, wird mit der Weboberfläche installiert).
# Aufruf in der CI vor dem Bauen:  sh lightdeck/packaging/write-buildinfo.sh [<Commit> [<Branch>]]
# Kanal: master → stabil, sonst entwicklungsstand. Lokal gebaute Fassungen haben keine Datei („Entwicklerversion“).
# Dazu der Versions-Feed: die letzten 40 Änderungen (Commit, Datum, erste Zeile der Beschreibung) – braucht etwas
# Git-Geschichte (actions/checkout mit fetch-depth). Nur sh, git und awk (läuft auch in MSYS2 und im Debian-Container).
cd "$(dirname "$0")/../.."
COMMIT="${1:-${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null)}}"
BRANCH="${2:-${GITHUB_REF_NAME:-develop}}"
case "$BRANCH" in master) CHANNEL=stabil ;; *) CHANNEL=entwicklungsstand ;; esac
DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ)
CHANGES=$(git log -40 --no-merges --format='%H%x09%cI%x09%s' "$COMMIT" 2>/dev/null | awk -F '\t' '
  function esc(s) { gsub(/\\/, "\\\\", s); gsub(/"/, "\\\"", s); gsub(/[\001-\037]/, " ", s); return s }
  { printf "%s{\"commit\":\"%s\",\"date\":\"%s\",\"title\":\"%s\"}", (NR > 1 ? "," : ""), esc($1), esc($2), esc(substr($3, 1, 400)) }')
printf '{"commit":"%s","date":"%s","channel":"%s","changes":[%s]}\n' "$COMMIT" "$DATE" "$CHANNEL" "$CHANGES" > lightdeck/web/build.json
head -c 300 lightdeck/web/build.json; echo
