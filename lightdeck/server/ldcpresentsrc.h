/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcpresentsrc.h – Anschluss an Liedtext-Programme: OpenLP (HTTP + WebSocket), ProPresenter (HTTP + Stream), SongBeamer (OSC/UDP)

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

#ifndef LDCPRESENTSRC_H
#define LDCPRESENTSRC_H

#include <QObject>
#include <QHostAddress>
#include <QJsonObject>
#include <QStringList>
#include <QPointer>
#include <functional>

class QNetworkAccessManager;
class QNetworkReply;
class QWebSocket;
class QUdpSocket;

/**
 * Eine Quelle (Konzept: lightdeck/docs/KONZEPT-BEAMER.md, 3 und 6.1). Verbindet sich NUR mit der eingestellten Adresse,
 * und nur, wenn sie im lokalen Netz liegt (Namen werden aufgelöst und geprüft). Keine Weiterleitungen, Zeit- und Größenlimits,
 * höchstens eine offene Abfrage. Meldet jede Änderung als Ereignis
 *   { source, title, ref, type: song|reading|other|blank|"", label, index, text }
 * (Rohdaten – bereinigt und gekürzt wird in LdcApi bzw. js/core/presentmatch.js).
 * tick() ruft LdcApi alle 0,7 s auf.
 */
class LdcPresentSource : public QObject
{
    Q_OBJECT

public:
    explicit LdcPresentSource(QObject *parent = nullptr);
    ~LdcPresentSource();

    /** source: openlp | propresenter | songbeamer (sonst: aus); auxPort = WebSocket-Port von OpenLP */
    void configure(const QString &source, const QString &host, int port, int auxPort);
    void tick();
    bool connected() const { return m_connected; }
    QString error() const { return m_error; }
    /** wie die Daten kommen: websocket | stream | abfrage | osc */
    QString transport() const;

    /** private IPv4-Bereiche, Loopback, Link-Local, IPv6 ULA */
    static bool isLanAddress(const QHostAddress &addr);

signals:
    void presentEvent(const QJsonObject &ev);
    void status(bool connected, const QString &error);

private:
    void setStatus(bool ok, const QString &error);
    void emitEvent(const QJsonObject &ev);
    void resolve();
    QNetworkReply *get(const QString &path, qint64 limit, int timeoutMs,
                       std::function<void(int status, const QByteArray &body, const QString &error)> done);
    // OpenLP
    void openlpTick();
    void openlpPoll();
    void openlpWsMessage(const QString &msg);
    // ProPresenter
    void proTick();
    void proStreamData();
    void proSlideIndex(const QJsonObject &o);
    void proFetch(const QString &uuid, const QString &name, int index, int mode);
    void proEmit(int index);
    void proLegacyPoll();
    // SongBeamer (OSC)
    void sbTick();
    void sbSend(const QByteArray &address);
    void sbRead();
    void sbMessage(const QByteArray &packet, int depth);
    void sbEmit();

private:
    QString m_source, m_host;
    int m_port = 0, m_aux = 0;
    quint64 m_gen = 0;               ///< steigt bei jeder Einstellung – alte Antworten werden verworfen
    QHostAddress m_addr;
    bool m_resolving = false;
    bool m_connected = false;
    QString m_error;
    QNetworkAccessManager *m_net = nullptr;
    bool m_busy = false;
    qint64 m_lastPoll = 0;
    // OpenLP
    QWebSocket *m_ws = nullptr;
    bool m_wsUp = false, m_wsDirty = false, m_olV1 = false, m_olBlank = false;
    qint64 m_wsRetryAt = 0;
    int m_wsFails = 0;
    // ProPresenter
    QPointer<QNetworkReply> m_stream;
    QByteArray m_streamBuf, m_lastEvent;
    struct StreamScan
    {
        int pos = 0, depth = 0, start = -1;
        bool inStr = false, esc = false;
    } m_scan;                        ///< Stand der Suche nach ganzen JSON-Objekten im Stream
    bool m_streamUp = false, m_noStream = false, m_proLegacy = false, m_proFetching = false;
    qint64 m_streamRetryAt = 0;
    int m_proMode = 0;               ///< Weg zur Präsentation: 0 /v1/presentation/{uuid}, 1 /active, 2 /current
    QString m_proUuid, m_proTitle, m_proError;
    QStringList m_proLabels;         ///< Gruppen-Name je Folie
    int m_proIndex = -1;
    // SongBeamer
    QUdpSocket *m_udp = nullptr;
    qint64 m_sbSent = 0, m_sbRx = 0;
    QString m_sbCaption, m_sbFile, m_sbState;
    int m_sbPage = -1, m_sbDropped = 0;
};

#endif // LDCPRESENTSRC_H
