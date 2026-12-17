/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp_core.cpp – MCP: gemeinsamer JS-Kern der Oberfläche (web/js/core/…js) im Server über QJSEngine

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

/*
 * Lieder, Szenen-Werte und Planer rechnet der Server mit denselben ES-Modulen wie die Oberfläche (keine zweite Umsetzung in C++):
 *   web/js/core/songcore.js   Teil-Szenen berechnen, Lied in QLC+ abbilden (Generator mit API-Aufrufen)
 *   web/js/core/scenecore.js  Werte je Gruppe/Lampe → Kanalwerte (wie der Szenen-Editor)
 *   web/js/core/plancore.js   Liedliste lesen, Stimmung vorschlagen, Ablauf-Schritte, Plan
 * Die Module werden beim ersten Bedarf aus dem Web-Ordner (LdcApi::appDirectory) geladen. Daten gehen als JSON hinein und heraus.
 * Die Lampen beschreibt simFixture() wie die Oberfläche (sim/qxf.js): Kanal-Rollen, Köpfe, benannte Bereiche, Farbrad.
 */

#include <QJSEngine>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <mutex>
#include <thread>
#include <QJsonDocument>
#include <QFileInfo>
#include <QDebug>

#include "ldcmcp.h"
#include "ldcprojectdata.h"
#include "ldcapi.h"
#include "doc.h"
#include "fixture.h"
#include "qlcchannel.h"
#include "qlccapability.h"
#include "qlcfixturemode.h"
#include "qlcfixturehead.h"

// aus ldcmcp_tools.cpp (Rollen wie web/sim/qxf.js)
QString ldcMcpChanRole(const QLCChannel *ch);

#define LDC_MCP_JS_BUDGET_MS 5000        ///< Zeit für einen Aufruf des Kerns (Teil-Szenen, Planer …)
#define LDC_MCP_JS_SONG_BUDGET_MS 20000  ///< Zeit für das Abbilden eines Lieds (mit den API-Aufrufen dazwischen)

namespace
{
/** Zeitbudget für den JS-Kern: nach Ablauf bricht QJSEngine::setInterrupted das Skript ab (wie ScriptRunner) – eine Endlosschleife
    im Kern (oder durch seltsame Eingaben) hält den Server sonst an. setInterrupted ist thread-sicher. */
class JsWatchdog
{
public:
    JsWatchdog(QJSEngine *engine, int ms) : m_engine(engine)
    {
        m_thread = std::thread([this, ms]() {
            std::unique_lock<std::mutex> lock(m_mutex);
            if (!m_cv.wait_for(lock, std::chrono::milliseconds(ms), [this]() { return m_done; }))
            {
                m_fired = true;
                m_engine->setInterrupted(true);
            }
        });
    }
    ~JsWatchdog()
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_done = true;
        }
        m_cv.notify_all();
        m_thread.join();
        if (m_fired)
            m_engine->setInterrupted(false);
    }
    bool fired() const { return m_fired; }

private:
    QJSEngine *m_engine;
    std::thread m_thread;
    std::mutex m_mutex;
    std::condition_variable m_cv;
    bool m_done = false;
    std::atomic<bool> m_fired{ false };
};
const char *kTooLong = "LightDeck core: the computation took too long and was stopped. Try a smaller change.";
}

bool LdcMcp::loadCore(QString &error)
{
    if (m_js != nullptr && m_modules.size() == 3)
        return true;
    if (m_js == nullptr)
        m_js = new QJSEngine(this);
    const QString dir = LdcApi::appDirectory() + "/js/core/";
    for (const QString &name : { QStringLiteral("songcore"), QStringLiteral("scenecore"), QStringLiteral("plancore") })
    {
        if (m_modules.contains(name))
            continue;
        const QString path = dir + name + ".js";
        if (!QFileInfo::exists(path))
        {
            error = "LightDeck core module missing: " + path;
            return false;
        }
        const QJSValue mod = m_js->importModule(QFileInfo(path).absoluteFilePath());
        if (mod.isError() || m_js->hasError())
        {
            const QJSValue e = m_js->hasError() ? m_js->catchError() : mod;
            error = QString("LightDeck core module %1 could not be loaded: %2 (line %3)")
                        .arg(name, e.toString()).arg(e.property("lineNumber").toInt());
            qWarning().noquote() << "LightDeck MCP:" << error;
            return false;
        }
        m_modules.insert(name, mod);
    }
    return true;
}

QJSValue LdcMcp::jsFromJson(const QJsonValue &v)
{
    const QByteArray text = QJsonDocument(QJsonArray{ v }).toJson(QJsonDocument::Compact);
    const QJSValue arr = m_js->globalObject().property("JSON").property("parse").call({ QJSValue(QString::fromUtf8(text)) });
    return arr.property(0);
}

QJsonValue LdcMcp::jsToJson(const QJSValue &v)
{
    if (v.isUndefined())
        return QJsonValue(QJsonValue::Undefined);
    QJSValue arr = m_js->newArray(1);
    arr.setProperty(0, v);
    const QString text = m_js->globalObject().property("JSON").property("stringify").call({ arr }).toString();
    return QJsonDocument::fromJson(text.toUtf8()).array().at(0);
}

QJsonValue LdcMcp::coreCall(const QString &module, const QString &fn, const QJsonArray &args, QString &error)
{
    if (!loadCore(error))
        return QJsonValue();
    QJSValue f = m_modules.value(module).property(fn);
    if (!f.isCallable())
    {
        error = QString("LightDeck core: %1.%2 missing").arg(module, fn);
        return QJsonValue();
    }
    QJSValueList list;
    for (const QJsonValue &a : args)
        list.append(jsFromJson(a));
    JsWatchdog dog(m_js, LDC_MCP_JS_BUDGET_MS);
    const QJSValue r = f.call(list);
    if (dog.fired())
    {
        if (m_js->hasError())
            m_js->catchError();
        error = kTooLong;
        return QJsonValue();
    }
    if (r.isError() || m_js->hasError())
    {
        const QJSValue e = m_js->hasError() ? m_js->catchError() : r;
        error = QString("LightDeck core %1.%2: %3").arg(module, fn, e.toString());
        return QJsonValue();
    }
    return jsToJson(r);
}

QJsonObject LdcMcp::simFixture(const Fixture *fx) const
{
    // wie sim/qxf.js build(): Rolle, Kopf (nur Helligkeits-/Farb-/Strobe-Kanäle, nur bei mehreren Köpfen), Bereiche ab 2
    static const QStringList perHead = { "dimmer", "red", "green", "blue", "white", "amber", "uv", "lime", "cyan", "magenta", "yellow", "strobe" };
    QHash<quint32, int> head;
    const QLCFixtureMode *mode = fx->fixtureMode();
    if (mode != nullptr && mode->heads().size() > 1)
        for (int h = 0; h < mode->heads().size(); h++)
            for (quint32 ch : mode->heads().at(h).channels())
                head.insert(ch, h + 1);
    QJsonArray channels, wheel;
    bool haveWheel = false;
    for (quint32 i = 0; i < fx->channels(); i++)
    {
        const QLCChannel *ch = fx->channel(i);
        const QString role = ldcMcpChanRole(ch);
        QJsonObject c{ { "role", role }, { "head", perHead.contains(role) ? head.value(i, 0) : 0 }, { "name", ch ? ch->name() : QString() } };
        const QList<QLCCapability *> caps = ch ? ch->capabilities() : QList<QLCCapability *>();
        QJsonArray list;
        for (const QLCCapability *cap : caps)
        {
            if (cap->max() < cap->min())
                continue;
            QJsonObject o{ { "min", int(cap->min()) }, { "max", int(cap->max()) }, { "name", cap->name() } };
            const QString preset = cap->preset() == QLCCapability::Custom ? QString() : QLCCapability::presetToString(cap->preset());
            if (!preset.isEmpty())
                o.insert("preset", preset);
            list.append(o);
        }
        if (list.size() >= 2)
            c.insert("caps", list);
        if (role == "colorWheel" && !haveWheel && ch != nullptr)
        {
            // Rohdaten für wheelFromCaps (colorcore.js): Farbe aus der Gerätedatei, sonst ''
            haveWheel = true;
            for (const QLCCapability *cap : caps)
            {
                const QVariant r = cap->resource(0);
                const QString color = r.userType() == QMetaType::QColor && r.value<QColor>().isValid() ? r.value<QColor>().name() : QString();
                wheel.append(QJsonObject{ { "min", int(cap->min()) }, { "max", int(cap->max()) }, { "name", cap->name() },
                                          { "preset", cap->preset() == QLCCapability::Custom ? QString() : QLCCapability::presetToString(cap->preset()) },
                                          { "color", color } });
            }
        }
        channels.append(c);
    }
    QJsonObject o{ { "channels", channels } };
    if (haveWheel)
        o.insert("wheelCaps", wheel);
    return o;
}

QJsonObject LdcMcp::coreEnvData() const
{
    QJsonObject sim;
    for (const Fixture *fx : m_doc->fixtures())
        sim.insert(QString::number(fx->id()), simFixture(fx));
    // colorMix: Projekt-Option „Weiß und Amber automatisch mitmischen“ (project.extra, ohne Eintrag an) – colorValues in colorcore.js
    const QJsonValue mix = LdcProjectData::forDoc(m_doc)->value("colorMix");
    return QJsonObject{ { "fixtures", api("fixture.list") }, { "groups", api("group.list") }, { "sim", sim },
                        { "colorMix", mix.isObject() ? mix : QJsonValue(QJsonObject{ { "auto", true } }) } };
}

bool LdcMcp::materializeSong(QJsonObject &song, bool &changed, QString &error)
{
    if (!loadCore(error))
        return false;
    const QJSValue mod = m_modules.value("songcore");
    JsWatchdog dog(m_js, LDC_MCP_JS_SONG_BUDGET_MS);
    QJSValue songVal = jsFromJson(song);
    const QJSValue ctx = mod.property("serverContext").call({ jsFromJson(coreEnvData()) });
    QJSValue gen = mod.property("materializeSteps").call({ songVal, ctx });
    if (gen.isError() || m_js->hasError())
    {
        error = "LightDeck core: " + (m_js->hasError() ? m_js->catchError() : gen).toString();
        return false;
    }
    QJSValue r = gen.property("next").callWithInstance(gen);
    for (int guard = 0; guard < 5000; guard++)
    {
        if (dog.fired())
        {
            if (m_js->hasError())
                m_js->catchError();
            error = kTooLong;
            return false;
        }
        if (r.isError() || m_js->hasError())
        {
            error = (m_js->hasError() ? m_js->catchError() : r).toString();
            return false;
        }
        if (r.property("done").toBool())
        {
            changed = r.property("value").toBool();
            song = jsToJson(songVal).toObject();
            return true;
        }
        const QJsonObject op = jsToJson(r.property("value")).toObject();
        QString err;
        const QJsonValue res = apiWrite(op.value("method").toString(), op.value("params").toObject(), err);
        if (!err.isEmpty() && !op.value("soft").toBool())
            r = gen.property("throw").callWithInstance(gen, { m_js->newErrorObject(QJSValue::GenericError, err) });
        else
            r = gen.property("next").callWithInstance(gen, { err.isEmpty() ? jsFromJson(res) : QJSValue() });
    }
    error = "LightDeck core: song mapping did not finish";
    return false;
}
