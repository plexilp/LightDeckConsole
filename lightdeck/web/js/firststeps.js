// LightDeck Console – Assistent „Erste Schritte“ (Konzept: Ausgang → Lampen → Raum → Szenen → Speichern → Zugang).
// Neue Datei für LightDeck Console (Apache-2.0). Jeder Schritt erkennt selbst, ob er erledigt ist, und springt an die richtige Stelle.
// Nur lesende API-Aufrufe: io.get, fixture.list, group.list, palette.list, function.list, project.info, project.files.list, project.extra.get,
// auth.settings.get. Schritt „Vorschläge“ öffnet „✨ Gruppen & Paletten vorschlagen“ (suggest.js) unter Einrichten › Gruppen.
import { t } from './i18n.js';

/** Stand der Schritte ermitteln (fehlende Rechte → Schritt gilt als unbekannt) */
export async function checkSteps(api) {
  const safe = (p) => p.catch(() => null);
  const [io, fixtures, groups, fns, info, files, sim, auth, palettes] = await Promise.all([
    safe(api.call('io.get')), safe(api.call('fixture.list')), safe(api.call('group.list')), safe(api.call('function.list')),
    safe(api.call('project.info')), safe(api.call('project.files.list')), safe(api.call('project.extra.get', { key: 'simulator' })),
    safe(api.call('auth.settings.get')), safe(api.call('palette.list'))]);
  const placed = sim?.value?.fixtures && typeof sim.value.fixtures === 'object' ? Object.keys(sim.value.fixtures).length : 0;
  /* jeder Schritt einzeln: unerwartete Daten machen nur diesen Schritt „unbekannt“, nicht die ganze Karte leer */
  const ok = (f) => { try { return f(); } catch { return null; } };
  return [
    { id: 'output', title: t('Ausgang zu den Lampen wählen'), hint: t('USB-DMX-Adapter, Art-Net oder sACN – wohin das Licht geht.'),
      done: ok(() => io ? io.universes.some((u) => u.outputs?.length) : null), go: { sub: 'io' } },
    { id: 'fixtures', title: t('Lampen hinzufügen'), hint: t('Aus der Bibliothek suchen oder ein eigenes Gerät anlegen; Adresse wie an der Lampe eingestellt.'),
      done: ok(() => fixtures ? fixtures.length > 0 : null), go: { sub: 'patch', click: '#fxAdd' } },
    { id: 'groups', title: t('Gruppen bilden (z. B. „Altar“, „Wände“)'), hint: t('Für Fader, Schnellzugriff und RGB-Muster.'),
      done: ok(() => groups ? groups.length > 0 : null), go: { sub: 'groups' } },
    { id: 'room', title: t('Raum zeichnen und Lampen platzieren'), hint: t('Für das Raumbild – optional, hilft aber beim Bedienen.'),
      done: ok(() => fixtures && fixtures.length ? placed >= fixtures.length : (sim ? !!sim.value?.venue : null)), go: { area: 'room' } },
    { id: 'suggest', title: t('Gruppen & Paletten vorschlagen lassen (✨)'), hint: t('Gruppen je Lampentyp, links/rechts, Farben, Helligkeit und Positionen – mit Haken auswählen.'),
      done: ok(() => palettes && groups ? palettes.length > 0 && groups.length > 0 : null), go: { sub: 'groups', click: '#grSuggest' } },
    { id: 'scenes', title: t('Erste Szenen bauen'), hint: t('Im Szenen-Editor oder mit dem Generator (✨) aus Farben und Gruppen.'),
      done: ok(() => fns ? fns.some((f) => f.type === 'Scene') : null), go: { sub: 'scenes' } },
    { id: 'save', title: t('Projekt speichern und als Start-Projekt setzen'), hint: t('Dann startet das Gerät nach dem Einschalten mit dieser Show.'),
      done: ok(() => info && files ? !!info.name && files.files.some((f) => f.autostart && f.name === info.name) : null), go: { menu: 'projects' } },
    { id: 'access', title: t('Bediener-PIN vergeben'), hint: t('Damit Helfer am Tablet bedienen, aber nichts verstellen können.'),
      done: ok(() => auth ? !!auth.pins?.operator : null), go: { menu: 'access' } },
  ];
}

/**
 * @param {{api, $, esc, banner}} ctx
 * @param {{showSub: (name: string) => void, showArea: (name: string) => void, menu: (name: string) => void}} nav
 */
export function mountFirstSteps(ctx, nav) {
  const { api, $, esc } = ctx;
  async function render(target) {
    const steps = await checkSteps(api);
    const done = steps.filter((s) => s.done).length;
    target.innerHTML = `<div class="fsprog"><b>${t('{done} von {total} erledigt', { done, total: steps.length })}</b><span class="bar"><i style="width:${Math.round((done / steps.length) * 100)}%"></i></span></div>
      <ol class="firststeps">${steps.map((s, i) => `<li class="${s.done ? 'done' : ''}">
        <span class="n">${s.done ? '✓' : i + 1}</span><span><b>${esc(s.title)}</b><br><small class="muted">${esc(s.hint)}</small></span>
        <button type="button" data-go="${i}" class="${s.done ? '' : 'primary'}">${s.done ? t('Ansehen') : t('Los')}</button></li>`).join('')}</ol>`;
    target.steps = steps;
    return { done, total: steps.length };
  }
  function drawCard(el, st) {
    el.innerHTML = `<b>${t('Erste Schritte')}</b><span class="muted">${st ? t('{done} von {total} erledigt', { done: st.done, total: st.total }) : '…'}</span>
      <span class="next">${st?.next ? t('Nächster Schritt: {step}', { step: esc(st.next) }) : ''}</span>
      <button type="button" data-next class="primary" ${st?.next ? '' : 'disabled'}>${t('Los')}</button>
      <button type="button" data-all>${t('Alle Schritte')}</button><button type="button" data-hide class="link">${t('ausblenden')}</button>`;
  }
  function go(step) {
    $('#dlgFirst').open && $('#dlgFirst').close();
    if (step.go.menu) { nav.menu(step.go.menu); return; }
    if (step.go.area) { nav.showArea(step.go.area); return; }
    nav.showArea('setup'); nav.showSub(step.go.sub);
    if (step.go.click) setTimeout(() => document.querySelector(step.go.click)?.click(), 300);
  }
  $('#fsList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-go]');
    if (b) go($('#fsList').steps[Number(b.dataset.go)]);
  });
  $('#setupFirst').addEventListener('click', (e) => {
    const el = $('#setupFirst');
    if (e.target.closest('[data-next]') && el.steps && el.nextIndex >= 0) go(el.steps[el.nextIndex]);
    if (e.target.closest('[data-all]')) { $('#dlgFirst').showModal(); render($('#fsList')); }
    if (e.target.closest('[data-hide]')) { localStorage.setItem('ldc.firststeps.hidden', '1'); el.hidden = true; }
  });
  return {
    open() { $('#dlgFirst').showModal(); render($('#fsList')); },
    /** Einzeilige Karte oben in „Einrichten“ (feste Höhe, sofort mit dem letzten bekannten Stand – nichts verrutscht beim Tippen) */
    async card() {
      const el = $('#setupFirst');
      if (localStorage.getItem('ldc.firststeps.hidden') === '1') { el.hidden = true; return; }
      const cached = JSON.parse(localStorage.getItem('ldc.firststeps.cache') || 'null');
      if (cached?.complete) { el.hidden = true; } else { drawCard(el, cached); el.hidden = false; }
      const steps = await checkSteps(api).catch((e) => { console.warn('Erste Schritte', e); return null; });
      if (!steps) { if (!cached) { drawCard(el, { done: 0, total: 8, next: '' }); } return; }
      const next = steps.findIndex((x) => x.done === false);
      const state = { done: steps.filter((x) => x.done).length, total: steps.length, next: next >= 0 ? steps[next].title : '', complete: next < 0 };
      localStorage.setItem('ldc.firststeps.cache', JSON.stringify(state));
      el.steps = steps; el.nextIndex = next;
      if (state.complete) { el.hidden = true; return; }
      drawCard(el, state); el.hidden = false;
    },
  };
}
