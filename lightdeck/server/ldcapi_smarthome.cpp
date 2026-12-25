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
#include <QSet>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "qlcfixturedefcache.h"
#include "qlcfixturemode.h"
#include "qlcfixturedef.h"
#include "inputoutputmap.h"
#include "ioplugincache.h"
#include "qlcioplugin.h"
#include "outputpatch.h"
#include "qlcchannel.h"
#include "universe.h"
#include "fixture.h"
#include "doc.h"
#include "ldcsmarthomedef.h"   // Gerätetyp als Text (erzeugt beim Konfigurieren)

/*
 * Aufbau:
 * - Das Plugin „Smart Home“ (plugins/smarthome) spricht mit der Bridge und hält die Schlüssel (Datei mit Rechten 600).
 *   Der Server ruft es über QMetaObject::invokeMethod("ldcCommand") auf – Antworten enthalten nie Schlüssel; zur Sicherheit
 *   werden Felder mit verdächtigen Namen hier noch einmal entfernt, bevor etwas in den Browser geht.
 * - Welche Lampe (Gerät im Projekt) zu welchem Hue-Kanal gehört, steht im Projekt (project.extra "smarthome":
 *   { lamps: [{ fixture, lamp, backend }] }) – ohne Schlüssel, darf also mit exportiert werden.
 * - Daraus rechnet smartHomeSync() die Lage der Kanäle (Dimmer, RGB, Farbtemperatur) je Lampe und gibt sie dem Plugin –
 *   sofort nach Änderungen über die API und zusätzlich einmal je Sekunde (Gerät verschoben, Projekt geladen …).
 */

namespace
{
    const char *kPluginName = "Smart Home";
    const char *kDefManufacturer = "LightDeck";
    const char *kDefModel = "Smart-Home-Lampe";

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
    // project.extra "smarthome".lamps kommt aus dem Projekt (evtl. fremd): nur gültige Einträge, je Gerät einmal, höchstens 256
    QJsonArray out;
    QSet<quint32> seen;
    const QJsonArray in = LdcProjectData::forDoc(m_doc)->value("smarthome").toObject().value("lamps").toArray();
    for (int i = 0; i < in.size() && i < 4096 && out.size() < 256; i++)
    {
        const QJsonObject l = in.at(i).toObject();
        const QJsonValue fv = l.value("fixture"), lv = l.value("lamp");
        if (!fv.isDouble() || !lv.isDouble() || (l.contains("backend") && l.value("backend").toString() != QLatin1String("hue")))
            continue;
        const qint64 fid = fv.toInteger(-1), lamp = lv.toInteger(-1);
        if (fid < 0 || fid > 0xFFFFFFF || lamp < 0 || lamp > 255 || seen.contains(quint32(fid)) || m_doc->fixture(quint32(fid)) == nullptr)
            continue;
        seen.insert(quint32(fid));
        out.append(QJsonObject{ { "fixture", fid }, { "lamp", lamp }, { "backend", "hue" } });
    }
    return out;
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
                            { "graceMs", st.value("graceMs") }, { "summary", true } };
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
        lamps.append(QJsonObject{ { "fixture", qint64(fx->id()) }, { "name", fx->name() }, { "lamp", l.value("lamp").toInt() },
                                  { "backend", l.value("backend").toString("hue") }, { "universe", int(fx->universe()) + 1 },
                                  { "address", int(fx->address()) + 1 },
                                  { "mode", fx->fixtureMode() ? fx->fixtureMode()->name() : QString() } });
    }
    st.insert("lamps", lamps);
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
    for (const QJsonValue &v : smartHomeLamps())
    {
        const QJsonObject l = v.toObject();
        const Fixture *fx = m_doc->fixture(quint32(l.value("fixture").toInteger(-1)));
        const QLCFixtureMode *mode = fx ? fx->fixtureMode() : nullptr;
        if (mode == nullptr)
            continue;
        QVariantMap s{ { "backend", l.value("backend").toString("hue") }, { "lamp", l.value("lamp").toInt(-1) },
                       { "universe", fx->universe() }, { "address", int(fx->address()) } };
        const QList<QLCChannel *> chs = mode->channels();
        for (int i = 0; i < chs.size() && i < 32; i++)
        {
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
    if (method == "smarthome.release" || method == "smarthome.resume" || method == "smarthome.blink")
    {
        QVariantMap p;
        if (params.contains("backend"))
            p.insert("backend", params.value("backend").toString());
        const QVariantMap r = smartHomeCall(method.mid(10), p);
        if (r.value("result").toMap().value("error").toString() == QLatin1String("notready"))
            return fail("invalid", "Erst mit der Bridge koppeln und einen Entertainment-Bereich wählen");
        return smartHomeStatus(r.value("status").toMap(), full);
    }
    if (method == "smarthome.lamps.create")
    {
        // „Als Lampen anlegen“: je Hue-Kanal des gewählten Bereichs eine Smart-Home-Lampe im Smart-Home-Universe
        static const QStringList modes = { "Farbe + Weiß", "nur Weiß", "nur Helligkeit" };
        const QString modeName = params.value("mode").toString(modes.first());
        if (!modes.contains(modeName))
            return fail("invalid", "\"mode\": „Farbe + Weiß“, „nur Weiß“ oder „nur Helligkeit“");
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

        // Gerätetyp in die Benutzerbibliothek (liegt dem Programm bei)
        QLCFixtureDefCache *cache = m_doc->fixtureDefCache();
        if (cache->fixtureDef(kDefManufacturer, kDefModel) == nullptr)
        {
            if (!cache->storeFixtureDef(QStringLiteral("LightDeck-Smart-Home-Lampe.qxf"), QString::fromUtf8(kLdcSmartHomeQxf))
                || cache->fixtureDef(kDefManufacturer, kDefModel) == nullptr)
                return fail("failed", "Gerätetyp „Smart-Home-Lampe“ konnte nicht angelegt werden");
        }
        const QLCFixtureMode *mode = cache->fixtureDef(kDefManufacturer, kDefModel)->mode(modeName);
        if (mode == nullptr)
            return fail("failed", "Gerätetyp „Smart-Home-Lampe“ konnte nicht angelegt werden");
        const int width = mode->channels().size();

        // Universe mit Ausgang „Smart Home“ suchen oder anlegen
        QString ec, em;
        int uni = smartHomeStatus(raw).value("universe").toInt(0);
        if (uni <= 0)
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

        LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        QJsonObject extra = pd->value("smarthome").toObject();
        QJsonArray lamps;
        QSet<int> have;
        for (const QJsonValue &v : smartHomeLamps())
        {
            lamps.append(v);
            have.insert(v.toObject().value("lamp").toInt());
        }
        int created = 0;
        QJsonArray skipped;
        for (const QVariant &cv : channels)
        {
            const QVariantMap ch = cv.toMap();
            const int lamp = ch.value("lamp").toInt();
            if (have.contains(lamp) || lamps.size() >= 256 || created >= 20)   // ein Bereich hat höchstens 20 Kanäle
                continue;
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
                    skipped.append(ch.value("name").toString().left(60));
                continue;
            }
            const QJsonObject r = callInternal(Technician, QStringLiteral("Smart Home"), "fixture.add",
                                               QJsonObject{ { "manufacturer", kDefManufacturer }, { "model", kDefModel }, { "mode", modeName },
                                                            { "name", ch.value("name").toString().left(60) }, { "universe", uni },
                                                            { "address", addr + 1 } }, ec, em).toObject();
            const QJsonArray fxs = r.value("fixtures").toArray();
            if (!ec.isEmpty() || fxs.isEmpty())
                return fail(ec.isEmpty() ? QStringLiteral("failed") : ec, em);
            lamps.append(QJsonObject{ { "fixture", fxs.first().toObject().value("id") }, { "lamp", lamp }, { "backend", "hue" } });
            have.insert(lamp);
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
