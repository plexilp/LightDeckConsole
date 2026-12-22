# LightDeck Console: Ausgang „Smart Home“ (Philips Hue Entertainment). Neue Datei (Apache-2.0).
project(smarthome)

add_subdirectory(src)
if(NOT ANDROID AND NOT IOS)
    add_subdirectory(test)
endif()
