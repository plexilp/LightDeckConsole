/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthomeplugin.h – Ausgangs-Plugin „Smart Home“: Universe-Werte → Smart-Home-Lampen (Philips Hue Entertainment)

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

#ifndef SMARTHOMEPLUGIN_H
#define SMARTHOMEPLUGIN_H

#include <QElapsedTimer>
#include <QVariantMap>
#include <QByteArray>
#include <QVector>
#include <QMutex>
#include <QTimer>
#include <QHash>
#include <QSet>

#include "qlcioplugin.h"
#include "qlcmacros.h"
#include "smarthomecolor.h"

class SmartHomeBackend;
class SmartHomeStore;

/**
 * Je Smart-Home-System eine Ausgangs-Leitung (heute: „Philips Hue“). Das Plugin
 * - nimmt die Werte des Universe (writeUniverse, MasterTimer-Thread) und rechnet im eigenen Takt (50 Hz, Hauptthread)
 *   je zugeordneter Lampe die Farbe aus (SmartHomeColor),
 * - übernimmt die Lampen nur, solange etwas an ist: erst wenn alle zugeordneten Lampen aus sind, gibt es sie nach der
 *   Nachlaufzeit (10 s, LDC_SMARTHOME_GRACE_MS) wieder frei – dann gehören sie wieder der Hue-App und den Automationen,
 * - „Freigeben“ von Hand (Knopf ⏹ in der Weboberfläche): sofort frei; erst wenn danach alles aus war und wieder etwas
 *   angeht (oder bei „wieder übernehmen“), übernimmt es die Lampen erneut.
 *
 * Steuerung durch den LightDeck-Server über ldcCommand() (QMetaObject::invokeMethod, auch unter Windows über DLL-Grenzen).
 */
class QLC_DECLSPEC SmartHomePlugin final : public QLCIOPlugin
{
    Q_OBJECT
    Q_INTERFACES(QLCIOPlugin)
    Q_PLUGIN_METADATA(IID QLCIOPlugin_iid)

public:
    virtual ~SmartHomePlugin();

    void init() override;
    QString name() const override;
    int capabilities() const override;
    QString pluginInfo() const override;

    bool openOutput(quint32 output, quint32 universe) override;
    void closeOutput(quint32 output, quint32 universe) override;
    QStringList outputs() override;
    QString outputInfo(quint32 output) override;
    void writeUniverse(quint32 universe, quint32 output, const QByteArray &data, bool dataChanged) override;

    /**
     * Schnittstelle für den LightDeck-Server (lightdeck/server/ldcapi_smarthome.cpp):
     * - "status": Zustand aller Systeme (ohne Schlüssel)
     * - "patch" { slots: [{ backend, universe, address, dimmer, red, green, blue, ct, lamp }] }: Lampen im Universe
     * - "release" { backend? }: Lampen sofort freigeben (Knopf ⏹), "resume": wieder übernehmen dürfen
     * - "blink" { backend? }: alle Lampen des Bereichs kurz blinken lassen
     * - "backend" { backend, cmd, … }: Einrichten des Systems (discover, pair, forget, areas, area)
     * Antwort: { status, result? }
     */
    Q_INVOKABLE QVariantMap ldcCommand(const QString &method, const QVariantMap &params);

signals:
    /** Zustand geändert (Server meldet es als Ereignis „smarthome.state“) */
    void ldcChanged();

private slots:
    void slotTick();
    void slotBackendChanged();

private:
    struct Line
    {
        SmartHomeBackend *backend = nullptr;
        QSet<quint32> universes;       ///< offene Universes dieser Leitung
        QVector<SmartHomeSlot> patch;  ///< zugeordnete Lampen
        bool wanted = false;           ///< Lampen übernommen
        bool hold = false;             ///< von Hand freigegeben – bis alles aus ist
        bool active = false;           ///< gerade etwas an
        qint64 lastActive = -1;        ///< Zeitpunkt (m_clock), zu dem zuletzt etwas an war
        qint64 blinkUntil = -1;
        qint64 blinkStart = -1;
    };
    QVariantMap statusMap() const;
    int lineIndex(const QString &backendId) const;
    void updateTimer();

private:
    SmartHomeStore *m_store = nullptr;
    QVector<Line> m_lines;
    QTimer m_tick;
    QElapsedTimer m_clock;
    int m_graceMs = 10000;
    bool m_enabled = true;   ///< „Smart Home aktiv“ (Gerät, Abschnitt "general" der Einstellungsdatei): aus = nie streamen

    QMutex m_dataMutex;                ///< writeUniverse kommt aus dem MasterTimer-Thread
    QHash<quint32, QByteArray> m_data;
};

#endif // SMARTHOMEPLUGIN_H
