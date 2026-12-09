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
KANAL="" KIOSK="" VNC="" VNCWEB="" BLANK="" AUTO="" JA=0 CHANGE=0 PROBE=0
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
fi
KIOSK=${KIOSK:-nein} BLANK=${BLANK:-} VNC=${VNC:-nein} VNCWEB=${VNCWEB:-nein} AUTO=${AUTO:-nein}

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

if [ "$CHANGE" = 1 ]; then
# ---------------------------------------------------------------- Bildschirm als Lichtpult (Kiosk)
AUTOSTART="$HOME/.config/autostart/lightdeck-kiosk.desktop"
if [ "$KIOSK" = ja ] && [ "$DESKTOP" = 1 ]; then
  SUDO tee /usr/local/bin/lightdeck-kiosk >/dev/null <<'EOF'
#!/bin/sh
# LightDeck Console im Vollbild auf dem Bildschirm des Pi (von ~/.config/autostart gestartet). Beenden: Alt+F4.
URL="${1:-http://localhost:9999/app/}"
for i in $(seq 1 90); do curl -fs -o /dev/null http://localhost:9999/app/ && break; sleep 2; done
B=$(command -v chromium || command -v chromium-browser)
exec "$B" --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic \
  --disable-session-crashed-bubble --disable-features=Translate --check-for-update-interval=31536000 \
  --user-data-dir="$HOME/.config/lightdeck/kiosk-browser" "$URL"
EOF
  SUDO chmod 755 /usr/local/bin/lightdeck-kiosk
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
# Desktop-Verknüpfung „LightDeck Console“ im Menü (öffnet den Browser)
if [ "$DESKTOP" = 1 ]; then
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

# Einstellungen merken (für lightdeck-update)
schreiben "$CONF" <<EOF
# LightDeck Console – Einstellungen der Installation (von lightdeck-update gelesen; ändern per Option, z. B. lightdeck-update --kiosk)
KANAL=$KANAL
KIOSK=$KIOSK
VNC=$VNC
VNCWEB=$VNCWEB
BLANK=$BLANK
AUTO=$AUTO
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
echo "Aktualisieren:   lightdeck-update        (Fassung: $KANAL)"
echo "Protokoll:       journalctl -u $SVC -f"
[ "$ERST" = 1 ] && { [ "$KIOSK" = ja ] || [ "$VNC" = ja ]; } && echo "Bitte einmal neu starten:  sudo reboot"
exit 0
