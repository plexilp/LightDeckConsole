// LightDeck Console – Einrichten › Alle Funktionen: Übersicht über alles im Projekt (auch Arten ohne eigenen Editor).
// Neue Datei für LightDeck Console (Apache-2.0). API: function.list/rename/path.set/duplicate/delete/start/stop/usage,
// project.info/startup.set (★ Startfunktion: startet beim Laden des Projekts).
import { t } from './i18n.js';
import { songOfChaser, songPartOf, onSongIndex } from './songindex.js';
import { pageHead, moreMenu, mi, emptyCard } from './pagekit.js';
import { uiConfirm } from './uidialog.js';

export const TYPE_NAMES = { Scene: t('Szene'), Chaser: t('Ablauf'), Sequence: t('Sequenz'), RGBMatrix: t('RGB-Muster'), EFX: t('Bewegung'),
  Collection: t('Kollektion'), Show: t('Show'), Audio: t('Audio'), Video: t('Video'), Script: t('Skript'), LineFader: t('Linienfader') };
/** Unterbereich in „Einrichten“, der eine Funktionsart bearbeitet (Abläufe: Bereich „Ablauf“) */
export const EDITOR_OF = { Scene: 'scenes', RGBMatrix: 'matrix', EFX: 'efx', Collection: 'coll', Chaser: 'chaser', Sequence: 'seq', Show: 'show', Script: 'script', Audio: 'media', Video: 'media' };

/**
 * @param {{api, $, esc, banner}} ctx
 * @param {(type: string, id: number) => void} openEditor
 */
export function mountFunctions(ctx, openEditor) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupFn');
  box.innerHTML = `${pageHead({ primary: `<input data-q placeholder="${t('Suchen …')}" aria-label="${t('Funktionen durchsuchen')}">
      <select data-type aria-label="${t('Art')}"><option value="">${t('alle Arten')}</option>${Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select data-folder aria-label="${t('Ordner')}"></select><datalist id="fnFolders"></datalist>`,
      tip: t('Alles, was im Projekt startbar ist – Szenen, Abläufe, Muster, Shows, Musik … – in einer Liste: umbenennen, in Ordner legen, anspielen, als Startfunktion setzen oder im passenden Editor öffnen.'), topic: 'Alle Funktionen',
      info: '<span class="muted small" data-info></span>' })}
    <p class="small muted" data-startup></p>
    <table class="fxtable fnall"><thead><tr><th>${t('Art')}</th><th>${t('Name')}</th><th>${t('Ordner')}</th><th></th></tr></thead><tbody data-rows></tbody></table>`;
  const rows = box.querySelector('[data-rows]');
  let list = [], startup = null;

  async function load() {
    try {
      const [l, info] = await Promise.all([api.call('function.list'), api.call('project.info').catch(() => null)]);
      list = l; startup = info?.startupFunction ?? null; render();
    } catch (e) { banner(e.message, 'bad'); }
  }
  // ---- „Wo wird diese Funktion benutzt?“
  const AREAS = { layouts: t('Layout'), inputs: t('Tasten & Regler'), schedules: t('Zeitplan'), audioTriggers: t('Licht nach Musik') };
  const dlg = document.createElement('dialog');
  dlg.className = 'usagedlg';
  document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-uclose]')) dlg.close(); });
  async function showUsage(f) {
    let r = [];
    try { r = await api.call('function.usage', { id: f.id }); } catch (err) { banner(err.message, 'bad'); return; }
    const line = (u) => (u.kind === 'startup' ? t('★ Startfunktion – startet beim Laden des Projekts')
      : u.kind === 'function' ? t('{type} „{name}“', { type: esc(TYPE_NAMES[u.type] || u.type), name: esc(u.name) })
        : [AREAS[u.area] || esc(u.area), ...u.path.map((p) => t('„{name}“', { name: esc(p) }))].join(' › '));
    dlg.innerHTML = `<h2>${t('Wo wird „{name}“ benutzt?', { name: esc(f.name) })}</h2>
      ${r.length ? `<ul class="usage">${[...new Set(r.map(line))].map((x) => `<li>${x}</li>`).join('')}</ul>` : `<p class="muted">${t('Nirgends – die Funktion wird nur direkt gestartet (Einrichten oder Bedienen).')}</p>`}
      <div class="row end"><button type="button" data-uclose class="primary">${t('Schließen')}</button></div>`;
    dlg.showModal();
  }
  function render() {
    // nicht neu zeichnen, während ein Name bearbeitet wird
    if (box.contains(document.activeElement) && /^(name|path)$/.test(document.activeElement.className)) return;
    const q = box.querySelector('[data-q]').value.trim().toLowerCase(), type = box.querySelector('[data-type]').value;
    // Ordner (wie im Funktions-Manager von QLC+): Auswahl und Vorschläge aus allen vorhandenen Ordnern
    const fsel = box.querySelector('[data-folder]'); const folder = fsel.value;
    const folders = [...new Set(list.map((f) => f.path || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
    const songFolders = new Set(list.filter((f) => f.path && (songOfChaser(f.id) || songPartOf(f.id))).map((f) => f.path));   /* Ordner eines Lieds (Lieder/…) */
    const songTag = (f) => { const sg = songOfChaser(f.id), sp = !sg && songPartOf(f.id);
      return sg ? `<br><small class="fnsong" title="${t('Lied-Ablauf – Teile und Reihenfolge unter Einrichten › Lieder')}">🎵 ${t('Lied')}</small>`
        : sp ? `<br><small class="fnsong" title="${esc(t('Teil „{part}“ des Lieds „{name}“', { part: sp.part, name: sp.song.title }))}">🎵 ${t('Lied-Teil')}</small>` : ''; };
    fsel.innerHTML = `<option value="">${t('alle Ordner')}</option><option value="\u0000" ${folder === '\u0000' ? 'selected' : ''}>${t('ohne Ordner')}</option>` +
      folders.map((p) => `<option value="${esc(p)}" ${p === folder ? 'selected' : ''}>${songFolders.has(p) ? '🎵' : '📁'} ${esc(p)}</option>`).join('');
    box.querySelector('#fnFolders').innerHTML = folders.map((p) => `<option value="${esc(p)}">`).join('');
    const inFolder = (f) => !folder || (folder === '\u0000' ? !f.path : f.path === folder || (f.path || '').startsWith(folder + '/'));
    const shown = list.filter((f) => (!type || f.type === type) && inFolder(f) && (!q || f.name.toLowerCase().includes(q) || (f.path || '').toLowerCase().includes(q)))
      .sort((a, b) => (a.path || '').localeCompare(b.path || '', 'de') || (TYPE_NAMES[a.type] || a.type).localeCompare(TYPE_NAMES[b.type] || b.type) || a.name.localeCompare(b.name, 'de'));
    rows.innerHTML = shown.map((f) => `<tr data-id="${f.id}" class="${f.running ? 'run' : ''}">
      <td>${esc(TYPE_NAMES[f.type] || f.type)}${songTag(f)}</td>
      <td><input class="name" value="${esc(f.name)}" maxlength="60" aria-label="${t('Name')}"></td>
      <td><input class="path" value="${esc(f.path || '')}" list="fnFolders" maxlength="120" placeholder="–" aria-label="${t('Ordner')}" title="${t('Ordner, Unterordner mit /')}"></td>
      <td class="nowrap"><button data-act="play" title="${f.running ? t('stoppen') : t('anspielen')}">${f.running ? '■' : '▶'}</button>
        <button data-act="startup" class="${startup === f.id ? 'on' : ''}" title="${startup === f.id ? t('Startfunktion – nicht mehr beim Laden starten') : t('Als Startfunktion: startet beim Laden des Projekts')}" aria-pressed="${startup === f.id}">${startup === f.id ? '★' : '☆'}</button>
        ${EDITOR_OF[f.type] ? `<button data-act="edit" title="${t('im Editor öffnen')}">✎</button>` : ''}
        ${moreMenu([mi('data-act="usage"', '🔍', t('Wo benutzt?'), t('Wo wird diese Funktion benutzt?')), mi('data-act="dup"', '⧉', t('Duplizieren')), mi('data-act="del"', '🗑', t('Löschen'), '', 'danger')], t('Weitere Aktionen'))}</td></tr>`).join('')
      || (list.length ? `<tr><td colspan="4" class="muted">${t('Keine Funktionen gefunden.')}</td></tr>` : `<tr><td colspan="4">${emptyCard({ icon: '🗂', title: t('Noch keine Funktionen'),
        text: t('Hier steht später alles, was sich starten lässt: Szenen, Abläufe, Muster, Bewegungen, Shows, Musik. Am besten fängst du mit einer Szene an.'),
        actions: [{ attrs: 'data-proxy="#setupNav button[data-sub=scenes]"', label: '🎨 ' + t('Zu den Szenen'), primary: true }], topic: 'Alle Funktionen' })}</td></tr>`);
    const counts = Object.entries(list.reduce((m, f) => ({ ...m, [f.type]: (m[f.type] || 0) + 1 }), {}))
      .map(([ty, n]) => `${n} ${TYPE_NAMES[ty] || ty}`).join(' · ');
    box.querySelector('[data-info]').textContent = counts;
    const sf = list.find((x) => x.id === startup);
    box.querySelector('[data-startup]').innerHTML = sf ? t('★ Startfunktion: „{name}“ startet beim Laden des Projekts.', { name: esc(sf.name) })
      : t('☆ antippen, damit eine Funktion beim Laden des Projekts startet (z. B. eine Grundbeleuchtung).');
  }
  box.querySelector('[data-q]').addEventListener('input', render);
  box.querySelector('[data-type]').addEventListener('change', render);
  box.querySelector('[data-folder]').addEventListener('change', render);
  rows.addEventListener('change', async (e) => {
    const isPath = e.target.classList.contains('path');
    if (!isPath && !e.target.classList.contains('name')) return;
    const f = list.find((x) => x.id === Number(e.target.closest('tr').dataset.id)); if (!f) return;
    try {
      if (isPath) await api.call('function.path.set', { id: f.id, path: e.target.value.trim() });
      else await api.call('function.rename', { id: f.id, name: e.target.value.trim() });
    } catch (err) { banner(err.message, 'bad'); }
    e.target.blur();
    load();
  });
  rows.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const f = list.find((x) => x.id === Number(b.closest('tr').dataset.id)); if (!f) return;
    try {
      if (b.dataset.act === 'play') await api.call(f.running ? 'function.stop' : 'function.start', { id: f.id });
      else if (b.dataset.act === 'edit') { openEditor(f.type, f.id); return; }
      else if (b.dataset.act === 'usage') { showUsage(f); return; }
      else if (b.dataset.act === 'startup') { await api.call('project.startup.set', { id: startup === f.id ? null : f.id }); }
      else if (b.dataset.act === 'dup') { const c = await api.call('function.duplicate', { id: f.id }); banner(t('Kopie „{name}“ angelegt.', { name: c.name })); setTimeout(() => banner(''), 2500); }
      else if (b.dataset.act === 'del') {
        if (!(await uiConfirm(t('{type} „{name}“ löschen? Sie verschwindet auch aus Abläufen, Kollektionen und Layouts (Rückgängig über ☰).', { type: TYPE_NAMES[f.type] || f.type, name: f.name }), { danger: true, ok: t('Löschen') }))) return;
        await api.call('function.delete', { id: f.id });
      }
    } catch (err) { banner(err.message, 'bad'); }
    load();
  });
  api.on('function.state', (d) => { const f = list.find((x) => x.id === d.id); if (f && f.running !== d.running) { f.running = d.running; if (!box.hidden) render(); } });
  api.on('function.list', () => { if (!box.hidden) load(); });
  onSongIndex(() => { if (!box.hidden && list.length) render(); });
  return { show: load };
}
