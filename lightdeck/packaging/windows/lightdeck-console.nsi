; LightDeck Console (Fork von QLC+ 5) – Windows-Installer.
; Neue Datei für LightDeck Console (Apache-2.0), abgeleitet von platforms/windows/qlcplus5Qt6.nsi (QLC+, Apache-2.0).
; Gebaut in der CI (.github/workflows/lightdeck-windows.yml): makensis im Installationsordner (C:\qlcplus) aufrufen,
; LDC_SRC zeigt auf den Quellbaum, LDC_VERSION auf die Versionsangabe.

;--------------------------------
  !include "MUI2.nsh"
  !include "LogicLib.nsh"
  !include "FileFunc.nsh"
  !include "Sections.nsh"

!ifndef LDC_SRC
  !define LDC_SRC "c:\projects\LightDeckConsole"
!endif
!ifndef LDC_VERSION
  !define LDC_VERSION "dev"
!endif

!define MUI_ICON "${LDC_SRC}\resources\icons\qlcplus.ico"
!define MUI_UNICON "${NSISDIR}\Contrib\Graphics\Icons\nsis3-uninstall.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "${NSISDIR}\Contrib\Graphics\Header\nsis3-vintage.bmp"
!define MUI_HEADERIMAGE_LEFT
!define MUI_PAGE_HEADER_TEXT "LightDeck Console"
!define MUI_COMPONENTSPAGE_SMALLDESC

;--------------------------------
Name "LightDeck Console"
OutFile "LightDeck-Console-${LDC_VERSION}-Windows.exe"
InstallDir "$LOCALAPPDATA\Programs\LightDeck Console"
InstallDirRegKey HKCU "Software\LightDeckConsole" "Install_Dir"
RequestExecutionLevel user
Unicode true

!define MUI_LICENSEPAGE_TEXT_TOP "LightDeck Console ist ein Fork von QLC+ (Q Light Controller Plus) unter der Apache-2.0-Lizenz. Kein offizielles QLC+-Projekt."
!insertmacro MUI_PAGE_LICENSE "${LDC_SRC}\platforms\windows\apache_2.0.txt"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\lightdeck-console-hintergrund.cmd"
!define MUI_FINISHPAGE_RUN_TEXT "LightDeck Console jetzt starten (im Browser)"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "English"

;--------------------------------
Var LdcWasRunning

Section "LightDeck Console" SEC_MAIN
	SectionIn RO
	SetOutPath $INSTDIR
	; Läuft LightDeck (meist im Hintergrund) aus diesem Ordner, sind qlcplus5.exe und die DLLs gesperrt: vorher beenden
	; (erst normal wie lightdeck-console-beenden.cmd, nach 10 s hart). Nur Prozesse aus $INSTDIR, kein anderes QLC+.
	; Ordner über die Umgebung übergeben (Umlaute, Leerzeichen, Apostroph im Pfad). Rückgabe 10 = es lief und ist beendet.
	System::Call 'kernel32::SetEnvironmentVariable(t "LDC_INSTDIR", t "$INSTDIR")i'
	nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$$p = @(Get-Process qlcplus5 -ErrorAction SilentlyContinue | Where-Object { $$_.Path -and ((Split-Path $$_.Path) -eq $$env:LDC_INSTDIR) }); if (-not $$p) { exit 0 }; foreach ($$x in $$p) { taskkill /pid $$x.Id | Out-Null }; foreach ($$x in $$p) { if (-not $$x.WaitForExit(10000)) { Stop-Process -Id $$x.Id -Force -ErrorAction SilentlyContinue; [void]$$x.WaitForExit(10000) } }; if (Get-Process -Id $$p.Id -ErrorAction SilentlyContinue) { exit 11 }; exit 10"'
	Pop $LdcWasRunning
	${If} $LdcWasRunning == 10
		DetailPrint "LightDeck Console lief noch und wurde für das Update beendet (wird danach wieder gestartet)."
	${ElseIf} $LdcWasRunning == 11
		MessageBox MB_ICONSTOP "LightDeck Console läuft noch und ließ sich nicht beenden. Bitte über „LightDeck Console beenden“ schließen und den Installer erneut starten." /SD IDOK
		SetErrorLevel 3
		Quit
	${EndIf}
	ClearErrors
	File qlcplus5.exe
	File *.dll
	File *.qm
	File Sample.qxw
	File openssl.cnf   ; leere OpenSSL-Konfiguration (Hue-Stream)
	File lightdeck-console-hintergrund.cmd
	File lightdeck-console-fenster.cmd
	File lightdeck-console-beenden.cmd
	File /r geometryloaders
	File /r iconengines
	File /r imageformats
	File /r multimedia
	File /r platforms
	File /r tls   ; Qt-TLS-Backends: OpenSSL (DTLS für Philips Hue), Schannel
	File /r qml
	File /r renderers
	File /r sceneparsers
	File /r ColorFilters
	File /r Fixtures
	File /r Gobos
	File /r InputProfiles
	File /r Meshes
	File /r MidiTemplates
	File /r ModifiersTemplates
	File /r Plugins
	File /r RGBScripts
	File /r translations
	File /r Web
	; eine Datei ließ sich nicht ersetzen (gesperrt, „Ignorieren“ gewählt): nicht still die alte Fassung behalten
	${If} ${Errors}
		MessageBox MB_ICONSTOP "Einige Dateien von LightDeck Console ließen sich nicht ersetzen – die Installation ist unvollständig. Bitte LightDeck Console beenden (oder Windows neu starten) und den Installer erneut ausführen." /SD IDOK
		SetErrorLevel 2
		Abort
	${EndIf}

	; Startmenü: im Browser (ohne Fenster), mit QLC+-Fenster, beenden
	CreateDirectory "$SMPROGRAMS\LightDeck Console"
	CreateShortCut "$SMPROGRAMS\LightDeck Console\LightDeck Console.lnk" "$INSTDIR\lightdeck-console-hintergrund.cmd" "" "$INSTDIR\qlcplus5.exe" 0 SW_SHOWMINIMIZED
	CreateShortCut "$SMPROGRAMS\LightDeck Console\LightDeck Console mit QLC+-Fenster.lnk" "$INSTDIR\lightdeck-console-fenster.cmd" "" "$INSTDIR\qlcplus5.exe" 0 SW_SHOWMINIMIZED
	CreateShortCut "$SMPROGRAMS\LightDeck Console\LightDeck Console beenden.lnk" "$INSTDIR\lightdeck-console-beenden.cmd" "" "$INSTDIR\qlcplus5.exe" 0 SW_SHOWMINIMIZED
	CreateShortCut "$SMPROGRAMS\LightDeck Console\Deinstallieren.lnk" "$INSTDIR\uninstall.exe"
	CreateShortCut "$DESKTOP\LightDeck Console.lnk" "$INSTDIR\lightdeck-console-hintergrund.cmd" "" "$INSTDIR\qlcplus5.exe" 0 SW_SHOWMINIMIZED

	WriteRegStr HKCU "Software\LightDeckConsole" "Install_Dir" "$INSTDIR"
	WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightDeckConsole" "DisplayName" "LightDeck Console"
	WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightDeckConsole" "DisplayVersion" "${LDC_VERSION}"
	WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightDeckConsole" "Publisher" "LightDeck Console (Fork von QLC+)"
	WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightDeckConsole" "UninstallString" '"$INSTDIR\uninstall.exe"'
	WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightDeckConsole" "DisplayIcon" "$INSTDIR\qlcplus5.exe,0"
	WriteUninstaller $INSTDIR\uninstall.exe
SectionEnd

Section /o "Beim Anmelden automatisch starten (im Hintergrund)" SEC_AUTOSTART
	CreateShortCut "$SMSTARTUP\LightDeck Console.lnk" "$INSTDIR\lightdeck-console-hintergrund.cmd" "nobrowser" "$INSTDIR\qlcplus5.exe" 0 SW_SHOWMINIMIZED
SectionEnd

;  Smart Home (Philips Hue): OpenSSL (DTLS für den Hue-Stream) braucht die Visual-C++-Laufzeit (vcruntime140.dll).
;  Nur auf Wunsch, im Programmordner (app-lokal). Ohne sie nimmt Qt Schannel: HTTPS geht weiter, nur der Hue-Stream nicht.
Section /o "Smart Home (Philips Hue)" SEC_SMARTHOME
	SetOutPath $INSTDIR
	File vcredist\*.dll
	File vcredist\LIZENZ-VISUAL-CPP-LAUFZEIT.txt   ; Lizenzhinweis Microsoft (Distributable Code)
	WriteRegDWORD HKCU "Software\LightDeckConsole" "SmartHome" 1
SectionEnd

; Smart Home abgewählt (auch beim Update): Laufzeit wieder entfernen, Wahl merken
Section "-Smart Home aus"
	${IfNot} ${SectionIsSelected} ${SEC_SMARTHOME}
		Delete $INSTDIR\vcruntime140.dll
		Delete $INSTDIR\vcruntime140_1.dll
		Delete $INSTDIR\LIZENZ-VISUAL-CPP-LAUFZEIT.txt
		WriteRegDWORD HKCU "Software\LightDeckConsole" "SmartHome" 0
	${EndIf}
SectionEnd

LangString DESC_MAIN ${LANG_GERMAN} "Das Programm mit Weboberfläche (Bedienung im Browser, auch von Handy und Tablet)."
LangString DESC_MAIN ${LANG_ENGLISH} "The program with its web interface (operate it in the browser, also from phones and tablets)."
LangString DESC_AUTOSTART ${LANG_GERMAN} "LightDeck Console beim Anmelden an Windows im Hintergrund starten."
LangString DESC_AUTOSTART ${LANG_ENGLISH} "Start LightDeck Console in the background when you sign in to Windows."
LangString DESC_SMARTHOME ${LANG_GERMAN} "Für Philips-Hue-Lampen (Ausgang „Smart Home“): installiert die Visual-C++-Laufzeit von Microsoft in den Programmordner (Lizenz von Microsoft, siehe LIZENZ-VISUAL-CPP-LAUFZEIT.txt)."
LangString DESC_SMARTHOME ${LANG_ENGLISH} "For Philips Hue lights (“Smart Home” output): installs Microsoft's Visual C++ runtime into the program folder (Microsoft license, see LIZENZ-VISUAL-CPP-LAUFZEIT.txt)."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
	!insertmacro MUI_DESCRIPTION_TEXT ${SEC_MAIN} $(DESC_MAIN)
	!insertmacro MUI_DESCRIPTION_TEXT ${SEC_AUTOSTART} $(DESC_AUTOSTART)
	!insertmacro MUI_DESCRIPTION_TEXT ${SEC_SMARTHOME} $(DESC_SMARTHOME)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; Smart Home vorwählen, wenn es schon installiert war (Update behält die Wahl); Befehlszeile /SMARTHOME=1 bzw. =0 (still, CI)
Function .onInit
	ReadRegDWORD $0 HKCU "Software\LightDeckConsole" "SmartHome"
	${If} $0 == 1
	${OrIf} ${FileExists} "$INSTDIR\vcruntime140.dll"
		!insertmacro SelectSection ${SEC_SMARTHOME}
	${EndIf}
	${GetParameters} $1
	ClearErrors
	${GetOptions} $1 "/SMARTHOME=" $2
	${IfNot} ${Errors}
		${If} $2 == 1
			!insertmacro SelectSection ${SEC_SMARTHOME}
		${Else}
			!insertmacro UnselectSection ${SEC_SMARTHOME}
		${EndIf}
	${EndIf}
FunctionEnd

; lief LightDeck vor dem Update, wieder im Hintergrund starten (ohne Browser)
Section "-Neustart"
	${If} $LdcWasRunning == 10
		ExecShell "" "$INSTDIR\lightdeck-console-hintergrund.cmd" "nobrowser" SW_SHOWMINIMIZED
	${EndIf}
SectionEnd

;--------------------------------
Section "Uninstall"
	ExecWait 'taskkill /im qlcplus5.exe'
	Delete "$SMSTARTUP\LightDeck Console.lnk"
	Delete "$DESKTOP\LightDeck Console.lnk"
	RMDir /r "$SMPROGRAMS\LightDeck Console"
	; nur die installierten Programmdateien entfernen – Projekte und Einstellungen in %USERPROFILE%\.qlcplus bleiben erhalten
	Delete $INSTDIR\uninstall.exe
	Delete $INSTDIR\qlcplus5.exe
	Delete $INSTDIR\*.dll
	Delete $INSTDIR\*.qm
	Delete $INSTDIR\Sample.qxw
	Delete $INSTDIR\openssl.cnf
	Delete $INSTDIR\vcruntime140.dll
	Delete $INSTDIR\vcruntime140_1.dll
	Delete $INSTDIR\LIZENZ-VISUAL-CPP-LAUFZEIT.txt
	Delete $INSTDIR\lightdeck-console-*.cmd
	RMDir /r $INSTDIR\geometryloaders
	RMDir /r $INSTDIR\iconengines
	RMDir /r $INSTDIR\imageformats
	RMDir /r $INSTDIR\multimedia
	RMDir /r $INSTDIR\platforms
	RMDir /r $INSTDIR\tls
	RMDir /r $INSTDIR\qml
	RMDir /r $INSTDIR\renderers
	RMDir /r $INSTDIR\sceneparsers
	RMDir /r $INSTDIR\ColorFilters
	RMDir /r $INSTDIR\Fixtures
	RMDir /r $INSTDIR\Gobos
	RMDir /r $INSTDIR\InputProfiles
	RMDir /r $INSTDIR\Meshes
	RMDir /r $INSTDIR\MidiTemplates
	RMDir /r $INSTDIR\ModifiersTemplates
	RMDir /r $INSTDIR\Plugins
	RMDir /r $INSTDIR\RGBScripts
	RMDir /r $INSTDIR\translations
	RMDir /r $INSTDIR\Web
	RMDir $INSTDIR
	DeleteRegKey HKCU "Software\LightDeckConsole"
	DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightDeckConsole"
SectionEnd
