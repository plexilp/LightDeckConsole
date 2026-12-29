#!/bin/sh
# API-v2-Test gegen den lokalen Build: frisches Test-Home (mit einer Gerätedatei in der Benutzerbibliothek),
# starten, warten, testen, beenden. Aufruf: sh lightdeck/dev/test-api.sh
cd "$(dirname "$0")/../.."
REPO=$PWD
sh lightdeck/dev/stop.sh >/dev/null
H="$HOME/ldctest-run-$(date +%s)"
mkdir -p "$H/.qlcplus/fixtures"
cp resources/fixtures/Eurolite/EuroLite-LED-Super-Strobe-ABL.qxf "$H/.qlcplus/fixtures/"
cp resources/fixtures/Clay_Paky/Clay-Paky-Pin-Scan.qxf "$H/.qlcplus/fixtures/"   # Moving Head für EFX-Tests
cp resources/fixtures/Generic/Generic-Generic-RGBW.qxf resources/fixtures/Stairville/Stairville-LED-PAR-36-COB-RGBW-12W.qxf "$H/.qlcplus/fixtures/"   # Gerät ersetzen
mkdir -p "$H/.qlcplus/rgbscripts" && cp resources/rgbscripts/*.js "$H/.qlcplus/rgbscripts/"   # lokal fehlen die System-Skripte
mkdir -p "$H/.qlcplus/modifierstemplates" && cp resources/modifierstemplates/*.qxmt "$H/.qlcplus/modifierstemplates/"   # Kennlinien
# Update-Test: build.json einer „alten“ Fassung, Ersatz-Server für GitHub/Portainer startet der Test auf Port 9988
[ -f lightdeck/web/build.json ] || { printf '{"commit":"alt0000","date":"2026-01-01T00:00:00Z","channel":"entwicklungsstand"}\n' > lightdeck/web/build.json; RM_BUILD=1; }
LDC_KEYPAD_DIR="$H-keypad"; . lightdeck/tests/fake-keypad.sh   # Ersatz-Numpad (FIFO)
# Ausgang „Smart Home“ (sofern gebaut: build.sh smarthome) – nur dieses Plugin dazuladen; Hue-Attrappe startet smarthome.test.mjs
SH_PLUGIN="${LDC_BUILD:-$HOME/ldcbuild}/plugins/smarthome/src/libsmarthome.so"
if [ -f "$SH_PLUGIN" ]; then mkdir -p "$H-plugins" && ln -sf "$SH_PLUGIN" "$H-plugins/"; export LDC_PLUGIN_DIR="$H-plugins"; fi
# Netzwerk- und Loopback-Ausgänge (sofern gebaut) – für Tests mit mehreren Ausgängen je Universe (KONZEPT-QLC-KOMPATIBILITAET K2)
for P in artnet/src/libartnet.so E1.31/libe131.so loopback/src/libloopback.so; do
  P="${LDC_BUILD:-$HOME/ldcbuild}/plugins/$P"
  if [ -f "$P" ]; then mkdir -p "$H-plugins" && ln -sf "$P" "$H-plugins/"; export LDC_PLUGIN_DIR="$H-plugins"; fi
done
export LDC_SMARTHOME_TEST=1 LDC_SMARTHOME_MDNS=127.0.0.1:9445 LDC_SMARTHOME_MDNS_MS=800 LDC_SMARTHOME_HUE_STREAM_PORT=9444 LDC_SMARTHOME_GRACE_MS=1500
export LDC_SMARTHOME_FILE="$H/.qlcplus/lightdeck-smarthome.json"
LDC_UPDATE_BASE=http://127.0.0.1:9988 LDC_UPDATE_WEBHOOK=http://127.0.0.1:9988/hook \
LDC_HISTORY_MAX=60 LDC_PRESENT_BLOCK_MS=2000 LDC_HOME="$H" LDC_ADMIN_PASSWORD=ldc-test-admin LDC_AUTOSAVE_TICK_MS=500 LDC_AUTOSAVE_QUIET_MS=1500 LDC_AUTOSAVE_MAX_MS=3500 LDC_SCHEDULE_TICK_MS=500 LDC_HEALTH_TICK_MS=300 sh lightdeck/dev/run.sh -w > "$H.log" 2>&1 &
for i in $(seq 1 60); do
  node -e "fetch('http://127.0.0.1:9999/app/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
# MCP (KI-Assistent) zuerst: api_v2.test.mjs endet mit einer Sperre nach Fehlversuchen
cd "$REPO/lightdeck/tests" && node colorcore.test.mjs && node presentmatch.test.mjs && node slidemap.test.mjs && node colorsample.test.mjs && node scenecolor.test.mjs && node autolayout.test.mjs && node healthcheck.test.mjs && node moodpacks.test.mjs && node smartlamp.test.mjs && node seqgen.test.mjs && node audioanalysis.test.mjs && node qlcexport.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node mcp.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node mcp_write.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node mcp_view.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node smarthome.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin LDC_TLS_DIR_CHECK="$H/.qlcplus/lightdeck-tls" node https_builtin.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node operator_remote.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node templates_history.test.mjs && LDC_ADMIN_PASSWORD=ldc-test-admin node present_follow.test.mjs && LDC_UPDATE_TEST_PORT=9988 LDC_ADMIN_PASSWORD=ldc-test-admin LDC_EXPECT_LIBRARY=1 node api_v2.test.mjs
rc=$?
sh "$REPO/lightdeck/dev/stop.sh" >/dev/null
[ -n "$RM_BUILD" ] && rm -f "$REPO/lightdeck/web/build.json"
[ $rc -ne 0 ] && echo "Protokoll: $H.log"
# zweiter Lauf: Neuinstallation ohne LDC_ADMIN_PASSWORD (offener Zugang)
H2="$H-offen"; mkdir -p "$H2"
cd "$REPO" && LDC_HOME="$H2" LDC_ALLOWED_HOSTS=.firma.example,licht.example.org sh lightdeck/dev/run.sh -w > "$H2.log" 2>&1 &
for i in $(seq 1 60); do
  node -e "fetch('http://127.0.0.1:9999/app/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
cd "$REPO/lightdeck/tests" && LDC_ALLOWED_HOSTS=.firma.example,licht.example.org node auth_open.test.mjs
rc2=$?
sh "$REPO/lightdeck/dev/stop.sh" >/dev/null
[ $rc2 -ne 0 ] && echo "Protokoll: $H2.log"
[ $rc -ne 0 ] && exit $rc
exit $rc2
