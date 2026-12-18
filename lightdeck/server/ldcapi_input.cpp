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
#include "chaser.h"

/*
 * Zuordnungen stehen im Projekt (Abschnitt <LightDeck>, Schlüssel "inputs"), damit sie ohne offenen Browser wirken:
 *   [{ "universe": 1, "channel": 5, "action": "toggle|flash|fader|cue.go|cue.back|cue.stop|master|blackout|stopAll|song.next|song.prev|
 *      song.nextSong|song.prevSong|song.stop|song.kind:<Art>|emergency:<1–4>|show.play|show.play:<ID>|show.pause|show.stop|
 *      show.marker.next|show.marker.prev|show.marker:<n ab 1>",
 *      "function": <QLC-ID>, "name": "…" }]
 * Universe und Kanal zählen ab 1 (wie in der QLC+-Oberfläche).
 */
void LdcApi::slotInputValue(quint32 universe, quint32 channel, uchar value, const QString &key)
{
    Q_UNUSED(key)
    handleInput(int(universe) + 1, int(channel) + 1, value);
}

void LdcApi::handleInput(int universe, int channel, int value, const QString &via)
{
    // für „Lernen“ in der Oberfläche
    broadcast("input", "input.value", QJsonObject{ { "universe", universe }, { "channel", channel }, { "value", value } });
    // Eingangs-Protokoll (ldcapi_inputlog.cpp): was hat dieses Signal ausgelöst?
    bool mapped = false;
    QJsonArray done;
    auto hit = [&](const QString &action, qint64 fid, const QString &error = QString()) {
        QJsonObject o{ { "action", action } };
        if (const Function *f = fid >= 0 ? m_doc->function(quint32(fid)) : nullptr)
            o.insert("function", f->name());
        if (!error.isEmpty())
            o.insert("error", error);
        done.append(o);
    };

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
        mapped = true;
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
        else if ((action == "song.next" || action == "song.prev" || action == "song.nextSong" || action == "song.prevSong"
                  || action == "song.stop") && press)
            method = action;   // Lieder mit Teilen (ldcapi_songs.cpp)
        else if (action.startsWith("song.kind:") && press)
        {
            method = "song.kind";   // zum nächsten Teil dieser Art springen, z. B. "song.kind:chorus"
            params = QJsonObject{ { "kind", action.mid(10) } };
        }
        else if (action.startsWith("emergency:") && press)
        {
            // Notfall-Look 1–4 (ldcapi_emergency.cpp): stoppt alles andere und startet den Look
            method = "emergency.go";
            params = QJsonObject{ { "index", action.mid(10).toInt() } };
        }
        else if (action.startsWith("show.") && press)
        {
            // Show abspielen (ldcapi_showplay.cpp): ohne Show-ID wirkt es auf die aktuelle Show
            if (!showInputAction(action, fid, method, params))
                continue;
        }
        else if (action == "stopAll" && press)
        {
            // wie der Knopf „Alles aus“: mit der Ausblendzeit des Projekts (project.extra "allOffFadeMs", sonst 1,5 s)
            method = "function.stopAll";
            const QJsonValue f = LdcProjectData::forDoc(m_doc)->value("allOffFadeMs");
            params = QJsonObject{ { "fade", f.isDouble() ? f.toInt() : 1500 } };
        }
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
        else if ((action == "page.next" || action == "page.prev" || action == "layout.next" || action == "tempo.tap") && press)
        {
            // wirken in der Oberfläche (Seite/Layout umblättern, Tempo tippen): alle offenen Bedien-Ansichten bekommen es
            broadcast("engine", "input.action", QJsonObject{ { "action", action } });
            hit(action, -1);
            continue;
        }
        else if (action == "audio.toggle" && press)
        {
            // Licht nach Musik an/aus (Einstellung im Projekt, wie der Schalter unter Audio & Video)
            LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
            QJsonObject cfg = pd->value("audioTriggers").toObject();
            cfg.insert("enabled", !cfg.value("enabled").toBool(false));
            pd->setValue("audioTriggers", cfg);
            hit(action, -1);
            continue;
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
            hit(action, fid);
            continue;
        }
        if (method.isEmpty())
            continue;
        Client internal;
        internal.role = Admin;
        internal.user = QStringLiteral("Eingang");
        QString errCode, errMsg;
        dispatch(internal, method, params, errCode, errMsg);
        hit(action, params.contains("id") ? params.value("id").toInteger(-1) : -1, errMsg);
    }
    logInput(universe, channel, value, via, mapped, done);
}

/*
 * Rückmeldung an das Gerät (Feedback, wie in QLC+): Tasten-LEDs zeigen, ob die Funktion läuft, Blackout an ist;
 * Motorfader/LED-Ringe folgen Master bzw. Helligkeit. Nur Änderungen werden gesendet.
 * Zusätzlich als Ereignis input.feedback (Thema "input") – für die Anzeige in der Oberfläche und für Tests.
 */
void LdcApi::sendInputFeedback()
{
    const QJsonArray map = LdcProjectData::forDoc(m_doc)->value("inputs").toArray();
    if (map.isEmpty())
        return;
    InputOutputMap *io = m_doc->inputOutputMap();
    for (const QJsonValue &mv : map)
    {
        const QJsonObject m = mv.toObject();
        const int u = m.value("universe").toInt(), ch = m.value("channel").toInt();
        if (u < 1 || ch < 1)
            continue;
        const QString action = m.value("action").toString();
        const Function *f = m_doc->function(quint32(m.value("function").toInteger(-1)));
        int value = -1;
        if ((action == "toggle" || action == "flash" || action == "cue.go" || action == "show.play") && f)
            value = f->isRunning() ? 255 : 0;
        else if (action == "fader" && f)
            value = f->isRunning() ? qRound(m_intensity.value(f->id(), 1.0) * 255) : 0;
        else if (action == "master")
            value = io->grandMasterValue();
        else if (action == "blackout")
            value = io->blackout() ? 255 : 0;
        if (value < 0)
            continue;
        const QString k = QStringLiteral("%1:%2").arg(u).arg(ch);
        if (m_feedbackLast.value(k, -1) == value)
            continue;
        m_feedbackLast.insert(k, value);
        io->sendFeedBack(quint32(u - 1), quint32(ch - 1), uchar(value), QVariant());
        broadcast("input", "input.feedback", QJsonObject{ { "universe", u }, { "channel", ch }, { "value", value } });
    }
}
