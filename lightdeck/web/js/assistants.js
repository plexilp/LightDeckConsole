// LightDeck Console – Assistenten (alle optional): erzeugen Vorschläge, die man vor dem Übernehmen sieht.
// Neue Datei für LightDeck Console (Apache-2.0).
//   Layout-Assistent   – fertiges Bedien-Layout (Stimmungen, Abläufe/Effekte, Fader je Gruppe, Master/Blackout), frei angeordnet
//   Farbstimmungen     – Szenen aus Gruppen: warm/kalt, Kirchenjahr, Komplementärfarben, Verlauf links→rechts, je Gruppe bunt
//   Bewegungs-Effekte  – Moving Heads: Kreis, Acht, Welle, Fächer, Ballyhoo mit Tempo, Größe und Versatz
//   Ablauf-Vorlagen    – Gottesdienst, Andacht, Konzert, Taufe; Schritte vorhandenen Stimmungen zugeordnet (wartet auf „Weiter“)
// Angelegt wird alles über die API (scene.create, efx.create, chaser.create) bzw. als Layout (project.extra „layouts“).
import { colorValues } from '../sim/functions.js';
import { isMoving } from '../sim/fixtures.js';
import { createLayout, fnItem, faderItem, labelItem, uid } from '../sim/layouts.js';
import { t } from './i18n.js';
import { fnOptions } from './fnselect.js';
import { folderOf } from './listsort.js';

const FREE = 24;   // Spalten im freien Raster (wie FREE_COLS in widgets.js)

export const COLOR_SCHEMES = {
  warm: { label: t('Warmweiß'), scenes: [[t('Warmweiß'), '#ffb46b']] },
  cold: { label: t('Kaltweiß'), scenes: [[t('Kaltweiß'), '#dce8ff']] },
  year: { label: t('Kirchenjahr (Advent, Weihnachten, Passion, Ostern, Pfingsten, Trinitatis)'), scenes: [
    [t('Advent'), '#6a2bd9'], [t('Weihnachten'), '#ffc04d'], [t('Passion'), '#5b1f8f'], [t('Ostern'), '#fff4dc'], [t('Pfingsten'), '#e01818'], [t('Trinitatis'), '#1fa64a']] },
  comp: { label: t('Komplementärfarben (abwechselnd)'), pairs: [[t('Blau/Orange'), '#1f5bff', '#ff8a1f'], [t('Violett/Gelb'), '#8a2be2', '#ffd400'], [t('Rot/Türkis'), '#ff2020', '#00d5d5']] },
  grad: { label: t('Verlauf von links nach rechts'), pairs: [[t('Sonnenuntergang'), '#ff3d00', '#7a2bff'], [t('Meer'), '#00c2ff', '#1a3cff'], [t('Feuer'), '#ff1a00', '#ffc400']] },
  group: { label: t('Bunt: jede Gruppe eine Farbe'), palette: ['#ff2020', '#1f5bff', '#1fbf4a', '#ffd400', '#c22bff', '#00d5d5', '#ff8a1f'] },
};
export const MOVES = {
  circle: { label: t('Kreis'), p: { algorithm: 'Circle' } },
  eight: { label: t('Acht'), p: { algorithm: 'Eight', xFrequency: 2, yFrequency: 1 } },
  wave: { label: t('Welle'), p: { algorithm: 'Line', rotation: 90, propagation: 'serial' } },
  fan: { label: t('Fächer'), p: { algorithm: 'Line', rotation: 0, propagation: 'asymmetric' } },
  bally: { label: t('Ballyhoo'), p: { algorithm: 'Lissajous', xFrequency: 2, yFrequency: 3, propagation: 'asymmetric' } },
};
const SIZES = { s: [t('klein'), 25], m: [t('mittel'), 50], l: [t('groß'), 90] };
// Schritt: [Notiz, Stichwörter für die passende Stimmung (der Reihe nach)]
export const CUE_TEMPLATES = {
  service: { label: t('Gottesdienst'), steps: [[t('Vorspiel / Einzug'), ['einzug', 'vorspiel', 'grund']], [t('Begrüßung'), ['gottesdienst', 'grund']], [t('Lied'), ['lied', 'lobpreis']],
    [t('Gebet'), ['gebet', 'andacht']], [t('Lesung'), ['lesung', 'gottesdienst']], [t('Lied'), ['lied', 'lobpreis']], [t('Predigt'), ['predigt', 'gottesdienst']], [t('Lied'), ['lied', 'lobpreis']],
    [t('Fürbitten / Vaterunser'), ['gebet', 'andacht']], [t('Segen'), ['segen', 'andacht']], [t('Nachspiel / Auszug'), ['auszug', 'nachspiel', 'grund']]] },
  devotion: { label: t('Andacht'), steps: [[t('Ankommen'), ['andacht', 'grund']], [t('Lied'), ['lied', 'lobpreis']], [t('Impuls'), ['predigt', 'impuls', 'andacht']],
    [t('Stille / Gebet'), ['stille', 'gebet', 'andacht']], [t('Segen'), ['segen', 'andacht']], [t('Ende'), ['grund']]] },
  concert: { label: t('Konzert / Lobpreisabend'), steps: [[t('Einlass'), ['einlass', 'grund']], [t('Intro'), ['intro', 'lobpreis']], [t('Lied 1'), ['lobpreis', 'lied']], [t('Lied 2'), ['lobpreis', 'lied']],
    [t('Moderation'), ['moderation', 'gottesdienst', 'grund']], [t('Lied 3'), ['lobpreis', 'lied']], [t('Lied 4'), ['lobpreis', 'lied']], [t('Zugabe'), ['lobpreis', 'lied']], [t('Auslass'), ['grund']]] },
  baptism: { label: t('Taufe'), steps: [[t('Einzug'), ['einzug', 'grund']], [t('Begrüßung'), ['gottesdienst', 'grund']], [t('Lied'), ['lied', 'lobpreis']], [t('Lesung'), ['lesung', 'gottesdienst']],
    [t('Taufe'), ['taufe', 'andacht', 'weiß']], [t('Segen'), ['segen', 'andacht']], [t('Lied'), ['lied', 'lobpreis']], [t('Auszug'), ['auszug', 'grund']]] },
};
export const LAYOUT_KINDS = { service: t('Gottesdienst'), worship: t('Lobpreis / Konzert'), simple: t('Einfach (alle Funktionen)') };

const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, k) => { const A = hexRgb(a), B = hexRgb(b); return rgbHex(A.map((v, i) => v + (B[i] - v) * k)); };
const canColor = (f) => (f.channels || []).some((c) => ['red', 'green', 'blue', 'colorWheel', 'cyan', 'cct', 'dimmer', 'white'].includes(c.role));

/** Szenen für ein Farbschema: [{ name, colors: Map(Lampen-ID → Farbe) }] – Lampen nach Position von links nach rechts */
export function colorScenes(kind, fixtures, groups, pick = 0) {
  const sch = COLOR_SCHEMES[kind]; if (!sch) return [];
  const fx = [...fixtures].filter(canColor).sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.z ?? 0) - (b.z ?? 0));
  if (!fx.length) return [];
  const all = (c) => new Map(fx.map((f) => [f.id, c]));
  if (sch.scenes) return sch.scenes.map(([name, c]) => ({ name: kind === 'year' ? t('Kirchenjahr: {name}', { name }) : name, colors: all(c) }));
  if (kind === 'comp') { const [n, a, b] = sch.pairs[pick] || sch.pairs[0]; return [{ name: n, colors: new Map(fx.map((f, i) => [f.id, i % 2 ? b : a])) }]; }
  if (kind === 'grad') { const [n, a, b] = sch.pairs[pick] || sch.pairs[0]; return [{ name: t('Verlauf {name}', { name: n }), colors: new Map(fx.map((f, i) => [f.id, mix(a, b, fx.length > 1 ? i / (fx.length - 1) : 0)])) }]; }
  if (kind === 'group') {
    const m = new Map();
    (groups.length ? groups : [{ fixtures: fx.map((f) => f.id) }]).forEach((g, i) => { for (const id of g.fixtures) if (fx.some((f) => f.id === id)) m.set(id, sch.palette[i % sch.palette.length]); });
    return m.size ? [{ name: t('Bunt je Gruppe'), colors: m }] : [];
  }
  return [];
}

/** passende Stimmung zu Stichwörtern (Name enthält das Wort), sonst die erste Szene; Lieder wechseln reihum */
export function matchScene(words, scenes, used = new Map()) {
  for (const w of words) {
    const hits = scenes.filter((s) => s.name.toLowerCase().includes(w));
    if (hits.length) { const k = (used.get(w) || 0); used.set(w, k + 1); return hits[k % hits.length]; }
  }
  return scenes[0] || null;
}

/**
 * Layout-Vorschlag: Abschnitte mit Überschrift, frei angeordnet (feines Raster) oder als Reihe.
 * @returns {{ layout, summary: string[] }}
 */
export function buildLayout({ name, kind, groups, functions, faders = true, general = true, free = true, solo = false }) {
  const l = createLayout(name || LAYOUT_KINDS[kind]);
  const page = l.pages[0]; page.name = t('Bedienen');
  const by = (types) => functions.filter((f) => types.includes(f.type));
  const sections = [];
  const tile = (it, w = 4, h = 7) => ({ it, w, h });
  if (kind === 'simple') sections.push([t('Alle Funktionen'), functions.map((f) => tile(fnItem(f.id)))]);
  else {
    sections.push([t('Stimmungen'), by(['scene']).map((f) => tile(fnItem(f.id)))]);
    const cues = by(['chaser', 'sequence']);
    const run = [];
    if (kind === 'service' && cues[0]) run.push(tile({ id: uid('wd'), type: 'cue', label: '', size: 'b', fn: cues[0].id }, 8, 14));
    for (const f of kind === 'service' ? cues.slice(1) : cues) run.push(tile(fnItem(f.id)));
    if (kind === 'worship') {
      for (const f of by(['matrix'])) run.push(tile({ id: uid('wd'), type: 'matrix', label: '', size: 'b', fn: f.id }, 8, 16));
      for (const f of by(['efx'])) run.push(tile(fnItem(f.id)));
      const tempoFns = [...cues, ...by(['matrix'])].map((f) => f.id);
      if (tempoFns.length) run.push(tile({ id: uid('wd'), type: 'tempo', label: '', size: 'w', fns: tempoFns, bpm: 120 }, 8, 7));
    } else for (const f of by(['efx', 'matrix'])) run.push(tile(fnItem(f.id)));
    sections.push([t('Abläufe & Effekte'), run]);
  }
  if (faders && groups.length) sections.push([t('Gruppen'), groups.map((g) => tile(faderItem({ kind: 'level', groups: [g.id], label: g.name, size: 't' }), 3, 14))]);
  if (general) sections.push([t('Allgemein'), [tile({ id: uid('wd'), type: 'master', label: '', size: 't' }, 3, 14),
    tile({ id: uid('wd'), type: 'action', label: '', size: 's', mode: 'blackout' }), tile({ id: uid('wd'), type: 'action', label: '', size: 's', mode: 'stopall' })]]);
  const place = {};
  let y = 1;
  const summary = [];
  for (const [title, tiles] of sections) {
    if (!tiles.length) continue;
    const lab = labelItem(title); page.items.push(lab); place[lab.id] = [1, y, FREE, 3]; y += 4;
    let x = 1, rowH = 0;
    for (const tl of tiles) {
      if (x + tl.w - 1 > FREE) { y += rowH + 1; x = 1; rowH = 0; }
      page.items.push(tl.it); place[tl.it.id] = [x, y, tl.w, tl.h];
      x += tl.w + 1; rowH = Math.max(rowH, tl.h);   // eine Spalte Abstand
    }
    y += rowH + 3;                                  // Abstand zum nächsten Abschnitt
    summary.push(`${title}: ${tiles.length}`);
  }
  if (free) { l.place = place; l.pageOpts = { [page.id]: { free: true, ...(solo ? { solo: true } : {}) } }; }
  else if (solo) l.pageOpts = { [page.id]: { solo: true } };
  return { layout: l, summary };
}

/**
 * @param {{api, st, $, esc, banner}} ctx
 * @param {{ addLayout(l): void, canSetup(): boolean, askLogin(): void }} hooks
 */
export function mountAssistants(ctx, hooks) {
  const { api, st, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgAssist'; dlg.className = 'assist';
  dlg.innerHTML = `<h2>${t('🪄 Assistenten')} <small class="muted">${t('– alles optional, erst Vorschau, dann übernehmen')}</small></h2>
    <nav class="seg" id="asTabs" role="tablist"><button type="button" data-t="layout" class="on">${t('Layout')}</button><button type="button" data-t="color">${t('Farbstimmungen')}</button>
      <button type="button" data-t="move">${t('Bewegung')}</button><button type="button" data-t="cue">${t('Ablauf-Vorlage')}</button></nav>
    <div id="asBody" class="asbody"></div>
    <div class="row end"><span id="asInfo" class="muted small grow"></span><button type="button" value="cancel" id="asClose">${t('Schließen')}</button><button type="button" id="asGo" class="primary">${t('Erzeugen')}</button></div>`;
  document.body.appendChild(dlg);
  const q = (s) => dlg.querySelector(s);
  let tab = 'layout';

  /** freien Funktionsnamen finden (QLC+ verlangt eindeutige Namen) */
  function freeName(base, taken) {
    if (!taken.has(base)) { taken.add(base); return base; }
    for (let n = 2; n < 100; n++) { const b = `${base} (${n})`; if (!taken.has(b)) { taken.add(b); return b; } }
    return base + ' ' + Date.now() % 10000;
  }
  const names = () => new Set([...(st.fnList || []).map((f) => f.name), ...st.show.functions.map((f) => f.name)]);
  const groupChecks = (filter = () => true) => {
    const gs = (st.show.groups || []).filter((g) => g.fixtures.some((id) => filter(st.show.fixtures.find((f) => f.id === id))));
    return gs.length ? gs.map((g) => `<label class="aschk"><input type="checkbox" data-g="${g.id}" checked> ${esc(g.name)} <small class="muted">(${g.fixtures.length})</small></label>`).join('')
      : `<span class="muted small">${t('Keine Gruppen – es werden alle passenden Lampen genommen.')}</span>`;
  };
  const chosenGroups = () => [...dlg.querySelectorAll('[data-g]:checked')].map((i) => st.show.groups.find((g) => g.id === i.dataset.g)).filter(Boolean);
  const chosenFixtures = (filter = () => true) => {
    const gs = chosenGroups(), anyGroups = dlg.querySelector('[data-g]');
    const ids = anyGroups ? new Set(gs.flatMap((g) => g.fixtures)) : null;
    return st.show.fixtures.filter((f) => (!ids || ids.has(f.id)) && filter(f));
  };

  // ---------------------------------------------------------------- Ansicht je Reiter
  function render() {
    dlg.querySelectorAll('#asTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    const body = q('#asBody');
    if (tab === 'layout') {
      body.innerHTML = `<p class="muted small">${t('Baut ein fertiges Bedien-Layout aus dem, was es im Projekt schon gibt – mit Überschriften und Abständen. Danach lässt es sich wie jedes Layout bearbeiten.')}</p>
        <div class="grid2"><label>${t('Vorlage')} <select data-k="kind">${Object.entries(LAYOUT_KINDS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
        <label>${t('Name')} <input data-k="name" value="${esc(t('Gottesdienst'))}" maxlength="60"></label></div>
        <div class="aschecks"><label class="aschk"><input type="checkbox" data-k="faders" checked> ${t('Fader je Gruppe')}</label>
        <label class="aschk"><input type="checkbox" data-k="general" checked> ${t('Master, Blackout, Alles aus')}</label>
        <label class="aschk"><input type="checkbox" data-k="free" checked> ${t('frei anordnen (mit Abständen)')}</label>
        <label class="aschk"><input type="checkbox" data-k="solo"> ${t('nur eine Stimmung gleichzeitig')}</label></div>
        <div id="asPrev" class="asprev"></div>`;
    } else if (tab === 'color') {
      body.innerHTML = `<p class="muted small">${t('Legt fertige Farbstimmungen als Szenen an – für die gewählten Gruppen. Bestehende Szenen bleiben unverändert.')}</p>
        <div class="aschecks">${groupChecks(canColor)}</div>
        <div class="aschecks">${Object.entries(COLOR_SCHEMES).map(([k, v]) => `<span class="asopt"><label class="aschk"><input type="checkbox" data-s="${k}" ${['warm', 'year'].includes(k) ? 'checked' : ''}> ${esc(v.label)}</label>
          ${v.pairs ? `<select data-p="${k}" aria-label="${t('Farben für {name}', { name: esc(v.label) })}">${v.pairs.map((p, i) => `<option value="${i}">${esc(p[0])}</option>`).join('')}</select>` : ''}</span>`).join('')}</div>
        <label class="aslevel">${t('Helligkeit')} <input type="range" data-k="level" min="10" max="100" value="100"> <span data-k="levelv">100 %</span></label>
        <div id="asPrev" class="asprev"></div>`;
    } else if (tab === 'move') {
      const movers = st.show.fixtures.filter(isMoving);
      body.innerHTML = movers.length ? `<p class="muted small">${t('Legt Bewegungs-Effekte für Moving Heads an (laufen in QLC+ als EFX). Tempo und Größe lassen sich danach unter Einrichten › Bewegungen anpassen.')}</p>
        <div class="aschecks">${groupChecks(isMoving)}</div>
        <div class="aschecks">${Object.entries(MOVES).map(([k, v]) => `<label class="aschk"><input type="checkbox" data-m="${k}" ${k === 'circle' || k === 'wave' ? 'checked' : ''}> ${esc(v.label)}</label>`).join('')}</div>
        <div class="grid2"><label>${t('Größe')} <select data-k="size">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${k === 'm' ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
        <label>${t('Ein Durchlauf (Sekunden)')} <input data-k="dur" type="number" min="0.5" max="120" step="0.5" value="6"></label>
        <label>${t('Lampen')} <select data-k="prop"><option value="">${t('wie die Form (empfohlen)')}</option><option value="parallel">${t('alle gleich')}</option><option value="serial">${t('nacheinander')}</option><option value="asymmetric">${t('versetzt')}</option></select></label></div>
        <div id="asPrev" class="asprev"></div>` : `<p class="muted">${t('Im Projekt gibt es keine Moving Heads (Lampen mit Pan/Tilt).')}</p>`;
    } else {
      body.innerHTML = `<p class="muted small">${t('Legt einen Ablauf aus einer Vorlage an. Jeder Schritt wartet auf „Weiter“; die Stimmungen sind passend vorbelegt und lassen sich hier ändern.')}</p>
        <div class="grid2"><label>${t('Vorlage')} <select data-k="tpl">${Object.entries(CUE_TEMPLATES).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></label>
        <label>${t('Überblenden')} <select data-k="fade"><option value="0">${t('aus')}</option><option value="1000">1 s</option><option value="2000" selected>2 s</option><option value="3000">3 s</option><option value="5000">5 s</option></select></label></div>
        <div id="asPrev" class="asprev"></div>`;
    }
    preview();
  }

  // ---------------------------------------------------------------- Vorschau
  const val = (k) => { const e = dlg.querySelector(`[data-k="${k}"]`); return !e ? null : e.type === 'checkbox' ? e.checked : e.value; };
  let cueRows = [];
  function preview() {
    const box = q('#asPrev'); q('#asInfo').textContent = '';
    if (!box) { q('#asGo').disabled = true; return; }
    q('#asGo').disabled = false;
    if (tab === 'layout') {
      const { summary } = buildLayout({ name: val('name'), kind: val('kind'), groups: st.show.groups || [], functions: st.show.functions, faders: val('faders'), general: val('general'), free: val('free') });
      box.innerHTML = `<b>${t('Wird angelegt:')}</b> ${t('Layout „{name}“ mit {parts}', { name: esc(val('name') || ''), parts: summary.map(esc).join(' · ') || t('nichts') })}`;
    } else if (tab === 'color') {
      dlg.querySelector('[data-k="levelv"]').textContent = val('level') + ' %';
      const sc = colorPlan();
      box.innerHTML = sc.length ? sc.map((s) => `<div class="asscene"><b>${esc(s.name)}</b><span class="asstrip">${[...s.colors.values()].map((c) => `<i style="background:${c}"></i>`).join('')}</span></div>`).join('')
        : `<span class="muted">${t('Bitte Gruppen mit Farb-Lampen und mindestens ein Schema wählen.')}</span>`;
      q('#asGo').disabled = !sc.length;
    } else if (tab === 'move') {
      const m = [...dlg.querySelectorAll('[data-m]:checked')].map((i) => MOVES[i.dataset.m].label), fx = chosenFixtures(isMoving);
      box.innerHTML = m.length && fx.length ? `<b>${t('Wird angelegt:')}</b> ${t('{list} – für {n} Moving Heads', { list: m.map((x) => t('Bewegung: {name}', { name: esc(x) })).join(', '), n: fx.length })}` : `<span class="muted">${t('Bitte Moving Heads und mindestens eine Form wählen.')}</span>`;
      q('#asGo').disabled = !(m.length && fx.length);
    } else {
      const scenes = st.show.functions.filter((f) => f.type === 'scene');
      const used = new Map();
      cueRows = CUE_TEMPLATES[val('tpl')].steps.map(([note, words]) => ({ note, fn: matchScene(words, scenes, used)?.id || '' }));
      box.innerHTML = scenes.length ? `<table class="astable"><tbody>${cueRows.map((r, i) => `<tr><td>${i + 1}</td><td><input data-cn="${i}" value="${esc(r.note)}" maxlength="200" aria-label="${t('Notiz Schritt {n}', { n: i + 1 })}"></td>
        <td><select data-cf="${i}" aria-label="${t('Stimmung Schritt {n}', { n: i + 1 })}">${fnOptions(scenes, { selected: r.fn, folder: (s) => folderOf(s, st.fnList) })}</select></td></tr>`).join('')}</tbody></table>`
        : `<span class="muted">${t('Es gibt noch keine Szenen – erst Stimmungen anlegen (z. B. mit „Farbstimmungen“).')}</span>`;
      q('#asGo').disabled = !scenes.length;
    }
  }
  function colorPlan() {
    const fx = chosenFixtures(canColor), gs = chosenGroups();
    return [...dlg.querySelectorAll('[data-s]:checked')].flatMap((i) => colorScenes(i.dataset.s, fx, gs, Number(dlg.querySelector(`[data-p="${i.dataset.s}"]`)?.value || 0)));
  }

  // ---------------------------------------------------------------- Erzeugen
  async function go() {
    const btn = q('#asGo'); btn.disabled = true;
    try {
      if (tab === 'layout') {
        const { layout } = buildLayout({ name: val('name') || t('Layout'), kind: val('kind'), groups: st.show.groups || [], functions: st.show.functions,
          faders: val('faders'), general: val('general'), free: val('free'), solo: val('solo') });
        hooks.addLayout(layout);
        banner(t('Layout „{name}“ angelegt – „✎ Bearbeiten“ zum Anpassen.', { name: layout.name })); setTimeout(() => banner(''), 5000);
        dlg.close(); return;
      }
      const taken = names();
      if (tab === 'color') {
        const level = Math.round(Number(val('level')) * 2.55), fx = st.show.fixtures;
        let n = 0;
        for (const s of colorPlan()) {
          const values = [];
          for (const [id, c] of s.colors) { const f = fx.find((x) => x.id === id); if (!f) continue; colorValues(f, c, level).forEach((v, ch) => { if (v !== null && v !== undefined) values.push({ fixture: f.qlcId, channel: ch, value: v }); }); }
          q('#asInfo').textContent = t('Lege „{name}“ an …', { name: s.name });
          await api.call('scene.create', { name: freeName(s.name, taken), values }); n++;
        }
        banner(t('{n} Farbstimmungen angelegt – als Kacheln unter „Alle Funktionen“ und in Einrichten › Szenen.', { n }));
      } else if (tab === 'move') {
        const fx = chosenFixtures(isMoving).map((f) => f.qlcId), size = SIZES[val('size')][1], prop = val('prop');
        const dur = Math.round(Math.max(0.5, Number(val('dur')) || 6) * 1000);
        let n = 0;
        for (const i of dlg.querySelectorAll('[data-m]:checked')) {
          const m = MOVES[i.dataset.m];
          const line = m.p.algorithm === 'Line';   // Linie: nur Breite (gedreht = senkrecht)
          const e = await api.call('efx.create', { name: freeName(t('Bewegung: {name}', { name: m.label }), taken), fixtures: fx, width: size, height: line ? 0 : Math.round(size * 0.8),
            ...m.p, ...(prop ? { propagation: prop } : {}) });
          await api.call('function.speed.set', { id: e.id, duration: dur }).catch(() => {});
          n++;
        }
        banner(t('{n} Bewegungs-Effekte angelegt – unter „Alle Funktionen“ und in Einrichten › Bewegungen.', { n }));
      } else {
        const fade = Number(val('fade')) || 0;
        const steps = cueRows.map((r, i) => {
          const fn = st.show.functions.find((f) => f.id === (dlg.querySelector(`[data-cf="${i}"]`)?.value || r.fn));
          return fn && { function: fn.qlcFid, note: dlg.querySelector(`[data-cn="${i}"]`)?.value ?? r.note, fadeIn: fade, hold: null };
        }).filter(Boolean);
        const c = await api.call('chaser.create', { name: freeName(CUE_TEMPLATES[val('tpl')].label, taken), loop: false, steps });
        banner(t('Ablauf „{name}“ mit {n} Schritten angelegt – im Bereich „Ablauf“ auswählen.', { name: c.name, n: steps.length }));
      }
      setTimeout(() => banner(''), 6000);
      dlg.close();
    } catch (e) { q('#asInfo').textContent = t('Fehler: {error}', { error: e.message }); }
    finally { btn.disabled = false; }
  }

  dlg.addEventListener('click', (e) => {
    const tb = e.target.closest('#asTabs button'); if (tb) { tab = tb.dataset.t; render(); return; }
    if (e.target.id === 'asClose') dlg.close();
    if (e.target.id === 'asGo') go();
  });
  dlg.addEventListener('input', (e) => { if (!e.target.closest('[data-cn], [data-cf]')) preview(); });
  dlg.addEventListener('change', (e) => {
    if (e.target.dataset.k === 'name') e.target.dataset.own = '1';   // selbst benannt: Vorlage ändert den Namen nicht mehr
    if (e.target.dataset.k === 'kind') { const n = dlg.querySelector('[data-k="name"]'); if (!n.dataset.own || !n.value) n.value = LAYOUT_KINDS[e.target.value].replace(/ \(.*\)$/, ''); }
    if (!e.target.closest('[data-cn], [data-cf]')) preview();
  });

  return {
    open(which) {
      if (!hooks.canSetup()) { hooks.askLogin(); return; }
      tab = which || tab; render(); dlg.showModal();
    },
  };
}
