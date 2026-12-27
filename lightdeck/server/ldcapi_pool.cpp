/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_pool.cpp – Lampen duplizieren (fixture.duplicate) und der „Vorrat“ (fixture.pool)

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

// Vorrat: QLC+ braucht für jede Lampe eine Adresse. Lampen, die gerade nicht hängen, kommen deshalb in ein eigenes Universe
// „Vorrat“ ohne Ausgang. Dort behalten sie alles (Szenenwerte, Gruppen, Platz im Raum, Namen); nur Universe und Adresse ändern
// sich, und im Vorrat liegen die Adressen lückenlos hintereinander. Erkannt wird das Universe an project.extra "pool"
// ({ "universe": n }, 1-basiert) – Umbenennen schadet also nicht. Fehlt die Kennung (z. B. nach Speichern im Original-QLC+),
// gilt ein Universe namens „Vorrat“ ohne Ausgang als Vorrat. Im Original-QLC+ ist es einfach ein weiteres Universe.

#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <QSet>
#include <algorithm>

#include "ldcapi.h"
#include "ldclevels.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "qlcfixturedef.h"
#include "inputoutputmap.h"
#include "outputpatch.h"
#include "tardis.h"

#define POOL_KEY        QStringLiteral("pool")
#define POOL_NAME       QStringLiteral("Vorrat")
#define DUP_MAX_COPIES  64
#define DUP_MAX_TOTAL   256

int LdcApi::poolUniverse() const
{
    InputOutputMap *io = m_doc->inputOutputMap();
    const int count = int(io->universesCount());
    const QJsonValue flag = LdcProjectData::forDoc(m_doc)->value(POOL_KEY);
    if (flag.isObject())
    {
        const int u = flag.toObject().value("universe").toInt(0) - 1;
        if (u >= 0 && u < count)
            return u;
    }
    // ohne (gültige) Kennung: Universe „Vorrat“ ohne Ausgang
    const QStringList names = io->universeNames();
    for (int u = 0; u < count; u++)
    {
        if (names.value(u).trimmed().compare(POOL_NAME, Qt::CaseInsensitive) != 0)
            continue;
        bool patched = false;
        for (int i = 0; i < io->outputPatchesCount(quint32(u)); i++)
            patched = patched || (io->outputPatch(quint32(u), i) && io->outputPatch(quint32(u), i)->isPatched());
        if (!patched)
            return u;
    }
    return -1;
}

int LdcApi::ensurePoolUniverse()
{
    int u = poolUniverse();
    InputOutputMap *io = m_doc->inputOutputMap();
    if (u < 0)
    {
        if (!io->addUniverse())
            return -1;
        io->startUniverses();
        u = int(io->universesCount()) - 1;
        io->setUniverseName(u, POOL_NAME);
        broadcast("engine", "io.changed", QJsonValue::Null);
    }
    // Kennung setzen bzw. auffrischen (auch beim Erkennen über den Namen)
    if (LdcProjectData::forDoc(m_doc)->value(POOL_KEY).toObject().value("universe").toInt() != u + 1)
        LdcProjectData::forDoc(m_doc)->setValue(POOL_KEY, QJsonObject{ { "universe", u + 1 } });
    return u;
}

quint32 LdcApi::poolUsed(int pool) const
{
    quint32 n = 0;
    for (const Fixture *fx : m_doc->fixtures())
        if (int(fx->universe()) == pool)
            n += qMax(1u, fx->channels());
    return n;
}

void LdcApi::packPool()
{
    const int pool = poolUniverse();
    if (pool < 0)
        return;
    QList<Fixture *> list;
    for (Fixture *fx : m_doc->fixtures())
        if (int(fx->universe()) == pool)
            list.append(fx);
    std::sort(list.begin(), list.end(), [](const Fixture *a, const Fixture *b) {
        return a->address() != b->address() ? a->address() < b->address() : a->id() < b->id();
    });
    quint32 addr = 0;
    for (Fixture *fx : list)
    {
        if (addr + qMax(1u, fx->channels()) > 512)
            break;   // passt nicht mehr (sollte nicht vorkommen: beim Hineinlegen geprüft)
        if (fx->address() != addr)
        {
            QVariantMap res;
            emit requestAppAction("fixture.move", QVariantMap{ { "id", fx->id() }, { "address", addr } }, res);
        }
        addr += qMax(1u, fx->channels());
    }
}

/** nächster freier Name: „PAR 3“ → „PAR 4“ (Ziffernbreite bleibt, „PAR 03“ → „PAR 04“), ohne Zahl „PAR“ → „PAR 2“ */
static QString nextFreeName(const QString &name, const QSet<QString> &used)
{
    static const QRegularExpression rx(QStringLiteral("^(.*?)(\\d+)$"));
    const QRegularExpressionMatch m = rx.match(name);
    QString prefix = name + " ";
    qint64 n = 1;
    int width = 0;
    if (m.hasMatch() && m.captured(2).size() <= 9)
    {
        prefix = m.captured(1);
        n = m.captured(2).toLongLong();
        width = m.captured(2).startsWith('0') ? m.captured(2).size() : 0;
    }
    for (qint64 i = n + 1; i < n + 100000; i++)
    {
        const QString cand = prefix + QString("%1").arg(i, width, 10, QChar('0'));
        if (!used.contains(cand))
            return cand;
    }
    return name + " " + QString::number(qint64(used.size()) + 1);
}

QJsonValue LdcApi::dispatchPool(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    InputOutputMap *io = m_doc->inputOutputMap();

    // Lampen aus "ids" lesen (jede nur einmal, alle müssen existieren)
    QList<Fixture *> sources;
    const QJsonArray ids = params.value("ids").toArray();
    if (ids.isEmpty() || ids.size() > 512)
        return fail("invalid", "\"ids\" fehlt (1–512 Lampen)");
    for (const QJsonValue &v : ids)
    {
        Fixture *fx = m_doc->fixture(quint32(v.toInteger(-1)));
        if (fx == nullptr)
            return fail("notfound", QString("Gerät %1 gibt es nicht").arg(v.toInteger(-1)));
        if (!sources.contains(fx))
            sources.append(fx);
    }
    std::sort(sources.begin(), sources.end(), [](const Fixture *a, const Fixture *b) {
        return a->universe() != b->universe() ? a->universe() < b->universe() : a->address() < b->address();
    });

    // --- In den Vorrat legen: nur Universe/Adresse ändern sich, Adressen dort lückenlos
    if (method == "fixture.pool")
    {
        int pool = poolUniverse();
        QList<Fixture *> moving;
        quint32 need = 0;
        for (Fixture *fx : sources)
            if (int(fx->universe()) != pool)
            {
                moving.append(fx);
                need += qMax(1u, fx->channels());
            }
        if (poolUsed(pool) + need > 512)
            return fail("invalid", QString("Im Vorrat ist kein Platz mehr (%1 von 512 Kanälen belegt, %2 nötig)").arg(poolUsed(pool)).arg(need));
        TardisGroup undoStep;
        pool = ensurePoolUniverse();
        if (pool < 0)
            return fail("failed", "Vorrat konnte nicht angelegt werden");
        packPool();
        quint32 addr = poolUsed(pool);
        for (Fixture *fx : moving)
        {
            m_levels->releaseFixture(fx->id());   // Fader dieser Lampe verwerfen (Adresse ändert sich)
            QVariantMap res;
            emit requestAppAction("fixture.setUniverse", QVariantMap{ { "id", fx->id() }, { "universe", pool } }, res);
            if (res.contains("error"))
                return fail("failed", res.value("error").toString());
            emit requestAppAction("fixture.move", QVariantMap{ { "id", fx->id() }, { "address", addr } }, res);
            addr += qMax(1u, fx->channels());
        }
        m_doc->setModified();
        QJsonArray out;
        for (const Fixture *fx : sources)
            out.append(fixtureJson(fx));
        return QJsonObject{ { "fixtures", out }, { "pool", pool + 1 } };
    }

    // --- Duplizieren
    const int count = params.value("count").toInt(1);
    if (count < 1 || count > DUP_MAX_COPIES)
        return fail("invalid", QString("\"count\" 1–%1 Kopien").arg(DUP_MAX_COPIES));
    if (qint64(count) * sources.size() > DUP_MAX_TOTAL)
        return fail("invalid", QString("Höchstens %1 neue Lampen auf einmal").arg(DUP_MAX_TOTAL));
    for (const Fixture *fx : sources)
    {
        const QLCFixtureDef *def = fx->fixtureDef();
        if (def && def->manufacturer() == "LightDeck" && def->model() == "Smart-Home-Lampe")
            return fail("invalid", QString("„%1“ ist eine Smart-Home-Lampe – die lässt sich nicht duplizieren").arg(fx->name()));
    }
    const QString mode = params.value("addressing").toString("auto");
    if (mode != "auto" && mode != "manual" && mode != "pool")
        return fail("invalid", "\"addressing\": auto, manual oder pool");
    const int pool = poolUniverse();
    const int uniCount = int(io->universesCount());

    // Belegung je Universe (vorhandene Lampen), neue Lampen werden beim Planen dazugenommen
    QVector<QVector<int>> owner(uniCount + 1, QVector<int>(512, -1));
    QHash<int, QString> ownerName;
    for (const Fixture *fx : m_doc->fixtures())
    {
        if (int(fx->universe()) >= uniCount)
            continue;
        ownerName.insert(int(fx->id()), fx->name());
        for (quint32 i = 0; i < qMax(1u, fx->channels()) && fx->address() + i < 512; i++)
            owner[int(fx->universe())][int(fx->address() + i)] = int(fx->id());
    }
    auto fits = [&](int u, int a, int n) {
        if (a < 0 || a + n > 512)
            return false;
        for (int i = 0; i < n; i++)
            if (owner[u][a + i] != -1)
                return false;
        return true;
    };

    QSet<QString> used;
    for (const Fixture *fx : m_doc->fixtures())
        used.insert(fx->name());

    const int manUni = int(params.value("universe").toInteger(0)) - 1;
    const int manStart = int(params.value("address").toInteger(0)) - 1;
    int maxCh = 1;
    for (const Fixture *fx : sources)
        maxCh = qMax(maxCh, int(fx->channels()));
    const int step = params.contains("step") ? int(params.value("step").toInteger(0)) : maxCh;
    if (mode == "manual")
    {
        if (manUni < 0 || manUni >= uniCount || manUni == pool)
            return fail("invalid", "\"universe\" gibt es nicht");
        if (manStart < 0 || manStart > 511)
            return fail("invalid", "\"address\" 1–512");
        if (step < 1 || step > 512)
            return fail("invalid", "\"step\" 1–512");
    }
    // Vorrat: neue Lampen hinten anhängen (die Lampen dort liegen lückenlos – erst beim Ausführen wird gepackt)
    const int poolIndex = pool >= 0 ? pool : uniCount;   // noch kein Vorrat: wird als neues Universe angelegt
    quint32 poolAddr = pool >= 0 ? poolUsed(pool) : 0;

    struct Plan { Fixture *src; QString name; int universe; int address; int channels; int copy; QStringList conflicts; bool overflow; bool spill; bool toPool; };
    QList<Plan> plans;
    int k = 0;   // laufende Nummer aller neuen Lampen (Startadresse + k × Abstand)
    bool spill = false, ok = true;
    for (Fixture *src : sources)
    {
        const int n = int(qMax(1u, src->channels()));
        for (int c = 1; c <= count; c++, k++)
        {
            const bool toPool = mode == "pool" || (mode == "auto" && pool >= 0 && int(src->universe()) == pool);
            Plan p{ src, nextFreeName(src->name(), used), -1, -1, n, c, {}, false, false, toPool };
            used.insert(p.name);
            if (toPool)
            {
                p.universe = poolIndex;
                p.address = int(poolAddr);
                p.overflow = poolAddr + quint32(n) > 512;
                poolAddr += quint32(n);
            }
            else if (mode == "manual")
            {
                p.universe = manUni;
                p.address = manStart + k * step;
                p.overflow = p.address + n > 512;
                for (int i = 0; i < n && p.address + i < 512; i++)
                {
                    const int o = owner[manUni][p.address + i];
                    const QString who = o >= 0 ? ownerName.value(o) : QString();
                    if (o != -1 && !p.conflicts.contains(who))
                        p.conflicts.append(who);
                }
            }
            else
            {
                // automatisch: hinter der Vorlage, sonst ab Kanal 1 im selben Universe, sonst in den folgenden Universes
                const int su = int(src->universe());
                for (int a = int(src->address()) + n; a + n <= 512 && p.address < 0; a++)
                    if (fits(su, a, n)) { p.universe = su; p.address = a; }
                for (int a = 0; a + n <= 512 && p.address < 0; a++)
                    if (fits(su, a, n)) { p.universe = su; p.address = a; }
                for (int u = su + 1; u < uniCount && p.address < 0; u++)
                    for (int a = 0; u != pool && a + n <= 512 && p.address < 0; a++)
                        if (fits(u, a, n)) { p.universe = u; p.address = a; p.spill = true; }
                p.overflow = p.address < 0;
                spill = spill || p.spill;
            }
            // belegen (auch Überschneidungen der neuen Lampen untereinander zählen als Konflikt)
            if (!p.overflow && p.universe < uniCount)
                for (int i = 0; i < n && p.address + i < 512; i++)
                    if (owner[p.universe][p.address + i] == -1)
                        owner[p.universe][p.address + i] = -2 - int(plans.size());
            if (mode == "manual")
                for (const Plan &q : plans)
                    if (q.universe == p.universe && p.address < q.address + q.channels && q.address < p.address + n && !p.conflicts.contains(q.name))
                        p.conflicts.append(q.name);
            ok = ok && !p.overflow && p.conflicts.isEmpty();
            plans.append(p);
        }
    }

    auto planJson = [&](const Plan &p) {
        return QJsonObject{ { "source", qint64(p.src->id()) }, { "name", p.name }, { "copy", p.copy },
                            { "universe", p.universe + 1 }, { "address", p.address + 1 }, { "channels", p.channels },
                            { "pool", p.toPool },
                            { "conflicts", QJsonArray::fromStringList(p.conflicts) }, { "overflow", p.overflow }, { "spill", p.spill } };
    };
    QJsonArray items;
    for (const Plan &p : plans)
        items.append(planJson(p));
    const QJsonObject plan{ { "items", items }, { "ok", ok }, { "spill", spill }, { "poolCreate", pool < 0 && mode == "pool" } };
    if (params.value("dryRun").toBool())
        return plan;
    if (!ok)
    {
        errCode = "conflict";
        errMsg = mode == "auto" ? "Nicht genug freie Adressen für alle Kopien" : "Adressen überschneiden sich oder reichen über 512 hinaus";
        return plan;
    }

    // --- Ausführen: ein Rückgängig-Schritt; bei einem Fehler wird alles schon Angelegte wieder entfernt
    TardisGroup undoStep;
    int realPool = pool;
    if (mode == "pool")
    {
        realPool = ensurePoolUniverse();
        if (realPool < 0)
            return fail("failed", "Vorrat konnte nicht angelegt werden");
    }
    QList<quint32> created;
    QHash<quint32, QList<quint32>> copiesOf;   // Vorlage → Kopien (für Gruppen und Raum)
    for (const Plan &p : plans)
    {
        QVariantMap res;
        const int u = p.toPool ? realPool : p.universe;
        emit requestAppAction("fixture.clone", QVariantMap{ { "id", p.src->id() }, { "name", p.name },
                                                            { "universe", u }, { "address", p.address } }, res);
        if (res.contains("error") || !res.contains("id"))
        {
            if (!created.isEmpty())
            {
                QVariantList del;
                for (quint32 id : created)
                    del.append(id);
                QVariantMap r2;
                emit requestAppAction("fixture.delete", QVariantMap{ { "ids", del } }, r2);
            }
            return fail("failed", QString("„%1“ konnte nicht angelegt werden – nichts dupliziert").arg(p.name));
        }
        created.append(res.value("id").toUInt());
        copiesOf[p.src->id()].append(res.value("id").toUInt());
    }

    // Gruppen: Kopien kommen in dieselben Gruppen wie die Vorlage
    int groupsChanged = 0;
    if (params.value("groups").toBool(true))
        for (const FixtureGroup *g : m_doc->fixtureGroups())
        {
            QVariantList members;
            bool add = false;
            for (quint32 id : g->fixtureList())
                members.append(id);
            for (quint32 id : g->fixtureList())
                for (quint32 c : copiesOf.value(id))
                {
                    members.append(c);
                    add = true;
                }
            if (!add)
                continue;
            QVariantMap res;
            emit requestAppAction("group.setFixtures", QVariantMap{ { "id", g->id() }, { "fixtures", members } }, res);
            groupsChanged++;
        }
    if (groupsChanged)
        broadcast("fixtures", "group.list", QJsonValue::Null);

    // Platz im Raum (project.extra "simulator"): je Kopie 0,5 m weiter nach rechts, im Raum bleiben
    int placed = 0;
    if (params.value("room").toBool(true))
    {
        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        QJsonObject sim = pd->value("simulator").toObject();
        QJsonObject fxs = sim.value("fixtures").toObject();
        const double width = sim.value("venue").toObject().value("width").toDouble(12.0);
        const double half = qMax(0.5, width / 2.0 - 0.2);
        for (auto it = copiesOf.constBegin(); it != copiesOf.constEnd(); ++it)
        {
            const QJsonObject from = fxs.value(QString::number(it.key())).toObject();
            if (!from.value("x").isDouble())
                continue;
            const double x0 = from.value("x").toDouble();
            for (int i = 0; i < it.value().size(); i++)
            {
                QJsonObject to = from;
                double x = x0 + 0.5 * (i + 1);
                if (x > half)
                    x = x0 - 0.5 * (i + 1);   // rechts kein Platz: nach links
                to.insert("x", qBound(-half, x, half));
                fxs.insert(QString::number(it.value().at(i)), to);
                placed++;
            }
        }
        if (placed)
        {
            sim.insert("fixtures", fxs);
            pd->setValue("simulator", sim);
        }
    }
    m_doc->setModified();
    QJsonArray out;
    for (quint32 id : created)
        if (const Fixture *fx = m_doc->fixture(id))
            out.append(fixtureJson(fx));
    return QJsonObject{ { "fixtures", out }, { "spill", spill }, { "groups", groupsChanged }, { "placed", placed },
                        { "pool", realPool >= 0 ? QJsonValue(realPool + 1) : QJsonValue() } };
}
