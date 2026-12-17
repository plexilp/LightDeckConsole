// LightDeck Console – Projekt-Option „Weiß und Amber automatisch mitmischen“ (project.extra „colorMix“ = { auto: true|false }).
// Neue Datei für LightDeck Console (Apache-2.0). Hält die Einstellung des geladenen Projekts für die Oberfläche; die Rechnung
// selbst steht im gemeinsamen Kern (js/core/colorcore.js: colorValues(…, mix), splitColor). Ohne Eintrag: an.
let mix = { auto: true };
const subs = new Set();

/** aktuelle Einstellung ({ auto }) – als letzter Parameter an colorValues */
export const colorMix = () => mix;
/** Einstellung übernehmen (z. B. direkt nach dem Speichern) */
export function setColorMix(v) {
  mix = { auto: !(v && v.auto === false) };
  for (const fn of subs) fn(mix);
}
export function onColorMix(fn) { subs.add(fn); return () => subs.delete(fn); }

export function mountColorMix(api) {
  let seq = 0;
  const load = async () => {
    const my = ++seq;
    const r = await api.call('project.extra.get', { key: 'colorMix' }).catch(() => null);
    if (my === seq && r) setColorMix(r.value);
  };
  api.on('hello', load);
  api.on('project.extra', (d) => { if (!d?.key || d.key === 'colorMix') load(); });
  return { load };
}

/**
 * von Hand gesetzte Weiß/Amber/UV-Werte eines Farbfelds (Farbauswahl › Regler): data-extra="w:0,a:0,uv:0" mit
 * data-extra-man = "1" (alle) oder Liste der Kürzel („w,uv“) – nur diese gelten statt der Automatik.
 * @returns {{w?, a?, uv?}|null}
 */
export function manualExtra(input) {
  const m = input?.dataset?.extraMan; if (!m) return null;
  const ex = Object.fromEntries((input.dataset.extra || '').split(',').filter(Boolean).map((x) => x.split(':')));
  if (m === '1') return ex;
  const keys = m.split(','), out = {};
  for (const k of keys) if (ex[k] !== undefined) out[k] = ex[k];
  return Object.keys(out).length ? out : null;
}
/** Weiß/Amber/UV (Werte und Hand-Markierung) von einem Farbfeld auf ein anderes übertragen */
export function copyExtra(from, to) {
  if (!from?.dataset.extraMan || !to) return;
  to.dataset.extra = from.dataset.extra || ''; to.dataset.extraMan = from.dataset.extraMan;
}
