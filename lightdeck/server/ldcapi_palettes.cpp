/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_palettes.cpp – API v2: Paletten (Farben, Helligkeit, Positionen …)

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
#include <QRegularExpression>

#include "ldcapi.h"
#include "doc.h"
#include "scene.h"
#include "qlcpalette.h"
#include "tardis.h"

/*
 * Paletten sind die Paletten von QLC+ 5 (Doc::palettes), damit sie auch in der QLC+-Oberfläche erscheinen.
 * Werte je Art:
 *   Dimmer  [0..255]          Color ["#rrggbb" oder "#rrggbbwwaauv"]   Pan/Tilt [Grad]
 *   PanTilt [Pan, Tilt]       Zoom [Grad]                              Gobo [DMX-Wert]
 * palette.values rechnet eine Palette für Lampen/Gruppen in Kanalwerte um (für Szenen oder „live“).
 */

namespace
{
const QStringList editableTypes = { "Dimmer", "Color", "Pan", "Tilt", "PanTilt", "Zoom", "Gobo" };

QJsonObject paletteJson(const QLCPalette *p)
{
    QJsonArray values;
    for (const QVariant &v : p->values())
        values.append(QJsonValue::fromVariant(v));
    QJsonObject o{ { "id", qint64(p->id()) }, { "name", p->name() }, { "type", QLCPalette::typeToString(p->type()) },
                   { "values", values }, { "editable", editableTypes.contains(QLCPalette::typeToString(p->type())) },
                   { "fanning", p->fanningType() != QLCPalette::Flat } };
    if (p->type() == QLCPalette::Color)
        o.insert("color", p->rgbValue().name());
    return o;
}

/** Werte aus der Anfrage prüfen und für die Palette aufbereiten; leer bei Fehler */
QVariantList readValues(QLCPalette::PaletteType type, const QJsonArray &in, QString &err)
{
    QVariantList out;
    auto num = [&](int i, double lo, double hi, const char *what) -> bool {
        if (i >= in.size() || !in.at(i).isDouble() || in.at(i).toDouble() < lo || in.at(i).toDouble() > hi)
        {
            err = QStringLiteral("%1 muss zwischen %2 und %3 liegen").arg(what).arg(lo).arg(hi);
            return false;
        }
        return true;
    };
    switch (type)
    {
        case QLCPalette::Dimmer:
            if (num(0, 0, 255, "Helligkeit")) out << int(in.at(0).toDouble());
        break;
        case QLCPalette::Gobo:
            if (num(0, 0, 255, "Gobo-Wert")) out << int(in.at(0).toDouble());
        break;
        case QLCPalette::Pan:
            if (num(0, 0, 720, "Pan")) out << int(in.at(0).toDouble());
        break;
        case QLCPalette::Tilt:
            if (num(0, 0, 360, "Tilt")) out << int(in.at(0).toDouble());
        break;
        case QLCPalette::PanTilt:
            if (num(0, 0, 720, "Pan") && num(1, 0, 360, "Tilt")) out << int(in.at(0).toDouble()) << int(in.at(1).toDouble());
        break;
        case QLCPalette::Zoom:
            if (num(0, 0, 180, "Zoom")) out << float(in.at(0).toDouble());
        break;
        case QLCPalette::Color:
        {
            static const QRegularExpression rx("^#[0-9a-fA-F]{6}([0-9a-fA-F]{6})?$");
            const QString c = in.isEmpty() ? QString() : in.at(0).toString();
            if (!rx.match(c).hasMatch())
                err = QStringLiteral("Farbe als \"#rrggbb\" (oder \"#rrggbbwwaauv\" mit Weiß, Amber, UV)");
            else
                out << c.toLower();
        }
        break;
        default:
            err = QStringLiteral("diese Palettenart lässt sich hier nicht bearbeiten");
        break;
    }
    return out;
}
}

QJsonValue LdcApi::dispatchPalette(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto invalid = [&](const QString &what) { errCode = "invalid"; errMsg = what; return QJsonValue(); };
    auto notFound = [&]() { errCode = "notfound"; errMsg = QStringLiteral("Palette nicht gefunden"); return QJsonValue(); };
    Tardis *tardis = Tardis::instance();

    if (method == "palette.list")
    {
        QList<QLCPalette *> list = m_doc->palettes();
        std::sort(list.begin(), list.end(), [](QLCPalette *a, QLCPalette *b) { return a->id() < b->id(); });
        QJsonArray out;
        for (QLCPalette *p : list)
            if (!p->isTemporary())
                out.append(paletteJson(p));
        return out;
    }

    if (method == "palette.create")
    {
        const QString typeName = params.value("type").toString();
        if (!editableTypes.contains(typeName))
            return invalid(QStringLiteral("\"type\" muss eins von %1 sein").arg(editableTypes.join(", ")));
        const QString name = params.value("name").toString().trimmed();
        if (name.isEmpty() || name.size() > 60)
            return invalid(QStringLiteral("\"name\" fehlt oder ist zu lang"));
        const QLCPalette::PaletteType type = QLCPalette::stringToType(typeName);
        QString err;
        const QVariantList values = readValues(type, params.value("values").toArray(), err);
        if (!err.isEmpty())
            return invalid(err);
        TardisGroup undoStep; // eigener Rückgängig-Schritt (sonst bündelt Tardis Aktionen innerhalb von 150 ms)
        QLCPalette *p = new QLCPalette(type);
        p->setName(name);
        p->setValues(values);
        if (!m_doc->addPalette(p))
        {
            delete p;
            errCode = "failed"; errMsg = QStringLiteral("Palette konnte nicht angelegt werden");
            return QJsonValue();
        }
        if (tardis)
            tardis->enqueueAction(Tardis::PaletteCreate, p->id(), QVariant(), tardis->actionToByteArray(Tardis::PaletteCreate, p->id()));
        m_doc->setModified();
        return paletteJson(p);
    }

    QLCPalette *p = m_doc->palette(quint32(params.value("id").toInteger(-1)));
    if (p == nullptr || p->isTemporary())
        return notFound();

    if (method == "palette.update")
    {
        TardisGroup undoStep;
        const QByteArray previous = tardis ? tardis->actionToByteArray(Tardis::PaletteSetData, p->id()) : QByteArray();
        if (params.contains("values"))
        {
            QString err;
            const QVariantList values = readValues(p->type(), params.value("values").toArray(), err);
            if (!err.isEmpty())
                return invalid(err);
            p->setValues(values);
        }
        if (params.contains("name"))
        {
            const QString name = params.value("name").toString().trimmed();
            if (name.isEmpty() || name.size() > 60)
                return invalid(QStringLiteral("\"name\" fehlt oder ist zu lang"));
            p->setName(name);
        }
        if (tardis)
            tardis->enqueueDataChange(Tardis::PaletteSetData, p->id(), previous);
        m_doc->setModified();
        broadcast("fixtures", "palette.list", QJsonValue::Null);
        return paletteJson(p);
    }

    if (method == "palette.delete")
    {
        // wie PaletteManager::deletePalettes: erst aus Szenen austragen (Rückgängig stellt die Palette zuerst wieder her)
        TardisGroup undoStep;
        const quint32 id = p->id();
        for (Function *f : m_doc->functionsByType(Function::SceneType))
        {
            Scene *scene = qobject_cast<Scene *>(f);
            if (scene == nullptr || !scene->palettes().contains(id))
                continue;
            if (tardis)
                tardis->enqueueAction(Tardis::SceneRemovePalette, scene->id(), id, id);
            scene->removePalette(id);
        }
        if (tardis)
            tardis->enqueueAction(Tardis::PaletteDelete, id, tardis->actionToByteArray(Tardis::PaletteDelete, id), QVariant());
        m_doc->deletePalette(id);
        m_doc->setModified();
        return QJsonObject{ { "deleted", qint64(id) } };
    }

    if (method == "palette.values")
    {
        QList<quint32> fixtures, groups;
        for (const QJsonValue &v : params.value("fixtures").toArray())
            fixtures << quint32(v.toInteger(-1));
        for (const QJsonValue &v : params.value("groups").toArray())
            groups << quint32(v.toInteger(-1));
        if (fixtures.isEmpty() && groups.isEmpty())
            return invalid(QStringLiteral("\"fixtures\" oder \"groups\" fehlen"));
        QList<SceneValue> values = p->valuesFromFixtures(m_doc, fixtures);
        values << p->valuesFromFixtureGroups(m_doc, groups);
        QJsonArray out;
        for (const SceneValue &sv : values)
            out.append(QJsonObject{ { "fixture", qint64(sv.fxi) }, { "channel", qint64(sv.channel) }, { "value", int(sv.value) } });
        return out;
    }

    errCode = "unknown";
    errMsg = QStringLiteral("unbekannte Methode: ") + method;
    return QJsonValue();
}
