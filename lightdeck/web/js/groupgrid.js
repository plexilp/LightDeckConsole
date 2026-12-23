// LightDeck Console – Anordnung einer Gerätegruppe (Raster der Köpfe, wie in QLC+ für RGB-Matrizen): anzeigen, ändern, live ansehen.
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt unter Einrichten › Gruppen und im Editor für RGB-Muster.
// API: group.layout (Spalten/Schlangenlinie oder Zellen von Hand), group.colors (aktuelle Farbe je Kopf aus der Ausgabe von QLC+).
import { t, tn } from './i18n.js';
import { uiConfirm } from './uidialog.js';

/**
 * @param {{api, st, esc, banner}} ctx
 * @param {HTMLElement} box  Container
 * @param {{ preview?: boolean, title?: string, open?: boolean, onChange?: (group) => void }} opts
 */
export function mountGroupGrid(ctx, box, opts = {}) {
  const { api, st, esc, banner } = ctx;
  let group = null, fixtures = [], colors = new Map(), timer = null, drag = null, rendered = '';
  // auf/zu merken (je Einsatzort, auch über Neuzeichnen und Neuladen hinweg) – Standard: offen
  const OPEN_PREF = 'ldc.grid.' + (opts.title || 'gruppe');
  let isOpen = localStorage.getItem(OPEN_PREF) !== 'zu';

  const fxOf = (fid) => fixtures.find((f) => f.id === fid);
  const name = (fid) => fxOf(fid)?.name || '?';
  // gleiche Lampe = gleiche Randfarbe (mehrere Köpfe einer Lampe erkennt man so auf einen Blick)
  const hue = (fid) => (fid * 67) % 360;
  const headsOf = (fid) => (group.grid || []).filter((c) => c[2] === fid).length;
  function cellHtml(x, y, c) {
    const [fid, h] = c, f = fxOf(fid), n = headsOf(fid);
    const info = [name(fid), ...(n > 1 ? [t('Kopf {head} von {n}', { head: h + 1, n })] : []),
      ...(f ? [`${f.manufacturer} ${f.model}`, t('Universe {universe}, Adresse {address}', { universe: f.universe, address: f.address })] : [])].join(' · ');
    const tip = t('{info} – ziehen zum Verschieben', { info });
    return `<td data-x="${x}" data-y="${y}" data-fid="${fid}" data-head="${h}" title="${esc(tip)}" style="--fx:hsl(${hue(fid)} 70% 55%)">
      <div class="gc"><i class="gsw"></i><b>${esc(name(fid))}</b>
        <small>${n > 1 ? t('Kopf {head}/{n} · ', { head: h + 1, n }) : ''}${esc(f?.model || f?.type || '')}</small>
        <small class="muted">${f ? `U${f.universe} · ${f.address}` : ''}</small>
        <button type="button" class="gid" data-ident="${fid}" title="${t('Diese Lampe blinken lassen')}">💡</button></div></td>`;
  }
  function render() {
    if (!group) { box.innerHTML = ''; rendered = ''; return; }
    const key = JSON.stringify([group.id, group.columns, group.rows, group.grid, fixtures.map((f) => f.id + f.name + f.address)]);
    if (key === rendered && box.querySelector('.grtable')) { paint(); return; }
    rendered = key;
    const open = isOpen;
    const edit = api.can('technician');
    const C = Math.min(group.columns || 0, 64), R = Math.min(group.rows || 0, 32);
    const cells = new Map((group.grid || []).filter(([x, y]) => x < C && y < R).map(([x, y, fid, h]) => [`${x}:${y}`, [fid, h]]));
    // „Vorrat“: Lampen der Gruppe ohne Platz im Raster (z. B. später hinzugefügt) – bekommen kein Muster, bis sie eingeordnet sind
    const pool = (group.grid || []).filter(([x, y]) => x >= C || y >= R);
    const poolHtml = pool.length ? `<div class="grpool" data-pool>
        <p class="small">${t('<b>⚠ Noch nicht eingeordnet ({n}):</b> {hint} – sie bekommen sonst kein RGB-Muster.', { n: pool.length, hint: edit ? t('auf ein Feld im Raster ziehen') : t('Lampen ohne Platz') })}
          ${edit && pool.length ? `<button type="button" data-g="placeall" title="${t('In freie Felder einordnen (bei Bedarf neue Reihen)')}">${t('Alle einordnen')}</button>` : ''}</p>
        <div class="gpchips">${pool.map(([x, y, fid, h]) => `<span class="gpchip" data-x="${x}" data-y="${y}" data-fid="${fid}" data-head="${h}" style="--fx:hsl(${hue(fid)} 70% 55%)"
          title="${headsOf(fid) > 1 ? t('{name} · Kopf {head} – auf ein Feld ziehen', { name: esc(name(fid)), head: h + 1 }) : t('{name} – auf ein Feld ziehen', { name: esc(name(fid)) })}">${esc(name(fid))}${headsOf(fid) > 1 ? ` <small>${t('Kopf {head}', { head: h + 1 })}</small>` : ''}</span>`).join('')}</div></div>` : '';
    const used = (pred) => (group.grid || []).some(pred);
    let head = '<tr><th class="gcorner"></th>';
    for (let x = 0; x < C; x++) {
      head += `<th class="gcol">${x + 1}${edit ? `<span class="gtools"><button type="button" data-g="inscol" data-i="${x}" title="${t('Leere Spalte davor einfügen')}">＋</button>${C > 1 ? `<button type="button" data-g="delcol" data-i="${x}" class="${used((c) => c[0] === x) ? 'full' : ''}" title="${t('Spalte {n} löschen', { n: x + 1 })}">✕</button>` : ''}</span>` : ''}</th>`;
    }
    head += edit ? `<th class="gadd"><button type="button" data-g="addcol" title="${t('Leere Spalte rechts anhängen')}">${t('＋ Spalte')}</button></th></tr>` : '</tr>';
    let rows = '';
    for (let y = 0; y < R; y++) {
      rows += `<tr><th class="grow">${y + 1}${edit ? `<span class="gtools"><button type="button" data-g="insrow" data-i="${y}" title="${t('Leere Reihe davor einfügen')}">＋</button>${R > 1 ? `<button type="button" data-g="delrow" data-i="${y}" class="${used((c) => c[1] === y) ? 'full' : ''}" title="${t('Reihe {n} löschen', { n: y + 1 })}">✕</button>` : ''}</span>` : ''}</th>`;
      for (let x = 0; x < C; x++) {
        const c = cells.get(`${x}:${y}`);
        rows += c ? cellHtml(x, y, c) : `<td class="empty" data-x="${x}" data-y="${y}"></td>`;
      }
      rows += edit && y === 0 ? `<td class="gaddcell" rowspan="${R}"></td></tr>` : '</tr>';
    }
    if (edit) rows += `<tr><th></th><td colspan="${C}" class="gaddrow"><button type="button" data-g="addrow" title="${t('Leere Reihe unten anhängen')}">${t('＋ Reihe')}</button> <button type="button" data-g="addcol" title="${t('Leere Spalte rechts anhängen')}">${t('＋ Spalte')}</button></td></tr>`;
    box.innerHTML = `<details class="grgrid" ${open ? 'open' : ''}><summary>${t('{title} – „{name}“ ({cols} Spalten × {rows} Reihen)', { title: esc(opts.title === 'Anordnung & Vorschau' ? t('Anordnung & Vorschau') : (opts.title || t('Anordnung für RGB-Muster'))), name: esc(group.name), cols: group.columns || 0, rows: group.rows || 0 })}</summary>
      <p class="muted small">${t('Wie die Lampen nebeneinander hängen – danach laufen Lauflichter und Muster.')}${opts.preview ? ' ' + t('Die Farben zeigen live, was QLC+ gerade ausgibt.') : ''}
        ${edit ? t('<b>Lampe auf eine andere ziehen</b> tauscht die beiden, auf ein leeres Feld verschiebt sie. Mit ＋/✕ an den Spalten- und Reihennummern fügst du leere Spalten/Reihen ein oder löschst sie – die übrige Anordnung bleibt. 💡 lässt die Lampe blinken.') : ''}</p>
      ${edit ? `<div class="row"><label>${t('Spalten')} <input data-g="cols" type="number" min="1" max="1024" value="${group.columns || 1}" class="tiny"></label>
        <label><input type="checkbox" data-g="snake"> ${t('Schlangenlinie')}</label>
        <button type="button" data-g="layout" title="${t('Alle Lampen neu der Reihe nach anordnen')}">${t('Neu anordnen')}</button>
        <button type="button" data-g="row" title="${t('alle in eine Reihe')}">${t('eine Reihe')}</button>
        <button type="button" data-g="room" title="${t('Reihenfolge wie im Bereich „Raum“: von links nach rechts, hintere Lampen in eigener Reihe')}">${t('wie im Raum')}</button></div>` : ''}
      ${poolHtml}
      <div class="gridwrap"><table class="grtable big ${opts.tint ? 'live' : ''}"><thead>${head}</thead><tbody>${rows}</tbody></table></div></details>`;
    paint();
  }
  // Spalte/Reihe löschen oder einfügen; Lampen aus einer gelöschten Spalte/Reihe kommen in freie Felder (sonst neue Reihe)
  function reshape(axis, at, del) {
    let cols = group.columns || 1, rows = group.rows || 1;
    const keep = [], lost = [];
    for (const c of group.grid || []) {
      const v = c[axis];
      if (del && v === at) { lost.push(c); continue; }
      const n = [...c]; if (del ? v > at : v >= at) n[axis] = v + (del ? -1 : 1);
      keep.push(n);
    }
    if (axis === 0) cols += del ? -1 : 1; else rows += del ? -1 : 1;
    const taken = new Set(keep.map((c) => `${c[0]}:${c[1]}`));
    for (const c of lost) {
      let spot = null;
      for (let y = 0; y < rows && !spot; y++) for (let x = 0; x < cols && !spot; x++) if (!taken.has(`${x}:${y}`)) spot = [x, y];
      if (!spot) { spot = [0, rows]; rows += 1; }
      taken.add(`${spot[0]}:${spot[1]}`);
      keep.push([spot[0], spot[1], c[2], c[3]]);
    }
    return { cells: keep, columns: Math.max(1, cols), rows: Math.max(1, rows) };
  }
  function paint() {
    if (!opts.preview) return;
    for (const td of box.querySelectorAll('.grtable td[data-fid]')) {
      const c = colors.get(`${td.dataset.x}:${td.dataset.y}`);
      if (!c) continue;
      td.style.setProperty('--live', c);
      td.classList.add('lit');
      const n = parseInt(c.slice(1), 16), lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
      td.classList.toggle('bright', lum > 140);
    }
  }
  async function poll() {
    if (!group || !opts.preview || !box.isConnected || box.closest('[hidden]') || !box.querySelector('details.grgrid[open]')) return;
    try {
      const r = await api.call('group.colors', { id: group.id });
      colors = new Map(r.cells.map(([x, y, , , c]) => [`${x}:${y}`, c]));
      paint();
    } catch { /* Gruppe weg o. Ä. */ }
  }
  async function send(params) {
    try { group = await api.call('group.layout', { id: group.id, ...params }); rendered = ''; render(); opts.onChange?.(group); }
    catch (err) { banner(err.message, 'bad'); }
  }
  // „wie im Raum“: x = links/rechts, z = vorne/hinten (neue Reihe ab 0,75 m Abstand)
  function roomCells() {
    const heads = (group.grid || []).map(([, , fid, h]) => ({ fid, h, f: st.show.fixtures.find((x) => x.qlcId === fid) }));
    if (!heads.length || heads.some((x) => !x.f)) return null;
    heads.sort((a, b) => a.f.z - b.f.z || a.f.x - b.f.x || a.h - b.h);
    const rows = [];
    for (const hd of heads) { const r = rows[rows.length - 1]; if (r && Math.abs(hd.f.z - r[0].f.z) <= 0.75) r.push(hd); else rows.push([hd]); }
    rows.forEach((r) => r.sort((a, b) => a.f.x - b.f.x || a.h - b.h));
    return { columns: Math.max(...rows.map((r) => r.length)), rows: rows.length, cells: rows.flatMap((r, y) => r.map((hd, x) => [x, y, hd.fid, hd.h])) };
  }
  box.addEventListener('click', async (e) => {
    const ident = e.target.closest('[data-ident]')?.dataset.ident;
    if (ident) { api.call('fixture.identify', { id: Number(ident) }).catch((err) => banner(err.message, 'bad')); return; }
    const k = e.target.closest('[data-g]')?.dataset.g; if (!k || !group || e.target.matches('input')) return;
    if (k === 'layout') await send({ columns: Number(box.querySelector('[data-g="cols"]').value) || 1, snake: box.querySelector('[data-g="snake"]').checked });
    if (k === 'row') await send({ columns: Math.max(1, (group.grid || []).length || group.fixtures.length) });
    if (k === 'room') { const r = roomCells(); if (!r) { banner(t('Nicht alle Lampen der Gruppe haben einen Platz im Raum.'), 'bad'); return; } await send(r); }
    if (k === 'placeall') {
      const C = group.columns || 1; let R = group.rows || 1;
      const inside = (group.grid || []).filter(([x, y]) => x < C && y < R), out = (group.grid || []).filter(([x, y]) => x >= C || y >= R);
      const taken = new Set(inside.map((c) => `${c[0]}:${c[1]}`));
      for (const c of out) {
        let spot = null;
        for (let y = 0; y < R && !spot; y++) for (let x = 0; x < C && !spot; x++) if (!taken.has(`${x}:${y}`)) spot = [x, y];
        if (!spot) { spot = [0, R]; R += 1; }
        taken.add(`${spot[0]}:${spot[1]}`);
        inside.push([spot[0], spot[1], c[2], c[3]]);
      }
      await send({ cells: inside, columns: C, rows: R });
    }
    if (k === 'addrow') await send({ cells: group.grid || [], columns: group.columns || 1, rows: (group.rows || 1) + 1 });
    if (k === 'addcol') await send({ cells: group.grid || [], columns: (group.columns || 1) + 1, rows: group.rows || 1 });
    const i = Number(e.target.closest('[data-g]').dataset.i);
    if (k === 'inscol') await send(reshape(0, i, false));
    if (k === 'insrow') await send(reshape(1, i, false));
    if (k === 'delcol' || k === 'delrow') {
      const axis = k === 'delcol' ? 0 : 1;
      const n = (group.grid || []).filter((c) => c[axis] === i).length;
      const ask = axis ? tn(n, 'In dieser Reihe hängt 1 Lampe – sie kommt in freie Felder. Trotzdem löschen?', 'In dieser Reihe hängen {n} Lampen – sie kommen in freie Felder. Trotzdem löschen?')
        : tn(n, 'In dieser Spalte hängt 1 Lampe – sie kommt in freie Felder. Trotzdem löschen?', 'In dieser Spalte hängen {n} Lampen – sie kommen in freie Felder. Trotzdem löschen?');
      if (n && !(await uiConfirm(ask, { danger: true, ok: t('Löschen') }))) return;
      await send(reshape(axis, i, true));
    }
  });
  box.addEventListener('toggle', (e) => {
    if (!e.target.matches?.('details.grgrid')) return;
    isOpen = e.target.open; localStorage.setItem(OPEN_PREF, isOpen ? 'auf' : 'zu');
    poll();
  }, true);
  // Ziehen im Raster (Maus und Finger)
  // Touch: wischen = scrollen, kurz halten (0,3 s) = anheben und ziehen; Maus: sofort ziehen
  let armed = null;
  const disarm = () => { if (armed) { clearTimeout(armed.timer); armed.td.classList.remove('held'); armed = null; } };
  box.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, select, a, label, [data-nodrag]')) return;   /* Knöpfe (💡 …) nie als Ziehen beginnen */
    const td = e.target.closest('.grtable td[data-fid], .grpool .gpchip'); if (!td || !group || !api.can('technician')) return;
    if (e.pointerType === 'touch') {
      disarm();
      armed = { td, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
        const a = armed; armed = null; if (!a) return;
        navigator.vibrate?.(15); a.td.classList.add('held');
        drag = { td: a.td, x: a.x, y: a.y, moved: false, target: null, touch: true };
        try { a.td.setPointerCapture?.(e.pointerId); } catch { /* ohne Zeiger */ }
      }, 300) };
      return;
    }
    drag = { td, x: e.clientX, y: e.clientY, moved: false, target: null };
    try { td.setPointerCapture?.(e.pointerId); } catch { /* ohne Zeiger */ }
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => { if (armed && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 10) disarm(); });
  window.addEventListener('pointerup', disarm);
  window.addEventListener('pointercancel', () => { disarm(); if (drag) { drag.td.classList.remove('gdragging', 'held'); drag = null; box.querySelectorAll('.grtable td.gtarget').forEach((c) => c.classList.remove('gtarget')); } });
  box.addEventListener('touchmove', (e) => { if (drag?.touch && e.cancelable) e.preventDefault(); }, { passive: false });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true; drag.td.classList.add('gdragging');
    box.querySelectorAll('.grtable td.gtarget').forEach((c) => c.classList.remove('gtarget'));
    drag.td.style.visibility = 'hidden';
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.grtable td[data-x], .grpool');
    drag.td.style.visibility = '';
    drag.target = hit && hit !== drag.td && box.contains(hit) ? hit : null;
    drag.target?.classList.add('gtarget');
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const { td, target, moved } = drag; drag = null;
    td.classList.remove('gdragging', 'held');
    box.querySelectorAll('.grtable td.gtarget').forEach((c) => c.classList.remove('gtarget'));
    if (!moved || !target || !group) return;
    const fx = +td.dataset.x, fy = +td.dataset.y;
    let tx = +target.dataset.x, ty = +target.dataset.y;
    if (target.matches('.grpool')) {   // zurück in den Vorrat: Platz unterhalb des Rasters
      if (td.matches('.gpchip')) return;
      const R = group.rows || 1, used = new Set((group.grid || []).map((c) => `${c[0]}:${c[1]}`));
      tx = 0; ty = R; while (used.has(`${tx}:${ty}`)) ty++;
    }
    const cells = (group.grid || []).map((c) => (c[0] === fx && c[1] === fy ? [tx, ty, c[2], c[3]] : c[0] === tx && c[1] === ty ? [fx, fy, c[2], c[3]] : c));
    send({ cells, columns: group.columns, rows: group.rows });
  });
  return {
    /** Gruppe (aus group.list) und Geräteliste (fixture.list) anzeigen; null = nichts */
    set(g, fx) {
      if (fx) fixtures = fx;
      if (g?.id !== group?.id) colors = new Map();
      group = g; render();
      clearInterval(timer);
      if (opts.preview && g) { timer = setInterval(poll, 250); poll(); }
    },
    get group() { return group; },
  };
}
