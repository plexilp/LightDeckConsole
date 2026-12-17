/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_show.cpp – Show (Zeitleiste) und Skript, wie der Show-Manager und der Skript-Editor von QLC+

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

#include <QJsonArray>
#include <QJsonObject>
#include <QColor>

#include "ldcapi.h"
#include "doc.h"
#include "show.h"
#include "track.h"
#include "showfunction.h"
#include "script.h"

#include <QJSEngine>

/*
 * show.get    {id}                      → { id, name, running, elapsed, duration, tracks: [{ id, name, mute, items: [{ function, name, type, start, duration }] }] }
 * show.create {name}                    → wie show.get (eine leere Spur)
 * show.set    {id, rev?, tracks: [...]} → alle Spuren ersetzen (Zeiten in ms; duration 0 = Länge der Funktion). Nicht während die Show läuft.
 *             Eintrag zusätzlich: color ("#rrggbb", leer = Standard der Art), locked, fadeIn/fadeOut (ms, null = Zeiten der Funktion)
 *             – alles in QLC+ (ShowFunction) gespeichert; Ein-/Ausblenden je Eintrag ist eine Ergänzung von LightDeck Console.
 */
QJsonObject LdcApi::showJson(Show *show) const
{
    QJsonArray tracks;
    quint32 total = 0;
    for (Track *t : show->tracks())
    {
        QJsonArray items;
        for (ShowFunction *sf : t->showFunctions())
        {
            const Function *f = m_doc->function(sf->functionID());
            const quint32 d = sf->duration(m_doc);
            total = qMax(total, sf->startTime() + d);
            items.append(QJsonObject{ { "function", qint64(sf->functionID()) }, { "name", f ? f->name() : QString() },
                                      { "type", f ? f->typeString() : QString() }, { "start", qint64(sf->startTime()) },
                                      { "duration", qint64(d) }, { "color", sf->color().isValid() ? sf->color().name() : QString() },
                                      { "locked", sf->isLocked() },
                                      { "fadeIn", sf->fadeIn() == Function::defaultSpeed() ? QJsonValue() : QJsonValue(qint64(sf->fadeIn())) },
                                      { "fadeOut", sf->fadeOut() == Function::defaultSpeed() ? QJsonValue() : QJsonValue(qint64(sf->fadeOut())) } });
        }
        tracks.append(QJsonObject{ { "id", qint64(t->id()) }, { "name", t->name() }, { "mute", t->isMute() }, { "items", items } });
    }
    return QJsonObject{ { "id", qint64(show->id()) }, { "name", show->name() }, { "running", show->isRunning() },
                        { "elapsed", qint64(show->isRunning() ? m_showTime.value(show->id()) : 0) }, { "duration", qint64(total) },
                        { "tracks", tracks }, { "rev", qint64(m_rev.value(show->id())) } };
}

QJsonValue LdcApi::dispatchShow(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    Show *show = nullptr;
    if (method == "show.create")
    {
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::ShowType) } }, res);
        show = qobject_cast<Show *>(m_doc->function(res.value("id").toUInt()));
        if (show == nullptr)
            return fail("failed", "Show konnte nicht angelegt werden");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", show->id() }, { "name", name } }, r2);
        Track *t = new Track(Function::invalidId(), show);
        t->setName(QStringLiteral("Spur 1"));
        show->addTrack(t);
        m_doc->setModified();
        return showJson(show);
    }
    show = qobject_cast<Show *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
    if (show == nullptr)
        return fail("notfound", "Show nicht gefunden");
    if (method == "show.get")
        return showJson(show);
    if (method == "show.set")
    {
        if (!checkRev(params, show->id(), errCode, errMsg))
            return QJsonValue();
        if (show->isRunning())
            return fail("running", "Die Show läuft gerade – erst stoppen, dann ändern");
        // erst alles prüfen, dann ersetzen
        const QJsonArray tracks = params.value("tracks").toArray();
        if (tracks.isEmpty() || tracks.size() > 32)
            return fail("invalid", "\"tracks\" mit 1–32 Spuren angeben");
        for (const QJsonValue &tv : tracks)
        {
            const QJsonArray items = tv.toObject().value("items").toArray();
            if (items.size() > 500)
                return fail("invalid", "Höchstens 500 Einträge je Spur");
            for (const QJsonValue &iv : items)
            {
                const QJsonObject io = iv.toObject();
                const quint32 fid = quint32(io.value("function").toInteger(-1));
                if (m_doc->function(fid) == nullptr)
                    return fail("invalid", QString("Funktion %1 gibt es nicht").arg(qint64(fid)));
                if (fid == show->id())
                    return fail("invalid", "Eine Show kann sich nicht selbst enthalten");
                const double st = io.value("start").toDouble(-1), du = io.value("duration").toDouble(0);
                if (st < 0 || st > 24 * 3600 * 1000.0 || du < 0 || du > 24 * 3600 * 1000.0)
                    return fail("invalid", "\"start\"/\"duration\" in ms (0 bis 24 h)");
                for (const char *k : { "fadeIn", "fadeOut" })
                    if (!io.value(k).isNull() && !io.value(k).isUndefined()
                        && (!io.value(k).isDouble() || io.value(k).toDouble() < 0 || io.value(k).toDouble() > 600000))
                        return fail("invalid", QString("\"%1\" in ms (0 bis 600000) oder null").arg(k));
                if (io.contains("color") && !io.value("color").toString().isEmpty() && !QColor::isValidColorName(io.value("color").toString()))
                    return fail("invalid", "\"color\" als #rrggbb");
            }
        }
        for (Track *t : show->tracks())
            show->removeTrack(t->id());
        int n = 0;
        for (const QJsonValue &tv : tracks)
        {
            const QJsonObject to = tv.toObject();
            Track *t = new Track(Function::invalidId(), show);
            const QString name = to.value("name").toString().simplified().left(60);
            t->setName(name.isEmpty() ? QStringLiteral("Spur %1").arg(++n) : name);
            t->setMute(to.value("mute").toBool(false));
            show->addTrack(t);
            for (const QJsonValue &iv : to.value("items").toArray())
            {
                const QJsonObject io = iv.toObject();
                ShowFunction *sf = t->createShowFunction(quint32(io.value("function").toInteger()));
                sf->setStartTime(quint32(io.value("start").toDouble()));
                Function *f = m_doc->function(sf->functionID());
                const quint32 du = quint32(io.value("duration").toDouble(0));
                // Skripte nicht auswerten (totalDuration() führt sie probeweise aus) – dort gilt die Standardlänge
                sf->setDuration(du > 0 ? du : (f && f->type() != Function::ScriptType ? f->totalDuration() : 0));
                if (sf->duration() == 0 || sf->duration() == Function::infiniteSpeed())
                    sf->setDuration(5000);   // Szenen ohne feste Länge: 5 s
                const QString col = io.value("color").toString();
                if (!col.isEmpty())
                    sf->setColor(QColor(col));
                else if (f)
                    sf->setColor(ShowFunction::defaultColor(f->type()));
                sf->setLocked(io.value("locked").toBool(false));
                if (io.value("fadeIn").isDouble())
                    sf->setFadeIn(uint(io.value("fadeIn").toDouble()));
                if (io.value("fadeOut").isDouble())
                    sf->setFadeOut(uint(io.value("fadeOut").toDouble()));
            }
        }
        m_doc->setModified();
        emit show->changed(show->id());
        return showJson(show);
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

/*
 * script.get    {id}             → { id, name, text, errors: [Zeilennummern ab 1], running, rev }
 * script.create {name, text?}
 * script.set    {id, rev?, text} → nicht während das Skript läuft; "systemcommand" ist gesperrt (siehe ScriptRunner::systemCommand)
 */
QJsonObject LdcApi::scriptJson(Script *sc) const
{
    // nur die Syntax prüfen – nicht ausführen (Script::syntaxErrorsLines() ruft das Skript auf; eine Endlosschleife
    // würde den Server anhalten). Eigene Engine ohne Zugriff auf QLC+.
    // Der Text kommt als Wert in "new Function" – er wird nur übersetzt, nie ausgeführt (auch nicht mit „})…“ im Text).
    // Ergebnis je Inhalt merken – script.get dürfen auch Gäste, nicht bei jedem Aufruf neu übersetzen.
    const QString data = sc->data();
    QJsonArray errs;
    if (m_scriptCheck.contains(sc->id()) && m_scriptCheck.value(sc->id()).first == data)
        errs = m_scriptCheck.value(sc->id()).second;
    else
    {
        QJSEngine engine;
        engine.globalObject().setProperty("src", data);
        const QJSValue v = engine.evaluate("new Function(src)");
        if (v.isError())
            errs.append(QStringLiteral("Zeile %1: %2").arg(v.property("lineNumber").toInt()).arg(v.toString()));
        m_scriptCheck.insert(sc->id(), qMakePair(data, errs));
    }
    return QJsonObject{ { "id", qint64(sc->id()) }, { "name", sc->name() }, { "text", sc->data() }, { "errors", errs },
                        { "running", sc->isRunning() }, { "rev", qint64(m_rev.value(sc->id())) } };
}

QJsonValue LdcApi::dispatchScript(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    const QString text = params.value("text").toString();
    if (text.size() > 100000)
        return fail("invalid", "Skript zu lang (höchstens 100 000 Zeichen)");
    static const QRegularExpression sysRx("systemcommand", QRegularExpression::CaseInsensitiveOption);
    if ((method == "script.create" || method == "script.set") && sysRx.match(text).hasMatch()
        && qEnvironmentVariable("LDC_SCRIPT_SYSTEM") != QLatin1String("1"))
        return fail("invalid", "„systemcommand“ ist gesperrt – Skripte dürfen hier keine Programme starten");
    Script *sc = nullptr;
    if (method == "script.create")
    {
        const QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            return fail("invalid", "\"name\" fehlt");
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(Function::ScriptType) } }, res);
        sc = qobject_cast<Script *>(m_doc->function(res.value("id").toUInt()));
        if (sc == nullptr)
            return fail("failed", "Skript konnte nicht angelegt werden");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", sc->id() }, { "name", name } }, r2);
        sc->setData(text);
        m_doc->setModified();
        return scriptJson(sc);
    }
    sc = qobject_cast<Script *>(m_doc->function(quint32(params.value("id").toInteger(-1))));
    if (sc == nullptr)
        return fail("notfound", "Skript nicht gefunden");
    if (method == "script.get")
        return scriptJson(sc);
    if (method == "script.set")
    {
        if (!params.value("text").isString())
            return fail("invalid", "\"text\" fehlt");
        if (!checkRev(params, sc->id(), errCode, errMsg))
            return QJsonValue();
        if (sc->isRunning())
            return fail("running", "Das Skript läuft gerade – erst stoppen, dann ändern");
        sc->setData(text);
        m_doc->setModified();
        emit sc->changed(sc->id());
        return scriptJson(sc);
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
