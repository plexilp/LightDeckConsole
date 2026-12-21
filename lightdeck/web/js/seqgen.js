// LightDeck Console – Schritte für eine Sequenz erzeugen (Lauflicht, Ping-Pong, Aufbauen, Farbwechsel, Regenbogen, Welle …).
// Neue Datei für LightDeck Console (Apache-2.0). Erzeugt nur Schritt-Werte im Entwurf des Schritt-Editors (keine Szenen).
// Rechnung im Kern js/core/seqgencore.js (Plätze aus Anordnung/Raum/eigener Reihenfolge, Arten, Kanalwerte über colorValues).
import { colorValues } from '../sim/functions.js';
import { recentColors } from './colorpop.js';
import { t } from './i18n.js';
import { orderSlots, makeSteps as coreMakeSteps, KIND_PARAMS, NO_COLORS } from './core/seqgencore.js';

// Text vor „ – “ wird auch als Notiz der erzeugten Schritte benutzt (Übersetzungen behalten den Trenner „ – “)
export const KINDS = [
  ['chase', t('Lauflicht – eine Lampe nach der anderen')],
  ['pingpong', t('Ping-Pong – hin und zurück')],
  ['width', t('Lauflicht breit – mehrere Lampen nebeneinander')],
  ['multi', t('Mehrere Läufer – gleichmäßig verteilt')],
  ['trail', t('Lauflicht mit Nachleuchten – Schweif wird dunkler')],
  ['build', t('Aufbauen – eine nach der anderen dazu, bis alle an sind')],
  ['unbuild', t('Abbauen – alle an, dann eine nach der anderen aus')],
  ['centerout', t('Mitte → außen – Paare von innen nach außen')],
  ['outcenter', t('Außen → Mitte – Paare von außen nach innen')],
  ['colors', t('Farbwechsel – alle gemeinsam, je Farbe ein Schritt')],
  ['alternate', t('Wechselblinken – gerade/ungerade im Wechsel')],
  ['rainbow', t('Regenbogen-Lauf – Farben wandern über die Lampen')],
  ['pulse', t('Pulsieren – alle gemeinsam hell und dunkel')],
  ['wave', t('Welle – Helligkeit wandert über die Lampen')],
];
const ORDERS = [
  [t('Anordnung der Gruppe'), [['group', t('wie in der Anordnung der Gruppe')], ['rev', t('Anordnung umgekehrt')],
    ['snake', t('Schlangenlinie (jede zweite Reihe rückwärts)')], ['cols', t('spaltenweise')], ['rowsets', t('ganze Reihe je Schritt')],
    ['colsets', t('ganze Spalte je Schritt')], ['diag', t('diagonal')], ['spiral', t('Kreis/Spirale (außen → innen)')]]],
  [t('Raum'), [['room', t('nach Position im Raum (links → rechts)')], ['roomrev', t('im Raum rechts → links')],
    ['front', t('im Raum vorne → hinten')], ['back', t('im Raum hinten → vorne')], ['center', t('im Raum Mitte → außen')]]],
  [t('Eigene'), [['own', t('eigene Reihenfolge (Lampen antippen)')]]],
];

/** Schritte berechnen (Kern) – mit der Farbmischung des Projekts; Notiz aus dem Namen der Art */
export function makeSteps(o) {
  const note = (KINDS.find(([k]) => k === o.kind)?.[1] || '').split(' – ')[0];
  return coreMakeSteps({ colorValues, note, ...o });
}

/**
 * Dialog „Schritte erzeugen“.
 * @param {{api, st, esc, banner}} ctx
 * @returns {{ open: (o: { fixtureIds: number[], base: number[][] }) => Promise<null | { steps: object[], replace: boolean }> }}
 */
export function mountSeqGen(ctx) {
  const { api, st, esc } = ctx;
  let dlg = null, own = [], ownList = [];
  const num = (k, label, min, max, val) => `<label data-gpar="${k}" hidden>${label} <input type="number" data-g${k} min="${min}" max="${max}" value="${val}" class="num"></label>`;
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'seqgen';
    dlg.innerHTML = `<form method="dialog"><h3>🪄 ${t('Schritte erzeugen')}</h3>
      <label>${t('Art')} <select data-gkind>${KINDS.map(([k, label]) => `<option value="${k}">${esc(label)}</option>`).join('')}</select></label>
      <div class="row wrap">${num('width', t('Breite (Lampen)'), 2, 16, 2)}${num('runners', t('Anzahl Läufer'), 2, 16, 2)}${num('trail', t('Schweif-Länge'), 1, 16, 3)}${num('count', t('Schritte'), 2, 120, 12)}</div>
      <label>${t('Lampen')} <select data-ggroup></select></label>
      <label>${t('Reihenfolge')} <select data-gorder>${ORDERS.map(([lbl, opts]) => `<optgroup label="${esc(lbl)}">${opts.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div data-gownwrap hidden><span class="small">${t('Lampen der Reihe nach antippen:')}</span>
        <div class="gown" data-gown></div><button type="button" data-gownreset>↺ ${t('Neu beginnen')}</button></div>
      <div data-gcolwrap><span class="small">${t('Farben')}</span><div class="row wrap" data-gcolors></div>
        <button type="button" data-gaddc>＋ ${t('Farbe')}</button></div>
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
      dlg.querySelector('[data-gcolwrap]').hidden = NO_COLORS.includes(k);
      dlg.querySelectorAll('[data-gpar]').forEach((el) => { el.hidden = !(KIND_PARAMS[k] || []).includes(el.dataset.gpar); });
      dlg.querySelector('[data-gownwrap]').hidden = dlg.querySelector('[data-gorder]').value !== 'own';
      renderOwn();
    };
    dlg.querySelector('[data-gkind]').addEventListener('change', sync);
    dlg.querySelector('[data-gorder]').addEventListener('change', sync);
    dlg.querySelector('[data-ggroup]').addEventListener('change', () => { own = []; ownList = dlg.chosenFx ? dlg.chosenFx() : []; sync(); });
    // eigene Reihenfolge: Antippen hängt die Lampe an (Nummer), noch einmal antippen nimmt sie wieder heraus
    dlg.querySelector('[data-gown]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-gownid]'); if (!b) return;
      const id = Number(b.dataset.gownid);
      own = own.includes(id) ? own.filter((x) => x !== id) : [...own, id];
      renderOwn();
    });
    dlg.querySelector('[data-gownreset]').onclick = () => { own = []; renderOwn(); };
    dlg.sync = sync;
  }
  function renderOwn() {
    const box = dlg.querySelector('[data-gown]');
    if (dlg.querySelector('[data-gownwrap]').hidden) return;
    box.innerHTML = ownList.map((f) => { const n = own.indexOf(f.qlcId) + 1;
      return `<button type="button" data-gownid="${f.qlcId}" class="${n ? 'on' : ''}" aria-pressed="${n ? 'true' : 'false'}"><b>${n || '·'}</b> ${esc(f.name || '')}</button>`; }).join('');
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
    const chosen = () => { const g = groups.find((x) => x.id === dlg.querySelector('[data-ggroup]').value); return { g, fx: g ? inSeq.filter((f) => g.fixtures.includes(f.id)) : inSeq }; };
    dlg.chosenFx = () => chosen().fx;
    own = []; ownList = chosen().fx;
    dlg.sync();
    dlg.returnValue = '';
    dlg.showModal();
    await new Promise((r) => dlg.addEventListener('close', r, { once: true }));
    if (dlg.returnValue !== 'ok') return null;
    const { g, fx } = chosen();
    const how = dlg.querySelector('[data-gorder]').value;
    // Raster: das der gewählten Gruppe – bei „alle Lampen“ das der Gruppe, die die meisten dieser Lampen enthält
    let grid = null;
    if (!['room', 'roomrev', 'front', 'back', 'center', 'own'].includes(how)) {
      const cand = g ? [g] : groups.filter((x) => Number.isInteger(x.qlcGid)).sort((a, b) => fx.filter((f) => b.fixtures.includes(f.id)).length - fx.filter((f) => a.fixtures.includes(f.id)).length);
      if (cand[0] && Number.isInteger(cand[0].qlcGid)) grid = (await api.call('group.list').catch(() => [])).find((x) => x.id === cand[0].qlcGid)?.grid || null;
    }
    const slots = orderSlots(fx, how, grid, own);
    const val = (sel, d) => { const v = dlg.querySelector(sel).value; return v === '' ? d : Math.round(Number(v) * 1000); };
    const int = (k, d) => Number(dlg.querySelector(`[data-g${k}]`).value) || d;
    const steps = makeSteps({
      kind: dlg.querySelector('[data-gkind]').value, slots, all: inSeq,
      colors: [...box.querySelectorAll('input[type="color"]')].map((i) => i.value),
      count: int('count', 12), width: int('width', 2), runners: int('runners', 2), trail: int('trail', 3),
      fadeIn: val('[data-gfade]', 0), hold: val('[data-ghold]', null), base, othersOff: dlg.querySelector('[data-goff]').checked,
    });
    return { steps, replace: dlg.querySelector('[data-greplace]').checked };
  }
  return { open };
}
