// LightDeck Console – Bereich „Raum“ (ab Techniker): Raum, Möbel und Lampenpositionen bearbeiten.
// Neue Datei für LightDeck Console (Apache-2.0). Raum-Editor, Raum-Einstellungen und Bühnenansicht stammen aus dem DMX Simulator
// (sim/roomedit.js, sim/venueui.js, sim/stage.js). Gespeichert wird im Projekt (Abschnitt <LightDeck>, Schlüssel "simulator").
import { RoomEditor } from '../sim/roomedit.js';
import { mountVenue } from '../sim/venueui.js';
import { normalizeVenue, cameraPresets } from '../sim/venue.js';
import { isMoving, headCount } from '../sim/fixtures.js';
import { simulatorExtra } from './show.js';

const round = (v) => Math.round(v * 100) / 100;

/**
 * @param {{api, st, $, esc, banner}} ctx
 * @param {() => import('../sim/stage.js').StageView} getStage
 */
export function mountRoom(ctx, getStage) {
  const { api, st, $, esc, banner } = ctx;
  let selected = null;           // Haupt-Lampe (Formular)
  const sel = new Set();         // alle gewählten Lampen
  let axis = '';                 // '', 'x', 'y', 'z' – Verschieben nur entlang einer Achse
  let multi = false;             // Schalter „Mehrere“: Antippen fügt hinzu/entfernt
  let saveTimer = null;
  let pending = false;   // Änderungen, die noch nicht beim Server sind
  const form = $('#fxForm');

  // ---------------------------------------------------------------- Speichern (gebündelt)
  function save() {
    pending = true;
    clearTimeout(saveTimer);
    $('#roomSaved').textContent = '…';
    const mine = saveTimer = setTimeout(async () => {
      st.ownExtraSave = performance.now(); // eigenes Ereignis project.extra nicht als fremde Änderung behandeln
      try {
        await api.call('project.extra.set', { key: 'simulator', value: simulatorExtra(st.show) });
        if (saveTimer === mine) pending = false; // währenddessen keine neue Änderung
        $('#roomSaved').textContent = 'gespeichert';
      } catch (e) { $('#roomSaved').textContent = ''; banner('Raum nicht gespeichert: ' + e.message, 'bad'); }
    }, 600);
  }

  const editor = new RoomEditor({ venue: () => st.show.venue, save, onChange: () => venueUi.renderObjects() });
  const venueUi = mountVenue({ venue: () => st.show.venue, setVenue: (v) => { st.show.venue = normalizeVenue(v); fillCamPresets(); }, save, toast: (t, k) => banner(t, k === 'bad' ? 'bad' : ''), editor });

  // ---------------------------------------------------------------- Ansicht und was bearbeitet wird
  function setView(mode) {
    const stage = getStage();
    stage.mode = mode;
    document.querySelectorAll('#viewMode button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    $('#camPreset').hidden = mode !== '3d';
    $('#planFit').hidden = mode !== 'plan';
    $('#stageHint').textContent = mode === '3d' ? 'Ziehen: drehen · Lampe ziehen: verschieben · Strg+Klick: mehrere'
      : editor.active ? 'Möbel ziehen · Ecken: Größe · Rahmen: mehrere · R: drehen · Entf: löschen · Strg+Z: zurück'
        : 'Lampe ziehen · Rahmen: mehrere · Umschalt: gerade · Rad/2 Finger: Zoom · rechte Taste/Finger: schieben';
    updateAxisUi();
  }
  function setWhat(what) {
    document.querySelectorAll('#roomWhat button').forEach((b) => b.classList.toggle('on', b.dataset.w === what));
    $('#roomLamps').hidden = what !== 'lamps'; $('#roomRoom').hidden = what !== 'room';
    editor.active = what === 'room';
    if (!editor.active) editor.clear(); else clearLamps();
    if (editor.active) { venueUi.render(); setView('plan'); } else setView(getStage().mode);
  }
  // ---------------------------------------------------------------- Achse sperren, mehrere wählen
  function updateAxisUi() {
    // Möbel haben im Grundriss keine Höhe zum Ziehen
    const noY = editor.active;
    if (noY && axis === 'y') axis = '';
    editor.axis = axis;
    document.querySelectorAll('#roomAxis button').forEach((b) => { b.classList.toggle('on', b.dataset.a === axis); b.hidden = noY && b.dataset.a === 'y'; });
    const m = $('#roomMulti'); m.classList.toggle('on', multi); m.setAttribute('aria-pressed', String(multi));
    editor.multi = multi;
  }
  $('#roomAxis').addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (!b) return; axis = b.dataset.a; updateAxisUi(); });
  $('#roomMulti').addEventListener('click', () => { multi = !multi; updateAxisUi(); });
  $('#planFit').addEventListener('click', () => getStage().planReset());
  function clearLamps() { if (selected || sel.size) { sel.clear(); selected = null; renderForm(); } }

  function fillCamPresets() {
    const p = cameraPresets(st.show.venue);
    $('#camPreset').innerHTML = '<option value="">Blickwinkel …</option>' + Object.entries(p).map(([k, x]) => `<option value="${k}">${esc(x.label)}</option>`).join('');
  }
  $('#viewMode').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setView(b.dataset.v); });
  $('#roomWhat').addEventListener('click', (e) => { const b = e.target.closest('button[data-w]'); if (b) setWhat(b.dataset.w); });
  $('#camPreset').addEventListener('change', (e) => {
    const p = cameraPresets(st.show.venue)[e.target.value];
    if (p) { Object.assign(st.show.venue.camera, p.cam); localStorage.setItem('ldc.camera', JSON.stringify(st.show.venue.camera)); save(); }
    e.target.value = '';
  });

  // ---------------------------------------------------------------- Lampe: Position, Montage, Ausrichtung
  const fixture = () => st.show.fixtures.find((f) => f.id === selected) || null;
  function renderForm() {
    const f = fixture();
    $('#fxEmpty').hidden = !!f; form.hidden = !f;
    if (!f) return;
    $('#fxTitle').textContent = sel.size > 1 ? `${sel.size} Lampen gewählt – Änderungen gelten für alle (Bezug: ${f.name})` : `${f.name} · U${f.universe}·${f.address}`;
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') el.checked = !!f[el.name];
      else el.value = typeof f[el.name] === 'number' ? round(f[el.name]) : (f[el.name] ?? '');
    }
    const moving = isMoving(f);
    form.querySelectorAll('.mov').forEach((el) => { el.hidden = !moving; });
    form.querySelectorAll('.stat').forEach((el) => { el.hidden = moving; });
    form.querySelectorAll('.multi').forEach((el) => { el.hidden = headCount(f) < 2; });
    fillTarget(f);
  }
  function fillTarget(f) {
    form.querySelectorAll('[data-t]').forEach((el) => { if (document.activeElement !== el) el.value = f.target ? round(f.target[el.dataset.t] ?? 1) : ''; });
  }
  const chosen = () => st.show.fixtures.filter((x) => sel.has(x.id));
  form.addEventListener('input', (e) => {
    const f = fixture(), el = e.target;
    if (!f) return;
    const all = chosen().length ? chosen() : [f];
    if (el.dataset.t) {
      if (el.value === '') return;
      const cur = f.target || getStage().targetOf(f);
      const t = { x: cur.x, y: cur.y ?? 1, z: cur.z, [el.dataset.t]: parseFloat(el.value) };
      for (const x of all) x.target = { ...t };            // mehrere: alle auf denselben Punkt
    } else if (el.name) {
      if (el.type === 'checkbox') for (const x of all) x[el.name] = el.checked;
      else if (el.type === 'number') {
        if (el.value === '') return;
        const v = parseFloat(el.value);
        if (['x', 'y', 'z'].includes(el.name)) { const d = v - f[el.name]; for (const x of all) x[el.name] = round(x[el.name] + d); } // Position: alle um denselben Weg
        else for (const x of all) x[el.name] = v;
      } else for (const x of all) x[el.name] = el.value;
    } else return;
    save();
  });
  $('#btnNoTarget').onclick = () => { const f = fixture(); if (!f) return; for (const x of (chosen().length ? chosen() : [f])) delete x.target; save(); fillTarget(f); };

  // Raum-Editor: Tastenkürzel nur im Grundriss und nicht beim Tippen
  window.addEventListener('keydown', (e) => {
    if (st.area !== 'room' || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!editor.active) { // Lampen: Strg+A alle, Esc keine
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) { api_.selectMany(st.show.fixtures.map((f) => f.id)); e.preventDefault(); }
      else if (e.key === 'Escape' && sel.size) { clearLamps(); e.preventDefault(); }
      return;
    }
    if (getStage().mode !== 'plan') return;
    if (editor.keydown(e)) e.preventDefault();
  });

  const api_ = {
    editor,
    get selected() { return selected; },
    get axis() { return axis; },
    get multi() { return multi; },
    isSelected: (id) => sel.has(id),
    selection: () => [...sel],
    select(id) { sel.clear(); if (id) sel.add(id); selected = id; if (id && editor.active) setWhat('lamps'); renderForm(); },
    toggle(id) {
      if (sel.has(id)) { sel.delete(id); if (selected === id) selected = sel.size ? [...sel].pop() : null; } else { sel.add(id); selected = id; }
      if (selected && editor.active) setWhat('lamps');
      renderForm();
    },
    selectMany(ids, add = false) {
      if (!add) sel.clear();
      for (const id of ids) sel.add(id);
      selected = sel.size ? (ids.length ? ids[ids.length - 1] : [...sel].pop()) : null;
      if (selected && editor.active) setWhat('lamps');
      renderForm();
    },
    setPrimary(id) { if (sel.has(id) && selected !== id) { selected = id; renderForm(); } },
    moved(f) { if (f.id === selected) { for (const k of ['x', 'y', 'z']) { const el = form.elements[k]; if (el && document.activeElement !== el) el.value = round(f[k]); } fillTarget(f); } },
    save,
    /** true, solange eigene Raum-Änderungen noch nicht gespeichert sind (ein Neuladen übernimmt sie dann) */
    get pending() { return pending; },
    show(on) {
      if (on) { fillCamPresets(); venueUi.render(); renderForm(); setWhat(editor.active ? 'room' : 'lamps'); }
      else { editor.active = false; editor.clear(); const s = getStage(); if (s.mode === 'plan') s.mode = '3d'; }
    },
    refresh() {
      for (const id of [...sel]) if (!st.show.fixtures.some((f) => f.id === id)) sel.delete(id);
      if (selected && !sel.has(selected)) selected = sel.size ? [...sel].pop() : null;
      if (st.area === 'room') { venueUi.render(); renderForm(); }
    },
  };
  return api_;
}
