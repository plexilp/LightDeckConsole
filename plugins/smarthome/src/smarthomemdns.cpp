/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomemdns.cpp – Geräte im lokalen Netz per mDNS/DNS-SD finden (z. B. Hue-Bridge: _hue._tcp.local)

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

#include <QNetworkDatagram>
#include <QUdpSocket>
#include <QTimer>

#include "smarthomemdns.h"

namespace
{
    enum { TypeA = 1, TypePtr = 12, TypeTxt = 16, TypeSrv = 33 };

    quint16 u16(const QByteArray &p, int i)
    {
        return quint16((uchar(p.at(i)) << 8) | uchar(p.at(i + 1)));
    }

    /** Name ab pos lesen (mit Kompression); pos zeigt danach hinter den Namen. Leer bei Fehler. */
    QString readName(const QByteArray &p, int &pos, bool &ok)
    {
        QStringList labels;
        int i = pos, jumps = 0;
        bool jumped = false;
        ok = false;
        while (i < p.size())
        {
            const int len = uchar(p.at(i));
            if (len == 0)
            {
                if (!jumped)
                    pos = i + 1;
                ok = true;
                return labels.join('.');
            }
            if ((len & 0xC0) == 0xC0)
            {
                if (i + 1 >= p.size() || ++jumps > 16)
                    return QString();
                const int target = ((len & 0x3F) << 8) | uchar(p.at(i + 1));
                if (!jumped)
                    pos = i + 2;
                jumped = true;
                if (target >= p.size())
                    return QString();
                i = target;
                continue;
            }
            if ((len & 0xC0) != 0 || i + 1 + len > p.size() || labels.size() > 32)
                return QString();
            labels.append(QString::fromUtf8(p.mid(i + 1, len)));
            i += 1 + len;
        }
        return QString();
    }
}

QByteArray SmartHomeMdns::buildQuery(const QString &service)
{
    QByteArray q;
    q.append(QByteArray::fromHex("000000000001000000000000"));   // ID 0, Flags 0, 1 Frage
    for (const QString &label : service.split('.', Qt::SkipEmptyParts))
    {
        const QByteArray l = label.toUtf8().left(63);
        q.append(char(l.size()));
        q.append(l);
    }
    q.append(char(0));
    q.append(QByteArray::fromHex("000c8001"));   // PTR, Klasse IN + „unicast response“
    return q;
}

QList<SmartHomeMdns::Service> SmartHomeMdns::parseResponse(const QByteArray &p, const QString &service)
{
    QList<Service> out;
    if (p.size() < 12)
        return out;
    const int qd = u16(p, 4);
    const int rr = u16(p, 6) + u16(p, 8) + u16(p, 10);
    int pos = 12;
    bool ok = true;
    for (int i = 0; i < qd && ok; i++)
    {
        readName(p, pos, ok);
        pos += 4;
    }
    if (!ok || pos > p.size())
        return out;

    QStringList instances;
    QMap<QString, QPair<QString, quint16>> srv;
    QMap<QString, QMap<QString, QString>> txt;
    QMap<QString, QHostAddress> addr;
    const QString svc = service.toLower();
    for (int i = 0; i < rr; i++)
    {
        const QString name = readName(p, pos, ok);
        if (!ok || pos + 10 > p.size())
            break;
        const int type = u16(p, pos), len = u16(p, pos + 8);
        const int data = pos + 10;
        pos = data + len;
        if (pos > p.size())
            break;
        if (type == TypePtr && name.toLower() == svc)
        {
            int dp = data;
            bool nok;
            const QString inst = readName(p, dp, nok);
            if (nok && !instances.contains(inst, Qt::CaseInsensitive))
                instances.append(inst);
        }
        else if (type == TypeSrv && len >= 7)
        {
            int dp = data + 6;
            bool nok;
            const QString target = readName(p, dp, nok);
            if (nok)
                srv.insert(name.toLower(), { target, u16(p, data + 4) });
        }
        else if (type == TypeTxt)
        {
            QMap<QString, QString> kv;
            for (int t = data; t < data + len;)
            {
                const int l = uchar(p.at(t));
                const QString s = QString::fromUtf8(p.mid(t + 1, qMin(l, data + len - t - 1)));
                const int eq = s.indexOf('=');
                if (eq > 0)
                    kv.insert(s.left(eq).toLower(), s.mid(eq + 1));
                t += 1 + l;
            }
            txt.insert(name.toLower(), kv);
        }
        else if (type == TypeA && len == 4)
        {
            const quint32 ip = (quint32(uchar(p.at(data))) << 24) | (quint32(uchar(p.at(data + 1))) << 16)
                               | (quint32(uchar(p.at(data + 2))) << 8) | quint32(uchar(p.at(data + 3)));
            addr.insert(name.toLower(), QHostAddress(ip));
        }
    }
    for (const QString &inst : instances)
    {
        Service s;
        s.instance = inst;
        const auto sv = srv.value(inst.toLower());
        s.host = sv.first;
        s.port = sv.second;
        s.txt = txt.value(inst.toLower());
        s.address = addr.value(s.host.toLower());
        out.append(s);
    }
    return out;
}

/*********************************************************************
 * Suche
 *********************************************************************/

SmartHomeMdnsBrowser::SmartHomeMdnsBrowser(QObject *parent)
    : QObject(parent)
{
}

SmartHomeMdnsBrowser::~SmartHomeMdnsBrowser()
{
    stop();
}

void SmartHomeMdnsBrowser::start(const QString &service, int msecs)
{
    stop();
    m_results.clear();
    m_service = service;
    m_sends = 0;
    m_socket = new QUdpSocket(this);
    if (!m_socket->bind(QHostAddress::AnyIPv4, 0))
    {
        stop();
        QTimer::singleShot(0, this, &SmartHomeMdnsBrowser::finished);
        return;
    }
    connect(m_socket, &QUdpSocket::readyRead, this, &SmartHomeMdnsBrowser::slotReadyRead);
    slotSend();
    // UDP kann verloren gehen: zweimal nachfragen (Zeitgeber eines früheren Suchlaufs wirken nicht mehr)
    const int gen = ++m_gen;
    QTimer::singleShot(msecs / 3, this, [this, gen]() { if (gen == m_gen) slotSend(); });
    QTimer::singleShot(2 * msecs / 3, this, [this, gen]() { if (gen == m_gen) slotSend(); });
    QTimer::singleShot(msecs, this, [this, gen]()
    {
        if (gen != m_gen)
            return;
        stop();
        emit finished();
    });
}

void SmartHomeMdnsBrowser::slotSend()
{
    if (m_socket == nullptr)
        return;
    QHostAddress target(QStringLiteral("224.0.0.251"));
    quint16 port = 5353;
    // Umleitung nur in den Tests mit der Hue-Attrappe
    const QString over = qEnvironmentVariable("LDC_SMARTHOME_TEST") == QLatin1String("1") ? qEnvironmentVariable("LDC_SMARTHOME_MDNS") : QString();
    if (!over.isEmpty())
    {
        target = QHostAddress(over.section(':', 0, 0));
        port = quint16(over.section(':', 1, 1).toUInt());
    }
    m_socket->writeDatagram(SmartHomeMdns::buildQuery(m_service), target, port);
    m_sends++;
}

void SmartHomeMdnsBrowser::slotReadyRead()
{
    while (m_socket && m_socket->hasPendingDatagrams())
    {
        const QNetworkDatagram dg = m_socket->receiveDatagram(9000);
        for (SmartHomeMdns::Service s : SmartHomeMdns::parseResponse(dg.data(), m_service))
        {
            // ohne A-Eintrag: Absender der Antwort ist das Gerät selbst
            if (s.address.isNull())
                s.address = QHostAddress(dg.senderAddress().toIPv4Address());
            bool dup = false;
            for (const SmartHomeMdns::Service &o : std::as_const(m_results))
                dup = dup || (o.instance.compare(s.instance, Qt::CaseInsensitive) == 0 && o.address == s.address);
            if (!dup && m_results.size() < 32)
                m_results.append(s);
        }
    }
}

void SmartHomeMdnsBrowser::stop()
{
    if (m_socket)
    {
        m_socket->close();
        m_socket->deleteLater();
        m_socket = nullptr;
    }
}
