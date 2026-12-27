/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  huebackend.h – Philips Hue über die Entertainment-API (CLIP v2 + DTLS-Stream) für den Ausgang „Smart Home“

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

#ifndef HUEBACKEND_H
#define HUEBACKEND_H

#include <QElapsedTimer>
#include <QHostAddress>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPointer>
#include <QTimer>
#include <functional>

#include "smarthomebackend.h"

class QNetworkAccessManager;
class QNetworkReply;
class SmartHomeMdnsBrowser;
class SmartHomeStore;
class QUdpSocket;
class QDtls;

/**
 * Ablauf (Quellen in lightdeck/docs/KONZEPT-SMARTHOME.md):
 * 1. Bridge finden (mDNS _hue._tcp) oder IP eingeben.
 * 2. Koppeln: Link-Knopf drücken, POST https://<bridge>/api { devicetype, generateclientkey: true }
 *    → Benutzer-Schlüssel ("username", Header hue-application-key) und Client-Key (PSK, 16 Byte hex).
 *    Das (selbst signierte) Zertifikat der Bridge wird dabei gemerkt (SHA-256) und danach verlangt.
 * 3. Entertainment-Bereich wählen: GET /clip/v2/resource/entertainment_configuration (+ light/entertainment für Namen).
 * 4. Stream: PUT …/entertainment_configuration/<id> { action: "start" }, DTLS 1.2 mit PSK
 *    (TLS_PSK_WITH_AES_128_GCM_SHA256) an UDP 2100, Nachrichten „HueStream“ v2 im Farbraum xy+Helligkeit.
 *    Ende: DTLS schließen, { action: "stop" }.
 */
class HueBackend : public SmartHomeBackend
{
    Q_OBJECT

public:
    enum StreamState { Idle, Starting, Handshake, Streaming, Stopping, Failed };

    HueBackend(SmartHomeStore *store, QObject *parent = nullptr);
    ~HueBackend();

    QString id() const override { return QStringLiteral("hue"); }
    QString name() const override { return QStringLiteral("Philips Hue"); }
    QVariantMap status() const override;
    QVariantMap command(const QString &cmd, const QVariantMap &params) override;
    bool isReady() const override;
    void acquire() override;
    void release() override;
    bool isAcquired() const override { return m_wanted || m_state != Idle; }
    QVariantList lamps() const override;
    void setColors(const QMap<int, SmartHomeXyb> &colors) override;

    /** DTLS mit PSK möglich? (Qt mit OpenSSL-Backend; Schannel/SecureTransport können kein DTLS) */
    static bool dtlsSupported();
    /** eine Nachricht „HueStream“ v2 (xy + Helligkeit) für höchstens 20 Kanäle */
    static QByteArray buildFrame(const QByteArray &configId, quint8 sequence, const QMap<int, SmartHomeXyb> &colors);
    /** nur private Adressen im lokalen Netz (IPv4 10/8, 172.16/12, 192.168/16, 169.254/16, Loopback; IPv6 fc00::/7, fe80::/10) */
    static bool isLocalAddress(const QHostAddress &a);
    /** Entertainment-Bereich-ID im UUID-Format (geht in URL-Pfad und Stream-Nachricht) */
    static bool isAreaId(const QString &id);
    /** LDC_SMARTHOME_TEST=1 (nur Tests mit der Hue-Attrappe): Loopback, andere Ports als 443, Stream-Port, mDNS-Ziel */
    static bool testMode();
    /**
     * Typ-Erkennung einer Hue-Lampe (CLIP v2: light, device.product_data, Zahl der Entertainment-Kanäle desselben Geräts):
     * { kind: gradient|color|ct|dim|"" (unbekannt), shape: bulb|strip|spot|table|bar|"", family: hue-gradient|hue-e27-color|hue-e27-ct|"",
     *   model, product, archetype } – nur geprüfte, kurze Werte (Antworten der Bridge sind fremde Daten)
     */
    static QVariantMap classifyLight(const QJsonObject &light, const QJsonObject &device, int segments);
    /** Entertainment-Bereiche mit ihren Kanälen (Name, Typ, Abschnitt) aus den Antworten der Bridge */
    static QVariantList buildAreas(const QJsonDocument &conf, const QJsonDocument &ent, const QJsonDocument &light, const QJsonDocument &dev);

private:
    typedef std::function<void(int status, const QJsonDocument &doc, const QString &error)> RestDone;
    /** HTTPS an die gekoppelte Bridge, nur mit ihrem gemerkten Zertifikat (jede Antwort wird geprüft) */
    void rest(const QByteArray &verb, const QString &path, const QJsonDocument &body, RestDone done);
    /** Anfrage abschicken (Zeitgrenzen, Größengrenze); withKey: hue-application-key mitsenden */
    QNetworkReply *send(QNetworkAccessManager *net, const QHostAddress &host, quint16 port, const QByteArray &verb,
                        const QString &path, const QJsonDocument &body, bool withKey);
    bool parseAddress(const QString &text, QHostAddress &host, quint16 &port) const;
    void loadConfig();
    void saveConfig();
    void setError(const QString &code, const QString &detail = QString());
    void pair(const QString &address, const QString &bridgeId, const QString &bridgeName);
    void refreshAreas();
    void startStream();
    void startDtls();
    void closeDtls(bool sendStop);
    void sendFrame();
    void setState(StreamState s);
    void scheduleRetry();

private slots:
    void slotUdpReadyRead();
    void slotDiscoverFinished();

private:
    SmartHomeStore *m_store;
    QNetworkAccessManager *m_net = nullptr;
    SmartHomeMdnsBrowser *m_mdns = nullptr;

    // gespeichert (lightdeck-smarthome.json, Abschnitt "hue")
    QString m_address;        ///< IP oder IP:Port der Bridge
    QString m_bridgeId;
    QString m_bridgeName;
    QString m_user;           ///< hue-application-key – geheim
    QString m_clientKey;      ///< PSK (hex) – geheim
    QByteArray m_pin;         ///< SHA-256 des Bridge-Zertifikats
    QString m_areaId;
    QString m_areaName;
    QVariantList m_areas;     ///< [{ id, name, status, streamer, channels: [{ lamp, name }] }]

    // Zustand
    StreamState m_state = Idle;
    bool m_wanted = false;    ///< Plugin möchte die Lampen haben
    bool m_pairing = false, m_loadingAreas = false;
    QString m_pairResult;     ///< "", "ok", "link", "unreachable", "cert", "error"
    QString m_error, m_errorDetail;
    QVariantList m_found;
    QTimer m_retryTimer, m_handshakeTimer;
    int m_attempts = 0;
    quint64 m_generation = 0; ///< verwirft Antworten eines abgebrochenen Starts

    QUdpSocket *m_udp = nullptr;
    QDtls *m_dtls = nullptr;
    QHostAddress m_streamHost;
    quint16 m_streamPort = 2100;

    QMap<int, SmartHomeXyb> m_colors, m_sent;
    QElapsedTimer m_lastSend, m_streamSince;
    quint8 m_seq = 0;
    quint64 m_frames = 0;
    int m_rxPackets = 0;      ///< Pakete von der Bridge seit Beginn des Handshakes (Fehlersuche)
};

#endif // HUEBACKEND_H
