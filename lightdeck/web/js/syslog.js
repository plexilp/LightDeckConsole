// LightDeck Console – Protokoll (wer hat wann was geändert) und Neustart, nur für Admins.
// Neue Datei für LightDeck Console (Apache-2.0). API: system.log, system.restart.

const WHAT = {
  'auth.login': 'angemeldet', 'auth.login.failed': 'Anmeldung fehlgeschlagen', 'auth.password.set': 'Passwort geändert',
  'auth.pin.set': 'PIN geändert', 'auth.guest.set': 'Gastzugang geändert', 'auth.users.add': 'Konto angelegt', 'auth.users.remove': 'Konto gelöscht',
  'function.start': 'gestartet', 'function.stop': 'gestoppt', 'function.toggle': 'umgeschaltet', 'function.stopAll': 'alles aus',
  'function.rename': 'umbenannt', 'function.delete': 'gelöscht', 'function.intensity.set': 'Fader', 'function.speed.set': 'Zeiten geändert',
  'cue.go': 'Ablauf weiter', 'cue.back': 'Ablauf zurück', 'cue.goto': 'Ablauf Sprung', 'cue.stop': 'Ablauf gestoppt',
  'scene.create': 'Szene angelegt', 'scene.values.set': 'Szene geändert', 'scene.capture': 'Stand in Szene übernommen',
  'chaser.create': 'Ablauf angelegt', 'chaser.steps.set': 'Ablauf geändert',
  'matrix.create': 'RGB-Muster angelegt', 'matrix.update': 'RGB-Muster geändert', 'efx.create': 'Bewegung angelegt', 'efx.update': 'Bewegung geändert',
  'collection.create': 'Kollektion angelegt', 'collection.update': 'Kollektion geändert',
  'palette.create': 'Palette angelegt', 'palette.update': 'Palette geändert', 'palette.delete': 'Palette gelöscht',
  'fixture.add': 'Gerät hinzugefügt', 'fixture.update': 'Gerät geändert', 'fixture.remove': 'Gerät gelöscht',
  'group.create': 'Gruppe angelegt', 'group.update': 'Gruppe geändert', 'group.delete': 'Gruppe gelöscht',
  'library.definition.store': 'Gerätedefinition gespeichert',
  'project.save': 'Projekt gespeichert', 'project.open': 'Projekt geöffnet', 'project.new': 'neues Projekt', 'project.import': 'Projekt importiert',
  'project.autostart.set': 'Start-Projekt gesetzt', 'project.undo': 'Rückgängig', 'project.redo': 'Wiederholen', 'project.extra.set': 'Layouts/Raum gespeichert',
  'io.output.set': 'Ausgang geändert', 'function.path.set': 'Ordner geändert', 'fixture.channels.set': 'Kanal-Eigenschaften geändert', 'group.layout': 'Gruppe angeordnet', 'io.input.profile.set': 'Eingangsprofil gewählt', 'io.universe.passthrough.set': 'Durchleitung geändert', 'io.universe.remove': 'Universe entfernt', 'engine.grandMaster.mode': 'Master-Art geändert', 'system.update.run': 'Update gestartet', 'io.dmxusb.set': 'USB-DMX-Adapter eingestellt', 'io.dmxusb.rescan': 'USB-DMX-Adapter gesucht', 'media.upload': 'Datei hochgeladen', 'media.delete': 'Datei gelöscht', 'audio.create': 'Audio angelegt', 'video.create': 'Video angelegt', 'script.create': 'Skript angelegt', 'script.set': 'Skript geändert', 'show.create': 'Show angelegt', 'show.set': 'Show geändert', 'input.simulate': 'Eingang ausprobiert', 'io.output.params.set': 'Netzwerk-Ausgang eingestellt', 'io.input.set': 'Eingang geändert', 'io.universe.add': 'Universe angelegt', 'io.universe.rename': 'Universe umbenannt',
  'engine.blackout.set': 'Blackout', 'engine.grandMaster.set': 'Master', 'engine.level.set': 'Helligkeit (Fader)',
  'engine.override.set': 'Schnellzugriff', 'engine.override.clear': 'Schnellzugriff freigegeben', 'system.restart': 'Neustart',
};
const who = (e) => (e.user ? e.user.replace(/^pin:/, 'PIN ') : 'Gast');

/** @param {{api, $, esc, banner}} ctx */
export function mountSysLog(ctx) {
  const { api, $, esc, banner } = ctx;
  let entries = [];
  function render() {
    const q = $('#lgFilter').value.trim().toLowerCase();
    const rows = entries.filter((e) => !q || JSON.stringify(e).toLowerCase().includes(q) || (WHAT[e.action] || '').toLowerCase().includes(q));
    $('#lgRows').innerHTML = rows.map((e) => {
      const t = new Date(e.time);
      return `<tr class="${e.error ? 'bad' : ''}"><td class="nowrap">${t.toLocaleDateString()} ${t.toLocaleTimeString()}</td>
        <td>${esc(who(e))}<br><small class="muted">${esc(e.ip || '')}</small></td>
        <td><b>${esc(WHAT[e.action] || e.action)}</b>${e.count > 1 ? ` <small class="muted">×${e.count}</small>` : ''}<br><small class="muted">${esc(e.detail || '')}</small>
        ${e.error ? `<br><small class="bad">${esc(e.error)}</small>` : ''}</td></tr>`;
    }).join('') || '<tr><td colspan="3" class="muted">Keine Einträge.</td></tr>';
  }
  async function load() {
    try {
      const r = await api.call('system.log', { limit: 500 });
      entries = r.entries;
      $('#lgRestart').hidden = !r.restartable;
      render();
    } catch (e) { banner(e.message, 'bad'); }
  }
  $('#lgFilter').addEventListener('input', render);
  $('#lgReload').onclick = load;
  $('#lgRestart').onclick = async () => {
    if (!confirm('LightDeck Console neu starten? Das Licht bleibt kurz stehen bzw. geht aus, alle Geräte verbinden sich danach von selbst wieder. Nicht gespeicherte Änderungen gehen verloren.')) return;
    try { await api.call('system.restart'); banner('Startet neu … die Seite verbindet sich gleich wieder.'); $('#dlgLog').close(); } catch (e) { banner(e.message, 'bad'); }
  };
  return { open() { $('#lgFilter').value = ''; entries = []; render(); $('#dlgLog').showModal(); load(); } };
}
