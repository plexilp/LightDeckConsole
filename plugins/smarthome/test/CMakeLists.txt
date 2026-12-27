# LightDeck Console: Unit-Tests für den Ausgang „Smart Home“ (Farbumrechnung, HueStream, mDNS, Schlüsseldatei). Neue Datei (Apache-2.0).
add_executable(smarthome_test WIN32 MACOSX_BUNDLE
    ../src/smarthomecolor.cpp ../src/smarthomecolor.h
    ../src/smarthomemdns.cpp ../src/smarthomemdns.h
    ../src/smarthomestore.cpp ../src/smarthomestore.h
    ../src/huebackend.cpp ../src/huebackend.h ../src/smarthomebackend.h
    ../src/smarthomeplugin.cpp ../src/smarthomeplugin.h
    ../../interfaces/qlcioplugin.cpp ../../interfaces/qlcioplugin.h
    smarthome_test.cpp smarthome_test.h
)
target_include_directories(smarthome_test PRIVATE
    ../src
    ../../interfaces
)
# Plugin-Klasse (SmartHomePlugin, Test „enabledPersists“) liegt direkt im Test: unter Windows nicht als DLL-Import übersetzen
if(WIN32)
    target_compile_definitions(smarthome_test PRIVATE QLC_EXPORT)
endif()

target_link_libraries(smarthome_test PRIVATE
    Qt${QT_MAJOR_VERSION}::Core
    Qt${QT_MAJOR_VERSION}::Network
    Qt${QT_MAJOR_VERSION}::Test
)

# DTLS-Empfänger für die Hue-Attrappe (lightdeck/tests/huemock.mjs) unter Windows – dort gibt `openssl s_server` über Pipes nichts aus
add_executable(huedtlsrecv huedtlsrecv.cpp)
target_link_libraries(huedtlsrecv PRIVATE
    Qt${QT_MAJOR_VERSION}::Core
    Qt${QT_MAJOR_VERSION}::Network
)
