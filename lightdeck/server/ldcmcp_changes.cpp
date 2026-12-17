/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp_changes.cpp – MCP: Sicherung vor der ersten KI-Änderung, Änderungsprotokoll, Rückgängig, Markierung „von KI“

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

/*
 * Entscheidung des Users (KONZEPT-MCP.md): KI-Änderungen gelten sofort – mit Sicherung, Protokoll, Rückgängig und Markierung.
 * - Sicherung: vor der ersten Änderung einer MCP-Sitzung „ki-<Zeit>.json“ (wie ☰ › Projekte › Sicherungen, mit dem offenen Projekt).
 * - Protokoll: m_changes (im Speicher, neueste zuletzt), API v2 mcp.changes.get (nur Admin).
 * - Rückgängig je Eintrag (mcp.changes.undo, nur Admin): Angelegtes löschen – aber nur, solange es noch die Markierung dieses
 *   Eintrags trägt (also weder ein Mensch es übernommen/geändert hat, noch die Nummer inzwischen etwas anderem gehört);
 *   Geändertes (Szenenwerte, Lied-Einträge, Namen, Ordner) auf den Stand vorher setzen.
 * - Ganze Sitzung (mcp.session.revert, nur Admin, Rückfrage in der Oberfläche): Projekt aus der Sicherung laden.
 * - Markierung: project.extra "aiCreated" = { functions: { "<id>": { session, time, entry, client } }, songs: { "<id>": … } }.
 *   „✓ übernehmen“ (mcp.marks.accept, ab Techniker) oder eine Änderung durch einen Menschen (humanEdited) entfernt sie.
 */

#include <QJsonDocument>
#include <QDebug>

#include "ldcmcp.h"
#include "ldcapi.h"
#include "ldcauth.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "function.h"
#include "fixturegroup.h"
#include "qlcpalette.h"

#define LDC_MCP_MAX_CHANGES 500
#define LDC_MCP_MAX_SESSION_CHANGES 300   ///< Änderungen je KI-Sitzung (gegen ein Fluten des Projekts)

bool LdcMcp::ensureBackup(QString &error)
{
    const QString key = m_curSession.isEmpty() ? QStringLiteral("-") : m_curSession;
    WriteSession &ws = m_writeSessions[key];
    if (!ws.started.isValid())
    {
        ws.started = QDateTime::currentDateTime();
        ws.client = m_curClient;
    }
    if (ws.reverted)
    {
        error = "This AI session was undone by the user. Start a new session (initialize) before changing anything again.";
        return false;
    }
    if (++ws.changes > LDC_MCP_MAX_SESSION_CHANGES)
    {
        error = QString("Too many changes in one session (max %1). Ask the user to check the result first, then start a new session.")
                    .arg(LDC_MCP_MAX_SESSION_CHANGES);
        return false;
    }
    if (!ws.backup.isEmpty())
        return true;
    const QString name = m_api->createBackup(QStringLiteral("ki"));
    if (name.isEmpty())
    {
        error = "Could not write the safety backup that LightDeck makes before the first AI change, so nothing was changed. "
                "Ask the user to check the free disk space of the device.";
        return false;
    }
    ws.backup = name;
    m_api->addLog("KI: " + m_curClient, "mcp", QString(), "mcp.backup", name);
    // nicht zu viele Sitzungen merken (die Sicherungen selbst räumt LdcApi auf)
    while (m_writeSessions.size() > 50)
    {
        auto oldest = m_writeSessions.begin();
        for (auto it = m_writeSessions.begin(); it != m_writeSessions.end(); ++it)
            if (it.value().started < oldest.value().started)
                oldest = it;
        m_writeSessions.erase(oldest);
    }
    return true;
}

LdcMcp::ChangeEntry &LdcMcp::addChange(const QString &summary)
{
    ChangeEntry e;
    e.id = m_nextChange++;
    e.time = QDateTime::currentDateTime();
    e.session = m_curSession.isEmpty() ? QStringLiteral("-") : m_curSession;
    e.client = m_curClient;
    e.tool = m_curTool;
    e.summary = summary;
    e.backup = m_writeSessions.value(e.session).backup;
    m_changes.append(e);
    while (m_changes.size() > LDC_MCP_MAX_CHANGES)
        m_changes.removeFirst();
    m_api->addLog("KI: " + m_curClient, "mcp", QString(), "mcp.change", summary);
    return m_changes.last();
}

void LdcMcp::notifyChange(const ChangeEntry &e, const QString &what)
{
    m_api->notify("project", "mcp.change", QJsonObject{ { "id", e.id }, { "summary", e.summary }, { "tool", e.tool }, { "client", e.client },
                                                        { "what", what }, { "undone", e.undone } });
}

void LdcMcp::markCreated(const QList<quint32> &functions, const QStringList &songs, int entry)
{
    if (functions.isEmpty() && songs.isEmpty())
        return;
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonObject marks = pd->value("aiCreated").toObject();
    QJsonObject fm = marks.value("functions").toObject(), sm = marks.value("songs").toObject();
    const QJsonObject info{ { "session", m_curSession.isEmpty() ? QStringLiteral("-") : m_curSession }, { "client", m_curClient },
                            { "time", QDateTime::currentDateTimeUtc().toString(Qt::ISODate) }, { "entry", entry } };
    const QString key = m_curSession.isEmpty() ? QStringLiteral("-") : m_curSession;
    for (quint32 id : functions)
    {
        fm.insert(QString::number(id), info);
        m_writeSessions[key].created.insert(id);
    }
    for (const QString &s : songs)
        sm.insert(s, info);
    marks.insert("functions", fm);
    marks.insert("songs", sm);
    pd->setValue("aiCreated", marks);
}

void LdcMcp::unmark(const QList<quint32> &functions, const QStringList &songs)
{
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonObject marks = pd->value("aiCreated").toObject();
    QJsonObject fm = marks.value("functions").toObject(), sm = marks.value("songs").toObject();
    bool changed = false;
    for (quint32 id : functions)
        if (fm.contains(QString::number(id)))
        {
            fm.remove(QString::number(id));
            changed = true;
        }
    for (const QString &s : songs)
        if (sm.contains(s))
        {
            sm.remove(s);
            changed = true;
        }
    if (!changed)
        return;
    marks.insert("functions", fm);
    marks.insert("songs", sm);
    pd->setValue("aiCreated", (fm.isEmpty() && sm.isEmpty()) ? QJsonValue() : QJsonValue(marks));
}

bool LdcMcp::isAiCreated(quint32 function) const
{
    return LdcProjectData::forDoc(m_doc)->value("aiCreated").toObject().value("functions").toObject().contains(QString::number(function));
}

void LdcMcp::slotFunctionRemoved(quint32 id)
{
    // beim Laden/Leeren des Projekts kommen die Markierungen ohnehin neu (bzw. gar nicht) aus der Projektdatei
    if (m_doc->loadStatus() != Doc::Loaded)
        return;
    if (isAiCreated(id))
        unmark({ id }, {});
    for (auto it = m_writeSessions.begin(); it != m_writeSessions.end(); ++it)
        it.value().created.remove(id);
}

void LdcMcp::humanEdited(const QString &method, const QJsonObject &params)
{
    static const QSet<QString> edits = { "scene.values.set", "scene.capture", "function.rename", "function.speed.set", "chaser.steps.set",
                                         "collection.update", "efx.update", "matrix.update", "sequence.capture", "sequence.fixtures.add" };
    if (!edits.contains(method) || !params.contains("id"))
        return;
    const quint32 id = quint32(params.value("id").toInteger(-1));
    if (isAiCreated(id))
        unmark({ id }, {});
}

/*********************************************************************
 * Rückgängig
 *********************************************************************/

QJsonObject LdcMcp::undoEntry(int id, QString &errCode, QString &errMsg)
{
    int idx = -1;
    for (int i = 0; i < m_changes.size(); i++)
        if (m_changes.at(i).id == id)
            idx = i;
    if (idx < 0)
    {
        errCode = "notfound"; errMsg = "Eintrag nicht gefunden";
        return QJsonObject();
    }
    ChangeEntry &e = m_changes[idx];
    if (e.undone)
    {
        errCode = "invalid"; errMsg = "Schon zurückgenommen";
        return QJsonObject();
    }
    if (!e.undoable)
    {
        errCode = "invalid"; errMsg = "Diese Änderung lässt sich nicht einzeln zurücknehmen – nur die ganze Sitzung";
        return QJsonObject();
    }
    // Aufrufe mit Techniker-Rechten (wie die KI selbst – nichts darüber hinaus)
    auto call = [&](const QString &method, const QJsonObject &p) {
        QString ec, em;
        const QJsonValue v = m_api->callInternal(LdcAuth::Technician, QStringLiteral("KI rückgängig"), method, p, ec, em);
        if (!ec.isEmpty())
            qWarning().noquote() << "LightDeck MCP undo:" << method << em;
        return ec.isEmpty() ? v : QJsonValue();
    };
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QStringList kept;
    const QJsonObject u = e.undo;
    const QString savedSession = m_curSession, savedClient = m_curClient;

    // 1. Lieder: Eintrag vorher wiederherstellen (bzw. entfernen) und neu abbilden
    QJsonArray songs = pd->value("songs").toArray();
    bool songsChanged = false;
    QList<QJsonObject> rematerialize;
    auto fnsOf = [](const QJsonObject &s) {
        QList<quint32> out;
        if (s.value("chaser").isDouble())
            out.append(quint32(s.value("chaser").toInteger()));
        for (const QJsonValue &pv : s.value("parts").toArray())
            for (const char *k : { "scene", "coll" })
                if (pv.toObject().value(k).isDouble())
                    out.append(quint32(pv.toObject().value(k).toInteger()));
        return out;
    };
    QList<quint32> songOwned;   // Funktionen angelegter Lieder, die jetzt wegfallen (auch später neu berechnete Teile)
    for (const QJsonValue &v : u.value("songs").toArray())
    {
        const QString sid = v.toObject().value("id").toString();
        const QJsonValue before = v.toObject().value("before");
        int at = -1;
        for (int i = 0; i < songs.size(); i++)
            if (songs.at(i).toObject().value("id").toString() == sid)
                at = i;
        if (before.isObject())
        {
            if (at >= 0) songs.replace(at, before); else songs.append(before);
            rematerialize.append(before.toObject());
        }
        else if (at >= 0)
        {
            songOwned.append(fnsOf(songs.at(at).toObject()));
            songs.removeAt(at);
        }
        songsChanged = true;
    }
    if (songsChanged)
        pd->setValue("songs", songs);
    for (QJsonObject s : rematerialize)
    {
        bool changed = false;
        QString err;
        m_curSession = e.session;   // neu berechnete Teil-Szenen eines KI-Lieds gehören weiter zu dessen Eintrag (Markierung)
        const QList<quint32> had = fnsOf(s);
        if (materializeSong(s, changed, err) && changed)
        {
            const QJsonObject songMark = pd->value("aiCreated").toObject().value("songs").toObject().value(s.value("id").toString()).toObject();
            QList<quint32> fresh;
            for (quint32 id : fnsOf(s))
                if (!had.contains(id))
                    fresh.append(id);
            if (!songMark.isEmpty())
                markCreated(fresh, {}, songMark.value("entry").toInt());
            QJsonArray list = pd->value("songs").toArray();
            for (int i = 0; i < list.size(); i++)
                if (list.at(i).toObject().value("id") == s.value("id"))
                    list.replace(i, s);
            pd->setValue("songs", list);
        }
    }
    m_curSession = savedSession;
    m_curClient = savedClient;

    // 2. Szenen: Werte, Name, Ordner wie vorher
    for (const QJsonValue &v : u.value("scenes").toArray())
    {
        const QJsonObject b = v.toObject();
        const quint32 sid = quint32(b.value("id").toInteger(-1));
        if (m_doc->function(sid) == nullptr)
            continue;
        const QJsonObject now = call("scene.get", QJsonObject{ { "id", qint64(sid) } }).toObject();
        QHash<QString, int> want;
        for (const QJsonValue &x : b.value("values").toArray())
            want.insert(QString("%1:%2").arg(x.toObject().value("fixture").toInteger()).arg(x.toObject().value("channel").toInteger()),
                        x.toObject().value("value").toInt());
        QJsonArray diff;
        QSet<QString> have;
        for (const QJsonValue &x : now.value("values").toArray())
        {
            const QJsonObject o = x.toObject();
            const QString k = QString("%1:%2").arg(o.value("fixture").toInteger()).arg(o.value("channel").toInteger());
            have.insert(k);
            if (!want.contains(k))
                diff.append(QJsonObject{ { "fixture", o.value("fixture") }, { "channel", o.value("channel") }, { "value", QJsonValue() } });
            else if (want.value(k) != o.value("value").toInt())
                diff.append(QJsonObject{ { "fixture", o.value("fixture") }, { "channel", o.value("channel") }, { "value", want.value(k) } });
        }
        for (auto it = want.constBegin(); it != want.constEnd(); ++it)
            if (!have.contains(it.key()))
                diff.append(QJsonObject{ { "fixture", it.key().section(':', 0, 0).toInt() }, { "channel", it.key().section(':', 1, 1).toInt() },
                                         { "value", it.value() } });
        QJsonObject p{ { "id", qint64(sid) }, { "values", diff } };
        if (b.contains("groups"))
            p.insert("groups", b.value("groups"));
        if (!diff.isEmpty() || b.contains("groups"))
            call("scene.values.set", p);
        if (b.contains("name") && m_doc->function(sid)->name() != b.value("name").toString())
            call("function.rename", QJsonObject{ { "id", qint64(sid) }, { "name", b.value("name") } });
        if (b.contains("path"))
            call("function.path.set", QJsonObject{ { "id", qint64(sid) }, { "path", b.value("path") } });
        if (b.contains("fadeIn"))
            call("function.speed.set", QJsonObject{ { "id", qint64(sid) }, { "fadeIn", b.value("fadeIn") }, { "fadeOut", b.value("fadeOut") } });
    }
    // Lieder, deren Basis zurückgesetzt wurde: Teile neu berechnen
    for (const QJsonValue &v : u.value("rebase").toArray())
    {
        QJsonArray list = pd->value("songs").toArray();
        for (int i = 0; i < list.size(); i++)
        {
            QJsonObject s = list.at(i).toObject();
            if (s.value("id").toString() != v.toString())
                continue;
            bool changed = false;
            QString err;
            if (materializeSong(s, changed, err) && changed)
            {
                list.replace(i, s);
                pd->setValue("songs", list);
            }
        }
    }

    // 3. Namen und Ordner
    for (const QJsonValue &v : u.value("renamed").toArray())
    {
        const quint32 fid = quint32(v.toObject().value("id").toInteger(-1));
        if (m_doc->function(fid) != nullptr && m_doc->function(fid)->name() != v.toObject().value("name").toString())
            call("function.rename", QJsonObject{ { "id", qint64(fid) }, { "name", v.toObject().value("name") } });
    }
    for (const QJsonValue &v : u.value("moved").toArray())
    {
        const quint32 fid = quint32(v.toObject().value("id").toInteger(-1));
        if (m_doc->function(fid) != nullptr)
            call("function.path.set", QJsonObject{ { "id", qint64(fid) }, { "path", v.toObject().value("path") } });
    }

    // 4. Planer: Plan vergessen, gemerkte Zuordnungen wie vorher
    if (u.contains("plan"))
    {
        QJsonArray plans = pd->value("servicePlans").toArray();
        for (int i = plans.size() - 1; i >= 0; i--)
            if (plans.at(i).toObject().value("id").toString() == u.value("plan").toString())
                plans.removeAt(i);
        pd->setValue("servicePlans", plans);
        pd->setValue("songMoods", u.value("moodsBefore"));
    }

    // 5. Angelegtes löschen – nur mit der Markierung genau dieses Eintrags und nur, wenn kein Lied es noch braucht
    QSet<qint64> stillUsed;
    for (const QJsonValue &sv : pd->value("songs").toArray())
    {
        const QJsonObject s = sv.toObject();
        for (const char *k : { "base", "chaser" })
            if (s.value(k).isDouble())
                stillUsed.insert(s.value(k).toInteger());
        for (const QJsonValue &pv : s.value("parts").toArray())
            for (const char *k : { "scene", "coll" })
                if (pv.toObject().value(k).isDouble())
                    stillUsed.insert(pv.toObject().value(k).toInteger());
    }
    QList<quint32> removedMarks;
    const QJsonObject marksNow = pd->value("aiCreated").toObject().value("functions").toObject();
    QList<QPair<quint32, QString>> candidates;   // Funktion, erwartete Art ("" = Lied-Funktion: Markierung derselben Sitzung genügt)
    for (const QJsonValue &v : u.value("created").toArray())
        candidates.append({ quint32(v.toObject().value("id").toInteger(-1)), v.toObject().value("type").toString() });
    for (quint32 id : songOwned)
        candidates.append({ id, QString() });
    QSet<quint32> done;
    for (const auto &c : candidates)
    {
        const quint32 fid = c.first;
        const Function *f = m_doc->function(fid);
        if (f == nullptr || done.contains(fid))
            continue;
        done.insert(fid);
        const QJsonObject mark = marksNow.value(QString::number(fid)).toObject();
        const bool own = mark.value("session").toString() == e.session
                         && (c.second.isEmpty() || (f->typeString() == c.second && mark.value("entry").toInt(-1) == e.id));
        if (!own)
        {
            kept.append(f->name());
            continue;
        }
        if (stillUsed.contains(fid))
            continue;
        call("function.delete", QJsonObject{ { "id", qint64(fid) } });
        removedMarks.append(fid);
    }
    for (const QJsonValue &v : u.value("groups").toArray())
    {
        const FixtureGroup *g = m_doc->fixtureGroup(quint32(v.toObject().value("id").toInteger(-1)));
        if (g != nullptr && g->name() == v.toObject().value("name").toString())
            call("group.delete", QJsonObject{ { "id", v.toObject().value("id") } });
        else if (g != nullptr)
            kept.append(g->name());
    }
    for (const QJsonValue &v : u.value("palettes").toArray())
    {
        const QLCPalette *p = m_doc->palette(quint32(v.toObject().value("id").toInteger(-1)));
        if (p != nullptr && p->name() == v.toObject().value("name").toString())
            call("palette.delete", QJsonObject{ { "id", v.toObject().value("id") } });
        else if (p != nullptr)
            kept.append(p->name());
    }
    QStringList songIds;
    for (const QJsonValue &v : u.value("songs").toArray())
        if (!v.toObject().value("before").isObject())
            songIds.append(v.toObject().value("id").toString());
    unmark(removedMarks, songIds);

    e.undone = true;
    if (!kept.isEmpty())
        e.note = QString("Behalten (inzwischen von Hand geändert oder übernommen): %1").arg(kept.join(", "));
    m_api->addLog(QStringLiteral("KI rückgängig"), "mcp", QString(), "mcp.changes.undo", e.summary);
    notifyChange(e, "undo");
    return e.json();
}

QJsonObject LdcMcp::revertSession(const QString &session, QString &errCode, QString &errMsg)
{
    if (!m_writeSessions.contains(session) || m_writeSessions.value(session).backup.isEmpty())
    {
        errCode = "notfound"; errMsg = "Zu dieser Sitzung gibt es keine Sicherung";
        return QJsonObject();
    }
    WriteSession &ws = m_writeSessions[session];
    QString ec, em;
    const QJsonObject b = m_api->callInternal(LdcAuth::Admin, QStringLiteral("KI rückgängig"), "system.backups.get",
                                              QJsonObject{ { "name", ws.backup } }, ec, em).toObject();
    const QString xml = b.value("current").toObject().value("xml").toString();
    if (!ec.isEmpty() || xml.isEmpty())
    {
        errCode = "failed"; errMsg = "Die Sicherung vor der KI-Sitzung ließ sich nicht lesen";
        return QJsonObject();
    }
    m_api->callInternal(LdcAuth::Admin, QStringLiteral("KI rückgängig"), "project.import", QJsonObject{ { "xml", xml } }, ec, em);
    if (!ec.isEmpty())
    {
        errCode = "failed"; errMsg = em;
        return QJsonObject();
    }
    ws.reverted = true;
    int n = 0;
    for (ChangeEntry &e : m_changes)
        if (e.session == session && !e.undone)
        {
            e.undone = true;
            n++;
        }
    m_api->addLog(QStringLiteral("KI rückgängig"), "mcp", QString(), "mcp.session.revert", ws.backup);
    ChangeEntry info;
    info.summary = QString("Sitzung zurückgenommen (%1 Änderungen)").arg(n);
    info.session = session;
    info.undone = true;
    notifyChange(info, "revert");
    return QJsonObject{ { "session", session }, { "backup", ws.backup }, { "undone", n }, { "loading", true } };
}
