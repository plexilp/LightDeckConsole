// LightDeck Console – Einrichten › Gerätetypen: alle Gerätetypen der Bibliothek ansehen, eigene ändern.
// Neue Datei für LightDeck Console (Apache-2.0). API: library.search, library.definition.get/store/update/undo/delete, fixture.list.
// Umbenennen (Hersteller/Modell, library.definition.rename): Lampen der Show und auf Wunsch andere gespeicherte Projekte ziehen mit.
// Export: ein Gerätetyp als .qxf (wie QLC+), alle eigenen als ZIP – lassen sich in QLC+ und LightDeck (＋ Neues Gerät › Datei) wieder einlesen.
// Standard-Geräte (Systembibliothek) nur ansehen und „als eigenes Gerät kopieren“. Eigene Geräte: Modi anlegen, duplizieren,
// umbenennen, löschen; Kanäle per Ziehen (⠿) umsortieren, hinzufügen, entfernen, umbenennen; Bereiche (Fähigkeiten, <Capability>) der
// Kanäle und technische Daten (<Physical>: Maße, Abstrahlwinkel, Pan/Tilt, Leistung) ändern. Gearbeitet wird direkt auf dem
// XML der Definition – was hier nicht bearbeitet wird (Farbräder-Bilder, Aliase, weitere Angaben), bleibt unverändert erhalten.
// Benutzen Lampen der Show den Gerätetyp, ziehen sie beim Speichern mit (Server: wie „Gerät ersetzen“, Szenen umgerechnet).
import { defFilename } from './fixturedef.js';
import { makeZip, readZip } from './zip.js';
import { t, tn, tServer } from './i18n.js';
import { moreMenu, mi as menuItem, infoTip } from './pagekit.js';
import { uiConfirm, uiPrompt } from './uidialog.js';

/** Kanal-Funktionen für neue Kanäle: QLC+-Preset bzw. Gruppe */
const NEW_ROLES = [
  ['IntensityMasterDimmer', 'Dimmer'], ['IntensityRed', t('Rot')], ['IntensityGreen', t('Grün')], ['IntensityBlue', t('Blau')],
  ['IntensityWhite', t('Weiß')], ['IntensityAmber', t('Amber')], ['IntensityUV', 'UV'], ['IntensityLime', t('Lime')],
  ['IntensityCyan', t('Cyan')], ['IntensityMagenta', t('Magenta')], ['IntensityYellow', t('Gelb')],
  ['PositionPan', 'Pan'], ['PositionPanFine', t('Pan fein')], ['PositionTilt', 'Tilt'], ['PositionTiltFine', t('Tilt fein')],
  ['SpeedPanTiltSlowFast', t('Pan/Tilt-Tempo')], ['ShutterStrobeSlowFast', 'Strobe/Shutter'],
  ['BeamZoomSmallBig', 'Zoom'], ['BeamFocusNearFar', t('Fokus')],
  ['group:Colour', t('Farbrad')], ['group:Gobo', 'Gobo'], ['group:Prism', t('Prisma')], ['group:Effect', t('Effekt')],
  ['group:Maintenance', t('Wartung/Reset')], ['group:Nothing', t('Sonstiges')],
];
const PRESET_LABEL = Object.fromEntries(NEW_ROLES.filter(([k]) => !k.startsWith('group:')).map(([k, v]) => [k, v]));
const GROUP_LABEL = { Intensity: t('Helligkeit'), Colour: t('Farbe'), Gobo: 'Gobo', Prism: t('Prisma'), Beam: t('Strahl'), Shutter: 'Shutter', Speed: t('Tempo'),
  Effect: t('Effekt'), Maintenance: t('Wartung'), Pan: 'Pan', Tilt: 'Tilt', Nothing: t('Sonstiges') };
const COLOUR_LABEL = { Red: t('Rot'), Green: t('Grün'), Blue: t('Blau'), White: t('Weiß'), Amber: t('Amber'), UV: 'UV', Cyan: t('Cyan'), Magenta: t('Magenta'),
  Yellow: t('Gelb'), Lime: t('Lime'), Indigo: t('Indigo') };
const kids = (el, tag) => [...el.children].filter((c) => c.localName === tag);
/** Art eines Bereichs (QLC+-Preset der Capability) – nur die gängigen; andere vorhandene bleiben erhalten und werden mit angezeigt */
const CAP_KINDS = [['', t('– normal –')], ['ShutterOpen', t('Shutter offen')], ['ShutterClose', t('Shutter zu (dunkel)')],
  ['StrobeSlowToFast', t('Strobe langsam → schnell')], ['StrobeFastToSlow', t('Strobe schnell → langsam')], ['StrobeRandom', t('Strobe zufällig')],
  ['PulseSlowToFast', t('Puls langsam → schnell')], ['ColorMacro', t('Farbe (Makro)')], ['SlowToFast', t('langsam → schnell')], ['FastToSlow', t('schnell → langsam')],
  ['RotationStop', t('Drehung stopp')], ['RotationClockwiseSlowToFast', t('Drehung rechts, langsam → schnell')],
  ['RotationCounterClockwiseSlowToFast', t('Drehung links, langsam → schnell')], ['PrismEffectOn', t('Prisma an')], ['PrismEffectOff', t('Prisma aus')],
  ['LampOn', t('Lampe an')], ['LampOff', t('Lampe aus')], ['ResetAll', t('Reset')]];
const CAP_LABEL = Object.fromEntries(CAP_KINDS);
/** technische Daten: Element in <Physical>, Attribut, Beschriftung, Schrittweite, Höchstwert */
const PHYS = [['Dimensions', 'Width', t('Breite (mm)'), 1, 10000], ['Dimensions', 'Height', t('Höhe (mm)'), 1, 10000], ['Dimensions', 'Depth', t('Tiefe (mm)'), 1, 10000],
  ['Dimensions', 'Weight', t('Gewicht (kg)'), 0.1, 1000], ['Lens', 'DegreesMin', t('Abstrahlwinkel min (°)'), 0.1, 360], ['Lens', 'DegreesMax', t('Abstrahlwinkel max (°)'), 0.1, 360],
  ['Focus', 'PanMax', t('Pan max (°)'), 1, 1080], ['Focus', 'TiltMax', t('Tilt max (°)'), 1, 1080], ['Technical', 'PowerConsumption', t('Leistung (W)'), 1, 100000],
  ['Bulb', 'ColourTemperature', t('Farbtemperatur (K)'), 1, 20000]];
/** Reihenfolge und Vorgaben der Elemente in <Physical> wie QLC+ sie schreibt */
const PHYS_DEFAULTS = { Bulb: { Type: 'Other', Lumens: '0', ColourTemperature: '0' }, Dimensions: { Weight: '0', Width: '0', Height: '0', Depth: '0' },
  Lens: { Name: 'Other', DegreesMin: '0', DegreesMax: '0' }, Focus: { Type: 'Fixed', PanMax: '0', TiltMax: '0' }, Technical: { PowerConsumption: '0', DmxConnector: '5-pin' } };
/** Text eines Elements ohne Kind-Elemente (z. B. <Alias> in einer Capability) */
const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
const quoted = (list) => list.map((x) => t('„{name}“', { name: x })).join(', ');
/** Zusatz „(eigen)“ an kopierten Gerätetypen – deutsch und in der gewählten Sprache erkennen */
const OWN_SUFFIX = new RegExp(`\\s*\\((?:eigen|${t('eigen').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})( \\d+)?\\)$`);

/** Funktion eines Kanals lesbar (Preset oder Gruppe/Farbe) */
function channelRole(el) {
  if (!el) return '?';
  const p = el.getAttribute('Preset');
  if (p) return PRESET_LABEL[p] || p.replace(/([a-z])([A-Z])/g, '$1 $2');
  const g = kids(el, 'Group')[0]?.textContent?.trim();
  const c = kids(el, 'Colour')[0]?.textContent?.trim();
  if (g === 'Intensity' && c) return COLOUR_LABEL[c] || c;
  return GROUP_LABEL[g] || g || t('Sonstiges');
}

/** Definition (XML) → bearbeitbares Modell; das Dokument bleibt erhalten und wird beim Speichern fortgeschrieben */
export function parseDef(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(t('Gerätedefinition nicht lesbar'));
  const root = doc.documentElement;
  const text = (tag) => kids(root, tag)[0]?.textContent?.trim() || '';
  const channels = new Map(kids(root, 'Channel').map((el) => [el.getAttribute('Name'), el]));
  const modes = kids(root, 'Mode').map((el) => {
    const chs = kids(el, 'Channel').sort((a, b) => Number(a.getAttribute('Number')) - Number(b.getAttribute('Number'))).map((c) => c.textContent.trim());
    const head = new Map();
    kids(el, 'Head').forEach((h, hi) => kids(h, 'Channel').forEach((c) => head.set(Number(c.textContent), hi + 1)));
    return { name: el.getAttribute('Name'), orig: el.getAttribute('Name'), el, rows: chs.map((name, i) => ({ name, head: head.get(i) || 0 })) };
  });
  return { doc, root, manufacturer: text('Manufacturer'), model: text('Model'), type: text('Type'), channels, modes };
}

/** Bereiche eines Kanals (bearbeitbare Liste, beim ersten Zugriff aus dem XML gelesen) */
export function capsOf(m, chEl) {
  m.caps ??= new Map();
  if (!m.caps.has(chEl)) {
    m.caps.set(chEl, kids(chEl, 'Capability').map((el) => {
      const preset = el.getAttribute('Preset') || '';
      return { el, min: Number(el.getAttribute('Min')), max: Number(el.getAttribute('Max')), name: ownText(el), preset, orig: preset, res1: el.getAttribute('Res1') || '' };
    }));
  }
  return m.caps.get(chEl);
}

/** Fehler in den Bereichen eines Kanals (Text) oder '' – Nummern wie in der Anzeige (1 = erste Zeile) */
export function capsError(list) {
  const ok = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
  for (const [i, c] of list.entries()) {
    if (!ok(c.min) || !ok(c.max)) return t('Bereich {n}: „von“ und „bis“ müssen ganze Zahlen von 0 bis 255 sein.', { n: i + 1 });
    if (c.min > c.max) return t('Bereich {n}: „von“ ist größer als „bis“.', { n: i + 1 });
    if (!c.name) return t('Bereich {n}: Name fehlt.', { n: i + 1 });
  }
  const order = list.map((c, i) => [c, i]).sort((a, b) => a[0].min - b[0].min);
  for (let k = 1; k < order.length; k++) {
    if (order[k][0].min <= order[k - 1][0].max) return t('Bereich {a} und Bereich {b} überschneiden sich.', { a: order[k - 1][1] + 1, b: order[k][1] + 1 });
  }
  return '';
}

/** <Physical>: global (unter FixtureDefinition) und die eigenen der Modi */
const physEls = (m) => ({ global: kids(m.root, 'Physical')[0] || null, modes: kids(m.root, 'Mode').map((mo) => kids(mo, 'Physical')[0]).filter(Boolean) });
/** aktueller Wert einer technischen Angabe (geändert, sonst global, sonst erster Modus) */
export function physVal(m, tag, attr) {
  const key = `${tag}.${attr}`;
  if (m.phys?.has(key)) return m.phys.get(key);
  const { global, modes } = physEls(m);
  for (const p of [global, ...modes]) { const v = p && kids(p, tag)[0]?.getAttribute(attr); if (v != null) return v; }
  return '';
}
export function physError(m) {
  for (const [tag, attr, label, step, max] of PHYS) {
    const raw = physVal(m, tag, attr);
    if (raw === '') continue;
    const v = Number(raw);
    if (!Number.isFinite(v) || v < 0 || v > max || (step === 1 && !Number.isInteger(v))) return t('{name}: bitte eine Zahl von 0 bis {max} eingeben.', { name: label, max });
  }
  const dMin = Number(physVal(m, 'Lens', 'DegreesMin')) || 0, dMax = Number(physVal(m, 'Lens', 'DegreesMax')) || 0;
  if (dMax > 0 && dMin > dMax) return t('Abstrahlwinkel: „min“ ist größer als „max“.');
  return '';
}

/** Kanal mit fester Funktion (Preset) in Gruppe + eigene Bereiche umwandeln (QLC+ legt für Preset-Kanäle selbst einen Bereich 0–255 an) */
function convertPreset(m, el) {
  const p = el.getAttribute('Preset'); if (!p) return;
  const label = channelRole(el);
  const fine = /Fine$/.test(p), b = p.replace(/Fine$/, '');
  let group = 'Nothing', colour = '';
  if (/^Intensity/.test(b)) { group = 'Intensity'; if (COLOUR_LABEL[b.slice(9)]) colour = b.slice(9); }
  else if (/^PositionPan/.test(b)) group = 'Pan';
  else if (/^PositionTilt/.test(b)) group = 'Tilt';
  else for (const [re, g] of [[/^Speed/, 'Speed'], [/^Colou?r/, 'Colour'], [/^Gobo/, 'Gobo'], [/^Shutter/, 'Shutter'], [/^Beam/, 'Beam'], [/^Prism/, 'Prism']]) if (re.test(b)) { group = g; break; }
  const { doc, root } = m, ns = root.namespaceURI;
  el.removeAttribute('Preset');
  if (colour) { const c = doc.createElementNS(ns, 'Colour'); c.textContent = colour; el.prepend(c); }
  const g = doc.createElementNS(ns, 'Group'); g.setAttribute('Byte', fine ? '1' : '0'); g.textContent = group; el.prepend(g);
  if (!kids(el, 'Capability').length) {
    const c = doc.createElementNS(ns, 'Capability'); c.setAttribute('Min', '0'); c.setAttribute('Max', '255'); c.textContent = label; el.append(c);
  }
  m.caps?.delete(el);
  (m.capsDirty ??= new Set()).add(el);
}

/** Modell → XML (Kanäle und Köpfe der Modi neu geschrieben, alles andere wie gelesen) */
export function serializeDef(m) {
  const { doc, root } = m;
  const ns = root.namespaceURI;
  const mk = (tag, text, attrs = {}) => { const e = doc.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  // Modi: entfernte löschen, vorhandene neu befüllen, neue anlegen (hinter dem letzten Modus bzw. den Kanälen)
  for (const el of kids(root, 'Mode')) if (!m.modes.some((x) => x.el === el)) el.remove();
  let anchor = kids(root, 'Mode').pop() || kids(root, 'Channel').pop();
  for (const mo of m.modes) {
    if (!mo.el) { mo.el = mk('Mode', null); anchor ? anchor.after(mo.el) : root.append(mo.el); }
    anchor = mo.el;
    mo.el.setAttribute('Name', mo.name);
    for (const c of [...kids(mo.el, 'Channel'), ...kids(mo.el, 'Head')]) c.remove();
    const first = mo.el.firstElementChild;
    const add = (e) => (first ? mo.el.insertBefore(e, first) : mo.el.append(e));
    mo.rows.forEach((r, i) => add(mk('Channel', r.name, { Number: String(i) })));
    const heads = new Map();
    mo.rows.forEach((r, i) => { if (r.head > 0) heads.set(r.head, [...(heads.get(r.head) || []), i]); });
    for (const h of [...heads.keys()].sort((a, b) => a - b)) { const he = mk('Head', null); for (const i of heads.get(h)) he.append(mk('Channel', String(i))); add(he); }
  }
  // Kanäle, die kein Modus mehr benutzt und die hier neu angelegt wurden, wieder entfernen
  const used = new Set(m.modes.flatMap((mo) => mo.rows.map((r) => r.name)));
  for (const [name, el] of m.channels) if (el.dataset?.ldcNew && !used.has(name)) { el.remove(); m.channels.delete(name); }
  // geänderte Bereiche (nur diese Kanäle; sortiert nach „von“, vorhandene <Capability> mit allen übrigen Angaben behalten)
  for (const chEl of m.capsDirty || []) {
    if (!root.contains(chEl)) continue;
    const list = [...capsOf(m, chEl)].sort((a, b) => a.min - b.min);
    for (const el of kids(chEl, 'Capability')) if (!list.some((c) => c.el === el)) el.remove();
    for (const c of list) {
      c.el ??= mk('Capability', null);
      c.el.setAttribute('Min', String(c.min)); c.el.setAttribute('Max', String(c.max));
      if (c.preset) c.el.setAttribute('Preset', c.preset); else c.el.removeAttribute('Preset');
      if (c.preset !== c.orig) for (const a of ['Res1', 'Res2', 'Res']) c.el.removeAttribute(a);
      if (c.preset === 'ColorMacro') c.el.setAttribute('Res1', c.res1 || '#ffffff');
      for (const n of [...c.el.childNodes]) if (n.nodeType === 3) n.remove();
      c.el.prepend(doc.createTextNode(c.name));
      chEl.append(c.el);
    }
  }
  // geänderte technische Daten: global (fehlt sie, als Kopie der Angaben des ersten Modus anlegen), dazu in Modi mit eigenen Angaben
  if (m.phys?.size) {
    let { global, modes } = physEls(m);
    if (!global) {
      global = modes[0] ? modes[0].cloneNode(true) : mk('Physical', null);
      if (!modes[0]) for (const [tag, attrs] of Object.entries(PHYS_DEFAULTS)) global.append(mk(tag, null, attrs));
      root.append(global);
    }
    const child = (p, tag) => {
      let el = kids(p, tag)[0];
      if (el) return el;
      el = mk(tag, null, PHYS_DEFAULTS[tag]);
      const order = Object.keys(PHYS_DEFAULTS), next = [...p.children].find((c) => order.indexOf(c.localName) > order.indexOf(tag));
      next ? p.insertBefore(el, next) : p.append(el);
      return el;
    };
    for (const [key, v] of m.phys) {
      const [tag, attr] = key.split('.');
      for (const p of [global, ...modes]) child(p, tag).setAttribute(attr, v);
    }
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE FixtureDefinition>\n' + new XMLSerializer().serializeToString(root).replace(/ data-ldc-new="1"/g, '') + '\n';
}

/** neuer Kanal im Dokument (vor dem ersten Modus) */
function addChannel(m, name, role) {
  const { doc, root } = m, ns = root.namespaceURI;
  const el = doc.createElementNS(ns, 'Channel');
  el.setAttribute('Name', name);
  if (role.startsWith('group:')) {
    const g = doc.createElementNS(ns, 'Group'); g.setAttribute('Byte', '0'); g.textContent = role.slice(6); el.append(g);
    const c = doc.createElementNS(ns, 'Capability'); c.setAttribute('Min', '0'); c.setAttribute('Max', '255'); c.textContent = name; el.append(c);
  } else el.setAttribute('Preset', role);
  el.setAttribute('data-ldc-new', '1');
  const firstMode = kids(root, 'Mode')[0];
  firstMode ? root.insertBefore(el, firstMode) : root.append(el);
  m.channels.set(name, el);
}

/**
 * @param {{api, $, esc, banner, canSetup}} ctx
 * @param {{onNew?: () => void}} [opts]  „＋ Neues Gerät“ (Dialog „Eigenes Gerät anlegen“)
 */
export function mountDeviceTypes(ctx, opts = {}) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupTypes');
  box.innerHTML = `<div class="row wrap dtkinds"><span class="seg" role="tablist" aria-label="${t('Art der Gerätetypen')}" data-kinds>
        <button type="button" role="tab" data-kind="" class="on" aria-selected="true">${t('Alle')}</button><button type="button" role="tab" data-kind="dmx" aria-selected="false">${t('DMX')}</button><button type="button" role="tab" data-kind="smart" aria-selected="false">💡 ${t('Smart Home')}</button></span>
      <span class="seg" role="tablist" aria-label="${t('Herkunft der Gerätetypen')}" data-srcs><button type="button" role="tab" data-src="" class="on" aria-selected="true">${t('Alle')}</button><button type="button" role="tab" data-src="builtin" aria-selected="false">${t('Mitgeliefert')}</button><button type="button" role="tab" data-src="device" aria-selected="false">💾 ${t('Auf diesem Gerät')}</button></span></div>
    <p class="muted small dtsmarthint" data-smarthint hidden>${t('Smart-Home-Lampen (Philips Hue) für den Ausgang „Smart Home“: mitgelieferte Hue-Modelle und eigene Typen. „Als Lampen anlegen“ unter Einrichten › Smart Home wählt den passenden Typ selbst. Abstrahlwinkel und Maße (Länge einer Leiste) unter „Technische Daten“ bestimmen das Licht im Raumbild. Eigene Smart-Home-Typen: einen mitgelieferten „Als eigenes Gerät kopieren“.')}</p>
    <div class="row wrap pghead">
      <input type="search" data-q placeholder="${t('Gerätetyp suchen, z. B. „Stairville Par“')}" aria-label="${t('Gerätetyp suchen')}" class="grow">
      <label class="chk inline"><input type="checkbox" data-used> ${t('nur in der Show')}</label>
      <button type="button" data-newdef class="primary">${t('＋ Neues Gerät')}</button>
      ${infoTip(t('Hier pflegst du die Gerätetypen (Modelle mit ihren Modi und Kanälen). Lampen mit DMX-Adresse legst du unter <b>Geräte</b> an.\n      Standard-Geräte kannst du ansehen und als eigenes Gerät kopieren; eigene Geräte kannst du ändern.').replace(/<\/?b>/g, ''), 'Gerätetypen')}
      ${moreMenu([menuItem('data-impdef', '⬆', t('Lampentyp hochladen'), t('Eigenen Lampentyp aus QLC+ (.qxf), Avolites (.d4) oder ein ZIP hochladen – Datei hineinziehen oder auswählen')),
        menuItem('data-expall', '⬇', t('Eigene exportieren'), t('Alle eigenen Gerätetypen als ZIP mit .qxf-Dateien herunterladen (für QLC+ oder ein anderes LightDeck)')),
        menuItem('data-projfile', '💾', t('Gerätetypen aus Projektdatei …'), t('Gerätetypen, die nur in einer Projektdatei (.qxw) stecken, auf diesem Gerät speichern'))], t('Weitere Aktionen für Gerätetypen'))}
      <input type="file" data-impfile accept=".qxf,.d4,.zip,application/zip,application/xml" multiple hidden>
      <input type="file" data-projinput accept=".qxw,application/xml,text/xml" hidden></div>
    <div class="dtproj" data-projdefs hidden></div>
    <div class="dtwrap"><ul class="dtlist" data-list aria-label="${t('Gerätetypen')}"></ul><section class="dtdetail" data-detail aria-live="polite"></section></div>`;
  let items = [], usage = new Map(), cur = null, model = null, dirty = false, lastUndo = new Set(), seq = 0;
  let kind = '';   // '' alle, 'dmx', 'smart' (Smart-Home-Gerätetypen, library.search "smarthome")
  let src = '';    // '' alle, 'builtin' mitgeliefert, 'device' auf diesem Gerät (eigene Bibliothek, ~/.qlcplus/fixtures)
  let projDefs = { list: [], xml: '', name: '' };   // Gerätetypen, die nur in einer Projektdatei stecken (library.definition.project)
  const openCaps = new Set();   // aufgeklappte Kanäle (Name) bei „Kanäle und Bereiche“
  const keyOf = (x) => x.manufacturer + '\n' + x.model;
  const admin = () => api.can?.('admin') ?? true;
  const tech = () => api.can?.('technician') ?? true;

  async function loadUsage() {
    usage = new Map();
    try { for (const f of await api.call('fixture.list')) if (f.manufacturer && f.model) usage.set(f.manufacturer + '\n' + f.model, (usage.get(f.manufacturer + '\n' + f.model) || 0) + 1); }
    catch { /* ohne Verbindung */ }
  }
  async function search() {
    const my = ++seq;
    const q = box.querySelector('[data-q]').value.trim();
    const own = src === 'device', used = box.querySelector('[data-used]').checked;
    try {
      const r = await api.call('library.search', { q, limit: 500, ...(src ? { user: own } : {}), ...(kind ? { smarthome: kind === 'smart' } : {}) });
      if (my !== seq) return;
      items = r.items.filter((x) => (!src || x.user === own) && (!used || usage.has(keyOf(x))));
      // eigene und benutzte zuerst
      items.sort((a, b) => (b.user - a.user) || ((usage.has(keyOf(b)) ? 1 : 0) - (usage.has(keyOf(a)) ? 1 : 0)) || keyOf(a).localeCompare(keyOf(b)));
      items = items.slice(0, 200);
      const ul = box.querySelector('[data-list]');
      ul.innerHTML = items.map((x, i) => `<li><button type="button" data-pick="${i}" class="${cur && keyOf(cur) === keyOf(x) ? 'on' : ''}">
          <span class="dtname"><small>${esc(x.manufacturer)}</small> ${esc(x.model)}</span>
          <span class="dtbadges">${x.smarthome ? `<span class="badge smart" title="${t('Smart Home')}">💡</span>` : ''}${x.user ? `<span class="badge own">${t('eigen')}</span>` : ''}${usage.has(keyOf(x)) ? `<span class="badge used" title="${t('so viele Lampen der Show')}">${usage.get(keyOf(x))}×</span>` : ''}</span></button></li>`).join('')
        || `<li class="muted small">${q ? t('Nichts gefunden.') : t('Keine Gerätetypen.')}</li>`;
      if (r.total > 500) ul.insertAdjacentHTML('beforeend', `<li class="muted small">${t('… weitere – bitte genauer suchen')}</li>`);
    } catch (e) { if (e.code !== 'closed') banner(t('Gerätetypen: {error}', { error: e.message }), 'bad'); }
  }

  /** Gerätetypen, die nur in der Projektdatei stecken (laufendes Projekt oder gewählte .qxw) – „Auf dem Gerät speichern“ */
  async function loadProjDefs(xml = '', name = '') {
    try {
      const r = await api.call('library.definition.project', xml ? { xml } : {});
      projDefs = { list: r.definitions.filter((d) => !d.inLibrary), xml, name };
    } catch (e) { projDefs = { list: [], xml: '', name: '' }; if (xml) banner(tServer(e.message), 'bad'); }
    renderProjDefs();
    if (xml && !projDefs.list.length) { banner(t('In „{name}“ steckt kein Gerätetyp, der hier noch fehlt.', { name })); setTimeout(() => banner(''), 4000); }
  }
  function renderProjDefs() {
    const el = box.querySelector('[data-projdefs]');
    el.hidden = !projDefs.list.length;
    if (!projDefs.list.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<b>${projDefs.name ? t('Nur in der Projektdatei „{name}“', { name: esc(projDefs.name) }) : t('Nur im Projekt')}</b>
      <span class="muted small">${t('Diese Gerätetypen stecken nur in der Projektdatei. Auf dem Gerät gespeichert stehen sie allen Projekten zur Verfügung.')}</span>
      <ul>${projDefs.list.map((d, i) => `<li><span translate="no"><small>${esc(d.manufacturer)}</small> ${esc(d.model)}</span>${admin() ? `<button type="button" data-projsave="${i}">💾 ${t('Auf dem Gerät speichern')}</button>` : ''}</li>`).join('')}</ul>`;
  }

  async function open(x) {
    if (dirty && !(await uiConfirm(t('Ungespeicherte Änderungen am Gerätetyp verwerfen?'), { danger: true, ok: t('Verwerfen') }))) return;
    cur = x; model = null; dirty = false;
    box.querySelectorAll('[data-pick]').forEach((b) => b.classList.toggle('on', items[Number(b.dataset.pick)] === x));
    const det = box.querySelector('[data-detail]');
    det.innerHTML = `<p class="muted">${t('Lädt …')}</p>`;
    try {
      const r = await api.call('library.definition.get', { manufacturer: x.manufacturer, model: x.model });
      if (!r.xml) { det.innerHTML = `<p class="muted">${t('Für diesen Gerätetyp gibt es keine Datei zum Ansehen.')}</p>`; return; }
      model = parseDef(r.xml);
      model.user = !!r.user; model.savedXml = r.xml;
      render();
      det.scrollIntoView?.({ block: 'nearest' });
    } catch (e) { det.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
  }

  function render() {
    const det = box.querySelector('[data-detail]');
    if (!model) { det.innerHTML = `<p class="muted">${t('Einen Gerätetyp aus der Liste wählen.')}</p>`; return; }
    const ed = model.user && admin();
    const n = usage.get(keyOf(cur)) || 0;
    const roleOpts = NEW_ROLES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    det.innerHTML = `<header class="dthead"><div><small class="muted">${esc(model.manufacturer)}</small><h3>${esc(model.model)}</h3>
        <span class="muted small">${esc(model.type || '')}${model.user ? t(' · eigenes Gerät') : t(' · Standard-Gerät (nur ansehen)')}${n ? tn(n, ' · in der Show: 1 Lampe', ' · in der Show: {n} Lampen') : ''}</span></div>
        <div class="row wrap dtacts">
          ${admin() && !model.user ? `<button type="button" data-copy class="primary">⧉ ${t('Als eigenes Gerät kopieren')}</button>` : ''}
          ${infoTip(model.user ? t('Eigenes Gerät: Modi, Kanäle, Bereiche und Maße hier ändern und „✓ Speichern“. Lampen mit diesem Typ ziehen mit.') : t('Standard-Gerät aus der Bibliothek: nur ansehen. Zum Ändern „Als eigenes Gerät kopieren“.'), 'Gerätetypen')}
          ${moreMenu([admin() && model.user ? menuItem('data-copy', '⧉', t('Duplizieren (neues Gerät)')) : '',
            model.user && tech() ? menuItem('data-rename', '✎', t('Umbenennen'), t('Hersteller und Modell ändern – Lampen und gespeicherte Projekte ziehen mit')) : '',
            menuItem('data-export', '⬇', t('Exportieren'), t('Als .qxf-Datei herunterladen (QLC+-Format)')),
            ed && lastUndo.has(keyOf(cur)) ? menuItem('data-undo', '↶', t('Rückgängig'), t('Letzte gespeicherte Änderung zurücknehmen')) : '',
            ed && !n ? menuItem('data-deldef', '🗑', t('Löschen'), '', 'danger') : ''], t('Weitere Aktionen für diesen Gerätetyp'))}
        </div></header>
      ${model.modes.map((mo, mi) => `<div class="dtmode card" data-mode="${mi}">
        <div class="row wrap"><b class="grow">${esc(mo.name)}</b><span class="muted small">${tn(mo.rows.length, '1 Kanal', '{n} Kanäle')}</span>
          ${moreMenu([admin() ? menuItem(`data-mdup="${mi}"`, '⧉', t('Duplizieren'), t('Modus duplizieren')) : '', ed ? menuItem(`data-mren="${mi}"`, '✎', t('Umbenennen')) : '',
            ed && model.modes.length > 1 ? menuItem(`data-mdel="${mi}"`, '🗑', t('Löschen'), t('Modus löschen'), 'danger') : ''], t('Weitere Aktionen für diesen Modus'))}</div>
        <table class="list dtch"><thead><tr>${ed ? '<th class="cg"></th>' : ''}<th class="cn">${t('Nr.')}</th><th>${t('Name')}</th><th>${t('Funktion')}</th><th class="ck">${t('Kopf')}</th>${ed ? '<th class="cx"></th>' : ''}</tr></thead><tbody>
        ${mo.rows.map((r, ri) => `<tr data-row="${ri}">${ed ? `<td class="dthandle" title="${t('Ziehen zum Verschieben')}" aria-label="${t('Verschieben')}">⠿</td>` : ''}<td class="num">${ri + 1}</td>
          <td>${ed ? `<input data-rname="${ri}" value="${esc(r.name)}" maxlength="60" aria-label="${t('Name Kanal {n}', { n: ri + 1 })}">` : esc(r.name)}</td>
          <td>${esc(channelRole(model.channels.get(r.name)))}</td>
          <td>${ed ? `<input data-rhead="${ri}" type="number" min="0" max="64" value="${r.head}" class="tiny" title="${t('Kopf/Segment (0 = ganzes Gerät)')}" aria-label="${t('Kopf Kanal {n}', { n: ri + 1 })}">` : (r.head || '–')}</td>
          ${ed ? `<td><button type="button" data-rdel="${ri}" title="${t('Kanal aus diesem Modus entfernen')}" aria-label="${t('Kanal entfernen')}">✕</button></td>` : ''}</tr>`).join('')}
        </tbody></table>
        ${ed ? `<div class="row wrap dtadd"><select data-addsel="${mi}" aria-label="${t('Kanal hinzufügen')}"><option value="">${t('＋ Kanal hinzufügen …')}</option>
            ${[...model.channels.keys()].filter((c) => !mo.rows.some((r) => r.name === c)).map((c) => `<option value="ex:${esc(c)}">${esc(c)} (${esc(channelRole(model.channels.get(c)))})</option>`).join('')}
            <optgroup label="${t('Neuer Kanal')}">${roleOpts}</optgroup></select></div>` : ''}
      </div>`).join('')}
      ${ed ? `<div class="row wrap"><button type="button" data-mnew>${t('＋ Neuer Modus')}</button></div>` : ''}
      ${capsSection(ed)}
      ${physSection(ed)}
      ${ed ? `<div class="row wrap"><span class="grow"></span>
        <span class="small ${dirty ? 'warn' : 'muted'}" data-dstate>${dirty ? t('nicht gespeichert') : ''}</span>
        <button type="button" data-revert ${dirty ? '' : 'disabled'}>${t('Verwerfen')}</button><button type="button" data-save class="primary" ${dirty ? '' : 'disabled'}>${t('✓ Speichern')}</button></div>
        <p class="small muted" data-savemsg></p>` : ''}`;
  }
  const changed = () => { dirty = true; render(); };
  /** geändert, ohne alles neu aufzubauen (Eingabefelder behalten den Fokus) */
  function markDirty() {
    dirty = true;
    const st = box.querySelector('[data-dstate]');
    if (st) { st.textContent = t('nicht gespeichert'); st.className = 'small warn'; }
    box.querySelector('[data-save]')?.removeAttribute('disabled');
    box.querySelector('[data-revert]')?.removeAttribute('disabled');
  }
  const chEls = () => kids(model.root, 'Channel');

  /** „Kanäle und Bereiche“: je Kanal aufklappbar die Bereiche (Fähigkeiten); Kanäle gelten für alle Modi */
  function capsSection(ed) {
    const list = chEls();
    if (!list.length) return '';
    return `<div class="dtcaps card"><b>${t('Kanäle und Bereiche')}</b>
      <p class="muted small">${t('Ein Kanal gilt für alle Modi, die ihn benutzen – Änderungen an seinen Bereichen wirken in jedem dieser Modi.')}
        ${ed ? t('Bereiche: Wertebereich 0–255, ohne Überschneidung; gespeichert wird sortiert.') : ''}</p>
      ${list.map((el, ci) => capBlock(el, ci, ed)).join('')}</div>`;
  }
  function capBlock(el, ci, ed) {
    const name = el.getAttribute('Name'), preset = el.getAttribute('Preset');
    const caps = capsOf(model, el);
    if (ed && !preset) caps.sort((a, b) => (a.min - b.min) || 0);
    const usedIn = model.modes.filter((mo) => mo.rows.some((r) => r.name === name)).map((mo) => mo.name);
    const err = ed && !preset ? capsError(caps) : '';
    const kindOpts = (c) => [...CAP_KINDS, ...(c.preset && !CAP_LABEL[c.preset] ? [[c.preset, c.preset]] : [])]
      .map(([k, v]) => `<option value="${esc(k)}" ${k === c.preset ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const sw = (c) => (c.preset === 'ColorMacro' && /^#[0-9a-f]{6}$/i.test(c.res1) ? `<span class="dtsw" style="background:${c.res1}"></span>` : '');
    const editable = ed && !preset;
    const rows = caps.map((c, i) => `<tr data-cap="${i}">${editable
      ? `<td><input type="number" min="0" max="255" step="1" class="tiny" data-cmin="${i}" value="${Number.isFinite(c.min) ? c.min : ''}" aria-label="${t('Bereich {n} von', { n: i + 1 })}"></td>
        <td><input type="number" min="0" max="255" step="1" class="tiny" data-cmax="${i}" value="${Number.isFinite(c.max) ? c.max : ''}" aria-label="${t('Bereich {n} bis', { n: i + 1 })}"></td>
        <td><input data-cname="${i}" value="${esc(c.name)}" maxlength="80" aria-label="${t('Bereich {n} Name', { n: i + 1 })}"></td>
        <td class="nowrap"><select data-ckind="${i}" aria-label="${t('Bereich {n} Art', { n: i + 1 })}">${kindOpts(c)}</select>${c.preset === 'ColorMacro'
          ? ` <input type="color" data-pop data-ccol="${i}" value="${/^#[0-9a-f]{6}$/i.test(c.res1) ? c.res1 : '#ffffff'}" aria-label="${t('Bereich {n} Farbe', { n: i + 1 })}">` : ''}</td>
        <td><button type="button" data-cdel="${i}" title="${t('Bereich löschen')}" aria-label="${t('Bereich löschen')}">✕</button></td>`
      : `<td class="num">${c.min}</td><td class="num">${c.max}</td><td>${esc(c.name)}</td><td>${sw(c)}${esc(c.preset ? (CAP_LABEL[c.preset] || c.preset) : '–')}</td>`}</tr>`).join('');
    return `<details class="dtcap" data-ci="${ci}" ${openCaps.has(name) ? 'open' : ''}><summary><b>${esc(name)}</b>
        <span class="muted small">${esc(channelRole(el))} · ${preset && !caps.length ? t('feste Funktion') : tn(caps.length, '1 Bereich', '{n} Bereiche')}
        · ${usedIn.length ? t('in: {modes}', { modes: usedIn.map(esc).join(', ') }) : t('in keinem Modus')}</span> <span class="bad" data-caperr>${err ? '⚠' : ''}</span></summary>
      ${preset ? `<p class="small muted">${t('Feste Funktion „{role}“ (QLC+-Vorgabe): QLC+ legt den Bereich 0–255 selbst an, eigene Bereiche gehen erst nach dem Umwandeln.', { role: esc(channelRole(el)) })}</p>
        ${ed ? `<button type="button" data-capconv="${ci}">${t('Bereiche selbst festlegen')}</button>` : ''}` : ''}
      ${caps.length || editable ? `<table class="list dtch dtcapt"><thead><tr><th class="ck">${t('von')}</th><th class="ck">${t('bis')}</th><th>${t('Name')}</th><th>${t('Art')}</th>${editable ? '<th class="cx"></th>' : ''}</tr></thead>
        <tbody>${rows || `<tr><td colspan="5" class="muted small">${t('Keine Bereiche.')}</td></tr>`}</tbody></table>` : ''}
      ${editable ? `<div class="row wrap dtcapacts"><button type="button" data-capadd="${ci}">${t('＋ Bereich')}</button>
        <label class="small">${t('Bereiche gleichmäßig aufteilen:')} <input type="number" min="1" max="64" step="1" class="tiny" data-capn="${ci}" value="${Math.max(2, caps.length)}" aria-label="${t('Anzahl Bereiche')}"></label>
        <button type="button" data-capsplit="${ci}">${t('Aufteilen')}</button></div>
        <p class="bad small" data-caperrtext>${esc(err)}</p>` : ''}
    </details>`;
  }
  function capChanged(ci) {
    markDirty();
    const d = box.querySelector(`details[data-ci="${ci}"]`);
    const err = capsError(capsOf(model, chEls()[ci]));
    if (d) { d.querySelector('[data-caperrtext]').textContent = err; d.querySelector('[data-caperr]').textContent = err ? '⚠' : ''; }
  }

  /** „Technische Daten“ (<Physical>) */
  function physSection(ed) {
    const { global, modes } = physEls(model);
    if (!ed && !global && !modes.length) return '';
    const own = modes.length;
    const err = ed ? physError(model) : '';
    return `<div class="dtphys card"><b>${t('Technische Daten')}</b>
      <p class="muted small">${t('Gelten für alle Modi. Der 3D-Raum nutzt Abstrahlwinkel (Lichtkegel und Zoom), Pan/Tilt max (Bewegungsbereich, 0 = 540°/270°) und die Maße (Größe der Lampe).')}
        ${own ? tn(own, '1 Modus hat eigene Angaben – geänderte Werte werden dort mit eingetragen.', '{n} Modi haben eigene Angaben – geänderte Werte werden dort mit eingetragen.') : ''}</p>
      <div class="dtphysgrid">${PHYS.map(([tag, attr, label, step, max], i) => {
        const v = physVal(model, tag, attr);
        return `<label>${esc(label)} ${ed ? `<input type="number" min="0" max="${max}" step="${step}" class="tiny" data-phys="${i}" value="${esc(v || '0')}">` : `<b>${esc(v || '–')}</b>`}</label>`;
      }).join('')}</div>
      ${ed ? `<p class="bad small" data-physerr>${esc(err)}</p>` : ''}</div>`;
  }

  function uniqueChannelName(base) {
    let name = base, k = 2;
    while (model.channels.has(name)) name = `${base} ${k++}`;
    return name;
  }
  function uniqueModeName(base) {
    let name = base, k = 2;
    while (model.modes.some((m) => m.name.toLowerCase() === name.toLowerCase())) name = `${base} (${k++})`;
    return name;
  }

  // als eigenes Gerät kopieren / duplizieren: neues Modell in der Benutzerbibliothek
  async function copyAsOwn(modeIdx) {
    const base = model.model.replace(OWN_SUFFIX, '');
    let name = (await uiPrompt(t('Name des neuen Geräts (Modell):'), t('{name} (eigen)', { name: base }))); if (!name?.trim()) return;
    name = name.trim();
    const hits = await api.call('library.search', { q: name, limit: 200 });
    if (hits.items.some((h) => h.manufacturer.toLowerCase() === model.manufacturer.toLowerCase() && h.model.toLowerCase() === name.toLowerCase()))
      return banner(t('„{name}“ gibt es schon – bitte einen anderen Namen wählen.', { name: `${model.manufacturer} ${name}` }), 'bad');
    const copy = parseDef(serializeDef(model));
    const set = (tag, v) => { const el = kids(copy.root, tag)[0]; if (el) el.textContent = v; };
    set('Model', name);
    const cr = kids(copy.root, 'Creator')[0]; const au = cr && kids(cr, 'Author')[0]; if (au) au.textContent = 'LightDeck Console';
    if (modeIdx != null) {   // nur ein Modus dupliziert, aber das Gerät ist ein Standard-Gerät: Kopie mit allen Modi, plus Duplikat
      const src = copy.modes[modeIdx];
      copy.modes.push({ name: uniqueModeNameIn(copy, t('{name} (Kopie)', { name: src.name })), el: null, rows: src.rows.map((r) => ({ ...r })) });
    }
    const xml = serializeDef(copy);
    await api.call('library.definition.store', { filename: defFilename(model.manufacturer, name), xml });
    banner(t('„{name}“ als eigenes Gerät angelegt – jetzt änderbar.', { name })); setTimeout(() => banner(''), 3000);
    dirty = false;
    box.querySelector('[data-q]').value = name;
    await search();
    const it = items.find((x) => x.model === name && x.manufacturer === model.manufacturer);
    if (it) await open(it);
  }
  const uniqueModeNameIn = (m, base) => { let n = base, k = 2; while (m.modes.some((x) => x.name.toLowerCase() === n.toLowerCase())) n = `${base} ${k++}`; return n; };

  async function save() {
    const say = (text, cls = 'muted') => { const msg = box.querySelector('[data-savemsg]'); if (msg) { msg.textContent = text; msg.className = 'small ' + cls; } };
    if (model.modes.some((m) => !m.rows.length)) return say(t('Jeder Modus braucht mindestens einen Kanal.'), 'bad');
    for (const el of model.capsDirty || []) {
      const err = model.root.contains(el) && capsError(capsOf(model, el));
      if (err) { openCaps.add(el.getAttribute('Name')); render(); return say(t('Kanal „{name}“: {error}', { name: el.getAttribute('Name'), error: err }), 'bad'); }
    }
    const perr = model.phys?.size && physError(model);
    if (perr) return say(t('Technische Daten: {error}', { error: perr }), 'bad');
    const xml = serializeDef(model);
    // umbenannte Modi für die Lampen der Show
    const modes = {};
    for (const mo of model.modes) if (mo.orig && mo.orig !== mo.name) modes[mo.orig] = mo.name;
    const p = { manufacturer: model.manufacturer, model: model.model, xml, modes };
    try {
      const dry = await api.call('library.definition.update', { ...p, dryRun: true });
      if (dry.missing.length) {
        return say(t('Diese Lampen benutzen einen Modus, den es nicht mehr gibt: {list}. Modus behalten oder die Lampen vorher unter Geräte umstellen.',
          { list: dry.missing.map((x) => t('{name} („{mode}“)', { name: x.name, mode: x.mode })).join(', ') }), 'bad');
      }
      const ch = dry.fixtures.filter((f) => f.channels !== f.toChannels);
      if (dry.fixtures.length && !(await uiConfirm(tn(dry.fixtures.length, '1 Lampe der Show benutzt diesen Gerätetyp und bekommt die neue Fassung.\n',
        '{n} Lampen der Show benutzen diesen Gerätetyp und bekommen die neue Fassung.\n')
        + t('Szenen und Abläufe werden nach Kanalname umgerechnet, laufende Szenen werden dafür angehalten.')
        + (ch.length ? '\n\n' + t('Achtung, andere Kanalzahl – die Lampen belegen dann andere DMX-Kanäle:') + `\n${ch.map((f) => `${f.name}: ${f.channels} → ${f.toChannels}`).join('\n')}` : '')
        + '\n\n' + t('Speichern?'), { ok: t('Speichern') }))) return;
      const r = await api.call('library.definition.update', p);
      if (r.errors?.length) say(t('Nicht umgestellt: {list}', { list: r.errors.map((e) => `${e.name}: ${tServer(e.error)}`).join('; ') }), 'bad');
      lastUndo.add(keyOf(cur));
      dirty = false;
      banner(r.fixtures.length ? tn(r.fixtures.length, '„{name}“ gespeichert – 1 Lampe umgestellt.', '„{name}“ gespeichert – {n} Lampen umgestellt.', { name: model.model })
        : t('„{name}“ gespeichert.', { name: model.model })); setTimeout(() => banner(''), 3000);
      await open(cur);
    } catch (e) { say(e.code === 'forbidden' ? t('Ändern dürfen nur Admins (und nur eigene Geräte).') : e.message, 'bad'); }
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  /** .qxf-Dateien bzw. ZIP einlesen: neue Gerätetypen in die Benutzerbibliothek; vorhandene (gleicher Hersteller + Modell) bleiben */
  async function importFiles(fileList) {
    const defs = [];
    for (const f of fileList) {
      const buf = await f.arrayBuffer();
      if (/\.zip$/i.test(f.name) || (buf.byteLength > 2 && new Uint8Array(buf, 0, 2).join() === '80,75')) {
        for (const z of await readZip(buf)) {
          if (/\.qxf$/i.test(z.name)) defs.push({ name: z.name, xml: new TextDecoder().decode(z.data) });
          else if (/\.d4$/i.test(z.name)) defs.push({ name: z.name, d4: new TextDecoder().decode(z.data) });
        }
      } else if (/\.d4$/i.test(f.name)) defs.push({ name: f.name, d4: new TextDecoder().decode(buf) });   // Avolites: der Server wandelt um
      else defs.push({ name: f.name, xml: new TextDecoder().decode(buf) });
    }
    // Server: neu anlegen oder fehlende Modi ergänzen (library.definition.merge)
    const added = [], merged = [], skipped = [], bad = [];
    for (const d of defs) {
      try {
        const r = await api.call('library.definition.merge', d.d4 !== undefined ? { d4: d.d4 } : { xml: d.xml });
        const nm = `${r.manufacturer} ${r.model}`;
        if (r.status === 'created') added.push(nm);
        else if (r.status === 'same') skipped.push(nm);
        else if (r.status === 'copy') {
          merged.push(tn(r.added.length, '{type}: Standard-Gerät hat den Modus {modes} nicht – als eigenes Gerät „{model}“ angelegt',
            '{type}: Standard-Gerät hat die Modi {modes} nicht – als eigenes Gerät „{model}“ angelegt', { type: `${r.manufacturer} ${r.original}`, modes: quoted(r.added), model: r.model }));
        } else {
          merged.push(Object.keys(r.renamed || {}).length ? t('{type}: Modus {modes} ergänzt (gleicher Name, andere Kanäle → Zusatz „hochgeladen“)', { type: nm, modes: quoted(r.added) })
            : t('{type}: Modus {modes} ergänzt', { type: nm, modes: quoted(r.added) }));
        }
      } catch (err) { bad.push(err.code === 'invalid' ? d.name : `${d.name} (${err.message})`); }
    }
    await search();
    const msg = [added.length ? tn(added.length, '1 Gerätetyp übernommen', '{n} Gerätetypen übernommen') : '', merged.length ? t('{n}× Modi ergänzt', { n: merged.length }) : '',
      skipped.length ? t('schon vorhanden (alle Modi gleich): {list}', { list: skipped.join(', ') }) : '', bad.length ? t('nicht lesbar: {list}', { list: bad.join(', ') }) : ''].filter(Boolean).join(' · ') || t('Nichts übernommen');
    banner(msg, (added.length || merged.length) && !bad.length ? '' : 'bad', 8000);
    showResult({ added, merged, skipped, bad });
  }
  // ---- Fenster „Lampentyp hochladen“: Datei hineinziehen oder auswählen, danach Ergebnis
  const imp = document.createElement('dialog');
  imp.id = 'dlgImpDef'; imp.className = 'impdef';
  imp.innerHTML = `<h2>${t('⬆ Lampentyp hochladen')}</h2>
    <p class="muted small">${t('Eigene Lampentypen aus QLC+ (<b>.qxf</b>, z. B. mit dem „Fixture Editor“ von QLC+ erstellt) oder ein ZIP mit mehreren .qxf\n      (z. B. aus „⬇ Eigene exportieren“). Sie stehen danach hier unter Gerätetypen und beim Hinzufügen von Lampen zur Auswahl.')}</p>
    <p class="muted small">${t('Auch Avolites-Dateien (<b>.d4</b>) gehen – sie werden umgewandelt; bitte danach Kanäle und Modi kurz prüfen.')}</p>
    <p class="small oflhint">${t('Lampe nicht dabei? In der {link} gibt es fast jede Lampe: dort suchen, „Download“ › „QLC+ (.qxf)“ wählen und die Datei hier hineinziehen.', { link: '<a href="https://open-fixture-library.org" target="_blank" rel="noopener">Open Fixture Library ↗</a>' })}</p>
    <div class="dropzone" data-drop tabindex="0" role="button" aria-label="${t('Datei hierher ziehen oder antippen zum Auswählen')}">
      <b>${t('Datei hierher ziehen')}</b><span class="muted small">${t('oder')}</span><button type="button" class="primary" data-pick-file>${t('📂 Datei auswählen …')}</button>
      <span class="muted small">${t('.qxf, .d4 oder .zip – mehrere auf einmal gehen auch')}</span></div>
    <ul class="impres" data-res hidden></ul>
    <div class="row end"><button type="button" data-close-imp>${t('Schließen')}</button></div>`;
  document.body.append(imp);
  const zone = imp.querySelector('[data-drop]');
  const pick = () => box.querySelector('[data-impfile]').click();
  async function run(files) {
    if (!files.length) return;
    zone.classList.add('busy'); zone.querySelector('b').textContent = t('Wird übernommen …');
    try { await importFiles(files); } catch (err) { banner(t('Import: {error}', { error: err.message }), 'bad'); showResult({ added: [], skipped: [], bad: [err.message] }); }
    finally { zone.classList.remove('busy'); zone.querySelector('b').textContent = t('Datei hierher ziehen'); }
  }
  function showResult({ added, merged = [], skipped, bad }) {
    if (!imp.open) imp.showModal();
    const ul = imp.querySelector('[data-res]');
    ul.innerHTML = added.map((n) => `<li class="ok">${t('✓ {name} – übernommen', { name: esc(n) })}</li>`).join('')
      + merged.map((n) => `<li class="ok">＋ ${esc(n)}</li>`).join('')
      + skipped.map((n) => `<li class="warn">${t('• {name} – gibt es schon mit denselben Modi, nichts zu tun', { name: esc(n) })}</li>`).join('')
      + bad.map((n) => `<li class="bad">${t('✕ {name} – keine lesbare Lampen-Datei', { name: esc(n) })}</li>`).join('')
      || `<li class="muted">${t('Keine .qxf- oder .d4-Datei gefunden.')}</li>`;
    ul.hidden = false;
  }
  imp.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-imp]') || e.target === imp) { imp.close(); return; }
    if (e.target.closest('[data-pick-file]') || e.target.closest('[data-drop]')) pick();
  });
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  for (const ev of ['dragenter', 'dragover']) imp.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); });
  for (const ev of ['dragleave', 'dragend']) imp.addEventListener(ev, (e) => { if (!imp.contains(e.relatedTarget)) zone.classList.remove('over'); });
  imp.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); run([...(e.dataTransfer?.files || [])]); });
  // auch direkt auf die Liste der Gerätetypen ziehen
  box.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  box.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); run([...e.dataTransfer.files]); } });
  box.querySelector('[data-projinput]').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 3.5 * 1024 * 1024) { banner(t('„{name}“ ist zu groß (höchstens 3,5 MB).', { name: f.name }), 'bad'); return; }
    await loadProjDefs(await f.text(), f.name);
  });
  box.querySelector('[data-impfile]').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    run(files);
  });
  // ---- Fenster „Gerätetyp umbenennen“ (library.definition.rename): Hersteller und Modell, Lampen und Projekte ziehen mit
  const ren = document.createElement('dialog');
  ren.id = 'dlgRenDef'; ren.className = 'rendef';
  document.body.append(ren);
  function openRename() {
    if (dirty) return banner(t('Bitte die Änderungen am Gerätetyp zuerst speichern oder verwerfen.'), 'bad');
    const from = { manufacturer: model.manufacturer, model: model.model };
    ren.innerHTML = `<h2>${t('✎ Gerätetyp umbenennen')}</h2>
      <p class="muted small">${t('Bisher: {name}', { name: `<b>${esc(from.manufacturer)} – ${esc(from.model)}</b>` })}</p>
      <div class="two"><label>${t('Hersteller')} <input data-rmanu maxlength="100" value="${esc(from.manufacturer)}"></label>
        <label>${t('Modell')} <input data-rmodel maxlength="100" value="${esc(from.model)}"></label></div>
      <label class="check"><input type="checkbox" data-rprojects checked> ${t('auch in den anderen gespeicherten Projekten umbenennen')}</label>
      <p class="muted small">${t('Lampen der Show behalten Adresse, Modus, Szenen, Gruppen und Platz – nur der Name des Gerätetyps ändert sich. Andere Projekte, die den Typ benutzen, fänden ihn unter dem alten Namen nicht mehr (ihre Lampen würden „Generic“); deshalb werden sie mit umbenannt. Der bisherige Stand jedes geänderten Projekts bleibt als Version erhalten.')}</p>
      <div class="rconflict" data-rconflict hidden></div>
      <p class="small" data-rmsg></p>
      <div class="row end"><button type="button" data-rclose>${t('Abbrechen')}</button><button type="button" class="primary" data-rgo>${t('✓ Umbenennen')}</button></div>`;
    const msg = (text, cls = 'muted') => { const el = ren.querySelector('[data-rmsg]'); el.textContent = text; el.className = 'small ' + cls; };
    async function go(merge) {
      const newManufacturer = ren.querySelector('[data-rmanu]').value.trim(), newModel = ren.querySelector('[data-rmodel]').value.trim();
      if (!newManufacturer || !newModel) return msg(t('Hersteller und Modell dürfen nicht leer sein.'), 'bad');
      const p = { ...from, newManufacturer, newModel, projects: ren.querySelector('[data-rprojects]').checked, ...(merge ? { merge: true } : {}) };
      ren.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      msg(t('Wird umbenannt …'));
      try {
        const r = await api.call('library.definition.rename', p);
        const nFx = r.fixtures.length, nPr = r.projects.length;
        const text = (r.merged ? t('Lampen auf „{name}“ umgestellt, der alte Gerätetyp ist entfernt.', { name: `${r.newManufacturer} ${r.newModel}` })
          : t('Umbenannt in „{name}“.', { name: `${r.newManufacturer} ${r.newModel}` }))
          + ' ' + tn(nFx, '1 Lampe der Show umgestellt.', '{n} Lampen der Show umgestellt.')
          + ' ' + (p.projects ? tn(nPr, '1 weiteres Projekt angepasst.', '{n} weitere Projekte angepasst.') : t('Andere Projekte unverändert.'));
        ren.querySelector('[data-rconflict]').hidden = true;
        msg(text, 'ok');
        ren.querySelector('.row.end').innerHTML = `<button type="button" class="primary" data-rclose>${t('Schließen')}</button>`;
        banner(text); setTimeout(() => banner(''), 4000);
        dirty = false; lastUndo.delete(keyOf(from));
        await loadUsage();
        box.querySelector('[data-q]').value = r.newModel;
        await search();
        const it = items.find((x) => x.manufacturer === r.newManufacturer && x.model === r.newModel) || { manufacturer: r.newManufacturer, model: r.newModel, user: !r.merged };
        await open(it);
      } catch (e) {
        ren.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        if (e.code === 'conflict' && e.data?.existing) {
          const ex = e.data.existing;
          const c = ren.querySelector('[data-rconflict]');
          c.innerHTML = `<p class="warn small">${t('„{name}“ gibt es schon.', { name: esc(`${ex.manufacturer} ${ex.model}`) })} ${e.data.fixtures
            ? tn(e.data.fixtures, '1 Lampe der Show kann auf den vorhandenen Typ umgestellt werden (Modi nach Namen, Szenen werden umgerechnet).', '{n} Lampen der Show können auf den vorhandenen Typ umgestellt werden (Modi nach Namen, Szenen werden umgerechnet).') : ''}</p>
            <div class="row wrap"><button type="button" data-rmerge>${t('Lampen auf den vorhandenen Typ umstellen und den alten entfernen')}</button></div>`;
          c.hidden = false;
          msg(t('Bitte einen anderen Namen wählen oder zusammenführen.'), 'bad');
        } else msg(e.message, 'bad');
      }
    }
    ren.onclick = (e) => {
      if (e.target.closest('[data-rclose]') || e.target === ren) { ren.close(); return; }
      if (e.target.closest('[data-rgo]')) go(false);
      if (e.target.closest('[data-rmerge]')) go(true);
    };
    ren.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('input[data-rmanu], input[data-rmodel]')) { e.preventDefault(); go(false); } };
    ren.showModal();
    ren.querySelector('[data-rmodel]').select();
  }
  /** alle eigenen Gerätetypen als ZIP (je eine .qxf) */
  async function exportAll() {
    const r = await api.call('library.search', { q: '', limit: 500, user: true });
    if (!r.items.length) { banner(t('Es gibt noch keine eigenen Gerätetypen.'), 'bad'); return; }
    const files = [], names = new Set();
    for (const x of r.items) {
      const d = await api.call('library.definition.get', { manufacturer: x.manufacturer, model: x.model }).catch(() => null);
      if (!d?.xml) continue;
      let name = defFilename(x.manufacturer, x.model);
      for (let k = 2; names.has(name); k++) name = name.replace(/(?:-\d+)?\.qxf$/, `-${k}.qxf`);
      names.add(name); files.push({ name, data: d.xml });
    }
    download(makeZip(files), `LightDeck-Geraete-${new Date().toISOString().slice(0, 10)}.zip`);
    banner(tn(files.length, '1 eigener Gerätetyp exportiert.', '{n} eigene Gerätetypen exportiert.')); setTimeout(() => banner(''), 3000);
  }
  box.addEventListener('click', async (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    try {
      if (btn.dataset.pick != null) return open(items[Number(btn.dataset.pick)]);
      if (btn.dataset.kind != null) {
        kind = btn.dataset.kind;
        box.querySelectorAll('[data-kind]').forEach((b) => { b.classList.toggle('on', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
        box.querySelector('[data-smarthint]').hidden = kind !== 'smart';
        return search();
      }
      if (btn.dataset.src != null) {
        src = btn.dataset.src;
        box.querySelectorAll('[data-src]').forEach((b) => { b.classList.toggle('on', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
        return search();
      }
      if (btn.dataset.projsave != null) {
        const d = projDefs.list[Number(btn.dataset.projsave)]; if (!d) return;
        const r = await api.call('library.definition.install', { ...(projDefs.xml ? { xml: projDefs.xml } : {}), keys: [d.key] });
        banner(r.installed.length ? t('„{name}“ ist jetzt auf diesem Gerät gespeichert.', { name: `${d.manufacturer} ${d.model}` }) : t('Nichts gespeichert (gibt es schon?).'), r.installed.length ? '' : 'bad');
        setTimeout(() => banner(''), 3500);
        projDefs.list = projDefs.list.filter((x) => x !== d); renderProjDefs();
        return search();
      }
      if (btn.matches('[data-projfile]')) { box.querySelector('[data-projinput]').click(); return; }
      if (btn.matches('[data-newdef]')) return opts.onNew?.();
      if (btn.matches('[data-expall]')) return exportAll();
      if (btn.matches('[data-impdef]')) { imp.querySelector('[data-res]').hidden = true; imp.showModal(); return; }
      if (!model) return;
      if (btn.matches('[data-export]')) {
        if (dirty && !(await uiConfirm(t('Ungespeicherte Änderungen sind im Export nicht enthalten (es wird der gespeicherte Stand exportiert). Trotzdem exportieren?'), { ok: t('Exportieren') }))) return;
        download(new Blob([model.savedXml], { type: 'application/xml' }), defFilename(model.manufacturer, model.model));
        return;
      }
      if (btn.matches('[data-copy]')) return copyAsOwn(null);
      if (btn.matches('[data-rename]')) return openRename();
      if (btn.matches('[data-save]')) return save();
      if (btn.matches('[data-revert]')) { dirty = false; return open(cur); }
      if (btn.matches('[data-undo]')) {
        if (!(await uiConfirm(t('Die letzte gespeicherte Änderung zurücknehmen? Lampen der Show ziehen wieder mit.'), { danger: true, ok: t('Zurücknehmen') }))) return;
        const modes = {};
        await api.call('library.definition.undo', { manufacturer: model.manufacturer, model: model.model, modes });
        lastUndo.delete(keyOf(cur)); dirty = false; banner(t('Zurückgenommen.')); setTimeout(() => banner(''), 2500);
        return open(cur);
      }
      if (btn.matches('[data-deldef]')) {
        // Warnung, wenn gespeicherte Projekte den Typ benutzen (deren Lampen würden beim Öffnen „Generic“)
        const u = await api.call('library.definition.usage', { manufacturer: model.manufacturer, model: model.model }).catch(() => null);
        const name = `${model.manufacturer} ${model.model}`;
        const msg = u?.projects?.length
          ? tn(u.projects.length, 'Gerätetyp „{name}“ wird im gespeicherten Projekt {list} benutzt. Dort würden die Lampen beim nächsten Öffnen zu „Generic“. Trotzdem vom Gerät löschen?',
            'Gerätetyp „{name}“ wird in {n} gespeicherten Projekten benutzt ({list}). Dort würden die Lampen beim nächsten Öffnen zu „Generic“. Trotzdem vom Gerät löschen?',
            { name, list: u.projects.slice(0, 5).map((x) => `„${x}“`).join(', ') + (u.projects.length > 5 ? ' …' : '') })
          : t('Gerätetyp „{name}“ löschen?', { name });
        if (!(await uiConfirm(msg, { danger: true, ok: t('Löschen') }))) return;
        await api.call('library.definition.delete', { manufacturer: model.manufacturer, model: model.model });
        cur = null; model = null; dirty = false; render(); return search();
      }
      if (btn.dataset.capconv != null) {
        const el = chEls()[Number(btn.dataset.capconv)];
        if (!(await uiConfirm(t('Die feste Funktion von „{name}“ wird in eine Kanalgruppe mit eigenen Bereichen umgewandelt (wie im Fixture Editor von QLC+). Fortfahren?', { name: el.getAttribute('Name') }), { ok: t('Umwandeln') }))) return;
        convertPreset(model, el); openCaps.add(el.getAttribute('Name')); return changed();
      }
      if (btn.dataset.capadd != null) {
        const el = chEls()[Number(btn.dataset.capadd)], caps = capsOf(model, el);
        const sorted = [...caps].sort((a, b) => a.min - b.min);
        let next = 0, range = null;
        for (const c of sorted) { if (c.min > next) { range = [next, c.min - 1]; break; } next = Math.max(next, c.max + 1); }
        if (!range && next <= 255) range = [next, 255];
        if (!range) {   // kein freier Wert: größten Bereich halbieren
          const big = sorted.filter((c) => c.max > c.min).sort((a, b) => (b.max - b.min) - (a.max - a.min))[0];
          if (!big) return banner(t('Kein Platz für einen weiteren Bereich.'), 'bad');
          const mid = Math.floor((big.min + big.max) / 2);
          range = [mid + 1, big.max]; big.max = mid;
        }
        caps.push({ el: null, min: range[0], max: range[1], name: t('Bereich {n}', { n: caps.length + 1 }), preset: '', orig: '', res1: '' });
        (model.capsDirty ??= new Set()).add(el);
        return changed();
      }
      if (btn.dataset.capsplit != null) {
        const ci = Number(btn.dataset.capsplit), el = chEls()[ci], caps = capsOf(model, el);
        const n = Math.max(1, Math.min(64, parseInt(box.querySelector(`[data-capn="${ci}"]`)?.value, 10) || 0));
        if (caps.length > 1 && !(await uiConfirm(tn(n, 'Die Bereiche von „{name}“ werden durch 1 Bereich ersetzt (Namen bleiben der Reihe nach erhalten). Fortfahren?',
          'Die Bereiche von „{name}“ werden durch {n} gleich große ersetzt (Namen bleiben der Reihe nach erhalten). Fortfahren?', { name: el.getAttribute('Name') }), { danger: true, ok: t('Ersetzen') }))) return;
        const next = Array.from({ length: n }, (_, i) => {
          const old = caps[i] || {};
          return { el: old.el || null, min: Math.round(i * 256 / n), max: Math.round((i + 1) * 256 / n) - 1, name: old.name || t('Bereich {n}', { n: i + 1 }),
            preset: old.preset || '', orig: old.orig || '', res1: old.res1 || '' };
        });
        caps.splice(0, caps.length, ...next);
        (model.capsDirty ??= new Set()).add(el);
        return changed();
      }
      if (btn.dataset.cdel != null) {
        const el = chEls()[Number(btn.closest('[data-ci]').dataset.ci)];
        capsOf(model, el).splice(Number(btn.dataset.cdel), 1);
        (model.capsDirty ??= new Set()).add(el);
        return changed();
      }
      if (btn.dataset.mdup != null) {
        const mi = Number(btn.dataset.mdup);
        if (!model.user) return copyAsOwn(mi);
        const src = model.modes[mi];
        model.modes.splice(mi + 1, 0, { name: uniqueModeName(t('{name} (Kopie)', { name: src.name })), el: null, rows: src.rows.map((r) => ({ ...r })) });
        return changed();
      }
      if (btn.dataset.mren != null) {
        const mo = model.modes[Number(btn.dataset.mren)];
        const n = (await uiPrompt(t('Neuer Name des Modus:'), mo.name)); if (!n?.trim() || n.trim() === mo.name) return;
        if (model.modes.some((m) => m !== mo && m.name.toLowerCase() === n.trim().toLowerCase())) return banner(t('Diesen Modus gibt es schon.'), 'bad');
        mo.name = n.trim(); return changed();
      }
      if (btn.dataset.mdel != null) {
        const mo = model.modes[Number(btn.dataset.mdel)];
        if (!(await uiConfirm(t('Modus „{name}“ löschen?', { name: mo.name }), { danger: true, ok: t('Löschen') }))) return;
        model.modes.splice(Number(btn.dataset.mdel), 1); return changed();
      }
      if (btn.matches('[data-mnew]')) {
        const n = (await uiPrompt(t('Name des neuen Modus:'), uniqueModeName(t('{n} Kanal', { n: model.modes[0]?.rows.length || 1 })))); if (!n?.trim()) return;
        if (model.modes.some((m) => m.name.toLowerCase() === n.trim().toLowerCase())) return banner(t('Diesen Modus gibt es schon.'), 'bad');
        model.modes.push({ name: n.trim(), el: null, rows: [] }); return changed();
      }
      if (btn.dataset.rdel != null) {
        const mo = model.modes[Number(btn.closest('[data-mode]').dataset.mode)];
        mo.rows.splice(Number(btn.dataset.rdel), 1); return changed();
      }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-q]')) return;
    if (el.matches('[data-used]')) return search();
    if (!model) return;
    // Bereiche eines Kanals
    const capHost = el.closest('details.dtcap');
    if (capHost && (el.dataset.cmin ?? el.dataset.cmax ?? el.dataset.cname ?? el.dataset.ckind ?? el.dataset.ccol) != null) {
      const ci = Number(capHost.dataset.ci), chEl = chEls()[ci], caps = capsOf(model, chEl);
      (model.capsDirty ??= new Set()).add(chEl);
      const num = (v) => (v.trim() === '' ? NaN : Number(v));
      if (el.dataset.cmin != null) { caps[Number(el.dataset.cmin)].min = num(el.value); return capChanged(ci); }
      if (el.dataset.cmax != null) { caps[Number(el.dataset.cmax)].max = num(el.value); return capChanged(ci); }
      if (el.dataset.cname != null) { caps[Number(el.dataset.cname)].name = el.value.trim(); return capChanged(ci); }
      if (el.dataset.ccol != null) { caps[Number(el.dataset.ccol)].res1 = el.value; return capChanged(ci); }
      const c = caps[Number(el.dataset.ckind)];
      c.preset = el.value;
      if (c.preset === 'ColorMacro' && !/^#[0-9a-f]{6}$/i.test(c.res1)) c.res1 = '#ffffff';
      return changed();
    }
    // technische Daten
    if (el.dataset.phys != null) {
      const [tag, attr] = PHYS[Number(el.dataset.phys)];
      (model.phys ??= new Map()).set(`${tag}.${attr}`, el.value.trim() === '' ? '0' : el.value.trim());
      markDirty();
      const pe = box.querySelector('[data-physerr]'); if (pe) pe.textContent = physError(model);
      return;
    }
    const mo = model.modes[Number(el.closest('[data-mode]')?.dataset.mode)];
    if (el.dataset.addsel != null && el.value) {
      if (el.value.startsWith('ex:')) mo.rows.push({ name: el.value.slice(3), head: 0 });
      else {
        const label = NEW_ROLES.find(([k]) => k === el.value)?.[1] || t('Kanal');
        const name = uniqueChannelName(label);
        addChannel(model, name, el.value);
        mo.rows.push({ name, head: 0 });
      }
      return changed();
    }
    if (el.dataset.rhead != null) { mo.rows[Number(el.dataset.rhead)].head = Math.max(0, Math.min(64, parseInt(el.value, 10) || 0)); return changed(); }
    if (el.dataset.rname != null) {
      // Kanal umbenennen: in der Definition und in allen Modi (QLC+ verknüpft über den Namen)
      const old = mo.rows[Number(el.dataset.rname)].name, name = el.value.trim();
      if (!name || name === old) { el.value = old; return; }
      if (model.channels.has(name)) { banner(t('Einen Kanal „{name}“ gibt es schon.', { name }), 'bad'); el.value = old; return; }
      const chEl = model.channels.get(old);
      chEl.setAttribute('Name', name);
      model.channels.delete(old); model.channels.set(name, chEl);
      for (const m of model.modes) for (const r of m.rows) if (r.name === old) r.name = name;
      if (openCaps.delete(old)) openCaps.add(name);
      return changed();
    }
  });
  // aufgeklappte Kanäle merken (Neuaufbau nach Änderungen)
  box.addEventListener('toggle', (e) => {
    const d = e.target; if (!model || !d.matches?.('details.dtcap')) return;
    const name = chEls()[Number(d.dataset.ci)]?.getAttribute('Name'); if (!name) return;
    if (d.open) openCaps.add(name); else openCaps.delete(name);
  }, true);
  let qTimer = 0;
  box.querySelector('[data-q]').addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(search, 200); });

  // Ziehen am Griff ⠿ (Maus und Touch): Zeile wandert mit, beim Loslassen ist die neue Reihenfolge übernommen
  let drag = null;
  box.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.dthandle'); if (!h || !model) return;
    const tr = h.closest('tr'), mi = Number(h.closest('[data-mode]').dataset.mode);
    drag = { mi, from: Number(tr.dataset.row), to: Number(tr.dataset.row), tbody: tr.parentElement, tr };
    tr.classList.add('dragging');
    e.preventDefault();
  });
  // am Fenster horchen: die gezogene Zeile wandert im DOM (Pointer-Capture ginge verloren), Loslassen kann auch außerhalb sein
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { endDrag(); return; }
    const rows = [...drag.tbody.children];
    let to = rows.length - 1;
    for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { to = i; break; } }
    if (to === drag.to) return;
    const ref = rows[to];
    if (to > rows.indexOf(drag.tr)) ref.after(drag.tr); else ref.before(drag.tr);
    drag.to = [...drag.tbody.children].indexOf(drag.tr);
  });
  function endDrag() {
    if (!drag) return;
    const d = drag; drag = null;
    d.tr.classList.remove('dragging');
    if (d.to === d.from) return;
    const rows = model.modes[d.mi].rows;
    const [r] = rows.splice(d.from, 1); rows.splice(d.to, 0, r);
    changed();
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  return {
    async show() { await loadUsage(); await search(); if (!model) render(); if (!projDefs.xml) loadProjDefs(); },
    /** Gerätetyp direkt öffnen (z. B. aus der Geräteliste) */
    async select(manufacturer, model2) {
      await loadUsage();
      box.querySelector('[data-q]').value = model2;
      await search();
      const it = items.find((x) => x.manufacturer === manufacturer && x.model === model2) || { manufacturer, model: model2, user: false };
      await open(it);
    },
  };
}
