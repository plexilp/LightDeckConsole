// LightDeck Console – weitere Funktionsarten beim Import einer Simulator-Show (Beispielprojekte, sim/exeffects.js):
// RGB-Muster (RGBMatrix), Sequenzen, Kollektionen und Shows sowie „Licht nach Musik“ und Show-Marker.
// Neue Datei für LightDeck Console (Apache-2.0). Der DMX Simulator kennt nur Szenen, Chaser und EFX (sim/functions.js) – die
// übrigen Arten werden hier geprüft, bekommen QLC+-IDs hinter den Szenen/Chasern und gehen als fertiges QLC+-XML über den
// vorhandenen Weg für „aus QLC+ übernommene“ Funktionen (show.qlcExtra.functions) ins Projekt. Format wie QLC+ 5 es speichert
// (rgbmatrix.cpp, sequence.cpp + chaserstep.cpp, collection.cpp, show.cpp/track.cpp/showfunction.cpp) bzw. wie es die API v2
// anlegt (matrix.create, sequence.create, collection.create, show.create/show.set).
//
// Modell (Zeiten in ms, IDs = Funktions-/Gruppen-/Lampen-IDs des Simulators):
//   RGB-Muster: { id, type: 'matrix', name, group, algorithm, colors: ['#rrggbb', …], properties: { name: wert }, duration, fadeIn, fadeOut,
//                 direction, runOrder }
//   Sequenz:    { id, type: 'sequence', name, fixtures: [Lampen-IDs], direction, runOrder,
//                 steps: [{ fadeIn, hold, fadeOut, note, values: { <Lampen-ID>: [Wert je Kanal] } }] }  (gebundene Szene entsteht hier)
//   Kollektion: { id, type: 'collection', name, functions: [Funktions-IDs] }
//   Show:       { id, type: 'show', name, tracks: [{ name, items: [{ fn, start, duration, fadeIn?, fadeOut?, color? }] }],
//                 markers: [{ name, t, color? }] }
//   show.audioTriggers: { enabled, bands, bars: [{ bar, fn, action: 'trigger'|'fader', min, max }] }  (wie js/audiotrigger.js, fn = Funktions-ID)

export const EXT_TYPES = ['matrix', 'sequence', 'collection', 'show'];

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const ms = (v, d = 0) => Math.max(0, Math.min(86_400_000, Math.round(Number.isFinite(+v) ? +v : d)));
const byte = (v) => Math.max(0, Math.min(255, Math.round(+v || 0)));
const HEX = /^#[0-9a-f]{6}$/i;
const DIR = ['Forward', 'Backward'], ORDER = ['Loop', 'SingleShot', 'PingPong', 'Random'];
const name = (f, def) => String(f.name || def).slice(0, 80);

/** die weiteren Arten aus der Funktionsliste herausholen und prüfen (Verweise auf Unbekanntes fallen weg) */
export function normalizeExtFunctions(list, { fixtures = [], groups = [], functions = [] } = {}) {
  const src = (Array.isArray(list) ? list : []).filter((f) => f && EXT_TYPES.includes(f.type) && f.id);
  const fx = new Map(fixtures.map((f) => [f.id, f])), gr = new Set(groups.map((g) => g.id));
  const known = new Set([...functions.map((f) => f.id), ...src.map((f) => f.id)]);
  const out = [];
  for (const f of src) {
    const base = { id: String(f.id), type: f.type, name: name(f, f.type) };
    if (f.type === 'matrix') {
      if (!gr.has(f.group) || !f.algorithm) continue;
      const props = {};
      for (const [k, v] of Object.entries(f.properties || {})) if (/^\w{1,40}$/.test(k)) props[k] = String(v).slice(0, 80);
      out.push({ ...base, group: f.group, algorithm: String(f.algorithm).slice(0, 60), colors: (f.colors || []).filter((c) => HEX.test(c)).slice(0, 5),
        properties: props, duration: ms(f.duration, 500) || 500, fadeIn: ms(f.fadeIn), fadeOut: ms(f.fadeOut),
        direction: DIR.includes(f.direction) ? f.direction : 'Forward', runOrder: ORDER.includes(f.runOrder) ? f.runOrder : 'Loop' });
    } else if (f.type === 'sequence') {
      const lamps = (f.fixtures || []).filter((id) => fx.has(id));
      const steps = (f.steps || []).filter(Boolean).slice(0, 500).map((s) => {
        const values = {};
        for (const id of lamps) { const v = s.values?.[id]; if (Array.isArray(v)) values[id] = fx.get(id).channels.map((_, i) => byte(v[i])); }
        return { fadeIn: ms(s.fadeIn), hold: ms(s.hold, 1000), fadeOut: ms(s.fadeOut), note: String(s.note || '').slice(0, 80), values };
      });
      if (!lamps.length || !steps.length) continue;
      out.push({ ...base, fixtures: lamps, steps, direction: DIR.includes(f.direction) ? f.direction : 'Forward', runOrder: ORDER.includes(f.runOrder) ? f.runOrder : 'Loop' });
    } else if (f.type === 'collection') {
      const fns = (f.functions || []).filter((id) => known.has(id) && id !== f.id);
      if (fns.length) out.push({ ...base, functions: fns });
    } else {
      const tracks = (f.tracks || []).slice(0, 32).map((tr, i) => ({ name: String(tr?.name || `Spur ${i + 1}`).slice(0, 60),
        items: (tr?.items || []).filter((it) => it && known.has(it.fn) && it.fn !== f.id).slice(0, 500).map((it) => ({
          fn: it.fn, start: ms(it.start), duration: Math.max(1, ms(it.duration, 5000)),
          ...(it.fadeIn != null ? { fadeIn: Math.min(600000, ms(it.fadeIn)) } : {}), ...(it.fadeOut != null ? { fadeOut: Math.min(600000, ms(it.fadeOut)) } : {}),
          ...(HEX.test(it.color || '') ? { color: it.color } : {}) })) })).filter((tr) => tr.items.length);
      if (!tracks.length) continue;
      const markers = (f.markers || []).filter((m) => m && Number.isFinite(+m.t)).slice(0, 100)
        .map((m, i) => ({ id: 'mk' + i, name: String(m.name || '').slice(0, 60), t: ms(m.t), color: HEX.test(m.color || '') ? m.color : '' }));
      out.push({ ...base, tracks, markers });
    }
  }
  // Kollektionen/Shows dürfen nur auf Funktionen zeigen, die es nach der Prüfung noch gibt
  const ok = new Set([...functions.map((f) => f.id), ...out.map((f) => f.id)]);
  return out.map((f) => (f.type === 'collection' ? { ...f, functions: f.functions.filter((id) => ok.has(id)) }
    : f.type === 'show' ? { ...f, tracks: f.tracks.map((tr) => ({ ...tr, items: tr.items.filter((it) => ok.has(it.fn)) })).filter((tr) => tr.items.length) } : f))
    .filter((f) => (f.type !== 'collection' || f.functions.length) && (f.type !== 'show' || f.tracks.length));
}

/** QLC+-IDs hinter allen belegten vergeben; eine Sequenz braucht zusätzlich eine (versteckte) gebundene Szene */
export function ensureExtIds(ext, taken) {
  let next = Math.max(-1, ...taken) + 1;
  for (const f of ext) {
    if (f.type === 'sequence') f.sceneQlcFid = next++;
    f.qlcFid = next++;
  }
}

/** „Licht nach Musik“ prüfen (wie js/audiotrigger.js es speichert, aber mit Funktions-IDs des Simulators) */
export function normalizeAudioTriggers(cfg, fnIds) {
  if (!cfg || typeof cfg !== 'object') return null;
  const bands = [1, 2, 3, 4, 6, 8, 16].includes(+cfg.bands) ? +cfg.bands : 4;
  const bars = (cfg.bars || []).filter((b) => b && fnIds.has(b.fn)).slice(0, 32).map((b) => ({
    bar: Math.max(0, Math.min(bands, Math.round(+b.bar || 0))), fn: b.fn, action: b.action === 'fader' ? 'fader' : 'trigger',
    min: byte(b.min ?? 120), max: Math.max(1, byte(b.max ?? 180)) }));
  return bars.length ? { enabled: !!cfg.enabled, bands, bars } : null;
}

const argb = (hex) => String(0xff000000 + parseInt(hex.slice(1), 16));

/**
 * QLC+-XML der weiteren Arten (Einträge für show.qlcExtra.functions).
 * @param {object[]} ext   geprüft, mit qlcFid
 * @param {object} show    mit fixtures (qlcId), groups (qlcGid), functions (qlcFid)
 */
export function extFunctionsXml(ext, show) {
  const fx = new Map(show.fixtures.map((f) => [f.id, f])), gr = new Map((show.groups || []).map((g) => [g.id, g]));
  const fid = new Map([...(show.functions || []), ...ext].map((f) => [f.id, f.qlcFid]));
  const out = [];
  for (const f of ext) {
    const head = `<Function ID="${f.qlcFid}" Type="${{ matrix: 'RGBMatrix', sequence: 'Sequence', collection: 'Collection', show: 'Show' }[f.type]}" Name="${xmlEsc(f.name)}"`;
    if (f.type === 'matrix') {
      out.push({ fid: f.qlcFid, xml: [head + '>', `<Speed FadeIn="${f.fadeIn}" FadeOut="${f.fadeOut}" Duration="${f.duration}"/>`,
        `<Direction>${f.direction}</Direction>`, `<RunOrder>${f.runOrder}</RunOrder>`, `<Algorithm Type="Script">${xmlEsc(f.algorithm)}</Algorithm>`,
        '<DimmerControl>1</DimmerControl>', ...f.colors.map((c, i) => `<Color Index="${i}">${argb(c)}</Color>`), '<ControlMode>RGB</ControlMode>',
        `<FixtureGroup>${gr.get(f.group).qlcGid}</FixtureGroup>`,
        ...Object.entries(f.properties).map(([k, v]) => `<Property Name="${xmlEsc(k)}" Value="${xmlEsc(v)}"/>`), '</Function>'].join('\n  ') });
    } else if (f.type === 'sequence') {
      // gebundene Szene: alle Kanäle der Lampen mit 0 (wie sequence.create), nach Lampe und Kanal sortiert – so liest QLC+ die Schritte
      const lamps = f.fixtures.map((id) => fx.get(id)).sort((a, b) => a.qlcId - b.qlcId);
      out.push({ fid: f.sceneQlcFid, xml: [`<Function ID="${f.sceneQlcFid}" Type="Scene" Name="${xmlEsc(f.name + ' (Werte)')}" Hidden="True">`,
        '<Speed FadeIn="0" FadeOut="0" Duration="0"/>', ...lamps.map((l) => `<FixtureVal ID="${l.qlcId}">${l.channels.map((_, i) => `${i},0`).join(',')}</FixtureVal>`),
        '</Function>'].join('\n  ') });
      const total = lamps.reduce((n, l) => n + l.channels.length, 0);
      const steps = f.steps.map((s, k) => {
        const parts = [];
        for (const l of lamps) {
          const v = s.values[l.id] || [];
          const pairs = v.map((x, i) => (x ? `${i},${x}` : '')).filter(Boolean);
          if (pairs.length) parts.push(`${l.qlcId}:${pairs.join(',')}`);
        }
        return `<Step Number="${k}" FadeIn="${s.fadeIn}" Hold="${s.hold}" FadeOut="${s.fadeOut}"${s.note ? ` Note="${xmlEsc(s.note)}"` : ''} Values="${total}">${parts.join(':')}</Step>`;
      });
      out.push({ fid: f.qlcFid, xml: [`${head} BoundScene="${f.sceneQlcFid}">`, '<Speed FadeIn="0" FadeOut="0" Duration="0"/>',
        `<Direction>${f.direction}</Direction>`, `<RunOrder>${f.runOrder}</RunOrder>`, '<SpeedModes FadeIn="PerStep" FadeOut="PerStep" Duration="PerStep"/>',
        ...steps, '</Function>'].join('\n  ') });
    } else if (f.type === 'collection') {
      out.push({ fid: f.qlcFid, xml: [head + '>', ...f.functions.map((id, i) => `<Step Number="${i}">${fid.get(id)}</Step>`), '</Function>'].join('\n  ') });
    } else {
      const items = (tr) => tr.items.map((it) => `<ShowFunction ID="${fid.get(it.fn)}" StartTime="${it.start}" Duration="${it.duration}"`
        + `${it.color ? ` Color="${it.color}"` : ''}${it.fadeIn != null ? ` FadeIn="${it.fadeIn}"` : ''}${it.fadeOut != null ? ` FadeOut="${it.fadeOut}"` : ''}/>`);
      out.push({ fid: f.qlcFid, xml: [head + '>', '<TimeDivision Type="Time" BPM="120"/>',
        ...f.tracks.flatMap((tr, i) => [`<Track ID="${i}" Name="${xmlEsc(tr.name)}" isMute="0">`, ...items(tr), '</Track>']), '</Function>'].join('\n  ') });
    }
  }
  return out;
}

/** Projekt-Zusätze (<LightDeck>): „Licht nach Musik“ und Show-Marker mit QLC+-IDs */
export function extProjectExtra(show, ext, audio) {
  const fid = new Map([...(show.functions || []), ...ext].map((f) => [f.id, f.qlcFid]));
  const out = {};
  if (audio) out.audioTriggers = { enabled: audio.enabled, bands: audio.bands,
    bars: audio.bars.map((b) => ({ bar: b.bar, function: fid.get(b.fn), action: b.action, min: b.min, max: b.max })) };
  const markers = {};
  for (const f of ext) if (f.type === 'show' && f.markers.length) markers[String(f.qlcFid)] = f.markers.map((m) => ({ id: m.id, name: m.name, t: m.t, color: m.color }));
  if (Object.keys(markers).length) out.showMarkers = markers;
  return out;
}

/** Layout-Elemente, die sim/layouts.js nicht kennt (RGB-Muster, Licht nach Musik, Show): beim Aufräumen behalten (wie widgets.js normLayouts) */
const KEEP = ['matrix', 'audio', 'show'];
export function keepWidgets(list, simNormalize) {
  const kept = new Map();
  const copy = (Array.isArray(list) ? list : []).map((l) => ({ ...l, pages: (Array.isArray(l?.pages) ? l.pages : []).map((p) => ({ ...p,
    items: (Array.isArray(p?.items) ? p.items : []).map((it) => {
      if (!it || !KEEP.includes(it.type)) return it;
      const ph = 'wdph' + kept.size;
      kept.set(ph, { id: String(it.id || ph), type: it.type, label: String(it.label || '').slice(0, 40), size: ['s', 'w', 't', 'b'].includes(it.size) ? it.size : (it.type === 'audio' ? 'w' : 'b'),
        ...(it.type !== 'audio' ? { fn: String(it.fn || '') } : {}) });
      return { id: ph, type: 'label', text: ph };
    }) })) }));
  const out = simNormalize(copy);
  for (const l of out) for (const p of l.pages) p.items = p.items.map((it) => (it.type === 'label' && kept.has(it.text) ? kept.get(it.text) : it));
  return out;
}
