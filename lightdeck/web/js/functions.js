// LightDeck Console – Einrichten › Alle Funktionen: Übersicht über alles im Projekt (auch Arten ohne eigenen Editor).
// Neue Datei für LightDeck Console (Apache-2.0). API: function.list/rename/duplicate/delete/start/stop.

export const TYPE_NAMES = { Scene: 'Szene', Chaser: 'Ablauf', Sequence: 'Sequenz', RGBMatrix: 'RGB-Muster', EFX: 'Bewegung',
  Collection: 'Kollektion', Show: 'Show', Audio: 'Audio', Video: 'Video', Script: 'Skript', LineFader: 'Linienfader' };
/** Unterbereich in „Einrichten“, der eine Funktionsart bearbeitet (Abläufe: Bereich „Ablauf“) */
export const EDITOR_OF = { Scene: 'scenes', RGBMatrix: 'matrix', EFX: 'efx', Collection: 'coll', Chaser: 'cue', Sequence: 'cue' };

/**
 * @param {{api, $, esc, banner}} ctx
 * @param {(type: string, id: number) => void} openEditor
 */
export function mountFunctions(ctx, openEditor) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupFn');
  box.innerHTML = `<div class="row"><input data-q placeholder="Suchen …" aria-label="Funktionen durchsuchen">
      <select data-type aria-label="Art"><option value="">alle Arten</option>${Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <span class="grow"></span><span class="muted small" data-info></span></div>
    <table class="fxtable fnall"><thead><tr><th>Art</th><th>Name</th><th>Ordner</th><th></th></tr></thead><tbody data-rows></tbody></table>`;
  const rows = box.querySelector('[data-rows]');
  let list = [];

  async function load() {
    try { list = await api.call('function.list'); render(); } catch (e) { banner(e.message, 'bad'); }
  }
  function render() {
    // nicht neu zeichnen, während ein Name bearbeitet wird
    if (box.contains(document.activeElement) && document.activeElement.classList.contains('name')) return;
    const q = box.querySelector('[data-q]').value.trim().toLowerCase(), type = box.querySelector('[data-type]').value;
    const shown = list.filter((f) => (!type || f.type === type) && (!q || f.name.toLowerCase().includes(q) || (f.path || '').toLowerCase().includes(q)))
      .sort((a, b) => (TYPE_NAMES[a.type] || a.type).localeCompare(TYPE_NAMES[b.type] || b.type) || a.name.localeCompare(b.name, 'de'));
    rows.innerHTML = shown.map((f) => `<tr data-id="${f.id}" class="${f.running ? 'run' : ''}">
      <td>${esc(TYPE_NAMES[f.type] || f.type)}</td>
      <td><input class="name" value="${esc(f.name)}" maxlength="60" aria-label="Name"></td>
      <td class="muted small">${esc(f.path || '')}</td>
      <td class="nowrap"><button data-act="play" title="${f.running ? 'stoppen' : 'anspielen'}">${f.running ? '■' : '▶'}</button>
        ${EDITOR_OF[f.type] ? '<button data-act="edit" title="im Editor öffnen">✎</button>' : ''}
        <button data-act="dup" title="duplizieren">⧉</button><button data-act="del" title="löschen" class="danger">✕</button></td></tr>`).join('')
      || '<tr><td colspan="4" class="muted">Keine Funktionen gefunden.</td></tr>';
    const counts = Object.entries(list.reduce((m, f) => ({ ...m, [f.type]: (m[f.type] || 0) + 1 }), {}))
      .map(([t, n]) => `${n} ${TYPE_NAMES[t] || t}`).join(' · ');
    box.querySelector('[data-info]').textContent = counts;
  }
  box.querySelector('[data-q]').addEventListener('input', render);
  box.querySelector('[data-type]').addEventListener('change', render);
  rows.addEventListener('change', async (e) => {
    if (!e.target.classList.contains('name')) return;
    const f = list.find((x) => x.id === Number(e.target.closest('tr').dataset.id)); if (!f) return;
    try { await api.call('function.rename', { id: f.id, name: e.target.value.trim() }); } catch (err) { banner(err.message, 'bad'); }
    load();
  });
  rows.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const f = list.find((x) => x.id === Number(b.closest('tr').dataset.id)); if (!f) return;
    try {
      if (b.dataset.act === 'play') await api.call(f.running ? 'function.stop' : 'function.start', { id: f.id });
      else if (b.dataset.act === 'edit') { openEditor(f.type, f.id); return; }
      else if (b.dataset.act === 'dup') { const c = await api.call('function.duplicate', { id: f.id }); banner(`Kopie „${c.name}“ angelegt.`); setTimeout(() => banner(''), 2500); }
      else if (b.dataset.act === 'del') {
        if (!confirm(`${TYPE_NAMES[f.type] || f.type} „${f.name}“ löschen? Sie verschwindet auch aus Abläufen, Kollektionen und Layouts (Rückgängig über ☰).`)) return;
        await api.call('function.delete', { id: f.id });
      }
    } catch (err) { banner(err.message, 'bad'); }
    load();
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f && f.running !== d.running) { f.running = d.running; if (!box.hidden) render(); } });
  api.on('function.list', () => { if (!box.hidden) load(); });
  return { show: load };
}
