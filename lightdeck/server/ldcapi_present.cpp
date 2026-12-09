/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_present.cpp – Kopplung an die Präsentation (OpenLP, ProPresenter, HTTP) und Gottesdienst-Planer (ChurchTools)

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

#include <QDate>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRandomGenerator>
#include <QSettings>
#include <QUrlQuery>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "qhttprequest.h"
#include "qhttpresponse.h"
#include "qhttpconnection.h"
#include "doc.h"
#include "function.h"

/*
 * Präsentation (Projekt, Schlüssel "presentation"):
 *   { "enabled": true, "source": "openlp"|"propresenter"|"http", "host": "192.168.1.20", "port": 4316,
 *     "songMoods": true, "fade": 2 (s), "slideCue": <Ablauf-ID>|null,
 *     "rules": [{ "when": "song"|"slide", "text": "Segen", "action": "start"|"stop"|"cue", "function": <ID> }] }
 * Lied → Stimmung (Projekt, Schlüssel "songMoods"): [{ "title": "Großer Gott", "function": <ID> }] – auch vom Planer gefüllt.
 * OpenLP und ProPresenter werden abgefragt (OpenLP: /api/v2/controller/live-items, sonst /api/controller/live/text;
 * ProPresenter 7.9+: /v1/presentation/active und /v1/status/slide). Andere Programme (SongBeamer, Companion, Skripte …)
 * melden sich per HTTP: GET /api/v2/present?key=<Schlüssel>&song=<Titel>&slide=<Text> (Schlüssel: presentation.key.get).
 * Läuft im Gerät, auch ohne offenen Browser.
 *
 * Planer: ChurchTools-Adresse und Login-Token liegen im Gerät (QSettings), der Token geht nie an den Browser.
 * planner.churchtools.events / .agenda fragen nur die eingestellte Adresse (GET, Authorization: Login <Token>).
 */

static const char *CT_URL = "LightDeckConsole/churchtoolsUrl";
static const char *CT_TOKEN = "LightDeckConsole/churchtoolsToken";
static const char *PRESENT_KEY = "LightDeckConsole/presentKey";

static QString norm(const QString &s) { return s.simplified().toLower(); }

QString LdcApi::presentKey() const
{
    QSettings st;
    QString k = st.value(PRESENT_KEY).toString();
    if (k.isEmpty())
    {
        const QString chars = "abcdefghijkmnpqrstuvwxyz23456789";
        for (int i = 0; i < 16; i++)
            k += chars.at(QRandomGenerator::system()->bounded(chars.size()));
        st.setValue(PRESENT_KEY, k);
    }
    return k;
}

void LdcApi::runPresentAction(const QString &action, qint64 fid, const QString &why)
{
    QString method;
    QJsonObject params{ { "id", fid } };
    if (action == "start") method = "function.start";
    else if (action == "stop") method = "function.stop";
    else if (action == "cue") method = "cue.go";
    else return;
    Client internal;
    internal.role = Admin;
    internal.user = QStringLiteral("Präsentation");
    QString errCode, errMsg;
    const QString detail = why + " " + logDetail(method, params);
    dispatch(internal, method, params, errCode, errMsg);
    m_log.add(internal.user, QString(), QString(), method, detail, errMsg);
}

void LdcApi::applyPresentation(const QString &songIn, const QString &slideIn)
{
    const QJsonObject cfg = LdcProjectData::forDoc(m_doc)->value("presentation").toObject();
    const QString song = songIn.simplified(), slide = slideIn.simplified();
    const bool songChanged = norm(song) != norm(m_presentSong);
    const bool slideChanged = songChanged || norm(slide) != norm(m_presentSlide);
    m_presentSong = song;
    m_presentSlide = slide;
    if (!slideChanged)
        return;
    const uint fade = uint(qBound(0.0, cfg.value("fade").toDouble(0) * 1000.0, 60000.0));

    // Lied → Stimmung
    if (songChanged && !song.isEmpty() && cfg.value("songMoods").toBool(true))
    {
        Function *mood = nullptr;
        const QJsonArray moods = LdcProjectData::forDoc(m_doc)->value("songMoods").toArray();
        for (int pass = 0; pass < 2 && mood == nullptr; pass++)
            for (const QJsonValue &v : moods)
            {
                const QString t = norm(v.toObject().value("title").toString());
                const QString s = norm(song);
                const bool hit = pass == 0 ? t == s : (t.size() >= 4 && s.size() >= 4 && (s.contains(t) || t.contains(s)));
                if (t.isEmpty() || !hit)
                    continue;
                mood = m_doc->function(quint32(v.toObject().value("function").toInteger(-1)));
                if (mood)
                    break;
            }
        if (mood != nullptr && mood->id() != m_presentMood)
        {
            if (!mood->isRunning())
                mood->start(m_doc->masterTimer(), FunctionParent::master(), 0, fade, fade);
            Function *old = m_doc->function(m_presentMood);
            if (old != nullptr && old->isRunning())
            {
                old->setOverrideFadeOutSpeed(fade);
                old->stop(FunctionParent::master());
            }
            m_presentMood = mood->id();
            m_log.add(QStringLiteral("Präsentation"), QString(), QString(), "function.start", QString("Lied „%1“ → „%2“").arg(song, mood->name()), QString());
        }
    }
    // jede neue Folie: Ablauf weiter
    const qint64 slideCue = cfg.value("slideCue").toInteger(-1);
    if (slideCue >= 0 && !slide.isEmpty())
        runPresentAction("cue", slideCue, QString("Folie „%1“").arg(slide.left(40)));
    // Regeln: Text im Liedtitel bzw. auf der Folie
    for (const QJsonValue &rv : cfg.value("rules").toArray())
    {
        const QJsonObject r = rv.toObject();
        const QString text = norm(r.value("text").toString());
        const bool onSong = r.value("when").toString() == "song";
        if (text.isEmpty() || (onSong && !songChanged))
            continue;
        if (norm(onSong ? song : slide).contains(text))
            runPresentAction(r.value("action").toString(), r.value("function").toInteger(-1), QString("„%1“").arg(r.value("text").toString()));
    }
    m_presentState.insert("song", song);
    m_presentState.insert("slide", slide.left(300));
    m_presentState.insert("mood", m_doc->function(m_presentMood) ? QJsonValue(m_doc->function(m_presentMood)->name()) : QJsonValue());
    m_presentState.insert("at", QDateTime::currentDateTime().toString(Qt::ISODate));
    broadcast("project", "presentation.state", m_presentState);
}

void LdcApi::presentTick()
{
    const QJsonObject cfg = LdcProjectData::forDoc(m_doc)->value("presentation").toObject();
    const QString source = cfg.value("source").toString();
    if (!cfg.value("enabled").toBool() || (source != "openlp" && source != "propresenter") || m_presentBusy)
        return;
    const QString host = cfg.value("host").toString().trimmed();
    const int port = cfg.value("port").toInt(source == "openlp" ? 4316 : 1025);
    if (host.isEmpty() || host.contains('/') || port < 1 || port > 65535)
        return;
    if (m_presentNet == nullptr)
        m_presentNet = new QNetworkAccessManager(this);
    auto get = [this, host, port](const QString &path) {
        QNetworkRequest req(QUrl(QString("http://%1:%2%3").arg(host).arg(port).arg(path)));
        req.setTransferTimeout(1500);
        return m_presentNet->get(req);
    };
    auto fail = [this](const QString &err) {
        m_presentBusy = false;
        if (m_presentState.value("connected").toBool() || m_presentState.value("error").toString() != err)
        {
            m_presentState.insert("connected", false);
            m_presentState.insert("error", err);
            broadcast("project", "presentation.state", m_presentState);
        }
    };
    auto ok = [this, source](const QString &song, const QString &slide) {
        m_presentBusy = false;
        const bool was = m_presentState.value("connected").toBool();
        m_presentState.insert("connected", true);
        m_presentState.insert("error", QJsonValue());
        m_presentState.insert("source", source);
        if (!was)
            broadcast("project", "presentation.state", m_presentState);
        applyPresentation(song, slide);
    };
    m_presentBusy = true;
    if (source == "openlp")
    {
        QNetworkReply *r = get(m_presentOpenlpV1 ? "/api/controller/live/text" : "/api/v2/controller/live-items");
        connect(r, &QNetworkReply::finished, this, [this, r, ok, fail]() {
            r->deleteLater();
            const int status = r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            if (!m_presentOpenlpV1 && status == 404) { m_presentOpenlpV1 = true; m_presentBusy = false; return; }
            if (r->error() != QNetworkReply::NoError) { fail("OpenLP nicht erreichbar: " + r->errorString()); return; }
            QJsonObject o = QJsonDocument::fromJson(r->readAll()).object();
            if (m_presentOpenlpV1) o = o.value("results").toObject();
            QString slide;
            for (const QJsonValue &s : o.value("slides").toArray())
                if (s.toObject().value("selected").toBool()) { slide = s.toObject().value("text").toString(); break; }
            const QString song = o.value("title").toString(o.value("item").toVariant().toString());
            ok(song, slide);
        });
    }
    else
    {
        QNetworkReply *r = get("/v1/presentation/active");
        connect(r, &QNetworkReply::finished, this, [this, r, get, ok, fail]() {
            r->deleteLater();
            if (r->error() != QNetworkReply::NoError) { fail("ProPresenter nicht erreichbar: " + r->errorString()); return; }
            const QString song = QJsonDocument::fromJson(r->readAll()).object().value("presentation").toObject().value("id").toObject().value("name").toString();
            QNetworkReply *r2 = get("/v1/status/slide");
            connect(r2, &QNetworkReply::finished, this, [r2, song, ok, fail]() {
                r2->deleteLater();
                if (r2->error() != QNetworkReply::NoError) { fail("ProPresenter: " + r2->errorString()); return; }
                ok(song, QJsonDocument::fromJson(r2->readAll()).object().value("current").toObject().value("text").toString());
            });
        });
    }
}

bool LdcApi::handlePresentHttp(QHttpRequest *req, QHttpResponse *resp)
{
    if (req->url().path() != "/api/v2/present")
        return false;
    // „+“ als Leerzeichen (Formular-Kodierung, z. B. aus Skripten); ein echtes Plus kommt als %2B
    const QUrlQuery q(req->url().query(QUrl::FullyEncoded).replace('+', "%20"));
    auto reply = [&](int status, const QJsonObject &o) {
        const QByteArray body = QJsonDocument(o).toJson(QJsonDocument::Compact);
        resp->setHeader("Content-Type", "application/json; charset=utf-8");
        resp->setHeader("Cache-Control", "no-store");
        resp->setHeader("Content-Length", QString::number(body.size()));
        resp->writeHead(status);
        resp->end(body);
        return true;
    };
    if (q.queryItemValue("key") != presentKey())
        return reply(403, QJsonObject{ { "error", QJsonObject{ { "code", "forbidden" }, { "message", "Schlüssel fehlt oder falsch" } } } });
    const QJsonObject cfg = LdcProjectData::forDoc(m_doc)->value("presentation").toObject();
    if (!cfg.value("enabled").toBool())
        return reply(409, QJsonObject{ { "error", QJsonObject{ { "code", "off" }, { "message", "Kopplung an die Präsentation ist aus" } } } });
    const QString song = q.hasQueryItem("song") ? q.queryItemValue("song", QUrl::FullyDecoded) : m_presentSong;
    const QString slide = q.queryItemValue("slide", QUrl::FullyDecoded);
    m_presentState.insert("connected", true);
    m_presentState.insert("source", "http");
    applyPresentation(song, slide);
    return reply(200, QJsonObject{ { "ok", true }, { "song", m_presentSong }, { "mood", m_presentState.value("mood") } });
}

// ---------------------------------------------------------------- Planer: ChurchTools
bool LdcApi::startAsync(QHttpConnection *conn, const QJsonValue &id, const QString &method, const QJsonObject &params)
{
    if (method != "planner.churchtools.events" && method != "planner.churchtools.agenda")
        return false;
    auto answer = [this, conn, id](const QJsonValue &result, const QString &code = QString(), const QString &msg = QString()) {
        if (!m_clients.contains(conn))
            return;
        QJsonObject resp{ { "id", id } };
        if (code.isEmpty()) resp.insert("result", result);
        else resp.insert("error", QJsonObject{ { "code", code }, { "message", msg } });
        send(conn, resp);
    };
    QSettings st;
    const QString base = st.value(CT_URL).toString();
    const QString token = st.value(CT_TOKEN).toString();
    if (base.isEmpty() || token.isEmpty())
    {
        answer(QJsonValue(), "invalid", "ChurchTools ist noch nicht eingerichtet (Adresse und Login-Token, nur Admin)");
        return true;
    }
    QString path;
    if (method == "planner.churchtools.events")
    {
        const QDate d = QDate::currentDate();
        path = QString("/api/events?from=%1&to=%2").arg(d.addDays(-1).toString(Qt::ISODate), d.addDays(42).toString(Qt::ISODate));
    }
    else
    {
        const qint64 ev = params.value("event").toInteger(-1);
        if (ev < 0)
        {
            answer(QJsonValue(), "invalid", "\"event\" fehlt");
            return true;
        }
        path = QString("/api/events/%1/agenda").arg(ev);
    }
    if (m_presentNet == nullptr)
        m_presentNet = new QNetworkAccessManager(this);
    QNetworkRequest req(QUrl(base + path));
    req.setRawHeader("Authorization", "Login " + token.toUtf8());
    req.setRawHeader("Accept", "application/json");
    req.setTransferTimeout(10000);
    QNetworkReply *r = m_presentNet->get(req);
    connect(r, &QNetworkReply::finished, this, [r, method, answer]() {
        r->deleteLater();
        const int status = r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (status == 401 || status == 403) { answer(QJsonValue(), "forbidden", "ChurchTools lehnt den Login-Token ab"); return; }
        if (r->error() != QNetworkReply::NoError) { answer(QJsonValue(), "failed", "ChurchTools nicht erreichbar: " + r->errorString()); return; }
        const QJsonValue data = QJsonDocument::fromJson(r->readAll()).object().value("data");
        QJsonArray out;
        if (method == "planner.churchtools.events")
        {
            for (const QJsonValue &e : data.toArray())
            {
                const QJsonObject o = e.toObject();
                out.append(QJsonObject{ { "id", o.value("id") }, { "name", o.value("name") }, { "start", o.value("startDate") } });
            }
        }
        else
        {
            for (const QJsonValue &it : data.toObject().value("items").toArray())
            {
                const QJsonObject o = it.toObject();
                const QJsonObject song = o.value("song").toObject();
                const QString type = o.value("type").toString();
                const QString title = !song.value("title").toString().isEmpty() ? song.value("title").toString() : o.value("title").toString();
                if (title.isEmpty())
                    continue;
                out.append(QJsonObject{ { "title", title.left(200) }, { "type", type == "song" || !song.isEmpty() ? "song" : (type == "header" ? "header" : "item") },
                                        { "note", o.value("note").toString().left(200) } });
            }
        }
        answer(out);
    });
    return true;
}

QJsonValue LdcApi::dispatchPresent(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    QSettings st;
    if (method == "presentation.state")
        return m_presentState;
    if (method == "presentation.key.get")
        return QJsonObject{ { "key", presentKey() }, { "path", "/api/v2/present" } };
    if (method == "presentation.event")
    {
        applyPresentation(params.contains("song") ? params.value("song").toString() : m_presentSong, params.value("slide").toString());
        return m_presentState;
    }
    if (method == "planner.churchtools.settings.get")
        return QJsonObject{ { "url", st.value(CT_URL).toString() }, { "hasToken", !st.value(CT_TOKEN).toString().isEmpty() } };
    if (method == "planner.churchtools.settings.set")
    {
        QString url = params.value("url").toString().trimmed();
        while (url.endsWith('/'))
            url.chop(1);
        const QUrl u(url);
        if (!url.isEmpty() && (!u.isValid() || (u.scheme() != "https" && u.scheme() != "http") || u.host().isEmpty() || !u.path().isEmpty()))
        {
            errCode = "invalid"; errMsg = "Adresse wie https://gemeinde.church.tools angeben";
            return QJsonValue();
        }
        st.setValue(CT_URL, url);
        if (params.contains("token"))
            st.setValue(CT_TOKEN, params.value("token").toString().trimmed());
        return QJsonObject{ { "url", url }, { "hasToken", !st.value(CT_TOKEN).toString().isEmpty() } };
    }
    errCode = "unknown"; errMsg = "Unbekannte Methode: " + method;
    return QJsonValue();
}
