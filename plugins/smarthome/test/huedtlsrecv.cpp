/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  huedtlsrecv.cpp – DTLS-Empfänger (PSK) für die Hue-Attrappe der Tests (lightdeck/tests/huemock.mjs) unter Windows,
  wo `openssl s_server` über Pipes nichts ausgibt. Gibt jede entschlüsselte Nachricht als Zeile „F <hex>“ aus.
  Aufruf: huedtlsrecv <port> <identität> <psk-hex>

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

#include <QSslPreSharedKeyAuthenticator>
#include <QCoreApplication>
#include <QSslConfiguration>
#include <QSslCipher>
#include <QUdpSocket>
#include <QDtls>
#include <QHash>
#include <cstdio>
#include <memory>

int main(int argc, char **argv)
{
    QCoreApplication app(argc, argv);
    if (argc < 4)
    {
        fprintf(stderr, "Aufruf: huedtlsrecv <port> <identität> <psk-hex>\n");
        return 2;
    }
    const quint16 port = quint16(atoi(argv[1]));
    const QByteArray identity(argv[2]), psk = QByteArray::fromHex(argv[3]);

    QUdpSocket sock;
    if (!sock.bind(QHostAddress::LocalHost, port))
    {
        fprintf(stderr, "bind %u: %s\n", port, qPrintable(sock.errorString()));
        return 1;
    }
    QSslConfiguration cfg = QSslConfiguration::defaultDtlsConfiguration();
    cfg.setProtocol(QSsl::DtlsV1_2);
    cfg.setPeerVerifyMode(QSslSocket::VerifyNone);
    cfg.setCiphers({ QSslCipher(QStringLiteral("PSK-AES128-GCM-SHA256")) });
    cfg.setDtlsCookieVerificationEnabled(true);

    QDtlsClientVerifier verifier;
    QHash<QString, std::shared_ptr<QDtls>> peers;
    fprintf(stderr, "bereit auf %u, backend %s\n", port, qPrintable(QSslSocket::activeBackend()));

    QObject::connect(&sock, &QUdpSocket::readyRead, [&]()
    {
        while (sock.hasPendingDatagrams())
        {
            QByteArray dg(int(sock.pendingDatagramSize()), Qt::Uninitialized);
            QHostAddress from;
            quint16 fromPort = 0;
            const qint64 n = sock.readDatagram(dg.data(), dg.size(), &from, &fromPort);
            if (n < 0)
                continue;
            dg.resize(int(n));
            const QString key = from.toString() + ':' + QString::number(fromPort);
            std::shared_ptr<QDtls> d = peers.value(key);
            if (!d)
            {
                // neue Gegenstelle: erst Cookie prüfen (wie es eine Bridge tut), dann Handshake
                if (!verifier.verifyClient(&sock, dg, from, fromPort))
                    continue;
                d = std::make_shared<QDtls>(QSslSocket::SslServerMode);
                d->setDtlsConfiguration(cfg);
                d->setPeer(from, fromPort);
                QObject::connect(d.get(), &QDtls::pskRequired, [identity, psk](QSslPreSharedKeyAuthenticator *a)
                {
                    if (a->identity() == identity)
                        a->setPreSharedKey(psk);
                });
                peers.insert(key, d);
            }
            if (d->handshakeState() == QDtls::HandshakeInProgress || d->handshakeState() == QDtls::HandshakeNotStarted)
            {
                d->doHandshake(&sock, dg);
                if (d->dtlsError() != QDtlsError::NoError)
                {
                    fprintf(stderr, "handshake %s: %s\n", qPrintable(key), qPrintable(d->dtlsErrorString()));
                    peers.remove(key);
                }
                else if (d->isConnectionEncrypted())
                    fprintf(stderr, "verbunden %s (%s)\n", qPrintable(key), qPrintable(d->sessionCipher().name()));
                fflush(stderr);
                continue;
            }
            const QByteArray plain = d->decryptDatagram(&sock, dg);
            if (!plain.isEmpty())
            {
                fprintf(stdout, "F %s\n", plain.toHex().constData());
                fflush(stdout);
            }
            if (!d->isConnectionEncrypted() || d->dtlsError() == QDtlsError::RemoteClosedConnectionError)
                peers.remove(key);
        }
    });
    return app.exec();
}
