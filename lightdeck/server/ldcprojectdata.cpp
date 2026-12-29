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
#include <QJsonArray>
#include <QRegularExpression>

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

void LdcProjectData::setValues(const QJsonObject &values)
{
    for (auto it = values.constBegin(); it != values.constEnd(); ++it)
    {
        if (it.value().isNull() || it.value().isUndefined())
            m_data.remove(it.key());
        else
            m_data.insert(it.key(), it.value());
    }
    m_doc->setModified();
    emit changed(QString());
}

const QStringList &LdcProjectData::knownKeys()
{
    // bei neuen Schlüsseln in der Weboberfläche/im Server hier ergänzen (sonst übernimmt die Begleitdatei sie nicht)
    static const QStringList keys = { "aiCreated", "allOffFadeMs", "audioTriggers", "chgroupModes", "colorMix", "emergency", "fnNotes",
                                      "gradients", "grandMaster", "inputs", "layoutLive", "layouts", "operatorMode", "piLayout", "presentation", "presentMap", "presentSlides",
                                      "pool", "pultLayouts", "qlcExport", "schedules", "servicePlans", "showGrid", "showMarkers", "showStepAuto",
                                      "simulator", "smarthome", "songMoods", "songs" };
    return keys;
}

bool LdcProjectData::isSecretKey(const QString &name)
{
    static const QRegularExpression rx(
        "^(user|username|key|.*key|psk|hash|salt|pin.*|auth.*|.*(password|passwd|secret|token|credential|cookie).*)$",
        QRegularExpression::CaseInsensitiveOption);
    return rx.match(name).hasMatch();
}

QJsonValue LdcProjectData::scrubSecrets(const QJsonValue &v, int depth)
{
    if (depth > 64)
        return QJsonValue();
    if (v.isObject())
    {
        QJsonObject o;
        const QJsonObject in = v.toObject();
        for (auto it = in.constBegin(); it != in.constEnd(); ++it)
            if (!isSecretKey(it.key()) && !it.key().startsWith("__"))
                o.insert(it.key(), scrubSecrets(it.value(), depth + 1));
        return o;
    }
    if (v.isArray())
    {
        QJsonArray a;
        for (const QJsonValue &x : v.toArray())
            a.append(scrubSecrets(x, depth + 1));
        return a;
    }
    return v;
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
