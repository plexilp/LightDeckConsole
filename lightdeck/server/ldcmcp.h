/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp.h – MCP-Schnittstelle (Model Context Protocol) für KI-Assistenten, siehe lightdeck/docs/KONZEPT-MCP.md

  Neue Datei für LightDeck Console, kein Bestandteil des originalen QLC+.
  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0.txt

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

#ifndef LDCMCP_H
#define LDCMCP_H

#include <functional>
#include <QObject>
#include <QHash>
#include <QSet>
#include <QList>
#include <QDateTime>
#include <QJsonArray>
#include <QJsonObject>
#include <QJsonValue>
#include <QStringList>
#include <QJSValue>
#include <QColor>
#include <QPointer>
#include <QElapsedTimer>

class Doc;
class QJSEngine;
class LdcApi;
class Fixture;
class QHttpRequest;
class QHttpResponse;
class QTimer;

/**
 * MCP-Endpunkt POST /mcp („Streamable HTTP“ der MCP-Spezifikation, Antworten als JSON, kein SSE).
 *
 * - Standard aus: dann antwortet /mcp mit 404. Einstellungen in einer eigenen Datei neben der Anmeldedatei
 *   (~/.qlcplus/lightdeck-mcp.json, Rechte 0600, anderer Ort: LDC_MCP_FILE) – nie im Projekt.
 *   LDC_MCP_DISABLED=1 schaltet MCP fest ab (z. B. öffentlicher Demo-Server).
 * - Anmeldung: „Authorization: Bearer <Schlüssel>“. Gespeichert wird nur der SHA-256 des Schlüssels, Vergleich in konstanter Zeit.
 * - Rolle „read“ (nur lesen) oder „prepare“ (vorbereiten, ab Stufe M2). Werkzeuge tragen ihre nötige Rolle.
 * - Werkzeuge rufen intern die API v2 (LdcApi::callInternal) und rechnen DMX-Werte in verständliche Werte um.
 * - Einstellungen für die Oberfläche (nur Admin) über API v2: mcp.settings.get/set, mcp.key.create/revoke (dispatchApi).
 * - Stufe M2 (Rolle „prepare“): Werkzeuge zum Anlegen (ldcmcp_write.cpp) mit Techniker-Rechten über die API v2; Lieder, Szenen und
 *   Planer rechnen mit dem gemeinsamen JS-Kern der Oberfläche (web/js/core/…js über QJSEngine, ldcmcp_core.cpp).
 *   Vor der ersten Änderung einer Sitzung eine Sicherung, jede Änderung im Protokoll mit Rückgängig, Markierung „von KI“
 *   (project.extra "aiCreated") – ldcmcp_changes.cpp.
 */
class LdcMcp : public QObject
{
    Q_OBJECT

public:
    LdcMcp(Doc *doc, LdcApi *api, QObject *parent = nullptr);

    static QString defaultFilePath();
    /** Pfad /mcp bearbeiten; false = nicht zuständig */
    bool handleHttp(QHttpRequest *req, QHttpResponse *resp);
    /** API-v2-Methoden mcp.* (Rechte prüft LdcApi) */
    QJsonValue dispatchApi(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    /** ein Mensch hat über die API v2 eine Funktion geändert: deren Markierung „von KI“ entfällt (ldcmcp_changes.cpp) */
    void humanEdited(const QString &method, const QJsonObject &params);
    /** Sicherungen „ki-…“, auf die das Protokoll noch verweist (nicht beim Aufräumen löschen) */
    QSet<QString> referencedBackups() const;

    /** Rollen des MCP-Schlüssels */
    enum class Role { Read = 0, Prepare = 1 };

    /** Eintrag im Änderungsprotokoll: jede Änderung durch die KI, mit Rückgängig (ldcmcp_changes.cpp) */
    struct ChangeEntry
    {
        int id = 0;
        QDateTime time;
        QString session;       ///< MCP-Sitzung (Mcp-Session-Id)
        QString client;        ///< Name des Programms (clientInfo.name)
        QString tool;
        QString summary;       ///< Kurzbeschreibung (deutsch, Vorlage mit Namen – die Oberfläche übersetzt per tServer)
        QList<quint32> functions;   ///< angelegte/geänderte Funktionen
        QList<quint32> created;     ///< davon neu angelegt
        QStringList songs;     ///< angelegte/geänderte Lieder (IDs in project.extra "songs")
        QString backup;        ///< Sicherung vor der ersten Änderung der Sitzung
        QJsonObject undo;      ///< Stand vorher (zum Zurücknehmen), nur im Speicher
        bool undoable = true;
        bool undone = false;
        QString note;          ///< z. B. warum etwas beim Zurücknehmen bleiben musste
        QJsonObject json() const;
    };

private slots:
    /** gelöschte Funktion: Markierung „von KI“ entfernen (sonst bekäme eine neue Funktion mit derselben Nummer sie) */
    void slotFunctionRemoved(quint32 id);
    /** Licht zum Ansehen: Zeit um, Gottesdienst gestartet, Schalter aus → beenden (ldcmcp_view.cpp) */
    void previewTick();

private:
    struct Tool
    {
        QString name, title, description;
        QJsonObject inputSchema;
        Role role = Role::Read;
        bool readOnly = true;
        bool destructive = false;
        bool idempotent = true;
        std::function<QJsonObject(const QJsonObject &args, QString &error)> run;
    };
    struct Session
    {
        QString client, clientVersion, protocol;
        QDateTime created, lastSeen;
    };
    /** Schreib-Zustand einer MCP-Sitzung (bleibt, auch wenn die Sitzung selbst verworfen wird) */
    struct WriteSession
    {
        QString client;
        QString backup;            ///< Sicherung vor der ersten Änderung („vor KI-Änderung …“)
        QDateTime started;
        QSet<quint32> created;     ///< in dieser Sitzung angelegte Funktionen
        int changes = 0;           ///< Änderungen in dieser Sitzung (Obergrenze gegen Fluten des Projekts)
        int objects = 0;           ///< angelegte Objekte (Funktionen, Lieder) in dieser Sitzung (Obergrenze)
        QSet<QString> humanEdits;  ///< von Menschen angelegte Funktionen/Lieder, die diese Sitzung geändert hat (Obergrenze)
        bool reverted = false;
    };
    /** Stufe M3 (ldcmcp_view.cpp): was angesehen wird – Werte je Lampe (Kanal → DMX) */
    struct Look
    {
        QString title;
        bool live = false;          ///< aktuelle Ausgabe
        qint64 function = -1;       ///< Funktion zum Einschalten (Szene bzw. Kollektion eines Lied-Teils)
        QHash<quint32, QHash<quint32, uchar>> values;
        QStringList notes;
    };
    /** eine Lampe im Bild: Platz im Raum, Farbe, Helligkeit 0…1 */
    struct Lamp
    {
        quint32 id = 0;
        QString name;
        bool placed = false, hasTarget = false;
        double x = 0, y = 0, z = 0, tx = 0, tz = 0;
        QColor color;
        double level = 0;
        QJsonObject decoded;
    };
    /** render_3d wartet auf einen Browser: die MCP-Antwort kommt später */
    struct Pending3d
    {
        QPointer<QHttpResponse> resp;
        QJsonValue rpcId;
        QString protocol, client, addr, title, camera;
        QStringList notes;
        QElapsedTimer started;
    };
    /** Licht zum Ansehen (preview_live) */
    struct Preview
    {
        qint64 function = -1;
        QString name, client, session;
        QDateTime until;
    };
    struct Rate
    {
        qint64 windowStart = 0;
        int requests = 0, failures = 0;
    };

    // Einstellungen
    void load();
    bool save();
    QJsonObject settingsJson() const;
    bool hardDisabled() const;
    bool keyMatches(const QString &presented) const;

    // HTTP und JSON-RPC
    void sendJson(QHttpResponse *resp, int status, const QJsonObject &body, const QHash<QString, QString> &headers = {}) const;
    void sendStatus(QHttpResponse *resp, int status) const;
    static QJsonObject rpcError(const QJsonValue &id, int code, const QString &message);
    static QJsonObject rpcResult(const QJsonValue &id, const QJsonValue &result);
    /** vor der Anmeldung: nur zu viele FALSCHE Schlüssel je Adresse sperren */
    bool authBlocked(const QString &addr, int &retryAfter);
    void authFailed(const QString &addr);
    /** nach der Anmeldung: Anfragen je Sitzung (bzw. je Schlüssel ohne Sitzung) */
    bool requestLimited(const QString &bucket, int &retryAfter);
    Rate &rateFor(const QString &key, qint64 now, bool &full);
    QJsonObject handleRpc(const QJsonObject &msg, const QString &sessionId, const QString &protocol,
                          const QString &remoteAddr, QString &newSessionId, int &httpStatus);
    QJsonObject callTool(const QString &name, const QJsonObject &args, const QString &protocol, const QString &client);
    /** Grenzen aus dem Schema (maxItems, freie Objekte) prüfen – auch in verschachtelten Listen */
    static bool checkLimits(const QJsonValue &v, const QJsonObject &schema, const QString &path, QString &error);

    // Werkzeuge
    void registerTools();
    void addTool(const QString &name, const QString &title, const QString &description, const QJsonObject &schema,
                 std::function<QJsonObject(const QJsonObject &, QString &)> run, Role role = Role::Read,
                 bool destructive = false, bool idempotent = false);
    void registerWriteTools();   ///< Stufe M2 (ldcmcp_write.cpp)
    void registerViewTools();    ///< Stufe M3 (ldcmcp_view.cpp)
    // Ansehen (Stufe M3, ldcmcp_view.cpp)
    bool resolveLook(const QJsonObject &args, Look &look, QString &error);
    QList<Lamp> lampsOf(const Look &look, QStringList &notes) const;
    QJsonObject toolRenderPlan(const QJsonObject &args, QString &error);
    QJsonObject toolDescribeLook(const QJsonObject &args, QString &error);
    QJsonObject toolRender3d(const QJsonObject &args, QString &error);
    QJsonObject toolPreviewLive(const QJsonObject &args, QString &error);
    QJsonObject toolStopPreview(const QJsonObject &args, QString &error);
    void finish3d(const QString &id, const QByteArray &png, const QString &error);
    QJsonValue snapshotReply(const QJsonObject &params, QString &errCode, QString &errMsg);
    /** läuft gerade ein Gottesdienst-Ablauf oder ein Lied live? Name, sonst leer */
    QString liveShowRunning() const;
    QJsonObject previewJson() const;
    void stopPreview(const QString &why);
    QJsonValue api(const QString &method, const QJsonObject &params = QJsonObject()) const;
    QJsonObject toolOverview(const QJsonObject &args, QString &error);
    QJsonObject toolListFixtures(const QJsonObject &args, QString &error);
    QJsonObject toolGetFixture(const QJsonObject &args, QString &error);
    QJsonObject toolListGroups(const QJsonObject &args, QString &error);
    QJsonObject toolListPalettes(const QJsonObject &args, QString &error);
    QJsonObject toolListFunctions(const QJsonObject &args, QString &error);
    QJsonObject toolGetScene(const QJsonObject &args, QString &error);
    QJsonObject toolGetCuelist(const QJsonObject &args, QString &error);
    QJsonObject toolGetEffect(const QJsonObject &args, QString &error);
    QJsonObject toolListSongs(const QJsonObject &args, QString &error);
    QJsonObject toolGetSong(const QJsonObject &args, QString &error);
    QJsonObject toolListServicePlans(const QJsonObject &args, QString &error);
    QJsonObject toolListLayouts(const QJsonObject &args, QString &error);
    QJsonObject toolLiveOutput(const QJsonObject &args, QString &error);
    QJsonObject toolFind(const QJsonObject &args, QString &error);

    // Werkzeuge zum Anlegen (Stufe M2, ldcmcp_write.cpp)
    QJsonObject toolCreateScene(const QJsonObject &args, QString &error);
    QJsonObject toolUpdateScene(const QJsonObject &args, QString &error);
    QJsonObject toolCreateSong(const QJsonObject &args, QString &error);
    QJsonObject toolUpdateSong(const QJsonObject &args, QString &error);
    QJsonObject toolCreateEffect(const QJsonObject &args, QString &error);
    QJsonObject toolCreateCuelist(const QJsonObject &args, QString &error);
    QJsonObject toolPlanService(const QJsonObject &args, QString &error);
    QJsonObject toolCreateGroup(const QJsonObject &args, QString &error);
    QJsonObject toolCreatePalette(const QJsonObject &args, QString &error);
    QJsonObject toolRenameFunction(const QJsonObject &args, QString &error);
    QJsonObject toolMoveToFolder(const QJsonObject &args, QString &error);
    QJsonObject toolDeleteFunction(const QJsonObject &args, QString &error);
    // Hilfen zum Anlegen
    /** API v2 mit Techniker-Rechten (Rolle „vorbereiten“); Fehlertext in error */
    QJsonValue apiWrite(const QString &method, const QJsonObject &params, QString &error);
    /** Gruppe per Name/ID (genau, sonst eindeutiger Teil des Namens) */
    qint64 resolveGroup(const QJsonValue &v, QString &error) const;
    /** Lampe per Name/ID */
    qint64 resolveFixture(const QJsonValue &v, QString &error) const;
    /** Werte-Angaben (groups/fixtures mit color, intensity …) in Ziele für scenecore.applySceneSpec umsetzen */
    QJsonArray sceneTargets(const QJsonObject &args, QList<quint32> &usedGroups, QStringList &warnings, QString &error);
    /** Werte einer Szene anwenden (neu oder vorhanden) über den gemeinsamen Kern; Ergebnis { values, warnings } */
    QJsonObject computeScene(const QJsonArray &current, const QJsonArray &targets, QString &error);
    /** ein Lied in QLC+ abbilden (songcore.materializeSteps), song wird fortgeschrieben; changed = Lied-Eintrag geändert */
    bool materializeSong(QJsonObject &song, bool &changed, QString &error);
    QString uniqueFunctionName(const QString &want) const;
    /** darf die KI dieses Ding ändern? aiOwned = von einer KI angelegt; sonst nur mit der Einstellung (und höchstens
        LDC_MCP_MAX_HUMAN_EDITS je Sitzung). key z. B. "f:12" / "s:<id>", hint = Zusatz für die Fehlermeldung */
    bool mayModify(const QString &what, const QString &key, bool aiOwned, const QString &hint, QString &error);
    bool isAiSong(const QString &songId) const;
    /** Kopie einer Szene „<Name> (KI)“ (Werte, Gruppen, Ordner, Zeiten); neue ID oder -1 */
    qint64 copyScene(quint32 id, QString &error);
    /** Fingerabdruck einer Szene (Name, Ordner, Werte, Gruppen, Zeiten) bzw. eines Lied-Eintrags – „danach geändert?“ */
    QString sceneStamp(quint32 id) const;
    static QString jsonStamp(const QJsonValue &v);
    /** Lied-Eintrag ohne die von LightDeck vergebenen Funktionsnummern (Teil-Szenen werden beim Neuberechnen neu angelegt) */
    static QString songStamp(const QJsonObject &song);
    /** Text für die Antwort: wo man es in LightDeck sieht */
    static QString whereToSee(const QString &type);

    // gemeinsamer JS-Kern (ldcmcp_core.cpp)
    bool loadCore(QString &error);
    QJSValue jsFromJson(const QJsonValue &v);
    QJsonValue jsToJson(const QJSValue &v);
    /** Funktion eines Kern-Moduls aufrufen; Argumente/Ergebnis als JSON */
    QJsonValue coreCall(const QString &module, const QString &fn, const QJsonArray &args, QString &error);
    /** Daten für die Umrechnung: { fixtures (fixture.list), groups (group.list), sim: { QLC-ID: { channels, wheelCaps } } } */
    QJsonObject coreEnvData() const;
    QJsonObject simFixture(const Fixture *fx) const;

    // Sicherung, Protokoll, Rückgängig, Markierung (ldcmcp_changes.cpp)
    /** vor der ersten Änderung einer Sitzung sichern; false = Sicherung fehlgeschlagen (dann nichts ändern) */
    /** newObjects = so viele Objekte will der Aufruf anlegen (Obergrenzen je Sitzung und für nicht übernommenes KI-Angelegtes) */
    bool ensureBackup(QString &error, int newObjects = 0);
    ChangeEntry &addChange(const QString &summary);
    void markCreated(const QList<quint32> &functions, const QStringList &songs, int entry);
    void unmark(const QList<quint32> &functions, const QStringList &songs);
    bool isAiCreated(quint32 function) const;
    QJsonObject undoEntry(int id, QString &errCode, QString &errMsg);
    QJsonObject revertSession(const QString &session, QString &errCode, QString &errMsg);
    void notifyChange(const ChangeEntry &e, const QString &what);

    // Hilfen zum Umrechnen
    QJsonObject fixtureCaps(const Fixture *fx) const;
    QJsonObject fixturePlace(const Fixture *fx) const;
    /** Werte einer Lampe (Kanal → DMX) als Farbe/Prozent/Grad/Programm */
    QJsonObject decodeValues(const Fixture *fx, const QHash<quint32, uchar> &values) const;
    /** Gruppen-Zusammenfassung: je Gruppe, deren Lampen alle Werte haben, die gemeinsamen Werte */
    QJsonArray groupSummary(const QHash<quint32, QJsonObject> &decoded, QSet<quint32> &covered) const;
    QJsonArray subGroups(quint32 groupId, bool parents) const;
    QJsonValue functionRef(quint32 id) const;
    QString functionName(quint32 id) const;
    /** Funktion per "id" oder "name" (genau, sonst enthalten); type leer = alle Typen */
    qint64 resolveFunction(const QJsonObject &args, const QStringList &types, QString &error) const;
    QJsonObject songIndex() const;   ///< { chasers: {id: title}, parts: {id: title}, bases: {id: title} }
    QString guideText() const;

private:
    Doc *m_doc;
    LdcApi *m_api;
    QString m_file;
    bool m_enabled = false;
    Role m_role = Role::Read;
    bool m_allowEditHuman = false;   ///< KI darf auch von Menschen angelegte Szenen/Lieder ändern (Standard aus)
    bool m_allowPreview = false;     ///< KI darf zum Ansehen Licht einschalten (Standard aus)
    QString m_keyHash;        ///< hex SHA-256 des Schlüssels
    QString m_keyHint;        ///< letzte 4 Zeichen (zum Wiedererkennen)
    QDateTime m_keyCreated, m_lastUsed, m_lastSaved;
    QString m_lastClient;
    QList<Tool> m_tools;
    QHash<QString, Session> m_sessions;
    QHash<QString, Rate> m_rates;
    QList<ChangeEntry> m_changes;   ///< Änderungsprotokoll (nur im Speicher, höchstens LDC_MCP_MAX_CHANGES)
    int m_nextChange = 1;
    QHash<QString, WriteSession> m_writeSessions;
    QString m_curSession, m_curClient, m_curTool;   ///< Sitzung/Programm/Werkzeug des gerade laufenden Aufrufs
    QJSEngine *m_js = nullptr;
    QHash<QString, QJSValue> m_modules;  ///< geladene Kern-Module (songcore, scenecore, plancore)
    QHash<QString, Pending3d> m_pending3d;   ///< offene 3D-Bilder (ID der Anfrage an die Browser)
    QString m_deferred;                  ///< gerade aufgeschobener Werkzeug-Aufruf (render_3d) – Antwort kommt später
    Preview m_preview;
    QTimer *m_previewTimer = nullptr;
};

#endif // LDCMCP_H
