/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcapi_songs.cpp – Lieder mit Teilen bedienen (song.*), Zustand als Ereignis song.state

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

// Konzept: lightdeck/docs/KONZEPT-LIEDER-AUSWAHL.md, A.4. Die Lieder pflegt die Weboberfläche (js/songs.js) in project.extra "songs":
//   [{ id, title, chaser, base, parts: [{ id, kind, name, color, scene, coll }], order: [Teil-IDs] }]
// Jedes Lied ist ein QLC+-Ablauf „Lied: <Titel>“ mit einem Schritt je Eintrag der Reihenfolge (Halten ∞). Ein Gottesdienst-Ablauf
// (Planer) ist ein Ablauf, dessen Schritte Lied-Abläufe sein können – QLC+ startet sie dann als Kind-Funktion.
//
// Springen innerhalb eines laufenden Gottesdienst-Ablaufs: Läuft das Ziel-Lied schon (als Schritt des Gottesdienstes), bekommt
// nur der Lied-Ablauf den neuen Schritt. Sonst bekommt der Lied-Ablauf den gewünschten Teil als Start-Schritt (wirkt, sobald QLC+
// ihn startet) und der Gottesdienst-Ablauf springt auf den Schritt mit diesem Lied – das bisherige Lied beendet QLC+ dabei selbst.
// Ein Lied, das im laufenden Gottesdienst nicht vorkommt, läuft allein: der Gottesdienst-Ablauf und andere Lieder werden gestoppt.
// „Weiter“ am Ende eines Lieds bleibt auf dem letzten Teil stehen (Entscheidung des Users); das nächste Lied wechselt nur bewusst.

#include <QTimer>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include "ldcapi.h"
#include "ldcprojectdata.h"
#include "doc.h"
#include "function.h"
#include "chaser.h"
#include "chaserstep.h"
#include "chaseraction.h"
#include "mastertimer.h"

namespace
{
struct SongPart
{
    QString id, kind, name, color;
};

struct SongInfo
{
    QJsonObject song;
    Chaser *chaser = nullptr;
    QList<SongPart> steps;   ///< je Schritt des Lied-Ablaufs der Teil
    QString id() const { return song.value("id").toString(); }
};

qint64 idOf(const QJsonValue &v)
{
    return v.isDouble() ? v.toInteger(-1) : -1;
}

SongInfo songInfo(Doc *doc, const QJsonObject &s)
{
    SongInfo info;
    info.song = s;
    const qint64 cid = idOf(s.value("chaser"));
    if (cid >= 0)
        info.chaser = qobject_cast<Chaser *>(doc->function(quint32(cid)));
    if (info.chaser != nullptr && info.chaser->type() != Function::ChaserType)
        info.chaser = nullptr;
    QHash<QString, QJsonObject> parts;
    for (const QJsonValue &pv : s.value("parts").toArray())
        parts.insert(pv.toObject().value("id").toString(), pv.toObject());
    auto partJson = [](const QJsonObject &p) {
        return SongPart{ p.value("id").toString(), p.value("kind").toString(), p.value("name").toString(), p.value("color").toString() };
    };
    // Reihenfolge wie js/songs.js den Ablauf baut: nur Teile mit Funktion (Effekt-Kollektion, Teil-Szene oder Basis)
    QList<SongPart> order;
    QList<quint32> fids;
    for (const QJsonValue &ov : s.value("order").toArray())
    {
        const QJsonObject p = parts.value(ov.toString());
        if (p.isEmpty())
            continue;
        qint64 fid = idOf(p.value("coll"));
        if (fid < 0)
            fid = idOf(p.value("scene"));
        if (fid < 0)
            fid = idOf(s.value("base"));
        if (fid < 0 || doc->function(quint32(fid)) == nullptr)
            continue;
        order.append(partJson(p));
        fids.append(quint32(fid));
    }
    if (info.chaser == nullptr)
        return info;
    const int count = info.chaser->stepsCount();
    if (count == order.size())
    {
        info.steps = order;
        return info;
    }
    // Ablauf weicht ab (z. B. von Hand geändert): je Schritt den passenden Teil über Funktion bzw. Notiz suchen
    for (int i = 0; i < count; i++)
    {
        const ChaserStep *cs = info.chaser->stepAt(i);
        const QString title = cs->note.section('\n', 0, 0).trimmed();   // erste Zeile = Titel, weitere Zeilen = Notiz
        SongPart sp;
        for (int k = 0; k < order.size(); k++)
            if (fids.at(k) == cs->fid || order.at(k).name == title)
            {
                sp = order.at(k);
                break;
            }
        if (sp.id.isEmpty())
            sp.name = title;
        info.steps.append(sp);
    }
    return info;
}

QList<SongInfo> allSongs(Doc *doc)
{
    QList<SongInfo> out;
    for (const QJsonValue &v : LdcProjectData::forDoc(doc)->value("songs").toArray())
        if (v.isObject())
            out.append(songInfo(doc, v.toObject()));
    return out;
}

const SongInfo *songByChaser(const QList<SongInfo> &songs, quint32 fid)
{
    for (const SongInfo &s : songs)
        if (s.chaser != nullptr && s.chaser->id() == fid)
            return &s;
    return nullptr;
}

const SongInfo *songById(const QList<SongInfo> &songs, const QString &id)
{
    for (const SongInfo &s : songs)
        if (s.id() == id)
            return &s;
    return nullptr;
}

/** laufender Gottesdienst-Ablauf: ein Ablauf (kein Lied), der Lied-Abläufe als Schritte hat */
Chaser *runningService(Doc *doc, const QList<SongInfo> &songs)
{
    Chaser *first = nullptr;
    for (Function *f : doc->functions())
    {
        Chaser *c = qobject_cast<Chaser *>(f);
        if (c == nullptr || c->type() != Function::ChaserType || !c->isRunning() || songByChaser(songs, c->id()) != nullptr)
            continue;
        bool hasSong = false;
        for (const ChaserStep &cs : c->steps())
            hasSong = hasSong || songByChaser(songs, cs.fid) != nullptr;
        if (!hasSong)
            continue;
        const int cur = c->currentStepIndex();
        if (cur >= 0 && cur < c->stepsCount() && songByChaser(songs, c->stepAt(cur)->fid) != nullptr)
            return c;   // steht gerade auf einem Lied
        if (first == nullptr)
            first = c;
    }
    return first;
}

ChaserAction stepAction(int index)
{
    ChaserAction a;
    a.m_action = ChaserSetStepIndex;
    a.m_stepIndex = index;
    a.m_masterIntensity = 1.0;
    a.m_stepIntensity = 1.0;
    a.m_fadeMode = Chaser::FromFunction;
    return a;
}
}

/// Aktueller Schritt eines laufenden Lied-Ablaufs. Ein eben befohlener Sprung gilt schon, auch wenn QLC+ ihn erst im
/// nächsten Takt ausführt – sonst würde ein schnelles „Weiter“ vom alten Schritt aus rechnen.
int LdcApi::songStepIndex(Chaser *ch)
{
    const int now = ch->currentStepIndex();
    auto it = m_songJump.find(ch->id());
    if (it == m_songJump.end())
        return now;
    if (now == it->second)
        return it->first;
    m_songJump.erase(it);
    return now;
}

/** aktuelles Lied ermitteln: im laufenden Gottesdienst das Lied seines Schritts, sonst ein laufendes Lied, sonst das zuletzt gewählte */
LdcApi::SongCursor LdcApi::songCursor()
{
    SongCursor c;
    const QList<SongInfo> songs = allSongs(m_doc);
    Chaser *service = runningService(m_doc, songs);
    if (service != nullptr)
    {
        c.service = service->id();
        c.serviceStep = service->currentStepIndex();
        if (c.serviceStep >= 0 && c.serviceStep < service->stepsCount())
            if (const SongInfo *s = songByChaser(songs, service->stepAt(c.serviceStep)->fid))
            {
                c.song = s->id();
                c.running = true;
                // gerade erst angesprungen und von QLC+ noch nicht gestartet: der vorgemerkte Start-Schritt
                if (s->chaser->isRunning())
                    m_songPending.remove(s->chaser->id());
                c.index = s->chaser->isRunning() ? songStepIndex(s->chaser) : m_songPending.value(s->chaser->id(), 0);
            }
    }
    if (c.song.isEmpty())
    {
        for (const SongInfo &s : songs)
            if (s.chaser != nullptr && (s.chaser->isRunning() || !s.chaser->stopped()) && (c.song.isEmpty() || s.id() == m_songCurrent))
            {
                // gerade gestartet, aber von QLC+ noch nicht übernommen (nächster Takt): der vorgemerkte Start-Schritt
                c.song = s.id();
                c.running = true;
                if (s.chaser->isRunning())
                    m_songPending.remove(s.chaser->id());
                c.index = s.chaser->isRunning() ? songStepIndex(s.chaser) : m_songPending.value(s.chaser->id(), 0);
            }
    }
    if (c.song.isEmpty() && songById(songs, m_songCurrent) != nullptr)
        c.song = m_songCurrent;
    if (c.running)
        c.index = qMax(0, c.index);
    return c;
}

QJsonObject LdcApi::songStateJson(const SongCursor &c)
{
    const QList<SongInfo> songs = allSongs(m_doc);
    const SongInfo *s = songById(songs, c.song);
    QJsonObject o{ { "song", s ? QJsonValue(s->id()) : QJsonValue() }, { "title", s ? s->song.value("title").toString() : QString() },
                   { "chaser", s && s->chaser ? QJsonValue(qint64(s->chaser->id())) : QJsonValue() },
                   { "running", s != nullptr && c.running }, { "index", s && c.running ? c.index : -1 } };
    QJsonArray parts;
    if (s != nullptr)
        for (const SongPart &p : s->steps)
            parts.append(QJsonObject{ { "part", p.id }, { "kind", p.kind }, { "name", p.name }, { "color", p.color } });
    o.insert("count", parts.size());
    o.insert("parts", parts);
    const int idx = s && c.running ? c.index : -1;
    const QJsonObject cur = idx >= 0 && idx < parts.size() ? parts.at(idx).toObject() : QJsonObject();
    o.insert("part", cur.isEmpty() ? QJsonValue() : cur.value("part"));
    o.insert("kind", cur.isEmpty() ? QJsonValue() : cur.value("kind"));
    o.insert("name", cur.isEmpty() ? QJsonValue() : cur.value("name"));
    // als Nächstes: der folgende Teil (am Ende: nichts – „Weiter“ bleibt stehen); läuft nichts: der erste Teil
    const int ni = s ? (c.running ? idx + 1 : 0) : -1;
    o.insert("next", ni >= 0 && ni < parts.size() ? QJsonValue(parts.at(ni).toObject()) : QJsonValue());
    // Lied-Liste: die Lieder des laufenden Gottesdienstes (mit Schritt), sonst die Bibliothek
    QJsonArray list;
    Chaser *service = c.service != Function::invalidId() ? qobject_cast<Chaser *>(m_doc->function(c.service)) : nullptr;
    if (service != nullptr)
    {
        int songIndex = -1;
        for (int i = 0; i < service->stepsCount(); i++)
            if (const SongInfo *x = songByChaser(songs, service->stepAt(i)->fid))
            {
                if (i == c.serviceStep)
                    songIndex = list.size();
                list.append(QJsonObject{ { "song", x->id() }, { "title", x->song.value("title").toString() }, { "step", i } });
            }
        o.insert("service", QJsonObject{ { "chaser", qint64(service->id()) }, { "name", service->name() }, { "step", c.serviceStep },
                                         { "songIndex", songIndex }, { "count", list.size() } });
    }
    else
    {
        for (const SongInfo &x : songs)
            if (x.chaser != nullptr)
                list.append(QJsonObject{ { "song", x.id() }, { "title", x.song.value("title").toString() } });
        o.insert("service", QJsonValue());
    }
    o.insert("songs", list);
    return o;
}

/** song.state an alle Geräte – gebündelt und nur bei Änderungen (Schritt-, Start- und Stopp-Signale kommen oft mehrfach) */
void LdcApi::songStateLater()
{
    if (m_songStateQueued)
        return;
    if (LdcProjectData::forDoc(m_doc)->value("songs").toArray().isEmpty() && m_songStateSent.isEmpty())
        return;
    m_songStateQueued = true;
    QTimer::singleShot(int(MasterTimer::tick()) + 10, this, [this]() {
        m_songStateQueued = false;
        const QJsonObject st = songStateJson(songCursor());
        const QByteArray sig = QJsonDocument(st).toJson(QJsonDocument::Compact);
        if (sig == m_songStateSent)
            return;
        m_songStateSent = sig;
        broadcast("functions", "song.state", st);
    });
}

QJsonValue LdcApi::dispatchSongs(const QString &method, const QJsonObject &params, QString &errCode, QString &errMsg)
{
    auto invalid = [&](const QString &msg) { errCode = "invalid"; errMsg = msg; return QJsonValue(); };
    const QList<SongInfo> songs = allSongs(m_doc);
    SongCursor cur = songCursor();
    if (method == "song.state")
        return songStateJson(cur);

    // Lied (ab Teil index) anspringen; serviceStep >= 0: diesen Schritt des Gottesdienstes nehmen
    auto go = [&](const SongInfo &s, int index, int serviceStep) -> QJsonValue {
        Chaser *ch = s.chaser;
        if (ch == nullptr || ch->stepsCount() == 0)
            return invalid(QStringLiteral("Das Lied hat noch keinen Ablauf – unter Einrichten › Lieder öffnen"));
        index = qBound(0, index, ch->stepsCount() - 1);
        Chaser *service = cur.service != Function::invalidId() ? qobject_cast<Chaser *>(m_doc->function(cur.service)) : nullptr;
        if (serviceStep < 0 && service != nullptr && !(cur.song == s.id() && cur.running))
        {
            // Schritt mit diesem Lied: der nächste ab dem aktuellen, sonst der erste
            for (int i = 0; i < service->stepsCount() && serviceStep < 0; i++)
                if (service->stepAt(i)->fid == ch->id() && i >= cur.serviceStep)
                    serviceStep = i;
            for (int i = 0; i < service->stepsCount() && serviceStep < 0; i++)
                if (service->stepAt(i)->fid == ch->id())
                    serviceStep = i;
        }
        if (cur.song == s.id() && cur.running && (ch->isRunning() || !ch->stopped()))
        {
            ch->setAction(stepAction(index));   // läuft schon (allein oder im Gottesdienst): nur der Teil
            if (!ch->isRunning())
                m_songPending.insert(ch->id(), index);
            else if (ch->currentStepIndex() != index)
                m_songJump.insert(ch->id(), qMakePair(index, ch->currentStepIndex()));
            else
                m_songJump.remove(ch->id());   // zurück auf den Schritt, auf dem QLC+ noch steht: älteren Sprung vergessen
        }
        else if (service != nullptr && serviceStep >= 0)
        {
            // steht der Ablauf noch, gilt der Schritt als Start-Schritt, sobald der Gottesdienst-Ablauf ihn startet
            m_songPending.insert(ch->id(), index);
            ch->setAction(stepAction(index));
            service->setAction(stepAction(serviceStep));
            cur.serviceStep = serviceStep;
        }
        else
        {
            // allein: andere Lieder und den Gottesdienst-Ablauf beenden
            if (service != nullptr)
                service->stop(FunctionParent::master());
            for (const SongInfo &o : songs)
                if (o.chaser != nullptr && o.chaser != ch && o.chaser->isRunning())
                    o.chaser->stop(FunctionParent::master());
            ch->setAction(stepAction(index));
            if (!ch->isRunning())
            {
                m_songPending.insert(ch->id(), index);
                ch->start(m_doc->masterTimer(), FunctionParent::master());
            }
            cur.service = Function::invalidId();
        }
        m_songCurrent = s.id();
        cur.song = s.id();
        cur.running = true;
        cur.index = index;
        songStateLater();
        return songStateJson(cur);
    };
    const SongInfo *current = songById(songs, cur.song);
    auto findSong = [&](const QJsonValue &v) -> const SongInfo * {
        if (v.isString())
            return songById(songs, v.toString());
        if (v.isDouble())
            return songByChaser(songs, quint32(v.toInteger(-1)));
        return current;
    };

    if (method == "song.go")
    {
        const SongInfo *s = findSong(params.value("song"));
        if (s == nullptr)
            return invalid(params.contains("song") ? QStringLiteral("Lied nicht gefunden") : QStringLiteral("Kein Lied gewählt"));
        int index = 0;
        if (params.contains("index"))
        {
            index = int(params.value("index").toInteger(-1));
            if (index < 0 || index >= s->steps.size())
                return invalid(QStringLiteral("Teil %1 gibt es in diesem Lied nicht").arg(index + 1));
        }
        else if (params.contains("part"))
        {
            index = -1;
            for (int i = 0; i < s->steps.size() && index < 0; i++)
                if (s->steps.at(i).id == params.value("part").toString())
                    index = i;
            if (index < 0)
                return invalid(QStringLiteral("Diesen Teil gibt es im Ablauf des Lieds nicht"));
        }
        return go(*s, index, -1);
    }
    if (method == "song.nextSong" || method == "song.prevSong")
    {
        const bool fwd = method == "song.nextSong";
        Chaser *service = cur.service != Function::invalidId() ? qobject_cast<Chaser *>(m_doc->function(cur.service)) : nullptr;
        if (service != nullptr)
        {
            // im Gottesdienst: das nächste/vorige Lied nach dem aktuellen Schritt (andere Punkte werden übersprungen)
            const int n = service->stepsCount();
            for (int i = cur.serviceStep + (fwd ? 1 : -1); i >= 0 && i < n; i += fwd ? 1 : -1)
                if (const SongInfo *s = songByChaser(songs, service->stepAt(i)->fid))
                    return go(*s, 0, i);
            return songStateJson(cur);   // kein weiteres Lied: stehen bleiben
        }
        QList<const SongInfo *> lib;
        for (const SongInfo &s : songs)
            if (s.chaser != nullptr)
                lib.append(&s);
        int at = -1;
        for (int i = 0; i < lib.size(); i++)
            if (lib.at(i)->id() == cur.song)
                at = i;
        const int to = at < 0 ? (fwd ? 0 : lib.size() - 1) : at + (fwd ? 1 : -1);
        if (to < 0 || to >= lib.size())
            return songStateJson(cur);
        return go(*lib.at(to), 0, -1);
    }
    if (current == nullptr)
    {
        if (method == "song.next")   // noch kein Lied: das erste (im Gottesdienst das nächste)
            return dispatchSongs("song.nextSong", params, errCode, errMsg);
        if (method == "song.stop" || method == "song.prev")
            return songStateJson(cur);
        return invalid(QStringLiteral("Kein Lied gewählt"));
    }
    const int count = current->steps.size();
    if (method == "song.next")
    {
        if (!cur.running)
        {
            // Gottesdienst steht auf einem anderen Punkt (z. B. Predigt): das nächste Lied; sonst das gewählte Lied von vorn
            if (cur.service != Function::invalidId())
                return dispatchSongs("song.nextSong", params, errCode, errMsg);
            return go(*current, 0, -1);
        }
        if (cur.index + 1 >= count)
            return songStateJson(cur);   // Liedende: stehen bleiben
        return go(*current, cur.index + 1, -1);
    }
    if (method == "song.prev")
    {
        if (!cur.running || cur.index <= 0)
            return songStateJson(cur);
        return go(*current, cur.index - 1, -1);
    }
    if (method == "song.kind")
    {
        const QString kind = params.value("kind").toString();
        if (kind.isEmpty())
            return invalid(QStringLiteral("\"kind\" fehlt"));
        // nächstes Vorkommen nach dem aktuellen Teil, im Lied rundherum
        const int from = cur.running ? cur.index : -1;
        for (int k = 1; k <= count; k++)
        {
            const int i = ((from + k) % count + count) % count;
            if (current->steps.at(i).kind == kind)
                return i == from ? songStateJson(cur) : go(*current, i, -1);
        }
        return invalid(QStringLiteral("Dieses Lied hat keine Teile dieser Art"));
    }
    if (method == "song.stop")
    {
        // Ausblenden mit der Überblendzeit des Teils (js/songs.js setzt sie je Schritt auch als Ausblendzeit)
        if (cur.running)
        {
            Chaser *service = cur.service != Function::invalidId() ? qobject_cast<Chaser *>(m_doc->function(cur.service)) : nullptr;
            if (service != nullptr)
                service->stop(FunctionParent::master());
            if (current->chaser != nullptr && current->chaser->isRunning())
                current->chaser->stop(FunctionParent::master());
        }
        m_songCurrent = current->id();
        cur.running = false;
        cur.service = Function::invalidId();
        songStateLater();
        return songStateJson(cur);
    }
    errCode = "unknown";
    errMsg = "Unbekannte Methode: " + method;
    return QJsonValue();
}

/// Lieder mit Ablauf für die Präsentation (js/core/presentmatch.js): [{ id, title, parts: [{ kind, name }] }], Teile = Schritte
QJsonArray LdcApi::presentSongList()
{
    QJsonArray out;
    for (const SongInfo &s : allSongs(m_doc))
    {
        if (s.chaser == nullptr || out.size() >= 2000)
            continue;
        QJsonArray parts;
        for (const SongPart &p : s.steps)
            parts.append(QJsonObject{ { "kind", p.kind }, { "name", p.name.left(80) } });
        out.append(QJsonObject{ { "id", s.id() }, { "title", s.song.value("title").toString().left(200) }, { "parts", parts } });
    }
    return out;
}

/// Gottesdienst-Abläufe mit Liedern (Folien-Zuordnung, js/core/slidemap.js): [{ id, name, running, songs: [Lied-IDs in Schritt-Reihenfolge] }]
QJsonArray LdcApi::presentPlans()
{
    QJsonArray out;
    const QList<SongInfo> songs = allSongs(m_doc);
    Chaser *service = runningService(m_doc, songs);
    for (Function *f : m_doc->functions())
    {
        Chaser *c = qobject_cast<Chaser *>(f);
        if (c == nullptr || c->type() != Function::ChaserType || songByChaser(songs, c->id()) != nullptr || out.size() >= 200)
            continue;
        QJsonArray ids;
        for (const ChaserStep &cs : c->steps())
            if (const SongInfo *s = songByChaser(songs, cs.fid))
                ids.append(s->id());
        if (!ids.isEmpty())
            out.append(QJsonObject{ { "id", qint64(c->id()) }, { "name", c->name().left(120) }, { "running", c == service }, { "songs", ids } });
    }
    return out;
}
