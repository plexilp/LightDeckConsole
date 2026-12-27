/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcsmarthometypes.h – eingebaute Gerätetypen für Smart-Home-Lampen (Philips Hue: Gradient-Leiste, E27-Birnen; allgemeine
  Birne, Leiste, Lampe) und die Wahl des Gerätetyps aus der Typ-Erkennung des Plugins „Smart Home“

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

#ifndef LDCSMARTHOMETYPES_H
#define LDCSMARTHOMETYPES_H

#include <QVariantMap>
#include <QString>

class QLCFixtureDefCache;
class QLCFixtureDef;

/**
 * Die Gerätedateien (Ordner lightdeck/geraete, .qxf) liegen im Programm (beim Bauen eingebettet) und werden beim Start als
 * eingebaute Gerätetypen in die Bibliothek gelegt (nicht „eigen“, nicht änderbar; „Als eigenes Gerät kopieren“ geht).
 * Eine gleichnamige Datei in der Benutzerbibliothek hat Vorrang (z. B. die bisher dort angelegte „Smart-Home-Lampe“).
 * Für QLC+ selbst sind es gewöhnliche .qxf-Dateien (Export legt sie bei, siehe LdcApi::insertFixtureDefs).
 */
namespace LdcSmartHomeTypes
{
    /** eingebaute Gerätetypen in die Bibliothek (nach der Benutzer- und Systembibliothek aufrufen) */
    void loadBuiltins(QLCFixtureDefCache *cache);

    /** Text der eingebauten Gerätedatei (leer = keine); file: Dateiname, z. B. „Philips-Hue-Gradient-Lightstrip.qxf“ */
    QString builtinXml(const QString &manufacturer, const QString &model, QString *file = nullptr);

    /**
     * Gerätetyp für Smart-Home-Lampen? Eingebaut, „LightDeck Smart-Home-…“ oder ein eigener mit
     * <Technical DmxConnector="Smart Home"> (z. B. Kopie eines Hue-Typs). Standard-Geräte der QLC+-Bibliothek nie (nicht laden).
     */
    bool isSmartHome(const QLCFixtureDef *def);

    /** eingebauter Gerätetyp (keine Datei in einer Bibliothek)? */
    bool isBuiltin(const QLCFixtureDef *def);

    /**
     * Gerätetyp für eine erkannte Lampe (Kanal aus dem Plugin: kind, shape, family, segments).
     * fallbackMode: Modus der allgemeinen „Smart-Home-Lampe“ für unbekannte Lampen.
     * @return { manufacturer, model, mode, heads (Abschnitte, 0 = ein Gerät ohne Köpfe), shape }
     */
    QVariantMap choose(const QVariantMap &channel, const QString &fallbackMode);
}

#endif
