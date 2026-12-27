/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomecolor.cpp – DMX-Werte (Dimmer, RGB, Farbtemperatur) → Farbe für Smart-Home-Lampen (CIE xy + Helligkeit)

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

#include <QtMath>

#include "smarthomecolor.h"

namespace
{
    double gammaExpand(double v)
    {
        return v > 0.04045 ? qPow((v + 0.055) / 1.055, 2.4) : v / 12.92;
    }

    int byteAt(const QByteArray &data, int address, int offset)
    {
        if (offset < 0)
            return -1;
        const int i = address + offset;
        return i >= 0 && i < data.size() ? int(uchar(data.at(i))) : 0;
    }
}

SmartHomeXyb SmartHomeColor::rgbToXyb(int r, int g, int b)
{
    SmartHomeXyb out;
    const int mx = qMax(r, qMax(g, b));
    if (mx <= 0)
        return out;
    const double R = gammaExpand(qBound(0, r, 255) / 255.0);
    const double G = gammaExpand(qBound(0, g, 255) / 255.0);
    const double B = gammaExpand(qBound(0, b, 255) / 255.0);
    // Wide-Gamut-RGB (D65) → XYZ, wie in „RGB to xy Color conversion“ von Philips Hue
    const double X = R * 0.664511 + G * 0.154324 + B * 0.162028;
    const double Y = R * 0.283881 + G * 0.668433 + B * 0.047685;
    const double Z = R * 0.000088 + G * 0.072310 + B * 0.986039;
    const double sum = X + Y + Z;
    if (sum <= 0.0)
        return out;
    out.x = X / sum;
    out.y = Y / sum;
    out.bri = qMin(1.0, mx / 255.0);
    return out;
}

SmartHomeXyb SmartHomeColor::kelvinToXy(double kelvin)
{
    const double T = qBound(1667.0, kelvin, 25000.0);
    const double T2 = T * T, T3 = T2 * T;
    double x;
    if (T <= 4000.0)
        x = -0.2661239e9 / T3 - 0.2343589e6 / T2 + 0.8776956e3 / T + 0.179910;
    else
        x = -3.0258469e9 / T3 + 2.1070379e6 / T2 + 0.2226347e3 / T + 0.240390;
    const double x2 = x * x, x3 = x2 * x;
    double y;
    if (T <= 2222.0)
        y = -1.1063814 * x3 - 1.34811020 * x2 + 2.18555832 * x - 0.20219683;
    else if (T <= 4000.0)
        y = -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867;
    else
        y = 3.0817580 * x3 - 5.87338670 * x2 + 3.75112997 * x - 0.37001483;
    SmartHomeXyb out;
    out.x = x;
    out.y = y;
    out.bri = 1.0;
    return out;
}

double SmartHomeColor::ctValueToKelvin(int value)
{
    return 2000.0 + (6500.0 - 2000.0) * qBound(0, value, 255) / 255.0;
}

SmartHomeXyb SmartHomeColor::slotColor(const SmartHomeSlot &slot, const QByteArray &data)
{
    const int dim = byteAt(data, slot.address, slot.dimmer);
    const int r = byteAt(data, slot.address, slot.red);
    const int g = byteAt(data, slot.address, slot.green);
    const int b = byteAt(data, slot.address, slot.blue);
    const int ct = byteAt(data, slot.address, slot.ct);
    const bool hasRgb = slot.red >= 0 || slot.green >= 0 || slot.blue >= 0;
    const double dimmer = dim < 0 ? 1.0 : dim / 255.0;

    if (hasRgb && qMax(r, qMax(g, b)) > 0)
    {
        SmartHomeXyb c = rgbToXyb(qMax(r, 0), qMax(g, 0), qMax(b, 0));
        c.bri *= dimmer;
        return c;
    }
    // Kopf einer Gradient-Leiste (RGB je Abschnitt, Helligkeit für alle, ohne Farbtemperatur): Schwarz = Abschnitt aus
    if (hasRgb && slot.ct < 0)
        return SmartHomeXyb();
    // Weiß: nur mit Dimmer-Kanal (eine Lampe nur aus RGB ist bei Schwarz aus)
    SmartHomeXyb w = kelvinToXy(ct >= 0 ? ctValueToKelvin(ct) : kDefaultKelvin);
    w.bri = dim < 0 ? 0.0 : dimmer;
    return w;
}

quint16 SmartHomeColor::to16(double v)
{
    return quint16(qRound(qBound(0.0, v, 1.0) * 65535.0));
}
