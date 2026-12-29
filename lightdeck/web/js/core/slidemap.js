// LightDeck Console – gemeinsamer Kern: Folien-Zuordnung für eine PowerPoint-Datei mit allen Liedern (oft ohne Titel und Trenner).
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-BEAMER.md, Abschnitt 9.
// Genutzt vom Server (ldcapi_present.cpp über QJSEngine: Vorschlag bei neuer Datei, Folie → Lied + Teil beim Folgen, Prüfen beim
// Speichern) und von der Oberfläche (service.js: „Folien zuordnen“). Reine Funktionen ohne DOM; Regeln für js/core/ siehe colorcore.js
// (QJSEngine/Qt 6.4: kein Objekt-Spread, kein ||=, kein async).
//
// Folien (vom PowerPoint-Helfer, fremde Daten): [{ t: kurzer sichtbarer Text (Zeilen mit \n), b: leer/schwarz }]
// Zuordnung je Folie: { song: Lied-ID|'', type: 'song'|'none'|'reading'|'other', part: Teil-Marke ab hier ('verse 2', 'chorus' …)|'',
//   n: 1 = hier beginnt ein (neues) Lied, u: 1 = unsicher }
// Datei (Projekt, Schlüssel "presentSlides"): { files: [{ fp, name, count, at, auto, plan, slides: [{ t, b, song, type, part, n, u }] }] }
//
// Vorschlag (suggest): 1. Titelfolie = kurzer Text, der einem Lied-Titel ähnelt (presentmatch) → hier beginnt dieses Lied.
// 2. Leere Folie = Trenner. 3. Sonst: Reihenfolge der Lieder aus dem Gottesdienst-Ablauf und Zerlegung in k Lieder (dynamische
// Programmierung): Grenzen dort, wo möglichst wenig Text-Ähnlichkeit über die Grenze reicht (wiederholter Refrain hält ein Lied
// zusammen), mit einer sanften Vorgabe für ähnliche Längen. 4. Teile: wiederholter Block = Refrain, übrige Blöcke = Strophe 1, 2 …;
// kurzer erster/letzter Block = Intro/Schluss. Knappe Entscheidungen werden als „unsicher“ markiert.
import { cleanText, normTitle, similarity, matchSong, fold, FUZZY_MIN, textType } from './presentmatch.js';

export const SLIDE_LIMITS = { slides: 1000, text: 300, total: 200000, files: 12, name: 120, label: 40, bytes: 1000000 };
export const SLIDE_TYPES = ['song', 'none', 'reading', 'other'];
/** Teil-Marken der Zuordnung (sprachneutral, presentmatch.parseLabel versteht sie): Art und optional Nummer */
export const PART_KINDS = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'instrumental', 'outro', 'ending'];

/** Folientext bereinigen: Zeilen behalten, Steuerzeichen weg, je Zeile Leerraum zusammen, kürzen */
export function cleanSlideText(s, max) {
  if (s === null || s === undefined) return '';
  const lines = String(s).replace(/\r\n?|\u000b|\u2028|\u2029/g, '\n').split('\n').map((l) => cleanText(l)).filter((l) => l);
  let out = lines.join('\n');
  const m = max || SLIDE_LIMITS.text;
  if (out.length > m) out = out.slice(0, m).trim();
  return out;
}

/** Kennung der Datei (Prüfsumme der Folientexte): nur Hex, klein */
export function cleanFp(s) {
  const v = String(s === null || s === undefined ? '' : s).toLowerCase();
  return /^[0-9a-f]{8,64}$/.test(v) ? v : '';
}

const hasWord = (t) => /[a-z0-9]/.test(fold(t));

/** Folienliste bereinigen: höchstens 1000 Folien, je 300 Zeichen, zusammen 200 000 Zeichen (Rest ohne Text) */
export function cleanSlides(raw) {
  const list = Array.isArray(raw) ? raw.slice(0, SLIDE_LIMITS.slides) : [];
  const out = [];
  let total = 0;
  for (const r of list) {
    const o = r && typeof r === 'object' ? r : { t: r };
    let t = cleanSlideText(typeof o.t === 'string' ? o.t : '', SLIDE_LIMITS.text);
    if (total + t.length > SLIDE_LIMITS.total) t = '';
    total += t.length;
    out.push({ t, b: o.b === true || o.b === 1 || !hasWord(t) });
  }
  return out;
}

/** gespeicherte Zuordnung einer Folie bereinigen (fremd: Projekt-Datei, Oberfläche) – nur vorhandene Lieder */
function cleanEntry(e, songIds) {
  const o = e && typeof e === 'object' ? e : {};
  const type = SLIDE_TYPES.indexOf(o.type) >= 0 ? o.type : 'song';
  const song = typeof o.song === 'string' && songIds && songIds.has(o.song) ? o.song : '';
  return { song: type === 'song' ? song : '', type, part: cleanLabel(o.part), n: o.n ? 1 : 0, u: o.u ? 1 : 0 };
}

/** Teil-Marke der Zuordnung: „verse 2“, „chorus“ … (sonst leer) */
export function cleanLabel(s) {
  const m = /^([a-z]+)(?: (\d{1,2}))?$/.exec(String(s || '').trim().toLowerCase());
  if (!m || PART_KINDS.indexOf(m[1]) < 0) return '';
  return m[2] && Number(m[2]) > 0 ? m[1] + ' ' + Number(m[2]) : m[1];
}

/**
 * Datei-Eintrag bereinigen (Projekt-Schlüssel "presentSlides", fremd). songIds: Set der vorhandenen Lieder (fehlt = alle verwerfen).
 * @returns Eintrag oder null
 */
const idSet = (ids) => (ids instanceof Set ? ids : new Set(Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []));

export function cleanFile(raw, songIdsIn) {
  const songIds = idSet(songIdsIn);
  const f = raw && typeof raw === 'object' ? raw : null;
  if (!f) return null;
  const fp = cleanFp(f.fp);
  if (!fp) return null;
  const texts = cleanSlides(Array.isArray(f.slides) ? f.slides : []);
  const slides = texts.map((s, i) => {
    const e = cleanEntry(f.slides[i], songIds);
    return { t: s.t, b: s.b, song: e.song, type: e.type, part: e.part, n: e.n, u: e.u };
  });
  const count = Number(f.count);
  const plan = Number(f.plan);
  return { fp, name: cleanText(f.name, SLIDE_LIMITS.name), count: isFinite(count) && count >= 0 && count <= 100000 ? Math.floor(count) : slides.length,
    at: cleanText(f.at, 40), auto: f.auto !== false, plan: isFinite(plan) && plan >= 0 ? Math.floor(plan) : null, slides };
}

/** alle Dateien bereinigen, neueste zuerst, höchstens SLIDE_LIMITS.files und SLIDE_LIMITS.bytes (ältere fallen weg) */
export function cleanStore(raw, songIdsIn) {
  const songIds = idSet(songIdsIn);
  const list = raw && Array.isArray(raw.files) ? raw.files.slice(0, 40) : [];
  const all = [], seen = {};
  for (const f of list) {
    const c = cleanFile(f, songIds);
    if (!c || seen[c.fp]) continue;
    seen[c.fp] = 1;
    all.push({ c, size: utf8Size(JSON.stringify(c)) });
  }
  // von Hand zugeordnete Dateien zuerst behalten, automatische Vorschläge fallen zuerst weg (Reihenfolge bleibt: neueste zuerst)
  const keep = new Set();
  let bytes = 0;
  for (const manual of [true, false]) {
    for (const x of all) {
      if (x.c.auto === manual || keep.size >= SLIDE_LIMITS.files || bytes + x.size > SLIDE_LIMITS.bytes) continue;
      keep.add(x); bytes += x.size;
    }
  }
  return { files: all.filter((x) => keep.has(x)).map((x) => x.c) };
}

/** Größe in UTF-8-Bytes (Grenze des Projekt-Werts gilt in Bytes) */
export function utf8Size(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? 4 : c >= 0xdc00 && c <= 0xdfff ? 0 : 3;
  }
  return n;
}

// ---------------------------------------------------------------- Text-Ähnlichkeit
// häufige Wörter (DE/EN/NL/FR/ES/PT), bereits gefaltet – tragen nichts zur Unterscheidung der Lieder bei
const STOP = new Set(('und der die das den dem des ein eine einer einem einen ich du er sie es wir ihr mir mich dir dich uns euch ihn ihm '
  + 'mein meine dein deine sein seine unser ist bist sind war hat hast habe will wird werden kann ist nicht nur noch auch schon so wie '
  + 'was wer wenn dass als auf aus bei mit nach von vor zu zum zur ueber unter durch fuer gegen ohne um an am im in ins da dort hier '
  + 'oh ja nein all alle allem allen aller alles '
  + 'the and a an of to in on for with you your yours i me my we us our he him his she her it its they them their is are was be '
  + 'am will can all so as at by from this that there here oh yeah no not '
  + 'het een en de van ik jij je wij mijn le la les un une des et je tu il nous vous mon ma mes ton ta el los las y yo mi tu su '
  + 'que o os as um uma eu meu minha').split(' '));

function tokens(t) {
  const out = [];
  for (const w of fold(t).split(/[^a-z0-9]+/)) if (w.length >= 3 && !STOP.has(w)) out.push(w);
  return out;
}

/** einfacher Wortstamm: Endungen weg (Herrlichkeit/herrlich, loben/lobt, singen/singt), damit Strophen eines Lieds zusammenfinden */
function stem(w) {
  return w.length > 5 ? w.replace(/(ungen|ung|keit|heit|lich|isch|ern|en|er|es|em|et|st|t|e|n|s)$/, '') : w;
}

/** Vektoren (tf-idf) je Folie; Ähnlichkeit = Kosinus; gleiche/fast gleiche Texte (Refrain) = 1. Vorab berechnet für Folien bis BAND
    auseinander (mehr braucht der Vorschlag nicht) – flache Zahlen-Felder statt Map, damit es auch in QJSEngine schnell bleibt. */
const BAND = 60;
function buildSim(texts) {
  const n = texts.length;
  const ids = new Map();
  const toks = texts.map((t) => tokens(t).map((w) => { const st = stem(w); if (!ids.has(st)) ids.set(st, ids.size); return ids.get(st); }));
  const df = new Float64Array(ids.size);
  for (const tk of toks) { const seen = new Set(tk); for (const w of seen) df[w]++; }
  const vec = toks.map((tk) => {
    const cnt = new Map();
    for (const w of tk) cnt.set(w, (cnt.get(w) || 0) + 1);
    const keys = [...cnt.keys()].sort((x, y) => x - y);
    const val = new Float64Array(keys.length);
    let norm = 0;
    keys.forEach((w, i) => { val[i] = cnt.get(w) * Math.log(1 + n / (df[w] || 1)); norm += val[i] * val[i]; });
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < val.length; i++) val[i] /= norm;
    return { keys, val };
  });
  const key = texts.map((t) => fold(t).replace(/[^a-z0-9]+/g, ''));
  const dot = (i, j) => {
    if (key[i] && key[i] === key[j]) return 1;
    const a = vec[i], b = vec[j];
    let x = 0, p = 0, q = 0;
    while (p < a.keys.length && q < b.keys.length) {
      if (a.keys[p] === b.keys[q]) { x += a.val[p] * b.val[q]; p++; q++; } else if (a.keys[p] < b.keys[q]) p++; else q++;
    }
    return x;
  };
  const band = new Float64Array(n * BAND);   // band[i * BAND + d - 1] = sim(i, i + d)
  for (let i = 0; i < n; i++) for (let d = 1; d <= BAND && i + d < n; d++) band[i * BAND + d - 1] = dot(i, i + d);
  return function sim(i, j) {
    if (i === j) return 1;
    const lo = i < j ? i : j, d = i < j ? j - i : i - j;
    return d <= BAND ? band[lo * BAND + d - 1] : dot(i, j);
  };
}
const DUP = 0.8;   // ab hier „gleicher Text“ (Refrain, der wiederkommt)

// ---------------------------------------------------------------- Vorschlag
/** Titel-Suche vorbereiten (Titel nur einmal normalisieren; Ähnlichkeit nur bei gemeinsamem Wort – schnell auch in QJSEngine) */
function titleIndex(songs) {
  const sig = (nt) => nt.split(' ').filter((w) => w.length >= 3 && !STOP.has(w));
  const list = (Array.isArray(songs) ? songs : []).slice(0, 2000).filter((s) => s && s.id).map((s) => {
    const nt = normTitle(s.title);
    return { s, nt, words: new Set(sig(nt)) };
  }).filter((x) => x.nt);
  const exact = new Map(), byWord = new Map();
  for (const x of list) {
    if (!exact.has(x.nt)) exact.set(x.nt, x.s.id);
    for (const w of x.words) { if (!byWord.has(w)) byWord.set(w, []); byWord.get(w).push(x); }
  }
  return function find(text) {
    const t = cleanSlideText(text);
    if (!t || t.split(/\s+/).length > 14) return '';
    const lines = t.split('\n');
    const cands = lines.length > 1 ? [lines[0], t.replace(/\n/g, ' ')] : [t];
    for (const cand of cands) {
      const nt = normTitle(cand);
      if (!nt) continue;
      if (exact.has(nt)) return exact.get(nt);
      // Kandidaten: Titel mit gemeinsamen (nicht häufigen) Wörtern, ähnlich lang, höchstens die 20 mit den meisten gemeinsamen Wörtern
      const words = sig(nt);
      const count = new Map();
      // Wörter, die in sehr vielen Titeln stehen („Herr“, „Gott“), unterscheiden nicht – überspringen (Rechenzeit)
      for (const w of new Set(words)) { const l = byWord.get(w) || []; if (l.length <= 100) for (const x of l) count.set(x, (count.get(x) || 0) + 1); }
      const near = [];
      for (const [x, common] of count) {
        if (nt.length > 2 * x.nt.length + 4 || x.nt.length > 2 * nt.length + 4) continue;
        near.push({ x, common });
      }
      if (!near.length) continue;
      near.sort((a, b) => b.common - a.common);
      near.length = Math.min(near.length, 20);
      const m = matchSong({ title: cand }, near.map((y) => y.x.s), null);
      if (m.song && (m.how === 'exact' || m.score >= FUZZY_MIN)) return m.song;
    }
    return '';
  };
}

/** erste Zeile, kurz genug für einen Titel? Dann Lied-ID (eindeutiger Treffer in der Lied-Bibliothek), sonst '' */
export function titleSong(text, songs) {
  return titleIndex(songs)(text);
}

/** Ist diese Folie eine Lied-Grenze für den einfachen Modus („Neues Lied = nächster Ablauf-Schritt“)? leer oder Titel eines Lieds */
export function isBoundary(slide, songs) {
  if (!slide) return false;
  if (slide.b || !hasWord(slide.t || '')) return true;
  return !!titleSong(slide.t, songs);
}

/** bekannte Liedtexte aus anderen, schon zugeordneten Dateien: [{ song, keys: Set(normierter Text) }] */
function knownTexts(files, skipFp) {
  const by = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || f.fp === skipFp || f.auto || !Array.isArray(f.slides)) continue;
    for (const s of f.slides) {
      if (!s || !s.song || s.type !== 'song' || s.b) continue;
      const k = fold(s.t || '').replace(/[^a-z0-9]+/g, '');
      if (k.length < 6) continue;
      if (!by.has(s.song)) by.set(s.song, new Set());
      by.get(s.song).add(k);
    }
  }
  // kurze Texte, die in mehreren Liedern vorkommen („Amen“, „Halleluja“), sagen nichts
  const seen = new Map();
  for (const [song, keys] of by) for (const k of keys) seen.set(k, seen.has(k) && seen.get(k) !== song ? '' : song);
  for (const [, keys] of by) for (const k of [...keys]) if (!seen.get(k)) keys.delete(k);
  return by;
}

/**
 * Zuordnung vorschlagen.
 * @param slidesRaw [{ t, b }]
 * @param songs     Lieder mit Teilen (presentmatch): [{ id, title, parts }]
 * @param opts      { plan: [Lied-IDs in der Reihenfolge des Ablaufs], files: andere Dateien (Lernen über Liedtexte), fp }
 * @returns {{ slides: [{ song, type, part, n, u }], segments: [{ start, end, song, how, u }], k: number, unsure: number }}
 */
export function suggest(slidesRaw, songs, opts) {
  const o = opts || {};
  const slides = cleanSlides(slidesRaw);
  const list = Array.isArray(songs) ? songs : [];
  const ids = new Set(list.map((s) => s && s.id));
  const plan = (Array.isArray(o.plan) ? o.plan : []).filter((id) => ids.has(id));
  const n = slides.length;
  const res = slides.map(() => ({ song: '', type: 'none', part: '', n: 0, u: 0 }));
  // Lesung/Ansage zwischen Trennern (leere Folie davor und danach bzw. Dateianfang/-ende, höchstens 2 Folien, Text beginnt mit
  // „Lesung“, „Predigt“, „Abkündigungen“ …): kein Lied – zählt nicht als Lied des Ablaufs
  for (let i = 0; i < n; i++) {
    if (slides[i].b || (i > 0 && !slides[i - 1].b)) continue;
    let j = i;
    while (j + 1 < n && !slides[j + 1].b) j++;
    const ty = textType(slides[i].t);
    if (ty && j - i < 2 && (j + 1 >= n || slides[j + 1].b) && (i > 0 || j + 1 < n)) for (let x = i; x <= j; x++) res[x].type = ty;
  }
  // Inhalt = nicht leere Folien, die kein Nicht-Lied sind (C: Index in slides)
  const C = [];
  for (let i = 0; i < n; i++) if (!slides[i].b && res[i].type === 'none') C.push(i);
  const m = C.length;
  if (!m) return { slides: res, segments: [], k: 0, unsure: 0 };
  const texts = C.map((i) => slides[i].t);
  const sim = buildSim(texts);
  // Gruppen gleicher Texte (Refrain): grp[c] = kleinster Index mit gleichem Text, count je Gruppe
  const grp = [];
  for (let a = 0; a < m; a++) {
    grp.push(a);
    for (let b = Math.max(0, a - 60); b < a; b++) if (grp[b] === b && sim(a, b) >= DUP) { grp[a] = b; break; }
  }
  const gcount = new Map();
  for (const g of grp) gcount.set(g, (gcount.get(g) || 0) + 1);
  // Titel, bekannte Liedtexte, Trenner
  // Titelfolie: passt zu einem Lied-Titel und kommt nicht wörtlich noch einmal vor (sonst ist es ein kurzer Refrain)
  const keyCount = new Map();
  const keys = texts.map((t) => fold(t).replace(/[^a-z0-9]+/g, ''));
  for (const k of keys) keyCount.set(k, (keyCount.get(k) || 0) + 1);
  const findTitle = titleIndex(list);
  let checks = 0;   // Rechenzeit im Server begrenzen: höchstens 400 kurze Folien auf Titel prüfen (je höchstens 20 Kandidaten)
  const title = C.map((i, c) => (keyCount.get(keys[c]) > 1 || slides[i].t.split(/\s+/).length > 14 || ++checks > 400 ? '' : findTitle(slides[i].t)));
  const known = knownTexts(o.files, o.fp);
  const knownSong = texts.map((t) => {
    const k = fold(t).replace(/[^a-z0-9]+/g, '');
    if (k.length < 6) return '';
    for (const [song, keys] of known) if (ids.has(song) && keys.has(k)) return song;
    return '';
  });
  const hard = new Array(m).fill(false);   // Grenze vor C[p]
  for (let p = 1; p < m; p++) if (C[p] - C[p - 1] > 1 || title[p]) hard[p] = true;
  // bekannter Text eines anderen Lieds als zuletzt: neues Lied (Grenze direkt nach der letzten Folie des vorigen, unbekannte dazwischen gehören zum neuen)
  let lastKnown = -1;
  for (let p = 0; p < m; p++) {
    if (!knownSong[p]) continue;
    if (lastKnown >= 0 && knownSong[lastKnown] !== knownSong[p] && !hard.slice(lastKnown + 1, p + 1).some((x) => x)) hard[lastKnown + 1] = true;
    lastKnown = p;
  }
  let hardCount = 0;
  for (let p = 1; p < m; p++) if (hard[p]) hardCount++;

  // Datei beginnt mit einem erkannten Lied (Titel/bekannter Text): Lieder davor im Ablauf sind nicht in dieser Datei
  const firstSong = title[0] || knownSong[0];
  if (firstSong && plan.indexOf(firstSong) > 0) plan.splice(0, plan.indexOf(firstSong));
  // Wie viele Lieder? Ablauf vorhanden: so viele wie dort (mindestens die festen Grenzen + 1); sonst nur die festen Grenzen
  const k = Math.max(1, Math.min(m, plan.length ? Math.max(plan.length, hardCount + 1) : hardCount + 1));
  // Kosten einer Grenze vor p: Ähnlichkeit über die Grenze (Fenster), Bonus für feste Grenzen und Refrain-Ende
  const W = 30;
  const lastOf = new Map();
  for (let a = 0; a < m; a++) lastOf.set(grp[a], a);
  const cut = new Array(m + 1).fill(0);
  const words = (c) => texts[c].split(/\s+/).length;
  /** kurze, einmalige Folie direkt nach dem letzten Refrain: Schluss des Lieds davor oder Intro des nächsten? */
  const shortAfterChorus = (c) => c >= 1 && c < m - 1 && words(c) <= 8 && gcount.get(grp[c]) === 1 && gcount.get(grp[c - 1]) > 1 && lastOf.get(grp[c - 1]) === c - 1;
  // Ähnlichkeit über die Grenze vor p: Paare a < p ≤ b mit b − a ≤ W, schrittweise (p → p+1: Paare mit b = p fallen weg, mit a = p kommen dazu)
  const wgt = (a, b) => { const x = sim(a, b); return x >= DUP ? 1.5 : x; };
  let across = 0;
  for (let p = 1; p < m; p++) {
    for (let a = Math.max(0, p - 1 - W); a < p - 1; a++) across -= wgt(a, p - 1);
    for (let b = p; b <= Math.min(m - 1, p - 1 + W); b++) across += wgt(p - 1, b);
    let s = across;
    if (hard[p]) s -= 1000;
    // letzter Refrain davor (Lied endet oft mit dem Refrain), erster eines neuen wiederholten Blocks danach
    if (gcount.get(grp[p - 1]) > 1 && lastOf.get(grp[p - 1]) === p - 1) s -= 0.35;
    // kurzer Abschluss direkt nach dem letzten Refrain: „Amen“ oder Worte des Lieds davor → gehört noch zum Lied davor
    if (shortAfterChorus(p - 1)) {
      let prev = 0, next = 0;
      for (let c = Math.max(0, p - 9); c < p - 1; c++) prev += sim(p - 1, c);
      for (let c = p; c < Math.min(m, p + 8); c++) next += sim(p - 1, c);
      if (prev > next || /(^|[^a-z])amen([^a-z]|$)/.test(fold(texts[p - 1]))) s -= 0.5;
    }
    if (knownSong[p] && knownSong[p - 1] === knownSong[p]) s += 2;
    cut[p] = s;
  }
  const avg = m / k;
  const lenPen = (len) => {
    if (len < 1) return 1e9;
    const d = (len - avg) / avg;
    return 0.6 * d * d + (len < 2 && k < m ? 0.8 : 0);
  };
  const maxLen = Math.max(60, Math.ceil(avg * 3));   // ein Lied ist nicht länger (Rechenzeit im Server begrenzen)
  // f[s][p]: C[0..p-1] in s Lieder zerlegt (letztes endet vor p)
  const INF = 1e18;
  const f = [], from = [];
  for (let s = 0; s <= k; s++) { f.push(new Array(m + 1).fill(INF)); from.push(new Array(m + 1).fill(-1)); }
  f[0][0] = 0;
  for (let s = 1; s <= k; s++) {
    for (let p = s; p <= m - (k - s); p++) {
      // Lied = C[q..p-1]; eine feste Grenze darf nicht darin liegen: q nur bis zur letzten festen Grenze vor p zurück
      let best = INF, arg = -1;
      for (let q = p - 1; q >= Math.max(s - 1, p - maxLen); q--) {
        if (f[s - 1][q] < INF) {
          const v = f[s - 1][q] + (q > 0 ? cut[q] : 0) + lenPen(p - q);
          if (v < best) { best = v; arg = q; }
        }
        if (hard[q]) break;   // weiter zurück hieße: feste Grenze mitten im Lied
      }
      f[s][p] = best; from[s][p] = arg;
    }
  }
  let starts = [];
  if (f[k][m] < INF) {
    for (let s = k, p = m; s > 0; s--) { const q = from[s][p]; starts.unshift(q); p = q; }
  } else {
    starts = [0];
    for (let p = 1; p < m; p++) if (hard[p]) starts.push(p);
  }
  // Sicherheit einer Grenze: wie viel teurer wäre sie ein, zwei Folien daneben?
  const segs = starts.map((st, i) => ({ start: st, end: (i + 1 < starts.length ? starts[i + 1] : m) - 1, song: '', how: '', u: 0 }));
  for (let i = 1; i < segs.length; i++) {
    const p = segs[i].start;
    if (hard[p]) continue;
    const prevLen = p - segs[i - 1].start, curLen = segs[i].end - p + 1;
    let margin = INF;
    for (let d = -2; d <= 2; d++) {
      const q = p + d;
      if (!d || q <= segs[i - 1].start || q > segs[i].end) continue;
      const alt = cut[q] + lenPen(prevLen + d) + lenPen(curLen - d) - (cut[p] + lenPen(prevLen) + lenPen(curLen));
      margin = Math.min(margin, alt);
    }
    if (margin < 0.25) segs[i].u = 1;
    // kurze Folie an der Grenze (Schluss oder Intro?) – nur ein Hinweis aus dem Text, daher unsicher
    if (shortAfterChorus(p) || shortAfterChorus(p - 1)) segs[i].u = 1;
  }
  // Lieder zuordnen: Titel und bekannte Texte zuerst, die übrigen in der Reihenfolge des Ablaufs
  const used = new Set();
  for (const sg of segs) {
    for (let c = sg.start; c <= sg.end && !sg.song; c++) {
      if (title[c] && c === sg.start) { sg.song = title[c]; sg.how = 'title'; }
    }
    if (!sg.song) {
      const votes = new Map();
      for (let c = sg.start; c <= sg.end; c++) if (knownSong[c]) votes.set(knownSong[c], (votes.get(knownSong[c]) || 0) + 1);
      let best = '', bv = 0;
      for (const [song, v] of votes) if (v > bv) { best = song; bv = v; }
      if (best) { sg.song = best; sg.how = 'known'; }
    }
    if (sg.song) used.add(sg.song);
  }
  let pi = 0;
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i];
    if (sg.song) {
      // Ablauf ab diesem Lied weiterzählen
      const at = plan.indexOf(sg.song, pi);
      if (at >= 0) pi = at + 1;
      continue;
    }
    while (pi < plan.length && used.has(plan[pi])) pi++;
    if (pi < plan.length) { sg.song = plan[pi]; sg.how = 'plan'; used.add(plan[pi]); pi++; }
    else { sg.how = ''; sg.u = 1; }
  }
  // ohne Ablauf und ohne Titel/Trenner: nichts sicher
  if (!plan.length) for (const sg of segs) if (sg.how !== 'title' && sg.how !== 'known') sg.u = 1;
  // Teile je Lied
  let unsure = 0;
  for (const sg of segs) {
    const labels = partsFor(sg, grp, gcount, texts, title);
    fitParts(labels.part, list.find((x) => x && x.id === sg.song));
    for (let c = sg.start; c <= sg.end; c++) {
      const r = res[C[c]];
      r.type = 'song'; r.song = sg.song; r.part = labels.part[c - sg.start]; r.u = sg.u || labels.u ? 1 : 0;
      r.n = c === sg.start ? 1 : 0;
    }
    if (sg.u || labels.u) unsure++;
    sg.u = sg.u || labels.u ? 1 : 0;
  }
  return { slides: res, segments: segs.map((sg) => ({ start: C[sg.start], end: C[sg.end], song: sg.song, how: sg.how, u: sg.u })), k, unsure };
}

/** an die Teile des Lieds anpassen: mehr Strophen als das Lied hat → Bridge (falls vorhanden), am Ende → Schluss; Bridge/Intro/Schluss,
    die das Lied nicht hat → Strophe */
function fitParts(part, song) {
  const parts = song && Array.isArray(song.parts) ? song.parts : [];
  if (!parts.length) return;
  const count = (k) => parts.filter((p) => p && p.kind === k).length;
  const verses = count('verse');
  let last = -1;
  part.forEach((p, i) => { if (p) last = i; });
  part.forEach((p, i) => {
    const m = /^verse (\d+)$/.exec(p);
    if (m && Number(m[1]) > verses && verses > 0) {
      if (i === last && count('ending')) part[i] = 'ending';
      else if (count('bridge')) part[i] = 'bridge';
    }
  });
}

/** Teile eines Lieds: wiederholte Blöcke = Refrain (zweiter wiederholter Block = Bridge), übrige = Strophe 1, 2 …; kurz am Rand = Intro/Schluss */
function partsFor(sg, grp, gcount, texts, title) {
  const len = sg.end - sg.start + 1;
  const part = new Array(len).fill('');
  const rep = [];
  for (let c = sg.start; c <= sg.end; c++) {
    let cnt = 0;
    for (let d = sg.start; d <= sg.end; d++) if (grp[d] === grp[c]) cnt++;
    rep.push(cnt > 1);
  }
  // Blöcke: gleiche Art hintereinander; Titelfolie vorne gehört zu keinem Block (Lied startet beim ersten Teil)
  const blocks = [];
  let first = 0;
  if (title[sg.start]) first = 1;
  for (let i = first; i < len; i++) {
    if (!blocks.length || blocks[blocks.length - 1].rep !== rep[i]) blocks.push({ rep: rep[i], from: i, to: i, g: grp[sg.start + i] });
    else blocks[blocks.length - 1].to = i;
  }
  // einmalige Blöcke teilen: kurzer Ruf vorne (≤ 3 Wörter) = eigener Block (Intro); zwei „volle“ Folien hintereinander = zwei Strophen
  // (eine halbe Strophe je Folie bleibt zusammen). „Voll“ = mindestens so viele Zeilen wie die meisten Folien dieses Lieds, mindestens 3.
  const lines = [];
  for (let i = 0; i < len; i++) lines.push(texts[sg.start + i].split('\n').length);
  const sorted = lines.slice().sort((a, b) => a - b);
  const full = Math.max(3, sorted[Math.floor(sorted.length / 2)]);
  const wordsAt = (i) => texts[sg.start + i].split(/\s+/).length;
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    if (b.rep || b.from === b.to) continue;
    let cutAt = -1;
    if (bi === 0 && wordsAt(b.from) <= 3 && wordsAt(b.from + 1) > 3) cutAt = b.from + 1;
    else for (let i = b.from + 1; i <= b.to && cutAt < 0; i++) if (lines[i - 1] >= full && lines[i] >= full) cutAt = i;
    if (cutAt > 0) {
      blocks.splice(bi + 1, 0, { rep: false, from: cutAt, to: b.to, g: grp[sg.start + cutAt] });
      b.to = cutAt - 1;
    }
  }
  const repBlocks = blocks.filter((b) => b.rep);
  // häufigster Anfang eines wiederholten Blocks = Refrain
  const cnt = new Map();
  for (const b of repBlocks) cnt.set(b.g, (cnt.get(b.g) || 0) + 1);
  let main = -1, mc = 0;
  for (const [g, c] of cnt) if (c > mc) { main = g; mc = c; }
  const words = (b) => {
    let w = 0;
    for (let i = b.from; i <= b.to; i++) w += texts[sg.start + i].split(/\s+/).length;
    return w;
  };
  let verse = 0;
  blocks.forEach((b, bi) => {
    let label;
    if (b.rep) label = b.g === main || !cnt.has(b.g) ? 'chorus' : 'bridge';
    else if (repBlocks.length && bi === 0 && blocks.length > 2 && b.from === b.to && words(b) <= 8) label = 'intro';
    else if (repBlocks.length && bi === blocks.length - 1 && bi > 0 && b.from === b.to && words(b) <= 8) label = 'ending';
    else label = 'verse ' + (++verse);
    part[b.from] = label;
  });
  // ohne Wiederholung (Choral, jede Folie eine Strophe?) und sehr kurze/lange Lieder: unsicher
  const u = !repBlocks.length && len > 1 ? 1 : 0;
  return { part, u };
}

// ---------------------------------------------------------------- Folgen und Bearbeiten
/** Beginn des Lieds, zu dem Folie i gehört (Grenze n, anderes Lied oder Nicht-Lied davor); -1 = kein Lied */
export function runStart(slides, i) {
  const s = slides && slides[i];
  if (!s || s.type !== 'song') return -1;
  let j = i;
  while (j > 0 && !slides[j].n && slides[j - 1] && slides[j - 1].type === 'song' && slides[j - 1].song === s.song) j--;
  return j;
}

/** Ende (letzte Folie) des Lieds ab start */
export function runEnd(slides, start) {
  let j = start;
  while (j + 1 < slides.length && !slides[j + 1].n && slides[j + 1].type === 'song' && slides[j + 1].song === slides[start].song) j++;
  return j;
}

/**
 * Folie → was die Präsentation zeigt (für presentmatch.decide).
 * @returns null (Folie unbekannt) | { type: 'blank'|'reading'|'other' } | { type: 'song', songId, label, occ, start }
 */
export function resolve(file, index) {
  const slides = file && Array.isArray(file.slides) ? file.slides : [];
  const s = slides[index];
  if (!s || typeof index !== 'number') return null;
  if (s.type === 'none' || (s.type === 'song' && !s.song)) return { type: 'blank' };
  if (s.type !== 'song') return { type: s.type };
  const st = runStart(slides, index);
  let label = '', at = -1;
  for (let j = index; j >= st; j--) if (slides[j].part) { label = slides[j].part; at = j; break; }
  let occ = 0;
  if (label) for (let j = st; j <= at; j++) if (slides[j].part === label) occ++;
  return { type: 'song', songId: s.song, label, occ, start: st };
}

/** Kopie der Zuordnung (nur die Felder, ohne Objekt-Spread) */
function copy(slides) {
  return slides.map((s) => ({ t: s.t, b: s.b, song: s.song, type: s.type, part: s.part, n: s.n ? 1 : 0, u: s.u ? 1 : 0 }));
}

/** Lied-Grenze setzen: ab Folie i beginnt ein neues Lied (song: dieses Lied, sonst bleibt das bisherige, bis man eins wählt) */
export function setBorder(slides, i, song) {
  const out = copy(slides);
  if (!out[i]) return out;
  const st = runStart(out, i);
  const end = st >= 0 ? runEnd(out, st) : i;
  out[i].n = 1;
  out[i].type = 'song';
  if (!out[i].part) out[i].part = 'verse 1';
  if (song !== undefined) for (let j = i; j <= Math.max(end, i); j++) if (out[j].type === 'song') out[j].song = song;
  for (let j = i; j <= Math.max(end, i); j++) out[j].u = 0;
  return out;
}

/** Grenze verschieben: das Lied, das bei from beginnt, beginnt jetzt bei to (Folien dazwischen wechseln das Lied) */
export function moveBorder(slides, from, to) {
  const out = copy(slides);
  if (!out[from] || !out[to] || from === to || !out[from].n) return out;
  const song = out[from].song;
  if (to < from) {
    const prevStart = runStart(out, from - 1);
    if (prevStart >= 0 && to <= prevStart) return out;   // nicht über den Anfang des Lieds davor hinaus
    const startPart = out[from].part || 'verse 1';
    // Folien dazwischen gehören jetzt zu diesem Lied – auch leere/Nicht-Lied-Folien, über die man die Grenze gezogen hat
    for (let j = to; j <= from; j++) { out[j].type = 'song'; out[j].song = song; out[j].part = ''; }
    out[to].part = startPart;
    out[from].n = 0;
    out[to].n = 1;
    out[to].type = 'song';
  } else {
    const end = runEnd(out, from);
    if (to > end) return out;
    const prev = from > 0 ? out[from - 1] : null;
    const prevSong = prev && prev.type === 'song' ? prev.song : '';
    const startPart = out[from].part;
    for (let j = from; j < to; j++) {
      if (out[j].type !== 'song') continue;
      out[j].song = prevSong;
      out[j].part = '';
      if (!prevSong) { out[j].type = 'none'; out[j].part = ''; }
    }
    out[from].n = 0;
    out[to].n = 1;
    if (!out[to].part) out[to].part = startPart || 'verse 1';
    out[to].type = 'song';
  }
  const st = runStart(out, to);
  for (let j = Math.max(0, st); j <= runEnd(out, Math.max(0, st)); j++) out[j].u = 0;
  return out;
}

/** Grenze entfernen: das Lied ab i gehört zum Lied davor */
export function removeBorder(slides, i) {
  const out = copy(slides);
  if (!out[i] || i === 0) return out;
  const prev = out[i - 1];
  const end = runEnd(out, i);
  out[i].n = 0;
  if (prev.type === 'song') for (let j = i; j <= end; j++) if (out[j].type === 'song') out[j].song = prev.song;
  return out;
}

/** Lied für das ganze Lied wählen, zu dem Folie i gehört */
export function setSong(slides, i, song) {
  const out = copy(slides);
  const st = runStart(out, i);
  if (st < 0) { if (out[i]) { out[i].type = 'song'; out[i].song = song; out[i].n = 1; out[i].u = 0; } return out; }
  const end = runEnd(out, st);
  for (let j = st; j <= end; j++) { out[j].song = song; out[j].u = 0; }
  out[st].n = 1;
  return out;
}

/** Teil ab Folie i (leer = Folie gehört zum Teil davor) */
export function setPart(slides, i, label) {
  const out = copy(slides);
  if (out[i]) { out[i].part = cleanLabel(label); out[i].u = 0; }
  return out;
}

/** Art der Folie: song (Lied), none (kein Lied, Licht bleibt), reading (Lesung), other (Ansage) */
export function setType(slides, i, type) {
  const out = copy(slides);
  if (!out[i] || SLIDE_TYPES.indexOf(type) < 0) return out;
  if (type === 'song') {
    const prev = i > 0 ? out[i - 1] : null;
    out[i].type = 'song';
    if (!out[i].song && prev && prev.type === 'song') out[i].song = prev.song;
  } else {
    out[i].type = type; out[i].song = ''; out[i].part = '';
    // die Folie danach beginnt (wieder) ein Lied: Grenze dort, damit „nächstes Lied“ erkannt wird
    if (out[i + 1] && out[i + 1].type === 'song') out[i + 1].n = 1;
  }
  out[i].u = 0;
  return out;
}

/** Lieder der Zuordnung in der Reihenfolge: [{ start, end, song, u }] (für Anzeige und Farben) */
export function songRuns(slides) {
  const out = [];
  const list = Array.isArray(slides) ? slides : [];
  for (let i = 0; i < list.length; i++) {
    const st = runStart(list, i);
    if (st === i) {
      const end = runEnd(list, i);
      let u = 0;
      for (let j = i; j <= end; j++) if (list[j].u) u = 1;
      out.push({ start: i, end, song: list[i].song, u });
    }
  }
  return out;
}

/** Ähnlichkeit zweier Titel (für die Oberfläche: Lied-Auswahl sortieren) */
export function titleScore(a, b) { return similarity(normTitle(a), normTitle(b)); }

// ---------------------------------------------------------------- für den Server (QJSEngine)
/** neue Datei: Folien bereinigen, Vorschlag berechnen → Datei-Eintrag (auto) */
export function newFile(fp, name, count, slidesRaw, songs, plan, planId, files, at) {
  const slides = cleanSlides(slidesRaw);
  const sg = suggest(slides, songs, { plan, files, fp: cleanFp(fp) });
  const c = Number(count);
  return { fp: cleanFp(fp), name: cleanText(name, SLIDE_LIMITS.name), count: isFinite(c) && c >= 0 && c <= 100000 ? Math.floor(c) : slides.length,
    at: cleanText(at, 40), auto: true, plan: typeof planId === 'number' && planId >= 0 ? planId : null,
    slides: slides.map((s, i) => ({ t: s.t, b: s.b, song: sg.slides[i].song, type: sg.slides[i].type, part: sg.slides[i].part, n: sg.slides[i].n, u: sg.slides[i].u })) };
}

/** Vorschlag für eine gespeicherte Datei (Neu vorschlagen): nur Zuordnung, Texte bleiben */
export function resuggest(fileRaw, songs, plan, files) {
  const f = cleanFile(fileRaw, (Array.isArray(songs) ? songs : []).map((x) => x && x.id));
  if (!f) return null;
  const sg = suggest(f.slides, songs, { plan, files, fp: f.fp });
  return f.slides.map((s, i) => ({ t: s.t, b: s.b, song: sg.slides[i].song, type: sg.slides[i].type, part: sg.slides[i].part, n: sg.slides[i].n, u: sg.slides[i].u }));
}

/** Zuordnung aus der Oberfläche übernehmen: Texte aus der gespeicherten Datei, Zuordnung bereinigt (nur vorhandene Lieder) */
export function applyMapping(fileRaw, mapping, songIds, plan, at) {
  const f = cleanFile(fileRaw, songIds);
  if (!f) return null;
  const m = Array.isArray(mapping) ? mapping : [];
  const merged = f.slides.map((s, i) => {
    const e = m[i] && typeof m[i] === 'object' ? m[i] : {};
    return { t: s.t, b: s.b, song: e.song, type: e.type, part: e.part, n: e.n, u: e.u };
  });
  const p = Number(plan);
  return cleanFile({ fp: f.fp, name: f.name, count: f.count, at, auto: false, plan: isFinite(p) && p >= 0 ? p : f.plan, slides: merged }, songIds);
}

/** Folie einer gespeicherten Datei → was die Präsentation zeigt (resolve), Eintrag vorher bereinigt */
export function resolveIn(fileRaw, songIds, index) {
  const f = cleanFile(fileRaw, songIds);
  return f ? resolve(f, index) : null;
}

/** eine Folie einer gespeicherten Datei (Text, leer) für den einfachen Modus */
export function slideAt(fileRaw, index) {
  const s = fileRaw && Array.isArray(fileRaw.slides) ? fileRaw.slides[index] : null;
  if (!s || typeof s !== 'object') return null;
  const t = cleanSlideText(typeof s.t === 'string' ? s.t : '');
  return { t, b: s.b === true || !hasWord(t) };
}

// ---------------------------------------------------------------- Zwischenspeicher im Server (je Meldung nicht die ganze Datei umwandeln)
// Die QJSEngine des Servers behält dieses Modul: bereinigte Datei je Kennung + Stand (rev), Titel-Suche einmal je Datei.
const cache = new Map();
/** im Zwischenspeicher? (Server fragt zuerst so, nur bei false schickt er die Datei mit cacheFile) */
export function cached(fp, rev) {
  const c = cache.get(fp);
  return !!c && c.rev === rev;
}
export function cacheFile(fp, rev, fileRaw, songs) {
  const ids = (Array.isArray(songs) ? songs : []).map((x) => x && x.id);
  const file = cleanFile(fileRaw, ids);
  if (cache.size >= 16 && !cache.has(fp)) cache.delete(cache.keys().next().value);
  cache.set(fp, { rev, file, find: titleIndex(songs), bound: new Map() });
  return !!file;
}
/** Folie → Lied + Teil aus dem Zwischenspeicher (resolve) */
export function cachedResolve(fp, index) {
  const c = cache.get(fp);
  return c && c.file ? resolve(c.file, index) : null;
}
/** einfacher Modus: ist Folie index eine Grenze (leer oder Titel)? null = Folie unbekannt */
export function cachedBoundary(fp, index) {
  const c = cache.get(fp);
  const s = c && c.file ? c.file.slides[index] : null;
  if (!s) return null;
  if (!c.bound.has(index)) c.bound.set(index, s.b || !hasWord(s.t) || !!c.find(s.t));
  return c.bound.get(index);
}
