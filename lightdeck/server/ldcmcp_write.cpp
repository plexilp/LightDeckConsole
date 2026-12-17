/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmcp_write.cpp – MCP Stufe M2: Werkzeuge zum Anlegen (Szenen, Lieder, Effekte, Abläufe, Planer, Gruppen, Paletten)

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
 * Alle Werkzeuge hier brauchen die Rolle „prepare“ (tools/list zeigt sie sonst nicht, tools/call lehnt sie ab) und rufen die API v2
 * mit Techniker-Rechten (LdcAuth::Technician) – also nie Admin-Methoden (Zugänge, Netzwerk, Updates, Projekt öffnen …) und keine
 * Lampen anlegen/löschen/umadressieren (dafür gibt es hier kein Werkzeug). Rechnungen (Gruppenwerte → Kanäle, Lied-Teile,
 * Planer) laufen im gemeinsamen JS-Kern (ldcmcp_core.cpp). Vor der ersten Änderung einer Sitzung: Sicherung; jede Änderung kommt
 * ins Protokoll mit Rückgängig und markiert Angelegtes (ldcmcp_changes.cpp).
 * Texte an das Modell sind englisch, Kurzbeschreibungen im Protokoll deutsch (die Oberfläche übersetzt sie mit tServer).
 */

#include <QJsonDocument>
#include <QRegularExpression>
#include <QColor>
#include <QDate>
#include <cmath>

#include "ldcmcp.h"
#include "ldcapi.h"
#include "ldcauth.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "fixture.h"
#include "fixturegroup.h"
#include "function.h"
#include "scene.h"
#include "qlcpalette.h"
#include "qlcchannel.h"

QString ldcMcpChanRole(const QLCChannel *ch);

#define LDC_MCP_MAX_TARGETS 64       ///< Gruppen/Lampen je Szene
#define LDC_MCP_MAX_PARTS 30         ///< Teile je Lied
#define LDC_MCP_MAX_ORDER 100        ///< Schritte der Reihenfolge
#define LDC_MCP_MAX_STEPS 200        ///< Schritte eines Ablaufs
#define LDC_MCP_MAX_NAME 80
#define LDC_MCP_MAX_HUMAN_EDITS 20   ///< von Menschen angelegte Szenen/Lieder, die eine Sitzung ändern darf (nur mit Einstellung)

namespace
{
QString fold(const QString &s) { return s.simplified().toLower(); }

QJsonObject sStr(const QString &d) { return QJsonObject{ { "type", "string" }, { "description", d } }; }
QJsonObject sNum(const QString &d, double lo, double hi) { return QJsonObject{ { "type", "number" }, { "minimum", lo }, { "maximum", hi }, { "description", d } }; }
QJsonObject sInt(const QString &d, int lo, int hi) { return QJsonObject{ { "type", "integer" }, { "minimum", lo }, { "maximum", hi }, { "description", d } }; }
QJsonObject sBool(const QString &d) { return QJsonObject{ { "type", "boolean" }, { "description", d } }; }
QJsonObject sRef(const QString &d) { return QJsonObject{ { "type", QJsonArray{ "string", "integer" } }, { "description", d } }; }
QJsonObject sArr(const QJsonObject &items, const QString &d, int max)
{
    return QJsonObject{ { "type", "array" }, { "items", items }, { "maxItems", max }, { "description", d } };
}
QJsonObject sObj(const QJsonObject &props, const QStringList &required = {})
{
    QJsonObject o{ { "type", "object" }, { "properties", props } };
    if (!required.isEmpty())
        o.insert("required", QJsonArray::fromStringList(required));
    return o;
}
/** Werte für eine Gruppe/Lampe (create_scene, update_scene, Basis eines Lieds) */
QJsonObject valueProps()
{
    return QJsonObject{
        { "color", sStr("Colour as hex #rrggbb, without brightness (e.g. #ff8800 warm orange, #ffd9a8 warm white). Fixtures with white "
                        "and/or amber channels use them automatically for the white/warm part of the colour (project option, on by default); "
                        "white/amber given here override that. UV is never mixed in automatically.") },
        { "intensity", sNum("Brightness in % (0-100). Default: keeps the current brightness, or 100 % for a fixture that was dark.", 0, 100) },
        { "white", sNum("White channel in % (only fixtures with a white channel)", 0, 100) },
        { "amber", sNum("Amber channel in % (only fixtures with amber)", 0, 100) },
        { "uv", sNum("UV channel in % (only fixtures with UV)", 0, 100) },
        { "palette", sRef("Existing palette (name or id from list_palettes) to apply - preferred over fixed values when one fits") },
        { "pan", sNum("Pan in degrees (moving heads only)", 0, 720) },
        { "tilt", sNum("Tilt in degrees (moving heads only)", 0, 360) },
        { "program", sStr("Named range of a channel (capability), e.g. a colour macro, gobo or program name from get_fixture") },
    };
}
QJsonObject targetSchema(const QString &key, const QString &what)
{
    QJsonObject p = valueProps();
    p.insert(key, sRef(what));
    return sObj(p, { key });
}
/** Ziel für Lied-Änderungen: { group } oder { fixtures } */
QJsonObject songTargetProps()
{
    return QJsonObject{ { "group", sRef("Group name or id (preferred)") },
                        { "fixtures", sArr(sRef("Fixture name or id"), "Single fixtures instead of a group (only as exception)", 64) } };
}
QJsonObject partSchema(bool update)
{
    QJsonObject colors = songTargetProps();
    colors.insert("color", sStr("Colour hex #rrggbb"));
    colors.insert("intensity", sNum("Brightness in % (default: the fixture's brightness in the base)", 0, 100));
    QJsonObject energies = songTargetProps();
    energies.insert("energy", sInt("Energy steps for this group (+1 = 10 % brighter, -3 = 30 % darker)", -10, 10));
    QJsonObject chans = songTargetProps();
    chans.insert("role", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "white", "amber", "uv", "strobe", "dimmer", "zoom", "colorWheel",
                                                                                 "gobo", "prism", "cct", "red", "green", "blue" } },
                                      { "description", "Channel kind (role); only fixtures having it are changed" } });
    chans.insert("value", sInt("DMX value 0-255", 0, 255));
    chans.insert("percent", sNum("Or value in % (0-100)", 0, 100));
    QJsonObject p{
        { "name", sStr(update ? "Name of an existing part to change (or a new part to add)" : "Part name, e.g. \"Strophe 1\", \"Refrain\" (default: from the kind)") },
        { "kind", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "intro", "verse", "prechorus", "chorus", "bridge", "instrumental", "outro", "ending" } },
                               { "description", "Kind of part (sets tile colour and default name)" } } },
        { "energy", sInt("Energy steps for all fixtures relative to the base (+1 = 10 % brighter). Typical: verse 0, chorus +2, bridge -2, outro -3", -10, 10) },
        { "groupEnergy", sArr(sObj(energies), "Energy steps for single groups", 16) },
        { "colors", sArr(sObj(colors), "Colour changes per group relative to the base", 16) },
        { "channels", sArr(sObj(chans), "Exact channel values by role (e.g. white 200 on the front group)", 16) },
        { "effects", sArr(sRef("Effect function (RGB matrix, EFX, sequence, cue list) name or id"), "Effects that run during this part (sparingly)", 8) },
        { "fade", sNum("Fade time into this part in seconds (default 2)", 0, 60) },
        { "tileColor", sStr("Tile colour hex in the song editor (default: by kind)") },
        { "notes", sStr("Notes for this part for sound and light, shown while it runs (e.g. \"Chor hoch, mehr Hall\"); empty string removes") },
    };
    if (update)
    {
        p.insert("id", sStr("Part id (from get_song) instead of the name"));
        p.insert("rename", sStr("New name for the part"));
    }
    return sObj(p);
}
}

/*********************************************************************
 * Hilfen
 *********************************************************************/

QJsonValue LdcMcp::apiWrite(const QString &method, const QJsonObject &params, QString &error)
{
    QString errCode, errMsg;
    const QJsonValue v = m_api->callInternal(LdcAuth::Technician, "KI: " + m_curClient, method, params, errCode, errMsg);
    if (!errCode.isEmpty())
        error = QString("%1 failed: %2").arg(method, errMsg);
    return v;
}

qint64 LdcMcp::resolveGroup(const QJsonValue &v, QString &error) const
{
    if (v.isDouble())
    {
        if (m_doc->fixtureGroup(quint32(v.toInteger(-1))) != nullptr)
            return v.toInteger();
        error = QString("No group with id %1. Use list_groups.").arg(v.toInteger(-1));
        return -1;
    }
    const QString want = fold(v.toString());
    QList<FixtureGroup *> part;
    for (FixtureGroup *g : m_doc->fixtureGroups())
    {
        if (fold(g->name()) == want)
            return g->id();
        if (!want.isEmpty() && fold(g->name()).contains(want))
            part.append(g);
    }
    if (part.size() == 1)
        return part.first()->id();
    QStringList names;
    for (FixtureGroup *g : m_doc->fixtureGroups())
        names << g->name();
    error = QString("Group \"%1\" not found%2. Groups: %3").arg(v.toString().left(60), part.size() > 1 ? " (several match)" : "",
                                                                  names.isEmpty() ? QString("none") : names.mid(0, 40).join(", "));
    return -1;
}

qint64 LdcMcp::resolveFixture(const QJsonValue &v, QString &error) const
{
    if (v.isDouble())
    {
        if (m_doc->fixture(quint32(v.toInteger(-1))) != nullptr)
            return v.toInteger();
        error = QString("No fixture with id %1. Use list_fixtures.").arg(v.toInteger(-1));
        return -1;
    }
    const QString want = fold(v.toString());
    QList<Fixture *> part;
    for (Fixture *fx : m_doc->fixtures())
    {
        if (fold(fx->name()) == want)
            return fx->id();
        if (!want.isEmpty() && fold(fx->name()).contains(want))
            part.append(fx);
    }
    if (part.size() == 1)
        return part.first()->id();
    error = QString("Fixture \"%1\" not found%2. Use list_fixtures.").arg(v.toString().left(60), part.size() > 1 ? " (several match)" : "");
    return -1;
}

QString LdcMcp::uniqueFunctionName(const QString &want) const
{
    QString n = want.left(120);
    for (int i = 2; m_doc->functionByName(n) != nullptr; i++)
        n = QString("%1 (%2)").arg(want.left(110)).arg(i);
    return n;
}

bool LdcMcp::isAiSong(const QString &songId) const
{
    return LdcProjectData::forDoc(m_doc)->value("aiCreated").toObject().value("songs").toObject().contains(songId);
}

bool LdcMcp::mayModify(const QString &what, const QString &key, bool aiOwned, const QString &hint, QString &error)
{
    // Standard: die KI ändert nur, was eine KI angelegt hat (Markierung „von KI“, egal aus welcher Sitzung). Von Menschen
    // Angelegtes nur mit der Einstellung des Admins – und dann höchstens LDC_MCP_MAX_HUMAN_EDITS Dinge je Sitzung.
    // Eine Zusage des Modells („confirm“) zählt nicht: das Modell bestätigt sich das selbst.
    if (aiOwned)
        return true;
    if (!m_allowEditHuman)
    {
        error = QString("%1 was made by a person. By default the AI may only change what an AI created.%2 Changing existing scenes and "
                        "songs must be allowed by an admin in LightDeck (Zugang & PINs > KI-Assistent).").arg(what, hint);
        return false;
    }
    WriteSession &ws = m_writeSessions[m_curSession];
    if (!ws.humanEdits.contains(key) && ws.humanEdits.size() >= LDC_MCP_MAX_HUMAN_EDITS)
    {
        error = QString("This session already changed %1 things made by people (max %1). Ask the user to check the result first, then "
                        "start a new session.%2").arg(LDC_MCP_MAX_HUMAN_EDITS).arg(hint);
        return false;
    }
    ws.humanEdits.insert(key);
    return true;
}

qint64 LdcMcp::copyScene(quint32 id, QString &error)
{
    const Function *f = m_doc->function(id);
    const Scene *scene = qobject_cast<const Scene *>(f);
    if (scene == nullptr)
    {
        error = "Scene not found.";
        return -1;
    }
    const QJsonObject sc = api("scene.get", QJsonObject{ { "id", qint64(id) } }).toObject();
    QJsonArray values;
    for (const QJsonValue &v : sc.value("values").toArray())
        if (!v.toObject().value("value").isNull())
            values.append(QJsonObject{ { "fixture", v.toObject().value("fixture") }, { "channel", v.toObject().value("channel") },
                                       { "value", v.toObject().value("value") } });
    const QString name = uniqueFunctionName(QString("%1 (KI)").arg(f->name().left(LDC_MCP_MAX_NAME - 5)));
    const qint64 nid = apiWrite("scene.create", QJsonObject{ { "name", name }, { "values", values } }, error).toObject().value("id").toInteger(-1);
    if (!error.isEmpty() || nid < 0)
        return -1;
    QJsonArray grp;
    for (quint32 g : scene->fixtureGroups())
        grp.append(qint64(g));
    if (!grp.isEmpty())
        apiWrite("scene.values.set", QJsonObject{ { "id", nid }, { "values", QJsonArray() }, { "groups", grp } }, error);
    if (!f->path(true).isEmpty())
        apiWrite("function.path.set", QJsonObject{ { "id", nid }, { "path", f->path(true) } }, error);
    apiWrite("function.speed.set", QJsonObject{ { "id", nid }, { "fadeIn", qint64(f->fadeInSpeed()) }, { "fadeOut", qint64(f->fadeOutSpeed()) } }, error);
    error.clear();
    return nid;
}

QString LdcMcp::whereToSee(const QString &type)
{
    if (type == "Scene") return "In LightDeck: Einrichten > Szenen (the robot mark shows it was made by the AI; '✓ uebernehmen' accepts it).";
    if (type == "song") return "In LightDeck: Einrichten > Lieder (parts, order, preview with 'Probieren'); the song cue list is in Ablauf.";
    if (type == "RGBMatrix") return "In LightDeck: Einrichten > RGB-Muster.";
    if (type == "EFX") return "In LightDeck: Einrichten > Bewegungen.";
    if (type == "Chaser") return "In LightDeck: area Ablauf (and Einrichten > Ablauf lists).";
    if (type == "plan") return "In LightDeck: Einrichten > Gottesdienst > Planer (saved plan) and the area Ablauf (cue list).";
    if (type == "group") return "In LightDeck: Einrichten > Gruppen.";
    if (type == "palette") return "In LightDeck: Einrichten > Paletten.";
    return "In LightDeck: Einrichten > Alle Funktionen.";
}

static bool readPct(const QJsonObject &o, const char *key, int &out, QString &error)
{
    if (!o.contains(key))
        return true;
    const double v = o.value(key).toDouble(-1);
    if (!o.value(key).isDouble() || v < 0 || v > 100)
    {
        error = QString("\"%1\" must be a number 0-100 (%)").arg(key);
        return false;
    }
    out = int(std::lround(v * 2.55));
    return true;
}

static bool readHex(const QJsonValue &v, QString &out, QString &error)
{
    QString s = v.toString().trimmed();
    if (!s.startsWith('#'))
        s.prepend('#');
    static const QRegularExpression rx("^#[0-9a-fA-F]{6}$");
    if (!rx.match(s).hasMatch())
    {
        error = QString("Colour \"%1\" must be hex #rrggbb").arg(v.toString().left(20));
        return false;
    }
    out = s.toLower();
    return true;
}

QJsonArray LdcMcp::sceneTargets(const QJsonObject &args, QList<quint32> &usedGroups, QStringList &warnings, QString &error)
{
    QJsonArray targets;
    const QJsonArray groups = args.value("groups").toArray(), fixtures = args.value("fixtures").toArray();
    if (groups.size() + fixtures.size() > LDC_MCP_MAX_TARGETS)
    {
        error = QString("Too many entries (max %1 groups + fixtures).").arg(LDC_MCP_MAX_TARGETS);
        return QJsonArray();
    }
    auto build = [&](const QJsonObject &o, const QList<quint32> &ids, const QString &label) -> bool {
        QJsonObject t{ { "label", label } };
        QJsonArray fx;
        for (quint32 id : ids)
            fx.append(qint64(id));
        t.insert("fixtures", fx);
        if (o.contains("color"))
        {
            QString hex;
            if (!readHex(o.value("color"), hex, error))
                return false;
            t.insert("hex", hex);
        }
        int lv = -1;
        if (!readPct(o, "intensity", lv, error))
            return false;
        if (lv >= 0)
            t.insert("level", lv);
        QJsonObject ex;
        for (const auto &k : { std::make_pair("white", "w"), std::make_pair("amber", "a"), std::make_pair("uv", "uv") })
        {
            int v = -1;
            if (!readPct(o, k.first, v, error))
                return false;
            if (v >= 0)
                ex.insert(k.second, v);
        }
        if (!ex.isEmpty())
            t.insert("ex", ex);
        QJsonArray chans;
        if (o.contains("palette"))
        {
            // Palette wie im Szenen-Editor (palette.values) – nur die Werte, die die Lampen haben
            const QJsonArray list = api("palette.list").toArray();
            qint64 pid = -1;
            QStringList names;
            for (const QJsonValue &pv : list)
            {
                const QJsonObject p = pv.toObject();
                names << p.value("name").toString();
                if ((o.value("palette").isDouble() && p.value("id").toInteger() == o.value("palette").toInteger())
                    || fold(p.value("name").toString()) == fold(o.value("palette").toString()))
                    pid = p.value("id").toInteger();
            }
            if (pid < 0)
            {
                error = QString("Palette \"%1\" not found. Palettes: %2").arg(o.value("palette").toVariant().toString().left(60),
                                                                              names.isEmpty() ? QString("none") : names.mid(0, 40).join(", "));
                return false;
            }
            QString ec, em;
            const QJsonArray vals = m_api->callInternal(LdcAuth::Technician, "KI", "palette.values",
                                                        QJsonObject{ { "id", pid }, { "fixtures", fx } }, ec, em).toArray();
            if (vals.isEmpty())
                warnings << QString("%1: the palette has no channels these fixtures have, ignored.").arg(label);
            for (const QJsonValue &v : vals)
                chans.append(v);
        }
        if (o.contains("pan") || o.contains("tilt"))
        {
            // Grad → DMX wie eine Pan/Tilt-Palette von QLC+ (mit dem Bewegungsbereich der Lampe)
            const bool both = o.contains("pan") && o.contains("tilt");
            QLCPalette pal(both ? QLCPalette::PanTilt : o.contains("pan") ? QLCPalette::Pan : QLCPalette::Tilt);
            if (both)
                pal.setValue(int(o.value("pan").toDouble()), int(o.value("tilt").toDouble()));
            else
                pal.setValue(int(o.value(o.contains("pan") ? "pan" : "tilt").toDouble()));
            const QList<SceneValue> sv = pal.valuesFromFixtures(m_doc, ids);
            if (sv.isEmpty())
                warnings << QString("%1: pan/tilt - no fixture here can move (no pan/tilt channel), ignored.").arg(label);
            for (const SceneValue &s : sv)
                chans.append(QJsonObject{ { "fixture", qint64(s.fxi) }, { "channel", qint64(s.channel) }, { "value", int(s.value) } });
        }
        if (!chans.isEmpty())
            t.insert("chans", chans);
        if (o.contains("program"))
            t.insert("caps", QJsonArray{ QJsonObject{ { "name", o.value("program").toString().left(80) } } });
        if (o.value("clear").toBool())
            t.insert("clear", true);
        if (o.contains("likeGroup"))
            t.insert("likeGroup", o.value("likeGroup"));
        if (t.size() <= 2)
        {
            error = QString("%1: no value given (color, intensity, white, amber, uv, palette, pan, tilt or program).").arg(label);
            return false;
        }
        targets.append(t);
        return true;
    };
    for (const QJsonValue &gv : groups)
    {
        const QJsonObject o = gv.toObject();
        const qint64 gid = resolveGroup(o.value("group"), error);
        if (gid < 0)
            return QJsonArray();
        const FixtureGroup *g = m_doc->fixtureGroup(quint32(gid));
        if (!usedGroups.contains(quint32(gid)))
            usedGroups.append(quint32(gid));
        if (!build(o, g->fixtureList(), "Group " + g->name()))
            return QJsonArray();
    }
    for (const QJsonValue &fv : fixtures)
    {
        const QJsonObject o = fv.toObject();
        const qint64 fid = resolveFixture(o.value("fixture"), error);
        if (fid < 0)
            return QJsonArray();
        if (!build(o, { quint32(fid) }, "Fixture " + m_doc->fixture(quint32(fid))->name()))
            return QJsonArray();
    }
    return targets;
}

QJsonObject LdcMcp::computeScene(const QJsonArray &current, const QJsonArray &targets, QString &error)
{
    return coreCall("scenecore", "applySceneSpecData", QJsonArray{ current, targets, coreEnvData() }, error).toObject();
}

/** Ordnerangabe prüfen (wie function.path.set: höchstens 4 Ebenen, 120 Zeichen) */
static bool checkFolder(const QJsonObject &args, QString &error)
{
    if (!args.contains("folder"))
        return true;
    const QString f = args.value("folder").toString();
    if (f.size() > 120 || f.count('/') > 3)
    {
        error = "\"folder\": at most 4 levels and 120 characters, e.g. \"Szenen/Gottesdienst\".";
        return false;
    }
    return true;
}

static bool checkName(const QString &name, QString &error)
{
    if (name.simplified().isEmpty() || name.size() > LDC_MCP_MAX_NAME)
    {
        error = QString("\"name\" is required (1-%1 characters).").arg(LDC_MCP_MAX_NAME);
        return false;
    }
    return true;
}

/*********************************************************************
 * Werkzeuge registrieren
 *********************************************************************/

void LdcMcp::registerWriteTools()
{
    using namespace std::placeholders;
    const QString reuse = " Before creating, call find (or list_functions/get_scene) and reuse or update what already exists.";
    const QJsonObject groupsArr = sArr(targetSchema("group", "Group name or id"), "Values per group (preferred; order matters: later entries win)", LDC_MCP_MAX_TARGETS);
    const QJsonObject fixturesArr = sArr(targetSchema("fixture", "Fixture name or id"), "Exceptions for single fixtures (applied after the groups)", LDC_MCP_MAX_TARGETS);

    addTool("create_scene", "Create scene",
            "Create a new scene from values per group - like the scene editor: colour (hex), intensity %, white/amber/UV %, "
            "palette, pan/tilt degrees or a program by name; single fixtures only as exceptions. LightDeck converts to DMX exactly "
            "like the scene editor and warns when a value targets channels the fixtures do not have (e.g. UV on fixtures without UV)."
            + reuse + " Use speaking names (\"Predigt warm\") and a folder (\"Szenen/Gottesdienst\"). Calm defaults: warm white front "
            "light 60-80 %, soft coloured back/side light.",
            sObj(QJsonObject{ { "name", sStr("Scene name (unique)") }, { "folder", sStr("Folder, e.g. \"Szenen/Gottesdienst\"") },
                              { "groups", groupsArr }, { "fixtures", fixturesArr },
                              { "fadeIn", sNum("Fade in seconds", 0, 600) }, { "fadeOut", sNum("Fade out seconds", 0, 600) } },
                 { "name" }),
            std::bind(&LdcMcp::toolCreateScene, this, _1, _2), Role::Prepare);

    QJsonObject upd = QJsonObject{ { "id", sInt("Scene id", 0, 1 << 30) }, { "name", sStr("Scene name (if no id)") },
                                   { "rename", sStr("New name") }, { "folder", sStr("Move to this folder") },
                                   { "groups", groupsArr }, { "fixtures", fixturesArr },
                                   { "clearGroups", sArr(sRef("Group name or id"), "Remove all values of these groups' fixtures from the scene", 32) },
                                   { "clearFixtures", sArr(sRef("Fixture name or id"), "Remove these fixtures from the scene", 64) },
                                   { "removeExceptions", sArr(sObj(QJsonObject{ { "fixture", sRef("Fixture name or id") },
                                                                                { "group", sRef("Its group (default: a group of the scene containing it)") } }, { "fixture" }),
                                                              "Make these fixtures look like their group again (like the scene editor's reset-to-group button)", 64) },
                                   { "fadeIn", sNum("Fade in seconds", 0, 600) }, { "fadeOut", sNum("Fade out seconds", 0, 600) },
                                   { "copy", sBool("Work on a copy \"<name> (KI)\" instead of the scene itself (needed for scenes made by a person)") } };
    const QString ownRule = " You may change only what an AI created (marked with the robot); scenes and songs made by a person are "
                            "refused unless an admin allowed it in LightDeck - use copy: true to work on a copy instead.";
    addTool("update_scene", "Update scene",
            "Change an existing scene: set or change group values (same fields as create_scene), single-fixture exceptions, remove "
            "groups/fixtures, make fixtures look like their group again, rename or move. Song part scenes are computed - change the "
            "song with update_song instead. Changing a song's base scene recomputes that song's parts. Every change can be undone by "
            "the user." + ownRule,
            sObj(upd), std::bind(&LdcMcp::toolUpdateScene, this, _1, _2), Role::Prepare, true, true);

    QJsonObject baseValues{ { "groups", groupsArr }, { "fixtures", fixturesArr } };
    QJsonObject songProps{
        { "title", sStr("Song title (unique in the song library)") },
        { "folder", sStr("Song folder in Einrichten > Lieder, e.g. \"Advent\" (optional)") },
        { "base", sRef("Existing scene (name or id) as calm base mood - preferred if a fitting one exists") },
        { "baseValues", sObj(baseValues) },
        { "parts", sArr(partSchema(false), "Parts in the order they are defined (default: Strophe + Refrain)", LDC_MCP_MAX_PARTS) },
        { "order", sArr(sRef("Part name, part id or index (0-based); repeats allowed"),
                        "Play order (default: parts as listed), e.g. [\"Intro\",\"Strophe\",\"Refrain\",\"Strophe\",\"Refrain\",\"Outro\"]", LDC_MCP_MAX_ORDER) },
        { "notes", sStr("Notes on the song for sound and light (Notizen), shown while it runs; empty string removes") },
        { "lineup", sArr(sObj(QJsonObject{ { "name", sStr("Person") }, { "role", sStr("Instrument or role, e.g. Gesang, Gitarre") },
                                           { "place", sStr("Place on stage (optional), e.g. vorne Mitte") }, { "note", sStr("Short note, e.g. Mikro 4, Spot") } }),
                         "Line-up (Besetzung): who plays what and where. Replaces the whole list; [] removes it", 40) } };
    addTool("create_song", "Create song",
            "Create a song (Lied) in the song library exactly like Einrichten > Lieder: a calm base scene (existing scene, or new one from "
            "baseValues per group, named \"<title> (Basis)\") + parts (intro, verse, chorus, bridge, outro …) that only hold changes "
            "relative to the base: energy steps (10 % each), colours per group, channel values by role, effects, fade. LightDeck computes "
            "the part scenes \"<title> > <part>\", collections with effects, the song cue list \"Lied: <title>\" in folder "
            "\"Lieder/<title>\"." + reuse + " Use list_songs/get_song to copy the style of existing songs. Optional: notes (for sound and "
            "light), notes per part and the line-up (who plays what, where) - shown to the team while the song runs.",
            sObj(songProps, { "title" }), std::bind(&LdcMcp::toolCreateSong, this, _1, _2), Role::Prepare);

    QJsonObject songUpd = songProps;
    songUpd.insert("id", sStr("Song id (from list_songs)"));
    songUpd.insert("title", sStr("Song title (to find the song if no id)"));
    songUpd.insert("rename", sStr("New title"));
    songUpd.insert("parts", sArr(partSchema(true), "Parts to change (matched by id or name; given fields replace the part's ones) or add", LDC_MCP_MAX_PARTS));
    songUpd.insert("removeParts", sArr(sStr("Part name or id"), "Parts to remove (also from the order)", LDC_MCP_MAX_PARTS));
    songUpd.insert("copy", sBool("Work on a copy \"<title> (KI)\" of the song instead of the song itself (needed for songs made by a person)"));
    addTool("update_song", "Update song",
            "Change a song: title, folder, base scene, parts (change energy/colours/channels/effects/fade, rename, add new parts), remove "
            "parts, set the order, notes (song and per part) and the line-up. Same result as editing in Einrichten > Lieder; part scenes and the song cue list are recomputed. "
            "New parts are appended to the order unless you give \"order\". At most 30 parts per song." + ownRule,
            sObj(songUpd), std::bind(&LdcMcp::toolUpdateSong, this, _1, _2), Role::Prepare, true, false);

    addTool("create_effect", "Create effect",
            "Create an effect: kind \"matrix\" = RGB pattern on a group (algorithms e.g. Regenbogen, Farbwelle, Komet, Funkeln - LightDeck "
            "scripts - or QLC+ ones like Plasma, Fill; see get_effect/list_functions for what is used), with colours, step time and "
            "properties; kind \"movement\" = EFX movement for moving heads (Circle, Eight, Line, Diamond …). Use effects sparingly in "
            "services, slow and soft (step time 0.5-2 s, small movements)." + reuse,
            sObj(QJsonObject{ { "kind", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "matrix", "movement" } }, { "description", "matrix (RGB pattern) or movement (EFX)" } } },
                              { "name", sStr("Effect name") }, { "folder", sStr("Folder") },
                              { "group", sRef("matrix: group name or id (with a grid layout); movement: group of moving heads") },
                              { "fixtures", sArr(sRef("Fixture name or id"), "movement: moving heads (instead of group)", 64) },
                              { "algorithm", sStr("Pattern/shape name") },
                              { "colors", sArr(sStr("hex #rrggbb"), "matrix: up to 5 colours", 5) },
                              { "stepSeconds", sNum("matrix: time per step in seconds", 0.02, 60) },
                              { "properties", QJsonObject{ { "type", "object" }, { "description", "matrix: script properties (name: value)" } } },
                              { "blend", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "normal", "mask", "add", "subtract" } }, { "description", "matrix: blend mode" } } },
                              { "size", sNum("movement: size in % (default 30)", 0, 100) },
                              { "cycleSeconds", sNum("movement: duration of one cycle in seconds (default 8)", 0.5, 600) } },
                 { "kind", "name", "algorithm" }),
            std::bind(&LdcMcp::toolCreateEffect, this, _1, _2), Role::Prepare);

    addTool("create_cuelist", "Create cue list",
            "Create a cue list (Ablauf): steps from existing functions with a note, fade in/out and hold (null = wait for Go, typical "
            "in services). For a whole service from a song list prefer plan_service." + reuse,
            sObj(QJsonObject{ { "name", sStr("Cue list name") }, { "folder", sStr("Folder") },
                              { "steps", sArr(sObj(QJsonObject{ { "function", sRef("Function name or id") }, { "note", sStr("Step title shown to the operator (one line), e.g. \"Evangelium\"") },
                                                                  { "notes", sStr("Extra notes for sound/light shown under the title while the step runs (optional, multi-line)") },
                                                                { "fadeIn", sNum("seconds (default 2)", 0, 600) }, { "fadeOut", sNum("seconds (default 0)", 0, 600) },
                                                                { "hold", QJsonObject{ { "type", QJsonArray{ "number", "null" } }, { "description", "seconds, null = wait for Go (default)" } } } },
                                                   { "function" }), "Steps", LDC_MCP_MAX_STEPS) } },
                 { "name", "steps" }),
            std::bind(&LdcMcp::toolCreateCuelist, this, _1, _2), Role::Prepare);

    addTool("plan_service", "Plan a service",
            "Build a service cue list from a song list exactly like Einrichten > Gottesdienst > Planer: one line per song or item "
            "(\"Predigt\", \"Gebet\", \"Segen\" … are items; \"Lied: …\"/\"Punkt: …\" force the kind; numbers like \"1.\" or \"EG 123:\" "
            "are removed). Songs from the library (same title) are used with their song cue list, otherwise the mood is suggested from "
            "earlier plans and scene names. Optionally creates missing songs (Strophe + Refrain) first. Saves the plan.",
            sObj(QJsonObject{ { "list", sStr("Song list, one line per song or item") }, { "name", sStr("Name of the cue list (default \"Gottesdienst <date>\")") },
                              { "fade", sNum("Fade per step in seconds (default 2)", 0, 60) },
                              { "defaultMood", sRef("Function for songs without a match (name or id)") },
                              { "createMissingSongs", sBool("Create songs for song lines that are not in the library yet (default false)") } },
                 { "list" }),
            std::bind(&LdcMcp::toolPlanService, this, _1, _2), Role::Prepare);

    addTool("create_group", "Create group",
            "Create a fixture group. Only when really missing: call list_groups first - an existing group with the same "
            "fixtures or name is refused.",
            sObj(QJsonObject{ { "name", sStr("Group name, e.g. \"Front\", \"Seiten\"") },
                              { "fixtures", sArr(sRef("Fixture name or id"), "Fixtures in order (left to right)", 256) } }, { "name", "fixtures" }),
            std::bind(&LdcMcp::toolCreateGroup, this, _1, _2), Role::Prepare);

    addTool("create_palette", "Create palette",
            "Create a palette (Palette) that scenes can reuse: Color (hex + optional white/amber/uv %), Dimmer (%), Pan/Tilt/PanTilt "
            "(degrees), Zoom (degrees), Gobo (DMX value). Only when missing: call list_palettes first - same name or same values are refused.",
            sObj(QJsonObject{ { "name", sStr("Palette name, e.g. \"Warm white\"") },
                              { "type", QJsonObject{ { "type", "string" }, { "enum", QJsonArray{ "Color", "Dimmer", "Pan", "Tilt", "PanTilt", "Zoom", "Gobo" } },
                                                    { "description", "Kind of palette" } } },
                              { "color", sStr("Color: hex #rrggbb") }, { "white", sNum("Color: white %", 0, 100) }, { "amber", sNum("Color: amber %", 0, 100) },
                              { "uv", sNum("Color: UV %", 0, 100) }, { "intensity", sNum("Dimmer: %", 0, 100) },
                              { "pan", sNum("degrees", 0, 720) }, { "tilt", sNum("degrees", 0, 360) }, { "zoom", sNum("degrees", 0, 180) },
                              { "gobo", sInt("DMX value", 0, 255) } }, { "name", "type" }),
            std::bind(&LdcMcp::toolCreatePalette, this, _1, _2), Role::Prepare);

    addTool("rename_function", "Rename function",
            "Rename a scene, cue list or effect. Allowed for things an AI created; things made by a person only if an admin allowed "
            "it in LightDeck (otherwise ask the user to rename it). Song parts and song cue lists are named by their song (use update_song).",
            sObj(QJsonObject{ { "id", sInt("Function id", 0, 1 << 30) }, { "name", sStr("Current name (if no id)") },
                              { "newName", sStr("New name") } },
                 { "newName" }),
            std::bind(&LdcMcp::toolRenameFunction, this, _1, _2), Role::Prepare, false, true);

    addTool("move_to_folder", "Move to folder",
            "Put functions into a folder (\"\" = no folder). Allowed for things an AI created; things made by a person only if an admin "
            "allowed it in LightDeck (otherwise ask the user to move them).",
            sObj(QJsonObject{ { "ids", sArr(sInt("Function id", 0, 1 << 30), "Function ids", 100) }, { "name", sStr("Function name (instead of ids)") },
                              { "folder", sStr("Folder, e.g. \"Szenen/Advent\"") } },
                 { "folder" }),
            std::bind(&LdcMcp::toolMoveToFolder, this, _1, _2), Role::Prepare, false, true);

    addTool("delete_function", "Delete function",
            "Delete a function an AI created and nobody has accepted yet (e.g. a mistake). Anything else can only be deleted by the "
            "user in LightDeck. Song parts: use update_song.",
            sObj(QJsonObject{ { "id", sInt("Function id", 0, 1 << 30) }, { "name", sStr("Name (if no id)") } }),
            std::bind(&LdcMcp::toolDeleteFunction, this, _1, _2), Role::Prepare, true, false);
}

/*********************************************************************
 * Szenen
 *********************************************************************/

/** Werte einer Szene als { fixture, channel, value } (scene.get) */
static QJsonArray onlyValues(const QJsonArray &vals)
{
    QJsonArray out;
    for (const QJsonValue &v : vals)
        if (!v.toObject().value("value").isNull())
            out.append(QJsonObject{ { "fixture", v.toObject().value("fixture") }, { "channel", v.toObject().value("channel") },
                                    { "value", v.toObject().value("value") } });
    return out;
}

QJsonObject LdcMcp::toolCreateScene(const QJsonObject &args, QString &error)
{
    const QString name = args.value("name").toString().simplified();
    if (!checkName(name, error) || !checkFolder(args, error))
        return QJsonObject();
    if (const Function *f = m_doc->functionByName(name))
    {
        error = QString("A function named \"%1\" already exists (id %2, %3). Reuse it (update_scene) or choose another name.")
                    .arg(name).arg(f->id()).arg(f->typeString());
        return QJsonObject();
    }
    QList<quint32> usedGroups;
    QStringList warnings;
    const QJsonArray targets = sceneTargets(args, usedGroups, warnings, error);
    if (!error.isEmpty())
        return QJsonObject();
    if (targets.isEmpty())
    {
        error = "Give values in \"groups\" (preferred) or \"fixtures\".";
        return QJsonObject();
    }
    const QJsonObject r = computeScene(QJsonArray(), targets, error);
    if (!error.isEmpty())
        return QJsonObject();
    for (const QJsonValue &w : r.value("warnings").toArray())
        warnings << w.toString();
    const QJsonArray values = onlyValues(r.value("values").toArray());
    if (values.isEmpty())
    {
        error = "Nothing to set - none of the given fixtures has the requested channels. " + warnings.join(" ");
        return QJsonObject();
    }
    if (!ensureBackup(error, 1))
        return QJsonObject();
    const QJsonObject sc = apiWrite("scene.create", QJsonObject{ { "name", name }, { "values", values } }, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    const qint64 id = sc.value("id").toInteger();
    QJsonArray grp;
    for (quint32 g : usedGroups)
        grp.append(qint64(g));
    if (!grp.isEmpty())   // Gruppen-Karten im Szenen-Editor
        apiWrite("scene.values.set", QJsonObject{ { "id", id }, { "values", QJsonArray() }, { "groups", grp } }, error);
    if (args.contains("folder"))
        apiWrite("function.path.set", QJsonObject{ { "id", id }, { "path", args.value("folder").toString() } }, error);
    if (args.contains("fadeIn") || args.contains("fadeOut"))
    {
        QJsonObject p{ { "id", id } };
        if (args.contains("fadeIn")) p.insert("fadeIn", qint64(qBound(0.0, args.value("fadeIn").toDouble(), 600.0) * 1000));
        if (args.contains("fadeOut")) p.insert("fadeOut", qint64(qBound(0.0, args.value("fadeOut").toDouble(), 600.0) * 1000));
        apiWrite("function.speed.set", p, error);
    }
    error.clear();
    ChangeEntry &e = addChange(QString("Szene „%1“ angelegt").arg(name));
    e.functions = { quint32(id) };
    e.created = { quint32(id) };
    e.undo.insert("created", QJsonArray{ QJsonObject{ { "id", id }, { "type", "Scene" } } });
    markCreated({ quint32(id) }, {}, e.id);
    notifyChange(e, "create");
    QString ignore;
    return QJsonObject{ { "created", QJsonObject{ { "id", id }, { "name", name }, { "type", "Scene" }, { "folder", args.value("folder").toString() } } },
                        { "scene", toolGetScene(QJsonObject{ { "id", id } }, ignore) },
                        { "warnings", QJsonArray::fromStringList(warnings) }, { "change", e.id }, { "seeIt", whereToSee("Scene") } };
}

QJsonObject LdcMcp::toolUpdateScene(const QJsonObject &args, QString &error)
{
    qint64 id = resolveFunction(args, { "Scene" }, error);
    if (id < 0)
        return QJsonObject();
    const QJsonObject idx = songIndex();
    if (idx.value("parts").toObject().contains(QString::number(id)))
    {
        error = QString("\"%1\" is a computed part of the song \"%2\" - change the song with update_song instead.")
                    .arg(functionName(quint32(id)), idx.value("parts").toObject().value(QString::number(id)).toString());
        return QJsonObject();
    }
    if (!checkFolder(args, error))
        return QJsonObject();
    const bool copy = args.value("copy").toBool();
    if (!copy && !mayModify(QString("The scene \"%1\"").arg(functionName(quint32(id))), "f:" + QString::number(id), isAiCreated(quint32(id)),
                            " Call update_scene again with copy: true to work on a copy (\"<name> (KI)\") instead.", error))
        return QJsonObject();
    const QString rename = args.value("rename").toString().simplified();
    if (args.contains("rename"))
    {
        if (!checkName(rename, error))
            return QJsonObject();
        const Function *other = m_doc->functionByName(rename);
        if (other != nullptr && (copy || other->id() != quint32(id)))
        {
            error = QString("A function named \"%1\" already exists (id %2).").arg(rename).arg(other->id());
            return QJsonObject();
        }
    }
    QList<quint32> usedGroups;
    QStringList warnings;
    // Gruppen/Lampen entfernen, „wieder wie die Gruppe“ vorneweg als Ziele
    QJsonObject a = args;
    QJsonArray extraGroups, extraFixtures;
    for (const QJsonValue &v : args.value("clearGroups").toArray())
        extraGroups.append(QJsonObject{ { "group", v }, { "clear", true } });
    for (const QJsonValue &v : args.value("clearFixtures").toArray())
        extraFixtures.append(QJsonObject{ { "fixture", v }, { "clear", true } });
    const Scene *scene = qobject_cast<const Scene *>(m_doc->function(quint32(id)));
    for (const QJsonValue &v : args.value("removeExceptions").toArray())
    {
        const QJsonObject o = v.toObject();
        const qint64 fid = resolveFixture(o.value("fixture"), error);
        if (fid < 0)
            return QJsonObject();
        qint64 gid = -1;
        if (o.contains("group"))
            gid = resolveGroup(o.value("group"), error);
        else
        {
            QList<quint32> cand = scene->fixtureGroups();
            for (FixtureGroup *g : m_doc->fixtureGroups())
                cand.append(g->id());
            for (quint32 g : cand)
                if (gid < 0 && m_doc->fixtureGroup(g) && m_doc->fixtureGroup(g)->fixtureList().contains(quint32(fid))
                    && m_doc->fixtureGroup(g)->fixtureList().size() > 1)
                    gid = g;
            if (gid < 0)
                error = QString("Fixture %1 is in no group with other fixtures - give \"group\".").arg(fid);
        }
        if (gid < 0)
            return QJsonObject();
        QJsonArray others;
        for (quint32 x : m_doc->fixtureGroup(quint32(gid))->fixtureList())
            others.append(qint64(x));
        extraFixtures.append(QJsonObject{ { "fixture", fid }, { "likeGroup", others } });
    }
    QJsonArray groups = extraGroups, fixtures;
    for (const QJsonValue &v : args.value("groups").toArray())
        groups.append(v);
    fixtures = args.value("fixtures").toArray();
    for (const QJsonValue &v : extraFixtures)
        fixtures.append(v);
    a.insert("groups", groups);
    a.insert("fixtures", fixtures);
    const QJsonArray targets = sceneTargets(a, usedGroups, warnings, error);
    if (!error.isEmpty())
        return QJsonObject();
    const bool other = args.contains("rename") || args.contains("folder") || args.contains("fadeIn") || args.contains("fadeOut");
    if (targets.isEmpty() && !other)
    {
        error = "Nothing to change: give groups, fixtures, clearGroups, clearFixtures, removeExceptions, rename, folder or fades.";
        return QJsonObject();
    }
    const QJsonObject before = api("scene.get", QJsonObject{ { "id", id } }).toObject();
    QJsonArray diff;
    if (!targets.isEmpty())
    {
        const QJsonObject r = computeScene(onlyValues(before.value("values").toArray()), targets, error);
        if (!error.isEmpty())
            return QJsonObject();
        for (const QJsonValue &w : r.value("warnings").toArray())
            warnings << w.toString();
        QHash<QString, int> old;
        for (const QJsonValue &v : before.value("values").toArray())
            old.insert(QString("%1:%2").arg(v.toObject().value("fixture").toInteger()).arg(v.toObject().value("channel").toInteger()),
                       v.toObject().value("value").toInt());
        for (const QJsonValue &v : r.value("values").toArray())
        {
            const QJsonObject o = v.toObject();
            const QString k = QString("%1:%2").arg(o.value("fixture").toInteger()).arg(o.value("channel").toInteger());
            if (o.value("value").isNull() ? old.contains(k) : (!old.contains(k) || old.value(k) != o.value("value").toInt()))
                diff.append(o);
        }
    }
    if (!ensureBackup(error, copy ? 1 : 0))
        return QJsonObject();
    // Kopie „<Name> (KI)“: gleiche Werte, Gruppen, Ordner, Zeiten – die Änderung trifft dann die Kopie (das Original bleibt)
    const QString original = functionName(quint32(id));
    if (copy)
    {
        const qint64 copyId = copyScene(quint32(id), error);
        if (copyId < 0)
            return QJsonObject();
        id = copyId;
        scene = qobject_cast<const Scene *>(m_doc->function(quint32(id)));
    }
    QJsonObject undoScene{ { "id", id }, { "name", before.value("name") }, { "values", onlyValues(before.value("values").toArray()) },
                           { "path", m_doc->function(quint32(id))->path(true) } };
    QJsonArray oldGroups;
    for (quint32 g : scene->fixtureGroups())
        oldGroups.append(qint64(g));
    undoScene.insert("groups", oldGroups);
    if (args.contains("fadeIn") || args.contains("fadeOut"))
    {
        undoScene.insert("fadeIn", qint64(m_doc->function(quint32(id))->fadeInSpeed()));
        undoScene.insert("fadeOut", qint64(m_doc->function(quint32(id))->fadeOutSpeed()));
    }
    QJsonArray grp = oldGroups;
    for (quint32 g : usedGroups)
        if (!grp.contains(qint64(g)))
            grp.append(qint64(g));
    if (!diff.isEmpty() || grp != oldGroups)
    {
        apiWrite("scene.values.set", QJsonObject{ { "id", id }, { "values", diff }, { "groups", grp } }, error);
        if (!error.isEmpty())
            return QJsonObject();
    }
    if (args.contains("rename") && rename != functionName(quint32(id)))
        apiWrite("function.rename", QJsonObject{ { "id", id }, { "name", rename } }, error);
    if (args.contains("folder"))
        apiWrite("function.path.set", QJsonObject{ { "id", id }, { "path", args.value("folder").toString() } }, error);
    if (args.contains("fadeIn") || args.contains("fadeOut"))
    {
        QJsonObject p{ { "id", id } };
        if (args.contains("fadeIn")) p.insert("fadeIn", qint64(qBound(0.0, args.value("fadeIn").toDouble(), 600.0) * 1000));
        if (args.contains("fadeOut")) p.insert("fadeOut", qint64(qBound(0.0, args.value("fadeOut").toDouble(), 600.0) * 1000));
        apiWrite("function.speed.set", p, error);
    }
    if (!error.isEmpty())
        return QJsonObject();
    // Lieder mit dieser Basis: Teile ziehen mit (wie in Einrichten › Lieder)
    QJsonArray rebased;
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonArray songs = pd->value("songs").toArray();
    bool songsChanged = false;
    for (int i = 0; i < songs.size(); i++)
    {
        QJsonObject s = songs.at(i).toObject();
        if (s.value("base").toInteger(-1) != id)
            continue;
        bool changed = false;
        QString err;
        if (materializeSong(s, changed, err))
        {
            rebased.append(s.value("id"));
            if (changed)
            {
                songs.replace(i, s);
                songsChanged = true;
            }
        }
        else
            warnings << "Song \"" + s.value("title").toString() + "\" could not be recomputed: " + err;
    }
    if (songsChanged)
        pd->setValue("songs", songs);
    ChangeEntry &e = addChange(copy ? QString("Kopie „%1“ von „%2“ angelegt").arg(functionName(quint32(id)), original)
                                    : QString("Szene „%1“ geändert").arg(functionName(quint32(id))));
    e.functions = { quint32(id) };
    if (copy)
    {
        e.created = { quint32(id) };
        e.undo.insert("created", QJsonArray{ QJsonObject{ { "id", id }, { "type", "Scene" } } });
        markCreated({ quint32(id) }, {}, e.id);
    }
    else
    {
        undoScene.insert("after", sceneStamp(quint32(id)));   // „danach geändert?“ beim Zurücknehmen
        e.undo.insert("scenes", QJsonArray{ undoScene });
    }
    if (!rebased.isEmpty())
        e.undo.insert("rebase", rebased);
    notifyChange(e, "update");
    QString ignore;
    return QJsonObject{ { "changed", QJsonObject{ { "id", id }, { "name", functionName(quint32(id)) }, { "values", qint64(diff.size()) },
                                                  { "copyOf", copy ? QJsonValue(original) : QJsonValue() } } },
                        { "scene", toolGetScene(QJsonObject{ { "id", id } }, ignore) }, { "songsRecomputed", rebased },
                        { "warnings", QJsonArray::fromStringList(warnings) }, { "change", e.id }, { "seeIt", whereToSee("Scene") } };
}

/*********************************************************************
 * Lieder (gleiche Logik wie Einrichten › Lieder: songcore.js)
 *********************************************************************/

/** Ziel einer Lied-Änderung → { group } bzw. { fixtures } (QLC-IDs) */
static bool songTarget(LdcMcp *self, const QJsonObject &o, QJsonObject &out, QString &error,
                       const std::function<qint64(const QJsonValue &, QString &)> &grp,
                       const std::function<qint64(const QJsonValue &, QString &)> &fix)
{
    Q_UNUSED(self)
    if (o.contains("group"))
    {
        const qint64 g = grp(o.value("group"), error);
        if (g < 0)
            return false;
        out.insert("group", g);
        return true;
    }
    QJsonArray ids;
    for (const QJsonValue &v : o.value("fixtures").toArray())
    {
        const qint64 f = fix(v, error);
        if (f < 0)
            return false;
        ids.append(f);
    }
    if (ids.isEmpty() || ids.size() > 64)
    {
        error = "Each colour/energy/channel change needs \"group\" (preferred) or 1-64 \"fixtures\".";
        return false;
    }
    out.insert("fixtures", ids);
    return true;
}

/** Felder eines Teils aus den Werkzeug-Angaben übernehmen (nur angegebene Felder) */
/** Notizen und Besetzung eines Lieds aus den Argumenten übernehmen (wie Einrichten › Lieder, Abschnitt 4) */
static void applySongNotes(const QJsonObject &args, QJsonObject &song)
{
    if (args.contains("notes"))
    {
        const QString n = args.value("notes").toString().trimmed().left(2000);
        if (n.isEmpty())
            song.remove("notes");
        else
            song.insert("notes", n);
    }
    if (args.contains("lineup"))
    {
        QJsonArray out;
        for (const QJsonValue &v : args.value("lineup").toArray())
        {
            const QJsonObject r = v.toObject();
            const QJsonObject row{ { "name", r.value("name").toString().simplified().left(60) }, { "role", r.value("role").toString().simplified().left(60) },
                                   { "place", r.value("place").toString().simplified().left(60) }, { "note", r.value("note").toString().simplified().left(120) } };
            bool any = false;
            for (const QJsonValue &x : row)
                any = any || !x.toString().isEmpty();
            if (any)
                out.append(row);
            if (out.size() >= 40)
                break;
        }
        if (out.isEmpty())
            song.remove("lineup");
        else
            song.insert("lineup", out);
    }
}

static bool applyPartSpec(LdcMcp *self, Doc *doc, const QJsonObject &spec, QJsonObject &p, QStringList &warnings, QString &error,
                          const std::function<qint64(const QJsonValue &, QString &)> &grp,
                          const std::function<qint64(const QJsonValue &, QString &)> &fix,
                          const std::function<qint64(const QJsonValue &, QString &)> &fn)
{
    for (const char *k : { "groupEnergy", "colors", "channels" })
        if (spec.value(k).toArray().size() > 16)
        {
            error = QString("Part \"%1\": at most 16 entries in \"%2\".").arg(p.value("name").toString(), k);
            return false;
        }
    if (spec.value("effects").toArray().size() > 8)
    {
        error = QString("Part \"%1\": at most 8 effects.").arg(p.value("name").toString());
        return false;
    }
    if (spec.contains("notes"))
    {
        const QString n = spec.value("notes").toString().trimmed().left(500);
        if (n.isEmpty())
            p.remove("notes");
        else
            p.insert("notes", n);
    }
    QJsonObject ch = p.value("changes").toObject();
    if (spec.contains("energy"))
        ch.insert("energy", qBound(-10, spec.value("energy").toInt(), 10));
    if (spec.contains("groupEnergy"))
    {
        QJsonArray list;
        for (const QJsonValue &v : spec.value("groupEnergy").toArray())
        {
            QJsonObject t;
            if (!songTarget(self, v.toObject(), t, error, grp, fix))
                return false;
            t.insert("energy", qBound(-10, v.toObject().value("energy").toInt(), 10));
            list.append(t);
        }
        ch.insert("energies", list);
    }
    if (spec.contains("colors"))
    {
        QJsonArray list;
        for (const QJsonValue &v : spec.value("colors").toArray())
        {
            const QJsonObject o = v.toObject();
            QJsonObject t;
            if (!songTarget(self, o, t, error, grp, fix))
                return false;
            QString hex;
            if (!readHex(o.value("color"), hex, error))
                return false;
            t.insert("hex", hex);
            int lv = -1;
            if (!readPct(o, "intensity", lv, error))
                return false;
            if (lv >= 0)
                t.insert("level", lv);
            list.append(t);
        }
        ch.insert("colors", list);
    }
    if (spec.contains("channels"))
    {
        QJsonArray list;
        for (const QJsonValue &v : spec.value("channels").toArray())
        {
            const QJsonObject o = v.toObject();
            QJsonObject t;
            if (!songTarget(self, o, t, error, grp, fix))
                return false;
            const QString role = o.value("role").toString();
            static const QStringList roles = { "white", "amber", "uv", "strobe", "dimmer", "zoom", "colorWheel", "gobo", "prism", "cct", "red", "green", "blue" };
            if (!roles.contains(role))
            {
                error = "Channel \"role\" must be one of: " + roles.join(", ");
                return false;
            }
            int value = o.contains("percent") ? int(std::lround(qBound(0.0, o.value("percent").toDouble(), 100.0) * 2.55)) : o.value("value").toInt(-1);
            if (value < 0 || value > 255)
            {
                error = "Channel change needs \"value\" 0-255 or \"percent\".";
                return false;
            }
            // Warnung, wenn keine der Lampen diese Kanalart hat
            QList<quint32> ids;
            if (t.contains("group") && doc->fixtureGroup(quint32(t.value("group").toInteger())))
                ids = doc->fixtureGroup(quint32(t.value("group").toInteger()))->fixtureList();
            for (const QJsonValue &f : t.value("fixtures").toArray())
                ids.append(quint32(f.toInteger()));
            int haveIt = 0;
            for (quint32 fid : ids)
            {
                const Fixture *fx = doc->fixture(fid);
                bool hit = false;
                for (quint32 c = 0; fx && c < fx->channels() && !hit; c++)
                    hit = ldcMcpChanRole(fx->channel(c)) == role;
                haveIt += hit ? 1 : 0;
            }
            if (haveIt == 0)
                warnings << QString("Part \"%1\": no fixture of the target has a %2 channel - ignored.").arg(p.value("name").toString(), role);
            else if (haveIt < ids.size())
                warnings << QString("Part \"%1\": only %2 of %3 fixtures have a %4 channel.").arg(p.value("name").toString()).arg(haveIt).arg(ids.size()).arg(role);
            t.insert("role", role);
            t.insert("value", value);
            list.append(t);
        }
        ch.insert("chans", list);
    }
    p.insert("changes", ch);
    if (spec.contains("effects"))
    {
        QJsonArray list;
        for (const QJsonValue &v : spec.value("effects").toArray())
        {
            const qint64 id = fn(v, error);
            if (id < 0)
                return false;
            list.append(id);
        }
        p.insert("effects", list);
    }
    if (spec.contains("fade"))
        p.insert("fadeMs", qint64(std::lround(qBound(0.0, spec.value("fade").toDouble(), 60.0) * 1000)));
    if (spec.contains("tileColor"))
    {
        QString hex;
        if (!readHex(spec.value("tileColor"), hex, error))
            return false;
        p.insert("color", hex);
    }
    return true;
}

/** Lied per id/title */
static int findSong(const QJsonArray &songs, const QJsonObject &args, QString &error)
{
    const QString id = args.value("id").toString(), title = fold(args.value("title").toString());
    int partial = -1, nPartial = 0;
    for (int i = 0; i < songs.size(); i++)
    {
        const QJsonObject s = songs.at(i).toObject();
        if ((!id.isEmpty() && s.value("id").toString() == id) || (id.isEmpty() && !title.isEmpty() && fold(s.value("title").toString()) == title))
            return i;
        if (id.isEmpty() && !title.isEmpty() && fold(s.value("title").toString()).contains(title))
        {
            partial = i;
            nPartial++;
        }
    }
    if (nPartial == 1)
        return partial;
    error = nPartial > 1 ? "Several songs match - give the id (list_songs)." : "Song not found. Use list_songs.";
    return -1;
}

/** Funktionen eines Lieds (Lied-Ablauf, Teil-Szenen, Kollektionen) */
static QList<quint32> songFunctions(const QJsonObject &s)
{
    QList<quint32> out;
    if (s.value("chaser").isDouble())
        out.append(quint32(s.value("chaser").toInteger()));
    for (const QJsonValue &pv : s.value("parts").toArray())
        for (const char *k : { "scene", "coll" })
            if (pv.toObject().value(k).isDouble())
                out.append(quint32(pv.toObject().value(k).toInteger()));
    return out;
}

/** Reihenfolge aus Namen/IDs/Indizes → Teil-IDs */
static bool readOrder(const QJsonArray &in, const QJsonArray &parts, QJsonArray &out, QString &error)
{
    for (const QJsonValue &v : in)
    {
        QString pid;
        if (v.isDouble() && v.toInt() >= 0 && v.toInt() < parts.size())
            pid = parts.at(v.toInt()).toObject().value("id").toString();
        for (const QJsonValue &pv : parts)
            if (pid.isEmpty() && (pv.toObject().value("id").toString() == v.toString() || fold(pv.toObject().value("name").toString()) == fold(v.toString())))
                pid = pv.toObject().value("id").toString();
        if (pid.isEmpty())
        {
            QStringList names;
            for (const QJsonValue &pv : parts)
                names << pv.toObject().value("name").toString();
            error = QString("Order: part \"%1\" not found. Parts: %2").arg(v.toVariant().toString().left(40), names.join(", "));
            return false;
        }
        out.append(pid);
    }
    return true;
}

QJsonObject LdcMcp::toolCreateSong(const QJsonObject &args, QString &error)
{
    const QString title = args.value("title").toString().simplified().left(120);
    if (title.isEmpty())
    {
        error = "\"title\" is required.";
        return QJsonObject();
    }
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonArray songs = pd->value("songs").toArray();
    for (const QJsonValue &v : songs)
        if (fold(v.toObject().value("title").toString()) == fold(title))
        {
            error = QString("The song \"%1\" already exists (id %2). Change it with update_song instead of creating a duplicate.")
                        .arg(v.toObject().value("title").toString(), v.toObject().value("id").toString());
            return QJsonObject();
        }
    const QJsonArray partSpecs = args.value("parts").toArray();
    if (partSpecs.size() > LDC_MCP_MAX_PARTS || args.value("order").toArray().size() > LDC_MCP_MAX_ORDER)
    {
        error = QString("At most %1 parts and %2 order steps.").arg(LDC_MCP_MAX_PARTS).arg(LDC_MCP_MAX_ORDER);
        return QJsonObject();
    }
    if (args.value("folder").toString().size() > 60)
    {
        error = "\"folder\": at most 60 characters.";
        return QJsonObject();
    }
    // Basis: vorhandene Szene oder neue aus Werten je Gruppe
    qint64 base = -1;
    QStringList warnings;
    QJsonArray baseTargets;
    QList<quint32> baseGroups;
    if (args.contains("base"))
    {
        QJsonObject ref = args.value("base").isDouble() ? QJsonObject{ { "id", args.value("base") } } : QJsonObject{ { "name", args.value("base") } };
        base = resolveFunction(ref, { "Scene" }, error);
        if (base < 0)
            return QJsonObject();
    }
    else if (args.contains("baseValues"))
    {
        baseTargets = sceneTargets(args.value("baseValues").toObject(), baseGroups, warnings, error);
        if (!error.isEmpty())
            return QJsonObject();
    }
    else
        warnings << "No base scene given: parts with changes stay empty until a base is set (update_song base).";
    QStringList kinds;
    for (const QJsonValue &v : partSpecs)
        kinds << (v.toObject().value("kind").toString().isEmpty() ? QStringLiteral("verse") : v.toObject().value("kind").toString());
    QJsonObject song = coreCall("songcore", "buildSongSpec", QJsonArray{ title, base >= 0 ? QJsonValue(base) : QJsonValue(), QJsonArray::fromStringList(kinds) }, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    song.insert("folder", args.value("folder").toString().simplified());
    applySongNotes(args, song);
    auto grp = [this](const QJsonValue &v, QString &e) { return resolveGroup(v, e); };
    auto fix = [this](const QJsonValue &v, QString &e) { return resolveFixture(v, e); };
    auto fn = [this](const QJsonValue &v, QString &e) {
        const qint64 id = resolveFunction(v.isDouble() ? QJsonObject{ { "id", v } } : QJsonObject{ { "name", v } }, { "RGBMatrix", "EFX", "Chaser", "Sequence" }, e);
        if (id >= 0 && songIndex().value("chasers").toObject().contains(QString::number(id)))
        {
            e = "A song cue list cannot be an effect of another song.";
            return qint64(-1);
        }
        return id;
    };
    QJsonArray parts = song.value("parts").toArray();
    for (int i = 0; i < partSpecs.size() && i < parts.size(); i++)
    {
        const QJsonObject spec = partSpecs.at(i).toObject();
        QJsonObject p = parts.at(i).toObject();
        if (!spec.value("name").toString().simplified().isEmpty())
            p.insert("name", spec.value("name").toString().simplified().left(40));
        if (!applyPartSpec(this, m_doc, spec, p, warnings, error, grp, fix, fn))
            return QJsonObject();
        parts.replace(i, p);
    }
    QSet<QString> names;
    for (const QJsonValue &pv : parts)
    {
        const QString n = fold(pv.toObject().value("name").toString());
        if (names.contains(n))
        {
            error = QString("Two parts are named \"%1\" - give each part its own name.").arg(pv.toObject().value("name").toString());
            return QJsonObject();
        }
        names.insert(n);
    }
    song.insert("parts", parts);
    if (args.contains("order"))
    {
        QJsonArray order;
        if (!readOrder(args.value("order").toArray(), parts, order, error))
            return QJsonObject();
        song.insert("order", order);
    }
    if (!ensureBackup(error, partSpecs.size() * 2 + 3))
        return QJsonObject();
    QList<quint32> created;
    QJsonArray undoCreated;
    if (!baseTargets.isEmpty())
    {
        const QJsonObject r = computeScene(QJsonArray(), baseTargets, error);
        if (!error.isEmpty())
            return QJsonObject();
        for (const QJsonValue &w : r.value("warnings").toArray())
            warnings << w.toString();
        // wie „＋ neue Szene“ in Einrichten › Lieder: „<Titel> (Basis)“
        const QString bname = uniqueFunctionName(QString("%1 (Basis)").arg(title));
        const QJsonObject sc = apiWrite("scene.create", QJsonObject{ { "name", bname }, { "values", onlyValues(r.value("values").toArray()) } }, error).toObject();
        if (!error.isEmpty())
            return QJsonObject();
        base = sc.value("id").toInteger();
        QJsonArray g;
        for (quint32 x : baseGroups)
            g.append(qint64(x));
        if (!g.isEmpty())
            apiWrite("scene.values.set", QJsonObject{ { "id", base }, { "values", QJsonArray() }, { "groups", g } }, error);
        error.clear();
        song.insert("base", base);
        created.append(quint32(base));
        undoCreated.append(QJsonObject{ { "id", base }, { "type", "Scene" } });
    }
    const QJsonValue songsBefore = pd->value("songs");
    songs.append(song);
    pd->setValue("songs", songs);
    bool changed = false;
    if (!materializeSong(song, changed, error))
    {
        pd->setValue("songs", songsBefore);
        return QJsonObject();
    }
    songs = pd->value("songs").toArray();
    for (int i = 0; i < songs.size(); i++)
        if (songs.at(i).toObject().value("id") == song.value("id"))
            songs.replace(i, song);
    pd->setValue("songs", songs);
    for (quint32 id : songFunctions(song))
    {
        created.append(id);
        if (const Function *f = m_doc->function(id))
            undoCreated.append(QJsonObject{ { "id", qint64(id) }, { "type", f->typeString() } });
    }
    const QString sid = song.value("id").toString();
    ChangeEntry &e = addChange(QString("Lied „%1“ angelegt").arg(title));
    e.functions = created;
    e.created = created;
    e.songs = { sid };
    e.undo.insert("songs", QJsonArray{ QJsonObject{ { "id", sid }, { "before", QJsonValue() }, { "after", songStamp(song) } } });
    e.undo.insert("created", undoCreated);
    markCreated(created, { sid }, e.id);
    notifyChange(e, "create");
    QString ignore;
    QJsonObject out = toolGetSong(QJsonObject{ { "id", sid } }, ignore);
    return QJsonObject{ { "created", QJsonObject{ { "song", sid }, { "title", title }, { "cuelist", functionRef(quint32(song.value("chaser").toInteger())) },
                                                  { "base", base >= 0 ? functionRef(quint32(base)) : QJsonValue() } } },
                        { "song", out }, { "warnings", QJsonArray::fromStringList(warnings) }, { "change", e.id }, { "seeIt", whereToSee("song") } };
}

QJsonObject LdcMcp::toolUpdateSong(const QJsonObject &args, QString &error)
{
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonArray songs = pd->value("songs").toArray();
    int at = findSong(songs, args, error);
    if (at < 0)
        return QJsonObject();
    const QJsonObject original = songs.at(at).toObject();
    const bool copy = args.value("copy").toBool();
    if (!copy && !mayModify(QString("The song \"%1\"").arg(original.value("title").toString()), "s:" + original.value("id").toString(),
                            isAiSong(original.value("id").toString()),
                            " Call update_song again with copy: true to work on a copy (\"<title> (KI)\") instead.", error))
        return QJsonObject();
    QJsonObject before = original;
    QJsonObject song = before;
    QStringList warnings;
    if (copy)
    {
        // Kopie wie „Lied kopieren“: gleiche Teile und Reihenfolge, neue IDs, Teil-Szenen und Ablauf werden neu angelegt
        QString title = QString("%1 (KI)").arg(original.value("title").toString().left(110));
        for (int n = 2; n < 1000; n++)
        {
            bool taken = false;
            for (const QJsonValue &v : songs)
                taken = taken || fold(v.toObject().value("title").toString()) == fold(title);
            if (!taken)
                break;
            title = QString("%1 (KI %2)").arg(original.value("title").toString().left(105)).arg(n);
        }
        song = coreCall("songcore", "copySongSpec", QJsonArray{ original, title }, error).toObject();
        if (!error.isEmpty())
            return QJsonObject();
        before = QJsonObject();
        at = -1;
    }
    if (args.contains("rename"))
    {
        const QString t = args.value("rename").toString().simplified().left(120);
        for (int i = 0; i < songs.size(); i++)
            if (i != at && fold(songs.at(i).toObject().value("title").toString()) == fold(t))
            {
                error = QString("Another song is already called \"%1\".").arg(t);
                return QJsonObject();
            }
        if (t.isEmpty())
        {
            error = "\"rename\" must not be empty.";
            return QJsonObject();
        }
        song.insert("title", t);
    }
    if (args.contains("folder"))
        song.insert("folder", args.value("folder").toString().simplified().left(60));
    applySongNotes(args, song);
    QList<quint32> baseGroups;
    QJsonArray baseTargets;
    if (args.contains("base"))
    {
        QJsonObject ref = args.value("base").isDouble() ? QJsonObject{ { "id", args.value("base") } } : QJsonObject{ { "name", args.value("base") } };
        const qint64 b = resolveFunction(ref, { "Scene" }, error);
        if (b < 0)
            return QJsonObject();
        song.insert("base", b);
    }
    else if (args.contains("baseValues"))
    {
        baseTargets = sceneTargets(args.value("baseValues").toObject(), baseGroups, warnings, error);
        if (!error.isEmpty())
            return QJsonObject();
    }
    const QJsonArray partSpecs = args.value("parts").toArray(), removeSpecs = args.value("removeParts").toArray();
    if (partSpecs.size() > LDC_MCP_MAX_PARTS || removeSpecs.size() > LDC_MCP_MAX_PARTS || args.value("order").toArray().size() > LDC_MCP_MAX_ORDER)
    {
        error = QString("At most %1 parts and %2 order steps.").arg(LDC_MCP_MAX_PARTS).arg(LDC_MCP_MAX_ORDER);
        return QJsonObject();
    }
    auto grp = [this](const QJsonValue &v, QString &e) { return resolveGroup(v, e); };
    auto fix = [this](const QJsonValue &v, QString &e) { return resolveFixture(v, e); };
    auto fn = [this](const QJsonValue &v, QString &e) {
        const qint64 id = resolveFunction(v.isDouble() ? QJsonObject{ { "id", v } } : QJsonObject{ { "name", v } }, { "RGBMatrix", "EFX", "Chaser", "Sequence" }, e);
        if (id >= 0 && songIndex().value("chasers").toObject().contains(QString::number(id)))
        {
            e = "A song cue list cannot be an effect of another song.";
            return qint64(-1);
        }
        return id;
    };
    // Teile entfernen (auch aus der Reihenfolge)
    QJsonArray parts = song.value("parts").toArray(), order = song.value("order").toArray();
    QList<quint32> dropFns;
    for (const QJsonValue &rv : removeSpecs)
    {
        int idx = -1;
        for (int i = 0; i < parts.size(); i++)
            if (parts.at(i).toObject().value("id").toString() == rv.toString() || fold(parts.at(i).toObject().value("name").toString()) == fold(rv.toString()))
                idx = i;
        if (idx < 0)
        {
            error = QString("Part \"%1\" not found (removeParts).").arg(rv.toString().left(40));
            return QJsonObject();
        }
        const QJsonObject p = parts.at(idx).toObject();
        for (const char *k : { "scene", "coll" })
            if (p.value(k).isDouble())
                dropFns.append(quint32(p.value(k).toInteger()));
        for (int i = order.size() - 1; i >= 0; i--)
            if (order.at(i).toString() == p.value("id").toString())
                order.removeAt(i);
        parts.removeAt(idx);
    }
    song.insert("parts", parts);
    song.insert("order", order);
    // Teile ändern oder anhängen
    QStringList added;
    for (const QJsonValue &sv : partSpecs)
    {
        const QJsonObject spec = sv.toObject();
        int idx = -1;
        for (int i = 0; i < parts.size(); i++)
            if ((spec.contains("id") && parts.at(i).toObject().value("id").toString() == spec.value("id").toString())
                || (!spec.contains("id") && fold(parts.at(i).toObject().value("name").toString()) == fold(spec.value("name").toString())))
                idx = i;
        if (idx < 0 && spec.contains("id"))
        {
            error = QString("Part id \"%1\" not found.").arg(spec.value("id").toString().left(40));
            return QJsonObject();
        }
        if (idx < 0)
        {
            const QString kind = spec.value("kind").toString().isEmpty() ? QStringLiteral("verse") : spec.value("kind").toString();
            song = coreCall("songcore", "songAddPart", QJsonArray{ song, kind }, error).toObject();
            if (!error.isEmpty())
                return QJsonObject();
            parts = song.value("parts").toArray();
            idx = parts.size() - 1;
            QJsonObject p = parts.at(idx).toObject();
            if (!spec.value("name").toString().simplified().isEmpty())
                p.insert("name", spec.value("name").toString().simplified().left(40));
            parts.replace(idx, p);
            added << p.value("id").toString();
        }
        QJsonObject p = parts.at(idx).toObject();
        if (spec.contains("kind") && added.indexOf(p.value("id").toString()) < 0)
        {
            static const QHash<QString, QString> colors = { { "intro", "#6b7a99" }, { "verse", "#3b7bd8" }, { "prechorus", "#2aa198" }, { "chorus", "#e08a1e" },
                                                            { "bridge", "#9b59b6" }, { "instrumental", "#3fa34d" }, { "outro", "#7f8c8d" }, { "ending", "#b8433a" } };
            if (p.value("color").toString() == colors.value(p.value("kind").toString()) && colors.contains(spec.value("kind").toString()))
                p.insert("color", colors.value(spec.value("kind").toString()));   // Standardfarbe folgt der Art (wie im Lied-Editor)
            p.insert("kind", spec.value("kind").toString());
        }
        if (spec.contains("rename") && !spec.value("rename").toString().simplified().isEmpty())
            p.insert("name", spec.value("rename").toString().simplified().left(40));
        if (!applyPartSpec(this, m_doc, spec, p, warnings, error, grp, fix, fn))
            return QJsonObject();
        parts.replace(idx, p);
    }
    QSet<QString> names;
    for (const QJsonValue &pv : parts)
    {
        const QString n = fold(pv.toObject().value("name").toString());
        if (names.contains(n))
        {
            error = QString("Two parts are named \"%1\".").arg(pv.toObject().value("name").toString());
            return QJsonObject();
        }
        names.insert(n);
    }
    song.insert("parts", parts);
    order = song.value("order").toArray();
    if (args.contains("order"))
    {
        order = QJsonArray();
        if (!readOrder(args.value("order").toArray(), parts, order, error))
            return QJsonObject();
    }
    else
        for (const QString &pid : added)
            order.append(pid);
    song.insert("order", order);
    if (parts.size() > LDC_MCP_MAX_PARTS)
    {
        error = QString("A song can have at most %1 parts (this change would make %2). Remove parts first.").arg(LDC_MCP_MAX_PARTS).arg(parts.size());
        return QJsonObject();
    }
    if (!copy && song == before && baseTargets.isEmpty())
    {
        error = "Nothing to change.";
        return QJsonObject();
    }
    if (!ensureBackup(error, int(added.size()) * 2 + (baseTargets.isEmpty() ? 0 : 1) + (copy ? int(parts.size()) * 2 + 2 : 0)))
        return QJsonObject();
    QList<quint32> created;
    QJsonArray undoCreated;
    if (!baseTargets.isEmpty())
    {
        const QJsonObject r = computeScene(QJsonArray(), baseTargets, error);
        if (!error.isEmpty())
            return QJsonObject();
        for (const QJsonValue &w : r.value("warnings").toArray())
            warnings << w.toString();
        const QString bname = uniqueFunctionName(QString("%1 (Basis)").arg(song.value("title").toString()));
        const qint64 b = apiWrite("scene.create", QJsonObject{ { "name", bname }, { "values", onlyValues(r.value("values").toArray()) } }, error).toObject().value("id").toInteger();
        if (!error.isEmpty())
            return QJsonObject();
        song.insert("base", b);
        created.append(quint32(b));
        undoCreated.append(QJsonObject{ { "id", b }, { "type", "Scene" } });
    }
    const QList<quint32> oldFns = songFunctions(before);
    const QJsonValue songsBefore = pd->value("songs");
    if (copy)
        songs.append(song);
    else
        songs.replace(at, song);
    pd->setValue("songs", songs);
    bool changed = false;
    if (!materializeSong(song, changed, error))
    {
        pd->setValue("songs", songsBefore);
        return QJsonObject();
    }
    songs = pd->value("songs").toArray();
    for (int i = 0; i < songs.size(); i++)
        if (songs.at(i).toObject().value("id") == song.value("id"))
            songs.replace(i, song);
    pd->setValue("songs", songs);
    // entfernte Teile: Teil-Szene/-Kollektion löschen, wenn kein Lied sie mehr benutzt (wie „✕ Teil entfernen“)
    QSet<qint64> used;
    for (const QJsonValue &sv : songs)
    {
        if (sv.toObject().value("base").isDouble())
            used.insert(sv.toObject().value("base").toInteger());
        for (quint32 id : songFunctions(sv.toObject()))
            used.insert(id);
    }
    for (quint32 id : dropFns)
        if (!used.contains(id) && m_doc->function(id) != nullptr)
        {
            QString ignore;
            apiWrite("function.delete", QJsonObject{ { "id", qint64(id) } }, ignore);
        }
    for (quint32 id : songFunctions(song))
        if (!oldFns.contains(id))
        {
            created.append(id);
            if (const Function *f = m_doc->function(id))
                undoCreated.append(QJsonObject{ { "id", qint64(id) }, { "type", f->typeString() } });
        }
    const QString sid = song.value("id").toString();
    ChangeEntry &e = addChange(copy ? QString("Kopie „%1“ von „%2“ angelegt").arg(song.value("title").toString(), original.value("title").toString())
                                    : QString("Lied „%1“ geändert").arg(song.value("title").toString()));
    e.functions = songFunctions(song);
    e.created = created;
    e.songs = { sid };
    e.undo.insert("songs", QJsonArray{ QJsonObject{ { "id", sid }, { "before", copy ? QJsonValue() : QJsonValue(before) }, { "after", songStamp(song) } } });
    e.undo.insert("created", undoCreated);
    markCreated(created, copy ? QStringList{ sid } : QStringList(), e.id);
    notifyChange(e, "update");
    QString ignore;
    return QJsonObject{ { "changed", QJsonObject{ { "song", sid }, { "title", song.value("title") },
                                                  { "copyOf", copy ? original.value("title") : QJsonValue() } } },
                        { "song", toolGetSong(QJsonObject{ { "id", sid } }, ignore) },
                        { "warnings", QJsonArray::fromStringList(warnings) }, { "change", e.id }, { "seeIt", whereToSee("song") } };
}

/*********************************************************************
 * Effekte, Abläufe, Planer
 *********************************************************************/

QJsonObject LdcMcp::toolCreateEffect(const QJsonObject &args, QString &error)
{
    const QString kind = args.value("kind").toString(), name = args.value("name").toString().simplified();
    if (!checkName(name, error) || !checkFolder(args, error))
        return QJsonObject();
    if (const Function *f = m_doc->functionByName(name))
    {
        error = QString("A function named \"%1\" already exists (id %2, %3).").arg(name).arg(f->id()).arg(f->typeString());
        return QJsonObject();
    }
    QStringList warnings;
    QJsonObject params{ { "name", name } };
    QString method;
    if (kind == "matrix")
    {
        method = "matrix.create";
        const qint64 g = resolveGroup(args.value("group"), error);
        if (g < 0)
            return QJsonObject();
        params.insert("group", g);
        QString algo;
        QStringList names;
        for (const QJsonValue &v : api("matrix.algorithms").toArray())
        {
            const QString n = v.toObject().value("name").toString();
            names << n;
            if (fold(n) == fold(args.value("algorithm").toString()))
                algo = n;
        }
        if (algo.isEmpty())
        {
            error = QString("Pattern \"%1\" not found. Available: %2").arg(args.value("algorithm").toString().left(40), names.join(", "));
            return QJsonObject();
        }
        params.insert("algorithm", algo);
        if (args.contains("colors"))
        {
            QJsonArray cols;
            for (const QJsonValue &c : args.value("colors").toArray())
            {
                QString hex;
                if (!readHex(c, hex, error))
                    return QJsonObject();
                cols.append(hex);
            }
            params.insert("colors", cols);
        }
        if (args.contains("properties"))
        {
            if (args.value("properties").toObject().size() > 20)
            {
                error = "Too many properties.";
                return QJsonObject();
            }
            params.insert("properties", args.value("properties"));
        }
        if (args.contains("blend"))
            params.insert("blend", args.value("blend"));
    }
    else if (kind == "movement")
    {
        method = "efx.create";
        QList<quint32> ids;
        if (args.contains("group"))
        {
            const qint64 g = resolveGroup(args.value("group"), error);
            if (g < 0)
                return QJsonObject();
            ids = m_doc->fixtureGroup(quint32(g))->fixtureList();
        }
        for (const QJsonValue &v : args.value("fixtures").toArray())
        {
            const qint64 f = resolveFixture(v, error);
            if (f < 0)
                return QJsonObject();
            ids.append(quint32(f));
        }
        QJsonArray moving;
        for (quint32 id : ids)
        {
            const Fixture *fx = m_doc->fixture(id);
            bool pt = false;
            for (quint32 c = 0; fx && c < fx->channels(); c++)
                pt = pt || ldcMcpChanRole(fx->channel(c)) == "pan" || ldcMcpChanRole(fx->channel(c)) == "tilt";
            if (pt && !moving.contains(qint64(id)))
                moving.append(qint64(id));
        }
        if (moving.isEmpty())
        {
            error = "A movement needs moving heads (fixtures with pan/tilt) - give \"group\" or \"fixtures\".";
            return QJsonObject();
        }
        if (moving.size() < ids.size())
            warnings << QString("%1 fixture(s) without pan/tilt left out.").arg(ids.size() - moving.size());
        QString algo;
        static const QStringList shapes = { "Circle", "Eight", "Line", "Line2", "Diamond", "Square", "SquareChoppy", "SquareTrue", "Leaf", "Lissajous" };
        for (const QString &s : shapes)
            if (fold(s) == fold(args.value("algorithm").toString()))
                algo = s;
        if (algo.isEmpty())
        {
            error = "Shape must be one of: " + shapes.join(", ");
            return QJsonObject();
        }
        const int size = int(std::lround(qBound(0.0, args.value("size").toDouble(30), 100.0) * 1.27));
        params.insert("algorithm", algo);
        params.insert("width", size);
        params.insert("height", size);
        params.insert("fixtures", moving);
    }
    else
    {
        error = "\"kind\" must be \"matrix\" or \"movement\".";
        return QJsonObject();
    }
    if (!ensureBackup(error, 1))
        return QJsonObject();
    const QJsonObject r = apiWrite(method, params, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    const qint64 id = r.value("id").toInteger();
    if (kind == "matrix" && args.contains("stepSeconds"))
        apiWrite("function.speed.set", QJsonObject{ { "id", id }, { "duration", qint64(qBound(0.02, args.value("stepSeconds").toDouble(), 60.0) * 1000) } }, error);
    if (kind == "movement")
        apiWrite("function.speed.set", QJsonObject{ { "id", id }, { "duration", qint64(qBound(0.5, args.value("cycleSeconds").toDouble(8), 600.0) * 1000) } }, error);
    if (args.contains("folder"))
        apiWrite("function.path.set", QJsonObject{ { "id", id }, { "path", args.value("folder").toString() } }, error);
    error.clear();
    const QString type = kind == "matrix" ? "RGBMatrix" : "EFX";
    ChangeEntry &e = addChange(QString("Effekt „%1“ angelegt").arg(name));
    e.functions = { quint32(id) };
    e.created = { quint32(id) };
    e.undo.insert("created", QJsonArray{ QJsonObject{ { "id", id }, { "type", type } } });
    markCreated({ quint32(id) }, {}, e.id);
    notifyChange(e, "create");
    QString ignore;
    return QJsonObject{ { "created", QJsonObject{ { "id", id }, { "name", name }, { "type", type } } },
                        { "effect", toolGetEffect(QJsonObject{ { "id", id } }, ignore) },
                        { "warnings", QJsonArray::fromStringList(warnings) }, { "change", e.id }, { "seeIt", whereToSee(type) } };
}

QJsonObject LdcMcp::toolCreateCuelist(const QJsonObject &args, QString &error)
{
    const QString name = args.value("name").toString().simplified();
    if (!checkName(name, error) || !checkFolder(args, error))
        return QJsonObject();
    if (const Function *f = m_doc->functionByName(name))
    {
        error = QString("A function named \"%1\" already exists (id %2, %3).").arg(name).arg(f->id()).arg(f->typeString());
        return QJsonObject();
    }
    const QJsonArray in = args.value("steps").toArray();
    if (in.isEmpty() || in.size() > LDC_MCP_MAX_STEPS)
    {
        error = QString("Give 1-%1 steps.").arg(LDC_MCP_MAX_STEPS);
        return QJsonObject();
    }
    QJsonArray steps;
    for (const QJsonValue &v : in)
    {
        const QJsonObject s = v.toObject();
        const QJsonValue f = s.value("function");
        const qint64 fid = resolveFunction(f.isDouble() ? QJsonObject{ { "id", f } } : QJsonObject{ { "name", f } }, {}, error);
        if (fid < 0)
            return QJsonObject();
        auto ms = [&](const char *k, double def) { return qint64(std::lround(qBound(0.0, s.contains(k) ? s.value(k).toDouble() : def, 600.0) * 1000)); };
        // Schritt-Notiz: erste Zeile = Titel (note), weitere Zeilen = Notiz für Technik/Ton (notes)
        QString note = s.value("note").toString().simplified().left(200);
        const QString more = s.value("notes").toString().trimmed().left(290);
        if (!more.isEmpty())
            note += "\n" + more;
        steps.append(QJsonObject{ { "function", fid }, { "note", note }, { "fadeIn", ms("fadeIn", 2) },
                                  { "fadeOut", ms("fadeOut", 0) },
                                  { "hold", s.value("hold").isDouble() ? QJsonValue(ms("hold", 0)) : QJsonValue() } });
    }
    if (!ensureBackup(error, 1))
        return QJsonObject();
    const qint64 id = apiWrite("chaser.create", QJsonObject{ { "name", name }, { "steps", steps } }, error).toObject().value("id").toInteger();
    if (!error.isEmpty())
        return QJsonObject();
    if (args.contains("folder"))
        apiWrite("function.path.set", QJsonObject{ { "id", id }, { "path", args.value("folder").toString() } }, error);
    error.clear();
    ChangeEntry &e = addChange(QString("Ablauf „%1“ angelegt").arg(name));
    e.functions = { quint32(id) };
    e.created = { quint32(id) };
    e.undo.insert("created", QJsonArray{ QJsonObject{ { "id", id }, { "type", "Chaser" } } });
    markCreated({ quint32(id) }, {}, e.id);
    notifyChange(e, "create");
    QString ignore;
    return QJsonObject{ { "created", QJsonObject{ { "id", id }, { "name", name }, { "type", "Chaser" } } },
                        { "cuelist", toolGetCuelist(QJsonObject{ { "id", id } }, ignore) }, { "change", e.id }, { "seeIt", whereToSee("Chaser") } };
}

QJsonObject LdcMcp::toolPlanService(const QJsonObject &args, QString &error)
{
    const QString list = args.value("list").toString();
    if (list.trimmed().isEmpty() || list.size() > 20000)
    {
        error = "\"list\": one line per song or item (at most 20000 characters).";
        return QJsonObject();
    }
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    static const QStringList moodTypes = { "Scene", "Chaser", "Sequence", "RGBMatrix", "EFX", "Collection", "Show" };
    auto loadFns = [&]() {
        QJsonArray out;
        for (const QJsonValue &v : api("function.list").toArray())
            if (moodTypes.contains(v.toObject().value("type").toString()))
                out.append(v);
        return out;
    };
    QJsonValue def;
    if (args.contains("defaultMood"))
    {
        const QJsonValue d = args.value("defaultMood");
        const qint64 id = resolveFunction(d.isDouble() ? QJsonObject{ { "id", d } } : QJsonObject{ { "name", d } }, moodTypes, error);
        if (id < 0)
            return QJsonObject();
        def = QString::number(id);   // wie das Auswahlfeld im Planer (Text)
    }
    const QJsonValue moodsBefore = pd->value("songMoods");
    auto ctxNow = [&]() {
        return QJsonObject{ { "library", pd->value("songs").isArray() ? pd->value("songs") : QJsonArray() }, { "fns", loadFns() },
                            { "moods", moodsBefore.isArray() ? moodsBefore : QJsonArray() },
                            { "plans", pd->value("servicePlans").isArray() ? pd->value("servicePlans") : QJsonArray() }, { "def", def.isUndefined() ? QJsonValue("") : def } };
    };
    QJsonObject ctx = ctxNow();
    QJsonArray rows = coreCall("plancore", "planRows", QJsonArray{ ctx, list }, error).toArray();
    if (!error.isEmpty())
        return QJsonObject();
    if (rows.isEmpty())
    {
        error = "The list has no lines.";
        return QJsonObject();
    }
    if (!ensureBackup(error, args.value("createMissingSongs").toBool() ? qMin(int(rows.size()), 50) * 7 + 1 : 1))
        return QJsonObject();
    // neue Lieder (wie „🎵＋ Alle neuen Lieder anlegen“): Strophe + Refrain, Basis = vorgeschlagene Szene
    QList<quint32> created;
    QJsonArray undoCreated, undoSongs, songsMade;
    QStringList newSongIds;
    if (args.value("createMissingSongs").toBool())
    {
        const QJsonArray todo = coreCall("plancore", "newSongsFor", QJsonArray{ ctx, rows }, error).toArray();
        if (!error.isEmpty())
            return QJsonObject();
        QJsonArray titles;
        for (const QJsonValue &tv : todo)
        {
            const QJsonObject t = tv.toObject();
            QJsonObject song = coreCall("songcore", "buildSongSpec", QJsonArray{ t.value("title").toString().left(120), t.value("base"), QJsonArray() }, error).toObject();
            if (!error.isEmpty())
                return QJsonObject();
            // gewählte Stimmung, die keine Szene ist (Ablauf, RGB-Muster …), als Effekt in alle Teile – wie im Planer
            if (t.value("look").isDouble() && m_doc->function(quint32(t.value("look").toInteger())) != nullptr)
            {
                song = coreCall("songcore", "applyLook", QJsonArray{ song, t.value("look") }, error).toObject();
                if (!error.isEmpty())
                    return QJsonObject();
            }
            QJsonArray songs = pd->value("songs").toArray();
            songs.append(song);
            pd->setValue("songs", songs);
            bool changed = false;
            if (!materializeSong(song, changed, error))
                return QJsonObject();
            songs = pd->value("songs").toArray();
            for (int i = 0; i < songs.size(); i++)
                if (songs.at(i).toObject().value("id") == song.value("id"))
                    songs.replace(i, song);
            pd->setValue("songs", songs);
            for (quint32 id : songFunctions(song))
            {
                created.append(id);
                if (const Function *f = m_doc->function(id))
                    undoCreated.append(QJsonObject{ { "id", qint64(id) }, { "type", f->typeString() } });
            }
            newSongIds << song.value("id").toString();
            undoSongs.append(QJsonObject{ { "id", song.value("id") }, { "before", QJsonValue() } });
            songsMade.append(song.value("title"));
            titles.append(t.value("title").toString().simplified().toLower());
        }
        if (!titles.isEmpty())
        {
            ctx = ctxNow();
            rows = coreCall("plancore", "assignNewSongs", QJsonArray{ ctx, rows, titles }, error).toArray();
            if (!error.isEmpty())
                return QJsonObject();
        }
    }
    const double fadeS = qBound(0.0, args.contains("fade") ? args.value("fade").toDouble() : 2.0, 60.0);
    const QJsonArray steps = coreCall("plancore", "planSteps", QJsonArray{ rows, fadeS }, error).toArray();
    if (!error.isEmpty())
        return QJsonObject();
    if (steps.isEmpty())
    {
        error = "No line got a light mood (no matching songs or scenes). Give defaultMood or create songs first (createMissingSongs).";
        return QJsonObject();
    }
    QString name = args.value("name").toString().simplified().left(60);
    if (name.isEmpty())
        name = QString("Gottesdienst %1").arg(QDate::currentDate().toString("dd.MM.yyyy"));
    name = uniqueFunctionName(name);
    const QJsonObject c = apiWrite("chaser.create", QJsonObject{ { "name", name }, { "steps", steps } }, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    const qint64 cid = c.value("id").toInteger();
    ctx = ctxNow();
    const QJsonObject rec = coreCall("plancore", "planRecord", QJsonArray{ QJsonObject{
        { "rows", rows }, { "name", name }, { "fadeS", fadeS }, { "text", list }, { "plans", ctx.value("plans") }, { "moods", ctx.value("moods") },
        { "chaser", cid }, { "chaserName", c.value("name") }, { "planId", QJsonValue() } } }, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    pd->setValue("songMoods", rec.value("moods"));
    pd->setValue("servicePlans", rec.value("plans"));
    created.append(quint32(cid));
    undoCreated.append(QJsonObject{ { "id", cid }, { "type", "Chaser" } });
    ChangeEntry &e = addChange(QString("Gottesdienst-Ablauf „%1“ geplant").arg(name));
    e.functions = created;
    e.created = created;
    e.songs = newSongIds;
    e.undo.insert("created", undoCreated);
    if (!undoSongs.isEmpty())
        e.undo.insert("songs", undoSongs);
    e.undo.insert("plan", rec.value("plan").toObject().value("id"));
    e.undo.insert("moodsBefore", moodsBefore);
    markCreated(created, newSongIds, e.id);
    notifyChange(e, "create");
    QJsonArray items;
    for (const QJsonValue &rv : rows)
    {
        const QJsonObject r = rv.toObject();
        items.append(QJsonObject{ { "title", r.value("title") }, { "type", r.value("type") },
                                  { "mood", r.value("mood").isDouble() ? functionRef(quint32(r.value("mood").toInteger())) : QJsonValue() } });
    }
    return QJsonObject{ { "created", QJsonObject{ { "cuelist", functionRef(quint32(cid)) }, { "plan", rec.value("plan").toObject().value("id") },
                                                  { "songsCreated", songsMade } } },
                        { "items", items }, { "change", e.id }, { "seeIt", whereToSee("plan") },
                        { "hint", "Items without a mood are skipped in the cue list (no light change). Check the moods with the user." } };
}

/*********************************************************************
 * Gruppen, Paletten
 *********************************************************************/

QJsonObject LdcMcp::toolCreateGroup(const QJsonObject &args, QString &error)
{
    const QString name = args.value("name").toString().simplified();
    if (!checkName(name, error))
        return QJsonObject();
    QList<quint32> ids;
    const QJsonArray in = args.value("fixtures").toArray();
    if (in.isEmpty() || in.size() > 256)
    {
        error = "Give 1-256 fixtures.";
        return QJsonObject();
    }
    for (const QJsonValue &v : in)
    {
        const qint64 f = resolveFixture(v, error);
        if (f < 0)
            return QJsonObject();
        if (!ids.contains(quint32(f)))
            ids.append(quint32(f));
    }
    QList<quint32> sorted = ids;
    std::sort(sorted.begin(), sorted.end());
    for (FixtureGroup *g : m_doc->fixtureGroups())
    {
        QList<quint32> have = g->fixtureList();
        std::sort(have.begin(), have.end());
        if (fold(g->name()) == fold(name))
        {
            error = QString("A group named \"%1\" already exists (id %2). Use it.").arg(g->name()).arg(g->id());
            return QJsonObject();
        }
        if (have == sorted)
        {
            error = QString("The group \"%1\" (id %2) already contains exactly these fixtures. Use it instead of a duplicate.").arg(g->name()).arg(g->id());
            return QJsonObject();
        }
    }
    if (!ensureBackup(error, 1))
        return QJsonObject();
    QJsonArray fx;
    for (quint32 id : ids)
        fx.append(qint64(id));
    const QJsonObject g = apiWrite("group.create", QJsonObject{ { "name", name }, { "fixtures", fx } }, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    ChangeEntry &e = addChange(QString("Gruppe „%1“ angelegt").arg(name));
    e.undo.insert("groups", QJsonArray{ QJsonObject{ { "id", g.value("id") }, { "name", name } } });
    notifyChange(e, "create");
    return QJsonObject{ { "created", QJsonObject{ { "id", g.value("id") }, { "name", name }, { "fixtures", fx } } }, { "change", e.id },
                        { "seeIt", whereToSee("group") } };
}

QJsonObject LdcMcp::toolCreatePalette(const QJsonObject &args, QString &error)
{
    const QString name = args.value("name").toString().simplified(), type = args.value("type").toString();
    if (!checkName(name, error))
        return QJsonObject();
    QJsonArray values;
    if (type == "Color")
    {
        QString hex;
        if (!readHex(args.value("color"), hex, error))
            return QJsonObject();
        int w = -1, a = -1, u = -1;
        if (!readPct(args, "white", w, error) || !readPct(args, "amber", a, error) || !readPct(args, "uv", u, error))
            return QJsonObject();
        if (w >= 0 || a >= 0 || u >= 0)
            hex += QString("%1%2%3").arg(qMax(0, w), 2, 16, QChar('0')).arg(qMax(0, a), 2, 16, QChar('0')).arg(qMax(0, u), 2, 16, QChar('0'));
        values.append(hex);
    }
    else if (type == "Dimmer")
    {
        int v = -1;
        if (!readPct(args, "intensity", v, error) || v < 0)
        {
            error = error.isEmpty() ? "Dimmer palette needs \"intensity\" (%)." : error;
            return QJsonObject();
        }
        values.append(v);
    }
    else if (type == "Pan" || type == "Tilt" || type == "PanTilt")
    {
        if (type != "Tilt" && !args.value("pan").isDouble()) { error = "\"pan\" (degrees) missing."; return QJsonObject(); }
        if (type != "Pan" && !args.value("tilt").isDouble()) { error = "\"tilt\" (degrees) missing."; return QJsonObject(); }
        if (type != "Tilt") values.append(qint64(args.value("pan").toDouble()));
        if (type != "Pan") values.append(qint64(args.value("tilt").toDouble()));
    }
    else if (type == "Zoom" && args.value("zoom").isDouble())
        values.append(args.value("zoom").toDouble());
    else if (type == "Gobo" && args.value("gobo").isDouble())
        values.append(args.value("gobo").toInt());
    else
    {
        error = "\"type\" must be Color, Dimmer, Pan, Tilt, PanTilt, Zoom (with zoom) or Gobo (with gobo).";
        return QJsonObject();
    }
    for (const QJsonValue &pv : api("palette.list").toArray())
    {
        const QJsonObject p = pv.toObject();
        if (fold(p.value("name").toString()) == fold(name))
        {
            error = QString("A palette named \"%1\" already exists (id %2). Use it.").arg(p.value("name").toString()).arg(p.value("id").toInteger());
            return QJsonObject();
        }
        QJsonArray pv2 = p.value("values").toArray();
        bool same = p.value("type").toString() == type && pv2.size() == values.size();
        for (int i = 0; same && i < values.size(); i++)
            same = values.at(i).isString() ? fold(pv2.at(i).toString()) == fold(values.at(i).toString()) : qAbs(pv2.at(i).toDouble() - values.at(i).toDouble()) < 0.01;
        if (same)
        {
            error = QString("The palette \"%1\" (id %2) already has exactly these values. Use it.").arg(p.value("name").toString()).arg(p.value("id").toInteger());
            return QJsonObject();
        }
    }
    if (!ensureBackup(error, 1))
        return QJsonObject();
    const QJsonObject p = apiWrite("palette.create", QJsonObject{ { "name", name }, { "type", type }, { "values", values } }, error).toObject();
    if (!error.isEmpty())
        return QJsonObject();
    ChangeEntry &e = addChange(QString("Palette „%1“ angelegt").arg(name));
    e.undo.insert("palettes", QJsonArray{ QJsonObject{ { "id", p.value("id") }, { "name", name } } });
    notifyChange(e, "create");
    return QJsonObject{ { "created", QJsonObject{ { "id", p.value("id") }, { "name", name }, { "type", type }, { "values", values } } },
                        { "change", e.id }, { "seeIt", whereToSee("palette") } };
}

/*********************************************************************
 * Umbenennen, Ordner, Löschen
 *********************************************************************/

/** gehört die Funktion zu einem Lied (Lied-Ablauf, Teil)? dann Text für den Fehler */
static QString songOwned(const QJsonObject &idx, quint32 id)
{
    const QString k = QString::number(id);
    if (idx.value("chasers").toObject().contains(k))
        return idx.value("chasers").toObject().value(k).toString();
    if (idx.value("parts").toObject().contains(k))
        return idx.value("parts").toObject().value(k).toString();
    return QString();
}

QJsonObject LdcMcp::toolRenameFunction(const QJsonObject &args, QString &error)
{
    const qint64 id = resolveFunction(args, {}, error);
    if (id < 0)
        return QJsonObject();
    const QString newName = args.value("newName").toString().simplified();
    if (!checkName(newName, error))
        return QJsonObject();
    const QString song = songOwned(songIndex(), quint32(id));
    if (!song.isEmpty())
    {
        error = QString("\"%1\" belongs to the song \"%2\" and is named by it - use update_song (rename).").arg(functionName(quint32(id)), song);
        return QJsonObject();
    }
    const Function *other = m_doc->functionByName(newName);
    if (other != nullptr && other->id() != quint32(id))
    {
        error = QString("A function named \"%1\" already exists (id %2).").arg(newName).arg(other->id());
        return QJsonObject();
    }
    const QString old = functionName(quint32(id));
    if (old == newName)
        return QJsonObject{ { "unchanged", true }, { "id", id }, { "name", old } };
    if (!mayModify(QString("\"%1\"").arg(old), "f:" + QString::number(id), isAiCreated(quint32(id)), " Ask the user to rename it in LightDeck.", error))
        return QJsonObject();
    if (!ensureBackup(error))
        return QJsonObject();
    apiWrite("function.rename", QJsonObject{ { "id", id }, { "name", newName } }, error);
    if (!error.isEmpty())
        return QJsonObject();
    ChangeEntry &e = addChange(QString("„%1“ umbenannt in „%2“").arg(old, newName));
    e.functions = { quint32(id) };
    e.undo.insert("renamed", QJsonArray{ QJsonObject{ { "id", id }, { "name", old }, { "after", newName } } });
    notifyChange(e, "update");
    return QJsonObject{ { "renamed", QJsonObject{ { "id", id }, { "from", old }, { "to", newName } } }, { "change", e.id } };
}

QJsonObject LdcMcp::toolMoveToFolder(const QJsonObject &args, QString &error)
{
    if (!checkFolder(args, error))
        return QJsonObject();
    QList<quint32> ids;
    if (args.contains("ids"))
    {
        const QJsonArray in = args.value("ids").toArray();
        if (in.size() > 100)
        {
            error = "At most 100 functions at once.";
            return QJsonObject();
        }
        for (const QJsonValue &v : in)
        {
            const qint64 id = resolveFunction(QJsonObject{ { "id", v } }, {}, error);
            if (id < 0)
                return QJsonObject();
            ids.append(quint32(id));
        }
    }
    else
    {
        const qint64 id = resolveFunction(args, {}, error);
        if (id < 0)
            return QJsonObject();
        ids.append(quint32(id));
    }
    if (ids.isEmpty())
    {
        error = "Give \"ids\" or \"name\".";
        return QJsonObject();
    }
    const QJsonObject idx = songIndex();
    for (quint32 id : ids)
    {
        if (!songOwned(idx, id).isEmpty())
        {
            error = QString("\"%1\" belongs to the song \"%2\"; its folder is managed by the song.").arg(functionName(id), songOwned(idx, id));
            return QJsonObject();
        }
        if (!mayModify(QString("\"%1\"").arg(functionName(id)), "f:" + QString::number(id), isAiCreated(id), " Ask the user to move it in LightDeck.", error))
            return QJsonObject();
    }
    if (!ensureBackup(error))
        return QJsonObject();
    QJsonArray moved, undo;
    for (quint32 id : ids)
    {
        const QString was = m_doc->function(id)->path(true);
        apiWrite("function.path.set", QJsonObject{ { "id", qint64(id) }, { "path", args.value("folder").toString() } }, error);
        if (!error.isEmpty())
            return QJsonObject();
        undo.append(QJsonObject{ { "id", qint64(id) }, { "path", was }, { "after", m_doc->function(id)->path(true) } });
        moved.append(functionRef(id));
    }
    ChangeEntry &e = addChange(QString("%1 Funktion(en) in den Ordner „%2“ gelegt").arg(ids.size()).arg(args.value("folder").toString()));
    e.functions = ids;
    e.undo.insert("moved", undo);
    notifyChange(e, "update");
    return QJsonObject{ { "moved", moved }, { "folder", args.value("folder").toString() }, { "change", e.id } };
}

QJsonObject LdcMcp::toolDeleteFunction(const QJsonObject &args, QString &error)
{
    const qint64 id = resolveFunction(args, {}, error);
    if (id < 0)
        return QJsonObject();
    if (!isAiCreated(quint32(id)))
    {
        error = QString("\"%1\" was not created by an AI (or a person has accepted/changed it since). Only the user can delete "
                        "it in LightDeck (Einrichten > Alle Funktionen).").arg(functionName(quint32(id)));
        return QJsonObject();
    }
    const QString song = songOwned(songIndex(), quint32(id));
    if (!song.isEmpty())
    {
        error = QString("\"%1\" is part of the song \"%2\" - use update_song (removeParts) instead.").arg(functionName(quint32(id)), song);
        return QJsonObject();
    }
    if (!ensureBackup(error))
        return QJsonObject();
    const QString name = functionName(quint32(id));
    apiWrite("function.delete", QJsonObject{ { "id", id } }, error);
    if (!error.isEmpty())
        return QJsonObject();
    for (auto it = m_writeSessions.begin(); it != m_writeSessions.end(); ++it)
        it.value().created.remove(quint32(id));
    unmark({ quint32(id) }, {});
    ChangeEntry &e = addChange(QString("„%1“ gelöscht").arg(name));
    e.undoable = false;
    e.note = "Gelöschtes kommt nur mit „Sitzung zurücknehmen“ zurück";
    notifyChange(e, "delete");
    return QJsonObject{ { "deleted", QJsonObject{ { "id", id }, { "name", name } } }, { "change", e.id } };
}
