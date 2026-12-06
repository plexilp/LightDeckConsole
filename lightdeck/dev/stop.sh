#!/bin/sh
# Beendet das mit lightdeck/dev/run.sh gestartete Programm (über die PID-Datei).
F="${LDC_HOME:-$HOME/ldctest}/ldc.pid"
[ -f "$F" ] || { echo "keine PID-Datei ($F)"; exit 0; }
P=$(cat "$F")
kill "$P" 2>/dev/null && for i in 1 2 3 4 5 6 7 8 9 10; do [ -d "/proc/$P" ] || break; sleep 0.5; done
[ -d "/proc/$P" ] && kill -9 "$P" 2>/dev/null
rm -f "$F"; echo "beendet ($P)"
