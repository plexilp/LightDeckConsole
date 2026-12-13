// LightDeck Console – Paletten (Einrichten): gespeicherte Farben, Helligkeiten, Positionen, Zoom, Gobos.
// Neue Datei für LightDeck Console (Apache-2.0). API: palette.list/create/update/delete/values, engine.override.set/clear.
import { listTools, sortedFor } from './listsort.js';
// Paletten sind die von QLC+ 5 – sie erscheinen auch dort und lassen sich in Szenen und im Schnellzugriff anwenden.

export const PALETTE_TYPES = {
  Color: { label: 'Farbe', icon: '🎨', def: ['#ff8000'] },
  Dimmer: { label: 'Helligkeit', icon: '☀', def: [255] },
  PanTilt: { label: 'Position (Pan/Tilt)', icon: '✥', def: [270, 135] },
  Pan: { label: 'Pan', icon: '↔', def: [270] },
  Tilt: { label: 'Tilt', icon: '↕', def: [135] },
  Zoom: { label: 'Zoom', icon: '◎', def: [20] },
  Gobo: { label: 'Gobo', icon: '✲', def: [0] },
};

/** kurze Beschreibung des Werts für Listen */
/** eigene Farbpaletten des Projekts für Schnellwahl-Knöpfe: [{ id, name, color: '#rrggbb' }] */
export async function colorPalettes(api) {
  try {
    return (await api.call('palette.list')).filter((p) => p.type === 'Color')
      .map((p) => ({ id: p.id, name: p.name, color: String(p.color || p.values?.[0] || '').slice(0, 7).toLowerCase() })).filter((p) => /^#[0-9a-f]{6}$/.test(p.color));
  } catch { return []; }
}

export function paletteSummary(p) {
  const v = p.values || [];
  switch (p.type) {
    case 'Color': return (p.color || v[0] || '').toUpperCase();
    case 'Dimmer': return Math.round((v[0] || 0) / 2.55) + ' %';
    case 'PanTilt': return `Pan ${v[0]}°, Tilt ${v[1]}°`;
    case 'Pan': case 'Tilt': case 'Zoom': return `${v[0]}°`;
    case 'Gobo': return `DMX ${v[0]}`;
    default: return p.type;
  }
}

/** Kanalwerte einer Palette für Lampen (QLC+-IDs) */
export const paletteValues = (api, id, fixtures) => api.call('palette.values', { id, fixtures });

/** @param {{api, $, esc, banner}} ctx */
export function mountPalettes(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupPal');
  box.innerHTML = `<div class="row"><select data-newtype aria-label="Art der neuen Palette">${Object.entries(PALETTE_TYPES).map(([k, t]) => `<option value="${k}">${t.icon} ${t.label}</option>`).join('')}</select>
      <button class="primary" data-new>＋ Neue Palette</button><span class="grow"></span>
      <span class="muted small">Gespeicherte Farben, Helligkeiten und Positionen – in Szenen und im Schnellzugriff mit einem Tipp anwenden.</span></div>
    <div class="scgrid"><ul class="sclist" data-list></ul><div class="scedit" data-edit></div></div>`;
  const ui = { list: box.querySelector('[data-list]'), edit: box.querySelector('[data-edit]') };
  let list = [], current = null, fixtures = [], groups = [];
  let shown = null;   // Stand, den der Editor gerade zeigt
  let preview = null, previewSel = ''; // Lampen fürs Ausprobieren (IDs) und die Auswahl im Menü
  let previewLevel = 255;              // Helligkeit beim Ausprobieren (Dimmer der Lampen – sonst bliebe eine Farbe dunkel)
  const PREVIEW_KEY = 'palette-preview';

  async function loadList() {
    [list, fixtures, groups] = await Promise.all([api.call('palette.list'), api.call('fixture.list'), api.call('group.list').catch(() => [])]);
    // Editor nur neu zeichnen, wenn sich die gewählte Palette wirklich geändert hat – sonst ginge eine Eingabe,
    // die gerade gemacht wird, im neu gezeichneten Feld verloren (z. B. Neuladen nach palette.list direkt nach dem Anlegen)
    if (current) current = list.find((p) => p.id === current.id) || null;
    renderList();
    if (JSON.stringify(current) !== shown) render();
  }
  let paTools = null;
  function renderList() {
    paTools ??= listTools(ui.list, 'palettes', renderList);
    ui.list.innerHTML = paTools.apply(list).map((p) => `<li><button data-id="${p.id}" class="${current?.id === p.id ? 'on' : ''}">
      ${p.type === 'Color' ? `<i class="sw" style="--c:${esc(p.color)}"></i>` : `<i class="ic">${PALETTE_TYPES[p.type]?.icon || '·'}</i>`}
      ${esc(p.name)} <small class="muted">${esc(paletteSummary(p))}</small></button></li>`).join('') || '<li class="muted small">Noch keine Paletten.</li>';
  }

  function valueControls(p) {
    const v = p.values;
    const rng = (i, min, max, label, unit = '') => `<label>${label} <span class="rng"><input type="range" data-v="${i}" min="${min}" max="${max}" value="${v[i] ?? 0}"><b>${v[i] ?? 0}${unit}</b></span></label>`;
    switch (p.type) {
      case 'Color': {
        const s = String(v[0] || '#ffffff');
        const wauv = s.length === 13 ? [7, 9, 11].map((o) => parseInt(s.slice(o, o + 2), 16)) : [0, 0, 0];
        return `<label>Farbe <input type="color" data-color value="${esc(s.slice(0, 7))}"></label>
          <details class="more" ${wauv.some(Boolean) ? 'open' : ''}><summary>Weiß, Amber, UV (für Lampen mit diesen Kanälen)</summary><div class="grid2 mxform">
          ${['Weiß', 'Amber', 'UV'].map((n, i) => `<label>${n} <span class="rng"><input type="range" data-wauv="${i}" min="0" max="255" value="${wauv[i]}"><b>${wauv[i]}</b></span></label>`).join('')}</div></details>`;
      }
      case 'Dimmer': return `<label>Helligkeit <span class="rng"><input type="range" data-v="0" min="0" max="255" value="${v[0] ?? 255}"><b>${Math.round((v[0] ?? 255) / 2.55)} %</b></span></label>`;
      case 'PanTilt': return `<div class="grid2 mxform">${rng(0, 0, 540, 'Pan (°)')}${rng(1, 0, 270, 'Tilt (°)')}</div>`;
      case 'Pan': return rng(0, 0, 540, 'Pan (°)');
      case 'Tilt': return rng(0, 0, 270, 'Tilt (°)');
      case 'Zoom': return rng(0, 1, 90, 'Abstrahlwinkel (°)');
      case 'Gobo': return rng(0, 0, 255, 'Gobo-Rad (DMX-Wert)');
      default: return '<p class="muted small">Diese Palette lässt sich nur in QLC+ bearbeiten.</p>';
    }
  }

  function render() {
    shown = JSON.stringify(current);
    if (!current) { ui.edit.innerHTML = '<p class="muted">Links eine Palette wählen oder oben eine neue anlegen.</p>'; return; }
    const t = PALETTE_TYPES[current.type];
    const opts = [...groups.map((g) => `<option value="g${g.id}" ${previewSel === 'g' + g.id ? 'selected' : ''}>Gruppe: ${esc(g.name)}</option>`), ...fixtures.map((f) => `<option value="f${f.id}" ${previewSel === 'f' + f.id ? 'selected' : ''}>${esc(f.name)}</option>`)].join('');
    ui.edit.innerHTML = `
      <div class="row"><input data-name class="nameinput" value="${esc(current.name)}" maxlength="60" aria-label="Name"><span class="muted small">${t ? t.label : esc(current.type)}</span>
        <span class="grow"></span><button data-del class="danger">Löschen</button></div>
      ${current.fanning ? '<p class="muted small">Diese Palette hat in QLC+ einen Verlauf über mehrere Lampen; hier wird nur der Startwert geändert.</p>' : ''}
      ${current.editable ? valueControls(current) : '<p class="muted small">Diese Palettenart lässt sich nur in QLC+ bearbeiten.</p>'}
      <div class="row"><label>Ausprobieren an <select data-prev><option value="">– Lampe oder Gruppe –</option>${opts}</select></label>
        <label class="pallvl" title="Dimmer der Lampen beim Ausprobieren (die Palette selbst ändert sich nicht)">Helligkeit <input type="range" data-plevel min="0" max="255" value="${previewLevel}"><b>${Math.round(previewLevel / 2.55)} %</b></label>
        <button data-release ${preview ? '' : 'disabled'}>Freigeben</button></div>
      <p class="muted small">Ausprobieren setzt die Lampen sofort (mit Vorrang vor laufenden Szenen), bis „Freigeben“.</p>`;
  }

  async function showPreview() {
    if (!preview || !current) return;
    try {
      const values = await paletteValues(api, current.id, preview);
      // Dimmer der Lampen auf die gewählte Helligkeit (außer die Palette setzt ihn selbst, z. B. Helligkeits-Palette)
      const set = new Set(values.map((v) => v.fixture + ':' + v.channel));
      for (const id of preview) {
        const f = (ctx.st?.show?.fixtures || []).find((x) => x.qlcId === id); if (!f) continue;
        f.channels.forEach((c, ch) => { if (c.role === 'dimmer' && !set.has(id + ':' + ch)) values.push({ fixture: id, channel: ch, value: previewLevel }); });
      }
      if (values.length) await api.call('engine.override.set', { key: PREVIEW_KEY, values });
      else banner('Diese Lampen haben keine passenden Kanäle für diese Palette.', 'bad');
    } catch (e) { banner(e.message, 'bad'); }
  }
  async function release() { preview = null; previewSel = ''; await api.call('engine.override.clear', { key: PREVIEW_KEY }).catch(() => {}); render(); }

  async function save(params) {
    try {
      current = await api.call('palette.update', { id: current.id, ...params });
      shown = JSON.stringify(current);   // die Felder zeigen schon den neuen Stand
      const i = list.findIndex((p) => p.id === current.id); if (i >= 0) list[i] = current;
      renderList(); showPreview();
    } catch (e) { banner(e.message, 'bad'); }
  }
  function colorFromUi() {
    const hex = ui.edit.querySelector('[data-color]').value;
    const w = [...ui.edit.querySelectorAll('[data-wauv]')].map((r) => Number(r.value));
    return w.some(Boolean) ? hex + w.map((x) => x.toString(16).padStart(2, '0')).join('') : hex;
  }

  box.addEventListener('click', async (e) => {
    const t = e.target;
    const li = t.closest('button[data-id]');
    if (li) { current = list.find((p) => p.id === Number(li.dataset.id)) || null; renderList(); render(); if (preview) showPreview(); return; }
    if (t.closest('[data-new]')) {
      const type = box.querySelector('[data-newtype]').value;
      const name = prompt('Name der neuen Palette:', PALETTE_TYPES[type].label); if (!name) return;
      try { current = await api.call('palette.create', { type, name, values: PALETTE_TYPES[type].def }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (t.hasAttribute('data-release')) { release(); return; }
    if (t.hasAttribute('data-del')) {
      if (!confirm(`Palette „${current.name}“ löschen? Szenen, die sie in QLC+ verwenden, verlieren sie (Rückgängig über ☰).`)) return;
      try { await api.call('palette.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  let plTimer = 0;
  box.addEventListener('input', (e) => {
    const r = e.target; if (r.type !== 'range') return;
    if (r.hasAttribute('data-plevel')) {   // Helligkeit fürs Ausprobieren: sofort sichtbar (gedrosselt)
      previewLevel = Number(r.value); r.nextElementSibling.textContent = Math.round(previewLevel / 2.55) + ' %';
      clearTimeout(plTimer); plTimer = setTimeout(showPreview, 80); return;
    }
    r.nextElementSibling.textContent = current?.type === 'Dimmer' ? Math.round(r.value / 2.55) + ' %' : r.value;
  });
  box.addEventListener('change', (e) => {
    const t = e.target; if (!current) return;
    if (t.hasAttribute('data-name')) { if (t.value.trim()) save({ name: t.value.trim() }); return; }
    if (t.hasAttribute('data-plevel')) return;
    if (t.hasAttribute('data-prev')) {
      if (!t.value) { release(); return; }
      const id = Number(t.value.slice(1)); previewSel = t.value;
      preview = t.value[0] === 'g' ? (groups.find((g) => g.id === id)?.fixtures || []) : [id];
      box.querySelector('[data-release]').disabled = false;
      showPreview(); return;
    }
    if (t.hasAttribute('data-color') || t.hasAttribute('data-wauv')) { save({ values: [colorFromUi()] }); return; }
    if (t.hasAttribute('data-v')) {
      const vals = [...ui.edit.querySelectorAll('[data-v]')].map((r) => Number(r.value));
      save({ values: vals });
    }
  });
  api.on('palette.list', () => { if (!box.hidden) loadList().catch(() => {}); });
  return {
    show() { loadList().catch((e) => banner(e.message, 'bad')); },
    hide() { if (preview) release(); },
  };
}
