#!/bin/sh
# Lokal gebautes LightDeck Console ohne Bildschirm starten (wie auf dem Pi): Qt offscreen, Software-OpenGL, ohne 3D.
#   sh lightdeck/dev/run.sh -w            Web-Zugriff auf Port 9999 (weitere QLC+-Optionen anhängbar)
# Die neue Weboberfläche kommt direkt aus lightdeck/web (LDC_WEB_DIR), Änderungen wirken ohne Neubau.
cd "$(dirname "$0")/../.."
LDC_ROOT=${LDC_ROOT:-$HOME/ldcroot}
BUILD=${LDC_BUILD:-$HOME/ldcbuild}
R="$LDC_ROOT/root"
export LD_LIBRARY_PATH="$BUILD/engine/src:$BUILD/engine/audio/src:$R/usr/lib/x86_64-linux-gnu:$R/lib/x86_64-linux-gnu"
export QT_PLUGIN_PATH="$R/usr/lib/x86_64-linux-gnu/qt6/plugins"
export QML_IMPORT_PATH="$R/usr/lib/x86_64-linux-gnu/qt6/qml" QML2_IMPORT_PATH="$R/usr/lib/x86_64-linux-gnu/qt6/qml"
export QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software LIBGL_ALWAYS_SOFTWARE=1
export LDC_WEB_DIR="${LDC_WEB_DIR:-$PWD/lightdeck/web}"
export HOME="${LDC_HOME:-$HOME/ldctest}" XDG_RUNTIME_DIR="${LDC_HOME:-$HOME}/run"
mkdir -p "$HOME" "$XDG_RUNTIME_DIR" && chmod 700 "$XDG_RUNTIME_DIR"
# läuft schon eins (auch ein altes nach neuem Build)? Dann würde es weiter auf Port 9999 antworten.
for p in /proc/[0-9]*; do
  case "$(readlink "$p/exe" 2>/dev/null)" in "$BUILD/qmlui/qlcplus5"*) echo "läuft schon (PID ${p#/proc/}) – erst lightdeck/dev/stop.sh" >&2; exit 1;; esac
done
echo $$ > "$HOME/ldc.pid"   # exec behält die PID, stop.sh beendet darüber
# LDC_WRAP: Programm davor setzen, z. B. gdb (siehe lightdeck/dev/stress-undo.sh)
cd "$HOME" && exec $LDC_WRAP "$BUILD/qmlui/qlcplus5" --no3d "$@"
