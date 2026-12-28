// LightDeck Console – „🔎 Lampe finden“ (Einrichten › Geräte und Raum) und „💡 Licht-Test“ (Gesundheits-Check).
// Neue Datei für LightDeck Console (Apache-2.0). Freigabe: Notion „Paket 1“, Ideen-Sammlung 3 Nr. 2 (lightdeck/docs/KONZEPT-IDEEN-3.md).
//
// - Welche Lampe ist das? (which): alle Lampen blinken nacheinander (fixture.identify), der Name steht groß unten. „✓ Diese!“, wenn
//   die gesuchte echte Lampe blinkt – sie wird in Einrichten › Geräte markiert (bzw. im Raum gewählt).
// - Wo hängt sie? (where): eine Lampe blinkt, im Grundriss (Raum) die Stelle antippen, an der sie hängt – Platz wird gespeichert,
//   die nächste blinkt. Überspringen, zurück, rückgängig; so entsteht der Raum nebenbei. Antippen über stage.placeMode (sim/stage.js),
//   Speichern wie der Raum-Editor (roomArea.save → project.extra „simulator“).
// - Licht-Test (test): alle Lampen einmal nacheinander kurz blinken lassen, Name dazu.
// Leiste: #lfBar unten über dem Raumbild bzw. der Seite (wie die Auswahl-Leiste lampselect.js); Test-Zugang window.ldc.lampFind.
import { t, tn } from './i18n.js';

const BLINKS = 4;   // fixture.identify: 4 × an/aus ≈ 2,8 s

/**
 * @param {{api, st, $, esc, banner, canSetup, canOperate, askLogin, getStage}} ctx
 * @param {{showArea: (a: string) => void, setupArea, roomArea}} o
 */
export function mountLampFind(ctx, o) {
  const { api, st, esc, banner } = ctx;
  const bar = document.createElement('div');
  bar.id = 'lfBar'; bar.className = 'lfbar'; bar.hidden = true; bar.dataset.ac = 'room';
  bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', t('Lampe finden'));
  bar.setAttribute('aria-live', 'polite');
  document.body.append(bar);

  let run = null;   // { mode, list, i, timer, paused, from, placed, hist }
  const api_ = { dwell: 3200, refresh: 3000 };

  const cur = () => run?.list[run.i] || null;
  function identify(f) {
    if (!f) return;
    api.call('fixture.identify', { id: f.id, blinks: BLINKS }).then(() => { if (cur() === f) f.err = ''; render(); })
      .catch((e) => { f.err = e.message; if (cur() === f) render(); });
  }
  function schedule() {
    if (!run) return;
    clearTimeout(run.timer);
    if (run.paused) return;
    if (run.mode === 'where') { run.timer = setTimeout(() => { identify(cur()); schedule(); }, api_.refresh); return; }
    run.timer = setTimeout(() => go(run.i + 1, true), cur()?.err ? 900 : api_.dwell);
  }
  function go(i, auto = false) {
    if (!run) return;
    if (i >= run.list.length) {
      if (run.mode === 'which' && auto) i = 0;   /* von vorn, bis „Diese!“ oder Ende */
      else { finish(); return; }
    }
    run.i = Math.max(0, i);
    const f = cur();
    if (run.mode === 'where') { o.roomArea.select(f.showId); ctx.getStage().dirty = true; }
    identify(f); render(); schedule();
  }
  function stop() {
    if (!run) return;
    clearTimeout(run.timer);
    const s = ctx.getStage?.();
    if (s && s.placeMode) { s.placeMode = null; s.dirty = true; }
    run = null; bar.hidden = true; bar.innerHTML = '';
    document.body.classList.remove('lampfind');
  }
  function finish() {
    const r = run; stop();
    if (r.mode === 'where') banner(tn(r.placed, 'Fertig: 1 Lampe platziert.', 'Fertig: {n} Lampen platziert.'), '', 4000);
    if (r.mode === 'test') banner(t('Licht-Test fertig.'), '', 3000);
  }

  function render() {
    if (!run) return;
    const f = cur(), n = run.list.length;
    const head = { which: t('Welche Lampe ist das?'), where: t('Wo hängt sie?'), test: t('Licht-Test') }[run.mode];
    const hint = { which: t('Schau zur Decke: Wenn die gesuchte Lampe blinkt, „Diese!“ tippen.'),
      where: t('Die Lampe blinkt – im Grundriss antippen, wo sie hängt. Zwei Finger: verschieben und zoomen.'),
      test: t('Jede Lampe blinkt kurz – leuchten alle?') }[run.mode];
    bar.innerHTML = `<div class="lfhead"><b>🔎 ${esc(head)}</b><span class="muted small" data-lfcount>${t('{i} von {n}', { i: run.i + 1, n })}</span><span class="grow"></span>
        <button type="button" class="quiet" data-lf="close" aria-label="${esc(t('Lampe finden beenden'))}" title="${esc(t('Lampe finden beenden'))}">✕</button></div>
      <div class="lfname" translate="no" data-lfname>💡 ${esc(f?.name || '')}</div>
      <div class="lfsub muted small">${f ? esc(f.pooled ? t('im Vorrat') : `U${f.universe} · ${f.address}`) : ''}${f?.err ? ` · <span class="lferr">⚠ ${esc(f.err)}</span>` : ''}</div>
      <p class="small muted lfhint">${esc(hint)}</p>
      <div class="lfbtns">
        <button type="button" data-lf="prev" aria-label="${esc(t('Zurück'))}" title="${esc(t('Zurück'))}" ${run.i ? '' : 'disabled'}>◀</button>
        ${run.mode !== 'where' ? `<button type="button" data-lf="pause" aria-label="${esc(run.paused ? t('Fortsetzen') : t('Anhalten'))}" title="${esc(run.paused ? t('Fortsetzen') : t('Anhalten'))}">${run.paused ? '▶' : '⏸'}</button>` : ''}
        <button type="button" data-lf="next" title="${esc(run.mode === 'where' ? t('Diese Lampe überspringen') : t('Nächste Lampe'))}">${run.mode === 'where' ? esc(t('Überspringen')) : '▶'}</button>
        ${run.mode === 'where' ? `<button type="button" data-lf="undo" ${run.hist.length ? '' : 'disabled'} title="${esc(t('Letzten Platz zurücknehmen'))}">↶ ${esc(t('Rückgängig'))}</button>
          <span class="muted small" data-lfplaced>${esc(tn(run.placed, '1 platziert', '{n} platziert'))}</span>` : ''}
        <span class="grow"></span>
        ${run.mode === 'which' ? `<button type="button" class="primary lfthis" data-lf="this">✓ ${esc(t('Diese!'))}</button>` : ''}
        ${run.mode === 'where' ? `<button type="button" class="primary" data-lf="close">✓ ${esc(t('Fertig'))}</button>` : ''}
      </div>`;
  }
  bar.addEventListener('click', (e) => {
    const a = e.target.closest('[data-lf]')?.dataset.lf; if (!a || !run) return;
    if (a === 'close') { if (run.mode === 'where') finish(); else stop(); return; }
    if (a === 'prev') { go(run.i - 1); return; }
    if (a === 'next') { go(run.i + 1); return; }
    if (a === 'pause') { run.paused = !run.paused; if (!run.paused) identify(cur()); render(); schedule(); return; }
    if (a === 'this') { pick(cur()); return; }
    if (a === 'undo') { undo(); }
  });

  // ---------------------------------------------------------------- Welche Lampe ist das? → in der Liste markieren
  function pick(f) {
    if (!f) return;
    const from = run.from; stop();
    if (from === 'room') { o.showArea('room'); o.roomArea.select(f.showId || 'fx' + f.id); }
    else o.setupArea.selectFixture?.(f.id);
    banner(t('„{name}“ gewählt.', { name: f.name }), '', 3000);
  }

  // ---------------------------------------------------------------- Wo hängt sie? → Platz im Grundriss
  function place(x, z) {
    const f = cur(); if (!f) return;
    const sf = st.show?.fixtures.find((y) => y.id === f.showId); if (!sf) { go(run.i + 1); return; }
    const v = st.show.venue;
    run.hist.push({ i: run.i, id: sf.id, prev: { x: sf.x, y: sf.y, z: sf.z } });
    sf.x = Math.round(Math.max(-v.width / 2 - 3, Math.min(v.width / 2 + 3, x)) * 100) / 100;
    sf.z = Math.round(Math.max(-2, Math.min(v.depth + 6, z)) * 100) / 100;
    run.placed++;
    o.roomArea.save(); o.roomArea.refresh?.();
    ctx.getStage().dirty = true;
    go(run.i + 1);
  }
  function undo() {
    const h = run.hist.pop(); if (!h) return;
    const sf = st.show?.fixtures.find((y) => y.id === h.id);
    if (sf) Object.assign(sf, h.prev);
    run.placed = Math.max(0, run.placed - 1);
    o.roomArea.save(); ctx.getStage().dirty = true;
    go(h.i);
  }

  // ---------------------------------------------------------------- Start
  async function lamps() {
    const list = await api.call('fixture.list');
    return list.filter((f) => !f.pool).sort((a, b) => a.universe - b.universe || a.address - b.address)
      .map((f) => ({ ...f, showId: 'fx' + f.id }));
  }
  async function start(mode, opts = {}) {
    if (mode !== 'test' && !ctx.canSetup()) { ctx.askLogin(); return; }
    if (mode === 'test' && !ctx.canOperate()) { ctx.askLogin(); return; }
    stop();
    let list;
    try { list = opts.list || await lamps(); } catch (e) { banner(e.message, 'bad'); return; }
    if (mode === 'where' && opts.only === 'unplaced') {
      const sim = await api.call('project.extra.get', { key: 'simulator' }).catch(() => null);
      const placed = sim?.value?.fixtures || {};
      list = list.filter((f) => !Number.isFinite(placed[String(f.id)]?.x));
    }
    if (!list.length) { banner(mode === 'where' ? t('Alle Lampen haben schon einen Platz im Raum.') : t('Noch keine Lampen angelegt.'), '', 3500); return; }
    run = { mode, list, i: 0, timer: null, paused: false, from: opts.from || 'setup', placed: 0, hist: [] };
    document.body.classList.add('lampfind');
    bar.hidden = false;
    if (mode === 'where') {
      o.showArea('room');
      if (st.area !== 'room') { stop(); return; }
      document.querySelector('#roomWhat button[data-w="lamps"]:not(.on)')?.click();
      document.querySelector('#viewMode button[data-v="plan"]:not(.on)')?.click();
      const s = ctx.getStage();
      s.placeMode = { onTap: (x, z) => place(x, z) };
      s.dirty = true;
    }
    go(0);
  }
  // Bereich verlassen: „Wo hängt sie?“ endet (der Grundriss ist dann weg)
  addEventListener('ldc:place', () => { if (run?.mode === 'where' && st.area !== 'room') finish(); });

  /** Auswahl: welche Art (und bei „Wo hängt sie?“ welche Lampen) */
  async function choose(from) {
    if (!ctx.canSetup()) { ctx.askLogin(); return; }
    let all = [], unplaced = 0;
    try {
      const [list, sim] = await Promise.all([lamps(), api.call('project.extra.get', { key: 'simulator' }).catch(() => null)]);
      all = list;
      const placed = sim?.value?.fixtures || {};
      unplaced = list.filter((f) => !Number.isFinite(placed[String(f.id)]?.x)).length;
    } catch (e) { banner(e.message, 'bad'); return; }
    const dlg = document.createElement('dialog');
    dlg.className = 'lfchoose'; dlg.dataset.ac = 'room'; dlg.id = 'dlgLampFind';
    dlg.innerHTML = `<form method="dialog"><h2>🔎 ${esc(t('Lampe finden'))}</h2>
      ${all.length ? '' : `<p class="muted">${esc(t('Noch keine Lampen angelegt.'))}</p>`}
      <div class="lfopts">
        <button type="button" class="lfopt" data-lfgo="which" ${all.length ? '' : 'disabled'}><b>${esc(t('Welche Lampe ist das?'))}</b>
          <small>${esc(t('Alle Lampen blinken nacheinander, der Name steht groß da. Tippe „Diese!“, wenn die gesuchte blinkt.'))}</small></button>
        <button type="button" class="lfopt" data-lfgo="where" ${all.length ? '' : 'disabled'}><b>${esc(t('Wo hängt sie?'))}</b>
          <small>${esc(t('Eine Lampe blinkt, du tippst im Grundriss die Stelle an – so entsteht der Raum nebenbei.'))}</small></button>
      </div>
      <label class="check"><input type="checkbox" data-lfonly ${unplaced ? 'checked' : 'disabled'}> ${esc(t('nur Lampen ohne Platz im Raum ({n})', { n: unplaced }))}</label>
      <p class="small muted">${esc(tn(all.length, '1 Lampe', '{n} Lampen'))} · ${esc(t('Lampen im Vorrat blinken nicht mit.'))}</p>
      <div class="row end"><button value="cancel">${esc(t('Abbrechen'))}</button></div></form>`;
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lfgo]'); if (!b) return;
      const only = dlg.querySelector('[data-lfonly]').checked ? 'unplaced' : 'all';
      dlg.close();
      start(b.dataset.lfgo, { from, only, list: b.dataset.lfgo === 'which' ? all : undefined });
    });
    dlg.showModal();
  }

  Object.defineProperty(api_, 'active', { get: () => (run ? { mode: run.mode, i: run.i, n: run.list.length, name: cur()?.name, id: cur()?.id, placed: run.placed } : null) });
  Object.assign(api_, {
    choose, start, stop,
    /** Tests: Antippen im Grundriss ohne Zeiger nachstellen */
    tap: (x, z) => { if (run?.mode === 'where') place(x, z); },
  });
  return api_;
}
