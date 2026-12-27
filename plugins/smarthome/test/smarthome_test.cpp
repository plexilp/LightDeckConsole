/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthome_test.cpp – Unit-Tests für den Ausgang „Smart Home“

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

#include <QTemporaryDir>
#include <QHostAddress>
#include <QJsonObject>
#include <QJsonArray>
#include <QFile>
#include <QtTest>

#include "smarthome_test.h"
#include "smarthomecolor.h"
#include "smarthomemdns.h"
#include "smarthomestore.h"
#include "huebackend.h"
#include "smarthomeplugin.h"

#define FUZZ(a, b, eps) QVERIFY2(qAbs((a) - (b)) < (eps), qPrintable(QString("%1 != %2").arg(a).arg(b)))

void SmartHome_Test::rgbToXy()
{
    // Grundfarben: Eckpunkte der Wide-Gamut-Matrix (Hue-Dokumentation)
    SmartHomeXyb r = SmartHomeColor::rgbToXyb(255, 0, 0);
    FUZZ(r.x, 0.7006, 0.001);
    FUZZ(r.y, 0.2993, 0.001);
    FUZZ(r.bri, 1.0, 1e-9);
    SmartHomeXyb g = SmartHomeColor::rgbToXyb(0, 255, 0);
    FUZZ(g.x, 0.1724, 0.001);
    FUZZ(g.y, 0.7468, 0.001);
    SmartHomeXyb b = SmartHomeColor::rgbToXyb(0, 0, 255);
    FUZZ(b.x, 0.1355, 0.001);
    FUZZ(b.y, 0.0399, 0.001);
    // Weiß und halbes Weiß: gleicher Farbort, Helligkeit = hellster Anteil
    SmartHomeXyb w = SmartHomeColor::rgbToXyb(255, 255, 255);
    FUZZ(w.x, 0.3227, 0.001);
    FUZZ(w.y, 0.3290, 0.001);
    SmartHomeXyb w2 = SmartHomeColor::rgbToXyb(128, 128, 128);
    FUZZ(w2.x, w.x, 1e-6);
    FUZZ(w2.y, w.y, 1e-6);
    FUZZ(w2.bri, 128 / 255.0, 1e-9);
    // Schwarz: aus
    QCOMPARE(SmartHomeColor::rgbToXyb(0, 0, 0).bri, 0.0);
}

void SmartHome_Test::kelvinToXy()
{
    // Planck-Kurve (Referenzwerte CIE 1931): 2700 K ≈ (0,4599; 0,4106), 6500 K ≈ (0,3135; 0,3236)
    SmartHomeXyb warm = SmartHomeColor::kelvinToXy(2700);
    FUZZ(warm.x, 0.4599, 0.002);
    FUZZ(warm.y, 0.4106, 0.002);
    SmartHomeXyb cold = SmartHomeColor::kelvinToXy(6500);
    FUZZ(cold.x, 0.3135, 0.002);
    FUZZ(cold.y, 0.3236, 0.002);
    // Kanal 0 = warm (2000 K), 255 = kalt (6500 K)
    QCOMPARE(SmartHomeColor::ctValueToKelvin(0), 2000.0);
    QCOMPARE(SmartHomeColor::ctValueToKelvin(255), 6500.0);
    QVERIFY(SmartHomeColor::kelvinToXy(SmartHomeColor::ctValueToKelvin(0)).x > SmartHomeColor::kelvinToXy(SmartHomeColor::ctValueToKelvin(255)).x);
}

void SmartHome_Test::slotColorModes()
{
    QByteArray data(512, 0);
    // „Farbe + Weiß“ ab Adresse 10: Dimmer, R, G, B, Farbtemperatur
    SmartHomeSlot full;
    full.address = 10;
    full.dimmer = 0; full.red = 1; full.green = 2; full.blue = 3; full.ct = 4;
    QCOMPARE(SmartHomeColor::slotColor(full, data).bri, 0.0);   // alles 0 = aus

    data[10] = char(255);                                        // nur Dimmer → Weiß in Farbtemperatur (CT 0 = 2000 K)
    SmartHomeXyb c = SmartHomeColor::slotColor(full, data);
    FUZZ(c.bri, 1.0, 1e-9);
    FUZZ(c.x, SmartHomeColor::kelvinToXy(2000).x, 1e-9);

    data[11] = char(255);                                        // Rot, Dimmer halb
    data[10] = char(128);
    c = SmartHomeColor::slotColor(full, data);
    FUZZ(c.x, 0.7006, 0.001);
    FUZZ(c.bri, 128 / 255.0, 1e-6);

    data[10] = 0;                                                // Dimmer aus → aus, auch mit Farbe
    QCOMPARE(SmartHomeColor::slotColor(full, data).bri, 0.0);

    // „nur Weiß“: Dimmer + Farbtemperatur
    SmartHomeSlot white;
    white.address = 20;
    white.dimmer = 0; white.ct = 1;
    data[20] = char(255);
    data[21] = char(255);
    c = SmartHomeColor::slotColor(white, data);
    FUZZ(c.x, SmartHomeColor::kelvinToXy(6500).x, 1e-9);
    FUZZ(c.bri, 1.0, 1e-9);

    // „nur Helligkeit“: warmweiß 2700 K
    SmartHomeSlot dim;
    dim.address = 30;
    dim.dimmer = 0;
    data[30] = char(51);
    c = SmartHomeColor::slotColor(dim, data);
    FUZZ(c.x, SmartHomeColor::kelvinToXy(2700).x, 1e-9);
    FUZZ(c.bri, 0.2, 1e-9);

    // nur RGB ohne Dimmer: Helligkeit aus der Farbe, Schwarz = aus
    SmartHomeSlot rgb;
    rgb.address = 40;
    rgb.red = 0; rgb.green = 1; rgb.blue = 2;
    QCOMPARE(SmartHomeColor::slotColor(rgb, data).bri, 0.0);
    data[42] = char(255);
    FUZZ(SmartHomeColor::slotColor(rgb, data).x, 0.1355, 0.001);

    // Lampe am Ende des Universe: fehlende Werte zählen als 0, kein Lesen außerhalb
    SmartHomeSlot edge;
    edge.address = 510;
    edge.dimmer = 0; edge.red = 1; edge.green = 2; edge.blue = 3; edge.ct = 4;
    data[510] = char(255);
    data[511] = char(255);
    c = SmartHomeColor::slotColor(edge, data);
    FUZZ(c.x, 0.7006, 0.001);
}

void SmartHome_Test::gradientHead()
{
    // Kopf einer Gradient-Leiste: Helligkeit (gemeinsam) + RGB des Abschnitts, ohne Farbtemperatur
    QByteArray data(512, 0);
    SmartHomeSlot head;
    head.address = 100;
    head.dimmer = 0; head.red = 4; head.green = 5; head.blue = 6;   // zweiter Kopf: Kanäle 4–6
    data[100] = char(255);
    QCOMPARE(SmartHomeColor::slotColor(head, data).bri, 0.0);       // Abschnitt schwarz = aus (nicht weiß)
    data[106] = char(255);
    const SmartHomeXyb c = SmartHomeColor::slotColor(head, data);
    FUZZ(c.x, 0.1355, 0.001);
    FUZZ(c.bri, 1.0, 1e-9);
    data[100] = char(51);
    FUZZ(SmartHomeColor::slotColor(head, data).bri, 0.2, 1e-9);     // Helligkeit wirkt auf jeden Abschnitt
}

void SmartHome_Test::classifyLights()
{
    auto dev = [](const char *model, const char *arch, const char *product)
    {
        return QJsonObject{ { "product_data", QJsonObject{ { "model_id", model }, { "product_archetype", arch }, { "product_name", product } } } };
    };
    const QJsonObject color{ { "color", QJsonObject{ { "gamut_type", "C" } } }, { "color_temperature", QJsonObject{ { "mirek", 366 } } },
                             { "dimming", QJsonObject{ { "brightness", 100 } } } };
    const QJsonObject ct{ { "color_temperature", QJsonObject{ { "mirek", 366 } } }, { "dimming", QJsonObject{ { "brightness", 100 } } } };
    const QJsonObject grad{ { "color", QJsonObject{ { "gamut_type", "C" } } }, { "gradient", QJsonObject{ { "points_capable", 5 } } } };

    QVariantMap r = HueBackend::classifyLight(grad, dev("LCX004", "hue_lightstrip", "Hue gradient lightstrip"), 7);
    QCOMPARE(r.value("kind").toString(), QString("gradient"));
    QCOMPARE(r.value("shape").toString(), QString("strip"));
    QCOMPARE(r.value("family").toString(), QString("hue-gradient"));
    QCOMPARE(r.value("model").toString(), QString("LCX004"));

    r = HueBackend::classifyLight(color, dev("LCA001", "sultan_bulb", "Hue color lamp"), 1);
    QCOMPARE(r.value("kind").toString(), QString("color"));
    QCOMPARE(r.value("shape").toString(), QString("bulb"));
    QCOMPARE(r.value("family").toString(), QString("hue-e27-color"));

    r = HueBackend::classifyLight(ct, dev("LTA001", "classic_bulb", "Hue white ambiance lamp"), 1);
    QCOMPARE(r.value("kind").toString(), QString("ct"));
    QCOMPARE(r.value("family").toString(), QString("hue-e27-ct"));

    // Kerze (E14) mit Farbe: Bauform Birne, aber kein E27-Typ; Spot und Leiste ohne Gradient
    r = HueBackend::classifyLight(color, dev("LCT012", "candle_bulb", "Hue color candle"), 1);
    QCOMPARE(r.value("family").toString(), QString());
    QCOMPARE(r.value("shape").toString(), QString("bulb"));
    QCOMPARE(HueBackend::classifyLight(color, dev("LCG002", "spot_bulb", "Hue color spot"), 1).value("shape").toString(), QString("spot"));
    r = HueBackend::classifyLight(color, dev("LST002", "hue_lightstrip", "Hue lightstrip plus"), 1);
    QCOMPARE(r.value("kind").toString(), QString("color"));
    QCOMPARE(r.value("shape").toString(), QString("strip"));
    QCOMPARE(HueBackend::classifyLight(QJsonObject{ { "dimming", QJsonObject() } }, QJsonObject(), 1).value("kind").toString(), QString("dim"));

    // unbekannt (keine Angaben) → allgemeiner Typ
    r = HueBackend::classifyLight(QJsonObject{ { "metadata", QJsonObject{ { "name", "x" } } } }, QJsonObject(), 1);
    QCOMPARE(r.value("kind").toString(), QString());
    QCOMPARE(r.value("shape").toString(), QString());

    // fremde Werte: zu lang / falsche Zeichen werden verworfen, Produktname gekürzt
    r = HueBackend::classifyLight(color, dev("<script>alert(1)</script>", "Sultan Bulb!", QString(500, 'x').toUtf8().constData()), 1);
    QVERIFY(!r.contains("model"));
    QVERIFY(!r.contains("archetype"));
    QCOMPARE(r.value("product").toString().size(), 60);
}

void SmartHome_Test::buildAreasGradient()
{
    // Bereich mit einer Gradient-Leiste (3 Kanäle, ein Entertainment-Dienst) und einer Birne
    QJsonArray chans;
    for (int i = 0; i < 3; i++)
        chans.append(QJsonObject{ { "channel_id", i }, { "members", QJsonArray{ QJsonObject{ { "service", QJsonObject{ { "rid", "ent-g" } } }, { "index", i } } } } });
    chans.append(QJsonObject{ { "channel_id", 3 }, { "members", QJsonArray{ QJsonObject{ { "service", QJsonObject{ { "rid", "ent-b" } } }, { "index", 0 } } } } });
    chans.append(QJsonObject{ { "channel_id", 999 }, { "members", QJsonArray() } });   // ungültige Kanal-ID
    const QJsonDocument conf(QJsonObject{ { "data", QJsonArray{ QJsonObject{ { "id", "1a2b3c4d-0000-4000-8000-123456789abc" },
                                                                               { "metadata", QJsonObject{ { "name", "TV" } } }, { "channels", chans } },
                                                                  QJsonObject{ { "id", "../../etc" }, { "channels", QJsonArray() } } } } });
    const QJsonDocument ent(QJsonObject{ { "data", QJsonArray{
        QJsonObject{ { "id", "ent-g" }, { "owner", QJsonObject{ { "rid", "dev-g" } } }, { "renderer_reference", QJsonObject{ { "rid", "light-g" } } } },
        QJsonObject{ { "id", "ent-b" }, { "owner", QJsonObject{ { "rid", "dev-b" } } }, { "renderer_reference", QJsonObject{ { "rid", "light-b" } } } } } } });
    const QJsonDocument lights(QJsonObject{ { "data", QJsonArray{
        QJsonObject{ { "id", "light-g" }, { "metadata", QJsonObject{ { "name", "TV-Leiste" } } }, { "color", QJsonObject() },
                     { "gradient", QJsonObject{ { "points_capable", 5 } } } },
        QJsonObject{ { "id", "light-b" }, { "metadata", QJsonObject{ { "name", "Sofa" } } }, { "color", QJsonObject() }, { "color_temperature", QJsonObject() } } } } });
    const QJsonDocument devs(QJsonObject{ { "data", QJsonArray{
        QJsonObject{ { "id", "dev-g" }, { "product_data", QJsonObject{ { "model_id", "LCX004" }, { "product_archetype", "hue_lightstrip" } } } },
        QJsonObject{ { "id", "dev-b" }, { "product_data", QJsonObject{ { "model_id", "LCA001" }, { "product_archetype", "sultan_bulb" } } } } } } });
    const QVariantList areas = HueBackend::buildAreas(conf, ent, lights, devs);
    QCOMPARE(areas.size(), 1);   // Bereich mit ungültiger ID verworfen
    const QVariantList ch = areas.first().toMap().value("channels").toList();
    QCOMPARE(ch.size(), 4);
    for (int i = 0; i < 3; i++)
    {
        const QVariantMap m = ch.at(i).toMap();
        QCOMPARE(m.value("family").toString(), QString("hue-gradient"));
        QCOMPARE(m.value("segment").toInt(), i);
        QCOMPARE(m.value("segments").toInt(), 3);
        QCOMPARE(m.value("device").toInt(), 0);
        QCOMPARE(m.value("base").toString(), QString("TV-Leiste"));
        QCOMPARE(m.value("name").toString(), QString("TV-Leiste %1").arg(i + 1));
    }
    QCOMPARE(ch.at(3).toMap().value("family").toString(), QString("hue-e27-color"));
    QCOMPARE(ch.at(3).toMap().value("device").toInt(), 1);
    QCOMPARE(ch.at(3).toMap().value("name").toString(), QString("Sofa"));

    // ohne Geräte (alte Bridge, Fehler): Kanäle trotzdem da, Art aus der Lampe
    const QVariantList bare = HueBackend::buildAreas(conf, ent, lights, QJsonDocument());
    QCOMPARE(bare.first().toMap().value("channels").toList().at(3).toMap().value("kind").toString(), QString("color"));
}

void SmartHome_Test::to16()
{
    QCOMPARE(SmartHomeColor::to16(0.0), quint16(0));
    QCOMPARE(SmartHomeColor::to16(1.0), quint16(65535));
    QCOMPARE(SmartHomeColor::to16(0.5), quint16(32768));
    QCOMPARE(SmartHomeColor::to16(2.0), quint16(65535));
    QCOMPARE(SmartHomeColor::to16(-1.0), quint16(0));
}

void SmartHome_Test::hueFrame()
{
    const QByteArray id("1a2b3c4d-0000-4000-8000-123456789abc");
    QCOMPARE(id.size(), 36);
    QMap<int, SmartHomeXyb> colors;
    SmartHomeXyb a;
    a.x = 1.0; a.y = 0.0; a.bri = 0.5;
    colors.insert(3, a);
    colors.insert(0, SmartHomeXyb());
    const QByteArray f = HueBackend::buildFrame(id, 7, colors);
    QCOMPARE(f.size(), 16 + 36 + 2 * 7);
    QCOMPARE(f.left(9), QByteArray("HueStream"));
    QCOMPARE(int(f.at(9)), 2);     // Version 2.0
    QCOMPARE(int(f.at(10)), 0);
    QCOMPARE(int(f.at(11)), 7);    // Sequenz
    QCOMPARE(int(f.at(14)), 1);    // xy + Helligkeit
    QCOMPARE(f.mid(16, 36), id);
    // Kanal 0 zuerst (sortiert), D65, aus
    QCOMPARE(int(uchar(f.at(52))), 0);
    QCOMPARE(int(uchar(f.at(57))), 0);
    QCOMPARE(int(uchar(f.at(58))), 0);
    // Kanal 3: x = 0xFFFF, y = 0, Helligkeit = 0x8000 (Big Endian)
    QCOMPARE(int(uchar(f.at(59))), 3);
    QCOMPARE(f.mid(60, 6), QByteArray::fromHex("ffff00008000"));

    // höchstens 20 Kanäle je Nachricht
    QMap<int, SmartHomeXyb> many;
    for (int i = 0; i < 25; i++)
        many.insert(i, a);
    QCOMPARE(HueBackend::buildFrame(id, 0, many).size(), 52 + 20 * 7);
}

void SmartHome_Test::localAddress()
{
    QVERIFY(HueBackend::isLocalAddress(QHostAddress("192.168.1.20")));
    QVERIFY(HueBackend::isLocalAddress(QHostAddress("10.0.0.5")));
    QVERIFY(HueBackend::isLocalAddress(QHostAddress("172.20.1.1")));
    qunsetenv("LDC_SMARTHOME_TEST");
    QVERIFY(!HueBackend::isLocalAddress(QHostAddress("127.0.0.1")));   // Loopback nur in den Tests mit der Attrappe
    qputenv("LDC_SMARTHOME_TEST", "1");
    QVERIFY(HueBackend::isLocalAddress(QHostAddress("127.0.0.1")));
    qunsetenv("LDC_SMARTHOME_TEST");
    QVERIFY(HueBackend::isAreaId("1a2b3c4d-0000-4000-8000-123456789abc"));
    QVERIFY(!HueBackend::isAreaId("../../resource/light"));
    QVERIFY(!HueBackend::isAreaId("1a2b3c4d-0000-4000-8000-123456789abc/x"));
    QVERIFY(HueBackend::isLocalAddress(QHostAddress("fe80::1")));
    QVERIFY(HueBackend::isLocalAddress(QHostAddress("fd00::12")));
    QVERIFY(!HueBackend::isLocalAddress(QHostAddress("8.8.8.8")));
    QVERIFY(!HueBackend::isLocalAddress(QHostAddress("172.32.0.1")));
    QVERIFY(!HueBackend::isLocalAddress(QHostAddress("2001:db8::1")));
    QVERIFY(!HueBackend::isLocalAddress(QHostAddress()));
}

void SmartHome_Test::mdnsQuery()
{
    const QByteArray q = SmartHomeMdns::buildQuery("_hue._tcp.local");
    QCOMPARE(q.left(12), QByteArray::fromHex("000000000001000000000000"));
    QCOMPARE(q.mid(12, 23), QByteArray("\x04_hue\x04_tcp\x05local\x00", 17) + QByteArray::fromHex("000c8001"));
}

namespace
{
    QByteArray name(const QString &n)
    {
        QByteArray out;
        for (const QString &l : n.split('.', Qt::SkipEmptyParts))
        {
            out.append(char(l.size()));
            out.append(l.toUtf8());
        }
        out.append(char(0));
        return out;
    }
    QByteArray rr(const QByteArray &owner, quint16 type, const QByteArray &rdata)
    {
        QByteArray r = owner;
        r.append(char(type >> 8)); r.append(char(type & 0xFF));
        r.append(QByteArray::fromHex("800100000078"));   // Klasse IN (cache flush), TTL 120 s
        r.append(char(rdata.size() >> 8)); r.append(char(rdata.size() & 0xFF));
        r.append(rdata);
        return r;
    }
}

void SmartHome_Test::mdnsParse()
{
    // Antwort wie von einer Hue-Bridge: PTR (mit Kompression), SRV, TXT, A
    QByteArray p = QByteArray::fromHex("000084000000000100000003");
    const int svcAt = p.size();
    p.append(name("_hue._tcp.local"));
    p.append(QByteArray::fromHex("000c0001000011940000"));   // PTR, IN, TTL, Länge (unten gesetzt)
    const int lenAt = p.size() - 2;
    QByteArray inst = QByteArray("\x0eHue Bridge 1A2", 15);
    inst.append(char(0xC0));
    inst.append(char(svcAt));                                 // Zeiger auf „_hue._tcp.local“
    p[lenAt] = char(0);
    p[lenAt + 1] = char(inst.size());
    const int instAt = p.size();
    p.append(inst);
    QByteArray instPtr;
    instPtr.append(char(0xC0));
    instPtr.append(char(instAt));
    QByteArray srv = QByteArray::fromHex("0000000001bb");     // Priorität, Gewicht, Port 443
    srv.append(name("ecb5fa1a2b3c.local"));
    p.append(rr(instPtr, 33, srv));
    QByteArray txt;
    const QByteArray kv1("bridgeid=ecb5fafffe1a2b3c"), kv2("modelid=BSB002");
    txt.append(char(kv1.size())); txt.append(kv1);
    txt.append(char(kv2.size())); txt.append(kv2);
    p.append(rr(instPtr, 16, txt));
    p.append(rr(name("ecb5fa1a2b3c.local"), 1, QByteArray::fromHex("c0a8b214")));   // 192.168.178.20

    const QList<SmartHomeMdns::Service> list = SmartHomeMdns::parseResponse(p, "_hue._tcp.local");
    QCOMPARE(list.size(), 1);
    QCOMPARE(list.first().instance, QString("Hue Bridge 1A2._hue._tcp.local"));
    QCOMPARE(list.first().host, QString("ecb5fa1a2b3c.local"));
    QCOMPARE(int(list.first().port), 443);
    QCOMPARE(list.first().address, QHostAddress("192.168.178.20"));
    QCOMPARE(list.first().txt.value("bridgeid"), QString("ecb5fafffe1a2b3c"));

    // kaputte Pakete: nichts finden, nicht abstürzen
    QVERIFY(SmartHomeMdns::parseResponse(p.left(40), "_hue._tcp.local").size() <= 1);
    QVERIFY(SmartHomeMdns::parseResponse(QByteArray(5, 'x'), "_hue._tcp.local").isEmpty());
    QByteArray loop = QByteArray::fromHex("000084000000000100000000") + QByteArray::fromHex("c00c");   // Zeiger auf sich selbst
    QVERIFY(SmartHomeMdns::parseResponse(loop, "_hue._tcp.local").isEmpty());
    for (int cut = 12; cut < p.size(); cut += 7)
        SmartHomeMdns::parseResponse(p.left(cut), "_hue._tcp.local");
}

void SmartHome_Test::storePermissions()
{
    QTemporaryDir dir;
    QVERIFY(dir.isValid());
    const QString path = dir.path() + "/sub/lightdeck-smarthome.json";
    qputenv("LDC_SMARTHOME_FILE", path.toUtf8());
    {
        SmartHomeStore s;
        QVERIFY(s.setSection("hue", QJsonObject{ { "user", "geheim" } }));
    }
    QVERIFY(QFile::exists(path));
#ifndef Q_OS_WIN
    const QFileDevice::Permissions perm = QFile::permissions(path);
    QVERIFY(perm & QFileDevice::ReadOwner);
    QVERIFY(perm & QFileDevice::WriteOwner);
    QVERIFY(!(perm & (QFileDevice::ReadGroup | QFileDevice::ReadOther | QFileDevice::WriteGroup | QFileDevice::WriteOther)));
#endif
    SmartHomeStore again;
    QCOMPARE(again.section("hue").value("user").toString(), QString("geheim"));
    qunsetenv("LDC_SMARTHOME_FILE");
}

void SmartHome_Test::enabledPersists()
{
    // Hauptschalter „Smart Home aktiv“: Einstellung des Geräts (Abschnitt "general"), übersteht den Neustart des Plugins,
    // berührt die Kopplung (Abschnitt "hue" mit den Schlüsseln) nicht
    QTemporaryDir dir;
    QVERIFY(dir.isValid());
    const QString path = dir.path() + "/lightdeck-smarthome.json";
    qputenv("LDC_SMARTHOME_FILE", path.toUtf8());
    {
        SmartHomeStore s;
        QVERIFY(s.setSection("hue", QJsonObject{ { "user", "geheim" } }));
    }
    {
        SmartHomePlugin p;
        p.init();
        QCOMPARE(p.ldcCommand("status", QVariantMap()).value("status").toMap().value("enabled").toBool(), true);   // Standard: an
        const QVariantMap r = p.ldcCommand("enable", QVariantMap{ { "on", false } });
        QCOMPARE(r.value("status").toMap().value("enabled").toBool(), false);
        QCOMPARE(p.ldcCommand("blink", QVariantMap()).value("result").toMap().value("error").toString(), QString("disabled"));
    }
    {
        SmartHomePlugin again;   // „Neustart“
        again.init();
        QCOMPARE(again.ldcCommand("status", QVariantMap()).value("status").toMap().value("enabled").toBool(), false);
        again.ldcCommand("enable", QVariantMap{ { "on", true } });
    }
    SmartHomeStore s;
    QCOMPARE(s.section("general").value("enabled").toBool(false), true);
    QCOMPARE(s.section("hue").value("user").toString(), QString("geheim"));
    qunsetenv("LDC_SMARTHOME_FILE");
}

QTEST_MAIN(SmartHome_Test)
