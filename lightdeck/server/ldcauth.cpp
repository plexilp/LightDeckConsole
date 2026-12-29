/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcauth.cpp – Anmeldung mit Rollen, Sitzungen, PINs (Konzept 4.3)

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
#include <QPasswordDigestor>
#include <QRandomGenerator>
#include <QJsonDocument>
#include <QJsonArray>
#include <QSaveFile>
#include <QFileInfo>
#include <QFile>
#include <QDir>
#include <QUrl>
#include <QRegularExpression>
#include <QDebug>
#include <QSet>

#include "ldcauth.h"

#include <QHostAddress>
#include "qhttpserver/qhttprequest.h"
#include "qhttpserver/qhttpresponse.h"

#define LDC_AUTH_VERSION 1
#define LDC_PBKDF2_ITERATIONS 20000
#define LDC_SESSION_IDLE_DAYS 30
#define LDC_MAX_SESSIONS 500
#define LDC_FAIL_FREE 5            ///< so viele Fehlversuche ohne Sperre
#define LDC_FAIL_RESET_SEC 600     ///< Zähler verfällt nach 10 Minuten ohne Fehlversuch
#define LDC_LOCK_MAX_SEC 900
#define LDC_COOKIE "ldc_session"

LdcAuth::LdcAuth(QObject *parent)
    : QObject(parent)
    , m_file(defaultFilePath())
{
    load();
}

QString LdcAuth::defaultFilePath()
{
    const QString env = qEnvironmentVariable("LDC_AUTH_FILE");
    if (!env.isEmpty())
        return env;
    return QDir::homePath() + "/.qlcplus/lightdeck-auth.json";
}

QString LdcAuth::roleName(Role role)
{
    switch (role)
    {
        case Guest: return "guest";
        case Operator: return "operator";
        case Technician: return "technician";
        case Admin: return "admin";
        default: return "none";
    }
}

LdcAuth::Role LdcAuth::roleFromName(const QString &name)
{
    if (name == "guest") return Guest;
    if (name == "operator") return Operator;
    if (name == "technician") return Technician;
    if (name == "admin") return Admin;
    return Nobody;
}

int LdcAuth::levelForRole(Role role)
{
    // Stufen der alten QLC+-Anmeldung: 10 = VC, 20 = VC + Simple Desk, 100 = Admin; Techniker dazwischen
    switch (role)
    {
        case Operator: return 10;
        case Technician: return 50;
        case Admin: return 100;
        default: return 0;
    }
}

/*********************************************************************
 * Datei
 *********************************************************************/

void LdcAuth::load()
{
    QFile f(m_file);
    if (!f.exists())
    {
        // Neuinstallation: offen – jeder darf alles, bis jemand unter „Zugang & PINs“ ein Admin-Passwort setzt.
        // Mit LDC_ADMIN_PASSWORD (Tests, CI, Server) wie bisher geschützt: Admin-Konto, ohne Anmeldung nur zusehen.
        if (qEnvironmentVariableIsSet("LDC_ADMIN_PASSWORD"))
            createFirstAdmin();
        else
        {
            m_guestRole = Admin;
            save();
            qInfo().noquote() << "LightDeck Console: ohne Passwort eingerichtet (jeder im Netz darf alles)."
                              << "Schützen: Weboberfläche → ☰ → Zugang & PINs.";
        }
        return;
    }
    if (!f.open(QIODevice::ReadOnly))
    {
        qWarning() << "LightDeck: Anmeldedatei nicht lesbar:" << m_file << "– nur Gastzugang";
        return;
    }
    const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
    m_guestEnabled = o.value("guest").toBool(true);
    m_guestRole = roleFromName(o.value("guestRole").toString("guest"));
    if (m_guestRole < Guest)
        m_guestRole = Guest;
    const QJsonObject users = o.value("users").toObject();
    for (auto it = users.begin(); it != users.end(); ++it)
    {
        const QJsonObject u = it.value().toObject();
        Account a;
        a.hash = u.value("hash").toString();
        a.role = roleFromName(u.value("role").toString());
        if (a.role >= Operator && !a.hash.isEmpty())
            m_accounts.insert(it.key(), a);
    }
    const QJsonObject pins = o.value("pins").toObject();
    for (auto it = pins.begin(); it != pins.end(); ++it)
    {
        const Role r = roleFromName(it.key());
        if ((r == Operator || r == Technician) && !it.value().toString().isEmpty())
            m_pins.insert(r, it.value().toString());
    }
    const QJsonObject sessions = o.value("sessions").toObject();
    const QDateTime now = QDateTime::currentDateTimeUtc();
    for (auto it = sessions.begin(); it != sessions.end(); ++it)
    {
        const QJsonObject s = it.value().toObject();
        Session ses;
        ses.user = s.value("user").toString();
        ses.role = roleFromName(s.value("role").toString());
        ses.lastSeen = QDateTime::fromString(s.value("lastSeen").toString(), Qt::ISODate);
        ses.created = QDateTime::fromString(s.value("created").toString(), Qt::ISODate);
        if (!ses.created.isValid())
            ses.created = ses.lastSeen;
        if (ses.role >= Operator && ses.lastSeen.isValid() && ses.lastSeen.daysTo(now) <= LDC_SESSION_IDLE_DAYS)
            m_sessions.insert(it.key(), ses);
    }
    bool hasAdmin = false;
    for (const Account &a : std::as_const(m_accounts))
        hasAdmin = hasAdmin || a.role == Admin;
    // ohne Admin-Konto nur, wenn der Zugang offen ist (sonst könnte sich niemand mehr anmelden)
    if (!hasAdmin && !(m_guestEnabled && m_guestRole == Admin))
        createFirstAdmin();
}

bool LdcAuth::save() const
{
    QJsonObject users;
    for (auto it = m_accounts.constBegin(); it != m_accounts.constEnd(); ++it)
        users.insert(it.key(), QJsonObject{ { "role", roleName(it.value().role) }, { "hash", it.value().hash } });
    QJsonObject pins;
    for (auto it = m_pins.constBegin(); it != m_pins.constEnd(); ++it)
        pins.insert(roleName(it.key()), it.value());
    QJsonObject sessions;
    for (auto it = m_sessions.constBegin(); it != m_sessions.constEnd(); ++it)
        sessions.insert(it.key(), QJsonObject{ { "user", it.value().user }, { "role", roleName(it.value().role) },
                                               { "lastSeen", it.value().lastSeen.toString(Qt::ISODate) },
                                               { "created", it.value().created.toString(Qt::ISODate) } });
    const QJsonObject o{ { "version", LDC_AUTH_VERSION }, { "guest", m_guestEnabled }, { "guestRole", roleName(m_guestRole) }, { "users", users },
                         { "pins", pins }, { "sessions", sessions } };

    QDir().mkpath(QFileInfo(m_file).absolutePath());
    QSaveFile f(m_file);
    if (!f.open(QIODevice::WriteOnly))
    {
        qWarning() << "LightDeck: Anmeldedatei nicht schreibbar:" << m_file;
        return false;
    }
    f.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    f.write(QJsonDocument(o).toJson(QJsonDocument::Indented));
    return f.commit();
}

void LdcAuth::createFirstAdmin()
{
    QString password = qEnvironmentVariable("LDC_ADMIN_PASSWORD");
    const bool generated = password.isEmpty();
    if (generated)
    {
        // gut lesbar, ohne 0/O/1/l
        static const char alphabet[] = "abcdefghijkmnpqrstuvwxyz23456789";
        for (int i = 0; i < 12; i++)
            password += QChar(alphabet[QRandomGenerator::system()->bounded(int(sizeof(alphabet) - 1))]);
    }
    Account a;
    a.role = Admin;
    a.hash = hashSecret(password);
    m_accounts.insert("admin", a);
    save();

    if (generated)
    {
        const QString hint = QFileInfo(m_file).absolutePath() + "/lightdeck-first-login.txt";
        QSaveFile f(hint);
        if (f.open(QIODevice::WriteOnly))
        {
            f.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner);
            f.write(QString("LightDeck Console – erste Anmeldung\nBenutzer: admin\nPasswort: %1\n"
                            "Bitte nach der Anmeldung ändern. Diese Datei wird dann gelöscht.\n").arg(password).toUtf8());
            f.commit();
        }
        qWarning().noquote() << "LightDeck Console: Admin-Konto angelegt. Benutzer: admin, Passwort:" << password
                             << "(steht auch in" << hint + ")";
    }
}

/*********************************************************************
 * Geheimnisse
 *********************************************************************/

QString LdcAuth::hashSecret(const QString &secret, const QByteArray &saltIn, int iterations)
{
    QByteArray salt = saltIn;
    if (salt.isEmpty())
    {
        salt.resize(16);
        for (int i = 0; i < salt.size(); i++)
            salt[i] = char(QRandomGenerator::system()->bounded(256));
    }
    if (iterations <= 0)
        iterations = LDC_PBKDF2_ITERATIONS;
    const QByteArray key = QPasswordDigestor::deriveKeyPbkdf2(QCryptographicHash::Sha256, secret.toUtf8(),
                                                              salt, iterations, 32);
    return QString("pbkdf2-sha256$%1$%2$%3").arg(iterations)
            .arg(QString::fromLatin1(salt.toBase64()), QString::fromLatin1(key.toBase64()));
}

bool LdcAuth::verifySecret(const QString &secret, const QString &stored)
{
    const QStringList p = stored.split('$');
    if (p.size() != 4 || p.at(0) != "pbkdf2-sha256")
        return false;
    const QString again = hashSecret(secret, QByteArray::fromBase64(p.at(2).toLatin1()), p.at(1).toInt());
    // Vergleich ohne frühen Abbruch
    if (again.size() != stored.size())
        return false;
    int diff = 0;
    for (int i = 0; i < again.size(); i++)
        diff |= again.at(i).unicode() ^ stored.at(i).unicode();
    return diff == 0;
}

QString LdcAuth::tokenHash(const QString &token)
{
    return QString::fromLatin1(QCryptographicHash::hash(token.toLatin1(), QCryptographicHash::Sha256).toHex());
}

bool LdcAuth::checkPassword(const QString &user, const QString &password, Role &role) const
{
    auto it = m_accounts.constFind(user);
    if (it == m_accounts.constEnd() || password.isEmpty())
        return false;
    if (!verifySecret(password, it.value().hash))
        return false;
    role = it.value().role;
    return true;
}

bool LdcAuth::checkPin(const QString &pin, Role &role) const
{
    if (pin.isEmpty())
        return false;
    // höhere Rolle zuerst, falls zwei Rollen dieselbe PIN hätten
    for (Role r : { Technician, Operator })
    {
        if (m_pins.contains(r) && verifySecret(pin, m_pins.value(r)))
        {
            role = r;
            return true;
        }
    }
    return false;
}

/*********************************************************************
 * Fehlversuche
 *********************************************************************/

bool LdcAuth::isLocked(const QString &addr, int &retryAfterSec) const
{
    const Failures f = m_failures.value(addr);
    const QDateTime now = QDateTime::currentDateTimeUtc();
    if (f.lockedUntil.isValid() && f.lockedUntil > now)
    {
        retryAfterSec = int(now.secsTo(f.lockedUntil)) + 1;
        return true;
    }
    retryAfterSec = 0;
    return false;
}

void LdcAuth::noteFailure(const QString &addr)
{
    const QDateTime now = QDateTime::currentDateTimeUtc();
    Failures &f = m_failures[addr];
    // Zähler verfällt erst nach 10 ruhigen Minuten, gerechnet ab Ende einer Sperre
    const QDateTime quietSince = (f.lockedUntil.isValid() && f.lockedUntil > f.last) ? f.lockedUntil : f.last;
    if (quietSince.isValid() && quietSince.secsTo(now) > LDC_FAIL_RESET_SEC)
        f.count = 0;
    f.count++;
    f.last = now;
    if (f.count >= LDC_FAIL_FREE)
    {
        const int sec = qMin(LDC_LOCK_MAX_SEC, 30 << qMin(f.count - LDC_FAIL_FREE, 5));
        f.lockedUntil = now.addSecs(sec);
        qWarning() << "LightDeck: Anmeldung von" << addr << "für" << sec << "s gesperrt (" << f.count << "Fehlversuche)";
    }
    if (m_failures.size() > 1000) // Speicher begrenzen
        m_failures.clear();
}

void LdcAuth::noteSuccess(const QString &addr)
{
    m_failures.remove(addr);
}

/*********************************************************************
 * Sitzungen und Anmeldung
 *********************************************************************/

LdcAuth::Identity LdcAuth::createSession(const QString &user, Role role)
{
    QByteArray raw(32, 0);
    for (int i = 0; i < raw.size(); i++)
        raw[i] = char(QRandomGenerator::system()->bounded(256));
    Identity id;
    id.role = role;
    id.user = user;
    id.token = QString::fromLatin1(raw.toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals));

    if (m_sessions.size() >= LDC_MAX_SESSIONS)
    {
        // älteste Sitzung entfernen
        auto oldest = m_sessions.begin();
        for (auto it = m_sessions.begin(); it != m_sessions.end(); ++it)
            if (it.value().lastSeen < oldest.value().lastSeen)
                oldest = it;
        m_sessions.erase(oldest);
    }
    Session s;
    s.user = user;
    s.role = role;
    s.lastSeen = QDateTime::currentDateTimeUtc();
    s.created = s.lastSeen;
    m_sessions.insert(tokenHash(id.token), s);
    save();
    return id;
}

LdcAuth::Identity LdcAuth::sessionIdentity(const QString &token)
{
    Identity id;
    if (token.isEmpty())
        return id;
    auto it = m_sessions.find(tokenHash(token));
    if (it == m_sessions.end())
        return id;
    const QDateTime now = QDateTime::currentDateTimeUtc();
    if (it.value().lastSeen.daysTo(now) > LDC_SESSION_IDLE_DAYS)
    {
        m_sessions.erase(it);
        save();
        return id;
    }
    // Konto gelöscht oder Rolle geändert: Sitzung folgt dem Konto
    if (!it.value().user.startsWith("pin:"))
    {
        auto acc = m_accounts.constFind(it.value().user);
        if (acc == m_accounts.constEnd())
        {
            m_sessions.erase(it);
            save();
            return id;
        }
        it.value().role = acc.value().role;
    }
    else if (!m_pins.contains(it.value().role))
    {
        m_sessions.erase(it); // PIN wurde entfernt
        save();
        return id;
    }
    if (it.value().lastSeen.secsTo(now) > 3600)
    {
        it.value().lastSeen = now;
        save(); // höchstens stündlich schreiben (SD-Karte schonen)
    }
    id.role = it.value().role;
    id.user = it.value().user;
    id.token = token;
    return id;
}

LdcAuth::Identity LdcAuth::basicIdentity(const QString &header, const QString &remoteAddr)
{
    Identity id;
    const QString cacheKey = tokenHash(header);
    const QDateTime now = QDateTime::currentDateTimeUtc();
    auto cached = m_basicCache.constFind(cacheKey);
    if (cached != m_basicCache.constEnd() && cached.value().until > now)
        return cached.value().id;
    int retry = 0;
    if (isLocked(remoteAddr, retry))
        return id;
    const QString dec = QString::fromUtf8(QByteArray::fromBase64(header.mid(6).trimmed().toLatin1()));
    const int colon = dec.indexOf(':');
    if (colon < 0)
        return id;
    const QString user = dec.left(colon), secret = dec.mid(colon + 1);
    Role role = Nobody;
    bool ok = (user == "pin") ? checkPin(secret, role) : checkPassword(user, secret, role);
    if (!ok)
    {
        noteFailure(remoteAddr);
        return id;
    }
    noteSuccess(remoteAddr);
    id.role = role;
    id.user = (user == "pin") ? "pin:" + roleName(role) : user;
    if (m_basicCache.size() > 200)
        m_basicCache.clear();
    m_basicCache.insert(cacheKey, CachedBasic{ id, now.addSecs(300) });
    return id;
}

static QString cookieValue(const QString &cookieHeader, const QString &name)
{
    for (const QString &part : cookieHeader.split(';'))
    {
        const QString p = part.trimmed();
        if (p.startsWith(name + "="))
            return p.mid(name.size() + 1);
    }
    return QString();
}

LdcAuth::Identity LdcAuth::identify(const QHttpRequest *req)
{
    Identity id;
    if (req != nullptr)
    {
        const QString auth = req->header("Authorization");
        if (auth.startsWith("Bearer "))
            id = sessionIdentity(auth.mid(7).trimmed());
        else if (auth.startsWith("Basic "))
            id = basicIdentity(auth, req->remoteAddress());
        if (id.role == Nobody)
            id = sessionIdentity(cookieValue(req->header("Cookie"), LDC_COOKIE));
    }
    if (id.role == Nobody && m_guestEnabled)
        id.role = m_guestRole;
    return id;
}

LdcAuth::LoginResult LdcAuth::login(const QString &remoteAddr, const QString &user, const QString &password,
                                    const QString &pin, Identity &out, int &retryAfterSec)
{
    const QString who = pin.isEmpty() ? user : QStringLiteral("PIN");
    if (isLocked(remoteAddr, retryAfterSec))
    {
        emit loginAttempt(remoteAddr, who, false, true);
        return LoginResult::Locked;
    }
    Role role = Nobody;
    const bool ok = pin.isEmpty() ? checkPassword(user, password, role) : checkPin(pin, role);
    if (!ok)
    {
        noteFailure(remoteAddr);
        isLocked(remoteAddr, retryAfterSec);
        emit loginAttempt(remoteAddr, who, false, false);
        return LoginResult::Failed;
    }
    noteSuccess(remoteAddr);
    out = createSession(pin.isEmpty() ? user : "pin:" + roleName(role), role);
    emit loginAttempt(remoteAddr, out.user, true, false);
    return LoginResult::Ok;
}

void LdcAuth::logout(const QString &token)
{
    if (!token.isEmpty() && m_sessions.remove(tokenHash(token)) > 0)
        save();
}

bool LdcAuth::originAllowed(const QHttpRequest *req)
{
    if (req == nullptr)
        return false;
    const QString origin = req->header("Origin");
    if (origin.isEmpty())
        return true; // kein Browser (Skript, Werkzeug)
    const QUrl o(origin);
    const QString host = req->header("Host");
    if (host.isEmpty() || !o.isValid())
        return false;
    // Host-Kopfzeile "name[:port]" mit dem Origin vergleichen
    const QString originHostPort = o.port() > 0 ? QString("%1:%2").arg(o.host()).arg(o.port()) : o.host();
    if (originHostPort.compare(host, Qt::CaseInsensitive) != 0 && o.host().compare(host, Qt::CaseInsensitive) != 0)
        return false;
    // Schutz vor DNS-Rebinding: eine fremde Webseite kann ihren Namen auf die Adresse des Geräts zeigen lassen,
    // dann stimmen Origin und Host überein. Erlaubt sind deshalb nur Namen, die nicht aus dem Internet kommen.
    return hostLooksLocal(o.host());
}

bool LdcAuth::requestHostLocal(const QHttpRequest *req)
{
    if (req == nullptr)
        return false;
    const QString hostHdr = req->header("Host").trimmed();
    if (hostHdr.isEmpty())
        return true; // nur sehr alte HTTP/1.0-Programme senden keinen Host; Browser können ihn weder weglassen noch leeren
    static const QRegularExpression hostPortRx(QStringLiteral("^(\\[[0-9a-fA-F:.]+\\]|[A-Za-z0-9._-]+)(:\\d{1,5})?$"));
    const QRegularExpressionMatch m = hostPortRx.match(hostHdr);
    if (!m.hasMatch())
        return false;
    const QString h = m.captured(1);
    if (hostLooksLocal(h.startsWith('[') ? h.mid(1, h.size() - 2) : h))
        return true;
    // einmal je Name ins Protokoll, sonst sieht man bei Companion & Co. nur ein stilles 403
    static QSet<QString> warned;
    if (warned.size() < 50 && !warned.contains(h.toLower()))
    {
        warned.insert(h.toLower());
        qWarning() << "LightDeck: Host abgewiesen (DNS-Rebinding-Schutz, freigeben per LDC_ALLOWED_HOSTS):"
                   << h.left(100);
    }
    return false;
}

bool LdcAuth::hostLooksLocal(const QString &hostIn)
{
    QString h = hostIn.toLower().trimmed();
    if (h.endsWith('.'))
        h.chop(1);                                       // "pult.local." = "pult.local" (Name mit Punkt am Ende)
    if (h.isEmpty())
        return false;
    if (!QHostAddress(h).isNull() || h.startsWith('['))
        return true;                                     // IP-Adresse
    if (h == "localhost" || !h.contains('.'))
        return true;                                     // z. B. "raspberrypi" aus dem lokalen Namensdienst
    static const QStringList localSuffixes{ ".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain",
                                            ".fritz.box", ".intranet", ".corp", ".localhost" };
    for (const QString &sfx : localSuffixes)
        if (h.endsWith(sfx))
            return true;
    // eigene Namen (z. B. hinter einem Reverse Proxy): LDC_ALLOWED_HOSTS="licht.example.org,pult.example.org"
    // Eintrag mit Punkt vorne gilt für alle Namen darunter: ".firma.de" erlaubt "pc.firma.de" (Windows-Domäne, Tailscale …)
    for (const QString &entry : qEnvironmentVariable("LDC_ALLOWED_HOSTS").split(',', Qt::SkipEmptyParts))
    {
        const QString allowed = entry.trimmed().toLower();
        if (allowed.startsWith('.') ? (allowed.size() > 2 && allowed.indexOf('.', 1) > 0 && h.endsWith(allowed)) : h == allowed)
            return true;
    }
    return false;
}

/*********************************************************************
 * HTTP: /api/v2/login, /api/v2/logout
 *********************************************************************/

static void sendJson(QHttpResponse *resp, int status, const QJsonObject &o, const QHash<QString, QString> &headers = {})
{
    const QByteArray body = QJsonDocument(o).toJson(QJsonDocument::Compact);
    resp->setHeader("Content-Type", "application/json; charset=utf-8");
    resp->setHeader("Cache-Control", "no-store");
    for (auto it = headers.constBegin(); it != headers.constEnd(); ++it)
        resp->setHeader(it.key(), it.value());
    resp->setHeader("Content-Length", QString::number(body.size()));
    resp->writeHead(status);
    resp->end(body);
}

static QJsonObject errorObj(const QString &code, const QString &msg)
{
    return QJsonObject{ { "error", QJsonObject{ { "code", code }, { "message", msg } } } };
}

bool LdcAuth::handleHttp(const QHttpRequest *req, QHttpResponse *resp)
{
    const QString path = req->url().path();
    if (path != "/api/v2/login" && path != "/api/v2/logout")
        return false;

    if (req->methodString() != "HTTP_POST")
    {
        sendJson(resp, 405, errorObj("invalid", "nur POST"));
        return true;
    }
    if (!originAllowed(req))
    {
        sendJson(resp, 403, errorObj("forbidden", "fremde Herkunft (Origin)"));
        return true;
    }

    if (path == "/api/v2/logout")
    {
        QString token = cookieValue(req->header("Cookie"), LDC_COOKIE);
        const QString auth = req->header("Authorization");
        if (auth.startsWith("Bearer "))
            token = auth.mid(7).trimmed();
        logout(token);
        sendJson(resp, 200, QJsonObject{ { "ok", true } },
                 { { "Set-Cookie", QString(LDC_COOKIE) + "=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict" } });
        return true;
    }

    const QJsonObject body = QJsonDocument::fromJson(req->body()).object();
    const QString pin = body.value("pin").toString();
    const QString user = body.value("user").toString();
    const QString password = body.value("password").toString();
    if (pin.isEmpty() && (user.isEmpty() || password.isEmpty()))
    {
        sendJson(resp, 400, errorObj("invalid", "\"user\" und \"password\" oder \"pin\" fehlen"));
        return true;
    }
    Identity id;
    int retry = 0;
    switch (login(req->remoteAddress(), user, password, pin, id, retry))
    {
        case LoginResult::Ok:
            sendJson(resp, 200, QJsonObject{ { "role", roleName(id.role) }, { "user", id.user }, { "token", id.token } },
                     { { "Set-Cookie", QString("%1=%2; Path=/; Max-Age=%3; HttpOnly; SameSite=Strict%4")
                                           .arg(LDC_COOKIE, id.token).arg(LDC_SESSION_IDLE_DAYS * 86400)
                                           // über HTTPS angemeldet: Cookie nie im Klartext an den HTTP-Port schicken (ldchttps.cpp)
                                           .arg(req->isSecure() ? QStringLiteral("; Secure") : QString()) } });
            break;
        case LoginResult::Locked:
            sendJson(resp, 429, errorObj("locked", QString("zu viele Fehlversuche, erneut in %1 s").arg(retry)),
                     { { "Retry-After", QString::number(retry) } });
            break;
        default:
            sendJson(resp, 401, errorObj("failed", "Anmeldung fehlgeschlagen"));
            break;
    }
    return true;
}

/*********************************************************************
 * Einstellungen
 *********************************************************************/

bool LdcAuth::setGuestEnabled(bool on)
{
    m_basicCache.clear();
    if (!on && !hasAdminAccount())
        return false; // ohne Admin-Konto käme niemand mehr hinein
    if (m_guestEnabled == on)
        return true;
    m_guestEnabled = on;
    save();
    emit settingsChanged();
    return true;
}

bool LdcAuth::hasAdminAccount() const
{
    for (const Account &a : std::as_const(m_accounts))
        if (a.role == Admin)
            return true;
    return false;
}

bool LdcAuth::setGuestRole(Role role)
{
    m_basicCache.clear();
    if (role < Guest || role > Admin)
        return false;
    // ohne Admin-Konto darf der offene Zugang nicht eingeschränkt werden – sonst sperrt man sich aus
    if (role != Admin && !hasAdminAccount())
        return false;
    if (m_guestRole == role)
        return true;
    m_guestRole = role;
    save();
    emit settingsChanged();
    return true;
}

bool LdcAuth::setPin(Role role, const QString &pin)
{
    m_basicCache.clear();
    if (role != Operator && role != Technician)
        return false;
    if (pin.isEmpty())
        m_pins.remove(role);
    else
        m_pins.insert(role, hashSecret(pin));
    save();
    emit settingsChanged();
    return true;
}

bool LdcAuth::changePassword(const QString &user, const QString &oldPassword, const QString &newPassword)
{
    Role role = Nobody;
    if (newPassword.size() < 8 || !checkPassword(user, oldPassword, role))
        return false;
    m_accounts[user].hash = hashSecret(newPassword);
    m_basicCache.clear();
    // andere Sitzungen dieses Kontos beenden
    for (auto it = m_sessions.begin(); it != m_sessions.end();)
        it = (it.value().user == user) ? m_sessions.erase(it) : std::next(it);
    save();
    if (user == "admin")
        QFile::remove(QFileInfo(m_file).absolutePath() + "/lightdeck-first-login.txt");
    return true;
}

QString LdcAuth::addUser(const QString &user, const QString &password, Role role)
{
    static const QRegularExpression nameRx("^[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]{0,39}$");
    if (!nameRx.match(user).hasMatch())
        return QStringLiteral("Ungültiger Name (Buchstaben, Zahlen, Leerzeichen, . _ -; höchstens 40 Zeichen)");
    if (user.startsWith("pin:"))
        return QStringLiteral("Ungültiger Name");
    if (role != Operator && role != Technician && role != Admin)
        return QStringLiteral("Rolle muss operator, technician oder admin sein");
    if (password.size() < 8)
        return QStringLiteral("Passwort zu kurz (mindestens 8 Zeichen)");
    // Herabstufen des letzten Admins verhindern
    if (m_accounts.contains(user) && m_accounts.value(user).role == Admin && role != Admin)
    {
        int admins = 0;
        for (const Account &a : std::as_const(m_accounts))
            admins += a.role == Admin ? 1 : 0;
        if (admins <= 1)
            return QStringLiteral("Das letzte Admin-Konto kann nicht herabgestuft werden");
    }
    Account a;
    a.role = role;
    a.hash = hashSecret(password);
    m_accounts.insert(user, a);
    // bestehende Sitzungen des Kontos beenden (neues Passwort bzw. neue Rolle)
    for (auto it = m_sessions.begin(); it != m_sessions.end();)
        it = (it.value().user == user) ? m_sessions.erase(it) : std::next(it);
    m_basicCache.clear();
    save();
    emit settingsChanged();
    return QString();
}

QString LdcAuth::removeUser(const QString &user)
{
    if (!m_accounts.contains(user))
        return QStringLiteral("Konto nicht gefunden");
    if (m_accounts.value(user).role == Admin)
    {
        int admins = 0;
        for (const Account &a : std::as_const(m_accounts))
            admins += a.role == Admin ? 1 : 0;
        if (admins <= 1)
            return QStringLiteral("Das letzte Admin-Konto kann nicht gelöscht werden");
    }
    m_accounts.remove(user);
    for (auto it = m_sessions.begin(); it != m_sessions.end();)
        it = (it.value().user == user) ? m_sessions.erase(it) : std::next(it);
    m_basicCache.clear();
    save();
    emit settingsChanged();
    return QString();
}

QJsonObject LdcAuth::settings() const
{
    QJsonArray users;
    for (auto it = m_accounts.constBegin(); it != m_accounts.constEnd(); ++it)
        users.append(QJsonObject{ { "user", it.key() }, { "role", roleName(it.value().role) } });
    return QJsonObject{ { "guest", m_guestEnabled }, { "guestRole", roleName(m_guestRole) }, { "hasAdmin", hasAdminAccount() }, { "users", users },
                        { "pins", QJsonObject{ { "operator", m_pins.contains(Operator) },
                                               { "technician", m_pins.contains(Technician) } } } };
}

/*********************************************************************
 * LightDeck Console R2: Sitzungen anzeigen und beenden (Einstellungen › Zugang)
 *********************************************************************/

QString LdcAuth::sessionId(const QString &token)
{
    return token.isEmpty() ? QString() : tokenHash(token).left(16);
}

QJsonArray LdcAuth::sessionList() const
{
    QJsonArray out;
    for (auto it = m_sessions.constBegin(); it != m_sessions.constEnd(); ++it)
        out.append(QJsonObject{ { "id", it.key().left(16) }, { "user", it.value().user }, { "role", roleName(it.value().role) },
                                { "created", it.value().created.toString(Qt::ISODate) },
                                { "lastSeen", it.value().lastSeen.toString(Qt::ISODate) } });
    return out;
}

bool LdcAuth::revokeSession(const QString &id)
{
    if (id.size() != 16)
        return false;
    for (auto it = m_sessions.begin(); it != m_sessions.end(); ++it)
    {
        if (!it.key().startsWith(id))
            continue;
        m_sessions.erase(it);
        m_basicCache.clear();
        save();
        return true;
    }
    return false;
}
