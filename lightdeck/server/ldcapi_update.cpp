/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_update.cpp – Updates: neue Version erkennen und das Aktualisieren anstoßen (Docker/Portainer, Raspberry Pi/Debian, Windows)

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
#include <QProcess>
#include <QTimer>
#include <QJsonDocument>
#include <QJsonArray>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QSslSocket>

#include "ldcapi.h"

/*
 * Welche Fassung läuft: build.json neben der Weboberfläche (schreibt die CI: commit, date, channel).
 * Welche ist neu: dieselbe Datei im GitHub-Release des Kanals (entwicklungsstand/stabil), erst nach grünen Tests hochgeladen.
 * Aktualisieren je nach Gerät:
 *   - Docker/Portainer: LDC_UPDATE_WEBHOOK (Webhook des Stacks, holt das neue Image und startet neu) – nur aus der Umgebung,
 *     nie über die API setzbar (sonst könnte man den Server beliebige Adressen aufrufen lassen)
 *   - Raspberry Pi/Debian: Dienst lightdeck-update.service (legt das Installationsskript an, Start per polkit-Regel erlaubt)
 *   - Windows: Link zum Installer
 * LDC_UPDATE_BASE ersetzt die Release-Adresse (Tests).
 */
static const char *kDefaultRepo = "plexilp/LightDeckConsole";

QJsonObject LdcApi::buildInfo() const
{
    QFile f(QDir(appDirectory()).filePath("build.json"));
    QJsonObject o;
    if (f.open(QIODevice::ReadOnly))
        o = QJsonDocument::fromJson(f.readAll()).object();
    if (o.value("channel").toString().isEmpty())
        o.insert("channel", o.value("commit").toString().isEmpty() ? "dev" : "entwicklungsstand");
    return o;
}

QString LdcApi::updateMode() const
{
    const QString hook = qEnvironmentVariable("LDC_UPDATE_WEBHOOK");
    if (hook.startsWith("https://") || hook.startsWith("http://"))
        return QStringLiteral("webhook");
#if defined(Q_OS_WIN)
    return QStringLiteral("download");
#else
    if (QFile::exists("/etc/systemd/system/lightdeck-update.service"))
        return QStringLiteral("service");
    return QStringLiteral("none");
#endif
}

static QString releaseBase()
{
    const QString base = qEnvironmentVariable("LDC_UPDATE_BASE");
    return base.isEmpty() ? QStringLiteral("https://github.com/%1/releases/download").arg(kDefaultRepo) : base;
}

/*
 * TLS-Backends für die Fehlersuche (Update-Dialog, Protokoll beim Start): Qt lädt sie als Plugins (Ordner tls\ unter Windows).
 * Ohne passendes Backend scheitert jede HTTPS-Verbindung mit „TLS initialization failed“ (Windows-Fassungen bis 13.12.2026).
 */
QJsonObject LdcApi::tlsInfo()
{
    QJsonObject o{ { "backends", QJsonArray::fromStringList(QSslSocket::availableBackends()) },
                   { "active", QSslSocket::activeBackend() }, { "ssl", QSslSocket::supportsSsl() },
                   { "library", QSslSocket::sslLibraryVersionString() },
                   { "buildLibrary", QSslSocket::sslLibraryBuildVersionString() } };
#ifdef Q_OS_WIN
    // OpenSSL-Konfiguration aus dem Programmordner (qmlui/main.cpp) – auch bei Umlauten/Leerzeichen im Pfad gefunden?
    o.insert("opensslConf", QFile::exists(qEnvironmentVariable("OPENSSL_CONF")));
#endif
    return o;
}

QJsonObject LdcApi::updateState() const
{
    QJsonObject cur = buildInfo();
    cur.remove("changes");   // eigener Feed: /app/build.json
    const QString curCommit = cur.value("commit").toString(), newCommit = m_updateLatest.value("commit").toString();
    const QString channel = cur.value("channel").toString();
    // was das Update bringt: Einträge der neuesten Fassung bis zur installierten
    QJsonArray news;
    for (const QJsonValue &c : m_updateLatest.value("changes").toArray())
    {
        if (c.toObject().value("commit").toString() == curCommit)
            break;
        news.append(c);
    }
    QJsonObject latest = m_updateLatest;
    latest.remove("changes");
    QJsonObject o{ { "current", cur }, { "latest", m_updateLatest.isEmpty() ? QJsonValue() : QJsonValue(latest) },
                   { "news", curCommit.isEmpty() || curCommit == newCommit ? QJsonArray() : news },
                   { "available", !curCommit.isEmpty() && !newCommit.isEmpty() && curCommit != newCommit },
                   { "mode", updateMode() }, { "checking", m_updateChecking }, { "running", m_updateRunning },
                   { "error", m_updateError.isEmpty() ? QJsonValue() : QJsonValue(m_updateError) },
                   { "checked", m_updateChecked.isValid() ? QJsonValue(m_updateChecked.toString(Qt::ISODate)) : QJsonValue() },
                   { "tls", tlsInfo() } };
    if (updateMode() == "download")
        o.insert("download", QStringLiteral("https://github.com/%1/releases/download/%2/LightDeck-Console-Windows.exe")
                                 .arg(kDefaultRepo, channel == "stabil" ? "stabil" : "entwicklungsstand"));
    return o;
}

void LdcApi::checkForUpdate()
{
    const QString channel = buildInfo().value("channel").toString();
    if (m_updateChecking || channel == "dev")
        return;
    if (m_net == nullptr)
        m_net = new QNetworkAccessManager(this);
    m_updateChecking = true;
    QNetworkRequest req(QUrl(releaseBase() + "/" + channel + "/build.json"));
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
    req.setTransferTimeout(15000);
    req.setHeader(QNetworkRequest::UserAgentHeader, "LightDeck-Console");
    QNetworkReply *reply = m_net->get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply]()
    {
        reply->deleteLater();
        m_updateChecking = false;
        m_updateChecked = QDateTime::currentDateTime();
        const QByteArray body = reply->readAll().left(256 * 1024);   // mit Versions-Feed (changes) einige KB
        const QJsonObject o = QJsonDocument::fromJson(body).object();
        if (reply->error() != QNetworkReply::NoError && reply->url().scheme() == "https" && !QSslSocket::supportsSsl())
            // kein TLS-Backend (z. B. Windows-Installer ohne Ordner tls\): hier hilft nur ein neuer Installer von Hand
            m_updateError = updateMode() == "download"
                ? QStringLiteral("Keine sichere Verbindung zum Update-Server möglich, dieser Installation fehlt die TLS-Unterstützung (%1). Bitte den neuen Installer von Hand herunterladen und installieren.")
                      .arg(reply->errorString())
                : QStringLiteral("Keine sichere Verbindung zum Update-Server möglich, dieser Installation fehlt die TLS-Unterstützung (%1).")
                      .arg(reply->errorString());
        else if (reply->error() != QNetworkReply::NoError || o.value("commit").toString().isEmpty())
            m_updateError = QStringLiteral("Keine Verbindung zum Update-Server möglich (%1)").arg(reply->errorString());
        else
        {
            m_updateError.clear();
            // Versions-Feed der neuesten Fassung (höchstens 40 Einträge, Texte begrenzt)
            QJsonArray changes;
            for (const QJsonValue &cv : o.value("changes").toArray())
            {
                const QJsonObject c = cv.toObject();
                if (changes.size() >= 40 || c.value("commit").toString().isEmpty())
                    break;
                changes.append(QJsonObject{ { "commit", c.value("commit").toString().left(40) }, { "date", c.value("date").toString().left(40) },
                                            { "title", c.value("title").toString().left(400) } });
            }
            m_updateLatest = QJsonObject{ { "commit", o.value("commit").toString().left(40) }, { "date", o.value("date").toString().left(40) },
                                          { "channel", o.value("channel").toString().left(30) }, { "changes", changes } };
        }
        broadcast("project", "system.update", updateState());
    });
}

QJsonValue LdcApi::dispatchUpdate(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };
    if (method == "system.update.check")
    {
        // höchstens alle 10 Minuten neu fragen (auch wenn viele Browser offen sind)
        if (params.value("refresh").toBool() || !m_updateChecked.isValid() || m_updateChecked.secsTo(QDateTime::currentDateTime()) > 600)
            checkForUpdate();
        return updateState();
    }
    if (method == "system.update.run")
    {
        const QString mode = updateMode();
        if (m_updateRunning)
            return fail("running", "Das Update läuft schon");
        // startet LightDeck nach 10 Minuten nicht neu, war es wohl nichts – dann darf man es erneut versuchen
        QTimer::singleShot(10 * 60 * 1000, this, [this]() { m_updateRunning = false; });
        if (mode == "webhook")
        {
            if (m_net == nullptr)
                m_net = new QNetworkAccessManager(this);
            QNetworkRequest req{ QUrl(qEnvironmentVariable("LDC_UPDATE_WEBHOOK")) };
            req.setTransferTimeout(20000);
            req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
            m_updateRunning = true;
            QNetworkReply *reply = m_net->post(req, QByteArray("{}"));
            connect(reply, &QNetworkReply::finished, this, [this, reply]()
            {
                reply->deleteLater();
                const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                if (reply->error() != QNetworkReply::NoError || status >= 300)
                {
                    m_updateRunning = false;
                    m_updateError = QStringLiteral("Portainer hat das Update abgelehnt (%1)").arg(status ? QString::number(status) : reply->errorString());
                }
                else
                    m_updateError.clear();   // Portainer holt das Image und startet den Container neu
                broadcast("project", "system.update", updateState());
            });
            return updateState();
        }
        if (mode == "service")
        {
            // läuft als root-Dienst (Installationsskript), startet LightDeck danach neu; erlaubt per polkit-Regel
            if (!QProcess::startDetached("systemctl", { "start", "--no-block", "lightdeck-update.service" }))
                return fail("failed", "Update-Dienst konnte nicht gestartet werden");
            m_updateRunning = true;
            broadcast("project", "system.update", updateState());
            return updateState();
        }
        if (mode == "download")
            return fail("invalid", "Unter Windows den neuen Installer herunterladen und starten");
        return fail("invalid", "Auf diesem Gerät ist kein Update-Weg eingerichtet (siehe Anleitung)");
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}
