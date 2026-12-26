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

#include <QCoreApplication>
#include <QCryptographicHash>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QProcess>
#include <QRegularExpression>
#include <QSettings>
#include <QStandardPaths>
#include <QTemporaryDir>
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
 *   - Windows: Installer aus dem Release laden, SHA-256 prüfen (Datei .sha256 im selben Release), still starten
 *     (/S, gleicher Ordner, Smart Home wie installiert). Der Installer beendet LightDeck und startet es danach neu.
 *     Fehlt TLS (alte Installation), bleibt der Link zum Installer.
 * LDC_UPDATE_BASE ersetzt die Release-Adresse für die Prüfung (Tests, liest nur build.json).
 * Den Installer gibt es nur von der festen GitHub-Adresse; Ausnahme für die Windows-CI: LDC_UPDATE_TEST=1 und
 * LDC_UPDATE_TEST_BASE auf 127.0.0.1.
 */
static const char *kDefaultRepo = "plexilp/LightDeckConsole";
static const char *kInstallerName = "LightDeck-Console-Windows.exe";
static const qint64 kInstallerMaxSize = 200 * 1024 * 1024;

/** Test-Release der CI (nur mit LDC_UPDATE_TEST=1 und nur auf 127.0.0.1), sonst leer */
static QString installerTestBase()
{
    const QString base = qEnvironmentVariable("LDC_UPDATE_TEST_BASE");
    const QUrl url(base);
    if (qEnvironmentVariable("LDC_UPDATE_TEST") != "1" || url.host() != "127.0.0.1"
        || (url.scheme() != "http" && url.scheme() != "https") || !url.userInfo().isEmpty())
        return QString();
    return base;
}

/** Weiterleitungen beim Laden des Installers: nur HTTPS zu GitHub (Release-Dateien liegen auf githubusercontent.com) */
static bool installerRedirectAllowed(const QUrl &url)
{
    static const QStringList hosts{ "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com" };
    return url.scheme() == "https" && hosts.contains(url.host().toLower()) && url.userInfo().isEmpty();
}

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
    // direkt installieren; ohne TLS-Unterstützung (alte Installation) nur der Download von Hand
    return QSslSocket::supportsSsl() || !installerTestBase().isEmpty() ? QStringLiteral("installer") : QStringLiteral("download");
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
    if (!m_updatePhase.isEmpty())
        o.insert("progress", QJsonObject{ { "phase", m_updatePhase }, { "percent", m_updatePercent } });
    if (updateMode() == "download" || updateMode() == "installer")   // Installer von Hand als Rückfall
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
        auto resetLater = [this]() { QTimer::singleShot(10 * 60 * 1000, this, [this]() { m_updateRunning = false; }); };
        if (mode == "webhook")
        {
            resetLater();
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
            resetLater();
            m_updateRunning = true;
            broadcast("project", "system.update", updateState());
            return updateState();
        }
        if (mode == "installer")
        {
            if (buildInfo().value("channel").toString() == "dev")
                return fail("invalid", "Diese Fassung ist selbst gebaut, Updates kommen über Git");
            runInstallerUpdate();
            return updateState();
        }
        if (mode == "download")
            return fail("invalid", "Unter Windows den neuen Installer herunterladen und starten");
        return fail("invalid", "Auf diesem Gerät ist kein Update-Weg eingerichtet (siehe Anleitung)");
    }
    return fail("unknown", "Unbekannte Methode: " + method);
}

/*********************************************************************
 * Windows: Installer laden, prüfen und starten
 *********************************************************************/

void LdcApi::updateFailed(const QString &msg)
{
    qWarning().noquote() << "[LightDeck] Update:" << msg;
    m_updateRunning = false;
    m_updatePhase.clear();
    m_updatePercent = -1;
    m_updateError = msg;
    broadcast("project", "system.update", updateState());
}

/** GET mit festen Regeln: Zeitlimit, Weiterleitung nur zu GitHub über HTTPS */
static QNetworkReply *installerGet(QNetworkAccessManager *net, const QUrl &url)
{
    QNetworkRequest req(url);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::UserVerifiedRedirectPolicy);
    req.setMaximumRedirectsAllowed(5);
    req.setTransferTimeout(60000);
    req.setHeader(QNetworkRequest::UserAgentHeader, "LightDeck-Console");
    QNetworkReply *reply = net->get(req);
    QObject::connect(reply, &QNetworkReply::redirected, reply, [reply](const QUrl &to)
    {
        if (installerRedirectAllowed(to))
            emit reply->redirectAllowed();
        else
            reply->abort();
    });
    // auch bei stetig tröpfelnden Daten nicht ewig warten
    QTimer::singleShot(15 * 60 * 1000, reply, [reply]() { reply->abort(); });
    return reply;
}

void LdcApi::runInstallerUpdate()
{
    const QString channel = buildInfo().value("channel").toString() == "stabil" ? "stabil" : "entwicklungsstand";
    const QString test = installerTestBase();
    const QUrl base(test.isEmpty() ? QStringLiteral("https://github.com/%1/releases/download/%2/").arg(kDefaultRepo, channel)
                                   : test + "/" + channel + "/");
    if (m_net == nullptr)
        m_net = new QNetworkAccessManager(this);
    m_updateRunning = true;
    m_updateError.clear();
    m_updatePhase = "download";
    m_updatePercent = 0;
    broadcast("project", "system.update", updateState());

    // erst die erwartete Prüfsumme (klein), dann den Installer
    QNetworkReply *reply = installerGet(m_net, base.resolved(QUrl(QString(kInstallerName) + ".sha256")));
    connect(reply, &QNetworkReply::finished, this, [this, reply, base]()
    {
        reply->deleteLater();
        const QByteArray body = reply->read(4096);
        const QRegularExpressionMatch m = QRegularExpression("^\\s*([0-9a-fA-F]{64})(\\s|$)").match(QString::fromLatin1(body));
        if (reply->error() != QNetworkReply::NoError || !m.hasMatch())
            return updateFailed(QStringLiteral("Prüfsumme des Installers nicht gefunden (%1)").arg(reply->errorString()));
        downloadInstaller(base, m.captured(1).toLower().toLatin1());
    });
}

void LdcApi::downloadInstaller(const QUrl &base, const QByteArray &sha256)
{
    // eigener Ordner mit zufälligem Namen im Temp-Ordner des Benutzers; Reste früherer Updates vorher entfernen
    const QString tempRoot = QStandardPaths::writableLocation(QStandardPaths::TempLocation);
    for (const QString &old : QDir(tempRoot).entryList({ "lightdeck-update-*" }, QDir::Dirs | QDir::NoDotAndDotDot))
        QDir(QDir(tempRoot).filePath(old)).removeRecursively();
    QTemporaryDir dir(QDir(tempRoot).filePath("lightdeck-update-XXXXXX"));
    dir.setAutoRemove(false);
    QFile *out = new QFile(dir.filePath(kInstallerName), this);
    if (!dir.isValid() || !out->open(QIODevice::WriteOnly | QIODevice::NewOnly))
    {
        delete out;
        return updateFailed(QStringLiteral("Kein Platz für den Installer im Temp-Ordner (%1)").arg(tempRoot));
    }
    const QString dirPath = dir.path();
    QNetworkReply *reply = installerGet(m_net, base.resolved(QUrl(kInstallerName)));
    connect(reply, &QNetworkReply::readyRead, out, [reply, out]()
    {
        if (out->size() + reply->bytesAvailable() > kInstallerMaxSize || out->write(reply->readAll()) < 0)
            reply->abort();
    });
    connect(reply, &QNetworkReply::downloadProgress, this, [this, reply](qint64 got, qint64 total)
    {
        if (total > kInstallerMaxSize)
            return reply->abort();
        const int pc = total > 0 ? int(got * 100 / total) : 0;
        if (pc != m_updatePercent && m_updatePhase == "download")
        {
            m_updatePercent = pc;
            broadcast("project", "system.update", updateState());
        }
    });
    connect(reply, &QNetworkReply::finished, this, [this, reply, out, dirPath, sha256]()
    {
        reply->deleteLater();
        if (reply->isOpen() && reply->bytesAvailable() && out->size() + reply->bytesAvailable() <= kInstallerMaxSize)
            out->write(reply->readAll());
        const QString file = out->fileName();
        const bool tooBig = out->size() >= kInstallerMaxSize;
        out->close();
        out->deleteLater();
        if (reply->error() != QNetworkReply::NoError || tooBig)
        {
            QDir(dirPath).removeRecursively();
            return updateFailed(QStringLiteral("Installer konnte nicht geladen werden (%1)")
                                    .arg(tooBig ? QStringLiteral("> 200 MB") : reply->errorString()));
        }
        m_updatePhase = "verify";
        m_updatePercent = -1;
        broadcast("project", "system.update", updateState());
        // kurz warten, damit die Ereignisse bei den Browsern ankommen; danach prüfen und sofort starten (kein Abstand
        // zwischen Prüfung und Start). Prüfsumme über die Datei auf der Platte, genau die wird gestartet.
        QTimer::singleShot(800, this, [this, file, dirPath, sha256]()
        {
            QFile f(file);
            QCryptographicHash hash(QCryptographicHash::Sha256);
            const bool ok = f.open(QIODevice::ReadOnly) && hash.addData(&f) && hash.result().toHex() == sha256;
            f.close();
            if (!ok)
            {
                QDir(dirPath).removeRecursively();
                return updateFailed(QStringLiteral("Prüfsumme des Installers stimmt nicht, die Datei wurde verworfen und nichts installiert. Bitte in einigen Minuten erneut versuchen (das Release wird evtl. gerade erneuert)."));
            }
            startInstaller(file);
        });
    });
}

void LdcApi::startInstaller(const QString &file)
{
    m_updatePhase = "install";
    m_updatePercent = -1;
    const QString appDir = QDir::toNativeSeparators(QCoreApplication::applicationDirPath());
    // Smart Home (Visual-C++-Laufzeit) so lassen, wie es installiert ist
    bool smartHome = QFile::exists(QDir(QCoreApplication::applicationDirPath()).filePath("vcruntime140.dll"));
#if defined(Q_OS_WIN)
    smartHome = smartHome || QSettings("HKEY_CURRENT_USER\\Software\\LightDeckConsole", QSettings::NativeFormat).value("SmartHome").toInt() == 1;
#endif
    qInfo().noquote() << "[LightDeck] Update: Installer" << file << "/D=" + appDir << "/SMARTHOME=" + QString::number(smartHome);
    broadcast("project", "system.update", updateState());
    // der Installer beendet LightDeck (dauert einige Sekunden, das Ereignis kommt vorher an) und startet es neu
#if defined(Q_OS_WIN)
    QProcess proc;
    proc.setProgram(file);
    // NSIS: /D= zuletzt und ohne Anführungszeichen (auch mit Leerzeichen im Pfad)
    proc.setNativeArguments(QStringLiteral("/S /SMARTHOME=%1 /D=%2").arg(smartHome ? 1 : 0).arg(appDir));
    proc.setWorkingDirectory(QFileInfo(file).absolutePath());
    if (proc.startDetached())
    {
        // läuft LightDeck nach 10 Minuten noch, ist der Installer gescheitert: erneut versuchen erlauben
        QTimer::singleShot(10 * 60 * 1000, this, [this]()
        {
            if (m_updatePhase == "install")
                updateFailed(QStringLiteral("Der Installer hat LightDeck nicht aktualisiert, bitte den Installer von Hand herunterladen und starten"));
        });
        return;
    }
#else
    Q_UNUSED(appDir)
    Q_UNUSED(smartHome)
#endif
    QDir(QFileInfo(file).absolutePath()).removeRecursively();
    updateFailed(QStringLiteral("Installer konnte nicht gestartet werden, bitte den Installer von Hand herunterladen und starten"));
}
