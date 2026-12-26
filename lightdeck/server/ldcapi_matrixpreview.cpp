/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_matrixpreview.cpp – Vorschau-Bilder eines RGB-Musters (matrix.preview) für die Liste unter Einrichten › RGB-Muster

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

// Die Bilder rechnet dasselbe Muster wie beim Abspielen (RGBAlgorithm::rgbMap von QLC+, also auch die RGB-Skripte aus
// resources/rgbscripts und gemalte Muster) – aber auf einer KOPIE des Musters (clone): Skripte mit eigenem Zustand
// (Zufall, Plasma …) werden so beim Abspielen nicht gestört. Im Browser läuft kein Skript.
// Antwort: { width, height, steps, frames: ["rrggbbrrggbb…", …] (Reihe für Reihe, je Zelle 6 Hex-Zeichen), mask: "1010…"
// (1 = Zelle hat eine Lampe), groupName, lamps } – „Musik“ (Audio) liefert keine Bilder (hängt am Mikrofon).

#include <QJsonArray>
#include <QJsonObject>
#include "ldcapi.h"
#include "doc.h"
#include "fixturegroup.h"
#include "rgbmatrix.h"
#include "rgbalgorithm.h"
#include "rgbscriptv4.h"
#include "rgbscriptproperty.h"

namespace
{
const int kMaxCells = 1024;   // größere Raster: keine Bilder (die Liste zeigt dann ein Symbol)
const int kMaxFrames = 8;
}

QJsonValue LdcApi::matrixPreview(RGBMatrix *m, const QJsonObject &params)
{
    QJsonObject out = matrixJson(m);
    FixtureGroup *grp = m_doc->fixtureGroup(m->fixtureGroup());
    if (grp == nullptr)
        return out;
    out.insert("groupName", grp->name());
    out.insert("lamps", int(grp->fixtureList().size()));
    const QSize size = grp->size();
    out.insert("width", size.width());
    out.insert("height", size.height());
    if (size.width() <= 0 || size.height() <= 0 || size.width() * size.height() > kMaxCells)
        return out;

    RGBAlgorithm *algo = nullptr;
    {
        QMutexLocker locker(&m->algorithmMutex());
        if (m->algorithm() == nullptr || m->algorithm()->type() == RGBAlgorithm::Audio)
            return out;
        algo = m->algorithm()->clone();
    }
    if (algo == nullptr)
        return out;

    // Farben und Einstellungen des Musters auf die Kopie
    QVector<QColor> colors;
    QVector<uint> raw;
    for (int i = 0; i < RGBAlgorithmColorDisplayCount; i++)
        colors.append(m->getColor(i));
    for (int i = 0; i < algo->acceptColors(); i++)
        raw.append(colors.value(i).isValid() ? colors.value(i).rgb() : 0);
    algo->setColors(colors);
    if (algo->apiVersion() >= 3)
        algo->rgbMapSetColors(raw);
    if (RGBScript *script = dynamic_cast<RGBScript *>(algo))
    {
        for (const RGBScriptProperty &p : script->properties())
        {
            const QString v = m->property(p.m_name);
            if (!v.isEmpty())
                script->setProperty(p.m_name, v);
        }
    }

    const int steps = qMax(0, algo->rgbMapStepCount(size));
    out.insert("steps", steps);
    const int n = qMin(steps, qBound(1, params.value("frames").toInt(6), kMaxFrames));
    RGBMatrixStep handler;
    const QColor c0 = colors.value(0).isValid() ? colors.value(0) : QColor(Qt::red);
    handler.calculateColorDelta(c0, colors.value(1), algo);
    QJsonArray frames;
    for (int i = 0; i < n; i++)
    {
        const int step = n > 1 ? int(qint64(i) * steps / n) : 0;
        handler.updateStepColor(step, c0, steps);
        RGBMap map;
        algo->rgbMap(size, handler.stepColor().rgb(), step, map);
        QString cells;
        cells.reserve(size.width() * size.height() * 6);
        for (int y = 0; y < size.height(); y++)
            for (int x = 0; x < size.width(); x++)
            {
                const uint c = (y < map.size() && x < map.at(y).size()) ? map.at(y).at(x) : 0;
                cells += QString::asprintf("%06x", c & 0xffffff);
            }
        frames.append(cells);
    }
    algo->postRun();
    delete algo;
    out.insert("frames", frames);

    QString mask(size.width() * size.height(), QLatin1Char('0'));
    const QMap<QLCPoint, GroupHead> heads = grp->headsMap();
    for (auto it = heads.begin(); it != heads.end(); ++it)
    {
        const int x = it.key().x(), y = it.key().y();
        if (x >= 0 && y >= 0 && x < size.width() && y < size.height())
            mask[y * size.width() + x] = QLatin1Char('1');
    }
    out.insert("mask", mask);
    return out;
}
