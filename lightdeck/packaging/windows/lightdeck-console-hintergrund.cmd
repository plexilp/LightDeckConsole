@echo off
rem LightDeck Console (Fork von QLC+) im Hintergrund starten: ohne Fenster, Bedienung im Browser.
rem Laedt das Start-Projekt (%USERPROFILE%\.qlcplus\autostart.qxw), falls vorhanden, und oeffnet danach den Browser.
rem Aufruf mit "nobrowser" (z. B. beim Anmelden): ohne Browser.
setlocal
tasklist /fi "imagename eq qlcplus5.exe" 2>nul | find /i "qlcplus5.exe" >nul && goto browser
set QT_QPA_PLATFORM=offscreen
set QT_QUICK_BACKEND=software
set OPENARG=
if exist "%USERPROFILE%\.qlcplus\autostart.qxw" set OPENARG=--open "%USERPROFILE%\.qlcplus\autostart.qxw"
start "" "%~dp0qlcplus5.exe" --web --no3d %OPENARG%
ping -n 5 127.0.0.1 >nul
:browser
if /i "%~1"=="nobrowser" goto :eof
start "" http://localhost:9999/app/
