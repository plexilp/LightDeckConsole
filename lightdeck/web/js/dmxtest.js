// LightDeck Console – Kanaltest (Einrichten): DMX-Adressen direkt setzen, auch ohne Gerät dahinter.
// Neue Datei für LightDeck Console (Apache-2.0). API: engine.override.set/clear mit { universe, address, value }.
// Hat Vorrang vor Szenen, bis „Freigeben“ – zum Anschließen neuer Lampen und zur Fehlersuche.

const KEY = 'dmxtest';
const PAGE = 16;

/** @param {{api, $, esc, banner}} ctx */
export function mountDmxTest(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupDmx');
  box.innerHTML = `<div class="row">
      <label>Universe <select data-uni></select></label>
      <button type="button" data-page="-1" title="16 Adressen zurück">◀</button>
      <label>ab Adresse <input type="number" data-start min="1" max="497" value="1" class="tiny"></label>
      <button type="button" data-page="1" title="16 Adressen weiter">▶</button>
      <span class="grow"></span>
      <button type="button" data-all="0">Alle 0</button><button type="button" data-all="255">Alle voll</button>
      <button type="button" data-release class="primary">Freigeben</button></div>
    <p class="muted small">Setzt einzelne DMX-Adressen direkt – mit Vorrang vor Szenen, bis „Freigeben“. Gut zum Anschließen neuer Lampen:
      Adresse hochziehen und schauen, welche Lampe reagiert. Gesetzte Werte bleiben beim Blättern erhalten; beim Verlassen des Kanaltests wird alles freigegeben.</p>
    <div class="dmxgrid" data-grid></div>`;
  const values = new Map();   // "u:addr" → Wert (gesetzt)
  let fixtures = [], universes = 1;

  const uni = () => Number(box.querySelector('[data-uni]').value) || 1;
  const start = () => Math.max(1, Math.min(497, Number(box.querySelector('[data-start]').value) || 1));
  function labelFor(u, addr) {
    const f = fixtures.find((x) => x.universe === u && addr >= x.address && addr < x.address + x.channels);
    return f ? `${f.name} · ${addr - f.address + 1}` : '';
  }
  function render() {
    const u = uni(), s = start();
    box.querySelector('[data-grid]').innerHTML = Array.from({ length: PAGE }, (_, i) => s + i).filter((a) => a <= 512).map((a) => {
      const v = values.get(`${u}:${a}`);
      return `<label class="${v === undefined ? 'unset' : ''}"><b>${a}</b><input type="range" min="0" max="255" value="${v ?? 0}" data-addr="${a}" aria-label="Adresse ${a}">
        <span class="v">${v ?? '–'}</span><small class="muted">${esc(labelFor(u, a))}</small></label>`;
    }).join('');
  }
  let timer = null, last = 0;
  function send() {
    clearTimeout(timer);
    const go = async () => {
      last = performance.now();
      const list = [...values].map(([k, value]) => { const [u, address] = k.split(':').map(Number); return { universe: u, address, value }; });
      try {
        if (list.length) await api.call('engine.override.set', { key: KEY, values: list });
        else await api.call('engine.override.clear', { key: KEY });
      } catch (e) { banner(e.message, 'bad'); }
    };
    if (performance.now() - last > 100) go(); else timer = setTimeout(go, 100);
  }
  async function load() {
    try {
      const [fx, info] = await Promise.all([api.call('fixture.list'), api.call('project.info')]);
      fixtures = fx; universes = Math.max(1, info.universes || 1);
      const sel = box.querySelector('[data-uni]'), cur = sel.value;
      sel.innerHTML = Array.from({ length: universes }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
      if (cur) sel.value = cur;
      render();
    } catch (e) { banner(e.message, 'bad'); }
  }

  box.addEventListener('input', (e) => {
    const r = e.target.closest('input[data-addr]'); if (!r) return;
    values.set(`${uni()}:${r.dataset.addr}`, Number(r.value));
    r.parentElement.classList.remove('unset'); r.nextElementSibling.textContent = r.value;
    send();
  });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-uni], [data-start]')) render(); });
  box.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.page) { box.querySelector('[data-start]').value = Math.max(1, Math.min(497, start() + Number(t.dataset.page) * PAGE)); render(); }
    if (t.dataset.all !== undefined) {
      const u = uni(), s = start();
      for (let a = s; a < s + PAGE && a <= 512; a++) values.set(`${u}:${a}`, Number(t.dataset.all));
      render(); send();
    }
    if (t.hasAttribute('data-release')) { values.clear(); render(); send(); }
  });
  return {
    show: load,
    /** beim Verlassen nichts übersteuert lassen */
    hide() { if (values.size) { values.clear(); send(); } },
  };
}
