#!/usr/bin/env bash
# LightDeck Console (Fork von QLC+) auf dem Raspberry Pi (64 Bit) oder einem Debian-/Ubuntu-PC installieren und aktualisieren.
# Neue Datei für LightDeck Console (Apache-2.0). Lädt die fertigen, getesteten Pakete von GitHub – auf dem Pi wird nichts kompiliert.
#
# Erstinstallation (am Pi im Terminal oder per SSH, als normaler Benutzer):
#   curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
# Danach aktualisieren:
#   lightdeck-update
#
# Optionen (sonst wird bei der Erstinstallation gefragt):
#   --stabil | --entwicklung     welche Fassung („Stabil“ = freigegeben, „Entwicklung“ = neuester getesteter Stand)
#   --kiosk | --kein-kiosk       Bildschirm am Pi zeigt nach dem Start LightDeck im Vollbild (Touch-Display als Lichtpult)
#   --vnc | --kein-vnc           VNC einschalten (Fernzugriff auf den Bildschirm des Pi, z. B. mit RealVNC Viewer)
#   --vnc-browser | --kein-vnc-browser   Bildschirm des Pi im Browser (noVNC über https://<pi>:6080, auch ohne angeschlossenen Monitor)
#   --bildschirm-aus | --bildschirm-an   Bildschirm bei Nichtbenutzung abschalten (aufwecken durch Antippen) oder immer an
#   --auto-update | --kein-auto-update   jede Nacht um 3:30 automatisch aktualisieren
#   --https-443 | --kein-https-443       LightDeck darf Port 443 öffnen (eingebautes HTTPS ohne „:9443“ in der Adresse;
#                                        Dienst bekommt CAP_NET_BIND_SERVICE). Standard: nein. Port stellt man in der App um.
#   --ja                         alle Fragen mit der Empfehlung beantworten (ohne Rückfragen)
#   --probelauf                  nur anzeigen, was passieren würde (nichts wird geladen, installiert oder geändert)
set -euo pipefail

REPO="plexilp/LightDeckConsole"
USER="${USER:-$(id -un)}"
CONF_DIR="$HOME/.config/lightdeck"
CONF="$CONF_DIR/installation.conf"
SELF_URL_BASE="https://github.com/$REPO/releases/download"

say()  { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31mFEHLER: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "Bitte als normaler Benutzer starten (nicht mit sudo) – das Skript fragt selbst nach dem Passwort."

# ---------------------------------------------------------------- Einstellungen: gespeicherte, dann Optionen
KANAL="" KIOSK="" VNC="" VNCWEB="" BLANK="" AUTO="" H443="" DESKSYM="" JA=0 CHANGE=0 PROBE=0
[ -f "$CONF" ] && . "$CONF"
ERST=1; [ -f "$CONF" ] && ERST=0
for a in "$@"; do
  case "$a" in
    --stabil) KANAL=stabil ;; --entwicklung) KANAL=entwicklungsstand ;;
    --kiosk) KIOSK=ja; CHANGE=1 ;; --kein-kiosk) KIOSK=nein; CHANGE=1 ;;
    --vnc) VNC=ja; CHANGE=1 ;; --kein-vnc) VNC=nein; CHANGE=1 ;;
    --vnc-browser) VNCWEB=ja; VNC=ja; CHANGE=1 ;; --kein-vnc-browser) VNCWEB=nein; CHANGE=1 ;;
    --bildschirm-aus) BLANK=ja; CHANGE=1 ;; --bildschirm-an) BLANK=nein; CHANGE=1 ;;
    --auto-update) AUTO=ja; CHANGE=1 ;; --kein-auto-update) AUTO=nein; CHANGE=1 ;;
    --https-443) H443=ja ;; --kein-https-443) H443=nein ;;
    --desktop-symbole) DESKSYM=neu ;;
    --ja) JA=1 ;;
    --probelauf) PROBE=1 ;;
    *) die "Unbekannte Option: $a" ;;
  esac
done

# Probelauf: Befehle mit Systemänderung nur anzeigen
if [ "$PROBE" = 1 ]; then
  SUDO() { printf '  [probelauf] sudo %s\n' "$*"; [ "$1" = tee ] && cat >/dev/null; return 0; }
  LADEN() { printf '  [probelauf] laden %s\n' "${@: -1}"; }
  schreiben() { printf '  [probelauf] schreiben %s\n' "$1"; cat >/dev/null; }
else
  SUDO() { sudo "$@"; }
  LADEN() { curl "$@"; }
  schreiben() { mkdir -p "$(dirname "$1")"; cat > "$1"; }
fi
[ "$PROBE" = 1 ] || command -v sudo >/dev/null || die "sudo fehlt."
[ "$ERST" = 1 ] && CHANGE=1   # Einrichtung (Kiosk, VNC, Bildschirm, Auto-Update) nur bei Erstinstallation oder per Option

# Rückfragen nur bei der Erstinstallation und wenn ein Terminal da ist (auch bei „curl … | bash“ über /dev/tty)
frage() { # frage VAR "Text" Empfehlung(ja/nein)
  local var=$1 text=$2 def=$3 ant
  [ -n "${!var}" ] && return
  if [ "$JA" = 1 ] || [ ! -r /dev/tty ]; then printf -v "$var" '%s' "$def"; return; fi
  local hint="[J/n]"; [ "$def" = nein ] && hint="[j/N]"
  read -r -p "$text $hint " ant </dev/tty || ant=""
  case "${ant,,}" in j|ja|y|yes) printf -v "$var" ja ;; n|nein|no) printf -v "$var" nein ;; *) printf -v "$var" '%s' "$def" ;; esac
}

# ---------------------------------------------------------------- System prüfen
ARCH=$(dpkg --print-architecture)
. /etc/os-release
CODENAME="${VERSION_CODENAME:-}"
case "$ARCH" in arm64|amd64) ;; *) die "Nur 64-Bit-Systeme (arm64/amd64), hier: $ARCH. Beim Raspberry Pi bitte Raspberry Pi OS (64-bit) installieren." ;; esac
case "$CODENAME" in
  bookworm|trixie) ;;
  noble|jammy) CODENAME=bookworm; echo "Ubuntu erkannt – nutze die Pakete für Debian 12 (bookworm), ohne Gewähr." ;;
  *) die "Nicht unterstütztes System: ${PRETTY_NAME:-?}. Unterstützt: Raspberry Pi OS / Debian 12 (bookworm) und 13 (trixie)." ;;
esac
DESKTOP=0
if { command -v chromium >/dev/null || command -v chromium-browser >/dev/null; } \
   && { [ -d /usr/share/xsessions ] || [ -d /usr/share/wayland-sessions ]; }; then DESKTOP=1; fi
PI=0; grep -qi "raspberry" /proc/device-tree/model 2>/dev/null && PI=1
# Bildschirm angeschlossen? (HDMI/DSI meldet „connected“)
MONITOR=0; grep -qs "^connected" /sys/class/drm/*/status && MONITOR=1

if [ "$ERST" = 1 ]; then
  say "LightDeck Console installieren"
  echo "System: ${PRETTY_NAME:-?} ($ARCH)$( [ $PI = 1 ] && printf ', %s' "$(tr -d '\0' </proc/device-tree/model)")"
fi

# Kanal: „Stabil“, sobald es ihn gibt; sonst der Entwicklungsstand
if [ -z "$KANAL" ]; then
  if curl -fsIL -o /dev/null "$SELF_URL_BASE/stabil/lightdeck-installieren.sh" 2>/dev/null; then KANAL=stabil; else KANAL=entwicklungsstand; fi
fi
if [ "$ERST" = 1 ]; then
  if [ "$DESKTOP" = 1 ]; then
    frage KIOSK "Soll der Bildschirm am Pi nach dem Start LightDeck im Vollbild zeigen (Touch-Display als Lichtpult)?" ja
    frage BLANK "Bildschirm nach 10 Minuten ohne Bedienung abschalten (Antippen weckt ihn)?" ja
  fi
  if [ "$PI" = 1 ] && [ "$DESKTOP" = 1 ]; then
    def=nein; [ "$MONITOR" = 0 ] && def=ja
    frage VNCWEB "Bildschirm des Pi im Browser zeigen (VNC im Browser, https://$(hostname).local:6080)?" "$def"
    [ "$VNCWEB" = ja ] && VNC=ja
  fi
  [ "$PI" = 1 ] && frage VNC "VNC einschalten, um den Bildschirm des Pi vom PC aus zu sehen und zu bedienen?" ja
  frage AUTO "Jede Nacht um 3:30 automatisch auf die neueste Fassung aktualisieren?" nein
  frage H443 "Darf LightDeck für HTTPS Port 443 nutzen (Adresse ohne „:9443“; HTTPS selbst schaltet man in der App ein)?" nein
fi
KIOSK=${KIOSK:-nein} BLANK=${BLANK:-} VNC=${VNC:-nein} VNCWEB=${VNCWEB:-nein} AUTO=${AUTO:-nein} H443=${H443:-nein}

# ---------------------------------------------------------------- Pakete laden und installieren
say "Pakete laden ($KANAL, $CODENAME, $ARCH)"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
BASE="$SELF_URL_BASE/$KANAL"
LADEN -fL --progress-bar -o "$TMP/lightdeck-console-data_all.deb" "$BASE/lightdeck-console-data_${CODENAME}_all.deb"
LADEN -fL --progress-bar -o "$TMP/lightdeck-console_$ARCH.deb" "$BASE/lightdeck-console_${CODENAME}_$ARCH.deb"
if [ "$PROBE" = 1 ]; then NEU="(neueste)"; else NEU=$(dpkg-deb -f "$TMP/lightdeck-console_$ARCH.deb" Version); fi
ALT=$(dpkg-query -W -f='${Version}' lightdeck-console 2>/dev/null || true)
if [ "$NEU" = "$ALT" ]; then
  ok "Schon die neueste Fassung installiert ($NEU)."
else
  say "Installieren ${ALT:+($ALT → )}$NEU"
  SUDO apt-get update -qq || true
  SUDO apt-get install -y "$TMP/lightdeck-console-data_all.deb" "$TMP/lightdeck-console_$ARCH.deb"
  ok "Pakete installiert."
fi

# Update-Befehl: dieses Skript als /usr/local/bin/lightdeck-update (immer die Fassung zum installierten Kanal)
LADEN -fsSL -o "$TMP/lightdeck-update" "$BASE/lightdeck-installieren.sh" && SUDO install -m 755 "$TMP/lightdeck-update" /usr/local/bin/lightdeck-update

# Befehl „lightdeck“: alles am Pi mit einem Befehl (Hilfe: lightdeck hilfe) – wird bei jeder Installation und jedem Update erneuert
cat > "$TMP/lightdeck" <<'LDCCLI'
#!/usr/bin/env bash
# LightDeck Console – ein Befehl für alles am Pi: starten, stoppen, aktualisieren, Einstellungen, deinstallieren.
# Neue Datei für LightDeck Console (Apache-2.0), angelegt von lightdeck-installieren.sh. Übersicht: lightdeck hilfe
set -uo pipefail
U="$(id -un)"
HOMEDIR=$(getent passwd "$U" | cut -d: -f6)
SVC="lightdeck-console@$U"
CONF="$HOMEDIR/.config/lightdeck/installation.conf"
UPD=/usr/local/bin/lightdeck-update
fett()   { printf '\033[1m%s\033[0m\n' "$*"; }
ok()     { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
fehler() { printf '\033[1;31mFEHLER: %s\033[0m\n' "$*" >&2; exit 1; }
[ "$(id -u)" -ne 0 ] || fehler "Bitte ohne sudo aufrufen – der Befehl fragt selbst nach dem Passwort, wenn nötig."

hilfe() { cat <<'TXT'
LightDeck Console – Befehle am Pi            (Aufruf ohne sudo)

  lightdeck status              Läuft LightDeck? Fassung, Adressen, Einstellungen
  lightdeck adresse             Adressen für Handy, Tablet und PC
  lightdeck version             installierte Fassung

  lightdeck start               LightDeck starten
  lightdeck stopp               LightDeck anhalten (startet beim nächsten Einschalten wieder)
  lightdeck neustart            LightDeck neu starten
  lightdeck autostart an|aus    mit dem Pi starten (Standard: an)
  lightdeck protokoll           Protokoll live anzeigen (Strg+C beendet)

  lightdeck update              neueste Fassung holen (Projekte bleiben erhalten)
  lightdeck fassung stabil      künftig nur freigegebene Fassungen
  lightdeck fassung entwicklung künftig den neuesten getesteten Stand

  lightdeck kiosk an|aus        Bildschirm am Pi zeigt den Kiosk im Vollbild (nur Kacheln)
  lightdeck kiosk neu           Kiosk auf dem Bildschirm neu öffnen (z. B. nach Alt+F4)
  lightdeck bildschirm-aus an|aus   Bildschirm nach 10 Min. ohne Bedienung abschalten
  lightdeck vnc an|aus          VNC (Bildschirm des Pi vom PC aus, z. B. RealVNC Viewer)
  lightdeck vnc-browser an|aus  Bildschirm des Pi im Browser (https://<pi>.local:6080)
  lightdeck auto-update an|aus  jede Nacht um 3:30 automatisch aktualisieren
  lightdeck https-443 an|aus    LightDeck darf Port 443 für HTTPS öffnen (HTTPS: App › Einstellungen › System)
  lightdeck einstellungen       gespeicherte Einstellungen anzeigen
  lightdeck desktop-symbole     Symbole auf dem Desktop des Pi (neu) anlegen

  lightdeck deinstallieren      LightDeck entfernen (Projekte bleiben erhalten)
  lightdeck deinstallieren --alles   zusätzlich Projekte und Einstellungen löschen
  lightdeck hilfe               diese Übersicht

Nach „kiosk“ oder „vnc“ einmal neu starten:  sudo reboot
Welche Layouts der Kiosk zeigt: in der App Layout wählen, dann ☰ › „Für den Kiosk freigeben“.
Beliebige Einstellung testen ohne Änderung:  lightdeck update --probelauf
TXT
}
# an/aus-Schalter → Option von lightdeck-update
schalter() { # schalter WERT OPTION_AN OPTION_AUS NAME
  case "${1:-}" in
    an|ein|ja|on) "$UPD" "$2" ;;
    aus|nein|off) "$UPD" "$3" ;;
    *) fehler "Bitte „an“ oder „aus“ angeben, z. B.: lightdeck $4 an" ;;
  esac
}
adressen() {
  local ip; ip=$(hostname -I 2>/dev/null | awk '{print $1}')
  echo "  http://$(hostname).local:9999/app/"
  [ -n "$ip" ] && echo "  http://$ip:9999/app/"
  # eingebautes HTTPS (App › Einstellungen › System › HTTPS): Adresse und Zertifikat-Seite
  local hj="$HOMEDIR/.qlcplus/lightdeck-tls/https.json" hp
  if [ -r "$hj" ] && grep -q '"enabled": *true' "$hj"; then
    hp=$(sed -n 's/.*"port": *\([0-9]*\).*/\1/p' "$hj" | head -1)
    echo "  https://$(hostname).local:${hp:-9443}/app/   (Zertifikat einmal je Gerät: http://$(hostname).local:9999/zertifikat)"
  fi
  if systemctl is-active --quiet lightdeck-novnc.service 2>/dev/null; then echo "  Bildschirm des Pi: https://$(hostname).local:6080"; fi
}
pult_neu() {
  [ -x /usr/local/bin/lightdeck-kiosk ] || fehler "Der Kiosk im Vollbild ist nicht eingerichtet – erst: lightdeck kiosk an"
  pkill -f 'lightdeck/kiosk-' 2>/dev/null; sleep 1
  local rt="/run/user/$(id -u)" w=""
  for x in wayland-0 wayland-1; do [ -S "$rt/$x" ] && { w=$x; break; }; done
  if [ -n "$w" ]; then WAYLAND_DISPLAY=$w XDG_RUNTIME_DIR=$rt nohup /usr/local/bin/lightdeck-kiosk >/dev/null 2>&1 &
  else DISPLAY=:0 nohup /usr/local/bin/lightdeck-kiosk >/dev/null 2>&1 &
  fi
  ok "Kiosk wird auf dem Bildschirm des Pi geöffnet."
}
status() {
  fett "LightDeck Console"
  if systemctl is-active --quiet "$SVC"; then ok "läuft ($SVC)"; else printf '\033[1;31m✘ läuft nicht\033[0m (starten: lightdeck start)\n'; fi
  systemctl is-enabled --quiet "$SVC" 2>/dev/null && echo "  startet mit dem Pi: ja" || echo "  startet mit dem Pi: nein (lightdeck autostart an)"
  echo "  Fassung: $(dpkg-query -W -f='${Version}' lightdeck-console 2>/dev/null || echo unbekannt)"
  echo; fett "Adressen"; adressen
  if [ -f "$CONF" ]; then
    # shellcheck disable=SC1090
    . "$CONF"
    echo; fett "Einstellungen"
    echo "  Fassung (Kanal):        ${KANAL:-?}"
    echo "  Kiosk im Vollbild:      ${KIOSK:-?}"
    echo "  Bildschirm abschalten:  ${BLANK:-?}"
    echo "  VNC:                    ${VNC:-?}"
    echo "  VNC im Browser:         ${VNCWEB:-?}"
    echo "  Auto-Update:            ${AUTO:-?}"
    echo "  HTTPS auf Port 443:     ${H443:-nein}"
  fi
}
deinstallieren() {
  local alles=0; [ "${1:-}" = "--alles" ] && alles=1
  fett "LightDeck Console deinstallieren"
  echo "Entfernt: Programm, Dienst, Kiosk im Vollbild, VNC im Browser, Auto-Update und den Befehl „lightdeck“."
  if [ "$alles" = 1 ]; then
    echo "Zusätzlich gelöscht: ~/.config/lightdeck und ~/.qlcplus (Projekte, eigene Geräte, Einstellungen –"
    echo "auch die eines anderen QLC+ auf diesem Pi). Vorher sichern: in der App ☰ › Projekte › „Sicherung des Geräts“."
  else
    echo "Projekte und Einstellungen in ~/.qlcplus und ~/.config/lightdeck bleiben erhalten."
  fi
  local a; read -r -p "Wirklich deinstallieren? Zum Bestätigen „ja“ eingeben: " a </dev/tty || a=""
  [ "$a" = ja ] || { echo "Abgebrochen."; exit 0; }
  if [ "$alles" = 1 ]; then
    read -r -p "Projekte und Einstellungen endgültig löschen? Zum Bestätigen „ALLES LÖSCHEN“ eingeben: " a </dev/tty || a=""
    [ "$a" = "ALLES LÖSCHEN" ] || { echo "Abgebrochen – nichts gelöscht."; exit 0; }
  fi
  pkill -f 'lightdeck/kiosk-' 2>/dev/null || true
  sudo systemctl disable --now "$SVC" 2>/dev/null || true
  sudo systemctl disable --now lightdeck-novnc.service lightdeck-update.timer lightdeck-wifi-powersave.service 2>/dev/null || true
  sudo apt-get remove -y lightdeck-console lightdeck-console-data || true
  rm -f "$HOMEDIR/.config/autostart/lightdeck-kiosk.desktop" "$HOMEDIR/.local/share/applications/lightdeck-console.desktop"
  local desk; desk=$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOMEDIR/Desktop")
  rm -f "$desk"/lightdeck-app.desktop "$desk"/lightdeck-pult.desktop "$desk"/lightdeck-kiosk.desktop "$desk"/lightdeck-befehle.desktop "$desk"/lightdeck-update.desktop "$desk"/lightdeck-neustart.desktop
  rm -f "$HOMEDIR/.local/share/applications"/lightdeck-app.desktop "$HOMEDIR/.local/share/applications"/lightdeck-pult.desktop "$HOMEDIR/.local/share/applications"/lightdeck-kiosk.desktop \
    "$HOMEDIR/.local/share/applications"/lightdeck-befehle.desktop "$HOMEDIR/.local/share/applications"/lightdeck-update.desktop \
    "$HOMEDIR/.local/share/applications"/lightdeck-neustart.desktop
  rm -rf "$HOMEDIR/.config/lightdeck/app-browser"
  sudo rm -f /etc/systemd/system/lightdeck-wifi-powersave.service /etc/NetworkManager/conf.d/50-lightdeck-wifi-powersave.conf
  sudo rm -rf /etc/systemd/system/lightdeck-console@.service.d
  sudo rm -f /etc/systemd/system/lightdeck-novnc.service /etc/systemd/system/lightdeck-update.service /etc/systemd/system/lightdeck-update.timer \
    /etc/polkit-1/rules.d/50-lightdeck-update.rules /etc/sudoers.d/lightdeck-update
  sudo rm -rf /opt/lightdeck /etc/lightdeck
  sudo systemctl daemon-reload
  if [ "$alles" = 1 ]; then rm -rf "$HOMEDIR/.config/lightdeck" "$HOMEDIR/.qlcplus"; ok "Projekte und Einstellungen gelöscht."
  else rm -f "$CONF"; fi
  sudo rm -f /usr/local/bin/lightdeck-update /usr/local/bin/lightdeck-kiosk /usr/local/bin/lightdeck
  ok "LightDeck Console ist deinstalliert. Neu installieren: siehe https://github.com/plexilp/LightDeckConsole"
}

cmd="${1:-hilfe}"; [ $# -gt 0 ] && shift
case "$cmd" in
  hilfe|help|-h|--help) hilfe ;;
  status) status ;;
  adresse|adressen) adressen ;;
  version|--version) dpkg-query -W -f='${Version}\n' lightdeck-console 2>/dev/null || echo "nicht installiert" ;;
  start) sudo systemctl start "$SVC" && ok "LightDeck läuft." ;;
  stopp|stop) sudo systemctl stop "$SVC" && ok "LightDeck angehalten (startet beim nächsten Einschalten des Pi wieder; dauerhaft: lightdeck autostart aus)." ;;
  neustart|restart) sudo systemctl restart "$SVC" && ok "LightDeck neu gestartet." ;;
  autostart)
    case "${1:-}" in an|ein|ja|on) sudo systemctl enable "$SVC" && ok "Startet mit dem Pi." ;;
      aus|nein|off) sudo systemctl disable "$SVC" && ok "Startet nicht mehr mit dem Pi (lightdeck start startet es von Hand)." ;;
      *) fehler "Bitte „an“ oder „aus“ angeben: lightdeck autostart an" ;; esac ;;
  protokoll|log|logs) journalctl -u "$SVC" -f ;;
  update|aktualisieren) "$UPD" "$@" ;;
  fassung|kanal)
    case "${1:-}" in stabil) "$UPD" --stabil ;; entwicklung|entwicklungsstand) "$UPD" --entwicklung ;;
      *) fehler "Bitte „stabil“ oder „entwicklung“ angeben: lightdeck fassung stabil" ;; esac ;;
  kiosk|pult) if [ "${1:-}" = neu ]; then pult_neu; else schalter "${1:-}" --kiosk --kein-kiosk kiosk; fi ;;
  bildschirm-aus) schalter "${1:-}" --bildschirm-aus --bildschirm-an bildschirm-aus ;;
  vnc) schalter "${1:-}" --vnc --kein-vnc vnc ;;
  vnc-browser) schalter "${1:-}" --vnc-browser --kein-vnc-browser vnc-browser ;;
  auto-update) schalter "${1:-}" --auto-update --kein-auto-update auto-update ;;
  https-443) schalter "${1:-}" --https-443 --kein-https-443 https-443 ;;
  einstellungen) [ -f "$CONF" ] && grep -v '^#' "$CONF" || echo "Keine Einstellungen gefunden ($CONF)." ;;
  desktop-symbole) "$UPD" --desktop-symbole ;;
  deinstallieren|uninstall) deinstallieren "$@" ;;
  *) fehler "Unbekannter Befehl „$cmd“ – „lightdeck hilfe“ zeigt alle Befehle." ;;
esac
LDCCLI
SUDO install -m 755 "$TMP/lightdeck" /usr/local/bin/lightdeck

# ---------------------------------------------------------------- Dienst (läuft ohne Fenster, startet mit dem Pi)
SVC="lightdeck-console@$USER"
if systemctl is-enabled --quiet "$SVC" 2>/dev/null; then
  [ "$NEU" != "$ALT" ] && { SUDO systemctl restart "$SVC"; ok "Dienst neu gestartet."; }
else
  # ein vorher gestartetes QLC+ würde Port 9999 belegen
  if command -v pgrep >/dev/null && { pgrep -x qlcplus5 >/dev/null || pgrep -x qlcplus >/dev/null; }; then
    echo "Hinweis: Es läuft bereits ein QLC+ (Port 9999). Bitte beenden, falls LightDeck nicht erreichbar ist."
  fi
  SUDO systemctl enable --now "$SVC"
  ok "Dienst eingeschaltet: startet ab jetzt mit dem Pi."
fi

# ---------------------------------------------------------------- Port 443 für das eingebaute HTTPS (nur auf Wunsch)
# Ports unter 1024 darf ein normaler Benutzer nicht öffnen. Mit --https-443 bekommt nur der Dienst genau dieses eine Recht
# (CAP_NET_BIND_SERVICE), sonst keins. HTTPS selbst und den Port stellt man in der App ein (Einstellungen › System › HTTPS).
DROPIN_DIR=/etc/systemd/system/lightdeck-console@.service.d
DROPIN="$DROPIN_DIR/50-https-443.conf"
if [ "$H443" = ja ] && [ ! -f "$DROPIN" ]; then
  SUDO mkdir -p "$DROPIN_DIR"
  printf '# LightDeck Console: Port 443 für das eingebaute HTTPS erlauben (lightdeck-update --https-443)\n[Service]\nAmbientCapabilities=CAP_NET_BIND_SERVICE\n' \
    | SUDO tee "$DROPIN" >/dev/null
  SUDO systemctl daemon-reload
  SUDO systemctl restart "$SVC"
  ok "LightDeck darf Port 443 öffnen. In der App: Einstellungen › System › HTTPS › Port 443."
elif [ "$H443" = nein ] && [ -f "$DROPIN" ]; then
  SUDO rm -f "$DROPIN"
  SUDO systemctl daemon-reload
  SUDO systemctl restart "$SVC"
  ok "Port 443 nicht mehr erlaubt (HTTPS dann auf einem Port ab 1024, z. B. 9443)."
fi

# ---------------------------------------------------------------- WLAN-Stromsparmodus aus (Pi immer erreichbar)
# Raspberry Pi OS schaltet den Stromsparmodus des WLAN ein – dann reißen Verbindungen ab oder antworten verzögert,
# besonders in vollen Räumen. Für ein Lichtpult soll der Pi immer sofort erreichbar sein.
if [ -d /etc/NetworkManager ]; then
  printf '# LightDeck Console: WLAN-Stromsparmodus aus (2 = disable)\n[connection]\nwifi.powersave = 2\n' \
    | SUDO tee /etc/NetworkManager/conf.d/50-lightdeck-wifi-powersave.conf >/dev/null
  SUDO nmcli general reload conf >/dev/null 2>&1 || SUDO systemctl reload NetworkManager >/dev/null 2>&1 || true
fi
# auch ohne NetworkManager (ältere Systeme) und sofort, ohne Neustart: bei jedem Start für alle WLAN-Geräte abschalten
SUDO tee /etc/systemd/system/lightdeck-wifi-powersave.service >/dev/null <<'WIFI'
[Unit]
Description=LightDeck Console: WLAN-Stromsparmodus aus
After=network.target NetworkManager.service

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'command -v iw >/dev/null || exit 0; for d in /sys/class/net/*/wireless; do [ -e "$d" ] || continue; i=$(basename "$(dirname "$d")"); iw dev "$i" set power_save off || true; done'
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
WIFI
SUDO systemctl daemon-reload
SUDO systemctl enable --now lightdeck-wifi-powersave.service >/dev/null 2>&1 || true
ok "WLAN-Stromsparmodus aus (Pi bleibt im WLAN immer erreichbar)."

# Startbefehl für den Kiosk am Bildschirm des Pi – bei jeder Installation/jedem Update erneuert, wenn eingerichtet
kiosk_starter() {
  SUDO tee /usr/local/bin/lightdeck-kiosk >/dev/null <<'EOF'
#!/bin/sh
# LightDeck Console als Kiosk auf dem Bildschirm des Pi (von ~/.config/autostart gestartet). Beenden: Alt+F4.
# Wayland-Desktop (Pi 4/5 mit Bookworm): maximiertes App-Fenster ohne Adressleiste – echtes Vollbild bleibt dort mit Chromium
# teils leer. Echtes Vollbild trotzdem: LDC_KIOSK_VOLLBILD=1 in ~/.config/lightdeck/kiosk.env eintragen.
URL="${1:-http://localhost:9999/app/?kiosk=pi}"   # Kiosk: nur Kacheln, ohne Bühne und Bearbeiten (Layouts: ☰ › Für den Kiosk freigeben)
[ -f "$HOME/.config/lightdeck/kiosk.env" ] && . "$HOME/.config/lightdeck/kiosk.env"
for i in $(seq 1 90); do curl -fs -o /dev/null http://localhost:9999/app/ && break; sleep 2; done
B=$(command -v chromium-browser || command -v chromium)
DIR="$HOME/.config/lightdeck/kiosk-app"
set -- --noerrdialogs --disable-infobars --no-first-run --password-store=basic --disable-session-crashed-bubble \
  --disable-features=Translate --check-for-update-interval=31536000 --user-data-dir="$DIR"
if [ -n "${WAYLAND_DISPLAY:-}" ] && [ "${LDC_KIOSK_VOLLBILD:-0}" != 1 ]; then
  exec "$B" --ozone-platform=wayland --start-maximized "$@" --app="$URL"
fi
exec "$B" --kiosk --ozone-platform-hint=auto "$@" "$URL"
EOF
  SUDO chmod 755 /usr/local/bin/lightdeck-kiosk
}
# doppelter Menüeintrag „LightDeck Console“ (alter und neuer) – den alten entfernen
[ "$PROBE" = 1 ] || { [ -f "$HOME/.local/share/applications/lightdeck-app.desktop" ] && rm -f "$HOME/.local/share/applications/lightdeck-console.desktop"; } || true
if [ "$CHANGE" != 1 ] && [ -f /usr/local/bin/lightdeck-kiosk ] && ! grep -q 'LDC_KIOSK_VOLLBILD' /usr/local/bin/lightdeck-kiosk; then
  kiosk_starter && ok "Kiosk am Bildschirm des Pi aktualisiert (zeigt die freigegebenen Layouts; auf Wayland als maximiertes Fenster)."
fi

if [ "$CHANGE" = 1 ]; then
# ---------------------------------------------------------------- Bildschirm als Lichtpult (Kiosk)
AUTOSTART="$HOME/.config/autostart/lightdeck-kiosk.desktop"
if [ "$KIOSK" = ja ] && [ "$DESKTOP" = 1 ]; then
  kiosk_starter
  schreiben "$AUTOSTART" <<'EOF'
[Desktop Entry]
Type=Application
Name=LightDeck Console (Vollbild)
Comment=LightDeck Console auf dem Bildschirm des Pi
Exec=/usr/local/bin/lightdeck-kiosk
X-GNOME-Autostart-enabled=true
EOF
  ok "Vollbild beim Start eingerichtet (wirkt nach dem nächsten Neustart; beenden mit Alt+F4)."
elif [ "$KIOSK" = nein ] && [ -f "$AUTOSTART" ]; then
  [ "$PROBE" = 1 ] || rm -f "$AUTOSTART"; ok "Vollbild beim Start ausgeschaltet."
fi
# Desktop-Verknüpfung „LightDeck Console“ im Menü (öffnet den Browser) – nur ohne die neueren Einträge (lightdeck-app …)
if [ "$DESKTOP" = 1 ] && [ ! -f "$HOME/.local/share/applications/lightdeck-app.desktop" ]; then
  schreiben "$HOME/.local/share/applications/lightdeck-console.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=LightDeck Console
Comment=Lichtpult im Browser
Exec=xdg-open http://localhost:9999/app/
Icon=qlcplus
Categories=AudioVideo;
EOF
fi

# ---------------------------------------------------------------- Raspberry-Pi-Einstellungen
if [ "$PI" = 1 ] && command -v raspi-config >/dev/null; then
  if [ "$VNC" = ja ]; then SUDO raspi-config nonint do_vnc 0 && ok "VNC eingeschaltet."; fi
  # ohne Monitor braucht der Desktop eine feste Auflösung, sonst zeigt VNC nichts
  if [ "$VNC" = ja ] && [ "$MONITOR" = 0 ]; then
    SUDO raspi-config nonint do_vnc_resolution 1920x1080 2>/dev/null && ok "Auflösung ohne Monitor: 1920x1080 (wirkt nach Neustart)." || true
  fi
  # do_blanking: 0 = Bildschirm darf abschalten, 1 = immer an
  if [ "$BLANK" = ja ]; then SUDO raspi-config nonint do_blanking 0 && ok "Bildschirm schaltet bei Nichtbenutzung ab (wirkt nach Neustart)."; fi
  if [ "$BLANK" = nein ]; then SUDO raspi-config nonint do_blanking 1 && ok "Bildschirm bleibt immer an."; fi
fi

# ---------------------------------------------------------------- Bildschirm des Pi im Browser (noVNC)
# noVNC braucht für die VNC-Verschlüsselung von Raspberry Pi OS (RSA-AES) die Krypto-Funktionen des Browsers – die gibt es nur über HTTPS.
# Deshalb: noVNC (feste Fassung, Inhalt per Prüfsumme geprüft) über websockify mit selbst erzeugtem Zertifikat auf Port 6080.
NOVNC_VERSION=1.7.0
NOVNC_SUM=8ad346449a8b44e44324486eb9dda43eb09158d3138e0e71b86386b360dbb104   # SHA256 über alle Dateien (ohne .git*)
if [ "$VNCWEB" = ja ] && [ "$PI" = 1 ]; then
  SUDO apt-get install -y websockify openssl
  LADEN -fsSL -o "$TMP/novnc.tgz" "https://api.github.com/repos/novnc/noVNC/tarball/v$NOVNC_VERSION"
  if [ "$PROBE" = 0 ]; then
    mkdir -p "$TMP/novnc" && tar xzf "$TMP/novnc.tgz" -C "$TMP/novnc" --strip-components=1
    SUM=$(cd "$TMP/novnc" && find . -type f ! -path './.git*' -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)
    [ "$SUM" = "$NOVNC_SUM" ] || die "noVNC $NOVNC_VERSION hat nicht den erwarteten Inhalt (Prüfsumme) – abgebrochen."
    # Startseite: gleich verbinden, Bild an das Browserfenster anpassen
    printf '<!doctype html><meta http-equiv="refresh" content="0; url=vnc.html?autoconnect=1&amp;reconnect=1&amp;resize=scale">\n' > "$TMP/novnc/index.html"
  fi
  SUDO rm -rf /opt/lightdeck/novnc
  SUDO mkdir -p /opt/lightdeck /etc/lightdeck
  SUDO cp -r "$TMP/novnc" /opt/lightdeck/novnc
  if [ "$PROBE" = 1 ] || [ ! -f /etc/lightdeck/novnc-key.pem ]; then
    HN=$(hostname); IPA=$(hostname -I 2>/dev/null | awk '{print $1}')
    SUDO openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=$HN.local" \
      -addext "subjectAltName=DNS:$HN.local,DNS:$HN${IPA:+,IP:$IPA}" \
      -keyout /etc/lightdeck/novnc-key.pem -out /etc/lightdeck/novnc-cert.pem
    SUDO chown "$USER" /etc/lightdeck/novnc-key.pem /etc/lightdeck/novnc-cert.pem
    SUDO chmod 600 /etc/lightdeck/novnc-key.pem
  fi
  SUDO tee /etc/systemd/system/lightdeck-novnc.service >/dev/null <<UNIT
[Unit]
Description=LightDeck Console: Bildschirm des Pi im Browser (noVNC, https Port 6080)
After=network-online.target
[Service]
User=$USER
ExecStart=/usr/bin/websockify --ssl-only --cert /etc/lightdeck/novnc-cert.pem --key /etc/lightdeck/novnc-key.pem --web /opt/lightdeck/novnc 6080 localhost:5900
Restart=on-failure
[Install]
WantedBy=multi-user.target
UNIT
  SUDO systemctl daemon-reload
  SUDO systemctl enable --now lightdeck-novnc.service
  ok "Bildschirm im Browser: https://$(hostname).local:6080 (Zertifikatswarnung einmal bestätigen)."
elif [ "$VNCWEB" = nein ] && [ -f /etc/systemd/system/lightdeck-novnc.service ]; then
  SUDO systemctl disable --now lightdeck-novnc.service >/dev/null 2>&1 || true
  ok "Bildschirm im Browser ausgeschaltet."
fi

# ---------------------------------------------------------------- Update-Dienst (Knopf „Menü › Update“ und nächtliche Updates)
SUDO tee /etc/systemd/system/lightdeck-update.service >/dev/null <<EOF
[Unit]
Description=LightDeck Console aktualisieren
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=$USER
ExecStart=/usr/local/bin/lightdeck-update --ja
EOF
# LightDeck (läuft als $USER) darf genau diesen Dienst starten – sonst nichts (polkit-Regel)
SUDO mkdir -p /etc/polkit-1/rules.d
SUDO tee /etc/polkit-1/rules.d/50-lightdeck-update.rules >/dev/null <<EOF
// LightDeck Console: Update-Knopf in der Weboberfläche startet lightdeck-update.service
polkit.addRule(function(action, subject) {
  if (action.id == "org.freedesktop.systemd1.manage-units" && action.lookup("unit") == "lightdeck-update.service" &&
      action.lookup("verb") == "start" && subject.user == "$USER") {
    return polkit.Result.YES;
  }
});
EOF
# das Update läuft ohne Passworteingabe: nur nötig, wenn sudo hier ein Passwort verlangt
# (auf Raspberry Pi OS darf der erste Benutzer sudo ohnehin ohne Passwort)
[ "$PROBE" = 0 ] && sudo -k
if [ "$PROBE" = 0 ] && ! sudo -n true 2>/dev/null; then
  echo "$USER ALL=(root) NOPASSWD: /usr/bin/apt-get, /usr/bin/systemctl, /usr/bin/install" | SUDO tee /etc/sudoers.d/lightdeck-update >/dev/null
  SUDO chmod 440 /etc/sudoers.d/lightdeck-update
fi
SUDO systemctl daemon-reload

# ---------------------------------------------------------------- automatische Updates (nachts)
if [ "$AUTO" = ja ]; then
  SUDO tee /etc/systemd/system/lightdeck-update.timer >/dev/null <<'EOF'
[Unit]
Description=LightDeck Console jede Nacht aktualisieren
[Timer]
OnCalendar=*-*-* 03:30
Persistent=false
[Install]
WantedBy=timers.target
EOF
  SUDO systemctl enable --now lightdeck-update.timer >/dev/null
  ok "Automatische Updates: jede Nacht um 3:30."
elif [ "$AUTO" = nein ] && systemctl list-unit-files lightdeck-update.timer >/dev/null 2>&1; then
  SUDO systemctl disable --now lightdeck-update.timer >/dev/null 2>&1 || true
fi

fi

# ---------------------------------------------------------------- Symbole auf dem Desktop des Pi
# einmal anlegen (gelöschte kommen beim Update nicht wieder); neu anlegen: lightdeck desktop-symbole
if [ "$DESKTOP" = 1 ] && [ "$DESKSYM" != ja ]; then
  DESK=$(xdg-user-dir DESKTOP 2>/dev/null || true); { [ -n "$DESK" ] && [ "$DESK" != "$HOME" ]; } || DESK="$HOME/Desktop"
  ICON=/usr/share/qlcplus/web/lightdeck/icon-192.png; [ -f "$ICON" ] || ICON=qlcplus
  B=$(command -v chromium-browser || command -v chromium || echo chromium-browser)
  T="x-terminal-emulator -e bash -c"
  # gleich auch ins Startmenü (Himbeere › Unterhaltungsmedien) – Adressen mit Sonderzeichen in Exec immer in "…" setzen
  symbol() { # symbol DATEI NAME KOMMENTAR EXEC
    for ziel in "$DESK/$1.desktop" "$HOME/.local/share/applications/$1.desktop"; do
      schreiben "$ziel" <<SYM
[Desktop Entry]
Type=Application
Name=$2
Comment=$3
Exec=$4
Icon=$ICON
Terminal=false
Categories=AudioVideo;
SYM
      [ "$PROBE" = 1 ] || chmod +x "$ziel"
    done
  }
  symbol lightdeck-app "LightDeck Console" "Lichtpult in einem Fenster" \
    "$B --ozone-platform-hint=auto --password-store=basic --user-data-dir=$HOME/.config/lightdeck/app-browser --app=http://localhost:9999/app/"
  rm -f "$DESK/lightdeck-pult.desktop" "$HOME/.local/share/applications/lightdeck-pult.desktop"   # früherer Name
  rm -f "$HOME/.local/share/applications/lightdeck-console.desktop"   # früherer Menüeintrag (jetzt „LightDeck Console“ = lightdeck-app)
  [ -x /usr/local/bin/lightdeck-kiosk ] || [ "$KIOSK" = ja ] && symbol lightdeck-kiosk "LightDeck Kiosk" "Kiosk im Vollbild: nur die freigegebenen Layouts (beenden: Alt+F4)" "/usr/local/bin/lightdeck-kiosk"
  symbol lightdeck-befehle "LightDeck Befehle" "Status und alle Befehle im Terminal" \
    "$T \"lightdeck status; echo; lightdeck hilfe; echo; exec bash\""
  symbol lightdeck-update "LightDeck Update" "Neueste Fassung holen" \
    "$T \"lightdeck update; echo; read -r -p 'Fertig – Eingabe schließt das Fenster.' x\""
  symbol lightdeck-neustart "LightDeck neu starten" "LightDeck neu starten" \
    "$T \"lightdeck neustart; echo; read -r -p 'Eingabe schließt das Fenster.' x\""
  # Desktop des Pi (Touch): Symbole mit einem Tipp und ohne Rückfrage starten
  LIBFM="$HOME/.config/libfm/libfm.conf"
  if [ "$PROBE" != 1 ]; then
    [ -f "$LIBFM" ] || { mkdir -p "$(dirname "$LIBFM")"; printf '[config]\n' > "$LIBFM"; }
    grep -q '^\[config\]' "$LIBFM" || printf '[config]\n' >> "$LIBFM"
    for kv in quick_exec=1 single_click=1; do
      k=${kv%%=*}
      if grep -q "^$k=" "$LIBFM"; then sed -i "s/^$k=.*/$kv/" "$LIBFM"; else sed -i "/^\[config\]/a $kv" "$LIBFM"; fi
    done
  fi
  DESKSYM=ja
  ok "Symbole auf dem Desktop und im Startmenü: LightDeck Console, Kiosk, Befehle, Update, Neustart."
fi

# Einstellungen merken (für lightdeck-update)
schreiben "$CONF" <<EOF
# LightDeck Console – Einstellungen der Installation (von lightdeck-update gelesen; ändern per Option, z. B. lightdeck-update --kiosk)
KANAL=$KANAL
KIOSK=$KIOSK
VNC=$VNC
VNCWEB=$VNCWEB
BLANK=$BLANK
AUTO=$AUTO
H443=$H443
DESKSYM=$DESKSYM
EOF

# ---------------------------------------------------------------- Zusammenfassung
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
[ "$PROBE" = 1 ] && { say "Probelauf beendet – nichts wurde geändert."; exit 0; }
say "Fertig – LightDeck Console $(dpkg-query -W -f='${Version}' lightdeck-console)"
echo "Im Browser (Handy, Tablet, PC im selben WLAN):"
echo "  http://$(hostname).local:9999/app/"
[ -n "$IP" ] && echo "  http://$IP:9999/app/"
for i in $(seq 1 20); do [ -f "$HOME/.qlcplus/lightdeck-first-login.txt" ] && break; sleep 1; done
if [ -f "$HOME/.qlcplus/lightdeck-first-login.txt" ] && [ "$ERST" = 1 ]; then
  echo; echo "Erste Anmeldung (Benutzer admin):"; sed 's/^/  /' "$HOME/.qlcplus/lightdeck-first-login.txt"
fi
echo
[ "$VNCWEB" = ja ] && echo "Pi-Bildschirm:   https://$(hostname).local:6080   (Warnung einmal bestätigen, dann Benutzer/Passwort des Pi)"
echo "HTTPS (Kamera, Mikrofon): in der App ⚙ Einstellungen › System › HTTPS einschalten, dann je Gerät http://$(hostname).local:9999/zertifikat"
echo "Aktualisieren:   lightdeck update        (Fassung: $KANAL)"
echo "Alle Befehle:    lightdeck hilfe         (starten, stoppen, Kiosk, VNC, deinstallieren …)"
[ "$ERST" = 1 ] && { [ "$KIOSK" = ja ] || [ "$VNC" = ja ]; } && echo "Bitte einmal neu starten:  sudo reboot"
exit 0
