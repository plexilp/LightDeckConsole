/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomestore.cpp – Einstellungen und Schlüssel der Smart-Home-Systeme (nur auf dem Server, Datei-Rechte 600)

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

#include <QJsonDocument>
#include <QFileInfo>
#include <QSaveFile>
#include <QDebug>
#include <QFile>
#include <QDir>

#include "smarthomestore.h"

#ifdef Q_OS_UNIX
#include <sys/stat.h>
#endif

SmartHomeStore::SmartHomeStore()
{
    m_path = qEnvironmentVariable("LDC_SMARTHOME_FILE");
    if (m_path.isEmpty())
    {
#if defined(Q_OS_WIN)
        const QString dir = QDir::homePath() + QStringLiteral("/QLC+");
#elif defined(Q_OS_MACOS)
        const QString dir = QDir::homePath() + QStringLiteral("/Library/Application Support/QLC+");
#else
        const QString dir = QDir::homePath() + QStringLiteral("/.qlcplus");
#endif
        m_path = dir + QStringLiteral("/lightdeck-smarthome.json");
    }
    load();
}

void SmartHomeStore::load()
{
    QFile f(m_path);
    if (!f.open(QIODevice::ReadOnly))
        return;
    m_data = QJsonDocument::fromJson(f.read(256 * 1024)).object();
    // ältere/fremd angelegte Datei: Rechte nachziehen
    if (f.permissions() & (QFileDevice::ReadGroup | QFileDevice::ReadOther | QFileDevice::WriteGroup | QFileDevice::WriteOther))
        QFile::setPermissions(m_path, QFileDevice::ReadOwner | QFileDevice::WriteOwner);
}

QJsonObject SmartHomeStore::section(const QString &key) const
{
    return m_data.value(key).toObject();
}

bool SmartHomeStore::setSection(const QString &key, const QJsonObject &value)
{
    if (value.isEmpty())
        m_data.remove(key);
    else
        m_data.insert(key, value);
    return save();
}

bool SmartHomeStore::save()
{
    const QString dir = QFileInfo(m_path).absolutePath();
    if (!QDir(dir).exists())
    {
        // neu angelegter Ordner: nur für den Besitzer (ein vorhandener Benutzerordner bleibt, wie er ist)
        QDir().mkpath(dir);
        QFile::setPermissions(dir, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    }
#ifdef Q_OS_UNIX
    // auch die Zwischendatei von QSaveFile von Anfang an nur für den Besitzer
    const mode_t oldMask = ::umask(077);
#endif
    QSaveFile f(m_path);
    bool ok = f.open(QIODevice::WriteOnly);
    if (ok)
    {
        // Rechte setzen, bevor etwas Geheimes in der Datei steht
        f.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner);
        f.write(QJsonDocument(m_data).toJson(QJsonDocument::Indented));
        ok = f.commit();
    }
#ifdef Q_OS_UNIX
    ::umask(oldMask);
#endif
    if (!ok)
        qWarning() << "[Smart Home] cannot write" << m_path;
    return ok;
}
