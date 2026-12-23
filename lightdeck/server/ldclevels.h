/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldclevels.h – Helligkeits-Fader für Lampen und Gruppen (engine.level.set)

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

#ifndef LDCLEVELS_H
#define LDCLEVELS_H

#include <QHash>
#include <QSet>
#include <QMutex>
#include <QSharedPointer>
#include <QStringList>
#include <QPointer>

#include "dmxsource.h"
#include "universe.h"
#include "scenevalue.h"

class Doc;
class GenericFader;

/**
 * Helligkeit bestimmter Lampen, wie ein Fader der Virtual Console im Modus „Level“: je Schlüssel (z. B. ein Fader im Layout)
 * eine Liste von Lampen und ein Wert 0–255. Geschrieben werden die Dimmer-Kanäle, bei Lampen ohne Dimmer die Farbkanäle.
 * Mehrere Schlüssel auf derselben Lampe: der höchste Wert gilt (HTP). Wert 0 gibt die Kanäle wieder frei.
 *
 * setLevel() läuft im Hauptthread, writeDMX() im MasterTimer-Thread; beides ist über einen Mutex getrennt.
 */
class LdcLevels final : public DMXSource
{
public:
    explicit LdcLevels(Doc *doc);
    ~LdcLevels() override;

    /** Wert für einen Schlüssel setzen (0 = frei); Lampen-IDs aus dem Projekt */
    void setLevel(const QString &key, const QList<quint32> &fixtures, uchar value);
    QHash<QString, int> levels() const;
    /** alle Werte verwerfen – vor dem Leeren des Projekts aufrufen (Doc::clearing) */
    void clear();
    /** ein Gerät wird gelöscht (Doc::fixtureRemoved, vor dem Löschen): seine Kanäle freigeben */
    void releaseFixture(quint32 id);

    void writeDMX(MasterTimer *timer, QList<Universe *> universes) override;

    /** Intensität einer Funktion (0–1) wie ein VC-Fader „Playback“. Angewandt wird im MasterTimer-Thread, weil dort auch
     *  ChaserRunner und postRun die Attribut-Overrides der Funktionen ändern (Function hat dafür keinen Mutex). */
    void setFunctionIntensity(quint32 function, qreal value);
    /** alle Intensitäten verwerfen (Projekt geleert) */
    void clearFunctionIntensities();

    /** Werte, die laufende Szenen übersteuern (Schnellzugriff „Gruppe blau“), je Schlüssel; leere Liste = freigeben.
     *  Wie ein VC-Fader im Übersteuern-Modus: eigener Fader mit Vorrang Override, Kanäle mit Flag Override.
     *  LightDeck Console: bei Überschneidung gilt die zuletzt berührte Übersteuerung (LTP); touch = false behält die Reihenfolge. */
    void setOverride(const QString &key, const QList<SceneValue> &values, bool touch = true);
    QStringList overrideKeys() const;
    /** LightDeck Console: Reihenfolge der letzten Berührung (größer = später, 0 = gibt es nicht) */
    quint64 overrideSeq(const QString &key) const;
    /** LightDeck Console: Werte einer Übersteuerung (leer, wenn es sie nicht gibt) */
    QList<SceneValue> overrideValues(const QString &key) const;

    /** Kanäle, die die Helligkeit einer Lampe bestimmen */
    static QList<SceneValue> intensityChannels(Doc *doc, quint32 fixture);

private:
    /** Fader zum Löschen vormerken (die Universes entfernen sie im eigenen Thread). Nötig, weil FadeChannel einen Zeiger
     *  auf die Kanaldefinition hält – bei Generic-Geräten gehört sie dem Gerät und wird mit ihm gelöscht. Mutex gehalten. */
    void dropFadersLocked();
    /** Fader von Universes verwerfen, die es nicht mehr gibt (letztes Universe entfernt und neu angelegt);
     *  bei geänderter Anzahl alle Werte neu schreiben. Mutex gehalten. */
    void dropStaleFadersLocked(const QList<Universe *> &universes);
    /** Fader dieser Art für ein Universe, bei Bedarf angefordert. Mutex gehalten. */
    QSharedPointer<GenericFader> faderLocked(QHash<quint32, QSharedPointer<GenericFader>> &faders, Universe *universe,
                                             Universe::FaderPriority priority);
    void writeOverridesLocked(const QList<Universe *> &universes);
    quint32 universeOf(quint32 fixture, quint32 channel) const;
    struct Entry { QList<SceneValue> channels; uchar value = 0; };
    QPointer<Doc> m_doc;   ///< beim Beenden ist das Dokument evtl. schon gelöscht (siehe Destruktor)
    mutable QMutex m_mutex;
    QHash<QString, Entry> m_entries;
    QSet<QPair<quint32, quint32>> m_written;                   ///< zuletzt geschriebene Kanäle (Gerät, Kanal)
    QHash<quint32, QSharedPointer<GenericFader>> m_faders;    ///< je Universe
    QHash<quint32, qreal> m_fnIntensity;                      ///< Funktion → gewünschte Intensität
    QHash<quint32, int> m_fnOverride;                         ///< Funktion → Override-ID (nur im MasterTimer-Thread)
    QHash<QString, QList<SceneValue>> m_overrides;            ///< Schlüssel → übersteuerte Kanäle
    QHash<QString, quint64> m_ovSeq;                          ///< Schlüssel → letzte Berührung (LTP)
    quint64 m_ovCounter = 0;
    QSet<QPair<quint32, quint32>> m_ovWritten;                ///< zuletzt übersteuerte Kanäle
    QHash<quint32, QSharedPointer<GenericFader>> m_ovFaders;  ///< je Universe, Vorrang Override
    QHash<quint32, QPointer<Universe>> m_faderUniverses;      ///< Universe-Objekt, an dem die Fader hängen (wird beim Löschen null)
    int m_universeCount = 0;                                  ///< Anzahl Universes beim letzten Durchlauf
    bool m_ovDirty = false;
    bool m_dirty = false;
};

#endif // LDCLEVELS_H
