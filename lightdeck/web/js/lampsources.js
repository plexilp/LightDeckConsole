// LightDeck Console – was wirkt gerade auf welche Lampe? (Bereich Live und Szenen-Editor)
// Neue Datei für LightDeck Console (Apache-2.0).
import { resolveFixtures } from '../sim/groups.js';

/** Helligkeits-Fader im Layout, die gerade etwas regeln (Schlüssel = Element-ID) */
export function activeFaders(st) {
  const out = [];
  for (const l of st.layouts || []) for (const p of l.pages || []) for (const it of p.items || []) {
    if (it.type !== 'fader' || it.kind !== 'level' || !(st.levels?.[it.id] > 0) || out.some((x) => x.it.id === it.id)) continue;
    const names = (st.show.groups || []).filter((g) => (it.groups || []).includes(g.id)).map((g) => g.name).join(', ');
    out.push({ it, name: it.label || names || 'Lampen', pct: Math.round(st.levels[it.id] / 2.55), fixtures: resolveFixtures(st.show.groups, it.groups || [], it.fixtures) });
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
      for (const f of st.show.fixtures) if (gid === 'all' || g?.fixtures.includes(f.id)) add(f.id, { kind: 'override', text: '◐ ' + (g ? g.name : 'alle') + ' (Farbe)' });
    } else if (k.startsWith('identify-')) { const f = st.show.fixtures.find((x) => String(x.qlcId) === k.slice(9)); if (f) add(f.id, { kind: 'override', text: '💡 blinkt' }); }
  }
  for (const fa of faders) for (const id of fa.fixtures) add(id, { kind: 'fader', text: `🎚 ${fa.name} ${fa.pct} %` });
  return by;
}
