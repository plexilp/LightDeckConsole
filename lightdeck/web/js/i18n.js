// LightDeck Console – Übersetzungen (Deutsch ist die Grundsprache, weitere Sprachen als JSON unter web/lang/<code>/).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// So wird übersetzt:
//   t('Szene gespeichert')                    → der deutsche Text ist der Schlüssel; fehlt die Übersetzung, bleibt Deutsch
//   t('{n} Lampen', { n: 3 })                 → Platzhalter in geschweiften Klammern
//   tn(n, '1 Lampe', '{n} Lampen')            → Einzahl/Mehrzahl
//   locale()                                  → 'de-DE' bzw. 'en-GB' für toLocaleString & Co.
//   t('Eingang@@Tür')                         → gleiches Wort, andere Bedeutung: deutsch „Eingang“, eigener Schlüssel
// Statische Texte in index.html (Textknoten, title, placeholder, aria-label, label, alt) übersetzt translateDom() beim Start.
// Selbst vergebene Namen (Szenen, Lampen, Gruppen …) werden nie übersetzt: sie laufen nicht durch t(), und Bereiche mit
// translate="no" überspringt translateDom().
// Die Sprache gilt je Gerät: ☰ › 🌐 (localStorage „ldc.lang“) oder ?lang=… in der Adresse (z. B. Kiosk), sonst Deutsch.
// Prüfung in der CI: lightdeck/tools/i18n-check.mjs (meldet Texte ohne Übersetzung).

/** Sprachen, die es gibt (Code → eigener Name der Sprache) */
export const LANGS = { de: 'Deutsch', en: 'English', nl: 'Nederlands', fr: 'Français', es: 'Español', pl: 'Polski' };
/** Sprachdateien je Sprache (web/lang/<code>/<datei>.json) – jede Datei ein Bereich, damit mehrere gleichzeitig wachsen können */
export const FILES = ['core', 'bedienen', 'einrichten', 'einrichten2', 'server', 'sim', 'lieder', 'ki', 'shows', 'einstellungen', 'orientierung', 'lieder2', 'seiten', 'zustaende', 'smarthome', 'bedienelemente', 'kompat', 'umgebungen', 'vorrat', 'beispiele', 'teilimport', 'musik', 'autolayout', 'farbeholen', 'aussehen', 'https', 'alltag', 'einrichtung', 'bedienmodus', 'vorlagen'];
const LOCALES = { de: 'de-DE', en: 'en-GB', nl: 'nl-NL', fr: 'fr-FR', es: 'es-ES', pl: 'pl-PL' };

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
export function t(s, vars) { return fill(dict.get(s) ?? s.replace(CTX, ''), vars); }
/* gleiche deutsche Wörter mit verschiedener Bedeutung: t('Eingang@@Tür') zeigt deutsch „Eingang“, übersetzt aber eigenständig */
const CTX = /@@[^@]*$/;
/** Einzahl/Mehrzahl: tn(3, '1 Lampe', '{n} Lampen') */
export function tn(n, one, many, vars) { return t(n === 1 ? one : many, { n, ...vars }); }
/** Gebietsschema für Zahlen, Datum und Uhrzeit */
export const locale = () => LOCALES[lang] || 'de-DE';
/** Sprache wechseln (lädt die Seite neu) */
export function setLang(code) {
  if (!LANGS[code]) return;
  localStorage.setItem('ldc.lang', code);
  const u = new URL(location.href); u.searchParams.delete('lang'); u.hash = '';   /* ohne #einstellungen/…: sonst lädt die Seite nicht neu */
  history.replaceState(history.state, '', u.href);
  window.ldcReloading = true;   /* LightDeck Console: keine Nachfrage „Seite verlassen?“ (smarthome.js) */
  location.reload();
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

/*
 * Meldungen vom Server (Fehler, Hinweise) kommen deutsch. Fest: genauer Text als Schlüssel. Mit Namen darin
 * („Gerät „Par 3“ nicht gefunden“): Vorlagen mit Platzhaltern (aus %1 im Server-Code wird {1}) – der Text wird an der
 * Vorlage erkannt und mit denselben Werten übersetzt. Die Schlüssel sammelt i18n-check.mjs aus lightdeck/server/*.cpp.
 */
let serverRx = null;
export function tServer(msg) {
  if (lang === 'de' || typeof msg !== 'string' || !msg) return msg;
  if (dict.has(msg)) return dict.get(msg);
  serverRx ??= [...dict.keys()].filter((k) => /\{\w+\}/.test(k)).map((k) => {
    const parts = k.split(/\{(\w+)\}/), names = [];
    let src = '^', lit = 0;
    parts.forEach((p, i) => { if (i % 2) { names.push(p); src += '([\\s\\S]+?)'; } else { lit += p.length; src += p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); } });
    return { k, names, rx: new RegExp(src + '$'), lit };
  }).filter((x) => x.lit >= 4).sort((a, b) => b.lit - a.lit);
  for (const { k, names, rx } of serverRx) {
    const m = rx.exec(msg);
    if (m) return fill(dict.get(k), Object.fromEntries(names.map((n, i) => [n, dict.get(m[i + 1]) ?? m[i + 1]]))   /* einzelne bekannte Wörter („Lampe“) mit übersetzen */);
  }
  return msg;
}

if (typeof document !== 'undefined') {   // im Browser (Node-Tests laden Module aus sim/ ohne Seite)
  document.documentElement.lang = lang;
  translateDom(document.head);
  translateDom(document.body);
}
