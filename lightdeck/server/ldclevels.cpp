/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldclevels.cpp – Helligkeits-Fader für Lampen und Gruppen (engine.level.set)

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
#include <algorithm>

#include "ldclevels.h"
#include "doc.h"
#include "fixture.h"
#include "qlcchannel.h"
#include "universe.h"
#include "mastertimer.h"
#include "genericfader.h"
#include "fadechannel.h"
#include "function.h"

LdcLevels::LdcLevels(Doc *doc)
    : m_doc(doc)
{
    m_doc->masterTimer()->registerDMXSource(this);
}

LdcLevels::~LdcLevels()
{
    // beim Beenden löscht QLC+ das Dokument (samt MasterTimer) vor der Weboberfläche – dann gibt es nichts mehr abzumelden
    if (m_doc)
        m_doc->masterTimer()->unregisterDMXSource(this);
}

QList<SceneValue> LdcLevels::intensityChannels(Doc *doc, quint32 fixture)
{
    QList<SceneValue> dimmers, colours;
    const Fixture *fx = doc->fixture(fixture);
    if (fx == nullptr)
        return dimmers;
    for (quint32 ch = 0; ch < fx->channels(); ch++)
    {
        const QLCChannel *c = fx->channel(ch);
        if (c == nullptr || c->group() != QLCChannel::Intensity)
            continue;
        if (c->colour() == QLCChannel::NoColour)
            dimmers.append(SceneValue(fixture, ch, 0));
        else
            colours.append(SceneValue(fixture, ch, 0));
    }
    return dimmers.isEmpty() ? colours : dimmers;
}

void LdcLevels::setLevel(const QString &key, const QList<quint32> &fixtures, uchar value)
{
    QList<SceneValue> channels;
    for (quint32 id : fixtures)
        channels.append(intensityChannels(m_doc, id));
    QMutexLocker locker(&m_mutex);
    Entry &e = m_entries[key];
    e.channels = channels;
    e.value = value;
    if (value == 0)
        m_entries.remove(key);
    m_dirty = true;
}

void LdcLevels::setFunctionIntensity(quint32 function, qreal value)
{
    QMutexLocker locker(&m_mutex);
    m_fnIntensity.insert(function, value);
}

void LdcLevels::clearFunctionIntensities()
{
    QMutexLocker locker(&m_mutex);
    m_fnIntensity.clear();
    m_fnOverride.clear();
}

void LdcLevels::setOverride(const QString &key, const QList<SceneValue> &values, bool touch)
{
    QMutexLocker locker(&m_mutex);
    if (values.isEmpty())
    {
        m_overrides.remove(key);
        m_ovSeq.remove(key);
    }
    else
    {
        m_overrides.insert(key, values);
        if (touch || !m_ovSeq.contains(key))
            m_ovSeq.insert(key, ++m_ovCounter);
    }
    m_ovDirty = true;
}

quint64 LdcLevels::overrideSeq(const QString &key) const
{
    QMutexLocker locker(&m_mutex);
    return m_ovSeq.value(key, 0);
}

QStringList LdcLevels::overrideKeys() const
{
    QMutexLocker locker(&m_mutex);
    return m_overrides.keys();
}

QList<SceneValue> LdcLevels::overrideValues(const QString &key) const
{
    QMutexLocker locker(&m_mutex);
    return m_overrides.value(key);
}

QHash<QString, int> LdcLevels::levels() const
{
    QMutexLocker locker(&m_mutex);
    QHash<QString, int> out;
    for (auto it = m_entries.constBegin(); it != m_entries.constEnd(); ++it)
        out.insert(it.key(), it.value().value);
    return out;
}

void LdcLevels::dropFadersLocked()
{
    for (QSharedPointer<GenericFader> &fader : m_faders)
        if (!fader.isNull())
            fader->requestDelete();
    m_faders.clear();
    m_written.clear();
    for (QSharedPointer<GenericFader> &fader : m_ovFaders)
        if (!fader.isNull())
            fader->requestDelete();
    m_ovFaders.clear();
    m_ovWritten.clear();
    m_faderUniverses.clear();
    m_ovDirty = true;
    m_dirty = true;         // verbleibende Werte beim nächsten Durchlauf mit neuen Fadern schreiben
}

void LdcLevels::clear()
{
    QMutexLocker locker(&m_mutex);
    m_entries.clear();
    m_overrides.clear();
    m_ovSeq.clear();
    dropFadersLocked();
}

void LdcLevels::releaseFixture(quint32 id)
{
    QMutexLocker locker(&m_mutex);
    bool used = false;
    for (Entry &e : m_entries)
        for (int i = e.channels.size() - 1; i >= 0; i--)
            if (e.channels.at(i).fxi == id)
            {
                e.channels.removeAt(i);
                used = true;
            }
    for (QList<SceneValue> &vals : m_overrides)
        for (int i = vals.size() - 1; i >= 0; i--)
            if (vals.at(i).fxi == id)
            {
                vals.removeAt(i);
                used = true;
            }
    for (const auto &k : std::as_const(m_ovWritten))
        used = used || k.first == id;
    for (const auto &k : std::as_const(m_written))
        used = used || k.first == id;
    if (used)
        dropFadersLocked();
}

quint32 LdcLevels::universeOf(quint32 fixture, quint32 channel) const
{
    // ohne Gerät (Kanaltest): absolute Adresse = Universe * 512 + Adresse, wie beim Simple Desk von QLC+
    if (fixture == Fixture::invalidId())
        return channel >> 9;
    const Fixture *fx = m_doc->fixture(fixture);
    return fx ? fx->universe() : Universe::invalid();
}

void LdcLevels::dropStaleFadersLocked(const QList<Universe *> &universes)
{
    // InputOutputMap löscht das Universe samt seiner Fader-Liste; unsere Fader würden ins Leere schreiben.
    // Läuft im MasterTimer-Thread, solange die Universes gesperrt sind – gelöscht wird nur dazwischen.
    for (auto it = m_faderUniverses.begin(); it != m_faderUniverses.end();)
    {
        const quint32 uni = it.key();
        if (!it.value().isNull() && uni < quint32(universes.size()) && universes.at(int(uni)) == it.value().data())
        {
            ++it;
            continue;
        }
        m_faders.remove(uni);
        m_ovFaders.remove(uni);
        m_dirty = true;     // Werte mit neuen Fadern auf das neue Universe schreiben
        m_ovDirty = true;
        it = m_faderUniverses.erase(it);
    }
    // Universe neu angelegt: Werte, die vorher kein Ziel hatten, jetzt schreiben
    if (universes.size() != m_universeCount)
    {
        m_universeCount = universes.size();
        m_dirty = true;
        m_ovDirty = true;
    }
}

QSharedPointer<GenericFader> LdcLevels::faderLocked(QHash<quint32, QSharedPointer<GenericFader>> &faders, Universe *universe,
                                                    Universe::FaderPriority priority)
{
    QSharedPointer<GenericFader> fader = faders.value(universe->id());
    if (fader.isNull())
    {
        fader = universe->requestFader(priority);
        faders.insert(universe->id(), fader);
        m_faderUniverses.insert(universe->id(), universe);
    }
    return fader;
}

void LdcLevels::writeOverridesLocked(const QList<Universe *> &universes)
{
    if (!m_ovDirty)
        return;
    m_ovDirty = false;
    // Zielwerte: bei Überschneidung gilt der zuletzt berührte Schlüssel (LTP, wie Fader im Übersteuern-Modus);
    // wird er freigegeben, gelten für seine Kanäle wieder die anderen Schlüssel
    QStringList keys = m_overrides.keys();
    std::sort(keys.begin(), keys.end(), [this](const QString &a, const QString &b) { return m_ovSeq.value(a) < m_ovSeq.value(b); });
    QHash<QPair<quint32, quint32>, uchar> target;
    for (const QString &key : std::as_const(keys))
        for (const SceneValue &scv : m_overrides.value(key))
            target.insert(QPair<quint32, quint32>(scv.fxi, scv.channel), scv.value);
    QSet<QPair<quint32, quint32>> written;
    // nicht mehr übersteuerte Kanäle freigeben (dann gelten wieder Szenen und Fader)
    for (const auto &k : std::as_const(m_ovWritten))
    {
        if (target.contains(k))
            continue;
        const quint32 uni = universeOf(k.first, k.second);
        if (uni >= quint32(universes.size()) || !m_ovFaders.contains(uni))
            continue;
        QSharedPointer<GenericFader> fader = m_ovFaders.value(uni);
        fader->remove(fader->getChannelFader(m_doc, universes[int(uni)], k.first, k.second));
        // Adresse ohne Gerät: schreibt sonst niemand mehr – auf 0 zurücksetzen (wie der Simple Desk von QLC+)
        if (k.first == Fixture::invalidId() && m_doc->fixtureForAddress(k.second) == Fixture::invalidId())
            universes[int(uni)]->reset(int(k.second & 0x01FF), 1);
    }
    for (auto it = target.constBegin(); it != target.constEnd(); ++it)
    {
        const quint32 uni = universeOf(it.key().first, it.key().second);
        if (uni >= quint32(universes.size()))
            continue;
        QSharedPointer<GenericFader> fader = faderLocked(m_ovFaders, universes[int(uni)], Universe::Override);
        FadeChannel *fc = fader->getChannelFader(m_doc, universes[int(uni)], it.key().first, it.key().second);
        if (fc->universe() == Universe::invalid())
        {
            fader->remove(fc);
            continue;
        }
        fc->addFlag(FadeChannel::Override);
        fc->setStart(fc->current());
        fc->setTarget(it.value());
        fc->setReady(false);
        fc->setElapsed(0);
        written.insert(it.key());
    }
    m_ovWritten = written;
}

void LdcLevels::writeDMX(MasterTimer *timer, QList<Universe *> universes)
{
    Q_UNUSED(timer)
    QMutexLocker locker(&m_mutex);

    // Intensität von Funktionen: bei laufenden Funktionen jeden Durchlauf anwenden. postRun löscht beim Stoppen alle
    // Overrides; dann liefert adjustAttribute -1 und es wird ein neuer angefordert (Wert bleibt über Neustarts erhalten).
    for (auto it = m_fnIntensity.begin(); it != m_fnIntensity.end();)
    {
        Function *f = m_doc->function(it.key());
        if (f == nullptr)
        {
            m_fnOverride.remove(it.key());
            it = m_fnIntensity.erase(it);
            continue;
        }
        if (f->isRunning())
        {
            const int id = m_fnOverride.value(it.key(), -1);
            if (id < 0 || f->adjustAttribute(it.value(), id) < 0)
                m_fnOverride.insert(it.key(), f->requestAttributeOverride(Function::Intensity, it.value()));
        }
        else
            m_fnOverride.remove(it.key()); // nach dem Stoppen ungültig
        ++it;
    }

    dropStaleFadersLocked(universes);
    writeOverridesLocked(universes);

    if (!m_dirty)
        return;
    m_dirty = false;

    // Zielwert je Kanal: höchster Wert aller Schlüssel; nicht mehr gesteuerte Kanäle gehen auf 0
    QHash<QPair<quint32, quint32>, uchar> target;
    for (const Entry &e : std::as_const(m_entries))
        for (const SceneValue &scv : e.channels)
        {
            const QPair<quint32, quint32> k(scv.fxi, scv.channel);
            target[k] = qMax(target.value(k), e.value);
        }
    for (const auto &k : std::as_const(m_written))
        if (!target.contains(k))
            target.insert(k, 0);

    QSet<QPair<quint32, quint32>> written;
    for (auto it = target.constBegin(); it != target.constEnd(); ++it)
    {
        const Fixture *fx = m_doc->fixture(it.key().first);
        if (fx == nullptr || fx->universe() >= quint32(universes.size()))
            continue;
        const quint32 uni = fx->universe();
        QSharedPointer<GenericFader> fader = faderLocked(m_faders, universes[int(uni)], Universe::Auto);
        FadeChannel *fc = fader->getChannelFader(m_doc, universes[int(uni)], it.key().first, it.key().second);
        if (fc->universe() == Universe::invalid())
        {
            fader->remove(fc);
            continue;
        }
        if (it.value() == 0)
        {
            fader->remove(fc); // freigeben statt 0 halten (keine Verweise auf alte Kanäle behalten)
            continue;
        }
        fc->setStart(fc->current());
        fc->setTarget(it.value());
        fc->setReady(false);
        fc->setElapsed(0);
        written.insert(it.key());
    }
    m_written = written;
}
