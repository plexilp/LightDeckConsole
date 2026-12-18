/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp_tools.cpp – MCP: Werkzeuge zum Lesen (Stufe M1) und Umrechnen von DMX-Werten in verständliche Werte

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
#include <QFileInfo>
#include <QJsonDocument>
#include <QMap>
#include <QRegularExpression>
#include <cmath>

#include "ldcmcp.h"
#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "function.h"
#include "scene.h"
#include "chaser.h"
#include "qlcchannel.h"
#include "qlccapability.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"
#include "qlcfixturehead.h"
#include "qlcphysical.h"

/*
 * Rollen der Kanäle wie in der Weboberfläche (lightdeck/web/sim/qxf.js, channelRole): red, green, blue, white, amber, uv, lime,
 * cyan, magenta, yellow, dimmer, pan, panFine, tilt, tiltFine, ptSpeed, colorWheel, gobo, zoom, focus, strobe, prism, cct, other.
 */
static QString chanRole(const QLCChannel *ch)
{
    if (ch == nullptr)
        return "other";
    switch (ch->preset())
    {
        case QLCChannel::IntensityMasterDimmer: case QLCChannel::IntensityDimmer: return "dimmer";
        case QLCChannel::IntensityRed: return "red";
        case QLCChannel::IntensityGreen: return "green";
        case QLCChannel::IntensityBlue: return "blue";
        case QLCChannel::IntensityWhite: return "white";
        case QLCChannel::IntensityAmber: return "amber";
        case QLCChannel::IntensityUV: case QLCChannel::IntensityIndigo: return "uv";
        case QLCChannel::IntensityLime: return "lime";
        case QLCChannel::IntensityCyan: return "cyan";
        case QLCChannel::IntensityMagenta: return "magenta";
        case QLCChannel::IntensityYellow: return "yellow";
        case QLCChannel::PositionPan: return "pan";
        case QLCChannel::PositionPanFine: return "panFine";
        case QLCChannel::PositionTilt: return "tilt";
        case QLCChannel::PositionTiltFine: return "tiltFine";
        case QLCChannel::SpeedPanTiltSlowFast: case QLCChannel::SpeedPanTiltFastSlow: return "ptSpeed";
        case QLCChannel::ColorWheel: case QLCChannel::ColorMacro: return "colorWheel";
        case QLCChannel::GoboWheel: return "gobo";
        case QLCChannel::BeamZoomSmallBig: case QLCChannel::BeamZoomBigSmall: return "zoom";
        case QLCChannel::BeamFocusNearFar: case QLCChannel::BeamFocusFarNear: return "focus";
        case QLCChannel::ShutterStrobeSlowFast: case QLCChannel::ShutterStrobeFastSlow: return "strobe";
        case QLCChannel::PrismRotationSlowFast: case QLCChannel::PrismRotationFastSlow: return "prism";
        case QLCChannel::ColorCTOMixer: case QLCChannel::ColorCTCMixer: case QLCChannel::ColorCTBMixer: return "cct";
        case QLCChannel::Custom: break;
        default: return "other";   // Fine-Kanäle, Iris, Index …
    }
    const QString n = ch->name().toLower();
    const bool fine = ch->controlByte() == QLCChannel::LSB || n.contains("fine");
    static const QList<QPair<QLCChannel::PrimaryColour, QString>> colours = {
        { QLCChannel::Red, "red" }, { QLCChannel::Green, "green" }, { QLCChannel::Blue, "blue" }, { QLCChannel::White, "white" },
        { QLCChannel::Amber, "amber" }, { QLCChannel::UV, "uv" }, { QLCChannel::Indigo, "uv" }, { QLCChannel::Lime, "lime" },
        { QLCChannel::Cyan, "cyan" }, { QLCChannel::Magenta, "magenta" }, { QLCChannel::Yellow, "yellow" } };
    static const QStringList names = { "red", "green", "blue", "white", "amber", "uv", "lime", "cyan", "magenta", "yellow" };
    switch (ch->group())
    {
        case QLCChannel::Intensity:
            if (fine)
                return "other";
            for (const auto &c : colours)
                if (ch->colour() == c.first)
                    return c.second;
            for (const QString &c : names)
                if (n.contains(c))
                    return c;
            if (n.contains("indigo"))
                return "uv";
            return "dimmer";
        case QLCChannel::Pan: return fine ? "panFine" : "pan";
        case QLCChannel::Tilt: return fine ? "tiltFine" : "tilt";
        default: break;
    }
    static const QRegularExpression cctRx("farbtemp|colou?r ?temp|\\bcct\\b|\\bct[cob]\\b|kelvin");
    if (cctRx.match(n).hasMatch())
        return fine ? "other" : "cct";
    switch (ch->group())
    {
        case QLCChannel::Colour: return fine ? "other" : "colorWheel";
        case QLCChannel::Gobo: return fine ? "other" : "gobo";
        case QLCChannel::Shutter: return n.contains("iris") ? "other" : "strobe";
        case QLCChannel::Speed:
        {
            static const QRegularExpression ptRx("pan|tilt|p/t|move");
            return ptRx.match(n).hasMatch() ? "ptSpeed" : "other";
        }
        case QLCChannel::Prism: return "prism";
        case QLCChannel::Beam: return n.contains("zoom") ? "zoom" : n.contains("focus") ? "focus" : "other";
        default: break;
    }
    if (n.contains("pan")) return fine ? "panFine" : "pan";
    if (n.contains("tilt")) return fine ? "tiltFine" : "tilt";
    if (n.contains("dimmer") || n.contains("intensity")) return fine ? "other" : "dimmer";
    if (n.contains("strobe") || n.contains("shutter")) return "strobe";
    if (n.contains("zoom")) return "zoom";
    return "other";
}

/** für ldcmcp_core.cpp (Lampen für den gemeinsamen JS-Kern) */
QString ldcMcpChanRole(const QLCChannel *ch) { return chanRole(ch); }

/** Kanal → Kopf (1…n) bei Lampen mit mehreren Köpfen, sonst 0 */
static QHash<quint32, int> headOf(const Fixture *fx)
{
    QHash<quint32, int> out;
    const QLCFixtureMode *mode = fx->fixtureMode();
    if (mode == nullptr || mode->heads().size() < 2)
        return out;
    for (int h = 0; h < mode->heads().size(); h++)
        for (quint32 ch : mode->heads().at(h).channels())
            out.insert(ch, h + 1);
    return out;
}

static int pct(int v) { return v < 0 ? -1 : int(std::lround(v / 2.55)); }
static QString hex2(int r, int g, int b) { return QColor(qBound(0, r, 255), qBound(0, g, 255), qBound(0, b, 255)).name(); }

/** Farbe eines Bereichs (Farbrad, Farbmakro) aus der Gerätedefinition */
static QString capColor(const QLCCapability *cap)
{
    if (cap == nullptr)
        return QString();
    const QVariant r = cap->resource(0);
    if (r.canConvert<QColor>() && r.value<QColor>().isValid() && r.userType() == QMetaType::QColor)
        return r.value<QColor>().name();
    return QString();
}

static QLCPhysical physicalOf(const Fixture *fx)
{
    if (fx->fixtureMode())
        return fx->fixtureMode()->physical();
    if (fx->fixtureDef())
        return fx->fixtureDef()->physical();
    return QLCPhysical();
}

static QString fid(quint32 id) { return QString::number(id); }

static QString fold(const QString &s) { return s.simplified().toLower(); }

/*********************************************************************
 * Umrechnen
 *********************************************************************/

QJsonObject LdcMcp::fixturePlace(const Fixture *fx) const
{
    const QJsonObject sim = LdcProjectData::forDoc(m_doc)->value("simulator").toObject();
    const QJsonObject f = sim.value("fixtures").toObject().value(fid(fx->id())).toObject();
    if (!f.contains("x") && !f.contains("z"))
        return QJsonObject();
    const QJsonObject venue = sim.value("venue").toObject();
    const double w = venue.value("width").toDouble(14), d = venue.value("depth").toDouble(8);
    const double x = f.value("x").toDouble(0), y = f.value("y").toDouble(5.5), z = f.value("z").toDouble(2);
    const QString side = x < -w * 0.15 ? "left" : x > w * 0.15 ? "right" : "centre";
    const QString depth = z < d / 3 ? "front (stage/altar side)" : z > d * 2 / 3 ? "back (audience side)" : "middle";
    const QString mount = f.value("mount").toString("truss") == "floor" ? "standing on the floor" : "hanging (truss/ceiling)";
    auto r1 = [](double v) { return std::round(v * 10) / 10; };
    return QJsonObject{ { "x", r1(x) }, { "y", r1(y) }, { "z", r1(z) },
                        { "words", QString("%1, %2, %3 m high, %4").arg(side, depth).arg(r1(y)).arg(mount) } };
}

QJsonObject LdcMcp::fixtureCaps(const Fixture *fx) const
{
    QStringList colors;
    bool dimmer = false, strobe = false, zoom = false, pan = false, tilt = false, cct = false;
    QJsonArray wheel, gobos, programs;
    for (quint32 i = 0; i < fx->channels(); i++)
    {
        const QLCChannel *ch = fx->channel(i);
        const QString r = chanRole(ch);
        static const QStringList colourRoles = { "red", "green", "blue", "white", "amber", "uv", "lime", "cyan", "magenta", "yellow" };
        if (colourRoles.contains(r) && !colors.contains(r)) colors << r;
        else if (r == "dimmer") dimmer = true;
        else if (r == "strobe") strobe = true;
        else if (r == "zoom") zoom = true;
        else if (r == "pan") pan = true;
        else if (r == "tilt") tilt = true;
        else if (r == "cct") cct = true;
        const QList<QLCCapability *> caps = ch ? ch->capabilities() : QList<QLCCapability *>();
        if (caps.size() < 2)
            continue;
        if (r == "colorWheel" && wheel.isEmpty())
        {
            for (const QLCCapability *c : caps)
                if (wheel.size() < 24)
                    wheel.append(capColor(c).isEmpty() ? QJsonValue(c->name()) : QJsonValue(c->name() + " " + capColor(c)));
        }
        else if (r == "gobo" && gobos.isEmpty())
        {
            for (const QLCCapability *c : caps)
                if (gobos.size() < 24)
                    gobos.append(c->name());
        }
        else if ((r == "other" || r == "prism") && programs.size() < 8)
        {
            QJsonArray opts;
            for (const QLCCapability *c : caps)
                if (opts.size() < 16)
                    opts.append(c->name());
            programs.append(QJsonObject{ { "channel", ch->name() }, { "options", opts } });
        }
    }
    QJsonObject o{ { "colors", QJsonArray::fromStringList(colors) }, { "dimmer", dimmer } };
    if (fx->heads() > 1) o.insert("heads", fx->heads());
    const QLCPhysical phys = physicalOf(fx);
    const QJsonObject sim = LdcProjectData::forDoc(m_doc)->value("simulator").toObject().value("fixtures").toObject().value(fid(fx->id())).toObject();
    if (pan) o.insert("panDegrees", sim.value("panRange").toInt(phys.focusPanMax()));
    if (tilt) o.insert("tiltDegrees", sim.value("tiltRange").toInt(phys.focusTiltMax()));
    if (strobe) o.insert("strobe", true);
    if (zoom) o.insert("zoom", true);
    if (cct) o.insert("colorTemperature", true);
    if (!wheel.isEmpty()) o.insert("colorWheel", wheel);
    if (!gobos.isEmpty()) o.insert("gobos", gobos);
    if (!programs.isEmpty()) o.insert("programs", programs);
    return o;
}

QJsonObject LdcMcp::decodeValues(const Fixture *fx, const QHash<quint32, uchar> &vals) const
{
    struct Head { int r = -1, g = -1, b = -1, c = -1, m = -1, y = -1, dim = -1, w = -1, a = -1; };
    QMap<int, Head> heads;
    QHash<QString, int> extra;   // white, amber, uv, lime (höchster Wert über die Köpfe)
    int master = -1, pan = -1, panFine = -1, tilt = -1, tiltFine = -1;
    QJsonObject out, settings;
    bool fixtureHasDimmer = false;
    const QHash<quint32, int> hmap = headOf(fx);
    for (quint32 i = 0; i < fx->channels(); i++)
        if (chanRole(fx->channel(i)) == "dimmer")
            fixtureHasDimmer = true;

    for (auto it = vals.constBegin(); it != vals.constEnd(); ++it)
    {
        const QLCChannel *ch = fx->channel(it.key());
        if (ch == nullptr)
            continue;
        const QString r = chanRole(ch);
        const int v = it.value();
        const int h = hmap.value(it.key(), 0);
        Head &hd = heads[h];
        if (r == "red") hd.r = v;
        else if (r == "green") hd.g = v;
        else if (r == "blue") hd.b = v;
        else if (r == "cyan") hd.c = v;
        else if (r == "magenta") hd.m = v;
        else if (r == "yellow") hd.y = v;
        else if (r == "dimmer") { if (h == 0) master = v; else hd.dim = v; }
        else if (r == "white" || r == "amber" || r == "uv" || r == "lime")
        {
            extra[r] = qMax(extra.value(r, -1), v);
            if (r == "white") hd.w = v;
            else if (r == "amber") hd.a = v;
        }
        else if (r == "pan") pan = v;
        else if (r == "panFine") panFine = v;
        else if (r == "tilt") tilt = v;
        else if (r == "tiltFine") tiltFine = v;
        else
        {
            const QLCCapability *cap = ch->capabilities().size() >= 2 ? ch->searchCapability(uchar(v)) : nullptr;
            const QString key = (r == "other" || r == "ptSpeed") ? ch->name() : r;
            if (r == "colorWheel" && cap)
            {
                out.insert("colorWheel", cap->name());
                if (!capColor(cap).isEmpty())
                    out.insert("wheelColor", capColor(cap));
            }
            else if (r == "zoom" || r == "focus" || r == "cct" || (cap == nullptr && r != "other"))
                (r == "other" ? settings : out).insert(key, cap ? QJsonValue(QString("%1 (%2)").arg(cap->name()).arg(v)) : QJsonValue(pct(v)));
            else if (cap)
                (r == "other" || r == "ptSpeed" ? settings : out).insert(key, QString("%1 (%2)").arg(cap->name()).arg(v));
            else
                settings.insert(key, v);
        }
    }

    // Farbe und Helligkeit je Kopf (wie colorOf in js/core/colorcore.js: Farbe ohne Helligkeit, Helligkeit über Dimmer bzw.
    // stärksten Farbkanal). Weiß (1,1,1) und Amber (1; 0,75; 0) eines RGB-Kopfs leuchten mit – sonst sähe Warmweiß orange aus.
    // Weiß/Amber am Kopf 0 (für die ganze Lampe) zählen für jeden Kopf ohne eigenen.
    const Head h0 = heads.value(0);
    QJsonArray headOut;
    for (auto it = heads.constBegin(); it != heads.constEnd(); ++it)
    {
        const Head &hd = it.value();
        int r = -1, g = -1, b = -1, w = 0, a = 0;
        if (hd.r >= 0 || hd.g >= 0 || hd.b >= 0)
        {
            r = qMax(0, hd.r); g = qMax(0, hd.g); b = qMax(0, hd.b);
            w = qMax(0, hd.w >= 0 ? hd.w : h0.w);
            a = qMax(0, hd.a >= 0 ? hd.a : h0.a);
        }
        else if (hd.c >= 0 || hd.m >= 0 || hd.y >= 0) { r = 255 - qMax(0, hd.c); g = 255 - qMax(0, hd.m); b = 255 - qMax(0, hd.y); }
        if (r < 0 && hd.dim < 0)
            continue;
        QJsonObject ho;
        if (r >= 0)
        {
            const double mr = r + w + a, mg = g + w + a * 0.75, mb = b + w;
            const double peak = qMax(1.0, qMax(mr, qMax(mg, mb)));
            ho.insert("color", hex2(int(std::lround(mr * 255 / peak)), int(std::lround(mg * 255 / peak)), int(std::lround(mb * 255 / peak))));
        }
        const int level = hd.dim >= 0 ? hd.dim : (r >= 0 ? qMax(qMax(r, qMax(g, b)), qMax(w, a)) : -1);
        if (level >= 0)
            ho.insert("intensity", pct(level));
        headOut.append(ho);
    }
    bool same = true;
    for (const QJsonValue &h : headOut)
        same = same && h == headOut.first();
    if (!headOut.isEmpty() && same)
    {
        const QJsonObject h0 = headOut.first().toObject();
        if (h0.contains("color")) out.insert("color", h0.value("color"));
        if (h0.contains("intensity")) out.insert("intensity", h0.value("intensity"));
    }
    else if (!headOut.isEmpty())
        out.insert("heads", headOut);
    if (master >= 0)
    {
        // Gesamt-Dimmer der Lampe; die Helligkeit der Farbe selbst steht dann als colorLevel (nur wenn nicht voll)
        if (out.contains("intensity") && out.value("intensity").toInt() != 100)
            out.insert("colorLevel", out.value("intensity"));
        out.insert("intensity", pct(master));
    }
    else
    {
        bool headDim = false;
        for (const Head &hd : std::as_const(heads))
            headDim = headDim || hd.dim >= 0;
        if (fixtureHasDimmer && !headDim && (out.contains("color") || out.contains("heads")))
            out.insert("dimmerNotSet", true);
    }
    if (!out.contains("color") && out.contains("wheelColor"))
        out.insert("color", out.value("wheelColor"));
    out.remove("wheelColor");
    for (auto it = extra.constBegin(); it != extra.constEnd(); ++it)
        out.insert(it.key(), pct(it.value()));

    const QLCPhysical phys = physicalOf(fx);
    const QJsonObject sim = LdcProjectData::forDoc(m_doc)->value("simulator").toObject().value("fixtures").toObject().value(fid(fx->id())).toObject();
    auto pos = [&](int coarse, int fine, int range) {
        QJsonObject p{ { "dmx", coarse } };
        if (range > 0)
            p.insert("deg", int(std::lround((coarse * 256.0 + qMax(0, fine)) / 65535.0 * range)));
        return p;
    };
    if (pan >= 0) out.insert("pan", pos(pan, panFine, sim.value("panRange").toInt(phys.focusPanMax())));
    if (tilt >= 0) out.insert("tilt", pos(tilt, tiltFine, sim.value("tiltRange").toInt(phys.focusTiltMax())));
    if (!settings.isEmpty())
        out.insert("settings", settings);
    return out;
}

QJsonArray LdcMcp::subGroups(quint32 groupId, bool parents) const
{
    QJsonArray out;
    const FixtureGroup *g = m_doc->fixtureGroup(groupId);
    if (g == nullptr)
        return out;
    const QList<quint32> mine = g->fixtureList();
    const QSet<quint32> mineSet(mine.begin(), mine.end());
    for (const FixtureGroup *o : m_doc->fixtureGroups())
    {
        if (o->id() == groupId || o->fixtureList().isEmpty())
            continue;
        const QList<quint32> other = o->fixtureList();
        const QSet<quint32> otherSet(other.begin(), other.end());
        const bool sub = parents ? (mineSet.size() < otherSet.size() && otherSet.contains(mineSet))
                                 : (otherSet.size() < mineSet.size() && mineSet.contains(otherSet));
        if (sub)
            out.append(QJsonObject{ { "id", qint64(o->id()) }, { "name", o->name() } });
    }
    return out;
}

QJsonArray LdcMcp::groupSummary(const QHash<quint32, QJsonObject> &decoded, QSet<quint32> &covered) const
{
    // größere Gruppen zuerst; eine Untergruppe nur, wenn sie etwas anderes zeigt als die umfassende Gruppe
    QList<FixtureGroup *> groups = m_doc->fixtureGroups();
    std::stable_sort(groups.begin(), groups.end(), [](FixtureGroup *a, FixtureGroup *b) { return a->fixtureList().size() > b->fixtureList().size(); });
    QJsonArray out;
    QList<QPair<QSet<quint32>, QJsonObject>> shown;
    for (const FixtureGroup *g : groups)
    {
        const QList<quint32> ids = g->fixtureList();
        if (ids.isEmpty())
            continue;
        bool all = true;
        for (quint32 id : ids)
            all = all && decoded.contains(id);
        if (!all)
            continue;
        QJsonObject common = decoded.value(ids.first());
        common.remove("settings");
        for (quint32 id : ids)
        {
            const QJsonObject d = decoded.value(id);
            for (const QString &k : common.keys())
                if (d.value(k) != common.value(k))
                    common.remove(k);
        }
        if (common.isEmpty())
            continue;
        const QSet<quint32> set(ids.begin(), ids.end());
        bool redundant = false;
        for (const auto &s : shown)
            redundant = redundant || (s.first.contains(set) && s.second == common);
        if (redundant)
            continue;
        shown.append({ set, common });
        QJsonArray differing;
        for (quint32 id : ids)
        {
            QJsonObject d = decoded.value(id);
            d.remove("settings");
            if (d == common)
                covered.insert(id);
            else if (differing.size() < 12)
                if (const Fixture *fx = m_doc->fixture(id))
                    differing.append(fx->name());
        }
        QJsonObject go{ { "group", g->name() }, { "id", qint64(g->id()) }, { "fixtures", ids.size() }, { "values", common } };
        if (!differing.isEmpty())
            go.insert("withMoreValues", differing);
        out.append(go);
    }
    return out;
}

/*********************************************************************
 * Hilfen
 *********************************************************************/

QString LdcMcp::functionName(quint32 id) const
{
    const Function *f = m_doc->function(id);
    return f ? f->name() : QString();
}

QJsonValue LdcMcp::functionRef(quint32 id) const
{
    const Function *f = m_doc->function(id);
    if (f == nullptr)
        return QJsonValue();
    return QJsonObject{ { "id", qint64(id) }, { "name", f->name() }, { "type", f->typeString() } };
}

QJsonObject LdcMcp::songIndex() const
{
    QJsonObject chasers, parts, bases;
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("songs").toArray())
    {
        const QJsonObject s = v.toObject();
        const QString title = s.value("title").toString();
        const qint64 base = s.value("base").isDouble() ? s.value("base").toInteger() : -1;
        if (s.value("chaser").isDouble())
            chasers.insert(QString::number(s.value("chaser").toInteger()), title);
        if (base >= 0)
            bases.insert(QString::number(base), title);
        for (const QJsonValue &pv : s.value("parts").toArray())
            for (const char *k : { "scene", "coll" })
            {
                const QJsonValue x = pv.toObject().value(k);
                if (x.isDouble() && x.toInteger() != base)
                    parts.insert(QString::number(x.toInteger()), title);
            }
    }
    return QJsonObject{ { "chasers", chasers }, { "parts", parts }, { "bases", bases } };
}

qint64 LdcMcp::resolveFunction(const QJsonObject &args, const QStringList &types, QString &error) const
{
    auto typeOk = [&](const Function *f) { return types.isEmpty() || types.contains(f->typeString()); };
    if (args.contains("id"))
    {
        const qint64 id = args.value("id").isString() ? args.value("id").toString().toLongLong() : args.value("id").toInteger(-1);
        const Function *f = id >= 0 ? m_doc->function(quint32(id)) : nullptr;
        if (f == nullptr || !typeOk(f))
        {
            error = QString("No %1 with id %2. Use list_functions or find to look up ids.")
                        .arg(types.isEmpty() ? QString("function") : types.join("/")).arg(id);
            return -1;
        }
        return id;
    }
    const QString name = fold(args.value("name").toString());
    if (name.isEmpty())
    {
        error = "Give \"id\" (number) or \"name\".";
        return -1;
    }
    QList<const Function *> partial;
    for (const Function *f : m_doc->functions())
    {
        if (!typeOk(f))
            continue;
        if (fold(f->name()) == name)
            return f->id();
        if (fold(f->name()).contains(name))
            partial.append(f);
    }
    if (partial.size() == 1)
        return partial.first()->id();
    if (partial.isEmpty())
        error = QString("No %1 named \"%2\". Use find to search.").arg(types.isEmpty() ? QString("function") : types.join("/"), args.value("name").toString().left(80));
    else
    {
        QStringList names;
        for (int i = 0; i < partial.size() && i < 10; i++)
            names << QString("%1 (id %2)").arg(partial.at(i)->name()).arg(partial.at(i)->id());
        error = "Several matches, give the id: " + names.join(", ");
    }
    return -1;
}

static QJsonObject idOrName(const QString &what)
{
    return QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
        { "id", QJsonObject{ { "type", "integer" }, { "description", "Id of the " + what + " (from list_functions or find)" } } },
        { "name", QJsonObject{ { "type", "string" }, { "description", "Name of the " + what + " (exact, otherwise a unique part of the name)" } } } } } };
}

/*********************************************************************
 * Werkzeuge
 *********************************************************************/

void LdcMcp::registerTools()
{
    using namespace std::placeholders;
    const QJsonObject noArgs{ { "type", "object" }, { "properties", QJsonObject() } };
    addTool("get_overview", "Project overview",
            "Start here. Overview of the open LightDeck Console project: name, counts, fixtures by type, groups (with sub-groups), "
            "palettes, function folders, songs, room yes/no, what is running now, and the best-practice guide for building scenes and "
            "songs (read it before suggesting changes). UI terms: Lampen = fixtures, Gruppen = groups, Szenen = scenes, "
            "Ablauf = cue list, Lieder = songs, Paletten = palettes.",
            noArgs, std::bind(&LdcMcp::toolOverview, this, _1, _2));
    addTool("list_fixtures", "List fixtures",
            "List fixtures (Lampen): type, manufacturer/model/mode, universe/address, what they can do (colours rgb/white/amber/uv, "
            "dimmer, pan/tilt range in degrees, colour wheel, gobos, programs) and room position (left/right, front/back, height in m) "
            "if the room (Raum) is set up. Use the capabilities to suggest only values the fixtures really have.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
                { "type", QJsonObject{ { "type", "string" }, { "description", "Only this fixture type, e.g. \"Color Changer\", \"Moving Head\", \"Dimmer\"" } } },
                { "group", QJsonObject{ { "type", "string" }, { "description", "Only fixtures of this group (name or id)" } } },
                { "text", QJsonObject{ { "type", "string" }, { "description", "Only fixtures whose name/model contains this text" } } } } } },
            std::bind(&LdcMcp::toolListFixtures, this, _1, _2));
    addTool("get_fixture", "Fixture details",
            "One fixture with all channels: channel name, role (red, dimmer, pan …), head, and the named value ranges (capabilities) "
            "of each channel, plus groups it belongs to and room position.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
                { "id", QJsonObject{ { "type", "integer" }, { "description", "Fixture id (from list_fixtures)" } } },
                { "name", QJsonObject{ { "type", "string" }, { "description", "Fixture name" } } } } } },
            std::bind(&LdcMcp::toolGetFixture, this, _1, _2));
    addTool("list_groups", "List groups",
            "Fixture groups (Gruppen) with their fixtures, sub-groups (groups fully contained, e.g. Links/Rechts inside Alle RGB), "
            "parent groups and the capabilities all members share. Prefer groups over single fixtures.",
            noArgs, std::bind(&LdcMcp::toolListGroups, this, _1, _2));
    addTool("list_palettes", "List palettes",
            "Palettes (Paletten): named colours, intensities and positions that scenes can reuse. Colour values are hex, intensity 0-255, "
            "pan/tilt in degrees.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
                { "type", QJsonObject{ { "type", "string" }, { "description", "Only this type: Dimmer, Color, Pan, Tilt, PanTilt, Zoom, Gobo" } } } } } },
            std::bind(&LdcMcp::toolListPalettes, this, _1, _2));
    addTool("list_functions", "List functions",
            "Functions grouped like the UI: songs (Lieder, song cue lists), cue lists (Ablauf), scenes (Szenen), sequences, RGB matrix "
            "effects, EFX movements, collections, shows, scripts, audio/video. Song parts (generated per song) are flagged with \"songPart\". "
            "Filter by type, folder or text.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
                { "type", QJsonObject{ { "type", "string" }, { "description", "Scene, Chaser, Sequence, RGBMatrix, EFX, Collection, Show, Script, Audio, Video; or \"song\" / \"cuelist\"" } } },
                { "folder", QJsonObject{ { "type", "string" }, { "description", "Only functions in this folder (path contains this text)" } } },
                { "text", QJsonObject{ { "type", "string" }, { "description", "Only functions whose name contains this text" } } },
                { "includeSongParts", QJsonObject{ { "type", "boolean" }, { "description", "Include generated song part scenes (default false)" } } },
                { "limit", QJsonObject{ { "type", "integer" }, { "description", "Maximum number of functions (default 300)" } } } } } },
            std::bind(&LdcMcp::toolListFunctions, this, _1, _2));
    QJsonObject sceneSchema = idOrName("scene");
    QJsonObject sceneProps = sceneSchema.value("properties").toObject();
    sceneProps.insert("detail", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "summary", "full" } },
                                             { "description", "summary (default): values per group where all members share them, single fixtures only where they differ; full: every fixture" } });
    sceneSchema.insert("properties", sceneProps);
    addTool("get_scene", "Scene values",
            "A scene (Szenen) with its values in human terms: per group where all members share the value (colour hex + intensity %, "
            "white/amber/UV %, pan/tilt degrees, colour wheel, gobo, programs) and per fixture where it differs. Also tells whether "
            "the scene is a song base or song part.",
            sceneSchema, std::bind(&LdcMcp::toolGetScene, this, _1, _2));
    addTool("get_cuelist", "Cue list steps",
            "A cue list (Ablauf / Chaser) or sequence: steps with function names, notes, fade in/out and hold in seconds "
            "(hold null = waits for Go), run order, whether it is a song cue list or a service plan.",
            idOrName("cue list"), std::bind(&LdcMcp::toolGetCuelist, this, _1, _2));
    addTool("get_effect", "Effect details",
            "An effect: RGB matrix (algorithm, colours, properties, group, speed) or EFX movement (shape, size, speed, fixtures), "
            "a collection (which functions start together) or a show (timeline: tracks with items in seconds, markers, BPM grid, "
            "and playback: running/paused, position, what runs now, next change).",
            idOrName("effect"), std::bind(&LdcMcp::toolGetEffect, this, _1, _2));
    addTool("list_songs", "List songs",
            "Songs (Lieder) from Einrichten > Lieder: title, folder, number of parts, part order and the song cue list.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
                { "folder", QJsonObject{ { "type", "string" }, { "description", "Only songs in this folder" } } },
                { "text", QJsonObject{ { "type", "string" }, { "description", "Only songs whose title contains this text" } } } } } },
            std::bind(&LdcMcp::toolListSongs, this, _1, _2));
    addTool("get_song", "Song details",
            "One song: base scene, parts (kind, name, changes relative to the base: energy %, colours per group, channel values, "
            "effects, fade) and the order of the parts. Songs are always base + changes.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject{
                { "id", QJsonObject{ { "type", "string" }, { "description", "Song id (from list_songs)" } } },
                { "title", QJsonObject{ { "type", "string" }, { "description", "Song title" } } } } } },
            std::bind(&LdcMcp::toolGetSong, this, _1, _2));
    addTool("list_service_plans", "List service plans",
            "Service plans (Gottesdienst-Planer): date, items/songs in order with the light mood (function) of each item and the "
            "generated cue list.",
            noArgs, std::bind(&LdcMcp::toolListServicePlans, this, _1, _2));
    addTool("list_layouts", "List layouts",
            "Operator layouts (Bedienen > Layouts): pages and the buttons/faders/widgets on them with the functions they start.",
            noArgs, std::bind(&LdcMcp::toolListLayouts, this, _1, _2));
    addTool("get_live_output", "Live output",
            "What is on stage right now: running functions, current song, blackout/grand master, and the current colours/intensities "
            "per group and fixture, read from the DMX output.",
            noArgs, std::bind(&LdcMcp::toolLiveOutput, this, _1, _2));
    addTool("find", "Search",
            "Search names across fixtures, groups, functions (scenes, cue lists, effects …), songs (titles and parts), palettes, layouts "
            "and service plans. Use before creating anything to reuse what exists.",
            QJsonObject{ { "type", "object" }, { "required", QJsonArray{ "query" } }, { "properties", QJsonObject{
                { "query", QJsonObject{ { "type", "string" }, { "description", "Text to search (case-insensitive, part of a name)" } } },
                { "kinds", QJsonObject{ { "type", "array" }, { "items", QJsonObject{ { "type", "string" },
                    { "enum", QJsonArray{ "fixture", "group", "function", "song", "palette", "layout", "plan" } } } },
                    { "description", "Only these kinds (default all)" } } },
                { "limit", QJsonObject{ { "type", "integer" }, { "description", "Maximum results (default 50)" } } } } } },
            std::bind(&LdcMcp::toolFind, this, _1, _2));
}

QString LdcMcp::guideText() const
{
    return QStringLiteral(
        "# LightDeck Console - how to help\n"
        "LightDeck Console is a lighting console for churches and small stages (based on QLC+). Volunteers operate it, so everything "
        "must stay easy to understand and edit by humans afterwards.\n\n"
        "## Working rules (best practice)\n"
        "1. Groups before single fixtures: set values on groups (e.g. \"Alle RGB\", \"Front\", \"Links\"); single fixtures only as exceptions.\n"
        "2. Reuse what exists: check with find / list_functions / list_palettes / list_groups before proposing anything new. "
        "No duplicates of scenes, palettes or groups.\n"
        "3. Songs (Lieder) = one calm base scene + parts (intro, verse, chorus, bridge, outro) that only contain what changes: "
        "energy steps (+/-10 % each), colours per group, a few channel values, effects. Part order can repeat parts.\n"
        "4. Clear names and folders: speaking names (\"Predigt warm\", \"Lobpreis blau\"), folders like \"Lieder/Advent\" or "
        "\"Szenen/Gottesdienst\". Keep the naming style the project already uses (see get_overview folders).\n"
        "5. Only use what the fixtures have: no UV on fixtures without UV, use the white channel for white tones, "
        "pan/tilt only on moving heads (see list_fixtures capabilities).\n"
        "6. Calm worship defaults: warm white front light for speakers (camera/livestream need even, bright faces, about 60-80 %), "
        "coloured but soft back/side light, effects sparingly and only where they serve the moment. No strobe during services.\n"
        "7. Explain proposals in simple German for volunteers (the UI is German): which group, which colour, how bright.\n\n"
        "## Units\n"
        "Colours as hex (#ff8800) without brightness, intensity in % (0-100), white/amber/UV in %, pan/tilt in degrees, "
        "times in seconds. Room: x = metres from the centre line (+ = right as seen from the audience), "
        "z = metres from the front wall (stage/altar) towards the audience, y = height.\n\n"
        "## This connection\n")
        + (m_role == Role::Prepare
           ? QStringLiteral(
               "Role \"prepare\": you can create and change scenes, songs, effects, cue lists, service plans, groups and palettes. "
               "Changes apply immediately; LightDeck makes a backup before your first change, logs every change and the user can undo "
               "each one (or the whole session) and sees a robot mark on everything you created until they accept it. Still:\n"
               "- Always call find / list_* first and reuse what exists; create only what is missing. Never create near-duplicates.\n"
               "- Set values per group (colour, intensity, white/amber/UV, palette, pan/tilt, program); fixtures only as exceptions.\n"
               "- Songs: one base scene + parts that only hold the changes (energy steps, colours per group, channels, effects).\n"
               "- Read the warnings in each result (e.g. UV on fixtures without UV) and fix the request instead of ignoring them.\n"
               "- Tell the user in simple German what you created and where to see it (each result has a hint).\n"
               "- You cannot add/remove/readdress fixtures, change access, network, updates or open projects - ask the user.\n"
               "- You may only delete what you created in this session (delete_function).\n")
           : QStringLiteral(
               "Read-only: you can look at everything but not change it. Present suggestions as clear lists "
               "the user can build in Einrichten (Szenen, Lieder, Ablauf).\n"))
        + QStringLiteral("Never ask for or reveal keys or passwords.\n");
}

QJsonObject LdcMcp::toolOverview(const QJsonObject &args, QString &error)
{
    Q_UNUSED(args)
    Q_UNUSED(error)
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    // Lampen nach Typ und Modell
    QMap<QString, QMap<QString, int>> byType;
    for (const Fixture *fx : m_doc->fixtures())
    {
        const QLCFixtureDef *def = fx->fixtureDef();
        const QString model = def ? QString("%1 %2 (%3)").arg(def->manufacturer(), def->model(), fx->fixtureMode() ? fx->fixtureMode()->name() : QString())
                                  : fx->typeString();
        byType[fx->typeString()][model]++;
    }
    QJsonArray fixtures;
    for (auto t = byType.constBegin(); t != byType.constEnd(); ++t)
    {
        QJsonArray models;
        int n = 0;
        for (auto m = t.value().constBegin(); m != t.value().constEnd(); ++m)
        {
            models.append(QString("%1 x %2").arg(m.value()).arg(m.key()));
            n += m.value();
        }
        fixtures.append(QJsonObject{ { "type", t.key() }, { "count", n }, { "models", models } });
    }
    QJsonArray groups;
    for (const FixtureGroup *g : m_doc->fixtureGroups())
    {
        QJsonObject go{ { "id", qint64(g->id()) }, { "name", g->name() }, { "fixtures", g->fixtureList().size() } };
        const QJsonArray subs = subGroups(g->id(), false);
        if (!subs.isEmpty())
        {
            QJsonArray names;
            for (const QJsonValue &s : subs)
                names.append(s.toObject().value("name"));
            go.insert("contains", names);
        }
        groups.append(go);
    }
    QJsonArray palettes;
    for (const QJsonValue &p : api("palette.list").toArray())
        if (palettes.size() < 80)
            palettes.append(QJsonObject{ { "id", p.toObject().value("id") }, { "name", p.toObject().value("name") }, { "type", p.toObject().value("type") } });
    // Funktionen nach Typ und Ordner
    QMap<QString, int> byFnType, folders;
    QJsonArray running;
    const QJsonObject idx = songIndex();
    int parts = 0;
    for (const Function *f : m_doc->functions())
    {
        if (!f->isVisible())
            continue;
        if (idx.value("parts").toObject().contains(fid(f->id())))
        {
            parts++;
            continue;
        }
        byFnType[f->typeString()]++;
        if (!f->path(true).isEmpty())
            folders[f->path(true)]++;
        if (f->isRunning())
            running.append(functionRef(f->id()));
    }
    QJsonObject fnCounts;
    for (auto it = byFnType.constBegin(); it != byFnType.constEnd(); ++it)
        fnCounts.insert(it.key(), it.value());
    fnCounts.insert("songParts", parts);
    QJsonObject folderObj;
    for (auto it = folders.constBegin(); it != folders.constEnd(); ++it)
        folderObj.insert(it.key(), it.value());
    const QJsonArray songs = pd->value("songs").toArray();
    QMap<QString, int> songFolders;
    for (const QJsonValue &s : songs)
        songFolders[s.toObject().value("folder").toString()]++;
    QJsonObject songFolderObj;
    for (auto it = songFolders.constBegin(); it != songFolders.constEnd(); ++it)
        songFolderObj.insert(it.key().isEmpty() ? QStringLiteral("(no folder)") : it.key(), it.value());
    const QJsonObject sim = pd->value("simulator").toObject();
    const QJsonObject venue = sim.value("venue").toObject();
    int placed = 0;
    for (const Fixture *fx : m_doc->fixtures())
        if (sim.value("fixtures").toObject().contains(fid(fx->id())))
            placed++;
    QJsonObject room{ { "configured", !venue.isEmpty() } };
    if (!venue.isEmpty())
    {
        room.insert("type", venue.value("preset"));
        room.insert("size", QString("%1 m wide, %2 m deep, %3 m high").arg(venue.value("width").toDouble()).arg(venue.value("depth").toDouble()).arg(venue.value("height").toDouble()));
        room.insert("fixturesPlaced", placed);
    }
    const QString path = m_doc->workspacePath();
    const QJsonObject engine = api("engine.get").toObject();
    return QJsonObject{
        { "project", path.isEmpty() ? QStringLiteral("(not saved yet)") : QFileInfo(path).completeBaseName() },
        { "counts", QJsonObject{ { "fixtures", m_doc->fixtures().size() }, { "groups", m_doc->fixtureGroups().size() },
                                 { "palettes", palettes.size() }, { "functions", fnCounts }, { "songs", songs.size() },
                                 { "servicePlans", pd->value("servicePlans").toArray().size() },
                                 { "layouts", pd->value("layouts").toArray().size() } } },
        { "fixtures", fixtures }, { "groups", groups }, { "palettes", palettes }, { "folders", folderObj },
        { "songFolders", songFolderObj }, { "room", room }, { "running", running },
        { "blackout", engine.value("blackout") }, { "grandMaster", pct(engine.value("grandMaster").toInt(255)) },
        { "guide", guideText() } };
}

QJsonObject LdcMcp::toolListFixtures(const QJsonObject &args, QString &error)
{
    QSet<quint32> only;
    bool filterGroup = false;
    const QString grp = args.value("group").isDouble() ? QString::number(args.value("group").toInteger()) : args.value("group").toString();
    if (!grp.isEmpty())
    {
        filterGroup = true;
        const FixtureGroup *found = nullptr;
        for (const FixtureGroup *g : m_doc->fixtureGroups())
            if (QString::number(g->id()) == grp || fold(g->name()) == fold(grp))
                found = g;
        if (found == nullptr)
        {
            error = "Group not found: " + grp.left(80) + ". Use list_groups.";
            return QJsonObject();
        }
        for (quint32 id : found->fixtureList())
            only.insert(id);
    }
    const QString type = fold(args.value("type").toString()), text = fold(args.value("text").toString());
    QJsonArray out;
    for (const Fixture *fx : m_doc->fixtures())
    {
        const QLCFixtureDef *def = fx->fixtureDef();
        if (filterGroup && !only.contains(fx->id()))
            continue;
        if (!type.isEmpty() && fold(fx->typeString()) != type)
            continue;
        if (!text.isEmpty() && !fold(fx->name() + " " + (def ? def->manufacturer() + " " + def->model() : QString())).contains(text))
            continue;
        QJsonObject o{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "type", fx->typeString() },
                       { "model", def ? def->manufacturer() + " " + def->model() : QString() },
                       { "mode", fx->fixtureMode() ? fx->fixtureMode()->name() : QString() },
                       { "universe", qint64(fx->universe()) + 1 }, { "address", qint64(fx->address()) + 1 },
                       { "channels", qint64(fx->channels()) }, { "can", fixtureCaps(fx) } };
        const QJsonObject place = fixturePlace(fx);
        if (!place.isEmpty())
            o.insert("room", place);
        out.append(o);
    }
    return QJsonObject{ { "count", out.size() }, { "fixtures", out } };
}

QJsonObject LdcMcp::toolGetFixture(const QJsonObject &args, QString &error)
{
    const Fixture *fx = nullptr;
    if (args.contains("id"))
        fx = m_doc->fixture(quint32(args.value("id").toInteger(-1)));
    else
        for (const Fixture *f : m_doc->fixtures())
            if (fold(f->name()) == fold(args.value("name").toString()))
                fx = f;
    if (fx == nullptr)
    {
        error = "Fixture not found. Use list_fixtures or find.";
        return QJsonObject();
    }
    const QHash<quint32, int> hmap = headOf(fx);
    QJsonArray chans;
    for (quint32 i = 0; i < fx->channels(); i++)
    {
        const QLCChannel *ch = fx->channel(i);
        QJsonObject c{ { "index", int(i) }, { "name", ch ? ch->name() : QString() }, { "role", chanRole(ch) } };
        if (hmap.contains(i))
            c.insert("head", hmap.value(i));
        QJsonArray caps;
        if (ch && ch->capabilities().size() >= 2)
            for (const QLCCapability *cap : ch->capabilities())
            {
                QJsonObject co{ { "min", int(cap->min()) }, { "max", int(cap->max()) }, { "name", cap->name() } };
                if (!capColor(cap).isEmpty())
                    co.insert("color", capColor(cap));
                caps.append(co);
            }
        if (!caps.isEmpty())
            c.insert("ranges", caps);
        chans.append(c);
    }
    QJsonArray groups;
    for (const FixtureGroup *g : m_doc->fixtureGroups())
        if (g->fixtureList().contains(fx->id()))
            groups.append(QJsonObject{ { "id", qint64(g->id()) }, { "name", g->name() } });
    const QLCFixtureDef *def = fx->fixtureDef();
    QJsonObject o{ { "id", qint64(fx->id()) }, { "name", fx->name() }, { "type", fx->typeString() },
                   { "manufacturer", def ? def->manufacturer() : QString() }, { "model", def ? def->model() : QString() },
                   { "mode", fx->fixtureMode() ? fx->fixtureMode()->name() : QString() },
                   { "universe", qint64(fx->universe()) + 1 }, { "address", qint64(fx->address()) + 1 },
                   { "can", fixtureCaps(fx) }, { "groups", groups }, { "channels", chans } };
    const QJsonObject place = fixturePlace(fx);
    if (!place.isEmpty())
        o.insert("room", place);
    return o;
}

QJsonObject LdcMcp::toolListGroups(const QJsonObject &args, QString &error)
{
    Q_UNUSED(args)
    Q_UNUSED(error)
    QJsonArray out;
    for (const FixtureGroup *g : m_doc->fixtureGroups())
    {
        QJsonArray fx;
        QSet<QString> colors;
        bool first = true, allPan = true, allDimmer = true;
        QSet<QString> common;
        for (quint32 id : g->fixtureList())
        {
            const Fixture *f = m_doc->fixture(id);
            if (f == nullptr)
                continue;
            fx.append(QJsonObject{ { "id", qint64(id) }, { "name", f->name() } });
            const QJsonObject caps = fixtureCaps(f);
            QSet<QString> cs;
            for (const QJsonValue &c : caps.value("colors").toArray())
                cs.insert(c.toString());
            common = first ? cs : common.intersect(cs);
            allPan = allPan && caps.contains("panDegrees");
            allDimmer = allDimmer && caps.value("dimmer").toBool();
            first = false;
        }
        QStringList commonList(common.begin(), common.end());
        commonList.sort();
        QJsonObject shared{ { "colors", QJsonArray::fromStringList(commonList) }, { "dimmer", allDimmer && !first }, { "panTilt", allPan && !first } };
        QJsonObject o{ { "id", qint64(g->id()) }, { "name", g->name() }, { "count", fx.size() }, { "fixtures", fx },
                       { "allMembersCan", shared } };
        const QJsonArray subs = subGroups(g->id(), false), parents = subGroups(g->id(), true);
        if (!subs.isEmpty()) o.insert("subGroups", subs);
        if (!parents.isEmpty()) o.insert("partOf", parents);
        out.append(o);
    }
    return QJsonObject{ { "groups", out } };
}

QJsonObject LdcMcp::toolListPalettes(const QJsonObject &args, QString &error)
{
    Q_UNUSED(error)
    const QString type = fold(args.value("type").toString());
    QJsonArray out;
    for (const QJsonValue &v : api("palette.list").toArray())
    {
        QJsonObject p = v.toObject();
        if (!type.isEmpty() && fold(p.value("type").toString()) != type)
            continue;
        p.remove("editable");
        out.append(p);
    }
    return QJsonObject{ { "palettes", out } };
}

QJsonObject LdcMcp::toolListFunctions(const QJsonObject &args, QString &error)
{
    Q_UNUSED(error)
    const QString type = fold(args.value("type").toString()), folder = fold(args.value("folder").toString()),
                  text = fold(args.value("text").toString());
    const bool withParts = args.value("includeSongParts").toBool(false);
    const int limit = qBound(1, args.value("limit").toInt(300), 2000);
    const QJsonObject idx = songIndex();
    const QJsonObject chasers = idx.value("chasers").toObject(), parts = idx.value("parts").toObject(), bases = idx.value("bases").toObject();
    QJsonArray songs, cuelists, other;
    int total = 0, skippedParts = 0;
    QList<Function *> fns = m_doc->functions();
    std::sort(fns.begin(), fns.end(), [](Function *a, Function *b) { return a->name().localeAwareCompare(b->name()) < 0; });
    for (const Function *f : fns)
    {
        if (!f->isVisible())
            continue;
        const QString key = fid(f->id());
        const bool isSong = chasers.contains(key);
        const bool isPart = parts.contains(key);
        const bool isCue = !isSong && (f->type() == Function::ChaserType);
        if (!type.isEmpty())
        {
            const bool ok = type == "song" ? isSong : type == "cuelist" ? isCue : fold(f->typeString()) == type;
            if (!ok)
                continue;
        }
        if (!folder.isEmpty() && !fold(f->path(true)).contains(folder))
            continue;
        if (!text.isEmpty() && !fold(f->name()).contains(text))
            continue;
        if (isPart && !withParts)
        {
            skippedParts++;
            continue;
        }
        if (++total > limit)
            continue;
        QJsonObject o{ { "id", qint64(f->id()) }, { "name", f->name() }, { "type", f->typeString() } };
        if (!f->path(true).isEmpty()) o.insert("folder", f->path(true));
        if (f->isRunning()) o.insert("running", true);
        if (isSong) o.insert("song", chasers.value(key));
        if (isPart) o.insert("songPart", parts.value(key));
        if (bases.contains(key)) o.insert("songBase", bases.value(key));
        (isSong ? songs : isCue ? cuelists : other).append(o);
    }
    QJsonObject out{ { "songs", songs }, { "cuelists", cuelists }, { "functions", other }, { "total", total } };
    if (total > limit)
        out.insert("truncated", QString("only the first %1 shown, use filters").arg(limit));
    if (skippedParts > 0)
        out.insert("hiddenSongParts", skippedParts);
    return out;
}

/** Notiz einer Funktion (project.extra „fnNotes“, im Browser „📝 Notiz“ in den Editoren) */
static QString functionNotes(Doc *doc, qint64 id)
{
    return LdcProjectData::forDoc(doc)->value("fnNotes").toObject().value(QString::number(id)).toString();
}

QJsonObject LdcMcp::toolGetScene(const QJsonObject &args, QString &error)
{
    const qint64 id = resolveFunction(args, { "Scene" }, error);
    if (id < 0)
        return QJsonObject();
    const Scene *sc = qobject_cast<const Scene *>(m_doc->function(quint32(id)));
    QHash<quint32, QHash<quint32, uchar>> byFx;
    for (const SceneValue &v : sc->values())
        byFx[v.fxi].insert(v.channel, v.value);
    QHash<quint32, QJsonObject> decoded;
    for (auto it = byFx.constBegin(); it != byFx.constEnd(); ++it)
        if (const Fixture *fx = m_doc->fixture(it.key()))
            decoded.insert(it.key(), decodeValues(fx, it.value()));
    QSet<quint32> covered;
    const QJsonArray groups = groupSummary(decoded, covered);
    const bool full = args.value("detail").toString() == "full";
    QJsonArray fixtures;
    QList<quint32> ids = decoded.keys();
    std::sort(ids.begin(), ids.end());
    for (quint32 fxId : ids)
    {
        if (!full && covered.contains(fxId))
            continue;
        fixtures.append(QJsonObject{ { "fixture", m_doc->fixture(fxId)->name() }, { "id", qint64(fxId) }, { "values", decoded.value(fxId) } });
    }
    QJsonArray addedGroups;
    for (quint32 g : sc->fixtureGroups())
        if (const FixtureGroup *fg = m_doc->fixtureGroup(g))
            addedGroups.append(fg->name());
    QJsonObject o{ { "id", id }, { "name", sc->name() }, { "folder", sc->path(true) },
                   { "fadeIn", sc->fadeInSpeed() / 1000.0 }, { "fadeOut", sc->fadeOutSpeed() / 1000.0 },
                   { "fixtureCount", decoded.size() }, { "groups", groups }, { "fixtures", fixtures },
                   { "running", sc->isRunning() } };
    if (!full && covered.size() > 0)
        o.insert("note", QString("%1 fixtures are fully described by their group values (detail=full lists all)").arg(covered.size()));
    if (!addedGroups.isEmpty())
        o.insert("groupsInEditor", addedGroups);
    if (!functionNotes(m_doc, id).isEmpty())
        o.insert("notes", functionNotes(m_doc, id));
    const QJsonObject idx = songIndex();
    if (idx.value("bases").toObject().contains(fid(quint32(id))))
        o.insert("songBase", idx.value("bases").toObject().value(fid(quint32(id))));
    if (idx.value("parts").toObject().contains(fid(quint32(id))))
        o.insert("songPart", idx.value("parts").toObject().value(fid(quint32(id))));
    return o;
}

QJsonObject LdcMcp::toolGetCuelist(const QJsonObject &args, QString &error)
{
    const qint64 id = resolveFunction(args, { "Chaser", "Sequence" }, error);
    if (id < 0)
        return QJsonObject();
    const QJsonObject cue = api("cue.get", QJsonObject{ { "id", id } }).toObject();
    auto secs = [](const QJsonValue &v) -> QJsonValue {
        const qint64 ms = v.toInteger(0);
        if (ms < 0 || quint64(ms) >= quint64(Function::infiniteSpeed()) - 1)
            return QJsonValue();   // unendlich = wartet auf „Weiter“
        return ms / 1000.0;
    };
    QJsonArray steps;
    const bool sequence = cue.value("sequence").toBool();
    for (const QJsonValue &sv : cue.value("steps").toArray())
    {
        const QJsonObject s = sv.toObject();
        QJsonObject o{ { "step", s.value("index").toInt() + 1 }, { "fadeIn", secs(s.value("fadeIn")) }, { "hold", secs(s.value("hold")) },
                       { "fadeOut", secs(s.value("fadeOut")) } };
        // Schritt-Notiz: erste Zeile = Titel (note), weitere Zeilen = Notiz für Technik/Ton (notes)
        const QString full = s.value("note").toString();
        const QString title = full.section('\n', 0, 0).trimmed(), more = full.section('\n', 1).trimmed();
        if (!title.isEmpty())
            o.insert("note", title);
        if (!more.isEmpty())
            o.insert("notes", more);
        if (sequence)
        {
            QHash<quint32, QHash<quint32, uchar>> byFx;
            for (const QJsonValue &v : s.value("values").toArray())
                byFx[quint32(v.toArray().at(0).toInteger())].insert(quint32(v.toArray().at(1).toInteger()), uchar(v.toArray().at(2).toInt()));
            QHash<quint32, QJsonObject> decoded;
            for (auto it = byFx.constBegin(); it != byFx.constEnd(); ++it)
                if (const Fixture *fx = m_doc->fixture(it.key()))
                    decoded.insert(it.key(), decodeValues(fx, it.value()));
            QSet<quint32> covered;
            o.insert("groups", groupSummary(decoded, covered));
            QJsonArray rest;
            for (auto it = decoded.constBegin(); it != decoded.constEnd(); ++it)
                if (!covered.contains(it.key()))
                    rest.append(QJsonObject{ { "fixture", m_doc->fixture(it.key())->name() }, { "values", it.value() } });
            o.insert("fixtures", rest);
        }
        else
            o.insert("function", functionRef(quint32(s.value("function").toInteger())));
        steps.append(o);
    }
    QJsonObject o{ { "id", id }, { "name", cue.value("name") }, { "type", cue.value("type") },
                   { "folder", m_doc->function(quint32(id))->path(true) }, { "runOrder", cue.value("runOrder") },
                   { "direction", cue.value("direction") }, { "running", cue.value("running") },
                   { "currentStep", cue.value("running").toBool() ? QJsonValue(cue.value("step").toInt() + 1) : QJsonValue() },
                   { "steps", steps } };
    const QJsonObject idx = songIndex();
    if (idx.value("chasers").toObject().contains(fid(quint32(id))))
        o.insert("song", idx.value("chasers").toObject().value(fid(quint32(id))));
    for (const QJsonValue &pv : LdcProjectData::forDoc(m_doc)->value("servicePlans").toArray())
        if (pv.toObject().value("chaser").toInteger(-1) == id)
            o.insert("servicePlan", pv.toObject().value("name"));
    if (!functionNotes(m_doc, id).isEmpty())
        o.insert("notes", functionNotes(m_doc, id));
    return o;
}

QJsonObject LdcMcp::toolGetEffect(const QJsonObject &args, QString &error)
{
    const qint64 id = resolveFunction(args, { "RGBMatrix", "EFX", "Collection", "Show" }, error);
    if (id < 0)
        return QJsonObject();
    const Function *f = m_doc->function(quint32(id));
    QJsonObject o{ { "id", id }, { "name", f->name() }, { "type", f->typeString() }, { "folder", f->path(true) }, { "running", f->isRunning() } };
    if (!functionNotes(m_doc, id).isEmpty())
        o.insert("notes", functionNotes(m_doc, id));
    if (f->type() == Function::RGBMatrixType)
    {
        const QJsonObject m = api("matrix.get", QJsonObject{ { "id", id } }).toObject();
        QJsonArray colors;
        for (const QJsonValue &c : m.value("colors").toArray())
            if (c.isString())
                colors.append(c);
        QJsonObject props;
        for (const QJsonValue &p : m.value("properties").toArray())
            props.insert(p.toObject().value("label").toString(p.toObject().value("name").toString()), p.toObject().value("value"));
        const qint64 g = m.value("group").toInteger(-1);
        const FixtureGroup *fg = g >= 0 ? m_doc->fixtureGroup(quint32(g)) : nullptr;
        o.insert("effect", "RGB matrix (pattern over a group)");
        o.insert("algorithm", m.value("algorithm"));
        o.insert("colors", colors);
        if (!props.isEmpty()) o.insert("properties", props);
        if (m.contains("text")) o.insert("text", m.value("text"));
        o.insert("group", fg ? QJsonValue(fg->name()) : QJsonValue());
        o.insert("stepSeconds", m.value("duration").toDouble() / 1000.0);
        o.insert("fadeIn", m.value("fadeIn").toDouble() / 1000.0);
        o.insert("tempo", m.value("tempoType"));
        o.insert("blend", m.value("blend"));
    }
    else if (f->type() == Function::EFXType)
    {
        const QJsonObject e = api("efx.get", QJsonObject{ { "id", id } }).toObject();
        QJsonArray fx;
        for (const QJsonValue &v : e.value("fixtures").toArray())
            if (const Fixture *x = m_doc->fixture(quint32(v.toObject().value("fixture").toInteger())))
                fx.append(x->name());
        o.insert("effect", "EFX movement (pan/tilt shape)");
        for (const char *k : { "algorithm", "width", "height", "rotation", "xOffset", "yOffset", "relative", "propagation" })
            o.insert(k, e.value(k));
        o.insert("cycleSeconds", e.value("duration").toDouble() / 1000.0);
        o.insert("fixtures", fx);
    }
    else if (f->type() == Function::ShowType)
    {
        // LightDeck Console: Show (Zeitleiste) mit Spuren, Einträgen in Sekunden, Markern und Raster (project.extra)
        const QJsonObject sh = api("show.get", QJsonObject{ { "id", id } }).toObject();
        const LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        const QString key = QString::number(id);
        QJsonArray tracks;
        for (const QJsonValue &tv : sh.value("tracks").toArray())
        {
            QJsonArray items;
            for (const QJsonValue &iv : tv.toObject().value("items").toArray())
            {
                const QJsonObject io = iv.toObject();
                QJsonObject it{ { "function", io.value("name") }, { "type", io.value("type") },
                                { "startSeconds", io.value("start").toDouble() / 1000.0 },
                                { "durationSeconds", io.value("duration").toDouble() / 1000.0 } };
                if (io.value("fadeIn").isDouble()) it.insert("fadeInSeconds", io.value("fadeIn").toDouble() / 1000.0);
                if (io.value("fadeOut").isDouble()) it.insert("fadeOutSeconds", io.value("fadeOut").toDouble() / 1000.0);
                if (io.value("locked").toBool()) it.insert("locked", true);
                items.append(it);
            }
            tracks.append(QJsonObject{ { "name", tv.toObject().value("name") }, { "mute", tv.toObject().value("mute") }, { "items", items } });
        }
        QJsonArray markers;
        for (const QJsonValue &mv : pd->value("showMarkers").toObject().value(key).toArray())
            markers.append(QJsonObject{ { "name", mv.toObject().value("name") }, { "seconds", mv.toObject().value("t").toDouble() / 1000.0 } });
        o.insert("effect", "Show (timeline: functions start at fixed times on tracks, optionally with music)");
        o.insert("durationSeconds", sh.value("duration").toDouble() / 1000.0);
        o.insert("tracks", tracks);
        o.insert("markers", markers);
        // Abspielzustand (show.state): läuft, Position, was gerade läuft, nächster Wechsel – nur lesen
        const QJsonObject ps = api("show.state", QJsonObject{ { "id", id } }).toObject();
        QJsonObject play{ { "running", ps.value("running") }, { "paused", ps.value("paused") },
                          { "elapsedSeconds", ps.value("elapsed").toDouble() / 1000.0 } };
        if (ps.value("running").toBool())
        {
            QJsonArray now;
            for (const QJsonValue &cv : ps.value("current").toArray())
                now.append(QJsonObject{ { "track", cv.toObject().value("track") }, { "function", cv.toObject().value("name") },
                                        { "remainingSeconds", cv.toObject().value("remaining").toDouble() / 1000.0 } });
            play.insert("now", now);
            const int mi = ps.value("marker").toInt(-1);
            if (mi >= 0)
                play.insert("marker", ps.value("markers").toArray().at(mi).toObject().value("name"));
            const QJsonObject nx = ps.value("next").toObject();
            if (!nx.isEmpty())
                play.insert("next", QJsonObject{ { "kind", nx.value("kind") }, { "name", nx.value("name") },
                                                 { "inSeconds", nx.value("in").toDouble() / 1000.0 } });
        }
        o.insert("playback", play);
        const QJsonObject g = pd->value("showGrid").toObject().value(key).toObject();
        if (!g.isEmpty())
            o.insert("grid", QJsonObject{ { "bpm", g.value("bpm") }, { "timeSignature", QString("%1/%2").arg(g.value("num").toInt(4)).arg(g.value("den").toInt(4)) },
                                          { "firstBeatSeconds", g.value("offset").toDouble() / 1000.0 } });
    }
    else
    {
        const QJsonObject c = api("collection.get", QJsonObject{ { "id", id } }).toObject();
        QJsonArray fns;
        for (const QJsonValue &v : c.value("functions").toArray())
            fns.append(functionRef(quint32(v.isObject() ? v.toObject().value("id").toInteger() : v.toInteger())));
        o.insert("effect", "Collection (starts these functions together)");
        o.insert("functions", fns);
    }
    return o;
}

/** Änderungen eines Lied-Teils verständlich (Gruppen-/Lampennamen statt IDs) */
static QJsonObject changesJson(Doc *doc, const QJsonObject &ch)
{
    auto target = [doc](const QJsonObject &e) -> QJsonValue {
        if (e.contains("group"))
        {
            const FixtureGroup *g = doc->fixtureGroup(quint32(e.value("group").toInteger(-1)));
            return g ? QJsonValue(g->name()) : QJsonValue("(deleted group)");
        }
        QJsonArray names;
        for (const QJsonValue &v : e.value("fixtures").toArray())
            if (const Fixture *fx = doc->fixture(quint32(v.toInteger(-1))))
                names.append(fx->name());
        return names;
    };
    QJsonObject out;
    if (ch.value("energy").toInt() != 0)
        out.insert("energyAll", QString("%1%2 %").arg(ch.value("energy").toInt() > 0 ? "+" : "").arg(ch.value("energy").toInt() * 10));
    QJsonArray energies, colors, chans;
    for (const QJsonValue &v : ch.value("energies").toArray())
        energies.append(QJsonObject{ { "target", target(v.toObject()) },
                                     { "energy", QString("%1%2 %").arg(v.toObject().value("energy").toInt() > 0 ? "+" : "").arg(v.toObject().value("energy").toInt() * 10) } });
    for (const QJsonValue &v : ch.value("colors").toArray())
    {
        QJsonObject c{ { "target", target(v.toObject()) }, { "color", v.toObject().value("hex") } };
        if (v.toObject().contains("level"))
            c.insert("intensity", pct(v.toObject().value("level").toInt()));
        colors.append(c);
    }
    for (const QJsonValue &v : ch.value("chans").toArray())
        chans.append(QJsonObject{ { "target", target(v.toObject()) }, { "role", v.toObject().value("role") }, { "dmx", v.toObject().value("value") } });
    if (!energies.isEmpty()) out.insert("energy", energies);
    if (!colors.isEmpty()) out.insert("colors", colors);
    if (!chans.isEmpty()) out.insert("channels", chans);
    return out;
}

QJsonObject LdcMcp::toolListSongs(const QJsonObject &args, QString &error)
{
    Q_UNUSED(error)
    const QString folder = fold(args.value("folder").toString()), text = fold(args.value("text").toString());
    QJsonArray out;
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("songs").toArray())
    {
        const QJsonObject s = v.toObject();
        if (!folder.isEmpty() && !fold(s.value("folder").toString()).contains(folder))
            continue;
        if (!text.isEmpty() && !fold(s.value("title").toString()).contains(text))
            continue;
        QHash<QString, QString> partNames;
        for (const QJsonValue &p : s.value("parts").toArray())
            partNames.insert(p.toObject().value("id").toString(), p.toObject().value("name").toString());
        QJsonArray order;
        for (const QJsonValue &o : s.value("order").toArray())
            order.append(partNames.value(o.toString(), "?"));
        QJsonObject so{ { "id", s.value("id") }, { "title", s.value("title") }, { "folder", s.value("folder") },
                        { "parts", s.value("parts").toArray().size() }, { "order", order },
                        { "base", s.value("base").isDouble() ? functionRef(quint32(s.value("base").toInteger())) : QJsonValue() },
                        { "cuelist", s.value("chaser").isDouble() ? functionRef(quint32(s.value("chaser").toInteger())) : QJsonValue() } };
        if (!s.value("notes").toString().isEmpty())
            so.insert("notes", s.value("notes"));
        if (!s.value("lineup").toArray().isEmpty())
            so.insert("lineup", s.value("lineup"));
        out.append(so);
    }
    return QJsonObject{ { "songs", out } };
}

QJsonObject LdcMcp::toolGetSong(const QJsonObject &args, QString &error)
{
    const QString wantId = args.value("id").toString(), wantTitle = fold(args.value("title").toString());
    QJsonObject song;
    QList<QJsonObject> partial;
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("songs").toArray())
    {
        const QJsonObject s = v.toObject();
        if ((!wantId.isEmpty() && s.value("id").toString() == wantId) || (!wantTitle.isEmpty() && fold(s.value("title").toString()) == wantTitle))
            song = s;
        else if (!wantTitle.isEmpty() && fold(s.value("title").toString()).contains(wantTitle))
            partial.append(s);
    }
    if (song.isEmpty() && partial.size() == 1)
        song = partial.first();
    if (song.isEmpty())
    {
        error = partial.isEmpty() ? "Song not found. Use list_songs." : "Several songs match, give the id (list_songs).";
        return QJsonObject();
    }
    QJsonArray parts;
    QHash<QString, QString> partNames;
    for (const QJsonValue &pv : song.value("parts").toArray())
    {
        const QJsonObject p = pv.toObject();
        partNames.insert(p.value("id").toString(), p.value("name").toString());
        QJsonArray effects;
        for (const QJsonValue &e : p.value("effects").toArray())
            effects.append(functionRef(quint32(e.toInteger())));
        QJsonObject po{ { "id", p.value("id") }, { "kind", p.value("kind") }, { "name", p.value("name") }, { "tileColor", p.value("color") },
                        { "fadeSeconds", p.value("fadeMs").toDouble(2000) / 1000.0 }, { "changes", changesJson(m_doc, p.value("changes").toObject()) } };
        if (!effects.isEmpty()) po.insert("effects", effects);
        if (p.value("scene").isDouble()) po.insert("scene", functionRef(quint32(p.value("scene").toInteger())));
        if (!p.value("notes").toString().isEmpty()) po.insert("notes", p.value("notes"));
        parts.append(po);
    }
    QJsonArray order;
    for (const QJsonValue &o : song.value("order").toArray())
        order.append(partNames.value(o.toString(), "?"));
    QJsonObject out{ { "id", song.value("id") }, { "title", song.value("title") }, { "folder", song.value("folder") },
                     { "base", song.value("base").isDouble() ? functionRef(quint32(song.value("base").toInteger())) : QJsonValue() },
                     { "cuelist", song.value("chaser").isDouble() ? functionRef(quint32(song.value("chaser").toInteger())) : QJsonValue() },
                     { "parts", parts }, { "order", order },
                     { "howItWorks", "Each part scene = base scene + the changes of the part (energy steps of 10 %, colours per group, channel values); "
                                     "effects run together with the part. The cue list plays the parts in order. notes/lineup are for the team "
                                     "(sound and light) and are shown while the song runs." } };
    if (!song.value("notes").toString().isEmpty())
        out.insert("notes", song.value("notes"));
    if (!song.value("lineup").toArray().isEmpty())
        out.insert("lineup", song.value("lineup"));
    return out;
}

QJsonObject LdcMcp::toolListServicePlans(const QJsonObject &args, QString &error)
{
    Q_UNUSED(args)
    Q_UNUSED(error)
    QJsonArray out;
    for (const QJsonValue &v : LdcProjectData::forDoc(m_doc)->value("servicePlans").toArray())
    {
        const QJsonObject p = v.toObject();
        QJsonArray rows;
        for (const QJsonValue &r : p.value("rows").toArray())
        {
            const QJsonObject ro = r.toObject();
            QJsonObject x{ { "title", ro.value("title") }, { "type", ro.value("type") },
                           { "light", ro.value("mood").isDouble() ? functionRef(quint32(ro.value("mood").toInteger())) : QJsonValue() } };
            if (ro.contains("song")) x.insert("song", ro.value("song"));
            rows.append(x);
        }
        out.append(QJsonObject{ { "id", p.value("id") }, { "name", p.value("name") }, { "date", p.value("date") },
                                { "fadeSeconds", p.value("fade") }, { "items", rows },
                                { "cuelist", p.value("chaser").isDouble() ? functionRef(quint32(p.value("chaser").toInteger())) : QJsonValue() } });
    }
    return QJsonObject{ { "plans", out } };
}

QJsonObject LdcMcp::toolListLayouts(const QJsonObject &args, QString &error)
{
    Q_UNUSED(args)
    Q_UNUSED(error)
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    auto fnOf = [this](const QJsonValue &v) -> QJsonValue {
        const QString s = v.toString();
        return s.startsWith("fn") ? functionRef(s.mid(2).toUInt()) : QJsonValue();
    };
    QJsonArray out;
    for (const QJsonValue &lv : pd->value("layouts").toArray())
    {
        const QJsonObject l = lv.toObject();
        QJsonArray pages;
        for (const QJsonValue &pv : l.value("pages").toArray())
        {
            QJsonArray items;
            for (const QJsonValue &iv : pv.toObject().value("items").toArray())
            {
                const QJsonObject it = iv.toObject();
                const QString type = it.value("type").toString();
                QJsonObject x{ { "type", type == "fn" ? QStringLiteral("button") : type } };
                const QString label = it.value("label").toString(it.value("text").toString());
                if (!label.isEmpty()) x.insert("label", label);
                if (it.contains("fn")) x.insert("function", fnOf(it.value("fn")));
                if (type == "fn" && it.value("action").toString() != "default" && it.contains("action")) x.insert("action", it.value("action"));
                if (type == "fader") x.insert("kind", it.value("kind"));
                if (it.contains("fns"))
                {
                    QJsonArray fns;
                    for (const QJsonValue &f : it.value("fns").toArray())
                        fns.append(fnOf(f));
                    x.insert("functions", fns);
                }
                if (it.contains("groups"))
                {
                    QJsonArray gs;
                    for (const QJsonValue &g : it.value("groups").toArray())
                        if (const FixtureGroup *fg = m_doc->fixtureGroup(g.toString().mid(2).toUInt()))
                            gs.append(fg->name());
                    if (!gs.isEmpty()) x.insert("groups", gs);
                }
                items.append(x);
            }
            pages.append(QJsonObject{ { "name", pv.toObject().value("name") }, { "items", items } });
        }
        out.append(QJsonObject{ { "id", l.value("id") }, { "name", l.value("name") }, { "pages", pages } });
    }
    return QJsonObject{ { "layouts", out }, { "shownOnConsole", pd->value("pultLayouts") } };
}

QJsonObject LdcMcp::toolLiveOutput(const QJsonObject &args, QString &error)
{
    Q_UNUSED(args)
    Q_UNUSED(error)
    QJsonArray running;
    for (const Function *f : m_doc->functions())
        if (f->isRunning() && f->isVisible())
            running.append(functionRef(f->id()));
    QHash<quint32, QByteArray> unis;
    QHash<quint32, QJsonObject> decoded;
    int off = 0;
    for (const Fixture *fx : m_doc->fixtures())
    {
        if (!unis.contains(fx->universe()))
        {
            QByteArray data;
            for (const QJsonValue &v : api("universe.values", QJsonObject{ { "universe", qint64(fx->universe()) + 1 } }).toObject().value("values").toArray())
                data.append(char(v.toInt()));
            unis.insert(fx->universe(), data);
        }
        const QByteArray &data = unis[fx->universe()];
        QHash<quint32, uchar> vals;
        bool any = false;
        for (quint32 i = 0; i < fx->channels(); i++)
        {
            const quint32 a = fx->address() + i;
            const uchar v = a < quint32(data.size()) ? uchar(data.at(int(a))) : 0;
            vals.insert(i, v);
            any = any || v > 0;
        }
        if (!any)
        {
            off++;
            continue;
        }
        QJsonObject d = decodeValues(fx, vals);
        d.remove("dimmerNotSet");
        decoded.insert(fx->id(), d);
    }
    QSet<quint32> covered;
    const QJsonArray groups = groupSummary(decoded, covered);
    QJsonArray fixtures;
    for (auto it = decoded.constBegin(); it != decoded.constEnd(); ++it)
        if (!covered.contains(it.key()))
            fixtures.append(QJsonObject{ { "fixture", m_doc->fixture(it.key())->name() }, { "values", it.value() } });
    const QJsonObject engine = api("engine.get").toObject();
    const QJsonObject song = api("song.state").toObject();
    QJsonObject o{ { "running", running }, { "blackout", engine.value("blackout") },
                   { "grandMaster", pct(engine.value("grandMaster").toInt(255)) },
                   { "fixturesOn", decoded.size() }, { "fixturesOff", off }, { "groups", groups }, { "fixtures", fixtures } };
    if (!song.isEmpty())
        o.insert("song", song);
    return o;
}

QJsonObject LdcMcp::toolFind(const QJsonObject &args, QString &error)
{
    const QString q = fold(args.value("query").toString());
    if (q.isEmpty())
    {
        error = "\"query\" is required";
        return QJsonObject();
    }
    QSet<QString> kinds;
    for (const QJsonValue &k : args.value("kinds").toArray())
        kinds.insert(k.toString());
    const int limit = qBound(1, args.value("limit").toInt(50), 500);
    auto want = [&](const QString &k) { return kinds.isEmpty() || kinds.contains(k); };
    QJsonArray out;
    int total = 0;
    auto add = [&](const QJsonObject &o) { if (++total <= limit) out.append(o); };
    if (want("fixture"))
        for (const Fixture *fx : m_doc->fixtures())
        {
            const QLCFixtureDef *def = fx->fixtureDef();
            if (fold(fx->name() + " " + (def ? def->manufacturer() + " " + def->model() : QString())).contains(q))
                add(QJsonObject{ { "kind", "fixture" }, { "id", qint64(fx->id()) }, { "name", fx->name() }, { "type", fx->typeString() } });
        }
    if (want("group"))
        for (const FixtureGroup *g : m_doc->fixtureGroups())
            if (fold(g->name()).contains(q))
                add(QJsonObject{ { "kind", "group" }, { "id", qint64(g->id()) }, { "name", g->name() }, { "fixtures", g->fixtureList().size() } });
    if (want("function"))
    {
        const QJsonObject parts = songIndex().value("parts").toObject();
        for (const Function *f : m_doc->functions())
            if (f->isVisible() && (fold(f->name()).contains(q) || fold(f->path(true)).contains(q)))
            {
                QJsonObject o{ { "kind", "function" }, { "id", qint64(f->id()) }, { "name", f->name() }, { "type", f->typeString() } };
                if (!f->path(true).isEmpty()) o.insert("folder", f->path(true));
                if (parts.contains(fid(f->id()))) o.insert("songPart", parts.value(fid(f->id())));
                add(o);
            }
    }
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    if (want("song"))
        for (const QJsonValue &v : pd->value("songs").toArray())
        {
            const QJsonObject s = v.toObject();
            QStringList hitParts;
            for (const QJsonValue &p : s.value("parts").toArray())
                if (fold(p.toObject().value("name").toString()).contains(q))
                    hitParts << p.toObject().value("name").toString();
            if (fold(s.value("title").toString() + " " + s.value("folder").toString()).contains(q) || !hitParts.isEmpty())
            {
                QJsonObject o{ { "kind", "song" }, { "id", s.value("id") }, { "name", s.value("title") }, { "folder", s.value("folder") } };
                if (!hitParts.isEmpty()) o.insert("parts", QJsonArray::fromStringList(hitParts));
                add(o);
            }
        }
    if (want("palette"))
        for (const QJsonValue &v : api("palette.list").toArray())
            if (fold(v.toObject().value("name").toString()).contains(q))
                add(QJsonObject{ { "kind", "palette" }, { "id", v.toObject().value("id") }, { "name", v.toObject().value("name") }, { "type", v.toObject().value("type") } });
    if (want("layout"))
        for (const QJsonValue &v : pd->value("layouts").toArray())
            if (fold(v.toObject().value("name").toString()).contains(q))
                add(QJsonObject{ { "kind", "layout" }, { "id", v.toObject().value("id") }, { "name", v.toObject().value("name") } });
    if (want("plan"))
        for (const QJsonValue &v : pd->value("servicePlans").toArray())
            if (fold(v.toObject().value("name").toString()).contains(q))
                add(QJsonObject{ { "kind", "plan" }, { "id", v.toObject().value("id") }, { "name", v.toObject().value("name") }, { "date", v.toObject().value("date") } });
    QJsonObject o{ { "query", args.value("query").toString() }, { "total", total }, { "results", out } };
    if (total > limit)
        o.insert("truncated", true);
    return o;
}
