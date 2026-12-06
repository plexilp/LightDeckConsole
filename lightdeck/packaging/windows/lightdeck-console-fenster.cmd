@echo off
rem LightDeck Console mit dem Fenster von QLC+ 5 starten; die Weboberflaeche laeuft zusaetzlich unter http://localhost:9999/app/
setlocal
set OPENARG=
if exist "%USERPROFILE%\.qlcplus\autostart.qxw" set OPENARG=--open "%USERPROFILE%\.qlcplus\autostart.qxw"
start "" "%~dp0qlcplus5.exe" --web %OPENARG%
