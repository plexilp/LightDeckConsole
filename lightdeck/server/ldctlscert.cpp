/*
  LightDeck Console
  ldctlscert.cpp – Schlüssel und Zertifikate für das eingebaute HTTPS erzeugen (OpenSSL libcrypto, zur Laufzeit geladen)

  Neue Datei für LightDeck Console (Fork von QLC+), Apache-2.0.
  Konzept: lightdeck/docs/KONZEPT-HTTPS.md

  Warum zur Laufzeit laden: libcrypto 3 ist überall schon da (Debian: Abhängigkeit von Qt Network, Windows: liegt dem
  Installer für Qts OpenSSL-Backend bei), aber Header und Import-Bibliotheken fehlen beim Bauen teils (Windows/LLVM-MinGW).
  Die ABI von OpenSSL 3.x ist stabil; gebraucht werden nur gut zwei Dutzend Funktionen, alle seit 3.0 vorhanden.
*/

#include <QCoreApplication>
#include <QLibrary>
#include <QHostAddress>
#include <QRegularExpression>
#include <QMutex>
#include <QDir>

#include <type_traits>

#include "ldctlscert.h"

namespace
{
// undurchsichtige OpenSSL-Typen
typedef void EVP_PKEY;
typedef void X509;
typedef void X509_NAME;
typedef void X509_EXTENSION;
typedef void ASN1_TIME;
typedef void ASN1_INTEGER;
typedef void BIGNUM;
typedef void BIO;
typedef void BIO_METHOD;
typedef void EVP_MD;

const int kMbstringUtf8 = 0x1000;   // MBSTRING_UTF8
const int kBioCtrlInfo = 3;         // BIO_CTRL_INFO (BIO_get_mem_data)

struct Crypto
{
    EVP_PKEY *(*EVP_PKEY_Q_keygen)(void *, const char *, const char *, ...) = nullptr;
    void (*EVP_PKEY_free)(EVP_PKEY *) = nullptr;
    X509 *(*X509_new)() = nullptr;
    void (*X509_free)(X509 *) = nullptr;
    int (*X509_set_version)(X509 *, long) = nullptr;
    ASN1_INTEGER *(*X509_get_serialNumber)(X509 *) = nullptr;
    ASN1_TIME *(*X509_getm_notBefore)(const X509 *) = nullptr;
    ASN1_TIME *(*X509_getm_notAfter)(const X509 *) = nullptr;
    ASN1_TIME *(*X509_time_adj_ex)(ASN1_TIME *, int, long, void *) = nullptr;
    X509_NAME *(*X509_get_subject_name)(const X509 *) = nullptr;
    int (*X509_set_issuer_name)(X509 *, const X509_NAME *) = nullptr;
    int (*X509_set_pubkey)(X509 *, EVP_PKEY *) = nullptr;
    int (*X509_NAME_add_entry_by_txt)(X509_NAME *, const char *, int, const unsigned char *, int, int, int) = nullptr;
    void (*X509V3_set_ctx)(void *, X509 *, X509 *, void *, void *, int) = nullptr;
    X509_EXTENSION *(*X509V3_EXT_nconf)(void *, void *, const char *, const char *) = nullptr;
    int (*X509_add_ext)(X509 *, X509_EXTENSION *, int) = nullptr;
    void (*X509_EXTENSION_free)(X509_EXTENSION *) = nullptr;
    int (*X509_sign)(X509 *, EVP_PKEY *, const EVP_MD *) = nullptr;
    const EVP_MD *(*EVP_sha256)() = nullptr;
    BIGNUM *(*BN_bin2bn)(const unsigned char *, int, BIGNUM *) = nullptr;
    ASN1_INTEGER *(*BN_to_ASN1_INTEGER)(const BIGNUM *, ASN1_INTEGER *) = nullptr;
    void (*BN_free)(BIGNUM *) = nullptr;
    BIO *(*BIO_new)(const BIO_METHOD *) = nullptr;
    const BIO_METHOD *(*BIO_s_mem)() = nullptr;
    BIO *(*BIO_new_mem_buf)(const void *, int) = nullptr;
    int (*BIO_free)(BIO *) = nullptr;
    long (*BIO_ctrl)(BIO *, int, long, void *) = nullptr;
    int (*PEM_write_bio_X509)(BIO *, const X509 *) = nullptr;
    int (*PEM_write_bio_PrivateKey)(BIO *, const EVP_PKEY *, const void *, const unsigned char *, int, void *, void *) = nullptr;
    X509 *(*PEM_read_bio_X509)(BIO *, X509 **, void *, void *) = nullptr;
    EVP_PKEY *(*PEM_read_bio_PrivateKey)(BIO *, EVP_PKEY **, void *, void *) = nullptr;
    int (*RAND_bytes)(unsigned char *, int) = nullptr;
    unsigned long (*ERR_get_error)() = nullptr;
    void (*ERR_error_string_n)(unsigned long, char *, size_t) = nullptr;
    const char *(*OpenSSL_version)(int) = nullptr;

    bool loaded = false;
    QString error;
};

Crypto *crypto()
{
    static QMutex mutex;
    static Crypto *c = nullptr;
    QMutexLocker lock(&mutex);
    if (c != nullptr)
        return c;
    c = new Crypto;

    // dieselbe libcrypto wie Qts OpenSSL-Backend; unter Windows nur aus dem Programmordner (nicht über den Suchpfad)
    QLibrary *lib = nullptr;
#if defined(Q_OS_WIN)
    lib = new QLibrary(QDir(QCoreApplication::applicationDirPath()).absoluteFilePath(QStringLiteral("libcrypto-3-x64.dll")));
#elif defined(Q_OS_MACOS)
    lib = new QLibrary(QStringLiteral("libcrypto.3"));
#else
    lib = new QLibrary(QStringLiteral("crypto"), 3);
#endif
    if (!lib->load())
    {
        c->error = QStringLiteral("OpenSSL 3 (libcrypto) nicht gefunden: %1").arg(lib->errorString());
        return c;
    }

    bool ok = true;
    auto res = [&](auto &fn, const char *name)
    {
        fn = reinterpret_cast<std::remove_reference_t<decltype(fn)>>(lib->resolve(name));
        if (fn == nullptr && ok)
        {
            ok = false;
            c->error = QStringLiteral("OpenSSL 3 (libcrypto): Funktion %1 fehlt").arg(QLatin1String(name));
        }
    };
    res(c->EVP_PKEY_Q_keygen, "EVP_PKEY_Q_keygen");
    res(c->EVP_PKEY_free, "EVP_PKEY_free");
    res(c->X509_new, "X509_new");
    res(c->X509_free, "X509_free");
    res(c->X509_set_version, "X509_set_version");
    res(c->X509_get_serialNumber, "X509_get_serialNumber");
    res(c->X509_getm_notBefore, "X509_getm_notBefore");
    res(c->X509_getm_notAfter, "X509_getm_notAfter");
    res(c->X509_time_adj_ex, "X509_time_adj_ex");
    res(c->X509_get_subject_name, "X509_get_subject_name");
    res(c->X509_set_issuer_name, "X509_set_issuer_name");
    res(c->X509_set_pubkey, "X509_set_pubkey");
    res(c->X509_NAME_add_entry_by_txt, "X509_NAME_add_entry_by_txt");
    res(c->X509V3_set_ctx, "X509V3_set_ctx");
    res(c->X509V3_EXT_nconf, "X509V3_EXT_nconf");
    res(c->X509_add_ext, "X509_add_ext");
    res(c->X509_EXTENSION_free, "X509_EXTENSION_free");
    res(c->X509_sign, "X509_sign");
    res(c->EVP_sha256, "EVP_sha256");
    res(c->BN_bin2bn, "BN_bin2bn");
    res(c->BN_to_ASN1_INTEGER, "BN_to_ASN1_INTEGER");
    res(c->BN_free, "BN_free");
    res(c->BIO_new, "BIO_new");
    res(c->BIO_s_mem, "BIO_s_mem");
    res(c->BIO_new_mem_buf, "BIO_new_mem_buf");
    res(c->BIO_free, "BIO_free");
    res(c->BIO_ctrl, "BIO_ctrl");
    res(c->PEM_write_bio_X509, "PEM_write_bio_X509");
    res(c->PEM_write_bio_PrivateKey, "PEM_write_bio_PrivateKey");
    res(c->PEM_read_bio_X509, "PEM_read_bio_X509");
    res(c->PEM_read_bio_PrivateKey, "PEM_read_bio_PrivateKey");
    res(c->RAND_bytes, "RAND_bytes");
    res(c->ERR_get_error, "ERR_get_error");
    res(c->ERR_error_string_n, "ERR_error_string_n");
    res(c->OpenSSL_version, "OpenSSL_version");
    c->loaded = ok;   // die Bibliothek bleibt geladen (wie bei Qt selbst)
    return c;
}

QString lastError(Crypto *c, const char *what)
{
    QString msg = QStringLiteral("OpenSSL: %1").arg(QLatin1String(what));
    if (c->ERR_get_error)
    {
        unsigned long e = c->ERR_get_error();
        if (e != 0)
        {
            char buf[256] = { 0 };
            c->ERR_error_string_n(e, buf, sizeof(buf));
            msg += QStringLiteral(" (%1)").arg(QString::fromLatin1(buf));
        }
        while (c->ERR_get_error() != 0)
            ;
    }
    return msg;
}

/** räumt OpenSSL-Objekte am Ende des Blocks auf */
struct Owned
{
    Crypto *c;
    EVP_PKEY *key = nullptr, *caKey = nullptr;
    X509 *cert = nullptr, *ca = nullptr;
    ~Owned()
    {
        if (key) c->EVP_PKEY_free(key);
        if (caKey) c->EVP_PKEY_free(caKey);
        if (cert) c->X509_free(cert);
        if (ca) c->X509_free(ca);
    }
};

QByteArray bioToBytes(Crypto *c, BIO *bio)
{
    char *data = nullptr;
    const long len = c->BIO_ctrl(bio, kBioCtrlInfo, 0, &data);
    QByteArray out = (len > 0 && data) ? QByteArray(data, int(len)) : QByteArray();
    c->BIO_free(bio);
    return out;
}

bool addName(Crypto *c, X509_NAME *name, const char *field, const QString &value)
{
    const QByteArray v = value.left(64).toUtf8();
    return c->X509_NAME_add_entry_by_txt(name, field, kMbstringUtf8,
                                         reinterpret_cast<const unsigned char *>(v.constData()), v.size(), -1, 0) == 1;
}

bool addExt(Crypto *c, X509 *cert, X509 *issuer, const char *name, const QByteArray &value)
{
    // X509V3_CTX ist eine kleine Struktur (8 Zeiger/Werte); großzügig und ausgerichtet anlegen
    alignas(16) unsigned char ctx[512] = { 0 };
    c->X509V3_set_ctx(ctx, issuer, cert, nullptr, nullptr, 0);
    X509_EXTENSION *ext = c->X509V3_EXT_nconf(nullptr, ctx, name, value.constData());
    if (ext == nullptr)
        return false;
    const bool ok = c->X509_add_ext(cert, ext, -1) == 1;
    c->X509_EXTENSION_free(ext);
    return ok;
}

/** Grundgerüst: Version 3, zufällige Seriennummer (128 Bit, positiv), Laufzeit ab 1 h vor jetzt */
X509 *newCert(Crypto *c, EVP_PKEY *key, int days)
{
    X509 *x = c->X509_new();
    if (x == nullptr)
        return nullptr;
    unsigned char serial[16];
    bool ok = c->X509_set_version(x, 2) == 1 && c->RAND_bytes(serial, sizeof(serial)) == 1;
    if (ok)
    {
        serial[0] = (serial[0] & 0x7F) | 0x40;   // positiv und volle Länge
        BIGNUM *bn = c->BN_bin2bn(serial, sizeof(serial), nullptr);
        ok = bn && c->BN_to_ASN1_INTEGER(bn, c->X509_get_serialNumber(x)) != nullptr;
        if (bn)
            c->BN_free(bn);
    }
    ok = ok && c->X509_time_adj_ex(c->X509_getm_notBefore(x), 0, -3600, nullptr) != nullptr
            && c->X509_time_adj_ex(c->X509_getm_notAfter(x), days, 0, nullptr) != nullptr
            && c->X509_set_pubkey(x, key) == 1;
    if (!ok)
    {
        c->X509_free(x);
        return nullptr;
    }
    return x;
}

bool writePem(Crypto *c, EVP_PKEY *key, X509 *cert, QByteArray &keyPem, QByteArray &certPem)
{
    BIO *kb = c->BIO_new(c->BIO_s_mem());
    BIO *cb = c->BIO_new(c->BIO_s_mem());
    const bool ok = kb && cb && c->PEM_write_bio_PrivateKey(kb, key, nullptr, nullptr, 0, nullptr, nullptr) == 1
                    && c->PEM_write_bio_X509(cb, cert) == 1;
    keyPem = kb ? bioToBytes(c, kb) : QByteArray();
    certPem = cb ? bioToBytes(c, cb) : QByteArray();
    return ok && !keyPem.isEmpty() && !certPem.isEmpty();
}
}

bool LdcTlsCert::available(QString *error)
{
    Crypto *c = crypto();
    if (error)
        *error = c->error;
    return c->loaded;
}

QString LdcTlsCert::version()
{
    Crypto *c = crypto();
    return c->loaded ? QString::fromLatin1(c->OpenSSL_version(0)) : QString();
}

bool LdcTlsCert::createCa(const QString &commonName, const QString &unit, int days,
                          QByteArray &keyPem, QByteArray &certPem, QString &error)
{
    Crypto *c = crypto();
    if (!c->loaded)
    {
        error = c->error;
        return false;
    }
    Owned o{ c };
    o.key = c->EVP_PKEY_Q_keygen(nullptr, nullptr, "EC", "P-256");
    if (o.key == nullptr)
    {
        error = lastError(c, "EC-Schlüssel");
        return false;
    }
    o.cert = newCert(c, o.key, days);
    if (o.cert == nullptr)
    {
        error = lastError(c, "CA-Zertifikat");
        return false;
    }
    X509_NAME *name = c->X509_get_subject_name(o.cert);
    bool ok = addName(c, name, "O", QStringLiteral("LightDeck Console"))
              && (unit.isEmpty() || addName(c, name, "OU", unit))
              && addName(c, name, "CN", commonName)
              && c->X509_set_issuer_name(o.cert, name) == 1
              && addExt(c, o.cert, o.cert, "basicConstraints", "critical,CA:TRUE,pathlen:0")
              && addExt(c, o.cert, o.cert, "keyUsage", "critical,keyCertSign,cRLSign")
              && addExt(c, o.cert, o.cert, "subjectKeyIdentifier", "hash")
              && c->X509_sign(o.cert, o.key, c->EVP_sha256()) > 0
              && writePem(c, o.key, o.cert, keyPem, certPem);
    if (!ok)
        error = lastError(c, "CA-Zertifikat");
    return ok;
}

bool LdcTlsCert::createServer(const QByteArray &caKeyPem, const QByteArray &caCertPem, const QString &commonName,
                              const QStringList &dnsNames, const QStringList &ipAddresses, int days,
                              QByteArray &keyPem, QByteArray &certPem, QString &error)
{
    Crypto *c = crypto();
    if (!c->loaded)
    {
        error = c->error;
        return false;
    }
    Owned o{ c };
    BIO *b = c->BIO_new_mem_buf(caKeyPem.constData(), caKeyPem.size());
    o.caKey = b ? c->PEM_read_bio_PrivateKey(b, nullptr, nullptr, nullptr) : nullptr;
    if (b)
        c->BIO_free(b);
    b = c->BIO_new_mem_buf(caCertPem.constData(), caCertPem.size());
    o.ca = b ? c->PEM_read_bio_X509(b, nullptr, nullptr, nullptr) : nullptr;
    if (b)
        c->BIO_free(b);
    if (o.caKey == nullptr || o.ca == nullptr)
    {
        error = lastError(c, "CA lesen");
        return false;
    }

    // alternative Namen: nur geprüfte DNS-Namen und IP-Adressen (keine Steuerzeichen/Kommas in die Erweiterung)
    QStringList san;
    for (const QString &d : dnsNames)
    {
        static const QRegularExpression dnsRx(QStringLiteral("^[a-z0-9]([a-z0-9-]{0,62}\\.?)*$"));
        const QString n = d.toLower();
        if (!n.isEmpty() && n.size() <= 253 && dnsRx.match(n).hasMatch() && !n.endsWith('.'))
            san << QStringLiteral("DNS:") + n;
    }
    for (const QString &ip : ipAddresses)
    {
        QHostAddress a(ip);
        if (!a.isNull())
        {
            a.setScopeId(QString());
            san << QStringLiteral("IP:") + a.toString();
        }
    }
    if (san.isEmpty())
    {
        error = QStringLiteral("keine Namen für das Zertifikat");
        return false;
    }
    san.removeDuplicates();

    o.key = c->EVP_PKEY_Q_keygen(nullptr, nullptr, "EC", "P-256");
    if (o.key == nullptr)
    {
        error = lastError(c, "EC-Schlüssel");
        return false;
    }
    o.cert = newCert(c, o.key, days);
    if (o.cert == nullptr)
    {
        error = lastError(c, "Server-Zertifikat");
        return false;
    }
    X509_NAME *name = c->X509_get_subject_name(o.cert);
    bool ok = addName(c, name, "O", QStringLiteral("LightDeck Console"))
              && addName(c, name, "CN", commonName)
              && c->X509_set_issuer_name(o.cert, c->X509_get_subject_name(o.ca)) == 1
              && addExt(c, o.cert, o.ca, "basicConstraints", "critical,CA:FALSE")
              && addExt(c, o.cert, o.ca, "keyUsage", "critical,digitalSignature")
              && addExt(c, o.cert, o.ca, "extendedKeyUsage", "serverAuth")
              && addExt(c, o.cert, o.ca, "subjectAltName", san.join(',').toLatin1())
              && addExt(c, o.cert, o.ca, "subjectKeyIdentifier", "hash")
              && addExt(c, o.cert, o.ca, "authorityKeyIdentifier", "keyid:always")
              && c->X509_sign(o.cert, o.caKey, c->EVP_sha256()) > 0
              && writePem(c, o.key, o.cert, keyPem, certPem);
    if (!ok)
        error = lastError(c, "Server-Zertifikat");
    return ok;
}
