/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_history.cpp – Änderungs-Verlauf (history.list) und Unterschiede zu einer Projekt-Version (project.version.diff)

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

// Konzept: Ticket „Paket 4: Projekt-Vorlagen teilen und Änderungs-Verlauf“ (lightdeck/docs/KONZEPT-IDEEN-3.md, Nr. 12).
// Gesammelt wird im Server nach jeder erfolgreichen Schreib-Methode der API v2 (handleMessage, callInternal für die KI), nur aus
// einer festen Liste (keine Live-Bedienung wie Starten, Regler, Ablauf weiter). Gespeichert werden Bereich, Aktion, Name und
// Anzahl – nie Parameter (keine PINs, Schlüssel, Passwörter). Speicher: ldchistory.cpp.

#include <QCryptographicHash>
#include <QXmlStreamReader>
#include <QXmlStreamWriter>
#include <QJsonDocument>
#include <QJsonArray>
#include <QJsonObject>
#include <QFileInfo>
#include <QFile>
#include <QDir>
#include <QSet>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "channelsgroup.h"
#include "qlcpalette.h"
#include "function.h"

namespace
{
QString functionArea(int type)
{
    switch (type)
    {
        case Function::SceneType: return QStringLiteral("scene");
        case Function::ChaserType: return QStringLiteral("cue");
        case Function::SequenceType: return QStringLiteral("sequence");
        case Function::EFXType: return QStringLiteral("efx");
        case Function::RGBMatrixType: return QStringLiteral("matrix");
        case Function::CollectionType: return QStringLiteral("collection");
        case Function::ShowType: return QStringLiteral("show");
        case Function::ScriptType: return QStringLiteral("script");
        case Function::AudioType: case Function::VideoType: return QStringLiteral("media");
        default: return QStringLiteral("function");
    }
}

/** Einträge eines Arrays von Objekten mit "id" vergleichen: neu, entfernt, geändert (Namen aus field) */
void diffById(const QJsonArray &before, const QJsonArray &after, const QString &field,
              QStringList &added, QStringList &removed, QStringList &changed)
{
    QHash<QString, QJsonObject> old;
    for (const QJsonValue &v : before)
        old.insert(v.toObject().value("id").toVariant().toString(), v.toObject());
    QSet<QString> seen;
    for (const QJsonValue &v : after)
    {
        const QJsonObject o = v.toObject();
        const QString id = o.value("id").toVariant().toString();
        seen.insert(id);
        if (!old.contains(id))
            added.append(o.value(field).toString());
        else if (old.value(id) != o)
            changed.append(o.value(field).toString());
    }
    for (auto it = old.constBegin(); it != old.constEnd(); ++it)
        if (!seen.contains(it.key()))
            removed.append(it.value().value(field).toString());
}

/** Inhalt eines Elements als Prüfwert (gleich serialisiert für Datei und laufendes Projekt) */
QByteArray elementHash(QXmlStreamReader &r, QString *name)
{
    QByteArray buf;
    QXmlStreamWriter w(&buf);
    int depth = 0;
    QString lastTag;
    do
    {
        if (r.isStartElement())
        {
            w.writeStartElement(r.name().toString());
            w.writeAttributes(r.attributes());
            lastTag = r.name().toString();
            depth++;
        }
        else if (r.isEndElement())
        {
            w.writeEndElement();
            depth--;
        }
        else if (r.isCharacters() && !r.isWhitespace())
        {
            if (name && depth == 2 && lastTag == QLatin1String("Name") && name->isEmpty())
                *name = r.text().toString();
            w.writeCharacters(r.text().toString());
        }
        if (depth == 0)
            break;
        r.readNext();
    } while (!r.atEnd());
    return QCryptographicHash::hash(buf, QCryptographicHash::Md5);
}

struct ProjectIndex
{
    QHash<QString, QPair<QString, QByteArray>> functions, fixtures;   ///< ID → (Name, Prüfwert)
    QJsonObject extra;
    bool ok = false;
};

ProjectIndex indexProject(const QByteArray &xml)
{
    ProjectIndex p;
    QXmlStreamReader r(xml);
    if (!r.readNextStartElement() || r.name() != QLatin1String("Workspace"))
        return p;
    int guard = 0;
    while (r.readNextStartElement())
    {
        if (r.name() == QLatin1String("Engine"))
        {
            while (r.readNextStartElement())
            {
                if (++guard > 400000)
                    return p;
                if (r.name() == QLatin1String("Function"))
                {
                    const QString id = r.attributes().value("ID").toString(), name = r.attributes().value("Name").toString();
                    p.functions.insert(id, qMakePair(name, elementHash(r, nullptr)));
                }
                else if (r.name() == QLatin1String("Fixture"))
                {
                    QString name;
                    // ID steht als Kind-Element; Name und Inhalt zusammen als Schlüssel reicht für „geändert?“
                    const QByteArray h = elementHash(r, &name);
                    p.fixtures.insert(name + QLatin1Char('\n') + QString::number(p.fixtures.size()), qMakePair(name, h));
                }
                else
                    r.skipCurrentElement();
            }
        }
        else if (r.name() == LdcProjectData::xmlTag())
            p.extra = QJsonDocument::fromJson(r.readElementText().toUtf8()).object();
        else
            r.skipCurrentElement();
    }
    p.ok = !r.hasError();
    return p;
}

QJsonObject compareMaps(const QHash<QString, QPair<QString, QByteArray>> &now, const QHash<QString, QPair<QString, QByteArray>> &then,
                        bool byName)
{
    // byName (Lampen): Zuordnung nach Name, denn IDs stehen nicht als Attribut in der Datei
    QStringList back, lost, changed;
    QHash<QString, QByteArray> a, b;
    for (auto it = now.constBegin(); it != now.constEnd(); ++it)
        a.insert(byName ? it.value().first : it.key() + QLatin1Char('\n') + it.value().first, it.value().second);
    for (auto it = then.constBegin(); it != then.constEnd(); ++it)
        b.insert(byName ? it.value().first : it.key() + QLatin1Char('\n') + it.value().first, it.value().second);
    auto nameOf = [byName](const QString &k) { return byName ? k : k.section(QLatin1Char('\n'), 1); };
    for (auto it = b.constBegin(); it != b.constEnd(); ++it)
    {
        if (!a.contains(it.key()))
            back.append(nameOf(it.key()));
        else if (a.value(it.key()) != it.value())
            changed.append(nameOf(it.key()));
    }
    for (auto it = a.constBegin(); it != a.constEnd(); ++it)
        if (!b.contains(it.key()))
            lost.append(nameOf(it.key()));
    auto sample = [](QStringList l) { l.sort(Qt::CaseInsensitive); return QJsonArray::fromStringList(l.mid(0, 8)); };
    return QJsonObject{ { "back", back.size() }, { "lost", lost.size() }, { "changed", changed.size() },
                        { "backNames", sample(back) }, { "lostNames", sample(lost) }, { "changedNames", sample(changed) } };
}
}

/*********************************************************************
 * Gerät aus dem Browser-Kennzeichen (nur grob, für den Verlauf)
 *********************************************************************/

QString LdcApi::deviceFromUserAgent(const QString &ua)
{
    if (ua.isEmpty())
        return QString();
    if (ua.contains("iPad") || (ua.contains("Macintosh") && ua.contains("Mobile")))
        return QStringLiteral("iPad");
    if (ua.contains("iPhone"))
        return QStringLiteral("iPhone");
    if (ua.contains("Android"))
        return ua.contains("Mobile") ? QStringLiteral("Android-Handy") : QStringLiteral("Android-Tablet");
    if (ua.contains("Windows"))
        return QStringLiteral("Windows-PC");
    if (ua.contains("Macintosh"))
        return QStringLiteral("Mac");
    if (ua.contains("CrOS"))
        return QStringLiteral("Chromebook");
    if (ua.contains("Linux"))
        return QStringLiteral("Linux-PC");
    if (ua.startsWith("node") || ua.contains("undici"))
        return QStringLiteral("Skript");
    return QStringLiteral("Browser");
}

/*********************************************************************
 * Verlauf: vorher merken, nachher eintragen
 *********************************************************************/

bool LdcApi::historyTracked(const QString &method)
{
    static const QSet<QString> tracked = {
        "scene.create", "scene.values.set", "scene.capture", "function.rename", "function.duplicate", "function.delete",
        "function.speed.set", "function.path.set", "sequence.create", "sequence.capture", "sequence.fixtures.add", "chaser.create",
        "chaser.steps.set", "collection.create", "collection.update", "efx.create", "efx.update", "matrix.create", "matrix.update",
        "matrix.custom.store", "matrix.custom.delete", "show.create", "show.set", "script.create", "script.set", "audio.create",
        "video.create", "media.delete",
        "fixture.add", "fixture.update", "fixture.channels.set", "fixture.remove", "fixture.replace", "fixture.replace.undo",
        "fixture.duplicate", "fixture.pool", "group.create", "group.update", "group.layout", "group.delete",
        "chgroup.create", "chgroup.update", "chgroup.delete", "palette.create", "palette.update", "palette.delete",
        "project.save", "project.open", "project.new", "project.import", "project.merge", "project.undo", "project.redo",
        "project.companion.restore", "project.version.restore", "project.startup.set", "project.autostart.set", "project.autosave.set",
        "project.extra.set", "emergency.set",
        "library.definition.store", "library.definition.install", "library.definition.project", "library.definition.merge",
        "library.definition.update", "library.definition.undo", "library.definition.delete", "library.definition.rename",
        "library.songs.put", "library.songs.rename", "library.songs.delete",
        "remote.create", "remote.regenerate", "remote.delete",
        "auth.users.add", "auth.users.remove", "auth.pin.set", "auth.guest.set",
        "smarthome.pair", "smarthome.forget", "smarthome.area.set", "smarthome.lamps.create", "smarthome.enable",
        "keypad.set", "ui.defaults.set", "engine.grandMaster.mode", "health.service.set", "planner.churchtools.settings.set",
        "mcp.settings.set", "mcp.key.create", "mcp.key.revoke", "mcp.changes.undo", "mcp.session.revert",
        "system.restore", "system.backups.settings", "https.enable" };
    return tracked.contains(method) || (method.startsWith("io.") && method.endsWith(".set")) || method == "io.universe.add"
           || method == "io.universe.remove" || method == "io.output.add" || method == "io.output.remove";
}

LdcApi::HistoryBefore LdcApi::historyBefore(const QString &method, const QJsonObject &params)
{
    HistoryBefore b;
    if (!historyTracked(method))
        return b;
    b.tracked = true;
    if (method == "project.save")
        b.project = QFileInfo(currentProjectPath()).completeBaseName();
    const quint32 id = quint32(params.value("id").toInteger(-1));
    if (method.startsWith("fixture."))
    {
        if (const Fixture *fx = m_doc->fixture(id))
            b.name = fx->name();
    }
    else if (method.startsWith("group."))
    {
        if (const FixtureGroup *g = m_doc->fixtureGroup(id))
            b.name = g->name();
    }
    else if (method.startsWith("chgroup."))
    {
        if (const ChannelsGroup *g = m_doc->channelsGroup(id))
            b.name = g->name();
    }
    else if (method.startsWith("palette."))
    {
        if (const QLCPalette *p = m_doc->palette(id))
            b.name = p->name();
    }
    else if (const Function *f = params.contains("id") ? m_doc->function(id) : nullptr)
    {
        b.name = f->name();
        b.area = functionArea(f->type());
    }
    if (method == "project.extra.set")
    {
        const QString key = params.value("key").toString();
        if (key == "songs" || key == "layouts" || key == "servicePlans")
            b.extraOld = LdcProjectData::forDoc(m_doc)->value(key);
    }
    return b;
}

void LdcApi::historyRecord(const Client &c, const QString &method, const QJsonObject &params, const QJsonValue &result,
                           const HistoryBefore &b)
{
    if (!b.tracked)
        return;
    const QJsonObject r = result.toObject();
    LdcHistory::Entry e;
    e.user = c.user;
    e.role = roleName(c.role);
    e.device = c.device;
    e.project = QFileInfo(currentProjectPath()).completeBaseName();
    e.name = b.name;
    e.area = b.area;
    e.act = QStringLiteral("changed");
    const QString prefix = method.section('.', 0, 0);
    auto fnFromResult = [&]() -> const Function * {
        return r.contains("id") ? m_doc->function(quint32(r.value("id").toInteger(-1))) : nullptr;
    };
    auto count = [&](const char *key) { return r.value(QLatin1String(key)).toArray().size(); };

    if (method.endsWith(".create") && QStringList{ "scene", "sequence", "chaser", "collection", "efx", "matrix", "show", "script",
                                                   "audio", "video" }.contains(prefix))
    {
        const Function *f = fnFromResult();
        e.act = QStringLiteral("created");
        e.area = f ? functionArea(f->type()) : prefix == "chaser" ? QStringLiteral("cue") : prefix;
        e.name = f ? f->name() : params.value("name").toString();
    }
    else if (method == "function.duplicate")
    {
        e.act = QStringLiteral("duplicated");
        if (const Function *f = fnFromResult())
            e.to = f->name();
    }
    else if (method == "function.rename")
    {
        e.act = QStringLiteral("renamed");
        if (const Function *f = m_doc->function(quint32(params.value("id").toInteger(-1))))
            e.to = f->name();
    }
    else if (method == "function.delete" || method == "media.delete")
    {
        e.act = QStringLiteral("deleted");
        if (method == "media.delete")
        {
            e.area = QStringLiteral("media");
            e.name = params.value("name").toString();
        }
    }
    else if (prefix == "fixture")
    {
        e.area = QStringLiteral("fixture");
        if (method == "fixture.add")
        {
            e.act = QStringLiteral("added");
            e.n = count("fixtures");
            e.name = e.n == 1 ? r.value("fixtures").toArray().first().toObject().value("name").toString() : params.value("name").toString();
        }
        else if (method == "fixture.remove")
            e.act = QStringLiteral("deleted");
        else if (method == "fixture.duplicate")
        {
            e.act = QStringLiteral("duplicated");
            e.n = count("fixtures");
        }
        else if (method == "fixture.pool")
        {
            e.act = QStringLiteral("pooled");
            e.n = count("fixtures");
        }
        else if (method == "fixture.replace")
            e.act = QStringLiteral("replaced");
        else if (method == "fixture.replace.undo")
            e.act = QStringLiteral("undo");
    }
    else if (prefix == "group" || prefix == "chgroup" || prefix == "palette")
    {
        e.area = prefix;
        if (method.endsWith(".create"))
        {
            e.act = QStringLiteral("created");
            e.name = r.value("name").toString().isEmpty() ? params.value("name").toString() : r.value("name").toString();
        }
        else if (method.endsWith(".delete"))
            e.act = QStringLiteral("deleted");
    }
    else if (prefix == "project" && method != "project.extra.set")
    {
        e.area = QStringLiteral("project");
        e.name = e.project;
        if (method == "project.save")
        {
            e.act = QStringLiteral("saved");
            // bisher ohne Namen: die Änderungen davor gehören jetzt zu diesem Projekt
            if (b.project.isEmpty() && !e.project.isEmpty())
                m_history.adopt(e.project);
        }
        else if (method == "project.open")
        {
            e.act = QStringLiteral("opened");
            e.to = params.value("version").toString();
        }
        else if (method == "project.new")
            e.act = QStringLiteral("new");
        else if (method == "project.import")
            e.act = QStringLiteral("imported");
        else if (method == "project.merge")
        {
            e.act = QStringLiteral("merged");
            int n = 0;
            for (const char *k : { "fixtures", "functions", "groups", "palettes" })
                for (const QJsonValue &v : r.value(QLatin1String(k)).toArray())
                    n += v.toObject().value("reused").toBool() ? 0 : 1;
            e.n = n;
            e.to = params.value("templateTitle").toString().left(120);
        }
        else if (method == "project.undo" || method == "project.redo")
            e.act = method.mid(8);
        else if (method == "project.version.restore" || method == "project.companion.restore")
        {
            e.act = QStringLiteral("restored");
            e.to = params.value("version").toString();
        }
        else
        {
            e.area = QStringLiteral("settings");
            e.name = method;
        }
    }
    else if (method == "project.extra.set")
    {
        const QString key = params.value("key").toString();
        static const QHash<QString, QPair<QString, QString>> keyed = {
            { "songs", { "song", "title" } }, { "layouts", { "layout", "name" } }, { "servicePlans", { "plan", "name" } } };
        if (keyed.contains(key))
        {
            e.area = keyed.value(key).first;
            QStringList added, removed, changed;
            diffById(b.extraOld.toArray(), params.value("value").toArray(), keyed.value(key).second, added, removed, changed);
            if (added.size() + removed.size() + changed.size() == 0)
                return;
            if (added.size() == 1 && removed.isEmpty())
            {
                e.act = QStringLiteral("created");
                e.name = added.first();
            }
            else if (removed.size() == 1 && added.isEmpty())
            {
                e.act = QStringLiteral("deleted");
                e.name = removed.first();
            }
            else if (added.isEmpty() && removed.isEmpty())
            {
                e.name = changed.size() == 1 ? changed.first() : QString();
                e.n = changed.size() > 1 ? changed.size() : 0;
            }
            else
                e.n = added.size() + removed.size() + changed.size();
        }
        else if (key == "simulator")
            e.area = QStringLiteral("room");
        else
        {
            e.area = QStringLiteral("settings");
            e.name = key.left(64);
        }
    }
    else if (prefix == "library")
    {
        e.area = QStringLiteral("library");
        e.name = params.value("name").toString().left(120);
        if (e.name.isEmpty())
            e.name = (params.value("manufacturer").toString() + " " + params.value("model").toString()).trimmed().left(120);
        if (method.endsWith(".delete"))
            e.act = QStringLiteral("deleted");
        else if (method.endsWith(".rename"))
            e.act = QStringLiteral("renamed");
        else if (method.endsWith(".put") || method.endsWith(".install") || method.endsWith(".store") || method.endsWith(".project"))
            e.act = QStringLiteral("added");
    }
    else if (prefix == "remote")
    {
        e.area = QStringLiteral("remote");
        e.act = method == "remote.create" ? QStringLiteral("created") : method == "remote.delete" ? QStringLiteral("deleted") : e.act;
    }
    else if (prefix == "io")
        e.area = QStringLiteral("outputs");
    else if (prefix == "auth")
        e.area = QStringLiteral("access");
    else if (prefix == "smarthome")
        e.area = QStringLiteral("smarthome");
    else if (prefix == "emergency")
        e.area = QStringLiteral("emergency");
    else
    {
        e.area = QStringLiteral("settings");
        e.name = method;
    }
    if (e.area.isEmpty())
        e.area = QStringLiteral("function");
    m_history.add(e);
}

/*********************************************************************
 * history.list, project.version.diff
 *********************************************************************/

QJsonValue LdcApi::dispatchHistory(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    if (method == "history.list")
    {
        LdcHistory::Filter f;
        const QString current = QFileInfo(currentProjectPath()).completeBaseName();
        f.project = params.contains("project") ? params.value("project").toString().left(80) : current;
        f.area = params.value("area").toString().left(30);
        f.device = params.value("device").toString().left(60);
        f.user = params.value("user").toString().left(80);
        f.query = params.value("q").toString().left(100);
        f.limit = int(qBound(qint64(1), params.value("limit").toInteger(200), qint64(500)));
        if (params.value("since").isDouble())
            f.sinceMs = params.value("since").toInteger();
        else if (params.value("since").isString())
            f.sinceMs = QDateTime::fromString(params.value("since").toString().left(40), Qt::ISODate).toMSecsSinceEpoch();
        QJsonObject out = m_history.list(f);
        out.insert("project", current);
        return out;
    }
    if (method == "project.version.diff")
    {
        static const QRegularExpression nameRx("^[\\p{L}\\p{N}][\\p{L}\\p{N} ._()-]{0,59}$");
        static const QRegularExpression verRx("^\\d{8}-\\d{6}(-auto)?$");
        const QString name = params.value("name").toString(), version = params.value("version").toString();
        if (!nameRx.match(name).hasMatch() || name.contains("..") || !verRx.match(version).hasMatch())
            return fail("invalid", "Ungültiger Name oder Version");
        QFile f(QDir(projectsDir()).absoluteFilePath(".versions/" + name + "/" + version + ".qxw"));
        if (!f.open(QIODevice::ReadOnly))
            return fail("notfound", "Version nicht gefunden");
        if (f.size() > 64 * 1024 * 1024)
            return fail("invalid", "Die Version ist zu groß für einen Vergleich");
        const ProjectIndex then = indexProject(f.readAll());
        QByteArray xml;
        emit requestProjectXml(xml);
        const ProjectIndex now = indexProject(xml);
        if (!then.ok || !now.ok)
            return fail("failed", "Vergleich nicht möglich");
        // Lieder: nach ID
        QStringList added, removed, changed;
        diffById(now.extra.value("songs").toArray(), then.extra.value("songs").toArray(), "title", added, removed, changed);
        auto sample = [](QStringList l) { l.sort(Qt::CaseInsensitive); return QJsonArray::fromStringList(l.mid(0, 8)); };
        const bool current = QFileInfo(currentProjectPath()).completeBaseName() == name;
        return QJsonObject{ { "name", name }, { "version", version }, { "current", current },
                            { "functions", compareMaps(now.functions, then.functions, false) },
                            { "fixtures", compareMaps(now.fixtures, then.fixtures, true) },
                            { "songs", QJsonObject{ { "back", added.size() }, { "lost", removed.size() }, { "changed", changed.size() },
                                                    { "backNames", sample(added) }, { "lostNames", sample(removed) },
                                                    { "changedNames", sample(changed) } } } };
    }
    return fail("unknown", "Unbekannte Methode " + method);
}
