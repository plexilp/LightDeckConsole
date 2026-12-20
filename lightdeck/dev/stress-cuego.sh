#!/bin/sh
# Belastungstest „Weiter“ während Autospeichern (siehe stress-cuego.mjs): Server mit offenem Zugang, Autosave-Ruhezeit 150 ms.
#   sh lightdeck/dev/stress-cuego.sh [Sekunden]   Standard 60 s
cd "$(dirname "$0")/../.."
REPO=$PWD
SECS=${1:-60}
sh lightdeck/dev/stop.sh >/dev/null
H="$HOME/ldcstress-cuego-$(date +%s)"
mkdir -p "$H"
LDC_AUTOSAVE_QUIET_MS=150 LDC_HOME="$H" sh lightdeck/dev/run.sh -w > "$H.log" 2>&1 &
for i in $(seq 1 90); do
  node -e "fetch('http://127.0.0.1:9999/app/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
LDC_STRESS_SECONDS=$SECS node "$REPO/lightdeck/dev/stress-cuego.mjs"
rc=$?
sh "$REPO/lightdeck/dev/stop.sh" >/dev/null
echo "Protokoll: $H.log"
exit $rc
