@echo off
rem LightDeck Console mit dem Fenster von QLC+ 5 starten; die Weboberflaeche laeuft zusaetzlich unter http://localhost:9999/app/
rem Laeuft LightDeck schon (z. B. im Hintergrund), wird es vorher beendet - sonst gaebe es zwei getrennte Programme
rem und der Browser zeigte nicht, was im Fenster offen ist.
setlocal
tasklist /fi "imagename eq qlcplus5.exe" 2>nul | find /i "qlcplus5.exe" >nul || goto start
echo LightDeck Console laeuft bereits - wird beendet und mit Fenster neu gestartet ...
taskkill /im qlcplus5.exe >nul 2>&1
ping -n 4 127.0.0.1 >nul
tasklist /fi "imagename eq qlcplus5.exe" 2>nul | find /i "qlcplus5.exe" >nul && taskkill /f /im qlcplus5.exe >nul 2>&1
ping -n 2 127.0.0.1 >nul
:start
set OPENARG=
if exist "%USERPROFILE%\.qlcplus\autostart.qxw" set OPENARG=--open "%USERPROFILE%\.qlcplus\autostart.qxw"
start "" "%~dp0qlcplus5.exe" --web %OPENARG%
