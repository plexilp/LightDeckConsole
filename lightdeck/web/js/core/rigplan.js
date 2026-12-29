// LightDeck Console – gemeinsamer Kern für den Einrichtungs-Assistenten „In 5 Minuten zum Licht“ (js/rigwizard.js):
// Adressen fortlaufend ohne Überschneidung, Plätze im Raum je Bereich (vorne / hinten / Wände / Boden), Gruppen nach Typ und Platz.
// Neue Datei für LightDeck Console (Apache-2.0). Ohne DOM (Node-Test: lightdeck/tests/rigplan.test.mjs); Regeln wie colorcore.js
// (kein Objekt-Spread, kein async, kein flatMap …). Freigabe: Notion „Paket 2“, Ideen-Sammlung 3 Nr. 1.
//
// Lampen-Posten (aus dem Assistenten): { key, name, channels, count, zone: 'front'|'back'|'wall'|'floor', kind?: 'moving'|… }

/** Bereiche, in denen Lampen hängen können */
export const ZONES = ['front', 'back', 'wall', 'floor'];

/**
 * Adressen planen: Posten nacheinander, jede Lampe direkt hinter der vorigen. Passt eine Lampe nicht mehr ganz ins Universe
 * (Kanäle über 512), beginnt sie im nächsten Universe bei 1. Belegte Bereiche (used) werden übersprungen.
 * @param {{key: string, name: string, channels: number, count: number}[]} items
 * @param {{universe?: number, used?: {universe: number, address: number, channels: number}[], maxUniverses?: number}} [o]
 * @returns {{ok: boolean, lamps: {key: string, index: number, name: string, universe: number, address: number, channels: number}[], universes: number}}
 */
export function planAddresses(items, o) {
  o = o || {};
  const used = o.used || [];
  const maxU = o.maxUniverses || 16;
  let uni = o.universe || 1, addr = 1, ok = true, top = uni;
  const lamps = [];
  const busy = (u, a, n) => used.some((x) => x.universe === u && a < x.address + Math.max(1, x.channels) && x.address < a + n);
  for (const it of items) {
    const n = Math.max(1, Math.min(512, Math.round(it.channels) || 1));
    const count = Math.max(0, Math.round(it.count) || 0);
    for (let i = 0; i < count; i++) {
      let guard = 0;
      while (guard++ < 600000) {
        if (addr + n - 1 > 512) { uni++; addr = 1; continue; }
        if (busy(uni, addr, n)) { addr++; continue; }
        break;
      }
      if (uni > maxU) ok = false;
      lamps.push({ key: it.key, index: i, name: count > 1 ? it.name + ' ' + (i + 1) : it.name, universe: uni, address: addr, channels: n });
      if (uni > top) top = uni;
      addr += n;
    }
  }
  return { ok: ok, lamps: lamps, universes: top };
}

/** Überschneidungen in einer Liste geplanter (oder vorhandener) Lampen: [[a, b], …] (Indizes) */
export function overlaps(lamps) {
  const out = [];
  for (let i = 0; i < lamps.length; i++) for (let j = i + 1; j < lamps.length; j++) {
    const a = lamps[i], b = lamps[j];
    if (a.universe !== b.universe) continue;
    if (a.address < b.address + b.channels && b.address < a.address + a.channels) out.push([i, j]);
    if (a.address + a.channels - 1 > 512 || b.address + b.channels - 1 > 512) out.push([i, j]);
  }
  return out;
}

const r2 = (v) => Math.round(v * 100) / 100;
/** gleichmäßig verteilt von -span/2 bis +span/2 */
const spread = (n, span) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(n > 1 ? -span / 2 + (i * span) / (n - 1) : 0);
  return out;
};

/**
 * Maße des Raums für das Platzieren: Breite (x, Mitte 0), Tiefe (z: 0 = Bühnenrückwand/Altar, groß = Publikum/Eingang), Höhe,
 * Bühnentiefe (aus den Reglern der Umgebung, sonst ein Drittel der Tiefe) und Bühnenhöhe.
 */
export function roomDims(venue) {
  const v = venue || {};
  const p = (v.room && v.room.params) || {};
  const width = Number(v.width) > 1 ? Number(v.width) : 10;
  const depth = Number(v.depth) > 1 ? Number(v.depth) : 10;
  const height = Number(v.height) > 1 ? Number(v.height) : 5;
  const stageDepth = Number(p.stageDepth) > 0 ? Math.min(Number(p.stageDepth), depth * 0.8) : Math.max(1.5, depth / 3);
  const stageHeight = Number(p.stageHeight) >= 0 && p.stageHeight !== undefined ? Number(p.stageHeight) : 0;
  return { width: width, depth: depth, height: height, stageDepth: stageDepth, stageHeight: stageHeight };
}

/** Punkt, auf den Lampen vorne und hinten zielen: Mitte der Bühne in Kopfhöhe */
export function stageCenter(d) {
  return { x: 0, y: r2(d.stageHeight + 1.4), z: r2(d.stageDepth * 0.55) };
}

/**
 * Plätze im Raum: je Bereich eine Reihe. vorne = über dem Publikum vor der Bühne (zielt auf die Bühnenmitte), hinten = über der
 * Bühne nahe der Rückwand (Gegenlicht), Wände = abwechselnd linke/rechte Wand (Fluter), Boden = vor der Rückwand am Boden.
 * @param {{zone: string}[]} lamps  geplante Lampen (Reihenfolge bleibt)
 * @returns {{x, y, z, mount: 'truss'|'floor', target: {x, y, z}}[]}  je Lampe (gleiche Reihenfolge)
 */
export function placeLamps(lamps, venue) {
  const d = roomDims(venue);
  const center = stageCenter(d);
  const yTop = r2(Math.max(2.2, d.height - 0.5));
  const byZone = {};
  lamps.forEach((l, i) => { const z = ZONES.indexOf(l.zone) >= 0 ? l.zone : 'front'; (byZone[z] = byZone[z] || []).push(i); });
  const out = new Array(lamps.length);
  for (const zone of ZONES) {
    const idx = byZone[zone] || [];
    const n = idx.length;
    if (!n) continue;
    if (zone === 'front' || zone === 'back') {
      const span = Math.min(d.width - 1.5, Math.max(2, n * 1.2));
      const xs = spread(n, span);
      const z = zone === 'front' ? Math.min(d.depth - 0.5, d.stageDepth + 1.5) : Math.max(0.4, d.stageDepth * 0.25);
      idx.forEach((li, k) => {
        const tx = zone === 'front' ? xs[k] * 0.4 : xs[k];
        out[li] = { x: r2(xs[k]), y: yTop, z: r2(z), mount: 'truss', target: { x: r2(tx), y: zone === 'front' ? center.y : r2(d.stageHeight), z: zone === 'front' ? center.z : r2(z + 1.5) } };
      });
    } else if (zone === 'wall') {
      const perSide = Math.ceil(n / 2);
      const zs = spread(perSide, Math.max(1, d.depth - 2)).map((v) => v + d.depth / 2);
      idx.forEach((li, k) => {
        const side = k % 2 ? 1 : -1, row = Math.floor(k / 2);
        const x = side * (d.width / 2 - 0.3), z = zs[Math.min(row, zs.length - 1)];
        out[li] = { x: r2(x), y: 0.2, z: r2(z), mount: 'floor', target: { x: r2(x - side * 0.3), y: r2(d.height * 0.8), z: r2(z) } };
      });
    } else {
      const xs = spread(n, Math.min(d.width - 1, Math.max(2, n * 1)));
      idx.forEach((li, k) => {
        out[li] = { x: r2(xs[k]), y: r2(d.stageHeight + 0.1), z: 0.5, mount: 'floor', target: { x: r2(xs[k]), y: r2(d.height * 0.8), z: 0.1 } };
      });
    }
  }
  return out;
}

const sameSet = (a, b) => a.length === b.length && a.slice().sort((x, y) => x - y).every((v, i) => v === b.slice().sort((x, y) => x - y)[i]);

/**
 * Gruppen vorschlagen: je Lampentyp eine (ab 2 Lampen), je Bereich eine (Frontlicht, Gegenlicht, Wände, Boden), bei 2+ Lampen eines
 * Bereichs (ab 4 Lampen) links/rechts. Gleiche Lampen-Mengen nur einmal; „Alle Lampen“, wenn es mehrere Typen gibt.
 * @param {{name: string, typeKey: string, typeName: string, zone: string, x?: number, id: *}[]} lamps  id = Lampen-ID (QLC+ oder Platzhalter)
 * @param {Function} [t]  Übersetzung (Text, Werte) – ohne: deutsch
 * @returns {{key: string, name: string, fixtures: *[]}[]}
 */
export function groupPlan(lamps, t) {
  t = t || fill;
  const out = [];
  const add = (key, name, list) => {
    if (!list.length) return;
    const ids = list.map((l) => l.id);
    for (const g of out) if (sameSet(g.fixtures, ids)) return;
    out.push({ key: key, name: name, fixtures: ids });
  };
  const types = [];
  for (const l of lamps) if (types.indexOf(l.typeKey) < 0) types.push(l.typeKey);
  if (types.length > 1) add('all', t('Alle Lampen'), lamps);
  for (const k of types) {
    const list = lamps.filter((l) => l.typeKey === k);
    if (list.length >= 2) add('type:' + k, list[0].typeName, list);
  }
  const ZN = { front: t('Frontlicht'), back: t('Gegenlicht'), wall: t('Wände'), floor: t('Boden') };
  for (const z of ZONES) {
    const list = lamps.filter((l) => l.zone === z);
    add('zone:' + z, ZN[z], list);
    if (list.length >= 4 && z !== 'wall') {
      const left = list.filter((l) => (l.x || 0) < -0.01), right = list.filter((l) => (l.x || 0) > 0.01);
      if (left.length && right.length) {
        add('zone:' + z + ':l', t('{zone} links', { zone: ZN[z] }), left);
        add('zone:' + z + ':r', t('{zone} rechts', { zone: ZN[z] }), right);
      }
    }
    if (z === 'wall' && list.length >= 2) {
      add('zone:wall:l', t('Wand links'), list.filter((l) => (l.x || 0) < 0));
      add('zone:wall:r', t('Wand rechts'), list.filter((l) => (l.x || 0) > 0));
    }
  }
  return out;
}

function fill(s, v) { return v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s; }
