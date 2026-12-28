// LightDeck Console – Projekte › „Aus anderem Projekt übernehmen“: einzelne Teile einer anderen .qxw ins laufende Projekt holen
// (Teil-Import, Konzept lightdeck/docs/KONZEPT-TEILIMPORT.md). Neue Datei für LightDeck Console (Apache-2.0).
// API: project.merge.preview, project.merge (Techniker), project.undo, project.extra.set (Zurücknehmen).
//
// Ablauf: 1. Baum mit Häkchen je Eintrag (Lampen, Gruppen, Kanalgruppen, Funktionen nach Art, Paletten, Lieder, Layouts, Pläne,
// Raum-Objekte, Licht nach Musik), Suche, „alle“/„keine“ je Art. Was Gewähltes braucht, ist automatisch dabei (Häkchen gesperrt,
// „gebraucht von …“) – wie der Server (ldcapi_merge.cpp) die Auswahl vervollständigt.
// 2. Konflikte und Zusammenfassung: gleiche Namen (umbenennen / vorhandenes benutzen / ersetzen), belegte Adressen (nächste freie /
// Vorrat / vorhandene Lampe), Gerätetypen aus der Datei auf dem Gerät speichern. 3. Ergebnis mit „Übernahme zurücknehmen“:
// project.undo (Lampen, Gruppen, Paletten, Funktionen) und alter Stand der LightDeck-Daten (extraBefore, mit ifRev).
import { t, tn, tServer } from './i18n.js';
import { TYPE_NAMES } from './functions.js';
import { PALETTE_TYPES } from './palettes.js';
import { uiConfirm } from './uidialog.js';

const MAX_UPLOAD = 3.5 * 1024 * 1024;   // wie projects.js (Grenze je WebSocket-Nachricht)
/** Arten der Auswahl (Schlüssel wie in project.merge) */
const DATA = ['fixtures', 'groups', 'channelGroups', 'palettes', 'functions', 'songs', 'layouts', 'plans', 'room', 'audioTriggers'];
const EXTRA = ['songs', 'layouts', 'plans', 'room', 'audioTriggers'];
const NAMED = { functions: 'functions', groups: 'groups', channelGroups: 'channelGroups', palettes: 'palettes', songs: 'songs', layouts: 'layouts', plans: 'plans' };
/** Abschnitte des Baums: Art, Filter (Funktionsart), Titel, Bereichsfarbe */
const SECTIONS = [
  { key: 'songs', kind: 'songs', title: () => t('Lieder'), ac: 'song' },
  { key: 'layouts', kind: 'layouts', title: () => t('Layouts'), ac: 'play' },
  { key: 'plans', kind: 'plans', title: () => t('Gespeicherte Abläufe (Pläne)'), ac: 'cue' },
  { key: 'fn:Scene', kind: 'functions', types: ['Scene'], title: () => t('Szenen'), ac: 'scene' },
  { key: 'fn:Chaser', kind: 'functions', types: ['Chaser'], title: () => t('Abläufe / Cue-Listen'), ac: 'cue' },
  { key: 'fn:Sequence', kind: 'functions', types: ['Sequence'], title: () => t('Sequenzen'), ac: 'cue' },
  { key: 'fn:RGBMatrix', kind: 'functions', types: ['RGBMatrix'], title: () => t('RGB-Muster'), ac: 'fx' },
  { key: 'fn:EFX', kind: 'functions', types: ['EFX'], title: () => t('Bewegungen (EFX)'), ac: 'fx' },
  { key: 'fn:Collection', kind: 'functions', types: ['Collection'], title: () => t('Kollektionen'), ac: 'cue' },
  { key: 'fn:Show', kind: 'functions', types: ['Show'], title: () => t('Shows'), ac: 'show' },
  { key: 'fn:Script', kind: 'functions', types: ['Script'], title: () => t('Skripte'), ac: 'sys' },
  { key: 'fn:Media', kind: 'functions', types: ['Audio', 'Video'], title: () => t('Audio und Video'), ac: 'show' },
  { key: 'fn:other', kind: 'functions', types: null, title: () => t('Weitere Funktionen'), ac: 'sys' },
  { key: 'palettes', kind: 'palettes', title: () => t('Paletten'), ac: 'scene' },
  { key: 'fixtures', kind: 'fixtures', title: () => t('Lampen'), ac: 'room' },
  { key: 'groups', kind: 'groups', title: () => t('Gruppen'), ac: 'room' },
  { key: 'channelGroups', kind: 'channelGroups', title: () => t('Kanalgruppen'), ac: 'room' },
  { key: 'room', kind: 'room', title: () => t('Raum-Objekte'), ac: 'room' },
  { key: 'audioTriggers', kind: 'audioTriggers', title: () => t('Licht nach Musik'), ac: 'show' },
];
const KNOWN_TYPES = SECTIONS.flatMap((s) => s.types || []);

/**
 * @param {{api, esc, banner}} ctx
 * @returns {{ open: () => void }}
 */
export function mountProjectMerge(ctx) {
  const { api, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgMerge'; dlg.className = 'impdef pmerge';
  dlg.innerHTML = `<h2>${t('⊕ Aus anderem Projekt übernehmen')}</h2>
    <p class="muted small" data-intro>${t('Einzelne Teile aus einer anderen Projektdatei (.qxw) zum laufenden Projekt dazunehmen: Lampen, Szenen, Abläufe, Lieder, Layouts … Was sie brauchen, kommt automatisch mit. Das laufende Projekt bleibt.')}</p>
    <div class="dropzone" data-drop tabindex="0" role="button" aria-label="${t('Datei hierher ziehen oder antippen zum Auswählen')}">
      <b data-droptitle>${t('Datei hierher ziehen')}</b><span class="muted small">${t('oder')}</span><button type="button" class="primary" data-pick-file>${t('📂 Datei auswählen …')}</button>
      <span class="muted small">${t('.qxw – z. B. von „⬇ Als .qxw herunterladen“ auf einem anderen Gerät')}</span></div>
    <input type="file" id="pmFile" accept=".qxw,application/xml,text/xml" hidden>
    <div class="pmhead" data-head hidden><b class="grow" translate="no" data-fname></b>
      <input type="search" data-q placeholder="${t('Suchen …')}" aria-label="${t('Einträge suchen')}"></div>
    <div data-pv hidden></div>
    <div data-step2 hidden></div>
    <ul class="impres" data-res hidden></ul>
    <div class="row end pmfoot"><span class="muted small grow" data-sum></span>
      <button type="button" data-back hidden>${t('‹ Zurück')}</button>
      <button type="button" class="primary" data-next hidden>${t('Weiter ›')}</button>
      <button type="button" class="primary" data-go hidden>${t('Übernehmen')}</button>
      <button type="button" data-revert hidden>${t('↶ Übernahme zurücknehmen')}</button>
      <button type="button" data-close>${t('Schließen')}</button></div>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  const zone = $('[data-drop]');

  let xml = '', fileName = '', pv = null, query = '', last = null;
  /** von Hand angehakt: Art → Set(ID) */
  let picked = {};
  /** automatisch dabei: Art → Map(ID → Name dessen, der es braucht) */
  let needed = {};
  /** Entscheidungen: names[Art][ID] = rename|existing|replace; fx[ID] = 'next'|'pool'|ID einer vorhandenen Lampe; defs = Set(Schlüssel) */
  let names = {}, fxChoice = new Map(), defs = new Set();

  const list = (kind) => (EXTRA.includes(kind) ? pv.extra?.[kind] : pv[kind]) || [];
  let index = {};   // Art → Map(ID → Eintrag), beim Laden gebaut
  const byId = (kind, id) => index[kind]?.get(id);
  const nameOf = (kind, id) => byId(kind, id)?.name ?? String(id);
  const modeOf = (kind, id) => names[kind]?.[id] || 'rename';
  const setMode = (kind, id, m) => { (names[kind] ||= {})[id] = m; };
  /** gleichnamiger Eintrag im Projekt, für den „vorhandenes benutzen“ gilt (Funktionen: nur gleiche Art) */
  const usesExisting = (kind, x) => modeOf(kind, x.id) === 'existing' && (kind === 'functions' ? !!x.clash?.sameType : x.clash !== null && x.clash !== undefined);
  const isOn = (kind, id) => picked[kind].has(id) || needed[kind].has(id);
  const fnSection = (f) => SECTIONS.find((s) => s.types?.includes(f.type)) || SECTIONS.find((s) => s.key === 'fn:other');

  /** Was die Auswahl braucht – wie der Server (project.merge) sie vervollständigt */
  function computeNeeded() {
    needed = Object.fromEntries(DATA.map((k) => [k, new Map()]));
    const need = (kind, id, by) => { if (!picked[kind].has(id) && !needed[kind].has(id) && byId(kind, id)) needed[kind].set(id, by); };
    const seen = new Set();
    const group = (gid, by) => { need('groups', gid, by); const g = byId('groups', gid); if (g && !usesExisting('groups', g)) for (const x of g.fixtures) need('fixtures', x, g.name); };
    const chgroup = (cid, by) => { need('channelGroups', cid, by); const g = byId('channelGroups', cid); if (g && !usesExisting('channelGroups', g)) for (const x of g.fixtures) need('fixtures', x, g.name); };
    // mit eigenem Stapel statt Rekursion: tiefe Ketten (Ablauf → Ablauf → …) aus einer fremden Datei
    const fn = (id0, by0) => {
      const stack = [[id0, by0]];
      while (stack.length) {
        const [id, by] = stack.pop();
        const f = byId('functions', id); if (!f) continue;
        if (by !== null) need('functions', id, by);
        if (seen.has(id)) continue; seen.add(id);
        if (usesExisting('functions', f)) continue;
        for (const x of f.uses) stack.push([x, f.name]);
        for (const x of f.fixtures) need('fixtures', x, f.name);
        for (const x of f.groups) group(x, f.name);
        for (const x of f.palettes) need('palettes', x, f.name);
        for (const x of f.chgroups || []) chgroup(x, f.name);
      }
    };
    const refs = (x, kind) => {
      if (usesExisting(kind, x)) return;
      for (const id of x.functions || []) fn(id, x.name);
      for (const id of x.fixtures || []) need('fixtures', id, x.name);
      for (const id of x.groups || []) group(id, x.name);
      for (const id of x.chgroups || []) chgroup(id, x.name);
    };
    for (const id of picked.plans) { const p = byId('plans', id); if (!p || usesExisting('plans', p)) continue; refs(p, 'plans'); for (const s of p.songs || []) need('songs', s, p.name); }
    for (const id of [...picked.songs, ...needed.songs.keys()]) { const s = byId('songs', id); if (s) refs(s, 'songs'); }
    for (const kind of ['layouts', 'audioTriggers']) for (const id of picked[kind]) { const x = byId(kind, id); if (x) refs(x, kind); }
    for (const id of picked.functions) fn(id, null);
    for (const id of picked.groups) group(id, null);
    for (const id of picked.channelGroups) chgroup(id, null);
    for (const k of DATA) for (const id of picked[k]) needed[k].delete(id);
  }

  // ---------------------------------------------------------------- Schritt 1: Baum
  const matches = (x) => !query || String(x.name ?? '').toLowerCase().includes(query) || String(x.type ?? '').toLowerCase().includes(query);
  function sectionItems(sec) {
    let items = list(sec.kind);
    if (sec.kind === 'functions') items = items.filter((f) => (sec.types ? sec.types.includes(f.type) : !KNOWN_TYPES.includes(f.type)) && (f.visible !== false || isOn('functions', f.id)));
    return items;
  }
  function label(kind, x) {
    if (kind === 'fixtures') return `<b translate="no">${esc(x.name)}</b> <small class="muted" translate="no">${esc(`${x.manufacturer || ''} ${x.model || ''}`.trim())}</small> <small class="muted">${t('U{u} · DMX {a}–{b}', { u: x.universe, a: x.address, b: x.address + x.channels - 1 })}</small>`
      + (!x.known ? ` <small class="bad">${t('Gerätetyp fehlt → „Generic“')}</small>` : '');
    if (kind === 'groups') return `<b translate="no">${esc(x.name)}</b> <small class="muted">${tn(x.fixtures.length, '1 Lampe', '{n} Lampen')}</small>`;
    if (kind === 'channelGroups') return `<b translate="no">${esc(x.name)}</b> <small class="muted">${tn(x.channels, '1 Kanal', '{n} Kanäle')}</small>`;
    if (kind === 'palettes') return `<b translate="no">${esc(x.name)}</b> <small class="muted">${esc(PALETTE_TYPES[x.type]?.label || x.type)}</small>`;
    if (kind === 'functions') return `<b translate="no">${esc(x.name)}</b> <small class="muted">${esc(TYPE_NAMES[x.type] || x.type)}${x.path ? ' · 📁 ' + esc(x.path) : ''}</small>`;
    if (kind === 'songs') return `<b translate="no">🎵 ${esc(x.name)}</b> <small class="muted">${tn(x.parts, '1 Teil', '{n} Teile')}</small>`;
    if (kind === 'layouts') return `<b translate="no">▦ ${esc(x.name)}</b> <small class="muted">${tn(x.pages, '1 Seite', '{n} Seiten')} · ${tn(x.items, '1 Element', '{n} Elemente')}</small>`;
    if (kind === 'plans') return `<b translate="no">${esc(x.name)}</b> <small class="muted">${tn(x.rows, '1 Zeile', '{n} Zeilen')}${x.songs?.length ? ' · ' + tn(x.songs.length, '1 Lied', '{n} Lieder') : ''}</small>`;
    if (kind === 'room') return `<b translate="no">${esc(x.name || x.id)}</b> <small class="muted" translate="no">${esc(x.type || '')}</small>`;
    if (kind === 'audioTriggers') {
      const f = byId('functions', x.functions[0]);
      return `<b>${x.bar === 0 ? t('Lautstärke') : t('Band {n}', { n: x.bar })}</b> → <span translate="no">${esc(f?.name || '?')}</span> <small class="muted">${x.action === 'fader' ? t('Helligkeit') : t('an/aus')}</small>`;
    }
    return esc(x.name);
  }
  function row(kind, x) {
    const auto = needed[kind].has(x.id) && !picked[kind].has(x.id);
    const clash = x.clash !== null && x.clash !== undefined;
    return `<li><label class="chk${auto ? ' auto' : ''}"><input type="checkbox" data-kind="${kind}" data-id="${esc(String(x.id))}"${isOn(kind, x.id) ? ' checked' : ''}${auto ? ' disabled' : ''}>
      <span>${label(kind, x)}</span>${auto ? ` <small class="warn">${t('gebraucht von „{name}“', { name: esc(needed[kind].get(x.id)) })}</small>` : ''}${clash && NAMED[kind] ? ` <small class="muted">${t('Name gibt es schon')}</small>` : ''}</label></li>`;
  }
  function renderTree() {
    computeNeeded();
    const open = new Set([...dlg.querySelectorAll('details.pmsec[open]')].map((d) => d.dataset.sec));
    const first = !dlg.querySelector('details.pmsec');
    const body = SECTIONS.map((sec) => {
      const all = sectionItems(sec);
      if (!all.length) return '';
      const vis = all.filter(matches);
      if (!vis.length) return '';
      const on = all.filter((x) => isOn(sec.kind, x.id)).length;
      const isOpen = query || open.has(sec.key) || (first && all.length <= 8) || on > 0;
      return `<details class="pmsec" data-sec="${sec.key}" data-ac="${sec.ac}"${isOpen ? ' open' : ''}><summary><b>${sec.title()}</b> <small class="muted" data-count>${on}/${all.length}</small>
        <span class="pmall"><button type="button" class="small" data-all="${sec.key}" aria-label="${t('alle: {kind}', { kind: sec.title() })}">${t('alle')}</button><button type="button" class="small" data-none="${sec.key}" aria-label="${t('keine: {kind}', { kind: sec.title() })}">${t('keine')}</button></span></summary>
        <ul>${vis.map((x) => row(sec.kind, x)).join('')}</ul></details>`;
    }).join('');
    $('[data-pv]').innerHTML = body || `<p class="muted">${query ? t('Nichts gefunden.') : t('Die Datei enthält nichts zum Übernehmen.')}</p>`;
    $('[data-pv]').hidden = false;
    updateSum();
  }
  const total = () => DATA.reduce((s, k) => s + picked[k].size + needed[k].size, 0);
  function updateSum() {
    const autoN = DATA.reduce((s, k) => s + needed[k].size, 0), n = total();
    $('[data-sum]').textContent = n ? tn(n, '1 Eintrag gewählt', '{n} Einträge gewählt') + (autoN ? ' ' + t('(davon {n} automatisch, weil gebraucht)', { n: autoN }) : '') : '';
    $('[data-next]').disabled = !n;
  }

  // ---------------------------------------------------------------- Schritt 2: Konflikte und Zusammenfassung
  const chosen = (kind) => [...picked[kind], ...needed[kind].keys()].map((id) => byId(kind, id)).filter(Boolean);
  function modeSelect(kind, x) {
    const opts = [['rename', t('umbenennen („{name} (2)“)', { name: esc(x.name) })]];
    if (kind !== 'functions' || x.clash.sameType) opts.push(['existing', t('vorhandenes benutzen')]);
    if ((kind === 'functions' && x.clash.replace) || ['songs', 'layouts', 'plans'].includes(kind)) opts.push(['replace', t('vorhandenes ersetzen')]);
    const cur = modeOf(kind, x.id);
    return `<select data-name="${kind}" data-id="${esc(String(x.id))}" aria-label="${t('„{name}“ gibt es schon', { name: esc(x.name) })}">${opts.map(([v, l]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  }
  const kindLabel = (kind, x) => (kind === 'functions' ? TYPE_NAMES[x.type] || x.type : { groups: t('Gruppe'), channelGroups: t('Kanalgruppe'), palettes: t('Palette'), songs: t('Lied'), layouts: t('Layout'), plans: t('Plan') }[kind]);
  function renderStep2() {
    computeNeeded();
    const clashes = Object.keys(NAMED).flatMap((kind) => chosen(kind).filter((x) => x.clash !== null && x.clash !== undefined).map((x) => [kind, x]));
    const fxs = chosen('fixtures');
    const fxRows = fxs.filter((f) => !f.free || f.candidates.length).map((f) => {
      const c = fxChoice.get(f.id) ?? 'next';
      const opts = [['next', f.free ? t('neu an der alten Adresse ({addr})', { addr: t('U{u} · DMX {a}', { u: f.universe, a: f.address }) }) : t('neu, nächste freie Adresse')],
        ['pool', t('neu, in den Vorrat (ohne Ausgang)')],
        ...f.candidates.map((x) => [String(x.id), t('vorhandene „{name}“ benutzen ({addr})', { name: esc(x.name), addr: t('U{u} · DMX {a}', { u: x.universe, a: x.address }) })])];
      return `<li><div class="sgirow"><span><b translate="no">${esc(f.name)}</b>${f.free ? '' : ` <small class="warn">${t('Adresse {addr} ist belegt', { addr: t('U{u} · DMX {a}', { u: f.universe, a: f.address }) })}</small>`}</span>
        <select data-fx="${f.id}" aria-label="${t('Lampe „{name}“', { name: esc(f.name) })}">${opts.map(([v, l]) => `<option value="${v}"${String(c) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></li>`;
    }).join('');
    const missing = (pv.definitions || []).filter((d) => !d.inLibrary);
    const usedTypes = new Set(fxs.map((f) => `${f.manufacturer}\n${f.model}`));
    const unknown = [...new Set(fxs.filter((f) => !f.known).map((f) => `${f.manufacturer || ''} ${f.model || ''}`.trim()))];
    const admin = api.can?.('admin') ?? true;   /* Gerätetypen auf dem Gerät speichern: nur Admins (Server prüft) */
    const defRows = (!admin && missing.length ? `<li class="muted small">${t('Gerätetypen aus der Datei auf dem Gerät speichern dürfen nur Admins')}</li>`
      + missing.map((d) => `<li><span translate="no">${esc(d.manufacturer)} ${esc(d.model)}</span> <small class="bad">${t('→ wird „Generic“')}</small></li>`).join('') : missing.map((d) => { const k = `${d.manufacturer}\n${d.model}`; return `<li><label class="chk"><input type="checkbox" data-def="${esc(k)}"${defs.has(k) ? ' checked' : ''}>
      <span>💾 <span translate="no">${esc(d.manufacturer)} ${esc(d.model)}</span></span>${usedTypes.has(k) && !defs.has(k) ? ` <small class="bad">${t('→ wird „Generic“')}</small>` : ''}</label></li>`; }).join(''))
      + unknown.map((n) => `<li><span translate="no">${esc(n)}</span> <small class="bad">${t('Gerätetyp fehlt → „Generic“')}</small></li>`).join('');

    // Zusammenfassung
    const count = (kind) => chosen(kind).length;
    const reuse = Object.keys(NAMED).reduce((s, k) => s + chosen(k).filter((x) => usesExisting(k, x)).length, 0);
    const repl = Object.keys(NAMED).reduce((s, k) => s + chosen(k).filter((x) => x.clash !== null && x.clash !== undefined && modeOf(k, x.id) === 'replace').length, 0);
    const fxExisting = fxs.filter((f) => /^\d+$/.test(String(fxChoice.get(f.id) ?? ''))).length, fxPool = fxs.filter((f) => fxChoice.get(f.id) === 'pool').length;
    const parts = [[count('fixtures'), '1 Lampe', '{n} Lampen'], [count('groups'), '1 Gruppe', '{n} Gruppen'], [count('channelGroups'), '1 Kanalgruppe', '{n} Kanalgruppen'],
      [count('functions'), '1 Funktion', '{n} Funktionen'], [count('palettes'), '1 Palette', '{n} Paletten'], [count('songs'), '1 Lied', '{n} Lieder'],
      [count('layouts'), '1 Layout', '{n} Layouts'], [count('plans'), '1 Plan', '{n} Pläne'], [count('room'), '1 Raum-Objekt', '{n} Raum-Objekte'],
      [count('audioTriggers'), '1 Regel für Licht nach Musik', '{n} Regeln für Licht nach Musik']].filter(([n]) => n).map(([n, a, b]) => tn(n, a, b));
    const sumItems = [t('Übernommen werden: {list}.', { list: parts.join(', ') }),
      fxExisting ? tn(fxExisting, '1 Lampe der Datei benutzt eine vorhandene Lampe.', '{n} Lampen der Datei benutzen vorhandene Lampen.') : '',
      fxPool ? tn(fxPool, '1 Lampe kommt in den Vorrat.', '{n} Lampen kommen in den Vorrat.') : '',
      reuse ? tn(reuse, '1 Eintrag benutzt den vorhandenen gleichen Namens.', '{n} Einträge benutzen den vorhandenen gleichen Namens.') : '',
      repl ? tn(repl, '1 vorhandener Eintrag wird ersetzt.', '{n} vorhandene Einträge werden ersetzt.') : ''].filter(Boolean);
    const warnItems = [repl || count('channelGroups') ? t('Ersetzte Funktionen und Kanalgruppen nimmt ☰ › Rückgängig nicht zurück – dafür gibt es nach dem Übernehmen „↶ Übernahme zurücknehmen“.') : '',
      EXTRA.some((k) => count(k)) ? t('Lieder, Layouts, Pläne, Raum und Licht nach Musik: zurücknehmen über „↶ Übernahme zurücknehmen“ direkt nach dem Übernehmen.') : ''].filter(Boolean);

    $('[data-step2]').innerHTML = `${clashes.length ? `<fieldset class="pmsec" data-ac="sys"><legend>${t('Gleiche Namen')}</legend>
        <div class="row wrap pmbulk"><span class="small">${t('Für alle:')}</span><button type="button" class="small" data-bulk="rename">${t('umbenennen')}</button><button type="button" class="small" data-bulk="existing">${t('vorhandenes benutzen')}</button><button type="button" class="small" data-bulk="replace">${t('ersetzen')}</button></div>
        <ul>${clashes.map(([kind, x]) => `<li><div class="sgirow"><span><b translate="no">${esc(x.name)}</b> <small class="muted">${esc(kindLabel(kind, x))}</small></span>${modeSelect(kind, x)}</div></li>`).join('')}</ul></fieldset>` : ''}
      ${fxRows ? `<fieldset class="pmsec" data-ac="room"><legend>${t('Lampen und Adressen')}</legend><ul>${fxRows}</ul></fieldset>` : ''}
      ${defRows ? `<fieldset class="pmsec" data-ac="room"><legend>${t('Gerätetypen aus der Datei')}</legend><p class="muted small">${t('Angehakte Gerätetypen werden auf diesem Gerät gespeichert (für alle Projekte).')}</p><ul>${defRows}</ul></fieldset>` : ''}
      <fieldset class="pmsec pmsum" data-ac="play"><legend>${t('Zusammenfassung')}</legend><ul>${sumItems.map((s) => `<li>${esc(s)}</li>`).join('')}${warnItems.map((s) => `<li class="warn small">${esc(s)}</li>`).join('')}</ul></fieldset>`;
    $('[data-step2]').hidden = false;
    $('[data-sum]').textContent = '';
  }

  function step(n) {
    $('[data-pv]').hidden = n !== 1; $('[data-head]').hidden = n !== 1;
    $('[data-step2]').hidden = n !== 2; $('[data-res]').hidden = n !== 3;
    $('[data-next]').hidden = n !== 1; $('[data-back]').hidden = n !== 2; $('[data-go]').hidden = n !== 2; $('[data-revert]').hidden = n !== 3;
    $('[data-intro]').hidden = n !== 1;
    if (n === 1) renderTree();
    if (n === 2) { renderStep2(); $('[data-go]').disabled = false; }
    dlg.querySelector('[data-step2], [data-pv]')?.scrollTo?.(0, 0);
  }

  async function load(file) {
    if (!file) return;
    if (file.size > MAX_UPLOAD) { banner(t('„{name}“ ist zu groß (höchstens 3,5 MB).', { name: file.name }), 'bad'); return; }
    zone.classList.add('busy'); $('[data-droptitle]').textContent = t('Wird gelesen …');
    try {
      xml = await file.text(); fileName = file.name;
      pv = await api.call('project.merge.preview', { xml });
      picked = Object.fromEntries(DATA.map((k) => [k, new Set()]));
      index = Object.fromEntries(DATA.map((k) => [k, new Map(list(k).map((x) => [x.id, x]))]));
      names = {}; query = ''; $('[data-q]').value = ''; last = null;
      // Vorschlag: gleiche Lampe (Name, Typ, Modus) weiterbenutzen; fehlende Gerätetypen aus der Datei speichern
      fxChoice = new Map(pv.fixtures.filter((f) => f.match !== null && f.match !== undefined && f.candidates.some((c) => c.id === f.match)).map((f) => [f.id, f.match]));
      defs = new Set((pv.definitions || []).filter((d) => !d.inLibrary).map((d) => `${d.manufacturer}\n${d.model}`));
      for (const n of pv.notes || []) banner(tServer(n), 'bad');
      zone.hidden = true; $('[data-fname]').textContent = fileName;
      step(1);
    } catch (err) { banner(t('Projekt lesen: {error}', { error: tServer(err.message) }), 'bad'); }
    finally { zone.classList.remove('busy'); $('[data-droptitle]').textContent = t('Datei hierher ziehen'); }
  }

  async function merge() {
    computeNeeded();
    const ids = (k) => [...new Set([...picked[k], ...needed[k].keys()])];
    const params = { xml, extra: {}, names, fixtureMap: {}, addressing: {}, installDefinitions: (api.can?.('admin') ?? true) ? [...defs] : false };
    for (const k of ['fixtures', 'groups', 'channelGroups', 'palettes', 'functions']) params[k] = ids(k);
    for (const k of EXTRA) params.extra[k] = ids(k);
    for (const [id, c] of fxChoice) { if (c === 'pool') params.addressing[id] = 'pool'; else if (typeof c === 'number') params.fixtureMap[id] = c; }
    $('[data-go]').disabled = true;
    try {
      const r = await api.call('project.merge', params);
      last = r;
      const kindName = { fixtures: t('Lampe'), groups: t('Gruppe'), channelGroups: t('Kanalgruppe'), palettes: t('Palette'), functions: t('Funktion'),
        songs: t('Lied'), layouts: t('Layout'), plans: t('Plan'), room: t('Raum-Objekt'), audioTriggers: t('Licht nach Musik') };
      const line = (k, x) => {
        if (x.mode === 'replace') return `<li class="warn">${t('↻ {kind} „{name}“ ersetzt', { kind: kindName[k], name: esc(x.name) })}</li>`;
        if (x.reused || x.mode === 'existing') return `<li class="muted">${t('• {kind} „{from}“ → vorhandene „{to}“', { kind: kindName[k], from: esc(nameOf(k, x.from)), to: esc(x.name) })}</li>`;
        return `<li class="ok">${t('✓ {kind} „{name}“', { kind: kindName[k], name: esc(x.name || nameOf(k, x.from)) })}${k === 'fixtures' ? ` <small class="muted">${x.pool ? t('im Vorrat') : t('U{u} · DMX {a}', { u: x.universe, a: x.address })}</small>` : ''}</li>`;
      };
      const notes = [...(r.installedDefinitions || []).map((d) => t('Gerätetyp „{name}“ auf dem Gerät gespeichert', { name: d })), ...(r.modeNotes || []), ...(r.notes || [])];
      const rows = [...['fixtures', 'groups', 'channelGroups', 'palettes', 'functions'].flatMap((k) => (r[k] || []).map((x) => line(k, x))),
        ...EXTRA.flatMap((k) => (r.extra?.[k] || []).map((x) => line(k, x)))];
      const created = (k) => (r[k] || []).filter((x) => !x.reused && !x.mode).length + (r.extra?.[k] || []).filter((x) => x.mode === 'new').length;
      const made = [[created('fixtures'), '1 Lampe', '{n} Lampen'], [created('functions'), '1 Funktion', '{n} Funktionen'], [created('songs'), '1 Lied', '{n} Lieder'],
        [created('layouts'), '1 Layout', '{n} Layouts'], [created('plans'), '1 Plan', '{n} Pläne']].filter(([n]) => n).map(([n, a, b]) => tn(n, a, b));
      const sum = made.length ? t('Übernommen: {list}.', { list: made.join(', ') }) : t('Übernommen.');
      $('[data-res]').innerHTML = `<li><b>${esc(sum)}</b></li>` + notes.map((n) => `<li class="warn">${esc(tServer(n))}</li>`).join('') + rows.join('');
      $('[data-revert]').disabled = !r.undoable && !Object.keys(r.extraBefore || {}).length;
      step(3);
      banner(sum, '', 8000);
    } catch (err) { banner(t('Übernehmen: {error}', { error: tServer(err.message) }), 'bad'); $('[data-go]').disabled = false; }
  }

  /** Übernahme zurücknehmen: Rückgängig-Schritt von QLC+ und alter Stand der LightDeck-Daten */
  async function revert() {
    if (!last) return;
    if (!(await uiConfirm(t('Die gerade übernommenen Teile wieder entfernen?'), { danger: true, ok: t('Zurücknehmen') }))) return;
    $('[data-revert]').disabled = true;
    const problems = [];
    try {
      // genau den Schritt dieser Übernahme (undoGroup); hat seitdem jemand etwas geändert, lehnt der Server ab (nichts geändert)
      if (last.undoable) {
        try { await api.call('project.undo', last.undoGroup ? { group: last.undoGroup } : {}); }
        catch (e) {
          if (e.code !== 'conflict') throw e;
          banner(t('Übernahme nicht zurückgenommen: seitdem wurde etwas anderes geändert (auch auf einem anderen Gerät). Bitte von Hand entfernen oder über ☰ › Rückgängig.'), 'bad', 10000);
          $('[data-revert]').disabled = false;
          return;
        }
      }
      for (const [key, value] of Object.entries(last.extraBefore || {})) {
        try { await api.call('project.extra.set', { key, value, ifRev: last.extraRevs?.[key] }); }
        catch (e) { problems.push(e.code === 'conflict' ? t('„{key}“ wurde inzwischen geändert – nicht zurückgesetzt', { key }) : e.message); }
      }
      last = null;
      banner(problems.length ? problems.join(' · ') : t('Übernahme zurückgenommen.'), problems.length ? 'bad' : '', 6000);
      $('[data-res]').insertAdjacentHTML('afterbegin', `<li><b>${esc(t('Übernahme zurückgenommen.'))}</b></li>`);
    } catch (err) { banner(tServer(err.message), 'bad'); }
  }

  const sectionOf = (key) => SECTIONS.find((s) => s.key === key);
  dlg.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.kind) {
      const kind = el.dataset.kind, raw = el.dataset.id, id = ['fixtures', 'groups', 'channelGroups', 'palettes', 'functions'].includes(kind) ? Number(raw) : raw;
      el.checked ? picked[kind].add(id) : picked[kind].delete(id);
      renderTree(); return;
    }
    if (el.dataset.name) { const kind = el.dataset.name, id = NAMED[kind] && ['songs', 'layouts', 'plans'].includes(kind) ? el.dataset.id : Number(el.dataset.id); setMode(kind, id, el.value); renderStep2(); return; }
    if (el.dataset.fx) { fxChoice.set(Number(el.dataset.fx), /^\d+$/.test(el.value) ? Number(el.value) : el.value); renderStep2(); return; }
    if (el.dataset.def !== undefined) { el.checked ? defs.add(el.dataset.def) : defs.delete(el.dataset.def); renderStep2(); }
  });
  $('[data-q]').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderTree(); });
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (e.target.closest('[data-close]') || e.target === dlg) { dlg.close(); return; }
    if (!b) { if (e.target.closest('[data-drop]')) $('#pmFile').click(); return; }
    if (b.matches('[data-pick-file]')) { $('#pmFile').click(); return; }
    if (b.matches('[data-next]')) { step(2); return; }
    if (b.matches('[data-back]')) { step(1); return; }
    if (b.matches('[data-go]')) { merge(); return; }
    if (b.matches('[data-revert]')) { revert(); return; }
    if (b.dataset.all || b.dataset.none) {
      e.preventDefault();   /* liegt in <summary>: nicht auf-/zuklappen */
      const sec = sectionOf(b.dataset.all || b.dataset.none);
      for (const x of sectionItems(sec).filter(matches)) b.dataset.all ? picked[sec.kind].add(x.id) : picked[sec.kind].delete(x.id);
      renderTree(); return;
    }
    if (b.dataset.bulk) {
      for (const kind of Object.keys(NAMED)) for (const x of chosen(kind).filter((y) => y.clash !== null && y.clash !== undefined)) {
        const m = b.dataset.bulk;
        const ok = m === 'rename' || (m === 'existing' && (kind !== 'functions' || x.clash.sameType)) || (m === 'replace' && (kind === 'functions' ? x.clash.replace : ['songs', 'layouts', 'plans'].includes(kind)));
        if (ok) setMode(kind, x.id, m);
      }
      renderStep2();
    }
  });
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#pmFile').click(); } });
  $('#pmFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; load(f); });
  for (const ev of ['dragenter', 'dragover']) dlg.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); });
  for (const ev of ['dragleave', 'dragend']) dlg.addEventListener(ev, (e) => { if (!dlg.contains(e.relatedTarget)) zone.classList.remove('over'); });
  dlg.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); if (!zone.hidden) load(e.dataTransfer?.files?.[0]); });

  function open() {
    xml = ''; pv = null; last = null; zone.hidden = false;
    for (const s of ['[data-pv]', '[data-step2]', '[data-res]']) $(s).innerHTML = '';
    for (const s of ['[data-pv]', '[data-step2]', '[data-res]', '[data-head]', '[data-next]', '[data-back]', '[data-go]', '[data-revert]']) $(s).hidden = true;
    $('[data-intro]').hidden = false; $('[data-sum]').textContent = '';
    dlg.showModal();
  }
  return { open };
}
