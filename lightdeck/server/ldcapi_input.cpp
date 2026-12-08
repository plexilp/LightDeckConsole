/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_input.cpp – externe Eingänge (MIDI-Controller, Taster, OSC …) auf Funktionen, Ablauf, Master und Blackout legen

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
#include "ldcprojectdata.h"
#include "inputoutputmap.h"
#include "function.h"
#include "doc.h"

/*
 * Zuordnungen stehen im Projekt (Abschnitt <LightDeck>, Schlüssel "inputs"), damit sie ohne offenen Browser wirken:
 *   [{ "universe": 1, "channel": 5, "action": "toggle|flash|fader|cue.go|cue.back|cue.stop|master|blackout|stopAll",
 *      "function": <QLC-ID>, "name": "…" }]
 * Universe und Kanal zählen ab 1 (wie in der QLC+-Oberfläche).
 */
void LdcApi::slotInputValue(quint32 universe, quint32 channel, uchar value, const QString &key)
{
    Q_UNUSED(key)
    handleInput(int(universe) + 1, int(channel) + 1, value);
}

void LdcApi::handleInput(int universe, int channel, int value)
{
    // für „Lernen“ in der Oberfläche
    broadcast("input", "input.value", QJsonObject{ { "universe", universe }, { "channel", channel }, { "value", value } });

    const QString k = QStringLiteral("%1:%2").arg(universe).arg(channel);
    const int prev = m_inputLast.value(k, 0);
    m_inputLast.insert(k, value);
    const bool press = value > 0 && prev == 0;
    const bool release = value == 0 && prev > 0;

    const QJsonArray map = LdcProjectData::forDoc(m_doc)->value("inputs").toArray();
    for (const QJsonValue &mv : map)
    {
        const QJsonObject m = mv.toObject();
        if (m.value("universe").toInt() != universe || m.value("channel").toInt() != channel)
            continue;
        const QString action = m.value("action").toString();
        const qint64 fid = m.value("function").toInteger(-1);
        QString method;
        QJsonObject params{ { "id", fid } };
        if (action == "toggle" && press)
            method = "function.toggle";
        else if (action == "flash" && (press || release))
            method = press ? "function.start" : "function.stop";
        else if ((action == "cue.go" || action == "cue.back" || action == "cue.stop") && press)
            method = action;
        else if (action == "stopAll" && press)
            method = "function.stopAll";
        else if (action == "master")
        {
            method = "engine.grandMaster.set";
            params = QJsonObject{ { "value", value } };
        }
        else if (action == "blackout" && press)
        {
            method = "engine.blackout.set";
            params = QJsonObject{ { "on", !m_doc->inputOutputMap()->blackout() } };
        }
        else if (action == "fader")
        {
            // Regler: Helligkeit der Funktion, bei 0 aus, sonst an
            Function *f = m_doc->function(quint32(fid));
            if (f == nullptr)
                continue;
            setFunctionIntensity(f, value / 255.0);
            if (value > 0 && !f->isRunning())
                f->start(m_doc->masterTimer(), FunctionParent::master());
            else if (value == 0 && f->isRunning())
                f->stop(FunctionParent::master());
            continue;
        }
        if (method.isEmpty())
            continue;
        Client internal;
        internal.role = Admin;
        internal.user = QStringLiteral("Eingang");
        QString errCode, errMsg;
        dispatch(internal, method, params, errCode, errMsg);
    }
}
