/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_library.cpp – eigene Gerätetypen ändern und löschen (library.definition.update/.undo/.delete)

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

// Ein eigener Gerätetyp (Benutzerbibliothek) bekommt eine neue Fassung. Lampen, die ihn benutzen, wechseln auf die neue
// Fassung wie bei „Gerät ersetzen“ (Kanäle nach Name/Bedeutung zugeordnet, Szenen und Sequenzen umgerechnet). Die alte
// Definition wird nicht gelöscht, sondern nur aus der Bibliothek genommen – Zeiger darauf können noch leben.
// Standard-Geräte (Systembibliothek) bleiben unverändert; sie lassen sich in der Oberfläche als eigenes Gerät kopieren.

#include <memory>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QTemporaryFile>
#include "ldcapi.h"
#include "doc.h"
#include "fixture.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturedefcache.h"

QJsonValue LdcApi::dispatchLibrary(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    const QString manufacturer = params.value("manufacturer").toString(), model = params.value("model").toString();
    if (manufacturer.isEmpty() || model.isEmpty())
        return fail("invalid", "\"manufacturer\" und \"model\" fehlen");
    QLCFixtureDef *old = cache->fixtureDef(manufacturer, model);
    if (old == nullptr)
        return fail("notfound", "Gerätetyp nicht gefunden");
    if (!old->isUser())
        return fail("forbidden", "Standard-Geräte lassen sich nicht ändern – bitte als eigenes Gerät kopieren");
    const QString path = old->definitionSourceFile();
    if (path.isEmpty() || QFileInfo(path).canonicalPath() != QLCFixtureDefCache::userDefinitionDirectory().canonicalPath())
        return fail("forbidden", "Dieser Gerätetyp liegt nicht in der eigenen Bibliothek");
    const QString key = old->manufacturer() + "\n" + old->model();

    QList<Fixture *> users;
    for (Fixture *fx : m_doc->fixtures())
        if (fx->fixtureDef() == old)
            users.append(fx);

    if (method == "library.definition.delete")
    {
        if (!users.isEmpty())
            return fail("invalid", QString("Der Gerätetyp wird noch von %1 Lampe(n) benutzt").arg(users.size()));
        if (!QFile::remove(path))
            return fail("failed", "Datei konnte nicht gelöscht werden");
        cache->exchangeFixtureDef(old, nullptr);
        m_retiredDefs.append(old);
        m_defUndo.remove(key);
        return QJsonObject{ { "deleted", true } };
    }

    QString xml = params.value("xml").toString();
    if (method == "library.definition.undo")
    {
        if (!m_defUndo.contains(key))
            return fail("invalid", "Für diesen Gerätetyp gibt es nichts rückgängig zu machen");
        xml = m_defUndo.value(key);
    }
    else if (method != "library.definition.update")
        return fail("notfound", "Methode unbekannt");
    if (!xml.contains("<FixtureDefinition") || xml.size() > 1024 * 1024)
        return fail("invalid", "\"xml\" ist keine Gerätedefinition (FixtureDefinition) oder zu groß");

    // neue Fassung lesen und prüfen
    std::unique_ptr<QLCFixtureDef> nd(new QLCFixtureDef());
    QTemporaryFile tmp(QDir::tempPath() + "/ldc-def-XXXXXX.qxf");   // loadXML(Stream) ist nicht öffentlich – über eine Datei
    if (!tmp.open())
        return fail("failed", "Temporäre Datei nicht möglich");
    tmp.write(xml.toUtf8());
    tmp.close();
    if (nd->loadXML(tmp.fileName()) != QFile::NoError || nd->modes().isEmpty())
        return fail("invalid", "Die Gerätedefinition ist fehlerhaft oder hat keinen Modus");
    if (nd->manufacturer() != old->manufacturer() || nd->model() != old->model())
        return fail("invalid", "Hersteller und Modell dürfen sich hier nicht ändern (als neues Gerät speichern)");

    // je Lampe: neuer Modus (umbenannt laut „modes“ oder gleicher Name)
    const QJsonObject renames = params.value("modes").toObject();
    QJsonArray report, missing;
    QHash<quint32, QString> target;
    for (Fixture *fx : users)
    {
        const QString from = fx->fixtureMode() ? fx->fixtureMode()->name() : QString();
        const QString to = renames.contains(from) ? renames.value(from).toString() : from;
        QLCFixtureMode *m = nd->mode(to);
        if (m == nullptr)
        {
            missing.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "mode", from } });
            continue;
        }
        target.insert(fx->id(), to);
        report.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "mode", from }, { "toMode", to },
                                   { "channels", qint64(fx->channels()) }, { "toChannels", qint64(m->channels().size()) } });
    }
    if (params.value("dryRun").toBool())
        return QJsonObject{ { "fixtures", report }, { "missing", missing }, { "canUndo", m_defUndo.contains(key) } };
    if (!missing.isEmpty())
        return fail("invalid", "Für einige Lampen fehlt der Modus in der neuen Fassung (\"modes\": alter Name → neuer Name)");

    // Datei schreiben (alte Fassung für „Rückgängig“ merken), neue Fassung in die Bibliothek
    QFile in(path);
    QString before;
    if (in.open(QIODevice::ReadOnly))
        before = QString::fromUtf8(in.readAll());
    in.close();
    QFile out(path);
    if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate))
        return fail("failed", "Gerätedefinition konnte nicht gespeichert werden");
    out.write(xml.toUtf8());
    out.close();
    if (method == "library.definition.undo")
        m_defUndo.remove(key);
    else if (!before.isEmpty())
        m_defUndo.insert(key, before);
    nd->setIsUser(true);
    nd->setDefinitionSourceFile(path);
    nd->setLoaded(true);
    QLCFixtureDef *fresh = nd.release();
    cache->exchangeFixtureDef(old, fresh);
    m_retiredDefs.append(old);

    // Lampen auf die neue Fassung umstellen (wie „Gerät ersetzen“, Zuordnung nach Name/Bedeutung, Adresse bleibt)
    QJsonArray done, errors;
    for (Fixture *fx : users)
    {
        QString c, m;
        const QJsonValue r = dispatchReplace("fixture.replace", QJsonObject{ { "id", qint64(fx->id()) }, { "manufacturer", fresh->manufacturer() },
                                                                            { "model", fresh->model() }, { "mode", target.value(fx->id()) },
                                                                            { "mapping", "meaning" }, { "force", true },
                                                                            { "address", qint64(fx->address()) + 1 } }, c, m);
        if (c.isEmpty())
            done.append(qint64(fx->id()));
        else
            errors.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "error", m } });
    }
    return QJsonObject{ { "updated", true }, { "fixtures", done }, { "errors", errors }, { "canUndo", m_defUndo.contains(key) } };
}
