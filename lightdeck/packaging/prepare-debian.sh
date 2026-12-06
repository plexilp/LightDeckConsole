#!/bin/sh
# LightDeck Console (Fork von QLC+): debian/ für den Paket-Bau vorbereiten, ohne die Original-Dateien im Repo zu ändern.
# Läuft in der CI (bzw. auf einer Arbeitskopie) vor ./create-deb.sh-ähnlichem dpkg-buildpackage:
#  - debian/changelog: eigener Eintrag mit LightDeck-Version (<QLC+-Version>+ldc.<N>) vor dem QLC+-5-Changelog;
#    der leere Kopf-Eintrag von QLC+ (ohne Änderungszeilen, dpkg warnt) wird übersprungen
#  - Pakete umbenennen: qlcplus5 → lightdeck-console, qlcplus-data → lightdeck-console-data
#    (Conflicts/Replaces/Provides auf die Originale, damit sie ein installiertes QLC+ 5 ersetzen statt unter dessen Namen aufzutreten)
#   sh lightdeck/packaging/prepare-debian.sh [Build-Nummer]
set -e
cd "$(dirname "$0")/../.."
N="${1:-${GITHUB_RUN_NUMBER:-0}}"
SHA=$(git rev-parse --short=8 HEAD 2>/dev/null || echo unbekannt)

# --- Changelog
BASE=$(sed -n '1s/^qlcplus (\([^)]*\)).*/\1/p' debian/changelog-v5)
[ -n "$BASE" ] || { echo "Version in debian/changelog-v5 nicht gefunden" >&2; exit 1; }
VERSION="${BASE}+ldc.${N}"
DATE=$(LC_ALL=C date -R)
{
  printf 'qlcplus (%s) %s; urgency=low\n\n' "$VERSION" "$( (. /etc/os-release && echo "${VERSION_CODENAME:-bookworm}") 2>/dev/null || echo bookworm)"
  printf '  * LightDeck Console – Fork von QLC+ (https://github.com/mcallegari/qlcplus), Commit %s\n\n' "$SHA"
  printf ' -- LightDeck Console <lightdeck@plexdev.de>  %s\n\n' "$DATE"
  # QLC+-Changelog ab dem ersten Eintrag, der Änderungszeilen hat
  awk '
    /^qlcplus \(/ { if (hdr != "") { if (body ~ /\n  \*/) started = 1; if (started) printf "%s%s", hdr, body } hdr = $0 "\n"; body = ""; next }
    { body = body $0 "\n" }
    END { if (hdr != "") { if (body ~ /\n  \*/) started = 1; if (started) printf "%s%s", hdr, body } }
  ' debian/changelog-v5
} > debian/changelog

# --- fehlende Build-Abhängigkeiten im QLC+-Rezept ergänzen (cmake, Qt SVG) – nur Arbeitskopie
sed -i 's/^Build-Depends:$/Build-Depends:\n cmake (>= 3.16),\n qt6-svg-dev,/' debian/control

# --- Pakete umbenennen (nur Arbeitskopie)
sed -i \
  -e 's/^Package: qlcplus5$/Package: lightdeck-console/' \
  -e 's/^Package: qlcplus5-dbg$/Package: lightdeck-console-dbg/' \
  -e 's/^Package: qlcplus-data$/Package: lightdeck-console-data/' \
  -e 's/^ qlcplus5 (= \${binary:Version}),$/ lightdeck-console (= ${binary:Version}),/' \
  debian/control
# Abhängigkeit des Programms auf das eigene Datenpaket, Ersetzen der Originale
awk '
  /^Package: / { pkg = $2 }
  pkg == "lightdeck-console" && $0 == " qlcplus-data," { print " lightdeck-console-data (= ${source:Version}),"; next }
  pkg == "lightdeck-console" && /^Description:/ {
    print "Conflicts: qlcplus5"; print "Replaces: qlcplus5"; print "Provides: qlcplus5"
    print "Description: LightDeck Console - Lichtpult im Browser (Fork von QLC+ 5)"
    print " LightDeck Console ist ein Fork von QLC+ (Q Light Controller Plus) mit erweiterter"
    print " Web-Schnittstelle und neuer Weboberfläche. Kein offizielles QLC+-Projekt."
    print " ."
    skip = 1; next
  }
  pkg == "lightdeck-console-data" && /^Description:/ {
    print "Conflicts: qlcplus-data"; print "Replaces: qlcplus-data"; print "Provides: qlcplus-data"
  }
  skip && /^ / { next }
  { skip = 0; print }
' debian/control > debian/control.ldc && mv debian/control.ldc debian/control
# andere Pakete (QLC+ 4) hängen weiter an qlcplus-data – das liefert jetzt lightdeck-console-data (Provides)
sed -i -e 's/-pqlcplus5 -pqlcplus-data/-plightdeck-console -plightdeck-console-data/' debian/rules
[ -f debian/qlcplus5.install ] && mv debian/qlcplus5.install debian/lightdeck-console.install
# Weboberfläche von LightDeck Console (/app/) mit ins Programmpaket
grep -q 'web/lightdeck' debian/lightdeck-console.install || echo 'usr/share/qlcplus/web/lightdeck' >> debian/lightdeck-console.install
# Start ohne Bildschirm und systemd-Dienst (nicht automatisch aktiv: sudo systemctl enable --now lightdeck-console@<benutzer>)
grep -q 'lightdeck-console-headless' debian/lightdeck-console.install || printf '%s\n' 'usr/bin/lightdeck-console-headless' 'usr/lib/systemd/system/lightdeck-console@.service' >> debian/lightdeck-console.install
grep -q 'avahi/services' debian/lightdeck-console.install || echo 'etc/avahi/services/lightdeck-console.service' >> debian/lightdeck-console.install
[ -f debian/qlcplus-data.install ] && mv debian/qlcplus-data.install debian/lightdeck-console-data.install
echo "debian/ vorbereitet: Version $VERSION, Pakete lightdeck-console + lightdeck-console-data"
