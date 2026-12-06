// Offline-Test (Node, ohne Server): Import einer DMX-Simulator-Show baut ein gültiges QLC+-Projekt mit <LightDeck>-Abschnitt.
//   node lightdeck/tests/web_import.test.mjs
import assert from 'node:assert';
import { ourChurchShow } from '../web/sim/demos.js';
import { buildImport } from '../web/js/simimport.js';
import { createLayout } from '../web/sim/layouts.js';

const church = ourChurchShow();
const layout = createLayout('Gottesdienst', church.functions);
const { show, xml, customDefs, layouts } = buildImport({ ...church, layouts: [layout] });

assert.ok(xml.startsWith('<?xml'), 'XML-Kopf');
assert.match(xml, /<Workspace[\s\S]*<Engine>[\s\S]*<\/Engine>[\s\S]*<LightDeck Version="1">[\s\S]*<\/LightDeck>\s*<\/Workspace>\s*$/);
const fixtures = (xml.match(/<Fixture>/g) || []).length;
assert.strictEqual(fixtures, church.fixtures.length, 'alle Lampen im Projekt');
assert.ok(customDefs.length >= 1, 'eigene Gerätedefinitionen (Vega Arc Pro II, Orgelspots)');
for (const d of customDefs) assert.match(d.filename, /^[A-Za-z0-9][A-Za-z0-9._ -]*\.qxf$/, d.filename);

// <LightDeck>: Raum und Positionen je QLC+-ID, Layouts mit stabilen Schlüsseln
const raw = xml.match(/<LightDeck Version="1">([\s\S]*)<\/LightDeck>/)[1]
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const extra = JSON.parse(raw);
assert.ok(extra.simulator.venue && extra.simulator.venue.width > 0, 'Raum');
assert.strictEqual(Object.keys(extra.simulator.fixtures).length, church.fixtures.length, 'Positionen aller Lampen');
const f0 = show.fixtures[0];
assert.strictEqual(extra.simulator.fixtures[String(f0.qlcId)].x, f0.x);
const items = layouts[0].pages[0].items.filter((it) => it.type === 'fn');
assert.strictEqual(items.length, church.functions.length);
assert.ok(items.every((it) => /^fn\d+$/.test(it.fn)), 'Layout zeigt auf fn<QLC+-ID>: ' + items.map((i) => i.fn).join(','));
console.log(`Import ok: ${fixtures} Lampen, ${church.functions.length} Funktionen, ${customDefs.length} eigene Gerätedefinitionen, XML ${Math.round(xml.length / 1024)} KB`);
