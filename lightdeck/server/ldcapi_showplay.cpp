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
 * Ereignis show.state (Thema "functions") bei jeder Änderung und etwa jede Sekunde während die Show läuft.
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

QJsonObject LdcApi::showState(Show *show) const
{
    const bool running = show->isRunning();
    const bool paused = running && show->isPaused();
    quint32 elapsed = running ? m_showTime.value(show->id()) : 0;
    if (paused && m_showSeek.contains(show->id()))
        elapsed = m_showSeek.value(show->id());
    QJsonValue loop;
    if (m_showLoop.contains(show->id()))
        loop = QJsonObject{ { "from", qint64(m_showLoop.value(show->id()).first) }, { "to", qint64(m_showLoop.value(show->id()).second) } };
    return QJsonObject{ { "id", qint64(show->id()) }, { "running", running }, { "paused", paused }, { "elapsed", qint64(elapsed) },
                        { "duration", qint64(showDuration(m_doc, show)) }, { "loop", loop } };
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
        broadcast("functions", "show.state", showState(s));
    });
}

void LdcApi::showRestart(Show *show, quint32 at, bool paused)
{
    // wie ShowManager::playShow() in QLC+: stoppen, auf den MasterTimer warten, ab neuer Stelle starten
    m_showStopRequested.insert(show->id());
    if (show->isRunning())
    {
        show->stop(FunctionParent::master());
        show->stopAndWait();
    }
    m_showStopRequested.remove(show->id());
    m_showSeek.remove(show->id());
    m_showTime.insert(show->id(), at);
    show->start(m_doc->masterTimer(), FunctionParent::master(), at);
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
    // Abgleich für alle Geräte etwa jede Sekunde
    if (QDateTime::currentMSecsSinceEpoch() - m_showStateSent.value(id) >= 1000)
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
    Show *show = qobject_cast<Show *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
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
    if (method == "show.pause")
    {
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
