// LightDeck Console – Licht eines Sequenz-Schritts direkt einstellen (Gruppen, Farbe, Helligkeit, Shutter, Pan/Tilt).
// Neue Datei für LightDeck Console (Apache-2.0). Ändert nur die Werte des gewählten Schritts im Entwurf des Schritt-Editors;
// die Live-Ansicht (engine.override.set) übernimmt der Schritt-Editor. Kanalwerte aus der Farbe mit colorValues (DMX Simulator).
// „👆 Im Raum auswählen“: Lampen im Raumbild antippen (lampselect.js, Konzept Lieder/Auswahl Teil C) – die Auswahl gilt hier wie
// die Chips, die Leiste unten setzt Farbe, Helligkeit und Kanäle im gewählten Schritt.
import { colorValues } from '../sim/functions.js';
import { colorMix, manualExtra } from './colormix.js';
import { mixWith, AMBER_G } from './core/colorcore.js';
import { recentColors, rememberColor } from './colorpop.js';
import { t, tn } from './i18n.js';

const COLORS = [['#ff0000', t('Rot')], ['#ff7a00', t('Orange')], ['#ffd400', t('Gelb')], ['#00d000', t('Grün')], ['#00e5ff', t('Cyan')],
  ['#0040ff', t('Blau')], ['#8a2be2', t('Violett')], ['#ff00c8', t('Magenta')], ['#ffc985', t('Warmweiß')], ['#ffffff', t('Weiß')]];

/** Shutter-Werte einer Lampe: offen, zu, Strobe (k = 0 … 1 langsam → schnell) */
export function shutterValue(f, mode, k = 0.5) {
  const map = f.strobeMap;
  if (map?.length) {
    const open = map.find((c) => c.kind !== 'closed' && c.kind !== 'strobe');
    const closed = map.find((c) => c.kind === 'closed');
    const strobe = map.find((c) => c.kind === 'strobe');
    if (mode === 'open') return open ? open.min : null;
    if (mode === 'closed') return closed ? closed.min : null;
    if (!strobe) return null;
    const t = strobe.reverse ? 1 - k : k;
    return Math.round(strobe.min + t * (strobe.max - strobe.min));
  }
  const from = Number.isFinite(f.strobeFrom) ? f.strobeFrom : 10;
  if (mode === 'open') return 0;
  if (mode === 'closed') return null;   // ohne Angaben kein sicheres „zu“ – Dimmer 0 nimmt man dann über „Aus“
  return Math.round(from + k * (255 - from));
}

/** Farbe der Lampe in einem Schritt (für die Anzeige), aus Rot/Grün/Blau bzw. Dimmer */
export function stepColor(f, vals) {
  const v = (role) => { const i = f.channels.findIndex((c) => c.role === role); return i < 0 ? null : vals.get(i) ?? 0; };
  const d = v('dimmer'), r = v('red'), g = v('green'), b = v('blue'), w = v('white'), a = v('amber') || 0;
  const k = d === null ? 1 : d / 255;
  if (r === null && g === null && b === null) {
    const lvl = Math.round(255 * k * (w === null ? 1 : w / 255));
    return { css: `rgb(${lvl},${Math.round(lvl * 0.85)},${Math.round(lvl * 0.6)})`, on: lvl > 8 };
  }
  // Weiß (1,1,1) und Amber (1; 0,75; 0) leuchten mit (wie colorOf in js/core/colorcore.js), zu hell → auf 255 begrenzt, Farbton bleibt
  const mix = [(r || 0) + (w || 0) + a, (g || 0) + (w || 0) + a * AMBER_G, (b || 0) + (w || 0)], top = Math.max(255, ...mix);
  const c = mix.map((x) => Math.round(x * 255 / top * k));
  return { css: `rgb(${c.join(',')})`, on: Math.max(...c) > 8 };
}

/**
 * @param {{st, esc}} ctx
 * @param {HTMLElement} host
 * @param {{ step: () => ({values: number[][]}|null), label: () => string, changed: () => void }} hooks
 */
export function mountSeqLight(ctx, host, hooks) {
  const { st, esc } = ctx;
  const sel = new Set();   // gewählte Lampen (QLC-IDs)
  let color = '#ffffff', level = 255, strobeK = 0.5;
  const lsel = ctx.lampSelect;
  let roomPick = localStorage.getItem('ldc.seqRoomPick') === '1';
  let outside = 0;   // im Raumbild gewählt, aber nicht in dieser Sequenz

  const fixturesInStep = (s) => {
    const ids = [...new Set((s?.values || []).map((v) => v[0]))];
    return ids.map((id) => st.show.fixtures.find((f) => f.qlcId === id)).filter(Boolean);
  };
  const valsOf = (s, fid) => new Map((s.values || []).filter((v) => v[0] === fid).map((v) => [v[1], v[2]]));
  function setVals(s, f, perChannel) {
    for (const v of s.values) if (v[0] === f.qlcId && perChannel.has(v[1])) v[2] = perChannel.get(v[1]);
  }
  const targets = (s) => fixturesInStep(s).filter((f) => sel.has(f.qlcId));
  // ändert sich die Lampe gegenüber dem vorigen Schritt?
  const changed = (s, f) => {
    const p = hooks.prev?.(); if (!p) return false;
    const a = valsOf(s, f.qlcId), b = valsOf(p, f.qlcId);
    for (const [k, v] of a) if (b.get(k) !== v) return true;
    return false;
  };

  function render() {
    const s = hooks.step();
    if (!s) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    const fx = fixturesInStep(s);
    for (const id of [...sel]) if (!fx.some((f) => f.qlcId === id)) sel.delete(id);
    const groups = (st.show.groups || []).map((g) => ({ ...g, fx: fx.filter((f) => g.fixtures.includes(f.id)) })).filter((g) => g.fx.length);
    const gOn = (g) => g.fx.every((f) => sel.has(f.qlcId));
    const tg = targets(s);
    const has = (role) => tg.some((f) => f.channels.some((c) => c.role === role));
    const recent = recentColors().filter((c) => !COLORS.some(([x]) => x === c)).slice(0, 6);
    host.innerHTML = `<h4>${t('Licht von {step}', { step: esc(hooks.label()) })} <small class="muted">${t('– Änderungen landen sofort im Schritt')}</small></h4>
      ${lsel ? `<div class="row wrap"><button type="button" data-sroom class="${roomPick ? 'on' : ''}" aria-pressed="${roomPick}" title="${t('Lampen im Raumbild antippen (Grundriss: Rahmen ziehen) und gemeinsam färben – nichts wird verschoben')}">👆 ${t('Im Raum auswählen')}</button>
        ${roomPick && outside ? `<span class="muted small">${tn(outside, '1 gewählte Lampe ist nicht in dieser Sequenz.', '{n} gewählte Lampen sind nicht in dieser Sequenz.')}</span>` : ''}</div>` : ''}
      <div class="sqgroups row wrap"><span class="muted small">${t('Gruppen:')}</span>
        <button type="button" data-sall class="${fx.length && fx.every((f) => sel.has(f.qlcId)) ? 'on' : ''}">${t('Alle Lampen')}</button>
        ${groups.map((g) => `<button type="button" data-sg="${esc(g.id)}" class="${gOn(g) ? 'on' : ''}">${esc(g.name)}</button>`).join('')}
        <button type="button" data-snone ${sel.size ? '' : 'disabled'}>${t('keine')}</button></div>
      <div class="sqfx">${fx.map((f) => { const c = stepColor(f, valsOf(s, f.qlcId)); const chg = changed(s, f); return `<button type="button" data-sf="${f.qlcId}" class="sqchip ${sel.has(f.qlcId) ? 'on' : ''} ${chg ? 'chg' : ''}" title="${chg ? t('{name} – ändert sich gegenüber dem vorigen Schritt – antippen zum Wählen', { name: esc(f.name) }) : t('{name} – antippen zum Wählen', { name: esc(f.name) })}">
          <i class="sqsw ${c.on ? '' : 'off'}" style="--c:${c.css}"></i>${esc(f.name)}</button>`; }).join('')}</div>
      <div class="sqctl" ${tg.length ? '' : 'data-off'}>
        <p class="small muted">${tg.length ? tn(tg.length, '1 Lampe gewählt', '{n} Lampen gewählt') : t('Oben Gruppen oder Lampen wählen, dann Farbe, Helligkeit oder Shutter setzen.')}</p>
        <div class="sqcolors">${COLORS.map(([c, n]) => `<button type="button" data-sc="${c}" title="${n}" style="--c:${c}" class="${c === color ? 'on' : ''}" ${tg.length ? '' : 'disabled'}></button>`).join('')}
          ${recent.map((c) => `<button type="button" data-sc="${c}" title="${t('zuletzt benutzt')}" style="--c:${c}" class="recent ${c === color ? 'on' : ''}" ${tg.length ? '' : 'disabled'}></button>`).join('')}
          <label class="custom" title="${t('eigene Farbe')}"><input type="color" data-pop data-scustom value="${color}" ${tg.length ? '' : 'disabled'}></label></div>
        <label class="sqrange">${t('Helligkeit')} <input type="range" min="0" max="255" value="${level}" data-slevel ${tg.length ? '' : 'disabled'}><b>${Math.round(level / 2.55)} %</b></label>
        <div class="row wrap">
          <button type="button" data-soff ${tg.length ? '' : 'disabled'} title="${t('Gewählte Lampen in diesem Schritt ganz aus')}">${t('Aus')}</button>
          ${has('strobe') ? `<span class="muted small">Shutter:</span>
            <button type="button" data-sshut="open" ${tg.length ? '' : 'disabled'}>${t('offen')}</button>
            <button type="button" data-sshut="closed" ${tg.length ? '' : 'disabled'}>${t('zu')}</button>
            <label class="sqrange">Strobe <input type="range" min="0" max="100" value="${Math.round(strobeK * 100)}" data-sstrobe ${tg.length ? '' : 'disabled'}></label>` : ''}
        </div>
        ${has('pan') || has('tilt') ? `<div class="row wrap">${has('pan') ? `<label class="sqrange">Pan <input type="range" min="0" max="255" data-span value="${avg(s, tg, 'pan')}"></label>` : ''}
          ${has('tilt') ? `<label class="sqrange">Tilt <input type="range" min="0" max="255" data-stilt value="${avg(s, tg, 'tilt')}"></label>` : ''}</div>` : ''}
      </div>`;
    syncRoom();
  }

  // ---- Auswahl im Raumbild (lampselect.js)
  const showIdOf = (qid) => st.show.fixtures.find((f) => f.qlcId === qid)?.id;
  const EXT_ROLE = { w: 'white', a: 'amber', uv: 'uv' };
  const room = {
    visible: () => roomPick && !!hooks.step() && host.isConnected && !host.hidden && !host.closest('[hidden]'),
    onChange(ids) {
      const s = hooks.step(); if (!s) return;
      const inStep = new Set(fixturesInStep(s).map((f) => f.qlcId));
      const q = [...ids].map((id) => st.show.fixtures.find((f) => f.id === id)?.qlcId);
      sel.clear(); for (const x of q) if (inStep.has(x)) sel.add(x);
      outside = q.filter((x) => !inStep.has(x)).length;
      render();
    },
    palettes: () => [],
    colorInfo() {
      const s = hooks.step(), tg = s ? targets(s) : [];
      const roles = new Set(tg.flatMap((f) => f.channels.map((c) => c.role)));
      const chans = [...(['red', 'green', 'blue'].some((r) => roles.has(r)) ? ['r', 'g', 'b'] : []), ...Object.keys(EXT_ROLE).filter((k) => roles.has(EXT_ROLE[k]))];
      const extra = Object.keys(EXT_ROLE).filter((k) => roles.has(EXT_ROLE[k])).map((k) => `${k}:${s ? avg(s, tg, EXT_ROLE[k]) : 0}`);
      return { hex: color, level, chans: chans.join(','), extra: extra.join(',') };
    },
    chanValues() {
      const s = hooks.step(), out = {}; if (!s) return out;
      for (const f of targets(s)) {
        const vals = valsOf(s, f.qlcId);
        f.channels.forEach((c, i) => { if (out[c.role] === undefined && vals.has(i)) out[c.role] = vals.get(i); });
      }
      return out;
    },
    apply(o) {
      const s = hooks.step(); if (!s || !targets(s).length) return;
      if (o.kind === 'chan') { applyRole(o.role, () => o.value, false); return; }
      if (o.kind === 'color') { color = o.input?.dataset.extraRgb || o.hex; level = o.level; }   // Vorlage mit Zusatz-LEDs: Rot/Grün/Blau-Rest
      if (o.kind === 'level') level = o.level;
      if (o.kind === 'color' || o.kind === 'level') {
        const ex = o.kind === 'color' ? manualExtra(o.input) : null;
        applyColor(false, ex);
        if (ex) {   // Weiß/Amber/UV von Hand (Farbauswahl › Regler), nur die von Hand gestellten
          for (const [k, role] of Object.entries(EXT_ROLE)) if (ex[k] !== undefined) applyRole(role, (f) => Math.round(Number(ex[k]) * (f.channels.some((c) => c.role === 'dimmer') ? 1 : level / 255)), false);
        }
        const lv = host.querySelector('[data-slevel]'); if (lv) { lv.value = level; lv.nextElementSibling.textContent = Math.round(level / 2.55) + ' %'; }
      }
    },
  };
  /** Auswahl-Modus an, solange der Schritt sichtbar ist und der Schalter an ist; Chips hier ↔ Auswahl im Raumbild */
  function syncRoom() {
    if (!lsel) return;
    const want = room.visible();
    if (want && !lsel.isActive(room)) {
      // vorhandene Auswahl übernehmen: Raumbild-Auswahl leer → die Chips hier zählen (activate meldet die leere Auswahl zurück)
      const before = [...sel].map(showIdOf).filter(Boolean);
      lsel.activate(room);
      if (!lsel.ids.size && before.length) lsel.set(before);
    } else if (!want && lsel.isActive(room)) lsel.deactivate(room);
  }
  /** Chips hier geändert → Raumbild-Auswahl mitziehen (gewählte Lampen außerhalb der Sequenz bleiben gewählt) */
  function pushRoom() {
    if (!lsel?.isActive(room)) return;
    const s = hooks.step(); if (!s) return;
    const inStep = new Set(fixturesInStep(s).map((f) => f.id));
    lsel.set([...[...lsel.ids].filter((id) => !inStep.has(id)), ...[...sel].map(showIdOf).filter(Boolean)]);
  }
  function avg(s, t, role) {
    const vals = [];
    for (const f of t) { const i = f.channels.findIndex((c) => c.role === role); if (i >= 0) vals.push(valsOf(s, f.qlcId).get(i) ?? 0); }
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 128;
  }

  // nur die Farbfelder der Lampen auffrischen (beim Ziehen eines Reglers nicht alles neu zeichnen, sonst reißt das Ziehen ab)
  function refreshChips() {
    const s = hooks.step(); if (!s) return;
    for (const b of host.querySelectorAll('[data-sf]')) {
      const f = st.show.fixtures.find((x) => x.qlcId === Number(b.dataset.sf)); if (!f) continue;
      const c = stepColor(f, valsOf(s, f.qlcId)), i = b.querySelector('.sqsw');
      i.style.setProperty('--c', c.css); i.classList.toggle('off', !c.on);
    }
  }
  /** man: von Hand gestellte Weiß/Amber/UV ({ w, a, uv }) – deren Anteil lässt die Automatik in R/G/B */
  function applyColor(full = true, man = null) {
    const s = hooks.step(); if (!s) return;
    for (const f of targets(s)) {
      const per = new Map();
      colorValues(f, color, level, mixWith(colorMix(), man)).forEach((v, ch) => { if (v !== null && v !== undefined && f.channels[ch]?.role !== 'strobe') per.set(ch, v); });
      // Shutter zu? Dann bei Farbe öffnen, sonst bleibt die Lampe dunkel
      const si = f.channels.findIndex((c) => c.role === 'strobe');
      if (si >= 0 && f.strobeMap?.length) {
        const cur = valsOf(s, f.qlcId).get(si) ?? 0;
        const cap = f.strobeMap.find((c) => cur >= c.min && cur <= c.max);
        if (cap?.kind === 'closed') { const o = shutterValue(f, 'open'); if (o !== null) per.set(si, o); }
      }
      setVals(s, f, per);
    }
    hooks.changed(); if (full) render(); else refreshChips();
  }
  function applyRole(role, value, full = true) {
    const s = hooks.step(); if (!s) return;
    for (const f of targets(s)) {
      const per = new Map();
      f.channels.forEach((c, i) => { if (c.role === role) per.set(i, value(f)); });
      for (const [k, v] of per) if (v === null || v === undefined) per.delete(k);
      setVals(s, f, per);
    }
    hooks.changed(); if (full) render(); else refreshChips();
  }
  let throttle = 0, pending = null;
  const soon = (fn) => {   // Regler ziehen: höchstens ~12 Änderungen pro Sekunde
    pending = fn;
    if (performance.now() - throttle > 80) { throttle = performance.now(); const p = pending; pending = null; p(); }
    else setTimeout(() => { if (pending) { throttle = performance.now(); const p = pending; pending = null; p(); } }, 90);
  };

  host.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const s = hooks.step(); if (!s) return;
    const fx = fixturesInStep(s);
    if (b.hasAttribute('data-sroom')) { roomPick = !roomPick; localStorage.setItem('ldc.seqRoomPick', roomPick ? '1' : '0'); outside = 0; return render(); }
    if (b.dataset.sf) { const id = Number(b.dataset.sf); if (sel.has(id)) sel.delete(id); else sel.add(id); render(); return pushRoom(); }
    if (b.hasAttribute('data-sall')) { const all = fx.every((f) => sel.has(f.qlcId)); sel.clear(); if (!all) fx.forEach((f) => sel.add(f.qlcId)); render(); return pushRoom(); }
    if (b.hasAttribute('data-snone')) { sel.clear(); render(); return pushRoom(); }
    if (b.dataset.sg) {
      const g = (st.show.groups || []).find((x) => x.id === b.dataset.sg); if (!g) return;
      const gf = fx.filter((f) => g.fixtures.includes(f.id));
      const on = gf.every((f) => sel.has(f.qlcId));
      gf.forEach((f) => (on ? sel.delete(f.qlcId) : sel.add(f.qlcId)));
      render(); return pushRoom();
    }
    if (b.dataset.sc) { color = b.dataset.sc; rememberColor(color); if (level === 0) level = 255; return applyColor(); }
    if (b.hasAttribute('data-soff')) {
      for (const f of targets(s)) { const per = new Map(); f.channels.forEach((c, i) => { if (['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'lime'].includes(c.role)) per.set(i, 0); }); setVals(s, f, per); }
      hooks.changed(); return render();
    }
    if (b.dataset.sshut) return applyRole('strobe', (f) => shutterValue(f, b.dataset.sshut));
  });
  host.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-scustom]')) { color = t.value; soon(() => applyColor(false)); }
    else if (t.matches('[data-slevel]')) { level = Number(t.value); t.nextElementSibling.textContent = Math.round(level / 2.55) + ' %'; soon(() => applyColor(false)); }
    else if (t.matches('[data-sstrobe]')) { strobeK = Number(t.value) / 100; soon(() => applyRole('strobe', (f) => shutterValue(f, 'strobe', strobeK), false)); }
    else if (t.matches('[data-span]')) { const v = Number(t.value); soon(() => applyRole('pan', () => v, false)); }
    else if (t.matches('[data-stilt]')) { const v = Number(t.value); soon(() => applyRole('tilt', () => v, false)); }
  });
  host.addEventListener('change', (e) => { if (e.target.matches('[data-scustom]')) rememberColor(e.target.value); });

  return { render, clearSelection: () => sel.clear() };
}
