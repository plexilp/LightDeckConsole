/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_chgroups.cpp – Kanalgruppen (QLC+ „Channel Groups“): chgroup.list/create/update/delete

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

// Eine Kanalgruppe ist eine benannte Liste von (Lampe, Kanal) – z. B. „alle Pan“ oder „Zoom der Moving Heads“. QLC+ speichert sie im
// Projekt. LightDeck nutzt sie für Layout-Fader auf beliebige Kanäle (Oberfläche: engine.override.set mit den Kanälen der Gruppe).
// Ereignis chgroup.list (Thema "fixtures") bei jeder Änderung.

#include <QJsonArray>
#include <QJsonObject>
#include "ldcapi.h"
#include "doc.h"
#include "fixture.h"
#include "channelsgroup.h"

QJsonArray LdcApi::chgroupList() const
{
    QJsonArray out;
    for (const ChannelsGroup *g : m_doc->channelsGroups())
    {
        QJsonArray chs;
        for (const SceneValue &v : g->getChannels())
            chs.append(QJsonObject{ { "fixture", qint64(v.fxi) }, { "channel", qint64(v.channel) } });
        out.append(QJsonObject{ { "id", qint64(g->id()) }, { "name", g->name() }, { "channels", chs } });
    }
    return out;
}

QJsonValue LdcApi::dispatchChgroups(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    if (method == "chgroup.list")
        return chgroupList();

    ChannelsGroup *g = nullptr;
    if (method != "chgroup.create")
    {
        g = m_doc->channelsGroup(quint32(params.value("id").toInteger(-1)));
        if (g == nullptr)
            return fail("notfound", "Kanalgruppe nicht gefunden");
    }
    if (method == "chgroup.delete")
    {
        m_doc->deleteChannelsGroup(g->id());
        m_doc->setModified();
        broadcast("fixtures", "chgroup.list", chgroupList());
        return QJsonObject{ { "deleted", true } };
    }
    if (method != "chgroup.create" && method != "chgroup.update")
        return fail("notfound", "Methode unbekannt");

    // Kanäle prüfen: Lampe muss es geben, Kanal im Bereich der Lampe
    QList<QPair<quint32, quint32>> chans;
    const bool setChans = params.contains("channels");
    if (setChans)
    {
        for (const QJsonValue &cv : params.value("channels").toArray())
        {
            const QJsonObject c = cv.toObject();
            const quint32 fx = quint32(c.value("fixture").toInteger(-1)), ch = quint32(c.value("channel").toInteger(-1));
            const Fixture *f = m_doc->fixture(fx);
            if (f == nullptr || ch >= f->channels())
                return fail("invalid", "Unbekannte Lampe oder Kanal in \"channels\"");
            chans.append({ fx, ch });
        }
        if (chans.isEmpty() || chans.size() > 2048)
            return fail("invalid", "\"channels\": 1–2048 Kanäle angeben");
    }
    const QString name = params.value("name").toString().simplified().left(60);
    if (method == "chgroup.create")
    {
        if (name.isEmpty() || !setChans)
            return fail("invalid", "\"name\" und \"channels\" angeben");
        g = new ChannelsGroup(m_doc);
        if (!m_doc->addChannelsGroup(g))
        {
            delete g;
            return fail("failed", "Kanalgruppe konnte nicht angelegt werden");
        }
    }
    if (!name.isEmpty())
        g->setName(name);
    if (setChans)
    {
        g->resetChannels();
        for (const auto &c : chans)
            g->addChannel(c.first, c.second);
    }
    m_doc->setModified();
    const QJsonArray all = chgroupList();
    broadcast("fixtures", "chgroup.list", all);
    for (const QJsonValue &v : all)
        if (v.toObject().value("id").toInteger() == qint64(g->id()))
            return v;
    return QJsonValue();
}
