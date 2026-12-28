/*
  LightDeck Console
  ldchttps.h – eingebautes HTTPS (ohne Caddy): eigene lokale CA, Server-Zertifikat, TLS-Port, Zertifikat-Seite

  Neue Datei für LightDeck Console (Fork von QLC+), Apache-2.0.
  Konzept: lightdeck/docs/KONZEPT-HTTPS.md
*/

#ifndef LDCHTTPS_H
#define LDCHTTPS_H

#include <QObject>
#include <QTcpServer>
#include <QSslConfiguration>
#include <QSslCertificate>
#include <QSslKey>
#include <QPointer>
#include <QJsonObject>
#include <QJsonValue>
#include <QTimer>
#include <QHash>
#include <QList>

class QHttpRequest;
class QHttpResponse;
class QHttpConnection;
class QSslSocket;

/**
 * TLS-Port: nimmt Verbindungen an, verschlüsselt sie (TLS 1.2+) und reicht sie danach an QHttpConnection weiter –
 * dieselbe Klasse wie beim HTTP-Port, also gelten dieselben Grenzen (Größe, WebSocket-Frame-Prüfung) und derselbe Ablauf.
 * Schutz vor Überlastung: höchstens kMaxHandshakes gleichzeitige Handshakes (je Adresse kMaxHandshakesPerIp),
 * Handshake-Zeitlimit, höchstens kMaxConnections offene TLS-Verbindungen.
 */
class LdcTlsServer final : public QTcpServer
{
    Q_OBJECT

public:
    explicit LdcTlsServer(QObject *parent);
    void setConfiguration(const QSslConfiguration &cfg) { m_cfg = cfg; }
    /** alle offenen TLS-Verbindungen nach delayMs trennen (HTTPS aus, anderer Port) */
    void abortAll(int delayMs);

    static const int kMaxHandshakes = 32;
    static const int kMaxHandshakesPerIp = 8;
    static const int kMaxConnections = 256;
    static const int kMaxConnectionsPerIp = 48;
    static const int kIdleBeforeRequestMs = 30000;
    static int handshakeTimeoutMs();

protected:
    void incomingConnection(qintptr handle) override;

signals:
    void newRequest(QHttpRequest *request, QHttpResponse *response);
    void webSocketDataReady(QHttpConnection *conn, QString data);
    void webSocketConnectionClose(QHttpConnection *conn);

private:
    void handshakeFinished(QSslSocket *socket, bool ok);

    QSslConfiguration m_cfg;
    int m_handshakes = 0;
    QHash<QString, int> m_handshakesPerIp;
    QList<QPointer<QSslSocket>> m_sockets;
};

class LdcHttps final : public QObject
{
    Q_OBJECT

public:
    LdcHttps(int httpPort, QObject *parent = nullptr);
    ~LdcHttps();

    /** /zertifikat… (Seite, Download, Test) und – falls eingeschaltet – Umleitung HTTP → HTTPS; true = beantwortet */
    bool handleHttp(const QHttpRequest *req, QHttpResponse *resp);

    /** API v2: https.status, https.enable, https.renew, https.ca (Rollen in LdcApi::requiredRole) */
    QJsonValue dispatchApi(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);

    /** Ordner für Schlüssel, Zertifikate und Einstellung (~/.qlcplus/lightdeck-tls, LDC_TLS_DIR) */
    static QString tlsDir();
    static const int kDefaultPort = 9443;

signals:
    void newRequest(QHttpRequest *request, QHttpResponse *response);
    void webSocketDataReady(QHttpConnection *conn, QString data);
    void webSocketConnectionClose(QHttpConnection *conn);

private:
    void loadSettings();
    bool saveSettings();
    bool ensureCertificates(bool renewServer, bool renewCa, QString &error);
    bool startListening(QString &error);
    void stopListening();
    void periodicCheck();
    void wantedNames(QStringList &dns, QStringList &ips) const;
    QJsonObject status() const;
    QJsonObject publicInfo() const;
    QByteArray mobileConfig() const;

    int m_httpPort;
    bool m_enabled = false;
    int m_port = kDefaultPort;
    bool m_redirect = false;
    QString m_error;

    QSslCertificate m_ca;
    QSslCertificate m_cert;
    QSslKey m_key;

    LdcTlsServer *m_server = nullptr;
    QTimer m_checkTimer;
};

#endif
