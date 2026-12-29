/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_template.cpp – Projekt-Vorlagen: exportieren, teilen (Link) und prüfen (project.template.*)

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

// Konzept: Ticket „Paket 4: Projekt-Vorlagen teilen und Änderungs-Verlauf“ (lightdeck/docs/KONZEPT-IDEEN-3.md, Nr. 10).
// Eine Vorlage ist eine Datei .ldctemplate: ZIP ohne Kompression („stored“, wie web/js/zip.js) mit genau diesen Einträgen:
//   template.json  Format, Titel, Beschreibung, Gemeinde/Autor, Datum, benutzte Gerätetypen
//   project.qxw    Projekt ohne Geräte-Spezifisches (siehe sanitize), eigene Gerätetypen als <LightDeckFixtureDefs>
//   preview.jpg / preview.png  Raumbild (optional)
// Verwendet wird sie über den Teil-Import (project.merge mit fixtureMap/fixtureConvert/omitFixtures, ldcapi_merge.cpp).
// Fremde Vorlagen sind feindliche Eingabe: Größe, Zahl und Namen der Einträge, nur „stored“, CRC, Typen im JSON, Bildformat;
// Skripte (können Befehle ausführen) und Audio/Video (Pfade auf dem fremden Gerät) werden nie übernommen.

#include <QXmlStreamReader>
#include <QXmlStreamWriter>
#include <QCryptographicHash>
#include <QRandomGenerator>
#include <QJsonDocument>
#include <QJsonArray>
#include <QJsonObject>
#include <QUrl>
#include <QSet>
#include <QMap>
#include <QRegularExpression>

#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "qhttpserver/qhttprequest.h"
#include "qhttpserver/qhttpresponse.h"
#include "doc.h"
#include "fixture.h"
#include "function.h"
#include "qlcfixturedef.h"
#include "qlcfixturemode.h"

namespace
{
const int kMaxZip = 2900 * 1024;            // Datei (Base64 passt dann noch in eine WebSocket-Nachricht von 4 MB)
const int kMaxQxw = 2800 * 1024;
const int kMaxPreview = 400 * 1024;
const int kMaxJson = 64 * 1024;
const int kMaxEntries = 8;
const int kMaxShares = 5;
const int kShareMinutes = 30;
const QStringList kEntries = { "template.json", "project.qxw", "preview.jpg", "preview.png" };
/** LightDeck-Daten, die in eine Vorlage gehören (Lieder, Layouts, Pläne, Raum, Licht nach Musik, Farbmischung) */
const QStringList kExtraKeys = { "songs", "layouts", "servicePlans", "simulator", "audioTriggers", "colorMix" };

quint32 crc32(const QByteArray &data)
{
    static quint32 table[256];
    static bool init = false;
    if (!init)
    {
        for (quint32 n = 0; n < 256; n++)
        {
            quint32 c = n;
            for (int k = 0; k < 8; k++)
                c = c & 1 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            table[n] = c;
        }
        init = true;
    }
    quint32 c = 0xFFFFFFFFu;
    for (const char ch : data)
        c = table[(c ^ quint8(ch)) & 0xFF] ^ (c >> 8);
    return c ^ 0xFFFFFFFFu;
}

void put16(QByteArray &b, quint16 v) { b.append(char(v & 0xFF)); b.append(char(v >> 8)); }
void put32(QByteArray &b, quint32 v) { put16(b, quint16(v & 0xFFFF)); put16(b, quint16(v >> 16)); }
quint16 get16(const QByteArray &b, qint64 o) { return quint16(quint8(b.at(o))) | quint16(quint8(b.at(o + 1))) << 8; }
quint32 get32(const QByteArray &b, qint64 o) { return quint32(get16(b, o)) | quint32(get16(b, o + 2)) << 16; }

/** ZIP ohne Kompression (wie web/js/zip.js) */
QByteArray zipStore(const QList<QPair<QString, QByteArray>> &files)
{
    QByteArray out, central;
    const QDateTime now = QDateTime::currentDateTime();
    const quint16 time = quint16((now.time().hour() << 11) | (now.time().minute() << 5) | (now.time().second() >> 1));
    const quint16 date = quint16(((now.date().year() - 1980) << 9) | (now.date().month() << 5) | now.date().day());
    for (const auto &f : files)
    {
        const QByteArray name = f.first.toUtf8();
        const quint32 crc = crc32(f.second), offset = quint32(out.size());
        put32(out, 0x04034b50); put16(out, 20); put16(out, 0x0800); put16(out, 0); put16(out, time); put16(out, date);
        put32(out, crc); put32(out, quint32(f.second.size())); put32(out, quint32(f.second.size()));
        put16(out, quint16(name.size())); put16(out, 0);
        out += name;
        out += f.second;
        put32(central, 0x02014b50); put16(central, 20); put16(central, 20); put16(central, 0x0800); put16(central, 0);
        put16(central, time); put16(central, date); put32(central, crc);
        put32(central, quint32(f.second.size())); put32(central, quint32(f.second.size()));
        put16(central, quint16(name.size())); put16(central, 0); put16(central, 0); put16(central, 0); put16(central, 0);
        put32(central, 0); put32(central, offset);
        central += name;
    }
    const quint32 cdOffset = quint32(out.size());
    out += central;
    put32(out, 0x06054b50); put16(out, 0); put16(out, 0); put16(out, quint16(files.size())); put16(out, quint16(files.size()));
    put32(out, quint32(central.size())); put32(out, cdOffset); put16(out, 0);
    return out;
}

/** ZIP einer fremden Vorlage lesen: nur „stored“, bekannte Namen, jeder einmal, Grenzen, CRC. false = ungültig (error) */
bool zipRead(const QByteArray &zip, QHash<QString, QByteArray> &out, QString &error)
{
    auto bad = [&](const QString &msg) { error = msg; return false; };
    if (zip.size() < 22 || zip.size() > kMaxZip)
        return bad(zip.size() > kMaxZip ? QStringLiteral("Die Vorlage ist zu groß") : QStringLiteral("Die Datei ist keine Vorlage"));
    // Ende des Inhaltsverzeichnisses (höchstens 64 KB Kommentar)
    qint64 eocd = -1;
    for (qint64 i = zip.size() - 22; i >= 0 && i >= zip.size() - 22 - 65535; i--)
        if (get32(zip, i) == 0x06054b50)
        {
            eocd = i;
            break;
        }
    if (eocd < 0)
        return bad(QStringLiteral("Die Datei ist keine Vorlage"));
    const int count = get16(zip, eocd + 10);
    const qint64 cdSize = get32(zip, eocd + 12), cdOffset = get32(zip, eocd + 16);
    if (count == 0 || count > kMaxEntries || get16(zip, eocd + 8) != count)
        return bad(QStringLiteral("Die Vorlage enthält zu viele Einträge"));
    if (cdOffset + cdSize > eocd || cdOffset < 0)
        return bad(QStringLiteral("Die Vorlage ist beschädigt"));
    qint64 p = cdOffset;
    qint64 total = 0;
    for (int i = 0; i < count; i++)
    {
        if (p + 46 > eocd || get32(zip, p) != 0x02014b50)
            return bad(QStringLiteral("Die Vorlage ist beschädigt"));
        const quint16 flags = get16(zip, p + 8), method = get16(zip, p + 10);
        const quint32 crc = get32(zip, p + 16), csize = get32(zip, p + 20), usize = get32(zip, p + 24);
        const int nlen = get16(zip, p + 28), xlen = get16(zip, p + 30), clen = get16(zip, p + 32);
        const qint64 local = get32(zip, p + 42);
        if (p + 46 + nlen + xlen + clen > eocd || nlen == 0 || nlen > 64)
            return bad(QStringLiteral("Die Vorlage ist beschädigt"));
        const QString name = QString::fromUtf8(zip.mid(p + 46, nlen));
        p += 46 + nlen + xlen + clen;
        // keine Pfade, keine Ordner, nur bekannte Namen
        if (name.contains('/') || name.contains('\\') || name.contains("..") || name.contains(':') || !kEntries.contains(name))
            return bad(QStringLiteral("Die Vorlage enthält unbekannte Dateien oder Pfade (%1)").arg(name.left(64).toHtmlEscaped()));
        if (out.contains(name))
            return bad(QStringLiteral("Die Vorlage enthält „%1“ doppelt").arg(name));
        if ((flags & 0x0001) || method != 0 || csize != usize)
            return bad(QStringLiteral("Die Vorlage ist verschlüsselt oder komprimiert (nicht unterstützt)"));
        const qint64 limit = name == "template.json" ? kMaxJson : name == "project.qxw" ? kMaxQxw : kMaxPreview;
        total += usize;
        if (usize > limit || total > kMaxZip)
            return bad(QStringLiteral("„%1“ in der Vorlage ist zu groß").arg(name));
        if (local < 0 || local + 30 > cdOffset || get32(zip, local) != 0x04034b50)
            return bad(QStringLiteral("Die Vorlage ist beschädigt"));
        const qint64 data = local + 30 + get16(zip, local + 26) + get16(zip, local + 28);
        if (data + qint64(usize) > cdOffset)
            return bad(QStringLiteral("Die Vorlage ist beschädigt"));
        const QByteArray content = zip.mid(data, usize);
        if (crc32(content) != crc)
            return bad(QStringLiteral("Die Vorlage ist beschädigt (Prüfsumme)"));
        out.insert(name, content);
    }
    return true;
}

/** Text-Feld aus der Vorlage: muss Text sein (oder fehlen), höchstens max Zeichen, ohne Steuerzeichen */
bool textField(const QJsonObject &o, const QString &key, int max, bool required, QString &value, QString &error)
{
    const QJsonValue v = o.value(key);
    if (v.isUndefined() || v.isNull())
    {
        if (required)
            error = QStringLiteral("„%1“ fehlt in der Vorlage").arg(key);
        return !required;
    }
    if (!v.isString() || v.toString().size() > max || (required && v.toString().trimmed().isEmpty()))
    {
        error = QStringLiteral("„%1“ in der Vorlage ist ungültig").arg(key);
        return false;
    }
    value = v.toString();
    // Steuerzeichen sowie unsichtbare und Richtungszeichen (Titel einer fremden Vorlage sollen nichts vortäuschen)
    value.remove(QRegularExpression("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F\\x{200B}-\\x{200F}\\x{202A}-\\x{202E}\\x{2066}-\\x{2069}\\x{FEFF}]"));
    return true;
}

/** Bild (JPEG/PNG) am Anfang erkennen */
QString imageType(const QByteArray &b)
{
    if (b.startsWith("\xFF\xD8\xFF"))
        return QStringLiteral("image/jpeg");
    if (b.startsWith("\x89PNG\r\n\x1A\n"))
        return QStringLiteral("image/png");
    return QString();
}

/** Element samt Inhalt unverändert kopieren */
void copyElement(QXmlStreamReader &r, QXmlStreamWriter &w)
{
    int depth = 0;
    do
    {
        switch (r.tokenType())
        {
            case QXmlStreamReader::StartElement:
                w.writeStartElement(r.name().toString());
                w.writeAttributes(r.attributes());
                depth++;
            break;
            case QXmlStreamReader::EndElement:
                w.writeEndElement();
                depth--;
            break;
            case QXmlStreamReader::Characters:
                w.writeCharacters(r.text().toString());
            break;
            default:
            break;
        }
        if (depth == 0)
            break;
        r.readNext();
    } while (!r.atEnd());
}
}

/**
 * Dateipfade in Funktionen (<Filename> der Bild-Muster, <Source> von Audio/Video) einer fremden Datei entschärfen, bevor QLC+ sie
 * lädt: Netzwerkpfade (\\server\…, //server/…, \\?\…) – unter Windows würde schon das Öffnen die Anmeldung an den fremden
 * Rechner schicken –, Gerätedateien (/dev, /proc) und „..“ werden zum bloßen Dateinamen. baseNameOnly: immer nur der Dateiname.
 */
void LdcApi::neutralizeFilePaths(QByteArray &xml, bool baseNameOnly)
{
    if (!xml.contains("<Filename") && !xml.contains("<Source"))
        return;
    static const QRegularExpression rx("<(Filename|Source)>([^<]{0,4096})</\\1>");
    QString text = QString::fromUtf8(xml), out;
    out.reserve(text.size());
    int last = 0;
    for (auto it = rx.globalMatch(text); it.hasNext();)
    {
        const QRegularExpressionMatch m = it.next();
        QString path = m.captured(2);
        const QString plain = QString(path).replace("&amp;", "&");
        const bool risky = baseNameOnly || plain.startsWith("\\\\") || plain.startsWith("//") || plain.contains("..")
                           || plain.startsWith("/dev/") || plain.startsWith("/proc/") || plain.startsWith("/sys/")
                           || plain.contains("\\\\?\\");
        const bool web = plain.startsWith("http://", Qt::CaseInsensitive) || plain.startsWith("https://", Qt::CaseInsensitive);
        if (web && baseNameOnly)
            path.clear();   // Adresse (Video-URL) gehört nicht in eine Vorlage
        else if (!web && (risky || plain.contains("://")))   // auch file:////server/… u. Ä.
            path = plain.section(QRegularExpression("[/\\\\]"), -1).replace("&", "&amp;");
        out += text.mid(last, m.capturedStart(2) - last) + path;
        last = m.capturedEnd(2);
    }
    out += text.mid(last);
    xml = out.toUtf8();
}

/**
 * Projekt-XML für eine Vorlage: nur Creator, Engine (ohne Ausgänge, Skripte, Audio/Video), der LightDeck-Abschnitt mit den
 * Schlüsseln aus kExtraKeys (ohne Geheimnis-Felder) und <LightDeckFixtureDefs>. Leer = kein Projekt. removed zählt Weggelassenes.
 */
QByteArray LdcApi::templateSanitize(const QByteArray &xml, QJsonObject &removed) const
{
    QXmlStreamReader r(xml);
    QByteArray out;
    QXmlStreamWriter w(&out);
    w.setAutoFormatting(true);
    w.writeStartDocument();
    w.writeDTD(QStringLiteral("<!DOCTYPE Workspace>"));
    if (!r.readNextStartElement() || r.name() != QLatin1String("Workspace"))
        return QByteArray();
    int scripts = 0, media = 0, outputs = 0, other = 0;
    w.writeStartElement(QStringLiteral("Workspace"));
    w.writeAttributes(r.attributes());
    while (r.readNextStartElement())
    {
        const QString tag = r.name().toString();
        if (tag == "LightDeckFixtureDefs")
            copyElement(r, w);
        else if (tag == "Creator")
        {
            // Programm und Fassung behalten, nicht den Anmeldenamen des Rechners (Author)
            w.writeStartElement(tag);
            while (r.readNextStartElement())
            {
                const QString sub = r.name().toString();
                const QString text = r.readElementText(QXmlStreamReader::SkipChildElements);
                if (sub == "Name" || sub == "Version")
                    w.writeTextElement(sub, text.left(100));
            }
            w.writeEndElement();
        }
        else if (tag == "Engine")
        {
            w.writeStartElement(tag);
            w.writeAttributes(r.attributes());
            while (r.readNextStartElement())
            {
                const QString sub = r.name().toString();
                if (sub == "InputOutputMap")
                {
                    // Universes nur mit Namen und Nummer – Eingänge, Ausgänge, Rückmeldungen und ihre Einstellungen gehören dem Gerät
                    w.writeStartElement(sub);
                    while (r.readNextStartElement())
                    {
                        if (r.name() == QLatin1String("Universe"))
                        {
                            w.writeStartElement(QStringLiteral("Universe"));
                            const QXmlStreamAttributes a = r.attributes();
                            for (const char *k : { "Name", "ID" })
                                if (a.hasAttribute(QLatin1String(k)))
                                    w.writeAttribute(QLatin1String(k), a.value(QLatin1String(k)).toString().left(100));
                            w.writeEndElement();
                            QXmlStreamReader::TokenType t;
                            int inner = 0;
                            while (!r.atEnd())
                            {
                                t = r.readNext();
                                if (t == QXmlStreamReader::StartElement)
                                {
                                    inner++;
                                    if (r.name() == QLatin1String("Output") || r.name() == QLatin1String("Input")
                                        || r.name() == QLatin1String("Feedback"))
                                        outputs++;
                                }
                                else if (t == QXmlStreamReader::EndElement && inner-- == 0)
                                    break;
                            }
                        }
                        else
                            r.skipCurrentElement();
                    }
                    w.writeEndElement();
                }
                else if (sub == "Function")
                {
                    const QString type = r.attributes().value("Type").toString();
                    if (type == "Script")
                    {
                        scripts++;
                        r.skipCurrentElement();
                    }
                    else if (type == "Audio" || type == "Video")
                    {
                        media++;
                        r.skipCurrentElement();
                    }
                    else
                        copyElement(r, w);
                }
                else if (sub == "Fixture" || sub == "FixtureGroup" || sub == "ChannelsGroup" || sub == "Palette")
                    copyElement(r, w);
                else
                {
                    other++;
                    r.skipCurrentElement();
                }
            }
            w.writeEndElement();
        }
        else if (tag == LdcProjectData::xmlTag())
        {
            const QString text = r.readElementText();
            const QJsonObject all = QJsonDocument::fromJson(text.toUtf8()).object();
            QJsonObject keep;
            for (const QString &k : kExtraKeys)
                if (all.contains(k))
                    keep.insert(k, LdcProjectData::scrubSecrets(all.value(k)));
            // Besetzung der Lieder (Namen von Mitwirkenden) bleibt in der Gemeinde
            QJsonArray songs = keep.value("songs").toArray();
            for (int i = 0; i < songs.size(); i++)
            {
                QJsonObject so = songs.at(i).toObject();
                so.remove("lineup");
                songs[i] = so;
            }
            if (keep.contains("songs"))
                keep.insert("songs", songs);
            other += all.size() - keep.size();
            if (!keep.isEmpty())
            {
                w.writeStartElement(LdcProjectData::xmlTag());
                w.writeAttribute(QStringLiteral("Version"), QStringLiteral("1"));
                w.writeCharacters(QString::fromUtf8(QJsonDocument(keep).toJson(QJsonDocument::Compact)));
                w.writeEndElement();
            }
        }
        else
        {
            other++;
            r.skipCurrentElement();   // Virtual Console, Simple Desk … gehören zur Oberfläche des Geräts
        }
    }
    if (r.hasError())
        return QByteArray();
    w.writeEndElement();
    w.writeEndDocument();
    neutralizeFilePaths(out, true);   // Bilder der RGB-Muster: nur der Dateiname, kein Pfad des Geräts
    removed = QJsonObject{ { "scripts", scripts }, { "media", media }, { "outputs", outputs }, { "other", other } };
    return out;
}

QJsonValue LdcApi::dispatchTemplate(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto fail = [&](const QString &code, const QString &msg) { errCode = code; errMsg = msg; return QJsonValue(); };

    if (method == "project.template.export")
    {
        QString title, description, author, error;
        if (!textField(params, "title", 120, true, title, error) || !textField(params, "description", 2000, false, description, error)
            || !textField(params, "author", 120, false, author, error))
            return fail("invalid", error.replace(" in der Vorlage", QString()));
        // Vorschaubild als data:-URL (JPEG/PNG), optional
        QByteArray preview;
        const QString pv = params.value("preview").toString();
        if (!pv.isEmpty())
        {
            static const QRegularExpression rx("^data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)$");
            const QRegularExpressionMatch m = pv.size() < kMaxPreview * 2 ? rx.match(pv) : QRegularExpressionMatch();
            preview = m.hasMatch() ? QByteArray::fromBase64(m.captured(2).toLatin1()) : QByteArray();
            if (preview.isEmpty() || preview.size() > kMaxPreview || imageType(preview).isEmpty())
                return fail("invalid", "Das Vorschaubild ist ungültig oder zu groß");
        }
        QByteArray xml;
        emit requestProjectXml(xml);
        if (xml.isEmpty())
            return fail("failed", "Projekt konnte nicht exportiert werden");
        int defs = 0;
        insertFixtureDefs(xml, m_doc->fixtures(), defs);   // eigene Gerätetypen mitliefern (ldcapi_merge.cpp)
        QJsonObject removed;
        const QByteArray clean = templateSanitize(xml, removed);
        if (clean.isEmpty())
            return fail("failed", "Projekt konnte nicht exportiert werden");
        if (clean.size() > kMaxQxw)
            return fail("invalid", "Das Projekt ist zu groß für eine Vorlage");
        // benutzte Gerätetypen
        QMap<QString, QJsonObject> types;
        for (const Fixture *fx : m_doc->fixtures())
        {
            const QLCFixtureDef *d = fx->fixtureDef();
            const QString manu = d ? d->manufacturer() : QStringLiteral("Generic"), model = d ? d->model() : QStringLiteral("Generic");
            const QString mode = fx->fixtureMode() ? fx->fixtureMode()->name() : QString();
            const QString key = manu + "\n" + model + "\n" + mode;
            QJsonObject t = types.value(key, QJsonObject{ { "manufacturer", manu }, { "model", model }, { "mode", mode },
                                                         { "channels", qint64(fx->channels()) }, { "count", 0 },
                                                         { "user", d && d->isUser() } });
            t.insert("count", t.value("count").toInt() + 1);
            types.insert(key, t);
        }
        QJsonArray typeList;
        for (const QJsonObject &t : types)
            typeList.append(t);
        const LdcProjectData *pd = LdcProjectData::forDoc(m_doc);
        int functions = 0;
        for (const Function *f : m_doc->functions())
            functions += f->type() == Function::ScriptType || f->type() == Function::AudioType || f->type() == Function::VideoType ? 0 : 1;
        const QJsonObject meta{ { "format", "lightdeck-template" }, { "version", 1 }, { "title", title.trimmed() },
                                { "description", description }, { "author", author.trimmed() },
                                { "created", QDateTime::currentDateTimeUtc().toString(Qt::ISODate) },
                                { "fixtures", m_doc->fixtures().size() }, { "functions", functions },
                                { "songs", pd->value("songs").toArray().size() }, { "layouts", pd->value("layouts").toArray().size() },
                                { "fixtureTypes", typeList }, { "definitions", defs } };
        QList<QPair<QString, QByteArray>> files{ { "template.json", QJsonDocument(meta).toJson(QJsonDocument::Indented) },
                                                 { "project.qxw", clean } };
        if (!preview.isEmpty())
            files.append({ imageType(preview) == "image/png" ? "preview.png" : "preview.jpg", preview });
        const QByteArray zip = zipStore(files);
        if (zip.size() > kMaxZip)
            return fail("invalid", "Das Projekt ist zu groß für eine Vorlage");
        QString fileName = title.trimmed();
        fileName.replace(QRegularExpression("[^\\p{L}\\p{N} ._()-]"), "-");
        fileName = fileName.left(60).trimmed() + ".ldctemplate";
        QJsonObject out{ { "name", fileName }, { "size", zip.size() }, { "data", QString::fromLatin1(zip.toBase64()) },
                         { "meta", meta }, { "removed", removed } };
        // "share": für 30 Minuten unter einem Zufalls-Link bereitstellen (höchstens 5 gleichzeitig, älteste fällt weg)
        if (params.value("share").toBool())
        {
            const QDateTime now = QDateTime::currentDateTimeUtc();
            for (auto it = m_templateShares.begin(); it != m_templateShares.end();)
                it = it->expires < now ? m_templateShares.erase(it) : std::next(it);
            while (m_templateShares.size() >= kMaxShares)
            {
                auto oldest = m_templateShares.begin();
                for (auto it = m_templateShares.begin(); it != m_templateShares.end(); ++it)
                    if (it->expires < oldest->expires)
                        oldest = it;
                m_templateShares.erase(oldest);
            }
            QByteArray raw(24, 0);
            for (char &c : raw)
                c = char(QRandomGenerator::system()->bounded(256));
            const QString token = QString::fromLatin1(raw.toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals));
            TemplateShare s;
            s.zip = zip;
            s.name = fileName;
            s.expires = now.addSecs(kShareMinutes * 60);
            m_templateShares.insert(QCryptographicHash::hash(token.toLatin1(), QCryptographicHash::Sha256), s);
            out.insert("share", QJsonObject{ { "path", "/api/v2/template/" + token }, { "expires", s.expires.toString(Qt::ISODate) } });
        }
        return out;
    }

    if (method == "project.template.unshare")
    {
        const QString path = params.value("path").toString();
        const QString token = path.section('/', -1);
        const bool removedShare = !token.isEmpty() && m_templateShares.remove(QCryptographicHash::hash(token.toLatin1(), QCryptographicHash::Sha256)) > 0;
        return QJsonObject{ { "removed", removedShare } };
    }

    if (method == "project.template.read")
    {
        const QJsonValue dv = params.value("data");
        if (!dv.isString())
            return fail("invalid", "\"data\" fehlt (Vorlage als Base64)");
        if (dv.toString().size() > (kMaxZip / 3 + 2) * 4)
            return fail("invalid", "Die Vorlage ist zu groß");
        const QByteArray zip = QByteArray::fromBase64(dv.toString().toLatin1());
        QHash<QString, QByteArray> files;
        QString error;
        if (!zipRead(zip, files, error))
            return fail("invalid", error);
        if (!files.contains("template.json") || !files.contains("project.qxw"))
            return fail("invalid", "Die Datei ist keine Vorlage (template.json oder project.qxw fehlt)");
        QJsonParseError perr;
        const QJsonDocument jd = QJsonDocument::fromJson(files.value("template.json"), &perr);
        if (!jd.isObject())
            return fail("invalid", "template.json ist kein JSON-Objekt");
        const QJsonObject m = jd.object();
        if (m.value("format").toString() != "lightdeck-template")
            return fail("invalid", "Die Datei ist keine Vorlage von LightDeck Console");
        if (!m.value("version").isDouble() || m.value("version").toInt() < 1)
            return fail("invalid", "„version“ in der Vorlage ist ungültig");
        if (m.value("version").toInt() > 1)
            return fail("invalid", "Die Vorlage stammt aus einer neueren Fassung von LightDeck Console");
        QString title, description, author, created;
        if (!textField(m, "title", 120, true, title, error) || !textField(m, "description", 2000, false, description, error)
            || !textField(m, "author", 120, false, author, error) || !textField(m, "created", 40, false, created, error))
            return fail("invalid", error);
        QJsonArray types;
        const QJsonValue tv = m.value("fixtureTypes");
        if (!tv.isUndefined() && !tv.isArray())
            return fail("invalid", "„fixtureTypes“ in der Vorlage ist ungültig");
        if (tv.toArray().size() > 500)
            return fail("invalid", "Die Vorlage enthält zu viele Einträge");
        for (const QJsonValue &v : tv.toArray())
        {
            const QJsonObject t = v.toObject();
            QString manu, model, mode;
            if (!v.isObject() || !textField(t, "manufacturer", 200, true, manu, error) || !textField(t, "model", 200, true, model, error)
                || !textField(t, "mode", 200, false, mode, error) || (t.contains("count") && !t.value("count").isDouble()))
                return fail("invalid", "„fixtureTypes“ in der Vorlage ist ungültig");
            types.append(QJsonObject{ { "manufacturer", manu }, { "model", model }, { "mode", mode },
                                      { "count", qBound(0, t.value("count").toInt(), 10000) } });
        }
        // Projekt: grob zählen wie der Teil-Import, dann nochmals bereinigen (fremde Vorlage könnte Skripte enthalten)
        const QByteArray &rawXml = files.value("project.qxw");
        if (!rawXml.contains("<Workspace"))
            return fail("invalid", "project.qxw in der Vorlage ist kein Projekt");
        if (rawXml.count("<Fixture>") > 10000 || rawXml.count("<Function ") > 20000 || rawXml.count("<Step ") > 200000)
            return fail("invalid", "Die Vorlage enthält zu viele Einträge");
        QJsonObject removed;
        const QByteArray clean = templateSanitize(rawXml, removed);
        if (clean.isEmpty())
            return fail("invalid", "project.qxw in der Vorlage ist fehlerhaft");
        QString preview;
        for (const QString &n : { QStringLiteral("preview.jpg"), QStringLiteral("preview.png") })
            if (files.contains(n))
            {
                const QString type = imageType(files.value(n));
                if (type.isEmpty())
                    return fail("invalid", "Das Vorschaubild der Vorlage ist ungültig");
                preview = "data:" + type + ";base64," + QString::fromLatin1(files.value(n).toBase64());
            }
        return QJsonObject{ { "meta", QJsonObject{ { "title", title }, { "description", description }, { "author", author },
                                                   { "created", created }, { "fixtureTypes", types },
                                                   { "fixtures", qBound(0, m.value("fixtures").toInt(), 100000) },
                                                   { "functions", qBound(0, m.value("functions").toInt(), 100000) },
                                                   { "songs", qBound(0, m.value("songs").toInt(), 100000) } } },
                            { "preview", preview.isEmpty() ? QJsonValue() : QJsonValue(preview) },
                            { "xml", QString::fromUtf8(clean) }, { "removed", removed } };
    }
    return fail("unknown", "Unbekannte Methode " + method);
}

bool LdcApi::handleTemplateHttp(QHttpRequest *req, QHttpResponse *resp)
{
    const QString path = req->url().path();
    if (!path.startsWith("/api/v2/template/"))
        return false;
    // Link aus project.template.export {share}: der Zufallsteil ist die Berechtigung (30 Minuten gültig)
    const QString token = path.mid(17);
    static const QRegularExpression rx("^[A-Za-z0-9_-]{16,64}$");
    const QByteArray key = QCryptographicHash::hash(token.toLatin1(), QCryptographicHash::Sha256);
    auto it = rx.match(token).hasMatch() && req->methodString() == "HTTP_GET" ? m_templateShares.find(key) : m_templateShares.end();
    if (it != m_templateShares.end() && it->expires < QDateTime::currentDateTimeUtc())
    {
        m_templateShares.erase(it);
        it = m_templateShares.end();
    }
    if (it == m_templateShares.end())
    {
        const QByteArray body("Vorlage nicht gefunden oder Link abgelaufen\n");
        resp->setHeader("Content-Type", "text/plain; charset=utf-8");
        resp->setHeader("Content-Length", QString::number(body.size()));
        resp->writeHead(404);
        resp->end(body);
        return true;
    }
    resp->setHeader("Content-Type", "application/zip");
    resp->setHeader("Cache-Control", "no-store");
    resp->setHeader("X-Content-Type-Options", "nosniff");
    resp->setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + QString::fromLatin1(QUrl::toPercentEncoding(it->name)));
    resp->setHeader("Content-Length", QString::number(it->zip.size()));
    resp->writeHead(200);
    resp->end(it->zip);
    return true;
}
