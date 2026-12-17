#!/bin/sh
# Belastungstest Rückgängig/Abläufe gegen den lokalen Build (siehe stress-undo.mjs). Prüft den Heap mit glibc-Prüfungen.
#   sh lightdeck/dev/stress-undo.sh [Sekunden]            Standard 600 s
#   LDC_GDB=~/gdbroot/gdb.sh sh lightdeck/dev/stress-undo.sh 600   unter gdb: bei einem Absturz Backtrace aller Threads
# Ergebnis: „OK …“ und Server lebt noch, sonst Protokoll (mit Backtrace) unter ~/ldcstress-*.log
cd "$(dirname "$0")/../.."
REPO=$PWD
SECS=${1:-600}
sh lightdeck/dev/stop.sh >/dev/null
H="$HOME/ldcstress-$(date +%s)"
mkdir -p "$H"
# Heap-Prüfungen von glibc (ab 2.34 nur mit libc_malloc_debug), frei gegebener Speicher wird überschrieben
DBG=$(ls /lib/x86_64-linux-gnu/libc_malloc_debug.so.0 /usr/lib/x86_64-linux-gnu/libc_malloc_debug.so.0 2>/dev/null | head -1)
if [ -n "$LDC_GDB" ]; then
  cat > "$H/gdb.cmd" <<EOF
set pagination off
set confirm off
handle SIGPIPE nostop noprint pass
${DBG:+set environment LD_PRELOAD=$DBG}
set environment MALLOC_CHECK_=3
set environment MALLOC_PERTURB_=165
run
thread apply all bt 30
EOF
  export LDC_WRAP="$LDC_GDB -batch -x $H/gdb.cmd --args"
else
  [ -n "$DBG" ] && export LD_PRELOAD="$DBG"
  export MALLOC_CHECK_=3 MALLOC_PERTURB_=165
fi
LDC_HOME="$H" sh lightdeck/dev/run.sh -w > "$H.log" 2>&1 &
unset LD_PRELOAD
for i in $(seq 1 90); do
  node -e "fetch('http://127.0.0.1:9999/app/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
LDC_STRESS_SECONDS=$SECS node "$REPO/lightdeck/dev/stress-undo.mjs"
rc=$?
sleep 1
# Exit-Status von grep (nicht von head): sonst galt jeder Lauf als Fehler
PAT="malloc\|corrupt\|double free\|SIGSEGV\|SIGABRT\|Program received\|free():"
grep -q "$PAT" "$H.log" && { grep -n "$PAT" "$H.log" | head -20; rc=1; }
sh "$REPO/lightdeck/dev/stop.sh" >/dev/null
sleep 2
echo "Protokoll: $H.log"
exit $rc
