/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmergeextra.cpp – Teil-Import: LightDeck-Daten (Lieder, Layouts, Pläne, Raum, Licht nach Musik) aus einer Projektdatei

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

// Aufbau der Einträge: js/songs.js / songtransfer.js (Lieder), sim/layouts.js + js/widgets.js (Layouts), js/service.js (Pläne),
// sim/venue.js (Raum), js/audiotrigger.js (Licht nach Musik), js/shows.js (Show-Marker/-Raster/-Spuren), js/notes.js (Notizen).

#include <cmath>
#include <QXmlStreamReader>
#include <QJsonDocument>
#include <QDateTime>
#include <QRandomGenerator>

#include "ldcmergeextra.h"
#include "ldcprojectdata.h"

namespace
{
// Obergrenzen (feindliche Datei): mehr wird nicht gelesen
const int kMaxSongs = 1000, kMaxLayouts = 200, kMaxPlans = 500, kMaxObjects = 2000, kMaxBars = 256;
const int kMaxParts = 500, kMaxPages = 100, kMaxItems = 1000, kMaxIds = 500, kMaxRows = 500, kMaxMeshes = 200;
const QString kSongs = QStringLiteral("songs"), kLayouts = QStringLiteral("layouts"), kPlans = QStringLiteral("servicePlans"),
              kSim = QStringLiteral("simulator"), kAudio = QStringLiteral("audioTriggers");

/** Zahl oder Ziffern-Text als ID (Layouts speichern Funktions-IDs als Text) */
bool numId(const QJsonValue &v, quint32 &out)
{
    if (v.isDouble())
    {
        const double d = v.toDouble();
        if (d < 0 || d >= 4294967295.0 || d != std::floor(d))
            return false;
        out = quint32(d);
        return true;
    }
    if (!v.isString())
        return false;
    const QString s = v.toString();
    if (s.isEmpty() || s.size() > 10)
        return false;
    for (const QChar c : s)
        if (!c.isDigit() || c.unicode() > 127)
            return false;
    bool ok = false;
    const qulonglong x = s.toULongLong(&ok);
    if (!ok || x >= 0xFFFFFFFFull)
        return false;
    out = quint32(x);
    return true;
}

void addId(QList<quint32> &list, const QJsonValue &v)
{
    quint32 id;
    if (numId(v, id) && !list.contains(id))
        list.append(id);
}

QJsonArray capped(const QJsonValue &v, int max)
{
    QJsonArray a = v.toArray();
    while (a.size() > max)
        a.removeLast();
    return a;
}

QJsonArray toJson(const QList<quint32> &ids)
{
    QJsonArray a;
    for (quint32 id : ids)
        a.append(qint64(id));
    return a;
}

QString idOf(const QJsonValue &v)
{
    // IDs der Einträge: Text, kurz, ohne Steuerzeichen
    const QString s = v.toString();
    if (s.isEmpty() || s.size() > 64)
        return QString();
    for (const QChar c : s)
        if (c.isSpace() || c.unicode() < 32)
            return QString();
    return s;
}

QString mode(const QJsonObject &names, const QString &kind, const QString &id)
{
    const QString m = names.value(kind).toObject().value(id).toString();
    return m == QLatin1String("existing") || m == QLatin1String("replace") ? m : QStringLiteral("rename");
}

QString newId(const QString &prefix)
{
    return prefix + QString::number(QDateTime::currentMSecsSinceEpoch(), 36) + QString::number(QRandomGenerator::global()->bounded(1 << 24), 36);
}

QString uniqueName(const QString &name, const QSet<QString> &taken)
{
    if (!taken.contains(name))
        return name;
    for (int n = 2;; n++)
    {
        const QString candidate = QString("%1 (%2)").arg(name.left(110)).arg(n);
        if (!taken.contains(candidate))
            return candidate;
    }
}

/** Verweis umschreiben: Zahl bleibt Zahl, Text bleibt Text; nicht übernommen → null bzw. "" */
QJsonValue mapRef(const QJsonValue &v, const QHash<quint32, quint32> &map)
{
    quint32 id;
    if (numId(v, id) && map.contains(id))
        return v.isString() ? QJsonValue(QString::number(map.value(id))) : QJsonValue(qint64(map.value(id)));
    return v.isString() ? QJsonValue(QString()) : QJsonValue(QJsonValue::Null);
}

QJsonArray mapRefs(const QJsonValue &v, const QHash<quint32, quint32> &map)
{
    QJsonArray out;
    for (const QJsonValue &x : capped(v, kMaxIds))
    {
        const QJsonValue m = mapRef(x, map);
        if (!m.isNull() && !(m.isString() && m.toString().isEmpty()))
            out.append(m);
    }
    return out;
}

QJsonObject scrub(const QJsonValue &v)
{
    return LdcProjectData::scrubSecrets(v).toObject();
}

/********************************************************************* Verweise je Art */

void songRefs(const QJsonObject &s, LdcMergeExtra::Refs &r)
{
    addId(r.functions, s.value("base"));
    addId(r.functions, s.value("chaser"));
    for (const QJsonValue &pv : capped(s.value("parts"), kMaxParts))
    {
        const QJsonObject p = pv.toObject();
        addId(r.functions, p.value("scene"));
        addId(r.functions, p.value("coll"));
        for (const QJsonValue &e : capped(p.value("effects"), kMaxIds))
            addId(r.functions, e);
        const QJsonObject ch = p.value("changes").toObject();
        for (const char *k : { "colors", "energies", "chans" })
            for (const QJsonValue &cv : capped(ch.value(QLatin1String(k)), kMaxIds))
            {
                const QJsonObject c = cv.toObject();
                if (!c.value("group").isNull() && !c.value("group").isUndefined())
                    addId(r.groups, c.value("group"));
                else
                    for (const QJsonValue &f : capped(c.value("fixtures"), kMaxIds))
                        addId(r.fixtures, f);
            }
    }
}

void layoutRefs(const QJsonObject &l, LdcMergeExtra::Refs &r)
{
    for (const QJsonValue &pv : capped(l.value("pages"), kMaxPages))
        for (const QJsonValue &iv : capped(pv.toObject().value("items"), kMaxItems))
        {
            const QJsonObject it = iv.toObject();
            addId(r.functions, it.value("fn"));
            for (const QJsonValue &x : capped(it.value("fns"), kMaxIds))
                addId(r.functions, x);
            for (const QJsonValue &x : capped(it.value("fixtures"), kMaxIds))
                addId(r.fixtures, x);
            for (const QJsonValue &x : capped(it.value("groups"), kMaxIds))
                addId(r.groups, x);
            if (it.value("type").toString() == QLatin1String("fader") && it.value("kind").toString() == QLatin1String("channels"))
                addId(r.chgroups, it.value("chgroup"));
        }
}

QList<quint32> planFunctions(const QJsonObject &p)
{
    QList<quint32> out;
    addId(out, p.value("chaser"));
    for (const QJsonValue &rv : capped(p.value("rows"), kMaxRows))
        addId(out, rv.toObject().value("mood"));
    return out;
}

/** Lieder, deren Lied-Ablauf in den Funktionen eines Plans vorkommt */
QStringList planSongs(const QJsonObject &src, const QList<quint32> &fnList)
{
    const QSet<quint32> fnClosure(fnList.begin(), fnList.end());
    QStringList out;
    for (const QJsonValue &sv : capped(src.value(kSongs), kMaxSongs))
    {
        quint32 ch;
        const QString id = idOf(sv.toObject().value("id"));
        if (!id.isEmpty() && numId(sv.toObject().value("chaser"), ch) && fnClosure.contains(ch) && !out.contains(id))
            out.append(id);
    }
    return out;
}

QJsonArray bars(const QJsonObject &src)
{
    return capped(src.value(kAudio).toObject().value("bars"), kMaxBars);
}

QJsonArray objects(const QJsonObject &src)
{
    return capped(src.value(kSim).toObject().value("venue").toObject().value("objects"), kMaxObjects);
}

/** Eintrag mit dieser ID in einer Liste von Objekten (Index oder -1) */
int indexOf(const QJsonArray &list, const QString &id)
{
    for (int i = 0; i < list.size(); i++)
        if (list.at(i).toObject().value("id").toString() == id)
            return i;
    return -1;
}

QString songKey(const QString &title)
{
    return title.trimmed().toLower();
}

/** gleichnamiger Eintrag im Projekt (Lieder: Titel ohne Groß-/Kleinschreibung) */
int clashIndex(const QJsonArray &list, const QString &field, const QString &name, bool fold)
{
    for (int i = 0; i < list.size(); i++)
    {
        const QString n = list.at(i).toObject().value(field).toString();
        if (fold ? songKey(n) == songKey(name) : n == name)
            return i;
    }
    return -1;
}

/********************************************************************* Umschreiben */

QJsonObject remapSong(const QJsonObject &from, const LdcMergeExtra::Maps &m)
{
    QJsonObject s = scrub(from);
    s.insert("base", mapRef(s.value("base"), m.fn));
    s.insert("chaser", mapRef(s.value("chaser"), m.fn));
    QJsonArray parts;
    QSet<QString> partIds;
    for (const QJsonValue &pv : capped(s.value("parts"), kMaxParts))
    {
        QJsonObject p = pv.toObject();
        p.insert("scene", mapRef(p.value("scene"), m.fn));
        p.insert("coll", mapRef(p.value("coll"), m.fn));
        p.insert("effects", mapRefs(p.value("effects"), m.fn));
        QJsonObject ch = p.value("changes").toObject();
        for (const char *k : { "colors", "energies", "chans" })
        {
            const QString key = QLatin1String(k);
            if (!ch.value(key).isArray())
                continue;
            QJsonArray list;
            for (const QJsonValue &cv : capped(ch.value(key), kMaxIds))
            {
                QJsonObject c = cv.toObject();
                if (!c.value("group").isNull() && !c.value("group").isUndefined())
                {
                    const QJsonValue g = mapRef(c.value("group"), m.group);
                    if (g.isNull())
                        continue;
                    c.insert("group", g);
                }
                else
                {
                    const QJsonArray fx = mapRefs(c.value("fixtures"), m.fx);
                    if (fx.isEmpty())
                        continue;
                    c.insert("fixtures", fx);
                }
                list.append(c);
            }
            ch.insert(key, list);
        }
        p.insert("changes", ch);
        partIds.insert(p.value("id").toString());
        parts.append(p);
    }
    s.insert("parts", parts);
    QJsonArray order;
    for (const QJsonValue &o : capped(s.value("order"), kMaxParts * 4))
        if (partIds.contains(o.toString()))
            order.append(o);
    s.insert("order", order);
    return s;
}

QJsonObject remapLayout(const QJsonObject &from, const LdcMergeExtra::Maps &m)
{
    QJsonObject l = scrub(from);
    QJsonArray pages;
    for (const QJsonValue &pv : capped(l.value("pages"), kMaxPages))
    {
        QJsonObject p = pv.toObject();
        QJsonArray items;
        for (const QJsonValue &iv : capped(p.value("items"), kMaxItems))
        {
            QJsonObject it = iv.toObject();
            if (it.contains("fn"))
                it.insert("fn", mapRef(it.value("fn"), m.fn));
            if (it.contains("fns"))
                it.insert("fns", mapRefs(it.value("fns"), m.fn));
            if (it.contains("fixtures"))
                it.insert("fixtures", mapRefs(it.value("fixtures"), m.fx));
            if (it.contains("groups"))
                it.insert("groups", mapRefs(it.value("groups"), m.group));
            if (it.contains("chgroup"))
            {
                const QJsonValue cg = mapRef(it.value("chgroup"), m.chgroup);
                it.insert("chgroup", cg.isNull() || (cg.isString() && cg.toString().isEmpty()) ? QJsonValue(-1) : cg);
            }
            items.append(it);
        }
        p.insert("items", items);
        pages.append(p);
    }
    l.insert("pages", pages);
    return l;
}

QJsonObject remapPlan(const QJsonObject &from, const LdcMergeExtra::Maps &m)
{
    QJsonObject p = scrub(from);
    p.insert("chaser", mapRef(p.value("chaser"), m.fn));
    QJsonArray rows;
    for (const QJsonValue &rv : capped(p.value("rows"), kMaxRows))
    {
        QJsonObject r = rv.toObject();
        if (r.contains("mood"))
            r.insert("mood", mapRef(r.value("mood"), m.fn));
        rows.append(r);
    }
    p.insert("rows", rows);
    return p;
}
} // namespace

namespace LdcMergeExtra
{

QJsonObject readSection(const QByteArray &xml, QString *error)
{
    QXmlStreamReader r(xml);
    if (!r.readNextStartElement())
        return QJsonObject();
    while (r.readNextStartElement())
    {
        if (r.name() != LdcProjectData::xmlTag())
        {
            r.skipCurrentElement();
            continue;
        }
        const QString text = r.readElementText();
        if (text.size() > kMaxSectionBytes)
        {
            if (error)
                *error = QStringLiteral("Der LightDeck-Abschnitt der Datei ist zu groß und wird nicht übernommen");
            return QJsonObject();
        }
        QJsonParseError err;
        const QJsonDocument doc = QJsonDocument::fromJson(text.toUtf8(), &err);
        if (!doc.isObject())
        {
            if (error)
                *error = QStringLiteral("Der LightDeck-Abschnitt der Datei ist fehlerhaft und wird nicht übernommen");
            return QJsonObject();
        }
        return doc.object();
    }
    return QJsonObject();
}

QJsonObject preview(const QJsonObject &src, const QJsonObject &target, const Closure &closure)
{
    QJsonArray songs, layouts, plans, room, audio;
    const QJsonArray tSongs = target.value(kSongs).toArray(), tLayouts = target.value(kLayouts).toArray(), tPlans = target.value(kPlans).toArray();
    for (const QJsonValue &sv : capped(src.value(kSongs), kMaxSongs))
    {
        const QJsonObject s = sv.toObject();
        const QString id = idOf(s.value("id")), title = s.value("title").toString().left(200);
        if (id.isEmpty())
            continue;
        Refs r;
        songRefs(s, r);
        const int c = clashIndex(tSongs, "title", title, true);
        songs.append(QJsonObject{ { "id", id }, { "name", title }, { "parts", capped(s.value("parts"), kMaxParts).size() },
                                  { "functions", toJson(r.functions) }, { "fixtures", toJson(r.fixtures) }, { "groups", toJson(r.groups) },
                                  { "clash", c >= 0 ? tSongs.at(c).toObject().value("id") : QJsonValue() } });
    }
    for (const QJsonValue &lv : capped(src.value(kLayouts), kMaxLayouts))
    {
        const QJsonObject l = lv.toObject();
        const QString id = idOf(l.value("id")), name = l.value("name").toString().left(60);
        if (id.isEmpty())
            continue;
        Refs r;
        layoutRefs(l, r);
        int items = 0;
        for (const QJsonValue &pv : capped(l.value("pages"), kMaxPages))
            items += capped(pv.toObject().value("items"), kMaxItems).size();
        const int c = clashIndex(tLayouts, "name", name, false);
        layouts.append(QJsonObject{ { "id", id }, { "name", name }, { "pages", capped(l.value("pages"), kMaxPages).size() }, { "items", items },
                                    { "functions", toJson(r.functions) }, { "fixtures", toJson(r.fixtures) }, { "groups", toJson(r.groups) },
                                    { "chgroups", toJson(r.chgroups) }, { "clash", c >= 0 ? tLayouts.at(c).toObject().value("id") : QJsonValue() } });
    }
    for (const QJsonValue &pv : capped(src.value(kPlans), kMaxPlans))
    {
        const QJsonObject p = pv.toObject();
        const QString id = idOf(p.value("id")), name = p.value("name").toString().left(200);
        if (id.isEmpty())
            continue;
        const QList<quint32> fns = planFunctions(p);
        const int c = clashIndex(tPlans, "name", name, false);
        plans.append(QJsonObject{ { "id", id }, { "name", name }, { "rows", capped(p.value("rows"), kMaxRows).size() },
                                  { "functions", toJson(fns) }, { "songs", QJsonArray::fromStringList(planSongs(src, closure(fns))) },
                                  { "clash", c >= 0 ? tPlans.at(c).toObject().value("id") : QJsonValue() } });
    }
    for (const QJsonValue &ov : objects(src))
    {
        const QJsonObject o = ov.toObject();
        const QString id = idOf(o.value("id"));
        if (!id.isEmpty())
            room.append(QJsonObject{ { "id", id }, { "name", o.value("name").toString().left(200) }, { "type", o.value("type").toString().left(40) } });
    }
    const QJsonArray b = bars(src);
    for (int i = 0; i < b.size(); i++)
    {
        const QJsonObject x = b.at(i).toObject();
        QList<quint32> fns;
        addId(fns, x.value("function"));
        audio.append(QJsonObject{ { "id", QString("b%1").arg(i) }, { "bar", x.value("bar").toInt() }, { "action", x.value("action").toString().left(20) },
                                  { "functions", toJson(fns) } });
    }
    return QJsonObject{ { "songs", songs }, { "layouts", layouts }, { "plans", plans }, { "room", room }, { "audioTriggers", audio } };
}

Selection selection(const QJsonObject &src, const QJsonObject &param, int &unknown)
{
    Selection sel;
    auto pick = [&](const QString &kind, const QSet<QString> &valid, QStringList &out) {
        for (const QJsonValue &v : capped(param.value(kind), 5000))
        {
            const QString id = idOf(v);
            if (valid.contains(id))
            {
                if (!out.contains(id))
                    out.append(id);
            }
            else
                unknown++;
        }
    };
    auto ids = [](const QJsonArray &list) {
        QSet<QString> out;
        for (const QJsonValue &v : list)
        {
            const QString id = idOf(v.toObject().value("id"));
            if (!id.isEmpty())
                out.insert(id);
        }
        return out;
    };
    pick("songs", ids(capped(src.value(kSongs), kMaxSongs)), sel.songs);
    pick("layouts", ids(capped(src.value(kLayouts), kMaxLayouts)), sel.layouts);
    pick("plans", ids(capped(src.value(kPlans), kMaxPlans)), sel.plans);
    pick("room", ids(objects(src)), sel.room);
    QSet<QString> barIds;
    for (int i = 0; i < bars(src).size(); i++)
        barIds.insert(QString("b%1").arg(i));
    pick("audioTriggers", barIds, sel.audioTriggers);
    return sel;
}

Refs refs(const QJsonObject &src, const QJsonObject &target, Selection &sel, const QJsonObject &names, const Closure &closure)
{
    Refs r;
    const QJsonArray songs = capped(src.value(kSongs), kMaxSongs), layouts = capped(src.value(kLayouts), kMaxLayouts),
                     plans = capped(src.value(kPlans), kMaxPlans), b = bars(src);
    // "existing" wirkt nur, wenn es im Projekt einen gleichnamigen Eintrag gibt (sonst wird der Eintrag neu angelegt)
    auto useExisting = [&](const char *kind, const QString &key, const QJsonObject &item, const QString &field, bool fold) {
        const int len = key == kLayouts ? 60 : 200;   // wie apply()
        return mode(names, QLatin1String(kind), item.value("id").toString()) == QLatin1String("existing")
               && clashIndex(target.value(key).toArray(), field, item.value(field).toString().left(len), fold) >= 0;
    };
    // Pläne zuerst: sie bringen Lieder mit
    for (const QString &id : sel.plans)
    {
        const QJsonObject p = plans.at(indexOf(plans, id)).toObject();
        if (useExisting("plans", kPlans, p, "name", false))
            continue;
        const QList<quint32> fns = planFunctions(p);
        for (quint32 f : fns)
            if (!r.functions.contains(f))
                r.functions.append(f);
        for (const QString &sid : planSongs(src, closure(fns)))
            if (!sel.songs.contains(sid))
            {
                sel.songs.append(sid);
                r.songs.append(sid);
            }
    }
    for (const QString &id : sel.songs)
    {
        const QJsonObject s = songs.at(indexOf(songs, id)).toObject();
        if (!useExisting("songs", kSongs, s, "title", true))
            songRefs(s, r);
    }
    for (const QString &id : sel.layouts)
    {
        const QJsonObject l = layouts.at(indexOf(layouts, id)).toObject();
        if (!useExisting("layouts", kLayouts, l, "name", false))
            layoutRefs(l, r);
    }
    for (const QString &id : sel.audioTriggers)
        addId(r.functions, b.at(id.mid(1).toInt()).toObject().value("function"));
    return r;
}

QJsonObject apply(LdcProjectData *pd, const QJsonObject &src, const Selection &sel, const QJsonObject &names,
                  const Maps &maps, QJsonArray &notes, QJsonObject &before)
{
    auto put = [&](const QString &key, const QJsonValue &v) {
        if (QJsonDocument(QJsonObject{ { "v", v } }).toJson(QJsonDocument::Compact).size() > kMaxValueBytes)
        {
            notes.append(QString("„%1“ würde zu groß – nicht übernommen").arg(key));
            return false;
        }
        if (!before.contains(key))
        {
            // geht an den Aufrufer zurück: ohne Felder mit Geheimnis-Namen (wie project.extra.get)
            const QJsonValue old = pd->value(key);
            before.insert(key, old.isUndefined() ? QJsonValue() : LdcProjectData::scrubSecrets(old));
        }
        pd->setValue(key, v);
        return true;
    };
    QJsonObject out;

    // --- Lieder
    {
        const QJsonArray from = capped(src.value(kSongs), kMaxSongs);
        QJsonArray list = pd->value(kSongs).toArray(), res;
        QSet<QString> ids, titles;
        for (const QJsonValue &v : list)
        {
            ids.insert(v.toObject().value("id").toString());
            titles.insert(v.toObject().value("title").toString());
        }
        for (const QString &id : sel.songs)
        {
            const QJsonObject s = from.at(indexOf(from, id)).toObject();
            const QString m = mode(names, "songs", id), title = s.value("title").toString().left(200);
            const int c = clashIndex(list, "title", title, true);
            if (m == QLatin1String("existing") && c >= 0)
            {
                res.append(QJsonObject{ { "from", id }, { "to", list.at(c).toObject().value("id") }, { "name", list.at(c).toObject().value("title") }, { "mode", m } });
                continue;
            }
            QJsonObject ns = remapSong(s, maps);
            if (m == QLatin1String("replace") && c >= 0)
            {
                ns.insert("id", list.at(c).toObject().value("id"));
                ns.insert("title", list.at(c).toObject().value("title"));
                list.replace(c, ns);
                res.append(QJsonObject{ { "from", id }, { "to", ns.value("id") }, { "name", ns.value("title") }, { "mode", m } });
                continue;
            }
            if (ids.contains(id))
                ns.insert("id", newId("s"));
            ns.insert("title", uniqueName(title, titles));
            ids.insert(ns.value("id").toString());
            titles.insert(ns.value("title").toString());
            list.append(ns);
            res.append(QJsonObject{ { "from", id }, { "to", ns.value("id") }, { "name", ns.value("title") }, { "mode", "new" } });
        }
        if (!sel.songs.isEmpty() && list.size() > kMaxSongs)
            notes.append(QStringLiteral("Zu viele Lieder im Projekt – nicht übernommen"));
        else if (!res.isEmpty() && !put(kSongs, list))
            res = QJsonArray();
        out.insert("songs", res);
    }

    // --- Layouts
    {
        const QJsonArray from = capped(src.value(kLayouts), kMaxLayouts);
        QJsonArray list = pd->value(kLayouts).toArray(), res;
        QSet<QString> ids, taken;
        for (const QJsonValue &v : list)
        {
            ids.insert(v.toObject().value("id").toString());
            taken.insert(v.toObject().value("name").toString());
        }
        for (const QString &id : sel.layouts)
        {
            const QJsonObject l = from.at(indexOf(from, id)).toObject();
            const QString m = mode(names, "layouts", id), name = l.value("name").toString().left(60);
            const int c = clashIndex(list, "name", name, false);
            if (m == QLatin1String("existing") && c >= 0)
            {
                res.append(QJsonObject{ { "from", id }, { "to", list.at(c).toObject().value("id") }, { "name", name }, { "mode", m } });
                continue;
            }
            QJsonObject nl = remapLayout(l, maps);
            if (m == QLatin1String("replace") && c >= 0)
            {
                nl.insert("id", list.at(c).toObject().value("id"));
                nl.insert("name", name);
                list.replace(c, nl);
                res.append(QJsonObject{ { "from", id }, { "to", nl.value("id") }, { "name", name }, { "mode", m } });
                continue;
            }
            if (ids.contains(id))
                nl.insert("id", newId("ly"));
            nl.insert("name", uniqueName(name, taken));
            ids.insert(nl.value("id").toString());
            taken.insert(nl.value("name").toString());
            list.append(nl);
            res.append(QJsonObject{ { "from", id }, { "to", nl.value("id") }, { "name", nl.value("name") }, { "mode", "new" } });
        }
        if (list.size() > kMaxLayouts)
            notes.append(QStringLiteral("Zu viele Layouts im Projekt – nicht übernommen"));
        else if (!res.isEmpty() && !put(kLayouts, list))
            res = QJsonArray();
        out.insert("layouts", res);
    }

    // --- Pläne (gespeicherte Abläufe)
    {
        const QJsonArray from = capped(src.value(kPlans), kMaxPlans);
        QJsonArray list = pd->value(kPlans).toArray(), res;
        QSet<QString> ids, taken;
        for (const QJsonValue &v : list)
        {
            ids.insert(v.toObject().value("id").toString());
            taken.insert(v.toObject().value("name").toString());
        }
        for (const QString &id : sel.plans)
        {
            const QJsonObject p = from.at(indexOf(from, id)).toObject();
            const QString m = mode(names, "plans", id), name = p.value("name").toString().left(200);
            const int c = clashIndex(list, "name", name, false);
            if (m == QLatin1String("existing") && c >= 0)
            {
                res.append(QJsonObject{ { "from", id }, { "to", list.at(c).toObject().value("id") }, { "name", name }, { "mode", m } });
                continue;
            }
            QJsonObject np = remapPlan(p, maps);
            if (m == QLatin1String("replace") && c >= 0)
            {
                np.insert("id", list.at(c).toObject().value("id"));
                np.insert("name", name);
                list.replace(c, np);
                res.append(QJsonObject{ { "from", id }, { "to", np.value("id") }, { "name", name }, { "mode", m } });
                continue;
            }
            if (ids.contains(id))
                np.insert("id", newId("pl"));
            np.insert("name", uniqueName(name, taken));
            ids.insert(np.value("id").toString());
            taken.insert(np.value("name").toString());
            list.append(np);
            res.append(QJsonObject{ { "from", id }, { "to", np.value("id") }, { "name", np.value("name") }, { "mode", "new" } });
        }
        if (list.size() > kMaxPlans)
            notes.append(QStringLiteral("Zu viele Abläufe im Projekt – nicht übernommen"));
        else if (!res.isEmpty() && !put(kPlans, list))
            res = QJsonArray();
        out.insert("plans", res);
    }

    // --- Raum: gewählte Objekte (mit 3D-Modell), Positionen neu angelegter Lampen
    {
        const QJsonObject srcSim = src.value(kSim).toObject(), srcVenue = srcSim.value("venue").toObject();
        QJsonObject sim = pd->value(kSim).toObject();
        QJsonObject venue = sim.value("venue").toObject();
        QJsonArray res;
        int placed = 0;
        if (!sel.room.isEmpty())
        {
            if (venue.isEmpty())   // Projekt ohne eigenen Raum: Raum der Datei ohne deren Objekte
            {
                venue = scrub(srcVenue);
                venue.insert("objects", QJsonArray());
                venue.insert("meshes", QJsonArray());
            }
            QJsonArray objs = venue.value("objects").toArray(), meshes = venue.value("meshes").toArray();
            const QJsonArray srcObjs = objects(src), srcMeshes = capped(srcVenue.value("meshes"), kMaxMeshes);
            for (const QString &id : sel.room)
            {
                QJsonObject o = scrub(srcObjs.at(indexOf(srcObjs, id)));
                if (indexOf(objs, id) >= 0)
                    o.insert("id", newId("ob"));
                const QString mesh = o.value("mesh").toString();
                if (o.value("type").toString() == QLatin1String("model") && !mesh.isEmpty() && indexOf(meshes, mesh) < 0 && indexOf(srcMeshes, mesh) >= 0
                    && meshes.size() < kMaxMeshes)
                    meshes.append(scrub(srcMeshes.at(indexOf(srcMeshes, mesh))));
                objs.append(o);
                res.append(QJsonObject{ { "from", id }, { "to", o.value("id") }, { "name", o.value("name").toString().left(200) }, { "mode", "new" } });
            }
            if (objs.size() > kMaxObjects)
            {
                notes.append(QStringLiteral("Zu viele Raum-Objekte – nicht übernommen"));
                res = QJsonArray();
            }
            else
            {
                venue.insert("objects", objs);
                if (!meshes.isEmpty())
                    venue.insert("meshes", meshes);
                sim.insert("venue", venue);
            }
        }
        // Positionen und Darstellung neu angelegter Lampen (3D-Ansicht)
        const QJsonObject srcFx = srcSim.value("fixtures").toObject();
        QJsonObject fxs = sim.value("fixtures").toObject();
        for (quint32 from : maps.newFx)
        {
            const QString k = QString::number(from), to = QString::number(maps.fx.value(from));
            if (srcFx.contains(k) && !fxs.contains(to))
            {
                fxs.insert(to, scrub(srcFx.value(k)));
                placed++;
            }
        }
        if (placed)
            sim.insert("fixtures", fxs);
        if ((!res.isEmpty() || placed) && !put(kSim, sim))
        {
            res = QJsonArray();
            placed = 0;
        }
        out.insert("room", res);
        out.insert("positions", placed);
    }

    // --- Licht nach Musik: gewählte Regeln anhängen
    {
        QJsonArray res;
        if (!sel.audioTriggers.isEmpty())
        {
            const QJsonObject srcCfg = src.value(kAudio).toObject();
            const QJsonArray b = bars(src);
            QJsonObject cfg = pd->value(kAudio).toObject();
            if (cfg.isEmpty())
                cfg = QJsonObject{ { "enabled", false }, { "bands", qBound(1, srcCfg.value("bands").toInt(4), 16) }, { "bars", QJsonArray() } };
            const int bands = qBound(1, cfg.value("bands").toInt(4), 16);
            QJsonArray list = cfg.value("bars").toArray();
            for (const QString &id : sel.audioTriggers)
            {
                QJsonObject x = scrub(b.at(id.mid(1).toInt()));
                const QJsonValue f = mapRef(x.value("function"), maps.fn);
                if (f.isNull())
                    continue;
                x.insert("function", f);
                x.insert("bar", qBound(0, x.value("bar").toInt(), bands));
                x.insert("min", qBound(0, x.value("min").toInt(120), 255));
                x.insert("max", qBound(0, x.value("max").toInt(180), 255));
                list.append(x);
                res.append(QJsonObject{ { "from", id }, { "to", QString("b%1").arg(list.size() - 1) }, { "name", QString() }, { "mode", "new" } });
            }
            cfg.insert("bars", list);
            if (list.size() > kMaxBars)
            {
                notes.append(QStringLiteral("Zu viele Regeln für Licht nach Musik – nicht übernommen"));
                res = QJsonArray();
            }
            else if (!res.isEmpty() && !put(kAudio, cfg))
                res = QJsonArray();
        }
        out.insert("audioTriggers", res);
    }

    // --- automatisch: Marker/Raster/Spuren neuer Shows, Notizen neuer Funktionen
    int meta = 0;
    for (const char *k : { "showMarkers", "showGrid", "showTracks", "fnNotes" })
    {
        const QString key = QLatin1String(k);
        const QJsonObject from = src.value(key).toObject();
        if (from.isEmpty())
            continue;
        QJsonObject to = pd->value(key).toObject();
        int n = 0;
        for (quint32 f : maps.newFn)
        {
            const QString a = QString::number(f), b = QString::number(maps.fn.value(f));
            if (from.contains(a) && !to.contains(b))
            {
                const QJsonValue v = from.value(a);
                to.insert(b, v.isObject() ? QJsonValue(scrub(v)) : v.isArray() ? QJsonValue(LdcProjectData::scrubSecrets(v)) : QJsonValue(v.toString().left(4000)));
                n++;
            }
        }
        if (n && put(key, to))
            meta += n;
    }
    // feste Werte neuer Kanalgruppen ("chgroupModes": { "<Gruppe>": { "<Lampe>:<Kanal>": Wert } })
    {
        const QJsonObject from = src.value("chgroupModes").toObject();
        QJsonObject to = pd->value("chgroupModes").toObject();
        int n = 0;
        for (quint32 g : maps.newChgroup)
        {
            const QJsonObject fixed = from.value(QString::number(g)).toObject();
            if (fixed.isEmpty() || fixed.size() > 4096)
                continue;
            QJsonObject nf;
            for (auto it = fixed.constBegin(); it != fixed.constEnd(); ++it)
            {
                quint32 fx;
                if (it.value().isDouble() && numId(it.key().section(':', 0, 0), fx) && maps.fx.contains(fx))
                    nf.insert(QString("%1:%2").arg(maps.fx.value(fx)).arg(it.key().section(':', 1, 1).toUInt()), qBound(0, it.value().toInt(), 255));
            }
            if (!nf.isEmpty())
            {
                to.insert(QString::number(maps.chgroup.value(g)), nf);
                n++;
            }
        }
        if (n && put("chgroupModes", to))
            meta += n;
    }
    out.insert("meta", meta);
    return out;
}
}
