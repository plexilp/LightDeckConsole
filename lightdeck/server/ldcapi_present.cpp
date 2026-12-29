/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_present.cpp – Kopplung an die Präsentation (OpenLP, ProPresenter, SongBeamer, PowerPoint, HTTP) und Gottesdienst-Planer (ChurchTools)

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

#include <QCryptographicHash>
#include <QDate>
#include <QFile>
#include <QFileInfo>
#include <QJSEngine>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRandomGenerator>
#include <QSettings>
#include <QUrlQuery>
#include <QTimer>
#include <memory>

#include "ldcapi.h"
#include "ldcpresentsrc.h"
#include "ldcprojectdata.h"
#include "qhttprequest.h"
#include "qhttpresponse.h"
#include "qhttpconnection.h"
#include "doc.h"
#include "function.h"

/*
 * Präsentation (Projekt, Schlüssel "presentation"):
 *   { "enabled": true, "source": "openlp"|"propresenter"|"songbeamer"|"powerpoint"|"http", "host": "192.168.1.20", "port": 4316,
 *     "wsPort": 4317 (OpenLP-WebSocket), "follow": "parts"|"cues", "manual": "pause"|"follow", "learn": true,
 *     "otherMood": <ID>|null (Nicht-Lied), "readingMood": <ID>|null (Lesung/Bibeltext, sonst otherMood),
 *     "songMoods": true, "fade": 2 (s), "slideCue": <Ablauf-ID>|null,
 *     "rules": [{ "when": "song"|"slide", "text": "Segen", "action": "start"|"stop"|"cue", "function": <ID> }] }
 * Lied → Stimmung (Projekt, Schlüssel "songMoods"): [{ "title": "Großer Gott", "function": <ID> }] – auch vom Planer gefüllt.
 * Gelernt (Projekt, Schlüssel "presentMap"): { songs: [{ source, ref, title, song }], parts: [{ label, kind }] } (js/core/presentmatch.js)
 *
 * Paket 5 (lightdeck/docs/KONZEPT-BEAMER.md): Quellen (ldcpresentsrc.cpp) melden { source, title, ref, type, label, index, text };
 * nach 300 ms Ruhe entscheidet presentmatch.decide (QJSEngine, dieselbe Datei wie in der Oberfläche), dann schaltet der Server:
 *   follow "parts": Lied der Bibliothek + Teil über song.go (Gottesdienst-Ablauf, Überblendzeiten wie beim Antippen);
 *                   unbekanntes Lied → Licht bleibt, Hinweis (state.unknown); Nicht-Lied → otherMood/readingMood; leer → Licht bleibt.
 *   follow "cues":  wie bisher – jede neue Folie: Ablauf weiter (slideCue).
 *   Lied → Stimmung (nur, wenn das Lied nicht in der Bibliothek ist) und Regeln gelten in beiden Fällen.
 * Hand hat Vorrang: song.* (bzw. cue.* bei "cues") von Hand → manual "pause": Folgen pausiert bis zum nächsten Lied; "follow": weiter.
 * Schnell-Aus: presentation.follow { on } (Bediener). Höchstens 5 Schaltvorgänge je Sekunde.
 *
 * Eine PowerPoint-Datei mit allen Liedern (oft ohne Titel): der Helfer schickt je Datei einmal die Folienliste (Text je Folie, leer),
 * dann nur die Folien-Nummer. js/core/slidemap.js schlägt Lieder und Teile vor (Titelfolie, leere Folie, sonst Reihenfolge des
 * Gottesdienst-Ablaufs + Text-Ähnlichkeit); die Zuordnung (Projekt "presentSlides", presentation.slides.*) übersetzt Folie → Lied + Teil.
 *   follow "songs": einfacher Modus – leere Folie oder Titelfolie = nächster Ablauf-Schritt (slideCue), sonst bleibt das Licht.
 *
 * Andere Programme melden sich per HTTP:
 *   POST /api/v2/present, Kopfzeile X-LightDeck-Key: <Schlüssel>, JSON { song, part, index, type, ref, text,
 *        file: { name, fp, count }, slide (Nummer ab 1), slides: [{ t, b }] (einmal je Datei) } (PowerPoint-Helfer), höchstens 1 MB
 *   GET  /api/v2/present?key=<Schlüssel>&song=<Titel>&slide=<Text> – veraltet (Schlüssel in der Adresse landet in Verläufen/Logs)
 * Höchstens 20 Meldungen je Sekunde; nach 10 falschen Schlüsseln in einer Minute eine Minute Sperre.
 *
 * Planer: ChurchTools-Adresse und Login-Token liegen im Gerät (QSettings), der Token geht nie an den Browser.
 * planner.churchtools.events / .agenda fragen nur die eingestellte Adresse (GET, Authorization: Login <Token>).
 */

static const char *CT_URL = "LightDeckConsole/churchtoolsUrl";
static const char *CT_TOKEN = "LightDeckConsole/churchtoolsToken";
static const char *PRESENT_KEY = "LightDeckConsole/presentKey";
static const char *HELPER_FILE = "tools/lightdeck-powerpoint.ps1";
static qint64 s_presentLastPush = 0;

static QString norm(const QString &s) { return s.simplified().toLower(); }
static qint64 nowMs() { return QDateTime::currentMSecsSinceEpoch(); }
static QJsonObject presentCfg(Doc *doc) { return LdcProjectData::forDoc(doc)->value("presentation").toObject(); }
static QString followMode(const QJsonObject &cfg)
{
    const QString f = cfg.value("follow").toString();
    if (f == "parts" || f == "cues" || f == "songs")
        return f;
    return cfg.value("slideCue").toInteger(-1) >= 0 ? QStringLiteral("cues") : QStringLiteral("parts");   // ältere Projekte
}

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

bool LdcApi::presentRate(QList<qint64> &list, int max, qint64 windowMs)
{
    const qint64 t = nowMs();
    while (!list.isEmpty() && t - list.first() >= windowMs)
        list.removeFirst();
    if (list.size() >= max)
        return false;
    list.append(t);
    return true;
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
    internal.role = Operator;   // nur bedienen (start/stop/Ablauf weiter), nie einrichten
    internal.user = QStringLiteral("Präsentation");
    QString errCode, errMsg;
    const QString detail = why + " " + logDetail(method, params);
    m_presentDriving = true;
    dispatch(internal, method, params, errCode, errMsg);
    m_presentDriving = false;
    m_log.add(internal.user, QString(), QString(), method, detail, errMsg);
}

void LdcApi::presentStartMood(quint32 fid, const QString &why)
{
    const QJsonObject cfg = presentCfg(m_doc);
    const uint fade = uint(qBound(0.0, cfg.value("fade").toDouble(0) * 1000.0, 60000.0));
    Function *mood = m_doc->function(fid);
    if (mood == nullptr)
        return;
    if (!mood->isRunning())
        mood->start(m_doc->masterTimer(), FunctionParent::master(), 0, fade, fade);
    for (quint32 old : { m_presentMood, m_presentOther })
    {
        Function *f = old != fid ? m_doc->function(old) : nullptr;
        if (f != nullptr && f->isRunning())
        {
            f->setOverrideFadeOutSpeed(fade);
            f->stop(FunctionParent::master());
        }
    }
    m_log.add(QStringLiteral("Präsentation"), QString(), QString(), "function.start", QString("%1 → „%2“").arg(why, mood->name()), QString());
}

/** Lied → Stimmung (nur mit moods), Folie → Ablauf weiter (Modus „cues“), Regeln. Ohne Folgen wird nur der Stand gemerkt. */
void LdcApi::applyPresentation(const QString &songIn, const QString &slideIn, bool moods)
{
    const QJsonObject cfg = presentCfg(m_doc);
    const QString song = songIn.simplified().left(200), slide = slideIn.simplified().left(300);
    const bool songChanged = norm(song) != norm(m_presentSong);
    const bool slideChanged = songChanged || norm(slide) != norm(m_presentSlide);
    m_presentSong = song;
    m_presentSlide = slide;
    m_presentState.insert("song", song);
    m_presentState.insert("slide", slide);
    const bool follow = cfg.value("enabled").toBool() && m_presentFollow && !m_presentPaused;
    if (!slideChanged || !follow)
        return;

    // Lied → Stimmung
    if (moods && songChanged && !song.isEmpty() && cfg.value("songMoods").toBool(true))
    {
        Function *mood = nullptr;
        const QJsonArray list = LdcProjectData::forDoc(m_doc)->value("songMoods").toArray();
        for (int pass = 0; pass < 2 && mood == nullptr; pass++)
            for (const QJsonValue &v : list)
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
        if (mood != nullptr && mood->id() != m_presentMood && presentRate(m_presentActs, 5, 1000))
        {
            presentStartMood(mood->id(), QString("Lied „%1“").arg(song));
            m_presentMood = mood->id();
            m_presentOther = Function::invalidId();
        }
    }
    // jede neue Folie: Ablauf weiter (nur „Ablauf-Schritte folgen“)
    const qint64 slideCue = cfg.value("slideCue").toInteger(-1);
    if (followMode(cfg) == "cues" && slideCue >= 0 && !slide.isEmpty() && presentRate(m_presentActs, 5, 1000))
        runPresentAction("cue", slideCue, QString("Folie „%1“").arg(slide.left(40)));
    // Regeln: Text im Liedtitel bzw. auf der Folie
    for (const QJsonValue &rv : cfg.value("rules").toArray())
    {
        const QJsonObject r = rv.toObject();
        const QString text = norm(r.value("text").toString());
        const bool onSong = r.value("when").toString() == "song";
        if (text.isEmpty() || (onSong && !songChanged))
            continue;
        if (norm(onSong ? song : slide).contains(text) && presentRate(m_presentActs, 5, 1000))
            runPresentAction(r.value("action").toString(), r.value("function").toInteger(-1), QString("„%1“").arg(r.value("text").toString()));
    }
}

/** Funktion aus js/core/presentmatch.js bzw. slidemap.js aufrufen (QJSEngine, dieselben Dateien wie in der Oberfläche) */
QJsonValue LdcApi::presentJs(const char *fn, const QJsonArray &args, const char *module)
{
    if (m_presentJs == nullptr)
    {
        m_presentJs = new QJSEngine(this);
        for (const char *name : { "presentmatch", "slidemap" })
        {
            const QString path = QFileInfo(appDirectory() + QString("/js/core/%1.js").arg(name)).absoluteFilePath();
            const QJSValue mod = QFileInfo::exists(path) ? m_presentJs->importModule(path) : QJSValue();
            if (mod.isUndefined() || mod.isError() || m_presentJs->hasError())
            {
                const QJSValue e = m_presentJs->hasError() ? m_presentJs->catchError() : mod;
                qWarning().noquote() << "LightDeck:" << name << "could not be loaded:" << path << e.toString();
            }
            else
                m_presentJs->globalObject().setProperty(name, mod);
        }
    }
    const QJSValue mod = m_presentJs->globalObject().property(module);
    if (!mod.isObject())
        return QJsonValue();
    const QJSValue json = m_presentJs->globalObject().property("JSON");
    const QJSValue jsArgs = json.property("parse").call({ QString::fromUtf8(QJsonDocument(args).toJson(QJsonDocument::Compact)) });
    QJSValueList list;
    for (int i = 0; i < args.size(); i++)
        list << jsArgs.property(quint32(i));
    const QJSValue res = mod.property(fn).call(list);
    if (res.isError())
    {
        qWarning().noquote() << "LightDeck:" << module << fn << res.toString();
        return QJsonValue();
    }
    if (res.isUndefined() || res.isNull())
        return QJsonValue();
    if (res.isBool())
        return res.toBool();
    if (res.isString())
        return res.toString();
    if (res.isNumber())
        return res.toNumber();
    const QJsonDocument d = QJsonDocument::fromJson(json.property("stringify").call({ res }).toString().toUtf8());
    return d.isArray() ? QJsonValue(d.array()) : QJsonValue(d.object());
}

QJsonValue LdcApi::presentDecide(const QJsonObject &ev, const QJsonObject &cur)
{
    // gelernte Einträge begrenzen (project.extra.set prüft die Länge nicht)
    QJsonObject map = LdcProjectData::forDoc(m_doc)->value("presentMap").toObject();
    for (const char *k : { "songs", "parts" })
    {
        QJsonArray a = map.value(k).toArray();
        while (a.size() > 500)
            a.removeLast();
        map.insert(k, a);
    }
    return presentJs("decide", QJsonArray{ ev, presentSongList(), map, cur }).toObject();
}

// ---------------------------------------------------------------- Folien-Zuordnung (eine PowerPoint-Datei mit allen Liedern)
// Projekt, Schlüssel "presentSlides": { files: [{ fp, name, count, at, auto, plan, slides: [{ t, b, song, type, part, n, u }] }] }
// (js/core/slidemap.js; höchstens 12 Dateien und 1 MB, neueste zuerst). Folientexte kommen nur vom Helfer (POST mit Schlüssel),
// die Oberfläche ändert nur die Zuordnung (presentation.slides.set) – alles wird beim Lesen und Schreiben bereinigt.

static QJsonArray songIds(const QJsonArray &songs)
{
    QJsonArray ids;
    for (const QJsonValue &v : songs)
        ids.append(v.toObject().value("id"));
    return ids;
}

/** gespeicherte Dateien, bereinigt (nur vorhandene Lieder, Grenzen) */
QJsonObject LdcApi::presentSlideStore()
{
    return presentJs("cleanStore", QJsonArray{ LdcProjectData::forDoc(m_doc)->value("presentSlides"), songIds(presentSongList()) }, "slidemap").toObject();
}

void LdcApi::presentSlideSave(const QJsonObject &store)
{
    LdcProjectData::forDoc(m_doc)->setValue("presentSlides", store);
}

/** Ablauf für die Reihenfolge der Lieder: gewünscht → in der Datei gemerkt → laufender Gottesdienst → „Ablauf“ der Einstellung → neuester */
qint64 LdcApi::presentPlanFor(const QJsonObject &file, qint64 wanted)
{
    const QJsonArray plans = presentPlans();
    auto has = [&](qint64 id) {
        for (const QJsonValue &v : plans)
            if (id >= 0 && v.toObject().value("id").toInteger(-1) == id)
                return true;
        return false;
    };
    if (has(wanted))
        return wanted;
    if (has(file.value("plan").toInteger(-1)))
        return file.value("plan").toInteger(-1);
    qint64 newest = -1;
    for (const QJsonValue &v : plans)
    {
        if (v.toObject().value("running").toBool())
            return v.toObject().value("id").toInteger(-1);
        newest = qMax(newest, v.toObject().value("id").toInteger(-1));
    }
    const qint64 cue = presentCfg(m_doc).value("slideCue").toInteger(-1);
    return has(cue) ? cue : newest;
}

static QJsonArray planSongs(const QJsonArray &plans, qint64 id)
{
    for (const QJsonValue &v : plans)
        if (v.toObject().value("id").toInteger(-1) == id)
            return v.toObject().value("songs").toArray();
    return QJsonArray();
}

/**
 * Meldung des Helfers mit Datei-Angaben: Kennung (fp) und Folien-Nummer ins Ereignis; neue Datei mit Folienliste → Vorschlag speichern.
 * Antwort-Zusatz: want = "slides", wenn die Datei unbekannt ist und die Liste fehlt (der Helfer schickt sie dann).
 */
QJsonObject LdcApi::presentSlidesIncoming(const QJsonObject &o, QJsonObject &ev)
{
    const QJsonObject file = o.value("file").toObject();
    const QString fp = presentJs("cleanFp", QJsonArray{ file.value("fp") }, "slidemap").toString();
    if (fp.isEmpty())
        return QJsonObject();
    ev.insert("fp", fp);
    const int slide = o.value("slide").isDouble() ? o.value("slide").toInt(-1) : -1;
    if (slide >= 1 && slide <= 100000)
        ev.insert("slide", slide - 1);
    const QJsonArray files = LdcProjectData::forDoc(m_doc)->value("presentSlides").toObject().value("files").toArray();
    bool known = false;
    for (const QJsonValue &v : files)
        known = known || v.toObject().value("fp").toString() == fp;
    if (known)
        return QJsonObject{ { "slides", "known" } };
    // höchstens eine neue Datei je Sekunde (Vorschlag kostet Rechenzeit; der Helfer schickt die Liste dann gleich noch einmal)
    if (!o.value("slides").isArray() || !presentRate(m_presentNewFiles, 1, 1000))
        return QJsonObject{ { "want", "slides" } };
    const QJsonArray songs = presentSongList();
    const qint64 plan = presentPlanFor(QJsonObject(), -1);
    const QJsonObject store = presentSlideStore();
    const QJsonObject entry = presentJs("newFile", QJsonArray{ fp, file.value("name"), file.value("count"), o.value("slides"), songs,
                                                               planSongs(presentPlans(), plan), plan, store.value("files"),
                                                               QDateTime::currentDateTime().toString(Qt::ISODate) }, "slidemap").toObject();
    if (entry.isEmpty())
        return QJsonObject();
    QJsonArray list = store.value("files").toArray();
    list.prepend(entry);
    presentSlideSave(presentJs("cleanStore", QJsonArray{ QJsonObject{ { "files", list } }, songIds(songs) }, "slidemap").toObject());
    m_log.add(QStringLiteral("Präsentation"), QString(), QString(), "presentation.slides",
              QString("neue Datei „%1“, %2 Folien – Zuordnung vorgeschlagen").arg(entry.value("name").toString().left(60)).arg(entry.value("slides").toArray().size()), QString());
    broadcast("project", "presentation.slides", QJsonObject{ { "fp", fp }, { "new", true } });
    return QJsonObject{ { "slides", "new" } };
}

/** bereinigte Datei im Zwischenspeicher der QJSEngine (slidemap.js) – je Meldung wird nur bei Änderung umgewandelt */
bool LdcApi::presentSlideCache(const QString &fp)
{
    const QString rev = QString("%1:%2").arg(extraRev("presentSlides")).arg(extraRev("songs"));
    if (presentJs("cached", QJsonArray{ fp, rev }, "slidemap").toBool())
        return true;
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("presentSlides").toObject().value("files").toArray())
        if (v.toObject().value("fp").toString() == fp)
            return presentJs("cacheFile", QJsonArray{ fp, rev, v, presentSongList() }, "slidemap").toBool();
    return false;
}

/** Folie der Datei → Lied + Teil aus der gespeicherten Zuordnung (sonst unverändert) */
QJsonObject LdcApi::presentResolveSlide(const QJsonObject &ev)
{
    const QString fp = ev.value("fp").toString();
    const int slide = ev.value("slide").toInt(-1);
    if (fp.isEmpty() || slide < 0 || ev.value("type").toString() == "blank" || !presentSlideCache(fp))
        return ev;
    const QJsonObject r = presentJs("cachedResolve", QJsonArray{ fp, slide }, "slidemap").toObject();
    if (r.isEmpty())
        return ev;
    QJsonObject out = ev;
    const QString type = r.value("type").toString();
    out.insert("label", QString());
    if (type != "song")
    {
        out.insert("type", type);
        out.insert("title", type == "blank" ? QString() : out.value("title").toString());
        out.insert("ref", fp + "#" + QString::number(slide));
        return out;
    }
    QString title;
    for (const QJsonValue &v : presentSongList())
        if (v.toObject().value("id").toString() == r.value("songId").toString())
            title = v.toObject().value("title").toString();
    out.insert("type", "song");
    out.insert("songId", r.value("songId"));
    out.insert("title", title);
    out.insert("label", r.value("label"));
    out.insert("occ", r.value("occ"));
    out.insert("ref", fp + "#" + QString::number(r.value("start").toInt()));
    return out;
}

void LdcApi::presentIncoming(const QJsonObject &ev, bool now)
{
    m_presentEvent = ev;
    if (now)
    {
        m_presentQuiet.stop();
        applyPresentEvent(ev);
        return;
    }
    m_presentPending = ev;
    m_presentQuiet.start();   // Ruhe: schnelles Durchklicken schaltet nur einmal
}

void LdcApi::applyPresentEvent(const QJsonObject &evRaw)
{
    const QJsonObject cfg = presentCfg(m_doc);
    // gleiche Rohmeldung (Abfrage ohne Änderung): gar nicht erst zuordnen
    const QString raw = QString::fromUtf8(QJsonDocument(evRaw).toJson(QJsonDocument::Compact));
    if (raw == m_presentRawSig && !m_presentSig.isEmpty())
        return;
    m_presentRawSig = raw;
    // eine Datei mit allen Liedern: Folie → Lied + Teil aus der Folien-Zuordnung (nicht im einfachen Modus)
    const QJsonObject evIn = followMode(cfg) == "songs" ? evRaw : presentResolveSlide(evRaw);
    m_presentState.insert("file", evRaw.contains("fp") ? QJsonValue(QJsonObject{ { "fp", evRaw.value("fp") }, { "slide", evRaw.value("slide") } }) : QJsonValue());
    if (followMode(cfg) == "songs")
    {
        // einfacher Modus: leere Folie oder Titelfolie = nächster Ablauf-Schritt (einmal je Grenze, nur vorwärts), sonst bleibt das Licht
        const int no = evRaw.contains("slide") ? evRaw.value("slide").toInt(-1) : evRaw.value("index").toInt(-1);
        if (no >= 0)
        {
            // Folie aus der gespeicherten Liste (Zwischenspeicher), sonst aus der Meldung selbst
            QJsonValue b;
            if (evRaw.contains("fp") && evRaw.contains("slide") && presentSlideCache(evRaw.value("fp").toString()))
                b = presentJs("cachedBoundary", QJsonArray{ evRaw.value("fp"), evRaw.value("slide") }, "slidemap");
            if (!b.isBool())
                b = presentJs("isBoundary", QJsonArray{ QJsonObject{ { "t", evRaw.value("text").toString().left(1000) }, { "b", evRaw.value("type").toString() == "blank" } },
                                                        presentSongList() }, "slidemap");
            const bool boundary = b.toBool();
            const bool follow = cfg.value("enabled").toBool() && m_presentFollow && !m_presentPaused;
            const qint64 slideCue = cfg.value("slideCue").toInteger(-1);
            if (evRaw.value("fp").toString() != m_presentSlideFp)
            {
                m_presentSlideFp = evRaw.value("fp").toString();   // andere Datei: von vorn
                m_presentSlideNo = -1;
                m_presentBoundary = false;
            }
            // nur Neuland zählt: zurückblättern und wieder vor schaltet nicht noch einmal
            const bool forward = no > m_presentSlideNo;
            const bool next = boundary && !m_presentBoundary && forward;
            if (next && m_presentPaused && cfg.value("enabled").toBool() && m_presentFollow)
                m_presentPaused = false;   // Hand hatte Vorrang: ab dem nächsten Lied wieder folgen (dieser Schritt kam schon von Hand)
            else if (follow && next && slideCue >= 0 && presentRate(m_presentActs, 5, 1000))
                runPresentAction("cue", slideCue, QString("Folie %1: neues Lied").arg(no + 1));
            if (forward)
            {
                m_presentBoundary = boundary;
                m_presentSlideNo = no;
            }
        }
        m_presentSig = raw;
        m_presentState.insert("item", QJsonObject{ { "title", evRaw.value("title") }, { "type", evRaw.value("type") }, { "index", evRaw.value("index") },
                                                   { "source", evRaw.value("source") } });
        m_presentState.insert("action", "step");
        for (const char *k : { "match", "part", "unknown", "other" })
            m_presentState.insert(k, QJsonValue());
        m_presentState.insert("at", QDateTime::currentDateTime().toString(Qt::ISODate));
        m_presentState.insert("follow", m_presentFollow);
        m_presentState.insert("paused", m_presentPaused);
        broadcast("project", "presentation.state", m_presentState);
        return;
    }
    const SongCursor cur = songCursor();
    const QJsonObject d = presentDecide(evIn, QJsonObject{ { "song", cur.song }, { "index", cur.running ? cur.index : -1 } }).toObject();
    const QJsonObject ev = d.isEmpty() ? evIn : d.value("event").toObject();
    const QString sig = QString::fromUtf8(QJsonDocument(ev).toJson(QJsonDocument::Compact));
    if (sig == m_presentSig)
        return;   // gleiche Meldung zweimal: nichts
    m_presentSig = sig;
    const QString action = d.value("action").toString(d.isEmpty() ? "unknown" : "none");
    const QString id = d.value("id").toString();
    if (!id.isEmpty() && id != m_presentItem)
    {
        m_presentItem = id;
        if (m_presentPaused && id != m_presentPauseItem)
            m_presentPaused = false;   // nächstes Lied: Folgen geht weiter
    }
    const QString mode = followMode(cfg);
    const bool follow = cfg.value("enabled").toBool() && m_presentFollow && !m_presentPaused;
    const QString title = ev.value("title").toString(), song = d.value("song").toString();

    // Stand für die Anzeige (Bedienen: Folgen-Chip, Einrichten: Zustand)
    m_presentState.insert("item", QJsonObject{ { "title", title }, { "label", ev.value("label") }, { "type", d.value("type").toString(ev.value("type").toString()) },
                                               { "index", ev.value("index") }, { "source", ev.value("source") } });
    m_presentState.insert("action", action);
    m_presentState.insert("match", song.isEmpty() ? QJsonValue() : QJsonValue(QJsonObject{ { "song", song }, { "title", d.value("title") }, { "how", d.value("how") } }));
    m_presentState.insert("part", action == "part" ? QJsonValue(QJsonObject{ { "index", d.value("index") }, { "name", d.value("partName") }, { "kind", d.value("partKind") } }) : QJsonValue());
    m_presentState.insert("unknown", action == "unknown" && !title.isEmpty()
                          ? QJsonValue(QJsonObject{ { "title", title }, { "ref", ev.value("ref") }, { "source", ev.value("source") }, { "suggest", d.value("suggest") } })
                          : QJsonValue());
    m_presentState.insert("at", QDateTime::currentDateTime().toString(Qt::ISODate));

    if (follow && mode == "parts")
    {
        if (action == "part" || action == "song")
        {
            const int index = action == "part" ? d.value("index").toInt() : 0;
            const bool there = cur.song == song && cur.running && (action == "song" || cur.index == index);
            if (!there && presentRate(m_presentActs, 5, 1000))
            {
                for (quint32 old : { m_presentMood, m_presentOther })
                    if (Function *f = m_doc->function(old))
                        if (f->isRunning())
                            f->stop(FunctionParent::master());
                m_presentMood = m_presentOther = Function::invalidId();
                QString errCode, errMsg;
                m_presentDriving = true;
                dispatchSongs("song.go", QJsonObject{ { "song", song }, { "index", index } }, errCode, errMsg);
                m_presentDriving = false;
                m_log.add(QStringLiteral("Präsentation"), QString(), QString(), "song.go",
                          QString("„%1“ %2 → Teil %3").arg(title.left(60), ev.value("label").toString(), QString::number(index + 1)), errMsg);
            }
        }
        else if (action == "other")
        {
            qint64 fid = d.value("type").toString() == "reading" ? cfg.value("readingMood").toInteger(-1) : -1;
            if (fid < 0 || m_doc->function(quint32(fid)) == nullptr)
                fid = cfg.value("otherMood").toInteger(-1);
            Function *mood = fid >= 0 ? m_doc->function(quint32(fid)) : nullptr;
            if (mood != nullptr && (mood->id() != m_presentOther || !mood->isRunning()) && presentRate(m_presentActs, 5, 1000))
            {
                if (cur.running)
                {
                    QString errCode, errMsg;
                    m_presentDriving = true;
                    dispatchSongs("song.stop", QJsonObject(), errCode, errMsg);
                    m_presentDriving = false;
                }
                presentStartMood(mood->id(), QString("„%1“ (%2)").arg(title.left(60), d.value("type").toString()));
                m_presentOther = mood->id();
                m_presentMood = Function::invalidId();
            }
        }
    }
    Function *other = m_doc->function(m_presentOther);
    m_presentState.insert("other", action == "other" ? QJsonValue(QJsonObject{ { "type", d.value("type") }, { "mood", other ? QJsonValue(other->name()) : QJsonValue() } }) : QJsonValue());
    // bisherige Wege: Lied → Stimmung (nur Lieder, die nicht in der Bibliothek sind), Folie → Ablauf weiter, Regeln
    if (action != "blank")
        applyPresentation(title, ev.value("text").toString(), action == "unknown" || mode == "cues");
    Function *mood = m_doc->function(m_presentMood);
    m_presentState.insert("mood", mood ? QJsonValue(mood->name()) : QJsonValue());
    m_presentState.insert("follow", m_presentFollow);
    m_presentState.insert("paused", m_presentPaused);
    broadcast("project", "presentation.state", m_presentState);
}

void LdcApi::presentManual(const QString &method, const QJsonObject &params)
{
    const QJsonObject cfg = presentCfg(m_doc);
    if (m_presentDriving || !cfg.value("enabled").toBool() || !m_presentFollow)
        return;
    const QString mode = followMode(cfg);
    if (method.startsWith("cue.") && mode == "parts")
        return;
    // Lernen: unbekanntes Lied in der Präsentation, Lied von Hand gewählt → merken
    const QJsonObject unk = m_presentState.value("unknown").toObject();
    if (method == "song.go" && params.value("song").isString() && !params.contains("index") && !params.contains("part")
        && !unk.isEmpty() && cfg.value("learn").toBool(true))
    {
        QString errCode, errMsg;
        dispatchPresent("presentation.map.set", QJsonObject{ { "song", params.value("song") }, { "apply", false } }, errCode, errMsg);
    }
    if (cfg.value("manual").toString() == "follow" || m_presentPaused)
        return;
    m_presentPaused = true;
    m_presentPauseItem = m_presentItem;
    m_presentState.insert("paused", true);
    m_log.add(QStringLiteral("Präsentation"), QString(), QString(), method, QStringLiteral("Hand hat Vorrang – Folgen pausiert bis zum nächsten Lied"), QString());
    broadcast("project", "presentation.state", m_presentState);
}

void LdcApi::presentTick()
{
    const QJsonObject cfg = presentCfg(m_doc);
    const QString source = cfg.value("source").toString();
    const bool on = cfg.value("enabled").toBool();
    const bool direct = source == "openlp" || source == "propresenter" || source == "songbeamer";
    if (m_presentSrc == nullptr)
    {
        m_presentSrc = new LdcPresentSource(this);
        connect(m_presentSrc, &LdcPresentSource::presentEvent, this, [this](const QJsonObject &ev) {
            if (m_presentState.value("connected").toBool() != true)
            {
                m_presentState.insert("connected", true);
                m_presentState.insert("error", QJsonValue());
                broadcast("project", "presentation.state", m_presentState);
            }
            presentIncoming(ev, false);
        });
        connect(m_presentSrc, &LdcPresentSource::status, this, [this](bool ok, const QString &err) {
            m_presentState.insert("connected", ok);
            m_presentState.insert("error", ok ? QJsonValue() : QJsonValue(err));
            m_presentState.insert("transport", m_presentSrc->transport());
            broadcast("project", "presentation.state", m_presentState);
        });
    }
    // Anzeige in Bedienen: an/aus, Folgen, Quelle (auch ohne Meldung der Präsentation)
    const QString shownSource = on ? source : QString();
    if (m_presentState.value("enabled").toBool() != on || m_presentState.value("follow").isUndefined()
        || m_presentState.value("source").toString() != shownSource || m_presentState.value("mode").toString() != followMode(cfg))
    {
        m_presentState.insert("enabled", on);
        m_presentState.insert("follow", m_presentFollow);
        m_presentState.insert("paused", m_presentPaused);
        m_presentState.insert("source", shownSource);
        m_presentState.insert("mode", followMode(cfg));
        if (!on)
            m_presentState.insert("connected", false);
        broadcast("project", "presentation.state", m_presentState);
    }
    if (!on || !direct)
    {
        m_presentSrc->configure(QString(), QString(), 0, 0);
        // Programme, die sich selbst melden: „verbunden“, solange in den letzten 30 s etwas kam
        if (on && m_presentState.value("connected").toBool() && nowMs() - s_presentLastPush > 30000)
        {
            m_presentState.insert("connected", false);
            m_presentState.insert("error", QJsonValue());
            broadcast("project", "presentation.state", m_presentState);
        }
        return;
    }
    const int defPort = source == "openlp" ? 4316 : source == "songbeamer" ? 10023 : 0;   // ProPresenter: kein Standard
    const int port = cfg.value("port").toInt(defPort);
    const int ws = cfg.value("wsPort").toInt(4317);
    m_presentSrc->configure(source, cfg.value("host").toString().trimmed(), port, ws);
    m_presentSrc->tick();
    if (m_presentState.value("transport").toString() != m_presentSrc->transport() && m_presentSrc->connected())
    {
        m_presentState.insert("transport", m_presentSrc->transport());
        broadcast("project", "presentation.state", m_presentState);
    }
}

bool LdcApi::handlePresentHttp(QHttpRequest *req, QHttpResponse *resp)
{
    if (req->url().path() != "/api/v2/present")
        return false;
    auto reply = [&](int status, const QJsonObject &o) {
        const QByteArray body = QJsonDocument(o).toJson(QJsonDocument::Compact);
        resp->setHeader("Content-Type", "application/json; charset=utf-8");
        resp->setHeader("Cache-Control", "no-store");
        resp->setHeader("Content-Length", QString::number(body.size()));
        if (status == 429)
            resp->setHeader("Retry-After", "1");
        resp->writeHead(status);
        resp->end(body);
        return true;
    };
    auto error = [&](int status, const QString &code, const QString &msg) {
        return reply(status, QJsonObject{ { "error", QJsonObject{ { "code", code }, { "message", msg } } } });
    };
    const bool post = req->methodString() == "HTTP_POST";
    if (!post && req->methodString() != "HTTP_GET")
        return error(405, "invalid", "nur GET oder POST");
    // Zähler je Absender: höchstens 20 Meldungen je Sekunde; nach 10 falschen Schlüsseln in einer Minute eine Minute Pause –
    // nur für diesen Absender (ein anderes Gerät im Netz kann den PowerPoint-Helfer so nicht aussperren). Dazu eine Obergrenze
    // für alle zusammen gegen Fluten.
    const QString from = req->remoteAddress();
    if (m_presentPeers.size() > 256)
        m_presentPeers.clear();
    PresentPeer &peer = m_presentPeers[from];
    if (nowMs() < peer.blockUntil || !presentRate(peer.hits, 20, 1000) || !presentRate(m_presentHits, 100, 1000))
        return error(429, "busy", "Zu viele Meldungen – kurz warten");
    // „+“ als Leerzeichen (Formular-Kodierung, z. B. aus Skripten); ein echtes Plus kommt als %2B
    const QUrlQuery q(req->url().query(QUrl::FullyEncoded).replace('+', "%20"));
    QString key = req->header("x-lightdeck-key").trimmed();
    const QString auth = req->header("authorization");
    if (key.isEmpty() && auth.startsWith("Bearer "))
        key = auth.mid(7).trimmed();
    if (key.isEmpty() && !post)
        key = q.queryItemValue("key");   // veraltet: Schlüssel in der Adresse
    // Vergleich in fester Zeit (Prüfsummen), Länge begrenzt
    const QByteArray want = QCryptographicHash::hash(presentKey().toUtf8(), QCryptographicHash::Sha256);
    const QByteArray got = QCryptographicHash::hash(key.left(128).toUtf8(), QCryptographicHash::Sha256);
    int diff = 0;
    for (int i = 0; i < want.size(); i++)
        diff |= want.at(i) ^ got.at(i);
    if (key.isEmpty() || diff != 0)
    {
        if (!presentRate(peer.badKeys, 10, 60000))
        {
            const int blockMs = qEnvironmentVariableIntValue("LDC_PRESENT_BLOCK_MS");   // Tests: kürzer
            peer.blockUntil = nowMs() + (blockMs > 0 ? blockMs : 60000);
            peer.badKeys.clear();
        }
        return error(403, "forbidden", "Schlüssel fehlt oder falsch");
    }
    const QJsonObject cfg = presentCfg(m_doc);
    if (!cfg.value("enabled").toBool())
        return error(409, "off", "Kopplung an die Präsentation ist aus");
    s_presentLastPush = nowMs();
    const bool wasConnected = m_presentState.value("connected").toBool();
    m_presentState.insert("connected", true);
    m_presentState.insert("error", QJsonValue());
    if (post)
    {
        const QByteArray body = req->body();
        if (body.size() > 1024 * 1024)
            return error(413, "invalid", "Meldung zu groß (höchstens 1 MB)");
        QJsonParseError perr;
        const QJsonDocument doc = QJsonDocument::fromJson(body, &perr);
        if (perr.error != QJsonParseError::NoError || !doc.isObject())
            return error(400, "invalid", "Kein gültiges JSON-Objekt");
        const QJsonObject o = doc.object();
        static const QStringList sources = { "powerpoint", "http", "companion", "script" };
        const QString src = o.value("source").toString();
        auto text = [&](const char *a, const char *b) {
            const QJsonValue v = o.contains(a) ? o.value(a) : o.value(b);
            return v.isString() ? v.toString().left(1000) : v.isDouble() ? QString::number(v.toDouble()) : QString();
        };
        QJsonObject ev{ { "source", sources.contains(src) ? src : QStringLiteral("http") }, { "title", text("song", "title") },
                        { "ref", text("ref", "ref") }, { "type", text("type", "type") }, { "label", text("part", "label") },
                        { "index", o.value("index").isDouble() ? o.value("index").toInt(-1) : -1 }, { "text", text("text", "text") } };
        // eine Datei mit allen Liedern: Kennung, Folien-Nummer, einmal je Datei die Folienliste (Folien-Zuordnung)
        QJsonObject out{ { "ok", true } };
        if (o.value("file").isObject())
        {
            const QJsonObject extra = presentSlidesIncoming(o, ev);
            for (auto it = extra.begin(); it != extra.end(); ++it)
                out.insert(it.key(), it.value());
        }
        if (!wasConnected)
            broadcast("project", "presentation.state", m_presentState);
        presentIncoming(ev, false);
        return reply(200, out);
    }
    // veraltet, bleibt für vorhandene Einrichtungen: sofort übernehmen, Antwort mit Stimmung
    resp->setHeader("Deprecation", "true");
    const QString song = q.hasQueryItem("song") ? q.queryItemValue("song", QUrl::FullyDecoded) : m_presentSong;
    presentIncoming(QJsonObject{ { "source", "http" }, { "title", song.left(1000) }, { "text", q.queryItemValue("slide", QUrl::FullyDecoded).left(1000) } }, true);
    return reply(200, QJsonObject{ { "ok", true }, { "song", m_presentSong }, { "mood", m_presentState.value("mood") } });
}

// ---------------------------------------------------------------- Planer: ChurchTools
bool LdcApi::startAsync(QHttpConnection *conn, const QJsonValue &id, const QString &method, const QJsonObject &params)
{
    if (method == "presentation.test")
    {
        startPresentTest(conn, id, params);
        return true;
    }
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
    if (method == "presentation.key.renew")
    {
        // neuer Schlüssel (z. B. nach dem alten GET mit Schlüssel in der Adresse); Helfer und Skripte brauchen ihn danach neu
        st.remove(PRESENT_KEY);
        m_log.add(QStringLiteral("Präsentation"), QString(), QString(), method, QStringLiteral("neuer Schlüssel"), QString());
        return QJsonObject{ { "key", presentKey() }, { "path", "/api/v2/present" }, { "header", "X-LightDeck-Key" } };
    }
    if (method == "presentation.key.get")
        return QJsonObject{ { "key", presentKey() }, { "path", "/api/v2/present" }, { "header", "X-LightDeck-Key" } };
    if (method == "presentation.event")
    {
        // Ausprobieren (Einrichten) bzw. Skripte über die API: wie eine Meldung, sofort; optional mit Teil-Marke und Art.
        // Bei Programmen, die sich selbst melden, gilt das wie eine Meldung (verbunden)
        const QString src = presentCfg(m_doc).value("source").toString();
        if (src != "openlp" && src != "propresenter" && src != "songbeamer")
        {
            s_presentLastPush = nowMs();
            m_presentState.insert("connected", true);
            m_presentState.insert("error", QJsonValue());
        }
        presentIncoming(QJsonObject{ { "source", params.value("source").toString("test").left(20) },
                                     { "title", params.contains("song") ? params.value("song").toString().left(1000) : m_presentSong },
                                     { "text", params.value("slide").toString().left(1000) }, { "label", params.value("part").toString().left(200) },
                                     { "type", params.value("type").toString().left(20) }, { "ref", params.value("ref").toString().left(400) },
                                     { "index", params.value("index").toInt(-1) } }, true);
        return m_presentState;
    }
    if (method == "presentation.follow")
    {
        if (!params.value("on").isBool())
        {
            errCode = "invalid"; errMsg = "\"on\" (true/false) fehlt";
            return QJsonValue();
        }
        m_presentFollow = params.value("on").toBool();
        m_presentPaused = false;
        m_presentState.insert("follow", m_presentFollow);
        m_presentState.insert("paused", false);
        m_log.add(QStringLiteral("Präsentation"), QString(), QString(), method, m_presentFollow ? QStringLiteral("Folgen an") : QStringLiteral("Folgen aus"), QString());
        // wieder an: den aktuellen Stand der Präsentation gleich übernehmen
        m_presentSig.clear();
        if (m_presentFollow && !m_presentEvent.isEmpty())
            applyPresentEvent(m_presentEvent);
        else
            broadcast("project", "presentation.state", m_presentState);
        return m_presentState;
    }
    if (method == "presentation.map.set")
    {
        // Lied zuordnen (Hinweis „unbekanntes Lied – zuordnen?“): ohne title/ref das gerade unbekannte Lied; song "" = Zuordnung löschen
        const QJsonObject unk = m_presentState.value("unknown").toObject();
        const QString title = params.contains("title") ? params.value("title").toString() : unk.value("title").toString();
        const QString ref = params.contains("ref") ? params.value("ref").toString() : unk.value("ref").toString();
        const QString source = params.contains("source") ? params.value("source").toString() : unk.value("source").toString();
        const QString song = params.value("song").toString();
        if (title.trimmed().isEmpty() && ref.trimmed().isEmpty())
        {
            errCode = "invalid"; errMsg = "Kein unbekanntes Lied – \"title\" angeben";
            return QJsonValue();
        }
        bool exists = song.isEmpty();
        for (const QJsonValue &v : presentSongList())
            exists = exists || v.toObject().value("id").toString() == song;
        if (!exists)
        {
            errCode = "invalid"; errMsg = "Lied nicht gefunden (nur Lieder mit Ablauf)";
            return QJsonValue();
        }
        QJsonObject map = LdcProjectData::forDoc(m_doc)->value("presentMap").toObject();
        if (song.isEmpty())
        {
            QJsonArray keep;
            for (const QJsonValue &v : map.value("songs").toArray())
                if (!(v.toObject().value("title").toString() == title && v.toObject().value("ref").toString() == ref))
                    keep.append(v);
            map.insert("songs", keep);
        }
        else
        {
            presentDecide(QJsonObject(), QJsonObject());   // lädt presentmatch.js
            const QJSValue mod = m_presentJs ? m_presentJs->globalObject().property("presentmatch") : QJSValue();
            const QJSValue json = m_presentJs ? m_presentJs->globalObject().property("JSON") : QJSValue();
            if (!mod.isObject())
            {
                errCode = "failed"; errMsg = "Zuordnung nicht möglich (presentmatch.js fehlt)";
                return QJsonValue();
            }
            const QJsonArray args{ map, QJsonObject{ { "source", source }, { "ref", ref }, { "title", title }, { "song", song } } };
            const QJSValue a = json.property("parse").call({ QString::fromUtf8(QJsonDocument(args).toJson(QJsonDocument::Compact)) });
            const QJSValue res = mod.property("learnSong").call({ a.property(0), a.property(1) });
            map = QJsonDocument::fromJson(json.property("stringify").call({ res }).toString().toUtf8()).object();
        }
        LdcProjectData::forDoc(m_doc)->setValue("presentMap", map);
        m_log.add(QStringLiteral("Präsentation"), QString(), QString(), method, QString("„%1“ → %2").arg(title.left(60), song.isEmpty() ? QStringLiteral("–") : song), QString());
        if (params.value("apply").toBool(true) && !m_presentEvent.isEmpty())
        {
            m_presentSig.clear();
            applyPresentEvent(m_presentEvent);
        }
        return m_presentState;
    }
    if (method.startsWith("presentation.slides."))
    {
        // Folien-Zuordnung (Einrichten › Gottesdienst › Präsentation › „Folien zuordnen“)
        const QJsonArray songs = presentSongList();
        const QJsonArray plans = presentPlans();
        QJsonObject store = presentSlideStore();
        QJsonArray files = store.value("files").toArray();
        const QString fp = presentJs("cleanFp", QJsonArray{ params.value("fp") }, "slidemap").toString();
        int at = -1;
        for (int i = 0; i < files.size(); i++)
            if (!fp.isEmpty() && files.at(i).toObject().value("fp").toString() == fp)
                at = i;
        if (method == "presentation.slides.list")
        {
            QJsonArray out;
            for (const QJsonValue &v : files)
            {
                const QJsonObject f = v.toObject();
                int unsure = 0, n = 0;
                const QJsonArray sl = f.value("slides").toArray();
                for (int i = 0; i < sl.size(); i++)
                {
                    const QJsonObject x = sl.at(i).toObject();
                    unsure += x.value("u").toInt() && x.value("n").toInt() ? 1 : 0;
                    n += x.value("n").toInt() && x.value("type").toString() == "song" ? 1 : 0;
                }
                out.append(QJsonObject{ { "fp", f.value("fp") }, { "name", f.value("name") }, { "count", f.value("count") }, { "at", f.value("at") },
                                        { "auto", f.value("auto") }, { "plan", f.value("plan") }, { "songs", n }, { "unsure", unsure } });
            }
            return QJsonObject{ { "files", out }, { "plans", plans }, { "current", m_presentState.value("file") } };
        }
        if (at < 0)
        {
            errCode = "notfound"; errMsg = "Datei unbekannt – einmal die Bildschirmpräsentation mit dem Helfer starten";
            return QJsonValue();
        }
        QJsonObject file = files.at(at).toObject();
        if (method == "presentation.slides.get")
            return QJsonObject{ { "file", file }, { "songs", songs }, { "plans", plans }, { "plan", presentPlanFor(file, -1) }, { "current", m_presentState.value("file") } };
        if (method == "presentation.slides.suggest")
        {
            if (!presentRate(m_presentSuggests, 3, 1000))
            {
                errCode = "busy"; errMsg = "Zu viele Anfragen – kurz warten";
                return QJsonValue();
            }
            // nur vorschlagen (nicht speichern): Reihenfolge aus dem gewählten Ablauf, Liedtexte anderer Dateien
            const qint64 plan = presentPlanFor(file, params.value("plan").toInteger(-1));
            const QJsonValue sl = presentJs("resuggest", QJsonArray{ file, songs, planSongs(plans, plan), files }, "slidemap");
            return QJsonObject{ { "slides", sl }, { "plan", plan } };
        }
        if (method == "presentation.slides.set")
        {
            if (!params.value("slides").isArray() || params.value("slides").toArray().size() > 1000)
            {
                errCode = "invalid"; errMsg = "\"slides\" (Zuordnung je Folie) fehlt";
                return QJsonValue();
            }
            const qint64 plan = params.contains("plan") ? params.value("plan").toInteger(-1) : file.value("plan").toInteger(-1);
            file = presentJs("applyMapping", QJsonArray{ file, params.value("slides"), songIds(songs), plan,
                                                         QDateTime::currentDateTime().toString(Qt::ISODate) }, "slidemap").toObject();
            if (file.isEmpty())
            {
                errCode = "invalid"; errMsg = "Zuordnung ungültig";
                return QJsonValue();
            }
            files.removeAt(at);
            files.prepend(file);
        }
        else if (method == "presentation.slides.delete")
            files.removeAt(at);
        else
        {
            errCode = "unknown"; errMsg = "Unbekannte Methode: " + method;
            return QJsonValue();
        }
        store.insert("files", files);
        presentSlideSave(store);
        m_log.add(QStringLiteral("Präsentation"), QString(), QString(), method, QString("„%1“").arg(file.value("name").toString().left(60)), QString());
        broadcast("project", "presentation.slides", QJsonObject{ { "fp", fp } });
        // gleich wirken lassen: die aktuelle Folie neu zuordnen
        if (!m_presentEvent.isEmpty() && m_presentEvent.value("fp").toString() == fp)
        {
            m_presentSig.clear();
            m_presentRawSig.clear();
            applyPresentEvent(m_presentEvent);
        }
        return method == "presentation.slides.set" ? QJsonValue(QJsonObject{ { "file", file } }) : QJsonValue(QJsonObject{ { "deleted", fp } });
    }
    if (method == "presentation.helper")
    {
        // PowerPoint-Helfer: Prüfsumme der ausgelieferten Datei (gleiche Fassung wie das Pult)
        QFile f(appDirectory() + "/" + HELPER_FILE);
        if (!f.open(QIODevice::ReadOnly))
        {
            errCode = "notfound"; errMsg = "PowerPoint-Helfer fehlt in dieser Installation";
            return QJsonValue();
        }
        const QByteArray data = f.readAll();
        return QJsonObject{ { "path", QString("/app/") + HELPER_FILE }, { "file", QFileInfo(HELPER_FILE).fileName() }, { "size", data.size() },
                            { "sha256", QString::fromLatin1(QCryptographicHash::hash(data, QCryptographicHash::Sha256).toHex()) } };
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

// ---------------------------------------------------------------- Verbindung testen (Einrichten › Gottesdienst)
void LdcApi::startPresentTest(QHttpConnection *conn, const QJsonValue &id, const QJsonObject &params)
{
    const QString source = params.value("source").toString();
    auto answer = [this, conn, id](const QJsonObject &result) {
        if (m_clients.contains(conn))
            send(conn, QJsonObject{ { "id", id }, { "result", result } });
    };
    if (source != "openlp" && source != "propresenter" && source != "songbeamer")
    {
        answer(QJsonObject{ { "ok", false }, { "error", QStringLiteral("Dieses Programm meldet sich selbst – kein Test nötig") } });
        return;
    }
    const int defPort = source == "openlp" ? 4316 : source == "songbeamer" ? 10023 : 0;
    // eigene, kurzlebige Quelle: dieselben Regeln (nur LAN, Grenzen) wie im Betrieb
    LdcPresentSource *src = new LdcPresentSource(this);
    QTimer *tick = new QTimer(src);
    auto done = std::make_shared<bool>(false);
    auto finish = [src, answer, done](const QJsonObject &r) {
        if (*done)
            return;
        *done = true;
        answer(r);
        src->deleteLater();
    };
    connect(src, &LdcPresentSource::presentEvent, src, [src, finish](const QJsonObject &ev) {
        finish(QJsonObject{ { "ok", true }, { "transport", src->transport() }, { "title", ev.value("title").toString().left(200) },
                            { "label", ev.value("label").toString().left(40) } });
    });
    connect(src, &LdcPresentSource::status, src, [src, finish](bool ok, const QString &) {
        if (ok)
            finish(QJsonObject{ { "ok", true }, { "transport", src->transport() } });
    });
    connect(tick, &QTimer::timeout, src, [src]() { src->tick(); });
    QTimer::singleShot(4000, src, [src, finish]() {
        finish(QJsonObject{ { "ok", false }, { "error", src->error().isEmpty() ? QStringLiteral("keine Antwort") : src->error() } });
    });
    src->configure(source, params.value("host").toString().trimmed(), params.value("port").toInt(defPort), params.value("wsPort").toInt(4317));
    src->tick();
    tick->start(300);
}
