// Raumdarstellung auf Canvas 2D:
//   „3D“: frei drehbare Perspektive (Kamera umkreist einen Zielpunkt), Lichtkegel im Nebel, Lichtflecken auf Boden,
//         Wänden, Decke und Objekten (Podest, Altar, Bänke, Säulen …)
//   „Grundriss“: Blick von oben zum Verteilen der Lampen; feste Lampen bekommen einen Zielpunkt zum Ausrichten
// Koordinaten: x links/rechts, y Höhe, z Tiefe (0 = Stirnwand/Bühnenrückwand).
import { evaluate, beamDirection, headCount, isMoving } from './fixtures.js';
import { normalizeVenue, meshOf, siteBounds, isChurchVenue, ROUND, SEE_THROUGH } from './venue.js';
import { decodeMesh } from './mesh.js';
import { DRAG_TYPE } from './roomedit.js';
import { smartLook, isLong, emitters, stripEnds, inBeam, spotRadius, falloff, setRotation } from './smartlamp.js';   // LightDeck Console: Smart-Home-Lampen
import { t } from '../js/i18n.js';

const NEAR = 0.15;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Richtung, in die eine Lampe strahlt (Zielpunkt hat bei festen Lampen Vorrang) */
export function fixtureDirection(f, st) {
  if (!isMoving(f) && f.target) return norm(sub([f.target.x, f.target.y ?? 1, f.target.z], [f.x, f.y, f.z]));
  return beamDirection(f, st.pan, st.tilt);
}

export class StageView {
  constructor(canvas, app) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.app = app;
    this.hits = [];
    this.mode = '3d';
    this.selectMode = null;   // LightDeck Console: Lampen auswählen (setSelectMode), nichts verschieben
    this.placeMode = null;    // LightDeck Console: „Lampe finden – Wo hängt sie?“ (js/lampfind.js): Antippen = Platz { onTap(x, z) }
    this.opts = { haze: 0.55, ambient: 0.12, labels: true, grid: true };
    this.animating = false;   // LightDeck Console: Bild ändert sich auch ohne neue Werte (Strobe, Farbrad) – öfter zeichnen
    this.dirty = true;        // neu zeichnen nötig (Größe, Kontext wieder da)
    this.lost = false;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    // LightDeck Console: bei Speichermangel (Handy) kann der Browser den Zeichenkontext wegnehmen – nicht abstürzen,
    // pausieren und nach der Rückgabe neu einrichten
    canvas.addEventListener('contextlost', (e) => { e.preventDefault?.(); this.lost = true; });
    canvas.addEventListener('contextrestored', () => { this.lost = false; this.resize(); });
    this.bindPointer();
  }
  /** LightDeck Console: höchste Pixeldichte – Handys/Tablets (Finger) zeichnen mit höchstens 1,5, sonst 2 (spart Speicher und Akku) */
  static maxDpr() {
    // LightDeck Console R2: Raumbild-Qualität je Gerät (⚙ Einstellungen › Dieses Gerät): hoch = 2, sparsam = 1
    let q = 'auto';
    try { q = localStorage.getItem('ldc.stageQuality') || 'auto'; } catch { /* ohne localStorage */ }
    if (q === 'high') return 2;
    if (q === 'low') return 1;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    return coarse ? 1.5 : 2;
  }
  get mode() { return this._mode; }
  set mode(m) { if (m !== this._mode) { this._mode = m; this.dirty = true; } }   // LightDeck Console: sofort neu zeichnen
  get venue() {
    if (this.app.show.venue) return this.app.show.venue;
    return (this._defVenue ||= normalizeVenue(null));
  }
  resize() {
    // LightDeck Console: Größe in den eigenen CSS-Pixeln des Behälters (offsetWidth) – steckt das Raumbild in einer verkleinerten
    // Seite (CSS zoom), ist die Bildschirmgröße kleiner; die Auflösung richtet sich nach der Bildschirmgröße (scharf, nicht doppelt klein)
    const p = this.canvas.parentElement, r = p.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, StageView.maxDpr());
    this.dirty = true;
    this.W = Math.max(200, p.offsetWidth || r.width); this.H = Math.max(150, p.offsetHeight || r.height);
    const z = this.W ? Math.max(0.1, Math.min(1, r.width / this.W)) : 1;   // Verkleinerung der Seite
    this.canvas.width = Math.round(this.W * dpr * z); this.canvas.height = Math.round(this.H * dpr * z);
    this.canvas.style.width = this.W + 'px'; this.canvas.style.height = this.H + 'px';
    this.ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
    this.zoom = z;
  }

  // ------------------------------------------------------------ Kamera / Projektion
  setupCamera() {
    const c = this.venue.camera;
    const target = [c.tx, c.ty, c.tz];
    const cp = Math.cos(c.pitch);
    this.camPos = add(target, mul([Math.sin(c.yaw) * cp, Math.sin(c.pitch), Math.cos(c.yaw) * cp], c.dist));
    this.fwd = norm(sub(target, this.camPos));
    this.right = norm(cross(this.fwd, [0, 1, 0]));
    this.up = cross(this.right, this.fwd);
    this.f = Math.min(this.W * 0.85, this.H * 1.25);
  }
  toCam(p) { const d = sub(p, this.camPos); return [dot(d, this.right), dot(d, this.up), dot(d, this.fwd)]; }
  /** Punkt -> [x, y, Tiefe] oder null (hinter der Kamera) */
  project(p) {
    const c = this.toCam(p);
    if (c[2] < NEAR) return null;
    return [this.W / 2 + c[0] * this.f / c[2], this.H / 2 - c[1] * this.f / c[2], c[2]];
  }
  scaleAt(p) { const z = this.toCam(p)[2]; return this.f / Math.max(NEAR, z); }
  /** Vieleck projizieren, Teile hinter der Kamera abschneiden */
  polyScreen(pts) {
    const cs = pts.map((p) => this.toCam(p));
    const out = [];
    for (let i = 0; i < cs.length; i++) {
      const a = cs[i], b = cs[(i + 1) % cs.length];
      const ina = a[2] >= NEAR, inb = b[2] >= NEAR;
      if (ina) out.push(a);
      if (ina !== inb) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
    }
    return out.map((c) => [this.W / 2 + c[0] * this.f / c[2], this.H / 2 - c[1] * this.f / c[2]]);
  }
  fillPoly(pts, style) {
    const s = this.polyScreen(pts);
    if (s.length < 3) return;
    const { ctx } = this;
    ctx.fillStyle = style; ctx.beginPath();
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath(); ctx.fill();
  }
  line(a, b) {
    let ca = this.toCam(a), cb = this.toCam(b);
    if (ca[2] < NEAR && cb[2] < NEAR) return;
    if (ca[2] < NEAR || cb[2] < NEAR) {
      const t = (NEAR - ca[2]) / (cb[2] - ca[2]);
      const m = [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, NEAR];
      if (ca[2] < NEAR) ca = m; else cb = m;
    }
    const P = (c) => [this.W / 2 + c[0] * this.f / c[2], this.H / 2 - c[1] * this.f / c[2]];
    const [x1, y1] = P(ca), [x2, y2] = P(cb);
    this.ctx.moveTo(x1, y1); this.ctx.lineTo(x2, y2);
  }

  // ------------------------------------------------------------ Raum: Flächen und Objekte für Strahlen
  surfaces() {
    const v = this.venue, hw = v.width / 2;
    // Ebenen in der Form n·p + d = 0, n zeigt in den Raum
    // LightDeck Console: im Freien fällt Licht auch neben dem Raum auf den Boden
    const planes = [{ n: [0, 1, 0], d: 0, bound: v.outdoor ? (p) => Math.abs(p[0]) <= 250 && p[2] >= -250 && p[2] <= v.depth + 250
      : (p) => Math.abs(p[0]) <= hw + 0.01 && p[2] >= -0.01 && p[2] <= v.depth + 0.01 }];
    const gable = v.roof === 'gable', eaves = gable ? Math.min(v.eaves || v.height, v.height) : v.height;
    const roofY = (x) => (gable ? eaves + (v.height - eaves) * (1 - Math.min(1, Math.abs(x) / hw)) : v.height);
    const inZ = (p) => p[2] >= -0.01 && p[2] <= v.depth + 0.01;
    const inGable = (p) => p[1] >= -0.01 && p[1] <= roofY(p[0]) + 0.01; // Stirn-/Rückwand bis unters Dach
    const inSide = (p) => p[1] >= -0.01 && p[1] <= eaves + 0.01;
    if (v.walls.front) planes.push({ n: [0, 0, 1], d: 0, bound: (p) => Math.abs(p[0]) <= hw + 0.01 && inGable(p) });
    if (v.walls.back) planes.push({ n: [0, 0, -1], d: v.depth, bound: (p) => Math.abs(p[0]) <= hw + 0.01 && inGable(p) });
    if (v.walls.left) planes.push({ n: [1, 0, 0], d: hw, bound: (p) => inZ(p) && inSide(p) });
    if (v.walls.right) planes.push({ n: [-1, 0, 0], d: hw, bound: (p) => inZ(p) && inSide(p) });
    if (v.ceiling && !gable) planes.push({ n: [0, -1, 0], d: v.height, bound: (p) => Math.abs(p[0]) <= hw + 0.01 && inZ(p) });
    if (v.ceiling && gable) {
      // zwei schräge Dachflächen: links von (−hw, Traufe) bis (0, First), rechts gespiegelt; Normale zeigt in den Raum
      const k = (v.height - eaves) / hw, len = Math.hypot(k, 1), d = (eaves + k * hw) / len;
      planes.push({ n: [k / len, -1 / len, 0], d, bound: (p) => p[0] >= -hw - 0.01 && p[0] <= 0.01 && inZ(p) });
      planes.push({ n: [-k / len, -1 / len, 0], d, bound: (p) => p[0] >= -0.01 && p[0] <= hw + 0.01 && inZ(p) });
    }
    return planes;
  }
  /** Strahl gegen Raum und Objekte: nächster Treffer {t, p, n} oder null */
  raycast(o, d, maxT = 40) {
    let best = null;
    for (const pl of this.surfaces()) {
      const den = dot(pl.n, d);
      if (den > -1e-4) continue; // nur Flächen, die zum Strahl zeigen (Innenseite)
      const t = -(dot(pl.n, o) + pl.d) / den;
      if (t <= 0.05 || t > maxT || (best && t >= best.t)) continue;
      const p = add(o, mul(d, t));
      if (pl.bound(p)) best = { t, p, n: pl.n };
    }
    for (const ob of this.venue.objects) {
      if (SEE_THROUGH.has(ob.type)) continue;   // LightDeck Console: Traversen-Gitter hält kein Licht auf
      const mn = [ob.x - ob.w / 2, ob.y, ob.z - ob.d / 2], mx = [ob.x + ob.w / 2, ob.y + ob.h, ob.z + ob.d / 2];
      let t0 = -Infinity, t1 = Infinity, nIn = null;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < mn[k] || o[k] > mx[k]) { t0 = Infinity; break; } continue; }
        let a = (mn[k] - o[k]) / d[k], b = (mx[k] - o[k]) / d[k];
        let n = [0, 0, 0]; n[k] = -Math.sign(d[k]);
        if (a > b) [a, b] = [b, a];
        if (a > t0) { t0 = a; nIn = n; }
        if (b < t1) t1 = b;
      }
      if (ob.type === 'model' && t0 <= t1 && t1 > 0.05 && t0 < maxT && (!best || t0 < best.t)) {
        // LightDeck Console: 3D-Modell – innerhalb der Außenmaße die Dreiecke prüfen (Licht fällt auf die echte Form)
        const W = this.modelWorld(ob);
        if (W) { const h = rayMesh(W, o, d, Math.min(maxT, best ? best.t : maxT)); if (h) best = { t: h.t, p: add(o, mul(d, h.t)), n: h.n }; continue; }
      }
      if (t0 <= t1 && t0 > 0.05 && t0 < maxT && (!best || t0 < best.t)) best = { t: t0, p: add(o, mul(d, t0)), n: nIn };
    }
    return best;
  }

  // ------------------------------------------------------------ Zeichnen
  draw(t) {
    const { ctx, W, H } = this;
    if (this.lost || (ctx.isContextLost && ctx.isContextLost())) return new Map();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#050608'; ctx.fillRect(0, 0, W, H);
    if (this.mode !== 'plan' && this.venue.outdoor) { this.setupCamera(); this.drawSky(); }   // LightDeck Console: Himmel im Freien
    const fixtures = this.app.show.fixtures.filter((f) => !f.pooled);   // LightDeck Console: Lampen im Vorrat hängen nicht
    const states = new Map();
    for (const f of fixtures) states.set(f.id, evaluate(f, this.app.store.get(f.universe), t));
    // LightDeck Console: ändert sich das Bild ohne neue Werte (Strobe, Farbrad-Rotation), muss flüssig gezeichnet werden
    let sig = 0;
    for (const s of states.values()) for (const h of s.heads) sig += h.intensity * 7 + h.rgb[0] * 3 + h.rgb[1] * 5 + h.rgb[2];
    const upd = this.app.store.lastUpdate;
    if (upd === this._lastUpd) this.animating = Math.abs(sig - (this._lastSig ?? sig)) > 1e-6;
    this._lastUpd = upd; this._lastSig = sig;
    this.hits = [];
    this._facesFrame = false;   // LightDeck Console: Flächen für Smart-Home-Licht einmal je Bild prüfen
    if (this.mode === 'plan') { this.drawPlan(fixtures, states); this.drawMarks(); return states; }
    this.setupCamera();
    this.drawRoom();
    this.drawObjects();
    this.drawObjSelection3d();
    const sorted = [...fixtures].sort((a, b) => this.toCam([b.x, b.y, b.z])[2] - this.toCam([a.x, a.y, a.z])[2]);
    this.drawTrusses(sorted);
    for (const f of sorted) this.drawBody(f, states.get(f.id));
    ctx.globalCompositeOperation = 'lighter';
    if (!this.app.blackout) for (const f of sorted) this.drawLight(f, states.get(f.id)); // Blackout: Ausgang von QLC+ ist dunkel
    ctx.globalCompositeOperation = 'source-over';
    if (this.opts.labels) {
      this.labelBoxes = [];
      // Vordere Lampen zuerst beschriften, gewählte immer; überlappende weglassen
      const order = [...sorted].reverse().sort((a, b) => (b.id === this.app.selected) - (a.id === this.app.selected));
      for (const f of order) this.drawLabel(f);
    }
    this.drawSelection();
    this.drawPicked();
    this.drawMarks();
    return states;
  }

  /**
   * LightDeck Console: Zustands-Rahmen an Lampen (js/statusframes.js) – app.marks() liefert je Lampe
   * { id, color, dash (gestrichelt), glow (0…1, kurzes Leuchten nach einer Änderung) }.
   */
  drawMarks() {
    const list = this.app.marks?.(); if (!list || !list.length) return;
    const { ctx } = this, by = new Map(this.hits.map((h) => [h.id, h]));
    for (const m of list) {
      const h = by.get(m.id); if (!h) continue;
      const r = (this.mode === 'plan' ? 14 : h.r + 5) + (m.ring || 0) * 5;
      if (m.glow > 0) {
        const g = ctx.createRadialGradient(h.x, h.y, r * 0.4, h.x, h.y, r * 2.2);
        g.addColorStop(0, `rgba(255,236,170,${0.55 * m.glow})`); g.addColorStop(1, 'rgba(255,236,170,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.stroke();
      ctx.setLineDash(m.dash ? [5, 4] : []); ctx.lineWidth = 2.5; ctx.strokeStyle = m.color; ctx.stroke();
    }
    ctx.setLineDash([]); ctx.lineWidth = 1;
  }

  shade(hex, k) {
    const n = parseInt(String(hex).replace('#', ''), 16) || 0x333333;
    const a = this.opts.ambient;
    const m = (0.18 + a * 0.9) * k;
    return `rgb(${Math.min(255, ((n >> 16) & 255) * m) | 0},${Math.min(255, ((n >> 8) & 255) * m) | 0},${Math.min(255, (n & 255) * m) | 0})`;
  }

  /** LightDeck Console: Nachthimmel bis zum Horizont (im Freien) */
  drawSky() {
    const { ctx, W, H } = this, v = this.venue;
    const d = norm([this.fwd[0], 0, this.fwd[2]]);
    const c1 = dot(d, this.up), c2 = Math.max(1e-3, dot(d, this.fwd));
    const hy = clamp(H / 2 - (c1 * this.f) / c2, -H, 2 * H);   // Horizont auf dem Bild
    const g = ctx.createLinearGradient(0, Math.min(hy - H, 0), 0, hy);
    g.addColorStop(0, v.sky || '#0c1430'); g.addColorStop(1, v.horizon || '#33365a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, Math.max(0, Math.min(H, hy + 2)));
  }

  drawRoom() {
    const v = this.venue, hw = v.width / 2, D = v.depth, Hh = v.height, c = this.camPos;
    const gable = v.roof === 'gable', E = gable ? Math.min(v.eaves || Hh, Hh) : Hh; // Wandhöhe an den Seiten
    const roofCol = v.ceilingColor || v.wallColor;
    // Stirn- und Rückwand: beim Satteldach fünfeckig bis unter den First
    const endWall = (z) => (gable ? [[-hw, 0, z], [hw, 0, z], [hw, E, z], [0, Hh, z], [-hw, E, z]] : [[-hw, 0, z], [hw, 0, z], [hw, Hh, z], [-hw, Hh, z]]);
    const quads = [];
    if (v.outdoor && c[1] > 0) {   // LightDeck Console: Boden bis zum Horizont, Gelände (z. B. Garten) etwas heller
      const gc = v.groundColor || '#1f2a16', b = siteBounds(v), R = 300;
      quads.push({ pts: [[-R, 0, -R], [R, 0, -R], [R, 0, D + R], [-R, 0, D + R]], col: gc, k: 0.7 });
      if (v.site) quads.push({ pts: [[b.x0, 0, b.z0], [b.x1, 0, b.z0], [b.x1, 0, b.z1], [b.x0, 0, b.z1]], col: gc, k: 1 });
    }
    if (c[1] > 0) quads.push({ pts: [[-hw, 0, 0], [hw, 0, 0], [hw, 0, D], [-hw, 0, D]], col: v.floorColor, k: 1 });
    if (v.walls.front && c[2] > 0) quads.push({ pts: endWall(0), col: v.wallColor, k: 0.9 });
    if (v.walls.back && c[2] < D) quads.push({ pts: endWall(D), col: v.wallColor, k: 0.75 });
    if (v.walls.left && c[0] > -hw) quads.push({ pts: [[-hw, 0, 0], [-hw, 0, D], [-hw, E, D], [-hw, E, 0]], col: v.wallColor, k: 0.7 });
    if (v.walls.right && c[0] < hw) quads.push({ pts: [[hw, 0, 0], [hw, 0, D], [hw, E, D], [hw, E, 0]], col: v.wallColor, k: 0.7 });
    if (v.ceiling && !gable && c[1] < Hh) quads.push({ pts: [[-hw, Hh, 0], [hw, Hh, 0], [hw, Hh, D], [-hw, Hh, D]], col: roofCol, k: 0.5 });
    if (v.ceiling && gable) {
      // Dachflächen nur von innen zeichnen (Kamera unter der jeweiligen Fläche)
      const k = (Hh - E) / hw, under = (x, y, side) => y < E + k * (side < 0 ? x + hw : hw - x);
      if (under(c[0], c[1], -1)) quads.push({ pts: [[-hw, E, 0], [0, Hh, 0], [0, Hh, D], [-hw, E, D]], col: roofCol, k: 0.55 });
      if (under(c[0], c[1], 1)) quads.push({ pts: [[0, Hh, 0], [hw, E, 0], [hw, E, D], [0, Hh, D]], col: roofCol, k: 0.45 });
    }
    for (const q of quads) this.fillPoly(q.pts, this.shade(q.col, q.k));
    const { ctx } = this;
    if (this.opts.grid && c[1] > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = Math.ceil(-hw); x <= hw; x++) this.line([x, 0, 0], [x, 0, D]);
      for (let z = 0; z <= D; z++) this.line([-hw, 0, z], [hw, 0, z]);
      ctx.stroke();
    }
    // Kanten des Raums
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath();
    this.line([-hw, 0, D], [hw, 0, D]);
    if (v.walls.front) { this.line([-hw, 0, 0], [hw, 0, 0]); this.line([-hw, 0, 0], [-hw, E, 0]); this.line([hw, 0, 0], [hw, E, 0]); }
    if (v.walls.left) this.line([-hw, 0, 0], [-hw, 0, D]);
    if (v.walls.right) this.line([hw, 0, 0], [hw, 0, D]);
    ctx.stroke();
  }

  drawObjects() {
    const faces = [];
    const c = this.camPos;
    for (const o of this.venue.objects) {
      if (o.type === 'model' && this.modelFaces(o, faces)) continue;   // LightDeck Console: eigenes 3D-Modell (sonst als Kasten)
      if (SEE_THROUGH.has(o.type)) { faces.push({ truss: o, depth: this.toCam([o.x, o.y + o.h / 2, o.z])[2] }); continue; }   // Traverse als Gitter
      if (ROUND.has(o.type)) { this.roundFaces(o, faces); continue; }   // rund (Achteck): runder Tisch, Baum …
      const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, y0 = o.y, y1 = o.y + o.h, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
      const cand = [
        { n: [0, 1, 0], pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], k: 1.15, ok: c[1] > y1 },
        { n: [0, 0, 1], pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], k: 0.8, ok: c[2] > z1 },
        { n: [0, 0, -1], pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], k: 0.8, ok: c[2] < z0 },
        { n: [1, 0, 0], pts: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], k: 0.65, ok: c[0] > x1 },
        { n: [-1, 0, 0], pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], k: 0.65, ok: c[0] < x0 },
      ];
      for (const fc of cand) {
        if (!fc.ok) continue;
        const ctr = fc.pts.reduce((a, p) => add(a, mul(p, 0.25)), [0, 0, 0]);
        faces.push({ ...fc, col: o.color, depth: this.toCam(ctr)[2] });
      }
    }
    faces.sort((a, b) => b.depth - a.depth);
    // Dreiecke der Modelle: aufeinanderfolgende gleicher Farbe in einem Pfad füllen (schneller, keine feinen Fugen)
    const { ctx } = this;
    let open = null;
    const flush = () => { if (open) { ctx.fill(); ctx.stroke(); open = null; } };
    for (const fc of faces) {
      if (fc.depth <= -50) continue;
      if (fc.truss) { flush(); this.drawTrussObj(fc.truss); continue; }
      if (fc.tri) {
        const { sc } = fc.W, i = fc.tri;
        if (open !== fc.style) { flush(); ctx.fillStyle = ctx.strokeStyle = fc.style; ctx.lineWidth = 0.6; ctx.beginPath(); open = fc.style; }
        const a = fc.W.idx[i] * 2, b = fc.W.idx[i + 1] * 2, cc = fc.W.idx[i + 2] * 2;
        ctx.moveTo(sc[a], sc[a + 1]); ctx.lineTo(sc[b], sc[b + 1]); ctx.lineTo(sc[cc], sc[cc + 1]); ctx.closePath();
        continue;
      }
      flush();
      this.fillPoly(fc.pts, fc.style || this.shade(fc.col, fc.k));
    }
    flush();
  }

  /** LightDeck Console: runde Objekte als Achteck-Prismen (Baum: Stamm und Krone, oben schmaler) */
  roundFaces(o, faces) {
    const c = this.camPos, h = o.h, y = o.y;
    const parts = o.type === 'tree'
      ? [{ y0: y, y1: y + h * 0.4, r0: 0.09, r1: 0.07, col: '#5a4030' }, { y0: y + h * 0.28, y1: y + h * 0.66, r0: 0.7, r1: 1, col: o.color },
        { y0: y + h * 0.66, y1: y + h, r0: 1, r1: 0.35, col: o.color }]
      : [{ y0: y, y1: y + h, r0: 1, r1: 1, col: o.color }];
    const N = 8, rx = o.w / 2, rz = o.d / 2;
    const ring = (yy, k) => Array.from({ length: N }, (_, i) => { const a = (i + 0.5) / N * Math.PI * 2; return [o.x + Math.cos(a) * rx * k, yy, o.z + Math.sin(a) * rz * k]; });
    for (const p of parts) {
      const lo = ring(p.y0, p.r0), hi = ring(p.y1, p.r1);
      const add2 = (pts, k) => { const ctr = pts.reduce((a, q) => add(a, mul(q, 1 / pts.length)), [0, 0, 0]); faces.push({ pts, col: p.col, k, depth: this.toCam(ctr)[2] }); };
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, a = ((i + 1) / N) * Math.PI * 2;
        const n = [Math.cos(a), 0, Math.sin(a)], mid = [(lo[i][0] + hi[j][0]) / 2, (p.y0 + p.y1) / 2, (lo[i][2] + hi[j][2]) / 2];
        if (dot(n, sub(c, mid)) <= 0) continue;
        add2([lo[i], lo[j], hi[j], hi[i]], 0.62 + 0.3 * Math.max(0, dot(n, norm([LIGHT[0], 0, LIGHT[2]]))));
      }
      if (c[1] > p.y1) add2(hi, 1.15);
      else if (c[1] < p.y0 && p.y0 > 0.05) add2(lo, 0.45);
    }
  }
  /** LightDeck Console: Traverse als Gitter – vier Gurte entlang der langen Seite, Diagonalen auf allen vier Seiten */
  drawTrussObj(o) {
    const { ctx } = this;
    const L = o.h >= o.w && o.h >= o.d ? 1 : o.w >= o.d ? 0 : 2;   // lange Achse
    const mn = [o.x - o.w / 2, o.y, o.z - o.d / 2], mx = [o.x + o.w / 2, o.y + o.h, o.z + o.d / 2];
    const [a, b] = [0, 1, 2].filter((k) => k !== L);
    const sec = Math.max(0.1, Math.min(mx[a] - mn[a], mx[b] - mn[b]));
    const P = (l, u, v) => { const p = [0, 0, 0]; p[L] = l; p[a] = u; p[b] = v; return p; };
    const s = this.scaleAt([o.x, o.y + o.h / 2, o.z]);
    ctx.strokeStyle = 'rgba(176,182,196,.9)'; ctx.lineWidth = clamp(s * 0.02, 0.6, 3); ctx.beginPath();
    const cs = [[mn[a], mn[b]], [mx[a], mn[b]], [mx[a], mx[b]], [mn[a], mx[b]]];
    for (const [u, v] of cs) this.line(P(mn[L], u, v), P(mx[L], u, v));
    const n = Math.min(200, Math.max(1, Math.round((mx[L] - mn[L]) / sec)));
    for (let side = 0; side < 4; side++) {
      const [u0, v0] = cs[side], [u1, v1] = cs[(side + 1) % 4];
      for (let i = 0; i < n; i++) {
        const l0 = mn[L] + ((mx[L] - mn[L]) * i) / n, l1 = mn[L] + ((mx[L] - mn[L]) * (i + 1)) / n;
        if (i % 2) this.line(P(l0, u0, v0), P(l1, u1, v1)); else this.line(P(l0, u1, v1), P(l1, u0, v0));
      }
    }
    ctx.stroke();
  }

  // ------------------------------------------------------------ LightDeck Console: eigene 3D-Modelle
  /** Eckpunkte und Flächennormalen eines Modell-Objekts in Raumkoordinaten (zwischengespeichert, bis es bewegt wird) */
  modelWorld(o) {
    const mesh = meshOf(this.venue, o), d = mesh && decodeMesh(mesh);
    if (!d) return null;
    const cache = this._modelCache || (this._modelCache = new WeakMap());
    const key = `${o.x}|${o.y}|${o.z}|${o.rot}|${o.scale}`;
    let W = cache.get(o);
    if (W && W.key === key && W.d === d) return W;
    const k = Math.max(0.01, +o.scale || 1), a = ((+o.rot || 0) * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    const n = d.pos.length / 3, wp = new Float32Array(d.pos.length);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const lx = d.pos[i * 3] * k, ly = d.pos[i * 3 + 1] * k, lz = d.pos[i * 3 + 2] * k;
      const p = [o.x + lx * cs + lz * sn, o.y + ly, o.z - lx * sn + lz * cs];
      for (let q = 0; q < 3; q++) { wp[i * 3 + q] = p[q]; mn[q] = Math.min(mn[q], p[q]); mx[q] = Math.max(mx[q], p[q]); }
    }
    const idx = d.idx, nrm = new Float32Array(idx.length);
    for (let i = 0; i < idx.length; i += 3) {
      const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3;
      const e1 = [wp[B] - wp[A], wp[B + 1] - wp[A + 1], wp[B + 2] - wp[A + 2]], e2 = [wp[C] - wp[A], wp[C + 1] - wp[A + 1], wp[C + 2] - wp[A + 2]];
      const nn = norm(cross(e1, e2));
      nrm[i] = nn[0]; nrm[i + 1] = nn[1]; nrm[i + 2] = nn[2];
    }
    W = { key, d, wp, idx, nrm, mn, mx, cz: new Float32Array(n), sc: new Float32Array(n * 2), hull: null };
    cache.set(o, W);
    return W;
  }
  /**
   * Sichtbare Dreiecke eines Modells in die Flächenliste (Maler-Reihenfolge mit dem übrigen Raum).
   * Rückseiten fallen weg; Helligkeit aus einem festen Licht schräg von oben (wie die Kästen hell oben, dunkler an den Seiten).
   * @returns {boolean} false = als Kasten zeichnen (kein Modell oder im Bild winzig)
   */
  modelFaces(o, faces) {
    const W = this.modelWorld(o); if (!W) return false;
    const { wp, idx, nrm, cz, sc } = W, cam = this.camPos, r = this.right, u = this.up, fw = this.fwd;
    // ganz hinter der Kamera → nichts; im Bild nur wenige Pixel groß → einfacher Kasten
    const ctr = [(W.mn[0] + W.mx[0]) / 2, (W.mn[1] + W.mx[1]) / 2, (W.mn[2] + W.mx[2]) / 2];
    const rad = Math.hypot(W.mx[0] - W.mn[0], W.mx[1] - W.mn[1], W.mx[2] - W.mn[2]) / 2;
    const zc = this.toCam(ctr)[2];
    if (zc < -rad) return true;
    if (zc > NEAR + rad && (rad * this.f) / zc < 3) return false;
    const n = wp.length / 3, hw = this.W / 2, hh = this.H / 2, f = this.f;
    for (let i = 0; i < n; i++) {
      const dx = wp[i * 3] - cam[0], dy = wp[i * 3 + 1] - cam[1], dz = wp[i * 3 + 2] - cam[2];
      const z = dx * fw[0] + dy * fw[1] + dz * fw[2];
      cz[i] = z;
      if (z >= NEAR) { sc[i * 2] = hw + (dx * r[0] + dy * r[1] + dz * r[2]) * f / z; sc[i * 2 + 1] = hh - (dx * u[0] + dy * u[1] + dz * u[2]) * f / z; }
    }
    const styles = this._modelStyles || (this._modelStyles = new Map());
    if (this._modelAmb !== this.opts.ambient) { styles.clear(); this._modelAmb = this.opts.ambient; }
    for (let i = 0; i < idx.length; i += 3) {
      const A = idx[i], B = idx[i + 1], C = idx[i + 2];
      // Rückseite (Normale zeigt von der Kamera weg) weglassen
      if (nrm[i] * (wp[A * 3] - cam[0]) + nrm[i + 1] * (wp[A * 3 + 1] - cam[1]) + nrm[i + 2] * (wp[A * 3 + 2] - cam[2]) >= 0) continue;
      const za = cz[A], zb = cz[B], zcc = cz[C];
      if (za < NEAR && zb < NEAR && zcc < NEAR) continue;
      const lam = Math.max(0, nrm[i] * LIGHT[0] + nrm[i + 1] * LIGHT[1] + nrm[i + 2] * LIGHT[2]);
      const k = Math.round((0.55 + 0.65 * lam) * 20) / 20, sk = o.color + k;
      let style = styles.get(sk);
      if (!style) { style = this.shade(o.color, k); styles.set(sk, style); }
      const depth = (za + zb + zcc) / 3;
      if (za < NEAR || zb < NEAR || zcc < NEAR) {   // teilweise hinter der Kamera: abschneiden wie die Wände
        faces.push({ depth, style, pts: [[wp[A * 3], wp[A * 3 + 1], wp[A * 3 + 2]], [wp[B * 3], wp[B * 3 + 1], wp[B * 3 + 2]], [wp[C * 3], wp[C * 3 + 1], wp[C * 3 + 2]]] });
      } else faces.push({ depth, style, tri: i, W });
    }
    return true;
  }
  /** Umriss der Grundfläche (konvexe Hülle in x/z) für den Grundriss */
  modelHull(o) {
    const W = this.modelWorld(o); if (!W) return null;
    if (W.hull) return W.hull;
    const pts = [];
    for (let i = 0; i < W.wp.length; i += 3) pts.push([W.wp[i], W.wp[i + 2]]);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o2, a, b) => (a[0] - o2[0]) * (b[1] - o2[1]) - (a[1] - o2[1]) * (b[0] - o2[0]);
    const lo = [], hi = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    W.hull = lo.slice(0, -1).concat(hi.slice(0, -1));
    return W.hull;
  }

  drawTrusses(fixtures) {
    const { ctx } = this;
    const v = this.venue, hw = v.width / 2;
    const seen = new Set();
    for (const f of fixtures) {
      if (f.mount !== 'truss' || this.venue.preset !== 'stage' || smartLook(f)) continue; // Traversen nur auf der Bühne (nicht für Smart-Home-Lampen)
      const key = (Math.round(f.y * 4) / 4) + ':' + (Math.round(f.z * 4) / 4);
      if (seen.has(key)) continue;
      seen.add(key);
      const y = f.y + 0.3, z = f.z, h = 0.3;
      const pa = this.project([-hw, y, z]), pb = this.project([hw, y, z]);
      if (!pa || !pb) continue;
      const s = this.scaleAt([f.x, y, z]);
      ctx.strokeStyle = '#5b6170'; ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath();
      this.line([-hw, y - h / 2, z], [hw, y - h / 2, z]); this.line([-hw, y + h / 2, z], [hw, y + h / 2, z]);
      for (let x = -hw, k = 0; x < hw; x += h, k++) this.line([x, y + (k % 2 ? -h : h) / 2, z], [Math.min(hw, x + h), y + (k % 2 ? h : -h) / 2, z]);
      ctx.stroke();
    }
  }

  /** Strahlursprung und -richtung je Kopf */
  geometry(f, st) {
    const n = headCount(f);
    const dir = fixtureDirection(f, st);
    const lensOff = isMoving(f) ? 0.22 : 0.1;
    // Zellen eines Mehrkopf-Geräts liegen quer zur Strahlrichtung
    const across = norm(cross(dir, Math.abs(dir[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]));
    const axis = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : across;
    const heads = [];
    for (let h = 0; h < n; h++) {
      const off = n > 1 ? (h - (n - 1) / 2) * f.cellWidth : 0;
      heads.push(add(add([f.x, f.y, f.z], mul(axis, off)), mul(dir, lensOff)));
    }
    return { dir, heads };
  }

  drawBody(f, st) {
    const lk = smartLook(f);
    if (lk && lk.shape !== 'spot') { this.drawSmartBody(f, st, lk); return; }
    const { ctx } = this;
    const P = this.project([f.x, f.y, f.z]);
    if (!P) return;
    const [cx, cy] = P;
    const s = this.f / P[2];
    const { dir } = this.geometry(f, st);
    const tip = this.project(add([f.x, f.y, f.z], mul(dir, 0.5)));
    const ang = tip ? Math.atan2(tip[1] - cy, tip[0] - cx) : 0;
    const n = headCount(f);
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = '#23262e'; ctx.strokeStyle = '#4a4f5c'; ctx.lineWidth = 1;
    let r;
    if (isMoving(f)) {
      const k = s * (f.bodySize ? f.bodySize / 2 : 0.2);   // LightDeck: Größe aus der Gerätedefinition (<Dimensions>)
      const up = f.mount === 'truss' ? -1 : 1;
      ctx.fillRect(-k * 1.1, up < 0 ? -k * 1.3 : k * 0.9, k * 2.2, k * 0.4);
      ctx.fillRect(-k * 1.1, -k * 0.9, k * 0.3, k * 1.8); ctx.fillRect(k * 0.8, -k * 0.9, k * 0.3, k * 1.8);
      ctx.rotate(ang);
      roundRect(ctx, -k * 0.6, -k * 0.65, k * 1.5, k * 1.3, k * 0.3); ctx.fill(); ctx.stroke();
      r = k * 1.3;
    } else if (n > 1) {
      const w = n * f.cellWidth * s, hgt = Math.max(4, f.cellWidth * 0.6 * s);
      roundRect(ctx, -w / 2 - 2, -hgt / 2, w + 4, hgt, 2); ctx.fill(); ctx.stroke();
      r = w / 2;
    } else {
      const k = s * (f.bodySize ? f.bodySize / 2 : 0.15);
      ctx.rotate(ang);
      roundRect(ctx, -k * 1.2, -k, k * 2, k * 2, k * 0.35); ctx.fill(); ctx.stroke();
      r = k * 1.3;
    }
    ctx.restore();
    this.hits.push({ id: f.id, x: cx, y: cy, r: clamp(r, 9, 60) });
  }

  drawLight(f, st) {
    const lk = smartLook(f);
    if (lk) { this.drawSmartLight(f, st, lk); return; }
    const { ctx } = this;
    const { dir, heads } = this.geometry(f, st);
    const half = Math.max(1, st.beamAngle) / 2 * Math.PI / 180;
    heads.forEach((o, i) => {
      const hd = st.heads[i] || st.heads[0];
      const I = hd.intensity;
      if (I <= 0.003) return;
      const col = hd.rgb.map((c) => Math.round(c * 255));
      const copies = st.prism ? [[0, 0], [0.12, 0], [-0.06, 0.1]] : [[0, 0]];
      for (const [px, py] of copies) {
        const d = norm(add(dir, add(mul(this.right, px), mul([0, 1, 0], py))));
        this.beam(o, d, half, col, I / copies.length, st.gobo);
      }
      const L = this.project(o);
      if (!L) return;
      const lr = (this.f / L[2]) * (headCount(f) > 1 ? f.cellWidth * 0.45 : 0.12);
      const g = ctx.createRadialGradient(L[0], L[1], 0, L[0], L[1], lr * 2.5);
      g.addColorStop(0, rgba(mixWhite(col, 0.6), Math.min(1, I * 1.2)));
      g.addColorStop(0.35, rgba(col, I * 0.8));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(L[0], L[1], lr * 2.5, 0, Math.PI * 2); ctx.fill();
    });
  }

  beam(o, d, half, col, I, gobo, range = 0) {
    const { ctx } = this;
    // LightDeck Console: mit Reichweite (Smart-Home-Spot) endet der Strahl dort und wird zum Ende hin schwächer
    let hit = this.raycast(o, d, range > 0 ? range : 40);
    if (hit && range > 0) I *= Math.max(0.15, falloff(hit.t, range * 1.25));
    const t = hit ? hit.t : (range > 0 ? range : 25);
    const radius = (tt) => tt * Math.tan(half);
    // sichtbares Stück des Strahls (vor der Kamera)
    const co = this.toCam(o), ce = this.toCam(add(o, mul(d, t)));
    let t0 = 0, t1 = t;
    if (co[2] < NEAR && ce[2] < NEAR) return;
    if (co[2] < NEAR) t0 = t * (NEAR - co[2]) / (ce[2] - co[2]) + 0.01;
    if (ce[2] < NEAR) t1 = t * (NEAR - co[2]) / (ce[2] - co[2]) - 0.01;
    const A = this.project(add(o, mul(d, t0))), B = this.project(add(o, mul(d, t1)));
    const haze = this.opts.haze;
    if (A && B && haze > 0.01) {
      const ax = B[0] - A[0], ay = B[1] - A[1], len = Math.hypot(ax, ay);
      const r0 = Math.max(0.06, radius(t0)) * this.f / A[2], r1 = radius(t1) * this.f / B[2];
      if (len > 2) {
        const nx = -ay / len, ny = ax / len;
        const g = ctx.createLinearGradient(A[0], A[1], B[0], B[1]);
        const a0 = Math.min(0.9, I * haze * 0.55);
        g.addColorStop(0, rgba(col, a0)); g.addColorStop(0.6, rgba(col, a0 * 0.45)); g.addColorStop(1, rgba(col, a0 * 0.15));
        ctx.fillStyle = g; ctx.beginPath();
        ctx.moveTo(A[0] + nx * r0, A[1] + ny * r0); ctx.lineTo(B[0] + nx * r1, B[1] + ny * r1);
        ctx.lineTo(B[0] - nx * r1, B[1] - ny * r1); ctx.lineTo(A[0] - nx * r0, A[1] - ny * r0);
        ctx.closePath(); ctx.fill();
      }
      if (len < r1 * 0.8) { // Strahl zeigt fast auf den Betrachter
        const rr = Math.max(r1, 20);
        const g = ctx.createRadialGradient(A[0], A[1], 0, A[0], A[1], rr);
        g.addColorStop(0, rgba(col, I * haze * 0.5)); g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(A[0], A[1], rr, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (!hit) return;
    const r = Math.max(0.05, radius(hit.t));
    // gleiche Lichtmenge auf größerer Fläche = schwächerer Fleck (sonst überstrahlen breite Wandfluter alles)
    const a = Math.min(1, I * 0.9 * clamp(1.1 / (0.5 + r), 0.18, 1));
    // Lichtfleck als Kreis auf der getroffenen Fläche
    const u = norm(cross(hit.n, Math.abs(hit.n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(hit.n, u);
    const spot = (center, rad, alpha) => this.spotOn(center, hit.n, rad, col, alpha);
    if (gobo > 0) {
      const k = 3 + (gobo % 5);
      for (let i = 0; i < k; i++) { const w = i / k * Math.PI * 2 + gobo; spot(add(hit.p, add(mul(u, Math.cos(w) * r * 0.55), mul(v, Math.sin(w) * r * 0.55))), r * 0.3, a); }
    } else spot(hit.p, r, a);
  }

  /** Lichtfleck (Kreis mit weichem Rand) auf einer Fläche mit der Normalen n */
  spotOn(center, n, rad, col, alpha, soft = 0.7) {
    const { ctx } = this;
    const u = norm(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(n, u);
    const c = add(center, mul(n, 0.01));
    const C = this.project(c);
    if (!C) return;
    const pts = [];
    for (let k = 0; k < 20; k++) { const w = (k / 20) * Math.PI * 2; pts.push(add(c, add(mul(u, Math.cos(w) * rad), mul(v, Math.sin(w) * rad)))); }
    const sp = this.polyScreen(pts);
    if (sp.length < 3) return;
    const R = Math.max(2, ...sp.map(([x, y]) => Math.hypot(x - C[0], y - C[1])));
    const g = ctx.createRadialGradient(C[0], C[1], 0, C[0], C[1], R);
    g.addColorStop(0, rgba(col, alpha)); g.addColorStop(soft, rgba(col, alpha * (soft > 0.5 ? 0.75 : 0.35))); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; ctx.beginPath();
    sp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath(); ctx.fill();
  }

  // ------------------------------------------------------------ LightDeck Console: Smart-Home-Lampen (sim/smartlamp.js)
  /** Farbe eines Kopfs zum Zeichnen (null = aus) */
  smartColor(st, h) {
    const hd = st.heads[h] || st.heads[0];
    if (!hd || this.app.blackout || hd.intensity <= 0.01) return null;
    return { col: hd.rgb.map((c) => Math.round(c * 255)), I: hd.intensity };
  }
  /** Körper: Birne (Kugel mit Fassung), Leiste (Band, je Abschnitt in seiner Farbe), Tischlampe (Schirm mit Fuß) */
  drawSmartBody(f, st, lk) {
    const { ctx } = this;
    const pos = [f.x, f.y, f.z];
    const P = this.project(pos);
    if (!P) return;
    const s = this.f / P[2], dir = fixtureDirection(f, st), n = headCount(f);
    let r;
    if (isLong(lk.shape)) {
      const [e0, e1] = stripEnds(pos, lk, dir);
      const A = this.project(e0), B = this.project(e1);
      if (!A || !B) return;
      const w = clamp(0.035 * s, 3, 16);
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = '#1b1e25'; ctx.lineWidth = w + 3; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.lineCap = 'butt';
      for (let k = 0; k < n; k++) {
        const c = this.smartColor(st, k);
        const a0 = k / n, a1 = (k + 1) / n;
        ctx.strokeStyle = c ? rgba(mixWhite(c.col, 0.25), 0.35 + 0.65 * c.I) : '#4a4f5c';
        ctx.lineWidth = w; ctx.beginPath();
        ctx.moveTo(A[0] + (B[0] - A[0]) * a0, A[1] + (B[1] - A[1]) * a0); ctx.lineTo(A[0] + (B[0] - A[0]) * a1, A[1] + (B[1] - A[1]) * a1); ctx.stroke();
      }
      ctx.restore();
      this.hits.push({ id: f.id, x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, r: clamp(w * 1.2, 9, 24), seg: [A[0], A[1], B[0], B[1]] });
      return;
    } else if (lk.shape === 'table') {
      const k = s * 0.1, foot = this.project([f.x, Math.max(0, f.y - 0.45), f.z]);
      const c = this.smartColor(st, 0);
      if (foot) { ctx.strokeStyle = '#4a4f5c'; ctx.lineWidth = Math.max(1.5, k * 0.15); ctx.beginPath(); ctx.moveTo(P[0], P[1]); ctx.lineTo(foot[0], foot[1]); ctx.stroke();
        ctx.fillStyle = '#23262e'; ctx.fillRect(foot[0] - k * 0.9, foot[1] - k * 0.15, k * 1.8, k * 0.3); }
      ctx.fillStyle = c ? rgba(mixWhite(c.col, 0.5), 0.4 + 0.5 * c.I) : '#3a3a40'; ctx.strokeStyle = '#4a4f5c'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(P[0] - k * 0.9, P[1] - k * 1.1); ctx.lineTo(P[0] + k * 0.9, P[1] - k * 1.1); ctx.lineTo(P[0] + k * 1.5, P[1] + k * 0.6);
      ctx.lineTo(P[0] - k * 1.5, P[1] + k * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
      r = clamp(k * 1.6, 9, 60);
    } else {
      // Birne: Fassung auf der Seite gegenüber der Abstrahlrichtung
      const k = clamp(s * 0.06, 4, 40), c = this.smartColor(st, 0);
      const back = this.project(add(pos, mul(dir, -0.09)));
      if (back) { ctx.strokeStyle = '#5b6170'; ctx.lineWidth = Math.max(2, k * 0.7); ctx.beginPath(); ctx.moveTo(P[0], P[1]); ctx.lineTo(back[0], back[1]); ctx.stroke(); }
      ctx.fillStyle = c ? rgba(mixWhite(c.col, 0.55), 0.55 + 0.45 * c.I) : '#5c5a52'; ctx.strokeStyle = '#2b2e36'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(P[0], P[1], k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      r = k * 1.4;
    }
    this.hits.push({ id: f.id, x: P[0], y: P[1], r: clamp(r, 9, 60) });
  }
  /**
   * Licht einer Smart-Home-Lampe: nur bis zur Reichweite, je Lichtpunkt ein Schein in der Luft und Lichtflecken auf den Flächen in
   * Reichweite (Boden, Wände, Decke, Möbel – in Richtung der Flächen und der Abstrahlrichtung, nur innerhalb des Abstrahlwinkels).
   */
  drawSmartLight(f, st, lk) {
    const { ctx } = this;
    const dir = fixtureDirection(f, st), n = headCount(f), R = lk.range, long = isLong(lk.shape);
    const ems = emitters([f.x, f.y, f.z], lk, n, dir);
    if (lk.shape === 'spot') {
      const half = Math.max(1, lk.beamAngle) / 2 * Math.PI / 180;
      for (const em of ems) {
        const c = this.smartColor(st, em.head); if (!c) continue;
        this.beam(em.p, dir, half, c.col, c.I, 0, R);
        this.glow(em.p, c.col, c.I, 0.12);
      }
      return;
    }
    const faces = this.smartFaces();
    for (const em of ems) {
      const c = this.smartColor(st, em.head); if (!c) continue;
      const w = c.I * (long ? Math.min(1, em.share * 3) : 1);
      // Schein in der Luft um die Lampe (Nebel macht ihn etwas größer)
      this.glow(em.p, c.col, w * (0.45 + 0.3 * this.opts.haze), long ? Math.min(0.4, R * 0.15) : R * 0.08);
      for (const fc of faces) {
        const pool = this.smartPool(em.p, dir, lk, fc);
        if (!pool) continue;
        const sp = this.polyScreen(fc.pts);
        if (sp.length < 3) continue;
        // nur auf der Fläche selbst (Wand, Boden, Möbelseite) – nicht darüber hinaus
        ctx.save(); ctx.beginPath(); sp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
        this.spotOn(pool.foot, fc.n, pool.rad, c.col, Math.min(1, w * pool.k * (long ? 1.3 : 0.5)), long ? 0.55 : 0.35);
        ctx.restore();
      }
    }
  }
  /**
   * Flächen, auf die Smart-Home-Lampen Licht werfen: Boden, Wände, Decke (wie drawRoom) und die Seiten der Möbel –
   * { n (zeigt zur beleuchteten Seite), d (n·p + d = 0), pts (Umriss) }
   */
  smartFaces() {
    // je Bild nur einmal prüfen, ob sich der Raum geändert hat (draw setzt _facesFrame zurück)
    if (this._smartFaces && this._facesFrame) return this._smartFaces.list;
    this._facesFrame = true;
    const v = this.venue, hw = v.width / 2, D = v.depth, Hh = v.height;
    const key = JSON.stringify([hw, D, Hh, v.roof, v.eaves, v.walls, v.ceiling, v.outdoor, v.objects.map((o) => [o.type, o.x, o.y, o.z, o.w, o.h, o.d])]);
    if (this._smartFaces?.key === key) return this._smartFaces.list;
    const gable = v.roof === 'gable', E = gable ? Math.min(v.eaves || Hh, Hh) : Hh;
    const endWall = (z) => (gable ? [[-hw, 0, z], [hw, 0, z], [hw, E, z], [0, Hh, z], [-hw, E, z]] : [[-hw, 0, z], [hw, 0, z], [hw, Hh, z], [-hw, Hh, z]]);
    const G = v.outdoor ? 250 : 0;
    const list = [{ n: [0, 1, 0], d: 0, pts: [[-hw - G, 0, -G], [hw + G, 0, -G], [hw + G, 0, D + G], [-hw - G, 0, D + G]] }];
    if (v.walls.front) list.push({ n: [0, 0, 1], d: 0, pts: endWall(0) });
    if (v.walls.back) list.push({ n: [0, 0, -1], d: D, pts: endWall(D) });
    if (v.walls.left) list.push({ n: [1, 0, 0], d: hw, pts: [[-hw, 0, 0], [-hw, 0, D], [-hw, E, D], [-hw, E, 0]] });
    if (v.walls.right) list.push({ n: [-1, 0, 0], d: hw, pts: [[hw, 0, 0], [hw, 0, D], [hw, E, D], [hw, E, 0]] });
    if (v.ceiling && !gable) list.push({ n: [0, -1, 0], d: Hh, pts: [[-hw, Hh, 0], [hw, Hh, 0], [hw, Hh, D], [-hw, Hh, D]] });
    if (v.ceiling && gable) {
      const k = (Hh - E) / hw, len = Math.hypot(k, 1), d = (E + k * hw) / len;
      list.push({ n: [k / len, -1 / len, 0], d, pts: [[-hw, E, 0], [0, Hh, 0], [0, Hh, D], [-hw, E, D]] });
      list.push({ n: [-k / len, -1 / len, 0], d, pts: [[0, Hh, 0], [hw, E, 0], [hw, E, D], [0, Hh, D]] });
    }
    for (const o of v.objects) {
      if (SEE_THROUGH.has(o.type)) continue;
      const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, y0 = o.y, y1 = o.y + o.h, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
      const box = [[[0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]], [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
        [[0, 0, -1], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]], [[1, 0, 0], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]],
        [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]]];
      for (const [n, pts] of box) list.push({ n, d: -dot(n, pts[0]), pts, obj: true });
    }
    // Umriss als Kasten (schnelles Aussortieren: Fläche außer Reichweite → kein Strahl nötig)
    for (const fc of list) {
      fc.mn = [0, 1, 2].map((k) => Math.min(...fc.pts.map((p) => p[k])));
      fc.mx = [0, 1, 2].map((k) => Math.max(...fc.pts.map((p) => p[k])));
    }
    this._smartFaces = { key, list };
    return list;
  }
  /**
   * Lichtfleck einer Smart-Home-Lampe (Lichtpunkt o, Richtung dir) auf einer Fläche: Fußpunkt, Radius √(range² − t²), Stärke
   * (Abfall mit der Entfernung, bei Leisten mal cos zur Fläche) – oder null (außer Reichweite, außerhalb des Abstrahlwinkels,
   * Rückseite, etwas dazwischen)
   */
  smartPool(o, dir, lk, fc) {
    const R = lk.range, t = dot(fc.n, o) + fc.d;
    if (t <= 0.01 || t >= R) return null;
    if (Math.hypot(...[0, 1, 2].map((k) => Math.max(fc.mn[k] - o[k], 0, o[k] - fc.mx[k]))) >= R) return null;   // Fläche selbst zu weit weg
    const d = mul(fc.n, -1);
    if (!inBeam(d, dir, lk.beamAngle)) return null;
    const k = (isLong(lk.shape) ? dot(d, dir) : 1) * falloff(t, R);
    if (k < 0.02) return null;
    // etwas dazwischen (Fernseher vor der Wand, Tisch über dem Boden): Fleck schwächer – Licht kommt am Rand trotzdem vorbei
    const hit = this.raycast(o, d, t + 0.05);
    const shade = hit && hit.t < t - 0.05 ? 0.6 : 1;
    return { foot: add(o, mul(d, t)), rad: spotRadius(t, R, lk.beamAngle, isLong(lk.shape) ? 0.45 : 0.15), k: k * shade };
  }
  /** weicher Schein um einen Punkt (Radius in Metern) */
  glow(p, col, I, radius) {
    const L = this.project(p); if (!L || I <= 0.003) return;
    const { ctx } = this, rr = Math.max(4, (this.f / L[2]) * radius);
    const g = ctx.createRadialGradient(L[0], L[1], 0, L[0], L[1], rr);
    g.addColorStop(0, rgba(mixWhite(col, 0.6), Math.min(1, I))); g.addColorStop(0.25, rgba(col, I * 0.55)); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(L[0], L[1], rr, 0, Math.PI * 2); ctx.fill();
  }

  /** LightDeck Console: Leiste im Grundriss (Linie mit Länge und Drehung, je Abschnitt in seiner Farbe) */
  planStrip(f, st, lk) {
    const { ctx } = this, n = headCount(f);
    const [e0, e1] = stripEnds([f.x, f.y, f.z], lk, fixtureDirection(f, st));
    let [ax, ay] = this.pp(e0[0], e0[2]), [bx, by] = this.pp(e1[0], e1[2]);
    if (Math.hypot(bx - ax, by - ay) < 6) { const [cx, cy] = this.pp(f.x, f.z); ax = cx - 3; bx = cx + 3; ay = by = cy; }
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#c9cfdb'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.lineCap = 'butt';
    for (let k = 0; k < n; k++) {
      const c = this.smartColor(st, k);
      ctx.strokeStyle = c ? `rgb(${c.col})` : '#2a2e38'; ctx.lineWidth = 5; ctx.beginPath();
      ctx.moveTo(ax + (bx - ax) * k / n, ay + (by - ay) * k / n); ctx.lineTo(ax + (bx - ax) * (k + 1) / n, ay + (by - ay) * (k + 1) / n); ctx.stroke();
    }
    ctx.restore();
    return [ax, ay, bx, by];
  }
  /** LightDeck Console: Licht einer Smart-Home-Lampe von oben – Flecken auf Boden/Möbeln (Kreise) und Wänden (Streifen an der Wand) */
  planSmartLight(f, st, lk) {
    const { ctx } = this, dir = fixtureDirection(f, st), R = lk.range, long = isLong(lk.shape);
    const faces = this.smartFaces().filter((fc) => fc.n[1] > 0.5 || (Math.abs(fc.n[1]) < 0.1 && !fc.obj));   // Boden, Möbel oben, Wände
    const v = this.venue, [rx0, ry0] = this.pp(-v.width / 2, 0), [rx1, ry1] = this.pp(v.width / 2, v.depth);
    for (const em of emitters([f.x, f.y, f.z], lk, headCount(f), dir)) {
      const c = this.smartColor(st, em.head); if (!c) continue;
      const w = c.I * (long ? Math.min(1, em.share * 2.4) : 1);
      if (lk.shape === 'spot') {
        const hit = this.raycast(em.p, dir, R); if (!hit) continue;
        const [sx, sy] = this.pp(hit.p[0], hit.p[2]), rr = Math.max(3, hit.t * Math.tan(lk.beamAngle / 2 * Math.PI / 180) * this.ps);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        g.addColorStop(0, rgba(c.col, Math.min(1, w * 0.8 * Math.max(0.15, falloff(hit.t, R * 1.25))))); g.addColorStop(1, rgba(c.col, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      for (const fc of faces) {
        const pool = this.smartPool(em.p, dir, lk, fc); if (!pool) continue;
        const [sx, sy] = this.pp(pool.foot[0], pool.foot[2]), rr = Math.max(3, pool.rad * this.ps), a = Math.min(1, w * 0.55 * pool.k);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        g.addColorStop(0, rgba(c.col, a)); g.addColorStop(1, rgba(c.col, 0));
        ctx.save();
        if (fc.n[1] > 0.5) {   // Boden/Möbel: Fleck innerhalb ihres Umrisses
          ctx.beginPath(); fc.pts.forEach((p, i) => { const [px, py] = this.pp(p[0], p[2]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); ctx.closePath(); ctx.clip();
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.fill();
        } else {   // Wand: Lichtstreifen entlang der Wand, nur so lang wie die Wand
          ctx.beginPath(); ctx.rect(rx0 - 3, ry0 - 3, rx1 - rx0 + 6, ry1 - ry0 + 6); ctx.clip();
          const tx = -fc.n[2], tz = fc.n[0];
          ctx.strokeStyle = g; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(sx - tx * rr, sy - tz * rr); ctx.lineTo(sx + tx * rr, sy + tz * rr); ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
  drawLabel(f) {
    const { ctx } = this;
    const hit = this.hits.find((h) => h.id === f.id);
    if (!hit) return;
    const conflict = this.app.conflicts.has(f.id);
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    const below = f.mount === 'truss' ? -1 : 1;
    const y = hit.y - below * (hit.r + 12);
    const narrow = this.W < 520;
    const text = narrow ? f.name : `${f.name}  U${f.universe}·${String(f.address).padStart(3, '0')}`;
    const w = ctx.measureText(text).width + 8;
    const x = Math.max(w / 2 + 2, Math.min(this.W - w / 2 - 2, hit.x)); /* nicht über den Rand */
    const box = { x: x - w / 2, y: y - 9, w, h: 14 };
    const boxes = this.labelBoxes || (this.labelBoxes = []);
    const clash = boxes.some((o) => box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h);
    if (clash && f.id !== this.app.selected) return;
    boxes.push(box);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(box.x, box.y, w, 14);
    ctx.fillStyle = conflict ? '#ff6b6b' : '#c9cfdb';
    ctx.fillText(text, x, y + 2);
  }
  drawSelection() {
    const { ctx } = this;
    this.drawHighlight();
    ctx.strokeStyle = '#4aa8ff'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
    for (const sel of this.hits) {
      if (!this.isSel(sel.id)) continue;
      ctx.beginPath(); ctx.arc(sel.x, sel.y, sel.r + 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** Mitglieder der gewählten Gruppe markieren (orange) */
  drawHighlight() {
    const ids = this.app.highlight;
    if (!ids || !ids.length) return;
    const { ctx } = this;
    ctx.strokeStyle = '#ffb000'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.5;
    for (const h of this.hits) if (ids.includes(h.id)) { ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 10, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([]);
  }

  // ------------------------------------------------------------ Grundriss (von oben)
  planSetup() {
    // unten bleibt Platz für die Leiste über der Bühne (opts.bottomInset)
    const v = this.venue, pad = 30, bottom = this.opts.bottomInset ?? 0;
    const avail = this.H - 2 * pad - bottom, b = siteBounds(v);   // LightDeck Console: im Freien samt Gelände
    this.ps = Math.min((this.W - 2 * pad) / (b.x1 - b.x0), avail / (b.z1 - b.z0));
    // LightDeck Console: Grundriss zoomen und verschieben (planView), 1 = ganzer Raum
    const pv = this.planView || (this.planView = { zoom: 1, ox: 0, oy: 0 });
    this.ps *= pv.zoom;
    this.pox = this.W / 2 + pv.ox - ((b.x0 + b.x1) / 2) * this.ps; this.poy = pad + (avail - (b.z1 - b.z0) * this.ps) / 2 + pv.oy - b.z0 * this.ps;
  }
  /** Grundriss um den Bildpunkt (sx, sy) zoomen – der Punkt unter Maus/Fingern bleibt stehen */
  planZoom(factor, sx, sy) {
    this.planSetup();
    const [wx, wz] = this.unpp(sx, sy), pv = this.planView;
    pv.zoom = clamp(pv.zoom * factor, 0.5, 12);
    this.planSetup();
    pv.ox += sx - (this.pox + wx * this.ps); pv.oy += sy - (this.poy + wz * this.ps);
    this.planSetup();
  }
  planPan(dx, dy) { const pv = this.planView || (this.planView = { zoom: 1, ox: 0, oy: 0 }); pv.ox += dx; pv.oy += dy; }
  planReset() { this.planView = { zoom: 1, ox: 0, oy: 0 }; }
  pp(x, z) { return [this.pox + x * this.ps, this.poy + z * this.ps]; }
  unpp(sx, sy) { return [(sx - this.pox) / this.ps, (sy - this.poy) / this.ps]; }
  drawPlan(fixtures, states) {
    const { ctx } = this;
    const v = this.venue, hw = v.width / 2;
    this.planSetup();
    const [x0, y0] = this.pp(-hw, 0), [x1, y1] = this.pp(hw, v.depth);
    if (v.outdoor) {   // LightDeck Console: Gelände im Freien
      const b = siteBounds(v), [gx0, gy0] = this.pp(b.x0, b.z0), [gx1, gy1] = this.pp(b.x1, b.z1);
      ctx.fillStyle = this.shade(v.groundColor || '#1f2a16', 1.2); ctx.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
    }
    ctx.fillStyle = this.shade(v.floorColor, 1.2); ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (this.opts.grid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = Math.ceil(-hw); x <= hw; x++) { const [a] = this.pp(x, 0); ctx.moveTo(a, y0); ctx.lineTo(a, y1); }
      for (let z = 0; z <= v.depth; z++) { const [, b] = this.pp(0, z); ctx.moveTo(x0, b); ctx.lineTo(x1, b); }
      ctx.stroke();
    }
    ctx.strokeStyle = '#9aa0ad'; ctx.lineWidth = 3; ctx.beginPath();
    if (v.walls.front) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
    if (v.walls.back) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
    if (v.walls.left) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
    if (v.walls.right) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
    ctx.stroke();
    ctx.fillStyle = '#7b8396'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    const church = isChurchVenue(v);
    ctx.fillText(church ? t('Altar / Stirnwand') : t('Bühnenrückwand'), (x0 + x1) / 2, y0 - 8);
    ctx.fillText(church ? t('Eingang@@Tür') : t('Publikum'), (x0 + x1) / 2, y1 + 16);
    for (const o of [...v.objects].sort((a, b) => a.y + a.h - (b.y + b.h))) {
      const [a, b] = this.pp(o.x - o.w / 2, o.z - o.d / 2);
      ctx.fillStyle = this.shade(o.color, 1.1); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1;
      const hull = o.type === 'model' && this.modelHull(o);
      if (hull && hull.length >= 3) {   // LightDeck Console: 3D-Modell – Umriss der Grundfläche, Außenmaße gestrichelt
        ctx.beginPath(); hull.forEach(([hx, hz], i) => { const [px, py] = this.pp(hx, hz); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
        ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.stroke();
        ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.strokeRect(a, b, o.w * this.ps, o.d * this.ps); ctx.setLineDash([]);
        continue;
      }
      if (ROUND.has(o.type)) {   // LightDeck Console: rund (Tisch, Baum, Brunnen …)
        ctx.beginPath(); ctx.ellipse(a + o.w * this.ps / 2, b + o.d * this.ps / 2, o.w * this.ps / 2, o.d * this.ps / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        continue;
      }
      if (SEE_THROUGH.has(o.type)) { ctx.strokeStyle = 'rgba(176,182,196,.9)'; ctx.strokeRect(a, b, o.w * this.ps, o.d * this.ps); continue; }   // Traverse: nur Umriss
      ctx.fillRect(a, b, o.w * this.ps, o.d * this.ps); ctx.strokeRect(a, b, o.w * this.ps, o.d * this.ps);
    }
    // Lichtflecken auf dem Boden/Objekten (von oben gesehen)
    ctx.globalCompositeOperation = 'lighter';
    if (!this.app.blackout) for (const f of fixtures) {
      const lk = smartLook(f);
      if (lk) { this.planSmartLight(f, states.get(f.id), lk); continue; }   // LightDeck Console: nur in Reichweite
      const st = states.get(f.id); const { dir, heads } = this.geometry(f, st);
      const half = Math.max(1, st.beamAngle) / 2 * Math.PI / 180;
      heads.forEach((o, i) => {
        const hd = st.heads[i] || st.heads[0]; if (hd.intensity <= 0.003) return;
        const hit = this.raycast(o, dir, 40); if (!hit) return;
        const col = hd.rgb.map((c) => Math.round(c * 255));
        const [sx, sy] = this.pp(hit.p[0], hit.p[2]);
        const R = Math.max(3, hit.t * Math.tan(half) * this.ps);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
        const a = Math.min(1, hd.intensity * 0.8);
        g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
      });
    }
    ctx.globalCompositeOperation = 'source-over';
    const labels = [];
    const selId = this.app.selected;
    const order = [...fixtures].sort((a, b) => (a.id === selId) - (b.id === selId)).reverse(); // gewählte Lampe zuerst beschriften
    for (const f of order) {
      const st = states.get(f.id); const { dir } = this.geometry(f, st);
      const [sx, sy] = this.pp(f.x, f.z);
      const hit = this.raycast([f.x, f.y, f.z], dir, 40);
      if (hit) { // Richtung bis zum Auftreffpunkt
        const [ex, ey] = this.pp(hit.p[0], hit.p[2]);
        ctx.strokeStyle = 'rgba(255,200,120,.35)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
      }
      const on = st.heads.some((h) => h.intensity > 0.01);
      const lit = st.heads[0].rgb.map((c) => Math.round(c * 255));
      ctx.fillStyle = on ? `rgb(${lit})` : '#2a2e38'; ctx.strokeStyle = '#c9cfdb'; ctx.lineWidth = 1.5;
      const lk = smartLook(f);
      let seg = null;
      if (lk && isLong(lk.shape)) seg = this.planStrip(f, st, lk);   // LightDeck Console: Leiste mit Länge und Drehung
      else {
        ctx.beginPath();
        if (isMoving(f) || (lk && lk.shape !== 'spot')) ctx.arc(sx, sy, lk ? 6 : 8, 0, Math.PI * 2); else ctx.rect(sx - 7, sy - 7, 14, 14);
        ctx.fill(); ctx.stroke();
      }
      if (this.opts.labels || this.selectMode) {   // LightDeck Console: beim Auswählen immer mit Namen
        ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
        const text = `${f.name} · ${f.y.toFixed(1)} m`;
        const tw = ctx.measureText(text).width;
        const box = { x: sx + 11 + tw > this.W - 4 ? sx - 11 - tw : sx + 11, y: sy - 7, w: tw, h: 14 }; /* am rechten Rand links neben die Lampe */
        const clash = labels.some((o) => box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h);
        if (!clash || f.id === selId) { // überlappende Beschriftungen weglassen (gewählte Lampe immer)
          labels.push(box);
          ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(box.x - 2, box.y, box.w + 4, box.h);
          ctx.fillStyle = this.app.conflicts.has(f.id) ? '#ff6b6b' : '#c9cfdb';
          ctx.fillText(text, box.x, sy + 4);
        }
      }
      this.hits.push({ id: f.id, x: sx, y: sy, r: 11, ...(seg ? { seg } : {}) });
    }
    // Zielpunkt der ausgewählten festen Lampe
    const sel = this.app.selected && fixtures.find((f) => f.id === this.app.selected);
    if (sel && !isMoving(sel)) {
      const tg = this.targetOf(sel);
      const [tx, ty] = this.pp(tg.x, tg.z), [sx, sy] = this.pp(sel.x, sel.z);
      ctx.strokeStyle = '#4aa8ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.beginPath(); ctx.arc(tx, ty, 9, 0, Math.PI * 2); ctx.moveTo(tx - 13, ty); ctx.lineTo(tx + 13, ty); ctx.moveTo(tx, ty - 13); ctx.lineTo(tx, ty + 13); ctx.stroke();
      ctx.fillStyle = '#4aa8ff'; ctx.textAlign = 'left'; ctx.fillText(t('Ziel {m} m', { m: (tg.y ?? 1).toFixed(1) }), tx + 12, ty - 8);
      this.targetHit = { x: tx, y: ty, r: 13, id: sel.id };
    } else this.targetHit = null;
    // LightDeck Console: Anfasser zum Drehen einer Leiste (am Ende der Leiste)
    const slk = sel && !this.app.readOnly ? smartLook(sel) : null;
    if (slk && isLong(slk.shape)) {
      const [, e1] = stripEnds([sel.x, sel.y, sel.z], slk, fixtureDirection(sel, states.get(sel.id)));
      const [hx, hy] = this.pp(e1[0], e1[2]);
      ctx.fillStyle = '#4aa8ff'; ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0b1220'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('⟳', hx, hy + 4);
      this.rotHit = { x: hx, y: hy, r: 14, id: sel.id };
    } else this.rotHit = null;
    this.drawHighlight();
    this.roomEdit()?.drawOverlay(this, ctx);
    ctx.strokeStyle = '#4aa8ff'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
    for (const h of this.hits) if (this.isSel(h.id)) { ctx.beginPath(); ctx.arc(h.x, h.y, 15, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([]);
    this.drawPicked();
    // Rahmen zum Auswählen mehrerer Lampen
    if (this.lampBand) {
      const { x0, y0, x1, y1 } = this.lampBand;
      ctx.fillStyle = 'rgba(74,168,255,.12)'; ctx.strokeStyle = '#4aa8ff'; ctx.setLineDash([4, 3]);
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); ctx.setLineDash([]);
    }
  }
  /** Zielpunkt einer festen Lampe (gesetzt oder aus der aktuellen Ausrichtung abgeleitet) */
  targetOf(f) {
    if (f.target) return f.target;
    const st = { pan: f.aimPan || 0, tilt: f.aimTilt || 0 };
    const d = beamDirection(f, st.pan, st.tilt);
    const hit = this.raycast([f.x, f.y, f.z], d, 40);
    const p = hit ? hit.p : add([f.x, f.y, f.z], mul(d, 5));
    return { x: p[0], y: Math.max(0, p[1]), z: p[2] };
  }

  // ------------------------------------------------------------ LightDeck Console: Lampen auswählen (Szenen-Editor)
  /**
   * Auswahl-Modus an (Objekt) oder aus (null). Antippen wählt/abwählt, im Grundriss Rahmen ziehen = dazu; es wird nie etwas
   * verschoben. Ein Finger auf freier Fläche dreht (3D), zwei Finger zoomen/schieben wie sonst.
   * @param {{isSel: (id) => boolean, onSelect: (ids: string[], how: 'toggle'|'add') => void, choose?: (ids: string[], x: number, y: number) => void}|null} sel
   *   choose: mehrere Lampen fast an derselben Stelle – kleine Liste anbieten (x/y = Bildschirmpunkt)
   */
  setSelectMode(sel) { this.selectMode = sel || null; this.lampBand = null; }
  /** Bildschirmpunkt (clientX/Y) zu einem Punkt im Raumbild */
  clientOf(x, y) { const r = this.canvas.getBoundingClientRect(), k = this.W ? r.width / this.W : 1; return { x: r.left + x * k, y: r.top + y * k }; }
  /** Bildschirmposition einer Lampe im zuletzt gezeichneten Bild (null = nicht zu sehen) – auch für Tests */
  screenOf(id) { const h = this.hits.find((x) => x.id === id); return h ? this.clientOf(h.x, h.y) : null; }
  /** Lampen im Umkreis des Punkts (großzügig: Lampe + pad Pixel), nächste zuerst */
  hitsAt(x, y, pad) {
    return this.hits.map((h) => ({ id: h.id, d: hitDist(h, x, y), r: h.r })).filter((h) => h.d <= h.r + pad).sort((a, b) => a.d - b.d);
  }
  /** Antippen im Auswahl-Modus: nächste Lampe umschalten; liegen mehrere fast gleich nah → Auswahlliste */
  pickAt(x, y, touch) {
    const sm = this.selectMode; if (!sm) return;
    const c = this.hitsAt(x, y, touch ? 20 : 8);
    if (!c.length) return;
    const close = c.filter((h) => h.d - c[0].d <= 10);
    if (close.length > 1 && sm.choose) { const p = this.clientOf(x, y); sm.choose(close.slice(0, 10).map((h) => h.id), p.x, p.y); return; }
    sm.onSelect([c[0].id], 'toggle');
  }
  /** gewählte Lampen mit kräftigem Ring (dunkler Rand, damit er auch auf hellem Licht zu sehen ist) */
  drawPicked() {
    const sm = this.selectMode; if (!sm) return;
    const { ctx } = this;
    for (const h of this.hits) {
      if (!sm.isSel(h.id)) continue;
      const r = this.mode === 'plan' ? 14 : h.r + 5;
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = '#3ee0ff'; ctx.stroke();
    }
    ctx.lineWidth = 1;
  }

  /** Raum-Editor (roomedit.js), nur im Grundriss und solange der Tab „Raum“ offen ist */
  /** LightDeck Console: mehrere Lampen gewählt (app.isSelected), sonst nur app.selected */
  isSel(id) { return this.app.isSelected ? this.app.isSelected(id) : id === this.app.selected; }
  /** LightDeck Console: Raum-Editor auch in 3D (Möbel antippen und auf dem Boden verschieben) */
  roomEdit3d() { const re = this.app.roomEdit; return re && re.active && !this.app.readOnly && this.mode === '3d' ? re : null; }
  /** sichtbare Flächen eines Möbels (wie in drawObjects) */
  objFaces(o) {
    const c = this.camPos;
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, y0 = o.y, y1 = o.y + o.h, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
    return [
      { pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], ok: c[1] > y1 },
      { pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], ok: c[2] > z1 },
      { pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], ok: c[2] < z0 },
      { pts: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], ok: c[0] > x1 },
      { pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], ok: c[0] < x0 },
    ].filter((f) => f.ok);
  }
  /** vorderstes Möbel unter dem Bildpunkt (Fläche, die am nächsten an der Kamera liegt) */
  objAt3d(x, y) {
    let best = null, bd = Infinity;
    const inside = (pts) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r; } return r; };
    for (const o of this.venue.objects || []) for (const f of this.objFaces(o)) {
      const sp = this.polyScreen(f.pts); if (sp.length < 3 || !inside(sp)) continue;
      const d = this.toCam(f.pts.reduce((a, p) => add(a, mul(p, 0.25)), [0, 0, 0]))[2];
      if (d > 0 && d < bd) { bd = d; best = o; }
    }
    return best;
  }
  /** Punkt auf der waagerechten Ebene in Höhe h unter dem Bildpunkt (null, wenn die Ebene nicht getroffen wird) */
  groundAt(x, y, h) {
    const dir = add(add(this.fwd, mul(this.right, (x - this.W / 2) / this.f)), mul(this.up, -(y - this.H / 2) / this.f));
    if (Math.abs(dir[1]) < 1e-6) return null;
    const t = (h - this.camPos[1]) / dir[1];
    if (t <= 0) return null;
    return add(this.camPos, mul(dir, t));
  }
  drawObjSelection3d() {
    const re = this.roomEdit3d(); if (!re) return;
    const { ctx } = this;
    ctx.strokeStyle = '#4aa8ff'; ctx.lineWidth = 2;
    for (const o of re.selected()) {
      const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, y0 = o.y, y1 = o.y + o.h, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
      for (const yy of [y0, y1]) {
        const sp = this.polyScreen([[x0, yy, z0], [x1, yy, z0], [x1, yy, z1], [x0, yy, z1]]);
        if (sp.length < 3) continue;
        ctx.beginPath(); sp.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.stroke();
      }
    }
  }
  roomEdit() { const re = this.app.roomEdit; return re && re.active && !this.app.readOnly && this.mode === 'plan' ? re : null; }

  /**
   * LightDeck Console: Weg einer gezogenen Lampe in Metern [x, y, z] aus dem Zeigerweg (tdx, tdy in Pixeln seit Beginn).
   * app.axis = 'x' | 'y' | 'z' sperrt auf eine Achse; Umschalt im Grundriss = nur die Hauptrichtung, in 3D = in die Tiefe.
   */
  dragVector(p, tdx, tdy, ev) {
    const axis = this.app.axis || '';
    if (this.mode === 'plan') {
      const mx = tdx / this.ps, mz = tdy / this.ps;
      if (axis === 'x') return [mx, 0, 0];
      if (axis === 'z') return [0, 0, mz];
      if (axis === 'y') return [0, -tdy / this.ps, 0];        // im Grundriss: nach oben ziehen = höher
      if (ev.shiftKey) return Math.abs(mx) >= Math.abs(mz) ? [mx, 0, 0] : [0, 0, mz];
      return [mx, 0, mz];
    }
    const pos = [p.x, p.y, p.z];
    if (axis) {
      const dir = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis];
      const a = this.project(pos), b = this.project(add(pos, dir));
      if (!a || !b) return [0, 0, 0];
      const sx = b[0] - a[0], sy = b[1] - a[1], l2 = sx * sx + sy * sy;
      if (l2 < 4) return [0, 0, 0];                          // Achse zeigt auf die Kamera
      return mul(dir, (tdx * sx + tdy * sy) / l2);
    }
    if (ev.shiftKey) { const k = this.venue.depth / 300; return [-this.fwd[0] * tdy * k, 0, -this.fwd[2] * tdy * k]; }
    const s = this.scaleAt(pos);
    return add(mul(this.right, tdx / s), mul(this.up, -tdy / s));
  }

  // ------------------------------------------------------------ Maus / Touch
  bindPointer() {
    const c = this.canvas;
    let drag = null;
    // LightDeck Console: Touch – ein Finger dreht, zwei Finger zoomen (auseinander/zusammen) und verschieben
    const touches = new Map();
    const pinchInfo = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    c.addEventListener('pointerdown', (ev) => {
      const { x, y } = this.local(ev);
      if (ev.pointerType === 'touch') {
        touches.set(ev.pointerId, { x, y });
        if (touches.size === 2 && (this.mode === '3d' || this.mode === 'plan') && (!drag || ['orbit', 'pan', 'band', 'planpan', 'pick'].includes(drag.kind))) {
          this.lampBand = null;
          drag = { kind: 'pinch', ...pinchInfo(), moved: !!drag?.moved };
          try { c.setPointerCapture(ev.pointerId); } catch { /* ohne Zeiger */ }
          return;
        }
        if (touches.size > 2 || drag?.kind === 'pinch') return;
      }
      if (this.placeMode) {   // LightDeck Console: Platz antippen – kurzes Tippen setzt, Ziehen verschiebt den Grundriss
        const kind = ev.button === 1 || ev.button === 2 ? 'planpan' : 'pick';
        drag = { kind, x, y, x0: x, y0: y, moved: false, touch: ev.pointerType === 'touch', place: true };
        try { c.setPointerCapture(ev.pointerId); } catch { /* ohne Zeiger */ }
        return;
      }
      if (this.selectMode) {   // LightDeck Console: Auswahl-Modus – antippen wählt, ziehen dreht (3D) bzw. Rahmen (Grundriss), nie verschieben
        const kind = ev.button === 1 || ev.button === 2 ? (this.mode === 'plan' ? 'planpan' : 'pan') : 'pick';
        drag = { kind, x, y, x0: x, y0: y, moved: false, touch: ev.pointerType === 'touch' };
        try { c.setPointerCapture(ev.pointerId); } catch { /* ohne Zeiger */ }
        return;
      }
      const ro = this.app.readOnly;
      if (!ro && this.mode === 'plan' && this.rotHit && Math.hypot(this.rotHit.x - x, this.rotHit.y - y) <= this.rotHit.r) {   // LightDeck Console: Leiste drehen
        drag = { kind: 'rot', id: this.rotHit.id, x, y, moved: false }; c.setPointerCapture(ev.pointerId); return;
      }
      if (!ro && this.mode === 'plan' && this.targetHit && Math.hypot(this.targetHit.x - x, this.targetHit.y - y) <= this.targetHit.r) {
        drag = { kind: 'target', id: this.targetHit.id, x, y }; c.setPointerCapture(ev.pointerId); return;
      }
      const hit = ro ? null : [...this.hits].reverse().find((h) => hitDist(h, x, y) <= h.r + 6);
      const re = this.roomEdit();
      // LightDeck Console: Grundriss verschieben – Finger auf freier Fläche (ohne „Mehrere“), rechte/mittlere Maustaste
      if (this.mode === 'plan' && !hit && (ev.button === 1 || ev.button === 2
          || (ev.pointerType === 'touch' && !this.app.multi && !(re && (re.handleAt(this, x, y) || re.objectAt(this, x, y)))))) {
        drag = { kind: 'planpan', x, y, moved: false }; c.setPointerCapture(ev.pointerId); return;
      }
      // Raum bearbeiten: Anfasser vor Lampen, Lampen vor Möbeln
      if (re && !hit && re.pointerDown(this, x, y, ev)) { if (this.app.selected) this.app.select(null); drag = { kind: 'room' }; c.setPointerCapture(ev.pointerId); return; }
      // LightDeck Console: Möbel in 3D antippen/ziehen (Tab „Möbel & Raum“)
      const re3 = !hit && this.roomEdit3d();
      const obj = re3 && this.objAt3d(x, y);
      if (obj) {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey || re3.multi) { re3.toggle(obj.id); if (!re3.sel.has(obj.id)) { drag = null; return; } }
        else if (!re3.sel.has(obj.id)) re3.select([obj.id]);
        const h = obj.y + obj.h, g0 = this.groundAt(x, y, h);
        if (g0) { drag = { kind: 'obj3d', x, y, h, g0, m: re3.beginMove(obj), moved: false }; c.setPointerCapture(ev.pointerId); return; }
      }
      // LightDeck Console: mehrere Lampen – Strg/⌘+Klick oder Schalter „Mehrere“ fügt hinzu bzw. entfernt
      const addSel = !ro && (ev.ctrlKey || ev.metaKey || !!this.app.multi);
      if (hit && addSel) {
        this.app.toggle ? this.app.toggle(hit.id) : this.app.select(hit.id);
        if (!this.isSel(hit.id)) { drag = null; return; }
      } else if (hit && !ro) { if (!this.isSel(hit.id)) this.app.select(hit.id); else this.app.setPrimary?.(hit.id); }
      else if (!ro && !addSel) this.app.select(null);
      if (hit) {
        re?.clear();
        const ids = this.app.selection ? this.app.selection() : [hit.id];
        const start = new Map(ids.map((id) => this.app.fixture(id)).filter(Boolean).map((f) => [f.id, { x: f.x, y: f.y, z: f.z }]));
        drag = { kind: 'fixture', id: hit.id, x, y, x0: x, y0: y, start, moved: false };
      } else if (!ro && this.mode === 'plan' && !this.app.roomEdit?.active) {
        this.lampBand = { x0: x, y0: y, x1: x, y1: y, add: addSel }; drag = { kind: 'band', x, y, moved: false };
      } else drag = { kind: ev.button === 2 || (ev.ctrlKey && !hit) ? 'pan' : 'orbit', x, y, moved: false };
      c.setPointerCapture(ev.pointerId);
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointermove', (ev) => {
      const { x, y } = this.local(ev);
      if (!drag && this.placeMode) { c.style.cursor = 'crosshair'; return; }
      if (!drag && this.selectMode) { c.style.cursor = this.hitsAt(x, y, 8).length ? 'pointer' : this.mode === '3d' ? 'move' : 'crosshair'; return; }
      if (!drag) {
        const over = !this.app.readOnly && this.hits.some((h) => hitDist(h, x, y) <= h.r + 6);
        const re = this.roomEdit();
        c.style.cursor = over ? 'grab' : re ? re.cursorAt(this, x, y) : (this.mode === '3d' ? 'move' : 'default');
        return;
      }
      if (drag.kind === 'room') { this.app.roomEdit.pointerMove(this, x, y, ev); return; }
      if (ev.pointerType === 'touch' && touches.has(ev.pointerId)) touches.set(ev.pointerId, { x, y });
      if (drag.kind === 'pinch') {
        if (touches.size < 2) return;
        const p = pinchInfo(), cam = this.venue.camera;
        if (this.mode === 'plan') { this.planPan(p.x - drag.x, p.y - drag.y); this.planZoom(p.d / drag.d, p.x, p.y); Object.assign(drag, p, { moved: true }); return; }
        cam.dist = clamp(cam.dist * (drag.d / p.d), 2, 120);
        const k = cam.dist / this.f, dx = p.x - drag.x, dy = p.y - drag.y;
        const r = this.right, fw = norm([this.fwd[0], 0, this.fwd[2]]);
        cam.tx -= (r[0] * dx - fw[0] * dy) * k; cam.tz -= (r[2] * dx - fw[2] * dy) * k;
        Object.assign(drag, p, { moved: true });
        return;
      }
      if (ev.pointerType === 'touch' && touches.size > 1) return;
      if (drag.kind === 'pick') {   // erst nach ein paar Pixeln ist es Ziehen statt Antippen
        if (Math.hypot(x - drag.x0, y - drag.y0) < (drag.touch ? 10 : 5)) return;
        if (drag.place) drag.kind = this.mode === 'plan' ? 'planpan' : 'orbit';
        else if (this.mode === 'plan') { drag.kind = 'band'; this.lampBand = { x0: drag.x0, y0: drag.y0, x1: x, y1: y, add: true }; } else drag.kind = 'orbit';
      }
      const dx = x - drag.x, dy = y - drag.y;
      drag.x = x; drag.y = y; drag.moved = true;
      const cam = this.venue.camera;
      if (drag.kind === 'orbit' && this.mode === '3d') {
        cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.005, -0.25, 1.5);
      } else if (drag.kind === 'pan' && this.mode === '3d') {
        const k = cam.dist / this.f;
        const r = this.right, fw = norm([this.fwd[0], 0, this.fwd[2]]);
        cam.tx -= (r[0] * dx - fw[0] * dy) * k; cam.tz -= (r[2] * dx - fw[2] * dy) * k;
      } else if (drag.kind === 'obj3d') {
        const g = this.groundAt(x, y, drag.h);
        if (g) this.app.roomEdit.applyMove(drag.m, g[0] - drag.g0[0], g[2] - drag.g0[2], { free: ev.altKey, straight: ev.shiftKey });
        c.style.cursor = 'grabbing';
      } else if (drag.kind === 'planpan') {
        this.planPan(dx, dy);
      } else if (drag.kind === 'band') {
        this.lampBand.x1 = x; this.lampBand.y1 = y;
      } else if (drag.kind === 'fixture') {
        const ref = this.app.fixture(drag.id), r0 = drag.start.get(drag.id) || { x: ref.x, y: ref.y, z: ref.z };
        const mv = this.dragVector(r0, x - drag.x0, y - drag.y0, ev);
        const v = this.venue;
        for (const [id, p] of drag.start) {
          const f = this.app.fixture(id); if (!f) continue;
          f.x = clamp(p.x + mv[0], -v.width / 2 - 3, v.width / 2 + 3);
          f.y = clamp(p.y + mv[1], 0, v.height);
          f.z = clamp(p.z + mv[2], -2, v.depth + 6);
          this.app.onFixtureMoved(f);
        }
        c.style.cursor = 'grabbing';
      } else if (drag.kind === 'rot') {
        // Winkel von der Mitte der Leiste zum Zeiger; Raster 15° (Alt = frei)
        const f = this.app.fixture(drag.id); if (!f) return;
        const [px, pz] = this.unpp(x, y);
        let a = Math.atan2(pz - f.z, px - f.x) * 180 / Math.PI;
        a = ev.altKey ? Math.round(a) : Math.round(a / 15) * 15;
        setRotation(f, a);
        this.app.onFixtureMoved(f);
        c.style.cursor = 'grabbing';
      } else if (drag.kind === 'target') {
        const f = this.app.fixture(drag.id);
        const [px, pz] = this.unpp(x, y);
        f.target = { x: px, y: f.target?.y ?? this.targetOf(f).y ?? 1, z: pz };
        this.app.onFixtureMoved(f);
      }
    });
    const end = (ev) => {
      if (ev?.pointerType === 'touch') {
        touches.delete(ev.pointerId);
        // nach dem Zoomen: erst wenn alle Finger weg sind, ist die Geste vorbei (kein Sprung beim Loslassen eines Fingers)
        if (drag?.kind === 'pinch') { if (touches.size === 0) { if (this.mode === '3d') this.app.save(); drag = null; } return; }
        if (touches.size > 0) return;
      }
      if (drag?.kind === 'room') this.app.roomEdit.pointerUp(this);
      else if (drag?.kind === 'obj3d') this.app.roomEdit.endMove(drag.m);
      else if (drag?.kind === 'band') {
        const b = this.lampBand; this.lampBand = null;
        if (b && (Math.abs(b.x1 - b.x0) > 4 || Math.abs(b.y1 - b.y0) > 4)) {
          const [ax, bx, ay, by] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1), Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
          const ids = this.hits.filter((h) => h.x >= ax && h.x <= bx && h.y >= ay && h.y <= by).map((h) => h.id);
          if (this.selectMode) this.selectMode.onSelect(ids, 'add'); else this.app.selectMany?.(ids, b.add);
        }
      } else if (drag?.kind === 'pick' && drag.place) {
        const p = this.mode === 'plan' ? this.unpp(drag.x0, drag.y0) : (() => { const g = this.groundAt(drag.x0, drag.y0, 0); return g ? [g[0], g[2]] : null; })();
        if (p && this.placeMode) this.placeMode.onTap(p[0], p[1]);
      } else if (drag?.kind === 'pick') this.pickAt(drag.x0, drag.y0, drag.touch);
      else if (drag?.moved && drag.kind !== 'planpan') this.app.save();
      drag = null;
    };
    // Möbel aus der Palette (Seitenleiste) in den Grundriss ziehen
    c.addEventListener('dragover', (ev) => { if (this.roomEdit() && [...ev.dataTransfer.types].includes(DRAG_TYPE)) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } });
    c.addEventListener('drop', (ev) => {
      const re = this.roomEdit(); const type = ev.dataTransfer.getData(DRAG_TYPE);
      if (!re || !type) return;
      ev.preventDefault();
      const { x, y } = this.local(ev);
      re.drop(this, x, y, type);
    });
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    // LightDeck Console: echte Handys/Tablets (v. a. iPhone/Safari) – auf der Bühne darf der Browser weder scrollen
    // noch die Seite zoomen oder zurückfedern, sonst bricht er das Drehen ab. Zeiger-Ereignisse kommen trotzdem an.
    const stop = (ev) => { if (ev.cancelable) ev.preventDefault(); };
    c.addEventListener('touchstart', stop, { passive: false });
    c.addEventListener('touchmove', stop, { passive: false });
    c.addEventListener('gesturestart', stop); c.addEventListener('gesturechange', stop);
    // Ältere Geräte ohne Zeiger-Ereignisse (z. B. iOS 12): drehen und zoomen direkt über Touch
    if (!window.PointerEvent) {
      let last = null;
      const info = (ev) => {
        const r = c.getBoundingClientRect(), t = [...ev.touches].map((p) => ({ x: p.clientX - r.left, y: p.clientY - r.top }));
        if (t.length >= 2) return { n: 2, d: Math.max(1, Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y)), x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 };
        return t.length ? { n: 1, x: t[0].x, y: t[0].y } : null;
      };
      c.addEventListener('touchstart', (ev) => { last = info(ev); });
      c.addEventListener('touchmove', (ev) => {
        const p = info(ev);
        if (this.mode !== '3d' || !p || !last || p.n !== last.n) { last = p; return; }
        const cam = this.venue.camera, dx = p.x - last.x, dy = p.y - last.y;
        if (p.n === 1) { cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.005, -0.25, 1.5); }
        else {
          cam.dist = clamp(cam.dist * (last.d / p.d), 2, 120);
          const k = cam.dist / this.f, r = this.right, fw = norm([this.fwd[0], 0, this.fwd[2]]);
          cam.tx -= (r[0] * dx - fw[0] * dy) * k; cam.tz -= (r[2] * dx - fw[2] * dy) * k;
        }
        last = p;
      });
      c.addEventListener('touchend', (ev) => { last = info(ev); if (!last) this.app.save(); });
    }
    c.addEventListener('wheel', (ev) => {
      if (this.mode === 'plan') { // Grundriss: an die Stelle unter der Maus heranzoomen
        ev.preventDefault();
        const { x, y } = this.local(ev);
        this.planZoom(Math.pow(1.0015, -ev.deltaY), x, y);
        return;
      }
      if (this.mode !== '3d') return;
      ev.preventDefault();
      const cam = this.venue.camera;
      cam.dist = clamp(cam.dist * Math.pow(1.0015, ev.deltaY), 2, 120);
      clearTimeout(this.wheelSave); this.wheelSave = setTimeout(() => this.app.save(), 400);
    }, { passive: false });
  }
  local(ev) { const r = this.canvas.getBoundingClientRect(), k = r.width ? this.W / r.width : 1; return { x: (ev.clientX - r.left) * k, y: (ev.clientY - r.top) * k }; }   // LightDeck: auch in verkleinerter Seite
}

/** Richtung des festen Lichts für die Schattierung der Modelle (schräg von oben, etwas von vorn links) */
const LIGHT = norm([-0.35, 0.85, 0.4]);
/** Strahl gegen die Dreiecke eines Modells (Möller–Trumbore); nächster Treffer {t, n} mit Normale zum Strahl hin, oder null */
function rayMesh(W, o, d, maxT) {
  const { wp, idx, nrm } = W;
  let best = null, bt = maxT;
  for (let i = 0; i < idx.length; i += 3) {
    const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3;
    const e1x = wp[B] - wp[A], e1y = wp[B + 1] - wp[A + 1], e1z = wp[B + 2] - wp[A + 2];
    const e2x = wp[C] - wp[A], e2y = wp[C + 1] - wp[A + 1], e2z = wp[C + 2] - wp[A + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, tx = o[0] - wp[A], ty = o[1] - wp[A + 1], tz = o[2] - wp[A + 2];
    const uu = (tx * px + ty * py + tz * pz) * inv; if (uu < 0 || uu > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const vv = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (vv < 0 || uu + vv > 1) continue;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (tt > 0.05 && tt < bt) { bt = tt; best = i; }
  }
  if (best === null) return null;
  const n = [nrm[best], nrm[best + 1], nrm[best + 2]];
  return { t: bt, n: dot(n, d) > 0 ? mul(n, -1) : n };
}
/** LightDeck Console: Abstand eines Bildpunkts zu einer Lampe – Leisten (seg) über ihre ganze Länge antippbar */
function hitDist(h, x, y) {
  if (!h.seg) return Math.hypot(h.x - x, h.y - y);
  const [ax, ay, bx, by] = h.seg, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
  return Math.hypot(ax + dx * k - x, ay + dy * k - y);
}
function rgba(c, a) { return `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`; }
function mixWhite(c, k) { return c.map((v) => Math.round(v + (255 - v) * k)); }
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
