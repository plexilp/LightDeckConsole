// LightDeck Console – Einrichten › DMX &amp; Eingänge › Tasten & Regler: MIDI-Controller, Taster (z. B. über DMX/Art-Net-Eingang)
// oder OSC auf Funktionen, Ablauf, Master und Blackout legen – wie „Externer Eingang“ an den Elementen der Virtuellen Konsole.
// Neue Datei für LightDeck Console (Apache-2.0). Die Zuordnungen stehen im Projekt (project.extra "inputs") und wirken in QLC+
// auch ohne offenen Browser (lightdeck/server/ldcapi_input.cpp). „Lernen“ über das Ereignis input.value.

export const INPUT_ACTIONS = {
  toggle: { label: 'Taste: an/aus umschalten', fn: true },
  flash: { label: 'Taste: an, solange gedrückt', fn: true },
  fader: { label: 'Regler: Helligkeit einer Funktion', fn: true },
  'cue.go': { label: 'Ablauf: Weiter', fn: 'cue' },
  'cue.back': { label: 'Ablauf: Zurück', fn: 'cue' },
  'cue.stop': { label: 'Ablauf: Stopp', fn: 'cue' },
  master: { label: 'Regler: Master', fn: false },
  blackout: { label: 'Taste: Blackout an/aus', fn: false },
  stopAll: { label: 'Taste: alles aus', fn: false },
};

/** @param {{api, $, esc, banner}} ctx */
export function mountInputs(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#ioInputs');
  box.innerHTML = `<h3>Tasten &amp; Regler <small class="muted">(MIDI-Controller, OSC, Taster)</small></h3>
    <p class="muted small">Oben bei „Eingang“ das Gerät wählen. Dann „＋ Zuordnung“ und am Gerät eine Taste drücken oder einen Regler bewegen –
      LightDeck erkennt sie. Die Zuordnungen werden mit dem Projekt gespeichert und wirken auch, wenn kein Browser offen ist.</p>
    <table class="fxtable inmap"><thead><tr><th>Eingang</th><th>macht</th><th>Funktion</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div class="row"><button type="button" data-learn class="primary">＋ Zuordnung</button><span class="grow"></span><span class="muted small" data-state></span></div>`;
  const rows = box.querySelector('[data-rows]');
  let map = [], fns = [], learning = false, names = {};
  const leds = new Map();   // "U:K" → zuletzt gemeldete Rückmeldung (bleibt beim Neuzeichnen erhalten)   // names: "U:K" → Name aus dem Eingangsprofil
  const nameOf = (u, ch) => names[`${u}:${ch}`] || '';

  const fnOpts = (kind, sel) => fns.filter((f) => kind === 'cue' ? ['Chaser', 'Sequence'].includes(f.type) : true)
    .map((f) => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  function render() {
    rows.innerHTML = map.map((m, i) => {
      const a = INPUT_ACTIONS[m.action] || INPUT_ACTIONS.toggle;
      return `<tr data-i="${i}" data-key="${m.universe}:${m.channel}">
        <td class="nowrap">U <input class="tiny" type="number" min="1" max="64" data-k="universe" value="${m.universe}" aria-label="Universe">
          Kanal <input class="tiny" type="number" min="1" max="512" data-k="channel" value="${m.channel}" aria-label="Kanal">
          <span class="led ${leds.get(`${m.universe}:${m.channel}`) > 0 ? 'on' : ''}" title="Rückmeldung ans Gerät"></span> <span class="inval muted small"></span>${nameOf(m.universe, m.channel) ? `<br><small class="muted">${esc(nameOf(m.universe, m.channel))}</small>` : ''}</td>
        <td><select data-k="action" aria-label="Aktion">${Object.entries(INPUT_ACTIONS).map(([k, v]) => `<option value="${k}" ${k === m.action ? 'selected' : ''}>${v.label}</option>`).join('')}</select></td>
        <td>${a.fn ? `<select data-k="function" aria-label="Funktion">${fnOpts(a.fn, m.function)}</select>` : '<span class="muted">–</span>'}</td>
        <td class="nowrap"><button type="button" data-test title="ausprobieren (wie Taste drücken)">▶</button><button type="button" data-del class="danger" title="Zuordnung löschen">✕</button></td></tr>`;
    }).join('') || '<tr><td colspan="4" class="muted">Noch keine Zuordnungen.</td></tr>';
  }
  async function load() {
    try {
      const [r, list, io] = await Promise.all([api.call('project.extra.get', { key: 'inputs' }), api.call('function.list'), api.call('io.get').catch(() => null)]);
      map = Array.isArray(r.value) ? r.value : []; fns = list;
      names = {};
      for (const u of io?.universes || []) for (const [ch, n] of Object.entries(u.input?.channels || {})) names[`${u.universe}:${ch}`] = n;
      await api.subscribe(['input']);
      render();
    } catch (e) { if (e.code !== 'closed') banner('Tasten & Regler: ' + e.message, 'bad'); }
  }
  async function save() {
    try { await api.call('project.extra.set', { key: 'inputs', value: map.length ? map : null }); } catch (e) { banner(e.message, 'bad'); }
  }
  function stopLearning() { learning = false; box.querySelector('[data-state]').textContent = ''; box.querySelector('[data-learn]').textContent = '＋ Zuordnung'; }

  box.querySelector('[data-learn]').onclick = () => {
    if (learning) { stopLearning(); return; }
    learning = true;
    box.querySelector('[data-learn]').textContent = 'Abbrechen';
    box.querySelector('[data-state]').textContent = 'Jetzt am Gerät eine Taste drücken oder einen Regler bewegen …';
  };
  api.on('input.value', (d) => {
    if (box.closest('.sub')?.hidden) return;
    if (learning) box.querySelector('[data-state]').textContent = `erkannt: Universe ${d.universe}, Kanal ${d.channel}${nameOf(d.universe, d.channel) ? ' (' + nameOf(d.universe, d.channel) + ')' : ''}`;
    for (const tr of rows.querySelectorAll(`tr[data-key="${d.universe}:${d.channel}"]`)) {
      tr.querySelector('.inval').textContent = d.value; tr.classList.add('hit'); clearTimeout(tr._t); tr._t = setTimeout(() => tr.classList.remove('hit'), 400);
    }
    if (!learning) return;
    stopLearning();
    const known = map.find((m) => m.universe === d.universe && m.channel === d.channel);
    if (known) { banner(`Universe ${d.universe}, Kanal ${d.channel} ist schon zugeordnet.`, 'bad'); return; }
    // Regler vermuten, wenn der erste Wert zwischen 0 und voll liegt
    const fader = d.value > 0 && d.value < 127;
    map.push({ universe: d.universe, channel: d.channel, action: fader ? 'fader' : 'toggle', function: fns[0]?.id ?? 0 });
    render(); save();
  });
  rows.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); const k = e.target.dataset.k; if (!tr || !k) return;
    const m = map[Number(tr.dataset.i)];
    m[k] = k === 'action' ? e.target.value : Number(e.target.value);
    const a = INPUT_ACTIONS[m.action];
    if (a.fn === 'cue' && !fns.some((f) => f.id === m.function && ['Chaser', 'Sequence'].includes(f.type))) m.function = fns.find((f) => ['Chaser', 'Sequence'].includes(f.type))?.id ?? 0;
    if (!a.fn) delete m.function; else if (m.function === undefined) m.function = fns[0]?.id ?? 0;
    render(); save();
  });
  rows.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const i = Number(tr.dataset.i), m = map[i];
    if (e.target.hasAttribute('data-del')) { map.splice(i, 1); render(); save(); }
    if (e.target.hasAttribute('data-test')) {
      try {
        const full = m.action === 'fader' || m.action === 'master' ? 255 : 127;
        await api.call('input.simulate', { universe: m.universe, channel: m.channel, value: full });
        if (m.action !== 'fader' && m.action !== 'master') setTimeout(() => api.call('input.simulate', { universe: m.universe, channel: m.channel, value: 0 }).catch(() => {}), 300);
      } catch (err) { banner(err.message, 'bad'); }
    }
  });
  api.on('input.feedback', (d) => {
    leds.set(`${d.universe}:${d.channel}`, d.value);
    for (const tr of rows.querySelectorAll(`tr[data-key="${d.universe}:${d.channel}"]`)) tr.querySelector('.led')?.classList.toggle('on', d.value > 0);
  });
  api.on('io.changed', () => { if (!box.closest('.sub')?.hidden) load(); });
  api.on('project.extra', (d) => { if ((d.key === 'inputs' || !d.key) && !box.closest('.sub')?.hidden) load(); });
  return { show: load, hide: stopLearning };
}
