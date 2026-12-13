// LightDeck Console – Einrichten › Shows: Zeitleiste mit Spuren (wie der Show-Manager von QLC+).
// Szenen, Abläufe, Muster und Bewegungen starten zu festen Zeiten; QLC+ spielt die Show ab (Konzept 4.1).
import { listTools, sortedFor } from './listsort.js';
// Neue Datei für LightDeck Console (Apache-2.0). API: show.get/create/set, function.start/stop.

const SNAP = 500;   // ms
const fmt = (ms) => { const s = Math.round(ms / 100) / 10; const m = Math.floor(s / 60); return m ? `${m}:${(s % 60).toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)} s`; };

/** @param {{api, $, esc, banner}} ctx */
export function mountShows(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupShow');
  box.innerHTML = `<div class="row">
      <label>Show <select data-sel aria-label="Show"></select></label>
      <button type="button" data-new>＋ Neue Show</button>
      <button type="button" data-sren title="Show umbenennen">✎ Umbenennen</button><button type="button" data-sdup title="Kopie der Show anlegen">⧉ Duplizieren</button><button type="button" data-sdel class="danger" title="Show löschen">🗑 Löschen</button>
      <span class="grow"></span>
      <button type="button" data-play class="primary">▶ Abspielen</button><button type="button" data-stop>■ Stopp</button>
      <b data-time class="showtime">0.0 s</b></div>
    <p class="muted small">Funktionen auf Spuren legen: Spur wählen, unten „＋ Eintrag“. Balken ziehen verschiebt, am rechten Rand ziehen ändert die Länge.
      Gespeichert wird sofort; abgespielt wird von QLC+ (auch über Layout-Knöpfe, Zeitpläne oder Tasten).</p>
    <div class="row"><label>Zoom <select data-zoom><option value="10">weit</option><option value="25" selected>mittel</option><option value="60">nah</option></select></label>
      <span class="grow"></span><button type="button" data-addtrack>＋ Spur</button></div>
    <div class="timeline" data-tl></div>
    <div class="showedit" data-edit></div>`;
  let saving = 0;   // Speichern läuft: kein Neuladen dazwischen (sonst verschwindet ein eben angelegter Eintrag kurz)
  let shows = [], fns = [], show = null, selTrack = 0, selItem = null, saveTimer = null, tick = null, startedAt = 0, startElapsed = 0;
  const pxPerMs = () => Number(box.querySelector('[data-zoom]').value) / 1000;

  async function load(keepId) {
    try {
      fns = await api.call('function.list');
      shows = fns.filter((f) => f.type === 'Show');
      const sel = box.querySelector('[data-sel]');
      const want = keepId ?? (show?.id ?? shows[0]?.id);
      const fresh = shows.some((f) => f.id === want) ? await api.call('show.get', { id: want }) : null;   // erst laden, dann Auswahl umstellen
      sel.innerHTML = sortedFor('shows', shows).map((f) => `<option value="${f.id}" ${f.id === want ? 'selected' : ''}>${esc(f.name)}</option>`).join('') || '<option value="">(noch keine Show)</option>';
      if ((saveTimer || saving) && show && fresh?.id === show.id) return;   // eigene Änderung unterwegs – nicht mit altem Stand überschreiben
      show = fresh;
      if (show && selTrack >= show.tracks.length) selTrack = 0;
      render(); follow();
      for (const b of box.querySelectorAll('[data-sren], [data-sdup], [data-sdel]')) b.disabled = !show;
    } catch (e) { if (e.code !== 'closed') banner('Shows: ' + e.message, 'bad'); }
  }
  function render() {
    const tl = box.querySelector('[data-tl]');
    if (!show) { tl.innerHTML = '<p class="muted">Noch keine Show – „＋ Neue Show“.</p>'; box.querySelector('[data-edit]').innerHTML = ''; return; }
    const px = pxPerMs();
    const len = Math.max(60000, show.duration + 20000);
    const marks = [];
    const step = px * 1000 >= 40 ? 5000 : 10000;
    for (let t = 0; t <= len; t += step) marks.push(`<span style="left:${t * px}px">${fmt(t)}</span>`);
    tl.innerHTML = `<div class="tlinner" style="width:${len * px + 140}px">
      <div class="tlscale"><span class="tlhead"></span><div class="tlmarks">${marks.join('')}</div></div>
      ${show.tracks.map((t, ti) => `<div class="tltrack ${ti === selTrack ? 'sel' : ''} ${t.mute ? 'mute' : ''}" data-t="${ti}">
        <span class="tlhead">${esc(t.name)}${t.mute ? ' 🔇' : ''}</span>
        <div class="tllane">${t.items.map((it, ii) => `<div class="tlitem ${it.type} ${selItem && selItem[0] === ti && selItem[1] === ii ? 'sel' : ''}" data-i="${ii}"
          style="left:${it.start * px}px;width:${Math.max(8, it.duration * px)}px" title="${esc(it.name)} · ${fmt(it.start)} – ${fmt(it.start + it.duration)}">
          <span>${esc(it.name)}</span><i class="tlgrip"></i></div>`).join('')}</div></div>`).join('')}
      <div class="tlplay" data-playhead hidden></div></div>`;
    renderEdit();
  }
  function renderEdit() {
    const ed = box.querySelector('[data-edit]');
    const t = show.tracks[selTrack]; if (!t) { ed.innerHTML = ''; return; }
    const it = selItem && selItem[0] === selTrack ? t.items[selItem[1]] : null;
    const usable = fns.filter((f) => f.type !== 'Show' || f.id !== show.id);
    ed.innerHTML = `<div class="row"><b>Spur</b> <input data-tname value="${esc(t.name)}" maxlength="60" aria-label="Name der Spur">
        <label><input type="checkbox" data-tmute ${t.mute ? 'checked' : ''}> stumm</label>
        <button type="button" data-tup title="Spur nach oben">▲</button><button type="button" data-tdown title="Spur nach unten">▼</button>
        <span class="grow"></span><button type="button" data-additem class="primary">＋ Eintrag</button>
        <button type="button" data-tdel class="danger" ${show.tracks.length < 2 ? 'disabled' : ''}>Spur löschen</button></div>
      ${it ? `<div class="row"><b>Eintrag</b>
        <select data-ifn aria-label="Funktion">${usable.map((f) => `<option value="${f.id}" ${f.id === it.function ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
        <label>Start (s) <input data-istart type="number" min="0" step="0.5" value="${it.start / 1000}" class="tiny"></label>
        <label>Dauer (s) <input data-idur type="number" min="0.5" step="0.5" value="${it.duration / 1000}" class="tiny"></label>
        <span class="grow"></span><button type="button" data-idel class="danger">Eintrag löschen</button></div>` : '<p class="muted small">Einen Balken antippen, um ihn zu bearbeiten.</p>'}`;
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      saving++;
      try {
        const r = await api.call('show.set', { id: show.id, tracks: show.tracks.map((t) => ({ name: t.name, mute: t.mute, items: t.items.map((i) => ({ function: i.function, start: i.start, duration: i.duration })) })) });
        show = r; render();
      } catch (e) { banner(e.message, 'bad'); load(show.id); }
      finally { saving--; }
    }, 300);
  }

  // ---------- Abspielen: QLC+ spielt, die Oberfläche zeigt die Position (Uhr + Abgleich über show.get)
  function follow() {
    clearInterval(tick);
    const head = box.querySelector('[data-playhead]'), time = box.querySelector('[data-time]');
    if (!show?.running) { if (head) head.hidden = true; time.textContent = fmt(0); return; }
    startedAt = performance.now(); startElapsed = show.elapsed;
    let n = 0;
    tick = setInterval(async () => {
      if (box.closest('.sub')?.hidden) { clearInterval(tick); return; }
      if (++n % 10 === 0) {
        const g = await api.call('show.get', { id: show.id }).catch(() => null);
        if (!g?.running) { show.running = false; follow(); return; }
        startedAt = performance.now(); startElapsed = g.elapsed;
      }
      const ms = startElapsed + performance.now() - startedAt;
      time.textContent = fmt(ms);
      const h = box.querySelector('[data-playhead]'); if (h) { h.hidden = false; h.style.left = (box.querySelector('.tlmarks')?.offsetLeft ?? 140) + ms * pxPerMs() + 'px'; }
    }, 100);
  }
  api.on('function.state', (d) => { if (show && d.id === show.id) { show.running = d.running; show.elapsed = 0; follow(); } });

  // ---------- Bedienung
  box.querySelector('[data-sel]').addEventListener('change', (e) => { selItem = null; selTrack = 0; load(Number(e.target.value)); });
  box.querySelector('[data-zoom]').addEventListener('change', render);
  box.addEventListener('click', async (e) => {
    const t = e.target;
    try {
      if (t.matches('[data-new]')) {
        const name = prompt('Name der neuen Show:', 'Show ' + (shows.length + 1)); if (!name) return;
        const s = await api.call('show.create', { name: name.trim() }); selTrack = 0; selItem = null; await load(s.id); return;
      }
      if (!show) return;
      // immer die Show, die in der Auswahl steht (nach Duplizieren zeigt sie die Kopie schon, bevor deren Daten geladen sind)
      const curId = Number(box.querySelector('[data-sel]').value) || show.id;
      const nm = fns.find((f) => f.id === curId)?.name || 'Show';
      if (t.matches('[data-sren]')) {
        const n = prompt('Neuer Name der Show:', nm); if (!n?.trim() || n.trim() === nm) return;
        await api.call('function.rename', { id: curId, name: n.trim() }); await load(curId); return;
      }
      if (t.matches('[data-sdup]')) { const c = await api.call('function.duplicate', { id: curId }); selTrack = 0; selItem = null; await load(c.id); return; }
      if (t.matches('[data-sdel]')) {
        if (!confirm(`Show „${nm}“ löschen? (Rückgängig über ☰)`)) return;
        const id = curId; show = null; selTrack = 0; selItem = null;
        await api.call('function.delete', { id }); await load(); return;
      }
      if (t.matches('[data-play]')) { await api.call('function.start', { id: show.id }); return; }
      if (t.matches('[data-stop]')) { await api.call('function.stop', { id: show.id }); return; }
      if (t.matches('[data-addtrack]')) { show.tracks.push({ name: `Spur ${show.tracks.length + 1}`, mute: false, items: [] }); selTrack = show.tracks.length - 1; selItem = null; render(); save(); return; }
      const tr = show.tracks[selTrack];
      if (t.matches('[data-additem]')) {
        const end = tr.items.reduce((m, i) => Math.max(m, i.start + i.duration), 0);
        const first = fns.find((f) => f.type === 'Scene') || fns.find((f) => f.id !== show.id);
        if (!first) { banner('Erst eine Szene oder andere Funktion anlegen.', 'bad'); return; }
        tr.items.push({ function: first.id, name: first.name, type: first.type, start: end, duration: 5000 });
        selItem = [selTrack, tr.items.length - 1]; render(); save(); return;
      }
      if (t.matches('[data-idel]') && selItem) { tr.items.splice(selItem[1], 1); selItem = null; render(); save(); return; }
      if (t.matches('[data-tdel]')) { if (!confirm(`Spur „${tr.name}“ mit ${tr.items.length} Einträgen löschen?`)) return; show.tracks.splice(selTrack, 1); selTrack = 0; selItem = null; render(); save(); return; }
      if (t.matches('[data-tup], [data-tdown]')) {
        const j = selTrack + (t.matches('[data-tup]') ? -1 : 1); if (j < 0 || j >= show.tracks.length) return;
        [show.tracks[selTrack], show.tracks[j]] = [show.tracks[j], show.tracks[selTrack]]; selTrack = j; selItem = null; render(); save(); return;
      }
      const row = t.closest('.tltrack');
      if (row && !t.closest('.tlitem')) { selTrack = Number(row.dataset.t); selItem = null; render(); }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('change', (e) => {
    const t = e.target; if (!show) return;
    const tr = show.tracks[selTrack]; const it = selItem ? tr?.items[selItem[1]] : null;
    if (t.matches('[data-tname]')) tr.name = t.value.trim() || tr.name;
    else if (t.matches('[data-tmute]')) tr.mute = t.checked;
    else if (t.matches('[data-ifn]') && it) { const f = fns.find((x) => x.id === Number(t.value)); Object.assign(it, { function: f.id, name: f.name, type: f.type }); }
    else if (t.matches('[data-istart]') && it) it.start = Math.max(0, Math.round(Number(t.value) * 1000));
    else if (t.matches('[data-idur]') && it) it.duration = Math.max(SNAP, Math.round(Number(t.value) * 1000));
    else return;
    render(); save();
  });
  // Ziehen: verschieben bzw. Länge (rechter Rand), auf 0,5 s eingerastet
  let drag = null;
  box.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.tlitem'); if (!el || !show) return;
    const ti = Number(el.closest('.tltrack').dataset.t), ii = Number(el.dataset.i);
    selTrack = ti; selItem = [ti, ii];
    const it = show.tracks[ti].items[ii];
    const resize = e.target.classList.contains('tlgrip');
    for (const x of box.querySelectorAll('.tlitem.sel, .tltrack.sel')) x.classList.remove('sel');
    el.classList.add('sel'); el.closest('.tltrack').classList.add('sel'); renderEdit();
    const begin = (x) => {
      drag = { it, el, x, start: it.start, dur: it.duration, resize, moved: false, touch: e.pointerType === 'touch' };
      try { el.setPointerCapture?.(e.pointerId); } catch { /* z. B. ohne aktiven Zeiger */ }
    };
    // Touch: antippen wählt, wischen scrollt, erst kurzes Halten (0,3 s) verschiebt
    if (e.pointerType === 'touch') {
      disarm();
      armed = { x: e.clientX, y: e.clientY, el, timer: setTimeout(() => { const a = armed; armed = null; if (!a) return; navigator.vibrate?.(15); a.el.classList.add('held'); begin(a.x); }, 300) };
      return;
    }
    begin(e.clientX);
    e.preventDefault();
  });
  let armed = null;
  const disarm = () => { if (armed) { clearTimeout(armed.timer); armed = null; } };
  box.addEventListener('pointermove', (e) => { if (armed && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 10) disarm(); });
  window.addEventListener('pointerup', disarm);
  box.addEventListener('touchmove', (e) => { if (drag?.touch && e.cancelable) e.preventDefault(); }, { passive: false });
  box.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const d = Math.round((e.clientX - drag.x) / pxPerMs() / SNAP) * SNAP;
    if (d !== 0) drag.moved = true;
    if (drag.resize) drag.it.duration = Math.max(SNAP, drag.dur + d); else drag.it.start = Math.max(0, drag.start + d);
    drag.el.style.left = drag.it.start * pxPerMs() + 'px'; drag.el.style.width = Math.max(8, drag.it.duration * pxPerMs()) + 'px';
  });
  const end = () => { if (!drag) return; const m = drag.moved; drag.el.classList.remove('held'); drag = null; render(); if (m) save(); };
  // abgebrochen (Browser scrollt doch): zurücksetzen statt verschoben speichern
  const cancel = () => { disarm(); if (!drag) return; drag.it.start = drag.start; drag.it.duration = drag.dur; drag.el.classList.remove('held'); drag = null; render(); };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', cancel);

  api.on('function.list', () => { if (!box.closest('.sub')?.hidden && !saveTimer && !saving) load(); });
  return {
    show: () => load(),
    /** aus „Alle Funktionen“: diese Show öffnen */
    select(id) { selTrack = 0; selItem = null; show = { id }; },
  };
}
