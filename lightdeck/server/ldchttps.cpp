/*
  LightDeck Console
  ldchttps.cpp – eingebautes HTTPS (ohne Caddy): eigene lokale CA, Server-Zertifikat, TLS-Port, Zertifikat-Seite

  Neue Datei für LightDeck Console (Fork von QLC+), Apache-2.0.
  Konzept: lightdeck/docs/KONZEPT-HTTPS.md

  Dateien (nur auf dem Gerät, Ordner 0700, Dateien 0600; nie in Projekt, Export, Sicherung, MCP oder Protokoll):
    ~/.qlcplus/lightdeck-tls/ca.key, ca.crt          eigene Zertifizierungsstelle (10 Jahre)
    ~/.qlcplus/lightdeck-tls/server.key, server.crt  Server-Zertifikat (397 Tage, erneuert sich 30 Tage vor Ablauf
                                                     und sobald ein Name oder eine Adresse des Geräts fehlt)
    ~/.qlcplus/lightdeck-tls/https.json              Einstellung: { enabled, port, redirect }
*/

#include <QCryptographicHash>
#include <QNetworkInterface>
#include <QJsonDocument>
#include <QJsonArray>
#include <QHostAddress>
#include <QSslSocket>
#include <QSslCipher>
#include <QSaveFile>
#include <QFileInfo>
#include <QDateTime>
#include <QSysInfo>
#include <QUuid>
#include <QRandomGenerator>
#include <QFile>
#include <QDir>
#include <QDebug>
#include <QRegularExpression>

#include "ldchttps.h"
#include "ldctlscert.h"
#include "ldcauth.h"
#include "qhttprequest.h"
#include "qhttpresponse.h"
#include "qhttpconnection.h"

#ifdef Q_OS_UNIX
#include <sys/stat.h>
#endif

#define CA_DAYS        3650
#define SERVER_DAYS    397      // Apple: höchstens 825 Tage für selbst installierte CAs, 398 für öffentliche
#define RENEW_DAYS     30       // so viele Tage vor Ablauf neu ausstellen
#define CHECK_MS       (10 * 60 * 1000)
#define MAX_FILE       (64 * 1024)

namespace
{
const QFileDevice::Permissions kOwnerRw = QFileDevice::ReadOwner | QFileDevice::WriteOwner;

void ensureDir(const QString &dir)
{
#ifdef Q_OS_UNIX
    const mode_t oldMask = ::umask(077);
#endif
    QDir().mkpath(dir);
#ifdef Q_OS_UNIX
    ::umask(oldMask);
#endif
    // eigener Ordner: immer nur für den Besitzer
    QFile::setPermissions(dir, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
}

/** Datei nur für den Besitzer schreiben (auch die Zwischendatei von QSaveFile, siehe smarthomestore.cpp) */
bool writePrivate(const QString &path, const QByteArray &data)
{
#ifdef Q_OS_UNIX
    const mode_t oldMask = ::umask(077);
#endif
    QSaveFile f(path);
    bool ok = f.open(QIODevice::WriteOnly);
    if (ok)
    {
        f.setPermissions(kOwnerRw);   // vor dem Inhalt
        ok = f.write(data) == data.size() && f.commit();
    }
#ifdef Q_OS_UNIX
    ::umask(oldMask);
#endif
    if (!ok)
        qWarning() << "[LightDeck] HTTPS: cannot write" << QFileInfo(path).fileName();
    return ok;
}

QByteArray readSmall(const QString &path)
{
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly) || f.size() > MAX_FILE)
        return QByteArray();
    // ältere/fremd angelegte Datei: Rechte nachziehen
    if (f.permissions() & (QFileDevice::ReadGroup | QFileDevice::ReadOther | QFileDevice::WriteGroup | QFileDevice::WriteOther))
        QFile::setPermissions(path, kOwnerRw);
    return f.readAll();
}

QString fingerprint(const QSslCertificate &c)
{
    if (c.isNull())
        return QString();
    return QString::fromLatin1(c.digest(QCryptographicHash::Sha256).toHex(':').toUpper());
}

/** DNS-Name aus Labels (a-z, 0-9, Bindestrich innen), höchstens 253 Zeichen */
bool validDnsName(const QString &h)
{
    if (h.isEmpty() || h.size() > 253)
        return false;
    static const QRegularExpression label(QStringLiteral("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$"));
    for (const QString &l : h.split('.'))
        if (!label.match(l).hasMatch())
            return false;
    return true;
}

QString hostName()
{
    const QString h = QSysInfo::machineHostName().trimmed().toLower();
    return validDnsName(h) ? h : QString();
}

QString normIp(const QString &ip)
{
    QHostAddress a(ip);
    if (a.isNull())
        return QString();
    a.setScopeId(QString());
    return a.toString();
}

void sendBytes(QHttpResponse *resp, int status, const QByteArray &body, const QString &type,
               const QHash<QString, QString> &headers = {})
{
    resp->setHeader("Content-Type", type);
    resp->setHeader("Cache-Control", "no-store");
    resp->setHeader("X-Content-Type-Options", "nosniff");
    for (auto it = headers.constBegin(); it != headers.constEnd(); ++it)
        resp->setHeader(it.key(), it.value());
    resp->setHeader("Content-Length", QString::number(body.size()));
    resp->writeHead(status);
    resp->end(body);
}

QSslConfiguration serverConfig(const QSslCertificate &cert, const QSslKey &key)
{
    QSslConfiguration cfg = QSslConfiguration::defaultConfiguration();
    cfg.setProtocol(QSsl::TlsV1_2OrLater);       // TLS 1.2 und 1.3; Qts Standard-Verfahren (ohne veraltete)
    cfg.setPeerVerifyMode(QSslSocket::VerifyNone);  // keine Client-Zertifikate
    cfg.setLocalCertificate(cert);
    cfg.setPrivateKey(key);
    // TLS 1.2 nur mit AEAD-Verfahren und Vorwärtsgeheimnis (ECDHE … GCM/CHACHA20), TLS 1.3 wie es ist
    QList<QSslCipher> ciphers;
    for (const QSslCipher &c : QSslConfiguration::supportedCiphers())
    {
        const QString n = c.name();
        if (n.startsWith(QLatin1String("TLS_"))
            || (n.startsWith(QLatin1String("ECDHE-")) && (n.contains(QLatin1String("GCM")) || n.contains(QLatin1String("CHACHA20")))))
            ciphers << c;
    }
    if (!ciphers.isEmpty())
        cfg.setCiphers(ciphers);
    cfg.setSslOption(QSsl::SslOptionDisableCompression, true);
    cfg.setSslOption(QSsl::SslOptionDisableLegacyRenegotiation, true);
    return cfg;
}
}

/*********************************************************************
 * TLS-Port
 *********************************************************************/

LdcTlsServer::LdcTlsServer(QObject *parent)
    : QTcpServer(parent)
{
}

int LdcTlsServer::handshakeTimeoutMs()
{
    bool ok = false;
    const int ms = qEnvironmentVariableIntValue("LDC_HTTPS_HANDSHAKE_MS", &ok);
    return ok ? qBound(200, ms, 60000) : 10000;
}

void LdcTlsServer::incomingConnection(qintptr handle)
{
    QSslSocket *s = new QSslSocket(this);
    if (!s->setSocketDescriptor(handle))
    {
        delete s;
        return;
    }
    m_sockets.removeAll(QPointer<QSslSocket>());
    const QString ip = s->peerAddress().toString();
    int sameIp = 0;
    for (const QPointer<QSslSocket> &o : std::as_const(m_sockets))
        if (o && o->property("ldcIp").toString() == ip)
            sameIp++;
    if (m_handshakes >= kMaxHandshakes || m_handshakesPerIp.value(ip) >= kMaxHandshakesPerIp
        || m_sockets.size() >= kMaxConnections || sameIp >= kMaxConnectionsPerIp)
    {
        s->abort();
        s->deleteLater();
        return;
    }
    m_sockets.append(QPointer<QSslSocket>(s));
    m_handshakes++;
    m_handshakesPerIp[ip]++;
    s->setProperty("ldcHandshake", true);
    s->setProperty("ldcIp", ip);
    s->setSslConfiguration(m_cfg);
    // während des Handshakes nur wenig puffern (vorher gibt es keine Anwendungsdaten)
    s->setReadBufferSize(64 * 1024);

    connect(s, &QSslSocket::encrypted, this, [this, s]() { handshakeFinished(s, true); });
    connect(s, &QAbstractSocket::disconnected, this, [this, s]() { handshakeFinished(s, false); });
    connect(s, &QAbstractSocket::errorOccurred, this, [this, s](QAbstractSocket::SocketError) { handshakeFinished(s, false); });
    QTimer::singleShot(handshakeTimeoutMs(), s, [this, s]() { handshakeFinished(s, false); });
    s->startServerEncryption();
}

void LdcTlsServer::handshakeFinished(QSslSocket *s, bool ok)
{
    if (!s->property("ldcHandshake").toBool())
        return;   // schon erledigt; nach dem Handshake ist QHttpConnection zuständig
    s->setProperty("ldcHandshake", false);
    m_handshakes--;
    const QString ip = s->property("ldcIp").toString();
    if (--m_handshakesPerIp[ip] <= 0)
        m_handshakesPerIp.remove(ip);

    if (!ok)
    {
        s->abort();
        s->deleteLater();
        return;
    }
    disconnect(s, nullptr, this, nullptr);
    s->setReadBufferSize(0);   // wie beim HTTP-Port; Grenzen setzt QHttpConnection

    QHttpConnection *conn = new QHttpConnection(s, this);
    connect(conn, SIGNAL(newRequest(QHttpRequest*,QHttpResponse*)), this, SIGNAL(newRequest(QHttpRequest*,QHttpResponse*)));
    connect(conn, SIGNAL(webSocketDataReady(QHttpConnection*,QString)), this, SIGNAL(webSocketDataReady(QHttpConnection*,QString)));
    connect(conn, SIGNAL(webSocketConnectionClose(QHttpConnection*)), this, SIGNAL(webSocketConnectionClose(QHttpConnection*)));
    // ohne erste Anfrage nicht ewig offen halten (belegt sonst einen der Plätze)
    connect(conn, &QHttpConnection::newRequest, s, [s]() { s->setProperty("ldcRequest", true); });
    QTimer::singleShot(kIdleBeforeRequestMs, s, [s]() { if (!s->property("ldcRequest").toBool()) s->abort(); });
    // Anfrage schon mit dem Handshake gekommen (TLS 1.3): einmal anstoßen
    if (s->bytesAvailable() > 0)
        QMetaObject::invokeMethod(conn, "parseRequest", Qt::QueuedConnection);
}

void LdcTlsServer::abortAll(int delayMs)
{
    const QList<QPointer<QSslSocket>> list = m_sockets;
    m_sockets.clear();
    // verzögert: kam „HTTPS aus“ selbst über HTTPS, geht so noch die Antwort hinaus, und die API räumt die eigene
    // Verbindung nicht mitten im Aufruf ab
    QTimer::singleShot(delayMs, this, [list]()
    {
        for (const QPointer<QSslSocket> &s : list)
            if (s)
                s->abort();
    });
}

/*********************************************************************
 * Einstellung, Zertifikate
 *********************************************************************/

LdcHttps::LdcHttps(int httpPort, QObject *parent)
    : QObject(parent)
    , m_httpPort(httpPort)
{
    bool ok = false;
    const int ms = qEnvironmentVariableIntValue("LDC_HTTPS_CHECK_MS", &ok);
    m_checkTimer.setInterval(ok ? qBound(1000, ms, CHECK_MS) : CHECK_MS);
    connect(&m_checkTimer, &QTimer::timeout, this, &LdcHttps::periodicCheck);

    loadSettings();
    if (m_enabled)
    {
        // beim Start: neue Adresse oder neuer Name → Zertifikat neu ausstellen (die CA bleibt)
        QString err;
        if (!ensureCertificates(false, false, err) || !startListening(err))
        {
            m_error = err;
            qWarning() << "[LightDeck] HTTPS:" << err;
        }
        else
            qInfo() << "[LightDeck] HTTPS on port" << m_port << "CA" << fingerprint(m_ca);
    }
}

LdcHttps::~LdcHttps()
{
    stopListening();
}

QString LdcHttps::tlsDir()
{
    const QString env = qEnvironmentVariable("LDC_TLS_DIR");
    if (!env.isEmpty())
        return env;
    // neben der Anmeldedatei (~/.qlcplus, unter Windows %USERPROFILE%\.qlcplus)
    return QFileInfo(LdcAuth::defaultFilePath()).absolutePath() + QStringLiteral("/lightdeck-tls");
}

void LdcHttps::loadSettings()
{
    const QJsonObject o = QJsonDocument::fromJson(readSmall(tlsDir() + "/https.json")).object();
    m_enabled = o.value("enabled").toBool(false);
    const int port = o.value("port").toInt(kDefaultPort);
    m_port = (port == 443 || (port >= 1024 && port <= 65535)) && port != m_httpPort ? port : kDefaultPort;
    m_redirect = o.value("redirect").toBool(false);
}

bool LdcHttps::saveSettings()
{
    ensureDir(tlsDir());
    const QJsonObject o{ { "enabled", m_enabled }, { "port", m_port }, { "redirect", m_redirect } };
    return writePrivate(tlsDir() + "/https.json", QJsonDocument(o).toJson(QJsonDocument::Indented));
}

void LdcHttps::wantedNames(QStringList &dns, QStringList &ips) const
{
    dns.clear();
    ips.clear();
    const QString host = hostName();
    if (!host.isEmpty())
    {
        dns << host;
        const QString shortName = host.section('.', 0, 0);
        if (shortName != host)
            dns << shortName;
        if (!host.endsWith(QLatin1String(".local")))
            dns << shortName + QStringLiteral(".local");
    }
    dns << QStringLiteral("localhost");
    // eigene Namen (wie die Herkunftsprüfung, siehe HTTPS.md): LDC_ALLOWED_HOSTS="licht.example.org"
    for (const QString &h : qEnvironmentVariable("LDC_ALLOWED_HOSTS").split(',', Qt::SkipEmptyParts))
        if (dns.size() < 16 && validDnsName(h.trimmed().toLower()))
            dns << h.trimmed().toLower();
    dns.removeDuplicates();

    ips << QStringLiteral("127.0.0.1") << QStringLiteral("::1");
    for (const QHostAddress &a : QNetworkInterface::allAddresses())
    {
        if (a.isLoopback() || (a.protocol() == QAbstractSocket::IPv6Protocol && a.isLinkLocal()))
            continue;   // fe80::… gilt nur mit Schnittstelle, die nicht ins Zertifikat passt
        if (a.protocol() != QAbstractSocket::IPv4Protocol && a.protocol() != QAbstractSocket::IPv6Protocol)
            continue;
        const QString n = normIp(a.toString());
        if (!n.isEmpty() && ips.size() < 32)
            ips << n;
    }
    ips.removeDuplicates();
}

bool LdcHttps::ensureCertificates(bool renewServer, bool renewCa, QString &error)
{
    if (!LdcTlsCert::available(&error))
        return false;
    const QString dir = tlsDir();
    ensureDir(dir);
    const QDateTime now = QDateTime::currentDateTimeUtc();
    const QString host = hostName().isEmpty() ? QStringLiteral("localhost") : hostName();

    // Zertifizierungsstelle: einmal erzeugen, dann behalten (sonst müssten alle Geräte sie neu installieren)
    QByteArray caKey = readSmall(dir + "/ca.key");
    QByteArray caPem = readSmall(dir + "/ca.crt");
    QSslCertificate ca(caPem, QSsl::Pem);
    const bool newCa = renewCa || caKey.isEmpty() || ca.isNull() || ca.expiryDate() < now.addDays(RENEW_DAYS);
    if (newCa)
    {
        QByteArray id(4, 0);
        for (char &b : id)
            b = char(QRandomGenerator::system()->bounded(256));
        if (!LdcTlsCert::createCa(QStringLiteral("LightDeck Console lokale CA (%1)").arg(host.left(30)),
                                  QStringLiteral("ID ") + QString::fromLatin1(id.toHex()), CA_DAYS, caKey, caPem, error))
            return false;
        if (!writePrivate(dir + "/ca.key", caKey) || !writePrivate(dir + "/ca.crt", caPem))
        {
            error = QStringLiteral("Zertifikat konnte nicht gespeichert werden");
            return false;
        }
        ca = QSslCertificate(caPem, QSsl::Pem);
        qInfo() << "[LightDeck] HTTPS: new local CA" << fingerprint(ca);
    }

    // Server-Zertifikat: neu bei Bedarf (abgelaufen, andere CA, Name/Adresse fehlt, Knopf „erneuern“)
    QByteArray keyPem = readSmall(dir + "/server.key");
    QByteArray certPem = readSmall(dir + "/server.crt");
    QSslCertificate cert(certPem, QSsl::Pem);
    QSslKey key(keyPem, QSsl::Ec, QSsl::Pem, QSsl::PrivateKey);
    QStringList dns, ips;
    wantedNames(dns, ips);

    bool need = newCa || renewServer || cert.isNull() || key.isNull() || cert.expiryDate() < now.addDays(RENEW_DAYS)
                || cert.issuerInfo(QSslCertificate::CommonName) != ca.subjectInfo(QSslCertificate::CommonName)
                || cert.issuerInfo(QSslCertificate::OrganizationalUnitName) != ca.subjectInfo(QSslCertificate::OrganizationalUnitName);
    if (!need)
    {
        const auto san = cert.subjectAlternativeNames();
        const QStringList haveDns = san.values(QSsl::DnsEntry);
        QStringList haveIps;
        for (const QString &ip : san.values(QSsl::IpAddressEntry))
            haveIps << normIp(ip);
        for (const QString &d : std::as_const(dns))
            if (!haveDns.contains(d))
                need = true;
        for (const QString &ip : std::as_const(ips))
            if (!haveIps.contains(ip))
                need = true;
    }
    if (need)
    {
        if (!LdcTlsCert::createServer(caKey, caPem, host, dns, ips, SERVER_DAYS, keyPem, certPem, error))
            return false;
        if (!writePrivate(dir + "/server.key", keyPem) || !writePrivate(dir + "/server.crt", certPem))
        {
            error = QStringLiteral("Zertifikat konnte nicht gespeichert werden");
            return false;
        }
        cert = QSslCertificate(certPem, QSsl::Pem);
        key = QSslKey(keyPem, QSsl::Ec, QSsl::Pem, QSsl::PrivateKey);
        qInfo() << "[LightDeck] HTTPS: server certificate issued for" << dns.join(' ') << ips.join(' ');
    }
    if (cert.isNull() || key.isNull())
    {
        error = QStringLiteral("Zertifikat oder Schlüssel nicht lesbar");
        return false;
    }
    m_ca = ca;
    m_cert = cert;
    m_key = key;
    return true;
}

bool LdcHttps::startListening(QString &error)
{
    if (!QSslSocket::supportsSsl())
    {
        error = QStringLiteral("TLS ist auf diesem Gerät nicht verfügbar (Qt-TLS-Backend oder OpenSSL fehlt)");
        return false;
    }
    if (m_server == nullptr)
    {
        m_server = new LdcTlsServer(this);
        connect(m_server, &LdcTlsServer::newRequest, this, &LdcHttps::newRequest);
        connect(m_server, &LdcTlsServer::webSocketDataReady, this, &LdcHttps::webSocketDataReady);
        connect(m_server, &LdcTlsServer::webSocketConnectionClose, this, &LdcHttps::webSocketConnectionClose);
    }
    m_server->setConfiguration(serverConfig(m_cert, m_key));
    if (!m_server->isListening() && !m_server->listen(QHostAddress::Any, quint16(m_port)))
    {
        if (m_server->serverError() == QAbstractSocket::SocketAccessError)
            error = QStringLiteral("Port %1 darf LightDeck nicht öffnen (Ports unter 1024 brauchen eine Berechtigung, am Pi: lightdeck-update --https-443). Anderen Port wählen, z. B. 9443.").arg(m_port);
        else if (m_server->serverError() == QAbstractSocket::AddressInUseError)
            error = QStringLiteral("Port %1 ist schon belegt. Bitte einen anderen Port wählen.").arg(m_port);
        else
            error = QStringLiteral("Port %1: %2").arg(m_port).arg(m_server->errorString());
        return false;
    }
    m_checkTimer.start();
    return true;
}

void LdcHttps::stopListening()
{
    m_checkTimer.stop();
    if (m_server)
    {
        m_server->close();
        m_server->abortAll(300);
    }
}

void LdcHttps::periodicCheck()
{
    if (!m_enabled || !m_server || !m_server->isListening())
        return;
    const QString before = fingerprint(m_cert);
    QString err;
    if (!ensureCertificates(false, false, err))
    {
        qWarning() << "[LightDeck] HTTPS:" << err;
        return;
    }
    if (fingerprint(m_cert) != before)
        m_server->setConfiguration(serverConfig(m_cert, m_key));   // gilt für neue Verbindungen
}

/*********************************************************************
 * Auskunft
 *********************************************************************/

QJsonObject LdcHttps::status() const
{
    QString err;
    const bool crypto = LdcTlsCert::available(&err);
    const bool tls = QSslSocket::supportsSsl();
    if (crypto && !tls)
        err = QStringLiteral("TLS ist auf diesem Gerät nicht verfügbar (Qt-TLS-Backend oder OpenSSL fehlt)");
    QJsonObject o{ { "available", crypto && tls }, { "enabled", m_enabled }, { "port", m_port }, { "httpPort", m_httpPort },
                   { "redirect", m_redirect }, { "listening", m_server != nullptr && m_server->isListening() },
                   { "error", m_error.isEmpty() ? QJsonValue() : QJsonValue(m_error) },
                   { "unavailableReason", crypto && tls ? QJsonValue() : QJsonValue(err) },
                   { "openssl", LdcTlsCert::version() }, { "page", "/zertifikat" } };
    if (!m_ca.isNull())
        o.insert("ca", QJsonObject{ { "name", m_ca.subjectInfo(QSslCertificate::CommonName).join(' ') },
                                    { "fingerprint", fingerprint(m_ca) },
                                    { "notAfter", m_ca.expiryDate().toString(Qt::ISODate) } });
    if (!m_cert.isNull())
    {
        const auto san = m_cert.subjectAlternativeNames();
        QJsonArray ips;
        for (const QString &ip : san.values(QSsl::IpAddressEntry))
            ips.append(normIp(ip));
        o.insert("cert", QJsonObject{ { "notAfter", m_cert.expiryDate().toString(Qt::ISODate) },
                                      { "dns", QJsonArray::fromStringList(san.values(QSsl::DnsEntry)) },
                                      { "ips", ips } });
    }
    return o;
}

QJsonObject LdcHttps::publicInfo() const
{
    const bool on = m_enabled && m_server != nullptr && m_server->isListening() && !m_ca.isNull();
    QJsonObject o{ { "enabled", on }, { "port", m_port }, { "httpPort", m_httpPort } };
    if (on)
    {
        const QJsonObject st = status();
        o.insert("fingerprint", fingerprint(m_ca));
        o.insert("name", st.value("ca").toObject().value("name"));
        o.insert("notAfter", st.value("ca").toObject().value("notAfter"));
        o.insert("dns", st.value("cert").toObject().value("dns"));
        o.insert("ips", st.value("cert").toObject().value("ips"));
    }
    return o;
}

/** iPhone/iPad: Konfigurationsprofil mit dem CA-Zertifikat (unsigniert; iOS zeigt „Nicht überprüft“) */
QByteArray LdcHttps::mobileConfig() const
{
    const QString fp = fingerprint(m_ca).remove(':');
    const QUuid ns(QStringLiteral("{6b2f3c1e-7a51-4c1d-9a0e-1d5c3f0b8e21}"));
    const QString outer = QUuid::createUuidV5(ns, fp + "/profile").toString(QUuid::WithoutBraces).toUpper();
    const QString inner = QUuid::createUuidV5(ns, fp + "/root").toString(QUuid::WithoutBraces).toUpper();
    QString name = m_ca.subjectInfo(QSslCertificate::CommonName).join(' ').toHtmlEscaped();
    const QByteArray der = m_ca.toDer().toBase64();
    QString xml = QStringLiteral(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        "<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n"
        "<plist version=\"1.0\"><dict>\n"
        "<key>PayloadContent</key><array><dict>\n"
        "<key>PayloadCertificateFileName</key><string>lightdeck-ca.crt</string>\n"
        "<key>PayloadContent</key><data>%1</data>\n"
        "<key>PayloadDisplayName</key><string>%2</string>\n"
        "<key>PayloadIdentifier</key><string>local.lightdeck.ca.%3</string>\n"
        "<key>PayloadType</key><string>com.apple.security.root</string>\n"
        "<key>PayloadUUID</key><string>%4</string>\n"
        "<key>PayloadVersion</key><integer>1</integer>\n"
        "</dict></array>\n"
        "<key>PayloadDisplayName</key><string>%2</string>\n"
        "<key>PayloadIdentifier</key><string>local.lightdeck.profile.%3</string>\n"
        "<key>PayloadType</key><string>Configuration</string>\n"
        "<key>PayloadUUID</key><string>%5</string>\n"
        "<key>PayloadVersion</key><integer>1</integer>\n"
        "</dict></plist>\n")
        .arg(QString::fromLatin1(der), name, fp.left(16), inner, outer);
    return xml.toUtf8();
}

/*********************************************************************
 * HTTP: /zertifikat…, Umleitung
 *********************************************************************/

bool LdcHttps::handleHttp(const QHttpRequest *req, QHttpResponse *resp)
{
    const QString path = req->url().path();
    const QString method = req->methodString();
    const bool get = method == QLatin1String("HTTP_GET") || method == QLatin1String("HTTP_HEAD");

    if (path == QLatin1String("/zertifikat") || path == QLatin1String("/zertifikat/") || path == QLatin1String("/app/zertifikat"))
    {
        resp->setHeader("Location", "/app/zertifikat.html");
        resp->setHeader("Content-Length", "0");
        resp->writeHead(302);
        resp->end();
        return true;
    }
    if (path.startsWith(QLatin1String("/zertifikat/")))
    {
        // nur unter lokalen Namen (wie die Herkunftsprüfung): eine fremde Webseite soll per DNS-Rebinding nichts auslesen
        static const QRegularExpression hostPortRx(QStringLiteral("^(\\[[0-9a-fA-F:.]+\\]|[A-Za-z0-9.-]+)(:\\d{1,5})?$"));
        const QRegularExpressionMatch hm = hostPortRx.match(req->header("host").trimmed());
        const QString h = hm.hasMatch() ? hm.captured(1) : QString();
        if (!hm.hasMatch() || !LdcAuth::hostLooksLocal(h.startsWith('[') ? h.mid(1, h.size() - 2) : h))
        {
            sendBytes(resp, 403, "403 Forbidden", "text/plain");
            return true;
        }
        if (!get)
        {
            sendBytes(resp, 405, "nur GET", "text/plain; charset=utf-8");
            return true;
        }
        const QString file = path.mid(12);
        if (file == QLatin1String("ping"))   // Test der Seite: kommt die Verbindung über HTTPS zustande?
        {
            sendBytes(resp, 200, "ok", "text/plain", { { "Access-Control-Allow-Origin", "*" } });
            return true;
        }
        if (file == QLatin1String("info"))
        {
            sendBytes(resp, 200, QJsonDocument(publicInfo()).toJson(QJsonDocument::Compact), "application/json; charset=utf-8");
            return true;
        }
        // nur das öffentliche CA-Zertifikat, nie ein Schlüssel; nur solange HTTPS an ist
        if (!publicInfo().value("enabled").toBool())
        {
            sendBytes(resp, 404, "HTTPS ist aus", "text/plain; charset=utf-8");
            return true;
        }
        if (file == QLatin1String("ca.crt"))
            sendBytes(resp, 200, m_ca.toDer(), "application/x-x509-ca-cert",
                      { { "Content-Disposition", "attachment; filename=\"lightdeck-ca.crt\"" } });
        else if (file == QLatin1String("ca.pem"))
            sendBytes(resp, 200, m_ca.toPem(), "application/x-pem-file",
                      { { "Content-Disposition", "attachment; filename=\"lightdeck-ca.pem\"" } });
        else if (file == QLatin1String("ca.mobileconfig"))
            sendBytes(resp, 200, mobileConfig(), "application/x-apple-aspen-config");   // inline: Safari bietet die Installation an
        else
            sendBytes(resp, 404, "404 Not found", "text/plain");
        return true;
    }

    // Umleitung HTTP → HTTPS: nur Seitenaufrufe im Browser (GET ohne WebSocket). API, MCP, Downloads und die
    // Zertifikat-Seite bleiben über HTTP erreichbar – Geräte müssen die CA zuerst ohne HTTPS holen können.
    if (!m_enabled || !m_redirect || m_server == nullptr || !m_server->isListening() || !get || req->isSecure()
        || !req->header("upgrade").isEmpty())
        return false;
    const bool page = path == QLatin1String("/") || path == QLatin1String("/app") || path == QLatin1String("/app/")
                      || path == QLatin1String("/simpleDesk") || path == QLatin1String("/config")
                      || (path.endsWith(QLatin1String(".html")) && !path.startsWith(QLatin1String("/app/zertifikat")));
    if (!page)
        return false;
    // Ziel nur aus einem lokalen Namen bilden (Host-Kopf geprüft, kein offener Umleiter)
    static const QRegularExpression hostRx(QStringLiteral("^(\\[[0-9a-fA-F:.]+\\]|[A-Za-z0-9.-]+)(:\\d{1,5})?$"));
    const QRegularExpressionMatch m = hostRx.match(req->header("host").trimmed());
    if (!m.hasMatch())
        return false;
    const QString host = m.captured(1);
    const QString bare = host.startsWith('[') ? host.mid(1, host.size() - 2) : host;
    if (!LdcAuth::hostLooksLocal(bare))
        return false;
    // am Gerät selbst (Kiosk, Browser am Pi über localhost) nicht umleiten: dessen Browser kennt die CA meist nicht
    const QHostAddress local(bare);
    if (bare == QLatin1String("localhost") || local.isLoopback() || QHostAddress(req->remoteAddress()).isLoopback())
        return false;
    const QString query = req->url().query(QUrl::FullyEncoded);
    const QString target = QStringLiteral("https://%1:%2%3%4").arg(host).arg(m_port)
                           .arg(QString::fromLatin1(req->url().path(QUrl::FullyEncoded).toLatin1()))
                           .arg(query.isEmpty() ? QString() : QStringLiteral("?") + query);
    resp->setHeader("Location", target);
    resp->setHeader("Cache-Control", "no-store");
    resp->setHeader("Content-Length", "0");
    resp->writeHead(302);
    resp->end();
    return true;
}

/*********************************************************************
 * API v2
 *********************************************************************/

QJsonValue LdcHttps::dispatchApi(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };

    if (method == QLatin1String("https.status"))
        return status();

    if (method == QLatin1String("https.ca"))
    {
        QSslCertificate ca = m_ca;
        if (ca.isNull())
            ca = QSslCertificate(readSmall(tlsDir() + "/ca.crt"), QSsl::Pem);
        if (ca.isNull())
            return fail("unavailable", "Noch keine Zertifizierungsstelle – erst HTTPS einschalten");
        return QJsonObject{ { "pem", QString::fromLatin1(ca.toPem()) }, { "fingerprint", fingerprint(ca) },
                            { "name", ca.subjectInfo(QSslCertificate::CommonName).join(' ') },
                            { "notAfter", ca.expiryDate().toString(Qt::ISODate) } };
    }

    if (method == QLatin1String("https.enable"))
    {
        if (!params.value("on").isBool())
            return fail("invalid", "„on“ (true oder false) fehlt");
        const bool on = params.value("on").toBool();
        int port = m_port;
        if (params.contains("port"))
        {
            const QJsonValue v = params.value("port");
            const double d = v.toDouble(-1);
            if (!v.isDouble() || d != double(qint64(d)) || !(d == 443 || (d >= 1024 && d <= 65535)))
                return fail("invalid", "Port ungültig: erlaubt sind 443 und 1024–65535");
            port = int(d);
        }
        if (port == m_httpPort)
            return fail("invalid", QStringLiteral("Port %1 nutzt schon HTTP – bitte einen anderen wählen").arg(port));
        bool redirect = m_redirect;
        if (params.contains("redirect"))
        {
            if (!params.value("redirect").isBool())
                return fail("invalid", "„redirect“ muss true oder false sein");
            redirect = params.value("redirect").toBool();
        }

        if (!on)
        {
            stopListening();
            m_enabled = false;
            m_port = port;
            m_redirect = redirect;
            m_error.clear();
            saveSettings();
            qInfo() << "[LightDeck] HTTPS off";
            return status();
        }

        QString err;
        if (!QSslSocket::supportsSsl())
            return fail("unavailable", "TLS ist auf diesem Gerät nicht verfügbar (Qt-TLS-Backend oder OpenSSL fehlt)");
        if (!ensureCertificates(false, false, err))
            return fail("failed", err);
        const bool wasListening = m_server && m_server->isListening();
        if (!wasListening || port != m_port)
        {
            const int oldPort = m_port;
            stopListening();
            m_port = port;
            if (!startListening(err))
            {
                m_port = oldPort;
                QString ignore;
                if (wasListening)
                    startListening(ignore);
                return fail("failed", err);
            }
        }
        else
            m_server->setConfiguration(serverConfig(m_cert, m_key));
        m_enabled = true;
        m_redirect = redirect;
        m_error.clear();
        saveSettings();
        qInfo() << "[LightDeck] HTTPS on port" << m_port << "CA" << fingerprint(m_ca);
        return status();
    }

    if (method == QLatin1String("https.renew"))
    {
        if (params.contains("ca") && !params.value("ca").isBool())
            return fail("invalid", "„ca“ muss true oder false sein");
        if (!m_enabled)
            return fail("invalid", "HTTPS ist aus – erst einschalten");
        QString err;
        if (!ensureCertificates(true, params.value("ca").toBool(false), err))
            return fail("failed", err);
        if (m_server)
            m_server->setConfiguration(serverConfig(m_cert, m_key));
        return status();
    }

    return fail("unknown", QStringLiteral("unbekannte Methode %1").arg(method));
}
