/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  huebackend.cpp – Philips Hue über die Entertainment-API (CLIP v2 + DTLS-Stream) für den Ausgang „Smart Home“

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

#include <QSslPreSharedKeyAuthenticator>
#include <QNetworkAccessManager>
#include <QRegularExpression>
#include <QSslConfiguration>
#include <QCryptographicHash>
#include <QNetworkReply>
#include <QSslCertificate>
#include <QJsonObject>
#include <QJsonArray>
#include <QSslSocket>
#include <QSslCipher>
#include <QUdpSocket>
#include <QSysInfo>
#include <QSet>
#include <QDtls>
#include <QDebug>
#include <memory>

#include "smarthomestore.h"
#include "smarthomemdns.h"
#include "huebackend.h"

namespace
{
    const char *kPskCipher = "PSK-AES128-GCM-SHA256";   // TLS_PSK_WITH_AES_128_GCM_SHA256
    const int kKeepAliveMs = 200;    // unveränderte Farben trotzdem wiederholen (UDP; Bridge beendet nach ~10 s ohne Daten)
    const int kMaxChannels = 20;     // je HueStream-Nachricht und je Entertainment-Bereich
    const int kMaxAreas = 64;        // Entertainment-Bereiche, die LightDeck von einer Bridge übernimmt

    QString stateName(HueBackend::StreamState s)
    {
        switch (s)
        {
            case HueBackend::Starting: return QStringLiteral("starting");
            case HueBackend::Handshake: return QStringLiteral("handshake");
            case HueBackend::Streaming: return QStringLiteral("streaming");
            case HueBackend::Stopping: return QStringLiteral("stopping");
            case HueBackend::Failed: return QStringLiteral("error");
            default: return QStringLiteral("idle");
        }
    }

    QString firstError(const QJsonDocument &doc)
    {
        if (doc.isArray())
            return doc.array().first().toObject().value("error").toObject().value("description").toString().left(200);
        return doc.object().value("errors").toArray().at(0).toObject().value("description").toString().left(200);
    }
}

HueBackend::HueBackend(SmartHomeStore *store, QObject *parent)
    : SmartHomeBackend(parent)
    , m_store(store)
{
    m_retryTimer.setSingleShot(true);
    connect(&m_retryTimer, &QTimer::timeout, this, [this]()
    {
        if (m_wanted && m_state == Failed)
            startStream();
    });
    m_handshakeTimer.setSingleShot(true);
    connect(&m_handshakeTimer, &QTimer::timeout, this, [this]()
    {
        if (m_state != Handshake)
            return;
        // Angaben für die Fehlersuche: kam überhaupt etwas von der Bridge zurück?
        const QString detail = QStringLiteral("timeout, %1 packets received, %2").arg(m_rxPackets)
                                   .arg(m_dtls ? m_dtls->dtlsErrorString() : QString());
        closeDtls(true);
        setError(QStringLiteral("dtls"), detail);
        scheduleRetry();
    });
    loadConfig();
}

HueBackend::~HueBackend()
{
    // Programmende: Stream beenden (die Bridge gibt die Lampen sonst nach ~10 s ohne Daten selbst frei)
    m_wanted = false;
    closeDtls(false);
}

/*********************************************************************
 * Hilfsfunktionen (ohne Zustand)
 *********************************************************************/

bool HueBackend::dtlsSupported()
{
    static int cached = -1;
    if (cached < 0)
    {
        bool ok = QSslSocket::supportsSsl() && !QSslCipher(QString::fromLatin1(kPskCipher)).isNull();
#if QT_VERSION >= QT_VERSION_CHECK(6, 1, 0)
        // nur das OpenSSL-Backend von Qt kann DTLS (Windows: Schannel kann es nicht → OpenSSL-DLLs liegen dem Installer bei)
        ok = ok && QSslSocket::activeBackend() == QLatin1String("openssl");
#endif
        cached = ok ? 1 : 0;
    }
    return cached == 1;
}

QByteArray HueBackend::buildFrame(const QByteArray &configId, quint8 sequence, const QMap<int, SmartHomeXyb> &colors)
{
    QByteArray f;
    f.reserve(52 + 7 * qMin(int(colors.size()), kMaxChannels));
    f.append("HueStream", 9);
    f.append(char(0x02));          // Version 2.0
    f.append(char(0x00));
    f.append(char(sequence));      // Sequenz (wird von der Bridge ignoriert)
    f.append(char(0x00));          // reserviert
    f.append(char(0x00));
    f.append(char(0x01));          // Farbraum: 0x00 RGB, 0x01 xy + Helligkeit
    f.append(char(0x00));          // reserviert
    f.append(configId.left(36).leftJustified(36, '\0'));   // ID des Entertainment-Bereichs (UUID, 36 Zeichen)
    int n = 0;
    for (auto it = colors.constBegin(); it != colors.constEnd() && n < kMaxChannels; ++it, ++n)
    {
        f.append(char(quint8(it.key())));
        for (double v : { it.value().x, it.value().y, it.value().bri })
        {
            const quint16 w = SmartHomeColor::to16(v);
            f.append(char(w >> 8));
            f.append(char(w & 0xFF));
        }
    }
    return f;
}

bool HueBackend::testMode()
{
    // nur für die Tests mit der Hue-Attrappe (lightdeck/tests/huemock.mjs): Loopback, andere Ports, Umleitungen
    return qEnvironmentVariable("LDC_SMARTHOME_TEST") == QLatin1String("1");
}

bool HueBackend::isAreaId(const QString &id)
{
    static const QRegularExpression rx(QStringLiteral("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"));
    return rx.match(id).hasMatch();
}

bool HueBackend::isLocalAddress(const QHostAddress &a)
{
    if (a.isNull())
        return false;
    if (a.isLoopback())
        return testMode();
    bool v4 = false;
    const quint32 ip = a.toIPv4Address(&v4);
    if (v4)
    {
        const QHostAddress h(ip);
        return h.isInSubnet(QHostAddress(QStringLiteral("10.0.0.0")), 8) || h.isInSubnet(QHostAddress(QStringLiteral("172.16.0.0")), 12)
               || h.isInSubnet(QHostAddress(QStringLiteral("192.168.0.0")), 16) || h.isInSubnet(QHostAddress(QStringLiteral("169.254.0.0")), 16);
    }
    return a.isLinkLocal() || a.isUniqueLocalUnicast();
}

bool HueBackend::parseAddress(const QString &text, QHostAddress &host, quint16 &port) const
{
    QString t = text.trimmed();
    port = 443;
    // IPv6 in Klammern, IPv4 mit optionalem :Port
    static const QRegularExpression rx(QStringLiteral("^(?:\\[([0-9a-fA-F:.]+)\\]|([0-9.]+))(?::(\\d{1,5}))?$"));
    const QRegularExpressionMatch m = rx.match(t);
    if (!m.hasMatch())
        return false;
    host = QHostAddress(m.captured(1).isEmpty() ? m.captured(2) : m.captured(1));
    if (!m.captured(3).isEmpty())
    {
        const uint p = m.captured(3).toUInt();
        if (p == 0 || p > 65535 || (p != 443 && !testMode()))   // die Bridge spricht HTTPS nur auf 443
            return false;
        port = quint16(p);
    }
    return isLocalAddress(host);
}

/*********************************************************************
 * Einstellungen
 *********************************************************************/

void HueBackend::loadConfig()
{
    const QJsonObject o = m_store->section(QStringLiteral("hue"));
    m_address = o.value("address").toString();
    m_bridgeId = o.value("bridgeId").toString();
    m_bridgeName = o.value("bridgeName").toString();
    m_user = o.value("user").toString();
    m_clientKey = o.value("clientKey").toString();
    m_pin = QByteArray::fromHex(o.value("pin").toString().toLatin1());
    m_areaId = isAreaId(o.value("areaId").toString()) ? o.value("areaId").toString() : QString();
    m_areaName = o.value("areaName").toString();
    if (!m_user.isEmpty() && !m_areaId.isEmpty())
        QTimer::singleShot(0, this, &HueBackend::refreshAreas);
}

void HueBackend::saveConfig()
{
    QJsonObject o;
    auto put = [&o](const char *k, const QString &v) { if (!v.isEmpty()) o.insert(QLatin1String(k), v); };
    put("address", m_address);
    put("bridgeId", m_bridgeId);
    put("bridgeName", m_bridgeName);
    put("user", m_user);
    put("clientKey", m_clientKey);
    put("pin", QString::fromLatin1(m_pin.toHex()));
    put("areaId", m_areaId);
    put("areaName", m_areaName);
    m_store->setSection(QStringLiteral("hue"), o);
}

/*********************************************************************
 * Zustand
 *********************************************************************/

QVariantMap HueBackend::status() const
{
    // NIE m_user / m_clientKey hier eintragen – das geht bis in den Browser
    QVariantMap area;
    if (!m_areaId.isEmpty())
        area = QVariantMap{ { "id", m_areaId }, { "name", m_areaName } };
    return QVariantMap{
        { "id", id() }, { "name", name() },
        { "dtls", dtlsSupported() },
        { "paired", !m_user.isEmpty() && !m_clientKey.isEmpty() },
        { "address", m_address }, { "bridgeId", m_bridgeId }, { "bridgeName", m_bridgeName },
        { "certPinned", !m_pin.isEmpty() },
        { "pairing", m_pairing }, { "pairResult", m_pairResult },
        { "discovering", m_mdns && m_mdns->isRunning() }, { "found", m_found },
        { "loadingAreas", m_loadingAreas }, { "areas", m_areas }, { "area", area },
        { "ready", isReady() },
        { "state", stateName(m_state) }, { "error", m_error }, { "errorDetail", m_errorDetail },
        { "frames", m_frames },
        { "streamingMs", m_state == Streaming && m_streamSince.isValid() ? m_streamSince.elapsed() : 0 },
    };
}

bool HueBackend::isReady() const
{
    return !m_user.isEmpty() && !m_clientKey.isEmpty() && !m_areaId.isEmpty() && !m_address.isEmpty();
}

QVariantList HueBackend::lamps() const
{
    for (const QVariant &a : m_areas)
        if (a.toMap().value("id").toString() == m_areaId)
            return a.toMap().value("channels").toList();
    return QVariantList();
}

void HueBackend::setState(StreamState s)
{
    if (m_state == s)
        return;
    m_state = s;
    emit changed();
}

void HueBackend::setError(const QString &code, const QString &detail)
{
    m_error = code;
    m_errorDetail = detail.left(200);
    if (m_state != Idle)
        m_state = Failed;
    qWarning() << "[Smart Home] Hue:" << code << detail;
    emit changed();
}

void HueBackend::scheduleRetry()
{
    if (!m_wanted)
    {
        setState(Idle);
        return;
    }
    m_attempts++;
    m_retryTimer.start(qMin(30000, 3000 * m_attempts));
}

/*********************************************************************
 * Einrichten
 *********************************************************************/

QVariantMap HueBackend::command(const QString &cmd, const QVariantMap &params)
{
    if (cmd == QLatin1String("discover"))
    {
        if (m_mdns == nullptr)
        {
            m_mdns = new SmartHomeMdnsBrowser(this);
            connect(m_mdns, &SmartHomeMdnsBrowser::finished, this, &HueBackend::slotDiscoverFinished);
        }
        if (!m_mdns->isRunning())
        {
            m_found.clear();
            m_mdns->start(QStringLiteral("_hue._tcp.local"), qEnvironmentVariableIntValue("LDC_SMARTHOME_MDNS_MS") > 0
                                                                 ? qEnvironmentVariableIntValue("LDC_SMARTHOME_MDNS_MS") : 3000);
            emit changed();
        }
        return QVariantMap();
    }
    if (cmd == QLatin1String("pair"))
    {
        QHostAddress host;
        quint16 port;
        const QString address = params.value("address").toString().trimmed();
        if (!parseAddress(address, host, port))
            return QVariantMap{ { "error", "address" } };
        if (m_pairing)
            return QVariantMap{ { "error", "busy" } };
        // Bridge-ID/-Name erst bei gelungener Kopplung übernehmen (pair())
        pair(address, params.value("bridgeId").toString().left(40), params.value("bridgeName").toString().left(60));
        return QVariantMap();
    }
    if (cmd == QLatin1String("forget"))
    {
        release();
        m_user.clear();
        m_clientKey.clear();
        m_pin.clear();
        m_areaId.clear();
        m_areaName.clear();
        m_areas.clear();
        m_pairResult.clear();
        m_error.clear();
        m_errorDetail.clear();
        if (m_net)
            m_net->clearConnectionCache();
        saveConfig();
        emit changed();
        return QVariantMap();
    }
    if (cmd == QLatin1String("areas"))
    {
        if (m_user.isEmpty())
            return QVariantMap{ { "error", "notpaired" } };
        refreshAreas();
        return QVariantMap();
    }
    if (cmd == QLatin1String("area"))
    {
        const QString id = params.value("id").toString();
        QString name;
        bool found = false;
        for (const QVariant &a : std::as_const(m_areas))
            if (a.toMap().value("id").toString() == id)
            {
                found = true;
                name = a.toMap().value("name").toString();
            }
        if (!found)
            return QVariantMap{ { "error", "notfound" } };
        if (id != m_areaId)
        {
            const bool wanted = m_wanted;
            release();
            m_areaId = id;
            m_areaName = name;
            saveConfig();
            if (wanted)
                acquire();
        }
        emit changed();
        return QVariantMap();
    }
    return QVariantMap{ { "error", "unknown" } };
}

void HueBackend::slotDiscoverFinished()
{
    m_found.clear();
    for (const SmartHomeMdns::Service &s : m_mdns->results())
    {
        if (!isLocalAddress(s.address))
            continue;
        const bool v6 = s.address.protocol() == QAbstractSocket::IPv6Protocol;
        QString addr = v6 ? QStringLiteral("[%1]").arg(s.address.toString()) : s.address.toString();
        if (s.port != 0 && s.port != 443)
            addr += QStringLiteral(":%1").arg(s.port);
        m_found.append(QVariantMap{ { "address", addr }, { "id", s.txt.value("bridgeid").left(40) },
                                    { "name", s.instance.section('.', 0, 0).left(60) } });
    }
    emit changed();
}

void HueBackend::rest(const QByteArray &verb, const QString &path, const QJsonDocument &body, RestDone done)
{
    // nur an die gekoppelte Bridge und nur mit ihrem gemerkten Zertifikat
    QHostAddress host;
    quint16 port;
    if (m_pin.isEmpty() || !parseAddress(m_address, host, port))
    {
        const QString err = m_pin.isEmpty() ? QStringLiteral("cert") : QStringLiteral("address");
        QTimer::singleShot(0, this, [done, err]() { done(0, QJsonDocument(), err); });
        return;
    }
    if (m_net == nullptr)
        m_net = new QNetworkAccessManager(this);
    QNetworkReply *reply = send(m_net, host, port, verb, path, body, true);
    const QByteArray pin = m_pin;
    // Zertifikat der Bridge: genau das beim Koppeln gemerkte verlangen. Fehler (Hersteller-CA, Name = Bridge-ID statt IP) werden
    // nur für diese Antwort übergangen, wenn der Fingerabdruck stimmt. Zusätzlich prüft finished() jede Antwort – auch über eine
    // wiederverwendete Verbindung (dort meldet Qt weder sslErrors noch encrypted).
    connect(reply, &QNetworkReply::sslErrors, this, [reply, pin](const QList<QSslError> &errors)
    {
        if (reply->sslConfiguration().peerCertificate().digest(QCryptographicHash::Sha256) == pin)
            reply->ignoreSslErrors(errors);
    });
    connect(reply, &QNetworkReply::finished, this, [reply, done, pin]()
    {
        reply->deleteLater();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QSslCertificate peer = reply->sslConfiguration().peerCertificate();
        if (reply->property("ldcTimeout").toBool())
        {
            done(0, QJsonDocument(), QStringLiteral("unreachable"));
            return;
        }
        if ((status != 0 || reply->error() == QNetworkReply::SslHandshakeFailedError)
            && (peer.isNull() || peer.digest(QCryptographicHash::Sha256) != pin))
        {
            done(status, QJsonDocument(), QStringLiteral("cert"));   // Daten verwerfen
            return;
        }
        if (status == 0)
        {
            done(0, QJsonDocument(), QStringLiteral("unreachable"));
            return;
        }
        done(status, QJsonDocument::fromJson(reply->read(2 * 1024 * 1024)), QString());
    });
}

QNetworkReply *HueBackend::send(QNetworkAccessManager *net, const QHostAddress &host, quint16 port, const QByteArray &verb,
                                const QString &path, const QJsonDocument &body, bool withKey)
{
    QUrl url;
    url.setScheme(QStringLiteral("https"));
    url.setHost(host.toString());
    url.setPort(port);
    url.setPath(path);
    QNetworkRequest req(url);
    req.setTransferTimeout(8000);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::ManualRedirectPolicy);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    if (withKey && !m_user.isEmpty())
        req.setRawHeader("hue-application-key", m_user.toUtf8());
    QNetworkReply *reply = net->sendCustomRequest(req, verb, body.isNull() ? QByteArray() : body.toJson(QJsonDocument::Compact));
    // ein Gerät im Netz könnte endlos oder tröpfchenweise senden: höchstens 4 MB und insgesamt höchstens 12 s
    connect(reply, &QNetworkReply::downloadProgress, reply, [reply](qint64 got, qint64) { if (got > 4 * 1024 * 1024) reply->abort(); });
    QTimer::singleShot(12000, reply, [reply]()
    {
        if (reply->isRunning())
        {
            reply->setProperty("ldcTimeout", true);
            reply->abort();
        }
    });
    return reply;
}

void HueBackend::pair(const QString &address, const QString &bridgeId, const QString &bridgeName)
{
    // Bis die Kopplung gelingt, ändert sich nichts am gespeicherten Zustand (Adresse, Schlüssel, Zertifikat, Stream).
    // Eigener, kurzlebiger Netzzugang: die hier (ohne Zertifikatsprüfung) geöffnete Verbindung kann nie für Anfragen mit dem
    // Schlüssel wiederverwendet werden.
    QHostAddress host;
    quint16 port;
    if (!parseAddress(address, host, port))
        return;
    m_pairing = true;
    m_pairResult.clear();
    emit changed();
    auto *net = new QNetworkAccessManager(this);
    const QString device = QSysInfo::machineHostName().left(19).replace(QRegularExpression(QStringLiteral("[^A-Za-z0-9_-]")), QStringLiteral("_"));
    const QJsonObject body{ { "devicetype", QStringLiteral("lightdeck_console#") + (device.isEmpty() ? QStringLiteral("server") : device) },
                            { "generateclientkey", true } };
    QNetworkReply *reply = send(net, host, port, "POST", QStringLiteral("/api"), QJsonDocument(body), false);
    auto seen = std::make_shared<QByteArray>();
    auto bad = std::make_shared<bool>(false);
    connect(reply, &QNetworkReply::sslErrors, this, [reply, seen, bad](const QList<QSslError> &errors)
    {
        // erste Begegnung (wie SSH): Hersteller-CA bzw. selbst signiert, Name = Bridge-ID – andere Fehler nicht hinnehmen
        static const QList<QSslError::SslError> expected = {
            QSslError::SelfSignedCertificate, QSslError::SelfSignedCertificateInChain, QSslError::UnableToGetLocalIssuerCertificate,
            QSslError::UnableToGetIssuerCertificate, QSslError::UnableToVerifyFirstCertificate, QSslError::CertificateUntrusted,
            QSslError::HostNameMismatch, QSslError::CertificateNotYetValid, QSslError::CertificateExpired };
        for (const QSslError &e : errors)
            if (!expected.contains(e.error()))
            {
                *bad = true;
                return;
            }
        *seen = reply->sslConfiguration().peerCertificate().digest(QCryptographicHash::Sha256);
        reply->ignoreSslErrors(errors);
    });
    connect(reply, &QNetworkReply::finished, this, [this, reply, net, seen, bad, address, bridgeId, bridgeName]()
    {
        reply->deleteLater();
        net->deleteLater();
        m_pairing = false;
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QByteArray fp = reply->sslConfiguration().peerCertificate().digest(QCryptographicHash::Sha256);
        const QJsonDocument doc = status ? QJsonDocument::fromJson(reply->read(256 * 1024)) : QJsonDocument();
        const QJsonObject o = doc.array().first().toObject();
        static const QRegularExpression userRx(QStringLiteral("^[A-Za-z0-9_-]{16,80}$")), keyRx(QStringLiteral("^[0-9A-Fa-f]{32}$"));
        const QString user = o.value("success").toObject().value("username").toString();
        const QString key = o.value("success").toObject().value("clientkey").toString();
        if (*bad || (status == 0 && reply->error() == QNetworkReply::SslHandshakeFailedError) || (status && fp.isEmpty()))
            m_pairResult = QStringLiteral("cert");
        else if (status == 0)
            m_pairResult = QStringLiteral("unreachable");
        else if (o.contains("error"))
        {
            m_pairResult = o.value("error").toObject().value("type").toInt() == 101 ? QStringLiteral("link") : QStringLiteral("error");
            m_errorDetail = firstError(doc);
        }
        else if (userRx.match(user).hasMatch() && keyRx.match(key).hasMatch())
        {
            // erst jetzt: alter Stream aus, neue Bridge, Schlüssel und Zertifikat übernehmen
            release();
            m_address = address;
            m_bridgeId = bridgeId;
            m_bridgeName = bridgeName;
            m_user = user;
            m_clientKey = key.toLower();
            m_pin = seen->isEmpty() ? fp : *seen;
            if (m_net)
                m_net->clearConnectionCache();   // keine alte Verbindung (anderes Gerät/Zertifikat) weiterverwenden
            m_pairResult = QStringLiteral("ok");
            m_error.clear();
            m_errorDetail.clear();
            m_areas.clear();
            m_areaId.clear();
            m_areaName.clear();
            saveConfig();
            refreshAreas();
        }
        else
            m_pairResult = QStringLiteral("error");   // z. B. alte Bridge ohne Entertainment (kein clientkey)
        emit changed();
    });
}

QVariantMap HueBackend::classifyLight(const QJsonObject &light, const QJsonObject &device, int segments)
{
    // Antworten der Bridge sind fremde Daten: nur kurze, geprüfte Kennungen übernehmen
    static const QRegularExpression modelRx(QStringLiteral("^[A-Za-z0-9._-]{1,24}$")), archRx(QStringLiteral("^[a-z0-9_]{1,40}$"));
    const QJsonObject pd = device.value("product_data").toObject();
    QString model = pd.value("model_id").toString(), arch = pd.value("product_archetype").toString();
    if (arch.isEmpty())
        arch = light.value("metadata").toObject().value("archetype").toString();
    if (!modelRx.match(model).hasMatch())
        model.clear();
    if (!archRx.match(arch).hasMatch())
        arch.clear();
    QString product;
    for (const QChar c : pd.value("product_name").toString().left(200))   // ohne Steuer- und Richtungszeichen
        if (c.category() != QChar::Other_Control && c.category() != QChar::Other_Format)
            product.append(c);
    product = product.simplified().left(60);

    // Art: mehrere Abschnitte (Gradient), Farbe, nur Weiß (Farbtemperatur), nur Helligkeit; ohne jede Angabe unbekannt
    QString kind;
    const bool known = !device.isEmpty() || light.contains("color") || light.contains("color_temperature") || light.contains("dimming");
    if (known)
    {
        if (segments > 1)
            kind = QStringLiteral("gradient");
        else if (light.value("color").isObject())
            kind = QStringLiteral("color");
        else if (light.value("color_temperature").isObject())
            kind = QStringLiteral("ct");
        else
            kind = QStringLiteral("dim");
    }

    // Bauform aus dem Archetyp (Liste in aiohue DeviceArchetypes)
    static const QStringList strips = { "hue_lightstrip", "hue_lightstrip_tv", "hue_lightstrip_pc", "string_light", "hue_tube",
                                        "flexible_tube", "rigid_tube", "hue_neon", "hue_play_wallwasher", "string_permanent" };
    static const QStringList spots = { "spot_bulb", "single_spot", "double_spot", "recessed_ceiling", "ground_spot", "wall_spot",
                                       "pendant_spot", "flood_bulb" };
    static const QStringList tables = { "table_shade", "table_wash", "floor_shade", "floor_lantern", "hue_go", "hue_iris", "hue_bloom",
                                        "flexible_lamp", "hue_go_xxl" };
    QString shape;
    if (kind == QLatin1String("gradient") || strips.contains(arch) || model.startsWith(QLatin1String("LCX")))
        shape = QStringLiteral("strip");
    else if (arch == QLatin1String("hue_play") || arch == QLatin1String("hue_centris"))
        shape = QStringLiteral("bar");
    else if (spots.contains(arch))
        shape = QStringLiteral("spot");
    else if (tables.contains(arch))
        shape = QStringLiteral("table");
    else if (!arch.isEmpty() || known)
        shape = QStringLiteral("bulb");

    // Familie = mitgelieferter Gerätetyp; E27-Birnen (classic/sultan bulb) mit Farbe (LCA…/LCT…) bzw. nur Weiß (LTA…/LTW…)
    static const QStringList e27 = { "classic_bulb", "sultan_bulb", "vintage_bulb", "edison_bulb", "large_globe_bulb", "small_globe_bulb",
                                     "ellipse_bulb" };
    static const QRegularExpression colorRx(QStringLiteral("^LC[AT][0-9]{3}$")), ctRx(QStringLiteral("^LT[AW][0-9]{3}$"));
    QString family;
    if (kind == QLatin1String("gradient"))
        family = QStringLiteral("hue-gradient");
    else if (e27.contains(arch) && kind == QLatin1String("color") && colorRx.match(model).hasMatch())
        family = QStringLiteral("hue-e27-color");
    else if (e27.contains(arch) && kind == QLatin1String("ct") && ctRx.match(model).hasMatch())
        family = QStringLiteral("hue-e27-ct");

    QVariantMap out{ { "kind", kind }, { "shape", shape }, { "family", family } };
    if (!model.isEmpty())
        out.insert("model", model);
    if (!product.isEmpty())
        out.insert("product", product);
    if (!arch.isEmpty())
        out.insert("archetype", arch);
    return out;
}

QVariantList HueBackend::buildAreas(const QJsonDocument &confDoc, const QJsonDocument &entDoc, const QJsonDocument &lightDoc,
                                    const QJsonDocument &devDoc)
{
    QHash<QString, QJsonObject> lights, devices;
    QHash<QString, QString> entLight, entOwner;
    int seenLights = 0, seenDevices = 0, seenEnt = 0;
    for (const QJsonValue &v : lightDoc.object().value("data").toArray())
        if (seenLights++ < 1024)
            lights.insert(v.toObject().value("id").toString().left(64), v.toObject());
    for (const QJsonValue &v : devDoc.object().value("data").toArray())
        if (seenDevices++ < 1024)
            devices.insert(v.toObject().value("id").toString().left(64), v.toObject());
    for (const QJsonValue &v : entDoc.object().value("data").toArray())
    {
        if (seenEnt++ >= 1024)
            break;
        const QJsonObject e = v.toObject();
        const QString id = e.value("id").toString().left(64);
        entLight.insert(id, e.value("renderer_reference").toObject().value("rid").toString().left(64));
        entOwner.insert(id, e.value("owner").toObject().value("rid").toString().left(64));
    }
    QVariantList areas;
    for (const QJsonValue &cv : confDoc.object().value("data").toArray())
    {
        const QJsonObject c = cv.toObject();
        const QString id = c.value("id").toString();
        if (!isAreaId(id) || areas.size() >= kMaxAreas)   // geht in den URL-Pfad und in jede Stream-Nachricht
            continue;
        QString name = c.value("metadata").toObject().value("name").toString();
        if (name.isEmpty())
            name = c.value("name").toString();
        const QJsonArray chs = c.value("channels").toArray();
        auto entOf = [](const QJsonObject &ch)
        {
            return ch.value("members").toArray().at(0).toObject().value("service").toObject().value("rid").toString().left(64);
        };
        QHash<QString, int> perEnt, devIndex;
        for (int i = 0; i < chs.size() && i < kMaxChannels * 4; i++)
            perEnt[entOf(chs.at(i).toObject())]++;
        QHash<QString, int> seen;
        QSet<int> ids;
        QVariantList channels;
        for (const QJsonValue &chv : chs)
        {
            if (channels.size() >= kMaxChannels)   // so viele Kanäle hat ein Entertainment-Bereich höchstens
                break;
            const QJsonObject ch = chv.toObject();
            const QString ent = entOf(ch);
            const QJsonObject light = lights.value(entLight.value(ent));
            QString lname = light.value("metadata").toObject().value("name").toString().simplified().left(60);
            const int lampId = ch.value("channel_id").toInt(-1);
            if (lampId < 0 || lampId > 255 || ids.contains(lampId))
                continue;
            ids.insert(lampId);
            if (lname.isEmpty())
                lname = QStringLiteral("Hue %1").arg(lampId + 1);
            const int segments = qBound(1, perEnt.value(ent), kMaxChannels);
            QVariantMap out{ { "lamp", lampId }, { "name", segments > 1 ? lname + QStringLiteral(" %1").arg(++seen[ent]) : lname } };
            // Typ-Erkennung: Gerät über den Entertainment-Dienst (owner), sonst über die Lampe
            QString devId = entOwner.value(ent);
            if (devId.isEmpty())
                devId = light.value("owner").toObject().value("rid").toString().left(64);
            const QJsonObject device = devices.value(devId);
            const QVariantMap info = classifyLight(light, device, segments);
            if (!info.value("kind").toString().isEmpty())
            {
                out.insert(info);
                if (!devIndex.contains(ent))
                    devIndex.insert(ent, devIndex.size());
                // Abschnitte eines Geräts gehören zusammen (eine Lampe mit mehreren Köpfen)
                out.insert("device", devIndex.value(ent));
                out.insert("base", lname);
                out.insert("segment", qBound(0, ch.value("members").toArray().at(0).toObject().value("index").toInt(0), 63));
                out.insert("segments", segments);
            }
            channels.append(out);
        }
        areas.append(QVariantMap{ { "id", id }, { "name", name.left(60) }, { "status", c.value("status").toString().left(20) },
                                  { "type", c.value("configuration_type").toString().left(20) }, { "channels", channels } });
    }
    return areas;
}

void HueBackend::refreshAreas()
{
    if (m_user.isEmpty() || m_loadingAreas)
        return;
    m_loadingAreas = true;
    emit changed();
    auto fail = [this](int status, const QString &err, const QJsonDocument &doc)
    {
        m_loadingAreas = false;
        if (!err.isEmpty())
            m_error = err;
        else
            m_error = status == 403 || status == 401 ? QStringLiteral("auth") : QStringLiteral("areas");
        m_errorDetail = firstError(doc);
        emit changed();
    };
    rest("GET", QStringLiteral("/clip/v2/resource/entertainment_configuration"), QJsonDocument(),
         [this, fail](int st, const QJsonDocument &confDoc, const QString &err)
    {
        if (!err.isEmpty() || st >= 300)
            return fail(st, err, confDoc);
        rest("GET", QStringLiteral("/clip/v2/resource/entertainment"), QJsonDocument(),
             [this, fail, confDoc](int st2, const QJsonDocument &entDoc, const QString &err2)
        {
            if (!err2.isEmpty() || st2 >= 300)
                return fail(st2, err2, entDoc);
            rest("GET", QStringLiteral("/clip/v2/resource/light"), QJsonDocument(),
                 [this, fail, confDoc, entDoc](int st3, const QJsonDocument &lightDoc, const QString &err3)
            {
                if (!err3.isEmpty() || st3 >= 300)
                    return fail(st3, err3, lightDoc);
                // Geräte (Modell, Produktname, Bauform) für die Typ-Erkennung – ohne sie (Fehler, alte Bridge) bleibt es beim
                // allgemeinen Gerätetyp
                rest("GET", QStringLiteral("/clip/v2/resource/device"), QJsonDocument(),
                     [this, confDoc, entDoc, lightDoc](int st4, const QJsonDocument &devDoc, const QString &err4)
                {
                    const QJsonDocument devices = err4.isEmpty() && st4 < 300 ? devDoc : QJsonDocument();
                    m_areas = buildAreas(confDoc, entDoc, lightDoc, devices);
                    bool stillThere = false;
                    for (const QVariant &a : std::as_const(m_areas))
                        if (a.toMap().value("id").toString() == m_areaId)
                        {
                            stillThere = true;
                            m_areaName = a.toMap().value("name").toString();
                        }
                    const QVariantList &areas = m_areas;
                    m_loadingAreas = false;
                    if (m_error == QLatin1String("areas") || m_error == QLatin1String("auth") || m_error == QLatin1String("unreachable")
                        || m_error == QLatin1String("cert"))
                        m_error.clear();
                    if (!stillThere && !m_areaId.isEmpty())
                    {
                        m_areaId.clear();
                        m_areaName.clear();
                    }
                    // genau ein Bereich: gleich wählen
                    if (m_areaId.isEmpty() && areas.size() == 1)
                    {
                        m_areaId = areas.first().toMap().value("id").toString();
                        m_areaName = areas.first().toMap().value("name").toString();
                    }
                    saveConfig();
                    emit changed();
                });
            });
        });
    });
}

/*********************************************************************
 * Stream
 *********************************************************************/

void HueBackend::acquire()
{
    m_wanted = true;
    if (m_state == Idle || (m_state == Failed && !m_retryTimer.isActive()))
        startStream();
}

void HueBackend::release()
{
    m_wanted = false;
    m_retryTimer.stop();
    m_attempts = 0;
    if (m_state == Idle)
        return;
    const bool started = m_state == Starting || m_state == Handshake || m_state == Streaming || m_state == Failed;
    closeDtls(started);
    m_state = Idle;
    m_error.clear();
    m_errorDetail.clear();
    emit changed();
}

void HueBackend::startStream()
{
    if (!isReady())
    {
        m_state = Failed;
        setError(QStringLiteral("notready"));
        return;
    }
    if (!dtlsSupported())
    {
        m_state = Failed;
        setError(QStringLiteral("nodtls"));
        return;
    }
    QHostAddress host;
    quint16 port;
    if (!parseAddress(m_address, host, port))
    {
        m_state = Failed;
        setError(QStringLiteral("address"));
        return;
    }
    m_streamHost = host;
    m_streamPort = testMode() && qEnvironmentVariableIntValue("LDC_SMARTHOME_HUE_STREAM_PORT") > 0
                       ? quint16(qEnvironmentVariableIntValue("LDC_SMARTHOME_HUE_STREAM_PORT")) : 2100;
    m_error.clear();
    m_errorDetail.clear();
    setState(Starting);
    const quint64 gen = ++m_generation;
    rest("PUT", QStringLiteral("/clip/v2/resource/entertainment_configuration/") + m_areaId,
         QJsonDocument(QJsonObject{ { "action", "start" } }), [this, gen](int st, const QJsonDocument &doc, const QString &err)
    {
        if (gen != m_generation || m_state != Starting)
            return;
        if (!err.isEmpty() || st >= 300 || !doc.object().value("errors").toArray().isEmpty())
        {
            setError(!err.isEmpty() ? err : (st == 401 || st == 403) ? QStringLiteral("auth") : QStringLiteral("start"), firstError(doc));
            scheduleRetry();
            return;
        }
        startDtls();
    });
}

void HueBackend::startDtls()
{
    setState(Handshake);
    m_rxPackets = 0;
    m_udp = new QUdpSocket(this);
    // nur binden, nicht verbinden: QDtls sendet mit writeDatagram(Adresse, Port), das scheitert auf einem „verbundenen“
    // UDP-Socket (Windows); fremde Absender filtert slotUdpReadyRead
    m_udp->bind(m_streamHost.protocol() == QAbstractSocket::IPv6Protocol ? QHostAddress::AnyIPv6 : QHostAddress::AnyIPv4, 0);
    connect(m_udp, &QUdpSocket::readyRead, this, &HueBackend::slotUdpReadyRead);

    m_dtls = new QDtls(QSslSocket::SslClientMode, this);
    QSslConfiguration cfg = QSslConfiguration::defaultDtlsConfiguration();
    cfg.setProtocol(QSsl::DtlsV1_2);
    cfg.setPeerVerifyMode(QSslSocket::VerifyNone);   // PSK: kein Zertifikat im Spiel
    cfg.setCiphers({ QSslCipher(QString::fromLatin1(kPskCipher)) });
    m_dtls->setDtlsConfiguration(cfg);
    m_dtls->setPeer(m_streamHost, m_streamPort);
    const QByteArray identity = m_user.toUtf8(), psk = QByteArray::fromHex(m_clientKey.toLatin1());
    connect(m_dtls, &QDtls::pskRequired, this, [identity, psk](QSslPreSharedKeyAuthenticator *auth)
    {
        auth->setIdentity(identity);
        auth->setPreSharedKey(psk);
    });
    connect(m_dtls, &QDtls::handshakeTimeout, this, [this]()
    {
        if (m_dtls && m_udp)
            m_dtls->handleTimeout(m_udp);
    });
    m_handshakeTimer.start(6000);
    if (!m_dtls->doHandshake(m_udp) || m_dtls->dtlsError() != QDtlsError::NoError)
    {
        const QString e = m_dtls->dtlsErrorString();
        closeDtls(true);
        setError(QStringLiteral("dtls"), e);
        scheduleRetry();
    }
}

void HueBackend::slotUdpReadyRead()
{
    while (m_udp && m_udp->hasPendingDatagrams())
    {
        QByteArray dg(int(qMax<qint64>(0, m_udp->pendingDatagramSize())), Qt::Uninitialized);
        QHostAddress from;
        quint16 fromPort = 0;
        const qint64 n = m_udp->readDatagram(dg.data(), dg.size(), &from, &fromPort);
        if (n < 0 || m_dtls == nullptr || fromPort != m_streamPort || !from.isEqual(m_streamHost, QHostAddress::TolerantConversion))
            continue;   // nur Antworten der Bridge
        dg.resize(int(n));
        m_rxPackets++;
        if (m_dtls->handshakeState() == QDtls::HandshakeInProgress)
        {
            m_dtls->doHandshake(m_udp, dg);
            if (m_dtls->isConnectionEncrypted())
            {
                m_handshakeTimer.stop();
                m_attempts = 0;
                m_sent.clear();
                m_streamSince.start();
                setState(Streaming);
                sendFrame();
            }
            else if (m_dtls->dtlsError() != QDtlsError::NoError)
            {
                const QString e = m_dtls->dtlsErrorString();
                closeDtls(true);
                setError(QStringLiteral("dtls"), e);
                scheduleRetry();
                return;
            }
        }
        else if (m_dtls->isConnectionEncrypted())
        {
            m_dtls->decryptDatagram(m_udp, dg);   // die Bridge sendet sonst nichts – nur das Ende der Verbindung
            if (!m_dtls->isConnectionEncrypted() || m_dtls->dtlsError() == QDtlsError::RemoteClosedConnectionError)
            {
                closeDtls(true);
                setError(QStringLiteral("lost"));
                scheduleRetry();
                return;
            }
        }
    }
}

void HueBackend::closeDtls(bool sendStop)
{
    ++m_generation;
    m_handshakeTimer.stop();
    if (m_dtls)
    {
        if (m_dtls->isConnectionEncrypted() && m_udp)
            m_dtls->shutdown(m_udp);
        m_dtls->disconnect(this);
        m_dtls->deleteLater();
        m_dtls = nullptr;
    }
    if (m_udp)
    {
        m_udp->disconnect(this);
        m_udp->close();
        m_udp->deleteLater();
        m_udp = nullptr;
    }
    m_sent.clear();
    if (sendStop && !m_areaId.isEmpty() && !m_user.isEmpty())
        rest("PUT", QStringLiteral("/clip/v2/resource/entertainment_configuration/") + m_areaId,
             QJsonDocument(QJsonObject{ { "action", "stop" } }), [](int, const QJsonDocument &, const QString &) { });
}

void HueBackend::setColors(const QMap<int, SmartHomeXyb> &colors)
{
    m_colors = colors;
    if (m_state != Streaming)
        return;
    // nur Änderungen sofort senden; Unverändertes als Lebenszeichen im festen Abstand wiederholen
    if (m_colors != m_sent || !m_lastSend.isValid() || m_lastSend.elapsed() >= kKeepAliveMs)
        sendFrame();
}

void HueBackend::sendFrame()
{
    if (m_dtls == nullptr || m_udp == nullptr || !m_dtls->isConnectionEncrypted())
        return;
    const QByteArray cid = m_areaId.toLatin1();
    QMap<int, SmartHomeXyb> chunk;
    auto flush = [&]()
    {
        if (chunk.isEmpty())
            return true;
        const qint64 w = m_dtls->writeDatagramEncrypted(m_udp, buildFrame(cid, m_seq++, chunk));
        chunk.clear();
        return w >= 0;
    };
    bool ok = true;
    for (auto it = m_colors.constBegin(); it != m_colors.constEnd(); ++it)
    {
        chunk.insert(it.key(), it.value());
        if (chunk.size() == kMaxChannels)
            ok = flush() && ok;
    }
    ok = flush() && ok;
    m_sent = m_colors;
    m_lastSend.restart();
    m_frames++;
    if (!ok && m_dtls->dtlsError() != QDtlsError::NoError && m_dtls->dtlsError() != QDtlsError::TlsNonFatalError)
    {
        const QString e = m_dtls->dtlsErrorString();
        closeDtls(true);
        setError(QStringLiteral("lost"), e);
        scheduleRetry();
    }
}
