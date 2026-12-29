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

#include <QElapsedTimer>
#include <QThread>
#include <QJsonDocument>
#include <QSettings>
#include <QTimeZone>
#include <QCoreApplication>
#include <QProcess>
#include <QFileInfo>
#include <QFile>
#include <QSaveFile>
#include <QDir>
#include <QJsonArray>
#include <QNetworkInterface>
#include <QHostInfo>
#include <QRegularExpression>
#include <QXmlStreamReader>
#include <QDebug>

#include "ldcapi.h"
#include "ldcremote.h"
#include "ldchttps.h"
#include "ldcsmarthometypes.h"
#include "ldcprojectdata.h"
#include "ldclevels.h"
#include "ldcmcp.h"
#include "qhttpserver/qhttpconnection.h"
#include "qhttpserver/qhttpresponse.h"
#include "qhttpserver/qhttprequest.h"
#include "qlcfile.h"
#include "inputoutputmap.h"
#include "outputpatch.h"
#include "inputpatch.h"
#include "qlcioplugin.h"
#include "mastertimer.h"
#include "qlcconfig.h"
#include "universe.h"
#include "function.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "chaser.h"
#include "chaserstep.h"
#include "chaseraction.h"
#include "scene.h"
#include "sequence.h"
#include <QColor>
#include "grandmaster.h"
#include "qlcchannel.h"
#include "qlcmodifierscache.h"
#include "channelmodifier.h"
#include "qlcinputprofile.h"
#include "qlcinputchannel.h"
#include "inputpatch.h"
#include "scenevalue.h"
#include "tardis.h"
#include "simpledesk.h"   // LightDeck Console: Mischpult der QLC+-Weboberfläche freigeben
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlccapability.h"
#include "qlcfixturedefcache.h"
#include "doc.h"

#define LDC_API_VERSION "2.0"
#define LDC_FLUSH_MS 66                 ///< Universe-Ereignisse höchstens ca. 15 Mal pro Sekunde (WLAN in vollen Räumen)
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

    // Signale der QLC+-Engine über SIGNAL()/SLOT() verbinden (wie QLC+ selbst): unter Windows liegt die Engine in einer
    // eigenen DLL, dort schlagen Verbindungen mit Funktionszeigern (&Doc::…) still fehl.
    connect(m_doc->masterTimer(), SIGNAL(functionStarted(quint32)), this, SLOT(slotFunctionStarted(quint32)));
    connect(m_doc->masterTimer(), SIGNAL(functionStopped(quint32)), this, SLOT(slotFunctionStopped(quint32)));
    connect(m_doc, SIGNAL(functionAdded(quint32)), this, SLOT(slotDocFunctionAdded(quint32)));
    connect(m_doc, SIGNAL(functionRemoved(quint32)), this, SLOT(slotDocFunctionRemoved(quint32)));
    connect(m_doc, SIGNAL(modified(bool)), this, SLOT(slotDocModified(bool)));
    connect(m_doc, SIGNAL(loaded()), this, SLOT(slotDocLoaded()));
    m_levels = new LdcLevels(m_doc);
    connect(m_doc, SIGNAL(cleared()), this, SLOT(slotDocCleared()));
    // Fader-Kanäle vor dem Löschen der Geräte freigeben (siehe LdcLevels::dropFadersLocked)
    connect(m_doc, SIGNAL(clearing()), this, SLOT(slotDocClearing()));
    connect(m_doc, SIGNAL(fixtureRemoved(quint32)), this, SLOT(slotDocFixtureRemoved(quint32)));
    connect(m_doc, SIGNAL(fixtureAdded(quint32)), this, SLOT(slotDocFixtureAdded(quint32)));
    for (Function *f : m_doc->functions())
        watchChaser(f);
    for (Fixture *fx : m_doc->fixtures())
        connect(fx, SIGNAL(changed(quint32)), this, SLOT(slotFixtureChanged(quint32)), Qt::UniqueConnection);
    connect(m_doc, SIGNAL(fixtureGroupAdded(quint32)), this, SLOT(slotDocGroupsChanged()));
    connect(m_doc, SIGNAL(fixtureGroupRemoved(quint32)), this, SLOT(slotDocGroupsChanged()));
    connect(m_doc, SIGNAL(paletteAdded(quint32)), this, SLOT(slotDocPalettesChanged()));
    connect(m_doc, SIGNAL(paletteRemoved(quint32)), this, SLOT(slotDocPalettesChanged()));
    connect(LdcProjectData::forDoc(m_doc), &LdcProjectData::changed, this, [this](const QString &key)
    {
        // Revision für project.extra (ifRev): leerer Schlüssel = alles neu (Projekt geladen/geleert)
        ++m_extraSeq;
        if (key.isEmpty()) m_extraEpoch = m_extraSeq; else m_extraKeyRev.insert(key, m_extraSeq);
        broadcast("project", "project.extra", QJsonObject{ { "key", key.isEmpty() ? QJsonValue() : QJsonValue(key) } });
        if (key.isEmpty() || key == "songs")
            songStateLater();   // Lieder geändert: Teile/Titel neu melden
        if (key == "showMarkers" || key == "fnNotes")
            for (Function *f : m_doc->functions())   // Marker/Notizen stehen in show.state
                if (f->type() == Function::ShowType && (key == "showMarkers" || f->isRunning()))
                    showStateLater(f->id());
        if (key.isEmpty() || key == "audioTriggers")
            applyAudioTriggers();
        if (key.isEmpty() || key == "grandMaster")
            applyGrandMasterMode();
        if (key.isEmpty() || key == "inputs")
        {
            m_feedbackLast.clear();   // neue Zuordnungen: Rückmeldung einmal vollständig senden
            sendInputFeedback();
        }
        if (key.isEmpty() || key == "smarthome")
            smartHomeSync(false);     // Lampen des Ausgangs „Smart Home“ (ldcapi_smarthome.cpp)
    });
    QTimer::singleShot(0, this, [this]() { initSmartHome(); });

    InputOutputMap *ioMap = m_doc->inputOutputMap();
    connect(ioMap, SIGNAL(blackoutChanged(bool)), this, SLOT(slotBlackoutChanged(bool)));
    connect(ioMap, SIGNAL(inputValueChanged(quint32,quint32,uchar,QString)), this, SLOT(slotInputValue(quint32,quint32,uchar,QString)));
    connect(ioMap, SIGNAL(grandMasterValueChanged(uchar)), this, SLOT(slotGrandMasterChanged(uchar)));
    // kommt aus dem MasterTimer-Thread: in den Hauptthread übernehmen
    connect(ioMap, SIGNAL(universeWritten(quint32,QByteArray)), this, SLOT(slotUniverseWritten(quint32,QByteArray)), Qt::QueuedConnection);
    // Universe entfernt/neu angelegt: zwischengespeicherte Werte verwerfen. Eingereiht wie universeWritten, damit noch
    // ausstehende Werte des alten Universe vorher ankommen und danach nicht wieder als aktueller Stand gelten.
    connect(ioMap, SIGNAL(universeAdded(quint32)), this, SLOT(slotUniverseListChanged(quint32)), Qt::QueuedConnection);
    connect(ioMap, SIGNAL(universeRemoved(quint32)), this, SLOT(slotUniverseListChanged(quint32)), Qt::QueuedConnection);

    // beim Programmstart ist das Start-Projekt meist schon geladen, bevor die API entsteht
    QTimer::singleShot(0, this, &LdcApi::continueAutostartProject);

    // Autospeichern: Einstellung des Geräts (QSettings), Prüfung jede Minute (LDC_AUTOSAVE_TICK_MS für Tests)
    m_autosaveMinutes = QSettings().value("LightDeckConsole/autosaveMinutes", 5).toInt();
    m_autosaveTimer.setInterval(qEnvironmentVariableIsSet("LDC_AUTOSAVE_TICK_MS") ? qEnvironmentVariableIntValue("LDC_AUTOSAVE_TICK_MS") : 60000);
    connect(&m_autosaveTimer, &QTimer::timeout, this, &LdcApi::autosaveTick);
    m_autosaveTimer.start();
    initChangeAutosave();   // „bei jeder Änderung“ (ldcapi_autosave.cpp)
    // Wartung: Betriebsstunden und Warnungen alle 2 s (LDC_HEALTH_TICK_MS für Tests)
    loadLampHours();
    m_healthTimer.setInterval(qEnvironmentVariableIsSet("LDC_HEALTH_TICK_MS") ? qEnvironmentVariableIntValue("LDC_HEALTH_TICK_MS") : 2000);
    connect(&m_healthTimer, &QTimer::timeout, this, &LdcApi::healthTick);
    m_healthTimer.start();
    // Präsentation abfragen (OpenLP/ProPresenter), nur wenn eingeschaltet
    m_presentState = QJsonObject{ { "connected", false } };
    m_presentTimer.setInterval(700);
    connect(&m_presentTimer, &QTimer::timeout, this, &LdcApi::presentTick);
    m_presentTimer.start();
    m_presentQuiet.setSingleShot(true);
    m_presentQuiet.setInterval(300);
    connect(&m_presentQuiet, &QTimer::timeout, this, [this]() { applyPresentEvent(m_presentPending); });
    // Zeitpläne: alle 15 s prüfen (LDC_SCHEDULE_TICK_MS für Tests)
    m_scheduleTimer.setInterval(qEnvironmentVariableIsSet("LDC_SCHEDULE_TICK_MS") ? qEnvironmentVariableIntValue("LDC_SCHEDULE_TICK_MS") : 15000);
    connect(&m_scheduleTimer, &QTimer::timeout, this, &LdcApi::scheduleTick);
    m_scheduleTimer.start();
    // Updates: alle 6 Stunden nachsehen (erstmals nach einer Minute), Ergebnis als Ereignis system.update
    m_updateTimer.setInterval(6 * 3600 * 1000);
    connect(&m_updateTimer, &QTimer::timeout, this, &LdcApi::checkForUpdate);
    m_updateTimer.start();
    QTimer::singleShot(60 * 1000, this, &LdcApi::checkForUpdate);
    // TLS-Backends ins Protokoll (Fehlersuche: Update-Prüfung über HTTPS, Hue-Stream braucht OpenSSL)
    QTimer::singleShot(0, this, []() { qInfo().noquote() << "[LightDeck] TLS:" << QJsonDocument(tlsInfo()).toJson(QJsonDocument::Compact); });
    // Numpad: gewähltes Gerät alle 2 s suchen bzw. nach dem Einstecken übernehmen (LDC_KEYPAD_TICK_MS für Tests)
    m_keypadTimer.setInterval(qEnvironmentVariableIsSet("LDC_KEYPAD_TICK_MS") ? qEnvironmentVariableIntValue("LDC_KEYPAD_TICK_MS") : 2000);
    connect(&m_keypadTimer, &QTimer::timeout, this, &LdcApi::keypadTick);
    m_keypadTimer.start();

    m_flushTimer.setInterval(LDC_FLUSH_MS);
    m_flushTimer.setSingleShot(true);
    connect(&m_flushTimer, &QTimer::timeout, this, &LdcApi::slotFlushUniverses);
}

LdcApi::~LdcApi()
{
    keypadClose();   // Numpad wieder für den Desktop freigeben
    delete m_levels;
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
    connect(m_auth, &LdcAuth::loginAttempt, this, [this](const QString &ip, const QString &who, bool ok, bool locked)
    {
        m_log.add(who, QString(), ip, ok ? QStringLiteral("auth.login") : QStringLiteral("auth.login.failed"), QString(),
                  ok ? QString() : (locked ? QStringLiteral("gesperrt (zu viele Fehlversuche)") : QStringLiteral("falsches Passwort/PIN")));
    });
    // Gastzugang abgeschaltet: verbundene Gäste verlieren das Ansehen
    connect(m_auth, &LdcAuth::settingsChanged, this, [this]()
    {
        // nicht angemeldete Verbindungen bekommen sofort die neue Rolle ohne Anmeldung (oder verlieren den Zugang)
        const Role open = m_auth->guestEnabled() ? Role(m_auth->guestRole()) : Nobody;
        for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
        {
            if (!it.value().user.isEmpty() || it.value().role == open)
                continue;
            it.value().role = open;
            if (open == Nobody)
                it.value().topics.clear();
            send(it.key(), QJsonObject{ { "event", "hello" },
                                        { "data", QJsonObject{ { "api", apiVersion() }, { "role", roleName(open) },
                                                               { "user", QString() }, { "login", true }, { "started", m_startedMs } } } });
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
        client.role = m_auth->guestEnabled() ? Role(m_auth->guestRole()) : Nobody;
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
    if (method == "auth.users.add")
    {
        const QString err = m_auth->addUser(params.value("user").toString().trimmed(), params.value("password").toString(),
                                            LdcAuth::roleFromName(params.value("role").toString()));
        if (!err.isEmpty())
            return fail("invalid", err);
        return m_auth->settings();
    }
    if (method == "auth.users.remove")
    {
        const QString user = params.value("user").toString();
        if (user == client.user)
            return fail("invalid", "Das eigene Konto kann man nicht selbst löschen");
        const QString err = m_auth->removeUser(user);
        if (!err.isEmpty())
            return fail(err.contains("nicht gefunden") ? "notfound" : "invalid", err);
        return m_auth->settings();
    }
    if (method == "auth.guest.set")
    {
        // enabled: ohne Anmeldung überhaupt zugelassen; role: was man ohne Anmeldung darf (guest/operator/technician/admin)
        if (!params.contains("enabled") && !params.contains("role"))
            return fail("invalid", "\"enabled\" (true/false) oder \"role\" fehlt");
        if (params.contains("enabled"))
        {
            if (!params.value("enabled").isBool())
                return fail("invalid", "\"enabled\" muss true/false sein");
            if (!m_auth->setGuestEnabled(params.value("enabled").toBool()))
                return fail("invalid", "Zuerst ein Admin-Passwort festlegen (Zugang schützen), sonst kann sich niemand mehr anmelden");
        }
        if (params.contains("role"))
        {
            const LdcAuth::Role r = LdcAuth::roleFromName(params.value("role").toString());
            if (r < LdcAuth::Guest)
                return fail("invalid", "\"role\" muss guest, operator, technician oder admin sein");
            if (!m_auth->setGuestRole(r))
                return fail("invalid", "Zuerst ein Admin-Passwort festlegen (Zugang schützen), sonst kann sich niemand mehr als Admin anmelden");
        }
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

bool LdcApi::serveAppFile(QHttpResponse *resp, const QString &reqUrl, const QHttpRequest *req) const
{
    if (resp == nullptr)
        return false;
    QString rel = reqUrl.mid(4); // nach "/app"
    if (rel.isEmpty() || rel == "/")
        rel = "/index.html";
    const QDir base(appDirectory());
    // LightDeck Console: selbst gebaut (ohne build.json aus der CI) – leere Fassung statt 404 (Versions-Feed der Oberfläche)
    if (rel == "/build.json" && !QFileInfo::exists(base.absoluteFilePath("build.json")))
    {
        const QByteArray dev("{\"channel\":\"dev\",\"changes\":[]}");
        resp->setHeader("Content-Type", "application/json");
        resp->setHeader("Content-Length", QString::number(dev.size()));
        resp->setHeader("Cache-Control", "no-store");
        resp->writeHead(200);
        resp->end(dev);
        return true;
    }
    const QString path = QFileInfo(base.absolutePath() + rel).canonicalFilePath();
    // nur Dateien innerhalb des App-Ordners
    if (path.isEmpty() || !path.startsWith(QFileInfo(base.absolutePath()).canonicalFilePath() + "/"))
        return false;
    // Prüfwert aus Größe und Änderungszeit: der Browser fragt bei jedem Laden nach (nach einem Update kommt sofort die neue
    // Fassung), unveränderte Dateien kosten aber nur eine kurze Antwort 304 statt der ganzen Datei (~1,8 MB je Seitenaufruf –
    // im vollen WLAN bei Neuladen/Wiederverbinden sonst über eine Minute)
    const QFileInfo fi(path);
    const QString etag = QString("\"%1-%2\"").arg(fi.size()).arg(fi.lastModified().toMSecsSinceEpoch());
    if (req != nullptr && req->header("If-None-Match") == etag)
    {
        resp->setHeader("ETag", etag);
        resp->setHeader("Cache-Control", "no-cache");
        resp->setHeader("Content-Length", "0");
        resp->writeHead(304);
        resp->end();
        return true;
    }
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly))
        return false;
    QByteArray content = file.readAll();
    const QString ext = QFileInfo(path).suffix().toLower();
    // Text komprimiert (deflate = zlib-Format), je Datei und Fassung nur einmal gepackt
    static const QSet<QString> packable = { "html", "js", "mjs", "css", "json", "svg", "md", "webmanifest", "qxf" };
    bool packed = false;
    if (req != nullptr && content.size() > 1024 && packable.contains(ext) && req->header("Accept-Encoding").contains("deflate"))
    {
        static QHash<QString, QPair<QString, QByteArray>> cache;
        auto hit = cache.constFind(path);
        if (hit == cache.constEnd() || hit->first != etag)
            hit = cache.insert(path, qMakePair(etag, qCompress(content, 6).mid(4)));   // ohne Qts Längenvorsatz
        content = hit->second;
        packed = true;
    }
    static const QHash<QString, QString> types = {
        { "html", "text/html; charset=utf-8" }, { "js", "text/javascript; charset=utf-8" },
        { "mjs", "text/javascript; charset=utf-8" }, { "css", "text/css; charset=utf-8" },
        { "json", "application/json" }, { "svg", "image/svg+xml" }, { "png", "image/png" },
        { "jpg", "image/jpeg" }, { "ico", "image/x-icon" }, { "webmanifest", "application/manifest+json" },
        { "qxf", "application/xml" }, { "woff2", "font/woff2" } };
    resp->setHeader("Content-Type", types.value(ext, "application/octet-stream"));
    resp->setHeader("Content-Length", QString::number(content.size()));
    if (packed)
        resp->setHeader("Content-Encoding", "deflate");
    if (req != nullptr)
    {
        // Oberfläche nie ungeprüft aus dem Browser-Cache (sonst liefe nach einem Update die alte Fassung weiter): immer nachfragen
        resp->setHeader("ETag", etag);
        resp->setHeader("Cache-Control", "no-cache");
        resp->setHeader("Vary", "Accept-Encoding");
    }
    else
    {
        resp->setHeader("Cache-Control", "no-store, must-revalidate");
        resp->setHeader("Pragma", "no-cache");
    }
    resp->writeHead(200);
    resp->end(content);
    return true;
}

/*********************************************************************
 * Verbindungen
 *********************************************************************/

void LdcApi::addConnection(QHttpConnection *conn, const LdcAuth::Identity &identity, const QString &remoteAddr,
                           const QString &userAgent)
{
    Client client;
    client.device = deviceFromUserAgent(userAgent);   // LightDeck Console: für den Verlauf (ldcapi_history.cpp)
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
                                                    { "login", m_auth != nullptr }, { "started", m_startedMs } } } });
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
    else if (it.value().role < requiredRole(method) || !operatorAllowed(it.value().role, method, params, errMsg))
    {
        errCode = "forbidden";
        // LightDeck Console: Bediener-Modus (ldcapi_operator.cpp) liefert eine eigene Begründung
        if (errMsg.isEmpty())
            errMsg = QString("Keine Berechtigung für %1 (Rolle %2)").arg(method, roleName(it.value().role));
        if (logged(method))
            m_log.add(it.value().user, roleName(it.value().role), it.value().remoteAddr, method, logDetail(method, params), errMsg);
    }
    else
    {
        const QString detail = logged(method) ? logDetail(method, params) : QString(); // vor dem Löschen (Namen)
        // Antworten, die erst später kommen (Abfrage bei ChurchTools)
        if (startAsync(conn, id, method, params))
            return;
        const QSet<QString> topicsBefore = method == "subscribe" ? it.value().topics : QSet<QString>();
        const HistoryBefore histBefore = historyBefore(method, params);   // LightDeck Console: Verlauf (ldcapi_history.cpp)
        const Client histClient = it.value();
        result = dispatch(it.value(), method, params, errCode, errMsg);
        if (errCode.isEmpty())
            historyRecord(histClient, method, params, result, histBefore);
        // LightDeck Console: Hand hat Vorrang vor der Präsentation (ldcapi_present.cpp, Paket 5) – nur erfolgreiche Befehle von Menschen
        if (errCode.isEmpty() && ((method.startsWith("song.") && method != "song.state") || (method.startsWith("cue.") && method != "cue.get")))
            presentManual(method, params);
        // LightDeck Console: der Aufruf kann die eigene Verbindung getrennt haben (z. B. HTTPS aus über HTTPS) – Eintrag neu suchen
        it = m_clients.find(conn);
        if (it == m_clients.end())
            return;
        // LightDeck Console: ein Mensch ändert eine Funktion – deren Markierung „von KI“ entfällt (ldcmcp_changes.cpp)
        if (errCode.isEmpty() && m_mcp)
            m_mcp->humanEdited(method, params);
        if (logged(method) && method != "auth.login")
            m_log.add(it.value().user, roleName(it.value().role), it.value().remoteAddr, method, detail, errMsg);
        // Abo: sofort den aktuellen Stand der neu abonnierten Universes schicken
        if (errCode.isEmpty() && method == "subscribe")
        {
            for (const QString &t : it.value().topics)
                if (t.startsWith("universe.") && !topicsBefore.contains(t))
                    sendUniverse(conn, it.value(), t.mid(9).toUInt() - 1, true);
        }
    }

    QJsonObject resp{ { "id", id } };
    if (errCode.isEmpty())
        resp.insert("result", result);
    else
    {
        QJsonObject err{ { "code", errCode }, { "message", errMsg } };
        if (result.isObject() || result.isArray())
            err.insert("data", result); // Einzelheiten zum Fehler, z. B. die Geräte eines Adresskonflikts
        resp.insert("error", err);
    }
    send(conn, resp);
}

QJsonValue LdcApi::callInternal(Role role, const QString &user, const QString &method, const QJsonObject &params,
                                 QString &errCode, QString &errMsg)
{
    if (role < requiredRole(method) || !operatorAllowed(role, method, params, errMsg))
    {
        errCode = "forbidden";
        if (errMsg.isEmpty())
            errMsg = QString("Keine Berechtigung für %1 (Rolle %2)").arg(method, roleName(role));
        return QJsonValue();
    }
    Client internal;
    internal.role = role;
    internal.user = user;
    internal.device = QStringLiteral("KI");
    // LightDeck Console: Änderungen der KI (MCP) erscheinen im Verlauf als Gerät „KI“ (ldcapi_history.cpp)
    const HistoryBefore histBefore = historyBefore(method, params);
    const QJsonValue result = dispatch(internal, method, params, errCode, errMsg);
    if (errCode.isEmpty())
        historyRecord(internal, method, params, result, histBefore);
    return result;
}

void LdcApi::addLog(const QString &user, const QString &role, const QString &ip, const QString &action,
                    const QString &detail, const QString &error)
{
    m_log.add(user, role, ip, action, detail, error);
}

LdcApi::Role LdcApi::requiredRole(const QString &method) const
{
    static const QHash<QString, Role> roles = {
        { "system.info", Nobody }, { "system.capabilities", Nobody }, { "auth.whoami", Nobody },
        { "system.network", Guest }, { "system.time", Guest }, { "system.log", Admin }, { "system.restart", Admin }, { "system.quit", Admin }, { "system.update.check", Technician }, { "system.update.run", Admin }, { "system.backup", Admin }, { "system.restore", Admin }, { "system.backups.list", Admin }, { "system.backups.get", Admin }, { "system.backups.create", Admin }, { "system.backups.settings", Admin }, { "auth.login", Nobody }, { "auth.logout", Nobody }, { "auth.password.set", Operator },
        { "auth.settings.get", Admin }, { "auth.guest.set", Admin }, { "auth.pin.set", Admin },
        { "auth.users.add", Admin }, { "auth.users.remove", Admin }, { "auth.sessions.list", Admin }, { "auth.sessions.revoke", Admin }, { "system.clients", Technician },
        { "https.status", Admin }, { "https.enable", Admin }, { "https.renew", Admin }, { "https.ca", Guest },
        { "mcp.settings.get", Admin }, { "mcp.settings.set", Admin }, { "mcp.key.create", Admin }, { "mcp.key.revoke", Admin }, { "mcp.changes.get", Admin }, { "mcp.changes.undo", Admin }, { "mcp.session.revert", Admin }, { "mcp.marks.accept", Technician }, { "mcp.snapshot.reply", Guest }, { "mcp.preview.get", Guest }, { "mcp.preview.stop", Operator },
        { "subscribe", Guest }, { "unsubscribe", Guest },
        { "function.list", Guest }, { "function.get", Guest }, { "function.usage", Guest }, { "chgroup.list", Guest }, { "chgroup.create", Technician }, { "chgroup.update", Technician }, { "chgroup.delete", Technician },
        { "function.start", Operator }, { "function.stop", Operator }, { "function.toggle", Operator },
        { "function.stopAll", Operator }, { "function.intensity.set", Operator }, { "function.tempo.set", Operator },
        { "library.search", Guest }, { "library.modes", Guest }, { "group.list", Guest },
        { "group.create", Technician }, { "group.update", Technician }, { "group.layout", Technician }, { "group.colors", Guest }, { "group.delete", Technician },
        { "fixture.add", Technician }, { "fixture.update", Technician }, { "fixture.channels.get", Guest }, { "fixture.channels.set", Technician }, { "fixture.remove", Technician }, { "fixture.identify", Operator }, { "fixture.replace", Technician }, { "fixture.duplicate", Technician }, { "fixture.pool", Technician }, { "fixture.replace.undo", Technician },
        { "scene.get", Guest }, { "scene.create", Technician }, { "scene.values.set", Technician }, { "scene.capture", Technician },
        { "function.rename", Technician }, { "sequence.create", Technician }, { "sequence.capture", Technician }, { "sequence.fixtures.add", Technician }, { "function.path.set", Technician }, { "function.duplicate", Technician }, { "function.delete", Technician }, { "function.speed.set", Technician },
        { "chaser.create", Technician }, { "chaser.steps.set", Technician },
        { "project.undo", Technician }, { "project.redo", Technician },
        { "cue.get", Guest }, { "cue.go", Operator }, { "cue.back", Operator }, { "cue.goto", Operator }, { "cue.stop", Operator }, { "cue.pause", Operator },
        { "engine.get", Guest }, { "engine.level.set", Operator }, { "engine.override.set", Operator }, { "engine.override.clear", Operator }, { "engine.releaseAll", Operator }, { "engine.releaseFixture", Operator }, { "engine.blackout.set", Operator }, { "engine.grandMaster.set", Operator }, { "engine.grandMaster.mode", Technician },
        { "universe.list", Guest }, { "universe.values", Guest },
        { "project.info", Guest }, { "project.export", Guest }, { "project.export.subset", Guest }, { "project.save", Technician }, { "project.companion.get", Technician }, { "project.companion.restore", Technician }, { "project.companion.dismiss", Technician },
        { "project.import", Admin }, { "project.merge.preview", Technician }, { "project.merge", Technician }, { "project.files.list", Technician }, { "project.versions.list", Technician },
        { "project.open", Admin }, { "project.new", Admin }, { "project.autostart.set", Admin }, { "project.startup.set", Technician },
        { "palette.list", Guest }, { "palette.values", Operator }, { "palette.create", Technician }, { "palette.update", Technician }, { "palette.delete", Technician },
        { "collection.get", Guest }, { "collection.create", Technician }, { "collection.update", Technician },
        { "efx.get", Guest }, { "efx.create", Technician }, { "efx.update", Technician },
        { "media.list", Guest }, { "audio.trigger.state", Guest }, { "audio.trigger.simulate", Admin }, { "audio.devices", Technician }, { "audio.device.set", Admin }, { "audio.input.preview", Technician }, { "media.get", Guest }, { "media.delete", Technician }, { "audio.create", Technician }, { "video.create", Technician }, { "script.get", Guest }, { "script.create", Technician }, { "script.set", Technician }, { "show.get", Guest }, { "show.create", Technician }, { "show.set", Technician }, { "show.state", Guest }, { "show.play", Operator }, { "show.pause", Operator }, { "show.stop", Operator }, { "show.seek", Operator }, { "show.loop", Operator }, { "show.marker", Operator }, { "matrix.algorithms", Guest }, { "matrix.custom.list", Guest }, { "matrix.custom.store", Technician }, { "matrix.custom.delete", Technician }, { "matrix.get", Guest }, { "matrix.preview", Guest }, { "matrix.create", Technician }, { "matrix.update", Technician },
        { "io.get", Technician }, { "keypad.get", Technician }, { "keypad.set", Admin }, { "ui.defaults.get", Guest }, { "ui.defaults.set", Admin }, { "io.status", Guest }, { "input.simulate", Admin }, { "io.input.profile.set", Admin }, { "io.universe.passthrough.set", Admin }, { "io.dmxusb.get", Technician }, { "io.dmxusb.set", Admin }, { "io.dmxusb.rescan", Admin }, { "io.universe.remove", Admin }, { "io.output.set", Admin }, { "io.output.params.set", Admin }, { "io.input.set", Admin }, { "io.output.add", Admin }, { "io.output.remove", Admin }, { "io.output.state.set", Admin }, { "io.feedback.set", Admin },
        { "io.universe.add", Admin }, { "io.universe.rename", Admin }, { "fixture.list", Guest }, { "library.definition.get", Guest },
        { "library.definition.store", Admin }, { "library.definition.project", Technician }, { "library.definition.install", Admin }, { "library.definition.usage", Technician },
        { "library.songs.list", Technician }, { "library.songs.get", Technician }, { "library.songs.put", Technician }, { "library.songs.rename", Admin }, { "library.songs.delete", Admin },
        { "library.definition.merge", Admin }, { "library.definition.update", Admin }, { "library.definition.undo", Admin }, { "library.definition.delete", Admin }, { "library.definition.rename", Technician },
        { "project.autosave.set", Admin }, { "project.extra.get", Guest }, { "project.extra.set", Technician }, { "project.live.set", Operator },
        { "health.get", Guest }, { "health.hours.reset", Technician }, { "health.service.set", Technician },
        { "presentation.state", Guest }, { "presentation.event", Operator }, { "presentation.key.get", Technician },
        { "presentation.follow", Operator }, { "presentation.map.set", Operator }, { "presentation.helper", Technician }, { "presentation.test", Admin }, { "presentation.key.renew", Admin },
        { "presentation.slides.list", Technician }, { "presentation.slides.get", Technician }, { "presentation.slides.suggest", Technician },
        { "presentation.slides.set", Technician }, { "presentation.slides.delete", Technician },
        { "planner.churchtools.settings.get", Technician }, { "planner.churchtools.settings.set", Admin }, { "planner.churchtools.events", Technician }, { "planner.churchtools.agenda", Technician },
        { "emergency.list", Guest }, { "emergency.set", Technician }, { "emergency.go", Operator },
        { "smarthome.status", Guest }, { "smarthome.release", Operator }, { "smarthome.resume", Operator }, { "smarthome.blink", Technician },
        { "smarthome.discover", Technician }, { "smarthome.areas", Technician }, { "smarthome.pair", Admin }, { "smarthome.forget", Admin },
        { "smarthome.area.set", Admin }, { "smarthome.lamps.create", Admin }, { "smarthome.enable", Admin },
        { "input.log.get", Technician }, { "input.log.clear", Technician },
        { "project.template.export", Technician }, { "project.template.read", Technician }, { "project.template.unshare", Technician },
        { "history.list", Technician }, { "project.version.diff", Technician }, { "project.version.restore", Admin },
        { "remote.list", Technician }, { "remote.create", Technician }, { "remote.regenerate", Technician }, { "remote.delete", Technician },
        { "song.state", Guest }, { "song.go", Operator }, { "song.next", Operator }, { "song.prev", Operator }, { "song.nextSong", Operator }, { "song.prevSong", Operator }, { "song.stop", Operator }, { "song.kind", Operator },
    };
    return roles.value(method, Admin); // Unbekanntes nur für Admin (dispatch meldet dann "unknown")
}

QStringList LdcApi::methodNames() const
{
    return QStringList{ "system.info", "system.capabilities", "system.network", "system.time", "system.log", "system.restart", "system.quit", "system.update.check", "system.update.run", "system.backup", "system.restore", "system.backups.list", "system.backups.get", "system.backups.create", "system.backups.settings", "auth.whoami", "auth.login", "auth.logout",
                        "auth.password.set", "auth.settings.get", "auth.guest.set", "auth.pin.set", "auth.users.add", "auth.users.remove", "auth.sessions.list", "auth.sessions.revoke", "system.clients", "mcp.settings.get", "mcp.settings.set", "mcp.key.create", "mcp.key.revoke", "mcp.changes.get", "mcp.changes.undo", "mcp.session.revert", "mcp.marks.accept", "mcp.snapshot.reply", "mcp.preview.get", "mcp.preview.stop", "subscribe", "unsubscribe",
                        "function.list", "function.get", "function.usage", "chgroup.list", "chgroup.create", "chgroup.update", "chgroup.delete", "function.start", "function.stop", "function.toggle",
                        "function.stopAll", "function.intensity.set", "function.tempo.set", "cue.get", "cue.go", "cue.back", "cue.goto", "cue.stop", "cue.pause",
                        "library.search", "library.modes", "fixture.add", "fixture.update", "fixture.channels.get", "fixture.channels.set", "fixture.remove", "fixture.identify", "fixture.replace", "fixture.replace.undo", "fixture.duplicate", "fixture.pool",
                        "group.list", "group.create", "group.update", "group.layout", "group.colors", "group.delete",
                        "scene.get", "scene.create", "scene.values.set", "scene.capture", "function.rename", "function.path.set", "function.duplicate", "function.delete", "sequence.create", "sequence.capture", "sequence.fixtures.add",
                        "function.speed.set", "chaser.create", "chaser.steps.set",
                        "project.undo", "project.redo", "engine.get", "engine.level.set", "engine.override.set", "engine.override.clear", "engine.releaseAll", "engine.releaseFixture", "engine.blackout.set", "engine.grandMaster.set", "engine.grandMaster.mode",
                        "universe.list", "universe.values", "project.info", "project.export", "project.export.subset", "project.save", "project.companion.get", "project.companion.restore", "project.companion.dismiss", "project.import", "project.merge.preview", "project.merge",
                        "project.files.list", "project.versions.list", "project.open", "project.new", "project.autostart.set", "project.startup.set",
                        "palette.list", "palette.values", "palette.create", "palette.update", "palette.delete",
                        "collection.get", "collection.create", "collection.update", "efx.get", "efx.create", "efx.update", "media.list", "audio.trigger.state", "audio.trigger.simulate", "audio.devices", "audio.device.set", "audio.input.preview", "media.get", "media.delete", "audio.create", "video.create", "script.get", "script.create", "script.set", "show.get", "show.create", "show.set", "show.state", "show.play", "show.pause", "show.stop", "show.seek", "show.loop", "show.marker", "matrix.algorithms", "matrix.custom.list", "matrix.custom.store", "matrix.custom.delete", "matrix.get", "matrix.preview", "matrix.create", "matrix.update",
                        "io.get", "io.status", "keypad.get", "keypad.set", "ui.defaults.get", "ui.defaults.set", "input.simulate", "io.input.profile.set", "io.universe.passthrough.set", "io.universe.remove", "io.dmxusb.get", "io.dmxusb.set", "io.dmxusb.rescan", "io.output.set", "io.output.params.set", "io.input.set", "io.universe.add", "io.universe.rename", "io.output.add", "io.output.remove", "io.output.state.set", "io.feedback.set",
                        "fixture.list", "library.definition.get", "library.definition.store", "library.definition.project", "library.definition.install", "library.definition.usage",
                        "library.songs.list", "library.songs.get", "library.songs.put", "library.songs.rename", "library.songs.delete", "library.definition.merge", "library.definition.update", "library.definition.undo", "library.definition.delete", "library.definition.rename",
                        "project.extra.get", "project.extra.set", "project.live.set", "project.autosave.set", "health.get", "health.hours.reset", "health.service.set",
                        "presentation.state", "presentation.event", "presentation.key.get", "presentation.follow", "presentation.map.set", "presentation.helper", "presentation.test", "presentation.key.renew", "presentation.slides.list", "presentation.slides.get", "presentation.slides.suggest", "presentation.slides.set", "presentation.slides.delete", "planner.churchtools.settings.get", "planner.churchtools.settings.set",
                        "planner.churchtools.events", "planner.churchtools.agenda",
                        "song.state", "song.go", "song.next", "song.prev", "song.nextSong", "song.prevSong", "song.stop", "song.kind",
                        "emergency.list", "emergency.set", "emergency.go", "input.log.get", "input.log.clear",
                        "smarthome.status", "smarthome.release", "smarthome.resume", "smarthome.blink", "smarthome.discover", "smarthome.areas",
                        "smarthome.pair", "smarthome.forget", "smarthome.area.set", "smarthome.lamps.create", "smarthome.enable",
                        "remote.list", "remote.create", "remote.regenerate", "remote.delete",
                        "project.template.export", "project.template.read", "project.template.unshare", "history.list",
                        "project.version.diff", "project.version.restore" };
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
                            { "fork", true }, { "upstream", "https://github.com/mcallegari/qlcplus" },
                            { "build", buildInfo().value("commit").toString() } };   // Fassung: Seite lädt neu, wenn sie sich ändert
    if (method == "system.capabilities")
        return QJsonObject{ { "api", apiVersion() }, { "methods", QJsonArray::fromStringList(methodNames()) },
                            { "events", QJsonArray{ "engine.level", "engine.override", "io.changed", "function.state", "function.list", "function.intensity", "function.changed", "cue.state",
                                                    "fixture.list", "fixture.changed", "group.list", "palette.list", "engine.state",
                                                    "universe.values", "project.state", "project.saving", "project.extra", "show.state", "schedule.fired", "input.value", "input.feedback", "input.action", "input.log", "emergency.fired", "keypad.state", "ui.defaults", "chgroup.list", "audio.levels", "system.update", "song.state", "mcp.change", "mcp.snapshot.request", "mcp.snapshot.done", "mcp.preview", "smarthome.state", "system.quit" } },
                            { "topics", QJsonArray{ "functions", "fixtures", "engine", "universe.<n>", "project" } },
                            { "canQuit", canQuit() } };
    if (method == "system.backup" || method == "system.restore" || method.startsWith("system.backups."))
        return dispatchBackup(client, method, params, errCode, errMsg);
    if (method.startsWith("remote."))   // LightDeck Console: Redner-Fernbedienung (ldcremote.cpp)
    {
        if (m_remote == nullptr)
        {
            errCode = "unavailable"; errMsg = "Fernbedienung nur mit der Anmeldung von LightDeck Console";
            return QJsonValue();
        }
        return m_remote->dispatch(method, params, errCode, errMsg);
    }
    if (method == "system.clients" || method.startsWith("auth.sessions."))
        return dispatchSessions(client, method, params, errCode, errMsg);   // LightDeck Console: ldcapi_sessions.cpp
    if (method == "fixture.replace" || method == "fixture.replace.undo")
        return dispatchReplace(method, params, errCode, errMsg);
    if (method == "fixture.duplicate" || method == "fixture.pool")
        return dispatchPool(method, params, errCode, errMsg);   // LightDeck Console: ldcapi_pool.cpp
    if (method == "library.definition.update" || method == "library.definition.undo" || method == "library.definition.delete")
        return dispatchLibrary(method, params, errCode, errMsg);
    if (method.startsWith("library.songs.") || method == "library.definition.project" || method == "library.definition.install"
        || method == "library.definition.usage")
        return dispatchDevLibrary(client, method, params, errCode, errMsg);   // LightDeck Console: ldcapi_devlibrary.cpp
    if (method == "library.definition.rename")
        return renameDefinition(params, errCode, errMsg);   // LightDeck Console: ldcapi_defrename.cpp
    if (method.startsWith("chgroup."))
        return dispatchChgroups(method, params, errCode, errMsg);
    if (method == "function.usage")
        return functionUsage(params, errCode, errMsg);
    if (method == "library.definition.merge")
        return mergeUploadedDef(params, errCode, errMsg);
    if (method == "project.merge.preview" || method == "project.merge")
        return dispatchMerge(method, params, client.role >= Admin, errCode, errMsg);   // LightDeck Console: ldcapi_merge.cpp
    if (method == "project.export.subset")
        return exportSubset(params, errCode, errMsg);   // LightDeck Console: ldcapi_merge.cpp
    if (method.startsWith("project.template."))
        return dispatchTemplate(method, params, errCode, errMsg);   // LightDeck Console: Vorlagen (ldcapi_template.cpp)
    if (method == "history.list" || method == "project.version.diff")
        return dispatchHistory(method, params, errCode, errMsg);   // LightDeck Console: Verlauf (ldcapi_history.cpp)
    if (method == "system.log")
    {
        // Neustart möglich, wenn ein Dienst (systemd/Docker) das Programm danach wieder startet
        // unter systemd/Docker startet der Dienst neu, sonst (Windows, Start von Hand) startet sich das Programm selbst neu
        const bool restartable = true;
        return QJsonObject{ { "entries", m_log.entries(int(qBound(qint64(1), params.value("limit").toInteger(200), qint64(500)))) },
                            { "restartable", restartable } };
    }
    if (method == "system.restart")
    {
        // unter systemd (Restart=on-failure) bzw. Docker (restart: unless-stopped): mit Code 75 beenden, der Dienst startet neu.
        // sonst (Windows, Start von Hand): sich selbst mit denselben Argumenten neu starten und beenden
        // LDC_RESTART=self erzwingt den Selbst-Neustart (zum Testen, z. B. in einem Container)
        const bool managed = qEnvironmentVariable("LDC_RESTART") != "self"
                             && (qEnvironmentVariableIsSet("INVOCATION_ID") || QFile::exists("/.dockerenv")
                                 || qEnvironmentVariableIsSet("LDC_RESTARTABLE"));
        QTimer::singleShot(800, this, [this, managed]() {
            if (!managed)
            {
                // verzögert starten, damit der Port (9999) frei ist, wenn das neue Programm ihn öffnet
                const QString exe = QDir::toNativeSeparators(QCoreApplication::applicationFilePath());
                QStringList quoted;
                for (const QString &a : QCoreApplication::arguments().mid(1))
                    quoted << "\"" + QString(a).replace("\"", "\\\"") + "\"";
#ifdef Q_OS_WIN
                QProcess::startDetached("cmd.exe", { "/c", QString("ping -n 4 127.0.0.1 >nul & start \"\" \"%1\" %2").arg(exe, quoted.join(' ')) });
#else
                QProcess::startDetached("/bin/sh", { "-c", QString("sleep 3; exec \"%1\" %2").arg(exe, quoted.join(' ')) });
#endif
                QVariantMap res;
                emit requestAppAction("app.exit", QVariantMap{ { "code", 0 } }, res);
                return;
            }
            QVariantMap res;
            emit requestAppAction("app.exit", QVariantMap{ { "code", 75 } }, res);
        });
        return QJsonObject{ { "restarting", true } };
    }
    if (method == "system.quit")
    {
        // LightDeck Console: Programm beenden (nur Windows, von Hand gestartet; ein Dienst würde es sofort neu starten).
        // lights "off": wie „Alles aus“ (stoppen, alles freigeben) und die Ausblendzeit abwarten
        if (!canQuit())
        {
            errCode = "unsupported";
            errMsg = "Beenden geht hier nicht – LightDeck läuft als Dienst und startet von selbst neu (Neustart verwenden)";
            return QJsonValue();
        }
        const QString lights = params.value("lights").toString("off");
        if (lights != "off" && lights != "keep")
            return invalid("\"lights\" muss \"off\" oder \"keep\" sein");
        int wait = 300;
        if (lights == "off")
        {
            const int fade = qBound(0, params.value("fade").toInt(1000), 10000);
            QString c, m;
            dispatch(client, "function.stopAll", QJsonObject{ { "fade", fade } }, c, m);
            dispatch(client, "engine.releaseAll", QJsonObject(), c, m);
            wait = qMax(1000, fade + 300);
        }
        broadcast("project", "system.quit", QJsonObject{ { "by", client.user }, { "lights", lights } });
        QTimer::singleShot(wait, this, [this]() {
            QVariantMap res;
            emit requestAppAction("app.exit", QVariantMap{ { "code", 0 } }, res);
        });
        return QJsonObject{ { "quitting", true }, { "ms", wait } };
    }
    if (method == "system.time")
    {
        // Uhrzeit des Geräts (für Zeitpläne; der Pi hat ohne Netz evtl. eine falsche Uhr)
        const QDateTime now = QDateTime::currentDateTime();
        return QJsonObject{ { "local", now.toString("yyyy-MM-ddTHH:mm:ss") }, { "weekday", now.date().dayOfWeek() },
                            { "utcOffset", now.offsetFromUtc() }, { "timeZone", QString::fromUtf8(now.timeZone().id()) } };
    }
    if (method == "system.network")
    {
        // Adressen dieses Geräts im Netz (für QR-Code/Link zum Öffnen auf Handys); den Port kennt der Browser selbst
        QJsonArray addresses;
        for (const QNetworkInterface &iface : QNetworkInterface::allInterfaces())
        {
            if (!(iface.flags() & QNetworkInterface::IsUp) || !(iface.flags() & QNetworkInterface::IsRunning) ||
                (iface.flags() & QNetworkInterface::IsLoopBack))
                continue;
            for (const QNetworkAddressEntry &e : iface.addressEntries())
            {
                const QHostAddress ip = e.ip();
                if (ip.protocol() != QAbstractSocket::IPv4Protocol || ip.isLoopback())
                    continue;
                addresses.append(QJsonObject{ { "ip", ip.toString() }, { "interface", iface.humanReadableName() } });
            }
        }
        return QJsonObject{ { "hostname", QHostInfo::localHostName() }, { "addresses", addresses } };
    }
    if (method.startsWith("auth."))
        return dispatchAuth(client, method, params, errCode, errMsg);
    if (method.startsWith("https.") && m_https)
        return m_https->dispatchApi(method, params, errCode, errMsg);   // LightDeck Console: eingebautes HTTPS (ldchttps.cpp)
    if (method.startsWith("mcp.") && m_mcp)
        return m_mcp->dispatchApi(method, params, errCode, errMsg);   // LightDeck Console: KI-Assistent (ldcmcp.cpp)

    // --- Abos: functions, engine, project, universe.<n> (n ab 1)
    if (method == "subscribe" || method == "unsubscribe")
    {
        const QJsonArray topics = params.value("topics").toArray();
        // ganze Universes kompakt als Base64 (512 Byte → 684 Zeichen statt ~1,5–2 KB Zahlenliste)
        if (method == "subscribe" && params.contains("encoding"))
            client.base64 = params.value("encoding").toString() == "base64";
        if (topics.isEmpty())
            return invalid("\"topics\" fehlt (z. B. [\"functions\", \"engine\", \"universe.1\"])");
        for (const QJsonValue &t : topics)
        {
            const QString topic = t.toString();
            const bool valid = topic == "functions" || topic == "fixtures" || topic == "engine" || topic == "project" || topic == "input" || topic == "audio"
                || topic == "inputlog"
                || (topic.startsWith("universe.") && topic.mid(9).toUInt() >= 1
                    && topic.mid(9).toUInt() <= m_doc->inputOutputMap()->universesCount());
            if (!valid)
                return invalid("Unbekanntes Thema: " + topic);
            // LightDeck Console: Eingangs-Protokoll wie input.log.get erst ab Techniker
            if (method == "subscribe" && topic == "inputlog" && client.role < Technician)
            {
                errCode = "forbidden"; errMsg = "Das Eingangs-Protokoll sehen nur Techniker und Admins";
                return QJsonValue();
            }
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
            if (f->isVisible())   // versteckte Szenen hinter Sequenzen nicht zeigen (wie QLC+)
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
        {
            // optional eigene Überblendzeit (ms), wie „Fade“ beim Starten in QLC+; gilt auch für das spätere Ausblenden
            auto ms = [&](const char *k) -> uint {
                const QJsonValue v = params.value(k);
                return v.isDouble() ? uint(qBound(0.0, v.toDouble(), 600000.0)) : Function::defaultSpeed();
            };
            f->start(m_doc->masterTimer(), FunctionParent::master(), 0, ms("fadeIn"), ms("fadeOut"));
        }
        else if (!start && f->isRunning())
        {
            // LightDeck Console: optional eigene Ausblendzeit beim Stoppen (z. B. Überblenden in der Solo-Gruppe)
            const QJsonValue fo = params.value("fadeOut");
            if (fo.isDouble())
                f->setOverrideFadeOutSpeed(uint(qBound(0.0, fo.toDouble(), 600000.0)));
            f->stop(FunctionParent::master());
        }
        return QJsonObject{ { "id", qint64(f->id()) }, { "running", start } };
    }
    // --- Tempo (wie „Geschwindigkeit“ in der Virtuellen Konsole von QLC+): Schrittzeit live für mehrere Funktionen
    //     Ablauf: jeder Schritt mit fester Zeit dauert "ms" (Einblenden höchstens so lang), Schritte „bis Weiter“ bleiben;
    //     RGB-Muster: Zeit je Schritt; Bewegung (EFX): ein Durchlauf = "beats" Schläge (Standard 4). Ohne Rückgängig (Live-Bedienung).
    if (method == "function.tempo.set")
    {
        const QJsonValue msv = params.value("ms");
        if (!msv.isDouble() || msv.toDouble() < 50 || msv.toDouble() > 60000)
            return invalid("\"ms\" 50–60000 fehlt");
        const uint ms = uint(msv.toDouble());
        const uint beats = uint(qBound(1, params.value("beats").toInt(4), 64));
        QJsonArray done, skipped;
        // LightDeck Console: das Tempo ist auch der Takt von QLC+ (interner Taktgeber) – Funktionen „nach Takt“
        // (z. B. RGB-Muster mit Schlägen) folgen ihm von selbst
        InputOutputMap *io = m_doc->inputOutputMap();
        if (io->beatGeneratorType() == InputOutputMap::Disabled)
            io->setBeatGeneratorType(InputOutputMap::Internal);
        if (io->beatGeneratorType() == InputOutputMap::Internal)
            io->setBpmNumber(qBound(1, qRound(60000.0 / ms), 1000));
        for (const QJsonValue &iv : params.value("ids").toArray())
        {
            Function *f = m_doc->function(quint32(iv.toInteger(-1)));
            if (f == nullptr)
                continue;
            if (f->tempoType() == Function::Beats)
            {
                done.append(qint64(f->id()));   // läuft nach Schlägen: folgt dem Takt, Zeiten bleiben
                continue;
            }
            if (f->type() == Function::ChaserType || f->type() == Function::SequenceType)
            {
                Chaser *ch = qobject_cast<Chaser *>(f);
                if (ch->durationMode() != Chaser::PerStep)
                    ch->setDuration(ms);
                else
                {
                    for (int i = 0; i < ch->stepsCount(); i++)
                    {
                        ChaserStep cs = *ch->stepAt(i);
                        if (cs.hold == Function::infiniteSpeed() || cs.duration == ms)
                            continue;
                        if (cs.fadeIn != Function::infiniteSpeed() && cs.fadeIn > ms)
                            cs.fadeIn = ms;
                        const uint fin = cs.fadeIn == Function::infiniteSpeed() ? 0 : cs.fadeIn;
                        cs.hold = ms - fin;
                        cs.duration = ms;
                        ch->replaceStep(cs, i);
                    }
                }
            }
            else if (f->type() == Function::RGBMatrixType)
            {
                // weich überblendend (Einblenden je Schritt > 0): Übergang wächst mit dem Tempo mit
                if (f->fadeInSpeed() > 0 && f->fadeInSpeed() != Function::infiniteSpeed())
                    f->setFadeInSpeed(ms);
                f->setDuration(ms);
            }
            else if (f->type() == Function::EFXType)
                f->setDuration(ms * beats);
            else
            {
                skipped.append(qint64(f->id()));
                continue;
            }
            done.append(qint64(f->id()));
        }
        if (!done.isEmpty())
            m_doc->setModified();
        return QJsonObject{ { "ms", qint64(ms) }, { "bpm", qRound(600000.0 / ms) / 10.0 }, { "changed", done }, { "skipped", skipped } };
    }
    if (method == "function.stopAll")
    {
        // LightDeck Console: optional weich ausblenden ("fade" in ms, wie „Alles aus“ mit Ausblendzeit in QLC+)
        const int fade = qBound(0, params.value("fade").toInt(0), 60000);
        if (fade > 0)
            m_doc->masterTimer()->fadeAndStopAll(fade);
        else
            m_doc->masterTimer()->stopAllFunctions();
        return true;
    }

    // --- Helligkeit bestimmter Lampen (Fader „Lampen/Gruppe“ im Layout)
    if (method == "engine.level.set")
    {
        static const QRegularExpression keyRx("^[A-Za-z0-9_.:-]{1,64}$");
        const QString key = params.value("key").toString();
        if (!keyRx.match(key).hasMatch())
            return invalid("\"key\" fehlt oder ist ungültig");
        const QJsonValue v = params.value("value");
        if (!v.isDouble() || v.toInt() < 0 || v.toInt() > 255)
            return invalid("\"value\" 0–255 fehlt");
        QList<quint32> fixtures;
        for (const QJsonValue &f : params.value("fixtures").toArray())
        {
            if (m_doc->fixture(quint32(f.toInteger(-1))) == nullptr)
                return invalid(QString("Gerät %1 gibt es nicht").arg(f.toInteger(-1)));
            fixtures.append(quint32(f.toInteger()));
        }
        if (fixtures.isEmpty() && v.toInt() > 0)
            return invalid("\"fixtures\" fehlt");
        m_levels->setLevel(key, fixtures, uchar(v.toInt()));
        broadcast("engine", "engine.level", QJsonObject{ { "key", key }, { "value", v.toInt() } });
        return QJsonObject{ { "key", key }, { "value", v.toInt() } };
    }

    // --- Übersteuern (Schnellzugriff „Gruppe in Farbe“): Werte haben Vorrang vor laufenden Szenen, bis freigegeben
    if (method == "engine.override.set" || method == "engine.override.clear")
    {
        static const QRegularExpression keyRx("^[A-Za-z0-9_.:-]{1,64}$");
        const QString key = params.value("key").toString();
        if (!keyRx.match(key).hasMatch())
            return invalid("\"key\" fehlt oder ist ungültig");
        // LightDeck Console: Mischpult der QLC+-Weboberfläche (Simple Desk) freigeben
        if (key == "qlc-simpledesk")
        {
            if (method == "engine.override.set")
                return invalid("Das Mischpult der QLC+-Oberfläche lässt sich hier nur freigeben");
            for (int u : simpleDeskUniverses())
                m_sd->resetUniverse(u);
            broadcast("engine", "engine.override", QJsonObject{ { "key", key }, { "active", false } });
            return QJsonObject{ { "key", key }, { "active", false } };
        }
        QList<SceneValue> values;
        if (method == "engine.override.set")
        {
            for (const QJsonValue &v : params.value("values").toArray())
            {
                const QJsonObject o = v.toObject();
                const int val = o.value("value").toInt(-1);
                if (o.contains("address"))
                {
                    // Kanaltest: absolute Adresse (universe und address ab 1), auch ohne Gerät dahinter
                    const qint64 u = o.value("universe").toInteger(1) - 1, addr = o.value("address").toInteger(0) - 1;
                    if (u < 0 || u >= qint64(m_doc->inputOutputMap()->universesCount()) || addr < 0 || addr > 511 || val < 0 || val > 255)
                        return invalid("Ungültiger Wert (universe, address 1–512, value 0–255)");
                    values.append(SceneValue(Fixture::invalidId(), quint32(u * 512 + addr), uchar(val)));
                    continue;
                }
                Fixture *fx = m_doc->fixture(quint32(o.value("fixture").toInteger(-1)));
                const qint64 ch = o.value("channel").toInteger(-1);
                if (fx == nullptr || ch < 0 || ch >= qint64(fx->channels()) || val < 0 || val > 255)
                    return invalid("Ungültiger Wert (fixture, channel, value 0–255)");
                values.append(SceneValue(fx->id(), quint32(ch), uchar(val)));
            }
            if (values.isEmpty())
                return invalid("\"values\" fehlt");
        }
        m_levels->setOverride(key, values);
        // LightDeck Console: Kanäle und Reihenfolge mitsenden – Fader zeigen damit, wer ihre Kanäle gerade steuert (LTP)
        QJsonObject ev{ { "key", key }, { "active", !values.isEmpty() } };
        if (!values.isEmpty())
        {
            ev.insert("seq", double(m_levels->overrideSeq(key)));
            ev.insert("values", overrideValuesJson(values));
        }
        broadcast("engine", "engine.override", ev);
        return QJsonObject{ { "key", key }, { "active", !values.isEmpty() } };
    }

    // --- LightDeck Console: nur eine Lampe freigeben – aus Gruppen-Farben, Kanaltest, Fadern und dem Simple Desk der QLC+-Oberfläche
    if (method == "engine.releaseFixture")
    {
        Fixture *fx = m_doc->fixture(quint32(params.value("fixture").toInteger(-1)));
        if (fx == nullptr)
            return invalid("\"fixture\" fehlt oder gibt es nicht");
        const quint32 base = fx->universe() * 512 + fx->address();
        QJsonArray cleared;
        if (m_levels)
        {
            m_levels->releaseFixture(fx->id());
            for (const QString &k : m_levels->overrideKeys())
            {
                QList<SceneValue> vals = m_levels->overrideValues(k);
                const int before = vals.size();
                for (int i = vals.size() - 1; i >= 0; i--)   // Kanaltest: absolute Adressen im Bereich der Lampe
                    if (vals.at(i).fxi == Fixture::invalidId() && vals.at(i).channel >= base && vals.at(i).channel < base + fx->channels())
                        vals.removeAt(i);
                if (vals.size() != before || vals.isEmpty())
                {
                    m_levels->setOverride(k, vals, false);
                    if (vals.isEmpty())
                    {
                        broadcast("engine", "engine.override", QJsonObject{ { "key", k }, { "active", false } });
                        cleared.append(k);
                    }
                }
            }
        }
        int sd = 0;
        if (m_sd)
            for (quint32 c = 0; c < fx->channels(); c++)
                if (m_sd->isChannelOverridden(base + c)) { m_sd->resetAbsoluteChannel(base + c); sd++; }
        return QJsonObject{ { "fixture", qint64(fx->id()) }, { "overridesCleared", cleared }, { "simpleDesk", sd } };
    }

    // --- LightDeck Console: alles freigeben – Übersteuerungen (Gruppen-Farben, Mischpult, Blinken) und Helligkeits-Fader.
    //     Für „Alles aus“ (zusammen mit function.stopAll) und Live › „Alles freigeben“.
    if (method == "engine.releaseAll")
    {
        QJsonArray ovDone, lvDone;
        // auch das Mischpult der QLC+-Weboberfläche (Simple Desk)
        const QList<int> sdUnis = simpleDeskUniverses();
        for (int u : sdUnis)
            m_sd->resetUniverse(u);
        if (!sdUnis.isEmpty())
        {
            broadcast("engine", "engine.override", QJsonObject{ { "key", "qlc-simpledesk" }, { "active", false } });
            ovDone.append("qlc-simpledesk");
        }
        if (m_levels == nullptr)
            return QJsonObject{ { "overrides", ovDone }, { "levels", lvDone } };
        for (const QString &k : m_levels->overrideKeys())
        {
            m_levels->setOverride(k, QList<SceneValue>());
            broadcast("engine", "engine.override", QJsonObject{ { "key", k }, { "active", false } });
            ovDone.append(k);
        }
        const QHash<QString, int> lv = m_levels->levels();
        for (auto it = lv.constBegin(); it != lv.constEnd(); ++it)
        {
            m_levels->setLevel(it.key(), QList<quint32>(), 0);
            broadcast("engine", "engine.level", QJsonObject{ { "key", it.key() }, { "value", 0 } });
            lvDone.append(it.key());
        }
        return QJsonObject{ { "overrides", ovDone }, { "levels", lvDone } };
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
    if (method == "engine.grandMaster.mode")
    {
        // wie in den Eigenschaften der Virtuellen Konsole von QLC+: was der Master dimmt und wie
        const QString vm = params.value("valueMode").toString(), cm = params.value("channelMode").toString();
        if ((!vm.isEmpty() && vm != "reduce" && vm != "limit") || (!cm.isEmpty() && cm != "intensity" && cm != "all"))
            return invalid("\"valueMode\": reduce|limit, \"channelMode\": intensity|all");
        QJsonObject stored = LdcProjectData::forDoc(m_doc)->value("grandMaster").toObject();
        if (!vm.isEmpty()) stored.insert("valueMode", vm);
        if (!cm.isEmpty()) stored.insert("channelMode", cm);
        LdcProjectData::forDoc(m_doc)->setValue("grandMaster", stored);   // wendet es an (applyGrandMasterMode)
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
            list.append(QJsonObject{ { "universe", qint64(i + 1) }, { "name", ioMap->getUniverseNameByIndex(int(i)) },
                                     { "pool", int(i) == poolUniverse() } });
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

    // --- Einrichten (Techniker): Szenen, Funktionen umbenennen/löschen, Rückgängig
    if (method.startsWith("palette."))
        return dispatchPalette(method, params, errCode, errMsg);
    if (method.startsWith("collection."))
        return dispatchCollection(method, params, errCode, errMsg);
    if (method.startsWith("efx."))
        return dispatchEfx(method, params, errCode, errMsg);
    if (method.startsWith("media.") || method.startsWith("audio.") || method == "video.create")
        return dispatchMedia(method, params, errCode, errMsg);
    if (method == "system.update.check" || method == "system.update.run")
        return dispatchUpdate(method, params, errCode, errMsg);
    if (method.startsWith("script."))
        return dispatchScript(method, params, errCode, errMsg);
    if (method == "show.play" || method == "show.pause" || method == "show.stop" || method == "show.seek"
        || method == "show.state" || method == "show.loop" || method == "show.marker")
        return dispatchShowPlay(method, params, errCode, errMsg);
    if (method.startsWith("show."))
        return dispatchShow(method, params, errCode, errMsg);
    if (method.startsWith("matrix."))
        return dispatchMatrix(method, params, errCode, errMsg);
    if (method.startsWith("project.companion."))
        return dispatchCompanion(method, params, client.role >= Admin, errCode, errMsg);   // LightDeck Console: ldcapi_companion.cpp
    if (method == "io.output.add" || method == "io.output.remove" || method == "io.output.state.set" || method == "io.feedback.set")
        return dispatchOutputs(method, params, errCode, errMsg);   // LightDeck Console: ldcapi_outputs.cpp
    if (method.startsWith("io.") || method == "input.simulate")
        return dispatchIo(method, params, errCode, errMsg);
    if (method.startsWith("keypad."))
        return dispatchKeypad(method, params, errCode, errMsg);
    if (method.startsWith("ui.defaults."))
        return dispatchUiDefaults(method, params, errCode, errMsg);   // LightDeck Console: ldcapi_uidefaults.cpp
    if (method.startsWith("song."))
        return dispatchSongs(method, params, errCode, errMsg);   // LightDeck Console: ldcapi_songs.cpp
    if (method.startsWith("emergency."))
        return dispatchEmergency(method, params, errCode, errMsg);   // LightDeck Console: ldcapi_emergency.cpp
    if (method.startsWith("smarthome."))
        return dispatchSmartHome(client.role, method, params, errCode, errMsg);   // LightDeck Console: ldcapi_smarthome.cpp
    if (method.startsWith("input.log."))
        return dispatchInputLog(method, params, errCode, errMsg);   // LightDeck Console: ldcapi_inputlog.cpp
    if (method.startsWith("health."))
        return dispatchHealth(method, params, errCode, errMsg);
    if (method.startsWith("presentation.") || method.startsWith("planner."))
        return dispatchPresent(method, params, errCode, errMsg);
    static const QSet<QString> projectMethods = { "project.files.list", "project.save", "project.versions.list", "project.open", "project.version.restore",
                                                  "project.new", "project.autostart.set", "project.autosave.set", "project.startup.set" };
    if (projectMethods.contains(method))
        return dispatchProject(client, method, params, errCode, errMsg);
    static const QSet<QString> patchMethods = { "library.search", "library.modes", "fixture.add", "fixture.update", "fixture.channels.get", "fixture.channels.set", "fixture.remove", "fixture.identify",
                                                "group.list", "group.create", "group.update", "group.layout", "group.colors", "group.delete" };
    if (patchMethods.contains(method))
        return dispatchPatch(client, method, params, errCode, errMsg);
    static const QSet<QString> editMethods = { "scene.get", "scene.create", "scene.values.set", "scene.capture", "function.rename", "function.path.set", "function.duplicate",
                                               "function.delete", "function.speed.set", "chaser.create", "chaser.steps.set", "sequence.create", "sequence.capture", "sequence.fixtures.add",
                                               "project.undo", "project.redo" };
    if (editMethods.contains(method))
    {
        const QJsonValue r = dispatchEdit(client, method, params, errCode, errMsg);
        // LightDeck Console: neue Szenen in die Layouts mit „Neue Szenen automatisch hierher“ (ldcapi_layouts.cpp)
        if ((method == "scene.create" || method == "function.duplicate") && errCode.isEmpty() && r.isObject())
        {
            const Function *f = m_doc->function(quint32(r.toObject().value("id").toInteger(-1)));
            // "autoLayouts": false – z. B. berechnete Teil-Szenen von Liedern nicht in die Layouts legen
            if (f != nullptr && f->type() == Function::SceneType && params.value("autoLayouts").toBool(true))
                addSceneToLayouts(f->id(), params.value("addTo").toObject());
        }
        return r;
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
        {
            QJsonObject o = cueJson(ch, true);
            o.insert("rev", qint64(m_rev.value(ch->id())));   // LightDeck Console: Konfliktschutz beim Bearbeiten (chaser.steps.set)
            return o;
        }
        const int count = ch->stepsCount();
        if (count == 0)
            return invalid("Der Ablauf hat keine Schritte");
        // Angehalten (cue.pause) und dann Weiter/Zurück/Schritt: erst fortsetzen. QLC+ verarbeitet Schritt-Befehle während der
        // Pause nicht, und die Fortsetzen-Anfrage belegt im nächsten Takt denselben Platz – den Schritt-Befehl daher erst danach senden
        const bool resume = ch->isRunning() && ch->isPaused()
                            && (method == "cue.go" || method == "cue.back" || method == "cue.goto");
        if (resume)
            ch->setPause(false);
        const quint32 chId = ch->id();
        auto send = [this, resume, chId](const ChaserAction &action) {
            if (!resume)
            {
                if (Chaser *c = qobject_cast<Chaser *>(m_doc->function(chId)))
                    c->setAction(action);
                return;
            }
            QTimer::singleShot(int(MasterTimer::tick()) * 3, this, [this, chId, action]() {
                Chaser *c = qobject_cast<Chaser *>(m_doc->function(chId));
                if (c != nullptr && c->isRunning())
                    c->setAction(action);
            });
        };
        auto setIndex = [&](int index) {
            ChaserAction action;
            action.m_action = ChaserSetStepIndex;
            action.m_stepIndex = index;
            action.m_masterIntensity = 1.0;
            action.m_stepIntensity = 1.0;
            action.m_fadeMode = Chaser::FromFunction;
            send(action);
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
            send(action);
        };
        int target = -1;
        // LightDeck Console: eben befohlene Sprünge zählen schon (QLC+ führt sie erst im nächsten Takt aus) – sonst ginge ein
        // schnelles zweites „Weiter“ verloren bzw. rechnete vom alten Schritt aus
        bool live = false;
        const int curIdx = cueStepIndex(ch, live);
        const int fromIdx = ch->isRunning() ? ch->currentStepIndex() : -1;
        // Sprung noch unterwegs (bzw. Ablauf startet gerade): vom befohlenen Schritt aus rechnen und genau dorthin springen;
        // sonst wie bisher die Befehle von QLC+ (Weiter/Zurück beachten Reihenfolge und Ende des Ablaufs)
        const bool pending = live && (!ch->isRunning() || curIdx != fromIdx);
        if (method == "cue.go")
        {
            // „Weiter“: steht der Ablauf, beginnt er beim ersten Schritt
            if (!live)
                setIndex(target = 0);
            else if (pending)
            {
                // computeNextStep() liefert ohne laufenden Runner nur den Start-Schritt – daher selbst rechnen (Richtung, Reihenfolge)
                const bool back = ch->direction() == Function::Backward;
                int n = curIdx + (back ? -1 : 1);
                if (n < 0 || n >= count)
                    n = ch->runOrder() == Function::SingleShot ? curIdx : (back ? count - 1 : 0);
                setIndex(target = n);
            }
            else
            {
                target = ch->computeNextStep(curIdx);
                step(ChaserNextStep);
            }
        }
        else if (method == "cue.back")
        {
            if (!live)
                return invalid("Der Ablauf läuft nicht");
            target = qMax(0, curIdx - 1);
            if (pending)
                setIndex(target);
            else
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
            // allen Geräten sofort melden (Ablauf-Elemente in Layouts), nicht erst, wenn der MasterTimer fertig ist
            const QJsonObject st{ { "id", qint64(ch->id()) }, { "running", false }, { "step", -1 }, { "paused", false } };
            broadcast("functions", "cue.state", st);
            return QJsonObject{ { "id", qint64(ch->id()) }, { "running", false }, { "step", -1 } };
        }
        else if (method == "cue.pause")
        {
            // LightDeck Console: Ablauf anhalten/fortsetzen (wie „Pause“ in der Cue-Liste der VC); "on" fehlt = umschalten.
            // Gerade gestartet (cue.go): QLC+ startet ihn erst beim nächsten Takt des MasterTimer – kurz darauf warten
            QElapsedTimer waited;
            waited.start();
            while (!ch->isRunning() && waited.elapsed() < 200)
                QThread::msleep(5);
            if (!ch->isRunning())
                return invalid("Der Ablauf läuft nicht");
            ch->setPause(params.contains("on") ? params.value("on").toBool() : !ch->isPaused());
            const QJsonObject st = cueJson(ch, false);
            broadcast("functions", "cue.state", st);
            return st;
        }
        else
        {
            errCode = "unknown";
            errMsg = "Unbekannte Methode: " + method;
            return QJsonValue();
        }
        if (target >= 0 && target != fromIdx)
            m_cueJump.insert(ch->id(), qMakePair(target, fromIdx));
        if (resume)
            broadcast("functions", "cue.state", cueJson(ch, false));   // nicht mehr angehalten
        return QJsonObject{ { "id", qint64(ch->id()) }, { "running", true }, { "step", target }, { "paused", false } };
    }

    // --- Geräte (lesen) und Gerätebibliothek
    if (method == "fixture.list")
    {
        QJsonArray list;
        for (const Fixture *fx : m_doc->fixtures())
            list.append(fixtureJson(fx));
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
        else if (LdcSmartHomeTypes::isBuiltin(def))   // eingebauter Smart-Home-Gerätetyp (ldcsmarthometypes.cpp)
            xml = LdcSmartHomeTypes::builtinXml(def->manufacturer(), def->model());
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
    {
        QJsonObject info = projectInfo();
        const QString path = currentProjectPath();
        info.insert("name", path.isEmpty() ? QJsonValue() : QJsonValue(QFileInfo(path).completeBaseName()));
        return info;
    }
    if (method == "project.import")
    {
        QByteArray xml = params.value("xml").toString().toUtf8();
        if (!xml.contains("<Workspace"))
            return invalid("\"xml\" ist kein QLC+-Projekt (Workspace fehlt)");
        neutralizeFilePaths(xml, false);   // LightDeck Console: keine Netzwerkpfade/Gerätedateien aus fremden Dateien (ldcapi_template.cpp)
        // eigene Gerätedefinitionen aus dem Abschnitt <LightDeckFixtureDefs> (von project.export) zuerst in die Bibliothek –
        // sonst würden die Lampen beim Laden zu „Generic“ (ldcapi_merge.cpp)
        QJsonArray installed;
        const QHash<QString, QString> embedded = embeddedFixtureDefs(xml, &installed);
        // Gerätetyp schon da, Modus anders benannt (z. B. „8 Kanal“/„8 Kanäle“): gleichwertigen Modus nehmen statt „Generic“
        const QJsonArray modeNotes = fixImportModes(xml, embedded);
        emit requestProjectLoad(xml);
        return QJsonObject{ { "loading", true }, { "installedDefinitions", installed }, { "modeNotes", modeNotes } };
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
        // "definitions": eigene Gerätedefinitionen der benutzten Lampen mitliefern (Datei zum Herunterladen, auf einem anderen
        // Gerät wieder hochladbar); QLC+ selbst überspringt den unbekannten Abschnitt
        int defs = 0;
        if (params.value("definitions").toBool())
            insertFixtureDefs(xml, m_doc->fixtures(), defs);   // ldcapi_merge.cpp
        QJsonObject out{ { "format", "qxw" }, { "xml", QString::fromUtf8(xml) }, { "definitions", defs } };
        // "companion": Inhalt der Begleitdatei mitliefern (Export für originales QLC+, ldcapi_companion.cpp)
        if (params.value("companion").toBool())
            out.insert("companion", companionData());
        return out;
    }

    // --- Eigene Projektdaten im Abschnitt <LightDeck> (Layouts, Raum-Zusätze …)
    if (method == "project.extra.get" || method == "project.extra.set")
    {
        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        const QString key = params.value("key").toString();
        static const QRegularExpression keyRx("^[A-Za-z0-9_.-]{1,64}$");
        if (method == "project.extra.get")
        {
            // Felder mit Geheimnis-Namen nie herausgeben (gemeinsame Liste LdcProjectData::isSecretKey). Ohne Schlüssel bleibt es
            // für alle Rollen lesbar: die Live-Ansicht (show.js) lädt damit Raum und Layouts, auch für Gäste
            if (key.isEmpty())
            {
                QJsonObject all = LdcProjectData::scrubSecrets(pd->data()).toObject();
                all.remove(QStringLiteral("projectMeta"));
                all.remove(QStringLiteral("presentSlides"));   // Folientexte (auch Ansagen): nur über presentation.slides.* (Techniker)
                return all;
            }
            if (!keyRx.match(key).hasMatch() || LdcProjectData::isSecretKey(key))
                return invalid("ungültiger \"key\"");
            if (key == "presentSlides" && client.role < Technician)
            {
                errCode = "forbidden"; errMsg = "Folientexte sieht nur ein Techniker";
                return QJsonValue();
            }
            return QJsonObject{ { "key", key }, { "value", LdcProjectData::scrubSecrets(pd->value(key)) }, { "rev", qint64(extraRev(key)) } };
        }
        if (!keyRx.match(key).hasMatch())
            return invalid("\"key\" fehlt oder ist ungültig (A–Z, 0–9, _ . -, max. 64)");
        if (!params.contains("value"))
            return invalid("\"value\" fehlt (null löscht)");
        const QJsonValue value = params.value("value");
        if (QJsonDocument(QJsonObject{ { "v", value } }).toJson(QJsonDocument::Compact).size() > LDC_MAX_EXTRA_BYTES)
            return invalid("\"value\" ist zu groß");
        // LightDeck Console: optional „ifRev“ – nur speichern, wenn seit dem Laden niemand anders gespeichert hat
        // (zwei Geräte bearbeiten Layouts; sonst gewinnt still der Letzte). Bei Konflikt: aktueller Stand in error.data.
        if (params.contains("ifRev") && quint64(params.value("ifRev").toInteger(-1)) != extraRev(key))
        {
            errCode = "conflict"; errMsg = "Inzwischen auf einem anderen Gerät geändert";
            return QJsonObject{ { "key", key }, { "value", pd->value(key) }, { "rev", qint64(extraRev(key)) } };
        }
        // LightDeck Console: Folien-Zuordnung nur über presentation.slides.* (prüft und begrenzt); hier nur löschen
        if (key == "presentSlides" && !value.isNull())
            return invalid("Folien-Zuordnung über presentation.slides.set ändern (hier nur null zum Löschen)");
        // LightDeck Console: wohin sich das Gerät verbindet (Präsentation: Programm, Rechner, Ports) ändert nur ein Admin (KONZEPT-BEAMER 6.1)
        if (key == "presentation" && client.role < Admin)
        {
            const QJsonObject before = pd->value(key).toObject(), after = value.toObject();
            for (const char *f : { "source", "host", "port", "wsPort" })
                if (before.value(f) != after.value(f) && !(before.value(f).isUndefined() && after.value(f).isNull()))
                {
                    errCode = "forbidden"; errMsg = "Programm, Rechner und Port der Präsentation ändert nur ein Admin";
                    return QJsonValue();
                }
        }
        pd->setValue(key, value);
        return QJsonObject{ { "key", key }, { "saved", false }, { "rev", qint64(extraRev(key)) } };
    }
    // LightDeck Console: Live-Werte von Layout-Elementen (Tempo-BPM, Submaster) – ab Bediener, ohne das Layout anzufassen
    if (method == "project.live.set")
    {
        static const QRegularExpression itemRx("^[A-Za-z0-9_.:-]{1,64}$");
        const QString item = params.value("item").toString();
        if (!itemRx.match(item).hasMatch())
            return invalid("\"item\" fehlt oder ist ungültig");
        const QJsonValue v = params.value("value");
        if (!v.isDouble() && !v.isNull())
            return invalid("\"value\" muss eine Zahl sein (null löscht)");
        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        QJsonObject live = pd->value("layoutLive").toObject();
        if (v.isNull()) live.remove(item); else live.insert(item, v);
        if (live.size() > 500)
            return invalid("zu viele Werte");
        pd->setValue("layoutLive", live);
        return QJsonObject{ { "item", item }, { "value", v } };
    }

    errCode = "unknown";
    errMsg = "Unbekannte Methode: " + method;
    return QJsonValue();
}

/*********************************************************************
 * Zustände
 *********************************************************************/

QList<int> LdcApi::simpleDeskUniverses() const
{
    QList<int> out;
    if (m_sd == nullptr)
        return out;
    const int n = int(m_doc->inputOutputMap()->universesCount());
    for (int u = 0; u < n; u++)
        for (uint a = 0; a < 512; a++)
            if (m_sd->isChannelOverridden(uint(u) * 512 + a)) { out.append(u); break; }
    return out;
}

QJsonObject LdcApi::engineState() const
{
    InputOutputMap *ioMap = m_doc->inputOutputMap();
    QJsonObject levels;
    const QHash<QString, int> l = m_levels ? m_levels->levels() : QHash<QString, int>();
    for (auto it = l.constBegin(); it != l.constEnd(); ++it)
        levels.insert(it.key(), it.value());
    QStringList ov = m_levels ? m_levels->overrideKeys() : QStringList();
    QJsonObject info;   // LightDeck Console: je Übersteuerung Reihenfolge (LTP) und Kanäle
    for (const QString &k : std::as_const(ov))
        info.insert(k, QJsonObject{ { "seq", double(m_levels->overrideSeq(k)) }, { "values", overrideValuesJson(m_levels->overrideValues(k)) } });
    // LightDeck Console: Werte aus dem Mischpult der QLC+-Weboberfläche (Simple Desk) als eigene Übersteuerung zeigen
    if (!simpleDeskUniverses().isEmpty())
        ov.append("qlc-simpledesk");
    return QJsonObject{ { "blackout", ioMap->blackout() }, { "grandMaster", int(ioMap->grandMasterValue()) },
                        { "grandMasterValueMode", ioMap->grandMasterValueMode() == GrandMaster::Limit ? "limit" : "reduce" },
                        { "grandMasterChannelMode", ioMap->grandMasterChannelMode() == GrandMaster::AllChannels ? "all" : "intensity" }, { "levels", levels },
                        { "overrides", QJsonArray::fromStringList(ov) }, { "overrideInfo", info } };
}

QJsonArray LdcApi::overrideValuesJson(const QList<SceneValue> &values)
{
    // [Gerät, Kanal, Wert]; Kanaltest ohne Gerät: [-1, absolute Adresse ab 0, Wert]
    QJsonArray out;
    for (const SceneValue &scv : values)
        out.append(QJsonArray{ scv.fxi == Fixture::invalidId() ? -1 : qint64(scv.fxi), qint64(scv.channel), int(scv.value) });
    return out;
}

QJsonObject LdcApi::functionJson(const Function *f) const
{
    return QJsonObject{ { "id", qint64(f->id()) }, { "name", f->name() }, { "type", f->typeString() },
                        { "path", f->path(true) }, { "running", f->isRunning() },
                        { "intensity", m_intensity.value(f->id(), 1.0) }, { "rev", qint64(m_rev.value(f->id())) } };
}

QList<SceneValue> LdcApi::sequenceStepValues(Scene *bound, const QJsonObject &step) const
{
    // alle Kanäle der Szene hinter der Sequenz, in ihrer Reihenfolge: aus "values", aus der aktuellen Ausgabe ("capture")
    // oder – wenn nichts angegeben ist – der Wert der Szene
    QHash<QPair<quint32, quint32>, int> given;
    for (const QJsonValue &v : step.value("values").toArray())
    {
        const QJsonArray a = v.toArray();
        if (a.size() == 3)
            given.insert({ quint32(a.at(0).toInteger()), quint32(a.at(1).toInteger()) }, qBound(0, a.at(2).toInt(), 255));
    }
    const bool capture = step.value("capture").toBool(false);
    const QList<Universe *> unis = m_doc->inputOutputMap()->universes();
    QList<SceneValue> out;
    for (const SceneValue &sv : bound->values())
    {
        SceneValue v = sv;
        if (capture)
        {
            const Fixture *fx = m_doc->fixture(sv.fxi);
            if (fx && fx->universe() < quint32(unis.size()))
            {
                const QByteArray pre = unis.at(int(fx->universe()))->preGMValues();
                const quint32 addr = fx->address() + sv.channel;
                v.value = addr < quint32(pre.size()) ? uchar(pre.at(int(addr))) : 0;
            }
        }
        else if (given.contains({ sv.fxi, sv.channel }))
            v.value = uchar(given.value({ sv.fxi, sv.channel }));
        out.append(v);
    }
    return out;
}

QJsonObject LdcApi::cueJson(Chaser *ch, bool withSteps) const
{
    QJsonObject o{ { "id", qint64(ch->id()) }, { "name", ch->name() }, { "type", ch->typeString() },
                   { "running", ch->isRunning() }, { "step", ch->isRunning() ? ch->currentStepIndex() : -1 },
                   { "count", ch->stepsCount() }, { "paused", ch->isRunning() && ch->isPaused() } };   // paused: LightDeck Console
    if (withSteps)
    {
        QJsonArray steps;
        for (int i = 0; i < ch->stepsCount(); i++)
        {
            const ChaserStep *cs = ch->stepAt(i);
            const Function *f = m_doc->function(cs->fid);
            QJsonObject so{ { "index", i }, { "function", qint64(cs->fid) }, { "name", f ? f->name() : QString() },
                            { "note", cs->note }, { "fadeIn", qint64(cs->fadeIn) }, { "hold", qint64(cs->hold) },
                            { "fadeOut", qint64(cs->fadeOut) }, { "duration", qint64(cs->duration) } };
            if (f != nullptr && f->type() == Function::ShowType)
                so.insert("showAuto", showStepAuto(ch->id(), cs->fid));   // LightDeck Console: nach Ende der Show weiter
            if (ch->type() == Function::SequenceType)
            {
                // Sequenz: jeder Schritt hat eigene Werte für die Lampen der (versteckten) Szene
                QJsonArray vals;
                for (const SceneValue &sv : cs->values)
                    vals.append(QJsonArray{ qint64(sv.fxi), qint64(sv.channel), int(sv.value) });
                so.insert("values", vals);
                so.insert("name", QStringLiteral("Schritt %1").arg(i + 1));
            }
            steps.append(so);
        }
        o.insert("steps", steps);
        // LightDeck Console: Wiederholen und Richtung (wie im Chaser-Editor von QLC+)
        static const char *orders[] = { "loop", "single", "pingpong", "random" };
        o.insert("runOrder", QString::fromLatin1(orders[qBound(0, int(ch->runOrder()), 3)]));
        o.insert("direction", ch->direction() == Function::Backward ? "backward" : "forward");
        if (Sequence *seq = qobject_cast<Sequence *>(ch))
        {
            o.insert("sequence", true);
            o.insert("scene", qint64(seq->boundSceneID()));
            QJsonArray fx;
            if (Scene *sc = qobject_cast<Scene *>(m_doc->function(seq->boundSceneID())))
                for (quint32 fid : sc->fixtures())
                    fx.append(qint64(fid));
            o.insert("fixtures", fx);
        }
    }
    return o;
}

void LdcApi::slotDocFunctionAdded(quint32 id)
{
    slotFunctionListChanged();
    watchChaser(m_doc->function(id));
}

void LdcApi::slotDocFunctionRemoved(quint32 id)
{
    slotFunctionListChanged();
    m_intensity.remove(id);
}

void LdcApi::slotDocCleared()
{
    m_intensity.clear();
    m_songCurrent.clear();
    m_songPending.clear();
    m_songJump.clear();
    m_levels->clearFunctionIntensities();
}

void LdcApi::slotDocClearing()
{
    m_levels->clear();
}

void LdcApi::slotDocFixtureAdded(quint32 id)
{
    if (Fixture *fx = m_doc->fixture(id))
        connect(fx, SIGNAL(changed(quint32)), this, SLOT(slotFixtureChanged(quint32)), Qt::UniqueConnection);
    broadcast("fixtures", "fixture.list", QJsonValue::Null);
}

void LdcApi::slotDocFixtureRemoved(quint32 id)
{
    m_levels->releaseFixture(id);
    broadcast("fixtures", "fixture.list", QJsonValue::Null);
}

void LdcApi::slotDocGroupsChanged()
{
    broadcast("fixtures", "group.list", QJsonValue::Null);
}

void LdcApi::slotDocPalettesChanged()
{
    broadcast("fixtures", "palette.list", QJsonValue::Null);
}

void LdcApi::applyGrandMasterMode()
{
    const QJsonObject g = LdcProjectData::forDoc(m_doc)->value("grandMaster").toObject();
    InputOutputMap *io = m_doc->inputOutputMap();
    io->setGrandMasterValueMode(g.value("valueMode").toString() == "limit" ? GrandMaster::Limit : GrandMaster::Reduce);
    io->setGrandMasterChannelMode(g.value("channelMode").toString() == "all" ? GrandMaster::AllChannels : GrandMaster::Intensity);
    broadcast("engine", "engine.state", engineState());
}

void LdcApi::slotShowTime(quint32 ms)
{
    if (const Function *f = qobject_cast<const Function *>(sender()))
    {
        m_showTime.insert(f->id(), ms);
        showTimeTick(f->id(), ms);   // Schleife A–B, regelmäßiger Abgleich (ldcapi_showplay.cpp)
    }
}

void LdcApi::watchChaser(Function *f)
{
    if (f == nullptr)
        return;
    connect(f, SIGNAL(changed(quint32)), this, SLOT(slotFunctionChanged(quint32)), Qt::UniqueConnection);
    // Show: Zeitposition (kommt aus dem MasterTimer-Thread)
    if (f->type() == Function::ShowType)
    {
        connect(f, SIGNAL(timeChanged(quint32)), this, SLOT(slotShowTime(quint32)), Qt::ConnectionType(Qt::QueuedConnection | Qt::UniqueConnection));
        // Ende erreicht (nicht gestoppt): Show als Schritt im Ablauf mit „nach Ende weiter“ (ldcapi_showplay.cpp)
        connect(f, SIGNAL(showFinished()), this, SLOT(slotShowFinished()), Qt::ConnectionType(Qt::QueuedConnection | Qt::UniqueConnection));
    }
    Chaser *ch = qobject_cast<Chaser *>(f);
    if (ch == nullptr)
        return;
    // kommt aus dem MasterTimer-Thread
    connect(ch, SIGNAL(currentStepChanged(int)), this, SLOT(slotChaserStepChanged(int)),
            Qt::ConnectionType(Qt::QueuedConnection | Qt::UniqueConnection));
}

void LdcApi::slotFunctionChanged(quint32 id)
{
    // jede Änderung (auch aus der QLC+-Oberfläche oder Rückgängig) erhöht die Revision; gebündelt je Hauptschleifen-Durchlauf
    const quint32 rev = ++m_rev[id];
    if (!m_changedPending.contains(id))
    {
        m_changedPending.insert(id);
        QTimer::singleShot(0, this, [this, id]()
        {
            m_changedPending.remove(id);
            broadcast("functions", "function.changed", QJsonObject{ { "id", qint64(id) }, { "rev", qint64(m_rev.value(id)) } });
        });
    }
    Q_UNUSED(rev)
}

/*********************************************************************
 * Projekte: Ordner, Speichern mit Versionen, Öffnen, Neu, Start-Projekt (Konzept 4.1, Phase 5)
 *********************************************************************/


QString LdcApi::projectsDir()
{
    const QString env = qEnvironmentVariable("LDC_PROJECTS_DIR");
    return env.isEmpty() ? QDir::homePath() + "/.qlcplus/lightdeck-projects" : env;
}

static QString autostartPath()
{
    return QDir::homePath() + "/.qlcplus/autostart.qxw"; // wie QLC+ (webaccessbase.cpp, AUTOSTART_PROJECT_NAME)
}

static QString autostartNameFile()
{
    return QDir::homePath() + "/.qlcplus/lightdeck-autostart.txt";
}

QString LdcApi::currentProjectPath()
{
    QVariantMap res;
    emit requestAppAction("project.fileName", QVariantMap(), res);
    return res.value("path").toString();
}

QJsonValue LdcApi::dispatchProject(Client &client, const QString &method, const QJsonObject &params,
                                   QString &errCode, QString &errMsg)
{
    Q_UNUSED(client)
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    static const QRegularExpression nameRx("^[\\p{L}\\p{N}][\\p{L}\\p{N} ._()-]{0,59}$");
    const QDir dir(projectsDir());
    QDir().mkpath(dir.absolutePath());
    auto pathFor = [&](const QString &name) { return dir.absoluteFilePath(name + ".qxw"); };
    auto nameOk = [&](const QString &name) { return nameRx.match(name).hasMatch() && !name.contains(".."); };
    QFile nf(autostartNameFile());
    const QString autostartName = (QFile::exists(autostartPath()) && nf.open(QIODevice::ReadOnly)) ? QString::fromUtf8(nf.readAll()).trimmed() : QString();

    if (method == "project.files.list")
    {
        const QString current = QFileInfo(currentProjectPath()).absoluteFilePath();
        QJsonArray files;
        for (const QFileInfo &fi : dir.entryInfoList(QStringList{ "*.qxw" }, QDir::Files, QDir::Time))
        {
            const QString name = fi.completeBaseName();
            const QDir vdir(dir.absoluteFilePath(".versions/" + name));
            files.append(QJsonObject{ { "name", name }, { "size", qint64(fi.size()) },
                                      { "modified", fi.lastModified().toUTC().toString(Qt::ISODate) },
                                      { "current", fi.absoluteFilePath() == current }, { "autostart", name == autostartName },
                                      { "versions", qint64(vdir.entryList(QStringList{ "*.qxw" }, QDir::Files).size()) } });
        }
        return QJsonObject{ { "dir", dir.absolutePath() }, { "files", files }, { "autostart", autostartName.isEmpty() ? QJsonValue() : QJsonValue(autostartName) } };
    }
    if (method == "project.save")
    {
        QString name = params.value("name").toString().trimmed();
        QString path;
        if (params.contains("path"))
        {
            // beliebiger Ort auf dem Gerät: nur Admin (Konzept 4.3)
            path = params.value("path").toString();
            if (client.role < Admin)
                return fail("forbidden", "Speichern unter anderem Pfad nur für Admin");
            if (!path.endsWith(".qxw"))
                return fail("invalid", "\"path\" muss auf .qxw enden");
            bool ok = false;
            stampProjectMeta();   // Kennung + Zeitpunkt für die Begleitdatei (ldcapi_companion.cpp)
            emit requestProjectSave(path, ok);
            if (!ok)
                return fail("failed", "Speichern fehlgeschlagen");
            writeCompanion(path);
            return QJsonObject{ { "saved", true }, { "name", QFileInfo(path).completeBaseName() }, { "path", path } };
        }
        if (name.isEmpty())
        {
            path = currentProjectPath();
            // ohne Namen nur, wenn das Projekt schon im Projektordner liegt
            if (path.isEmpty() || QFileInfo(path).absolutePath() != dir.absolutePath())
                return fail("invalid", "Das Projekt hat noch keinen Namen – bitte \"name\" angeben");
            name = QFileInfo(path).completeBaseName();
        }
        else
        {
            if (!nameOk(name))
                return fail("invalid", "Ungültiger Name (Buchstaben, Zahlen, Leerzeichen, . _ ( ) -; höchstens 60 Zeichen)");
            path = pathFor(name);
        }
        // vorherigen Stand als Version aufheben, gekennzeichnet „Autosave“ oder „von Hand“ (ldcapi_autosave.cpp)
        const QString kind = params.value("autosave").toBool() ? QStringLiteral("auto") : QStringLiteral("manual");
        if (QFile::exists(path) && QFileInfo(path).absolutePath() == dir.absolutePath())
            keepProjectVersion(dir.absolutePath(), name, path, kind);
        // Anzeige „⟳ speichert …“ auf allen Geräten (das Speichern selbst läuft im Hauptthread)
        broadcast("project", "project.saving", QJsonObject{ { "name", name }, { "kind", kind } });
        bool ok = false;
        stampProjectMeta();   // Kennung + Zeitpunkt für die Begleitdatei (ldcapi_companion.cpp)
        emit requestProjectSave(path, ok);
        if (!ok)
            return fail("failed", "Speichern fehlgeschlagen");
        writeCompanion(path);   // <Projekt>.lightdeck.json: LightDeck-Daten überstehen das Speichern im originalen QLC+
        m_lastSaved = QDateTime::currentDateTime();
        m_lastSaveKind = kind;
        // Start-Projekt mit aktualisieren, wenn es dieses Projekt ist
        if (name == autostartName)
        {
            QFile::remove(autostartPath());
            QFile::copy(path, autostartPath());
        }
        return QJsonObject{ { "saved", true }, { "name", name }, { "path", path } };
    }
    if (method == "project.versions.list")
    {
        const QString name = params.value("name").toString();
        if (!nameOk(name))
            return fail("invalid", "Ungültiger Name");
        return projectVersions(dir.absolutePath(), name);
    }
    // LightDeck Console (Verlauf, ldcapi_history.cpp): „Auf Stand von … zurück“ – nur Admin, nur mit "confirm", nur für das
    // geöffnete Projekt. Zuerst wird der jetzige Stand gespeichert und zusätzlich als Version aufgehoben, dann die alte Fassung
    // zur aktuellen Projektdatei und geladen.
    if (method == "project.version.restore")
    {
        const QString name = params.value("name").toString();
        const QString version = params.value("version").toString();
        static const QRegularExpression verRx("^\\d{8}-\\d{6}(-auto)?$");
        if (!nameOk(name) || !verRx.match(version).hasMatch())
            return fail("invalid", "Ungültiger Name oder Version");
        if (params.value("confirm").toBool() != true)
            return fail("invalid", "Bitte bestätigen (\"confirm\": true)");
        const QString path = pathFor(name);
        if (QFileInfo(currentProjectPath()).absoluteFilePath() != QFileInfo(path).absoluteFilePath())
            return fail("invalid", "Zurücksetzen geht nur für das geöffnete Projekt");
        QFile vf(dir.absoluteFilePath(".versions/" + name + "/" + version + ".qxw"));
        if (!vf.open(QIODevice::ReadOnly))
            return fail("notfound", "Version nicht gefunden");
        const QByteArray old = vf.readAll();   // vorher lesen: Speichern räumt alte Versionen auf
        vf.close();
        QString ec, em;
        dispatchProject(client, "project.save", QJsonObject{ { "name", name } }, ec, em);
        if (!ec.isEmpty())
            return fail("failed", "Der jetzige Stand konnte nicht gespeichert werden – nichts zurückgesetzt");
        const QString savedAs = keepProjectVersion(dir.absolutePath(), name, path, QStringLiteral("manual"));
        if (savedAs.isEmpty())
            return fail("failed", "Der jetzige Stand konnte nicht als Version aufgehoben werden – nichts zurückgesetzt");
        QSaveFile out(path);
        if (!out.open(QIODevice::WriteOnly) || out.write(old) != old.size() || !out.commit())
            return fail("failed", "Die Version konnte nicht zurückgeschrieben werden");
        m_companionSkipNext = true;   // bewusst ältere Fassung: nicht „neuere Begleitdatei wiederherstellen?“ fragen
        QVariantMap res;
        emit requestAppAction("project.open", QVariantMap{ { "path", path } }, res);
        if (res.contains("error"))
        {
            m_companionSkipNext = false;
            return fail("failed", res.value("error").toString());
        }
        writeCompanion(path);
        if (name == autostartName)
        {
            QFile::remove(autostartPath());
            QFile::copy(path, autostartPath());
        }
        return QJsonObject{ { "restored", true }, { "name", name }, { "version", version }, { "savedAs", savedAs } };
    }
    if (method == "project.open")
    {
        const QString name = params.value("name").toString();
        const QString version = params.value("version").toString();
        static const QRegularExpression verRx("^\\d{8}-\\d{6}(-auto)?$");   // „-auto“: Autosave-Version
        if (!nameOk(name) || (!version.isEmpty() && !verRx.match(version).hasMatch()))
            return fail("invalid", "Ungültiger Name oder Version");
        const QString path = version.isEmpty() ? pathFor(name) : dir.absoluteFilePath(".versions/" + name + "/" + version + ".qxw");
        if (!QFile::exists(path))
            return fail("notfound", "Projekt nicht gefunden");
        QVariantMap res;
        emit requestAppAction("project.open", QVariantMap{ { "path", path } }, res);
        if (res.contains("error"))
            return fail("failed", res.value("error").toString());
        // eine geöffnete Version wird unter dem Projektnamen weitergeführt (Speichern legt eine neue Version an)
        if (!version.isEmpty())
        {
            QVariantMap r2;
            emit requestAppAction("project.setFileName", QVariantMap{ { "path", pathFor(name) } }, r2);
            m_companionSkipNext = true;   // bewusst ältere Fassung: nicht „neuere Begleitdatei wiederherstellen?“ fragen
        }
        return QJsonObject{ { "opened", true }, { "name", name }, { "version", version.isEmpty() ? QJsonValue() : QJsonValue(version) } };
    }
    if (method == "project.new")
    {
        QVariantMap res;
        emit requestAppAction("project.new", QVariantMap(), res);
        return QJsonObject{ { "created", true } };
    }
    if (method == "project.autosave.set")
    {
        // mode: "off" | "change" (einige Sekunden nach der letzten Änderung) | "minutes" (alle N Minuten);
        // nur "minutes" (alte Form): 0 = aus, sonst alle N Minuten
        const QString mode = params.value("mode").toString();
        if (params.contains("mode") && mode != "off" && mode != "change" && mode != "minutes")
            return fail("invalid", "\"mode\": off, change oder minutes");
        if (params.contains("minutes"))
        {
            const qint64 minutes = params.value("minutes").toInteger(-1);
            if (minutes < 0 || minutes > 120 || (minutes == 0 && mode == "minutes"))
                return fail("invalid", "\"minutes\" 0 (aus) bis 120");
            if (minutes > 0)
                m_autosaveMinutes = int(minutes);
            if (!params.contains("mode"))
                m_autosaveMode = minutes == 0 ? QStringLiteral("off") : QStringLiteral("minutes");
        }
        else if (!params.contains("mode"))
            return fail("invalid", "\"mode\" oder \"minutes\" angeben");
        if (params.contains("mode"))
            m_autosaveMode = mode;
        QSettings().setValue("LightDeckConsole/autosaveMinutes", m_autosaveMinutes);
        QSettings().setValue("LightDeckConsole/autosaveMode", m_autosaveMode);
        m_autosaveQuiet.stop();
        m_autosaveMax.stop();
        if (m_autosaveMode == "change" && m_doc->isModified())
            autosaveChanged();
        broadcast("project", "project.state", projectInfo());
        return QJsonObject{ { "autosaveMode", m_autosaveMode }, { "autosaveMinutes", m_autosaveMode == "off" ? 0 : m_autosaveMinutes } };
    }
    if (method == "project.startup.set")
    {
        // Startfunktion: startet, wenn das Projekt geladen wird (wie „Als Startfunktion setzen“ in QLC+); null = keine
        const QJsonValue v = params.value("id");
        if (!params.contains("id") || (!v.isNull() && m_doc->function(quint32(v.toInteger(-1))) == nullptr))
            return fail("invalid", "\"id\" einer Funktion oder null angeben");
        m_doc->setStartupFunction(v.isNull() ? Function::invalidId() : quint32(v.toInteger()));
        m_doc->setModified();
        broadcast("project", "project.state", projectInfo());
        return QJsonObject{ { "startupFunction", v.isNull() ? QJsonValue() : QJsonValue(qint64(v.toInteger())) } };
    }
    if (method == "project.autostart.set")
    {
        const QJsonValue v = params.value("name");
        if (v.isNull())
        {
            QFile::remove(autostartPath());
            QFile::remove(autostartNameFile());
            return QJsonObject{ { "autostart", QJsonValue() } };
        }
        const QString name = v.toString();
        if (!nameOk(name) || !QFile::exists(pathFor(name)))
            return fail("notfound", "Projekt nicht gefunden");
        QFile::remove(autostartPath());
        if (!QFile::copy(pathFor(name), autostartPath()))
            return fail("failed", "Start-Projekt konnte nicht gesetzt werden");
        QFile f(autostartNameFile());
        if (f.open(QIODevice::WriteOnly))
            f.write(name.toUtf8());
        return QJsonObject{ { "autostart", name } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

/*********************************************************************
 * Ein- und Ausgänge (Phase 6): Universes, Ausgänge (USB-DMX, Art-Net, sACN …), Eingänge
 *********************************************************************/

QJsonValue LdcApi::dispatchIo(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    InputOutputMap *io = m_doc->inputOutputMap();
    const int count = int(io->universesCount());
    auto uniFrom = [&](int &out) -> bool {
        out = int(params.value("universe").toInteger(0)) - 1;
        if (out < 0 || out >= count) { fail("invalid", "\"universe\" gibt es nicht"); return false; }
        return true;
    };

    // LightDeck Console: kurzer Ausgangs-Status je Universe für alle Rollen (Warnung „Ausgang zu den Lampen fehlt“ in der App)
    if (method == "io.status")
    {
        InputOutputMap *io = m_doc->inputOutputMap();
        QJsonArray list;
        for (quint32 u = 0; u < io->universesCount(); u++)
        {
            Universe *uni = io->universe(u);
            QJsonArray names, held;
            for (int i = 0; uni && i < uni->outputPatchesCount(); i++)
            {
                const OutputPatch *op = uni->outputPatch(i);
                if (op != nullptr && op->isPatched())
                    names.append(op->outputName());
                // pausiert / eigener Blackout (nicht der allgemeine) – für den Hinweis im Zustands-Rahmen
                if (op != nullptr && (op->paused() || (op->blackout() && !io->blackout())))
                    held.append(QJsonObject{ { "index", i }, { "plugin", op->pluginName() }, { "name", op->outputName() },
                                             { "paused", op->paused() }, { "blackout", op->blackout() && !io->blackout() } });
            }
            list.append(QJsonObject{ { "universe", qint64(u + 1) }, { "outputs", names.size() }, { "names", names }, { "held", held } });
        }
        return list;
    }
    if (method == "io.get")
    {
        QJsonArray unis;
        const QStringList names = io->universeNames();
        for (int u = 0; u < count; u++)
        {
            Universe *uni = io->universe(quint32(u));
            QJsonArray outs;
            // alle Ausgänge mit ihrer Stelle in QLC+ („index“), auch wenn das Plugin fehlt (ldcapi_outputs.cpp)
            for (int i = 0; uni && i < uni->outputPatchesCount(); i++)
                if (const OutputPatch *op = uni->outputPatch(i))
                    outs.append(outputJson(op, i));
            QJsonValue in;
            const InputPatch *ip = uni ? uni->inputPatch() : nullptr;
            if (ip != nullptr && ip->isPatched())
            {
                // Eingangsprofil (z. B. „Behringer BCF2000“): Namen der Tasten/Regler für „Lernen“
                QJsonObject chNames;
                const QString prof = ip->profileName();
                if (QLCInputProfile *pr = io->profile(prof))
                {
                    const QMap<quint32, QLCInputChannel *> chs = pr->channels();
                    for (auto it = chs.constBegin(); it != chs.constEnd(); ++it)
                        chNames.insert(QString::number(it.key() + 1), it.value()->name());
                }
                in = QJsonObject{ { "plugin", ip->pluginName() }, { "line", qint64(ip->input()) }, { "name", ip->inputName() },
                                  { "profile", prof == KInputNone ? QString() : prof }, { "channels", chNames } };
            }
            unis.append(QJsonObject{ { "universe", u + 1 }, { "name", names.value(u) }, { "outputs", outs }, { "input", in },
                                     { "passthrough", uni ? uni->passthrough() : false }, { "feedback", feedbackJson(quint32(u)) },
                                     { "feedbackCandidates", feedbackCandidates(quint32(u)) }, { "pool", u == poolUniverse() } });
        }
        QJsonArray plugins;
        QStringList all = io->outputPluginNames();
        for (const QString &p : io->inputPluginNames())
            if (!all.contains(p))
                all.append(p);
        for (const QString &p : all)
        {
            QJsonArray outs, ins;
            int i = 0;
            for (const QString &l : io->pluginOutputs(p))
                outs.append(QJsonObject{ { "line", i++ }, { "name", l } });
            i = 0;
            for (const QString &l : io->pluginInputs(p))
                ins.append(QJsonObject{ { "line", i++ }, { "name", l } });
            plugins.append(QJsonObject{ { "name", p }, { "outputs", outs }, { "inputs", ins } });
        }
        return QJsonObject{ { "universes", unis }, { "plugins", plugins }, { "profiles", QJsonArray::fromStringList(io->profileNames()) } };
    }
    if (method == "io.output.set" || method == "io.input.set")
    {
        int u = 0;
        if (!uniFrom(u))
            return QJsonValue();
        const bool output = method == "io.output.set";
        const QJsonValue pv = params.value("plugin");
        const int index = qBound(0, int(params.value("index").toInt(0)), 15);
        bool ok;
        if (pv.isNull() || pv.toString().isEmpty())
            ok = output ? io->setOutputPatch(quint32(u), KOutputNone, "", "", QLCIOPlugin::invalidLine(), false, index)
                        : io->setInputPatch(quint32(u), KInputNone, "", "", QLCIOPlugin::invalidLine());
        else
        {
            const QString plugin = pv.toString();
            const QStringList lines = output ? io->pluginOutputs(plugin) : io->pluginInputs(plugin);
            const int line = int(params.value("line").toInteger(-1));
            if (!(output ? io->outputPluginNames() : io->inputPluginNames()).contains(plugin))
                return fail("notfound", "Plugin nicht gefunden");
            if (line < 0 || line >= lines.size())
                return fail("invalid", "\"line\" gibt es bei diesem Plugin nicht");
            if (output && outputTaken(quint32(u), plugin, quint32(line), index))
                return fail("conflict", "Diesen Ausgang hat das Universe schon (für mehrere Ziele im Netz: Broadcast-Adresse verwenden)");
            ok = output ? io->setOutputPatch(quint32(u), plugin, "", "", quint32(line), false, index)
                        : io->setInputPatch(quint32(u), plugin, "", "", quint32(line));
        }
        if (!ok)
            return fail("failed", "Konnte nicht gesetzt werden");
        if (!output)
        {
            // Rückmeldung: mit "feedback": "auto" passend zum neuen Eingang; ohne Eingang auch keine Rückmeldung mehr
            const OutputPatch *fb = io->feedbackPatch(quint32(u));
            const InputPatch *ip = io->inputPatch(quint32(u));
            const bool noInput = ip == nullptr || !ip->isPatched();
            if (fb != nullptr && fb->isPatched() && (noInput || params.value("feedback").toString() == "auto"))
                io->setOutputPatch(quint32(u), KOutputNone, "", "", QLCIOPlugin::invalidLine(), true);
            if (!noInput && params.value("feedback").toString() == "auto")
                applyAutoFeedback(quint32(u));
        }
        io->saveDefaults();
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        return dispatchIo("io.get", QJsonObject(), ec, em);
    }
    if (method == "io.input.profile.set")
    {
        int u = 0;
        if (!uniFrom(u))
            return QJsonValue();
        const QString prof = params.value("profile").toString();
        if (!prof.isEmpty() && !io->profileNames().contains(prof))
            return fail("notfound", "Eingangsprofil nicht gefunden");
        InputPatch *ip = io->inputPatch(quint32(u));
        if (ip == nullptr || !ip->isPatched())
            return fail("invalid", "Erst einen Eingang für dieses Universe wählen");
        if (!io->setInputProfile(quint32(u), prof.isEmpty() ? KInputNone : prof))
            return fail("failed", "Profil konnte nicht gesetzt werden");
        io->saveDefaults();
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        return dispatchIo("io.get", QJsonObject(), ec, em);
    }
    if (method == "io.dmxusb.get" || method == "io.dmxusb.set" || method == "io.dmxusb.rescan")
    {
        // USB-DMX-Adapter (Plugin „DMX USB“): Art und Senderate – wie der Einstellungsdialog des Plugins in QLC+
        static const QStringList typeNames{ "Pro RX/TX", "Open TX", "Open RX", "Pro Mk2", "Ultra Pro", "DMX4ALL", "Vince TX", "Eurolite",
                                            "usbdmx.com (alt)" };
        QLCIOPlugin *plugin = m_doc->ioPluginCache()->plugin(QStringLiteral("DMX USB"));
        auto listJson = [&]() {
            QJsonArray list;
            QVariantList ws;
            if (plugin)
                QMetaObject::invokeMethod(plugin, "ldcWidgets", Qt::DirectConnection, Q_RETURN_ARG(QVariantList, ws));
            for (const QVariant &v : ws)
            {
                QJsonObject o = QJsonObject::fromVariantMap(v.toMap());
                o.insert("typeName", typeNames.value(o.value("type").toInt()));
                list.append(o);
            }
            QJsonArray types;
            for (int i = 0; i < typeNames.size(); i++)
                types.append(QJsonObject{ { "type", i }, { "name", typeNames.at(i) } });
            return QJsonObject{ { "available", plugin != nullptr }, { "adapters", list }, { "types", types } };
        };
        if (method == "io.dmxusb.get")
            return listJson();
        if (plugin == nullptr)
            return fail("notfound", "Das Plugin „DMX USB“ ist nicht vorhanden");
        const bool rescan = method == "io.dmxusb.rescan";
        const QString serial = params.value("serial").toString();
        const int type = params.value("type").toInt(-1), freq = params.value("frequency").toInt(30);
        if (!rescan && (serial.isEmpty() || type < 0 || type >= typeNames.size() || freq < 1 || freq > 60))
            return fail("invalid", "\"serial\", \"type\" (0–8) und \"frequency\" (1–60 Hz) angeben");
        // Ausgänge dieses Plugins trennen (das Plugin legt seine Adapter beim Neu-Einlesen neu an), danach wieder verbinden
        // alle Ausgänge dieses Plugins, auch zweite/dritte je Universe; von hinten trennen, damit die Stellen gültig bleiben
        struct Patched { int universe; int index; quint32 line; };
        QList<Patched> patched;
        for (int u = 0; u < int(io->universesCount()); u++)
        {
            Universe *uni = io->universe(quint32(u));
            for (int i = uni ? uni->outputPatchesCount() - 1 : -1; i >= 0; i--)
            {
                const OutputPatch *op = uni->outputPatch(i);
                if (op && op->isPatched() && op->pluginName() == plugin->name())
                {
                    patched.prepend({ u, i, op->output() });
                    io->setOutputPatch(quint32(u), KOutputNone, "", "", QLCIOPlugin::invalidLine(), false, i);
                }
            }
        }
        bool ok = false;
        if (rescan)
            QMetaObject::invokeMethod(plugin, "ldcRescan", Qt::DirectConnection, Q_RETURN_ARG(bool, ok));
        else
            QMetaObject::invokeMethod(plugin, "ldcConfigure", Qt::DirectConnection, Q_RETURN_ARG(bool, ok),
                                      Q_ARG(QString, serial), Q_ARG(int, type), Q_ARG(int, freq));
        int restored = 0;
        const QStringList lines = io->pluginOutputs(plugin->name());
        // wieder anhängen (setOutputPatch mit einer belegten Stelle würde den dort nachgerückten Ausgang ersetzen);
        // die Reihenfolge der Ausgänge spielt für die Ausgabe keine Rolle
        for (const Patched &p : patched)
            if (int(p.line) < lines.size() && io->setOutputPatch(quint32(p.universe), plugin->name(), "", "", p.line, false,
                                                                  io->outputPatchesCount(quint32(p.universe))))
                restored++;
        io->saveDefaults();
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        if (!ok)
            return fail("notfound", "Adapter nicht gefunden – angeschlossen? (Seriennummer " + serial + ")");
        QJsonObject out = listJson();
        out.insert("reconnected", restored);
        return out;
    }
    if (method == "io.universe.passthrough.set")
    {
        // Durchleitung: was am Eingang ankommt, geht unverändert zum Ausgang (z. B. ein zweites Pult davor)
        int u = 0;
        if (!uniFrom(u))
            return QJsonValue();
        if (!params.value("on").isBool())
            return fail("invalid", "\"on\" (true/false) fehlt");
        io->setUniversePassthrough(u, params.value("on").toBool());
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        return dispatchIo("io.get", QJsonObject(), ec, em);
    }
    if (method == "input.simulate")
    {
        // Eingang auslösen wie von einem Gerät (zum Ausprobieren einer Zuordnung und für Tests)
        const int u = params.value("universe").toInt(0), ch = params.value("channel").toInt(0), v = params.value("value").toInt(-1);
        if (u < 0 || ch < 1 || ch > 512 || v < 0 || v > 255)   // Universe 0 = Numpad (Kanal = Tastencode)
            return fail("invalid", "\"universe\" ab 0 (0 = Numpad), \"channel\" 1–512 und \"value\" 0–255 angeben");
        handleInput(u, ch, v, QStringLiteral("test"));
        return QJsonObject{ { "universe", u }, { "channel", ch }, { "value", v } };
    }
    if (method == "io.output.params.set")
    {
        // Einstellungen eines Netzwerk-Ausgangs (wie im Dialog von QLC+): Art-Net bzw. sACN (E1.31) je Universe
        int u = 0;
        if (!uniFrom(u))
            return QJsonValue();
        const int index = qBound(0, int(params.value("index").toInt(0)), 15);
        OutputPatch *op = io->outputPatch(quint32(u), index);
        if (op == nullptr || op->plugin() == nullptr)
            return fail("notfound", "Dieses Universe hat an dieser Stelle keinen Ausgang");
        const QString plugin = op->pluginName();
        static const QRegularExpression ipRx("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$");
        auto ipOk = [](const QString &ip) {
            const QRegularExpressionMatch m = ipRx.match(ip);
            if (!m.hasMatch())
                return false;
            for (int i = 1; i <= 4; i++)
                if (m.captured(i).toInt() > 255)
                    return false;
            return true;
        };
        const QJsonObject in = params.value("params").toObject();
        QList<QPair<QString, QVariant>> apply;
        for (auto it = in.constBegin(); it != in.constEnd(); ++it)
        {
            const QString k = it.key();
            const QJsonValue v = it.value();
            if (plugin == "ArtNet")
            {
                if (k == "outputIP" && ipOk(v.toString())) apply << qMakePair(k, QVariant(v.toString()));
                else if (k == "outputUni" && v.isDouble() && v.toInt() >= 0 && v.toInt() <= 32767) apply << qMakePair(k, QVariant(v.toInt()));
                else if (k == "transmitMode" && (v.toString() == "Full" || v.toString() == "Partial")) apply << qMakePair(k, QVariant(v.toString()));
                else return fail("invalid", QStringLiteral("Art-Net: ungültig %1 (outputIP, outputUni 0–32767, transmitMode Full/Partial)").arg(k));
            }
            else if (plugin == "E1.31")
            {
                if (k == "multicast" && v.isBool()) apply << qMakePair(k, QVariant(v.toBool() ? 1 : 0));
                else if (k == "ucastIP" && ipOk(v.toString())) apply << qMakePair(k, QVariant(v.toString()));
                else if (k == "ucastPort" && v.isDouble() && v.toInt() > 0 && v.toInt() <= 65535) apply << qMakePair(k, QVariant(v.toInt()));
                else if (k == "universe" && v.isDouble() && v.toInt() >= 1 && v.toInt() <= 63999) apply << qMakePair(k, QVariant(v.toInt()));
                else if (k == "priority" && v.isDouble() && v.toInt() >= 0 && v.toInt() <= 200) apply << qMakePair(k, QVariant(v.toInt()));
                else if (k == "transmitMode" && (v.toString() == "Full" || v.toString() == "Partial")) apply << qMakePair(k, QVariant(v.toString()));
                else return fail("invalid", QStringLiteral("sACN: ungültig %1 (multicast, ucastIP, ucastPort, universe 1–63999, priority 0–200, transmitMode)").arg(k));
            }
            else
                return fail("invalid", "Dieser Ausgang hat keine einstellbaren Netzwerk-Parameter");
        }
        {
            // nicht gleichzeitig mit dem Senden im Universe-Thread (siehe Universe::outputPatchMutex)
            Universe *uni = io->universe(quint32(u));
            QMutexLocker outLock(uni ? &uni->outputPatchMutex() : nullptr);
            for (const auto &pv : apply)
                op->setPluginParameter(pv.first, pv.second);
        }
        io->saveDefaults();
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        return dispatchIo("io.get", QJsonObject(), ec, em);
    }
    if (method == "io.universe.add")
    {
        if (!io->addUniverse())
            return fail("failed", "Universe konnte nicht angelegt werden");
        io->startUniverses();
        const int u = int(io->universesCount()) - 1;
        const QString name = params.value("name").toString().simplified();
        if (!name.isEmpty())
            io->setUniverseName(u, name.left(60));
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        return QJsonObject{ { "universe", u + 1 }, { "name", io->universeNames().value(u) } };
    }
    if (method == "io.universe.remove")
    {
        // nur das letzte Universe (QLC+ erlaubt keine Lücken) und nur, wenn keine Lampe darauf hängt
        int u = 0;
        if (!uniFrom(u))
            return QJsonValue();
        if (io->universesCount() < 2)
            return fail("invalid", "Das einzige Universe kann nicht entfernt werden");
        if (u != int(io->universesCount()) - 1)
            return fail("invalid", "Nur das letzte Universe kann entfernt werden");
        for (const Fixture *fx : m_doc->fixtures())
            if (int(fx->universe()) == u)
                return fail("invalid", QStringLiteral("Auf diesem Universe hängt noch „%1“").arg(fx->name()));
        const bool wasPool = u == poolUniverse();
        if (!io->removeUniverse(u))
            return fail("failed", "Universe konnte nicht entfernt werden");
        if (wasPool)
            LdcProjectData::forDoc(m_doc)->setValue("pool", QJsonValue());   // LightDeck Console: Kennung des Vorrats mit entfernen
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        return dispatchIo("io.get", QJsonObject(), ec, em);
    }
    if (method == "io.universe.rename")
    {
        int u = 0;
        if (!uniFrom(u))
            return QJsonValue();
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        io->setUniverseName(u, name.left(60));
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        return QJsonObject{ { "universe", u + 1 }, { "name", io->universeNames().value(u) } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

QJsonObject LdcApi::fixtureJson(const Fixture *fx) const
{
    const QLCFixtureDef *def = fx->fixtureDef();
    const QLCFixtureMode *mode = fx->fixtureMode();
    return QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() },
                        { "manufacturer", def ? def->manufacturer() : QString() },
                        { "model", def ? def->model() : QString() },
                        { "mode", mode ? mode->name() : QString() },
                        { "type", fx->typeString() },
                        { "universe", qint64(fx->universe()) + 1 },
                        { "address", qint64(fx->address()) + 1 },
                        { "channels", qint64(fx->channels()) },
                        { "rev", qint64(m_fxRev.value(fx->id())) },
                        { "replaced", m_replaceUndo.contains(fx->id()) },   // LightDeck Console: „Ersetzen“ rückgängig möglich
                        { "pool", int(fx->universe()) == poolUniverse() } };   // LightDeck Console: liegt im Vorrat (ldcapi_pool.cpp)
}

void LdcApi::slotFixtureChanged(quint32 id)
{
    ++m_fxRev[id];
    if (m_fxChangedPending.contains(id))
        return;
    m_fxChangedPending.insert(id);
    QTimer::singleShot(0, this, [this, id]()
    {
        m_fxChangedPending.remove(id);
        broadcast("fixtures", "fixture.changed", QJsonObject{ { "id", qint64(id) }, { "rev", qint64(m_fxRev.value(id)) } });
    });
}

QJsonArray LdcApi::addressConflicts(quint32 universe, quint32 address, quint32 channels, quint32 ignoreFixture) const
{
    QJsonArray out;
    for (const Fixture *fx : m_doc->fixtures())
    {
        if (fx->id() == ignoreFixture || fx->universe() != universe)
            continue;
        const quint32 a = fx->address(), b = fx->address() + qMax<quint32>(1, fx->channels());
        if (address < b && a < address + qMax<quint32>(1, channels))
            out.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "address", qint64(a) + 1 },
                                    { "channels", qint64(fx->channels()) } });
    }
    return out;
}

/*********************************************************************
 * Einrichten: Geräte (Patch) über den FixtureManager der QLC+-Oberfläche
 *********************************************************************/

QJsonValue LdcApi::dispatchPatch(Client &client, const QString &method, const QJsonObject &params,
                                 QString &errCode, QString &errMsg)
{
    Q_UNUSED(client)
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();

    if (method == "library.search")
    {
        // Suche über Hersteller und Modell (alle Wörter müssen vorkommen)
        const QStringList words = params.value("q").toString().toLower().split(' ', Qt::SkipEmptyParts);
        const int limit = qBound(1, int(params.value("limit").toInt(100)), 500);
        const QMap<QString, QMap<QString, bool>> all = cache->fixtureCache();
        const bool userOnly = params.value("user").toBool(false);   // LightDeck Console: nur eigene Gerätetypen (Benutzerbibliothek)
        const bool builtinOnly = params.value("user").isBool() && !userOnly;   // LightDeck Console: "user": false = nur mitgelieferte
        // LightDeck Console: "smarthome": true = nur Smart-Home-Gerätetypen, false = keine (DMX); fehlt = alle (ldcsmarthometypes.cpp)
        const QJsonValue smartFilter = params.value("smarthome");
        QJsonArray items;
        int total = 0;
        for (auto m = all.constBegin(); m != all.constEnd(); ++m)
            for (auto mo = m.value().constBegin(); mo != m.value().constEnd(); ++mo)
            {
                if ((userOnly && !mo.value()) || (builtinOnly && mo.value()))
                    continue;
                const QString text = (m.key() + " " + mo.key()).toLower();
                bool hit = true;
                for (const QString &w : words)
                    hit = hit && text.contains(w);
                if (!hit)
                    continue;
                // nur eigene und eingebaute prüfen (Standard-Geräte der Bibliothek sind nie Smart Home und bleiben ungeladen)
                const bool smart = (mo.value() || m.key() == QLatin1String("LightDeck") || m.key() == QLatin1String("Philips Hue"))
                                   && LdcSmartHomeTypes::isSmartHome(cache->fixtureDef(m.key(), mo.key()));
                if (smartFilter.isBool() && smartFilter.toBool() != smart)
                    continue;
                total++;
                if (items.size() < limit)
                {
                    QJsonObject it{ { "manufacturer", m.key() }, { "model", mo.key() }, { "user", mo.value() } };
                    if (smart)
                        it.insert("smarthome", true);
                    items.append(it);
                }
            }
        return QJsonObject{ { "total", total }, { "items", items } };
    }
    if (method == "library.modes")
    {
        QLCFixtureDef *def = cache->fixtureDef(params.value("manufacturer").toString(), params.value("model").toString());
        if (def == nullptr)
            return fail("notfound", "Gerätedefinition nicht gefunden");
        QJsonArray modes;
        for (QLCFixtureMode *mode : def->modes())
            modes.append(QJsonObject{ { "name", mode->name() }, { "channels", qint64(mode->channels().count()) } });
        return QJsonObject{ { "manufacturer", def->manufacturer() }, { "model", def->model() },
                            { "type", def->typeToString(def->type()) }, { "modes", modes } };
    }

    if (method == "fixture.add")
    {
        QString manufacturer = params.value("manufacturer").toString(), model = params.value("model").toString();
        const QString modeName = params.value("mode").toString();
        const QString name = params.value("name").toString().simplified();
        const int quantity = qBound(1, int(params.value("quantity").toInt(1)), 64);
        const int gap = qBound(0, int(params.value("gap").toInt(0)), 511);
        const qint64 uni = params.value("universe").toInteger(1) - 1;
        const qint64 addr = params.value("address").toInteger(-1) - 1;
        int channels = 0;
        if (model == "Generic Dimmer")
            channels = qBound(1, int(params.value("channels").toInt(1)), 512);
        else
        {
            QLCFixtureDef *def = cache->fixtureDef(manufacturer, model);
            QLCFixtureMode *mode = def ? def->mode(modeName) : nullptr;
            if (mode == nullptr)
                return fail("notfound", "Gerätedefinition oder Modus nicht gefunden");
            channels = mode->channels().count();
            // beim ersten Zugriff lädt QLC+ die Datei nach und übernimmt deren Herstellernamen (FixturesMap.xml „Eurolite“,
            // Datei „EuroLite“) – danach findet der FixtureManager die Definition nur noch unter dem Namen aus der Datei
            manufacturer = def->manufacturer();
            model = def->model();
        }
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (uni < 0 || uni >= qint64(m_doc->inputOutputMap()->universesCount()))
            return fail("invalid", "\"universe\" gibt es nicht");
        if (addr < 0 || addr + channels > 512)
            return fail("invalid", "\"address\" 1–512 (das Gerät muss ins Universe passen)");
        // Konflikte für alle neuen Geräte prüfen (gleiche Rechnung wie der FixtureManager, ohne Universe-Wechsel)
        QJsonArray conflicts;
        for (int i = 0; i < quantity; i++)
        {
            const qint64 a = addr + qint64(i) * (channels + gap);
            if (a + channels > 512)
                return fail("invalid", "So viele Geräte passen nicht ins Universe");
            for (const QJsonValue &c : addressConflicts(quint32(uni), quint32(a), quint32(channels), Fixture::invalidId()))
                conflicts.append(c);
        }
        if (!conflicts.isEmpty() && !params.value("force").toBool())
        {
            errCode = "conflict";
            errMsg = "Adressen überschneiden sich mit vorhandenen Geräten";
            return QJsonObject{ { "conflicts", conflicts } };
        }
        TardisGroup undoStep;
        QVariantMap res;
        emit requestAppAction("fixture.add", QVariantMap{ { "manufacturer", manufacturer }, { "model", model }, { "mode", modeName },
                                                          { "name", name }, { "universe", int(uni) }, { "address", int(addr) },
                                                          { "channels", channels }, { "quantity", quantity }, { "gap", gap } }, res);
        if (res.contains("error"))
            return fail("failed", res.value("error").toString());
        const QVariantList ids = res.value("ids").toList();
        // ein einzelnes Gerät bekommt genau den gewünschten Namen (der FixtureManager hängt sonst „[ID]“ an)
        bool nameFree = true;
        for (const Fixture *other : m_doc->fixtures())
            nameFree = nameFree && other->name() != name;
        if (ids.size() == 1 && nameFree)
        {
            QVariantMap r2;
            emit requestAppAction("fixture.rename", QVariantMap{ { "id", ids.first() }, { "name", name } }, r2);
        }
        QJsonArray added;
        for (const QVariant &id : ids)
            if (const Fixture *fx = m_doc->fixture(id.toUInt()))
                added.append(fixtureJson(fx));
        return QJsonObject{ { "fixtures", added } };
    }

    // --- Gerätegruppen
    if (method.startsWith("group."))
    {
        auto groupJson = [](const FixtureGroup *g) {
            QJsonArray fx, grid;
            for (quint32 id : g->fixtureList())
                fx.append(qint64(id));
            // Raster für RGB-Muster: wo welcher Kopf liegt
            const QMap<QLCPoint, GroupHead> heads = g->headsMap();
            for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
                grid.append(QJsonArray{ it.key().x(), it.key().y(), qint64(it.value().fxi), it.value().head });
            return QJsonObject{ { "id", qint64(g->id()) }, { "name", g->name() }, { "fixtures", fx },
                                { "columns", g->size().width() }, { "rows", g->size().height() }, { "grid", grid } };
        };
        auto readFixtures = [&](QVariantList &out) -> bool {
            for (const QJsonValue &v : params.value("fixtures").toArray())
            {
                if (m_doc->fixture(quint32(v.toInteger(-1))) == nullptr)
                {
                    fail("invalid", QString("Gerät %1 gibt es nicht").arg(v.toInteger(-1)));
                    return false;
                }
                out.append(quint32(v.toInteger()));
            }
            return true;
        };
        auto nameTaken = [&](const QString &name, quint32 except) {
            for (const FixtureGroup *g : m_doc->fixtureGroups())
                if (g->id() != except && g->name() == name)
                    return true;
            return m_doc->inputOutputMap()->universeNames().contains(name);
        };
        if (method == "group.list")
        {
            QJsonArray list;
            for (const FixtureGroup *g : m_doc->fixtureGroups())
                list.append(groupJson(g));
            return list;
        }
        if (method == "group.create")
        {
            const QString name = params.value("name").toString().simplified();
            QVariantList fixtures;
            if (name.isEmpty())
                return fail("invalid", "\"name\" fehlt");
            if (nameTaken(name, FixtureGroup::invalidId()))
                return fail("invalid", "Name schon vergeben");
            if (!readFixtures(fixtures))
                return QJsonValue();
            if (fixtures.isEmpty())
                return fail("invalid", "\"fixtures\" fehlt (mindestens ein Gerät)");
            TardisGroup undoStep;
            QVariantMap res;
            emit requestAppAction("group.create", QVariantMap{ { "name", name }, { "fixtures", fixtures } }, res);
            if (res.contains("error"))
                return fail("failed", res.value("error").toString());
            return groupJson(m_doc->fixtureGroup(res.value("id").toUInt()));
        }
        FixtureGroup *g = m_doc->fixtureGroup(quint32(params.value("id").toInteger(-1)));
        if (g == nullptr)
            return fail("notfound", "Gruppe nicht gefunden");
        if (method == "group.update")
        {
            TardisGroup undoStep;
            if (params.contains("name"))
            {
                const QString name = params.value("name").toString().simplified();
                if (name.isEmpty() || nameTaken(name, g->id()))
                    return fail("invalid", "Name leer oder schon vergeben");
                if (name != g->name())
                {
                    QVariantMap res;
                    emit requestAppAction("group.rename", QVariantMap{ { "id", g->id() }, { "name", name } }, res);
                }
            }
            if (params.contains("fixtures"))
            {
                QVariantList fixtures;
                if (!readFixtures(fixtures))
                    return QJsonValue();
                QVariantMap res;
                emit requestAppAction("group.setFixtures", QVariantMap{ { "id", g->id() }, { "fixtures", fixtures } }, res);
                if (res.contains("error"))
                    return fail("failed", res.value("error").toString());
            }
            broadcast("fixtures", "group.list", QJsonValue::Null);
            return groupJson(g);
        }
        if (method == "group.colors")
        {
            // Vorschau: aktuelle Farbe jedes Kopfes im Raster – aus der Ausgabe von QLC+ (vor dem Master), RGB oder CMY,
            // mit Dimmer des Kopfes bzw. der Lampe
            const QList<Universe *> unis = m_doc->inputOutputMap()->universes();
            QJsonArray cells;
            const QMap<QLCPoint, GroupHead> heads = g->headsMap();
            for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
            {
                const Fixture *fx = m_doc->fixture(it.value().fxi);
                if (fx == nullptr || fx->universe() >= quint32(unis.size()))
                    continue;
                const QByteArray pre = unis.at(int(fx->universe()))->preGMValues();
                auto val = [&](quint32 ch) -> int {
                    const quint32 a = fx->address() + ch;
                    return ch != QLCChannel::invalid() && a < quint32(pre.size()) ? uchar(pre.at(int(a))) : -1;
                };
                const int h = it.value().head;
                double r = 255, gg = 255, b = 255;
                const QVector<quint32> rgb = fx->rgbChannels(h), cmy = fx->cmyChannels(h);
                if (rgb.size() == 3) { r = qMax(0, val(rgb[0])); gg = qMax(0, val(rgb[1])); b = qMax(0, val(rgb[2])); }
                else if (cmy.size() == 3) { r = 255 - qMax(0, val(cmy[0])); gg = 255 - qMax(0, val(cmy[1])); b = 255 - qMax(0, val(cmy[2])); }
                quint32 dimCh = fx->channelNumber(QLCChannel::Intensity, QLCChannel::MSB, h);
                if (dimCh == QLCChannel::invalid())
                    dimCh = fx->masterIntensityChannel();
                const int dim = val(dimCh);
                if (dim >= 0) { r = r * dim / 255.0; gg = gg * dim / 255.0; b = b * dim / 255.0; }
                else if (rgb.size() != 3 && cmy.size() != 3) { r = gg = b = 0; }
                cells.append(QJsonArray{ it.key().x(), it.key().y(), qint64(it.value().fxi), h,
                                         QColor(int(r), int(gg), int(b)).name() });
            }
            return QJsonObject{ { "id", qint64(g->id()) }, { "columns", g->size().width() }, { "rows", g->size().height() }, { "cells", cells } };
        }
        if (method == "group.layout" && params.contains("cells"))
        {
            // Raster von Hand: "cells": [[x, y, Lampe, Kopf], …] – jede Zelle höchstens einmal, nur Köpfe dieser Gruppe
            const int cols = params.value("columns").toInt(0), rows = params.value("rows").toInt(0);
            if (cols < 1 || rows < 1 || cols > 1024 || rows > 1024 || qint64(cols) * rows > 65536)
                return fail("invalid", "\"columns\"/\"rows\" 1–1024 angeben");
            QSet<quint32> members;
            for (quint32 id : g->fixtureList())
                members.insert(id);
            QMap<QLCPoint, GroupHead> cells;
            QSet<QPair<quint32, int>> used;
            for (const QJsonValue &cv : params.value("cells").toArray())
            {
                const QJsonArray c = cv.toArray();
                const int x = c.at(0).toInt(-1), y = c.at(1).toInt(-1), h = c.at(3).toInt(-1);
                const quint32 fid = quint32(c.at(2).toInteger(-1));
                const Fixture *fx = m_doc->fixture(fid);
                // Zellen außerhalb des Rasters sind erlaubt („noch nicht eingeordnet“ – so bleiben die Lampen in der Gruppe)
                if (c.size() != 4 || x < 0 || y < 0 || x >= 1024 || y >= 1024 || !members.contains(fid) || fx == nullptr
                    || h < 0 || h >= qMax(1, fx->heads()) || cells.contains(QLCPoint(x, y)) || used.contains({ fid, h }))
                    return fail("invalid", "Ungültige Zelle im Raster");
                cells.insert(QLCPoint(x, y), GroupHead(fid, h));
                used.insert({ fid, h });
            }
            for (const QLCPoint &pt : g->headsMap().keys())
                g->resignHead(pt);
            g->setSize(QSize(cols, rows));
            for (auto it = cells.constBegin(); it != cells.constEnd(); ++it)
                g->assignHead(it.key(), it.value());
            m_doc->setModified();
            broadcast("fixtures", "group.list", QJsonValue::Null);
            return groupJson(g);
        }
        if (method == "group.layout")
        {
            // Köpfe neu als Raster anordnen: nach Universe/Adresse, zeilenweise; "snake" = jede zweite Zeile rückwärts
            const int cols = params.value("columns").toInt(0);
            const bool snake = params.value("snake").toBool(false);
            QList<const Fixture *> fxs;
            for (quint32 id : g->fixtureList())
                if (const Fixture *fx = m_doc->fixture(id))
                    fxs.append(fx);
            std::sort(fxs.begin(), fxs.end(), [](const Fixture *a, const Fixture *b) {
                return a->universe() != b->universe() ? a->universe() < b->universe() : a->address() < b->address();
            });
            QList<GroupHead> heads;
            for (const Fixture *fx : fxs)
                for (int h = 0; h < qMax(1, fx->heads()); h++)
                    heads.append(GroupHead(fx->id(), h));
            if (cols < 1 || cols > 1024)
                return fail("invalid", "\"columns\" 1–1024 angeben");
            const int rows = (heads.size() + cols - 1) / cols;
            for (const QLCPoint &pt : g->headsMap().keys())
                g->resignHead(pt);
            g->setSize(QSize(cols, qMax(1, rows)));
            for (int i = 0; i < heads.size(); i++)
            {
                const int y = i / cols;
                int x = i % cols;
                if (snake && (y % 2) == 1)
                    x = cols - 1 - x;
                g->assignHead(QLCPoint(x, y), heads.at(i));
            }
            m_doc->setModified();
            broadcast("fixtures", "group.list", QJsonValue::Null);
            return groupJson(g);
        }
        if (method == "group.delete")
        {
            const quint32 gid = g->id();
            QVariantMap res;
            emit requestAppAction("group.delete", QVariantMap{ { "id", gid } }, res);
            if (m_doc->fixtureGroup(gid) != nullptr)
                return fail("failed", "Gruppe konnte nicht gelöscht werden");
            return QJsonObject{ { "id", qint64(gid) }, { "deleted", true } };
        }
        return fail("unknown", "Unbekannte Methode: " + method);
    }

    // --- Kanal-Eigenschaften einer Lampe (wie „Kanäle“ in den Geräte-Eigenschaften von QLC+):
    //     Überblenden ja/nein, Vorrang HTP/LTP, Kennlinie (Modifier, z. B. für LED-Dimmer)
    if (method == "fixture.channels.get" || method == "fixture.channels.set")
    {
        Fixture *fx = m_doc->fixture(quint32(params.value("id").toInteger(-1)));
        if (fx == nullptr)
            return fail("notfound", "Gerät nicht gefunden");
        if (method == "fixture.channels.set")
        {
            QList<int> htp = fx->forcedHTPChannels(), ltp = fx->forcedLTPChannels();
            bool prec = false;
            QList<QPair<int, ChannelModifier *>> mods;
            QList<QPair<int, bool>> fades;
            for (const QJsonValue &cv : params.value("channels").toArray())
            {
                const QJsonObject c = cv.toObject();
                const int i = c.value("index").toInt(-1);
                const QLCChannel *ch = (i >= 0 && quint32(i) < fx->channels()) ? fx->channel(quint32(i)) : nullptr;
                if (ch == nullptr)
                    return fail("invalid", QString("Kanal %1 gibt es nicht").arg(i));
                if (c.contains("canFade"))
                    fades.append({ i, c.value("canFade").toBool(true) });
                if (c.contains("precedence"))
                {
                    const QString p = c.value("precedence").toString();
                    const bool intensity = ch->group() == QLCChannel::Intensity;
                    htp.removeAll(i); ltp.removeAll(i);
                    if (p == "htp" && !intensity) htp.append(i);
                    else if (p == "ltp" && intensity) ltp.append(i);
                    else if (p != "auto" && p != "htp" && p != "ltp")
                        return fail("invalid", "\"precedence\": auto, htp oder ltp");
                    prec = true;
                }
                if (c.contains("modifier"))
                {
                    const QString name = c.value("modifier").toString();
                    ChannelModifier *mod = name.isEmpty() ? nullptr : m_doc->modifiersCache()->modifier(name);
                    if (!name.isEmpty() && mod == nullptr)
                        return fail("notfound", "Kennlinie „" + name + "“ nicht gefunden");
                    mods.append({ i, mod });
                }
            }
            if (!fades.isEmpty())
            {
                // der MasterTimer liest diese Liste beim Überblenden – nur mit gesperrten Universes ändern
                m_doc->inputOutputMap()->claimUniverses();
                for (const auto &f : fades)
                    fx->setChannelCanFade(f.first, f.second);
                m_doc->inputOutputMap()->releaseUniverses(false);
            }
            if (prec)
                m_doc->updateFixtureChannelCapabilities(fx->id(), htp, ltp);
            if (!mods.isEmpty())
            {
                QList<Universe *> unis = m_doc->inputOutputMap()->claimUniverses();
                for (const auto &m : mods)
                {
                    fx->setChannelModifier(quint32(m.first), m.second);
                    if (fx->universe() < quint32(unis.count()))
                        unis.at(int(fx->universe()))->setChannelModifier(fx->address() + quint32(m.first), m.second);
                }
                m_doc->inputOutputMap()->releaseUniverses(true);
            }
            m_doc->setModified();
            broadcast("fixtures", "fixture.changed", QJsonObject{ { "id", qint64(fx->id()) } });
        }
        QJsonArray chans;
        const QList<int> htp = fx->forcedHTPChannels(), ltp = fx->forcedLTPChannels(), noFade = fx->excludeFadeChannels();
        for (quint32 i = 0; i < fx->channels(); i++)
        {
            const QLCChannel *ch = fx->channel(i);
            ChannelModifier *mod = fx->channelModifier(i);
            const bool intensity = ch && ch->group() == QLCChannel::Intensity;
            chans.append(QJsonObject{ { "index", int(i) }, { "name", ch ? ch->name() : QString() }, { "intensity", intensity },
                                      { "canFade", !noFade.contains(int(i)) },
                                      { "precedence", htp.contains(int(i)) ? "htp" : ltp.contains(int(i)) ? "ltp" : "auto" },
                                      { "defaultPrecedence", intensity ? "htp" : "ltp" },
                                      { "modifier", mod ? mod->name() : QString() } });
        }
        return QJsonObject{ { "id", qint64(fx->id()) }, { "channels", chans },
                            { "modifiers", QJsonArray::fromStringList(m_doc->modifiersCache()->templateNames()) } };
    }

    const quint32 id = quint32(params.value("id").toInteger(-1));
    Fixture *fx = m_doc->fixture(id);
    if (fx == nullptr)
        return fail("notfound", "Gerät nicht gefunden");
    if (params.contains("rev") && quint32(params.value("rev").toInteger(-1)) != m_fxRev.value(id))
        return fail("conflict", QString("Inzwischen geändert (Revision %1), bitte neu laden").arg(m_fxRev.value(id)));

    if (method == "fixture.update")
    {
        TardisGroup undoStep;
        // LightDeck Console: Ziel „Vorrat“ – Adresse vergibt der Vorrat selbst (lückenlos, ldcapi_pool.cpp)
        const int pool = poolUniverse();
        const bool wasPool = pool >= 0 && int(fx->universe()) == pool;
        if (pool >= 0 && !params.contains("mode") && params.contains("universe") && params.value("universe").toInteger(0) - 1 == pool)
        {
            if (!wasPool)
            {
                dispatchPool("fixture.pool", QJsonObject{ { "ids", QJsonArray{ qint64(id) } } }, errCode, errMsg);
                if (!errCode.isEmpty())
                    return QJsonValue();
            }
            return fixtureJson(fx);
        }
        // Ziel prüfen: Universe (1-basiert), Adresse (1-basiert) und Modus zusammen, dann erst ändern
        int modeIndex = -1;
        quint32 channels = fx->channels();
        if (params.contains("mode"))
        {
            const QString mode = params.value("mode").toString();
            const QList<QLCFixtureMode *> modes = fx->fixtureDef() ? fx->fixtureDef()->modes() : QList<QLCFixtureMode *>();
            for (int i = 0; i < modes.count(); i++)
                if (modes.at(i)->name() == mode)
                    modeIndex = i;
            if (modeIndex < 0)
                return fail("invalid", "\"mode\" gibt es für dieses Gerät nicht");
            if (modes.at(modeIndex) == fx->fixtureMode())
                modeIndex = -1;
            else
                channels = quint32(modes.at(modeIndex)->channels().count());
        }
        quint32 universe = fx->universe();
        if (params.contains("universe"))
        {
            const qint64 u = params.value("universe").toInteger(0) - 1;
            if (u < 0 || u >= m_doc->inputOutputMap()->universesCount())
                return fail("invalid", "\"universe\" gibt es nicht");
            universe = quint32(u);
        }
        qint64 addr = fx->address();
        if (params.contains("address"))
            addr = params.value("address").toInteger(-1) - 1;
        const bool relocate = params.contains("address") || universe != fx->universe() || modeIndex >= 0;
        if (relocate)
        {
            if (addr < 0 || addr + channels > 512)
                return fail("invalid", "\"address\" 1–512 (das Gerät muss ins Universe passen)");
            const QJsonArray conflicts = addressConflicts(universe, quint32(addr), channels, fx->id());
            if (!conflicts.isEmpty() && !params.value("force").toBool())
            {
                errCode = "conflict";
                errMsg = "Adressen überschneiden sich mit vorhandenen Geräten";
                return QJsonObject{ { "conflicts", conflicts } };
            }
        }
        if (universe != fx->universe() || modeIndex >= 0)
            m_levels->releaseFixture(id); // Fader dieser Lampe verwerfen (Kanäle/Adressen ändern sich)
        if (universe != fx->universe())
        {
            QVariantMap res;
            emit requestAppAction("fixture.setUniverse", QVariantMap{ { "id", id }, { "universe", universe } }, res);
            if (res.contains("error"))
                return fail("failed", res.value("error").toString());
        }
        if (relocate && quint32(addr) != fx->address())
        {
            QVariantMap res;
            emit requestAppAction("fixture.move", QVariantMap{ { "id", id }, { "address", quint32(addr) } }, res);
            if (res.contains("error"))
                return fail("failed", res.value("error").toString());
        }
        if (modeIndex >= 0)
        {
            QVariantMap res;
            emit requestAppAction("fixture.setMode", QVariantMap{ { "id", id }, { "index", modeIndex } }, res);
            if (res.contains("error"))
                return fail("failed", res.value("error").toString());
            // Szenenwerte für Kanäle, die es im neuen Modus nicht mehr gibt, entfernen
            for (Function *f : m_doc->functionsByType(Function::SceneType))
            {
                Scene *scene = qobject_cast<Scene *>(f);
                for (const SceneValue &v : scene->values())
                    if (v.fxi == id && v.channel >= channels)
                        scene->unsetValue(id, v.channel);
            }
        }
        if (params.contains("name"))
        {
            const QString name = params.value("name").toString().simplified();
            if (name.isEmpty())
                return fail("invalid", "\"name\" ist leer");
            if (name != fx->name())
            {
                QVariantMap res;
                emit requestAppAction("fixture.rename", QVariantMap{ { "id", id }, { "name", name } }, res);
                if (res.contains("error"))
                    return fail("invalid", res.value("error").toString());
            }
        }
        if (wasPool && int(fx->universe()) != pool)
            packPool();   // LightDeck Console: Lücke im Vorrat schließen
        m_doc->setModified();
        return fixtureJson(fx);
    }
    if (method == "fixture.identify")
    {
        // Lampe finden: Helligkeits-/Farbkanäle ein paar Mal blinken lassen, Pan/Tilt u. a. bleiben, wie sie sind.
        // LightDeck Console: damit das Blinken auch zu sehen ist, wenn eine Szene Strobe oder ein Makro/Programm laufen lässt,
        // für die Dauer Shutter offen und Makro-/Effektkanäle auf „keine Funktion“ (wird am Ende wieder freigegeben).
        static const QRegularExpression noneRx(QStringLiteral("^\\s*(no\\s*function|nothing|none|off|kein|keine|aus|ohne|no\\s*(macro|effect|program|strobe))\\b"),
                                               QRegularExpression::CaseInsensitiveOption);
        static const QRegularExpression openRx(QStringLiteral("\\bopen\\b|\\boffen\\b|\\b(no|kein|ohne|without)\\s*(strob|effect|flash)"), QRegularExpression::CaseInsensitiveOption);
        static const QRegularExpression closeRx(QStringLiteral("clos|blackout|\\bzu\\b|no output"), QRegularExpression::CaseInsensitiveOption);
        bool hasRgb = false;
        for (quint32 ch = 0; ch < fx->channels(); ch++)
            if (const QLCChannel *c = fx->channel(ch))
                hasRgb = hasRgb || (c->group() == QLCChannel::Intensity && c->colour() != QLCChannel::NoColour);
        auto capValue = [](const QLCCapability *cap) { return uchar((cap->min() + cap->max()) / 2); };
        QList<SceneValue> on, off;
        auto both = [&](quint32 ch, uchar v) { on.append(SceneValue(id, ch, v)); off.append(SceneValue(id, ch, v)); };
        for (quint32 ch = 0; ch < fx->channels(); ch++)
        {
            const QLCChannel *c = fx->channel(ch);
            if (c == nullptr)
                continue;
            const QList<QLCCapability *> caps = c->capabilities();
            if (c->group() == QLCChannel::Intensity)
            {
                on.append(SceneValue(id, ch, 255));
                off.append(SceneValue(id, ch, 0));
            }
            else if (c->group() == QLCChannel::Shutter)
            {
                if (c->preset() == QLCChannel::ShutterIrisMinToMax || c->preset() == QLCChannel::ShutterIrisMaxToMin)
                    continue;
                // offen: Preset ShutterOpen, sonst ein Bereich „open“/„kein Strobe“, sonst 0 (wenn dort nicht „zu“ steht)
                const QLCCapability *open = nullptr;
                for (const QLCCapability *cap : caps)
                    if (cap->preset() == QLCCapability::ShutterOpen) { open = cap; break; }
                for (const QLCCapability *cap : caps)
                    if (open == nullptr && cap->preset() != QLCCapability::ShutterClose && openRx.match(cap->name()).hasMatch()) open = cap;
                if (open != nullptr)
                    both(ch, capValue(open));
                else
                {
                    const QLCCapability *zero = c->searchCapability(0);
                    if (zero == nullptr || (zero->preset() != QLCCapability::ShutterClose && !closeRx.match(zero->name()).hasMatch()))
                        both(ch, 0);
                }
            }
            else if (c->group() == QLCChannel::Effect || c->group() == QLCChannel::Maintenance
                     || (c->group() == QLCChannel::Colour && hasRgb))
            {
                // Makros/Programme/Farbmakros: „keine Funktion“ (bei Wartung nur, wenn es so einen Bereich gibt – nie Reset o. Ä.)
                const QLCCapability *none = nullptr;
                for (const QLCCapability *cap : caps)
                    if (noneRx.match(cap->name()).hasMatch()) { none = cap; break; }
                if (none != nullptr)
                    both(ch, uchar(none->min()));
                else if (c->group() != QLCChannel::Maintenance)
                    both(ch, 0);
            }
        }
        bool lights = false;
        for (const SceneValue &v : std::as_const(on))
            lights = lights || v.value == 255;
        if (!lights)
            return fail("invalid", "Diese Lampe hat keine Helligkeits- oder Farbkanäle");
        const QString key = QStringLiteral("identify-%1").arg(id);
        const int blinks = int(qBound(qint64(1), params.value("blinks").toInteger(4), qint64(20)));
        auto step = QSharedPointer<int>::create(0);
        // LightDeck Console: erneut gedrückt – laufendes Blinken derselben Lampe beenden (sonst schaltet es dazwischen und gibt zu früh frei)
        for (QTimer *old : findChildren<QTimer *>(key, Qt::FindDirectChildrenOnly))
        {
            old->stop();
            old->deleteLater();
        }
        auto timer = new QTimer(this);
        timer->setObjectName(key);
        timer->setInterval(350);
        connect(timer, &QTimer::timeout, this, [this, timer, step, key, on, off, blinks]()
        {
            const int n = (*step)++;
            if (n >= blinks * 2)
            {
                m_levels->setOverride(key, {});
                broadcast("engine", "engine.override", QJsonObject{ { "key", key }, { "active", false } });
                timer->deleteLater();
                return;
            }
            m_levels->setOverride(key, n % 2 == 0 ? on : off);
        });
        m_levels->setOverride(key, on);
        *step = 1;
        timer->start();
        broadcast("engine", "engine.override", QJsonObject{ { "key", key }, { "active", true } });
        return QJsonObject{ { "id", qint64(id) }, { "blinks", blinks } };
    }
    if (method == "fixture.remove")
    {
        TardisGroup undoStep;
        const bool wasPool = int(fx->universe()) == poolUniverse();
        QVariantMap res;
        emit requestAppAction("fixture.delete", QVariantMap{ { "ids", QVariantList{ id } } }, res);
        if (m_doc->fixture(id) != nullptr)
            return fail("failed", "Gerät konnte nicht gelöscht werden");
        if (wasPool)
            packPool();   // LightDeck Console: Lücke im Vorrat schließen
        return QJsonObject{ { "id", qint64(id) }, { "deleted", true } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

QJsonObject LdcApi::sceneJson(const Function *f) const
{
    const Scene *scene = qobject_cast<const Scene *>(f);
    QJsonArray values;
    for (const SceneValue &v : scene->values())
        values.append(QJsonObject{ { "fixture", qint64(v.fxi) }, { "channel", qint64(v.channel) }, { "value", int(v.value) } });
    QJsonArray fixtures;
    for (quint32 id : scene->fixtures())
        fixtures.append(qint64(id));
    QJsonArray groups;   // LightDeck Console: Gruppen, die der Szene hinzugefügt wurden (für die Gruppen-Karten im Editor)
    for (quint32 id : scene->fixtureGroups())
        groups.append(qint64(id));
    return QJsonObject{ { "id", qint64(f->id()) }, { "name", f->name() }, { "rev", qint64(m_rev.value(f->id())) },
                        { "fadeIn", qint64(f->fadeInSpeed()) }, { "fadeOut", qint64(f->fadeOutSpeed()) },
                        { "fixtures", fixtures }, { "groups", groups }, { "values", values } };
}

bool LdcApi::checkRev(const QJsonObject &params, quint32 id, QString &errCode, QString &errMsg) const
{
    if (!params.contains("rev"))
        return true;
    if (quint32(params.value("rev").toInteger(-1)) == m_rev.value(id))
        return true;
    errCode = "conflict";
    errMsg = QString("Inzwischen geändert (Revision %1), bitte neu laden").arg(m_rev.value(id));
    return false;
}

/*********************************************************************
 * Einrichten: Szenen und Funktionen ändern (Konzept 4.1: Manager-Wege, Tardis, Revisionen)
 *********************************************************************/

QJsonValue LdcApi::dispatchEdit(Client &client, const QString &method, const QJsonObject &params,
                                QString &errCode, QString &errMsg)
{
    Q_UNUSED(client)
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    Tardis *tardis = Tardis::instance();

    // Werte [{fixture, channel, value}] prüfen; value null = Kanal aus der Szene entfernen
    auto readValues = [&](const QJsonArray &arr, QList<QPair<SceneValue, bool>> &out) -> bool {
        for (const QJsonValue &v : arr)
        {
            const QJsonObject o = v.toObject();
            const quint32 fx = quint32(o.value("fixture").toInteger(-1));
            const qint64 ch = o.value("channel").toInteger(-1);
            Fixture *fixture = m_doc->fixture(fx);
            if (fixture == nullptr || ch < 0 || ch >= qint64(fixture->channels()))
            {
                fail("invalid", QString("Ungültiger Kanal: Gerät %1, Kanal %2").arg(qint64(fx)).arg(ch));
                return false;
            }
            const bool unset = o.value("value").isNull();
            const int val = o.value("value").toInt(-1);
            if (!unset && (val < 0 || val > 255))
            {
                fail("invalid", "\"value\" 0–255 oder null");
                return false;
            }
            out.append({ SceneValue(fx, quint32(ch), uchar(qMax(0, val))), unset });
        }
        return true;
    };
    auto applyValues = [&](Scene *scene, const QList<QPair<SceneValue, bool>> &vals) {
        QSet<quint32> unsetFixtures;   // LightDeck Console: Lampen, bei denen Werte entfernt wurden
        for (const auto &p : vals)
        {
            const SceneValue &scv = p.first;
            QVariant oldVal;
            if (scene->checkValue(scv))
                oldVal.setValue(SceneValue(scv.fxi, scv.channel, scene->value(scv.fxi, scv.channel)));
            if (p.second)
            {
                unsetFixtures.insert(scv.fxi);
                if (oldVal.isNull())
                    continue;
                if (tardis)
                    tardis->enqueueAction(Tardis::SceneUnsetChannelValue, scene->id(), oldVal, QVariant());
                // LightDeck Console: läuft die Szene, den Kanal in der Ausgabe erst auf 0 setzen – sonst bleibt der alte Wert
                // stehen, bis die Szene stoppt (unsetValue ändert nur die gespeicherten Werte)
                if (scene->isRunning())
                    scene->setValue(SceneValue(scv.fxi, scv.channel, 0), false, false);
                scene->unsetValue(scv.fxi, scv.channel);
            }
            else
            {
                if (!scene->fixtures().contains(scv.fxi))
                {
                    if (tardis)
                        tardis->enqueueAction(Tardis::SceneAddFixture, scene->id(), scv.fxi, scv.fxi);
                    scene->addFixture(scv.fxi);
                }
                if (tardis)
                    tardis->enqueueAction(Tardis::SceneSetChannelValue, scene->id(), oldVal, QVariant::fromValue(scv));
                // LightDeck Console: ersetzen statt „höchster gewinnt“ – sonst bleibt bei einer laufenden Szene ein höherer alter
                // Wert stehen (Farben mischen sich beim Bearbeiten, z. B. Verlauf neu anwenden → am Ende Pink); wie Tardis in QLC+
                scene->setValue(scv, false, false);
            }
        }
        // LightDeck Console: hat eine Lampe keine Werte mehr, gehört sie nicht mehr zur Szene (QLC+ 5 führt eine eigene
        // Lampen-Liste – sonst blieb sie im Editor stehen und „✕ aus der Szene nehmen“ wirkte nicht)
        for (quint32 fid : unsetFixtures)
        {
            bool left = false;
            for (const SceneValue &v : scene->values())
                if (v.fxi == fid) { left = true; break; }
            if (left || !scene->fixtures().contains(fid))
                continue;
            if (tardis)
                tardis->enqueueAction(Tardis::SceneRemoveFixture, scene->id(), fid, fid);
            scene->removeFixture(fid);
        }
        m_doc->setModified();
    };

    if (method == "scene.get")
    {
        Function *f = m_doc->function(quint32(params.value("id").toInteger(-1)));
        if (f == nullptr || f->type() != Function::SceneType)
            return fail("notfound", "Szene nicht gefunden");
        return sceneJson(f);
    }
    if (method == "scene.create")
    {
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QList<QPair<SceneValue, bool>> vals;
        if (!readValues(params.value("values").toArray(), vals))
            return QJsonValue();
        // „Stimmung speichern“: aktuelle Werte (vor Master/Blackout) der genannten bzw. aller leuchtenden Lampen
        if (params.contains("capture"))
        {
            const QJsonArray want = params.value("capture").toObject().value("fixtures").toArray();
            QSet<quint32> only;
            for (const QJsonValue &v : want)
                only.insert(quint32(v.toInteger()));
            const QList<Universe *> unis = m_doc->inputOutputMap()->universes();
            for (Fixture *fx : m_doc->fixtures())
            {
                if (!only.isEmpty() && !only.contains(fx->id()))
                    continue;
                if (fx->universe() >= quint32(unis.size()))
                    continue;
                const QByteArray pre = unis.at(int(fx->universe()))->preGMValues();
                QList<QPair<SceneValue, bool>> fxVals;
                bool lit = false;
                for (quint32 ch = 0; ch < fx->channels(); ch++)
                {
                    const quint32 addr = fx->address() + ch;
                    const uchar v = addr < quint32(pre.size()) ? uchar(pre.at(int(addr))) : 0;
                    lit = lit || v > 0;
                    fxVals.append({ SceneValue(fx->id(), ch, v), false });
                }
                if (lit || !only.isEmpty())
                    vals.append(fxVals);
            }
            if (vals.isEmpty())
                return fail("invalid", "Gerade leuchtet keine Lampe – nichts aufzunehmen");
        }
        TardisGroup undoStep;
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::SceneType) } }, res);
        if (res.contains("error"))
            return fail("failed", res.value("error").toString());
        Scene *scene = qobject_cast<Scene *>(m_doc->function(res.value("id").toUInt()));
        if (scene == nullptr)
            return fail("failed", "Szene nicht angelegt");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", scene->id() }, { "name", name } }, r2);
        applyValues(scene, vals);
        return sceneJson(scene);
    }
    if (method == "scene.values.set")
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        Scene *scene = qobject_cast<Scene *>(m_doc->function(id));
        if (scene == nullptr)
            return fail("notfound", "Szene nicht gefunden");
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
        QList<QPair<SceneValue, bool>> vals;
        if (!readValues(params.value("values").toArray(), vals))
            return QJsonValue();
        // LightDeck Console: optional "groups" – Gruppenliste der Szene ersetzen (Reihenfolge wie angegeben)
        QList<quint32> newGroups;
        const bool setGroups = params.contains("groups");
        if (setGroups)
        {
            for (const QJsonValue &v : params.value("groups").toArray())
            {
                const quint32 gid = quint32(v.toInteger(-1));
                if (m_doc->fixtureGroup(gid) == nullptr)
                    return fail("invalid", QString("Gruppe %1 gibt es nicht").arg(v.toInteger(-1)));
                if (!newGroups.contains(gid))
                    newGroups.append(gid);
            }
        }
        TardisGroup undoStep;
        applyValues(scene, vals);
        if (setGroups)
        {
            for (quint32 gid : scene->fixtureGroups())
                if (!newGroups.contains(gid))
                {
                    if (tardis) tardis->enqueueAction(Tardis::SceneRemoveFixtureGroup, scene->id(), gid, gid);
                    scene->removeFixtureGroup(gid);
                }
            for (quint32 gid : newGroups)
                if (!scene->fixtureGroups().contains(gid))
                {
                    if (tardis) tardis->enqueueAction(Tardis::SceneAddFixtureGroup, scene->id(), gid, gid);
                    scene->addFixtureGroup(gid);
                }
            m_doc->setModified();
        }
        return sceneJson(scene);
    }
    if (method == "scene.capture")
    {
        // aktuellen Stand (vor Master/Blackout) der Lampen der Szene (bzw. der genannten) in die Szene übernehmen
        const quint32 id = quint32(params.value("id").toInteger(-1));
        Scene *scene = qobject_cast<Scene *>(m_doc->function(id));
        if (scene == nullptr)
            return fail("notfound", "Szene nicht gefunden");
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
        QList<quint32> fixtures;
        for (const QJsonValue &v : params.value("fixtures").toArray())
            fixtures.append(quint32(v.toInteger()));
        if (fixtures.isEmpty())
            fixtures = scene->fixtures();
        if (fixtures.isEmpty())
            return fail("invalid", "Die Szene hat noch keine Lampen – \"fixtures\" angeben");
        const QList<Universe *> unis = m_doc->inputOutputMap()->universes();
        QList<QPair<SceneValue, bool>> vals;
        for (quint32 fid : fixtures)
        {
            Fixture *fx = m_doc->fixture(fid);
            if (fx == nullptr || fx->universe() >= quint32(unis.size()))
                continue;
            const QByteArray pre = unis.at(int(fx->universe()))->preGMValues();
            for (quint32 ch = 0; ch < fx->channels(); ch++)
            {
                const quint32 addr = fx->address() + ch;
                vals.append({ SceneValue(fid, ch, addr < quint32(pre.size()) ? uchar(pre.at(int(addr))) : 0), false });
            }
        }
        TardisGroup undoStep;
        applyValues(scene, vals);
        return sceneJson(scene);
    }
    if (method == "function.duplicate")
    {
        // Kopie unter neuem Namen (Standard: „<Name> (Kopie)“, bei Bedarf mit Nummer)
        Function *f = m_doc->function(quint32(params.value("id").toInteger(-1)));
        if (f == nullptr)
            return fail("notfound", "Funktion nicht gefunden");
        QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
        {
            name = f->name() + " (Kopie)";
            for (int n = 2; m_doc->functionByName(name) != nullptr; n++)
                name = QStringLiteral("%1 (Kopie %2)").arg(f->name()).arg(n);
        }
        else if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        TardisGroup undoStep;
        QVariantMap res;
        emit requestAppAction("function.clone", QVariantMap{ { "id", f->id() }, { "name", name } }, res);
        if (res.contains("error"))
            return fail("failed", res.value("error").toString());
        const Function *copy = m_doc->function(res.value("id").toUInt());
        return QJsonObject{ { "id", qint64(copy->id()) }, { "name", copy->name() }, { "type", copy->typeString() } };
    }
    if (method == "function.rename")
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        Function *f = m_doc->function(id);
        if (f == nullptr)
            return fail("notfound", "Funktion nicht gefunden");
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        const Function *other = m_doc->functionByName(name);
        if (other != nullptr && other != f)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.rename", QVariantMap{ { "id", id }, { "name", name } }, res);
        if (res.contains("error"))
            return fail("failed", res.value("error").toString());
        slotFunctionChanged(id);   // LightDeck Console: andere Geräte (Listen, Kacheln) erfahren den neuen Namen
        slotFunctionListChanged();
        return functionJson(f);
    }
    if (method == "function.path.set")
    {
        // Ordner einer Funktion ("" = kein Ordner, Unterordner mit "/")
        const quint32 id = quint32(params.value("id").toInteger(-1));
        Function *f = m_doc->function(id);
        if (f == nullptr)
            return fail("notfound", "Funktion nicht gefunden");
        QStringList parts;
        for (const QString &p : params.value("path").toString().split('/'))
            if (!p.simplified().isEmpty())
                parts << p.simplified();
        const QString path = parts.join('/');
        if (parts.size() > 4 || path.size() > 120)
            return fail("invalid", "Ordnername zu lang (höchstens 4 Ebenen, 120 Zeichen)");
        QVariantMap res;
        emit requestAppAction("function.path", QVariantMap{ { "id", id }, { "path", path } }, res);
        if (res.contains("error"))
            return fail("failed", res.value("error").toString());
        broadcast("functions", "function.list", QJsonValue::Null);
        return functionJson(f);
    }
    if (method == "function.delete")
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        if (m_doc->function(id) == nullptr)
            return fail("notfound", "Funktion nicht gefunden");
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
        QVariantList ids{ id };
        // LightDeck Console: eine Sequenz nimmt ihre versteckte Szene mit den Schrittwerten mit (sonst bleibt sie als „… (Werte)“ übrig),
        // sofern keine andere Sequenz dieselbe Szene nutzt
        if (const Sequence *seq = qobject_cast<const Sequence *>(m_doc->function(id)))
        {
            const quint32 bound = seq->boundSceneID();
            bool shared = false;
            for (Function *f : m_doc->functions())
                if (const Sequence *o = qobject_cast<const Sequence *>(f))
                    shared |= o->id() != id && o->boundSceneID() == bound;
            if (!shared && m_doc->function(bound) != nullptr)
                ids.append(bound);
        }
        QVariantMap res;
        emit requestAppAction("function.delete", QVariantMap{ { "ids", ids } }, res);
        if (m_doc->function(id) != nullptr)
            return fail("failed", "Funktion konnte nicht gelöscht werden");
        return QJsonObject{ { "id", qint64(id) }, { "deleted", true } };
    }
    // --- Zeiten einer Funktion (Einblenden, Ausblenden, Dauer) in Millisekunden; null = unendlich
    if (method == "function.speed.set")
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        Function *f = m_doc->function(id);
        if (f == nullptr)
            return fail("notfound", "Funktion nicht gefunden");
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
        auto ms = [&](const QString &k, uint &out) -> bool {
            const QJsonValue v = params.value(k);
            if (v.isNull()) { out = Function::infiniteSpeed(); return true; }
            if (!v.isDouble() || v.toDouble() < 0 || v.toDouble() > 24 * 3600 * 1000.0) { fail("invalid", QString("\"%1\" in ms (0 bis 24 h) oder null").arg(k)); return false; }
            out = uint(v.toDouble());
            return true;
        };
        TardisGroup undoStep;
        uint v = 0;
        if (params.contains("fadeIn"))
        {
            if (!ms("fadeIn", v)) return QJsonValue();
            if (tardis) tardis->enqueueAction(Tardis::FunctionSetFadeIn, id, f->fadeInSpeed(), v);
            f->setFadeInSpeed(v);
        }
        if (params.contains("fadeOut"))
        {
            if (!ms("fadeOut", v)) return QJsonValue();
            if (tardis) tardis->enqueueAction(Tardis::FunctionSetFadeOut, id, f->fadeOutSpeed(), v);
            f->setFadeOutSpeed(v);
        }
        if (params.contains("duration"))
        {
            if (!ms("duration", v)) return QJsonValue();
            if (tardis) tardis->enqueueAction(Tardis::FunctionSetDuration, id, f->duration(), v);
            f->setDuration(v);
        }
        m_doc->setModified();
        return QJsonObject{ { "id", qint64(id) }, { "fadeIn", qint64(f->fadeInSpeed()) }, { "fadeOut", qint64(f->fadeOutSpeed()) },
                            { "duration", qint64(f->duration()) }, { "rev", qint64(m_rev.value(id)) } };
    }

    // --- Ablauf/Lauflicht (Chaser): anlegen, Schritte ersetzen
    if (method == "sequence.capture")
    {
        // aktuelle Ausgabe für die Lampen der Sequenz lesen (nichts speichern) – für „📷 übernehmen“ im Editor
        Sequence *sq = qobject_cast<Sequence *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
        Scene *sc = sq ? qobject_cast<Scene *>(m_doc->function(sq->boundSceneID())) : nullptr;
        if (sc == nullptr)
            return fail("notfound", "Sequenz nicht gefunden");
        QJsonArray vals;
        for (const SceneValue &sv : sequenceStepValues(sc, QJsonObject{ { "capture", true } }))
            vals.append(QJsonArray{ qint64(sv.fxi), qint64(sv.channel), int(sv.value) });
        return QJsonObject{ { "id", qint64(sq->id()) }, { "values", vals } };
    }
    if (method == "sequence.fixtures.add")
    {
        // weitere Lampen in eine Sequenz aufnehmen (z. B. beim Übernehmen einer Szene): alle Kanäle mit 0, in jedem Schritt.
        // LightDeck Console: Lampen, die schon drin sind, aber nicht mit allen Kanälen (z. B. in QLC+ angelegt, nur Farbe ohne
        // Dimmer), bekommen die fehlenden Kanäle dazu – sonst kann kein Schritt sie hell machen („Schritte erzeugen“)
        Sequence *sq = qobject_cast<Sequence *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
        Scene *sc = sq ? qobject_cast<Scene *>(m_doc->function(sq->boundSceneID())) : nullptr;
        if (sc == nullptr)
            return fail("notfound", "Sequenz nicht gefunden");
        QList<const Fixture *> add;
        QList<SceneValue> missing;
        for (const QJsonValue &v : params.value("fixtures").toArray())
        {
            const Fixture *fx = m_doc->fixture(quint32(v.toInteger(-1)));
            if (fx == nullptr)
                return fail("invalid", "Lampe nicht gefunden");
            if (add.contains(fx))
                continue;
            if (!sc->fixtures().contains(fx->id()))
                add.append(fx);
            for (quint32 c = 0; c < fx->channels(); c++)
                if (!sc->checkValue(SceneValue(fx->id(), c)) && !missing.contains(SceneValue(fx->id(), c)))
                    missing.append(SceneValue(fx->id(), c, 0));
        }
        if (!missing.isEmpty())
        {
            if (sq->isRunning())
                sq->stop(FunctionParent::master());
            for (const Fixture *fx : add)
                sc->addFixture(fx->id());
            for (const SceneValue &v : std::as_const(missing))
                sc->setValue(v);
            for (int i = 0; i < sq->stepsCount(); i++)
            {
                ChaserStep st = *sq->stepAt(i);
                st.values.append(missing);
                std::sort(st.values.begin(), st.values.end());
                sq->replaceStep(st, i);
            }
            m_doc->setModified();
        }
        QJsonObject out = cueJson(sq, true);
        out.insert("rev", qint64(m_rev.value(sq->id())));
        out.insert("added", qint64(add.size()));
        out.insert("channelsAdded", qint64(missing.size()));
        return out;
    }
    if (method == "sequence.create")
    {
        // Sequenz (wie in QLC+): Ablauf mit eigenen Werten je Schritt für feste Lampen; erster Schritt = aktuelle Ausgabe
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantList fixtures;
        for (const QJsonValue &v : params.value("fixtures").toArray())
            if (m_doc->fixture(quint32(v.toInteger(-1))) != nullptr)
                fixtures.append(quint32(v.toInteger()));
        if (!params.contains("fixtures"))
            for (const Fixture *fx : m_doc->fixtures())
                fixtures.append(fx->id());
        if (fixtures.isEmpty())
            return fail("invalid", "Keine Lampen – erst Lampen anlegen oder \"fixtures\" angeben");
        TardisGroup undoStep;
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::SequenceType) }, { "fixtures", fixtures } }, res);
        Sequence *sq = qobject_cast<Sequence *>(m_doc->function(res.value("id").toUInt()));
        Scene *sc = sq ? qobject_cast<Scene *>(m_doc->function(sq->boundSceneID())) : nullptr;
        if (sc == nullptr)
            return fail("failed", "Sequenz konnte nicht angelegt werden");
        for (const QVariant &fv : fixtures)
            if (const Fixture *fx = m_doc->fixture(fv.toUInt()))
                for (quint32 c = 0; c < fx->channels(); c++)
                    sc->setValue(SceneValue(fx->id(), c, 0));
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", sq->id() }, { "name", name } }, r2);
        sc->setName(name + QStringLiteral(" (Werte)"));
        sq->setFadeInMode(Chaser::PerStep);
        sq->setFadeOutMode(Chaser::PerStep);
        sq->setDurationMode(Chaser::PerStep);
        sq->setRunOrder(Function::SingleShot);
        ChaserStep first(sc->id());
        first.values = sequenceStepValues(sc, QJsonObject{ { "capture", true } });
        first.hold = Function::infiniteSpeed();
        first.duration = Function::infiniteSpeed();
        sq->addStep(first);
        m_doc->setModified();
        QJsonObject out = cueJson(sq, true);
        out.insert("rev", qint64(m_rev.value(sq->id())));
        return out;
    }
    if (method == "chaser.create" || method == "chaser.steps.set")
    {
        // Schritte prüfen: [{function, note, fadeIn, hold, fadeOut}], hold null/fehlend = bis „Weiter“
        // Sequenz: statt "function" je Schritt "values" [[Lampe, Kanal, Wert], …] oder "capture": true (aktuelle Ausgabe)
        Sequence *seq = method == "chaser.steps.set" ? qobject_cast<Sequence *>(m_doc->function(quint32(params.value("id").toInteger(-1)))) : nullptr;
        Scene *bound = seq ? qobject_cast<Scene *>(m_doc->function(seq->boundSceneID())) : nullptr;
        if (seq && bound == nullptr)
            return fail("failed", "Die Szene hinter der Sequenz fehlt");
        if (params.value("steps").toArray().size() > 1000)
            return fail("invalid", "Höchstens 1000 Schritte");
        QList<ChaserStep> steps;
        for (const QJsonValue &sv : params.value("steps").toArray())
        {
            const QJsonObject so = sv.toObject();
            const quint32 fid = bound ? bound->id() : quint32(so.value("function").toInteger(-1));
            Function *sf = m_doc->function(fid);
            if (sf == nullptr)
                return fail("invalid", QString("Funktion %1 gibt es nicht").arg(qint64(fid)));
            ChaserStep cs(fid);
            if (bound)
                cs.values = sequenceStepValues(bound, so);
            cs.note = so.value("note").toString().left(500);
            cs.fadeIn = uint(qBound(0.0, so.value("fadeIn").toDouble(0), 3600000.0));
            cs.fadeOut = uint(qBound(0.0, so.value("fadeOut").toDouble(0), 3600000.0));
            const QJsonValue hold = so.value("hold");
            cs.hold = (hold.isNull() || hold.isUndefined()) ? Function::infiniteSpeed() : uint(qBound(0.0, hold.toDouble(), 86400000.0));
            cs.duration = cs.hold == Function::infiniteSpeed() ? Function::infiniteSpeed() : cs.fadeIn + cs.hold;
            steps.append(cs);
        }
        Chaser *ch = nullptr;
        TardisGroup undoStep;
        if (method == "chaser.create")
        {
            const QString name = params.value("name").toString().simplified();
            if (name.isEmpty())
                return fail("invalid", "\"name\" fehlt");
            if (m_doc->functionByName(name) != nullptr)
                return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
            QVariantMap res;
            emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::ChaserType) } }, res);
            ch = qobject_cast<Chaser *>(m_doc->function(res.value("id").toUInt()));
            if (ch == nullptr)
                return fail("failed", "Ablauf konnte nicht angelegt werden");
            QVariantMap r2;
            emit requestAppAction("function.rename", QVariantMap{ { "id", ch->id() }, { "name", name } }, r2);
            // Zeiten je Schritt; nach dem letzten Schritt anhalten (Ablauf), sonst wiederholen
            const bool loop = params.value("loop").toBool(false);
            if (tardis)
            {
                tardis->enqueueAction(Tardis::ChaserSetFadeInMode, ch->id(), int(ch->fadeInMode()), int(Chaser::PerStep));
                tardis->enqueueAction(Tardis::ChaserSetFadeOutMode, ch->id(), int(ch->fadeOutMode()), int(Chaser::PerStep));
                tardis->enqueueAction(Tardis::ChaserSetDurationMode, ch->id(), int(ch->durationMode()), int(Chaser::PerStep));
                tardis->enqueueAction(Tardis::FunctionSetRunOrder, ch->id(), int(ch->runOrder()), int(loop ? Function::Loop : Function::SingleShot));
            }
            ch->setFadeInMode(Chaser::PerStep);
            ch->setFadeOutMode(Chaser::PerStep);
            ch->setDurationMode(Chaser::PerStep);
            ch->setRunOrder(loop ? Function::Loop : Function::SingleShot);
        }
        else
        {
            const quint32 id = quint32(params.value("id").toInteger(-1));
            ch = qobject_cast<Chaser *>(m_doc->function(id));
            if (ch == nullptr || (ch->type() != Function::ChaserType && ch->type() != Function::SequenceType))
                return fail("notfound", "Ablauf (Chaser) nicht gefunden");
            if (!checkRev(params, id, errCode, errMsg))
                return QJsonValue();
        }
        if (steps.contains(ChaserStep(ch->id())))
            return fail("invalid", "Ein Ablauf kann sich nicht selbst als Schritt enthalten");
        // alle Schritte ersetzen: vom letzten an entfernen (Rückgängig stellt die Reihenfolge wieder her), dann anhängen
        for (int i = ch->stepsCount() - 1; i >= 0; i--)
        {
            if (tardis)
                tardis->enqueueAction(Tardis::ChaserRemoveStep, ch->id(), tardis->actionToByteArray(Tardis::ChaserRemoveStep, ch->id(), i), QVariant());
            ch->removeStep(i);
        }
        for (const ChaserStep &cs : steps)
        {
            ch->addStep(cs);
            if (tardis)
                tardis->enqueueAction(Tardis::ChaserAddStep, ch->id(), QVariant(),
                                      tardis->actionToByteArray(Tardis::ChaserAddStep, ch->id(), ch->stepsCount() - 1));
        }
        // LightDeck Console: optional Wiederholen ("loop"/"single"/"pingpong"/"random") und Richtung ("forward"/"backward")
        const QString order = params.value("runOrder").toString();
        const QStringList orderNames = { "loop", "single", "pingpong", "random" };
        if (orderNames.contains(order))
        {
            const Function::RunOrder ro = Function::RunOrder(orderNames.indexOf(order));
            if (tardis && ro != ch->runOrder())
                tardis->enqueueAction(Tardis::FunctionSetRunOrder, ch->id(), int(ch->runOrder()), int(ro));
            ch->setRunOrder(ro);
        }
        const QString dir = params.value("direction").toString();
        if (dir == "forward" || dir == "backward")
        {
            const Function::Direction d = dir == "backward" ? Function::Backward : Function::Forward;
            if (tardis && d != ch->direction())
                tardis->enqueueAction(Tardis::FunctionSetDirection, ch->id(), int(ch->direction()), int(d));
            ch->setDirection(d);
        }
        m_doc->setModified();
        showStepAutoStore(ch->id(), params.value("steps").toArray());   // Show-Schritte: nach Ende weiter (ldcapi_showplay.cpp)
        QJsonObject out = cueJson(ch, true);
        out.insert("rev", qint64(m_rev.value(ch->id())));
        return out;
    }

    if (method == "project.undo" || method == "project.redo")
    {
        if (tardis == nullptr)
            return fail("unavailable", "Rückgängig ist nicht verfügbar");
        if (method == "project.undo" && params.contains("group"))
        {
            // LightDeck Console: genau einen bestimmten Schritt zurücknehmen (z. B. eine Übernahme aus project.merge);
            // hat seitdem jemand anderes etwas geändert, wäre es nicht mehr der letzte Schritt → ablehnen
            const qint64 group = params.value("group").toInteger(-1);
            if (group <= 0 || group > 0xFFFFFFFFLL)
                return fail("invalid", "\"group\" ungültig");
            if (!tardis->undoGroup(quint32(group)))
                return fail("conflict", "Seitdem wurde etwas anderes geändert – dieser Schritt ist nicht mehr der letzte und wird nicht zurückgenommen");
        }
        else if (method == "project.undo")
            tardis->undoAction();
        else
            tardis->redoAction();
        return QJsonObject{ { "ok", true } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

void LdcApi::slotChaserStepChanged(int)
{
    Chaser *ch = qobject_cast<Chaser *>(sender());
    if (ch != nullptr && m_doc->function(ch->id()) == ch)
        broadcast("functions", "cue.state", cueJson(ch, false));
    songStateLater();   // Lieder (ldcapi_songs.cpp)
}

void LdcApi::setFunctionIntensity(Function *f, qreal value)
{
    // wie die Fader der Virtual Console: angewandt im MasterTimer-Thread (LdcLevels::writeDMX)
    m_levels->setFunctionIntensity(f->id(), value);
    m_intensity.insert(f->id(), value);
    broadcast("functions", "function.intensity", QJsonObject{ { "id", qint64(f->id()) }, { "intensity", value } });
}

QJsonObject LdcApi::projectInfo() const
{
    return QJsonObject{ { "loaded", true }, { "modified", m_doc->isModified() },
                        { "workspacePath", m_doc->workspacePath() },
                        { "functions", m_doc->functions().count() }, { "fixtures", m_doc->fixtures().count() },
                        { "universes", qint64(m_doc->inputOutputMap()->universesCount()) },
                        // LightDeck Console: Universe „Vorrat“ (1-basiert, ohne Ausgang, ldcapi_pool.cpp) – null = keins
                        { "pool", poolUniverse() >= 0 ? QJsonValue(poolUniverse() + 1) : QJsonValue() },
                        { "autosaveMinutes", m_autosaveMode == "off" ? 0 : m_autosaveMinutes },
                        // LightDeck Console R2: Autospeichern bei jeder Änderung, letztes Speichern, Projekt mit Namen?
                        { "autosaveMode", m_autosaveMode },
                        { "lastSaved", m_lastSaved.isValid() ? QJsonValue(m_lastSaved.toUTC().toString(Qt::ISODate)) : QJsonValue() },
                        { "lastSaveKind", m_lastSaveKind.isEmpty() ? QJsonValue() : QJsonValue(m_lastSaveKind) },
                        { "named", QFileInfo(const_cast<LdcApi *>(this)->currentProjectPath()).absolutePath() == QDir(projectsDir()).absolutePath() },
                        // Funktion, die beim Laden des Projekts startet (QLC+ „Autostart“), null = keine
                        { "startupFunction", m_doc->startupFunction() == Function::invalidId() ? QJsonValue() : QJsonValue(qint64(m_doc->startupFunction())) },
                        { "lastAutosave", m_lastAutosave.isValid() ? QJsonValue(m_lastAutosave.toUTC().toString(Qt::ISODate)) : QJsonValue() },
                        // Meldungen von QLC+ beim letzten Laden (z. B. „Fixture mode … not found“) – ohne HTML
                        { "loadErrors", QString(m_doc->errorLog()).remove(QRegularExpression("<[^>]+>")).trimmed() },
                        // Begleitdatei mit LightDeck-Daten, die im Projekt fehlen (ldcapi_companion.cpp) – sonst null
                        // nur Kurzform (alle Rollen); Einzelheiten über project.companion.get ab Techniker
                        { "companion", m_companionOffer.value("available").toBool()
                              ? QJsonValue(QJsonObject{ { "available", true }, { "saved", m_companionOffer.value("saved") }, { "reason", m_companionOffer.value("reason") } })
                              : QJsonValue() } };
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
    if (const Function *f = m_doc->function(id))
        if (f->type() == Function::ShowType)
            m_showLast = id;   // aktuelle Show für Tasten ohne Show-ID (ldcapi_showplay.cpp)
    showStateLater(id);
    sendInputFeedback();
    songStateLater();
}

void LdcApi::slotFunctionStopped(quint32 id)
{
    broadcast("functions", "function.state", QJsonObject{ { "id", qint64(id) }, { "running", false } });
    showStoppedByEngine(id);
    sendInputFeedback();
    songStateLater();
}

void LdcApi::slotFunctionListChanged()
{
    broadcast("functions", "function.list", QJsonValue::Null);
}

void LdcApi::slotBlackoutChanged(bool)
{
    broadcast("engine", "engine.state", engineState());
    sendInputFeedback();
}

void LdcApi::slotGrandMasterChanged(uchar)
{
    broadcast("engine", "engine.state", engineState());
    sendInputFeedback();
}

void LdcApi::slotDocModified(bool state)
{
    if (state)
        autosaveChanged();   // Autospeichern „bei jeder Änderung“ (ldcapi_autosave.cpp)
    broadcast("project", "project.state", projectInfo());
}

void LdcApi::continueAutostartProject()
{
    // Start-Projekt (--open ~/.qlcplus/autostart.qxw): unter seinem Projektnamen weiterführen, damit „Speichern“
    // die Projektdatei (mit Versionen) aktualisiert
    if (QFileInfo(currentProjectPath()) != QFileInfo(autostartPath()))
        return;
    QFile nf(autostartNameFile());
    if (!nf.open(QIODevice::ReadOnly))
        return;
    const QString project = QDir(projectsDir()).absoluteFilePath(QString::fromUtf8(nf.readAll()).trimmed() + ".qxw");
    if (!QFile::exists(project))
        return;
    QVariantMap res;
    emit requestAppAction("project.setFileName", QVariantMap{ { "path", project } }, res);
    broadcast("project", "project.state", projectInfo());
}

void LdcApi::slotDocLoaded()
{
    // der Dateiname wird erst nach dem Laden gesetzt, daher verzögert
    QTimer::singleShot(0, this, &LdcApi::continueAutostartProject);

    m_universeLatest.clear();
    for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
        it.value().sent.clear();
    // Begleitdatei prüfen, sobald der Dateiname gesetzt ist (ldcapi_companion.cpp)
    m_companionOffer = QJsonObject{ { "available", false } };
    QTimer::singleShot(0, this, &LdcApi::updateCompanionOffer);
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

void LdcApi::slotUniverseListChanged(quint32 index)
{
    m_universeLatest.remove(index);
    if (index >= m_doc->inputOutputMap()->universesCount())
    {
        m_universeDirty.remove(index);
        for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
            it.value().sent.remove(index);
        return;
    }
    // neues Universe: aktuellen Stand (meist alles 0) an die Clients, auch wenn QLC+ keine Änderung meldet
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

    // Base64: ein ganzes Universe ist kaum größer als ~60 Einzeländerungen – früher umschalten
    const int maxDiff = client.base64 ? 60 : LDC_MAX_DIFF;
    QJsonArray changes;
    if (!full && last.size() == data.size())
    {
        for (int i = 0; i < data.size() && changes.size() <= maxDiff; i++)
            if (data.at(i) != last.at(i))
                changes.append(QJsonArray{ i + 1, int(uchar(data.at(i))) });
        if (changes.isEmpty())
            return;
    }
    const bool whole = full || last.size() != data.size() || changes.size() > maxDiff;
    if (whole && client.base64)
        ev.insert("b64", QString::fromLatin1(data.toBase64()));
    else if (whole)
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

/*********************************************************************
 * Protokoll (LightDeck Console)
 *********************************************************************/

bool LdcApi::canQuit() const
{
    // nur unter Windows, und nicht unter einem Dienst (der würde neu starten); LDC_RESTARTABLE wie bei system.restart
#ifdef Q_OS_WIN
    return !qEnvironmentVariableIsSet("LDC_RESTARTABLE");
#else
    return false;
#endif
}

bool LdcApi::logged(const QString &method) const
{
    // nur Änderungen und Anmeldungen; Lesen, Abos und Status nicht
    static const QStringList readOnly = { ".get", ".list", ".values", ".info", ".whoami", ".capabilities", ".network", ".time",
                                          ".search", ".modes", ".algorithms", ".export", "files.list", "versions.list",
                                          "system.log", "system.clients", "subscribe", "unsubscribe" };
    if (method == "subscribe" || method == "unsubscribe" || method == "auth.logout")
        return false;
    for (const QString &r : readOnly)
        if (method.endsWith(r))
            return false;
    return true;
}

QString LdcApi::logDetail(const QString &method, const QJsonObject &params) const
{
    // Name des betroffenen Objekts, sonst die Parameter ohne Geheimnisse und große Daten
    if (params.contains("id"))
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        QString name;
        if (method.startsWith("fixture."))
        {
            if (Fixture *fx = m_doc->fixture(id))
                name = fx->name();
        }
        else if (method.startsWith("group."))
        {
            if (FixtureGroup *g = m_doc->fixtureGroup(id))
                name = g->name();
        }
        else if (method.startsWith("palette."))
        {
            if (QLCPalette *p = m_doc->palette(id))
                name = p->name();
        }
        else if (Function *f = m_doc->function(id))
            name = f->name();
        if (!name.isEmpty())
        {
            QJsonObject rest = params;
            rest.remove("id"); rest.remove("rev");
            const QString more = rest.isEmpty() ? QString() : QString(" ") + logDetail(QString(), rest);
            return QStringLiteral("„%1“").arg(name) + more;
        }
    }
    QJsonObject p = params;
    for (const QString &k : params.keys())
        if (k.contains("password", Qt::CaseInsensitive) || k.contains("pin", Qt::CaseInsensitive) || k == "xml" || k == "token" || k == "backup")
            p.insert(k, QStringLiteral("…"));
        else if (params.value(k).isArray() && params.value(k).toArray().size() > 8)
            p.insert(k, QStringLiteral("[%1 Einträge]").arg(params.value(k).toArray().size()));
    QString out = QString::fromUtf8(QJsonDocument(p).toJson(QJsonDocument::Compact));
    if (out == "{}")
        out.clear();
    return out.left(200);
}

/*********************************************************************
 * Autospeichern (LightDeck Console, Phase 5)
 *********************************************************************/

void LdcApi::autosaveTick()
{
    autoBackupTick();   // LightDeck Console: automatische Sicherung im selben Minutentakt
    if (!m_doc->isModified())
    {
        m_dirtyTicks = 0;
        return;
    }
    // ein Takt = eine Minute (LDC_AUTOSAVE_TICK_MS verkürzt ihn für Tests)
    if (m_autosaveMode != "minutes" || m_autosaveMinutes <= 0 || ++m_dirtyTicks < m_autosaveMinutes)
        return;
    // nur benannte Projekte im Projektordner (ohne Namen weiß niemand, wohin)
    if (autosaveNow())
        m_dirtyTicks = 0;
}

/*
 * LightDeck Console: aktueller Schritt eines Ablaufs für cue.go/back – ein eben befohlener Sprung gilt schon (QLC+ führt ihn erst im
 * nächsten Takt aus), auch wenn der Ablauf gerade erst gestartet wird (running = läuft oder startet gerade).
 */
int LdcApi::cueStepIndex(Chaser *ch, bool &running)
{
    const bool starting = !ch->isRunning() && !ch->stopped();
    running = ch->isRunning() || starting;
    auto it = m_cueJump.find(ch->id());
    if (!running)
    {
        if (it != m_cueJump.end())
            m_cueJump.erase(it);
        return -1;
    }
    const int now = ch->isRunning() ? ch->currentStepIndex() : -1;
    if (it == m_cueJump.end())
        return qMax(0, now);
    if (now == it->second)
        return it->first;
    m_cueJump.erase(it);
    return qMax(0, now);
}
