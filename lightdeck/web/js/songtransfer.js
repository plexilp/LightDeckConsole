// LightDeck Console – Einrichten › Lieder: einzelne Lieder exportieren und in ein anderes Projekt/Gerät importieren.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Datei „<Titel>.ldcsong“ (JSON, UTF-8):
//   { format: "ldcsong", version: 1, app: "LightDeck Console", exported: ISO-Zeit,
//     songs: [Lied-Einträge wie im Projekt-Schlüssel "songs", mit den IDs des Ursprungsprojekts],
//     qxw: QLC+-Projekt (.qxw) nur mit dem, was die Lieder brauchen – Funktionen (Basis, Teil-Szenen, Kollektionen, Effekte,
//          Lied-Ablauf) samt Unterfunktionen, Lampen, Gruppen, Paletten und eigenen Gerätetypen (<LightDeckFixtureDefs>) }
// Export: project.export.subset. Import: project.merge.preview → Dialog (Lampen zuordnen oder neu anlegen, Gerätetypen,
// gleiche Titel) → project.merge (ein Rückgängig-Schritt) → IDs der Lied-Einträge über die Zuordnung umschreiben.
// Gleiche Funktionen weiterbenutzen (reuseFunctions): gibt es eine Funktion im Projekt schon gleich (Art, Name, Inhalt nach der
// Lampen-Zuordnung, z. B. beim erneuten Import ins selbe Projekt), wird sie benutzt statt „ (2)“ – die Vorschau zeigt das je Funktion.
// Teil-Szenen, Kollektionen und Lied-Ablauf gehören einem Lied: sie werden nur beim „vorhandenes Lied ersetzen“ weiterbenutzt (und dann
// nicht mit dem alten Lied gelöscht), nie die eines anderen Lieds im Projekt (reuseAvoid).
import { t, tn, tServer } from './i18n.js';
import { TYPE_NAMES } from './functions.js';

const MAX_UPLOAD = 3.5 * 1024 * 1024;   // wie projects.js (Grenze je WebSocket-Nachricht)
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isId = (x) => x !== null && x !== undefined;

/** Funktionen, Gruppen und Lampen, die Lieder benutzen */
export function songRefs(list) {
  const functions = new Set(), groups = new Set(), fixtures = new Set();
  for (const s of list) {
    for (const id of [s.base, s.chaser]) if (isId(id)) functions.add(id);
    for (const p of s.parts || []) {
      for (const id of [p.scene, p.coll, ...(p.effects || [])]) if (isId(id)) functions.add(id);
      for (const c of [...(p.changes?.colors || []), ...(p.changes?.energies || []), ...(p.changes?.chans || [])]) {
        if (isId(c.group)) groups.add(c.group);
        for (const id of c.fixtures || []) fixtures.add(id);
      }
    }
  }
  return { functions: [...functions], groups: [...groups], fixtures: [...fixtures] };
}

/** Funktionen, die einem Lied gehören (Lied-Ablauf, Teil-Szenen, Kollektionen) */
export const songOwnIds = (s) => [s.chaser, ...(s.parts || []).flatMap((p) => [p.scene, p.coll])].filter(isId);

/** Lied-Eintrag aus der Datei auf die neuen IDs umschreiben (Zuordnungen aus project.merge) */
export function remapSong(s, maps, title) {
  const fn = (id) => (isId(id) ? maps.functions.get(id) ?? null : null);
  const out = JSON.parse(JSON.stringify(s));
  out.id = uid('s'); out.title = title;
  out.base = fn(s.base); out.chaser = fn(s.chaser);
  for (const p of out.parts || []) {
    p.scene = fn(p.scene); p.coll = fn(p.coll);
    p.effects = (p.effects || []).map(fn).filter(isId);
    p.changes ||= {};
    // Ziele (Gruppe oder Lampen) von Farben, Energie und Kanälen; Kanäle zählen über die Kanalart, nicht die Kanalnummer
    for (const k of ['colors', 'energies', 'chans']) {
      if (!Array.isArray(p.changes[k])) continue;
      p.changes[k] = p.changes[k].map((c) => {
        if (isId(c.group)) { const g = maps.groups.get(c.group); return isId(g) ? { ...c, group: g } : null; }
        const fx = (c.fixtures || []).map((id) => maps.fixtures.get(id)).filter(isId);
        return fx.length ? { ...c, fixtures: fx } : null;
      }).filter(Boolean);
    }
  }
  out.order = (out.order || []).filter((pid) => out.parts.some((p) => p.id === pid));
  return out;
}

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'Lied';
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Inhalt einer .ldcsong-Datei (auch für die Lieder-Bibliothek auf dem Gerät, songlibrary.js) */
export async function buildSongFile(api, list) {
  const r = await api.call('project.export.subset', songRefs(list));
  return { format: 'ldcsong', version: 1, app: 'LightDeck Console', exported: new Date().toISOString(), songs: list, qxw: r.xml };
}

/** Lieder als .ldcsong herunterladen */
export async function exportSongs(api, list) {
  if (!list.length) return null;
  const data = await buildSongFile(api, list);
  const name = list.length === 1 ? `${safeName(list[0].title)}.ldcsong` : `${t('Lieder')}-${new Date().toISOString().slice(0, 10)}.ldcsong`;
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), name);
  return name;
}

/**
 * Dialog „Lied importieren“.
 * @param {{api, esc, banner}} ctx
 * @param {{ songs: () => object[], add: (entries: object[], replaceIds: string[]) => Promise<void> }} host
 */
export function mountSongImport(ctx, host) {
  const { api, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgSongImport'; dlg.className = 'impdef pmerge sgimp';
  dlg.innerHTML = `<h2>⬆ ${t('Lied importieren')}</h2>
    <p class="muted small">${t('Lieder aus einer .ldcsong-Datei (von „⬇ Exportieren“) übernehmen – mit Basis, Teil-Szenen, Effekten, Lampen und Gruppen. Vor dem Übernehmen wird gezeigt, was neu dazukommt.')}</p>
    <div class="dropzone" data-drop tabindex="0" role="button" aria-label="${t('Datei hierher ziehen oder antippen zum Auswählen')}">
      <b data-droptitle>${t('Datei hierher ziehen')}</b><span class="muted small">${t('oder')}</span><button type="button" class="primary" data-pick-file>${t('📂 Datei auswählen …')}</button>
      <span class="muted small">${t('.ldcsong – Lied-Export von einem anderen Gerät oder Projekt')}</span></div>
    <input type="file" id="sgImpFile" accept=".ldcsong,application/json" hidden>
    <div data-pv hidden></div>
    <ul class="impres" data-res hidden></ul>
    <div class="row end"><span class="muted small grow" data-sum></span><button type="button" class="primary" data-go hidden>${t('Importieren')}</button><button type="button" data-close>${t('Abbrechen')}</button></div>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  const zone = $('[data-drop]');

  let file = null, pv = null, fileName = '';
  /** Entscheidungen: Lampe der Datei → 'new' | ID einer vorhandenen Lampe; Lied-Index → 'new' | 'replace'; Gerätetypen installieren */
  let fxChoice = new Map(), songChoice = new Map(), installDefs = true;
  /** Funktion der Datei → vorhandene Funktion, die stattdessen benutzt wird (aus der Vorschau mit reuseFunctions) */
  let reuse = new Map(), reuseSeq = 0;
  const fxType = (f) => `${f.manufacturer || ''} ${f.model || ''}`.trim() + (f.mode ? ` · ${f.mode}` : '');
  const counts = (songs, fn, fx) => [tn(songs, '1 Lied', '{n} Lieder'), tn(fn, '1 Funktion', '{n} Funktionen'), tn(fx, '1 neue Lampe', '{n} neue Lampen')].join(', ');
  const addr = (u, a) => t('U{u} · DMX {a}', { u, a });
  const existing = (title) => host.songs().find((s) => s.title.trim().toLowerCase() === String(title).trim().toLowerCase());
  function freeTitle(title, extra = []) {
    const taken = new Set([...host.songs().map((s) => s.title), ...extra]);
    if (!taken.has(title)) return title;
    for (let i = 2; ; i++) { const n = `${title.slice(0, 110)} (${i})`; if (!taken.has(n)) return n; }
  }

  const fixtureMapNow = () => { const m = {}; for (const [id, c] of fxChoice) if (c !== 'new') m[id] = c; return m; };
  /** was weiterbenutzt werden darf: alles außer den Funktionen von Liedern, die neu dazukommen; nie Funktionen anderer Lieder im Projekt */
  function reuseParams() {
    const replaced = new Set(), notAllowed = new Set();
    file.songs.forEach((s, i) => {
      const old = existing(s.title);
      if (old && songChoice.get(i) === 'replace') replaced.add(old.id); else songOwnIds(s).forEach((id) => notAllowed.add(id));
    });
    return { reuseFunctions: pv.functions.map((f) => f.id).filter((id) => !notAllowed.has(id)),
      reuseAvoid: host.songs().filter((s) => !replaced.has(s.id)).flatMap(songOwnIds) };
  }
  /** Vorschau mit der aktuellen Lampen-Zuordnung: welche Funktionen gibt es schon gleich? */
  async function refreshReuse() {
    const n = ++reuseSeq;
    try {
      const r = await api.call('project.merge.preview', { xml: file.qxw, fixtureMap: fixtureMapNow(), reuseGroups: true, ...reuseParams() });
      if (n !== reuseSeq) return;
      reuse = new Map(r.functions.filter((f) => isId(f.reuse)).map((f) => [f.id, f.reuse]));
    } catch { if (n === reuseSeq) reuse = new Map(); }
    if (n === reuseSeq && file) render();
  }

  function render() {
    const songs = file.songs;
    const songBody = songs.map((s, i) => {
      const clash = existing(s.title);
      return `<li><div class="sgirow"><span><b translate="no">🎵 ${esc(s.title)}</b> <small class="muted">${tn((s.parts || []).length, '1 Teil', '{n} Teile')}</small></span>
        ${clash ? `<label class="sgisel"><small class="warn">${t('Titel gibt es hier schon')}</small><select data-song="${i}" aria-label="${t('Titel gibt es hier schon')}">
          <option value="new"${songChoice.get(i) !== 'replace' ? ' selected' : ''}>${t('als „{name}“ dazunehmen', { name: esc(freeTitle(s.title)) })}</option>
          <option value="replace"${songChoice.get(i) === 'replace' ? ' selected' : ''}>${t('vorhandenes Lied ersetzen')}</option></select></label>` : ''}</div></li>`;
    }).join('');
    const fnBody = pv.functions.filter((f) => f.visible !== false).map((f) => `<li class="sgifn" data-fn="${f.id}"><span translate="no">${esc(f.name)}</span> <small class="muted">${esc(TYPE_NAMES[f.type] || f.type)}</small>${reuse.has(f.id) ? ` <small class="ok" data-reuse>${t('vorhanden – wird benutzt')}</small>` : ''}</li>`).join('');
    const fxBody = pv.fixtures.map((f) => {
      const c = fxChoice.get(f.id);
      const state = c === 'new'
        ? `<small class="warn">${t('wird neu angelegt')} – ${f.free ? addr(f.universe, f.address) : t('{addr} ist belegt → nächste freie Adresse', { addr: addr(f.universe, f.address) })}</small>`
        : `<small class="ok">${t('vorhandene Lampe wird benutzt')}</small>`;
      const opts = [...f.candidates.map((x) => `<option value="${x.id}"${c === x.id ? ' selected' : ''}>${t('↺ vorhandene „{name}“ ({addr})', { name: esc(x.name), addr: addr(x.universe, x.address) })}</option>`),
        `<option value="new"${c === 'new' ? ' selected' : ''}>${t('＋ neu anlegen')}</option>`].join('');
      return `<li><div class="sgirow"><span><b translate="no">${esc(f.name)}</b> <small class="muted" translate="no">${esc(fxType(f))}</small><br>${state}</span>
        ${f.candidates.length ? `<select data-fx="${f.id}" aria-label="${t('Lampe „{name}“', { name: esc(f.name) })}">${opts}</select>` : ''}</div></li>`;
    }).join('');
    const missing = new Map();
    for (const f of pv.fixtures) if (!f.inLibrary) missing.set(fxType(f), f);
    const embedded = [...missing.values()].filter((f) => f.embedded), unknown = [...missing.values()].filter((f) => !f.embedded);
    const defBody = (embedded.length ? `<label class="chk"><input type="checkbox" data-install${installDefs ? ' checked' : ''}> ${t('Fehlende Gerätetypen aus der Datei in die Bibliothek übernehmen')}</label>
        <ul>${embedded.map((f) => `<li><span translate="no">${esc(fxType(f))}</span>${installDefs ? '' : ` <small class="bad">${t('→ wird „Generic“')}</small>`}</li>`).join('')}</ul>` : '')
      + (unknown.length ? `<ul>${unknown.map((f) => `<li><span translate="no">${esc(fxType(f))}</span> <small class="bad">${t('Gerätetyp fehlt → „Generic“')}</small></li>`).join('')}</ul>` : '');
    $('[data-pv]').innerHTML = `<div class="row sgifile"><b class="grow" translate="no">${esc(fileName)}</b><button type="button" data-pick-file>${t('📂 andere Datei …')}</button></div>
      <fieldset class="pmsec"><legend>${t('Lieder')}</legend><ul>${songBody}</ul></fieldset>
      ${pv.fixtures.length ? `<fieldset class="pmsec" data-sec="fixtures"><legend>${t('Lampen')}</legend><p class="muted small">${t('Je Lampe: eine vorhandene Lampe gleichen Typs benutzen oder neu anlegen.')}</p><ul>${fxBody}</ul></fieldset>` : ''}
      ${missing.size ? `<fieldset class="pmsec"><legend>${t('Gerätetypen')}</legend>${defBody}</fieldset>` : ''}
      ${pv.groups.length ? `<fieldset class="pmsec"><legend>${t('Gruppen')}</legend><ul>${pv.groups.map((g) => `<li translate="no">${esc(g.name)} <small class="muted">${tn(g.fixtures.length, '1 Lampe', '{n} Lampen')}</small></li>`).join('')}</ul></fieldset>` : ''}
      <fieldset class="pmsec"><legend>${t('Szenen und Effekte')}</legend><ul class="sgifns">${fnBody}</ul></fieldset>`;
    $('[data-pv]').hidden = false;
    const nNew = pv.fixtures.filter((f) => fxChoice.get(f.id) === 'new').length;
    $('[data-sum]').textContent = t('Wird angelegt: {list}', { list: counts(songs.length, pv.functions.length - reuse.size, nNew) })
      + (pv.fixtures.length - nNew ? ' ' + tn(pv.fixtures.length - nNew, '(1 vorhandene Lampe benutzt)', '({n} vorhandene Lampen benutzt)') : '')
      + (reuse.size ? ' ' + tn(reuse.size, '(1 vorhandene Funktion benutzt)', '({n} vorhandene Funktionen benutzt)') : '');
    zone.hidden = true;
    $('[data-go]').hidden = false; $('[data-go]').disabled = false;
  }

  async function load(f, given = null) {
    if (!f && !given) return;
    if (f && f.size > MAX_UPLOAD) { banner(t('„{name}“ ist zu groß (höchstens 3,5 MB).', { name: f.name }), 'bad'); return; }
    zone.classList.add('busy'); $('[data-droptitle]').textContent = t('Wird gelesen …');
    try {
      let data = given?.data ?? null;
      if (f) try { data = JSON.parse(await f.text()); } catch { /* unten gemeldet */ }
      if (!data || data.format !== 'ldcsong' || !Array.isArray(data.songs) || !data.songs.length || typeof data.qxw !== 'string') throw new Error(t('Keine Lied-Datei (.ldcsong)'));
      if (data.version > 1) throw new Error(t('Die Datei stammt aus einer neueren Fassung – bitte LightDeck Console aktualisieren.'));
      file = data; fileName = f ? f.name : given.name;
      pv = await api.call('project.merge.preview', { xml: data.qxw });
      // Vorschlag: gleiche Lampe (Name, Typ, Modus) weiterbenutzen, sonst neu anlegen
      fxChoice = new Map(pv.fixtures.map((x) => [x.id, x.match !== null && x.match !== undefined && x.candidates.some((c) => c.id === x.match) ? x.match : 'new']));
      songChoice = new Map(); installDefs = true; reuse = new Map();
      $('[data-res]').hidden = true;
      render();
      await refreshReuse();
    } catch (err) { banner(t('Lied lesen: {error}', { error: tServer(err.message) }), 'bad'); }
    finally { zone.classList.remove('busy'); $('[data-droptitle]').textContent = t('Datei hierher ziehen'); }
  }

  async function run() {
    $('[data-go]').disabled = true;
    try {
      const fixtureMap = {};
      for (const [id, c] of fxChoice) if (c !== 'new') fixtureMap[id] = c;
      const r = await api.call('project.merge', {
        xml: file.qxw, functions: pv.functions.map((f) => f.id), groups: pv.groups.map((g) => g.id), fixtures: pv.fixtures.map((f) => f.id),
        palettes: pv.palettes.map((p) => p.id), fixtureMap, reuseGroups: true, installDefinitions: installDefs, ...reuseParams(),
      });
      const toMap = (list) => new Map(list.map((x) => [x.from, x.to]));
      const maps = { functions: toMap(r.functions), groups: toMap(r.groups), fixtures: toMap(r.fixtures) };
      const replaceIds = [], titles = [], entries = [];
      file.songs.forEach((s, i) => {
        const old = existing(s.title);
        let title = s.title;
        if (old && songChoice.get(i) === 'replace') replaceIds.push(old.id);
        else title = freeTitle(s.title, titles);
        titles.push(title);
        entries.push(remapSong(s, maps, title));
      });
      await host.add(entries, replaceIds);
      const notes = [...(r.installedDefinitions || []).map((d) => t('Gerätetyp „{name}“ in die Bibliothek übernommen', { name: d })), ...(r.modeNotes || []), ...(r.notes || [])];
      const newFx = r.fixtures.filter((x) => !x.reused), newFn = r.functions.filter((x) => !x.reused);
      const ul = $('[data-res]');
      const sum = t('Importiert: {list}.', { list: counts(entries.length, newFn.length, newFx.length) }) + ' '
        + t('Lampen und Funktionen rückgängig über ☰ › Rückgängig.');
      ul.innerHTML = `<li><b>${esc(sum)}</b></li>` + entries.map((s) => `<li class="ok">✓ 🎵 ${esc(s.title)}</li>`).join('')
        + notes.map((n) => `<li class="warn">${esc(tServer(n))}</li>`).join('')
        + newFx.map((x) => `<li class="ok">${t('✓ Lampe „{name}“', { name: esc(x.name) })} <small class="muted">${addr(x.universe, x.address)}</small></li>`).join('');
      ul.hidden = false;
      $('[data-pv]').hidden = true; $('[data-go]').hidden = true; $('[data-sum]').textContent = '';
      $('[data-close]').textContent = t('Schließen');
      banner(sum, '', 8000);
    } catch (err) { banner(t('Importieren: {error}', { error: tServer(err.message) }), 'bad'); $('[data-go]').disabled = false; }
  }

  dlg.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-install]')) { installDefs = el.checked; render(); return; }
    if (el.dataset.fx) { fxChoice.set(Number(el.dataset.fx), el.value === 'new' ? 'new' : Number(el.value)); render(); refreshReuse(); return; }
    if (el.dataset.song) { songChoice.set(Number(el.dataset.song), el.value); render(); refreshReuse(); }
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === dlg) { dlg.close(); return; }
    if (e.target.closest('[data-go]')) { run(); return; }
    if (e.target.closest('[data-pick-file]') || e.target.closest('[data-drop]')) $('#sgImpFile').click();
  });
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#sgImpFile').click(); } });
  $('#sgImpFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; load(f); });
  for (const ev of ['dragenter', 'dragover']) dlg.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); });
  for (const ev of ['dragleave', 'dragend']) dlg.addEventListener(ev, (e) => { if (!dlg.contains(e.relatedTarget)) zone.classList.remove('over'); });
  dlg.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); load(e.dataTransfer?.files?.[0]); });

  function reset() {
    file = null; pv = null; zone.hidden = false;
    $('[data-pv]').hidden = true; $('[data-res]').hidden = true; $('[data-go]').hidden = true; $('[data-sum]').textContent = '';
    $('[data-close]').textContent = t('Abbrechen');
  }
  return {
    open() { reset(); dlg.showModal(); },
    /** Lied aus der Bibliothek auf dem Gerät (songlibrary.js): gleicher Dialog, ohne Datei */
    async openData(data, name) { reset(); zone.hidden = true; dlg.showModal(); await load(null, { data, name: `📚 ${name}` }); if (!file) zone.hidden = false; },
  };
}
