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

const FREE = 24;   // Spalten im freien Raster (wie FREE_COLS in widgets.js)

export const COLOR_SCHEMES = {
  warm: { label: 'Warmweiß', scenes: [['Warmweiß', '#ffb46b']] },
  cold: { label: 'Kaltweiß', scenes: [['Kaltweiß', '#dce8ff']] },
  year: { label: 'Kirchenjahr (Advent, Weihnachten, Passion, Ostern, Pfingsten, Trinitatis)', scenes: [
    ['Advent', '#6a2bd9'], ['Weihnachten', '#ffc04d'], ['Passion', '#5b1f8f'], ['Ostern', '#fff4dc'], ['Pfingsten', '#e01818'], ['Trinitatis', '#1fa64a']] },
  comp: { label: 'Komplementärfarben (abwechselnd)', pairs: [['Blau/Orange', '#1f5bff', '#ff8a1f'], ['Violett/Gelb', '#8a2be2', '#ffd400'], ['Rot/Türkis', '#ff2020', '#00d5d5']] },
  grad: { label: 'Verlauf von links nach rechts', pairs: [['Sonnenuntergang', '#ff3d00', '#7a2bff'], ['Meer', '#00c2ff', '#1a3cff'], ['Feuer', '#ff1a00', '#ffc400']] },
  group: { label: 'Bunt: jede Gruppe eine Farbe', palette: ['#ff2020', '#1f5bff', '#1fbf4a', '#ffd400', '#c22bff', '#00d5d5', '#ff8a1f'] },
};
export const MOVES = {
  circle: { label: 'Kreis', p: { algorithm: 'Circle' } },
  eight: { label: 'Acht', p: { algorithm: 'Eight', xFrequency: 2, yFrequency: 1 } },
  wave: { label: 'Welle', p: { algorithm: 'Line', rotation: 90, propagation: 'serial' } },
  fan: { label: 'Fächer', p: { algorithm: 'Line', rotation: 0, propagation: 'asymmetric' } },
  bally: { label: 'Ballyhoo', p: { algorithm: 'Lissajous', xFrequency: 2, yFrequency: 3, propagation: 'asymmetric' } },
};
const SIZES = { s: ['klein', 25], m: ['mittel', 50], l: ['groß', 90] };
// Schritt: [Notiz, Stichwörter für die passende Stimmung (der Reihe nach)]
export const CUE_TEMPLATES = {
  service: { label: 'Gottesdienst', steps: [['Vorspiel / Einzug', ['einzug', 'vorspiel', 'grund']], ['Begrüßung', ['gottesdienst', 'grund']], ['Lied', ['lied', 'lobpreis']],
    ['Gebet', ['gebet', 'andacht']], ['Lesung', ['lesung', 'gottesdienst']], ['Lied', ['lied', 'lobpreis']], ['Predigt', ['predigt', 'gottesdienst']], ['Lied', ['lied', 'lobpreis']],
    ['Fürbitten / Vaterunser', ['gebet', 'andacht']], ['Segen', ['segen', 'andacht']], ['Nachspiel / Auszug', ['auszug', 'nachspiel', 'grund']]] },
  devotion: { label: 'Andacht', steps: [['Ankommen', ['andacht', 'grund']], ['Lied', ['lied', 'lobpreis']], ['Impuls', ['predigt', 'impuls', 'andacht']],
    ['Stille / Gebet', ['stille', 'gebet', 'andacht']], ['Segen', ['segen', 'andacht']], ['Ende', ['grund']]] },
  concert: { label: 'Konzert / Lobpreisabend', steps: [['Einlass', ['einlass', 'grund']], ['Intro', ['intro', 'lobpreis']], ['Lied 1', ['lobpreis', 'lied']], ['Lied 2', ['lobpreis', 'lied']],
    ['Moderation', ['moderation', 'gottesdienst', 'grund']], ['Lied 3', ['lobpreis', 'lied']], ['Lied 4', ['lobpreis', 'lied']], ['Zugabe', ['lobpreis', 'lied']], ['Auslass', ['grund']]] },
  baptism: { label: 'Taufe', steps: [['Einzug', ['einzug', 'grund']], ['Begrüßung', ['gottesdienst', 'grund']], ['Lied', ['lied', 'lobpreis']], ['Lesung', ['lesung', 'gottesdienst']],
    ['Taufe', ['taufe', 'andacht', 'weiß']], ['Segen', ['segen', 'andacht']], ['Lied', ['lied', 'lobpreis']], ['Auszug', ['auszug', 'grund']]] },
};
export const LAYOUT_KINDS = { service: 'Gottesdienst', worship: 'Lobpreis / Konzert', simple: 'Einfach (alle Funktionen)' };

const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return rgbHex(A.map((v, i) => v + (B[i] - v) * t)); };
const canColor = (f) => (f.channels || []).some((c) => ['red', 'green', 'blue', 'colorWheel', 'cyan', 'cct', 'dimmer', 'white'].includes(c.role));

/** Szenen für ein Farbschema: [{ name, colors: Map(Lampen-ID → Farbe) }] – Lampen nach Position von links nach rechts */
export function colorScenes(kind, fixtures, groups, pick = 0) {
  const sch = COLOR_SCHEMES[kind]; if (!sch) return [];
  const fx = [...fixtures].filter(canColor).sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.z ?? 0) - (b.z ?? 0));
  if (!fx.length) return [];
  const all = (c) => new Map(fx.map((f) => [f.id, c]));
  if (sch.scenes) return sch.scenes.map(([name, c]) => ({ name: kind === 'year' ? 'Kirchenjahr: ' + name : name, colors: all(c) }));
  if (kind === 'comp') { const [n, a, b] = sch.pairs[pick] || sch.pairs[0]; return [{ name: n, colors: new Map(fx.map((f, i) => [f.id, i % 2 ? b : a])) }]; }
  if (kind === 'grad') { const [n, a, b] = sch.pairs[pick] || sch.pairs[0]; return [{ name: 'Verlauf ' + n, colors: new Map(fx.map((f, i) => [f.id, mix(a, b, fx.length > 1 ? i / (fx.length - 1) : 0)])) }]; }
  if (kind === 'group') {
    const m = new Map();
    (groups.length ? groups : [{ fixtures: fx.map((f) => f.id) }]).forEach((g, i) => { for (const id of g.fixtures) if (fx.some((f) => f.id === id)) m.set(id, sch.palette[i % sch.palette.length]); });
    return m.size ? [{ name: 'Bunt je Gruppe', colors: m }] : [];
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
  const page = l.pages[0]; page.name = 'Bedienen';
  const by = (types) => functions.filter((f) => types.includes(f.type));
  const sections = [];
  const tile = (it, w = 4, h = 7) => ({ it, w, h });
  if (kind === 'simple') sections.push(['Alle Funktionen', functions.map((f) => tile(fnItem(f.id)))]);
  else {
    sections.push(['Stimmungen', by(['scene']).map((f) => tile(fnItem(f.id)))]);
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
    sections.push([kind === 'worship' ? 'Abläufe & Effekte' : 'Abläufe & Effekte', run]);
  }
  if (faders && groups.length) sections.push(['Gruppen', groups.map((g) => tile(faderItem({ kind: 'level', groups: [g.id], label: g.name, size: 't' }), 3, 14))]);
  if (general) sections.push(['Allgemein', [tile({ id: uid('wd'), type: 'master', label: '', size: 't' }, 3, 14),
    tile({ id: uid('wd'), type: 'action', label: '', size: 's', mode: 'blackout' }), tile({ id: uid('wd'), type: 'action', label: '', size: 's', mode: 'stopall' })]]);
  const place = {};
  let y = 1;
  const summary = [];
  for (const [title, tiles] of sections) {
    if (!tiles.length) continue;
    const lab = labelItem(title); page.items.push(lab); place[lab.id] = [1, y, FREE, 3]; y += 4;
    let x = 1, rowH = 0;
    for (const t of tiles) {
      if (x + t.w - 1 > FREE) { y += rowH + 1; x = 1; rowH = 0; }
      page.items.push(t.it); place[t.it.id] = [x, y, t.w, t.h];
      x += t.w + 1; rowH = Math.max(rowH, t.h);   // eine Spalte Abstand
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
  dlg.innerHTML = `<h2>🪄 Assistenten <small class="muted">– alles optional, erst Vorschau, dann übernehmen</small></h2>
    <nav class="seg" id="asTabs" role="tablist"><button type="button" data-t="layout" class="on">Layout</button><button type="button" data-t="color">Farbstimmungen</button>
      <button type="button" data-t="move">Bewegung</button><button type="button" data-t="cue">Ablauf-Vorlage</button></nav>
    <div id="asBody" class="asbody"></div>
    <div class="row end"><span id="asInfo" class="muted small grow"></span><button type="button" value="cancel" id="asClose">Schließen</button><button type="button" id="asGo" class="primary">Erzeugen</button></div>`;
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
      : '<span class="muted small">Keine Gruppen – es werden alle passenden Lampen genommen.</span>';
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
      body.innerHTML = `<p class="muted small">Baut ein fertiges Bedien-Layout aus dem, was es im Projekt schon gibt – mit Überschriften und Abständen. Danach lässt es sich wie jedes Layout bearbeiten.</p>
        <div class="grid2"><label>Vorlage <select data-k="kind">${Object.entries(LAYOUT_KINDS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
        <label>Name <input data-k="name" value="Gottesdienst" maxlength="60"></label></div>
        <div class="aschecks"><label class="aschk"><input type="checkbox" data-k="faders" checked> Fader je Gruppe</label>
        <label class="aschk"><input type="checkbox" data-k="general" checked> Master, Blackout, Alles aus</label>
        <label class="aschk"><input type="checkbox" data-k="free" checked> frei anordnen (mit Abständen)</label>
        <label class="aschk"><input type="checkbox" data-k="solo"> nur eine Stimmung gleichzeitig</label></div>
        <div id="asPrev" class="asprev"></div>`;
    } else if (tab === 'color') {
      body.innerHTML = `<p class="muted small">Legt fertige Farbstimmungen als Szenen an – für die gewählten Gruppen. Bestehende Szenen bleiben unverändert.</p>
        <div class="aschecks">${groupChecks(canColor)}</div>
        <div class="aschecks">${Object.entries(COLOR_SCHEMES).map(([k, v]) => `<span class="asopt"><label class="aschk"><input type="checkbox" data-s="${k}" ${['warm', 'year'].includes(k) ? 'checked' : ''}> ${esc(v.label)}</label>
          ${v.pairs ? `<select data-p="${k}" aria-label="Farben für ${esc(v.label)}">${v.pairs.map((p, i) => `<option value="${i}">${esc(p[0])}</option>`).join('')}</select>` : ''}</span>`).join('')}</div>
        <label class="aslevel">Helligkeit <input type="range" data-k="level" min="10" max="100" value="100"> <span data-k="levelv">100 %</span></label>
        <div id="asPrev" class="asprev"></div>`;
    } else if (tab === 'move') {
      const movers = st.show.fixtures.filter(isMoving);
      body.innerHTML = movers.length ? `<p class="muted small">Legt Bewegungs-Effekte für Moving Heads an (laufen in QLC+ als EFX). Tempo und Größe lassen sich danach unter Einrichten › Bewegungen anpassen.</p>
        <div class="aschecks">${groupChecks(isMoving)}</div>
        <div class="aschecks">${Object.entries(MOVES).map(([k, v]) => `<label class="aschk"><input type="checkbox" data-m="${k}" ${k === 'circle' || k === 'wave' ? 'checked' : ''}> ${esc(v.label)}</label>`).join('')}</div>
        <div class="grid2"><label>Größe <select data-k="size">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${k === 'm' ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
        <label>Ein Durchlauf (Sekunden) <input data-k="dur" type="number" min="0.5" max="120" step="0.5" value="6"></label>
        <label>Lampen <select data-k="prop"><option value="">wie die Form (empfohlen)</option><option value="parallel">alle gleich</option><option value="serial">nacheinander</option><option value="asymmetric">versetzt</option></select></label></div>
        <div id="asPrev" class="asprev"></div>` : '<p class="muted">Im Projekt gibt es keine Moving Heads (Lampen mit Pan/Tilt).</p>';
    } else {
      body.innerHTML = `<p class="muted small">Legt einen Ablauf aus einer Vorlage an. Jeder Schritt wartet auf „Weiter“; die Stimmungen sind passend vorbelegt und lassen sich hier ändern.</p>
        <div class="grid2"><label>Vorlage <select data-k="tpl">${Object.entries(CUE_TEMPLATES).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></label>
        <label>Überblenden <select data-k="fade"><option value="0">aus</option><option value="1000">1 s</option><option value="2000" selected>2 s</option><option value="3000">3 s</option><option value="5000">5 s</option></select></label></div>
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
      box.innerHTML = `<b>Wird angelegt:</b> Layout „${esc(val('name') || '')}“ mit ${summary.map(esc).join(' · ') || 'nichts'}`;
    } else if (tab === 'color') {
      dlg.querySelector('[data-k="levelv"]').textContent = val('level') + ' %';
      const sc = colorPlan();
      box.innerHTML = sc.length ? sc.map((s) => `<div class="asscene"><b>${esc(s.name)}</b><span class="asstrip">${[...s.colors.values()].map((c) => `<i style="background:${c}"></i>`).join('')}</span></div>`).join('')
        : '<span class="muted">Bitte Gruppen mit Farb-Lampen und mindestens ein Schema wählen.</span>';
      q('#asGo').disabled = !sc.length;
    } else if (tab === 'move') {
      const m = [...dlg.querySelectorAll('[data-m]:checked')].map((i) => MOVES[i.dataset.m].label), fx = chosenFixtures(isMoving);
      box.innerHTML = m.length && fx.length ? `<b>Wird angelegt:</b> ${m.map((x) => 'Bewegung: ' + esc(x)).join(', ')} – für ${fx.length} Moving Heads` : '<span class="muted">Bitte Moving Heads und mindestens eine Form wählen.</span>';
      q('#asGo').disabled = !(m.length && fx.length);
    } else {
      const scenes = st.show.functions.filter((f) => f.type === 'scene');
      const used = new Map();
      cueRows = CUE_TEMPLATES[val('tpl')].steps.map(([note, words]) => ({ note, fn: matchScene(words, scenes, used)?.id || '' }));
      box.innerHTML = scenes.length ? `<table class="astable"><tbody>${cueRows.map((r, i) => `<tr><td>${i + 1}</td><td><input data-cn="${i}" value="${esc(r.note)}" maxlength="200" aria-label="Notiz Schritt ${i + 1}"></td>
        <td><select data-cf="${i}" aria-label="Stimmung Schritt ${i + 1}">${scenes.map((s) => `<option value="${s.id}" ${s.id === r.fn ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>`
        : '<span class="muted">Es gibt noch keine Szenen – erst Stimmungen anlegen (z. B. mit „Farbstimmungen“).</span>';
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
        const { layout } = buildLayout({ name: val('name') || 'Layout', kind: val('kind'), groups: st.show.groups || [], functions: st.show.functions,
          faders: val('faders'), general: val('general'), free: val('free'), solo: val('solo') });
        hooks.addLayout(layout);
        banner(`Layout „${layout.name}“ angelegt – „✎ Bearbeiten“ zum Anpassen.`); setTimeout(() => banner(''), 5000);
        dlg.close(); return;
      }
      const taken = names();
      if (tab === 'color') {
        const level = Math.round(Number(val('level')) * 2.55), fx = st.show.fixtures;
        let n = 0;
        for (const s of colorPlan()) {
          const values = [];
          for (const [id, c] of s.colors) { const f = fx.find((x) => x.id === id); if (!f) continue; colorValues(f, c, level).forEach((v, ch) => { if (v !== null && v !== undefined) values.push({ fixture: f.qlcId, channel: ch, value: v }); }); }
          q('#asInfo').textContent = `Lege „${s.name}“ an …`;
          await api.call('scene.create', { name: freeName(s.name, taken), values }); n++;
        }
        banner(`${n} Farbstimmungen angelegt – als Kacheln unter „Alle Funktionen“ und in Einrichten › Szenen.`);
      } else if (tab === 'move') {
        const fx = chosenFixtures(isMoving).map((f) => f.qlcId), size = SIZES[val('size')][1], prop = val('prop');
        const dur = Math.round(Math.max(0.5, Number(val('dur')) || 6) * 1000);
        let n = 0;
        for (const i of dlg.querySelectorAll('[data-m]:checked')) {
          const m = MOVES[i.dataset.m];
          const line = m.p.algorithm === 'Line';   // Linie: nur Breite (gedreht = senkrecht)
          const e = await api.call('efx.create', { name: freeName('Bewegung: ' + m.label, taken), fixtures: fx, width: size, height: line ? 0 : Math.round(size * 0.8),
            ...m.p, ...(prop ? { propagation: prop } : {}) });
          await api.call('function.speed.set', { id: e.id, duration: dur }).catch(() => {});
          n++;
        }
        banner(`${n} Bewegungs-Effekte angelegt – unter „Alle Funktionen“ und in Einrichten › Bewegungen.`);
      } else {
        const fade = Number(val('fade')) || 0;
        const steps = cueRows.map((r, i) => {
          const fn = st.show.functions.find((f) => f.id === (dlg.querySelector(`[data-cf="${i}"]`)?.value || r.fn));
          return fn && { function: fn.qlcFid, note: dlg.querySelector(`[data-cn="${i}"]`)?.value ?? r.note, fadeIn: fade, hold: null };
        }).filter(Boolean);
        const c = await api.call('chaser.create', { name: freeName(CUE_TEMPLATES[val('tpl')].label, taken), loop: false, steps });
        banner(`Ablauf „${c.name}“ mit ${steps.length} Schritten angelegt – im Bereich „Ablauf“ auswählen.`);
      }
      setTimeout(() => banner(''), 6000);
      dlg.close();
    } catch (e) { q('#asInfo').textContent = 'Fehler: ' + e.message; }
    finally { btn.disabled = false; }
  }

  dlg.addEventListener('click', (e) => {
    const t = e.target.closest('#asTabs button'); if (t) { tab = t.dataset.t; render(); return; }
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
