// LightDeck Console – Zustands-Rahmen: in der Bildsprache von „Blind“ (gestrichelt = nur darübergelegt, nicht der echte Stand) zeigen,
// was gerade wirkt und was sich ändert. Neue Datei für LightDeck Console (Apache-2.0).
//   1. Übersteuerung: Rahmen in der Farbe des Reglers an der Lampe (Raumbild, Lampenliste in Live), „gesteuert durch …“
//   2. Blind: ganze Seite violett gestrichelt umrandet, schmale Leiste „Blind – Publikum sieht das nicht“
//   3./5. Laufende Kacheln pulsieren (CSS), Ein-/Ausblenden füllt den Rahmen wie einen Fortschrittsbalken, das Nächste ist gestrichelt
//   4. Blackout / Vorrang: roter Rahmen am Bildschirmrand
//   6. Mini-Raum: kleine Vorschau (Lampen von oben, Farben) einer Szene bzw. eines Ablauf-Schritts
//   8. ungespeicherte Entwürfe: gelber Punkt; 9. gerade geänderte Lampen leuchten kurz auf; 10. Probleme: rot gestrichelt
// Nichts davon braucht neuen Zustand auf dem Server: engine.get (overrideInfo), engine.override, engine.level, function.state,
// health.state und die Ablaufzeiten aus dem Projekt reichen.
import { evaluate } from '../sim/fixtures.js';
import { smartLook, isLong } from '../sim/smartlamp.js';
import { activeFaders } from './lampsources.js';
import { t, tn } from './i18n.js';

const blindSources = new Map();   // Name → () => false | true | Zusatztext
const dirtyScenes = new Set();    // QLC+-Funktions-IDs mit ungespeicherten (blind vorgemerkten) Änderungen
const glows = new Map();          // Lampe (Show-ID) → bis wann (performance.now)
const fades = new Map();          // CSS-Selektor → { start, ms, dir: 'in' | 'out' }
let wake = () => {};
let heldOutputs = [];             // pausierte / eigene Blackouts einzelner Ausgänge (io.status „held“), nur zur Laufzeit wie in QLC+ 5

/** Blind-Quelle anmelden: fn() liefert true/Text, solange etwas bearbeitet wird, das das Publikum nicht sieht */
export function setBlindSource(name, fn) { if (fn) blindSources.set(name, fn); else blindSources.delete(name); wake(); }
/** Ausgänge, die gerade pausiert sind oder einen eigenen Blackout haben: [{ universe, index, plugin, name, paused, blackout }] */
export function setHeldOutputs(list) {
  const next = Array.isArray(list) ? list : [];
  if (JSON.stringify(next) === JSON.stringify(heldOutputs)) return;
  heldOutputs = next; wake();
}
/** Szenen mit ungespeicherten Entwürfen (gelber Punkt an den Kacheln) */
export function setDirtyScenes(ids) { dirtyScenes.clear(); for (const id of ids) dirtyScenes.add(Number(id)); wake(); }
/** Lampen kurz im Raumbild aufleuchten lassen (gerade geändert); ids = QLC+-Geräte-IDs */
export function glowLamps(ids) {
  const until = performance.now() + 1200;
  for (const id of ids) glows.set('fx' + id, until);
  wake();
}
/** Rahmen eines Elements wie einen Fortschrittsbalken füllen (Ein-/Ausblenden); sel trifft auch neu gezeichnete Elemente */
export function frameFade(sel, ms, dir = 'in') {
  if (!(ms > 120) || ms >= 4294967294) return;
  fades.set(sel, { start: performance.now(), ms, dir });
  wake();
}
const cssVar = (n, d) => (getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d);
const visible = (el) => !!el && el.isConnected && !el.closest('[hidden]') && el.getClientRects().length > 0;

/**
 * @param {{api, st, $, esc, getStage: () => object, controllerOf: (key: string) => {who: string, color: string|null}, cue: () => object|null}} ctx
 */
export function mountStatusFrames(ctx) {
  const { api, st, esc } = ctx;
  // ---------------------------------------------------------------- Bänder oben (Blind, Blackout, Vorrang)
  const bands = document.createElement('div');
  bands.id = 'sfBands'; bands.className = 'sfbands'; bands.setAttribute('role', 'status');
  document.body.append(bands);
  let bandSig = '';
  function renderBands() {
    let blind = null;
    for (const fn of blindSources.values()) { let r = false; try { r = fn(); } catch { r = false; } if (r) { blind = typeof r === 'string' ? r : ''; break; } }
    /* Nur echtes Übersteuern zählt als Vorrang (Schnellzugriff, Mischpult). Fader regeln ganz normal mit (cf:/lv:/fn:),
       Vorschauen und Blinken sind nur kurz darübergelegt – die zeigt der Rahmen an der Lampe. */
    const ov = [...(st.overrides || [])].filter((k) => /^(quick-|dmxtest)/.test(k));
    const bo = !!st.blackout;
    document.body.classList.toggle('sf-blind', blind !== null);
    document.body.classList.toggle('sf-blackout', bo);
    document.body.classList.toggle('sf-vorrang', !bo && ov.length > 0);
    const items = [];
    if (bo) items.push(`<span class="sfband red" data-sfband="blackout">⛔ ${t('Blackout aktiv – alle Ausgänge sind dunkel')}</span>`);
    else if (ov.length) items.push(`<button type="button" class="sfband red dash" data-sfband="vorrang" title="${t('Zu Live › Übersteuert (dort freigeben)')}">◩ ${tn(ov.length, 'Vorrang aktiv – 1 Übersteuerung', 'Vorrang aktiv – {n} Übersteuerungen')}</button>`);
    if (heldOutputs.length) {
      const h = heldOutputs[0];
      const what = `${h.plugin} · ${t('Universe {u}', { u: h.universe })}`;
      const text = heldOutputs.length > 1 ? tn(heldOutputs.length, '1 Ausgang angehalten', '{n} Ausgänge angehalten')
        : h.paused ? t('Ausgang pausiert: {what}', { what }) : t('Ausgang im Blackout: {what}', { what });
      items.push(`<button type="button" class="sfband amber dash" data-sfband="output" title="${t('Zu Einrichten › DMX & Eingänge (dort fortsetzen)')}">${h.paused ? '⏸' : '⬛'} ${esc(text)}</button>`);
    }
    if (blind !== null) items.push(`<span class="sfband blind" data-sfband="blind">🙈 ${t('Blind – Publikum sieht das nicht')}${blind ? ` · <b>${esc(blind)}</b>` : ''}</span>`);
    const sig = items.join('');
    if (sig !== bandSig) { bandSig = sig; bands.innerHTML = sig; }
  }
  bands.addEventListener('click', (e) => {
    if (e.target.closest('[data-sfband="vorrang"]')) document.querySelector('#areas button[data-area="live"]')?.click();
    if (e.target.closest('[data-sfband="output"]')) ctx.openIo?.();
  });

  // ---------------------------------------------------------------- Wer steuert welche Lampe? (LTP über seq, dazu Blinken und Helligkeits-Fader)
  let ctlCache = null, ctlAt = 0, palette = null;
  function fixtureAt(abs) {
    const u = Math.floor(abs / 512) + 1, a = (abs % 512) + 1;
    return st.show.fixtures.find((f) => f.universe === u && a >= f.address && a < f.address + Math.max(1, f.channels.length));
  }
  function controllers() {
    const now = performance.now();
    if (ctlCache && now - ctlAt < 200) return ctlCache;
    const byQlc = new Map(st.show.fixtures.map((f) => [f.qlcId, f]));
    const best = new Map();   // Show-ID → { key, seq }
    for (const [key, o] of st.ovInfo || []) {
      if (!st.overrides?.has(key)) continue;
      const seen = new Set();
      for (const [fx, ch] of o.values || []) {
        const f = fx === -1 ? fixtureAt(ch) : byQlc.get(fx);
        if (!f || seen.has(f.id)) continue;
        seen.add(f.id);
        const b = best.get(f.id);
        if (!b || (o.seq ?? 0) > b.seq) best.set(f.id, { key, seq: o.seq ?? 0 });
      }
    }
    for (const k of st.overrides || []) {   // Blinken: gewinnt (kurz, zuletzt gedrückt)
      if (!k.startsWith('identify-')) continue;
      const f = byQlc.get(Number(k.slice(9))); if (f) best.set(f.id, { key: k, seq: Infinity });
    }
    for (const fa of activeFaders(st)) for (const id of fa.fixtures) if (!best.has(id)) best.set(id, { key: fa.key, seq: -1 });
    const out = new Map();
    const colors = palette ||= { quick: cssVar('--c-room', '#4fd67f'), test: cssVar('--c-room', '#4fd67f'), fx: cssVar('--c-fx', '#2fd6c3'), brand: cssVar('--c-brand', '#ffb000'),
      cue: cssVar('--c-cue', '#5aaeff'), song: cssVar('--c-song', '#b794ff'), warn: cssVar('--c-warn', '#ffd23f'), sys: cssVar('--c-sys', '#a6aec0') };
    const keyInfo = new Map();
    for (const [id, b] of best) {
      if (!keyInfo.has(b.key)) {
        const c = ctx.controllerOf(b.key) || {};
        const k = b.key;
        const color = c.color || (k.startsWith('quick-') ? colors.quick : k === 'dmxtest' ? colors.test : k.startsWith('xy-') ? colors.fx
          : k.startsWith('identify-') ? colors.warn : k === 'seqedit' ? colors.cue : k === 'songab' ? colors.song
          : k.startsWith('cf') || k.startsWith('lv:') || k === 'palette-preview' ? colors.brand : colors.sys);
        keyInfo.set(k, { key: k, who: c.who || k, color });
      }
      out.set(id, keyInfo.get(b.key));
    }
    ctlCache = out; ctlAt = now;
    return out;
  }

  // ---------------------------------------------------------------- Probleme je Lampe: kein Ausgang, Kanäle über 512, Adresse doppelt
  let healthWarn = [];
  const dismissed = () => { try { return new Set(JSON.parse(localStorage.getItem('ldc.health.dismissed') || '[]')); } catch { return new Set(); } };
  api.on('health.state', (s) => { healthWarn = s?.warnings || []; refresh(); });
  api.on('open', () => api.call('health.get').then((r) => { healthWarn = r.warnings || []; refresh(); }).catch(() => {}));
  let probCache = null, probSig = '';
  function problems() {
    const d = dismissed();
    const noOut = new Set(healthWarn.filter((w) => (w.kind === 'missing' || w.kind === 'nooutput') && !d.has(`${w.kind}:${w.universe ?? ''}:${w.fixture ?? ''}`)).map((w) => w.universe));
    const sig = [...noOut].join(',') + '|' + st.show.fixtures.map((f) => `${f.id}:${f.universe}:${f.address}:${f.channels.length}`).join(',');
    if (sig === probSig && probCache) return probCache;
    const out = new Map();
    const add = (id, text, kind = 'ch') => { const l = out.get(id) || []; l.push({ kind, text }); out.set(id, l); };
    for (const f of st.show.fixtures) {
      if (noOut.has(f.universe)) add(f.id, t('Universe {u} hat keinen DMX-Ausgang – diese Lampe bekommt nichts.', { u: f.universe }), 'out');
      if (f.address + f.channels.length - 1 > 512) add(f.id, t('Kanäle reichen über Adresse 512 hinaus – ein Teil kommt nie an.'));
    }
    const byU = new Map();
    for (const f of st.show.fixtures) (byU.get(f.universe) || byU.set(f.universe, []).get(f.universe)).push(f);
    for (const list of byU.values()) {
      list.sort((a, b) => a.address - b.address);
      for (let i = 1; i < list.length; i++) {
        const p = list[i - 1], f = list[i];
        if (f.address < p.address + Math.max(1, p.channels.length)) {
          add(f.id, t('Kanäle doppelt belegt mit „{name}“.', { name: p.name })); add(p.id, t('Kanäle doppelt belegt mit „{name}“.', { name: f.name }));
        }
      }
    }
    probCache = out; probSig = sig;
    return out;
  }

  // ---------------------------------------------------------------- Raumbild: Rahmen je Lampe (stage.drawMarks)
  let danger = '';
  function marks() {
    const out = [];
    const now = performance.now();
    for (const [id, until] of glows) { if (until <= now) { glows.delete(id); continue; } out.push({ id, glow: Math.min(1, (until - now) / 600) }); }
    /* Raumbild: nur Kanal-Probleme einzelner Lampen – „kein Ausgang“ betrifft das ganze Universe und steht schon oben (⚠) und an den Kacheln */
    for (const [id, l] of problems()) if (l.some((x) => x.kind === 'ch')) out.push({ id, color: danger ||= cssVar('--c-danger', '#ff6b6b'), dash: true, ring: 1 });
    for (const [id, c] of controllers()) out.push({ id, color: c.color });
    return out;
  }
  // „gesteuert durch …“ beim Darüberfahren (Maus) bzw. Antippen (Touch) im Raumbild
  const tip = document.createElement('div');
  tip.className = 'sftip'; tip.hidden = true; tip.setAttribute('role', 'tooltip');
  document.body.append(tip);
  let tipTimer = null;
  function tipAt(ev, touch) {
    const stage = ctx.getStage?.(); if (!stage?.hits) return;
    const p = stage.local(ev), h = stage.hitsAt(p.x, p.y, touch ? 20 : 8)[0];
    const c = h && controllers().get(h.id), bad = h && problems().get(h.id);
    if (!c && !bad) { if (!touch) tip.hidden = true; return; }
    const f = st.show.fixtures.find((x) => x.id === h.id);
    tip.innerHTML = `<b translate="no">${esc(f?.name || '')}</b>${c ? `<span class="sfctl" style="--sfc:${esc(c.color)}">${esc(t('gesteuert durch: {who}', { who: c.who }))}</span>` : ''}${(bad || []).map((x) => `<span class="sfbad">⚠ ${esc(x.text)}</span>`).join('')}`;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(4, Math.min(innerWidth - r.width - 4, ev.clientX - r.width / 2)) + 'px';
    tip.style.top = Math.max(4, ev.clientY - r.height - 16) + 'px';
    clearTimeout(tipTimer); if (touch) tipTimer = setTimeout(() => { tip.hidden = true; }, 2600);
  }
  {
    const cv = document.querySelector('#stage');
    let down = null;
    cv?.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) tipAt(e, false); }, { passive: true });
    cv?.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hidden = true; }, { passive: true });
    cv?.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; }, { passive: true });
    cv?.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse' && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) tipAt(e, true); down = null; }, { passive: true });
  }

  // ---------------------------------------------------------------- Lampen-Kachel (Live › Lampen): Rahmen, Hinweis
  function lampDeco(f) {
    const c = controllers().get(f.id), bad = problems().get(f.id);
    const cls = (c ? ' sf-ovr' : '') + (bad ? ' sf-bad' : '');
    const style = c ? `--sfc:${c.color}` : '';
    const titles = [c ? t('gesteuert durch: {who}', { who: c.who }) : '', ...(bad || []).map((x) => '⚠ ' + x.text)].filter(Boolean);
    /* auf der Kachel kurz (fehlt der Ausgang, gilt das für alle Lampen des Universe), ausführlich im Titel und im Raumbild */
    const short = bad ? (bad.find((x) => x.kind === 'ch') ? t('⚠ Kanal-Problem') : t('⚠ kein DMX-Ausgang')) : '';
    // Hue-Lampe: steuert gerade LightDeck (Stream) oder die Hue-App? (Zustand wie der Kopf-Chip, smarthome.js)
    const sh = f.smartMapped ? ctx.smartChip?.smart?.() : null;
    const hue = sh && sh.key !== 'none' ? (sh.key === 'on' ? t('Hue: LightDeck steuert') : sh.key === 'off' ? t('Hue: Smart Home aus') : sh.key === 'error' ? t('Hue: Fehler') : t('Hue: Hue-App steuert')) : '';
    if (hue) titles.push(hue);
    const html = (c ? `<small class="sfctl">${esc(t('gesteuert durch: {who}', { who: c.who }))}</small>` : '') + (bad ? `<small class="sfbad">${esc(short)}</small>` : '')
      + (hue ? `<small class="sfhue${sh.key === 'on' ? ' on' : ''}">${esc(hue)}</small>` : '');
    return { cls, style, title: titles.join(' · '), html };
  }

  // ---------------------------------------------------------------- Kacheln in Bedienen: das Nächste, ungespeichert, Probleme
  const ensureDot = (el, on) => {
    let d = el.querySelector(':scope > i.sfdot');
    if (on && !d) { d = document.createElement('i'); d.className = 'sfdot'; d.title = t('ungespeicherte Änderungen'); el.append(d); }
    else if (!on && d) d.remove();
  };
  function nextFn() {
    const c = ctx.cue?.(); if (!c?.running || !c.steps) return null;
    return c.steps[c.step + 1]?.function ?? null;
  }
  function pads() {
    const nf = nextFn(), prob = problems();
    for (const el of document.querySelectorAll('#pads .pad[data-id]')) {
      const f = st.show.functions.find((x) => x.id === el.dataset.id); if (!f) continue;
      el.classList.toggle('sf-next', nf !== null && f.qlcFid === nf && !el.classList.contains('on'));
      const dirty = dirtyScenes.has(f.qlcFid);
      el.classList.toggle('sf-dirty', dirty); ensureDot(el, dirty);
      // Szene/Ablauf mit Lampen, deren Kanäle nicht ankommen (doppelt belegt, über 512) oder die es nicht mehr gibt
      const ids = fnFixtures(f);
      const missing = ids.filter((id) => !st.show.fixtures.some((x) => x.id === id)).length;
      const dead = ids.filter((id) => (prob.get(id) || []).some((x) => x.kind === 'ch')).length;
      const why = missing ? tn(missing, '1 Lampe gibt es nicht mehr', '{n} Lampen gibt es nicht mehr') : dead ? tn(dead, '1 Lampe mit Kanal-Problem', '{n} Lampen mit Kanal-Problem') : '';
      el.classList.toggle('sf-bad', !!why);
      if (why) el.dataset.sfwhy = why; else delete el.dataset.sfwhy;
    }
    for (const el of document.querySelectorAll('#scList button[data-id]')) ensureDot(el, dirtyScenes.has(Number(el.dataset.id)));
  }
  const byId = () => new Map(st.show.functions.map((x) => [x.id, x]));
  function fnFixtures(f) {
    const m = byId(), ids = new Set();
    const sc = (s) => Object.keys(s?.values || {}).forEach((k) => ids.add(k));
    if (f.type === 'scene') sc(f);
    else if (f.type === 'chaser') (f.steps || []).forEach((x) => sc(m.get(x.scene)));
    return [...ids];
  }

  // ---------------------------------------------------------------- Ein-/Ausblenden: Rahmen füllt sich
  const prevRun = new Map();
  api.on('function.state', (d) => {
    const was = prevRun.get(d.id); prevRun.set(d.id, d.running);
    if (was === d.running) return;
    const f = st.show.functions.find((x) => x.qlcFid === d.id); if (!f) return;
    const sel = `#pads .pad[data-id="${CSS.escape(f.id)}"]`;
    if (fades.has(sel) && performance.now() - fades.get(sel).start < 400) return;   // eben hier gestartet (noteFade)
    const ms = fadeOf(f, d.running);
    frameFade(sel, ms, d.running ? 'in' : 'out');
  });
  function fadeOf(f, on) {
    if (f.type === 'scene') return on ? f.fadeIn : f.fadeOut;
    if (f.type === 'chaser') { const s = f.steps?.[0]; return on ? s?.fadeIn : s?.fadeOut; }
    return 0;
  }
  /** hier ausgelöst (Bedienen): Überblendzeit der Seite gilt, sonst die der Funktion */
  function noteFade(f, on, pageFade) {
    prevRun.set(f.qlcFid, on);
    frameFade(`#pads .pad[data-id="${CSS.escape(f.id)}"]`, Number.isFinite(pageFade) ? pageFade : fadeOf(f, on), on ? 'in' : 'out');
  }

  // ---------------------------------------------------------------- Mini-Raum (Lampen von oben, Farbe und Helligkeit)
  /* Drehung der Vorschau (je Gerät gemerkt): auto = lange Seite der Lampen-Anordnung waagerecht, sonst fest 0/90/180/270° */
  const ROT_KEY = 'ldc.miniRot', ROTS = ['auto', '0', '90', '180', '270'];
  const rotMode = () => (ROTS.includes(localStorage.getItem(ROT_KEY)) ? localStorage.getItem(ROT_KEY) : 'auto');
  const rotLabel = (m) => (m === 'auto' ? t('automatisch') : m === '0' ? t('von vorne') : `${m}°`);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-minirot]'); if (!b) return;
    const m = ROTS[(ROTS.indexOf(rotMode()) + 1) % ROTS.length];
    localStorage.setItem(ROT_KEY, m);
    window.dispatchEvent(new CustomEvent('ldc:minirot'));
  });
  /** values: Show-Lampen-ID → Kanalwerte (wie scene.values im Show-Modell) */
  function miniRoom(values, label = '') {
    const fx = st.show.fixtures;
    /* auf die Lampen zoomen (nicht den ganzen Raum), jede Achse für sich – nutzt die flache Leiste besser aus */
    const xs = fx.map((f) => f.x ?? 0), zs = fx.map((f) => f.z ?? 0);
    const span = (a) => { const lo = Math.min(...a), hi = Math.max(...a); return { lo, d: hi - lo }; };
    const sx = span(xs.length ? xs : [0]), sz = span(zs.length ? zs : [0]);
    let mode = rotMode();
    const rot = mode === 'auto' ? (sz.d > sx.d * 1.2 ? 90 : 0) : Number(mode);
    const norm = (v, s) => (s.d > 1e-6 ? (v - s.lo) / s.d : 0.5);
    const dots = fx.map((f) => {
      const vals = values?.[f.id];
      const buf = new Uint8Array(512);
      if (vals) f.channels.forEach((c, i) => { const a = f.address - 1 + i; if (a < 512) buf[a] = vals[i] ?? (c.role === 'dimmer' ? 255 : 0); });
      let col = 'transparent', lvl = 0, grad = '';
      const lk = smartLook(f), bar = !!lk && isLong(lk.shape);   /* Smart-Home-Leiste als kleiner Balken, Gradient mit Farbverlauf */
      if (vals) {
        const s = evaluate(f, buf, 0.05);
        const h = s.heads.reduce((a, b) => (b.intensity > a.intensity ? b : a), s.heads[0] || { rgb: [0, 0, 0], intensity: 0 });
        lvl = h.intensity;
        const css = (hd) => { const m = Math.max(1e-6, ...hd.rgb); return hd.intensity > 0.02 ? `rgb(${hd.rgb.map((x) => Math.round((x / m) * 255 * Math.min(1, 0.3 + hd.intensity))).join(',')})` : '#1a1e27'; };
        if (lvl > 0.02) col = css(h);
        if (bar && s.heads.length > 1 && lvl > 0.02) grad = `linear-gradient(90deg,${s.heads.map(css).join(',')})`;
      }
      const u = norm(f.x ?? 0, sx), v = norm(f.z ?? 0, sz);   /* u: links → rechts, v: hinten (oben) → vorne */
      const [px, py] = rot === 90 ? [v, 1 - u] : rot === 180 ? [1 - u, 1 - v] : rot === 270 ? [1 - v, u] : [u, v];
      const x = 5 + px * 90, y = 12 + py * 76;
      return `<i class="${lvl > 0.02 ? 'lit' : ''}${bar ? ' bar' : ''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--c:${col}${grad ? `;--g:${grad}` : ''}" title="${esc(f.name)}"></i>`;
    }).join('');
    return `<div class="sfminiw"><div class="sfmini" role="img" aria-label="${esc(label || t('Vorschau im Raum'))}">${dots}</div>`
      + `<button type="button" class="sfminirot" data-minirot title="${esc(t('Vorschau drehen'))}" aria-label="${esc(t('Vorschau drehen') + ': ' + rotLabel(mode))}">↻ ${esc(rotLabel(mode))}</button></div>`;
  }
  /** Mini-Raum für eine Funktion (QLC+-ID): Szene direkt, Ablauf/Lied mit seinem ersten Schritt; sonst '' */
  function miniFor(qlcFid) {
    const f = st.show.functions.find((x) => x.qlcFid === qlcFid); if (!f) return '';
    const m = byId();
    const sc = f.type === 'scene' ? f : f.type === 'chaser' ? m.get(f.steps?.[0]?.scene) : null;
    return sc ? miniRoom(sc.values, t('Vorschau „{name}“', { name: f.name })) : '';
  }

  // ---------------------------------------------------------------- Schleife: Füllstand der Rahmen, Leuchten im Raumbild, Blind
  let raf = 0;
  function frame() {
    raf = 0;
    const now = performance.now();
    for (const [sel, fd] of fades) {
      const p = Math.min(1, (now - fd.start) / fd.ms), done = p >= 1;
      for (const el of document.querySelectorAll(sel)) {
        let ring = el.querySelector(':scope > i.sffade');
        if (done) { ring?.remove(); el.classList.remove('sf-fading'); continue; }
        if (!ring) { ring = document.createElement('i'); ring.className = 'sffade'; el.append(ring); }
        el.classList.add('sf-fading');
        ring.style.setProperty('--fp', String(fd.dir === 'out' ? 1 - p : p));
        ring.classList.toggle('out', fd.dir === 'out');
      }
      if (done) fades.delete(sel);
    }
    if (glows.size) { const s = ctx.getStage?.(); if (s) s.dirty = true; }
    if (fades.size || glows.size) raf = requestAnimationFrame(frame);
  }
  wake = () => { if (!raf) raf = requestAnimationFrame(frame); renderBandsSoon(); };
  let bandTimer = null;
  const renderBandsSoon = () => { if (!bandTimer) bandTimer = setTimeout(() => { bandTimer = null; renderBands(); pads(); }, 30); };
  setInterval(renderBands, 500);   // Blind-Quellen hängen an der Sichtbarkeit (Bereich/Schublade gewechselt)

  function refresh() { ctlCache = null; probCache = null; renderBands(); pads(); }
  return {
    marks, lampDeco, noteFade, miniFor, miniRoom,
    /** nach updatePads/Übersteuerung: Kacheln und Bänder nachführen */
    update: refresh,
    controllers, problems,
  };
}
export { visible as isShown };
