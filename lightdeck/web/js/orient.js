// LightDeck Console – Orientierung (Redesign R3): Einrichten-Startseite, Brotkrumen-Zeile, Absprung- und Rückweg-Chips,
// Suche/Befehlspalette (Strg+K, 🧰 › 🔍 Suchen).
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Abschnitt 2 und Stufe R3.
//
// - Startseite (Einrichten › ⌂ Übersicht, #setupHome): Kacheln je Unterbereich in der Bereichsfarbe, gruppiert wie die Navigation
//   (Aufbau · Licht · Gottesdienst · Übersicht), mit Anzahl, Kurzbeschreibung und Warnungen; Suche „Was möchtest du einrichten?“
//   filtert die Kacheln und findet Einträge (Szenen, Lieder, Abläufe …) – antippen öffnet sie.
// - Brotkrumen (#crumbBar, nur Einrichten und Raum): „Einrichten › Lieder › Großer Gott › Refrain“, jedes Glied antippbar,
//   „←“ = zurück (wie die Zurück-Taste, live.js navPush). Den gewählten Eintrag liefern setup.js (where) bzw. room.js.
// - Absprung-Chips (jumpchip.js, data-jump): merken den Ort, springen dorthin; der Rückweg-Chip „← zurück zu „…““ führt genau
//   zurück (Stapel, mehrere Ebenen). Wechselt man selbst woandershin (anderer Bereich/Unterbereich), verschwindet er.
import { t, tn } from './i18n.js';
import { songOfChaser, songList } from './songindex.js';
import { AC_OF_TYPE, kindWord } from './jumpchip.js';
import { conflictIds } from './setup.js';
import { swatchHtml, sceneSummary, colorSummaryText } from './scenecolor.js';   /* Farbfeld bei Szenen */

/** Text für den Vergleich: klein, ohne Umlaute/Akzente */
export const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
/** Suchwörter (gefaltet) */
const queryWords = (query) => fold(query).split(/\s+/).filter(Boolean);
/** beginnt in s an Stelle i ein Wort? */
const wordStartAt = (s, i) => i === 0 || !/[a-z0-9]/.test(s[i - 1]);
/** Güte auf schon gefaltetem Text (schnell für viele Einträge): wie matchScore */
function scoreFolded(s, words) {
  if (!words.length) return 3;
  let allStart = true;
  for (const w of words) {
    let i = s.indexOf(w);
    if (i < 0) return -1;
    while (i >= 0 && !wordStartAt(s, i)) i = s.indexOf(w, i + 1);
    if (i < 0) allStart = false;
  }
  if (s.startsWith(words[0])) return 0;
  return allStart ? 1 : 2;
}
/** Treffer-Güte: 0 = beginnt so, 1 = jedes Suchwort beginnt ein Wort, 2 = enthält, -1 = passt nicht (alle Suchwörter müssen vorkommen);
 *  ohne Groß-/Kleinschreibung und Akzente */
export function matchScore(text, query) { return scoreFolded(fold(text), queryWords(query)); }

/** Kurzbeschreibungen der Kacheln */
const DESC = () => ({
  home: t('Alles zum Einrichten auf einen Blick'),
  patch: t('Lampen anlegen, Adressen und Modus'),
  types: t('Gerätetypen ansehen und eigene anlegen'),
  groups: t('Lampen zusammenfassen, z. B. „Altar“'),
  io: t('USB-DMX, Art-Net, Tasten und MIDI'),
  smart: t('Philips-Hue-Lampen einbinden und freigeben'),
  dmx: t('Kanäle einzeln testen'),
  scenes: t('Stimmungen: Farben und Helligkeit'),
  matrix: t('Lauflichter und Farbwellen'),
  efx: t('Kreise und Achten für Moving Heads'),
  pal: t('Farben und Positionen zum Wiederverwenden'),
  chaser: t('Schritte nacheinander, z. B. für den Gottesdienst'),
  seq: t('eigenes Licht in jedem Schritt'),
  coll: t('mehrere Funktionen zusammen starten'),
  show: t('Zeitleiste, auch mit Musik'),
  script: t('Abläufe als Befehle'),
  media: t('Töne und Videos abspielen'),
  planner: t('Gottesdienst planen: Lieder und Stimmungen'),
  songs: t('Basis, Teile und Reihenfolge je Lied'),
  present: t('Liedtexte und Folien zeigen'),
  fn: t('alle Funktionen, wo sie benutzt werden'),
  sched: t('zu festen Zeiten starten'),
});

/**
 * @param {{api, st, $, esc, banner, canSetup, askLogin, kiosk, setupArea, roomArea, help, settings, showArea}} ctx
 */
export function mountOrient(ctx) {
  const { api, st, $, esc, banner, setupArea, roomArea, help, settings, showArea, kiosk } = ctx;
  const bar = $('#crumbBar'), list = $('#crumbs'), back = $('#crumbBack'), ret = $('#crumbReturn');
  const stack = [];      // Rückweg: [{ area, sub, go, label, sel }]
  let busy = 0;          // > 0: Sprung/Rückweg läuft (Ortswechsel zählen nicht als „selbst woandershin“)
  let lastKey = null;
  const placeKey = () => st.area + '|' + (st.area === 'setup' ? setupArea.sub : '');
  const areaLabel = (a) => ({ play: t('Bedienen'), cue: t('Ablauf'), live: t('Live'), setup: t('Einrichten'), room: t('Raum') })[a] || a;

  /** Lied und Teil zu einer Teil-Szene/-Kollektion */
  function songPartFor(fn) {
    for (const s of songList()) {
      const p = (s.parts || []).find((x) => x.scene === fn || x.coll === fn);
      if (p) return { song: s.id, part: p.id };
    }
    return null;
  }

  // ---------------------------------------------------------------- Wo bin ich?
  function crumbs() {
    if (st.area === 'setup') {
      const sub = setupArea.sub;
      const out = [{ label: t('Einrichten'), go: { sub: 'home' } }];
      if (sub === 'home') out.push({ label: t('Übersicht') });
      else out.push({ label: setupArea.navLabel(sub), go: { sub } }, ...setupArea.where(sub));
      return out;
    }
    if (st.area === 'room') {
      const out = [{ label: t('Raum') }];
      const w = document.querySelector('#roomWhat button.on');
      if (w) out.push({ label: w.textContent.trim() });
      const f = w?.dataset.w === 'lamps' && roomArea.selected ? st.show?.fixtures.find((x) => x.id === roomArea.selected) : null;
      if (f) out.push({ label: f.name, item: true });
      return out;
    }
    return [];
  }
  /** aktueller Ort als Ziel für den Rückweg */
  function here() {
    if (st.area === 'setup') {
      const sub = setupArea.sub, items = sub === 'home' ? [] : setupArea.where(sub), last = items[items.length - 1];
      return { area: 'setup', sub, go: last?.go || { sub }, label: items.length ? items.map((i) => i.label).join(' › ') : (sub === 'home' ? t('Einrichten') : setupArea.navLabel(sub)) };
    }
    if (st.area === 'room') {
      const f = roomArea.selected ? st.show?.fixtures.find((x) => x.id === roomArea.selected) : null;
      return { area: 'room', sel: roomArea.selected, label: f ? t('Raum') + ' › ' + f.name : t('Raum') };
    }
    return { area: st.area, label: areaLabel(st.area) };
  }

  // ---------------------------------------------------------------- Springen
  async function navigate(go) {
    if (go.area && go.area !== 'setup') { showArea(go.area); if (go.area === 'room' && go.sel) roomArea.select(go.sel); return; }
    if (go.layout !== undefined) { showArea('play'); ctx.openLayout?.(go.layout); return; }
    if (st.area !== 'setup') showArea('setup');
    if (st.area !== 'setup') return;   /* keine Rechte: showArea blieb in „Bedienen“ */
    if (go.sub) { setupArea.showSub(go.sub); return; }
    if (go.song) { setupArea.openSong(go.song, go.part); return; }
    if (go.group !== undefined) { setupArea.openGroup(go.group); return; }
    if (go.fixture !== undefined) { await setupArea.openFixture(go.fixture); return; }
    if (go.type) { await setupArea.openType(go.type.manufacturer, go.type.model); return; }
    if (go.palette !== undefined) { await setupArea.openPalette(go.palette); return; }
    if (go.plan !== undefined) { await setupArea.openPlan(go.plan); return; }
    if (go.chgroup !== undefined) { await setupArea.openChgroup(go.chgroup); return; }
    if (go.sched !== undefined) { await setupArea.openSchedule(go.sched); return; }
    if (go.fn !== undefined) {
      if (!go.raw) {
        const sg = songOfChaser(go.fn); if (sg) { setupArea.openSong(sg.id); return; }
        const sp = songPartFor(go.fn); if (sp) { setupArea.openSong(sp.song, sp.part); return; }
      }
      let f = (st.fnList || []).find((x) => x.id === go.fn);
      if (!f) f = await api.call('function.get', { id: go.fn }).catch(() => null);
      if (!f) { banner(t('Nicht mehr vorhanden.'), 'bad'); setTimeout(() => banner(''), 2500); return; }
      setupArea.openEditor(f.type, f.id);
    }
  }
  /** Absprung: Ort merken (Rückweg-Chip), dann hin */
  async function jump(go) {
    if (!ctx.canSetup()) { ctx.askLogin(); return; }
    const from = here();
    busy++;
    try { await navigate(go); } finally { busy--; }
    stack.push(from);
    if (stack.length > 10) stack.shift();
    lastKey = placeKey();
    update();
  }
  async function goBack() {
    const loc = stack.pop(); if (!loc) return;
    busy++;
    try { await navigate(loc.area === 'setup' ? loc.go : { area: loc.area, sel: loc.sel }); } finally { busy--; }
    lastKey = placeKey();
    update();
  }
  ret.addEventListener('click', goBack);
  // alle Absprung-Chips der Seite (jumpchip.js)
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-jump], [data-jumpsel]'); if (!b || b.disabled) return;
    if (performance.now() < (b._ldcArmAt || 0)) { e.preventDefault(); return; }   /* Nachzügler-Klick beim Öffnen eines Dialogs */
    let go = null;
    if (b.hasAttribute('data-jumpsel')) {
      const v = Number(b.closest('.stepfn, td, label, .row')?.querySelector('select')?.value);
      if (Number.isInteger(v) && v >= 0) go = { fn: v };
    } else { try { go = JSON.parse(b.dataset.jump); } catch { go = null; } }
    if (!go) return;
    e.preventDefault();
    const dlg = b.closest('dialog');
    if (dlg?.open) dlg.close(['dlgItem', 'dlgFader'].includes(dlg.id) ? 'ok' : 'cancel');   /* Element-Dialog: Eingaben übernehmen */
    jump(go);
  });

  // ---------------------------------------------------------------- Brotkrumen-Zeile
  let sig = '';
  function update() {
    const on = !kiosk && (st.area === 'setup' || st.area === 'room');
    bar.hidden = !on;
    if (!on) return;
    const host = st.area === 'setup' ? $('#areaSetup') : $('#areaRoom');
    if (bar.parentElement !== host) host.prepend(bar);
    const c = crumbs();
    const top = stack[stack.length - 1];
    const s = JSON.stringify([c.map((x) => [x.label, !!x.go]), top?.label, stack.length]);
    if (s === sig) return;
    sig = s;
    list.innerHTML = c.map((x, i) => {
      const last = i === c.length - 1, item = i >= (st.area === 'setup' ? 2 : 1);
      const label = `<span ${item ? 'translate="no"' : ''}>${esc(x.label)}</span>`;
      return `<li>${!last && x.go ? `<button type="button" data-ci="${i}">${label}</button>` : `<span class="cur" ${last ? 'aria-current="page"' : ''}>${label}</span>`}</li>`;
    }).join('');
    list._c = c;
    ret.hidden = !top;
    if (top) {
      ret.innerHTML = `← ${t('zurück zu „{name}“', { name: `<span translate="no">${esc(top.label)}</span>` })}${stack.length > 1 ? ` <small>(${stack.length})</small>` : ''}`;
      ret.title = stack.length > 1 ? t('Zurück, wo du vor dem Absprung warst – noch {n} Ebenen', { n: stack.length }) : t('Zurück, wo du vor dem Absprung warst');
    }
  }
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-ci]'); if (!b) return;
    const x = list._c?.[Number(b.dataset.ci)]; if (x?.go) navigate(x.go);
  });
  back.addEventListener('click', () => {
    if ((window.ldcNavDepth?.() || 0) > 0) history.back();
    else if (st.area === 'setup' && setupArea.sub !== 'home') setupArea.showSub('home');
    else showArea('play');
  });
  let later1 = null, later2 = null;
  const updateLater = () => { clearTimeout(later1); clearTimeout(later2); later1 = setTimeout(update, 150); later2 = setTimeout(update, 900); };
  for (const ev of ['click', 'change']) document.addEventListener(ev, (e) => { if (e.target.closest?.('#areaSetup, #areaRoom')) updateLater(); });
  addEventListener('ldc:where', () => { clearTimeout(later1); later1 = setTimeout(update, 30); });
  addEventListener('ldc:place', () => {
    const k = placeKey();
    if (!busy && lastKey !== null && k !== lastKey && stack.length) stack.length = 0;   /* selbst woandershin: Rückweg vergessen */
    if (k !== lastKey && k === 'setup|home') $('#homeQ').value = '';   /* Startseite neu betreten: Suche leer */
    lastKey = k;
    update();
    if (st.area === 'setup' && setupArea.sub === 'home') renderHome();
  });

  // ---------------------------------------------------------------- Einrichten-Startseite
  const home = $('#setupHome');
  home.innerHTML = `<div class="homesearch"><input type="search" id="homeQ" placeholder="${t('🔍 Was möchtest du einrichten?')}" aria-label="${t('Was möchtest du einrichten?')}" autocomplete="off" spellcheck="false"></div>
    <ul id="homeHits" class="pallist homehits" aria-label="${t('Gefundene Einträge')}" hidden></ul>
    <div id="homeTiles" class="hometiles"></div>`;
  let homeSeq = 0, stats = {};
  async function loadStats() {
    const [fx, fns, groups, info, sim, pals] = await Promise.all([api.call('fixture.list'), api.call('function.list'), api.call('group.list'),
      api.call('project.info'), api.call('project.extra.get', { key: 'simulator' }).catch(() => null), api.call('palette.list').catch(() => [])]);
    st.fnList = fns;
    const songs = songList();
    const own = new Set(), partFns = new Set();
    for (const s of songs) { if (Number.isInteger(s.chaser)) own.add(s.chaser); for (const p of s.parts || []) for (const id of [p.scene, p.coll]) if (Number.isInteger(id)) partFns.add(id); }
    const count = (types, skip = new Set()) => fns.filter((f) => types.includes(f.type) && !skip.has(f.id)).length;
    const placed = sim?.value?.fixtures || {};
    const unplaced = fx.filter((f) => !f.pool && !Number.isFinite(placed[String(f.id)]?.x)).length;   /* Vorrat: hängt nicht */
    const conflicts = conflictIds(fx).size;
    const fnIds = new Set(fns.map((f) => f.id));
    const noLight = songs.filter((s) => !(Number.isInteger(s.base) && fnIds.has(s.base))).length;
    const empty = groups.filter((g) => !g.fixtures.length).length;
    const warn = (n, text) => (n ? [text] : []);
    return {
      patch: { n: fx.length, warn: [...warn(conflicts, tn(conflicts, '1 mit Adresskonflikt', '{n} mit Adresskonflikt')), ...warn(unplaced, tn(unplaced, '1 ohne Platz im Raum', '{n} ohne Platz im Raum'))] },
      types: { n: new Set(fx.map((f) => f.manufacturer + '|' + f.model)).size },
      groups: { n: groups.length, warn: warn(empty, tn(empty, '1 ohne Lampen', '{n} ohne Lampen')) },
      io: { n: Math.max(1, (info.universes || 1) - (info.pool ? 1 : 0)), unit: (n) => tn(n, '1 Universe', '{n} Universes') },
      scenes: { n: count(['Scene'], partFns) },
      matrix: { n: count(['RGBMatrix']) },
      efx: { n: count(['EFX']) },
      pal: { n: Array.isArray(pals) ? pals.length : null },
      chaser: { n: count(['Chaser'], own) },
      seq: { n: count(['Sequence']) },
      coll: { n: count(['Collection'], partFns) },
      show: { n: count(['Show']) },
      script: { n: count(['Script']) },
      media: { n: count(['Audio', 'Video']) },
      songs: { n: songs.length, warn: warn(noLight, tn(noLight, '1 ohne Licht', '{n} ohne Licht')) },
      fn: { n: fns.length },
    };
  }
  async function renderHome() {
    const my = ++homeSeq;
    loadUserData().then(() => { if (my === homeSeq && $('#homeQ').value.trim()) homeFilter(); });
    renderTiles();   /* sofort (mit den letzten Zahlen), dann aktuell */
    try { const s = await loadStats(); if (my !== homeSeq) return; stats = s; } catch (e) { if (e.code !== 'closed') banner(e.message, 'bad'); return; }
    renderTiles();
    homeFilter();
  }
  function renderTiles() {
    const desc = DESC();
    const tile = (b) => {
      const sub = b.dataset.sub, s = stats[sub] || {}, label = b.textContent.trim();
      const n = Number.isInteger(s.n) ? `<span class="hcount" aria-label="${esc(s.unit ? s.unit(s.n) : String(s.n))}">${s.n}</span>` : '';
      const w = (s.warn || []).length ? `<span class="hwarn">${s.warn.map(esc).join(' · ')} ⚠</span>` : '';
      return `<button type="button" class="htile" data-ac="${esc(b.dataset.ac || 'sys')}" data-hsub="${esc(sub)}" data-q="${esc(label + ' ' + (desc[sub] || ''))}">
        <span class="htop"><b>${esc(label)}</b>${n}</span><small>${esc(desc[sub] || '')}</small>${w}</button>`;
    };
    $('#homeTiles').innerHTML = [...document.querySelectorAll('#setupNav .navgrp')].map((g) => `<section class="hgrp"><h3>${esc(g.querySelector('small').textContent)}</h3>
      <div class="htiles">${[...g.querySelectorAll('button[data-sub]')].map(tile).join('')}</div></section>`).join('');
    homeFilter();
  }
  function homeFilter() {
    const q = $('#homeQ').value.trim();
    for (const b of home.querySelectorAll('.htile')) b.hidden = !!q && matchScore(b.dataset.q, q) < 0;
    for (const g of home.querySelectorAll('.hgrp')) g.hidden = ![...g.querySelectorAll('.htile')].some((b) => !b.hidden);
    const hits = $('#homeHits');
    const items = q ? search(q, { kinds: USER_KINDS }).slice(0, 12) : [];
    hits.hidden = !items.length;
    hits.innerHTML = items.map((x, i) => itemHtml(x, i)).join('');
    hits._items = items;
  }
  $('#homeQ').addEventListener('input', homeFilter);
  $('#homeQ').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = $('#homeHits')._items?.[0];
    const tileB = home.querySelector('.htile:not([hidden])');
    if (tileB && (!first || matchScore(tileB.dataset.q, e.target.value) === 0)) tileB.click(); else if (first) runItem(first);
  });
  home.addEventListener('click', (e) => {
    const b = e.target.closest('.htile'); if (b) { setupArea.showSub(b.dataset.hsub); return; }
    const h = e.target.closest('#homeHits button[data-pi]'); if (h) runItem($('#homeHits')._items[Number(h.dataset.pi)]);
  });

  // ---------------------------------------------------------------- Suche / Befehlspalette
  // Findet Bereiche, Einstellungen, Hilfe und alles, was man selbst angelegt hat: Lieder, Szenen, Abläufe, Shows, Effekte …,
  // Pläne, Gerätetypen (benutzte und eigene), Layouts, Gruppen, Kanalgruppen, Paletten, Zeitpläne (keine einzelnen Lampen).
  let helpTopics = [];
  // Listen, die nicht in st stehen – beim Öffnen der Suche frisch geholt
  const user = { plans: [], types: [], pals: [], scheds: [] };
  let userSeq = 0;
  async function loadUserData() {
    if (!ctx.canSetup()) return;
    const my = ++userSeq;
    const extra = (key) => api.call('project.extra.get', { key }).then((r) => (Array.isArray(r?.value) ? r.value : [])).catch(() => []);
    const [fns, plans, scheds, pals, fx, lib] = await Promise.all([api.call('function.list').catch(() => null), extra('servicePlans'), extra('schedules'),
      api.call('palette.list').catch(() => []), api.call('fixture.list').catch(() => []), api.call('library.search', { q: '', limit: 500, user: true }).catch(() => ({ items: [] }))]);
    if (my !== userSeq) return;
    if (Array.isArray(fns)) st.fnList = fns;
    const types = new Map();
    for (const f of fx) if (f.manufacturer || f.model) types.set(f.manufacturer + '|' + f.model, { manufacturer: f.manufacturer, model: f.model });
    for (const x of lib?.items || []) types.set(x.manufacturer + '|' + x.model, { manufacturer: x.manufacturer, model: x.model, user: true });
    Object.assign(user, { plans, scheds, pals: Array.isArray(pals) ? pals : [], types: [...types.values()] });
  }
  /** Arten, die man selbst anlegt (Startseiten-Suche) */
  const USER_KINDS = ['song', 'fn', 'plan', 'type', 'layout', 'group', 'chgroup', 'palette', 'sched'];
  function allItems() {
    const out = [];
    const add = (x) => { x.f = fold(x.q || x.label); out.push(x); };
    if (ctx.canSetup()) {
      const desc = DESC();
      for (const b of document.querySelectorAll('#setupNav button[data-sub]')) {
        const label = b.textContent.replace(/^⌂\s*/, '').trim();
        add({ k: 'sub', label, kind: t('Einrichten'), ac: b.dataset.ac || 'sys', q: label + ' ' + (desc[b.dataset.sub] || ''), go: { sub: b.dataset.sub } });
      }
      for (const s of songList()) add({ k: 'song', label: s.title, kind: t('Lied'), ac: 'song', go: { song: s.id }, item: true });
      for (const f of st.fnList || []) {
        if (songOfChaser(f.id) || songPartFor(f.id)) continue;   /* Lied-Abläufe und Teil-Szenen: über das Lied */
        add({ k: 'fn', label: f.name, kind: kindWord(f.type), ac: AC_OF_TYPE[f.type] || 'sys', go: { fn: f.id, raw: true }, item: true, ...(f.type === 'Scene' ? { sc: f.id } : {}) });
      }
      for (const p of user.plans) if (p?.id && p.name) add({ k: 'plan', label: p.name, kind: t('Plan'), ac: 'cue', go: { plan: p.id }, item: true });
      for (const ty of user.types) {
        add({ k: 'type', label: ty.model || ty.manufacturer, sub: ty.manufacturer, kind: t('Gerätetyp'), ac: 'room', q: ty.manufacturer + ' ' + ty.model,
          go: { type: { manufacturer: ty.manufacturer, model: ty.model } }, item: true });
      }
      for (const l of st.layouts || []) if (l?.id && l.name) add({ k: 'layout', label: l.name, kind: t('Layout'), ac: 'play', go: { layout: l.id }, item: true });
      for (const g of st.show?.groups || []) if (Number.isInteger(g.qlcGid)) add({ k: 'group', label: g.name, kind: t('Gruppe'), ac: 'room', go: { group: g.qlcGid }, item: true });
      for (const g of st.chgroups || []) if (g?.name) add({ k: 'chgroup', label: g.name, kind: t('Kanalgruppe'), ac: 'room', go: { chgroup: g.id }, item: true });
      for (const p of user.pals) if (p?.name) add({ k: 'palette', label: p.name, kind: t('Palette'), ac: 'scene', go: { palette: p.id }, item: true });
      user.scheds.forEach((x, i) => { if (x?.name) add({ k: 'sched', label: x.name, kind: t('Zeitplan'), ac: 'cue', go: { sched: i }, item: true }); });
    }
    for (const b of document.querySelectorAll('#areas button[data-area]')) {
      if (b.hidden) continue;
      add({ k: 'area', label: b.textContent.trim(), kind: t('Bereich'), ac: b.dataset.ac || 'sys', run: () => showArea(b.dataset.area) });
    }
    for (const b of document.querySelectorAll('#dlgSettings .sttabs [data-tab]')) {
      if (b.hidden) continue;
      add({ k: 'settings', label: b.textContent.trim(), kind: t('Einstellungen'), ac: 'sys', run: () => settings.open(b.dataset.tab) });
    }
    for (const x of ctx.extraItems?.() || []) add(x);   /* Begriffe aus dem Erklär-Modus (glossary.js) */
    for (const h of helpTopics) add({ k: 'help', label: h, kind: t('Hilfe'), ac: 'sys', run: () => help.open(h) });
    return out;
  }
  const ORDER = { sub: 0, area: 1, song: 2, fn: 3, plan: 4, layout: 5, group: 6, chgroup: 7, palette: 8, type: 9, sched: 10, settings: 11, help: 12, term: 13 };
  /** Treffer sortiert: Güte (beginnt so › Wortanfang › enthält), dann Art, dann Name */
  function search(q, o = {}) {
    const words = queryWords(q);
    const res = [];
    for (const x of allItems()) {
      if (o.kinds && !o.kinds.includes(x.k)) continue;
      const sc = scoreFolded(x.f, words);
      if (sc >= 0) res.push([sc, x]);
    }
    res.sort((a, b) => a[0] - b[0] || ORDER[a[1].k] - ORDER[b[1].k] || a[1].label.localeCompare(b[1].label));
    return res.map((r) => r[1]);
  }
  /** Farbfeld für Szenen (nur für die angezeigten Treffer gerechnet, zwischengespeichert) */
  const swOf = (x) => { if (x.sc === undefined) return ['', '']; const s = sceneSummary(st.show, x.sc); return [swatchHtml(s, x.sc), s ? ` title="${esc(colorSummaryText(s))}"` : '']; };
  const itemHtml = (x, i, sel = false) => { const [sw, tt] = swOf(x); return `<li role="option" aria-selected="${sel}"><button type="button" data-pi="${i}" data-ac="${esc(x.ac)}" class="${sel ? 'sel' : ''}"${tt}>${sw}
      <span class="pl-kind">${esc(x.kind)}</span><span class="pl-label" ${x.item ? 'translate="no"' : ''}>${esc(x.label)}</span>${x.sub ? `<span class="pl-sub" translate="no">${esc(x.sub)}</span>` : ''}${x.go ? '<span class="pl-arr" aria-hidden="true">↗</span>' : ''}</button></li>`; };
  function runItem(x) {
    if (!x) return;
    if ($('#dlgPalette').open) $('#dlgPalette').close();
    if (x.go) jump(x.go); else x.run?.();
  }
  const dlg = $('#dlgPalette'), pq = $('#palQ'), pl = $('#palList');
  let palItems = [], palSel = 0;
  function palRender() {
    const q = pq.value.trim();
    palItems = q ? search(q).slice(0, 40) : allItems().filter((x) => x.k === 'sub' || x.k === 'area' || x.k === 'settings').slice(0, 40);
    palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
    pl.innerHTML = palItems.map((x, i) => itemHtml(x, i, i === palSel)).join('') || `<li class="muted small palnone">${t('Nichts gefunden – andere Wörter versuchen.')}</li>`;
  }
  async function openPalette() {
    if (kiosk) return;
    if (dlg.open) { pq.select(); return; }
    pq.value = ''; palSel = 0;
    palRender();
    dlg.showModal();
    pq.focus();
    loadUserData().then(() => { if (dlg.open && pq.value.trim()) palRender(); });
    if (!helpTopics.length) { helpTopics = await help.topics().catch(() => []); if (dlg.open) palRender(); }
  }
  pq.addEventListener('input', () => { palSel = 0; palRender(); });
  pq.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!palItems.length) return;
      palSel = (palSel + (e.key === 'ArrowDown' ? 1 : palItems.length - 1)) % palItems.length;
      palRender();
      pl.querySelector('button.sel')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') { e.preventDefault(); runItem(palItems[palSel]); }
    else if (e.key === 'Escape') { e.preventDefault(); dlg.close(); }   /* Suchfeld: Escape leerte sonst nur das Feld */
  });
  pl.addEventListener('click', (e) => { const b = e.target.closest('button[data-pi]'); if (b) runItem(palItems[Number(b.dataset.pi)]); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });   /* Klick neben das Feld schließt */
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); openPalette(); }
  }, true);
  $('#tSearch')?.addEventListener('click', () => openPalette());
  $('#tSearch').hidden = !!kiosk;

  update();
  return { jump, back: goBack, palette: openPalette, update, get stack() { return stack.slice(); }, search };
}
