/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomemdns.h – Geräte im lokalen Netz per mDNS/DNS-SD finden (z. B. Hue-Bridge: _hue._tcp.local)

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

#ifndef SMARTHOMEMDNS_H
#define SMARTHOMEMDNS_H

#include <QHostAddress>
#include <QByteArray>
#include <QObject>
#include <QString>
#include <QList>
#include <QMap>

class QUdpSocket;

/** Reine Funktionen (ohne Netz, getestet in plugins/smarthome/test) */
namespace SmartHomeMdns
{
    struct Service
    {
        QString instance;              ///< z. B. „Hue Bridge - 1A2B3C._hue._tcp.local“
        QString host;                  ///< z. B. „001788fffe1a2b3c.local“
        quint16 port = 0;
        QHostAddress address;          ///< IPv4 aus dem A-Eintrag (sonst leer)
        QMap<QString, QString> txt;    ///< z. B. bridgeid, modelid
    };

    /** DNS-SD-Anfrage (PTR, Klasse IN mit „unicast response“-Bit) für einen Dienst, z. B. „_hue._tcp.local“ */
    QByteArray buildQuery(const QString &service);

    /** Antwort auswerten: alle Instanzen des Dienstes mit Host, Port, TXT und IPv4-Adresse (sofern mitgeschickt) */
    QList<Service> parseResponse(const QByteArray &packet, const QString &service);
}

/**
 * Sucht für eine kurze Zeit nach einem Dienst: Anfrage an 224.0.0.251:5353 von einem freien Port aus
 * (Antwort kommt dann direkt zurück, RFC 6762 6.7). Für Tests: LDC_SMARTHOME_MDNS=127.0.0.1:Port fragt nur dort.
 */
class SmartHomeMdnsBrowser : public QObject
{
    Q_OBJECT

public:
    explicit SmartHomeMdnsBrowser(QObject *parent = nullptr);
    ~SmartHomeMdnsBrowser();

    void start(const QString &service, int msecs);
    bool isRunning() const { return m_socket != nullptr; }
    QList<SmartHomeMdns::Service> results() const { return m_results; }

signals:
    void finished();

private slots:
    void slotReadyRead();
    void slotSend();

private:
    void stop();

private:
    QUdpSocket *m_socket = nullptr;
    QString m_service;
    QList<SmartHomeMdns::Service> m_results;
    int m_sends = 0;
    int m_gen = 0;
};

#endif // SMARTHOMEMDNS_H
