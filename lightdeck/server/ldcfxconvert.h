/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcfxconvert.h – Szenenwerte einer Lampe für eine Lampe anderen Typs umrechnen (Vorlagen, Teil-Import)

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

#ifndef LDCFXCONVERT_H
#define LDCFXCONVERT_H

#include <QList>
#include <QStringList>
#include <QJsonObject>
#include <memory>

#include "scenevalue.h"

class Fixture;

/**
 * Werte nach der Bedeutung der Kanäle übertragen statt nach Kanalnummer: Rot → Rot, Dimmer → Dimmer, Pan → Pan, je Kopf
 * (eine einköpfige Lampe auf eine mehrköpfige: alle Köpfe gleich). Fehlt der neuen Lampe die Farbart der alten, wird die
 * Farbe umgerechnet (RGB ↔ CMY, Weiß, Bernstein, Farbrad über die Farben der Gerätedatei). Hat nur die alte Lampe einen
 * Dimmer, wird er in die Farben eingerechnet; hat nur die neue einen, wird er bei Licht geöffnet.
 */
namespace LdcFxConvert
{
/** Fähigkeiten: dimmer, rgb, cmy, white, amber, uv, wheel, ct, pan, tilt, shutter, beam, gobo */
QStringList caps(const Fixture *fx);

/** Werte von from (fxi = from->id(), andere werden ignoriert) für to; Ergebnis mit fxi = to->id() */
QList<SceneValue> convert(const QList<SceneValue> &values, const Fixture *from, const Fixture *to);

/** dieselbe Umrechnung, einmal je Lampenpaar vorbereitet (viele Szenen und Schritte) */
class Plan
{
public:
    Plan() = default;
    Plan(const Fixture *from, const Fixture *to);
    QList<SceneValue> convert(const QList<SceneValue> &values) const;
private:
    struct Data;
    std::shared_ptr<const Data> m;
};

/** Für die Vorschau: { score, same, compatible, missing: [Fähigkeiten, die to fehlen], colour: "direct"|"converted"|"" } */
QJsonObject compare(const Fixture *from, const Fixture *to);
/** wie oben mit schon ermittelten Fähigkeiten (Vorschau: je Lampe nur einmal) */
QJsonObject compare(const Fixture *from, const Fixture *to, const QStringList &capsFrom, const QStringList &capsTo);
}

#endif
