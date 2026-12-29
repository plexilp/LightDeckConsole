/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcauth.h – Anmeldung mit Rollen, Sitzungen, PINs (Konzept 4.3)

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

#ifndef LDCAUTH_H
#define LDCAUTH_H

#include <QObject>
#include <QHash>
#include <QDateTime>
#include <QJsonObject>
#include <QJsonArray>

class QHttpRequest;
class QHttpResponse;

/**
 * Anmeldung von LightDeck Console. Aktiv, wenn QLC+ ohne -wa (alte Anmeldung) gestartet wird.
 *
 * - Rollen: Gast (ohne Anmeldung, abschaltbar), Bediener, Techniker, Admin.
 * - Konten mit Passwort (PBKDF2-SHA256), PIN je Rolle (Bediener, Techniker).
 * - Sitzungen per Token: Cookie "ldc_session" (Browser) oder "Authorization: Bearer <token>".
 *   Für die alte Oberfläche und Skripte geht auch "Authorization: Basic" mit Konto oder PIN.
 * - Beim ersten Start wird ein Konto "admin" angelegt. Passwort aus LDC_ADMIN_PASSWORD oder zufällig;
 *   es steht im Protokoll und in lightdeck-first-login.txt neben der Datei.
 * - Fehlversuche je IP-Adresse begrenzt (ab 5 Fehlern Sperre, wachsend bis 15 Minuten).
 * - Datei: ~/.qlcplus/lightdeck-auth.json (Rechte 0600), anderer Ort über LDC_AUTH_FILE.
 */
class LdcAuth : public QObject
{
    Q_OBJECT

public:
    /** Rollen; Nobody = nicht angemeldet bei abgeschaltetem Gastzugang */
    enum Role { Nobody = 0, Guest = 1, Operator = 2, Technician = 3, Admin = 4 };

    struct Identity
    {
        Role role = Nobody;
        QString user;      ///< Kontoname, "pin:operator" o. ä., leer für Gast
        QString token;     ///< Sitzungs-Token (leer ohne Sitzung)
    };

    enum class LoginResult { Ok, Failed, Locked };

    explicit LdcAuth(QObject *parent = nullptr);

    static QString defaultFilePath();
    static QString roleName(Role role);
    static Role roleFromName(const QString &name);
    /** Stufe der alten QLC+-Anmeldung zur Rolle (für API v1 und alte Oberfläche) */
    static int levelForRole(Role role);

    /** Identität aus Cookie, Bearer- oder Basic-Anmeldung, sonst Gast bzw. Nobody */
    Identity identify(const QHttpRequest *req);

    /** Anmelden mit Konto+Passwort oder PIN (eins von beiden). Legt eine Sitzung an. */
    LoginResult login(const QString &remoteAddr, const QString &user, const QString &password,
                      const QString &pin, Identity &out, int &retryAfterSec);
    void logout(const QString &token);

    /** Origin-Prüfung für WebSocket und POST (Schutz vor Cross-Site-Anfragen). Ohne Origin: erlaubt. */
    static bool originAllowed(const QHttpRequest *req);
    /** Name, der nicht aus dem Internet kommt (IP, localhost, *.local, …, LDC_ALLOWED_HOSTS) – gegen DNS-Rebinding */
    static bool hostLooksLocal(const QString &host);
    /** Host-Kopfzeile der Anfrage ist ein lokaler Name (ohne Host-Kopfzeile: kein Browser, erlaubt) – gegen DNS-Rebinding */
    static bool requestHostLocal(const QHttpRequest *req);

    /** POST /api/v2/login und /api/v2/logout bearbeiten (JSON). true = bearbeitet */
    bool handleHttp(const QHttpRequest *req, QHttpResponse *resp);

    // Einstellungen (Admin)
    bool guestEnabled() const { return m_guestEnabled; }
    bool setGuestEnabled(bool on);
    /** Rolle ohne Anmeldung (Standard Guest = nur zusehen; Operator/Technician/Admin = ohne Passwort bedienen/einrichten) */
    Role guestRole() const { return m_guestRole; }
    /** false: ungültig oder ohne Admin-Konto (offener Zugang lässt sich dann nicht einschränken) */
    bool setGuestRole(Role role);
    bool hasAdminAccount() const;
    bool setPin(Role role, const QString &pin);              ///< leer = PIN löschen
    bool changePassword(const QString &user, const QString &oldPassword, const QString &newPassword);
    /** Konto anlegen oder ersetzen (Name 1–40 Zeichen, Passwort ≥ 8, Rolle Bediener/Techniker/Admin); Fehlertext oder leer */
    QString addUser(const QString &user, const QString &password, Role role);
    /** Konto löschen (nicht das letzte Admin-Konto); Fehlertext oder leer */
    QString removeUser(const QString &user);
    QJsonObject settings() const;
    /** LightDeck Console R2: angemeldete Sitzungen (ohne Token): id, user, role, created, lastSeen */
    QJsonArray sessionList() const;
    /** Sitzung beenden; id aus sessionList. false = nicht gefunden */
    bool revokeSession(const QString &id);
    /** Kennung einer Sitzung zum Token (Anfang des Token-Hashes, lässt keinen Rückschluss auf das Token zu) */
    static QString sessionId(const QString &token);
    /** PBKDF2-SHA256 eines Geheimnisses (Passwort, PIN) samt Salz; auch für die Redner-Fernbedienung (ldcremote.cpp) */
    static QString hashSecret(const QString &secret, const QByteArray &salt = QByteArray(), int iterations = 0);
    /** Geheimnis gegen gespeicherten Hash prüfen (Vergleich ohne frühen Abbruch) */
    static bool verifySecret(const QString &secret, const QString &stored);

signals:
    void settingsChanged();
    /** LightDeck Console: Anmeldeversuch (für das Protokoll) */
    void loginAttempt(const QString &remoteAddr, const QString &who, bool ok, bool locked);

private:
    struct Account { QString hash; Role role = Operator; };
    struct Session { QString user; Role role = Guest; QDateTime lastSeen; QDateTime created; };
    struct Failures { int count = 0; QDateTime lockedUntil; QDateTime last; };

    void load();
    bool save() const;
    void createFirstAdmin();
    Identity sessionIdentity(const QString &token);
    Identity basicIdentity(const QString &header, const QString &remoteAddr);
    bool checkPassword(const QString &user, const QString &password, Role &role) const;
    bool checkPin(const QString &pin, Role &role) const;
    Identity createSession(const QString &user, Role role);

    bool isLocked(const QString &addr, int &retryAfterSec) const;
    void noteFailure(const QString &addr);
    void noteSuccess(const QString &addr);

    static QString tokenHash(const QString &token);

private:
    QString m_file;
    bool m_guestEnabled = true;
    Role m_guestRole = Guest;
    QHash<QString, Account> m_accounts;
    QHash<Role, QString> m_pins;               ///< Rolle → Hash
    QHash<QString, Session> m_sessions;        ///< Hash des Tokens → Sitzung
    QHash<QString, Failures> m_failures;       ///< IP → Fehlversuche
    struct CachedBasic { Identity id; QDateTime until; };
    QHash<QString, CachedBasic> m_basicCache;  ///< Hash der Basic-Kopfzeile → Identität (5 Minuten)
};

#endif // LDCAUTH_H
