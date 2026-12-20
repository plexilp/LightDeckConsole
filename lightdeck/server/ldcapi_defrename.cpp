/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_defrename.cpp – eigenen Gerätetyp umbenennen (library.definition.rename)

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

// Ein eigener Gerätetyp bekommt einen anderen Hersteller/Modell-Namen (z. B. ein importiertes „Thomann – Bi-Color PAR“ heißt
// danach „Eurolite – LED Theatre COB 200“). Die Datei in der Benutzerbibliothek wird unter dem neuen Namen geschrieben, die
// alte entfernt; in der Bibliothek wird die Definition getauscht (die alte wird aufgehoben, nicht gelöscht – Zeiger darauf
// können noch leben). Lampen der Show zeigen danach auf die neue Definition: gleiche Modi und Kanäle, also bleiben Werte,
// Szenen, Plätze und Gruppen unverändert. Gespeicherte Projekte im Projektordner werden auf Wunsch mit umgeschrieben (der
// bisherige Stand bleibt wie beim Speichern als Version erhalten).
// Gibt es den neuen Namen schon: Konflikt; mit "merge": true werden die Lampen auf den vorhandenen Typ umgestellt (Modi nach
// Namen, wie „Gerät ersetzen“) und der alte Typ entfernt.

#include <memory>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <QTemporaryFile>
#include "ldcapi.h"
#include "doc.h"
#include "fixture.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturedefcache.h"

namespace
{
QString unescapeXml(QString t)
{
    return t.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&#39;", "'").replace("&amp;", "&");
}

/** <Manufacturer>/<Model> der Lampen eines Projekts (Text einer .qxw) umschreiben; Rückgabe: Anzahl der Lampen */
int rewriteProjectText(QString &text, const QString &oldManu, const QString &oldModel, const QString &newManu, const QString &newModel)
{
    static const QRegularExpression fxRx("<Fixture>\\s*<Manufacturer>([^<]*)</Manufacturer>\\s*<Model>([^<]*)</Model>");
    QList<QRegularExpressionMatch> hits;
    for (auto it = fxRx.globalMatch(text); it.hasNext();)
    {
        const QRegularExpressionMatch m = it.next();
        if (unescapeXml(m.captured(1)) == oldManu && unescapeXml(m.captured(2)) == oldModel)
            hits.append(m);
    }
    for (int i = hits.size() - 1; i >= 0; i--)   // von hinten, damit die Positionen stimmen
    {
        const QRegularExpressionMatch &m = hits.at(i);
        text.replace(m.capturedStart(2), m.capturedLength(2), newModel.toHtmlEscaped());
        text.replace(m.capturedStart(1), m.capturedLength(1), newManu.toHtmlEscaped());
    }
    return hits.size();
}

/** Dateiname für die Benutzerbibliothek wie beim Hochladen: nur einfache Zeichen, keine Pfade */
QString safeDefFileName(const QString &manu, const QString &model)
{
    QString file = QString(manu + "-" + model).replace(QRegularExpression("[^A-Za-z0-9._ -]+"), "-");
    file.replace(QRegularExpression("\\.{2,}"), ".");
    file = file.left(76).remove(QRegularExpression("^[^A-Za-z0-9]+")).trimmed();
    return file.isEmpty() ? QStringLiteral("Eigenes-Geraet") : file;
}
}

QJsonValue LdcApi::renameDefinition(const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    const QString manufacturer = params.value("manufacturer").toString(), model = params.value("model").toString();
    const QString newManu = params.value("newManufacturer").toString().simplified(), newModel = params.value("newModel").toString().simplified();
    const bool projects = params.value("projects").toBool(false), merge = params.value("merge").toBool(false);
    if (manufacturer.isEmpty() || model.isEmpty())
        return fail("invalid", "\"manufacturer\" und \"model\" fehlen");
    if (newManu.isEmpty() || newModel.isEmpty())
        return fail("invalid", "Neuer Hersteller und neues Modell dürfen nicht leer sein");
    static const QRegularExpression badRx("[\\x00-\\x1f<>]");
    if (newManu.size() > 100 || newModel.size() > 100 || badRx.match(newManu + newModel).hasMatch())
        return fail("invalid", "Name zu lang oder mit ungültigen Zeichen (höchstens 100 Zeichen, keine < >)");
    if (newManu == KXMLFixtureGeneric && (newModel == KXMLFixtureGeneric || newModel == QLatin1String("RGBPanel")))
        return fail("invalid", "Dieser Name ist für eingebaute Geräte reserviert");
    QLCFixtureDef *old = cache->fixtureDef(manufacturer, model);
    if (old == nullptr)
        return fail("notfound", "Gerätetyp nicht gefunden");
    if (!old->isUser())
        return fail("forbidden", "Standard-Geräte lassen sich nicht umbenennen – bitte als eigenes Gerät kopieren und die Kopie umbenennen");
    const QString path = old->definitionSourceFile();
    const QDir userDir = QLCFixtureDefCache::userDefinitionDirectory();
    if (path.isEmpty() || QFileInfo(path).canonicalPath() != userDir.canonicalPath())
        return fail("forbidden", "Dieser Gerätetyp liegt nicht in der eigenen Bibliothek");
    if (newManu == old->manufacturer() && newModel == old->model())
        return fail("invalid", "Der Name ist unverändert");
    const QString oldManu = old->manufacturer(), oldModel = old->model();

    // gibt es den neuen Namen schon? (auch in anderer Groß-/Kleinschreibung – sonst wären zwei Typen kaum zu unterscheiden)
    QLCFixtureDef *existing = cache->fixtureDef(newManu, newModel);
    if (existing == nullptr)
    {
        const QMap<QString, QMap<QString, bool>> all = cache->fixtureCache();
        for (auto m = all.constBegin(); m != all.constEnd() && existing == nullptr; ++m)
            if (m.key().compare(newManu, Qt::CaseInsensitive) == 0)
                for (auto mo = m.value().constBegin(); mo != m.value().constEnd(); ++mo)
                    if (mo.key().compare(newModel, Qt::CaseInsensitive) == 0 && !(m.key() == oldManu && mo.key() == oldModel))
                    {
                        existing = cache->fixtureDef(m.key(), mo.key());
                        break;
                    }
    }
    if (existing == old)
        existing = nullptr;   // nur Groß-/Kleinschreibung des eigenen Namens geändert

    QList<Fixture *> users;
    for (Fixture *fx : m_doc->fixtures())
        if (fx->fixtureDef() == old)
            users.append(fx);

    if (existing != nullptr && !merge)
    {
        errCode = "conflict";
        errMsg = QString("Den Gerätetyp „%1 %2“ gibt es schon").arg(existing->manufacturer(), existing->model());
        return QJsonObject{ { "existing", QJsonObject{ { "manufacturer", existing->manufacturer() }, { "model", existing->model() },
                                                       { "user", existing->isUser() } } },
                            { "fixtures", qint64(users.size()) } };
    }

    QJsonObject result{ { "manufacturer", oldManu }, { "model", oldModel } };
    QJsonArray done, errors;
    if (existing != nullptr)
    {
        // ---- zusammenführen: Lampen auf den vorhandenen Typ (Modi nach Namen), alten Typ entfernen
        QStringList missing;
        for (Fixture *fx : users)
        {
            const QString mode = fx->fixtureMode() ? fx->fixtureMode()->name() : QString();
            if (existing->mode(mode) == nullptr && !missing.contains(mode))
                missing.append(mode);
        }
        if (!missing.isEmpty())
            return fail("invalid", QString("Im vorhandenen Gerätetyp fehlt der Modus „%1“ – Lampen nicht umgestellt").arg(missing.join("“, „")));
        for (Fixture *fx : users)
        {
            QString c, m;
            dispatchReplace("fixture.replace", QJsonObject{ { "id", qint64(fx->id()) }, { "manufacturer", existing->manufacturer() },
                                                            { "model", existing->model() }, { "mode", fx->fixtureMode()->name() },
                                                            { "mapping", "meaning" }, { "force", true },
                                                            { "address", qint64(fx->address()) + 1 } }, c, m);
            if (c.isEmpty())
                done.append(qint64(fx->id()));
            else
                errors.append(QJsonObject{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "error", m } });
        }
        if (!errors.isEmpty())
        {
            result.insert("fixtures", done);
            result.insert("errors", errors);
            errCode = "failed";
            errMsg = "Nicht alle Lampen ließen sich umstellen – der alte Gerätetyp bleibt erhalten";
            return result;
        }
        QFile::remove(path);
        cache->exchangeFixtureDef(old, nullptr);
        m_retiredDefs.append(old);
        m_defUndo.remove(oldManu + "\n" + oldModel);
        result.insert("merged", true);
        result.insert("newManufacturer", existing->manufacturer());
        result.insert("newModel", existing->model());
    }
    else
    {
        // ---- umbenennen: Datei unter neuem Namen schreiben, prüfen, alte Datei entfernen, Definition tauschen
        QFile in(path);
        if (!in.open(QIODevice::ReadOnly))
            return fail("failed", "Gerätedefinition konnte nicht gelesen werden");
        QString xml = QString::fromUtf8(in.readAll());
        in.close();
        static const QRegularExpression manuRx("<Manufacturer>[^<]*</Manufacturer>"), modelRx("<Model>[^<]*</Model>");
        const QRegularExpressionMatch mm = manuRx.match(xml);
        if (!mm.hasMatch())
            return fail("failed", "Die Gerätedefinition hat keinen Hersteller-Eintrag");
        xml.replace(mm.capturedStart(), mm.capturedLength(), "<Manufacturer>" + newManu.toHtmlEscaped() + "</Manufacturer>");
        const QRegularExpressionMatch mo = modelRx.match(xml);
        if (!mo.hasMatch())
            return fail("failed", "Die Gerätedefinition hat keinen Modell-Eintrag");
        xml.replace(mo.capturedStart(), mo.capturedLength(), "<Model>" + newModel.toHtmlEscaped() + "</Model>");

        std::unique_ptr<QLCFixtureDef> nd(new QLCFixtureDef());
        QTemporaryFile tmp(QDir::tempPath() + "/ldc-ren-XXXXXX.qxf");
        if (!tmp.open())
            return fail("failed", "Temporäre Datei nicht möglich");
        tmp.write(xml.toUtf8());
        tmp.close();
        if (nd->loadXML(tmp.fileName()) != QFile::NoError || nd->modes().isEmpty() || nd->manufacturer() != newManu || nd->model() != newModel)
            return fail("failed", "Die umbenannte Gerätedefinition ist nicht lesbar");
        for (Fixture *fx : users)
            if (fx->fixtureMode() == nullptr || nd->mode(fx->fixtureMode()->name()) == nullptr)
                return fail("failed", "Die umbenannte Gerätedefinition ist nicht lesbar");

        // neuer Dateiname (nur einfache Zeichen, im Ordner der Benutzerbibliothek); belegt → „-2“, „-3“ …
        const QString base = safeDefFileName(newManu, newModel);
        QString newPath = userDir.absoluteFilePath(base + ".qxf");
        for (int n = 2; QFileInfo::exists(newPath) && QFileInfo(newPath).canonicalFilePath() != QFileInfo(path).canonicalFilePath(); n++)
            newPath = userDir.absoluteFilePath(QString("%1-%2.qxf").arg(base).arg(n));
        if (QFileInfo(newPath).absolutePath() != userDir.absolutePath())
            return fail("failed", "Ungültiger Dateiname");
        const bool samePath = QFileInfo::exists(newPath) && QFileInfo(newPath).canonicalFilePath() == QFileInfo(path).canonicalFilePath();
        QFile out(newPath);
        if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate))
            return fail("failed", "Gerätedefinition konnte nicht gespeichert werden");
        out.write(xml.toUtf8());
        out.close();
        if (!samePath && newPath.compare(path, Qt::CaseInsensitive) != 0)
            QFile::remove(path);
        nd->setIsUser(true);
        nd->setDefinitionSourceFile(newPath);
        nd->setLoaded(true);
        QLCFixtureDef *fresh = nd.release();
        cache->exchangeFixtureDef(old, fresh);
        m_retiredDefs.append(old);   // Lampen und laufende Funktionen können noch Zeiger auf die alten Kanäle haben
        m_defUndo.remove(oldManu + "\n" + oldModel);

        // Lampen: gleiche Modi und Kanäle der neuen Definition (Werte, Szenen, Gruppen und Adresse bleiben)
        for (Fixture *fx : users)
        {
            QLCFixtureDef *retired = nullptr;
            fx->setFixtureDefinition(fresh, fresh->mode(fx->fixtureMode()->name()), &retired);
            if (retired != nullptr)
                m_retiredDefs.append(retired);
            QVariantMap res;   // Baum und Karte der QLC+-Oberfläche auffrischen
            emit requestAppAction("fixture.move", QVariantMap{ { "id", fx->id() }, { "address", fx->address() } }, res);
            done.append(qint64(fx->id()));
        }
        // „Gerät ersetzen › Rückgängig“ soll den Typ unter seinem neuen Namen finden
        for (auto it = m_replaceUndo.begin(); it != m_replaceUndo.end(); ++it)
            if (it->manufacturer == oldManu && it->model == oldModel)
            {
                it->manufacturer = newManu;
                it->model = newModel;
            }
        result.insert("renamed", true);
        result.insert("newManufacturer", newManu);
        result.insert("newModel", newModel);
        result.insert("filename", QFileInfo(newPath).fileName());
    }
    const QString targetManu = result.value("newManufacturer").toString(), targetModel = result.value("newModel").toString();

    // ---- gespeicherte Projekte: das offene immer (sonst passte die Datei nicht mehr zur Bibliothek), die anderen auf Wunsch
    const QDir pdir(projectsDir());
    const QString current = currentProjectPath();
    const QString currentAbs = current.isEmpty() ? QString() : QFileInfo(current).absoluteFilePath();
    QJsonArray changedProjects;
    int projectFixtures = 0;
    bool currentRewritten = false;
    auto rewriteFile = [&](const QString &file, bool keepVersion) -> int {
        QFile f(file);
        if (!f.open(QIODevice::ReadOnly))
            return 0;
        QString text = QString::fromUtf8(f.readAll());
        f.close();
        const int n = rewriteProjectText(text, oldManu, oldModel, targetManu, targetModel);
        if (n == 0)
            return 0;
        if (keepVersion)
            keepProjectVersion(pdir.absolutePath(), QFileInfo(file).completeBaseName(), file, QStringLiteral("manual"));
        QFile w(file);
        if (!w.open(QIODevice::WriteOnly | QIODevice::Truncate))
            return 0;
        w.write(text.toUtf8());
        return n;
    };
    if (pdir.exists())
        for (const QFileInfo &fi : pdir.entryInfoList(QStringList{ "*.qxw" }, QDir::Files, QDir::Name))
        {
            const bool isCurrent = fi.absoluteFilePath() == currentAbs;
            if (!isCurrent && !projects)
                continue;
            const int n = rewriteFile(fi.absoluteFilePath(), true);
            if (n == 0)
                continue;
            if (isCurrent)
                currentRewritten = true;
            else
            {
                changedProjects.append(QJsonObject{ { "name", fi.completeBaseName() }, { "fixtures", n } });
                projectFixtures += n;
            }
        }
    // offenes Projekt außerhalb des Projektordners und das Start-Projekt (Kopie) ohne Versionen
    if (!currentAbs.isEmpty() && QFileInfo(currentAbs).absolutePath() != pdir.absolutePath() && currentAbs.endsWith(".qxw"))
        currentRewritten = rewriteFile(currentAbs, false) > 0 || currentRewritten;
    const QString autostart = QDir::homePath() + "/.qlcplus/autostart.qxw";
    if (QFileInfo(autostart).absoluteFilePath() != currentAbs && QFile::exists(autostart))
        rewriteFile(autostart, false);

    if (!users.isEmpty() && !currentRewritten)
        m_doc->setModified();   // ungespeichertes Projekt: beim nächsten Speichern steht der neue Name drin
    if (!users.isEmpty())
        broadcast("fixtures", "fixture.list", QJsonValue());

    result.insert("fixtures", done);
    result.insert("errors", errors);
    result.insert("projects", changedProjects);
    result.insert("projectFixtures", projectFixtures);
    result.insert("currentProjectFile", currentRewritten);
    return result;
}
