/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcmergeextra.h – Teil-Import: LightDeck-Daten (Lieder, Layouts, Pläne, Raum, Licht nach Musik) aus einer Projektdatei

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

#ifndef LDCMERGEEXTRA_H
#define LDCMERGEEXTRA_H

#include <functional>
#include <QJsonObject>
#include <QJsonArray>
#include <QStringList>
#include <QHash>
#include <QSet>

class LdcProjectData;

/**
 * Teil-Import (project.merge, ldcapi_merge.cpp): Einträge aus dem Abschnitt <LightDeck> der Datei, die auf Funktionen, Lampen,
 * Gruppen und Kanalgruppen der Datei zeigen. Die Datei ist feindliche Eingabe: Größe und Anzahl sind begrenzt, jeder Verweis wird
 * geprüft und über die Zuordnungen des Imports umgeschrieben (was nicht übernommen wurde, fällt weg).
 *
 * Arten (Schlüssel in "extra" von Vorschau, Auswahl und Ergebnis):
 *   songs  – Lieder (project.extra "songs"), ID = Lied-ID
 *   layouts – Layouts der Bedienoberfläche ("layouts"), ID = Layout-ID
 *   plans  – gespeicherte Abläufe ("servicePlans"), ID = Plan-ID; bringt die Lieder mit, deren Lied-Ablauf im Plan vorkommt
 *   room   – Raum-Objekte ("simulator" › venue.objects), ID = Objekt-ID; 3D-Modelle kommen mit
 *   audioTriggers – Regeln von „Licht nach Musik“ ("audioTriggers" › bars), ID = "b<Index>"
 * Automatisch (ohne Auswahl): Raum-Positionen neu angelegter Lampen, Marker/Raster/Spuren neuer Shows, Notizen neuer Funktionen,
 * feste Werte neuer Kanalgruppen.
 */
namespace LdcMergeExtra
{
constexpr int kMaxSectionBytes = 8 * 1024 * 1024;   ///< Abschnitt <LightDeck> der Datei höchstens
constexpr int kMaxValueBytes = 2 * 1024 * 1024;     ///< wie LDC_MAX_EXTRA_BYTES (ldcapi.cpp) je Schlüssel

/** Abschnitt <LightDeck> der Datei (leeres Objekt, wenn keiner); error gesetzt, wenn zu groß oder kein JSON-Objekt */
QJsonObject readSection(const QByteArray &xml, QString *error);

/** Verweise auf die QLC+-Seite (IDs der Datei) */
struct Refs
{
    QList<quint32> functions, fixtures, groups, chgroups;
    QStringList songs;   ///< von Plänen mitgebrachte Lieder
};

/** Hülle aller Funktionen, die die angegebenen brauchen (Unterfunktionen der Datei) */
using Closure = std::function<QList<quint32>(const QList<quint32> &)>;

/** Gewählte Einträge (nur IDs, die es in der Datei gibt) */
struct Selection
{
    QStringList songs, layouts, plans, room, audioTriggers;
    bool isEmpty() const { return songs.isEmpty() && layouts.isEmpty() && plans.isEmpty() && room.isEmpty() && audioTriggers.isEmpty(); }
};

/** Vorschau: je Art die Einträge der Datei mit ihren Verweisen und gleichnamigen Einträgen im Projekt ("clash") */
QJsonObject preview(const QJsonObject &src, const QJsonObject &target, const Closure &closure);

/** Auswahl aus den Parametern ("extra": { songs: [...], ... }) lesen; unknown zählt Einträge, die es nicht gibt */
Selection selection(const QJsonObject &src, const QJsonObject &param, int &unknown);

/**
 * Was die Auswahl braucht. Einträge mit Namensentscheidung "existing" (vorhandenes benutzen) bringen nichts mit.
 * Lieder aus Plänen werden in sel.songs ergänzt.
 */
Refs refs(const QJsonObject &src, const QJsonObject &target, Selection &sel, const QJsonObject &names, const Closure &closure);

/** Zuordnungen Datei → Projekt aus dem Import der QLC+-Seite */
struct Maps
{
    QHash<quint32, quint32> fn, fx, group, chgroup;
    QSet<quint32> newFn, newFx, newChgroup;   ///< neu angelegt (nicht weiterbenutzt/zugeordnet)
};

/**
 * Gewählte Einträge mit umgeschriebenen Verweisen ins Projekt schreiben, dazu die automatischen Zusätze.
 * before: bisheriger Wert je geändertem Schlüssel (zum Zurücknehmen). Ergebnis je Art: [{ from, to, name, mode }].
 */
QJsonObject apply(LdcProjectData *pd, const QJsonObject &src, const Selection &sel, const QJsonObject &names,
                  const Maps &maps, QJsonArray &notes, QJsonObject &before);
}

#endif // LDCMERGEEXTRA_H
