# Kandidaten für Pull Requests an QLC+ (später, nur nach Entscheidung – Konzept Abschnitt 9)

Fehler im Original-QLC+, die beim Bau von LightDeck Console aufgefallen sind. Im Fork behoben oder umgangen.

| Nr. | Stelle | Fehler | Im Fork |
|---|---|---|---|
| 1 | `qmlui/fixturemanager.cpp`, `setItemRoleData(int, int, QString, QVariant)` | Greift auf `m_fixtureTree` zu, ohne zu prüfen, ob es existiert. Die Geräteliste entsteht erst, wenn die Oberfläche sie anzeigt. Wird ein Gerät vorher umbenannt (ohne Bildschirm, über das Netz), stürzt QLC+ ab. | Prüfung auf `nullptr` (Commit „Patch – Bibliothek durchsuchen …“). |
| 2 | `engine/src/qlcfixturedefcache.cpp`, `storeFixtureDef()` | Der Dateiname wird ungeprüft an `absoluteFilePath()` gegeben. Über `/loadFixture` (Admin) ließe sich mit `../` außerhalb des Benutzerordners schreiben. | API v2 `library.definition.store` prüft den Namen selbst; `/loadFixture` unverändert. |
| 3 | `engine/src/qlcfixturedefcache.cpp`, `fixtureDef()` | Vergleicht Hersteller/Modell exakt. Der Name aus `FixturesMap.xml` („Eurolite“) und der aus der Datei („EuroLite“) können abweichen. Nach dem ersten Laden gilt der Name aus der Datei. Projekte mit der anderen Schreibweise finden das Gerät dann nicht. | API v2 sucht zusätzlich ohne Groß-/Kleinschreibung und liefert den gültigen Namen. |
| 4 | `webaccess/src/qhttpserver/qhttpconnection.cpp`, `webSocketWrite()` | Schreibt jede WebSocket-Nachricht vollständig per `qDebug` ins Protokoll (auch ohne `-d`). | Neuer Parameter `logMessage`, API v2 schreibt leise. |
| 5 | `webaccess/src/qhttpserver/qhttpconnection.cpp`, `slotWebSocketNewConnection()` | Keine Grenze für eingehende WebSocket-Nachrichten (Qt-Standard bis 2 GB). Ein Client im Netz kann den Speicher füllen. | Grenze für Nachrichten und Frames (LightDeck: 4 MB). Unter Windows liest Qt eine zu große Nachricht erst vollständig und langsam ein, bevor es sie ablehnt – bei 17 MB blockierte der Server über eine Minute; die Grenze sollte daher eher klein sein. |
| 6 | `webaccess/src/webaccessbase.cpp` (`/loadProject`, `/loadFixture`, Konfiguration) mit `-wa` | HTTP-Basic-Anmeldung wird vom Browser auch bei Formularen fremder Seiten mitgeschickt (CSRF). Eine fremde Webseite kann so ein Projekt laden lassen. | Bei der LightDeck-Anmeldung: POST nur von derselben Herkunft (Origin-Prüfung). Für `-wa` unverändert. |
