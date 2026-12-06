#!/bin/sh
# Lokal übersetzen (ohne root), nach lightdeck/dev/setup-dev.sh. Speicherschonend (-j2), Build-Ordner außerhalb des Repos.
#   sh lightdeck/dev/build.sh            konfigurieren (beim ersten Mal) und bauen
#   sh lightdeck/dev/build.sh qlcplus-qml   nur ein Ziel bauen
# Starten danach: lightdeck/dev/run.sh -w
set -e
cd "$(dirname "$0")/../.."
LDC_ROOT=${LDC_ROOT:-$HOME/ldcroot}
BUILD=${LDC_BUILD:-$HOME/ldcbuild}
R="$LDC_ROOT/root"
CMAKE=${CMAKE:-$(command -v cmake || ls /opt/android-sdk/cmake/*/bin/cmake 2>/dev/null | tail -1)}
[ -x "$CMAKE" ] || { echo "cmake nicht gefunden" >&2; exit 1; }
export LD_LIBRARY_PATH="$R/usr/lib/x86_64-linux-gnu:$R/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export PKG_CONFIG_SYSROOT_DIR="$R" PKG_CONFIG_LIBDIR="$R/usr/lib/x86_64-linux-gnu/pkgconfig:$R/usr/share/pkgconfig"
L="-L$R/usr/lib/x86_64-linux-gnu -L$R/lib/x86_64-linux-gnu -Wl,-rpath-link,$R/usr/lib/x86_64-linux-gnu -Wl,-rpath-link,$R/lib/x86_64-linux-gnu"
# Konfigurieren (schnell, hält die Pfade aktuell)
"$CMAKE" -S . -B "$BUILD" -DCMAKE_BUILD_TYPE=Debug -Dqmlui=ON \
  -DCMAKE_PREFIX_PATH="$R/usr/lib/x86_64-linux-gnu/cmake" -DQT_HOST_PATH="$R/usr" \
  -DCMAKE_INCLUDE_PATH="$R/usr/include" -DCMAKE_LIBRARY_PATH="$R/usr/lib/x86_64-linux-gnu" \
  -DCMAKE_CXX_FLAGS="-isystem $R/usr/include -isystem $R/usr/include/x86_64-linux-gnu" \
  -DCMAKE_SHARED_LINKER_FLAGS="$L" -DCMAKE_EXE_LINKER_FLAGS="$L" -DCMAKE_MODULE_LINKER_FLAGS="$L" > "$BUILD.configure.log" 2>&1 \
  || { tail -30 "$BUILD.configure.log"; exit 1; }
"$CMAKE" --build "$BUILD" --parallel "${JOBS:-2}" ${1:+--target "$1"}
