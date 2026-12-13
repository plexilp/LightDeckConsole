#!/bin/sh
# LightDeck Console (Apache-2.0) – Ersatz-Numpad für die API-Tests: Geräteliste wie /proc/bus/input/devices und eine FIFO als
# /dev/input/eventN. Aufruf: LDC_KEYPAD_DIR=<Ordner>; . lightdeck/tests/fake-keypad.sh  (setzt LDC_KEYPAD_* für Server und Test)
KP="${LDC_KEYPAD_DIR:?LDC_KEYPAD_DIR setzen}"
case "$KP" in /tmp/*|"$HOME"/ldctest*) ;; *) echo "fake-keypad: unerwarteter Ordner $KP" >&2; return 1 ;; esac
rm -rf "$KP" && mkdir -p "$KP/by-id"
mkfifo "$KP/event7"
ln -s ../event7 "$KP/by-id/usb-Test_Numpad-event-kbd"
# Bitmasken für 64-Bit-long: Numpad = Tasten 79 (KP1) und 82 (KP0) gesetzt; Tastatur = Taste 30 (A); Ein/Aus = nur 116
cat > "$KP/devices" <<'DEV'
I: Bus=0003 Vendor=1234 Product=5678 Version=0110
N: Name="Test Numpad"
P: Phys=usb-0000:01:00.0-1/input0
U: Uniq=
H: Handlers=sysrq kbd event7 leds
B: EV=120013
B: KEY=48000 0

I: Bus=0003 Vendor=1111 Product=2222 Version=0110
N: Name="Test Tastatur"
P: Phys=usb-0000:01:00.0-2/input0
U: Uniq=
H: Handlers=sysrq kbd event8 leds
B: EV=120013
B: KEY=0 40000000

I: Bus=0019 Vendor=0000 Product=0001 Version=0000
N: Name="Power Button"
P: Phys=LNXPWRBN/button/input0
U: Uniq=
H: Handlers=kbd event0
B: EV=3
B: KEY=10000000000000 0
DEV
export LDC_KEYPAD_DIR="$KP" LDC_KEYPAD_PROC="$KP/devices" LDC_KEYPAD_NOGRAB=1 LDC_KEYPAD_TICK_MS=300
