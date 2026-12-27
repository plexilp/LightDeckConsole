// LightDeck Console – Einrichten › Geräte: Lampen duplizieren (eine oder mehrere markierte).
// Dialog im Stil von uidialog.js (eigenes <dialog>, Esc = Abbrechen, Danebentippen schließt nicht, Handy: Blatt von unten).
// Anzahl, Namen (Nummer wird weitergezählt), DMX-Zuordnung (automatisch / ab Adresse mit Abstand / in den Vorrat), Gruppen und Platz
// im Raum mitkopieren. Vorschau und Prüfung macht der Server (fixture.duplicate mit dryRun) – dieselbe Rechnung wie beim Anlegen.
// Neue Datei für LightDeck Console (Apache-2.0). API: fixture.duplicate.
import { t, tn, tServer } from './i18n.js';

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_TOTAL = 256;

/**
 * @param {{api, banner, fixtures: Array, ids: number[], universes: number, pool: number|null, groupsOf: Map<number,string[]>, placed: object|null,
 *          onDone?: () => void}} o
 */
export function openDuplicate(o) {
  const { api, banner } = o;
  const src = o.fixtures.filter((f) => o.ids.includes(f.id)).sort((a, b) => a.universe - b.universe || a.address - b.address);
  if (!src.length) return null;
  const one = src.length === 1 ? src[0] : null;
  const unis = Array.from({ length: Math.max(1, o.universes) }, (_, i) => i + 1).filter((u) => u !== o.pool);
  const maxCh = Math.max(1, ...src.map((f) => f.channels));
  const firstUni = one && !one.pool ? one.universe : unis[0];
  const nGroups = new Set(src.flatMap((f) => o.groupsOf?.get(f.id) || [])).size;
  const nPlaced = o.placed ? src.filter((f) => Number.isFinite(o.placed[String(f.id)]?.x)).length : 0;

  const dlg = document.createElement('dialog');
  dlg.id = 'dlgFxDup';
  dlg.className = 'uidlg fxdupdlg';
  dlg.setAttribute('aria-labelledby', 'fxdupT');
  const title = one ? t('„{name}“ duplizieren', { name: one.name }) : tn(src.length, '1 Lampe duplizieren', '{n} Lampen duplizieren');
  dlg.innerHTML = `<h2 id="fxdupT" class="uidlg-title">⧉ ${escHtml(title)}</h2>
    <div class="fxdupbody">
      <label class="fxdupcount">${escHtml(t('Anzahl Kopien'))} <input data-k="count" type="number" inputmode="numeric" min="1" max="64" value="1"></label>
      ${one ? '' : `<p class="muted small">${escHtml(tn(src.length, 'Je Lampe so viele Kopien.', 'Von jeder der {n} Lampen so viele Kopien.'))}</p>`}
      <fieldset class="fxdupmode"><legend>${escHtml(t('DMX-Zuordnung'))}</legend>
        <label><input type="radio" name="fxdupMode" value="auto" checked> <span>${escHtml(t('Automatisch (nächste freie Adressen)'))}</span></label>
        <label><input type="radio" name="fxdupMode" value="manual"> <span>${escHtml(t('Ab Adresse … mit Abstand …'))}</span></label>
        <div class="fxdupman" hidden>
          <label>${escHtml(t('Universe'))} <select data-k="uni">${unis.map((u) => `<option value="${u}" ${u === firstUni ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
          <label>${escHtml(t('Startadresse'))} <input data-k="addr" type="number" inputmode="numeric" min="1" max="512" value="${one && !one.pool ? Math.min(512, one.address + one.channels) : 1}"></label>
          <label>${escHtml(t('Abstand (Kanäle)'))} <input data-k="step" type="number" inputmode="numeric" min="1" max="512" value="${maxCh}"></label>
        </div>
        <label><input type="radio" name="fxdupMode" value="pool"> <span>${escHtml(t('Noch nicht zuordnen (in den Vorrat)'))}</span></label>
      </fieldset>
      <div class="fxdupprev" aria-live="polite"></div>
      <fieldset class="fxdupcopy"><legend>${escHtml(t('Mitkopieren'))}</legend>
        <label><input type="checkbox" data-k="groups" checked> <span>${escHtml(nGroups ? tn(nGroups, 'Gruppen (1 Gruppe)', 'Gruppen ({n} Gruppen)') : t('Gruppen'))}</span></label>
        <label><input type="checkbox" data-k="room" checked> <span>${escHtml(t('Platz im Raum (je Kopie 0,5 m daneben)'))}${nPlaced ? '' : ` <small class="muted">${escHtml(t('– noch nicht im Raum platziert'))}</small>`}</span></label>
        <p class="muted small">${escHtml(t('Gerätetyp und Modus werden immer übernommen.'))}</p>
      </fieldset>
      <p class="small fxdupscenes">${escHtml(t('Szenen werden nicht kopiert – die Kopien haben in vorhandenen Szenen noch keine Werte.'))}</p>
    </div>
    <div class="uidlg-btns">
      <button type="button" class="secondary" data-act="cancel">${escHtml(t('Abbrechen'))}</button>
      <button type="button" class="primary" data-act="ok" disabled>⧉ ${escHtml(t('Duplizieren'))}</button>
    </div>`;
  const q = (s) => dlg.querySelector(s);
  const prevFocus = document.activeElement;
  let seq = 0, plan = null, busy = false, timer = null, closed = false;

  const params = () => {
    const mode = q('input[name="fxdupMode"]:checked').value;
    const p = { ids: src.map((f) => f.id), count: Math.round(Number(q('[data-k="count"]').value)), addressing: mode,
      groups: q('[data-k="groups"]').checked, room: q('[data-k="room"]').checked };
    if (mode === 'manual') Object.assign(p, { universe: Number(q('[data-k="uni"]').value), address: Math.round(Number(q('[data-k="addr"]').value)), step: Math.round(Number(q('[data-k="step"]').value)) });
    return p;
  };
  const okBtn = q('[data-act="ok"]');
  function setOk(n) {
    okBtn.disabled = !plan || !plan.ok || busy;
    okBtn.textContent = '⧉ ' + (n ? tn(n, '1 Kopie anlegen', '{n} Kopien anlegen') : t('Duplizieren'));
  }
  function renderPlan(p) {
    const items = p.items || [];
    const where = (it) => (it.pool ? `📦 ${t('Vorrat')}` : `U${it.universe} · ${it.address}${it.channels > 1 ? '–' + (it.address + it.channels - 1) : ''}`);
    const bad = items.filter((it) => it.overflow || it.conflicts.length);
    const rows = items.slice(0, 40).map((it) => {
      const why = it.overflow ? (it.pool ? t('Vorrat voll') : it.address > 0 ? t('reicht über Adresse 512') : t('kein Platz')) : it.conflicts.length ? t('belegt: {list}', { list: it.conflicts.join(', ') }) : '';
      return `<li class="${why ? 'bad' : ''}"><span class="nm">${escHtml(it.name)}</span><span class="ad">${it.address > 0 ? escHtml(where(it)) : '–'}</span>${
        why ? `<span class="why">⚠ ${escHtml(why)}</span>` : it.spill ? `<span class="why warn">${escHtml(t('nächstes Universe'))}</span>` : ''}</li>`;
    }).join('') + (items.length > 40 ? `<li class="muted">${escHtml(t('… und {n} weitere', { n: items.length - 40 }))}</li>` : '');
    let note = '';
    if (bad.length) note = `<p class="bad small">⚠ ${escHtml(tn(bad.length, '1 Kopie überschneidet sich oder passt nicht – bitte Adresse oder Abstand ändern.', '{n} Kopien überschneiden sich oder passen nicht – bitte Adresse oder Abstand ändern.'))}</p>`;
    else if (p.spill) note = `<p class="warn small">${escHtml(t('Im Universe der Vorlage ist nicht genug Platz – ein Teil der Kopien kommt ins nächste Universe.'))}</p>`;
    else if (p.poolCreate) note = `<p class="muted small">${escHtml(t('Der Vorrat wird dafür angelegt (eigenes Universe ohne Ausgang).'))}</p>`;
    q('.fxdupprev').innerHTML = `<ul class="fxduplist">${rows}</ul>${note}`;
    q('.fxdupprev').classList.toggle('bad', !!bad.length);
  }
  async function preview() {
    clearTimeout(timer); timer = null;
    const my = ++seq, p = params();
    const total = p.count * src.length;
    plan = null; setOk(0);
    if (!(p.count >= 1 && p.count <= 64)) { q('.fxdupprev').innerHTML = `<p class="bad small">⚠ ${escHtml(t('Anzahl 1–64'))}</p>`; return; }
    if (total > MAX_TOTAL) { q('.fxdupprev').innerHTML = `<p class="bad small">⚠ ${escHtml(t('Höchstens {n} neue Lampen auf einmal', { n: MAX_TOTAL }))}</p>`; return; }
    try {
      const r = await api.call('fixture.duplicate', { ...p, dryRun: true });
      if (my !== seq || closed) return;
      plan = r; renderPlan(r); setOk(r.items.length);
    } catch (err) {
      if (my !== seq || closed) return;
      q('.fxdupprev').innerHTML = `<p class="bad small">⚠ ${escHtml(tServer(err.message))}</p>`;
    }
  }
  const later = () => { clearTimeout(timer); plan = null; setOk(0); timer = setTimeout(preview, 150); };
  dlg.addEventListener('input', (e) => { if (e.target.matches('input[type="number"]')) later(); });
  dlg.addEventListener('change', (e) => {
    if (e.target.name === 'fxdupMode') q('.fxdupman').hidden = e.target.value !== 'manual';
    if (e.target.matches('input, select')) later();
  });
  function close() {
    if (closed) return;
    closed = true; clearTimeout(timer);
    if (dlg.open) dlg.close();
    dlg.remove();
    if (prevFocus?.isConnected) prevFocus.focus?.({ preventScroll: true });
  }
  async function submit() {
    if (busy || !plan?.ok) return;
    if (timer) { await preview(); if (!plan?.ok) return; }
    busy = true; setOk(plan.items.length);
    try {
      const r = await api.call('fixture.duplicate', params());
      close();
      const n = r.fixtures.length;
      banner(tn(n, '1 Kopie angelegt.', '{n} Kopien angelegt.') + (r.spill ? ' ' + t('Ein Teil liegt im nächsten Universe.') : '')
        + (params().addressing === 'pool' ? ' ' + t('Sie liegen im Vorrat (DMX-Plan).') : '') + ' ' + t('Rückgängig über ☰.'));
      setTimeout(() => banner(''), 5000);
      o.onDone?.(r);
    } catch (err) {
      busy = false;
      if (err.code === 'conflict' && err.data) { plan = err.data; renderPlan(plan); }
      else q('.fxdupprev').insertAdjacentHTML('beforeend', `<p class="bad small">⚠ ${escHtml(tServer(err.message))}</p>`);
      setOk(plan?.items?.length || 0);
    }
  }
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (b) { if (b.dataset.act === 'ok') submit(); else close(); return; }
    if (e.target === dlg) {   /* Danebentippen: offen lassen, kurz anstupsen (wie uidialog.js) */
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { dlg.classList.remove('nudge'); void dlg.offsetWidth; dlg.classList.add('nudge'); }
    }
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Enter' && e.target.matches('input[type="number"]') && !e.repeat) { e.preventDefault(); submit(); }
  });
  dlg.addEventListener('close', () => close());
  document.body.append(dlg);
  dlg.showModal();
  const cnt = q('[data-k="count"]'); cnt.focus(); cnt.select();
  preview();
  return { close, el: dlg, preview };
}
