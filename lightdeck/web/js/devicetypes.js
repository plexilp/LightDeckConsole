// LightDeck Console – Einrichten › Gerätetypen: alle Gerätetypen der Bibliothek ansehen, eigene ändern.
// Neue Datei für LightDeck Console (Apache-2.0). API: library.search, library.definition.get/store/update/undo/delete, fixture.list.
// Export: ein Gerätetyp als .qxf (wie QLC+), alle eigenen als ZIP – lassen sich in QLC+ und LightDeck (＋ Neues Gerät › Datei) wieder einlesen.
// Standard-Geräte (Systembibliothek) nur ansehen und „als eigenes Gerät kopieren“. Eigene Geräte: Modi anlegen, duplizieren,
// umbenennen, löschen; Kanäle per Ziehen (⠿) umsortieren, hinzufügen, entfernen, umbenennen. Gearbeitet wird direkt auf dem
// XML der Definition – was hier nicht bearbeitet wird (Fähigkeiten der Kanäle, Maße, Farbräder), bleibt unverändert erhalten.
// Benutzen Lampen der Show den Gerätetyp, ziehen sie beim Speichern mit (Server: wie „Gerät ersetzen“, Szenen umgerechnet).
import { defFilename } from './fixturedef.js';
import { makeZip, readZip } from './zip.js';

/** Kanal-Funktionen für neue Kanäle: QLC+-Preset bzw. Gruppe */
const NEW_ROLES = [
  ['IntensityMasterDimmer', 'Dimmer'], ['IntensityRed', 'Rot'], ['IntensityGreen', 'Grün'], ['IntensityBlue', 'Blau'],
  ['IntensityWhite', 'Weiß'], ['IntensityAmber', 'Amber'], ['IntensityUV', 'UV'], ['IntensityLime', 'Lime'],
  ['IntensityCyan', 'Cyan'], ['IntensityMagenta', 'Magenta'], ['IntensityYellow', 'Gelb'],
  ['PositionPan', 'Pan'], ['PositionPanFine', 'Pan fein'], ['PositionTilt', 'Tilt'], ['PositionTiltFine', 'Tilt fein'],
  ['SpeedPanTiltSlowFast', 'Pan/Tilt-Tempo'], ['ShutterStrobeSlowFast', 'Strobe/Shutter'],
  ['BeamZoomSmallBig', 'Zoom'], ['BeamFocusNearFar', 'Fokus'],
  ['group:Colour', 'Farbrad'], ['group:Gobo', 'Gobo'], ['group:Prism', 'Prisma'], ['group:Effect', 'Effekt'],
  ['group:Maintenance', 'Wartung/Reset'], ['group:Nothing', 'Sonstiges'],
];
const PRESET_LABEL = Object.fromEntries(NEW_ROLES.filter(([k]) => !k.startsWith('group:')).map(([k, v]) => [k, v]));
const GROUP_LABEL = { Intensity: 'Helligkeit', Colour: 'Farbe', Gobo: 'Gobo', Prism: 'Prisma', Beam: 'Strahl', Shutter: 'Shutter', Speed: 'Tempo',
  Effect: 'Effekt', Maintenance: 'Wartung', Pan: 'Pan', Tilt: 'Tilt', Nothing: 'Sonstiges' };
const COLOUR_LABEL = { Red: 'Rot', Green: 'Grün', Blue: 'Blau', White: 'Weiß', Amber: 'Amber', UV: 'UV', Cyan: 'Cyan', Magenta: 'Magenta',
  Yellow: 'Gelb', Lime: 'Lime', Indigo: 'Indigo' };
const kids = (el, tag) => [...el.children].filter((c) => c.localName === tag);

/** Funktion eines Kanals lesbar (Preset oder Gruppe/Farbe) */
function channelRole(el) {
  if (!el) return '?';
  const p = el.getAttribute('Preset');
  if (p) return PRESET_LABEL[p] || p.replace(/([a-z])([A-Z])/g, '$1 $2');
  const g = kids(el, 'Group')[0]?.textContent?.trim();
  const c = kids(el, 'Colour')[0]?.textContent?.trim();
  if (g === 'Intensity' && c) return COLOUR_LABEL[c] || c;
  return GROUP_LABEL[g] || g || 'Sonstiges';
}

/** Definition (XML) → bearbeitbares Modell; das Dokument bleibt erhalten und wird beim Speichern fortgeschrieben */
export function parseDef(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Gerätedefinition nicht lesbar');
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
  box.innerHTML = `<div class="row wrap">
      <input type="search" data-q placeholder="Gerätetyp suchen, z. B. „Stairville Par“" aria-label="Gerätetyp suchen" class="grow">
      <label class="chk inline"><input type="checkbox" data-own> nur eigene</label>
      <label class="chk inline"><input type="checkbox" data-used> nur in der Show</label>
      <button type="button" data-newdef>＋ Neues Gerät</button>
      <span class="dtio"><button type="button" data-expall title="Alle eigenen Gerätetypen als ZIP mit .qxf-Dateien herunterladen (für QLC+ oder ein anderes LightDeck)">⬇ Eigene exportieren</button>
      <button type="button" data-impdef title="Eigenen Lampentyp aus QLC+ (.qxf) oder ein ZIP hochladen – Datei hineinziehen oder auswählen">⬆ Lampentyp hochladen</button></span>
      <input type="file" data-impfile accept=".qxf,.zip,application/zip,application/xml" multiple hidden></div>
    <p class="muted small">Hier pflegst du die Gerätetypen (Modelle mit ihren Modi und Kanälen). Lampen mit DMX-Adresse legst du unter <b>Geräte</b> an.
      Standard-Geräte kannst du ansehen und als eigenes Gerät kopieren; eigene Geräte kannst du ändern.</p>
    <div class="dtwrap"><ul class="dtlist" data-list aria-label="Gerätetypen"></ul><section class="dtdetail" data-detail aria-live="polite"></section></div>`;
  let items = [], usage = new Map(), cur = null, model = null, dirty = false, lastUndo = new Set(), seq = 0;
  const keyOf = (x) => x.manufacturer + '\n' + x.model;
  const admin = () => api.can?.('admin') ?? true;

  async function loadUsage() {
    usage = new Map();
    try { for (const f of await api.call('fixture.list')) if (f.manufacturer && f.model) usage.set(f.manufacturer + '\n' + f.model, (usage.get(f.manufacturer + '\n' + f.model) || 0) + 1); }
    catch { /* ohne Verbindung */ }
  }
  async function search() {
    const my = ++seq;
    const q = box.querySelector('[data-q]').value.trim();
    const own = box.querySelector('[data-own]').checked, used = box.querySelector('[data-used]').checked;
    try {
      const r = await api.call('library.search', { q, limit: 500, ...(own ? { user: true } : {}) });
      if (my !== seq) return;
      items = r.items.filter((x) => (!own || x.user) && (!used || usage.has(keyOf(x))));
      // eigene und benutzte zuerst
      items.sort((a, b) => (b.user - a.user) || ((usage.has(keyOf(b)) ? 1 : 0) - (usage.has(keyOf(a)) ? 1 : 0)) || keyOf(a).localeCompare(keyOf(b)));
      items = items.slice(0, 200);
      const ul = box.querySelector('[data-list]');
      ul.innerHTML = items.map((x, i) => `<li><button type="button" data-pick="${i}" class="${cur && keyOf(cur) === keyOf(x) ? 'on' : ''}">
          <span class="dtname"><small>${esc(x.manufacturer)}</small> ${esc(x.model)}</span>
          <span class="dtbadges">${x.user ? '<span class="badge own">eigen</span>' : ''}${usage.has(keyOf(x)) ? `<span class="badge used" title="so viele Lampen der Show">${usage.get(keyOf(x))}×</span>` : ''}</span></button></li>`).join('')
        || `<li class="muted small">${q ? 'Nichts gefunden.' : 'Keine Gerätetypen.'}</li>`;
      if (r.total > 500) ul.insertAdjacentHTML('beforeend', '<li class="muted small">… weitere – bitte genauer suchen</li>');
    } catch (e) { if (e.code !== 'closed') banner('Gerätetypen: ' + e.message, 'bad'); }
  }

  async function open(x) {
    if (dirty && !confirm('Ungespeicherte Änderungen am Gerätetyp verwerfen?')) return;
    cur = x; model = null; dirty = false;
    box.querySelectorAll('[data-pick]').forEach((b) => b.classList.toggle('on', items[Number(b.dataset.pick)] === x));
    const det = box.querySelector('[data-detail]');
    det.innerHTML = '<p class="muted">Lädt …</p>';
    try {
      const r = await api.call('library.definition.get', { manufacturer: x.manufacturer, model: x.model });
      if (!r.xml) { det.innerHTML = '<p class="muted">Für diesen Gerätetyp gibt es keine Datei zum Ansehen.</p>'; return; }
      model = parseDef(r.xml);
      model.user = !!r.user; model.savedXml = r.xml;
      render();
      det.scrollIntoView?.({ block: 'nearest' });
    } catch (e) { det.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
  }

  function render() {
    const det = box.querySelector('[data-detail]');
    if (!model) { det.innerHTML = '<p class="muted">Einen Gerätetyp aus der Liste wählen.</p>'; return; }
    const ed = model.user && admin();
    const n = usage.get(keyOf(cur)) || 0;
    const roleOpts = NEW_ROLES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    det.innerHTML = `<header class="dthead"><div><small class="muted">${esc(model.manufacturer)}</small><h3>${esc(model.model)}</h3>
        <span class="muted small">${esc(model.type || '')}${model.user ? ' · eigenes Gerät' : ' · Standard-Gerät (nur ansehen)'}${n ? ` · in der Show: ${n} Lampe${n === 1 ? '' : 'n'}` : ''}</span></div>
        <div class="row wrap dtacts">
          <button type="button" data-export title="Als .qxf-Datei herunterladen (QLC+-Format)">⬇ Exportieren</button>
          ${admin() ? `<button type="button" data-copy>⧉ ${model.user ? 'Duplizieren (neues Gerät)' : 'Als eigenes Gerät kopieren'}</button>` : ''}
          ${ed && !n ? '<button type="button" data-deldef>🗑 Löschen</button>' : ''}
          ${ed && lastUndo.has(keyOf(cur)) ? '<button type="button" data-undo title="Letzte gespeicherte Änderung zurücknehmen">↶ Rückgängig</button>' : ''}
        </div></header>
      ${model.modes.map((mo, mi) => `<div class="dtmode card" data-mode="${mi}">
        <div class="row wrap"><b class="grow">${esc(mo.name)}</b><span class="muted small">${mo.rows.length} Kanäle</span>
          ${admin() ? `<button type="button" data-mdup="${mi}" title="Modus duplizieren">⧉ Duplizieren</button>` : ''}
          ${ed ? `<button type="button" data-mren="${mi}">✎ Umbenennen</button>${model.modes.length > 1 ? `<button type="button" data-mdel="${mi}" title="Modus löschen">🗑</button>` : ''}` : ''}</div>
        <table class="list dtch"><thead><tr>${ed ? '<th class="cg"></th>' : ''}<th class="cn">Nr.</th><th>Name</th><th>Funktion</th><th class="ck">Kopf</th>${ed ? '<th class="cx"></th>' : ''}</tr></thead><tbody>
        ${mo.rows.map((r, ri) => `<tr data-row="${ri}">${ed ? '<td class="dthandle" title="Ziehen zum Verschieben" aria-label="Verschieben">⠿</td>' : ''}<td class="num">${ri + 1}</td>
          <td>${ed ? `<input data-rname="${ri}" value="${esc(r.name)}" maxlength="60" aria-label="Name Kanal ${ri + 1}">` : esc(r.name)}</td>
          <td>${esc(channelRole(model.channels.get(r.name)))}</td>
          <td>${ed ? `<input data-rhead="${ri}" type="number" min="0" max="64" value="${r.head}" class="tiny" title="Kopf/Segment (0 = ganzes Gerät)" aria-label="Kopf Kanal ${ri + 1}">` : (r.head || '–')}</td>
          ${ed ? `<td><button type="button" data-rdel="${ri}" title="Kanal aus diesem Modus entfernen" aria-label="Kanal entfernen">✕</button></td>` : ''}</tr>`).join('')}
        </tbody></table>
        ${ed ? `<div class="row wrap dtadd"><select data-addsel="${mi}" aria-label="Kanal hinzufügen"><option value="">＋ Kanal hinzufügen …</option>
            ${[...model.channels.keys()].filter((c) => !mo.rows.some((r) => r.name === c)).map((c) => `<option value="ex:${esc(c)}">${esc(c)} (${esc(channelRole(model.channels.get(c)))})</option>`).join('')}
            <optgroup label="Neuer Kanal">${roleOpts}</optgroup></select></div>` : ''}
      </div>`).join('')}
      ${ed ? `<div class="row wrap"><button type="button" data-mnew>＋ Neuer Modus</button><span class="grow"></span>
        <span class="small ${dirty ? 'warn' : 'muted'}" data-dstate>${dirty ? 'nicht gespeichert' : ''}</span>
        <button type="button" data-revert ${dirty ? '' : 'disabled'}>Verwerfen</button><button type="button" data-save class="primary" ${dirty ? '' : 'disabled'}>✓ Speichern</button></div>
        <p class="small muted" data-savemsg></p>` : ''}`;
  }
  const changed = () => { dirty = true; render(); };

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
    const base = model.model.replace(/\s*\(eigen( \d+)?\)$/, '');
    let name = prompt('Name des neuen Geräts (Modell):', `${base} (eigen)`); if (!name?.trim()) return;
    name = name.trim();
    const hits = await api.call('library.search', { q: name, limit: 200 });
    if (hits.items.some((h) => h.manufacturer.toLowerCase() === model.manufacturer.toLowerCase() && h.model.toLowerCase() === name.toLowerCase()))
      return banner(`„${model.manufacturer} ${name}“ gibt es schon – bitte einen anderen Namen wählen.`, 'bad');
    const copy = parseDef(serializeDef(model));
    const set = (tag, v) => { const el = kids(copy.root, tag)[0]; if (el) el.textContent = v; };
    set('Model', name);
    const cr = kids(copy.root, 'Creator')[0]; const au = cr && kids(cr, 'Author')[0]; if (au) au.textContent = 'LightDeck Console';
    if (modeIdx != null) {   // nur ein Modus dupliziert, aber das Gerät ist ein Standard-Gerät: Kopie mit allen Modi, plus Duplikat
      const src = copy.modes[modeIdx];
      copy.modes.push({ name: uniqueModeNameIn(copy, src.name + ' (Kopie)'), el: null, rows: src.rows.map((r) => ({ ...r })) });
    }
    const xml = serializeDef(copy);
    await api.call('library.definition.store', { filename: defFilename(model.manufacturer, name), xml });
    banner(`„${name}“ als eigenes Gerät angelegt – jetzt änderbar.`); setTimeout(() => banner(''), 3000);
    dirty = false;
    box.querySelector('[data-q]').value = name;
    await search();
    const it = items.find((x) => x.model === name && x.manufacturer === model.manufacturer);
    if (it) await open(it);
  }
  const uniqueModeNameIn = (m, base) => { let n = base, k = 2; while (m.modes.some((x) => x.name.toLowerCase() === n.toLowerCase())) n = `${base} ${k++}`; return n; };

  async function save() {
    const msg = box.querySelector('[data-savemsg]');
    const say = (t, cls = 'muted') => { if (msg) { msg.textContent = t; msg.className = 'small ' + cls; } };
    if (model.modes.some((m) => !m.rows.length)) return say('Jeder Modus braucht mindestens einen Kanal.', 'bad');
    const xml = serializeDef(model);
    // umbenannte Modi für die Lampen der Show
    const modes = {};
    for (const mo of model.modes) if (mo.orig && mo.orig !== mo.name) modes[mo.orig] = mo.name;
    const p = { manufacturer: model.manufacturer, model: model.model, xml, modes };
    try {
      const dry = await api.call('library.definition.update', { ...p, dryRun: true });
      if (dry.missing.length) {
        return say(`Diese Lampen benutzen einen Modus, den es nicht mehr gibt: ${dry.missing.map((x) => `${x.name} („${x.mode}“)`).join(', ')}. Modus behalten oder die Lampen vorher unter Geräte umstellen.`, 'bad');
      }
      const ch = dry.fixtures.filter((f) => f.channels !== f.toChannels);
      if (dry.fixtures.length && !confirm(`${dry.fixtures.length} Lampe(n) der Show benutzen diesen Gerätetyp und bekommen die neue Fassung.\n`
        + 'Szenen und Abläufe werden nach Kanalname umgerechnet, laufende Szenen werden dafür angehalten.'
        + (ch.length ? `\n\nAchtung, andere Kanalzahl – die Lampen belegen dann andere DMX-Kanäle:\n${ch.map((f) => `${f.name}: ${f.channels} → ${f.toChannels}`).join('\n')}` : '')
        + '\n\nSpeichern?')) return;
      const r = await api.call('library.definition.update', p);
      if (r.errors?.length) say('Nicht umgestellt: ' + r.errors.map((e) => `${e.name}: ${e.error}`).join('; '), 'bad');
      lastUndo.add(keyOf(cur));
      dirty = false;
      banner(`„${model.model}“ gespeichert${r.fixtures.length ? ` – ${r.fixtures.length} Lampe(n) umgestellt` : ''}.`); setTimeout(() => banner(''), 3000);
      await open(cur);
    } catch (e) { say(e.code === 'forbidden' ? 'Ändern dürfen nur Admins (und nur eigene Geräte).' : e.message, 'bad'); }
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
        for (const z of await readZip(buf)) if (/\.qxf$/i.test(z.name)) defs.push({ name: z.name, xml: new TextDecoder().decode(z.data) });
      } else defs.push({ name: f.name, xml: new TextDecoder().decode(buf) });
    }
    // Server: neu anlegen oder fehlende Modi ergänzen (library.definition.merge)
    const added = [], merged = [], skipped = [], bad = [];
    for (const d of defs) {
      try {
        const r = await api.call('library.definition.merge', { xml: d.xml });
        const nm = `${r.manufacturer} ${r.model}`;
        if (r.status === 'created') added.push(nm);
        else if (r.status === 'same') skipped.push(nm);
        else if (r.status === 'copy') merged.push(`${r.manufacturer} ${r.original}: Standard-Gerät hat ${r.added.length === 1 ? 'den Modus' : 'die Modi'} ${r.added.map((x) => `„${x}“`).join(', ')} nicht – als eigenes Gerät „${r.model}“ angelegt`);
        else merged.push(`${nm}: Modus ${r.added.map((x) => `„${x}“`).join(', ')} ergänzt${Object.keys(r.renamed || {}).length ? ' (gleicher Name, andere Kanäle → Zusatz „hochgeladen“)' : ''}`);
      } catch (err) { bad.push(err.code === 'invalid' ? d.name : `${d.name} (${err.message})`); }
    }
    await search();
    const msg = [added.length ? `${added.length} Gerätetyp${added.length === 1 ? '' : 'en'} übernommen` : '', merged.length ? `${merged.length}× Modi ergänzt` : '',
      skipped.length ? `schon vorhanden (alle Modi gleich): ${skipped.join(', ')}` : '', bad.length ? `nicht lesbar: ${bad.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Nichts übernommen';
    banner(msg, (added.length || merged.length) && !bad.length ? '' : 'bad', 8000);
    showResult({ added, merged, skipped, bad });
  }
  // ---- Fenster „Lampentyp hochladen“: Datei hineinziehen oder auswählen, danach Ergebnis
  const imp = document.createElement('dialog');
  imp.id = 'dlgImpDef'; imp.className = 'impdef';
  imp.innerHTML = `<h2>⬆ Lampentyp hochladen</h2>
    <p class="muted small">Eigene Lampentypen aus QLC+ (<b>.qxf</b>, z. B. mit dem „Fixture Editor“ von QLC+ erstellt) oder ein ZIP mit mehreren .qxf
      (z. B. aus „⬇ Eigene exportieren“). Sie stehen danach hier unter Gerätetypen und beim Hinzufügen von Lampen zur Auswahl.</p>
    <div class="dropzone" data-drop tabindex="0" role="button" aria-label="Datei hierher ziehen oder antippen zum Auswählen">
      <b>Datei hierher ziehen</b><span class="muted small">oder</span><button type="button" class="primary" data-pick-file>📂 Datei auswählen …</button>
      <span class="muted small">.qxf oder .zip – mehrere auf einmal gehen auch</span></div>
    <ul class="impres" data-res hidden></ul>
    <div class="row end"><button type="button" data-close-imp>Schließen</button></div>`;
  document.body.append(imp);
  const zone = imp.querySelector('[data-drop]');
  const pick = () => box.querySelector('[data-impfile]').click();
  async function run(files) {
    if (!files.length) return;
    zone.classList.add('busy'); zone.querySelector('b').textContent = 'Wird übernommen …';
    try { await importFiles(files); } catch (err) { banner('Import: ' + err.message, 'bad'); showResult({ added: [], skipped: [], bad: [err.message] }); }
    finally { zone.classList.remove('busy'); zone.querySelector('b').textContent = 'Datei hierher ziehen'; }
  }
  function showResult({ added, merged = [], skipped, bad }) {
    if (!imp.open) imp.showModal();
    const ul = imp.querySelector('[data-res]');
    ul.innerHTML = added.map((n) => `<li class="ok">✓ ${esc(n)} – übernommen</li>`).join('')
      + merged.map((n) => `<li class="ok">＋ ${esc(n)}</li>`).join('')
      + skipped.map((n) => `<li class="warn">• ${esc(n)} – gibt es schon mit denselben Modi, nichts zu tun</li>`).join('')
      + bad.map((n) => `<li class="bad">✕ ${esc(n)} – keine lesbare Lampen-Datei</li>`).join('')
      || '<li class="muted">Keine .qxf-Datei gefunden.</li>';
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
  box.querySelector('[data-impfile]').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    run(files);
  });
  /** alle eigenen Gerätetypen als ZIP (je eine .qxf) */
  async function exportAll() {
    const r = await api.call('library.search', { q: '', limit: 500, user: true });
    if (!r.items.length) { banner('Es gibt noch keine eigenen Gerätetypen.', 'bad'); return; }
    const files = [], names = new Set();
    for (const x of r.items) {
      const d = await api.call('library.definition.get', { manufacturer: x.manufacturer, model: x.model }).catch(() => null);
      if (!d?.xml) continue;
      let name = defFilename(x.manufacturer, x.model);
      for (let k = 2; names.has(name); k++) name = name.replace(/(?:-\d+)?\.qxf$/, `-${k}.qxf`);
      names.add(name); files.push({ name, data: d.xml });
    }
    download(makeZip(files), `LightDeck-Geraete-${new Date().toISOString().slice(0, 10)}.zip`);
    banner(`${files.length} eigene Gerätetyp${files.length === 1 ? '' : 'en'} exportiert.`); setTimeout(() => banner(''), 3000);
  }
  box.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    try {
      if (t.dataset.pick != null) return open(items[Number(t.dataset.pick)]);
      if (t.matches('[data-newdef]')) return opts.onNew?.();
      if (t.matches('[data-expall]')) return exportAll();
      if (t.matches('[data-impdef]')) { imp.querySelector('[data-res]').hidden = true; imp.showModal(); return; }
      if (!model) return;
      if (t.matches('[data-export]')) {
        if (dirty && !confirm('Ungespeicherte Änderungen sind im Export nicht enthalten (es wird der gespeicherte Stand exportiert). Trotzdem exportieren?')) return;
        download(new Blob([model.savedXml], { type: 'application/xml' }), defFilename(model.manufacturer, model.model));
        return;
      }
      if (t.matches('[data-copy]')) return copyAsOwn(null);
      if (t.matches('[data-save]')) return save();
      if (t.matches('[data-revert]')) { dirty = false; return open(cur); }
      if (t.matches('[data-undo]')) {
        if (!confirm('Die letzte gespeicherte Änderung zurücknehmen? Lampen der Show ziehen wieder mit.')) return;
        const modes = {};
        await api.call('library.definition.undo', { manufacturer: model.manufacturer, model: model.model, modes });
        lastUndo.delete(keyOf(cur)); dirty = false; banner('Zurückgenommen.'); setTimeout(() => banner(''), 2500);
        return open(cur);
      }
      if (t.matches('[data-deldef]')) {
        if (!confirm(`Gerätetyp „${model.manufacturer} ${model.model}“ löschen?`)) return;
        await api.call('library.definition.delete', { manufacturer: model.manufacturer, model: model.model });
        cur = null; model = null; dirty = false; render(); return search();
      }
      if (t.dataset.mdup != null) {
        const mi = Number(t.dataset.mdup);
        if (!model.user) return copyAsOwn(mi);
        const src = model.modes[mi];
        model.modes.splice(mi + 1, 0, { name: uniqueModeName(src.name + ' (Kopie)'), el: null, rows: src.rows.map((r) => ({ ...r })) });
        return changed();
      }
      if (t.dataset.mren != null) {
        const mo = model.modes[Number(t.dataset.mren)];
        const n = prompt('Neuer Name des Modus:', mo.name); if (!n?.trim() || n.trim() === mo.name) return;
        if (model.modes.some((m) => m !== mo && m.name.toLowerCase() === n.trim().toLowerCase())) return banner('Diesen Modus gibt es schon.', 'bad');
        mo.name = n.trim(); return changed();
      }
      if (t.dataset.mdel != null) {
        const mo = model.modes[Number(t.dataset.mdel)];
        if (!confirm(`Modus „${mo.name}“ löschen?`)) return;
        model.modes.splice(Number(t.dataset.mdel), 1); return changed();
      }
      if (t.matches('[data-mnew]')) {
        const n = prompt('Name des neuen Modus:', uniqueModeName(`${model.modes[0]?.rows.length || 1} Kanal`)); if (!n?.trim()) return;
        if (model.modes.some((m) => m.name.toLowerCase() === n.trim().toLowerCase())) return banner('Diesen Modus gibt es schon.', 'bad');
        model.modes.push({ name: n.trim(), el: null, rows: [] }); return changed();
      }
      if (t.dataset.rdel != null) {
        const mo = model.modes[Number(t.closest('[data-mode]').dataset.mode)];
        mo.rows.splice(Number(t.dataset.rdel), 1); return changed();
      }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-q]')) return;
    if (t.matches('[data-own], [data-used]')) return search();
    if (!model) return;
    const mo = model.modes[Number(t.closest('[data-mode]')?.dataset.mode)];
    if (t.dataset.addsel != null && t.value) {
      if (t.value.startsWith('ex:')) mo.rows.push({ name: t.value.slice(3), head: 0 });
      else {
        const label = NEW_ROLES.find(([k]) => k === t.value)?.[1] || 'Kanal';
        const name = uniqueChannelName(label);
        addChannel(model, name, t.value);
        mo.rows.push({ name, head: 0 });
      }
      return changed();
    }
    if (t.dataset.rhead != null) { mo.rows[Number(t.dataset.rhead)].head = Math.max(0, Math.min(64, parseInt(t.value, 10) || 0)); return changed(); }
    if (t.dataset.rname != null) {
      // Kanal umbenennen: in der Definition und in allen Modi (QLC+ verknüpft über den Namen)
      const old = mo.rows[Number(t.dataset.rname)].name, name = t.value.trim();
      if (!name || name === old) { t.value = old; return; }
      if (model.channels.has(name)) { banner(`Einen Kanal „${name}“ gibt es schon.`, 'bad'); t.value = old; return; }
      const el = model.channels.get(old);
      el.setAttribute('Name', name);
      model.channels.delete(old); model.channels.set(name, el);
      for (const m of model.modes) for (const r of m.rows) if (r.name === old) r.name = name;
      return changed();
    }
  });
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
    async show() { await loadUsage(); await search(); if (!model) render(); },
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
