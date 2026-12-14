// LightDeck Console – was wirkt gerade auf welche Lampe? (Bereich Live und Szenen-Editor)
// Neue Datei für LightDeck Console (Apache-2.0).
import { resolveFixtures } from '../sim/groups.js';
import { t } from './i18n.js';

/**
 * Schlüssel eines Helligkeits-Faders (engine.level.set): ergibt sich aus dem Ziel (Gruppen und Lampen), nicht aus dem Element –
 * so laufen alle Fader mit demselben Ziel gemeinsam, auf allen Layouts, Seiten und Geräten.
 */
export function levelKey(it) {
  const clean = (x) => String(x).replace(/[^A-Za-z0-9_-]/g, '');
  const g = [...(it.groups || [])].map(clean).sort(), f = [...(it.fixtures || [])].map(clean).sort();
  let key = 'lv:' + (g.length ? 'g.' + g.join('.') : '') + (f.length ? (g.length ? ':' : '') + 'f.' + f.join('.') : '');
  if (key.length > 64) {   // sehr viele Ziele: kurzer, stabiler Hash (FNV-1a)
    let h = 0x811c9dc5; for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    key = 'lv:h' + h.toString(16);
  }
  return key;
}
/** Helligkeits-Fader im Layout, die gerade etwas regeln (je Ziel einmal) */
export function activeFaders(st) {
  const out = [];
  for (const l of st.layouts || []) for (const p of l.pages || []) for (const it of p.items || []) {
    if (it.type !== 'fader' || it.kind !== 'level') continue;
    const key = levelKey(it);
    if (!(st.levels?.[key] > 0) || out.some((x) => x.key === key)) continue;
    const names = (st.show.groups || []).filter((g) => (it.groups || []).includes(g.id)).map((g) => g.name).join(', ');
    out.push({ it, key, name: it.label || names || t('Lampen'), pct: Math.round(st.levels[key] / 2.55), fixtures: resolveFixtures(st.show.groups, it.groups || [], it.fixtures) });
  }
  return out;
}

/**
 * je Lampe (ID im Show-Modell, „fx<QLC+-ID>“): Liste von { kind: 'run'|'override'|'fader', text, fn? }
 * – laufende Szenen/Abläufe/Bewegungen, Gruppen-Farben (Schnellzugriff, Vorrang), Blinken, Helligkeits-Fader
 */
export function lampSources(st, faders = activeFaders(st)) {
  const by = new Map(st.show.fixtures.map((f) => [f.id, []]));
  const add = (id, e) => { const l = by.get(id); if (l && !l.some((x) => x.text === e.text)) l.push(e); };
  const byQlc = new Map(st.show.functions.map((f) => [f.qlcFid, f])), byId = new Map(st.show.functions.map((f) => [f.id, f]));
  const sceneFx = (sc, set) => Object.keys(sc?.values || {}).forEach((k) => set.add(k));
  for (const lf of st.fnList || []) {
    if (!st.running?.[lf.id]) continue;
    const f = byQlc.get(lf.id); if (!f) continue;
    const fx = new Set();
    if (f.type === 'scene') sceneFx(f, fx);
    else if (f.type === 'chaser') (f.steps || []).forEach((x) => sceneFx(byId.get(x.scene), fx));
    else if (f.type === 'efx') (f.fixtures || []).forEach((x) => fx.add(x.id));
    for (const id of fx) add(id, { kind: 'run', text: '▶ ' + f.name, fn: lf.id });
  }
  for (const k of st.overrides || []) {
    if (k.startsWith('quick-')) {
      const gid = k.slice(6), g = (st.show.groups || []).find((x) => x.id === gid);
      for (const f of st.show.fixtures) if (gid === 'all' || g?.fixtures.includes(f.id)) add(f.id, { kind: 'override', text: t('◐ {name} (Farbe)', { name: g ? g.name : t('alle') }) });
    } else if (k.startsWith('identify-')) { const f = st.show.fixtures.find((x) => String(x.qlcId) === k.slice(9)); if (f) add(f.id, { kind: 'override', text: t('💡 blinkt') }); }
  }
  for (const fa of faders) for (const id of fa.fixtures) add(id, { kind: 'fader', text: `🎚 ${fa.name} ${fa.pct} %` });
  return by;
}
