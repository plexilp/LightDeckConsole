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

class Doc;
class LdcApi;
class Fixture;
class QHttpRequest;
class QHttpResponse;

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
 */
class LdcMcp : public QObject
{
    Q_OBJECT

public:
    LdcMcp(Doc *doc, LdcApi *api, QObject *parent = nullptr);

    static QString defaultFilePath();
    /** Pfad /mcp bearbeiten; false = nicht zuständig */
    bool handleHttp(QHttpRequest *req, QHttpResponse *resp);
    /** API-v2-Methoden mcp.* (Rechte prüft LdcApi: nur Admin) */
    QJsonValue dispatchApi(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);

    /** Rollen des MCP-Schlüssels */
    enum class Role { Read = 0, Prepare = 1 };

    /** Eintrag im Änderungsprotokoll (ab Stufe M2: jede Änderung durch die KI, mit Rückgängig) */
    struct ChangeEntry
    {
        QDateTime time;
        QString session;       ///< MCP-Sitzung (Mcp-Session-Id)
        QString client;        ///< Name des Programms (clientInfo.name)
        QString tool;
        QString summary;       ///< Kurzbeschreibung
        QList<quint32> functions;   ///< angelegte/geänderte Funktionen
        QString backup;        ///< Sicherung vor der ersten Änderung der Sitzung
        QJsonObject json() const;
    };

private:
    struct Tool
    {
        QString name, title, description;
        QJsonObject inputSchema;
        Role role = Role::Read;
        bool readOnly = true;
        std::function<QJsonObject(const QJsonObject &args, QString &error)> run;
    };
    struct Session
    {
        QString client, clientVersion, protocol;
        QDateTime created, lastSeen;
    };
    struct Rate
    {
        qint64 windowStart = 0;
        int requests = 0, failures = 0;
    };

    // Einstellungen
    void load();
    bool save() const;
    QJsonObject settingsJson() const;
    bool hardDisabled() const;
    bool keyMatches(const QString &presented) const;

    // HTTP und JSON-RPC
    void sendJson(QHttpResponse *resp, int status, const QJsonObject &body, const QHash<QString, QString> &headers = {}) const;
    void sendStatus(QHttpResponse *resp, int status) const;
    static QJsonObject rpcError(const QJsonValue &id, int code, const QString &message);
    static QJsonObject rpcResult(const QJsonValue &id, const QJsonValue &result);
    bool rateLimited(const QString &addr, bool failure, int &retryAfter);
    QJsonObject handleRpc(const QJsonObject &msg, const QString &sessionId, const QString &protocol,
                          const QString &remoteAddr, QString &newSessionId);
    QJsonObject callTool(const QString &name, const QJsonObject &args, const QString &protocol, const QString &client);

    // Werkzeuge
    void registerTools();
    void addTool(const QString &name, const QString &title, const QString &description, const QJsonObject &schema,
                 std::function<QJsonObject(const QJsonObject &, QString &)> run, Role role = Role::Read);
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
    QString m_keyHash;        ///< hex SHA-256 des Schlüssels
    QString m_keyHint;        ///< letzte 4 Zeichen (zum Wiedererkennen)
    QDateTime m_keyCreated, m_lastUsed;
    QString m_lastClient;
    QList<Tool> m_tools;
    QHash<QString, Session> m_sessions;
    QHash<QString, Rate> m_rates;
    QList<ChangeEntry> m_changes;   ///< Stufe M2: Änderungsprotokoll (in M1 leer)
};

#endif // LDCMCP_H
