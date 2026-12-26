// LightDeck Console – DMX-Plan: alle 512 Kanäle eines Universes als Raster, Lampen als farbige Blöcke.
// Lampe ziehen (Maus oder Finger) oder antippen und dann auf einen Kanal tippen = neue Startadresse.
// Grün = frei, Rot = überschneidet sich mit einer anderen Lampe. Dazu DIP-Schalter-Hilfe und „Lückenlos verteilen“.
// „Vorrat“ über dem Raster: Lampen, die gerade nicht hängen, hierher ziehen (behalten Szenen, Gruppen, Platz im Raum) und von dort
// wieder auf eine freie Adresse. Technisch ein eigenes Universe ohne Ausgang (ldcapi_pool.cpp), Adressen dort lückenlos.
// Neue Datei für LightDeck Console (Apache-2.0). API: fixture.update (universe/address, force), fixture.pool, fixture.identify.
import { t, tn } from './i18n.js';
import { uiConfirm } from './uidialog.js';

const hue = (id) => 30 + (id * 67) % 290;   // ohne Rot – Rot heißt Konflikt

/** DIP-Schalter 1–9 für eine DMX-Startadresse (Schalter n = 2^(n-1)) */
export function dipSwitches(address) {
  return Array.from({ length: 9 }, (_, i) => ((address >> i) & 1) === 1);
}

/**
 * @param {{api, esc, banner}} ctx
 * @param {HTMLElement} box
 * @param {{ reload: () => void }} opts
 */
export function mountPatchGrid(ctx, box, opts) {
  const { api, esc, banner } = ctx;
  let fixtures = [], universes = 1, uni = 1, sel = null, drag = null, pool = null;
  const OPEN = 'ldc.patchgrid', POOL_OPEN = 'ldc.patchgrid.pool';
  box.innerHTML = `<details class="pgrid" ${localStorage.getItem(OPEN) === 'zu' ? '' : 'open'}>
      <summary>${t('DMX-Plan – Lampen per Ziehen zuordnen')}</summary>
      <p class="muted small">${t('Eine Lampe <b>auf einen Kanal ziehen</b> – oder <b>antippen</b> und dann auf den Kanal tippen, an dem sie beginnen soll.\n        Beim Ziehen zeigt <span class="okc">Grün</span>, dass die Kanäle frei sind, <span class="badc">Rot</span> eine Überschneidung.')}</p>
      <div class="row pgtools"><span data-unis class="seg"></span><span class="grow"></span>
        <button type="button" data-pack title="${t('Alle Lampen dieses Universes in ihrer Reihenfolge ab Kanal 1 ohne Lücken hintereinander legen')}">${t('⇤ Lückenlos verteilen')}</button></div>
      <details class="pgpool" data-poolbox ${localStorage.getItem(POOL_OPEN) === 'zu' ? '' : 'open'}>
        <summary><span class="pgpooltitle">📦 ${t('Vorrat')}</span> <span class="pgbadge" data-poolcount>0</span>
          <small class="muted">${t('Lampen, die gerade nicht hängen')}</small></summary>
        <div class="pgpoollist" data-poollist></div>
      </details>
      <div class="pgsel" data-sel hidden></div>
      <div class="pgwrap"><div class="pgcells" data-cells></div></div>
    </details>`;
  const q = (k) => box.querySelector(`[data-${k}]`);
  box.querySelector('details').addEventListener('toggle', (e) => { if (e.target === e.currentTarget) localStorage.setItem(OPEN, e.target.open ? 'auf' : 'zu'); });
  q('poolbox').addEventListener('toggle', (e) => { e.stopPropagation(); localStorage.setItem(POOL_OPEN, e.target.open ? 'auf' : 'zu'); });
  const pooled = () => fixtures.filter((f) => f.pool).sort((a, b) => a.address - b.address);
  /** nächste freie Startadresse im aktuellen Universe für f (null = kein Platz), ab `from` und sonst ab 1 */
  function nextFree(f, u, from = 1) {
    const n = Math.max(1, f.channels);
    for (const start of [from, 1]) for (let a = start; a + n - 1 <= 512; a++) if (!overlaps(f, u, a).length) return a;
    return null;
  }
  const cols = () => (q('cells').clientWidth || box.clientWidth) >= 640 ? 32 : 16;
  const inUni = () => fixtures.filter((f) => f.universe === uni);
  const overlaps = (f, u, a) => fixtures.filter((o) => o.id !== f.id && o.universe === u && a < o.address + Math.max(1, o.channels) && o.address < a + Math.max(1, f.channels));

  function render() {
    const C = cols(), rows = Math.ceil(512 / C);
    const unis = Math.max(universes, ...fixtures.filter((f) => !f.pool).map((f) => f.universe), 1);
    const list = Array.from({ length: unis }, (_, i) => i + 1).filter((u) => u !== pool);
    if (!list.includes(uni)) uni = list[0] || 1;
    q('unis').innerHTML = list.map((u) => `<button type="button" data-u="${u}" class="${u === uni ? 'on' : ''}">${t('Universe {n}', { n: u })}
      <small>${fixtures.filter((f) => f.universe === u).reduce((n, f) => n + f.channels, 0)}/512</small></button>`).join('');
    let cells = '';
    for (let ch = 1; ch <= 512; ch++) cells += `<i data-ch="${ch}" class="${(ch - 1) % C === 0 ? 'rowstart' : ''}">${ch === 1 || (ch - 1) % C === 0 || ch % 8 === 1 ? ch : ''}</i>`;
    // Lampen als Blöcke über dem Raster, je Zeile ein Stück
    let blocks = '';
    for (const f of inUni()) {
      const n = Math.max(1, f.channels), bad = overlaps(f, f.universe, f.address).length > 0;
      for (let a = f.address; a < Math.min(513, f.address + n);) {
        const col = (a - 1) % C, row = Math.floor((a - 1) / C), len = Math.min(C - col, f.address + n - a, 513 - a);
        blocks += `<b class="pfx ${sel === f.id ? 'sel' : ''} ${bad ? 'bad' : ''} ${a === f.address ? 'first' : ''}" data-fid="${f.id}" data-off="${a - f.address}"
          style="--h:${hue(f.id)};left:calc(${col} * 100% / ${C});top:calc(${row} * var(--rowh));width:calc(${len} * 100% / ${C} - 2px)"
          title="${t('{name} · Kanal {from}–{to}', { name: esc(f.name), from: f.address, to: f.address + n - 1 })}">${a === f.address ? `<small class="rng">${f.address}${n > 1 ? `<em>–${f.address + n - 1}</em>` : ''}</small><span>${esc(f.name)}</span>` : len >= 3 ? `<span class="cont">… ${esc(f.name)}</span>` : ''}</b>`;
        a += len;
      }
    }
    q('cells').style.setProperty('--cols', C);
    q('cells').style.setProperty('--rows', rows);
    q('cells').innerHTML = cells + blocks;
    renderPool();
    renderSel();
  }
  function renderPool() {
    const list = pooled();
    q('poolcount').textContent = String(list.length);
    q('poolcount').classList.toggle('zero', !list.length);
    q('poollist').innerHTML = list.map((f) => `<b class="pfx pchip ${sel === f.id ? 'sel' : ''}" data-fid="${f.id}" style="--h:${hue(f.id)}"
        title="${esc(t('{name} – im Vorrat. Auf einen freien Kanal ziehen oder antippen und dann auf den Kanal tippen.', { name: f.name }))}"><span>${esc(f.name)}</span><small>${esc(tn(f.channels, '1 Kanal', '{n} Kanäle'))}</small></b>`).join('')
      || `<p class="pgpoolempty muted small">${t('Leer. Eine Lampe aus dem Raster hierher ziehen (oder antippen › „📦 In den Vorrat“), um sie zu parken – sie behält Szenen, Gruppen und Platz im Raum.')}</p>`;
  }
  function renderSel() {
    const f = fixtures.find((x) => x.id === sel);
    const el = q('sel');
    if (!f) { el.hidden = true; el.innerHTML = ''; return; }
    if (f.pool) {
      el.hidden = false;
      el.innerHTML = `<b>${esc(f.name)}</b> <span class="muted">${esc(f.manufacturer)} ${esc(f.model)} · ${tn(f.channels, '1 Kanal', '{n} Kanäle')}</span>
        <span class="fxchip pool">📦 ${t('im Vorrat')}</span><span class="grow"></span>
        <span class="muted small">${t('Jetzt auf einen Kanal tippen, um sie dorthin zu legen.')}</span><button type="button" data-unsel>${t('Fertig')}</button>`;
      return;
    }
    const dips = dipSwitches(f.address);
    el.hidden = false;
    const addr3 = String(f.address).padStart(3, '0');
    el.innerHTML = `<b>${esc(f.name)}</b> <span class="muted">${esc(f.manufacturer)} ${esc(f.model)} · ${tn(f.channels, '1 Kanal', '{n} Kanäle')}</span>
      <span>${t('Universe {universe}, Kanal <b>{from}</b>–{to}', { universe: f.universe, from: f.address, to: f.address + Math.max(1, f.channels) - 1 })}</span>
      <span class="muted small">${t('An der Lampe: Anzeige <b>d{addr}</b> bzw. <b>A{addr}</b> oder DIP-Schalter:', { addr: addr3 })}</span>
      <span class="dip" title="${t('DIP-Schalter: oben = ON')}">${dips.map((on, i) => `<i class="${on ? 'on' : ''}"><em></em><small>${i + 1}</small></i>`).join('')}</span>
      <span class="grow"></span><span class="muted small">${t('Jetzt auf einen Kanal tippen, um sie dorthin zu legen.')}</span>
      <button type="button" data-ident="${f.id}" title="${t('Lampe blinken lassen')}">💡</button><button type="button" data-topool="${f.id}" data-role="technician" title="${t('Hängt gerade nicht: in den Vorrat legen (behält Szenen, Gruppen und Platz im Raum)')}">📦 ${t('In den Vorrat')}</button><button type="button" data-unsel>${t('Fertig')}</button>`;
  }

  /** in den Vorrat (fixture.pool) */
  async function toPool(f) {
    if (f.pool) return;
    try {
      await api.call('fixture.pool', { ids: [f.id] });
      f.pool = true; if (sel === f.id) sel = null;
      banner(t('„{name}“ liegt jetzt im Vorrat.', { name: f.name }) + ' ' + t('Rückgängig über ☰.')); setTimeout(() => banner(''), 3000);
      render();
    } catch (err) { banner(err.message, 'bad'); }
    opts.reload();
  }
  /** aus dem Vorrat auf eine Adresse: belegt → nächste freie Adresse anbieten (nie überschneiden) */
  async function fromPool(f, u, a) {
    const n = Math.max(1, f.channels);
    a = Math.max(1, Math.min(512 - n + 1, a));
    const hit = overlaps(f, u, a);
    if (hit.length) {
      const free = nextFree(f, u, a);
      const msg = t('Kanal {from}–{to} ist schon belegt: {names}.', { from: a, to: a + n - 1, names: hit.map((o) => t('„{name}“', { name: o.name })).join(', ') });
      if (!free) { banner(msg + ' ' + t('In Universe {universe} ist kein Platz mehr frei.', { universe: u }), 'bad'); return; }
      if (!(await uiConfirm(msg + '\n' + t('Stattdessen auf die nächste freie Adresse {address} legen?', { address: free }), { ok: t('Auf {address} legen', { address: free }) }))) return;
      a = free;
    }
    try {
      await api.call('fixture.update', { id: f.id, universe: u, address: a });
      Object.assign(f, { universe: u, address: a, pool: false }); sel = null;
      render();
    } catch (err) { banner(err.message, 'bad'); }
    opts.reload();
  }
  async function move(f, u, a) {
    if (f.pool) return fromPool(f, u, a);
    a = Math.max(1, Math.min(512 - Math.max(1, f.channels) + 1, a));
    if (f.universe === u && f.address === a) return;
    const hit = overlaps(f, u, a);
    if (hit.length && !(await uiConfirm(t('Kanal {from}–{to} überschneidet sich mit {names}. Trotzdem dorthin legen?', { from: a, to: a + f.channels - 1, names: hit.map((o) => t('„{name}“', { name: o.name })).join(', ') }), { ok: t('Trotzdem dorthin legen') }))) return;
    try {
      await api.call('fixture.update', hit.length ? { id: f.id, universe: u, address: a, force: true } : { id: f.id, rev: f.rev, universe: u, address: a });
      f.universe = u; f.address = a;   // sofort zeigen, das Neuladen bestätigt
      render();
    } catch (err) { banner(err.message, 'bad'); }
    opts.reload();
  }

  // ---------------------------------------------------------------- Ziehen (Maus und Finger)
  /** Kanal unter einem Punkt – aus der Lage im Raster berechnet (auch wenn dort eine andere Lampe liegt) */
  function chAt(x, y) {
    const g = q('cells'), r = g.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    const C = Number(g.style.getPropertyValue('--cols')) || cols();
    const rh = g.querySelector('i')?.getBoundingClientRect().height || 26;
    const ch = Math.floor((y - r.top) / rh) * C + Math.min(C - 1, Math.floor((x - r.left) / (r.width / C))) + 1;
    return ch >= 1 && ch <= 512 ? ch : null;
  }
  function preview(f, start) {
    box.querySelectorAll('.pgcells i.ok, .pgcells i.no').forEach((c) => c.classList.remove('ok', 'no'));
    if (start == null) return;
    const n = Math.max(1, f.channels), cls = overlaps(f, uni, start).length || start + n - 1 > 512 ? 'no' : 'ok';
    for (let ch = start; ch < Math.min(513, start + n); ch++) box.querySelector(`.pgcells i[data-ch="${ch}"]`)?.classList.add(cls);
  }
  /** liegt der Punkt über dem Vorrat (auch zugeklappt: Kopfzeile)? */
  function overPool(x, y) {
    const r = q('poolbox').getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  // Mitlaufendes Schild beim Ziehen (Name der Lampe) und Rand-Scrollen, damit Vorrat und Raster auch auf dem Handy erreichbar sind
  let ghost = null, scrollTimer = null, lastY = 0;
  function showGhost(f, x, y) {
    if (!ghost) { ghost = document.createElement('div'); ghost.className = 'pgghost'; ghost.setAttribute('aria-hidden', 'true'); document.body.append(ghost); }
    ghost.textContent = f.name; ghost.style.setProperty('--h', hue(f.id));
    ghost.style.transform = `translate(${Math.round(x + 12)}px, ${Math.round(y - 34)}px)`;
  }
  function hideGhost() { ghost?.remove(); ghost = null; clearInterval(scrollTimer); scrollTimer = null; }
  function edgeScroll(y) {
    lastY = y;
    const edge = 56, h = window.innerHeight;
    if ((y < edge || y > h - edge) && !scrollTimer) scrollTimer = setInterval(() => {
      if (!drag) { clearInterval(scrollTimer); scrollTimer = null; return; }
      const v = lastY < edge ? -14 : lastY > h - edge ? 14 : 0;
      if (!v) { clearInterval(scrollTimer); scrollTimer = null; return; }
      window.scrollBy(0, v);
    }, 30);
  }
  function beginDrag(x, y, pointerId, b, f, touch) {
    // welcher Kanal der Lampe wurde gegriffen? (damit sie beim Ziehen nicht springt) – aus dem Vorrat: am Anfang
    const under = f.pool ? null : chAt(x, y);
    const grab = under ? under - f.address : 0;
    drag = { f, grab: Math.max(0, Math.min(f.channels - 1, grab)), x, y, moved: false, start: null, toPool: false, touch };
    try { b.setPointerCapture(pointerId); } catch { /* ohne Zeiger */ }
  }
  // Touch: wischen = scrollen, antippen = auswählen, kurz halten (0,3 s) = anheben und ziehen
  let armed = null;
  const disarm = () => { if (armed) { clearTimeout(armed.timer); box.querySelectorAll('.pfx.held').forEach((x) => x.classList.remove('held')); armed = null; } };
  box.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.pfx'); if (!b || (e.button !== undefined && e.button !== 0)) return;
    if (!api.can('technician')) return;
    const f = fixtures.find((x) => x.id === Number(b.dataset.fid)); if (!f) return;
    if (e.pointerType === 'touch') {
      disarm();
      armed = { x: e.clientX, y: e.clientY, f, timer: setTimeout(() => {
        const a = armed; armed = null; if (!a) return;
        navigator.vibrate?.(15);
        box.querySelectorAll(`.pfx[data-fid="${f.id}"]`).forEach((x) => x.classList.add('held'));
        beginDrag(a.x, a.y, e.pointerId, b, f, true);
      }, 300) };
      return;
    }
    beginDrag(e.clientX, e.clientY, e.pointerId, b, f, false);
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => { if (armed && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 10) disarm(); });
  window.addEventListener('pointerup', () => { if (armed) { const f = armed.f; disarm(); sel = sel === f.id ? null : f.id; render(); } });
  window.addEventListener('pointercancel', disarm);
  box.addEventListener('touchmove', (e) => { if (drag?.touch && e.cancelable) e.preventDefault(); }, { passive: false });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    if (!drag.moved) { drag.moved = true; box.classList.add('dragging'); }
    box.querySelectorAll(`.pfx[data-fid="${drag.f.id}"]`).forEach((x) => x.classList.add('lift'));
    showGhost(drag.f, e.clientX, e.clientY);
    edgeScroll(e.clientY);
    drag.toPool = !drag.f.pool && overPool(e.clientX, e.clientY);
    q('poolbox').classList.toggle('drop', drag.toPool);
    const ch = drag.toPool ? null : chAt(e.clientX, e.clientY);
    drag.start = ch ? Math.max(1, ch - drag.grab) : null;
    preview(drag.f, drag.start);
  });
  const endDrag = (cancel) => {
    if (!drag) return;
    const d = drag; drag = null;
    box.classList.remove('dragging');
    preview(null, null);
    hideGhost();
    q('poolbox').classList.remove('drop');
    box.querySelectorAll('.pfx.lift, .pfx.held').forEach((x) => x.classList.remove('lift', 'held'));
    if (!d.moved) { sel = sel === d.f.id ? null : d.f.id; render(); return; }   // Antippen = auswählen
    if (cancel) return;
    if (d.toPool) toPool(d.f);
    else if (d.start != null) move(d.f, uni, d.start);
  };
  window.addEventListener('pointerup', () => endDrag(false));
  window.addEventListener('pointercancel', () => endDrag(true));

  box.addEventListener('click', async (e) => {
    const u = e.target.closest('[data-u]');
    if (u) { uni = Number(u.dataset.u); render(); return; }
    const ident = e.target.closest('[data-ident]')?.dataset.ident;
    if (ident) { api.call('fixture.identify', { id: Number(ident) }).catch((err) => banner(err.message, 'bad')); return; }
    if (e.target.closest('[data-unsel]')) { sel = null; render(); return; }
    if (e.target.closest('[data-pack]')) { pack(); return; }
    const tp = e.target.closest('[data-topool]')?.dataset.topool;
    if (tp && api.can('technician')) { const f = fixtures.find((x) => x.id === Number(tp)); if (f) toPool(f); return; }
    // Lampe gewählt, dann leeren Kanal antippen: dorthin legen (auch in ein anderes Universe)
    const c = e.target.closest('.pgcells i[data-ch]');
    const f = fixtures.find((x) => x.id === sel);
    if (c && f && api.can('technician')) move(f, uni, Number(c.dataset.ch));
  });
  // Vorschau beim Antippen-Modus: Maus über dem Raster
  box.addEventListener('pointerover', (e) => {
    if (drag || !sel || e.pointerType === 'touch') return;
    const c = e.target.closest('.pgcells i[data-ch]'); const f = fixtures.find((x) => x.id === sel);
    if (c && f) preview(f, Number(c.dataset.ch));
  });
  box.addEventListener('pointerleave', () => { if (!drag) preview(null, null); });

  async function pack() {
    const list = inUni().slice().sort((a, b) => a.address - b.address || a.id - b.id);
    if (!list.length) return;   /* Vorrat: packt der Server selbst */
    const total = list.reduce((n, f) => n + Math.max(1, f.channels), 0);
    if (total > 512) { banner(t('Die Lampen in Universe {universe} brauchen {total} Kanäle – mehr als 512.', { universe: uni, total }), 'bad'); return; }
    if (!(await uiConfirm(tn(list.length, '1 Lampe in Universe {universe} ab Kanal 1 lückenlos hintereinander legen (Reihenfolge bleibt)? Die Adressen an den Lampen müssen danach neu eingestellt werden.',
      '{n} Lampen in Universe {universe} ab Kanal 1 lückenlos hintereinander legen (Reihenfolge bleibt)? Die Adressen an den Lampen müssen danach neu eingestellt werden.', { universe: uni }), { danger: true, ok: t('Neu verteilen') }))) return;
    let a = 1;
    try {
      for (const f of list) {
        if (f.address !== a) await api.call('fixture.update', { id: f.id, universe: uni, address: a, force: true });
        a += Math.max(1, f.channels);
      }
      banner(t('Adressen neu verteilt.')); setTimeout(() => banner(''), 2500);
    } catch (err) { banner(err.message, 'bad'); }
    opts.reload();
  }

  let lastW = 0;
  new ResizeObserver(() => { const w = q('cells').clientWidth; if (w && (w >= 640) !== (lastW >= 640)) render(); lastW = w; }).observe(box);

  return {
    /** neue Geräteliste aus fixture.list */
    set(list, uniCount, poolUni = null) {
      fixtures = list.map((f) => ({ ...f })); universes = uniCount; pool = poolUni;
      if (sel && !fixtures.some((f) => f.id === sel)) sel = null;
      if (!drag) render();
    },
  };
}
