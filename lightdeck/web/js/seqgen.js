// LightDeck Console – Schritte für eine Sequenz erzeugen (Lauflicht, Aufbauen, Farbwechsel, Regenbogen-Lauf, Wechselblinken).
// Neue Datei für LightDeck Console (Apache-2.0). Erzeugt nur Schritt-Werte im Entwurf des Schritt-Editors (keine Szenen);
// Kanalwerte aus der Farbe mit colorValues (DMX Simulator). Reihenfolge: Anordnung der Gruppe, Position im Raum oder umgekehrt.
import { colorValues } from '../sim/functions.js';
import { recentColors } from './colorpop.js';
import { t } from './i18n.js';

// Text vor „ – “ wird auch als Notiz der erzeugten Schritte benutzt (Übersetzungen behalten den Trenner „ – “)
export const KINDS = [
  ['chase', t('Lauflicht – eine Lampe nach der anderen')],
  ['build', t('Aufbauen – eine nach der anderen dazu, bis alle an sind')],
  ['unbuild', t('Abbauen – alle an, dann eine nach der anderen aus')],
  ['colors', t('Farbwechsel – alle gemeinsam, je Farbe ein Schritt')],
  ['rainbow', t('Regenbogen-Lauf – Farben wandern über die Lampen')],
  ['alternate', t('Wechselblinken – gerade/ungerade im Wechsel')],
];

function hsvHex(h) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i, q = 1 - f, t = f;
  const [r, g, b] = [[1, t, 0], [q, 1, 0], [0, 1, t], [0, q, 1], [t, 0, 1], [1, 0, q]][i % 6];
  return '#' + [r, g, b].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

/**
 * Schritte berechnen.
 * @param {{ kind: string, fixtures: object[], colors: string[], count?: number, fadeIn: number, hold: number|null, base: number[][], othersOff: boolean, level?: number }} o
 *   fixtures: Lampen in der gewünschten Reihenfolge (aus st.show.fixtures, mit qlcId); base: Werte-Vorlage aller Kanäle der Sequenz
 * @returns {{ note: string, fadeIn: number, hold: number|null, values: number[][] }[]}
 */
export function makeSteps(o) {
  const n = o.fixtures.length;
  const colors = o.colors.length ? o.colors : ['#ffffff'];
  const level = o.level ?? 255;
  const frames = [];   // je Schritt: Lampe → Farbe (oder null = aus)
  if (o.kind === 'chase') for (let k = 0; k < n; k++) frames.push(o.fixtures.map((_, i) => (i === k ? colors[k % colors.length] : null)));
  else if (o.kind === 'build') for (let k = 0; k < n; k++) frames.push(o.fixtures.map((_, i) => (i <= k ? colors[i % colors.length] : null)));
  else if (o.kind === 'unbuild') for (let k = 0; k < n; k++) frames.push(o.fixtures.map((_, i) => (i >= k ? colors[i % colors.length] : null)));
  else if (o.kind === 'colors') for (const c of colors) frames.push(o.fixtures.map(() => c));
  else if (o.kind === 'alternate') for (const p of [0, 1]) frames.push(o.fixtures.map((_, i) => (i % 2 === p ? colors[p % colors.length] : null)));
  else {   // Regenbogen-Lauf: count Schritte, ein ganzer Regenbogen über alle Lampen
    const steps = Math.max(2, o.count || n || 6);
    for (let k = 0; k < steps; k++) frames.push(o.fixtures.map((_, i) => hsvHex(i / Math.max(1, n) - k / steps)));
  }
  const kindName = (KINDS.find(([k]) => k === o.kind)?.[1] || '').split(' – ')[0];
  return frames.map((fr, k) => {
    const values = o.base.map((v) => [v[0], v[1], o.othersOff ? 0 : v[2]]);
    const LIGHT = ['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow'];
    fr.forEach((c, i) => {
      const f = o.fixtures[i];
      if (!c) {   // aus: Helligkeits- und Farbkanäle 0, alles andere (Pan/Tilt, Farbtemperatur …) bleibt
        for (const v of values) if (v[0] === f.qlcId && LIGHT.includes(f.channels[v[1]]?.role)) v[2] = 0;
        return;
      }
      const per = colorValues(f, c, level);
      for (const v of values) if (v[0] === f.qlcId && per[v[1]] !== null && per[v[1]] !== undefined && f.channels[v[1]]?.role !== 'strobe') v[2] = per[v[1]];
    });
    return { note: `${kindName} ${k + 1}`, fadeIn: o.fadeIn, hold: o.hold, values };
  });
}

/** Reihenfolge der Lampen: Anordnung der Gruppe (Raster zeilenweise), Position im Raum (links → rechts, vorne → hinten) */
export function orderFixtures(fixtures, how, groupGrid) {
  let out = [...fixtures];
  if (how === 'room' || how === 'roomrev') out.sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.z ?? 0) - (b.z ?? 0));
  else if (groupGrid?.length) {
    const pos = new Map();
    [...groupGrid].sort((p, q) => p[1] - q[1] || p[0] - q[0]).forEach(([, , fid], i) => { if (!pos.has(fid)) pos.set(fid, i); });
    out.sort((a, b) => (pos.get(a.qlcId) ?? 1e9) - (pos.get(b.qlcId) ?? 1e9));
  }
  if (how === 'rev' || how === 'roomrev') out.reverse();
  return out;
}

/**
 * Dialog „Schritte erzeugen“.
 * @param {{api, st, esc, banner}} ctx
 * @returns {{ open: (o: { fixtureIds: number[], base: number[][] }) => Promise<null | { steps: object[], replace: boolean }> }}
 */
export function mountSeqGen(ctx) {
  const { api, st, esc } = ctx;
  let dlg = null;
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'seqgen';
    dlg.innerHTML = `<form method="dialog"><h3>🪄 ${t('Schritte erzeugen')}</h3>
      <label>${t('Art')} <select data-gkind>${KINDS.map(([k, label]) => `<option value="${k}">${esc(label)}</option>`).join('')}</select></label>
      <label>${t('Lampen')} <select data-ggroup></select></label>
      <label>${t('Reihenfolge')} <select data-gorder>
        <option value="group">${t('wie in der Anordnung der Gruppe')}</option><option value="rev">${t('Anordnung umgekehrt')}</option>
        <option value="room">${t('nach Position im Raum (links → rechts)')}</option><option value="roomrev">${t('im Raum rechts → links')}</option></select></label>
      <div data-gcolwrap><span class="small">${t('Farben')}</span><div class="row wrap" data-gcolors></div>
        <button type="button" data-gaddc>＋ ${t('Farbe')}</button></div>
      <label data-gcountwrap hidden>${t('Schritte')} <input type="number" data-gcount min="2" max="120" value="12" class="num"></label>
      <div class="row wrap"><label>${t('Einblenden (s)')} <input type="number" data-gfade min="0" step="0.5" value="0.5" class="num"></label>
        <label>${t('Halten (s)')} <input type="number" data-ghold min="0" step="0.5" value="1" placeholder="${t('bis Weiter')}" class="num"></label></div>
      <label class="chk"><input type="checkbox" data-goff checked> ${t('übrige Lampen der Sequenz aus')}</label>
      <label class="chk"><input type="checkbox" data-greplace> ${t('bisherige Schritte ersetzen (sonst hinten anhängen)')}</label>
      <p class="small muted" data-ginfo></p>
      <div class="row end"><button value="cancel">${t('Abbrechen')}</button><button value="ok" class="primary">${t('Erzeugen')}</button></div></form>`;
    document.body.append(dlg);
    const colorsBox = dlg.querySelector('[data-gcolors]');
    const addColor = (c) => colorsBox.insertAdjacentHTML('beforeend', `<span class="gcol"><input type="color" data-pop value="${c}" aria-label="${t('Farbe')}"><button type="button" data-grm title="${t('Farbe entfernen')}" aria-label="${t('Farbe entfernen')}">✕</button></span>`);
    dlg.querySelector('[data-gaddc]').onclick = () => addColor(recentColors()[0] || '#ffffff');
    colorsBox.addEventListener('click', (e) => { if (e.target.matches('[data-grm]') && colorsBox.children.length > 1) e.target.closest('.gcol').remove(); });
    dlg.addColor = addColor;
    const sync = () => {
      const k = dlg.querySelector('[data-gkind]').value;
      dlg.querySelector('[data-gcolwrap]').hidden = k === 'rainbow';
      dlg.querySelector('[data-gcountwrap]').hidden = k !== 'rainbow';
    };
    dlg.querySelector('[data-gkind]').addEventListener('change', sync);
    dlg.sync = sync;
  }

  async function open({ fixtureIds, base }) {
    if (!dlg) build();
    const inSeq = st.show.fixtures.filter((f) => fixtureIds.includes(f.qlcId));
    const groups = (st.show.groups || []).filter((g) => inSeq.some((f) => g.fixtures.includes(f.id)));
    dlg.querySelector('[data-ggroup]').innerHTML = `<option value="">${t('alle Lampen der Sequenz ({n})', { n: inSeq.length })}</option>`
      + groups.map((g) => `<option value="${esc(g.id)}">${t('Gruppe: {name} ({n})', { name: esc(g.name), n: inSeq.filter((f) => g.fixtures.includes(f.id)).length })}</option>`).join('');
    const box = dlg.querySelector('[data-gcolors]');
    if (!box.children.length) { const r = recentColors(); [r[0] || '#ff0000', r[1] || '#0040ff'].forEach((c) => dlg.addColor(c)); }
    dlg.querySelector('[data-ginfo]').textContent = t('Die Schritte kommen in den Entwurf – erst „✓ Speichern“ übernimmt sie.');
    dlg.sync();
    dlg.returnValue = '';
    dlg.showModal();
    await new Promise((r) => dlg.addEventListener('close', r, { once: true }));
    if (dlg.returnValue !== 'ok') return null;
    const gid = dlg.querySelector('[data-ggroup]').value;
    const g = groups.find((x) => x.id === gid);
    let fx = g ? inSeq.filter((f) => g.fixtures.includes(f.id)) : inSeq;
    const how = dlg.querySelector('[data-gorder]').value;
    let grid = null;
    if (g && (how === 'group' || how === 'rev') && Number.isInteger(g.qlcGid)) grid = (await api.call('group.list').catch(() => [])).find((x) => x.id === g.qlcGid)?.grid;
    fx = orderFixtures(fx, how, grid);
    const num = (sel, d) => { const v = dlg.querySelector(sel).value; return v === '' ? d : Math.round(Number(v) * 1000); };
    const steps = makeSteps({
      kind: dlg.querySelector('[data-gkind]').value, fixtures: fx,
      colors: [...box.querySelectorAll('input[type="color"]')].map((i) => i.value),
      count: Number(dlg.querySelector('[data-gcount]').value) || 12,
      fadeIn: num('[data-gfade]', 0), hold: num('[data-ghold]', null), base, othersOff: dlg.querySelector('[data-goff]').checked,
    });
    return { steps, replace: dlg.querySelector('[data-greplace]').checked };
  }
  return { open };
}
