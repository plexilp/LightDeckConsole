// LightDeck Console – Anordnung einer Gerätegruppe (Raster der Köpfe, wie in QLC+ für RGB-Matrizen): anzeigen, ändern, live ansehen.
// Neue Datei für LightDeck Console (Apache-2.0). Genutzt unter Einrichten › Gruppen und im Editor für RGB-Muster.
// API: group.layout (Spalten/Schlangenlinie oder Zellen von Hand), group.colors (aktuelle Farbe je Kopf aus der Ausgabe von QLC+).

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

  const name = (fid) => fixtures.find((f) => f.id === fid)?.name || '?';
  function render() {
    if (!group) { box.innerHTML = ''; rendered = ''; return; }
    const key = JSON.stringify([group.id, group.columns, group.rows, group.grid, fixtures.length]);
    if (key === rendered && box.querySelector('.grtable')) { paint(); return; }
    rendered = key;
    const open = isOpen;
    const cells = new Map((group.grid || []).map(([x, y, fid, h]) => [`${x}:${y}`, [fid, h]]));
    let rows = '';
    for (let y = 0; y < Math.min(group.rows || 0, 32); y++) {
      rows += '<tr>';
      for (let x = 0; x < Math.min(group.columns || 0, 64); x++) {
        const c = cells.get(`${x}:${y}`);
        rows += c ? `<td data-x="${x}" data-y="${y}" data-fid="${c[0]}" data-head="${c[1]}" title="${esc(name(c[0]))} · Kopf ${c[1] + 1} – ziehen zum Verschieben"><span>${esc(name(c[0]).slice(0, 10))}${c[1] ? ' ·' + (c[1] + 1) : ''}</span></td>`
          : `<td class="empty" data-x="${x}" data-y="${y}"></td>`;
      }
      rows += '</tr>';
    }
    const edit = api.can('technician');
    box.innerHTML = `<details class="grgrid" ${open ? 'open' : ''}><summary>${esc(opts.title || 'Anordnung für RGB-Muster')} – „${esc(group.name)}“ (${group.columns || 0} × ${group.rows || 0})</summary>
      <p class="muted small">Wie die Lampen nebeneinander hängen – danach laufen Lauflichter und Muster.${opts.preview ? ' Die Farben zeigen live, was QLC+ gerade ausgibt.' : ''}
        ${edit ? '<b>Eine Lampe auf eine andere ziehen</b> tauscht die beiden, auf ein leeres Feld verschiebt sie.' : ''}</p>
      ${edit ? `<div class="row"><label>Spalten <input data-g="cols" type="number" min="1" max="1024" value="${group.columns || 1}" class="tiny"></label>
        <label><input type="checkbox" data-g="snake"> Schlangenlinie</label>
        <button type="button" data-g="layout">Anordnen</button>
        <button type="button" data-g="row" title="alle in eine Reihe">eine Reihe</button>
        <button type="button" data-g="room" title="Reihenfolge wie im Bereich „Raum“: von links nach rechts, hintere Lampen in eigener Reihe">wie im Raum</button>
        <button type="button" data-g="addrow" title="eine leere Reihe anhängen (zum Umsortieren)">＋ Reihe</button></div>` : ''}
      <div class="gridwrap"><table class="grtable ${opts.preview ? 'live' : ''}">${rows}</table></div></details>`;
    paint();
  }
  function paint() {
    if (!opts.preview) return;
    for (const td of box.querySelectorAll('.grtable td[data-fid]')) {
      const c = colors.get(`${td.dataset.x}:${td.dataset.y}`);
      if (!c) continue;
      td.style.background = c;
      const n = parseInt(c.slice(1), 16), lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
      td.style.color = lum > 140 ? '#111' : '#eee';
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
    const k = e.target.closest('[data-g]')?.dataset.g; if (!k || !group || e.target.matches('input')) return;
    if (k === 'layout') await send({ columns: Number(box.querySelector('[data-g="cols"]').value) || 1, snake: box.querySelector('[data-g="snake"]').checked });
    if (k === 'row') await send({ columns: Math.max(1, (group.grid || []).length || group.fixtures.length) });
    if (k === 'room') { const r = roomCells(); if (!r) { banner('Nicht alle Lampen der Gruppe haben einen Platz im Raum.', 'bad'); return; } await send(r); }
    if (k === 'addrow') await send({ cells: group.grid || [], columns: group.columns || 1, rows: (group.rows || 1) + 1 });
  });
  box.addEventListener('toggle', (e) => {
    if (!e.target.matches?.('details.grgrid')) return;
    isOpen = e.target.open; localStorage.setItem(OPEN_PREF, isOpen ? 'auf' : 'zu');
    poll();
  }, true);
  // Ziehen im Raster (Maus und Finger)
  box.addEventListener('pointerdown', (e) => {
    const td = e.target.closest('.grtable td[data-fid]'); if (!td || !group || !api.can('technician')) return;
    drag = { td, x: e.clientX, y: e.clientY, moved: false, target: null };
    try { td.setPointerCapture?.(e.pointerId); } catch { /* ohne Zeiger */ }
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true; drag.td.classList.add('gdragging');
    box.querySelectorAll('.grtable td.gtarget').forEach((t) => t.classList.remove('gtarget'));
    drag.td.style.visibility = 'hidden';
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.grtable td[data-x]');
    drag.td.style.visibility = '';
    drag.target = t && t !== drag.td && box.contains(t) ? t : null;
    drag.target?.classList.add('gtarget');
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const { td, target, moved } = drag; drag = null;
    td.classList.remove('gdragging');
    box.querySelectorAll('.grtable td.gtarget').forEach((t) => t.classList.remove('gtarget'));
    if (!moved || !target || !group) return;
    const fx = +td.dataset.x, fy = +td.dataset.y, tx = +target.dataset.x, ty = +target.dataset.y;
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
