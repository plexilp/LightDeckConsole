// LightDeck Console – RGB-Muster (RGB-Matrix von QLC+): Muster auf einer Gruppe, z. B. Lauflicht über LED-Bars.
// Neue Datei für LightDeck Console (Apache-2.0). API: matrix.algorithms/get/create/update, matrix.custom.list (gemalte Muster), function.speed.set/rename/delete/start/stop.
import { mountGroupGrid } from './groupgrid.js';
import { colorPalettes } from './palettes.js';
import { rememberColor } from './colorpop.js';
import { listTools, sortedFor } from './listsort.js';
import { openPainter } from './painter.js';

const MODES = ['Farbe (RGB)', 'Weiß', 'Amber', 'UV', 'Helligkeit (Dimmer)', 'Shutter'];
const TYPES = { script: 'Muster', text: 'Text', plain: 'Einfarbig', image: 'Bild', audio: 'Musik' };

/** @param {{api, st, $, esc, banner}} ctx */
const QUICK = ['#ff0000', '#ff5a00', '#ffb000', '#ffe600', '#7cff00', '#00d000', '#00ffb0', '#00e5ff', '#0080ff', '#0020ff', '#7a2cff', '#c000ff', '#ff00c8', '#ff6080', '#ffc985', '#ffffff'];
const BEATS = [[250, '¼ Schlag'], [500, '½ Schlag'], [1000, '1 Schlag'], [2000, '2 Schläge'], [4000, '4 Schläge (1 Takt)'], [8000, '8 Schläge (2 Takte)']];

export function mountMatrix(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupMatrix');
  let list = [], current = null, algos = [], groups = [], fixtures = [];
  let pals = [], slot = 0, painted = [];   // eigene Farbpaletten; gemalte Muster (matrix.custom.list)
  // Farbpaletten; welche Farbe die Schnellwahl setzt
  // Anordnung der gewählten Gruppe mit Live-Vorschau (gemeinsames Modul mit Einrichten › Gruppen)
  const gridBox = document.createElement('div');
  const grid = mountGroupGrid(ctx, gridBox, { preview: true, tint: true, open: true, title: 'Anordnung & Vorschau',
    onChange: (g) => { groups = groups.map((x) => (x.id === g.id ? g : x)); } });
  const showGrid = () => {
    const g = groups.find((x) => x.id === current?.group) || null;
    if (g && !fixtures.length) api.call('fixture.list').then((f) => { fixtures = f; grid.set(g, fixtures); }).catch(() => {});
    grid.set(g, fixtures);
  };

  box.innerHTML = `
    <div class="row"><button id="mxNew" class="primary">＋ Neues RGB-Muster</button><span class="grow"></span><span class="muted small">Muster laufen über eine Gruppe (z. B. alle LED-Bars) – erst unter „Gruppen“ anlegen.</span></div>
    <div class="scgrid"><ul id="mxList" class="sclist" aria-label="RGB-Muster"></ul><div id="mxEdit" class="scedit"></div></div>`;

  let tools = null;
  function renderList() {
    tools ??= listTools($('#mxList'), 'matrix', renderList);
    $('#mxList').innerHTML = tools.apply(list).map((f) => `<li><button data-id="${f.id}" class="${current?.id === f.id ? 'on' : ''}">${esc(f.name)}${f.running ? ' <small>· an</small>' : ''}</button></li>`).join('')
      || `<li class="muted small">${list.length ? 'Nichts gefunden.' : 'Noch keine RGB-Muster.'}</li>`;
  }
  async function loadList() {
    const [fns, g] = await Promise.all([api.call('function.list'), api.call('group.list')]);
    list = fns.filter((f) => f.type === 'RGBMatrix'); groups = g;
    if (!algos.length) algos = await api.call('matrix.algorithms');
    painted = await api.call('matrix.custom.list').catch(() => []);
    renderList();
    if (current && list.some((f) => f.id === current.id)) await open(current.id); else { current = null; render(); }
  }
  async function open(id) {
    try { [current, pals] = await Promise.all([api.call('matrix.get', { id }), colorPalettes(api)]); } catch (e) { banner(e.message, 'bad'); current = null; }
    if (current && slot >= current.acceptColors) slot = 0;
    document.querySelectorAll('#mxList button').forEach((b) => b.classList.toggle('on', Number(b.dataset.id) === id));
    render();
  }

  const isPainted = (n) => painted.some((p) => p.name === n);
  const algoOptions = () => [['painted', '🎨 Gemalt'], ...Object.entries(TYPES)].map(([t, label]) => {
    const items = t === 'painted' ? algos.filter((a) => isPainted(a.name)) : algos.filter((a) => a.type === t && !isPainted(a.name));
    return items.length ? `<optgroup label="${label}">${items.map((a) => `<option ${a.name === current.algorithm ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  function propControl(p) {
    const n = esc(p.name);
    if (p.type === 'list') return `<label>${esc(p.label || p.name)} <select data-prop="${n}">${p.values.map((v) => `<option ${v === p.value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
    if (p.type === 'range') return `<label>${esc(p.label || p.name)} <input data-prop="${n}" type="number" min="${p.min}" max="${p.max}" value="${esc(p.value)}"></label>`;
    if (p.type === 'float') return `<label>${esc(p.label || p.name)} <input data-prop="${n}" type="number" step="0.1" value="${esc(p.value)}"></label>`;
    return `<label>${esc(p.label || p.name)} <input data-prop="${n}" value="${esc(p.value)}"></label>`;
  }
  function render() {
    const el = $('#mxEdit');
    if (!current) { el.innerHTML = '<p class="muted">Links ein RGB-Muster wählen oder ein neues anlegen.</p>'; return; }
    const running = list.find((f) => f.id === current.id)?.running;
    const step = current.duration >= 4294967294 ? '' : current.duration / 1000;
    const beats = current.tempoType === 'beats';
    el.innerHTML = `
      <div class="row"><input id="mxName" value="${esc(current.name)}" maxlength="60" aria-label="Name">
        <button id="mxPlay" class="${running ? 'on' : ''}">${running ? '■ Aus' : '▶ Anspielen'}</button><button id="mxDup" title="Kopie anlegen">⧉ Duplizieren</button><button id="mxDel" class="danger">Löschen</button></div>
      <div class="grid2 mxform">
        <label>1. Gruppe <select id="mxGroup"><option value="">– wählen –</option>${groups.map((g) => `<option value="${g.id}" ${g.id === current.group ? 'selected' : ''}>${esc(g.name)} (${g.fixtures.length})</option>`).join('')}</select></label>
        <label>2. Muster <select id="mxAlgo">${algoOptions()}</select>
          <span class="row mxpaint"><button type="button" id="mxPaint" title="Eigenes Muster Bild für Bild auf dem Raster der Gruppe malen">🎨 Muster malen</button>
          ${isPainted(current.algorithm) ? '<button type="button" id="mxPaintEdit" title="Bilder dieses gemalten Musters ändern">✏️ Bilder bearbeiten</button>' : ''}</span></label>
        <div class="span2 mxcolors"><span class="muted small">3. Farben</span>${Array.from({ length: current.acceptColors }, (_, i) => `
          <label class="mxc"><input type="color" data-pop data-color="${i}" value="${current.colors[i] || '#000000'}" ${current.colors[i] || i === 0 ? '' : 'class="unset"'}>
          ${i > 0 ? `<button type="button" data-nocolor="${i}" title="Farbe entfernen">✕</button>` : ''}</label>`).join('') || '<span class="muted small">Dieses Muster nutzt keine wählbaren Farben.</span>'}</div>
        ${current.acceptColors ? `<div class="span2 mxquick"><span class="muted small">Schnellwahl${current.acceptColors > 1 ? ` für <select id="mxSlot" aria-label="Welche Farbe">${Array.from({ length: current.acceptColors }, (_, i) => `<option value="${i}" ${i === slot ? 'selected' : ''}>Farbe ${i + 1}</option>`).join('')}</select>` : ''}:</span>
          <span class="mxsw">${QUICK.map((c) => `<button type="button" class="qsw" data-quick="${c}" style="--c:${c}" title="${c}"></button>`).join('')}</span>
          <span class="mxsw">${pals.length ? pals.map((p) => `<button type="button" class="qsw pal" data-quick="${p.color}" style="--c:${p.color}" title="Palette „${esc(p.name)}“ (${p.color})"><span>${esc(p.name)}</span></button>`).join('')
            : '<span class="muted small">Eigene Farben: unter Einrichten › Paletten eine Farbpalette anlegen – sie erscheint dann hier und im Layout.</span>'}</span></div>` : ''}
        <label>4. Geschwindigkeit <select id="mxTempo"><option value="time" ${beats ? '' : 'selected'}>nach Zeit (Sekunden)</option>
          <option value="beats" ${beats ? 'selected' : ''}>nach Takt (Schläge – folgt dem Tempo)</option></select></label>
        ${beats ? `<label>Schritt alle <select id="mxBeats">${BEATS.map(([v, t]) => `<option value="${v}" ${Math.abs(v - current.duration) < 2 ? 'selected' : ''}>${t}</option>`).join('')}
            ${BEATS.some(([v]) => Math.abs(v - current.duration) < 2) ? '' : `<option value="${current.duration}" selected>${(current.duration / 1000).toLocaleString('de-DE')} Schläge</option>`}</select>
          <small class="muted">bei ${current.bpm || 120} BPM = ${((current.duration / 1000) * 60 / (current.bpm || 120)).toLocaleString('de-DE', { maximumFractionDigits: 2 })} s · Tempo im Layout mit dem Element „Tempo“ (Tippen)</small></label>`
        : `<label>Dauer je Schritt (s) <input id="mxStep" type="number" min="0.02" step="0.05" value="${step}"></label>`}
        <label class="span2 chk"><span><input type="checkbox" id="mxDim" ${current.dimmerControl ? 'checked' : ''}> Dimmer der Lampen mitsteuern (sonst bleiben Lampen mit Dimmer-Kanal dunkel)</span></label>
        <label>Wirkt auf <select id="mxMode">${MODES.map((m, i) => `<option value="${i}" ${i === current.controlMode ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        ${current.text !== undefined ? `<label class="span2">Text <input id="mxText" value="${esc(current.text)}" maxlength="200"></label>` : ''}
      </div>
      ${current.properties.length ? `<details class="more" open><summary>Mehr Einstellungen des Musters</summary><div class="grid2 mxprops">${current.properties.map(propControl).join('')}</div>${current.properties.some((p) => p.name === 'dir') ? '<p class="small muted">Die Richtung folgt der <b>Anordnung der Gruppe</b> (unten). Für „nach der Position im Raum“ dort <b>wie im Raum</b> wählen.</p>' : ''}</details>` : ''}`;
    el.appendChild(gridBox);   // Raster der Gruppe mit Live-Vorschau, bleibt beim Neuzeichnen erhalten
    showGrid();
  }

  async function update(params) {
    try { current = await api.call('matrix.update', { id: current.id, ...params }); render(); } catch (e) { banner(e.message, 'bad'); await open(current.id); }
  }
  box.addEventListener('click', async (e) => {
    const t = e.target;
    const q = t.closest('[data-quick]');
    if (q) rememberColor(q.dataset.quick);
    if (q && current) { const cols = current.colors.slice(); cols[Math.min(slot, current.acceptColors - 1)] = q.dataset.quick; update({ colors: cols }); return; }
    if (t.closest('#mxList button[data-id]')) { open(Number(t.closest('button').dataset.id)); return; }
    if (t.id === 'mxNew') {
      if (!groups.length) groups = await api.call('group.list').catch(() => []);
      if (!algos.length) algos = await api.call('matrix.algorithms').catch(() => []);
      if (!groups.length) { banner('Erst eine Gruppe anlegen (Einrichten › Gruppen).', 'bad'); return; }
      const name = prompt('Name des neuen RGB-Musters:', 'Lauflicht'); if (!name) return;
      const algo = algos.find((a) => a.name === 'One By One') || algos.find((a) => a.type === 'script') || algos[0];
      try { current = await api.call('matrix.create', { name, group: groups[0].id, algorithm: algo.name, colors: ['#ff0000'] }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (t.id === 'mxPlay') { const run = list.find((f) => f.id === current.id)?.running; api.call(run ? 'function.stop' : 'function.start', { id: current.id }).catch((err) => banner(err.message, 'bad')); return; }
    if (t.id === 'mxDup') {
      try { const c = await api.call('function.duplicate', { id: current.id }); current = { id: c.id }; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'mxDel') {
      if (!confirm(`RGB-Muster „${current.name}“ löschen? (Rückgängig über ☰)`)) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.id === 'mxPaint' || t.id === 'mxPaintEdit') {
      const group = groups.find((x) => x.id === current.group);
      if (!group && t.id === 'mxPaint') { banner('Erst eine Gruppe wählen – gemalt wird auf ihrem Raster.', 'bad'); return; }
      const data = t.id === 'mxPaintEdit' ? painted.find((p) => p.name === current.algorithm) : null;
      const reload = async () => { algos = await api.call('matrix.algorithms').catch(() => algos); painted = await api.call('matrix.custom.list').catch(() => painted); };
      openPainter(ctx, { group, data, patternColor: current.colors[0],
        onSaved: async (name) => { await reload(); await update({ algorithm: name }); },
        // das eigene RGB-Muster nutzt es gerade: vorher auf ein Standardmuster umstellen (sonst lehnt der Server das Löschen ab)
        beforeDelete: async (name) => { if (current?.algorithm === name) await update({ algorithm: (algos.find((a) => a.name === 'One By One') || algos.find((a) => a.type === 'plain')).name }); },
        onDeleted: async () => { await reload(); render(); } });
      return;
    }
    if (t.dataset.nocolor) { const cols = current.colors.slice(); cols[Number(t.dataset.nocolor)] = null; update({ colors: cols }); }
  });
  box.addEventListener('change', async (e) => {
    const t = e.target;
    if (!current) return;
    if (t.id === 'mxName') { try { await api.call('function.rename', { id: current.id, name: t.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); } return; }
    if (t.id === 'mxGroup' && t.value) update({ group: Number(t.value) });
    if (t.id === 'mxAlgo') update({ algorithm: t.value });
    if (t.dataset.color !== undefined) { const cols = current.colors.slice(); cols[Number(t.dataset.color)] = t.value; update({ colors: cols }); }
    if (t.id === 'mxMode') update({ controlMode: Number(t.value) });
    if (t.id === 'mxDim') update({ dimmerControl: t.checked });
    if (t.id === 'mxText') update({ text: t.value });
    if (t.dataset.prop) update({ properties: { [t.dataset.prop]: t.value } });
    if (t.id === 'mxTempo') update({ tempoType: t.value });
    if (t.id === 'mxSlot') { slot = Number(t.value); return; }
    if (t.id === 'mxBeats') {   // nach Takt: Dauer in 1/1000 Schlag
      try { await api.call('function.speed.set', { id: current.id, duration: Number(t.value) }); current = await api.call('matrix.get', { id: current.id }); render(); } catch (err) { banner(err.message, 'bad'); }
    }
    if (t.id === 'mxStep' && t.value) {
      try { await api.call('function.speed.set', { id: current.id, duration: Math.round(Number(t.value) * 1000) }); current = await api.call('matrix.get', { id: current.id }); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f) { f.running = d.running; if (current?.id === d.id && !box.hidden) render(); } });
  api.on('function.list', () => { if (!box.hidden) loadList(); });
  api.on('palette.list', async () => { pals = await colorPalettes(api); if (current && !box.hidden) render(); });

  return { show() { loadList().catch((e) => banner(e.message, 'bad')); }, select(id) { current = { id }; } };
}
