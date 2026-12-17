/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp_view.cpp – MCP Stufe M3 „Ansehen“: 2D-Grundriss als Bild, Text-Beschreibung, 3D-Bild über einen offenen Browser,
                    Licht zum Ansehen (nur mit Schalter)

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
 * Entscheidungen des Users (KONZEPT-MCP.md 6. und Fragen 3/4):
 * - 2D-Grundriss vom Server immer (QPainter in ein QImage, geht auch offscreen auf dem Pi), für die aktuelle Ausgabe oder für eine
 *   Szene / einen Lied-Teil – aus den Werten gerechnet, ohne etwas zu starten (gleiche Umrechnung DMX → Farbe wie get_scene).
 * - Text-Beschreibung je Bereich des Raums und je Gruppe (für Modelle ohne Bildverständnis).
 * - 3D-Bild zusätzlich über einen offenen Browser: Ereignis „mcp.snapshot.request“ an alle Geräte, das erste passende Gerät
 *   zeichnet die 3D-Ansicht (web/js/aiview.js, sim/stage.js) mit den gegebenen Werten unsichtbar und antwortet mit
 *   „mcp.snapshot.reply“; die MCP-Antwort wartet so lange (höchstens LDC_MCP_SNAPSHOT_MS), ohne den Server anzuhalten.
 * - Licht zum Ansehen nur mit dem Schalter des Admins (Standard aus), nie während ein Gottesdienst-Ablauf oder ein Lied live läuft,
 *   endet von selbst, steht im Protokoll, Hinweis mit Stopp-Knopf auf allen Geräten.
 */

#include <QBuffer>
#include <QImage>
#include <QPainter>
#include <QPainterPath>
#include <QRadialGradient>
#include <QJsonDocument>
#include <QRandomGenerator>
#include <QTimer>
#include <QDebug>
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
#include "qhttpserver/qhttpresponse.h"

#define LDC_MCP_SNAPSHOT_MS 8000         ///< so lange wartet render_3d auf einen Browser
#define LDC_MCP_SNAPSHOT_MAX (6 * 1024 * 1024)   ///< größtes Bild vom Browser (Base64)
#define LDC_MCP_PREVIEW_DEFAULT 120      ///< Licht zum Ansehen: Sekunden bis zum automatischen Aus
#define LDC_MCP_PREVIEW_MAX 300

namespace
{
QString fold(const QString &s) { return s.simplified().toLower(); }
QJsonObject sBool(const QString &d) { return QJsonObject{ { "type", "boolean" }, { "description", d } }; }
QJsonObject sRef(const QString &d) { return QJsonObject{ { "type", QJsonArray{ "string", "integer" } }, { "description", d } }; }
QJsonObject sInt(const QString &d, int lo, int hi) { return QJsonObject{ { "type", "integer" }, { "minimum", lo }, { "maximum", hi }, { "description", d } }; }
/** was angesehen wird: Szene, Lied (+ Teil) oder nichts = aktuelle Ausgabe */
QJsonObject lookProps()
{
    return QJsonObject{ { "scene", sRef("Scene name or id (also a song part scene \"<song> › <part>\"). Omit scene and song for the current live output.") },
                        { "song", sRef("Song title or id (list_songs) - shows one of its parts") },
                        { "part", sRef("Part of the song: name, id or index in the play order (0-based); default: the first part") } };
}

/** Farbe in Worten (englisch, für das Modell) */
QString colorWords(const QColor &c)
{
    float h = 0, s = 0, v = 0;
    c.getHsvF(&h, &s, &v);
    if (s < 0.18f)
    {
        if (c.red() - c.blue() > 25) return "warm white";
        if (c.blue() - c.red() > 25) return "cool white";
        return "white";
    }
    const float deg = h < 0 ? 0 : h * 360.0f;
    // blasse Töne: warmes bzw. kaltes Weiß (z. B. #ffd8a0 Predigtlicht, #d0e0ff Tageslicht)
    if (s < 0.42f && deg >= 15 && deg < 65)
        return "warm white";
    if (s < 0.3f && deg >= 190 && deg < 250)
        return "cool white";
    QString name = deg < 15 || deg >= 345 ? "red" : deg < 40 ? "orange" : deg < 65 ? "yellow" : deg < 160 ? "green"
                 : deg < 195 ? "cyan" : deg < 250 ? "blue" : deg < 285 ? "violet" : "magenta";
    if (s < 0.45f)
        name = (name == "orange" || name == "yellow") ? "warm " + name + " tint" : "light " + name;
    return name;
}
}

/*********************************************************************
 * Was wird angesehen?
 *********************************************************************/

bool LdcMcp::resolveLook(const QJsonObject &args, Look &look, QString &error)
{
    look = Look();
    qint64 sceneId = -1;
    if (args.contains("scene"))
    {
        const QJsonValue v = args.value("scene");
        sceneId = resolveFunction(v.isDouble() ? QJsonObject{ { "id", v } } : QJsonObject{ { "name", v } }, { "Scene" }, error);
        if (sceneId < 0)
            return false;
        look.title = QString("Scene \"%1\"").arg(functionName(quint32(sceneId)));
        look.function = sceneId;
    }
    else if (args.contains("song"))
    {
        const QJsonArray songs = LdcProjectData::forDoc(m_doc)->value("songs").toArray();
        const QJsonValue sv = args.value("song");
        const QString want = sv.isDouble() ? QString::number(sv.toInteger()) : sv.toString();
        int at = -1, partial = -1, nPartial = 0;
        for (int i = 0; i < songs.size() && at < 0; i++)
        {
            const QJsonObject s = songs.at(i).toObject();
            if (s.value("id").toString() == want || fold(s.value("title").toString()) == fold(want))
                at = i;
            else if (!want.isEmpty() && fold(s.value("title").toString()).contains(fold(want)))
            {
                partial = i;
                nPartial++;
            }
        }
        if (at < 0 && nPartial == 1)
            at = partial;
        if (at < 0)
        {
            error = nPartial > 1 ? "Several songs match - give the id (list_songs)." : "Song not found. Use list_songs.";
            return false;
        }
        const QJsonObject s = songs.at(at).toObject();
        const QJsonArray parts = s.value("parts").toArray(), order = s.value("order").toArray();
        QJsonObject part;
        const QJsonValue pv = args.value("part");
        auto byId = [&](const QString &pid) {
            for (const QJsonValue &p : parts)
                if (p.toObject().value("id").toString() == pid)
                    return p.toObject();
            return QJsonObject();
        };
        if (!args.contains("part"))
            part = order.isEmpty() ? parts.at(0).toObject() : byId(order.at(0).toString());
        else if (pv.isDouble())
        {
            const int i = pv.toInt();
            part = i >= 0 && i < order.size() ? byId(order.at(i).toString()) : (i >= 0 && i < parts.size() ? parts.at(i).toObject() : QJsonObject());
        }
        else
            for (const QJsonValue &p : parts)
                if (part.isEmpty() && (p.toObject().value("id").toString() == pv.toString() || fold(p.toObject().value("name").toString()) == fold(pv.toString())))
                    part = p.toObject();
        if (part.isEmpty())
        {
            QStringList names;
            for (const QJsonValue &p : parts)
                names << p.toObject().value("name").toString();
            error = QString("Part not found. Parts of \"%1\": %2").arg(s.value("title").toString(), names.join(", "));
            return false;
        }
        const bool hasScene = part.value("scene").isDouble() && m_doc->function(quint32(part.value("scene").toInteger())) != nullptr;
        sceneId = hasScene ? part.value("scene").toInteger() : (s.value("base").isDouble() ? s.value("base").toInteger() : -1);
        if (sceneId < 0 || qobject_cast<const Scene *>(m_doc->function(quint32(sceneId))) == nullptr)
        {
            error = QString("The song \"%1\" has no base scene yet - nothing to show.").arg(s.value("title").toString());
            return false;
        }
        look.title = QString("Song \"%1\" > %2").arg(s.value("title").toString(), part.value("name").toString());
        const bool hasColl = part.value("coll").isDouble() && m_doc->function(quint32(part.value("coll").toInteger())) != nullptr;
        look.function = hasColl ? part.value("coll").toInteger() : sceneId;
        QStringList fx;
        for (const QJsonValue &e : part.value("effects").toArray())
            fx << functionName(quint32(e.toInteger()));
        if (!fx.isEmpty())
            look.notes << QString("Effects of this part are not in the picture (only the static look): %1").arg(fx.join(", "));
    }
    if (sceneId >= 0)
    {
        const Scene *sc = qobject_cast<const Scene *>(m_doc->function(quint32(sceneId)));
        for (const SceneValue &v : sc->values())
            look.values[v.fxi].insert(v.channel, v.value);
        return true;
    }
    // aktuelle Ausgabe von QLC+
    look.live = true;
    look.title = "Live output";
    const QJsonObject engine = api("engine.get").toObject();
    if (engine.value("blackout").toBool())
    {
        look.notes << "Blackout is on - all lights are dark.";
        return true;
    }
    if (engine.value("grandMaster").toInt(255) < 255)
        look.notes << QString("Grand master at %1 %").arg(std::lround(engine.value("grandMaster").toInt(255) / 2.55));
    QHash<quint32, QByteArray> unis;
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
        for (quint32 i = 0; i < fx->channels(); i++)
        {
            const quint32 a = fx->address() + i;
            look.values[fx->id()].insert(i, a < quint32(data.size()) ? uchar(data.at(int(a))) : 0);
        }
    }
    return true;
}

QList<LdcMcp::Lamp> LdcMcp::lampsOf(const Look &look, QStringList &notes) const
{
    const QJsonObject sim = LdcProjectData::forDoc(m_doc)->value("simulator").toObject();
    const QJsonObject simFx = sim.value("fixtures").toObject();
    QList<Lamp> out;
    int dimmerNotSet = 0;
    for (const Fixture *fx : m_doc->fixtures())
    {
        Lamp l;
        l.id = fx->id();
        l.name = fx->name();
        const QJsonObject place = simFx.value(QString::number(fx->id())).toObject();
        l.placed = place.contains("x") || place.contains("z");
        l.x = place.value("x").toDouble(0);
        l.y = place.value("y").toDouble(5.5);
        l.z = place.value("z").toDouble(2);
        if (place.value("target").isObject())
        {
            l.hasTarget = true;
            l.tx = place.value("target").toObject().value("x").toDouble(l.x);
            l.tz = place.value("target").toObject().value("z").toDouble(l.z);
        }
        if (look.values.contains(fx->id()))
        {
            l.decoded = decodeValues(fx, look.values.value(fx->id()));
            QJsonObject d = l.decoded;
            QString hex = d.value("color").toString();
            if (hex.isEmpty() && d.value("heads").isArray())
            {
                // Köpfe mit verschiedenen Farben: Mittel der Farben, Helligkeit des hellsten Kopfs
                int r = 0, g = 0, b = 0, n = 0, lv = 0;
                for (const QJsonValue &h : d.value("heads").toArray())
                {
                    const QColor c(h.toObject().value("color").toString("#ffffff"));
                    r += c.red(); g += c.green(); b += c.blue(); n++;
                    lv = qMax(lv, h.toObject().value("intensity").toInt(0));
                }
                if (n > 0)
                    hex = QColor(r / n, g / n, b / n).name();
                if (!d.contains("intensity"))
                    d.insert("intensity", lv);
            }
            int level = d.value("intensity").toInt(-1);
            if (d.contains("colorLevel"))
                level = level * d.value("colorLevel").toInt(100) / 100;
            if (hex.isEmpty())
            {
                // nur Dimmer oder Weiß: warmes Weiß
                const int w = qMax(d.value("white").toInt(-1), d.value("amber").toInt(-1));
                if (level < 0 && w >= 0)
                    level = w;
                hex = d.value("amber").toInt(0) > d.value("white").toInt(0) ? "#ffb060" : "#ffe6c0";
            }
            else if (d.value("white").toInt(0) > 0)
            {
                // Weiß-Kanal hellt die Farbe auf
                QColor c(hex);
                const double k = d.value("white").toInt() / 100.0 * 0.6;
                hex = QColor(int(c.red() + (255 - c.red()) * k), int(c.green() + (255 - c.green()) * k), int(c.blue() + (255 - c.blue()) * k)).name();
                level = qMax(level, d.value("white").toInt());
            }
            if (d.value("dimmerNotSet").toBool())
            {
                dimmerNotSet++;
                level = 0;
            }
            l.color = QColor(hex);
            l.level = qBound(0, level, 100) / 100.0;
        }
        out.append(l);
    }
    if (dimmerNotSet > 0)
        notes << QString("%1 fixture(s) have a dimmer channel the scene does not set - shown dark (like on the real lights).").arg(dimmerNotSet);
    return out;
}

/*********************************************************************
 * 2D-Grundriss
 *********************************************************************/

QJsonObject LdcMcp::toolRenderPlan(const QJsonObject &args, QString &error)
{
    Look look;
    if (!resolveLook(args, look, error))
        return QJsonObject();
    QStringList notes = look.notes;
    const QList<Lamp> lamps = lampsOf(look, notes);
    const bool labels = args.value("labels").toBool(true);

    const QJsonObject sim = LdcProjectData::forDoc(m_doc)->value("simulator").toObject();
    const QJsonObject venue = sim.value("venue").toObject();
    if (venue.isEmpty())
        notes << "No room is set up in LightDeck (Raum) - default room 14 x 8 m, fixtures without a place are listed below the room.";
    const double rw = qBound(2.0, venue.value("width").toDouble(14), 200.0), rd = qBound(2.0, venue.value("depth").toDouble(8), 200.0);

    // Aufteilung: Raum links, Legende rechts
    const int W = 1024, legendW = 270, pad = 24, top = 64;
    const int roomMaxW = W - legendW - 2 * pad, roomMaxH = 640;
    const double s = std::min(roomMaxW / rw, roomMaxH / rd);
    const int roomW = int(rw * s), roomH = int(rd * s);
    int unplaced = 0;
    for (const Lamp &l : lamps)
        unplaced += l.placed ? 0 : 1;
    const int stripH = unplaced > 0 ? 34 + ((unplaced - 1) / 12 + 1) * 34 : 0;
    const QList<FixtureGroup *> groups = m_doc->fixtureGroups();
    const int legendH = 60 + std::min(int(groups.size()), 14) * 22 + notes.size() * 48 + 60;
    const int H = std::max(top + roomH + 40 + stripH + pad, legendH + top);
    const double ox = pad + (roomMaxW - roomW) / 2.0, oy = top + 16;
    auto P = [&](double x, double z) { return QPointF(ox + (x + rw / 2) * s, oy + z * s); };

    QImage img(W, H, QImage::Format_ARGB32_Premultiplied);
    img.fill(QColor("#0c0d10"));
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing);
    QFont font = p.font();
    font.setFamily("DejaVu Sans");
    font.setPixelSize(15);
    font.setBold(true);
    p.setFont(font);
    p.setPen(QColor("#f0f0f0"));
    p.drawText(QRectF(pad, 10, W - 2 * pad, 24), Qt::AlignLeft | Qt::AlignVCenter, look.title + " - floor plan (from above)");
    font.setBold(false);
    font.setPixelSize(12);
    p.setFont(font);
    p.setPen(QColor("#9aa0a8"));
    p.drawText(QRectF(pad, 34, W - 2 * pad, 18), Qt::AlignLeft | Qt::AlignVCenter,
               QString("Room %1 x %2 m · stage/altar at the top, audience at the bottom · left/right as seen from the audience")
                   .arg(rw).arg(rd));

    // Raum, Bühne oben
    const QRectF room(P(-rw / 2, 0), P(rw / 2, rd));
    p.fillRect(room, QColor("#1b1d22"));
    p.setPen(QPen(QColor("#5a5f68"), 2));
    p.drawRect(room);
    p.setPen(QColor("#8a8f98"));
    p.drawText(QRectF(room.left(), room.top() - 15, room.width(), 14), Qt::AlignHCenter | Qt::AlignBottom, "FRONT - stage / altar");
    p.drawText(QRectF(room.left(), room.bottom() + 1, room.width(), 14), Qt::AlignHCenter | Qt::AlignTop, "BACK - audience");

    // Objekte (Podest, Altar, Bänke …)
    font.setPixelSize(10);
    p.setFont(font);
    for (const QJsonValue &ov : venue.value("objects").toArray())
    {
        const QJsonObject o = ov.toObject();
        const double w = o.value("w").toDouble(1), d = o.value("d").toDouble(1);
        const double x = o.value("x").toDouble(0), z = o.value("z").toDouble(0);
        QColor c(o.value("color").toString("#666666"));
        c = c.darker(260);
        const QRectF r(P(x - w / 2, z - d / 2), P(x + w / 2, z + d / 2));
        p.fillRect(r, c);
        p.setPen(QPen(c.lighter(170), 1));
        p.drawRect(r);
        const QString type = o.value("type").toString();
        if ((type == "podium" || type == "altar" || type == "lectern") && r.width() > 30)
        {
            p.setPen(QColor("#9aa0a8"));
            p.drawText(r, Qt::AlignCenter, o.value("name").toString().left(24));
        }
    }

    // Lampen ohne Platz: Reihe unter dem Raum
    QHash<quint32, QPointF> at;
    int ui = 0;
    const double stripTop = room.bottom() + 40;
    if (unplaced > 0)
    {
        p.setPen(QColor("#8a8f98"));
        p.drawText(QRectF(pad, stripTop - 18, W - legendW - 2 * pad, 14), Qt::AlignLeft, "Fixtures without a place in the room:");
    }
    for (const Lamp &l : lamps)
    {
        if (l.placed)
            at.insert(l.id, P(l.x, l.z));
        else
        {
            at.insert(l.id, QPointF(pad + 20 + (ui % 12) * 56, stripTop + 10 + (ui / 12) * 34));
            ui++;
        }
    }

    // Licht: Lichtfleck (am Zielpunkt bzw. unter der Lampe), Kegel angedeutet – Farben addieren sich
    p.setCompositionMode(QPainter::CompositionMode_Plus);
    for (const Lamp &l : lamps)
    {
        if (l.level <= 0.01 || !l.placed)
            continue;
        const QPointF a = at.value(l.id);
        const QPointF pool = l.hasTarget ? P(l.tx, l.tz) : a;
        const double r = s * (0.9 + 1.4 * l.level);
        QColor c = l.color;
        if (l.hasTarget && QLineF(a, pool).length() > 6)
        {
            // Kegel: Dreieck von der Lampe zum Fleck
            const QLineF axis(a, pool);
            const QPointF n(-axis.dy() / axis.length() * r * 0.6, axis.dx() / axis.length() * r * 0.6);
            QPainterPath cone;
            cone.moveTo(a);
            cone.lineTo(pool + n);
            cone.lineTo(pool - n);
            cone.closeSubpath();
            QColor cc = c;
            cc.setAlphaF(0.22 * l.level);
            p.fillPath(cone, cc);
        }
        QRadialGradient grad(pool, r);
        QColor c0 = c, c1 = c;
        c0.setAlphaF(qMin(1.0, 0.75 * l.level + 0.1));
        c1.setAlphaF(0.0);
        grad.setColorAt(0, c0);
        grad.setColorAt(1, c1);
        p.setPen(Qt::NoPen);
        p.setBrush(grad);
        p.drawEllipse(pool, r, r);
    }
    p.setCompositionMode(QPainter::CompositionMode_SourceOver);

    // Lampen
    QJsonArray shown;
    font.setPixelSize(10);
    p.setFont(font);
    for (const Lamp &l : lamps)
    {
        const QPointF a = at.value(l.id);
        const bool on = l.level > 0.01;
        QColor body = on ? l.color : QColor("#2a2c31");
        if (on)
            body = QColor::fromRgbF(body.redF() * (0.35 + 0.65 * l.level), body.greenF() * (0.35 + 0.65 * l.level), body.blueF() * (0.35 + 0.65 * l.level));
        p.setBrush(body);
        p.setPen(QPen(on ? QColor("#ffffff") : QColor("#6a6f78"), 1.5));
        p.drawEllipse(a, 8, 8);
        if (labels)
        {
            p.setPen(QColor("#c8ccd2"));
            p.drawText(QRectF(a.x() - 50, a.y() + 9, 100, 13), Qt::AlignHCenter | Qt::AlignTop, l.name.left(18));
        }
        if (shown.size() < 128)
            shown.append(QJsonObject{ { "id", qint64(l.id) }, { "name", l.name }, { "px", QJsonArray{ int(std::lround(a.x())), int(std::lround(a.y())) } },
                                      { "color", on ? QJsonValue(l.color.name()) : QJsonValue() }, { "intensity", int(std::lround(l.level * 100)) },
                                      { "placed", l.placed } });
    }

    // Legende: Gruppen mit ihren Farben, Hinweise, Maßstab
    const double lx = W - legendW + 4;
    double ly = top + 8;
    font.setPixelSize(13);
    font.setBold(true);
    p.setFont(font);
    p.setPen(QColor("#f0f0f0"));
    p.drawText(QPointF(lx, ly + 12), "Groups");
    font.setBold(false);
    font.setPixelSize(12);
    p.setFont(font);
    ly += 24;
    QHash<quint32, const Lamp *> byId;
    for (const Lamp &l : lamps)
        byId.insert(l.id, &l);
    int gi = 0;
    for (const FixtureGroup *g : groups)
    {
        if (gi++ >= 14)
            break;
        const QList<quint32> ids = g->fixtureList();
        int lit = 0, lvSum = 0, sw = 0;
        double sx = lx;
        QList<QRgb> seen;
        for (quint32 id : ids)
        {
            const Lamp *l = byId.value(id);
            if (l == nullptr)
                continue;
            if (l->level > 0.01)
            {
                lit++;
                lvSum += int(std::lround(l->level * 100));
            }
            const QRgb key = l->level > 0.01 ? l->color.rgb() : 0;
            if (seen.contains(key) || sw >= 4)
                continue;
            seen.append(key);
            p.setBrush(l->level > 0.01 ? l->color : QColor("#2a2c31"));
            p.setPen(QPen(QColor("#6a6f78"), 1));
            p.drawRect(QRectF(sx, ly - 10, 12, 12));
            sx += 14;
            sw++;
        }
        p.setPen(QColor("#d8dce2"));
        const QString state = lit == 0 ? QStringLiteral("off") : QString("%1 %").arg(lvSum / lit) + (lit < ids.size() ? QString(" (%1/%2 on)").arg(lit).arg(ids.size()) : QString());
        p.drawText(QRectF(lx + 60, ly - 12, legendW - 68, 16), Qt::AlignLeft | Qt::AlignVCenter,
                   p.fontMetrics().elidedText(g->name() + " · " + state, Qt::ElideRight, legendW - 70));
        ly += 22;
    }
    if (groups.isEmpty())
    {
        p.setPen(QColor("#8a8f98"));
        p.drawText(QPointF(lx, ly), "(no groups)");
        ly += 22;
    }
    ly += 8;
    p.setPen(QColor("#e0b060"));
    font.setPixelSize(11);
    p.setFont(font);
    for (const QString &n : notes)
    {
        const QRectF r(lx, ly, legendW - 14, 46);
        p.drawText(r, Qt::AlignLeft | Qt::AlignTop | Qt::TextWordWrap, n);
        ly += 48;
    }
    // Maßstab 1 m (bzw. 5 m in großen Räumen)
    const double meter = rw > 30 ? 5 : 1;
    const QPointF m0(room.left(), room.bottom() + 24);
    p.setPen(QPen(QColor("#9aa0a8"), 2));
    p.drawLine(m0, m0 + QPointF(meter * s, 0));
    p.drawText(QPointF(m0.x() + meter * s + 6, m0.y() + 4), QString("%1 m").arg(meter));
    p.end();

    // klein halten: ohne Alphakanal, höchste Kompression
    const QImage out = img.convertToFormat(QImage::Format_RGB32);
    QByteArray png;
    QBuffer buf(&png);
    buf.open(QIODevice::WriteOnly);
    out.save(&buf, "PNG", 0);
    int lit = 0;
    for (const Lamp &l : lamps)
        lit += l.level > 0.01 ? 1 : 0;
    return QJsonObject{ { "_image", QString::fromLatin1(png.toBase64()) },
                        { "title", look.title }, { "width", W }, { "height", H }, { "bytes", png.size() },
                        { "fixtures", qint64(lamps.size()) }, { "fixturesOn", lit }, { "notes", QJsonArray::fromStringList(notes) },
                        { "positions", shown },
                        { "hint", "2D floor plan drawn by LightDeck. For a text version use describe_look; for a 3D view render_3d (needs an open LightDeck browser)." } };
}

/*********************************************************************
 * Text-Beschreibung
 *********************************************************************/

QJsonObject LdcMcp::toolDescribeLook(const QJsonObject &args, QString &error)
{
    Look look;
    if (!resolveLook(args, look, error))
        return QJsonObject();
    QStringList notes = look.notes;
    const QList<Lamp> lamps = lampsOf(look, notes);
    const QJsonObject venue = LdcProjectData::forDoc(m_doc)->value("simulator").toObject().value("venue").toObject();
    const double rw = venue.value("width").toDouble(14), rd = venue.value("depth").toDouble(8);

    auto describe = [](const QList<const Lamp *> &list) {
        // gewichtetes Mittel der Farben der leuchtenden Lampen, mittlere Helligkeit
        double r = 0, g = 0, b = 0, wsum = 0, lv = 0;
        int lit = 0;
        QSet<QString> names;
        for (const Lamp *l : list)
        {
            if (l->level <= 0.01)
                continue;
            lit++;
            lv += l->level;
            r += l->color.redF() * l->level; g += l->color.greenF() * l->level; b += l->color.blueF() * l->level; wsum += l->level;
            names.insert(colorWords(l->color));
        }
        if (lit == 0)
            return QJsonObject{ { "text", "off" }, { "on", 0 }, { "of", list.size() } };
        const QColor avg = QColor::fromRgbF(r / wsum, g / wsum, b / wsum);
        QString words = names.size() == 1 ? *names.begin() : (names.size() <= 3 ? QStringList(names.values()).join(" / ") : "mixed colours");
        if (names.size() > 1 && names.size() <= 3)
        {
            QStringList l = names.values();
            l.sort();
            words = l.join(" / ");
        }
        QString text = QString("%1 %2 %").arg(words).arg(std::lround(lv / lit * 100));
        if (lit < list.size())
            text += QString(" (%1 of %2 on)").arg(lit).arg(list.size());
        return QJsonObject{ { "text", text }, { "color", avg.name() }, { "intensity", int(std::lround(lv / lit * 100)) }, { "on", lit }, { "of", list.size() } };
    };

    // Bereiche: vorne/Mitte/hinten × links/Mitte/rechts (wie fixturePlace)
    static const char *depths[] = { "front", "middle", "back" };
    static const char *sides[] = { "left", "centre", "right" };
    QList<const Lamp *> area[3][3];
    QList<const Lamp *> unplaced, all;
    for (const Lamp &l : lamps)
    {
        all.append(&l);
        if (!l.placed)
        {
            unplaced.append(&l);
            continue;
        }
        const int si = l.x < -rw * 0.15 ? 0 : l.x > rw * 0.15 ? 2 : 1;
        const int di = l.z < rd / 3 ? 0 : l.z > rd * 2 / 3 ? 2 : 1;
        area[di][si].append(&l);
    }
    QJsonArray areas;
    QStringList areaText;
    for (int d = 0; d < 3; d++)
        for (int s = 0; s < 3; s++)
        {
            if (area[d][s].isEmpty())
                continue;
            const QJsonObject a = describe(area[d][s]);
            const QString name = QString("%1 %2").arg(depths[d], sides[s]);
            areas.append(QJsonObject{ { "area", name }, { "fixtures", qint64(area[d][s].size()) }, { "look", a } });
            areaText << QString("%1: %2").arg(name, a.value("text").toString());
        }
    if (!unplaced.isEmpty())
        areaText << QString("not placed in the room: %1").arg(describe(unplaced).value("text").toString());

    QHash<quint32, const Lamp *> byId;
    for (const Lamp &l : lamps)
        byId.insert(l.id, &l);
    QJsonArray groupsOut;
    QStringList groupText;
    QList<FixtureGroup *> groups = m_doc->fixtureGroups();
    std::stable_sort(groups.begin(), groups.end(), [](FixtureGroup *a, FixtureGroup *b) { return a->fixtureList().size() > b->fixtureList().size(); });
    for (const FixtureGroup *g : groups)
    {
        QList<const Lamp *> list;
        for (quint32 id : g->fixtureList())
            if (byId.contains(id))
                list.append(byId.value(id));
        if (list.isEmpty() || groupsOut.size() >= 24)
            continue;
        const QJsonObject a = describe(list);
        groupsOut.append(QJsonObject{ { "group", g->name() }, { "fixtures", qint64(list.size()) }, { "look", a } });
        groupText << QString("%1: %2").arg(g->name(), a.value("text").toString());
    }
    // Moving Heads: wohin sie zeigen
    QStringList moving;
    for (const Lamp &l : lamps)
        if (l.decoded.contains("pan") || l.decoded.contains("tilt"))
        {
            QString m = l.name + " pointing";
            if (l.decoded.value("pan").toObject().contains("deg")) m += QString(" pan %1°").arg(l.decoded.value("pan").toObject().value("deg").toInt());
            if (l.decoded.value("tilt").toObject().contains("deg")) m += QString(" tilt %1°").arg(l.decoded.value("tilt").toObject().value("deg").toInt());
            if (l.hasTarget) m += QString(" (aimed in the room plan at x %1 m, %2 m from the front)").arg(std::round(l.tx * 10) / 10).arg(std::round(l.tz * 10) / 10);
            moving << m + (l.level > 0.01 ? QString() : " (dark)");
        }
    const QJsonObject total = describe(all);
    QString text = QString("%1: %2 of %3 fixtures on").arg(look.title).arg(total.value("on").toInt()).arg(lamps.size());
    if (total.value("on").toInt() > 0)
        text += QString(", overall %1").arg(total.value("text").toString().section(" (", 0, 0));
    text += ".";
    if (!areaText.isEmpty())
        text += " By area (seen from the audience): " + areaText.join("; ") + ".";
    if (!groupText.isEmpty())
        text += " By group: " + groupText.join("; ") + ".";
    if (!moving.isEmpty())
        text += " Moving heads: " + moving.join("; ") + ".";
    if (!notes.isEmpty())
        text += " Note: " + notes.join(" ");
    return QJsonObject{ { "title", look.title }, { "description", text }, { "areas", areas }, { "groups", groupsOut },
                        { "movingHeads", QJsonArray::fromStringList(moving) }, { "notes", QJsonArray::fromStringList(notes) } };
}

/*********************************************************************
 * 3D-Bild über einen offenen Browser
 *********************************************************************/

QJsonObject LdcMcp::toolRender3d(const QJsonObject &args, QString &error)
{
    Look look;
    if (!resolveLook(args, look, error))
        return QJsonObject();
    if (m_api->subscribers("project") == 0)
    {
        error = "No LightDeck browser is open right now, so there is no 3D view to take a picture of. Use render_plan (2D floor plan "
                "drawn by the server) or ask the user to open LightDeck in a browser.";
        return QJsonObject();
    }
    if (m_pending3d.size() >= 4)
    {
        error = "Several 3D pictures are already being made - try again in a few seconds.";
        return QJsonObject();
    }
    const QString camera = args.value("camera").toString("front");
    if (camera != "front" && camera != "top" && camera != "side")
    {
        error = "\"camera\" must be front, top or side.";
        return QJsonObject();
    }
    const QString id = QString::number(QRandomGenerator::system()->generate64(), 16);
    QJsonObject req{ { "id", id }, { "camera", camera }, { "title", look.title }, { "live", look.live } };
    if (!look.live)
    {
        // Werte als ganze Universes (1-basiert wie das Ereignis universe.values), nur Universes mit Lampen
        QHash<quint32, QJsonArray> unis;
        for (const Fixture *fx : m_doc->fixtures())
            if (!unis.contains(fx->universe()))
            {
                QJsonArray z;
                for (int i = 0; i < 512; i++)
                    z.append(0);
                unis.insert(fx->universe(), z);
            }
        for (auto it = look.values.constBegin(); it != look.values.constEnd(); ++it)
        {
            const Fixture *fx = m_doc->fixture(it.key());
            if (fx == nullptr)
                continue;
            QJsonArray &u = unis[fx->universe()];
            for (auto c = it.value().constBegin(); c != it.value().constEnd(); ++c)
            {
                const quint32 a = fx->address() + c.key();
                if (a < 512)
                    u.replace(int(a), int(c.value()));
            }
        }
        QJsonObject uo;
        for (auto it = unis.constBegin(); it != unis.constEnd(); ++it)
            uo.insert(QString::number(it.key() + 1), it.value());
        req.insert("universes", uo);
    }
    Pending3d pd;
    pd.title = look.title;
    pd.camera = camera;
    pd.notes = look.notes;
    m_pending3d.insert(id, pd);
    m_deferred = id;
    m_api->notify("project", "mcp.snapshot.request", req);
    QTimer::singleShot(LDC_MCP_SNAPSHOT_MS, this, [this, id]() {
        finish3d(id, QByteArray(), "No LightDeck browser answered within 8 seconds (closed, in the background or too slow). Use render_plan "
                                   "for a 2D floor plan instead, or ask the user to open LightDeck in a browser on a PC or tablet.");
    });
    return QJsonObject();
}

void LdcMcp::finish3d(const QString &id, const QByteArray &png, const QString &error)
{
    if (!m_pending3d.contains(id))
        return;
    const Pending3d pd = m_pending3d.take(id);
    m_api->notify("project", "mcp.snapshot.done", QJsonObject{ { "id", id } });
    QJsonObject result;
    if (!error.isEmpty())
        result = QJsonObject{ { "content", QJsonArray{ QJsonObject{ { "type", "text" }, { "text", error } } } }, { "isError", true } };
    else
    {
        QImage img;
        img.loadFromData(png, "PNG");
        const QJsonObject info{ { "title", pd.title }, { "camera", pd.camera }, { "width", img.width() }, { "height", img.height() },
                                { "bytes", png.size() }, { "notes", QJsonArray::fromStringList(pd.notes) },
                                { "hint", "3D view rendered by an open LightDeck browser (same light simulation as the app). Haze and beams are simulated." } };
        result = QJsonObject{ { "content", QJsonArray{ QJsonObject{ { "type", "image" }, { "data", QString::fromLatin1(png.toBase64()) }, { "mimeType", "image/png" } },
                                                       QJsonObject{ { "type", "text" }, { "text", QString::fromUtf8(QJsonDocument(info).toJson(QJsonDocument::Compact)) } } } },
                              { "isError", false } };
        if (pd.protocol != "2025-03-26")
            result.insert("structuredContent", info);
    }
    m_api->addLog("KI: " + pd.client, "mcp", pd.addr, "mcp.render_3d", QString("%1 ms").arg(pd.started.elapsed()),
                  error.left(160));
    if (pd.resp)
        sendJson(pd.resp, 200, rpcResult(pd.rpcId, result));
}

QJsonValue LdcMcp::snapshotReply(const QJsonObject &params, QString &errCode, QString &errMsg)
{
    const QString id = params.value("id").toString().left(40);
    if (!m_pending3d.contains(id))
    {
        errCode = "notfound"; errMsg = "Anfrage nicht (mehr) offen";
        return QJsonValue();
    }
    QString data = params.value("png").toString();
    if (data.size() > LDC_MCP_SNAPSHOT_MAX)
    {
        errCode = "invalid"; errMsg = "Bild zu groß";
        return QJsonValue();
    }
    if (data.startsWith("data:image/png;base64,"))
        data = data.mid(22);
    QByteArray png = QByteArray::fromBase64(data.toLatin1());
    QImage img;
    if (!png.startsWith("\x89PNG\r\n\x1a\n") || !img.loadFromData(png, "PNG") || img.width() < 16 || img.height() < 16)
    {
        errCode = "invalid"; errMsg = "Kein gültiges PNG-Bild";
        return QJsonValue();
    }
    if (img.width() > 1280 || img.height() > 1280)
    {
        // zu groß (z. B. Bildschirm mit hoher Auflösung): verkleinern und neu packen
        img = img.scaled(1024, 1024, Qt::KeepAspectRatio, Qt::SmoothTransformation);
        png.clear();
        QBuffer buf(&png);
        buf.open(QIODevice::WriteOnly);
        img.save(&buf, "PNG");
    }
    finish3d(id, png, QString());
    return QJsonObject{ { "ok", true } };
}

/*********************************************************************
 * Licht zum Ansehen (nur mit Schalter)
 *********************************************************************/

QString LdcMcp::liveShowRunning() const
{
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QSet<quint32> songChasers, planChasers;
    for (const QJsonValue &s : pd->value("songs").toArray())
        if (s.toObject().value("chaser").isDouble())
            songChasers.insert(quint32(s.toObject().value("chaser").toInteger()));
    for (const QJsonValue &s : pd->value("servicePlans").toArray())
        if (s.toObject().value("chaser").isDouble())
            planChasers.insert(quint32(s.toObject().value("chaser").toInteger()));
    for (const Function *f : m_doc->functions())
    {
        const Chaser *c = qobject_cast<const Chaser *>(f);
        if (c == nullptr || !c->isRunning())
            continue;
        if (songChasers.contains(c->id()))
            return QString("the song cue list \"%1\"").arg(c->name());
        bool service = planChasers.contains(c->id());
        for (const ChaserStep &st : c->steps())
            service = service || songChasers.contains(st.fid);
        if (service)
            return QString("the service cue list \"%1\"").arg(c->name());
    }
    return QString();
}

QJsonObject LdcMcp::previewJson() const
{
    if (m_preview.function < 0)
        return QJsonObject{ { "active", false } };
    return QJsonObject{ { "active", true }, { "name", m_preview.name }, { "function", m_preview.function }, { "client", m_preview.client },
                        { "until", m_preview.until.toUTC().toString(Qt::ISODate) },
                        { "seconds", qMax<qint64>(0, QDateTime::currentDateTime().secsTo(m_preview.until)) } };
}

void LdcMcp::stopPreview(const QString &why)
{
    if (m_preview.function < 0)
        return;
    const quint32 fid = quint32(m_preview.function);
    const QString name = m_preview.name;
    m_preview = Preview();
    if (m_previewTimer)
        m_previewTimer->stop();
    QString ec, em;
    if (const Function *f = m_doc->function(fid))
        if (f->isRunning())
            m_api->callInternal(LdcAuth::Technician, QStringLiteral("KI: Ansehen"), "function.stop", QJsonObject{ { "id", qint64(fid) } }, ec, em);
    m_api->addLog(QStringLiteral("KI: Ansehen"), "mcp", QString(), "mcp.preview.stop", name + " (" + why + ")");
    m_api->notify("project", "mcp.preview", QJsonObject{ { "active", false }, { "name", name }, { "reason", why } });
}

void LdcMcp::previewTick()
{
    if (m_preview.function < 0)
        return;
    if (QDateTime::currentDateTime() >= m_preview.until)
        stopPreview("timeout");
    else if (!m_allowPreview || !m_enabled)
        stopPreview("off");
    else if (!liveShowRunning().isEmpty())
        stopPreview("service");
    else if (m_doc->function(quint32(m_preview.function)) == nullptr || !m_doc->function(quint32(m_preview.function))->isRunning())
        stopPreview("stopped");
}

QJsonObject LdcMcp::toolPreviewLive(const QJsonObject &args, QString &error)
{
    if (!m_allowPreview)
    {
        error = "Switching on the real lights for viewing is not allowed on this device. An admin can allow it in LightDeck "
                "(Zugang & PINs > KI-Assistent: \"KI darf zum Ansehen Licht einschalten\"). Use render_plan or render_3d instead.";
        return QJsonObject();
    }
    const QString running = liveShowRunning();
    if (!running.isEmpty())
    {
        error = QString("Not now: %1 is running live. The AI never switches lights during a service or a song. Use render_plan or render_3d.").arg(running);
        return QJsonObject();
    }
    if (!args.contains("scene") && !args.contains("song"))
    {
        error = "Give \"scene\" or \"song\" (+ \"part\") to show.";
        return QJsonObject();
    }
    Look look;
    if (!resolveLook(args, look, error))
        return QJsonObject();
    const int seconds = qBound(10, args.value("seconds").toInt(LDC_MCP_PREVIEW_DEFAULT), LDC_MCP_PREVIEW_MAX);
    if (m_preview.function >= 0)
        stopPreview("replaced");
    QString err;
    apiWrite("function.start", QJsonObject{ { "id", look.function } }, err);
    if (!err.isEmpty())
    {
        error = err;
        return QJsonObject();
    }
    m_preview.function = look.function;
    m_preview.name = functionName(quint32(look.function));   // Name der Funktion (in der Sprache des Projekts) für den Hinweis
    m_preview.client = m_curClient;
    m_preview.session = m_curSession;
    m_preview.until = QDateTime::currentDateTime().addSecs(seconds);
    if (m_previewTimer == nullptr)
    {
        m_previewTimer = new QTimer(this);
        m_previewTimer->setInterval(1000);
        connect(m_previewTimer, &QTimer::timeout, this, &LdcMcp::previewTick);
    }
    m_previewTimer->start();
    ChangeEntry &e = addChange(QString("Zum Ansehen eingeschaltet: „%1“").arg(m_preview.name));
    e.functions = { quint32(look.function) };
    e.undoable = false;
    e.note = "Ändert nichts am Projekt – endet von selbst oder mit „Stopp“";
    m_api->notify("project", "mcp.preview", previewJson());
    return QJsonObject{ { "showing", look.title }, { "function", functionRef(quint32(look.function)) }, { "seconds", seconds },
                        { "notes", QJsonArray::fromStringList(look.notes) },
                        { "hint", QString("The real lights now show it for %1 s (then they switch off by themselves). Call stop_preview when done. "
                                          "Everybody in LightDeck sees a notice with a stop button.").arg(seconds) } };
}

QJsonObject LdcMcp::toolStopPreview(const QJsonObject &args, QString &error)
{
    Q_UNUSED(args)
    Q_UNUSED(error)
    const QString name = m_preview.name;
    const bool was = m_preview.function >= 0;
    stopPreview("ai");
    return QJsonObject{ { "stopped", was ? QJsonValue(name) : QJsonValue() } };
}

/*********************************************************************
 * Werkzeuge registrieren
 *********************************************************************/

void LdcMcp::registerViewTools()
{
    using namespace std::placeholders;
    QJsonObject plan = lookProps();
    plan.insert("labels", sBool("Write fixture names next to the fixtures (default true)"));
    addTool("render_plan", "Floor plan picture",
            "Picture (PNG, about 1024 px wide) of the room seen from above, drawn by LightDeck: room and stage, fixtures at their places "
            "in the colour and brightness of the current live output - or of a scene / song part, computed from its values WITHOUT "
            "switching anything on. Light pools and beams are hinted, a legend shows the groups. Always available (no browser needed). "
            "For a text version use describe_look.",
            QJsonObject{ { "type", "object" }, { "properties", plan } }, std::bind(&LdcMcp::toolRenderPlan, this, _1, _2));
    addTool("describe_look", "Describe the look",
            "Text description of a look - current live output, a scene or a song part (computed from the values, nothing is switched "
            "on): per area of the room (front/middle/back x left/centre/right as seen from the audience) and per group, colour in words "
            "and hex, brightness in %, where moving heads point. Good for judging a look without looking at a picture.",
            QJsonObject{ { "type", "object" }, { "properties", lookProps() } }, std::bind(&LdcMcp::toolDescribeLook, this, _1, _2));
    QJsonObject r3 = lookProps();
    r3.insert("camera", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "front", "top", "side" } },
                                     { "description", "View: front (from the audience, default), top (from above), side" } });
    addTool("render_3d", "3D picture",
            "Picture of the 3D view of LightDeck (beams, haze, room) for the live output or a scene / song part - nothing is switched on. "
            "Needs LightDeck open in a browser (PC or tablet); waits up to 8 seconds. If no browser answers, use render_plan.",
            QJsonObject{ { "type", "object" }, { "properties", r3 } }, std::bind(&LdcMcp::toolRender3d, this, _1, _2));
    QJsonObject pv = lookProps();
    pv.insert("seconds", sInt("How long the lights stay on (default 120, max 300); then they switch off by themselves", 10, LDC_MCP_PREVIEW_MAX));
    addTool("preview_live", "Show on the real lights",
            "Switch on a scene or song part on the REAL lights so the user can look at it (e.g. at home). Only if an admin allowed it "
            "(switch \"KI darf zum Ansehen Licht einschalten\", default off), never while a service cue list or a song is running live. "
            "Switches off by itself after the given time; everybody in LightDeck sees a notice with a stop button. Prefer render_plan/"
            "render_3d; use this only when the user wants to see it in the room. Call stop_preview when done.",
            QJsonObject{ { "type", "object" }, { "properties", pv } }, std::bind(&LdcMcp::toolPreviewLive, this, _1, _2), Role::Prepare, false, true);
    addTool("stop_preview", "Stop showing",
            "Switch off what preview_live switched on.",
            QJsonObject{ { "type", "object" }, { "properties", QJsonObject() } }, std::bind(&LdcMcp::toolStopPreview, this, _1, _2), Role::Prepare, false, true);
}
