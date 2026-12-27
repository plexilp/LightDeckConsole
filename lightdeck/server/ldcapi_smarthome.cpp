/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_smarthome.cpp – API v2 smarthome.*: Ausgang „Smart Home“ (Philips Hue) einrichten, Lampen anlegen und zuordnen,
  Stream-Zustand melden, Lampen freigeben (Konzept lightdeck/docs/KONZEPT-SMARTHOME.md, Stufe H1)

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

#include <QJsonDocument>
#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <QSet>
#include <algorithm>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "qlcfixturedefcache.h"
#include "qlcfixturemode.h"
#include "qlcfixturehead.h"
#include "qlcfixturedef.h"
#include "inputoutputmap.h"
#include "ioplugincache.h"
#include "qlcioplugin.h"
#include "outputpatch.h"
#include "qlcchannel.h"
#include "universe.h"
#include "fixture.h"
#include "doc.h"
#include "ldcsmarthometypes.h"   // eingebaute Gerätetypen, Wahl aus der Typ-Erkennung

/*
 * Aufbau:
 * - Das Plugin „Smart Home“ (plugins/smarthome) spricht mit der Bridge und hält die Schlüssel (Datei mit Rechten 600).
 *   Der Server ruft es über QMetaObject::invokeMethod("ldcCommand") auf – Antworten enthalten nie Schlüssel; zur Sicherheit
 *   werden Felder mit verdächtigen Namen hier noch einmal entfernt, bevor etwas in den Browser geht.
 * - Welche Lampe (Gerät im Projekt) zu welchem Hue-Kanal gehört, steht im Projekt (project.extra "smarthome":
 *   { lamps: [{ fixture, lamp, backend, head?, shape? }] }) – ohne Schlüssel, darf also mit exportiert werden.
 *   head: Kopf des Geräts (0 …) bei Lampen mit mehreren Abschnitten (Hue Gradient: je Abschnitt ein Entertainment-Kanal),
 *   shape: erkannte Bauform (Raumbild: bulb, strip, gradient, spot, table, bar).
 *   area: Entertainment-Bereich, zu dem die Kanal-Nummer gehört (Nummern gelten je Bereich); ohne = jeder Bereich (ältere Projekte).
 * - Daraus rechnet smartHomeSync() die Lage der Kanäle (Dimmer, RGB, Farbtemperatur) je Lampe und gibt sie dem Plugin –
 *   sofort nach Änderungen über die API und zusätzlich einmal je Sekunde (Gerät verschoben, Projekt geladen …).
 */

namespace
{
    const char *kPluginName = "Smart Home";
    const QStringList kShapes = { "bulb", "strip", "gradient", "spot", "table", "bar" };

    /** Felder, die nie in eine Antwort gehören (Schlüssel der Bridge) */
    QJsonValue scrub(const QJsonValue &v)
    {
        // gemeinsame Liste der Geheimnis-Namen (LdcProjectData::isSecretKey: user, username, *key, psk, pin*, token, password …)
        if (v.isObject())
        {
            QJsonObject o;
            const QJsonObject in = v.toObject();
            for (auto it = in.constBegin(); it != in.constEnd(); ++it)
                if (!LdcProjectData::isSecretKey(it.key()))
                    o.insert(it.key(), scrub(it.value()));
            return o;
        }
        if (v.isArray())
        {
            QJsonArray a;
            for (const QJsonValue &x : v.toArray())
                a.append(scrub(x));
            return a;
        }
        return v;
    }
}

QJsonArray LdcApi::smartHomeLamps() const
{
    // project.extra "smarthome".lamps kommt aus dem Projekt (evtl. fremd): nur gültige Einträge, je Gerät und Kopf einmal, höchstens 256
    QJsonArray out;
    QSet<quint64> seen;
    const QJsonArray in = LdcProjectData::forDoc(m_doc)->value("smarthome").toObject().value("lamps").toArray();
    for (int i = 0; i < in.size() && i < 4096 && out.size() < 256; i++)
    {
        const QJsonObject l = in.at(i).toObject();
        const QJsonValue fv = l.value("fixture"), lv = l.value("lamp"), hv = l.value("head");
        if (!fv.isDouble() || !lv.isDouble() || (l.contains("backend") && l.value("backend").toString() != QLatin1String("hue"))
            || (l.contains("head") && !hv.isDouble()))
            continue;
        const qint64 fid = fv.toInteger(-1), lamp = lv.toInteger(-1), head = l.contains("head") ? hv.toInteger(-1) : -1;
        const quint64 key = (quint64(fid) << 8) | quint64(head + 1);
        if (fid < 0 || fid > 0xFFFFFFF || lamp < 0 || lamp > 255 || head < -1 || head > 63 || seen.contains(key)
            || m_doc->fixture(quint32(fid)) == nullptr)
            continue;
        seen.insert(key);
        QJsonObject o{ { "fixture", fid }, { "lamp", lamp }, { "backend", "hue" } };
        if (head >= 0)
            o.insert("head", head);
        if (kShapes.contains(l.value("shape").toString()))
            o.insert("shape", l.value("shape").toString());
        static const QRegularExpression areaRx(QStringLiteral("^[0-9a-fA-F-]{36}$"));
        if (areaRx.match(l.value("area").toString()).hasMatch())
            o.insert("area", l.value("area").toString());
        out.append(o);
    }
    return out;
}

namespace
{
    /** Eintrag gehört zum gewählten Bereich (ohne Angabe: ja – Projekte vor der Typ-Erkennung) */
    bool inArea(const QJsonObject &l, const QString &areaId)
    {
        return !l.contains("area") || l.value("area").toString() == areaId;
    }
    QString currentArea(const QVariantMap &status)
    {
        for (const QVariant &b : status.value("backends").toList())
            if (b.toMap().value("id").toString() == QLatin1String("hue"))
                return b.toMap().value("area").toMap().value("id").toString();
        return QString();
    }
}

int LdcApi::smartHomeLampCount() const
{
    // Geräte (eine Gradient-Leiste mit 7 Abschnitten ist eine Lampe)
    QSet<qint64> fx;
    for (const QJsonValue &v : smartHomeLamps())
        fx.insert(v.toObject().value("fixture").toInteger());
    return fx.size();
}

QObject *LdcApi::smartHomePlugin()
{
    QLCIOPlugin *p = m_doc->ioPluginCache()->plugin(QString::fromLatin1(kPluginName));
    if (p && !m_smartHomeConnected)
    {
        // über SIGNAL()/SLOT(): unter Windows liegt das Plugin in einer eigenen DLL
        m_smartHomeConnected = connect(p, SIGNAL(ldcChanged()), this, SLOT(slotSmartHomeChanged()));
    }
    return p;
}

void LdcApi::initSmartHome()
{
    m_smartHomeTimer.setInterval(1000);
    connect(&m_smartHomeTimer, &QTimer::timeout, this, [this]() { smartHomeSync(false); });
    if (smartHomePlugin())
    {
        m_smartHomeTimer.start();
        smartHomeSync(true);
    }
}

QVariantMap LdcApi::smartHomeCall(const QString &method, const QVariantMap &params)
{
    QObject *p = smartHomePlugin();
    QVariantMap out;
    if (p)
        QMetaObject::invokeMethod(p, "ldcCommand", Qt::DirectConnection, Q_RETURN_ARG(QVariantMap, out),
                                  Q_ARG(QString, method), Q_ARG(QVariantMap, params));
    return out;
}

QJsonObject LdcApi::smartHomeStatus(const QVariantMap &raw, bool full)
{
    QJsonObject st = scrub(QJsonObject::fromVariantMap(raw.isEmpty() ? smartHomeCall("status", QVariantMap()).value("status").toMap()
                                                                      : raw)).toObject();
    if (!full)
    {
        // Gäste (und das Ereignis an alle): nur, was der Knopf „⏹ Hue freigeben“ braucht – keine Adresse, ID, Suchergebnisse, Fehlertexte
        QJsonArray bs;
        for (const QJsonValue &b : st.value("backends").toArray())
        {
            const QJsonObject o = b.toObject();
            QJsonObject t;
            for (const char *k : { "id", "name", "state", "inUse", "hold", "active", "releaseInMs", "paired", "ready", "open", "dtls", "blinking" })
                if (o.contains(QLatin1String(k)))
                    t.insert(QLatin1String(k), o.value(QLatin1String(k)));
            bs.append(t);
        }
        return QJsonObject{ { "available", smartHomePlugin() != nullptr }, { "backends", bs }, { "inUse", st.value("inUse") },
                            { "graceMs", st.value("graceMs") }, { "enabled", st.value("enabled").toBool(true) }, { "lampCount", smartHomeLampCount() },
                            { "summary", true } };
    }
    st.insert("available", smartHomePlugin() != nullptr);
    // Windows: lässt sich OpenSSL nicht laden (Qt nimmt dann Schannel, kein DTLS), fehlt fast immer die Visual-C++-Laufzeit –
    // die bringt der Installer nur mit „Smart Home (Philips Hue)“. LDC_SMARTHOME_VCHINT=1 erzwingt den Hinweis (Tests).
    const QJsonObject tls = tlsInfo();
    bool vcMissing = qEnvironmentVariable("LDC_SMARTHOME_TEST") == "1" && qEnvironmentVariable("LDC_SMARTHOME_VCHINT") == "1";
#ifdef Q_OS_WIN
    vcMissing = vcMissing || !tls.value("backends").toArray().contains(QJsonValue("openssl"));
#endif
    st.insert("tls", tls);
    if (vcMissing)
        st.insert("hint", "vcruntime");
    // Lampen im Projekt und das Universe, dessen Ausgang „Smart Home“ ist
    QJsonArray lamps;
    for (const QJsonValue &v : smartHomeLamps())
    {
        const QJsonObject l = v.toObject();
        const Fixture *fx = m_doc->fixture(quint32(l.value("fixture").toInteger(-1)));
        if (fx == nullptr)
            continue;
        QJsonObject o{ { "fixture", qint64(fx->id()) }, { "name", fx->name() }, { "lamp", l.value("lamp").toInt() },
                       { "backend", l.value("backend").toString("hue") }, { "universe", int(fx->universe()) + 1 },
                       { "address", int(fx->address()) + 1 },
                       { "mode", fx->fixtureMode() ? fx->fixtureMode()->name() : QString() },
                       { "manufacturer", fx->fixtureDef() ? fx->fixtureDef()->manufacturer() : QString() },
                       { "model", fx->fixtureDef() ? fx->fixtureDef()->model() : QString() } };
        for (const char *k : { "head", "shape", "area" })
            if (l.contains(QLatin1String(k)))
                o.insert(QLatin1String(k), l.value(QLatin1String(k)));
        lamps.append(o);
    }
    st.insert("lamps", lamps);
    st.insert("lampCount", smartHomeLampCount());
    QJsonValue uni;
    InputOutputMap *io = m_doc->inputOutputMap();
    for (quint32 u = 0; u < io->universesCount(); u++)
    {
        // Ausgang „Smart Home“ an beliebiger Stelle (ein Universe kann mehrere Ausgänge haben)
        const Universe *un = io->universe(u);
        for (int i = 0; un && i < un->outputPatchesCount() && uni.isNull(); i++)
        {
            const OutputPatch *op = un->outputPatch(i);
            if (op && op->isPatched() && op->pluginName() == QLatin1String(kPluginName))
                uni = int(u) + 1;
        }
        if (!uni.isNull())
            break;
    }
    st.insert("universe", uni);
    return st;
}

void LdcApi::slotSmartHomeChanged()
{
    // gebündelt melden (Plugin meldet bei jedem Zustandswechsel)
    if (m_smartHomeQueued)
        return;
    m_smartHomeQueued = true;
    QTimer::singleShot(100, this, [this]()
    {
        m_smartHomeQueued = false;
        QJsonObject st = smartHomeStatus(QVariantMap(), false);   // geht an alle, auch Gäste
        // Kurzfassung ändert sich nicht bei allem (Suchergebnisse, Bereiche …): Zähler, damit die Seite Smart Home nachlädt
        static quint64 seq = 0;
        st.insert("seq", qint64(++seq));
        const QByteArray js = QJsonDocument(st).toJson(QJsonDocument::Compact);
        if (js == m_smartHomeStateSent)
            return;
        m_smartHomeStateSent = js;
        broadcast("engine", "smarthome.state", st);
    });
}

void LdcApi::smartHomeSync(bool force)
{
    if (smartHomePlugin() == nullptr)
        return;
    if (!m_smartHomeTimer.isActive())
        m_smartHomeTimer.start();
    QVariantList slotList;
    const QString area = currentArea(smartHomeCall("status", QVariantMap()).value("status").toMap());
    for (const QJsonValue &v : smartHomeLamps())
    {
        const QJsonObject l = v.toObject();
        if (!inArea(l, area))   // Kanal-Nummern eines anderen Bereichs
            continue;
        const Fixture *fx = m_doc->fixture(quint32(l.value("fixture").toInteger(-1)));
        const QLCFixtureMode *mode = fx ? fx->fixtureMode() : nullptr;
        if (mode == nullptr)
            continue;
        QVariantMap s{ { "backend", l.value("backend").toString("hue") }, { "lamp", l.value("lamp").toInt(-1) },
                       { "universe", fx->universe() }, { "address", int(fx->address()) } };
        // Kopf (Abschnitt einer Gradient-Leiste): erst seine eigenen Kanäle, dann die gemeinsamen (Helligkeit) –
        // Kanäle anderer Köpfe nie
        const int head = l.value("head").toInt(-1);
        const QList<QLCChannel *> chs = mode->channels();
        QList<int> order;
        if (head < 0)
        {
            for (int i = 0; i < chs.size() && i < 64; i++)
                order.append(i);
        }
        else
        {
            const QVector<QLCFixtureHead> heads = mode->heads();
            if (head >= heads.size() || heads.size() > 64)   // Gradient-Leiste hat höchstens 16 Abschnitte
                continue;
            QSet<quint32> inHeads;
            for (const QLCFixtureHead &h : heads)
                for (quint32 c : h.channels())
                    inHeads.insert(c);
            for (quint32 c : heads.at(head).channels())
                if (c < 64)
                    order.append(int(c));
            for (int i = 0; i < chs.size() && i < 64; i++)
                if (!inHeads.contains(quint32(i)))
                    order.append(i);
        }
        for (int i : std::as_const(order))
        {
            if (i >= chs.size())
                continue;
            const QLCChannel *ch = chs.at(i);
            const char *role = nullptr;
            switch (ch->preset())
            {
                case QLCChannel::IntensityMasterDimmer:
                case QLCChannel::IntensityDimmer: role = "dimmer"; break;
                case QLCChannel::IntensityRed: role = "red"; break;
                case QLCChannel::IntensityGreen: role = "green"; break;
                case QLCChannel::IntensityBlue: role = "blue"; break;
                case QLCChannel::ColorCTOMixer:
                case QLCChannel::ColorCTCMixer:
                case QLCChannel::ColorCTBMixer: role = "ct"; break;
                default: break;
            }
            if (role == nullptr && ch->name() == QLatin1String("Farbtemperatur"))
                role = "ct";
            if (role == nullptr && ch->preset() == QLCChannel::Custom && ch->group() == QLCChannel::Intensity)
            {
                if (ch->colour() == QLCChannel::Red) role = "red";
                else if (ch->colour() == QLCChannel::Green) role = "green";
                else if (ch->colour() == QLCChannel::Blue) role = "blue";
                else if (ch->colour() == QLCChannel::NoColour) role = "dimmer";
            }
            if (role && !s.contains(QLatin1String(role)))
                s.insert(QLatin1String(role), i);
        }
        slotList.append(s);
    }
    const QVariantMap params{ { "slots", slotList } };
    const QByteArray sig = QJsonDocument(QJsonObject::fromVariantMap(params)).toJson(QJsonDocument::Compact);
    if (!force && sig == m_smartHomePatchSent)
        return;
    m_smartHomePatchSent = sig;
    smartHomeCall("patch", params);
}

QJsonValue LdcApi::dispatchSmartHome(Role role, const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    const bool full = role >= Technician;   // Gäste und Bediener: nur die Kurzfassung (ohne Adresse, ID, Suchergebnisse, Fehlertexte)
    if (smartHomePlugin() == nullptr)
    {
        if (method == "smarthome.status")
            return smartHomeStatus(QVariantMap(), full);
        return fail("notfound", "Der Ausgang „Smart Home“ ist auf diesem Gerät nicht installiert");
    }
    auto backendCmd = [&](const QString &cmd, const QVariantMap &extra = QVariantMap()) -> QJsonValue
    {
        QVariantMap p = extra;
        p.insert("backend", params.value("backend").toString("hue"));
        p.insert("cmd", cmd);
        const QVariantMap r = smartHomeCall("backend", p);
        const QString err = r.value("result").toMap().value("error").toString();
        if (err == QLatin1String("address"))
            return fail("invalid", "Bitte die IP-Adresse der Bridge im lokalen Netz angeben (z. B. 192.168.178.20)");
        if (err == QLatin1String("busy"))
            return fail("busy", "Die Kopplung läuft schon");
        if (err == QLatin1String("notfound"))
            return fail("notfound", "Entertainment-Bereich nicht gefunden");
        if (err == QLatin1String("notpaired"))
            return fail("invalid", "Erst mit der Bridge koppeln");
        if (!err.isEmpty())
            return fail("failed", "Das hat nicht geklappt: " + err);
        return smartHomeStatus(r.value("status").toMap());
    };

    if (method == "smarthome.status")
        return smartHomeStatus(QVariantMap(), full);
    if (method == "smarthome.discover")
        return backendCmd("discover");
    if (method == "smarthome.pair")
        return backendCmd("pair", QVariantMap{ { "address", params.value("address").toString().left(60) },
                                               { "bridgeId", params.value("bridgeId").toString().left(40) },
                                               { "bridgeName", params.value("bridgeName").toString().left(60) } });
    if (method == "smarthome.forget")
        return backendCmd("forget");
    if (method == "smarthome.areas")
        return backendCmd("areas");
    if (method == "smarthome.area.set")
        return backendCmd("area", QVariantMap{ { "id", params.value("id").toString().left(40) } });
    if (method == "smarthome.enable")
    {
        // Hauptschalter „Smart Home aktiv“: aus = nie streamen, laufender Stream endet sofort (Einstellung des Geräts)
        if (!params.value("on").isBool())
            return fail("invalid", "\"on\": true oder false");
        const QVariantMap r = smartHomeCall("enable", QVariantMap{ { "on", params.value("on").toBool() } });
        return smartHomeStatus(r.value("status").toMap(), full);
    }
    if (method == "smarthome.release" || method == "smarthome.resume" || method == "smarthome.blink")
    {
        QVariantMap p;
        if (params.contains("backend"))
            p.insert("backend", params.value("backend").toString());
        const QVariantMap r = smartHomeCall(method.mid(10), p);
        if (r.value("result").toMap().value("error").toString() == QLatin1String("disabled"))
            return fail("invalid", "Smart Home ist ausgeschaltet");
        if (r.value("result").toMap().value("error").toString() == QLatin1String("notready"))
            return fail("invalid", "Erst mit der Bridge koppeln und einen Entertainment-Bereich wählen");
        return smartHomeStatus(r.value("status").toMap(), full);
    }
    if (method == "smarthome.lamps.create")
    {
        // „Als Lampen anlegen“: je Hue-Lampe des gewählten Bereichs ein Gerät im Smart-Home-Universe. "mode": "auto" (Standard) wählt
        // den Gerätetyp aus der Typ-Erkennung des Plugins (Gradient-Leiste = ein Gerät mit einem Kopf je Abschnitt, E27-Birnen …);
        // unbekannte Lampen und ein fest gewählter Modus: allgemeine „Smart-Home-Lampe“ in diesem Modus (wie bisher)
        static const QStringList modes = { "Farbe + Weiß", "nur Weiß", "nur Helligkeit" };
        const QString modeParam = params.value("mode").toString(QStringLiteral("auto"));
        const bool autoType = modeParam == QLatin1String("auto");
        if (!autoType && !modes.contains(modeParam))
            return fail("invalid", "\"mode\": „auto“, „Farbe + Weiß“, „nur Weiß“ oder „nur Helligkeit“");
        const QString fallbackMode = autoType ? modes.first() : modeParam;
        const QVariantMap raw = smartHomeCall("status", QVariantMap()).value("status").toMap();
        QVariantMap hue;
        for (const QVariant &b : raw.value("backends").toList())
            if (b.toMap().value("id").toString() == QLatin1String("hue"))
                hue = b.toMap();
        QVariantList channels;
        const QString areaId = hue.value("area").toMap().value("id").toString();
        for (const QVariant &a : hue.value("areas").toList())
            if (a.toMap().value("id").toString() == areaId)
                channels = a.toMap().value("channels").toList();
        if (!hue.value("paired").toBool() || areaId.isEmpty() || channels.isEmpty())
            return fail("invalid", "Erst mit der Bridge koppeln und einen Entertainment-Bereich mit Lampen wählen");

        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        QJsonObject extra = pd->value("smarthome").toObject();
        QJsonArray lamps;
        QSet<int> have;
        for (const QJsonValue &v : smartHomeLamps())
        {
            lamps.append(v);
            if (inArea(v.toObject(), areaId))
                have.insert(v.toObject().value("lamp").toInt());
        }

        // Geräte, die angelegt werden: je Kanal eins, Abschnitte einer Gradient-Leiste zusammen (nach Abschnitt sortiert)
        struct Unit { QString name; QVariantMap type; QList<QPair<int, int>> parts; };   // parts: (Abschnitt, Hue-Kanal)
        QList<Unit> units;
        QHash<int, int> unitOfDevice;
        for (int i = 0; i < channels.size() && i < 20; i++)   // ein Bereich hat höchstens 20 Kanäle
        {
            const QVariantMap ch = channels.at(i).toMap();
            const int lamp = ch.value("lamp", -1).toInt();
            if (lamp < 0 || lamp > 255 || have.contains(lamp))
                continue;
            QVariantMap type = autoType ? LdcSmartHomeTypes::choose(ch, fallbackMode)
                                        : QVariantMap{ { "manufacturer", "LightDeck" }, { "model", "Smart-Home-Lampe" }, { "mode", modeParam },
                                                       { "heads", 0 } };
            if (type.value("heads").toInt() > 0)
            {
                const int dev = ch.value("device").toInt();
                if (!unitOfDevice.contains(dev))
                {
                    unitOfDevice.insert(dev, units.size());
                    units.append(Unit{ ch.value("base").toString().left(60), type, {} });
                }
                units[unitOfDevice.value(dev)].parts.append({ qBound(0, ch.value("segment").toInt(), 63), lamp });
                continue;
            }
            units.append(Unit{ ch.value("name").toString().left(60), type, { { 0, lamp } } });
        }

        // Universe mit Ausgang „Smart Home“ suchen oder anlegen
        QString ec, em;
        int uni = smartHomeStatus(raw).value("universe").toInt(0);
        if (uni <= 0 && !units.isEmpty())
        {
            const QJsonObject added = callInternal(Admin, QStringLiteral("Smart Home"), "io.universe.add",
                                                   QJsonObject{ { "name", "Smart Home" } }, ec, em).toObject();
            if (!ec.isEmpty())
                return fail(ec, em);
            uni = added.value("universe").toInt();
            callInternal(Admin, QStringLiteral("Smart Home"), "io.output.set",
                         QJsonObject{ { "universe", uni }, { "plugin", kPluginName }, { "line", 0 } }, ec, em);
            if (!ec.isEmpty())
                return fail(ec, em);
        }

        QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
        int created = 0;
        QJsonArray skipped;
        for (Unit &u : units)
        {
            if (lamps.size() >= 256)
                break;
            std::sort(u.parts.begin(), u.parts.end());
            const QString manu = u.type.value("manufacturer").toString(), model = u.type.value("model").toString();
            const QString modeName = u.type.value("mode").toString();
            QLCFixtureDef *def = cache->fixtureDef(manu, model);
            const QLCFixtureMode *mode = def ? def->mode(modeName) : nullptr;
            if (mode == nullptr)
                return fail("failed", "Ein Smart-Home-Gerätetyp fehlt in der Bibliothek");
            const int width = mode->channels().size();
            // nächste freie Adresse im Smart-Home-Universe
            QVector<bool> used(512, false);
            for (const Fixture *fx : m_doc->fixtures())
                if (int(fx->universe()) == uni - 1)
                    for (quint32 i = 0; i < qMax(1u, fx->channels()); i++)
                        if (fx->address() + i < 512)
                            used[int(fx->address() + i)] = true;
            int addr = -1;
            for (int a = 0; a + width <= 512 && addr < 0; a++)
            {
                bool free = true;
                for (int i = 0; i < width && free; i++)
                    free = !used.at(a + i);
                if (free)
                    addr = a;
            }
            if (addr < 0)
            {
                if (skipped.size() < 20)
                    skipped.append(u.name);
                continue;
            }
            const QJsonObject r = callInternal(Technician, QStringLiteral("Smart Home"), "fixture.add",
                                               QJsonObject{ { "manufacturer", manu }, { "model", model }, { "mode", modeName },
                                                            { "name", u.name }, { "universe", uni }, { "address", addr + 1 } }, ec, em).toObject();
            const QJsonArray fxs = r.value("fixtures").toArray();
            if (!ec.isEmpty() || fxs.isEmpty())
                return fail(ec.isEmpty() ? QStringLiteral("failed") : ec, em);
            const QJsonValue fid = fxs.first().toObject().value("id");
            const bool multi = u.type.value("heads").toInt() > 0;
            const QString shape = u.type.value("shape").toString();
            for (int k = 0; k < u.parts.size() && k < mode->heads().size() + (multi ? 0 : 1); k++)
            {
                QJsonObject e{ { "fixture", fid }, { "lamp", u.parts.at(k).second }, { "backend", "hue" }, { "area", areaId } };
                if (multi)
                    e.insert("head", k);
                if (kShapes.contains(shape))
                    e.insert("shape", shape);
                lamps.append(e);
                have.insert(u.parts.at(k).second);
            }
            created++;
        }
        extra.insert("lamps", lamps);
        pd->setValue("smarthome", extra);
        smartHomeSync(true);
        QJsonObject out = smartHomeStatus();
        out.insert("created", created);
        out.insert("skipped", skipped);
        return out;
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
