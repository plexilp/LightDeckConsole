#!/usr/bin/env node
// LightDeck Console – Übersetzungen prüfen (Apache-2.0).
// Sammelt alle Texte, die übersetzt werden: t('…') / tn(n, '…', '…') im JavaScript der Weboberfläche und statische Texte in
// index.html (Textknoten sowie title, placeholder, aria-label, label, alt). Vergleicht mit web/lang/<code>/*.json.
//
//   node lightdeck/tools/i18n-check.mjs              Übersicht je Sprache
//   node lightdeck/tools/i18n-check.mjs --strict     Fehler (Exit 1), wenn eine Übersetzung fehlt oder Platzhalter nicht passen
//   node lightdeck/tools/i18n-check.mjs --missing en fehlende Schlüssel als JSON (zum Ausfüllen)
//   node lightdeck/tools/i18n-check.mjs --scan [datei…]  deutsche Texte im JavaScript, die noch nicht in t() stehen
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');
const args = process.argv.slice(2);

function jsFiles() {
  const out = [];
  for (const d of ['js', 'js/core', 'sim']) for (const f of readdirSync(join(WEB, d))) if (f.endsWith('.js') && f !== 'i18n.js') out.push(join(WEB, d, f));
  return out;
}
/** JS-Zeichenkette ab Position i (', " oder `) lesen; gibt [Text, Ende] oder null (Vorlage mit ${…}) */
function readString(src, i) {
  const q = src[i];
  let s = '';
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') {
      const n = src[j + 1];
      s += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'u' ? String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)) : n;
      j += n === 'u' ? 5 : 1;
      continue;
    }
    if (q === '`' && c === '$' && src[j + 1] === '{') return null;
    if (c === q) return [s, j + 1];
    s += c;
  }
  return null;
}
/** alle Schlüssel aus t('…') und tn(x, '…', '…') */
export function keysFromJs(src, file, out) {
  const rx = /\b(tn?)\(/g;
  for (let m; (m = rx.exec(src));) {
    if (/[\w$.]/.test(src[m.index - 1] || '')) continue;   // z. B. obj.t(…) oder at(…)
    let i = m.index + m[0].length;
    const lits = [];
    for (let k = 0; k < (m[1] === 'tn' ? 3 : 1); k++) {
      while (/\s/.test(src[i])) i++;
      if (m[1] === 'tn' && k === 0) {   // erstes Argument: Zahl (beliebiger Ausdruck bis zum Komma auf gleicher Ebene)
        let depth = 0;
        for (; i < src.length; i++) { const c = src[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && depth === 0) break; }
        i++; continue;
      }
      if (!`'"\``.includes(src[i])) break;
      const r = readString(src, i); if (!r) break;
      lits.push(r[0]); i = r[1];
      while (/\s/.test(src[i])) i++;
      if (src[i] === ',') i++;
    }
    for (const s of lits) if (s.trim()) (out.get(s) || out.set(s, new Set()).get(s)).add(relative(WEB, file));
  }
}
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
/** statische Texte aus index.html – wie translateDom() sie sieht */
export function keysFromHtml(html, out) {
  html = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');
  const add = (s) => { const k = decode(s).trim(); if (/\p{L}{2,}/u.test(k) || /^\d+(,\d+)? s$/.test(k)) (out.get(k) || out.set(k, new Set()).get(k)).add('index.html'); };
  for (const m of html.matchAll(/>([^<]+)</g)) add(m[1]);
  for (const m of html.matchAll(/\s(?:title|placeholder|aria-label|label|alt)="([^"]*)"/g)) add(m[1]);
}
/** Meldungen aus dem Server-Code (lightdeck/server/*.cpp): Zeichenketten mit Leerzeichen und deutschem Text; %1 → {1} */
export function keysFromCpp(src, file, out) {
  const GER = /[äöüÄÖÜß„“]|\b(der|die|das|und|nicht|ist|eine?[nms]?|mit|für|auf|wird|werden|bitte|noch|alle|keine?|fehlt|gibt|kein|Gerät|Szene|Lampe|Gruppe|Funktion|Datei|Modus|Kanal|ungültig|angeben|gefunden|erlaubt|Projekt)\b/;
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) break; i += 2; continue; }
    if (c === "'") { i += src[i + 1] === '\\' ? 4 : 3; continue; }
    if (c === '"' && src[i - 1] !== 'R') {
      let s = '', j = i + 1;
      for (; j < n && src[j] !== '"'; j++) {
        if (src[j] === '\\') { const e = src[++j]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; } else s += src[j];
      }
      i = j + 1;
      // „Gerät: “ + … – nur ganze Meldungen mit Leerzeichen und deutschem Wortlaut
      if (!/\s/.test(s.trim()) || !GER.test(s) || s.length < 6 || /^[a-z]+\.[a-z.]+$/i.test(s)) continue;
      const k = s.replace(/%(\d)/g, '{$1}').trim();
      (out.get(k) || out.set(k, new Set()).get(k)).add('server/' + file);
      continue;
    }
    i++;
  }
}
export function collect() {
  const keys = new Map();
  for (const f of jsFiles()) keysFromJs(readFileSync(f, 'utf8'), f, keys);
  keysFromHtml(readFileSync(join(WEB, 'index.html'), 'utf8'), keys);
  const SRV = join(WEB, '..', 'server');
  for (const f of readdirSync(SRV)) if (f.endsWith('.cpp')) keysFromCpp(readFileSync(join(SRV, f), 'utf8'), f, keys);
  return keys;
}
export function loadLang(code) {
  const dir = join(WEB, 'lang', code), dict = new Map();
  if (!existsSync(dir)) return dict;
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) {
    for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(dir, f), 'utf8')))) {
      if (dict.has(k) && dict.get(k).v !== v) console.warn(`  ⚠ ${code}: „${k}“ doppelt (${dict.get(k).f}, ${f}) mit verschiedenen Übersetzungen`);
      dict.set(k, { v, f });
    }
  }
  return dict;
}
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const tags = (s) => [...String(s).matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1].toLowerCase()).sort().join(',');

/** deutsche Texte im JavaScript ausserhalb von t() (Heuristik: Umlaute oder typische Wörter, mind. 2 Wörter/ein Umlaut) */
function scan(files) {
  const GER = /[äöüÄÖÜß]|\b(der|die|das|und|nicht|ist|eine?n?|mit|für|auf|wird|werden|bitte|noch|alle|keine?|Szene|Lampe|Gruppe|Ablauf|wählen|löschen|anlegen|speichern)\b/;
  let total = 0;
  for (const f of files) {
    const src = readFileSync(f, 'utf8').split('\n');
    const hits = [];
    src.forEach((line, n) => {
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      if (/^\s*(\*|\/\/|import )/.test(line)) return;
      for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
        const s = m[2];
        if (!GER.test(s) || s.length < 3) continue;
        const before = code.slice(0, m.index);
        if (/\btn?\(\s*(?:[^,()]+,\s*)?$/.test(before) || /\btn\([^()]*,\s*(['"`])[^'"`]*\1,\s*$/.test(before)) continue;
        if (/(querySelector|getAttribute|dataset|localStorage|api\.call|import|console\.)/.test(before.slice(-40))) continue;
        hits.push(`${n + 1}: ${s.slice(0, 100)}`);
      }
    });
    if (hits.length) { total += hits.length; console.log(`\n${relative(WEB, f)} (${hits.length})`); for (const h of hits) console.log('  ' + h); }
  }
  console.log(`\n${total} Stellen`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (args[0] === '--scan') {
    scan(args.length > 1 ? args.slice(1).map((a) => (a.startsWith('/') ? a : join(process.cwd(), a))) : jsFiles());
  } else {
    const keys = collect();
    const langs = readdirSync(join(WEB, 'lang'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    if (args[0] === '--missing') {
      const dict = loadLang(args[1] || 'en');
      const miss = Object.fromEntries([...keys.keys()].filter((k) => !dict.has(k)).sort().map((k) => [k, '']));
      console.log(JSON.stringify(miss, null, 1));
    } else {
      let bad = 0;
      console.log(`${keys.size} Texte zum Übersetzen`);
      for (const code of langs) {
        const dict = loadLang(code);
        const missing = [...keys.keys()].filter((k) => !dict.get(k)?.v);
        const wrong = [...keys.keys()].filter((k) => dict.get(k)?.v && (holes(k) !== holes(dict.get(k).v) || tags(k) !== tags(dict.get(k).v)));
        const unused = [...dict.keys()].filter((k) => !keys.has(k));
        console.log(`${code}: ${keys.size - missing.length}/${keys.size} übersetzt, ${missing.length} fehlen, ${wrong.length} mit falschen Platzhaltern/Tags, ${unused.length} unbenutzt`);
        for (const k of missing.slice(0, args.includes('--all') ? 1e9 : 15)) console.log(`  fehlt: „${k}“  (${[...keys.get(k)].join(', ')})`);
        for (const k of wrong) console.log(`  Platzhalter/Tags passen nicht: „${k}“ → „${dict.get(k).v}“`);
        if (args.includes('--unused')) for (const k of unused) console.log(`  unbenutzt: „${k}“ (${dict.get(k).f})`);
        bad += missing.length + wrong.length;
      }
      if (args.includes('--strict') && bad) process.exit(1);
    }
  }
}
