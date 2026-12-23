// Raum bearbeiten im Grundriss: Möbel anklicken, ziehen, Größe an den Ecken ändern, drehen, mehrere per Rahmen wählen,
// aus der Palette hineinziehen, Raumgröße an den Wänden ziehen, Rückgängig/Wiederholen.
// Aktiv, solange der Tab „Raum“ offen ist (app.js setzt editor.active). Die Bühnenansicht (stage.js) reicht im Grundriss
// Zeichnen und Maus/Touch hierher weiter; die Seitenleiste (venueui.js) zeigt dieselbe Auswahl.
import { OBJECT_TYPES, createObject, supportTop, isStanding, snap, rotate90, meshOf, siteBounds } from './venue.js';
import { fitModel } from './mesh.js';
import { t } from '../js/i18n.js';

const GRID = 0.1;          // Raster beim Ziehen (m); Alt = ohne Raster
const HANDLE = 6;          // halbe Kantenlänge der Anfasser (px)
const MIN = 0.1;           // kleinste Objektgröße (m)
export const DRAG_TYPE = 'text/x-dmxsim-object';

export class RoomEditor {
  /** @param {{venue(): object, save(): void, onChange?(): void}} o */
  constructor({ venue, save, onChange }) {
    this.venue = venue; this.save = save; this.onChange = onChange;
    this.active = false;
    this.axis = '';     // LightDeck Console: 'x' | 'z' = nur entlang einer Achse verschieben
    this.multi = false; // LightDeck Console: Schalter „Mehrere“ (Touch) wie Umschalt/Strg
    this.sel = new Set();
    this.undoStack = []; this.redoStack = [];
    this.drag = null; this.band = null; this.info = null;
  }
  get objects() { return this.venue().objects; }
  selected() { return this.objects.filter((o) => this.sel.has(o.id)); }

  // ---------------------------------------------------------------- Auswahl, Verlauf
  select(ids, add = false) {
    if (!add) this.sel.clear();
    for (const id of ids) this.sel.add(id);
    this.onChange?.();
  }
  toggle(id) { if (this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); this.onChange?.(); }
  clear() { if (this.sel.size) { this.sel.clear(); this.onChange?.(); } }
  snapshot() { const v = this.venue(); return JSON.stringify({ objects: v.objects, width: v.width, depth: v.depth }); }
  /** Stand vor einer Änderung merken (für Rückgängig) */
  checkpoint() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }
  restore(s) {
    const d = JSON.parse(s), v = this.venue();
    v.objects = d.objects; v.width = d.width; v.depth = d.depth;
    for (const o of v.objects) if (o.type === 'model') this.refit(o);   // LightDeck Console: Modell kann inzwischen gekippt sein
    for (const id of [...this.sel]) if (!v.objects.some((o) => o.id === id)) this.sel.delete(id);
    this.changed();
  }
  undo() { if (!this.undoStack.length) return false; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); return true; }
  redo() { if (!this.redoStack.length) return false; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); return true; }
  changed() { this.save(); this.onChange?.(); }

  // ---------------------------------------------------------------- Aktionen (auch für Knöpfe in der Seitenleiste)
  add(type, x, z) {
    const v = this.venue();
    this.checkpoint();
    const o = createObject(type, { x: snap(x), z: snap(z) });
    clampInRoom(v, o);
    o.y = standsOn(type) ? supportTop(v, o) : 0; // auf das Podest darunter stellen
    v.objects.push(o);
    this.select([o.id]); this.changed();
    return o;
  }
  /** LightDeck Console: eigenes 3D-Modell (venue.meshes) an die Stelle x/z setzen */
  addModel(meshId, x, z, opts = {}) {
    const v = this.venue(), mesh = v.meshes?.find((m) => m.id === meshId);
    if (!mesh) return null;
    this.checkpoint();
    const o = createObject('model', { ...(mesh.name ? { name: mesh.name } : {}), mesh: meshId, x: snap(x), z: snap(z), ...opts });
    fitModel(o, mesh);
    clampInRoom(v, o);
    o.y = supportTop(v, o);
    v.objects.push(o);
    this.select([o.id]); this.changed();
    return o;
  }
  /** LightDeck Console: Maßstab oder Drehung eines Modells geändert → Außenmaße neu */
  refit(o) { const m = meshOf(this.venue(), o); if (m) fitModel(o, m); }
  remove() {
    if (!this.sel.size) return;
    this.checkpoint();
    const v = this.venue();
    v.objects = v.objects.filter((o) => !this.sel.has(o.id));
    this.sel.clear(); this.changed();
  }
  duplicate() {
    const list = this.selected(); if (!list.length) return;
    this.checkpoint();
    const v = this.venue();
    // Kopie neben die Auswahl (rechts daneben, sonst dahinter)
    const box = bounds(list);
    const right = box.x1 + (box.x1 - box.x0) + 0.3 <= v.width / 2;
    const copies = list.map((o) => ({ ...structuredClone(o), id: createObject(o.type).id, name: o.name + (list.length === 1 ? ' (Kopie)' : ''),
      x: right ? o.x + (box.x1 - box.x0) + 0.3 : o.x, z: right ? o.z : o.z + (box.z1 - box.z0) + 0.3 }));
    v.objects.push(...copies);
    this.select(copies.map((c) => c.id)); this.changed();
  }
  rotate() {
    const list = this.selected(); if (!list.length) return;
    this.checkpoint();
    if (list.length === 1) rotate90(list[0]);
    else { // ganze Gruppe um ihre Mitte drehen
      const b = bounds(list), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      for (const o of list) { const dx = o.x - cx, dz = o.z - cz; o.x = snap(cx - dz, 0.01); o.z = snap(cz + dx, 0.01); rotate90(o); }
    }
    this.changed();
  }
  nudge(dx, dz) {
    const list = this.selected(); if (!list.length) return;
    this.checkpoint();
    const v = this.venue();
    const skip = new Set(list.map((o) => o.id));
    const standing = list.map((o) => isStanding(v, o, skip));
    list.forEach((o, i) => { o.x = snap(o.x + dx, 0.01); o.z = snap(o.z + dz, 0.01); if (standing[i]) o.y = supportTop(v, o, skip); });
    this.changed();
  }
  /**
   * LightDeck Console: Auswahl verschieben (auch aus der 3D-Ansicht). beginMove merkt die Startpositionen,
   * applyMove setzt alle um denselben Weg (Bezug am Raster, Achse wie this.axis, Umschalt = Hauptrichtung), endMove speichert.
   */
  beginMove(ref) {
    const v = this.venue(), list = this.selected(), skip = new Set(list.map((o) => o.id));
    return { ref, moved: false, skip, start: list.map((o) => ({ o, x: o.x, z: o.z, standing: isStanding(v, o, skip) })) };
  }
  applyMove(m, ox, oz, { free = false, straight = false } = {}) {
    const v = this.venue();
    if (!m.moved) { this.checkpoint(); m.moved = true; }
    if (this.axis === 'x' || (!this.axis && straight && Math.abs(ox) >= Math.abs(oz))) oz = 0;
    else if (this.axis === 'z' || (!this.axis && straight)) ox = 0;
    const r = m.start.find((x) => x.o === m.ref) || m.start[0]; if (!r) return;
    let nx = r.x + ox, nz = r.z + oz;
    if (!free) { nx = snap(nx, GRID); nz = snap(nz, GRID); }
    const dx = nx - r.x, dz = nz - r.z;
    for (const st of m.start) {
      st.o.x = round2(st.x + dx); st.o.z = round2(st.z + dz);
      clampInRoom(v, st.o);
      if (st.standing) st.o.y = supportTop(v, st.o, m.skip);
    }
  }
  endMove(m) { if (m?.moved) this.changed(); }

  /** LightDeck Console: Auswahl anordnen (siehe arrangeItems); Bezug = zuletzt gewähltes Objekt */
  arrange(kind) {
    const list = this.selected(); if (list.length < 2 && kind !== 'center') return;
    this.checkpoint();
    const v = this.venue(), ids = [...this.sel], ref = list.find((o) => o.id === ids[ids.length - 1]);
    const skip = new Set(list.map((o) => o.id));
    const standing = list.map((o) => isStanding(v, o, skip));
    arrangeItems(list, kind, ref);
    list.forEach((o, i) => { clampInRoom(v, o); if (standing[i]) o.y = supportTop(v, o, skip); });
    this.changed();
  }
  selectAll(type = null) { this.select(this.objects.filter((o) => !type || o.type === type).map((o) => o.id)); }

  // ---------------------------------------------------------------- Zeichnen (im Grundriss, nach den Objekten)
  /** @param view StageView (pp/unpp/ps), ctx Canvas-Kontext */
  drawOverlay(view, ctx) {
    const v = this.venue();
    // Namen in größeren Objekten
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const o of v.objects) {
      const w = o.w * view.ps, d = o.d * view.ps;
      if (w < 34 || d < 11) continue;
      // verdeckt (z. B. untere Altarstufe unter der oberen)? Dann nur das obere beschriften
      if (v.objects.some((p) => p !== o && p.y >= o.y + o.h - 0.01 && Math.abs(p.x - o.x) <= p.w / 2 && Math.abs(p.z - o.z) <= p.d / 2 && p.w * p.d * view.ps * view.ps >= 34 * 11)) continue;
      const [cx, cy] = view.pp(o.x, o.z);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.save(); ctx.beginPath(); ctx.rect(cx - w / 2 + 2, cy - d / 2, w - 4, d); ctx.clip();
      ctx.fillText(o.name, cx, cy); ctx.restore();
    }
    ctx.textBaseline = 'alphabetic';
    // Auswahl
    ctx.strokeStyle = '#4aa8ff'; ctx.lineWidth = 2;
    for (const o of this.selected()) {
      const [a, b] = view.pp(o.x - o.w / 2, o.z - o.d / 2);
      ctx.strokeRect(a - 1, b - 1, o.w * view.ps + 2, o.d * view.ps + 2);
    }
    // Anfasser: Ecken des gewählten Objekts, Wände des Raums
    ctx.fillStyle = '#4aa8ff'; ctx.strokeStyle = '#0b1220'; ctx.lineWidth = 1;
    for (const h of this.handles(view)) { ctx.fillRect(h.x - HANDLE, h.y - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(h.x - HANDLE, h.y - HANDLE, HANDLE * 2, HANDLE * 2); }
    // Rahmen-Auswahl
    if (this.band) {
      const { x0, y0, x1, y1 } = this.band;
      ctx.fillStyle = 'rgba(74,168,255,.12)'; ctx.strokeStyle = '#4aa8ff'; ctx.setLineDash([4, 3]);
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); ctx.setLineDash([]);
    }
    // Maße beim Ziehen
    if (this.info) {
      ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left';
      const w = ctx.measureText(this.info.text).width;
      ctx.fillStyle = 'rgba(10,14,22,.85)'; ctx.fillRect(this.info.x + 14, this.info.y + 10, w + 10, 18);
      ctx.fillStyle = '#e8ecf4'; ctx.fillText(this.info.text, this.info.x + 19, this.info.y + 23);
    }
  }
  handles(view) {
    const v = this.venue(), out = [];
    const list = this.selected();
    if (list.length === 1 && list[0].type !== 'model') {   // Modelle: Größe über den Maßstab
      const o = list[0];
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const [x, y] = view.pp(o.x + sx * o.w / 2, o.z + sz * o.d / 2);
        out.push({ kind: 'resize', id: o.id, sx, sz, x, y });
      }
    }
    const [rx, ry] = view.pp(v.width / 2, v.depth / 2), [bx, by] = view.pp(0, v.depth);
    out.push({ kind: 'room-width', x: rx, y: ry }, { kind: 'room-depth', x: bx, y: by });
    return out;
  }

  // ---------------------------------------------------------------- Treffer
  objectAt(view, x, y) {
    const [px, pz] = view.unpp(x, y);
    const tol = 3 / view.ps; // ein paar Pixel Toleranz für schmale Objekte
    const hits = this.objects.filter((o) => Math.abs(px - o.x) <= o.w / 2 + tol && Math.abs(pz - o.z) <= o.d / 2 + tol);
    // oberstes zuerst (wie gezeichnet), bei gleicher Höhe das kleinere
    hits.sort((a, b) => (b.y + b.h) - (a.y + a.h) || a.w * a.d - b.w * b.d);
    return hits[0] || null;
  }
  handleAt(view, x, y) { return this.handles(view).find((h) => Math.abs(h.x - x) <= HANDLE + 3 && Math.abs(h.y - y) <= HANDLE + 3) || null; }
  /** Mauszeiger je nach Stelle */
  cursorAt(view, x, y) {
    const h = this.handleAt(view, x, y);
    if (h) return h.kind === 'room-width' ? 'ew-resize' : h.kind === 'room-depth' ? 'ns-resize' : (h.sx * h.sz > 0 ? 'nwse-resize' : 'nesw-resize');
    return this.objectAt(view, x, y) ? 'move' : 'crosshair';
  }

  // ---------------------------------------------------------------- Maus / Touch (Koordinaten in Pixeln der Bühne)
  pointerDown(view, x, y, ev) {
    const v = this.venue();
    const h = this.handleAt(view, x, y);
    if (h) {
      const o = h.id && v.objects.find((q) => q.id === h.id);
      this.drag = { kind: h.kind, o, sx: h.sx, sz: h.sz, rect: o && { x0: o.x - o.w / 2, x1: o.x + o.w / 2, z0: o.z - o.d / 2, z1: o.z + o.d / 2 }, moved: false };
      return true;
    }
    const o = this.objectAt(view, x, y);
    if (o) {
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey || this.multi) { this.toggle(o.id); if (!this.sel.has(o.id)) { this.drag = null; return true; } }
      else if (!this.sel.has(o.id)) this.select([o.id]);
      const list = this.selected(), skip = new Set(list.map((q) => q.id));
      const [px, pz] = view.unpp(x, y);
      this.drag = { kind: 'move', px, pz, ref: o, start: list.map((q) => ({ o: q, x: q.x, z: q.z, standing: isStanding(v, q, skip) })), skip, moved: false };
      return true;
    }
    // freie Fläche: Rahmen aufziehen
    const add = ev.shiftKey || ev.ctrlKey || ev.metaKey || this.multi;
    if (!add) this.clear();
    this.band = { x0: x, y0: y, x1: x, y1: y, add };
    this.drag = { kind: 'band' };
    return true;
  }
  pointerMove(view, x, y, ev) {
    const d = this.drag; if (!d) return false;
    const v = this.venue();
    const free = ev.altKey;
    const [px, pz] = view.unpp(x, y);
    if (d.kind === 'band') { this.band.x1 = x; this.band.y1 = y; return true; }
    if (!d.moved) { this.checkpoint(); d.moved = true; }
    if (d.kind === 'move') {
      // Bezugsobjekt am Raster ausrichten, alle anderen um denselben Weg verschieben
      const r = d.start.find((s) => s.o === d.ref);
      let ox = px - d.px, oz = pz - d.pz;
      // Achse sperren: Schalter oder Umschalt beim Ziehen (nur die Hauptrichtung)
      if (this.axis === 'x' || (!this.axis && ev.shiftKey && Math.abs(ox) >= Math.abs(oz))) oz = 0;
      else if (this.axis === 'z' || (!this.axis && ev.shiftKey)) ox = 0;
      let nx = r.x + ox, nz = r.z + oz;
      if (!free) { nx = snap(nx, GRID); nz = snap(nz, GRID); }
      const dx = nx - r.x, dz = nz - r.z;
      for (const s of d.start) {
        s.o.x = round2(s.x + dx); s.o.z = round2(s.z + dz);
        clampInRoom(v, s.o);
        if (s.standing) s.o.y = supportTop(v, s.o, d.skip);
      }
      const o = d.ref;
      this.info = { x, y, text: d.start.length > 1 ? t('{n} Objekte · {dx} / {dz} m', { n: d.start.length, dx: fmt(dx), dz: fmt(dz) })
        : `${o.name}: X ${fmt(o.x)} · Z ${fmt(o.z)} m` + (o.y > 0.005 ? ' · ' + t('steht auf {y} m', { y: fmt(o.y) }) : '') };
    } else if (d.kind === 'resize') {
      const o = d.o, r = d.rect;
      const g = (val) => (free ? val : snap(val, GRID));
      let x0 = r.x0, x1 = r.x1, z0 = r.z0, z1 = r.z1;
      if (d.sx < 0) x0 = Math.min(g(px), x1 - MIN); else x1 = Math.max(g(px), x0 + MIN);
      if (d.sz < 0) z0 = Math.min(g(pz), z1 - MIN); else z1 = Math.max(g(pz), z0 + MIN);
      o.w = round2(x1 - x0); o.d = round2(z1 - z0); o.x = round2((x0 + x1) / 2); o.z = round2((z0 + z1) / 2);
      this.info = { x, y, text: `${o.name}: ${fmt(o.w)} × ${fmt(o.d)} m` };
    } else if (d.kind === 'room-width') {
      v.width = Math.max(2, free ? round2(Math.abs(px) * 2) : snap(Math.abs(px) * 2, 0.5));
      this.info = { x, y, text: t('Raum: {m} m breit', { m: fmt(v.width) }) };
    } else if (d.kind === 'room-depth') {
      v.depth = Math.max(2, free ? round2(pz) : snap(pz, 0.5));
      this.info = { x, y, text: t('Raum: {m} m lang', { m: fmt(v.depth) }) };
    }
    return true;
  }
  pointerUp(view) {
    const d = this.drag; this.drag = null; this.info = null;
    if (!d) return false;
    if (d.kind === 'band' && this.band) {
      const { x0, y0, x1, y1, add } = this.band; this.band = null;
      if (Math.abs(x1 - x0) < 4 && Math.abs(y1 - y0) < 4) { this.onChange?.(); return true; } // nur geklickt
      const [ax, az] = view.unpp(Math.min(x0, x1), Math.min(y0, y1)), [bx, bz] = view.unpp(Math.max(x0, x1), Math.max(y0, y1));
      const ids = this.objects.filter((o) => o.x + o.w / 2 >= ax && o.x - o.w / 2 <= bx && o.z + o.d / 2 >= az && o.z - o.d / 2 <= bz).map((o) => o.id);
      this.select(ids, add);
      return true;
    }
    if (d.moved) this.changed();
    return true;
  }
  /** Objekt aus der Palette fallen gelassen */
  drop(view, x, y, type) {
    if (!OBJECT_TYPES[type]) return null;
    const [px, pz] = view.unpp(x, y);
    return this.add(type, px, pz);
  }

  // ---------------------------------------------------------------- Tastatur
  /** @returns {boolean} behandelt */
  keydown(ev) {
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey;
    if (mod && (k === 'z' || k === 'Z')) { if (ev.shiftKey) this.redo(); else this.undo(); return true; }
    if (mod && (k === 'y' || k === 'Y')) { this.redo(); return true; }
    if (mod && (k === 'd' || k === 'D')) { this.duplicate(); return true; }
    if (mod && (k === 'a' || k === 'A')) { this.selectAll(); return true; }
    if (k === 'Escape') { this.clear(); return true; }
    if (!this.sel.size) return false;
    if (k === 'Delete' || k === 'Backspace') { this.remove(); return true; }
    if (k === 'r' || k === 'R') { this.rotate(); return true; }
    const step = ev.shiftKey ? 1 : 0.1;
    const dir = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    if (dir) { this.nudge(...dir); return true; }
    return false;
  }
}

/** Typen, die beim Hineinziehen auf ein Podest gestellt werden */
const standsOn = (type) => !['pillar', 'truss', 'screen'].includes(type);
function clampInRoom(v, o) {
  const b = siteBounds(v);   /* LightDeck Console: im Freien auch auf dem Gelände um den Raum */
  o.x = Math.max(b.x0, Math.min(b.x1, o.x));
  o.z = Math.max(b.z0, Math.min(b.z1, o.z));
}
function bounds(list) {
  return {
    x0: Math.min(...list.map((o) => o.x - o.w / 2)), x1: Math.max(...list.map((o) => o.x + o.w / 2)),
    z0: Math.min(...list.map((o) => o.z - o.d / 2)), z1: Math.max(...list.map((o) => o.z + o.d / 2)),
  };
}
const round2 = (v) => Math.round(v * 100) / 100;
const fmt = (v) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');

/**
 * LightDeck Console: mehrere Elemente anordnen (Lampen oder Möbel, je { x, y, z }). Ändert die Objekte direkt.
 * kind: 'gather' = alle an die Stelle des Bezugs · 'rowx' / 'rowz' = gleichmäßig in einer Reihe quer / in die Tiefe
 * (auf der Linie des Bezugs; liegen sie aufeinander, 1 m Abstand um den Bezug) · 'alignx' / 'aligny' / 'alignz' = gleicher Wert
 * wie der Bezug · 'center' = Gruppe auf die Mittelachse des Raums (X = 0) schieben.
 */
export function arrangeItems(list, kind, ref) {
  if (list.length < 2 && kind !== 'center') return;
  ref = ref && list.includes(ref) ? ref : list[list.length - 1];
  const r2 = (v) => Math.round(v * 100) / 100;
  if (kind === 'gather') { for (const o of list) { o.x = ref.x; o.z = ref.z; if ('y' in ref && !ref.w) o.y = ref.y; } return; }
  if (kind === 'alignx' || kind === 'aligny' || kind === 'alignz') { const k = kind[5]; for (const o of list) o[k] = ref[k]; return; }
  if (kind === 'center') {
    const x0 = Math.min(...list.map((o) => o.x - (o.w || 0) / 2)), x1 = Math.max(...list.map((o) => o.x + (o.w || 0) / 2));
    const d = (x0 + x1) / 2;
    for (const o of list) o.x = r2(o.x - d);
    return;
  }
  if (kind === 'rowx' || kind === 'rowz') {
    const k = kind === 'rowx' ? 'x' : 'z', other = k === 'x' ? 'z' : 'x';
    const sorted = [...list].sort((a, b) => a[k] - b[k] || list.indexOf(a) - list.indexOf(b));
    const lo = sorted[0][k], hi = sorted[sorted.length - 1][k], n = sorted.length;
    // Abstand: vorhandene Spanne, sonst (lagen aufeinander) 1 m bzw. Breite des Möbels + 20 cm
    const size = Math.max(...list.map((o) => (k === 'x' ? o.w : o.d) || 0));
    const minGap = size ? size + 0.2 : 1;
    let start = lo, step = (hi - lo) / (n - 1);
    if (step < minGap * 0.5) { step = minGap; start = ref[k] - step * (n - 1) / 2; }
    sorted.forEach((o, i) => { o[k] = r2(start + step * i); o[other] = ref[other]; });
  }
}
