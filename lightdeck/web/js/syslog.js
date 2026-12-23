// LightDeck Console – Protokoll (wer hat wann was geändert) und Neustart, nur für Admins.
// Neue Datei für LightDeck Console (Apache-2.0). API: system.log, system.restart.
import { t, tServer } from './i18n.js';
import { uiConfirm } from './uidialog.js';

const WHAT = {
  'auth.login': t('angemeldet'), 'auth.login.failed': t('Anmeldung fehlgeschlagen'), 'auth.password.set': t('Passwort geändert'),
  'auth.pin.set': t('PIN geändert'), 'auth.guest.set': t('Gastzugang geändert'), 'auth.users.add': t('Konto angelegt'), 'auth.users.remove': t('Konto gelöscht'),
  'function.start': t('gestartet'), 'function.stop': t('gestoppt'), 'function.toggle': t('umgeschaltet'), 'function.stopAll': t('alles aus'),
  'function.rename': t('umbenannt'), 'function.delete': t('gelöscht'), 'function.intensity.set': t('Fader'), 'function.speed.set': t('Zeiten geändert'),
  'cue.go': t('Ablauf weiter'), 'cue.back': t('Ablauf zurück'), 'cue.goto': t('Ablauf Sprung'), 'cue.stop': t('Ablauf gestoppt'),
  'scene.create': t('Szene angelegt'), 'scene.values.set': t('Szene geändert'), 'scene.capture': t('Stand in Szene übernommen'),
  'chaser.create': t('Ablauf angelegt'), 'chaser.steps.set': t('Ablauf geändert'),
  'matrix.create': t('RGB-Muster angelegt'), 'matrix.update': t('RGB-Muster geändert'), 'efx.create': t('Bewegung angelegt'), 'efx.update': t('Bewegung geändert'),
  'collection.create': t('Kollektion angelegt'), 'collection.update': t('Kollektion geändert'),
  'palette.create': t('Palette angelegt'), 'palette.update': t('Palette geändert'), 'palette.delete': t('Palette gelöscht'),
  'fixture.add': t('Gerät hinzugefügt'), 'fixture.update': t('Gerät geändert'), 'fixture.remove': t('Gerät gelöscht'),
  'group.create': t('Gruppe angelegt'), 'group.update': t('Gruppe geändert'), 'group.delete': t('Gruppe gelöscht'),
  'library.definition.store': t('Gerätedefinition gespeichert'),
  'project.save': t('Projekt gespeichert'), 'project.open': t('Projekt geöffnet'), 'project.new': t('neues Projekt'), 'project.import': t('Projekt importiert'),
  'project.autostart.set': t('Start-Projekt gesetzt'), 'project.undo': t('Rückgängig'), 'project.redo': t('Wiederholen'), 'project.extra.set': t('Layouts/Raum gespeichert'),
  'io.output.set': t('Ausgang geändert'), 'function.path.set': t('Ordner geändert'), 'fixture.channels.set': t('Kanal-Eigenschaften geändert'), 'group.layout': t('Gruppe angeordnet'), 'io.input.profile.set': t('Eingangsprofil gewählt'), 'io.universe.passthrough.set': t('Durchleitung geändert'), 'io.universe.remove': t('Universe entfernt'), 'engine.grandMaster.mode': t('Master-Art geändert'), 'system.update.run': t('Update gestartet'), 'io.dmxusb.set': t('USB-DMX-Adapter eingestellt'), 'io.dmxusb.rescan': t('USB-DMX-Adapter gesucht'), 'media.upload': t('Datei hochgeladen'), 'media.delete': t('Datei gelöscht'), 'audio.create': t('Audio angelegt'), 'video.create': t('Video angelegt'), 'script.create': t('Skript angelegt'), 'script.set': t('Skript geändert'), 'show.create': t('Show angelegt'), 'show.set': t('Show geändert'), 'input.simulate': t('Eingang ausprobiert'), 'io.output.params.set': t('Netzwerk-Ausgang eingestellt'), 'io.input.set': t('Eingang geändert'), 'io.universe.add': t('Universe angelegt'), 'io.universe.rename': t('Universe umbenannt'),
  'engine.blackout.set': t('Blackout'), 'engine.grandMaster.set': t('Master'), 'engine.level.set': t('Helligkeit (Fader)'),
  'engine.override.set': t('Schnellzugriff'), 'engine.override.clear': t('Schnellzugriff freigegeben'), 'system.restart': t('Neustart'),
};
// vom Server eingetragene Absender (keine Kontonamen) in der Sprache der Oberfläche
const who = (e) => (e.user === 'Präsentation' ? t('Präsentation') : e.user ? e.user.replace(/^pin:/, 'PIN ') : t('Gast'));

/** @param {{api, $, esc, banner}} ctx */
export function mountSysLog(ctx) {
  const { api, $, esc, banner } = ctx;
  let entries = [];
  function render() {
    const q = $('#lgFilter').value.trim().toLowerCase();
    const rows = entries.filter((e) => !q || JSON.stringify(e).toLowerCase().includes(q) || (WHAT[e.action] || '').toLowerCase().includes(q));
    $('#lgRows').innerHTML = rows.map((e) => {
      const d = new Date(e.time);
      return `<tr class="${e.error ? 'bad' : ''}"><td class="nowrap">${d.toLocaleDateString()} ${d.toLocaleTimeString()}</td>
        <td>${esc(who(e))}<br><small class="muted">${esc(e.ip || '')}</small></td>
        <td><b>${esc(WHAT[e.action] || e.action)}</b>${e.count > 1 ? ` <small class="muted">×${e.count}</small>` : ''}<br><small class="muted">${esc(tServer(e.detail || ''))}</small>
        ${e.error ? `<br><small class="bad">${esc(tServer(e.error))}</small>` : ''}</td></tr>`;
    }).join('') || `<tr><td colspan="3" class="muted">${t('Keine Einträge.')}</td></tr>`;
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
    if (!(await uiConfirm(t('LightDeck Console neu starten? Das Licht bleibt kurz stehen bzw. geht aus, alle Geräte verbinden sich danach von selbst wieder. Nicht gespeicherte Änderungen gehen verloren.'), { danger: true, ok: t('Neu starten') }))) return;
    try { await api.call('system.restart'); banner(t('Startet neu … die Seite verbindet sich gleich wieder.')); $('#dlgLog').close(); } catch (e) { banner(e.message, 'bad'); }
  };
  return { open() { $('#lgFilter').value = ''; entries = []; render(); $('#dlgLog').showModal(); load(); } };
}
