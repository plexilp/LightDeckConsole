/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcremote.cpp – Redner-Fernbedienung: Link mit PIN, nur Weiter/Zurück in einem Ablauf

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
#include <QRegularExpression>
#include <QJsonDocument>
#include <QJsonArray>
#include <QSaveFile>
#include <QFileInfo>
#include <QFile>
#include <QDir>
#include <QUrl>
#include <QDebug>

#include "ldcremote.h"
#include "ldcauth.h"
#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "qhttpserver/qhttprequest.h"
#include "qhttpserver/qhttpresponse.h"
#include "chaser.h"
#include "doc.h"

#define LDC_REMOTE_MAX 20               ///< höchstens so viele Fernbedienungen
#define LDC_REMOTE_MAX_SESSIONS 200
#define LDC_REMOTE_SESSION_IDLE_H 12    ///< Sitzung endet nach 12 Stunden ohne Nutzung
#define LDC_REMOTE_IP_PER_MIN 5         ///< Fehlversuche je Minute und IP-Adresse bis zur Sperre
#define LDC_REMOTE_LOCK_MAX_SEC 900
#define LDC_REMOTE_FAIL_TOTAL 30        ///< so viele Fehlversuche (alle Adressen) sperren die Fernbedienung …
#define LDC_REMOTE_FAIL_TOTAL_LOCK 900  ///< … für 15 Minuten
#define LDC_REMOTE_MAX_BODY 4096
#define LDC_REMOTE_BLOCK_TOTAL 100      ///< so viele Fehlversuche ohne richtige PIN sperren bis „Neu erzeugen“
#define LDC_REMOTE_SESSION_MAX_H 24     ///< Sitzung endet spätestens 24 Stunden nach der Anmeldung
#define LDC_REMOTE_MAX_FAILURES 2000    ///< höchstens so viele Einträge im Fehlerspeicher

LdcRemote::LdcRemote(Doc *doc, LdcApi *api, QObject *parent)
    : QObject(parent)
    , m_doc(doc)
    , m_api(api)
    , m_file(defaultFilePath())
{
    load();
}

QString LdcRemote::defaultFilePath()
{
    const QString env = qEnvironmentVariable("LDC_REMOTE_FILE");
    if (!env.isEmpty())
        return env;
    return QDir::homePath() + "/.qlcplus/lightdeck-remotes.json";
}

/*********************************************************************
 * Datei
 *********************************************************************/

void LdcRemote::load()
{
    QFile f(m_file);
    if (!f.exists() || !f.open(QIODevice::ReadOnly))
        return;
    const QJsonArray list = QJsonDocument::fromJson(f.readAll()).object().value("remotes").toArray();
    for (const QJsonValue &v : list)
    {
        const QJsonObject o = v.toObject();
        Remote r;
        r.id = o.value("id").toString();
        r.name = o.value("name").toString().left(60);
        r.chaser = quint32(o.value("chaser").toInteger(-1));
        r.project = o.value("project").toString();
        r.chaserName = o.value("chaserName").toString();
        r.failTotal = o.value("failTotal").toInt(0);
        r.blocked = o.value("blocked").toBool();
        r.tokenHash = o.value("tokenHash").toString();
        r.pinHash = o.value("pinHash").toString();
        r.created = QDateTime::fromString(o.value("created").toString(), Qt::ISODate);
        r.expires = QDateTime::fromString(o.value("expires").toString(), Qt::ISODate);
        r.lastUsed = QDateTime::fromString(o.value("lastUsed").toString(), Qt::ISODate);
        if (!r.id.isEmpty() && r.tokenHash.size() == 64 && !r.pinHash.isEmpty() && m_remotes.size() < LDC_REMOTE_MAX)
            m_remotes.append(r);
    }
}

bool LdcRemote::save() const
{
    QJsonArray list;
    for (const Remote &r : m_remotes)
        list.append(QJsonObject{ { "id", r.id }, { "name", r.name }, { "chaser", qint64(r.chaser) }, { "project", r.project },
                                 { "chaserName", r.chaserName }, { "failTotal", r.failTotal }, { "blocked", r.blocked },
                                 { "tokenHash", r.tokenHash }, { "pinHash", r.pinHash },
                                 { "created", r.created.toString(Qt::ISODate) },
                                 { "expires", r.expires.isValid() ? r.expires.toString(Qt::ISODate) : QString() },
                                 { "lastUsed", r.lastUsed.isValid() ? r.lastUsed.toString(Qt::ISODate) : QString() } });
    QDir().mkpath(QFileInfo(m_file).absolutePath());
    QSaveFile f(m_file);
    if (!f.open(QIODevice::WriteOnly))
    {
        qWarning() << "LightDeck: Datei der Fernbedienungen nicht schreibbar:" << m_file;
        return false;
    }
    f.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    f.write(QJsonDocument(QJsonObject{ { "version", 1 }, { "remotes", list } }).toJson(QJsonDocument::Indented));
    return f.commit();
}

/*********************************************************************
 * Hilfen
 *********************************************************************/

QString LdcRemote::newToken()
{
    QByteArray raw(32, 0);
    for (int i = 0; i < raw.size(); i++)
        raw[i] = char(QRandomGenerator::system()->bounded(256));
    return QString::fromLatin1(raw.toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals));
}

QString LdcRemote::newPin(int digits)
{
    QString pin;
    for (int i = 0; i < digits; i++)
        pin += QChar('0' + QRandomGenerator::system()->bounded(10));
    return pin;
}

QString LdcRemote::hashToken(const QString &token)
{
    return QString::fromLatin1(QCryptographicHash::hash(token.toLatin1(), QCryptographicHash::Sha256).toHex());
}

bool LdcRemote::expired(const Remote &r) const
{
    return r.expires.isValid() && r.expires <= QDateTime::currentDateTimeUtc();
}

QString LdcRemote::currentProjectId() const
{
    return LdcProjectData::forDoc(m_doc)->value("projectMeta").toObject().value("id").toString();
}

Chaser *LdcRemote::chaserOf(const Remote &r) const
{
    // anderes Projekt geöffnet (gleiche Nummer, anderer Ablauf): nicht steuern
    if (!r.project.isEmpty() && r.project != currentProjectId())
        return nullptr;
    // ungespeichertes Projekt (ohne Kennung) oder anderes Projekt mit gleicher Nummer: der Name muss passen
    Chaser *ch = qobject_cast<Chaser *>(m_doc->function(r.chaser));
    return ch != nullptr && ch->name() == r.chaserName ? ch : nullptr;
}

QJsonObject LdcRemote::remoteJson(const Remote &r) const
{
    const Chaser *ch = chaserOf(r);
    int sessions = 0;
    for (const Session &s : m_sessions)
        sessions += s.remote == r.id ? 1 : 0;
    return QJsonObject{ { "id", r.id }, { "name", r.name }, { "chaser", qint64(r.chaser) },
                        { "chaserName", ch ? ch->name() : QString() }, { "valid", ch != nullptr },
                        { "created", r.created.toString(Qt::ISODate) },
                        { "expires", r.expires.isValid() ? r.expires.toString(Qt::ISODate) : QString() },
                        { "expired", expired(r) },
                        { "lastUsed", r.lastUsed.isValid() ? r.lastUsed.toString(Qt::ISODate) : QString() },
                        { "sessions", sessions },
                        { "locked", r.blocked || (r.lockedUntil.isValid() && r.lockedUntil > QDateTime::currentDateTimeUtc()) },
                        { "blocked", r.blocked } };
}

QJsonObject LdcRemote::stateJson(const Remote &r, int stepNow) const
{
    Chaser *ch = chaserOf(r);
    if (ch == nullptr)
        return QJsonObject{ { "name", r.name }, { "available", false } };
    QString errCode, errMsg;
    const QJsonObject c = m_api->callInternal(LdcAuth::Technician, QStringLiteral("Redner: ") + r.name, "cue.get",
                                              QJsonObject{ { "id", qint64(ch->id()) } }, errCode, errMsg).toObject();
    const QJsonArray steps = c.value("steps").toArray();
    // stepNow ≥ 0: eben befohlener Schritt (QLC+ springt erst im nächsten Takt dorthin)
    const bool running = stepNow >= 0 || c.value("running").toBool();
    const int step = stepNow >= 0 ? stepNow : running ? c.value("step").toInt(-1) : -1;
    auto stepJson = [&](int i) -> QJsonValue {
        if (i < 0 || i >= steps.size())
            return QJsonValue();
        const QJsonObject s = steps.at(i).toObject();
        return QJsonObject{ { "index", i }, { "name", s.value("name").toString() }, { "note", s.value("note").toString() } };
    };
    return QJsonObject{ { "name", r.name }, { "available", true }, { "cue", ch->name() }, { "running", running },
                        { "paused", c.value("paused").toBool() }, { "step", step }, { "count", steps.size() },
                        { "current", stepJson(step) }, { "next", stepJson(running ? step + 1 : 0) },
                        { "expires", r.expires.isValid() ? r.expires.toString(Qt::ISODate) : QString() } };
}

void LdcRemote::audit(const QString &who, const QString &ip, const QString &action, const QString &detail, const QString &error)
{
    m_api->addLog(who, QStringLiteral("remote"), ip, action, detail, error);
}

/*********************************************************************
 * Fehlversuche je IP-Adresse
 *********************************************************************/

bool LdcRemote::ipLocked(const QString &addr, int &retryAfter) const
{
    const QDateTime now = QDateTime::currentDateTimeUtc();
    const Failures f = m_failures.value(addr);
    if (f.lockedUntil.isValid() && f.lockedUntil > now)
    {
        retryAfter = int(now.secsTo(f.lockedUntil)) + 1;
        return true;
    }
    retryAfter = 0;
    return false;
}

void LdcRemote::ipFailed(const QString &addr)
{
    if (m_failures.size() > 1000 && !m_failures.contains(addr))
    {
        // Speicher begrenzen: abgelaufene Einträge entfernen
        const QDateTime now = QDateTime::currentDateTimeUtc();
        for (auto it = m_failures.begin(); it != m_failures.end();)
            it = (!it.value().lockedUntil.isValid() || it.value().lockedUntil < now) ? m_failures.erase(it) : std::next(it);
        // feste Obergrenze: sind alle noch gesperrt, die zuerst ablaufenden verdrängen
        while (m_failures.size() >= LDC_REMOTE_MAX_FAILURES)
        {
            auto first = m_failures.begin();
            for (auto it = m_failures.begin(); it != m_failures.end(); ++it)
                if (it.value().lockedUntil < first.value().lockedUntil)
                    first = it;
            m_failures.erase(first);
        }
    }
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    Failures &f = m_failures[addr];
    f.times.append(now);
    while (!f.times.isEmpty() && now - f.times.first() > 60000)
        f.times.removeFirst();
    if (f.times.size() >= LDC_REMOTE_IP_PER_MIN)
    {
        const int sec = qMin(LDC_REMOTE_LOCK_MAX_SEC, 60 << qMin(f.locks, 4));
        f.locks++;
        f.times.clear();
        f.lockedUntil = QDateTime::currentDateTimeUtc().addSecs(sec);
        qWarning() << "LightDeck: Redner-Fernbedienung – PIN-Eingabe von" << addr << "für" << sec << "s gesperrt";
    }
}

/*********************************************************************
 * API v2: remote.list / create / regenerate / delete (ab Techniker)
 *********************************************************************/

QJsonValue LdcRemote::dispatch(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    auto find = [&](const QString &id) -> Remote * {
        for (Remote &r : m_remotes)
            if (r.id == id)
                return &r;
        return nullptr;
    };
    if (method == "remote.list")
    {
        QJsonArray list;
        for (const Remote &r : m_remotes)
            list.append(remoteJson(r));
        return QJsonObject{ { "remotes", list } };
    }

    // gemeinsame Eingaben von create/regenerate: PIN (eigene 4–6 Ziffern oder zufällig) und Ablaufzeit in Sekunden (0 = ohne)
    static const QRegularExpression pinRx("^[0-9]{4,6}$");
    QString pin = params.value("pin").toString();
    if (!pin.isEmpty() && !pinRx.match(pin).hasMatch())
        return fail("invalid", QStringLiteral("Die PIN braucht 4–6 Ziffern"));
    const int digits = qBound(4, params.value("digits").toInt(4), 6);
    if (pin.isEmpty())
        pin = newPin(digits);
    const qint64 expiresSec = params.value("expiresSec").toInteger(0);
    if (expiresSec < 0 || expiresSec > 366LL * 86400)
        return fail("invalid", QStringLiteral("Ablaufzeit 0 (ohne) bis 366 Tage"));
    const QDateTime now = QDateTime::currentDateTimeUtc();

    if (method == "remote.create")
    {
        if (m_remotes.size() >= LDC_REMOTE_MAX)
            return fail("invalid", QStringLiteral("Höchstens %1 Fernbedienungen").arg(LDC_REMOTE_MAX));
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty() || name.size() > 60)
            return fail("invalid", QStringLiteral("Name fehlt oder ist zu lang (höchstens 60 Zeichen)"));
        Chaser *ch = qobject_cast<Chaser *>(m_doc->function(quint32(params.value("chaser").toInteger(-1))));
        if (ch == nullptr)
            return fail("invalid", QStringLiteral("Ablauf (Chaser) nicht gefunden"));
        Remote r;
        do
            r.id = "r" + newToken().left(10);
        while (find(r.id) != nullptr);
        r.name = name;
        r.chaser = ch->id();
        r.chaserName = ch->name();
        r.project = currentProjectId();
        r.created = now;
        if (expiresSec > 0)
            r.expires = now.addSecs(expiresSec);
        const QString token = newToken();
        r.tokenHash = hashToken(token);
        r.pinHash = LdcAuth::hashSecret(pin);
        m_remotes.append(r);
        save();
        // Token und PIN nur jetzt (gespeichert sind nur Hashes)
        QJsonObject out = remoteJson(r);
        out.insert("token", token);
        out.insert("pin", pin);
        return out;
    }

    Remote *r = find(params.value("id").toString());
    if (r == nullptr)
        return fail("notfound", QStringLiteral("Fernbedienung nicht gefunden"));

    if (method == "remote.regenerate")
    {
        // neuer Link und neue PIN: der alte Link gilt nicht mehr, alle Sitzungen enden
        const QString token = newToken();
        r->tokenHash = hashToken(token);
        r->pinHash = LdcAuth::hashSecret(pin);
        r->failures = 0;
        r->failTotal = 0;
        r->blocked = false;
        r->lockedUntil = QDateTime();
        if (Chaser *ch = qobject_cast<Chaser *>(m_doc->function(r->chaser)))
            r->chaserName = ch->name();   // Ablauf inzwischen umbenannt: neu binden
        if (params.contains("expiresSec"))
            r->expires = expiresSec > 0 ? now.addSecs(expiresSec) : QDateTime();
        const QString id = r->id;
        for (auto it = m_sessions.begin(); it != m_sessions.end();)
            it = it.value().remote == id ? m_sessions.erase(it) : std::next(it);
        save();
        QJsonObject out = remoteJson(*r);
        out.insert("token", token);
        out.insert("pin", pin);
        return out;
    }
    if (method == "remote.delete")
    {
        const QString id = r->id;
        for (auto it = m_sessions.begin(); it != m_sessions.end();)
            it = it.value().remote == id ? m_sessions.erase(it) : std::next(it);
        for (int i = 0; i < m_remotes.size(); i++)
            if (m_remotes.at(i).id == id)
                m_remotes.removeAt(i--);
        save();
        return QJsonObject{ { "id", id }, { "deleted", true } };
    }
    return fail("unknown", QStringLiteral("unbekannte Methode: ") + method);
}

/*********************************************************************
 * HTTP: /api/v2/remote/login, state, go, back
 *********************************************************************/

static void remoteReply(QHttpResponse *resp, int status, const QJsonObject &o, const QString &retryAfter = QString())
{
    const QByteArray body = QJsonDocument(o).toJson(QJsonDocument::Compact);
    resp->setHeader("Content-Type", "application/json; charset=utf-8");
    resp->setHeader("Cache-Control", "no-store");
    resp->setHeader("X-Content-Type-Options", "nosniff");
    if (!retryAfter.isEmpty())
        resp->setHeader("Retry-After", retryAfter);
    resp->setHeader("Content-Length", QString::number(body.size()));
    resp->writeHead(status);
    resp->end(body);
}

static QJsonObject remoteError(const QString &code, const QString &msg)
{
    return QJsonObject{ { "error", QJsonObject{ { "code", code }, { "message", msg } } } };
}

bool LdcRemote::handleHttp(QHttpRequest *req, QHttpResponse *resp)
{
    const QString path = req->url().path();
    if (!path.startsWith("/api/v2/remote/"))
        return false;
    const QString action = path.mid(15);
    const QString method = req->methodString();
    const QString addr = req->remoteAddress();
    const bool post = method == "HTTP_POST";

    if (action != "login" && action != "state" && action != "go" && action != "back")
    {
        remoteReply(resp, 404, remoteError("notfound", QStringLiteral("unbekannt")));
        return true;
    }
    if ((action == "state" && method != "HTTP_GET") || (action != "state" && !post))
    {
        remoteReply(resp, 405, remoteError("invalid", QStringLiteral("falsche Methode")));
        return true;
    }
    // nur von derselben, lokalen Herkunft (fremde Webseiten, DNS-Rebinding); ohne Origin (Werkzeug) erlaubt
    if (!LdcAuth::originAllowed(req))
    {
        remoteReply(resp, 403, remoteError("forbidden", QStringLiteral("fremde Herkunft (Origin)")));
        return true;
    }
    if (req->body().size() > LDC_REMOTE_MAX_BODY)
    {
        remoteReply(resp, 413, remoteError("invalid", QStringLiteral("Anfrage zu groß")));
        return true;
    }
    const QDateTime now = QDateTime::currentDateTimeUtc();

    if (action == "login")
    {
        const QJsonObject body = QJsonDocument::fromJson(req->body()).object();
        const QString token = body.value("token").toString().left(200);
        const QString pin = body.value("pin").toString().left(20);
        const QString th = hashToken(token);
        Remote *r = nullptr;
        for (Remote &x : m_remotes)
            if (!token.isEmpty() && x.tokenHash == th)
                r = &x;
        // Fehlversuche je IP-Adresse und Fernbedienung (unbekannte Links: eigener Zähler je Adresse)
        const QString bucket = addr + QLatin1Char('|') + (r ? r->id : QStringLiteral("?"));
        int retry = 0;
        auto locked = [&]() {
            remoteReply(resp, 429, remoteError("locked", QStringLiteral("Zu viele Fehlversuche, erneut in %1 s").arg(retry)),
                        QString::number(retry));
            return true;
        };
        if (ipLocked(bucket, retry))
            return locked();
        if (r == nullptr)
        {
            // unbekannter Link (erneuert, gelöscht, vertippt): zählt als Fehlversuch – gegen Durchprobieren
            ipFailed(bucket);
            audit(QStringLiteral("Redner"), addr, "remote.login", QString(), QStringLiteral("Link ungültig"));
            remoteReply(resp, 404, remoteError("notfound", QStringLiteral("Dieser Link gilt nicht (mehr). Bitte neuen Link geben lassen.")));
            return true;
        }
        const QString who = QStringLiteral("Redner: ") + r->name;
        if (expired(*r))
        {
            audit(who, addr, "remote.login", QString(), QStringLiteral("abgelaufen"));
            remoteReply(resp, 410, remoteError("expired", QStringLiteral("Dieser Link ist abgelaufen.")));
            return true;
        }
        if (r->blocked)
        {
            remoteReply(resp, 423, remoteError("blocked", QStringLiteral("Zu viele falsche PINs – die Technik muss den Link neu erzeugen.")));
            return true;
        }
        if (r->lockedUntil.isValid() && r->lockedUntil > now)
        {
            retry = int(now.secsTo(r->lockedUntil)) + 1;
            return locked();
        }
        if (pin.isEmpty() || !LdcAuth::verifySecret(pin, r->pinHash))
        {
            ipFailed(bucket);
            if (++r->failTotal >= LDC_REMOTE_BLOCK_TOTAL)
            {
                r->blocked = true;
                audit(who, addr, "remote.login", QString(), QStringLiteral("Fernbedienung gesperrt bis Neu erzeugen (zu viele Fehlversuche)"));
            }
            save();
            if (++r->failures >= LDC_REMOTE_FAIL_TOTAL)
            {
                r->failures = 0;
                r->lockedUntil = now.addSecs(LDC_REMOTE_FAIL_TOTAL_LOCK);
                audit(who, addr, "remote.login", QString(), QStringLiteral("Fernbedienung gesperrt (zu viele Fehlversuche)"));
            }
            audit(who, addr, "remote.login", QString(), QStringLiteral("PIN falsch"));
            if (ipLocked(bucket, retry))
                return locked();
            remoteReply(resp, 401, remoteError("failed", QStringLiteral("PIN falsch")));
            return true;
        }
        m_failures.remove(bucket);
        r->failTotal = 0;
        r->failures = 0;
        r->lastUsed = now;
        save();
        // eigene Sitzung nur für diese Fernbedienung (im Speicher; nach einem Neustart PIN neu eingeben)
        if (m_sessions.size() >= LDC_REMOTE_MAX_SESSIONS)
        {
            auto oldest = m_sessions.begin();
            for (auto it = m_sessions.begin(); it != m_sessions.end(); ++it)
                if (it.value().lastSeen < oldest.value().lastSeen)
                    oldest = it;
            m_sessions.erase(oldest);
        }
        const QString session = newToken();
        m_sessions.insert(hashToken(session), Session{ r->id, now, now });
        audit(who, addr, "remote.login", r->name);
        QJsonObject out = stateJson(*r);
        out.insert("session", session);
        remoteReply(resp, 200, out);
        return true;
    }

    // Sitzung prüfen: Authorization: Bearer <Sitzung>
    const QString auth = req->header("Authorization").trimmed();
    const QString session = auth.left(7).compare("Bearer ", Qt::CaseInsensitive) == 0 ? auth.mid(7).trimmed().left(200) : QString();
    auto sit = session.isEmpty() ? m_sessions.end() : m_sessions.find(hashToken(session));
    Remote *r = nullptr;
    if (sit != m_sessions.end())
    {
        for (Remote &x : m_remotes)
            if (x.id == sit.value().remote)
                r = &x;
        // Uhr kann springen (Pi ohne Echtzeituhr): Abstände in beide Richtungen zählen, dazu eine feste Höchstdauer
        if (r == nullptr || qAbs(sit.value().lastSeen.secsTo(now)) > LDC_REMOTE_SESSION_IDLE_H * 3600
            || qAbs(sit.value().created.secsTo(now)) > LDC_REMOTE_SESSION_MAX_H * 3600)
        {
            m_sessions.erase(sit);
            r = nullptr;
        }
    }
    if (r == nullptr)
    {
        remoteReply(resp, 401, remoteError("session", QStringLiteral("Bitte PIN neu eingeben")));
        return true;
    }
    if (expired(*r))
    {
        m_sessions.erase(sit);
        remoteReply(resp, 410, remoteError("expired", QStringLiteral("Dieser Link ist abgelaufen.")));
        return true;
    }
    sit.value().lastSeen = now;

    if (action == "state")
    {
        remoteReply(resp, 200, stateJson(*r));
        return true;
    }

    // go / back: genau dieser Ablauf, sonst nichts
    Chaser *ch = chaserOf(*r);
    const QString who = QStringLiteral("Redner: ") + r->name;
    if (ch == nullptr)
    {
        remoteReply(resp, 409, remoteError("notfound", QStringLiteral("Der Ablauf ist im geöffneten Projekt nicht vorhanden")));
        return true;
    }
    QString errCode, errMsg;
    const QJsonObject res = m_api->callInternal(LdcAuth::Technician, who, action == "go" ? QStringLiteral("cue.go") : QStringLiteral("cue.back"),
                                                QJsonObject{ { "id", qint64(ch->id()) } }, errCode, errMsg).toObject();
    audit(who, addr, action == "go" ? QStringLiteral("cue.go") : QStringLiteral("cue.back"), ch->name(), errMsg);
    if (r->lastUsed.secsTo(now) > 600)
    {
        r->lastUsed = now;
        save();   // höchstens alle 10 Minuten schreiben (SD-Karte schonen)
    }
    QJsonObject out = stateJson(*r, errCode.isEmpty() ? res.value("step").toInt(-1) : -1);
    if (!errCode.isEmpty())
    {
        out.insert("error", QJsonObject{ { "code", errCode }, { "message", errMsg } });
        remoteReply(resp, 409, out);
        return true;
    }
    remoteReply(resp, 200, out);
    return true;
}
