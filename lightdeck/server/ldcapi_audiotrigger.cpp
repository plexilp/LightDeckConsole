/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_audiotrigger.cpp – Licht nach Musik: Lautstärke und Frequenzbänder vom Toneingang starten Funktionen oder regeln ihre Helligkeit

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

#include <QJsonArray>
#include <QJsonObject>
#include <QSharedPointer>

#include <QDateTime>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "function.h"
#include "audiocapture.h"

/*
 * Wie die „Audio-Trigger“ der Virtuellen Konsole von QLC+, aber im Projekt (Abschnitt <LightDeck>, Schlüssel "audioTriggers"),
 * damit es ohne offenen Browser läuft:
 *   { "enabled": true, "bands": 4,
 *     "bars": [{ "bar": 0 (= Lautstärke) | 1…bands, "function": <QLC-ID>, "action": "trigger"|"fader", "min": 0–255, "max": 0–255 }] }
 * trigger: Funktion an, sobald der Pegel "max" erreicht, aus unter "min" (wie QLC+). fader: Helligkeit = Pegel.
 * Pegel gehen als Ereignis audio.levels (Thema "audio", höchstens 10 je Sekunde) an die Oberfläche.
 */
static int clampBands(int n) { return qBound(1, n, 16); }

void LdcApi::applyAudioTriggers()
{
    const QJsonObject cfg = LdcProjectData::forDoc(m_doc)->value("audioTriggers").toObject();
    // Aufnahme auch für die Pegel-Vorschau beim Einrichten (audio.input.preview, ldcapi_media.cpp)
    const bool preview = m_audioPreviewUntil > QDateTime::currentMSecsSinceEpoch();
    const bool want = (cfg.value("enabled").toBool(false) && !cfg.value("bars").toArray().isEmpty()) || preview;
    const int bands = clampBands(cfg.value("bands").toInt(4));
    // Aufnahme neu angelegt (anderes Eingangsgerät)? Dann neu verbinden
    if (m_audioCapture && m_audioCapture != m_doc->audioInputCapture().data())
        m_audioCapture = nullptr;
    if (m_audioCapture && (!want || bands != m_audioBands))
    {
        m_audioCapture->unregisterBandsNumber(m_audioBands);
        disconnect(m_audioCapture, SIGNAL(dataProcessed(double*,int,double,quint32)), this, SLOT(slotAudioData(double*,int,double,quint32)));
        m_audioCapture = nullptr;
    }
    if (want && !m_audioCapture)
    {
        QSharedPointer<AudioCapture> cap = m_doc->audioInputCapture();
        if (cap.isNull())
            return;
        m_audioCapture = cap.data();
        m_audioBands.store(bands);
        // kommt aus dem Aufnahme-Thread: dort nur kopieren (siehe slotAudioData)
        connect(m_audioCapture, SIGNAL(dataProcessed(double*,int,double,quint32)), this, SLOT(slotAudioData(double*,int,double,quint32)),
                Qt::DirectConnection);
        m_audioCapture->registerBandsNumber(m_audioBands);
    }
    if (!want)
        m_audioLevels.clear();
}

void LdcApi::slotAudioData(double *spectrum, int size, double maxMagnitude, quint32 power)
{
    // Aufnahme-Thread: Werte auf 0–255 umrechnen und in den Hauptthread geben. QLC+ sendet je angemeldeter
    // Bänderzahl (auch für andere Nutzer der Aufnahme) – nur die eigene übernehmen.
    if (size != m_audioBands.load())
        return;
    QVector<int> lv;
    lv.reserve(size + 1);
    lv.append(qBound(0, int(double(power) * 255.0 / 32767.0 + 0.5), 255));
    for (int i = 0; i < size; i++)
        lv.append(maxMagnitude > 0.0 ? qBound(0, int(spectrum[i] / maxMagnitude * 255.0 + 0.5), 255) : 0);
    QMetaObject::invokeMethod(this, [this, lv]() { handleAudioLevels(lv, true); }, Qt::QueuedConnection);
}

void LdcApi::handleAudioLevels(const QVector<int> &raw, bool smooth)
{
    // Bänder sanft glätten (wie QLC+), Lautstärke direkt
    QVector<int> lv = raw;
    if (smooth && m_audioLevels.size() == lv.size())
        for (int i = 1; i < lv.size(); i++)
            lv[i] = qRound(0.25 * lv[i] + 0.75 * m_audioLevels[i]);
    m_audioLevels = lv;

    const QJsonObject cfg = LdcProjectData::forDoc(m_doc)->value("audioTriggers").toObject();
    // Auslöser nur, wenn „Licht nach Musik“ an ist (die Aufnahme kann auch nur für die Pegel-Vorschau laufen)
    const QJsonArray bars = cfg.value("enabled").toBool(false) ? cfg.value("bars").toArray() : QJsonArray();
    for (const QJsonValue &bv : bars)
    {
        const QJsonObject b = bv.toObject();
        const int bar = b.value("bar").toInt(-1);
        if (bar < 0 || bar >= lv.size())
            continue;
        Function *f = m_doc->function(quint32(b.value("function").toInteger(-1)));
        if (f == nullptr)
            continue;
        const int v = lv[bar];
        if (b.value("action").toString() == "fader")
        {
            setFunctionIntensity(f, v / 255.0);
            if (v > 0 && !f->isRunning())
                f->start(m_doc->masterTimer(), FunctionParent::master());
            continue;
        }
        const int hi = qBound(1, b.value("max").toInt(180), 255), lo = qBound(0, b.value("min").toInt(120), hi);
        if (v >= hi && !f->isRunning())
            f->start(m_doc->masterTimer(), FunctionParent::master());
        else if (v < lo && f->isRunning())
            f->stop(FunctionParent::master());
    }
    if (m_audioLevelsSent.elapsed() > 100 || !m_audioLevelsSent.isValid())
    {
        m_audioLevelsSent.start();
        QJsonArray a;
        for (int v : lv)
            a.append(v);
        broadcast("audio", "audio.levels", QJsonObject{ { "levels", a } });
    }
}
