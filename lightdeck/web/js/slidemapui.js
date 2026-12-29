// LightDeck Console – Einrichten › Gottesdienst › Präsentation › „Folien zuordnen“: eine PowerPoint-Datei mit allen Liedern
// (oft ohne Titel). Liste der Folien, farbig nach Lied, mit Teil-Anfängen; Grenzen per Tippen oder Ziehen, Lied/Teil/Art wählen.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-BEAMER.md, Abschnitt 9. Logik: js/core/slidemap.js.
// API: presentation.slides.list/get/suggest/set/delete. Folientexte sind fremd (vom Präsentations-PC): nur über esc() anzeigen.
import { t } from './i18n.js';
import { uiConfirm } from './uidialog.js';
import { setBorder, moveBorder, removeBorder, setSong, setPart, setType, songRuns, runStart } from './core/slidemap.js';

const COLORS = ['#4e9af1', '#e8a33d', '#59b36b', '#c46bd6', '#e0605e', '#3fb8b0', '#b5a642', '#8a8fe0'];
const KIND_ORDER = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'instrumental', 'outro', 'ending'];

/** @param {{api, esc, banner, box: HTMLElement}} ctx */
export function mountSlideMap(ctx) {
  const { api, esc, banner, box } = ctx;
  let files = [], plans = [], songs = [], file = null, slides = [], plan = null, open = -1, dirty = '', saveT = null, current = null, drag = null, lastSave = 0;

  const kindName = (k) => ({ intro: t('Intro'), verse: t('Strophe'), prechorus: t('Pre-Chorus'), chorus: t('Refrain'), bridge: t('Bridge'),
    instrumental: t('Instrumental'), outro: t('Outro'), ending: t('Schluss') })[k] || k;
  const partName = (p) => { if (!p) return ''; const [k, n] = p.split(' '); return n ? `${kindName(k)} ${n}` : kindName(k); };
  const PARTS = ['', 'intro', ...[1, 2, 3, 4, 5, 6].map((n) => 'verse ' + n), 'prechorus', 'chorus', 'bridge', 'instrumental', 'outro', 'ending'];
  const songTitle = (id) => songs.find((s) => s.id === id)?.title || '';
  const typeName = (ty) => ({ song: t('Lied'), none: t('kein Lied (Licht bleibt)'), reading: t('Lesung'), other: t('Ansage') })[ty] || ty;

  box.innerHTML = `<h4>${t('Folien zuordnen')} <small class="muted">${t('– eine Datei mit allen Liedern')}</small></h4>
    <p class="small muted">${t('Der PowerPoint-Helfer schickt je Datei einmal die Folientexte. LightDeck schlägt vor, welche Folien zu welchem Lied gehören (Titelfolie, leere Folie, sonst Reihenfolge des Gottesdienst-Ablaufs und wiederkehrender Refrain). Antippen einer Folie: neues Lied ab hier, Lied, Teil oder Art ändern. ⇕ am Lied ziehen verschiebt die Grenze. Gespeichert wird je Datei; kommt dieselbe Datei wieder, gilt die Zuordnung gleich.')}</p>
    <div class="row slmaprow"><label>${t('Datei')} <select data-slfile aria-label="${t('Datei')}"></select></label>
      <label>${t('Reihenfolge der Lieder aus')} <select data-slplan aria-label="${t('Reihenfolge der Lieder aus')}"></select></label>
      <button type="button" data-slsuggest>${t('Neu vorschlagen')}</button>
      <button type="button" data-sltake class="primary">${t('Vorschlag übernehmen')}</button>
      <button type="button" data-sldel title="${t('Zuordnung dieser Datei vergessen')}" aria-label="${t('Zuordnung dieser Datei vergessen')}">🗑</button></div>
    <p class="small" data-slstate aria-live="polite"></p>
    <ol class="slmap" data-sllist></ol>`;
  const q = (k) => box.querySelector(`[data-${k}]`);

  function colorOf(song) {
    const order = [];
    for (const r of songRuns(slides)) if (r.song && !order.includes(r.song)) order.push(r.song);
    const i = order.indexOf(song);
    return i < 0 ? 'var(--muted)' : COLORS[i % COLORS.length];
  }
  function state() {
    if (!file) { q('slstate').textContent = ''; return; }
    const runs = songRuns(slides), unsure = runs.filter((r) => r.u).length;
    const parts = [t('{n} Folien', { n: slides.length }), t('{n} Lieder', { n: runs.filter((r) => r.song).length })];
    if (unsure) parts.push('⚠ ' + t('{n} unsicher – bitte prüfen', { n: unsure }));
    parts.push(dirty === 'suggest' ? t('Vorschlag – noch nicht gespeichert') : file.auto ? t('automatischer Vorschlag (gilt schon)') : t('gespeichert ✓'));
    q('slstate').textContent = parts.join(' · ');
    q('sltake').hidden = !(dirty === 'suggest' || file.auto);
  }
  function snippet(s) {
    const lines = String(s.t || '').split('\n');
    return lines.slice(0, 2).join(' / ').slice(0, 140) + (lines.length > 2 || s.t.length > 140 ? ' …' : '');
  }
  function render() {
    q('slfile').innerHTML = files.length ? files.map((f) => `<option value="${esc(f.fp)}" ${file && f.fp === file.fp ? 'selected' : ''}>${esc(f.name || f.fp)} · ${t('{n} Folien', { n: f.count })}${f.auto ? ' · ' + t('Vorschlag') : ''}</option>`).join('')
      : `<option value="">${t('(noch keine – Bildschirmpräsentation mit dem Helfer starten)')}</option>`;
    q('slplan').innerHTML = `<option value="">${t('– kein Ablauf –')}</option>` + plans.map((p) => `<option value="${p.id}" ${p.id === plan ? 'selected' : ''}>${esc(p.name)}${p.running ? ' ▶' : ''} · ${t('{n} Lieder', { n: p.songs.length })}</option>`).join('');
    for (const k of ['slplan', 'slsuggest', 'sltake', 'sldel']) q(k).disabled = !file;
    state();
    if (!file) { q('sllist').innerHTML = ''; return; }
    const cur = current && current.fp === file.fp ? current.slide : -1;
    const songOpts = (sel) => `<option value="">${t('– Lied wählen –')}</option>` + songs.map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
    const html = [];
    slides.forEach((s, i) => {
      const st = s.type === 'song' ? runStart(slides, i) : -1;
      if (st === i) {
        const color = colorOf(s.song);
        html.push(`<li class="slsong${s.u ? ' u' : ''}" data-head="${i}" style="--sc:${color}">
          <span class="slgrip" data-grip="${i}" title="${t('Ziehen: Liedgrenze verschieben')}" aria-hidden="true">⇕</span>
          <b>${s.song ? esc(songTitle(s.song)) : t('– Lied wählen –')}</b>${s.u ? ` <span class="slwarn" title="${t('unsicher – bitte prüfen')}">⚠</span>` : ''}
          <span class="grow"></span>
          <button type="button" data-mv="-1" data-at="${i}" aria-label="${t('Liedgrenze eine Folie nach oben')}" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" data-mv="1" data-at="${i}" aria-label="${t('Liedgrenze eine Folie nach unten')}">▼</button></li>`);
      }
      const color = s.type === 'song' ? colorOf(s.song) : 'transparent';
      const tag = s.type !== 'song' ? `<span class="slpart other">${esc(typeName(s.b && s.type === 'none' ? 'none' : s.type))}</span>` : s.part ? `<span class="slpart">${esc(partName(s.part))}</span>` : '';
      html.push(`<li class="slrow${s.type !== 'song' ? ' nosong' : ''}${i === cur ? ' cur' : ''}${open === i ? ' open' : ''}" data-i="${i}" style="--sc:${color}" tabindex="0" role="button" aria-expanded="${open === i}">
        <span class="slno">${i + 1}</span>${tag}<span class="sltext">${s.b ? `<i class="muted">${t('leer')}</i>` : esc(snippet(s))}</span>${i === cur ? `<span class="slnow">◀ ${t('jetzt')}</span>` : ''}</li>`);
      if (open === i) {
        const isStart = s.type === 'song' && runStart(slides, i) === i;
        html.push(`<li class="slact" data-act="${i}">
          ${isStart ? (i > 0 ? `<button type="button" data-unborder>${t('Grenze entfernen (gehört zum Lied davor)')}</button>` : '') : `<button type="button" data-border>✂ ${t('Neues Lied ab hier')}</button>`}
          ${s.type === 'song' ? `<label>${t('Lied')} <select data-asong>${songOpts(s.song)}</select></label>
          <label>${t('Teil ab hier')} <select data-apart>${PARTS.map((p) => `<option value="${p}" ${p === s.part ? 'selected' : ''}>${p ? esc(partName(p)) : t('– wie davor –')}</option>`).join('')}</select></label>` : ''}
          <label>${t('Art')} <select data-atype>${['song', 'none', 'reading', 'other'].map((ty) => `<option value="${ty}" ${ty === s.type ? 'selected' : ''}>${esc(typeName(ty))}</option>`).join('')}</select></label></li>`);
      }
    });
    q('sllist').innerHTML = html.join('');
  }
  /** geändert → speichern (kurz gebündelt) */
  function changed(next) {
    slides = next;
    dirty = 'edit';
    render();
    clearTimeout(saveT);
    saveT = setTimeout(save, 400);
  }
  async function save() {
    clearTimeout(saveT);
    if (!file) return;
    try {
      lastSave = Date.now();
      const r = await api.call('presentation.slides.set', { fp: file.fp, plan, slides: slides.map((s) => ({ song: s.song, type: s.type, part: s.part, n: s.n, u: s.u })) });
      file = r.file; slides = r.file.slides; dirty = '';
      const f = files.find((x) => x.fp === file.fp); if (f) f.auto = false;
      render();
      box.dispatchEvent(new CustomEvent('ldc:slides-saved', { bubbles: true }));
    } catch (e) { banner(e.message, 'bad'); }
  }
  async function openFile(fp) {
    if (!fp) { file = null; slides = []; render(); return; }
    const r = await api.call('presentation.slides.get', { fp });
    file = r.file; slides = r.file.slides; songs = r.songs || []; plans = r.plans || plans; plan = r.plan ?? null; current = r.current || current;
    open = -1; dirty = '';
    render();
  }
  async function load(keepFp) {
    try {
      const r = await api.call('presentation.slides.list');
      files = r.files || []; plans = r.plans || []; current = r.current || null;
      const want = keepFp && files.some((f) => f.fp === keepFp) ? keepFp : (current && files.some((f) => f.fp === current.fp) ? current.fp : files[0]?.fp);
      box.hidden = false;
      await openFile(want || '');
    } catch { box.hidden = true; }   // Rolle (nur Techniker) oder ältere Fassung
  }

  q('slfile').addEventListener('change', (e) => openFile(e.target.value).catch((err) => banner(err.message, 'bad')));
  q('slplan').addEventListener('change', (e) => { plan = e.target.value === '' ? null : Number(e.target.value); });
  box.addEventListener('change', (e) => {
    const act = e.target.closest('[data-act]'); if (!act) return;
    const i = Number(act.dataset.act);
    if (e.target.matches('[data-asong]')) changed(setSong(slides, i, e.target.value));
    if (e.target.matches('[data-apart]')) changed(setPart(slides, i, e.target.value));
    if (e.target.matches('[data-atype]')) changed(setType(slides, i, e.target.value));
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    try {
      if (b?.matches('[data-slsuggest]')) {
        const r = await api.call('presentation.slides.suggest', { fp: file.fp, plan: plan ?? -1 });
        slides = r.slides; plan = r.plan >= 0 ? r.plan : plan; dirty = 'suggest'; open = -1; render(); return;
      }
      if (b?.matches('[data-sltake]')) { await save(); return; }
      if (b?.matches('[data-sldel]')) {
        if (!(await uiConfirm(t('Zuordnung dieser Datei vergessen? Beim nächsten Start der Bildschirmpräsentation schlägt LightDeck neu vor.')))) return;
        await api.call('presentation.slides.delete', { fp: file.fp });
        await load(''); return;
      }
      if (b?.dataset.mv) {
        const at = Number(b.dataset.at), to = at + Number(b.dataset.mv);
        if (to >= 0 && to < slides.length) changed(moveBorder(slides, at, to));
        return;
      }
      const act = e.target.closest('[data-act]');
      if (b && act) {
        const i = Number(act.dataset.act);
        if (b.matches('[data-border]')) { open = -1; changed(setBorder(slides, i, '')); }
        if (b.matches('[data-unborder]')) { open = -1; changed(removeBorder(slides, i)); }
        return;
      }
      const row = e.target.closest('.slrow');
      if (row) { open = open === Number(row.dataset.i) ? -1 : Number(row.dataset.i); render(); }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('keydown', (e) => {
    const row = e.target.closest?.('.slrow');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); }
  });
  // Ziehen (Maus, Finger, Stift): ⇕ am Lied auf eine andere Folie ziehen = Grenze dorthin
  box.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-grip]'); if (!g) return;
    e.preventDefault();
    drag = { from: Number(g.dataset.grip), to: Number(g.dataset.grip) };
    g.setPointerCapture?.(e.pointerId);
    box.classList.add('sldrag');
  });
  box.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.slrow');
    box.querySelectorAll('.slrow.target').forEach((x) => x.classList.remove('target'));
    if (el) { drag.to = Number(el.dataset.i); el.classList.add('target'); }
  });
  const endDrag = () => {
    if (!drag) return;
    const d = drag; drag = null;
    box.classList.remove('sldrag');
    if (d.to !== d.from) changed(moveBorder(slides, d.from, d.to)); else render();
  };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', () => { drag = null; box.classList.remove('sldrag'); render(); });

  // neue Datei vom Helfer: Liste neu laden; Änderung von einem anderen Gerät: Datei neu holen (eigenes Speichern nicht)
  api.on('presentation.slides', (d) => {
    if (box.hidden && !d?.new) return;
    if (d?.new || !file) { if (!dirty) load(file?.fp || d?.fp).catch(() => {}); return; }
    if (d?.fp === file.fp && !dirty && !drag && Date.now() - lastSave > 1500) openFile(file.fp).catch(() => {});
  });
  // aktuelle Folie markieren, ohne die Liste neu zu bauen (offene Auswahl bleibt offen)
  api.on('presentation.state', (s) => {
    const c = s?.file || null;
    if (JSON.stringify(c) === JSON.stringify(current)) return;
    current = c;
    if (!file) return;
    const cur = c && c.fp === file.fp ? c.slide : -1;
    box.querySelectorAll('.slrow').forEach((el) => {
      const on = Number(el.dataset.i) === cur;
      el.classList.toggle('cur', on);
      el.querySelector('.slnow')?.remove();
      if (on) el.insertAdjacentHTML('beforeend', `<span class="slnow">◀ ${t('jetzt')}</span>`);
    });
  });
  return { load: () => load(file?.fp), save };
}
