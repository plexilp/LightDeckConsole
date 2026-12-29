/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_merge.cpp – Projekt zusammenführen (project.merge.preview, project.merge) und Teil-Export (project.export.subset)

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

// Lampen, Gruppen, Paletten und Funktionen aus einer anderen Projektdatei (.qxw) ins aktuelle Projekt übernehmen, statt es zu
// ersetzen (project.import). Vorbild ist der ImportManager der QLC+-Oberfläche (qmlui/importmanager.cpp), der an QML hängt;
// hier dieselbe Idee ohne Oberfläche und mit ein paar Korrekturen:
//  - die Datei wird in ein eigenes, vorübergehendes Doc geladen (gemeinsame Gerätebibliothek),
//  - was eine gewählte Funktion braucht (Unterfunktionen, Lampen, Gruppen, Paletten), wird automatisch mitgenommen und gemeldet,
//  - Lampen werden neu angelegt (freie Adressen, möglichst die alten), auf Wunsch ("matchExisting") werden gleiche Lampen
//    (gleicher Name, Typ und Modus) im aktuellen Projekt weiterbenutzt,
//  - alle Verweise werden auf die neuen IDs umgeschrieben (Szenen, Chaser-Schritte, Sequenzen, Sammlungen, EFX, Matrix,
//    Shows, Skripte); gleiche Namen bekommen „ (2)“ usw.,
//  - auf Wunsch ("reuseFunctions") werden Funktionen, die es im Projekt schon gleich gibt (Art, Name, Inhalt nach der Zuordnung),
//    weiterbenutzt statt als „ (2)“ kopiert – die Vorschau meldet das je Funktion als "reuse" (z. B. Lied erneut importieren),
//  - Lampen, Gruppen, Paletten und Funktionen sind ein einziger Rückgängig-Schritt (project.undo).
// Teil-Import (Konzept lightdeck/docs/KONZEPT-TEILIMPORT.md): einzelne Einträge jeder Art wählen, dazu Kanalgruppen und die
// LightDeck-Daten der Datei (Lieder, Layouts, Pläne, Raum-Objekte, Licht nach Musik – ldcmergeextra.cpp) mit umgeschriebenen
// Verweisen; je Eintrag bei gleichem Namen umbenennen, vorhandenes benutzen oder ersetzen ("names"), Lampen mit belegter Adresse an
// die nächste freie Adresse oder in den Vorrat ("addressing"). Nicht Teil von project.undo: Kanalgruppen, ersetzte Funktionen und
// die LightDeck-Daten – dafür liefert project.merge "extraBefore" (alter Stand der geänderten Schlüssel, ldcapi_merge.cpp/projectmerge.js).

#include <QXmlStreamReader>
#include <QXmlStreamWriter>
#include <QRegularExpression>
#include <QJsonArray>
#include <QJsonObject>
#include <QBuffer>
#include <QFile>
#include <QFileInfo>
#include <QSet>
#include <memory>
#include <algorithm>
#include <functional>

#include "ldcapi.h"
#include "ldcsmarthometypes.h"
#include "ldcmergeextra.h"
#include "ldcfxconvert.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "channelsgroup.h"
#include "fixtureutils.h"
#include "grouphead.h"
#include "qlcfile.h"
#include "qlcpalette.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturedefcache.h"
#include "rgbscriptscache.h"
#include "inputoutputmap.h"
#include "scene.h"
#include "chaser.h"
#include "chaserstep.h"
#include "sequence.h"
#include "collection.h"
#include "efx.h"
#include "efxfixture.h"
#include "rgbmatrix.h"
#include "script.h"
#include "show.h"
#include "track.h"
#include "showfunction.h"
#include "tardis.h"
#include "qlcconfig.h"

namespace
{
const QString kWorkspace = QStringLiteral("Workspace");   // wie KXMLQLCWorkspace (qmlui/app.h)

/** Die hochgeladene Datei in einem eigenen Doc (teilt sich die Gerätebibliothek mit dem Projekt, wie der ImportManager) */
class MergeSource
{
public:
    explicit MergeSource(Doc *target)
    {
        doc = new Doc(nullptr);
        delete doc->fixtureDefCache();
        doc->setFixtureDefinitionCache(target->fixtureDefCache());
        doc->setWorkspacePath(target->workspacePath());
        doc->rgbScriptsCache()->load(RGBScriptsCache::systemScriptsDirectory());
        doc->rgbScriptsCache()->load(RGBScriptsCache::userScriptsDirectory());
    }
    ~MergeSource()
    {
        doc->setFixtureDefinitionCache(nullptr);   // gehört dem Projekt
        delete doc;
    }
    bool load(const QByteArray &xml)
    {
        QXmlStreamReader r(xml);
        if (!r.readNextStartElement() || r.name() != kWorkspace)
            return false;
        bool engine = false;
        while (r.readNextStartElement())
        {
            if (r.name() == KXMLQLCEngine)
                engine = doc->loadXML(r, false);
            else
                r.skipCurrentElement();
        }
        return engine && !r.hasError();
    }
    Doc *doc = nullptr;
};

struct Deps
{
    QList<quint32> functions, fixtures, groups, palettes, chgroups;
};

void addOnce(QList<quint32> &list, quint32 id)
{
    if (!list.contains(id))
        list.append(id);
}

const QRegularExpression &scriptFunctionRx()
{
    // QLC+ 5: Engine.startFunction(12) (JavaScript), QLC+ 4: startfunction:12 – nur feste Zahlen, keine Variablen
    static const QRegularExpression rx("\\b(startfunction|stopfunction|isfunctionrunning|getfunctionattribute|setfunctionattribute|"
                                       "waitfunctionstart|waitfunctionstop)(\\s*[:(]\\s*)(\\d+)", QRegularExpression::CaseInsensitiveOption);
    return rx;
}

const QRegularExpression &scriptFixtureRx()
{
    static const QRegularExpression rx("\\b(setfixture)(\\s*[:(]\\s*)(\\d+)", QRegularExpression::CaseInsensitiveOption);
    return rx;
}

/** Was eine Funktion aus der Quelle braucht (nur direkte Verweise, die es in der Quelle gibt) */
Deps dependencies(Doc *src, const Function *f)
{
    Deps d;
    switch (f->type())
    {
        case Function::SceneType:
        {
            const Scene *s = qobject_cast<const Scene *>(f);
            for (quint32 id : s->fixtures())
                d.fixtures.append(id);
            for (const SceneValue &v : s->values())
                d.fixtures.append(v.fxi);
            for (quint32 id : s->fixtureGroups())
                d.groups.append(id);
            for (quint32 id : s->palettes())
                d.palettes.append(id);
            for (quint32 id : const_cast<Scene *>(s)->channelGroups())
                d.chgroups.append(id);
        }
        break;
        case Function::ChaserType:
        case Function::SequenceType:
        {
            const Chaser *c = qobject_cast<const Chaser *>(f);
            for (const ChaserStep &st : c->steps())
            {
                d.functions.append(st.fid);
                for (const SceneValue &v : st.values)
                    d.fixtures.append(v.fxi);
            }
            if (const Sequence *sq = qobject_cast<const Sequence *>(f))
                d.functions.append(sq->boundSceneID());
        }
        break;
        case Function::CollectionType:
        case Function::EFXType:
        {
            for (quint32 id : f->components())
                (f->type() == Function::EFXType ? d.fixtures : d.functions).append(id);
        }
        break;
        case Function::RGBMatrixType:
            d.groups.append(qobject_cast<const RGBMatrix *>(f)->fixtureGroup());
        break;
        case Function::ShowType:
        {
            for (const Track *t : qobject_cast<const Show *>(f)->tracks())
            {
                d.functions.append(t->getSceneID());
                for (const ShowFunction *sf : t->showFunctions())
                    d.functions.append(sf->functionID());
            }
        }
        break;
        case Function::ScriptType:
        {
            const QString text = qobject_cast<const Script *>(f)->data();
            for (auto it = scriptFunctionRx().globalMatch(text); it.hasNext();)
                d.functions.append(it.next().captured(3).toUInt());
            for (auto it = scriptFixtureRx().globalMatch(text); it.hasNext();)
                d.fixtures.append(it.next().captured(3).toUInt());
        }
        break;
        default:   // Audio, Video: keine Verweise
        break;
    }
    // nur Verweise, die es in der Datei wirklich gibt (kaputte Verweise fallen weg), jede ID einmal
    auto keep = [](QList<quint32> &list, const std::function<bool(quint32)> &ok) {
        QSet<quint32> seen;
        list.erase(std::remove_if(list.begin(), list.end(), [&](quint32 id) {
            if (seen.contains(id) || !ok(id))
                return true;
            seen.insert(id);
            return false;
        }), list.end());
    };
    keep(d.functions, [&](quint32 id) { return id != f->id() && src->function(id) != nullptr; });
    keep(d.fixtures, [&](quint32 id) { return src->fixture(id) != nullptr; });
    keep(d.groups, [&](quint32 id) { return src->fixtureGroup(id) != nullptr; });
    keep(d.palettes, [&](quint32 id) { return src->palette(id) != nullptr; });
    keep(d.chgroups, [&](quint32 id) { return src->channelsGroup(id) != nullptr; });
    return d;
}

/** alle Funktionen, die die angegebenen (mittelbar) brauchen, samt der angegebenen (höchstens limit) */
QList<quint32> functionClosure(Doc *src, const QList<quint32> &start, int limit = 25000)
{
    QList<quint32> ids;
    QSet<quint32> seen;
    for (quint32 id : start)
        if (!seen.contains(id))
        {
            seen.insert(id);
            ids.append(id);
        }
    for (int i = 0; i < ids.size() && ids.size() < limit; i++)   // wächst beim Durchlaufen
        if (const Function *f = src->function(ids.at(i)))
            for (quint32 id : dependencies(src, f).functions)
                if (!seen.contains(id))
                {
                    seen.insert(id);
                    ids.append(id);
                }
    return ids;
}

/** Lampen einer Kanalgruppe */
QList<quint32> chgroupFixtures(const ChannelsGroup *g)
{
    QList<quint32> out;
    for (const SceneValue &v : g->getChannels())
        addOnce(out, v.fxi);
    return out;
}

QString uniqueName(const QString &name, const QSet<QString> &taken)
{
    if (!taken.contains(name))
        return name;
    for (int n = 2;; n++)
    {
        const QString candidate = QString("%1 (%2)").arg(name).arg(n);
        if (!taken.contains(candidate))
            return candidate;
    }
}

/** Grunddaten der Lampen direkt aus der Datei (Hersteller/Modell/Modus wie gespeichert, auch wenn der Typ hier fehlt) */
QHash<quint32, QJsonObject> rawFixtures(const QByteArray &xml)
{
    QHash<quint32, QJsonObject> out;
    QXmlStreamReader r(xml);
    if (!r.readNextStartElement() || r.name() != kWorkspace)
        return out;
    while (r.readNextStartElement())
    {
        if (r.name() != KXMLQLCEngine)
        {
            r.skipCurrentElement();
            continue;
        }
        while (r.readNextStartElement())
        {
            if (r.name() != KXMLFixture)
            {
                r.skipCurrentElement();
                continue;
            }
            QJsonObject o;
            quint32 id = Fixture::invalidId();
            while (r.readNextStartElement())
            {
                const QString tag = r.name().toString(), text = r.readElementText();
                if (tag == KXMLFixtureID)
                    id = text.toUInt();
                else if (tag == KXMLQLCFixtureDefManufacturer)
                    o.insert("manufacturer", text);
                else if (tag == KXMLQLCFixtureDefModel)
                    o.insert("model", text);
                else if (tag == KXMLQLCFixtureMode)
                    o.insert("mode", text);
                else if (tag == KXMLFixtureUniverse)
                    o.insert("fileUniverse", text.toLongLong());
            }
            if (id != Fixture::invalidId())
                out.insert(id, o);
        }
    }
    return out;
}

/** IDs in fester Reihenfolge mit schnellem „enthalten?“ (Auswahl aus feindlichen Dateien kann groß sein) */
struct IdSet
{
    QList<quint32> list;
    QSet<quint32> set;
    void add(quint32 id)
    {
        if (!set.contains(id))
        {
            set.insert(id);
            list.append(id);
        }
    }
    bool contains(quint32 id) const { return set.contains(id); }
    bool isEmpty() const { return list.isEmpty(); }
    int size() const { return list.size(); }
    quint32 at(int i) const { return list.at(i); }
    QList<quint32>::iterator begin() { return list.begin(); }
    QList<quint32>::iterator end() { return list.end(); }
    QList<quint32>::const_iterator begin() const { return list.begin(); }
    QList<quint32>::const_iterator end() const { return list.end(); }
};

void addOnce(IdSet &ids, quint32 id)
{
    ids.add(id);
}

QList<quint32> idList(const QJsonValue &v)
{
    IdSet out;
    for (const QJsonValue &x : v.toArray())
        if (x.isDouble() && x.toInteger(-1) >= 0 && x.toInteger() < 0xFFFFFFFFll)
            out.add(quint32(x.toInteger()));
    return out.list;
}

QJsonArray toJson(const QList<quint32> &ids)
{
    QJsonArray a;
    for (quint32 id : ids)
        a.append(qint64(id));
    return a;
}
/** Zuordnungen Datei → Projekt (Lampen, Gruppen, Paletten, Funktionen) */
struct MergeMaps
{
    QHash<quint32, quint32> fx, group, pal, fn, chg;
    /** LightDeck Console (Vorlagen): Lampe der Datei → Lampe anderen Typs im Projekt, Werte nach Bedeutung umrechnen (ldcfxconvert.cpp) */
    struct Conv
    {
        const Fixture *first = nullptr, *second = nullptr;
        LdcFxConvert::Plan plan;   ///< einmal je Paar vorbereitet
    };
    QHash<quint32, Conv> conv;
    QSet<quint32> created;   ///< neu angelegte Funktionen (IDs im Projekt)
};

/** Werte mit umgeschriebenen Lampen-IDs; Lampen in maps.conv werden umgerechnet, nicht Übernommenes fällt weg */
QList<SceneValue> mapValues(const QList<SceneValue> &in, const MergeMaps &maps)
{
    QList<SceneValue> out;
    QHash<quint32, QList<SceneValue>> byConv;
    for (SceneValue v : in)
    {
        if (maps.conv.contains(v.fxi))
            byConv[v.fxi].append(v);
        else if (maps.fx.contains(v.fxi))
        {
            v.fxi = maps.fx.value(v.fxi);
            out.append(v);
        }
    }
    for (auto it = byConv.constBegin(); it != byConv.constEnd(); ++it)
        out += maps.conv.value(it.key()).plan.convert(it.value());
    return out;
}

/**
 * Kopie einer Funktion der Datei mit umgeschriebenen Verweisen (noch ohne Namen und nicht im Doc).
 * droppedChGroups zählt Kanalgruppen in Szenen, die wegfallen. nullptr, wenn die Funktion nicht kopiert werden kann.
 */
Function *buildMergeCopy(Doc *doc, Function *from, const MergeMaps &maps, int &droppedChGroups)
{
    const QHash<quint32, quint32> &fxMap = maps.fx, &groupMap = maps.group, &palMap = maps.pal, &fnMap = maps.fn;
    Function *copy = nullptr;
    if (from->type() == Function::ShowType)
    {
        // Show::copyFrom würde die Funktionen der Spuren im Ziel-Doc kopieren (falsche IDs) – daher von Hand
        const Show *fromShow = qobject_cast<const Show *>(from);
        Show *show = new Show(doc);
        show->Function::copyFrom(from);
        show->setTimeDivision(fromShow->timeDivisionType(), fromShow->timeDivisionBPM());
        for (const Track *t : fromShow->tracks())
        {
            Track *nt = new Track(fnMap.value(t->getSceneID(), Function::invalidId()), show);
            nt->setName(t->name());
            nt->setMute(t->isMute());
            show->addTrack(nt);
            for (const ShowFunction *sf : t->showFunctions())
            {
                if (!fnMap.contains(sf->functionID()))
                    continue;
                ShowFunction *nsf = nt->createShowFunction(fnMap.value(sf->functionID()));
                nsf->setStartTime(sf->startTime());
                nsf->setDuration(sf->duration());
                nsf->setColor(sf->color());
                nsf->setLocked(sf->isLocked());
            }
        }
        copy = show;
    }
    else
    {
        copy = from->createCopy(doc, false);
    }
    if (copy == nullptr)
        return nullptr;

    switch (copy->type())
    {
        case Function::SceneType:
        {
            Scene *scene = qobject_cast<Scene *>(copy);
            Scene *fromScene = qobject_cast<Scene *>(from);
            for (quint32 id : scene->channelGroups())
                scene->removeChannelGroup(id);
            // Kanalgruppen mit ihrem Wert: nur übernommene (Zuordnung maps.chg), die anderen fallen weg
            const QList<quint32> chGroups = fromScene->channelGroups();
            const QList<uchar> chLevels = fromScene->channelGroupsLevels();
            for (int i = 0; i < chGroups.size(); i++)
            {
                if (!maps.chg.contains(chGroups.at(i)))
                {
                    droppedChGroups++;
                    continue;
                }
                scene->addChannelGroup(maps.chg.value(chGroups.at(i)));
                scene->setChannelGroupLevel(maps.chg.value(chGroups.at(i)), i < chLevels.size() ? chLevels.at(i) : 0);
            }
            scene->clear();
            for (quint32 id : fromScene->fixtures())
                if (fxMap.contains(id))
                    scene->addFixture(fxMap.value(id));
            for (quint32 id : fromScene->fixtureGroups())
                if (groupMap.contains(id))
                    scene->addFixtureGroup(groupMap.value(id));
            for (quint32 id : fromScene->palettes())
                if (palMap.contains(id))
                    scene->addPalette(palMap.value(id));
            for (const SceneValue &v : mapValues(fromScene->values(), maps))
                scene->setValue(v);
        }
        break;
        case Function::ChaserType:
        case Function::SequenceType:
        {
            Chaser *chaser = qobject_cast<Chaser *>(copy);
            for (int i = chaser->stepsCount() - 1; i >= 0; i--)
            {
                ChaserStep *st = chaser->stepAt(i);
                if (!fnMap.contains(st->fid))
                {
                    chaser->removeStep(i);
                    continue;
                }
                st->fid = fnMap.value(st->fid);
                QList<SceneValue> values = mapValues(st->values, maps);
                std::sort(values.begin(), values.end());
                st->values = values;
            }
            if (Sequence *sq = qobject_cast<Sequence *>(copy))
            {
                sq->setBoundSceneID(fnMap.value(sq->boundSceneID(), Function::invalidId()));
                // umgerechnete Lampen: alle Schritte brauchen dieselben Kanäle wie die gebundene Szene (QLC+ spielt sie sonst falsch)
                Scene *bound = qobject_cast<Scene *>(doc->function(sq->boundSceneID()));
                if (!maps.conv.isEmpty() && bound)
                {
                    auto key = [](const SceneValue &v) { return (quint64(v.fxi) << 32) | v.channel; };
                    QList<SceneValue> all = bound->values();
                    QSet<quint64> have;
                    for (const SceneValue &v : all)
                        have.insert(key(v));
                    for (int i = 0; i < chaser->stepsCount() && maps.created.contains(bound->id()); i++)
                        for (const SceneValue &v : chaser->stepAt(i)->values)
                            if (!have.contains(key(v)) && all.size() < 200000)
                            {
                                have.insert(key(v));
                                all.append(SceneValue(v.fxi, v.channel, 0));
                                bound->setValue(SceneValue(v.fxi, v.channel, 0));
                            }
                    std::sort(all.begin(), all.end());
                    for (int i = 0; i < chaser->stepsCount(); i++)
                    {
                        ChaserStep *st = chaser->stepAt(i);
                        QHash<quint64, uchar> byKey;
                        for (const SceneValue &v : st->values)
                            byKey.insert(key(v), v.value);
                        QList<SceneValue> aligned;
                        aligned.reserve(all.size());
                        for (const SceneValue &a : all)
                            aligned.append(SceneValue(a.fxi, a.channel, byKey.value(key(a), 0)));
                        st->values = aligned;
                    }
                }
            }
        }
        break;
        case Function::CollectionType:
        {
            Collection *coll = qobject_cast<Collection *>(copy);
            const QList<quint32> ids = coll->functions();
            for (quint32 id : ids)
                coll->removeFunction(id);
            for (quint32 id : ids)
                if (fnMap.contains(id))
                    coll->addFunction(fnMap.value(id));
        }
        break;
        case Function::EFXType:
        {
            EFX *efx = qobject_cast<EFX *>(copy);
            for (EFXFixture *ef : efx->fixtures())
            {
                if (!fxMap.contains(ef->head().fxi)
                    || (maps.conv.contains(ef->head().fxi) && ef->head().head >= maps.conv.value(ef->head().fxi).second->heads()))
                {
                    efx->removeFixture(ef);
                    delete ef;
                    continue;
                }
                GroupHead head(ef->head());
                head.fxi = fxMap.value(head.fxi);
                ef->setHead(head);
            }
        }
        break;
        case Function::RGBMatrixType:
        {
            RGBMatrix *m = qobject_cast<RGBMatrix *>(copy);
            const quint32 gid = qobject_cast<const RGBMatrix *>(from)->fixtureGroup();
            m->setFixtureGroup(groupMap.value(gid, FixtureGroup::invalidId()));
        }
        break;
        case Function::ScriptType:
        {
            Script *sc = qobject_cast<Script *>(copy);
            QString text = sc->data();
            auto remap = [&](const QRegularExpression &rx, const QHash<quint32, quint32> &map) {
                QString out;
                int last = 0;
                for (auto it = rx.globalMatch(text); it.hasNext();)
                {
                    const QRegularExpressionMatch m = it.next();
                    const quint32 id = m.captured(3).toUInt();
                    out += text.mid(last, m.capturedStart(3) - last);
                    // nicht übernommen: ungültige ID statt einer fremden Funktion/Lampe im Projekt
                    out += QString::number(map.value(id, 4294967295u));
                    last = m.capturedEnd(3);
                }
                out += text.mid(last);
                text = out;
            };
            remap(scriptFunctionRx(), fnMap);
            remap(scriptFixtureRx(), fxMap);
            sc->setData(text);
        }
        break;
        default:
        break;
    }
    return copy;
}

/**
 * Inhalt einer Funktion als vergleichbarer Text (ohne ID, Name und Ordner): Szenen über ihre Werte, Lampen, Gruppen, Paletten und
 * Zeiten (die Reihenfolge der Lampen zählt nicht), alles andere über das gespeicherte XML.
 */
QString functionKey(const Function *f)
{
    QString out = QString("%1|%2|%3|").arg(f->typeString()).arg(f->isVisible()).arg(int(f->blendMode()));
    if (const Scene *sc = qobject_cast<const Scene *>(f))
    {
        QStringList vals, ids;
        for (const SceneValue &v : sc->values())
            vals.append(QString("%1.%2=%3").arg(v.fxi).arg(v.channel).arg(v.value));
        vals.sort();
        QList<quint32> fx = sc->fixtures(), gr = sc->fixtureGroups(), pal = sc->palettes();
        std::sort(fx.begin(), fx.end()); std::sort(gr.begin(), gr.end()); std::sort(pal.begin(), pal.end());
        for (const QList<quint32> &l : { fx, gr, pal })
        {
            QStringList part;
            for (quint32 id : l)
                part.append(QString::number(id));
            ids.append(part.join(','));
        }
        return out + QString("%1|%2|%3|%4|%5|%6|%7").arg(vals.join(';'), ids.join('/'))
            .arg(sc->fadeInSpeed()).arg(sc->fadeOutSpeed()).arg(sc->duration()).arg(int(sc->tempoType())).arg(const_cast<Scene *>(sc)->channelGroups().size());
    }
    QString xml;
    QXmlStreamWriter w(&xml);
    f->saveXML(&w);
    const int tagEnd = xml.indexOf('>');   // Kopf <Function ID=… Name=… Path=…> weglassen
    return out + (tagEnd >= 0 ? xml.mid(tagEnd + 1) : xml);
}

/** gleiche Funktion im Projekt (gleiche Art, gleicher Name, gleicher Inhalt), außer den IDs in avoid */
Function *sameFunction(Doc *doc, const Function *copy, const QString &name, const QSet<quint32> &avoid)
{
    QString key;
    for (Function *o : doc->functions())
    {
        if (o->type() != copy->type() || o->name() != name || avoid.contains(o->id()))
            continue;
        if (key.isEmpty())
            key = functionKey(copy);
        if (functionKey(o) == key)
            return o;
    }
    return nullptr;
}

} // namespace

/*********************************************************************
 * Eigene Gerätedefinitionen aus der Datei (Abschnitt <LightDeckFixtureDefs> von project.export)
 *********************************************************************/

QHash<QString, QString> LdcApi::embeddedFixtureDefs(QByteArray &xml, QJsonArray *installed, const QSet<QString> *only)
{
    // only: nur diese („Hersteller\nModell“) installieren
    // installed == nullptr: nur lesen (Vorschau), sonst fehlende Definitionen in die Bibliothek; der Abschnitt wird entfernt.
    // Vorhandene Definitionen gleichen Namens bleiben unverändert.
    QHash<QString, QString> embedded;   // „Hersteller\nModell“ → Definition aus der Datei
    const int b0 = xml.indexOf("<LightDeckFixtureDefs"), b1 = xml.indexOf("</LightDeckFixtureDefs>");
    if (b0 < 0 || b1 <= b0)
        return embedded;
    QXmlStreamReader r(xml.mid(b0, b1 - b0 + 23));
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    static const QRegularExpression nameRx("^[A-Za-z0-9][A-Za-z0-9._ -]{0,80}\\.qxf$");
    while (!r.atEnd())
    {
        if (r.readNext() != QXmlStreamReader::StartElement || r.name() != QLatin1String("Definition"))
            continue;
        const QString file = r.attributes().value("File").toString();
        const QString manu = r.attributes().value("Manufacturer").toString(), model = r.attributes().value("Model").toString();
        const QString data = QString::fromUtf8(QByteArray::fromBase64(r.readElementText().toLatin1()));
        if (!nameRx.match(file).hasMatch() || file.contains("..") || !data.contains("<FixtureDefinition") || data.size() > 1024 * 1024)
            continue;
        if (embedded.size() >= 200)   // feindliche Datei: nicht beliebig viele
            break;
        // Hersteller/Modell der Attribute müssen zum Inhalt passen
        auto tagText = [&data](const QString &tag) {
            QXmlStreamReader x(data);
            while (!x.atEnd())
                if (x.readNext() == QXmlStreamReader::StartElement && x.name() == tag)
                    return x.readElementText();
            return QString();
        };
        if (tagText(KXMLQLCFixtureDefManufacturer) != manu || tagText(KXMLQLCFixtureDefModel) != model)
            continue;
        embedded.insert(manu + "\n" + model, data);
        if (installed == nullptr || cache->fixtureDef(manu, model) != nullptr || (only && !only->contains(manu + "\n" + model)))
            continue;
        // höchstens 50 je Datei; eine vorhandene Datei gleichen Namens nie überschreiben
        if (installed->size() >= 50 || QLCFixtureDefCache::userDefinitionDirectory().exists(file))
            continue;
        if (cache->storeFixtureDef(file, data))
            installed->append(manu + " " + model);
    }
    xml.remove(b0, b1 - b0 + 23);
    return embedded;
}

void LdcApi::insertFixtureDefs(QByteArray &xml, const QList<Fixture *> &fixtures, int &count) const
{
    // eigene Gerätedefinitionen der Lampen mitliefern (auf einem anderen Gerät wieder hochladbar); QLC+ selbst überspringt den
    // unbekannten Abschnitt
    auto attr = [](QString t) { return t.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;"); };
    QSet<const QLCFixtureDef *> seen;
    QByteArray block("<LightDeckFixtureDefs>\n");
    for (const Fixture *fx : fixtures)
    {
        const QLCFixtureDef *d = fx->fixtureDef();
        if (d == nullptr || seen.contains(d))
            continue;
        // eingebaute Smart-Home-Gerätetypen ebenfalls mitliefern: QLC+ selbst kennt sie nicht
        QString builtinFile;
        const QString builtin = LdcSmartHomeTypes::isBuiltin(d) ? LdcSmartHomeTypes::builtinXml(d->manufacturer(), d->model(), &builtinFile)
                                                                : QString();
        if (builtin.isEmpty() && (!d->isUser() || d->definitionSourceFile().isEmpty()))
            continue;
        seen.insert(d);
        QByteArray data;
        QString fileName = builtinFile;
        if (!builtin.isEmpty())
            data = builtin.toUtf8();
        else
        {
            QFile f(d->definitionSourceFile());
            if (!f.open(QIODevice::ReadOnly))
                continue;
            data = f.readAll();
            fileName = QFileInfo(f.fileName()).fileName();
        }
        block += QString(" <Definition File=\"%1\" Manufacturer=\"%2\" Model=\"%3\">")
                     .arg(fileName.toHtmlEscaped(), attr(d->manufacturer()), attr(d->model())).toUtf8()
                 + data.toBase64() + "</Definition>\n";
        count++;
    }
    block += "</LightDeckFixtureDefs>\n";
    const int end = xml.lastIndexOf("</Workspace>");
    if (!seen.isEmpty() && end > 0)
        xml.insert(end, block);
}

/*********************************************************************
 * project.export.subset – nur gewählte Funktionen mit allem, was sie brauchen (z. B. ein Lied zum Weitergeben)
 *********************************************************************/

QJsonValue LdcApi::exportSubset(const QJsonObject &params, QString &errCode, QString &errMsg)
{
    // "functions", "groups", "fixtures": was mit soll; Unterfunktionen, Lampen, Gruppen und Paletten kommen automatisch dazu.
    // Die Datei ist eine gewöhnliche .qxw (ohne Ein-/Ausgänge und Oberfläche), project.merge kann sie übernehmen.
    QList<quint32> wantFn, wantFx, wantGroups, wantPal, wantChg;
    for (quint32 id : idList(params.value("functions")))
        if (m_doc->function(id) != nullptr)
            addOnce(wantFn, id);
    for (quint32 id : idList(params.value("groups")))
        if (m_doc->fixtureGroup(id) != nullptr)
            addOnce(wantGroups, id);
    for (quint32 id : idList(params.value("fixtures")))
        if (m_doc->fixture(id) != nullptr)
            addOnce(wantFx, id);
    if (wantFn.isEmpty() && wantGroups.isEmpty() && wantFx.isEmpty())
    {
        errCode = "invalid";
        errMsg = "Nichts zum Exportieren ausgewählt";
        return QJsonValue();
    }
    for (int i = 0; i < wantFn.size(); i++)   // wächst beim Durchlaufen
    {
        const Deps d = dependencies(m_doc, m_doc->function(wantFn.at(i)));
        for (quint32 id : d.functions)
            addOnce(wantFn, id);
        for (quint32 id : d.fixtures)
            addOnce(wantFx, id);
        for (quint32 id : d.groups)
            addOnce(wantGroups, id);
        for (quint32 id : d.palettes)
            addOnce(wantPal, id);
        for (quint32 id : d.chgroups)
            addOnce(wantChg, id);
    }
    for (quint32 gid : wantGroups)
        for (quint32 id : m_doc->fixtureGroup(gid)->fixtureList())
            addOnce(wantFx, id);
    for (quint32 cid : wantChg)
        for (quint32 id : chgroupFixtures(m_doc->channelsGroup(cid)))
            addOnce(wantFx, id);
    std::sort(wantFn.begin(), wantFn.end());
    std::sort(wantFx.begin(), wantFx.end());

    QByteArray xml;
    QList<Fixture *> fixtures;
    {
        QBuffer buf(&xml);
        buf.open(QIODevice::WriteOnly);
        QXmlStreamWriter w(&buf);
        w.setAutoFormatting(true);
        w.writeStartDocument();
        w.writeDTD("<!DOCTYPE Workspace>");
        w.writeStartElement(kWorkspace);
        w.writeAttribute("xmlns", KXMLQLCplusNamespace + kWorkspace);
        w.writeStartElement(KXMLQLCCreator);
        w.writeTextElement(KXMLQLCCreatorName, "LightDeck Console");
        w.writeTextElement(KXMLQLCCreatorVersion, QStringLiteral(APPVERSION));
        w.writeEndElement();
        w.writeStartElement(KXMLQLCEngine);
        for (quint32 id : wantFx)
            if (Fixture *fx = m_doc->fixture(id))
            {
                fx->saveXML(&w);
                fixtures.append(fx);
            }
        for (quint32 id : wantGroups)
            m_doc->fixtureGroup(id)->saveXML(&w);
        for (quint32 id : wantChg)
            m_doc->channelsGroup(id)->saveXML(&w);
        for (quint32 id : wantPal)
            if (QLCPalette *p = m_doc->palette(id))
                p->saveXML(&w);
        for (quint32 id : wantFn)
            m_doc->function(id)->saveXML(&w);
        w.writeEndElement();   // Engine
        w.writeEndElement();   // Workspace
        w.writeEndDocument();
    }
    int defs = 0;
    insertFixtureDefs(xml, fixtures, defs);
    return QJsonObject{ { "format", "qxw" }, { "xml", QString::fromUtf8(xml) }, { "definitions", defs },
                        { "functions", toJson(wantFn) }, { "fixtures", toJson(wantFx) }, { "groups", toJson(wantGroups) },
                        { "palettes", toJson(wantPal) } };
}

/*********************************************************************
 * project.merge.preview / project.merge
 *********************************************************************/


QJsonValue LdcApi::dispatchMerge(const QString &method, const QJsonObject &params, bool mayInstall, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    QByteArray xml = params.value("xml").toString().toUtf8();
    if (!xml.contains("<Workspace"))
        return fail("invalid", "\"xml\" ist kein QLC+-Projekt (Workspace fehlt)");
    if (xml.size() > 64 * 1024 * 1024)
        return fail("invalid", "Die Projektdatei ist zu groß");
    // LightDeck Console: Vorlage (Paket 4) – im Server nochmals bereinigen (keine Skripte, Audio/Video, Ausgänge); fremde Dateipfade
    // entschärfen, bevor QLC+ Bilder oder Audio lädt (ldcapi_template.cpp)
    if (params.value("template").toBool())
    {
        QJsonObject removed;
        xml = templateSanitize(xml, removed);
        if (xml.isEmpty())
            return fail("invalid", "Die Projektdatei konnte nicht gelesen werden");
    }
    neutralizeFilePaths(xml, false);

    const bool preview = method == "project.merge.preview";
    QJsonArray installed, modeNotes, notes;
    // feindliche Datei: grob zählen, bevor etwas geladen oder installiert wird
    if (xml.count("<Fixture>") > 10000 || xml.count("<Function ") > 20000 || xml.count("<Step ") > 200000)
        return fail("invalid", "Die Projektdatei enthält zu viele Einträge");
    for (const QJsonObject &o : rawFixtures(xml))
        if (o.value("fileUniverse").toDouble() < 0 || o.value("fileUniverse").toDouble() >= 64)
            return fail("invalid", "Die Projektdatei enthält Lampen in ungültigen Universen");
    // "installDefinitions": true (Standard) – fehlende Gerätetypen aus der Datei in die Bibliothek („auf dem Gerät speichern“),
    // false – keine (Lampen werden dann „Generic“), Liste „Hersteller\nModell“ – nur diese
    const QJsonValue instParam = params.value("installDefinitions");
    // Gerätetypen auf dem Gerät speichern dürfen nur Admins (wie library.definition.install); sonst nur lesen
    const bool installDefs = (instParam.isArray() || instParam.toBool(true)) && mayInstall;
    if (!preview && !mayInstall && (instParam.isArray() ? !instParam.toArray().isEmpty() : instParam.toBool(true)) && xml.contains("<LightDeckFixtureDefs"))
        notes.append(QStringLiteral("Gerätetypen aus der Datei auf dem Gerät speichern dürfen nur Admins"));
    QSet<QString> instOnly;
    for (const QJsonValue &v : instParam.toArray())
        if (instOnly.size() < 1000)
            instOnly.insert(v.toString().left(400));
    const QHash<QString, QString> embedded = embeddedFixtureDefs(xml, preview || !installDefs ? nullptr : &installed,
                                                                 instParam.isArray() ? &instOnly : nullptr);
    // Lampen so lesen, wie sie in der Datei stehen (vor der Modus-Zuordnung)
    const QHash<quint32, QJsonObject> raw = rawFixtures(xml);
    // LightDeck-Daten der Datei (Lieder, Layouts …) – feindliche Eingabe, Grenzen in ldcmergeextra.cpp
    QString sectionError;
    const QJsonObject ldSrc = LdcMergeExtra::readSection(xml, &sectionError);
    if (!sectionError.isEmpty())
        notes.append(sectionError);
    if (!preview)
        modeNotes = fixImportModes(xml, installDefs ? embedded : QHash<QString, QString>());

    MergeSource source(m_doc);
    if (!source.load(xml))
        return fail("invalid", "Die Projektdatei konnte nicht gelesen werden");
    Doc *src = source.doc;
    if (src->fixtures().size() > 10000 || src->functions().size() > 20000 || src->fixtureGroups().size() > 2000
        || src->channelsGroups().size() > 2000 || src->palettes().size() > 5000)
        return fail("invalid", "Die Projektdatei enthält zu viele Einträge");
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    // Hülle für Pläne: zusammen höchstens 200 000 Funktionen je Aufruf (viele Pläne × große Abläufe)
    int closureBudget = 200000;
    const LdcMergeExtra::Closure closure = [src, &closureBudget](const QList<quint32> &ids) {
        const QList<quint32> out = functionClosure(src, ids, qMax(1, qMin(25000, closureBudget)));
        closureBudget -= out.size();
        return out;
    };
    const bool matchExisting = params.value("matchExisting").toBool(false);
    // "reuseGroups": gleiche Gruppe (gleicher Name, gleiche Köpfe nach der Zuordnung) weiterbenutzen statt „ (2)“ anzulegen
    const bool reuseGroups = params.value("reuseGroups").toBool(false);
    // "reuseFunctions": Funktionen der Datei, die durch eine gleiche vorhandene Funktion (Art, Name, Inhalt nach der Zuordnung)
    // ersetzt werden dürfen (true = alle); "reuseAvoid": Funktionen des Projekts, die dafür nicht in Frage kommen
    QSet<quint32> reuseFn, reuseAvoid;
    const bool reuseAll = params.value("reuseFunctions").toBool(false);
    for (quint32 id : idList(params.value("reuseFunctions")))
        reuseFn.insert(id);
    for (quint32 id : idList(params.value("reuseAvoid")))
        reuseAvoid.insert(id);
    if (reuseAll)
        for (const Function *f : src->functions())
            reuseFn.insert(f->id());
    QHash<quint32, quint32> fixtureMap;
    const QJsonObject fmap = params.value("fixtureMap").toObject();
    for (auto it = fmap.constBegin(); it != fmap.constEnd(); ++it)
    {
        bool ok = false;
        const quint32 from = it.key().toUInt(&ok);
        if (ok && it.value().isDouble() && it.value().toInteger(-1) >= 0)
        {
            // nur auf eine Lampe mit gleich vielen Kanälen (sonst träfen Szenenwerte die Nachbarlampen)
            const Fixture *a = src->fixture(from), *b = m_doc->fixture(quint32(it.value().toInteger()));
            if (a && b && a->channels() == b->channels())
                fixtureMap.insert(from, b->id());
        }
    }

    // LightDeck Console (Vorlagen): "fixtureConvert" – Lampe der Datei → vorhandene Lampe beliebigen Typs, Szenenwerte werden nach
    // der Bedeutung der Kanäle umgerechnet (ldcfxconvert.cpp); "omitFixtures" – Lampen der Datei weglassen (ihre Werte fallen weg)
    QHash<quint32, quint32> convertMap;
    const QJsonObject cmap = params.value("fixtureConvert").toObject();
    if (cmap.size() > 10000)
        return fail("invalid", "\"fixtureConvert\" hat zu viele Einträge");
    for (auto it = cmap.constBegin(); it != cmap.constEnd(); ++it)
    {
        bool ok = false;
        const quint32 from = it.key().toUInt(&ok);
        if (!ok || !it.value().isDouble() || it.value().toInteger(-1) < 0 || fixtureMap.contains(from))
            continue;
        if (src->fixture(from) && m_doc->fixture(quint32(it.value().toInteger())))
            convertMap.insert(from, quint32(it.value().toInteger()));
    }
    QSet<quint32> omitFx;
    for (quint32 id : idList(params.value("omitFixtures")))
        if (!fixtureMap.contains(id) && !convertMap.contains(id))
            omitFx.insert(id);

    // "names": je Art und ID der Datei bei gleichem Namen "rename" (Standard, „ (2)“), "existing" (vorhandenes benutzen) oder
    // "replace" (nur Funktionen gleicher Art außer Shows: Inhalt der vorhandenen ersetzen, ID und Verweise bleiben)
    const QJsonObject names = params.value("names").toObject();
    auto nameMode = [&](const char *kind, quint32 id) {
        const QString m = names.value(QLatin1String(kind)).toObject().value(QString::number(id)).toString();
        return m == QLatin1String("existing") || m == QLatin1String("replace") ? m : QStringLiteral("rename");
    };
    auto fnClash = [&](const Function *f) -> Function * {
        Function *any = nullptr;
        for (Function *o : m_doc->functions())
            if (o->name() == f->name())
            {
                if (o->type() == f->type())
                    return o;
                if (any == nullptr)
                    any = o;
            }
        return any;
    };
    auto groupClash = [&](const FixtureGroup *g) -> FixtureGroup * {
        for (FixtureGroup *o : m_doc->fixtureGroups())
            if (o->name() == g->name())
                return o;
        return nullptr;
    };
    auto palClash = [&](const QLCPalette *p) -> QLCPalette * {
        for (QLCPalette *o : m_doc->palettes())
            if (o->name() == p->name() && o->type() == p->type())
                return o;
        return nullptr;
    };
    auto chgClash = [&](const ChannelsGroup *g) -> ChannelsGroup * {
        for (ChannelsGroup *o : m_doc->channelsGroups())
            if (o->name() == g->name())
                return o;
        return nullptr;
    };
    auto useExistingFn = [&](const Function *f) -> Function * {
        Function *o = nameMode("functions", f->id()) == QLatin1String("existing") ? fnClash(f) : nullptr;
        return o && o->type() == f->type() ? o : nullptr;
    };
    auto replaceTarget = [&](const Function *f) -> Function * {
        Function *o = nameMode("functions", f->id()) == QLatin1String("replace") ? fnClash(f) : nullptr;
        return o && o->type() == f->type() && f->type() != Function::ShowType ? o : nullptr;
    };

    // gleiche Lampe im aktuellen Projekt: gleicher Name, Hersteller, Modell und Modus
    auto existingMatch = [&](const Fixture *fx) -> Fixture * {
        const QLCFixtureDef *d = fx->fixtureDef();
        const QLCFixtureMode *m = fx->fixtureMode();
        for (Fixture *o : m_doc->fixtures())
        {
            const QLCFixtureDef *od = o->fixtureDef();
            const QLCFixtureMode *om = o->fixtureMode();
            if (o->name() == fx->name() && d && od && m && om && d->manufacturer() == od->manufacturer()
                && d->model() == od->model() && m->name() == om->name() && o->channels() == fx->channels())
                return o;
        }
        return nullptr;
    };

    if (preview)
    {
        QJsonArray fixtures, groups, functions, palettes, chgroups, definitions;
        QList<Fixture *> fxs = src->fixtures();
        std::sort(fxs.begin(), fxs.end(), [](const Fixture *a, const Fixture *b) { return a->id() < b->id(); });
        const int pool = poolUniverse();
        QHash<const Fixture *, QStringList> ownCaps;   // Fähigkeiten der Lampen im Projekt ("compatible"), einmal ermittelt
        int comparePairs = 0;
        for (const Fixture *fx : fxs)
        {
            QJsonObject o = raw.value(fx->id());
            const QString manu = o.value("manufacturer").toString(), model = o.value("model").toString();
            const bool generic = model == KXMLFixtureGeneric || model == KXMLFixtureRGBPanel;
            const Fixture *match = existingMatch(fx);
            o.insert("id", qint64(fx->id()));
            o.insert("name", fx->name());
            o.insert("universe", qint64(fx->universe()) + 1);
            o.insert("address", qint64(fx->address()) + 1);
            o.insert("channels", qint64(fx->channels()));
            // known: Gerätetyp ist in der Bibliothek oder in der Datei enthalten (sonst wird die Lampe zu „Generic“)
            o.insert("known", generic || cache->fixtureDef(manu, model) != nullptr || embedded.contains(manu + "\n" + model));
            o.insert("embedded", embedded.contains(manu + "\n" + model));
            o.insert("match", match ? QJsonValue(qint64(match->id())) : QJsonValue());
            o.insert("inLibrary", generic || cache->fixtureDef(manu, model) != nullptr);
            // Lampen gleichen Typs und Modus im aktuellen Projekt (zum Zuordnen statt neu anlegen)
            QJsonArray candidates;
            for (const Fixture *t : m_doc->fixtures())
            {
                const QLCFixtureDef *td = t->fixtureDef();
                const QLCFixtureMode *tm = t->fixtureMode();
                if (td == nullptr || tm == nullptr || td->manufacturer() != manu || td->model() != model
                    || tm->name() != o.value("mode").toString() || t->channels() != fx->channels())
                    continue;
                candidates.append(QJsonObject{ { "id", qint64(t->id()) }, { "name", t->name() },
                                               { "universe", qint64(t->universe()) + 1 }, { "address", qint64(t->address()) + 1 } });
            }
            o.insert("candidates", candidates);
            // LightDeck Console (Vorlagen, "compatible"): Fähigkeiten und passende Lampen auch anderen Typs (bestes zuerst)
            if (params.value("compatible").toBool() && fixtures.size() < 1000)
            {
                const QStringList fromCaps = LdcFxConvert::caps(fx);
                o.insert("caps", QJsonArray::fromStringList(fromCaps));
                if (ownCaps.isEmpty())
                    for (const Fixture *t : m_doc->fixtures())
                        if (ownCaps.size() < 2000)
                            ownCaps.insert(t, LdcFxConvert::caps(t));
                QList<QPair<int, QJsonObject>> fits;
                for (const Fixture *t : m_doc->fixtures())
                {
                    if (!ownCaps.contains(t) || ++comparePairs > 200000)   // höchstens 200 000 Vergleiche je Vorschau
                        break;
                    QJsonObject c = LdcFxConvert::compare(fx, t, fromCaps, ownCaps.value(t));
                    if (!c.value("compatible").toBool())
                        continue;
                    c.insert("id", qint64(t->id()));
                    c.insert("name", t->name());
                    c.insert("universe", qint64(t->universe()) + 1);
                    c.insert("address", qint64(t->address()) + 1);
                    c.insert("type", t->fixtureDef() ? t->fixtureDef()->manufacturer() + " " + t->fixtureDef()->model() : QString());
                    fits.append(qMakePair(c.value("score").toInt(), c));
                }
                std::stable_sort(fits.begin(), fits.end(), [](const auto &x, const auto &y) { return x.first > y.first; });
                QJsonArray compatible;
                for (int i = 0; i < fits.size() && i < 12; i++)
                    compatible.append(fits.at(i).second);
                o.insert("compatible", compatible);
            }
            // alte Adresse im aktuellen Projekt noch frei (und nicht im Vorrat)?
            bool free = fx->address() + fx->channels() <= 512 && int(fx->universe()) != pool;
            for (quint32 i = 0; free && i < fx->channels(); i++)
                free = m_doc->fixtureForAddress((fx->universe() << 9) + fx->address() + i) == Fixture::invalidId();
            o.insert("free", free);
            fixtures.append(o);
        }
        for (const FixtureGroup *g : src->fixtureGroups())
        {
            const FixtureGroup *c = groupClash(g);
            groups.append(QJsonObject{ { "id", qint64(g->id()) }, { "name", g->name() }, { "fixtures", toJson(g->fixtureList()) },
                                       { "clash", c ? QJsonValue(qint64(c->id())) : QJsonValue() } });
        }
        for (const ChannelsGroup *g : src->channelsGroups())
        {
            const ChannelsGroup *c = chgClash(g);
            chgroups.append(QJsonObject{ { "id", qint64(g->id()) }, { "name", g->name() }, { "fixtures", toJson(chgroupFixtures(g)) },
                                         { "channels", g->getChannels().size() }, { "clash", c ? QJsonValue(qint64(c->id())) : QJsonValue() } });
        }
        for (const QLCPalette *p : src->palettes())
        {
            const QLCPalette *c = palClash(p);
            palettes.append(QJsonObject{ { "id", qint64(p->id()) }, { "name", p->name() }, { "type", QLCPalette::typeToString(p->type()) },
                                         { "clash", c ? QJsonValue(qint64(c->id())) : QJsonValue() } });
        }
        for (auto it = embedded.constBegin(); it != embedded.constEnd(); ++it)
        {
            const QString manu = it.key().section('\n', 0, 0), model = it.key().section('\n', 1);
            definitions.append(QJsonObject{ { "manufacturer", manu }, { "model", model }, { "inLibrary", cache->fixtureDef(manu, model) != nullptr } });
        }
        QList<Function *> fns = src->functions();
        std::sort(fns.begin(), fns.end(), [](const Function *a, const Function *b) { return a->id() < b->id(); });
        // "reuseFunctions": durchspielen, welche Funktionen eine gleiche vorhandene weiterbenutzen würden – mit der Lampen-Zuordnung
        // "fixtureMap" und "reuseGroups" wie beim Übernehmen; neue Lampen, Gruppen, Paletten und Funktionen bekommen Platzhalter-IDs
        QHash<quint32, quint32> reuseOf;
        if (!reuseFn.isEmpty())
        {
            MergeMaps sim;
            quint32 placeholder = 0xF0000000;
            for (const Fixture *fx : fxs)
                sim.fx.insert(fx->id(), fixtureMap.contains(fx->id()) && m_doc->fixture(fixtureMap.value(fx->id())) ? fixtureMap.value(fx->id()) : placeholder++);
            for (const FixtureGroup *g : src->fixtureGroups())
            {
                quint32 to = placeholder++;
                if (reuseGroups)
                {
                    QList<GroupHead> want;
                    const QMap<QLCPoint, GroupHead> heads = g->headsMap();
                    for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
                        want.append(GroupHead(sim.fx.value(it.value().fxi, Fixture::invalidId()), it.value().head));
                    for (const FixtureGroup *o : m_doc->fixtureGroups())
                        if (o->name() == g->name() && o->headList() == want)
                            to = o->id();
                }
                sim.group.insert(g->id(), to);
            }
            for (const QLCPalette *pal : src->palettes())
                sim.pal.insert(pal->id(), placeholder++);
            for (const ChannelsGroup *g : src->channelsGroups())
                sim.chg.insert(g->id(), placeholder++);
            int dropped = 0;
            QSet<quint32> visiting;
            int depth = 0;
            std::function<void(Function *)> simulate = [&](Function *f) {
                if (sim.fn.contains(f->id()) || visiting.contains(f->id()) || depth >= 200)
                    return;
                visiting.insert(f->id());
                depth++;
                struct Leave { int &d; ~Leave() { d--; } } leave{ depth };
                for (quint32 dep : dependencies(src, f).functions)
                    if (Function *d = src->function(dep))
                        simulate(d);
                quint32 to = placeholder++;
                if (reuseFn.contains(f->id()))
                {
                    std::unique_ptr<Function> copy(buildMergeCopy(m_doc, f, sim, dropped));
                    if (copy)
                        if (const Function *same = sameFunction(m_doc, copy.get(), f->name(), reuseAvoid))
                            reuseOf.insert(f->id(), to = same->id());
                }
                sim.fn.insert(f->id(), to);
            };
            for (Function *f : fns)
                simulate(f);
        }
        for (const Function *f : fns)
        {
            const Deps d = dependencies(src, f);
            QList<quint32> fx = d.fixtures;
            for (quint32 gid : d.groups)
                for (quint32 id : src->fixtureGroup(gid)->fixtureList())
                    addOnce(fx, id);
            const Function *c = fnClash(f);
            functions.append(QJsonObject{ { "id", qint64(f->id()) }, { "name", f->name() }, { "type", f->typeString() },
                                          { "path", f->path(true) }, { "visible", f->isVisible() },
                                          { "uses", toJson(d.functions) }, { "fixtures", toJson(fx) },
                                          { "groups", toJson(d.groups) }, { "palettes", toJson(d.palettes) }, { "chgroups", toJson(d.chgroups) },
                                          { "reuse", reuseOf.contains(f->id()) ? QJsonValue(qint64(reuseOf.value(f->id()))) : QJsonValue() },
                                          // gleichnamige Funktion im Projekt: sameType = „vorhandene benutzen“ möglich, replace = „ersetzen“ möglich
                                          { "clash", c ? QJsonValue(QJsonObject{ { "id", qint64(c->id()) }, { "type", c->typeString() },
                                                                                 { "sameType", c->type() == f->type() },
                                                                                 { "replace", c->type() == f->type() && f->type() != Function::ShowType } })
                                                       : QJsonValue() } });
        }
        return QJsonObject{ { "fixtures", fixtures }, { "groups", groups }, { "functions", functions }, { "palettes", palettes },
                            { "channelGroups", chgroups }, { "definitions", definitions },
                            { "extra", LdcMergeExtra::preview(ldSrc, pd->data(), closure) },
                            { "pool", pool >= 0 ? QJsonValue(pool + 1) : QJsonValue() }, { "notes", notes } };
    }

    // --- Auswahl vervollständigen: alles, was gewählte Funktionen, Gruppen und LightDeck-Einträge brauchen
    IdSet wantFx, wantGroups, wantPal, wantFn, wantChg;
    const QList<quint32> reqFx = idList(params.value("fixtures")), reqGroups = idList(params.value("groups")),
                         reqPal = idList(params.value("palettes")), reqFn = idList(params.value("functions")),
                         reqChg = idList(params.value("channelGroups"));
    int unknown = 0;
    for (quint32 id : reqFx)
        src->fixture(id) ? addOnce(wantFx, id) : void(++unknown);
    for (quint32 id : reqGroups)
        src->fixtureGroup(id) ? addOnce(wantGroups, id) : void(++unknown);
    for (quint32 id : reqPal)
        src->palette(id) ? addOnce(wantPal, id) : void(++unknown);
    for (quint32 id : reqFn)
        src->function(id) ? addOnce(wantFn, id) : void(++unknown);
    for (quint32 id : reqChg)
        src->channelsGroup(id) ? addOnce(wantChg, id) : void(++unknown);
    LdcMergeExtra::Selection xsel = LdcMergeExtra::selection(ldSrc, params.value("extra").toObject(), unknown);
    const LdcMergeExtra::Refs xr = LdcMergeExtra::refs(ldSrc, pd->data(), xsel, names, closure);
    for (quint32 id : xr.functions)
        if (src->function(id))
            addOnce(wantFn, id);
    for (quint32 id : xr.fixtures)
        if (src->fixture(id))
            addOnce(wantFx, id);
    for (quint32 id : xr.groups)
        if (src->fixtureGroup(id))
            addOnce(wantGroups, id);
    for (quint32 id : xr.chgroups)
        if (src->channelsGroup(id))
            addOnce(wantChg, id);
    if (unknown)
        notes.append(QString("%1 gewählte Einträge gibt es in der Datei nicht").arg(unknown));
    for (int i = 0; i < wantFn.size(); i++)   // wächst beim Durchlaufen
    {
        const Function *f = src->function(wantFn.at(i));
        if (useExistingFn(f))
            continue;   // vorhandene benutzen: braucht nichts aus der Datei
        const Deps d = dependencies(src, f);
        for (quint32 id : d.functions)
            addOnce(wantFn, id);
        for (quint32 id : d.fixtures)
            addOnce(wantFx, id);
        for (quint32 id : d.groups)
            addOnce(wantGroups, id);
        for (quint32 id : d.palettes)
            addOnce(wantPal, id);
        for (quint32 id : d.chgroups)
            addOnce(wantChg, id);
    }
    for (quint32 gid : wantGroups)
        if (!(nameMode("groups", gid) == QLatin1String("existing") && groupClash(src->fixtureGroup(gid))))
            for (quint32 id : src->fixtureGroup(gid)->fixtureList())
                addOnce(wantFx, id);
    for (quint32 cid : wantChg)
        if (!(nameMode("channelGroups", cid) == QLatin1String("existing") && chgClash(src->channelsGroup(cid))))
            for (quint32 id : chgroupFixtures(src->channelsGroup(cid)))
                if (src->fixture(id))
                    addOnce(wantFx, id);
    if (!omitFx.isEmpty())
    {
        IdSet keep;
        for (quint32 id : wantFx)
            if (!omitFx.contains(id))
                keep.add(id);
        if (keep.size() != wantFx.size())
            notes.append(QString("%1 Lampen weggelassen").arg(wantFx.size() - keep.size()));
        wantFx = keep;
    }
    if (wantFx.isEmpty() && wantGroups.isEmpty() && wantPal.isEmpty() && wantFn.isEmpty() && wantChg.isEmpty() && xsel.isEmpty())
        return fail("invalid", "Nichts zum Übernehmen ausgewählt");

    auto extra = [](const IdSet &all, const QList<quint32> &req) {
        const QSet<quint32> r(req.begin(), req.end());
        QList<quint32> out;
        for (quint32 id : all)
            if (!r.contains(id))
                out.append(id);
        return out;
    };
    const QJsonObject autoAdded{ { "fixtures", toJson(extra(wantFx, reqFx)) }, { "groups", toJson(extra(wantGroups, reqGroups)) },
                                 { "functions", toJson(extra(wantFn, reqFn)) }, { "palettes", toJson(extra(wantPal, reqPal)) },
                                 { "channelGroups", toJson(extra(wantChg, reqChg)) }, { "songs", QJsonArray::fromStringList(xr.songs) } };
    const int autoCount = autoAdded.value("fixtures").toArray().size() + autoAdded.value("groups").toArray().size()
                          + autoAdded.value("functions").toArray().size() + autoAdded.value("palettes").toArray().size()
                          + autoAdded.value("channelGroups").toArray().size() + xr.songs.size();
    if (autoCount)
        notes.append(QString("%1 benötigte Einträge wurden automatisch mit übernommen").arg(autoCount));

    Tardis *tardis = Tardis::instance();
    std::unique_ptr<TardisGroup> undoStep(tardis ? new TardisGroup : nullptr);   // alles ein Rückgängig-Schritt
    const quint32 undoGroup = tardis ? tardis->activeGroup() : 0;   // Kennung des Schritts (gezielt zurücknehmen)
    int created = 0;   // Rückgängig-Aktionen (neu angelegte Lampen, Gruppen, Paletten, Funktionen)

    // --- Lampen
    MergeMaps maps;
    QHash<quint32, quint32> &fxMap = maps.fx, &groupMap = maps.group, &palMap = maps.pal, &fnMap = maps.fn, &chgMap = maps.chg;
    QSet<quint32> newFx, newFn, newChg;
    QJsonArray fxOut, groupOut, palOut, fnOut, chgOut;
    QSet<QString> fxNames;
    for (const Fixture *o : m_doc->fixtures())
        fxNames.insert(o->name());
    std::sort(wantFx.begin(), wantFx.end());
    // "addressing": je Lampe der Datei "next" (Standard: alte Adresse, sonst die nächste freie) oder "pool" (in den Vorrat)
    const QJsonObject addressing = params.value("addressing").toObject();
    int poolIdx = poolUniverse();
    int generic = 0, moved = 0, pooled = 0, poolFull = 0;
    for (quint32 fid : wantFx)
    {
        Fixture *from = src->fixture(fid);
        // anderer Typ ("fixtureConvert"): vorhandene Lampe benutzen, Werte werden beim Kopieren der Funktionen umgerechnet
        if (Fixture *conv = convertMap.contains(fid) ? m_doc->fixture(convertMap.value(fid)) : nullptr)
        {
            fxMap.insert(fid, conv->id());
            maps.conv.insert(fid, MergeMaps::Conv{ from, conv, LdcFxConvert::Plan(from, conv) });
            fxOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(conv->id()) }, { "name", conv->name() },
                                      { "reused", true }, { "converted", true }, { "universe", qint64(conv->universe()) + 1 },
                                      { "address", qint64(conv->address()) + 1 } });
            continue;
        }
        // ausdrücklich zugeordnet ("fixtureMap": Lampe der Datei → vorhandene Lampe): diese weiterbenutzen
        if (Fixture *mapped = fixtureMap.contains(fid) ? m_doc->fixture(fixtureMap.value(fid)) : nullptr)
        {
            fxMap.insert(fid, mapped->id());
            fxOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(mapped->id()) }, { "name", mapped->name() },
                                      { "reused", true }, { "universe", qint64(mapped->universe()) + 1 },
                                      { "address", qint64(mapped->address()) + 1 } });
            continue;
        }
        if (matchExisting)
        {
            if (Fixture *same = existingMatch(from))
            {
                fxMap.insert(fid, same->id());
                fxOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(same->id()) }, { "name", same->name() },
                                          { "reused", true }, { "universe", qint64(same->universe()) + 1 },
                                          { "address", qint64(same->address()) + 1 } });
                continue;
            }
        }
        // über XML kopieren: Modifikatoren, HTP/LTP, ausgeschlossene Überblendkanäle und Generic-Typen bleiben erhalten
        QByteArray buf;
        {
            QXmlStreamWriter w(&buf);
            from->saveXML(&w);
        }
        QXmlStreamReader r(buf);
        r.readNextStartElement();
        Fixture *fx = new Fixture(m_doc);
        if (!fx->loadXML(r, m_doc, cache))
        {
            delete fx;
            notes.append(QString("Lampe „%1“ konnte nicht übernommen werden").arg(from->name()));
            continue;
        }
        // Gerätetyp fehlt in der Bibliothek: QLC+ hat beim Laden einen Generic-Dimmer daraus gemacht
        const QString rawModel = raw.value(fid).value("model").toString();
        if (rawModel != KXMLFixtureGeneric && rawModel != KXMLFixtureRGBPanel
            && (fx->fixtureDef() == nullptr || fx->fixtureDef()->model() == KXMLFixtureGeneric))
            generic++;
        const quint32 ch = qMax(1u, fx->channels());
        auto freeAt = [&](quint32 uni, quint32 addr) {
            if (addr + ch > 512)
                return false;
            for (quint32 i = 0; i < ch; i++)
                if (m_doc->fixtureForAddress((uni << 9) + addr + i) != Fixture::invalidId())
                    return false;
            return true;
        };
        quint32 uni = from->universe(), addr = from->address();
        bool placed = false;
        if (addressing.value(QString::number(fid)).toString() == QLatin1String("pool"))
        {
            // in den Vorrat (Universe ohne Ausgang, ldcapi_pool.cpp): hinten anhängen
            if (poolIdx < 0)
                poolIdx = ensurePoolUniverse();
            if (poolIdx >= 0 && poolUsed(poolIdx) + ch <= 512)
            {
                uni = quint32(poolIdx);
                addr = poolUsed(poolIdx);
                placed = true;
                pooled++;
            }
            else
                poolFull++;
        }
        // sonst freie Adresse: möglichst die alte, sonst die erste Lücke (erst im alten Universe, dann in den anderen, sonst ein
        // neues) – nie im Vorrat
        if (!placed && (int(uni) == poolIdx || !freeAt(uni, addr)))
        {
            const quint32 count = qMax(m_doc->inputOutputMap()->universesCount(), uni + 1);
            QList<quint32> order{ uni };
            for (quint32 u = 0; u < count; u++)
                if (u != uni)
                    order.append(u);
            bool found = false;
            for (quint32 u : order)
            {
                if (int(u) == poolIdx)
                    continue;
                for (quint32 a = 0; a + ch <= 512 && !found; a++)
                    if (freeAt(u, a))
                    {
                        uni = u;
                        addr = a;
                        found = true;
                    }
                if (found)
                    break;
            }
            if (!found)
            {
                uni = count;   // Doc::addFixture legt das Universe an
                addr = 0;
            }
            moved++;
        }
        fx->setUniverse(uni);
        fx->setAddress(addr);
        fx->setName(uniqueName(from->name(), fxNames));
        if (!m_doc->addFixture(fx))
        {
            delete fx;
            notes.append(QString("Lampe „%1“ konnte nicht übernommen werden").arg(from->name()));
            continue;
        }
        fxNames.insert(fx->name());
        fxMap.insert(fid, fx->id());
        newFx.insert(fid);
        created++;
        if (tardis)
            tardis->enqueueAction(Tardis::FixtureCreate, FixtureUtils::fixtureItemID(fx->id(), 0, 0), QVariant(),
                                  tardis->actionToByteArray(Tardis::FixtureCreate, fx->id()));
        fxOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(fx->id()) }, { "name", fx->name() }, { "reused", false },
                                  { "universe", qint64(uni) + 1 }, { "address", qint64(addr) + 1 }, { "pool", int(uni) == poolIdx } });
    }
    if (moved)
        notes.append(QString("%1 Lampen haben eine neue Adresse bekommen (die alte war belegt)").arg(moved));
    if (pooled)
        notes.append(QString("%1 Lampen liegen im Vorrat (ohne Ausgang)").arg(pooled));
    if (poolFull)
        notes.append(QString("%1 Lampen passten nicht mehr in den Vorrat und bekamen eine freie Adresse").arg(poolFull));
    if (generic)
        notes.append(QString("%1 Lampen haben einen unbekannten Gerätetyp und wurden als „Generic“ angelegt").arg(generic));

    // --- Gruppen (nur Köpfe übernommener Lampen)
    QSet<QString> groupNames;
    for (const FixtureGroup *g : m_doc->fixtureGroups())
        groupNames.insert(g->name());
    for (quint32 gid : wantGroups)
    {
        FixtureGroup *from = src->fixtureGroup(gid);
        const FixtureGroup *same = nameMode("groups", gid) == QLatin1String("existing") ? groupClash(from) : nullptr;
        if (same == nullptr && reuseGroups)
        {
            QList<GroupHead> want;
            const QMap<QLCPoint, GroupHead> fromHeads = from->headsMap();
            for (auto it = fromHeads.constBegin(); it != fromHeads.constEnd(); ++it)
                want.append(GroupHead(fxMap.value(it.value().fxi, Fixture::invalidId()), it.value().head));
            for (const FixtureGroup *o : m_doc->fixtureGroups())
                if (o->name() == from->name() && o->headList() == want)
                    same = o;
        }
        if (same != nullptr)
        {
            groupMap.insert(gid, same->id());
            groupOut.append(QJsonObject{ { "from", qint64(gid) }, { "to", qint64(same->id()) }, { "name", same->name() }, { "reused", true } });
            continue;
        }
        FixtureGroup *g = new FixtureGroup(m_doc);
        g->setName(uniqueName(from->name(), groupNames));
        g->setSize(from->size());
        const QMap<QLCPoint, GroupHead> heads = from->headsMap();
        for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
            if (fxMap.contains(it.value().fxi) && (!maps.conv.contains(it.value().fxi)
                                                   || it.value().head < maps.conv.value(it.value().fxi).second->heads()))
                g->assignHead(it.key(), GroupHead(fxMap.value(it.value().fxi), it.value().head));
        if (!m_doc->addFixtureGroup(g))
        {
            delete g;
            continue;
        }
        groupNames.insert(g->name());
        groupMap.insert(gid, g->id());
        created++;
        if (tardis)
            tardis->enqueueAction(Tardis::FixtureGroupCreate, g->id(), QVariant(), tardis->actionToByteArray(Tardis::FixtureGroupCreate, g->id()));
        groupOut.append(QJsonObject{ { "from", qint64(gid) }, { "to", qint64(g->id()) }, { "name", g->name() } });
    }

    // --- Kanalgruppen (nur Kanäle übernommener Lampen; QLC+ kennt dafür kein Rückgängig)
    QSet<QString> chgNames;
    for (const ChannelsGroup *g : m_doc->channelsGroups())
        chgNames.insert(g->name());
    for (quint32 cid : wantChg)
    {
        const ChannelsGroup *from = src->channelsGroup(cid);
        if (const ChannelsGroup *same = nameMode("channelGroups", cid) == QLatin1String("existing") ? chgClash(from) : nullptr)
        {
            chgMap.insert(cid, same->id());
            chgOut.append(QJsonObject{ { "from", qint64(cid) }, { "to", qint64(same->id()) }, { "name", same->name() }, { "reused", true } });
            continue;
        }
        ChannelsGroup *g = new ChannelsGroup(m_doc);
        g->setName(uniqueName(from->name(), chgNames));
        for (const SceneValue &v : from->getChannels())
        {
            const Fixture *to = fxMap.contains(v.fxi) ? m_doc->fixture(fxMap.value(v.fxi)) : nullptr;
            if (to != nullptr && v.channel < to->channels())
                g->addChannel(to->id(), v.channel);
        }
        if (g->getChannels().isEmpty() || !m_doc->addChannelsGroup(g))
        {
            delete g;
            continue;
        }
        chgNames.insert(g->name());
        chgMap.insert(cid, g->id());
        newChg.insert(cid);
        chgOut.append(QJsonObject{ { "from", qint64(cid) }, { "to", qint64(g->id()) }, { "name", g->name() } });
    }
    if (!newChg.isEmpty())
        notes.append(QString("%1 Kanalgruppen übernommen (nicht Teil von Rückgängig)").arg(newChg.size()));

    // --- Paletten
    QSet<QString> palNames;
    for (const QLCPalette *p : m_doc->palettes())
        palNames.insert(p->name());
    for (quint32 pid : wantPal)
    {
        QLCPalette *from = src->palette(pid);
        if (const QLCPalette *same = nameMode("palettes", pid) == QLatin1String("existing") ? palClash(from) : nullptr)
        {
            palMap.insert(pid, same->id());
            palOut.append(QJsonObject{ { "from", qint64(pid) }, { "to", qint64(same->id()) }, { "name", same->name() }, { "reused", true } });
            continue;
        }
        QLCPalette *p = new QLCPalette(from->type());
        p->setName(uniqueName(from->name(), palNames));
        p->setValues(from->values());
        p->setFanningType(from->fanningType());
        p->setFanningLayout(from->fanningLayout());
        p->setFanningAmount(from->fanningAmount());
        p->setFanningValue(from->fanningValue());
        if (!m_doc->addPalette(p))
        {
            delete p;
            continue;
        }
        palNames.insert(p->name());
        palMap.insert(pid, p->id());
        created++;
        if (tardis)
            tardis->enqueueAction(Tardis::PaletteCreate, p->id(), QVariant(), tardis->actionToByteArray(Tardis::PaletteCreate, p->id()));
        palOut.append(QJsonObject{ { "from", qint64(pid) }, { "to", qint64(p->id()) }, { "name", p->name() } });
    }

    // --- Funktionen: Unterfunktionen zuerst, dann Kopie mit umgeschriebenen Verweisen
    QSet<QString> fnNames;
    for (const Function *f : m_doc->functions())
        fnNames.insert(f->name());
    QSet<quint32> visiting;
    int droppedChGroups = 0, replaced = 0;
    int depth = 0;
    QSet<quint32> deepSkipped;
    std::function<void(quint32)> importFunction = [&](quint32 fid) {
        if (fnMap.contains(fid) || visiting.contains(fid) || !wantFn.contains(fid))
            return;
        if (depth >= 200)   // feindliche Datei: Kette Ablauf → Ablauf → … nicht beliebig tief (Stapel)
        {
            deepSkipped.insert(fid);
            return;
        }
        visiting.insert(fid);
        depth++;
        struct Leave { int &d; ~Leave() { d--; } } leave{ depth };
        Function *from = src->function(fid);
        // "names" → "existing": die gleichnamige Funktion gleicher Art im Projekt benutzen
        if (Function *same = useExistingFn(from))
        {
            fnMap.insert(fid, same->id());
            fnOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(same->id()) }, { "name", same->name() },
                                      { "type", same->typeString() }, { "reused", true }, { "mode", "existing" } });
            return;
        }
        for (quint32 dep : dependencies(src, from).functions)
            importFunction(dep);

        Function *copy = buildMergeCopy(m_doc, from, maps, droppedChGroups);
        if (copy == nullptr)
        {
            notes.append(QString("Funktion „%1“ konnte nicht übernommen werden").arg(from->name()));
            return;
        }
        // "reuseFunctions": gleiche Funktion (Art, Name, Inhalt nach der Zuordnung) weiterbenutzen statt „ (2)“ anzulegen
        if (reuseFn.contains(fid))
        {
            if (Function *same = sameFunction(m_doc, copy, from->name(), reuseAvoid))
            {
                delete copy;
                fnMap.insert(fid, same->id());
                fnOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(same->id()) }, { "name", same->name() },
                                          { "type", same->typeString() }, { "reused", true } });
                return;
            }
        }
        // "names" → "replace": Inhalt der gleichnamigen Funktion gleicher Art ersetzen (ID, Name, Ordner und alle Verweise bleiben),
        // nicht, wenn sie sich danach selbst enthielte
        if (Function *target = replaceTarget(from))
        {
            if (functionClosure(m_doc, dependencies(m_doc, copy).functions).contains(target->id()))
                notes.append(QString("„%1“ kann nicht ersetzt werden (würde sich selbst enthalten) – als Kopie übernommen").arg(from->name()));
            else
            {
                if (target->isRunning())
                    target->stopAndWait();   // nicht während der MasterTimer-Thread sie abspielt
                const QString keepName = target->name(), keepPath = target->path(true);
                const bool ok = target->copyFrom(copy);
                target->setName(keepName);
                target->setPath(keepPath);
                delete copy;
                if (ok)
                {
                    fnMap.insert(fid, target->id());
                    replaced++;
                    fnOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(target->id()) }, { "name", keepName },
                                              { "type", target->typeString() }, { "reused", true }, { "mode", "replace" } });
                }
                else
                    notes.append(QString("„%1“ konnte nicht ersetzt werden").arg(from->name()));
                return;
            }
        }

        copy->setName(uniqueName(from->name(), fnNames));
        if (!m_doc->addFunction(copy))
        {
            delete copy;
            notes.append(QString("Funktion „%1“ konnte nicht übernommen werden").arg(from->name()));
            return;
        }
        fnNames.insert(copy->name());
        fnMap.insert(fid, copy->id());
        maps.created.insert(copy->id());
        newFn.insert(fid);
        created++;
        if (tardis)
            tardis->enqueueAction(Tardis::FunctionCreate, copy->id(), QVariant(), tardis->actionToByteArray(Tardis::FunctionCreate, copy->id()));
        fnOut.append(QJsonObject{ { "from", qint64(fid) }, { "to", qint64(copy->id()) }, { "name", copy->name() }, { "type", copy->typeString() } });
    };
    std::sort(wantFn.begin(), wantFn.end());
    for (quint32 fid : wantFn)
        importFunction(fid);
    if (droppedChGroups)
        notes.append(QString("%1 Kanalgruppen in Szenen wurden nicht übernommen").arg(droppedChGroups));
    int tooDeep = 0;
    for (quint32 fid : deepSkipped)
        tooDeep += fnMap.contains(fid) ? 0 : 1;
    if (tooDeep)
        notes.append(QString("%1 Funktionen sind zu tief verschachtelt und wurden nicht übernommen").arg(tooDeep));
    if (replaced)
        notes.append(QString("%1 Funktionen ersetzt (nicht Teil von Rückgängig)").arg(replaced));
    undoStep.reset();

    // --- LightDeck-Daten: Lieder, Layouts, Pläne, Raum, Licht nach Musik (Verweise über die Zuordnungen von oben)
    LdcMergeExtra::Maps xm;
    xm.fn = fnMap;
    xm.fx = fxMap;
    xm.group = groupMap;
    xm.chgroup = chgMap;
    xm.newFn = newFn;
    xm.newFx = newFx;
    xm.newChgroup = newChg;
    QJsonObject extraBefore;
    const QJsonObject extraOut = LdcMergeExtra::apply(pd, ldSrc, xsel, names, xm, notes, extraBefore);
    QJsonObject extraRevs;
    for (auto it = extraBefore.constBegin(); it != extraBefore.constEnd(); ++it)
        extraRevs.insert(it.key(), qint64(extraRev(it.key())));
    if (!chgOut.isEmpty())
        broadcast("fixtures", "chgroup.list", chgroupList());

    m_doc->setModified();
    return QJsonObject{ { "fixtures", fxOut }, { "groups", groupOut }, { "palettes", palOut }, { "functions", fnOut }, { "channelGroups", chgOut },
                        { "autoAdded", autoAdded }, { "notes", notes }, { "extra", extraOut },
                        // alter Stand der geänderten LightDeck-Schlüssel (Zurücknehmen in projectmerge.js mit project.extra.set + ifRev)
                        { "extraBefore", extraBefore }, { "extraRevs", extraRevs },
                        // true: project.undo nimmt Lampen, Gruppen, Paletten und Funktionen dieses Imports zurück
                        { "undoable", created > 0 },
                        // für project.undo {group}: nimmt genau diesen Schritt zurück, sonst Konflikt
                        { "undoGroup", created > 0 && undoGroup ? QJsonValue(qint64(undoGroup)) : QJsonValue() },
                        { "installedDefinitions", installed }, { "modeNotes", modeNotes } };
}
