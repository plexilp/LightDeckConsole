// LightDeck Console – „Muster malen“: eigenes RGB-Muster Bild für Bild auf dem Raster der Gruppe malen.
// Neue Datei für LightDeck Console (Apache-2.0). API: matrix.custom.list/store/delete.
// Zellen: Farbe als Zahl 0xRRGGBB, -1 = „Musterfarbe“ (später im RGB-Muster wählbar), 0 = aus.
// Der Server macht daraus ein RGB-Skript für QLC+ – es erscheint danach wie jedes andere Muster in der Auswahl.
import { t } from './i18n.js';
import { uiConfirm } from './uidialog.js';

const BRUSHES = ['#ff0000', '#ff8000', '#ffe600', '#00d000', '#00e5ff', '#0040ff', '#c000ff', '#ff00c8', '#ffffff'];
const MAX_FRAMES = 200;
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const num = (h) => parseInt(String(h).slice(1), 16) || 0;

// ---------------------------------------------------------------- Baukasten: Bilder aus Bausteinen erzeugen
export const MOVES = [['lr', t('Lauf links → rechts')], ['rl', t('Lauf rechts → links')], ['pp', t('Hin und her')], ['out', t('Mitte → außen')], ['in', t('außen → Mitte')],
  ['ud', t('oben → unten')], ['du', t('unten → oben')], ['fill', t('Füllen und leeren')], ['blink', t('Wechselblinken')], ['spark', t('Funkeln (zufällig)')]];

/**
 * Bilder für ein Raster C × R erzeugen.
 * @param {{move: string, width: number, gap: number, tail: number, color: number}} o  color: 0xRRGGBB oder -1 (Musterfarbe; dann ohne Schweif)
 * @returns {number[][]}
 */
export function buildFrames(C, R, o) {
  const vert = o.move === 'ud' || o.move === 'du';
  const W = Math.max(1, o.width | 0), G = Math.max(0, o.gap | 0), tail = o.color < 0 ? 0 : Math.max(0, o.tail | 0);
  const center = o.move === 'out' || o.move === 'in';
  const L = vert ? R : center ? Math.ceil(C / 2) : C;
  // Lage einer Zelle auf der Laufachse
  const axis = (x, y) => {
    if (vert) return o.move === 'du' ? R - 1 - y : y;
    if (center) { const d = Math.floor(Math.abs(x - (C - 1) / 2)); return o.move === 'in' ? L - 1 - d : d; }
    return o.move === 'rl' ? C - 1 - x : x;
  };
  const dim = (k) => { if (k >= 1) return o.color; const ch = (s) => Math.round(((o.color >> s) & 255) * k) << s; return ch(16) | ch(8) | ch(0) || 0; };
  const frame = (lev) => Array.from({ length: C * R }, (_, i) => { const k = lev(axis(i % C, Math.floor(i / C)), i); return k > 0 ? dim(k) : 0; });
  // Kopf bei h: Breite W voll, dahinter der Schweif schwächer
  const head = (h, period) => (a) => {
    let d = h - a; if (period) d = ((d % period) + period) % period;
    if (d >= 0 && d < W) return 1;
    if (d >= W && d < W + tail) return 1 - (d - W + 1) / (tail + 1);
    return 0;
  };
  const out = [];
  if (o.move === 'blink') {
    const per = Math.max(1, W);
    out.push(frame((a) => (Math.floor(a / per) % 2 === 0 ? 1 : 0)), frame((a) => (Math.floor(a / per) % 2 === 1 ? 1 : 0)));
  } else if (o.move === 'fill') {
    for (let t = 0; t < L; t++) out.push(frame((a) => (a <= t ? 1 : 0)));
    for (let t = 0; t < L; t++) out.push(frame((a) => (a > t ? 1 : 0)));
  } else if (o.move === 'spark') {
    const n = Math.max(1, Math.min(W, C * R));
    for (let t = 0; t < 16; t++) {
      const on = new Set(); while (on.size < n) on.add(Math.floor(Math.random() * C * R));
      out.push(frame((a, i) => (on.has(i) ? 1 : 0)));
    }
  } else if (o.move === 'pp') {
    const last = Math.max(0, L - W);
    const hs = [...Array(last + 1).keys()]; for (let h = last - 1; h > 0; h--) hs.push(h);
    for (const h of hs) out.push(frame((a) => (a >= h && a < h + W ? 1 : 0)));
  } else if (G) {
    for (let h = 0; h < G; h++) out.push(frame(head(h, G)));
  } else {
    for (let h = 0; h < L + W + tail - 1; h++) out.push(frame(head(h, 0)));
  }
  return out.slice(0, MAX_FRAMES);
}

/**
 * Mal-Dialog öffnen.
 * @param {{api, esc, banner}} ctx
 * @param {{group?: object, data?: object, patternColor?: string, onSaved?: (name: string) => void,
 *   beforeDelete?: (name: string) => Promise<void>, onDeleted?: (name: string) => void}} opts
 *   group: Gruppe (Spalten/Reihen und wo Lampen sitzen), data: vorhandenes gemaltes Muster zum Bearbeiten
 */
export function openPainter(ctx, opts = {}) {
  const { api, esc, banner } = ctx;
  const g = opts.group || {};
  const d = opts.data;
  const C = d ? d.cols : Math.max(1, Math.min(64, g.columns || 8));
  const R = d ? d.rows : Math.max(1, Math.min(32, g.rows || 1));
  const lamps = new Set((g.grid || []).map(([x, y]) => `${x}:${y}`));
  let frames = d ? d.frames.map((f) => f.slice()) : [new Array(C * R).fill(0)];
  let cur = 0, brush = -1, color = /^#[0-9a-f]{6}$/i.test(opts.patternColor || '') ? opts.patternColor : '#ff0000', fade = d?.fade ?? 0, timer = null, painting = false, dirty = false;

  let dlg = document.getElementById('dlgPainter');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgPainter'; dlg.className = 'wide painter'; document.body.append(dlg); }
  dlg.innerHTML = `
    <h2>🎨 ${t('Muster malen')}</h2>
    <div class="row"><input id="ptName" maxlength="40" placeholder="${t('Name des Musters')}" value="${esc(d?.name || '')}" ${d ? `readonly title="${t('Name eines gespeicherten Musters bleibt fest')}"` : ''} aria-label="${t('Name')}"></div>
    <p class="small muted">${g.name ? t('Raster {c} × {r} wie Gruppe „{name}“ · Felder mit Punkt = dort sitzt eine Lampe. Bild für Bild malen – das Muster spielt die Bilder nacheinander ab.', { c: C, r: R, name: esc(g.name) })
      : t('Raster {c} × {r} · Felder mit Punkt = dort sitzt eine Lampe. Bild für Bild malen – das Muster spielt die Bilder nacheinander ab.', { c: C, r: R })}</p>
    <div class="ptbrush" role="group" aria-label="${t('Pinsel')}">
      <button type="button" data-brush="-1" class="ptb pat" title="${t('Musterfarbe: im RGB-Muster frei wählbar')}">${t('Musterfarbe')}</button>
      ${BRUSHES.map((c) => `<button type="button" data-brush="${c}" class="ptb" style="--c:${c}" title="${c}"></button>`).join('')}
      <label class="ptb pick" title="${t('Eigene Farbe')}"><input type="color" data-pop id="ptColor" value="${color}"></label>
      <button type="button" data-brush="0" class="ptb off" title="${t('Aus (Radierer)')}">${t('Aus')}</button>
    </div>
<details class="ptkit" ${d ? '' : 'open'}><summary>🧩 ${t('Baukasten – Bilder aus Bausteinen erzeugen')}</summary>
      <div class="ptkitrow">
        <label>${t('Bewegung')} <select id="kMove">${MOVES.filter(([k]) => R > 1 || (k !== 'ud' && k !== 'du')).map(([k, label]) => `<option value="${k}">${label}</option>`).join('')}</select></label>
        <label>${t('Breite')} <select id="kWidth">${Array.from({ length: Math.min(16, Math.max(C, R)) }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></label>
        <label>${t('Wiederholen alle')} <select id="kGap"><option value="0">${t('– nicht –')}</option>${Array.from({ length: Math.max(0, Math.min(32, Math.max(C, R)) - 1) }, (_, i) => `<option value="${i + 2}">${t('{n} Felder', { n: i + 2 })}</option>`).join('')}</select></label>
        <label>${t('Schweif')} <select id="kTail">${[0, 1, 2, 3, 4].map((n) => `<option value="${n}">${n ? (n === 1 ? t('1 Feld') : t('{n} Felder', { n })) : t('ohne')}</option>`).join('')}</select></label>
        <button type="button" id="kBuild" class="primary">${t('Erzeugen')}</button>
      </div>
      <p class="small muted">${t('Farbe = gewählter Pinsel. Ein Schweif braucht eine feste Farbe (mit „Musterfarbe“ ohne Schweif – dafür „Übergang: weich“ nehmen). Danach lässt sich alles von Hand nachmalen.')}</p>
    </details>
    <div class="ptgrid" id="ptGrid" style="--c:${C};--r:${R}" aria-label="${t('Raster zum Malen')}"></div>
    <div class="row ptframes-bar"><b class="small">${t('Bild')} <span id="ptNo"></span></b><span class="grow"></span>
      <button type="button" data-act="fill" title="${t('ganzes Bild mit dem Pinsel füllen')}">${t('Füllen')}</button>
      <button type="button" data-act="clear" title="${t('Bild leeren')}">${t('Leeren')}</button></div>
    <div class="ptframes" id="ptFrames" aria-label="${t('Bilder')}"></div>
    <div class="row ptacts">
      <button type="button" data-act="add" title="${t('neues leeres Bild')}">＋ ${t('Leer')}</button>
      <button type="button" data-act="copy" title="${t('Bild kopieren')}">⧉ ${t('Kopie')}</button>
      <button type="button" data-act="shift" data-dx="1" data-dy="0" title="${t('Kopie, eine Spalte nach rechts geschoben')}">⧉ →</button>
      <button type="button" data-act="shift" data-dx="-1" data-dy="0" title="${t('Kopie, eine Spalte nach links geschoben')}">⧉ ←</button>
      ${R > 1 ? `<button type="button" data-act="shift" data-dx="0" data-dy="1" title="${t('Kopie, eine Reihe nach unten')}">⧉ ↓</button>
      <button type="button" data-act="shift" data-dx="0" data-dy="-1" title="${t('Kopie, eine Reihe nach oben')}">⧉ ↑</button>` : ''}
      <button type="button" data-act="run" title="${t('Kopien bis zum Rand: so oft verschieben, bis das Bild einmal durchgelaufen ist')}">⧉ ${t('Lauf')} →</button>
      <button type="button" data-act="left" title="${t('Bild nach vorne')}">◀</button><button type="button" data-act="right" title="${t('Bild nach hinten')}">▶</button>
      <button type="button" data-act="del" class="danger" title="${t('Bild löschen')}">✕ ${t('Bild')}</button>
    </div>
    <div class="row"><label>${t('Übergang')} <select id="ptFade">${[t('hart (sofort)'), t('weich ½'), t('weich ⅓'), t('weich ¼'), t('weich ⅕'), t('weich ⅙'), t('weich ⅐'), t('weich ⅛'), t('sehr weich')].map((label, i) => `<option value="${i}" ${i === fade ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <button type="button" id="ptPlay">▶ ${t('Vorschau')}</button></div>
    <div class="row">${d ? `<button type="button" id="ptDel" class="danger">${t('Muster löschen')}</button>` : ''}<span class="grow"></span>
      <button type="button" id="ptCancel">${t('Abbrechen')}</button><button type="button" id="ptSave" class="primary">${t('Speichern')}</button></div>`;

  const $ = (s) => dlg.querySelector(s);
  const gridEl = $('#ptGrid');
  gridEl.innerHTML = Array.from({ length: C * R }, (_, i) => `<div class="ptc ${lamps.has(`${i % C}:${Math.floor(i / C)}`) ? 'lamp' : ''}" data-i="${i}"></div>`).join('');
  const cellsEl = [...gridEl.children];
  const show = (v) => (v < 0 ? color : v === 0 ? '' : hex(v));

  function drawGrid(f = frames[cur]) {
    f.forEach((v, i) => { const el = cellsEl[i]; el.style.background = show(v); el.classList.toggle('pat', v < 0); });
  }
  function thumb(f) {
    const cv = document.createElement('canvas'); cv.width = C; cv.height = R;
    const x = cv.getContext('2d');
    f.forEach((v, i) => { x.fillStyle = v === 0 ? '#111' : show(v); x.fillRect(i % C, Math.floor(i / C), 1, 1); });
    return cv;
  }
  function drawFrames() {
    const box = $('#ptFrames');
    box.innerHTML = '';
    frames.forEach((f, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.frame = i; b.className = i === cur ? 'on' : '';
      b.title = t('Bild {n}', { n: i + 1 }); b.append(thumb(f)); box.append(b);
    });
    $('#ptNo').textContent = t('{n} von {m}', { n: cur + 1, m: frames.length });
    box.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const redraw = () => { drawGrid(); drawFrames(); };
  const brushOf = (b) => (b.dataset.brush.startsWith('#') ? num(b.dataset.brush) || 1 : Number(b.dataset.brush));
  function markBrush() { dlg.querySelectorAll('[data-brush]').forEach((b) => b.classList.toggle('on', brushOf(b) === brush)); }

  const paint = (el) => {
    const i = Number(el?.dataset?.i);
    if (!Number.isInteger(i) || frames[cur][i] === brush) return;
    frames[cur][i] = brush; dirty = true;
    cellsEl[i].style.background = show(brush); cellsEl[i].classList.toggle('pat', brush < 0);
  };
  const cellAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.ptc');
  gridEl.addEventListener('pointerdown', (e) => {
    stop(); painting = true; gridEl.setPointerCapture?.(e.pointerId);
    const el = cellAt(e);
    // auf eine schon so gefärbte Zelle tippen = wieder löschen (wie ein Schalter)
    if (el && frames[cur][Number(el.dataset.i)] === brush && brush !== 0) { const keep = brush; brush = 0; paint(el); brush = keep; painting = 'erase'; } else paint(el);
    e.preventDefault();
  });
  gridEl.addEventListener('pointermove', (e) => {
    if (!painting) return;
    const el = cellAt(e);
    if (painting === 'erase') { const keep = brush; brush = 0; paint(el); brush = keep; } else paint(el);
  });
  const up = () => { if (painting) { painting = false; drawFrames(); } };
  gridEl.addEventListener('pointerup', up); gridEl.addEventListener('pointercancel', up); gridEl.addEventListener('lostpointercapture', up);

  const shifted = (f, dx, dy) => f.map((_, i) => {
    const x = i % C - dx, y = Math.floor(i / C) - dy;
    return x >= 0 && x < C && y >= 0 && y < R ? f[y * C + x] : 0;
  });
  const insert = (f) => {
    if (frames.length >= MAX_FRAMES) { banner(t('Höchstens {n} Bilder.', { n: MAX_FRAMES }), 'bad'); return false; }
    frames.splice(cur + 1, 0, f); cur++; dirty = true; return true;
  };
  function stop() { if (timer) { clearInterval(timer); timer = null; $('#ptPlay').textContent = '▶ ' + t('Vorschau'); drawGrid(); } }
  function play() {
    if (timer) { stop(); return; }
    const S = fade + 1; let step = 0;
    const mix = (a, b, k) => {
      const ca = a < 0 ? num(color) : a, cb = b < 0 ? num(color) : b;
      const ch = (s) => Math.round(((ca >> s) & 255) * (1 - k) + ((cb >> s) & 255) * k) << s;
      return ch(16) | ch(8) | ch(0);
    };
    $('#ptPlay').textContent = '■ ' + t('Vorschau aus');
    timer = setInterval(() => {
      const f = Math.floor(step / S) % frames.length, k = (step % S) / S, n = (f + 1) % frames.length;
      drawGrid(k > 0 ? frames[f].map((v, i) => mix(v, frames[n][i], k)) : frames[f]);
      step = (step + 1) % (frames.length * S);
    }, 300 / S);
  }
  const close = () => { stop(); dlg.close(); };

  dlg.onclick = async (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    if (btn.dataset.brush !== undefined) {
      brush = brushOf(btn); markBrush(); return;
    }
    if (btn.dataset.frame !== undefined) { stop(); cur = Number(btn.dataset.frame); redraw(); return; }
    const a = btn.dataset.act;
    if (a) {
      stop();
      const f = frames[cur];
      if (a === 'fill') { frames[cur] = f.map(() => brush); dirty = true; }
      if (a === 'clear') { frames[cur] = f.map(() => 0); dirty = true; }
      if (a === 'add') insert(new Array(C * R).fill(0));
      if (a === 'copy') insert(f.slice());
      if (a === 'shift') insert(shifted(f, Number(btn.dataset.dx), Number(btn.dataset.dy)));
      if (a === 'run') { for (let k = 1; k < C && insert(shifted(frames[cur], 1, 0)); k++); }
      if (a === 'left' && cur > 0) { [frames[cur - 1], frames[cur]] = [frames[cur], frames[cur - 1]]; cur--; dirty = true; }
      if (a === 'right' && cur < frames.length - 1) { [frames[cur + 1], frames[cur]] = [frames[cur], frames[cur + 1]]; cur++; dirty = true; }
      if (a === 'del') { if (frames.length > 1) { frames.splice(cur, 1); cur = Math.min(cur, frames.length - 1); } else frames[0] = f.map(() => 0); dirty = true; }
      redraw(); return;
    }
    if (btn.id === 'ptPlay') { play(); return; }
    if (btn.id === 'kBuild') {
      if (dirty && frames.some((f) => f.some((v) => v !== 0)) && !(await uiConfirm(t('Die bisherigen Bilder ersetzen?'), { danger: true, ok: t('Ersetzen') }))) return;
      stop();
      const val = (id) => Number($('#' + id).value);
      const move = $('#kMove').value;
      frames = buildFrames(C, R, { move, width: val('kWidth'), gap: val('kGap'), tail: val('kTail'), color: brush === 0 ? -1 : brush });
      cur = 0; dirty = true;
      const nm = $('#ptName');   /* Name vorschlagen, solange er leer oder noch der letzte Vorschlag ist */
      if (!nm.readOnly && (!nm.value.trim() || nm.value === nm.dataset.auto)) nm.value = nm.dataset.auto = MOVES.find(([k]) => k === move)[1].replace(/[^\wÄÖÜäöüß →-]/g, '').trim();
      redraw(); return;
    }
    if (btn.id === 'ptCancel') { if (!dirty || (await uiConfirm(t('Änderungen verwerfen?'), { danger: true, ok: t('Verwerfen') }))) close(); return; }
    if (btn.id === 'ptDel') {
      if (!(await uiConfirm(t('Gemaltes Muster „{name}“ löschen?', { name: d.name }), { danger: true, ok: t('Löschen') }))) return;
      try { await opts.beforeDelete?.(d.name); await api.call('matrix.custom.delete', { name: d.name }); close(); banner(t('„{name}“ gelöscht', { name: d.name }), 'ok'); opts.onDeleted?.(d.name); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (btn.id === 'ptSave') {
      const name = $('#ptName').value.trim();
      if (!name) { banner(t('Bitte einen Namen eingeben.'), 'bad'); $('#ptName').focus(); return; }
      if (!frames.some((f) => f.some((v) => v !== 0))) { banner(t('Noch nichts gemalt.'), 'bad'); return; }
      try {
        const r = await api.call('matrix.custom.store', { name, cols: C, rows: R, fade, frames });
        close(); banner(t('Muster „{name}“ gespeichert', { name: r.name }), 'ok'); opts.onSaved?.(r.name);
      } catch (err) { banner(err.message, 'bad'); }
    }
  };
  dlg.oninput = (e) => {
    if (e.target.id === 'ptColor') { brush = num(e.target.value) || 1; markBrush(); }
  };
  dlg.onchange = (e) => { if (e.target.id === 'ptFade') { fade = Number(e.target.value); dirty = true; if (timer) { stop(); play(); } } };
  // Esc: ohne Änderungen schließen; mit Änderungen erst nachfragen (eigene Rückfrage blockiert nicht – Dialog bleibt offen, bis bestätigt)
  dlg.oncancel = (e) => {
    if (!dirty || !e.cancelable) { stop(); return; }   /* nicht abbrechbar (wiederholtes Esc): Dialog schließt ohnehin */
    e.preventDefault();
    uiConfirm(t('Änderungen verwerfen?'), { danger: true, ok: t('Verwerfen') }).then((ok) => { if (ok && dlg.open) close(); });
  };

  markBrush(); redraw();
  dlg.showModal();
  return dlg;
}
