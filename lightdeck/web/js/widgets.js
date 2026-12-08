// LightDeck Console – weitere Elemente für Layouts (wie in der Virtuellen Konsole von QLC+):
//   Solo-Gruppe (nur eine Funktion gleichzeitig), XY-Feld (Pan/Tilt), RGB-Muster (Animation), Ablauf (Cue-Liste), Uhr,
//   Tempo (Tippen/BPM wie „Geschwindigkeit“).
// Neue Datei für LightDeck Console (Apache-2.0). Alles geht über die API v2 an QLC+ (Konzept 4.1).
// Die Layouts selbst normalisiert sim/layouts.js (DMX Simulator, unverändert) – es kennt diese Arten nicht. Deshalb werden sie
// hier vorher herausgenommen, geprüft und an derselben Stelle wieder eingesetzt (normLayouts).

export const WIDGET_TYPES = {
  solo: { label: 'Solo-Gruppe', hint: 'mehrere Szenen – immer nur eine an (wie ein Solo-Rahmen)', size: 'w' },
  xy: { label: 'XY-Feld', hint: 'Moving Heads mit dem Finger ausrichten (Pan/Tilt)', size: 'b' },
  matrix: { label: 'RGB-Muster', hint: 'Muster, Farbe und Helligkeit live (Animation)', size: 'b' },
  cue: { label: 'Ablauf', hint: 'Cue-Liste mit Weiter/Zurück im Pult', size: 'b' },
  clock: { label: 'Uhr', hint: 'Uhrzeit, Stoppuhr oder Countdown', size: 'w' },
  tempo: { label: 'Tempo', hint: 'im Takt tippen – Abläufe, Lauflichter und Muster laufen mit (BPM)', size: 'w' },
};
const TEMPO_TYPES = ['chaser', 'sequence', 'matrix', 'efx'];
const SIZE_OK = ['s', 'w', 't', 'b'];
const COLORS = ['#ff0000', '#ff7a00', '#ffd400', '#00d000', '#00e5ff', '#0040ff', '#8a2be2', '#ff00c8', '#ffc985', '#ffffff'];
let seq = 0;
const uid = () => 'wd' + Date.now().toString(36) + (seq++).toString(36);

export const isWidget = (it) => !!it && Object.prototype.hasOwnProperty.call(WIDGET_TYPES, it.type);

/** ein Element prüfen und bereinigen (null = verwerfen) */
export function normalizeWidget(it) {
  if (!isWidget(it)) return null;
  const ids = (a) => (Array.isArray(a) ? a.map(String).slice(0, 64) : []);
  const base = { id: String(it.id || uid()), type: it.type, label: String(it.label || '').slice(0, 40), size: SIZE_OK.includes(it.size) ? it.size : WIDGET_TYPES[it.type].size };
  if (it.type === 'solo') return { ...base, fns: ids(it.fns) };
  if (it.type === 'xy') return { ...base, fixtures: ids(it.fixtures), groups: ids(it.groups) };
  if (it.type === 'matrix' || it.type === 'cue') return { ...base, fn: String(it.fn || '') };
  if (it.type === 'tempo') return { ...base, fns: ids(it.fns), bpm: Math.round(Math.max(1, Math.min(1200, Number(it.bpm) || 120)) * 10) / 10 };
  if (it.type === 'clock') return { ...base, mode: ['time', 'stopwatch', 'countdown'].includes(it.mode) ? it.mode : 'time', minutes: Math.max(1, Math.min(600, Number(it.minutes) || 5)) };
  return null;
}

/** Layouts normalisieren: eigene Elemente behalten, den Rest wie bisher über sim/layouts.js */
export function normLayouts(list, simNormalize) {
  const kept = new Map();   // Platzhalter-ID → Element
  const copy = (Array.isArray(list) ? list : []).map((l) => ({
    ...l,
    pages: (Array.isArray(l?.pages) ? l.pages : []).map((p) => ({
      ...p,
      items: (Array.isArray(p?.items) ? p.items : []).map((it) => {
        const w = normalizeWidget(it);
        if (!w) return it;
        const ph = 'wdph' + kept.size;
        kept.set(ph, w);
        return { id: ph, type: 'label', text: ph };
      }),
    })),
  }));
  const out = simNormalize(copy);
  for (const l of out) for (const p of l.pages) p.items = p.items.map((it) => (it.type === 'label' && kept.has(it.text) ? kept.get(it.text) : it));
  return out;
}

/**
 * @param {{api, st, $, esc, banner, canOperate, askLogin, fnById, saveLayouts, buildPads, curPage, moveItem, wake}} ctx
 */
export function mountWidgets(ctx) {
  const { api, st, $, esc, banner } = ctx;
  const matrixCache = new Map();    // QLC-ID → matrix.get
  const cueCache = new Map();       // QLC-ID → cue.get
  let algorithms = null;
  const clocks = new Map();         // Element-ID → { start, acc, running }
  const xyPos = new Map();          // Element-ID → { x, y }
  let xyDrag = null, xySend = { last: 0, timer: null };
  let edit = null;
  const taps = new Map();           // Element-ID → Zeitpunkte der letzten Taps

  const fn = (id) => ctx.fnById(id);
  const title = (it, f) => esc(it.label || f?.name || WIDGET_TYPES[it.type].label);
  const fmt = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0'); };

  // ------------------------------------------------------------ Darstellung
  function html(it) {
    const head = (kind, name, extra = '') => `<span class="top"><span class="kind">${kind}</span>${extra}</span><b>${name}</b>`;
    if (it.type === 'solo') {
      const btns = it.fns.map((id) => { const f = fn(id); return f ? `<button class="wbtn" data-solo="${esc(id)}">${esc(f.name)}</button>` : ''; }).join('');
      return `<div class="pad widget solo ${it.size}" data-item="${it.id}">${head('Solo-Gruppe', esc(it.label || 'nur eine gleichzeitig'))}
        <div class="wbtns">${btns || '<span class="muted small">Keine Szenen gewählt (✎ Bearbeiten)</span>'}</div></div>`;
    }
    if (it.type === 'xy') {
      const p = xyPos.get(it.id) || { x: 0.5, y: 0.5 };
      return `<div class="pad widget xy ${it.size}" data-item="${it.id}">${head('XY-Feld', title(it), '<button class="wmini" data-xyrel title="Freigeben">frei</button>')}
        <div class="xyarea"><span class="xycross"></span><span class="xydot" style="left:${p.x * 100}%;top:${p.y * 100}%"></span></div></div>`;
    }
    if (it.type === 'matrix') {
      const f = fn(it.fn);
      return `<div class="pad widget wmatrix ${it.size}" data-item="${it.id}" data-qid="${f?.qlcFid ?? ''}">${head('RGB-Muster', title(it, f), '<span class="state"></span>')}
        <div class="wrow"><button class="wbtn" data-mxplay>▶</button><select data-mxalgo aria-label="Muster"></select></div>
        <div class="wcolors">${COLORS.map((c) => `<button class="wsw" data-mxcolor="${c}" style="--c:${c}" title="${c}"></button>`).join('')}</div>
        <label class="wlevel">Hell <input type="range" min="0" max="100" data-mxlevel></label></div>`;
    }
    if (it.type === 'cue') {
      const f = fn(it.fn);
      return `<div class="pad widget wcue ${it.size}" data-item="${it.id}" data-qid="${f?.qlcFid ?? ''}">${head('Ablauf', title(it, f))}
        <div class="wcuenow">–</div><div class="wcuenext muted small"></div>
        <div class="wrow"><button class="wbtn" data-cue="back">◀</button><button class="wbtn go" data-cue="go">Weiter ▶</button><button class="wbtn" data-cue="stop">■</button></div></div>`;
    }
    if (it.type === 'tempo') {
      const names = it.fns.map((id) => fn(id)?.name).filter(Boolean);
      return `<div class="pad widget wtempo ${it.size}" data-item="${it.id}">${head('Tempo', esc(it.label || (names.length ? names.join(', ') : 'nichts verknüpft (✎)')))}
        <div class="wbpm"><span data-bpm>${it.bpm}</span> <small>BPM</small></div>
        <div class="wrow"><button class="wbtn" data-tempo="half" title="halb so schnell">½</button><button class="wbtn" data-tempo="-" title="langsamer">−</button>
          <button class="wbtn go wtap" data-tempo="tap">Tippen</button>
          <button class="wbtn" data-tempo="+" title="schneller">+</button><button class="wbtn" data-tempo="double" title="doppelt so schnell">×2</button></div></div>`;
    }
    if (it.type === 'clock') {
      const name = { time: 'Uhr', stopwatch: 'Stoppuhr', countdown: 'Countdown' }[it.mode];
      const ctl = it.mode === 'time' ? '' : '<div class="wrow"><button class="wbtn" data-clk="toggle">▶</button><button class="wbtn" data-clk="reset">↺</button></div>';
      return `<div class="pad widget wclock ${it.size}" data-item="${it.id}">${head(name, esc(it.label || ''))}<div class="wtime">–</div>${ctl}</div>`;
    }
    return '';
  }

  // ------------------------------------------------------------ Zustand anzeigen (nach Ereignissen und jede Sekunde)
  async function loadMatrix(qid, force = false) {
    if (!force && matrixCache.has(qid)) return matrixCache.get(qid);
    const m = await api.call('matrix.get', { id: qid }).catch(() => null);
    if (m) matrixCache.set(qid, m);
    return m;
  }
  async function loadCue(qid) {
    const c = await api.call('cue.get', { id: qid }).catch(() => null);
    if (c) cueCache.set(qid, c);
    return c;
  }
  function update() {
    const items = (ctx.curPage()?.items || []).filter(isWidget);
    for (const it of items) {
      const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"]`); if (!el) continue;
      if (it.type === 'solo') for (const b of el.querySelectorAll('[data-solo]')) { const f = fn(b.dataset.solo); b.classList.toggle('on', !!(f && st.running[f.qlcFid])); }
      if (it.type === 'matrix') {
        const f = fn(it.fn); if (!f) continue;
        const on = !!st.running[f.qlcFid];
        el.classList.toggle('on', on); el.querySelector('[data-mxplay]').textContent = on ? '■' : '▶';
        const lv = el.querySelector('[data-mxlevel]'); if (document.activeElement !== lv) lv.value = Math.round((st.intensity[f.qlcFid] ?? 1) * 100);
        const sel = el.querySelector('[data-mxalgo]');
        if (!sel.options.length) fillAlgos(sel, f.qlcFid);
      }
      if (it.type === 'cue') {
        const f = fn(it.fn); if (!f) continue;
        const c = cueCache.get(f.qlcFid);
        if (!c) { loadCue(f.qlcFid).then(() => update()); continue; }
        const cur = c.running && c.step >= 0 ? c.steps?.[c.step] : null;
        const nxt = c.steps?.[c.running ? (c.step + 1) % Math.max(1, c.count) : 0];
        el.querySelector('.wcuenow').textContent = cur ? `${c.step + 1}. ${cur.name}${cur.note ? ' – ' + cur.note : ''}` : 'noch nicht gestartet';
        el.querySelector('.wcuenext').textContent = nxt ? `als Nächstes: ${nxt.name}` : '';
        el.querySelector('[data-cue="go"]').textContent = c.running ? 'Weiter ▶' : 'Start ▶';
        el.classList.toggle('on', !!c.running);
      }
      if (it.type === 'clock') tickClock(it, el);
    }
  }
  async function fillAlgos(sel, qid) {
    algorithms ||= await api.call('matrix.algorithms').catch(() => []);
    const m = await loadMatrix(qid);
    sel.innerHTML = (algorithms || []).map((a) => `<option ${m?.algorithm === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  }
  function tickClock(it, el) {
    const c = clocks.get(it.id) || { acc: 0, start: 0, running: false };
    let txt;
    if (it.mode === 'time') txt = new Date().toLocaleTimeString('de-DE');
    else {
      const ms = c.acc + (c.running ? Date.now() - c.start : 0);
      txt = it.mode === 'stopwatch' ? fmt(ms) : fmt(it.minutes * 60000 - ms);
      el.classList.toggle('alarm', it.mode === 'countdown' && it.minutes * 60000 - ms <= 0);
      const b = el.querySelector('[data-clk="toggle"]'); if (b) b.textContent = c.running ? '❚❚' : '▶';
    }
    el.querySelector('.wtime').textContent = txt;
  }
  setInterval(() => { for (const it of (ctx.curPage()?.items || []).filter((x) => x.type === 'clock')) { const el = document.querySelector(`.widget[data-item="${CSS.escape(it.id)}"]`); if (el) tickClock(it, el); } }, 500);
  api.on('cue.state', (d) => { const c = cueCache.get(d.id); if (c) { c.running = d.running; c.step = d.step; update(); } });
  api.on('function.changed', (d) => { matrixCache.delete(d.id); if (cueCache.has(d.id)) loadCue(d.id).then(update); });

  // ------------------------------------------------------------ Bedienen
  const need = () => { if (!ctx.canOperate()) { ctx.askLogin(); return false; } return true; };
  async function start(f, on) {
    st.running[f.qlcFid] = on;
    await api.call(on ? 'function.start' : 'function.stop', { id: f.qlcFid });
  }
  async function pointerdown(e, el, it) {
    const t = e.target;
    try {
      if (it.type === 'solo') {
        const b = t.closest('[data-solo]'); if (!b || !need()) return;
        const f = fn(b.dataset.solo); if (!f) return;
        if (st.running[f.qlcFid]) { await start(f, false); update(); return; }
        // erst die neue starten, dann die anderen der Gruppe stoppen (kein dunkler Moment)
        await start(f, true);
        for (const id of it.fns) { const o = fn(id); if (o && o !== f && st.running[o.qlcFid]) await start(o, false); }
        update(); return;
      }
      if (it.type === 'xy') {
        if (t.closest('[data-xyrel]')) { if (need()) { await api.call('engine.override.clear', { key: 'xy-' + it.id }); } return; }
        const area = t.closest('.xyarea'); if (!area || !need()) return;
        xyDrag = { it, area }; area.setPointerCapture?.(e.pointerId); xyMove(e); ctx.wake?.(); return;
      }
      if (it.type === 'matrix') {
        const f = fn(it.fn); if (!f || !need()) return;
        if (t.closest('[data-mxplay]')) { await start(f, !st.running[f.qlcFid]); update(); return; }
        const c = t.closest('[data-mxcolor]')?.dataset.mxcolor;
        if (c) {
          // nur die Hauptfarbe setzen – weitere Farben des Musters bleiben, wie sie sind
          matrixCache.set(f.qlcFid, await api.call('matrix.update', { id: f.qlcFid, colors: [c] }));
          if (!st.running[f.qlcFid]) await start(f, true);
          update();
        }
        return;
      }
      if (it.type === 'cue') {
        const a = t.closest('[data-cue]')?.dataset.cue; const f = fn(it.fn); if (!a || !f || !need()) return;
        const c = await api.call('cue.' + a, { id: f.qlcFid });
        if (c) { const old = cueCache.get(f.qlcFid); cueCache.set(f.qlcFid, { ...(old || {}), ...c }); }
        await loadCue(f.qlcFid); update(); return;
      }
      if (it.type === 'tempo') {
        const a = t.closest('[data-tempo]')?.dataset.tempo; if (!a || !need()) return;
        let bpm = it.bpm;
        if (a === 'tap') {
          // Mittel der letzten Abstände; nach 2 s Pause neu anfangen
          const now = performance.now(); const l = (taps.get(it.id) || []).filter((x) => now - x < 2000 * 4);
          if (l.length && now - l[l.length - 1] > 2000) l.length = 0;
          l.push(now); taps.set(it.id, l.slice(-5));
          if (l.length < 2) { const w = t.closest('.widget'); w.classList.add('tapping'); clearTimeout(w._tt); w._tt = setTimeout(() => w.classList.remove('tapping'), 300); return; }
          const d = (l[l.length - 1] - l[Math.max(0, l.length - 5)]) / (Math.min(l.length, 5) - 1);
          bpm = 60000 / d;
        } else if (a === '+') bpm += 1; else if (a === '-') bpm -= 1; else if (a === 'half') bpm /= 2; else if (a === 'double') bpm *= 2;
        bpm = Math.round(Math.max(5, Math.min(1200, bpm)) * 10) / 10;
        it.bpm = bpm;
        const el = t.closest('.widget'); el.querySelector('[data-bpm]').textContent = bpm;
        el.classList.add('tapping'); clearTimeout(el._tt); el._tt = setTimeout(() => el.classList.remove('tapping'), 300);
        await applyTempo(it);
        return;
      }
      if (it.type === 'clock') {
        const a = t.closest('[data-clk]')?.dataset.clk; if (!a) return;
        const c = clocks.get(it.id) || { acc: 0, start: 0, running: false };
        if (a === 'toggle') { if (c.running) { c.acc += Date.now() - c.start; c.running = false; } else { c.start = Date.now(); c.running = true; } }
        if (a === 'reset') { c.acc = 0; c.start = Date.now(); }
        clocks.set(it.id, c); update(); return;
      }
    } catch (err) { banner(err.message, 'bad'); }
  }
  // Tempo an QLC+ senden (Schrittzeit = ein Schlag), Layout verzögert speichern
  let tempoSave = null;
  async function applyTempo(it) {
    const ids = it.fns.map((id) => fn(id)?.qlcFid).filter((x) => Number.isInteger(x));
    clearTimeout(tempoSave); tempoSave = setTimeout(() => ctx.saveLayouts(), 1500);
    if (!ids.length) { banner('Mit dem Tempo ist nichts verknüpft (✎ Bearbeiten).', 'bad'); return; }
    await api.call('function.tempo.set', { ids, ms: Math.round(60000 / it.bpm) });
  }
  // Auswahl und Regler im RGB-Muster (change/input statt pointerdown)
  document.addEventListener('change', async (e) => {
    const el = e.target.closest?.('.widget.wmatrix'); if (!el) return;
    const it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item); const f = it && fn(it.fn); if (!f || !need()) return;
    try {
      if (e.target.matches('[data-mxalgo]')) matrixCache.set(f.qlcFid, await api.call('matrix.update', { id: f.qlcFid, algorithm: e.target.value }));
    } catch (err) { banner(err.message, 'bad'); }
  });
  let lvTimer = null;
  document.addEventListener('input', (e) => {
    if (!e.target.matches?.('.widget.wmatrix [data-mxlevel]')) return;
    const el = e.target.closest('.widget'); const it = (ctx.curPage()?.items || []).find((x) => x.id === el.dataset.item); const f = it && fn(it.fn);
    if (!f || !ctx.canOperate()) return;
    st.intensity[f.qlcFid] = e.target.value / 100;
    clearTimeout(lvTimer);
    lvTimer = setTimeout(() => api.call('function.intensity.set', { id: f.qlcFid, value: e.target.value / 100 }).catch((err) => banner(err.message, 'bad')), 60);
  });

  // XY: Pan/Tilt der gewählten Lampen (16 Bit, wenn die Lampe Feinkanäle hat) mit Vorrang vor Szenen setzen
  function xyFixtures(it) {
    const ids = new Set(it.fixtures);
    for (const g of st.show.groups || []) if (it.groups.includes(g.id)) g.fixtures.forEach((id) => ids.add(id));
    return st.show.fixtures.filter((f) => ids.has(f.id) && Number.isInteger(f.qlcId) && f.channels.some((c) => c.role === 'pan' || c.role === 'tilt'));
  }
  function xyMove(e) {
    if (!xyDrag) return;
    const r = xyDrag.area.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    xyPos.set(xyDrag.it.id, { x, y });
    const dot = xyDrag.area.querySelector('.xydot'); dot.style.left = x * 100 + '%'; dot.style.top = y * 100 + '%';
    const values = [];
    for (const f of xyFixtures(xyDrag.it)) {
      f.channels.forEach((c, ch) => {
        const v = c.role.startsWith('pan') ? x : c.role.startsWith('tilt') ? 1 - y : null;
        if (v === null) return;
        const w = Math.round(v * 65535);
        if (c.role === 'pan' || c.role === 'tilt') values.push({ fixture: f.qlcId, channel: ch, value: w >> 8 });
        if (c.role === 'panFine' || c.role === 'tiltFine') values.push({ fixture: f.qlcId, channel: ch, value: w & 255 });
      });
    }
    if (!values.length) { banner('Im XY-Feld sind keine Lampen mit Pan/Tilt gewählt (✎ Bearbeiten).', 'bad'); xyDrag = null; return; }
    const key = 'xy-' + xyDrag.it.id;
    clearTimeout(xySend.timer);
    const go = () => { xySend.last = performance.now(); api.call('engine.override.set', { key, values }).catch((err) => banner(err.message, 'bad')); };
    if (performance.now() - xySend.last > 50) go(); else xySend.timer = setTimeout(go, 50);
  }
  const pointermove = (e) => { if (xyDrag) xyMove(e); };
  const release = () => { xyDrag = null; };

  // ------------------------------------------------------------ Hinzufügen und Bearbeiten
  function add() {
    $('#wdAddList').innerHTML = Object.entries(WIDGET_TYPES).map(([k, w]) => `<button type="button" data-wadd="${k}"><b>${w.label}</b><small>${w.hint}</small></button>`).join('');
    $('#dlgWidgetAdd').showModal();
  }
  $('#dlgWidgetAdd').addEventListener('click', (e) => {
    const k = e.target.closest('[data-wadd]')?.dataset.wadd; if (!k) return;
    $('#dlgWidgetAdd').close();
    const pg = ctx.curPage(); if (!pg) return;
    const firstOf = (types) => st.show.functions.find((f) => types.includes(f.type))?.id || '';
    const it = normalizeWidget({ type: k, id: uid(), fn: k === 'matrix' ? firstOf(['matrix']) : k === 'cue' ? firstOf(['chaser', 'sequence']) : '',
      fns: k === 'solo' ? st.show.functions.filter((f) => f.type === 'scene').slice(0, 4).map((f) => f.id)
        : k === 'tempo' ? st.show.functions.filter((f) => ['chaser', 'matrix'].includes(f.type)).slice(0, 2).map((f) => f.id) : [], mode: 'time' });
    pg.items.push(it); ctx.saveLayouts(); ctx.buildPads(); open(it);
  });
  function open(it) {
    edit = it;
    const opt = (types) => st.show.functions.filter((f) => types.includes(f.type)).map((f) => `<option value="${esc(f.id)}" ${f.id === it.fn ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
    const checks = (list, sel, attr) => list.map((x) => `<label><input type="checkbox" ${attr} value="${esc(x.id)}" ${sel.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('');
    let body = `<label>Beschriftung <input data-wf="label" value="${esc(it.label)}" maxlength="40"></label>
      <label>Größe <select data-wf="size">${[['s', 'normal'], ['w', 'breit'], ['t', 'hoch'], ['b', 'groß']].map(([k, v]) => `<option value="${k}" ${it.size === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
    if (it.type === 'solo') body += `<p class="small muted">Szenen, Chaser oder Effekte – beim Antippen geht die vorige aus:</p><div class="pick">${checks(st.show.functions, it.fns, 'data-wfns')}</div>`;
    if (it.type === 'xy') body += `<p class="small muted">Lampen mit Pan/Tilt:</p><div class="pick">${checks(st.show.fixtures.filter((f) => f.channels.some((c) => c.role === 'pan' || c.role === 'tilt')), it.fixtures, 'data-wfx')}</div>
      <p class="small muted">oder Gruppen:</p><div class="pick">${checks(st.show.groups || [], it.groups, 'data-wgr')}</div>`;
    if (it.type === 'matrix') body += `<label>RGB-Muster <select data-wf="fn">${opt(['matrix']) || '<option value="">(keins im Projekt – erst unter Einrichten anlegen)</option>'}</select></label>`;
    if (it.type === 'cue') body += `<label>Ablauf <select data-wf="fn">${opt(['chaser', 'sequence']) || '<option value="">(keiner im Projekt)</option>'}</select></label>`;
    if (it.type === 'tempo') body += `<p class="small muted">Abläufe, RGB-Muster und Bewegungen, die im Takt laufen sollen (ein Schritt = ein Schlag, eine Bewegung = 4 Schläge; Schritte „bis Weiter“ bleiben):</p>
      <div class="pick">${checks(st.show.functions.filter((f) => TEMPO_TYPES.includes(f.type)), it.fns, 'data-wfns')}</div>
      <label>BPM <input type="number" data-wf="bpm" min="5" max="1200" step="0.1" value="${it.bpm}"></label>`;
    if (it.type === 'clock') body += `<label>Art <select data-wf="mode">${[['time', 'Uhrzeit'], ['stopwatch', 'Stoppuhr'], ['countdown', 'Countdown']].map(([k, v]) => `<option value="${k}" ${it.mode === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Countdown-Minuten <input type="number" data-wf="minutes" min="1" max="600" value="${it.minutes}"></label>`;
    $('#wdTitle').textContent = WIDGET_TYPES[it.type].label;
    $('#wdBody').innerHTML = body;
    $('#dlgWidget').showModal();
  }
  $('#dlgWidget').addEventListener('close', () => {
    if ($('#dlgWidget').returnValue !== 'ok' || !edit) return;
    const box = $('#wdBody');
    for (const el of box.querySelectorAll('[data-wf]')) edit[el.dataset.wf] = el.type === 'number' ? Number(el.value) : el.value;
    if (edit.type === 'solo' || edit.type === 'tempo') edit.fns = [...box.querySelectorAll('[data-wfns]:checked')].map((i) => i.value);
    if (edit.type === 'xy') { edit.fixtures = [...box.querySelectorAll('[data-wfx]:checked')].map((i) => i.value); edit.groups = [...box.querySelectorAll('[data-wgr]:checked')].map((i) => i.value); }
    Object.assign(edit, normalizeWidget(edit));
    ctx.saveLayouts(); ctx.buildPads();
  });
  $('#wdLeft').onclick = () => { if (edit && ctx.moveItem(ctx.curPage(), edit.id, -1)) { ctx.saveLayouts(); ctx.buildPads(); } $('#dlgWidget').close('moved'); };
  $('#wdRight').onclick = () => { if (edit && ctx.moveItem(ctx.curPage(), edit.id, 1)) { ctx.saveLayouts(); ctx.buildPads(); } $('#dlgWidget').close('moved'); };
  $('#wdDel').onclick = () => { const pg = ctx.curPage(); pg.items = pg.items.filter((x) => x !== edit); ctx.saveLayouts(); ctx.buildPads(); $('#dlgWidget').close('deleted'); };

  return { html, update, pointerdown, pointermove, release, add, open };
}
