/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_usage.cpp – „Wo wird diese Funktion benutzt?“ (function.usage)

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

// Sucht eine Funktion überall, wo sie benutzt werden kann (wie „Usage“ in QLC+ 5):
// – in QLC+: Schritte von Abläufen/Sequenzen, Kollektionen, Spuren von Shows, Skripte (startfunction/stopfunction), Startfunktion
// – im Projekt-Abschnitt von LightDeck (project.extra): Layouts (Kacheln, Fader, Elemente), Tasten & Regler, Zeitpläne,
//   Licht nach Musik … – allgemein: jedes Objekt mit "function"/"fn" bzw. Listen "functions"/"fns", die auf die Funktion zeigen.
// Antwort: [{ kind, id?, name?, area?, path: [Namen auf dem Weg] }]

#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "function.h"
#include "chaser.h"
#include "chaserstep.h"
#include "collection.h"
#include "show.h"
#include "track.h"
#include "showfunction.h"
#include "script.h"

namespace
{
bool refersTo(const QJsonValue &v, quint32 id)
{
    if (v.isDouble())
        return quint32(v.toInteger(-1)) == id;
    if (v.isString())
        return v.toString() == QStringLiteral("fn%1").arg(id) || v.toString() == QString::number(id);
    return false;
}

/** project.extra rekursiv durchsuchen; Weg = Namen/Bezeichnungen der Objekte (Layout, Seite, Kachel …) */
void walk(const QJsonValue &v, quint32 id, const QString &area, QStringList path, QJsonArray &out)
{
    if (v.isArray())
    {
        for (const QJsonValue &x : v.toArray())
            walk(x, id, area, path, out);
        return;
    }
    if (!v.isObject())
        return;
    const QJsonObject o = v.toObject();
    const QString label = !o.value("name").toString().isEmpty() ? o.value("name").toString()
                        : !o.value("label").toString().isEmpty() ? o.value("label").toString() : o.value("text").toString();
    bool hit = refersTo(o.value("function"), id) || refersTo(o.value("fn"), id);
    for (const char *k : { "functions", "fns" })
        for (const QJsonValue &x : o.value(k).toArray())
            hit = hit || refersTo(x, id);
    if (hit)
    {
        QStringList p = path;
        if (!label.isEmpty())
            p.append(label);
        if (o.contains("universe") && o.contains("channel"))   // Tasten & Regler: Eingang benennen
            p.append(o.value("universe").toInt() == 0 ? QStringLiteral("Numpad %1").arg(o.value("channel").toInt())
                                                      : QStringLiteral("U%1/%2").arg(o.value("universe").toInt()).arg(o.value("channel").toInt()));
        out.append(QJsonObject{ { "kind", "extra" }, { "area", area }, { "path", QJsonArray::fromStringList(p) } });
    }
    if (!label.isEmpty() && (o.contains("items") || o.contains("pages")))
        path.append(label);   // Layout bzw. Seite als Weg für die Kacheln darin
    for (auto it = o.constBegin(); it != o.constEnd(); ++it)
        if (it.value().isArray() || it.value().isObject())
            walk(it.value(), id, area, path, out);
}
}

QJsonValue LdcApi::functionUsage(const QJsonObject &params, QString &errCode, QString &errMsg)
{
    const quint32 id = quint32(params.value("id").toInteger(-1));
    Function *self = m_doc->function(id);
    if (self == nullptr)
    {
        errCode = "notfound"; errMsg = "Funktion nicht gefunden";
        return QJsonValue();
    }
    QJsonArray out;
    if (m_doc->startupFunction() == id)
        out.append(QJsonObject{ { "kind", "startup" } });
    static const QRegularExpression scriptRx("(?:startfunction|stopfunction)\\s*:\\s*(\\d+)");
    for (Function *f : m_doc->functions())
    {
        if (f->id() == id)
            continue;
        bool hit = false;
        if (Chaser *c = qobject_cast<Chaser *>(f))
            for (const ChaserStep &s : c->steps())
                hit = hit || s.fid == id;
        else if (Collection *c = qobject_cast<Collection *>(f))
            hit = c->functions().contains(id);
        else if (Show *s = qobject_cast<Show *>(f))
            for (Track *tr : s->tracks())
                for (ShowFunction *sf : tr->showFunctions())
                    hit = hit || sf->functionID() == id;
        else if (Script *s = qobject_cast<Script *>(f))
            for (auto it = scriptRx.globalMatch(s->data()); it.hasNext();)
                hit = hit || it.next().captured(1).toUInt() == id;
        if (hit)
            out.append(QJsonObject{ { "kind", "function" }, { "id", qint64(f->id()) }, { "name", f->name() }, { "type", f->typeString() } });
    }
    const QJsonObject extra = LdcProjectData::forDoc(m_doc)->data();
    for (auto it = extra.constBegin(); it != extra.constEnd(); ++it)
        if (it.key() != QLatin1String("layoutLive") && it.key() != QLatin1String("simulator"))
            walk(it.value(), id, it.key(), QStringList(), out);
    return out;
}
