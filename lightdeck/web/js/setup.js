// LightDeck Console – Bereich „Einrichten“ (ab Techniker): Geräte (Patch) und Szenen.
// Neue Datei für LightDeck Console (Apache-2.0). API: library.search/modes, fixture.list/add/update/remove, scene.*.
import { mountScenes } from './scenes.js';
import { mountMatrix } from './matrix.js';
import { mountEfx, mountCollections } from './efx.js';
import { mountFixtureDef } from './fixturedef.js';
import { mountDeviceTypes } from './devicetypes.js';
import { mountPalettes } from './palettes.js';
import { openPrint } from './print.js';
import { mountSchedules } from './schedules.js';
import { mountFunctions, EDITOR_OF } from './functions.js';
import { mountDmxTest } from './dmxtest.js';
import { mountInputs } from './inputs.js';
import { mountShows } from './shows.js';
import { mountScripts } from './scripts.js';
import { mountChasers } from './chasers.js';
import { mountService } from './service.js';
import { mountMedia } from './media.js';
import { mountGroupGrid } from './groupgrid.js';
import { mountPatchGrid } from './patchgrid.js';
import { mountVoiceFx } from './voicefx.js';

/** nächste freie Startadresse in einem Universe, in die `channels` Kanäle passen (1-basiert), sonst null */
export function nextFreeAddress(fixtures, universe, channels, quantity = 1, gap = 0) {
  const used = new Uint8Array(513);
  for (const f of fixtures) if (f.universe === universe) for (let i = 0; i < Math.max(1, f.channels); i++) if (f.address + i <= 512) used[f.address + i] = 1;
  const need = quantity * channels + (quantity - 1) * gap;
  for (let a = 1; a + need - 1 <= 512; a++) {
    let free = true;
    for (let q = 0; q < quantity && free; q++) {
      const start = a + q * (channels + gap);
      for (let i = 0; i < channels; i++) if (used[start + i]) { free = false; break; }
    }
    if (free) return a;
  }
  return null;
}

/** Geräte, deren Kanäle sich überschneiden (IDs) */
export function conflictIds(fixtures) {
  const ids = new Set();
  for (const a of fixtures) for (const b of fixtures) {
    if (a.id >= b.id || a.universe !== b.universe) continue;
    if (a.address < b.address + Math.max(1, b.channels) && b.address < a.address + Math.max(1, a.channels)) { ids.add(a.id); ids.add(b.id); }
  }
  return ids;
}

/**
 * @param {{api, st, $, esc, banner, askLogin, canSetup, reload}} ctx
 */
export function mountSetup(ctx) {
  const { api, st, $, esc, banner } = ctx;
  let fixtures = [];      // aus fixture.list (QLC+-IDs, 1-basierte Adressen, rev)
  let universes = 1;
  let sub = 'patch';
  const scenes = mountScenes(ctx);
  const matrix = mountMatrix(ctx);
  const efx = mountEfx(ctx), coll = mountCollections(ctx), pal = mountPalettes(ctx), sched = mountSchedules(ctx);
  const dmx = mountDmxTest(ctx);
  const inputs = mountInputs(ctx);
  const shows = mountShows(ctx);
  const scripts = mountScripts(ctx);
  const chasers = mountChasers(ctx, 'Chaser', $('#setupChaser'));
  const seqs = mountChasers(ctx, 'Sequence', $('#setupSeq'));
  const service = mountService(ctx);
  const media = mountMedia(ctx);
  // eine Funktion im passenden Editor öffnen (aus „Alle Funktionen“ und aus dem Kontextmenü im Bereich „Bedienen“)
  function openEditor(type, id) {
    const target = EDITOR_OF[type];
    document.querySelector('#areas button[data-area="setup"]')?.click();
    if (!target) { showSub('fn'); return; }
    ({ scenes, matrix, efx, coll, show: shows, script: scripts, chaser: chasers, seq: seqs })[target]?.select(id);
    showSub(target);
  }
  const fnAll = mountFunctions(ctx, openEditor);

  const pgrid = mountPatchGrid(ctx, $('#patchGrid'), { reload: () => load() });
  const hours = ctx.health?.mountHours($('#fxHours'));
  async function load() {
    try {
      const [list, info] = await Promise.all([api.call('fixture.list'), api.call('project.info')]);
      fixtures = list; universes = Math.max(1, info.universes || 1);
      render();
      hours?.refresh();
      const before = modeCache.size;
      await loadModes();
      if (modeCache.size !== before) render();
    } catch (e) { if (e.code !== 'closed' && e.code !== 'forbidden') banner('Geräte: ' + e.message, 'bad'); }
  }

  // Modi je Gerätetyp (library.modes), für die Auswahl in der Tabelle
  const modeCache = new Map();
  const modeKey = (f) => f.manufacturer + '|' + f.model;
  async function loadModes() {
    const missing = [...new Set(fixtures.map(modeKey))].filter((k) => !modeCache.has(k));
    await Promise.all(missing.map(async (k) => {
      const [manufacturer, model] = k.split('|');
      modeCache.set(k, await api.call('library.modes', { manufacturer, model }).then((m) => m.modes).catch(() => []));
    }));
  }
  function modeCell(f) {
    const modes = modeCache.get(modeKey(f)) || [];
    if (modes.length < 2) return f.mode ? ' · ' + esc(f.mode) : '';
    return ` <select class="mode" aria-label="Modus">${modes.map((m) => `<option value="${esc(m.name)}" ${m.name === f.mode ? 'selected' : ''}>${esc(m.name)} (${m.channels})</option>`).join('')}</select>`;
  }

  function render() {
    const conflicts = conflictIds(fixtures);
    const used = [...new Set(fixtures.map((f) => f.universe))].sort((a, b) => a - b);
    const shown = used.length ? used : [1];
    $('#patchPlan').innerHTML = shown.map((u) => `<div class="uni"><span>Universe ${u}<br>${fixtures.filter((f) => f.universe === u).reduce((n, f) => n + f.channels, 0)}/512</span><div class="bar">${
      fixtures.filter((f) => f.universe === u).map((f) => `<span class="seg ${conflicts.has(f.id) ? 'conflict' : ''}" title="${esc(f.name)}: ${f.address}–${f.address + f.channels - 1}"
        style="left:${((f.address - 1) / 512) * 100}%;width:${(Math.max(1, f.channels) / 512) * 100}%">${esc(f.name)}</span>`).join('')}</div></div>`).join('');
    for (const id of [...marked]) if (!fixtures.some((f) => f.id === id)) marked.delete(id);
    $('#fxRows').innerHTML = fixtures.slice().sort((a, b) => a.universe - b.universe || a.address - b.address).map((f) => `<tr data-id="${f.id}" class="${conflicts.has(f.id) ? 'conflict' : ''} ${marked.has(f.id) ? 'marked' : ''}">
      <td class="fxmk"><input type="checkbox" class="mk" ${marked.has(f.id) ? 'checked' : ''} aria-label="${esc(f.name)} markieren"></td>
      <td><input class="name" value="${esc(f.name)}" aria-label="Name"></td>
      <td class="dev">${esc(f.manufacturer)} ${esc(f.model)}${modeCell(f)}</td>
      <td>${universes > 1 || f.universe > universes ? `<select class="uni" aria-label="Universe">${Array.from({ length: Math.max(universes, f.universe) }, (_, i) => `<option value="${i + 1}" ${i + 1 === f.universe ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>` : f.universe}</td>
      <td><input class="addr" type="number" min="1" max="512" value="${f.address}" aria-label="Adresse"></td>
      <td>${f.channels}</td>
      <td class="nowrap"><div class="fxacts"><button data-ident="${f.id}" title="Lampe blinken lassen, um sie im Raum zu finden">💡</button><button data-chan="${f.id}" title="Kanal-Eigenschaften: Überblenden, HTP/LTP, Kennlinie">⚙</button><button data-repl="${f.id}" data-role="technician" title="Gerät ersetzen: anderer Gerätetyp, Szenen werden umgerechnet">⇄</button><button data-type="${f.id}" data-role="technician" title="Gerätetyp ansehen/ändern (Modi und Kanäle)">✎</button>${f.replaced ? `<button data-replundo="${f.id}" data-role="technician" title="Ersetzen rückgängig machen (alter Gerätetyp, alte Szenenwerte)">↶</button>` : ''}<button data-del="${f.id}" title="Gerät löschen"><span class="lbl">Löschen</span><span class="ico">✕</span></button></div></td></tr>`).join('')
      || '<tr><td colspan="7" class="muted">Noch keine Geräte. Mit „＋ Gerät hinzufügen“ aus der Bibliothek wählen.</td></tr>';
    renderMarks();
    document.querySelector('#setupPatch .fxtable')?.classList.toggle('multiuni', fixtures.some((f) => f.universe > 1));   /* Spalte nur, wenn Lampen außerhalb von Universe 1 */
    pgrid.set(fixtures, universes);
    $('#fxInfo').textContent = `${fixtures.length} Geräte${conflicts.size ? ` · ${conflicts.size} mit Adresskonflikt` : ''}`;
  }

  // ---------------------------------------------------------------- Tabelle: Name/Adresse ändern, löschen
  $('#fxRows').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const f = fixtures.find((x) => x.id === Number(tr.dataset.id)); if (!f) return;
    const params = { id: f.id, rev: f.rev };
    if (e.target.classList.contains('name')) params.name = e.target.value.trim();
    if (e.target.classList.contains('addr')) params.address = Number(e.target.value);
    if (e.target.classList.contains('uni')) {
      params.universe = Number(e.target.value);
      const a = nextFreeAddress(fixtures.filter((x) => x.id !== f.id), params.universe, f.channels);
      if (a) params.address = a;
    }
    if (e.target.classList.contains('mode')) {
      params.mode = e.target.value;
      if (!confirm(`„${f.name}“ auf den Modus „${params.mode}“ umstellen? Werte für Kanäle, die es dann nicht mehr gibt, werden aus den Szenen entfernt. Das lässt sich nicht rückgängig machen.`)) { load(); return; }
    }
    try {
      await api.call('fixture.update', params);
    } catch (err) {
      if (err.code === 'conflict' && confirm(`${err.message}:\n${(err.data?.conflicts || []).map((c) => `„${c.name}“ (${c.address})`).join(', ')}\nTrotzdem ändern?`)) {
        try { await api.call('fixture.update', { ...params, rev: undefined, force: true }); } catch (e2) { banner(e2.message, 'bad'); }
      } else banner(err.message, 'bad');
    }
    load();
  });
  // Kanal-Eigenschaften einer Lampe (fixture.channels.get/set) – jede Änderung gilt sofort
  let chFx = null;
  async function openChannels(id) {
    try {
      const r = await api.call('fixture.channels.get', { id }); chFx = r;
      const f = fixtures.find((x) => x.id === id);
      $('#chTitle').textContent = `Kanäle – ${f?.name || ''}`;
      const can = api.can('technician') ? '' : 'disabled';
      $('#chRows').innerHTML = r.channels.map((c) => `<tr data-i="${c.index}"><td>${c.index + 1}</td><td>${esc(c.name)}</td>
        <td><input type="checkbox" data-k="canFade" ${c.canFade ? 'checked' : ''} ${can} aria-label="Überblenden"></td>
        <td><select data-k="precedence" ${can} aria-label="Vorrang"><option value="auto">automatisch (${c.defaultPrecedence.toUpperCase()})</option>
          ${c.intensity ? `<option value="ltp" ${c.precedence === 'ltp' ? 'selected' : ''}>LTP</option>` : `<option value="htp" ${c.precedence === 'htp' ? 'selected' : ''}>HTP</option>`}</select></td>
        <td><select data-k="modifier" ${can} aria-label="Kennlinie"><option value="">–</option>${r.modifiers.map((m) => `<option ${c.modifier === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></td></tr>`).join('');
      if (!$('#dlgChan').open) $('#dlgChan').showModal();
    } catch (err) { banner(err.message, 'bad'); }
  }
  $('#chRows').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-i]'); const k = e.target.dataset.k; if (!tr || !k || !chFx) return;
    const v = k === 'canFade' ? e.target.checked : e.target.value;
    try { chFx = await api.call('fixture.channels.set', { id: chFx.id, channels: [{ index: Number(tr.dataset.i), [k]: v }] }); }
    catch (err) { banner(err.message, 'bad'); openChannels(chFx.id); }
  });
  $('#fxRows').addEventListener('click', async (e) => {
    const ident = e.target.closest('button[data-ident]')?.dataset.ident;
    if (ident !== undefined) { api.call('fixture.identify', { id: Number(ident) }).catch((err) => banner(err.message, 'bad')); return; }
    const chan = e.target.closest('button[data-chan]')?.dataset.chan;
    if (chan !== undefined) { openChannels(Number(chan)); return; }
    const ty = e.target.closest('button[data-type]')?.dataset.type;
    if (ty !== undefined) { const f = fixtures.find((x) => x.id === Number(ty)); if (f) { showSub('types'); types.select(f.manufacturer, f.model); } return; }
    const repl = e.target.closest('button[data-repl]')?.dataset.repl;
    if (repl !== undefined) { openReplace(fixtures.find((x) => x.id === Number(repl))); return; }
    const ru = e.target.closest('button[data-replundo]')?.dataset.replundo;
    if (ru !== undefined) {
      const f = fixtures.find((x) => x.id === Number(ru));
      if (!confirm(`„${f?.name}“ wieder zum alten Gerätetyp machen? Die Szenenwerte von vor dem Ersetzen kommen zurück.`)) return;
      try { await api.call('fixture.replace.undo', { id: Number(ru) }); banner(`„${f?.name}“: Ersetzen rückgängig gemacht.`); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
      load(); return;
    }
    const id = e.target.closest('button[data-del]')?.dataset.del; if (id === undefined) return;
    const f = fixtures.find((x) => x.id === Number(id));
    if (!confirm(`Gerät „${f?.name}“ löschen? Seine Werte in Szenen werden mit entfernt (Rückgängig über ☰).`)) return;
    try { await api.call('fixture.remove', { id: Number(id) }); } catch (err) { banner(err.message, 'bad'); }
    load();
  });

  // ---------------------------------------------------------------- Mehrere Lampen markieren (z. B. gemeinsam ersetzen)
  const marked = new Set();
  function renderMarks() {
    $('#fxSelBar').hidden = !marked.size;
    $('#fxSelN').textContent = `${marked.size} markiert:`;
    $('#fxMarkAll').checked = !!fixtures.length && fixtures.every((f) => marked.has(f.id));
    for (const tr of document.querySelectorAll('#fxRows tr[data-id]')) tr.classList.toggle('marked', marked.has(Number(tr.dataset.id)));
  }
  $('#fxRows').addEventListener('change', (e) => {
    if (!e.target.classList.contains('mk')) return;
    const id = Number(e.target.closest('tr').dataset.id);
    if (e.target.checked) marked.add(id); else marked.delete(id);
    renderMarks();
  }, true);
  $('#fxMarkAll').addEventListener('change', (e) => { marked.clear(); if (e.target.checked) fixtures.forEach((f) => marked.add(f.id)); render(); });
  $('#fxSelNone').onclick = () => { marked.clear(); render(); };
  $('#fxSelAll').onclick = () => {   // zu den markierten alle gleichen (Typ und Modus) dazunehmen
    const kinds = new Set(fixtures.filter((f) => marked.has(f.id)).map((f) => `${f.manufacturer}|${f.model}|${f.mode}`));
    fixtures.forEach((f) => { if (kinds.has(`${f.manufacturer}|${f.model}|${f.mode}`)) marked.add(f.id); });
    render();
  };
  $('#fxSelRepl').onclick = () => {
    const list = fixtures.filter((f) => marked.has(f.id)).sort((a, b) => a.universe - b.universe || a.address - b.address);
    if (list.length) openReplace(list[0], list.slice(1).map((f) => f.id));
  };

  // ---------------------------------------------------------------- Gerät ersetzen (fixture.replace): anderer Gerätetyp, Szenen umgerechnet
  let repl = null;   // { fx, chosen, report, seq }
  function openReplace(f, others) {
    if (!f) return;
    repl = { fx: f, chosen: null, report: null, seq: 0, mapping: undefined, others: new Set() };
    // weitere Lampen: gleicher Typ und Modus vorgewählt (z. B. 13 × „Generic“ auf einmal zum richtigen Modell)
    const same = (x) => x.id !== f.id && x.manufacturer === f.manufacturer && x.model === f.model && x.mode === f.mode && x.channels === f.channels;
    if (others) others.forEach((id) => repl.others.add(id)); else fixtures.filter(same).forEach((x) => repl.others.add(x.id));   /* markierte bzw. gleiche */
    renderMulti();
    $('#frMultiBox').open = repl.others.size > 0;
    $('#frTitle').textContent = `Gerät ersetzen – ${f.name}`;
    $('#frFrom').textContent = `Bisher: ${f.manufacturer} ${f.model}${f.mode ? ' · ' + f.mode : ''} (${f.channels} Kanäle), Universe ${f.universe}, Adresse ${f.address}.`;
    $('#frSearch').value = ''; $('#frHits').innerHTML = ''; $('#frChosen').textContent = 'Noch kein neues Gerät gewählt.';
    $('#frMode').innerHTML = ''; $('#frChWrap').hidden = true; $('#frPreview').innerHTML = ''; $('#frOk').disabled = true;
    $('#dlgFxRepl').showModal(); $('#frSearch').focus();
    replSearch('');
  }
  function renderMulti() {
    if (!repl) return;
    const f = repl.fx;
    // gleiche Lampen (gleicher Typ/Modus) zuerst, dann nach Adresse
    const sameType = (x) => x.manufacturer === f.manufacturer && x.model === f.model && x.mode === f.mode;
    const list = fixtures.filter((x) => x.id !== f.id).sort((a, b) => (sameType(b) - sameType(a)) || a.universe - b.universe || a.address - b.address);
    $('#frMulti').innerHTML = list.map((x) => `<label class="chk"><input type="checkbox" value="${x.id}" ${repl.others.has(x.id) ? 'checked' : ''}>
      <span>${esc(x.name)} <small class="muted">${esc(x.manufacturer)} ${esc(x.model)}${x.mode ? ' · ' + esc(x.mode) : ''} · U${x.universe} · ${x.address}</small></span></label>`).join('')
      || '<p class="muted small">Keine weiteren Lampen.</p>';
    $('#frMultiSum').textContent = repl.others.size ? `Weitere Lampen mit ersetzen: ${repl.others.size} gewählt` : 'Weitere Lampen mit ersetzen';
    $('#frTitle').textContent = repl.others.size ? `Gerät ersetzen – ${f.name} und ${repl.others.size} weitere` : `Gerät ersetzen – ${f.name}`;
  }
  $('#frMulti').addEventListener('change', (e) => {
    if (!repl || !e.target.matches('input[type="checkbox"]')) return;
    const id = Number(e.target.value);
    if (e.target.checked) repl.others.add(id); else repl.others.delete(id);
    renderMulti(); replPreview();
  });
  $('#frSame').onclick = () => {
    if (!repl) return;
    const f = repl.fx;
    fixtures.filter((x) => x.id !== f.id && x.manufacturer === f.manufacturer && x.model === f.model && x.mode === f.mode && x.channels === f.channels).forEach((x) => repl.others.add(x.id));
    renderMulti(); replPreview();
  };
  $('#frNone').onclick = () => { if (!repl) return; repl.others.clear(); renderMulti(); replPreview(); };
  async function replSearch(q) {
    try {
      const r = await api.call('library.search', { q, limit: 60 });
      const generic = 'generic dimmer'.includes(q.toLowerCase().trim()) ? '<button type="button" data-generic="1"><b>Generic Dimmer</b> <small>einfache Dimmer, Kanalzahl frei</small></button>' : '';
      $('#frHits').innerHTML = generic + r.items.map((i, n) => `<button type="button" data-hit="${n}"><b>${esc(i.model)}</b> <small>${esc(i.manufacturer)}${i.user ? ' · eigene' : ''}</small></button>`).join('')
        + (r.total > r.items.length ? `<p class="muted small">${r.total} Treffer – Suche eingrenzen</p>` : '') + (r.total || generic ? '' : '<p class="muted small">Nichts gefunden.</p>');
      $('#frHits').items = r.items;
    } catch (e) { $('#frPreview').textContent = e.message; }
  }
  let replTimer = null;
  $('#frSearch').addEventListener('input', (e) => { clearTimeout(replTimer); replTimer = setTimeout(() => replSearch(e.target.value), 200); });
  $('#frHits').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || !repl) return;
    document.querySelectorAll('#frHits button').forEach((x) => x.classList.toggle('on', x === b));
    if (b.dataset.generic) {
      repl.chosen = { generic: true, manufacturer: 'Generic', model: 'Generic Dimmer', modes: [] };
      $('#frMode').innerHTML = '<option value="">–</option>'; $('#frChWrap').hidden = false; $('#frChosen').textContent = 'Generic Dimmer';
    } else {
      const hit = $('#frHits').items[Number(b.dataset.hit)];
      try {
        const m = await api.call('library.modes', { manufacturer: hit.manufacturer, model: hit.model });
        repl.chosen = { manufacturer: m.manufacturer, model: m.model, modes: m.modes };
        $('#frMode').innerHTML = m.modes.map((x) => `<option value="${esc(x.name)}">${esc(x.name)} (${x.channels} Kanäle)</option>`).join('');
        $('#frChWrap').hidden = true; $('#frChosen').textContent = `${m.manufacturer} ${m.model} · ${m.type}`;
      } catch (err) { $('#frPreview').textContent = err.message; return; }
    }
    replPreview();
  });
  for (const id of ['#frMode', '#frChannels']) $(id).addEventListener('change', () => replPreview());
  $('#frPreview').addEventListener('change', (e) => { if (e.target.name === 'frMap' && repl) { repl.mapping = e.target.value; replPreview(); } });
  const replParams = () => ({ id: repl.fx.id, manufacturer: repl.chosen.manufacturer, model: repl.chosen.model, mode: $('#frMode').value,
    ...(repl.mapping ? { mapping: repl.mapping } : {}),
    ...(repl.chosen.generic ? { channels: Math.max(1, Number($('#frChannels').value) || 1) } : {}) });
  async function replPreview() {
    if (!repl?.chosen) return;
    const my = ++repl.seq;
    $('#frOk').disabled = true; $('#frPreview').innerHTML = '<p class="muted small">Prüfe …</p>';
    let r;
    try { r = await api.call('fixture.replace', { ...replParams(), dryRun: true }); }
    catch (err) { if (my === repl.seq) $('#frPreview').innerHTML = `<p class="bad small">${esc(err.message)}</p>`; return; }
    if (my !== repl.seq) return;
    repl.report = r;
    const li = (cls, html) => `<li class="${cls}">${html}</li>`;
    const CH = { red: 'Rot', green: 'Grün', blue: 'Blau', white: 'Weiß', amber: 'Amber', uv: 'UV', dimmer: 'Dimmer', 'master dimmer': 'Dimmer', pan: 'Pan', tilt: 'Tilt',
      cyan: 'Cyan', magenta: 'Magenta', yellow: 'Gelb', lime: 'Lime', 'warm white': 'Warmweiß', 'cold white': 'Kaltweiß', 'cool white': 'Kaltweiß', strobe: 'Stroboskop', shutter: 'Shutter' };
    const de = (n) => CH[String(n).toLowerCase()] || n;
    const items = [];
    const byIndex = r.mapping === 'index';
    items.push(li('', `<b>Zuordnung:</b> <label class="chk inline"><input type="radio" name="frMap" value="meaning" ${byIndex ? '' : 'checked'}> nach Bedeutung (Rot → Rot)</label>
      <label class="chk inline"><input type="radio" name="frMap" value="index" ${byIndex ? 'checked' : ''}> nach Kanalnummer (1 → 1)</label>`));
    items.push(li('ok', `✓ <b>Übernommen:</b> ${r.mapped.length ? r.mapped.map((m) => byIndex ? esc(`${m.fromIndex + 1} → ${m.toIndex + 1} (${de(m.to)})`) : esc(de(m.from) === de(m.to) ? de(m.from) : `${de(m.from)} → ${de(m.to)}`)).join(', ') : 'nichts'}`));
    if (!byIndex && r.manyToOne > 0) items.push(li('warn', `⚠ ${r.manyToOne + 1} Kanäle landen auf demselben Kanal – ihre Werte würden zusammengelegt. Hat die alte Lampe keine echte Kanalbedeutung (z. B. „Generic“), lieber <b>nach Kanalnummer</b> zuordnen.`));
    if (r.dropped.length) items.push(li('warn', `⚠ <b>Fällt weg</b> (in Szenen benutzt): ${r.dropped.map((d) => esc(de(d.name)) + (d.note ? ` <small>(${esc(d.note)})</small>` : '')).join(', ')}`));
    if (r.filled.length) items.push(li('ok', `＋ <b>Ergänzt:</b> ${r.filled.map((x) => esc(de(x.name))).join(', ')} – in Szenen mit Licht geöffnet, damit die Lampe nicht dunkel bleibt`));
    const nFn = r.scenes + r.sequences;
    items.push(li('', `${nFn ? `${r.scenes} Szene${r.scenes === 1 ? '' : 'n'}${r.sequences ? ` und ${r.sequences} Sequenz${r.sequences === 1 ? '' : 'en'}` : ''} ${nFn === 1 ? 'wird' : 'werden'} umgerechnet.` : 'In keiner Szene benutzt.'} Kanäle: ${r.from.channels} → ${r.to.channels}.`));
    if (r.groups.length) items.push(li('warn', `⚠ Gruppe ${r.groups.map(esc).join(', ')}: andere Anzahl Köpfe – Anordnung für RGB-Muster prüfen`));
    if (r.efx.length) items.push(li('warn', `⚠ Bewegung ${r.efx.map(esc).join(', ')}: bitte prüfen`));
    if (r.running) items.push(li('warn', '⚠ Laufende Szenen und Abläufe werden dabei gestoppt.'));
    let dmx = '';
    if (r.conflicts.length) {
      dmx = `<div class="frdmx"><p class="bad small">⚠ <b>DMX-Adressen überschneiden sich</b> mit ${r.conflicts.map((c) => `„${esc(c.name)}“ (${c.address})`).join(', ')} – die neue Lampe hat ${r.to.channels} Kanäle ab Adresse ${r.address}.</p>
        ${r.suggestAddress > 0 ? `<label class="chk"><input type="radio" name="frAddr" value="${r.suggestAddress}" checked><span>auf die freie Adresse <b>${r.suggestAddress}</b> legen (an der Lampe umstellen!)</span></label>` : ''}
        <label class="chk"><input type="radio" name="frAddr" value="keep" ${r.suggestAddress > 0 ? '' : 'checked'}><span>Adresse ${r.address} lassen – Überschneidung später im DMX-Plan lösen</span></label></div>`;
    }
    // weitere Lampen: je eine Vorschau (gleiche Einstellungen), Konflikte zusammengefasst
    let multi = '';
    if (repl.others.size) {
      const rs = await Promise.all([...repl.others].map((oid) => api.call('fixture.replace', { ...replParams(), id: oid, dryRun: true }).then((x) => ({ oid, x }), (err) => ({ oid, err }))));
      if (my !== repl.seq) return;
      const nm = (oid) => esc(fixtures.find((x) => x.id === oid)?.name || '#' + oid);
      const bad = rs.filter((x) => x.err), conf = rs.filter((x) => x.x?.conflicts.length);
      const scenes = rs.reduce((n, x) => n + (x.x ? x.x.scenes + x.x.sequences : 0), 0);
      multi = `<ul class="frlist"><li class="ok">＋ <b>Außerdem ${rs.length} weitere Lampe${rs.length === 1 ? '' : 'n'}</b> mit denselben Einstellungen${scenes ? ` (${scenes}× Szenen/Sequenzen umgerechnet)` : ''}.</li>
        ${conf.length ? `<li class="warn">⚠ Adressen überschneiden sich bei ${conf.map((x) => nm(x.oid)).join(', ')} – sie behalten ihre Adresse, bitte danach im DMX-Plan prüfen.</li>` : ''}
        ${bad.length ? `<li class="warn">⚠ Nicht möglich: ${bad.map((x) => `${nm(x.oid)} (${esc(x.err.message)})`).join(', ')} – wird übersprungen.</li>` : ''}</ul>`;
      repl.multi = rs;
    } else repl.multi = [];
    $('#frPreview').innerHTML = `<ul class="frlist">${items.join('')}</ul>${dmx}${multi}<p class="small muted">Rückgängig: ↶ in der Gerätetabelle (je Lampe).</p>`;
    $('#frOk').disabled = false;
  }
  $('#dlgFxRepl').addEventListener('close', async () => {
    if ($('#dlgFxRepl').returnValue !== 'ok' || !repl?.report) return;
    const p = replParams();
    if (repl.report.conflicts.length) {
      const v = document.querySelector('#frPreview input[name="frAddr"]:checked')?.value;
      if (v && v !== 'keep') p.address = Number(v); else p.force = true;
    }
    try {
      const r = await api.call('fixture.replace', p);
      // weitere Lampen nacheinander (gleiche Einstellungen, eigene Adresse bleibt)
      let ok = 0; const failed = [];
      for (const x of repl.multi || []) {
        if (x.err) continue;
        const { address, ...rest } = p;
        try { await api.call('fixture.replace', { ...rest, id: x.oid, force: true }); ok++; }
        catch (err) { failed.push(`${fixtures.find((f) => f.id === x.oid)?.name || x.oid}: ${err.message}`); }
      }
      const more = ok ? ` und ${ok} weitere Lampe${ok === 1 ? '' : 'n'}` : '';
      banner(`„${r.fixture.name}“${more} ${ok ? 'sind' : 'ist'} jetzt ${r.fixture.manufacturer} ${r.fixture.model}${r.scenes ? ` – Szenen umgerechnet` : ''}${r.conflicts.length && p.force ? ' · ⚠ DMX-Adressen prüfen' : ''}${failed.length ? ` · ⚠ nicht ersetzt: ${failed.join('; ')}` : ''}. Rückgängig: ↶ in der Tabelle.`, (r.conflicts.length && p.force) || failed.length ? 'bad' : '');
      setTimeout(() => banner(''), 8000);
    } catch (err) { banner('Ersetzen: ' + err.message, 'bad'); }
    repl = null;
    load();
  });

  // ---------------------------------------------------------------- Gerät hinzufügen
  let chosen = null;  // { manufacturer, model, modes: [{name, channels}] } oder { generic: true }
  let searchTimer = null;
  function openAdd() {
    chosen = null;
    $('#faSearch').value = ''; $('#faHits').innerHTML = ''; $('#faChosen').textContent = 'Noch kein Gerät gewählt.';
    $('#faMode').innerHTML = ''; $('#faName').value = ''; $('#faQty').value = 1; $('#faGap').value = 0; $('#faMsg').textContent = '';
    $('#faUni').innerHTML = Array.from({ length: universes }, (_, i) => `<option value="${i + 1}">Universe ${i + 1}</option>`).join('');
    $('#faChWrap').hidden = true;
    $('#dlgFxAdd').showModal();
    $('#faSearch').focus();
    search('');
  }
  async function search(q) {
    try {
      const r = await api.call('library.search', { q, limit: 60 });
      const generic = 'generic dimmer'.includes(q.toLowerCase().trim()) ? '<button type="button" data-generic="1"><b>Generic Dimmer</b> <small>einfache Dimmer, Kanalzahl frei</small></button>' : '';
      $('#faHits').innerHTML = generic + r.items.map((i, n) => `<button type="button" data-hit="${n}"><b>${esc(i.model)}</b> <small>${esc(i.manufacturer)}${i.user ? ' · eigene' : ''}</small></button>`).join('')
        + (r.total > r.items.length ? `<p class="muted small">${r.total} Treffer – Suche eingrenzen</p>` : '') + (r.total || generic ? '' : '<p class="muted small">Nichts gefunden.</p>');
      $('#faHits').items = r.items;
    } catch (e) { $('#faMsg').textContent = e.message; }
  }
  $('#faSearch').addEventListener('input', (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => search(e.target.value), 200); });
  $('#faHits').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('#faHits button').forEach((x) => x.classList.toggle('on', x === b));
    if (b.dataset.generic) {
      chosen = { generic: true, manufacturer: 'Generic', model: 'Generic Dimmer', modes: [] };
      $('#faMode').innerHTML = '<option value="">–</option>'; $('#faChWrap').hidden = false;
      $('#faChosen').textContent = 'Generic Dimmer';
      if (!$('#faName').value) $('#faName').value = 'Dimmer';
    } else {
      const hit = $('#faHits').items[Number(b.dataset.hit)];
      try {
        const m = await api.call('library.modes', { manufacturer: hit.manufacturer, model: hit.model });
        chosen = { manufacturer: m.manufacturer, model: m.model, modes: m.modes };
        $('#faMode').innerHTML = m.modes.map((x) => `<option value="${esc(x.name)}">${esc(x.name)} (${x.channels} Kanäle)</option>`).join('');
        $('#faChWrap').hidden = true;
        $('#faChosen').textContent = `${m.manufacturer} ${m.model} · ${m.type}`;
        if (!$('#faName').value) $('#faName').value = m.model;
      } catch (err) { $('#faMsg').textContent = err.message; return; }
    }
    suggest();
  });
  const channelsOf = () => (chosen?.generic ? Math.max(1, Number($('#faChannels').value) || 1) : (chosen?.modes.find((x) => x.name === $('#faMode').value)?.channels || 1));
  function suggest() {
    if (!chosen) return;
    const a = nextFreeAddress(fixtures, Number($('#faUni').value), channelsOf(), Math.max(1, Number($('#faQty').value) || 1), Math.max(0, Number($('#faGap').value) || 0));
    if (a) { $('#faAddr').value = a; $('#faMsg').textContent = `Vorschlag: erste freie Adresse ${a}.`; $('#faMsg').className = 'small ok'; }
    else { $('#faMsg').textContent = 'In diesem Universe ist dafür kein Platz mehr frei.'; $('#faMsg').className = 'small bad'; }
  }
  for (const id of ['#faMode', '#faUni', '#faQty', '#faGap', '#faChannels']) $(id).addEventListener('change', suggest);
  $('#dlgFxAdd').addEventListener('close', async () => {
    if ($('#dlgFxAdd').returnValue !== 'ok') return;
    if (!chosen) { banner('Bitte zuerst ein Gerät aus der Liste wählen.', 'bad'); return; }
    const params = { manufacturer: chosen.manufacturer, model: chosen.model, mode: $('#faMode').value, name: $('#faName').value.trim() || chosen.model,
      universe: Number($('#faUni').value), address: Number($('#faAddr').value), quantity: Number($('#faQty').value) || 1, gap: Number($('#faGap').value) || 0 };
    if (chosen.generic) params.channels = channelsOf();
    try {
      const r = await api.call('fixture.add', params);
      banner(`${r.fixtures.length} Gerät${r.fixtures.length > 1 ? 'e' : ''} hinzugefügt.`); setTimeout(() => banner(''), 3000);
    } catch (err) {
      if (err.code === 'conflict' && confirm(`${err.message}:\n${(err.data?.conflicts || []).map((c) => `„${c.name}“ (${c.address})`).join(', ')}\nTrotzdem hinzufügen?`)) {
        try { await api.call('fixture.add', { ...params, force: true }); } catch (e2) { banner(e2.message, 'bad'); }
      } else banner('Hinzufügen: ' + err.message, 'bad');
    }
    load();
  });
  $('#fxAdd').onclick = openAdd;
  const voiceFx = mountVoiceFx({ api, $, esc, banner, getFixtures: () => fixtures, universes: () => universes, reload: () => load() });
  $('#fxVoice').onclick = () => voiceFx.open();
  window.ldcVoiceFx = voiceFx;   // für Tests
  $('#fxPrint').onclick = () => openPrint(api, banner);
  // eigenes Gerät: Definition speichern, dann im Hinzufügen-Dialog direkt auswählen
  const fixtureDef = mountFixtureDef(ctx, async (def) => {
    openAdd();
    $('#faSearch').value = def.model;
    await search(def.model);
    const n = ($('#faHits').items || []).findIndex((i) => i.manufacturer === def.manufacturer && i.model === def.model);
    if (n >= 0) $('#faHits').querySelector(`button[data-hit="${n}"]`)?.click();
    else $('#faMsg').textContent = 'Gespeichert, aber nicht in der Bibliothek gefunden – bitte Suche nutzen.';
  });
  $('#faOwn').onclick = () => { $('#dlgFxAdd').close('cancel'); fixtureDef.open(); };
  const types = mountDeviceTypes(ctx, { onNew: () => fixtureDef.open() });
  // Patchliste als CSV (Semikolon, UTF-8 mit BOM – öffnet direkt in Excel/LibreOffice mit Umlauten)
  $('#fxCsv').onclick = async () => {
    const list = fixtures.length ? fixtures : await api.call('fixture.list');
    const groupsOf = new Map();
    for (const g of await api.call('group.list').catch(() => [])) for (const id of g.fixtures) groupsOf.set(id, [...(groupsOf.get(id) || []), g.name]);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Universe', 'Adresse', 'bis', 'Kanäle', 'Name', 'Hersteller', 'Modell', 'Modus', 'Gruppen']]
      .concat(list.slice().sort((a, b) => a.universe - b.universe || a.address - b.address)
        .map((f) => [f.universe, f.address, f.address + f.channels - 1, f.channels, f.name, f.manufacturer, f.model, f.mode, (groupsOf.get(f.id) || []).join(', ')]));
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n') + '\r\n';
    const info = await api.call('project.info').catch(() => ({}));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `Patchliste ${info.name || 'Projekt'}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------------------------------------------------------------- Unterbereiche
  function showSub(name) {
    if (name !== sub) window.ldcNav?.({ area: 'setup', sub: name });   // Zurück-Taste: vorheriger Unterbereich
    sub = name;
    for (const b of document.querySelectorAll('#setupNav button')) b.classList.toggle('on', b.dataset.sub === name);
    $('#setupNavSel').value = name;
    $('#setupPatch').hidden = name !== 'patch'; $('#setupScenes').hidden = name !== 'scenes'; $('#setupGroups').hidden = name !== 'groups';
    $('#setupIo').hidden = name !== 'io'; $('#setupMatrix').hidden = name !== 'matrix';
    $('#setupEfx').hidden = name !== 'efx'; $('#setupColl').hidden = name !== 'coll';
    $('#setupPal').hidden = name !== 'pal'; $('#setupSched').hidden = name !== 'sched'; $('#setupFn').hidden = name !== 'fn'; $('#setupDmx').hidden = name !== 'dmx'; $('#setupShow').hidden = name !== 'show'; $('#setupScript').hidden = name !== 'script'; $('#setupMedia').hidden = name !== 'media';
    $('#setupChaser').hidden = name !== 'chaser'; $('#setupSeq').hidden = name !== 'seq';
    $('#setupPlanner').hidden = name !== 'planner'; $('#setupPresent').hidden = name !== 'present'; $('#setupTypes').hidden = name !== 'types';
    if (name !== 'dmx') dmx.hide();
    if (name !== 'io') inputs.hide();
    if (name !== 'pal') pal.hide();
    if (name === 'matrix') matrix.show();
    else if (name === 'pal') pal.show();
    else if (name === 'sched') sched.show();
    else if (name === 'fn') fnAll.show();
    else if (name === 'dmx') dmx.show();
    else if (name === 'show') shows.show();
    else if (name === 'script') scripts.show();
    else if (name === 'media') media.show();
    else if (name === 'chaser') chasers.show();
    else if (name === 'seq') seqs.show();
    else if (name === 'planner') service.showPlanner();
    else if (name === 'types') types.show();
    else if (name === 'present') service.showPresent();
    else if (name === 'efx') efx.show();
    else if (name === 'coll') coll.show();
    else if (name === 'scenes') scenes.show(); else if (name === 'groups') loadGroups(); else if (name === 'io') { loadIo(); inputs.show(); } else load();
  }
  $('#setupNav').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) showSub(b.dataset.sub); });
  // Handy: dieselbe Navigation als Auswahlfeld (Gruppen als optgroup)
  $('#setupNavSel').innerHTML = [...document.querySelectorAll('#setupNav .navgrp')].map((g) => `<optgroup label="${esc(g.querySelector('small').textContent)}">${
    [...g.querySelectorAll('button[data-sub]')].map((b) => `<option value="${b.dataset.sub}">${esc(b.textContent)}</option>`).join('')}</optgroup>`).join('');
  $('#setupNavSel').addEventListener('change', (e) => showSub(e.target.value));

  // ---------------------------------------------------------------- Gruppen
  let groups = [], group = null;
  async function loadGroups(redraw = true) {
    try {
      const [g, fx] = await Promise.all([api.call('group.list'), api.call('fixture.list')]);
      groups = g; fixtures = fx;
      if (group) group = groups.find((x) => x.id === group.id) || null;
      $('#grList').innerHTML = groups.map((x) => `<li><button data-gid="${x.id}" class="${group?.id === x.id ? 'on' : ''}">${esc(x.name)} <small class="muted">${x.fixtures.length}</small></button></li>`).join('')
        || '<li class="muted small">Noch keine Gruppen.</li>';
      $('#grInfo').textContent = `${groups.length} Gruppen`;
      if (redraw) renderGroup();
      else if (group) grid.set(group, fixtures);   // Raster immer auf dem neuesten Stand (auch ohne Neuzeichnen der Auswahl)
    } catch (e) { if (e.code !== 'closed') banner('Gruppen: ' + e.message, 'bad'); }
  }
  let renderedGroup = '';
  // Anordnung (Raster) der Gruppe – gemeinsames Modul, auch im Editor für RGB-Muster
  const gridBox = document.createElement('div');
  const grid = mountGroupGrid(ctx, gridBox, { preview: true, onChange: (g) => { group = g; } });
  function renderGroup() {
    const el = $('#grEdit');
    // nur neu zeichnen, wenn sich Gruppe, Name oder Mitglieder geändert haben (sonst gehen schnelle Klicks verloren)
    const key = group ? JSON.stringify([group.id, group.name, [...group.fixtures].sort(), fixtures.map((f) => f.id + f.name)]) : '';
    if (group) grid.set(group, fixtures);   // Raster aktualisiert sich selbst
    if (key && key === renderedGroup && el.querySelector('.grfx')) return;
    renderedGroup = key;
    if (!group) { el.innerHTML = '<p class="muted">Links eine Gruppe wählen oder eine neue anlegen. Gruppen fassen Lampen zusammen, z. B. „Altar“ oder „Wände“ – für Fader, Szenen und Effekte.</p>'; return; }
    el.innerHTML = `<div class="row"><input id="grName" value="${esc(group.name)}" aria-label="Name der Gruppe" maxlength="60"><button id="grDel" class="danger">Löschen</button></div>
      <p class="muted small">Lampen der Gruppe (antippen zum Hinzufügen/Entfernen):</p>
      <div class="grfx">${fixtures.map((f) => `<label><input type="checkbox" value="${f.id}" ${group.fixtures.includes(f.id) ? 'checked' : ''}> ${esc(f.name)} <small class="muted">U${f.universe}·${f.address}</small></label>`).join('')}</div>
`;
    el.appendChild(gridBox);   // einmal angelegt, bleibt beim Neuzeichnen erhalten
    grid.set(group, fixtures);
  }
  $('#grList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-gid]'); if (!b) return;
    group = groups.find((x) => x.id === Number(b.dataset.gid)) || null;
    document.querySelectorAll('#grList button').forEach((x) => x.classList.toggle('on', x === b));
    renderGroup();
  });
  $('#grNew').onclick = async () => {
    if (!fixtures.length) fixtures = await api.call('fixture.list').catch(() => []); // Liste evtl. noch nicht geladen
    if (!fixtures.length) { banner('Erst Geräte anlegen.', 'bad'); return; }
    const name = prompt('Name der neuen Gruppe:', 'Neue Gruppe'); if (!name) return;
    try { group = await api.call('group.create', { name, fixtures: [fixtures[0].id] }); await loadGroups(); banner('Gruppe angelegt – jetzt die Lampen auswählen.'); setTimeout(() => banner(''), 3000); } catch (e) { banner(e.message, 'bad'); }
  };
  $('#grEdit').addEventListener('change', async (e) => {
    if (!group || e.target.closest('.grgrid')) return;   // Raster hat eigene Bedienung (groupgrid.js)
    try {
      if (e.target.id === 'grName') group = await api.call('group.update', { id: group.id, name: e.target.value.trim() });
      else if (e.target.type === 'checkbox' && e.target.closest('.grfx')) {
        const ids = [...document.querySelectorAll('#grEdit .grfx input:checked')].map((i) => Number(i.value));
        if (!ids.length) { banner('Eine Gruppe braucht mindestens eine Lampe – zum Entfernen „Löschen“.', 'bad'); e.target.checked = true; return; }
        group = await api.call('group.update', { id: group.id, fixtures: ids });
      }
    } catch (err) { banner(err.message, 'bad'); loadGroups(); return; }
    loadGroups(false); // eigene Änderung: Auswahl nicht neu zeichnen (sonst gehen schnelle Klicks verloren)
  });
  $('#grEdit').addEventListener('click', async (e) => {
    if (e.target.id !== 'grDel' || !group) return;
    if (!confirm(`Gruppe „${group.name}“ löschen? Die Lampen bleiben erhalten.`)) return;
    try { await api.call('group.delete', { id: group.id }); group = null; } catch (err) { banner(err.message, 'bad'); }
    loadGroups();
  });
  // ---------------------------------------------------------------- Ein-/Ausgänge
  let io = null;
  const lineOptions = (kind, cur) => {
    const opts = ['<option value="">– keiner –</option>'];
    // Wert = Plugin-Nummer:Leitung (früher mit NUL getrennt – das ersetzt der HTML-Parser, der Server fand das Plugin dann nicht)
    io.plugins.forEach((p, pi) => p[kind].forEach((l) => {
      const v = `${pi}:${l.line}`;
      const on = cur && cur.plugin === p.name && cur.line === l.line;
      opts.push(`<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(p.name)}: ${esc(l.name)}</option>`);
    }));
    return opts.join('');
  };
  // Netzwerk-Ausgänge (Art-Net / sACN): Ziel-IP und Universe im Netz – wie der Ausgangs-Dialog von QLC+
  let ioOpen = null;
  const netOut = (o) => o && (o.plugin === 'ArtNet' || o.plugin === 'E1.31');
  const netSummary = (o) => {
    const p = o.params || {};
    if (o.plugin === 'ArtNet') return `${p.outputIP || 'Broadcast'} · Uni ${p.outputUni ?? '?'}`;
    return `${Number(p.multicast ?? 1) ? 'Multicast' : p.ucastIP || 'Unicast'} · Uni ${p.universe ?? '?'}`;
  };
  function netForm(o, admin) {
    const p = o.params || {}; const dis = admin ? '' : 'disabled';
    const mode = `<label>Senden <select data-k="transmitMode" ${dis}><option value="Full" ${p.transmitMode !== 'Partial' ? 'selected' : ''}>immer alle 512 Kanäle</option><option value="Partial" ${p.transmitMode === 'Partial' ? 'selected' : ''}>nur genutzte Kanäle</option></select></label>`;
    if (o.plugin === 'ArtNet') return `<div class="ioNetForm">
      <label>Ziel-IP <input data-k="outputIP" value="${esc(p.outputIP || '')}" placeholder="z. B. 192.168.1.255" inputmode="decimal" ${dis}></label>
      <label>Art-Net-Universe <input data-k="outputUni" type="number" min="0" max="32767" value="${esc(p.outputUni ?? 0)}" ${dis}></label>
      ${mode}<p class="muted hint">An alle im Netz (Broadcast): Adresse mit .255 am Ende, z. B. 192.168.1.255. Universe zählt bei Art-Net ab 0.</p></div>`;
    const mc = Number(p.multicast ?? 1) !== 0;
    return `<div class="ioNetForm">
      <label>Art <select data-k="multicast" ${dis}><option value="1" ${mc ? 'selected' : ''}>Multicast (an alle)</option><option value="0" ${mc ? '' : 'selected'}>Unicast (an eine IP)</option></select></label>
      ${mc ? '' : `<label>Ziel-IP <input data-k="ucastIP" value="${esc(p.ucastIP || '')}" placeholder="z. B. 192.168.1.50" inputmode="decimal" ${dis}></label>`}
      <label>sACN-Universe <input data-k="universe" type="number" min="1" max="63999" value="${esc(p.universe ?? 1)}" ${dis}></label>
      <label>Priorität <input data-k="priority" type="number" min="0" max="200" value="${esc(p.priority ?? 100)}" ${dis}></label>
      ${mode}</div>`;
  }
  for (const id of ['#gmChannel', '#gmValue']) $(id).addEventListener('change', async () => {
    try { await api.call('engine.grandMaster.mode', { channelMode: $('#gmChannel').value, valueMode: $('#gmValue').value }); } catch (err) { banner(err.message, 'bad'); }
  });
  $('#ioRows').addEventListener('click', async (e) => {
    if (e.target.classList.contains('unirm')) {
      const u = Number(e.target.closest('tr[data-u]').dataset.u);
      if (!confirm(`Universe ${u} entfernen?`)) return;
      try { await api.call('io.universe.remove', { universe: u }); } catch (err) { banner(err.message, 'bad'); }
      loadIo(); return;
    }
    const b = e.target.closest('.ioNet'); if (!b) return;
    const u = Number(b.closest('tr[data-u]').dataset.u);
    ioOpen = ioOpen === u ? null : u; loadIo();
  });
  // USB-DMX-Adapter (Plugin „DMX USB“): Art und Senderate wie im Einstellungsdialog von QLC+
  const ADAPTER_HINT = 'Enttec DMX USB Pro und DMXKing ultraDMX: „Pro RX/TX“ · Enttec Pro Mk2: „Pro Mk2“ · DMXKing Ultra Pro: „Ultra Pro“ · '
    + 'Enttec Open DMX und günstige FTDI-Adapter: „Open TX“ · Eurolite USB-DMX512 PRO: „Eurolite“ · DMX4ALL: „DMX4ALL“. '
    + 'Andere Adapter (uDMX, Peperoni, Velleman …) erkennt QLC+ selbst.';
  async function loadDmxUsb() {
    const box = $('#ioDmxUsb');
    try {
      const d = await api.call('io.dmxusb.get');
      const admin = api.can('admin');
      box.innerHTML = `<h3 class="iostep">1. USB-DMX-Adapter <small class="muted">(z. B. Enttec)</small></h3>
        ${d.adapters.length ? `<table class="fxtable"><thead><tr><th>Adapter</th><th>Art</th><th>Senderate</th></tr></thead><tbody>
          ${d.adapters.map((x) => `<tr data-serial="${esc(x.serial)}"><td>${esc(x.name)}<br><small class="muted">${esc(x.vendor || '')} · ${esc(x.serial)}</small></td>
            <td><select class="dutype" ${admin ? '' : 'disabled'}>${d.types.map((t) => `<option value="${t.type}" ${t.type === x.type ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></td>
            <td><input class="dufreq tiny" type="number" min="1" max="60" value="${x.frequency}" ${admin ? '' : 'disabled'}> Hz</td></tr>`).join('')}</tbody></table>`
          : `<p class="muted small">${d.available ? 'Kein USB-DMX-Adapter erkannt – einstecken und „Neu suchen“. (Ein Server ohne USB, z. B. der Docker-Testserver, findet nie einen Adapter.)' : 'Das Plugin für USB-DMX-Adapter ist in diesem Build nicht vorhanden (im Docker-Testserver ohne USB normal – am Pi oder PC mit Adapter erscheint es hier).'}</p>`}
        <div class="row"><button type="button" id="duRescan" ${admin && d.available ? '' : 'disabled'}>↻ Neu suchen</button></div>
        <p class="muted small">Nach dem Einstecken „Neu suchen“, danach unten bei „2. Ausgang je Universe“ den Adapter als Ausgang wählen.
          Leuchtet nichts, die Art des Adapters ändern: ${ADAPTER_HINT}</p>`;
    } catch (e) {
      box.innerHTML = `<h3 class="iostep">1. USB-DMX-Adapter</h3><p class="muted small">${e.code === 'forbidden' ? 'Die Adapter-Einstellungen sieht man ab der Rolle Techniker – bitte anmelden.'
        : 'Adapter konnten nicht abgefragt werden: ' + esc(e.message)}</p>`;
    }
  }
  $('#ioDmxUsb').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-serial]'); if (!tr) return;
    try {
      const r = await api.call('io.dmxusb.set', { serial: tr.dataset.serial, type: Number(tr.querySelector('.dutype').value), frequency: Number(tr.querySelector('.dufreq').value) || 30 });
      banner(`Adapter umgestellt${r.reconnected ? ' – Ausgang wieder verbunden' : ''}.`); setTimeout(() => banner(''), 3000);
    } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  $('#ioDmxUsb').addEventListener('click', async (e) => {
    if (e.target.id !== 'duRescan') return;
    try { const r = await api.call('io.dmxusb.rescan'); banner(`${r.adapters.length} USB-DMX-Adapter gefunden.`); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  async function loadIo() {
    loadDmxUsb();
    try {
      io = await api.call('io.get');
      const admin = api.can('admin');
      $('#ioRows').innerHTML = io.universes.map((u) => `<tr data-u="${u.universe}">
        <td class="nowrap">${u.universe}${admin && io.universes.length > 1 && u.universe === io.universes.length ? ' <button class="unirm small" title="Universe entfernen">✕</button>' : ''}</td>
        <td data-l="Name"><input class="uname" value="${esc(u.name)}" ${admin ? '' : 'disabled'} aria-label="Name"></td>
        <td data-l="Ausgang"><select class="out" ${admin ? '' : 'disabled'} aria-label="Ausgang">${lineOptions('outputs', u.outputs[0])}</select>
          ${netOut(u.outputs[0]) ? `<button class="ioNet small" title="Netzwerk-Einstellungen (IP, Universe)" aria-expanded="${ioOpen === u.universe}">⚙ ${esc(netSummary(u.outputs[0]))}</button>` : ''}</td>
        <td data-l="Eingang"><select class="in" ${admin ? '' : 'disabled'} aria-label="Eingang">${lineOptions('inputs', u.input)}</select>
          ${u.input && io.profiles?.length ? `<select class="prof" ${admin ? '' : 'disabled'} aria-label="Eingangsprofil" title="Eingangsprofil: Namen der Tasten und Regler, Rückmeldung">
            <option value="">– ohne Profil –</option>${io.profiles.map((p) => `<option ${u.input.profile === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
          <label class="small nowrap" title="Durchleitung: was am Eingang ankommt, geht unverändert zum Ausgang (z. B. ein zweites Pult davor)">
            <input type="checkbox" class="pass" ${u.passthrough ? 'checked' : ''} ${admin ? '' : 'disabled'}> durchleiten</label></td></tr>
        ${ioOpen === u.universe && netOut(u.outputs[0]) ? `<tr class="ioNetRow" data-u="${u.universe}"><td></td><td colspan="3">${netForm(u.outputs[0], admin)}</td></tr>` : ''}`).join('');
      $('#ioInfo').textContent = io.plugins.length ? `${io.plugins.length} Plugins` : 'Keine Ein-/Ausgabe-Plugins gefunden.';
      const eng = await api.call('engine.get');
      $('#gmChannel').value = eng.grandMasterChannelMode; $('#gmValue').value = eng.grandMasterValueMode;
      $('#gmChannel').disabled = $('#gmValue').disabled = !api.can('technician');
    } catch (e) { if (e.code !== 'closed') banner('DMX & Eingänge: ' + e.message, 'bad'); }
  }
  $('#ioRows').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-u]'); if (!tr) return;
    const universe = Number(tr.dataset.u);
    const k = e.target.dataset.k;
    if (k) {
      const v = e.target.value.trim();
      const val = k === 'multicast' ? v === '1' : ['outputUni', 'universe', 'priority', 'ucastPort'].includes(k) ? Number(v) : v;
      if (k === 'outputIP' && v === '') { banner('Für Broadcast bitte die Broadcast-Adresse eintragen (z. B. 192.168.1.255).', 'bad'); return; }
      try { await api.call('io.output.params.set', { universe, params: { [k]: val } }); } catch (err) { banner(err.message, 'bad'); }
      loadIo(); return;
    }
    try {
      if (e.target.classList.contains('uname')) await api.call('io.universe.rename', { universe, name: e.target.value.trim() });
      else if (e.target.classList.contains('prof')) await api.call('io.input.profile.set', { universe, profile: e.target.value || null });
      else if (e.target.classList.contains('pass')) await api.call('io.universe.passthrough.set', { universe, on: e.target.checked });
      else {
        const [pi, line] = e.target.value ? e.target.value.split(':').map(Number) : [null, null];
        const plugin = pi === null ? null : io.plugins[pi]?.name ?? null;
        await api.call(e.target.classList.contains('out') ? 'io.output.set' : 'io.input.set', { universe, plugin, line: line === null ? undefined : Number(line) });
      }
    } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  $('#ioAdd').onclick = async () => { try { await api.call('io.universe.add', {}); loadIo(); } catch (e) { banner(e.message, 'bad'); } };
  api.on('io.changed', () => { if (!$('#setupIo').hidden) loadIo(); });

  api.on('group.list', () => { if (!$('#setupGroups').hidden) loadGroups(!document.activeElement?.closest('#grEdit')); });

  api.on('fixture.list', () => { if (!$('#areaSetup').hidden) load(); });
  api.on('fixture.changed', () => { if (!$('#areaSetup').hidden && sub === 'patch') load(); });

  return {
    show() { showSub(sub); },
    get sub() { return sub; },
    /** Unterbereich wählen (z. B. aus „Erste Schritte“) */
    showSub,
    /** Funktion (QLC+-Typ und -ID) im passenden Editor öffnen */
    openEditor,
    /** Bereich verlassen: Kanaltest und Paletten-Vorschau freigeben */
    hide() { dmx.hide(); pal.hide(); },
    refresh() { if (!$('#areaSetup').hidden) showSub(sub); },
  };
}
