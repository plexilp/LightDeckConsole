/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomeplugin.cpp – Ausgangs-Plugin „Smart Home“: Universe-Werte → Smart-Home-Lampen (Philips Hue Entertainment)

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

#include <QMutexLocker>
#include <QStringList>

#include "smarthomeplugin.h"
#include "smarthomestore.h"
#include "huebackend.h"

namespace
{
    const int kTickMs = 20;          // 50 Hz: Takt, in dem Farben gerechnet und an das System gegeben werden
    const int kBlinkMs = 1800;       // „alle kurz blinken“: dreimal an/aus
    const int kBlinkPhaseMs = 300;
    const int kHoldClearMs = 1000;   // „alles aus“ erst nach 1 s ohne Licht (kurze Einbrüche beim Umschalten zählen nicht)
}

SmartHomePlugin::~SmartHomePlugin()
{
    m_tick.stop();
    for (Line &l : m_lines)
        if (l.backend)
            l.backend->release();
    for (Line &l : m_lines)
        delete l.backend;
    m_lines.clear();
    delete m_store;
}

void SmartHomePlugin::init()
{
    m_store = new SmartHomeStore();
    // Hauptschalter „Smart Home aktiv“ – Einstellung des Geräts (nicht im Projekt), kein Geheimnis
    m_enabled = m_store->section(QStringLiteral("general")).value("enabled").toBool(true);
    m_graceMs = qEnvironmentVariableIntValue("LDC_SMARTHOME_GRACE_MS") > 0 ? qEnvironmentVariableIntValue("LDC_SMARTHOME_GRACE_MS") : 10000;
    m_clock.start();
    m_tick.setInterval(kTickMs);
    m_tick.setTimerType(Qt::PreciseTimer);
    connect(&m_tick, &QTimer::timeout, this, &SmartHomePlugin::slotTick);

    // Weitere Systeme (z. B. Zigbee2MQTT, Stufe H2) kommen hier als weitere Leitung dazu
    Line hue;
    hue.backend = new HueBackend(m_store);
    connect(hue.backend, &SmartHomeBackend::changed, this, &SmartHomePlugin::slotBackendChanged);
    m_lines.append(hue);
}

QString SmartHomePlugin::name() const
{
    return QStringLiteral("Smart Home");
}

int SmartHomePlugin::capabilities() const
{
    return QLCIOPlugin::Output;
}

QString SmartHomePlugin::pluginInfo() const
{
    QString str;
    str += QString("<HTML><HEAD><TITLE>%1</TITLE></HEAD><BODY>").arg(name());
    str += QString("<H3>%1</H3>").arg(name());
    str += QString("<P>%1</P>").arg(tr("This plugin sends the values of a universe to smart home lamps "
                                       "(Philips Hue via the Entertainment API). Set it up in the LightDeck web interface: "
                                       "Setup › Smart Home."));
    str += QStringLiteral("</BODY></HTML>");
    return str;
}

QStringList SmartHomePlugin::outputs()
{
    QStringList list;
    for (const Line &l : std::as_const(m_lines))
        list << l.backend->name();
    return list;
}

QString SmartHomePlugin::outputInfo(quint32 output)
{
    if (output >= quint32(m_lines.size()))
        return QString();
    const Line &l = m_lines.at(int(output));
    const QVariantMap st = l.backend->status();
    QString str = QString("<H3>%1</H3>").arg(l.backend->name());
    if (!st.value("paired").toBool())
        str += QString("<P>%1</P>").arg(tr("Not paired yet."));
    else
        str += QString("<P>%1: %2</P>").arg(tr("Bridge"), st.value("address").toString().toHtmlEscaped());
    str += QString("<P>%1: %2</P>").arg(tr("Status"), st.value("state").toString());
    return str;
}

bool SmartHomePlugin::openOutput(quint32 output, quint32 universe)
{
    if (output >= quint32(m_lines.size()))
        return false;
    addToMap(universe, output, Output);
    {
        QMutexLocker locker(&m_dataMutex);
        m_data.remove(universe);   // bis QLC+ schreibt: alles aus
    }
    m_lines[int(output)].universes.insert(universe);
    updateTimer();
    emit ldcChanged();
    return true;
}

void SmartHomePlugin::closeOutput(quint32 output, quint32 universe)
{
    if (output >= quint32(m_lines.size()))
        return;
    removeFromMap(output, universe, Output);
    Line &l = m_lines[int(output)];
    l.universes.remove(universe);
    {
        QMutexLocker locker(&m_dataMutex);
        m_data.remove(universe);
    }
    if (l.universes.isEmpty())
        l.active = false;
    if (l.universes.isEmpty() && l.wanted)
    {
        l.wanted = false;
        l.backend->release();
    }
    updateTimer();
    emit ldcChanged();
}

void SmartHomePlugin::writeUniverse(quint32 universe, quint32 output, const QByteArray &data, bool dataChanged)
{
    Q_UNUSED(output)
    Q_UNUSED(dataChanged)
    // immer übernehmen (512 Byte): nach dem Neu-Öffnen eines Universe darf kein alter Stand stehen bleiben
    QMutexLocker locker(&m_dataMutex);
    m_data.insert(universe, data);
}

/*********************************************************************
 * Takt: Farben rechnen, übernehmen/freigeben
 *********************************************************************/

void SmartHomePlugin::slotTick()
{
    const qint64 now = m_clock.elapsed();
    QHash<quint32, QByteArray> data;
    {
        QMutexLocker locker(&m_dataMutex);
        data = m_data;
    }
    bool changed = false;
    for (Line &l : m_lines)
    {
        QMap<int, SmartHomeXyb> colors;
        for (const SmartHomeSlot &s : std::as_const(l.patch))
            if (s.lamp >= 0 && l.universes.contains(s.universe))
                colors.insert(s.lamp, SmartHomeColor::slotColor(s, data.value(s.universe)));

        const bool blinking = l.blinkUntil > now;
        if (!blinking && l.blinkUntil >= 0)
        {
            l.blinkUntil = -1;
            changed = true;
        }
        if (blinking)
        {
            SmartHomeXyb white = SmartHomeColor::kelvinToXy(4000.0);
            white.bri = ((now - l.blinkStart) / kBlinkPhaseMs) % 2 == 0 ? 1.0 : 0.0;
            for (const QVariant &v : l.backend->lamps())
                colors.insert(v.toMap().value("lamp").toInt(), white);
        }

        bool active = blinking;
        for (const SmartHomeXyb &c : std::as_const(colors))
            active = active || c.bri > 0.002;
        if (active != l.active)
        {
            l.active = active;
            changed = true;
        }
        if (active)
        {
            l.lastActive = now;
            if (m_enabled && !l.hold && !l.wanted && l.backend->isReady())
            {
                l.wanted = true;
                l.backend->acquire();
                changed = true;
            }
        }
        else
        {
            if (l.hold && (l.lastActive < 0 || now - l.lastActive >= kHoldClearMs))
            {
                l.hold = false;   // alles aus: beim nächsten Einschalten darf LightDeck die Lampen wieder übernehmen
                changed = true;
            }
            if (l.wanted && (l.lastActive < 0 || now - l.lastActive >= m_graceMs))
            {
                l.wanted = false;
                l.backend->release();
                changed = true;
            }
        }
        if (!m_enabled && (l.wanted || l.backend->isAcquired()))
        {
            l.wanted = false;   // ausgeschaltet: nie streamen, laufenden Stream sofort beenden
            l.backend->release();
            changed = true;
        }
        if (l.wanted)
            l.backend->setColors(colors);
    }
    if (changed)
        emit ldcChanged();
    updateTimer();
}

void SmartHomePlugin::updateTimer()
{
    bool need = false;
    for (const Line &l : std::as_const(m_lines))
        need = need || !l.universes.isEmpty() || l.wanted || l.blinkUntil >= 0 || l.backend->isAcquired();
    if (need && !m_tick.isActive())
        m_tick.start();
    else if (!need && m_tick.isActive())
        m_tick.stop();
}

void SmartHomePlugin::slotBackendChanged()
{
    emit ldcChanged();
}

/*********************************************************************
 * Schnittstelle zum LightDeck-Server
 *********************************************************************/

int SmartHomePlugin::lineIndex(const QString &backendId) const
{
    for (int i = 0; i < m_lines.size(); i++)
        if (m_lines.at(i).backend->id() == (backendId.isEmpty() ? QStringLiteral("hue") : backendId))
            return i;
    return -1;
}

QVariantMap SmartHomePlugin::statusMap() const
{
    const qint64 now = m_clock.isValid() ? m_clock.elapsed() : 0;
    QVariantList list;
    bool inUse = false;
    for (const Line &l : m_lines)
    {
        QVariantMap st = l.backend->status();
        QVariantList unis;
        for (quint32 u : l.universes)
            unis.append(u);
        st.insert("open", !l.universes.isEmpty());
        st.insert("universes", unis);
        st.insert("patched", l.patch.size());
        st.insert("active", l.active);
        st.insert("inUse", l.wanted || l.backend->isAcquired());
        st.insert("hold", l.hold);
        st.insert("blinking", l.blinkUntil > now);
        st.insert("releaseInMs", l.wanted && !l.active && l.lastActive >= 0 ? qMax<qint64>(0, m_graceMs - (now - l.lastActive)) : -1);
        inUse = inUse || l.wanted || l.backend->isAcquired();
        list.append(st);
    }
    return QVariantMap{ { "backends", list }, { "graceMs", m_graceMs }, { "inUse", inUse }, { "enabled", m_enabled } };
}

QVariantMap SmartHomePlugin::ldcCommand(const QString &method, const QVariantMap &params)
{
    QVariantMap result;
    const int li = lineIndex(params.value("backend").toString());
    if (method == QLatin1String("status"))
    {
        // nur lesen
    }
    else if (method == QLatin1String("patch"))
    {
        for (Line &l : m_lines)
            l.patch.clear();
        for (const QVariant &v : params.value("slots").toList())
        {
            const QVariantMap m = v.toMap();
            const int idx = lineIndex(m.value("backend").toString());
            if (idx < 0)
                continue;
            SmartHomeSlot s;
            s.universe = m.value("universe").toUInt();
            s.address = qBound(0, m.value("address").toInt(), 511);
            auto off = [&m](const char *k) { const int o = m.value(QLatin1String(k), -1).toInt(); return o >= 0 && o < 64 ? o : -1; };   /* Gradient-Leiste: bis 16 Abschnitte × RGB + Helligkeit */
            s.dimmer = off("dimmer");
            s.red = off("red");
            s.green = off("green");
            s.blue = off("blue");
            s.ct = off("ct");
            s.lamp = m.value("lamp", -1).toInt();
            if (s.lamp >= 0 && s.lamp < 256 && m_lines[idx].patch.size() < 512)
                m_lines[idx].patch.append(s);
        }
        emit ldcChanged();
    }
    else if (method == QLatin1String("enable"))
    {
        m_enabled = params.value("on").toBool();
        QJsonObject g = m_store->section(QStringLiteral("general"));
        g.insert("enabled", m_enabled);
        m_store->setSection(QStringLiteral("general"), g);
        if (!m_enabled)
            for (Line &l : m_lines)
            {
                l.wanted = false;
                l.hold = false;
                l.blinkUntil = -1;
                l.backend->release();
            }
        updateTimer();
        emit ldcChanged();
    }
    else if (method == QLatin1String("blink") && !m_enabled)
        result.insert("error", "disabled");
    else if (method == QLatin1String("release") || method == QLatin1String("resume") || method == QLatin1String("blink"))
    {
        for (int i = 0; i < m_lines.size(); i++)
        {
            if (params.contains("backend") && i != li)
                continue;
            Line &l = m_lines[i];
            if (method == QLatin1String("release"))
            {
                // sofort frei – erst nach „alles aus“ (oder „wieder übernehmen“) holt LightDeck die Lampen wieder
                l.hold = l.active;
                l.blinkUntil = -1;
                l.wanted = false;
                l.backend->release();
            }
            else if (method == QLatin1String("resume"))
                l.hold = false;
            else if (l.backend->isReady())
            {
                l.hold = false;
                l.blinkStart = m_clock.elapsed();
                l.blinkUntil = l.blinkStart + kBlinkMs;
            }
            else
                result.insert("error", "notready");
        }
        updateTimer();
        emit ldcChanged();
    }
    else if (method == QLatin1String("backend"))
    {
        if (li < 0)
            result.insert("error", "nobackend");
        else
            result = m_lines[li].backend->command(params.value("cmd").toString(), params);
        updateTimer();
    }
    else
        result.insert("error", "unknown");
    return QVariantMap{ { "status", statusMap() }, { "result", result } };
}
