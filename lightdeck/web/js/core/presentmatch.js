// LightDeck Console – gemeinsamer Kern: Meldung aus dem Liedtext-Programm (OpenLP, ProPresenter, SongBeamer, PowerPoint …)
// → Lied und Teil in LightDeck. Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-BEAMER.md, 4.
// Genutzt vom Server (ldcapi_present.cpp über QJSEngine: entscheidet, was geschaltet wird) und von der Oberfläche (service.js:
// Vorschau, Zuordnungs-Tabelle). Reine Funktionen ohne DOM; Regeln für js/core/ siehe colorcore.js (QJSEngine/Qt 6.4).
//
// Ereignis (jede Quelle liefert dasselbe, alles fremde Daten):
//   { source, title, ref, type: 'song'|'reading'|'other'|'blank'|'', label, occ, index, text }
//   occ = das wievielte Vorkommen der Marke in diesem Element (OpenLP/ProPresenter, sonst 0)
//   ref = stabile Kennung im Programm (OpenLP-Element-ID, ProPresenter-UUID, SongBeamer-Datei, PowerPoint Datei#Abschnitt)
//   songId = Lied aus der Folien-Zuordnung (slidemap.js) – setzt nur der Server, nie eine Quelle
// Lieder (vom Server): [{ id, title, parts: [{ kind, name }] }] – parts = Schritte des Lied-Ablaufs in der Reihenfolge
// Gelerntes (Projekt, Schlüssel "presentMap"): { songs: [{ source, ref, title, song }], parts: [{ label, kind }] }
//   („ref“ statt „key“: Felder namens key gelten im Export als geheim und würden entfernt)

export const LIMITS = { title: 200, label: 40, text: 300, ref: 200, source: 20 };
export const MAX_LEARNED = 500;
export const KINDS = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'instrumental', 'outro', 'ending'];
/** Teil-Arten, deren Marke meist gleich bleibt (C1 … C1): dann der nächste Teil dieser Art, nicht der n-te */
const REPEATING = ['chorus', 'prechorus'];

/** Text bereinigen: Steuerzeichen weg, Leerraum zusammen, kürzen */
export function cleanText(s, max) {
  if (s === null || s === undefined) return '';
  let out = String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (max && out.length > max) out = out.slice(0, max).trim();
  return out;
}

const ACCENTS = { 'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'å': 'a', 'ą': 'a', 'æ': 'ae', 'ç': 'c', 'ć': 'c', 'č': 'c', 'è': 'e', 'é': 'e', 'ê': 'e',
  'ë': 'e', 'ę': 'e', 'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i', 'ł': 'l', 'ñ': 'n', 'ń': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ø': 'o',
  'œ': 'oe', 'ś': 's', 'š': 's', 'ù': 'u', 'ú': 'u', 'û': 'u', 'ý': 'y', 'ÿ': 'y', 'ź': 'z', 'ż': 'z', 'ž': 'z',
  'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' };
/** klein, Umlaute ä/ae … gleich, Akzente weg */
export function fold(s) {
  return String(s || '').toLowerCase().replace(/[^\u0000-\u007f]/g, (c) => (ACCENTS[c] !== undefined ? ACCENTS[c] : c));
}

/**
 * Titel vergleichbar machen: Umlaute/Akzente, Satzzeichen, Klammern („(Live)“, „[Kinder]“), Nummern vorne („EG 331 – “, „123. “),
 * Dateiendungen (.sng, .pptx …) weg.
 */
export function normTitle(s) {
  let t = fold(cleanText(s, LIMITS.title));
  t = t.replace(/\.(sng|pptx?|ppsx?|odp|key|txt|pdf|col|show|pro6?|pro)$/i, '');
  t = t.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ');
  t = t.replace(/^\s*(?:(?:eg|gl|fj|fl|lied|song|nr|no|nummer)\.?\s*)?\d{1,4}[a-z]?\s*(?:[.):\-–—]+\s*|\s+)(?=[^\s\d])/, '');
  t = t.replace(/[^a-z0-9]+/g, ' ').trim();
  return t;
}

/** Tippfehler-Abstand (Levenshtein), nur für kurze Texte */
function distance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = [];
  for (let j = 0; j <= b.length; j++) prev.push(j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Ähnlichkeit zweier normalisierter Titel 0…1 (1 = gleich) */
export function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const short = a.length <= b.length ? a : b, long = a.length <= b.length ? b : a;
  // Anfang des längeren Titels („Großer Gott“ ↔ „Großer Gott, wir loben dich“): nur ganze Wörter, mindestens 2 Wörter bzw. 8 Zeichen
  let contained = 0;
  if ((long.indexOf(short + ' ') === 0 || long.indexOf(' ' + short + ' ') >= 0 || long.slice(-short.length - 1) === ' ' + short)
    && (short.split(' ').length >= 2 || short.length >= 8)) contained = 0.88;
  const wa = a.split(' '), wb = b.split(' ');
  let common = 0;
  for (const w of wa) if (w.length >= 2 && wb.indexOf(w) >= 0) common++;
  const words = (2 * common) / (wa.length + wb.length);
  const lev = a.length > 80 || b.length > 80 ? 0 : 1 - distance(a, b) / Math.max(a.length, b.length);
  return Math.max(contained, lev, words * 0.95);
}

/** Schwelle und Abstand für „ein klarer Treffer“ */
export const FUZZY_MIN = 0.85, FUZZY_GAP = 0.06;

/**
 * Lied finden: gelernt (Quelle + Kennung, dann Titel) → gleicher Titel → ähnlicher Titel (nur ein klarer Treffer).
 * @returns {{ song: string|null, title: string, how: 'learned'|'exact'|'fuzzy'|'', score: number, suggest: Array<{song,title,score}> }}
 */
export function matchSong(ev, songs, map) {
  const out = { song: null, title: '', how: '', score: 0, suggest: [] };
  const list = Array.isArray(songs) ? songs : [];
  const byId = (id) => { for (const s of list) if (s && s.id === id) return s; return null; };
  const nt = normTitle(ev && ev.title);
  const learned = (map && Array.isArray(map.songs)) ? map.songs : [];
  const ref = cleanText(ev && ev.ref, LIMITS.ref), src = cleanText(ev && ev.source, LIMITS.source);
  // Folien-Zuordnung (slidemap.js, vom Server aus der gespeicherten Zuordnung gesetzt): Lied steht fest
  const sid = ev && typeof ev.songId === 'string' ? ev.songId : '';
  if (sid && byId(sid)) { const s = byId(sid); out.song = s.id; out.title = s.title || ''; out.how = 'map'; out.score = 1; return out; }
  let hit = null;
  if (ref) for (const m of learned) if (m && m.ref && m.ref === ref && (!m.source || !src || m.source === src) && byId(m.song)) { hit = m; break; }
  if (!hit && nt) for (const m of learned) if (m && normTitle(m.title) === nt && byId(m.song)) { hit = m; break; }
  if (hit) {
    const s = byId(hit.song);
    out.song = s.id; out.title = s.title || ''; out.how = 'learned'; out.score = 1;
    return out;
  }
  if (!nt) return out;
  const scored = [];
  for (const s of list.slice(0, 2000)) {
    if (!s || !s.id) continue;
    const ns = normTitle(s.title);
    if (!ns) continue;
    if (ns === nt) { out.song = s.id; out.title = s.title || ''; out.how = 'exact'; out.score = 1; return out; }
    scored.push({ song: s.id, title: s.title || '', score: similarity(nt, ns) });
  }
  scored.sort((x, y) => y.score - x.score);
  const best = scored[0], second = scored[1];
  if (best && best.score >= FUZZY_MIN && (!second || best.score - second.score >= FUZZY_GAP)) {
    out.song = best.song; out.title = best.title; out.how = 'fuzzy'; out.score = best.score;
    return out;
  }
  out.suggest = scored.filter((x) => x.score >= 0.4).slice(0, 3).map((x) => ({ song: x.song, title: x.title, score: Math.round(x.score * 100) / 100 }));
  return out;
}

// Wörter für Teil-Arten (DE/EN/NL/FR/ES/PL/PT/IT), bereits „gefaltet“ (fold): Umlaute als ae/oe/ue
const WORDS = {
  verse: ['strophe', 'vers', 'verse', 'verso', 'couplet', 'estrofa', 'zwrotka', 'strofa', 'strofe', 'str', 'v', 's'],
  chorus: ['refrain', 'chorus', 'ref', 'refr', 'coro', 'estribillo', 'refren', 'ritornello', 'chor', 'c', 'r', 'k'],
  prechorus: ['pre chorus', 'prechorus', 'pre refrain', 'prerefrain', 'vorrefrain', 'pre coro', 'precoro', 'pre', 'p'],
  bridge: ['bridge', 'bruecke', 'brug', 'pont', 'puente', 'ponte', 'most', 'b'],
  intro: ['intro', 'vorspiel', 'introduccion', 'introduction', 'introductie', 'wstep', 'introducao', 'i'],
  outro: ['outro', 'nachspiel', 'coda', 'postludium'],
  ending: ['ende', 'ending', 'end', 'schluss', 'tag', 'final', 'fin', 'slot', 'zakonczenie', 'finale', 'e'],
  instrumental: ['instrumental', 'zwischenspiel', 'solo', 'interlude', 'inst', 'instr', 'interludio', 'tussenspel'],
};
/** Marken, die kein Lied-Teil sind, sondern die Art des Inhalts (PowerPoint-Notiz [Lesung], SongBeamer-Seitentitel …) */
const TYPE_WORDS = {
  reading: ['lesung', 'reading', 'bibel', 'bible', 'bibeltext', 'schriftlesung', 'lectura', 'lecture', 'lezing', 'czytanie', 'evangelium', 'gospel', 'psalm', 'leitura'],
  other: ['ansage', 'ansagen', 'abkuendigung', 'abkuendigungen', 'announcement', 'announcements', 'predigt', 'sermon', 'info', 'aankondiging', 'preek',
    'annonce', 'annonces', 'anuncio', 'anuncios', 'ogloszenie', 'ogloszenia', 'kazanie', 'homilia', 'gebet', 'prayer', 'begruessung', 'welcome', 'segen', 'blessing'],
};

/** Art des Inhalts aus dem Anfang eines Folientexts („Lesung: Jesaja 40“, „Abkündigungen“, „Predigt“): 'reading' | 'other' | '' */
export function textType(text) {
  const first = String(text || '').split('\n')[0];
  const words = fold(cleanText(first, 80)).split(/[^a-z]+/).filter((w) => w).slice(0, 3);
  for (const type in TYPE_WORDS) for (const w of words) if (TYPE_WORDS[type].indexOf(w) >= 0) return type;
  return '';
}

/** Marke vereinfachen: gefaltet, Klammern weg, Satzzeichen zu Leerzeichen */
export function normLabel(s) {
  return fold(cleanText(s, LIMITS.label)).replace(/[[\](){}]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Marke lesen: „Strophe 2“, „Verse 2“, „V2“, „C1“, „2. Strophe“, „[Refrain]“ … → { kind, num }; null = keine Teil-Marke.
 * Gelernte Marken (map.parts) gehen vor. type: 'reading'/'other', wenn die Marke die Art des Inhalts nennt.
 */
export function parseLabel(label, map) {
  const n = normLabel(label);
  if (!n) return null;
  const learned = map && Array.isArray(map.parts) ? map.parts : [];
  for (const p of learned) if (p && normLabel(p.label) === n && KINDS.indexOf(p.kind) >= 0) return { kind: p.kind, num: 0, learned: true };
  let word = n, num = 0, m;
  if ((m = /^(\d{1,2})\s*([a-z][a-z ]*)$/.exec(n))) { num = Number(m[1]); word = m[2].trim(); }                 // 2. Strophe
  else if ((m = /^([a-z][a-z ]*?)\s*(\d{1,2})[a-z]?$/.exec(n))) { word = m[1].trim(); num = Number(m[2]); }    // Verse 2, V2, V2a
  for (const type in TYPE_WORDS) if (TYPE_WORDS[type].indexOf(word) >= 0) return { kind: '', num, type };
  for (const kind in WORDS) {
    const w = WORDS[kind];
    if (w.indexOf(word) >= 0) {
      // einzelne Buchstaben nur allein oder mit Nummer (OpenLP: V1, C1 …) – sonst wäre jedes Wort mit „s“ eine Strophe
      return { kind, num };
    }
  }
  return null;
}

/**
 * Teil im Lied wählen (Index in parts = Schritte des Lied-Ablaufs). cur = aktueller Index (-1 = keiner).
 * occ = das wievielte Vorkommen dieser Marke in der Präsentation (1 = erstes; 0 = unbekannt) – OpenLP/ProPresenter kennen die
 * ganze Folge, so trifft der zweite „Chorus“ den zweiten Refrain, auch wenn man dorthin springt.
 * Gleicher Name → der; Art + Nummer im Namen; sonst Art: mit Nummer (außer Refrain) das n-te Vorkommen, sonst nach occ,
 * sonst das nächste nach cur.
 * @returns {number} Index; -1 = kein passender Teil (Teil bleibt)
 */
export function choosePart(parts, label, map, cur, occ) {
  const list = Array.isArray(parts) ? parts : [];
  if (!list.length) return -1;
  const c = typeof cur === 'number' ? cur : -1;
  const nl = normLabel(label);
  if (!nl) return -1;
  const n = typeof occ === 'number' && occ >= 1 ? Math.floor(occ) : 0;
  const nextOf = (idx) => {
    if (!idx.length) return -1;
    if (n && n <= idx.length) return idx[n - 1];
    if (idx.indexOf(c) >= 0) return c;   // schon dort: nichts ändern (lange Strophen über mehrere Folien)
    for (const i of idx) if (i > c) return i;
    return idx[0];
  };
  const byName = [];
  list.forEach((p, i) => { if (p && normLabel(p.name) === nl) byName.push(i); });
  if (byName.length) return nextOf(byName);
  const want = parseLabel(label, map);
  if (!want || !want.kind) return -1;
  if (want.num) {
    const byNum = [];
    list.forEach((p, i) => {
      const pn = p ? parseLabel(p.name, null) : null;
      if (p && p.kind === want.kind && pn && pn.num === want.num) byNum.push(i);
    });
    if (byNum.length) return nextOf(byNum);
  }
  const byKind = [];
  list.forEach((p, i) => { if (p && p.kind === want.kind) byKind.push(i); });
  if (!byKind.length) return -1;
  if (want.num && REPEATING.indexOf(want.kind) < 0 && byKind.length >= want.num) return byKind[want.num - 1];
  return nextOf(byKind);
}

/** Ereignis bereinigen (alles kürzen, nur Text, Art auf bekannte Werte) */
export function cleanEvent(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const type = ['song', 'reading', 'other', 'blank'].indexOf(r.type) >= 0 ? r.type : '';
  const idx = Number(r.index);
  return {
    source: cleanText(r.source, LIMITS.source).toLowerCase(),
    title: cleanText(r.title, LIMITS.title),
    ref: cleanText(r.ref, LIMITS.ref),
    type,
    label: cleanText(r.label, LIMITS.label),
    occ: isFinite(Number(r.occ)) && Number(r.occ) >= 1 && Number(r.occ) < 1000 ? Math.floor(Number(r.occ)) : 0,
    index: isFinite(idx) && idx >= 0 && idx < 100000 ? Math.floor(idx) : -1,
    text: cleanText(r.text, LIMITS.text),
    songId: cleanText(r.songId, 100),
  };
}

/** Kennung des Inhalts (für „Lied gewechselt?“ und die Pause bis zum nächsten Lied); leer bei schwarzer/leerer Folie */
export function itemId(ev) {
  if (!ev || ev.type === 'blank') return '';
  if (ev.ref) return ev.source + '|' + ev.ref;
  const t = normTitle(ev.title);
  return t ? ev.source + '|' + t : '';
}

/**
 * Was soll passieren? Reine Entscheidung; der Server schaltet danach (song.go / Stimmung / nichts).
 * @param raw   Ereignis (wird bereinigt)
 * @param songs Lieder mit Teilen (siehe oben)
 * @param map   Gelerntes
 * @param cur   { song, index } aktueller Stand (song.state) oder null
 * @returns {{ event, id, type, action: 'part'|'song'|'other'|'blank'|'unknown'|'none', song, title, how, index, partName, partKind,
 *            labelKind, suggest }}
 *   part = Teil im Lied schalten · song = Lied gefunden, aber kein passender Teil (Lied bleibt bzw. startet beim ersten Teil)
 *   other = Nicht-Lied (Stimmung) · blank = leer/schwarz (Licht bleibt) · unknown = Lied nicht gefunden (Licht bleibt, Hinweis)
 */
export function decide(raw, songs, map, cur) {
  const ev = cleanEvent(raw);
  const res = { event: ev, id: itemId(ev), type: ev.type, action: 'none', song: null, title: '', how: '', index: -1, partName: '', partKind: '',
    labelKind: '', suggest: [] };
  const lab = ev.label ? parseLabel(ev.label, map) : null;
  if (lab && lab.kind) res.labelKind = lab.kind;
  // Art: von der Quelle, sonst aus der Marke ([Lesung]) – Lied, wenn das Programm es nicht unterscheidet
  let type = ev.type;
  if (!type && lab && lab.type) type = lab.type;
  if (!type) type = ev.title || ev.ref ? 'song' : 'blank';
  if (type === 'song' && lab && lab.type) type = lab.type;
  res.type = type;
  if (type === 'blank') { res.action = 'blank'; res.id = ''; return res; }
  const m = matchSong(ev, songs, map);
  if (type !== 'song' && !(m.song && m.how === 'learned')) { res.action = 'other'; return res; }
  res.type = 'song';
  if (!m.song) { res.action = 'unknown'; res.suggest = m.suggest; return res; }
  res.song = m.song; res.title = m.title; res.how = m.how;
  let s = null;
  for (const x of (songs || [])) if (x && x.id === m.song) { s = x; break; }
  const curIdx = cur && cur.song === m.song && typeof cur.index === 'number' ? cur.index : -1;
  const idx = s && ev.label ? choosePart(s.parts, ev.label, map, curIdx, ev.occ) : -1;
  if (idx >= 0) {
    res.action = 'part'; res.index = idx;
    res.partName = (s.parts[idx] && s.parts[idx].name) || ''; res.partKind = (s.parts[idx] && s.parts[idx].kind) || '';
  } else res.action = 'song';
  return res;
}

/** gelernte Lied-Zuordnung eintragen (neueste vorne, gleiche Quelle+Kennung bzw. gleicher Titel ersetzt), höchstens MAX_LEARNED */
export function learnSong(map, entry) {
  const m = map && typeof map === 'object' ? map : {};
  const e = { source: cleanText(entry.source, LIMITS.source).toLowerCase(), ref: cleanText(entry.ref, LIMITS.ref),
    title: cleanText(entry.title, LIMITS.title), song: cleanText(entry.song, 100) };
  const nt = normTitle(e.title);
  const songs = (Array.isArray(m.songs) ? m.songs : []).filter((x) => x && !((e.ref && x.ref === e.ref && x.source === e.source) || (nt && normTitle(x.title) === nt)));
  songs.unshift(e);
  return { songs: songs.slice(0, MAX_LEARNED), parts: Array.isArray(m.parts) ? m.parts.slice(0, MAX_LEARNED) : [] };
}

/** gelernte Teil-Marke („Tag“ → Schluss) eintragen */
export function learnPart(map, label, kind) {
  const m = map && typeof map === 'object' ? map : {};
  const l = cleanText(label, LIMITS.label), nl = normLabel(l);
  const parts = (Array.isArray(m.parts) ? m.parts : []).filter((x) => x && normLabel(x.label) !== nl);
  if (nl && KINDS.indexOf(kind) >= 0) parts.unshift({ label: l, kind });
  return { songs: Array.isArray(m.songs) ? m.songs.slice(0, MAX_LEARNED) : [], parts: parts.slice(0, MAX_LEARNED) };
}
