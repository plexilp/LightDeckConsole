/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcremote.h – Redner-Fernbedienung: Link mit PIN, nur Weiter/Zurück in einem Ablauf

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

#ifndef LDCREMOTE_H
#define LDCREMOTE_H

#include <QObject>
#include <QHash>
#include <QList>
#include <QDateTime>
#include <QJsonObject>
#include <QJsonValue>

class Doc;
class Chaser;
class LdcApi;
class QHttpRequest;
class QHttpResponse;

/**
 * Redner-Fernbedienung (Ideen-Sammlung 3, Nr. 6). Ein Techniker legt je Fernbedienung einen Ablauf fest; LightDeck erzeugt
 * einen Zufalls-Link (Token) und eine kurze PIN. Die Seite /app/redner.html#<Token> meldet sich mit der PIN an und bekommt
 * eine eigene Sitzung, die NUR diesen Ablauf weiterschalten, zurückschalten und seinen Stand lesen darf
 * (POST /api/v2/remote/login, GET /api/v2/remote/state, POST /api/v2/remote/go, POST /api/v2/remote/back).
 * Die Sitzung ist keine Anmeldung von LdcAuth: Mit ihr gibt es weder WebSocket noch andere Methoden.
 *
 * - Token: 32 Zufallsbytes, gespeichert nur als SHA-256; PIN: 4–6 Ziffern, gespeichert als PBKDF2 (wie LdcAuth).
 * - Ablaufzeit optional; „Neu erzeugen“ ersetzt Token und PIN und beendet alle Sitzungen dieser Fernbedienung.
 * - Fehlversuche: höchstens 5 je Minute je IP-Adresse, dann Sperre (wachsend bis 15 Minuten); zusätzlich Sperre der
 *   Fernbedienung nach vielen Fehlern von verschiedenen Adressen. Alles steht im Admin-Protokoll.
 * - Datei: ~/.qlcplus/lightdeck-remotes.json (Rechte 0600), anderer Ort über LDC_REMOTE_FILE.
 */
class LdcRemote : public QObject
{
    Q_OBJECT

public:
    LdcRemote(Doc *doc, LdcApi *api, QObject *parent = nullptr);

    static QString defaultFilePath();

    /** /api/v2/remote/… bearbeiten; false = nicht zuständig */
    bool handleHttp(QHttpRequest *req, QHttpResponse *resp);

    /** Methoden remote.list, remote.create, remote.regenerate, remote.delete der API v2 (Rechte prüft LdcApi) */
    QJsonValue dispatch(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg);

private:
    struct Remote
    {
        QString id;
        QString name;
        quint32 chaser = 0;
        QString project;          ///< Kennung des Projekts beim Anlegen (projectMeta.id), leer = ungespeichert
        QString chaserName;       ///< Name des Ablaufs beim Anlegen – anderer Name = anderes Projekt, nicht steuern
        QString tokenHash;
        QString pinHash;
        QDateTime created;
        QDateTime expires;        ///< ungültig = ohne Ablauf
        QDateTime lastUsed;
        int failures = 0;         ///< Fehlversuche seit der letzten richtigen PIN (alle Adressen)
        QDateTime lockedUntil;    ///< Sperre der ganzen Fernbedienung
        int failTotal = 0;        ///< Fehlversuche seit der letzten richtigen PIN, gespeichert (übersteht Neustarts)
        bool blocked = false;     ///< zu viele Fehlversuche insgesamt: gesperrt bis „Neu erzeugen“
    };
    struct Session { QString remote; QDateTime lastSeen; QDateTime created; };
    struct Failures { QList<qint64> times; int locks = 0; QDateTime lockedUntil; };

    void load();
    bool save() const;
    QJsonObject remoteJson(const Remote &r) const;
    bool expired(const Remote &r) const;
    /** Ablauf der Fernbedienung (nullptr, wenn es ihn im geöffneten Projekt nicht gibt) */
    Chaser *chaserOf(const Remote &r) const;
    QString currentProjectId() const;
    QJsonObject stateJson(const Remote &r, int stepNow = -1) const;
    static QString newToken();
    static QString newPin(int digits);
    static QString hashToken(const QString &token);

    bool ipLocked(const QString &addr, int &retryAfter) const;
    void ipFailed(const QString &addr);
    void audit(const QString &who, const QString &ip, const QString &action, const QString &detail, const QString &error = QString());

private:
    Doc *m_doc;
    LdcApi *m_api;
    QString m_file;
    QList<Remote> m_remotes;
    QHash<QString, Session> m_sessions;     ///< SHA-256 des Sitzungs-Tokens → Sitzung (nur im Speicher)
    QHash<QString, Failures> m_failures;    ///< "IP-Adresse|Fernbedienung" → Fehlversuche bei der PIN
};

#endif // LDCREMOTE_H
