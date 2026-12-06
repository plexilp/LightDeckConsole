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
#   2. Qt 6 (LLVM-MinGW) ohne Qt-Konto über aqtinstall nach ~/qt laden – oder ein vorhandenes Qt über QTDIR nutzen
#   3. FTDI-D2XX-SDK nach C:\projects\D2XXSDK (für USB-DMX-Adapter mit FTDI-Chip)
#   4. konfigurieren, bauen, nach C:\qlcplus installieren, Qt-Laufzeit und Startskripte dazulegen
set -euo pipefail

QT_VERSION="${QT_VERSION:-6.10.2}"
INSTALLER=0
[ "${1:-}" = "--installer" ] && INSTALLER=1

say() { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mFEHLER: %s\033[0m\n' "$*" >&2; exit 1; }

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
  git wget unzip \
  mingw-w64-clang-x86_64-{clang,llvm-tools,tools,cmake,ninja,libsndfile,lame,flac,libusb,nsis,python,python-pip}

say "2/4 Qt $QT_VERSION (LLVM-MinGW)"
if [ -z "${QTDIR:-}" ]; then
  QTDIR="$HOME/qt/$QT_VERSION/llvm-mingw_64"
  if [ ! -x "$QTDIR/bin/qmake.exe" ] && [ ! -x "$QTDIR/bin/qtpaths.exe" ]; then
    VENV="$HOME/.ldc-aqt"
    [ -d "$VENV" ] || python -m venv "$VENV"
    PY=""
    for c in "$VENV/bin/python.exe" "$VENV/bin/python" "$VENV/bin/python3" "$VENV/Scripts/python.exe"; do
      [ -x "$c" ] && { PY="$c"; break; }
    done
    [ -n "$PY" ] || die "Python in $VENV nicht gefunden"
    "$PY" -m pip install -q --upgrade aqtinstall
    "$PY" -m aqt install-qt windows desktop "$QT_VERSION" win64_llvm_mingw \
      -m qt3d qtimageformats qtmultimedia qtserialport qtwebsockets -O "$HOME/qt"
  fi
fi
[ -d "$QTDIR/lib/cmake" ] || die "Qt nicht gefunden unter $QTDIR"
export PATH="$QTDIR/bin:$PATH"
echo "Qt: $QTDIR"

say "3/4 FTDI-D2XX-SDK"
D2XX=/c/projects/D2XXSDK
if [ ! -f "$D2XX/amd64/libftd2xx.a" ]; then
  mkdir -p "$D2XX" && cd "$D2XX"
  wget -q https://qlcplus.org/misc/CDM-v2.12.36.20-WHQL-Certified.zip -O cdm.zip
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
cp "$SRC"/lightdeck/packaging/windows/*.cmd .
[ -f Web/lightdeck/index.html ] || die "Weboberfläche fehlt in C:\\qlcplus\\Web\\lightdeck"

if [ "$INSTALLER" = 1 ]; then
  say "Installer (NSIS)"
  V=$(grep -m1 'set(APPVERSION "5' "$SRC/variables.cmake" | cut -d'"' -f2)
  VERSION="${V}-ldc.${LDC_RUN:-lokal}"
  cp "$SRC/lightdeck/packaging/windows/lightdeck-console.nsi" .   # NSIS sucht „File“ relativ zum Skript
  makensis -X'SetCompressor /FINAL lzma' -DLDC_SRC="$(cygpath -w "$SRC")" -DLDC_VERSION="$VERSION" lightdeck-console.nsi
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
