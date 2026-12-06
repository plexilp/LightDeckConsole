// Tab „Raum“: Vorlage, Abmessungen, Wände/Decke, Farben und Objekte (Podest, Altar, Bänke, Säulen …)
import { VENUE_PRESETS, OBJECT_TYPES, venuePreset, churchLayout, CHURCH_DEFAULTS, supportTop, STANDING } from './venue.js';
import { DRAG_TYPE } from './roomedit.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r2 = (v) => Math.round(v * 100) / 100;

/** @param {{venue(): object, setVenue(v), save(), toast(t, k), editor: import('./roomedit.js').RoomEditor}} ctx */
export function mountVenue(ctx) {
  const ed = ctx.editor;

  function render() {
    const v = ctx.venue();
    $('#venuePreset').innerHTML = Object.entries(VENUE_PRESETS).map(([k, l]) => `<option value="${k}" ${v.preset === k ? 'selected' : ''}>${l}</option>`).join('');
    for (const k of ['width', 'depth', 'height']) $('#venue_' + k).value = r2(v[k]);
    for (const k of ['front', 'back', 'left', 'right']) $('#venueWall_' + k).checked = !!v.walls[k];
    $('#venueCeiling').checked = !!v.ceiling;
    $('#venueWallColor').value = v.wallColor; $('#venueFloorColor').value = v.floorColor;
    $('#venueRoof').value = v.roof === 'gable' ? 'gable' : 'flat'; $('#venue_eaves').value = r2(v.eaves ?? v.height);
    $('#venueCeilingColor').value = v.ceilingColor || v.wallColor; const eavesLbl = $('#venue_eaves').closest?.('label'); if (eavesLbl) eavesLbl.hidden = v.roof !== 'gable';
    // Kirchen-Baukasten nur bei „Unsere Kirche“
    $('#churchKit').hidden = v.preset !== 'ourChurch';
    const p = { ...CHURCH_DEFAULTS, ...(v.church || {}) };
    document.querySelectorAll('[data-ck]').forEach((el) => { el.value = p[el.dataset.ck]; });
    $('#objPalette').innerHTML = Object.entries(OBJECT_TYPES).map(([k, t]) => `<button type="button" draggable="true" data-type="${k}"><span class="sw" style="background:${t.color}"></span>${esc(t.label)}</button>`).join('');
    renderObjects();
  }
  const PLURAL = { pew: 'Bänke', pillar: 'Säulen', podium: 'Podeste', chair: 'Stühle', table: 'Tische', box: 'Kästen', person: 'Personen', altar: 'Altäre', lectern: 'Ambos', piano: 'Klaviere' };
  function renderObjects() {
    const v = ctx.venue();
    // Room-Maße können sich durch Ziehen an den Wänden geändert haben
    for (const k of ['width', 'depth']) if (document.activeElement !== $('#venue_' + k)) $('#venue_' + k).value = r2(v[k]);
    const counts = {};
    for (const o of v.objects) counts[o.type] = (counts[o.type] || 0) + 1;
    $('#objTypes').innerHTML = Object.entries(counts).filter(([, n]) => n > 1)
      .map(([t, n]) => `<button type="button" data-seltype="${t}" title="alle auswählen">alle ${PLURAL[t] || OBJECT_TYPES[t]?.label || t} (${n})</button>`).join('');
    $('#objList').innerHTML = v.objects.map((o) => `<li data-id="${o.id}" class="${ed.sel.has(o.id) ? 'sel' : ''}">
      <span class="sw" style="background:${esc(o.color)}"></span>${esc(o.name)}<small class="muted">${OBJECT_TYPES[o.type]?.label || ''} · ${r2(o.w)}×${r2(o.d)}×${r2(o.h)} m</small></li>`).join('')
      || '<li class="muted empty">Keine Objekte – aus der Palette oben in den Grundriss ziehen.</li>';
    const first = document.querySelector('#objList li.sel');
    if (first) { const list = $('#objList'), top = first.offsetTop - list.offsetTop; if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - 20) list.scrollTop = top - 40; }
    $('#objUndo').disabled = !ed.undoStack.length; $('#objRedo').disabled = !ed.redoStack.length;
    renderEditor();
  }
  function renderEditor() {
    const box = $('#objEdit');
    const list = ed.selected();
    if (!list.length) { box.innerHTML = '<p class="muted small">Objekt im Grundriss oder in der Liste anklicken.</p>'; return; }
    const actions = '<div class="row"><button type="button" data-act="rotate" title="R">⟳ Drehen 90°</button><button type="button" data-act="dup" title="Strg+D">Duplizieren</button><button type="button" data-act="del" class="danger" title="Entf">Löschen</button></div>';
    if (list.length > 1) {
      box.innerHTML = `<p class="objsum"><b>${list.length} Objekte</b> ausgewählt – im Grundriss gemeinsam ziehen</p>
        <div class="grid2"><label>Farbe für alle <input data-all="color" type="color" value="${esc(list[0].color)}"></label>
        <label>Höhe für alle (m) <input data-all="h" type="number" step="0.1" min="0.05" value="${r2(list[0].h)}"></label></div>${actions}`;
    } else {
      const o = list[0];
      const num = (k, l, step = 0.1) => `<label>${l} <input data-o="${k}" type="number" step="${step}" value="${r2(o[k])}"></label>`;
      const on = STANDING.has(o.type) && o.y > 0.005 && Math.abs(o.y - supportTop(ctx.venue(), o)) < 0.02;
      box.innerHTML = `<div class="grid2">
        <label class="span2">Name <input data-o="name" value="${esc(o.name)}"></label>
        ${num('x', 'X (m, Mitte 0)')}${num('z', 'Abstand Stirnwand Z (m)')}${num('y', on ? 'Unterkante (steht auf Podest)' : 'Unterkante Y (m)')}<label>Farbe <input data-o="color" type="color" value="${esc(o.color)}"></label>
        ${num('w', 'Breite (m)')}${num('d', 'Tiefe (m)')}${num('h', 'Höhe (m)')}</div>${actions}`;
    }
    // Eingaben: beim ersten Tippen einen Rückgängig-Punkt setzen
    box.querySelectorAll('input').forEach((el) => {
      let marked = false;
      el.addEventListener('focus', () => { marked = false; });
      el.oninput = () => {
        if (!marked) { ed.checkpoint(); marked = true; }
        if (el.dataset.all) {
          for (const o of list) o[el.dataset.all] = el.type === 'number' ? Math.max(0.05, parseFloat(el.value) || 0.05) : el.value;
        } else {
          const o = list[0], k = el.dataset.o;
          if (el.type === 'number') { if (el.value === '') return; o[k] = parseFloat(el.value); } else o[k] = el.value;
        }
        ctx.save(); renderListOnly();
        $('#objUndo').disabled = !ed.undoStack.length;
      };
    });
    box.querySelector('[data-act="rotate"]').onclick = () => ed.rotate();
    box.querySelector('[data-act="dup"]').onclick = () => ed.duplicate();
    box.querySelector('[data-act="del"]').onclick = () => ed.remove();
  }
  function renderListOnly() {
    const v = ctx.venue();
    for (const li of document.querySelectorAll('#objList li[data-id]')) {
      const o = v.objects.find((x) => x.id === li.dataset.id);
      if (o) li.querySelector('small').textContent = `${OBJECT_TYPES[o.type]?.label || ''} · ${r2(o.w)}×${r2(o.d)}×${r2(o.h)} m`;
    }
  }

  $('#venueLoad').onclick = () => {
    const kind = $('#venuePreset').value;
    if (!confirm(`Raum „${VENUE_PRESETS[kind]}“ laden? Abmessungen und Objekte werden ersetzt, die Lampen bleiben, wo sie sind.`)) return;
    ed.checkpoint(); ctx.setVenue(venuePreset(kind)); ed.clear(); render(); ctx.save();
  };
  for (const k of ['width', 'depth', 'height']) $('#venue_' + k).addEventListener('input', (e) => { if (e.target.value === '') return; ctx.venue()[k] = Math.max(2, parseFloat(e.target.value) || 2); ctx.save(); });
  for (const k of ['front', 'back', 'left', 'right']) $('#venueWall_' + k).addEventListener('input', (e) => { ctx.venue().walls[k] = e.target.checked; ctx.save(); });
  $('#venueCeiling').addEventListener('input', (e) => { ctx.venue().ceiling = e.target.checked; ctx.save(); });
  $('#venueWallColor').addEventListener('input', (e) => { ctx.venue().wallColor = e.target.value; ctx.save(); });
  $('#venueFloorColor').addEventListener('input', (e) => { ctx.venue().floorColor = e.target.value; ctx.save(); });
  $('#venueRoof').addEventListener('input', (e) => { const v = ctx.venue(); v.roof = e.target.value; if (v.roof === 'gable' && !(v.eaves < v.height)) v.eaves = Math.round(v.height * 0.5 * 2) / 2; ctx.save(); render(); });
  $('#venue_eaves').addEventListener('input', (e) => { if (e.target.value === '') return; const v = ctx.venue(); v.eaves = Math.max(1, Math.min(v.height, parseFloat(e.target.value) || 1)); ctx.save(); });
  $('#venueCeilingColor').addEventListener('input', (e) => { ctx.venue().ceilingColor = e.target.value; ctx.save(); });
  $('#churchBuild').onclick = () => {
    const p = { ...CHURCH_DEFAULTS, ...(ctx.venue().church || {}) };
    document.querySelectorAll('[data-ck]').forEach((el) => { if (el.tagName === 'SELECT') { p[el.dataset.ck] = el.value; return; } const n = parseFloat(el.value); if (Number.isFinite(n)) p[el.dataset.ck] = n; });
    const keepCam = ctx.venue().camera;
    const v = churchLayout(p);
    if (Math.abs(p.depth - (ctx.venue().depth || 0)) < 0.01) v.camera = keepCam; // Blick behalten, wenn sich die Länge nicht ändert
    ed.checkpoint(); ctx.setVenue(v); ed.clear(); render(); ctx.save();
    const n = v.objects.filter((o) => o.type === 'pew').length;
    ctx.toast(`Kirche aufgebaut: ${n} Bänke, ${p.steps} Altarstufen, ${v.objects.filter((o) => o.type === 'pillar').length} Pfeiler${p.gallery > 0 ? ', Empore' : ''}`);
  };
  // Palette: anklicken = in die Raummitte, ziehen = an die Stelle im Grundriss
  $('#objPalette').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]'); if (!b) return;
    const v = ctx.venue();
    ed.add(b.dataset.type, 0, Math.min(v.depth / 2, 6));
    ctx.toast(`„${OBJECT_TYPES[b.dataset.type].label}“ eingefügt – im Grundriss an die richtige Stelle ziehen`);
  });
  $('#objPalette').addEventListener('dragstart', (e) => {
    const b = e.target.closest('button[data-type]'); if (!b) return;
    e.dataTransfer.setData(DRAG_TYPE, b.dataset.type); e.dataTransfer.effectAllowed = 'copy';
  });
  $('#objList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    if (e.shiftKey || e.ctrlKey || e.metaKey) ed.toggle(li.dataset.id); else ed.select([li.dataset.id]);
  });
  $('#objTypes').addEventListener('click', (e) => { const b = e.target.closest('[data-seltype]'); if (b) ed.selectAll(b.dataset.seltype); });
  $('#objUndo').onclick = () => ed.undo();
  $('#objRedo').onclick = () => ed.redo();

  return { render, renderObjects };
}
