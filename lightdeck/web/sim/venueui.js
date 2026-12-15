// Tab „Raum“: Vorlage, Abmessungen, Wände/Decke, Farben und Objekte (Podest, Altar, Bänke, Säulen …)
import { VENUE_PRESETS, OBJECT_TYPES, MODEL_TYPE, venuePreset, churchLayout, CHURCH_DEFAULTS, supportTop, STANDING } from './venue.js';
import { DRAG_TYPE } from './roomedit.js';
import { meshFromObj, tiltMesh, MAX_BYTES, MAX_TRIS } from './mesh.js';
import { t } from '../js/i18n.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r2 = (v) => Math.round(v * 100) / 100;
/** LightDeck Console: Typname eines Objekts (auch eigene 3D-Modelle) */
const typeLabel = (o) => (o.type === 'model' ? MODEL_TYPE.label : OBJECT_TYPES[o.type]?.label || '');
/** LightDeck Console: alle Modelle zusammen höchstens so groß (Base64), damit der Raum unter der Grenze von project.extra bleibt */
const MAX_MESH_TOTAL = 1.5 * 1024 * 1024;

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
    $('#objPalette').innerHTML = Object.entries(OBJECT_TYPES).map(([k, ty]) => `<button type="button" draggable="true" data-type="${k}"><span class="sw" style="background:${ty.color}"></span>${esc(ty.label)}</button>`).join('');
    renderObjects();
  }
  const PLURAL = { model: t('3D-Modelle'), pew: t('Bänke'), pillar: t('Säulen'), podium: t('Podeste'), chair: t('Stühle'), table: t('Tische'), box: t('Kästen'), person: t('Personen'), altar: t('Altäre'), lectern: t('Ambos'), piano: t('Klaviere') };
  function renderObjects() {
    const v = ctx.venue();
    // Room-Maße können sich durch Ziehen an den Wänden geändert haben
    for (const k of ['width', 'depth']) if (document.activeElement !== $('#venue_' + k)) $('#venue_' + k).value = r2(v[k]);
    const counts = {};
    for (const o of v.objects) counts[o.type] = (counts[o.type] || 0) + 1;
    $('#objTypes').innerHTML = Object.entries(counts).filter(([, n]) => n > 1)
      .map(([ty, n]) => `<button type="button" data-seltype="${ty}" title="${t('alle auswählen')}">${t('alle {what} ({n})', { what: PLURAL[ty] || OBJECT_TYPES[ty]?.label || ty, n })}</button>`).join('');
    renderMeshLib();
    $('#objList').innerHTML = v.objects.map((o) => `<li data-id="${o.id}" class="${ed.sel.has(o.id) ? 'sel' : ''}">
      <span class="sw" style="background:${esc(o.color)}"></span>${esc(o.name)}<small class="muted">${typeLabel(o)} · ${r2(o.w)}×${r2(o.d)}×${r2(o.h)} m</small></li>`).join('')
      || `<li class="muted empty">${t('Keine Objekte – aus der Palette oben in den Grundriss ziehen.')}</li>`;
    const first = document.querySelector('#objList li.sel');
    if (first) { const list = $('#objList'), top = first.offsetTop - list.offsetTop; if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - 20) list.scrollTop = top - 40; }
    $('#objUndo').disabled = !ed.undoStack.length; $('#objRedo').disabled = !ed.redoStack.length;
    renderEditor();
  }
  function renderEditor() {
    const box = $('#objEdit');
    const list = ed.selected();
    if (!list.length) { box.innerHTML = `<p class="muted small">${t('Objekt im Grundriss oder in der Liste anklicken.')}</p>`; return; }
    const actions = `<div class="row"><button type="button" data-act="rotate" title="R">${t('⟳ Drehen 90°')}</button><button type="button" data-act="dup" title="${t('Strg+D')}">${t('Duplizieren')}</button><button type="button" data-act="del" class="danger" title="${t('Entf')}">${t('Löschen')}</button></div>`;
    if (list.length > 1) {
      box.innerHTML = `<p class="objsum">${t('<b>{n} Objekte</b> ausgewählt – im Grundriss gemeinsam ziehen', { n: list.length })}</p>
        <div class="grid2"><label>${t('Farbe für alle')} <input data-all="color" type="color" data-pop value="${esc(list[0].color)}"></label>
        <label>${t('Höhe für alle (m)')} <input data-all="h" type="number" step="0.1" min="0.05" value="${r2(list[0].h)}"></label></div>${actions}`;
    } else if (list[0].type === 'model') {
      // LightDeck Console: eigenes 3D-Modell – Größe über Maßstab oder Höhe, Drehung in Grad
      const o = list[0], mesh = (ctx.venue().meshes || []).find((m) => m.id === o.mesh);
      const num = (k, l, step = 0.1, val = r2(o[k])) => `<label>${l} <input data-o="${k}" type="number" step="${step}" value="${val}"></label>`;
      box.innerHTML = `<div class="grid2">
        <label class="span2">${t('Name')} <input data-o="name" value="${esc(o.name)}"></label>
        ${num('x', t('X (m, Mitte 0)'))}${num('z', t('Abstand Stirnwand Z (m)'))}${num('y', t('Unterkante Y (m)'))}<label>${t('Farbe')} <input data-o="color" type="color" data-pop value="${esc(o.color)}"></label>
        ${num('scale', t('Maßstab (1 = größte Kante 2 m)'), 0.05, Math.round((+o.scale || 1) * 1000) / 1000)}${num('mh', t('Höhe (m)'), 0.05, r2(o.h))}
        ${num('rot', t('Drehung (°)'), 5, Math.round(+o.rot || 0))}<p class="muted small" data-msize>${esc(modelInfo(o, mesh))}</p></div>
        <div class="row"><button type="button" data-act="tilt" title="${t('Für Modelle, die liegen statt stehen (Export mit Z nach oben)')}">${t('↻ Kippen (Z-oben ↔ Y-oben)')}</button></div>${actions}`;
    } else {
      const o = list[0];
      const num = (k, l, step = 0.1) => `<label>${l} <input data-o="${k}" type="number" step="${step}" value="${r2(o[k])}"></label>`;
      const on = STANDING.has(o.type) && o.y > 0.005 && Math.abs(o.y - supportTop(ctx.venue(), o)) < 0.02;
      box.innerHTML = `<div class="grid2">
        <label class="span2">${t('Name')} <input data-o="name" value="${esc(o.name)}"></label>
        ${num('x', t('X (m, Mitte 0)'))}${num('z', t('Abstand Stirnwand Z (m)'))}${num('y', on ? t('Unterkante (steht auf Podest)') : t('Unterkante Y (m)'))}<label>${t('Farbe')} <input data-o="color" type="color" data-pop value="${esc(o.color)}"></label>
        ${num('w', t('Breite (m)'))}${num('d', t('Tiefe (m)'))}${num('h', t('Höhe (m)'))}</div>${actions}`;
    }
    // Eingaben: beim ersten Tippen einen Rückgängig-Punkt setzen
    box.querySelectorAll('input').forEach((el) => {
      let marked = false;
      el.addEventListener('focus', () => { marked = false; });
      el.oninput = () => {
        if (!marked) { ed.checkpoint(); marked = true; }
        if (el.dataset.all) {
          for (const o of list) {
            if (o.type === 'model' && el.dataset.all === 'h') continue;   // Modelle: Höhe kommt aus dem Maßstab
            o[el.dataset.all] = el.type === 'number' ? Math.max(0.05, parseFloat(el.value) || 0.05) : el.value;
          }
        } else {
          const o = list[0], k = el.dataset.o;
          if (o.type === 'model' && ['scale', 'mh', 'rot'].includes(k)) {
            const n = parseFloat(el.value); if (!Number.isFinite(n)) return;
            const mesh = (ctx.venue().meshes || []).find((m) => m.id === o.mesh);
            if (k === 'scale') o.scale = Math.max(0.01, Math.min(100, n));
            else if (k === 'mh') { if (n <= 0 || !mesh?.size?.[1]) return; o.scale = Math.max(0.01, Math.min(100, n / mesh.size[1])); }
            else o.rot = ((n % 360) + 360) % 360;
            ed.refit(o);
            const other = box.querySelector(k === 'mh' ? '[data-o="scale"]' : '[data-o="mh"]');
            if (other && k !== 'rot') other.value = k === 'mh' ? Math.round(o.scale * 1000) / 1000 : r2(o.h);
            const info = box.querySelector('[data-msize]'); if (info) info.textContent = modelInfo(o, mesh);
          } else if (el.type === 'number') { if (el.value === '') return; o[k] = parseFloat(el.value); } else o[k] = el.value;
        }
        ctx.save(); renderListOnly();
        $('#objUndo').disabled = !ed.undoStack.length;
      };
    });
    box.querySelector('[data-act="rotate"]').onclick = () => ed.rotate();
    const tiltBtn = box.querySelector('[data-act="tilt"]');
    if (tiltBtn) tiltBtn.onclick = () => {
      const o = list[0], v = ctx.venue(), i = (v.meshes || []).findIndex((m) => m.id === o.mesh);
      if (i < 0) return;
      v.meshes[i] = tiltMesh(v.meshes[i]);
      for (const p of v.objects) if (p.type === 'model' && p.mesh === o.mesh) { ed.refit(p); p.y = supportTop(v, p); }
      ctx.save(); renderEditor(); renderListOnly();
    };
    box.querySelector('[data-act="dup"]').onclick = () => ed.duplicate();
    box.querySelector('[data-act="del"]').onclick = () => ed.remove();
  }
  function renderListOnly() {
    const v = ctx.venue();
    for (const li of document.querySelectorAll('#objList li[data-id]')) {
      const o = v.objects.find((x) => x.id === li.dataset.id);
      if (o) li.querySelector('small').textContent = `${typeLabel(o)} · ${r2(o.w)}×${r2(o.d)}×${r2(o.h)} m`;
    }
  }

  $('#venueLoad').onclick = () => {
    const kind = $('#venuePreset').value;
    if (!confirm(t('Raum „{name}“ laden? Abmessungen und Objekte werden ersetzt, die Lampen bleiben, wo sie sind.', { name: VENUE_PRESETS[kind] }))) return;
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
    const pillars = v.objects.filter((o) => o.type === 'pillar').length;
    ctx.toast(p.gallery > 0 ? t('Kirche aufgebaut: {n} Bänke, {steps} Altarstufen, {pillars} Pfeiler, Empore', { n, steps: p.steps, pillars })
      : t('Kirche aufgebaut: {n} Bänke, {steps} Altarstufen, {pillars} Pfeiler', { n, steps: p.steps, pillars }));
  };
  // Palette: anklicken = in die Raummitte, ziehen = an die Stelle im Grundriss
  $('#objPalette').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]'); if (!b) return;
    const v = ctx.venue();
    ed.add(b.dataset.type, 0, Math.min(v.depth / 2, 6));
    ctx.toast(t('„{name}“ eingefügt – im Grundriss an die richtige Stelle ziehen', { name: OBJECT_TYPES[b.dataset.type].label }));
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
  // ---------------------------------------------------------------- LightDeck Console: eigene 3D-Modelle (.obj)
  function modelInfo(o, mesh) {
    return t('{w} × {d} × {h} m · {n} Dreiecke', { w: r2(o.w), d: r2(o.d), h: r2(o.h), n: mesh?.t ?? '?' });
  }
  /** Modelle im Raum: antippen = noch einmal einsetzen (nicht mehr benutzte fallen beim Speichern weg) */
  function renderMeshLib() {
    const el = $('#meshLib'); if (!el) return;
    const v = ctx.venue(), meshes = v.meshes || [];
    el.innerHTML = meshes.length ? `<span class="lbl">${t('Eigene Modelle:')}</span>` + meshes.map((m) => {
      const n = v.objects.filter((o) => o.type === 'model' && o.mesh === m.id).length;
      return `<button type="button" data-mesh="${esc(m.id)}" title="${t('Noch einmal einsetzen')}">＋ ${esc(m.name || MODEL_TYPE.label)} <small>${n ? '×' + n : t('(nicht benutzt)')}</small></button>`;
    }).join('') : '';
  }
  async function importMeshFile(file) {
    if (!file) return;
    if (!/\.obj$/i.test(file.name)) { ctx.toast(t('Bitte eine Wavefront-Datei (.obj) wählen.'), 'bad'); return; }
    if (file.size > MAX_BYTES) { ctx.toast(t('Die Datei ist zu groß (höchstens {mb} MB).', { mb: MAX_BYTES / 1024 / 1024 }), 'bad'); return; }
    const v = ctx.venue();
    let res;
    try {
      const name = file.name.replace(/\.obj$/i, '').slice(0, 60);
      res = meshFromObj(await file.text(), { zUp: $('#meshZup')?.checked, name });
    } catch (e) { ctx.toast(t('3D-Modell nicht eingelesen: {error}', { error: e.message }), 'bad'); return; }
    const total = (v.meshes || []).reduce((a, m) => a + m.v.length + m.f.length, 0) + res.mesh.v.length + res.mesh.f.length;
    if (total > MAX_MESH_TOTAL) { ctx.toast(t('Zu viele oder zu große 3D-Modelle im Raum – bitte erst ein anderes entfernen.'), 'bad'); return; }
    (v.meshes ||= []).push(res.mesh);
    ed.addModel(res.mesh.id, 0, Math.min(v.depth / 2, 6));
    ctx.toast(res.from > res.mesh.t ? t('3D-Modell „{name}“ eingefügt, vereinfacht von {from} auf {n} Dreiecke (höchstens {max}).', { name: res.mesh.name, from: res.from, n: res.mesh.t, max: MAX_TRIS })
      : t('3D-Modell „{name}“ eingefügt: {n} Dreiecke. Größe unter „Maßstab“ oder „Höhe“ anpassen.', { name: res.mesh.name, n: res.mesh.t }));
  }
  $('#meshAdd')?.addEventListener('click', () => $('#meshFile').click());
  $('#meshFile')?.addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; importMeshFile(f); });
  $('#meshLib')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mesh]'); if (!b) return;
    ed.addModel(b.dataset.mesh, 0, Math.min(ctx.venue().depth / 2, 6));
  });
  // .obj in den Bereich „Möbel & Raum“ oder auf den Grundriss/die 3D-Ansicht ziehen
  const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  for (const el of [$('#roomRoom'), $('#stage')]) {
    if (!el) continue;
    el.addEventListener('dragover', (e) => { if (ed.active && hasFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    el.addEventListener('drop', (e) => {
      if (!ed.active || !hasFile(e)) return;
      const f = [...e.dataTransfer.files].find((x) => /\.obj$/i.test(x.name));
      e.preventDefault();
      if (f) importMeshFile(f); else ctx.toast(t('Bitte eine Wavefront-Datei (.obj) wählen.'), 'bad');
    });
  }
  $('#objUndo').onclick = () => ed.undo();
  $('#objRedo').onclick = () => ed.redo();

  return { render, renderObjects };
}
