/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_companion.cpp – Begleitdatei <Projekt>.lightdeck.json: LightDeck-Daten überstehen das Speichern im originalen QLC+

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

#include <QDir>
#include <QFile>
#include <QUuid>
#include <QTimer>
#include <QFileInfo>
#include <QSaveFile>
#include <QDateTime>
#include <QJsonArray>
#include <QJsonObject>
#include <QJsonDocument>
#include <QRegularExpression>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "show.h"
#include "track.h"
#include "showfunction.h"
#include "fixture.h"
#include "qlcfixturedef.h"
#include "universe.h"
#include "outputpatch.h"
#include "inputoutputmap.h"

/*
 * Konzept: lightdeck/docs/KONZEPT-QLC-KOMPATIBILITAET.md (Stufe K1, Entscheidungen Abschnitt 6).
 * Das originale QLC+ speichert den Abschnitt <LightDeck>, die Ein-/Ausblendzeiten je Show-Eintrag und den Ausgang „Smart Home“
 * nicht mit. Deshalb schreibt LightDeck bei jedem Speichern daneben <Projekt>.lightdeck.json:
 *   { "format": "lightdeck-companion", "version": 1, "saved": "<ISO>", "projectId": "<uuid>",
 *     "fixtures": [[id, universe, address, manufacturer, model]], "functions": [[id, type]],
 *     "showFades": [{ show, function, start, fadeIn?, fadeOut? }], "smarthomeOutputs": [universe …], "data": { <LightDeck> } }
 * Beim Öffnen: fehlen die <LightDeck>-Daten oder sind sie älter als die Begleitdatei, bietet project.state „companion“ an,
 * project.companion.restore übernimmt sie – nur auf ausdrücklichen Aufruf. Die Datei ist fremde Eingabe: Größe, Format, Schlüssel und
 * Werte werden geprüft, sie muss zum Projekt passen (Kennung bzw. Lampen/Funktionen), Schlüssel mit Geheimnis-Namen werden nie
 * geschrieben oder übernommen.
 *
 *   project.companion.get      → { available, reason: "missing"|"older", saved, summary, hints } | { available: false, problem? }
 *                                (project.state „companion“ trägt nur { available, saved, reason } – Einzelheiten ab Techniker hier)
 *   project.companion.restore  { saved } → übernimmt die Daten (saved muss zum Angebot passen)
 *   project.companion.dismiss  → Angebot für dieses Laden verwerfen
 */

static const qint64 kMaxCompanionBytes = 4 * 1024 * 1024;
static const char *kMetaKey = "projectMeta";

static const int kMaxCompanionKeys = 64;       // Datenbereiche, die angesehen werden (bekannte Schlüssel, siehe knownKeys)
static const int kMaxCompanionEntries = 20000;  // Einträge in fixtures/functions/showFades

/** nur bekannte Schlüssel ohne Geheimnis-Namen, höchstens kMaxCompanionKeys */
static QJsonObject knownData(const QJsonObject &in)
{
    QJsonObject out;
    for (const QString &k : LdcProjectData::knownKeys())
        if (out.size() < kMaxCompanionKeys && in.contains(k) && !LdcProjectData::isSecretKey(k))
            out.insert(k, in.value(k));
    return out;
}

static QDateTime parseTime(const QString &s)
{
    QDateTime t = QDateTime::fromString(s, Qt::ISODateWithMs);
    if (!t.isValid())
        t = QDateTime::fromString(s, Qt::ISODate);
    return t;
}

QString LdcApi::companionPath(const QString &qxwPath)
{
    if (!qxwPath.endsWith(".qxw", Qt::CaseInsensitive))
        return QString();
    return qxwPath.left(qxwPath.size() - 4) + ".lightdeck.json";
}

/** Kennung und Zeitpunkt im Abschnitt <LightDeck> setzen (vor dem Speichern) */
void LdcApi::stampProjectMeta()
{
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonObject meta = pd->value(kMetaKey).toObject();
    if (meta.value("id").toString().isEmpty())
        meta.insert("id", QUuid::createUuid().toString(QUuid::WithoutBraces));
    meta.insert("saved", QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs));
    pd->setValueQuiet(kMetaKey, meta);   // gehört zum Speichern selbst, keine Änderung
}

QJsonObject LdcApi::companionData() const
{
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    const QJsonObject meta = pd->value(kMetaKey).toObject();
    QJsonArray fixtures, functions, fades, shOutputs;
    for (const Fixture *fx : m_doc->fixtures())
    {
        const QLCFixtureDef *d = fx->fixtureDef();
        fixtures.append(QJsonArray{ qint64(fx->id()), qint64(fx->universe()), qint64(fx->address()),
                                    d ? d->manufacturer() : QString(), d ? d->model() : QString() });
    }
    for (Function *f : m_doc->functions())
    {
        functions.append(QJsonArray{ qint64(f->id()), Function::typeToString(f->type()) });
        Show *show = qobject_cast<Show *>(f);
        if (show == nullptr)
            continue;
        for (Track *tr : show->tracks())
            for (ShowFunction *sf : tr->showFunctions())
            {
                const bool in = sf->fadeIn() != Function::defaultSpeed(), out = sf->fadeOut() != Function::defaultSpeed();
                if (!in && !out)
                    continue;
                QJsonObject o{ { "show", qint64(show->id()) }, { "function", qint64(sf->functionID()) }, { "start", qint64(sf->startTime()) } };
                if (in)
                    o.insert("fadeIn", qint64(sf->fadeIn()));
                if (out)
                    o.insert("fadeOut", qint64(sf->fadeOut()));
                fades.append(o);
            }
    }
    InputOutputMap *io = m_doc->inputOutputMap();
    for (quint32 u = 0; u < io->universesCount(); u++)
        for (int i = 0; i < io->outputPatchesCount(u); i++)
            if (const OutputPatch *op = io->outputPatch(u, i))
                if (op->pluginName() == QLatin1String("Smart Home"))
                    shOutputs.append(qint64(u) + 1);
    // nur bekannte Bereiche, ohne Felder mit Geheimnis-Namen (LdcProjectData::isSecretKey)
    const QJsonObject data = LdcProjectData::scrubSecrets(knownData(pd->data())).toObject();
    return QJsonObject{ { "format", "lightdeck-companion" }, { "version", 1 },
                        { "saved", meta.value("saved").toString(QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs)) },
                        { "projectId", meta.value("id").toString() }, { "fixtures", fixtures }, { "functions", functions },
                        { "showFades", fades }, { "smarthomeOutputs", shOutputs }, { "data", data } };
}

bool LdcApi::writeCompanion(const QString &qxwPath)
{
    const QString path = companionPath(qxwPath);
    if (path.isEmpty())
        return false;
    // solange die Wiederherstellung noch angeboten wird, die Begleitdatei nicht überschreiben (sonst wären die Daten weg,
    // bevor der Mensch entschieden hat); nach „Nicht jetzt“ (dismiss) oder „Wiederherstellen“ wieder normal
    if (m_companionOffer.value("available").toBool())
        return false;
    if (QFileInfo(path).isSymLink())   // nie über einen Verweis woanders hin schreiben
        return false;
    QSaveFile f(path);
    if (!f.open(QIODevice::WriteOnly))
        return false;
    const QByteArray json = QJsonDocument(companionData()).toJson(QJsonDocument::Indented);
    if (json.size() > kMaxCompanionBytes)
        return false;
    f.write(json);
    return f.commit();
}

/** Begleitdatei prüfen und mit dem geladenen Projekt vergleichen; Ergebnis für project.state/project.companion.get */
QJsonObject LdcApi::checkCompanion(const QString &qxwPath, QJsonObject *companionOut)
{
    auto none = [](const QString &problem = QString()) {
        QJsonObject o{ { "available", false } };
        if (!problem.isEmpty())
            o.insert("problem", problem);
        return o;
    };
    const QString path = companionPath(qxwPath);
    if (path.isEmpty())
        return none();
    const QFileInfo fi(path);
    if (fi.isSymLink())
        return none("Begleitdatei ist ein Verweis (Symlink) – wird nicht gelesen");
    if (!fi.exists() || !fi.isFile())
        return none();
    if (fi.size() > kMaxCompanionBytes)
        return none("Begleitdatei ist zu groß");
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly))
        return none("Begleitdatei lässt sich nicht lesen");
    QJsonParseError err;
    const QJsonDocument doc = QJsonDocument::fromJson(f.read(kMaxCompanionBytes + 1), &err);
    const QJsonObject c = doc.object();
    if (!doc.isObject() || c.value("format").toString() != "lightdeck-companion" || c.value("version").toInt() != 1)
        return none("Begleitdatei hat ein unbekanntes Format");
    if (!c.value("data").isObject())
        return none("Begleitdatei enthält keine LightDeck-Daten");
    const QString saved = c.value("saved").toString();
    const QDateTime savedAt = parseTime(saved);
    if (!savedAt.isValid())
        return none("Begleitdatei hat keinen gültigen Zeitpunkt");
    if (c.value("functions").toArray().size() > kMaxCompanionEntries || c.value("fixtures").toArray().size() > kMaxCompanionEntries
        || c.value("showFades").toArray().size() > kMaxCompanionEntries || c.value("smarthomeOutputs").toArray().size() > 64)
        return none("Begleitdatei ist zu groß");

    // passt sie zum Projekt? Mit Kennung: gleich. Ohne (z. B. im originalen QLC+ gespeichert): Lampen und Funktionen vergleichen
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    const QJsonObject meta = pd->value(kMetaKey).toObject();
    const QString pid = meta.value("id").toString();
    if (!pid.isEmpty() && pid != c.value("projectId").toString())
        return none("Begleitdatei gehört zu einem anderen Projekt");
    if (pid.isEmpty())
    {
        int fnTotal = 0, fnMatch = 0, fxTotal = 0, fxMatch = 0;
        for (const QJsonValue &v : c.value("functions").toArray())
        {
            const QJsonArray a = v.toArray();
            fnTotal++;
            const Function *fn = m_doc->function(quint32(a.at(0).toInteger(-1)));
            if (fn && Function::typeToString(fn->type()) == a.at(1).toString())
                fnMatch++;
        }
        for (const QJsonValue &v : c.value("fixtures").toArray())
        {
            const QJsonArray a = v.toArray();
            fxTotal++;
            const Fixture *fx = m_doc->fixture(quint32(a.at(0).toInteger(-1)));
            if (fx && qint64(fx->universe()) == a.at(1).toInteger(-1) && qint64(fx->address()) == a.at(2).toInteger(-1))
                fxMatch++;
        }
        // ohne Kennung nur bei deutlicher Übereinstimmung: 80 % und mindestens 3 gleiche Lampen/Funktionen
        if (fnMatch + fxMatch < 3 || fnMatch * 10 < fnTotal * 8 || fxMatch * 10 < fxTotal * 8)
            return none("Begleitdatei passt nicht zu diesem Projekt");
    }
    QString reason;
    QJsonObject current = pd->data();
    current.remove(kMetaKey);
    if (current.isEmpty())
        reason = "missing";
    else if (parseTime(meta.value("saved").toString()).isValid() && parseTime(meta.value("saved").toString()) < savedAt)
        reason = "older";
    // Show-Blenden, die im Projekt fehlen, und fehlender Smart-Home-Ausgang zählen auch
    int fades = 0, outputs = 0;
    for (const QJsonValue &v : c.value("showFades").toArray())
    {
        const QJsonObject o = v.toObject();
        Show *show = qobject_cast<Show *>(m_doc->function(quint32(o.value("show").toInteger(-1))));
        for (Track *tr : show ? show->tracks() : QList<Track *>())
            for (ShowFunction *sf : tr->showFunctions())
                if (qint64(sf->functionID()) == o.value("function").toInteger(-1) && qint64(sf->startTime()) == o.value("start").toInteger(-1)
                    && sf->fadeIn() == Function::defaultSpeed() && sf->fadeOut() == Function::defaultSpeed())
                    fades++;
    }
    InputOutputMap *io = m_doc->inputOutputMap();
    for (const QJsonValue &v : c.value("smarthomeOutputs").toArray())
    {
        const qint64 u = v.toInteger(0) - 1;
        if (u < 0 || u >= qint64(io->universesCount()) || !io->outputPluginNames().contains("Smart Home"))
            continue;
        bool has = false;
        for (int i = 0; i < io->outputPatchesCount(quint32(u)); i++)
            has |= io->outputPatch(quint32(u), i)->pluginName() == QLatin1String("Smart Home");
        if (!has)
            outputs++;
    }
    if (reason.isEmpty() && fades == 0 && outputs == 0)
        return none();
    if (reason.isEmpty())
        reason = "missing";

    // Zusammenfassung: Schlüssel mit Anzahl (Listen: Einträge, Objekte: Felder)
    // nur bekannte Bereiche (höchstens kMaxCompanionKeys), Liste auf 50 Einträge gekürzt
    QJsonArray summary;
    const QJsonObject data = knownData(c.value("data").toObject());
    for (auto it = data.constBegin(); it != data.constEnd() && summary.size() < 50; ++it)
    {
        const QJsonValue &val = it.value();
        summary.append(QJsonObject{ { "key", it.key() },
                                    { "count", val.isArray() ? val.toArray().size() : val.isObject() ? val.toObject().size() : 1 },
                                    { "present", current.contains(it.key()) } });
    }
    // Hinweis: Lampen, die im originalen QLC+ ihren Gerätetyp verloren haben („Generic“)
    int generic = 0;
    for (const QJsonValue &v : c.value("fixtures").toArray())
    {
        const QJsonArray a = v.toArray();
        const Fixture *fx = m_doc->fixture(quint32(a.at(0).toInteger(-1)));
        const QLCFixtureDef *d = fx ? fx->fixtureDef() : nullptr;
        if (d && d->manufacturer() == KXMLFixtureGeneric && a.at(3).toString() != KXMLFixtureGeneric && !a.at(3).toString().isEmpty())
            generic++;
    }
    if (companionOut)
        *companionOut = c;
    return QJsonObject{ { "available", true }, { "reason", reason }, { "saved", saved }, { "summary", summary },
                        { "showFades", fades }, { "smarthomeOutputs", outputs }, { "genericFixtures", generic } };
}

void LdcApi::updateCompanionOffer()
{
    const QString path = currentProjectPath();
    const bool skip = m_companionSkipNext;
    m_companionSkipNext = false;
    m_companionOffer = path.isEmpty() || skip ? QJsonObject{ { "available", false } } : checkCompanion(path, nullptr);
    if (m_companionOffer.value("available").toBool())
        broadcast("project", "project.state", projectInfo());
}

QJsonValue LdcApi::dispatchCompanion(const QString &method, const QJsonObject &params, bool admin, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    if (method == "project.companion.get")
        return m_companionOffer.isEmpty() ? QJsonObject{ { "available", false } } : m_companionOffer;
    if (method == "project.companion.dismiss")
    {
        m_companionOffer = QJsonObject{ { "available", false } };
        broadcast("project", "project.state", projectInfo());
        return m_companionOffer;
    }
    if (method != "project.companion.restore")
        return fail("unknown", "Unbekannte Methode: " + method);

    // nie ungefragt: nur solange das Angebot gilt (nicht nach „Nicht jetzt“ oder „Version öffnen“), gleicher Zeitpunkt, erneut geprüft
    if (!m_companionOffer.value("available").toBool())
        return fail("notfound", "Keine Wiederherstellung angeboten (verworfen oder schon erledigt)");
    if (params.value("saved").toString() != m_companionOffer.value("saved").toString())
        return fail("conflict", "Die Begleitdatei hat sich inzwischen geändert – bitte neu laden");
    QJsonObject c;
    const QString path = currentProjectPath();
    const QJsonObject offer = path.isEmpty() ? QJsonObject() : checkCompanion(path, &c);
    if (!offer.value("available").toBool())
        return fail("notfound", offer.value("problem").toString("Keine passende Begleitdatei"));
    if (params.value("saved").toString() != offer.value("saved").toString())
        return fail("conflict", "Die Begleitdatei hat sich inzwischen geändert – bitte neu laden");

    // nur bekannte Bereiche, ohne Geheimnis-Felder, je Wert höchstens 2 MB – auf einmal gesetzt (ein Ereignis project.extra)
    LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
    QJsonArray restored;
    QJsonObject apply;
    const QJsonObject data = knownData(c.value("data").toObject());
    for (auto it = data.constBegin(); it != data.constEnd(); ++it)
    {
        const QJsonValue v = LdcProjectData::scrubSecrets(it.value());
        if (QJsonDocument(QJsonObject{ { "v", v } }).toJson(QJsonDocument::Compact).size() > 2 * 1024 * 1024)
            continue;
        apply.insert(it.key(), v);
        restored.append(it.key());
    }
    if (!apply.isEmpty())
        pd->setValues(apply);
    // Ein-/Ausblendzeiten der Show-Einträge (nur wo keine eigenen gesetzt sind, höchstens 1 Stunde)
    int fades = 0;
    for (const QJsonValue &v : c.value("showFades").toArray())
    {
        const QJsonObject o = v.toObject();
        Show *show = qobject_cast<Show *>(m_doc->function(quint32(o.value("show").toInteger(-1))));
        if (show == nullptr || show->isRunning())
            continue;
        const qint64 in = o.value("fadeIn").toInteger(-1), out = o.value("fadeOut").toInteger(-1);
        if (in > 3600000 || out > 3600000)
            continue;
        for (Track *tr : show->tracks())
            for (ShowFunction *sf : tr->showFunctions())
                if (qint64(sf->functionID()) == o.value("function").toInteger(-1) && qint64(sf->startTime()) == o.value("start").toInteger(-1)
                    && sf->fadeIn() == Function::defaultSpeed() && sf->fadeOut() == Function::defaultSpeed())
                {
                    if (in >= 0)
                        sf->setFadeIn(uint(in));
                    if (out >= 0)
                        sf->setFadeOut(uint(out));
                    fades++;
                }
    }
    // Ausgang „Smart Home“ wieder anhängen (falls das Plugin da ist und das Universe keinen hat) – Ausgänge ändern darf nur ein Admin
    InputOutputMap *io = m_doc->inputOutputMap();
    int outputs = 0, outputsSkipped = 0;
    for (const QJsonValue &v : c.value("smarthomeOutputs").toArray())
    {
        if (!admin)
        {
            outputsSkipped++;
            continue;
        }
        const qint64 u = v.toInteger(0) - 1;
        if (u < 0 || u >= qint64(io->universesCount()) || !io->outputPluginNames().contains("Smart Home") || io->pluginOutputs("Smart Home").isEmpty())
            continue;
        bool has = false;
        for (int i = 0; i < io->outputPatchesCount(quint32(u)); i++)
            has |= io->outputPatch(quint32(u), i)->pluginName() == QLatin1String("Smart Home");
        if (!has && io->outputPatchesCount(quint32(u)) < 8
            && io->setOutputPatch(quint32(u), "Smart Home", "", "", 0, false, io->outputPatchesCount(quint32(u))))
            outputs++;
    }
    // Kennung des Projekts übernehmen (das originale QLC+ hat sie mit <LightDeck> verworfen), damit die Begleitdatei weiter passt
    static const QRegularExpression idRx("^[0-9a-fA-F-]{36}$");
    const QString cid = c.value("projectId").toString();
    if (pd->value(kMetaKey).toObject().value("id").toString().isEmpty() && idRx.match(cid).hasMatch())
        pd->setValueQuiet(kMetaKey, QJsonObject{ { "id", cid }, { "saved", c.value("saved").toString() } });
    if (outputs)
        broadcast("engine", "io.changed", QJsonValue::Null);
    if (fades)
        broadcast("functions", "function.list", QJsonValue::Null);
    m_doc->setModified();
    m_companionOffer = QJsonObject{ { "available", false } };
    broadcast("project", "project.state", projectInfo());
    QJsonObject out{ { "restored", restored }, { "showFades", fades }, { "smarthomeOutputs", outputs } };
    if (outputsSkipped)
        out.insert("smarthomeOutputsSkipped", QStringLiteral("übersprungen – Ausgänge ändern darf nur ein Admin (Einrichten › DMX & Eingänge)"));
    return out;
}
