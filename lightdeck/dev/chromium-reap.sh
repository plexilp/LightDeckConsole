#!/bin/sh
# Chromium über den Subreaper starten (siehe reap.pl) – verhindert Zombie-Prozesse (chrome_crashpad) im Container.
exec perl "$(dirname "$0")/reap.pl" "$HOME/chromeroot/root/usr/lib/chromium/chromium" "$@"
