/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_health.cpp – Wartung und Warnungen: Betriebsstunden je Lampe, fehlender DMX-Ausgang, Wartungsintervall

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
#include <QJsonDocument>
#include <QJsonObject>
#include <QSettings>

#include "ldcapi.h"
#include "doc.h"
#include "fixture.h"
#include "qlcchannel.h"
#include "qlcfixturedef.h"
#include "inputoutputmap.h"
#include "outputpatch.h"
#include "qlcioplugin.h"

/*
 * Betriebsstunden: alle paar Sekunden schauen, welche Lampen leuchten (ein Helligkeits- oder Farbkanal > 0 in der Ausgabe
 * von QLC+), und die Zeit aufaddieren. Gespeichert im Gerät (QSettings), nicht im Projekt – sonst wäre das Projekt ständig
 * „ungespeichert“. Schlüssel: Hersteller, Modell und Name der Lampe (Umbenennen beginnt neu, „zurücksetzen“ nach Lampentausch).
 * Warnungen: Universe mit Lampen, aber ohne Ausgang, oder der gewählte Ausgang ist nicht mehr da (Adapter abgesteckt);
 * Lampen über dem Wartungsintervall. Reines DMX meldet nichts zurück – ob eine Lampe „antwortet“, ginge nur mit RDM.
 */

static const char *HOURS_KEY = "LightDeckConsole/lampHours";
static const char *SERVICE_KEY = "LightDeckConsole/serviceHours";

QString LdcApi::lampKey(const Fixture *fx) const
{
    const QLCFixtureDef *def = fx->fixtureDef();
    return (def ? def->manufacturer() + "|" + def->model() : QString("?|?")) + "|" + fx->name();
}

void LdcApi::loadLampHours()
{
    const QJsonObject o = QJsonDocument::fromJson(QSettings().value(HOURS_KEY).toByteArray()).object();
    m_lampSeconds.clear();
    for (auto it = o.constBegin(); it != o.constEnd(); ++it)
        m_lampSeconds.insert(it.key(), it.value().toDouble());
}

void LdcApi::saveLampHours()
{
    QJsonObject o;
    for (auto it = m_lampSeconds.constBegin(); it != m_lampSeconds.constEnd(); ++it)
        o.insert(it.key(), qRound64(it.value()));
    QSettings().setValue(HOURS_KEY, QJsonDocument(o).toJson(QJsonDocument::Compact));
    m_hoursDirty = false;
}

void LdcApi::healthTick()
{
    const double dt = m_healthClock.isValid() ? m_healthClock.restart() / 1000.0 : 0.0;
    if (!m_healthClock.isValid())
        m_healthClock.start();
    // Betriebsstunden
    if (dt > 0 && dt < 600)
    {
        const int pool = poolUniverse();
        for (const Fixture *fx : m_doc->fixtures())
        {
            if (int(fx->universe()) == pool)
                continue;   // im Vorrat: hängt nicht, leuchtet nicht
            const QByteArray data = m_universeLatest.value(fx->universe());
            bool on = false, hasLight = false;
            for (quint32 ch = 0; ch < fx->channels() && !on; ch++)
            {
                const QLCChannel *c = fx->channel(ch);
                if (c == nullptr || c->group() != QLCChannel::Intensity)
                    continue;
                hasLight = true;
                const int addr = int(fx->address() + ch);
                on = addr < data.size() && uchar(data.at(addr)) > 0;
            }
            if (hasLight && on)
            {
                m_lampSeconds[lampKey(fx)] += dt;
                m_hoursDirty = true;
            }
        }
        if (m_hoursDirty && ++m_hoursSaveTicks * dt >= 60)
        {
            m_hoursSaveTicks = 0;
            saveLampHours();
        }
    }
    // Warnungen nur bei Änderung melden
    const QJsonArray w = healthWarnings();
    if (w != m_healthWarnings)
    {
        m_healthWarnings = w;
        broadcast("engine", "health.state", QJsonObject{ { "warnings", w } });
    }
}

QJsonArray LdcApi::healthWarnings() const
{
    QJsonArray out;
    InputOutputMap *io = m_doc->inputOutputMap();
    QSet<quint32> used;
    for (const Fixture *fx : m_doc->fixtures())
        used.insert(fx->universe());
    if (poolUniverse() >= 0)
        used.remove(quint32(poolUniverse()));   // Vorrat (ldcapi_pool.cpp): absichtlich ohne Ausgang
    const QStringList names = io->universeNames();
    for (quint32 u : used)
    {
        const QString uname = u < quint32(names.size()) && !names.at(int(u)).isEmpty() ? names.at(int(u)) : QString("Universe %1").arg(u + 1);
        // alle Ausgänge des Universe (QLC+ kann mehrere), nicht nur den ersten
        const int n = io->outputPatchesCount(u);
        bool any = false;
        for (int i = 0; i < n; i++)
        {
            const OutputPatch *op = io->outputPatch(u, i);
            if (op == nullptr || !op->isPatched())
                continue;
            any = true;
            if (op->plugin() == nullptr || op->output() >= quint32(op->plugin()->outputs().size()))
                out.append(QJsonObject{ { "kind", "missing" }, { "universe", qint64(u) + 1 }, { "index", i },
                                        { "text", QString("%1: Ausgang „%2“ nicht gefunden – DMX-Adapter abgesteckt oder Netzwerkknoten weg?").arg(uname, op->pluginName()) } });
        }
        if (!any)
            out.append(QJsonObject{ { "kind", "nooutput" }, { "universe", qint64(u) + 1 },
                                    { "text", QString("%1: kein Ausgang gewählt – das Licht geht nirgends hin.").arg(uname) } });
    }
    const int service = QSettings().value(SERVICE_KEY, 0).toInt();
    if (service > 0)
        for (const Fixture *fx : m_doc->fixtures())
        {
            const double h = m_lampSeconds.value(lampKey(fx)) / 3600.0;
            if (h >= service)
                out.append(QJsonObject{ { "kind", "service" }, { "fixture", qint64(fx->id()) },
                                        { "text", QString("„%1“: %2 Betriebsstunden – Wartung fällig (alle %3 h).").arg(fx->name()).arg(int(h)).arg(service) } });
        }
    return out;
}

QJsonValue LdcApi::dispatchHealth(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    if (method == "health.hours.reset")
    {
        const Fixture *fx = m_doc->fixture(quint32(params.value("id").toInteger(-1)));
        if (fx == nullptr)
        {
            errCode = "notfound"; errMsg = "Gerät nicht gefunden";
            return QJsonValue();
        }
        m_lampSeconds.remove(lampKey(fx));
        saveLampHours();
    }
    else if (method == "health.service.set")
    {
        const QJsonValue h = params.value("hours");
        if (!h.isDouble() || h.toDouble() < 0 || h.toDouble() > 100000)
        {
            errCode = "invalid"; errMsg = "\"hours\" 0–100000 angeben (0 = aus)";
            return QJsonValue();
        }
        QSettings().setValue(SERVICE_KEY, int(h.toDouble()));
    }
    if (m_hoursDirty)
        saveLampHours();
    QJsonArray lamps;
    for (const Fixture *fx : m_doc->fixtures())
    {
        const double s = m_lampSeconds.value(lampKey(fx));
        lamps.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "seconds", qRound64(s) },
                                  { "hours", qRound(s / 360.0) / 10.0 } });
    }
    m_healthWarnings = healthWarnings();
    return QJsonObject{ { "warnings", m_healthWarnings }, { "lamps", lamps }, { "serviceHours", QSettings().value(SERVICE_KEY, 0).toInt() } };
}
