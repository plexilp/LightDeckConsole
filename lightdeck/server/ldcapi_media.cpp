/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_media.cpp – Audio und Video: Dateien hochladen (HTTP), verwalten und als Funktionen anlegen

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

#include <QDateTime>
#include <QTimer>
#include <QDir>
#include <QFileInfo>
#include <QSaveFile>
#include <QUrlQuery>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>

#include "ldcapi.h"
#include "qhttprequest.h"
#include "qhttpresponse.h"
#include "doc.h"
#include "audio.h"
#include "video.h"
#include "audioplugincache.h"
#include "audiorenderer.h"
#include "audiocapture.h"

#include <QSettings>
#include <QFile>

/*
 * Mediendateien liegen in ~/.qlcplus/lightdeck-media (LDC_MEDIA_DIR). Hochladen:
 *   POST /api/v2/media?name=Einzug.mp3   (Inhalt = Datei, höchstens 50 MB, ab Techniker, gleiche Herkunft)
 *   GET  /api/v2/media/<Name>              (herunterladen, z. B. zum Sichern – ab Techniker)
 * WebSocket: media.list, media.delete {name}, audio.create {name, file}, video.create {name, file}, media.get {id},
 *            audio.devices, audio.device.set {output?, input?, sampleRate?, channels?, outputBufferMs?} (Ton des Geräts, wie in QLC+ 5;
 *            in den Einstellungen des Geräts, nicht im Projekt), audio.input.preview {on} (Pegel als audio.levels, endet nach 60 s)
 */
static const qint64 kMaxMedia = 50LL * 1024 * 1024;

static QString mediaDir()
{
    const QString env = qEnvironmentVariable("LDC_MEDIA_DIR");
    return env.isEmpty() ? QDir::homePath() + "/.qlcplus/lightdeck-media" : env;
}

static QString mediaKind(const QString &name)
{
    static const QStringList audio{ "mp3", "wav", "ogg", "oga", "flac", "m4a", "aac", "opus" };
    static const QStringList video{ "mp4", "webm", "mkv", "mov", "m4v", "avi" };
    const QString ext = QFileInfo(name).suffix().toLower();
    return audio.contains(ext) ? QStringLiteral("audio") : video.contains(ext) ? QStringLiteral("video") : QString();
}

/** nur ein Dateiname ohne Pfad, sichtbare Zeichen, bekannte Endung; sonst leer */
static QString cleanMediaName(const QString &raw)
{
    // NFC: „ü“ aus macOS/kopierten Dateien (u + Trema) wie ein normales „ü“ behandeln
    const QString n = raw.trimmed().normalized(QString::NormalizationForm_C);
    static const QRegularExpression ok("^[\\p{L}\\p{M}\\p{N} ._()+&,'-]{1,120}$", QRegularExpression::UseUnicodePropertiesOption);
    if (!ok.match(n).hasMatch() || n.startsWith('.') || n.contains("..") || mediaKind(n).isEmpty())
        return QString();
    // unter Windows reservierte Gerätenamen (CON, NUL, COM1 … – auch mit Endung)
    static const QRegularExpression reserved("^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\\.|$)", QRegularExpression::CaseInsensitiveOption);
    if (reserved.match(n).hasMatch())
        return QString();
    return n;
}

static void sendJsonResp(QHttpResponse *resp, int status, const QJsonObject &o)
{
    const QByteArray body = QJsonDocument(o).toJson(QJsonDocument::Compact);
    resp->setHeader("Content-Type", "application/json; charset=utf-8");
    resp->setHeader("Cache-Control", "no-store");
    resp->setHeader("Content-Length", QString::number(body.size()));
    resp->writeHead(status);
    resp->end(body);
}

bool LdcApi::handleMediaHttp(QHttpRequest *req, QHttpResponse *resp, const LdcAuth::Identity &who)
{
    const QString path = req->url().path();
    if (path != "/api/v2/media" && !path.startsWith("/api/v2/media/"))
        return false;
    auto err = [&](int status, const QString &code, const QString &msg) {
        sendJsonResp(resp, status, QJsonObject{ { "error", QJsonObject{ { "code", code }, { "message", msg } } } });
        return true;
    };
    if (path.startsWith("/api/v2/media/"))
    {
        // herunterladen
        if (req->methodString() != "HTTP_GET")
            return err(405, "invalid", "nur GET");
        if (who.role < Technician)
            return err(403, "forbidden", "Herunterladen ab Techniker");
        const QString name = cleanMediaName(QUrl::fromPercentEncoding(path.mid(14).toUtf8()));
        QFile f(mediaDir() + "/" + name);
        if (name.isEmpty() || !QFileInfo(f.fileName()).isFile() || !f.open(QIODevice::ReadOnly))
            return err(404, "notfound", "Datei nicht gefunden");
        if (f.size() > kMaxMedia)
            return err(413, "invalid", "Datei zu groß zum Herunterladen (höchstens 50 MB)");
        const QByteArray data = f.readAll();
        resp->setHeader("Content-Type", "application/octet-stream");
        resp->setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + QString::fromLatin1(QUrl::toPercentEncoding(name)));
        resp->setHeader("Cache-Control", "no-store");
        resp->setHeader("Content-Length", QString::number(data.size()));
        resp->writeHead(200);
        resp->end(data);
        return true;
    }
    if (req->methodString() != "HTTP_POST")
        return err(405, "invalid", "nur POST");
    if (who.role < Technician)
        return err(403, "forbidden", "Hochladen ab Techniker");
    const QString name = cleanMediaName(QUrlQuery(req->url()).queryItemValue("name", QUrl::FullyDecoded));
    if (name.isEmpty())
        return err(400, "invalid", "Dateiname ungültig oder Dateiart unbekannt (Audio: mp3, wav, ogg, flac, m4a; Video: mp4, webm, mkv, mov)");
    const QByteArray data = req->body();
    if (data.isEmpty())
        return err(400, "invalid", "Datei ist leer");
    if (data.size() > kMaxMedia)
        return err(413, "invalid", "Datei zu groß (höchstens 50 MB)");
    QDir().mkpath(mediaDir());
    QSaveFile f(mediaDir() + "/" + name);
    if (!f.open(QIODevice::WriteOnly) || f.write(data) != data.size() || !f.commit())
        return err(500, "failed", "Datei konnte nicht gespeichert werden");
    m_log.add(who.user, roleName(who.role), req->remoteAddress(), QStringLiteral("media.upload"), name, QString());
    broadcast("project", "media.list", QJsonValue::Null);
    sendJsonResp(resp, 200, QJsonObject{ { "name", name }, { "size", qint64(data.size()) }, { "kind", mediaKind(name) } });
    return true;
}

QJsonValue LdcApi::dispatchMedia(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    const QDir dir(mediaDir());
    if (method == "media.list")
    {
        QJsonArray list;
        for (const QFileInfo &fi : dir.entryInfoList(QDir::Files, QDir::Name))
            if (!mediaKind(fi.fileName()).isEmpty())
                list.append(QJsonObject{ { "name", fi.fileName() }, { "size", fi.size() }, { "kind", mediaKind(fi.fileName()) } });
        return QJsonObject{ { "files", list }, { "maxSize", kMaxMedia } };
    }
    if (method == "media.get")
    {
        Function *f = m_doc->function(quint32(params.value("id").toInteger(-1)));
        QString src;
        if (Audio *a = qobject_cast<Audio *>(f))
            src = a->getSourceFileName();
        else if (Video *v = qobject_cast<Video *>(f))
            src = v->sourceUrl();
        else
            return fail("notfound", "Audio oder Video nicht gefunden");
        return QJsonObject{ { "id", qint64(f->id()) }, { "file", QFileInfo(src).fileName() },
                            { "found", QFileInfo::exists(src) } };
    }
    if (method == "audio.trigger.state")
    {
        QJsonArray lv;
        for (int v : m_audioLevels)
            lv.append(v);
        return QJsonObject{ { "capturing", m_audioCapture != nullptr }, { "bands", m_audioBands.load() }, { "levels", lv } };
    }
    if (method == "audio.trigger.simulate")
    {
        // Pegel vorgeben wie vom Mikrofon (zum Ausprobieren ohne Musik und für Tests): [Lautstärke, Band 1, …]
        QVector<int> lv;
        for (const QJsonValue &v : params.value("levels").toArray())
            lv.append(qBound(0, v.toInt(), 255));
        if (lv.isEmpty() || lv.size() > 17)
            return fail("invalid", "\"levels\": [Lautstärke, Band 1 …] mit 0–255");
        handleAudioLevels(lv, false);
        return QJsonObject{ { "levels", params.value("levels") } };
    }
    if (method == "audio.input.preview")
    {
        // Pegel-Vorschau beim Einrichten (wie enableAudioInputPreview in QLC+ 5): Pegel kommen als audio.levels; endet von selbst
        if (!params.value("on").isBool())
            return fail("invalid", "\"on\" (true/false) fehlt");
        const bool on = params.value("on").toBool();
        m_audioPreviewUntil = on ? QDateTime::currentMSecsSinceEpoch() + 60000 : 0;
        applyAudioTriggers();
        // ein einziger Zeitgeber (erneutes Einschalten startet ihn neu, statt je Aufruf einen weiteren anzulegen)
        if (m_audioPreviewTimer == nullptr)
        {
            m_audioPreviewTimer = new QTimer(this);
            m_audioPreviewTimer->setSingleShot(true);
            connect(m_audioPreviewTimer, &QTimer::timeout, this, [this]() { m_audioPreviewUntil = 0; applyAudioTriggers(); });
        }
        if (on)
            m_audioPreviewTimer->start(60500);
        else
            m_audioPreviewTimer->stop();
        return QJsonObject{ { "preview", on }, { "capturing", !m_audioCapture.isNull() } };
    }
    if (method == "audio.devices" || method == "audio.device.set")
    {
        QSettings settings;
        const QList<AudioDeviceInfo> devs = m_doc->audioPluginCache()->audioDevicesList();
        if (method == "audio.device.set")
        {
            // Abtastrate/Kanäle des Eingangs und Puffer des Ausgangs (Werte wie im Ton-Dialog von QLC+ 5)
            static const QList<int> rates{ 8000, 11025, 22050, 32000, 44100, 48000 };
            if (params.contains("sampleRate") && !rates.contains(params.value("sampleRate").toInt(-1)))
                return fail("invalid", "\"sampleRate\": 8000, 11025, 22050, 32000, 44100 oder 48000");
            if (params.contains("channels") && params.value("channels").toInt(-1) != 1 && params.value("channels").toInt(-1) != 2)
                return fail("invalid", "\"channels\": 1 (Mono) oder 2 (Stereo)");
            const int buf = params.value("outputBufferMs").toInt(-1);
            if (params.contains("outputBufferMs") && (buf < 10 || buf > 1000 || buf % 10))
                return fail("invalid", "\"outputBufferMs\": 10–1000 in Schritten von 10");
            // erst alles prüfen (auch die Geräte), dann speichern – sonst blieben Abtastrate/Kanäle bei einem Fehler halb gesetzt
            for (const QString &k : { QStringLiteral("output"), QStringLiteral("input") })
            {
                if (!params.contains(k) || params.value(k).toString().isEmpty())
                    continue;
                const int cap = k == "output" ? AUDIO_CAP_OUTPUT : AUDIO_CAP_INPUT;
                bool found = false;
                for (const AudioDeviceInfo &d : devs)
                    if (d.privateName == params.value(k).toString() && (d.capabilities & cap))
                        found = true;
                if (!found)
                    return fail("notfound", "Gerät nicht gefunden");
            }
            bool newCapture = false;
            auto store = [&](const char *key, int v, int def) {
                if (v == settings.value(key, def).toInt())
                    return false;
                if (v == def)
                    settings.remove(key);
                else
                    settings.setValue(key, v);
                return true;
            };
            if (params.contains("sampleRate"))
                newCapture |= store(SETTINGS_AUDIO_INPUT_SRATE, params.value("sampleRate").toInt(), AUDIO_DEFAULT_SAMPLE_RATE);
            if (params.contains("channels"))
                newCapture |= store(SETTINGS_AUDIO_INPUT_CHANNELS, params.value("channels").toInt(), AUDIO_DEFAULT_CHANNELS);
            if (params.contains("outputBufferMs"))
                store(SETTINGS_AUDIO_OUTPUT_BUFFER, buf, DEFAULT_AUDIO_OUTPUT_BUFFER_MS);
            if (newCapture && !params.contains("input"))
            {
                // Aufnahme mit den neuen Werten neu anlegen (wie QLC+ 5), „Licht nach Musik“/Vorschau wieder verbinden
                if (m_audioCapture)
                {
                    m_audioCapture->unregisterBandsNumber(m_audioBands);
                    disconnect(m_audioCapture, SIGNAL(dataProcessed(double*,int,double,quint32)), this, SLOT(slotAudioData(double*,int,double,quint32)));
                }
                m_audioCapture = nullptr;
                m_doc->destroyAudioCapture();
                applyAudioTriggers();
            }
            for (const QString &k : { QStringLiteral("output"), QStringLiteral("input") })
            {
                if (!params.contains(k))
                    continue;
                const QString pn = params.value(k).toString();
                const int cap = k == "output" ? AUDIO_CAP_OUTPUT : AUDIO_CAP_INPUT;
                bool found = pn.isEmpty();
                for (const AudioDeviceInfo &d : devs)
                    if (d.privateName == pn && (d.capabilities & cap))
                        found = true;
                if (!found)
                    return fail("notfound", "Gerät nicht gefunden");
                const char *key = k == "output" ? SETTINGS_AUDIO_OUTPUT_DEVICE : SETTINGS_AUDIO_INPUT_DEVICE;
                if (pn.isEmpty())
                    settings.remove(key);
                else
                    settings.setValue(key, pn);
            }
            if (params.contains("input"))
            {
                // neuer Toneingang: Aufnahme neu anlegen, „Licht nach Musik“ wieder verbinden
                if (m_audioCapture)
                {
                    m_audioCapture->unregisterBandsNumber(m_audioBands);
                    disconnect(m_audioCapture, SIGNAL(dataProcessed(double*,int,double,quint32)), this, SLOT(slotAudioData(double*,int,double,quint32)));
                }
                m_audioCapture = nullptr;
                m_doc->destroyAudioCapture();
                applyAudioTriggers();
            }
        }
        QJsonArray list;
        for (const AudioDeviceInfo &d : devs)
            list.append(QJsonObject{ { "name", d.deviceName }, { "id", d.privateName },
                                     { "output", bool(d.capabilities & AUDIO_CAP_OUTPUT) }, { "input", bool(d.capabilities & AUDIO_CAP_INPUT) } });
        return QJsonObject{ { "devices", list }, { "output", settings.value(SETTINGS_AUDIO_OUTPUT_DEVICE).toString() },
                            { "input", settings.value(SETTINGS_AUDIO_INPUT_DEVICE).toString() },
                            { "sampleRate", settings.value(SETTINGS_AUDIO_INPUT_SRATE, AUDIO_DEFAULT_SAMPLE_RATE).toInt() },
                            { "channels", settings.value(SETTINGS_AUDIO_INPUT_CHANNELS, AUDIO_DEFAULT_CHANNELS).toInt() },
                            { "outputBufferMs", settings.value(SETTINGS_AUDIO_OUTPUT_BUFFER, DEFAULT_AUDIO_OUTPUT_BUFFER_MS).toInt() },
                            { "preview", m_audioPreviewUntil > QDateTime::currentMSecsSinceEpoch() } };
    }
    const QString file = cleanMediaName(params.value("file").toString().isEmpty() ? params.value("name").toString() : params.value("file").toString());
    if (method == "media.delete")
    {
        if (file.isEmpty() || !dir.exists(file))
            return fail("notfound", "Datei nicht gefunden");
        // noch von einer Funktion benutzt? (Windows sperrt geöffnete Dateien; ohne Datei spielt die Funktion nichts)
        const QString full = QFileInfo(dir.filePath(file)).absoluteFilePath();
        for (Function *f : m_doc->functions())
        {
            QString src;
            if (Audio *a = qobject_cast<Audio *>(f))
                src = a->getSourceFileName();
            else if (Video *v = qobject_cast<Video *>(f))
                src = v->sourceUrl();
            if (!src.isEmpty() && QFileInfo(src).absoluteFilePath() == full)
            {
                errCode = "inuse";
                errMsg = QStringLiteral("Die Datei wird noch von „%1“ benutzt – erst die Funktion löschen").arg(f->name());
                return QJsonValue();
            }
        }
        if (!QFile::remove(dir.filePath(file)))
            return fail("failed", "Datei konnte nicht gelöscht werden");
        broadcast("project", "media.list", QJsonValue::Null);
        return QJsonObject{ { "name", file }, { "deleted", true } };
    }
    if (method == "audio.create" || method == "video.create")
    {
        const bool audio = method == "audio.create";
        if (file.isEmpty() || !dir.exists(file) || mediaKind(file) != (audio ? "audio" : "video"))
            return fail("invalid", audio ? "Audiodatei fehlt – erst hochladen" : "Videodatei fehlt – erst hochladen");
        QString name = params.value("name").toString().simplified();
        if (name.isEmpty())
            name = QFileInfo(file).completeBaseName();
        if (m_doc->functionByName(name) != nullptr)
            return fail("invalid", "Es gibt schon eine Funktion mit diesem Namen");
        QVariantMap res;
        emit requestAppAction("function.create", QVariantMap{ { "type", int(audio ? Function::AudioType : Function::VideoType) },
                                                              { "files", QStringList{ dir.filePath(file) } } }, res);
        Function *f = res.contains("id") ? m_doc->function(res.value("id").toUInt()) : nullptr;
        if (f == nullptr || f->type() != (audio ? Function::AudioType : Function::VideoType))
            return fail("failed", "Funktion konnte nicht angelegt werden");
        QVariantMap r2;
        emit requestAppAction("function.rename", QVariantMap{ { "id", f->id() }, { "name", name } }, r2);
        m_doc->setModified();
        return functionJson(f);
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
