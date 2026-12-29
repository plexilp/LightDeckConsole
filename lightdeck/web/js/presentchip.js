// LightDeck Console – „Folgen“-Anzeige in Bedienen › Ablauf (Paket 5, KONZEPT-BEAMER.md 4.6): Quelle, Lied und Teil der
// Präsentation, Schnell-Aus („⏸ Folgen aus“ / „▶ Folgen an“), nach einem Eingriff von Hand „▶ weiter folgen“, bei unbekanntem
// Lied „zuordnen?“ mit Liedauswahl. Neue Datei für LightDeck Console (Apache-2.0).
// Alles, was von der Präsentation kommt, ist fremd: nur als Text (esc), gekürzt im Server.
import { t, tServer } from './i18n.js';

const SRC = { openlp: 'OpenLP', propresenter: 'ProPresenter', songbeamer: 'SongBeamer', powerpoint: 'PowerPoint', http: 'HTTP', test: 'Test' };

/** @param {{api, esc, banner, canOperate, askLogin}} ctx */
export function mountPresentChip(ctx) {
  const { api, esc, banner } = ctx;
  const box = document.querySelector('#presentChip');
  if (!box) return null;
  let state = null, songs = [];

  async function loadSongs() {
    try { songs = ((await api.call('project.extra.get', { key: 'songs' })).value || []).filter((s) => s && s.chaser !== null && s.chaser !== undefined); }
    catch { songs = []; }
  }
  function line(s) {
    const it = s.item || {};
    if (it.type === 'blank') return t('leere/schwarze Folie – Licht bleibt');
    const bits = [];
    const title = s.match?.title || it.title || s.song;
    if (title) bits.push(title);
    if (s.part?.name) bits.push(s.part.name);
    else if (it.label) {
      /* Teil-Marke aus der Folien-Zuordnung („verse 2“) übersetzt zeigen */
      const m = /^(intro|verse|prechorus|chorus|bridge|instrumental|outro|ending)(?: (\d+))?$/.exec(it.label);
      const kind = m && ({ intro: t('Intro'), verse: t('Strophe'), prechorus: t('Pre-Chorus'), chorus: t('Refrain'), bridge: t('Bridge'),
        instrumental: t('Instrumental'), outro: t('Outro'), ending: t('Schluss') })[m[1]];
      bits.push(kind ? kind + (m[2] ? ' ' + m[2] : '') : it.label);
    }
    if (s.other) bits.push(s.other.type === 'reading' ? t('Lesung') : t('Nicht-Lied'));
    return bits.join(' · ');
  }
  function render() {
    const s = state;
    const on = !!(s && s.enabled);
    box.hidden = !on;
    if (!on) { box.innerHTML = ''; box._sig = ''; return; }
    const sig = JSON.stringify([s.connected, s.error, s.follow, s.paused, s.item, s.part, s.match, s.other, s.unknown, s.source, songs.length]);
    if (box._sig === sig) return;
    box._sig = sig;
    const src = esc(SRC[s.source] || s.source || '');
    const what = esc(line(s));
    let cls = 'ok', icon = '🔗', text;
    if (!s.connected) { cls = 'bad'; icon = '⚠'; text = s.error ? esc(tServer(s.error)) : t('{src}: noch keine Verbindung', { src }); }
    else if (s.follow === false) { cls = 'off'; icon = '⏸'; text = t('Folgen aus') + (what ? ` – <span class="muted">${t('zeigt {what}', { what })}</span>` : ''); }
    else if (s.paused) { cls = 'paused'; icon = '✋'; text = t('Hand – folgt ab nächstem Lied') + (what ? ` <span class="muted">(${what})</span>` : ''); }
    else text = t('folgt {src}', { src }) + (what ? ` – <b>${what}</b>` : '');
    const btn = s.follow === false ? `<button type="button" data-pf="on" class="go">▶ ${t('Folgen an')}</button>`
      : `${s.paused ? `<button type="button" data-pf="on" class="go">▶ ${t('weiter folgen')}</button>` : ''}<button type="button" data-pf="off" title="${t('Das Licht folgt der Präsentation nicht mehr, bis „Folgen an“')}">⏸ ${t('Folgen aus')}</button>`;
    let unk = '';
    if (s.unknown && s.connected) {
      const sug = (s.unknown.suggest || []).map((x) => x.song);
      const ordered = [...songs.filter((x) => sug.includes(x.id)), ...songs.filter((x) => !sug.includes(x.id))];
      unk = `<div class="pchipunk"><span>${t('Unbekanntes Lied „{name}“ – Licht bleibt. Zuordnen?', { name: esc(s.unknown.title) })}</span>
        ${ordered.length ? `<select data-pfsel aria-label="${t('Lied wählen')}">${ordered.map((x) => `<option value="${esc(x.id)}">${sug.includes(x.id) ? '★ ' : ''}${esc(x.title)}</option>`).join('')}</select>
        <button type="button" data-pf="map">${t('Zuordnen')}</button>` : `<span class="muted small">${t('Noch keine Lieder – unter Einrichten › Lieder anlegen.')}</span>`}</div>`;
    }
    box.className = 'pchipbar ' + cls;
    box.innerHTML = `<div class="pchip" role="status"><span class="pchipi" aria-hidden="true">${icon}</span><span class="pchipt">${text}</span><span class="pchipb">${btn}</span></div>${unk}`;
  }
  async function call(method, params) {
    if (!ctx.canOperate()) { ctx.askLogin(); return; }
    try { state = { ...state, ...(await api.call(method, params)) }; render(); }
    catch (e) { banner(e.message, 'bad'); }
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pf]'); if (!b) return;
    if (b.dataset.pf === 'on') call('presentation.follow', { on: true });
    else if (b.dataset.pf === 'off') call('presentation.follow', { on: false });
    else if (b.dataset.pf === 'map') { const song = box.querySelector('[data-pfsel]')?.value; if (song) call('presentation.map.set', { song }); }
  });
  async function load() {
    try { state = await api.call('presentation.state'); } catch { state = null; }
    if (state?.enabled) await loadSongs();
    render();
  }
  api.on('presentation.state', async (d) => {
    const wasUnknown = !!state?.unknown;
    state = d;
    if (d?.unknown && !wasUnknown) await loadSongs();
    render();
  });
  api.on('project.extra', (d) => { if (!d || d.key === 'songs' || d.key === undefined) loadSongs().then(render); });
  api.on('hello', load);
  load();
  return { load, get state() { return state; } };
}
