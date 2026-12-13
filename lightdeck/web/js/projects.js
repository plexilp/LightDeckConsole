// LightDeck Console – Projekte: speichern (mit Versionen), öffnen, neu, Start-Projekt.
// Neue Datei für LightDeck Console (Apache-2.0). API: project.files.list/save/open/new/versions.list/autostart.set.

/**
 * @param {{api, $, esc, banner}} ctx
 */
/** Obergrenze für Uploads über die WebSocket-Verbindung (der Server nimmt höchstens 4 MB je Nachricht an) */
const MAX_UPLOAD = 3.5 * 1024 * 1024;

export function mountProjects(ctx) {
  const { api, $, esc, banner } = ctx;
  const dlg = $('#dlgProjects');
  let openVersions = null;

  /** Autospeichern: nur benannte Projekte; einstellen dürfen Admins */
  function showAutosave(info, admin = api.can('admin')) {
    const sel = $('#pjAutosave');
    if (![...sel.options].some((o) => Number(o.value) === info.autosaveMinutes)) sel.add(new Option(`alle ${info.autosaveMinutes} Minuten`, info.autosaveMinutes));
    sel.value = String(info.autosaveMinutes ?? 0); sel.disabled = !admin;
    $('#pjAutosaveInfo').textContent = !info.autosaveMinutes ? '' : (!info.name ? 'greift, sobald das Projekt einen Namen hat'
      : info.lastAutosave ? `zuletzt ${new Date(info.lastAutosave).toLocaleTimeString('de-DE')}` : 'bei Änderungen');
  }

  async function render() {
    try {
      const [list, info] = await Promise.all([api.call('project.files.list'), api.call('project.info')]);
      $('#pjDir').textContent = list.dir;
      $('#pjCurrent').textContent = info.name ? `· geöffnet: ${info.name}${info.modified ? ' (geändert)' : ''}` : '· noch nicht gespeichert';
      if (!$('#pjName').value) $('#pjName').value = info.name || '';
      const admin = api.can('admin');
      showAutosave(info, admin);
      const items = await Promise.all(list.files.map(async (f) => {
        const versions = openVersions === f.name ? await api.call('project.versions.list', { name: f.name }).catch(() => []) : null;
        return `<li class="${f.current ? 'cur' : ''}"><div class="pjrow"><b>${esc(f.name)}</b>
          <small class="muted">${new Date(f.modified).toLocaleString('de-DE')}${f.autostart ? ' · <span class="ok">Start-Projekt</span>' : ''}</small>
          <span class="grow"></span>
          ${admin ? `<button type="button" data-open="${esc(f.name)}">Öffnen</button>` : ''}
          ${admin ? `<button type="button" data-start="${esc(f.name)}">${f.autostart ? 'kein Start-Projekt' : 'als Start-Projekt'}</button>` : ''}
          ${f.versions ? `<button type="button" data-versions="${esc(f.name)}">${f.versions} Versionen</button>` : ''}</div>
          ${versions ? `<ul class="pjversions">${versions.map((v) => `<li>${esc(v.version.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/, '$3.$2.$1 $4:$5:$6 UTC'))}
            ${admin ? `<button type="button" data-open="${esc(f.name)}" data-version="${esc(v.version)}">diese Fassung öffnen</button>` : ''}</li>`).join('')}</ul>` : ''}</li>`;
      }));
      $('#pjList').innerHTML = items.join('') || '<li class="muted">Noch keine Projekte gespeichert.</li>';
      for (const el of dlg.querySelectorAll('[data-role]')) el.hidden = !api.can(el.dataset.role);
    } catch (e) { banner('Projekte: ' + e.message, 'bad'); }
  }

  $('#pjAutosave').addEventListener('change', async (e) => {
    try { await api.call('project.autosave.set', { minutes: Number(e.target.value) }); showAutosave(await api.call('project.info')); } catch (err) { banner(err.message, 'bad'); }
  });

  async function save(name) {
    try {
      const r = await api.call('project.save', name ? { name } : {});
      banner(`Projekt „${r.name}“ gespeichert.`); setTimeout(() => banner(''), 3000);
      return true;
    } catch (e) {
      if (e.code === 'invalid' && !name) { open(); banner('Bitte einen Namen für das Projekt angeben.', 'bad'); return false; }
      banner('Speichern: ' + e.message, 'bad'); return false;
    }
  }

  function open() { openVersions = null; $('#pjName').value = ''; dlg.showModal(); render(); }

  $('#pjSaveAs').onclick = async () => {
    const name = $('#pjName').value.trim();
    if (!name) { $('#pjName').focus(); return; }
    if (await save(name)) render();
  };
  $('#pjList').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.open) {
        const what = b.dataset.version ? `die Fassung vom ${b.closest('li').firstChild.textContent.trim()} von „${b.dataset.open}“` : `„${b.dataset.open}“`;
        if (!confirm(`${what} öffnen?\nDas laufende Projekt wird ersetzt – nicht gespeicherte Änderungen gehen verloren.`)) return;
        await api.call('project.open', { name: b.dataset.open, ...(b.dataset.version ? { version: b.dataset.version } : {}) });
        dlg.close(); banner(`„${b.dataset.open}“ geöffnet.`); setTimeout(() => banner(''), 3000);
        return;
      }
      if (b.dataset.start !== undefined) {
        const isStart = b.textContent.startsWith('kein');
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
  // Sicherung des Geräts (system.backup/restore): eine JSON-Datei mit allen Projekten, Definitionen, Einstellungen
  $('#pjBackup').onclick = async () => {
    try {
      const b = await api.call('system.backup');
      if (b.modified && !confirm('Das geöffnete Projekt hat ungespeicherte Änderungen – die sind nicht in der Sicherung. Trotzdem sichern?')) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: 'application/json' }));
      a.download = `lightdeck-sicherung-${b.device || 'geraet'}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      banner(`Sicherung erstellt: ${b.projects.length} Projekte, ${b.fixtureDefinitions.length} eigene Gerätedefinitionen.`); setTimeout(() => banner(''), 4000);
    } catch (e) { banner(e.message, 'bad'); }
  };
  // Automatische Sicherung (system.backups.*): Liste, jetzt sichern, Stand zurückholen
  async function renderAuto() {
    if (!api.can('admin')) return;
    try {
      const r = await api.call('system.backups.list');
      $('#pjAutoOn').checked = r.enabled; $('#pjAutoHours').value = String(r.hours);
      $('#pjAutoInfo').textContent = r.backups.length ? `– zuletzt ${new Date(r.backups[0].created).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : '– noch keine';
      $('#pjAutoList').innerHTML = r.backups.map((b) => `<li><span>${esc(new Date(b.created).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}
        <small class="muted">${b.kind === 'auto' ? 'automatisch' : 'von Hand'} · ${Math.max(1, Math.round(b.size / 1024))} KB</small></span>
        <button type="button" data-autorestore="${esc(b.name)}">Zurückholen …</button></li>`).join('') || '<li class="muted small">Noch keine Sicherung – „Jetzt sichern“ oder warten, bis die erste automatisch entsteht.</li>';
    } catch (e) { $('#pjAutoInfo').textContent = '– ' + e.message; }
  }
  const saveAuto = () => api.call('system.backups.settings', { enabled: $('#pjAutoOn').checked, hours: Number($('#pjAutoHours').value) }).then(renderAuto).catch((e) => banner(e.message, 'bad'));
  $('#pjAutoOn').addEventListener('change', saveAuto);
  $('#pjAutoHours').addEventListener('change', saveAuto);
  $('#pjAuto').addEventListener('toggle', () => { if ($('#pjAuto').open) renderAuto(); });
  $('#pjAutoNow').onclick = async () => {
    try { const r = await api.call('system.backups.create'); banner('Gesichert: ' + r.name); setTimeout(() => banner(''), 3000); renderAuto(); } catch (e) { banner(e.message, 'bad'); }
  };
  $('#pjAutoList').addEventListener('click', async (e) => {
    const name = e.target.closest('[data-autorestore]')?.dataset.autorestore; if (!name) return;
    try {
      const b = await api.call('system.backups.get', { name });
      if (!confirm(`Sicherung vom ${new Date(b.created).toLocaleString('de-DE')} zurückholen?\n${b.projects.length} gespeicherte Projekte und ${b.fixtureDefinitions.length} eigene Gerätedefinitionen werden überschrieben (der bisherige Stand bleibt jeweils als Version).`)) return;
      const r = await api.call('system.restore', { backup: b, overwrite: true });
      let msg = `Zurückgeholt: ${r.projects.written.length} Projekte, ${r.fixtureDefinitions.written.length} Gerätedefinitionen.`;
      if (b.current?.xml && confirm(`Auch das damals geöffnete Projekt${b.current.name ? ` „${b.current.name}“` : ''} jetzt laden?\nNicht gespeicherte Änderungen am jetzigen Projekt gehen verloren.`)) {
        await api.call('project.import', { xml: b.current.xml }); msg += ' Geöffnetes Projekt wird geladen …'; dlg.close();
      }
      banner(msg); setTimeout(() => banner(''), 6000); render();
    } catch (err) { banner(err.message, 'bad'); }
  });
  $('#pjRestore').onclick = () => $('#pjRestoreFile').click();
  $('#pjRestoreFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD) { banner('Die Sicherung ist zu groß zum Einspielen über den Browser (höchstens 3,5 MB).', 'bad'); return; }
    let b;
    try { b = JSON.parse(await file.text()); } catch (_) { banner('Die Datei ist keine Sicherung von LightDeck Console.', 'bad'); return; }
    if (b?.format !== 'lightdeck-backup') { banner('Die Datei ist keine Sicherung von LightDeck Console.', 'bad'); return; }
    if (!confirm(`Sicherung vom ${new Date(b.created).toLocaleString('de-DE')} (${b.device || '?'}) einspielen?\n`
      + `${b.projects.length} Projekte, ${b.fixtureDefinitions.length} eigene Gerätedefinitionen${b.autostart ? `, Start-Projekt „${b.autostart}“` : ''}.`)) return;
    const overwrite = confirm('Projekte und Definitionen mit gleichem Namen überschreiben?\nOK = überschreiben (der bisherige Stand bleibt als Version), Abbrechen = vorhandene behalten.');
    try {
      const r = await api.call('system.restore', { backup: b, overwrite });
      banner(`Eingespielt: ${r.projects.written.length} Projekte, ${r.fixtureDefinitions.written.length} Gerätedefinitionen`
        + (r.projects.skipped.length ? ` · behalten: ${r.projects.skipped.join(', ')}` : '') + '.');
      setTimeout(() => banner(''), 6000);
      render();
    } catch (err) { banner(err.message, 'bad'); }
  });

  $('#pjUpload').onclick = () => $('#pjFile').click();
  $('#pjFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD) { banner(`„${file.name}“ ist zu groß (höchstens 3,5 MB).`, 'bad'); return; }
    if (!confirm(`„${file.name}“ laden? Das laufende Projekt wird ersetzt – nicht gespeicherte Änderungen gehen verloren.`)) return;
    try {
      const r = await api.call('project.import', { xml: await file.text() });
      const n = r.installedDefinitions?.length || 0, notes = r.modeNotes || [];
      dlg.close();
      const msg = `„${file.name}“ wird geladen …${n ? ` ${n} eigene${n === 1 ? 's Gerät' : ' Geräte'} übernommen: ${r.installedDefinitions.join(', ')}.` : ''}${notes.length ? ' ' + notes.join(' · ') : ''}`;
      banner(msg, notes.some((x) => /Generic/.test(x)) ? 'bad' : '', 20000);
      // was QLC+ beim Laden bemängelt (z. B. Modus nicht gefunden → „Generic“): zusammen mit den Hinweisen oben anzeigen
      setTimeout(async () => {
        try {
          const info = await api.call('project.info');
          if (info.loadErrors) banner(`${msg} ⚠ Beim Laden gemeldet: ${info.loadErrors.replace(/\s*\n\s*/g, ' · ')}`, 'bad', 20000);
          else if (!n && !notes.length) banner('');
        } catch { /* ohne Verbindung */ }
      }, 3000);
    } catch (err) { banner('Hochladen: ' + err.message, 'bad'); }
  });

  $('#pjNew').onclick = async () => {
    if (!confirm('Neues leeres Projekt beginnen?\nDas laufende Projekt wird geschlossen – nicht gespeicherte Änderungen gehen verloren.')) return;
    try { await api.call('project.new'); dlg.close(); } catch (e) { banner(e.message, 'bad'); }
  };

  return { open, save };
}
