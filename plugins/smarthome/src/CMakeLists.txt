# LightDeck Console: Ausgangs-Plugin „Smart Home“ (Philips Hue über die Entertainment-API, DTLS mit PSK).
# Neue Datei für LightDeck Console (Apache-2.0). Braucht Qt Network mit OpenSSL-Backend (QDtls).
set(module_name "smarthome")

add_library(${module_name}
    ${QLC_PLUGIN_TYPE}
)

target_sources(${module_name} PRIVATE
    ../../interfaces/qlcioplugin.cpp ../../interfaces/qlcioplugin.h
    smarthomebackend.h
    smarthomecolor.cpp smarthomecolor.h
    smarthomemdns.cpp smarthomemdns.h
    smarthomestore.cpp smarthomestore.h
    huebackend.cpp huebackend.h
    smarthomeplugin.cpp smarthomeplugin.h
)

target_include_directories(${module_name} PRIVATE
    ../../interfaces
)

target_link_libraries(${module_name} PRIVATE
    Qt${QT_MAJOR_VERSION}::Core
    Qt${QT_MAJOR_VERSION}::Network
)

if(WIN32)
    target_compile_definitions(${module_name} PRIVATE
        QLC_EXPORT
    )
endif()

install(TARGETS ${module_name}
    LIBRARY DESTINATION ${INSTALLROOT}/${PLUGINDIR}
    RUNTIME DESTINATION ${INSTALLROOT}/${PLUGINDIR}
)
