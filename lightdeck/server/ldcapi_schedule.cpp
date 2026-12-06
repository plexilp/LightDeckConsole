/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_schedule.cpp – Zeitpläne: zu festen Zeiten Funktionen starten/stoppen, Ablauf weiter, alles aus, Blackout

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

#include "ldcapi.h"
#include "ldcprojectdata.h"

/*
 * Die Zeitpläne stehen im Projekt (Abschnitt <LightDeck>, Schlüssel "schedules", gesetzt über project.extra.set):
 *   [{ "id": "a1", "name": "Einlass", "enabled": true, "days": [7], "time": "09:30",
 *      "action": "start" | "stop" | "stopAll" | "cue" | "blackoutOn" | "blackoutOff", "function": 3 }]
 * days: 1 = Montag … 7 = Sonntag, leer = jeden Tag. Uhrzeit des Geräts (Ortszeit).
 * Ein Eintrag feuert einmal pro Tag, sobald seine Zeit erreicht ist – höchstens 2 Minuten zu spät
 * (z. B. nach einem Neustart wird nichts Verpasstes von vor Stunden nachgeholt).
 */

void LdcApi::scheduleTick()
{
    const QJsonArray list = LdcProjectData::forDoc(m_doc)->value("schedules").toArray();
    if (list.isEmpty())
        return;
    const QDateTime now = QDateTime::currentDateTime();
    const QDate today = now.date();
    for (const QJsonValue &v : list)
    {
        const QJsonObject s = v.toObject();
        const QString id = s.value("id").toString();
        if (id.isEmpty() || !s.value("enabled").toBool(true))
            continue;
        const QJsonArray days = s.value("days").toArray();
        if (!days.isEmpty() && !days.contains(today.dayOfWeek()))
            continue;
        const QTime at = QTime::fromString(s.value("time").toString(), "HH:mm");
        if (!at.isValid())
            continue;
        const qint64 late = QDateTime(today, at).secsTo(now);
        if (late < 0 || late > 120 || m_scheduleFired.value(id) == today)
            continue;
        m_scheduleFired.insert(id, today);
        runSchedule(s);
    }
}

void LdcApi::runSchedule(const QJsonObject &s)
{
    const QString action = s.value("action").toString();
    const qint64 fid = s.value("function").toInteger(-1);
    QString method;
    QJsonObject params;
    if (action == "start" || action == "stop")
    {
        method = action == "start" ? "function.start" : "function.stop";
        params.insert("id", fid);
    }
    else if (action == "cue")
    {
        method = "cue.go";
        params.insert("id", fid);
    }
    else if (action == "stopAll")
        method = "function.stopAll";
    else if (action == "blackoutOn" || action == "blackoutOff")
    {
        method = "engine.blackout.set";
        params.insert("on", action == "blackoutOn");
    }
    else
        return;
    Client internal;
    internal.role = Admin;
    internal.user = QStringLiteral("Zeitplan");
    QString errCode, errMsg;
    const QString detail = QStringLiteral("„%1“ ").arg(s.value("name").toString()) + logDetail(method, params);
    dispatch(internal, method, params, errCode, errMsg);
    m_log.add(internal.user, QString(), QString(), method, detail, errMsg);
    broadcast("project", "schedule.fired", QJsonObject{ { "id", s.value("id") }, { "name", s.value("name") }, { "ok", errCode.isEmpty() } });
}
