// LightDeck Console – Dialog „🖨 Drucken / PDF“: was gedruckt wird (Ablauf, Lied(er), Projekt-Übersicht), was draufsteht
// (Notizen, Besetzung, Basis-Szene, Teile, Zeiten, Farbfelder, Platz für eigene Notizen …), Seite (hoch/quer, Schriftgröße,
// Kopfzeile) – mit Vorschau. Die Einstellungen merkt sich jedes Gerät (localStorage „ldc.print.opts“).
// Neue Datei für LightDeck Console (Apache-2.0). Das Dokument selbst baut print.js.
import { t } from './i18n.js';
import { collectPrintData, printDoc, PRINT_DEFAULTS } from './print.js';
import { fnOptions, byName } from './fnselect.js';

const PREF = 'ldc.print.opts';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loadOpts() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(PREF) || '{}') || {}; } catch (_) { o = {}; }
  return { ...PRINT_DEFAULTS, ...o, parts: { ...PRINT_DEFAULTS.parts, ...(o.parts || {}) } };
}
const saveOpts = (o) => { try { localStorage.setItem(PREF, JSON.stringify(o)); } catch (_) { /* voll/privat */ } };

let dlg = null;
function build() {
  dlg = document.createElement('dialog');
  dlg.id = 'dlgPrint';
  dlg.className = 'wide prdlg';
  const chk = (k, label, hint = '') => `<label class="prchk"><input type="checkbox" data-o="${k}"> <span>${label}${hint ? ` <small class="muted">${hint}</small>` : ''}</span></label>`;
  const part = (k, label) => `<label class="prchk"><input type="checkbox" data-p="${k}"> <span>${label}</span></label>`;
  dlg.innerHTML = `<form method="dialog">
    <h2>🖨 ${t('Drucken / PDF')}</h2>
    <div class="prgrid">
      <div class="propts">
        <div class="prseg" role="group" aria-label="${t('Was drucken?')}">
          <button type="button" data-what="cue">📋 ${t('Ablauf')}</button><button type="button" data-what="song">🎵 ${t('Lied(er)')}</button><button type="button" data-what="project">📄 ${t('Projekt-Übersicht')}</button><button type="button" data-what="cheat">🗒 ${t('Spickzettel')}</button></div>
        <div data-for="cue cheat"><label class="prfield">${t('Ablauf')} <select data-sel="cue" aria-label="${t('Ablauf')}"></select></label></div>
        <div data-for="song"><label class="prfield">${t('Lied')} <select data-sel="song" aria-label="${t('Lied')}"></select></label></div>
        <fieldset data-for="project"><legend>${t('Abschnitte')}</legend>
          ${part('patch', t('Patchliste'))}${part('groups', t('Gruppen'))}${part('cues', t('Abläufe'))}${part('scenes', t('Szenen'))}${part('palettes', t('Paletten'))}</fieldset>
        <fieldset data-for="cue song"><legend>${t('Inhalt')}</legend>
          ${chk('notes', t('Notizen'), t('(Schritt, Lied, Teil, Funktion)'))}${chk('lineup', t('Besetzung'))}${chk('base', t('Basis-Szene'), t('(mit Farben je Gruppe)'))}
          ${chk('songParts', t('Lied-Teile in Reihenfolge'))}${chk('times', t('Zeiten'), t('(Einblenden, Halten)'))}</fieldset>
        <fieldset data-for="cheat"><legend>${t('Inhalt')}</legend>
          <p class="muted small">${t('Wann was drücken: je Schritt Nummer, Hinweis (Notiz, Lied-Teil), was zu drücken ist und die Zeiten.')}</p>
          ${chk('notes', t('Notizen'), t('(Schritt, Lied, Teil, Funktion)'))}${chk('times', t('Zeiten'), t('(Einblenden, Halten)'))}</fieldset>
        <fieldset data-for="cue song project"><legend>${t('Farben')}</legend>${chk('swatches', t('Farbfelder'))}${chk('bw', t('Schwarz-Weiß-freundlich'), t('(Farbnamen statt Farbfelder)'))}</fieldset>
        <fieldset data-for="cue song project"><legend>${t('Platz für eigene Notizen')}</legend>
          <div class="prrow" data-for="cue song"><select data-o="space" aria-label="${t('Platz je Schritt')}"><option value="none">${t('kein Platz')}</option><option value="s">${t('wenig (2 Zeilen)')}</option><option value="m">${t('mittel (4 Zeilen)')}</option><option value="l">${t('viel (7 Zeilen)')}</option></select>
            <select data-o="spaceStyle" aria-label="${t('Art')}"><option value="lines">${t('Linien')}</option><option value="box">${t('leerer Kasten')}</option></select></div>
          ${chk('notePage', t('ganze Seite Notizen am Ende'))}</fieldset>
        <fieldset><legend>${t('Seite')}</legend>
          <div class="prrow"><select data-o="orient" aria-label="${t('Format')}"><option value="portrait">${t('Hochformat')}</option><option value="landscape">${t('Querformat')}</option></select>
            <select data-o="size" aria-label="${t('Schriftgröße')}"><option value="normal">${t('Schrift normal')}</option><option value="large">${t('Schrift groß')}</option></select></div>
          <span data-for="cue song">${chk('songBreak', t('Jedes Lied auf neuer Seite'))}</span>
          <label class="prfield">${t('Zusatz in der Kopfzeile')} <input data-o="header" maxlength="120" placeholder="${t('z. B. Gottesdienst 24.12., 16 Uhr')}"></label></fieldset>
      </div>
      <div class="prprev"><div class="prframe" data-frame><iframe title="${t('Vorschau')}" tabindex="-1"></iframe></div><p class="muted small" data-state></p></div>
    </div>
    <div class="row end prbtns"><button value="cancel">${t('Schließen')}</button><button type="button" class="primary" data-print>🖨 ${t('Drucken / Als PDF speichern')}</button></div>
  </form>`;
  document.body.appendChild(dlg);
}

/**
 * Dialog öffnen. o.what = Vorauswahl ('cue' | 'song' | 'project'), o.st = Zustand der Seite (Lampen der Show für die Farben).
 * @returns {Promise<HTMLDialogElement>}
 */
export async function openPrintDialog(api, banner, o = {}) {
  if (!dlg) build();
  const q = (s) => dlg.querySelector(s);
  const opts = loadOpts();
  if (o.what) opts.what = o.what;
  const curCue = localStorage.getItem('ldc.cue.id');   // gewählt in Bedienen › Ablauf
  if (curCue) opts.cue = curCue;
  let data = null, timer = null;

  const showFor = () => {
    for (const b of dlg.querySelectorAll('[data-what]')) { const on = b.dataset.what === opts.what; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    for (const el of dlg.querySelectorAll('[data-for]')) el.hidden = !el.dataset.for.split(' ').includes(opts.what);
  };
  const fill = () => {
    for (const el of dlg.querySelectorAll('[data-o]')) {
      if (el.type === 'checkbox') el.checked = !!opts[el.dataset.o]; else el.value = opts[el.dataset.o] ?? '';
    }
    for (const el of dlg.querySelectorAll('[data-p]')) el.checked = !!opts.parts[el.dataset.p];
    q('[data-o="swatches"]').disabled = !!opts.bw;
    showFor();
  };
  const fillLists = () => {
    const chasers = data.functions.filter((f) => f.type === 'Chaser' || f.type === 'Sequence');
    if (!chasers.some((f) => String(f.id) === String(opts.cue))) opts.cue = chasers[0] ? String(chasers[0].id) : '';
    q('[data-sel="cue"]').innerHTML = fnOptions(chasers, { selected: opts.cue, songs: data.songs, none: t('(kein Ablauf im Projekt)') });
    q('[data-sel="cue"]').value = opts.cue;
    const songs = [...data.songs].sort((a, b) => byName(a.title, b.title));
    if (opts.song !== 'all' && !songs.some((s) => s.id === opts.song)) opts.song = 'all';
    q('[data-sel="song"]').innerHTML = `<option value="all">${t('Alle Lieder ({n})', { n: songs.length })}</option>` + songs.map((s) => `<option value="${esc(s.id)}">🎵 ${esc(s.title)}</option>`).join('');
    q('[data-sel="song"]').value = opts.song;
  };
  const doc = (extra) => printDoc(data, { ...opts, ...extra });
  const layout = () => {
    const frame = q('[data-frame]'), ifr = frame.querySelector('iframe');
    const w = opts.orient === 'landscape' ? 1123 : 794, s = Math.max(0.2, frame.clientWidth / w);
    ifr.style.width = w + 'px'; ifr.style.height = Math.ceil(frame.clientHeight / s) + 'px'; ifr.style.transform = `scale(${s})`;
  };
  const preview = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!data) return;
      layout();
      q('[data-frame] iframe').srcdoc = doc({ bar: false });
    }, 120);
  };
  const changed = () => { saveOpts(opts); q('[data-o="swatches"]').disabled = !!opts.bw; showFor(); preview(); };

  dlg.onclick = (e) => {
    const b = e.target.closest('[data-what]');
    if (b) { opts.what = b.dataset.what; changed(); return; }
    if (e.target.closest('[data-print]')) {
      if (!data) return;
      const w = window.open('', '_blank');
      if (w) { w.document.open(); w.document.write(doc({ bar: true, autoPrint: true })); w.document.close(); return; }
      // Pop-ups gesperrt: aus der Vorschau drucken
      try { q('[data-frame] iframe').contentWindow.print(); } catch (_) { banner(t('Bitte Pop-ups für diese Seite erlauben, um die Druckansicht zu öffnen.'), 'bad'); }
    }
  };
  dlg.oninput = dlg.onchange = (e) => {
    const el = e.target;
    if (el.dataset.o) opts[el.dataset.o] = el.type === 'checkbox' ? el.checked : el.value;
    else if (el.dataset.p) opts.parts[el.dataset.p] = el.checked;
    else if (el.dataset.sel) opts[el.dataset.sel] = el.value;
    else return;
    changed();
  };
  dlg.onclose = () => { clearTimeout(timer); window.removeEventListener('resize', layout); };

  fill();
  q('[data-state]').textContent = t('Wird vorbereitet …');
  q('[data-frame] iframe').srcdoc = '';
  if (!dlg.open) dlg.showModal();
  window.addEventListener('resize', layout);
  try {
    data = await collectPrintData(api, { sim: o.st?.show?.fixtures || window.ldc?.st?.show?.fixtures || [] });
    fillLists();
    q('[data-state]').textContent = t('Vorschau – gedruckt wird auf A4.');
    preview();
  } catch (e) { q('[data-state]').textContent = ''; banner(t('Druckansicht: {error}', { error: e.message }), 'bad'); }
  return dlg;
}
