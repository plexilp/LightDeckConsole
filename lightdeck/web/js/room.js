// LightDeck Console – Bereich „Raum“ (ab Techniker): Raum, Möbel und Lampenpositionen bearbeiten.
// Neue Datei für LightDeck Console (Apache-2.0). Raum-Editor, Raum-Einstellungen und Bühnenansicht stammen aus dem DMX Simulator
// (sim/roomedit.js, sim/venueui.js, sim/stage.js). Gespeichert wird im Projekt (Abschnitt <LightDeck>, Schlüssel "simulator").
import { RoomEditor, arrangeItems } from '../sim/roomedit.js';
import { mountVenue } from '../sim/venueui.js';
import { normalizeVenue, cameraPresets } from '../sim/venue.js';
import { isMoving, headCount } from '../sim/fixtures.js';
import { smartLook, isLong, setRotation } from '../sim/smartlamp.js';
import { simulatorExtra } from './show.js';
import { t } from './i18n.js';
import { infoTip } from './pagekit.js';
import { openEnvDialog } from './envdialog.js';
import { uiConfirm } from './uidialog.js';
import { ROOMS, scaleFixtures, lampsOutside } from '../sim/rooms.js';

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
        $('#roomSaved').textContent = t('gespeichert');
      } catch (e) { $('#roomSaved').textContent = ''; banner(t('Raum nicht gespeichert: {error}', { error: e.message }), 'bad'); }
    }, 600);
  }

  const editor = new RoomEditor({ venue: () => st.show.venue, save, onChange: () => { venueUi.renderObjects(); updateArrange(); } });
  const venueUi = mountVenue({ venue: () => st.show.venue, setVenue: (v) => { st.show.venue = normalizeVenue(v); fillCamPresets(); }, save, toast: (msg, k) => banner(msg, k === 'bad' ? 'bad' : ''), editor });

  // ⓘ: was „Lampen“ und „Möbel & Raum“ bedeuten (Redesign R5)
  $('#roomWhat').insertAdjacentHTML('afterend', infoTip(t('Lampen: Lampen im Raum antippen, ziehen und einstellen (Position, Ausrichtung, Name). Möbel & Raum: Altar, Orgel, Wände, Bühne und eigene 3D-Modelle setzen – das Raumbild zeigt dann, wie das Licht im echten Raum wirkt.'), 'Raum'));
  // ---------------------------------------------------------------- Ansicht und was bearbeitet wird
  function setView(mode) {
    const stage = getStage();
    stage.mode = mode;
    document.querySelectorAll('#viewMode button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    $('#camPreset').hidden = mode !== '3d'; $('#camHome').hidden = mode !== '3d';
    $('#planFit').hidden = mode !== 'plan';
    $('#stageHint').textContent = mode === '3d' ? (editor.active ? t('Möbel antippen und ziehen: verschieben · Strg+Klick: mehrere · freie Fläche ziehen: drehen')
      : t('Ziehen: drehen · Lampe ziehen: verschieben · Strg+Klick: mehrere'))
      : editor.active ? t('Möbel ziehen · Ecken: Größe · Rahmen: mehrere · R: drehen · Entf: löschen · Strg+Z: zurück')
        : t('Lampe ziehen · Rahmen: mehrere · Umschalt: gerade · Rad/2 Finger: Zoom · rechte Taste/Finger: schieben');
    updateAxisUi();
  }
  function setWhat(what) {
    document.querySelectorAll('#roomWhat button').forEach((b) => b.classList.toggle('on', b.dataset.w === what));
    $('#roomLamps').hidden = what !== 'lamps'; $('#roomRoom').hidden = what !== 'room';
    editor.active = what === 'room';
    if (!editor.active) editor.clear(); else clearLamps();
    updateArrange();
    /* Möbel öffnen im Grundriss (dort auch Größe und Rahmen); verschieben geht auch in 3D */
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
  // ---------------------------------------------------------------- mehrere anordnen (Lampen oder Möbel)
  const lampUndo = [];
  function updateArrange() {
    const bar = $('#arrangeBar'); if (!bar) return;
    const n = editor.active ? editor.sel.size : sel.size;
    bar.hidden = n < 2;
    if (n < 2) return;
    let refName = '';
    if (editor.active) { const ids = [...editor.sel]; refName = editor.objects.find((o) => o.id === ids[ids.length - 1])?.name || ''; }
    else refName = fixture()?.name || '';
    $('#arrangeInfo').textContent = editor.active ? t('{n} Objekte · Bezug: {name}', { n, name: refName }) : t('{n} Lampen · Bezug: {name}', { n, name: refName });
    bar.querySelector('[data-arr="aligny"]').hidden = editor.active;
    bar.querySelector('[data-arr="undo"]').disabled = editor.active ? !editor.undoStack.length : !lampUndo.length;
  }
  $('#arrangeBar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-arr]'); if (!b) return;
    const kind = b.dataset.arr;
    if (editor.active) { if (kind === 'undo') editor.undo(); else editor.arrange(kind); updateArrange(); return; }
    const list = st.show.fixtures.filter((f) => sel.has(f.id));
    if (kind === 'undo') {
      const snap = lampUndo.pop(); if (!snap) return;
      for (const [id, p] of snap) { const f = st.show.fixtures.find((x) => x.id === id); if (f) Object.assign(f, p); }
    } else {
      lampUndo.push(list.map((f) => [f.id, { x: f.x, y: f.y, z: f.z }])); if (lampUndo.length > 30) lampUndo.shift();
      arrangeItems(list, kind, fixture());
      const v = st.show.venue;
      for (const f of list) { f.x = Math.max(-v.width / 2 - 3, Math.min(v.width / 2 + 3, f.x)); f.y = Math.max(0, Math.min(v.height, f.y)); f.z = Math.max(-2, Math.min(v.depth + 6, f.z)); }
    }
    renderForm(); save();
  });
  function clearLamps() { if (selected || sel.size) { sel.clear(); selected = null; renderForm(); } }

  function fillCamPresets() {
    const p = cameraPresets(st.show.venue);
    $('#camPreset').innerHTML = `<option value="">${t('Blickwinkel …')}</option>` + (st.show.venue.homeCamera ? `<option value="home">${t('⌂ Start-Blickwinkel')}</option>` : '')
      + Object.entries(p).map(([k, x]) => `<option value="${k}">${esc(x.label)}</option>`).join('');
  }
  $('#camHome').addEventListener('click', () => {
    const c = st.show.venue.camera; if (!c) return;
    st.show.venue.homeCamera = { yaw: c.yaw, pitch: c.pitch, dist: c.dist, tx: c.tx, ty: c.ty, tz: c.tz };
    save(); fillCamPresets();
    banner(t('Start-Blickwinkel gespeichert – mit ihm beginnt die 3D-Ansicht beim Öffnen.')); setTimeout(() => banner(''), 3000);
  });
  $('#viewMode').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setView(b.dataset.v); });
  $('#roomWhat').addEventListener('click', (e) => { const b = e.target.closest('button[data-w]'); if (b) setWhat(b.dataset.w); });
  $('#camPreset').addEventListener('change', (e) => {
    const p = e.target.value === 'home' ? { cam: st.show.venue.homeCamera } : cameraPresets(st.show.venue)[e.target.value];
    if (p) { Object.assign(st.show.venue.camera, p.cam); localStorage.setItem('ldc.camera', JSON.stringify(st.show.venue.camera)); save(); }
    e.target.value = '';
  });

  // ---------------------------------------------------------------- Umgebung laden: nur den Raum ersetzen (Lampen, Szenen … bleiben)
  async function loadEnvironment() {
    const r = await openEnvDialog({ mode: 'replace', show: st.show });
    if (!r?.venue) return;
    const n = st.show.venue.objects.length;
    if (!(await uiConfirm(t('Der Raum wird durch „{name}“ ersetzt: Maße, Wände, Farben und alle {n} Möbel und Objekte. Lampen, Szenen, Gruppen und Layouts bleiben. Fortfahren?',
      { name: ROOMS[r.key]?.label || r.key, n }), { danger: true, ok: t('Raum ersetzen') }))) return;
    editor.checkpoint();
    if (r.keep === 'scale') {
      const pos = new Map(scaleFixtures(st.show.fixtures, st.show.venue, r.venue).map((p) => [p.id, p]));
      for (const f of st.show.fixtures) { const p = pos.get(f.id); if (p) { f.x = p.x; f.y = p.y; f.z = p.z; if (p.target) f.target = p.target; } }
    }
    st.show.venue = normalizeVenue(r.venue);
    fillCamPresets(); editor.clear(); venueUi.render(); renderForm(); save();
    getStage().planReset?.(); getStage().dirty = true;
    const out = lampsOutside(st.show.fixtures, st.show.venue);
    if (out.length) banner(t('Umgebung „{name}“ geladen. Diese Lampen stehen jetzt außerhalb des Raums – bitte im Grundriss verschieben: {list}',
      { name: ROOMS[r.key]?.label || r.key, list: out.slice(0, 12).map((f) => f.name).join(', ') + (out.length > 12 ? ' …' : '') }), 'bad', 15000);
    else banner(t('Umgebung „{name}“ geladen – Lampen, Szenen und Layouts sind geblieben.', { name: ROOMS[r.key]?.label || r.key }), '', 4000);
  }
  $('#venueEnv').addEventListener('click', () => loadEnvironment().catch((e) => banner(e.message, 'bad')));

  // ---------------------------------------------------------------- Lampe: Position, Montage, Ausrichtung
  const fixture = () => st.show.fixtures.find((f) => f.id === selected) || null;
  function renderForm() {
    const f = fixture();
    updateArrange();
    window.dispatchEvent(new Event('ldc:where'));   /* Brotkrumen „Raum › Lampen › …“ (orient.js) */
    $('#fxEmpty').hidden = !!f; form.hidden = !f;
    if (!f) return;
    $('#fxTitle').textContent = sel.size > 1 ? t('{n} Lampen gewählt – eingegebene Werte gelten für alle', { n: sel.size }) : `${f.name} · U${f.universe}·${f.address}`;
    for (const el of form.elements) if (el.name) fillField(el, f);
    const moving = isMoving(f);
    form.querySelectorAll('.mov').forEach((el) => { el.hidden = !moving; });
    form.querySelectorAll('.stat').forEach((el) => { el.hidden = moving; });
    form.querySelectorAll('.multi').forEach((el) => { el.hidden = headCount(f) < 2 || !!smartLook(f); });
    // Smart-Home-Lampe: Bauform, Reichweite, bei Leisten Länge und Drehung; leere Felder zeigen die Vorgabe der Bauform
    const lk = smartLook(f);
    form.querySelectorAll('.smart').forEach((el) => { el.hidden = !lk || (el.classList.contains('smartlong') && !isLong(lk.shape)); });
    form.elements.beamAngle.max = lk ? '360' : '120';
    if (lk) {
      for (const k of ['range', 'length']) { const el = form.elements[k]; if (document.activeElement !== el && el.value === '') el.placeholder = String(round(lk[k])); }
      if (document.activeElement !== form.elements.beamAngle && same((x) => smartLook(x)?.beamAngle).ok) form.elements.beamAngle.value = String(lk.beamAngle);   // wirksamer Winkel
      if (document.activeElement !== form.elements.rotation && f.rotation === undefined) form.elements.rotation.value = '0';
    }
    fillTarget(f);
  }
  // mehrere gewählt: gleicher Wert bei allen → anzeigen, sonst leer mit „verschieden“ (Eingabe setzt ihn dann bei allen)
  const chosen = () => st.show.fixtures.filter((x) => sel.has(x.id));
  const same = (get) => { const l = chosen(); if (l.length < 2) return { ok: true }; const v = l.map(get); return v.every((x) => JSON.stringify(x) === JSON.stringify(v[0])) ? { ok: true } : { ok: false }; };
  function fillField(el, f) {
    if (document.activeElement === el) return;
    const mixed = !same((x) => x[el.name]).ok;
    if (el.type === 'checkbox') { el.indeterminate = mixed; el.checked = !mixed && !!f[el.name]; return; }
    if (el.type === 'color') { el.value = f[el.name] || '#ffffff'; return; }
    if (el.tagName === 'SELECT') { el.value = mixed ? '' : (f[el.name] ?? ''); if (mixed) el.selectedIndex = -1; return; }
    el.placeholder = mixed ? t('verschieden') : (el.dataset.ph ?? el.placeholder);
    el.value = mixed ? '' : (typeof f[el.name] === 'number' ? round(f[el.name]) : (f[el.name] ?? ''));
  }
  function fillTarget(f) {
    form.querySelectorAll('[data-t]').forEach((el) => {
      if (document.activeElement === el) return;
      const k = el.dataset.t, mixed = !same((x) => (x.target ? round(x.target[k] ?? 1) : null)).ok;
      el.value = mixed ? '' : (f.target ? round(f.target[k] ?? 1) : '');
      el.placeholder = mixed ? t('versch.') : ({ x: 'X', y: t('Höhe'), z: 'Z' })[k];
    });
  }
  form.addEventListener('input', (e) => {
    const f = fixture(), el = e.target;
    if (!f) return;
    const all = chosen().length ? chosen() : [f];
    if (el.dataset.t) {
      if (el.value === '') return;
      // nur die eingegebene Koordinate ändern, die anderen behält jede Lampe (mehrere: z. B. alle auf dieselbe Zielhöhe)
      const k = el.dataset.t, v = parseFloat(el.value);
      for (const x of all) { const cur = x.target || getStage().targetOf(x); x.target = { x: cur.x, y: cur.y ?? 1, z: cur.z, [k]: v }; }
    } else if (el.name) {
      if (el.type === 'checkbox') for (const x of all) x[el.name] = el.checked;
      else if (el.type === 'number') {
        if (el.value === '') return;
        const v = parseFloat(el.value);
        if (el.name === 'rotation') { for (const x of all) setRotation(x, v); save(); return; }   // Zielpunkt dreht mit
        for (const x of all) x[el.name] = v;   // gilt genau so für alle (z. B. X = 0: alle auf die Mittelachse)
      } else for (const x of all) x[el.name] = el.value;
      if (el.name === 'shape') { for (const x of all) if (!el.value) delete x.shape; renderForm(); }
      if ((el.name === 'range' || el.name === 'length') && el.value !== '') for (const x of all) x[el.name] = Math.max(0.1, Math.min(el.name === 'range' ? 30 : 20, x[el.name]));
    } else return;
    save();
  });
  /** Leisten der Auswahl drehen (Knopf ⟳ 90°, Taste R) */
  function rotateStrips(step) {
    const f = fixture(); if (!f) return false;
    const list = (chosen().length ? chosen() : [f]).filter((x) => { const lk = smartLook(x); return lk && isLong(lk.shape); });
    if (!list.length) return false;
    for (const x of list) setRotation(x, (Number(x.rotation) || 0) + step);
    renderForm(); save(); getStage().dirty = true;
    return true;
  }
  $('#btnRot90').onclick = () => rotateStrips(90);
  $('#btnNoTarget').onclick = () => { const f = fixture(); if (!f) return; for (const x of (chosen().length ? chosen() : [f])) delete x.target; save(); fillTarget(f); };

  // Raum-Editor: Tastenkürzel nur im Grundriss und nicht beim Tippen
  window.addEventListener('keydown', (e) => {
    if (st.area !== 'room' || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!editor.active) { // Lampen: Strg+A alle, Esc keine
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) { api_.selectMany(st.show.fixtures.map((f) => f.id)); e.preventDefault(); }
      else if (e.key === 'Escape' && sel.size) { clearLamps(); e.preventDefault(); }
      else if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey && rotateStrips(e.shiftKey ? -15 : 15)) e.preventDefault();
      return;
    }
    if (editor.keydown(e)) e.preventDefault();   // Grundriss und 3D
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
    moved(f) {
      if (f.id !== selected) return;
      for (const k of ['x', 'y', 'z', 'rotation']) { const el = form.elements[k]; if (el) fillField(el, f); }
      fillTarget(f);
    },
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
