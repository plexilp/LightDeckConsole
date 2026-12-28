// LightDeck Console – Projekte: speichern (mit Versionen), öffnen, neu, Start-Projekt.
// Neue Datei für LightDeck Console (Apache-2.0). API: project.files.list/save/open/new/versions.list/autostart.set.
import { t, tn, locale, tServer } from './i18n.js';
import { mountProjectMerge } from './projectmerge.js';
import { uiConfirm } from './uidialog.js';
import { openQlcExport } from './qlcexportdlg.js';
import { openEnvDialog } from './envdialog.js';
import { normalizeVenue, venueForSave } from '../sim/venue.js';
import { ROOMS } from '../sim/rooms.js';

/**
 * @param {{api, $, esc, banner}} ctx
 */
/** Obergrenze für Uploads über die WebSocket-Verbindung (der Server nimmt höchstens 4 MB je Nachricht an) */
const MAX_UPLOAD = 3.5 * 1024 * 1024;
const MAX_BACKUP = 64 * 1024 * 1024;   // Sicherung einspielen über HTTP (Grenze im Server)

export function mountProjects(ctx) {
  const { api, $, esc, banner } = ctx;
  const dlg = $('#dlgProjects');
  let openVersions = null;
  let files = [], current = '';   /* gespeicherte Projekte und das geöffnete (für „wird überschrieben“) */
  const norm = (n) => String(n || '').trim().toLowerCase();
  const existing = (n) => files.find((f) => norm(f.name) === norm(n));
  /** unter dem Namensfeld: neu / speichert das geöffnete / überschreibt ein anderes gespeichertes Projekt */
  function nameHint() {
    const name = $('#pjName').value.trim(), f = name ? existing(name) : null, hint = $('#pjNameHint'), btn = $('#pjSaveAs');
    hint.classList.remove('warn');
    if (!name) { hint.hidden = true; btn.textContent = t('Speichern unter'); return; }
    if (f && norm(f.name) === norm(current)) { hint.textContent = t('Speichert das geöffnete Projekt „{name}“ – die vorige Fassung bleibt als Version.', { name: f.name }); btn.textContent = t('Speichern'); }
    else if (f) { hint.textContent = t('⚠ „{name}“ gibt es schon und wird überschrieben – die vorige Fassung bleibt als Version.', { name: f.name }); hint.classList.add('warn'); btn.textContent = t('Überschreiben'); }
    else { hint.textContent = t('Wird als neues Projekt „{name}“ gespeichert.', { name }); btn.textContent = t('Speichern unter'); }
    hint.hidden = false;
  }
  $('#pjName').addEventListener('input', nameHint);

  /** Autospeichern: Art und letzter Stand (einstellen unter ⚙ Einstellungen › Projekt) */
  function showAutosave(info) {
    const mode = info.autosaveMode || (info.autosaveMinutes ? 'minutes' : 'off');
    $('#pjAutosaveMode').textContent = mode === 'change' ? t('bei jeder Änderung') : mode === 'minutes' ? t('alle {n} Minuten', { n: info.autosaveMinutes }) : t('aus');
    $('#pjAutosaveInfo').textContent = mode === 'off' ? '' : (!info.name ? t('greift, sobald das Projekt einen Namen hat')
      : info.lastAutosave ? t('zuletzt {time}', { time: new Date(info.lastAutosave).toLocaleTimeString(locale()) }) : '');
  }

  async function render() {
    try {
      const [list, info] = await Promise.all([api.call('project.files.list'), api.call('project.info')]);
      $('#pjDir').textContent = list.dir;
      $('#pjCurrent').textContent = info.name ? (info.modified ? t('· geöffnet: {name} (geändert)', { name: info.name }) : t('· geöffnet: {name}', { name: info.name })) : t('· noch nicht gespeichert');
      if (!$('#pjName').value) $('#pjName').value = info.name || '';
      files = list.files; current = info.name || '';
      $('#pjNames').innerHTML = files.map((f) => `<option value="${esc(f.name)}"></option>`).join('');
      nameHint();
      const admin = api.can('admin'), canSave = api.can('technician');
      showAutosave(info);
      const items = await Promise.all(list.files.map(async (f) => {
        const versions = openVersions === f.name ? await api.call('project.versions.list', { name: f.name }).catch(() => []) : null;
        return `<li class="${f.current ? 'cur' : ''}"><div class="pjrow"><b>${esc(f.name)}</b>
          <small class="muted">${new Date(f.modified).toLocaleString(locale())}${f.autostart ? ` · <span class="ok">${t('Start-Projekt')}</span>` : ''}</small>
          <span class="grow"></span>
          ${canSave && !f.current ? `<button type="button" data-saveto="${esc(f.name)}" title="${t('Das geöffnete Projekt unter diesem Namen speichern (überschreibt es, die vorige Fassung bleibt als Version)')}">💾 ${t('Hierher speichern')}</button>` : ''}
          ${admin ? `<button type="button" data-open="${esc(f.name)}">${t('Öffnen')}</button>` : ''}
          ${admin ? `<button type="button" data-start="${esc(f.name)}">${f.autostart ? t('kein Start-Projekt') : t('als Start-Projekt')}</button>` : ''}
          ${f.versions ? `<button type="button" data-versions="${esc(f.name)}">${t('{n} Versionen', { n: f.versions })}</button>` : ''}</div>
          ${versions ? `<ul class="pjversions">${versions.map((v) => `<li><span class="pjvtime">${esc(verTime(v))}</span>${v.kind === 'auto'
            ? `<span class="vbadge auto" title="${t('automatisch gespeichert')}">${t('Autosave')}</span>` : `<span class="vbadge manual" title="${t('von Hand gespeichert')}">${t('von Hand')}</span>`}
            ${admin ? `<button type="button" data-open="${esc(f.name)}" data-version="${esc(v.version)}">${t('diese Fassung öffnen')}</button>` : ''}</li>`).join('')}</ul>` : ''}</li>`;
      }));
      $('#pjList').innerHTML = items.join('') || `<li class="muted">${t('Noch keine Projekte gespeichert.')}</li>`;
      for (const el of dlg.querySelectorAll('[data-role]')) el.hidden = !api.can(el.dataset.role);
    } catch (e) { banner(t('Projekte: {error}', { error: e.message }), 'bad'); }
  }

  /** Zeit einer Version in Ortszeit (ältere Server ohne „time“: aus dem Namen, UTC) */
  const verTime = (v) => (v.time ? new Date(v.time).toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : v.version.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d).*$/, '$3.$2.$1 $4:$5:$6 UTC'));

  async function save(name) {
    try {
      const r = await api.call('project.save', name ? { name } : {});
      banner(t('Projekt „{name}“ gespeichert.', { name: r.name })); setTimeout(() => banner(''), 3000);
      return true;
    } catch (e) {
      if (e.code === 'invalid' && !name) { open(); banner(t('Bitte einen Namen für das Projekt angeben.'), 'bad'); return false; }
      banner(t('Speichern: {error}', { error: e.message }), 'bad'); return false;
    }
  }

  function open() { openVersions = null; $('#pjName').value = ''; dlg.showModal(); render(); }

  /** unter einem vorhandenen Namen speichern: nachfragen, wenn es nicht das geöffnete Projekt ist */
  const confirmOverwrite = async (name) => {
    const f = existing(name);
    return !f || norm(f.name) === norm(current)
      || (await uiConfirm(t('„{name}“ überschreiben?\nDas geöffnete Projekt wird unter diesem Namen gespeichert. Die bisherige Fassung von „{name}“ bleibt als Version erhalten.', { name: f.name }), { danger: true, ok: t('Überschreiben') }));
  };
  $('#pjSaveAs').onclick = async () => {
    const name = $('#pjName').value.trim();
    if (!name) { $('#pjName').focus(); return; }
    if (!await confirmOverwrite(name)) return;
    if (await save(existing(name)?.name || name)) render();
  };
  $('#pjList').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.saveto) {
        if (!await confirmOverwrite(b.dataset.saveto)) return;
        $('#pjName').value = b.dataset.saveto;
        if (await save(b.dataset.saveto)) render();
        return;
      }
      if (b.dataset.open) {
        const ask = b.dataset.version
          ? t('die Fassung vom {date} von „{name}“ öffnen?\nDas laufende Projekt wird ersetzt – nicht gespeicherte Änderungen gehen verloren.', { date: b.closest('li').querySelector('.pjvtime')?.textContent.trim() || b.dataset.version, name: b.dataset.open })
          : t('„{name}“ öffnen?\nDas laufende Projekt wird ersetzt – nicht gespeicherte Änderungen gehen verloren.', { name: b.dataset.open });
        if (!(await uiConfirm(ask, { danger: true, ok: t('Öffnen') }))) return;
        await api.call('project.open', { name: b.dataset.open, ...(b.dataset.version ? { version: b.dataset.version } : {}) });
        dlg.close(); banner(t('„{name}“ geöffnet.', { name: b.dataset.open })); setTimeout(() => banner(''), 3000);
        return;
      }
      if (b.dataset.start !== undefined) {
        const isStart = b.textContent === t('kein Start-Projekt');
        await api.call('project.autostart.set', { name: isStart ? null : b.dataset.start });
      }
      if (b.dataset.versions) openVersions = openVersions === b.dataset.versions ? null : b.dataset.versions;
      render();
    } catch (err) { banner(err.message, 'bad'); }
  });
  // Herunterladen (QLC+-Datei, auch im Original-QLC+ zu öffnen) und Hochladen (ersetzt das laufende Projekt)
  $('#pjDownload').onclick = async () => {
    try {
      const [{ xml }, info] = await Promise.all([api.call('project.export', { definitions: true }), api.call('project.info')]);   // eigene Geräte mit in die Datei
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
      a.download = (info.name || 'lightdeck-projekt') + '.qxw';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { banner(e.message, 'bad'); }
  };
  // Für originales QLC+: ZIP mit Gerätetypen, Begleitdatei und Anleitung (qlcexportdlg.js, Stufe K1)
  $('#pjQlcExport').onclick = () => openQlcExport(ctx);
  // Sicherung des Geräts: eine JSON-Datei mit allen Projekten, Definitionen, Liedern, Einstellungen. Über HTTP
  // (GET /api/v2/backup, POST /api/v2/backup/restore), weil sie mit der Lieder-Bibliothek größer als eine WebSocket-Nachricht (4 MB) wird
  const backupHttp = async (url, opts = {}) => {
    const r = await fetch(url, { credentials: 'same-origin', ...opts });
    const text = await r.text();
    let j = null; try { j = JSON.parse(text); } catch (_) { /* unten */ }
    if (!r.ok || !j) throw new Error(j?.error?.message || ('HTTP ' + r.status));
    return { json: j, text };
  };
  $('#pjBackup').onclick = async () => {
    try {
      const { json: b, text } = await backupHttp('/api/v2/backup');
      if (b.modified && !(await uiConfirm(t('Das geöffnete Projekt hat ungespeicherte Änderungen – die sind nicht in der Sicherung. Trotzdem sichern?'), { ok: t('Trotzdem sichern') }))) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = `lightdeck-sicherung-${b.device || 'geraet'}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      banner(t('Sicherung erstellt: {p} Projekte, {d} eigene Gerätedefinitionen.', { p: b.projects.length, d: b.fixtureDefinitions.length })); setTimeout(() => banner(''), 4000);
    } catch (e) { banner(e.message, 'bad'); }
  };
  // Automatische Sicherung (system.backups.*): Liste, jetzt sichern, Stand zurückholen
  async function renderAuto() {
    if (!api.can('admin')) return;
    try {
      const r = await api.call('system.backups.list');
      $('#pjAutoOn').checked = r.enabled; $('#pjAutoHours').value = String(r.hours);
      $('#pjAutoInfo').textContent = r.backups.length ? t('– zuletzt {date}', { date: new Date(r.backups[0].created).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) }) : t('– noch keine');
      $('#pjAutoList').innerHTML = r.backups.map((b) => `<li><span>${esc(new Date(b.created).toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}
        <small class="muted">${b.kind === 'auto' ? t('automatisch') : b.kind === 'ki' ? '🤖 ' + t('vor KI-Änderung') : t('von Hand')} · ${Math.max(1, Math.round(b.size / 1024))} KB</small></span>
        <button type="button" data-autorestore="${esc(b.name)}">${t('Zurückholen …')}</button></li>`).join('') || `<li class="muted small">${t('Noch keine Sicherung – „Jetzt sichern“ oder warten, bis die erste automatisch entsteht.')}</li>`;
    } catch (e) { $('#pjAutoInfo').textContent = '– ' + e.message; }
  }
  const saveAuto = () => api.call('system.backups.settings', { enabled: $('#pjAutoOn').checked, hours: Number($('#pjAutoHours').value) }).then(renderAuto).catch((e) => banner(e.message, 'bad'));
  $('#pjAutoOn').addEventListener('change', saveAuto);
  $('#pjAutoHours').addEventListener('change', saveAuto);
  $('#pjAuto').addEventListener('toggle', () => { if ($('#pjAuto').open) renderAuto(); });
  $('#pjAutoNow').onclick = async () => {
    try { const r = await api.call('system.backups.create'); banner(t('Gesichert: {name}', { name: r.name })); setTimeout(() => banner(''), 3000); renderAuto(); } catch (e) { banner(e.message, 'bad'); }
  };
  $('#pjAutoList').addEventListener('click', async (e) => {
    const name = e.target.closest('[data-autorestore]')?.dataset.autorestore; if (!name) return;
    try {
      const b = await api.call('system.backups.get', { name });
      if (!(await uiConfirm(t('Sicherung vom {date} zurückholen?\n{p} gespeicherte Projekte und {d} eigene Gerätedefinitionen werden überschrieben (der bisherige Stand bleibt jeweils als Version).',
        { date: new Date(b.created).toLocaleString(locale()), p: b.projects.length, d: b.fixtureDefinitions.length }), { danger: true, ok: t('Zurückholen') }))) return;
      const r = await api.call('system.restore', { name, overwrite: true });   // liegt auf dem Gerät, nicht erst hochladen
      let msg = t('Zurückgeholt: {p} Projekte, {d} Gerätedefinitionen.', { p: r.projects.written.length, d: r.fixtureDefinitions.written.length });
      if (b.current?.xml && (await uiConfirm(b.current.name
        ? t('Auch das damals geöffnete Projekt „{name}“ jetzt laden?\nNicht gespeicherte Änderungen am jetzigen Projekt gehen verloren.', { name: b.current.name })
        : t('Auch das damals geöffnete Projekt jetzt laden?\nNicht gespeicherte Änderungen am jetzigen Projekt gehen verloren.'), { danger: true, ok: t('Laden'), cancel: t('Nicht laden') }))) {
        await api.call('project.import', { xml: b.current.xml }); msg += ' ' + t('Geöffnetes Projekt wird geladen …'); dlg.close();
      }
      banner(msg); setTimeout(() => banner(''), 6000); render();
    } catch (err) { banner(err.message, 'bad'); }
  });
  $('#pjRestore').onclick = () => $('#pjRestoreFile').click();
  $('#pjRestoreFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP) { banner(t('Die Sicherung ist zu groß zum Einspielen (höchstens 64 MB).'), 'bad'); return; }
    let b;
    try { b = JSON.parse(await file.text()); } catch (_) { banner(t('Die Datei ist keine Sicherung von LightDeck Console.'), 'bad'); return; }
    if (b?.format !== 'lightdeck-backup') { banner(t('Die Datei ist keine Sicherung von LightDeck Console.'), 'bad'); return; }
    const vars = { date: new Date(b.created).toLocaleString(locale()), device: b.device || '?', p: b.projects.length, d: b.fixtureDefinitions.length, start: b.autostart };
    if (!(await uiConfirm(b.autostart
      ? t('Sicherung vom {date} ({device}) einspielen?\n{p} Projekte, {d} eigene Gerätedefinitionen, Start-Projekt „{start}“.', vars)
      : t('Sicherung vom {date} ({device}) einspielen?\n{p} Projekte, {d} eigene Gerätedefinitionen.', vars), { ok: t('Einspielen') }))) return;
    const overwrite = (await uiConfirm(t('Projekte und Definitionen mit gleichem Namen überschreiben?\nDer bisherige Stand bleibt jeweils als Version erhalten.'), { danger: true, ok: t('Überschreiben'), cancel: t('Vorhandene behalten') }));
    try {
      const r = (await backupHttp('/api/v2/backup/restore?overwrite=' + (overwrite ? 1 : 0), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: file })).json.result;
      const res = { p: r.projects.written.length, d: r.fixtureDefinitions.written.length, kept: r.projects.skipped.join(', ') };
      banner(r.projects.skipped.length ? t('Eingespielt: {p} Projekte, {d} Gerätedefinitionen · behalten: {kept}.', res) : t('Eingespielt: {p} Projekte, {d} Gerätedefinitionen.', res));
      setTimeout(() => banner(''), 6000);
      render();
    } catch (err) { banner(err.message, 'bad'); }
  });

  // Teile einer anderen Projektdatei dazunehmen (project.merge), eigenes Fenster über diesem
  const projectMerge = mountProjectMerge(ctx);
  $('#pjMerge').onclick = () => projectMerge.open();

  $('#pjUpload').onclick = () => $('#pjFile').click();
  $('#pjFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD) { banner(t('„{name}“ ist zu groß (höchstens 3,5 MB).', { name: file.name }), 'bad'); return; }
    if (!(await uiConfirm(t('„{name}“ laden? Das laufende Projekt wird ersetzt – nicht gespeicherte Änderungen gehen verloren.', { name: file.name }), { danger: true, ok: t('Laden') }))) return;
    try {
      const r = await api.call('project.import', { xml: await file.text() });
      const n = r.installedDefinitions?.length || 0, notes = r.modeNotes || [];
      dlg.close();
      const msg = t('„{name}“ wird geladen …', { name: file.name })
        + (n ? ' ' + tn(n, '{n} eigenes Gerät übernommen: {list}.', '{n} eigene Geräte übernommen: {list}.', { list: r.installedDefinitions.join(', ') }) : '')
        + (notes.length ? ' ' + notes.map(tServer).join(' · ') : '');
      banner(msg, notes.some((x) => /Generic/.test(x)) ? 'bad' : '', 20000);
      // was QLC+ beim Laden bemängelt (z. B. Modus nicht gefunden → „Generic“): zusammen mit den Hinweisen oben anzeigen
      setTimeout(async () => {
        try {
          const info = await api.call('project.info');
          if (info.loadErrors) banner(msg + ' ' + t('⚠ Beim Laden gemeldet: {errors}', { errors: info.loadErrors.replace(/\s*\n\s*/g, ' · ') }), 'bad', 20000);
          else if (!n && !notes.length) banner('');
        } catch { /* ohne Verbindung */ }
      }, 3000);
    } catch (err) { banner(t('Hochladen: {error}', { error: err.message }), 'bad'); }
  });

  // Neues Projekt: zuerst die Umgebung wählen (Raum ohne Lampen, js/envdialog.js), dann leeres Projekt mit diesem Raum
  $('#pjNew').onclick = async () => {
    const env = await openEnvDialog({ mode: 'new' });
    if (!env) return;
    if (!(await uiConfirm(t('Neues leeres Projekt beginnen?\nDas laufende Projekt wird geschlossen – nicht gespeicherte Änderungen gehen verloren.'), { danger: true, ok: t('Neu beginnen') }))) return;
    try {
      await api.call('project.new');
      if (env.venue) await api.call('project.extra.set', { key: 'simulator', value: { venue: venueForSave(normalizeVenue(env.venue)), fixtures: {} } });
      dlg.close();
      if (env.venue) { banner(t('Neues Projekt mit der Umgebung „{name}“ – jetzt Lampen hinzufügen (Einrichten › Lampen).', { name: ROOMS[env.key]?.label || env.key }), '', 6000); }
    } catch (e) { banner(e.message, 'bad'); }
  };

  return { open, save };
}
