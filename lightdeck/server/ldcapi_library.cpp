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
#include <QTemporaryDir>
#include "ldcapi.h"
#include "avolitesd4parser.h"
#include "doc.h"
#include "fixture.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturedefcache.h"
#include "qlcchannel.h"
#include <QRegularExpression>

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

/*
 * Beim Hochladen eines Projekts: Lampen, deren Gerätetyp es hier schon gibt, deren Modus aber anders heißt (z. B. „8 Kanal“
 * in der Datei, „8 Kanäle“ hier – gleiche Kanäle), auf den gleichwertigen Modus umstellen. Sonst machte QLC+ beim Laden
 * „Generic“ daraus. Gleichwertig = dieselben Kanalnamen in derselben Reihenfolge wie der Modus der mitgelieferten Definition
 * (ohne mitgelieferte Definition: gleicher Name ohne Groß-/Kleinschreibung bzw. gleiche Kanalzahl bei nur einem Kandidaten).
 * Gibt je Fall eine lesbare Notiz zurück; fehlende Modi ohne Gegenstück werden ebenfalls gemeldet.
 */
QJsonArray LdcApi::fixImportModes(QByteArray &xml, const QHash<QString, QString> &embedded)
{
    QJsonArray notes;
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    auto unesc = [](QString t) { return t.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&"); };
    QHash<QString, QStringList> embeddedModes;   // „Hersteller\nModell\nModus“ → Kanalnamen
    for (auto it = embedded.constBegin(); it != embedded.constEnd(); ++it)
    {
        QTemporaryFile tmp(QDir::tempPath() + "/ldc-imp-XXXXXX.qxf");
        if (!tmp.open())
            continue;
        tmp.write(it.value().toUtf8());
        tmp.close();
        QLCFixtureDef d;
        if (d.loadXML(tmp.fileName()) != QFile::NoError)
            continue;
        for (const QLCFixtureMode *m : d.modes())
        {
            QStringList names;
            for (const QLCChannel *c : m->channels())
                names.append(c->name());
            embeddedModes.insert(it.key() + "\n" + m->name(), names);
        }
    }
    static const QRegularExpression fxRx("<Fixture>\\s*<Manufacturer>([^<]*)</Manufacturer>\\s*<Model>([^<]*)</Model>\\s*<Mode>([^<]*)</Mode>");
    QString text = QString::fromUtf8(xml);
    QList<QPair<int, QPair<int, QString>>> edits;   // Position, Länge, neuer Text (Modus bzw. Modell)
    QHash<QString, QString> newModel;               // „Hersteller\nModell\nModus“ → neues Modell (Kopie „… (aus Projekt)“)
    QHash<QString, QString> decided;                // „Hersteller\nModell\nModus“ → neuer Modus ("" = keiner)
    auto it = fxRx.globalMatch(text);
    while (it.hasNext())
    {
        const QRegularExpressionMatch m = it.next();
        const QString manu = unesc(m.captured(1)), model = unesc(m.captured(2)), mode = unesc(m.captured(3));
        if (model == QLatin1String("Generic") || model == QLatin1String("RGBPanel"))
            continue;
        QLCFixtureDef *def = cache->fixtureDef(manu, model);
        if (def == nullptr || def->mode(mode) != nullptr)
            continue;
        const QString key = manu + "\n" + model + "\n" + mode;
        if (!decided.contains(key))
        {
            QString alias;
            const QStringList want = embeddedModes.value(key);
            QList<QLCFixtureMode *> sameCount;
            for (QLCFixtureMode *cand : def->modes())
            {
                QStringList names;
                for (const QLCChannel *c : cand->channels())
                    names.append(c->name());
                if (!want.isEmpty() && names == want) { alias = cand->name(); break; }
                if (cand->name().compare(mode, Qt::CaseInsensitive) == 0) { alias = cand->name(); break; }
                if (!embedded.contains(manu + "\n" + model) && cand->channels().size() == text.mid(m.capturedEnd()).section("<Channels>", 1, 1).section("<", 0, 0).toInt())
                    sameCount.append(cand);
            }
            if (alias.isEmpty() && sameCount.size() == 1)
                alias = sameCount.first()->name();
            if (!alias.isEmpty())
                notes.append(QString("%1 %2: Modus „%3“ heißt hier „%4“ (gleiche Kanäle) – Lampen zugeordnet").arg(manu, model, mode, alias));
            else if (!want.isEmpty() && def->isUser() && addModeFromImport(def, embedded.value(manu + "\n" + model), mode))
            {
                alias = mode;   // Modus jetzt vorhanden
                notes.append(QString("%1 %2: Modus „%3“ aus der Datei zum eigenen Gerät dazugelegt (andere Kanäle)").arg(manu, model, mode));
            }
            else if (!want.isEmpty() && !def->isUser())
            {
                const QString copy = installImportCopy(embedded.value(manu + "\n" + model), manu, model);
                if (!copy.isEmpty())
                {
                    alias = mode;
                    newModel.insert(key, copy);
                    notes.append(QString("%1 %2: Modus „%3“ gibt es im Standard-Gerät nicht – Fassung aus der Datei als eigenes Gerät „%4“ angelegt").arg(manu, model, mode, copy));
                }
            }
            if (alias.isEmpty())
                notes.append(QString("%1 %2: Modus „%3“ gibt es hier nicht – diese Lampen werden „Generic“ (Gerätetyp prüfen oder mit ⇄ ersetzen)").arg(manu, model, mode));
            decided.insert(key, alias);
        }
        const QString alias = decided.value(key);
        if (!alias.isEmpty() && alias != mode)
            edits.append({ int(m.capturedStart(3)), { int(m.capturedLength(3)), alias.toHtmlEscaped() } });
        if (newModel.contains(key))
            edits.append({ int(m.capturedStart(2)), { int(m.capturedLength(2)), newModel.value(key).toHtmlEscaped() } });
    }
    std::sort(edits.begin(), edits.end(), [](const auto &a, const auto &b) { return a.first < b.first; });
    for (int i = edits.size() - 1; i >= 0; i--)
        text.replace(edits.at(i).first, edits.at(i).second.first, edits.at(i).second.second);
    if (!edits.isEmpty())
        xml = text.toUtf8();
    return notes;
}

/** fehlenden Modus (samt Kanälen, die es noch nicht gibt) aus einer mitgelieferten Definition in eine eigene Definition einfügen */
bool LdcApi::addModeFromImport(QLCFixtureDef *def, const QString &importXml, const QString &modeName, const QString &newName)
{
    const QString path = def->definitionSourceFile();
    QFile in(path);
    if (importXml.isEmpty() || path.isEmpty() || !in.open(QIODevice::ReadOnly))
        return false;
    QString cur = QString::fromUtf8(in.readAll());
    in.close();
    const QString escName = modeName.toHtmlEscaped();
    static const QRegularExpression modeRx("<Mode Name=\"([^\"]*)\"[^>]*>.*?</Mode>", QRegularExpression::DotMatchesEverythingOption);
    QString modeXml;
    for (auto it = modeRx.globalMatch(importXml); it.hasNext();)
    {
        const QRegularExpressionMatch m = it.next();
        if (m.captured(1) == escName || m.captured(1) == modeName) { modeXml = m.captured(0); break; }
    }
    if (modeXml.isEmpty())
        return false;
    // unter anderem Namen einfügen (es gibt schon einen Modus mit diesem Namen, aber mit anderen Kanälen)
    const QString finalName = newName.isEmpty() ? modeName : newName;
    if (!newName.isEmpty())
    {
        static const QRegularExpression nameAttrRx("^<Mode Name=\"[^\"]*\"");
        modeXml.replace(nameAttrRx, "<Mode Name=\"" + newName.toHtmlEscaped() + "\"");
    }
    // Kanäle, die der Modus braucht und die es hier noch nicht gibt, mitnehmen
    static const QRegularExpression chRx("<Channel Name=\"([^\"]*)\"[^>]*?(?:/>|>.*?</Channel>)", QRegularExpression::DotMatchesEverythingOption);
    static const QRegularExpression refRx("<Channel Number=\"\\d+\"[^>]*>([^<]*)</Channel>");
    QSet<QString> have;
    for (auto it = chRx.globalMatch(cur); it.hasNext();)
        have.insert(it.next().captured(1));
    QHash<QString, QString> importCh;
    for (auto it = chRx.globalMatch(importXml); it.hasNext();)
    {
        const QRegularExpressionMatch m = it.next();
        importCh.insert(m.captured(1), m.captured(0));
    }
    QString addCh;
    for (auto it = refRx.globalMatch(modeXml); it.hasNext();)
    {
        QString n = it.next().captured(1);
        const QString attr = n.toHtmlEscaped().replace("&#39;", "&apos;");
        const QString key = have.contains(n) ? n : (have.contains(attr) ? attr : QString());
        if (!key.isEmpty())
            continue;
        const QString src = importCh.value(n, importCh.value(attr));
        if (src.isEmpty())
            return false;   // Kanal fehlt auch in der Datei – lieber nichts ändern
        addCh += " " + src + "\n";
        have.insert(n);
    }
    const int firstMode = cur.indexOf("<Mode ");
    const int lastModeEnd = cur.lastIndexOf("</Mode>");
    if (firstMode < 0 || lastModeEnd < 0)
        return false;
    cur.insert(lastModeEnd + 7, "\n " + modeXml);
    if (!addCh.isEmpty())
        cur.insert(firstMode, addCh.trimmed() + "\n ");
    // neue Fassung lesen, prüfen, speichern und in der Bibliothek tauschen (alte Definition aufheben, nicht löschen)
    QTemporaryFile tmp(QDir::tempPath() + "/ldc-merge-XXXXXX.qxf");
    if (!tmp.open())
        return false;
    tmp.write(cur.toUtf8());
    tmp.close();
    std::unique_ptr<QLCFixtureDef> nd(new QLCFixtureDef());
    if (nd->loadXML(tmp.fileName()) != QFile::NoError || nd->mode(finalName) == nullptr
        || nd->manufacturer() != def->manufacturer() || nd->model() != def->model())
        return false;
    QFile out(path);
    if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate))
        return false;
    out.write(cur.toUtf8());
    out.close();
    nd->setIsUser(true);
    nd->setDefinitionSourceFile(path);
    nd->setLoaded(true);
    QLCFixtureDef *fresh = nd.release();
    m_doc->fixtureDefCache()->exchangeFixtureDef(def, fresh);
    m_retiredDefs.append(def);
    return true;
}

/** mitgelieferte Definition als eigenes Gerät „<Modell> (aus Projekt)“ anlegen (wenn das Standard-Gerät den Modus nicht hat) */
QString LdcApi::installImportCopy(const QString &importXml, const QString &manufacturer, const QString &model, const QString &suffix)
{
    if (importXml.isEmpty())
        return QString();
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    QString name = QString("%1 (%2)").arg(model, suffix);
    for (int n = 2; cache->fixtureDef(manufacturer, name) != nullptr; n++)
        name = QString("%1 (%2 %3)").arg(model, suffix, QString::number(n));
    QString xml = importXml;
    static const QRegularExpression modelRx("<Model>[^<]*</Model>");
    xml.replace(modelRx, "<Model>" + name.toHtmlEscaped() + "</Model>");
    QString file = QString(manufacturer + "-" + name).replace(QRegularExpression("[^A-Za-z0-9._ -]+"), "-");
    file = file.left(80).remove(QRegularExpression("^[^A-Za-z0-9]+")) + ".qxf";
    if (!cache->storeFixtureDef(file, xml) || cache->fixtureDef(manufacturer, name) == nullptr)
        return QString();
    return name;
}

/*
 * Hochgeladene Gerätedatei (.qxf, z. B. aus dem Fixture Editor von QLC+): gibt es Hersteller + Modell noch nicht, wird sie
 * angelegt. Gibt es sie schon, kommen nur die Modi dazu, die es noch nicht gibt (Vergleich über die Kanalnamen in Reihenfolge):
 * – eigenes Gerät: Modus (samt fehlender Kanäle) einfügen; gleicher Name mit anderen Kanälen → „<Name> (hochgeladen)“
 * – Standard-Gerät (nicht änderbar): die Datei als eigenes Gerät „<Modell> (eigene Modi)“ anlegen.
 * Antwort: { status: created|merged|same|copy, model, added: [Modi], same: [Modi], renamed: {alt: neu} }
 */
QString LdcApi::d4ToQxf(const QString &d4, QString &error) const
{
    if (!d4.contains("<Fixture") || d4.size() > 1024 * 1024)
    {
        error = QStringLiteral("Keine Avolites-Gerätedatei (.d4) oder zu groß");
        return QString();
    }
    // eigener Temp-Ordner statt QTemporaryFile: unter Windows bleibt eine QTemporaryFile reserviert, saveXML() konnte nicht hineinschreiben
    QTemporaryDir dir;
    QFile in(dir.filePath(QStringLiteral("in.d4"))), out(dir.filePath(QStringLiteral("out.qxf")));
    if (!dir.isValid() || !in.open(QIODevice::WriteOnly))
    {
        error = QStringLiteral("Zwischenspeichern fehlgeschlagen");
        return QString();
    }
    in.write(d4.toUtf8());
    in.close();
    QLCFixtureDef def;
    AvolitesD4Parser parser;
    if (!parser.loadXML(in.fileName(), &def) || def.manufacturer().isEmpty() || def.model().isEmpty())
    {
        error = QStringLiteral("Avolites-Datei nicht lesbar: %1").arg(parser.lastError());
        return QString();
    }
    // Art: der Einleser von QLC+ erkennt Moving Heads nur bei Pan und Tilt mit je 16 Bit (Upstream-Kandidat) – mit Pan und Tilt ist es
    // auf jeden Fall ein bewegter Kopf (oder Scanner)
    bool pan = false, tilt = false;
    for (const QLCChannel *ch : def.channels())
    {
        pan = pan || ch->group() == QLCChannel::Pan;
        tilt = tilt || ch->group() == QLCChannel::Tilt;
    }
    if (pan && tilt && def.type() != QLCFixtureDef::MovingHead && def.type() != QLCFixtureDef::Scanner)
        def.setType(QLCFixtureDef::MovingHead);
    if (def.modes().isEmpty())
    {
        // Datei ohne <Mode>: alle Kanäle in einem Modus (wie der Fixture Editor von QLC+ es anbietet)
        QLCFixtureMode *mode = new QLCFixtureMode(&def);
        mode->setName(QStringLiteral("Standard"));
        for (QLCChannel *ch : def.channels())
            mode->insertChannel(ch, mode->channels().size());
        def.addMode(mode);
    }
    if (def.saveXML(out.fileName()) != QFile::NoError)
    {
        error = QStringLiteral("Umwandeln fehlgeschlagen");
        return QString();
    }
    QFile f(out.fileName());
    if (!f.open(QIODevice::ReadOnly))
    {
        error = QStringLiteral("Umwandeln fehlgeschlagen");
        return QString();
    }
    return QString::fromUtf8(f.readAll());
}

QJsonValue LdcApi::mergeUploadedDef(const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    QString xml = params.value("xml").toString();
    if (params.contains("d4"))
    {
        // LightDeck Console: Avolites-Gerätedatei (.d4) mit dem Einleser von QLC+ in eine .qxf umwandeln, dann wie gewohnt
        xml = d4ToQxf(params.value("d4").toString(), errMsg);
        if (xml.isEmpty())
            return fail("invalid", errMsg);
    }
    if (!xml.contains("<FixtureDefinition") || xml.size() > 1024 * 1024)
        return fail("invalid", "\"xml\" ist keine Gerätedefinition (FixtureDefinition) oder zu groß");
    QTemporaryFile tmp(QDir::tempPath() + "/ldc-up-XXXXXX.qxf");
    if (!tmp.open())
        return fail("failed", "Zwischenspeichern fehlgeschlagen");
    tmp.write(xml.toUtf8());
    tmp.close();
    QLCFixtureDef up;
    if (up.loadXML(tmp.fileName()) != QFile::NoError || up.manufacturer().isEmpty() || up.model().isEmpty() || up.modes().isEmpty())
        return fail("invalid", "Datei ist keine lesbare Gerätedefinition (Hersteller, Modell und mindestens ein Modus nötig)");
    const QString manu = up.manufacturer(), model = up.model();
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    auto names = [](const QLCFixtureMode *m) { QStringList l; for (const QLCChannel *c : m->channels()) l.append(c->name()); return l; };

    QLCFixtureDef *def = cache->fixtureDef(manu, model);
    if (def == nullptr)
    {
        QString file = QString(manu + "-" + model).replace(QRegularExpression("[^A-Za-z0-9._ -]+"), "-");
        file = file.left(80).remove(QRegularExpression("^[^A-Za-z0-9]+")) + ".qxf";
        if (file == ".qxf")
            file = "Eigenes-Geraet.qxf";
        if (!cache->storeFixtureDef(file, xml) || cache->fixtureDef(manu, model) == nullptr)
            return fail("failed", "Gerätedefinition konnte nicht gespeichert werden");
        QJsonArray modes;
        for (const QLCFixtureMode *m : up.modes())
            modes.append(m->name());
        return QJsonObject{ { "status", "created" }, { "manufacturer", manu }, { "model", model }, { "added", modes }, { "same", QJsonArray() } };
    }
    // welche Modi fehlen?
    QJsonArray same;
    QList<QPair<QString, QString>> todo;   // Modus in der Datei → Name hier
    for (const QLCFixtureMode *m : up.modes())
    {
        bool found = false;
        for (const QLCFixtureMode *have : def->modes())
            if (names(have) == names(m)) { found = true; break; }
        if (found) { same.append(m->name()); continue; }
        QString target = m->name();
        if (def->mode(target) != nullptr)
        {
            target = m->name() + " (hochgeladen)";
            for (int n = 2; def->mode(target) != nullptr; n++)
                target = QString("%1 (hochgeladen %2)").arg(m->name()).arg(n);
        }
        todo.append({ m->name(), target });
    }
    if (todo.isEmpty())
        return QJsonObject{ { "status", "same" }, { "manufacturer", manu }, { "model", model }, { "added", QJsonArray() }, { "same", same } };
    if (!def->isUser())
    {
        const QString copy = installImportCopy(xml, manu, model, QStringLiteral("eigene Modi"));
        if (copy.isEmpty())
            return fail("failed", "Eigene Kopie des Standard-Geräts konnte nicht angelegt werden");
        QJsonArray added;
        for (const auto &t : todo)
            added.append(t.first);
        return QJsonObject{ { "status", "copy" }, { "manufacturer", manu }, { "model", copy }, { "original", model }, { "added", added }, { "same", same } };
    }
    QJsonArray added;
    QJsonObject renamed;
    for (const auto &t : todo)
    {
        def = cache->fixtureDef(manu, model);   // nach jedem Einfügen ist es eine neue Fassung
        if (def == nullptr || !addModeFromImport(def, xml, t.first, t.second == t.first ? QString() : t.second))
            return fail("failed", QString("Modus „%1“ konnte nicht ergänzt werden").arg(t.first));
        added.append(t.second);
        if (t.second != t.first)
            renamed.insert(t.first, t.second);
    }
    // Lampen der Show behalten ihre (aufgehobene, unveränderte) Fassung – Kanäle und Modi sind gleich geblieben;
    // beim nächsten Laden und bei Modus-Wechseln gilt die neue Fassung mit den zusätzlichen Modi
    return QJsonObject{ { "status", "merged" }, { "manufacturer", manu }, { "model", model }, { "added", added }, { "same", same }, { "renamed", renamed } };
}
