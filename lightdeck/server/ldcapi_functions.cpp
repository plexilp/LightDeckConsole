/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_functions.cpp – API v2: weitere Funktionsarten bearbeiten (RGB-Matrix …)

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
#include <QColor>

#include "ldcapi.h"
#include "inputoutputmap.h"
#include "doc.h"
#include "rgbmatrix.h"
#include "rgbalgorithm.h"
#include "rgbtext.h"
#include "rgbscriptv4.h"
#include "rgbscriptproperty.h"
#include "fixturegroup.h"
#include "efx.h"
#include "collection.h"
#include "efxfixture.h"
#include "fixture.h"
#include "tardis.h"

/*********************************************************************
 * RGB-Matrix: Muster auf einer Gerätegruppe (LED-Bars, Matrizen, mehrere Lampen)
 *********************************************************************/

static QString algoType(const RGBAlgorithm *a)
{
    switch (a ? a->type() : RGBAlgorithm::Plain)
    {
        case RGBAlgorithm::Text: return "text";
        case RGBAlgorithm::Script: return "script";
        case RGBAlgorithm::Image: return "image";
        case RGBAlgorithm::Audio: return "audio";
        default: return "plain";
    }
}

QJsonObject LdcApi::matrixJson(RGBMatrix *m) const
{
    RGBAlgorithm *algo = m->algorithm();
    QJsonArray colors;
    for (int i = 0; i < RGBAlgorithmColorDisplayCount; i++)
    {
        const QColor c = m->getColor(i);
        colors.append(c.isValid() ? QJsonValue(c.name()) : QJsonValue());
    }
    QJsonArray props;
    if (RGBScript *script = dynamic_cast<RGBScript *>(algo))
    {
        for (const RGBScriptProperty &p : script->properties())
        {
            static const char *types[] = { "none", "list", "range", "float", "string" };
            props.append(QJsonObject{ { "name", p.m_name }, { "label", p.m_displayName }, { "type", types[int(p.m_type)] },
                                      { "values", QJsonArray::fromStringList(p.m_listValues) },
                                      { "min", p.m_rangeMinValue }, { "max", p.m_rangeMaxValue },
                                      { "value", m->property(p.m_name) } });
        }
    }
    QJsonObject o{ { "id", qint64(m->id()) }, { "name", m->name() }, { "rev", qint64(m_rev.value(m->id())) },
                   { "group", m->fixtureGroup() == FixtureGroup::invalidId() ? QJsonValue() : QJsonValue(qint64(m->fixtureGroup())) },
                   { "algorithm", algo ? algo->name() : QString() }, { "algorithmType", algoType(algo) },
                   { "acceptColors", algo ? algo->acceptColors() : 0 }, { "colors", colors }, { "properties", props },
                   { "controlMode", int(m->controlMode()) }, { "dimmerControl", m->dimmerControl() },
                   { "fadeIn", qint64(m->fadeInSpeed()) }, { "fadeOut", qint64(m->fadeOutSpeed()) }, { "duration", qint64(m->duration()) },
                   // LightDeck Console: nach Zeit oder nach Takt (Schläge; Zeiten dann in 1/1000 Schlag), aktueller Takt von QLC+
                   { "tempoType", m->tempoType() == Function::Beats ? "beats" : "time" },
                   { "blend", QStringList{ "normal", "mask", "add", "subtract" }.value(int(m->blendMode()), "normal") },
                   { "bpm", m_doc->inputOutputMap()->bpmNumber() } };
    if (RGBText *t = dynamic_cast<RGBText *>(algo))
        o.insert("text", t->text());
    return o;
}

QJsonValue LdcApi::dispatchMatrix(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    Tardis *tardis = Tardis::instance();

    if (method.startsWith("matrix.custom."))
        return dispatchPatterns(method, params, errCode, errMsg);
    if (method == "matrix.algorithms")
    {
        // einmal ermitteln (Skripte werden dafür geladen)
        if (m_algorithms.isEmpty())
        {
            for (const QString &name : RGBAlgorithm::algorithms(m_doc))
            {
                RGBAlgorithm *a = RGBAlgorithm::algorithm(m_doc, name);
                m_algorithms.append(QJsonObject{ { "name", name }, { "type", algoType(a) }, { "colors", a ? a->acceptColors() : 0 } });
                delete a;
            }
        }
        return m_algorithms;
    }

    RGBMatrix *m = nullptr;
    TardisGroup undoStep;
    if (method == "matrix.create")
    {
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::RGBMatrixType) } }, res);
        m = qobject_cast<RGBMatrix *>(m_doc->function(res.value("id").toUInt()));
        if (m == nullptr)
            return fail("failed", "RGB-Matrix konnte nicht angelegt werden");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", m->id() }, { "name", name } }, r2);
        // Lampen mit Dimmer-Kanal blieben sonst dunkel (das Muster schreibt nur die Farbkanäle)
        m->setDimmerControl(true);
    }
    else
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        m = qobject_cast<RGBMatrix *>(m_doc->function(id));
        if (m == nullptr)
            return fail("notfound", "RGB-Matrix nicht gefunden");
        if (method == "matrix.get")
            return matrixJson(m);
        if (method == "matrix.preview")
            return matrixPreview(m, params);
        if (method != "matrix.update")
            return fail("unknown", "Unbekannte Methode: " + method);
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
    }

    // Mischmodus (QLC+ Blend mode): normal, Maske, addieren, abziehen – zum Übereinanderlegen mehrerer Muster
    if (params.contains("blend"))
    {
        static const QStringList modes = { "normal", "mask", "add", "subtract" };
        const int i = modes.indexOf(params.value("blend").toString());
        if (i < 0)
            return fail("invalid", "\"blend\": normal, mask, add oder subtract");
        m->setBlendMode(Universe::BlendMode(i));
    }
    // Änderungen (bei create und update): Gruppe, Muster, Farben, Skript-Einstellungen, Text, Farbmodus
    if (params.contains("group"))
    {
        const quint32 gid = quint32(params.value("group").toInteger(-1));
        if (m_doc->fixtureGroup(gid) == nullptr)
            return fail("invalid", "Gruppe gibt es nicht");
        if (tardis) tardis->enqueueAction(Tardis::RGBMatrixSetFixtureGroup, m->id(), m->fixtureGroup(), gid);
        m->setFixtureGroup(gid);
    }
    if (params.contains("algorithm"))
    {
        const QString name = params.value("algorithm").toString();
        if (!RGBAlgorithm::algorithms(m_doc).contains(name))
            return fail("invalid", "Muster gibt es nicht");
        if (m->algorithm() == nullptr || m->algorithm()->name() != name)
        {
            RGBAlgorithm *algo = RGBAlgorithm::algorithm(m_doc, name);
            if (algo == nullptr)
                return fail("failed", "Muster konnte nicht geladen werden");
            algo->setColors(m->getColors());
            if (tardis) tardis->enqueueAction(Tardis::RGBMatrixSetAlgorithmIndex, m->id(), m->algorithm() ? m->algorithm()->name() : QString(), name);
            m->setAlgorithm(algo);
        }
    }
    if (params.contains("colors"))
    {
        const QJsonArray cols = params.value("colors").toArray();
        for (int i = 0; i < qMin(int(cols.size()), int(RGBAlgorithmColorDisplayCount)); i++)
        {
            const QColor c = cols.at(i).isNull() ? QColor() : QColor(cols.at(i).toString());
            if (!cols.at(i).isNull() && !c.isValid())
                return fail("invalid", "Ungültige Farbe: " + cols.at(i).toString());
            if (tardis) tardis->enqueueAction(Tardis::RGBMatrixSetColor1 + i, m->id(), m->getColor(i), c);
            m->setColor(i, c);
        }
    }
    if (params.contains("properties"))
    {
        const QJsonObject props = params.value("properties").toObject();
        RGBScript *script = dynamic_cast<RGBScript *>(m->algorithm());
        const QList<RGBScriptProperty> known = script ? script->properties() : QList<RGBScriptProperty>();
        for (auto it = props.begin(); it != props.end(); ++it)
        {
            const auto p = std::find_if(known.begin(), known.end(), [&](const RGBScriptProperty &x) { return x.m_name == it.key(); });
            if (p == known.end())
                return fail("invalid", "Unbekannte Einstellung: " + it.key());
            const QString value = it.value().isString() ? it.value().toString() : QString::number(it.value().toDouble());
            if (p->m_type == RGBScriptProperty::List && !p->m_listValues.contains(value))
                return fail("invalid", QString("%1: erlaubt sind %2").arg(it.key(), p->m_listValues.join(", ")));
            if (tardis) tardis->enqueueAction(Tardis::RGBMatrixSetScriptStringValue, m->id(),
                                              QVariant::fromValue(StringStringPair(it.key(), m->property(it.key()))),
                                              QVariant::fromValue(StringStringPair(it.key(), value)));
            m->setProperty(it.key(), value);
        }
    }
    if (params.contains("text"))
    {
        RGBText *t = dynamic_cast<RGBText *>(m->algorithm());
        if (t == nullptr)
            return fail("invalid", "Text gibt es nur beim Muster „Text“");
        if (tardis) tardis->enqueueAction(Tardis::RGBMatrixSetText, m->id(), t->text(), params.value("text").toString());
        t->setText(params.value("text").toString().left(200));
    }
    if (params.contains("controlMode"))
    {
        const int mode = params.value("controlMode").toInt(-1);
        if (mode < RGBMatrix::ControlModeRgb || mode > RGBMatrix::ControlModeShutter)
            return fail("invalid", "\"controlMode\" 0–5");
        if (tardis) tardis->enqueueAction(Tardis::RGBMatrixSetControlMode, m->id(), int(m->controlMode()), mode);
        m->setControlMode(RGBMatrix::ControlMode(mode));
    }
    if (params.contains("tempoType"))
    {
        const QString tt = params.value("tempoType").toString();
        if (tt != "time" && tt != "beats")
            return fail("invalid", "\"tempoType\": \"time\" oder \"beats\"");
        const Function::TempoType t = tt == "beats" ? Function::Beats : Function::Time;
        if (t != m->tempoType())
        {
            // ohne Taktgeber gäbe es keine Schläge: internen Taktgeber von QLC+ einschalten (120 BPM, bis das Tempo gesetzt wird)
            InputOutputMap *io = m_doc->inputOutputMap();
            if (t == Function::Beats && io->beatGeneratorType() == InputOutputMap::Disabled)
            {
                io->setBeatGeneratorType(InputOutputMap::Internal);
                if (io->bpmNumber() <= 0)
                    io->setBpmNumber(120);
            }
            if (tardis) tardis->enqueueAction(Tardis::FunctionSetTempoType, m->id(), int(m->tempoType()), int(t));
            m->setTempoType(t);
        }
    }
    if (params.contains("dimmerControl"))
        m->setDimmerControl(params.value("dimmerControl").toBool());
    m_doc->setModified();
    return matrixJson(m);
}

/*********************************************************************
 * Effekte (EFX): Bewegungen für Moving Heads, auch Dimmer/RGB
 *********************************************************************/

static const char *kPropagation[] = { "parallel", "serial", "asymmetric" };
static const char *kEfxMode[] = { "pantilt", "dimmer", "rgb" };

QJsonObject LdcApi::efxJson(EFX *e) const
{
    QJsonArray fixtures;
    for (const EFXFixture *ef : e->fixtures())
        fixtures.append(QJsonObject{ { "fixture", qint64(ef->head().fxi) }, { "head", ef->head().head },
                                     { "reverse", ef->direction() == Function::Backward },
                                     { "mode", kEfxMode[int(ef->mode())] }, { "startOffset", ef->startOffset() } });
    return QJsonObject{ { "id", qint64(e->id()) }, { "name", e->name() }, { "rev", qint64(m_rev.value(e->id())) },
                        { "algorithm", EFX::algorithmToString(e->algorithm()) },
                        { "algorithms", QJsonArray::fromStringList(EFX::algorithmList()) },
                        { "width", e->width() }, { "height", e->height() }, { "rotation", e->rotation() },
                        { "xOffset", e->xOffset() }, { "yOffset", e->yOffset() },
                        { "xFrequency", e->xFrequency() }, { "yFrequency", e->yFrequency() },
                        { "xPhase", e->xPhase() }, { "yPhase", e->yPhase() }, { "startOffset", e->startOffset() },
                        { "relative", e->isRelative() }, { "propagation", kPropagation[int(e->propagationMode())] },
                        { "dimmerControl", e->dimmerControlEnabled() }, { "fixtures", fixtures },
                        { "duration", qint64(e->duration()) } };
}

QJsonValue LdcApi::dispatchEfx(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    Tardis *tardis = Tardis::instance();
    EFX *e = nullptr;
    TardisGroup undoStep;

    if (method == "efx.create")
    {
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::EFXType) } }, res);
        e = qobject_cast<EFX *>(m_doc->function(res.value("id").toUInt()));
        if (e == nullptr)
            return fail("failed", "Effekt konnte nicht angelegt werden");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", e->id() }, { "name", name } }, r2);
    }
    else
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        e = qobject_cast<EFX *>(m_doc->function(id));
        if (e == nullptr)
            return fail("notfound", "Effekt nicht gefunden");
        if (method == "efx.get")
            return efxJson(e);
        if (method != "efx.update")
            return fail("unknown", "Unbekannte Methode: " + method);
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
    }

    if (params.contains("algorithm"))
    {
        const QString a = params.value("algorithm").toString();
        if (!EFX::algorithmList().contains(a))
            return fail("invalid", "Form gibt es nicht: " + a);
        if (tardis) tardis->enqueueAction(Tardis::EFXSetAlgorithmIndex, e->id(), int(e->algorithm()), int(EFX::stringToAlgorithm(a)));
        e->setAlgorithm(EFX::stringToAlgorithm(a));
    }
    // Zahlenwerte mit Bereich und Tardis-Code
    struct Num { const char *key; int min, max; int code; int (EFX::*get)() const; void (EFX::*set)(int); };
    static const Num nums[] = {
        { "width", 0, 127, Tardis::EFXSetWidth, &EFX::width, &EFX::setWidth },
        { "height", 0, 127, Tardis::EFXSetHeight, &EFX::height, &EFX::setHeight },
        { "rotation", 0, 359, Tardis::EFXSetRotation, &EFX::rotation, &EFX::setRotation },
        { "xOffset", 0, 255, Tardis::EFXSetXOffset, &EFX::xOffset, &EFX::setXOffset },
        { "yOffset", 0, 255, Tardis::EFXSetYOffset, &EFX::yOffset, &EFX::setYOffset },
        { "xFrequency", 0, 32, Tardis::EFXSetXFrequency, &EFX::xFrequency, &EFX::setXFrequency },
        { "yFrequency", 0, 32, Tardis::EFXSetYFrequency, &EFX::yFrequency, &EFX::setYFrequency },
        { "xPhase", 0, 359, Tardis::EFXSetXPhase, &EFX::xPhase, &EFX::setXPhase },
        { "yPhase", 0, 359, Tardis::EFXSetYPhase, &EFX::yPhase, &EFX::setYPhase },
        { "startOffset", 0, 359, Tardis::EFXSetStartOffset, &EFX::startOffset, &EFX::setStartOffset },
    };
    for (const Num &n : nums)
    {
        if (!params.contains(n.key))
            continue;
        const int v = params.value(n.key).toInt(-1);
        if (v < n.min || v > n.max)
            return fail("invalid", QString("\"%1\" %2–%3").arg(n.key).arg(n.min).arg(n.max));
        if (tardis) tardis->enqueueAction(n.code, e->id(), (e->*n.get)(), v);
        (e->*n.set)(v);
    }
    if (params.contains("relative"))
    {
        if (tardis) tardis->enqueueAction(Tardis::EFXSetRelative, e->id(), e->isRelative(), params.value("relative").toBool());
        e->setIsRelative(params.value("relative").toBool());
    }
    if (params.contains("dimmerControl"))
    {
        if (tardis) tardis->enqueueAction(Tardis::EFXSetDimmerControl, e->id(), e->dimmerControlEnabled(), params.value("dimmerControl").toBool());
        e->setDimmerControlEnabled(params.value("dimmerControl").toBool());
    }
    if (params.contains("propagation"))
    {
        const QString p = params.value("propagation").toString();
        int mode = -1;
        for (int i = 0; i < 3; i++)
            if (p == kPropagation[i])
                mode = i;
        if (mode < 0)
            return fail("invalid", "\"propagation\": parallel, serial oder asymmetric");
        if (tardis) tardis->enqueueAction(Tardis::EFXFixturePropagation, e->id(), int(e->propagationMode()), mode);
        e->setPropagationMode(EFX::PropagationMode(mode));
    }
    if (params.contains("fixtures"))
    {
        // Geräte ersetzen: alle Köpfe der genannten Geräte (Pan/Tilt), Reihenfolge wie angegeben
        QList<quint32> ids;
        for (const QJsonValue &v : params.value("fixtures").toArray())
        {
            if (m_doc->fixture(quint32(v.toInteger(-1))) == nullptr)
                return fail("invalid", QString("Gerät %1 gibt es nicht").arg(v.toInteger(-1)));
            ids.append(quint32(v.toInteger()));
        }
        for (EFXFixture *ef : e->fixtures())
        {
            if (tardis) tardis->enqueueAction(Tardis::EFXRemoveFixture, e->id(),
                                              tardis->actionToByteArray(Tardis::EFXAddFixture, e->id(), QVariant::fromValue((void *)ef)), QVariant());
            e->removeFixture(ef);
            delete ef;
        }
        for (quint32 fid : ids)
        {
            const Fixture *fx = m_doc->fixture(fid);
            for (int h = 0; h < qMax(1, fx->heads()); h++)
            {
                EFXFixture *ef = new EFXFixture(e);
                ef->setHead(GroupHead(fid, h));
                if (!e->addFixture(ef))
                {
                    delete ef;
                    continue;
                }
                if (tardis) tardis->enqueueAction(Tardis::EFXAddFixture, e->id(), QVariant(),
                                                  tardis->actionToByteArray(Tardis::EFXAddFixture, e->id(), QVariant::fromValue((void *)ef)));
            }
        }
    }
    m_doc->setModified();
    return efxJson(e);
}

/*********************************************************************
 * Kollektionen: mehrere Funktionen gemeinsam starten
 *********************************************************************/

QJsonValue LdcApi::dispatchCollection(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    Tardis *tardis = Tardis::instance();
    auto json = [&](Collection *c) {
        QJsonArray fns;
        for (quint32 id : c->functions())
            fns.append(qint64(id));
        return QJsonObject{ { "id", qint64(c->id()) }, { "name", c->name() }, { "rev", qint64(m_rev.value(c->id())) }, { "functions", fns } };
    };
    Collection *c = nullptr;
    TardisGroup undoStep;
    if (method == "collection.create")
    {
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::CollectionType) } }, res);
        c = qobject_cast<Collection *>(m_doc->function(res.value("id").toUInt()));
        if (c == nullptr)
            return fail("failed", "Kollektion konnte nicht angelegt werden");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", c->id() }, { "name", name } }, r2);
    }
    else
    {
        const quint32 id = quint32(params.value("id").toInteger(-1));
        c = qobject_cast<Collection *>(m_doc->function(id));
        if (c == nullptr)
            return fail("notfound", "Kollektion nicht gefunden");
        if (method == "collection.get")
            return json(c);
        if (method != "collection.update")
            return fail("unknown", "Unbekannte Methode: " + method);
        if (!checkRev(params, id, errCode, errMsg))
            return QJsonValue();
    }
    if (params.contains("functions"))
    {
        QList<quint32> want;
        for (const QJsonValue &v : params.value("functions").toArray())
        {
            const quint32 fid = quint32(v.toInteger(-1));
            if (m_doc->function(fid) == nullptr || fid == c->id())
                return fail("invalid", QString("Funktion %1 gibt es nicht (oder ist die Kollektion selbst)").arg(qint64(fid)));
            if (!want.contains(fid))
                want.append(fid);
        }
        // alle entfernen (von hinten, damit Rückgängig die Reihenfolge wiederherstellt), dann in neuer Reihenfolge hinzufügen
        const QList<quint32> have = c->functions();
        for (int i = have.size() - 1; i >= 0; i--)
        {
            if (tardis) tardis->enqueueAction(Tardis::CollectionRemoveFunction, c->id(),
                                              QVariant::fromValue(UIntPair(have.at(i), i)), QVariant::fromValue(UIntPair(have.at(i), i)));
            c->removeFunction(have.at(i));
        }
        for (int i = 0; i < want.size(); i++)
        {
            c->addFunction(want.at(i));
            if (tardis) tardis->enqueueAction(Tardis::CollectionAddFunction, c->id(),
                                              QVariant::fromValue(UIntPair(want.at(i), i)), QVariant::fromValue(UIntPair(want.at(i), i)));
        }
    }
    m_doc->setModified();
    return json(c);
}
