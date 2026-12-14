// Sprach- und Textbefehle für DMX Live: „Gottesdienst an“, „Master auf 50 Prozent“, „Blackout“, „alles aus“,
// „Fader Altar auf 70“, „heller“, „Lobpreis Blau an und Master 80“. Reiner Text-Parser (kein Netz, keine KI) –
// die Spracherkennung selbst übernimmt der Browser (Web Speech API), getippte Befehle gehen immer.
//
// parseCommands(text, { functions: [{id, name}], faders: [{id, label}] })
//   → { actions: [{kind:'fn', id, name, on}|{kind:'master', value|delta}|{kind:'blackout', on}|{kind:'stopAll'}|
//                 {kind:'fader', id, label, value}], problems: [Text], parts: [Text] }
// Werte 0–255 (Master, Fader); delta in Prozentpunkten.

import { t } from '../js/i18n.js';   // nur Rückmeldungen – die Befehlswörter bleiben deutsch

/** klein, ohne Umlaute/Satzzeichen, Zahlwörter → Ziffern */
export function normalize(s) {
  let t = String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[„“"'!?.;:()]/g, ' ').replace(/(\d)\s*%/g, '$1 prozent').replace(/%/g, ' prozent ')
    .replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim();
  return numberWords(t);
}

const UNITS = { ein: 1, eins: 1, eine: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9 };
const TENS = { zehn: 10, zwanzig: 20, dreissig: 30, vierzig: 40, fuenfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
const SPECIAL = { null: 0, elf: 11, zwoelf: 12, dreizehn: 13, vierzehn: 14, fuenfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, hundert: 100, einhundert: 100 };
function numberWords(t) {
  return t.split(' ').map((w) => {
    if (SPECIAL[w] !== undefined) return String(SPECIAL[w]);
    if (TENS[w] !== undefined) return String(TENS[w]);
    const m = /^(ein|zwei|drei|vier|fuenf|sechs|sieben|acht|neun)und(zwanzig|dreissig|vierzig|fuenfzig|sechzig|siebzig|achtzig|neunzig)$/.exec(w);
    if (m) return String(UNITS[m[1]] + TENS[m[2]]);
    if (UNITS[w] !== undefined && w !== 'ein' && w !== 'eine') return String(UNITS[w]);
    return w;
  }).join(' ');
}

const OFF = /\b(aus|ausschalten|abschalten|ausmachen|stopp|stop|stoppe|stoppen|beenden|beende|weg)\b/;
// Wörter, die beim Namensvergleich nicht zählen
const FILLER = new Set(['bitte', 'mal', 'jetzt', 'die', 'der', 'das', 'den', 'dem', 'szene', 'chaser', 'effekt', 'licht', 'stimmung', 'auf',
  'an', 'aus', 'ein', 'mach', 'mache', 'schalte', 'schalt', 'starte', 'start', 'stopp', 'stop', 'beende', 'beenden', 'prozent', 'fader', 'regler', 'und', 'zu', 'noch', 'etwas', 'bisschen']);

/** Ähnlichkeit zweier Wörter (für ungenaue Spracherkennung) */
function wordMatch(a, b) {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  if (a.length >= 4 && b.length >= 4 && levenshtein(a, b) <= (Math.max(a.length, b.length) >= 8 ? 2 : 1)) return 0.8;
  return 0;
}
function levenshtein(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Namensvarianten: ganzer Name, ohne Klammerzusatz, jede Alternative bei „/“ („Weihnachten / Ostern (gold)“),
 *  dazu zusammengeschrieben („Orgel-Scheinwerfer“ ↔ gesprochen „Orgelscheinwerfer“) – LightDeck Console */
function variants(name) {
  const out = [name], bare = String(name).replace(/\([^)]*\)/g, ' ').trim();
  if (bare && bare !== name) out.push(bare);
  if (bare.includes('/')) out.push(...bare.split('/').map((x) => x.trim()).filter(Boolean));
  for (const v of [...out]) {
    const nw = normalize(v).split(' ').filter((w) => w && !FILLER.has(w) && !/^\d+$/.test(w));
    if (nw.length > 1) out.push(nw.join(''));
  }
  return out;
}
/** gesprochene Wörter plus je zwei/drei aufeinanderfolgende zusammengeschrieben („orgel scheinwerfer“ → „orgelscheinwerfer“) */
function withJoined(words) {
  const w = words.filter((x) => x && !FILLER.has(x) && !/^\d+$/.test(x)), out = [...words];
  for (let i = 0; i < w.length - 1; i++) { out.push(w[i] + w[i + 1]); if (i < w.length - 2) out.push(w[i] + w[i + 1] + w[i + 2]); }
  return out;
}
/** wie gut passt ein Name zum gesprochenen Text (0–1)? Alle Namenswörter sollen vorkommen. */
function nameScore(name, spoken) {
  const words = withJoined(spoken);
  let bestScore = 0;
  for (const v of variants(name)) {
    const nw = normalize(v).split(' ').filter((w) => w && !FILLER.has(w));
    if (!nw.length) continue;
    let sum = 0;
    for (const w of nw) sum += Math.max(0, ...words.map((x) => wordMatch(w, x)));
    bestScore = Math.max(bestScore, sum / nw.length);
  }
  return bestScore;
}
function best(list, words, key) {
  // ab 0,5: mindestens die Hälfte der Namenswörter passt (bei „Lobpreis“ allein passen mehrere → nachfragen)
  const scored = list.map((x) => ({ x, s: nameScore(x[key], words) })).filter((e) => e.s >= 0.5).sort((a, b) => b.s - a.s);
  if (!scored.length) return { hit: null };
  const top = scored.filter((e) => e.s >= scored[0].s - 0.001);
  if (scored[0].s < 0.6 && top.length > 1) return { hit: null, ambiguous: top.map((e) => e.x[key]) };
  // gleich gut: das mit den meisten passenden Wörtern im Namen (spezifischer) gewinnt, sonst mehrdeutig
  if (top.length > 1) {
    const len = (e) => normalize(e.x[key]).split(' ').filter((w) => w && !FILLER.has(w)).length;
    top.sort((a, b) => len(b) - len(a));
    if (len(top[0]) === len(top[1])) return { hit: null, ambiguous: top.map((e) => e.x[key]) };
  }
  return { hit: top[0].x, score: top[0].s };
}
/** bester Treffer für einen gesprochenen Text in einer Liste ({hit, score} | {hit: null, ambiguous}) – auch für Gruppen */
export function matchName(list, text, key = 'name') { return best(list, normalize(text).split(' '), key); }
const percent = (t) => { const m = /\b(\d{1,3})\b/.exec(t); if (m) return Math.max(0, Math.min(100, +m[1])); if (/\b(halb|haelfte)\b/.test(t)) return 50; if (/\bvoll\b/.test(t)) return 100; return null; };
const to255 = (p) => Math.round((p / 100) * 255);

export function parseCommands(text, ctx = {}) {
  const functions = ctx.functions || [], faders = ctx.faders || [];
  const parts = normalize(text).split(/\s*(?:,|\bund dann\b|\bdann\b|\bund\b)\s*/).filter(Boolean);
  const actions = [], problems = [];
  for (const part of parts) {
    const words = part.split(' ');
    const p = percent(part);
    // Blackout
    if (/\b(blackout|black out|verdunkel\w*)\b/.test(part)) { actions.push({ kind: 'blackout', on: !/\b(aus|beenden|beende|weg|ende|stopp)\b/.test(part) }); continue; }
    // Alles aus
    // (passt ein Szenenname gut, z. B. „Abendmahl-Licht aus“, gilt die Szene – LightDeck Console)
    if (/\b(alles|alle|licht|lichter|komplett)\b.*\b(aus|stopp|stop|beenden)\b|\b(stopp|stop|beende)\b.*\b(alles|alle)\b/.test(part) && !/\bmaster\b/.test(part)
      && !((best(functions, words, 'name').score || 0) >= 0.8)) { actions.push({ kind: 'stopAll' }); continue; }
    // Fader aus einem Layout (Name + Zahl, oder „fader …“)
    const fd = faders.length ? best(faders, words, 'label') : { hit: null };
    if (fd.hit && (p !== null || /\b(aus|voll)\b/.test(part)) && (/\b(fader|regler)\b/.test(part) || !best(functions, words, 'name').hit || fd.score >= (best(functions, words, 'name').score || 0))) {
      actions.push({ kind: 'fader', id: fd.hit.id, label: fd.hit.label, value: to255(p ?? (/\bvoll\b/.test(part) ? 100 : 0)) }); continue;
    }
    // Master / Gesamthelligkeit
    const masterWord = /\b(master|gesamt\w*|helligkeit|alles)\b/.test(part);
    if (/\b(heller|dunkler)\b/.test(part) && (masterWord || !best(functions, words, 'name').hit)) {
      const step = p ?? 20; actions.push({ kind: 'master', delta: /heller/.test(part) ? step : -step }); continue;
    }
    if (masterWord && p !== null) { actions.push({ kind: 'master', value: to255(p) }); continue; }
    // Funktion (Szene, Chaser, Effekt) an/aus
    const fn = best(functions, words, 'name');
    if (fn.hit) { actions.push({ kind: 'fn', id: fn.hit.id, name: fn.hit.name, on: !OFF.test(part) }); continue; }
    if (fn.ambiguous) { problems.push(t('„{part}“: mehrere passen ({list})', { part, list: fn.ambiguous.join(', ') })); continue; }
    problems.push(t('„{part}“ nicht verstanden', { part }));
  }
  return { actions, problems, parts };
}

/** kurze Beschreibung für die Rückmeldung */
export function describe(a) {
  if (a.kind === 'fn') return `${a.name} ${a.on ? t('an') : t('aus')}`;   // kein Satz-Schlüssel „{name} aus“: der würde in tServer() auf jede Meldung mit „… aus“ passen
  if (a.kind === 'master') return a.value !== undefined ? `Master ${Math.round((a.value / 255) * 100)} %` : `Master ${a.delta > 0 ? '+' : ''}${a.delta} %`;
  if (a.kind === 'blackout') return a.on ? t('Blackout an') : t('Blackout aus');
  if (a.kind === 'stopAll') return t('alles aus');
  if (a.kind === 'fader') return `Fader ${a.label} ${Math.round((a.value / 255) * 100)} %`;
  return a.kind;
}
