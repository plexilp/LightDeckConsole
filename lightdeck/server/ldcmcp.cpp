/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp.cpp – MCP-Schnittstelle (Model Context Protocol): Endpunkt /mcp, Schlüssel, JSON-RPC (Konzept KONZEPT-MCP.md)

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

#include <QCryptographicHash>
#include <QRandomGenerator>
#include <QElapsedTimer>
#include <QJsonDocument>
#include <QSaveFile>
#include <QFileInfo>
#include <QFile>
#include <QDir>
#include <QUrl>
#include <QDebug>

#include "ldcmcp.h"
#include "ldcapi.h"
#include "ldcauth.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "qlcconfig.h"
#include "qhttpserver/qhttprequest.h"
#include "qhttpserver/qhttpresponse.h"

#define LDC_MCP_MAX_BODY (1024 * 1024)     ///< größte Anfrage (die HTTP-Schicht bricht ab 1 MB ab, s. qhttpconnection.cpp)
#define LDC_MCP_MAX_REQUESTS 600           ///< Anfragen je Adresse und Minute
#define LDC_MCP_MAX_FAILURES 10            ///< falsche Schlüssel je Adresse und Minute, danach 429
#define LDC_MCP_MAX_SESSIONS 64
#define LDC_MCP_RATE_TABLE 10000           ///< höchstens so viele Adressen/Sitzungen in der Begrenzungs-Tabelle

static const QStringList kProtocols = { "2025-11-25", "2025-06-18", "2025-03-26" };   ///< neueste zuerst

QJsonObject LdcMcp::ChangeEntry::json() const
{
    auto ids = [](const QList<quint32> &l) {
        QJsonArray a;
        for (quint32 id : l)
            a.append(qint64(id));
        return a;
    };
    return QJsonObject{ { "id", id }, { "time", time.toUTC().toString(Qt::ISODate) }, { "session", session }, { "client", client },
                        { "tool", tool }, { "summary", summary }, { "functions", ids(functions) }, { "created", ids(created) },
                        { "songs", QJsonArray::fromStringList(songs) }, { "backup", backup }, { "undoable", undoable && !undone },
                        { "undone", undone }, { "note", note } };
}

LdcMcp::LdcMcp(Doc *doc, LdcApi *api, QObject *parent)
    : QObject(parent)
    , m_doc(doc)
    , m_api(api)
    , m_file(defaultFilePath())
{
    load();
    registerTools();
    registerWriteTools();
    registerViewTools();
    connect(m_doc, SIGNAL(functionRemoved(quint32)), this, SLOT(slotFunctionRemoved(quint32)));
}

QString LdcMcp::defaultFilePath()
{
    const QString env = qEnvironmentVariable("LDC_MCP_FILE");
    if (!env.isEmpty())
        return env;
    // neben der Anmeldedatei (gleicher Ordner, auch in Tests mit eigenem LDC_AUTH_FILE)
    return QFileInfo(LdcAuth::defaultFilePath()).absolutePath() + "/lightdeck-mcp.json";
}

bool LdcMcp::hardDisabled() const
{
    const QString v = qEnvironmentVariable("LDC_MCP_DISABLED");
    return !v.isEmpty() && v != "0";
}

/*********************************************************************
 * Einstellungen (eigene Datei, nie im Projekt)
 *********************************************************************/

void LdcMcp::load()
{
    QFile f(m_file);
    if (!f.open(QIODevice::ReadOnly))
        return;
    const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
    m_enabled = o.value("enabled").toBool(false);
    m_role = o.value("role").toString() == "prepare" ? Role::Prepare : Role::Read;
    m_allowEditHuman = o.value("allowEditHuman").toBool(false);
    m_allowPreview = o.value("allowPreview").toBool(false);
    m_keyHash = o.value("keyHash").toString();
    if (m_keyHash.size() != 64)
        m_keyHash.clear();
    m_keyHint = o.value("keyHint").toString().left(4);
    m_keyCreated = QDateTime::fromString(o.value("keyCreated").toString(), Qt::ISODate);
    m_lastUsed = QDateTime::fromString(o.value("lastUsed").toString(), Qt::ISODate);
    m_lastClient = o.value("lastClient").toString().left(80);
}

bool LdcMcp::save()
{
    m_lastSaved = QDateTime::currentDateTime();
    QDir().mkpath(QFileInfo(m_file).absolutePath());
    QSaveFile f(m_file);
    if (!f.open(QIODevice::WriteOnly))
    {
        qWarning() << "LightDeck MCP: cannot save settings to" << m_file;
        return false;
    }
    const QJsonObject o{ { "version", 1 }, { "enabled", m_enabled }, { "role", m_role == Role::Prepare ? "prepare" : "read" },
                         { "keyHash", m_keyHash }, { "keyHint", m_keyHint },
                         { "keyCreated", m_keyCreated.isValid() ? m_keyCreated.toUTC().toString(Qt::ISODate) : QString() },
                         { "lastUsed", m_lastUsed.isValid() ? m_lastUsed.toUTC().toString(Qt::ISODate) : QString() },
                         { "lastClient", m_lastClient }, { "allowEditHuman", m_allowEditHuman }, { "allowPreview", m_allowPreview } };
    f.write(QJsonDocument(o).toJson());
    f.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    return f.commit();
}

QJsonObject LdcMcp::settingsJson() const
{
    QJsonArray sessions;
    for (auto it = m_sessions.constBegin(); it != m_sessions.constEnd(); ++it)
        sessions.append(QJsonObject{ { "client", it.value().client }, { "version", it.value().clientVersion },
                                     { "lastSeen", it.value().lastSeen.toUTC().toString(Qt::ISODate) } });
    QJsonArray tools;
    for (const Tool &t : m_tools)
        tools.append(t.name);
    return QJsonObject{ { "enabled", m_enabled && !hardDisabled() }, { "disabledByServer", hardDisabled() },
                        { "role", m_role == Role::Prepare ? "prepare" : "read" }, { "allowEditHuman", m_allowEditHuman },
                        { "allowPreview", m_allowPreview }, { "preview", previewJson() },
                        { "hasKey", !m_keyHash.isEmpty() }, { "keyHint", m_keyHint },
                        { "keyCreated", m_keyCreated.isValid() ? QJsonValue(m_keyCreated.toUTC().toString(Qt::ISODate)) : QJsonValue() },
                        { "lastUsed", m_lastUsed.isValid() ? QJsonValue(m_lastUsed.toUTC().toString(Qt::ISODate)) : QJsonValue() },
                        { "lastClient", m_lastClient }, { "path", "/mcp" }, { "sessions", sessions }, { "tools", tools },
                        { "changes", qint64(m_changes.size()) } };
}

QJsonValue LdcMcp::dispatchApi(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    if (method == "mcp.settings.get")
        return settingsJson();
    if (method == "mcp.settings.set")
    {
        if (params.contains("role"))
        {
            const QString r = params.value("role").toString();
            if (r != "read" && r != "prepare")
            {
                errCode = "invalid"; errMsg = "\"role\": read oder prepare";
                return QJsonValue();
            }
            m_role = r == "prepare" ? Role::Prepare : Role::Read;
        }
        if (params.contains("allowEditHuman"))
        {
            if (!params.value("allowEditHuman").isBool())
            {
                errCode = "invalid"; errMsg = "\"allowEditHuman\" (true/false) fehlt";
                return QJsonValue();
            }
            m_allowEditHuman = params.value("allowEditHuman").toBool();
        }
        if (params.contains("allowPreview"))
        {
            if (!params.value("allowPreview").isBool())
            {
                errCode = "invalid"; errMsg = "\"allowPreview\" (true/false) fehlt";
                return QJsonValue();
            }
            m_allowPreview = params.value("allowPreview").toBool();
            if (!m_allowPreview)
                stopPreview("off");
        }
        if (params.contains("enabled"))
        {
            if (!params.value("enabled").isBool())
            {
                errCode = "invalid"; errMsg = "\"enabled\" (true/false) fehlt";
                return QJsonValue();
            }
            if (params.value("enabled").toBool() && hardDisabled())
            {
                errCode = "forbidden"; errMsg = "Der KI-Zugang ist auf diesem Gerät abgeschaltet (LDC_MCP_DISABLED).";
                return QJsonValue();
            }
            m_enabled = params.value("enabled").toBool();
            if (!m_enabled)
            {
                m_sessions.clear();
                stopPreview("off");
            }
        }
        save();
        return settingsJson();
    }
    if (method == "mcp.key.create")
    {
        // 32 Zufallsbytes → Base64url; gespeichert wird nur der SHA-256
        QByteArray raw(32, 0);
        QRandomGenerator *rng = QRandomGenerator::system();
        for (int i = 0; i < raw.size(); i++)
            raw[i] = char(rng->bounded(256));
        const QString key = "ldc_" + QString::fromLatin1(raw.toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals));
        m_keyHash = QString::fromLatin1(QCryptographicHash::hash(key.toUtf8(), QCryptographicHash::Sha256).toHex());
        m_keyHint = key.right(4);
        m_keyCreated = QDateTime::currentDateTime();
        m_lastUsed = QDateTime();
        m_lastClient.clear();
        m_sessions.clear();
        if (!save())
        {
            errCode = "failed"; errMsg = "Einstellungen konnten nicht gespeichert werden";
            return QJsonValue();
        }
        QJsonObject o = settingsJson();
        o.insert("key", key);   // nur in dieser Antwort, danach nie wieder
        return o;
    }
    if (method == "mcp.key.revoke")
    {
        m_keyHash.clear();
        m_keyHint.clear();
        m_keyCreated = QDateTime();
        m_sessions.clear();
        save();
        return settingsJson();
    }
    if (method == "mcp.changes.get")
    {
        QJsonArray out;
        for (int i = m_changes.size() - 1; i >= 0; i--)
            out.append(m_changes.at(i).json());
        QJsonArray sessions;
        for (auto it = m_writeSessions.constBegin(); it != m_writeSessions.constEnd(); ++it)
            sessions.append(QJsonObject{ { "session", it.key() }, { "client", it.value().client }, { "backup", it.value().backup },
                                         { "started", it.value().started.toUTC().toString(Qt::ISODate) }, { "reverted", it.value().reverted },
                                         { "backupExists", !it.value().backup.isEmpty() && m_api->backupExists(it.value().backup) } });
        return QJsonObject{ { "entries", out }, { "sessions", sessions } };
    }
    if (method == "mcp.snapshot.reply")
        return snapshotReply(params, errCode, errMsg);
    if (method == "mcp.preview.get")
        return previewJson();
    if (method == "mcp.preview.stop")
    {
        const bool was = m_preview.function >= 0;
        stopPreview("user");
        return QJsonObject{ { "stopped", was } };
    }
    if (method == "mcp.changes.undo")
        return undoEntry(params.value("id").toInt(-1), errCode, errMsg);
    if (method == "mcp.session.revert")
        return revertSession(params.value("session").toString().left(128), errCode, errMsg);
    if (method == "mcp.marks.accept")
    {
        // „✓ übernehmen“: Markierung „von KI“ entfernen (Funktionen und/oder Lieder, all = alles)
        QList<quint32> fns;
        QStringList songs;
        const QJsonObject marks = LdcProjectData::forDoc(m_doc)->value("aiCreated").toObject();
        if (params.value("all").toBool())
        {
            for (const QString &k : marks.value("functions").toObject().keys())
                fns.append(k.toUInt());
            songs = marks.value("songs").toObject().keys();
        }
        for (const QJsonValue &v : params.value("functions").toArray())
            fns.append(quint32(v.toInteger(-1)));
        for (const QJsonValue &v : params.value("songs").toArray())
            songs.append(v.toString().left(64));
        if (fns.isEmpty() && songs.isEmpty())
        {
            errCode = "invalid"; errMsg = "\"functions\", \"songs\" oder \"all\" angeben";
            return QJsonValue();
        }
        unmark(fns, songs);
        return QJsonObject{ { "accepted", qint64(fns.size() + songs.size()) } };
    }
    errCode = "unknown";
    errMsg = "Unbekannte Methode: " + method;
    return QJsonValue();
}

bool LdcMcp::keyMatches(const QString &presented) const
{
    if (m_keyHash.size() != 64 || presented.isEmpty() || presented.size() > 512)
        return false;
    // Hashes vergleichen (feste Länge), ohne frühen Abbruch: die Laufzeit verrät nichts über den Schlüssel
    const QByteArray a = QCryptographicHash::hash(presented.toUtf8(), QCryptographicHash::Sha256);
    const QByteArray b = QByteArray::fromHex(m_keyHash.toLatin1());
    if (a.size() != 32 || b.size() != 32)
        return false;
    unsigned char diff = 0;
    for (int i = 0; i < 32; i++)
        diff |= uchar(a.at(i)) ^ uchar(b.at(i));
    return diff == 0;
}

/*********************************************************************
 * HTTP (Streamable HTTP, nur JSON-Antworten)
 *********************************************************************/

void LdcMcp::sendJson(QHttpResponse *resp, int status, const QJsonObject &body, const QHash<QString, QString> &headers) const
{
    const QByteArray data = QJsonDocument(body).toJson(QJsonDocument::Compact);
    resp->setHeader("Content-Type", "application/json; charset=utf-8");
    resp->setHeader("Cache-Control", "no-store");
    for (auto it = headers.constBegin(); it != headers.constEnd(); ++it)
        resp->setHeader(it.key(), it.value());
    resp->setHeader("Content-Length", QString::number(data.size()));
    resp->writeHead(status);
    resp->end(data);
}

void LdcMcp::sendStatus(QHttpResponse *resp, int status) const
{
    resp->setHeader("Content-Length", "0");
    resp->writeHead(status);
    resp->end();
}

QJsonObject LdcMcp::rpcError(const QJsonValue &id, int code, const QString &message)
{
    return QJsonObject{ { "jsonrpc", "2.0" }, { "id", id.isUndefined() ? QJsonValue() : id },
                        { "error", QJsonObject{ { "code", code }, { "message", message } } } };
}

QJsonObject LdcMcp::rpcResult(const QJsonValue &id, const QJsonValue &result)
{
    return QJsonObject{ { "jsonrpc", "2.0" }, { "id", id }, { "result", result } };
}

LdcMcp::Rate &LdcMcp::rateFor(const QString &key, qint64 now, bool &full)
{
    full = false;
    if (m_rates.size() > 1000 && !m_rates.contains(key))
    {
        for (auto it = m_rates.begin(); it != m_rates.end();)
            it = now - it.value().windowStart > 60000 ? m_rates.erase(it) : std::next(it);
        // sehr viele Adressen in einer Minute (z. B. IPv6): neue abweisen statt die Tabelle wachsen zu lassen
        full = m_rates.size() > LDC_MCP_RATE_TABLE;
    }
    static Rate dummy;
    if (full)
        return dummy;
    Rate &r = m_rates[key];
    if (now - r.windowStart > 60000)
        r = Rate{ now, 0, 0 };
    return r;
}

bool LdcMcp::authBlocked(const QString &addr, int &retryAfter)
{
    // vor der Prüfung des Schlüssels zählen nur FALSCHE Versuche: wer den richtigen Schlüssel hat, kommt weiter durch
    // (sonst könnte jeder hinter demselben Proxy/NAT den Assistenten aussperren)
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    bool full = false;
    Rate &r = rateFor("a:" + addr, now, full);
    retryAfter = full ? 60 : int(qMax<qint64>(1, (r.windowStart + 60000 - now) / 1000));
    return full || r.failures >= LDC_MCP_MAX_FAILURES;
}

void LdcMcp::authFailed(const QString &addr)
{
    bool full = false;
    Rate &r = rateFor("a:" + addr, QDateTime::currentMSecsSinceEpoch(), full);
    if (!full)
        r.failures++;
}

bool LdcMcp::requestLimited(const QString &bucket, int &retryAfter)
{
    // nach erfolgreicher Anmeldung: Anfragen je Sitzung bzw. je Schlüssel (ohne Sitzung)
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    bool full = false;
    Rate &r = rateFor(bucket, now, full);
    retryAfter = full ? 60 : int(qMax<qint64>(1, (r.windowStart + 60000 - now) / 1000));
    if (full)
        return true;
    return ++r.requests > LDC_MCP_MAX_REQUESTS;
}

bool LdcMcp::handleHttp(QHttpRequest *req, QHttpResponse *resp)
{
    if (req->url().path() != "/mcp")
        return false;

    // aus (Standard) oder vom Server abgeschaltet: als gäbe es den Endpunkt nicht
    if (!m_enabled || hardDisabled())
    {
        // ohne Inhalt: verrät nicht, dass es hier einen (abgeschalteten) KI-Zugang gibt
        sendStatus(resp, 404);
        return true;
    }
    // Browser dürfen nur von derselben, lokalen Herkunft kommen (DNS-Rebinding, fremde Webseiten); Programme senden kein Origin
    if (!req->header("Origin").isEmpty() && !LdcAuth::originAllowed(req))
    {
        sendJson(resp, 403, rpcError(QJsonValue(), -32600, "Origin not allowed"));
        return true;
    }
    const QString method = req->methodString();
    if (method != "HTTP_POST" && method != "HTTP_DELETE")
    {
        // kein SSE-Strom (GET) – Antworten kommen immer direkt als JSON
        sendJson(resp, 405, rpcError(QJsonValue(), -32600, "Only POST (and DELETE to end a session) is supported"),
                 { { "Allow", "POST, DELETE" } });
        return true;
    }
    const QString addr = req->remoteAddress();
    int retry = 0;

    // Anmeldung: Bearer-Schlüssel (vorher wird nichts gezählt außer falschen Versuchen)
    const QString auth = req->header("Authorization").trimmed();
    const QString key = auth.left(7).compare("Bearer ", Qt::CaseInsensitive) == 0 ? auth.mid(7).trimmed() : QString();
    if (!keyMatches(key))
    {
        const bool limited = authBlocked(addr, retry);
        if (!limited)
            authFailed(addr);
        qWarning().noquote() << "LightDeck MCP: Anmeldung abgelehnt von" << addr;
        if (limited)
            sendJson(resp, 429, rpcError(QJsonValue(), -32001, "Too many failed attempts, try again later"),
                     { { "Retry-After", QString::number(retry) } });
        else
            sendJson(resp, 401, rpcError(QJsonValue(), -32001, "Unauthorized: missing or wrong MCP key (Authorization: Bearer <key>)"),
                     { { "WWW-Authenticate", "Bearer realm=\"LightDeck Console\"" } });
        return true;
    }

    const QString sessionId = req->header("Mcp-Session-Id").trimmed().left(128);
    // allgemeine Begrenzung erst nach dem Schlüssel: je Sitzung, ohne (gültige) Sitzung je Schlüssel
    if (requestLimited(m_sessions.contains(sessionId) ? "s:" + sessionId : QStringLiteral("k:"), retry))
    {
        sendJson(resp, 429, rpcError(QJsonValue(), -32000, "Too many requests, try again later"),
                 { { "Retry-After", QString::number(retry) } });
        return true;
    }
    if (method == "HTTP_DELETE")
    {
        m_sessions.remove(sessionId);
        sendStatus(resp, 204);
        return true;
    }
    if (req->body().size() > LDC_MCP_MAX_BODY)
    {
        sendJson(resp, 413, rpcError(QJsonValue(), -32600, "Request too large"));
        return true;
    }
    // Version aus der Kopfzeile (ab 2025-06-18 Pflicht nach initialize); ohne: 2025-03-26
    QString protocol = req->header("MCP-Protocol-Version").trimmed();
    if (!protocol.isEmpty() && !kProtocols.contains(protocol))
    {
        sendJson(resp, 400, rpcError(QJsonValue(), -32600, "Unsupported MCP-Protocol-Version " + protocol.left(40)
                                                                + " (supported: " + kProtocols.join(", ") + ")"));
        return true;
    }
    if (protocol.isEmpty())
        protocol = m_sessions.contains(sessionId) ? m_sessions.value(sessionId).protocol : QStringLiteral("2025-03-26");

    QJsonParseError perr;
    const QJsonDocument doc = QJsonDocument::fromJson(req->body(), &perr);
    if (perr.error != QJsonParseError::NoError)
    {
        sendJson(resp, 400, rpcError(QJsonValue(), -32700, "Parse error"));
        return true;
    }
    if (doc.isArray())
    {
        sendJson(resp, 400, rpcError(QJsonValue(), -32600, "Batch requests are not supported"));
        return true;
    }
    const QJsonObject msg = doc.object();
    if (msg.value("jsonrpc").toString() != "2.0")
    {
        sendJson(resp, 400, rpcError(msg.value("id"), -32600, "Invalid request (jsonrpc must be \"2.0\")"));
        return true;
    }
    // Benachrichtigungen und Antworten des Clients: angenommen, ohne Inhalt
    if (!msg.contains("id") || !msg.contains("method"))
    {
        sendStatus(resp, 202);
        return true;
    }

    if (m_sessions.contains(sessionId))
        m_sessions[sessionId].lastSeen = QDateTime::currentDateTime();
    QString newSession;
    int status = 200;
    const QJsonObject answer = handleRpc(msg, sessionId, protocol, addr, newSession, status);
    m_lastUsed = QDateTime::currentDateTime();
    if (!m_deferred.isEmpty())
    {
        // render_3d: die Antwort kommt, wenn ein Browser das Bild schickt (oder nach der Wartezeit) – finish3d
        if (m_pending3d.contains(m_deferred))
            m_pending3d[m_deferred].resp = resp;
        m_deferred.clear();
        return true;
    }
    QHash<QString, QString> headers;
    if (!newSession.isEmpty())
        headers.insert("Mcp-Session-Id", newSession);
    sendJson(resp, status, answer, headers);
    return true;
}

/*********************************************************************
 * JSON-RPC
 *********************************************************************/

QJsonObject LdcMcp::handleRpc(const QJsonObject &msg, const QString &sessionId, const QString &protocolIn,
                              const QString &remoteAddr, QString &newSessionId, int &httpStatus)
{
    // JSON-RPC: id ist Zahl oder Text
    const QJsonValue rawId = msg.value("id");
    const QJsonValue id = rawId.isString() ? QJsonValue(rawId.toString().left(200)) : rawId.isDouble() ? rawId : QJsonValue();
    const QString method = msg.value("method").toString();
    const QJsonObject params = msg.value("params").toObject();
    const QString client = m_sessions.contains(sessionId) ? m_sessions.value(sessionId).client : QStringLiteral("MCP");

    if (method == "initialize")
    {
        const QString wanted = params.value("protocolVersion").toString();
        const QString version = kProtocols.contains(wanted) ? wanted : kProtocols.first();
        const QJsonObject info = params.value("clientInfo").toObject();
        Session s;
        // nur druckbare Zeichen (der Name landet im Protokoll)
        auto clean = [](const QString &in, int max) {
            QString out;
            for (const QChar c : in)
                out += c.isPrint() ? c : QChar(' ');
            return out.simplified().left(max);
        };
        s.client = clean(info.value("name").toString(), 60);
        if (s.client.isEmpty())
            s.client = QStringLiteral("MCP");
        s.clientVersion = clean(info.value("version").toString(), 30);
        s.protocol = version;
        s.created = s.lastSeen = QDateTime::currentDateTime();
        if (m_sessions.size() >= LDC_MCP_MAX_SESSIONS)
        {
            // älteste Sitzung verwerfen
            auto oldest = m_sessions.begin();
            for (auto it = m_sessions.begin(); it != m_sessions.end(); ++it)
                if (it.value().lastSeen < oldest.value().lastSeen)
                    oldest = it;
            m_sessions.erase(oldest);
        }
        newSessionId = QString::fromLatin1(QByteArray::number(QRandomGenerator::system()->generate64(), 16)
                                           + QByteArray::number(QRandomGenerator::system()->generate64(), 16));
        m_sessions.insert(newSessionId, s);
        const QString last = s.client + (s.clientVersion.isEmpty() ? QString() : " " + s.clientVersion);
        // nicht bei jedem initialize schreiben (SD-Karte): beim ersten Mal, sonst höchstens einmal je Minute (auch bei
        // abwechselnden Programmnamen) und nur, wenn sich etwas geändert hat oder eine Stunde vorbei ist
        const QDateTime now = QDateTime::currentDateTime();
        const bool first = m_lastClient.isEmpty() || !m_lastSaved.isValid();
        const bool due = !m_lastSaved.isValid() || m_lastSaved.secsTo(now) >= 60;
        if (first || (due && (last != m_lastClient || !m_lastUsed.isValid() || m_lastUsed.secsTo(now) > 3600)))
        {
            m_lastClient = last;
            m_lastUsed = QDateTime::currentDateTime();
            save();
        }
        m_api->addLog("KI: " + s.client, "mcp", remoteAddr, "mcp.initialize", "protocol " + version);
        return rpcResult(id, QJsonObject{
            { "protocolVersion", version },
            { "capabilities", QJsonObject{ { "tools", QJsonObject{ { "listChanged", false } } },
                                           { "resources", QJsonObject{ { "listChanged", false } } },
                                           { "prompts", QJsonObject{ { "listChanged", false } } } } },
            { "serverInfo", QJsonObject{ { "name", "lightdeck-console" }, { "title", "LightDeck Console" },
                                         { "version", QStringLiteral(APPVERSION) } } },
            { "instructions", guideText() } });
    }
    if (method == "ping")
        return rpcResult(id, QJsonObject());
    if (method == "tools/list")
    {
        QJsonArray list;
        const bool modern = protocolIn != "2025-03-26";
        for (const Tool &t : m_tools)
        {
            if (t.role == Role::Prepare && m_role != Role::Prepare)
                continue;
            QJsonObject o{ { "name", t.name }, { "description", t.description }, { "inputSchema", t.inputSchema },
                           { "annotations", QJsonObject{ { "title", t.title }, { "readOnlyHint", t.readOnly },
                                                         { "destructiveHint", t.destructive }, { "idempotentHint", t.idempotent },
                                                         { "openWorldHint", false } } } };
            if (modern)
                o.insert("title", t.title);
            list.append(o);
        }
        return rpcResult(id, QJsonObject{ { "tools", list } });
    }
    if (method == "tools/call")
    {
        const QString name = params.value("name").toString();
        bool known = false;
        for (const Tool &t : m_tools)
            known = known || (t.name == name && (t.role == Role::Read || m_role == Role::Prepare));
        if (!known)
            return rpcError(id, -32602, "Unknown tool: " + name.left(80));
        if (params.contains("arguments") && !params.value("arguments").isObject())
            return rpcError(id, -32602, "\"arguments\" must be an object");
        // Schreib-Werkzeuge nur in einer Sitzung, die initialize vergeben hat (kein gemeinsamer Schreib-Zustand ohne Sitzung,
        // keine selbst ausgedachten Sitzungs-IDs). 404 = Sitzung unbekannt (z. B. nach einem Neustart): der Client beginnt neu.
        bool writes = false;
        for (const Tool &t : m_tools)
            writes = writes || (t.name == name && t.role == Role::Prepare);
        if (writes && !m_sessions.contains(sessionId))
        {
            httpStatus = sessionId.isEmpty() ? 400 : 404;
            return rpcError(id, -32600, sessionId.isEmpty()
                ? "This tool changes the project and needs an MCP session: send \"initialize\" first and pass the returned Mcp-Session-Id header."
                : "Unknown or expired MCP session (e.g. after a restart of LightDeck): send \"initialize\" again and use the new Mcp-Session-Id.");
        }
        QElapsedTimer timer;
        timer.start();
        m_curSession = sessionId;
        m_curClient = client;
        m_curTool = name;
        const QJsonObject result = callTool(name, params.value("arguments").toObject(), protocolIn, client);
        m_curSession.clear();
        if (!m_deferred.isEmpty() && m_pending3d.contains(m_deferred))
        {
            Pending3d &pd = m_pending3d[m_deferred];
            pd.rpcId = id;
            pd.protocol = protocolIn;
            pd.client = client;
            pd.addr = remoteAddr;
            pd.started.start();
            return QJsonObject();
        }
        const bool failed = result.value("isError").toBool();
        const QString err = failed ? result.value("content").toArray().at(0).toObject().value("text").toString().left(160) : QString();
        m_api->addLog("KI: " + client, "mcp", remoteAddr, "mcp." + name, QString("%1 ms").arg(timer.elapsed()), err);
        qInfo().noquote() << "LightDeck MCP:" << client << name << timer.elapsed() << "ms" << (failed ? "Fehler: " + err : QString("ok"));
        return rpcResult(id, result);
    }
    if (method == "resources/list")
    {
        return rpcResult(id, QJsonObject{ { "resources", QJsonArray{
            QJsonObject{ { "uri", "lightdeck://guide" }, { "name", "guide" }, { "title", "Best practice for LightDeck projects" },
                         { "description", "How good LightDeck Console projects are built (groups, palettes, songs = base + changes, naming)." },
                         { "mimeType", "text/markdown" } },
            QJsonObject{ { "uri", "lightdeck://overview" }, { "name", "overview" }, { "title", "Project overview" },
                         { "description", "Same as the get_overview tool: fixtures, groups, palettes, functions, songs, room." },
                         { "mimeType", "application/json" } } } } });
    }
    if (method == "resources/templates/list")
        return rpcResult(id, QJsonObject{ { "resourceTemplates", QJsonArray() } });
    if (method == "resources/read")
    {
        const QString uri = params.value("uri").toString();
        QString text, mime;
        if (uri == "lightdeck://guide")
        {
            text = guideText();
            mime = "text/markdown";
        }
        else if (uri == "lightdeck://overview")
        {
            QString e;
            QJsonObject o = toolOverview(QJsonObject(), e);
            o.remove("guide");
            text = QString::fromUtf8(QJsonDocument(o).toJson(QJsonDocument::Compact));
            mime = "application/json";
        }
        else
            return rpcError(id, -32002, "Resource not found: " + uri.left(80));
        return rpcResult(id, QJsonObject{ { "contents", QJsonArray{ QJsonObject{ { "uri", uri }, { "mimeType", mime }, { "text", text } } } } });
    }
    if (method == "prompts/list")
    {
        return rpcResult(id, QJsonObject{ { "prompts", QJsonArray{
            QJsonObject{ { "name", "plan_song" }, { "title", "Lied einrichten (plan the lighting for a song)" },
                         { "description", "Plan the lighting of a worship song the LightDeck way: base scene + parts with changes." },
                         { "arguments", QJsonArray{
                             QJsonObject{ { "name", "title" }, { "description", "Song title" }, { "required", true } },
                             QJsonObject{ { "name", "mood" }, { "description", "Desired mood, e.g. calm, festive, Advent" }, { "required", false } },
                             QJsonObject{ { "name", "structure" }, { "description", "Song structure, e.g. Intro, Verse 1, Chorus, Verse 2, Chorus, Outro" }, { "required", false } } } } },
            QJsonObject{ { "name", "review_project" }, { "title", "Review the project" },
                         { "description", "Review the project structure (groups, palettes, naming, folders, duplicates) and suggest improvements." },
                         { "arguments", QJsonArray() } } } } });
    }
    if (method == "prompts/get")
    {
        const QString name = params.value("name").toString();
        const QJsonObject a = params.value("arguments").toObject();
        QString text;
        if (name == "plan_song")
        {
            const QString title = a.value("title").toString().left(120);
            if (title.isEmpty())
                return rpcError(id, -32602, "Argument \"title\" is required");
            text = QString("Plan the lighting for the song \"%1\" in LightDeck Console.%2%3\n\n"
                           "1. Call get_overview and read the guide. Then use find to check whether the song (or a similar one) already exists "
                           "(list_songs / get_song) and which scenes, groups and palettes you can reuse.\n"
                           "2. Propose a base scene (calm, camera-friendly) using groups, then the parts (intro, verses, chorus, bridge, outro) "
                           "as changes relative to the base: energy steps, colours per group, effects only where they help.\n"
                           "3. Name everything clearly and put it in the folder \"Lieder\" (or the folder the project already uses for songs).\n"
                           "4. This connection may be read-only: if no create tools are listed, present the plan as a clear list the user can "
                           "build in Einrichten > Lieder, with group names, colours (hex) and intensities in %.")
                       .arg(title, a.value("mood").toString().isEmpty() ? QString() : "\nDesired mood: " + a.value("mood").toString().left(200),
                            a.value("structure").toString().isEmpty() ? QString() : "\nStructure: " + a.value("structure").toString().left(400));
        }
        else if (name == "review_project")
            text = "Review this LightDeck Console project. Call get_overview, list_groups, list_palettes and list_functions. "
                   "Check against the guide: are groups used instead of single fixtures, are there duplicate or near-identical scenes, "
                   "unclear names, functions outside folders, songs without parts, fixtures without room position? "
                   "Report findings as a short prioritised list with concrete suggestions (names, groups, folders).";
        else
            return rpcError(id, -32602, "Unknown prompt: " + name.left(80));
        return rpcResult(id, QJsonObject{ { "messages", QJsonArray{ QJsonObject{ { "role", "user" },
                                                                                 { "content", QJsonObject{ { "type", "text" }, { "text", text } } } } } } });
    }
    if (method == "logging/setLevel" || method == "completion/complete")
        return rpcResult(id, QJsonObject());
    return rpcError(id, -32601, "Method not found: " + method.left(80));
}

QJsonObject LdcMcp::callTool(const QString &name, const QJsonObject &args, const QString &protocol, const QString &client)
{
    Q_UNUSED(client)
    for (const Tool &t : m_tools)
    {
        if (t.name != name)
            continue;
        QString error;
        const QJsonObject out = checkLimits(args, t.inputSchema, QString(), error) ? t.run(args, error) : QJsonObject();
        if (!error.isEmpty())
            return QJsonObject{ { "content", QJsonArray{ QJsonObject{ { "type", "text" }, { "text", error } } } }, { "isError", true } };
        // Bilder (Stufe M3): "_image" = PNG als Base64 → MCP-Bild-Inhalt, der Rest als Text/structuredContent
        QJsonObject data = out;
        const QString image = data.take("_image").toString();
        QJsonArray content;
        if (!image.isEmpty())
            content.append(QJsonObject{ { "type", "image" }, { "data", image }, { "mimeType", "image/png" } });
        content.append(QJsonObject{ { "type", "text" }, { "text", QString::fromUtf8(QJsonDocument(data).toJson(QJsonDocument::Compact)) } });
        QJsonObject result{ { "content", content }, { "isError", false } };
        if (protocol != "2025-03-26")
            result.insert("structuredContent", data);
        return result;
    }
    return QJsonObject{ { "content", QJsonArray{ QJsonObject{ { "type", "text" }, { "text", "Unknown tool" } } } }, { "isError", true } };
}

bool LdcMcp::checkLimits(const QJsonValue &v, const QJsonObject &schema, const QString &path, QString &error)
{
    // Grenzen aus dem Schema auch im Server durchsetzen (das Modell muss sich nicht an das Schema halten)
    if (v.isArray())
    {
        const QJsonArray a = v.toArray();
        const int max = schema.contains("maxItems") ? schema.value("maxItems").toInt() : 200;
        if (a.size() > max)
        {
            error = QString("Too many entries in \"%1\" (at most %2).").arg(path.isEmpty() ? QStringLiteral("arguments") : path).arg(max);
            return false;
        }
        const QJsonObject items = schema.value("items").toObject();
        for (int i = 0; i < a.size(); i++)
            if (!checkLimits(a.at(i), items, QString("%1[%2]").arg(path).arg(i), error))
                return false;
        return true;
    }
    if (v.isObject())
    {
        const QJsonObject o = v.toObject();
        const QJsonObject props = schema.value("properties").toObject();
        if (props.isEmpty() && o.size() > 32)
        {
            error = QString("Too many entries in \"%1\" (at most 32).").arg(path.isEmpty() ? QStringLiteral("arguments") : path);
            return false;
        }
        for (auto it = o.constBegin(); it != o.constEnd(); ++it)
            if (!checkLimits(it.value(), props.value(it.key()).toObject(), path.isEmpty() ? it.key() : path + "." + it.key(), error))
                return false;
        return true;
    }
    if (v.isString() && v.toString().size() > 20000)
    {
        error = QString("\"%1\" is too long (at most 20000 characters).").arg(path);
        return false;
    }
    return true;
}

void LdcMcp::addTool(const QString &name, const QString &title, const QString &description, const QJsonObject &schema,
                     std::function<QJsonObject(const QJsonObject &, QString &)> run, Role role, bool destructive, bool idempotent)
{
    Tool t;
    t.name = name;
    t.title = title;
    t.description = description;
    t.inputSchema = schema;
    t.role = role;
    t.readOnly = role == Role::Read;
    t.destructive = destructive;
    t.idempotent = t.readOnly || idempotent;
    t.run = std::move(run);
    m_tools.append(t);
}

QJsonValue LdcMcp::api(const QString &method, const QJsonObject &params) const
{
    // Lesen mit den Rechten eines Gastes: gleiche Logik wie die Weboberfläche, nichts darüber hinaus
    QString errCode, errMsg;
    const QJsonValue v = m_api->callInternal(LdcAuth::Guest, QStringLiteral("MCP"), method, params, errCode, errMsg);
    return errCode.isEmpty() ? v : QJsonValue();
}
