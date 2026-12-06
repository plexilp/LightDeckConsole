/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_backup.cpp – Sicherung des Geräts: Projekte, Start-Projekt, eigene Gerätedefinitionen, Einstellungen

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

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QDateTime>
#include <QHostInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <QSettings>

#include "ldcapi.h"
#include "doc.h"
#include "qlcconfig.h"
#include "qlcfixturedefcache.h"

/*
 * Format (JSON, Datei „lightdeck-sicherung-<datum>.json“):
 *   { "format": "lightdeck-backup", "version": 1, "created": "…", "device": "<hostname>", "app": "<QLC+-Version>",
 *     "projects": [{ "name", "xml" }], "autostart": "<name>"|null,
 *     "fixtureDefinitions": [{ "filename", "xml" }], "settings": { "autosaveMinutes": 5 } }
 * Zugänge (Passwörter, PINs, Sitzungen) sind bewusst nicht enthalten.
 */

static const QRegularExpression backupNameRx("^[\\p{L}\\p{N}][\\p{L}\\p{N} ._()-]{0,59}$");
static const QRegularExpression backupDefRx("^[A-Za-z0-9][A-Za-z0-9._ -]{0,80}\\.qxf$");

QJsonValue LdcApi::dispatchBackup(Client &client, const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    const QDir dir(projectsDir());
    const QDir defDir = QLCFixtureDefCache::userDefinitionDirectory();

    if (method == "system.backup")
    {
        QJsonArray projects, defs;
        for (const QFileInfo &fi : dir.entryInfoList(QStringList{ "*.qxw" }, QDir::Files, QDir::Name))
        {
            QFile f(fi.absoluteFilePath());
            if (f.open(QIODevice::ReadOnly))
                projects.append(QJsonObject{ { "name", fi.completeBaseName() }, { "xml", QString::fromUtf8(f.readAll()) } });
        }
        for (const QFileInfo &fi : defDir.entryInfoList(QStringList{ "*.qxf" }, QDir::Files, QDir::Name))
        {
            QFile f(fi.absoluteFilePath());
            if (f.open(QIODevice::ReadOnly) && fi.size() < 1024 * 1024)
                defs.append(QJsonObject{ { "filename", fi.fileName() }, { "xml", QString::fromUtf8(f.readAll()) } });
        }
        // Start-Projekt: Name aus project.files.list
        QString e1, e2;
        QJsonValue autostart;
        for (const QJsonValue &v : dispatchProject(client, "project.files.list", QJsonObject(), e1, e2).toObject().value("files").toArray())
            if (v.toObject().value("autostart").toBool())
                autostart = v.toObject().value("name");
        return QJsonObject{ { "format", "lightdeck-backup" }, { "version", 1 },
                            { "created", QDateTime::currentDateTime().toString(Qt::ISODate) },
                            { "device", QHostInfo::localHostName() }, { "app", QStringLiteral(APPVERSION) },
                            { "projects", projects }, { "autostart", autostart }, { "fixtureDefinitions", defs },
                            { "settings", QJsonObject{ { "autosaveMinutes", m_autosaveMinutes } } },
                            { "modified", m_doc->isModified() } };
    }

    if (method == "system.restore")
    {
        const QJsonObject b = params.value("backup").toObject();
        if (b.value("format").toString() != "lightdeck-backup" || b.value("version").toInt() != 1)
            return fail("invalid", "Keine Sicherung von LightDeck Console (oder eine neuere Fassung)");
        const bool overwrite = params.value("overwrite").toBool();
        QDir().mkpath(dir.absolutePath());
        QJsonArray written, skipped, defsWritten, defsSkipped;
        for (const QJsonValue &v : b.value("projects").toArray())
        {
            const QString name = v.toObject().value("name").toString();
            const QString xml = v.toObject().value("xml").toString();
            if (!backupNameRx.match(name).hasMatch() || name.contains("..") || !xml.contains("<Workspace"))
            {
                skipped.append(name);
                continue;
            }
            const QString path = dir.absoluteFilePath(name + ".qxw");
            if (QFile::exists(path))
            {
                if (!overwrite)
                {
                    skipped.append(name);
                    continue;
                }
                // bisherigen Stand als Version aufheben
                QDir vdir(dir.absoluteFilePath(".versions/" + name));
                vdir.mkpath(".");
                QFile::copy(path, vdir.absoluteFilePath(QFileInfo(path).lastModified().toUTC().toString("yyyyMMdd-HHmmss") + ".qxw"));
                QFile::remove(path);
            }
            QFile f(path);
            if (!f.open(QIODevice::WriteOnly))
                return fail("failed", "Projekt konnte nicht geschrieben werden: " + name);
            f.write(xml.toUtf8());
            written.append(name);
        }
        for (const QJsonValue &v : b.value("fixtureDefinitions").toArray())
        {
            const QString fn = v.toObject().value("filename").toString();
            const QString xml = v.toObject().value("xml").toString();
            if (!backupDefRx.match(fn).hasMatch() || fn.contains("..") || !xml.contains("<FixtureDefinition"))
            {
                defsSkipped.append(fn);
                continue;
            }
            if (defDir.exists(fn) && !overwrite)
            {
                defsSkipped.append(fn);
                continue;
            }
            if (m_doc->fixtureDefCache()->storeFixtureDef(fn, xml))
                defsWritten.append(fn);
            else
                defsSkipped.append(fn);
        }
        if (b.value("settings").toObject().contains("autosaveMinutes"))
        {
            m_autosaveMinutes = qBound(0, b.value("settings").toObject().value("autosaveMinutes").toInt(), 120);
            QSettings().setValue("LightDeckConsole/autosaveMinutes", m_autosaveMinutes);
        }
        QJsonValue autostart;
        const QString as = b.value("autostart").toString();
        if (!as.isEmpty() && QFile::exists(dir.absoluteFilePath(as + ".qxw")))
        {
            QString e1, e2;
            dispatchProject(client, "project.autostart.set", QJsonObject{ { "name", as } }, e1, e2);
            if (e1.isEmpty())
                autostart = as;
        }
        broadcast("project", "project.state", projectInfo());
        return QJsonObject{ { "projects", QJsonObject{ { "written", written }, { "skipped", skipped } } },
                            { "fixtureDefinitions", QJsonObject{ { "written", defsWritten }, { "skipped", defsSkipped } } },
                            { "autostart", autostart } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
