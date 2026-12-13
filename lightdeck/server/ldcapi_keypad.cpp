/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_keypad.cpp – Numpad (oder andere Tastatur) exklusiv für LightDeck: keypad.get/set, Tasten als Eingang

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

// Linux: das gewählte Eingabegerät (/dev/input/eventN) wird geöffnet und mit EVIOCGRAB exklusiv übernommen – der Desktop
// (und damit jedes Textfeld, jedes Fenster) bekommt die Tasten nicht mehr. Jede Taste geht als Eingang „Universe 0,
// Kanal = Tastencode“ (Linux-Code, z. B. 79 = Ziffernblock 1) in die vorhandenen Zuordnungen (ldcapi_input.cpp, project.extra
// "inputs") – so wird das Numpad unter Einrichten › Tasten & Regler wie ein MIDI-Gerät belegt („Lernen“ inklusive).
// Gemerkt wird das Gerät im Gerät (QSettings), nicht im Projekt. Steckt es nicht, wird alle 2 s nachgesehen.
// Für Tests: LDC_KEYPAD_PROC (statt /proc/bus/input/devices), LDC_KEYPAD_DIR (statt /dev/input), LDC_KEYPAD_NOGRAB=1.

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QSettings>
#include <QSocketNotifier>
#include <QRegularExpression>
#include "ldcapi.h"

#ifdef Q_OS_LINUX
#include <fcntl.h>
#include <unistd.h>
#include <errno.h>
#include <sys/ioctl.h>
#include <linux/input.h>
#endif

namespace
{
const char *kSetting = "LightDeckConsole/keypadDevice";
QString procPath() { return qEnvironmentVariableIsSet("LDC_KEYPAD_PROC") ? qEnvironmentVariable("LDC_KEYPAD_PROC") : QStringLiteral("/proc/bus/input/devices"); }
QString devDir() { return qEnvironmentVariableIsSet("LDC_KEYPAD_DIR") ? qEnvironmentVariable("LDC_KEYPAD_DIR") : QStringLiteral("/dev/input"); }

/** ist Bit n in der Bitmaske aus /proc gesetzt? (Wörter in Hex, höchstes zuerst, je so breit wie ein long) */
bool hasBit(const QString &mask, int n)
{
    const QStringList words = mask.split(' ', Qt::SkipEmptyParts);
    const int bits = int(sizeof(long)) * 8;
    const int w = n / bits;
    if (w >= words.size())
        return false;
    bool ok = false;
    const quint64 v = words.at(words.size() - 1 - w).toULongLong(&ok, 16);
    return ok && (v >> (n % bits)) & 1;
}
}

/** Tastaturen laut /proc: id (stabil), Name, Pfad, ob sie einen Ziffernblock bzw. Buchstaben hat */
QJsonArray LdcApi::keypadDevices() const
{
    QJsonArray out;
    QFile f(procPath());
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text))
        return out;
    // stabile Namen aus by-id (USB): eventN → Dateiname
    QHash<QString, QString> byId;
    QDir ids(devDir() + "/by-id");
    for (const QFileInfo &fi : ids.entryInfoList(QDir::Files | QDir::System | QDir::NoDotAndDotDot))
        if (fi.isSymLink())
            byId.insert(QFileInfo(fi.symLinkTarget()).fileName(), fi.fileName());
    const QStringList blocks = QString::fromUtf8(f.readAll()).split(QRegularExpression("\\n\\s*\\n"), Qt::SkipEmptyParts);
    for (const QString &b : blocks)
    {
        QString name, uniq, handlers, keys;
        for (const QString &line : b.split('\n'))
        {
            if (line.startsWith("N: Name=")) name = line.mid(8).trimmed().remove('"');
            else if (line.startsWith("U: Uniq=")) uniq = line.mid(8).trimmed();
            else if (line.startsWith("H: Handlers=")) handlers = line.mid(12).trimmed();
            else if (line.startsWith("B: KEY=")) keys = line.mid(7).trimmed();
        }
        const QStringList hs = handlers.split(' ', Qt::SkipEmptyParts);
        QString ev;
        for (const QString &h : hs)
            if (h.startsWith("event")) ev = h;
        if (ev.isEmpty() || !hs.contains("kbd") || keys.isEmpty())
            continue;
        const bool keypad = hasBit(keys, 79) && hasBit(keys, 82);   // KEY_KP1, KEY_KP0
        const bool letters = hasBit(keys, 30);                      // KEY_A
        if (!keypad && !letters)
            continue;   // z. B. Ein-/Aus-Taste, HDMI-Fernbedienung
        const QString id = byId.contains(ev) ? byId.value(ev) : QStringLiteral("name:%1|%2").arg(name, uniq);
        out.append(QJsonObject{ { "id", id }, { "name", name }, { "path", devDir() + "/" + ev }, { "keypad", keypad }, { "letters", letters } });
    }
    return out;
}

QJsonObject LdcApi::keypadState() const
{
#ifdef Q_OS_LINUX
    const bool supported = true;
#else
    const bool supported = false;
#endif
    return QJsonObject{ { "supported", supported }, { "selected", QSettings().value(kSetting).toString() }, { "active", m_keypadFd >= 0 },
                        { "name", m_keypadName }, { "error", m_keypadError } };
}

void LdcApi::keypadClose(const QString &error)
{
#ifdef Q_OS_LINUX
    if (m_keypadNotifier)
        delete m_keypadNotifier.data();
    if (m_keypadFd >= 0)
    {
        ioctl(m_keypadFd, EVIOCGRAB, 0);
        ::close(m_keypadFd);
    }
#endif
    const bool changed = m_keypadFd >= 0 || error != m_keypadError;
    m_keypadFd = -1;
    m_keypadPath.clear();
    m_keypadError = error;
    // losgelassene Tasten: nichts bleibt „gedrückt“ hängen
    for (auto it = m_inputLast.begin(); it != m_inputLast.end(); ++it)
        if (it.key().startsWith("0:"))
            it.value() = 0;
    if (changed)
        broadcast("input", "keypad.state", keypadState());
}

void LdcApi::keypadTick()
{
#ifdef Q_OS_LINUX
    const QString want = QSettings().value(kSetting).toString();
    if (want.isEmpty() || m_keypadFd >= 0)
        return;
    QJsonObject dev;
    for (const QJsonValue &v : keypadDevices())
        if (v.toObject().value("id").toString() == want)
            dev = v.toObject();
    if (dev.isEmpty())
    {
        if (m_keypadError.isEmpty() || m_keypadError.startsWith("Gerät"))
            keypadClose(QStringLiteral("Gerät nicht angeschlossen"));
        return;
    }
    const bool noGrab = qEnvironmentVariableIntValue("LDC_KEYPAD_NOGRAB") == 1;
    const QByteArray path = QFile::encodeName(dev.value("path").toString());
    // Test (FIFO): lesen und schreiben öffnen, sonst meldet die leere FIFO ständig „Ende“
    const int fd = ::open(path.constData(), (noGrab ? O_RDWR : O_RDONLY) | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0)
    {
        keypadClose(errno == EACCES || errno == EPERM
                    ? QStringLiteral("Keine Berechtigung – den Benutzer in die Gruppe „input“ aufnehmen (sudo usermod -aG input $USER) und neu anmelden")
                    : QStringLiteral("Gerät lässt sich nicht öffnen: %1").arg(QString::fromLocal8Bit(strerror(errno))));
        return;
    }
    if (!noGrab && ioctl(fd, EVIOCGRAB, 1) != 0)
    {
        const int e = errno;
        ::close(fd);
        keypadClose(e == EBUSY ? QStringLiteral("Ein anderes Programm hat das Gerät schon für sich übernommen")
                               : QStringLiteral("Gerät lässt sich nicht exklusiv übernehmen: %1").arg(QString::fromLocal8Bit(strerror(e))));
        return;
    }
    m_keypadFd = fd;
    m_keypadPath = dev.value("path").toString();
    m_keypadName = dev.value("name").toString();
    m_keypadError.clear();
    auto *n = new QSocketNotifier(fd, QSocketNotifier::Read, this);
    connect(n, &QSocketNotifier::activated, this, &LdcApi::keypadRead);
    m_keypadNotifier = n;
    broadcast("input", "keypad.state", keypadState());
#endif
}

void LdcApi::keypadRead()
{
#ifdef Q_OS_LINUX
    if (m_keypadFd < 0)
        return;
    input_event evs[64];
    for (;;)
    {
        const ssize_t n = ::read(m_keypadFd, evs, sizeof(evs));
        if (n < 0 && (errno == EAGAIN || errno == EINTR))
            return;
        if (n <= 0)
        {
            keypadClose(QStringLiteral("Gerät getrennt"));   // abgezogen: der Zeitgeber übernimmt es beim Einstecken wieder
            return;
        }
        for (int i = 0; i < int(n / ssize_t(sizeof(input_event))); i++)
        {
            const input_event &e = evs[i];
            // 1 = gedrückt, 0 = losgelassen, 2 = Wiederholung (gehalten) – Wiederholungen nicht als neue Tastendrücke
            if (e.type != EV_KEY || e.value == 2 || e.code < 1 || e.code > 512)
                continue;
            handleInput(0, e.code, e.value ? 255 : 0);
        }
    }
#endif
}

QJsonValue LdcApi::dispatchKeypad(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    if (method == "keypad.get")
    {
        QJsonObject o = keypadState();
        o.insert("devices", keypadDevices());
        return o;
    }
    if (method == "keypad.set")
    {
        const QString id = params.value("device").toString();
        if (!params.contains("device") || id.size() > 300)
        {
            errCode = "invalid"; errMsg = "\"device\" angeben (\"\" = keins)";
            return QJsonValue();
        }
        if (id.isEmpty())
            QSettings().remove(kSetting);
        else
            QSettings().setValue(kSetting, id);
        keypadClose();
        keypadTick();
        QJsonObject o = keypadState();
        o.insert("devices", keypadDevices());
        return o;
    }
    errCode = "notfound"; errMsg = "Methode unbekannt";
    return QJsonValue();
}
