/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_sessions.cpp – verbundene Geräte (system.clients) und angemeldete Sitzungen (auth.sessions.list/revoke)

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

// Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Stufe R2 (Einstellungen › Verbindung & Geräte, › Zugang).
// Nie Tokens oder Passwörter ausgeben: Sitzungen tragen nur eine Kennung (Anfang des Token-Hashes).
// IP-Adressen sieht nur der Admin.

#include <QJsonArray>
#include <QJsonObject>
#include <QDateTime>

#include "ldcapi.h"
#include "qhttpserver/qhttpconnection.h"

QJsonValue LdcApi::dispatchSessions(Client &client, const QString &method, const QJsonObject &params,
                                    QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };

    if (method == "system.clients")
    {
        // verbundene Geräte (WebSocket-Verbindungen der App): Rolle, Konto bzw. PIN, verbunden seit
        const bool admin = client.role >= Admin;
        const QString mine = LdcAuth::sessionId(client.token);
        QJsonArray list;
        for (auto it = m_clients.constBegin(); it != m_clients.constEnd(); ++it)
        {
            const Client &c = it.value();
            QJsonObject o{ { "role", roleName(c.role) }, { "user", c.user },
                           { "since", c.since.toString(Qt::ISODate) },
                           { "self", &c == &client } };
            if (admin)
                o.insert("ip", c.remoteAddr);
            if (!mine.isEmpty() && LdcAuth::sessionId(c.token) == mine)
                o.insert("sameSession", true);
            list.append(o);
        }
        return QJsonObject{ { "clients", list }, { "count", list.size() } };
    }
    if (m_auth == nullptr)
        return fail("unavailable", "Anmeldung läuft über die QLC+-Anmeldung (-wa)");
    if (method == "auth.sessions.list")
    {
        // angemeldete Sitzungen mit der Zahl gerade verbundener Geräte je Sitzung
        QHash<QString, int> online;
        for (auto it = m_clients.constBegin(); it != m_clients.constEnd(); ++it)
            if (!it.value().token.isEmpty())
                online[LdcAuth::sessionId(it.value().token)]++;
        const QString mine = LdcAuth::sessionId(client.token);
        QJsonArray out;
        for (const QJsonValue &v : m_auth->sessionList())
        {
            QJsonObject o = v.toObject();
            const QString id = o.value("id").toString();
            o.insert("connected", online.value(id));
            o.insert("current", id == mine);
            out.append(o);
        }
        return QJsonObject{ { "sessions", out } };
    }
    if (method == "auth.sessions.revoke")
    {
        const QString id = params.value("session").toString();
        if (id.isEmpty())
            return fail("invalid", "\"session\" fehlt");
        if (id == LdcAuth::sessionId(client.token))
            return fail("invalid", "Die eigene Sitzung bitte über „Abmelden“ beenden");
        if (!m_auth->revokeSession(id))
            return fail("notfound", "Sitzung nicht gefunden");
        // verbundene Geräte dieser Sitzung sofort abmelden (wie auth.logout)
        const Role open = m_auth->guestEnabled() ? Role(m_auth->guestRole()) : Nobody;
        int dropped = 0;
        for (auto it = m_clients.begin(); it != m_clients.end(); ++it)
        {
            if (it.value().token.isEmpty() || LdcAuth::sessionId(it.value().token) != id)
                continue;
            it.value().token.clear();
            it.value().user.clear();
            it.value().role = open;
            if (open == Nobody)
                it.value().topics.clear();
            send(it.key(), QJsonObject{ { "event", "hello" },
                                        { "data", QJsonObject{ { "api", apiVersion() }, { "role", roleName(open) },
                                                               { "user", QString() }, { "login", true }, { "started", m_startedMs } } } });
            dropped++;
        }
        return QJsonObject{ { "revoked", true }, { "disconnected", dropped } };
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
