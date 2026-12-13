// LightDeck Console – Bewegungen (EFX von QLC+) für Moving Heads und Kollektionen (mehrere Funktionen zusammen).
// Neue Datei für LightDeck Console (Apache-2.0). API: efx.*, collection.*, function.speed.set/rename/delete/start/stop.
import { listTools, sortedFor } from './listsort.js';
const FORMS = { Circle: 'Kreis', Eight: 'Acht', Line: 'Linie', Line2: 'Linie (hin und her)', Diamond: 'Raute', Square: 'Quadrat',
  SquareChoppy: 'Quadrat (Sprünge)', SquareTrue: 'Quadrat (Ecken)', Leaf: 'Blatt', Lissajous: 'Lissajous' };
const SPREAD = { parallel: 'alle gleich', serial: 'nacheinander', asymmetric: 'versetzt' };

/** gemeinsamer Rahmen: Liste links, Bearbeiten rechts */
function frame(box, newLabel, hint) {
  box.innerHTML = `<div class="row"><button class="primary" data-new>＋ ${newLabel}</button><span class="grow"></span><span class="muted small">${hint}</span></div>
    <div class="scgrid"><ul class="sclist" data-list></ul><div class="scedit" data-edit></div></div>`;
  return { list: box.querySelector('[data-list]'), edit: box.querySelector('[data-edit]') };
}

/** @param {{api, st, $, esc, banner}} ctx */
export function mountEfx(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupEfx');
  const ui = frame(box, 'Neue Bewegung', 'Für Moving Heads (Pan/Tilt): Kreise, Achten, Linien über die Bühne.');
  let list = [], current = null, fixtures = [];
  let tools = null;
  function renderList() {
    tools ??= listTools(ui.list, 'efx', renderList);
    ui.list.innerHTML = tools.apply(list).map((f) => `<li><button data-id="${f.id}" class="${current?.id === f.id ? 'on' : ''}">${esc(f.name)}${f.running ? ' <small>· an</small>' : ''}</button></li>`).join('') || `<li class="muted small">${list.length ? 'Nichts gefunden.' : 'Noch keine Bewegungen.'}</li>`;
  }

  async function loadList() {
    const [fns, fx] = await Promise.all([api.call('function.list'), api.call('fixture.list')]);
    list = fns.filter((f) => f.type === 'EFX'); fixtures = fx;
    renderList();
    if (current && list.some((f) => f.id === current.id)) await open(current.id); else { current = null; render(); }
  }
  async function open(id) { try { current = await api.call('efx.get', { id }); } catch (e) { banner(e.message, 'bad'); current = null; } ui.list.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.id) === id)); render(); }
  const slider = (key, label, min, max) => `<label>${label} <span class="rng"><input type="range" data-k="${key}" min="${min}" max="${max}" value="${current[key]}"><b>${current[key]}</b></span></label>`;
  function render() {
    if (!current) { ui.edit.innerHTML = '<p class="muted">Links eine Bewegung wählen oder eine neue anlegen.</p>'; return; }
    const running = list.find((f) => f.id === current.id)?.running;
    const inEfx = new Set(current.fixtures.map((f) => f.fixture));
    const step = current.duration >= 4294967294 ? '' : current.duration / 1000;
    ui.edit.innerHTML = `
      <div class="row"><input data-name class="nameinput" value="${esc(current.name)}" maxlength="60" aria-label="Name">
        <button data-play class="${running ? 'on' : ''}">${running ? '■ Aus' : '▶ Anspielen'}</button><button data-dup title="Kopie anlegen">⧉ Duplizieren</button><button data-del class="danger">Löschen</button></div>
      <div class="grid2 mxform">
        <label>Form <select data-k="algorithm">${current.algorithms.map((a) => `<option value="${a}" ${a === current.algorithm ? 'selected' : ''}>${FORMS[a] || a}</option>`).join('')}</select></label>
        <label>Dauer einer Runde (s) <input data-speed type="number" min="0.1" step="0.1" value="${step}"></label>
        ${slider('width', 'Breite', 0, 127)}${slider('height', 'Höhe', 0, 127)}
        ${slider('xOffset', 'Mitte links/rechts', 0, 255)}${slider('yOffset', 'Mitte oben/unten', 0, 255)}
        ${slider('rotation', 'Drehung (°)', 0, 359)}
        <label>Mehrere Lampen <select data-k="propagation">${Object.entries(SPREAD).map(([k, v]) => `<option value="${k}" ${k === current.propagation ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <p class="muted small">Lampen (Moving Heads):</p>
      <div class="grfx">${fixtures.map((f) => `<label><input type="checkbox" data-fx value="${f.id}" ${inEfx.has(f.id) ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}</div>
      <details class="more"><summary>Mehr Einstellungen</summary><div class="grid2 mxform">
        ${slider('xFrequency', 'Frequenz X', 0, 32)}${slider('yFrequency', 'Frequenz Y', 0, 32)}
        ${slider('xPhase', 'Phase X (°)', 0, 359)}${slider('yPhase', 'Phase Y (°)', 0, 359)}
        ${slider('startOffset', 'Startpunkt (°)', 0, 359)}
        <label class="chk"><span><input type="checkbox" data-k="relative" ${current.relative ? 'checked' : ''}> relativ zur Position aus Szenen</span></label>
        <label class="chk"><span><input type="checkbox" data-k="dimmerControl" ${current.dimmerControl ? 'checked' : ''}> Dimmer mitsteuern</span></label>
      </div></details>`;
  }
  async function update(params) { try { current = await api.call('efx.update', { id: current.id, ...params }); render(); } catch (e) { banner(e.message, 'bad'); open(current.id); } }

  box.addEventListener('click', async (e) => {
    const t = e.target;
    const li = t.closest('button[data-id]'); if (li) { open(Number(li.dataset.id)); return; }
    if (t.closest('[data-new]')) {
      const name = prompt('Name der neuen Bewegung:', 'Kreis'); if (!name) return;
      const movers = fixtures.filter((f) => /moving|scan/i.test(f.type)).map((f) => f.id);
      try { current = await api.call('efx.create', { name, fixtures: movers, algorithm: 'Circle', width: 64, height: 64 }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (t.hasAttribute('data-play')) { const run = list.find((f) => f.id === current.id)?.running; api.call(run ? 'function.stop' : 'function.start', { id: current.id }).catch((err) => banner(err.message, 'bad')); }
    if (t.hasAttribute('data-dup')) {
      try { const c = await api.call('function.duplicate', { id: current.id }); current = { id: c.id }; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.hasAttribute('data-del')) {
      if (!confirm(`Bewegung „${current.name}“ löschen? (Rückgängig über ☰)`)) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  box.addEventListener('input', (e) => { if (e.target.type === 'range') e.target.nextElementSibling.textContent = e.target.value; });
  box.addEventListener('change', async (e) => {
    const t = e.target; if (!current) return;
    if (t.hasAttribute('data-name')) { try { await api.call('function.rename', { id: current.id, name: t.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); } return; }
    if (t.hasAttribute('data-speed') && t.value) { try { await api.call('function.speed.set', { id: current.id, duration: Math.round(Number(t.value) * 1000) }); current = await api.call('efx.get', { id: current.id }); } catch (err) { banner(err.message, 'bad'); } return; }
    if (t.hasAttribute('data-fx')) { update({ fixtures: [...ui.edit.querySelectorAll('input[data-fx]:checked')].map((i) => Number(i.value)) }); return; }
    const k = t.dataset.k; if (!k) return;
    update({ [k]: t.type === 'checkbox' ? t.checked : (t.type === 'range' ? Number(t.value) : t.value) });
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f) { f.running = d.running; if (current?.id === d.id && !box.hidden) render(); } });
  return { show() { loadList().catch((e) => banner(e.message, 'bad')); }, select(id) { current = { id }; } };
}

/** @param {{api, st, $, esc, banner}} ctx */
export function mountCollections(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupColl');
  const ui = frame(box, 'Neue Kollektion', 'Eine Kollektion startet mehrere Szenen, Lauflichter oder Effekte gemeinsam.');
  let list = [], all = [], current = null;
  let tools = null;
  function renderList() {
    tools ??= listTools(ui.list, 'collections', renderList);
    ui.list.innerHTML = tools.apply(list).map((f) => `<li><button data-id="${f.id}" class="${current?.id === f.id ? 'on' : ''}">${esc(f.name)}${f.running ? ' <small>· an</small>' : ''}</button></li>`).join('') || '<li class="muted small">Noch keine Kollektionen.</li>';
  }
  async function loadList() {
    all = await api.call('function.list');
    list = all.filter((f) => f.type === 'Collection');
    renderList();
    if (current && list.some((f) => f.id === current.id)) await open(current.id); else { current = null; render(); }
  }
  async function open(id) { try { current = await api.call('collection.get', { id }); } catch (e) { banner(e.message, 'bad'); current = null; } render(); }
  const nameOf = (id) => all.find((f) => f.id === id)?.name || `#${id}`;
  function render() {
    if (!current) { ui.edit.innerHTML = '<p class="muted">Links eine Kollektion wählen oder eine neue anlegen.</p>'; return; }
    const running = list.find((f) => f.id === current.id)?.running;
    const free = all.filter((f) => f.id !== current.id && !current.functions.includes(f.id));
    ui.edit.innerHTML = `
      <div class="row"><input data-name class="nameinput" value="${esc(current.name)}" maxlength="60" aria-label="Name">
        <button data-play class="${running ? 'on' : ''}">${running ? '■ Aus' : '▶ Anspielen'}</button><button data-dup title="Kopie anlegen">⧉ Duplizieren</button><button data-del class="danger">Löschen</button></div>
      <ol class="cuelist">${current.functions.map((id, i) => `<li><span class="n">${i + 1}</span><span><b>${esc(nameOf(id))}</b></span><span><button data-rm="${id}" title="entfernen">✕</button></span></li>`).join('') || '<li class="muted">Noch leer.</li>'}</ol>
      <div class="row"><select data-add><option value="">＋ Funktion hinzufügen …</option>${free.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></div>`;
  }
  async function set(functions) { try { current = await api.call('collection.update', { id: current.id, functions }); render(); } catch (e) { banner(e.message, 'bad'); } }
  box.addEventListener('click', async (e) => {
    const t = e.target;
    const li = t.closest('.sclist button[data-id]'); if (li) { open(Number(li.dataset.id)); return; }
    if (t.closest('[data-new]')) {
      const name = prompt('Name der neuen Kollektion:', 'Gottesdienst komplett'); if (!name) return;
      try { current = await api.call('collection.create', { name, functions: [] }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (t.dataset.rm) set(current.functions.filter((id) => id !== Number(t.dataset.rm)));
    if (t.hasAttribute('data-play')) { const run = list.find((f) => f.id === current.id)?.running; api.call(run ? 'function.stop' : 'function.start', { id: current.id }).catch((err) => banner(err.message, 'bad')); }
    if (t.hasAttribute('data-dup')) {
      try { const c = await api.call('function.duplicate', { id: current.id }); current = { id: c.id }; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (t.hasAttribute('data-del')) {
      if (!confirm(`Kollektion „${current.name}“ löschen?`)) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  box.addEventListener('change', async (e) => {
    const t = e.target; if (!current) return;
    if (t.hasAttribute('data-add') && t.value) set([...current.functions, Number(t.value)]);
    if (t.hasAttribute('data-name')) { try { await api.call('function.rename', { id: current.id, name: t.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); } }
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f) { f.running = d.running; if (current?.id === d.id && !box.hidden) render(); } });
  return { show() { loadList().catch((e) => banner(e.message, 'bad')); }, select(id) { current = { id }; } };
}
