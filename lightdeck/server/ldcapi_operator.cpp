/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_operator.cpp – Bediener-Modus „Nur das Nötigste“: Erlaubnisliste für die Rolle Bediener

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

// Konzept: lightdeck/docs/KONZEPT-IDEEN-3.md, Nr. 4. Die Freigaben stehen im Projekt (project.extra "operatorMode"):
//   { "enabled": true, "functions": [<QLC-ID>, …] }   (setzen ab Techniker)
// Ist der Modus an, darf die Rolle Bediener (auch „ohne Anmeldung bedienen“) außer Lesen nur noch:
//   function.start/stop/toggle für freigegebene Funktionen, cue.go/back/goto/stop/pause für freigegebene Abläufe,
//   Blackout, „Alles aus“ (function.stopAll, engine.releaseAll), Notfall-Looks, eigenes Passwort und Abmelden.
// Geprüft wird im Server (handleMessage, callInternal), nicht nur in der Oberfläche.

#include <QJsonArray>
#include <QJsonObject>
#include <QSet>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "function.h"
#include "doc.h"

bool LdcApi::operatorRestricted() const
{
    return LdcProjectData::forDoc(m_doc)->value("operatorMode").toObject().value("enabled").toBool();
}

bool LdcApi::operatorAllowed(Role role, const QString &method, const QJsonObject &params, QString &errMsg) const
{
    if (role != Operator || !operatorRestricted())
        return true;
    if (requiredRole(method) <= Guest)
        return true;   // lesen, abonnieren
    static const QSet<QString> always = { "auth.login", "auth.logout", "auth.password.set", "engine.blackout.set",
                                          "function.stopAll", "engine.releaseAll", "emergency.go",
                                          "presentation.follow" };   // Folgen aus/an: Schnell-Aus muss immer gehen
    if (always.contains(method))
        return true;

    static const QSet<QString> fnMethods = { "function.start", "function.stop", "function.toggle" };
    static const QSet<QString> cueMethods = { "cue.go", "cue.back", "cue.goto", "cue.stop", "cue.pause" };
    const bool fn = fnMethods.contains(method), cue = cueMethods.contains(method);
    if (fn || cue)
    {
        const QJsonValue idv = params.value("id");
        const qint64 id = idv.isDouble() ? idv.toInteger(-1) : -1;
        bool released = false;
        for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("operatorMode").toObject().value("functions").toArray())
            released = released || (id >= 0 && v.toInteger(-2) == id);
        const Function *f = released ? m_doc->function(quint32(id)) : nullptr;
        if (f != nullptr && (fn || f->type() == Function::ChaserType || f->type() == Function::SequenceType))
            return true;
        errMsg = QStringLiteral("Bediener-Modus: nicht freigegeben");
        return false;
    }
    errMsg = QStringLiteral("Bediener-Modus: nur freigegebene Stimmungen und Abläufe");
    return false;
}
