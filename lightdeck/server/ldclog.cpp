/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldclog.cpp – Protokoll: wer hat wann was geändert, Anmeldungen, Fehler (für Admins)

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

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>

#include "ldclog.h"

LdcLog::LdcLog()
{
    m_file = qEnvironmentVariable("LDC_LOG_FILE");
    if (m_file.isEmpty())
        m_file = QDir::homePath() + "/.qlcplus/lightdeck-log.jsonl";
    load();
}

QJsonObject LdcLog::Entry::json() const
{
    QJsonObject o{ { "time", time.toString(Qt::ISODate) }, { "user", user }, { "role", role }, { "ip", ip },
                   { "action", action }, { "detail", detail }, { "count", count } };
    if (count > 1)
        o.insert("first", first.toString(Qt::ISODate));
    if (!error.isEmpty())
        o.insert("error", error);
    return o;
}

void LdcLog::add(const QString &user, const QString &role, const QString &ip, const QString &action,
                 const QString &detail, const QString &error)
{
    const QDateTime now = QDateTime::currentDateTimeUtc();
    if (!m_entries.isEmpty())
    {
        Entry &last = m_entries.last();
        if (last.user == user && last.ip == ip && last.action == action && last.error == error &&
            last.time.secsTo(now) < 10 && (last.detail == detail || action.endsWith(".set")))
        {
            last.time = now;
            last.detail = detail;
            last.count++;
            return; // nur im Speicher zusammengefasst; in der Datei steht das erste Mal
        }
    }
    Entry e;
    e.time = e.first = now;
    e.user = user; e.role = role; e.ip = ip; e.action = action; e.detail = detail.left(200); e.error = error;
    append(e);
}

void LdcLog::append(const Entry &e)
{
    if (!m_file.isEmpty())
    {
        QFileInfo fi(m_file);
        if (fi.exists() && fi.size() > 512 * 1024)
        {
            QFile::remove(m_file + ".1");
            QFile::rename(m_file, m_file + ".1");
        }
        QDir().mkpath(fi.absolutePath());
        QFile f(m_file);
        if (f.open(QIODevice::Append | QIODevice::Text))
            f.write(QJsonDocument(e.json()).toJson(QJsonDocument::Compact) + "\n");
    }
    m_entries.append(e);
    while (m_entries.size() > maxEntries)
        m_entries.removeFirst();
}

void LdcLog::load()
{
    QFile f(m_file);
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text))
        return;
    const QList<QByteArray> lines = f.readAll().split('\n');
    for (int i = qMax(0, int(lines.size()) - maxEntries); i < lines.size(); i++)
    {
        const QJsonObject o = QJsonDocument::fromJson(lines.at(i)).object();
        if (o.isEmpty())
            continue;
        Entry e;
        e.time = QDateTime::fromString(o.value("time").toString(), Qt::ISODate);
        e.first = o.contains("first") ? QDateTime::fromString(o.value("first").toString(), Qt::ISODate) : e.time;
        e.user = o.value("user").toString(); e.role = o.value("role").toString(); e.ip = o.value("ip").toString();
        e.action = o.value("action").toString(); e.detail = o.value("detail").toString();
        e.error = o.value("error").toString(); e.count = qMax(1, o.value("count").toInt(1));
        m_entries.append(e);
    }
}

QJsonArray LdcLog::entries(int limit) const
{
    QJsonArray out;
    for (int i = int(m_entries.size()) - 1; i >= 0 && out.size() < limit; i--)
        out.append(m_entries.at(i).json());
    return out;
}
