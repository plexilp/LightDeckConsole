/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_uidefaults.cpp – Vorgabe für das Aussehen aller Geräte (ui.defaults.get/set)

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

// Einstellungen › Dieses Gerät › Aussehen (web/js/layout.js): Master-Leiste links/rechts, Bühne oben/links/rechts/aus.
// Jedes Gerät merkt seine Wahl selbst (localStorage). Ein Admin kann eine Vorgabe für alle Geräte speichern; sie gilt für
// Geräte ohne eigene Wahl. Gespeichert im Gerät (QSettings), nicht im Projekt – das Aussehen hängt nicht am geöffneten Projekt.
// Nur bekannte Schlüssel mit bekannten Werten werden angenommen.

#include <QJsonDocument>
#include <QSettings>

#include "ldcapi.h"

namespace
{
const char *kUiDefaults = "LightDeckConsole/uiDefaults";

/** erlaubte Werte je Schlüssel */
QStringList allowed(const QString &key)
{
    if (key == "master")
        return { "left", "right" };
    if (key == "stage")
        return { "top", "left", "right", "off" };
    return {};
}

QJsonObject readDefaults()
{
    const QJsonObject o = QJsonDocument::fromJson(QSettings().value(kUiDefaults).toByteArray()).object();
    QJsonObject clean;   // nur Gültiges weitergeben (auch wenn die Datei von Hand geändert wurde)
    for (auto it = o.begin(); it != o.end(); ++it)
        if (it.value().isString() && allowed(it.key()).contains(it.value().toString()))
            clean.insert(it.key(), it.value());
    return clean;
}
}

QJsonValue LdcApi::dispatchUiDefaults(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    if (method == "ui.defaults.get")
        return QJsonObject{ { "defaults", readDefaults() } };
    if (method == "ui.defaults.set")
    {
        // { defaults: { master?, stage? } } – fehlende Schlüssel = keine Vorgabe; { defaults: null } löscht die Vorgabe
        const QJsonValue v = params.value("defaults");
        if (!params.contains("defaults") || !(v.isObject() || v.isNull()))
        {
            errCode = "invalid"; errMsg = "\"defaults\" als Objekt (master, stage) oder null angeben";
            return QJsonValue();
        }
        const QJsonObject in = v.toObject();
        for (auto it = in.begin(); it != in.end(); ++it)
        {
            const QStringList ok = allowed(it.key());
            if (ok.isEmpty())
            {
                errCode = "invalid"; errMsg = QString("unbekannte Einstellung \"%1\"").arg(it.key().left(40));
                return QJsonValue();
            }
            if (!it.value().isString() || !ok.contains(it.value().toString()))
            {
                errCode = "invalid"; errMsg = QString("\"%1\": %2").arg(it.key(), ok.join(", "));
                return QJsonValue();
            }
        }
        if (in.isEmpty())
            QSettings().remove(kUiDefaults);
        else
            QSettings().setValue(kUiDefaults, QJsonDocument(in).toJson(QJsonDocument::Compact));
        const QJsonObject res{ { "defaults", readDefaults() } };
        broadcast("project", "ui.defaults", res);   // offene Geräte ohne eigene Wahl übernehmen sie sofort
        return res;
    }
    errCode = "notfound"; errMsg = "Methode unbekannt";
    return QJsonValue();
}
