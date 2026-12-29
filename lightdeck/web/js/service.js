// LightDeck Console – Einrichten › Gottesdienst: Planer (Liedliste/ChurchTools → Ablauf mit Stimmung je Lied) und
// Kopplung an die Präsentation (OpenLP, ProPresenter, SongBeamer, PowerPoint-Helfer, andere per HTTP). Neue Datei für LightDeck Console (Apache-2.0).
// API: chaser.create, project.extra.get/set ("songMoods", "songs", "presentation"), planner.churchtools.*, presentation.*.
// Lied-Bibliothek (Einrichten › Lieder, songs.js): ein Lied mit gleichem Titel ersetzt die „Stimmung je Lied“ durch seinen Lied-Ablauf.
import { t, tn, locale, tServer } from './i18n.js';
import { pageHead, moreMenu, mi, infoTip } from './pagekit.js';
import { foldHtml } from './morefold.js';
import { fnOptions, byName } from './fnselect.js';
import { MOOD_TYPES, normT, suggestMood, parseList, cleanTitle, planHistory, rowTarget, rowSong as coreRowSong,
  needsSong as coreNeedsSong, newSongsFor, suggestFor, planRecord, planSteps } from './core/plancore.js';
import { splitNote } from './core/notecore.js';   // gemeinsamer Kern (auch im Server, MCP plan_service)
import { uiConfirm } from './uidialog.js';
import { mountSlideMap } from './slidemapui.js';

async function extra(api, key, fallback) { try { const r = await api.call('project.extra.get', { key }); return r.value ?? fallback; } catch { return fallback; } }

export { suggestMood, parseList, cleanTitle };   // aus dem gemeinsamen Kern (js/core/plancore.js, auch im Server)

/**
 * @param {{api, st, $, esc, banner, songs}} ctx  ctx.songs (songs.js): Lieder anlegen, ohne den Planer zu verlassen
 */
export function mountService(ctx) {
  const { api, esc, banner } = ctx;
  let fns = [], moods = [], rows = [], library = [];   // library: Lieder aus Einrichten › Lieder (Schlüssel "songs")

  // ---------------------------------------------------------------- Planer
  // Gespeicherte Abläufe (Projekt, Schlüssel "servicePlans"): [{ id, name, chaser, date, fade, text, rows: [{ title, type, mood, song?, note? }] }]
  // note = Notiz der Zeile: steht im Ablauf-Schritt ab der zweiten Zeile (erste Zeile = Titel, core/notecore.js)
  // – zum Wiederöffnen, Kopieren als Vorlage und als Gedächtnis „welches Lied hatte welche Stimmung“.
  let plans = [], openPlan = null, transient = null;   // transient: aus einem Ablauf gebaut, noch nicht gespeichert
  const pbox = document.querySelector('#setupPlanner');
  pbox.innerHTML = `${pageHead({ primary: `<label>${t('Gespeicherte Abläufe')} <select data-plans aria-label="${t('Gespeicherte Abläufe')}" translate="no"></select></label>
      <button type="button" data-popen title="${t('Diesen Ablauf im Planer öffnen und ändern')}">${t('Öffnen')}</button>`,
      tip: t('Aus der Liedliste einen Ablauf bauen – mit passender Stimmung je Lied. Vorschläge kommen aus früheren Abläufen, gemerkten Liedern und den Namen der Szenen.'), topic: 'Planer',
      info: `<button type="button" data-pnew>${t('＋ Neuer Plan')}</button>`,
      more: moreMenu([mi('data-pcopy', '⧉', t('Als Vorlage'), t('Als Vorlage für einen neuen Gottesdienst übernehmen')),
        mi('data-totext', '📋', t('Als Text'), t('Die Punkte unten als Text ausgeben (zum Kopieren)')),
        mi('data-pdel', '🗑', t('Plan vergessen'), t('Nur den Plan vergessen – der Ablauf selbst bleibt'), 'danger')], t('Weitere Aktionen für diesen Plan')), cls: 'plplans' })}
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
        <span class="row"><button type="button" data-fromtext>${t('Liste übernehmen')}</button></span></label></div>
    ${foldHtml('planner.more', t('Mehr: aus einem Ablauf füllen, ChurchTools'), `<div class="row plfrom"><label>${t('Aus einem Ablauf füllen')} <select data-fromcue aria-label="${t('Aus einem Ablauf füllen')}"></select></label>
      <button type="button" data-loadcue title="${t('Die Schritte dieses Ablaufs als Liste in den Planer holen – „✓ Ablauf erstellen“ ändert dann genau diesen Ablauf')}">${t('Laden')}</button></div>
    <div class="ctbox"><b>${t('Aus ChurchTools')}</b>
        <div class="row"><select data-ctevent aria-label="${t('Gottesdienst in ChurchTools')}"><option value="">${t('– erst laden –')}</option></select><button type="button" data-ctload>${t('Termine laden')}</button><button type="button" data-ctagenda>${t('Ablauf holen')}</button></div>
        <details data-ctcfg><summary class="small">${t('ChurchTools einrichten (Admin)')}</summary>
          <label>${t('Adresse')} <input data-cturl placeholder="https://gemeinde.church.tools"></label>
          <label>${t('Login-Token')} <input data-cttoken type="password" placeholder="${t('Login-Token einfügen')}" autocomplete="off"></label>
          <p class="small muted">${t('Den Login-Token gibt es in ChurchTools unter dem eigenen Profil (Berechtigungen › Login-Token). Er bleibt auf diesem Gerät und geht nie an den Browser.')}</p>
          <button type="button" data-ctsave>${t('Speichern')}</button></details></div>`)}
    <div class="row"><label>${t('Standard-Stimmung für Lieder')} <select data-def></select></label><label>${t('Übergang je Schritt (s)')} <input type="number" data-fade min="0" max="60" step="0.5" value="2" class="tiny"></label>
      ${infoTip(t('Standard-Stimmung: diese Szene bekommen Lieder, für die es noch keinen Vorschlag gibt. Übergang: so lange blendet der Ablauf von einem Schritt in den nächsten.'))}</div>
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
  const history = () => planHistory(plans);
  /** Zustand für den gemeinsamen Kern (plancore.js) */
  const pctx = () => ({ library, fns, moods, plans, def: pq('def').value });
  /** Liedname einer Zeile (Ziel in Einrichten › Lieder): selbst eingetragen, sonst der Titel ohne Nummern vorne */
  const target = rowTarget;
  /** Lied der Zeile: über den Liednamen, sonst über den Titel (wie bisher) */
  const rowSong = (r) => coreRowSong(pctx(), r);
  /** Zeile, für die es noch kein Lied gibt (und kein gleichnamiges in der Bibliothek) */
  const needsSong = (r) => coreNeedsSong(pctx(), r);
  /** neue Lieder je Liedname (gleiche Namen nur einmal), Basis = gewählte Stimmung, wenn sie eine Szene ist */
  const newSongs = () => newSongsFor(pctx(), rows);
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
      <td data-l="${t('Titel')}"><input data-t value="${esc(r.title)}" maxlength="200" list="plSongs" aria-label="${t('Titel {n}', { n: i + 1 })}">
        <textarea data-nt class="plnote" rows="${Math.min(3, Math.max(1, String(r.note || '').split('\n').length))}" maxlength="400" placeholder="📝 ${t('Notiz (optional)')}" aria-label="${t('Notiz {n}', { n: i + 1 })}">${esc(r.note || '')}</textarea></td>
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
  const suggest = (it) => suggestFor(pctx(), it);
  function take(items) {
    /* Zeilen, die es schon gibt (gleicher Titel), behalten ihre gewählte Stimmung – Text bearbeiten und neu übernehmen verliert nichts */
    const before = new Map(); for (const r of rows) { const k = normT(r.title) + '|' + r.type; if (r.title.trim() && !before.has(k)) before.set(k, r); }
    rows = items.map((it) => { const old = before.get(normT(it.title) + '|' + it.type); return old ? { ...it, mood: old.mood, auto: old.auto, song: old.song, note: old.note || it.note } : { ...it, mood: suggest(it) }; });
    renderRows();
  }
  /* als Text: „Lied:“/„Punkt:“ nur dort davor, wo die Art sonst falsch erkannt würde – so kommt beim Übernehmen dasselbe heraus */
  const rowsText = () => rows.filter((r) => r.title.trim()).map((r) => {
    const title = r.title.trim(), auto = parseList(title)[0]?.type, want = r.type === 'item' ? 'item' : 'song';
    return auto === want ? title : (want === 'song' ? 'Lied: ' : 'Punkt: ') + title;
  }).join('\n');
  function openFrom(p, asCopy) {
    rows = (p.rows || []).map((r) => ({ title: r.title, type: r.type || 'song', note: r.note || '', song: r.song && normT(r.song) !== normT(cleanTitle(r.title)) ? r.song : undefined,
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
        const sn = splitNote(s.note);   /* erste Zeile = Titel, weitere Zeilen = Notiz */
        const title = sn.title || (song ? song.title : s.name);
        const type = song ? 'song' : savedType.get(normT(title)) || parseList(title)[0]?.type || 'song';
        return { title, type, note: sn.text, mood: known.has(s.function) ? s.function : null };
      }) };
    /* passt der gespeicherte Plan noch zum Ablauf (gleiche Punkte mit Licht in derselben Reihenfolge), seine Zeilen nehmen –
       dann bleiben auch Punkte ohne Lichtwechsel stehen, die im Ablauf selbst fehlen */
    if (saved) {
      const lit = (saved.rows || []).filter((r) => r.mood !== null && r.mood !== undefined && String(r.title || '').trim());
      const same = lit.length === plan.rows.length && lit.every((r, i) => normT(r.title) === normT(plan.rows[i].title) && r.mood === plan.rows[i].mood);
      /* Notizen kommen aus dem Ablauf selbst (dort kann sie jemand im Schritt-Editor geändert haben) */
      const noteOf = new Map(plan.rows.map((r) => [normT(r.title), r.note]));
      if (same) plan.rows = saved.rows.map((r) => ({ title: r.title, type: r.type || 'song', song: r.song, note: r.mood !== null && r.mood !== undefined ? noteOf.get(normT(r.title)) || '' : r.note || '', mood: r.mood === undefined ? null : r.mood }));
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
    if (e.target.matches('[data-nt]')) { rows[Number(tr.dataset.i)].note = e.target.value; e.target.rows = Math.min(3, Math.max(1, e.target.value.split('\n').length)); }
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
      if (b.matches('[data-pdel]') && sel && (await uiConfirm(t('Plan „{name}“ vergessen? Der Ablauf selbst bleibt erhalten.', { name: sel.name }), { danger: true, ok: t('Vergessen') }))) {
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
    const fadeS = Math.max(0, Number(pq('fade').value) || 0);
    const name = pq('name').value.trim() || t('Gottesdienst');
    const steps = planSteps(rows, fadeS);
    const op = !asNew && plans.find((p) => p.id === openPlan);
    let c = null;
    if (op && (await api.call('function.list')).some((f) => f.id === op.chaser)) {
      // geöffneten Ablauf ändern (Schritte ersetzen, ggf. umbenennen)
      c = await api.call('chaser.steps.set', { id: op.chaser, steps });
      if (c.name !== name) c = { ...c, ...(await api.call('function.rename', { id: op.chaser, name }).catch(() => ({}))), name };
      c.id = op.chaser;
    } else c = await api.call('chaser.create', { name, steps });
    // Plan merken (wieder öffnen, als Vorlage, Gedächtnis für Vorschläge) und Zuordnung Lied → Stimmung (gemeinsamer Kern)
    const rec = planRecord({ rows, name, fadeS, text: pq('list').value, plans, moods, chaser: c.id, chaserName: c.name, planId: op ? op.id : null });
    const plan = rec.plan;
    plans = rec.plans; moods = rec.moods;
    openPlan = plan.id;
    await api.call('project.extra.set', { key: 'songMoods', value: moods });
    await api.call('project.extra.set', { key: 'servicePlans', value: plans });
    renderPlans(); renderSongs();
    banner(op ? t('Ablauf „{name}“ mit {n} Schritten aktualisiert – im Bereich „Ablauf“ bedienen.', { name: plan.name, n: used.length })
      : t('Ablauf „{name}“ mit {n} Schritten angelegt – im Bereich „Ablauf“ bedienen.', { name: plan.name, n: used.length })); setTimeout(() => banner(''), 4000);
    window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: c.id }));
    document.querySelector('#areas button[data-area="cue"]')?.click();
  }

  // ---------------------------------------------------------------- Präsentation (Paket 5: Lied-Teile folgen, KONZEPT-BEAMER.md)
  const xbox = document.querySelector('#setupPresent');
  const SOURCES = [['openlp', 'OpenLP'], ['propresenter', t('ProPresenter 7 (ab 7.9)')], ['songbeamer', t('SongBeamer (ab 6.04, OSC)')],
    ['powerpoint', t('PowerPoint (Helfer auf dem Präsentations-PC)')], ['http', t('anderes Programm über das Netzwerk (z. B. Companion, Skript)')]];
  const DIRECT = ['openlp', 'propresenter', 'songbeamer'];
  const PART_KINDS = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'instrumental', 'outro', 'ending'];
  const kindName = (k) => ({ intro: t('Intro'), verse: t('Strophe'), prechorus: t('Pre-Chorus'), chorus: t('Refrain'), bridge: t('Bridge'),
    instrumental: t('Instrumental'), outro: t('Outro'), ending: t('Schluss') })[k] || k;
  xbox.innerHTML = `${pageHead({ primary: `<label class="bigsw"><input type="checkbox" data-c="enabled"> ${t('Licht folgt der Präsentation')}</label>`,
      tip: t('Das Licht folgt dem Liedtext-Programm (OpenLP, ProPresenter, SongBeamer, PowerPoint …): ein neues Lied oder ein neuer Teil (Strophe, Refrain …) schaltet den passenden Lied-Teil, Lesungen und Ansagen bekommen ihre eigene Stimmung. Wer selbst tippt, hat Vorrang.'), topic: 'Präsentation' })}
    <div class="row"><label>${t('Programm')} <select data-c="source">${SOURCES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
      <label data-hostrow>${t('Rechner (IP)')} <input data-c="host" placeholder="192.168.1.20" class="mid" maxlength="253" autocomplete="off"></label>
      <label data-hostrow>${t('Port')} <input data-c="port" type="number" min="1" max="65535" class="port"></label>
      <label data-wsrow>${t('WebSocket-Port')} <input data-c="wsPort" type="number" min="1" max="65535" class="port"></label>
      <button type="button" data-hostrow data-test>${t('Verbindung testen')}</button> <span class="small" data-hostrow data-testres aria-live="polite"></span></div>
    <p class="small muted" data-srchint></p>
    <div class="pstate" data-state>…</div>
    <div class="punknown" data-unknown hidden></div>
    <div data-helper hidden></div>
    <div data-slmap class="slmapbox" hidden></div>
    <h4>${t('Folgen')}</h4>
    <div class="row"><label>${t('Das Licht folgt')} <select data-c="follow"><option value="parts">${t('den Lied-Teilen (Lieder mit Teilen)')}</option><option value="cues">${t('dem Ablauf: jede neue Folie = Ablauf weiter')}</option><option value="songs">${t('einfach: neues Lied (leere Folie oder Titelfolie) = nächster Ablauf-Schritt')}</option></select></label>
      <label data-cuerow>${t('Ablauf')} <select data-c="slideCue"></select></label></div>
    <div class="row"><label>${t('Eingriff von Hand')} <select data-c="manual"><option value="pause">${t('Folgen pausieren bis zum nächsten Lied')}</option><option value="follow">${t('sofort weiter folgen')}</option></select></label>
      ${infoTip(t('Tippt jemand während des Folgens selbst einen Teil oder ein Lied an, hat die Hand Vorrang. Vorgabe „pausieren bis zum nächsten Lied“: sonst würde die nächste Folie die Entscheidung gleich wieder überschreiben. Beim nächsten Lied folgt das Licht wieder von selbst; „▶ weiter folgen“ in Bedienen › Ablauf geht sofort.'), 'Präsentation')}</div>
    <div class="row"><label>${t('Nicht-Lied (Ansage, Predigt, Bild …)')} <select data-c="otherMood"></select></label>
      <label>${t('Lesung / Bibeltext')} <select data-c="readingMood"></select></label></div>
    <div class="row"><label><input type="checkbox" data-c="learn"> ${t('Zuordnungen lernen (Lied von Hand gewählt, während ein unbekanntes Lied gezeigt wird)')}</label></div>
    <div class="row"><label><input type="checkbox" data-c="songMoods"> ${t('Liedwechsel → Stimmung aus „Lied → Stimmung“')}</label>
      <label>${t('Übergang (s)')} <input data-c="fade" type="number" min="0" max="60" step="0.5" class="tiny"></label></div>
    ${foldHtml('present.map', `${t('Zuordnungen')} <small class="muted">${t('– gelernte Lieder und Teil-Marken, änderbar')}</small>`,
      `<table class="fxtable"><thead><tr><th>${t('Titel in der Präsentation')}</th><th>${t('Programm')}</th><th>${t('Lied')}</th><th></th></tr></thead><tbody data-mapsongs></tbody></table>
      <table class="fxtable"><thead><tr><th>${t('Teil-Marke')}</th><th>${t('Art')}</th><th></th></tr></thead><tbody data-mapparts></tbody></table>
      <div class="row"><input data-newlabel placeholder="${t('z. B. Tag')}" maxlength="40" class="mid"><select data-newkind>${PART_KINDS.map((k) => `<option value="${k}">${esc(kindName(k))}</option>`).join('')}</select><button type="button" data-addpart>${t('＋ Teil-Marke')}</button></div>`)}
    ${foldHtml('present.rules', `${t('Mehr: Regeln')} <small class="muted">${t('– wenn der Liedtitel oder die Folie einen Text enthält')}</small>`, `<table class="fxtable"><tbody data-rules></tbody></table><div class="row"><button type="button" data-addrule>${t('＋ Regel')}</button></div>`)}
    <h4>${t('Lied → Stimmung')} <small class="muted">${t('– füllt auch der Planer')}</small></h4>
    <table class="fxtable"><tbody data-moods></tbody></table><button type="button" data-addmood>${t('＋ Lied')}</button>
    <h4>${t('Ausprobieren')}</h4>
    <div class="row"><input data-tsong placeholder="${t('Liedtitel')}" class="mid"><input data-tpart placeholder="${t('Teil, z. B. Refrain')}" class="mid"><input data-tslide placeholder="${t('Folientext')}" class="mid"><button type="button" data-try>${t('▶ so tun, als käme das von der Präsentation')}</button></div>`;
  const xq = (k) => xbox.querySelector(`[data-${k}]`);
  const slmap = mountSlideMap({ api, esc, banner, box: xq('slmap') });
  let cfg = {}, saveT = null, pmap = { songs: [], parts: [] };
  const defaults = { enabled: false, source: 'openlp', host: '', port: 4316, wsPort: 4317, songMoods: true, fade: 2, slideCue: null, rules: [],
    manual: 'pause', learn: true, otherMood: null, readingMood: null };
  const followOf = (c) => (c.follow === 'parts' || c.follow === 'cues' || c.follow === 'songs' ? c.follow : (c.slideCue !== null && c.slideCue !== undefined && c.slideCue !== '' ? 'cues' : 'parts'));
  const srcName = (s) => (SOURCES.find((x) => x[0] === s)?.[1] || s || '').replace(/ \(.*$/, '');
  function hint() {
    const s = cfg.source;
    xbox.querySelectorAll('[data-hostrow]').forEach((el) => { el.style.display = DIRECT.includes(s) ? '' : 'none'; });
    xbox.querySelectorAll('[data-wsrow]').forEach((el) => { el.style.display = s === 'openlp' ? '' : 'none'; });
    xbox.querySelectorAll('[data-cuerow]').forEach((el) => { el.style.display = followOf(cfg) !== 'parts' ? '' : 'none'; });
    const helper = xq('helper');
    helper.hidden = !['powerpoint', 'http'].includes(s);
    /* Folien zuordnen: nur für den PowerPoint-Helfer (eine Datei mit allen Liedern) */
    const slbox = xq('slmap');
    if (s === 'powerpoint') { if (!slbox.dataset.loaded) { slbox.dataset.loaded = '1'; slmap.load(); } }
    else slbox.hidden = true;
    if (s === 'openlp') xq('srchint').textContent = t('In OpenLP (ab 3.0) unter Einstellungen › Fernsteuerung den Netzwerkzugriff einschalten. Port 4316 (HTTP) und 4317 (WebSocket – meldet jeden Wechsel sofort; ohne ihn fragt LightDeck alle 0,7 s). Lied = Titel des Liveelements, Teil = Vers-Marke (V1, C1, B1 …).');
    else if (s === 'propresenter') xq('srchint').textContent = t('In ProPresenter (ab 7.9) unter Einstellungen › Netzwerk „Netzwerk aktivieren“ und den dort angezeigten Port eintragen (es gibt keinen festen Standard-Port). Lied = Präsentation, Teil = Gruppen-Name der Folie („Verse 1“, „Chorus“).');
    else if (s === 'songbeamer') xq('srchint').textContent = t('In SongBeamer (ab 6.04) unter Extras › „Midi / OSC Setup“ OSC einschalten, Port 10023. Lied = .sng-Datei, Teil = Versmarker der Seite („Vers 1“, „Refrain“). Andere Dateien gelten als Nicht-Lied.');
    else xq('srchint').textContent = '';
    xq('srchint').hidden = !xq('srchint').textContent;
    if (helper.hidden) return;
    Promise.all([api.call('presentation.key.get'), s === 'powerpoint' ? api.call('presentation.helper').catch(() => null) : null]).then(([k, h]) => {
      const origin = `${location.protocol}//${location.host}`;
      const legacy = `${origin}${k.path}?key=${k.key}&song=TITEL&slide=TEXT`;
      const post = `POST ${origin}${k.path}\n${k.header || 'X-LightDeck-Key'}: ${k.key}\nContent-Type: application/json\n\n{"song":"…","part":"Refrain","index":3}`;
      helper.innerHTML = (s === 'powerpoint' ? `<div class="helperbox">
          <p>${t('PowerPoint hat keinen Netzwerk-Zugang. Ein kleiner Helfer (PowerShell-Skript, Klartext, keine Installation) läuft auf dem Präsentations-PC, liest die laufende Bildschirmpräsentation und meldet Lied und Teil an LightDeck.')}</p>
          <p>${t('Eine Datei mit allen Liedern (auch ohne Titel): der Helfer schickt die Folientexte, LightDeck schlägt unten unter „Folien zuordnen“ Lieder und Teile vor.')}</p>
          <p class="small muted">${t('Lied = Abschnitt der Folie (PowerPoint: Start › Abschnitt), sonst der Dateiname. Teil = Marke in eckigen Klammern in den Notizen, z. B. [Refrain], [Strophe 2]; [Lesung] oder [Ansage] = Nicht-Lied.')} ${t('Eine gespeicherte Folien-Zuordnung geht vor.')}</p>
          ${h ? `<p><a href="${esc(h.path)}" download="${esc(h.file)}" class="btnlink">⬇ ${esc(h.file)}</a> <small class="muted">${t('SHA-256')}: <code class="sel">${esc(h.sha256)}</code></small></p>` : `<p class="bad">${t('PowerPoint-Helfer fehlt in dieser Installation')}</p>`}
          <p>${t('Starten (Windows-PowerShell, im Ordner der Datei):')}<br><code class="sel">powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url ${esc(origin)} -Key ${esc(k.key)}</code></p>
          <p class="small muted">${t('Ausführungsrichtlinie: „-ExecutionPolicy Bypass“ gilt nur für diesen Aufruf. Vorher die Prüfsumme vergleichen: Get-FileHash lightdeck-powerpoint.ps1. Autostart: eine Verknüpfung mit diesem Befehl in shell:startup legen. Mehr in der Hilfe.')}</p></div>` : '')
        + `<details class="morefold"><summary>${t('Für eigene Programme und Skripte')}</summary><div class="morebody">
          <p>${t('Bei jedem Wechsel per POST melden, Schlüssel in der Kopfzeile (nicht in der Adresse):')}</p><pre class="sel small">${esc(post)}</pre>
          <p class="small">${t('Felder: song (Titel), part (Teil-Marke), index (Folie), type (song, reading, other, blank), ref (feste Kennung), text.')}</p>
          <p class="small muted">${t('Veraltet, nur noch für vorhandene Einrichtungen: GET mit Schlüssel in der Adresse (landet in Verläufen und Protokollen):')}<br><code class="sel">${esc(legacy)}</code></p>
          <p class="small"><button type="button" data-renew>${t('Neuen Schlüssel erzeugen')}</button> <span class="muted">${t('(nur Admin; Helfer und Skripte brauchen danach den neuen Schlüssel)')}</span></p>
          <p class="small muted">${t('Alternativ über OSC oder MIDI: unter DMX &amp; Eingänge › Tasten &amp; Regler eine Nachricht anlernen und auf eine Szene oder „Ablauf weiter“ legen.')}</p></div></details>`;
    }).catch(() => { helper.textContent = t('Die Adresse mit Schlüssel sieht nur ein Techniker.'); });
  }
  const moodOpts = (sel, empty) => fnOptions(fns, { selected: sel, empty });
  function renderMap() {
    const songOpts = (sel) => `<option value="">${t('– löschen –')}</option>` + library.filter((s) => s.chaser !== null && s.chaser !== undefined)
      .map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
    xq('mapsongs').innerHTML = (pmap.songs || []).map((m, i) => `<tr data-ms="${i}"><td>${esc(m.title || m.ref)}</td><td class="muted small">${esc(srcName(m.source))}</td>
      <td><select data-msong aria-label="${t('Lied')}">${songOpts(m.song)}</select></td><td><button type="button" data-rmms aria-label="${t('Zuordnung löschen')}">✕</button></td></tr>`).join('')
      || `<tr><td class="muted" colspan="4">${t('Noch nichts gelernt – bei einem unbekannten Lied „zuordnen“ tippen.')}</td></tr>`;
    xq('mapparts').innerHTML = (pmap.parts || []).map((p, i) => `<tr data-mp="${i}"><td>${esc(p.label)}</td><td><select data-mkind aria-label="${t('Art')}">${PART_KINDS.map((k) => `<option value="${k}" ${k === p.kind ? 'selected' : ''}>${esc(kindName(k))}</option>`).join('')}</select></td>
      <td><button type="button" data-rmmp aria-label="${t('Teil-Marke löschen')}">✕</button></td></tr>`).join('')
      || `<tr><td class="muted" colspan="3">${t('Eigene Teil-Marken (z. B. „Tag“ = Schluss). Strophe/Verse/V1, Refrain/Chorus/C1 … kennt LightDeck schon.')}</td></tr>`;
  }
  function renderPresent() {
    for (const el of xbox.querySelectorAll('[data-c]')) {
      const k = el.dataset.c, v = cfg[k];
      if (el.type === 'checkbox') el.checked = k === 'learn' ? v !== false : !!v;
      else if (k === 'slideCue') el.innerHTML = fnOptions(fns, { types: ['Chaser', 'Sequence'], selected: v, empty: t('nichts (nur Lied und Regeln)'),
        label: (f) => t('„{name}“ weiter', { name: f.name }) });
      else if (k === 'otherMood') el.innerHTML = moodOpts(v, t('Licht bleibt'));
      else if (k === 'readingMood') el.innerHTML = moodOpts(v, t('wie Nicht-Lied'));
      else if (k === 'follow') el.value = followOf(cfg);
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
    renderMap();
    hint();
  }
  /** Zeile „was die Präsentation gerade zeigt“ (nur Text, fremde Daten) */
  function itemLine(s) {
    const it = s.item || {};
    const parts = [];
    if (it.type === 'blank') parts.push(t('leere/schwarze Folie'));
    else if (it.title || s.song) parts.push(t('„{name}“', { name: esc(it.title || s.song) }));
    if (it.label) { const m = /^([a-z]+)(?: (\d+))?$/.exec(it.label); parts.push(esc(m && PART_KINDS.includes(m[1]) ? kindName(m[1]) + (m[2] ? ' ' + m[2] : '') : it.label)); }
    if (s.match?.title && s.match.title !== it.title) parts.push(t('= Lied „{name}“', { name: esc(s.match.title) }));
    if (s.part?.name) parts.push(t('Teil „{name}“', { name: esc(s.part.name) }));
    if (s.other) parts.push(s.other.type === 'reading' ? t('Lesung') : t('Nicht-Lied') + (s.other.mood ? ' → ' + esc(s.other.mood) : ''));
    if (s.mood && !s.other) parts.push(t('Stimmung „{name}“', { name: esc(s.mood) }));
    return parts.join(' · ');
  }
  function showState(s) {
    if (!s) return;
    const on = cfg.enabled;
    const info = itemLine(s);
    const st = xq('state');
    st.className = 'pstate ' + (on ? (s.connected ? (s.follow === false || s.paused ? 'paused' : 'ok') : 'bad') : 'off');
    const how = s.transport ? ` <small class="muted">(${esc(s.transport === 'websocket' ? t('WebSocket') : s.transport === 'stream' ? t('Stream') : s.transport === 'osc' ? 'OSC' : t('Abfrage'))})</small>` : '';
    st.innerHTML = !on ? t('Aus.') + (info ? ` <span class="muted">(${t('zuletzt')} ${info})</span>` : '')
      : s.connected ? `● ${t('verbunden')}${how}${s.follow === false ? ' · ' + t('Folgen aus') : s.paused ? ' · ' + t('⏸ Hand – folgt ab nächstem Lied') : ''}${info ? ' · ' + info : ''}`
        : `○ ${esc(tServer(s.error) || (DIRECT.includes(cfg.source) ? t('noch keine Verbindung') : t('wartet auf das Programm …')))}${info ? ` · ${t('zuletzt')} ${info}` : ''}`;
    renderUnknown(s);
  }
  /** Hinweis „unbekanntes Lied – zuordnen?“ mit Auswahl (Vorschläge oben) */
  function renderUnknown(s) {
    const box = xq('unknown'), u = s?.unknown;
    box.hidden = !u;
    if (!u) { box.innerHTML = ''; box._sig = ''; return; }
    const sig = JSON.stringify([u, library.length]);
    if (box._sig === sig) return;
    box._sig = sig;
    box.innerHTML = `<span>⚠ ${t('Unbekanntes Lied „{name}“ – zuordnen?', { name: esc(u.title) })}</span> ${songPick(u)} <button type="button" data-assign>${t('Zuordnen')}</button>`;
  }
  function songPick(u) {
    const sug = (u.suggest || []).map((x) => x.song);
    const list = library.filter((s) => s.chaser !== null && s.chaser !== undefined);
    const ordered = [...list.filter((s) => sug.includes(s.id)), ...list.filter((s) => !sug.includes(s.id))];
    return `<select data-assignsel aria-label="${t('Lied wählen')}">${ordered.map((s) => `<option value="${esc(s.id)}">${sug.includes(s.id) ? '★ ' : ''}${esc(s.title)}</option>`).join('')
      || `<option value="">${t('Noch keine Lieder – unter Einrichten › Lieder anlegen.')}</option>`}</select>`;
  }
  const save = (what) => { clearTimeout(saveT); saveT = setTimeout(async () => {
    try {
      if (what === 'cfg' || what === 'both') await api.call('project.extra.set', { key: 'presentation', value: cfg });
      if (what === 'moods' || what === 'both') await api.call('project.extra.set', { key: 'songMoods', value: moods });
      if (what === 'map') await api.call('project.extra.set', { key: 'presentMap', value: pmap });
    } catch (e) { banner(e.message, 'bad'); }
  }, 300); };
  xbox.addEventListener('change', (e) => {
    const k = e.target.dataset.c;
    if (k) {
      const v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value))
        : ['slideCue', 'otherMood', 'readingMood'].includes(k) ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value.trim();
      cfg[k] = v;
      if (k === 'source') {
        // ProPresenter hat keinen festen Standard-Port: aus ProPresenter abschreiben
        cfg.port = cfg.source === 'openlp' ? 4316 : cfg.source === 'songbeamer' ? 10023 : cfg.source === 'propresenter' ? null : cfg.port;
        xbox.querySelector('[data-c="port"]').value = cfg.port ?? '';
        xq('testres').textContent = '';
      }
      if (k === 'follow' && v === 'parts') { /* slideCue bleibt gespeichert, wirkt aber nur bei „Ablauf“ */ }
      hint(); save('cfg'); api.call('presentation.state').then(showState).catch(() => {}); return;
    }
    const rr = e.target.closest('tr[data-r]'), mr = e.target.closest('tr[data-mo]'), ms = e.target.closest('tr[data-ms]'), mp = e.target.closest('tr[data-mp]');
    if (rr) { const r = cfg.rules[Number(rr.dataset.r)], f = e.target.dataset.rk; r[f] = f === 'function' ? Number(e.target.value) : e.target.value; save('cfg'); }
    if (mr) { const m = moods[Number(mr.dataset.mo)], f = e.target.dataset.mk; m[f] = f === 'function' ? Number(e.target.value) : e.target.value.trim(); save('moods'); }
    if (ms && e.target.matches('[data-msong]')) {
      const i = Number(ms.dataset.ms);
      if (e.target.value === '') pmap.songs.splice(i, 1); else pmap.songs[i].song = e.target.value;
      renderMap(); save('map');
    }
    if (mp && e.target.matches('[data-mkind]')) { pmap.parts[Number(mp.dataset.mp)].kind = e.target.value; save('map'); }
  });
  xbox.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-addrule]')) { (cfg.rules ||= []).push({ when: 'slide', text: '', action: 'start', function: fns[0]?.id ?? 0 }); renderPresent(); save('cfg'); }
    if (b.matches('[data-rmrule]')) { cfg.rules.splice(Number(b.closest('tr').dataset.r), 1); renderPresent(); save('cfg'); }
    if (b.matches('[data-addmood]')) { moods.push({ title: '', function: fns[0]?.id ?? 0 }); renderPresent(); }
    if (b.matches('[data-rmmood]')) { moods.splice(Number(b.closest('tr').dataset.mo), 1); renderPresent(); save('moods'); }
    if (b.matches('[data-rmms]')) { pmap.songs.splice(Number(b.closest('tr').dataset.ms), 1); renderMap(); save('map'); }
    if (b.matches('[data-rmmp]')) { pmap.parts.splice(Number(b.closest('tr').dataset.mp), 1); renderMap(); save('map'); }
    if (b.matches('[data-addpart]')) {
      const label = xq('newlabel').value.trim(); if (!label) return;
      pmap.parts = [{ label: label.slice(0, 40), kind: xq('newkind').value }, ...(pmap.parts || []).filter((p) => p.label.toLowerCase() !== label.toLowerCase())];
      xq('newlabel').value = ''; renderMap(); save('map');
    }
    if (b.matches('[data-assign]')) {
      const song = xq('assignsel')?.value; if (!song) return;
      try { showState(await api.call('presentation.map.set', { song })); pmap = await extra(api, 'presentMap', { songs: [], parts: [] }); renderMap(); }
      catch (err) { banner(err.message, 'bad'); }
    }
    if (b.matches('[data-renew]')) {
      if (!(await uiConfirm(t('Neuen Schlüssel erzeugen? Der alte gilt danach nicht mehr.')))) return;
      try { await api.call('presentation.key.renew'); hint(); } catch (err) { banner(err.message, 'bad'); }
    }
    if (b.matches('[data-test]')) {
      const res = xq('testres');
      res.className = 'small'; res.textContent = t('prüfe …');
      try {
        const r = await api.call('presentation.test', { source: cfg.source, host: cfg.host, port: cfg.port, wsPort: cfg.wsPort });
        res.className = 'small ' + (r.ok ? 'ok' : 'bad');
        res.textContent = r.ok ? `✓ ${t('erreichbar')}${r.title ? ' – ' + t('„{name}“', { name: r.title }) : ''}` : `✕ ${tServer(r.error) || t('keine Antwort')}`;
      } catch (err) { res.className = 'small bad'; res.textContent = '✕ ' + err.message; }
    }
    if (b.matches('[data-try]')) {
      try { showState(await api.call('presentation.event', { song: xq('tsong').value, part: xq('tpart').value, slide: xq('tslide').value })); } catch (err) { banner(err.message, 'bad'); }
    }
  });
  api.on('presentation.state', showState);
  async function loadPresent() {
    xq('slmap').dataset.loaded = '';
    fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
    moods = await extra(api, 'songMoods', []);
    library = await extra(api, 'songs', []);
    pmap = { songs: [], parts: [], ...(await extra(api, 'presentMap', {})) };
    cfg = { ...defaults, ...(await extra(api, 'presentation', {})) };
    if (!Array.isArray(pmap.songs)) pmap.songs = [];
    if (!Array.isArray(pmap.parts)) pmap.parts = [];
    renderPresent();
    showState(await api.call('presentation.state').catch(() => null));
  }
  return {
    showPlanner() { loadPlanner().catch((e) => banner(e.message, 'bad')); },
    /** gespeicherten Plan direkt öffnen (Suche, orient.js) – wie „Öffnen“ */
    async openPlan(id) {
      try {
        await loadPlanner();
        const p = plans.find((x) => x.id === id); if (!p) return;
        pq('plans').value = id;
        if (p.chaser && fns.some((f) => f.id === p.chaser)) await openChaser(p.chaser); else openFrom(p, false);
      } catch (e) { banner(e.message, 'bad'); }
    },
    showPresent() { loadPresent().catch((e) => banner(e.message, 'bad')); },
  };
}
