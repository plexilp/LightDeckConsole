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
import { mountEmergencySettings } from './emergency.js';
import { mountSmartHome } from './smarthome.js';
import { openSuggest } from './suggest.js';
import { mountShows } from './shows.js';
import { mountScripts } from './scripts.js';
import { mountChasers } from './chasers.js';
import { mountService } from './service.js';
import { uiSelect } from './uiselect.js';
import { mountSongs } from './songs.js';
import { openDrawer, closeDrawer, drawerOpen } from './drawer.js';
import { mountMedia } from './media.js';
import { mountAudioSetup } from './audiosetup.js';
import { mountGroupGrid } from './groupgrid.js';
import { mountPatchGrid } from './patchgrid.js';
import { mountVoiceFx } from './voicefx.js';
import { t, tn, tServer } from './i18n.js';
import { mountChgroups } from './chgroups.js';
import { setColorMix } from './colormix.js';
import { jumpChip } from './jumpchip.js';
import { infoTip, emptyCard, edHead, moreMenu, mi } from './pagekit.js';
import { uiConfirm, uiPrompt } from './uidialog.js';
import { openDuplicate } from './fxdup.js';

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

/** Lampe aus „Smart Home“ (Philips Hue, ldcapi_smarthome.cpp: eigener Gerätetyp) */
export const isSmartLamp = (f) => f.manufacturer === 'LightDeck' && f.model === 'Smart-Home-Lampe';

/** Kanal-Probleme je Gerät (Texte wie bei den Zustands-Rahmen): doppelt belegte Kanäle, über Adresse 512 hinaus. Map id → [Text] */
export function fixtureProblems(fixtures) {
  const out = new Map();
  const add = (id, text) => (out.get(id) || out.set(id, []).get(id)).push(text);
  for (const f of fixtures) if (f.address + Math.max(1, f.channels) - 1 > 512) add(f.id, t('Kanäle reichen über Adresse 512 hinaus – ein Teil kommt nie an.'));
  for (const a of fixtures) for (const b of fixtures) {
    if (a.id === b.id || a.universe !== b.universe) continue;
    if (a.address < b.address + Math.max(1, b.channels) && b.address < a.address + Math.max(1, a.channels)) add(a.id, t('Kanäle doppelt belegt mit „{name}“.', { name: b.name }));
  }
  return out;
}

/**
 * @param {{api, st, $, esc, banner, askLogin, canSetup, reload}} ctx
 */
export function mountSetup(ctx) {
  const { api, st, $, esc, banner } = ctx;
  let fixtures = [];      // aus fixture.list (QLC+-IDs, 1-basierte Adressen, rev)
  let universes = 1;
  let pool = null;        // Universe „Vorrat“ (1-basiert, ohne Ausgang; project.info.pool) – null = noch keins
  /** Universes für Auswahllisten: alle außer dem Vorrat */
  const normalUnis = () => Array.from({ length: universes }, (_, i) => i + 1).filter((u) => u !== pool);
  const SUB_PREF = 'ldc.setup.sub';   // zuletzt gewählter Unterbereich je Browser (nach dem Neuladen wieder dort)
  // ohne gemerkten Unterbereich: die Einrichten-Startseite (Kacheln, Suche – orient.js, Redesign R3)
  let sub = document.querySelector(`#setupNav button[data-sub="${CSS.escape(localStorage.getItem(SUB_PREF) || '')}"]`) ? localStorage.getItem(SUB_PREF) : 'home';
  const scenes = mountScenes(ctx);
  const matrix = mountMatrix(ctx);
  const efx = mountEfx(ctx), coll = mountCollections(ctx), pal = mountPalettes(ctx), sched = mountSchedules(ctx);
  const dmx = mountDmxTest(ctx);
  const inputs = mountInputs(ctx);
  const emergency = mountEmergencySettings(ctx);   // Notfall-Looks (neben „Alles aus“)
  const smart = mountSmartHome(ctx, ctx.smartChip);   // Smart Home (Philips Hue): smarthome.js
  const shows = mountShows(ctx);
  const scripts = mountScripts(ctx);
  const chasers = mountChasers(ctx, 'Chaser', $('#setupChaser'));
  const seqs = mountChasers(ctx, 'Sequence', $('#setupSeq'));
  const service = mountService(ctx);
  /**
   * Szenen-Editor als Schublade über der aktuellen Seite (Redesign R4: „Im Szenen-Editor öffnen“ im Lied). Derselbe Editor wie
   * Einrichten › Szenen (das Element #setupScenes wandert in die Schublade und zurück); „Fertig“ → onDone.
   * @param {number} id  Szene
   * @param {{title?: string, hint?: string, onDone?: () => void, onClose?: (how) => void}} [o]
   */
  ctx.openSceneDrawer = (id, o = {}) => {
    const el = $('#setupScenes');
    scenes.select(id);
    el.hidden = false;
    openDrawer({ el, title: o.title || t('Szenen-Editor'), hint: o.hint, ac: 'scene',
      beforeClose: () => scenes.flush(),
      onClose: (how) => { el.hidden = sub !== 'scenes'; window.dispatchEvent(new Event('ldc:where')); if (how === 'done' || how === 'away') o.onDone?.(how); o.onClose?.(how); } });   /* onClose: immer (Musik-Assistenten öffnen danach wieder ihr Fenster) */
    scenes.show();
  };
  /**
   * Effekt-Editor als Schublade (Redesign R5): RGB-Muster, Bewegung oder Kollektion über der aktuellen Seite bearbeiten –
   * aus dem Ablauf-Schritt (✎ neben der Auswahl) oder aus dem Lied-Teil (Effekt-Chip). Szenen: ctx.openSceneDrawer.
   */
  const DRAWER_OF = { RGBMatrix: ['#setupMatrix', () => matrix, 'fx'], EFX: ['#setupEfx', () => efx, 'fx'], Collection: ['#setupColl', () => coll, 'cue'] };
  ctx.openFnDrawer = (type, id, o = {}) => {
    if (type === 'Scene') { ctx.openSceneDrawer(id, o); return true; }
    const d = DRAWER_OF[type]; if (!d) return false;
    const el = $(d[0]), mod = d[1](), mySub = { '#setupMatrix': 'matrix', '#setupEfx': 'efx', '#setupColl': 'coll' }[d[0]];
    mod.select(id);
    el.hidden = false;
    openDrawer({ el, title: o.title || (st.fnList || []).find((f) => f.id === id)?.name || t('Bearbeiten'), hint: o.hint, ac: d[2],
      onClose: (how) => { el.hidden = sub !== mySub; window.dispatchEvent(new Event('ldc:where')); o.onDone?.(how); } });
    mod.show();
    return true;
  };
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-drawerfn], [data-drawersel]'); if (!b || b.disabled) return;
    const id = b.hasAttribute('data-drawersel') ? Number(b.closest('.stepfn, td, label, .row')?.querySelector('select')?.value) : Number(b.dataset.drawerfn);
    if (!Number.isInteger(id) || id < 0) return;
    e.preventDefault();
    if (!(st.fnList || []).some((f) => f.id === id)) st.fnList = await api.call('function.list').catch(() => st.fnList || []);
    const f = (st.fnList || []).find((x) => x.id === id);
    if (!f || !ctx.openFnDrawer(f.type, f.id, { title: f.name, hint: b.dataset.drawerhint || '' })) openEditor(f?.type, id);
  });
  const songs = mountSongs(ctx, (type, id) => openEditor(type, id));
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
  // Handy/Tablet hochkant: Zeilen aufklappen (Typ, Modus, Adresse, Gruppen, Probleme untereinander); „Alle Details“ merkt sich dieses Gerät
  const DETAILS_PREF = 'ldc.fx.details';
  let allDetails = localStorage.getItem(DETAILS_PREF) === '1';
  const opened = new Set(), closed = new Set();   /* einzeln auf- bzw. zugeklappt (Abweichung von „Alle Details“) */
  const isOpen = (id) => (allDetails ? !closed.has(id) : opened.has(id));
  let fxGroups = new Map(), fxPlaced = null;   /* Gruppen je Lampe; Plätze im Raum (null = unbekannt) */
  function renderDetailsBtn() { const b = $('#fxDetails'); b.setAttribute('aria-pressed', String(allDetails)); b.classList.toggle('on', allDetails); }
  renderDetailsBtn();
  $('#fxDetails').onclick = () => {
    allDetails = !allDetails; opened.clear(); closed.clear();
    localStorage.setItem(DETAILS_PREF, allDetails ? '1' : '0');
    renderDetailsBtn(); render();
  };
  function setOpen(tr, open) {
    const id = Number(tr.dataset.id);
    if (open === allDetails) { opened.delete(id); closed.delete(id); } else (open ? opened : closed).add(id);
    tr.classList.toggle('open', open);
    const b = tr.querySelector('.fxexpbtn'); b.setAttribute('aria-expanded', String(open)); b.textContent = open ? '▾' : '▸';
  }
  $('#fxRows').addEventListener('click', (e) => {
    const b = e.target.closest('.fxexpbtn'); if (!b) return;
    const tr = b.closest('tr[data-id]'); setOpen(tr, !tr.classList.contains('open'));
  });
  $('#fxRows').addEventListener('keydown', (e) => {   /* Pfeil rechts/links auf ▸ klappt auf/zu (wie ein Baum) */
    const b = e.target.closest('.fxexpbtn'); if (!b || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    e.preventDefault(); setOpen(b.closest('tr[data-id]'), e.key === 'ArrowRight');
  });
  async function load() {
    try {
      const [list, info, grs, sim] = await Promise.all([api.call('fixture.list'), api.call('project.info'),
        api.call('group.list').catch(() => null), api.call('project.extra.get', { key: 'simulator' }).catch(() => null)]);
      fixtures = list; universes = Math.max(1, info.universes || 1); pool = info.pool ?? null;
      fxGroups = new Map();
      for (const g of grs || []) for (const id of g.fixtures) fxGroups.set(id, [...(fxGroups.get(id) || []), g.name]);
      fxPlaced = sim ? sim.value?.fixtures || {} : null;
      render();
      hours?.refresh();
      const before = modeCache.size;
      await loadModes();
      if (modeCache.size !== before) render();
    } catch (e) { if (e.code !== 'closed' && e.code !== 'forbidden') banner(t('Geräte: {error}', { error: e.message }), 'bad'); }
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
    return ` <select class="mode" aria-label="${t('Modus')}">${modes.map((m) => `<option value="${esc(m.name)}" ${m.name === f.mode ? 'selected' : ''}>${esc(m.name)} (${m.channels})</option>`).join('')}</select>`;
  }

  function render() {
    const conflicts = conflictIds(fixtures);
    const used = [...new Set(fixtures.filter((f) => !f.pool).map((f) => f.universe))].sort((a, b) => a - b);
    const shown = used.length ? used : [1];
    $('#patchPlan').innerHTML = shown.map((u) => `<div class="uni"><span>Universe ${u}<br>${fixtures.filter((f) => f.universe === u).reduce((n, f) => n + f.channels, 0)}/512</span><div class="bar">${
      fixtures.filter((f) => f.universe === u).map((f) => `<span class="seg ${conflicts.has(f.id) ? 'conflict' : ''}" title="${esc(f.name)}: ${f.address}–${f.address + f.channels - 1}"
        style="left:${((f.address - 1) / 512) * 100}%;width:${(Math.max(1, f.channels) / 512) * 100}%">${esc(f.name)}</span>`).join('')}</div></div>`).join('');
    for (const id of [...marked]) if (!fixtures.some((f) => f.id === id)) marked.delete(id);
    const probs = fixtureProblems(fixtures);
    /* „kein DMX-Ausgang“ wie die Zustands-Rahmen (statusframes.js: health.state, ausgeblendete Hinweise berücksichtigt) */
    const showIds = new Map((st.show?.fixtures || []).map((sf) => [sf.qlcId, sf.id]));
    const sfProbs = ctx.frames?.problems?.();
    const noOut = new Map();   /* betrifft das ganze Universe (steht schon oben unter ⚠) – nur aufgeklappt, nicht rot umrandet */
    for (const f of fixtures) for (const p of sfProbs?.get(showIds.get(f.id)) || []) if (p.kind === 'out') noOut.set(f.id, [...(noOut.get(f.id) || []), p.text]);
    // Tastaturfokus auf ▸ einer Zeile über das Neuzeichnen retten (sonst ginge z. B. Pfeil links nach einem Ereignis des Servers ins Leere)
    const fa = document.activeElement, keepExp = fa?.classList?.contains('fxexpbtn') && $('#fxRows').contains(fa) ? fa.closest('tr[data-id]')?.dataset.id : null;
    $('#fxRows').innerHTML = fixtures.slice().sort((a, b) => a.universe - b.universe || a.address - b.address).map((f) => {
      const bad = probs.get(f.id) || [], open = isOpen(f.id), groups = fxGroups.get(f.id) || [];
      const placed = fxPlaced ? Number.isFinite(fxPlaced[String(f.id)]?.x) : null;
      const pooled = !!f.pool, uniOpts = normalUnis();
      const poolChip = pooled ? `<span class="fxchip pool" title="${esc(t('Liegt im Vorrat: hängt gerade nicht, behält Szenenwerte, Gruppen und Platz im Raum'))}">📦 ${esc(t('im Vorrat'))}</span>` : '';
      const smart = isSmartLamp(f), type = `${esc(f.manufacturer)} ${esc(f.model)}${f.mode ? ' · ' + esc(f.mode) : ''}`;
      const end = f.address + Math.max(1, f.channels) - 1;
      const kv = (label, value, cls = '') => `<div class="fxkv ${cls}"><span class="k">${esc(label)}</span><span class="v">${value}</span></div>`;
      return `<tr data-id="${f.id}" class="${conflicts.has(f.id) ? 'conflict' : ''} ${marked.has(f.id) ? 'marked' : ''} ${bad.length ? 'sf-bad' : ''} ${open ? 'open' : ''}">
      <td class="fxmk"><label class="mklbl"><input type="checkbox" class="mk" ${marked.has(f.id) ? 'checked' : ''} aria-label="${t('{name} markieren', { name: esc(f.name) })}"></label></td>
      <td class="fxname"><input class="name" value="${esc(f.name)}" aria-label="${t('Name')}"></td>
      <td class="dev" data-l="${esc(t('Gerät'))}"><span class="fxtype">${esc(f.manufacturer)} ${esc(f.model)}${modeCell(f)}</span>${
        groups.length || placed === false || smart || bad.length || pooled ? `<span class="fxchips">${poolChip}${bad.length ? `<span class="fxchip bad" title="${esc(bad.join(' '))}">⚠ ${esc(tn(bad.length, '1 Problem', '{n} Probleme'))}</span>` : ''}${
          smart ? `<span class="fxchip smart">🏠 ${esc(t('Smart Home'))}</span>` : ''}${
          groups.map((g) => `<span class="fxchip">${esc(g)}</span>`).join('')}${placed === false && !pooled ? `<span class="fxchip warn">${esc(t('nicht im Raum'))}</span>` : ''}</span>` : ''}</td>
      <td class="fxuni" data-l="${esc(t('Universe'))}">${uniOpts.length > 1 || pooled ? `<select class="uni" aria-label="${t('Universe')}">${uniOpts.map((u) => `<option value="${u}" ${u === f.universe ? 'selected' : ''}>${u}</option>`).join('')}<option value="pool" ${pooled ? 'selected' : ''}>📦 ${esc(t('Vorrat'))}</option></select>` : f.universe}</td>
      <td class="fxaddr" data-l="${esc(t('Adresse'))}">${pooled ? `<span class="muted" title="${esc(t('Im Vorrat liegen die Adressen lückenlos hintereinander – sie vergibt das Pult.'))}">${esc(t('im Vorrat'))}</span>` : `<input class="addr" type="number" min="1" max="512" value="${f.address}" aria-label="${t('Adresse')}"><span class="fxrange muted">${f.address}–${end}</span>`}</td>
      <td class="fxch" data-l="${esc(t('Kanäle'))}">${f.channels}</td>
      <td class="nowrap fxact"><div class="fxacts"><button data-ident="${f.id}" title="${t('Lampe blinken lassen, um sie im Raum zu finden')}">💡</button><button data-chan="${f.id}" title="${t('Kanal-Eigenschaften: Überblenden, HTP/LTP, Kennlinie')}">⚙</button><button data-repl="${f.id}" data-role="technician" title="${t('Gerät ersetzen: anderer Gerätetyp, Szenen werden umgerechnet')}">⇄</button><button data-type="${f.id}" data-role="technician" title="${t('Gerätetyp ansehen/ändern (Modi und Kanäle)')}">✎</button><button data-dup="${f.id}" data-role="technician" title="${t('Duplizieren: Kopien dieser Lampe anlegen')}" aria-label="${esc(t('„{name}“ duplizieren', { name: f.name }))}">⧉<span class="dlbl"> ${t('Duplizieren')}</span></button>${f.replaced ? `<button data-replundo="${f.id}" data-role="technician" title="${t('Ersetzen rückgängig machen (alter Gerätetyp, alte Szenenwerte)')}">↶</button>` : ''}<button data-del="${f.id}" title="${t('Gerät löschen')}"><span class="lbl">${t('Löschen')}</span><span class="ico">✕</span></button></div></td>
      <td class="fxsum"><span class="fxsumtype">${type}</span><span class="fxsumaddr">${pooled ? poolChip : `<b>U${f.universe} · ${f.address}</b>`} <span class="muted">${esc(tn(f.channels, '1 Kanal', '{n} Kanäle'))}</span>${
        smart ? ` <span class="fxchip smart" title="${esc(t('Smart-Home-Lampe (Philips Hue)'))}">🏠</span>` : ''}${bad.length ? ` <span class="fxbad" title="${esc(bad.join(' '))}">⚠ ${esc(tn(bad.length, '1 Problem', '{n} Probleme'))}</span>` : ''}</span></td>
      <td class="fxexp"><button type="button" class="quiet fxexpbtn" aria-expanded="${open}" aria-label="${esc(t('Details zu „{name}“', { name: f.name }))}" title="${esc(t('Details zeigen'))}">${open ? '▾' : '▸'}</button></td>
      <td class="fxinfo">${kv(t('Gruppen'), groups.length ? groups.map(esc).join(', ') : `<span class="muted">${esc(t('keine'))}</span>`)}${
        placed === null || pooled ? '' : kv(t('Im Raum'), placed ? esc(t('platziert')) : `<span class="fxwarn">${esc(t('noch nicht platziert'))}</span>`)}${
        pooled ? kv(t('Vorrat'), esc(t('Hängt gerade nicht. Szenenwerte, Gruppen und Platz im Raum bleiben erhalten.'))) : ''}${
        smart ? kv(t('Smart Home'), esc(t('Smart-Home-Lampe (Philips Hue)'))) : ''}${
        bad.length || noOut.has(f.id) ? kv(t('Probleme'), [...bad, ...(noOut.get(f.id) || [])].map((b) => `<span class="fxbadline">⚠ ${esc(b)}</span>`).join(''), 'bad') : ''}</td></tr>`;
    }).join('')
      || `<tr><td colspan="7">${emptyCard({ icon: '💡', title: t('Noch keine Geräte'),
        text: t('Noch keine Geräte. Mit „＋ Gerät hinzufügen“ aus der Bibliothek wählen.') + ' ' + t('Jede Lampe bekommt eine DMX-Adresse – so weiß das Pult, welche Lampe welche Kanäle hat. Schneller geht es per Sprache: „Drei LED-Pars ab Adresse 1“.'),
        actions: [{ attrs: 'data-rigwizard', label: '🪄 ' + t('In 5 Minuten zum Licht …'), primary: true }, { attrs: 'data-proxy="#fxAdd"', label: '＋ ' + t('Erstes Gerät hinzufügen') }, { attrs: 'data-proxy="#fxVoice"', label: '🎙 ' + t('Per Sprache / Text') }], topic: 'Geräte' })}</td></tr>`;
    renderMarks();
    if (keepExp) $('#fxRows').querySelector(`tr[data-id="${keepExp}"] .fxexpbtn`)?.focus();
    pgrid.set(fixtures, universes, pool);
    $('#fxInfo').textContent = tn(fixtures.length, '1 Gerät', '{n} Geräte') + (conflicts.size ? ' · ' + t('{n} mit Adresskonflikt', { n: conflicts.size }) : '');
  }

  // ---------------------------------------------------------------- Tabelle: Name/Adresse ändern, löschen
  $('#fxRows').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const f = fixtures.find((x) => x.id === Number(tr.dataset.id)); if (!f) return;
    const params = { id: f.id, rev: f.rev };
    if (e.target.classList.contains('name')) params.name = e.target.value.trim();
    if (e.target.classList.contains('addr')) params.address = Number(e.target.value);
    if (e.target.classList.contains('uni') && e.target.value === 'pool') {   /* in den Vorrat (ldcapi_pool.cpp) */
      try { await api.call('fixture.pool', { ids: [f.id] }); } catch (err) { banner(err.message, 'bad'); }
      load(); return;
    }
    if (e.target.classList.contains('uni')) {
      params.universe = Number(e.target.value);
      const a = nextFreeAddress(fixtures.filter((x) => x.id !== f.id), params.universe, f.channels);
      if (a) params.address = a;
    }
    if (e.target.classList.contains('mode')) {
      params.mode = e.target.value;
      if (!(await uiConfirm(t('„{name}“ auf den Modus „{mode}“ umstellen? Werte für Kanäle, die es dann nicht mehr gibt, werden aus den Szenen entfernt. Das lässt sich nicht rückgängig machen.', { name: f.name, mode: params.mode }), { danger: true, ok: t('Umstellen') }))) { load(); return; }
    }
    try {
      await api.call('fixture.update', params);
    } catch (err) {
      if (err.code === 'conflict' && (await uiConfirm(t('{error}:\n{list}\nTrotzdem ändern?', { error: err.message, list: (err.data?.conflicts || []).map((c) => t('„{name}“ ({address})', { name: c.name, address: c.address })).join(', ') }), { ok: t('Trotzdem ändern') }))) {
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
      $('#chTitle').textContent = t('Kanäle – {name}', { name: f?.name || '' });
      const can = api.can('technician') ? '' : 'disabled';
      $('#chRows').innerHTML = r.channels.map((c) => `<tr data-i="${c.index}"><td>${c.index + 1}</td><td>${esc(c.name)}</td>
        <td><input type="checkbox" data-k="canFade" ${c.canFade ? 'checked' : ''} ${can} aria-label="${t('Überblenden')}"></td>
        <td><select data-k="precedence" ${can} aria-label="${t('Vorrang')}"><option value="auto">${t('automatisch ({mode})', { mode: c.defaultPrecedence.toUpperCase() })}</option>
          ${c.intensity ? `<option value="ltp" ${c.precedence === 'ltp' ? 'selected' : ''}>LTP</option>` : `<option value="htp" ${c.precedence === 'htp' ? 'selected' : ''}>HTP</option>`}</select></td>
        <td><select data-k="modifier" ${can} aria-label="${t('Kennlinie')}"><option value="">–</option>${r.modifiers.map((m) => `<option ${c.modifier === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></td></tr>`).join('');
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
    const dup = e.target.closest('button[data-dup]')?.dataset.dup;
    if (dup !== undefined) { openDup([Number(dup)]); return; }
    const ty = e.target.closest('button[data-type]')?.dataset.type;
    if (ty !== undefined) { const f = fixtures.find((x) => x.id === Number(ty)); if (f) { showSub('types'); types.select(f.manufacturer, f.model); } return; }
    const repl = e.target.closest('button[data-repl]')?.dataset.repl;
    if (repl !== undefined) { openReplace(fixtures.find((x) => x.id === Number(repl))); return; }
    const ru = e.target.closest('button[data-replundo]')?.dataset.replundo;
    if (ru !== undefined) {
      const f = fixtures.find((x) => x.id === Number(ru));
      if (!(await uiConfirm(t('„{name}“ wieder zum alten Gerätetyp machen? Die Szenenwerte von vor dem Ersetzen kommen zurück.', { name: f?.name }), { danger: true, ok: t('Rückgängig machen') }))) return;
      try { await api.call('fixture.replace.undo', { id: Number(ru) }); banner(t('„{name}“: Ersetzen rückgängig gemacht.', { name: f?.name })); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
      load(); return;
    }
    const id = e.target.closest('button[data-del]')?.dataset.del; if (id === undefined) return;
    const f = fixtures.find((x) => x.id === Number(id));
    if (!(await uiConfirm(t('Gerät „{name}“ löschen? Seine Werte in Szenen werden mit entfernt (Rückgängig über ☰).', { name: f?.name }), { danger: true, ok: t('Löschen') }))) return;
    try { await api.call('fixture.remove', { id: Number(id) }); } catch (err) { banner(err.message, 'bad'); }
    load();
  });

  // ---------------------------------------------------------------- Mehrere Lampen markieren (z. B. gemeinsam ersetzen)
  const marked = new Set();
  function renderMarks() {
    $('#fxSelBar').hidden = !marked.size;
    $('#fxSelN').textContent = t('{n} markiert:', { n: marked.size });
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
  $('#fxSelDup').onclick = () => openDup([...marked]);
  $('#fxSelPool').onclick = async () => {
    const ids = fixtures.filter((f) => marked.has(f.id) && !f.pool).map((f) => f.id);
    if (!ids.length) { banner(t('Die markierten Lampen liegen schon im Vorrat.')); setTimeout(() => banner(''), 2500); return; }
    try {
      await api.call('fixture.pool', { ids });
      banner(tn(ids.length, '1 Lampe liegt jetzt im Vorrat.', '{n} Lampen liegen jetzt im Vorrat.') + ' ' + t('Rückgängig über ☰.')); setTimeout(() => banner(''), 4000);
    } catch (err) { banner(err.message, 'bad'); }
    load();
  };
  /** Duplizieren-Dialog (fxdup.js) für eine oder mehrere Lampen */
  function openDup(ids) {
    openDuplicate({ api, banner, fixtures, ids, universes, pool, groupsOf: fxGroups, placed: fxPlaced, onDone: () => load() });
  }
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
    $('#frTitle').textContent = t('Gerät ersetzen – {name}', { name: f.name });
    $('#frFrom').textContent = tn(f.channels, 'Bisher: {type} (1 Kanal), Universe {u}, Adresse {address}.', 'Bisher: {type} ({n} Kanäle), Universe {u}, Adresse {address}.', { type: `${f.manufacturer} ${f.model}${f.mode ? ' · ' + f.mode : ''}`, u: f.universe, address: f.address });
    $('#frSearch').value = ''; $('#frHits').innerHTML = ''; $('#frChosen').textContent = t('Noch kein neues Gerät gewählt.');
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
      || `<p class="muted small">${t('Keine weiteren Lampen.')}</p>`;
    $('#frMultiSum').textContent = repl.others.size ? t('Weitere Lampen mit ersetzen: {n} gewählt', { n: repl.others.size }) : t('Weitere Lampen mit ersetzen');
    $('#frTitle').textContent = repl.others.size ? t('Gerät ersetzen – {name} und {n} weitere', { name: f.name, n: repl.others.size }) : t('Gerät ersetzen – {name}', { name: f.name });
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
      const generic = 'generic dimmer'.includes(q.toLowerCase().trim()) ? `<button type="button" data-generic="1"><b>Generic Dimmer</b> <small>${t('einfache Dimmer, Kanalzahl frei')}</small></button>` : '';
      $('#frHits').innerHTML = generic + r.items.map((i, n) => `<button type="button" data-hit="${n}"><b>${esc(i.model)}</b> <small>${esc(i.manufacturer)}${i.user ? ' · ' + t('eigene') : ''}</small></button>`).join('')
        + (r.total > r.items.length ? `<p class="muted small">${t('{n} Treffer – Suche eingrenzen', { n: r.total })}</p>` : '') + (r.total || generic ? '' : `<p class="muted small">${t('Nichts gefunden.')}</p>`);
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
        $('#frMode').innerHTML = m.modes.map((x) => `<option value="${esc(x.name)}">${tn(x.channels, '{name} (1 Kanal)', '{name} ({n} Kanäle)', { name: esc(x.name) })}</option>`).join('');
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
    $('#frOk').disabled = true; $('#frPreview').innerHTML = `<p class="muted small">${t('Prüfe …')}</p>`;
    let r;
    try { r = await api.call('fixture.replace', { ...replParams(), dryRun: true }); }
    catch (err) { if (my === repl.seq) $('#frPreview').innerHTML = `<p class="bad small">${esc(err.message)}</p>`; return; }
    if (my !== repl.seq) return;
    repl.report = r;
    const li = (cls, html) => `<li class="${cls}">${html}</li>`;
    const CH = { red: t('Rot'), green: t('Grün'), blue: t('Blau'), white: t('Weiß'), amber: 'Amber', uv: 'UV', dimmer: 'Dimmer', 'master dimmer': 'Dimmer', pan: 'Pan', tilt: 'Tilt',
      cyan: 'Cyan', magenta: 'Magenta', yellow: t('Gelb'), lime: 'Lime', 'warm white': t('Warmweiß'), 'cold white': t('Kaltweiß'), 'cool white': t('Kaltweiß'), strobe: t('Stroboskop'), shutter: 'Shutter' };
    const de = (n) => CH[String(n).toLowerCase()] || n;
    const items = [];
    const byIndex = r.mapping === 'index';
    items.push(li('', `<b>${t('Zuordnung:')}</b> <label class="chk inline"><input type="radio" name="frMap" value="meaning" ${byIndex ? '' : 'checked'}> ${t('nach Bedeutung (Rot → Rot)')}</label>
      <label class="chk inline"><input type="radio" name="frMap" value="index" ${byIndex ? 'checked' : ''}> ${t('nach Kanalnummer (1 → 1)')}</label>`));
    items.push(li('ok', `✓ <b>${t('Übernommen:')}</b> ${r.mapped.length ? r.mapped.map((m) => byIndex ? esc(`${m.fromIndex + 1} → ${m.toIndex + 1} (${de(m.to)})`) : esc(de(m.from) === de(m.to) ? de(m.from) : `${de(m.from)} → ${de(m.to)}`)).join(', ') : t('nichts')}`));
    if (!byIndex && r.manyToOne > 0) items.push(li('warn', '⚠ ' + t('{n} Kanäle landen auf demselben Kanal – ihre Werte würden zusammengelegt. Hat die alte Lampe keine echte Kanalbedeutung (z. B. „Generic“), lieber <b>nach Kanalnummer</b> zuordnen.', { n: r.manyToOne + 1 })));
    if (r.dropped.length) items.push(li('warn', '⚠ ' + t('<b>Fällt weg</b> (in Szenen benutzt): {list}', { list: r.dropped.map((d) => esc(de(d.name)) + (d.note ? ` <small>(${esc(tServer(d.note))})</small>` : '')).join(', ') })));
    if (r.filled.length) items.push(li('ok', '＋ ' + t('<b>Ergänzt:</b> {list} – in Szenen mit Licht geöffnet, damit die Lampe nicht dunkel bleibt', { list: r.filled.map((x) => esc(de(x.name))).join(', ') })));
    const nFn = r.scenes + r.sequences;
    const scTxt = tn(r.scenes, '1 Szene', '{n} Szenen'), sqTxt = tn(r.sequences, '1 Sequenz', '{n} Sequenzen');
    items.push(li('', `${nFn ? (r.sequences ? tn(nFn, '{scenes} und {sequences} wird umgerechnet.', '{scenes} und {sequences} werden umgerechnet.', { scenes: scTxt, sequences: sqTxt })
      : tn(nFn, '{scenes} wird umgerechnet.', '{scenes} werden umgerechnet.', { scenes: scTxt })) : t('In keiner Szene benutzt.')} ${t('Kanäle: {from} → {to}.', { from: r.from.channels, to: r.to.channels })}`));
    if (r.groups.length) items.push(li('warn', '⚠ ' + t('Gruppe {list}: andere Anzahl Köpfe – Anordnung für RGB-Muster prüfen', { list: r.groups.map(esc).join(', ') })));
    if (r.efx.length) items.push(li('warn', '⚠ ' + t('Bewegung {list}: bitte prüfen', { list: r.efx.map(esc).join(', ') })));
    if (r.running) items.push(li('warn', '⚠ ' + t('Laufende Szenen und Abläufe werden dabei gestoppt.')));
    let dmx = '';
    if (r.conflicts.length) {
      dmx = `<div class="frdmx"><p class="bad small">⚠ ${t('<b>DMX-Adressen überschneiden sich</b> mit {list} – die neue Lampe hat {n} Kanäle ab Adresse {address}.', { list: r.conflicts.map((c) => t('„{name}“ ({address})', { name: esc(c.name), address: c.address })).join(', '), n: r.to.channels, address: r.address })}</p>
        ${r.suggestAddress > 0 ? `<label class="chk"><input type="radio" name="frAddr" value="${r.suggestAddress}" checked><span>${t('auf die freie Adresse <b>{address}</b> legen (an der Lampe umstellen!)', { address: r.suggestAddress })}</span></label>` : ''}
        <label class="chk"><input type="radio" name="frAddr" value="keep" ${r.suggestAddress > 0 ? '' : 'checked'}><span>${t('Adresse {address} lassen – Überschneidung später im DMX-Plan lösen', { address: r.address })}</span></label></div>`;
    }
    // weitere Lampen: je eine Vorschau (gleiche Einstellungen), Konflikte zusammengefasst
    let multi = '';
    if (repl.others.size) {
      const rs = await Promise.all([...repl.others].map((oid) => api.call('fixture.replace', { ...replParams(), id: oid, dryRun: true }).then((x) => ({ oid, x }), (err) => ({ oid, err }))));
      if (my !== repl.seq) return;
      const nm = (oid) => esc(fixtures.find((x) => x.id === oid)?.name || '#' + oid);
      const bad = rs.filter((x) => x.err), conf = rs.filter((x) => x.x?.conflicts.length);
      const scenes = rs.reduce((n, x) => n + (x.x ? x.x.scenes + x.x.sequences : 0), 0);
      multi = `<ul class="frlist"><li class="ok">＋ ${scenes ? tn(rs.length, '<b>Außerdem 1 weitere Lampe</b> mit denselben Einstellungen ({count}× Szenen/Sequenzen umgerechnet).', '<b>Außerdem {n} weitere Lampen</b> mit denselben Einstellungen ({count}× Szenen/Sequenzen umgerechnet).', { count: scenes })
        : tn(rs.length, '<b>Außerdem 1 weitere Lampe</b> mit denselben Einstellungen.', '<b>Außerdem {n} weitere Lampen</b> mit denselben Einstellungen.')}</li>
        ${conf.length ? `<li class="warn">⚠ ${t('Adressen überschneiden sich bei {list} – sie behalten ihre Adresse, bitte danach im DMX-Plan prüfen.', { list: conf.map((x) => nm(x.oid)).join(', ') })}</li>` : ''}
        ${bad.length ? `<li class="warn">⚠ ${t('Nicht möglich: {list} – wird übersprungen.', { list: bad.map((x) => `${nm(x.oid)} (${esc(x.err.message)})`).join(', ') })}</li>` : ''}</ul>`;
      repl.multi = rs;
    } else repl.multi = [];
    $('#frPreview').innerHTML = `<ul class="frlist">${items.join('')}</ul>${dmx}${multi}<p class="small muted">${t('Rückgängig: ↶ in der Gerätetabelle (je Lampe).')}</p>`;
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
      const head = { name: r.fixture.name, type: `${r.fixture.manufacturer} ${r.fixture.model}` };
      banner((ok ? tn(ok, '„{name}“ und 1 weitere Lampe sind jetzt {type}', '„{name}“ und {n} weitere Lampen sind jetzt {type}', head) : t('„{name}“ ist jetzt {type}', head))
        + (r.scenes ? ' – ' + t('Szenen umgerechnet') : '') + (r.conflicts.length && p.force ? ' · ⚠ ' + t('DMX-Adressen prüfen') : '') + (failed.length ? ' · ⚠ ' + t('nicht ersetzt: {list}', { list: failed.join('; ') }) : '')
        + '. ' + t('Rückgängig: ↶ in der Tabelle.'), (r.conflicts.length && p.force) || failed.length ? 'bad' : '');
      setTimeout(() => banner(''), 8000);
    } catch (err) { banner(t('Ersetzen: {error}', { error: err.message }), 'bad'); }
    repl = null;
    load();
  });

  // ---------------------------------------------------------------- Gerät hinzufügen
  let chosen = null;  // { manufacturer, model, modes: [{name, channels}] } oder { generic: true }
  let searchTimer = null;
  function openAdd() {
    chosen = null;
    $('#faSearch').value = ''; $('#faHits').innerHTML = ''; $('#faChosen').textContent = t('Noch kein Gerät gewählt.');
    $('#faMode').innerHTML = ''; $('#faName').value = ''; $('#faQty').value = 1; $('#faGap').value = 0; $('#faMsg').textContent = '';
    $('#faUni').innerHTML = normalUnis().map((u) => `<option value="${u}">Universe ${u}</option>`).join('');
    $('#faChWrap').hidden = true;
    $('#dlgFxAdd').showModal();
    $('#faSearch').focus();
    search('');
  }
  let searchSeq = 0;
  async function search(q) {
    const n = ++searchSeq;
    try {
      const r = await api.call('library.search', { q, limit: 60 });
      if (n !== searchSeq) return;   // inzwischen weitergetippt: eine ältere (langsamere) Antwort überschreibt die Treffer nicht
      const generic = 'generic dimmer'.includes(q.toLowerCase().trim()) ? `<button type="button" data-generic="1"><b>Generic Dimmer</b> <small>${t('einfache Dimmer, Kanalzahl frei')}</small></button>` : '';
      $('#faHits').innerHTML = generic + r.items.map((i, n) => `<button type="button" data-hit="${n}"><b>${esc(i.model)}</b> <small>${esc(i.manufacturer)}${i.user ? ' · ' + t('eigene') : ''}</small></button>`).join('')
        + (r.total > r.items.length ? `<p class="muted small">${t('{n} Treffer – Suche eingrenzen', { n: r.total })}</p>` : '') + (r.total || generic ? '' : `<p class="muted small">${t('Nichts gefunden.')}</p>`);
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
        $('#faMode').innerHTML = m.modes.map((x) => `<option value="${esc(x.name)}">${tn(x.channels, '{name} (1 Kanal)', '{name} ({n} Kanäle)', { name: esc(x.name) })}</option>`).join('');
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
    if (a) { $('#faAddr').value = a; $('#faMsg').textContent = t('Vorschlag: erste freie Adresse {address}.', { address: a }); $('#faMsg').className = 'small ok'; }
    else { $('#faMsg').textContent = t('In diesem Universe ist dafür kein Platz mehr frei.'); $('#faMsg').className = 'small bad'; }
  }
  for (const id of ['#faMode', '#faUni', '#faQty', '#faGap', '#faChannels']) $(id).addEventListener('change', suggest);
  $('#dlgFxAdd').addEventListener('close', async () => {
    if ($('#dlgFxAdd').returnValue !== 'ok') return;
    if (!chosen) { banner(t('Bitte zuerst ein Gerät aus der Liste wählen.'), 'bad'); return; }
    const params = { manufacturer: chosen.manufacturer, model: chosen.model, mode: $('#faMode').value, name: $('#faName').value.trim() || chosen.model,
      universe: Number($('#faUni').value), address: Number($('#faAddr').value), quantity: Number($('#faQty').value) || 1, gap: Number($('#faGap').value) || 0 };
    if (chosen.generic) params.channels = channelsOf();
    try {
      const r = await api.call('fixture.add', params);
      banner(tn(r.fixtures.length, '1 Gerät hinzugefügt.', '{n} Geräte hinzugefügt.')); setTimeout(() => banner(''), 3000);
    } catch (err) {
      if (err.code === 'conflict' && (await uiConfirm(t('{error}:\n{list}\nTrotzdem hinzufügen?', { error: err.message, list: (err.data?.conflicts || []).map((c) => t('„{name}“ ({address})', { name: c.name, address: c.address })).join(', ') }), { ok: t('Trotzdem hinzufügen') }))) {
        try { await api.call('fixture.add', { ...params, force: true }); } catch (e2) { banner(e2.message, 'bad'); }
      } else banner(t('Hinzufügen: {error}', { error: err.message }), 'bad');
    }
    load();
  });
  $('#fxAdd').onclick = openAdd;
  const voiceFx = mountVoiceFx({ api, $, esc, banner, getFixtures: () => fixtures, universes: () => universes, reload: () => load() });
  $('#fxVoice').onclick = () => voiceFx.open();
  window.ldcVoiceFx = voiceFx;   // für Tests
  $('#fxPrint').onclick = () => openPrint(api, banner, { st, what: 'project' });
  // eigenes Gerät: Definition speichern, dann im Hinzufügen-Dialog direkt auswählen
  const fixtureDef = mountFixtureDef(ctx, async (def) => {
    openAdd();
    $('#faSearch').value = def.model;
    await search(def.model);
    const n = ($('#faHits').items || []).findIndex((i) => i.manufacturer === def.manufacturer && i.model === def.model);
    if (n >= 0) $('#faHits').querySelector(`button[data-hit="${n}"]`)?.click();
    else $('#faMsg').textContent = t('Gespeichert, aber nicht in der Bibliothek gefunden – bitte Suche nutzen.');
  });
  $('#faOwn').onclick = () => { $('#dlgFxAdd').close('cancel'); fixtureDef.open(); };
  const types = mountDeviceTypes(ctx, { onNew: () => fixtureDef.open() });
  // Patchliste als CSV (Semikolon, UTF-8 mit BOM – öffnet direkt in Excel/LibreOffice mit Umlauten)
  $('#fxCsv').onclick = async () => {
    const list = fixtures.length ? fixtures : await api.call('fixture.list');
    const groupsOf = new Map();
    for (const g of await api.call('group.list').catch(() => [])) for (const id of g.fixtures) groupsOf.set(id, [...(groupsOf.get(id) || []), g.name]);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [[t('Universe'), t('Adresse'), t('bis'), t('Kanäle'), t('Name'), t('Hersteller'), t('Modell'), t('Modus'), t('Gruppen')]]
      .concat(list.slice().sort((a, b) => a.universe - b.universe || a.address - b.address)
        .map((f) => [f.universe, f.address, f.address + f.channels - 1, f.channels, f.name, f.manufacturer, f.model, f.mode, (groupsOf.get(f.id) || []).join(', ')]));
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n') + '\r\n';
    const info = await api.call('project.info').catch(() => ({}));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = t('Patchliste {name}.csv', { name: info.name || t('Projekt') });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------------------------------------------------------------- Unterbereiche
  function showSub(name) {
    if (drawerOpen()) closeDrawer('away');   /* Schublade (Szenen-Editor über dem Lied) beim Wechsel der Unterseite schließen */
    if (name !== sub) window.ldcNav?.({ area: 'setup', sub: name });   // Zurück-Taste: vorheriger Unterbereich
    sub = name; localStorage.setItem(SUB_PREF, name);
    for (const b of document.querySelectorAll('#setupNav button')) b.classList.toggle('on', b.dataset.sub === name);
    $('#areaSetup').dataset.ac = document.querySelector(`#setupNav button[data-sub="${CSS.escape(name)}"]`)?.dataset.ac || 'sys';   /* Bereichsfarbe der Unterseite */
    { /* gewählten Eintrag in der Navigation sichtbar halten (nur die Navigation scrollt, nicht die Seite) */
      const nav = $('#setupNav'), on = nav.querySelector('button.on');
      if (on && nav.scrollHeight > nav.clientHeight) {
        const top = on.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop, bottom = top + on.offsetHeight;
        if (top < nav.scrollTop) nav.scrollTop = top - 8; else if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight + 8;
      } }
    $('#setupNavSel').value = name;
    $('#setupHome').hidden = name !== 'home';
    $('#setupPatch').hidden = name !== 'patch'; $('#setupScenes').hidden = name !== 'scenes'; $('#setupGroups').hidden = name !== 'groups';
    $('#setupIo').hidden = name !== 'io'; $('#setupMatrix').hidden = name !== 'matrix';
    $('#setupEfx').hidden = name !== 'efx'; $('#setupColl').hidden = name !== 'coll';
    $('#setupPal').hidden = name !== 'pal'; $('#setupSched').hidden = name !== 'sched'; $('#setupFn').hidden = name !== 'fn'; $('#setupDmx').hidden = name !== 'dmx'; $('#setupShow').hidden = name !== 'show'; $('#setupScript').hidden = name !== 'script'; $('#setupMedia').hidden = name !== 'media';
    $('#setupChaser').hidden = name !== 'chaser'; $('#setupSeq').hidden = name !== 'seq';
    $('#setupPlanner').hidden = name !== 'planner'; $('#setupSongs').hidden = name !== 'songs'; $('#setupPresent').hidden = name !== 'present'; $('#setupTypes').hidden = name !== 'types';
    if (name !== 'dmx') dmx.hide();
    if (name !== 'io') inputs.hide();
    if (name !== 'pal') pal.hide();
    $('#setupSmart').hidden = name !== 'smart';
    if (name !== 'smart') smart.hide();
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
    else if (name === 'songs') songs.show();
    else if (name === 'types') types.show();
    else if (name === 'present') service.showPresent();
    else if (name === 'efx') efx.show();
    else if (name === 'coll') coll.show();
    else if (name === 'smart') smart.show();
    else if (name === 'scenes') scenes.show(); else if (name === 'groups') loadGroups(); else if (name === 'io') { loadIo(); inputs.show(); emergency.show(); }
    else if (name !== 'home') load();   /* Startseite zeichnet orient.js (Ereignis ldc:place) */
    window.dispatchEvent(new Event('ldc:place'));
  }
  // ---------------------------------------------------------------- Orientierung (Redesign R3, orient.js): wo bin ich, Absprünge
  const navLabel = (n) => document.querySelector(`#setupNav button[data-sub="${CSS.escape(n)}"]`)?.textContent.replace(/^⌂\s*/, '').trim() || n;
  const FN_SUBS = { scenes: '#scList', matrix: '#mxList', efx: null, coll: null, chaser: null, seq: null, show: null, script: null };
  /** gewählter Eintrag im Unterbereich als Brotkrumen [{label, go}] */
  function where(n = sub) {
    if (n === 'songs') return songs.where();
    if (n === 'scenes') return scenes.where();
    const panel = document.querySelector('#areaSetup > .sub:not([hidden])');
    if (!panel) return [];
    if (n === 'groups') return group ? [{ label: group.name, go: { group: group.id } }] : [];
    if (n === 'types') { const b = panel.querySelector('[data-pick].on'); return b ? [{ label: b.textContent.trim().split('\n')[0].trim().slice(0, 60), go: { sub: 'types' } }] : []; }
    if (!(n in FN_SUBS)) return [];
    const sel = panel.querySelector(':scope > .row [data-sel], [data-sel]');
    const id = sel?.tagName === 'SELECT' ? (sel.value === '' ? NaN : Number(sel.value)) : Number(panel.querySelector('button.on[data-id]')?.dataset.id);   /* „(noch kein …)“ ist kein Eintrag */
    const f = Number.isInteger(id) && id >= 0 ? (st.fnList || []).find((x) => x.id === id) : null;
    return f ? [{ label: f.name, go: { fn: f.id, raw: true } }] : [];
  }
  let wantGroup = null;
  /* breite Bildschirme: die Navigation links scrollt für sich – so hoch wie der sichtbare Einrichten-Bereich */
  const areaEl = $('#areaSetup');
  const fitNav = () => { if (areaEl.clientHeight) areaEl.style.setProperty('--setupH', areaEl.clientHeight + 'px'); };
  if (window.ResizeObserver) new ResizeObserver(fitNav).observe(areaEl);
  addEventListener('resize', fitNav);
  $('#setupNav').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) showSub(b.dataset.sub); });
  // Handy: dieselbe Navigation als Auswahlfeld (Gruppen als optgroup)
  // (eigenes Auswahlfeld uiselect.js: Streifen in der Bereichsfarbe, Handy als Blatt von unten)
  $('#setupNavSel').innerHTML = `<option value="home" data-ac="sys">${esc(document.querySelector('#setupNav button[data-sub="home"]').textContent)}</option>` + [...document.querySelectorAll('#setupNav .navgrp')].map((g) => `<optgroup label="${esc(g.querySelector('small').textContent)}">${
    [...g.querySelectorAll('button[data-sub]')].map((b) => `<option value="${b.dataset.sub}" data-ac="${esc(b.dataset.ac || 'sys')}">${esc(b.textContent)}</option>`).join('')}</optgroup>`).join('');
  uiSelect($('#setupNavSel'), { title: t('Einrichten') });
  $('#setupNavSel').addEventListener('change', (e) => showSub(e.target.value));

  // ---------------------------------------------------------------- Gruppen
  const chgroups = mountChgroups(ctx, $('#chGroups'));   // Kanalgruppen unter den Gruppen
  let groups = [], group = null;
  async function loadGroups(redraw = true) {
    try {
      const [g, fx] = await Promise.all([api.call('group.list'), api.call('fixture.list')]);
      groups = g; fixtures = fx;
      chgroups.load(groups);
      if (wantGroup !== null) { group = groups.find((x) => x.id === wantGroup) || group; wantGroup = null; }
      if (group) group = groups.find((x) => x.id === group.id) || null;
      $('#grList').innerHTML = groups.map((x) => `<li><button data-gid="${x.id}" class="${group?.id === x.id ? 'on' : ''}">${esc(x.name)} <small class="muted">${x.fixtures.length}</small></button></li>`).join('')
        || `<li class="muted small">${t('Noch keine Gruppen.')}</li>`;
      if (!groups.length) renderedGroup = '-';   /* leere Karte neu zeichnen, sobald es Gruppen gibt */
      $('#grInfo').textContent = tn(groups.length, '1 Gruppe', '{n} Gruppen');
      if (redraw) renderGroup();
      else if (group) grid.set(group, fixtures);   // Raster immer auf dem neuesten Stand (auch ohne Neuzeichnen der Auswahl)
    } catch (e) { if (e.code !== 'closed') banner(t('Gruppen: {error}', { error: e.message }), 'bad'); }
  }
  let renderedGroup = '';
  // Anordnung (Raster) der Gruppe – gemeinsames Modul, auch im Editor für RGB-Muster
  const gridBox = document.createElement('div');
  const grid = mountGroupGrid(ctx, gridBox, { preview: true, onChange: (g) => { group = g; } });
  /** Szenen mit Lampen dieser Gruppe als Absprung-Chips (Redesign R3) */
  function groupScenes(g) {
    const keys = new Set(g.fixtures.map((id) => 'fx' + id));
    const list = (st.show?.functions || []).filter((f) => f.type === 'scene' && Number.isInteger(f.qlcFid) && Object.keys(f.values || {}).some((k) => keys.has(k)))
      .map((f) => (st.fnList || []).find((x) => x.id === f.qlcFid)).filter((f) => f && f.type === 'Scene');
    if (!list.length) return '';
    return `<div class="jchips usedby" id="grUsedBy"><span class="muted small">${t('Szenen mit Lampen dieser Gruppe:')}</span>${list.slice(0, 12).map((f) => jumpChip({ fn: f.id }, f.name, 'Scene')).join('')}${list.length > 12 ? `<span class="muted small">+${list.length - 12}</span>` : ''}</div>`;
  }
  function renderGroup() {
    const el = $('#grEdit');
    // nur neu zeichnen, wenn sich Gruppe, Name oder Mitglieder geändert haben (sonst gehen schnelle Klicks verloren)
    const key = group ? JSON.stringify([group.id, group.name, [...group.fixtures].sort(), fixtures.map((f) => f.id + f.name)]) : '';
    if (group) grid.set(group, fixtures);   // Raster aktualisiert sich selbst
    if (key && key === renderedGroup && el.querySelector('.grfx')) return;
    renderedGroup = key;
    if (!group) { el.innerHTML = groups.length ? `<p class="muted">${t('Links eine Gruppe wählen oder eine neue anlegen. Gruppen fassen Lampen zusammen, z. B. „Altar“ oder „Wände“ – für Fader, Szenen und Effekte.')}</p>`
      : emptyCard({ icon: '🧩', title: t('Noch keine Gruppen'), text: t('Links eine Gruppe wählen oder eine neue anlegen. Gruppen fassen Lampen zusammen, z. B. „Altar“ oder „Wände“ – für Fader, Szenen und Effekte.') + ' ' + t('Am schnellsten: vorschlagen lassen (je Lampentyp, links/rechts, vorne/hinten).'),
        actions: [{ attrs: 'data-proxy="#grSuggest"', label: '✨ ' + t('Vorschlagen …'), primary: true }, { attrs: 'data-proxy="#grNew"', label: '＋ ' + t('Erste Gruppe anlegen') }], topic: 'Gruppen' }); return; }
    el.innerHTML = `${edHead({ name: `<input id="grName" value="${esc(group.name)}" aria-label="${t('Name der Gruppe')}" maxlength="60" translate="no">`,
        more: moreMenu([mi('id="grDel"', '🗑', t('Löschen'), t('Gruppe löschen – die Lampen bleiben erhalten'), 'danger')], t('Weitere Aktionen für diese Gruppe')) })}
      <p class="muted small">${t('Lampen der Gruppe (antippen zum Hinzufügen/Entfernen):')}</p>
      <div class="grfx">${fixtures.map((f) => `<label><input type="checkbox" value="${f.id}" ${group.fixtures.includes(f.id) ? 'checked' : ''}> ${esc(f.name)} <small class="muted">U${f.universe}·${f.address}</small></label>`).join('')}</div>
      ${groupScenes(group)}`;
    el.appendChild(gridBox);   // einmal angelegt, bleibt beim Neuzeichnen erhalten
    grid.set(group, fixtures);
  }
  $('#grList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-gid]'); if (!b) return;
    group = groups.find((x) => x.id === Number(b.dataset.gid)) || null;
    document.querySelectorAll('#grList button').forEach((x) => x.classList.toggle('on', x === b));
    renderGroup();
    window.dispatchEvent(new Event('ldc:where'));
  });
  $('#grNew').onclick = async () => {
    if (!fixtures.length) fixtures = await api.call('fixture.list').catch(() => []); // Liste evtl. noch nicht geladen
    if (!fixtures.length) { banner(t('Erst Geräte anlegen.'), 'bad'); return; }
    const name = (await uiPrompt(t('Name der neuen Gruppe:'), t('Neue Gruppe'))); if (!name) return;
    try { group = await api.call('group.create', { name, fixtures: [fixtures[0].id] }); await loadGroups(); banner(t('Gruppe angelegt – jetzt die Lampen auswählen.')); setTimeout(() => banner(''), 3000); } catch (e) { banner(e.message, 'bad'); }
  };
  $('#grSuggest').insertAdjacentHTML('afterend', infoTip(t('Gruppen fassen Lampen zusammen, z. B. „Altar“ oder „Wände“. Mit einer Gruppe färbst du in Szenen viele Lampen auf einmal, legst Fader an oder lässt RGB-Muster laufen.'), 'Gruppen'));
  $('#fxVoice').insertAdjacentHTML('afterend', infoTip(t('Hier stehen alle Lampen mit ihrer DMX-Adresse. Der DMX-Plan zeigt, welche Kanäle belegt sind; Lampen lassen sich dort auch verschieben. 💡 lässt eine Lampe blinken, damit du sie im Raum findest.'), 'Geräte'));
  $('#gmValue').insertAdjacentHTML('afterend', infoTip(t('Der Master-Regler (rechts bzw. im Bedienen) dimmt alles gemeinsam. „nur Helligkeit“ lässt Farben und Positionen in Ruhe; „begrenzt“ kappt statt anteilig zu verringern.'), 'Master'));
  $('#allOffFade').insertAdjacentHTML('afterend', infoTip(t('„Alles aus“ stoppt alle Szenen, Abläufe und Effekte und blendet in dieser Zeit aus – auch per Taste oder MIDI.'), 'Alles aus'));
  $('#grSuggest').onclick = () => openSuggest(ctx, () => loadGroups());   // ✨ Gruppen & Paletten vorschlagen (suggest.js)
  $('#grEdit').addEventListener('change', async (e) => {
    if (!group || e.target.closest('.grgrid')) return;   // Raster hat eigene Bedienung (groupgrid.js)
    try {
      if (e.target.id === 'grName') group = await api.call('group.update', { id: group.id, name: e.target.value.trim() });
      else if (e.target.type === 'checkbox' && e.target.closest('.grfx')) {
        const ids = [...document.querySelectorAll('#grEdit .grfx input:checked')].map((i) => Number(i.value));
        if (!ids.length) { banner(t('Eine Gruppe braucht mindestens eine Lampe – zum Entfernen „Löschen“.'), 'bad'); e.target.checked = true; return; }
        group = await api.call('group.update', { id: group.id, fixtures: ids });
      }
    } catch (err) { banner(err.message, 'bad'); loadGroups(); return; }
    loadGroups(false); // eigene Änderung: Auswahl nicht neu zeichnen (sonst gehen schnelle Klicks verloren)
  });
  $('#grEdit').addEventListener('click', async (e) => {
    if (!e.target.closest?.('#grDel') || !group) return;
    if (!(await uiConfirm(t('Gruppe „{name}“ löschen? Die Lampen bleiben erhalten.', { name: group.name }), { danger: true, ok: t('Löschen') }))) return;
    try { await api.call('group.delete', { id: group.id }); group = null; } catch (err) { banner(err.message, 'bad'); }
    loadGroups();
  });
  // ---------------------------------------------------------------- Ein-/Ausgänge
  let io = null;
  /** Auswahl Plugin:Leitung; none = Zeile „– keiner –“, taken = Set „Plugin:Leitung“, die das Universe schon an anderer Stelle hat */
  const lineOptions = (kind, cur, { none = true, taken = null, placeholder = '' } = {}) => {
    const opts = [];
    if (placeholder) opts.push(`<option value="" selected disabled>${esc(placeholder)}</option>`);
    else if (none) opts.push(`<option value="">${t('– keiner –')}</option>`);
    // Wert = Plugin-Nummer:Leitung (früher mit NUL getrennt – das ersetzt der HTML-Parser, der Server fand das Plugin dann nicht)
    io.plugins.forEach((p, pi) => p[kind].forEach((l) => {
      const v = `${pi}:${l.line}`;
      const on = cur && cur.plugin === p.name && cur.line === l.line;
      const dup = !on && taken?.has(`${p.name}:${l.line}`);
      opts.push(`<option value="${esc(v)}" ${on ? 'selected' : ''} ${dup ? 'disabled' : ''}>${esc(p.name)}: ${esc(l.name)}${dup ? ` (${t('schon in diesem Universe')})` : ''}</option>`);
    }));
    // Ausgang, dessen Plugin hier fehlt (z. B. „Smart Home“ in einem anderen Build): trotzdem anzeigen, damit nichts verschwindet
    if (cur && !io.plugins.some((p) => p.name === cur.plugin)) opts.push(`<option value="" selected disabled>${esc(cur.plugin)}: ${esc(cur.name || String(cur.line))} (${t('nicht vorhanden')})</option>`);
    return opts.join('');
  };
  // Netzwerk-Ausgänge (Art-Net / sACN): Ziel-IP und Universe im Netz – wie der Ausgangs-Dialog von QLC+
  let ioOpen = null;   // offene Netzwerk-Einstellungen: "<Universe>:<Index>"
  const netOut = (o) => o && (o.plugin === 'ArtNet' || o.plugin === 'E1.31');
  const netSummary = (o) => {
    const p = o.params || {};
    if (o.plugin === 'ArtNet') return `${p.outputIP || 'Broadcast'} · Uni ${p.outputUni ?? '?'}`;
    return `${Number(p.multicast ?? 1) ? 'Multicast' : p.ucastIP || 'Unicast'} · Uni ${p.universe ?? '?'}`;
  };
  function netForm(o, admin) {
    const p = o.params || {}; const dis = admin ? '' : 'disabled';
    const mode = `<label>${t('Senden')} <select data-k="transmitMode" ${dis}><option value="Full" ${p.transmitMode !== 'Partial' ? 'selected' : ''}>${t('immer alle 512 Kanäle')}</option><option value="Partial" ${p.transmitMode === 'Partial' ? 'selected' : ''}>${t('nur genutzte Kanäle')}</option></select></label>`;
    if (o.plugin === 'ArtNet') return `<div class="ioNetForm">
      <label>${t('Ziel-IP')} <input data-k="outputIP" value="${esc(p.outputIP || '')}" placeholder="${t('z. B. {ip}', { ip: '192.168.1.255' })}" inputmode="decimal" ${dis}></label>
      <label>Art-Net-Universe <input data-k="outputUni" type="number" min="0" max="32767" value="${esc(p.outputUni ?? 0)}" ${dis}></label>
      ${mode}<p class="muted hint">${t('An alle im Netz (Broadcast): Adresse mit .255 am Ende, z. B. 192.168.1.255. Universe zählt bei Art-Net ab 0.')}</p></div>`;
    const mc = Number(p.multicast ?? 1) !== 0;
    return `<div class="ioNetForm">
      <label>${t('Art')} <select data-k="multicast" ${dis}><option value="1" ${mc ? 'selected' : ''}>${t('Multicast (an alle)')}</option><option value="0" ${mc ? '' : 'selected'}>${t('Unicast (an eine IP)')}</option></select></label>
      ${mc ? '' : `<label>${t('Ziel-IP')} <input data-k="ucastIP" value="${esc(p.ucastIP || '')}" placeholder="${t('z. B. {ip}', { ip: '192.168.1.50' })}" inputmode="decimal" ${dis}></label>`}
      <label>sACN-Universe <input data-k="universe" type="number" min="1" max="63999" value="${esc(p.universe ?? 1)}" ${dis}></label>
      <label>${t('Priorität')} <input data-k="priority" type="number" min="0" max="200" value="${esc(p.priority ?? 100)}" ${dis}></label>
      ${mode}</div>`;
  }
  $('#allOffFade').addEventListener('change', async (e) => {   // Ausblendzeit „Alles aus“ (im Projekt)
    try { await api.call('project.extra.set', { key: 'allOffFadeMs', value: Number(e.target.value) }); } catch (err) { banner(err.message, 'bad'); }
  });
  $('#colorMixAuto').addEventListener('change', async (e) => {   // Weiß und Amber automatisch mitmischen (im Projekt, colormix.js)
    const value = { auto: e.target.checked };
    try { await api.call('project.extra.set', { key: 'colorMix', value }); setColorMix(value); } catch (err) { banner(err.message, 'bad'); e.target.checked = !e.target.checked; }
  });
  for (const id of ['#gmChannel', '#gmValue']) $(id).addEventListener('change', async () => {
    try { await api.call('engine.grandMaster.mode', { channelMode: $('#gmChannel').value, valueMode: $('#gmValue').value }); } catch (err) { banner(err.message, 'bad'); }
  });
  $('#ioRows').addEventListener('click', async (e) => {
    if (e.target.classList.contains('unirm')) {
      const u = Number(e.target.closest('tr[data-u]').dataset.u);
      if (!(await uiConfirm(t('Universe {u} entfernen?', { u }), { danger: true, ok: t('Entfernen') }))) return;
      try { await api.call('io.universe.remove', { universe: u }); } catch (err) { banner(err.message, 'bad'); }
      loadIo(); return;
    }
    const tr = e.target.closest('tr[data-u]'); if (!tr) return;
    const universe = Number(tr.dataset.u);
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const index = Number(b.dataset.i);
    const out = io?.universes[universe - 1]?.outputs.find((o) => o.index === index);
    try {
      if (b.classList.contains('ioNet')) { ioOpen = ioOpen === `${universe}:${index}` ? null : `${universe}:${index}`; loadIo(); return; }
      if (b.classList.contains('ioOutAdd')) { ioAdding = ioAdding === universe ? null : universe; loadIo(); return; }
      if (b.classList.contains('ioPause')) await api.call('io.output.state.set', { universe, index, paused: !out?.paused });
      else if (b.classList.contains('ioBo')) await api.call('io.output.state.set', { universe, index, blackout: !out?.blackout });
      else if (b.classList.contains('ioRm')) {
        const left = (io.universes[universe - 1]?.outputs.length || 1) - 1;
        const msg = left ? t('Ausgang „{name}“ entfernen?', { name: out ? `${out.plugin}: ${out.name}` : '' })
          : t('Ausgang „{name}“ entfernen? Dann geht das Licht dieses Universe nirgends hin.', { name: out ? `${out.plugin}: ${out.name}` : '' });
        if (!(await uiConfirm(msg, { danger: true, ok: t('Entfernen') }))) return;
        if (ioOpen === `${universe}:${index}`) ioOpen = null;
        await api.call('io.output.remove', { universe, index });
      } else return;
    } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  // USB-DMX-Adapter (Plugin „DMX USB“): Art und Senderate wie im Einstellungsdialog von QLC+
  const ADAPTER_HINT = t('Enttec DMX USB Pro und DMXKing ultraDMX: „Pro RX/TX“ · Enttec Pro Mk2: „Pro Mk2“ · DMXKing Ultra Pro: „Ultra Pro“ · Enttec Open DMX und günstige FTDI-Adapter: „Open TX“ · Eurolite USB-DMX512 PRO: „Eurolite“ · DMX4ALL: „DMX4ALL“. Andere Adapter (uDMX, Peperoni, Velleman …) erkennt QLC+ selbst.');
  async function loadDmxUsb() {
    const box = $('#ioDmxUsb');
    try {
      const d = await api.call('io.dmxusb.get');
      const admin = api.can('admin');
      box.innerHTML = `<h3 class="iostep">${t('1. USB-DMX-Adapter')} <small class="muted">${t('(z. B. Enttec)')}</small></h3>
        ${d.adapters.length ? `<table class="fxtable"><thead><tr><th>${t('Adapter')}</th><th>${t('Art')}</th><th>${t('Senderate')}</th></tr></thead><tbody>
          ${d.adapters.map((x) => `<tr data-serial="${esc(x.serial)}"><td>${esc(x.name)}<br><small class="muted">${esc(x.vendor || '')} · ${esc(x.serial)}</small></td>
            <td><select class="dutype" ${admin ? '' : 'disabled'}>${d.types.map((ty) => `<option value="${ty.type}" ${ty.type === x.type ? 'selected' : ''}>${esc(ty.name)}</option>`).join('')}</select></td>
            <td><input class="dufreq tiny" type="number" min="1" max="60" value="${x.frequency}" ${admin ? '' : 'disabled'}> Hz</td></tr>`).join('')}</tbody></table>`
          : `<p class="muted small">${d.available ? t('Kein USB-DMX-Adapter erkannt – einstecken und „Neu suchen“. (Ein Server ohne USB, z. B. der Docker-Testserver, findet nie einen Adapter.)') : t('Das Plugin für USB-DMX-Adapter ist in diesem Build nicht vorhanden (im Docker-Testserver ohne USB normal – am Pi oder PC mit Adapter erscheint es hier).')}</p>`}
        <div class="row"><button type="button" id="duRescan" ${admin && d.available ? '' : 'disabled'}>↻ ${t('Neu suchen')}</button></div>
        <p class="muted small">${t('Nach dem Einstecken „Neu suchen“, danach unten bei „2. Ausgänge je Universe“ den Adapter als Ausgang wählen. Leuchtet nichts, die Art des Adapters ändern: {hint}', { hint: ADAPTER_HINT })}</p>`;
    } catch (e) {
      box.innerHTML = `<h3 class="iostep">${t('1. USB-DMX-Adapter')}</h3><p class="muted small">${e.code === 'forbidden' ? t('Die Adapter-Einstellungen sieht man ab der Rolle Techniker – bitte anmelden.')
        : t('Adapter konnten nicht abgefragt werden: {error}', { error: esc(e.message) })}</p>`;
    }
  }
  $('#ioDmxUsb').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-serial]'); if (!tr) return;
    try {
      const r = await api.call('io.dmxusb.set', { serial: tr.dataset.serial, type: Number(tr.querySelector('.dutype').value), frequency: Number(tr.querySelector('.dufreq').value) || 30 });
      banner(r.reconnected ? t('Adapter umgestellt – Ausgang wieder verbunden.') : t('Adapter umgestellt.')); setTimeout(() => banner(''), 3000);
    } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  $('#ioDmxUsb').addEventListener('click', async (e) => {
    if (e.target.id !== 'duRescan') return;
    try { const r = await api.call('io.dmxusb.rescan'); banner(tn(r.adapters.length, '1 USB-DMX-Adapter gefunden.', '{n} USB-DMX-Adapter gefunden.')); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  let ioAdding = null;   // Universe, bei dem gerade „＋ Ausgang“ offen ist
  const MAX_OUTPUTS = 8;
  /** Zeile je Universe: Name, alle Ausgänge (je Zeile ⚙ / ⏸ / ⬛ / ✕, darunter „＋ Ausgang“), Eingang mit Profil und Durchleitung */
  function ioRow(u, admin) {
    const dis = admin ? '' : 'disabled';
    const outs = u.outputs;
    const takenExcept = (i) => new Set(outs.filter((o) => o.index !== i).map((o) => `${o.plugin}:${o.line}`));
    const outLine = (o, pos) => {
      const state = o.missing ? `<span class="iostate bad">${t('nicht gefunden')}</span>`
        : o.paused ? `<span class="iostate warn">⏸ ${t('pausiert')}</span>` : o.blackout ? `<span class="iostate warn">⬛ ${t('Blackout')}</span>` : '';
      return `<div class="ioout${o.paused ? ' paused' : ''}${o.blackout ? ' held' : ''}${o.missing ? ' missing' : ''}" data-i="${o.index}">
        <select class="${pos === 0 ? 'out' : 'outx'}" data-i="${o.index}" ${dis} aria-label="${pos === 0 ? t('Ausgang') : t('Ausgang {n}', { n: pos + 1 })}">${lineOptions('outputs', o, { none: outs.length === 1, taken: takenExcept(o.index) })}</select>
        ${netOut(o) ? `<button type="button" class="ioNet small" data-i="${o.index}" title="${t('Netzwerk-Einstellungen (IP, Universe)')}" aria-expanded="${ioOpen === `${u.universe}:${o.index}`}">⚙ ${esc(netSummary(o))}</button>` : ''}
        <span class="ioouttools">
          <button type="button" class="ioPause small quiet" data-i="${o.index}" aria-pressed="${!!o.paused}" ${dis} title="${t('Pause: dieser Ausgang hält die letzten Werte fest (wie in QLC+, nur bis zum Neustart)')}">⏸ <span class="iolbl">${t('Pause')}</span></button>
          <button type="button" class="ioBo small quiet" data-i="${o.index}" aria-pressed="${!!o.blackout}" ${dis} title="${t('Blackout nur für diesen Ausgang (wie in QLC+, nur bis zum Neustart)')}">⬛ <span class="iolbl">${t('Blackout')}</span></button>
          ${outs.length > 1 || admin ? `<button type="button" class="ioRm small quiet" data-i="${o.index}" ${dis} title="${t('Ausgang entfernen')}" aria-label="${t('Ausgang entfernen')}">✕</button>` : ''}
        </span>${state}</div>`;
    };
    const outCell = !outs.length
      ? `<div class="ioout" data-i="0"><select class="out" data-i="0" ${dis} aria-label="${t('Ausgang')}">${lineOptions('outputs', null)}</select></div>`
      : outs.map(outLine).join('')
        + (ioAdding === u.universe ? `<div class="ioout ionew"><select class="outnew" ${dis} aria-label="${t('Weiterer Ausgang')}">${lineOptions('outputs', null, { taken: takenExcept(-1), placeholder: t('– weiteren Ausgang wählen –') })}</select></div>` : '')
        + (admin && outs.length < MAX_OUTPUTS ? `<button type="button" class="ioOutAdd small" data-i="-1" aria-expanded="${ioAdding === u.universe}">＋ ${t('Ausgang')}</button>` : '')
        + (outs.length > 1 ? `<p class="muted small iohint">${t('Alle Ausgänge bekommen dieselben Werte.')}</p>` : '');
    const open = outs.find((o) => ioOpen === `${u.universe}:${o.index}` && netOut(o));
    return `<tr data-u="${u.universe}">
        <td class="nowrap">${u.universe}${admin && io.universes.length > 1 && u.universe === io.universes.length ? ` <button class="unirm small" title="${t('Universe entfernen')}">✕</button>` : ''}</td>
        <td data-l="${t('Name')}"><input class="uname" value="${esc(u.name)}" ${dis} aria-label="${t('Name')}"></td>
        <td data-l="${t('Ausgänge')}" class="iooutcell">${outCell}</td>
        <td data-l="${t('Eingang')}"><select class="in" ${dis} aria-label="${t('Eingang')}">${lineOptions('inputs', u.input)}</select>
          ${u.input && io.profiles?.length ? `<select class="prof" ${dis} aria-label="${t('Eingangsprofil')}" title="${t('Eingangsprofil: Namen der Tasten und Regler, Rückmeldung')}">
            <option value="">${t('– ohne Profil –')}</option>${io.profiles.map((p) => `<option ${u.input.profile === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
          ${u.input && u.feedbackCandidates?.length ? `<label class="small iofb">${t('Rückmeldung an')}
            <select class="fb" ${dis} aria-label="${t('Rückmeldung an')}" title="${t('Rückmeldung: LEDs und Motorfader am Pult zeigen den Stand (wie Feedback in QLC+)')}">
            <option value="">${t('– keine Rückmeldung –')}</option>${u.feedbackCandidates.map((c) => `<option value="${c.line}" ${u.feedback && u.feedback.plugin === c.plugin && u.feedback.line === c.line ? 'selected' : ''}>${esc(c.name)}${c.matches ? ` (${t('passend')})` : ''}</option>`).join('')}</select></label>` : ''}
          <label class="small nowrap" title="${t('Durchleitung: was am Eingang ankommt, geht unverändert zum Ausgang (z. B. ein zweites Pult davor)')}">
            <input type="checkbox" class="pass" ${u.passthrough ? 'checked' : ''} ${dis}> ${t('durchleiten')}</label></td></tr>
        ${open ? `<tr class="ioNetRow" data-u="${u.universe}"><td></td><td colspan="3" data-i="${open.index}">${netForm(open, admin)}</td></tr>` : ''}`;
  }
  const audioSetup = mountAudioSetup(ctx, $('#ioAudio'));   // Karte „Ton“ (K4)
  document.addEventListener('ldc:open-audio', async () => {
    showSub('io');
    await audioSetup.load();
    $('#ioAudio').scrollIntoView({ block: 'center' });
  });
  async function loadIo() {
    loadDmxUsb();
    audioSetup.load();
    try {
      io = await api.call('io.get');
      const admin = api.can('admin');
      const poolU = io.universes.find((u) => u.pool);
      $('#ioRows').innerHTML = io.universes.filter((u) => !u.pool).map((u) => ioRow(u, admin)).join('')
        + (poolU ? `<tr class="iopool"><td class="nowrap">${poolU.universe}</td><td colspan="3" class="muted small">📦 ${esc(t('„{name}“: Vorrat für Lampen, die gerade nicht hängen – absichtlich ohne Ausgang (Einrichten › Geräte › DMX-Plan).', { name: poolU.name || t('Vorrat') }))}</td></tr>` : '');
      for (const sel of $('#ioRows').querySelectorAll('select')) uiSelect(sel, { title: sel.getAttribute('aria-label') });   /* eigenes Auswahlfeld (uiselect.js) */
      $('#ioInfo').textContent = io.plugins.length ? tn(io.plugins.length, '1 Plugin', '{n} Plugins') : t('Keine Ein-/Ausgabe-Plugins gefunden.');
      const eng = await api.call('engine.get');
      $('#gmChannel').value = eng.grandMasterChannelMode; $('#gmValue').value = eng.grandMasterValueMode;
      $('#gmChannel').disabled = $('#gmValue').disabled = !api.can('technician');
      await loadProjectOpts(false);
    } catch (e) { if (e.code !== 'closed') banner(t('DMX & Eingänge: {error}', { error: e.message }), 'bad'); }
  }
  /** Projekt-Einstellungen (Block #projOpts): „Alles aus“-Ausblendzeit, Weiß/Amber mischen, Notfall-Looks – hier und in ⚙ Einstellungen › Projekt */
  async function loadProjectOpts(withEmergency = true) {
    const af = await api.call('project.extra.get', { key: 'allOffFadeMs' }).catch(() => null);
    $('#allOffFade').value = String(typeof af?.value === 'number' ? af.value : 1500);
    $('#allOffFade').disabled = !api.can('technician');
    const cm = await api.call('project.extra.get', { key: 'colorMix' }).catch(() => null);
    $('#colorMixAuto').checked = cm?.value?.auto !== false;
    $('#colorMixAuto').disabled = !api.can('technician');
    if (withEmergency) emergency.show();
  }
  $('#ioRows').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-u]'); if (!tr) return;
    const universe = Number(tr.dataset.u);
    const k = e.target.dataset.k;
    if (k) {
      const v = e.target.value.trim();
      const val = k === 'multicast' ? v === '1' : ['outputUni', 'universe', 'priority', 'ucastPort'].includes(k) ? Number(v) : v;
      if (k === 'outputIP' && v === '') { banner(t('Für Broadcast bitte die Broadcast-Adresse eintragen (z. B. 192.168.1.255).'), 'bad'); return; }
      const index = Number(e.target.closest('[data-i]')?.dataset.i || 0);
      try { await api.call('io.output.params.set', { universe, index, params: { [k]: val } }); } catch (err) { banner(err.message, 'bad'); }
      loadIo(); return;
    }
    try {
      if (e.target.classList.contains('uname')) await api.call('io.universe.rename', { universe, name: e.target.value.trim() });
      else if (e.target.classList.contains('prof')) await api.call('io.input.profile.set', { universe, profile: e.target.value || null });
      else if (e.target.classList.contains('pass')) await api.call('io.universe.passthrough.set', { universe, on: e.target.checked });
      else if (e.target.classList.contains('fb')) {
        const u = io.universes[universe - 1];
        await api.call('io.feedback.set', e.target.value === '' ? { universe, plugin: null } : { universe, plugin: u.input.plugin, line: Number(e.target.value) });
      }
      else {
        const [pi, line] = e.target.value ? e.target.value.split(':').map(Number) : [null, null];
        const plugin = pi === null ? null : io.plugins[pi]?.name ?? null;
        const cl = e.target.classList;
        if (cl.contains('outnew')) { if (plugin) { ioAdding = null; await api.call('io.output.add', { universe, plugin, line }); } }
        else if (cl.contains('out') || cl.contains('outx')) {
          const index = Number(e.target.dataset.i || 0);
          if (plugin) await api.call('io.output.set', { universe, index, plugin, line });
          else if (io.universes[universe - 1]?.outputs.some((o) => o.index === index)) await api.call('io.output.remove', { universe, index });
        } else await api.call('io.input.set', { universe, plugin, line: line === null ? undefined : Number(line), feedback: 'auto' });   /* Rückmeldung passend dazu (wie QLC+ 5) */
      }
    } catch (err) { banner(err.message, 'bad'); }
    loadIo();
  });
  $('#ioAdd').onclick = async () => { try { await api.call('io.universe.add', {}); loadIo(); } catch (e) { banner(e.message, 'bad'); } };
  api.on('io.changed', () => { if (!$('#setupIo').hidden) loadIo(); });

  api.on('group.list', () => { if (!$('#setupGroups').hidden) loadGroups(!document.activeElement?.closest('#grEdit')); });

  api.on('fixture.list', () => { if (!$('#areaSetup').hidden) load(); });
  api.on('fixture.changed', () => { if (!$('#areaSetup').hidden && sub === 'patch') load(); });

  /** Zeile suchen (wird evtl. noch gezeichnet), ins Bild holen und kurz hervorheben */
  async function flashRow(find) {
    for (let i = 0; i < 40; i++) {
      const el = find();
      if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('jflash'); setTimeout(() => el.classList.remove('jflash'), 2000); return; }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return {
    show() { showSub(sub); },
    get sub() { return sub; },
    /** Unterbereich wählen (z. B. aus „Erste Schritte“) */
    showSub,
    loadProjectOpts,
    /** Funktion (QLC+-Typ und -ID) im passenden Editor öffnen */
    openEditor,
    /** Bereich verlassen: Kanaltest und Paletten-Vorschau freigeben */
    hide() { dmx.hide(); pal.hide(); if (drawerOpen()) closeDrawer('away'); },
    refresh() { if (!$('#areaSetup').hidden) showSub(sub); },
    /** Orientierung (orient.js): Name eines Unterbereichs, gewählter Eintrag als Brotkrumen */
    navLabel,
    where,
    /** Lied (und Teil) öffnen */
    openSong(id, part) { songs.openAt(id, part); showSub('songs'); },
    /** Gruppe öffnen */
    openGroup(id) { wantGroup = id; group = groups.find((x) => x.id === id) || group; showSub('groups'); },
    /** Gerätetyp im Editor öffnen (Suche, orient.js) */
    openType(manufacturer, model) { showSub('types'); return types.select(manufacturer, model); },
    /** Palette öffnen */
    openPalette(id) { showSub('pal'); return pal.select(id); },
    /** gespeicherten Plan im Planer öffnen */
    openPlan(id) { showSub('planner'); return service.openPlan(id); },
    /** Kanalgruppe (unter Gruppen) bzw. Zeitplan zeigen – Zeile kurz hervorgehoben */
    async openChgroup(id) { showSub('groups'); await flashRow(() => document.querySelector(`#chGroups li[data-cg="${CSS.escape(String(id))}"]`)); },
    async openSchedule(i) { showSub('sched'); await flashRow(() => document.querySelector(`#setupSched tr[data-i="${Number(i)}"]`)); },
    /** Gerät in der Geräte-Tabelle markieren und zeigen („Lampe finden“, lampfind.js) */
    async selectFixture(id) {
      marked.clear(); marked.add(id);
      await this.openFixture(id);
      renderMarks();
    },
    /** Gerät in der Geräte-Tabelle zeigen (kurz hervorgehoben) */
    async openFixture(id) {
      showSub('patch');
      for (let i = 0; i < 40; i++) {
        const tr = document.querySelector(`#fxRows tr[data-id="${id}"]`);
        if (tr) { tr.scrollIntoView({ block: 'center' }); tr.classList.add('jflash'); setTimeout(() => tr.classList.remove('jflash'), 2000); return; }
        await new Promise((r) => setTimeout(r, 100));
      }
    },
  };
}
