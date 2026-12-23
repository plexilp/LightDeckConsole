/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomestore.h – Einstellungen und Schlüssel der Smart-Home-Systeme (nur auf dem Server, Datei-Rechte 600)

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

#ifndef SMARTHOMESTORE_H
#define SMARTHOMESTORE_H

#include <QJsonObject>
#include <QString>

/**
 * Eine JSON-Datei im Benutzerordner von LightDeck (~/.qlcplus/lightdeck-smarthome.json, Windows: %USERPROFILE%\QLC+\…),
 * Rechte nur für den Besitzer (600). Sie gehört nicht zum Projekt und kommt nicht in Export oder Sicherung.
 * Für Tests: LDC_SMARTHOME_FILE.
 */
class SmartHomeStore
{
public:
    SmartHomeStore();

    QString path() const { return m_path; }
    QJsonObject section(const QString &key) const;
    /** Abschnitt ersetzen und sofort speichern; leer = Abschnitt entfernen */
    bool setSection(const QString &key, const QJsonObject &value);

private:
    void load();
    bool save();

private:
    QString m_path;
    QJsonObject m_data;
};

#endif // SMARTHOMESTORE_H
