/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_inputlog.cpp – Eingangs-Protokoll: die letzten eingehenden Signale (MIDI, OSC, DMX-Eingang, Tasten, Numpad)
  mit dem, was sie ausgelöst haben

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

// Konzept: lightdeck/docs/KONZEPT-IDEEN-2.md, Abschnitt 9 („Eingangs-Protokoll“). Der Server merkt sich immer die letzten
// 200 Signale (klein, ohne JSON). Als Ereignis "input.log" (Thema "inputlog", ab Techniker) gehen sie nur an Browser, die das
// Protokoll gerade offen haben – gebündelt höchstens etwa 8× pro Sekunde, damit ein flackernder DMX-Eingang das Netz nicht flutet.

#include <QTimer>
#include <QDateTime>
#include <QJsonArray>
#include <QJsonObject>

#include "ldcapi.h"
#include "inputoutputmap.h"
#include "inputpatch.h"
#include "qlcinputprofile.h"
#include "qlcinputchannel.h"
#include "doc.h"

namespace
{
const int maxEntries = 200;
const int maxPending = 200;
}

void LdcApi::logInput(int universe, int channel, int value, const QString &via, bool mapped, const QJsonArray &actions)
{
    InputLogEntry e;
    e.seq = ++m_inputLogSeq;
    e.ms = QDateTime::currentMSecsSinceEpoch();
    e.universe = universe;
    e.channel = channel;
    e.value = value;
    e.via = via;
    e.mapped = mapped;
    e.actions = actions;
    m_inputLog.append(e);
    while (m_inputLog.size() > maxEntries)
        m_inputLog.removeFirst();

    bool listening = false;
    for (auto it = m_clients.constBegin(); it != m_clients.constEnd() && !listening; ++it)
        listening = it.value().topics.contains("inputlog");
    if (!listening)
        return;
    m_inputLogPending.append(inputLogJson(e));
    while (m_inputLogPending.size() > maxPending)
        m_inputLogPending.removeFirst();
    if (m_inputLogQueued)
        return;
    m_inputLogQueued = true;
    QTimer::singleShot(120, this, [this]()
    {
        m_inputLogQueued = false;
        if (m_inputLogPending.isEmpty())
            return;
        broadcast("inputlog", "input.log", QJsonObject{ { "entries", m_inputLogPending } });
        m_inputLogPending = QJsonArray();
    });
}

QJsonObject LdcApi::inputLogJson(const InputLogEntry &e) const
{
    QJsonObject o{ { "seq", qint64(e.seq) }, { "time", e.ms }, { "universe", e.universe }, { "channel", e.channel },
                   { "value", e.value }, { "mapped", e.mapped }, { "actions", e.actions } };
    if (!e.via.isEmpty())
        o.insert("via", e.via);
    // Quelle: Plugin und Eingang des Universes, Name der Taste/des Reglers aus dem Eingangsprofil
    if (e.universe == 0)
    {
        o.insert("source", QStringLiteral("Numpad"));
        return o;
    }
    const InputPatch *ip = m_doc->inputOutputMap()->inputPatch(quint32(e.universe - 1));
    if (ip != nullptr)
    {
        o.insert("source", ip->pluginName() + ": " + ip->inputName());
        const QLCInputProfile *prof = ip->profile();
        const QLCInputChannel *ch = prof ? prof->channel(quint32(e.channel - 1)) : nullptr;
        if (ch != nullptr)
            o.insert("name", ch->name());
    }
    return o;
}

QJsonValue LdcApi::dispatchInputLog(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    if (method == "input.log.get")
    {
        // nach Folgenummer: "after" = nur neuere (zum Nachladen nach einer Pause)
        const quint64 after = quint64(qMax(qint64(0), params.value("after").toInteger(0)));
        QJsonArray entries;
        for (const InputLogEntry &e : m_inputLog)
            if (e.seq > after)
                entries.append(inputLogJson(e));
        return QJsonObject{ { "entries", entries }, { "seq", qint64(m_inputLogSeq) }, { "max", maxEntries } };
    }
    if (method == "input.log.clear")
    {
        m_inputLog.clear();
        m_inputLogPending = QJsonArray();
        broadcast("inputlog", "input.log", QJsonObject{ { "cleared", true }, { "entries", QJsonArray() } });
        return QJsonObject{ { "cleared", true }, { "seq", qint64(m_inputLogSeq) } };
    }
    errCode = "unknown";
    errMsg = QStringLiteral("unbekannte Methode: ") + method;
    return QJsonValue();
}
