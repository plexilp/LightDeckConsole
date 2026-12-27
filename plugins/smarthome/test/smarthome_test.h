/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  smarthome_test.h – Unit-Tests für den Ausgang „Smart Home“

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

#ifndef SMARTHOME_TEST_H
#define SMARTHOME_TEST_H

#include <QObject>

class SmartHome_Test final : public QObject
{
    Q_OBJECT

private slots:
    void rgbToXy();
    void kelvinToXy();
    void slotColorModes();
    void gradientHead();
    void classifyLights();
    void buildAreasGradient();
    void to16();
    void hueFrame();
    void localAddress();
    void mdnsQuery();
    void mdnsParse();
    void storePermissions();
    void enabledPersists();
};

#endif
