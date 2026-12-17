// LightDeck Console – gemeinsamer Kern für Notizen: Schritt-Notiz (Titel + Notiz), Lied-Notizen und Besetzung bereinigen.
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt im Browser (Schritt-Editor, Ablauf, Planer, Lieder) UND im Server
// (plancore.js über QJSEngine). Regeln für js/core/ (Sprachumfang von QJSEngine/Qt 6.4): siehe colorcore.js.
//
// Schritt eines Ablaufs (QLC+ ChaserStep hat nur ein Feld „note“): erste Zeile = Titel (z. B. „Evangelium“, der Planer schreibt
// dort den Liedtitel hin), alle weiteren Zeilen = Notiz für Technik/Ton („Mikro 3 an, Hall weg“). So bleibt die Notiz in QLC+
// beim Schritt gespeichert und wandert beim Verschieben mit. Alles, was den Schritt-Titel zeigt, nimmt nur die erste Zeile.
//
// Lied (project.extra „songs“): notes (Text), parts[].notes (Text), lineup: [{ name, role, place, note }] (Besetzung).

/** höchstens so lang ist die Notiz eines Schritts insgesamt (Server: 500) */
export const STEP_NOTE_MAX = 500;
export const SONG_NOTES_MAX = 2000;
export const PART_NOTES_MAX = 500;
export const LINEUP_MAX = 40;

/** Schritt-Notiz zerlegen: { title: erste Zeile, text: alle weiteren Zeilen } */
export function splitNote(note) {
  const s = String(note === null || note === undefined ? '' : note).replace(/\r\n?/g, '\n');
  const i = s.indexOf('\n');
  if (i < 0) return { title: s.trim(), text: '' };
  return { title: s.slice(0, i).trim(), text: s.slice(i + 1).replace(/^\s+|\s+$/g, '') };
}
/** Titel eines Schritts (erste Zeile der Notiz) */
export const stepTitle = (note) => splitNote(note).title;
/** Notiz eines Schritts (ohne die erste Zeile) */
export const stepText = (note) => splitNote(note).text;
/** Titel und Notiz wieder zu einer Schritt-Notiz zusammensetzen (Titel einzeilig) */
export function joinNote(title, text) {
  const tl = String(title === null || title === undefined ? '' : title).replace(/\s+/g, ' ').trim();
  const tx = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n').replace(/^\s+|\s+$/g, '');
  return (tx ? tl + '\n' + tx : tl).slice(0, STEP_NOTE_MAX);
}

const str = (v, max) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
/** mehrzeiliger Text: Zeilenumbrüche bleiben, Leerraum am Rand weg */
export const cleanText = (v, max) => String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/^\s+|\s+$/g, '').slice(0, max);

/** Besetzung bereinigen: [{ name, role, place, note }], leere Zeilen weg, höchstens LINEUP_MAX */
export function cleanLineup(list) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r !== 'object') continue;
    const row = { name: str(r.name, 60), role: str(r.role, 60), place: str(r.place, 60), note: str(r.note, 120) };
    if (row.name || row.role || row.place || row.note) out.push(row);
    if (out.length >= LINEUP_MAX) break;
  }
  return out;
}
/** eine Zeile der Besetzung kurz („Anna · Gesang · vorne Mitte“) */
export const lineupLine = (r) => [r.name, r.role, r.place].filter((x) => x).join(' · ');
