// LightDeck Console – Export „für originales QLC+“ (ZIP): Projekt, eigene Gerätetypen daneben (QLC+ lädt <Hersteller>-<Modell>.qxf
// aus dem Projektordner), Ordner zum Installieren, Begleitdatei <Projekt>.lightdeck.json und eine Anleitung.
// Reine Funktionen auf dem Projekt-XML (wie QLC+ es schreibt) – im Browser und in Node testbar (tests/qlcexport.test.mjs).
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-QLC-KOMPATIBILITAET.md, Stufe K1.
import { t } from './i18n.js';

/** Zeichen, die in Dateinamen unter Windows (\ / : * ? " < > |) bzw. überall (/) nicht gehen */
export const BAD_FILE_CHARS = /[\\/:*?"<>|\u0000-\u001f]/;
const unXml = (s) => String(s).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const xmlAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attrOf = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`)); return m ? unXml(m[1]) : null; };

/** Dateiname, unter dem QLC+ einen fehlenden Gerätetyp neben der Projektdatei sucht (Fixture::loadXML: nur Leerzeichen → „-“) */
export function fallbackFileName(manufacturer, model) {
  return `${String(manufacturer).replace(/ /g, '-')}-${String(model).replace(/ /g, '-')}.qxf`;
}
/** Vorschlag für einen Namen ohne verbotene Zeichen */
export function safeName(s) {
  const n = String(s).replace(/[\\/]/g, '-').replace(/[:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  // unter Windows reservierte Namen (auch mit Endung, z. B. „CON.qxw“): „_“ anhängen
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(n) ? n.replace(/^([^.]*)/, '$1_') : n;
}

function b64ToText(b64) {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** eigene Gerätetypen aus <LightDeckFixtureDefs> (project.export { definitions: true }) */
export function parseDefs(xml) {
  const out = [];
  const block = xml.match(/<LightDeckFixtureDefs>([\s\S]*?)<\/LightDeckFixtureDefs>/);
  if (!block) return out;
  for (const m of block[1].matchAll(/<Definition\s([^>]*)>([^<]*)<\/Definition>/g)) {
    const tag = ' ' + m[1];
    const manufacturer = attrOf(tag, 'Manufacturer') || '', model = attrOf(tag, 'Model') || '';
    const fallback = fallbackFileName(manufacturer, model);
    out.push({ file: attrOf(tag, 'File') || fallback, manufacturer, model, xml: b64ToText(m[2].trim()), fallback, fallbackOk: !BAD_FILE_CHARS.test(fallback) });
  }
  return out;
}
/** Abschnitt <LightDeckFixtureDefs> entfernen (die Gerätetypen liegen im ZIP als eigene Dateien) */
export function stripDefs(xml) { return xml.replace(/<LightDeckFixtureDefs>[\s\S]*?<\/LightDeckFixtureDefs>\s*/, ''); }

/** Abschnitt <Engine>…</Engine> (Funktionen stehen nur dort; die Virtuelle Konsole verweist mit <Function ID="…"/> darauf) */
function engineRange(xml) {
  const a = xml.indexOf('<Engine>'), b = xml.indexOf('</Engine>');
  return a >= 0 && b > a ? [a, b] : [0, xml.length];
}
/** alle <Function ID=… Type=…>…</Function> im Abschnitt <Engine> mit ID, Typ, Name und Text */
function functions(xml) {
  const list = [];
  const [a, b] = engineRange(xml);
  for (const m of xml.slice(a, b).matchAll(/<Function\s[^>]*\bType="[^"]*"[^>]*?(?:\/>|>[\s\S]*?<\/Function>)/g)) {
    const open = m[0].match(/^<Function\s[^>]*>/)[0];
    list.push({ id: Number(attrOf(open, 'ID')), type: attrOf(open, 'Type'), name: attrOf(open, 'Name') || '', text: m[0], index: a + m.index });
  }
  return list;
}

/** Show-Einträge mit eigener Ein-/Ausblendzeit (LightDeck: ShowFunction FadeIn/FadeOut – das originale QLC+ kennt sie nicht) */
export function showFadeItems(xml) {
  const fns = functions(xml), byId = new Map(fns.map((f) => [f.id, f]));
  const items = [];
  for (const show of fns.filter((f) => f.type === 'Show')) {
    for (const m of show.text.matchAll(/<ShowFunction\s[^>]*\/?>/g)) {
      const tag = m[0], fadeIn = attrOf(tag, 'FadeIn'), fadeOut = attrOf(tag, 'FadeOut');
      if (fadeIn === null && fadeOut === null) continue;
      const fnId = Number(attrOf(tag, 'ID'));
      items.push({ showId: show.id, showName: show.name, fnId, fnName: byId.get(fnId)?.name || `#${fnId}`, fnType: byId.get(fnId)?.type || '',
        start: Number(attrOf(tag, 'StartTime') || 0), fadeIn: fadeIn === null ? null : Number(fadeIn), fadeOut: fadeOut === null ? null : Number(fadeOut) });
    }
  }
  return items;
}

const secs = (ms) => (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' s';

/**
 * Ein-/Ausblendzeiten der Show-Einträge „einrechnen“: je Funktion + Zeiten eine Kopie mit diesen Zeiten (Speed FadeIn/FadeOut) anlegen,
 * der Show-Eintrag zeigt auf die Kopie, die Attribute FadeIn/FadeOut fallen weg. Für Szenen genau, für andere Funktionen die Grundzeiten.
 * @returns {{xml: string, copies: number}}
 */
export function bakeShowFades(xml) {
  const fns = functions(xml), byId = new Map(fns.map((f) => [f.id, f]));
  let next = Math.max(-1, ...fns.map((f) => f.id)) + 1;
  const copies = new Map();   // "fn:in:out" → neue ID
  const newFns = [];
  const [ea, eb] = engineRange(xml);
  let engine = xml.slice(ea, eb).replace(/<Function\s[^>]*Type="Show"[^>]*>[\s\S]*?<\/Function>/g, (showText) => showText.replace(/<ShowFunction\s[^>]*\/?>/g, (tag) => {
    const fi = attrOf(tag, 'FadeIn'), fo = attrOf(tag, 'FadeOut');
    if (fi === null && fo === null) return tag;
    const fnId = Number(attrOf(tag, 'ID')), src = byId.get(fnId);
    const clean = tag.replace(/\sFadeIn="[^"]*"/, '').replace(/\sFadeOut="[^"]*"/, '');
    if (!src) return clean;
    const key = `${fnId}:${fi}:${fo}`;
    if (!copies.has(key)) {
      const id = next++;
      copies.set(key, id);
      const label = [fi !== null ? t('ein {s}', { s: secs(Number(fi)) }) : '', fo !== null ? t('aus {s}', { s: secs(Number(fo)) }) : ''].filter(Boolean).join(', ');
      let text = src.text.replace(/^<Function\s[^>]*>/, (open) => open.replace(/\sID="\d+"/, ` ID="${id}"`)
        .replace(/\sName="[^"]*"/, ` Name="${xmlAttr(t('{name} (Show: {fades})', { name: src.name, fades: label }))}"`));
      if (/<Speed\s/.test(text)) {
        text = text.replace(/<Speed\s[^>]*\/>/, (sp) => {
          let s = sp;
          if (fi !== null) s = /\sFadeIn="/.test(s) ? s.replace(/\sFadeIn="[^"]*"/, ` FadeIn="${Number(fi)}"`) : s.replace('<Speed', `<Speed FadeIn="${Number(fi)}"`);
          if (fo !== null) s = /\sFadeOut="/.test(s) ? s.replace(/\sFadeOut="[^"]*"/, ` FadeOut="${Number(fo)}"`) : s.replace('<Speed', `<Speed FadeOut="${Number(fo)}"`);
          return s;
        });
      }
      newFns.push(text);
    }
    return clean.replace(/\sID="\d+"/, ` ID="${copies.get(key)}"`);
  }));
  if (newFns.length) {
    // Kopien hinter die letzte Funktion (innerhalb von <Engine>, vor Monitor/Show-Einstellungen)
    const last = engine.lastIndexOf('</Function>');
    const at = last >= 0 ? last + '</Function>'.length : engine.length;
    engine = engine.slice(0, at) + '\n  ' + newFns.join('\n  ') + engine.slice(at);
  }
  return { xml: xml.slice(0, ea) + engine + xml.slice(eb), copies: newFns.length };
}

/** Universes mit Ausgang „Smart Home“ (gibt es im originalen QLC+ nicht) */
export function smartHomeUniverses(xml) {
  const out = [];
  for (const m of xml.matchAll(/<Universe\s([^>]*?)(\/>|>([\s\S]*?)<\/Universe>)/g)) {
    if (/<Output\s[^>]*Plugin="Smart Home"/.test(m[3] || '')) out.push({ id: Number(attrOf(' ' + m[1], 'ID')) + 1, name: attrOf(' ' + m[1], 'Name') || '' });
  }
  return out;
}

/** Schlüssel im Abschnitt <LightDeck> (Layouts, Lieder …) */
export function lightdeckKeys(xml) {
  const m = xml.match(/<LightDeck Version="\d+">([\s\S]*?)<\/LightDeck>/);
  if (!m) return [];
  try { return Object.keys(JSON.parse(unXml(m[1]))).filter((k) => k !== 'projectMeta'); } catch { return []; }
}

/** Alles, was die Warnliste im Export-Dialog braucht */
export function analyzeExport(xml) {
  const defs = parseDefs(xml);
  return { defs, rename: defs.filter((d) => !d.fallbackOk), showItems: showFadeItems(xml), smartHome: smartHomeUniverses(xml), lightdeck: lightdeckKeys(xml) };
}

/** Anleitung im ZIP (in der Sprache der Oberfläche) */
export function readmeText({ name, defs, installDir, warnings }) {
  const lines = [
    t('{name} – Export für das originale QLC+ (4.12 und 5)', { name }), '',
    t('1. ZIP-Datei vollständig entpacken (alle Dateien im selben Ordner lassen).'),
    t('2. In QLC+ „{file}“ über Datei › Öffnen laden. Eigene Gerätetypen, die als Datei daneben liegen, lädt QLC+ dabei automatisch.', { file: name + '.qxw' }),
  ];
  if (defs.length) {
    lines.push(t('3. Damit die Gerätetypen immer gefunden werden (auch beim Hochladen über die Weboberfläche von QLC+), die Dateien aus dem Ordner „{dir}“ in den Geräte-Ordner von QLC+ kopieren und QLC+ neu starten:', { dir: installDir }),
      '   Linux / Raspberry Pi: ~/.qlcplus/fixtures', '   Windows: %USERPROFILE%\\QLC+\\Fixtures', '   macOS: ~/Library/Application Support/QLC+/Fixtures');
  }
  if (warnings.length) lines.push('', t('Was das originale QLC+ nicht kennt:'), ...warnings.map((w) => '- ' + w));
  lines.push('', t('„{file}“ enthält die Daten, die nur LightDeck Console kennt. Bleibt sie neben der Projektdatei, holt LightDeck sie beim Öffnen zurück – auch wenn das Projekt inzwischen im originalen QLC+ gespeichert wurde.', { file: name + '.lightdeck.json' }));
  return lines.join('\r\n') + '\r\n';
}

/**
 * Dateien für das ZIP.
 * @param {{name: string, xml: string, companion?: object, bake: boolean, warnings?: string[]}} o  xml mit <LightDeckFixtureDefs>
 * @returns {{files: {name: string, data: string}[], copies: number, defs: object[]}}
 */
export function buildQlcExportFiles({ name, xml, companion, bake, warnings = [] }) {
  const defs = parseDefs(xml);
  let project = stripDefs(xml);
  let copies = 0;
  if (bake) ({ xml: project, copies } = bakeShowFades(project));
  const base = safeName(name) || 'lightdeck-projekt';
  const installDir = safeName(t('Gerätetypen zum Installieren'));
  const files = [{ name: base + '.qxw', data: project }];
  for (const d of defs) {
    if (d.fallbackOk) files.push({ name: d.fallback, data: d.xml });
    files.push({ name: `${installDir}/${safeName(d.file.replace(/\.qxf$/i, '')) || 'geraet'}.qxf`, data: d.xml });
  }
  if (companion) files.push({ name: base + '.lightdeck.json', data: JSON.stringify(companion, null, 1) });
  files.push({ name: t('LIESMICH') + '.txt', data: readmeText({ name: base, defs, installDir, warnings }) });
  // gleiche Namen (zwei Typen mit gleichem Rückfall-Namen) nicht doppelt
  const seen = new Set();
  return { files: files.filter((f) => (seen.has(f.name) ? false : seen.add(f.name))), copies, defs };
}
