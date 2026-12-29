// LightDeck Console – Szenen einrichten: Liste, neue Szene, umbenennen, löschen, Lampen mit Reglern je Kanal, anspielen.
// Neue Datei für LightDeck Console (Apache-2.0). API: function.list, scene.get/create/values.set, function.rename/delete/start/stop.
// Redesign R4: Bausteine der Gruppen-Karten in scenegroups.js (auch für die Basis-Karte im Lied); läuft auch in der Schublade (drawer.js).
import { fnNoteField, keepNoteFocus } from './notes.js';
import { colorValues, colorOf as coreColorOf } from './core/colorcore.js';
import { colorMix, syncExtra } from './colormix.js';
import { sceneByFx, channelName, chanAttrs, chanInfo, differs, grpSub, groupLayout, groupInfo, quickValues } from './scenegroups.js';   // gemeinsam mit der Basis-Karte im Lied
import { mountGenerator } from './generator.js';
import { PALETTE_TYPES, paletteSummary } from './palettes.js';
import { lampSources } from './lampsources.js';
import { listTools, sortedFor, byFolder } from './listsort.js';
import { t, tn } from './i18n.js';
import { openCapScenes } from './capscenes.js';
import { capSelect, capValue, syncCapSelect } from './caps.js';
import { fnOptions } from './fnselect.js';
import { isAiFn, onAiIndex, acceptButton, acceptAi } from './aiindex.js';
import { jumpChip } from './jumpchip.js';
import { songList } from './songindex.js';
import { pageHead, edHead, moreMenu, mi, infoTip, emptyCard } from './pagekit.js';
import { foldHtml } from './morefold.js';
import { setBlindSource, setDirtyScenes, glowLamps, isShown } from './statusframes.js';   /* Zustands-Rahmen */
import { uiConfirm, uiPrompt } from './uidialog.js';
import { swatchHtml, swatchFiller, cachedSummary, colorSummaryText } from './scenecolor.js';   /* Farbfeld je Szene */


/**
 * @param {{api, st, $, esc, banner}} ctx
 */
export function mountScenes(ctx) {
  const { api, st, $, esc, banner } = ctx;
  const gen = mountGenerator(ctx);
  let scenes = [];       // [{ id, name, running }]
  // läuft? – Live-Zustand der Bedienseite (per Ereignis aktuell); die Liste kann älter sein (Wettlauf beim Neuladen)
  const isOn = (id) => (st.running && id in st.running ? !!st.running[id] : !!scenes.find((s) => s.id === id)?.running);
  let current = null;    // scene.get
  let fixtures = [];     // fixture.list
  let palettes = [];     // palette.list
  let groups = [];       // group.list
  const box = $('#setupScenes');

  box.innerHTML = `
    ${pageHead({ primary: `<button id="scNew" class="primary">＋ ${t('Neue Szene')}</button>`, extra: `<button id="scGen">✨ ${t('Generator …')}</button><button type="button" id="scMood" data-moodpack title="${t('Passende Szenen, Abläufe und Effekte für einen Anlass: Gottesdienst, Konzert, Theater, Vortrag, Party, Hochzeit')}">✨ ${t('Stimmungs-Paket …')}</button>`,
      tip: t('Eine Szene ist ein fester Licht-Zustand: welche Lampen in welcher Farbe und Helligkeit leuchten. Szenen benutzt du in Abläufen, Liedern und auf Knöpfen im Bedienen.'), topic: 'Szenen',
      info: '<span id="scInfo" class="muted small"></span>',
      more: moreMenu([mi('id="scCaps"', '🪄', t('Aus Programmen …'), t('Je Programm, Farbe oder Gobo eines Kanals eine Szene anlegen')),
        mi('id="scFolder"', '📁', t('Ordner anlegen'), t('Ordner für Szenen anlegen – Szenen dann per Ziehen hineinlegen'))], t('Weitere Aktionen für Szenen')) })}
    <div class="scgrid">
      <ul id="scList" class="sclist" aria-label="${t('Szenen')}"></ul>
      <div id="scEdit" class="scedit"><p class="muted">${t('Links eine Szene wählen oder eine neue anlegen.')}</p></div>
    </div>`;

  const simFx = (fx) => st.show.fixtures.find((f) => f.qlcId === fx.id);
  /** aktuelle Farbe und Helligkeit einer Lampe in der Szene (gemeinsamer Kern, js/core/colorcore.js) */
  const colorOf = (sf, vals) => coreColorOf(sf, vals);
  const chName = (fx, ch) => channelName(simFx(fx), ch);

  /** Auswahl „Palette anwenden“ (leer, wenn es keine Paletten gibt) */
  const palSelect = (attr, label) => (palettes.length ? `<select ${attr} class="palsel" aria-label="${label}"><option value="">🎨 ${label} …</option>${
    palettes.map((p) => `<option value="${p.id}">${PALETTE_TYPES[p.type]?.icon || ''} ${esc(p.name)} (${esc(paletteSummary(p))})</option>`).join('')}</select>` : '');

  // ---------------------------------------------------------------- Aufbau des Editors (Gruppen-Karten, kompakte Lampen-Zeilen)
  const openGroups = new Set();   // aufgeklappte Gruppen-Karten (bleiben beim Neuzeichnen offen)
  const pkTouched = new Map();    // in der Auswahl selbst angeklickte Gruppen → an/aus
  // ---- Vorschau im Raumbild: Ausgabe von QLC+, darüber die Werte der Szene im Editor (auch blind und wenn sie nicht läuft)
  let previewOn = localStorage.getItem('ldc.scenePreview') === '1';
  let overlay = new Map();        // Universe → Map(Index → Wert)
  const saved = new Map();    // Szenen-ID -> gespeicherte Werte vor dem ersten Vormerken (für „Vorher/Nachher“, Zustands-Rahmen)
  let editedId = null;        // zuletzt hier geänderte Szene (Blind-Leiste „Szene läuft nicht“ erst nach einer Änderung)
  let showBefore = false;     // Raumbild zeigt den gespeicherten Stand (Vorher) statt der Änderung (Nachher)
  const previewStore = {
    bufs: new Map(),
    get lastUpdate() { return st.store.lastUpdate; },
    get frames() { return st.store.frames; },
    get(u) {
      let b = this.bufs.get(u); if (!b) { b = new Uint8Array(512); this.bufs.set(u, b); }
      b.set(st.store.get(u));
      const ov = overlay.get(u); if (ov) for (const [i, v] of ov) b[i] = v;
      return b;
    },
  };
  function updatePreview() {
    const visible = !!current && !$('#setupScenes').hidden && !$('#areaSetup').hidden;
    const on = visible && (previewOn || blind || !!lsel?.isActive(roomConsumer));   // beim Auswählen im Raumbild: sehen, was die Leiste tut
    overlay = new Map();
    if (on) {
      const before = showBefore && saved.get(current.id);   // Vorher/Nachher: gespeicherter Stand statt der vorgemerkten Änderungen
      const vals = new Map((before || current.values).map((v) => [v.fixture + ':' + v.channel, v]));
      if (!before) for (const [k, v] of pending) vals.set(k, v);
      for (const v of vals.values()) {
        if (v.value === null || v.value === undefined) continue;
        const fx = fixtures.find((f) => f.id === v.fixture); if (!fx) continue;
        if (!overlay.has(fx.universe)) overlay.set(fx.universe, new Map());
        overlay.get(fx.universe).set(fx.address - 1 + v.channel, v.value);
      }
    }
    st.preview = on ? previewStore : (st.preview?.probe ? st.preview : null);   /* 🎭 Probe im Ablauf (cue.js) nicht abschalten */
    document.body.classList.toggle('scpreviewing', on);
  }
  // Richtung des Farbverlaufs: nach der Anordnung der Gruppe (Raster für RGB-Muster) oder nach DMX-Adresse
  const GRAD_BRIGHT = { flat: t('Helligkeit gleich'), up: t('heller werdend'), down: t('dunkler werdend'), edge: t('außen dunkler'), center: t('innen dunkler') };
  let gradTemplates = [];   // Projekt, Schlüssel "gradients": [{ name, stops, dir, bright, rainbow }]
  const stopHtml = (c, i) => `<span class="gstop"><input type="color" data-pop data-gs value="${c}" aria-label="${t('Farbe {n}', { n: i + 1 })}"><button type="button" data-grm title="${t('Farbe entfernen')}" aria-label="${t('Farbe {n} entfernen', { n: i + 1 })}">✕</button></span>`;
  /** Farbe an der Stelle t (0…1) zwischen beliebig vielen Farbstopps */
  function colorAt(stops, t) {
    const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    if (stops.length === 1) return stops[0];
    const x = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
    const a = rgb(stops[i]), b = rgb(stops[i + 1]);
    return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('');
  }
  /** Helligkeits-Faktor an der Stelle t */
  const brightAt = (mode, t) => (mode === 'up' ? 0.15 + 0.85 * t : mode === 'down' ? 1 - 0.85 * t : mode === 'edge' ? 0.15 + 0.85 * (1 - Math.abs(2 * t - 1))
    : mode === 'center' ? 0.15 + 0.85 * Math.abs(2 * t - 1) : 1);
  const GRAD_DIRS = { lr: t('links → rechts'), rl: t('rechts → links'), tb: t('oben → unten'), bt: t('unten → oben'), dmxup: t('DMX-Adresse aufsteigend'), dmxdown: t('DMX-Adresse absteigend') };
  const gradDir = () => (GRAD_DIRS[localStorage.getItem('ldc.gradDir')] ? localStorage.getItem('ldc.gradDir') : 'lr');
  /** Anteil 0…1 je Lampe für den Verlauf: Raster-Position (gleiche Spalte/Reihe = gleiche Farbe) bzw. Rang der DMX-Adresse */
  function gradPositions(g, ids, dir) {
    const out = new Map();
    if (dir === 'dmxup' || dir === 'dmxdown') {
      const sorted = [...ids].sort((a, b) => { const fa = fixtures.find((f) => f.id === a), fb = fixtures.find((f) => f.id === b); return (fa.universe - fb.universe) || (fa.address - fb.address); });
      if (dir === 'dmxdown') sorted.reverse();
      sorted.forEach((id, i) => out.set(id, sorted.length > 1 ? i / (sorted.length - 1) : 0));
      return out;
    }
    const axis = dir === 'lr' || dir === 'rl' ? 0 : 1;
    const pos = new Map();
    for (const id of ids) { const cells = (g.grid || []).filter((c) => c[2] === id); if (cells.length) pos.set(id, cells.reduce((s2, c) => s2 + c[axis], 0) / cells.length); }
    const vals = [...pos.values()], min = Math.min(...vals), max = Math.max(...vals);
    ids.forEach((id, i) => {
      // ohne Platz im Raster (oder alle gleich): nach Reihenfolge in der Gruppe
      let t = pos.has(id) && max > min ? (pos.get(id) - min) / (max - min) : (ids.length > 1 ? i / (ids.length - 1) : 0);
      if (dir === 'rl' || dir === 'bt') t = 1 - t;
      out.set(id, t);
    });
    return out;
  }
  // ---- Werte zwischen Lampen kopieren (wie Kopieren/Einfügen im Szenen-Editor von QLC+): gleiche Lampenart nach Kanal,
  // sonst nach Bedeutung der Kanäle (Rot auf Rot, Dimmer auf Dimmer, Pan auf Pan …, Köpfe einzeln). Bleibt über Szenen hinweg.
  let clip = null;
  function copyFrom(fxId) {
    const fx = fixtures.find((f) => f.id === fxId), sf = simFx(fx || {});
    const vals = current.values.filter((v) => v.fixture === fxId);
    if (!fx || !vals.length) { banner(t('Diese Lampe hat in der Szene noch keine Werte.'), 'bad'); return; }
    const roles = new Map();
    for (const v of vals) { const c = sf?.channels?.[v.channel]; if (c && c.role !== 'other') roles.set(c.role + '@' + (c.head || 0), v.value); }
    clip = { name: fx.name, key: `${fx.manufacturer}\n${fx.model}\n${fx.mode}\n${fx.channels}`, vals: vals.map(({ channel, value }) => ({ channel, value })), roles };
    renderEdit();
    banner(t('Werte von „{name}“ kopiert – 📋 bei einer anderen Lampe oder Gruppe fügt sie ein.', { name: fx.name })); setTimeout(() => banner(''), 3000);
  }
  /** Werte für eine Ziellampe aus der Zwischenablage */
  function pasteValues(fxId) {
    const fx = fixtures.find((f) => f.id === fxId); if (!fx || !clip) return [];
    if (`${fx.manufacturer}\n${fx.model}\n${fx.mode}\n${fx.channels}` === clip.key) return clip.vals.map((v) => ({ fixture: fxId, ...v }));
    const out = [];
    (simFx(fx)?.channels || []).forEach((c, ch) => {
      const v = clip.roles.get(c.role + '@' + (c.head || 0)) ?? clip.roles.get(c.role + '@0') ?? clip.roles.get(c.role + '@1');
      if (v !== undefined && c.role !== 'other') out.push({ fixture: fxId, channel: ch, value: v });
    });
    return out;
  }
  // Farbauswahl (nur die Regler, die die Lampen haben), „eigene Farbe“: scenegroups.js
  const ownHtml = (fx) => ` <small class="ownbadge">${t('eigene Farbe')}</small><button type="button" class="likegrp" data-likegrp="${fx.id}" title="${t('Wieder wie die Gruppe')}" aria-label="${t('{name} wieder wie die Gruppe', { name: esc(fx.name) })}">↺</button>`;
  /**
   * „eigene Farbe“ und ↺ einer Gruppen-Karte sofort nachführen (sonst erst beim nächsten Neuzeichnen): Farbe/Helligkeit jeder Lampe aus
   * ihren Kanal-Reglern, Gruppe wie in lampsHtml (erste Lampe mit Farbe, hellste Lampe).
   */
  const ownDirty = new Set();
  function markOwn(section) {
    const card = section?.closest('.scgcard'); if (!card) return;
    if (!ownDirty.size) queueMicrotask(() => { for (const c of ownDirty) refreshOwn(c); ownDirty.clear(); });
    ownDirty.add(card);
  }
  function refreshOwn(card) {
    if (!card.isConnected) return;
    const rows = [...card.querySelectorAll('.scgbody > .scfx[data-fx]')];
    const cols = rows.map((sec) => {
      const vals = new Map();
      for (const r of sec.querySelectorAll('.chans input[type=range][data-ch]')) if (!r.parentElement.classList.contains('unset')) vals.set(Number(r.dataset.ch), Number(r.value));
      return colorOf(simFx({ id: Number(sec.dataset.fx) }), vals);
    });
    if (!cols.length) return;
    const col = cols.find((c) => c.hasColor) || cols[0];
    const grp = { hex: col.hex, level: Math.max(0, ...cols.map((c) => Number(c.level) || 0)), hasColor: col.hasColor };
    let nOwn = 0;
    rows.forEach((sec, i) => {
      const own = differs(cols[i], grp), name = sec.querySelector('.scname'), badge = name?.querySelector('.ownbadge');
      if (own) nOwn++;
      if (own && !badge) { const fx = fixtures.find((f) => f.id === Number(sec.dataset.fx)); if (fx) name.querySelector(':scope > small.muted')?.insertAdjacentHTML('afterend', ownHtml(fx)); }
      if (!own && badge) { badge.remove(); name.querySelector('.likegrp')?.remove(); }
    });
    const sub = card.querySelector('.scgtoggle small.muted');
    if (sub) sub.textContent = grpSub(rows.length, nOwn, card.classList.contains('chosen'));
  }
  /** eine Lampe als kompakte Zeile: Farbpunkt, Name, Helligkeit, ✕ – Kanäle und Palette aufklappbar */
  function lampRow(fxId, vals, grp = null) {
    const fx = fixtures.find((f) => f.id === fxId); if (!fx) return '';
    const sf = simFx(fx), col = colorOf(sf, vals), quick = sf && (col.hasColor || col.hasDimmer);
    // in einer Gruppen-Karte: weicht die Lampe von der Gruppe ab? → Hinweis „eigene Farbe“ und ↺ „wie Gruppe“
    const own = grp && differs(col, grp);
    return `<section class="scfx" data-fx="${fxId}">
      <div class="scrow">${col.hasColor ? `<input type="color" data-pop class="fxcolor" value="${col.hex}" ${chanAttrs([sf], [vals])} aria-label="${t('Farbe {name}', { name: esc(fx.name) })}">` : `<span class="nocolor" title="${t('ohne Farbe')}"></span>`}
        <span class="scname"><b>${esc(fx.name)}</b> <small class="muted">U${fx.universe}·${fx.address}</small>${own ? ownHtml(fx) : ''}<small class="scsrc" data-src="${fxId}"></small></span>
        ${quick ? `<label class="lvl" title="${t('Helligkeit')}"><input type="range" class="fxlevel" min="0" max="255" value="${col.level}" aria-label="${t('Helligkeit {name}', { name: esc(fx.name) })}"><b>${Math.round(col.level / 2.55)} %</b></label>` : '<span></span>'}
        <span class="cpbtns"><button type="button" data-cpfx="${fxId}" title="${t('Werte dieser Lampe kopieren')}" aria-label="${t('Werte von {name} kopieren', { name: esc(fx.name) })}">⧉</button>${clip ? `<button type="button" data-pafx="${fxId}" title="${t('Werte von „{name}“ einfügen', { name: esc(clip.name) })}" aria-label="${t('Werte einfügen in {name}', { name: esc(fx.name) })}">📋</button>` : ''}</span>
        <button type="button" data-rmfx="${fxId}" title="${t('Lampe aus der Szene nehmen')}" aria-label="${t('{name} aus der Szene nehmen', { name: esc(fx.name) })}">✕</button></div>
      <details class="more" ${quick ? '' : 'open'}><summary>${t('Kanäle')}${palettes.length ? ' · ' + t('Palette') : ''}</summary>${palSelect(`data-palfx="${fxId}"`, t('Palette'))}
      <div class="chans">${Array.from({ length: fx.channels }, (_, ch) => {
        const has = vals.has(ch), v = vals.get(ch) ?? 0, caps = sf?.channels?.[ch]?.caps;
        return `<label class="${has ? '' : 'unset'}${caps ? ' hascaps' : ''}"><span>${esc(chName(fx, ch))}</span><input type="range" min="0" max="255" value="${v}" data-ch="${ch}"><b>${has ? v : '–'}</b>${caps ? capSelect(caps, v, `data-capch="${ch}"`, !has) : ''}</label>`;
      }).join('')}</div></details></section>`;
  }
  /** Gruppen-Karten (jede Lampe nur in der ersten passenden Gruppe) und „Einzelne Lampen“ */
  // Einstellungen des Farbverlaufs je Gruppe (Farben, Richtung, Helligkeit, Regenbogen) über das Neuzeichnen hinweg behalten –
  // z. B. nach An/Aus, ohne dass der Verlauf schon angewendet wurde
  const gradUi = new Map();
  function captureGrad() {
    for (const card of document.querySelectorAll('#setupScenes .scgrp[data-grp] .scgrad')) {
      const id = card.closest('[data-grp]').dataset.grp;
      gradUi.set(id, { stops: [...card.querySelectorAll('[data-gs]')].map((i) => i.value), dir: card.querySelector('[data-gdir]')?.value,
        bright: card.querySelector('[data-gbr]')?.value, rainbow: !!card.querySelector('[data-grain]')?.checked });
    }
  }
  function lampsHtml(byFx) {
    captureGrad();
    // Gruppen, die der Szene hinzugefügt wurden, zuerst – ihre Lampen bleiben bei ihnen; übrige Lampen in die kleinste Gruppe (scenegroups.js)
    const layout = groupLayout(byFx, groups, current.groups), cards = [];
    const sfOf = (id) => simFx(fixtures.find((f) => f.id === id) || {});
    for (const { g, ids, chosen } of layout.cards) {
      // Farbe/Helligkeit der Gruppe: erste Lampe mit Farbe, hellste Lampe (nach einem Verlauf nicht die erste)
      const { cols, grp: grpInfo, nOwn } = groupInfo(ids, byFx, sfOf);
      const col = grpInfo, level = grpInfo.level;
      const open = openGroups.has(g.id);
      // enthaltene Untergruppen (z. B. Links/Rechts in „Alle RGB“): als Farbknöpfe, um sie anders zu färben
      const inCard = new Set(ids);
      const subs = groups.filter((sg) => sg.id !== g.id && sg.fixtures.length < ids.length && sg.fixtures.some((id) => inCard.has(id)) && sg.fixtures.every((id) => inCard.has(id) || !byFx.has(id)));
      cards.push(`<section class="scgrp scgcard ${chosen ? 'chosen' : ''}" data-grp="${g.id}">
        <div class="scrow">${col.hasColor ? `<input type="color" data-pop class="grpcolor" value="${col.hex}" ${chanAttrs(ids.map((id) => simFx(fixtures.find((f) => f.id === id) || {})), ids.map((id) => byFx.get(id) || new Map()))} aria-label="${t('Farbe Gruppe {name}', { name: esc(g.name) })}">` : '<span class="nocolor"></span>'}
          <button type="button" class="scgtoggle" data-gtoggle="${g.id}" aria-expanded="${open}"><span class="car">${open ? '▾' : '▸'}</span> <b>${esc(g.name)}</b> <small class="muted">${grpSub(ids.length, nOwn, chosen)}</small></button>
          <label class="lvl" title="${t('Helligkeit für alle')}"><input type="range" class="grplevel" min="0" max="255" value="${level}" aria-label="${t('Helligkeit Gruppe {name}', { name: esc(g.name) })}"><b>${Math.round(level / 2.55)} %</b></label>
          ${clip ? `<button type="button" data-pagrp="${g.id}" title="${t('Werte von „{name}“ in alle Lampen der Gruppe einfügen', { name: esc(clip.name) })}">📋</button>` : ''}
          <button type="button" class="rmgrp" data-rmgrp="${g.id}" title="${t('Alle Lampen dieser Gruppe aus der Szene nehmen')}" aria-label="${t('Gruppe {name} aus der Szene nehmen', { name: esc(g.name) })}">✕</button></div>
        ${cols.some((c) => c.hasColor) && ids.length > 1 ? `<div class="scgrad"><span class="muted small">${t('Farbverlauf über die Gruppe:')}</span>
          <span class="gstops">${(gradUi.get(String(g.id))?.stops || ['#ff0000', '#0040ff']).map((c, i) => stopHtml(c, i)).join('')}<button type="button" data-gadd title="${t('Farbe dazu (höchstens 6)')}" aria-label="${t('Farbe hinzufügen')}">＋</button></span>
          <select data-gdir aria-label="${t('Richtung des Verlaufs')}">${Object.entries(GRAD_DIRS).map(([k, v]) => `<option value="${k}" ${k === (gradUi.get(String(g.id))?.dir || gradDir()) ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <select data-gbr aria-label="${t('Helligkeit im Verlauf')}">${Object.entries(GRAD_BRIGHT).map(([k, v]) => `<option value="${k}" ${k === gradUi.get(String(g.id))?.bright ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <label class="chk"><input type="checkbox" data-grain ${gradUi.get(String(g.id))?.rainbow ? 'checked' : ''}> ${t('Regenbogen')}</label><button type="button" data-gapply="${g.id}">🌈 ${t('Verlauf anwenden')}</button>
          <select data-gtpl aria-label="${t('Vorlage laden')}"><option value="">${t('Vorlage …')}</option>${gradTemplates.map((tp, i) => `<option value="${i}">${esc(tp.name)}</option>`).join('')}</select>
          <button type="button" data-gsave title="${t('Farben, Richtung und Helligkeit als Vorlage speichern')}">💾 ${t('Vorlage')}</button></div>` : ''}
        ${subs.length && col.hasColor ? `<div class="subchips"><span class="muted small">${t('Teile anders färben:')}</span>${subs.map((sg) => {
          const sids = sg.fixtures.filter((id) => inCard.has(id));
          return `<label class="subchip" title="${t('{name}: {n} Lampen anders färben', { name: esc(sg.name), n: sids.length })}"><input type="color" data-pop class="subcolor" data-sub="${sg.id}" value="${col.hex}" ${chanAttrs(sids.map((id) => simFx(fixtures.find((f) => f.id === id) || {})), sids.map((id) => byFx.get(id) || new Map()))} aria-label="${t('Farbe {name}', { name: esc(sg.name) })}"> ${esc(sg.name)}</label>`;
        }).join('')}</div>` : ''}
        <div class="scgbody" ${open ? '' : 'hidden'}>${ids.map((id) => lampRow(id, byFx.get(id), grpInfo)).join('')}</div></section>`);
    }
    const single = layout.single;
    return (cards.length ? `<h4 class="schead">${t('Gruppen')}</h4>${cards.join('')}` : '')
      + (single.length ? `<h4 class="schead">${cards.length ? t('Einzelne Lampen') : t('Lampen')}</h4>${single.map((id) => lampRow(id, byFx.get(id))).join('')}` : '');
  }
  /** Vorschau: Farbe und Helligkeit jeder Lampe der Szene (aus den Reglern im Editor) – je Gruppen-Karte als Matrix in der
   *  Anordnung der Gruppe (Einrichten › Gruppen), übrige Lampen als Reihe */
  function renderPreview() {
    const bar = box.querySelector('#scPreview'); if (!bar) return;
    const colorOfSec = (sec) => {
      const c = sec.querySelector('.fxcolor')?.value || '#ffffff', lv = Number(sec.querySelector('.fxlevel')?.value ?? 255) / 255;
      const n = parseInt(c.slice(1), 16), rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(x * (0.15 + 0.85 * lv)));
      return { css: `rgb(${rgb.join(',')})`, lv, name: sec.querySelector('.scname b')?.textContent || '' };
    };
    const secOf = (id) => box.querySelector(`#scEdit .scfx[data-fx="${id}"]`);
    const cell = (s2, extra = '') => `<i title="${esc(s2.name)} – ${Math.round(s2.lv * 100)} %" style="background:${s2.css};${s2.lv < 0.02 ? 'opacity:.35;' : ''}${extra}"></i>`;
    const covered = new Set(), parts = [];
    for (const card of box.querySelectorAll('#scEdit .scgcard[data-grp]')) {
      const g = groups.find((x) => x.id === Number(card.dataset.grp));
      const cells = (g?.grid || []).filter((c) => secOf(c[2]));
      if (!g || !cells.length || !(g.columns > 0) || !(g.rows > 0)) continue;
      cells.forEach((c) => covered.add(c[2]));
      parts.push(`<div class="scpvgrp" title="${esc(g.name)}"><small>${esc(g.name)}</small><div class="scpvgrid" style="grid-template-columns:repeat(${g.columns}, minmax(8px, 22px));grid-template-rows:repeat(${g.rows}, 14px)">${
        cells.map((c) => cell(colorOfSec(secOf(c[2])), `grid-column:${c[0] + 1};grid-row:${c[1] + 1}`)).join('')}</div></div>`);
    }
    const rest = [...box.querySelectorAll('#scEdit .scfx')].filter((sec) => !covered.has(Number(sec.dataset.fx)));
    if (rest.length) parts.push(`<div class="scpvgrp"><small>${parts.length ? t('weitere') : ''}</small><div class="scpvrow">${rest.map((sec) => cell(colorOfSec(sec))).join('')}</div></div>`);
    bar.innerHTML = parts.join('') || `<span class="muted small">${t('noch keine Lampen')}</span>`;
  }
  /** Vergleich: je Lampe Farbe und Helligkeit in der anderen und in dieser Szene, Unterschiede markiert */
  async function renderCompare() {
    const tbl = box.querySelector('#cmpTable'); if (!tbl || !current) return;
    let other;
    try { other = await api.call('scene.get', { id: Number(box.querySelector('#cmpOther').value) }); } catch (err) { tbl.textContent = err.message; return; }
    const map = (sc) => { const m = new Map(); for (const v of sc.values) { if (!m.has(v.fixture)) m.set(v.fixture, new Map()); m.get(v.fixture).set(v.channel, v.value); } return m; };
    const a = map(other), b = map(current);
    const ids = [...new Set([...a.keys(), ...b.keys()])];
    const cell = (fx, vals) => {
      if (!vals) return '<td class="muted">–</td>';
      const c = colorOf(simFx(fx), vals); const lv = c.level / 255;
      return `<td><i class="cmpsw" style="background:${c.hex};opacity:${0.25 + 0.75 * lv}"></i> ${Math.round(lv * 100)} %</td>`;
    };
    tbl.innerHTML = `<table class="cmptable"><thead><tr><th>${t('Lampe')}</th><th>${esc(other.name)}</th><th>${esc(current.name)}</th></tr></thead><tbody>${ids.map((id) => {
      const fx = fixtures.find((f) => f.id === id); if (!fx) return '';
      const same = JSON.stringify([...(a.get(id) || new Map())].sort()) === JSON.stringify([...(b.get(id) || new Map())].sort());
      return `<tr class="${same ? 'same' : 'diff'}"><td>${esc(fx.name)}</td>${cell(fx, a.get(id))}${cell(fx, b.get(id))}</tr>`;
    }).join('')}</tbody></table><p class="muted small">${t('{n} von {m} Lampen unterschiedlich.', { n: ids.filter((id) => JSON.stringify([...(a.get(id) || new Map())].sort()) !== JSON.stringify([...(b.get(id) || new Map())].sort())).length, m: ids.length })}</p>`;
  }

  /** Hinweise: was sonst gerade auf die Lampen wirkt (andere laufende Funktionen, Gruppen-Farbe mit Vorrang, Fader) */
  function renderSources() {
    if (!current || $('#setupScenes').hidden) return;
    const src = lampSources(st);
    for (const el of box.querySelectorAll('#scEdit .scsrc[data-src]')) {
      const fx = fixtures.find((f) => f.id === Number(el.dataset.src)), sf = fx && simFx(fx);
      const list = (sf && src.get(sf.id) || []).filter((x) => !(x.kind === 'run' && x.fn === current.id));
      const ov = list.filter((x) => x.kind === 'override'), other = list.filter((x) => x.kind !== 'override');
      const txt = (ov.length ? '⚠ ' + t('Vorrang: {list}', { list: ov.map((x) => x.text).join(', ') }) : '') + (ov.length && other.length ? ' · ' : '') + (other.length ? t('auch: {list}', { list: other.map((x) => x.text).join(', ') }) : '');
      if (el.textContent !== txt) { el.textContent = txt; el.classList.toggle('warn', !!ov.length); }
    }
  }
  setInterval(() => { renderSources(); updatePreview(); syncRoomPick(); }, 1000);   // auch: Vorschau aus, sobald der Editor nicht mehr sichtbar ist
  // Auswahl „Lampen und Gruppen“ (Häkchen; Gruppe = alle ihre Lampen)
  function pickerHtml(inScene) {
    const gState = (g) => { const n = g.fixtures.filter((id) => inScene.has(id)).length; return n === 0 ? '' : n === g.fixtures.length ? 'checked' : 'data-part="1"'; };
    return `<div class="scpicker" id="scPicker">
      <div class="pkhead"><b>${t('Lampen und Gruppen in der Szene')}</b><input type="search" id="pkSearch" placeholder="${t('Suchen …')}" aria-label="${t('Lampen suchen')}"></div>
      ${groups.length ? `<div class="pkgroups">${groups.map((g) => `<label class="pkg"><input type="checkbox" data-pkg="${g.id}" ${gState(g)}> ${esc(g.name)} <small class="muted">${g.fixtures.length}</small></label>`).join('')}</div>` : ''}
      <div class="pklamps">${fixtures.map((f) => `<label class="pkl" data-name="${esc(f.name.toLowerCase())}"><input type="checkbox" data-pkf="${f.id}" ${inScene.has(f.id) ? 'checked' : ''}> ${esc(f.name)} <small class="muted">U${f.universe}·${f.address}</small></label>`).join('')}</div>
      <div class="row end"><span class="muted small grow" id="pkInfo"></span><button type="button" id="pkCancel">${t('Abbrechen')}</button><button type="button" id="pkApply" class="primary">${t('Übernehmen')}</button></div></div>`;
  }
  function pickerSync() {
    const pk = box.querySelector('#scPicker'); if (!pk) return;
    const on = new Set([...pk.querySelectorAll('[data-pkf]:checked')].map((i) => Number(i.dataset.pkf)));
    // selbst gewählte Gruppen (in der Szene oder hier angeklickt) – und welche nur „mit drin“ sind (über eine größere gewählte)
    const chosen = groups.filter((g) => (pkTouched.has(g.id) ? pkTouched.get(g.id) : (current?.groups || []).includes(g.id)));
    for (const c of pk.querySelectorAll('[data-pkg]')) {
      const g = groups.find((x) => x.id === Number(c.dataset.pkg)); const n = g ? g.fixtures.filter((id) => on.has(id)).length : 0;
      c.checked = !!g && n === g.fixtures.length && n > 0; c.indeterminate = n > 0 && !c.checked;
      const own = chosen.includes(g), via = !own && c.checked && chosen.find((x) => x !== g && g.fixtures.every((id) => x.fixtures.includes(id)));
      const lab = c.closest('.pkg'); lab.classList.toggle('own', own); lab.classList.toggle('via', !!via);
      let note = lab.querySelector('.pkvia');
      if (via) { if (!note) { note = document.createElement('small'); note.className = 'pkvia'; lab.append(note); } note.textContent = t('über „{name}“', { name: via.name }); }
      else note?.remove();
    }
    pk.querySelector('#pkInfo').textContent = tn(on.size, '1 Lampe gewählt', '{n} Lampen gewählt');
  }
  /** Farbe/Helligkeit einer Gruppe auf alle ihre Lampen in der Szene (und deren Regler) übertragen */
  function applyGroup(row) {
    const g = groups.find((x) => x.id === Number(row.dataset.grp)); if (!g) return;
    const hex = row.querySelector('.grpcolor')?.value, level = Number(row.querySelector('.grplevel').value);
    row.querySelector('.scrow .lvl b').textContent = Math.round(level / 2.55) + ' %';
    for (const id of g.fixtures) {
      const section = box.querySelector(`.scfx[data-fx="${id}"]`); if (!section) continue;
      const c = section.querySelector('.fxcolor'), l = section.querySelector('.fxlevel');
      if (c && hex) c.value = hex; if (l) l.value = level;
      const gc = row.querySelector('.grpcolor');   // Weiß/Amber/UV aus der Gruppen-Farbauswahl mitgeben
      if (c) syncExtra(gc, c);
      applyQuick(section);
    }
    renderPreview();
  }

  // ---------------------------------------------------------------- Lampen im Raumbild auswählen (lampselect.js, Konzept Teil C)
  // Antippen im Raumbild (Grundriss/3D) wählt Lampen, die Leiste unten gibt ihnen Farbe/Helligkeit/Palette in DIESER Szene
  // (fehlende Lampen kommen dazu). Die Liste markiert dieselben Lampen (.scfx.sel); Antippen des Namens wählt ebenfalls.
  const lsel = ctx.lampSelect;
  let roomPick = localStorage.getItem('ldc.roomPick') === '1';
  const showIdOf = (qid) => st.show?.fixtures?.find((f) => f.qlcId === qid)?.id;
  const selQids = () => [...(lsel?.ids || [])].map((id) => st.show?.fixtures?.find((f) => f.id === id)?.qlcId).filter((q) => fixtures.some((f) => f.id === q));
  const inSceneSet = () => new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
  function markSelection(ids = lsel?.ids) {
    const on = !!lsel?.isActive(roomConsumer);
    for (const sec of box.querySelectorAll('#scEdit .scfx[data-fx]')) sec.classList.toggle('sel', on && !!ids?.has(showIdOf(Number(sec.dataset.fx))));
    for (const card of box.querySelectorAll('#scEdit .scgcard')) {
      const n = card.querySelectorAll('.scfx.sel').length;
      card.classList.toggle('hassel', n > 0);
      card.querySelector('.scgtoggle')?.setAttribute('data-sel', n ? tn(n, '1 gewählt', '{n} gewählt') : '');
    }
  }
  /** gewählte Lampen, die noch nicht in der Szene sind, mit Farbe/Helligkeit der Leiste hinzufügen (immer nur ein Vorgang gleichzeitig) */
  let ensuring = null;
  async function ensureInScene(qids, hex, level) {
    while (ensuring) await ensuring.catch(() => {});
    const inScene = inSceneSet(), missing = qids.filter((id) => !inScene.has(id));
    if (!missing.length) return;
    const values = [];
    for (const id of missing) {
      const fx = fixtures.find((f) => f.id === id); if (!fx) continue;
      const sf = simFx(fx);
      const vals = new Map(Array.from({ length: fx.channels }, (_, ch) => [ch, 0]));
      if (sf) colorValues(sf, hex || '#ffffff', level ?? 255, colorMix()).forEach((v, ch) => { if (v !== null && v !== undefined) vals.set(ch, v); });
      for (const [channel, value] of vals) values.push({ fixture: id, channel, value });
    }
    ensuring = (async () => { await flush(); await setVals(values); renderEdit(); })();
    try { await ensuring; } finally { ensuring = null; }
  }
  const roomConsumer = {
    visible: () => !!current && roomPick && !box.hidden && !$('#areaSetup').hidden,
    onChange: (ids) => markSelection(ids),
    palettes: () => palettes.map((p) => ({ id: p.id, label: `${PALETTE_TYPES[p.type]?.icon || ''} ${p.name} (${paletteSummary(p)})` })),
    colorInfo(ids) {
      const qids = [...ids].map((id) => st.show?.fixtures?.find((f) => f.id === id)?.qlcId).filter(Number.isInteger);
      const sfs = qids.map((q) => simFx({ id: q })).filter(Boolean);
      const byFx = new Map();
      for (const v of current?.values || []) { if (!byFx.has(v.fixture)) byFx.set(v.fixture, new Map()); byFx.get(v.fixture).set(v.channel, v.value); }
      const first = sfs.map((sf) => ({ sf, col: colorOf(sf, byFx.get(sf.qlcId) || new Map()), inScene: byFx.has(sf.qlcId) })).find((x) => x.inScene && (x.col.hasColor || x.col.hasDimmer));
      return { ...chanInfo(sfs, sfs.map((sf) => byFx.get(sf.qlcId) || new Map())), ...(first ? { hex: first.col.hasColor ? first.col.hex : undefined, level: Number(first.col.level) || 0 } : {}) };
    },
    /** „Kanäle …“: aktueller Wert je Kanalart (erste gewählte Lampe in der Szene, die den Kanal hat; Vorgemerktes zählt) */
    chanValues(ids) {
      const out = {};
      const vals = new Map((current?.values || []).map((v) => [v.fixture + ':' + v.channel, v.value]));
      for (const [k, v] of pending) vals.set(k, v.value);
      for (const id of ids) {
        const sf = st.show?.fixtures?.find((f) => f.id === id); if (!sf || !Number.isInteger(sf.qlcId)) continue;
        (sf.channels || []).forEach((c, ch) => { const v = vals.get(sf.qlcId + ':' + ch); if (v !== undefined && v !== null && out[c.role] === undefined) out[c.role] = v; });
      }
      return out;
    },
    async apply(o) {
      if (!current) return;
      const qids = selQids(); if (!qids.length) return;
      try {
        if (o.kind === 'chan') {   // alle Kanäle dieser Art der gewählten Lampen (fehlende Lampen kommen mit Farbe/Helligkeit der Leiste dazu)
          await ensureInScene(qids, o.hex, o.level);
          for (const id of qids) {
            const sf = simFx({ id }); if (!sf) continue;
            const sec = box.querySelector(`#scEdit .scfx[data-fx="${id}"]`);
            sf.channels.forEach((c, ch) => {
              if (c.role !== o.role) return;
              queueValue(id, ch, o.value);
              const r = sec?.querySelector(`input[type=range][data-ch="${ch}"]`);
              if (r) { r.value = o.value; r.nextElementSibling.textContent = o.value; r.parentElement.classList.remove('unset'); syncCapSelect(r.parentElement.querySelector('select[data-capch]'), c.caps, o.value); }
            });
            markOwn(sec);
          }
          renderPreview(); return;
        }
        if (o.kind === 'palette') {
          await flush();
          const values = await api.call('palette.values', { id: o.palette, fixtures: qids });
          if (!values.length) { banner(t('Diese Lampen haben keine passenden Kanäle für die Palette.'), 'bad'); return; }
          await setVals(values); renderEdit(); return;
        }
        await ensureInScene(qids, o.hex, o.level);
        for (const id of qids) {
          const sec = box.querySelector(`#scEdit .scfx[data-fx="${id}"]`); if (!sec) continue;
          const c = sec.querySelector('.fxcolor'), l = sec.querySelector('.fxlevel');
          if (o.kind === 'color' && c) {
            c.value = o.hex;
            if (l && Number(l.value) === 0) l.value = o.level > 0 ? o.level : 255;   // Farbe auf eine dunkle Lampe: mit der Helligkeit der Leiste, sonst sähe man nichts
            syncExtra(o.input, c);
          }
          if (o.kind === 'level' && l) l.value = o.level;
          if ((o.kind === 'color' && c) || (o.kind === 'level' && l)) applyQuick(sec);
        }
        renderPreview();
      } catch (err) { banner(err.message, 'bad'); }
    },
  };
  /** Auswahl-Modus an, solange der Szenen-Editor mit einer Szene sichtbar ist und der Schalter an ist */
  function syncRoomPick() {
    if (!lsel) return;
    const want = roomConsumer.visible();
    if (want && !lsel.isActive(roomConsumer)) { lsel.activate(roomConsumer); updatePreview(); }
    else if (!want && lsel.isActive(roomConsumer)) { lsel.deactivate(roomConsumer); markSelection(); updatePreview(); }
    else if (want) markSelection();
    const b = box.querySelector('#scRoomPick'); if (b) { b.classList.toggle('on', roomPick); b.setAttribute('aria-pressed', String(roomPick)); }
  }

  let listSeq = 0;   // nur der jüngste Ladevorgang zählt (eine ältere Liste ohne die gerade angelegte Szene würde sie „verlieren“)
  // Liste mit Suche und Sortierung (Name A–Z, neueste/älteste zuerst)
  // Ordner (QLC+-Funktionsordner): Überschriften in der Liste, Szenen per Ziehen hineinlegen; leere neue Ordner bis zum ersten Hineinlegen
  let scTools = null;
  const newFolders = new Set();
  function renderSceneList() {
    scTools ??= listTools($('#scList'), 'scenes', renderSceneList);
    const shown = scTools.apply(scenes);
    const groups = byFolder(shown, (x) => x.path || '');
    for (const f of newFolders) if (!groups.some(([k]) => k === f)) groups.push([f, []]);
    if (newFolders.size || groups.some(([k]) => k)) { if (!groups.some(([k]) => k === '')) groups.unshift(['', []]); }
    const item = (sc) => { const sw = cachedSummary(st.show, sc.id);
      return `<li data-f="${esc(sc.path || '')}"><button data-id="${sc.id}" class="scrow ${current?.id === sc.id ? 'on' : ''}${isOn(sc.id) ? ' run' : ''}" ${sw ? `title="${esc(colorSummaryText(sw))}"` : ''}>${swatchHtml(sw, sc.id)}${isAiFn(sc.id) ? '🤖 ' : ''}${esc(sc.name)}${isOn(sc.id) ? ` <small>· ${t('an')}</small>` : ''}</button></li>`; };
    const withHeads = groups.length > 1 || (groups[0] && groups[0][0]);
    $('#scList').innerHTML = groups.map(([k, list]) => (withHeads ? `<li class="scfolder" data-folder="${esc(k)}"><span>${k ? '📁 ' + esc(k) : t('Ohne Ordner')}</span>
        <small class="muted">${list.length}</small>${k ? `<button type="button" data-fren="${esc(k)}" title="${t('Ordner umbenennen')}" aria-label="${t('Ordner umbenennen')}">✎</button>` : ''}</li>` : '')
        + (list.length ? list.map(item).join('') : withHeads ? '<li class="scfolderempty muted small" data-f="' + esc(k) + '">' + t('Szene hierher ziehen') + '</li>' : '')).join('')
      || `<li class="muted small">${scenes.length ? t('Nichts gefunden.') : t('Noch keine Szenen.')}</li>`;
    swFill.scan();
  }
  // Farbfelder: nur sichtbare Zeilen, im Leerlauf gerechnet; nach dem Neuladen der Show (Szene geändert) neu
  const swFill = swatchFiller($('#scList'), () => st.show);
  window.addEventListener('ldc:show', () => swFill.scan());
  async function moveToFolder(id, folder) {
    const sc = scenes.find((x) => x.id === id); if (!sc || (sc.path || '') === folder) return;
    try { await api.call('function.path.set', { id, path: folder }); newFolders.delete(folder); sc.path = folder; renderSceneList(); }
    catch (err) { banner(err.message, 'bad'); }
  }
  // Ziehen: Maus sofort (nach ein paar Pixeln), Finger nach kurzem Halten; Ziel = Ordner-Überschrift oder eine Szene in einem Ordner
  let fdrag = null, suppressClick = false;
  const listEl = $('#scList');
  listEl.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button[data-id]'); if (!b || e.button > 0) return;
    fdrag = { id: Number(b.dataset.id), b, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType !== 'mouse' };
    if (fdrag.touch) fdrag.timer = setTimeout(() => { if (fdrag) { fdrag.on = true; b.classList.add('fdragging'); navigator.vibrate?.(15); } }, 350);
  });
  addEventListener('pointermove', (e) => {
    if (!fdrag) return;
    const far = Math.hypot(e.clientX - fdrag.x, e.clientY - fdrag.y) > 8;
    if (!fdrag.on) { if (far && fdrag.touch) { clearTimeout(fdrag.timer); fdrag = null; return; } if (far) { fdrag.on = true; fdrag.b.classList.add('fdragging'); } else return; }
    e.preventDefault();
    fdrag.lx = e.clientX; fdrag.ly = e.clientY;
    // am oberen/unteren Rand der Liste: mitscrollen (lange Listen, Handy)
    //   (Rand = sichtbarer Teil der Liste: auf Tablet/PC scrollt auch der Bereich drumherum, die Liste kann unter der Bildkante enden)
    const area = listEl.closest('.area'), lr = listEl.getBoundingClientRect(), ar = area ? area.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    const top = Math.max(lr.top, ar.top, 0), bottom = Math.min(lr.bottom, ar.bottom, innerHeight), edge = 48;
    const v = e.clientY < top + edge ? -(top + edge - e.clientY) : e.clientY > bottom - edge ? e.clientY - (bottom - edge) : 0;
    fdrag.scroll = Math.max(-24, Math.min(24, v / 2));
    if (fdrag.scroll && !fdrag.raf) {
      const step = () => {
        if (!fdrag?.scroll) { if (fdrag) fdrag.raf = 0; return; }
        const before = listEl.scrollTop; listEl.scrollTop += fdrag.scroll;
        if (listEl.scrollTop === before && area) {   // Liste am Ende: den Bereich scrollen – nur solange die Liste dort noch übersteht
          const l2 = listEl.getBoundingClientRect(), a2 = area.getBoundingClientRect();
          if ((fdrag.scroll > 0 && l2.bottom > Math.min(a2.bottom, innerHeight) + 1) || (fdrag.scroll < 0 && l2.top < Math.max(a2.top, 0) - 1)) area.scrollTop += fdrag.scroll;
        }
        fdrag.raf = requestAnimationFrame(step);
      };
      fdrag.raf = requestAnimationFrame(step);
    }
    listEl.querySelectorAll('.fdrop').forEach((x) => x.classList.remove('fdrop'));
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('#scList li[data-folder], #scList li[data-f]');
    if (hit) (hit.matches('[data-folder]') ? hit : listEl.querySelector(`li[data-folder="${CSS.escape(hit.dataset.f)}"]`) || hit).classList.add('fdrop');
    fdrag.target = hit ? (hit.dataset.folder ?? hit.dataset.f) : null;
  }, { passive: false });
  addEventListener('pointercancel', () => { if (!fdrag) return; clearTimeout(fdrag.timer); cancelAnimationFrame(fdrag.raf); fdrag.b.classList.remove('fdragging'); listEl.querySelectorAll('.fdrop').forEach((x) => x.classList.remove('fdrop')); fdrag = null; });
  addEventListener('pointerup', () => {
    if (!fdrag) return;
    const d = fdrag; fdrag = null; clearTimeout(d.timer); cancelAnimationFrame(d.raf);
    d.b.classList.remove('fdragging'); listEl.querySelectorAll('.fdrop').forEach((x) => x.classList.remove('fdrop'));
    if (!d.on) return;
    if (d.lx !== undefined) {   // nach dem Mitscrollen liegt unter dem Finger evtl. etwas anderes – Ziel neu bestimmen
      const hit = document.elementFromPoint(d.lx, d.ly)?.closest('#scList li[data-folder], #scList li[data-f]');
      d.target = hit ? (hit.dataset.folder ?? hit.dataset.f) : null;
    }
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 300);
    if (d.target !== null && d.target !== undefined) moveToFolder(d.id, d.target);
  });
  listEl.addEventListener('touchmove', (e) => { if (fdrag?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  listEl.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-fren]'); if (!r) return;
    e.stopPropagation();
    const old = r.dataset.fren, n = (await uiPrompt(t('Neuer Name des Ordners:'), old))?.trim(); if (!n || n === old) return;
    for (const sc of scenes) if ((sc.path || '') === old || (sc.path || '').startsWith(old + '/')) await api.call('function.path.set', { id: sc.id, path: n + (sc.path || '').slice(old.length) }).catch((err) => banner(err.message, 'bad'));
    if (newFolders.delete(old)) newFolders.add(n);
    await loadList(false);
  }, true);
  async function loadList(keep = true) {
    const my = ++listSeq;
    const [list, fx, pal, grp, grads] = await Promise.all([api.call('function.list'), api.call('fixture.list'), api.call('palette.list').catch(() => []),
      api.call('group.list').catch(() => []), api.call('project.extra.get', { key: 'gradients' }).catch(() => ({}))]);
    if (my !== listSeq) return;
    gradTemplates = Array.isArray(grads.value) ? grads.value : [];
    scenes = list.filter((f) => f.type === 'Scene');
    palettes = pal; groups = grp;
    fixtures = fx;
    renderSceneList();
    $('#scInfo').textContent = tn(scenes.length, '1 Szene', '{n} Szenen');
    updateBlindBar();
    // neu öffnen: die zuletzt angeforderte Szene (nicht die gerade noch angezeigte – sonst gewinnt sie gegen den Klick des Nutzers)
    const want = wantId ?? current?.id;
    if (keep && want !== undefined && want !== null && scenes.some((s) => s.id === want)) await open(want);
    else if (current && !scenes.some((s) => s.id === current.id)) { current = null; renderEdit(); }
  }

  let openSeq = 0;   // nur die zuletzt angeforderte Szene anzeigen (eine ältere Antwort darf sie nicht überschreiben)
  let wantId = null;   // zuletzt angeforderte Szene
  async function open(id) {
    wantId = id;
    const my = ++openSeq;
    try {
      const sc = await api.call('scene.get', { id });
      if (my !== openSeq) return;
      // eine Antwort, die älter ist als der inzwischen angezeigte Stand (eigene Änderung dazwischen), nicht übernehmen
      if (!(current && current.id === sc.id && Number.isInteger(current.rev) && sc.rev < current.rev)) current = sc;
      const d = drafts.get(current.id); if (d?.size) patchLocal(current, [...d.values()]);
      // eigene Werte, die der Server noch nicht bestätigt hat (vorgemerkt oder unterwegs), nicht durch einen älteren Stand überzeichnen:
      // kam z. B. das Ereignis zur vorigen Änderung erst an, als schon die nächste lief, zeigte der Editor sonst dauerhaft den alten
      // Verlauf (das Ereignis zur neuen Änderung trägt dieselbe Revision wie die Antwort und wird übergangen)
      const mine = [...(unconfirmed.flyingId === current.id ? unconfirmed.flying : []), ...(unconfirmed.pendingId === current.id ? pending.values() : [])];
      if (mine.length) patchLocal(current, mine);
    } catch (e) { banner(e.message, 'bad'); current = null; }
    for (const b of document.querySelectorAll('#scList button')) b.classList.toggle('on', Number(b.dataset.id) === id);
    renderEdit();
    window.dispatchEvent(new Event('ldc:where'));   /* Brotkrumen (orient.js) */
    loadUsedBy(id);
  }
  // „Benutzt von“ (Redesign R3): Absprung-Chips zu Abläufen, Kollektionen, Shows und Liedern, die diese Szene verwenden
  let usedBy = { id: null, html: '' };
  async function loadUsedBy(id) {
    let r = [];
    try { r = await api.call('function.usage', { id }); } catch { r = []; }
    if (current?.id !== id) return;
    const seen = new Set(), chips = [];
    for (const s of songList()) {
      const part = (s.parts || []).find((p) => p.scene === id || p.coll === id);
      if (s.base === id || part) { seen.add(s.chaser); chips.push(jumpChip(part ? { song: s.id, part: part.id } : { song: s.id }, part ? `${s.title} › ${part.name}` : s.title, 'song')); }
    }
    for (const u of r) {
      if (u.kind !== 'function' || seen.has(u.id)) continue;
      seen.add(u.id); chips.push(jumpChip({ fn: u.id }, u.name, u.type));
    }
    const other = r.filter((u) => u.kind !== 'function').length;
    usedBy = { id, html: chips.length || other ? `<span class="muted small">${t('Benutzt von:')}</span>${chips.slice(0, 12).join('')}${chips.length > 12 ? `<span class="muted small">+${chips.length - 12}</span>` : ''}${other ? `<span class="muted small">${tn(other, '+ 1 Stelle in Layouts/Tasten', '+ {n} Stellen in Layouts/Tasten')}</span>` : ''}` : '' };
    const el = $('#scUsedBy'); if (el) { el.innerHTML = usedBy.html; el.hidden = !usedBy.html; }
  }

  function renderEdit() { keepNoteFocus(renderEditInner); }   /* 📝 Notiz: Tippen nicht unterbrechen */
  function renderEditInner() {
    const el = $('#scEdit');
    if (!current) { el.innerHTML = scenes.length ? `<p class="muted">${t('Links eine Szene wählen oder eine neue anlegen.')}</p>` : emptyCard({ icon: '🎨', title: t('Noch keine Szenen'),
      text: t('Eine Szene ist ein fester Licht-Zustand, z. B. „Gottesdienst warm“ oder „Predigt“. Lege die erste selbst an oder lass dir passende Szenen aus deinen Lampen vorschlagen.'),
      actions: [{ attrs: 'data-moodpack', label: '✨ ' + t('Stimmungs-Paket …'), primary: true }, { attrs: 'data-proxy="#scNew"', label: '＋ ' + t('Erste Szene anlegen') }, { attrs: 'data-proxy="#scGen"', label: '✨ ' + t('Vorschlagen …') }], topic: 'Szenen' }); return; }
    const running = isOn(current.id);
    const byFx = sceneByFx(current);
    el.innerHTML = `
      ${edHead({ name: `<input id="scName" value="${esc(current.name)}" aria-label="${t('Name der Szene')}" maxlength="60" translate="no">`,
        primary: `<button id="scPlay" class="primary ${running ? 'on' : ''}">${running ? '■ ' + t('Aus') : '▶ ' + t('Anspielen')}</button>`,
        more: moreMenu([mi('id="scCapture"', '⤓', t('Jetzigen Stand übernehmen'), t('Die Werte, die gerade an die Lampen dieser Szene gehen (z. B. nach dem Einstellen mit Fadern), übernehmen')),
          mi('id="scDup"', '⧉', t('Duplizieren'), t('Kopie unter neuem Namen anlegen')),
          mi('id="scCmp"', '⇄', t('Vergleichen …'), t('Mit einer anderen Szene vergleichen und den Übergang testen')),
          mi('id="scDel"', '🗑', t('Löschen'), t('Szene löschen'), 'danger')], t('Weitere Aktionen für diese Szene')) })}
      <div class="edtoggles"><label class="blindsw" title="${t('Blind: Änderungen nur vormerken – im Raum ändert sich nichts, bis „Übernehmen“')}"><input type="checkbox" id="scBlind" ${blind ? 'checked' : ''}> 🙈 ${t('Blind')}</label>
        ${infoTip(t('Blind: Änderungen nur vormerken – im Raum ändert sich nichts, bis du „Übernehmen“ tippst. Gut, um während des Gottesdienstes die nächste Szene vorzubereiten.'), 'blind')}
        <label class="blindsw" title="${t('Raumbild zeigt die Szene, wie sie aussehen wird – im Raum ändert sich dadurch nichts (im Blind-Modus immer an)')}"><input type="checkbox" id="scPrev" ${previewOn ? 'checked' : ''}> 👁 ${t('Vorschau im Raumbild')}</label></div>
      <div id="scBlindBar" class="blindbar" hidden></div>
      <div class="row aimarkrow" id="scAi" hidden></div>
      ${foldHtml('scene.more', t('Mehr: Ein-/Ausblenden, Notiz'), `<div class="row times"><label>${t('Einblenden')} <input id="scFadeIn" class="num" type="number" min="0" step="0.5" value="${current.fadeIn / 1000}"> s</label>
        <label>${t('Ausblenden')} <input id="scFadeOut" class="num" type="number" min="0" step="0.5" value="${current.fadeOut / 1000}"> s</label>
        ${infoTip(t('So lange braucht die Szene, um hell zu werden bzw. auszugehen, wenn sie startet oder stoppt. 0 = sofort.'))}</div>
      ${fnNoteField(current.id)}`)}
      <div id="scUsedBy" class="jchips usedby" ${usedBy.id === current.id && usedBy.html ? '' : 'hidden'}>${usedBy.id === current.id ? usedBy.html : ''}</div>
      <div class="scpreview" id="scPreview" aria-label="${t('Vorschau der Szene')}"></div>
      <div class="row"><button type="button" id="scPick" class="primary">＋ ${t('Lampen / Gruppen …')}</button>
        <button type="button" id="scRoomPick" class="${roomPick ? 'on' : ''}" aria-pressed="${roomPick}" title="${t('Lampen im Raumbild antippen (Grundriss: Rahmen ziehen) und gemeinsam färben – nichts wird verschoben')}">👆 ${t('Im Raum auswählen')}</button>
        ${byFx.size ? palSelect('id="scPalAll"', t('Palette auf alle Lampen')) : ''}</div>
      ${lampsHtml(byFx) || `<p class="muted">${t('Diese Szene hat noch keine Lampen – „＋ Lampen / Gruppen …“.')}</p>`}`;
    updateBlindBar(); renderPreview(); renderSources(); updatePreview(); syncRoomPick(); renderAiMark();
  }
  /** „🤖 von KI ✓ übernehmen“ über dem Editor, solange die Szene die Markierung trägt */
  function renderAiMark() {
    const el = $('#scAi'); if (!el) return;
    const on = !!current && isAiFn(current.id);
    el.hidden = !on;
    el.innerHTML = on ? acceptButton(`data-aiaccept="${current.id}"`) + `<span class="muted small">${t('Die KI hat diese Szene angelegt. Prüfen und übernehmen – oder einfach ändern.')}</span>` : '';
  }
  onAiIndex(() => { if (!box.hidden) { renderSceneList(); renderAiMark(); } });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-aiaccept]'); if (!b) return;
    try { await acceptAi(api, { functions: [Number(b.dataset.aiaccept)] }); } catch (err) { banner(err.message, 'bad'); }
  });

  // „Blind“: Änderungen nur vormerken (je Szene), im Raum ändert sich nichts – erst „Übernehmen“ schickt sie an QLC+
  let blind = localStorage.getItem('ldc.blind') === '1';
  const drafts = new Map();   // Szenen-ID -> Map("fixture:channel" -> { fixture, channel, value })
  // Zustands-Rahmen: Bearbeiten, das das Publikum nicht sieht (blind oder Szene läuft nicht) → violetter Rand + Leiste
  setBlindSource('scene', () => {
    if (!current || !isShown(document.querySelector('#scEdit'))) return false;
    if (blind || drafts.get(current.id)?.size) return drafts.get(current.id)?.size ? (showBefore ? t('zu sehen: Vorher (gespeichert)') : t('zu sehen: Nachher (deine Änderung)')) : true;
    return isOn(current.id) || editedId !== current.id ? false : t('Szene läuft nicht');   // erst nach einer eigenen Änderung
  });
  /** Werte lokal in eine scene.get-Antwort einrechnen (null = Kanal raus; ohne Kanäle ist die Lampe raus) */
  function patchLocal(sc, values) {
    const map = new Map(sc.values.map((v) => [v.fixture + ':' + v.channel, v]));
    const fx = new Set(sc.fixtures);
    for (const v of values) {
      const k = v.fixture + ':' + v.channel;
      if (v.value === null) map.delete(k); else { map.set(k, { fixture: v.fixture, channel: v.channel, value: v.value }); fx.add(v.fixture); }
    }
    const withVals = new Set([...map.values()].map((v) => v.fixture));
    for (const v of values) if (v.value === null && !withVals.has(v.fixture)) fx.delete(v.fixture);
    sc.values = [...map.values()]; sc.fixtures = [...fx];
    return sc;
  }
  /** alle Wertänderungen der Szene laufen hierüber */
  async function setVals(values, withRev = false) {
    if (blind) {
      if (!drafts.has(current.id)) { drafts.set(current.id, new Map()); saved.set(current.id, current.values.map((v) => ({ ...v }))); }
      const d = drafts.get(current.id);
      for (const v of values) d.set(v.fixture + ':' + v.channel, v);
      patchLocal(current, values);
      updateBlindBar();
      return current;
    }
    current = await api.call('scene.values.set', { id: current.id, ...(withRev ? { rev: current.rev } : {}), values });
    return current;
  }
  /** Werte und (optional) Gruppenliste der Szene in einem Schritt; im Blind-Modus nur die Werte vormerken, Gruppen sofort */
  async function saveScene(values, groupList) {
    if (blind || groupList === undefined) { if (values.length) await setVals(values); }
    else { current = await api.call('scene.values.set', { id: current.id, values, groups: groupList }); return; }
    if (groupList !== undefined) { const r = await api.call('scene.values.set', { id: current.id, values: [], groups: groupList }); current.groups = r.groups; current.rev = r.rev; }
  }
  async function applyDrafts(ids) {
    let n = 0;
    for (const id of ids) {
      const d = drafts.get(id); if (!d?.size) { drafts.delete(id); continue; }
      const r = await api.call('scene.values.set', { id, values: [...d.values()] });
      drafts.delete(id); saved.delete(id); n++;
      if (current?.id === id) current = r;
    }
    return n;
  }
  const draftCount = () => [...drafts.values()].filter((d) => d.size).length;
  function updateBlindBar() {
    const bar = $('#scBlindBar'); if (!bar) return;
    const d = current && drafts.get(current.id), n = draftCount();
    bar.innerHTML = blind || n ? `<span class="bl">🙈 ${t('Blind')}</span><span class="muted small">${d?.size ? tn(d.size, '1 Änderung an dieser Szene vorgemerkt – im Raum unverändert.', '{n} Änderungen an dieser Szene vorgemerkt – im Raum unverändert.') : t('Änderungen werden nur vorgemerkt, im Raum bleibt alles, wie es ist.')}</span>
      <span class="grow"></span>
      ${d?.size ? `<span class="sfcmp" role="group" aria-label="${t('Vorher/Nachher im Raumbild')}"><button type="button" id="scCmpBefore" class="toggle ${showBefore ? 'on' : ''}" aria-pressed="${showBefore}" title="${t('Raumbild zeigt den gespeicherten Stand')}">◐ ${t('Vorher')}</button><button type="button" id="scCmpAfter" class="toggle ${showBefore ? '' : 'on'}" aria-pressed="${!showBefore}" title="${t('Raumbild zeigt deine vorgemerkte Änderung')}">◑ ${t('Nachher')}</button></span>
        <button id="scBlindApply" class="primary">✓ ${t('Übernehmen')}</button><button id="scBlindDrop">✕ ${t('Verwerfen')}</button>` : ''}
      ${n > 1 || (n === 1 && !d?.size) ? `<button id="scBlindAll" class="primary">✓ ${tn(n, 'Alle übernehmen (1 Szene)', 'Alle übernehmen ({n} Szenen)')}</button>` : ''}` : '';
    bar.hidden = !(blind || n);
    if (!d?.size) showBefore = false;
    bar.classList.toggle('before', showBefore && !!d?.size);
    setDirtyScenes([...drafts].filter(([, x]) => x.size).map(([id]) => id));
    for (const b of document.querySelectorAll('#scList button[data-id]')) b.classList.toggle('draft', !!drafts.get(Number(b.dataset.id))?.size);
    $('#scEdit').classList.toggle('blind', blind);
  }

  // Werte senden: je Regler höchstens ~10 Befehle pro Sekunde, der letzte Wert kommt immer an
  const pending = new Map(); let sendTimer = null;
  // Szene der vorgemerkten Werte und die gerade gesendeten (für open(): noch unbestätigt)
  const unconfirmed = { pendingId: null, flyingId: null, flying: [] };
  function queueValue(fixture, channel, value) {
    unconfirmed.pendingId = current?.id ?? null;
    pending.set(fixture + ':' + channel, { fixture, channel, value });
    glowLamps([fixture]); editedId = current?.id ?? null;   // Raumbild: gerade geänderte Lampe leuchtet kurz auf
    if (showBefore) { showBefore = false; updateBlindBar(); }   // wer ändert, will die Änderung sehen
    if (previewOn || blind || lsel?.isActive(roomConsumer)) updatePreview();
    if (sendTimer) return;
    sendTimer = setTimeout(flush, 100);
  }
  // immer nur eine Sendung unterwegs: die nächste erst nach der Antwort (mit der neuen Revision) – sonst gibt es bei langsamer
  // Verbindung falsche Konflikte „woanders geändert“; Werte, die bei einem Verbindungsfehler nicht ankamen, bleiben vorgemerkt
  let inFlight = null;
  async function flush() {
    sendTimer = null;
    if (inFlight) { await inFlight.catch(() => {}); if (sendTimer || !pending.size) return; }
    if (!current || !pending.size) return;
    const sceneId = current.id;
    const values = [...pending.values()]; pending.clear();
    unconfirmed.flying = values; unconfirmed.flyingId = sceneId;
    inFlight = setVals(values, true);
    try {
      await inFlight;
    } catch (e) {
      if (e.code === 'closed' || e.code === 'timeout') {
        for (const v of values) { const k = v.fixture + ':' + v.channel; if (!pending.has(k)) pending.set(k, v); }   // nicht verlieren
        banner(t('Szene noch nicht gespeichert – Verbindung wird geprüft.'), 'bad');
      } else if (e.code === 'conflict') {
        // woanders geändert: neu laden und die eigenen Werte danach erneut senden (sie gingen sonst verloren)
        if (current?.id === sceneId) {
          await open(sceneId);
          for (const v of values) { const k = v.fixture + ':' + v.channel; if (!pending.has(k)) pending.set(k, v); }
          banner(t('Die Szene wurde gerade auch woanders geändert – neu geladen, deine Änderungen gelten.')); setTimeout(() => banner(''), 3000);
        }
      }
      else banner(e.message, 'bad');
    } finally { inFlight = null; unconfirmed.flying = []; }
    if (pending.size && !sendTimer && current?.id === sceneId && api.connected) sendTimer = setTimeout(flush, 100);
  }
  // nach dem Wiederverbinden Vorgemerktes senden
  api.on('open', () => { if (pending.size && !sendTimer) sendTimer = setTimeout(flush, 300); });

  // Farbe/Helligkeit: alle passenden Kanäle der Lampe auf einmal (colorValues aus dem DMX Simulator)
  function applyQuick(section) {
    const fxId = Number(section.dataset.fx);
    const fx = fixtures.find((f) => f.id === fxId), sf = fx && simFx(fx);
    if (!sf) return;
    const level = Number(section.querySelector('.fxlevel')?.value ?? 255);
    /* Rot/Grün/Blau (bei einer Vorlage mit Zusatz-LEDs der Rest), W/A/UV von Hand: scenegroups.js */
    quickValues(sf, section.querySelector('.fxcolor'), level).forEach((v, ch) => {
      queueValue(fxId, ch, v);
      const r = section.querySelector(`input[type=range][data-ch="${ch}"]`);
      if (r) { r.value = v; r.nextElementSibling.textContent = v; r.parentElement.classList.remove('unset'); }
    });
    const lv = section.querySelector('.lvl b'); if (lv) lv.textContent = Math.round(level / 2.55) + ' %';
    markOwn(section);
  }
  box.addEventListener('input', (e) => {
    if (e.target.id === 'pkSearch') {
      const q = e.target.value.trim().toLowerCase();
      for (const l of box.querySelectorAll('#scPicker .pkl')) l.hidden = !!q && !l.dataset.name.includes(q);
      return;
    }
    if (e.target.classList.contains('fxcolor') || e.target.classList.contains('fxlevel')) { if (current) { applyQuick(e.target.closest('.scfx')); renderPreview(); } return; }
    if (e.target.classList.contains('grpcolor') || e.target.classList.contains('grplevel')) { if (current) applyGroup(e.target.closest('.scgrp')); return; }
    if (e.target.classList.contains('subcolor') && current) {   // Untergruppe (z. B. „Links“) in der Karte anders färben
      const card = e.target.closest('.scgrp'), sg = groups.find((x) => x.id === Number(e.target.dataset.sub)); if (!sg) return;
      for (const id of sg.fixtures) {
        const sec = card.querySelector(`.scfx[data-fx="${id}"]`); if (!sec) continue;
        const c = sec.querySelector('.fxcolor'); if (!c) continue;
        c.value = e.target.value;
        syncExtra(e.target, c);
        applyQuick(sec);
      }
      renderPreview(); return;
    }
    const r = e.target.closest('input[type=range]'); if (!r || !current) return;
    const fx = Number(r.closest('.scfx').dataset.fx);
    r.nextElementSibling.textContent = r.value; r.parentElement.classList.remove('unset');
    queueValue(fx, Number(r.dataset.ch), Number(r.value));
    markOwn(r.closest('.scfx'));
    const cs = r.parentElement.querySelector('select[data-capch]');   // Programm/Funktion des Kanals mitführen
    if (cs) syncCapSelect(cs, simFx(fixtures.find((f) => f.id === fx) || {})?.channels?.[Number(r.dataset.ch)]?.caps, Number(r.value));
  });
  box.addEventListener('change', async (e) => {
    if (e.target.dataset.capch !== undefined && current && e.target.value !== '') {   // Bereich gewählt (Programm, Makro …)
      const sec = e.target.closest('.scfx'), fx = Number(sec.dataset.fx), ch = Number(e.target.dataset.capch);
      const caps = simFx(fixtures.find((f) => f.id === fx) || {})?.channels?.[ch]?.caps || [];
      const v = capValue(caps, Number(e.target.value)), r = sec.querySelector(`input[type=range][data-ch="${ch}"]`);
      if (r) { r.value = v; r.nextElementSibling.textContent = v; r.parentElement.classList.remove('unset'); }
      e.target.querySelector('option[value=""]')?.remove();
      queueValue(fx, ch, v);
      return;
    }
    if (e.target.id === 'scPrev') {
      previewOn = e.target.checked; localStorage.setItem('ldc.scenePreview', previewOn ? '1' : '0');
      if (previewOn) ctx.ensureStage?.();
      updatePreview(); return;
    }
    if (e.target.id === 'scBlind') {
      await flush();
      blind = e.target.checked; localStorage.setItem('ldc.blind', blind ? '1' : '0');
      if (!blind && draftCount()) banner(t('Blind aus – vorgemerkte Änderungen bleiben vorgemerkt, bis „Übernehmen“ oder „Verwerfen“.'));
      if (blind) ctx.ensureStage?.();   // blind: das Raumbild zeigt, wie es aussehen wird
      updateBlindBar(); updatePreview(); return;
    }
    if (e.target.id === 'scName' && current) {
      try { await api.call('function.rename', { id: current.id, name: e.target.value.trim() }); await loadList(); } catch (err) { banner(err.message, 'bad'); e.target.value = current.name; }
    }
    if ((e.target.id === 'scFadeIn' || e.target.id === 'scFadeOut') && current) {
      const ms = Math.max(0, Math.round(Number(e.target.value || 0) * 1000));
      try {
        await api.call('function.speed.set', { id: current.id, [e.target.id === 'scFadeIn' ? 'fadeIn' : 'fadeOut']: ms });
        current = await api.call('scene.get', { id: current.id });
      } catch (err) { banner(err.message, 'bad'); }
    }
    if ((e.target.id === 'scPalAll' || e.target.dataset.palfx !== undefined) && current && e.target.value) {
      const ids = e.target.id === 'scPalAll' ? [...new Set([...current.fixtures, ...current.values.map((v) => v.fixture)])] : [Number(e.target.dataset.palfx)];
      try {
        await flush();
        const values = await api.call('palette.values', { id: Number(e.target.value), fixtures: ids });
        if (!values.length) { banner(t('Diese Lampen haben keine passenden Kanäle für die Palette.'), 'bad'); e.target.value = ''; return; }
        await setVals(values);
        renderEdit();
      } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    // Auswahl „Lampen und Gruppen“: Gruppe an/aus = alle ihre Lampen
    if (e.target.dataset.pkg !== undefined) {
      pkTouched.set(Number(e.target.dataset.pkg), e.target.checked);   // selbst angeklickt (nicht nur mit angehakt)
      const g = groups.find((x) => x.id === Number(e.target.dataset.pkg));
      for (const id of g?.fixtures || []) { const c = box.querySelector(`#scPicker [data-pkf="${id}"]`); if (c) c.checked = e.target.checked; }
      pickerSync(); return;
    }
    if (e.target.dataset.pkf !== undefined) { pickerSync(); return; }
    if (e.target.id === 'cmpOther') { renderCompare(); return; }
    if (e.target.dataset.gtpl !== undefined && e.target.value !== '') {   // Verlauf-Vorlage in die Zeile laden
      const tpl = gradTemplates[Number(e.target.value)], card = e.target.closest('.scgrad'); if (!tpl) return;
      card.querySelector('.gstops').innerHTML = tpl.stops.map((c, i) => stopHtml(c, i)).join('') + `<button type="button" data-gadd title="${t('Farbe dazu (höchstens 6)')}" aria-label="${t('Farbe hinzufügen')}">＋</button>`;
      card.querySelector('[data-gdir]').value = tpl.dir; card.querySelector('[data-gbr]').value = tpl.bright || 'flat'; card.querySelector('[data-grain]').checked = !!tpl.rainbow;
      e.target.value = ''; return;
    }
  });
  box.addEventListener('click', async (e) => {
    const tgt = e.target.closest?.('.ovfmenu button[id]') || e.target;   /* Eintrag im ⋯-Menü: Klick auf Symbol/Text zählt für den Knopf */
    const tg = tgt.closest('[data-gtoggle]');
    if (tg) {   // Gruppen-Karte auf-/zuklappen
      const id = Number(tg.dataset.gtoggle), body = tg.closest('.scgcard').querySelector('.scgbody'), open = body.hidden;
      body.hidden = !open; tg.setAttribute('aria-expanded', String(open)); tg.querySelector('.car').textContent = open ? '▾' : '▸';
      if (open) openGroups.add(id); else openGroups.delete(id);
      return;
    }
    if (tgt.id === 'scRoomPick') {
      roomPick = !roomPick; localStorage.setItem('ldc.roomPick', roomPick ? '1' : '0');
      if (roomPick) ctx.ensureStage?.();
      syncRoomPick(); return;
    }
    const nm = lsel?.isActive(roomConsumer) && !tgt.closest('button, input, select, a') && tgt.closest('#scEdit .scfx .scname');
    if (nm) { const sid = showIdOf(Number(nm.closest('.scfx').dataset.fx)); if (sid) lsel.toggle(sid); return; }
    if (tgt.id === 'scPick' && current) {
      const old = box.querySelector('#scPicker'); if (old) { old.remove(); return; }
      pkTouched.clear();
      const inScene = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      tgt.closest('.row').insertAdjacentHTML('afterend', pickerHtml(inScene));
      pickerSync(); box.querySelector('#pkSearch')?.focus(); return;
    }
    if (tgt.id === 'pkCancel') { box.querySelector('#scPicker')?.remove(); return; }
    if (tgt.id === 'scCmp' && current) {   // Vergleich und Übergang: Bereich auf-/zuklappen
      const old = box.querySelector('#scCmpBox'); if (old) { old.remove(); return; }
      const others = scenes.filter((x) => x.id !== current.id);
      if (!others.length) { banner(t('Es gibt keine zweite Szene zum Vergleichen.')); setTimeout(() => banner(''), 2000); return; }
      tgt.closest('.row').insertAdjacentHTML('afterend', `<div class="sccmp" id="scCmpBox">
        <div class="row"><label>${t('Vergleichen mit')} <select id="cmpOther">${fnOptions(others)}</select></label>
          <label>${t('Übergang')} <input type="number" id="cmpFade" class="num" min="0" max="60" step="0.5" value="2"> s</label>
          <button type="button" id="cmpAB" class="primary" title="${t('Die andere Szene an, dann in diese überblenden – spielt wirklich im Raum')}">▶ ${t('Übergang testen')}</button>
          <button type="button" id="cmpBA" title="${t('Von dieser in die andere überblenden')}">▶ ${t('zurück')}</button><button type="button" id="cmpStop">■ ${t('Stopp')}</button></div>
        <p class="muted small">${t('Der Test spielt im Raum ab (nicht blind).')}</p><div id="cmpTable"></div></div>`);
      renderCompare(); return;
    }
    if (tgt.id === 'cmpStop') { const o = Number(box.querySelector('#cmpOther').value); await Promise.all([api.call('function.stop', { id: o }), api.call('function.stop', { id: current.id })]).catch(() => {}); return; }
    if ((tgt.id === 'cmpAB' || tgt.id === 'cmpBA') && current) {
      const other = Number(box.querySelector('#cmpOther').value), ms = Math.round(Math.max(0, Number(box.querySelector('#cmpFade').value) || 0) * 1000);
      const [from, to] = tgt.id === 'cmpAB' ? [other, current.id] : [current.id, other];
      try {
        await flush();
        await api.call('function.start', { id: from, fadeIn: 0, fadeOut: 0 });
        banner(t('Übergang in {s} s …', { s: ms / 1000 }));
        await new Promise((r) => setTimeout(r, 1200));
        await Promise.all([api.call('function.start', { id: to, fadeIn: ms, fadeOut: ms }), api.call('function.stop', { id: from, fadeOut: ms })]);
        setTimeout(() => banner(''), ms + 800);
      } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.closest('[data-gadd]')) {
      const wrap = tgt.closest('.gstops'); if (wrap.querySelectorAll('[data-gs]').length >= 6) return;
      const last = [...wrap.querySelectorAll('[data-gs]')].pop()?.value || '#ffffff';
      tgt.closest('[data-gadd]').insertAdjacentHTML('beforebegin', stopHtml(last, wrap.querySelectorAll('[data-gs]').length)); return;
    }
    if (tgt.closest('[data-grm]')) { const wrap = tgt.closest('.gstops'); if (wrap.querySelectorAll('[data-gs]').length > 1) tgt.closest('.gstop').remove(); return; }
    if (tgt.closest('[data-gsave]')) {
      const card = tgt.closest('.scgrad'); const name = (await uiPrompt(t('Name der Verlauf-Vorlage (z. B. „Sonnenuntergang“):'), '')); if (!name) return;
      const tpl = { name: name.trim().slice(0, 40), stops: [...card.querySelectorAll('[data-gs]')].map((i) => i.value), dir: card.querySelector('[data-gdir]').value,
        bright: card.querySelector('[data-gbr]').value, rainbow: card.querySelector('[data-grain]').checked };
      gradTemplates = [...gradTemplates.filter((x) => x.name !== tpl.name), tpl].slice(-50);
      try { await api.call('project.extra.set', { key: 'gradients', value: gradTemplates }); renderEdit(); banner(t('Vorlage „{name}“ gespeichert.', { name: tpl.name })); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    const ga = tgt.closest('[data-gapply]');
    if (ga && current) {   // Farbverlauf über die Lampen der Gruppe (Reihenfolge wie in der Gruppe), Helligkeit wie die Karte
      const card = ga.closest('.scgcard'), g = groups.find((x) => x.id === Number(ga.dataset.gapply)); if (!g) return;
      const inScene = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      const ids = g.fixtures.filter((id) => inScene.has(id) && box.querySelector(`.scfx[data-fx="${id}"] .fxcolor`));
      const stops = [...card.querySelectorAll('[data-gs]')].map((i) => i.value), rainbow = card.querySelector('[data-grain]').checked;
      const bright = card.querySelector('[data-gbr]')?.value || 'flat';
      const dir = card.querySelector('[data-gdir]')?.value || 'lr'; localStorage.setItem('ldc.gradDir', dir);
      const tOf = gradPositions(g, ids, dir);
      const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
      const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
      const hsl = (h) => { const f = (n) => { const k = (n + h / 30) % 12; return 255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return hex([f(0), f(8), f(4)]); };
      ids.forEach((id, i) => {
        const t2 = tOf.get(id) ?? 0;
        const c = rainbow ? hsl(Math.round(t2 * 300)) : colorAt(stops, t2);
        const sec = box.querySelector(`.scfx[data-fx="${id}"]`); sec.querySelector('.fxcolor').value = c; syncExtra(null, sec.querySelector('.fxcolor'));
        const l = sec.querySelector('.fxlevel'), gl = card.querySelector('.grplevel');
        const baseLevel = gl && Number(gl.value) > 0 ? Number(gl.value) : 255;
        if (l) l.value = Math.round(baseLevel * brightAt(bright, t2));
        applyQuick(sec);
      });
      renderPreview();
      return;
    }
    if (tgt.id === 'pkApply' && current) {
      const on = new Set([...box.querySelectorAll('#scPicker [data-pkf]:checked')].map((i) => Number(i.dataset.pkf)));
      const inScene = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      const values = [];
      for (const fx of fixtures) {
        if (on.has(fx.id) && !inScene.has(fx.id)) for (let ch = 0; ch < fx.channels; ch++) values.push({ fixture: fx.id, channel: ch, value: 0 });
        if (!on.has(fx.id) && inScene.has(fx.id)) for (let ch = 0; ch < fx.channels; ch++) values.push({ fixture: fx.id, channel: ch, value: null });
      }
      box.querySelector('#scPicker')?.remove();
      // Gruppen der Szene: bisherige (sofern noch Lampen drin und nicht abgewählt) plus selbst angehakte
      const keep = (current.groups || []).filter((gid) => pkTouched.get(gid) !== false && (groups.find((g) => g.id === gid)?.fixtures || []).some((id) => on.has(id)));
      const groupList = [...keep, ...[...pkTouched].filter(([gid, v]) => v && !keep.includes(gid)).map(([gid]) => gid)];
      const sameGroups = JSON.stringify(groupList) === JSON.stringify(current.groups || []);
      if (!values.length && sameGroups) return;
      try { await flush(); await saveScene(values, sameGroups ? undefined : groupList); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.closest('#scList button[data-id]')) { if (suppressClick) return; await flush(); open(Number(tgt.closest('button').dataset.id)); return; }
    if (tgt.id === 'scCaps') { openCapScenes(ctx, () => loadList(false)); return; }
    if (tgt.id === 'scFolder') { const n = (await uiPrompt(t('Name des neuen Ordners (z. B. „Advent“):')))?.trim(); if (n) { newFolders.add(n); renderSceneList(); } return; }
    if (tgt.id === 'scGen') { gen.open(); return; }
    if (tgt.id === 'scNew') {
      const name = (await uiPrompt(t('Name der neuen Szene:'), t('Neue Szene')));
      if (!name) return;
      try { const s = await api.call('scene.create', { name }); current = s; wantId = s.id; await loadList(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.id === 'scBlindAll') {
      try { await flush(); const n = await applyDrafts([...drafts.keys()]); renderEdit(); await loadList(false); banner(tn(n, '1 Szene übernommen.', '{n} Szenen übernommen.')); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!current) return;
    if (tgt.id === 'scBlindApply') {
      try { await applyDrafts([current.id]); renderEdit(); banner(t('Übernommen – jetzt im Raum sichtbar (wenn die Szene läuft).')); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.id === 'scBlindDrop') {
      if (!(await uiConfirm(t('Vorgemerkte Änderungen an dieser Szene verwerfen?'), { danger: true, ok: t('Verwerfen') }))) return;
      drafts.delete(current.id); saved.delete(current.id); showBefore = false; editedId = null; await open(current.id); return;
    }
    if (tgt.id === 'scCmpBefore' || tgt.id === 'scCmpAfter') { showBefore = tgt.id === 'scCmpBefore'; updateBlindBar(); updatePreview(); ctx.ensureStage?.(); return; }
    if (tgt.id === 'scPlay') {
      const running = isOn(current.id);
      try { await api.call(running ? 'function.stop' : 'function.start', { id: current.id }); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.id === 'scCapture' && (blind || drafts.get(current.id)?.size)) { banner(t('Im Blind-Modus erst übernehmen oder verwerfen – „Jetzigen Stand“ schreibt direkt in die Szene.'), 'bad'); return; }
    if (tgt.id === 'scCapture') {
      if (!(await uiConfirm(tn(current.fixtures.length, 'Die aktuellen Werte der 1 Lampe in „{name}“ übernehmen? (Rückgängig über ☰)', 'Die aktuellen Werte der {n} Lampen in „{name}“ übernehmen? (Rückgängig über ☰)', { name: current.name }), { danger: true, ok: t('Übernehmen') }))) return;
      try { current = await api.call('scene.capture', { id: current.id }); renderEdit(); banner(t('Stand übernommen.')); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.id === 'scDup') {
      try { const c = await api.call('function.duplicate', { id: current.id }); await loadList(false); await open(c.id); banner(t('Kopie „{name}“ angelegt.', { name: c.name })); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (tgt.id === 'scDel') {
      if (!(await uiConfirm(t('Szene „{name}“ löschen? Sie verschwindet auch aus Lauflichtern (Rückgängig über ☰).', { name: current.name }), { danger: true, ok: t('Löschen') }))) return;
      try { await api.call('function.delete', { id: current.id }); current = null; wantId = null; await loadList(false); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    const lg = tgt.closest('button[data-likegrp]');
    if (lg) {   // Lampe wieder wie ihre Gruppe (Farbe und Helligkeit der Karte)
      const sec = lg.closest('.scfx'), card = lg.closest('.scgrp');
      const gc = card?.querySelector('.grpcolor'), gl = card?.querySelector('.grplevel'), c = sec.querySelector('.fxcolor'), l = sec.querySelector('.fxlevel');
      if (c && gc) { c.value = gc.value; c.dataset.extra = gc.dataset.extra || ''; syncExtra(gc, c); }
      if (l && gl) l.value = gl.value;
      applyQuick(sec); renderPreview();   // „eigene Farbe“ und ↺ verschwinden über markOwn
      return;
    }
    const cp = tgt.closest('button[data-cpfx]')?.dataset.cpfx;
    if (cp !== undefined) { await flush(); copyFrom(Number(cp)); return; }
    const pa = tgt.closest('button[data-pafx]')?.dataset.pafx, pg = tgt.closest('button[data-pagrp]')?.dataset.pagrp;
    if (pa !== undefined || pg !== undefined) {
      const g = pg !== undefined ? groups.find((x) => x.id === Number(pg)) : null;
      const inScene = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      const targets = g ? g.fixtures.filter((id) => inScene.has(id)) : [Number(pa)];
      const values = targets.flatMap(pasteValues);
      if (!values.length) { banner(t('Keine passenden Kanäle – die Lampen sind zu verschieden.'), 'bad'); return; }
      try { await flush(); await setVals(values); renderEdit(); banner(tn(targets.length, 'Werte in 1 Lampe eingefügt.', 'Werte in {n} Lampen eingefügt.')); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    const rg = tgt.closest('button[data-rmgrp]')?.dataset.rmgrp;
    if (rg !== undefined) {   // Gruppe aus der Szene: alle ihre Lampen, die drin sind, herausnehmen
      const g = groups.find((x) => x.id === Number(rg)); if (!g) return;
      const inScene = new Set([...current.fixtures, ...current.values.map((v) => v.fixture)]);
      const values = [];
      for (const id of g.fixtures) { const fx = fixtures.find((f) => f.id === id); if (fx && inScene.has(id)) for (let ch = 0; ch < fx.channels; ch++) values.push({ fixture: id, channel: ch, value: null }); }
      try { await flush(); await saveScene(values, (current.groups || []).filter((x) => x !== g.id)); renderEdit(); banner(t('Gruppe „{name}“ aus der Szene genommen (Rückgängig über ☰).', { name: g.name })); setTimeout(() => banner(''), 3000); } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    const rm = tgt.closest('button[data-rmfx]')?.dataset.rmfx;
    if (rm !== undefined) {
      const fx = fixtures.find((f) => f.id === Number(rm));
      try { await setVals(Array.from({ length: fx.channels }, (_, ch) => ({ fixture: fx.id, channel: ch, value: null }))); renderEdit(); } catch (err) { banner(err.message, 'bad'); }
    }
  });

  api.on('function.state', (d) => {
    const s = scenes.find((x) => x.id === d.id); if (!s) return;
    s.running = d.running;
    if (current?.id === d.id && !$('#areaSetup').hidden) setTimeout(renderEdit, 0); // nach live.js (st.running)
  });
  // von anderen Geräten oder über Rückgängig geändert: neu laden (eigene Änderungen haben die Revision schon)
  api.on('function.changed', (d) => { if (current?.id === d.id && d.rev !== current.rev && !pending.size && !sendTimer && !$('#setupScenes').hidden) open(d.id); });
  api.on('function.list', () => { if (!$('#setupScenes').hidden) loadList(); });

  return {
    show() { loadList().catch((e) => banner(e.message, 'bad')); },
    /** beim nächsten show() diese Szene öffnen */
    select(id) { current = { id }; wantId = id; },
    /** vorgemerkte Regler-Werte senden (vor dem Schließen der Schublade) */
    flush: () => flush(),
    /** Brotkrumen (orient.js): gewählte Szene */
    where() { return current?.name ? [{ label: current.name, go: { fn: current.id, raw: true } }] : []; },
  };
}
