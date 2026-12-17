// LightDeck Console – Einrichten › Gottesdienst: Planer (Liedliste/ChurchTools → Ablauf mit Stimmung je Lied) und
// Kopplung an die Präsentation (OpenLP, ProPresenter, andere per HTTP). Neue Datei für LightDeck Console (Apache-2.0).
// API: chaser.create, project.extra.get/set ("songMoods", "songs", "presentation"), planner.churchtools.*, presentation.*.
// Lied-Bibliothek (Einrichten › Lieder, songs.js): ein Lied mit gleichem Titel ersetzt die „Stimmung je Lied“ durch seinen Lied-Ablauf.
import { t, tn, locale, tServer } from './i18n.js';
import { fnOptions, byName } from './fnselect.js';

const MOOD_TYPES = ['Scene', 'Chaser', 'Sequence', 'RGBMatrix', 'EFX', 'Collection', 'Show'];
const normT = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

async function extra(api, key, fallback) { try { const r = await api.call('project.extra.get', { key }); return r.value ?? fallback; } catch { return fallback; } }

const words = (s) => normT(s).replace(/[^a-z0-9äöüß ]/g, ' ').split(' ').filter((w) => w.length >= 4);
/**
 * passende Stimmung zu einem Titel: zuletzt gewählt (gemerkt oder aus früheren Abläufen) → Funktion mit dem Namen im Titel
 * bzw. gemeinsamen Wörtern → Standard (nur bei Liedern). history: [{ title, function }] neueste zuerst.
 */
export function suggestMood(title, type, moods, fns, def, history = []) {
  const nt = normT(title);
  const ok = (id) => fns.some((f) => f.id === id);
  const exact = moods.find((m) => normT(m.title) === nt && ok(m.function)) || history.find((h) => normT(h.title) === nt && ok(h.function));
  if (exact) return exact.function;
  const near = moods.find((m) => normT(m.title).length >= 4 && (nt.includes(normT(m.title)) || normT(m.title).includes(nt)) && ok(m.function));
  if (near) return near.function;
  const byName = fns.filter((f) => f.name.length >= 4).find((f) => nt.includes(normT(f.name)) || (type !== 'song' && normT(f.name).includes(nt) && nt.length >= 4));
  if (byName) return byName.id;
  // gemeinsame Wörter zwischen Titel und Szenen-Name (z. B. „Großer Gott, wir loben dich“ ↔ „Großer Gott festlich“)
  const tw = words(title);
  let best = null, score = 0;
  for (const f of fns) { const n = words(f.name).filter((w) => tw.includes(w)).length; if (n > score) { score = n; best = f; } }
  if (best && score >= 1 && tw.length) return best.id;
  return type === 'song' && def !== '' && def !== undefined ? Number(def) : null;
}

/** Liedliste aus Text: eine Zeile je Punkt; „Predigt“, „Gebet“ … als Programmpunkt, sonst Lied. Nummern/Spiegelstriche weg. */
export function parseList(text) {
  const items = ['predigt', 'gebet', 'lesung', 'begrüßung', 'abkündigung', 'segen', 'kollekte', 'andacht', 'abendmahl', 'taufe', 'anspiel', 'pause', 'moderation', 'vorspiel', 'nachspiel'];
  /* ausdrücklich: „Lied: …“ bzw. „Punkt: …“ / „Programmpunkt: …“ (auch englisch „Song:“ / „Item:“) vorne an der Zeile */
  const FORCE = /^(lied|song|punkt|programmpunkt|item)\s*:\s*/i;
  return String(text).split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]\s*|\d{1,3}[.)]\s+|EG\s*\d+:?\s*)/i, '').trim()).filter(Boolean).slice(0, 80)
    .map((line) => {
      const m = line.match(FORCE), title = (m ? line.slice(m[0].length) : line).trim();
      const type = m ? (/^(lied|song)$/i.test(m[1]) ? 'song' : 'item') : items.some((w) => normT(title).startsWith(w)) ? 'item' : 'song';
      return { title: title.slice(0, 200), type, note: '' };
    }).filter((r) => r.title);
}

/** Liedname aus einem Titel: Nummern vorne weg („1.“, „2)“, „EG 123:“, „Nr. 4 –“, „#5“, Spiegelstriche), Leerraum zusammenfassen */
export function cleanTitle(title) {
  let s = String(title || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(/^[-*•–—]\s+/, '')
      .replace(/^(?:EG|GL|KAA|FJ|Nr\.?|No\.?|#)\s*\d{1,4}[a-z]?\s*[.):]?\s*(?:[-–—]\s+)?/i, '')
      .replace(/^\d{1,3}[a-z]?(?:[.)](?!\d)\s*|:(?!\d)\s*|\s+[-–—]\s+)/i, '')
      .trim();
    if (s === before) break;
  }
  return s || String(title || '').trim();
}

/**
 * @param {{api, st, $, esc, banner, songs}} ctx  ctx.songs (songs.js): Lieder anlegen, ohne den Planer zu verlassen
 */
export function mountService(ctx) {
  const { api, esc, banner } = ctx;
  let fns = [], moods = [], rows = [], library = [];   // library: Lieder aus Einrichten › Lieder (Schlüssel "songs")

  // ---------------------------------------------------------------- Planer
  // Gespeicherte Abläufe (Projekt, Schlüssel "servicePlans"): [{ id, name, chaser, date, fade, text, rows: [{ title, type, mood }] }]
  // – zum Wiederöffnen, Kopieren als Vorlage und als Gedächtnis „welches Lied hatte welche Stimmung“.
  let plans = [], openPlan = null, transient = null;   // transient: aus einem Ablauf gebaut, noch nicht gespeichert
  const pbox = document.querySelector('#setupPlanner');
  pbox.innerHTML = `<p class="muted small">${t('Aus der Liedliste einen Ablauf bauen – mit passender Stimmung je Lied. Vorschläge kommen aus früheren Abläufen, gemerkten Liedern und den Namen der Szenen.')}</p>
    <div class="row plplans"><label>${t('Gespeicherte Abläufe')} <select data-plans aria-label="${t('Gespeicherte Abläufe')}"></select></label>
      <button type="button" data-popen title="${t('Diesen Ablauf im Planer öffnen und ändern')}">${t('Öffnen')}</button>
      <button type="button" data-pcopy title="${t('Als Vorlage für einen neuen Gottesdienst übernehmen')}">${t('⧉ Als Vorlage')}</button>
      <button type="button" data-pdel class="danger" title="${t('Nur den Plan vergessen – der Ablauf selbst bleibt')}">✕</button>
      <span class="grow"></span><button type="button" data-pnew>${t('＋ Neuer Plan')}</button></div>
    <div class="row plfrom"><label>${t('Aus einem Ablauf füllen')} <select data-fromcue aria-label="${t('Aus einem Ablauf füllen')}"></select></label>
      <button type="button" data-loadcue title="${t('Die Schritte dieses Ablaufs als Liste in den Planer holen – „✓ Ablauf erstellen“ ändert dann genau diesen Ablauf')}">${t('Laden')}</button></div>
    <p class="plstate small" data-pstate hidden></p>
    <div class="grid2 plsrc">
      <label>${t('Liedliste (eine Zeile je Lied oder Programmpunkt)')}<textarea data-list rows="7" placeholder="Großer Gott, wir loben dich&#10;Begrüßung&#10;10.000 Reasons&#10;Predigt&#10;Segen"></textarea>
        <details class="plhelp small"><summary>${t('So schreibst du die Liste')}</summary>
          <ul>
            <li>${t('Eine Zeile je Lied oder Programmpunkt. Nummern („1.“), Spiegelstriche und „EG 123:“ vorne werden weggelassen.')}</li>
            <li>${t('Als Programmpunkt (ohne Lied-Licht) gelten Zeilen, die so anfangen: {words}.', { words: 'Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl, Taufe, Anspiel, Pause, Moderation, Vorspiel, Nachspiel' })}</li>
            <li>${t('Alles andere ist ein Lied. Steht der Titel genauso in Einrichten › Lieder (Groß-/Kleinschreibung egal), wird das Lied mit seinen Teilen genommen.')}</li>
            <li>${t('Selbst festlegen: „Lied: …“ oder „Punkt: …“ vorne an die Zeile schreiben.')}</li>
          </ul>
          <pre translate="no">1. Großer Gott, wir loben dich
Begrüßung
Lied: Segne uns, o Herr
Punkt: Kinder-Abschied
Predigt</pre></details>
        <span class="row"><button type="button" data-fromtext>${t('Liste übernehmen')}</button><button type="button" data-totext title="${t('Die Punkte unten als Text ausgeben (zum Kopieren)')}">${t('📋 Als Text')}</button></span></label>
      <div class="ctbox"><b>${t('Aus ChurchTools')}</b>
        <div class="row"><select data-ctevent aria-label="${t('Gottesdienst in ChurchTools')}"><option value="">${t('– erst laden –')}</option></select><button type="button" data-ctload>${t('Termine laden')}</button><button type="button" data-ctagenda>${t('Ablauf holen')}</button></div>
        <details data-ctcfg><summary class="small">${t('ChurchTools einrichten (Admin)')}</summary>
          <label>${t('Adresse')} <input data-cturl placeholder="https://gemeinde.church.tools"></label>
          <label>${t('Login-Token')} <input data-cttoken type="password" placeholder="${t('Login-Token einfügen')}" autocomplete="off"></label>
          <p class="small muted">${t('Den Login-Token gibt es in ChurchTools unter dem eigenen Profil (Berechtigungen › Login-Token). Er bleibt auf diesem Gerät und geht nie an den Browser.')}</p>
          <button type="button" data-ctsave>${t('Speichern')}</button></details></div></div>
    <div class="row"><label>${t('Standard-Stimmung für Lieder')} <select data-def></select></label><label>${t('Übergang je Schritt (s)')} <input type="number" data-fade min="0" max="60" step="0.5" value="2" class="tiny"></label></div>
    <datalist id="plSongs"></datalist>
    <table class="fxtable plrows"><thead><tr><th>#</th><th>${t('Titel')}</th><th>${t('Art')}</th><th>${t('Stimmung')}</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div class="row"><button type="button" data-add>${t('＋ Lied / Punkt')}</button>
      <button type="button" data-mkall hidden title="${t('Für alle Lied-Zeilen ohne Lied in Einrichten › Lieder ein Lied mit dem Liednamen anlegen (Strophe, Refrain, Reihenfolge; Basis = gewählte Szene) und als Stimmung nehmen')}"></button></div>
    <div class="row"><label>${t('Name des Ablaufs')} <input data-name></label><span class="grow"></span>
      <button type="button" data-asnew hidden title="${t('Den geöffneten Plan als zusätzlichen Ablauf speichern')}">${t('Als neuen Ablauf speichern')}</button>
      <button type="button" data-create class="primary">${t('✓ Ablauf erstellen')}</button></div>`;
  const pq = (k) => pbox.querySelector(`[data-${k}]`);
  /* Stimmungs-Auswahl gruppiert und alphabetisch (fnselect.js): zuerst die Lieder (nach ihren Ordnern), dann je Art (Szenen, Abläufe …)
     nach den Ordnern der Funktionen. Teil-Szenen der Lieder stehen nicht einzeln da (die gehören zum Lied). */
  const fnOpts = (sel, empty) => fnOptions(fns, { selected: sel, empty, hideSongParts: true, songs: library });
  /** frühere Zuordnungen (neueste zuerst): aus gespeicherten Abläufen */
  const history = () => [...plans].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .flatMap((p) => (p.rows || []).filter((r) => r.mood !== null && r.mood !== undefined).map((r) => ({ title: r.title, function: r.mood, plan: p.name })));
  /** Lied aus der Bibliothek zum Titel (mit vorhandenem Lied-Ablauf) */
  const libSong = (title) => { const nt = normT(title); return nt ? library.find((s) => normT(s.title) === nt && fns.some((f) => f.id === s.chaser)) : null; };
  /** Liedname einer Zeile (Ziel in Einrichten › Lieder): selbst eingetragen, sonst der Titel ohne Nummern vorne */
  const target = (r) => (r.song !== undefined && r.song !== null && String(r.song).trim() ? String(r.song).replace(/\s+/g, ' ').trim() : cleanTitle(r.title));
  /** Lied der Zeile: über den Liednamen, sonst über den Titel (wie bisher) */
  const rowSong = (r) => (r.type === 'song' ? libSong(target(r)) || libSong(r.title) : null);
  /** Zeile, für die es noch kein Lied gibt (und kein gleichnamiges in der Bibliothek) */
  const needsSong = (r) => r.type === 'song' && !!r.title.trim() && !!target(r) && !rowSong(r) && !library.some((x) => normT(x.title) === normT(target(r)));
  /** neue Lieder je Liedname (gleiche Namen nur einmal), Basis = gewählte Stimmung, wenn sie eine Szene ist */
  const newSongs = () => {
    const m = new Map();
    for (const r of rows) if (needsSong(r)) { const k = normT(target(r)); if (!m.has(k)) m.set(k, { title: target(r), base: fns.some((f) => f.id === r.mood && f.type === 'Scene') ? r.mood : null }); }
    return [...m.values()];
  };
  /** bis zu drei andere Stimmungen, die dieses Lied schon einmal hatte */
  function pastMoods(title, cur) {
    const nt = normT(title); if (!nt) return [];
    const seen = new Set([cur]), out = [];
    for (const h of [...moods.map((m) => ({ ...m, plan: t('gemerkt') })), ...history()]) {
      if (normT(h.title) !== nt || seen.has(h.function) || !fns.some((f) => f.id === h.function)) continue;
      seen.add(h.function); out.push(h); if (out.length >= 3) break;
    }
    return out;
  }
  function renderSongs() {
    const titles = new Map();
    for (const h of [...moods, ...history()]) { const k = normT(h.title); if (k && !titles.has(k)) titles.set(k, h.title); }
    pbox.querySelector('#plSongs').innerHTML = [...titles.values()].slice(0, 400).sort(byName).map((x) => `<option value="${esc(x)}"></option>`).join('');
  }
  /* Lied-Zeile: Liedname (Ziel in Einrichten › Lieder) – „🎵 vorhanden“ oder „🎵＋ als Lied anlegen“; „✎ bearbeiten“ öffnet das Lied */
  function songCell(r, i) {
    if (r.type !== 'song' || !r.title.trim()) return '';
    const ls = rowSong(r), known = ls || library.find((x) => normT(x.title) === normT(target(r)));
    const field = !known || (r.song !== undefined && r.song !== null) ? `<label class="plsn small">${t('Liedname')} <input data-sn value="${esc(target(r))}" maxlength="120" translate="no"
        aria-label="${t('Liedname {n}', { n: i + 1 })}" title="${t('So heißt das Lied in Einrichten › Lieder – z. B. ohne Nummer vorne')}"></label>` : '';
    if (known) return `<span class="plsongrow">${field}<span class="plsong small">${ls && r.mood === ls.chaser ? `🎵 ${t('Lied mit Teilen')}` : `🎵 ${t('vorhanden')}`}</span>
        ${ls && r.mood !== ls.chaser ? `<button type="button" data-usesong class="plmk">${t('verwenden')}</button>` : ''}
        <button type="button" data-edsong class="plmk" title="${t('Dieses Lied in Einrichten › Lieder öffnen')}">✎ ${t('bearbeiten')}</button></span>`;
    return `<span class="plsongrow">${field}<button type="button" data-mksong class="plmk" title="${t('Dieses Lied in Einrichten › Lieder anlegen (Strophe, Refrain, Reihenfolge) – Basis ist die gewählte Szene')}">🎵＋ ${t('als Lied anlegen')}</button></span>`;
  }
  function renderRows() {
    const n = newSongs().length;
    pq('mkall').hidden = !n;
    pq('mkall').textContent = `🎵＋ ${t('Alle neuen Lieder anlegen ({n})', { n })}`;
    pq('rows').innerHTML = rows.map((r, i) => {
      const past = pastMoods(r.title, r.mood);
      return `<tr data-i="${i}" class="${r.mood === null ? 'skip' : ''}"><td>${i + 1}</td>
      <td data-l="${t('Titel')}"><input data-t value="${esc(r.title)}" maxlength="200" list="plSongs" aria-label="${t('Titel {n}', { n: i + 1 })}"></td>
      <td data-l="${t('Art')}"><select data-ty aria-label="${t('Art {n}', { n: i + 1 })}"><option value="song" ${r.type === 'song' ? 'selected' : ''}>${t('Lied')}</option><option value="item" ${r.type !== 'song' ? 'selected' : ''}>${t('Programmpunkt')}</option></select></td>
      <td data-l="${t('Stimmung')}"><select data-m aria-label="${t('Stimmung {n}', { n: i + 1 })}">${fnOpts(r.mood, t('— kein Lichtwechsel (überspringen) —'))}</select>
        ${songCell(r, i)}
        ${past.length ? `<span class="plhist">${t('früher:')} ${past.map((h) => `<button type="button" data-hist="${h.function}" title="${esc(h.plan || '')}">${esc(fns.find((f) => f.id === h.function)?.name || '')}</button>`).join('')}</span>` : ''}</td>
      <td class="mv"><button type="button" data-cap title="${t('Licht, wie es gerade ist, als neue Szene für diesen Punkt speichern (heißt wie der Titel)')}" aria-label="${r.title ? t('Licht jetzt als Szene für {name}', { name: esc(r.title) }) : t('Licht jetzt als Szene für diesen Punkt')}">📷</button><button type="button" data-mv="-1" aria-label="${t('nach oben')}">▲</button><button type="button" data-mv="1" aria-label="${t('nach unten')}">▼</button><button type="button" data-rm aria-label="${t('entfernen')}">✕</button></td></tr>`;
    }).join('') || `<tr><td colspan="5" class="muted">${t('Noch nichts – links eine Liste einfügen, „＋ Lied / Punkt“ oder aus ChurchTools holen.')}</td></tr>`;
  }
  function renderPlans() {
    { /* alle Abläufe, gruppiert: „🎵 Lieder (› Ordner)“ und „Abläufe (› Ordner)“, alphabetisch */
      const keepCue = pq('fromcue').value;
      pq('fromcue').innerHTML = fnOptions(fns, { types: ['Chaser'], selected: keepCue, songs: library, none: t('(noch keine Abläufe)') });
      pq('loadcue').disabled = !fns.some((f) => f.type === 'Chaser');
    }
    const sorted = [...plans].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    pq('plans').innerHTML = sorted.length ? sorted.map((p) => `<option value="${esc(p.id)}" ${p.id === openPlan ? 'selected' : ''}>${esc(p.name)} · ${new Date(p.date).toLocaleDateString(locale())} · ${t('{n} Punkte', { n: (p.rows || []).length })}</option>`).join('')
      : `<option value="">${t('(noch keine – „✓ Ablauf erstellen“ speichert den Plan)')}</option>`;
    for (const k of ['popen', 'pcopy', 'pdel']) pq(k).disabled = !sorted.length;
    const op = plans.find((p) => p.id === openPlan);
    pq('pstate').hidden = !op;
    pq('pstate').textContent = op ? t('Geöffnet: „{name}“ – „Ablauf aktualisieren“ ändert diesen Ablauf.', { name: op.name }) : '';
    pq('create').textContent = op ? t('✓ Ablauf aktualisieren') : t('✓ Ablauf erstellen');
    pq('asnew').hidden = !op;
  }
  /* Lied-Abläufe („Lied: …“) nur über den genauen Titel, nicht über ähnliche Wörter (sonst bekäme jedes „… Lied“ irgendein Lied) */
  const suggest = (it) => {
    const ls = rowSong(it); if (ls) return ls.chaser;
    const songCh = new Set(library.map((x) => x.chaser));
    return suggestMood(it.title, it.type, moods, fns.filter((f) => !songCh.has(f.id)), pq('def').value, history());
  };
  function take(items) {
    /* Zeilen, die es schon gibt (gleicher Titel), behalten ihre gewählte Stimmung – Text bearbeiten und neu übernehmen verliert nichts */
    const before = new Map(); for (const r of rows) { const k = normT(r.title) + '|' + r.type; if (r.title.trim() && !before.has(k)) before.set(k, r); }
    rows = items.map((it) => { const old = before.get(normT(it.title) + '|' + it.type); return old ? { ...it, mood: old.mood, auto: old.auto, song: old.song } : { ...it, mood: suggest(it) }; });
    renderRows();
  }
  /* als Text: „Lied:“/„Punkt:“ nur dort davor, wo die Art sonst falsch erkannt würde – so kommt beim Übernehmen dasselbe heraus */
  const rowsText = () => rows.filter((r) => r.title.trim()).map((r) => {
    const title = r.title.trim(), auto = parseList(title)[0]?.type, want = r.type === 'item' ? 'item' : 'song';
    return auto === want ? title : (want === 'song' ? 'Lied: ' : 'Punkt: ') + title;
  }).join('\n');
  function openFrom(p, asCopy) {
    rows = (p.rows || []).map((r) => ({ title: r.title, type: r.type || 'song', song: r.song && normT(r.song) !== normT(cleanTitle(r.title)) ? r.song : undefined,
      mood: fns.some((f) => f.id === r.mood) ? r.mood : (r.mood === null ? null : suggest(r)) }));
    pq('list').value = p.text || rowsText();
    if (p.fade !== undefined) pq('fade').value = p.fade;
    openPlan = asCopy ? null : p.id;
    pq('name').value = asCopy ? t('Gottesdienst {date}', { date: new Date().toLocaleDateString(locale()) }) : p.name;
    renderRows(); renderPlans();
  }
  async function loadPlanner() {
    fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
    moods = await extra(api, 'songMoods', []);
    plans = await extra(api, 'servicePlans', []);
    library = await extra(api, 'songs', []);
    if (!Array.isArray(library)) library = [];
    // Lieder aus der Bibliothek: ihr Lied-Ablauf ersetzt die bisherige Stimmung (auch in schon offenen Zeilen, solange nichts Eigenes gewählt ist)
    for (const r of rows) { const ls = rowSong(r); if (ls && (r.auto || r.mood === null || r.mood === undefined)) r.mood = ls.chaser; }
    if (!Array.isArray(plans)) plans = [];
    if (transient && !plans.some((p) => p.id === transient.id)) plans.push(transient);
    const keep = pq('def').value;
    pq('def').innerHTML = fnOpts(keep === '' ? null : Number(keep), t('— keine —'));
    if (!pq('name').value) pq('name').value = t('Gottesdienst {date}', { date: new Date().toLocaleDateString(locale()) });
    renderSongs(); renderRows(); renderPlans();
    try { const s = await api.call('planner.churchtools.settings.get'); pq('cturl').value = s.url || ''; pq('ctcfg').open = !s.url || !s.hasToken; pq('cttoken').placeholder = s.hasToken ? t('(gespeichert – nur zum Ändern ausfüllen)') : t('Login-Token einfügen'); } catch { /* Rolle */ }
  }
  /** einen vorhandenen Ablauf in den Planer holen: Zeilen immer aus den aktuellen Schritten (auch wenn er inzwischen anderswo
      geändert wurde), Art aus dem gespeicherten Plan bzw. der Lied-Bibliothek; das Textfeld zeigt die Liste gleich als Text.
      „✓ Ablauf erstellen“ ändert dann genau diesen Ablauf. */
  async function openChaser(id) {
    await loadPlanner();
    const saved = plans.filter((x) => x.chaser === id).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    const done = () => window.dispatchEvent(new CustomEvent('ldc:planner-opened', { detail: id }));   // fertig (für Tests und andere Teile)
    const c = await api.call('cue.get', { id });
    const known = new Set(fns.map((f) => f.id));
    const savedType = new Map((saved?.rows || []).map((r) => [normT(r.title), r.type]));
    const plan = { id: saved?.id || 'pl' + Date.now().toString(36), name: c.name, chaser: id, date: saved?.date || new Date().toISOString(),
      fade: Math.round(((c.steps[0]?.fadeIn) || 0) / 100) / 10,
      rows: c.steps.map((s) => {
        const song = library.find((x) => x.chaser === s.function);
        const title = s.note || (song ? song.title : s.name);
        const type = song ? 'song' : savedType.get(normT(title)) || parseList(title)[0]?.type || 'song';
        return { title, type, mood: known.has(s.function) ? s.function : null };
      }) };
    /* passt der gespeicherte Plan noch zum Ablauf (gleiche Punkte mit Licht in derselben Reihenfolge), seine Zeilen nehmen –
       dann bleiben auch Punkte ohne Lichtwechsel stehen, die im Ablauf selbst fehlen */
    if (saved) {
      const lit = (saved.rows || []).filter((r) => r.mood !== null && r.mood !== undefined && String(r.title || '').trim());
      const same = lit.length === plan.rows.length && lit.every((r, i) => normT(r.title) === normT(plan.rows[i].title) && r.mood === plan.rows[i].mood);
      if (same) plan.rows = saved.rows.map((r) => ({ title: r.title, type: r.type || 'song', song: r.song, mood: r.mood === undefined ? null : r.mood }));
      plans = plans.map((x) => (x.id === saved.id ? plan : x));
    } else { transient = plan; plans.push(plan); }
    openFrom(plan, false);
    done();
  }
  window.addEventListener('ldc:planner-open', (e) => { openChaser(Number(e.detail)).catch((err) => banner(err.message, 'bad')); });

  pbox.addEventListener('input', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    if (e.target.matches('[data-t]')) rows[Number(tr.dataset.i)].title = e.target.value;
    if (e.target.matches('[data-sn]')) rows[Number(tr.dataset.i)].song = e.target.value;
  });
  pbox.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const r = rows[Number(tr.dataset.i)];
    if (e.target.matches('[data-m]')) { r.mood = e.target.value === '' ? null : Number(e.target.value); tr.classList.toggle('skip', r.mood === null); renderRows(); }
    if (e.target.matches('[data-ty]')) { r.type = e.target.value; renderRows(); }
    /* Liedname fertig: gibt es das Lied schon, gleich nehmen */
    if (e.target.matches('[data-sn]')) { r.song = e.target.value.replace(/\s+/g, ' ').trim() || undefined; const ls = rowSong(r); if (ls) { r.mood = ls.chaser; r.auto = false; } renderRows(); }
    // Titel fertig eingegeben (auch aus der Vorschlagsliste): Stimmung vorschlagen, solange noch keine gewählt ist
    if (e.target.matches('[data-t]')) { if (r.mood === null || r.auto) { r.mood = suggest(r); r.auto = true; } renderRows(); }
  });
  pbox.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const tr = b.closest('tr[data-i]');
    if (tr) {
      const i = Number(tr.dataset.i);
      if (b.dataset.hist) { rows[i].mood = Number(b.dataset.hist); rows[i].auto = false; }
      if (b.hasAttribute('data-mksong')) { await makeSongs([rows[i]]); return; }
      if (b.hasAttribute('data-edsong')) { window.dispatchEvent(new CustomEvent('ldc:song-create', { detail: (rowSong(rows[i]) || {}).title || target(rows[i]) })); return; }
      if (b.hasAttribute('data-usesong')) { const ls = rowSong(rows[i]); if (ls) { rows[i].mood = ls.chaser; rows[i].auto = false; } }
      if (b.hasAttribute('data-cap')) {   // Licht jetzt als Szene für dieses Lied (Name = Titel, bei Bedarf „(2)“ …)
        const base = (rows[i].title || '').trim() || t('Punkt {n}', { n: i + 1 });
        const taken = new Set((await api.call('function.list')).map((f) => f.name));
        let name = base.slice(0, 60); for (let n = 2; taken.has(name); n++) name = `${base.slice(0, 54)} (${n})`;
        try {
          const sc = await api.call('scene.create', { name, capture: {} });
          if (!sc.values?.length) banner(t('Gerade leuchtet nichts – die Szene ist leer. Erst das Licht einstellen.'), 'bad');
          else { banner(t('Szene „{name}“ aus dem aktuellen Licht angelegt und zugeordnet.', { name: sc.name })); setTimeout(() => banner(''), 3000); }
          fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
          pq('def').innerHTML = fnOpts(pq('def').value === '' ? null : Number(pq('def').value), t('— keine —'));
          rows[i].mood = sc.id; rows[i].auto = false;
        } catch (err) { banner(err.message, 'bad'); }
      }
      if (b.dataset.mv) { const j = i + Number(b.dataset.mv); if (j >= 0 && j < rows.length) [rows[i], rows[j]] = [rows[j], rows[i]]; }
      if (b.hasAttribute('data-rm')) rows.splice(i, 1);
      renderRows(); return;
    }
    try {
      if (b.matches('[data-fromtext]')) take(parseList(pq('list').value));
      if (b.matches('[data-mkall]')) await makeSongs(rows);
      if (b.matches('[data-totext]')) {
        pq('list').value = rowsText();
        pq('list').select();
        try { await navigator.clipboard.writeText(pq('list').value); banner(t('Als Text kopiert.')); } catch { banner(t('Text steht links – markiert zum Kopieren.')); }
        setTimeout(() => banner(''), 2500);
      }
      if (b.matches('[data-add]')) {
        rows.push({ title: '', type: 'song', mood: null, auto: true }); renderRows();
        pq('rows').querySelector('tr:last-child [data-t]')?.focus();
      }
      if (b.matches('[data-pnew]')) { rows = []; openPlan = null; pq('list').value = ''; pq('name').value = t('Gottesdienst {date}', { date: new Date().toLocaleDateString(locale()) }); renderRows(); renderPlans(); }
      const sel = plans.find((p) => p.id === pq('plans').value);
      if (b.matches('[data-popen]') && sel) { if (sel.chaser && fns.some((f) => f.id === sel.chaser)) await openChaser(sel.chaser); else openFrom(sel, false); }
      if (b.matches('[data-loadcue]') && pq('fromcue').value) await openChaser(Number(pq('fromcue').value));
      if (b.matches('[data-pcopy]') && sel) openFrom(sel, true);
      if (b.matches('[data-pdel]') && sel && confirm(t('Plan „{name}“ vergessen? Der Ablauf selbst bleibt erhalten.', { name: sel.name }))) {
        plans = plans.filter((p) => p !== sel); if (openPlan === sel.id) openPlan = null;
        await api.call('project.extra.set', { key: 'servicePlans', value: plans }); renderPlans(); renderSongs();
      }
      if (b.matches('[data-ctsave]')) {
        const p = { url: pq('cturl').value.trim() }; if (pq('cttoken').value) p.token = pq('cttoken').value;
        const r = await api.call('planner.churchtools.settings.set', p); pq('cttoken').value = '';
        banner(r.hasToken ? t('ChurchTools gespeichert.') : t('Adresse gespeichert – es fehlt noch der Login-Token.')); setTimeout(() => banner(''), 3000);
      }
      if (b.matches('[data-ctload]')) {
        b.disabled = true;
        const ev = await api.call('planner.churchtools.events').finally(() => { b.disabled = false; });
        pq('ctevent').innerHTML = ev.map((x) => `<option value="${x.id}">${esc(new Date(x.start).toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))} – ${esc(x.name)}</option>`).join('')
          || `<option value="">${t('(keine Termine in den nächsten Wochen)')}</option>`;
      }
      if (b.matches('[data-ctagenda]')) {
        const id = Number(pq('ctevent').value); if (!pq('ctevent').value) { banner(t('Erst „Termine laden“ und einen Gottesdienst wählen.'), 'bad'); return; }
        const items = await api.call('planner.churchtools.agenda', { event: id });
        if (!items.length) { banner(t('Dieser Termin hat (noch) keinen Ablauf in ChurchTools.'), 'bad'); return; }
        take(items.filter((x) => x.type !== 'header'));
        const opt = pq('ctevent').selectedOptions[0]?.textContent || '';
        pq('name').value = t('Gottesdienst {date}', { date: opt.split(' – ')[0] }).slice(0, 60);
      }
      if (b.matches('[data-create]')) await saveChaser(false);
      if (b.matches('[data-asnew]')) await saveChaser(true);
    } catch (err) { banner(err.message, 'bad'); }
  });
  /** Lieder für diese Zeilen anlegen (nur die ohne Lied), im Planer bleiben, danach den Lied-Ablauf als Stimmung nehmen */
  async function makeSongs(list) {
    if (!ctx.songs) return;
    const want = new Set(list.filter(needsSong).map((r) => normT(target(r))));
    const todo = newSongs().filter((x) => want.has(normT(x.title)));
    if (!todo.length) return;
    pq('mkall').disabled = true;
    try {
      const made = await ctx.songs.createMany(todo);
      library = await extra(api, 'songs', []); if (!Array.isArray(library)) library = [];
      fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
      for (const r of rows) { if (r.type !== 'song' || !want.has(normT(target(r)))) continue; const ls = rowSong(r); if (ls) { r.mood = ls.chaser; r.auto = false; } }
      pq('def').innerHTML = fnOpts(pq('def').value === '' ? null : Number(pq('def').value), t('— keine —'));
      renderRows(); renderPlans();
      banner(tn(made.length, '1 Lied angelegt (Einrichten › Lieder) und zugeordnet.', '{n} Lieder angelegt (Einrichten › Lieder) und zugeordnet.')); setTimeout(() => banner(''), 3500);
      window.dispatchEvent(new CustomEvent('ldc:planner-songs-made', { detail: made.map((x) => x.id) }));   // fertig (für Tests)
    } finally { pq('mkall').disabled = false; }
  }
  async function saveChaser(asNew) {
    const used = rows.filter((r) => r.mood !== null && r.title.trim());
    if (!used.length) { banner(t('Keinem Punkt ist eine Stimmung zugeordnet.'), 'bad'); return; }
    const fadeS = Math.max(0, Number(pq('fade').value) || 0), fade = fadeS * 1000;
    const name = pq('name').value.trim() || t('Gottesdienst');
    const steps = used.map((r) => ({ function: r.mood, note: r.title.trim(), fadeIn: fade, hold: null }));
    const op = !asNew && plans.find((p) => p.id === openPlan);
    let c = null;
    if (op && (await api.call('function.list')).some((f) => f.id === op.chaser)) {
      // geöffneten Ablauf ändern (Schritte ersetzen, ggf. umbenennen)
      c = await api.call('chaser.steps.set', { id: op.chaser, steps });
      if (c.name !== name) c = { ...c, ...(await api.call('function.rename', { id: op.chaser, name }).catch(() => ({}))), name };
      c.id = op.chaser;
    } else c = await api.call('chaser.create', { name, steps });
    // Plan merken (wieder öffnen, als Vorlage, Gedächtnis für Vorschläge)
    const plan = { id: op ? op.id : 'pl' + Date.now().toString(36), name: c.name || name, chaser: c.id, date: new Date().toISOString(), fade: fadeS,
      text: pq('list').value.slice(0, 20000), rows: rows.filter((r) => r.title.trim()).map((r) => ({ title: r.title.trim(), type: r.type, mood: r.mood, ...(r.type === 'song' ? { song: target(r) } : {}) })) };
    plans = [...plans.filter((p) => p.id !== plan.id), plan].slice(-200);
    openPlan = plan.id;
    // Zuordnung Lied → Stimmung merken (für das nächste Mal und die Kopplung an die Präsentation)
    const next = moods.filter((m) => !used.some((r) => r.type === 'song' && normT(r.title) === normT(m.title)));
    for (const r of used) if (r.type === 'song') next.push({ title: r.title.trim(), function: r.mood });
    moods = next.slice(-500);
    await api.call('project.extra.set', { key: 'songMoods', value: moods });
    await api.call('project.extra.set', { key: 'servicePlans', value: plans });
    renderPlans(); renderSongs();
    banner(op ? t('Ablauf „{name}“ mit {n} Schritten aktualisiert – im Bereich „Ablauf“ bedienen.', { name: plan.name, n: used.length })
      : t('Ablauf „{name}“ mit {n} Schritten angelegt – im Bereich „Ablauf“ bedienen.', { name: plan.name, n: used.length })); setTimeout(() => banner(''), 4000);
    window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: c.id }));
    document.querySelector('#areas button[data-area="cue"]')?.click();
  }

  // ---------------------------------------------------------------- Präsentation
  const xbox = document.querySelector('#setupPresent');
  xbox.innerHTML = `<label class="bigsw"><input type="checkbox" data-c="enabled"> ${t('Licht folgt der Präsentation')}</label>
    <div class="row"><label>${t('Programm')} <select data-c="source"><option value="openlp">OpenLP</option><option value="propresenter">${t('ProPresenter 7 (ab 7.9)')}</option>
      <option value="http">${t('anderes Programm über das Netzwerk (z. B. SongBeamer, Companion, Skript)')}</option></select></label>
      <label data-hostrow>${t('Rechner (IP)')} <input data-c="host" placeholder="192.168.1.20" class="mid"></label><label data-hostrow>${t('Port')} <input data-c="port" type="number" min="1" max="65535" class="port"></label></div>
    <p class="small muted" data-srchint></p>
    <div class="pstate" data-state>…</div>
    <div class="row"><label><input type="checkbox" data-c="songMoods"> ${t('Liedwechsel → Stimmung aus „Lied → Stimmung“')}</label>
      <label>${t('Übergang (s)')} <input data-c="fade" type="number" min="0" max="60" step="0.5" class="tiny"></label></div>
    <div class="row"><label>${t('Jede neue Folie:')} <select data-c="slideCue"></select></label></div>
    <h4>${t('Regeln')} <small class="muted">${t('– wenn der Liedtitel oder die Folie einen Text enthält')}</small></h4>
    <table class="fxtable"><tbody data-rules></tbody></table><button type="button" data-addrule>${t('＋ Regel')}</button>
    <h4>${t('Lied → Stimmung')} <small class="muted">${t('– füllt auch der Planer')}</small></h4>
    <table class="fxtable"><tbody data-moods></tbody></table><button type="button" data-addmood>${t('＋ Lied')}</button>
    <h4>${t('Ausprobieren')}</h4>
    <div class="row"><input data-tsong placeholder="${t('Liedtitel')}" class="mid"><input data-tslide placeholder="${t('Folientext')}" class="mid"><button type="button" data-try>${t('▶ so tun, als käme das von der Präsentation')}</button></div>`;
  const xq = (k) => xbox.querySelector(`[data-${k}]`);
  let cfg = {}, saveT = null;
  const defaults = { enabled: false, source: 'openlp', host: '', port: 4316, songMoods: true, fade: 2, slideCue: null, rules: [] };
  function hint() {
    const s = cfg.source;
    xbox.querySelectorAll('[data-hostrow]').forEach((el) => { el.style.display = s === 'http' ? 'none' : ''; });
    if (s === 'openlp') xq('srchint').textContent = t('In OpenLP unter Einstellungen › Fernsteuerung den Netzwerkzugriff einschalten (Port 4316). Lied = Titel des Liveelements, Folie = gewählte Folie.');
    else if (s === 'propresenter') xq('srchint').textContent = t('In ProPresenter unter Einstellungen › Netzwerk „Netzwerk aktivieren“ und den dort angezeigten Port eintragen. Lied = aktive Präsentation, Folie = Text der aktuellen Folie.');
    else api.call('presentation.key.get').then((k) => {
      const url = `${location.protocol}//${location.host}${k.path}?key=${k.key}&song=TITEL&slide=TEXT`;
      xq('srchint').innerHTML = `${t('Das Programm ruft bei jedem Wechsel diese Adresse auf (Titel und Text URL-kodiert; „song“ kann fehlen):')}<br><code class="sel">${esc(url)}</code><br>
        ${t('Alternativ über OSC oder MIDI: unter DMX &amp; Eingänge › Tasten &amp; Regler eine Nachricht anlernen und auf eine Szene oder „Ablauf weiter“ legen.')}`;
    }).catch(() => { xq('srchint').textContent = t('Die Adresse mit Schlüssel sieht nur ein Techniker.'); });
  }
  function renderPresent() {
    for (const el of xbox.querySelectorAll('[data-c]')) {
      const k = el.dataset.c, v = cfg[k];
      if (el.type === 'checkbox') el.checked = !!v;
      else if (k === 'slideCue') el.innerHTML = fnOptions(fns, { types: ['Chaser', 'Sequence'], selected: v, empty: t('nichts (nur Lied und Regeln)'),
        label: (f) => t('„{name}“ weiter', { name: f.name }) });
      else el.value = v ?? '';
    }
    xq('rules').innerHTML = (cfg.rules || []).map((r, i) => `<tr data-r="${i}"><td><select data-rk="when"><option value="song" ${r.when === 'song' ? 'selected' : ''}>${t('Liedtitel')}</option><option value="slide" ${r.when !== 'song' ? 'selected' : ''}>${t('Folie')}</option></select></td>
      <td>${t('enthält')} <input data-rk="text" value="${esc(r.text || '')}" maxlength="80" placeholder="${t('z. B. Segen')}"></td>
      <td><select data-rk="action"><option value="start" ${r.action === 'start' ? 'selected' : ''}>${t('starten')}</option><option value="stop" ${r.action === 'stop' ? 'selected' : ''}>${t('stoppen')}</option><option value="cue" ${r.action === 'cue' ? 'selected' : ''}>${t('Ablauf weiter')}</option></select></td>
      <td><select data-rk="function">${fnOptions(fns, { selected: r.function })}</select></td><td><button type="button" data-rmrule>✕</button></td></tr>`).join('')
      || `<tr><td class="muted">${t('Keine Regeln.')}</td></tr>`;
    xq('moods').innerHTML = moods.map((m, i) => `<tr data-mo="${i}"><td><input data-mk="title" value="${esc(m.title)}" maxlength="200"></td>
      <td><select data-mk="function">${fnOptions(fns, { selected: m.function })}</select></td><td><button type="button" data-rmmood>✕</button></td></tr>`).join('')
      || `<tr><td class="muted">${t('Noch keine – im Planer einen Ablauf erstellen oder „＋ Lied“.')}</td></tr>`;
    hint();
  }
  function showState(s) {
    if (!s) return;
    const on = cfg.enabled;
    xq('state').className = 'pstate ' + (on ? (s.connected ? 'ok' : 'bad') : 'off');
    const info = `${s.song ? ' · ' + t('Lied „{name}“', { name: esc(s.song) }) : ''}${s.slide ? ' · ' + t('Folie „{text}“', { text: esc(s.slide.slice(0, 60)) }) : ''}${s.mood ? ' · ' + t('Stimmung „{name}“', { name: esc(s.mood) }) : ''}`;
    xq('state').innerHTML = !on ? t('Aus.') + (info ? ` <span class="muted">(${t('zuletzt')}${info})</span>` : '')
      : s.connected ? `● ${t('verbunden')}${info}` : `○ ${esc(tServer(s.error) || (cfg.source === 'http' ? t('wartet auf das Programm …') : t('noch keine Verbindung')))}${info ? ` · ${t('zuletzt')}${info}` : ''}`;
  }
  const save = (what) => { clearTimeout(saveT); saveT = setTimeout(async () => {
    try {
      if (what !== 'moods') await api.call('project.extra.set', { key: 'presentation', value: cfg });
      if (what !== 'cfg') await api.call('project.extra.set', { key: 'songMoods', value: moods });
    } catch (e) { banner(e.message, 'bad'); }
  }, 300); };
  xbox.addEventListener('change', (e) => {
    const k = e.target.dataset.c;
    if (k) {
      cfg[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value)
        : k === 'slideCue' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value.trim();
      if (k === 'source') { cfg.port = cfg.source === 'openlp' ? 4316 : cfg.source === 'propresenter' ? 1025 : cfg.port; xbox.querySelector('[data-c="port"]').value = cfg.port ?? ''; }
      hint(); save('cfg'); api.call('presentation.state').then(showState).catch(() => {}); return;
    }
    const rr = e.target.closest('tr[data-r]'), mr = e.target.closest('tr[data-mo]');
    if (rr) { const r = cfg.rules[Number(rr.dataset.r)], f = e.target.dataset.rk; r[f] = f === 'function' ? Number(e.target.value) : e.target.value; save('cfg'); }
    if (mr) { const m = moods[Number(mr.dataset.mo)], f = e.target.dataset.mk; m[f] = f === 'function' ? Number(e.target.value) : e.target.value.trim(); save('moods'); }
  });
  xbox.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-addrule]')) { (cfg.rules ||= []).push({ when: 'slide', text: '', action: 'start', function: fns[0]?.id ?? 0 }); renderPresent(); save('cfg'); }
    if (b.matches('[data-rmrule]')) { cfg.rules.splice(Number(b.closest('tr').dataset.r), 1); renderPresent(); save('cfg'); }
    if (b.matches('[data-addmood]')) { moods.push({ title: '', function: fns[0]?.id ?? 0 }); renderPresent(); }
    if (b.matches('[data-rmmood]')) { moods.splice(Number(b.closest('tr').dataset.mo), 1); renderPresent(); save('moods'); }
    if (b.matches('[data-try]')) {
      try { showState(await api.call('presentation.event', { song: xq('tsong').value, slide: xq('tslide').value })); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  api.on('presentation.state', showState);
  async function loadPresent() {
    fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
    moods = await extra(api, 'songMoods', []);
    cfg = { ...defaults, ...(await extra(api, 'presentation', {})) };
    renderPresent();
    showState(await api.call('presentation.state').catch(() => null));
  }

  return {
    showPlanner() { loadPlanner().catch((e) => banner(e.message, 'bad')); },
    showPresent() { loadPresent().catch((e) => banner(e.message, 'bad')); },
  };
}
