// LightDeck Console – Licht nach Musik (Einrichten › Audio & Video): Lautstärke und Frequenzbänder vom Toneingang des Geräts
// starten Funktionen oder regeln ihre Helligkeit – wie die Audio-Trigger der Virtuellen Konsole von QLC+.
// Neue Datei für LightDeck Console (Apache-2.0). Gespeichert im Projekt (project.extra "audioTriggers"), ausgewertet in QLC+
// (lightdeck/server/ldcapi_audiotrigger.cpp), auch ohne offenen Browser. Pegel live über das Ereignis audio.levels.

const BAND_HINT = { 1: ['alles'], 2: ['Bass', 'Höhen'], 3: ['Bass', 'Mitten', 'Höhen'], 4: ['Bass', 'tiefe Mitten', 'hohe Mitten', 'Höhen'] };
const barName = (i, bands) => (i === 0 ? 'Lautstärke' : `Band ${i}${BAND_HINT[bands]?.[i - 1] ? ' (' + BAND_HINT[bands][i - 1] + ')' : ''}`);

/** @param {{api, $, esc, banner}} ctx */
export function mountAudioTrigger(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#audioTrig');
  box.innerHTML = `<h3>Licht nach Musik</h3>
    <p class="muted small">Braucht ein Mikrofon oder einen Toneingang am Gerät (z. B. USB-Mikrofon am Pi). Ist ein Pegel über der oberen Schwelle,
      geht die Funktion an, unter der unteren wieder aus. „Helligkeit“ regelt die Funktion mit dem Pegel. Wirkt auch ohne offenen Browser.</p>
    <div class="row"><label><input type="checkbox" data-on> eingeschaltet</label>
      <label>Bänder <select data-bands>${[1, 2, 3, 4, 6, 8, 16].map((n) => `<option>${n}</option>`).join('')}</select></label>
      <label>Toneingang <select data-in aria-label="Toneingang"></select></label><span class="grow"></span><span data-cap class="muted small"></span></div>
    <div class="meters" data-meters></div>
    <table class="fxtable"><thead><tr><th>Pegel</th><th>Funktion</th><th>Art</th><th>Schwellen</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div class="row"><button type="button" data-add>＋ Regel</button></div>`;
  let cfg = { enabled: false, bands: 4, bars: [] }, fns = [];
  const rows = box.querySelector('[data-rows]');

  async function load() {
    try {
      const [r, list, dev, st] = await Promise.all([api.call('project.extra.get', { key: 'audioTriggers' }), api.call('function.list'),
        api.call('audio.devices').catch(() => null), api.call('audio.trigger.state').catch(() => null)]);
      cfg = { enabled: false, bands: 4, bars: [], ...(r.value || {}) };
      fns = list.filter((f) => !['Audio', 'Video'].includes(f.type));
      await api.subscribe(['audio']);
      const ins = (dev?.devices || []).filter((d) => d.input);
      box.querySelector('[data-in]').innerHTML = '<option value="">Standard</option>' + ins.map((d) => `<option value="${esc(d.id)}" ${d.id === dev.input ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
      box.querySelector('[data-cap]').textContent = st?.capturing ? '● hört zu' : '';
      render();
    } catch (e) { if (e.code !== 'closed') banner('Licht nach Musik: ' + e.message, 'bad'); }
  }
  function render() {
    box.querySelector('[data-on]').checked = !!cfg.enabled;
    box.querySelector('[data-bands]').value = String(cfg.bands);
    box.querySelector('[data-meters]').innerHTML = Array.from({ length: cfg.bands + 1 }, (_, i) => `<div class="meter"><i data-m="${i}"></i><small>${i === 0 ? 'Laut' : i}</small></div>`).join('');
    const barOpts = (sel) => Array.from({ length: cfg.bands + 1 }, (_, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${barName(i, cfg.bands)}</option>`).join('');
    rows.innerHTML = cfg.bars.map((b, i) => `<tr data-i="${i}">
      <td><select data-k="bar" aria-label="Pegel">${barOpts(b.bar)}</select></td>
      <td><select data-k="function" aria-label="Funktion">${fns.map((f) => `<option value="${f.id}" ${f.id === b.function ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></td>
      <td><select data-k="action"><option value="trigger" ${b.action !== 'fader' ? 'selected' : ''}>an ab Schwelle</option><option value="fader" ${b.action === 'fader' ? 'selected' : ''}>Helligkeit</option></select></td>
      <td class="nowrap">${b.action === 'fader' ? '<span class="muted">–</span>' : `unter <input type="number" class="tiny" data-k="min" min="0" max="255" value="${b.min ?? 120}"> aus,
        ab <input type="number" class="tiny" data-k="max" min="1" max="255" value="${b.max ?? 180}"> an`}</td>
      <td><button type="button" data-del class="danger" title="Regel löschen">✕</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine Regeln – „＋ Regel“.</td></tr>';
  }
  async function save() {
    try { await api.call('project.extra.set', { key: 'audioTriggers', value: cfg }); } catch (e) { banner(e.message, 'bad'); }
    setTimeout(async () => { const st = await api.call('audio.trigger.state').catch(() => null); box.querySelector('[data-cap]').textContent = st?.capturing ? '● hört zu' : (cfg.enabled ? 'kein Toneingang gefunden?' : ''); }, 800);
  }
  box.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-on]')) cfg.enabled = t.checked;
    else if (t.matches('[data-bands]')) { cfg.bands = Number(t.value); cfg.bars.forEach((b) => { b.bar = Math.min(b.bar, cfg.bands); }); }
    else if (t.matches('[data-in]')) { try { await api.call('audio.device.set', { input: t.value }); } catch (err) { banner(err.message, 'bad'); } return; }
    else {
      const tr = t.closest('tr[data-i]'); const k = t.dataset.k; if (!tr || !k) return;
      const b = cfg.bars[Number(tr.dataset.i)];
      b[k] = k === 'action' ? t.value : Number(t.value);
      if (b.action === 'trigger' && b.min > b.max) b.min = b.max;
    }
    render(); save();
  });
  box.addEventListener('click', (e) => {
    if (e.target.matches('[data-add]')) {
      if (!fns.length) { banner('Erst eine Szene oder andere Funktion anlegen.', 'bad'); return; }
      cfg.bars.push({ bar: Math.min(1, cfg.bands), function: fns[0].id, action: 'trigger', min: 120, max: 180 });
      if (cfg.bars.length === 1) cfg.enabled = true;
      render(); save(); return;
    }
    const tr = e.target.closest('tr[data-i]');
    if (tr && e.target.matches('[data-del]')) { cfg.bars.splice(Number(tr.dataset.i), 1); render(); save(); }
  });
  api.on('audio.levels', (d) => {
    if (box.closest('.sub')?.hidden) return;
    d.levels.forEach((v, i) => { const m = box.querySelector(`[data-m="${i}"]`); if (m) m.style.height = (v / 255 * 100) + '%'; });
  });
  return { show: load };
}
