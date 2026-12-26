#!/usr/bin/env bash
# LightDeck Console (Fork von QLC+) unter Windows bauen – lokal und in der CI (.github/workflows/lightdeck-windows.yml).
# Neue Datei für LightDeck Console (Apache-2.0).
#
# Aufruf in der Konsole „MSYS2 CLANG64“ aus dem Repo-Ordner:
#   bash lightdeck/packaging/windows/windows-bauen.sh              # bauen nach C:\qlcplus, danach startklar
#   bash lightdeck/packaging/windows/windows-bauen.sh --installer  # zusätzlich Installer nach dist\
#
# Was es tut (wie die CI):
#   1. Werkzeuge aus MSYS2 installieren (clang, cmake, ninja, libusb, Audio-Bibliotheken, NSIS)
#   2. Qt 6 (LLVM-MinGW) ohne Qt-Konto über aqtinstall (aqt.exe) nach ~/qt laden – oder ein vorhandenes Qt über QTDIR nutzen
#   3. FTDI-D2XX-SDK nach C:\projects\D2XXSDK (für USB-DMX-Adapter mit FTDI-Chip)
#   4. konfigurieren, bauen, nach C:\qlcplus installieren, Qt-Laufzeit und Startskripte dazulegen
set -euo pipefail

QT_VERSION="${QT_VERSION:-6.10.2}"

# Heruntergeladene Fremddateien: feste Version und Prüfsumme (Lieferkette – Release-Installer werden öffentlich verteilt).
# Beim Aktualisieren: neue Datei laden, `sha256sum` bilden, beides hier eintragen.
AQT_URL=https://github.com/miurahr/aqtinstall/releases/download/v3.3.0/aqt.exe
AQT_SHA256=4f74d4c95c464d238d7e17ec2d9b7f22a7c333f0f5270a62584e2b47fc765150
# FTDI CDM 2.12.36.20 (WHQL, FTD2XX64.dll von Microsoft signiert), Spiegel von QLC+
CDM_URL=https://qlcplus.org/misc/CDM-v2.12.36.20-WHQL-Certified.zip
CDM_SHA256=e8ebf401d06994183694d78e5855ed5ab026bdfa8c3d4e4ccde09ec238a0eaf1

say() { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mFEHLER: %s\033[0m\n' "$*" >&2; exit 1; }

INSTALLER=0
case "${1:-}" in
  "") ;;
  --installer) INSTALLER=1 ;;
  *) die "Unbekannte Option: $1 (erlaubt: --installer)" ;;
esac
[[ -z "${LDC_RUN:-}" || "$LDC_RUN" =~ ^[0-9]+$ ]] || die "LDC_RUN muss eine Zahl sein (ist: $LDC_RUN)"

# laden <URL> <Ziel> <SHA256>: nur über HTTPS, bricht bei falscher Prüfsumme ab und löscht die Datei
laden() {
  curl -fsSL --proto '=https' --tlsv1.2 --retry 3 --max-time 600 -o "$2" "$1" || die "Download fehlgeschlagen: $1"
  echo "$3  $2" | sha256sum -c --quiet - || { rm -f -- "$2"; die "Prüfsumme falsch: $1"; }
}

[ "${MSYSTEM:-}" = "CLANG64" ] || die "Bitte in der Konsole „MSYS2 CLANG64“ starten (Startmenü → MSYS2 CLANG64)."
cd "$(dirname "$0")/../../.."
SRC=$(pwd)
[ -f lightdeck/KONZEPT.md ] || die "Bitte aus dem geklonten LightDeckConsole-Ordner starten."

# QLC+ erwartet MSYS2 unter C:\msys64 (platforms/windows/CMakeLists.txt); die CI passt das selbst an
MSYS_ROOT=$(cygpath -m /); MSYS_ROOT=${MSYS_ROOT%/}
if [ -z "${CI:-}" ] && [ "${MSYS_ROOT,,}" != "c:/msys64" ]; then
  die "MSYS2 liegt unter $MSYS_ROOT – QLC+ erwartet C:\\msys64. MSYS2 bitte dort installieren."
fi

say "1/4 Werkzeuge aus MSYS2"
pacman -S --needed --noconfirm \
  git curl unzip \
  mingw-w64-clang-x86_64-{clang,llvm-tools,tools,cmake,ninja,libsndfile,lame,flac,libusb,nsis}

say "2/4 Qt $QT_VERSION (LLVM-MinGW)"
# aqtinstall als fertige Windows-Datei (kein Python nötig): https://github.com/miurahr/aqtinstall
# (prüft die Qt-Archive selbst gegen die SHA256-Werte von download.qt.io)
TOOLS="$HOME/.ldc-tools"; AQT="$TOOLS/aqt.exe"
aqt_bereit() {
  mkdir -p "$TOOLS"
  # auch eine schon vorhandene aqt.exe prüfen (alte Fassung von „latest“ oder ausgetauscht)
  if [ ! -f "$AQT" ] || ! echo "$AQT_SHA256  $AQT" | sha256sum -c --quiet - 2>/dev/null; then
    laden "$AQT_URL" "$AQT" "$AQT_SHA256"
    chmod +x "$AQT"
  fi
}
if [ -z "${QTDIR:-}" ]; then
  QTDIR="$HOME/qt/$QT_VERSION/llvm-mingw_64"
  if [ ! -x "$QTDIR/bin/qmake.exe" ] && [ ! -x "$QTDIR/bin/qtpaths.exe" ]; then
    aqt_bereit
    # im Werkzeugordner aufrufen: aqt schreibt aqtinstall.log ins aktuelle Verzeichnis, nicht ins Repo
    (cd "$TOOLS" && "$AQT" install-qt windows desktop "$QT_VERSION" win64_llvm_mingw \
      -m qt3d qtimageformats qtmultimedia qtserialport qtwebsockets -O "$HOME/qt")
  fi
else
  QTDIR=$(cygpath -u "$QTDIR")   # QTDIR aus Windows (C:\…) würde sonst PATH zerlegen
fi
[ -f "$QTDIR/lib/cmake/Qt6/Qt6Config.cmake" ] \
  || die "Kein Qt 6 unter $QTDIR (ein altes QTDIR ggf. leeren: QTDIR= bash $0)"
export PATH="$QTDIR/bin:$PATH"
echo "Qt: $QTDIR"
# OpenSSL 3 für das OpenSSL-Backend von Qt (Ausgang „Smart Home“: DTLS für Philips Hue; Schannel kann kein DTLS).
# Die von Qt gebaute Fassung (Werkzeug „OpenSSL v3“ auf download.qt.io) – Qt lädt genau libssl-3-x64.dll/libcrypto-3-x64.dll.
OSSL="$HOME/qt/Tools/OpenSSLv3/Win_x64/bin"
if [ ! -f "$OSSL/libssl-3-x64.dll" ]; then
  aqt_bereit
  (cd "$TOOLS" && "$AQT" install-tool windows desktop tools_opensslv3_x64 -O "$HOME/qt")
  # Ablageort je nach Fassung des Pakets: suchen
  F=$(find "$HOME/qt/Tools" -iname libssl-3-x64.dll 2>/dev/null | grep -iv x86 | head -1)
  [ -n "$F" ] && OSSL=$(dirname "$F")
fi
[ -f "$OSSL/libssl-3-x64.dll" ] && [ -f "$OSSL/libcrypto-3-x64.dll" ] || die "OpenSSL 3 fehlt unter $OSSL"

say "3/4 FTDI-D2XX-SDK"
D2XX=/c/projects/D2XXSDK
if [ ! -f "$D2XX/amd64/libftd2xx.a" ]; then
  mkdir -p "$D2XX" && cd "$D2XX"
  laden "$CDM_URL" cdm.zip "$CDM_SHA256"
  unzip -q -o cdm.zip && cd amd64
  gendef.exe - ftd2xx64.dll > ftd2xx.def
  dlltool -m i386:x86-64 -k -d ftd2xx.def -D ftd2xx64.dll -l libftd2xx.a
  cd "$SRC"
fi

say "4/4 Bauen und nach C:\\qlcplus installieren"
LAUNCH=()
command -v ccache >/dev/null && LAUNCH=(-DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache)
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="$QTDIR/lib/cmake" -Dqmlui=ON "${LAUNCH[@]}"
[ -n "${LDC_RUN:-}" ] && sed -i "s/\(#define APPVERSION \"[^\"]*\)\"/\1 LightDeck-${LDC_RUN}\"/" engine/src/qlcconfig.h
cmake --build build
cmake --install build

./translate.sh release qmlui
cp ./*.qm /c/qlcplus/
cd /c/qlcplus
windeployqt --no-compiler-runtime --qmldir "$SRC/qmlui/qml" qlcplus5.exe qlcplusengine.dll plugins/dmxusb.dll
cp "$QTDIR/plugins/platforms/qoffscreen.dll" platforms/   # für den Start ohne Fenster
# Ausgang „Smart Home“ (Philips Hue): DTLS mit PSK kann unter Windows nur das OpenSSL-Backend von Qt (Schannel nicht).
# Qt lädt OpenSSL 3 zur Laufzeit (libssl-3-x64.dll, libcrypto-3-x64.dll) – dazulegen, Backend-Plugin sicherstellen.
mkdir -p tls
cp "$QTDIR"/plugins/tls/*.dll tls/
cp "$OSSL/libssl-3-x64.dll" "$OSSL/libcrypto-3-x64.dll" .
# ohne TLS-Backend scheitert jede HTTPS-Verbindung („TLS initialization failed“, z. B. die Update-Prüfung): Pflicht
for f in qschannelbackend.dll qopensslbackend.dll; do [ -f "tls/$f" ] || die "Qt-TLS-Plugin tls/$f fehlt"; done
ls tls
# abhängige DLLs von OpenSSL: die Fassung von Qt braucht die Visual-C++-Laufzeit (VCRUNTIME140.dll). Die liefert der Installer
# nur mit dem Bestandteil „Smart Home (Philips Hue)“ (app-lokal, Ordner vcredist → Programmordner); ohne sie nimmt Qt Schannel.
objdump -p libssl-3-x64.dll libcrypto-3-x64.dll tls/qopensslbackend.dll 2>/dev/null | grep -i "DLL Name" | sort -u || true
VCRT=$(objdump -p libssl-3-x64.dll libcrypto-3-x64.dll tls/qopensslbackend.dll 2>/dev/null | sed -n 's/.*DLL Name: *\([Vv][Cc][Rr][Uu][Nn][Tt][Ii][Mm][Ee][0-9_]*\.[Dd][Ll][Ll]\).*/\1/p' | tr 'A-Z' 'a-z' | sort -u)
[ -n "$VCRT" ] || VCRT=vcruntime140.dll
rm -rf vcredist && mkdir vcredist
for d in $VCRT; do
  # bevorzugt aus dem Redist-Ordner von Visual Studio (weitergebbare Fassung), sonst aus System32
  F=$(ls -d /c/Program\ Files*/Microsoft\ Visual\ Studio/*/*/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT/"$d" 2>/dev/null | sort | tail -1)
  [ -n "$F" ] || { [ -f "/c/Windows/System32/$d" ] && F="/c/Windows/System32/$d"; }
  [ -n "$F" ] || die "Visual-C++-Laufzeit $d nicht gefunden (Visual Studio Redist oder System32)"
  echo "VC++-Laufzeit: $F"
  cp "$F" vcredist/"$d"
done
cp "$SRC"/lightdeck/packaging/windows/LIZENZ-VISUAL-CPP-LAUFZEIT.txt vcredist/   # Lizenzhinweis Microsoft, nur mit „Smart Home“
# eingebaute Pfade anzeigen (Prüfung): OPENSSL_CONF/OPENSSL_MODULES setzt qmlui/main.cpp auf den Programmordner
grep -a -o -E '(OPENSSLDIR|MODULESDIR|ENGINESDIR): "[^"]*"' libcrypto-3-x64.dll | sort -u || true
printf '# LightDeck Console: leere OpenSSL-Konfiguration (keine Einstellungen aus anderen Ordnern)\n' > openssl.cnf
ls plugins/*smarthome*.dll >/dev/null 2>&1 || die "Plugin „Smart Home“ fehlt in C:\\qlcplus\\plugins"
cp "$SRC"/lightdeck/packaging/windows/*.cmd .
[ -f Web/lightdeck/index.html ] || die "Weboberfläche fehlt in C:\\qlcplus\\Web\\lightdeck"

if [ "$INSTALLER" = 1 ]; then
  say "Installer (NSIS)"
  V=$(sed -n 's/.*set(APPVERSION "\([0-9][^"]*\)").*/\1/p' "$SRC/variables.cmake" | head -1)
  [ -n "$V" ] || die "APPVERSION nicht in variables.cmake gefunden"
  VERSION="${V}-ldc.${LDC_RUN:-lokal}"
  cp "$SRC/lightdeck/packaging/windows/lightdeck-console.nsi" .   # NSIS sucht „File“ relativ zum Skript
  makensis -INPUTCHARSET UTF8 -X'SetCompressor /FINAL lzma' -DLDC_SRC="$(cygpath -w "$SRC")" -DLDC_VERSION="$VERSION" lightdeck-console.nsi
  mkdir -p "$SRC/dist" && mv LightDeck-Console-*.exe "$SRC/dist/"
  echo "Installer: $(cygpath -w "$SRC/dist")"
fi

cat <<'EOF'

Fertig. Starten (im Windows-Explorer doppelklicken oder hier eintippen):
  /c/qlcplus/lightdeck-console-hintergrund.cmd   – ohne Fenster, öffnet den Browser
  /c/qlcplus/lightdeck-console-fenster.cmd       – mit QLC+-Fenster
  Oberfläche: http://localhost:9999/app/
  Erstes Passwort: %USERPROFILE%\.qlcplus\lightdeck-first-login.txt
Nach Änderungen am Code: dieses Skript einfach erneut starten (es baut nur, was sich geändert hat).
EOF
