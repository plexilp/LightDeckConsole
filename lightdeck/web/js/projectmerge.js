// LightDeck Console – Projekte › „Aus anderem Projekt übernehmen“: Lampen, Gruppen, Funktionen und Paletten aus einer
// anderen .qxw ins laufende Projekt holen (statt es zu ersetzen).
// Neue Datei für LightDeck Console (Apache-2.0). API: project.merge.preview, project.merge (Techniker).
import { t, tn, tServer } from './i18n.js';
import { TYPE_NAMES } from './functions.js';
import { PALETTE_TYPES } from './palettes.js';

const MAX_UPLOAD = 3.5 * 1024 * 1024;   // wie projects.js (Grenze je WebSocket-Nachricht)
const KINDS = ['fixtures', 'groups', 'functions', 'palettes'];

/**
 * @param {{api, esc, banner}} ctx
 * @returns {{ open: () => void }}
 */
export function mountProjectMerge(ctx) {
  const { api, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgMerge'; dlg.className = 'impdef pmerge';
  dlg.innerHTML = `<h2>${t('⊕ Aus anderem Projekt übernehmen')}</h2>
    <p class="muted small">${t('Lampen, Gruppen, Funktionen und Paletten aus einer anderen Projektdatei (.qxw) zum laufenden Projekt dazunehmen. Das laufende Projekt bleibt, nichts wird überschrieben.')}</p>
    <div class="dropzone" data-drop tabindex="0" role="button" aria-label="${t('Datei hierher ziehen oder antippen zum Auswählen')}">
      <b data-droptitle>${t('Datei hierher ziehen')}</b><span class="muted small">${t('oder')}</span><button type="button" class="primary" data-pick-file>${t('📂 Datei auswählen …')}</button>
      <span class="muted small">${t('.qxw – z. B. von „⬇ Als .qxw herunterladen“ auf einem anderen Gerät')}</span></div>
    <input type="file" id="pmFile" accept=".qxw,application/xml,text/xml" hidden>
    <div data-pv hidden></div>
    <ul class="impres" data-res hidden></ul>
    <div class="row end"><span class="muted small grow" data-sum></span><button type="button" class="primary" data-go hidden>${t('Übernehmen')}</button><button type="button" data-close>${t('Schließen')}</button></div>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  const zone = $('[data-drop]');

  let xml = '', fileName = '', pv = null;
  /** von Hand angehakt (je Art eine Menge IDs) */
  let picked = {};
  /** wird von angehakten Funktionen/Gruppen gebraucht (automatisch dabei) */
  let needed = {};

  const byId = (kind, id) => pv[kind].find((x) => x.id === id);

  /** Was die angehakten Funktionen und Gruppen brauchen – wie der Server (project.merge) es ergänzt */
  function computeNeeded() {
    needed = Object.fromEntries(KINDS.map((k) => [k, new Set()]));
    const seen = new Set();
    const visit = (id) => {
      if (seen.has(id)) return; seen.add(id);
      const f = byId('functions', id); if (!f) return;
      if (!picked.functions.has(id)) needed.functions.add(id);
      for (const x of f.uses) visit(x);
      for (const x of f.fixtures) needed.fixtures.add(x);
      for (const x of f.groups) needed.groups.add(x);
      for (const x of f.palettes) needed.palettes.add(x);
    };
    for (const id of picked.functions) visit(id);
    for (const gid of new Set([...picked.groups, ...needed.groups])) for (const x of byId('groups', gid)?.fixtures || []) needed.fixtures.add(x);
    for (const k of KINDS) for (const id of picked[k]) needed[k].delete(id);
  }
  const isOn = (kind, id) => picked[kind].has(id) || needed[kind].has(id);

  function item(kind, x, label, extra = '') {
    const auto = needed[kind].has(x.id) && !picked[kind].has(x.id);
    return `<li><label class="chk${auto ? ' auto' : ''}"><input type="checkbox" data-kind="${kind}" data-id="${x.id}"${isOn(kind, x.id) ? ' checked' : ''}${auto ? ' disabled' : ''}>
      <span>${label}</span>${extra}${auto ? ` <small class="warn">${t('wird gebraucht')}</small>` : ''}</label></li>`;
  }
  function section(kind, title, body) {
    if (!pv[kind].length) return '';
    const all = pv[kind].every((x) => isOn(kind, x.id));
    return `<fieldset class="pmsec" data-sec="${kind}"><legend>${title}</legend>
      <label class="chk pmall"><input type="checkbox" data-all="${kind}"${all ? ' checked' : ''}> ${t('alle')}</label>${body}</fieldset>`;
  }

  function render() {
    computeNeeded();
    const fx = pv.fixtures;
    // Lampen nach Gerätetyp zusammengefasst
    const types = new Map();
    for (const f of fx) { const k = `${f.manufacturer || ''} ${f.model || ''}`.trim() + (f.mode ? ` · ${f.mode}` : ''); (types.get(k) || types.set(k, []).get(k)).push(f); }
    const fxBody = [...types].map(([type, list]) => `<div class="pmtype"><small class="muted" translate="no">${esc(type)}</small><ul>${list.map((f) => item('fixtures', f,
      `<b translate="no">${esc(f.name)}</b> <small class="muted">${t('U{u} · DMX {a}–{b}', { u: f.universe, a: f.address, b: f.address + f.channels - 1 })}</small>`,
      (!f.known ? ` <small class="bad">${t('Gerätetyp fehlt → „Generic“')}</small>` : '') + (f.match != null ? ` <small class="muted">${t('gibt es hier schon')}</small>` : ''))).join('')}</ul></div>`).join('');
    const grBody = `<ul>${pv.groups.map((g) => item('groups', g, `<b translate="no">${esc(g.name)}</b>`, ` <small class="muted">${tn(g.fixtures.length, '1 Lampe', '{n} Lampen')}</small>`)).join('')}</ul>`;
    // Funktionen nach Ordner
    const folders = new Map();
    for (const f of pv.functions.filter((x) => x.visible !== false || isOn('functions', x.id))) (folders.get(f.path || '') || folders.set(f.path || '', []).get(f.path || '')).push(f);
    const fnBody = [...folders].sort(([a], [b]) => a.localeCompare(b)).map(([path, list]) => `<div class="pmtype">${path ? `<small class="muted" translate="no">📁 ${esc(path)}</small>` : ''}<ul>${list.map((f) => item('functions', f,
      `<b translate="no">${esc(f.name)}</b> <small class="muted">${esc(TYPE_NAMES[f.type] || f.type)}</small>`,
      f.uses.length || f.fixtures.length ? ` <small class="muted">${t('braucht {fn} Funktionen, {fx} Lampen', { fn: f.uses.length, fx: f.fixtures.length })}</small>` : '')).join('')}</ul></div>`).join('');
    const palBody = `<ul>${pv.palettes.map((p) => item('palettes', p, `<b translate="no">${esc(p.name)}</b> <small class="muted">${esc(PALETTE_TYPES[p.type]?.label || p.type)}</small>`)).join('')}</ul>`;
    const anyMatch = fx.some((f) => f.match != null);
    $('[data-pv]').innerHTML = `<p class="small"><b translate="no">${esc(fileName)}</b></p>
      ${anyMatch ? `<label class="chk small"><input type="checkbox" data-match${matchExisting ? ' checked' : ''}> ${t('Gleiche Lampen weiterbenutzen (gleicher Name, Typ und Modus) statt sie neu anzulegen')}</label>` : ''}
      ${section('functions', t('Funktionen'), fnBody)}${section('groups', t('Gruppen'), grBody)}${section('fixtures', t('Lampen'), fxBody)}${section('palettes', t('Paletten'), palBody)}
      ${!fx.length && !pv.functions.length && !pv.palettes.length ? `<p class="muted">${t('Die Datei enthält nichts zum Übernehmen.')}</p>` : ''}`;
    $('[data-pv]').hidden = false;
    const n = (k) => picked[k].size + needed[k].size, autoN = KINDS.reduce((s, k) => s + needed[k].size, 0), total = KINDS.reduce((s, k) => s + n(k), 0);
    $('[data-sum]').textContent = total ? t('Gewählt: {fx} Lampen, {gr} Gruppen, {fn} Funktionen, {pa} Paletten', { fx: n('fixtures'), gr: n('groups'), fn: n('functions'), pa: n('palettes') })
      + (autoN ? ' ' + t('(davon {n} automatisch, weil gebraucht)', { n: autoN }) : '') : '';
    $('[data-go]').hidden = false; $('[data-go]').disabled = !total;
  }
  let matchExisting = false;

  async function load(file) {
    if (!file) return;
    if (file.size > MAX_UPLOAD) { banner(t('„{name}“ ist zu groß (höchstens 3,5 MB).', { name: file.name }), 'bad'); return; }
    zone.classList.add('busy'); $('[data-droptitle]').textContent = t('Wird gelesen …');
    try {
      xml = await file.text(); fileName = file.name;
      pv = await api.call('project.merge.preview', { xml });
      picked = Object.fromEntries(KINDS.map((k) => [k, new Set()]));
      matchExisting = false;
      $('[data-res]').hidden = true;
      render();
    } catch (err) { banner(t('Projekt lesen: {error}', { error: tServer(err.message) }), 'bad'); }
    finally { zone.classList.remove('busy'); $('[data-droptitle]').textContent = t('Datei hierher ziehen'); }
  }

  async function merge() {
    const params = { xml, matchExisting };
    for (const k of KINDS) params[k] = [...new Set([...picked[k], ...needed[k]])];
    $('[data-go]').disabled = true;
    try {
      const r = await api.call('project.merge', params);
      const name = (k, id) => esc(byId(k, id)?.name ?? id);
      const line = (k, x) => x.reused
        ? `<li class="warn">${t('• {from} → vorhandene Lampe „{to}“', { from: name(k, x.from), to: esc(x.name) })}</li>`
        : `<li class="ok">${x.name === byId(k, x.from)?.name ? t('✓ {name}', { name: esc(x.name) }) : t('✓ {from} → „{to}“', { from: name(k, x.from), to: esc(x.name) })}${k === 'fixtures' ? ` <small class="muted">${t('U{u} · DMX {a}', { u: x.universe, a: x.address })}</small>` : ''}</li>`;
      const notes = [...(r.installedDefinitions || []).map((d) => t('Gerätetyp „{name}“ in die Bibliothek übernommen', { name: d })), ...(r.modeNotes || []), ...(r.notes || [])];
      const ul = $('[data-res]');
      ul.innerHTML = notes.map((n) => `<li class="warn">${esc(tServer(n))}</li>`).join('')
        + KINDS.flatMap((k) => r[k].map((x) => line(k, x))).join('');
      ul.hidden = false;
      $('[data-pv]').hidden = true; $('[data-go]').hidden = true; $('[data-sum]').textContent = '';
      const sum = t('Übernommen: {fx} Lampen, {gr} Gruppen, {fn} Funktionen, {pa} Paletten. Rückgängig über ☰ › Rückgängig.',
        { fx: r.fixtures.filter((x) => !x.reused).length, gr: r.groups.length, fn: r.functions.length, pa: r.palettes.length });
      banner(sum, '', 8000);
      ul.insertAdjacentHTML('afterbegin', `<li><b>${esc(sum)}</b></li>`);
    } catch (err) { banner(t('Übernehmen: {error}', { error: tServer(err.message) }), 'bad'); $('[data-go]').disabled = false; }
  }

  dlg.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-match]')) { matchExisting = el.checked; return; }
    if (el.dataset.all) { for (const x of pv[el.dataset.all]) el.checked ? picked[el.dataset.all].add(x.id) : picked[el.dataset.all].delete(x.id); render(); return; }
    if (el.dataset.kind) { const s = picked[el.dataset.kind], id = Number(el.dataset.id); el.checked ? s.add(id) : s.delete(id); render(); }
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === dlg) { dlg.close(); return; }
    if (e.target.closest('[data-go]')) { merge(); return; }
    if (e.target.closest('[data-pick-file]') || e.target.closest('[data-drop]')) $('#pmFile').click();
  });
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#pmFile').click(); } });
  $('#pmFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; load(f); });
  for (const ev of ['dragenter', 'dragover']) dlg.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); });
  for (const ev of ['dragleave', 'dragend']) dlg.addEventListener(ev, (e) => { if (!dlg.contains(e.relatedTarget)) zone.classList.remove('over'); });
  dlg.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); load(e.dataTransfer?.files?.[0]); });

  function open() {
    xml = ''; pv = null;
    $('[data-pv]').hidden = true; $('[data-res]').hidden = true; $('[data-go]').hidden = true; $('[data-sum]').textContent = '';
    dlg.showModal();
  }
  return { open };
}
