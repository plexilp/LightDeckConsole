// Offline-Test (Node, ohne Server): Export „für originales QLC+“ (web/js/qlcexport.js) – Gerätetypen neben der Projektdatei und zum
// Installieren, Namen mit / und :, Show-Blenden einrechnen bzw. nur warnen, Smart-Home-Warnung, Begleitdatei, ZIP lesbar.
//   node lightdeck/tests/qlcexport.test.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { analyzeExport, bakeShowFades, buildQlcExportFiles, fallbackFileName, parseDefs, showFadeItems, stripDefs } from '../web/js/qlcexport.js';
import { makeZip, readZip } from '../web/js/zip.js';

const thomann = readFileSync(new URL('../geraete/Eurolite-LED-Theatre-COB-200-WW-CW.qxf', import.meta.url), 'utf8');   // Modell mit „/“
const lamp = readFileSync(new URL('../geraete/LightDeck-Smart-Home-Lampe.qxf', import.meta.url), 'utf8');
const def = (file, man, model, text) => ` <Definition File="${file}" Manufacturer="${man}" Model="${model}">${Buffer.from(text).toString('base64')}</Definition>\n`;
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Workspace>
<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="FIXANDFUNC">
 <Creator><Name>Q Light Controller Plus</Name><Version>5.4.0</Version><Author></Author></Creator>
 <Engine>
  <InputOutputMap>
   <Universe Name="Bühne" ID="0"><Output Plugin="ArtNet" Name="127.0.0.1" UID="" Line="0"/></Universe>
   <Universe Name="Wohnzimmer" ID="1"><Output Plugin="Smart Home" Name="Philips Hue" UID="" Line="0"/></Universe>
  </InputOutputMap>
  <Function ID="0" Type="Scene" Name="Rot &amp; Gold">
   <Speed FadeIn="0" FadeOut="0" Duration="0"/>
   <FixtureVal ID="0">0,255</FixtureVal>
  </Function>
  <Function ID="1" Type="Scene" Name="Blau">
   <Speed FadeIn="500" FadeOut="0" Duration="0"/>
  </Function>
  <Function ID="2" Type="Show" Name="Krippenspiel">
   <TimeDivision Type="Time" BPM="120"/>
   <Track ID="0" Name="Licht" SceneID="4294967295" isMute="0">
    <ShowFunction ID="0" StartTime="0" Duration="8000" Color="#646464" FadeIn="2000" FadeOut="1500"/>
    <ShowFunction ID="1" StartTime="9000" Duration="6000" Color="#646464"/>
    <ShowFunction ID="0" StartTime="16000" Duration="4000" Color="#646464" FadeIn="2000" FadeOut="1500"/>
    <ShowFunction ID="1" StartTime="21000" Duration="4000" Color="#646464" FadeOut="3000"/>
   </Track>
  </Function>
  <Monitor DisplayMode="0" ShowLabels="0"/>
 </Engine>
 <VirtualConsole><Frame Caption=""><Button Caption="Rot"><Function ID="0"/></Button><Button Caption="leer"><Function ID="4294967295"/></Button></Frame></VirtualConsole>
 <LightDeck Version="1">{&quot;layouts&quot;:[],&quot;songs&quot;:[{&quot;title&quot;:&quot;Großer Gott&quot;}],&quot;projectMeta&quot;:{&quot;id&quot;:&quot;x&quot;}}</LightDeck>
<LightDeckFixtureDefs>
${def('Thomann-BiColor-PAR-00131472.qxf', 'Thomann', 'Bi-Color PAR WW/CW (00131472)', thomann)}${def('LightDeck-Smart-Home-Lampe.qxf', 'LightDeck', 'Smart-Home-Lampe', lamp)}${def('Eigen.qxf', 'DMX Simulator', 'Scheinwerfer: 2ch', '<x/>')}</LightDeckFixtureDefs>
</Workspace>
`;

// Gerätetypen: Inhalt, Rückfall-Name wie QLC+ (nur Leerzeichen → „-“), unpassende Namen erkannt
const defs = parseDefs(xml);
assert.strictEqual(defs.length, 3);
assert.strictEqual(defs[0].xml, thomann, 'Inhalt unverändert (UTF-8)');
assert.strictEqual(fallbackFileName('DMX Simulator', 'Eigenes Gerät 10ch #7e83ff'), 'DMX-Simulator-Eigenes-Gerät-10ch-#7e83ff.qxf', 'Regel aus Fixture::loadXML');
assert.deepStrictEqual(defs.map((d) => [d.fallback, d.fallbackOk]), [['Thomann-Bi-Color-PAR-WW/CW-(00131472).qxf', false], ['LightDeck-Smart-Home-Lampe.qxf', true], ['DMX-Simulator-Scheinwerfer:-2ch.qxf', false]]);
assert.ok(!stripDefs(xml).includes('LightDeckFixtureDefs'));

// Warnliste
const a = analyzeExport(xml);
assert.deepStrictEqual(a.rename.map((d) => d.model), ['Bi-Color PAR WW/CW (00131472)', 'Scheinwerfer: 2ch']);
assert.deepStrictEqual(a.smartHome, [{ id: 2, name: 'Wohnzimmer' }]);
assert.deepStrictEqual(a.lightdeck, ['layouts', 'songs'], 'ohne projectMeta');
assert.deepStrictEqual(showFadeItems(xml).map((s) => [s.showName, s.fnName, s.start, s.fadeIn, s.fadeOut]),
  [['Krippenspiel', 'Rot & Gold', 0, 2000, 1500], ['Krippenspiel', 'Rot & Gold', 16000, 2000, 1500], ['Krippenspiel', 'Blau', 21000, null, 3000]]);

// einrechnen: eine Kopie je Funktion+Zeiten, Einträge zeigen darauf, keine FadeIn/FadeOut-Attribute mehr an ShowFunction
const b = bakeShowFades(xml);
assert.strictEqual(b.copies, 2);
assert.ok(!/<ShowFunction[^>]*Fade(In|Out)=/.test(b.xml), 'keine Eintrags-Blenden mehr');
const sfIds = [...b.xml.matchAll(/<ShowFunction ID="(\d+)" StartTime="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
assert.deepStrictEqual(sfIds, [[3, 0], [1, 9000], [3, 16000], [4, 21000]]);
const f3 = b.xml.match(/<Function ID="3"[\s\S]*?<\/Function>/)[0], f4 = b.xml.match(/<Function ID="4"[\s\S]*?<\/Function>/)[0];
assert.match(f3, /Type="Scene"/);
assert.match(f3, /Name="Rot &amp; Gold \(Show: /, 'Name maskiert');
assert.match(f3, /<Speed FadeIn="2000" FadeOut="1500" Duration="0"\/>/);
assert.match(f3, /<FixtureVal ID="0">0,255<\/FixtureVal>/, 'Werte mitkopiert');
assert.match(f4, /<Speed FadeIn="500" FadeOut="3000"/, 'nur Ausblenden geändert, Einblenden der Funktion bleibt');
assert.match(b.xml, /<Function ID="0" Type="Scene" Name="Rot &amp; Gold">/, 'Original bleibt');
assert.ok(b.xml.indexOf('<Function ID="4"') < b.xml.indexOf('<Monitor'), 'Kopien in <Engine> vor <Monitor>');
assert.ok(b.xml.includes('<Button Caption="Rot"><Function ID="0"/></Button>'), 'Verweise der Virtuellen Konsole bleiben (sind keine Funktionen)');
assert.strictEqual((b.xml.match(/<Function ID="\d+" Type=/g) || []).length, 5, 'genau 2 Kopien, keine Kopie von VC-Verweisen');

// Dateien im ZIP
const companion = { format: 'lightdeck-companion', version: 1, data: { songs: [] } };
const warn = buildQlcExportFiles({ name: 'Weihnachten 2026', xml, companion, bake: false, warnings: ['Smart Home'] });
const names = warn.files.map((f) => f.name);
assert.deepStrictEqual(names.filter((n) => !n.includes('/')).sort(), ['LIESMICH.txt', 'LightDeck-Smart-Home-Lampe.qxf', 'Weihnachten 2026.lightdeck.json', 'Weihnachten 2026.qxw'].sort());
assert.deepStrictEqual(names.filter((n) => n.includes('/')).sort(), ['Gerätetypen zum Installieren/Eigen.qxf', 'Gerätetypen zum Installieren/LightDeck-Smart-Home-Lampe.qxf', 'Gerätetypen zum Installieren/Thomann-BiColor-PAR-00131472.qxf']);
const qxw = warn.files.find((f) => f.name.endsWith('.qxw')).data;
assert.ok(!qxw.includes('LightDeckFixtureDefs') && /FadeIn="2000"/.test(qxw), 'nur warnen: Projekt unverändert (ohne eingebettete Typen)');
assert.match(warn.files.find((f) => f.name === 'LIESMICH.txt').data, /~\/\.qlcplus\/fixtures[\s\S]*Smart Home[\s\S]*Weihnachten 2026\.lightdeck\.json/);
const bake = buildQlcExportFiles({ name: 'Weihnachten 2026', xml, companion, bake: true });
assert.strictEqual(bake.copies, 2);
assert.ok(!/<ShowFunction[^>]*FadeIn=/.test(bake.files[0].data));
assert.deepStrictEqual(buildQlcExportFiles({ name: 'A/B:C', xml, bake: false }).files[0].name, 'A-B C.qxw', 'Projektname als Dateiname');
assert.deepStrictEqual(['CON', 'nul', 'COM1', 'lpt9', 'Konsole', 'AUX.txt'].map((n) => buildQlcExportFiles({ name: n, xml, bake: false }).files[0].name),
  ['CON_.qxw', 'nul_.qxw', 'COM1_.qxw', 'lpt9_.qxw', 'Konsole.qxw', 'AUX_.txt.qxw'], 'unter Windows reservierte Namen');

// ZIP: lesbar, gleicher Inhalt (Umlaute)
const blob = makeZip(warn.files);
const back = await readZip(await blob.arrayBuffer());
assert.strictEqual(back.length, warn.files.length);
const dec = new TextDecoder();
assert.strictEqual(dec.decode(back.find((f) => f.name === 'Weihnachten 2026.qxw').data), qxw);
assert.deepStrictEqual(JSON.parse(dec.decode(back.find((f) => f.name.endsWith('.lightdeck.json')).data)), companion);
console.log(`Export für originales QLC+ ok: ${warn.files.length} Dateien, ${bake.copies} eingerechnete Show-Blenden`);
