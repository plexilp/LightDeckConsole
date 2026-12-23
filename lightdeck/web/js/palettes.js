// LightDeck Console – Paletten (Einrichten): gespeicherte Farben, Helligkeiten, Positionen, Zoom, Gobos.
// Neue Datei für LightDeck Console (Apache-2.0). API: palette.list/create/update/delete/values, engine.override.set/clear.
import { listTools, sortedFor } from './listsort.js';
import { t } from './i18n.js';
import { pageHead, edHead, moreMenu, mi, emptyCard, infoTip } from './pagekit.js';
import { openSuggest } from './suggest.js';
import { uiConfirm, uiPrompt } from './uidialog.js';
/** Weiß/Amber/UV einer Farbpalette als kurzer Hinweis neben der Farbe */
const wauvText = (w) => (w.some(Boolean) ? t('Weiß {w} · Amber {a} · UV {uv} (in der Farbauswahl unter „Regler“)', { w: w[0], a: w[1], uv: w[2] })
  : t('Weiß, Amber und UV stellst du in der Farbauswahl unter „Regler“ ein (für Lampen mit diesen Kanälen).'));
// Paletten sind die von QLC+ 5 – sie erscheinen auch dort und lassen sich in Szenen und im Schnellzugriff anwenden.

export const PALETTE_TYPES = {
  Color: { label: t('Farbe'), icon: '🎨', def: ['#ff8000'] },
  Dimmer: { label: t('Helligkeit'), icon: '☀', def: [255] },
  PanTilt: { label: t('Position (Pan/Tilt)'), icon: '✥', def: [270, 135] },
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
  box.innerHTML = `${pageHead({ primary: `<select data-newtype aria-label="${t('Art der neuen Palette')}">${Object.entries(PALETTE_TYPES).map(([k, pt]) => `<option value="${k}">${pt.icon} ${pt.label}</option>`).join('')}</select>
      <button class="primary" data-new>＋ ${t('Neue Palette')}</button>`, extra: `<button type="button" data-suggest title="${t('Paletten für Farben, Helligkeit und Positionen aus deinen Lampen vorschlagen – mit Haken auswählen')}">${t('✨ Gruppen & Paletten vorschlagen')}</button>`,
      tip: t('Gespeicherte Farben, Helligkeiten und Positionen – in Szenen und im Schnellzugriff mit einem Tipp anwenden.'), topic: 'Paletten' })}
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
      ${esc(p.name)} <small class="muted">${esc(paletteSummary(p))}</small></button></li>`).join('') || `<li class="muted small">${t('Noch keine Paletten.')}</li>`;
  }

  function valueControls(p) {
    const v = p.values;
    const rng = (i, min, max, label, unit = '') => `<label>${label} <span class="rng"><input type="range" data-v="${i}" min="${min}" max="${max}" value="${v[i] ?? 0}"><b>${v[i] ?? 0}${unit}</b></span></label>`;
    switch (p.type) {
      case 'Color': {
        const s = String(v[0] || '#ffffff');
        const wauv = s.length === 13 ? [7, 9, 11].map((o) => parseInt(s.slice(o, o + 2), 16)) : [0, 0, 0];
        // Farbe mit der eigenen Farbauswahl: Reiter „Regler“ hat R/G/B und Weiß, Amber, UV (für Lampen mit diesen Kanälen)
        return `<label>${t('Farbe')} <input type="color" data-pop data-color value="${esc(s.slice(0, 7))}" data-chans="r,g,b,w,a,uv" data-extra="w:${wauv[0]},a:${wauv[1]},uv:${wauv[2]}" data-extra-man="1" data-noauto></label>
          <p class="small muted" data-wauvinfo>${wauvText(wauv)}</p>`;
      }
      case 'Dimmer': return `<label>${t('Helligkeit')} <span class="rng"><input type="range" data-v="0" min="0" max="255" value="${v[0] ?? 255}"><b>${Math.round((v[0] ?? 255) / 2.55)} %</b></span></label>`;
      case 'PanTilt': return `<div class="grid2 mxform">${rng(0, 0, 540, 'Pan (°)')}${rng(1, 0, 270, 'Tilt (°)')}</div>`;
      case 'Pan': return rng(0, 0, 540, 'Pan (°)');
      case 'Tilt': return rng(0, 0, 270, 'Tilt (°)');
      case 'Zoom': return rng(0, 1, 90, t('Abstrahlwinkel (°)'));
      case 'Gobo': return rng(0, 0, 255, t('Gobo-Rad (DMX-Wert)'));
      default: return `<p class="muted small">${t('Diese Palette lässt sich nur in QLC+ bearbeiten.')}</p>`;
    }
  }

  function render() {
    shown = JSON.stringify(current);
    if (!current) { ui.edit.innerHTML = list.length ? `<p class="muted">${t('Links eine Palette wählen oder oben eine neue anlegen.')}</p>` : emptyCard({ icon: '🎨', title: t('Noch keine Paletten'),
      text: t('Paletten sind gespeicherte Farben, Helligkeiten und Positionen, z. B. „Kirchenrot“ oder „Altar-Position“. Sie erscheinen in Szenen und im Schnellzugriff zum Antippen.'),
      actions: [{ attrs: 'data-proxy="#setupPal [data-new]"', label: '＋ ' + t('Erste Palette anlegen'), primary: true }, { attrs: 'data-proxy="#setupPal [data-suggest]"', label: '✨ ' + t('Vorschlagen …') }], topic: 'Paletten' }); return; }
    const pt = PALETTE_TYPES[current.type];
    const opts = [...groups.map((g) => `<option value="g${g.id}" ${previewSel === 'g' + g.id ? 'selected' : ''}>${t('Gruppe: {name}', { name: esc(g.name) })}</option>`), ...fixtures.map((f) => `<option value="f${f.id}" ${previewSel === 'f' + f.id ? 'selected' : ''}>${esc(f.name)}</option>`)].join('');
    ui.edit.innerHTML = `
      ${edHead({ name: `<input data-name class="nameinput" value="${esc(current.name)}" maxlength="60" aria-label="${t('Name')}" translate="no">`, extra: `<span class="muted small">${pt ? pt.label : esc(current.type)}</span>`,
        more: moreMenu([mi('data-del', '🗑', t('Löschen'), t('Palette löschen'), 'danger')], t('Weitere Aktionen für diese Palette')) })}
      ${current.fanning ? `<p class="muted small">${t('Diese Palette hat in QLC+ einen Verlauf über mehrere Lampen; hier wird nur der Startwert geändert.')}</p>` : ''}
      ${current.editable ? valueControls(current) : `<p class="muted small">${t('Diese Palettenart lässt sich nur in QLC+ bearbeiten.')}</p>`}
      <div class="row"><label>${t('Ausprobieren an')} <select data-prev><option value="">${t('– Lampe oder Gruppe –')}</option>${opts}</select></label>
        <label class="pallvl" title="${t('Dimmer der Lampen beim Ausprobieren (die Palette selbst ändert sich nicht)')}">${t('Helligkeit')} <input type="range" data-plevel min="0" max="255" value="${previewLevel}"><b>${Math.round(previewLevel / 2.55)} %</b></label>
        <button data-release ${preview ? '' : 'disabled'}>${t('Freigeben')}</button>${infoTip(t('Ausprobieren setzt die Lampen sofort (mit Vorrang vor laufenden Szenen), bis „Freigeben“.'))}</div>`;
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
      else banner(t('Diese Lampen haben keine passenden Kanäle für diese Palette.'), 'bad');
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
    const inp = ui.edit.querySelector('[data-color]'), hex = inp.value;
    const ex = Object.fromEntries((inp.dataset.extra || '').split(',').filter(Boolean).map((x) => x.split(':')));
    const w = ['w', 'a', 'uv'].map((k) => Math.max(0, Math.min(255, Number(ex[k]) || 0)));
    const info = ui.edit.querySelector('[data-wauvinfo]'); if (info) info.textContent = wauvText(w);
    return w.some(Boolean) ? hex + w.map((x) => x.toString(16).padStart(2, '0')).join('') : hex;
  }

  box.addEventListener('click', async (e) => {
    const el = e.target.closest?.('.ovfmenu button') || e.target;   /* ⋯-Eintrag: Klick auf Symbol/Text zählt für den Knopf */
    const li = el.closest('button[data-id]');
    if (el.closest('[data-suggest]')) { openSuggest(ctx, () => loadList().catch(() => {})); return; }
    if (li) { current = list.find((p) => p.id === Number(li.dataset.id)) || null; renderList(); render(); if (preview) showPreview(); return; }
    if (el.closest('[data-new]')) {
      const type = box.querySelector('[data-newtype]').value;
      const name = (await uiPrompt(t('Name der neuen Palette:'), PALETTE_TYPES[type].label)); if (!name) return;
      try { current = await api.call('palette.create', { type, name, values: PALETTE_TYPES[type].def }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (el.hasAttribute('data-release')) { release(); return; }
    if (el.hasAttribute('data-del')) {
      if (!(await uiConfirm(t('Palette „{name}“ löschen? Szenen, die sie in QLC+ verwenden, verlieren sie (Rückgängig über ☰).', { name: current.name }), { danger: true, ok: t('Löschen') }))) return;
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
    const el = e.target; if (!current) return;
    if (el.hasAttribute('data-name')) { if (el.value.trim()) save({ name: el.value.trim() }); return; }
    if (el.hasAttribute('data-plevel')) return;
    if (el.hasAttribute('data-prev')) {
      if (!el.value) { release(); return; }
      const id = Number(el.value.slice(1)); previewSel = el.value;
      preview = el.value[0] === 'g' ? (groups.find((g) => g.id === id)?.fixtures || []) : [id];
      box.querySelector('[data-release]').disabled = false;
      showPreview(); return;
    }
    if (el.hasAttribute('data-color') || el.hasAttribute('data-wauv')) { save({ values: [colorFromUi()] }); return; }
    if (el.hasAttribute('data-v')) {
      const vals = [...ui.edit.querySelectorAll('[data-v]')].map((r) => Number(r.value));
      save({ values: vals });
    }
  });
  api.on('palette.list', () => { if (!box.hidden) loadList().catch(() => {}); });
  return {
    show() { loadList().catch((e) => banner(e.message, 'bad')); },
    hide() { if (preview) release(); },
    /** Palette direkt öffnen (Suche, orient.js) */
    async select(id) {
      try { await loadList(); } catch (e) { banner(e.message, 'bad'); return; }
      current = list.find((p) => p.id === id) || current;
      renderList(); render();
      ui.list.querySelector('button.on')?.scrollIntoView({ block: 'nearest' });
    },
  };
}
