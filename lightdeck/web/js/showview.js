// LightDeck Console – Show-Ansicht (Abspielen, Stufe S3): große Zeit, Abspielen/Pause/Stopp, Fortschritt mit Markern (antippen
// springt), Marker-Knöpfe zum Springen („Refrain ▶“ für die Live-Band), „Jetzt läuft“ und „Als Nächstes“ mit Countdown, Notizen.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-SHOWS.md, S3.
// Drei Formen: „full“ (Bereich „Ablauf“, Umschalter „Liste | Lied | Show“), „compact“ (Layout-Element „Show“) und „inline“
// (laufender Show-Schritt in der Ablauf-Liste). Alles läuft über den Server (show.play/pause/stop/seek/marker,
// lightdeck/server/ldcapi_showplay.cpp); den Zustand meldet das Ereignis show.state an alle Geräte – so bleiben sie gleich, auch wenn
// Tasten/Numpad/MIDI die Show steuern. Zwischen zwei Meldungen rechnet die Anzeige die Zeit selbst weiter.
import { t } from './i18n.js';
import { fnOptions } from './fnselect.js';
import { fnNote, notesShown, onFnNotes } from './notes.js';

const PREF = 'ldc.showview.id';
// Symbole als SVG: ⏸/⏮/⏭ fehlen in den Schriften vieler Geräte (z. B. Raspberry Pi)
const svg = (d) => `<svg class="ic" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const ICON_PAUSE = svg('M3 2h3.5v12H3zM9.5 2H13v12H9.5z');
const ICON_PLAY = svg('M3 1.5l11 6.5-11 6.5z');
const ICON_STOP = svg('M3 3h10v10H3z');
const ICON_PREV = svg('M3 2h2v12H3zM14 2v12L6 8z');
const ICON_NEXT = svg('M11 2h2v12h-2zM2 2v12l8-6z');
/** Zeit als m:ss (ab einer Stunde h:mm:ss) */
export function clock(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}

/** @param {{api, st, esc, banner, canOperate, askLogin}} ctx */
export function mountShowView(ctx) {
  const { api, st, esc, banner } = ctx;
  const states = new Map();   // Show-ID → letzter show.state (+ at: Empfangszeit)
  const loading = new Set();
  let wanted = Number(localStorage.getItem(PREF)) || null;
  const shows = () => (st.fnList || []).filter((f) => f.type === 'Show');
  const nameOf = (id) => shows().find((f) => f.id === id)?.name || states.get(id)?.name || t('Show');

  function put(d) {
    if (!d || !Number.isInteger(d.id)) return null;
    const s = { ...d, at: performance.now() };
    states.set(d.id, s);
    return s;
  }
  /** Position jetzt (zwischen den Meldungen weitergerechnet) */
  const pos = (s) => (s?.running && !s.paused ? Math.min(s.elapsed + (performance.now() - s.at), Math.max(s.elapsed, s.duration || 0)) : (s?.elapsed || 0));
  /** aktueller Marker (Index), aus der weitergerechneten Zeit */
  function curMarker(s) {
    if (!s?.running) return -1;
    const p = pos(s); let i = -1;
    (s.markers || []).forEach((m, k) => { if (m.time <= p + 30) i = k; });
    return i;
  }
  /** welche Show zeigt die große Ansicht */
  function fullId() {
    const list = shows();
    if (wanted && list.some((f) => f.id === wanted)) return wanted;
    return list[0]?.id ?? null;
  }
  async function ensure(id) {
    if (!Number.isInteger(id) || states.has(id) || loading.has(id)) return;
    loading.add(id);
    try { put(await api.call('show.state', { id })); renderAll(); } catch { /* gelöscht oder ältere Fassung */ } finally { loading.delete(id); }
  }

  // ---------------------------------------------------------------- HTML
  const markerBtns = (s, cls = '') => {
    const cur = curMarker(s);
    return (s.markers || []).map((m, i) => `<button type="button" class="shvmk ${cls} ${i === cur ? 'cur' : ''}" data-shmk="${esc(m.id)}" style="--mk:${esc(m.color || '#e8a33d')}"
      title="${esc(t('Zu „{name}“ springen ({time})', { name: m.name || '◆', time: clock(m.time) }))}" ${i === cur ? 'aria-current="true"' : ''}><span>${esc(m.name || '◆')}</span> ▶</button>`).join('');
  };
  const bar = (s) => {
    const d = s.duration || 0;
    return `<div class="shvbar" data-shbar role="slider" tabindex="-1" aria-label="${t('Position – antippen springt dorthin')}" aria-valuemin="0" aria-valuemax="${Math.round(d / 1000)}" aria-valuenow="${Math.round(pos(s) / 1000)}">
      <span class="shvtrack"><i data-shfill style="width:${d ? Math.min(100, (pos(s) / d) * 100) : 0}%"></i></span>
      ${d ? (s.markers || []).map((m) => `<span class="shvtick" style="left:${Math.min(100, (m.time / d) * 100)}%;--mk:${esc(m.color || '#e8a33d')}" title="${esc(m.name)}"></span>`).join('') : ''}</div>`;
  };
  const playBtn = (s, big) => {
    const playing = s.running && !s.paused;
    const lbl = playing ? t('Pause') : s.paused ? t('Fortsetzen') : t('Abspielen');
    return `<button type="button" class="shvplay go ${playing ? 'playing' : ''}" data-sh="play" aria-label="${lbl}" title="${lbl} (${t('Leertaste')})">${playing ? ICON_PAUSE : ICON_PLAY}${big ? `<span class="lbl"> ${lbl}</span>` : ''}</button>`;
  };
  const status = (s) => (s.running ? (s.paused ? t('angehalten') : t('läuft')) : t('gestoppt'));
  const nextHtml = (s) => {
    const n = s.running ? s.next : null;
    if (!n) return `<b>–</b>`;
    const name = n.kind === 'end' ? t('Ende der Show') : n.kind === 'marker' ? '◆ ' + (n.name || t('Marker')) : n.name || t('(leer)');
    return `<b>${esc(name)}</b><span class="shvin" data-shin="${n.at}">${esc(t('in {time}', { time: clock(n.at - pos(s)) }))}</span>`;
  };
  function notesHtml(s, on) {
    if (!on) return '';
    const out = [];
    const sn = s.note || fnNote(s.id);
    if (sn) out.push(`<div class="nt-fn"><small class="muted" translate="no">${esc(nameOf(s.id))}:</small> <span class="nt-text">${esc(sn)}</span></div>`);
    for (const c of s.running ? s.current || [] : []) {
      const n = c.note || fnNote(c.function);
      if (n) out.push(`<div class="nt-fn"><small class="muted" translate="no">${esc(c.name)}:</small> <span class="nt-text">${esc(n)}</span></div>`);
    }
    return out.join('');
  }
  const nowList = (s) => (s.running && (s.current || []).length
    ? `<ul class="shvnowlist">${s.current.map((c) => `<li><span><small>${esc(c.track || '')}</small> · <b>${esc(c.name || t('(leer)'))}</b></span><small class="shvrem" data-shrem="${c.end}">${esc(t('noch {time}', { time: clock(c.end - pos(s)) }))}</small></li>`).join('')}</ul>`
    : `<p class="muted small">${s.running ? t('gerade nichts (Pause zwischen den Einträgen)') : t('noch nicht gestartet')}</p>`);

  function html(kind, id, notes) {
    const s = states.get(id);
    if (kind === 'full') {
      const list = shows();
      const sel = `<select data-shsel aria-label="${t('Show wählen')}">${fnOptions(list, { selected: id, none: t('(keine Show im Projekt)') })}</select>`;
      if (!list.length) return `<div class="shvhead">${sel}</div><p class="muted shvempty">${t('Noch keine Shows – unter Einrichten › Shows eine Zeitleiste anlegen (mit Musik, Markern und Szenen).')}</p>`;
      if (!s) return `<div class="shvhead">${sel}</div><p class="muted shvempty">…</p>`;
      const nh = notesHtml(s, notes);
      return `<div class="shvhead">${sel}<span class="shvstat ${s.running ? (s.paused ? 'paused' : 'on') : ''}">${status(s)}</span></div>
        <div class="shvtime"><b data-shtime>${clock(pos(s))}</b><span class="shvrest"><span data-shrest>−${clock((s.duration || 0) - pos(s))}</span><small> / ${clock(s.duration)}</small></span></div>
        ${bar(s)}
        <div class="shvctl">
          <button type="button" data-sh="prev" aria-label="${t('voriger Marker')}" title="${t('voriger Marker')} (←)" ${(s.markers || []).length ? '' : 'disabled'}>${ICON_PREV}<span class="lbl"> ${t('Marker')}</span></button>
          ${playBtn(s, true)}
          <button type="button" data-sh="stop" aria-label="${t('Stopp')}" title="${t('Stopp')}" ${s.running ? '' : 'disabled'}>${ICON_STOP}<span class="lbl"> ${t('Stopp')}</span></button>
          <button type="button" data-sh="next" aria-label="${t('nächster Marker')}" title="${t('nächster Marker')} (→)" ${(s.markers || []).length ? '' : 'disabled'}><span class="lbl">${t('Marker')} </span>${ICON_NEXT}</button>
        </div>
        ${(s.markers || []).length ? `<div class="shvmarks" role="group" aria-label="${t('Marker – antippen springt dorthin')}">${markerBtns(s)}</div>` : `<p class="muted small">${t('Diese Show hat keine Marker – im Show-Editor mit „◆ Marker“ setzen, dann kann man hier springen.')}</p>`}
        <div class="shvcols">
          <div class="shvcard shvnow"><span class="lbl">${t('Jetzt läuft')}</span>${nowList(s)}</div>
          <div class="shvcard shvnext"><span class="lbl">${t('Als Nächstes')}</span>${nextHtml(s)}</div>
        </div>
        ${nh ? `<div class="shvnotes notesblk">${nh}</div>` : ''}`;
    }
    if (!s) return `<span class="muted small">…</span>`;
    if (kind === 'inline') {
      return `<div class="shvline">${playBtn(s, false)}<span class="shvt"><b data-shtime>${clock(pos(s))}</b> <small>/ ${clock(s.duration)}</small></span>${bar(s)}</div>
        ${(s.markers || []).length ? `<div class="shvmarks small">${markerBtns(s)}</div>` : ''}`;
    }
    // compact (Layout-Element)
    const nh = notesHtml(s, notes);
    const n = s.running ? s.next : null;
    return `<div class="shvchead"><b class="shvname">${esc(nameOf(id))}</b><span class="shvt"><b data-shtime>${clock(pos(s))}</b> <small data-shrest>−${clock((s.duration || 0) - pos(s))}</small></span></div>
      ${bar(s)}
      <div class="shvline">${playBtn(s, false)}<button type="button" data-sh="stop" aria-label="${t('Stopp')}" title="${t('Stopp')}" ${s.running ? '' : 'disabled'}>${ICON_STOP}</button><span class="grow"></span>
        <button type="button" data-sh="next" aria-label="${t('nächster Marker')}" title="${t('nächster Marker')}" ${(s.markers || []).length ? '' : 'disabled'}>${ICON_NEXT}</button></div>
      <div class="shvcnext">${n ? `${esc(t('als Nächstes'))}: ${nextHtml(s)}` : esc(status(s))}</div>
      ${(s.markers || []).length ? `<div class="shvmarks compact">${markerBtns(s)}</div>` : ''}
      ${nh ? `<div class="shvnotes notesblk compact">${nh}</div>` : ''}`;
  }

  // ---------------------------------------------------------------- Zeichnen
  function hostId(el) {
    if (el.dataset.showview === 'full') return fullId();
    const id = Number(el.dataset.show);
    return Number.isInteger(id) && el.dataset.show !== '' ? id : null;
  }
  const notesOn = (el) => (el.dataset.showview === 'full' ? notesShown('cue') : el.dataset.shnotes === '1');
  function render(el) {
    const kind = el.dataset.showview, id = hostId(el);
    if (id !== null) ensure(id);
    const s = id !== null ? states.get(id) : null;
    const notes = notesOn(el);
    const sig = JSON.stringify([kind, id, s && { ...s, at: 0, elapsed: 0, next: s.next && { ...s.next, in: 0 }, current: (s.current || []).map((c) => [c.track, c.name, c.end, c.note]) },
      curMarker(s), notes ? notesHtml(s || { id }, true) : '', kind === 'full' ? shows().map((f) => [f.id, f.name, f.path]) : 0]);
    if (el._sig === sig) { tickEl(el); return; }
    el._sig = sig;
    const focusSel = kind === 'full' && el.contains(document.activeElement) && document.activeElement.matches('[data-shsel]');
    el.innerHTML = html(kind, id, notes);
    if (focusSel) el.querySelector('[data-shsel]')?.focus();
    el.classList.toggle('running', !!s?.running);
    el.closest('.widget')?.classList.toggle('on', !!s?.running);   /* Layout-Element leuchtet, solange die Show läuft */
    const cur = el.querySelector('.shvmk.cur');
    if (cur && kind !== 'full') cur.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  /** nur Zeiten und Balken nachführen (kein Neuzeichnen) */
  function tickEl(el) {
    const id = hostId(el), s = id !== null ? states.get(id) : null; if (!s) return;
    const p = pos(s);
    for (const x of el.querySelectorAll('[data-shtime]')) x.textContent = clock(p);
    for (const x of el.querySelectorAll('[data-shrest]')) x.textContent = '−' + clock((s.duration || 0) - p);
    for (const x of el.querySelectorAll('[data-shfill]')) x.style.width = (s.duration ? Math.min(100, (p / s.duration) * 100) : 0) + '%';
    for (const x of el.querySelectorAll('[data-shrem]')) x.textContent = t('noch {time}', { time: clock(Number(x.dataset.shrem) - p) });
    for (const x of el.querySelectorAll('[data-shin]')) x.textContent = t('in {time}', { time: clock(Number(x.dataset.shin) - p) });
    el.querySelector('[data-shbar]')?.setAttribute('aria-valuenow', String(Math.round(p / 1000)));
  }
  const listeners = new Set();
  function renderAll() {
    for (const el of document.querySelectorAll('[data-showview]')) render(el);
    for (const fn of listeners) { try { fn(); } catch (e) { console.error(e); } }
  }
  // Zeit weiterzählen, solange eine Show läuft (Marker-Wechsel zeichnet render() neu)
  setInterval(() => {
    if (document.hidden || ![...states.values()].some((s) => s.running && !s.paused)) return;
    for (const el of document.querySelectorAll('[data-showview]')) if (el.offsetParent !== null) render(el);
  }, 200);

  // ---------------------------------------------------------------- Bedienen
  async function call(method, params) {
    if (!ctx.canOperate()) { ctx.askLogin(); return null; }
    try {
      const r = await api.call(method, params);
      if (r && typeof r === 'object' && Number.isInteger(r.id)) { put(r); renderAll(); }
      return r;
    } catch (e) { banner(t('Show: {error}', { error: e.message }), 'bad'); return null; }
  }
  function playPause(id) {
    const s = states.get(id);
    return s?.running && !s.paused ? call('show.pause', { id }) : call('show.play', { id });
  }
  /** Tipp/Klick in einer Show-Ansicht; true = behandelt. ev (optional) liefert die Stelle im Fortschrittsbalken */
  function act(target, ev) {
    const host = target.closest?.('[data-showview]'); if (!host) return false;
    const id = hostId(host); if (id === null) return false;
    const barEl = target.closest('[data-shbar]');
    if (barEl) {
      const s = states.get(id); if (!s?.duration || !ev || !Number.isFinite(ev.clientX)) return true;
      const r = barEl.getBoundingClientRect();
      const to = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * s.duration);
      if (s.running) call('show.seek', { id, to }); else call('show.play', { id, from: to });
      return true;
    }
    const b = target.closest('button'); if (!b || b.disabled) return !!target.closest('.shvmarks, .shvline, .shvctl');
    if (b.dataset.shmk !== undefined) { call('show.marker', { id, marker: b.dataset.shmk }); return true; }
    const a = b.dataset.sh;
    if (a === 'play') { playPause(id); return true; }
    if (a === 'stop') { call('show.stop', { id }); return true; }
    if (a === 'prev' || a === 'next') { call('show.marker', { id, [a]: true }); return true; }
    return false;
  }
  document.addEventListener('change', (e) => {
    if (!e.target.matches?.('[data-showview="full"] [data-shsel]')) return;
    wanted = Number(e.target.value) || null; if (wanted) localStorage.setItem(PREF, String(wanted));
    renderAll();
  });

  api.on('show.state', (d) => {
    const prev = states.get(d.id);
    put(d);
    // große Ansicht: startet eine andere Show, während die gewählte steht, folgt sie ihr (alle Geräte zeigen dasselbe)
    const cur = fullId();
    if (d.running && !prev?.running && cur !== d.id && !states.get(cur)?.running && shows().some((f) => f.id === d.id)) wanted = d.id;
    renderAll();
  });
  api.on('function.state', (d) => { if (states.has(d.id) && !d.running && states.get(d.id).running) { states.delete(d.id); ensure(d.id); } });
  api.on('function.list', () => setTimeout(renderAll, 400));   /* st.fnList kommt etwas später */
  api.on('hello', () => { states.clear(); renderAll(); });
  onFnNotes(() => renderAll());

  return {
    act, render, renderAll, call,
    /** große Ansicht: Tasten (Leertaste = Abspielen/Pause, ←/→ = voriger/nächster Marker); true = behandelt */
    key(e) {
      const id = fullId(); if (id === null) return false;
      if (e.key === ' ') { if (!e.repeat) playPause(id); return true; }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { call('show.marker', { id, prev: true }); return true; }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { call('show.marker', { id, next: true }); return true; }
      return false;
    },
    state: (id) => states.get(id) || null,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    /** Markup-Hülle: kind 'compact' (Layout-Element) oder 'inline' (Ablauf-Liste) für Show-ID id */
    host: (kind, id, notes) => (ensure(id), `<div class="showview ${kind}" data-showview="${kind}" data-show="${Number.isInteger(id) ? id : ''}" ${notes ? 'data-shnotes="1"' : ''}>${html(kind, id, notes)}</div>`),
  };
}
