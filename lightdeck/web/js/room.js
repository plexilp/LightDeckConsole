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
  let selected = null;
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
    $('#stageHint').textContent = mode === '3d' ? 'Ziehen: drehen · Rad: Zoom · Strg: schieben'
      : editor.active ? 'Möbel ziehen · Ecken: Größe · Rahmen: mehrere · R: drehen · Entf: löschen · Strg+Z: zurück' : 'Lampe ziehen · Zielkreuz ziehen: ausrichten';
  }
  function setWhat(what) {
    document.querySelectorAll('#roomWhat button').forEach((b) => b.classList.toggle('on', b.dataset.w === what));
    $('#roomLamps').hidden = what !== 'lamps'; $('#roomRoom').hidden = what !== 'room';
    editor.active = what === 'room';
    if (!editor.active) editor.clear();
    if (editor.active) { venueUi.render(); setView('plan'); } else setView(getStage().mode);
  }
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
    $('#fxTitle').textContent = `${f.name} · U${f.universe}·${f.address}`;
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
  form.addEventListener('input', (e) => {
    const f = fixture(), el = e.target;
    if (!f) return;
    if (el.dataset.t) {
      if (el.value === '') return;
      const cur = f.target || getStage().targetOf(f);
      f.target = { x: cur.x, y: cur.y ?? 1, z: cur.z, [el.dataset.t]: parseFloat(el.value) };
    } else if (el.name) {
      if (el.type === 'checkbox') f[el.name] = el.checked;
      else if (el.type === 'number') { if (el.value === '') return; f[el.name] = parseFloat(el.value); }
      else f[el.name] = el.value;
    } else return;
    save();
  });
  $('#btnNoTarget').onclick = () => { const f = fixture(); if (!f) return; delete f.target; save(); fillTarget(f); };

  // Raum-Editor: Tastenkürzel nur im Grundriss und nicht beim Tippen
  window.addEventListener('keydown', (e) => {
    if (st.area !== 'room' || !editor.active || getStage().mode !== 'plan' || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (editor.keydown(e)) e.preventDefault();
  });

  return {
    editor,
    get selected() { return selected; },
    select(id) { selected = id; if (id && editor.active) setWhat('lamps'); renderForm(); },
    moved(f) { if (f.id === selected) { for (const k of ['x', 'y', 'z']) { const el = form.elements[k]; if (el && document.activeElement !== el) el.value = round(f[k]); } fillTarget(f); } },
    save,
    /** true, solange eigene Raum-Änderungen noch nicht gespeichert sind (ein Neuladen übernimmt sie dann) */
    get pending() { return pending; },
    show(on) {
      if (on) { fillCamPresets(); venueUi.render(); renderForm(); setWhat(editor.active ? 'room' : 'lamps'); }
      else { editor.active = false; editor.clear(); const s = getStage(); if (s.mode === 'plan') s.mode = '3d'; }
    },
    refresh() { if (st.area === 'room') { venueUi.render(); renderForm(); } },
  };
}
