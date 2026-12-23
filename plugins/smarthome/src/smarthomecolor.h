/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomecolor.h – DMX-Werte (Dimmer, RGB, Farbtemperatur) → Farbe für Smart-Home-Lampen (CIE xy + Helligkeit)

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

#ifndef SMARTHOMECOLOR_H
#define SMARTHOMECOLOR_H

#include <QByteArray>
#include <QtGlobal>

/** Farbe einer Lampe: Farbort (CIE 1931 x/y) und Helligkeit 0…1 (0 = aus) */
struct SmartHomeXyb
{
    double x = 0.3127;   ///< Weißpunkt D65, solange nichts gesetzt ist
    double y = 0.3290;
    double bri = 0.0;

    bool operator==(const SmartHomeXyb &o) const
    {
        return qFuzzyCompare(1.0 + x, 1.0 + o.x) && qFuzzyCompare(1.0 + y, 1.0 + o.y) && qFuzzyCompare(1.0 + bri, 1.0 + o.bri);
    }
    bool operator!=(const SmartHomeXyb &o) const { return !(*this == o); }
};

/**
 * Wo eine Lampe im Universe liegt: Startadresse (0-basiert) und Lage der Kanäle relativ dazu (-1 = gibt es nicht).
 * Kommt vom LightDeck-Server (Gerät im Smart-Home-Universe) – so passt jeder Modus des Gerätetyps.
 */
struct SmartHomeSlot
{
    quint32 universe = 0;
    int address = 0;
    int dimmer = -1, red = -1, green = -1, blue = -1, ct = -1;
    int lamp = -1;      ///< Lampe beim Smart-Home-System (bei Hue: Kanal im Entertainment-Bereich)
};

namespace SmartHomeColor
{
    /** sRGB 0…255 → xy (Gamma wie in der Hue-Dokumentation, Wide-Gamut-Matrix D65); bri = hellster Anteil (0…1) */
    SmartHomeXyb rgbToXyb(int r, int g, int b);

    /** Farbtemperatur in Kelvin → xy auf der Planck-Kurve (Kim et al. 2002, 1667–25000 K); bri = 1 */
    SmartHomeXyb kelvinToXy(double kelvin);

    /** Wert des Kanals „Farbtemperatur“ 0…255 → Kelvin: 0 = warm (2000 K), 255 = kalt (6500 K), wie die Hue-Lampen */
    double ctValueToKelvin(int value);

    /** Farbtemperatur ohne eigenen Kanal (Modus „nur Helligkeit“): warmweiß */
    constexpr double kDefaultKelvin = 2700.0;

    /**
     * Farbe einer Lampe aus den 512 Werten des Universe:
     * - RGB nicht schwarz → diese Farbe, Helligkeit × Dimmer;
     * - sonst Weiß in der Farbtemperatur (Kanal oder 2700 K), Helligkeit = Dimmer;
     * - ohne Dimmer-Kanal bestimmt nur RGB die Helligkeit.
     */
    SmartHomeXyb slotColor(const SmartHomeSlot &slot, const QByteArray &data);

    /** 0…1 → 0…65535 (Hue-Stream: 16 Bit je Wert) */
    quint16 to16(double v);
}

#endif // SMARTHOMECOLOR_H
