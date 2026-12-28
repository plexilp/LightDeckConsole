/*
  LightDeck Console
  ldctlscert.h – Schlüssel und Zertifikate für das eingebaute HTTPS erzeugen (OpenSSL libcrypto, zur Laufzeit geladen)

  Neue Datei für LightDeck Console (Fork von QLC+), Apache-2.0.
  Konzept: lightdeck/docs/KONZEPT-HTTPS.md
*/

#ifndef LDCTLSCERT_H
#define LDCTLSCERT_H

#include <QByteArray>
#include <QStringList>

/**
 * Qt kann keine Schlüssel erzeugen. Diese kleine Hilfe lädt die libcrypto von OpenSSL 3 zur Laufzeit (dieselbe, die
 * auch Qts TLS-Backend nutzt: libcrypto.so.3 unter Linux, libcrypto-3-x64.dll aus dem Programmordner unter Windows)
 * und erzeugt damit EC-Schlüssel (P-256) und X.509-Zertifikate. Ohne Header und ohne Bindung beim Bauen.
 * Schlüssel verlassen diese Funktionen nur als PEM-Text, nie im Protokoll.
 */
namespace LdcTlsCert
{
    /** libcrypto geladen und alle Funktionen gefunden? error = Grund, falls nicht */
    bool available(QString *error = nullptr);

    /** OpenSSL-Fassung (Diagnose), leer ohne libcrypto */
    QString version();

    /** eigene Zertifizierungsstelle (CA): EC P-256, selbst signiert, days Tage gültig */
    bool createCa(const QString &commonName, const QString &unit, int days,
                  QByteArray &keyPem, QByteArray &certPem, QString &error);

    /** Server-Zertifikat für dnsNames und ipAddresses, von der CA signiert (neuer Schlüssel) */
    bool createServer(const QByteArray &caKeyPem, const QByteArray &caCertPem, const QString &commonName,
                      const QStringList &dnsNames, const QStringList &ipAddresses, int days,
                      QByteArray &keyPem, QByteArray &certPem, QString &error);
}

#endif
