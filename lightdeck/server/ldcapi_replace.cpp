/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_replace.cpp – Gerät ersetzen (fixture.replace, fixture.replace.undo)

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

// Eine Lampe bekommt einen anderen Gerätetyp (z. B. „Generic RGBW“ → das richtige Modell), bleibt aber dieselbe Lampe:
// ID, Name, Gruppen, Platz im Raum und Layouts bleiben. Szenen und Sequenzen werden nach der Bedeutung der Kanäle
// umgerechnet (Rot → Rot, Dimmer → Dimmer, Pan → Pan); was die neue Lampe nicht hat, wird gemeldet. Hat nur die neue Lampe
// einen Dimmer bzw. Shutter, wird er in Szenen mit Licht geöffnet (sonst bliebe sie dunkel); hatte nur die alte einen Dimmer,
// werden die Farben mit seinem Wert verrechnet. Rückgängig: fixture.replace.undo stellt den alten Stand genau wieder her.

#include <QThread>
#include <QElapsedTimer>
#include <memory>
#include <QJsonArray>
#include <QJsonObject>
#include "ldcapi.h"
#include "ldclevels.h"
#include "doc.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "grouphead.h"
#include "qlcchannel.h"
#include "qlccapability.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturedefcache.h"
#include "scene.h"
#include "sequence.h"
#include "chaserstep.h"
#include "efx.h"
#include "efxfixture.h"
#include "mastertimer.h"

namespace
{
/** Kanalbeschreibung für die Zuordnung */
struct ChInfo
{
    const QLCChannel *ch = nullptr;
    int head = -1;
};

QList<ChInfo> channelsOf(const QLCFixtureMode *mode)
{
    QList<ChInfo> out;
    if (mode == nullptr)
        return out;
    const QList<QLCChannel *> chs = mode->channels();
    for (int i = 0; i < chs.size(); i++)
        out.append(ChInfo{ chs.at(i), mode->headForChannel(quint32(i)) });
    return out;
}

bool sameMeaning(const QLCChannel *a, const QLCChannel *b)
{
    if (a == nullptr || b == nullptr || a->group() != b->group() || a->controlByte() != b->controlByte())
        return false;
    return a->group() != QLCChannel::Intensity || a->colour() == b->colour();
}

bool isDimmer(const QLCChannel *c)
{
    return c != nullptr && c->group() == QLCChannel::Intensity && c->colour() == QLCChannel::NoColour && c->controlByte() == QLCChannel::MSB;
}

/** Quelle → Ziel: zuerst gleicher Name, dann gleiche Bedeutung am selben Kopf, dann gleiche Bedeutung; freie Ziele zuerst */
QHash<int, int> mapChannels(const QList<ChInfo> &src, const QList<ChInfo> &tgt)
{
    QHash<int, int> map;
    QSet<int> used;
    auto pick = [&](int s, auto pred) -> bool {
        for (int pass = 0; pass < 2; pass++)
            for (int t = 0; t < tgt.size(); t++)
            {
                if ((pass == 0 && used.contains(t)) || !pred(t))
                    continue;
                map.insert(s, t);
                used.insert(t);
                return true;
            }
        return false;
    };
    for (int s = 0; s < src.size(); s++)
    {
        const QLCChannel *sc = src.at(s).ch;
        if (sc == nullptr)
            continue;
        if (pick(s, [&](int t) { return sameMeaning(sc, tgt.at(t).ch) && tgt.at(t).ch->name() == sc->name() && tgt.at(t).head == src.at(s).head; }))
            continue;
        if (pick(s, [&](int t) { return sameMeaning(sc, tgt.at(t).ch) && tgt.at(t).head == src.at(s).head; }))
            continue;
        pick(s, [&](int t) { return sameMeaning(sc, tgt.at(t).ch); });
    }
    return map;
}

/** Wert für „Shutter offen“ – 0, wenn er bei 0 schon offen ist (dann muss nichts gesetzt werden) */
uchar shutterOpenValue(const QLCChannel *c)
{
    uchar open = 0;
    for (const QLCCapability *cap : c->capabilities())
        if (cap->preset() == QLCCapability::ShutterOpen)
        {
            if (cap->min() == 0)
                return 0;
            if (open == 0)
                open = uchar((cap->min() + cap->max()) / 2);
        }
    return open;
}

/** neue Werte einer Szene bzw. eines Sequenz-Schritts für diese Lampe */
QList<SceneValue> remapValues(quint32 id, const QList<SceneValue> &old, const QList<ChInfo> &src, const QList<ChInfo> &tgt,
                              const QHash<int, int> &map, bool byIndex)
{
    QList<SceneValue> out;
    bool anyLight = false;
    int srcDimmer = -1;   // Wert eines Dimmers der alten Lampe, den die neue nicht hat
    QHash<int, uchar> vals;
    for (const SceneValue &v : old)
    {
        if (v.fxi != id)
            continue;
        if (!byIndex && v.value > 0 && int(v.channel) < src.size() && src.at(int(v.channel)).ch
            && src.at(int(v.channel)).ch->group() == QLCChannel::Intensity)
            anyLight = true;   // nach Kanalnummer: Werte genau übernehmen, nichts ergänzen
        if (map.contains(int(v.channel)))
            vals.insert(map.value(int(v.channel)), qMax(vals.value(map.value(int(v.channel))), v.value));
        else if (!byIndex && int(v.channel) < src.size() && isDimmer(src.at(int(v.channel)).ch))
            srcDimmer = qMax(srcDimmer, int(v.value));
    }
    bool tgtHasDimmer = false;
    for (const ChInfo &t : tgt)
        tgtHasDimmer = tgtHasDimmer || isDimmer(t.ch);
    for (auto it = vals.begin(); it != vals.end(); ++it)
    {
        const QLCChannel *c = tgt.at(it.key()).ch;
        if (srcDimmer >= 0 && !tgtHasDimmer && c && c->group() == QLCChannel::Intensity && c->colour() != QLCChannel::NoColour)
            it.value() = uchar((int(it.value()) * srcDimmer + 127) / 255);
    }
    if (anyLight)
    {
        // nur die neue Lampe hat Dimmer/Shutter: öffnen, sonst bleibt sie dunkel
        QSet<int> mappedTargets;
        for (int t : map)
            mappedTargets.insert(t);
        for (int t = 0; t < tgt.size(); t++)
        {
            if (mappedTargets.contains(t) || vals.contains(t) || tgt.at(t).ch == nullptr)
                continue;
            if (isDimmer(tgt.at(t).ch))
                vals.insert(t, 255);
            else if (tgt.at(t).ch->group() == QLCChannel::Shutter && shutterOpenValue(tgt.at(t).ch) > 0)
                vals.insert(t, shutterOpenValue(tgt.at(t).ch));
        }
    }
    for (auto it = vals.constBegin(); it != vals.constEnd(); ++it)
        out.append(SceneValue(id, quint32(it.key()), it.value()));
    std::sort(out.begin(), out.end());
    return out;
}
}

QJsonValue LdcApi::dispatchReplace(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    const quint32 id = quint32(params.value("id").toInteger(-1));
    Fixture *fx = m_doc->fixture(id);
    if (fx == nullptr)
        return fail("notfound", "Gerät nicht gefunden");

    // laufende Funktionen anhalten (ihre Fader halten Zeiger auf die alten Kanäle) und warten, bis der MasterTimer sie beendet hat
    auto stopRunning = [&]() {
        bool any = false;
        for (Function *f : m_doc->functions())
            any = any || f->isRunning();
        if (!any)
            return;
        m_doc->masterTimer()->stopAllFunctions();
        QElapsedTimer t;
        t.start();
        for (;;)
        {
            bool running = false;
            for (Function *f : m_doc->functions())
                running = running || f->isRunning();
            if (!running || t.elapsed() > 2000)
                break;
            QThread::msleep(5);
        }
    };
    // Kanal-Eigenschaften (Überblenden, Kennlinie, HTP/LTP) mitnehmen, soweit die Kanäle zugeordnet sind
    auto carryChannelProps = [&](const QHash<int, int> &map, const QHash<int, bool> &canFade, const QHash<int, ChannelModifier *> &mods,
                                 const QList<int> &htp, const QList<int> &ltp) {
        for (quint32 c = 0; c < fx->channels(); c++)
        {
            fx->setChannelCanFade(int(c), true);
            fx->setChannelModifier(c, nullptr);
        }
        QList<int> newHtp, newLtp;
        for (auto it = map.constBegin(); it != map.constEnd(); ++it)
        {
            if (canFade.contains(it.key()))
                fx->setChannelCanFade(it.value(), canFade.value(it.key()));
            if (mods.value(it.key()) != nullptr)
                fx->setChannelModifier(quint32(it.value()), mods.value(it.key()));
            if (htp.contains(it.key()))
                newHtp.append(it.value());
            if (ltp.contains(it.key()))
                newLtp.append(it.value());
        }
        fx->setForcedHTPChannels(newHtp);
        fx->setForcedLTPChannels(newLtp);
    };
    auto setDefinition = [&](QLCFixtureDef *def, QLCFixtureMode *mode) {
        m_levels->releaseFixture(id);   // eigene Fader/Übersteuerungen dieser Lampe verwerfen
        // eine alte Generic-Definition gehört der Lampe und würde sofort gelöscht – Zeiger auf ihre Kanäle leben aber
        // noch (Oberfläche, Zuordnung der Szenenwerte unten). Deshalb aufheben statt löschen (wenige Bytes je Lampe).
        QLCFixtureDef *retired = nullptr;
        fx->setFixtureDefinition(def, mode, &retired);
        if (retired != nullptr)
            m_retiredDefs.append(retired);
        QVariantMap res;   // Baum und Karte der QLC+-Oberfläche auffrischen
        emit requestAppAction("fixture.move", QVariantMap{ { "id", id }, { "address", fx->address() } }, res);
    };
    auto groupsHeads = [&]() {
        QHash<quint32, QList<QPair<QLCPoint, GroupHead>>> out;
        for (FixtureGroup *g : m_doc->fixtureGroups())
        {
            const QMap<QLCPoint, GroupHead> heads = g->headsMap();
            for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
                if (it.value().fxi == id)
                    out[g->id()].append(qMakePair(it.key(), it.value()));
        }
        return out;
    };

    if (method == "fixture.replace.undo")
    {
        if (!m_replaceUndo.contains(id))
            return fail("invalid", "Für dieses Gerät gibt es nichts rückgängig zu machen");
        const ReplaceUndo u = m_replaceUndo.take(id);
        QLCFixtureDef *def = nullptr;
        QLCFixtureMode *mode = nullptr;
        if (u.genericChannels > 0)
        {
            def = fx->genericDimmerDef(u.genericChannels);
            mode = fx->genericDimmerMode(def, u.genericChannels);
        }
        else
        {
            def = m_doc->fixtureDefCache()->fixtureDef(u.manufacturer, u.model);
            mode = def ? def->mode(u.mode) : nullptr;
        }
        if (def == nullptr || mode == nullptr)
            return fail("failed", "Die alte Gerätedefinition gibt es nicht mehr");
        stopRunning();
        setDefinition(def, mode);
        if (fx->address() != u.address)
        {
            QVariantMap res;
            emit requestAppAction("fixture.move", QVariantMap{ { "id", id }, { "address", u.address } }, res);
        }
        // Werte genau wie vorher
        for (Function *f : m_doc->functionsByType(Function::SceneType))
        {
            Scene *s = qobject_cast<Scene *>(f);
            for (const SceneValue &v : s->values())
                if (v.fxi == id)
                    s->unsetValue(id, v.channel);
            if (u.scenes.contains(s->id()))
            {
                if (!s->fixtures().contains(id))
                    s->addFixture(id);
                for (const SceneValue &v : u.scenes.value(s->id()))
                    s->setValue(v, false, false);
            }
        }
        for (Function *f : m_doc->functionsByType(Function::SequenceType))
        {
            Sequence *seq = qobject_cast<Sequence *>(f);
            if (!u.steps.contains(seq->id()))
                continue;
            const QList<QList<SceneValue>> steps = u.steps.value(seq->id());
            for (int i = 0; i < seq->stepsCount() && i < steps.size(); i++)
            {
                ChaserStep *cs = seq->stepAt(i);
                QList<SceneValue> vals;
                for (const SceneValue &v : cs->values)
                    if (v.fxi != id)
                        vals.append(v);
                vals.append(steps.at(i));
                std::sort(vals.begin(), vals.end());
                cs->values = vals;
            }
        }
        for (auto it = u.groups.constBegin(); it != u.groups.constEnd(); ++it)
            if (FixtureGroup *g = m_doc->fixtureGroup(it.key()))
            {
                for (const auto &p : groupsHeads().value(g->id()))
                    g->resignHead(p.first);
                for (const auto &p : it.value())
                    g->assignHead(p.first, p.second);
            }
        carryChannelProps(u.identity, u.canFade, u.modifiers, u.forcedHTP, u.forcedLTP);
        m_doc->setModified();
        broadcast("fixtures", "fixture.list", QJsonValue());
        QJsonObject o = fixtureJson(fx);
        o.insert("undone", true);
        return o;
    }

    // ---- fixture.replace: neues Gerät bestimmen
    const QString manufacturer = params.value("manufacturer").toString(), model = params.value("model").toString();
    const QString modeName = params.value("mode").toString();
    const bool generic = model == "Generic Dimmer";
    const int genericChannels = generic ? qBound(1, int(params.value("channels").toInt(1)), 512) : 0;
    std::unique_ptr<QLCFixtureDef> tmpGeneric;
    QLCFixtureDef *def = nullptr;
    QLCFixtureMode *mode = nullptr;
    if (generic)
    {
        tmpGeneric.reset(fx->genericDimmerDef(genericChannels));
        def = tmpGeneric.get();
        mode = fx->genericDimmerMode(def, genericChannels);
    }
    else
    {
        def = m_doc->fixtureDefCache()->fixtureDef(manufacturer, model);
        mode = def ? def->mode(modeName) : nullptr;
    }
    if (def == nullptr || mode == nullptr)
        return fail("notfound", "Gerätedefinition oder Modus nicht gefunden");
    if (!generic && fx->fixtureDef() == def && fx->fixtureMode() == mode)
        return fail("invalid", "Das ist schon dieser Gerätetyp und Modus");

    const QList<ChInfo> src = channelsOf(fx->fixtureMode()), tgt = channelsOf(mode);
    // Zuordnung: nach Bedeutung (Rot → Rot) oder nach Kanalnummer (1 → 1). Ohne Angabe: nach Kanalnummer, wenn die alte Lampe
    // keine echte Kanalbedeutung hat (Generic Dimmer bzw. lauter gleiche Dimmer-Kanäle, z. B. „Generic · 10 Channel“)
    bool allDimmers = src.size() > 1;
    for (const ChInfo &c : src)
        allDimmers = allDimmers && isDimmer(c.ch);
    const bool srcGeneric = fx->fixtureDef() && fx->fixtureDef()->manufacturer() == KXMLFixtureGeneric && fx->fixtureDef()->model() == KXMLFixtureGeneric;
    const QString mapping = params.value("mapping").toString() == "index" || params.value("mapping").toString() == "meaning"
                            ? params.value("mapping").toString() : ((srcGeneric || allDimmers) ? QStringLiteral("index") : QStringLiteral("meaning"));
    const bool byIndex = mapping == "index";
    QHash<int, int> map;
    if (byIndex)
        for (int i = 0; i < src.size() && i < tgt.size(); i++)
            map.insert(i, i);
    else
        map = mapChannels(src, tgt);
    // mehrere alte Kanäle auf einem neuen (Werte würden zusammengelegt)
    QHash<int, int> perTarget;
    for (int t : map)
        perTarget[t]++;
    int manyToOne = 0;
    for (int n : perTarget)
        manyToOne += n > 1 ? n - 1 : 0;
    const quint32 newChannels = quint32(tgt.size());
    qint64 addr = params.contains("address") ? params.value("address").toInteger(-1) - 1 : qint64(fx->address());
    if (addr < 0 || addr + newChannels > 512)
        return fail("invalid", "Das Gerät passt an dieser Adresse nicht ins Universe (\"address\" 1–512)");

    // Bericht: zugeordnet, weggefallen (nur benutzte Kanäle), ergänzt, betroffene Funktionen
    QSet<int> usedSrc;
    int scenes = 0, sequences = 0;
    for (Function *f : m_doc->functionsByType(Function::SceneType))
    {
        bool hit = false;
        for (const SceneValue &v : qobject_cast<Scene *>(f)->values())
            if (v.fxi == id)
            {
                usedSrc.insert(int(v.channel));
                hit = true;
            }
        scenes += hit ? 1 : 0;
    }
    for (Function *f : m_doc->functionsByType(Function::SequenceType))
    {
        Sequence *seq = qobject_cast<Sequence *>(f);
        bool hit = false;
        for (int i = 0; i < seq->stepsCount(); i++)
            for (const SceneValue &v : seq->stepAt(i)->values)
                if (v.fxi == id)
                {
                    usedSrc.insert(int(v.channel));
                    hit = true;
                }
        sequences += hit ? 1 : 0;
    }
    auto chName = [](const QList<ChInfo> &l, int i) { return i < l.size() && l.at(i).ch ? l.at(i).ch->name() : QString::number(i + 1); };
    QJsonArray mapped, dropped, filled, efxWarn, groupWarn;
    for (int s = 0; s < src.size(); s++)
    {
        if (map.contains(s))
            mapped.append(QJsonObject{ { "from", chName(src, s) }, { "to", chName(tgt, map.value(s)) }, { "fromIndex", s }, { "toIndex", map.value(s) } });
        else if (byIndex && usedSrc.contains(s))
            dropped.append(QJsonObject{ { "name", chName(src, s) }, { "index", s }, { "note", QStringLiteral("die neue Lampe hat weniger Kanäle") } });
        else if (usedSrc.contains(s))
            dropped.append(QJsonObject{ { "name", chName(src, s) }, { "index", s },
                                        { "note", isDimmer(src.at(s).ch) ? QStringLiteral("wird in die Farben eingerechnet") : QString() } });
    }
    QSet<int> mappedT;
    for (int t : map)
        mappedT.insert(t);
    for (int t = 0; t < tgt.size() && !byIndex; t++)
        if (!mappedT.contains(t) && tgt.at(t).ch && (isDimmer(tgt.at(t).ch) || (tgt.at(t).ch->group() == QLCChannel::Shutter && shutterOpenValue(tgt.at(t).ch) > 0)))
            filled.append(QJsonObject{ { "name", chName(tgt, t) }, { "index", t } });
    const int newHeads = qMax(1, mode->heads().size());
    for (Function *f : m_doc->functionsByType(Function::EFXType))
    {
        EFX *e = qobject_cast<EFX *>(f);
        for (EFXFixture *ef : e->fixtures())
            if (ef->head().fxi == id)
            {
                efxWarn.append(e->name());
                break;
            }
    }
    const auto heads = groupsHeads();
    for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
        if (it.value().size() != newHeads)
            if (const FixtureGroup *g = m_doc->fixtureGroup(it.key()))
                groupWarn.append(g->name());
    bool running = false;
    for (Function *f : m_doc->functions())
        running = running || f->isRunning();
    const QJsonArray conflicts = addressConflicts(fx->universe(), quint32(addr), newChannels, id);
    // freie Adresse vorschlagen, möglichst nah an der bisherigen (erst dahinter, dann davor)
    qint64 suggest = -1;
    if (!conflicts.isEmpty())
        for (qint64 d = 1; d < 512 && suggest < 0; d++)
            for (const qint64 a : { addr + d, addr - d })
                if (suggest < 0 && a >= 0 && a + newChannels <= 512 && addressConflicts(fx->universe(), quint32(a), newChannels, id).isEmpty())
                    suggest = a + 1;
    const QJsonObject report{ { "id", qint64(id) }, { "name", fx->name() },
                              { "from", QJsonObject{ { "manufacturer", fx->fixtureDef() ? fx->fixtureDef()->manufacturer() : QString() },
                                                     { "model", fx->fixtureDef() ? fx->fixtureDef()->model() : QString() },
                                                     { "mode", fx->fixtureMode() ? fx->fixtureMode()->name() : QString() },
                                                     { "channels", qint64(fx->channels()) } } },
                              { "to", QJsonObject{ { "manufacturer", def->manufacturer() }, { "model", generic ? QStringLiteral("Generic Dimmer") : def->model() },
                                                   { "mode", mode->name() }, { "channels", qint64(newChannels) } } },
                              { "mapped", mapped }, { "dropped", dropped }, { "filled", filled },
                              { "mapping", mapping }, { "manyToOne", manyToOne },
                              { "scenes", scenes }, { "sequences", sequences }, { "efx", efxWarn }, { "groups", groupWarn },
                              { "running", running }, { "address", addr + 1 }, { "conflicts", conflicts },
                              { "suggestAddress", suggest } };
    if (params.value("dryRun").toBool())
        return report;
    if (!conflicts.isEmpty() && !params.value("force").toBool())
    {
        errCode = "conflict";
        errMsg = "Adressen überschneiden sich mit vorhandenen Geräten";
        return report;
    }

    // ---- Stand für „Rückgängig“ merken
    ReplaceUndo u;
    u.manufacturer = fx->fixtureDef() ? fx->fixtureDef()->manufacturer() : QString();
    u.model = fx->fixtureDef() ? fx->fixtureDef()->model() : QString();
    u.mode = fx->fixtureMode() ? fx->fixtureMode()->name() : QString();
    u.genericChannels = (u.manufacturer == KXMLFixtureGeneric && u.model == KXMLFixtureGeneric) ? int(fx->channels()) : 0;
    u.address = fx->address();
    for (quint32 c = 0; c < fx->channels(); c++)
    {
        u.identity.insert(int(c), int(c));
        u.canFade.insert(int(c), fx->channelCanFade(int(c)));
        u.modifiers.insert(int(c), fx->channelModifier(c));
    }
    u.forcedHTP = fx->forcedHTPChannels();
    u.forcedLTP = fx->forcedLTPChannels();
    QHash<int, bool> canFade = u.canFade;
    QHash<int, ChannelModifier *> mods = u.modifiers;
    for (Function *f : m_doc->functionsByType(Function::SceneType))
    {
        QList<SceneValue> mine;
        for (const SceneValue &v : qobject_cast<Scene *>(f)->values())
            if (v.fxi == id)
                mine.append(v);
        if (!mine.isEmpty() || qobject_cast<Scene *>(f)->fixtures().contains(id))
            u.scenes.insert(f->id(), mine);
    }
    for (Function *f : m_doc->functionsByType(Function::SequenceType))
    {
        Sequence *seq = qobject_cast<Sequence *>(f);
        QList<QList<SceneValue>> steps;
        bool hit = false;
        for (int i = 0; i < seq->stepsCount(); i++)
        {
            QList<SceneValue> mine;
            for (const SceneValue &v : seq->stepAt(i)->values)
                if (v.fxi == id)
                    mine.append(v);
            hit = hit || !mine.isEmpty();
            steps.append(mine);
        }
        if (hit)
            u.steps.insert(seq->id(), steps);
    }
    u.groups = heads;

    // ---- ersetzen
    stopRunning();
    if (generic)
        def = tmpGeneric.release();   // gehört jetzt der Lampe
    setDefinition(def, mode);
    if (quint32(addr) != fx->address())
    {
        QVariantMap res;
        emit requestAppAction("fixture.move", QVariantMap{ { "id", id }, { "address", quint32(addr) } }, res);
    }
    for (Function *f : m_doc->functionsByType(Function::SceneType))
    {
        Scene *s = qobject_cast<Scene *>(f);
        if (!u.scenes.contains(s->id()))
            continue;
        const QList<SceneValue> next = remapValues(id, u.scenes.value(s->id()), src, tgt, map, byIndex);
        for (const SceneValue &v : s->values())
            if (v.fxi == id)
                s->unsetValue(id, v.channel);
        if (!s->fixtures().contains(id))
            s->addFixture(id);
        for (const SceneValue &v : next)
            s->setValue(v, false, false);
    }
    for (Function *f : m_doc->functionsByType(Function::SequenceType))
    {
        Sequence *seq = qobject_cast<Sequence *>(f);
        if (!u.steps.contains(seq->id()))
            continue;
        for (int i = 0; i < seq->stepsCount(); i++)
        {
            ChaserStep *cs = seq->stepAt(i);
            QList<SceneValue> vals;
            for (const SceneValue &v : cs->values)
                if (v.fxi != id)
                    vals.append(v);
            vals.append(remapValues(id, cs->values, src, tgt, map, byIndex));
            std::sort(vals.begin(), vals.end());
            cs->values = vals;
        }
    }
    // Gruppen: Köpfe an dieselben Plätze, zusätzliche Köpfe an freie Plätze daneben, überzählige Plätze werden frei
    for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
    {
        FixtureGroup *g = m_doc->fixtureGroup(it.key());
        if (g == nullptr)
            continue;
        for (const auto &p : it.value())
            g->resignHead(p.first);
        QList<QPair<QLCPoint, GroupHead>> sorted = it.value();
        std::sort(sorted.begin(), sorted.end(), [](const auto &a, const auto &b) { return a.second.head < b.second.head; });
        for (int h = 0; h < newHeads; h++)
        {
            if (h < sorted.size())
                g->assignHead(sorted.at(h).first, GroupHead(id, h));
            else
                g->assignHead(QLCPoint(), GroupHead(id, h));   // nächster freier Platz
        }
    }
    carryChannelProps(map, canFade, mods, u.forcedHTP, u.forcedLTP);
    m_replaceUndo.insert(id, u);
    m_doc->setModified();
    broadcast("fixtures", "fixture.list", QJsonValue());
    QJsonObject out = report;
    out.insert("fixture", fixtureJson(fx));
    out.insert("replaced", true);
    return out;
}
