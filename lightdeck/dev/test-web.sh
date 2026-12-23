#!/bin/sh
# Browser-Test der Weboberfläche gegen den lokalen Build: frisches Test-Home (mit einer Gerätedatei in der Benutzerbibliothek),
# starten, warten, testen, beenden. Aufruf: sh lightdeck/dev/test-web.sh [bild.png]
# Langsamen Rechner (CI, alter Pi/Tablet) nachstellen – dort zeigen sich Wettläufe:
#   LDC_SLOW=3 LDC_CPU_THROTTLE=4 taskset -c 0 sh lightdeck/dev/test-web.sh   (dazu evtl. Last auf Kern 0: taskset -c 0 sh -c 'while :; do :; done' &)
cd "$(dirname "$0")/../.."
REPO=$PWD
sh lightdeck/dev/stop.sh >/dev/null
H="$HOME/ldctest-web-$(date +%s)"
mkdir -p "$H/.qlcplus/fixtures"
cp resources/fixtures/Eurolite/EuroLite-LED-Super-Strobe-ABL.qxf "$H/.qlcplus/fixtures/"
cp resources/fixtures/Clay_Paky/Clay-Paky-Pin-Scan.qxf "$H/.qlcplus/fixtures/"   # Moving Head für EFX-Tests
cp resources/fixtures/Eurolite/Eurolite-Led-Theatre-36x3W-CW-WW.qxf "$H/.qlcplus/fixtures/"   # Dimmer + Warm-/Kaltweiß (Kanalgruppe mit festen Werten)
cp resources/fixtures/Generic/Generic-Generic-RGBW.qxf resources/fixtures/Stairville/Stairville-LED-PAR-36-COB-RGBW-12W.qxf "$H/.qlcplus/fixtures/"   # Gerät ersetzen
mkdir -p "$H/.qlcplus/rgbscripts" && cp resources/rgbscripts/*.js "$H/.qlcplus/rgbscripts/"   # lokal fehlen die System-Skripte
# Netzwerk- und Loopback-Ausgänge (sofern gebaut) – für Tests mit mehreren Ausgängen je Universe (wie im Paket)
for P in artnet/src/libartnet.so E1.31/libe131.so loopback/src/libloopback.so; do
  P="${LDC_BUILD:-$HOME/ldcbuild}/plugins/$P"
  if [ -f "$P" ]; then mkdir -p "$H-plugins" && ln -sf "$P" "$H-plugins/"; export LDC_PLUGIN_DIR="$H-plugins"; fi
done
LDC_HOME="$H" LDC_ADMIN_PASSWORD=ldc-test-admin sh lightdeck/dev/run.sh -w > "$H.log" 2>&1 &
for i in $(seq 1 60); do
  node -e "fetch('http://127.0.0.1:9999/app/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
LDC_ADMIN_PASSWORD=ldc-test-admin node "$REPO/lightdeck/tests/web_live.test.mjs" "$@"
rc=$?
sh "$REPO/lightdeck/dev/stop.sh" >/dev/null
[ $rc -ne 0 ] && echo "Protokoll: $H.log"
exit $rc
