// LightDeck Console – RGB-Muster (RGB-Matrix von QLC+): Muster auf einer Gruppe, z. B. Lauflicht über LED-Bars.
// Neue Datei für LightDeck Console (Apache-2.0). API: matrix.algorithms/get/create/update, matrix.custom.list (gemalte Muster), function.speed.set/rename/delete/start/stop.
import { fnNoteField, keepNoteFocus } from './notes.js';
import { mountGroupGrid } from './groupgrid.js';
import { colorPalettes } from './palettes.js';
import { rememberColor } from './colorpop.js';
import { listTools, sortedFor } from './listsort.js';
import { openPainter } from './painter.js';
import { t, locale } from './i18n.js';
import { pageHead, edHead, moreMenu, mi, infoTip, emptyCard } from './pagekit.js';
import { foldHtml } from './morefold.js';
import { uiConfirm, uiPrompt } from './uidialog.js';
import { mxPreviews } from './mxpreview.js';   /* Vorschau-Streifen und Schildchen in der Liste */

const MODES = [t('Farbe (RGB)'), t('Weiß'), 'Amber', 'UV', t('Helligkeit (Dimmer)'), 'Shutter'];
const TYPES = { script: t('Muster'), text: t('Text'), plain: t('Einfarbig'), image: t('Bild'), audio: t('Musik') };

/** @param {{api, st, $, esc, banner}} ctx */
const QUICK = ['#ff0000', '#ff5a00', '#ffb000', '#ffe600', '#7cff00', '#00d000', '#00ffb0', '#00e5ff', '#0080ff', '#0020ff', '#7a2cff', '#c000ff', '#ff00c8', '#ff6080', '#ffc985', '#ffffff'];
const BEATS = [[250, t('¼ Schlag')], [500, t('½ Schlag')], [1000, t('1 Schlag')], [2000, t('2 Schläge')], [4000, t('4 Schläge (1 Takt)')], [8000, t('8 Schläge (2 Takte)')]];

export function mountMatrix(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupMatrix');
  let list = [], current = null, algos = [], groups = [], fixtures = [];
  let pals = [], slot = 0, painted = [];   // eigene Farbpaletten; gemalte Muster (matrix.custom.list)
  // Farbpaletten; welche Farbe die Schnellwahl setzt
  // Anordnung der gewählten Gruppe mit Live-Vorschau (gemeinsames Modul mit Einrichten › Gruppen)
  const gridBox = document.createElement('div');
  const grid = mountGroupGrid(ctx, gridBox, { preview: true, tint: true, open: true, title: 'Anordnung & Vorschau',   /* deutsch lassen: Teil des localStorage-Schlüssels in groupgrid.js */
    onChange: (g) => { groups = groups.map((x) => (x.id === g.id ? g : x)); } });
  const showGrid = () => {
    const g = groups.find((x) => x.id === current?.group) || null;
    if (g && !fixtures.length) api.call('fixture.list').then((f) => { fixtures = f; grid.set(g, fixtures); }).catch(() => {});
    grid.set(g, fixtures);
  };

  box.innerHTML = `
    ${pageHead({ primary: `<button id="mxNew" class="primary">＋ ${t('Neues RGB-Muster')}</button>`,
      tip: t('Ein RGB-Muster lässt Farben über eine Gruppe laufen, z. B. ein Lauflicht über alle LED-Bars. Muster laufen über eine Gruppe (z. B. alle LED-Bars) – erst unter „Gruppen“ anlegen.'), topic: 'RGB-Muster' })}
    <div class="scgrid"><ul id="mxList" class="sclist" aria-label="${t('RGB-Muster')}"></ul><div id="mxEdit" class="scedit"></div></div>`;

  let tools = null;
  function renderList() {
    tools ??= listTools($('#mxList'), 'matrix', renderList);
    $('#mxList').innerHTML = tools.apply(list).map((f) => `<li><button data-id="${f.id}" class="mxrow ${current?.id === f.id ? 'on' : ''}${f.running ? ' run' : ''}">`
      + `<span class="mxname" translate="no" title="${esc(f.name)}">${esc(f.name)}</span>${f.running ? `<small class="mxon">${t('läuft')}</small>` : ''}`
      + `<canvas class="mxpv pending" aria-hidden="true"></canvas><span class="mxchips"></span></button></li>`).join('')
      || `<li class="muted small">${list.length ? t('Nichts gefunden.') : t('Noch keine RGB-Muster.')}</li>`;
    previews.scan();
  }
  const previews = mxPreviews($('#mxList'), { api, esc });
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

  /** Vorschau einer Zeile neu laden (nach Änderungen am Muster) */
  function refreshRow(id) {
    previews.invalidate(id);
    if (!box.hidden && $(`#mxList button[data-id="${id}"]`)) previews.scan();
  }

  const isPainted = (n) => painted.some((p) => p.name === n);
  const algoOptions = () => [['painted', '🎨 ' + t('Gemalt')], ...Object.entries(TYPES)].map(([ty, label]) => {
    const items = ty === 'painted' ? algos.filter((a) => isPainted(a.name)) : algos.filter((a) => a.type === ty && !isPainted(a.name));
    return items.length ? `<optgroup label="${label}">${items.map((a) => `<option ${a.name === current.algorithm ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  function propControl(p) {
    const n = esc(p.name);
    if (p.type === 'list') return `<label>${esc(p.label || p.name)} <select data-prop="${n}">${p.values.map((v) => `<option ${v === p.value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
    if (p.type === 'range') return `<label>${esc(p.label || p.name)} <input data-prop="${n}" type="number" min="${p.min}" max="${p.max}" value="${esc(p.value)}"></label>`;
    if (p.type === 'float') return `<label>${esc(p.label || p.name)} <input data-prop="${n}" type="number" step="0.1" value="${esc(p.value)}"></label>`;
    return `<label>${esc(p.label || p.name)} <input data-prop="${n}" value="${esc(p.value)}"></label>`;
  }
  function render() { keepNoteFocus(renderInner); }   /* 📝 Notiz: Tippen nicht unterbrechen */
  function renderInner() {
    const el = $('#mxEdit');
    if (!current) {
      el.innerHTML = list.length ? `<p class="muted">${t('Links ein RGB-Muster wählen oder ein neues anlegen.')}</p>` : emptyCard({ icon: '🌈', title: t('Noch keine RGB-Muster'),
        text: groups.length ? t('Ein RGB-Muster lässt Farben über eine Gruppe laufen – Lauflicht, Regenbogen, Funkeln. Es läuft wie eine Szene im Ablauf, im Lied oder auf einem Knopf.')
          : t('RGB-Muster laufen über eine Gruppe von Lampen. Lege zuerst eine Gruppe an (z. B. „alle LED-Bars“), dann das erste Muster.'),
        actions: groups.length ? [{ attrs: 'data-proxy="#mxNew"', label: '＋ ' + t('Erstes RGB-Muster anlegen'), primary: true }]
          : [{ attrs: 'data-proxy="#setupNav button[data-sub=groups]"', label: '＋ ' + t('Erst eine Gruppe anlegen'), primary: true }], topic: 'RGB-Muster' });
      return;
    }
    const running = list.find((f) => f.id === current.id)?.running;
    const step = current.duration >= 4294967294 ? '' : current.duration / 1000;
    const beats = current.tempoType === 'beats';
    el.innerHTML = `
      ${edHead({ name: `<input id="mxName" value="${esc(current.name)}" maxlength="60" aria-label="${t('Name')}" translate="no">`,
        primary: `<button id="mxPlay" class="primary ${running ? 'on' : ''}">${running ? '■ ' + t('Aus') : '▶ ' + t('Anspielen')}</button>`,
        more: moreMenu([mi('id="mxDup"', '⧉', t('Duplizieren'), t('Kopie anlegen')), mi('id="mxDel"', '🗑', t('Löschen'), t('RGB-Muster löschen'), 'danger')], t('Weitere Aktionen für dieses RGB-Muster')) })}
      <div class="grid2 mxform">
        <label>${t('1. Gruppe')} <select id="mxGroup"><option value="">${t('– wählen –')}</option>${groups.map((g) => `<option value="${g.id}" ${g.id === current.group ? 'selected' : ''}>${esc(g.name)} (${g.fixtures.length})</option>`).join('')}</select></label>
        <label>${t('2. Muster')} <select id="mxAlgo">${algoOptions()}</select>
          <span class="row mxpaint"><button type="button" id="mxPaint" title="${t('Eigenes Muster Bild für Bild auf dem Raster der Gruppe malen')}">🎨 ${t('Muster malen')}</button>
          ${isPainted(current.algorithm) ? `<button type="button" id="mxPaintEdit" title="${t('Bilder dieses gemalten Musters ändern')}">✏️ ${t('Bilder bearbeiten')}</button>` : ''}</span></label>
        <div class="span2 mxcolors"><span class="muted small">${t('3. Farben')}</span>${Array.from({ length: current.acceptColors }, (_, i) => `
          <label class="mxc"><input type="color" data-pop data-color="${i}" value="${current.colors[i] || '#000000'}" ${current.colors[i] || i === 0 ? '' : 'class="unset"'}>
          ${i > 0 ? `<button type="button" data-nocolor="${i}" title="${t('Farbe entfernen')}">✕</button>` : ''}</label>`).join('') || `<span class="muted small">${t('Dieses Muster nutzt keine wählbaren Farben.')}</span>`}</div>
        ${current.acceptColors ? `<div class="span2 mxquick"><span class="muted small">${current.acceptColors > 1 ? t('Schnellwahl für {select}:', { select: `<select id="mxSlot" aria-label="${t('Welche Farbe')}">${Array.from({ length: current.acceptColors }, (_, i) => `<option value="${i}" ${i === slot ? 'selected' : ''}>${t('Farbe {n}', { n: i + 1 })}</option>`).join('')}</select>` }) : t('Schnellwahl:')}</span>
          <span class="mxsw">${QUICK.map((c) => `<button type="button" class="qsw" data-quick="${c}" style="--c:${c}" title="${c}"></button>`).join('')}</span>
          <span class="mxsw">${pals.length ? pals.map((p) => `<button type="button" class="qsw pal" data-quick="${p.color}" style="--c:${p.color}" title="${t('Palette „{name}“ ({color})', { name: esc(p.name), color: p.color })}"><span>${esc(p.name)}</span></button>`).join('')
            : `<span class="muted small">${t('Eigene Farben: unter Einrichten › Paletten eine Farbpalette anlegen – sie erscheint dann hier und im Layout.')}</span>`}</span></div>` : ''}
        <label>${t('4. Geschwindigkeit')} <select id="mxTempo"><option value="time" ${beats ? '' : 'selected'}>${t('nach Zeit (Sekunden)')}</option>
          <option value="beats" ${beats ? 'selected' : ''}>${t('nach Takt (Schläge – folgt dem Tempo)')}</option></select></label>
        ${beats ? `<label>${t('Schritt alle')} <select id="mxBeats">${BEATS.map(([v, label]) => `<option value="${v}" ${Math.abs(v - current.duration) < 2 ? 'selected' : ''}>${label}</option>`).join('')}
            ${BEATS.some(([v]) => Math.abs(v - current.duration) < 2) ? '' : `<option value="${current.duration}" selected>${t('{n} Schläge', { n: (current.duration / 1000).toLocaleString(locale()) })}</option>`}</select>
          <small class="muted">${t('bei {bpm} BPM = {s} s · Tempo im Layout mit dem Element „Tempo“ (Tippen)', { bpm: current.bpm || 120, s: ((current.duration / 1000) * 60 / (current.bpm || 120)).toLocaleString(locale(), { maximumFractionDigits: 2 }) })}</small></label>`
        : `<label>${t('Dauer je Schritt (s)')} <input id="mxStep" type="number" min="0.02" step="0.05" value="${step}"></label>`}
        <label class="span2 chk"><span><input type="checkbox" id="mxSmooth" ${current.fadeIn > 0 && current.fadeIn < 4294967294 ? 'checked' : ''}> ${t('Weich überblenden – fließender Übergang zwischen den Schritten (z. B. für Regenbogen)')}</span></label>
        ${current.text !== undefined ? `<label class="span2">${t('Text')} <input id="mxText" value="${esc(current.text)}" maxlength="200"></label>` : ''}
      </div>
      ${foldHtml('matrix.more', t('Mehr: Mischen, Wirkt auf, Dimmer, Notiz'), `<div class="grid2 mxform">        <label class="span2 chk"><span><input type="checkbox" id="mxDim" ${current.dimmerControl ? 'checked' : ''}> ${t('Dimmer der Lampen mitsteuern (sonst bleiben Lampen mit Dimmer-Kanal dunkel)')}</span></label>
        <label title="${t('Mehrere RGB-Muster gleichzeitig auf denselben Lampen: wie sie zusammenwirken')}">${t('Mischen')} <select id="mxBlend">
          ${[['normal', t('normal (überdeckt)')], ['add', t('addieren (heller, Farben mischen)')], ['subtract', t('abziehen (nimmt Farbe weg)')], ['mask', t('Maske (nur wo dieses Muster leuchtet)')]]
            .map(([k, l]) => `<option value="${k}" ${k === (current.blend || 'normal') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${infoTip(t('Laufen mehrere RGB-Muster gleichzeitig auf denselben Lampen, legt „Mischen“ fest, wie sie zusammenwirken: überdecken, addieren, abziehen oder als Maske.'))}
        <label>${t('Wirkt auf')} <select id="mxMode">${MODES.map((m, i) => `<option value="${i}" ${i === current.controlMode ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>${fnNoteField(current.id)}`)}
      ${current.properties.length ? `<details class="more" open><summary>${t('Mehr Einstellungen des Musters')}</summary><div class="grid2 mxprops">${current.properties.map(propControl).join('')}</div>${current.properties.some((p) => p.name === 'dir') ? `<p class="small muted">${t('Die Richtung folgt der <b>Anordnung der Gruppe</b> (unten). Für „nach der Position im Raum“ dort <b>wie im Raum</b> wählen.')}</p>` : ''}</details>` : ''}`;
    el.appendChild(gridBox);   // Raster der Gruppe mit Live-Vorschau, bleibt beim Neuzeichnen erhalten
    showGrid();
  }

  async function update(params) {
    try { current = await api.call('matrix.update', { id: current.id, ...params }); render(); refreshRow(current.id); } catch (e) { banner(e.message, 'bad'); await open(current.id); }
  }
  box.addEventListener('click', async (e) => {
    const el = e.target.closest?.('.ovfmenu button[id]') || e.target;   /* ⋯-Eintrag: Klick auf Symbol/Text zählt für den Knopf */
    const q = el.closest('[data-quick]');
    if (q) rememberColor(q.dataset.quick);
    if (q && current) { const cols = current.colors.slice(); cols[Math.min(slot, current.acceptColors - 1)] = q.dataset.quick; update({ colors: cols }); return; }
    if (el.closest('#mxList button[data-id]')) { open(Number(el.closest('button').dataset.id)); return; }
    if (el.id === 'mxNew') {
      if (!groups.length) groups = await api.call('group.list').catch(() => []);
      if (!algos.length) algos = await api.call('matrix.algorithms').catch(() => []);
      if (!groups.length) { banner(t('Erst eine Gruppe anlegen (Einrichten › Gruppen).'), 'bad'); return; }
      const name = (await uiPrompt(t('Name des neuen RGB-Musters:'), t('Lauflicht'))); if (!name) return;
      const algo = algos.find((a) => a.name === 'One By One') || algos.find((a) => a.type === 'script') || algos[0];
      try { current = await api.call('matrix.create', { name, group: groups[0].id, algorithm: algo.name, colors: ['#ff0000'] }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (el.id === 'mxPlay') { const run = list.find((f) => f.id === current.id)?.running; api.call(run ? 'function.stop' : 'function.start', { id: current.id }).catch((err) => banner(err.message, 'bad')); return; }
    if (el.id === 'mxDup') {
      try { const c = await api.call('function.duplicate', { id: current.id }); current = { id: c.id }; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (el.id === 'mxDel') {
      if (!(await uiConfirm(t('RGB-Muster „{name}“ löschen? (Rückgängig über ☰)', { name: current.name }), { danger: true, ok: t('Löschen') }))) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (el.id === 'mxPaint' || el.id === 'mxPaintEdit') {
      const group = groups.find((x) => x.id === current.group);
      if (!group && el.id === 'mxPaint') { banner(t('Erst eine Gruppe wählen – gemalt wird auf ihrem Raster.'), 'bad'); return; }
      const data = el.id === 'mxPaintEdit' ? painted.find((p) => p.name === current.algorithm) : null;
      const reload = async () => { algos = await api.call('matrix.algorithms').catch(() => algos); painted = await api.call('matrix.custom.list').catch(() => painted); };
      openPainter(ctx, { group, data, patternColor: current.colors[0],
        onSaved: async (name) => { await reload(); await update({ algorithm: name }); },
        // das eigene RGB-Muster nutzt es gerade: vorher auf ein Standardmuster umstellen (sonst lehnt der Server das Löschen ab)
        beforeDelete: async (name) => { if (current?.algorithm === name) await update({ algorithm: (algos.find((a) => a.name === 'One By One') || algos.find((a) => a.type === 'plain')).name }); },
        onDeleted: async () => { await reload(); render(); } });
      return;
    }
    if (el.dataset.nocolor) { const cols = current.colors.slice(); cols[Number(el.dataset.nocolor)] = null; update({ colors: cols }); }
  });
  box.addEventListener('change', async (e) => {
    const el = e.target;
    if (!current) return;
    if (el.id === 'mxName') { try { await api.call('function.rename', { id: current.id, name: el.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); } return; }
    if (el.id === 'mxGroup' && el.value) update({ group: Number(el.value) });
    if (el.id === 'mxAlgo') {
      await update({ algorithm: el.value });
      // fließende Muster gleich weich überblenden lassen (sonst springt der Regenbogen von Schritt zu Schritt)
      if (['Regenbogen', 'Farbwelle'].includes(el.value) && !(current.fadeIn > 0 && current.fadeIn < 4294967294)) {
        try { await api.call('function.speed.set', { id: current.id, fadeIn: current.duration }); current = await api.call('matrix.get', { id: current.id }); render(); } catch (err) { banner(err.message, 'bad'); }
      }
      return;
    }
    if (el.dataset.color !== undefined) { const cols = current.colors.slice(); cols[Number(el.dataset.color)] = el.value; update({ colors: cols }); }
    if (el.id === 'mxMode') update({ controlMode: Number(el.value) });
    if (el.id === 'mxBlend') update({ blend: el.value });
    if (el.id === 'mxDim') update({ dimmerControl: el.checked });
    if (el.id === 'mxSmooth') {   // Einblenden je Schritt = Schrittdauer: QLC+ blendet jeden Schritt in den nächsten über
      try { await api.call('function.speed.set', { id: current.id, fadeIn: el.checked ? current.duration : 0 }); current = await api.call('matrix.get', { id: current.id }); render(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (el.id === 'mxText') update({ text: el.value });
    if (el.dataset.prop) update({ properties: { [el.dataset.prop]: el.value } });
    if (el.id === 'mxTempo') update({ tempoType: el.value });
    if (el.id === 'mxSlot') { slot = Number(el.value); return; }
    if (el.id === 'mxBeats') {   // nach Takt: Dauer in 1/1000 Schlag
      try { await api.call('function.speed.set', { id: current.id, duration: Number(el.value), ...(current.fadeIn > 0 && current.fadeIn < 4294967294 ? { fadeIn: Number(el.value) } : {}) }); current = await api.call('matrix.get', { id: current.id }); render(); } catch (err) { banner(err.message, 'bad'); }
    }
    if (el.id === 'mxStep' && el.value) {
      const ms = Math.round(Number(el.value) * 1000);
      try { await api.call('function.speed.set', { id: current.id, duration: ms, ...(current.fadeIn > 0 && current.fadeIn < 4294967294 ? { fadeIn: ms } : {}) }); current = await api.call('matrix.get', { id: current.id }); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f) { f.running = d.running; if (!box.hidden) renderList(); if (current?.id === d.id && !box.hidden) render(); } });
  // Vorschau nach Änderungen (auch von anderen Geräten, Tempo über function.speed.set) neu rechnen
  api.on('function.changed', (d) => { if (previews.has(d.id)) refreshRow(d.id); });
  api.on('function.list', () => { if (!box.hidden) loadList(); });
  api.on('palette.list', async () => { pals = await colorPalettes(api); if (current && !box.hidden) render(); });

  return { show() { loadList().catch((e) => banner(e.message, 'bad')); }, select(id) { current = { id }; } };
}
