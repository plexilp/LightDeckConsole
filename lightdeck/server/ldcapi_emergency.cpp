/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_emergency.cpp – Notfall-Looks: wenige Rettungs-Stimmungen, immer erreichbar (Knopf „🆘“, Taste, MIDI)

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

// Konzept: lightdeck/docs/KONZEPT-IDEEN-2.md, Abschnitt 6. Die Looks stehen im Projekt (project.extra "emergency"):
//   [{ "function": <QLC-ID>, "name": "Saallicht" }]   (höchstens 4, Reihenfolge = Nummer 1–4)
// emergency.go stoppt alles andere wie „Alles aus“ (Ausblendzeit "allOffFadeMs", sonst 1,5 s), gibt alles frei, hebt einen
// Blackout auf (ein Notfall-Look soll sichtbar sein) und startet dann den Look. Läuft im Server, also auch ohne offenen Browser.

#include <QJsonArray>
#include <QJsonObject>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "inputoutputmap.h"
#include "function.h"
#include "doc.h"

namespace
{
const int maxLooks = 4;
}

QJsonValue LdcApi::dispatchEmergency(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    const QJsonValue fadeValue = pd->value("allOffFadeMs");
    const int fade = fadeValue.isDouble() ? qBound(0, fadeValue.toInt(), 60000) : 1500;

    auto listJson = [&]() {
        QJsonArray looks;
        int index = 0;
        for (const QJsonValue &v : pd->value("emergency").toArray())
        {
            const QJsonObject o = v.toObject();
            const Function *f = m_doc->function(quint32(o.value("function").toInteger(-1)));
            QJsonObject look{ { "index", ++index }, { "function", o.value("function").toInteger(-1) },
                              { "name", o.value("name").toString() }, { "valid", f != nullptr } };
            if (f != nullptr)
            {
                look.insert("type", f->typeString());
                look.insert("functionName", f->name());
                if (look.value("name").toString().isEmpty())
                    look.insert("name", f->name());
            }
            looks.append(look);
        }
        return QJsonObject{ { "looks", looks }, { "fade", fade } };
    };

    if (method == "emergency.list")
        return listJson();

    if (method == "emergency.set")
    {
        const QJsonArray in = params.value("looks").toArray();
        if (in.size() > maxLooks)
            return fail("invalid", QStringLiteral("Höchstens %1 Notfall-Looks").arg(maxLooks));
        QJsonArray out;
        for (const QJsonValue &v : in)
        {
            const QJsonObject o = v.toObject();
            const qint64 fid = o.value("function").toInteger(-1);
            const Function *f = fid >= 0 ? m_doc->function(quint32(fid)) : nullptr;
            if (f == nullptr)
                return fail("invalid", QStringLiteral("Funktion %1 gibt es nicht").arg(fid));
            const QString name = o.value("name").toString().simplified();
            if (name.size() > 40)
                return fail("invalid", QStringLiteral("Name zu lang (höchstens 40 Zeichen)"));
            out.append(QJsonObject{ { "function", fid }, { "name", name.isEmpty() ? f->name() : name } });
        }
        pd->setValue("emergency", out.isEmpty() ? QJsonValue() : QJsonValue(out));
        return listJson();
    }

    if (method == "emergency.go")
    {
        const int index = params.value("index").toInt(0);
        const QJsonArray looks = pd->value("emergency").toArray();
        if (index < 1 || index > looks.size())
            return fail("notfound", QStringLiteral("Notfall-Look %1 ist nicht eingerichtet").arg(index));
        const QJsonObject look = looks.at(index - 1).toObject();
        const qint64 fid = look.value("function").toInteger(-1);
        Function *f = fid >= 0 ? m_doc->function(quint32(fid)) : nullptr;
        if (f == nullptr)
            return fail("notfound", QStringLiteral("Die Funktion des Notfall-Looks %1 gibt es nicht mehr").arg(index));

        // wie „Alles aus“ (Knopf in der Oberfläche): alles stoppen und freigeben – dann der Look
        Client internal;
        internal.role = Admin;
        internal.user = QStringLiteral("Notfall-Look");
        QString ec, em;
        dispatch(internal, "function.stopAll", QJsonObject{ { "fade", fade } }, ec, em);
        dispatch(internal, "engine.releaseAll", QJsonObject(), ec, em);
        if (m_doc->inputOutputMap()->blackout())
            dispatch(internal, "engine.blackout.set", QJsonObject{ { "on", false } }, ec, em);
        ec.clear(); em.clear();
        dispatch(internal, "function.start", QJsonObject{ { "id", fid } }, ec, em);
        if (!ec.isEmpty())
            return fail(ec, em);
        const QJsonObject res{ { "index", index }, { "name", look.value("name").toString(f->name()) },
                               { "function", fid }, { "fade", fade } };
        broadcast("engine", "emergency.fired", res);
        return res;
    }

    return fail("unknown", QStringLiteral("unbekannte Methode: ") + method);
}
