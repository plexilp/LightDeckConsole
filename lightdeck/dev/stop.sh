#!/bin/sh
# Beendet alle aus dem lokalen Build gestarteten Programme (auch alte, deren Datei durch einen neuen Build ersetzt wurde).
BUILD=${LDC_BUILD:-$HOME/ldcbuild}
found=""
for p in /proc/[0-9]*; do
  case "$(readlink "$p/exe" 2>/dev/null)" in "$BUILD/qmlui/qlcplus5"*) found="$found ${p#/proc/}";; esac
done
[ -n "$found" ] || { echo "nichts zu beenden"; exit 0; }
kill $found 2>/dev/null
for i in 1 2 3 4 5 6 7 8 9 10; do
  alive=""; for P in $found; do [ -d "/proc/$P" ] && alive="$alive $P"; done
  [ -z "$alive" ] && break; sleep 0.5
done
[ -n "$alive" ] && kill -9 $alive 2>/dev/null
echo "beendet:$found"
