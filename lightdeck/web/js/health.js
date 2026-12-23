// LightDeck Console – Wartung und Warnungen: Hinweis in der Kopfzeile (DMX-Ausgang fehlt, Wartung fällig) und
// Betriebsstunden je Lampe unter Einrichten › Geräte. Neue Datei für LightDeck Console (Apache-2.0).
// API: health.get, health.hours.reset, health.service.set; Ereignis health.state (Thema "engine").
import { t, locale, tServer } from './i18n.js';
import { uiConfirm } from './uidialog.js';

const DISMISS = 'ldc.health.dismissed';
const keyOf = (w) => `${w.kind}:${w.universe ?? ''}:${w.fixture ?? ''}`;

/**
 * @param {{api, $, esc, banner}} ctx
 * @param {{ openIo: () => void }} opts
 */
export function mountHealth(ctx, opts) {
  const { api, $, esc, banner } = ctx;
  let warnings = [], seen = new Set(), first = true;
  const dismissed = () => new Set(JSON.parse(localStorage.getItem(DISMISS) || '[]'));

  // Kopfzeile: ⚠ mit Anzahl, nur wenn es (nicht ausgeblendete) Hinweise gibt
  const chip = document.createElement('button');
  chip.id = 'tHealth'; chip.className = 'healthchip'; chip.hidden = true; chip.title = t('Hinweise: DMX-Ausgang, Wartung');
  ($('#tEdit') || $('#tMenu')).before(chip);   /* Kopfzeile: ⚠ vor ✎ Bearbeiten, 🧰 und ☰ */
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgHealth'; dlg.className = 'wide';
  document.body.append(dlg);

  function show(list) {
    warnings = list || [];
    const d = dismissed();
    const active = warnings.filter((w) => !d.has(keyOf(w)));
    chip.hidden = !active.length;
    chip.textContent = `⚠ ${active.length}`;
    chip.classList.toggle('bad', active.some((w) => w.kind === 'missing'));
    // neu dazugekommen (z. B. Adapter abgesteckt): einmal deutlich melden
    const fresh = active.filter((w) => !seen.has(keyOf(w)) && w.kind === 'missing');
    if (!first && fresh.length) banner('⚠ ' + fresh.map((w) => tServer(w.text)).join(' · '), 'bad');
    seen = new Set(warnings.map(keyOf)); first = false;
    if (dlg.open) renderDlg();
  }
  function renderDlg() {
    const d = dismissed();
    dlg.innerHTML = `<form method="dialog"><h3>${t('Hinweise')}</h3>
      ${warnings.length ? `<ul class="healthlist">${warnings.map((w) => `<li class="${w.kind} ${d.has(keyOf(w)) ? 'off' : ''}"><span>${esc(tServer(w.text))}</span>
        ${w.kind !== 'service' ? `<button type="button" data-io>${t('DMX-Ausgang einrichten …')}</button>` : ''}
        <button type="button" data-dismiss="${esc(keyOf(w))}">${d.has(keyOf(w)) ? t('wieder zeigen') : t('ausblenden')}</button></li>`).join('')}</ul>`
        : `<p class="muted">${t('Alles in Ordnung.')}</p>`}
      <p class="small muted">${t('DMX ist eine Einbahnstraße: Lampen melden nicht zurück, ob sie leuchten. Geprüft wird, ob der Ausgang (USB-Adapter, Art-Net …) da ist.')}
        ${t('„Ausblenden“ merkt sich dieser Browser – z. B. auf einem Testgerät ohne Adapter.')}</p>
      <div class="row"><span class="grow"></span><button value="ok" class="primary">${t('Schließen')}</button></div></form>`;
  }
  chip.onclick = () => { renderDlg(); dlg.showModal(); };
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-io]')) { dlg.close(); opts.openIo(); return; }
    const k = e.target.closest('[data-dismiss]')?.dataset.dismiss;
    if (k) { const d = dismissed(); if (d.has(k)) d.delete(k); else d.add(k); localStorage.setItem(DISMISS, JSON.stringify([...d])); show(warnings); renderDlg(); }
  });
  api.on('health.state', (s) => show(s.warnings));
  const refresh = () => api.call('health.get').then((r) => show(r.warnings)).catch(() => {});

  // ---------------------------------------------------------------- Einrichten › Geräte: Betriebsstunden
  function mountHours(box) {
    box.innerHTML = `<details class="hours"><summary>${t('Wartung – Betriebsstunden je Lampe')}</summary>
      <p class="small muted">${t('Gezählt wird, solange eine Lampe leuchtet (Helligkeit oder Farbe über 0). Nach dem Tausch eines Leuchtmittels oder der Lampe „zurücksetzen“.')}</p>
      <div class="row"><label>${t('Hinweis „Wartung fällig“ nach {input} Stunden', { input: '<input type="number" data-svc min="0" max="100000" step="50" class="tiny">' })}</label><span class="muted small">${t('(0 = kein Hinweis)')}</span></div>
      <table class="fxtable"><thead><tr><th>${t('Lampe')}</th><th>${t('Betriebsstunden')}</th><th></th></tr></thead><tbody data-rows></tbody></table></details>`;
    const det = box.querySelector('details');
    async function load() {
      try {
        const r = await api.call('health.get');
        show(r.warnings);
        const svc = r.serviceHours;
        box.querySelector('[data-svc]').value = svc;
        box.querySelector('[data-rows]').innerHTML = r.lamps.map((l) => `<tr data-id="${l.id}" class="${svc && l.hours >= svc ? 'due' : ''}"><td>${esc(l.name)}</td>
          <td>${l.hours.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h${svc && l.hours >= svc ? ' ⚠' : ''}</td>
          <td><button type="button" data-reset="${l.id}" title="${t('Zähler auf 0 (nach Tausch)')}">${t('zurücksetzen')}</button></td></tr>`).join('')
          || `<tr><td colspan="3" class="muted">${t('Noch keine Lampen.')}</td></tr>`;
      } catch (e) { if (e.code !== 'closed') banner(e.message, 'bad'); }
    }
    det.addEventListener('toggle', () => { if (det.open) load(); });
    box.addEventListener('change', async (e) => {
      if (!e.target.matches('[data-svc]')) return;
      try { await api.call('health.service.set', { hours: Math.max(0, Number(e.target.value) || 0) }); load(); } catch (err) { banner(err.message, 'bad'); }
    });
    box.addEventListener('click', async (e) => {
      const id = e.target.closest('[data-reset]')?.dataset.reset; if (!id) return;
      const name = e.target.closest('tr').firstElementChild.textContent;
      if (!(await uiConfirm(t('Betriebsstunden von „{name}“ auf 0 setzen?', { name }), { danger: true, ok: t('Auf 0 setzen') }))) return;
      try { await api.call('health.hours.reset', { id: Number(id) }); load(); } catch (err) { banner(err.message, 'bad'); }
    });
    return { refresh() { if (det.open) load(); } };
  }

  return { refresh, mountHours };
}
