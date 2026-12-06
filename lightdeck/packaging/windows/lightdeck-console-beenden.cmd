@echo off
rem LightDeck Console beenden (auch wenn es im Hintergrund laeuft)
taskkill /im qlcplus5.exe >nul 2>&1
echo LightDeck Console wurde beendet.
ping -n 3 127.0.0.1 >nul
