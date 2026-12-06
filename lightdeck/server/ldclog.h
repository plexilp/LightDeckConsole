/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldclog.h – Protokoll: wer hat wann was geändert, Anmeldungen, Fehler (für Admins)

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

#ifndef LDCLOG_H
#define LDCLOG_H

#include <QDateTime>
#include <QJsonArray>
#include <QJsonObject>
#include <QList>
#include <QString>

/**
 * Ringpuffer der letzten Einträge, dazu eine Datei (JSON-Zeilen) in ~/.qlcplus/lightdeck-log.jsonl,
 * damit das Protokoll einen Neustart übersteht (ab 512 KB wird sie zu .1 umbenannt). Anderer Ort: LDC_LOG_FILE.
 * Gleiche Aktionen derselben Person kurz hintereinander (Regler ziehen) werden zu einem Eintrag zusammengefasst.
 */
class LdcLog
{
public:
    LdcLog();

    void add(const QString &user, const QString &role, const QString &ip, const QString &action,
             const QString &detail, const QString &error = QString());
    /** neueste zuerst */
    QJsonArray entries(int limit = 200) const;

private:
    struct Entry
    {
        QDateTime time, first;
        QString user, role, ip, action, detail, error;
        int count = 1;
        QJsonObject json() const;
    };
    void append(const Entry &e);
    void load();

    QList<Entry> m_entries;
    QString m_file;
    static const int maxEntries = 500;
};

#endif
