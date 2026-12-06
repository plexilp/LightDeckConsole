/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi.cpp – Web-API v2 (JSON über WebSocket /api/v2)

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

#include <QJsonDocument>
#include <QFileInfo>
#include <QFile>
#include <QDir>
#include <QJsonArray>
#include <QRegularExpression>
#include <QDebug>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "qhttpserver/qhttpconnection.h"
#include "qhttpserver/qhttpresponse.h"
#include "qlcfile.h"
#include "inputoutputmap.h"
#include "mastertimer.h"
#include "qlcconfig.h"
#include "universe.h"
#include "function.h"
#include "fixture.h"
#include "chaser.h"
#include "chaserstep.h"
#include "chaseraction.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturedefcache.h"
#include "doc.h"

#define LDC_API_VERSION "2.0"
#define LDC_FLUSH_MS 33                 ///< Universe-Ereignisse höchstens ca. 30 Mal pro Sekunde
#define LDC_MAX_PENDING_BYTES (256 * 1024) ///< Sendepuffer je Browser, darüber werden Universe-Stände übersprungen
#define LDC_MAX_DIFF 96                 ///< mehr Änderungen → ganzes Universe senden
#define LDC_MAX_EXTRA_BYTES (2 * 1024 * 1024) ///< Obergrenze für einen Wert in project.extra

LdcApi::LdcApi(Doc *doc, VirtualConsole *vc, SimpleDesk *sd, QObject *parent)
    : QObject(parent)
    , m_doc(doc)
    , m_vc(vc)
    , m_sd(sd)
{
    Q_ASSERT(m_doc != nullptr);

    connect(m_doc->masterTimer(), &MasterTimer::functionStarted, this, &LdcApi::slotFunctionStarted);
    connect(m_doc->masterTimer(), &MasterTimer::functionStopped, this, &LdcApi::slotFunctionStopped);
    connect(m_doc, &Doc::functionAdded, this, &LdcApi::slotFunctionListChanged);
    connect(m_doc, &Doc::functionRemoved, this, &LdcApi::slotFunctionListChanged);
    connect(m_doc, &Doc::modified, this, &LdcApi::slotDocModified);
    connect(m_doc, &Doc::loaded, this, &LdcApi::slotDocLoaded);
    connect(m_doc, &Doc::cleared, this, [this]() { m_intensityOverride.clear(); m_intensity.clear(); });
    for (Function *f : m_doc->functions())
        watchChaser(f);
    connect(m_doc, &Doc::functionAdded, this, [this](quint32 id) { watchChaser(m_doc->function(id)); });
    connect(m_doc, &Doc::functionRemoved, this, [this](quint32 id) { m_intensityOverride.remove(id); m_intensity.remove(id); });
    connect(LdcProjectData::forDoc(m_doc), &LdcProjectData::changed, this, [this](const QString &key)
    {
        broadcast("project", "project.extra", QJsonObject{ { "key", key.isEmpty() ? QJsonValue() : QJsonValue(key) } });
    });

    InputOutputMap *ioMap = m_doc->inputOutputMap();
    connect(ioMap, &InputOutputMap::blackoutChanged, this, &LdcApi::slotBlackoutChanged);
    connect(ioMap, &InputOutputMap::grandMasterValueChanged, this, &LdcApi::slotGrandMasterChanged);
    // kommt aus dem MasterTimer-Thread: in den Hauptthread übernehmen
    connect(ioMap, &InputOutputMap::universeWritten, this, &LdcApi::slotUniverseWritten, Qt::QueuedConnection);

    m_flushTimer.setInterval(LDC_FLUSH_MS);
    m_flushTimer.setSingleShot(true);
    connect(&m_flushTimer, &QTimer::timeout, this, &LdcApi::slotFlushUniverses);
}

LdcApi::~LdcApi()
{
}

QString LdcApi::apiVersion()
{
    return QStringLiteral(LDC_API_VERSION);
}

LdcApi::Role LdcApi::roleForLevel(int level)
{
    if (level >= 100)
        return Admin;            // SUPER_ADMIN_LEVEL
    if (level >= 50)
        return Technician;       // neue Zwischenstufe (Konzept 4.3)
    if (level >= 10)
        return Operator;         // VC_ONLY_LEVEL, SIMPLE_DESK_AND_VC_LEVEL
    return Guest;
}

void LdcApi::setAuth(LdcAuth *auth)
{
    m_auth = auth;
    if (m_auth == nullptr)
        return;
    // Gastzugang abgeschaltet: verbundene Gäste verlieren das Ansehen
    connect(m_auth, &LdcAuth::settingsChanged, this, [this]()
    {
        if (m_auth->guestEnabled())
            return;
        for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
            if (it.value().role == Guest)
            {
                it.value().role = Nobody;
                it.value().topics.clear();
            }
    });
}

/*********************************************************************
 * Anmeldung über den WebSocket
 *********************************************************************/

QJsonValue LdcApi::dispatchAuth(Client &client, const QString &method, const QJsonObject &params,
                                QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };

    if (method == "auth.whoami")
        return QJsonObject{ { "role", roleName(client.role) }, { "user", client.user }, { "login", m_auth != nullptr } };
    if (m_auth == nullptr)
        return fail("unavailable", "Anmeldung läuft über die QLC+-Anmeldung (-wa)");

    if (method == "auth.login")
    {
        LdcAuth::Identity id;
        int retry = 0;
        switch (m_auth->login(client.remoteAddr, params.value("user").toString(), params.value("password").toString(),
                              params.value("pin").toString(), id, retry))
        {
            case LdcAuth::LoginResult::Ok:
                client.role = id.role;
                client.user = id.user;
                client.token = id.token;
                return QJsonObject{ { "role", roleName(id.role) }, { "user", id.user }, { "token", id.token } };
            case LdcAuth::LoginResult::Locked:
                return fail("locked", QString("Zu viele Fehlversuche, erneut in %1 s").arg(retry));
            default:
                return fail("failed", "Anmeldung fehlgeschlagen");
        }
    }
    if (method == "auth.logout")
    {
        m_auth->logout(client.token);
        client.token.clear();
        client.user.clear();
        client.role = m_auth->guestEnabled() ? Guest : Nobody;
        if (client.role == Nobody)
            client.topics.clear();
        return QJsonObject{ { "role", roleName(client.role) } };
    }
    if (method == "auth.password.set")
    {
        if (client.user.isEmpty() || client.user.startsWith("pin:"))
            return fail("forbidden", "Nur mit einem Konto (nicht per PIN) möglich");
        if (!m_auth->changePassword(client.user, params.value("old").toString(), params.value("new").toString()))
            return fail("failed", "Altes Passwort falsch oder neues kürzer als 8 Zeichen");
        return QJsonObject{ { "changed", true } };
    }
    if (method == "auth.settings.get")
        return m_auth->settings();
    if (method == "auth.guest.set")
    {
        if (!params.value("enabled").isBool())
            return fail("invalid", "\"enabled\" (true/false) fehlt");
        m_auth->setGuestEnabled(params.value("enabled").toBool());
        return m_auth->settings();
    }
    if (method == "auth.pin.set")
    {
        const LdcAuth::Role r = LdcAuth::roleFromName(params.value("role").toString());
        const QJsonValue pin = params.value("pin");
        if (r != Operator && r != Technician)
            return fail("invalid", "\"role\" muss operator oder technician sein");
        if (!pin.isNull() && !(pin.isString() && pin.toString().size() >= 4 && pin.toString().size() <= 12))
            return fail("invalid", "\"pin\": 4–12 Zeichen oder null zum Löschen");
        m_auth->setPin(r, pin.toString());
        return m_auth->settings();
    }
    errCode = "unknown";
    errMsg = "Unbekannte Methode: " + method;
    return QJsonValue();
}

/*********************************************************************
 * Weboberfläche /app/
 *********************************************************************/

QString LdcApi::appDirectory()
{
    const QString dev = qEnvironmentVariable("LDC_WEB_DIR");
    if (!dev.isEmpty())
        return QDir(dev).absolutePath();
    return QDir(QLCFile::systemDirectory(WEBFILESDIR).path()).absoluteFilePath("lightdeck");
}

bool LdcApi::serveAppFile(QHttpResponse *resp, const QString &reqUrl) const
{
    if (resp == nullptr)
        return false;
    QString rel = reqUrl.mid(4); // nach "/app"
    if (rel.isEmpty() || rel == "/")
        rel = "/index.html";
    const QDir base(appDirectory());
    const QString path = QFileInfo(base.absolutePath() + rel).canonicalFilePath();
    // nur Dateien innerhalb des App-Ordners
    if (path.isEmpty() || !path.startsWith(QFileInfo(base.absolutePath()).canonicalFilePath() + "/"))
        return false;
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly))
        return false;
    const QByteArray content = file.readAll();
    const QString ext = QFileInfo(path).suffix().toLower();
    static const QHash<QString, QString> types = {
        { "html", "text/html; charset=utf-8" }, { "js", "text/javascript; charset=utf-8" },
        { "mjs", "text/javascript; charset=utf-8" }, { "css", "text/css; charset=utf-8" },
        { "json", "application/json" }, { "svg", "image/svg+xml" }, { "png", "image/png" },
        { "jpg", "image/jpeg" }, { "ico", "image/x-icon" }, { "webmanifest", "application/manifest+json" },
        { "qxf", "application/xml" }, { "woff2", "font/woff2" } };
    resp->setHeader("Content-Type", types.value(ext, "application/octet-stream"));
    resp->setHeader("Content-Length", QString::number(content.size()));
    resp->setHeader("Cache-Control", "no-cache");
    resp->writeHead(200);
    resp->end(content);
    return true;
}

/*********************************************************************
 * Verbindungen
 *********************************************************************/

void LdcApi::addConnection(QHttpConnection *conn, const LdcAuth::Identity &identity, const QString &remoteAddr)
{
    Client client;
    client.role = identity.role;
    client.user = identity.user;
    client.token = identity.token;
    client.remoteAddr = remoteAddr;
    m_clients.insert(conn, client);
    // Begrüßung erst nach abgeschlossenem Handshake, vorher geht sie verloren
    connect(conn, &QHttpConnection::webSocketConnected, this, [this](QHttpConnection *c)
    {
        if (!m_clients.contains(c))
            return;
        const Client &cl = m_clients[c];
        send(c, QJsonObject{ { "event", "hello" },
                             { "data", QJsonObject{ { "api", apiVersion() }, { "role", roleName(cl.role) },
                                                    { "user", cl.user },
                                                    { "login", m_auth != nullptr } } } });
    });
}

bool LdcApi::hasConnection(QHttpConnection *conn) const
{
    return m_clients.contains(conn);
}

void LdcApi::removeConnection(QHttpConnection *conn)
{
    m_clients.remove(conn);
}

void LdcApi::send(QHttpConnection *conn, const QJsonObject &obj) const
{
    if (conn == nullptr)
        return;
    conn->webSocketWrite(QString::fromUtf8(QJsonDocument(obj).toJson(QJsonDocument::Compact)), false);
}

void LdcApi::broadcast(const QString &topic, const QString &event, const QJsonValue &data) const
{
    const QString msg = QString::fromUtf8(QJsonDocument(QJsonObject{ { "event", event }, { "data", data } })
                                          .toJson(QJsonDocument::Compact));
    for (auto it = m_clients.constBegin(); it != m_clients.constEnd(); ++it)
        if (it.value().topics.contains(topic))
            it.key()->webSocketWrite(msg, false);
}

/*********************************************************************
 * Anfragen
 *********************************************************************/

void LdcApi::handleMessage(QHttpConnection *conn, const QString &data)
{
    auto it = m_clients.find(conn);
    if (it == m_clients.end())
        return;

    QJsonParseError perr;
    const QJsonDocument doc = QJsonDocument::fromJson(data.toUtf8(), &perr);
    if (perr.error != QJsonParseError::NoError || !doc.isObject())
    {
        send(conn, QJsonObject{ { "id", QJsonValue::Null },
                                { "error", QJsonObject{ { "code", "parse" }, { "message", "Kein gültiges JSON-Objekt" } } } });
        return;
    }

    const QJsonObject req = doc.object();
    const QJsonValue id = req.value("id");
    const QString method = req.value("method").toString();
    const QJsonObject params = req.value("params").toObject();

    QString errCode, errMsg;
    QJsonValue result;
    if (method.isEmpty())
    {
        errCode = "invalid";
        errMsg = "Feld \"method\" fehlt";
    }
    else if (it.value().role < requiredRole(method))
    {
        errCode = "forbidden";
        errMsg = QString("Keine Berechtigung für %1 (Rolle %2)").arg(method, roleName(it.value().role));
    }
    else
    {
        result = dispatch(it.value(), method, params, errCode, errMsg);
        // Abo: sofort den aktuellen Stand der Universes schicken
        if (errCode.isEmpty() && method == "subscribe")
        {
            for (const QString &t : it.value().topics)
                if (t.startsWith("universe."))
                    sendUniverse(conn, it.value(), t.mid(9).toUInt() - 1, true);
        }
    }

    QJsonObject resp{ { "id", id } };
    if (errCode.isEmpty())
        resp.insert("result", result);
    else
        resp.insert("error", QJsonObject{ { "code", errCode }, { "message", errMsg } });
    send(conn, resp);
}

LdcApi::Role LdcApi::requiredRole(const QString &method) const
{
    static const QHash<QString, Role> roles = {
        { "system.info", Nobody }, { "system.capabilities", Nobody }, { "auth.whoami", Nobody },
        { "auth.login", Nobody }, { "auth.logout", Nobody }, { "auth.password.set", Operator },
        { "auth.settings.get", Admin }, { "auth.guest.set", Admin }, { "auth.pin.set", Admin },
        { "subscribe", Guest }, { "unsubscribe", Guest },
        { "function.list", Guest }, { "function.get", Guest },
        { "function.start", Operator }, { "function.stop", Operator }, { "function.toggle", Operator },
        { "function.stopAll", Operator }, { "function.intensity.set", Operator },
        { "cue.get", Guest }, { "cue.go", Operator }, { "cue.back", Operator }, { "cue.goto", Operator }, { "cue.stop", Operator },
        { "engine.get", Guest }, { "engine.blackout.set", Operator }, { "engine.grandMaster.set", Operator },
        { "universe.list", Guest }, { "universe.values", Guest },
        { "project.info", Guest }, { "project.export", Guest }, { "project.save", Technician },
        { "project.import", Admin }, { "fixture.list", Guest }, { "library.definition.get", Guest },
        { "library.definition.store", Admin },
        { "project.extra.get", Guest }, { "project.extra.set", Technician },
    };
    return roles.value(method, Admin); // Unbekanntes nur für Admin (dispatch meldet dann "unknown")
}

QStringList LdcApi::methodNames() const
{
    return QStringList{ "system.info", "system.capabilities", "auth.whoami", "auth.login", "auth.logout",
                        "auth.password.set", "auth.settings.get", "auth.guest.set", "auth.pin.set", "subscribe", "unsubscribe",
                        "function.list", "function.get", "function.start", "function.stop", "function.toggle",
                        "function.stopAll", "function.intensity.set", "cue.get", "cue.go", "cue.back", "cue.goto", "cue.stop",
                        "engine.get", "engine.blackout.set", "engine.grandMaster.set",
                        "universe.list", "universe.values", "project.info", "project.export", "project.save", "project.import",
                        "fixture.list", "library.definition.get", "library.definition.store",
                        "project.extra.get", "project.extra.set" };
}

QJsonValue LdcApi::dispatch(Client &client, const QString &method, const QJsonObject &params,
                            QString &errCode, QString &errMsg)
{
    auto notFound = [&](const QString &what) { errCode = "notfound"; errMsg = what + " nicht gefunden"; return QJsonValue(); };
    auto invalid = [&](const QString &what) { errCode = "invalid"; errMsg = what; return QJsonValue(); };

    // --- System
    if (method == "system.info")
        return QJsonObject{ { "name", "LightDeck Console" }, { "basedOn", "QLC+ (Q Light Controller Plus)" },
                            { "qlcVersion", QStringLiteral(APPVERSION) }, { "api", apiVersion() },
                            { "fork", true }, { "upstream", "https://github.com/mcallegari/qlcplus" } };
    if (method == "system.capabilities")
        return QJsonObject{ { "api", apiVersion() }, { "methods", QJsonArray::fromStringList(methodNames()) },
                            { "events", QJsonArray{ "function.state", "function.list", "function.intensity", "cue.state", "engine.state",
                                                    "universe.values", "project.state", "project.extra" } },
                            { "topics", QJsonArray{ "functions", "engine", "universe.<n>", "project" } } };
    if (method.startsWith("auth."))
        return dispatchAuth(client, method, params, errCode, errMsg);

    // --- Abos: functions, engine, project, universe.<n> (n ab 1)
    if (method == "subscribe" || method == "unsubscribe")
    {
        const QJsonArray topics = params.value("topics").toArray();
        if (topics.isEmpty())
            return invalid("\"topics\" fehlt (z. B. [\"functions\", \"engine\", \"universe.1\"])");
        for (const QJsonValue &t : topics)
        {
            const QString topic = t.toString();
            const bool valid = topic == "functions" || topic == "engine" || topic == "project"
                || (topic.startsWith("universe.") && topic.mid(9).toUInt() >= 1
                    && topic.mid(9).toUInt() <= m_doc->inputOutputMap()->universesCount());
            if (!valid)
                return invalid("Unbekanntes Thema: " + topic);
            if (method == "subscribe")
                client.topics.insert(topic);
            else
            {
                client.topics.remove(topic);
                if (topic.startsWith("universe."))
                    client.sent.remove(topic.mid(9).toUInt() - 1);
            }
        }
        return QJsonArray::fromStringList(QStringList(client.topics.begin(), client.topics.end()));
    }

    // --- Funktionen
    if (method == "function.list")
    {
        QJsonArray list;
        for (const Function *f : m_doc->functions())
            list.append(functionJson(f));
        return list;
    }
    static const QSet<QString> fnMethods = { "function.get", "function.start", "function.stop", "function.toggle",
                                             "function.intensity.set" };
    if (fnMethods.contains(method))
    {
        if (!params.contains("id"))
            return invalid("\"id\" fehlt");
        Function *f = m_doc->function(quint32(params.value("id").toInteger(-1)));
        if (f == nullptr)
            return notFound("Funktion");
        if (method == "function.get")
            return functionJson(f);
        if (method == "function.intensity.set")
        {
            const QJsonValue v = params.value("value");
            if (!v.isDouble() || v.toDouble() < 0.0 || v.toDouble() > 1.0)
                return invalid("\"value\" 0–1 fehlt");
            setFunctionIntensity(f, v.toDouble());
            return QJsonObject{ { "id", qint64(f->id()) }, { "intensity", m_intensity.value(f->id(), 1.0) } };
        }
        bool start = method == "function.start" || (method == "function.toggle" && !f->isRunning());
        if (method == "function.stop")
            start = false;
        if (start && !f->isRunning())
            f->start(m_doc->masterTimer(), FunctionParent::master());
        else if (!start && f->isRunning())
            f->stop(FunctionParent::master());
        return QJsonObject{ { "id", qint64(f->id()) }, { "running", start } };
    }
    if (method == "function.stopAll")
    {
        m_doc->masterTimer()->stopAllFunctions();
        return true;
    }

    // --- Engine: Blackout, Grand Master
    if (method == "engine.get")
        return engineState();
    if (method == "engine.blackout.set")
    {
        if (!params.value("on").isBool())
            return invalid("\"on\" (true/false) fehlt");
        m_doc->inputOutputMap()->setBlackout(params.value("on").toBool());
        return engineState();
    }
    if (method == "engine.grandMaster.set")
    {
        const int v = params.value("value").toInt(-1);
        if (v < 0 || v > 255)
            return invalid("\"value\" 0–255 fehlt");
        m_doc->inputOutputMap()->setGrandMasterValue(uchar(v));
        return engineState();
    }

    // --- Universes (Nummern ab 1, wie in der QLC+-Oberfläche)
    if (method == "universe.list")
    {
        QJsonArray list;
        InputOutputMap *ioMap = m_doc->inputOutputMap();
        for (quint32 i = 0; i < ioMap->universesCount(); i++)
            list.append(QJsonObject{ { "universe", qint64(i + 1) }, { "name", ioMap->getUniverseNameByIndex(int(i)) } });
        return list;
    }
    if (method == "universe.values")
    {
        const qint64 u = params.value("universe").toInteger(0);
        if (u < 1 || u > m_doc->inputOutputMap()->universesCount())
            return invalid("\"universe\" ungültig");
        const QByteArray data = currentUniverse(quint32(u - 1));
        QJsonArray values;
        for (int i = 0; i < 512; i++)
            values.append(i < data.size() ? int(uchar(data.at(i))) : 0);
        return QJsonObject{ { "universe", u }, { "values", values } };
    }

    // --- Ablauf (Cue-Liste): ein Chaser bzw. eine Sequenz, Schritt für Schritt
    if (method.startsWith("cue."))
    {
        if (!params.contains("id"))
            return invalid("\"id\" fehlt");
        Chaser *ch = qobject_cast<Chaser *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
        if (ch == nullptr)
            return notFound("Ablauf (Chaser)");
        if (method == "cue.get")
            return cueJson(ch, true);
        const int count = ch->stepsCount();
        if (count == 0)
            return invalid("Der Ablauf hat keine Schritte");
        auto setIndex = [&](int index) {
            ChaserAction action;
            action.m_action = ChaserSetStepIndex;
            action.m_stepIndex = index;
            action.m_masterIntensity = 1.0;
            action.m_stepIntensity = 1.0;
            action.m_fadeMode = Chaser::FromFunction;
            ch->setAction(action);
            if (!ch->isRunning())
                ch->start(m_doc->masterTimer(), FunctionParent::master());
        };
        auto step = [&](ChaserActionType type) {
            ChaserAction action;
            action.m_action = type;
            action.m_stepIndex = -1;
            action.m_masterIntensity = 1.0;
            action.m_stepIntensity = 1.0;
            action.m_fadeMode = Chaser::FromFunction;
            ch->setAction(action);
        };
        int target = -1;
        if (method == "cue.go")
        {
            // „Weiter“: steht der Ablauf, beginnt er beim ersten Schritt
            if (!ch->isRunning())
                setIndex(target = 0);
            else
            {
                target = ch->computeNextStep(ch->currentStepIndex());
                step(ChaserNextStep);
            }
        }
        else if (method == "cue.back")
        {
            if (!ch->isRunning())
                return invalid("Der Ablauf läuft nicht");
            target = qMax(0, ch->currentStepIndex() - 1);
            step(ChaserPreviousStep);
        }
        else if (method == "cue.goto")
        {
            const int index = int(params.value("step").toInteger(-1));
            if (index < 0 || index >= count)
                return invalid(QString("\"step\" 0–%1 fehlt").arg(count - 1));
            setIndex(target = index);
        }
        else if (method == "cue.stop")
        {
            if (ch->isRunning())
                ch->stop(FunctionParent::master());
            return QJsonObject{ { "id", qint64(ch->id()) }, { "running", false }, { "step", -1 } };
        }
        else
        {
            errCode = "unknown";
            errMsg = "Unbekannte Methode: " + method;
            return QJsonValue();
        }
        return QJsonObject{ { "id", qint64(ch->id()) }, { "running", true }, { "step", target } };
    }

    // --- Geräte (lesen) und Gerätebibliothek
    if (method == "fixture.list")
    {
        QJsonArray list;
        for (const Fixture *fx : m_doc->fixtures())
        {
            const QLCFixtureDef *def = fx->fixtureDef();
            const QLCFixtureMode *mode = fx->fixtureMode();
            list.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() },
                                     { "manufacturer", def ? def->manufacturer() : QString() },
                                     { "model", def ? def->model() : QString() },
                                     { "mode", mode ? mode->name() : QString() },
                                     { "type", fx->typeString() },
                                     { "universe", qint64(fx->universe()) + 1 },
                                     { "address", qint64(fx->address()) + 1 },
                                     { "channels", qint64(fx->channels()) } });
        }
        return list;
    }
    if (method == "library.definition.get")
    {
        const QString manufacturer = params.value("manufacturer").toString();
        const QString model = params.value("model").toString();
        if (manufacturer.isEmpty() || model.isEmpty())
            return invalid("\"manufacturer\" und \"model\" fehlen");
        QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
        QLCFixtureDef *def = cache->fixtureDef(manufacturer, model);
        if (def == nullptr)
        {
            // Schreibweise des Herstellers kann abweichen (FixturesMap.xml „Eurolite“, Datei „EuroLite“)
            const QMap<QString, QMap<QString, bool>> all = cache->fixtureCache();
            for (auto m = all.constBegin(); m != all.constEnd() && def == nullptr; ++m)
            {
                if (m.key().compare(manufacturer, Qt::CaseInsensitive) != 0)
                    continue;
                for (auto mo = m.value().constBegin(); mo != m.value().constEnd(); ++mo)
                    if (mo.key().compare(model, Qt::CaseInsensitive) == 0)
                    {
                        def = cache->fixtureDef(m.key(), mo.key());
                        break;
                    }
            }
        }
        if (def == nullptr)
            return notFound("Gerätedefinition");
        // Datei aus der Bibliothek; eingebaute Definitionen haben keine (xml = null)
        QFile file(def->definitionSourceFile());
        QJsonValue xml = QJsonValue::Null;
        if (!def->definitionSourceFile().isEmpty() && file.open(QIODevice::ReadOnly))
            xml = QString::fromUtf8(file.readAll());
        // Namen, unter denen QLC+ die Definition beim Laden eines Projekts findet
        return QJsonObject{ { "manufacturer", def->manufacturer() }, { "model", def->model() }, { "user", def->isUser() },
                            { "xml", xml } };
    }

    if (method == "library.definition.store")
    {
        // eigene Gerätedefinition in die Benutzerbibliothek (z. B. Geräte aus dem DMX Simulator)
        const QString filename = params.value("filename").toString();
        const QString xml = params.value("xml").toString();
        static const QRegularExpression nameRx("^[A-Za-z0-9][A-Za-z0-9._ -]{0,80}\\.qxf$");
        if (!nameRx.match(filename).hasMatch() || filename.contains(".."))
            return invalid("\"filename\" muss ein einfacher Dateiname auf .qxf sein");
        if (!xml.contains("<FixtureDefinition") || xml.size() > 1024 * 1024)
            return invalid("\"xml\" ist keine Gerätedefinition (FixtureDefinition) oder zu groß");
        if (!m_doc->fixtureDefCache()->storeFixtureDef(filename, xml))
        {
            errCode = "failed";
            errMsg = "Gerätedefinition konnte nicht gespeichert werden";
            return QJsonValue();
        }
        return QJsonObject{ { "stored", true }, { "filename", filename } };
    }

    // --- Projekt
    if (method == "project.info")
        return projectInfo();
    if (method == "project.import")
    {
        const QByteArray xml = params.value("xml").toString().toUtf8();
        if (!xml.contains("<Workspace"))
            return invalid("\"xml\" ist kein QLC+-Projekt (Workspace fehlt)");
        emit requestProjectLoad(xml);
        return QJsonObject{ { "loading", true } };
    }
    if (method == "project.export")
    {
        QByteArray xml;
        emit requestProjectXml(xml);
        if (xml.isEmpty())
        {
            errCode = "failed";
            errMsg = "Projekt konnte nicht exportiert werden";
            return QJsonValue();
        }
        return QJsonObject{ { "format", "qxw" }, { "xml", QString::fromUtf8(xml) } };
    }
    if (method == "project.save")
    {
        QString path = params.value("path").toString();
        if (!path.isEmpty() && !path.endsWith(".qxw"))
            return invalid("\"path\" muss auf .qxw enden");
        if (!path.isEmpty() && client.role < Admin)
        {
            // Speichern unter beliebigem Pfad ersetzt Dateien auf dem Gerät: nur Admin (Konzept 4.3)
            errCode = "forbidden";
            errMsg = "Speichern unter anderem Pfad nur für Admin";
            return QJsonValue();
        }
        bool ok = false;
        emit requestProjectSave(path, ok);
        if (!ok)
        {
            errCode = "failed";
            errMsg = "Speichern fehlgeschlagen";
            return QJsonValue();
        }
        return QJsonObject{ { "saved", true }, { "path", path } };
    }

    // --- Eigene Projektdaten im Abschnitt <LightDeck> (Layouts, Raum-Zusätze …)
    if (method == "project.extra.get" || method == "project.extra.set")
    {
        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        const QString key = params.value("key").toString();
        static const QRegularExpression keyRx("^[A-Za-z0-9_.-]{1,64}$");
        if (method == "project.extra.get")
        {
            if (key.isEmpty())
                return pd->data();
            if (!keyRx.match(key).hasMatch())
                return invalid("ungültiger \"key\"");
            return QJsonObject{ { "key", key }, { "value", pd->value(key) } };
        }
        if (!keyRx.match(key).hasMatch())
            return invalid("\"key\" fehlt oder ist ungültig (A–Z, 0–9, _ . -, max. 64)");
        if (!params.contains("value"))
            return invalid("\"value\" fehlt (null löscht)");
        const QJsonValue value = params.value("value");
        if (QJsonDocument(QJsonObject{ { "v", value } }).toJson(QJsonDocument::Compact).size() > LDC_MAX_EXTRA_BYTES)
            return invalid("\"value\" ist zu groß");
        pd->setValue(key, value);
        return QJsonObject{ { "key", key }, { "saved", false } };
    }

    errCode = "unknown";
    errMsg = "Unbekannte Methode: " + method;
    return QJsonValue();
}

/*********************************************************************
 * Zustände
 *********************************************************************/

QJsonObject LdcApi::engineState() const
{
    InputOutputMap *ioMap = m_doc->inputOutputMap();
    return QJsonObject{ { "blackout", ioMap->blackout() }, { "grandMaster", int(ioMap->grandMasterValue()) } };
}

QJsonObject LdcApi::functionJson(const Function *f) const
{
    return QJsonObject{ { "id", qint64(f->id()) }, { "name", f->name() }, { "type", f->typeString() },
                        { "path", f->path(true) }, { "running", f->isRunning() },
                        { "intensity", m_intensity.value(f->id(), 1.0) } };
}

QJsonObject LdcApi::cueJson(Chaser *ch, bool withSteps) const
{
    QJsonObject o{ { "id", qint64(ch->id()) }, { "name", ch->name() }, { "type", ch->typeString() },
                   { "running", ch->isRunning() }, { "step", ch->isRunning() ? ch->currentStepIndex() : -1 },
                   { "count", ch->stepsCount() } };
    if (withSteps)
    {
        QJsonArray steps;
        for (int i = 0; i < ch->stepsCount(); i++)
        {
            const ChaserStep *cs = ch->stepAt(i);
            const Function *f = m_doc->function(cs->fid);
            steps.append(QJsonObject{ { "index", i }, { "function", qint64(cs->fid) }, { "name", f ? f->name() : QString() },
                                      { "note", cs->note }, { "fadeIn", qint64(cs->fadeIn) }, { "hold", qint64(cs->hold) },
                                      { "fadeOut", qint64(cs->fadeOut) }, { "duration", qint64(cs->duration) } });
        }
        o.insert("steps", steps);
    }
    return o;
}

void LdcApi::watchChaser(Function *f)
{
    Chaser *ch = qobject_cast<Chaser *>(f);
    if (ch == nullptr)
        return;
    // kommt aus dem MasterTimer-Thread
    connect(ch, &Chaser::currentStepChanged, this, &LdcApi::slotChaserStepChanged,
            Qt::ConnectionType(Qt::QueuedConnection | Qt::UniqueConnection));
}

void LdcApi::slotChaserStepChanged(int)
{
    Chaser *ch = qobject_cast<Chaser *>(sender());
    if (ch != nullptr && m_doc->function(ch->id()) == ch)
        broadcast("functions", "cue.state", cueJson(ch, false));
}

void LdcApi::setFunctionIntensity(Function *f, qreal value)
{
    // wie die Fader der Virtual Console: eigener Override je Funktion
    int overrideId = m_intensityOverride.value(f->id(), -1);
    if (overrideId < 0)
    {
        overrideId = f->requestAttributeOverride(Function::Intensity, value);
        m_intensityOverride.insert(f->id(), overrideId);
    }
    else
        f->adjustAttribute(value, overrideId);
    m_intensity.insert(f->id(), value);
    broadcast("functions", "function.intensity", QJsonObject{ { "id", qint64(f->id()) }, { "intensity", value } });
}

QJsonObject LdcApi::projectInfo() const
{
    return QJsonObject{ { "loaded", true }, { "modified", m_doc->isModified() },
                        { "workspacePath", m_doc->workspacePath() },
                        { "functions", m_doc->functions().count() }, { "fixtures", m_doc->fixtures().count() },
                        { "universes", qint64(m_doc->inputOutputMap()->universesCount()) } };
}

QByteArray LdcApi::currentUniverse(quint32 index) const
{
    if (m_universeLatest.contains(index))
        return m_universeLatest.value(index);
    const QList<Universe *> list = m_doc->inputOutputMap()->universes();
    if (index < quint32(list.size()) && list.at(int(index))->postGMValues() != nullptr)
        return *list.at(int(index))->postGMValues();
    return QByteArray(512, 0);
}

/*********************************************************************
 * Ereignisse
 *********************************************************************/

void LdcApi::slotFunctionStarted(quint32 id)
{
    broadcast("functions", "function.state", QJsonObject{ { "id", qint64(id) }, { "running", true } });
}

void LdcApi::slotFunctionStopped(quint32 id)
{
    broadcast("functions", "function.state", QJsonObject{ { "id", qint64(id) }, { "running", false } });
}

void LdcApi::slotFunctionListChanged()
{
    broadcast("functions", "function.list", QJsonValue::Null);
}

void LdcApi::slotBlackoutChanged(bool)
{
    broadcast("engine", "engine.state", engineState());
}

void LdcApi::slotGrandMasterChanged(uchar)
{
    broadcast("engine", "engine.state", engineState());
}

void LdcApi::slotDocModified(bool)
{
    broadcast("project", "project.state", projectInfo());
}

void LdcApi::slotDocLoaded()
{
    m_universeLatest.clear();
    for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
        it.value().sent.clear();
    broadcast("project", "project.state", projectInfo());
    broadcast("functions", "function.list", QJsonValue::Null);
}

void LdcApi::slotUniverseWritten(quint32 index, const QByteArray &data)
{
    // QLC+ meldet nur bei Änderung; gebündelt weitergeben
    m_universeLatest.insert(index, data);
    m_universeDirty.insert(index);
    if (!m_flushTimer.isActive())
        m_flushTimer.start();
}

void LdcApi::slotFlushUniverses()
{
    const QSet<quint32> dirty = m_universeDirty;
    m_universeDirty.clear();
    for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
    {
        // Langsamer Browser: nichts nachschieben, solange sein Puffer voll ist. Zwischenstände entfallen,
        // der nächste Versand enthält alle Änderungen seit dem zuletzt gesendeten Stand.
        const bool backlogged = it.key()->webSocketBytesPending() > LDC_MAX_PENDING_BYTES;
        for (quint32 index : dirty)
        {
            if (!it.value().topics.contains(QString("universe.%1").arg(index + 1)))
                continue;
            if (backlogged)
                m_universeDirty.insert(index); // später erneut versuchen
            else
                sendUniverse(it.key(), it.value(), index, false);
        }
    }
    if (!m_universeDirty.isEmpty() && !m_flushTimer.isActive())
        m_flushTimer.start();
}

void LdcApi::sendUniverse(QHttpConnection *conn, Client &client, quint32 index, bool full)
{
    const QByteArray data = currentUniverse(index);
    const QByteArray last = client.sent.value(index);
    QJsonObject ev{ { "universe", qint64(index + 1) } };

    QJsonArray changes;
    if (!full && last.size() == data.size())
    {
        for (int i = 0; i < data.size() && changes.size() <= LDC_MAX_DIFF; i++)
            if (data.at(i) != last.at(i))
                changes.append(QJsonArray{ i + 1, int(uchar(data.at(i))) });
        if (changes.isEmpty())
            return;
    }
    if (full || last.size() != data.size() || changes.size() > LDC_MAX_DIFF)
    {
        QJsonArray values;
        for (int i = 0; i < data.size(); i++)
            values.append(int(uchar(data.at(i))));
        ev.insert("values", values);
    }
    else
        ev.insert("changes", changes);

    client.sent.insert(index, data);
    send(conn, QJsonObject{ { "event", "universe.values" }, { "data", ev } });
}
