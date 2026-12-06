// LightDeck Console – Assistent „Erste Schritte“ (Konzept: Ausgang → Lampen → Raum → Szenen → Speichern → Zugang).
// Neue Datei für LightDeck Console (Apache-2.0). Jeder Schritt erkennt selbst, ob er erledigt ist, und springt an die richtige Stelle.
// Nur lesende API-Aufrufe: io.get, fixture.list, group.list, function.list, project.info, project.files.list, project.extra.get, auth.settings.get.

/** Stand der Schritte ermitteln (fehlende Rechte → Schritt gilt als unbekannt) */
export async function checkSteps(api) {
  const safe = (p) => p.catch(() => null);
  const [io, fixtures, groups, fns, info, files, sim, auth] = await Promise.all([
    safe(api.call('io.get')), safe(api.call('fixture.list')), safe(api.call('group.list')), safe(api.call('function.list')),
    safe(api.call('project.info')), safe(api.call('project.files.list')), safe(api.call('project.extra.get', { key: 'simulator' })),
    safe(api.call('auth.settings.get'))]);
  const placed = sim?.value?.fixtures ? Object.keys(sim.value.fixtures).length : 0;
  return [
    { id: 'output', title: 'Ausgang zu den Lampen wählen', hint: 'USB-DMX-Adapter, Art-Net oder sACN – wohin das Licht geht.',
      done: io ? io.universes.some((u) => u.outputs?.length) : null, go: { sub: 'io' } },
    { id: 'fixtures', title: 'Lampen hinzufügen', hint: 'Aus der Bibliothek suchen oder ein eigenes Gerät anlegen; Adresse wie an der Lampe eingestellt.',
      done: fixtures ? fixtures.length > 0 : null, go: { sub: 'patch', click: '#fxAdd' } },
    { id: 'groups', title: 'Gruppen bilden (z. B. „Altar“, „Wände“)', hint: 'Für Fader, Schnellzugriff und RGB-Muster.',
      done: groups ? groups.length > 0 : null, go: { sub: 'groups' } },
    { id: 'room', title: 'Raum zeichnen und Lampen platzieren', hint: 'Für das Raumbild – optional, hilft aber beim Bedienen.',
      done: fixtures && fixtures.length ? placed >= fixtures.length : (sim ? !!sim.value?.venue : null), go: { area: 'room' } },
    { id: 'scenes', title: 'Erste Szenen bauen', hint: 'Im Szenen-Editor oder mit dem Generator (✨) aus Farben und Gruppen.',
      done: fns ? fns.some((f) => f.type === 'Scene') : null, go: { sub: 'scenes' } },
    { id: 'save', title: 'Projekt speichern und als Start-Projekt setzen', hint: 'Dann startet das Gerät nach dem Einschalten mit dieser Show.',
      done: info && files ? !!info.name && files.files.some((f) => f.autostart && f.name === info.name) : null, go: { menu: 'projects' } },
    { id: 'access', title: 'Bediener-PIN vergeben', hint: 'Damit Helfer am Tablet bedienen, aber nichts verstellen können.',
      done: auth ? !!auth.pins?.operator : null, go: { menu: 'access' } },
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
    target.innerHTML = `<div class="fsprog"><b>${done} von ${steps.length} erledigt</b><span class="bar"><i style="width:${Math.round((done / steps.length) * 100)}%"></i></span></div>
      <ol class="firststeps">${steps.map((s, i) => `<li class="${s.done ? 'done' : ''}">
        <span class="n">${s.done ? '✓' : i + 1}</span><span><b>${esc(s.title)}</b><br><small class="muted">${esc(s.hint)}</small></span>
        <button type="button" data-go="${i}" class="${s.done ? '' : 'primary'}">${s.done ? 'Ansehen' : 'Los'}</button></li>`).join('')}</ol>`;
    target.steps = steps;
    return { done, total: steps.length };
  }
  function go(step) {
    $('#dlgFirst').open && $('#dlgFirst').close();
    if (step.go.menu) { nav.menu(step.go.menu); return; }
    if (step.go.area) { nav.showArea(step.go.area); return; }
    nav.showArea('setup'); nav.showSub(step.go.sub);
    if (step.go.click) setTimeout(() => document.querySelector(step.go.click)?.click(), 300);
  }
  for (const box of [$('#fsList'), $('#setupFirst')]) {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-go]');
      if (b) go(box.steps[Number(b.dataset.go)]);
      if (e.target.closest('[data-hide]')) { localStorage.setItem('ldc.firststeps.hidden', '1'); $('#setupFirst').hidden = true; }
    });
  }
  return {
    open() { $('#dlgFirst').showModal(); render($('#fsList')); },
    /** Karte oben in „Einrichten“, solange nicht alles erledigt (und nicht ausgeblendet) */
    async card() {
      const el = $('#setupFirst');
      if (localStorage.getItem('ldc.firststeps.hidden') === '1') { el.hidden = true; return; }
      const r = await render(el).catch(() => null);
      el.hidden = !r || r.done === r.total;
      if (!el.hidden) el.insertAdjacentHTML('afterbegin', '<div class="row"><b>Erste Schritte</b><span class="grow"></span><button type="button" data-hide class="link">ausblenden</button></div>');
    },
  };
}
