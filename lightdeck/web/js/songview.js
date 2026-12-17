// LightDeck Console – Lied-Ansicht: aktuelles Lied mit seinen Teilen (Kacheln in der Reihenfolge), Weiter/Zurück, Springen nach
// Teil-Art, voriges/nächstes Lied. Im Bereich „Ablauf“ (Umschalter „Liste | Lied“) und als Layout-Element „Lied“ (kompakt).
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-LIEDER-AUSWAHL.md, A.6.
// Alles läuft über den Server (song.*, lightdeck/server/ldcapi_songs.cpp); den Zustand meldet das Ereignis song.state an alle
// Geräte – so bleiben mehrere Geräte gleich, und Numpad/MIDI-Tasten wirken auch hier sichtbar.
import { KINDS } from './songs.js';
import { t } from './i18n.js';
import { songById, songNotesHtml, notesShown } from './notes.js';
import { onSongIndex } from './songindex.js';

const kindLabel = (k) => KINDS[k]?.label || k || '';
const kindColor = (p) => p.color || KINDS[p.kind]?.color || '#56607a';

/** @param {{api, esc, banner, canOperate, askLogin}} ctx */
export function mountSongView(ctx) {
  const { api, esc, banner } = ctx;
  let state = null;

  function html(compact, notes = '') {
    const s = state;
    if (!s || !s.song) {
      const list = s?.songs || [];
      return `<div class="svempty muted">${list.length ? t('Noch kein Lied gewählt – unten ein Lied antippen oder „Weiter“.') : t('Noch keine Lieder – unter Einrichten › Lieder anlegen.')}</div>
        ${compact ? '' : songList(list)}
        <div class="svfoot"><span class="svnext"></span><button type="button" class="svgo go" data-sv="next" ${list.length ? '' : 'disabled'}>${t('Weiter')} ▶</button></div>`;
    }
    const parts = s.parts || [], cur = s.running ? s.index : -1, nextIdx = s.next ? (s.running ? cur + 1 : 0) : -1;
    const svc = s.service;
    const tiles = parts.map((p, i) => `<li><button type="button" class="svtile ${i === cur ? 'cur' : ''} ${i === nextIdx ? 'next' : ''}" data-svgo="${i}" style="--c:${esc(kindColor(p))}"
        aria-label="${esc(t('Teil {n}: {name}', { n: i + 1, name: p.name || kindLabel(p.kind) }))}" ${i === cur ? 'aria-current="step"' : ''}>
        <small>${i + 1} · ${esc(kindLabel(p.kind))}${i === nextIdx ? ' · ' + t('als Nächstes') : ''}</small><b>${esc(p.name || kindLabel(p.kind))}</b></button></li>`).join('')
      || `<li class="muted small">${t('Dieses Lied hat noch keine Teile in der Reihenfolge.')}</li>`;
    const kinds = Object.keys(KINDS).filter((k) => parts.some((p) => p.kind === k));
    const pos = svc && svc.songIndex >= 0 ? ` · ${t('Lied {n} von {count}', { n: svc.songIndex + 1, count: svc.count })}` : '';
    const nextTxt = s.next ? t('als Nächstes: {name}', { name: s.next.name || kindLabel(s.next.kind) }) : s.running ? t('Ende des Lieds') : '';
    return `<div class="svhead">
        <button type="button" class="svsong" data-sv="prevSong" title="${t('voriges Lied')}" aria-label="${t('voriges Lied')}">◀<span class="lbl"> ${t('voriges Lied')}</span></button>
        <div class="svtitle"><small>${esc(svc ? svc.name : t('Lied'))}${pos}${s.running ? '' : ' · ' + t('gestoppt')}</small><b>${esc(s.title)}</b></div>
        <button type="button" class="svsong" data-sv="nextSong" title="${t('nächstes Lied')}" aria-label="${t('nächstes Lied')}"><span class="lbl">${t('nächstes Lied')} </span>▶</button>
      </div>
      ${notes ? `<div class="svnotes notesblk${compact ? ' compact' : ''}">${notes}</div>` : ''}
      <div class="svbody">
        <div class="svmain">
          <ol class="svtiles" aria-label="${t('Teile – antippen springt dorthin')}">${tiles}</ol>
          ${!compact && kinds.length ? `<div class="svjump"><span class="muted small">${t('Springen')}</span>${kinds.map((k) => `<button type="button" data-svkind="${k}" style="--c:${KINDS[k].color}">${esc(kindLabel(k))}</button>`).join('')}</div>` : ''}
        </div>
        ${compact ? '' : songList(s.songs || [])}
      </div>
      <div class="svfoot">
        <button type="button" data-sv="prev" aria-label="${t('Zurück')}" title="${t('voriger Teil')}" ${cur > 0 ? '' : 'disabled'}>◀<span class="lbl"> ${t('Zurück')}</span></button>
        <span class="svnext">${esc(nextTxt)}</span>
        ${compact ? '' : `<button type="button" data-sv="stop" aria-label="${t('Stopp')}" title="${t('Lied ausblenden')}" ${s.running ? '' : 'disabled'}>■<span class="lbl"> ${t('Stopp')}</span></button>`}
        <button type="button" class="svgo go" data-sv="next" ${s.running && !s.next ? 'disabled' : ''}>${s.running ? t('Weiter') : t('Start')} ▶</button>
      </div>`;
  }
  function songList(list) {
    if (!list.length) return '';
    const cur = state?.service ? state.service.songIndex : list.findIndex((x) => x.song === state?.song);
    return `<ol class="svsongs" aria-label="${t('Lieder')}">${list.map((x, i) => `<li><button type="button" class="${i === cur ? 'cur' : ''}" data-svsong="${esc(x.song)}" ${x.step !== undefined ? `data-svstep="${x.step}"` : ''}>
      <span class="n">${i + 1}</span>${esc(x.title)}</button></li>`).join('')}</ol>`;
  }
  /** alle Lied-Ansichten auf der Seite neu zeichnen (Bereich „Ablauf“ und Layout-Elemente) */
  const listeners = new Set();
  function renderAll() {
    for (const el of document.querySelectorAll('[data-songview]')) render(el);
    for (const fn of listeners) { try { fn(state); } catch (e) { console.error(e); } }   /* Ablauf-Liste, Lied-Leiste, Lieder-Editor */
  }
  /** Notizen des Lieds (Lied, aktueller Teil, Besetzung) – im Bereich „Ablauf“ nach dem Schalter „📝 Notizen“ des Geräts,
      im Layout-Element nach seiner Einstellung (data-svnotes) */
  function notesOf(el, compact) {
    const on = compact ? el.dataset.svnotes === '1' : notesShown('cue');
    if (!on || !state?.song) return '';
    return songNotesHtml(songById(state.song), state.running ? state.part : null, { esc, bare: true });
  }
  function render(el) {
    const compact = el.dataset.songview === 'compact';
    const notes = notesOf(el, compact);
    const sig = JSON.stringify(state) + compact + notes;
    if (el._sig === sig) return;
    el._sig = sig;
    el.innerHTML = html(compact, notes);
    el.classList.toggle('running', !!state?.running);
    el.closest('.widget')?.classList.toggle('on', !!state?.running);   /* Layout-Element leuchtet, solange ein Lied läuft */
    el.querySelector('.svtile.cur')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  async function call(method, params = {}) {
    if (!ctx.canOperate()) { ctx.askLogin(); return; }
    try {
      const r = await api.call(method, params);
      if (r && typeof r === 'object' && 'song' in r) { state = r; renderAll(); }
    } catch (e) { banner(t('Lied: {error}', { error: e.message }), 'bad'); }
  }
  /** Tipp/Klick in einer Lied-Ansicht; true = behandelt */
  function act(target) {
    const b = target.closest?.('button'); if (!b || b.disabled) return false;
    if (b.dataset.sv) { call('song.' + b.dataset.sv); return true; }
    if (b.dataset.svgo !== undefined) { call('song.go', { song: state?.song, index: Number(b.dataset.svgo) }); return true; }
    if (b.dataset.svkind) { call('song.kind', { kind: b.dataset.svkind }); return true; }
    if (b.dataset.svsong) { call('song.go', { song: b.dataset.svsong }); return true; }
    return false;
  }
  async function load() {
    try { state = await api.call('song.state'); renderAll(); } catch { /* ältere Version ohne song.* */ }
  }
  api.on('song.state', (d) => { state = d; renderAll(); });
  onSongIndex(() => { for (const el of document.querySelectorAll('[data-songview]')) render(el); });   /* Notizen geändert */
  api.on('hello', load);

  return {
    load, act, render, renderAll, call,
    /** bei jedem neuen Stand (song.state, Antworten) aufrufen */
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    get state() { return state; },
    /** Markup-Hülle für ein Layout-Element (wird beim nächsten renderAll gefüllt) */
    host: (compact, notes) => `<div class="songview${compact ? ' compact' : ''}" data-songview="${compact ? 'compact' : 'full'}" ${notes ? 'data-svnotes="1"' : ''}>${html(compact)}</div>`,
  };
}
