# LightDeck Console (Fork von QLC+): Weboberfläche, Start ohne Bildschirm und systemd-Dienst installieren.
# Neue Datei für LightDeck Console (Apache-2.0); eingebunden im Haupt-CMakeLists.txt (nur QLC+ 5 / qmlui).

# Weboberfläche /app/ → share/qlcplus/web/lightdeck
install(DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/web/ DESTINATION ${INSTALLROOT}/${WEBFILESDIR}/lightdeck)

if(UNIX AND NOT APPLE AND NOT ANDROID)
    install(PROGRAMS ${CMAKE_CURRENT_SOURCE_DIR}/packaging/lightdeck-console-headless DESTINATION ${INSTALLROOT}/${BINDIR})
    install(FILES ${CMAKE_CURRENT_SOURCE_DIR}/packaging/lightdeck-console@.service DESTINATION ${INSTALLROOT}/lib/systemd/system)
    # mDNS (Avahi): Webdienst im Netz bekannt machen; wirkt nur, wenn avahi-daemon läuft (Raspberry Pi OS: Standard)
    install(FILES ${CMAKE_CURRENT_SOURCE_DIR}/packaging/lightdeck-console.avahi.service
            DESTINATION /etc/avahi/services RENAME lightdeck-console.service)
endif()
