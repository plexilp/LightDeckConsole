// LightDeck Console – Bewegungen (EFX von QLC+) für Moving Heads und Kollektionen (mehrere Funktionen zusammen).
// Neue Datei für LightDeck Console (Apache-2.0). API: efx.*, collection.*, function.speed.set/rename/delete/start/stop.
import { fnNoteField, keepNoteFocus } from './notes.js';
import { listTools, sortedFor } from './listsort.js';
import { t } from './i18n.js';
import { fnOptions } from './fnselect.js';
import { pageHead, edHead, moreMenu, mi, emptyCard, infoTip } from './pagekit.js';
import { foldHtml } from './morefold.js';
import { uiConfirm, uiPrompt } from './uidialog.js';
const FORMS = { Circle: t('Kreis'), Eight: t('Acht'), Line: t('Linie'), Line2: t('Linie (hin und her)'), Diamond: t('Raute'), Square: t('Quadrat'),
  SquareChoppy: t('Quadrat (Sprünge)'), SquareTrue: t('Quadrat (Ecken)'), Leaf: t('Blatt'), Lissajous: 'Lissajous' };
const SPREAD = { parallel: t('alle gleich'), serial: t('nacheinander'), asymmetric: t('versetzt') };

/** gemeinsamer Rahmen: Liste links, Bearbeiten rechts */
function frame(box, newLabel, hint, topic) {
  box.innerHTML = `${pageHead({ primary: `<button class="primary" data-new>＋ ${newLabel}</button>`, tip: hint, topic })}
    <div class="scgrid"><ul class="sclist" data-list></ul><div class="scedit" data-edit></div></div>`;
  return { list: box.querySelector('[data-list]'), edit: box.querySelector('[data-edit]') };
}

/** @param {{api, st, $, esc, banner}} ctx */
export function mountEfx(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupEfx');
  const ui = frame(box, t('Neue Bewegung'), t('Für Moving Heads (Pan/Tilt): Kreise, Achten, Linien über die Bühne.'), 'Bewegungen');
  let list = [], current = null, fixtures = [];
  let tools = null;
  function renderList() {
    tools ??= listTools(ui.list, 'efx', renderList);
    ui.list.innerHTML = tools.apply(list).map((f) => `<li><button data-id="${f.id}" class="${current?.id === f.id ? 'on' : ''}">${esc(f.name)}${f.running ? ` <small>· ${t('an')}</small>` : ''}</button></li>`).join('') || `<li class="muted small">${list.length ? t('Nichts gefunden.') : t('Noch keine Bewegungen.')}</li>`;
  }

  async function loadList() {
    const [fns, fx] = await Promise.all([api.call('function.list'), api.call('fixture.list')]);
    list = fns.filter((f) => f.type === 'EFX'); fixtures = fx;
    renderList();
    if (current && list.some((f) => f.id === current.id)) await open(current.id); else { current = null; render(); }
  }
  async function open(id) { try { current = await api.call('efx.get', { id }); } catch (e) { banner(e.message, 'bad'); current = null; } ui.list.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.id) === id)); render(); }
  const slider = (key, label, min, max) => `<label>${label} <span class="rng"><input type="range" data-k="${key}" min="${min}" max="${max}" value="${current[key]}"><b>${current[key]}</b></span></label>`;
  function render() { keepNoteFocus(renderInner); }   /* 📝 Notiz: Tippen nicht unterbrechen */
  function renderInner() {
    if (!current) { ui.edit.innerHTML = list.length ? `<p class="muted">${t('Links eine Bewegung wählen oder eine neue anlegen.')}</p>` : emptyCard({ icon: '🌀', title: t('Noch keine Bewegungen'),
      text: t('Bewegungen lassen Moving Heads Kreise, Achten oder Linien fahren – z. B. langsam über die Decke beim Lobpreis. Sie laufen wie Szenen im Ablauf oder auf einem Knopf.'),
      actions: [{ attrs: 'data-proxy="#setupEfx [data-new]"', label: '＋ ' + t('Erste Bewegung anlegen'), primary: true }], topic: 'Bewegungen' }); return; }
    const running = list.find((f) => f.id === current.id)?.running;
    const inEfx = new Set(current.fixtures.map((f) => f.fixture));
    const step = current.duration >= 4294967294 ? '' : current.duration / 1000;
    ui.edit.innerHTML = `
      ${edHead({ name: `<input data-name class="nameinput" value="${esc(current.name)}" maxlength="60" aria-label="${t('Name')}" translate="no">`,
        primary: `<button data-play class="primary ${running ? 'on' : ''}">${running ? '■ ' + t('Aus') : '▶ ' + t('Anspielen')}</button>`,
        more: moreMenu([mi('data-dup', '⧉', t('Duplizieren'), t('Kopie anlegen')), mi('data-del', '🗑', t('Löschen'), t('Bewegung löschen'), 'danger')], t('Weitere Aktionen')) })}
      <div class="grid2 mxform">
        <label>${t('Form')} <select data-k="algorithm">${current.algorithms.map((a) => `<option value="${a}" ${a === current.algorithm ? 'selected' : ''}>${FORMS[a] || a}</option>`).join('')}</select></label>
        <label>${t('Dauer einer Runde (s)')} <input data-speed type="number" min="0.1" step="0.1" value="${step}"></label>
        ${slider('width', t('Breite'), 0, 127)}${slider('height', t('Höhe'), 0, 127)}
        ${slider('xOffset', t('Mitte links/rechts'), 0, 255)}${slider('yOffset', t('Mitte oben/unten'), 0, 255)}
        ${slider('rotation', t('Drehung (°)'), 0, 359)}
        <label>${t('Mehrere Lampen')} <select data-k="propagation">${Object.entries(SPREAD).map(([k, v]) => `<option value="${k}" ${k === current.propagation ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        ${infoTip(t('Mehrere Lampen: „alle gleich“ bewegt alle zusammen, „nacheinander“ lässt sie eine nach der anderen folgen, „versetzt“ spiegelt die Bewegung.'))}
      </div>
      <p class="muted small">${t('Lampen (Moving Heads):')}</p>
      <div class="grfx">${fixtures.map((f) => `<label><input type="checkbox" data-fx value="${f.id}" ${inEfx.has(f.id) ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}</div>
      ${foldHtml('efx.more', t('Mehr: Frequenz, Phase, Startpunkt, Notiz'), `<div class="grid2 mxform">
        ${slider('xFrequency', t('Frequenz X'), 0, 32)}${slider('yFrequency', t('Frequenz Y'), 0, 32)}
        ${slider('xPhase', t('Phase X (°)'), 0, 359)}${slider('yPhase', t('Phase Y (°)'), 0, 359)}
        ${slider('startOffset', t('Startpunkt (°)'), 0, 359)}
        <label class="chk"><span><input type="checkbox" data-k="relative" ${current.relative ? 'checked' : ''}> ${t('relativ zur Position aus Szenen')}</span></label>
        <label class="chk"><span><input type="checkbox" data-k="dimmerControl" ${current.dimmerControl ? 'checked' : ''}> ${t('Dimmer mitsteuern')}</span></label>
      </div>${fnNoteField(current.id)}`)}`;
  }
  async function update(params) { try { current = await api.call('efx.update', { id: current.id, ...params }); render(); } catch (e) { banner(e.message, 'bad'); open(current.id); } }

  box.addEventListener('click', async (e) => {
    const el = e.target.closest?.('.ovfmenu button') || e.target;   /* ⋯-Eintrag: Klick auf Symbol/Text zählt für den Knopf */
    const li = el.closest('button[data-id]'); if (li) { open(Number(li.dataset.id)); return; }
    if (el.closest('[data-new]')) {
      const name = (await uiPrompt(t('Name der neuen Bewegung:'), t('Kreis'))); if (!name) return;
      const movers = fixtures.filter((f) => /moving|scan/i.test(f.type)).map((f) => f.id);
      try { current = await api.call('efx.create', { name, fixtures: movers, algorithm: 'Circle', width: 64, height: 64 }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (el.hasAttribute('data-play')) { const run = list.find((f) => f.id === current.id)?.running; api.call(run ? 'function.stop' : 'function.start', { id: current.id }).catch((err) => banner(err.message, 'bad')); }
    if (el.hasAttribute('data-dup')) {
      try { const c = await api.call('function.duplicate', { id: current.id }); current = { id: c.id }; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (el.hasAttribute('data-del')) {
      if (!(await uiConfirm(t('Bewegung „{name}“ löschen? (Rückgängig über ☰)', { name: current.name }), { danger: true, ok: t('Löschen') }))) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  box.addEventListener('input', (e) => { if (e.target.type === 'range') e.target.nextElementSibling.textContent = e.target.value; });
  box.addEventListener('change', async (e) => {
    const el = e.target; if (!current) return;
    if (el.hasAttribute('data-name')) { try { await api.call('function.rename', { id: current.id, name: el.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); } return; }
    if (el.hasAttribute('data-speed') && el.value) { try { await api.call('function.speed.set', { id: current.id, duration: Math.round(Number(el.value) * 1000) }); current = await api.call('efx.get', { id: current.id }); } catch (err) { banner(err.message, 'bad'); } return; }
    if (el.hasAttribute('data-fx')) { update({ fixtures: [...ui.edit.querySelectorAll('input[data-fx]:checked')].map((i) => Number(i.value)) }); return; }
    const k = el.dataset.k; if (!k) return;
    update({ [k]: el.type === 'checkbox' ? el.checked : (el.type === 'range' ? Number(el.value) : el.value) });
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f) { f.running = d.running; if (current?.id === d.id && !box.hidden) render(); } });
  return { show() { loadList().catch((e) => banner(e.message, 'bad')); }, select(id) { current = { id }; } };
}

/** @param {{api, st, $, esc, banner}} ctx */
export function mountCollections(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupColl');
  const ui = frame(box, t('Neue Kollektion'), t('Eine Kollektion startet mehrere Szenen, Lauflichter oder Effekte gemeinsam.'), 'Kollektion');
  let list = [], all = [], current = null;
  let tools = null;
  function renderList() {
    tools ??= listTools(ui.list, 'collections', renderList);
    ui.list.innerHTML = tools.apply(list).map((f) => `<li><button data-id="${f.id}" class="${current?.id === f.id ? 'on' : ''}">${esc(f.name)}${f.running ? ` <small>· ${t('an')}</small>` : ''}</button></li>`).join('') || `<li class="muted small">${t('Noch keine Kollektionen.')}</li>`;
  }
  async function loadList() {
    all = await api.call('function.list');
    list = all.filter((f) => f.type === 'Collection');
    renderList();
    if (current && list.some((f) => f.id === current.id)) await open(current.id); else { current = null; render(); }
  }
  async function open(id) { try { current = await api.call('collection.get', { id }); } catch (e) { banner(e.message, 'bad'); current = null; } render(); }
  const nameOf = (id) => all.find((f) => f.id === id)?.name || `#${id}`;
  function render() { keepNoteFocus(renderInner); }   /* 📝 Notiz: Tippen nicht unterbrechen */
  function renderInner() {
    if (!current) { ui.edit.innerHTML = list.length ? `<p class="muted">${t('Links eine Kollektion wählen oder eine neue anlegen.')}</p>` : emptyCard({ icon: '🧺', title: t('Noch keine Kollektionen'),
      text: t('Eine Kollektion startet mehrere Szenen, Muster oder Bewegungen mit einem Tipp gemeinsam – z. B. „Grundlicht + Kreuz + Lauflicht“.'),
      actions: [{ attrs: 'data-proxy="#setupColl [data-new]"', label: '＋ ' + t('Erste Kollektion anlegen'), primary: true }], topic: 'Kollektion' }); return; }
    const running = list.find((f) => f.id === current.id)?.running;
    const free = all.filter((f) => f.id !== current.id && !current.functions.includes(f.id));
    ui.edit.innerHTML = `
      ${edHead({ name: `<input data-name class="nameinput" value="${esc(current.name)}" maxlength="60" aria-label="${t('Name')}" translate="no">`,
        primary: `<button data-play class="primary ${running ? 'on' : ''}">${running ? '■ ' + t('Aus') : '▶ ' + t('Anspielen')}</button>`,
        more: moreMenu([mi('data-dup', '⧉', t('Duplizieren'), t('Kopie anlegen')), mi('data-del', '🗑', t('Löschen'), t('Kollektion löschen'), 'danger')], t('Weitere Aktionen')) })}
      ${fnNoteField(current.id)}
      <ol class="cuelist">${current.functions.map((id, i) => `<li><span class="n">${i + 1}</span><span><b>${esc(nameOf(id))}</b></span><span><button data-rm="${id}" title="${t('entfernen')}">✕</button></span></li>`).join('') || `<li class="muted">${t('Noch leer.')}</li>`}</ol>
      <div class="row"><select data-add>${fnOptions(free, { empty: '＋ ' + t('Funktion hinzufügen …') })}</select></div>`;
  }
  async function set(functions) { try { current = await api.call('collection.update', { id: current.id, functions }); render(); } catch (e) { banner(e.message, 'bad'); } }
  box.addEventListener('click', async (e) => {
    const el = e.target.closest?.('.ovfmenu button') || e.target;   /* ⋯-Eintrag: Klick auf Symbol/Text zählt für den Knopf */
    const li = el.closest('.sclist button[data-id]'); if (li) { open(Number(li.dataset.id)); return; }
    if (el.closest('[data-new]')) {
      const name = (await uiPrompt(t('Name der neuen Kollektion:'), t('Gottesdienst komplett'))); if (!name) return;
      try { current = await api.call('collection.create', { name, functions: [] }); await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (el.dataset.rm) set(current.functions.filter((id) => id !== Number(el.dataset.rm)));
    if (el.hasAttribute('data-play')) { const run = list.find((f) => f.id === current.id)?.running; api.call(run ? 'function.stop' : 'function.start', { id: current.id }).catch((err) => banner(err.message, 'bad')); }
    if (el.hasAttribute('data-dup')) {
      try { const c = await api.call('function.duplicate', { id: current.id }); current = { id: c.id }; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (el.hasAttribute('data-del')) {
      if (!(await uiConfirm(t('Kollektion „{name}“ löschen?', { name: current.name }), { danger: true, ok: t('Löschen') }))) return;
      try { await api.call('function.delete', { id: current.id }); current = null; await loadList(); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  box.addEventListener('change', async (e) => {
    const el = e.target; if (!current) return;
    if (el.hasAttribute('data-add') && el.value) set([...current.functions, Number(el.value)]);
    if (el.hasAttribute('data-name')) { try { await api.call('function.rename', { id: current.id, name: el.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); } }
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f) { f.running = d.running; if (current?.id === d.id && !box.hidden) render(); } });
  return { show() { loadList().catch((e) => banner(e.message, 'bad')); }, select(id) { current = { id }; } };
}
