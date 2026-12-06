#!/usr/bin/env bash
# LightDeck Console: getestete Pakete in einem GitHub-Release veröffentlichen.
#   develop → Release „Entwicklungsstand“ (Tag entwicklungsstand, Vorabversion)
#   master  → Release „Stabil“ (Tag stabil) – master bekommt nur freigegebene Stände
# Aufruf in der CI nach grünen Tests:  bash lightdeck/packaging/publish-release.sh <Datei>=<Name im Release> …
# Braucht gh und GH_TOKEN (Workflow-Recht contents: write). Feste Namen → feste Download-Links:
#   https://github.com/<repo>/releases/download/entwicklungsstand/<Name>
set -euo pipefail
REPO="${GITHUB_REPOSITORY:?}"
SHA="${GITHUB_SHA:?}"
case "${GITHUB_REF_NAME:-develop}" in
  master) TAG=stabil; TITLE="Stabil (freigegebene Fassung)"; PRE=--prerelease=false; KIND="freigegebener Stand aus \`master\`" ;;
  *)      TAG=entwicklungsstand; TITLE="Entwicklungsstand (neueste getestete Fassung)"; PRE=--prerelease; KIND="automatisch gebaut aus \`develop\`, noch nicht freigegeben" ;;
esac

NOTES="LightDeck Console – ${KIND} (Commit ${SHA:0:8}), alle Tests grün. Kein offizielles QLC+-Projekt.

**Windows (64 Bit):** \`LightDeck-Console-Windows.exe\` herunterladen und starten. Windows SmartScreen warnt evtl. („unbekannter Herausgeber“, der Installer ist nicht signiert): „Weitere Informationen“ → „Trotzdem ausführen“.

**Raspberry Pi (64 Bit) / Debian / Linux:** am Gerät
\`curl -fsSL https://github.com/$REPO/releases/download/$TAG/lightdeck-installieren.sh | bash\`
– lädt die passenden Pakete (Debian 12 „bookworm“ oder 13 „trixie“, arm64/amd64), richtet den Dienst ein; später \`lightdeck-update\`.
Die \`.deb\` gibt es auch einzeln: \`lightdeck-console_<bookworm|trixie>_<arm64|amd64>.deb\` + \`lightdeck-console-data_<…>_all.deb\`.

Danach im Browser: \`http://<Rechner>:9999/app/\` – Anleitung: in der App unter ☰ › Hilfe."

# Tag auf den getesteten Commit setzen (anlegen oder verschieben)
if gh api "repos/$REPO/git/refs/tags/$TAG" >/dev/null 2>&1; then
  gh api -X PATCH "repos/$REPO/git/refs/tags/$TAG" -f sha="$SHA" -F force=true >/dev/null
else
  gh api -X POST "repos/$REPO/git/refs" -f ref="refs/tags/$TAG" -f sha="$SHA" >/dev/null
fi

# Release anlegen, falls es fehlt (beide Workflows laufen evtl. gleichzeitig: Fehler beim zweiten Anlegen ignorieren)
gh release view "$TAG" -R "$REPO" >/dev/null 2>&1 \
  || gh release create "$TAG" -R "$REPO" $PRE --title "$TITLE" --notes "$NOTES" \
  || true
gh release edit "$TAG" -R "$REPO" $PRE --title "$TITLE" --notes "$NOTES" >/dev/null
# „Stabil“ ist die Fassung, die GitHub als „Latest“ anzeigt
[ "$TAG" = stabil ] && gh release edit "$TAG" -R "$REPO" --latest >/dev/null || true

# Dateien unter festem Namen hochladen (vorhandene ersetzen)
DIR=$(mktemp -d)
for spec in "$@"; do
  src="${spec%%=*}"; name="${spec#*=}"
  cp "$src" "$DIR/$name"
  gh release upload "$TAG" -R "$REPO" --clobber "$DIR/$name"
  echo "veröffentlicht: https://github.com/$REPO/releases/download/$TAG/$name"
done
