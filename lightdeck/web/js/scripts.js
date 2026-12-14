// LightDeck Console – Einrichten › Skripte: Skript-Funktionen von QLC+ 5 (JavaScript mit Engine.*) schreiben und testen.
// Neue Datei für LightDeck Console (Apache-2.0). API: script.get/create/set, function.start/stop.
import { listTools, sortedFor } from './listsort.js';
import { t } from './i18n.js';
// Befehle per Knopf einfügen, damit man die Schreibweise nicht kennen muss. Engine.systemCommand ist gesperrt.

/** @param {{api, $, esc, banner}} ctx */
export function mountScripts(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupScript');
  box.innerHTML = `<div class="row">
      <label>${t('Skript')} <select data-sel aria-label="${t('Skript')}"></select></label>
      <button type="button" data-new>${t('＋ Neues Skript')}</button>
      <button type="button" data-rename title="${t('Skript umbenennen')}">${t('✎ Umbenennen')}</button><button type="button" data-dup title="${t('Kopie des Skripts anlegen')}">${t('⧉ Duplizieren')}</button><button type="button" data-del title="${t('Skript löschen')}">${t('🗑 Löschen')}</button>
      <span class="grow"></span>
      <button type="button" data-run class="primary">${t('▶ Ausführen')}</button><button type="button" data-stop>${t('■ Stopp')}</button></div>
    <p class="muted small">${t('Ein Skript läuft Zeile für Zeile in QLC+ ab – z. B. Szene an, 10 Sekunden warten, nächste Szene.\n      Befehle über die Knöpfe einfügen; Kenner schreiben JavaScript mit <code>Engine.…</code>.')}</p>
    <div class="row scins">
      <select data-fn aria-label="${t('Funktion')}"></select>
      <button type="button" data-ins="start">${t('＋ starten')}</button><button type="button" data-ins="stop">${t('＋ stoppen')}</button>
      <button type="button" data-ins="waitstop">${t('＋ warten bis fertig')}</button>
      <label>${t('Sekunden')} <input type="number" data-sec min="0.1" step="0.5" value="5" class="tiny"></label><button type="button" data-ins="wait">${t('＋ warten')}</button>
      <button type="button" data-ins="bon">${t('＋ Blackout an')}</button><button type="button" data-ins="boff">${t('＋ Blackout aus')}</button>
      <button type="button" data-ins="loop">${t('＋ Schleife')}</button></div>
    <textarea data-text class="sctext" spellcheck="false" rows="14" aria-label="${t('Skript')}"></textarea>
    <div class="row"><span data-err class="small"></span><span class="grow"></span><span data-state class="muted small"></span>
      <button type="button" data-save class="primary">${t('✓ Speichern')}</button></div>`;
  let fns = [], cur = null, dirty = false;
  const ta = box.querySelector('[data-text]');

  async function load(keepId) {
    try {
      fns = await api.call('function.list');
      const scripts = fns.filter((f) => f.type === 'Script');
      const want = keepId ?? cur?.id ?? scripts[0]?.id;
      // erst das Skript holen, dann Auswahl und Inhalt zusammen umstellen (sonst zeigte die Auswahl schon das neue, die Knöpfe meinten noch das alte)
      const next = scripts.some((f) => f.id === want) ? await api.call('script.get', { id: want }) : null;
      box.querySelector('[data-sel]').innerHTML = sortedFor('scripts', scripts).map((f) => `<option value="${f.id}" ${f.id === want ? 'selected' : ''}>${esc(f.name)}</option>`).join('') || `<option value="">${t('(noch kein Skript)')}</option>`;
      box.querySelector('[data-fn]').innerHTML = fns.filter((f) => f.type !== 'Script' || f.id !== want).map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
      cur = next;
      ta.value = cur?.text ?? ''; ta.disabled = !cur; dirty = false;
      for (const b of box.querySelectorAll('[data-rename], [data-dup], [data-del], [data-run], [data-stop], [data-save]')) b.disabled = !cur;
      showErr(); state();
    } catch (e) { if (e.code !== 'closed') banner(t('Skripte: {error}', { error: e.message }), 'bad'); }
  }
  function showErr() {
    const el = box.querySelector('[data-err]');
    el.className = 'small ' + (cur?.errors?.length ? 'bad' : 'ok');
    el.textContent = !cur ? '' : cur.errors.length ? '⚠ ' + cur.errors.join(' · ') : t('✓ keine Fehler gefunden');
  }
  const state = () => { box.querySelector('[data-state]').textContent = dirty ? t('nicht gespeichert') : (cur?.running ? t('läuft') : ''); };
  async function save() {
    if (!cur) return;
    try { cur = await api.call('script.set', { id: cur.id, text: ta.value }); dirty = false; showErr(); state(); return true; }
    catch (e) { banner(e.message, 'bad'); return false; }
  }
  function insert(line) {
    const at = ta.selectionStart ?? ta.value.length;
    const before = ta.value.slice(0, at), after = ta.value.slice(at);
    const nl = before && !before.endsWith('\n') ? '\n' : '';
    ta.value = before + nl + line + '\n' + after;
    ta.selectionStart = ta.selectionEnd = (before + nl + line + '\n').length;
    ta.focus(); dirty = true; state();
  }
  box.addEventListener('click', async (e) => {
    const el = e.target;
    try {
      if (el.matches('[data-new]')) {
        const name = prompt(t('Name des neuen Skripts:'), t('Skript {n}', { n: fns.filter((f) => f.type === 'Script').length + 1 })); if (!name) return;
        const s = await api.call('script.create', { name: name.trim(), text: '' }); await load(s.id); ta.focus(); return;
      }
      if (!cur) return;
      if (el.matches('[data-save]')) { await save(); return; }
      const name = fns.find((f) => f.id === cur.id)?.name || t('Skript');
      if (el.matches('[data-rename]')) {
        const n = prompt(t('Neuer Name des Skripts:'), name); if (!n?.trim() || n.trim() === name) return;
        await api.call('function.rename', { id: cur.id, name: n.trim() }); await load(cur.id); return;
      }
      if (el.matches('[data-dup]')) { if (dirty && !(await save())) return; const c = await api.call('function.duplicate', { id: cur.id }); await load(c.id); return; }
      if (el.matches('[data-del]')) {
        if (!confirm(t('Skript „{name}“ löschen? (Rückgängig über ☰)', { name }))) return;
        const id = cur.id; cur = null; dirty = false;
        await api.call('function.delete', { id }); await load(); return;
      }
      if (el.matches('[data-run]')) { if (dirty && !(await save())) return; await api.call('function.start', { id: cur.id }); return; }
      if (el.matches('[data-stop]')) { await api.call('function.stop', { id: cur.id }); return; }
      const k = el.dataset.ins; if (!k) return;
      const fid = Number(box.querySelector('[data-fn]').value), fname = fns.find((f) => f.id === fid)?.name || '';
      const sec = Math.max(0.1, Number(box.querySelector('[data-sec]').value) || 1);
      if (k === 'start') insert(`Engine.startFunction(${fid}); // ${fname}`);
      if (k === 'stop') insert(`Engine.stopFunction(${fid}); // ${fname}`);
      if (k === 'waitstop') insert(`Engine.waitFunctionStop(${fid}); // ${t('bis „{name}“ fertig ist', { name: fname })}`);
      if (k === 'wait') insert(`Engine.waitTime(${Math.round(sec * 1000)}); // ${sec} s`);
      if (k === 'bon') insert('Engine.setBlackout(true);');
      if (k === 'boff') insert('Engine.setBlackout(false);');
      if (k === 'loop') insert(`for (let i = 0; i < 3; i++) {\n  // ${t('Befehle hier einfügen – sie laufen 3-mal')}\n}`);
    } catch (err) { banner(err.message, 'bad'); }
  });
  ta.addEventListener('input', () => { dirty = true; state(); });
  box.querySelector('[data-sel]').addEventListener('change', async (e) => {
    if (dirty && !confirm(t('Änderungen am Skript verwerfen?'))) { e.target.value = String(cur.id); return; }
    load(Number(e.target.value));
  });
  api.on('function.state', (d) => { if (cur && d.id === cur.id) { cur.running = d.running; state(); } });
  api.on('function.list', () => { if (!box.closest('.sub')?.hidden && !dirty) load(); });
  return { show: () => load(), select(id) { cur = { id }; } };
}
