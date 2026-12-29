/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_autosave.cpp – Autospeichern „bei jeder Änderung“ und Projekt-Versionen mit Kennzeichen „Autosave“ / „von Hand“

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

// Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Abschnitt 5 und Stufe R2.
// - Modus "change" (Standard): einige Sekunden (LDC_AUTOSAVE_QUIET_MS, 5 s) nach der letzten Änderung speichern, bei
//   Dauer-Änderungen spätestens nach LDC_AUTOSAVE_MAX_MS (30 s). Nur benannte Projekte im Projektordner.
// - Versionen: vor jedem Speichern wird der bisherige Stand der Projektdatei nach .versions/<Name>/ kopiert. Der Dateiname
//   trägt die Art, wie dieser Stand entstanden ist: "<Zeit>.qxw" = von Hand, "<Zeit>-auto.qxw" = Autosave. Die Art des
//   aktuellen Stands steht in .versions/<Name>/.kind. Es bleiben die letzten 20 Autosave- und die letzten 20 Versionen von Hand.

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QSettings>
#include <QJsonArray>
#include <QJsonObject>
#include <QTimeZone>

#include "ldcapi.h"
#include "doc.h"

namespace
{
const int maxManualVersions = 20;   // wie bisher LDC_MAX_VERSIONS
const int maxAutoVersions = 20;
int envMs(const char *name, int def)
{
    return qEnvironmentVariableIsSet(name) ? qMax(50, qEnvironmentVariableIntValue(name)) : def;
}
}

void LdcApi::initChangeAutosave()
{
    QSettings s;
    // ohne gespeicherten Modus: wer das Autospeichern bisher ausgeschaltet hatte, behält „aus“, sonst „bei jeder Änderung“
    m_autosaveMode = s.value("LightDeckConsole/autosaveMode",
                             s.contains("LightDeckConsole/autosaveMinutes") && m_autosaveMinutes <= 0 ? "off" : "change").toString();
    if (m_autosaveMode != "off" && m_autosaveMode != "change" && m_autosaveMode != "minutes")
        m_autosaveMode = QStringLiteral("change");
    if (m_autosaveMinutes <= 0)
        m_autosaveMinutes = 5;   // Minuten für den Modus "minutes"
    m_autosaveQuiet.setSingleShot(true);
    m_autosaveQuiet.setInterval(envMs("LDC_AUTOSAVE_QUIET_MS", 5000));
    m_autosaveMax.setSingleShot(true);
    m_autosaveMax.setInterval(envMs("LDC_AUTOSAVE_MAX_MS", 30000));
    auto fire = [this]()
    {
        m_autosaveQuiet.stop();
        m_autosaveMax.stop();
        if (m_autosaveMode == "change" && m_doc->isModified())
            autosaveNow();
    };
    connect(&m_autosaveQuiet, &QTimer::timeout, this, fire);
    connect(&m_autosaveMax, &QTimer::timeout, this, fire);
}

void LdcApi::autosaveChanged()
{
    if (m_autosaveMode != "change")
        return;
    m_autosaveQuiet.start();          // jede Änderung schiebt das Speichern hinaus …
    if (!m_autosaveMax.isActive())
        m_autosaveMax.start();        // … aber nicht länger als bis zum Höchstabstand
}

bool LdcApi::autosaveNow()
{
    Client internal;
    internal.role = Admin;
    internal.user = QStringLiteral("Autospeichern");
    QString errCode, errMsg;
    dispatchProject(internal, "project.save", QJsonObject{ { "autosave", true } }, errCode, errMsg);
    if (!errCode.isEmpty())
        return false;   // z. B. ohne Namen: die App fragt einmal nach einem Namen
    m_lastAutosave = QDateTime::currentDateTime();
    m_log.add(internal.user, QString(), QString(), QStringLiteral("project.autosave"), QString());
    broadcast("project", "project.state", projectInfo());
    return true;
}

QString LdcApi::keepProjectVersion(const QString &projectsPath, const QString &name, const QString &path, const QString &newKind)
{
    QDir vdir(QDir(projectsPath).absoluteFilePath(".versions/" + name));
    vdir.mkpath(".");
    // Art des bisherigen Stands (was ihn gespeichert hat); ältere Projekte ohne Angabe gelten als „von Hand“
    QFile kf(vdir.absoluteFilePath(".kind"));
    const bool prevAuto = kf.open(QIODevice::ReadOnly) && kf.readAll().trimmed() == "auto";
    kf.close();
    // LightDeck Console: gibt es die Zeit schon (zweimal in derselben Sekunde gespeichert), eine Sekunde später – sonst ginge der
    // Stand verloren (QFile::copy überschreibt nicht)
    QDateTime when = QFileInfo(path).lastModified().toUTC();
    QString version;
    for (int i = 0; i < 120; i++, when = when.addSecs(1))
    {
        version = when.toString("yyyyMMdd-HHmmss") + (prevAuto ? "-auto" : "");
        if (!QFile::exists(vdir.absoluteFilePath(version + ".qxw")) && !QFile::exists(vdir.absoluteFilePath(when.toString("yyyyMMdd-HHmmss") + (prevAuto ? "" : "-auto") + ".qxw")))
            break;
    }
    if (!QFile::copy(path, vdir.absoluteFilePath(version + ".qxw")))
        version.clear();
    if (kf.open(QIODevice::WriteOnly | QIODevice::Truncate))
        kf.write(newKind.toUtf8());
    // Grenzen je Art (neueste behalten)
    int autos = 0, manuals = 0;
    for (const QFileInfo &fi : vdir.entryInfoList(QStringList{ "*.qxw" }, QDir::Files, QDir::Name | QDir::Reversed))
    {
        const bool isAuto = fi.completeBaseName().endsWith("-auto");
        if ((isAuto ? ++autos > maxAutoVersions : ++manuals > maxManualVersions))
            QFile::remove(fi.absoluteFilePath());
    }
    return version;
}

QJsonArray LdcApi::projectVersions(const QString &projectsPath, const QString &name)
{
    // neueste zuerst (der Name beginnt mit der Zeit in UTC)
    QJsonArray versions;
    const QDir vdir(QDir(projectsPath).absoluteFilePath(".versions/" + name));
    for (const QFileInfo &fi : vdir.entryInfoList(QStringList{ "*.qxw" }, QDir::Files, QDir::Name | QDir::Reversed))
    {
        const QString v = fi.completeBaseName();
        QDateTime when = QDateTime::fromString(v.left(15), "yyyyMMdd-HHmmss");
        when.setTimeZone(QTimeZone::utc());
        versions.append(QJsonObject{ { "version", v }, { "size", qint64(fi.size()) },
                                     { "kind", v.endsWith("-auto") ? "auto" : "manual" },
                                     { "time", when.isValid() ? QJsonValue(when.toString(Qt::ISODate)) : QJsonValue() } });
    }
    return versions;
}
