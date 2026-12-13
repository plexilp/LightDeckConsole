/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_layouts.cpp – neue Szenen automatisch in Layouts legen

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

// Layouts stehen im Projekt (project.extra "layouts", Format der Weboberfläche). Ein Layout mit "autoScenes": "<Seiten-ID>"
// bekommt jede neu angelegte Szene (scene.create, function.duplicate) als Kachel auf diese Seite (fehlt sie: erste Seite) –
// auf dem Server, damit es auch gilt, wenn die Szene auf einem anderen Gerät oder per Sprache angelegt wird.
// Zusätzlich kann scene.create mit "addTo": { "layout", "page" } genau eine Seite nennen (z. B. „Stimmung speichern“).

#include <QDateTime>
#include <QJsonArray>
#include <QJsonObject>
#include "ldcapi.h"
#include "ldcprojectdata.h"

void LdcApi::addSceneToLayouts(quint32 id, const QJsonObject &addTo)
{
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonArray layouts = pd->value("layouts").toArray();
    if (layouts.isEmpty())
        return;
    const QString fn = QStringLiteral("fn%1").arg(id);
    static quint32 seq = 0;
    bool changed = false;
    for (int li = 0; li < layouts.size(); li++)
    {
        QJsonObject l = layouts.at(li).toObject();
        QString pageId;
        if (addTo.value("layout").toString() == l.value("id").toString() && !addTo.value("layout").toString().isEmpty())
            pageId = addTo.value("page").toString();
        else if (l.value("autoScenes").isString())
            pageId = l.value("autoScenes").toString();
        else
            continue;
        QJsonArray pages = l.value("pages").toArray();
        if (pages.isEmpty())
            continue;
        // schon im Layout? Dann nicht doppelt
        bool present = false;
        for (const QJsonValue &pv : pages)
            for (const QJsonValue &iv : pv.toObject().value("items").toArray())
                if (iv.toObject().value("fn").toString() == fn)
                    present = true;
        if (present)
            continue;
        int pi = 0;
        for (int i = 0; i < pages.size(); i++)
            if (pages.at(i).toObject().value("id").toString() == pageId)
                pi = i;
        QJsonObject page = pages.at(pi).toObject();
        QJsonArray items = page.value("items").toArray();
        if (items.size() >= 500)
            continue;
        const QString itemId = QStringLiteral("it%1s%2").arg(QDateTime::currentMSecsSinceEpoch(), 0, 36).arg(++seq, 0, 36);
        items.append(QJsonObject{ { "id", itemId }, { "type", "fn" }, { "fn", fn }, { "label", "" }, { "color", "" }, { "size", "s" }, { "action", "default" } });
        page.insert("items", items);
        pages.replace(pi, page);
        l.insert("pages", pages);
        layouts.replace(li, l);
        changed = true;
    }
    if (changed)
        pd->setValue("layouts", layouts);
}
