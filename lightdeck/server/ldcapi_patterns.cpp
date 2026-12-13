/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_patterns.cpp – eigene, gemalte RGB-Muster (matrix.custom.list/store/delete)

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

// Ein gemaltes Muster ist eine Folge von Bildern auf einem Raster (Spalten × Reihen). Der Server macht daraus ein
// RGB-Skript für QLC+ (Benutzerordner der RGB-Skripte, Datei „ldc-gemalt-….js“) – QLC+ spielt es wie jedes andere Muster
// ab, auch ohne LightDeck. Kein JavaScript aus dem Browser: das Skript wird hier aus den Zahlen erzeugt.
// Zellen: Farbe 0xRRGGBB, -1 = „Farbe des Musters“ (im Muster-Editor wählbar), 0 = aus.

#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include "ldcapi.h"
#include "doc.h"
#include "function.h"
#include "rgbmatrix.h"
#include "rgbalgorithm.h"
#include "rgbscriptscache.h"

namespace
{
const QString kPrefix = QStringLiteral("ldc-gemalt-");
const QString kDataTag = QStringLiteral("// LDC-DATA: ");

QString slugOf(const QString &name)
{
    QString s = name.normalized(QString::NormalizationForm_KD);
    s.remove(QRegularExpression("[\\x{0300}-\\x{036f}]"));
    s.replace(QStringLiteral("ß"), QStringLiteral("ss"));
    s = s.toLower().replace(QRegularExpression("[^a-z0-9]+"), "-");
    s.remove(QRegularExpression("^-+|-+$"));
    return s.left(50).isEmpty() ? QStringLiteral("muster") : s.left(50);
}

/** Daten eines gemalten Musters aus seiner Datei (Kommentarzeile ganz oben) */
QJsonObject readData(const QString &path)
{
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text))
        return QJsonObject();
    const QString first = QString::fromUtf8(f.readLine()).trimmed();
    if (!first.startsWith(kDataTag))
        return QJsonObject();
    return QJsonDocument::fromJson(first.mid(kDataTag.size()).toUtf8()).object();
}
}

QJsonValue LdcApi::dispatchPatterns(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    QDir dir = RGBScriptsCache::userScriptsDirectory();
    RGBScriptsCache *cache = m_doc->rgbScriptsCache();

    if (method == "matrix.custom.list")
    {
        QJsonArray out;
        for (const QString &file : dir.entryList(QStringList() << kPrefix + "*.js", QDir::Files, QDir::Name))
        {
            const QJsonObject d = readData(dir.absoluteFilePath(file));
            if (!d.isEmpty())
                out.append(d);
        }
        return out;
    }

    // Name: Anführungszeichen, „=“ und „;“ würden das Einlesen durch QLC+ stören
    QString name = params.value("name").toString().simplified();
    name.remove(QRegularExpression("[\"=;\\\\<>]"));
    name = name.left(40).trimmed();
    if (name.isEmpty())
        return fail("invalid", "\"name\" fehlt");
    const QString path = dir.absoluteFilePath(kPrefix + slugOf(name) + ".js");

    auto reloadMatrices = [&](const QString &algoName) {
        for (Function *f : m_doc->functionsByType(Function::RGBMatrixType))
        {
            RGBMatrix *m = qobject_cast<RGBMatrix *>(f);
            if (m && m->algorithm() && m->algorithm()->name() == algoName)
                m->setAlgorithm(RGBAlgorithm::algorithm(m_doc, algoName));   // neu einlesen (geänderte Bilder)
        }
    };

    if (method == "matrix.custom.delete")
    {
        if (!QFile::exists(path) || readData(path).isEmpty())
            return fail("notfound", "Gemaltes Muster nicht gefunden");
        for (Function *f : m_doc->functionsByType(Function::RGBMatrixType))
        {
            RGBMatrix *m = qobject_cast<RGBMatrix *>(f);
            if (m && m->algorithm() && m->algorithm()->name() == name)
                return fail("invalid", QString("Das Muster wird noch von „%1“ benutzt").arg(m->name()));
        }
        if (!QFile::remove(path))
            return fail("failed", "Datei konnte nicht gelöscht werden");
        cache->remove(name);
        m_algorithms = QJsonArray();
        return QJsonObject{ { "deleted", true } };
    }

    if (method != "matrix.custom.store")
        return fail("notfound", "Methode unbekannt");

    const int cols = params.value("cols").toInt(0), rows = params.value("rows").toInt(0);
    const int fade = qBound(0, params.value("fade").toInt(0), 8);
    const QJsonArray frames = params.value("frames").toArray();
    if (cols < 1 || cols > 64 || rows < 1 || rows > 32)
        return fail("invalid", "\"cols\" 1–64, \"rows\" 1–32");
    if (frames.isEmpty() || frames.size() > 200)
        return fail("invalid", "\"frames\": 1–200 Bilder");
    QStringList jsFrames;
    QJsonArray clean;
    for (const QJsonValue &fv : frames)
    {
        const QJsonArray cells = fv.toArray();
        if (cells.size() != cols * rows)
            return fail("invalid", "Jedes Bild braucht Spalten × Reihen Zellen");
        QStringList nums;
        QJsonArray c2;
        for (const QJsonValue &cv : cells)
        {
            const qint64 v = cv.toInteger(0);
            const qint64 n = v < 0 ? -1 : qMin<qint64>(v, 0xffffff);
            nums.append(QString::number(n));
            c2.append(n);
        }
        jsFrames.append("[" + nums.join(",") + "]");
        clean.append(c2);
    }
    // ein anderes (nicht gemaltes) Muster gleichen Namens nicht überdecken
    if (cache->names().contains(name) && !QFile::exists(path))
        return fail("invalid", "Es gibt schon ein Muster mit diesem Namen");

    const QJsonObject data{ { "name", name }, { "cols", cols }, { "rows", rows }, { "fade", fade }, { "frames", clean } };
    QString js;
    js += kDataTag + QString::fromUtf8(QJsonDocument(data).toJson(QJsonDocument::Compact)) + "\n";
    js += "/* Gemaltes RGB-Muster aus LightDeck Console (wird dort erzeugt – Änderungen bitte dort). Apache-2.0 */\n";
    js += "var testAlgo;\n(function() {\n  var algo = new Object;\n";
    js += "  algo.apiVersion = 2;\n";
    js += "  algo.name = \"" + name + "\";\n";
    js += "  algo.author = \"LightDeck Console (gemalt)\";\n";
    js += "  algo.acceptColors = 1;\n  algo.properties = new Array();\n";
    js += QString("  var C = %1, R = %2, S = %3;\n").arg(cols).arg(rows).arg(fade + 1);
    js += "  var F = [" + jsFrames.join(",\n    ") + "];\n";
    js += R"JS(  function cell(fr, x, y, w, h, rgb) {
    var c = F[fr][Math.min(R - 1, Math.floor(y * R / h)) * C + Math.min(C - 1, Math.floor(x * C / w))];
    return c < 0 ? (rgb || 0xffffff) : c;
  }
  function mix(a, b, k) {
    var r = ((a >> 16) & 255) * (1 - k) + ((b >> 16) & 255) * k, g = ((a >> 8) & 255) * (1 - k) + ((b >> 8) & 255) * k, bl = (a & 255) * (1 - k) + (b & 255) * k;
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
  }
  algo.rgbMapStepCount = function(width, height) { return F.length * S; };
  algo.rgbMap = function(width, height, rgb, step) {
    var f = Math.floor(step / S) % F.length, k = (step % S) / S, g = (f + 1) % F.length, map = new Array(height);
    for (var y = 0; y < height; y++) {
      map[y] = new Array(width);
      for (var x = 0; x < width; x++) {
        var a = cell(f, x, y, width, height, rgb);
        map[y][x] = k > 0 ? mix(a, cell(g, x, y, width, height, rgb), k) : a;
      }
    }
    return map;
  };
  testAlgo = algo;
  return algo;
})();
)JS";
    if (!dir.exists())
        dir.mkpath(".");
    QFile out(path);
    if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate | QIODevice::Text))
        return fail("failed", "Muster konnte nicht gespeichert werden");
    out.write(js.toUtf8());
    out.close();
    cache->load(dir);
    m_algorithms = QJsonArray();   // Liste der Muster neu ermitteln
    reloadMatrices(name);
    return QJsonObject{ { "stored", true }, { "name", name } };
}
