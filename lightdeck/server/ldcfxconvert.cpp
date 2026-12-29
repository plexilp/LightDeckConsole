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
#include <memory>
#include <QVector>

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

/** einmal je Paar vorberechnet: Kanäle, Köpfe, Kandidaten je Ziel-Kanal (feindliche Vorlagen: viele Schritte × 512 Kanäle) */
struct Plan::Data
{
    QList<Ch> src, tgt;
    quint32 fromId = 0, toId = 0;
    int srcHeads = 1, tgtHeads = 1;
    QVector<QVector<int>> cand;            ///< Ziel-Kanal → Quell-Kanäle gleicher Bedeutung am entsprechenden Kopf
    QVector<QVector<int>> candAny;         ///< Dimmer/Pan/Tilt: gleiche Bedeutung an irgendeinem Kopf
    QVector<QVector<int>> srcHead, tgtHead;   ///< Kopf → Kanäle
    bool tgtHasDimmer = false, srcHasDimmer = false;
};

Plan::Plan(const Fixture *from, const Fixture *to)
{
    auto d = std::make_shared<Data>();
    if (from && to)
    {
        d->src = channelsOf(from);
        d->tgt = channelsOf(to);
        d->fromId = from->id();
        d->toId = to->id();
    }
    d->srcHeads = qBound(1, headCount(d->src), 512);
    d->tgtHeads = qBound(1, headCount(d->tgt), 512);
    d->srcHead.resize(d->srcHeads);
    d->tgtHead.resize(d->tgtHeads);
    QHash<QString, QVector<int>> srcByKey, srcByKind;   // "Bedeutung|fein|Kopf" bzw. "Bedeutung|fein" → Quell-Kanäle
    for (const Ch &s : d->src)
    {
        d->srcHead[qBound(0, s.head, d->srcHeads - 1)].append(s.index);
        d->srcHasDimmer = d->srcHasDimmer || s.kind == QLatin1String("dimmer");
        if (s.kind.isEmpty())
            continue;
        srcByKey[s.kind + QLatin1Char('|') + QString::number(s.fine) + QLatin1Char('|') + QString::number(s.head)].append(s.index);
        srcByKind[s.kind + QLatin1Char('|') + QString::number(s.fine)].append(s.index);
    }
    d->cand.resize(d->tgt.size());
    d->candAny.resize(d->tgt.size());
    for (const Ch &t : d->tgt)
    {
        d->tgtHead[qBound(0, t.head, d->tgtHeads - 1)].append(t.index);
        d->tgtHasDimmer = d->tgtHasDimmer || t.kind == QLatin1String("dimmer");
        if (t.kind.isEmpty())
            continue;
        const int sh = t.head % d->srcHeads;
        d->cand[t.index] = srcByKey.value(t.kind + QLatin1Char('|') + QString::number(t.fine) + QLatin1Char('|') + QString::number(sh));
        if (t.kind == QLatin1String("dimmer") || t.kind == QLatin1String("pan") || t.kind == QLatin1String("tilt"))
            d->candAny[t.index] = srcByKind.value(t.kind + QLatin1Char('|') + QString::number(t.fine));
    }
    m = d;
}

QList<SceneValue> Plan::convert(const QList<SceneValue> &values) const
{
    QList<SceneValue> out;
    const Data &d = *m;
    if (d.tgt.isEmpty() || d.src.isEmpty())
        return out;
    const QList<Ch> &src = d.src, &tgt = d.tgt;
    QVector<int> in(src.size(), -1);   // Kanal der alten Lampe → Wert (-1 = keiner)
    bool any = false;
    for (const SceneValue &v : values)
        if (v.fxi == d.fromId && int(v.channel) < src.size())
        {
            in[int(v.channel)] = v.value;
            any = true;
        }
    if (!any)
        return out;
    QVector<int> res(tgt.size(), -1);  // Kanal der neuen Lampe → Wert
    // 1. gleiche Bedeutung (Kopf der neuen Lampe ← entsprechender Kopf der alten), sonst Dimmer/Pan/Tilt von irgendeinem Kopf
    for (int t = 0; t < tgt.size(); t++)
    {
        for (int s : d.cand.at(t))
            if (in.at(s) >= 0)
            {
                res[t] = in.at(s);
                break;
            }
        if (res.at(t) < 0)
            for (int s : d.candAny.at(t))
                if (in.at(s) >= 0)
                {
                    res[t] = in.at(s);
                    break;
                }
    }
    int srcDimmer = -1;
    bool anyLight = false;
    for (const Ch &s : src)
    {
        const int v = in.at(s.index);
        if (v < 0 || s.fine)
            continue;
        if (s.kind == QLatin1String("dimmer"))
            srcDimmer = qMax(srcDimmer, v);
        else if (v > 0 && (s.kind == "red" || s.kind == "green" || s.kind == "blue" || s.kind == "white" || s.kind == "amber" || s.kind == "uv"))
            anyLight = true;
    }
    anyLight = anyLight || srcDimmer > 0;
    // 2. Farbe je Kopf umrechnen, wenn die neue Lampe die Farbart der alten nicht hat
    for (int th = 0; th < d.tgtHeads; th++)
    {
        const QVector<int> &tch = d.tgtHead.at(th), &sch = d.srcHead.at(th % d.srcHeads);
        bool tgtColourSet = false, tgtHasColour = false;
        bool rgbT = false, cmyT = false, whiteT = false, wheelT = false;
        for (int t : tch)
        {
            const Ch &c = tgt.at(t);
            if (isColourKind(c.kind))
            {
                tgtHasColour = true;
                tgtColourSet = tgtColourSet || res.at(t) >= 0;
            }
            if (!c.fine)
            {
                rgbT = rgbT || c.kind == "red" || c.kind == "green" || c.kind == "blue";
                cmyT = cmyT || c.kind == "cyan" || c.kind == "magenta" || c.kind == "yellow";
                whiteT = whiteT || c.kind == "white";
                wheelT = wheelT || c.kind == "wheel";
            }
        }
        if (!tgtHasColour || tgtColourSet)
            continue;
        // Farbe der alten Lampe an diesem Kopf
        Rgb c;
        bool srcHasColour = false;
        for (int si : sch)
        {
            const Ch &s = src.at(si);
            if (s.fine || !isColourKind(s.kind))
                continue;
            srcHasColour = true;
            const int v = in.at(si);
            if (v < 0)
                continue;
            c.any = true;
            if (s.kind == "red") c.r = qMax(c.r, v);
            else if (s.kind == "green") c.g = qMax(c.g, v);
            else if (s.kind == "blue") c.b = qMax(c.b, v);
            else if (s.kind == "white") { c.r = qMax(c.r, v); c.g = qMax(c.g, v); c.b = qMax(c.b, v); }
            else if (s.kind == "amber") { c.r = qMax(c.r, v); c.g = qMax(c.g, v * 126 / 255); }
            else if (s.kind == "wheel")
            {
                const QColor wc = wheelColour(s.ch, uchar(v));
                const QColor col = wc.isValid() ? wc : QColor(Qt::white);   // unbekannte Farbe: wie offen (weiß)
                c.r = qMax(c.r, col.red()); c.g = qMax(c.g, col.green()); c.b = qMax(c.b, col.blue());
            }
        }
        for (int si : sch)   // CMY: subtraktiv
        {
            const Ch &s = src.at(si);
            const int v = in.at(si);
            if (s.fine || v < 0 || (s.kind != "cyan" && s.kind != "magenta" && s.kind != "yellow"))
                continue;
            if (!c.any)
                c = Rgb{ 255, 255, 255, true };
            if (s.kind == "cyan") c.r = qMin(c.r, 255 - v);
            else if (s.kind == "magenta") c.g = qMin(c.g, 255 - v);
            else c.b = qMin(c.b, 255 - v);
            srcHasColour = true;
        }
        if (!srcHasColour)
        {
            // alte Lampe ohne Farbe (nur Dimmer): neue Farblampe weiß leuchten lassen
            if (srcDimmer <= 0)
                continue;
            c = Rgb{ 255, 255, 255, true };
        }
        if (!c.any)
            continue;
        for (int t : tch)
        {
            const Ch &tc = tgt.at(t);
            if (tc.fine)
                continue;
            int v = -1;
            if (rgbT)
                v = tc.kind == "red" ? c.r : tc.kind == "green" ? c.g : tc.kind == "blue" ? c.b : -1;
            else if (cmyT)
                v = tc.kind == "cyan" ? 255 - c.r : tc.kind == "magenta" ? 255 - c.g : tc.kind == "yellow" ? 255 - c.b : -1;
            else if (whiteT && tc.kind == "white")
                v = qMax(c.r, qMax(c.g, c.b));
            else if (wheelT && tc.kind == "wheel")
                v = nearestWheel(tc.ch, c.r, c.g, c.b);
            if (v >= 0)
                res[t] = v;
        }
    }
    // 3. Dimmer: nur die alte Lampe hat einen → in die Farben einrechnen; nur die neue → bei Licht öffnen
    for (int t = 0; t < tgt.size(); t++)
    {
        const QString &k = tgt.at(t).kind;
        if (res.at(t) < 0)
            continue;
        if (srcDimmer >= 0 && !d.tgtHasDimmer && (k == "red" || k == "green" || k == "blue" || k == "white" || k == "amber" || k == "uv"))
            res[t] = (res.at(t) * srcDimmer + 127) / 255;
        anyLight = anyLight || (res.at(t) > 0 && isColourKind(k));
    }
    if (anyLight && d.tgtHasDimmer && !d.srcHasDimmer)
        for (int t = 0; t < tgt.size(); t++)
            if (tgt.at(t).kind == QLatin1String("dimmer") && !tgt.at(t).fine && res.at(t) < 0)
                res[t] = 255;
    for (int t = 0; t < tgt.size(); t++)
        if (res.at(t) >= 0)
            out.append(SceneValue(d.toId, quint32(t), uchar(qBound(0, res.at(t), 255))));
    return out;
}

QList<SceneValue> convert(const QList<SceneValue> &values, const Fixture *from, const Fixture *to)
{
    return Plan(from, to).convert(values);
}

QJsonObject compare(const Fixture *from, const Fixture *to)
{
    return compare(from, to, caps(from), caps(to));
}

QJsonObject compare(const Fixture *from, const Fixture *to, const QStringList &a, const QStringList &b)
{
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
