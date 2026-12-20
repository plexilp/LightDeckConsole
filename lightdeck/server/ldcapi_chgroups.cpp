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
//
// Feste Begleitwerte: je Kanal "mode": "follow" (folgt dem Fader, Standard) oder "fixed" mit "value" 0–255 (fester Wert, sobald
// der Fader über 0 steht – z. B. Warmweiß 255 zum Dimmer). QLC+ kennt das nicht; LightDeck speichert nur die festen Kanäle im
// Projekt (project.extra "chgroupModes" = { "<Gruppen-ID>": { "<Lampe>:<Kanal>": Wert } }) und liefert sie in chgroup.list mit.

#include <QJsonArray>
#include <QJsonObject>
#include "ldcapi.h"
#include "doc.h"
#include "fixture.h"
#include "channelsgroup.h"
#include "ldcprojectdata.h"

static const QString kChgroupModes = QStringLiteral("chgroupModes");

QJsonArray LdcApi::chgroupList() const
{
    QJsonArray out;
    const QJsonObject modes = LdcProjectData::forDoc(m_doc)->value(kChgroupModes).toObject();
    for (const ChannelsGroup *g : m_doc->channelsGroups())
    {
        QJsonArray chs;
        const QJsonObject fixed = modes.value(QString::number(g->id())).toObject();
        for (const SceneValue &v : g->getChannels())
        {
            QJsonObject c{ { "fixture", qint64(v.fxi) }, { "channel", qint64(v.channel) }, { "mode", "follow" } };
            const QJsonValue fv = fixed.value(QString("%1:%2").arg(v.fxi).arg(v.channel));
            if (fv.isDouble())
            {
                c.insert("mode", "fixed");
                c.insert("value", qBound(0, fv.toInt(), 255));
            }
            chs.append(c);
        }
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
        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        QJsonObject modes = pd->value(kChgroupModes).toObject();
        if (modes.contains(QString::number(g->id())))
        {
            modes.remove(QString::number(g->id()));
            pd->setValue(kChgroupModes, modes.isEmpty() ? QJsonValue() : QJsonValue(modes));
        }
        m_doc->deleteChannelsGroup(g->id());
        m_doc->setModified();
        broadcast("fixtures", "chgroup.list", chgroupList());
        return QJsonObject{ { "deleted", true } };
    }
    if (method != "chgroup.create" && method != "chgroup.update")
        return fail("notfound", "Methode unbekannt");

    // Kanäle prüfen: Lampe muss es geben, Kanal im Bereich der Lampe
    QList<QPair<quint32, quint32>> chans;
    QJsonObject fixed;   // "<Lampe>:<Kanal>" -> fester Wert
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
            const QString mode = c.value("mode").toString("follow");
            if (mode == "fixed")
            {
                const int val = c.value("value").toInt(-1);
                if (!c.value("value").isDouble() || val < 0 || val > 255)
                    return fail("invalid", "\"value\" 0–255 für feste Kanäle angeben");
                fixed.insert(QString("%1:%2").arg(fx).arg(ch), val);
            }
            else if (mode != "follow")
                return fail("invalid", "\"mode\": \"follow\" oder \"fixed\"");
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
        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        QJsonObject modes = pd->value(kChgroupModes).toObject();
        if (fixed.isEmpty())
            modes.remove(QString::number(g->id()));
        else
            modes.insert(QString::number(g->id()), fixed);
        pd->setValue(kChgroupModes, modes.isEmpty() ? QJsonValue() : QJsonValue(modes));
    }
    m_doc->setModified();
    const QJsonArray all = chgroupList();
    broadcast("fixtures", "chgroup.list", all);
    for (const QJsonValue &v : all)
        if (v.toObject().value("id").toInteger() == qint64(g->id()))
            return v;
    return QJsonValue();
}
