/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomebackend.h – Schnittstelle für ein Smart-Home-System im Ausgang „Smart Home“ (Hue; später z. B. Zigbee2MQTT)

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

#ifndef SMARTHOMEBACKEND_H
#define SMARTHOMEBACKEND_H

#include <QVariantMap>
#include <QObject>
#include <QMap>

#include "smarthomecolor.h"

/**
 * Ein Smart-Home-System (je System eine Ausgangs-Leitung des Plugins).
 *
 * Das Plugin übernimmt das, was für alle Systeme gleich ist: Werte des Universe → Farbe je Lampe (SmartHomeColor),
 * „ist etwas an?“, Nachlaufzeit und Freigeben von Hand. Das System kümmert sich nur um Einrichten (Suchen, Koppeln …),
 * um das Übernehmen/Freigeben der Lampen und um das Senden – mit seiner eigenen Höchstrate.
 *
 * Wichtig: status() und command() liefern nie Schlüssel/Passwörter (sie gehen bis in den Browser).
 */
class SmartHomeBackend : public QObject
{
    Q_OBJECT

public:
    explicit SmartHomeBackend(QObject *parent = nullptr) : QObject(parent) { }
    virtual ~SmartHomeBackend() { }

    /** kurze Kennung, z. B. "hue" */
    virtual QString id() const = 0;
    /** Name der Ausgangs-Leitung, z. B. "Philips Hue" */
    virtual QString name() const = 0;

    /** Zustand für Oberfläche und API (ohne Schlüssel) */
    virtual QVariantMap status() const = 0;
    /** Einrichten: z. B. "discover", "pair", "forget", "areas", "area". Antwort ohne Schlüssel; unbekannt → { error: "unknown" } */
    virtual QVariantMap command(const QString &cmd, const QVariantMap &params) = 0;

    /** so weit eingerichtet, dass Licht gesendet werden kann */
    virtual bool isReady() const = 0;
    /** Lampen übernehmen (z. B. Hue-Stream starten). Läuft asynchron; mehrfacher Aufruf schadet nicht. */
    virtual void acquire() = 0;
    /** Lampen freigeben (Stream beenden) – danach gehören sie wieder der App des Herstellers */
    virtual void release() = 0;
    /** übernimmt die Lampen gerade (startet, läuft oder versucht es erneut) */
    virtual bool isAcquired() const = 0;

    /** Lampen, die das System kennt (bei Hue: Kanäle des Entertainment-Bereichs): [{ lamp, name }] */
    virtual QVariantList lamps() const = 0;

    /**
     * Aktuelle Farbe je Lampe (Schlüssel = "lamp" aus lamps()), aufgerufen im festen Takt des Plugins.
     * Das System entscheidet selbst, was es sendet (nur Änderungen, gleichmäßiger Stream …).
     */
    virtual void setColors(const QMap<int, SmartHomeXyb> &colors) = 0;

signals:
    /** status() hat sich geändert */
    void changed();
};

#endif // SMARTHOMEBACKEND_H
