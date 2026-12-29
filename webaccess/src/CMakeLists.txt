set(module_name "qlcpluswebaccess")

include(../../variables.cmake)

set(TS_FILES
    webaccess_fi_FI.ts
    webaccess_de_DE.ts
    webaccess_fr_FR.ts
    webaccess_es_ES.ts
    webaccess_it_IT.ts
    webaccess_nl_NL.ts
    webaccess_cs_CZ.ts
    webaccess_pt_BR.ts
    webaccess_ca_ES.ts
    webaccess_ja_JP.ts
    webaccess_ru_RU.ts
)

if(QT_VERSION_MAJOR GREATER 5)
    qt_add_translation(QM_FILES ${TS_FILES})
else()
    qt5_add_translation(QM_FILES ${TS_FILES})
endif()

set(WEBACCESS_SOURCES
    commonjscss.cpp
    commonjscss.h
    qhttpserver/http_parser.c qhttpserver/http_parser.h
    qhttpserver/qhttpconnection.cpp qhttpserver/qhttpconnection.h
    qhttpserver/qhttprequest.cpp qhttpserver/qhttprequest.h
    qhttpserver/qhttpresponse.cpp qhttpserver/qhttpresponse.h
    qhttpserver/qhttpserver.cpp qhttpserver/qhttpserver.h
    qhttpserver/qhttpserverfwd.h
    webaccessbase.cpp webaccessbase.h
    webaccessauth.cpp webaccessauth.h
    webaccessconfiguration.cpp webaccessconfiguration.h
    webaccesssimpledesk.cpp webaccesssimpledesk.h
    webaccessupload.cpp webaccessupload.h
    ${QM_FILES}
)

if(qmlui)
    list(APPEND WEBACCESS_SOURCES
        webaccess-qml.cpp webaccess-qml.h
        # LightDeck Console: API v2 und Weboberfläche /app/ (lightdeck/server)
        ../../lightdeck/server/ldcapi.cpp ../../lightdeck/server/ldcapi.h
        ../../lightdeck/server/ldcapi_functions.cpp
        ../../lightdeck/server/ldcapi_palettes.cpp ../../lightdeck/server/ldcapi_schedule.cpp ../../lightdeck/server/ldcapi_input.cpp ../../lightdeck/server/ldcapi_show.cpp ../../lightdeck/server/ldcapi_showplay.cpp ../../lightdeck/server/ldcapi_media.cpp ../../lightdeck/server/ldcapi_audiotrigger.cpp ../../lightdeck/server/ldcapi_update.cpp ../../lightdeck/server/ldcapi_backup.cpp ../../lightdeck/server/ldcapi_replace.cpp ../../lightdeck/server/ldcapi_pool.cpp ../../lightdeck/server/ldcapi_library.cpp ../../lightdeck/server/ldcapi_defrename.cpp ../../lightdeck/server/ldcapi_patterns.cpp ../../lightdeck/server/ldcapi_matrixpreview.cpp ../../lightdeck/server/ldcapi_keypad.cpp ../../lightdeck/server/ldcapi_uidefaults.cpp ../../lightdeck/server/ldcapi_layouts.cpp ../../lightdeck/server/ldcapi_usage.cpp ../../lightdeck/server/ldcapi_chgroups.cpp ../../lightdeck/server/ldcapi_merge.cpp
        ../../lightdeck/server/ldcapi_health.cpp ../../lightdeck/server/ldcapi_present.cpp ../../lightdeck/server/ldcpresentsrc.cpp ../../lightdeck/server/ldcpresentsrc.h ../../lightdeck/server/ldcapi_songs.cpp ../../lightdeck/server/ldcapi_emergency.cpp ../../lightdeck/server/ldcapi_inputlog.cpp
        ../../lightdeck/server/ldcapi_autosave.cpp ../../lightdeck/server/ldcapi_sessions.cpp ../../lightdeck/server/ldcapi_operator.cpp
        ../../lightdeck/server/ldcremote.cpp ../../lightdeck/server/ldcremote.h
        ../../lightdeck/server/ldcapi_template.cpp ../../lightdeck/server/ldcapi_history.cpp ../../lightdeck/server/ldchistory.cpp ../../lightdeck/server/ldchistory.h
        ../../lightdeck/server/ldcfxconvert.cpp ../../lightdeck/server/ldcfxconvert.h
        ../../lightdeck/server/ldcapi_smarthome.cpp ../../lightdeck/server/ldcsmarthometypes.cpp ../../lightdeck/server/ldcsmarthometypes.h ../../lightdeck/server/ldcapi_outputs.cpp ../../lightdeck/server/ldcapi_companion.cpp
        ../../lightdeck/server/ldclog.cpp ../../lightdeck/server/ldclog.h
        ../../lightdeck/server/ldcprojectdata.cpp ../../lightdeck/server/ldcprojectdata.h
        ../../lightdeck/server/ldcmergeextra.cpp ../../lightdeck/server/ldcmergeextra.h ../../lightdeck/server/ldcapi_devlibrary.cpp
        ../../lightdeck/server/ldcauth.cpp ../../lightdeck/server/ldcauth.h
        ../../lightdeck/server/ldclevels.cpp ../../lightdeck/server/ldclevels.h
        ../../lightdeck/server/ldcmcp.cpp ../../lightdeck/server/ldcmcp_tools.cpp ../../lightdeck/server/ldcmcp.h
        ../../lightdeck/server/ldcmcp_core.cpp ../../lightdeck/server/ldcmcp_write.cpp ../../lightdeck/server/ldcmcp_changes.cpp
        ../../lightdeck/server/ldcmcp_view.cpp
        ../../lightdeck/server/ldchttps.cpp ../../lightdeck/server/ldchttps.h
        ../../lightdeck/server/ldctlscert.cpp ../../lightdeck/server/ldctlscert.h
    )
else()
    list(APPEND WEBACCESS_SOURCES
        webaccess.cpp webaccess.h
    )
endif()

if(qmlui)
    set(webaccess_lib_type STATIC)
else()
    set(webaccess_lib_type SHARED)
endif()

add_library(${module_name} ${webaccess_lib_type} ${WEBACCESS_SOURCES})

if(qmlui)
    # LightDeck Console: Gerätetypen für Smart-Home-Lampen liegen dem Server bei (eingebaut, ldcsmarthometypes.cpp;
    # Einrichten › Smart Home › „Als Lampen anlegen“, Einrichten › Gerätetypen › Smart Home)
    set(LDC_SMARTHOME_QXFS LightDeck-Smart-Home-Lampe.qxf LightDeck-Smart-Home-Birne.qxf LightDeck-Smart-Home-Leiste.qxf
        Philips-Hue-Gradient-Lightstrip.qxf Philips-Hue-White-and-Color-Ambiance-E27.qxf Philips-Hue-White-Ambiance-E27.qxf)
    set(LDC_SMARTHOME_DEF_H "// erzeugt aus lightdeck/geraete/*.qxf (webaccess/src/CMakeLists.txt)\n")
    set(LDC_SMARTHOME_DEF_LIST "")
    set(LDC_SMARTHOME_N 0)
    foreach(LDC_QXF ${LDC_SMARTHOME_QXFS})
        set(LDC_QXF_PATH ${CMAKE_CURRENT_SOURCE_DIR}/../../lightdeck/geraete/${LDC_QXF})
        set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${LDC_QXF_PATH})
        file(READ ${LDC_QXF_PATH} LDC_QXF_TEXT)
        string(APPEND LDC_SMARTHOME_DEF_H "static const char kLdcSmartHomeQxf${LDC_SMARTHOME_N}[] = R\"LDCQXF(${LDC_QXF_TEXT})LDCQXF\";\n")
        string(APPEND LDC_SMARTHOME_DEF_LIST "    { \"${LDC_QXF}\", kLdcSmartHomeQxf${LDC_SMARTHOME_N} },\n")
        math(EXPR LDC_SMARTHOME_N "${LDC_SMARTHOME_N} + 1")
    endforeach()
    file(WRITE ${CMAKE_CURRENT_BINARY_DIR}/ldcsmarthomedef.h
         "${LDC_SMARTHOME_DEF_H}struct LdcSmartHomeQxf { const char *file; const char *xml; };\n"
         "static const LdcSmartHomeQxf kLdcSmartHomeQxfs[] = {\n${LDC_SMARTHOME_DEF_LIST}};\n")
    target_include_directories(${module_name} PRIVATE ${CMAKE_CURRENT_BINARY_DIR})
endif()

target_include_directories(${module_name} PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}
    ../../engine/audio/src
    ../../engine/src
    qhttpserver
)

if(qmlui)
    target_include_directories(${module_name} PUBLIC
        ../../qmlui
        ../../qmlui/virtualconsole
        ../../lightdeck/server  # LightDeck Console
        ../../qmlui/tardis      # LightDeck Console (Rückgängig über Tardis)
    )
else()
    target_include_directories(${module_name} PUBLIC
        ../../ui/src
        ../../ui/src/virtualconsole
    )
endif()

target_compile_definitions(${module_name} PUBLIC
    NO_SSL
    USE_WEBSOCKET
)

find_package(Qt${QT_MAJOR_VERSION} REQUIRED COMPONENTS WebSockets)

target_link_libraries(${module_name} PUBLIC
    Qt${QT_MAJOR_VERSION}::Core
    Qt${QT_MAJOR_VERSION}::Gui
    Qt${QT_MAJOR_VERSION}::Multimedia
    Qt${QT_MAJOR_VERSION}::Network
    Qt${QT_MAJOR_VERSION}::Quick
    Qt${QT_MAJOR_VERSION}::Widgets
    Qt${QT_MAJOR_VERSION}::WebSockets
    qlcplusengine
)

if(qmlui OR (QT_VERSION_MAJOR GREATER 5))
    target_link_libraries(${module_name} PUBLIC
        Qt${QT_MAJOR_VERSION}::Qml
    )
endif()

if(NOT (qmlui OR (QT_VERSION_MAJOR GREATER 5)))
    target_link_libraries(${module_name} PUBLIC
        Qt${QT_MAJOR_VERSION}::Script
    )
endif()

if(NOT qmlui)
    target_link_libraries(${module_name} PUBLIC
        qlcplusui
    )
endif()

if(WIN32)
    target_include_directories(${module_name} PUBLIC /)
    target_link_libraries(${module_name} PUBLIC ws2_32)
endif()

if(UNIX AND NOT APPLE)
    target_sources(${module_name} PRIVATE
        webaccessnetwork.cpp webaccessnetwork.h
    )
endif()


# For qmlui this is a static library linked into the qlcplus5 executable,
# so there is nothing to install and nothing that could clash with QLC+ 4
if(NOT qmlui)
    install(TARGETS ${module_name}
        ARCHIVE DESTINATION ${INSTALLROOT}/${LIBSDIR}
        LIBRARY DESTINATION ${INSTALLROOT}/${LIBSDIR}
        RUNTIME DESTINATION ${INSTALLROOT}/${LIBSDIR}
    )
endif()
