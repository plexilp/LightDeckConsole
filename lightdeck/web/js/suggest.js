// LightDeck Console – „✨ Gruppen & Paletten vorschlagen“ (Konzept lightdeck/docs/KONZEPT-IDEEN-2.md, Abschnitt 2).
// Neue Datei für LightDeck Console (Apache-2.0). Aufruf aus Einrichten › Gruppen, Einrichten › Paletten und „Erste Schritte“.
// Schlägt aus den Lampen vor: Gruppen je Lampentyp, „Alle RGB“, „Alle Dimmer“, „Alle Moving Heads“, links/rechts/vorne/hinten
// (aus den Positionen im Raum); Paletten für Farben (Grundfarben, Weiß/Warmweiß/Kaltweiß je nach Kanälen), Helligkeit
// 25/50/75/100 % und grobe Positionen für Moving Heads. Farbrad-Farben aus der Gerätedatei werden kleine Szenen im Ordner
// „Farbrad“ (QLC+-Paletten können keine Farbrad-Stellung speichern). Nichts wird ohne Haken angelegt; was es schon gibt
// (gleicher Name oder gleicher Inhalt), ist ausgegraut. API: group.create, palette.create, scene.create, function.path.set.
import { t, tn } from './i18n.js';

const sameSet = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i]);
const has = (f, role) => f.channels.some((c) => c.role === role);
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/**
 * Vorschläge berechnen (ohne Seiteneffekte, testbar).
 * @param {{fixtures: object[], groups: object[], palettes: object[], functions: object[], placed: Set<number>}} d
 *   fixtures: Lampen aus der Show des Pults (qlcId, name, channels[{role}], x, z, colorWheel, panRange, tiltRange, qxf/model)
 * @returns {{ groups: object[], palettes: object[], wheels: object[] }}  je Eintrag { key, name, …, exists }
 */
export function buildSuggestions(d) {
  const fx = d.fixtures.filter((f) => Number.isInteger(f.qlcId));
  const out = { groups: [], palettes: [], wheels: [] };
  const ids = (list) => list.map((f) => f.qlcId);
  // ---- Gruppen
  const addGroup = (key, name, list) => {
    if (list.length < 2) return;
    const fixtures = ids(list);
    if (out.groups.some((g) => sameSet(g.fixtures, fixtures))) return;   // gleiche Lampen schon vorgeschlagen
    const exists = d.groups.some((g) => g.name.toLowerCase() === name.toLowerCase() || sameSet(g.fixtures || [], fixtures));
    out.groups.push({ key, name, fixtures, exists });
  };
  const modelOf = (f) => f.qxf?.model || f.model || f.type || '';
  const byModel = new Map();
  for (const f of fx) { const m = modelOf(f); if (m) (byModel.get(m) || byModel.set(m, []).get(m)).push(f); }
  const rgb = fx.filter((f) => has(f, 'red') && has(f, 'green') && has(f, 'blue'));
  const moving = fx.filter((f) => has(f, 'pan') || has(f, 'tilt'));
  const colorRoles = ['red', 'green', 'blue', 'cyan', 'magenta', 'yellow', 'colorWheel', 'white', 'amber'];
  const dimmers = fx.filter((f) => has(f, 'dimmer') && !colorRoles.some((r) => has(f, r)) && !has(f, 'pan'));
  if (byModel.size > 1 || fx.length > 1) for (const [m, list] of byModel) addGroup('type:' + m, t('Alle {type}', { type: m }), list);
  addGroup('rgb', t('Alle RGB'), rgb);
  addGroup('dimmer', t('Alle Dimmer'), dimmers);
  addGroup('moving', t('Alle Moving Heads'), moving);
  // Raum: X = links/rechts (vom Saal aus gesehen, Mitte 0), Z = Abstand von der Stirnwand (Bühne/Altar)
  const placed = fx.filter((f) => d.placed.has(f.qlcId) && Number.isFinite(f.x) && Number.isFinite(f.z));
  if (placed.length >= 4) {
    addGroup('left', t('Links'), placed.filter((f) => f.x < -0.3));
    addGroup('right', t('Rechts'), placed.filter((f) => f.x > 0.3));
    const zs = placed.map((f) => f.z), zMin = Math.min(...zs), zMax = Math.max(...zs), mid = (zMin + zMax) / 2;
    if (zMax - zMin >= 1) {
      addGroup('front', t('Vorne (Bühne)'), placed.filter((f) => f.z < mid - 0.1));
      addGroup('back', t('Hinten (Saal)'), placed.filter((f) => f.z > mid + 0.1));
    }
  }
  // ---- Paletten
  const addPal = (key, type, name, values) => {
    const exists = d.palettes.some((p) => p.name.toLowerCase() === name.toLowerCase()
      || (p.type === type && JSON.stringify((p.values || []).map((v) => (typeof v === 'string' ? v.toLowerCase() : v))) === JSON.stringify(values)));
    out.palettes.push({ key, type, name, values, exists });
  };
  const colorFx = fx.filter((f) => (has(f, 'red') && has(f, 'green') && has(f, 'blue')) || (has(f, 'cyan') && has(f, 'magenta') && has(f, 'yellow')));
  if (colorFx.length) {
    const W = colorFx.some((f) => has(f, 'white')), A = colorFx.some((f) => has(f, 'amber'));
    const basic = [['red', t('Rot'), '#ff0000'], ['green', t('Grün'), '#00ff00'], ['blue', t('Blau'), '#0000ff'], ['yellow', t('Gelb'), '#ffff00'],
      ['cyan', t('Cyan'), '#00ffff'], ['magenta', t('Magenta'), '#ff00ff'], ['orange', t('Orange'), '#ff8000'], ['violet', t('Violett'), '#8000ff']];
    for (const [k, name, c] of basic) addPal('col:' + k, 'Color', name, [c]);
    // Weiß: RGB voll und – bei Lampen mit Weiß-Kanal – Weiß dazu; warm mit Amber (falls vorhanden), kalt mit mehr Blau
    const w = (rgb, a = 0) => (W ? rgb + hex2(255) + hex2(A ? a : 0) + '00' : rgb);
    addPal('col:white', 'Color', t('Weiß'), [w('#ffffff')]);
    addPal('col:warm', 'Color', t('Warmweiß'), [w('#ffa040', 200)]);
    addPal('col:cold', 'Color', t('Kaltweiß'), [w('#b0c8ff')]);
  }
  if (fx.some((f) => has(f, 'dimmer') || has(f, 'red') || has(f, 'white'))) {
    for (const p of [25, 50, 75, 100]) addPal('dim:' + p, 'Dimmer', t('Helligkeit {p} %', { p }), [Math.round(p * 2.55)]);
  }
  if (moving.length) {
    // grob, für hängende Lampen; Pan/Tilt in Grad (QLC+ rechnet je Lampe in DMX um) – im Paletten-Editor anpassbar
    const med = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    const P = med(moving.map((f) => Number(f.panRange) || 540)), T = med(moving.map((f) => Number(f.tiltRange) || 270));
    const pan = Math.round(P / 2), tc = Math.round(T / 2);
    addPal('pos:center', 'PanTilt', t('Position Mitte'), [pan, tc]);
    addPal('pos:audience', 'PanTilt', t('Position Publikum'), [pan, Math.min(T, tc + Math.round(T / 6))]);
    addPal('pos:stage', 'PanTilt', t('Position Bühne'), [pan, Math.max(0, tc - Math.round(T / 6))]);
    addPal('pos:ceiling', 'PanTilt', t('Position Decke'), [pan, Math.min(T, tc + Math.round(T / 2))]);
  }
  // ---- Farbrad (je Lampentyp eine Szene je Farbe)
  const wheelModels = [...byModel].filter(([, list]) => list.some((f) => has(f, 'colorWheel') && Array.isArray(f.colorWheel) && f.colorWheel.length));
  const fnNames = new Set(d.functions.map((f) => String(f.name).toLowerCase()));
  for (const [m, list] of wheelModels) {
    const first = list.find((f) => Array.isArray(f.colorWheel) && f.colorWheel.length);
    for (const slot of first.colorWheel.slice(0, 16)) {
      if (!slot?.name) continue;
      const values = [];
      for (const f of list) {
        const ch = f.channels.findIndex((c) => c.role === 'colorWheel');
        const own = (f.colorWheel || []).find((x) => x.name === slot.name) || slot;
        if (ch >= 0) values.push({ fixture: f.qlcId, channel: ch, value: Math.round((own.min + own.max) / 2) });
      }
      if (!values.length) continue;
      const name = (wheelModels.length > 1 ? t('Farbrad {type}: {color}', { type: m, color: slot.name }) : t('Farbrad: {color}', { color: slot.name })).slice(0, 60);
      out.wheels.push({ key: `wheel:${m}:${slot.name}`, name, color: slot.color, values, exists: fnNames.has(name.toLowerCase()) });
    }
  }
  return out;
}

/** Daten holen und Vorschläge berechnen */
async function collect(api, st) {
  const [groups, palettes, functions, sim] = await Promise.all([api.call('group.list'), api.call('palette.list'), api.call('function.list'),
    api.call('project.extra.get', { key: 'simulator' }).catch(() => null)]);
  const placed = new Set(Object.keys(sim?.value?.fixtures || {}).map(Number));
  return buildSuggestions({ fixtures: st.show?.fixtures || [], groups, palettes, functions, placed });
}

/**
 * Vorschlagsliste mit Haken öffnen.
 * @param {{api, st, esc, banner}} ctx  @param {() => void} [onDone] Listen neu laden
 */
export async function openSuggest(ctx, onDone) {
  const { api, st, esc, banner } = ctx;
  if (!(st.show?.fixtures || []).length) { banner(t('Erst Geräte anlegen.'), 'bad'); return; }
  let s;
  try { s = await collect(api, st); } catch (e) { banner(e.message, 'bad'); return; }
  const dlg = document.createElement('dialog');
  dlg.className = 'suggest wide';
  dlg.id = 'dlgSuggest';
  document.body.append(dlg);
  const item = (x, extra) => `<label class="sgitem ${x.exists ? 'exists' : ''}"><input type="checkbox" data-key="${esc(x.key)}" ${x.exists ? 'disabled' : 'checked'}>
    <span>${extra || ''}${esc(x.name)}${x.exists ? ` <small class="muted">${t('– schon vorhanden')}</small>` : ''}</span></label>`;
  const swatch = (c) => `<i class="sw" style="--c:${esc(String(c || '').slice(0, 7))}"></i>`;
  const section = (title, list, fmt) => (list.length ? `<h3>${title}</h3><div class="sglist">${list.map(fmt).join('')}</div>` : '');
  const PAL_ICON = { Dimmer: '☀ ', PanTilt: '✥ ' };
  dlg.innerHTML = `<h2>${t('✨ Gruppen & Paletten vorschlagen')}</h2>
    <p class="muted small">${t('Vorschläge aus deinen Lampen. Nur Angehaktes wird angelegt; was es schon gibt (gleicher Name oder gleicher Inhalt), ist ausgegraut. Alles lässt sich danach ändern oder löschen.')}</p>
    <div class="sgbody">
    ${section(t('Gruppen'), s.groups, (g) => item(g, '').replace('</span></label>', ` <small class="muted">${tn(g.fixtures.length, '(1 Lampe)', '({n} Lampen)')}</small></span></label>`))}
    ${section(t('Paletten'), s.palettes, (p) => item(p, p.type === 'Color' ? swatch(p.values[0]) : PAL_ICON[p.type] || ''))}
    ${s.palettes.some((p) => p.type === 'PanTilt') ? `<p class="muted small">${t('Positionen sind grob (für hängende Moving Heads) – nach dem Anlegen unter Paletten anpassen.')}</p>` : ''}
    ${section(t('Farbrad-Farben (als Szenen im Ordner „Farbrad“)'), s.wheels, (w) => item(w, swatch(w.color)))}
    ${s.groups.length + s.palettes.length + s.wheels.length ? '' : `<p class="muted">${t('Keine Vorschläge – dafür braucht es mindestens zwei Lampen oder Lampen mit Farbe.')}</p>`}
    </div>
    <div class="row"><button type="button" data-all>${t('alle')}</button><button type="button" data-none>${t('keine')}</button><span class="grow"></span>
      <button type="button" data-cancel>${t('Abbrechen')}</button><button type="button" class="primary" data-create></button></div>`;
  const boxes = () => [...dlg.querySelectorAll('input[data-key]:not(:disabled)')];
  const count = () => { const n = boxes().filter((b) => b.checked).length; const b = dlg.querySelector('[data-create]'); b.textContent = t('✓ {n} anlegen', { n }); b.disabled = !n; };
  count();
  dlg.addEventListener('change', count);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', async (e) => {
    if (e.target.closest('[data-cancel]')) { dlg.close(); return; }
    if (e.target.closest('[data-all]') || e.target.closest('[data-none]')) { const on = !!e.target.closest('[data-all]'); boxes().forEach((b) => { b.checked = on; }); count(); return; }
    if (!e.target.closest('[data-create]')) return;
    const want = new Set(boxes().filter((b) => b.checked).map((b) => b.dataset.key));
    const btn = e.target.closest('[data-create]'); btn.disabled = true;
    let n = 0; const bad = [];
    for (const g of s.groups) if (want.has(g.key)) { try { await api.call('group.create', { name: g.name, fixtures: g.fixtures }); n++; } catch (err) { bad.push(`${g.name}: ${err.message}`); } }
    for (const p of s.palettes) if (want.has(p.key)) { try { await api.call('palette.create', { type: p.type, name: p.name, values: p.values }); n++; } catch (err) { bad.push(`${p.name}: ${err.message}`); } }
    for (const w of s.wheels) if (want.has(w.key)) {
      try {
        const sc = await api.call('scene.create', { name: w.name, values: w.values, autoLayouts: false });
        await api.call('function.path.set', { id: sc.id, path: t('Farbrad') }).catch(() => {});
        n++;
      } catch (err) { bad.push(`${w.name}: ${err.message}`); }
    }
    dlg.close();
    banner(tn(n, '1 Vorschlag angelegt.', '{n} Vorschläge angelegt.') + (bad.length ? ' ' + t('Fehler: {list}', { list: bad.join(' · ') }) : ''), bad.length ? 'bad' : '', 6000);
    onDone?.();
  });
  dlg.showModal();
}
