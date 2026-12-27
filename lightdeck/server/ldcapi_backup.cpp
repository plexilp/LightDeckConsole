/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_backup.cpp – Sicherung des Geräts: Projekte, Start-Projekt, eigene Gerätedefinitionen, Lieder-Bibliothek, Einstellungen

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

#include <algorithm>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QDateTime>
#include <QHostInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <QSettings>
#include <QCryptographicHash>
#include <QJsonDocument>

#include "ldcapi.h"
#include "ldcmcp.h"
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

// ---- automatische Sicherung: Dateien „auto-<Zeit>.json“ bzw. „manuell-<Zeit>.json“ im Ordner lightdeck-sicherungen,
// LightDeck Console (MCP): „ki-<Zeit>.json“ = Sicherung vor der ersten Änderung einer KI-Sitzung (ldcmcp_changes.cpp)
// (KI: mit Millisekunden und bei Gleichstand einer Nummer, damit zwei Sitzungen nie dieselbe Datei bekommen)
static const QRegularExpression backupFileRx("^(auto|manuell|ki)-\\d{8}-\\d{6}(-\\d{3})?(-\\d{1,3})?\\.json$");

bool LdcApi::backupExists(const QString &name) const
{
    return backupFileRx.match(name).hasMatch() && QFileInfo::exists(QDir(backupsDir()).absoluteFilePath(name));
}

QString LdcApi::backupsDir() const
{
    return QDir(projectsDir()).absoluteFilePath("../lightdeck-sicherungen");
}

QJsonObject LdcApi::backupJson(bool withCurrent)
{
    Client sys; sys.role = Admin; sys.user = "system";
    QString e1, e2;
    QJsonObject b = dispatchBackup(sys, "system.backup", QJsonObject(), e1, e2).toObject();
    if (withCurrent)
    {
        QByteArray xml;
        emit requestProjectXml(xml);
        if (!xml.isEmpty())
            b.insert("current", QJsonObject{ { "name", QFileInfo(m_doc->workspacePath()).completeBaseName() }, { "xml", QString::fromUtf8(xml) } });
    }
    return b;
}

QString LdcApi::writeBackupFile(const QString &prefix, bool onlyIfChanged)
{
    QDir d(backupsDir());
    d.mkpath(".");
    QJsonObject b = backupJson(true);
    // Fingerabdruck ohne Zeitstempel: unverändert = keine neue Datei
    QJsonObject key = b; key.remove("created"); key.remove("modified");
    const QString hash = QString::fromLatin1(QCryptographicHash::hash(QJsonDocument(key).toJson(QJsonDocument::Compact), QCryptographicHash::Sha1).toHex());
    QSettings st;
    if (onlyIfChanged && st.value("LightDeckConsole/autoBackupHash").toString() == hash)
        return QString();
    b.insert("kind", prefix);
    QString name = prefix + "-" + QDateTime::currentDateTime().toString(prefix == "ki" ? "yyyyMMdd-HHmmss-zzz" : "yyyyMMdd-HHmmss") + ".json";
    for (int i = 2; prefix == "ki" && d.exists(name) && i < 1000; i++)
        name = name.section('.', 0, 0).section('-', 0, 3) + QString("-%1.json").arg(i);
    QFile f(d.absoluteFilePath(name));
    if (!f.open(QIODevice::WriteOnly))
        return QString();
    f.write(QJsonDocument(b).toJson(QJsonDocument::Compact));
    f.close();
    st.setValue("LightDeckConsole/autoBackupHash", hash);
    // aufräumen: je Art die neuesten „keep“ behalten
    const int keep = qBound(1, st.value("LightDeckConsole/autoBackupKeep", 10).toInt(), 100);
    QFileInfoList list = d.entryInfoList(QStringList{ prefix + "-*.json" }, QDir::Files, QDir::Name);
    // LightDeck Console (MCP): Sicherungen, auf die das KI-Protokoll noch verweist („Sitzung zurücknehmen“), bleiben
    const QSet<QString> keepAlso = (prefix == "ki" && m_mcp) ? m_mcp->referencedBackups() : QSet<QString>();
    int extra = 0;
    for (const QFileInfo &fi : list)
        if (keepAlso.contains(fi.fileName()))
            extra++;
    while (list.size() > keep + extra && !list.isEmpty())
    {
        const QFileInfo fi = list.takeFirst();
        if (keepAlso.contains(fi.fileName()))
        {
            extra--;
            continue;
        }
        QFile::remove(fi.absoluteFilePath());
    }
    return name;
}

void LdcApi::autoBackupTick()
{
    QSettings st;
    if (!st.value("LightDeckConsole/autoBackup", true).toBool())
        return;
    const int hours = qBound(1, st.value("LightDeckConsole/autoBackupHours", 24).toInt(), 168);
    const QDir d(backupsDir());
    const QFileInfoList list = d.entryInfoList(QStringList{ "auto-*.json" }, QDir::Files, QDir::Name);
    if (!list.isEmpty() && list.last().lastModified().secsTo(QDateTime::currentDateTime()) < qint64(hours) * 3600)
        return;
    const QString n = writeBackupFile("auto", true);
    if (!n.isEmpty())
        m_log.add(QStringLiteral("system"), QString(), QString(), QStringLiteral("system.backups.auto"), n);
}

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
                            // LightDeck Console: Geräte-Bibliothek (Lieder auf dem Pult, ldcapi_devlibrary.cpp)
                            { "library", QJsonObject{ { "songs", librarySongsBackup() } } },
                            { "settings", QJsonObject{ { "autosaveMinutes", m_autosaveMinutes } } },
                            { "modified", m_doc->isModified() } };
    }

    // ---- automatische Sicherungen: Liste, eine holen (zum Einspielen mit system.restore), jetzt sichern, Einstellungen
    if (method == "system.backups.list")
    {
        QJsonArray list;
        const QDir d(backupsDir());
        QFileInfoList fl = d.entryInfoList(QStringList{ "*.json" }, QDir::Files, QDir::Name);
        std::reverse(fl.begin(), fl.end());
        for (const QFileInfo &fi : fl)
            if (backupFileRx.match(fi.fileName()).hasMatch())
                list.append(QJsonObject{ { "name", fi.fileName() }, { "kind", fi.fileName().section('-', 0, 0) },
                                         { "created", fi.lastModified().toString(Qt::ISODate) }, { "size", qint64(fi.size()) } });
        QSettings st;
        return QJsonObject{ { "backups", list }, { "enabled", st.value("LightDeckConsole/autoBackup", true).toBool() },
                            { "hours", st.value("LightDeckConsole/autoBackupHours", 24).toInt() }, { "keep", st.value("LightDeckConsole/autoBackupKeep", 10).toInt() } };
    }
    if (method == "system.backups.get")
    {
        const QString name = params.value("name").toString();
        if (!backupFileRx.match(name).hasMatch())
            return fail("invalid", "\"name\" ungültig");
        QFile f(QDir(backupsDir()).absoluteFilePath(name));
        if (!f.open(QIODevice::ReadOnly))
            return fail("notfound", "Sicherung nicht gefunden");
        return QJsonDocument::fromJson(f.readAll()).object();
    }
    if (method == "system.backups.create")
    {
        const QString n = writeBackupFile("manuell", false);
        if (n.isEmpty())
            return fail("failed", "Sicherung konnte nicht geschrieben werden");
        (void)client;
        return QJsonObject{ { "name", n } };
    }
    if (method == "system.backups.settings")
    {
        QSettings st;
        if (params.contains("enabled")) st.setValue("LightDeckConsole/autoBackup", params.value("enabled").toBool());
        if (params.contains("hours")) st.setValue("LightDeckConsole/autoBackupHours", qBound(1, params.value("hours").toInt(24), 168));
        if (params.contains("keep")) st.setValue("LightDeckConsole/autoBackupKeep", qBound(1, params.value("keep").toInt(10), 100));
        return QJsonObject{ { "enabled", st.value("LightDeckConsole/autoBackup", true).toBool() }, { "hours", st.value("LightDeckConsole/autoBackupHours", 24).toInt() },
                            { "keep", st.value("LightDeckConsole/autoBackupKeep", 10).toInt() } };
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
                keepProjectVersion(dir.absolutePath(), name, path, QStringLiteral("manual"));   // ldcapi_autosave.cpp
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
        const QJsonObject libSongs = librarySongsRestore(b.value("library").toObject().value("songs").toArray(), overwrite);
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
                            { "librarySongs", libSongs },
                            { "autostart", autostart } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
