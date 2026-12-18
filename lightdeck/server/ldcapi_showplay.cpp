/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_showplay.cpp – Show abspielen: ab Stelle, Pause, Springen, Schleife A–B, Ereignis show.state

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

#include <QJsonArray>
#include <QJsonObject>
#include <QDateTime>
#include <QTimer>
#include <QThread>
#include <QElapsedTimer>

#include "ldcapi.h"
#include "doc.h"
#include "show.h"
#include "track.h"
#include "showfunction.h"
#include "mastertimer.h"
#include "chaser.h"
#include "chaserstep.h"
#include "ldcprojectdata.h"

#include <algorithm>

/*
 * Abspielen macht QLC+ (Show → ShowRunner, wie „Abspielen ab Cursor“ im Show-Manager von QLC+):
 *   Start ab Stelle = Function::start(…, startTime); Springen = stoppen, warten, ab neuer Stelle starten;
 *   Pause = Function::setPause (hält auch die laufenden Funktionen und die Musik an).
 *
 * show.state {id?}            → { id, running, paused, elapsed, duration, loop: {from, to} | null }
 *                               (ohne id: Liste aller laufenden Shows)
 * show.play  {id, from?}      → ab "from" (ms) starten; läuft sie schon: dorthin springen; pausiert und ohne "from": fortsetzen
 * show.pause {id}             → anhalten (Position bleibt)
 * show.stop  {id}             → stoppen
 * show.seek  {id, to}         → laufend: dorthin springen; pausiert: Position merken (▶ spielt dort weiter)
 * show.loop  {id, from, to}   → Bereich in Schleife (Proben); from/to null = aus. Gilt bis zum Ausschalten (nicht im Projekt)
 * show.marker {id?, marker? | index? | next: true | prev: true}
 *                             → zum Marker springen (project.extra "showMarkers"): marker = Marker-ID, index ab 0 (nach Zeit),
 *                               next/prev = nächster/voriger Marker (prev: mehr als 2 s nach dem aktuellen Marker → an dessen
 *                               Anfang). Laufend: dorthin springen; pausiert: Position merken; gestoppt: ab dem Marker abspielen.
 * Ohne id wirken show.pause/stop/marker auf die aktuelle Show (zuletzt gestartet, bevorzugt eine laufende) – für Tasten.
 * show.pause {toggle: true}   → pausiert: fortsetzen (Taste „Pause/Fortsetzen“)
 * Ereignis show.state (Thema "functions") bei jeder Änderung, an jedem Wechsel (Eintrag beginnt/endet, Marker) und etwa jede
 * Sekunde während die Show läuft. Zusätzlich zu S1: name, markers [{id, name, time, color}], marker (Index des aktuellen, -1),
 * current [{track, function, name, type, start, end, remaining, note?}] (was gerade läuft), next {kind: item|marker|end, name,
 * at, in} (nächster Wechsel), note (Notiz der Show aus project.extra "fnNotes").
 *
 * Show als Schritt im Ablauf (S3): project.extra "showStepAuto" {Ablauf-ID: [Show-IDs]} = nach dem Ende der Show automatisch
 * „Weiter“. Der Server hört auf das Ende der Show (Signal showFinished von QLC+) und schickt dann cue.go – so stimmt es auch nach
 * Pause und Springen in der Show (eine feste Haltezeit des Schritts liefe in QLC+ unabhängig davon weiter). Gilt nur für Schritte
 * „bis Weiter“; gesetzt über chaser.steps.set (Schritt-Feld "showAuto"), cue.get meldet es je Show-Schritt.
 */

namespace
{
quint32 showDuration(const Doc *doc, Show *show)
{
    quint32 total = 0;
    for (Track *t : show->tracks())
        for (ShowFunction *sf : t->showFunctions())
            total = qMax(total, sf->startTime() + sf->duration(doc));
    return total;
}
}

quint32 LdcApi::showPosition(Show *show) const
{
    if (!show->isRunning())
        return 0;
    if (show->isPaused() && m_showSeek.contains(show->id()))
        return m_showSeek.value(show->id());
    return m_showTime.value(show->id());
}

QJsonArray LdcApi::showMarkers(quint32 id) const
{
    // project.extra "showMarkers" {Show-ID: [{id, name, t, color}]} – nach Zeit sortiert
    QList<QJsonObject> list;
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("showMarkers").toObject().value(QString::number(id)).toArray())
    {
        const QJsonObject m = v.toObject();
        if (!m.value("t").isDouble())
            continue;
        list.append(QJsonObject{ { "id", m.value("id").toString() }, { "name", m.value("name").toString() },
                                 { "time", qint64(qMax(0.0, m.value("t").toDouble())) }, { "color", m.value("color").toString() } });
    }
    std::stable_sort(list.begin(), list.end(), [](const QJsonObject &a, const QJsonObject &b)
                     { return a.value("time").toInteger() < b.value("time").toInteger(); });
    QJsonArray out;
    for (const QJsonObject &m : list)
        out.append(m);
    return out;
}

QJsonObject LdcApi::showState(Show *show) const
{
    const bool running = show->isRunning();
    const bool paused = running && show->isPaused();
    const quint32 elapsed = showPosition(show);
    const quint32 duration = showDuration(m_doc, show);
    QJsonValue loop;
    if (m_showLoop.contains(show->id()))
        loop = QJsonObject{ { "from", qint64(m_showLoop.value(show->id()).first) }, { "to", qint64(m_showLoop.value(show->id()).second) } };
    const QJsonObject notes = LdcProjectData::forDoc(m_doc)->value("fnNotes").toObject();
    const QJsonArray markers = showMarkers(show->id());
    int marker = -1;
    for (int i = 0; running && i < markers.size(); i++)
        if (markers.at(i).toObject().value("time").toInteger() <= qint64(elapsed))
            marker = i;
    // was gerade läuft und was als Nächstes kommt (nur stumme Spuren zählen nicht)
    QJsonArray current;
    QJsonValue next;
    if (running)
    {
        qint64 nextAt = -1;
        QJsonObject nx;
        for (Track *t : show->tracks())
        {
            if (t->isMute())
                continue;
            for (ShowFunction *sf : t->showFunctions())
            {
                const quint32 start = sf->startTime(), end = start + sf->duration(m_doc);
                const Function *f = m_doc->function(sf->functionID());
                const QString name = f ? f->name() : QString();
                if (start <= elapsed && elapsed < end)
                {
                    if (current.size() >= 16)
                        continue;
                    QJsonObject c{ { "track", t->name() }, { "function", qint64(sf->functionID()) }, { "name", name },
                                   { "type", f ? f->typeString() : QString() }, { "start", qint64(start) }, { "end", qint64(end) },
                                   { "remaining", qint64(end - elapsed) } };
                    const QString note = notes.value(QString::number(sf->functionID())).toString();
                    if (!note.isEmpty())
                        c.insert("note", note);
                    current.append(c);
                }
                else if (start > elapsed && (nextAt < 0 || qint64(start) < nextAt))
                {
                    nextAt = start;
                    nx = QJsonObject{ { "kind", "item" }, { "name", name }, { "track", t->name() }, { "function", qint64(sf->functionID()) } };
                }
            }
        }
        for (const QJsonValue &mv : markers)
        {
            const QJsonObject m = mv.toObject();
            const qint64 at = m.value("time").toInteger();
            if (at <= qint64(elapsed))
                continue;
            if (nextAt < 0 || at <= nextAt)   // gleichzeitig: der Marker zählt
            {
                nextAt = at;
                nx = QJsonObject{ { "kind", "marker" }, { "name", m.value("name") }, { "id", m.value("id") } };
            }
            break;
        }
        if (nextAt < 0 && duration > elapsed)
        {
            nextAt = duration;
            nx = QJsonObject{ { "kind", "end" }, { "name", QString() } };
        }
        if (nextAt >= 0)
        {
            nx.insert("at", nextAt);
            nx.insert("in", nextAt - qint64(elapsed));
            next = nx;
        }
    }
    QJsonObject o{ { "id", qint64(show->id()) }, { "name", show->name() }, { "running", running }, { "paused", paused },
                   { "elapsed", qint64(elapsed) }, { "duration", qint64(duration) }, { "loop", loop },
                   { "markers", markers }, { "marker", marker }, { "current", current }, { "next", next } };
    const QString note = notes.value(QString::number(show->id())).toString();
    if (!note.isEmpty())
        o.insert("note", note);
    return o;
}

Show *LdcApi::currentShow() const
{
    // zuletzt gestartete Show, wenn sie läuft; sonst irgendeine laufende; sonst die zuletzt gestartete
    Show *last = qobject_cast<Show *>(m_doc->function(m_showLast));
    if (last != nullptr && last->isRunning())
        return last;
    for (Function *f : m_doc->functions())
        if (Show *s = qobject_cast<Show *>(f))
            if (s->isRunning())
                return s;
    return last;
}

void LdcApi::showStateLater(quint32 id)
{
    if (m_showStatePending.contains(id))
        return;
    Show *show = qobject_cast<Show *>(m_doc->function(id));
    if (show == nullptr)
        return;
    m_showStatePending.insert(id);
    QTimer::singleShot(0, this, [this, id]()
    {
        m_showStatePending.remove(id);
        Show *s = qobject_cast<Show *>(m_doc->function(id));
        if (s == nullptr)
            return;
        m_showStateSent.insert(id, QDateTime::currentMSecsSinceEpoch());
        const QJsonObject st = showState(s);
        // nächster Wechsel (Eintrag beginnt/endet, Marker): dann gleich wieder melden, nicht erst im Sekundentakt
        qint64 at = st.value("next").toObject().value("at").toInteger(-1);
        for (const QJsonValue &c : st.value("current").toArray())
            if (at < 0 || c.toObject().value("end").toInteger() < at)
                at = c.toObject().value("end").toInteger();
        if (st.value("running").toBool() && at >= 0)
            m_showNextAt.insert(id, quint32(at));
        else
            m_showNextAt.remove(id);
        broadcast("functions", "show.state", st);
    });
}

void LdcApi::showRestart(Show *show, quint32 at, bool paused)
{
    // wie ShowManager::playShow() in QLC+: stoppen, auf den MasterTimer warten, ab neuer Stelle starten
    // Show als Schritt eines laufenden Ablaufs: wieder mit dem Ablauf als Auslöser starten – sonst hielte „Weiter“ sie nicht an
    FunctionParent parent = FunctionParent::master();
    if (show->isRunning() && show->startedAsChild())
    {
        for (Function *f : m_doc->functions())
        {
            Chaser *ch = qobject_cast<Chaser *>(f);
            if (ch == nullptr || !ch->isRunning())
                continue;
            const int idx = ch->currentStepIndex();
            const ChaserStep *cs = idx >= 0 && idx < ch->stepsCount() ? ch->stepAt(idx) : nullptr;
            if (cs != nullptr && cs->fid == show->id())
            {
                parent = FunctionParent(FunctionParent::Function, ch->id());
                break;
            }
        }
    }
    m_showStopRequested.insert(show->id());
    if (show->isRunning())
    {
        show->stop(FunctionParent::master());
        show->stopAndWait();
    }
    m_showStopRequested.remove(show->id());
    m_showSeek.remove(show->id());
    m_showTime.insert(show->id(), at);
    m_showLast = show->id();
    show->start(m_doc->masterTimer(), parent, at);
    // der MasterTimer übernimmt sie im nächsten Takt (preRun) – kurz warten, damit Zustand und Pause sofort stimmen
    QElapsedTimer wait;
    wait.start();
    while (!show->isRunning() && !show->stopped() && wait.elapsed() < 300)
        QThread::msleep(2);
    if (paused)
    {
        show->setPause(true);
        m_showSeek.insert(show->id(), at);
    }
    showStateLater(show->id());
}

void LdcApi::showTimeTick(quint32 id, quint32 ms)
{
    // Schleife A–B: am Ende des Bereichs zurück zum Anfang (zwei Takte Vorlauf, sonst endet die Show am Bereichsende schon)
    if (m_showLoop.contains(id))
    {
        const QPair<quint32, quint32> loop = m_showLoop.value(id);
        Show *show = qobject_cast<Show *>(m_doc->function(id));
        if (show != nullptr && show->isRunning() && !show->isPaused() && ms + 2 * MasterTimer::tick() >= loop.second)
        {
            showRestart(show, loop.first, false);
            return;
        }
    }
    // Abgleich für alle Geräte etwa jede Sekunde und an jedem Wechsel (Eintrag, Marker)
    auto nx = m_showNextAt.find(id);
    const bool change = nx != m_showNextAt.end() && ms >= nx.value();
    if (change)
        m_showNextAt.erase(nx);
    if (change || QDateTime::currentMSecsSinceEpoch() - m_showStateSent.value(id) >= 1000)
        showStateLater(id);
}

void LdcApi::showStoppedByEngine(quint32 id)
{
    Show *show = qobject_cast<Show *>(m_doc->function(id));
    if (show == nullptr)
        return;
    // am Ende von selbst gestoppt, Schleife an: wieder ab Bereichsanfang
    // (nur wenn das Bereichsende erreicht war – function.stop von anderswo mitten im Bereich startet nicht neu)
    if (!show->isRunning() && m_showLoop.contains(id) && !m_showStopRequested.contains(id)
        && m_showTime.value(id) + 3 * MasterTimer::tick() >= m_showLoop.value(id).second)
    {
        const quint32 from = m_showLoop.value(id).first;
        QTimer::singleShot(0, this, [this, id, from]()
        {
            Show *s = qobject_cast<Show *>(m_doc->function(id));
            if (s != nullptr && !s->isRunning() && m_showLoop.contains(id) && !m_showStopRequested.contains(id))
                showRestart(s, from, false);
        });
    }
    showStateLater(id);
}

QJsonValue LdcApi::dispatchShowPlay(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    auto msParam = [&](const char *key, quint32 &out) -> bool {
        const QJsonValue v = params.value(key);
        if (!v.isDouble() || v.toDouble() < 0 || v.toDouble() > 24 * 3600 * 1000.0)
            return false;
        out = quint32(v.toDouble());
        return true;
    };

    if (method == "show.state" && !params.contains("id"))
    {
        QJsonArray list;
        for (Function *f : m_doc->functions())
            if (Show *s = qobject_cast<Show *>(f))
                if (s->isRunning())
                    list.append(showState(s));
        return list;
    }
    Show *show = nullptr;
    if (!params.contains("id") && (method == "show.pause" || method == "show.stop" || method == "show.marker"))
    {
        show = currentShow();   // Tasten ohne Show-ID: die aktuelle Show
        if (show == nullptr)
            return fail("notrunning", "Es läuft keine Show");
    }
    else
        show = qobject_cast<Show *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
    if (show == nullptr)
        return fail("notfound", "Show nicht gefunden");
    const quint32 id = show->id();

    if (method == "show.state")
        return showState(show);

    if (method == "show.play")
    {
        quint32 from = 0;
        const bool hasFrom = params.contains("from") && !params.value("from").isNull();
        if (hasFrom && !msParam("from", from))
            return fail("invalid", "\"from\" in ms (0 bis 24 h)");
        if (show->isRunning() && show->isPaused() && !hasFrom && !m_showSeek.contains(id))
        {
            show->setPause(false);   // fortsetzen
            showStateLater(id);
            return showState(show);
        }
        if (!hasFrom && m_showSeek.contains(id))
            from = m_showSeek.value(id);
        if (show->isRunning() && !hasFrom && !show->isPaused())
            return showState(show);   // läuft schon
        m_showStopRequested.remove(id);
        showRestart(show, from, false);
        return showState(show);
    }
    if (method == "show.marker")
    {
        const QJsonArray mk = showMarkers(id);
        if (mk.isEmpty())
            return fail("invalid", "Die Show hat keine Marker");
        const bool running = show->isRunning();
        const qint64 pos = running ? qint64(showPosition(show)) : -1;
        auto timeOf = [&](int i) { return mk.at(i).toObject().value("time").toInteger(); };
        int target = -1;
        qint64 to = -1;
        if (params.contains("marker"))
        {
            const QString mid = params.value("marker").toString();
            for (int i = 0; i < mk.size() && target < 0; i++)
                if (mk.at(i).toObject().value("id").toString() == mid)
                    target = i;
            if (target < 0)
                return fail("notfound", "Marker nicht gefunden");
        }
        else if (params.contains("index"))
        {
            target = int(params.value("index").toInteger(-1));
            if (target < 0 || target >= mk.size())
                return fail("invalid", QString("\"index\" 0–%1").arg(mk.size() - 1));
        }
        else if (params.value("next").toBool())
        {
            for (int i = 0; i < mk.size() && target < 0; i++)
                if (timeOf(i) > pos)
                    target = i;
            if (target < 0)
                return showState(show);   // schon nach dem letzten Marker: nichts tun
        }
        else if (params.value("prev").toBool())
        {
            int cur = -1;
            for (int i = 0; i < mk.size(); i++)
                if (timeOf(i) <= pos)
                    cur = i;
            if (!running)
                target = 0;
            else if (cur >= 0 && pos - timeOf(cur) > 2000)
                target = cur;            // mitten im Abschnitt: an seinen Anfang
            else if (cur > 0)
                target = cur - 1;
            else
                to = 0;                  // vor dem ersten Marker: an den Anfang der Show
        }
        else
            return fail("invalid", "\"marker\", \"index\", \"next\" oder \"prev\" angeben");
        if (target >= 0)
            to = timeOf(target);
        m_showLast = id;
        if (running && show->isPaused())
        {
            m_showSeek.insert(id, quint32(to));   // wie show.seek in der Pause: ▶ spielt dort weiter
            m_showTime.insert(id, quint32(to));
            showStateLater(id);
        }
        else
        {
            m_showStopRequested.remove(id);
            showRestart(show, quint32(to), false);
        }
        return showState(show);
    }
    if (method == "show.pause")
    {
        if (params.value("toggle").toBool() && show->isRunning() && show->isPaused())
            return dispatchShowPlay("show.play", QJsonObject{ { "id", qint64(id) } }, errCode, errMsg);
        if (show->isRunning() && !show->isPaused())
        {
            show->setPause(true);
            showStateLater(id);
        }
        return showState(show);
    }
    if (method == "show.stop")
    {
        m_showSeek.remove(id);
        if (show->isRunning())
        {
            m_showStopRequested.insert(id);
            show->stop(FunctionParent::master());
        }
        showStateLater(id);
        QJsonObject st = showState(show);
        st.insert("running", false);
        st.insert("paused", false);
        st.insert("elapsed", 0);
        return st;
    }
    if (method == "show.seek")
    {
        quint32 to = 0;
        if (!msParam("to", to))
            return fail("invalid", "\"to\" in ms (0 bis 24 h)");
        if (!show->isRunning())
            return fail("notrunning", "Die Show läuft nicht – mit show.play ab Stelle starten");
        if (show->isPaused())
        {
            m_showSeek.insert(id, to);   // erst beim Fortsetzen springen (sonst läuft kurz Musik)
            m_showTime.insert(id, to);
            showStateLater(id);
            return showState(show);
        }
        showRestart(show, to, false);
        return showState(show);
    }
    if (method == "show.loop")
    {
        if (params.value("from").isNull() || params.value("to").isNull())
            m_showLoop.remove(id);
        else
        {
            quint32 from = 0, to = 0;
            if (!msParam("from", from) || !msParam("to", to))
                return fail("invalid", "\"from\"/\"to\" in ms (oder null = aus)");
            const quint32 dur = showDuration(m_doc, show);
            if (dur > 0)
                to = qMin(to, dur);
            if (to < from + 500)
                return fail("invalid", "Der Bereich muss mindestens 0,5 s lang sein");
            m_showLoop.insert(id, qMakePair(from, to));
        }
        showStateLater(id);
        return showState(show);
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

/*********************************************************************
 * S3: Tasten (Eingangs-Aktionen) und Show als Schritt im Ablauf
 *********************************************************************/

bool LdcApi::showInputAction(const QString &action, qint64 fid, QString &method, QJsonObject &params) const
{
    // "show.play" (Show = Feld "function") bzw. "show.play:<id>", "show.pause" (Pause/Fortsetzen), "show.stop",
    // "show.marker.next", "show.marker.prev", "show.marker:<n>" (n ab 1) – ohne Show-ID wirken sie auf die aktuelle Show
    if (action == "show.play" || action.startsWith("show.play:"))
    {
        method = "show.play";
        params = QJsonObject{ { "id", action == "show.play" ? fid : action.mid(10).toLongLong() } };
        return true;
    }
    if (action == "show.pause")
    {
        method = "show.pause";
        params = QJsonObject{ { "toggle", true } };
        return true;
    }
    if (action == "show.stop")
    {
        method = "show.stop";
        params = QJsonObject();
        return true;
    }
    if (action == "show.marker.next" || action == "show.marker.prev")
    {
        method = "show.marker";
        params = QJsonObject{ { action.endsWith("next") ? "next" : "prev", true } };
        return true;
    }
    if (action.startsWith("show.marker:"))
    {
        method = "show.marker";
        params = QJsonObject{ { "index", action.mid(12).toInt() - 1 } };
        return true;
    }
    return false;
}

bool LdcApi::showStepAuto(quint32 chaserId, quint32 fid) const
{
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("showStepAuto").toObject().value(QString::number(chaserId)).toArray())
        if (v.toInteger(-1) == qint64(fid))
            return true;
    return false;
}

void LdcApi::showStepAutoStore(quint32 chaserId, const QJsonArray &steps)
{
    // nur wenn der Aufrufer das Feld kennt (Schritt-Editor): andere (Planer, KI, Layout-Element) lassen die Einstellung stehen
    bool any = false;
    QJsonArray ids;
    for (const QJsonValue &sv : steps)
    {
        const QJsonObject so = sv.toObject();
        if (!so.contains("showAuto"))
            continue;
        any = true;
        const qint64 fid = so.value("function").toInteger(-1);
        if (so.value("showAuto").toBool() && qobject_cast<Show *>(m_doc->function(quint32(fid))) != nullptr && !ids.contains(QJsonValue(fid)))
            ids.append(fid);
    }
    if (!any)
        return;
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonObject all = pd->value("showStepAuto").toObject();
    const QJsonObject before = all;
    if (ids.isEmpty())
        all.remove(QString::number(chaserId));
    else
        all.insert(QString::number(chaserId), ids);
    if (all != before)
        pd->setValue("showStepAuto", all.isEmpty() ? QJsonValue() : QJsonValue(all));
}

void LdcApi::slotShowFinished()
{
    if (const Function *f = qobject_cast<const Function *>(sender()))
        showAutoContinue(f->id());
}

void LdcApi::showAutoContinue(quint32 id)
{
    // Show am Ende angekommen (nicht gestoppt): ist sie der aktuelle Schritt eines Ablaufs mit „nach Ende weiter“ → Weiter
    if (m_showLoop.contains(id))
        return;
    const QJsonObject all = LdcProjectData::forDoc(m_doc)->value("showStepAuto").toObject();
    for (auto it = all.constBegin(); it != all.constEnd(); ++it)
    {
        if (!showStepAuto(it.key().toUInt(), id))
            continue;
        Chaser *ch = qobject_cast<Chaser *>(m_doc->function(it.key().toUInt()));
        if (ch == nullptr || !ch->isRunning() || ch->isPaused())
            continue;
        bool live = false;
        const int idx = cueStepIndex(ch, live);
        const ChaserStep *cs = idx >= 0 && idx < ch->stepsCount() ? ch->stepAt(idx) : nullptr;
        if (cs == nullptr || cs->fid != id)
            continue;
        const uint hold = ch->durationMode() == Chaser::Common ? ch->duration() : cs->duration;
        if (hold != Function::infiniteSpeed())
            continue;   // feste Haltezeit: QLC+ geht selbst weiter
        Client internal;
        internal.role = Admin;
        internal.user = QStringLiteral("Show-Ende");
        QString errCode, errMsg;
        dispatch(internal, "cue.go", QJsonObject{ { "id", qint64(ch->id()) } }, errCode, errMsg);
    }
}
