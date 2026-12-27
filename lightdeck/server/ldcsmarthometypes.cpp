/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcsmarthometypes.cpp – eingebaute Gerätetypen für Smart-Home-Lampen und Wahl des Gerätetyps aus der Typ-Erkennung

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

#include <QXmlStreamReader>
#include <QTemporaryFile>
#include <QDir>
#include <QDebug>

#include "qlcfixturedefcache.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "ldcsmarthometypes.h"
#include "ldcsmarthomedef.h"   // eingebettete Gerätedateien (erzeugt beim Konfigurieren)

namespace
{
    /** Hersteller/Modell aus dem Text einer Gerätedatei (ohne sie ganz zu laden) */
    bool readNames(const char *xml, QString &manufacturer, QString &model)
    {
        QXmlStreamReader doc(QByteArray::fromRawData(xml, int(qstrlen(xml))));
        while (!doc.atEnd() && (manufacturer.isEmpty() || model.isEmpty()))
        {
            if (doc.readNext() != QXmlStreamReader::StartElement)
                continue;
            if (doc.name() == QLatin1String("Manufacturer"))
                manufacturer = doc.readElementText();
            else if (doc.name() == QLatin1String("Model"))
                model = doc.readElementText();
        }
        return !manufacturer.isEmpty() && !model.isEmpty();
    }

    /** Modi der Gradient-Leiste (Zahl der Abschnitte, siehe Philips-Hue-Gradient-Lightstrip.qxf) */
    const int kGradientModes[] = { 3, 4, 5, 6, 7, 8, 9, 10, 12, 16 };
}

void LdcSmartHomeTypes::loadBuiltins(QLCFixtureDefCache *cache)
{
    if (cache == nullptr)
        return;
    for (const LdcSmartHomeQxf &q : kLdcSmartHomeQxfs)
    {
        QString manufacturer, model;
        if (!readNames(q.xml, manufacturer, model) || cache->fixtureDef(manufacturer, model) != nullptr)
            continue;   // eigene Datei gleichen Namens hat Vorrang
        // QLCFixtureDef liest nur aus Dateien: kurz in eine temporäre Datei schreiben
        QTemporaryFile tmp(QDir::tempPath() + QStringLiteral("/ldc-smarthome-XXXXXX.qxf"));
        if (!tmp.open() || tmp.write(q.xml) < 0 || !tmp.flush())
            continue;
        tmp.close();
        QLCFixtureDef *def = new QLCFixtureDef();
        if (def->loadXML(tmp.fileName()) != QFile::NoError || def->modes().isEmpty())
        {
            qWarning() << "LightDeck: built-in fixture definition not readable:" << q.file;
            delete def;
            continue;
        }
        def->setIsUser(false);
        def->setDefinitionSourceFile(QString());
        def->setLoaded(true);
        if (!cache->addFixtureDef(def))
            delete def;
    }
}

QString LdcSmartHomeTypes::builtinXml(const QString &manufacturer, const QString &model, QString *file)
{
    // Hersteller/Modell der eingebauten Dateien einmal lesen (Suche in der Bibliothek fragt oft)
    static QList<QPair<QString, QString>> names;
    if (names.isEmpty())
        for (const LdcSmartHomeQxf &q : kLdcSmartHomeQxfs)
        {
            QString m, mo;
            readNames(q.xml, m, mo);
            names.append({ m, mo });
        }
    for (int i = 0; i < names.size(); i++)
    {
        if (names.at(i).first != manufacturer || names.at(i).second != model)
            continue;
        if (file)
            *file = QString::fromLatin1(kLdcSmartHomeQxfs[i].file);
        return QString::fromUtf8(kLdcSmartHomeQxfs[i].xml);
    }
    return QString();
}

bool LdcSmartHomeTypes::isBuiltin(const QLCFixtureDef *def)
{
    return def != nullptr && !def->isUser() && def->definitionSourceFile().isEmpty()
           && !builtinXml(def->manufacturer(), def->model()).isEmpty();
}

bool LdcSmartHomeTypes::isSmartHome(const QLCFixtureDef *def)
{
    if (def == nullptr)
        return false;
    if (def->manufacturer() == QLatin1String("LightDeck") && def->model().startsWith(QLatin1String("Smart-Home")))
        return true;
    if (!def->isUser())
        return isBuiltin(def);
    for (const QLCFixtureMode *m : const_cast<QLCFixtureDef *>(def)->modes())   // modes() ist in QLC+ nicht const
        if (m->physical().dmxConnector() == QLatin1String("Smart Home"))
            return true;
    return false;
}

QVariantMap LdcSmartHomeTypes::choose(const QVariantMap &channel, const QString &fallbackMode)
{
    const QString kind = channel.value("kind").toString(), shape = channel.value("shape").toString();
    const QString family = channel.value("family").toString();
    const QString kindMode = kind == QLatin1String("ct") ? QStringLiteral("nur Weiß")
                             : kind == QLatin1String("dim") ? QStringLiteral("nur Helligkeit") : QStringLiteral("Farbe + Weiß");
    QVariantMap out{ { "manufacturer", "LightDeck" }, { "model", "Smart-Home-Lampe" }, { "heads", 0 }, { "shape", shape } };
    if (kind.isEmpty())   // unbekannt: wie bisher die allgemeine Lampe im gewählten Modus
    {
        out.insert("mode", fallbackMode);
        return out;
    }
    const int segments = qBound(1, channel.value("segments").toInt(), 16);
    if (family == QLatin1String("hue-gradient") && segments > 1)
    {
        int mode = 16;
        for (int n : kGradientModes)
            if (n >= segments)
            {
                mode = n;
                break;
            }
        return QVariantMap{ { "manufacturer", "Philips Hue" }, { "model", "Gradient Lightstrip" },
                            { "mode", QStringLiteral("%1 Abschnitte").arg(mode) }, { "heads", segments }, { "shape", "gradient" } };
    }
    if (family == QLatin1String("hue-e27-color"))
        return QVariantMap{ { "manufacturer", "Philips Hue" }, { "model", "White and Color Ambiance E27" }, { "mode", "Farbe + Weiß" },
                            { "heads", 0 }, { "shape", "bulb" } };
    if (family == QLatin1String("hue-e27-ct"))
        return QVariantMap{ { "manufacturer", "Philips Hue" }, { "model", "White Ambiance E27" }, { "mode", "nur Weiß" },
                            { "heads", 0 }, { "shape", "bulb" } };
    if (shape == QLatin1String("strip"))
        out.insert("model", "Smart-Home-Leiste");
    out.insert("mode", kindMode);
    return out;
}
