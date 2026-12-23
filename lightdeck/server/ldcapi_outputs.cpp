/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_outputs.cpp – mehrere Ausgänge je Universe, Pause/Blackout je Ausgang, Rückmeldung (Feedback)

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

#include "ldcapi.h"
#include "doc.h"
#include "universe.h"
#include "inputpatch.h"
#include "outputpatch.h"
#include "inputoutputmap.h"
#include "qlcioplugin.h"

/*
 * Konzept: lightdeck/docs/KONZEPT-QLC-KOMPATIBILITAET.md (Stufen K2/K3).
 * QLC+ kennt je Universe beliebig viele Ausgänge (alle bekommen dieselben Werte), einen Eingang und eine Rückmeldung (Feedback).
 * Im Projekt stehen sie als mehrere <Output>, <Input> und <Feedback> – genau das Format von QLC+ 4 und 5, nichts Eigenes.
 * Pause/Blackout je Ausgang wie in QLC+ 5: nur zur Laufzeit, nicht im Projekt.
 *
 *   io.output.add      { universe, plugin, line }            → hängt einen Ausgang an (höchstens kMaxOutputs je Universe)
 *   io.output.remove   { universe, index }
 *   io.output.state.set{ universe, index, paused?, blackout? }
 *   io.feedback.set    { universe, plugin|null, line } bzw. { universe, auto: true } (passende Leitung des Eingangs-Plugins)
 *   io.input.set       { …, feedback: "auto" } setzt die Rückmeldung gleich mit (ldcapi.cpp)
 */

static const int kMaxOutputs = 8;

/** Ausgang eines Universe als JSON (für io.get) */
QJsonObject LdcApi::outputJson(const OutputPatch *op, int index) const
{
    QJsonObject prm;
    const QMap<QString, QVariant> pp = const_cast<OutputPatch *>(op)->getPluginParameters();
    for (auto it = pp.constBegin(); it != pp.constEnd(); ++it)
        prm.insert(it.key(), QJsonValue::fromVariant(it.value()));
    QLCIOPlugin *pl = op->plugin();
    const bool missing = pl == nullptr || op->output() >= quint32(pl->outputs().size());
    return QJsonObject{ { "index", index }, { "plugin", op->pluginName() }, { "line", qint64(op->output()) },
                        { "name", op->outputName() }, { "params", prm }, { "paused", op->paused() },
                        { "blackout", op->blackout() && !m_doc->inputOutputMap()->blackout() }, { "missing", missing } };
}

/** Rückmeldung eines Universe als JSON (null = keine) */
QJsonValue LdcApi::feedbackJson(quint32 universe) const
{
    const OutputPatch *fb = m_doc->inputOutputMap()->feedbackPatch(universe);
    if (fb == nullptr || !fb->isPatched())
        return QJsonValue();
    return QJsonObject{ { "plugin", fb->pluginName() }, { "line", qint64(fb->output()) }, { "name", fb->outputName() } };
}

/** Leitungen, die Rückmeldung können: Ausgänge desselben Plugins wie der Eingang (wie universeFeedbackSources in QLC+ 5) */
QJsonArray LdcApi::feedbackCandidates(quint32 universe) const
{
    QJsonArray out;
    InputOutputMap *io = m_doc->inputOutputMap();
    const InputPatch *ip = io->inputPatch(universe);
    if (ip == nullptr || !ip->isPatched() || !io->pluginSupportsFeedback(ip->pluginName()))
        return out;
    int i = 0;
    for (const QString &l : io->pluginOutputs(ip->pluginName()))
        out.append(QJsonObject{ { "plugin", ip->pluginName() }, { "line", i++ }, { "name", l }, { "matches", l == ip->inputName() } });
    return out;
}

/** gibt es dieses Plugin mit dieser Leitung schon als Ausgang des Universe? (QLC+ würde nur einmal senden) */
bool LdcApi::outputTaken(quint32 universe, const QString &plugin, quint32 line, int exceptIndex) const
{
    const Universe *uni = m_doc->inputOutputMap()->universe(universe);
    for (int i = 0; uni && i < uni->outputPatchesCount(); i++)
    {
        const OutputPatch *op = uni->outputPatch(i);
        if (i != exceptIndex && op && op->pluginName() == plugin && op->output() == line)
            return true;
    }
    return false;
}

/** Rückmeldung automatisch: Ausgang desselben Plugins mit dem Namen des Eingangs (wie setFeedbackPatch in QLC+ 5) */
bool LdcApi::applyAutoFeedback(quint32 universe)
{
    InputOutputMap *io = m_doc->inputOutputMap();
    const InputPatch *ip = io->inputPatch(universe);
    if (ip == nullptr || !ip->isPatched() || !io->pluginSupportsFeedback(ip->pluginName()))
        return false;
    const QStringList lines = io->pluginOutputs(ip->pluginName());
    const int i = lines.indexOf(ip->inputName());
    return i >= 0 && io->setOutputPatch(universe, ip->pluginName(), "", "", quint32(i), true);
}

QJsonValue LdcApi::dispatchOutputs(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    InputOutputMap *io = m_doc->inputOutputMap();
    const int u = int(params.value("universe").toInteger(0)) - 1;
    if (u < 0 || u >= int(io->universesCount()))
        return fail("invalid", "\"universe\" gibt es nicht");
    Universe *uni = io->universe(quint32(u));
    const int count = uni ? uni->outputPatchesCount() : 0;
    auto done = [&](const QJsonObject &extra = QJsonObject()) {
        m_doc->setModified();
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        QJsonObject r = dispatchIo("io.get", QJsonObject(), ec, em).toObject();
        for (auto it = extra.constBegin(); it != extra.constEnd(); ++it)
            r.insert(it.key(), it.value());
        return QJsonValue(r);
    };

    if (method == "io.output.add")
    {
        const QString plugin = params.value("plugin").toString();
        const qint64 line = params.value("line").toInteger(-1);
        if (!io->outputPluginNames().contains(plugin))
            return fail("notfound", "Plugin nicht gefunden");
        if (line < 0 || line >= io->pluginOutputs(plugin).size())
            return fail("invalid", "\"line\" gibt es bei diesem Plugin nicht");
        if (count >= kMaxOutputs)
            return fail("invalid", "Höchstens 8 Ausgänge je Universe");
        if (outputTaken(quint32(u), plugin, quint32(line), -1))
            return fail("conflict", "Diesen Ausgang hat das Universe schon (für mehrere Ziele im Netz: Broadcast-Adresse verwenden)");
        if (!io->setOutputPatch(quint32(u), plugin, "", "", quint32(line), false, count))
            return fail("failed", "Ausgang konnte nicht angelegt werden");
        // während eines Blackouts gilt er auch für den neuen Ausgang (sonst sendet nur dieser)
        if (OutputPatch *op = io->outputPatch(quint32(u), count))
        {
            QMutexLocker outLock(&uni->outputPatchMutex());
            op->setBlackout(io->blackout());
        }
        io->saveDefaults();
        return done(QJsonObject{ { "index", count } });
    }

    if (method == "io.feedback.set")
    {
        // Rückmeldung (z. B. LEDs/Motorfader eines MIDI-Pults): ein Ausgang desselben Plugins wie der Eingang
        const InputPatch *ip = io->inputPatch(quint32(u));
        if (params.value("auto").toBool())
        {
            if (!applyAutoFeedback(quint32(u)))
                return fail("notfound", "Für diesen Eingang gibt es keine passende Rückmeldung");
            io->saveDefaults();
            return done();
        }
        const QJsonValue pv = params.value("plugin");
        if (pv.isNull() || pv.toString().isEmpty())
        {
            io->setOutputPatch(quint32(u), KOutputNone, "", "", QLCIOPlugin::invalidLine(), true);
            io->saveDefaults();
            return done();
        }
        const QString plugin = pv.toString();
        const qint64 line = params.value("line").toInteger(-1);
        if (ip == nullptr || !ip->isPatched())
            return fail("invalid", "Erst einen Eingang für dieses Universe wählen");
        if (plugin != ip->pluginName() || !io->pluginSupportsFeedback(plugin))
            return fail("invalid", "Rückmeldung geht nur an ein Gerät desselben Plugins wie der Eingang");
        if (line < 0 || line >= io->pluginOutputs(plugin).size())
            return fail("invalid", "\"line\" gibt es bei diesem Plugin nicht");
        if (!io->setOutputPatch(quint32(u), plugin, "", "", quint32(line), true))
            return fail("failed", "Rückmeldung konnte nicht gesetzt werden");
        io->saveDefaults();
        return done();
    }

    const int index = int(params.value("index").toInteger(-1));
    if (index < 0 || index >= count)
        return fail("notfound", "Dieses Universe hat an dieser Stelle keinen Ausgang");
    if (method == "io.output.remove")
    {
        if (!io->setOutputPatch(quint32(u), KOutputNone, "", "", QLCIOPlugin::invalidLine(), false, index))
            return fail("failed", "Ausgang konnte nicht entfernt werden");
        io->saveDefaults();
        return done();
    }
    if (method == "io.output.state.set")
    {
        OutputPatch *op = io->outputPatch(quint32(u), index);
        if (op == nullptr)
            return fail("notfound", "Dieses Universe hat an dieser Stelle keinen Ausgang");
        if (!params.contains("paused") && !params.contains("blackout"))
            return fail("invalid", "\"paused\" und/oder \"blackout\" (true/false) angeben");
        for (const char *k : { "paused", "blackout" })
            if (params.contains(k) && !params.value(k).isBool())
                return fail("invalid", "\"paused\" und \"blackout\" müssen true oder false sein");
        {
            QMutexLocker outLock(&uni->outputPatchMutex());   // nicht während dumpOutput() (Pausen-Puffer)
            if (params.contains("paused"))
                op->setPaused(params.value("paused").toBool());
            if (params.contains("blackout"))
                op->setBlackout(params.value("blackout").toBool());
        }
        // Zustand gehört nicht ins Projekt (wie QLC+ 5) – also kein setModified
        broadcast("engine", "io.changed", QJsonValue::Null);
        QString ec, em;
        return dispatchIo("io.get", QJsonObject(), ec, em);
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
