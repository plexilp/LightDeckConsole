// LightDeck Console – Probe-Modus im Ablauf (Paket 3): was ein Ablauf-Schritt zeigt, ohne das Licht zu ändern.
// Neue Datei für LightDeck Console (Apache-2.0). Ohne DOM (Node-Tests).
//
// stepLook: Werte eines Schritts im Show-Modell der Oberfläche (Show-Lampen-ID → Kanalwerte, wie scene.values) –
//   Szene direkt, Ablauf/Lied mit seinem ersten Schritt, Sequenz-Schritt mit seinen eigenen Werten; sonst null (Effekt, Show …).
// lookStore: daraus ein Speicher wie DmxStore (get(universe) → 512 Werte) für das Raumbild (st.preview, wie im Szenen-Editor).

/**
 * @param {{fixtures: object[], functions: object[]}} show  Show-Modell (st.show)
 * @param {{function: number, values?: number[][]}} step    Schritt aus cue.get
 * @param {{sequence?: boolean}} cue                       Ablauf aus cue.get
 * @returns {Record<string, number[]>|null}
 */
export function stepLook(show, step, cue) {
  if (!show || !step) return null;
  if (cue?.sequence && Array.isArray(step.values)) {
    const byQlc = new Map((show.fixtures || []).map((f) => [f.qlcId, f]));
    const out = {};
    for (const v of step.values) {
      const [fx, ch, val] = v;
      const f = byQlc.get(fx); if (!f || ch < 0 || ch >= f.channels.length) continue;
      (out[f.id] ||= new Array(f.channels.length).fill(0))[ch] = val;
    }
    return Object.keys(out).length ? out : null;
  }
  const fns = show.functions || [];
  const f = fns.find((x) => x.qlcFid === step.function);
  if (!f) return null;
  if (f.type === 'scene') return f.values || null;
  if (f.type === 'chaser') {
    const first = fns.find((x) => x.id === f.steps?.[0]?.scene);
    return first?.type === 'scene' ? first.values || null : null;
  }
  return null;
}

/**
 * Speicher fürs Raumbild: nur der Schritt (alles andere dunkel), damit man sieht, was dieser Schritt zeigt.
 * @param {object} show  Show-Modell
 * @param {Record<string, number[]>|null} look
 * @param {{frames?: number}} base  echter Speicher (für die Bildzählung)
 */
export function lookStore(show, look, base) {
  if (!look) return null;
  const bufs = new Map();
  for (const f of show.fixtures || []) {
    const vals = look[f.id]; if (!vals) continue;
    let b = bufs.get(f.universe);
    if (!b) { b = new Uint8Array(512); bufs.set(f.universe, b); }
    f.channels.forEach((c, i) => { const a = f.address - 1 + i; if (a >= 0 && a < 512) b[a] = vals[i] ?? (c.role === 'dimmer' ? 255 : 0); });
  }
  const empty = new Uint8Array(512);
  return {
    probe: true,
    lastUpdate: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    get frames() { return base?.frames ?? 0; },
    get(u) { return bufs.get(u) || empty; },
  };
}
