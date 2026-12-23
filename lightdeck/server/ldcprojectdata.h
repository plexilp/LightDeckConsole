/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcprojectdata.h – eigener Abschnitt <LightDeck> im Projekt (.qxw)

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

#ifndef LDCPROJECTDATA_H
#define LDCPROJECTDATA_H

#include <QObject>
#include <QJsonObject>
#include <QJsonValue>
#include <QStringList>

class Doc;
class QXmlStreamReader;
class QXmlStreamWriter;

/**
 * Daten von LightDeck Console, die nicht in die QLC+-Strukturen passen (Konzept 4.1): Layouts der Weboberfläche,
 * Raum-Zusätze, Zielpunkte usw. Sie stehen im Projekt als eigener, versionierter Abschnitt unter <Workspace>:
 *
 *   <LightDeck Version="1">{ "room": {…}, "layouts": […] }</LightDeck>
 *
 * Inhalt ist ein JSON-Objekt mit frei wählbaren Schlüsseln. Das Original-QLC+ überspringt den Abschnitt beim Laden
 * und schreibt ihn beim Speichern nicht zurück.
 *
 * Es gibt genau ein Objekt je Doc (Kind-Objekt, siehe forDoc). Beim Leeren des Doc wird es mit geleert.
 */
class LdcProjectData : public QObject
{
    Q_OBJECT

public:
    static constexpr int FormatVersion = 1;

    /** Das Objekt zum Doc (wird beim ersten Aufruf angelegt) */
    static LdcProjectData *forDoc(Doc *doc);

    QJsonObject data() const { return m_data; }
    QJsonValue value(const QString &key) const { return m_data.value(key); }
    /** Wert setzen (Null/undefined löscht den Schlüssel) und das Projekt als geändert markieren */
    void setValue(const QString &key, const QJsonValue &value);
    /** Wert setzen, ohne das Projekt als geändert zu markieren (Kennung/Zeitpunkt direkt vor dem Speichern) */
    void setValueQuiet(const QString &key, const QJsonValue &value) { m_data.insert(key, value); }
    /** mehrere Werte auf einmal setzen (Null löscht), ein einziges changed("") – z. B. Wiederherstellen aus der Begleitdatei */
    void setValues(const QJsonObject &values);

    /** Schlüssel, die LightDeck im Abschnitt kennt (Layouts, Lieder …) – nur diese übernimmt die Begleitdatei */
    static const QStringList &knownKeys();
    /** Name eines Feldes, das ein Geheimnis sein kann (Passwort, Schlüssel, Token, PIN …) – gemeinsame Liste für alle Antworten */
    static bool isSecretKey(const QString &name);
    /** Felder mit Geheimnis-Namen (und „__…“) rekursiv entfernen */
    static QJsonValue scrubSecrets(const QJsonValue &v, int depth = 0);
public slots:
    void clear();
public:

    /** Element <LightDeck> lesen (Reader steht auf dem Start-Element) */
    bool loadXML(QXmlStreamReader &doc);
    /** Element <LightDeck> schreiben (nur wenn Daten vorhanden) */
    void saveXML(QXmlStreamWriter *doc) const;

    static QString xmlTag() { return QStringLiteral("LightDeck"); }

signals:
    void changed(const QString &key);

private:
    explicit LdcProjectData(Doc *doc);
    Doc *m_doc;
    QJsonObject m_data;
};

#endif // LDCPROJECTDATA_H
