/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldchistory.h – Änderungs-Verlauf je Projekt: wer hat wann was geändert (history.list)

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

#ifndef LDCHISTORY_H
#define LDCHISTORY_H

#include <QJsonArray>
#include <QJsonObject>
#include <QList>
#include <QString>

/**
 * Einträge als Bereich + Aktion + Name + Anzahl (der Text entsteht erst in der Oberfläche, in der Sprache des Geräts), dazu
 * Projekt, Konto, Rolle und Gerät. Nie Parameter oder Geheimnisse. Dieselbe Aktion derselben Person am selben Eintrag innerhalb
 * einer Minute wird zusammengefasst (Regler ziehen). Datei ~/.qlcplus/lightdeck-history.jsonl (LDC_HISTORY_FILE): eine Zeile je
 * Eintrag bzw. Aktualisierung (gleiche id ersetzt), höchstens LDC_HISTORY_MAX (3000) Einträge und LDC_HISTORY_DAYS (180) Tage;
 * wächst die Datei darüber, wird sie neu geschrieben.
 */
class LdcHistory
{
public:
    struct Entry
    {
        quint64 id = 0;
        qint64 ms = 0, firstMs = 0;
        QString project, user, role, device, area, act, name, to;
        int n = 0;           ///< Anzahl (z. B. 3 Lampen dupliziert), 0 = ohne
        int count = 1;       ///< so oft zusammengefasst
        QJsonObject json() const;
        static Entry fromJson(const QJsonObject &o);
    };

    LdcHistory();
    void add(Entry e);
    /** Einträge ohne Projekt (neues, noch nicht gespeichertes Projekt) am Ende dem Projekt name zuordnen */
    void adopt(const QString &name);

    struct Filter
    {
        QString project;     ///< "*" = alle Projekte
        QString area, device, user, query;
        qint64 sinceMs = 0;
        int limit = 200;
    };
    /** neueste zuerst; dazu die vorkommenden Geräte, Konten und Bereiche (für die Filter) */
    QJsonObject list(const Filter &f) const;
    int size() const { return m_entries.size(); }
    int maxEntries() const { return m_max; }

private:
    void load();
    void write(const Entry &e);
    void prune();
    void rewrite();

    QList<Entry> m_entries;
    QString m_file;
    quint64 m_seq = 0;
    int m_max = 3000;
    qint64 m_maxAgeMs = 0;
    int m_fileLines = 0;
};

#endif
