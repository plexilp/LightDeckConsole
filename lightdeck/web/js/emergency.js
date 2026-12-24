// LightDeck Console – Notfall-Looks (Konzept lightdeck/docs/KONZEPT-IDEEN-2.md, Abschnitt 6): 1–4 Rettungs-Stimmungen, immer erreichbar.
// Neue Datei für LightDeck Console (Apache-2.0).
// Knopf „🆘“ neben Blackout/„Alles aus“ (alle Bereiche, auch Kiosk) öffnet einen großen Auswahl-Dialog. Ein Look stoppt alles andere
// (wie „Alles aus“ mit dessen Ausblendzeit), hebt einen Blackout auf und startet dann – das macht der Server (emergency.go,
// lightdeck/server/ldcapi_emergency.cpp), daher geht es auch per Taste/Numpad/MIDI ohne offenen Browser (Tasten & Regler).
// Einstellung in Einrichten › DMX & Eingänge, gespeichert im Projekt (project.extra "emergency" über emergency.set).
import { t, tServer } from './i18n.js';
import { fnOptions } from './fnselect.js';

const MAX = 4;

/** Knopf und Auswahl-Dialog. @param {{api, $, esc, banner, canOperate, askLogin}} ctx  @param {{openSetup: () => void}} nav */
export function mountEmergency(ctx, nav = {}) {
  const { api, $, esc, banner } = ctx;
  const btn = $('#bSos');
  let looks = [];
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgSos'; dlg.className = 'sosdlg';
  document.body.append(dlg);

  function update() {
    // ohne eingerichtete Looks nur für Techniker sichtbar (zum Einrichten) – Bediener sehen keinen leeren Knopf
    btn.hidden = !api.role || api.role === 'none' || (!looks.length && !api.can('technician'));
    btn.classList.toggle('sosempty', !looks.length);   /* nicht „empty“: das ist eine allgemeine Klasse für leere Listen (ganze Breite) */
  }
  async function load() {
    try { looks = (await api.call('emergency.list')).looks || []; } catch { looks = []; }
    update();
    if (dlg.open) render();
  }
  function render() {
    dlg.innerHTML = `<h2>🆘 ${t('Notfall-Look')}</h2>
      <p class="muted small">${t('Stoppt alles, was gerade läuft (wie „Alles aus“), hebt einen Blackout auf und startet den gewählten Look.')}</p>
      <div class="soslist">${looks.map((l) => `<button type="button" class="sosgo" data-i="${l.index}" ${l.valid ? '' : 'disabled'}>
        <b class="sosn">${l.index}</b><span class="sosname">${esc(l.name)}</span>${l.valid ? '' : `<small class="bad">${t('Funktion fehlt')}</small>`}</button>`).join('')
        || `<p class="muted">${t('Noch keine Notfall-Looks eingerichtet – unter Einrichten › DMX & Eingänge.')}</p>`}</div>
      <div class="row end">${api.can('technician') ? `<button type="button" data-sossetup>${t('⚙ Einrichten')}</button>` : ''}<button type="button" data-sosclose>${t('Schließen')}</button></div>`;
  }
  async function go(index) {
    if (!ctx.canOperate()) { dlg.close(); ctx.askLogin(); return; }
    try {
      const r = await api.call('emergency.go', { index });
      dlg.close();
      banner(t('🆘 Notfall-Look „{name}“ läuft – alles andere ist aus.', { name: r.name })); setTimeout(() => banner(''), 4000);
    } catch (e) { banner(t('Notfall-Look: {error}', { error: tServer(e.message) }), 'bad'); }
  }
  btn.addEventListener('click', async () => { render(); dlg.showModal(); await load(); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-sosclose]')) { dlg.close(); return; }
    if (e.target.closest('[data-sossetup]')) { dlg.close(); nav.openSetup?.(); return; }
    const b = e.target.closest('.sosgo[data-i]');
    if (b && !b.disabled) go(Number(b.dataset.i));
  });
  api.on('open', load);
  api.on('project.extra', (d) => { if (!d?.key || d.key === 'emergency') load(); });
  return { load, update };
}

/** Einstellung in Einrichten › DMX & Eingänge: bis zu 4 Looks (Funktion + Name). @param {{api, $, esc, banner}} ctx */
export function mountEmergencySettings(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#ioEmergency');
  let looks = [], fns = [];
  function render() {
    const tech = api.can('technician');
    box.innerHTML = `<h3>🆘 ${t('Notfall-Looks')}</h3>
      <p class="muted small">${t('Bis zu 4 Rettungs-Stimmungen (z. B. „Saallicht“, „Bühne hell“) – immer über den Knopf 🆘 neben „Alles aus“ erreichbar, auch im Kiosk. Ein Notfall-Look stoppt alles andere (mit der Ausblendzeit von „Alles aus“), hebt Blackout auf und startet dann. Unter „Tasten & Regler“ auch auf eine Taste legbar.')}</p>
      <ol class="soslooks">${looks.map((l, i) => `<li data-i="${i}">
        <select data-k="function" aria-label="${t('Funktion')}" ${tech ? '' : 'disabled'}>${fnOptions(fns, { selected: l.function, empty: t('– Funktion wählen –') })}</select>
        <input data-k="name" value="${esc(l.name || '')}" maxlength="40" placeholder="${t('Name, z. B. Saallicht')}" aria-label="${t('Name')}" ${tech ? '' : 'disabled'}>
        <button type="button" data-del class="danger" title="${t('Notfall-Look entfernen')}" aria-label="${t('Notfall-Look entfernen')}" ${tech ? '' : 'disabled'}>✕</button></li>`).join('')}</ol>
      ${looks.length ? '' : `<p class="muted small">${t('Noch keine Notfall-Looks.')}</p>`}
      <div class="row"><button type="button" data-add ${tech && looks.length < MAX && fns.length ? '' : 'disabled'}>${t('＋ Notfall-Look')}</button></div>`;
  }
  async function load() {
    try {
      const [r, list] = await Promise.all([api.call('emergency.list'), api.call('function.list')]);
      fns = list;
      looks = (r.looks || []).map((l) => ({ function: l.function, name: l.name }));
      if (!box.contains(document.activeElement)) render();
    } catch (e) { if (e.code !== 'closed') banner(t('Notfall-Looks: {error}', { error: tServer(e.message) }), 'bad'); }
  }
  async function save() {
    try {
      const r = await api.call('emergency.set', { looks: looks.filter((l) => Number.isInteger(l.function) && l.function >= 0) });
      looks = r.looks.map((l) => ({ function: l.function, name: l.name }));
    } catch (e) { banner(tServer(e.message), 'bad'); }
  }
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-add]')) {
      const used = new Set(looks.map((l) => l.function));
      const f = fns.find((x) => x.type === 'Scene' && !used.has(x.id)) || fns.find((x) => !used.has(x.id)) || fns[0];
      if (!f) return;
      looks.push({ function: f.id, name: f.name }); render(); save();
      box.querySelector('li:last-child [data-k="name"]')?.focus();
      return;
    }
    const li = e.target.closest('li[data-i]');
    if (li && e.target.closest('[data-del]')) { looks.splice(Number(li.dataset.i), 1); render(); save(); }
  });
  box.addEventListener('change', (e) => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const l = looks[Number(li.dataset.i)];
    if (e.target.dataset.k === 'function') {
      const old = fns.find((x) => x.id === l.function);
      l.function = e.target.value === '' ? -1 : Number(e.target.value);
      const f = fns.find((x) => x.id === l.function);
      // Name folgt der Funktion, solange er nicht selbst geändert wurde
      if (f && (!l.name || l.name === old?.name)) { l.name = f.name; li.querySelector('[data-k="name"]').value = f.name; }
    } else if (e.target.dataset.k === 'name') l.name = e.target.value.trim();
    save();
  });
  api.on('project.extra', (d) => { if (d?.key === 'emergency' && (!box.closest('.sub')?.hidden || box.closest('dialog')?.open)) load(); });   /* auch in ⚙ Einstellungen › Projekt */
  return { show: load };
}
