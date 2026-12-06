/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcprojectdata.cpp – eigener Abschnitt <LightDeck> im Projekt (.qxw)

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

#include <QXmlStreamReader>
#include <QXmlStreamWriter>
#include <QJsonDocument>
#include <QDebug>

#include "ldcprojectdata.h"
#include "doc.h"

#define LDC_OBJECT_NAME "LightDeckProjectData"

LdcProjectData *LdcProjectData::forDoc(Doc *doc)
{
    if (doc == nullptr)
        return nullptr;
    LdcProjectData *pd = doc->findChild<LdcProjectData *>(LDC_OBJECT_NAME, Qt::FindDirectChildrenOnly);
    if (pd == nullptr)
        pd = new LdcProjectData(doc);
    return pd;
}

LdcProjectData::LdcProjectData(Doc *doc)
    : QObject(doc)
    , m_doc(doc)
{
    setObjectName(LDC_OBJECT_NAME);
    connect(doc, SIGNAL(cleared()), this, SLOT(clear())); // SIGNAL(): Engine-DLL unter Windows (siehe LdcApi)
}

void LdcProjectData::setValue(const QString &key, const QJsonValue &value)
{
    if (m_data.value(key) == value)
        return;
    if (value.isNull() || value.isUndefined())
        m_data.remove(key);
    else
        m_data.insert(key, value);
    m_doc->setModified();
    emit changed(key);
}

void LdcProjectData::clear()
{
    if (m_data.isEmpty())
        return;
    m_data = QJsonObject();
    emit changed(QString());
}

bool LdcProjectData::loadXML(QXmlStreamReader &doc)
{
    const int version = doc.attributes().value("Version").toInt();
    const QString text = doc.readElementText();
    if (version > FormatVersion)
        qWarning() << "LightDeck-Abschnitt hat eine neuere Version" << version << "– wird so weit möglich gelesen";

    QJsonParseError err;
    const QJsonDocument json = QJsonDocument::fromJson(text.toUtf8(), &err);
    if (!json.isObject())
    {
        qWarning() << "LightDeck-Abschnitt ist kein JSON-Objekt:" << err.errorString();
        return false;
    }
    m_data = json.object();
    emit changed(QString());
    return true;
}

void LdcProjectData::saveXML(QXmlStreamWriter *doc) const
{
    if (doc == nullptr || m_data.isEmpty())
        return;
    doc->writeStartElement(xmlTag());
    doc->writeAttribute("Version", QString::number(FormatVersion));
    doc->writeCharacters(QString::fromUtf8(QJsonDocument(m_data).toJson(QJsonDocument::Compact)));
    doc->writeEndElement();
}
