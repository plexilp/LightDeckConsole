#!/bin/sh
# Entwicklungsumgebung ohne root: Build-Abhängigkeiten von QLC+ 5 (Qt 6 aus Debian Bookworm) per apt nur herunterladen
# und nach $LDC_ROOT entpacken. Übersetzt wird danach mit lightdeck/dev/build.sh (cmake aus dem Android-SDK, -j2).
#   sh lightdeck/dev/setup-dev.sh
set -e
LDC_ROOT=${LDC_ROOT:-$HOME/ldcroot}
mkdir -p "$LDC_ROOT/apt/lists/partial" "$LDC_ROOT/apt/cache/archives/partial" "$LDC_ROOT/debs" "$LDC_ROOT/root"
cat > "$LDC_ROOT/apt.conf" <<CONF
Dir::State::Lists "$LDC_ROOT/apt/lists";
Dir::Cache "$LDC_ROOT/apt/cache";
Dir::State::status "/var/lib/dpkg/status";
Debug::NoLocking "true";
CONF
export APT_CONFIG="$LDC_ROOT/apt.conf"
apt-get update -qq
DEPS="qt6-base-dev qt6-base-dev-tools qt6-multimedia-dev qt6-serialport-dev qt6-websockets-dev qt6-declarative-dev qt6-declarative-dev-tools
  qt6-3d-dev qt6-tools-dev qt6-tools-dev-tools qt6-l10n-tools qt6-svg-dev libasound2-dev libftdi1-dev libsndfile1-dev libudev-dev libusb-1.0-0-dev
  libxml2-utils libgl-dev libglx-dev libopengl-dev libegl-dev libvulkan-dev libxkbcommon-dev qml6-module-qtquick-controls qml6-module-qtquick-layouts
  qml6-module-qtquick-templates qml6-module-qtquick-window qml6-module-qtqml-workerscript qml6-module-qtquick-dialogs
  qml6-module-qt3d-core qml6-module-qt3d-render qml6-module-qt3d-input qml6-module-qt3d-animation qml6-module-qt3d-extras qml6-module-qtquick-scene3d"
PKGS=$(apt-get install -s --no-install-recommends $DEPS | awk '/^Inst/ {print $2}')
echo "Pakete: $(echo $PKGS | wc -w)"
# Laufzeit-Bibliotheken, die das System als installiert führt, deren Dateien aber fehlen (Symlinks der -dev-Pakete zeigen darauf)
RUNTIME="libgl1 libglx0 libopengl0 libegl1 libglvnd0 libglx-mesa0 libgl1-mesa-dri libgles2 libxkbcommon0 libftdi1-2 libusb-1.0-0 libudev1 libasound2 libsndfile1"
(cd "$LDC_ROOT/debs" && apt-get download $PKGS $RUNTIME)
for d in "$LDC_ROOT"/debs/*.deb; do dpkg-deb -x "$d" "$LDC_ROOT/root"; done
echo "Entpackt nach $LDC_ROOT/root"
