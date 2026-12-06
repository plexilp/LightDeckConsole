// Erzeugt QLC+-Dateien aus der Simulator-Show:
//   - Projektdatei (.qxw) mit allen Geräten (Patch)
//   - Gerätedefinitionen (.qxf) für Geräte, die nicht aus der QLC+-Bibliothek stammen (Vorlagen, eigene Kanalbelegung)
// Format geprüft gegen den Quellcode von QLC+ 4.12.6 (engine/src/fixture.cpp, qlcfixturedef.cpp, qlcchannel.h, ui/src/app.cpp).
// Wird im Browser und im Server (lib/qlcapply.js) verwendet – daher keine DOM-Abhängigkeiten.

import { ROLES, PRESETS, headCount, isMoving } from './fixtures.js';
import { functionsXml, virtualConsoleXml } from './functions.js';
import { groupsXml } from './groups.js';

export const SIM_MANUFACTURER = 'DMX Simulator';

const ROLE_PRESET = {
  red: 'IntensityRed', green: 'IntensityGreen', blue: 'IntensityBlue', white: 'IntensityWhite', amber: 'IntensityAmber',
  uv: 'IntensityUV', lime: 'IntensityLime', cyan: 'IntensityCyan', magenta: 'IntensityMagenta', yellow: 'IntensityYellow',
  pan: 'PositionPan', panFine: 'PositionPanFine', tilt: 'PositionTilt', tiltFine: 'PositionTiltFine',
  ptSpeed: 'SpeedPanTiltSlowFast', strobe: 'ShutterStrobeSlowFast', gobo: 'GoboWheel', prism: 'PrismRotationSlowFast',
  zoom: 'BeamZoomSmallBig', focus: 'BeamFocusNearFar', cct: 'ColorCTCMixer',
};

export function xmlEscape(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

/** kurzer, stabiler Hash (FNV-1a) – macht Modellnamen eindeutig, weil QLC+ gleiche Hersteller/Modell-Paare nicht ersetzt */
export function shortHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0').slice(0, 6);
}

/** true, wenn das Gerät eine eigene Definition braucht (nicht aus der QLC+-Bibliothek) */
export const needsCustomDef = (f) => !f.qxf || !f.qxf.manufacturer || !f.qxf.model || !f.qxf.mode;

/** Gerätetyp nach QLC+-Liste (Color Changer, Dimmer, Moving Head, Strobe, LED Bar (Beams), Other) */
function fixtureType(f) {
  if (isMoving(f)) return 'Moving Head';
  if (headCount(f) > 1) return 'LED Bar (Beams)';
  if (f.type === 'strobe') return 'Strobe';
  const roles = new Set(f.channels.map((c) => c.role));
  if (['red', 'green', 'blue', 'white', 'amber', 'cyan', 'colorWheel'].some((r) => roles.has(r))) return 'Color Changer';
  if (roles.has('dimmer')) return 'Dimmer';
  return 'Other';
}

/**
 * Baut eine Gerätedefinition (.qxf) für ein Simulator-Gerät.
 * @returns {{manufacturer, model, mode, filename, xml}}
 */
export function buildCustomQxf(f) {
  const n = f.channels.length;
  const physical = { beam: Math.round(f.beamAngle || 25), zMin: Math.round(f.zoomMin || 10), zMax: Math.round(f.zoomMax || 35), pan: Math.round(f.panRange || 0), tilt: Math.round(f.tiltRange || 0) };
  const moving = isMoving(f);
  const signature = JSON.stringify([f.channels.map((c) => [c.role, c.head || 0]), moving ? physical : physical.beam, f.colorWheel || null]);
  const base = (PRESETS[f.type]?.label || 'Eigenes Gerät').replace(/\s*\(.*\)$/, '');
  const model = `${base} ${n}ch #${shortHash(signature)}`;
  const mode = `${n} Kanal`;
  const used = new Map();
  const names = f.channels.map((c) => {
    let name = (ROLES[c.role] || c.role) + (c.head ? ' ' + c.head : '');
    const k = used.get(name) || 0; used.set(name, k + 1);
    if (k) name += ' (' + (k + 1) + ')';
    return name;
  });

  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE FixtureDefinition>',
    '<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">',
    ' <Creator>', '  <Name>Q Light Controller Plus</Name>', '  <Version>4.12.6</Version>', `  <Author>${SIM_MANUFACTURER}</Author>`, ' </Creator>',
    ` <Manufacturer>${xmlEscape(SIM_MANUFACTURER)}</Manufacturer>`, ` <Model>${xmlEscape(model)}</Model>`, ` <Type>${fixtureType(f)}</Type>`);
  f.channels.forEach((c, i) => {
    const name = xmlEscape(names[i]);
    let preset = ROLE_PRESET[c.role];
    // Kopf-Dimmer = IntensityDimmer, gerätweiter Dimmer = IntensityMasterDimmer
    if (c.role === 'dimmer') preset = c.head ? 'IntensityDimmer' : 'IntensityMasterDimmer';
    if (preset) { lines.push(` <Channel Name="${name}" Preset="${preset}"/>`); return; }
    if (c.role === 'colorWheel') {
      lines.push(` <Channel Name="${name}">`, '  <Group Byte="0">Colour</Group>');
      const wheel = (f.colorWheel && f.colorWheel.length) ? f.colorWheel : [{ min: 0, max: 255, name: 'Farbrad' }];
      let last = -1;
      for (const s of [...wheel].sort((a, b) => a.min - b.min)) {
        if (s.min <= last) continue;
        if (s.min > last + 1) lines.push(`  <Capability Min="${last + 1}" Max="${s.min - 1}">Farbrad</Capability>`);
        const res = /^#[0-9a-f]{6}$/i.test(s.color || "") ? ` Preset="ColorMacro" Res1="${s.color.toLowerCase()}"` : "";
        lines.push(`  <Capability Min="${s.min}" Max="${s.max}"${res}>${xmlEscape(s.name || s.color || "Farbe")}</Capability>`);
        last = s.max;
      }
      if (last < 255) lines.push(`  <Capability Min="${last + 1}" Max="255">Farbrad-Rotation</Capability>`);
      lines.push(' </Channel>');
      return;
    }
    lines.push(` <Channel Name="${name}">`, '  <Group Byte="0">Nothing</Group>', `  <Capability Min="0" Max="255">${name}</Capability>`, ' </Channel>');
  });
  lines.push(` <Mode Name="${xmlEscape(mode)}">`, '  <Physical>',
    '   <Bulb Type="LED" Lumens="0" ColourTemperature="0"/>',
    '   <Dimensions Weight="0" Width="0" Height="0" Depth="0"/>',
    `   <Lens Name="Other" DegreesMin="${moving ? physical.zMin : physical.beam}" DegreesMax="${moving ? physical.zMax : physical.beam}"/>`,
    `   <Focus Type="${moving ? 'Head' : 'Fixed'}" PanMax="${moving ? physical.pan : 0}" TiltMax="${moving ? physical.tilt : 0}"/>`,
    '   <Technical PowerConsumption="0" DmxConnector="3-pin"/>', '  </Physical>');
  names.forEach((name, i) => lines.push(`  <Channel Number="${i}">${xmlEscape(name)}</Channel>`));
  const heads = headCount(f);
  if (heads > 1) {
    for (let h = 1; h <= heads; h++) {
      const idx = f.channels.map((c, i) => (c.head === h ? i : -1)).filter((i) => i >= 0);
      if (idx.length) lines.push('  <Head>', ...idx.map((i) => `   <Channel>${i}</Channel>`), '  </Head>');
    }
  }
  lines.push(' </Mode>', '</FixtureDefinition>');
  return { manufacturer: SIM_MANUFACTURER, model, mode, filename: `dmxsim-${shortHash(model)}.qxf`, xml: lines.join('\n') + '\n' };
}

/** Vergibt dauerhafte QLC+-Geräte-IDs (für spätere Szenen wichtig). Gibt true zurück, wenn sich etwas geändert hat. */
export function ensureQlcIds(fixtures) {
  let changed = false;
  const taken = new Set();
  let next = Math.max(-1, ...fixtures.map((f) => (Number.isInteger(f.qlcId) ? f.qlcId : -1))) + 1;
  for (const f of fixtures) {
    if (!Number.isInteger(f.qlcId) || f.qlcId < 0 || taken.has(f.qlcId)) { f.qlcId = next++; changed = true; }
    taken.add(f.qlcId);
  }
  return changed;
}

/**
 * Baut die QLC+-Projektdatei.
 * @returns {{xml: string, customDefs: {manufacturer, model, mode, filename, xml}[], vc: object|null}}  vc: Zuordnung Funktion -> VC-Button
 */
export function buildQxw(show, { author = SIM_MANUFACTURER, output = null, faders = [] } = {}) {
  const fixtures = [...show.fixtures];
  ensureQlcIds(fixtures);
  const customDefs = new Map();
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE Workspace>',
    '<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="FixtureManager">',
    ' <Creator>', '  <Name>Q Light Controller Plus</Name>', '  <Version>4.12.6</Version>', `  <Author>${xmlEscape(author)}</Author>`, ' </Creator>',
    ' <Engine>'];
  // Ein-/Ausgänge (InputOutputMap) normalerweise weggelassen: QLC+ legt Universen beim Patchen selbst an und
  // behält die eingestellten Ausgänge (gemessen an QLC+ 4.12.6) – beim echten QLC+ bleibt so der USB-Ausgang erhalten.
  // Nur fürs Test-QLC+: Ausgabe per sACN-Unicast an die Simulation (Format wie von QLC+ selbst gespeichert).
  if (output?.sacnUnicast) {
    const { ip, port } = output.sacnUnicast;
    const maxU = Math.max(1, ...fixtures.map((f) => f.universe));
    out.push('  <InputOutputMap>');
    for (let u = 1; u <= maxU; u++) {
      out.push(`   <Universe Name="Universe ${u}" ID="${u - 1}">`,
        '    <Output Plugin="E1.31" UID="127.0.0.1" Line="0">',
        `     <PluginParameters multicast="0" ucastIP="${xmlEscape(ip)}" ucastPort="${port}" universe="${u}" transmitMode="Full"/>`,
        '    </Output>', '   </Universe>');
    }
    out.push('  </InputOutputMap>');
  }
  for (const f of fixtures.sort((a, b) => a.qlcId - b.qlcId)) {
    let ref;
    if (needsCustomDef(f)) {
      const def = buildCustomQxf(f);
      customDefs.set(def.model, def);
      ref = def;
    } else ref = f.qxf;
    out.push('  <Fixture>',
      `   <Manufacturer>${xmlEscape(ref.manufacturer)}</Manufacturer>`,
      `   <Model>${xmlEscape(ref.model)}</Model>`,
      `   <Mode>${xmlEscape(ref.mode)}</Mode>`,
      `   <ID>${f.qlcId}</ID>`,
      `   <Name>${xmlEscape(f.name)}</Name>`,
      `   <Universe>${f.universe - 1}</Universe>`,
      `   <Address>${f.address - 1}</Address>`,
      `   <Channels>${f.channels.length}</Channels>`,
      '  </Fixture>');
  }
  out.push(...groupsXml(show, xmlEscape)); // Gerätegruppen (QLC+ speichert sie zwischen Geräten und Funktionen)
  out.push(...functionsXml(show));
  for (const x of show.qlcExtra?.engine || []) if (x?.xml) out.push('  ' + x.xml); // Kanalgruppen, Paletten … aus QLC+
  out.push(' </Engine>');
  // Virtual Console: ein Button je Funktion (auch in der Web-Oberfläche von QLC+ bedienbar)
  let vc = null;
  if ((show.functions || []).length || faders.length) { vc = virtualConsoleXml(show, { faders }); out.push(...vc.lines); }
  out.push('</Workspace>');
  return { xml: out.join('\n') + '\n', customDefs: [...customDefs.values()], vc: vc ? vc.map : null };
}
