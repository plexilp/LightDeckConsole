// LightDeck Console – Lampen im Raumbild auswählen (Grundriss/3D) statt in Listen suchen.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-LIEDER-AUSWAHL.md, Teil C.
//
// Gemeinsamer Auswahl-Zustand (IDs der Show-Lampen „fx<QLC-ID>“) für die ganze App, dazu
//   - Schnellwahl-Chips im Raumbild (3D | Grundriss, alle, keine, umkehren, gleiche Lampenart, Gruppen),
//   - Auswahl-Leiste unten: „n Lampen“ · 🎨 Farbe · ☀ Helligkeit · Palette · 🎚 Kanäle … · ＋ Gruppe · ✕,
//   - „Kanäle …“: kleines Feld mit einem Regler je Kanalart der gewählten Lampen (Dimmer, Farben, Weiß/Amber/UV, Pan/Tilt …),
//   - kleine Liste, wenn mehrere Lampen fast an derselben Stelle liegen.
// Wer die Auswahl nutzt (z. B. der Szenen-Editor), meldet sich mit activate(consumer) an:
//   consumer = {
//     onChange(ids: Set),                         Auswahl geändert (Liste markieren)
//     apply({ kind: 'color'|'level'|'palette'|'chan', hex, level, palette, input, role, value }),   Werte der Leiste auf die gewählten Lampen
//                                                 ('chan': alle Kanäle der Kanalart role bekommen value)
//     colorInfo(ids) → { hex, level, chans, extra },  Anfangswerte der Leiste und Regler der Farbauswahl (wie data-chans/data-extra)
//     palettes() → [{ id, label }],
//     visible() → boolean,                       nicht mehr sichtbar → Auswahl-Modus endet von selbst
//     chanValues?(ids) → { role: Wert },          gibt es sie, bietet die Leiste „Kanäle …“ an (aktuelle Werte der Regler)
//   }
// Ereignis „Auswahl geändert“: zusätzlich zu onChange feuert window ein 'ldc:lampselect' mit detail = { ids: [...] }.
// „＋ Gruppe“ legt aus der Auswahl eine Lampengruppe an (group.create, fragt nach dem Namen) – für jeden Nutzer der Auswahl gleich.
// „🎛 Fader“ legt im Layout einen Helligkeits-Fader (kind 'level') für genau diese Lampen an: kleiner Dialog mit Name, Layout und Seite;
//   ist die Auswahl genau eine Gruppe, zeigt der Fader auf die Gruppe, sonst wahlweise auf eine neue Gruppe aus der Auswahl oder die Lampen.
//   Braucht ctx.addFader({ layout, page, item }) (live.js) und Einrichte-Rechte.
// Im Auswahl-Modus wird im Raumbild nie etwas verschoben (das bleibt dem Bereich „Raum“).
// Editor in der Schublade (drawer.js, z. B. Basis-Szene eines Lieds): Raumbild oben in der Schublade (live.js placeStage, Klasse
//   body.lampselect-drawer), Leiste und „Kanäle …“ unten in der Schublade; Schließen der Schublade beendet die Auswahl, alles zurück.
import { t, tn } from './i18n.js';
import { ROLE_LABELS } from '../sim/fixtures.js';
import { capSelect, capValue, syncCapSelect } from './caps.js';
import { drawerSlots } from './drawer.js';
import { uiPrompt } from './uidialog.js';

const phone = () => matchMedia('(max-width: 640px)').matches;
/** Kanalarten im Feld „Kanäle …“ (Reihenfolge); feine Pan/Tilt-Kanäle und unbekannte Kanäle bleiben weg */
const CHAN_ORDER = Object.keys(ROLE_LABELS).filter((r) => !['panFine', 'tiltFine', 'other'].includes(r));

/**
 * @param {{api, st, esc, banner, canSetup, getStage: () => import('../sim/stage.js').StageView}} ctx
 */
export function mountLampSelect(ctx) {
  const { st, esc } = ctx;
  const ids = new Set();
  let consumer = null;
  let modeBefore = null, insetBefore, activeArea = null;

  const lamps = () => (st.show?.fixtures || []);
  const nameOf = (id) => lamps().find((f) => f.id === id)?.name || id;
  /** Lampenart: Gerätedefinition + Modus, sonst Art und Kanalbelegung */
  const kindOf = (f) => (f.qxf ? `${f.qxf.manufacturer}\n${f.qxf.model}\n${f.qxf.mode}` : `${f.type}\n${(f.channels || []).map((c) => c.role).join(',')}`);

  // ---------------------------------------------------------------- Leiste unten
  const bar = document.createElement('div');
  bar.className = 'lsbar'; bar.id = 'lsBar'; bar.hidden = true;
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', t('Auswahl im Raumbild'));
  bar.innerHTML = `<b class="lscount" id="lsCount"></b>
    <label class="lscol" title="${t('Farbe der gewählten Lampen')}">🎨 <input type="color" data-pop id="lsColor" value="#ffffff" aria-label="${t('Farbe der gewählten Lampen')}"></label>
    <label class="lslvl" title="${t('Helligkeit der gewählten Lampen')}">☀ <input type="range" id="lsLevel" min="0" max="255" value="255" aria-label="${t('Helligkeit der gewählten Lampen')}"><b id="lsLevelVal">100 %</b></label>
    <select id="lsPal" aria-label="${t('Palette auf die gewählten Lampen')}"></select>
    <button type="button" id="lsChans" aria-expanded="false" aria-controls="lsChanPanel" title="${t('Regler für die Kanäle der gewählten Lampen (Dimmer, Farben, Pan/Tilt …)')}" aria-label="${t('Kanäle …')}">🎚<span class="lbl"> ${t('Kanäle …')}</span></button>
    <button type="button" id="lsGroup" title="${t('Aus den gewählten Lampen eine neue Gruppe anlegen')}" aria-label="${t('Gruppe aus Auswahl')}">＋<span class="lbl"> ${t('Gruppe')}</span></button>
    <button type="button" id="lsFader" title="${t('Im Layout einen Helligkeits-Fader für genau diese Lampen anlegen')}" aria-label="${t('Fader aus Auswahl')}">🎛<span class="lbl"> ${t('Fader')}</span></button>
    <button type="button" id="lsClear" title="${t('Auswahl aufheben')}" aria-label="${t('Auswahl aufheben')}">✕</button>`;
  const home = document.querySelector('main > .left') || document.body;
  home.appendChild(bar);
  const $b = (s) => bar.querySelector(s);

  // ---------------------------------------------------------------- Feld „Kanäle …“ (über der Leiste)
  const panel = document.createElement('div');
  panel.className = 'lspanel'; panel.id = 'lsChanPanel'; panel.hidden = true;
  panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', t('Kanäle der gewählten Lampen'));
  home.insertBefore(panel, bar);
  const homeMark = document.createComment('lsbar');   // Platz von Feld und Leiste (nach der Schublade wieder genau hierhin)
  home.insertBefore(homeMark, panel);
  let inDrawer = false;
  /** Feld und Leiste dorthin, wo der Editor ist: unten in die offene Schublade oder an ihren Platz */
  function placeUi() {
    const slots = consumer ? drawerSlots() : null;
    inDrawer = !!slots;
    if (slots) { if (bar.parentElement !== slots.foot) slots.foot.append(panel, bar); }
    else if (bar.parentElement !== home || panel.nextSibling !== bar) homeMark.after(panel, bar);
    document.body.classList.toggle('lampselect-drawer', inDrawer);
  }
  /** Kanalarten der gewählten Lampen: Anzahl Lampen mit dieser Art und gemeinsame Bereiche (nur wenn bei allen gleich) */
  function chanRoles() {
    const sel = lamps().filter((f) => ids.has(f.id)), out = new Map();
    for (const f of sel) {
      const seen = new Set();
      for (const c of f.channels || []) {
        if (!CHAN_ORDER.includes(c.role) || seen.has(c.role)) continue;
        seen.add(c.role);
        const r = out.get(c.role) || { n: 0, caps: c.caps, capsKey: JSON.stringify(c.caps || null) };
        r.n++; if (JSON.stringify(c.caps || null) !== r.capsKey) r.caps = null;
        out.set(c.role, r);
      }
    }
    return { total: sel.length, roles: CHAN_ORDER.filter((r) => out.has(r)).map((r) => ({ role: r, ...out.get(r) })) };
  }
  function renderPanel() {
    if (panel.hidden) return;
    const { total, roles } = chanRoles(), vals = consumer?.chanValues?.(ids) || {};
    panel.innerHTML = `<div class="lsphead"><b>${t('Kanäle')}</b> <small class="muted">${tn(total, '1 Lampe', '{n} Lampen')}</small><span class="grow"></span>
      <button type="button" data-lspclose aria-label="${t('Schließen')}" title="${t('Schließen')}">✕</button></div>
      <div class="lspchans">${roles.map(({ role, n, caps }) => {
        const v = vals[role], label = ROLE_LABELS[role] || role;
        return `<label class="lspch${v === undefined ? ' unset' : ''}" data-role="${esc(role)}"><span>${esc(label)}${n < total ? ` <small class="muted">${n}/${total}</small>` : ''}</span>
          <input type="range" min="0" max="255" value="${v ?? 0}" data-lsrole="${esc(role)}" aria-label="${esc(label)}"><b>${v ?? '–'}</b>
          ${caps?.length ? capSelect(caps, v ?? 0, `data-lscap="${esc(role)}"`, v === undefined) : ''}</label>`;
      }).join('') || `<p class="muted small">${total ? t('Diese Lampen haben keine einstellbaren Kanäle.') : t('Lampen im Raumbild antippen')}</p>`}</div>`;
  }
  function togglePanel(open = panel.hidden) {
    panel.hidden = !open || !consumer?.chanValues;
    $b('#lsChans').setAttribute('aria-expanded', String(!panel.hidden));
    $b('#lsChans').classList.toggle('on', !panel.hidden);
    renderPanel();
  }
  // Regler ziehen: höchstens ~12 Werte pro Sekunde je Kanalart, der letzte kommt immer an
  const chanTimers = new Map(), chanLast = new Map();
  function sendChan(role, value, final) {
    if (!consumer || !ids.size) return;
    clearTimeout(chanTimers.get(role));
    const go = () => { chanLast.set(role, performance.now()); consumer.apply({ kind: 'chan', role, value, hex: $b('#lsColor').value, level: Number($b('#lsLevel').value) }); };
    if (final || performance.now() - (chanLast.get(role) || 0) > 80) go(); else chanTimers.set(role, setTimeout(go, 90));
  }
  panel.addEventListener('input', (e) => {
    const r = e.target.closest('[data-lsrole]'); if (!r) return;
    const lab = r.closest('.lspch'); lab.classList.remove('unset'); lab.querySelector('b').textContent = r.value;
    const role = r.dataset.lsrole;
    syncCapSelect(lab.querySelector('[data-lscap]'), chanRoles().roles.find((x) => x.role === role)?.caps, Number(r.value));
    sendChan(role, Number(r.value), false);
  });
  panel.addEventListener('change', (e) => {
    const r = e.target.closest('[data-lsrole]');
    if (r) { sendChan(r.dataset.lsrole, Number(r.value), true); return; }
    const cs = e.target.closest('[data-lscap]'); if (!cs || cs.value === '') return;
    const role = cs.dataset.lscap, caps = chanRoles().roles.find((x) => x.role === role)?.caps || [];
    const v = capValue(caps, Number(cs.value)), lab = cs.closest('.lspch'), rg = lab.querySelector('[data-lsrole]');
    rg.value = v; lab.querySelector('b').textContent = v; lab.classList.remove('unset'); cs.querySelector('option[value=""]')?.remove();
    sendChan(role, v, true);
  });
  panel.addEventListener('click', (e) => { if (e.target.closest('[data-lspclose]')) togglePanel(false); });
  $b('#lsChans').addEventListener('click', () => togglePanel());

  // ---------------------------------------------------------------- „＋ Gruppe“ aus der Auswahl
  $b('#lsGroup').addEventListener('click', async () => {
    const fx = lamps().filter((f) => ids.has(f.id) && Number.isInteger(f.qlcId)).map((f) => f.qlcId);
    if (!fx.length) return;
    const name = (await uiPrompt(t('Name der neuen Gruppe (z. B. „Altar vorne“):'), ''))?.trim().slice(0, 60);
    if (!name) return;
    try {
      await ctx.api.call('group.create', { name, fixtures: fx });
      ctx.banner?.(tn(fx.length, 'Gruppe „{name}“ mit 1 Lampe angelegt.', 'Gruppe „{name}“ mit {n} Lampen angelegt.', { name })); setTimeout(() => ctx.banner?.(''), 3000);
      // die Show lädt die Gruppen nach – dann erscheint die neue Gruppe auch als Schnellwahl im Raumbild
      for (let i = 0; i < 25 && !(st.show?.groups || []).some((g) => g.name === name); i++) await new Promise((r) => setTimeout(r, 200));
      if (consumer) renderChips();
    } catch (err) { ctx.banner?.(err.message, 'bad'); }
  });

  // ---------------------------------------------------------------- „🎛 Fader“ aus der Auswahl (Layout-Element „Helligkeit bestimmter Lampen“)
  const fdlg = document.createElement('dialog');
  fdlg.id = 'dlgSelFader';
  fdlg.innerHTML = `<form method="dialog"><h2>🎛 ${t('Fader aus Auswahl')}</h2>
      <p class="muted small" data-fsinfo></p>
      <label>${t('Beschriftung')} <input data-fsname maxlength="40"></label>
      <label class="check" data-fsgrpwrap><input type="checkbox" data-fsgrp> ${t('vorher als Gruppe anlegen (der Fader folgt dann späteren Änderungen der Gruppe)')}</label>
      <label>${t('Layout')} <select data-fslayout></select></label>
      <label>${t('Layout-Seite')} <select data-fspage></select></label>
      <div class="row end"><button value="cancel">${t('Abbrechen')}</button><button value="ok" class="primary" data-fsok>${t('Fader anlegen')}</button></div></form>`;
  document.body.appendChild(fdlg);
  const $f = (k) => fdlg.querySelector(`[data-${k}]`);
  /** Gruppe der Show, die genau die gewählten Lampen enthält */
  const exactGroup = () => (st.show?.groups || []).find((g) => (g.fixtures || []).length === ids.size && g.fixtures.every((id) => ids.has(id)));
  function fillPages() {
    const l = (st.layouts || []).find((x) => x.id === $f('fslayout').value);
    $f('fspage').innerHTML = (l?.pages || []).map((p) => `<option value="${esc(p.id)}" ${l.id === st.layoutId && p.id === st.pageId ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    $f('fspage').disabled = !l || l.pages.length < 2;
  }
  $f('fslayout').addEventListener('change', fillPages);
  $b('#lsFader').addEventListener('click', () => {
    if (!ids.size) return;
    const g = exactGroup(), layouts = st.layouts || [];
    $f('fsinfo').textContent = g ? t('Helligkeit der Gruppe „{name}“ ({n} Lampen) als Fader im Layout.', { name: g.name, n: ids.size })
      : tn(ids.size, 'Helligkeit der gewählten Lampe als Fader im Layout.', 'Helligkeit der {n} gewählten Lampen als Fader im Layout.');
    $f('fsname').value = g ? g.name : '';
    $f('fsname').placeholder = g ? g.name : tn(ids.size, '1 Lampe', '{n} Lampen');
    $f('fsgrp').checked = false; $f('fsgrpwrap').hidden = !!g;
    // Layout: das gezeigte vorgewählt; keins → ein neues „Fader“
    $f('fslayout').innerHTML = layouts.map((l) => `<option value="${esc(l.id)}" ${l.id === st.layoutId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')
      || `<option value="">${t('＋ neues Layout „{name}“', { name: t('Fader') })}</option>`;
    $f('fslayout').disabled = layouts.length < 2;
    fillPages();
    fdlg.showModal();
  });
  fdlg.addEventListener('close', async () => {
    if (fdlg.returnValue !== 'ok' || !ids.size) return;
    const sel = lamps().filter((f) => ids.has(f.id));
    let g = exactGroup(), name = $f('fsname').value.trim().slice(0, 40);
    try {
      if (!g && $f('fsgrp').checked) {
        const gname = name || (await uiPrompt(t('Name der neuen Gruppe (z. B. „Altar vorne“):'), ''))?.trim().slice(0, 60);
        if (!gname) return;
        await ctx.api.call('group.create', { name: gname, fixtures: sel.map((f) => f.qlcId).filter(Number.isInteger) });
        for (let i = 0; i < 25 && !(g = (st.show?.groups || []).find((x) => x.name === gname)); i++) await new Promise((r) => setTimeout(r, 200));
        if (!g) throw new Error(t('Gruppe „{name}“ wurde nicht gefunden.', { name: gname }));
        if (consumer) renderChips();
      }
      const item = { kind: 'level', label: name, size: 't', fixtures: g ? [] : sel.map((f) => f.id), groups: g ? [g.id] : [] };
      const r = await ctx.addFader({ layout: $f('fslayout').value || null, page: $f('fspage').value || null, item });
      ctx.banner?.(t('Fader „{name}“ liegt im Layout „{layout}“ › {page}.', { name: name || g?.name || tn(sel.length, '1 Lampe', '{n} Lampen'), layout: r.layout, page: r.page }));
      setTimeout(() => ctx.banner?.(''), 4000);
    } catch (err) { ctx.banner?.(err.message, 'bad'); }
  });

  // ---------------------------------------------------------------- Chips im Raumbild
  const chips = document.createElement('div');
  chips.className = 'lschips'; chips.id = 'lsChips'; chips.hidden = true;
  chips.setAttribute('aria-label', t('Schnellwahl'));
  function renderChips() {
    const stage = ctx.getStage?.();
    const groups = (st.show?.groups || []).filter((g) => (g.fixtures || []).length);
    chips.innerHTML = `<span class="lsview"><button type="button" data-lsview="3d" class="${stage?.mode === '3d' ? 'on' : ''}">3D</button><button type="button" data-lsview="plan" class="${stage?.mode === 'plan' ? 'on' : ''}">${t('Grundriss')}</button></span>
      <button type="button" data-lsq="all">${t('alle')}</button><button type="button" data-lsq="none">${t('keine')}</button>
      <button type="button" data-lsq="invert">${t('umkehren')}</button><button type="button" data-lsq="kind" title="${t('Alle Lampen derselben Art wie die gewählten')}">${t('gleiche Lampenart')}</button>
      ${groups.map((g) => `<button type="button" data-lsg="${esc(g.id)}" translate="no">${esc(g.name)}</button>`).join('')}`;
  }
  chips.addEventListener('click', (e) => {
    const v = e.target.closest('[data-lsview]');
    if (v) { const s = ctx.getStage?.(); if (s) { s.mode = v.dataset.lsview; s.resize?.(); } renderChips(); return; }
    const q = e.target.closest('[data-lsq]')?.dataset.lsq;
    const all = lamps().map((f) => f.id);
    if (q === 'all') setIds(all);
    else if (q === 'none') setIds([]);
    else if (q === 'invert') setIds(all.filter((id) => !ids.has(id)));
    else if (q === 'kind') {
      const kinds = new Set(lamps().filter((f) => ids.has(f.id)).map(kindOf));
      if (!kinds.size) { ctx.banner?.(t('Erst eine Lampe antippen – dann wählt „gleiche Lampenart“ alle dieser Art.')); setTimeout(() => ctx.banner?.(''), 2500); return; }
      setIds(lamps().filter((f) => kinds.has(kindOf(f))).map((f) => f.id));
    }
    const g = e.target.closest('[data-lsg]')?.dataset.lsg;
    if (g !== undefined) {
      const grp = (st.show?.groups || []).find((x) => String(x.id) === g); if (!grp) return;
      // schon alle gewählt → Gruppe wieder abwählen, sonst dazu
      const every = grp.fixtures.every((id) => ids.has(id));
      setIds(every ? [...ids].filter((id) => !grp.fixtures.includes(id)) : [...ids, ...grp.fixtures]);
    }
  });

  // ---------------------------------------------------------------- kleine Liste bei Doppeltreffern
  const chooser = document.createElement('div');
  chooser.className = 'lschoose'; chooser.hidden = true; chooser.setAttribute('role', 'menu');
  document.body.appendChild(chooser);
  function choose(list, x, y) {
    chooser.innerHTML = `<small class="muted">${t('Welche Lampe?')}</small>${list.map((id) => `<button type="button" role="menuitemcheckbox" aria-checked="${ids.has(id)}" data-lsc="${esc(id)}" translate="no">${ids.has(id) ? '✓ ' : ''}${esc(nameOf(id))}</button>`).join('')}
      <button type="button" data-lscall="${esc(list.join(' '))}">${t('alle diese')}</button>`;
    chooser.hidden = false;
    const r = chooser.getBoundingClientRect();
    chooser.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, x - r.width / 2)) + 'px';
    chooser.style.top = Math.max(6, Math.min(innerHeight - r.height - 6, y + 14)) + 'px';
  }
  chooser.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lsc]'); if (b) toggle(b.dataset.lsc);
    const a = e.target.closest('[data-lscall]'); if (a) setIds([...ids, ...a.dataset.lscall.split(' ')]);
    chooser.hidden = true;
  });
  addEventListener('pointerdown', (e) => { if (!chooser.hidden && !chooser.contains(e.target)) chooser.hidden = true; }, true);

  // ---------------------------------------------------------------- Zustand
  function changed() {
    $b('#lsCount').textContent = ids.size ? tn(ids.size, '1 Lampe', '{n} Lampen') : t('Lampen im Raumbild antippen');
    bar.classList.toggle('empty', !ids.size);
    for (const el of bar.querySelectorAll('input, select')) el.disabled = !ids.size;
    $b('#lsClear').hidden = !ids.size;
    for (const b of bar.querySelectorAll('#lsChans, #lsGroup, #lsFader')) b.disabled = !ids.size;
    $b('#lsChans').hidden = !consumer?.chanValues;
    $b('#lsGroup').hidden = !(ctx.canSetup?.() ?? true);
    $b('#lsFader').hidden = !(ctx.canSetup?.() ?? true) || !ctx.addFader;
    if (consumer && ids.size) {
      const info = consumer.colorInfo?.(ids) || {};
      const c = $b('#lsColor');
      if (info.hex) c.value = info.hex;
      c.dataset.chans = info.chans || 'r,g,b'; c.dataset.extra = info.extra || ''; delete c.dataset.extraMan; delete c.dataset.extraRgb; delete c.dataset.special;
      if (info.level !== undefined) { $b('#lsLevel').value = info.level; $b('#lsLevelVal').textContent = Math.round(info.level / 2.55) + ' %'; }
    }
    consumer?.onChange?.(ids);
    renderPanel();
    window.dispatchEvent(new CustomEvent('ldc:lampselect', { detail: { ids: [...ids] } }));
  }
  function setIds(list) { ids.clear(); for (const id of list) ids.add(id); changed(); }
  function toggle(id) { if (ids.has(id)) ids.delete(id); else ids.add(id); changed(); }

  bar.addEventListener('input', (e) => {
    if (!consumer || !ids.size) return;
    if (e.target.id === 'lsColor' && Number($b('#lsLevel').value) === 0) { $b('#lsLevel').value = 255; $b('#lsLevelVal').textContent = '100 %'; }   // Farbe wählen = sichtbar
    if (e.target.id === 'lsColor') consumer.apply({ kind: 'color', hex: e.target.value, level: Number($b('#lsLevel').value), input: e.target });
    if (e.target.id === 'lsLevel') {
      $b('#lsLevelVal').textContent = Math.round(Number(e.target.value) / 2.55) + ' %';
      consumer.apply({ kind: 'level', level: Number(e.target.value), hex: $b('#lsColor').value });
    }
  });
  bar.addEventListener('change', (e) => {
    if (e.target.id !== 'lsPal' || !e.target.value || !consumer || !ids.size) return;
    consumer.apply({ kind: 'palette', palette: Number(e.target.value) });
    e.target.value = '';
  });
  $b('#lsClear').addEventListener('click', () => setIds([]));

  const stageSel = {
    isSel: (id) => ids.has(id),
    onSelect(list, how) {
      if (how === 'add') { if (list.length) setIds([...ids, ...list]); }
      else for (const id of list) toggle(id);
    },
    choose,
  };

  function activate(c) {
    if (consumer && consumer !== c) deactivate();
    const first = !consumer;
    consumer = c;
    const stage = ctx.getStage?.();
    if (stage && first) {
      stage.setSelectMode(stageSel);
      // Handy: Grundriss (Lampen leichter zu treffen), 3D über den Umschalter
      activeArea = st.area;
      modeBefore = stage.mode;   // Ansicht beim Verlassen wiederherstellen (auch wenn hier umgeschaltet wurde)
      if (phone()) stage.mode = 'plan';
      insetBefore = stage.opts.bottomInset; stage.opts.bottomInset = 40;   // Platz für die Chips unten im Bild
      const box = document.getElementById('stageBox');
      if (box && chips.parentElement !== box) box.appendChild(chips);
    }
    const pal = consumer.palettes?.() || [];
    $b('#lsPal').innerHTML = `<option value="">🎨 ${t('Palette …')}</option>${pal.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}`;
    $b('#lsPal').hidden = !pal.length;
    renderChips();
    chips.hidden = false; bar.hidden = false;
    document.body.classList.add('lampselecting');
    const wasInDrawer = inDrawer;
    placeUi();
    if (first || wasInDrawer !== inDrawer) ctx.applyStage?.();   // Raumbild einblenden (auch am Handy, wo es sonst aus ist)
    changed();
  }
  function deactivate(c) {
    if (!consumer || (c && c !== consumer)) return;
    consumer = null;
    const stage = ctx.getStage?.();
    if (stage) {
      stage.setSelectMode(null);
      if (modeBefore) { stage.mode = modeBefore; modeBefore = null; stage.resize?.(); }
      stage.opts.bottomInset = insetBefore;
    }
    chips.hidden = true; bar.hidden = true; chooser.hidden = true; activeArea = null;
    togglePanel(false);
    document.body.classList.remove('lampselecting');
    placeUi();
    ctx.applyStage?.();
  }
  // Schublade: geht sie auf, während gewählt wird, wandern Raumbild und Leiste hinein; geht sie zu, endet die Auswahl (alles zurück)
  // (wer hinter der Schublade wählte, z. B. ein Lied-Teil, ist dann nicht mehr sichtbar → endet gleich, statt kurz in die Schublade zu wandern)
  addEventListener('ldc:draweropen', () => {
    if (!consumer) return;
    if (consumer.visible && !consumer.visible()) { deactivate(); return; }
    placeUi(); ctx.applyStage?.();
  });
  addEventListener('ldc:drawerclose', () => { if (consumer && inDrawer) deactivate(); });
  // nicht mehr sichtbar (anderer Bereich, anderer Unterbereich) → Raumbild wieder normal
  setInterval(() => { if (consumer?.visible && !consumer.visible()) deactivate(); }, 300);

  return {
    get ids() { return ids; },
    isActive: (c) => !!consumer && (!c || c === consumer),
    activate, deactivate,
    /** Bereich gewechselt: Auswahl endet, wenn sie zu einem anderen Bereich gehört */
    areaChanged: (area) => { if (consumer && activeArea && area !== activeArea) deactivate(); },
    set: setIds, toggle,
    clear: () => setIds([]),
    has: (id) => ids.has(id),
    /** Werte der Leiste neu holen (z. B. nachdem der Editor neu gezeichnet hat) */
    refresh: () => { if (consumer) changed(); },
    /** Feld „Kanäle …“ öffnen/schließen (Tests, Tastatur) */
    chans: (open) => togglePanel(open),
  };
}
