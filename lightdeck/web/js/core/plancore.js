// LightDeck Console – gemeinsamer Kern des Gottesdienst-Planers (Einrichten › Gottesdienst › Planer): Liedliste lesen,
// Stimmung vorschlagen, Lieder aus der Bibliothek zuordnen, Ablauf-Schritte und gespeicherten Plan bauen.
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt von service.js (Browser) UND vom Server (MCP-Werkzeug plan_service
// über QJSEngine). Regeln für js/core/ (Sprachumfang von QJSEngine/Qt 6.4): siehe colorcore.js.
import { joinNote } from './notecore.js';

export const normT = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const words = (s) => normT(s).replace(/[^a-z0-9äöüß ]/g, ' ').split(' ').filter((w) => w.length >= 4);

/** Funktionsarten, die als Stimmung eines Punkts taugen */
export const MOOD_TYPES = ['Scene', 'Chaser', 'Sequence', 'RGBMatrix', 'EFX', 'Collection', 'Show'];

/**
 * passende Stimmung zu einem Titel: zuletzt gewählt (gemerkt oder aus früheren Abläufen) → Funktion mit dem Namen im Titel
 * bzw. gemeinsamen Wörtern → Standard (nur bei Liedern). history: [{ title, function }] neueste zuerst.
 */
export function suggestMood(title, type, moods, fns, def, history = []) {
  const nt = normT(title);
  const ok = (id) => fns.some((f) => f.id === id);
  const exact = moods.find((m) => normT(m.title) === nt && ok(m.function)) || history.find((h) => normT(h.title) === nt && ok(h.function));
  if (exact) return exact.function;
  const near = moods.find((m) => normT(m.title).length >= 4 && (nt.includes(normT(m.title)) || normT(m.title).includes(nt)) && ok(m.function));
  if (near) return near.function;
  const byName = fns.filter((f) => f.name.length >= 4).find((f) => nt.includes(normT(f.name)) || (type !== 'song' && normT(f.name).includes(nt) && nt.length >= 4));
  if (byName) return byName.id;
  // gemeinsame Wörter zwischen Titel und Szenen-Name (z. B. „Großer Gott, wir loben dich“ ↔ „Großer Gott festlich“)
  const tw = words(title);
  let best = null, score = 0;
  for (const f of fns) { const n = words(f.name).filter((w) => tw.includes(w)).length; if (n > score) { score = n; best = f; } }
  if (best && score >= 1 && tw.length) return best.id;
  return type === 'song' && def !== '' && def !== undefined && def !== null ? Number(def) : null;
}

/** Liedliste aus Text: eine Zeile je Punkt; „Predigt“, „Gebet“ … als Programmpunkt, sonst Lied. Nummern/Spiegelstriche weg. */
export function parseList(text) {
  const items = ['predigt', 'gebet', 'lesung', 'begrüßung', 'abkündigung', 'segen', 'kollekte', 'andacht', 'abendmahl', 'taufe', 'anspiel', 'pause', 'moderation', 'vorspiel', 'nachspiel'];
  /* ausdrücklich: „Lied: …“ bzw. „Punkt: …“ / „Programmpunkt: …“ (auch englisch „Song:“ / „Item:“) vorne an der Zeile */
  const FORCE = /^(lied|song|punkt|programmpunkt|item)\s*:\s*/i;
  return String(text).split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]\s*|\d{1,3}[.)]\s+|EG\s*\d+:?\s*)/i, '').trim()).filter(Boolean).slice(0, 80)
    .map((line) => {
      const m = line.match(FORCE), title = (m ? line.slice(m[0].length) : line).trim();
      const type = m ? (/^(lied|song)$/i.test(m[1]) ? 'song' : 'item') : items.some((w) => normT(title).startsWith(w)) ? 'item' : 'song';
      return { title: title.slice(0, 200), type, note: '' };
    }).filter((r) => r.title);
}

/** Liedname aus einem Titel: Nummern vorne weg („1.“, „2)“, „EG 123:“, „Nr. 4 –“, „#5“, Spiegelstriche), Leerraum zusammenfassen */
export function cleanTitle(title) {
  let s = String(title || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(/^[-*•–—]\s+/, '')
      .replace(/^(?:EG|GL|KAA|FJ|Nr\.?|No\.?|#)\s*\d{1,4}[a-z]?\s*[.):]?\s*(?:[-–—]\s+)?/i, '')
      .replace(/^\d{1,3}[a-z]?(?:[.)](?!\d)\s*|:(?!\d)\s*|\s+[-–—]\s+)/i, '')
      .trim();
    if (s === before) break;
  }
  return s || String(title || '').trim();
}

// ---------------------------------------------------------------- Zuordnung zur Lied-Bibliothek (Einrichten › Lieder)
// ctx = { library: Lieder (project.extra "songs"), fns: Funktionen (Stimmungs-Arten), moods: "songMoods", plans: "servicePlans", def: Standard-Stimmung }

/** Lied aus der Bibliothek zum Titel (mit vorhandenem Lied-Ablauf) */
export function libSong(ctx, title) {
  const nt = normT(title);
  return nt ? ctx.library.find((s) => normT(s.title) === nt && ctx.fns.some((f) => f.id === s.chaser)) || null : null;
}
/** Liedname einer Zeile (Ziel in Einrichten › Lieder): selbst eingetragen, sonst der Titel ohne Nummern vorne */
export const rowTarget = (r) => (r.song !== undefined && r.song !== null && String(r.song).trim() ? String(r.song).replace(/\s+/g, ' ').trim() : cleanTitle(r.title));
/** Lied der Zeile: über den Liednamen, sonst über den Titel */
export const rowSong = (ctx, r) => (r.type === 'song' ? libSong(ctx, rowTarget(r)) || libSong(ctx, r.title) : null);
/** Zeile, für die es noch kein Lied gibt (und kein gleichnamiges in der Bibliothek) */
export const needsSong = (ctx, r) => r.type === 'song' && !!r.title.trim() && !!rowTarget(r) && !rowSong(ctx, r) && !ctx.library.some((x) => normT(x.title) === normT(rowTarget(r)));
/** neue Lieder je Liedname (gleiche Namen nur einmal). Die gewählte Stimmung geht nicht verloren: eine Szene wird die Basis,
    jede andere Stimmung (Ablauf, RGB-Muster, Bewegung, Kollektion …) wird Effekt in allen Teilen (look) – sonst bekäme das Lied
    kein Licht und die Zeile verlöre ihre Stimmung, sobald der (leere) Lied-Ablauf sie ersetzt. */
export function newSongsFor(ctx, rows) {
  const m = new Map();
  const songCh = new Set(ctx.library.map((x) => x.chaser));
  for (const r of rows) if (needsSong(ctx, r)) {
    const k = normT(rowTarget(r)); if (m.has(k)) continue;
    const f = ctx.fns.find((x) => x.id === r.mood);
    const scene = f && f.type === 'Scene';
    m.set(k, { title: rowTarget(r), base: scene ? r.mood : null, look: f && !scene && !songCh.has(f.id) ? r.mood : null });
  }
  return [...m.values()];
}
/** frühere Zuordnungen (neueste zuerst): aus gespeicherten Abläufen */
export function planHistory(plans) {
  const out = [];
  for (const p of [...plans].sort((a, b) => String(b.date).localeCompare(String(a.date))))
    for (const r of p.rows || []) if (r.mood !== null && r.mood !== undefined) out.push({ title: r.title, function: r.mood, plan: p.name });
  return out;
}
/* Lied-Abläufe („Lied: …“) nur über den genauen Titel, nicht über ähnliche Wörter (sonst bekäme jedes „… Lied“ irgendein Lied) */
export function suggestFor(ctx, it) {
  const ls = rowSong(ctx, it); if (ls) return ls.chaser;
  const songCh = new Set(ctx.library.map((x) => x.chaser));
  return suggestMood(it.title, it.type, ctx.moods, ctx.fns.filter((f) => !songCh.has(f.id)), ctx.def, planHistory(ctx.plans));
}

/**
 * „✓ Ablauf erstellen“ ohne Server-Aufrufe: Schritte des Ablaufs, gespeicherter Plan und gemerkte Zuordnungen.
 * @param {{rows, name, fadeS, text, plans, moods, chaser, chaserName, planId}} o  chaser/chaserName = angelegter bzw. geänderter Ablauf
 * @returns {{plan, plans, moods}}
 */
export function planRecord(o) {
  const used = o.rows.filter((r) => r.mood !== null && r.title.trim());
  const plan = { id: o.planId || 'pl' + Date.now().toString(36), name: o.chaserName || o.name, chaser: o.chaser, date: new Date().toISOString(), fade: o.fadeS,
    text: String(o.text || '').slice(0, 20000), rows: o.rows.filter((r) => r.title.trim()).map((r) => {
      const row = { title: r.title.trim(), type: r.type, mood: r.mood };
      if (r.type === 'song') row.song = rowTarget(r);
      if (r.note && String(r.note).trim()) row.note = String(r.note).trim().slice(0, 400);   /* Notiz der Zeile (geht als weitere Zeilen in die Schritt-Notiz) */
      return row;
    }) };
  const plans = o.plans.filter((p) => p.id !== plan.id).concat([plan]).slice(-200);
  // Zuordnung Lied → Stimmung merken (für das nächste Mal und die Kopplung an die Präsentation)
  const next = o.moods.filter((m) => !used.some((r) => r.type === 'song' && normT(r.title) === normT(m.title)));
  for (const r of used) if (r.type === 'song') next.push({ title: r.title.trim(), function: r.mood });
  return { plan, plans, moods: next.slice(-500) };
}
/** Schritte des Ablaufs aus den Zeilen (nur Punkte mit Stimmung); Schritt-Notiz = Titel + (ab Zeile 2) Notiz der Zeile */
export const planSteps = (rows, fadeS) => rows.filter((r) => r.mood !== null && r.title.trim())
  .map((r) => ({ function: r.mood, note: joinNote(r.title, r.note), fadeIn: Math.max(0, Number(fadeS) || 0) * 1000, hold: null }));

/** „Liste übernehmen“ in einen leeren Planer: Zeilen mit vorgeschlagener Stimmung */
export const planRows = (ctx, text) => parseList(text).map((it) => Object.assign({}, it, { mood: suggestFor(ctx, it) }));
/** nach dem Anlegen neuer Lieder (Titel normT in titles): deren Lied-Ablauf als Stimmung nehmen (wie „🎵＋ Alle neuen Lieder anlegen“) */
export function assignNewSongs(ctx, rows, titles) {
  for (const r of rows) { if (r.type !== 'song' || !titles.includes(normT(rowTarget(r)))) continue; const ls = rowSong(ctx, r); if (ls) { r.mood = ls.chaser; r.auto = false; } }
  return rows;
}
