/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcpresentsrc.cpp – Anschluss an Liedtext-Programme: OpenLP (HTTP + WebSocket), ProPresenter (HTTP + Stream), SongBeamer (OSC/UDP)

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

// Quellen und Belege: lightdeck/docs/KONZEPT-BEAMER.md, Abschnitt 3.
//  OpenLP 3.x: GET /api/v2/controller/live-items (Element mit allen Folien, gewählte hat "selected", Lied-Folien tragen die
//    Vers-Marke in "tag", Art des Elements in "name": songs, bibles, custom, presentations, images, media); WebSocket (Port 4317)
//    schickt {results: {item, slide, blank, theme, display …}} bei jeder Änderung → dann einmal neu holen. Rückfall: Abfrage
//    alle 0,7 s; OpenLP 2.4: /api/controller/live/text (ohne Marke).
//  ProPresenter 7.9+: GET /v1/presentation/slide_index (?chunked=true = Stream, eine JSON-Antwort je Änderung) →
//    {presentation_index: {index, presentation_id: {uuid, name}}}; die Präsentation (Gruppen mit Namen „Verse 1“ und ihren
//    Folien) einmal je Präsentation holen: /v1/presentation/{uuid}, sonst /v1/presentation/active (neuere Fassungen), sonst
//    /v1/presentation/current (OpenAPI 7.9) – der erste Weg, der antwortet, wird gemerkt. Ohne slide_index: alter Weg
//    /v1/presentation/active + /v1/status/slide (nur Titel und Text). Einen festen Standard-Port gibt es nicht (in ProPresenter
//    unter Einstellungen › Netzwerk ablesen).
//  SongBeamer ab 6.04: OSC über UDP an Port 10023; /xremote abonniert alle Änderungen für 10 s (hier alle 8 s erneuert);
//    /presentation/pagecaption (Versmarker), /presentation/filename (.sng = Lied), /presentation/page. Antworten werden nur von
//    der eingestellten Adresse angenommen.

#include <QDateTime>
#include <QFileInfo>
#include <QHostInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QNetworkDatagram>
#include <QRegularExpression>
#include <QUdpSocket>
#include <QUrl>
#include <QWebSocket>
#include <QtEndian>
#include <QtNumeric>
#include <QTimer>
#include <climits>
#include <cstring>

#include "ldcpresentsrc.h"

namespace
{
const qint64 kSmall = 256 * 1024;          ///< Antworten ohne Bilder
const qint64 kLiveItems = 4 * 1024 * 1024; ///< OpenLP: alle Folien eines Elements (Text, ggf. Vorschaubilder-Pfade)
const qint64 kPresentation = 8 * 1024 * 1024; ///< ProPresenter: Präsentation mit Vorschaubildern (Base64)
const int kOscMax = 8192;

qint64 now() { return QDateTime::currentMSecsSinceEpoch(); }

QJsonObject makeEvent(const QString &source, const QString &title, const QString &ref, const QString &type,
                      const QString &label, int index, const QString &text, int occ = 0)
{
    return QJsonObject{ { "source", source }, { "title", title.left(400) }, { "ref", ref.left(400) }, { "type", type },
                        { "label", label.left(100) }, { "index", index }, { "text", text.left(600) }, { "occ", occ } };
}

/** das wievielte Vorkommen der Marke an Stelle index (zusammenhängende Folien mit gleicher Marke zählen als eins) */
int occurrence(const QStringList &labels, int index)
{
    if (index < 0 || index >= labels.size() || labels.at(index).isEmpty())
        return 0;
    int occ = 0;
    for (int i = 0; i <= index; i++)
        if (labels.at(i) == labels.at(index) && (i == 0 || labels.at(i - 1) != labels.at(index)))
            occ++;
    return occ;
}

/** OSC: Zeichenkette ab pos (mit Nullen auf 4 Byte aufgefüllt); false = kaputt */
bool oscString(const QByteArray &p, int &pos, QByteArray &out)
{
    const int end = p.indexOf('\0', pos);
    if (end < 0)
        return false;
    out = p.mid(pos, end - pos);
    pos = (end + 4) & ~3;
    return pos <= p.size();
}

QByteArray oscPad(const QByteArray &s)
{
    QByteArray out = s;
    out.append('\0');
    while (out.size() % 4)
        out.append('\0');
    return out;
}
}

LdcPresentSource::LdcPresentSource(QObject *parent)
    : QObject(parent)
{
}

LdcPresentSource::~LdcPresentSource()
{
    if (m_stream)
        m_stream->abort();
}

bool LdcPresentSource::isLanAddress(const QHostAddress &addrIn)
{
    if (addrIn.isNull())
        return false;
    QHostAddress addr = addrIn;
    bool v4ok = false;
    const quint32 mapped = addr.toIPv4Address(&v4ok);
    if (v4ok)
        addr = QHostAddress(mapped);
    if (addr.isLoopback())
        return true;
    if (addr.protocol() == QAbstractSocket::IPv4Protocol)
    {
        const quint32 v = addr.toIPv4Address();
        return (v >> 24) == 10 || (v >> 20) == ((172u << 4) | 1u) || (v >> 16) == ((192u << 8) | 168u) || (v >> 16) == ((169u << 8) | 254u);
    }
    return addr.isLinkLocal() || addr.isUniqueLocalUnicast();
}

QString LdcPresentSource::transport() const
{
    if (m_source == "openlp")
        return m_wsUp ? QStringLiteral("websocket") : QStringLiteral("abfrage");
    if (m_source == "propresenter")
        return m_streamUp ? QStringLiteral("stream") : QStringLiteral("abfrage");
    if (m_source == "songbeamer")
        return QStringLiteral("osc");
    return QString();
}

void LdcPresentSource::emitEvent(const QJsonObject &ev)
{
    // Abfragen liefern meist dasselbe: nur Änderungen weitergeben (spart die Zuordnung im Server)
    const QByteArray sig = QJsonDocument(ev).toJson(QJsonDocument::Compact);
    if (sig == m_lastEvent)
        return;
    m_lastEvent = sig;
    emit presentEvent(ev);
}

void LdcPresentSource::setStatus(bool ok, const QString &errorIn)
{
    const QString error = errorIn.left(200);
    if (ok == m_connected && error == m_error)
        return;
    m_connected = ok;
    m_error = error;
    emit status(ok, error);
}

void LdcPresentSource::configure(const QString &source, const QString &host, int port, int auxPort)
{
    if (source == m_source && host == m_host && port == m_port && auxPort == m_aux)
        return;
    m_gen++;
    m_source = source;
    m_host = host;
    m_port = port;
    m_aux = auxPort;
    m_addr.clear();
    m_resolving = false;
    m_busy = false;
    m_lastPoll = 0;
    // alles Alte schließen
    if (m_ws)
    {
        m_ws->disconnect(this);
        m_ws->abort();
        m_ws->deleteLater();
        m_ws = nullptr;
    }
    m_wsUp = m_wsDirty = m_olV1 = m_olBlank = false;
    m_wsRetryAt = 0;
    m_wsFails = 0;
    if (m_stream)
    {
        m_stream->disconnect(this);
        m_stream->abort();
        m_stream->deleteLater();
    }
    m_stream = nullptr;
    m_streamBuf.clear();
    m_streamUp = m_noStream = m_proLegacy = m_proFetching = false;
    m_streamRetryAt = 0;
    m_proMode = 0;
    m_proUuid.clear();
    m_proTitle.clear();
    m_proLabels.clear();
    m_proIndex = -1;
    m_proError.clear();
    if (m_udp)
    {
        m_udp->disconnect(this);
        m_udp->close();
        m_udp->deleteLater();
        m_udp = nullptr;
    }
    m_sbSent = m_sbRx = 0;
    m_sbCaption.clear();
    m_sbFile.clear();
    m_sbState.clear();
    m_sbPage = -1;
    m_connected = false;
    m_error.clear();
    m_lastEvent.clear();
}

void LdcPresentSource::resolve()
{
    static const QRegularExpression hostRx("^[A-Za-z0-9._:%-]{1,253}$");
    const QString host = m_host.trimmed();
    if (host.isEmpty())
    {
        setStatus(false, QStringLiteral("Rechner (IP) fehlt"));
        return;
    }
    if (!hostRx.match(host).hasMatch())
    {
        setStatus(false, QStringLiteral("Rechner-Adresse ungültig"));
        return;
    }
    const QHostAddress literal(host);
    if (!literal.isNull())
    {
        if (!isLanAddress(literal))
        {
            setStatus(false, QStringLiteral("Adresse liegt nicht im lokalen Netz – nur Rechner im eigenen Netz sind erlaubt"));
            return;
        }
        m_addr = literal;
        return;
    }
    if (m_resolving)
        return;
    m_resolving = true;
    const quint64 gen = m_gen;
    QHostInfo::lookupHost(host, this, [this, gen](const QHostInfo &info) {
        if (gen != m_gen)
            return;
        m_resolving = false;
        for (const QHostAddress &a : info.addresses())
            if (isLanAddress(a))
            {
                m_addr = a;
                return;
            }
        setStatus(false, info.addresses().isEmpty() ? QStringLiteral("Rechner nicht gefunden (Name im Netz unbekannt)")
                                                     : QStringLiteral("Adresse liegt nicht im lokalen Netz – nur Rechner im eigenen Netz sind erlaubt"));
    });
}

void LdcPresentSource::tick()
{
    if (m_source != "openlp" && m_source != "propresenter" && m_source != "songbeamer")
        return;
    if (m_port < 1 || m_port > 65535)
    {
        setStatus(false, m_source == "propresenter" ? QStringLiteral("Port fehlt – in ProPresenter unter Einstellungen › Netzwerk ablesen")
                                                    : QStringLiteral("Port fehlt oder ist ungültig"));
        return;
    }
    if (m_addr.isNull())
    {
        resolve();
        if (m_addr.isNull())
            return;
    }
    if (m_net == nullptr)
        m_net = new QNetworkAccessManager(this);
    if (m_source == "openlp")
        openlpTick();
    else if (m_source == "propresenter")
        proTick();
    else
        sbTick();
}

QNetworkReply *LdcPresentSource::get(const QString &path, qint64 limit, int timeoutMs,
                                     std::function<void(int, const QByteArray &, const QString &)> done)
{
    QUrl url;
    url.setScheme("http");
    url.setHost(m_addr.toString());
    url.setPort(m_port);
    url.setPath(path.section('?', 0, 0));
    if (path.contains('?'))
        url.setQuery(path.section('?', 1));
    QNetworkRequest req(url);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::ManualRedirectPolicy);
    req.setRawHeader("Accept", "application/json");
    if (timeoutMs > 0)
        req.setTransferTimeout(timeoutMs);
    QNetworkReply *r = m_net->get(req);
    const quint64 gen = m_gen;
    // Größenlimit: schon an der Längenangabe bzw. während des Ladens abbrechen (Streams: limit 0, Grenze je Antwort im Puffer)
    if (limit > 0)
    {
        connect(r, &QNetworkReply::metaDataChanged, r, [r, limit]() {
            if (r->header(QNetworkRequest::ContentLengthHeader).toLongLong() > limit)
            {
                r->setProperty("ldcTooBig", true);
                r->abort();
            }
        });
        connect(r, &QNetworkReply::downloadProgress, r, [r, limit](qint64 got, qint64) {
            if (got > limit)
            {
                r->setProperty("ldcTooBig", true);
                r->abort();
            }
        });
    }
    if (!done)
        return r;
    connect(r, &QNetworkReply::finished, this, [this, r, gen, limit, done]() {
        r->deleteLater();
        if (gen != m_gen)
            return;
        const int status = r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (status >= 300 && status < 400)
        {
            done(status, QByteArray(), QStringLiteral("Weiterleitung wird nicht verfolgt"));
            return;
        }
        if (r->property("ldcTooBig").toBool())
        {
            done(status, QByteArray(), QStringLiteral("Antwort zu groß"));
            return;
        }
        if (r->error() != QNetworkReply::NoError && status != 404)
        {
            done(status, QByteArray(), r->error() == QNetworkReply::OperationCanceledError ? QStringLiteral("keine Antwort (Zeitlimit)") : r->errorString());
            return;
        }
        const QByteArray body = r->read(limit + 1);
        if (body.size() > limit)
        {
            done(status, QByteArray(), QStringLiteral("Antwort zu groß"));
            return;
        }
        done(status, body, QString());
    });
    return r;
}

// ---------------------------------------------------------------- OpenLP

void LdcPresentSource::openlpTick()
{
    // WebSocket (Meldung bei Änderung); fällt er aus: nach 5–15 s neu versuchen, solange abfragen
    if (!m_olV1 && m_aux > 0 && m_aux <= 65535 && m_ws == nullptr && now() >= m_wsRetryAt)
    {
        m_ws = new QWebSocket(QString(), QWebSocketProtocol::VersionLatest, this);
        m_ws->setMaxAllowedIncomingMessageSize(kSmall);
        m_ws->setMaxAllowedIncomingFrameSize(kSmall);
        connect(m_ws, &QWebSocket::connected, this, [this]() {
            m_wsUp = true;
            m_wsFails = 0;
            m_wsDirty = true;
        });
        connect(m_ws, &QWebSocket::textMessageReceived, this, &LdcPresentSource::openlpWsMessage);
        connect(m_ws, &QWebSocket::binaryMessageReceived, this, [this](const QByteArray &b) { openlpWsMessage(QString::fromUtf8(b)); });
        connect(m_ws, &QWebSocket::stateChanged, this, [this](QAbstractSocket::SocketState st) {
            if (st != QAbstractSocket::UnconnectedState || m_ws == nullptr)
                return;
            m_wsUp = false;
            m_wsFails = qMin(m_wsFails + 1, 3);
            m_wsRetryAt = now() + 5000 * m_wsFails;   // 5, 10, 15 s
            m_ws->disconnect(this);
            m_ws->deleteLater();
            m_ws = nullptr;
        });
        QUrl url;
        url.setScheme("ws");
        url.setHost(m_addr.toString());
        url.setPort(m_aux);
        url.setPath("/");
        m_ws->open(url);
        // keine Antwort in 3 s: aufgeben, weiter abfragen
        QPointer<QWebSocket> ws = m_ws;
        QTimer::singleShot(3000, this, [ws]() {
            if (ws && ws->state() != QAbstractSocket::ConnectedState)
                ws->abort();
        });
    }
    // abfragen: ohne WebSocket bei jedem Takt, mit WebSocket nur nach einer Meldung und zur Sicherheit alle 5 s
    if (!m_busy && (!m_wsUp || m_wsDirty || now() - m_lastPoll > 5000))
        openlpPoll();
}

void LdcPresentSource::openlpWsMessage(const QString &msg)
{
    const QJsonObject r = QJsonDocument::fromJson(msg.left(int(kSmall)).toUtf8()).object().value("results").toObject();
    if (r.isEmpty())
        return;
    const bool blank = r.value("blank").toBool() || r.value("theme").toBool() || r.value("display").toBool();
    if (blank != m_olBlank)
        m_olBlank = blank;
    m_wsDirty = true;
    if (!m_busy)
        openlpPoll();
}

void LdcPresentSource::openlpPoll()
{
    m_busy = true;
    m_wsDirty = false;
    m_lastPoll = now();
    get(m_olV1 ? "/api/controller/live/text" : "/api/v2/controller/live-items", kLiveItems, 1500,
        [this](int status, const QByteArray &body, const QString &err) {
            m_busy = false;
            if (!m_olV1 && status == 404)
            {
                m_olV1 = true;   // OpenLP 2.4: alte API (ohne Vers-Marke)
                return;
            }
            if (!err.isEmpty() || status != 200)
            {
                setStatus(false, QStringLiteral("OpenLP nicht erreichbar: %1").arg(err.isEmpty() ? QString("HTTP %1").arg(status) : err));
                return;
            }
            QJsonParseError perr;
            QJsonObject o = QJsonDocument::fromJson(body, &perr).object();
            if (perr.error != QJsonParseError::NoError)
            {
                setStatus(false, QStringLiteral("OpenLP: Antwort ist kein gültiges JSON"));
                return;
            }
            setStatus(true, QString());
            if (m_olV1)
                o = o.value("results").toObject();
            QString tag, text;
            QStringList tags;
            int index = -1;
            const QJsonArray slides = o.value("slides").toArray();
            for (const QJsonValue &s : slides)
            {
                const QJsonObject so = s.toObject();
                tags.append(so.value("tag").isString() ? so.value("tag").toString().left(40) : QString());
                if (so.value("selected").toBool() && index < 0)
                {
                    index = tags.size() - 1;
                    text = so.value("text").toString();
                    tag = tags.last();
                }
                if (tags.size() >= 5000)
                    break;
            }
            const QString plugin = o.value("name").toString();
            QString type;
            if (plugin == "songs") type = "song";
            else if (plugin == "bibles") type = "reading";
            else if (plugin == "custom" || plugin == "presentations" || plugin == "images" || plugin == "media") type = "other";
            const QString title = o.value("title").toString(o.value("item").toVariant().toString());
            if (m_olBlank || (title.isEmpty() && slides.isEmpty()))
                type = "blank";
            emitEvent(makeEvent("openlp", title, o.value("id").toVariant().toString(), type, tag, index, text, occurrence(tags, index)));
        });
}

// ---------------------------------------------------------------- ProPresenter

void LdcPresentSource::proTick()
{
    if (m_proLegacy)
    {
        if (!m_busy)
            proLegacyPoll();
        return;
    }
    // Stream: eine Verbindung, ProPresenter schickt bei jeder Änderung eine Antwort
    if (!m_noStream && m_stream == nullptr && now() >= m_streamRetryAt)
    {
        m_streamBuf.clear();
        m_scan = StreamScan();
        m_stream = get("/v1/presentation/slide_index?chunked=true", 0, 0, nullptr);
        QNetworkReply *s = m_stream;
        connect(s, &QNetworkReply::readyRead, this, &LdcPresentSource::proStreamData);
        connect(s, &QNetworkReply::finished, this, [this, s]() {
            s->deleteLater();
            const int status = s->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            if (m_stream == s)
                m_stream = nullptr;
            m_streamUp = false;
            if (status == 404 || status == 400)
                m_noStream = true;   // kann nicht streamen: nur abfragen
            m_streamRetryAt = now() + 10000;
        });
    }
    if (!m_streamUp && !m_busy && !m_proFetching)
    {
        m_busy = true;
        m_lastPoll = now();
        get("/v1/presentation/slide_index", kSmall, 1500, [this](int status, const QByteArray &body, const QString &err) {
            m_busy = false;
            if (status == 404)
            {
                m_proLegacy = true;   // ohne slide_index: alter Weg (Titel und Folientext)
                return;
            }
            if (!err.isEmpty() || status != 200)
            {
                setStatus(false, QStringLiteral("ProPresenter nicht erreichbar: %1").arg(err.isEmpty() ? QString("HTTP %1").arg(status) : err));
                return;
            }
            if (m_proError.isEmpty())
                setStatus(true, QString());
            proSlideIndex(QJsonDocument::fromJson(body).object());
        });
    }
}

void LdcPresentSource::proStreamData()
{
    QNetworkReply *s = m_stream;
    if (s == nullptr)
        return;
    m_streamBuf += s->readAll();
    if (m_streamBuf.size() > kSmall)
    {
        s->abort();   // eine einzelne Antwort größer als erlaubt
        return;
    }
    // vollständige JSON-Objekte heraustrennen (Trennzeichen zwischen den Antworten egal); die Suche merkt sich, wie weit sie
    // war – sonst würde jedes kleine Stück den ganzen Puffer neu lesen
    int consumed = 0;
    for (int i = m_scan.pos; i < m_streamBuf.size(); i++)
    {
        const char c = m_streamBuf.at(i);
        m_scan.pos = i + 1;
        if (m_scan.inStr)
        {
            if (m_scan.esc) m_scan.esc = false;
            else if (c == '\\') m_scan.esc = true;
            else if (c == '"') m_scan.inStr = false;
            continue;
        }
        if (c == '"') m_scan.inStr = true;
        else if (c == '{') { if (m_scan.depth++ == 0) m_scan.start = i; }
        else if (c == '}' && m_scan.depth > 0 && --m_scan.depth == 0 && m_scan.start >= 0)
        {
            const QJsonObject o = QJsonDocument::fromJson(m_streamBuf.mid(m_scan.start, i - m_scan.start + 1)).object();
            consumed = i + 1;
            m_scan.start = -1;
            if (o.isEmpty())
                continue;
            if (!m_streamUp)
            {
                m_streamUp = true;
                if (m_proError.isEmpty())
                    setStatus(true, QString());
            }
            proSlideIndex(o.contains("data") && o.value("data").isObject() ? o.value("data").toObject() : o);
        }
    }
    if (m_scan.depth == 0)
        consumed = m_streamBuf.size();
    m_streamBuf.remove(0, consumed);
    m_scan.pos -= consumed;
    if (m_scan.start >= 0)
        m_scan.start -= consumed;
}

void LdcPresentSource::proSlideIndex(const QJsonObject &o)
{
    const QJsonValue piv = o.contains("presentation_index") ? o.value("presentation_index") : QJsonValue(o);
    const QJsonObject pi = piv.toObject();
    if (piv.isNull() || pi.isEmpty() || !pi.contains("index"))
    {
        m_proUuid.clear();
        m_proIndex = -1;
        emitEvent(makeEvent("propresenter", QString(), QString(), "blank", QString(), -1, QString()));
        return;
    }
    const QJsonObject pid = pi.value("presentation_id").toObject();
    const QString uuid = pid.value("uuid").toString(), name = pid.value("name").toString();
    const int index = pi.value("index").toInt(-1);
    m_proIndex = index;
    if (uuid == m_proUuid && name == m_proTitle)
    {
        if (!m_proError.isEmpty())
            return;   // diese Präsentation war nicht lesbar: Licht bleibt
        proEmit(index);
        return;
    }
    if (m_proFetching)
        return;   // die neue Präsentation wird gerade geholt; danach gilt m_proIndex
    proFetch(uuid, name, index, m_proMode);
}

void LdcPresentSource::proFetch(const QString &uuid, const QString &name, int index, int mode)
{
    static const QRegularExpression uuidRx(QRegularExpression::anchoredPattern("[0-9A-Fa-f-]{1,64}"));
    if (mode == 0 && !uuidRx.match(uuid).hasMatch())
        mode = 1;
    if (mode > 2)
    {
        // keine Präsentation lesbar: nur Titel, ohne Teile
        m_proFetching = false;
        m_proUuid = uuid;
        m_proTitle = name;
        m_proLabels.clear();
        proEmit(m_proIndex);
        return;
    }
    m_proFetching = true;
    const QString path = mode == 0 ? "/v1/presentation/" + uuid : mode == 1 ? QStringLiteral("/v1/presentation/active") : QStringLiteral("/v1/presentation/current");
    get(path, kPresentation, 4000, [this, uuid, name, index, mode](int status, const QByteArray &body, const QString &err) {
        if (status == 404 || status == 400 || (err.isEmpty() && status != 200))
        {
            proFetch(uuid, name, index, mode + 1);
            return;
        }
        m_proFetching = false;
        if (!err.isEmpty())
        {
            // nicht bei jeder Abfrage neu laden: als bekannt (ohne Teile) merken, Fehler bleibt sichtbar bis zur nächsten Präsentation
            m_proUuid = uuid;
            m_proTitle = name;
            m_proLabels.clear();
            m_proError = QStringLiteral("ProPresenter: Präsentation nicht lesbar: %1").arg(err);
            setStatus(false, m_proError);
            return;
        }
        m_proError.clear();
        setStatus(true, QString());
        m_proMode = mode;
        const QJsonObject root = QJsonDocument::fromJson(body).object();
        const QJsonObject p = root.contains("presentation") ? root.value("presentation").toObject() : root;
        QStringList labels;
        for (const QJsonValue &g : p.value("groups").toArray())
        {
            const QString gname = g.toObject().value("name").toString().left(100);
            const int n = g.toObject().value("slides").toArray().size();
            for (int i = 0; i < n && labels.size() < 5000; i++)
                labels.append(gname);
        }
        m_proUuid = uuid;
        m_proTitle = name.isEmpty() ? p.value("id").toObject().value("name").toString() : name;
        m_proLabels = labels;
        proEmit(m_proIndex);
    });
}

void LdcPresentSource::proEmit(int index)
{
    const QString label = index >= 0 && index < m_proLabels.size() ? m_proLabels.at(index) : QString();
    // ProPresenter unterscheidet Lieder nicht von anderen Präsentationen: Art leer (Lied, außer Marke/Titel sagt anderes)
    emitEvent(makeEvent("propresenter", m_proTitle, m_proUuid.isEmpty() ? m_proTitle : m_proUuid, QString(), label, index, QString(),
                         occurrence(m_proLabels, index)));
}

void LdcPresentSource::proLegacyPoll()
{
    m_busy = true;
    get("/v1/presentation/active", kPresentation, 1500, [this](int status, const QByteArray &body, const QString &err) {
        if (!err.isEmpty() || status != 200)
        {
            m_busy = false;
            setStatus(false, QStringLiteral("ProPresenter nicht erreichbar: %1").arg(err.isEmpty() ? QString("HTTP %1").arg(status) : err));
            return;
        }
        const QJsonObject id = QJsonDocument::fromJson(body).object().value("presentation").toObject().value("id").toObject();
        const QString song = id.value("name").toString(), uuid = id.value("uuid").toString();
        get("/v1/status/slide", kSmall, 1500, [this, song, uuid](int status2, const QByteArray &body2, const QString &err2) {
            m_busy = false;
            if (!err2.isEmpty() || status2 != 200)
            {
                setStatus(false, QStringLiteral("ProPresenter nicht erreichbar: %1").arg(err2.isEmpty() ? QString("HTTP %1").arg(status2) : err2));
                return;
            }
            setStatus(true, QString());
            const QString text = QJsonDocument::fromJson(body2).object().value("current").toObject().value("text").toString();
            emitEvent(makeEvent("propresenter", song, uuid, song.isEmpty() ? QStringLiteral("blank") : QString(), QString(), -1, text));
        });
    });
}

// ---------------------------------------------------------------- SongBeamer (OSC über UDP)

void LdcPresentSource::sbSend(const QByteArray &address)
{
    if (m_udp)
        m_udp->writeDatagram(oscPad(address) + oscPad(","), m_addr, quint16(m_port));
}

void LdcPresentSource::sbTick()
{
    if (m_udp == nullptr)
    {
        m_udp = new QUdpSocket(this);
        if (!m_udp->bind(m_addr.protocol() == QAbstractSocket::IPv6Protocol ? QHostAddress(QHostAddress::AnyIPv6) : QHostAddress(QHostAddress::AnyIPv4), 0))
        {
            setStatus(false, QStringLiteral("SongBeamer: UDP nicht verfügbar: %1").arg(m_udp->errorString()));
            m_udp->deleteLater();
            m_udp = nullptr;
            return;
        }
        connect(m_udp, &QUdpSocket::readyRead, this, &LdcPresentSource::sbRead);
    }
    // /xremote gilt 10 s – alle 8 s erneuern, dazu den aktuellen Stand erfragen
    if (now() - m_sbSent >= 8000)
    {
        m_sbSent = now();
        sbSend("/xremote");
        sbSend("/presentation/filename");
        sbSend("/presentation/pagecaption");
        sbSend("/presentation/page");
    }
    if (m_sbRx > 0 && now() - m_sbRx > 20000)
        setStatus(false, QStringLiteral("SongBeamer antwortet nicht mehr (OSC)"));
    else if (m_sbRx == 0 && now() - m_sbSent > 3000)
        setStatus(false, QStringLiteral("SongBeamer antwortet nicht – OSC eingeschaltet (Extras › Midi / OSC Setup, ab Version 6.04)?"));
}

void LdcPresentSource::sbRead()
{
    bool changed = false;
    const QString before = m_sbFile + '\n' + m_sbCaption + '\n' + QString::number(m_sbPage) + '\n' + m_sbState;
    int n = 0;
    for (; m_udp && m_udp->hasPendingDatagrams() && n < 200; n++)
    {
        if (m_udp->pendingDatagramSize() > kOscMax)
        {
            m_udp->readDatagram(nullptr, 0);   // zu groß: verwerfen statt gekürzt lesen
            m_sbDropped++;
            continue;
        }
        const QNetworkDatagram d = m_udp->receiveDatagram(kOscMax);
        // nur Pakete von der eingestellten Adresse (UDP-Absender ist fälschbar – Wirkung bleibt „Teil umschalten“)
        if (!d.isValid() || !d.senderAddress().isEqual(m_addr, QHostAddress::TolerantConversion) || d.senderPort() != m_port)
        {
            m_sbDropped++;
            continue;
        }
        m_sbRx = now();
        sbMessage(d.data(), 0);
    }
    if (n >= 200 && m_udp && m_udp->hasPendingDatagrams())
        QTimer::singleShot(0, this, &LdcPresentSource::sbRead);   // Flut: den Rest gleich danach, nicht erst beim nächsten Paket
    if (m_sbRx > 0)
        setStatus(true, QString());
    changed = before != m_sbFile + '\n' + m_sbCaption + '\n' + QString::number(m_sbPage) + '\n' + m_sbState;
    if (changed)
        sbEmit();
}

void LdcPresentSource::sbMessage(const QByteArray &p, int depth)
{
    if (p.size() < 4 || p.size() > kOscMax || depth > 2)
        return;
    if (p.startsWith("#bundle"))
    {
        if (p.size() < 16)
            return;
        int pos = 16;   // "#bundle\0" + Zeitstempel
        while (p.size() - pos >= 4)
        {
            const qint32 len = qFromBigEndian<qint32>(p.constData() + pos);
            pos += 4;
            if (len <= 0 || len > p.size() - pos)   // ohne Überlauf: Länge aus dem Paket ist fremd
                return;
            sbMessage(p.mid(pos, len), depth + 1);
            pos += len;
        }
        return;
    }
    int pos = 0;
    QByteArray addr, tags;
    if (!oscString(p, pos, addr) || !addr.startsWith('/'))
        return;
    if (pos >= p.size() || !oscString(p, pos, tags) || !tags.startsWith(','))
        return;
    // nur das erste Argument zählt (Zeichenkette, Ganzzahl oder Kommazahl)
    QString str;
    int num = INT_MIN;
    if (tags.size() >= 2)
    {
        const char t = tags.at(1);
        if (t == 's')
        {
            QByteArray s;
            if (!oscString(p, pos, s))
                return;
            str = QString::fromUtf8(s).left(400);
        }
        else if ((t == 'i' || t == 'f') && pos + 4 <= p.size())
        {
            const quint32 raw = qFromBigEndian<quint32>(p.constData() + pos);
            if (t == 'i')
                num = qint32(raw);
            else
            {
                float f;
                memcpy(&f, &raw, 4);
                num = qIsFinite(f) && qAbs(f) < 1e6 ? int(f) : INT_MIN;
            }
            str = num == INT_MIN ? QString() : QString::number(num);
        }
    }
    if (addr == "/presentation/pagecaption")
        m_sbCaption = str;
    else if (addr == "/presentation/filename")
        m_sbFile = str;
    else if (addr == "/presentation/page")
        m_sbPage = num != INT_MIN ? num : str.toInt();
    else if (addr == "/presentation/state")
        m_sbState = str.toLower();
}

void LdcPresentSource::sbEmit()
{
    // nur der Dateiname (ohne Ordner) – Pfade des Präsentations-PCs gehen niemanden etwas an
    const QString file = m_sbFile.section('\\', -1).section('/', -1);
    const QString title = file.contains('.') ? file.section('.', 0, -2) : file;
    QString type = file.isEmpty() ? QStringLiteral("blank") : file.toLower().endsWith(".sng") ? QStringLiteral("song") : QStringLiteral("other");
    // Zustand als Text (schwarz/Logo/Hintergrund) – Zahlenwerte sind nicht dokumentiert und werden nicht gedeutet
    if (m_sbState.contains("black") || m_sbState.contains("schwarz") || m_sbState.contains("logo") || m_sbState.contains("background")
        || m_sbState.contains("hintergrund"))
        type = QStringLiteral("blank");
    emitEvent(makeEvent("songbeamer", title, file, type, m_sbCaption, m_sbPage, QString()));
}
