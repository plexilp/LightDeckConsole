/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcfxconvert.cpp – Szenenwerte einer Lampe für eine Lampe anderen Typs umrechnen (Vorlagen, Teil-Import)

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

#include <QColor>
#include <QHash>
#include <QSet>
#include <QJsonArray>
#include <algorithm>

#include "ldcfxconvert.h"
#include "fixture.h"
#include "qlcchannel.h"
#include "qlccapability.h"
#include "qlcfixturemode.h"
#include "qlcfixturedef.h"

namespace
{
struct Ch
{
    int index = 0;
    int head = 0;
    QString kind;          ///< Bedeutung, z. B. "red", "dimmer", "wheel"; leer = unbekannt
    bool fine = false;
    const QLCChannel *ch = nullptr;
};

QString kindOf(const QLCChannel *c)
{
    if (c == nullptr)
        return QString();
    switch (c->group())
    {
        case QLCChannel::Intensity:
            switch (c->colour())
            {
                case QLCChannel::Red: return QStringLiteral("red");
                case QLCChannel::Green: return QStringLiteral("green");
                case QLCChannel::Blue: return QStringLiteral("blue");
                case QLCChannel::Cyan: return QStringLiteral("cyan");
                case QLCChannel::Magenta: return QStringLiteral("magenta");
                case QLCChannel::Yellow: return QStringLiteral("yellow");
                case QLCChannel::White: return QStringLiteral("white");
                case QLCChannel::Amber: return QStringLiteral("amber");
                case QLCChannel::UV: return QStringLiteral("uv");
                case QLCChannel::Lime: return QStringLiteral("lime");
                case QLCChannel::Indigo: return QStringLiteral("indigo");
                default: break;
            }
            switch (c->preset())
            {
                case QLCChannel::IntensityHue: case QLCChannel::IntensityHueFine: return QStringLiteral("hue");
                case QLCChannel::IntensitySaturation: case QLCChannel::IntensitySaturationFine: return QStringLiteral("sat");
                default: return QStringLiteral("dimmer");
            }
        case QLCChannel::Colour:
            switch (c->preset())
            {
                case QLCChannel::ColorCTOMixer: case QLCChannel::ColorCTCMixer: case QLCChannel::ColorCTBMixer:
                    return QStringLiteral("ct");
                case QLCChannel::ColorMacro: return QStringLiteral("macro");
                default: return QStringLiteral("wheel");
            }
        case QLCChannel::Pan: return QStringLiteral("pan");
        case QLCChannel::Tilt: return QStringLiteral("tilt");
        case QLCChannel::Shutter: return QStringLiteral("shutter");
        case QLCChannel::Beam: return QStringLiteral("beam:") + c->name().toLower();
        case QLCChannel::Gobo: return QStringLiteral("gobo");
        case QLCChannel::Prism: return QStringLiteral("prism");
        default: return QString();
    }
}

QList<Ch> channelsOf(const Fixture *fx)
{
    QList<Ch> out;
    if (fx == nullptr)
        return out;
    const QLCFixtureMode *mode = fx->fixtureMode();
    for (quint32 i = 0; i < fx->channels() && i < 512; i++)
    {
        Ch c;
        c.index = int(i);
        c.ch = fx->channel(i);
        c.head = mode ? qMax(0, mode->headForChannel(i)) : 0;
        c.kind = kindOf(c.ch);
        c.fine = c.ch && c.ch->controlByte() != QLCChannel::MSB;
        out.append(c);
    }
    return out;
}

int headCount(const QList<Ch> &chs)
{
    int n = 1;
    for (const Ch &c : chs)
        n = qMax(n, c.head + 1);
    return n;
}

bool isColourKind(const QString &k)
{
    static const QSet<QString> kinds = { "red", "green", "blue", "cyan", "magenta", "yellow", "white", "amber", "lime", "indigo", "wheel", "hue" };
    return kinds.contains(k);
}

/** Farbe des Farbrads beim Wert v (aus der Gerätedatei), ungültig = unbekannt */
QColor wheelColour(const QLCChannel *c, uchar v)
{
    for (const QLCCapability *cap : c->capabilities())
        if (v >= cap->min() && v <= cap->max())
        {
            const QVariant r = cap->resource(0);
            if (r.userType() == QMetaType::QColor)
                return r.value<QColor>();
            const QString n = cap->name().toLower();
            if (n.contains("open") || n.contains("white") || n.contains("weiß"))
                return QColor(Qt::white);
            return QColor();
        }
    return QColor();
}

/** Wert des Farbrads mit der Farbe, die rgb am nächsten liegt (-1 = keine Farben in der Gerätedatei) */
int nearestWheel(const QLCChannel *c, int r, int g, int b)
{
    int best = -1;
    long bestD = 0;
    for (const QLCCapability *cap : c->capabilities())
    {
        const QVariant res = cap->resource(0);
        QColor col;
        if (res.userType() == QMetaType::QColor)
            col = res.value<QColor>();
        else if (cap->name().toLower().contains("open") || cap->name().toLower().contains("white"))
            col = QColor(Qt::white);
        if (!col.isValid())
            continue;
        const long d = long(col.red() - r) * (col.red() - r) + long(col.green() - g) * (col.green() - g) + long(col.blue() - b) * (col.blue() - b);
        if (best < 0 || d < bestD)
        {
            best = (cap->min() + cap->max()) / 2;
            bestD = d;
        }
    }
    return best;
}

struct Rgb
{
    int r = 0, g = 0, b = 0;
    bool any = false;
};
}

namespace LdcFxConvert
{

QStringList caps(const Fixture *fx)
{
    QSet<QString> set;
    for (const Ch &c : channelsOf(fx))
    {
        const QString k = c.kind;
        if (k.isEmpty() || c.fine)
            continue;
        if (k == "red" || k == "green" || k == "blue")
            set.insert("rgb");
        else if (k == "cyan" || k == "magenta" || k == "yellow")
            set.insert("cmy");
        else if (k.startsWith("beam:"))
            set.insert("beam");
        else if (k == "hue" || k == "sat")
            set.insert("rgb");
        else if (k != "macro" && k != "prism" && k != "lime" && k != "indigo")
            set.insert(k);
    }
    QStringList out = set.values();
    std::sort(out.begin(), out.end());
    return out;
}

QList<SceneValue> convert(const QList<SceneValue> &values, const Fixture *from, const Fixture *to)
{
    QList<SceneValue> out;
    if (from == nullptr || to == nullptr)
        return out;
    const QList<Ch> src = channelsOf(from), tgt = channelsOf(to);
    const int srcHeads = headCount(src);
    QHash<int, uchar> in;   // Kanal der alten Lampe → Wert
    for (const SceneValue &v : values)
        if (v.fxi == from->id() && int(v.channel) < src.size())
            in.insert(int(v.channel), v.value);
    if (in.isEmpty())
        return out;

    auto srcHeadFor = [&](int tHead) { return tHead % srcHeads; };
    QHash<int, uchar> res;   // Kanal der neuen Lampe → Wert
    // 1. gleiche Bedeutung (Kopf der neuen Lampe ← entsprechender Kopf der alten)
    for (const Ch &t : tgt)
    {
        if (t.kind.isEmpty())
            continue;
        const int sh = srcHeadFor(t.head);
        for (const Ch &s : src)
            if (s.kind == t.kind && s.fine == t.fine && s.head == sh && in.contains(s.index))
            {
                res.insert(t.index, in.value(s.index));
                break;
            }
    }
    // Pan/Tilt/Dimmer einer einköpfigen alten Lampe auch auf Kanäle ohne Kopf-Entsprechung (z. B. Haupt-Dimmer)
    for (const Ch &t : tgt)
        if (!res.contains(t.index) && !t.kind.isEmpty())
            for (const Ch &s : src)
                if (s.kind == t.kind && s.fine == t.fine && in.contains(s.index) && (t.kind == "dimmer" || t.kind == "pan" || t.kind == "tilt"))
                {
                    res.insert(t.index, in.value(s.index));
                    break;
                }

    // 2. Farbe je Kopf umrechnen, wenn die neue Lampe die Farbart der alten nicht hat
    QSet<QString> srcKinds, tgtKinds;
    for (const Ch &s : src)
        srcKinds.insert(s.kind);
    for (const Ch &t : tgt)
        tgtKinds.insert(t.kind);
    int srcDimmer = -1;
    for (const Ch &s : src)
        if (s.kind == "dimmer" && !s.fine && in.contains(s.index))
            srcDimmer = qMax(srcDimmer, int(in.value(s.index)));
    const bool tgtHasDimmer = tgtKinds.contains("dimmer");
    bool anyLight = srcDimmer > 0;
    const int tgtHeads = headCount(tgt);
    for (int th = 0; th < tgtHeads; th++)
    {
        const int sh = srcHeadFor(th);
        // schon Farbe bekommen?
        bool tgtColourSet = false, tgtHasColour = false;
        for (const Ch &t : tgt)
            if (t.head == th && isColourKind(t.kind))
            {
                tgtHasColour = true;
                tgtColourSet = tgtColourSet || res.contains(t.index);
            }
        // Farbe der alten Lampe an diesem Kopf
        Rgb c;
        bool srcHasColour = false;
        for (const Ch &s : src)
        {
            if (s.head != sh || s.fine || !isColourKind(s.kind))
                continue;
            srcHasColour = true;
            if (!in.contains(s.index))
                continue;
            const int v = in.value(s.index);
            c.any = true;
            if (s.kind == "red") c.r = qMax(c.r, v);
            else if (s.kind == "green") c.g = qMax(c.g, v);
            else if (s.kind == "blue") c.b = qMax(c.b, v);
            else if (s.kind == "white") { c.r = qMax(c.r, v); c.g = qMax(c.g, v); c.b = qMax(c.b, v); }
            else if (s.kind == "amber") { c.r = qMax(c.r, v); c.g = qMax(c.g, v * 126 / 255); }
            else if (s.kind == "wheel")
            {
                const QColor wc = wheelColour(s.ch, uchar(v));
                if (wc.isValid())
                {
                    c.r = qMax(c.r, wc.red()); c.g = qMax(c.g, wc.green()); c.b = qMax(c.b, wc.blue());
                }
                else
                    c.any = false;
            }
        }
        for (const Ch &s : src)   // CMY: subtraktiv
            if (s.head == sh && !s.fine && in.contains(s.index) && (s.kind == "cyan" || s.kind == "magenta" || s.kind == "yellow"))
            {
                if (!c.any)
                    c = Rgb{ 255, 255, 255, true };
                const int v = in.value(s.index);
                if (s.kind == "cyan") c.r = qMin(c.r, 255 - v);
                else if (s.kind == "magenta") c.g = qMin(c.g, 255 - v);
                else c.b = qMin(c.b, 255 - v);
                srcHasColour = true;
            }
        if (!tgtHasColour || tgtColourSet)
            continue;
        if (!srcHasColour)
        {
            // alte Lampe ohne Farbe (nur Dimmer): neue Farblampe weiß leuchten lassen
            if (srcDimmer <= 0)
                continue;
            c = Rgb{ 255, 255, 255, true };
        }
        if (!c.any)
            continue;
        bool rgbT = false, cmyT = false, whiteT = false, wheelT = false;
        for (const Ch &t : tgt)
            if (t.head == th && !t.fine)
            {
                rgbT = rgbT || t.kind == "red" || t.kind == "green" || t.kind == "blue";
                cmyT = cmyT || t.kind == "cyan" || t.kind == "magenta" || t.kind == "yellow";
                whiteT = whiteT || t.kind == "white";
                wheelT = wheelT || t.kind == "wheel";
            }
        for (const Ch &t : tgt)
        {
            if (t.head != th || t.fine)
                continue;
            int v = -1;
            if (rgbT)
            {
                if (t.kind == "red") v = c.r;
                else if (t.kind == "green") v = c.g;
                else if (t.kind == "blue") v = c.b;
            }
            else if (cmyT)
            {
                if (t.kind == "cyan") v = 255 - c.r;
                else if (t.kind == "magenta") v = 255 - c.g;
                else if (t.kind == "yellow") v = 255 - c.b;
            }
            else if (whiteT && t.kind == "white")
                v = qMax(c.r, qMax(c.g, c.b));
            else if (wheelT && t.kind == "wheel")
                v = nearestWheel(t.ch, c.r, c.g, c.b);
            if (v >= 0)
                res.insert(t.index, uchar(v));
        }
    }

    // 3. Dimmer: nur die alte Lampe hat einen → in die Farben einrechnen; nur die neue → bei Licht öffnen
    if (srcDimmer >= 0 && !tgtHasDimmer)
        for (const Ch &t : tgt)
            if (res.contains(t.index) && (t.kind == "red" || t.kind == "green" || t.kind == "blue" || t.kind == "white"
                                          || t.kind == "amber" || t.kind == "uv"))
                res[t.index] = uchar((int(res.value(t.index)) * srcDimmer + 127) / 255);
    for (const Ch &s : src)
        if (in.value(s.index) > 0 && !s.fine && (s.kind == "red" || s.kind == "green" || s.kind == "blue" || s.kind == "white"
                                                  || s.kind == "amber" || s.kind == "uv"))
            anyLight = true;
    for (auto it = res.constBegin(); it != res.constEnd() && !anyLight; ++it)
        anyLight = it.value() > 0 && isColourKind(tgt.at(it.key()).kind);
    if (anyLight && tgtHasDimmer && !srcKinds.contains("dimmer"))
        for (const Ch &t : tgt)
            if (t.kind == "dimmer" && !t.fine && !res.contains(t.index))
                res.insert(t.index, 255);

    for (auto it = res.constBegin(); it != res.constEnd(); ++it)
        out.append(SceneValue(to->id(), quint32(it.key()), it.value()));
    std::sort(out.begin(), out.end());
    return out;
}

QJsonObject compare(const Fixture *from, const Fixture *to)
{
    const QStringList a = caps(from), b = caps(to);
    static const QSet<QString> colour = { "rgb", "cmy", "white", "wheel", "amber" };
    bool aColour = false, bColour = false, direct = false;
    for (const QString &k : a)
        aColour = aColour || colour.contains(k);
    for (const QString &k : b)
        bColour = bColour || colour.contains(k);
    QJsonArray missing;
    int score = 0;
    for (const QString &k : a)
    {
        if (b.contains(k))
        {
            score += colour.contains(k) || k == "dimmer" ? 3 : 1;
            direct = direct || colour.contains(k);
        }
        else if (!(colour.contains(k) && bColour))
            missing.append(k);
    }
    const bool lightOnly = !aColour && a.contains("dimmer");
    const bool compatible = (aColour && bColour) || (lightOnly && (bColour || b.contains("dimmer")))
                            || (!aColour && !a.contains("dimmer") && score > 0);
    const bool same = from && to && from->fixtureDef() && to->fixtureDef() && from->fixtureMode() && to->fixtureMode()
                      && from->fixtureDef()->manufacturer() == to->fixtureDef()->manufacturer()
                      && from->fixtureDef()->model() == to->fixtureDef()->model()
                      && from->fixtureMode()->name() == to->fixtureMode()->name() && from->channels() == to->channels();
    return QJsonObject{ { "score", score + (same ? 100 : 0) }, { "same", same }, { "compatible", same || compatible },
                        { "missing", missing },
                        { "colour", !aColour || !bColour ? QString() : direct ? QStringLiteral("direct") : QStringLiteral("converted") } };
}

}
