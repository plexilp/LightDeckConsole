; LightDeck Console (Fork von QLC+ 5) – Windows-Installer.
; Neue Datei für LightDeck Console (Apache-2.0), abgeleitet von platforms/windows/qlcplus5Qt6.nsi (QLC+, Apache-2.0).
; Gebaut in der CI (.github/workflows/lightdeck-windows.yml): makensis im Installationsordner (C:\qlcplus) aufrufen,
; LDC_SRC zeigt auf den Quellbaum, LDC_VERSION auf die Versionsangabe.

;--------------------------------
  !include "MUI2.nsh"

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
!define MUI_COMPONENTSPAGE_NODESC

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
Section "LightDeck Console" SEC_MAIN
	SectionIn RO
	SetOutPath $INSTDIR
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
