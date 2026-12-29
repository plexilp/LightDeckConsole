/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi.h – Web-API v2 (JSON über WebSocket /api/v2)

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

#ifndef LDCAPI_H
#define LDCAPI_H

#include <QObject>
#include <atomic>
#include <QHash>
#include <QSet>
#include <QTimer>
#include <QDateTime>
#include <QElapsedTimer>
#include <QPointer>
#include <QVector>
#include <QJsonObject>
#include <QJsonValue>
#include <QJsonArray>
#include <QByteArray>

#include "ldcauth.h"
#include "ldclog.h"
#include "ldchistory.h"
#include "scenevalue.h"
#include "qlcpoint.h"
#include "grouphead.h"
class ChannelModifier;
#include "audiocapture.h"

class Doc;
class OutputPatch;
class Function;
class Scene;
class Show;
class AudioCapture;
class Script;
class Chaser;
class Fixture;
class QLCFixtureDef;
class LdcLevels;
class RGBMatrix;
class EFX;
class VirtualConsole;
class SimpleDesk;
class QHttpConnection;
class QHttpResponse;
class QHttpRequest;
class QUrl;
class LdcMcp;
class LdcHttps;
class LdcRemote;

/**
 * API v2 von LightDeck Console (siehe lightdeck/KONZEPT.md, Abschnitt 4.2).
 *
 * Nachrichten (JSON, je WebSocket-Nachricht ein Objekt):
 *   Anfrage:  { "id": 1, "method": "function.list", "params": { … } }
 *   Antwort:  { "id": 1, "result": … }  bzw.  { "id": 1, "error": { "code": "…", "message": "…" } }
 *   Ereignis: { "event": "function.state", "data": { … } }   (nur für abonnierte Themen, siehe "subscribe")
 *
 * Alle Zugriffe auf die Engine laufen im Hauptthread. Universe-Werte kommen aus dem MasterTimer-Thread
 * (Signal universeWritten) und werden per QueuedConnection übernommen, gebündelt und je Client gedrosselt
 * (nur Änderungen, höchstens ca. 30 Mal pro Sekunde).
 */
class LdcApi : public QObject
{
    Q_OBJECT

public:
    /** Rollen (Konzept 4.3), siehe LdcAuth */
    using Role = LdcAuth::Role;
    static constexpr Role Nobody = LdcAuth::Nobody;
    static constexpr Role Guest = LdcAuth::Guest;
    static constexpr Role Operator = LdcAuth::Operator;
    static constexpr Role Technician = LdcAuth::Technician;
    static constexpr Role Admin = LdcAuth::Admin;

    LdcApi(Doc *doc, VirtualConsole *vc, SimpleDesk *sd, QObject *parent = nullptr);
    ~LdcApi();

    static QString apiVersion();

    /** Rolle aus der Benutzerstufe der alten QLC+-Web-Anmeldung (-wa) */
    static Role roleForLevel(int level);

    /** Anmeldung von LightDeck Console (nullptr, wenn die alte QLC+-Anmeldung mit -wa aktiv ist) */
    void setAuth(LdcAuth *auth);

    void addConnection(QHttpConnection *conn, const LdcAuth::Identity &identity, const QString &remoteAddr,
                       const QString &userAgent = QString());
    bool hasConnection(QHttpConnection *conn) const;
    void removeConnection(QHttpConnection *conn);
    void handleMessage(QHttpConnection *conn, const QString &data);

    /** Weboberfläche /app/… ausliefern (Ordner lightdeck aus den QLC+-Web-Dateien, zum Entwickeln LDC_WEB_DIR) */
    /** Datei der Oberfläche; mit req: Prüfwert (ETag, Antwort 304) und komprimiert (deflate), wenn der Browser es kann */
    bool serveAppFile(QHttpResponse *resp, const QString &reqUrl, const QHttpRequest *req = nullptr) const;
    /** POST /api/v2/media (Audio/Video hochladen); false = nicht zuständig (ldcapi_media.cpp) */
    bool handleMediaHttp(QHttpRequest *req, QHttpResponse *resp, const LdcAuth::Identity &who);
    /** GET /api/v2/backup (herunterladen) und POST /api/v2/backup/restore (einspielen), nur Admin; ldcapi_backup.cpp */
    bool handleBackupHttp(QHttpRequest *req, QHttpResponse *resp, const LdcAuth::Identity &who);
    /** GET /api/v2/present?key=…&song=…&slide=… (Präsentationsprogramme melden Lied/Folie; ldcapi_present.cpp) */
    bool handlePresentHttp(QHttpRequest *req, QHttpResponse *resp);
    /** GET /api/v2/template/<Zufall> – geteilte Vorlage herunterladen (30 Minuten, ohne Anmeldung; ldcapi_template.cpp) */
    bool handleTemplateHttp(QHttpRequest *req, QHttpResponse *resp);
    static QString appDirectory();

    /** LightDeck Console: MCP-Schnittstelle (ldcmcp.cpp) – Methoden mcp.* der API v2 gehen dorthin */
    void setMcp(LdcMcp *mcp) { m_mcp = mcp; }
    void setHttps(LdcHttps *https) { m_https = https; }   ///< LightDeck Console: eingebautes HTTPS (ldchttps.cpp)
    void setRemote(LdcRemote *remote) { m_remote = remote; }   ///< LightDeck Console: Redner-Fernbedienung (ldcremote.cpp)
    /** interner Aufruf einer Methode mit gegebener Rolle (für MCP): gleiche Logik und Rechteprüfung wie über den WebSocket */
    QJsonValue callInternal(Role role, const QString &user, const QString &method, const QJsonObject &params,
                            QString &errCode, QString &errMsg);
    /** LightDeck Console (MCP): Ereignis an alle Clients mit diesem Thema (z. B. "project", "mcp.change") */
    void notify(const QString &topic, const QString &event, const QJsonValue &data) const { broadcast(topic, event, data); }
    /** LightDeck Console (MCP): wie viele Geräte ein Thema abonniert haben */
    int subscribers(const QString &topic) const
    {
        int n = 0;
        for (auto it = m_clients.constBegin(); it != m_clients.constEnd(); ++it)
            n += it.value().topics.contains(topic) ? 1 : 0;
        return n;
    }
    /** LightDeck Console (MCP): Sicherung wie „Jetzt sichern“ mit eigener Art (Dateiname <prefix>-<Zeit>.json); leer = Fehler */
    QString createBackup(const QString &prefix) { return writeBackupFile(prefix, false); }
    /** LightDeck Console (MCP): gibt es die Sicherung noch? */
    bool backupExists(const QString &name) const;
    /** Eintrag im Protokoll für Admins (system.log) */
    void addLog(const QString &user, const QString &role, const QString &ip, const QString &action,
                const QString &detail, const QString &error = QString());

signals:
    /** Projekt als QLC+-XML anfordern (direkt verbunden; der Empfänger füllt xml, leer = Fehler) */
    void requestProjectXml(QByteArray &xml);
    /** Projekt speichern (direkt verbunden; leerer Pfad = aktuelle Projektdatei). ok = Ergebnis, path = gespeicherte Datei */
    void requestProjectSave(QString &path, bool &ok);
    /** Projekt aus QLC+-XML laden (ersetzt das laufende Projekt; Ergebnis kommt als Ereignis project.state) */
    void requestProjectLoad(const QByteArray &xml);
    /** Aktion über die Manager der QLC+-Oberfläche (direkt verbunden), z. B. "function.create", "function.delete",
     *  "function.rename". Ergebnis in result, bei Fehler result["error"] */
    void requestAppAction(const QString &op, const QVariantMap &args, QVariantMap &result);

private slots:
    void slotAudioData(double *spectrum, int size, double maxMagnitude, quint32 power);
    void slotShowTime(quint32 ms);
    void slotShowFinished();
    void slotInputValue(quint32 universe, quint32 channel, uchar value, const QString &key);
    void slotFunctionStarted(quint32 id);
    void slotFunctionStopped(quint32 id);
    void slotFunctionListChanged();
    void slotBlackoutChanged(bool state);
    void slotGrandMasterChanged(uchar value);
    void slotUniverseWritten(quint32 index, const QByteArray &data);
    void slotUniverseListChanged(quint32 index);
    void slotFlushUniverses();
    void slotDocModified(bool state);
    void slotDocLoaded();
    void continueAutostartProject();
    void slotChaserStepChanged(int index);
    void slotFunctionChanged(quint32 id);
    void slotFixtureChanged(quint32 id);
    // Doc-Signale (über SIGNAL()/SLOT() verbunden, siehe Konstruktor)
    void slotDocFunctionAdded(quint32 id);
    void slotDocFunctionRemoved(quint32 id);
    void slotDocCleared();
    void slotDocClearing();
    void slotDocFixtureAdded(quint32 id);
    void slotDocFixtureRemoved(quint32 id);
    void slotDocGroupsChanged();
    void slotDocPalettesChanged();
    void slotSmartHomeChanged();   ///< LightDeck Console: Plugin „Smart Home“ meldet einen neuen Zustand

private:
    struct Client
    {
        Role role = Guest;
        QString user;                          ///< angemeldetes Konto bzw. "pin:<rolle>"
        QString token;                         ///< Sitzung (für auth.logout)
        QString remoteAddr;                    ///< für die Begrenzung von Fehlversuchen
        QSet<QString> topics;                  ///< abonnierte Themen
        QHash<quint32, QByteArray> sent;       ///< zuletzt gesendete Universe-Werte (für Unterschiede)
        bool base64 = false;                   ///< ganze Universes als Base64 statt Zahlenliste (subscribe "encoding")
        QDateTime since = QDateTime::currentDateTimeUtc();   ///< verbunden seit (system.clients)
        QString device;                        ///< grob aus dem Browser-Kennzeichen, z. B. „iPad“ (Verlauf)
    };
    // LightDeck Console: Änderungs-Verlauf (ldcapi_history.cpp, ldchistory.cpp)
    struct HistoryBefore
    {
        bool tracked = false;
        QString name, area, project;
        QJsonValue extraOld;
    };
    LdcHistory m_history;
    static bool historyTracked(const QString &method);
    static QString deviceFromUserAgent(const QString &ua);
    HistoryBefore historyBefore(const QString &method, const QJsonObject &params);
    void historyRecord(const Client &c, const QString &method, const QJsonObject &params, const QJsonValue &result,
                       const HistoryBefore &b);
    QJsonValue dispatchHistory(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    // LightDeck Console: Projekt-Vorlagen (ldcapi_template.cpp)
    struct TemplateShare
    {
        QByteArray zip;
        QString name;
        QDateTime expires;
    };
    QHash<QByteArray, TemplateShare> m_templateShares;   ///< SHA-256 des Link-Zufalls → Datei
    QByteArray templateSanitize(const QByteArray &xml, QJsonObject &removed) const;
    /** Dateipfade (<Filename>, <Source>) aus fremden Projekten entschärfen (Netzwerkpfade, Gerätedateien, ..) – ldcapi_template.cpp */
    static void neutralizeFilePaths(QByteArray &xml, bool baseNameOnly);
    QJsonValue dispatchTemplate(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);

    QJsonValue dispatch(Client &client, const QString &method, const QJsonObject &params,
                        QString &errCode, QString &errMsg);
    Role requiredRole(const QString &method) const;
    /** Bediener-Modus (Projekt "operatorMode", ldcapi_operator.cpp): darf die Rolle Bediener diese Methode mit diesen Parametern?
     *  false = nur freigegebene Funktionen und Abläufe, Blackout, Alles aus, Notfall (errMsg sagt warum) */
    bool operatorAllowed(Role role, const QString &method, const QJsonObject &params, QString &errMsg) const;
public:
    /** Bediener-Modus aktiv (Freigaben eingeschaltet) – dann keine alte Oberfläche/API v1 für Bediener (webaccess-qml.cpp) */
    bool operatorRestricted() const;
private:
    QStringList methodNames() const;

    void send(QHttpConnection *conn, const QJsonObject &obj) const;
    void broadcast(const QString &topic, const QString &event, const QJsonValue &data) const;
    void sendUniverse(QHttpConnection *conn, Client &client, quint32 index, bool full);

    QJsonObject engineState() const;
    static QJsonArray overrideValuesJson(const QList<SceneValue> &values);
    QJsonObject functionJson(const Function *f) const;
    void setFunctionIntensity(Function *f, qreal value);
    QList<SceneValue> sequenceStepValues(Scene *bound, const QJsonObject &step) const;
    QJsonObject cueJson(Chaser *ch, bool withSteps) const;
    void watchChaser(Function *f);
    QJsonObject sceneJson(const Function *f) const;
    bool checkRev(const QJsonObject &params, quint32 id, QString &errCode, QString &errMsg) const;
    QJsonValue dispatchMatrix(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonObject matrixJson(RGBMatrix *m) const;
    QJsonValue matrixPreview(RGBMatrix *m, const QJsonObject &params);   ///< Vorschau-Bilder (ldcapi_matrixpreview.cpp)
    QJsonValue dispatchEfx(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonObject efxJson(EFX *e) const;
    QJsonValue dispatchCollection(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonValue dispatchPalette(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonValue dispatchBackup(Client &client, const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    /** Sicherung einspielen (system.restore, POST /api/v2/backup/restore) */
    QJsonValue restoreBackup(Client &client, const QJsonObject &b, bool overwrite, QString &errCode, QString &errMsg);
    // LightDeck Console: Geräte-Bibliothek – Lieder auf dem Pult, Gerätetypen aus Projektdateien (ldcapi_devlibrary.cpp)
    QJsonValue dispatchDevLibrary(Client &client, const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    static QString librarySongsDir();
    QJsonArray librarySongsBackup();                                            ///< für system.backup
    QJsonObject librarySongsRestore(const QJsonArray &list, bool overwrite);   ///< für system.restore
    /** Gerät ersetzen (anderer Gerätetyp, Szenen umgerechnet) und rückgängig machen – ldcapi_replace.cpp */
    QJsonValue dispatchReplace(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    /** Lampen duplizieren (fixture.duplicate) und in den „Vorrat“ legen (fixture.pool) – ldcapi_pool.cpp */
    QJsonValue dispatchPool(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    int poolUniverse() const;          ///< Universe „Vorrat“ (0-basiert), -1 = keins
    int ensurePoolUniverse();          ///< Vorrat suchen oder anlegen (ohne Ausgang), -1 = Fehler
    quint32 poolUsed(int pool) const;  ///< belegte Kanäle im Vorrat
    void packPool();                   ///< Adressen im Vorrat lückenlos ab 1
    QJsonValue dispatchLibrary(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonValue renameDefinition(const QJsonObject &params, QString &errCode, QString &errMsg);   ///< library.definition.rename – ldcapi_defrename.cpp
    QJsonValue dispatchKeypad(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);   ///< Numpad exklusiv
    QJsonValue dispatchUiDefaults(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);   ///< Aussehen-Vorgabe – ldcapi_uidefaults.cpp
    QJsonValue dispatchPatterns(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);   ///< gemalte RGB-Muster
    QJsonArray fixImportModes(QByteArray &xml, const QHash<QString, QString> &embedded);   ///< Hochladen: gleichwertige Modi zuordnen
    bool addModeFromImport(QLCFixtureDef *def, const QString &importXml, const QString &modeName, const QString &newName = QString());
    QString installImportCopy(const QString &importXml, const QString &manufacturer, const QString &model, const QString &suffix = QStringLiteral("aus Projekt"));
    /** Projekt zusammenführen: Teile einer anderen .qxw übernehmen – ldcapi_merge.cpp */
    QJsonValue dispatchMerge(const QString &method, const QJsonObject &params, bool mayInstall, QString &errCode, QString &errMsg);
    QHash<QString, QString> embeddedFixtureDefs(QByteArray &xml, QJsonArray *installed, const QSet<QString> *only = nullptr);   ///< <LightDeckFixtureDefs> lesen/installieren
    void insertFixtureDefs(QByteArray &xml, const QList<Fixture *> &fixtures, int &count) const;   ///< eigene Gerätetypen als <LightDeckFixtureDefs> anhängen
    QJsonValue exportSubset(const QJsonObject &params, QString &errCode, QString &errMsg);   ///< project.export.subset (Lied-Export)
    QJsonValue mergeUploadedDef(const QJsonObject &params, QString &errCode, QString &errMsg);   ///< hochgeladene .qxf: neu anlegen oder fehlende Modi ergänzen
    QString d4ToQxf(const QString &d4, QString &error) const;   ///< Avolites .d4 → .qxf-XML (leer = Fehler)
    QHash<QString, QString> m_defUndo;   ///< „Hersteller\nModell“ → XML vor der letzten Änderung (library.definition.undo)
    struct ReplaceUndo
    {
        QString manufacturer, model, mode;
        int genericChannels = 0;   ///< > 0: Generic Dimmer mit so vielen Kanälen
        quint32 address = 0;
        QHash<quint32, QList<SceneValue>> scenes;              ///< Szene → Werte dieser Lampe
        QHash<quint32, QList<QList<SceneValue>>> steps;        ///< Sequenz → je Schritt die Werte dieser Lampe
        QHash<quint32, QList<QPair<QLCPoint, GroupHead>>> groups;
        QHash<int, int> identity;
        QHash<int, bool> canFade;
        QHash<int, ChannelModifier *> modifiers;
        QList<int> forcedHTP, forcedLTP;
    };
    QHash<quint32, ReplaceUndo> m_replaceUndo;   ///< Gerät → Stand vor dem letzten Ersetzen
    QList<QLCFixtureDef *> m_retiredDefs;        ///< beim Ersetzen abgelöste Generic-Definitionen (nicht löschen, s. ldcapi_replace.cpp)
    QJsonValue dispatchShow(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonObject showJson(Show *show) const;
    // Show abspielen (ldcapi_showplay.cpp): ab Stelle, Pause, Springen, Schleife A–B, Ereignis show.state
    QJsonValue dispatchShowPlay(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonObject showState(Show *show) const;
    void showStateLater(quint32 id);
    void showRestart(Show *show, quint32 at, bool paused);
    void showTimeTick(quint32 id, quint32 ms);
    void showStoppedByEngine(quint32 id);
    // S3 – Abspielen: aktuelle Show (für Tasten ohne Show-ID), Marker, Show als Schritt im Ablauf
    Show *currentShow() const;
    quint32 showPosition(Show *show) const;
    QJsonArray showMarkers(quint32 id) const;
    bool showInputAction(const QString &action, qint64 fid, QString &method, QJsonObject &params) const;
    bool showStepAuto(quint32 chaserId, quint32 fid) const;
    void showStepAutoStore(quint32 chaserId, const QJsonArray &steps);
    void showAutoContinue(quint32 id);
    quint32 m_showLast = 0xFFFFFFFFu;                       ///< zuletzt gestartete Show (Tasten ohne Show-ID)
    QHash<quint32, quint32> m_showNextAt;                 ///< Show-ID → nächster Wechsel (ms): dann sofort show.state
    QHash<quint32, QPair<quint32, quint32>> m_showLoop;   ///< Show-ID → Schleife (von, bis) in ms
    QHash<quint32, quint32> m_showSeek;                   ///< Show-ID → Position, angesprungen während Pause
    QSet<quint32> m_showStopRequested;                    ///< Show wurde absichtlich gestoppt (Schleife nicht neu starten)
    QSet<quint32> m_showStatePending;                     ///< show.state gebündelt je Hauptschleifen-Durchlauf
    QHash<quint32, qint64> m_showStateSent;               ///< Show-ID → Zeitpunkt des letzten Abgleichs (ms)
    QJsonValue dispatchMedia(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonValue dispatchScript(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonObject scriptJson(Script *sc) const;
    mutable QHash<quint32, QPair<QString, QJsonArray>> m_scriptCheck;   ///< Skript-ID → (Inhalt, Fehler)
    QJsonValue dispatchIo(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonValue dispatchProject(Client &client, const QString &method, const QJsonObject &params,
                               QString &errCode, QString &errMsg);
    static QString projectsDir();
    QString currentProjectPath();
    QJsonValue dispatchPatch(Client &client, const QString &method, const QJsonObject &params,
                             QString &errCode, QString &errMsg);
    /** belegte Kanäle prüfen: Liste der Geräte, die sich mit [address, address+channels) in universe überschneiden */
    QJsonArray addressConflicts(quint32 universe, quint32 address, quint32 channels, quint32 ignoreFixture) const;
    QJsonObject fixtureJson(const Fixture *fx) const;
    QJsonValue dispatchEdit(Client &client, const QString &method, const QJsonObject &params,
                            QString &errCode, QString &errMsg);
    QJsonObject projectInfo() const;
    QByteArray currentUniverse(quint32 index) const;

    static QString roleName(Role role) { return LdcAuth::roleName(role); }
    /** verbundene Geräte (system.clients) und angemeldete Sitzungen (auth.sessions.*) – ldcapi_sessions.cpp */
    QJsonValue dispatchSessions(Client &client, const QString &method, const QJsonObject &params,
                                QString &errCode, QString &errMsg);
    QJsonValue dispatchAuth(Client &client, const QString &method, const QJsonObject &params,
                            QString &errCode, QString &errMsg);

private:
    Doc *m_doc;
    VirtualConsole *m_vc;
    SimpleDesk *m_sd;
    /** Startzeit des Servers (im Ereignis hello) – die App erkennt daran einen Neustart, z. B. nach einem Update */
    const qint64 m_startedMs = QDateTime::currentMSecsSinceEpoch();
    /** Universes (ab 0), in denen das Mischpult der QLC+-Oberfläche (Simple Desk) gerade Kanäle setzt */
    QList<int> simpleDeskUniverses() const;
    LdcAuth *m_auth = nullptr;
    LdcMcp *m_mcp = nullptr;               ///< LightDeck Console: MCP (ldcmcp.cpp)
    LdcHttps *m_https = nullptr;           ///< LightDeck Console: eingebautes HTTPS (ldchttps.cpp)
    LdcRemote *m_remote = nullptr;         ///< LightDeck Console: Redner-Fernbedienung (ldcremote.cpp)
    LdcLevels *m_levels = nullptr;
    LdcLog m_log;                          ///< Protokoll für Admins (system.log)
    bool logged(const QString &method) const;
    QString logDetail(const QString &method, const QJsonObject &params) const;
    QJsonArray m_algorithms;                   ///< Muster der RGB-Matrix (einmal ermittelt)           ///< Helligkeit von Lampen/Gruppen (engine.level.set)
    QHash<QHttpConnection *, Client> m_clients;
    QHash<quint32, QByteArray> m_universeLatest;
    QHash<quint32, qreal> m_intensity;         ///< Funktion → gesetzte Intensität
    QHash<quint32, quint32> m_rev;             ///< Funktion → Revision (steigt bei jeder Änderung, Konfliktschutz)
    QSet<quint32> m_changedPending;            ///< function.changed schon vorgemerkt
    QHash<quint32, quint32> m_fxRev;           ///< Gerät → Revision
    QSet<quint32> m_fxChangedPending;          ///< fixture.changed schon vorgemerkt
    QSet<quint32> m_universeDirty;
    QTimer m_flushTimer;
    // Autospeichern (Phase 5): Minuten (0 = aus), seit wann ungespeichert, letztes Autospeichern
    QTimer m_autosaveTimer;
    int m_autosaveMinutes = 5;
    int m_dirtyTicks = 0;                  ///< Takte (je 1 Minute) mit ungespeicherten Änderungen
    QDateTime m_lastAutosave;
    void autosaveTick();
    // Autospeichern „bei jeder Änderung“ (ldcapi_autosave.cpp): Modus off/change/minutes, Ruhezeit und Höchstabstand
    QString m_autosaveMode = QStringLiteral("change");
    QTimer m_autosaveQuiet;                ///< einige Sekunden nach der letzten Änderung
    QTimer m_autosaveMax;                  ///< spätestens nach dieser Zeit bei Dauer-Änderungen
    QDateTime m_lastSaved;                 ///< letztes Speichern (von Hand oder automatisch)
    QString m_lastSaveKind;                ///< "manual" oder "auto"
    void initChangeAutosave();
    void autosaveChanged();                ///< Dokument geändert: Zeitgeber für „bei jeder Änderung“ stellen
    bool autosaveNow();                    ///< benanntes Projekt jetzt als Autosave-Version speichern
    /** vorigen Stand der Projektdatei als Version aufheben (gekennzeichnet nach der Art, wie er gespeichert wurde), Grenzen einhalten */
    static QString keepProjectVersion(const QString &projectsPath, const QString &name, const QString &path, const QString &newKind);
    static QJsonArray projectVersions(const QString &projectsPath, const QString &name);
    /** LightDeck Console: automatische Sicherung (je Minute geprüft, schreibt nach Intervall und nur bei Änderungen) */
    void autoBackupTick();
    QString backupsDir() const;
    /** Sicherung als JSON (wie system.backup) samt gerade geöffnetem Projekt ("current") */
    QJsonObject backupJson(bool withCurrent);
    /** schreibt eine Sicherung in backupsDir (Präfix „auto“ oder „manuell“), räumt alte auf; leer = nichts zu tun */
    QString writeBackupFile(const QString &prefix, bool onlyIfChanged);
    // Zeitpläne (ldcapi_schedule.cpp)
    QTimer m_scheduleTimer;
    QHash<QString, QDate> m_scheduleFired;   ///< Zeitplan-ID → Tag, an dem er zuletzt ausgeführt wurde
    void scheduleTick();
    // externe Eingänge (ldcapi_input.cpp)
    QHash<quint32, quint32> m_showTime;       ///< Show-ID → aktuelle Zeitposition (ms)
    QHash<QString, int> m_inputLast;          ///< "Universe:Kanal" → letzter Wert (für Drücken/Loslassen)
    void handleInput(int universe, int channel, int value, const QString &via = QString());
    // Eingangs-Protokoll (ldcapi_inputlog.cpp): letzte Signale mit dem, was sie ausgelöst haben
    struct InputLogEntry
    {
        quint64 seq = 0;
        qint64 ms = 0;
        int universe = 0, channel = 0, value = 0;
        QString via;              ///< "test" = über input.simulate (▶ ausprobieren)
        bool mapped = false;      ///< eine Zuordnung passt (auch wenn z. B. beim Loslassen nichts passiert)
        QJsonArray actions;       ///< ausgelöst: [{ action, function?, error? }]
    };
    QList<InputLogEntry> m_inputLog;
    quint64 m_inputLogSeq = 0;
    QJsonArray m_inputLogPending;             ///< noch nicht gesendet (gebündelt, nur an Abonnenten von "inputlog")
    bool m_inputLogQueued = false;
    void logInput(int universe, int channel, int value, const QString &via, bool mapped, const QJsonArray &actions);
    QJsonObject inputLogJson(const InputLogEntry &e) const;
    QJsonValue dispatchInputLog(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    // Notfall-Looks (ldcapi_emergency.cpp): project.extra "emergency" = [{ function, name }], höchstens 4
    QJsonValue dispatchEmergency(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QHash<QString, int> m_feedbackLast;       ///< "Universe:Kanal" → zuletzt gesendete Rückmeldung
    void sendInputFeedback();
    // Numpad/Tastatur exklusiv für LightDeck (ldcapi_keypad.cpp): Tasten kommen als Eingang „Universe 0“, Kanal = Tastencode
    QTimer m_keypadTimer;
    int m_keypadFd = -1;
    QString m_keypadPath, m_keypadName, m_keypadError;
    QPointer<QObject> m_keypadNotifier;
    void keypadTick();
    QJsonValue dispatchChgroups(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);   ///< Kanalgruppen
    // Mehrere Ausgänge je Universe, Pause/Blackout je Ausgang, Rückmeldung (ldcapi_outputs.cpp)
    QJsonValue dispatchOutputs(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QJsonObject outputJson(const OutputPatch *op, int index) const;
    QJsonValue feedbackJson(quint32 universe) const;
    QJsonArray feedbackCandidates(quint32 universe) const;
    bool outputTaken(quint32 universe, const QString &plugin, quint32 line, int exceptIndex) const;
    bool applyAutoFeedback(quint32 universe);
    // Begleitdatei <Projekt>.lightdeck.json (ldcapi_companion.cpp)
    QJsonObject m_companionOffer;
    bool m_companionSkipNext = false;   ///< nach „Version öffnen“ keine Begleitdatei anbieten
    static QString companionPath(const QString &qxwPath);
    void stampProjectMeta();
    QJsonObject companionData() const;
    bool writeCompanion(const QString &qxwPath);
    QJsonObject checkCompanion(const QString &qxwPath, QJsonObject *companionOut);
    void updateCompanionOffer();
    QJsonValue dispatchCompanion(const QString &method, const QJsonObject &params, bool admin, QString &errCode, QString &errMsg);
    QJsonArray chgroupList() const;
    QJsonValue functionUsage(const QJsonObject &params, QString &errCode, QString &errMsg);   ///< function.usage (ldcapi_usage.cpp)
    void addSceneToLayouts(quint32 id, const QJsonObject &addTo);   ///< neue Szene als Kachel in Layouts (ldcapi_layouts.cpp)
    // Lieder mit Teilen bedienen (ldcapi_songs.cpp)
    struct SongCursor
    {
        QString song;                 ///< Lied-ID (project.extra "songs")
        bool running = false;
        int index = -1;               ///< Schritt im Lied-Ablauf
        quint32 service = 0xFFFFFFFF; ///< laufender Gottesdienst-Ablauf (Function::invalidId() = keiner)
        int serviceStep = -1;
    };
    QString m_songCurrent;                    ///< zuletzt gewähltes Lied (bleibt nach dem Stoppen angezeigt)
    QHash<quint32, int> m_songPending;        ///< Lied-Ablauf → Start-Schritt, bis der Gottesdienst-Ablauf ihn startet
    QHash<quint32, QPair<int, int>> m_songJump;
    QHash<quint32, QPair<int, int>> m_cueJump;  ///< Ablauf → (Ziel-Schritt, Schritt beim Befehl), bis QLC+ ihn im nächsten Takt ausführt
    int cueStepIndex(Chaser *ch, bool &running); ///< Lied-Ablauf → (Ziel-Schritt, Schritt beim Befehl), bis QLC+ den Sprung im nächsten Takt ausführt
    QByteArray m_songStateSent;
    bool m_songStateQueued = false;
    SongCursor songCursor();
    int songStepIndex(Chaser *ch);
    QJsonObject songStateJson(const SongCursor &c);
    void songStateLater();
    QJsonValue dispatchSongs(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    void keypadClose(const QString &error = QString());
    void keypadRead();
    QJsonArray keypadDevices() const;
    QJsonObject keypadState() const;
    // Licht nach Musik (ldcapi_audiotrigger.cpp)
    QPointer<AudioCapture> m_audioCapture;    ///< QLC+ kann die Aufnahme neu anlegen (Gerätewechsel)
    std::atomic<int> m_audioBands { 4 };   ///< wird im Aufnahme-Thread gelesen
    QVector<int> m_audioLevels;               ///< 0 = Lautstärke, dann Bänder (0–255)
    QElapsedTimer m_audioLevelsSent;
    QTimer *m_audioPreviewTimer = nullptr;     ///< beendet die Pegel-Vorschau nach 60 s
    qint64 m_audioPreviewUntil = 0;            ///< Pegel-Vorschau beim Einrichten (audio.input.preview) bis zu dieser Zeit (ms seit Epoch)
    void applyAudioTriggers();
    void applyGrandMasterMode();
    // Updates (ldcapi_update.cpp)
    class QNetworkAccessManager *m_net = nullptr;
    QJsonObject m_updateLatest;
    QString m_updateError;
    QDateTime m_updateChecked;
    bool m_updateChecking = false, m_updateRunning = false;
    QString m_updatePhase;                     ///< Windows-Installer: download, verify, install (leer = nichts läuft)
    int m_updatePercent = -1;
    QTimer m_updateTimer;
    void updateFailed(const QString &msg);
    void runInstallerUpdate();
    void downloadInstaller(const QUrl &base, const QByteArray &sha256);
    void startInstaller(const QString &file);
    QJsonObject buildInfo() const;
    QString updateMode() const;
    QJsonObject updateState() const;
    static QJsonObject tlsInfo();
    bool canQuit() const;
    void checkForUpdate();
    QJsonValue dispatchUpdate(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    void handleAudioLevels(const QVector<int> &levels, bool smooth);
    // Wartung und Warnungen (ldcapi_health.cpp)
    QTimer m_healthTimer;
    QElapsedTimer m_healthClock;
    QHash<QString, double> m_lampSeconds;      ///< Lampe (Hersteller|Modell|Name) → Sekunden an
    bool m_hoursDirty = false;
    int m_hoursSaveTicks = 0;
    QJsonArray m_healthWarnings;
    QString lampKey(const Fixture *fx) const;
    void loadLampHours();
    void saveLampHours();
    void healthTick();
    QJsonArray healthWarnings() const;
    QJsonValue dispatchHealth(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    // Revisionen für project.extra (Konfliktschutz beim Speichern von Layouts)
    quint64 m_extraSeq = 1, m_extraEpoch = 1;
    QHash<QString, quint64> m_extraKeyRev;
    quint64 extraRev(const QString &key) const { return qMax(m_extraEpoch, m_extraKeyRev.value(key, 0)); }
    // Präsentation und Planer (ldcapi_present.cpp)
    QTimer m_presentTimer;
    class QNetworkAccessManager *m_presentNet = nullptr;
    bool m_presentBusy = false, m_presentOpenlpV1 = false;
    QString m_presentSong, m_presentSlide;
    quint32 m_presentMood = 0xFFFFFFFF;
    QJsonObject m_presentState;
    // Paket 5: Lied-Teile folgen (KONZEPT-BEAMER.md) – Quellen in ldcpresentsrc.cpp, Zuordnung in js/core/presentmatch.js
    class LdcPresentSource *m_presentSrc = nullptr;
    class QJSEngine *m_presentJs = nullptr;
    QTimer m_presentQuiet;                     ///< Ruhe: Meldungen erst nach 300 ms ohne neue übernehmen
    QJsonObject m_presentPending, m_presentEvent;
    QString m_presentSig, m_presentItem, m_presentPauseItem;
    bool m_presentFollow = true, m_presentPaused = false, m_presentDriving = false;
    quint32 m_presentOther = 0xFFFFFFFF;       ///< von „Nicht-Lied“ gestartete Stimmung
    QList<qint64> m_presentActs, m_presentHits;  ///< Zeitpunkte: Schaltvorgänge, eingehende Meldungen (Zähler)
    struct PresentPeer
    {
        QList<qint64> hits, badKeys;
        qint64 blockUntil = 0;
    };
    QHash<QString, PresentPeer> m_presentPeers;   ///< Zähler je Absender (POST/GET /api/v2/present)
    QString m_presentRawSig;
    // Folien-Zuordnung (eine PowerPoint-Datei mit allen Liedern, js/core/slidemap.js): einfacher Modus „Neues Lied = nächster Schritt“
    bool m_presentBoundary = false;
    int m_presentSlideNo = -1;
    QString m_presentSlideFp;
    QList<qint64> m_presentNewFiles, m_presentSuggests;   ///< Zähler: neue Dateien vom Helfer, „Neu vorschlagen“
    bool presentSlideCache(const QString &fp);
    QJsonValue presentJs(const char *fn, const QJsonArray &args, const char *module = "presentmatch");
    QJsonObject presentSlideStore();
    void presentSlideSave(const QJsonObject &store);
    QJsonArray presentPlans();
    qint64 presentPlanFor(const QJsonObject &file, qint64 wanted);
    QJsonObject presentSlidesIncoming(const QJsonObject &body, QJsonObject &ev);
    QJsonObject presentResolveSlide(const QJsonObject &ev);
    QString presentKey() const;
    void presentTick();
    void presentIncoming(const QJsonObject &ev, bool now);
    void applyPresentEvent(const QJsonObject &ev);
    void presentManual(const QString &method, const QJsonObject &params);
    QJsonValue presentDecide(const QJsonObject &ev, const QJsonObject &cur);
    QJsonArray presentSongList();
    bool presentRate(QList<qint64> &list, int max, qint64 windowMs);
    void presentStartMood(quint32 fid, const QString &why);
    void startPresentTest(QHttpConnection *conn, const QJsonValue &id, const QJsonObject &params);
    void applyPresentation(const QString &song, const QString &slide, bool songMoods);
    void runPresentAction(const QString &action, qint64 fid, const QString &why);
    bool startAsync(QHttpConnection *conn, const QJsonValue &id, const QString &method, const QJsonObject &params);
    QJsonValue dispatchPresent(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    void runSchedule(const QJsonObject &schedule);
    // Smart Home (ldcapi_smarthome.cpp): Ausgang „Smart Home“ (Philips Hue) einrichten, Lampen anlegen und zuordnen
    QJsonValue dispatchSmartHome(Role role, const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);
    QObject *smartHomePlugin();
    void initSmartHome();
    QVariantMap smartHomeCall(const QString &method, const QVariantMap &params);
    QJsonObject smartHomeStatus(const QVariantMap &raw = QVariantMap(), bool full = true);
    QJsonArray smartHomeLamps() const;   ///< project.extra smarthome.lamps geprüft: gültig, je Gerät einmal, höchstens 256
    int smartHomeLampCount() const;   ///< Zahl der Smart-Home-Geräte im Projekt
    void smartHomeSync(bool force);
    QTimer m_smartHomeTimer;
    QByteArray m_smartHomePatchSent, m_smartHomeStateSent;
    bool m_smartHomeConnected = false, m_smartHomeQueued = false;
};

#endif // LDCAPI_H
