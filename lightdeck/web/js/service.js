// LightDeck Console – Einrichten › Gottesdienst: Planer (Liedliste/ChurchTools → Ablauf mit Stimmung je Lied) und
// Kopplung an die Präsentation (OpenLP, ProPresenter, andere per HTTP). Neue Datei für LightDeck Console (Apache-2.0).
// API: chaser.create, project.extra.get/set ("songMoods", "presentation"), planner.churchtools.*, presentation.*.

const MOOD_TYPES = ['Scene', 'Chaser', 'Sequence', 'RGBMatrix', 'EFX', 'Collection', 'Show'];
const normT = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

async function extra(api, key, fallback) { try { const r = await api.call('project.extra.get', { key }); return r.value ?? fallback; } catch { return fallback; } }

const words = (s) => normT(s).replace(/[^a-z0-9äöüß ]/g, ' ').split(' ').filter((w) => w.length >= 4);
/**
 * passende Stimmung zu einem Titel: zuletzt gewählt (gemerkt oder aus früheren Abläufen) → Funktion mit dem Namen im Titel
 * bzw. gemeinsamen Wörtern → Standard (nur bei Liedern). history: [{ title, function }] neueste zuerst.
 */
export function suggestMood(title, type, moods, fns, def, history = []) {
  const t = normT(title);
  const ok = (id) => fns.some((f) => f.id === id);
  const exact = moods.find((m) => normT(m.title) === t && ok(m.function)) || history.find((h) => normT(h.title) === t && ok(h.function));
  if (exact) return exact.function;
  const near = moods.find((m) => normT(m.title).length >= 4 && (t.includes(normT(m.title)) || normT(m.title).includes(t)) && ok(m.function));
  if (near) return near.function;
  const byName = fns.filter((f) => f.name.length >= 4).find((f) => t.includes(normT(f.name)) || (type !== 'song' && normT(f.name).includes(t) && t.length >= 4));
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
  return String(text).split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]\s*|\d{1,3}[.)]\s+|EG\s*\d+:?\s*)/i, '').trim()).filter(Boolean).slice(0, 80)
    .map((title) => ({ title: title.slice(0, 200), type: items.some((w) => normT(title).startsWith(w)) ? 'item' : 'song', note: '' }));
}

/**
 * @param {{api, st, $, esc, banner}} ctx
 */
export function mountService(ctx) {
  const { api, esc, banner } = ctx;
  let fns = [], moods = [], rows = [];

  // ---------------------------------------------------------------- Planer
  // Gespeicherte Abläufe (Projekt, Schlüssel "servicePlans"): [{ id, name, chaser, date, fade, text, rows: [{ title, type, mood }] }]
  // – zum Wiederöffnen, Kopieren als Vorlage und als Gedächtnis „welches Lied hatte welche Stimmung“.
  let plans = [], openPlan = null, transient = null;   // transient: aus einem Ablauf gebaut, noch nicht gespeichert
  const pbox = document.querySelector('#setupPlanner');
  pbox.innerHTML = `<p class="muted small">Aus der Liedliste einen Ablauf bauen – mit passender Stimmung je Lied. Vorschläge kommen aus früheren Abläufen, gemerkten Liedern und den Namen der Szenen.</p>
    <div class="row plplans"><label>Gespeicherte Abläufe <select data-plans aria-label="Gespeicherte Abläufe"></select></label>
      <button type="button" data-popen title="Diesen Ablauf im Planer öffnen und ändern">Öffnen</button>
      <button type="button" data-pcopy title="Als Vorlage für einen neuen Gottesdienst übernehmen">⧉ Als Vorlage</button>
      <button type="button" data-pdel class="danger" title="Nur den Plan vergessen – der Ablauf selbst bleibt">✕</button>
      <span class="grow"></span><button type="button" data-pnew>＋ Neuer Plan</button></div>
    <p class="plstate small" data-pstate hidden></p>
    <div class="grid2 plsrc">
      <label>Liedliste (eine Zeile je Lied oder Programmpunkt)<textarea data-list rows="7" placeholder="Großer Gott, wir loben dich&#10;Begrüßung&#10;10.000 Reasons&#10;Predigt&#10;Segen"></textarea>
        <span class="row"><button type="button" data-fromtext>Liste übernehmen</button><button type="button" data-totext title="Die Punkte unten als Text ausgeben (zum Kopieren)">📋 Als Text</button></span></label>
      <div class="ctbox"><b>Aus ChurchTools</b>
        <div class="row"><select data-ctevent aria-label="Gottesdienst in ChurchTools"><option value="">– erst laden –</option></select><button type="button" data-ctload>Termine laden</button><button type="button" data-ctagenda>Ablauf holen</button></div>
        <details data-ctcfg><summary class="small">ChurchTools einrichten (Admin)</summary>
          <label>Adresse <input data-cturl placeholder="https://gemeinde.church.tools"></label>
          <label>Login-Token <input data-cttoken type="password" placeholder="Login-Token einfügen" autocomplete="off"></label>
          <p class="small muted">Den Login-Token gibt es in ChurchTools unter dem eigenen Profil (Berechtigungen › Login-Token). Er bleibt auf diesem Gerät und geht nie an den Browser.</p>
          <button type="button" data-ctsave>Speichern</button></details></div></div>
    <div class="row"><label>Standard-Stimmung für Lieder <select data-def></select></label><label>Übergang je Schritt (s) <input type="number" data-fade min="0" max="60" step="0.5" value="2" class="tiny"></label></div>
    <datalist id="plSongs"></datalist>
    <table class="fxtable plrows"><thead><tr><th>#</th><th>Titel</th><th>Art</th><th>Stimmung</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div class="row"><button type="button" data-add>＋ Lied / Punkt</button></div>
    <div class="row"><label>Name des Ablaufs <input data-name></label><span class="grow"></span>
      <button type="button" data-asnew hidden title="Den geöffneten Plan als zusätzlichen Ablauf speichern">Als neuen Ablauf speichern</button>
      <button type="button" data-create class="primary">✓ Ablauf erstellen</button></div>`;
  const pq = (k) => pbox.querySelector(`[data-${k}]`);
  const fnOpts = (sel, empty) => `<option value="">${empty}</option>` + fns.map((f) => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  /** frühere Zuordnungen (neueste zuerst): aus gespeicherten Abläufen */
  const history = () => [...plans].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .flatMap((p) => (p.rows || []).filter((r) => r.mood !== null && r.mood !== undefined).map((r) => ({ title: r.title, function: r.mood, plan: p.name })));
  /** bis zu drei andere Stimmungen, die dieses Lied schon einmal hatte */
  function pastMoods(title, cur) {
    const t = normT(title); if (!t) return [];
    const seen = new Set([cur]), out = [];
    for (const h of [...moods.map((m) => ({ ...m, plan: 'gemerkt' })), ...history()]) {
      if (normT(h.title) !== t || seen.has(h.function) || !fns.some((f) => f.id === h.function)) continue;
      seen.add(h.function); out.push(h); if (out.length >= 3) break;
    }
    return out;
  }
  function renderSongs() {
    const titles = new Map();
    for (const h of [...moods, ...history()]) { const k = normT(h.title); if (k && !titles.has(k)) titles.set(k, h.title); }
    pbox.querySelector('#plSongs').innerHTML = [...titles.values()].slice(0, 400).map((t) => `<option value="${esc(t)}"></option>`).join('');
  }
  function renderRows() {
    pq('rows').innerHTML = rows.map((r, i) => {
      const past = pastMoods(r.title, r.mood);
      return `<tr data-i="${i}" class="${r.mood === null ? 'skip' : ''}"><td>${i + 1}</td>
      <td data-l="Titel"><input data-t value="${esc(r.title)}" maxlength="200" list="plSongs" aria-label="Titel ${i + 1}"></td>
      <td data-l="Art"><select data-ty aria-label="Art ${i + 1}"><option value="song" ${r.type === 'song' ? 'selected' : ''}>Lied</option><option value="item" ${r.type !== 'song' ? 'selected' : ''}>Programmpunkt</option></select></td>
      <td data-l="Stimmung"><select data-m aria-label="Stimmung ${i + 1}">${fnOpts(r.mood, '— kein Lichtwechsel (überspringen) —')}</select>
        ${past.length ? `<span class="plhist">früher: ${past.map((h) => `<button type="button" data-hist="${h.function}" title="${esc(h.plan || '')}">${esc(fns.find((f) => f.id === h.function)?.name || '')}</button>`).join('')}</span>` : ''}</td>
      <td class="mv"><button type="button" data-cap title="Licht, wie es gerade ist, als neue Szene für diesen Punkt speichern (heißt wie der Titel)" aria-label="Licht jetzt als Szene für ${esc(r.title || 'diesen Punkt')}">📷</button><button type="button" data-mv="-1" aria-label="nach oben">▲</button><button type="button" data-mv="1" aria-label="nach unten">▼</button><button type="button" data-rm aria-label="entfernen">✕</button></td></tr>`;
    }).join('') || '<tr><td colspan="5" class="muted">Noch nichts – links eine Liste einfügen, „＋ Lied / Punkt“ oder aus ChurchTools holen.</td></tr>';
  }
  function renderPlans() {
    const sorted = [...plans].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    pq('plans').innerHTML = sorted.length ? sorted.map((p) => `<option value="${esc(p.id)}" ${p.id === openPlan ? 'selected' : ''}>${esc(p.name)} · ${new Date(p.date).toLocaleDateString('de-DE')} · ${(p.rows || []).length} Punkte</option>`).join('')
      : '<option value="">(noch keine – „✓ Ablauf erstellen“ speichert den Plan)</option>';
    for (const k of ['popen', 'pcopy', 'pdel']) pq(k).disabled = !sorted.length;
    const op = plans.find((p) => p.id === openPlan);
    pq('pstate').hidden = !op;
    pq('pstate').textContent = op ? `Geöffnet: „${op.name}“ – „Ablauf aktualisieren“ ändert diesen Ablauf.` : '';
    pq('create').textContent = op ? '✓ Ablauf aktualisieren' : '✓ Ablauf erstellen';
    pq('asnew').hidden = !op;
  }
  const suggest = (it) => suggestMood(it.title, it.type, moods, fns, pq('def').value, history());
  function take(items) {
    rows = items.map((it) => ({ ...it, mood: suggest(it) }));
    renderRows();
  }
  const rowsText = () => rows.map((r) => r.title.trim()).filter(Boolean).join('\n');
  function openFrom(p, asCopy) {
    rows = (p.rows || []).map((r) => ({ title: r.title, type: r.type || 'song', mood: fns.some((f) => f.id === r.mood) ? r.mood : (r.mood === null ? null : suggest(r)) }));
    pq('list').value = p.text || rowsText();
    if (p.fade !== undefined) pq('fade').value = p.fade;
    openPlan = asCopy ? null : p.id;
    pq('name').value = asCopy ? 'Gottesdienst ' + new Date().toLocaleDateString('de-DE') : p.name;
    renderRows(); renderPlans();
  }
  async function loadPlanner() {
    fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
    moods = await extra(api, 'songMoods', []);
    plans = await extra(api, 'servicePlans', []);
    if (!Array.isArray(plans)) plans = [];
    if (transient && !plans.some((p) => p.id === transient.id)) plans.push(transient);
    const keep = pq('def').value;
    pq('def').innerHTML = fnOpts(keep === '' ? null : Number(keep), '— keine —');
    if (!pq('name').value) pq('name').value = 'Gottesdienst ' + new Date().toLocaleDateString('de-DE');
    renderSongs(); renderRows(); renderPlans();
    try { const s = await api.call('planner.churchtools.settings.get'); pq('cturl').value = s.url || ''; pq('ctcfg').open = !s.url || !s.hasToken; pq('cttoken').placeholder = s.hasToken ? '(gespeichert – nur zum Ändern ausfüllen)' : 'Login-Token einfügen'; } catch { /* Rolle */ }
  }
  /** aus dem Bereich „Ablauf“: diesen Ablauf im Planer öffnen (gespeicherter Plan, sonst aus den Schritten) */
  async function openChaser(id) {
    await loadPlanner();
    const p = plans.filter((x) => x.chaser === id).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    const done = () => window.dispatchEvent(new CustomEvent('ldc:planner-opened', { detail: id }));   // fertig (für Tests und andere Teile)
    if (p) { openFrom(p, false); done(); return; }
    const c = await api.call('cue.get', { id });
    const known = new Set(fns.map((f) => f.id));
    const plan = { id: 'pl' + Date.now().toString(36), name: c.name, chaser: id, date: new Date().toISOString(),
      fade: Math.round(((c.steps[0]?.fadeIn) || 0) / 100) / 10,
      rows: c.steps.map((s) => ({ title: s.note || s.name, type: parseList(s.note || s.name)[0]?.type || 'song', mood: known.has(s.function) ? s.function : null })) };
    transient = plan; plans.push(plan);
    openFrom(plan, false);
    done();
  }
  window.addEventListener('ldc:planner-open', (e) => { openChaser(Number(e.detail)).catch((err) => banner(err.message, 'bad')); });

  pbox.addEventListener('input', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    if (e.target.matches('[data-t]')) rows[Number(tr.dataset.i)].title = e.target.value;
  });
  pbox.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const r = rows[Number(tr.dataset.i)];
    if (e.target.matches('[data-m]')) { r.mood = e.target.value === '' ? null : Number(e.target.value); tr.classList.toggle('skip', r.mood === null); renderRows(); }
    if (e.target.matches('[data-ty]')) r.type = e.target.value;
    // Titel fertig eingegeben (auch aus der Vorschlagsliste): Stimmung vorschlagen, solange noch keine gewählt ist
    if (e.target.matches('[data-t]')) { if (r.mood === null || r.auto) { r.mood = suggest(r); r.auto = true; } renderRows(); }
  });
  pbox.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const tr = b.closest('tr[data-i]');
    if (tr) {
      const i = Number(tr.dataset.i);
      if (b.dataset.hist) { rows[i].mood = Number(b.dataset.hist); rows[i].auto = false; }
      if (b.hasAttribute('data-cap')) {   // Licht jetzt als Szene für dieses Lied (Name = Titel, bei Bedarf „(2)“ …)
        const base = (rows[i].title || '').trim() || `Punkt ${i + 1}`;
        const taken = new Set((await api.call('function.list')).map((f) => f.name));
        let name = base.slice(0, 60); for (let n = 2; taken.has(name); n++) name = `${base.slice(0, 54)} (${n})`;
        try {
          const sc = await api.call('scene.create', { name, capture: {} });
          if (!sc.values?.length) banner('Gerade leuchtet nichts – die Szene ist leer. Erst das Licht einstellen.', 'bad');
          else { banner(`Szene „${sc.name}“ aus dem aktuellen Licht angelegt und zugeordnet.`); setTimeout(() => banner(''), 3000); }
          fns = (await api.call('function.list')).filter((f) => MOOD_TYPES.includes(f.type));
          pq('def').innerHTML = fnOpts(pq('def').value === '' ? null : Number(pq('def').value), '— keine —');
          rows[i].mood = sc.id; rows[i].auto = false;
        } catch (err) { banner(err.message, 'bad'); }
      }
      if (b.dataset.mv) { const j = i + Number(b.dataset.mv); if (j >= 0 && j < rows.length) [rows[i], rows[j]] = [rows[j], rows[i]]; }
      if (b.hasAttribute('data-rm')) rows.splice(i, 1);
      renderRows(); return;
    }
    try {
      if (b.matches('[data-fromtext]')) take(parseList(pq('list').value));
      if (b.matches('[data-totext]')) {
        pq('list').value = rowsText();
        pq('list').select();
        try { await navigator.clipboard.writeText(pq('list').value); banner('Als Text kopiert.'); } catch { banner('Text steht links – markiert zum Kopieren.'); }
        setTimeout(() => banner(''), 2500);
      }
      if (b.matches('[data-add]')) {
        rows.push({ title: '', type: 'song', mood: null, auto: true }); renderRows();
        pq('rows').querySelector('tr:last-child [data-t]')?.focus();
      }
      if (b.matches('[data-pnew]')) { rows = []; openPlan = null; pq('list').value = ''; pq('name').value = 'Gottesdienst ' + new Date().toLocaleDateString('de-DE'); renderRows(); renderPlans(); }
      const sel = plans.find((p) => p.id === pq('plans').value);
      if (b.matches('[data-popen]') && sel) openFrom(sel, false);
      if (b.matches('[data-pcopy]') && sel) openFrom(sel, true);
      if (b.matches('[data-pdel]') && sel && confirm(`Plan „${sel.name}“ vergessen? Der Ablauf selbst bleibt erhalten.`)) {
        plans = plans.filter((p) => p !== sel); if (openPlan === sel.id) openPlan = null;
        await api.call('project.extra.set', { key: 'servicePlans', value: plans }); renderPlans(); renderSongs();
      }
      if (b.matches('[data-ctsave]')) {
        const p = { url: pq('cturl').value.trim() }; if (pq('cttoken').value) p.token = pq('cttoken').value;
        const r = await api.call('planner.churchtools.settings.set', p); pq('cttoken').value = '';
        banner(r.hasToken ? 'ChurchTools gespeichert.' : 'Adresse gespeichert – es fehlt noch der Login-Token.'); setTimeout(() => banner(''), 3000);
      }
      if (b.matches('[data-ctload]')) {
        b.disabled = true;
        const ev = await api.call('planner.churchtools.events').finally(() => { b.disabled = false; });
        pq('ctevent').innerHTML = ev.map((x) => `<option value="${x.id}">${esc(new Date(x.start).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))} – ${esc(x.name)}</option>`).join('')
          || '<option value="">(keine Termine in den nächsten Wochen)</option>';
      }
      if (b.matches('[data-ctagenda]')) {
        const id = Number(pq('ctevent').value); if (!pq('ctevent').value) { banner('Erst „Termine laden“ und einen Gottesdienst wählen.', 'bad'); return; }
        const items = await api.call('planner.churchtools.agenda', { event: id });
        if (!items.length) { banner('Dieser Termin hat (noch) keinen Ablauf in ChurchTools.', 'bad'); return; }
        take(items.filter((x) => x.type !== 'header'));
        const opt = pq('ctevent').selectedOptions[0]?.textContent || '';
        pq('name').value = ('Gottesdienst ' + opt.split(' – ')[0]).slice(0, 60);
      }
      if (b.matches('[data-create]')) await saveChaser(false);
      if (b.matches('[data-asnew]')) await saveChaser(true);
    } catch (err) { banner(err.message, 'bad'); }
  });
  async function saveChaser(asNew) {
    const used = rows.filter((r) => r.mood !== null && r.title.trim());
    if (!used.length) { banner('Keinem Punkt ist eine Stimmung zugeordnet.', 'bad'); return; }
    const fadeS = Math.max(0, Number(pq('fade').value) || 0), fade = fadeS * 1000;
    const name = pq('name').value.trim() || 'Gottesdienst';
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
      text: pq('list').value.slice(0, 20000), rows: rows.filter((r) => r.title.trim()).map((r) => ({ title: r.title.trim(), type: r.type, mood: r.mood })) };
    plans = [...plans.filter((p) => p.id !== plan.id), plan].slice(-200);
    openPlan = plan.id;
    // Zuordnung Lied → Stimmung merken (für das nächste Mal und die Kopplung an die Präsentation)
    const next = moods.filter((m) => !used.some((r) => r.type === 'song' && normT(r.title) === normT(m.title)));
    for (const r of used) if (r.type === 'song') next.push({ title: r.title.trim(), function: r.mood });
    moods = next.slice(-500);
    await api.call('project.extra.set', { key: 'songMoods', value: moods });
    await api.call('project.extra.set', { key: 'servicePlans', value: plans });
    renderPlans(); renderSongs();
    banner(`Ablauf „${plan.name}“ mit ${used.length} Schritten ${op ? 'aktualisiert' : 'angelegt'} – im Bereich „Ablauf“ bedienen.`); setTimeout(() => banner(''), 4000);
    window.dispatchEvent(new CustomEvent('ldc:cue-select', { detail: c.id }));
    document.querySelector('#areas button[data-area="cue"]')?.click();
  }

  // ---------------------------------------------------------------- Präsentation
  const xbox = document.querySelector('#setupPresent');
  xbox.innerHTML = `<label class="bigsw"><input type="checkbox" data-c="enabled"> Licht folgt der Präsentation</label>
    <div class="row"><label>Programm <select data-c="source"><option value="openlp">OpenLP</option><option value="propresenter">ProPresenter 7 (ab 7.9)</option>
      <option value="http">anderes Programm über das Netzwerk (z. B. SongBeamer, Companion, Skript)</option></select></label>
      <label data-hostrow>Rechner (IP) <input data-c="host" placeholder="192.168.1.20" class="mid"></label><label data-hostrow>Port <input data-c="port" type="number" min="1" max="65535" class="port"></label></div>
    <p class="small muted" data-srchint></p>
    <div class="pstate" data-state>…</div>
    <div class="row"><label><input type="checkbox" data-c="songMoods"> Liedwechsel → Stimmung aus „Lied → Stimmung“</label>
      <label>Übergang (s) <input data-c="fade" type="number" min="0" max="60" step="0.5" class="tiny"></label></div>
    <div class="row"><label>Jede neue Folie: <select data-c="slideCue"></select></label></div>
    <h4>Regeln <small class="muted">– wenn der Liedtitel oder die Folie einen Text enthält</small></h4>
    <table class="fxtable"><tbody data-rules></tbody></table><button type="button" data-addrule>＋ Regel</button>
    <h4>Lied → Stimmung <small class="muted">– füllt auch der Planer</small></h4>
    <table class="fxtable"><tbody data-moods></tbody></table><button type="button" data-addmood>＋ Lied</button>
    <h4>Ausprobieren</h4>
    <div class="row"><input data-tsong placeholder="Liedtitel" class="mid"><input data-tslide placeholder="Folientext" class="mid"><button type="button" data-try>▶ so tun, als käme das von der Präsentation</button></div>`;
  const xq = (k) => xbox.querySelector(`[data-${k}]`);
  let cfg = {}, saveT = null;
  const defaults = { enabled: false, source: 'openlp', host: '', port: 4316, songMoods: true, fade: 2, slideCue: null, rules: [] };
  function hint() {
    const s = cfg.source;
    xbox.querySelectorAll('[data-hostrow]').forEach((el) => { el.style.display = s === 'http' ? 'none' : ''; });
    if (s === 'openlp') xq('srchint').textContent = 'In OpenLP unter Einstellungen › Fernsteuerung den Netzwerkzugriff einschalten (Port 4316). Lied = Titel des Liveelements, Folie = gewählte Folie.';
    else if (s === 'propresenter') xq('srchint').textContent = 'In ProPresenter unter Einstellungen › Netzwerk „Netzwerk aktivieren“ und den dort angezeigten Port eintragen. Lied = aktive Präsentation, Folie = Text der aktuellen Folie.';
    else api.call('presentation.key.get').then((k) => {
      const url = `${location.protocol}//${location.host}${k.path}?key=${k.key}&song=TITEL&slide=TEXT`;
      xq('srchint').innerHTML = `Das Programm ruft bei jedem Wechsel diese Adresse auf (Titel und Text URL-kodiert; „song“ kann fehlen):<br><code class="sel">${esc(url)}</code><br>
        Alternativ über OSC oder MIDI: unter DMX &amp; Eingänge › Tasten &amp; Regler eine Nachricht anlernen und auf eine Szene oder „Ablauf weiter“ legen.`;
    }).catch(() => { xq('srchint').textContent = 'Die Adresse mit Schlüssel sieht nur ein Techniker.'; });
  }
  function renderPresent() {
    for (const el of xbox.querySelectorAll('[data-c]')) {
      const k = el.dataset.c, v = cfg[k];
      if (el.type === 'checkbox') el.checked = !!v;
      else if (k === 'slideCue') el.innerHTML = '<option value="">nichts (nur Lied und Regeln)</option>' + fns.filter((f) => f.type === 'Chaser' || f.type === 'Sequence')
        .map((f) => `<option value="${f.id}" ${f.id === v ? 'selected' : ''}>„${esc(f.name)}“ weiter</option>`).join('');
      else el.value = v ?? '';
    }
    xq('rules').innerHTML = (cfg.rules || []).map((r, i) => `<tr data-r="${i}"><td><select data-rk="when"><option value="song" ${r.when === 'song' ? 'selected' : ''}>Liedtitel</option><option value="slide" ${r.when !== 'song' ? 'selected' : ''}>Folie</option></select></td>
      <td>enthält <input data-rk="text" value="${esc(r.text || '')}" maxlength="80" placeholder="z. B. Segen"></td>
      <td><select data-rk="action"><option value="start" ${r.action === 'start' ? 'selected' : ''}>starten</option><option value="stop" ${r.action === 'stop' ? 'selected' : ''}>stoppen</option><option value="cue" ${r.action === 'cue' ? 'selected' : ''}>Ablauf weiter</option></select></td>
      <td><select data-rk="function">${fns.map((f) => `<option value="${f.id}" ${f.id === r.function ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></td><td><button type="button" data-rmrule>✕</button></td></tr>`).join('')
      || '<tr><td class="muted">Keine Regeln.</td></tr>';
    xq('moods').innerHTML = moods.map((m, i) => `<tr data-mo="${i}"><td><input data-mk="title" value="${esc(m.title)}" maxlength="200"></td>
      <td><select data-mk="function">${fns.map((f) => `<option value="${f.id}" ${f.id === m.function ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></td><td><button type="button" data-rmmood>✕</button></td></tr>`).join('')
      || '<tr><td class="muted">Noch keine – im Planer einen Ablauf erstellen oder „＋ Lied“.</td></tr>';
    hint();
  }
  function showState(s) {
    if (!s) return;
    const on = cfg.enabled;
    xq('state').className = 'pstate ' + (on ? (s.connected ? 'ok' : 'bad') : 'off');
    const info = `${s.song ? ` · Lied „${esc(s.song)}“` : ''}${s.slide ? ` · Folie „${esc(s.slide.slice(0, 60))}“` : ''}${s.mood ? ` · Stimmung „${esc(s.mood)}“` : ''}`;
    xq('state').innerHTML = !on ? 'Aus.' + (info ? ` <span class="muted">(zuletzt${info})</span>` : '')
      : s.connected ? `● verbunden${info}` : `○ ${esc(s.error || (cfg.source === 'http' ? 'wartet auf das Programm …' : 'noch keine Verbindung'))}${info ? ` · zuletzt${info}` : ''}`;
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
