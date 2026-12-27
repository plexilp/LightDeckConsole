// Import einer bestehenden QLC+-Show (.qxw) in den Simulator: Geräte (mit Kanalbelegung aus der Gerätebibliothek),
// Szenen, Chaser und Bewegungseffekte (EFX). Geräte- und Funktions-IDs bleiben erhalten.
// Läuft im Browser (DOMParser); Gerätedefinitionen holt loadDef(manufacturer, model) – z. B. von der Server-Bibliothek.
import { normalizeFixture, parseLayout, isMoving, newId } from './fixtures.js';
import { parseQxf } from './qxf.js';
import { isSmart, smartLook, isLong } from './smartlamp.js';
import { normalizeFunctions, createScene, createChaser, createEfx, EFX_ALGORITHMS } from './functions.js';
import { createGroup } from './groups.js';
import { t } from '../js/i18n.js';

const kids = (el, tag) => [...el.children].filter((c) => c.tagName === tag);
const kid = (el, tag) => kids(el, tag)[0];
const txt = (el, tag) => kid(el, tag)?.textContent.trim() ?? '';
const num = (v, d = 0) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? d : +v);

/**
 * @param {string} xmlText  Inhalt der .qxw-Datei
 * @param {{loadDef: (manufacturer: string, model: string) => Promise<string|null>, venue?: {width, depth, height}}} opts  venue: Raum zum Verteilen der Lampen
 * @returns {Promise<{fixtures, functions, report: {fixtures, generic: string[], missing: string[], skipped: object, steps: number, creator: string}}>}
 */
export async function importQxw(xmlText, { loadDef, venue = null, smart = null }) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector?.('parsererror')) throw new Error(t('Die Datei ist kein gültiges XML.'));
  const root = doc.documentElement;
  if (root.tagName !== 'Workspace') throw new Error(t('Keine QLC+-Show (Workspace fehlt).'));
  const engine = kid(root, 'Engine');
  if (!engine) throw new Error(t('Die Show enthält keinen Engine-Abschnitt.'));
  const creator = kid(root, 'Creator') ? `${txt(kid(root, 'Creator'), 'Name')} ${txt(kid(root, 'Creator'), 'Version')}`.trim() : '';
  const report = { fixtures: 0, generic: [], missing: [], skipped: {}, steps: 0, creator };

  // ---------------------------------------------------------------- Geräte
  const defCache = new Map();
  const getDef = async (m, mo) => {
    const key = m + '\u0000' + mo;
    if (!defCache.has(key)) {
      let parsed = null;
      try { const xml = await loadDef(m, mo); if (xml) parsed = parseQxf(xml); } catch (_) { parsed = null; }
      defCache.set(key, parsed);
    }
    return defCache.get(key);
  };
  const fixtures = [];
  const byQlcId = new Map();
  const fxEls = kids(engine, 'Fixture');
  for (const el of fxEls) {
    const manufacturer = txt(el, 'Manufacturer'), model = txt(el, 'Model'), mode = txt(el, 'Mode');
    const qlcId = num(txt(el, 'ID'), -1), count = Math.max(1, num(txt(el, 'Channels'), 1));
    const base = { id: newId(), qlcId, name: txt(el, 'Name') || model, universe: num(txt(el, 'Universe')) + 1, address: num(txt(el, 'Address')) + 1 };
    let f;
    if (model === 'Generic' && (manufacturer === 'Generic' || !manufacturer)) {
      // QLC+-Dimmer-Pack: jeder Kanal ein eigener Dimmer
      f = { ...base, type: 'custom', channels: parseLayout(count > 1 ? Array.from({ length: count }, (_, i) => `dimmer@${i + 1}`).join(',') : 'dimmer'), lampColor: '#ffc27a' };
      report.generic.push(base.name);
    } else {
      const def = await getDef(manufacturer, model);
      if (def) {
        let mi = def.modes.findIndex((m) => m.name === mode);
        if (mi < 0) mi = def.modes.findIndex((m) => m.channels.length === count);
        if (mi < 0) mi = 0;
        f = { ...base, ...def.build(mi), ...base };
        f.qxf = { ...f.qxf, manufacturer, model, mode: def.modes[mi].name };   // LightDeck Console: Typ/Smart Home aus qxf.js behalten
      } else {
        f = { ...base, type: 'custom', channels: parseLayout(Array.from({ length: count }, () => 'other').join(',')), qxf: { manufacturer, model, mode } };
        report.missing.push(`${base.name} (${manufacturer} ${model})`);
      }
    }
    // LightDeck Console: Smart-Home-Lampe mit Zuordnung zur Hue-Bridge (Bauform aus der Typ-Erkennung) – sim/smartlamp.js
    if (smart?.has(qlcId)) { f.smartMapped = true; if (smart.get(qlcId)) f.smartShape = smart.get(qlcId); }
    f = normalizeFixture(f);
    fixtures.push(f); byQlcId.set(qlcId, f);
  }
  report.fixtures = fixtures.length;
  placeFixtures(fixtures, venue);

  // ---------------------------------------------------------------- Funktionen
  const fnEls = kids(engine, 'Function');
  const typeOf = new Map(fnEls.map((e) => [num(e.getAttribute('ID'), -1), e.getAttribute('Type')]));
  const sceneByQlc = new Map();
  const functions = [];
  const speed = (el) => { const s = kid(el, 'Speed'); return { fadeIn: num(s?.getAttribute('FadeIn')), fadeOut: num(s?.getAttribute('FadeOut')), duration: num(s?.getAttribute('Duration')) }; };
  const skip = (type) => { report.skipped[type] = (report.skipped[type] || 0) + 1; };
  // was der Simulator nicht selbst bearbeitet, bleibt als Original-XML erhalten und geht beim Senden unverändert mit
  const extras = { functions: [], engine: [] };
  const xmlOf = (el) => new XMLSerializer().serializeToString(el).replace(/ xmlns="[^"]*"/g, '');

  for (const el of fnEls) {
    const type = el.getAttribute('Type'), fid = num(el.getAttribute('ID'), -1), name = el.getAttribute('Name') || type;
    if (type === 'Scene') {
      const s = createScene(name);
      s.qlcFid = fid;
      const sp = speed(el); s.fadeIn = sp.fadeIn; s.fadeOut = sp.fadeOut;
      for (const fv of kids(el, 'FixtureVal')) {
        const f = byQlcId.get(num(fv.getAttribute('ID'), -1));
        if (!f) continue;
        const vals = f.channels.map(() => null);           // nicht genannte Kanäle gehören nicht zur Szene
        const parts = fv.textContent.split(',').map((x) => x.trim()).filter((x) => x !== '');
        for (let i = 0; i + 1 < parts.length; i += 2) { const ch = num(parts[i], -1); if (ch >= 0 && ch < vals.length) vals[ch] = Math.max(0, Math.min(255, num(parts[i + 1]))); }
        s.values[f.id] = vals;
      }
      functions.push(s); sceneByQlc.set(fid, s);
    } else if (type === 'EFX') {
      const e = createEfx(name);
      e.qlcFid = fid;
      const sp = speed(el);
      const axis = (n) => kids(el, 'Axis').find((a) => a.getAttribute('Name') === n);
      Object.assign(e, {
        algorithm: EFX_ALGORITHMS[txt(el, 'Algorithm')] ? txt(el, 'Algorithm') : 'Circle',
        width: num(txt(el, 'Width'), 64), height: num(txt(el, 'Height'), 64), rotation: num(txt(el, 'Rotation')),
        xOffset: num(txt(axis('X') || el, 'Offset'), 127), yOffset: num(txt(axis('Y') || el, 'Offset'), 127),
        xFreq: num(axis('X') && txt(axis('X'), 'Frequency'), 2), yFreq: num(axis('Y') && txt(axis('Y'), 'Frequency'), 3),
        xPhase: num(axis('X') && txt(axis('X'), 'Phase'), 90), yPhase: num(axis('Y') && txt(axis('Y'), 'Phase'), 0),
        duration: sp.duration || 20000, fadeIn: sp.fadeIn, fadeOut: sp.fadeOut,
        direction: txt(el, 'Direction') || 'Forward', runOrder: txt(el, 'RunOrder') || 'Loop', propagation: txt(el, 'PropagationMode') || 'Parallel',
        fixtures: kids(el, 'Fixture').map((x) => ({ f: byQlcId.get(num(txt(x, 'ID'), -1)), x })).filter(({ f }) => f && isMoving(f))
          .map(({ f, x }) => ({ id: f.id, direction: txt(x, 'Direction') || 'Forward', startOffset: num(txt(x, 'StartOffset')) })),
      });
      functions.push(e);
    } else if (type === 'Chaser') {
      functions.push({ el, fid, name, pending: true }); // Schritte nach allen Szenen auflösen
    } else { skip(type || 'unbekannt'); extras.functions.push({ fid, type: type || 'unbekannt', name, xml: xmlOf(el) }); }
  }
  // Chaser: Schritte verweisen auf Szenen
  for (let i = 0; i < functions.length; i++) {
    const p = functions[i];
    if (!p.pending) continue;
    const el = p.el;
    const c = createChaser(p.name);
    c.qlcFid = p.fid;
    c.direction = txt(el, 'Direction') || 'Forward';
    c.runOrder = txt(el, 'RunOrder') || 'Loop';
    const sp = speed(el);
    const modes = kid(el, 'SpeedModes');
    const mode = (k) => modes?.getAttribute(k) || 'Default';
    for (const st of kids(el, 'Step').sort((a, b) => num(a.getAttribute('Number')) - num(b.getAttribute('Number')))) {
      const target = num(st.textContent.trim(), -1);
      const scene = sceneByQlc.get(target);
      if (!scene) { report.steps++; continue; } // Schritt ist kein Szene (z. B. Chaser im Chaser)
      let fadeIn = mode('FadeIn') === 'Common' ? sp.fadeIn : mode('FadeIn') === 'PerStep' ? num(st.getAttribute('FadeIn')) : scene.fadeIn;
      const fadeOut = mode('FadeOut') === 'Common' ? sp.fadeOut : num(st.getAttribute('FadeOut'));
      let hold;
      if (mode('Duration') === 'Common') hold = Math.max(0, sp.duration - fadeIn);
      else if (st.hasAttribute('Hold')) hold = num(st.getAttribute('Hold'));
      else hold = Math.max(0, num(st.getAttribute('Duration')) - fadeIn);
      if (!Number.isFinite(fadeIn)) fadeIn = 0;
      c.steps.push({ scene: scene.id, fadeIn, hold: hold || 0, fadeOut: fadeOut || 0 });
    }
    functions[i] = c;
  }
  // Gerätegruppen
  const groups = kids(engine, 'FixtureGroup').map((el) => {
    const g = createGroup(txt(el, 'Name') || 'Gruppe');
    g.qlcGid = num(el.getAttribute('ID'), undefined);
    g.fixtures = [...new Set(kids(el, 'Head').map((h) => byQlcId.get(num(h.getAttribute('Fixture'), -1))?.id).filter(Boolean))];
    return g;
  }).filter((g) => g.fixtures.length);
  report.groups = groups.length;
  // weitere Teile des Projekts (Kanalgruppen, Paletten, Monitor …) – Ausgänge (InputOutputMap) nicht: die bleiben in QLC+
  for (const el of [...engine.childNodes].filter((n) => n.nodeType === 1)) if (!['InputOutputMap', 'Fixture', 'FixtureGroup', 'Function'].includes(el.tagName)) extras.engine.push({ tag: el.tagName, xml: xmlOf(el) });
  report.kept = { functions: extras.functions.length, engine: extras.engine.length };
  return { fixtures, functions: normalizeFunctions(functions), groups, report, extras }; // qlcFid bleibt erhalten
}

/**
 * Geräte ohne Positionen (in .qxw nicht enthalten) auf zwei Reihen verteilen, passend zur Raumgröße:
 * Moving Heads weiter vorn (Richtung Stirnwand), übrige Lampen dahinter, jeweils über die Breite verteilt.
 */
export function placeFixtures(fixtures, venue = null) {
  const W = venue?.width || 14, D = venue?.depth || 8, H = venue?.height || 7.5;
  // LightDeck Console: Smart-Home-Lampen in Wohnraum-Höhe – Birnen hängend (≈ 2,2 m), Leisten an der Stirnwand (strahlen zur Wand)
  const smart = fixtures.filter((f) => isSmart(f));
  smart.forEach((f, i) => {
    const look = smartLook(f), n = smart.length, span = Math.min(W * 0.8, Math.max(2, n * 1.6));
    f.x = Math.round((n > 1 ? -span / 2 + (span * i) / (n - 1) : 0) * 100) / 100;
    if (isLong(look.shape)) { f.y = Math.min(1.2, H - 0.2); f.z = 0.25; f.mount = 'floor'; f.target = { x: f.x, y: f.y, z: 0 }; }
    else { f.y = Math.min(2.2, H - 0.3); f.z = Math.round(Math.min(4, D * 0.5) * 100) / 100; f.mount = 'truss'; f.aimTilt = 0; }
  });
  const rest = fixtures.filter((f) => !isSmart(f));
  const rows = [rest.filter(isMoving), rest.filter((f) => !isMoving(f))];
  const z = [Math.min(2, D * 0.15), Math.min(5, D * 0.3)];
  rows.forEach((list, r) => {
    const n = list.length, span = Math.min(W * 0.85, Math.max(2, n * 1.4));
    list.forEach((f, i) => {
      f.x = Math.round((n > 1 ? -span / 2 + (span * i) / (n - 1) : 0) * 100) / 100;
      f.y = Math.min(5.5, H - 1); f.z = Math.round(z[r] * 100) / 100; f.mount = 'truss';
      f.aimTilt = r === 0 ? 0 : -20;
    });
  });
}
