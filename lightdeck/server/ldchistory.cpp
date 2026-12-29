/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldchistory.cpp – Änderungs-Verlauf je Projekt: wer hat wann was geändert (history.list)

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
#include <QDateTime>
#include <QTimeZone>
#include <QJsonDocument>
#include <QSaveFile>
#include <QSet>
#include <QHash>

#include "ldchistory.h"

namespace
{
const int kMaxFileBytes = 8 * 1024 * 1024;   // größere Datei beim Start nicht lesen (beschädigt/fremd)
QString cut(const QString &s, int n) { return s.left(n); }
}

QJsonObject LdcHistory::Entry::json() const
{
    QJsonObject o{ { "id", qint64(id) }, { "time", QDateTime::fromMSecsSinceEpoch(ms, QTimeZone::utc()).toString(Qt::ISODateWithMs) },
                   { "project", project }, { "user", user }, { "role", role }, { "device", device },
                   { "area", area }, { "act", act }, { "name", name } };
    if (!to.isEmpty())
        o.insert("to", to);
    if (n > 0)
        o.insert("n", n);
    if (count > 1)
    {
        o.insert("count", count);
        o.insert("first", QDateTime::fromMSecsSinceEpoch(firstMs, QTimeZone::utc()).toString(Qt::ISODateWithMs));
    }
    return o;
}

LdcHistory::Entry LdcHistory::Entry::fromJson(const QJsonObject &o)
{
    Entry e;
    e.id = quint64(qMax(qint64(0), o.value("id").toInteger()));
    e.ms = QDateTime::fromString(o.value("time").toString(), Qt::ISODateWithMs).toMSecsSinceEpoch();
    e.firstMs = o.contains("first") ? QDateTime::fromString(o.value("first").toString(), Qt::ISODateWithMs).toMSecsSinceEpoch() : e.ms;
    e.project = cut(o.value("project").toString(), 80);
    e.user = cut(o.value("user").toString(), 80);
    e.role = cut(o.value("role").toString(), 20);
    e.device = cut(o.value("device").toString(), 60);
    e.area = cut(o.value("area").toString(), 30);
    e.act = cut(o.value("act").toString(), 30);
    e.name = cut(o.value("name").toString(), 120);
    e.to = cut(o.value("to").toString(), 120);
    e.n = qBound(0, o.value("n").toInt(), 1000000);
    e.count = qBound(1, o.value("count").toInt(1), 1000000);
    return e;
}

LdcHistory::LdcHistory()
{
    m_file = qEnvironmentVariable("LDC_HISTORY_FILE");
    if (m_file.isEmpty())
        m_file = QDir::homePath() + "/.qlcplus/lightdeck-history.jsonl";
    if (qEnvironmentVariableIsSet("LDC_HISTORY_MAX"))
        m_max = qBound(5, qEnvironmentVariableIntValue("LDC_HISTORY_MAX"), 100000);
    const int days = qEnvironmentVariableIsSet("LDC_HISTORY_DAYS") ? qBound(1, qEnvironmentVariableIntValue("LDC_HISTORY_DAYS"), 3650) : 180;
    m_maxAgeMs = qint64(days) * 24 * 3600 * 1000;
    load();
}

void LdcHistory::load()
{
    QFile f(m_file);
    if (!f.open(QIODevice::ReadOnly) || f.size() > kMaxFileBytes)
        return;
    QHash<quint64, int> at;
    while (!f.atEnd())
    {
        const QByteArray line = f.readLine(64 * 1024);
        m_fileLines++;
        const QJsonDocument d = QJsonDocument::fromJson(line);
        if (!d.isObject())
            continue;
        const Entry e = Entry::fromJson(d.object());
        if (e.id == 0 || e.ms <= 0)
            continue;
        m_seq = qMax(m_seq, e.id);
        if (at.contains(e.id))
            m_entries[at.value(e.id)] = e;   // Aktualisierung (zusammengefasst)
        else
        {
            at.insert(e.id, m_entries.size());
            m_entries.append(e);
        }
    }
    prune();
}

void LdcHistory::prune()
{
    const qint64 oldest = QDateTime::currentMSecsSinceEpoch() - m_maxAgeMs;
    int drop = 0;
    while (drop < m_entries.size() && (m_entries.size() - drop > m_max || m_entries.at(drop).ms < oldest))
        drop++;
    if (drop)
        m_entries.erase(m_entries.begin(), m_entries.begin() + drop);
}

void LdcHistory::write(const Entry &e)
{
    if (m_file.isEmpty())
        return;
    // Datei deutlich größer als nötig (Aktualisierungen, alte Einträge): neu schreiben
    if (m_fileLines > m_max + m_max / 4 + 50)
    {
        rewrite();
        return;
    }
    QDir().mkpath(QFileInfo(m_file).absolutePath());
    QFile f(m_file);
    if (f.open(QIODevice::Append | QIODevice::Text))
    {
        f.write(QJsonDocument(e.json()).toJson(QJsonDocument::Compact) + "\n");
        m_fileLines++;
    }
}

void LdcHistory::rewrite()
{
    QDir().mkpath(QFileInfo(m_file).absolutePath());
    QSaveFile f(m_file);
    if (!f.open(QIODevice::WriteOnly | QIODevice::Text))
        return;
    for (const Entry &e : m_entries)
        f.write(QJsonDocument(e.json()).toJson(QJsonDocument::Compact) + "\n");
    if (f.commit())
        m_fileLines = m_entries.size();
}

void LdcHistory::add(Entry e)
{
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    e.ms = e.firstMs = now;
    e.project = cut(e.project, 80); e.user = cut(e.user, 80); e.role = cut(e.role, 20); e.device = cut(e.device, 60);
    e.area = cut(e.area, 30); e.act = cut(e.act, 30); e.name = cut(e.name, 120); e.to = cut(e.to, 120);
    if (!m_entries.isEmpty())
    {
        Entry &last = m_entries.last();
        if (last.project == e.project && last.user == e.user && last.device == e.device && last.area == e.area && last.act == e.act
            && last.name == e.name && last.to == e.to && e.act == QLatin1String("changed") && now - last.ms < 60 * 1000)
        {
            last.ms = now;
            last.count++;
            write(last);
            return;
        }
    }
    e.id = ++m_seq;
    m_entries.append(e);
    prune();
    write(e);
}

void LdcHistory::adopt(const QString &name)
{
    bool changed = false;
    for (int i = m_entries.size() - 1; i >= 0 && m_entries.at(i).project.isEmpty(); i--)
    {
        m_entries[i].project = name.left(80);
        changed = true;
        if (m_entries.at(i).area == QLatin1String("project") && m_entries.at(i).act == QLatin1String("new"))
            break;   // bis zum Beginn dieses Projekts
    }
    if (changed)
        rewrite();
}

QJsonObject LdcHistory::list(const Filter &f) const
{
    QJsonArray out;
    QSet<QString> devices, users, areas, projects;
    const QString q = f.query.trimmed().toLower();
    int total = 0;
    for (int i = m_entries.size() - 1; i >= 0; i--)
    {
        const Entry &e = m_entries.at(i);
        projects.insert(e.project);
        if (f.project != QLatin1String("*") && e.project != f.project)
            continue;
        devices.insert(e.device);
        users.insert(e.user);
        areas.insert(e.area);
        if ((!f.area.isEmpty() && e.area != f.area) || (!f.device.isEmpty() && e.device != f.device)
            || (!f.user.isEmpty() && e.user != f.user) || e.ms < f.sinceMs)
            continue;
        if (!q.isEmpty() && !e.name.toLower().contains(q) && !e.to.toLower().contains(q) && !e.user.toLower().contains(q)
            && !e.device.toLower().contains(q))
            continue;
        total++;
        if (out.size() < f.limit)
            out.append(e.json());
    }
    auto sorted = [](const QSet<QString> &s) {
        QStringList l(s.begin(), s.end());
        l.removeAll(QString());
        l.sort(Qt::CaseInsensitive);
        return QJsonArray::fromStringList(l);
    };
    return QJsonObject{ { "entries", out }, { "total", total }, { "devices", sorted(devices) }, { "users", sorted(users) },
                        { "areas", sorted(areas) }, { "projects", sorted(projects) }, { "max", m_max } };
}
