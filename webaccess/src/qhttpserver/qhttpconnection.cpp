/*
 * Copyright 2011-2014 Nikhil Marathe <nsm.nikhil@gmail.com>
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to
 * deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
 * sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
 * FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE.
 */

#include "qhttpconnection.h"

#include <QWebSocketServer>
#include <QWebSocket>
#include <QTcpSocket>
#include <QHostAddress>
#include <QTimer>
#include <QDebug>

#include "http_parser.h"
#include "qhttprequest.h"
#include "qhttpresponse.h"

/// @cond nodoc

QHttpConnection::QHttpConnection(QTcpSocket *socket, QObject *parent)
    : QObject(parent),
      m_socket(socket),
      m_parser(0),
      m_parserSettings(0),
      m_request(0),
      m_transmitLen(0),
      m_transmitPos(0),
      m_postPending(false),
      m_websocketServer(nullptr),
      m_webSocket(nullptr),
      m_isWebSocket(false),
      m_pollTimer(NULL),
      userData(nullptr)
{
    m_parser = (http_parser *)malloc(sizeof(http_parser));
    http_parser_init(m_parser, HTTP_REQUEST);

    m_parserSettings = new http_parser_settings();
    m_parserSettings->on_message_begin = MessageBegin;
    m_parserSettings->on_url = Url;
    m_parserSettings->on_header_field = HeaderField;
    m_parserSettings->on_header_value = HeaderValue;
    m_parserSettings->on_headers_complete = HeadersComplete;
    m_parserSettings->on_body = Body;
    m_parserSettings->on_message_complete = MessageComplete;

    m_parser->data = this;

    connect(socket, SIGNAL(readyRead()), this, SLOT(parseRequest()));
    connect(socket, SIGNAL(disconnected()), this, SLOT(socketDisconnected()));
    connect(socket, SIGNAL(bytesWritten(qint64)), this, SLOT(updateWriteCount(qint64)));
    connect(socket, &QObject::destroyed, this, [this](QObject *) { m_socket = nullptr; });

    qDebug() << "HTTP connection created!";
}

QHttpConnection::~QHttpConnection()
{
    if (m_websocketServer != nullptr)
        m_websocketServer->close();

    if (m_socket != nullptr)
    {
        delete m_socket;
        m_socket = nullptr;
    }

    free(m_parser);
    m_parser = 0;

    delete m_parserSettings;
    m_parserSettings = 0;

    qDebug() << "HTTP connection destroyed!";
}

void QHttpConnection::socketDisconnected()
{
    deleteLater();
    invalidateRequest();
}

void QHttpConnection::invalidateRequest()
{
    if (m_request && !m_request->successful())
    {
        Q_EMIT m_request->end();
    }

    m_request = NULL;
}

void QHttpConnection::updateWriteCount(qint64 count)
{
    if (m_isWebSocket == false)
    {
        //Q_ASSERT(m_transmitPos + count <= m_transmitLen);
        if (m_transmitPos + count > m_transmitLen)
            return;

        m_transmitPos += count;

        if (m_transmitPos == m_transmitLen)
        {
            m_transmitLen = 0;
            m_transmitPos = 0;
            Q_EMIT allBytesWritten();
        }
    }
}

void QHttpConnection::parseRequest()
{
    if (m_socket == nullptr || m_parser == nullptr)
        return;

    Q_ASSERT(m_parser);

    while (m_socket->bytesAvailable())
    {
        m_socket->startTransaction();
        QByteArray data = m_socket->readAll();
        http_parser_execute(m_parser, m_parserSettings, data.constData(), data.size());

        if (!m_isWebSocket)
        {
            m_socket->commitTransaction();
        }
        else
        {
            // interrupt here otherwise this will loop forever
            // since the transaction is rolled back
            // on websocket handover
            break;
        }
    }
}

void QHttpConnection::write(const QByteArray &data)
{
    if (m_socket == nullptr)
        return;

    m_socket->write(data);
    m_transmitLen += data.size();
}

void QHttpConnection::flush()
{
    if (m_socket == nullptr)
        return;

    m_socket->flush();
}

void QHttpConnection::waitForBytesWritten()
{
    if (m_socket == nullptr)
        return;

    m_socket->waitForBytesWritten();
}

void QHttpConnection::responseDone()
{
    QHttpResponse *response = qobject_cast<QHttpResponse *>(QObject::sender());
    if (response->m_last && m_isWebSocket == false && m_socket != nullptr)
        m_socket->disconnectFromHost();
}

/* URL Utilities */
#define HAS_URL_FIELD(info, field) (info.field_set &(1 << (field)))

#define GET_FIELD(data, info, field)                                                               \
    QString::fromLatin1(data + info.field_data[field].off, info.field_data[field].len)

#define CHECK_AND_GET_FIELD(data, info, field)                                                     \
    (HAS_URL_FIELD(info, field) ? GET_FIELD(data, info, field) : QString())

QUrl createUrl(const char *urlData, const http_parser_url &urlInfo)
{
    QUrl url;
    url.setScheme(CHECK_AND_GET_FIELD(urlData, urlInfo, UF_SCHEMA));
    url.setHost(CHECK_AND_GET_FIELD(urlData, urlInfo, UF_HOST));
    // Port is dealt with separately since it is available as an integer.
    url.setPath(CHECK_AND_GET_FIELD(urlData, urlInfo, UF_PATH));
    url.setQuery(CHECK_AND_GET_FIELD(urlData, urlInfo, UF_QUERY));
    url.setFragment(CHECK_AND_GET_FIELD(urlData, urlInfo, UF_FRAGMENT));
    url.setUserInfo(CHECK_AND_GET_FIELD(urlData, urlInfo, UF_USERINFO));

    if (HAS_URL_FIELD(urlInfo, UF_PORT))
        url.setPort(urlInfo.port);

    return url;
}

#undef CHECK_AND_SET_FIELD
#undef GET_FIELD
#undef HAS_URL_FIELD

/********************
 * Static Callbacks *
 *******************/

int QHttpConnection::MessageBegin(http_parser *parser)
{
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    theConnection->m_currentHeaders.clear();
    theConnection->m_currentUrl.clear();
    theConnection->m_currentUrl.reserve(128);

    // The QHttpRequest should not be parented to this, since it's memory
    // management is the responsibility of the user of the library.
    theConnection->m_request = new QHttpRequest(theConnection);

    // Invalidate the request when it is deleted to prevent keep-alive requests
    // from calling a signal on a deleted object.
    connect(theConnection->m_request, SIGNAL(destroyed(QObject*)), theConnection, SLOT(invalidateRequest()));

    return 0;
}

int QHttpConnection::HeadersComplete(http_parser *parser)
{
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    Q_ASSERT(theConnection->m_request);

    /** set method **/
    theConnection->m_request->setMethod(static_cast<QHttpRequest::HttpMethod>(parser->method));

    /** set version **/
    theConnection->m_request->setVersion(
        QString("%1.%2").arg(parser->http_major).arg(parser->http_minor));

    /** get parsed url **/
    struct http_parser_url urlInfo;
    int r = http_parser_parse_url(theConnection->m_currentUrl.constData(),
                                  theConnection->m_currentUrl.size(),
                                  parser->method == HTTP_CONNECT, &urlInfo);
    Q_ASSERT(r == 0);
    Q_UNUSED(r);

    theConnection->m_request->setUrl(createUrl(theConnection->m_currentUrl.constData(), urlInfo));

    // Insert last remaining header
    theConnection->m_currentHeaders[theConnection->m_currentHeaderField.toLower()] =
        theConnection->m_currentHeaderValue;
    theConnection->m_request->setHeaders(theConnection->m_currentHeaders);

    /** set client information **/
    theConnection->m_request->m_remoteAddress = theConnection->m_socket->peerAddress().toString();
    theConnection->m_request->m_remotePort = theConnection->m_socket->peerPort();
    // LightDeck Console: über den HTTPS-Port (QSslSocket, lightdeck/server/ldchttps.cpp)
    theConnection->m_request->m_secure = theConnection->m_socket->inherits("QSslSocket");

    if (theConnection->m_request->method() == QHttpRequest::HTTP_POST)
    {
        // on a POST, do not emit the newRequest signal until the transfer has
        // been completed
        theConnection->m_postPending = true;
    }
    else
    {
        QHttpResponse *response = new QHttpResponse(theConnection);
        if (parser->http_major < 1 || parser->http_minor < 1)
            response->m_keepAlive = false;

        connect(theConnection, SIGNAL(destroyed()), response, SLOT(connectionClosed()));
        connect(response, SIGNAL(done()), theConnection, SLOT(responseDone()));

        // we are good to go!
        Q_EMIT theConnection->newRequest(theConnection->m_request, response);
    }

    return 0;
}

int QHttpConnection::MessageComplete(http_parser *parser)
{
    // TODO: do cleanup and prepare for next request
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    Q_ASSERT(theConnection->m_request);

    theConnection->m_request->setSuccessful(true);
    Q_EMIT theConnection->m_request->end();
    if (theConnection->m_postPending == true)
    {
        theConnection->m_postPending = false;
        QHttpResponse *response = new QHttpResponse(theConnection);
        if (parser->http_major < 1 || parser->http_minor < 1)
            response->m_keepAlive = false;

        connect(theConnection, SIGNAL(destroyed()), response, SLOT(connectionClosed()));
        connect(response, SIGNAL(done()), theConnection, SLOT(responseDone()));

        Q_EMIT theConnection->newRequest(theConnection->m_request, response);
    }
    return 0;
}

int QHttpConnection::Url(http_parser *parser, const char *at, size_t length)
{
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    Q_ASSERT(theConnection->m_request);

    theConnection->m_currentUrl.append(at, length);
    return 0;
}

int QHttpConnection::HeaderField(http_parser *parser, const char *at, size_t length)
{
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    Q_ASSERT(theConnection->m_request);

    // insert the header we parsed previously
    // into the header map
    if (!theConnection->m_currentHeaderField.isEmpty() &&
        !theConnection->m_currentHeaderValue.isEmpty()) {
        // header names are always lower-cased
        theConnection->m_currentHeaders[theConnection->m_currentHeaderField.toLower()] =
            theConnection->m_currentHeaderValue;
        // clear header value. this sets up a nice
        // feedback loop where the next time
        // HeaderValue is called, it can simply append
        theConnection->m_currentHeaderField = QString();
        theConnection->m_currentHeaderValue = QString();
    }

    QString fieldSuffix = QString::fromLatin1(at, length);
    theConnection->m_currentHeaderField += fieldSuffix;
    return 0;
}

int QHttpConnection::HeaderValue(http_parser *parser, const char *at, size_t length)
{
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    Q_ASSERT(theConnection->m_request);

    QString valueSuffix = QString::fromLatin1(at, length);
    theConnection->m_currentHeaderValue += valueSuffix;
    return 0;
}

int QHttpConnection::Body(http_parser *parser, const char *at, size_t length)
{
    QHttpConnection *theConnection = static_cast<QHttpConnection *>(parser->data);
    Q_ASSERT(theConnection->m_request);

    // LightDeck Console: Grenzen für den Inhalt von Anfragen. Der Inhalt wird im Speicher gesammelt, auch vor der
    // Anmeldung – ohne Grenze könnte ein Client im Netz den Speicher füllen. Je Anfrage 8 MB (Projekte), nur das
    // Hochladen von Audio/Video und Sicherungen bis 64 MB, KI-Assistent (/mcp) bis 1 MB; alle Verbindungen zusammen höchstens 160 MB.
    const QString path = theConnection->m_request->url().path();
    const bool media = path == QLatin1String("/api/v2/media") || path == QLatin1String("/api/v2/backup/restore");
    const qint64 limit = path == QLatin1String("/mcp") ? 1024LL * 1024
                         : path == QLatin1String("/api/v2/present") ? 1024LL * 1024   // Präsentations-Meldungen (Paket 5, mit Folienliste)
                         : (media ? 64LL : 8LL) * 1024 * 1024;
    if (theConnection->m_request->m_body.size() + qint64(length) > limit
        || QHttpRequest::s_bufferedTotal.load() + qint64(length) > 160LL * 1024 * 1024)
    {
        QTcpSocket *sock = theConnection->m_socket;
        if (sock)
            QMetaObject::invokeMethod(sock, [sock]() { sock->abort(); }, Qt::QueuedConnection);
        return 1;   // Parser anhalten
    }

    QHttpRequest::s_bufferedTotal += qint64(length);
    Q_EMIT theConnection->m_request->data(QByteArray(at, length));
    return 0;
}

/*************************************************************************
 * WebSocket methods
 *************************************************************************/

QHttpConnection *QHttpConnection::enableWebSocket()
{
    if (m_socket == nullptr)
        return nullptr;

    // LightDeck Console: Frames, die schon mit dem Handshake angekommen sind, liest Qt noch mit seinen Standard-Grenzen (2 GB),
    // bevor slotWebSocketNewConnection die eigenen setzt – hier schon prüfen (Kopf ab dem Ende der HTTP-Anfrage)
    {
        m_socket->rollbackTransaction();
        m_socket->startTransaction();
        const QByteArray buf = m_socket->peek(m_socket->bytesAvailable());
        const int end = buf.indexOf("\r\n\r\n");
        m_wsScanned = end < 0 ? buf.size() : end + 4;
        m_wsFrameRest = 0;
        m_wsMessage = 0;
        if (!webSocketScanFrames(buf, buf.size()))
        {
            qWarning() << "[WS] message too large or invalid frame, closing connection";
            m_socket->readAll();   // in der Transaktion gelesen: parseRequest liest es nicht noch einmal
            QTcpSocket *sock = m_socket;
            QMetaObject::invokeMethod(sock, [sock]() { sock->abort(); }, Qt::QueuedConnection);
            return nullptr;
        }
    }

    m_isWebSocket = true;

    disconnect(m_socket, SIGNAL(readyRead()), this, SLOT(parseRequest()));

    m_websocketServer = new QWebSocketServer("QLC+WSServer", QWebSocketServer::NonSecureMode, this);
    m_socket->disconnect();
    //m_socket->setParent(m_websocketServer);
    m_socket->rollbackTransaction();
    // LightDeck Console: vor Qt verbinden, damit die Prüfung jeden Frame-Kopf sieht, bevor Qt ihn liest
    m_wsTcp = m_socket;
    connect(m_socket, SIGNAL(readyRead()), this, SLOT(slotWebSocketCheckFrames()));
    m_websocketServer->handleConnection(m_socket);
    m_socket = nullptr;
    //emit m_socket->readyRead();

    connect(m_websocketServer, SIGNAL(newConnection()),
            this, SLOT(slotWebSocketNewConnection()));

    return this;
}

void QHttpConnection::slotWebSocketNewConnection()
{
    qDebug() << "[WS] New connection";
    if (m_websocketServer->hasPendingConnections())
    {
        m_webSocket = m_websocketServer->nextPendingConnection();
        // LightDeck Console: Größe eingehender Nachrichten begrenzen (Qt erlaubt sonst bis 2 GB je Nachricht).
        // 4 MB reichen für Projekte. Qt ist hier nur die zweite Grenze: zu große Nachrichten trennt schon
        // slotWebSocketCheckFrames() am Frame-Kopf (unter Windows blockierte der Server nach Qts Ablehnung 50–80 s)
        if (m_webSocket != nullptr)
        {
            m_webSocket->setMaxAllowedIncomingMessageSize(4 * 1024 * 1024);
            m_webSocket->setMaxAllowedIncomingFrameSize(4 * 1024 * 1024);
        }
        connect(m_webSocket, SIGNAL(textMessageReceived(const QString&)),
                this, SLOT(slotWebSocketTextMessage(const QString&)));
        connect(m_webSocket, SIGNAL(disconnected()),
                this, SLOT(slotWebSocketDisconnected()));
        connect(m_webSocket, &QObject::destroyed, this, [this](QObject *) { m_webSocket = nullptr; });
        // LightDeck Console: Antworten auf den Ping zählen als Lebenszeichen (siehe slotWebSocketPollTimeout)
        connect(m_webSocket, &QWebSocket::pong, this, [this](quint64, const QByteArray &) { m_missedPings = 0; });
        m_missedPings = 0;

        // activate ping to WS
        m_pollTimer = new QTimer(this);
        m_pollTimer->setInterval(5000);

        connect(m_pollTimer, SIGNAL(timeout()),
                this, SLOT(slotWebSocketPollTimeout()));

        m_pollTimer->start();

        Q_EMIT webSocketConnected(this); // LightDeck Console

        // LightDeck Console: eigene Prüfung schon am Frame-Kopf (slotWebSocketCheckFrames). Nach Qt verbunden, also nach dem
        // Lesen durch Qt aufgerufen, direkt und als Warteschlange (je nachdem, wie Qt selbst liest). Erst nach allen anderen
        // Verbindungen: trennt schon die erste Prüfung (Handshake und zu großer Frame in einem Paket), räumt slotWebSocketDisconnected auf
        if (m_wsTcp)
        {
            connect(m_wsTcp, &QTcpSocket::readyRead, this, &QHttpConnection::webSocketBufferConsumed);
            connect(m_wsTcp, &QTcpSocket::readyRead, this, &QHttpConnection::webSocketBufferConsumed, Qt::QueuedConnection);
            // was jetzt noch im Puffer liegt, hat enableWebSocket schon geprüft (Rest der Frames nach dem Handshake);
            // m_wsFrameRest/m_wsMessage gelten von dort weiter
            m_wsLastAvail = m_wsTcp->bytesAvailable();
            m_wsScanned = m_wsLastAvail;
            m_wsCheck = true;
            slotWebSocketCheckFrames();
        }
    }
}

void QHttpConnection::slotWebSocketDisconnected()
{
    if (m_pollTimer != nullptr)
    {
        m_pollTimer->stop();
        m_pollTimer->deleteLater();
        m_pollTimer = nullptr;
    }

    if (m_webSocket != nullptr)
    {
        m_webSocket->deleteLater();
        m_webSocket = nullptr;
    }

    Q_EMIT webSocketConnectionClose(this);
}

void QHttpConnection::slotWebSocketTextMessage(const QString &message)
{
    m_missedPings = 0;   // LightDeck Console: Lebenszeichen
    //qDebug() << "[WS] message received:" << message;
    Q_EMIT webSocketDataReady(this, message);
}

void QHttpConnection::slotWebSocketPollTimeout()
{
    if (!m_webSocket)
        return;
    // LightDeck Console: 5 Pings hintereinander ohne Antwort und ohne Nachricht (~25 s) – Gerät ist weg (Handy gesperrt,
    // WLAN aus). Verbindung schließen, statt bis zum TCP-Zeitlimit (Minuten) weiter Ereignisse in den Puffer zu schreiben.
    // Gezählt wird je Ping, nicht nach Uhrzeit: stand der Server selbst still (z. B. großes Speichern), zählt das nur einmal
    // und trennt keine Verbindung, deren Antwort nur noch nicht gelesen wurde.
    if (++m_missedPings > 5)
    {
        m_webSocket->abort();
        return;
    }
    m_webSocket->ping();
}

/*
 * LightDeck Console: zu große Nachrichten schon am Frame-Kopf erkennen und die Verbindung sofort hart trennen (abort).
 * Qt prüft die Grenzen erst beim Lesen und schließt dann geordnet; unter Windows antwortete der Server danach
 * 50–80 s lang keiner Verbindung mehr (lightdeck/docs/UPSTREAM-KANDIDATEN.md Nr. 7).
 * Die Prüfung läuft vor Qt (gleiches readyRead, früher verbunden) und liest nur mit peek(); was Qt danach aus dem
 * Puffer nimmt, zieht webSocketBufferConsumed() von der geprüften Stelle ab.
 */
bool QHttpConnection::webSocketScanFrames(const QByteArray &buf, qint64 avail)
{
    const quint64 limit = 4 * 1024 * 1024;
    int frames = 0;
    while (m_wsScanned < avail)
    {
        if (m_wsFrameRest > 0)
        {
            const quint64 skip = qMin(m_wsFrameRest, quint64(avail - m_wsScanned));
            m_wsScanned += qint64(skip);
            m_wsFrameRest -= skip;
            continue;
        }
        // Kopf: 2 Bytes, dann 0/2/8 Bytes Länge und 4 Bytes Maske
        const qint64 have = qMin<qint64>(avail, buf.size()) - m_wsScanned;
        if (have < 2)
            break;
        const uchar *h = reinterpret_cast<const uchar *>(buf.constData()) + m_wsScanned;
        const int opcode = h[0] & 0x0F;
        const bool fin = (h[0] & 0x80) != 0;
        const int len7 = h[1] & 0x7F;
        const int lenBytes = len7 == 126 ? 2 : (len7 == 127 ? 8 : 0);
        const qint64 headSize = 2 + lenBytes + ((h[1] & 0x80) ? 4 : 0);
        if (have < headSize)
            break;
        quint64 len = quint64(len7);
        if (lenBytes)
        {
            len = 0;
            for (int i = 0; i < lenBytes; i++)
                len = (len << 8) | h[2 + i];
        }
        // ungültige Köpfe gleich trennen (Qt schlösse sonst geordnet, mit derselben Pause unter Windows): gesetzte RSV-Bits,
        // reservierte Opcodes, Steuer-Frames geteilt oder über 125 Bytes; ebenso unzählige Frames in einem Paket
        const bool control = (opcode & 0x08) != 0;
        if ((h[0] & 0x70) || (opcode > 2 && opcode < 8) || opcode > 10 || (control && (!fin || len > 125)) || ++frames > 10000)
            return false;
        if (!control) // Daten (Text, Binär, Fortsetzung)
        {
            m_wsMessage = (opcode == 0 ? m_wsMessage : 0) + qMin(len, limit + 1);
            if (len > limit || m_wsMessage > limit)
                return false;
            if (fin)
                m_wsMessage = 0;
        }
        m_wsScanned += headSize;
        m_wsFrameRest = len;
    }
    return true;
}

void QHttpConnection::slotWebSocketCheckFrames()
{
    if (!m_wsCheck || !m_wsTcp)
        return;

    const qint64 avail = m_wsTcp->bytesAvailable();
    // Qt hat seit der letzten Prüfung gelesen, ohne dass webSocketBufferConsumed() lief
    if (avail < m_wsLastAvail)
        webSocketBufferConsumed();

    // Rückfallebene: mehr als zwei volle Nachrichten ungelesen im Puffer kann es nur geben, wenn die Prüfung aus dem Tritt ist.
    // Den Puffer nur kopieren, wenn ein Kopf im neuen Teil liegt, und dann nur einmal je Aufruf
    bool ok = avail <= qint64(2 * 4 * 1024 * 1024 + 64 * 1024);
    if (ok && m_wsScanned + qint64(m_wsFrameRest) < avail)
        ok = webSocketScanFrames(m_wsTcp->peek(avail), avail);
    else if (ok)
        ok = webSocketScanFrames(QByteArray(), avail);   // nur Nutzdaten überspringen
    if (!ok)
    {
        qWarning() << "[WS] message too large or invalid frame, closing connection";
        m_wsCheck = false;
        m_wsTcp->abort();
        return;
    }
    m_wsLastAvail = avail;
}

void QHttpConnection::webSocketBufferConsumed()
{
    if (!m_wsCheck || !m_wsTcp)
        return;
    const qint64 avail = m_wsTcp->bytesAvailable();
    if (avail < m_wsLastAvail)
        m_wsScanned = qMax<qint64>(0, m_wsScanned - (m_wsLastAvail - avail));
    m_wsLastAvail = avail;
}

void QHttpConnection::webSocketWrite(const QString &message, bool logMessage)
{
    if (logMessage)
        qDebug() << "[webSocketWrite] message length:" << message.size() << "message:" << message;

    if (m_webSocket && m_webSocket->state() == QAbstractSocket::ConnectedState)
        m_webSocket->sendTextMessage(message);
}

qint64 QHttpConnection::webSocketBytesPending() const
{
    // LightDeck Console
    return m_webSocket ? m_webSocket->bytesToWrite() : 0;
}

/// @endcond
