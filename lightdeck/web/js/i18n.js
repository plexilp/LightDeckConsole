// LightDeck Console – Übersetzungen (Deutsch ist die Grundsprache, weitere Sprachen als JSON unter web/lang/<code>/).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// So wird übersetzt:
//   t('Szene gespeichert')                    → der deutsche Text ist der Schlüssel; fehlt die Übersetzung, bleibt Deutsch
//   t('{n} Lampen', { n: 3 })                 → Platzhalter in geschweiften Klammern
//   tn(n, '1 Lampe', '{n} Lampen')            → Einzahl/Mehrzahl
//   locale()                                  → 'de-DE' bzw. 'en-GB' für toLocaleString & Co.
// Statische Texte in index.html (Textknoten, title, placeholder, aria-label, label, alt) übersetzt translateDom() beim Start.
// Selbst vergebene Namen (Szenen, Lampen, Gruppen …) werden nie übersetzt: sie laufen nicht durch t(), und Bereiche mit
// translate="no" überspringt translateDom().
// Die Sprache gilt je Gerät: ☰ › 🌐 (localStorage „ldc.lang“) oder ?lang=… in der Adresse (z. B. Kiosk), sonst Deutsch.
// Prüfung in der CI: lightdeck/tools/i18n-check.mjs (meldet Texte ohne Übersetzung).

/** Sprachen, die es gibt (Code → eigener Name der Sprache) */
export const LANGS = { de: 'Deutsch', en: 'English' };
/** Sprachdateien je Sprache (web/lang/<code>/<datei>.json) – jede Datei ein Bereich, damit mehrere gleichzeitig wachsen können */
export const FILES = ['core', 'bedienen', 'einrichten', 'einrichten2', 'server', 'sim'];
const LOCALES = { de: 'de-DE', en: 'en-GB' };

function pickLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && LANGS[q]) { localStorage.setItem('ldc.lang', q); return q; }
    const s = localStorage.getItem('ldc.lang');
    if (s && LANGS[s]) return s;
  } catch { /* ohne localStorage */ }
  // bewusst nicht nach der Browsersprache: Raspberry Pi OS ist ab Werk englisch – der Pi soll nicht ungefragt umschalten
  return 'de';
}

export const lang = pickLang();
const dict = new Map();

async function load() {
  if (lang === 'de') return;
  const base = new URL(`../lang/${lang}/`, import.meta.url);
  const parts = await Promise.all(FILES.map((f) => fetch(new URL(f + '.json', base), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))));
  for (const p of parts) for (const [k, v] of Object.entries(p)) if (typeof v === 'string' && v) dict.set(k, v);
}
await load();

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

/** Text in der gewählten Sprache (Schlüssel = deutscher Text) */
export function t(s, vars) { return fill(dict.get(s) ?? s, vars); }
/** Einzahl/Mehrzahl: tn(3, '1 Lampe', '{n} Lampen') */
export function tn(n, one, many, vars) { return t(n === 1 ? one : many, { n, ...vars }); }
/** Gebietsschema für Zahlen, Datum und Uhrzeit */
export const locale = () => LOCALES[lang] || 'de-DE';
/** Sprache wechseln (lädt die Seite neu) */
export function setLang(code) {
  if (!LANGS[code]) return;
  localStorage.setItem('ldc.lang', code);
  const u = new URL(location.href); u.searchParams.delete('lang');
  location.replace(u.href);
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'label', 'alt'];
/** statische Texte eines Bereichs übersetzen (Textknoten und Attribute), translate="no" wird übersprungen */
export function translateDom(root = document.body) {
  if (lang === 'de' || !root) return;
  const skip = (el) => el?.closest?.('[translate="no"], script, style, code, pre');
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const raw = n.nodeValue, key = raw.trim();
    if (!key || !dict.has(key) || skip(n.parentElement)) continue;
    n.nodeValue = raw.replace(key, dict.get(key));
  }
  for (const el of root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(','))) {
    if (skip(el)) continue;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && dict.has(v.trim())) el.setAttribute(a, dict.get(v.trim()));
    }
  }
}
document.documentElement.lang = lang;
translateDom(document.head);
translateDom(document.body);
