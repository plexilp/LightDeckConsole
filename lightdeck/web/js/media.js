// LightDeck Console – Einrichten › Audio & Video: Dateien hochladen und als Funktion anlegen (wie Audio/Video in QLC+).
// Neue Datei für LightDeck Console (Apache-2.0). Hochladen über POST /api/v2/media, sonst API v2:
// media.list/delete, audio.create, video.create, function.start/stop. Abgespielt wird von QLC+ auf dem Gerät.

import { mountAudioTrigger } from './audiotrigger.js';
import { t, tn, tServer } from './i18n.js';
import { pageHead, emptyCard } from './pagekit.js';
import { foldHtml } from './morefold.js';
import { uiConfirm } from './uidialog.js';

const size = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

/** @param {{api, $, esc, banner}} ctx */
export function mountMedia(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupMedia');
  box.innerHTML = `${pageHead({ primary: `<label class="filebtn primary">${t('⤒ Datei hochladen')}<input type="file" data-file accept="audio/*,video/*,.mp3,.wav,.ogg,.flac,.m4a,.mp4,.webm,.mkv,.mov" multiple hidden></label>
      <progress data-prog max="1" value="0" hidden></progress>`,
      tip: t('Musik oder Videos hochladen und als Funktion anlegen – dann lassen sie sich wie Szenen im Ablauf, in Shows,\n      auf Layout-Knöpfen oder per Zeitplan starten. Abgespielt wird auf dem Gerät mit LightDeck (Lautsprecher bzw. Bildschirm dort), nicht im Browser.\n      Audio: mp3, wav, ogg, flac, m4a · Video: mp4, webm, mkv, mov · höchstens 50 MB je Datei.'), topic: 'Audio',
      info: '<span data-info class="muted small"></span>' })}
    ${foldHtml('media.more', t('Mehr: Tonausgang'), `<div class="row"><label>${t('Tonausgang')} <select data-dev aria-label="${t('Tonausgang des Geräts')}"></select></label></div>`)}
    <table class="fxtable"><thead><tr><th>${t('Datei')}</th><th>${t('Größe')}</th><th>${t('Funktion')}</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div id="audioTrig" class="audiotrig"></div>`;
  const rows = box.querySelector('[data-rows]');
  const trig = mountAudioTrigger(ctx);
  let files = [], fns = [], used = new Map();

  async function load() {
    try {
      const [m, list] = await Promise.all([api.call('media.list'), api.call('function.list')]);
      files = m.files; fns = list.filter((f) => f.type === 'Audio' || f.type === 'Video');
      api.call('audio.devices').then((d) => {
        const outs = d.devices.filter((x) => x.output);
        box.querySelector('[data-dev]').innerHTML = `<option value="">${t('Standard')}</option>` + outs.map((x) => `<option value="${esc(x.id)}" ${x.id === d.output ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
        box.querySelector('[data-dev]').disabled = !api.can('admin');
      }).catch(() => {});
      // erst vollständig sammeln, dann übernehmen (zwei gleichzeitige Ladevorgänge sollen nichts doppelt eintragen)
      const u = new Map();
      await Promise.all(fns.map(async (f) => { const g = await api.call('media.get', { id: f.id }).catch(() => null); if (g) u.set(g.file, [...(u.get(g.file) || []), f]); }));
      used = u;
      render();
    } catch (e) { if (e.code !== 'closed') banner(t('Audio & Video: {error}', { error: e.message }), 'bad'); }
  }
  function render() {
    rows.innerHTML = files.map((f) => {
      const fl = used.get(f.name) || [];
      return `<tr data-name="${esc(f.name)}"><td>${f.kind === 'video' ? '🎬' : '🎵'} ${esc(f.name)}</td><td class="muted small">${size(f.size)}</td>
        <td>${fl.map((x) => `<button type="button" data-play="${x.id}" class="${x.running ? 'on' : ''}" title="${x.running ? t('stoppen') : t('abspielen')}">${x.running ? '■' : '▶'} ${esc(x.name)}</button>`).join(' ')
          || `<button type="button" data-make>${t('＋ als Funktion')}</button>`}</td>
        <td class="nowrap"><a class="btnlink" href="/api/v2/media/${encodeURIComponent(f.name)}" download title="${t('herunterladen (z. B. zum Sichern)')}">⤓</a>
          <button type="button" data-del class="danger" title="${t('Datei löschen')}">✕</button></td></tr>`;
    }).join('') || `<tr><td colspan="4">${emptyCard({ icon: '🎵', title: t('Noch keine Dateien.'),
      text: t('Lade Musik oder ein Video hoch und mach daraus eine Funktion – dann startet sie wie eine Szene im Ablauf, in einer Show oder per Knopf. Abgespielt wird am Gerät mit LightDeck.'),
      actions: [{ attrs: 'data-proxy="#setupMedia [data-file]"', label: '⤒ ' + t('Erste Datei hochladen'), primary: true }], topic: 'Audio' })}</td></tr>`;
    box.querySelector('[data-info]').textContent = files.length ? tn(files.length, '1 Datei', '{n} Dateien') : '';
  }
  function upload(file) {
    return new Promise((ok, fail) => {
      const x = new XMLHttpRequest();
      x.open('POST', '/api/v2/media?name=' + encodeURIComponent(file.name));
      const prog = box.querySelector('[data-prog]');
      prog.hidden = false; prog.value = 0;
      x.upload.onprogress = (e) => { if (e.lengthComputable) prog.value = e.loaded / e.total; };
      x.onload = () => { prog.hidden = true; let j = {}; try { j = JSON.parse(x.responseText); } catch { /* leer */ }
        if (x.status === 200) ok(j); else fail(new Error(tServer(j.error?.message) || t('Hochladen fehlgeschlagen ({status})', { status: x.status }))); };
      x.onerror = () => { prog.hidden = true; fail(new Error(t('Hochladen abgebrochen – Datei zu groß oder Verbindung weg'))); };
      x.send(file);
    });
  }
  box.querySelector('[data-dev]').addEventListener('change', async (e) => {
    try { await api.call('audio.device.set', { output: e.target.value }); banner(t('Tonausgang gespeichert – gilt für die nächste Wiedergabe.')); setTimeout(() => banner(''), 3000); }
    catch (err) { banner(err.message, 'bad'); }
  });
  box.querySelector('[data-file]').addEventListener('change', async (e) => {
    for (const f of [...e.target.files]) {
      if (f.size > 50 * 1048576) { banner(t('„{name}“ ist größer als 50 MB.', { name: f.name }), 'bad'); continue; }
      try { const r = await upload(f); await api.call(r.kind === 'video' ? 'video.create' : 'audio.create', { file: r.name }).catch(() => {}); banner(t('„{name}“ hochgeladen und als Funktion angelegt.', { name: r.name })); setTimeout(() => banner(''), 3000); }
      catch (err) { banner(err.message, 'bad'); }
    }
    e.target.value = ''; load();
  });
  rows.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-name]'); if (!tr) return;
    const name = tr.dataset.name, f = files.find((x) => x.name === name);
    try {
      const p = e.target.closest('[data-play]');
      if (p) { const fn = fns.find((x) => x.id === Number(p.dataset.play)); await api.call(fn.running ? 'function.stop' : 'function.start', { id: fn.id }); fn.running = !fn.running; render(); return; }
      if (e.target.matches('[data-make]')) { await api.call(f.kind === 'video' ? 'video.create' : 'audio.create', { file: name }); load(); return; }
      if (e.target.matches('[data-del]')) {
        const fl = used.get(name) || [];
        const names = fl.map((x) => t('„{name}“', { name: x.name })).join(', ');
        const ask = !fl.length ? t('Datei „{name}“ löschen?', { name })
          : tn(fl.length, 'Datei „{name}“ löschen?\nDie Funktion {names} dazu wird mit gelöscht (auch aus Abläufen und Shows).',
            'Datei „{name}“ löschen?\nDie Funktionen {names} dazu wird mit gelöscht (auch aus Abläufen und Shows).', { name, names });
        if (!(await uiConfirm(ask, { danger: true, ok: t('Löschen') }))) return;
        for (const id of new Set(fl.map((x) => x.id))) await api.call('function.delete', { id }).catch((err) => { if (err.code !== 'notfound') throw err; });
        await api.call('media.delete', { name }); load();
      }
    } catch (err) { banner(err.message, 'bad'); }
  });
  api.on('media.list', () => { if (!box.hidden) load(); });
  api.on('function.state', (d) => { const f = fns.find((x) => x.id === d.id); if (f) { f.running = d.running; if (!box.hidden) render(); } });
  return { show() { load(); trig.show(); } };
}
