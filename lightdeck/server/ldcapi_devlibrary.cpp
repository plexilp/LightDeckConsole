/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_devlibrary.cpp – Geräte-Bibliothek: Lieder auf dem Pult (library.songs.*), Gerätetypen aus Projektdateien
  speichern und ihre Verwendung in Projekten (library.definition.project/install/usage)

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

// Lieder-Bibliothek: je Lied eine Datei „<Name>.ldcsong“ im Format des Lied-Exports (songtransfer.js) im Ordner
// lightdeck-library/songs neben den Projekten (~/.qlcplus/lightdeck-library/songs). Sie gehört dem Pult, nicht dem Projekt:
// project.export/project.save nehmen sie nicht mit, die Sicherung des Geräts (system.backup) schon.
// Name = Dateiname (geprüft, ohne Pfad), Datum = Änderungszeit der Datei. Grenzen: Größe je Datei, Anzahl, Gesamtgröße.
// Rechte: ansehen, einfügen und neu ablegen ab Techniker; überschreiben, umbenennen und löschen nur Admin.

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QSaveFile>
#include <QDateTime>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "fixture.h"
#include "qlcfixturedef.h"
#include "qlcfixturedefcache.h"

namespace
{
const qint64 kMaxSongFile = 3 * 1024 * 1024 + 512 * 1024;   ///< wie die Grenze je WebSocket-Nachricht der Oberfläche
const int kMaxSongFiles = 200;
const qint64 kMaxSongTotal = 20 * 1024 * 1024;   ///< auch Teil jeder Sicherung des Geräts
const int kMaxSongsPerFile = 50;

const QRegularExpression &songFileRx()
{
    static const QRegularExpression rx(QStringLiteral("^[\\p{L}\\p{N}][\\p{L}\\p{N} ._()',&!+-]{0,79}\\.ldcsong$"));
    return rx;
}

bool validSongFile(const QString &file)
{
    // unter Windows reservierte Namen (CON, NUL, COM1 …) nicht zulassen
    static const QRegularExpression reserved(QStringLiteral("^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\\..*)?$"), QRegularExpression::CaseInsensitiveOption);
    return songFileRx().match(file).hasMatch() && !file.contains(QLatin1String("..")) && !reserved.match(file).hasMatch();
}

/** Dateiname aus einem frei gewählten Namen (nicht erlaubte Zeichen → „-“) */
QString songFileFor(const QString &name)
{
    static const QString extra = QStringLiteral(" ._()',&!+-");
    QString n;
    for (const QChar c : name.simplified())
        n += c.isLetterOrNumber() || extra.contains(c) ? c : QChar('-');
    while (!n.isEmpty() && !n.at(0).isLetterOrNumber())
        n.remove(0, 1);
    n = n.left(80).trimmed();
    while (n.endsWith('.'))
        n.chop(1);
    if (n.isEmpty())
        return QString();
    const QString file = n + QStringLiteral(".ldcsong");
    return validSongFile(file) ? file : QString();
}

/** Inhalt prüfen: Lied-Export (format "ldcsong", Version 1) mit Liedern und Projektteil; Felder mit Geheimnis-Namen fallen weg */
bool checkSongData(const QJsonObject &d, QJsonObject &out, QString &why)
{
    const QJsonArray songs = d.value("songs").toArray();
    const QString qxw = d.value("qxw").toString();
    if (d.value("format").toString() != QLatin1String("ldcsong") || d.value("version").toInt(0) != 1)
        why = QStringLiteral("Keine Lied-Datei (.ldcsong, Version 1)");
    else if (songs.isEmpty() || songs.size() > kMaxSongsPerFile)
        why = QStringLiteral("Die Lied-Datei enthält keine oder zu viele Lieder");
    else if (!qxw.contains(QLatin1String("<Workspace")))
        why = QStringLiteral("Der Projektteil der Lied-Datei fehlt");
    if (!why.isEmpty())
        return false;
    QJsonArray clean;
    for (const QJsonValue &s : songs)
    {
        if (!s.isObject() || !s.toObject().value("title").isString())
        {
            why = QStringLiteral("Ein Lied in der Datei ist fehlerhaft");
            return false;
        }
        clean.append(LdcProjectData::scrubSecrets(s));
    }
    out = QJsonObject{ { "format", "ldcsong" }, { "version", 1 }, { "app", d.value("app").toString().left(80) },
                       { "exported", d.value("exported").toString().left(40) }, { "songs", clean }, { "qxw", qxw } };
    if (QJsonDocument(out).toJson(QJsonDocument::Compact).size() > kMaxSongFile)
    {
        why = QStringLiteral("Die Lied-Datei ist zu groß");
        return false;
    }
    return true;
}

QString xmlText(QString s)
{
    return s.replace('&', QLatin1String("&amp;")).replace('<', QLatin1String("&lt;")).replace('>', QLatin1String("&gt;"));
}
} // namespace

QString LdcApi::librarySongsDir()
{
    return QDir::cleanPath(QDir(projectsDir()).absoluteFilePath("../lightdeck-library/songs"));
}

QJsonArray LdcApi::librarySongsBackup()
{
    QJsonArray out;
    const QDir dir(librarySongsDir());
    for (const QFileInfo &fi : dir.entryInfoList(QStringList{ "*.ldcsong" }, QDir::Files, QDir::Name))
    {
        if (!validSongFile(fi.fileName()) || fi.isSymLink() || fi.size() > kMaxSongFile)
            continue;
        QFile f(fi.absoluteFilePath());
        if (!f.open(QIODevice::ReadOnly))
            continue;
        const QJsonObject data = QJsonDocument::fromJson(f.readAll()).object();
        if (!data.isEmpty())
            out.append(QJsonObject{ { "file", fi.fileName() }, { "data", data } });
    }
    return out;
}

QJsonObject LdcApi::librarySongsRestore(const QJsonArray &list, bool overwrite)
{
    QJsonArray written, skipped;
    QDir dir(librarySongsDir());
    dir.mkpath(".");
    for (const QJsonValue &v : list)
    {
        const QString file = v.toObject().value("file").toString();
        if (!validSongFile(file))   // zuerst die billige Prüfung (vor den Verzeichnislisten unten)
        {
            skipped.append(file.left(100));
            continue;
        }
        QJsonObject clean;
        QString why;
        const bool exists = QFileInfo::exists(dir.absoluteFilePath(file));
        qint64 total = 0;
        for (const QFileInfo &fi : dir.entryInfoList(QStringList{ "*.ldcsong" }, QDir::Files))
            total += fi.fileName() == file ? 0 : fi.size();
        if (!validSongFile(file) || !checkSongData(v.toObject().value("data").toObject(), clean, why) || (exists && !overwrite)
            || (!exists && dir.entryList(QStringList{ "*.ldcsong" }, QDir::Files).size() >= kMaxSongFiles)
            || total + QJsonDocument(clean).toJson(QJsonDocument::Compact).size() > kMaxSongTotal
            || QFileInfo(dir.absoluteFilePath(file)).isSymLink())
        {
            skipped.append(file.left(100));
            continue;
        }
        QSaveFile f(dir.absoluteFilePath(file));
        if (f.open(QIODevice::WriteOnly) && f.write(QJsonDocument(clean).toJson(QJsonDocument::Compact)) > 0 && f.commit())
            written.append(file);
        else
            skipped.append(file);
    }
    return QJsonObject{ { "written", written }, { "skipped", skipped } };
}

QJsonValue LdcApi::dispatchDevLibrary(Client &client, const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };

    // ---------------------------------------------------------------- Lieder-Bibliothek
    if (method.startsWith(QLatin1String("library.songs.")))
    {
        QDir dir(librarySongsDir());
        auto entry = [](const QFileInfo &fi) {
            return QJsonObject{ { "file", fi.fileName() }, { "name", fi.completeBaseName() },
                                { "saved", fi.lastModified().toUTC().toString(Qt::ISODate) }, { "size", fi.size() } };
        };
        auto listFiles = [&]() {
            QFileInfoList out;
            for (const QFileInfo &fi : dir.entryInfoList(QStringList{ "*.ldcsong" }, QDir::Files, QDir::Name))
                if (validSongFile(fi.fileName()) && !fi.isSymLink())
                    out.append(fi);
            return out;
        };
        // Datei aus "file": nur ein geprüfter Name im Bibliotheksordner (kein Pfad, keine Verknüpfung)
        auto pick = [&](QFileInfo &fi) {
            const QString file = params.value("file").toString();
            if (!validSongFile(file))
                return false;
            fi = QFileInfo(dir.absoluteFilePath(file));
            return fi.exists() && fi.isFile() && !fi.isSymLink() && QDir(fi.absolutePath()) == dir;
        };

        if (method == "library.songs.list")
        {
            QJsonArray songs;
            qint64 total = 0;
            for (const QFileInfo &fi : listFiles())
            {
                songs.append(entry(fi));
                total += fi.size();
            }
            return QJsonObject{ { "songs", songs }, { "max", kMaxSongFiles }, { "total", total } };
        }
        if (method == "library.songs.get")
        {
            QFileInfo fi;
            if (!pick(fi))
                return fail("notfound", "Lied nicht in der Bibliothek");
            if (fi.size() > kMaxSongFile)
                return fail("invalid", "Die Lied-Datei ist zu groß");
            QFile f(fi.absoluteFilePath());
            if (!f.open(QIODevice::ReadOnly))
                return fail("failed", "Lied konnte nicht gelesen werden");
            QJsonObject clean;
            QString why;
            if (!checkSongData(QJsonDocument::fromJson(f.readAll()).object(), clean, why))
                return fail("invalid", why);
            QJsonObject out = entry(fi);
            out.insert("data", clean);
            return out;
        }
        if (method == "library.songs.put")
        {
            const QString name = params.value("name").toString().left(200);
            const QString file = songFileFor(name);
            if (file.isEmpty())
                return fail("invalid", "\"name\" fehlt oder enthält keine gültigen Zeichen");
            QJsonObject clean;
            QString why;
            if (!checkSongData(params.value("data").toObject(), clean, why))
                return fail("invalid", why);
            const QFileInfoList files = listFiles();
            const QString path = dir.absoluteFilePath(file);
            const bool exists = QFileInfo::exists(path);
            if (exists && !params.value("overwrite").toBool())
                return fail("exists", "Ein Lied mit diesem Namen liegt schon in der Bibliothek");
            if (exists && client.role < Admin)
                return fail("forbidden", "Überschreiben dürfen nur Admins");
            if (QFileInfo(path).isSymLink())   // auch eine ins Leere zeigende Verknüpfung
                return fail("forbidden", "Datei ist eine Verknüpfung");
            const QByteArray bytes = QJsonDocument(clean).toJson(QJsonDocument::Compact);
            qint64 total = bytes.size();
            for (const QFileInfo &fi : files)
                if (fi.fileName() != file)
                    total += fi.size();
            if (!exists && files.size() >= kMaxSongFiles)
                return fail("invalid", QString("Die Bibliothek ist voll (höchstens %1 Lieder)").arg(kMaxSongFiles));
            if (total > kMaxSongTotal)
                return fail("invalid", "Die Bibliothek ist voll (Speicherplatz)");
            if (!dir.mkpath("."))
                return fail("failed", "Bibliotheksordner konnte nicht angelegt werden");
            QSaveFile f(path);
            if (!f.open(QIODevice::WriteOnly) || f.write(bytes) != bytes.size() || !f.commit())
                return fail("failed", "Lied konnte nicht gespeichert werden");
            return entry(QFileInfo(path));
        }
        if (method == "library.songs.rename")
        {
            QFileInfo fi;
            if (!pick(fi))
                return fail("notfound", "Lied nicht in der Bibliothek");
            const QString file = songFileFor(params.value("name").toString().left(200));
            if (file.isEmpty())
                return fail("invalid", "\"name\" fehlt oder enthält keine gültigen Zeichen");
            if (file == fi.fileName())
                return entry(fi);
            if (QFileInfo::exists(dir.absoluteFilePath(file)))
                return fail("exists", "Ein Lied mit diesem Namen liegt schon in der Bibliothek");
            if (!QFile::rename(fi.absoluteFilePath(), dir.absoluteFilePath(file)))
                return fail("failed", "Umbenennen nicht möglich");
            return entry(QFileInfo(dir.absoluteFilePath(file)));
        }
        if (method == "library.songs.delete")
        {
            QFileInfo fi;
            if (!pick(fi))
                return fail("notfound", "Lied nicht in der Bibliothek");
            if (!QFile::remove(fi.absoluteFilePath()))
                return fail("failed", "Löschen nicht möglich");
            return QJsonObject{ { "deleted", true } };
        }
        return fail("unknown", "Unbekannte Methode: " + method);
    }

    // ---------------------------------------------------------------- Gerätetypen
    QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
    if (method == "library.definition.project" || method == "library.definition.install")
    {
        // Gerätetypen, die nur in einer Projektdatei stecken (<LightDeckFixtureDefs>, z. B. von „⬇ Als .qxw herunterladen“):
        // aus "xml" (hochgeladene Datei) oder der Datei des laufenden Projekts
        QByteArray xml = params.value("xml").toString().toUtf8();
        if (xml.isEmpty())
        {
            const QString path = currentProjectPath();
            QFile f(path);
            if (!path.isEmpty() && QFileInfo(path).size() <= 64 * 1024 * 1024 && f.open(QIODevice::ReadOnly))
                xml = f.readAll();
        }
        if (xml.size() > 64 * 1024 * 1024)
            return fail("invalid", "Die Projektdatei ist zu groß");
        QJsonArray installed;
        QSet<QString> only;
        for (const QJsonValue &v : params.value("keys").toArray())
            if (only.size() < 1000)
                only.insert(v.toString().left(400));
        const bool install = method == "library.definition.install";
        if (install && only.isEmpty())
            return fail("invalid", "\"keys\" fehlt (Liste „Hersteller\\nModell“)");
        const QHash<QString, QString> embedded = embeddedFixtureDefs(xml, install ? &installed : nullptr, install ? &only : nullptr);
        if (install)
            return QJsonObject{ { "installed", installed } };
        QJsonArray defs;
        for (auto it = embedded.constBegin(); it != embedded.constEnd(); ++it)
        {
            const QString manu = it.key().section('\n', 0, 0), model = it.key().section('\n', 1);
            const QLCFixtureDef *d = cache->fixtureDef(manu, model);
            int used = 0;
            for (const Fixture *fx : m_doc->fixtures())
                if (fx->fixtureDef() && fx->fixtureDef()->manufacturer() == manu && fx->fixtureDef()->model() == model)
                    used++;
            defs.append(QJsonObject{ { "manufacturer", manu }, { "model", model }, { "key", it.key() }, { "inLibrary", d != nullptr },
                                     { "user", d != nullptr && d->isUser() }, { "used", used } });
        }
        return QJsonObject{ { "definitions", defs } };
    }
    if (method == "library.definition.usage")
    {
        // in welchen gespeicherten Projekten Lampen dieses Typs vorkommen (Warnung vor dem Löschen)
        const QString manu = params.value("manufacturer").toString(), model = params.value("model").toString();
        if (manu.isEmpty() || model.isEmpty() || manu.size() > 200 || model.size() > 200)
            return fail("invalid", "\"manufacturer\" und \"model\" fehlen");
        const QByteArray m1 = ("<Manufacturer>" + xmlText(manu) + "</Manufacturer>").toUtf8(), m2 = ("<Model>" + xmlText(model) + "</Model>").toUtf8();
        QJsonArray projects;
        int scanned = 0;
        qint64 bytes = 0;
        for (const QFileInfo &fi : QDir(projectsDir()).entryInfoList(QStringList{ "*.qxw" }, QDir::Files, QDir::Name))
        {
            if (++scanned > 500 || fi.size() > 64 * 1024 * 1024 || (bytes += fi.size()) > 256 * 1024 * 1024)
                continue;
            QFile f(fi.absoluteFilePath());
            if (!f.open(QIODevice::ReadOnly))
                continue;
            const QByteArray data = f.readAll();
            // <Model> folgt in einer Lampe direkt auf <Manufacturer> (so schreibt es QLC+) – nur das kurze Stück danach ansehen
            for (int i = data.indexOf(m1); i >= 0; i = data.indexOf(m1, i + m1.size()))
                if (data.mid(i + m1.size(), m2.size() + 64).contains(m2))
                {
                    projects.append(fi.completeBaseName());
                    break;
                }
        }
        int current = 0;
        for (const Fixture *fx : m_doc->fixtures())
            if (fx->fixtureDef() && fx->fixtureDef()->manufacturer() == manu && fx->fixtureDef()->model() == model)
                current++;
        return QJsonObject{ { "current", current }, { "projects", projects } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
