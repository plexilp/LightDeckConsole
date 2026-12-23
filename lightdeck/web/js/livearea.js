// LightDeck Console – Bereich „Live“: Hinweise (Diagnose), was gerade läuft, Lampenliste mit Farbe und Helligkeit.
// Neue Datei für LightDeck Console (Apache-2.0). Die Lichtberechnung kommt aus dem DMX Simulator (sim/fixtures.js).
import { evaluate, ROLE_LABELS } from '../sim/fixtures.js';
import { activeFaders, lampSources } from './lampsources.js';
import { t, tn } from './i18n.js';
import { capIndex } from './caps.js';
import { infoTip } from './pagekit.js';
import { uiConfirm } from './uidialog.js';

/** Funktionsarten von QLC+ in Alltagssprache */
export const TYPE_NAMES = { Scene: t('Szene'), Chaser: t('Lauflicht (Chaser)'), Sequence: t('Sequenz'), EFX: t('Bewegungseffekt (EFX)'), Collection: t('Kollektion'),
  RGBMatrix: t('RGB-Matrix'), Show: t('Show'), Audio: t('Audio'), Video: t('Video'), Script: t('Skript') };

/** Überschneidende Adressen (gleiches Universe, Kanalbereiche überlappen) */
export function addressConflicts(fixtures) {
  const out = [];
  const byU = new Map();
  for (const f of fixtures) { if (!byU.has(f.universe)) byU.set(f.universe, []); byU.get(f.universe).push(f); }
  for (const list of byU.values()) {
    list.sort((a, b) => a.address - b.address);
    for (let i = 1; i < list.length; i++) {
      const p = list[i - 1], f = list[i];
      if (f.address < p.address + Math.max(1, p.channels.length)) out.push([p, f]);
    }
  }
  return out;
}

/** Hinweise zum Zustand der Ausgabe: [{ kind: 'ok'|'warn'|'bad', text }] */
export function diagnose({ fixtures, running, blackout, gm, store, io = null, overrides = 0 }) {
  const out = [];
  if (blackout) out.push({ kind: 'bad', text: t('Blackout ist an – alle Ausgänge sind dunkel.') });
  if (gm === 0) out.push({ kind: 'bad', text: t('Der Master steht auf 0 % – alles bleibt dunkel.') });
  else if (gm < 255) out.push({ kind: 'warn', text: t('Der Master steht auf {pct} %.', { pct: Math.round((gm / 255) * 100) }) });
  // Universes mit Lampen, aber ohne Ausgang: das Licht kommt nirgends an
  if (io) {
    const used = [...new Set(fixtures.map((f) => f.universe))];
    for (const u of used) {
      const uni = io.universes.find((x) => x.universe === u);
      if (uni && !uni.outputs.length) out.push({ kind: 'bad', text: uni.name
        ? t('Universe {u} („{name}“) hat keinen Ausgang – die Lampen bekommen nichts. Einrichten › DMX & Eingänge.', { u, name: uni.name })
        : t('Universe {u} hat keinen Ausgang – die Lampen bekommen nichts. Einrichten › DMX & Eingänge.', { u }) });
    }
  }
  const active = running.length;
  const lit = fixtures.some((f) => store.get(f.universe).subarray(f.address - 1, f.address - 1 + f.channels.length).some((v) => v > 0));
  if (active && !lit && !blackout && gm > 0) out.push({ kind: 'bad', text: t('Es läuft etwas, aber alle Lampen-Kanäle stehen auf 0 – Szene ohne Werte für diese Lampen?') });
  for (const [a, b] of addressConflicts(fixtures).slice(0, 5)) out.push({ kind: 'warn', text: t('Adresskonflikt in Universe {u}: „{a}“ ({aa}) und „{b}“ ({ba}) überschneiden sich.', { u: a.universe, a: a.name, aa: a.address, b: b.name, ba: b.address }) });
  if (overrides) out.push({ kind: 'warn', text: tn(overrides, 'Eine Übersteuerung ist aktiv – betroffene Lampen folgen nicht den Szenen (unten „Freigeben“).', '{n} Übersteuerungen sind aktiv – betroffene Lampen folgen nicht den Szenen (unten „Freigeben“).') });
  if (!fixtures.length) out.push({ kind: 'warn', text: t('Im Projekt sind noch keine Lampen.') });
  if (!out.length) out.push({ kind: 'ok', text: active ? t('Alles in Ordnung – die Ausgabe läuft.') : t('Alles in Ordnung. Gerade läuft nichts.') });
  return out;
}

/**
 * @param {{api, st, $, esc, banner, askLogin, canOperate}} ctx
 */
export function mountLive(ctx) {
  const { api, st, $, esc, banner, askLogin, canOperate } = ctx;
  let timer = null, engTimer = null;
  { /* ⓘ-Hinweise an den Überschriften (Redesign R5) */
    const tip = (h, text, topic) => { if (h && !h.querySelector('.itip')) h.insertAdjacentHTML('beforeend', ' ' + infoTip(text, topic)); };
    const hs = [...document.querySelectorAll('#areaLive .liveside > section > h3')];
    tip(hs.find((h) => h.closest('section').querySelector('#diag')), t('Das Pult prüft laufend, warum etwas dunkel bleiben könnte: Blackout, Master auf 0, kein Ausgang, Adresskonflikte …'), 'Live');
    tip(hs.find((h) => h.closest('section').querySelector('#runningList')), t('Alle Szenen, Abläufe und Effekte, die gerade laufen – einzeln stoppen mit „Stopp“.'), 'Live');
    tip(document.querySelector('#areaLive .lamps > h3'), t('So viel bekommt jede Lampe gerade von QLC+ – Farbe und Helligkeit oder alle Kanäle. Lampe antippen zeigt, woher die Werte kommen.'), 'Live');
  }
  // das Mischpult der QLC+-Oberfläche meldet sich nicht von selbst – solange Live offen ist, den Stand nachfragen
  async function pollEngine() {
    try { const e = await api.call('engine.get'); st.overrides = new Set(e.overrides || []); st.levels = e.levels || {}; } catch { /* Verbindung */ }
  }
  let lastRun = '', lastDiag = '', lastOv = '';
  let mode = localStorage.getItem('ldc.lampMode') === 'dmx' ? 'dmx' : 'color';
  let io = null;
  const loadIo = () => (api.can('technician') ? api.call('io.get').then((r) => { io = r; }).catch(() => { io = null; }) : Promise.resolve());
  api.on('io.changed', loadIo);

  function renderGroups() {
    const sel = $('#lampGroup');
    const cur = sel.value;
    sel.innerHTML = `<option value="">${t('alle')}</option>` + (st.show.groups || []).map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
  }

  // DMX-Ansicht (wie „DMX-Ansicht“ in QLC+): je Lampe alle Kanäle mit dem Wert, den QLC+ gerade ausgibt
  const ROLE_COLOR = { red: '#e33', green: '#2c4', blue: '#36f', white: '#ddd', amber: '#f90', uv: '#a3f', lime: '#ad3', cyan: '#2cd', magenta: '#d3c', yellow: '#ec2' };
  const ROLE_ICON = { dimmer: '☀', pan: '↔', panFine: '↔', tilt: '↕', tiltFine: '↕', ptSpeed: '⏱', strobe: '⚡', colorWheel: '◐', gobo: '✲', prism: '◇', zoom: '◎', focus: '◉', cct: '🌡' };
  function renderDmx(fixtures) {
    const list = $('#lampList'); list.classList.add('dmxview');
    list.innerHTML = fixtures.map((f) => {
      const buf = st.store.get(f.universe);
      const chans = f.channels.map((c, i) => {
        const v = buf[f.address - 1 + i] ?? 0;
        const name = (ROLE_LABELS[c.role] || c.role) + (c.head ? ' ' + c.head : '');
        const col = ROLE_COLOR[c.role];
        return `<span class="ch" title="${t('{name} · Adresse {address}', { name: esc(name), address: f.address + i })}"><i style="${col ? `background:${col};opacity:${0.25 + (v / 255) * 0.75}` : ''}">${col ? '' : (ROLE_ICON[c.role] || '·')}</i><small>${v}</small></span>`;
      }).join('');
      return `<div class="dmxfx"><b>${esc(f.name)} <small class="muted">U${f.universe}·${f.address}</small></b><div class="chs">${chans}</div></div>`;
    }).join('') || `<p class="muted">${t('Keine Lampen.')}</p>`;
  }

  // ---- Fehlersuche: was bekommt Signal, welche Fader stehen nicht auf Grundstellung, alles auf einmal zurücksetzen
  let lastTs = '';
  /** Fader, die nicht in Grundstellung sind: Helligkeits-Fader (Lampen/Gruppen), Wiedergabe-Fader (Szene < 100 %), Master, Blackout */
  function changedFaders(faders) {
    const out = [];
    if (st.blackout) out.push({ kind: 'blackout', text: t('Blackout ist an'), btn: t('Aus') });
    if (st.gm < 255) out.push({ kind: 'master', text: t('Master {pct} %', { pct: Math.round(st.gm / 2.55) }), btn: '↺ 100 %' });
    const named = new Set(faders.map((fa) => fa.key));
    for (const fa of faders) out.push({ kind: 'level', key: fa.key, text: t('Helligkeits-Fader „{name}“ {pct} %', { name: fa.name, pct: fa.pct }), btn: '↺ 0' });
    for (const [k, v] of Object.entries(st.levels || {})) if (v > 0 && !named.has(k)) out.push({ kind: 'level', key: k, text: t('Helligkeits-Fader ({key}) {pct} %', { key: k, pct: Math.round(v / 2.55) }), btn: '↺ 0' });
    for (const f of st.fnList || []) {
      const i = st.intensity?.[f.id] ?? 1;
      if (i < 0.995) out.push({ kind: 'intensity', id: f.id, text: t('Wiedergabe-Fader „{name}“ {pct} %', { name: f.name, pct: Math.round(i * 100) }), btn: '↺ 100 %' });
    }
    return out;
  }
  function renderTrouble(running, faders) {
    const sig = st.show.fixtures.filter((f) => st.store.get(f.universe).subarray(f.address - 1, f.address - 1 + f.channels.length).some((v) => v > 0));
    // leuchten: berechnete Helligkeit (wie in der Lampenliste) – Signal allein kann auch eine Grundstellung sein (z. B. Pan in der Mitte)
    const now = performance.now() / 1000;
    const lit = st.blackout ? 0 : sig.filter((f) => Math.max(0, ...evaluate(f, st.store.get(f.universe), now).heads.map((h) => h.intensity)) > 0.01).length;
    const ch = changedFaders(faders), ov = st.overrides?.size || 0;
    const sum = t('<b>{lit}</b> von {total} Lampen leuchten', { lit, total: st.show.fixtures.length })
      + (sig.length > lit ? ` <small class="muted">${t('({n} bekommen ein Signal)', { n: sig.length })}</small>` : '')
      + ' · ' + t('<b>{n}</b> läuft', { n: running.length }) + ' · ' + t('<b>{n}</b> übersteuert', { n: ov }) + ' · ' + t('<b>{n}</b> Fader/Regler verstellt', { n: ch.length });
    const html = sum + '|' + ch.map((c) => `<li><span>${esc(c.text)}</span><button data-ts="${c.kind}" data-k="${esc(c.key ?? c.id ?? '')}">${c.btn}</button></li>`).join('');
    if (html === lastTs) return;
    lastTs = html;
    $('#tsSum').innerHTML = sum;
    $('#tsFaders').innerHTML = html.slice(sum.length + 1);
    $('#tsFaders').hidden = !ch.length;
  }
  async function resetOne(kind, k) {
    if (kind === 'blackout') await api.call('engine.blackout.set', { on: false });
    if (kind === 'master') await api.call('engine.grandMaster.set', { value: 255 });
    if (kind === 'level') await api.call('engine.level.set', { key: k, value: 0, fixtures: [] });
    if (kind === 'intensity') await api.call('function.intensity.set', { id: Number(k), value: 1 });
  }
  $('#tsFaders').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-ts]'); if (!b) return;
    if (!canOperate()) { askLogin(); return; }
    try { await resetOne(b.dataset.ts, b.dataset.k); } catch (err) { banner(err.message, 'bad'); }
  });
  $('#tsReset').addEventListener('click', async () => {
    if (!canOperate()) { askLogin(); return; }
    if (!(await uiConfirm(t('Alles zurücksetzen?\n\n• alle Szenen, Abläufe und Effekte aus\n• alle Übersteuerungen und das Mischpult freigeben\n• alle Fader zurück (Helligkeits-Fader 0, Wiedergabe-Fader 100 %)\n• Master 100 %, Blackout aus'), { danger: true, ok: t('Zurücksetzen') }))) return;
    try {
      const ch = changedFaders(activeFaders(st)).filter((c) => c.kind === 'intensity');
      await Promise.all([api.call('function.stopAll'), api.call('engine.releaseAll')]);
      await Promise.all([...ch.map((c) => resetOne('intensity', c.id)), resetOne('master'), resetOne('blackout')]);
      banner(t('Alles zurückgesetzt – keine Lampe bekommt mehr Signal von LightDeck.')); setTimeout(() => banner(''), 4000);
    } catch (err) { banner(t('Zurücksetzen: {error}', { error: err.message }), 'bad'); }
  });
  $('#lampSignal').checked = localStorage.getItem('ldc.lampSignal') === '1';
  $('#lampSignal').addEventListener('change', (e) => { localStorage.setItem('ldc.lampSignal', e.target.checked ? '1' : '0'); render(); });

  function render() {
    const running = (st.fnList || []).filter((f) => st.running[f.id]);
    const diagHtml = diagnose({ fixtures: st.show.fixtures, running, blackout: st.blackout, gm: st.gm, store: st.store, io, overrides: st.overrides?.size || 0 })
      .map((d) => `<li class="${d.kind}">${esc(d.text)}</li>`).join('');
    if (diagHtml !== lastDiag) { $('#diag').innerHTML = diagHtml; lastDiag = diagHtml; }
    // Übersteuerungen mit Namen und „Freigeben“
    const ovKeys = [...(st.overrides || [])].sort();
    const ovName = (k) => {
      if (k === 'dmxtest') return t('Mischpult (Kanaltest)');
      if (k === 'qlc-simpledesk') return t('Mischpult der QLC+-Oberfläche (Simple Desk)');
      if (k === 'palette-preview') return t('Paletten-Vorschau');
      if (k.startsWith('identify-')) return t('Lampe blinkt: {name}', { name: st.show.fixtures.find((f) => String(f.qlcId) === k.slice(9))?.name || k.slice(9) });
      if (k.startsWith('quick-')) { const gid = k.slice(6); return t('Schnellzugriff: {name}', { name: gid === 'all' ? t('Alle Lampen') : ((st.show.groups || []).find((g) => g.id === gid)?.name || gid) }); }
      return k;
    };
    const faders = activeFaders(st);
    const ovHtml = ovKeys.map((k) => `<li><span>${esc(ovName(k))}</span><button data-release="${esc(k)}">${t('Freigeben')}</button></li>`).join('')
      + faders.map((fa) => `<li><span>${t('Fader: {name}', { name: esc(fa.name) })} <small class="muted">${fa.pct} %</small></span><button data-level="${esc(fa.key)}">${t('Freigeben')}</button></li>`).join('');
    if (ovHtml !== lastOv) { $('#ovList').innerHTML = ovHtml; $('#ovSection').hidden = !ovHtml; lastOv = ovHtml; }
    const src = lampSources(st, faders);
    const runHtml = running.length
      ? running.map((f) => `<li><span>${esc(f.name)} <small class="muted">${esc(TYPE_NAMES[f.type] || f.type)}</small></span><button data-stop="${f.id}">${t('Stopp')}</button></li>`).join('')
      : `<li class="muted"><span>${t('nichts')} – ${t('eine Szene im Bedienen antippen oder im Ablauf „Weiter“.')}</span></li>`;
    // nur bei Änderung neu zeichnen, sonst werden die Stopp-Knöpfe ständig ersetzt und Antippen geht ins Leere
    if (runHtml !== lastRun) { $('#runningList').innerHTML = runHtml; lastRun = runHtml; }
    renderTrouble(running, faders);
    const g = (st.show.groups || []).find((x) => x.id === $('#lampGroup').value);
    const sig = (f) => st.store.get(f.universe).subarray(f.address - 1, f.address - 1 + f.channels.length).some((v) => v > 0);
    const fixtures = (g ? st.show.fixtures.filter((f) => g.fixtures.includes(f.id)) : st.show.fixtures).filter((f) => !$('#lampSignal').checked || sig(f));
    const now = performance.now() / 1000;
    if (mode === 'dmx') { renderDmx(fixtures); return; }
    $('#lampList').classList.remove('dmxview');
    $('#lampList').innerHTML = fixtures.map((f) => {
      const s = evaluate(f, st.store.get(f.universe), now);
      const level = Math.max(0, ...s.heads.map((h) => h.intensity)) * (st.blackout ? 0 : 1);
      const h = s.heads.reduce((a, b) => (b.intensity > a.intensity ? b : a), s.heads[0] || { rgb: [0, 0, 0], intensity: 0 });
      const m = Math.max(1, ...h.rgb); // Farbe kann über 1 gehen (Weiß + Farbe)
      const rgb = h.rgb.map((c) => Math.round((c / m) * 255 * Math.min(1, 0.25 + level)));
      const sw = level > 0.01 ? `background: rgb(${rgb.join(',')}); box-shadow: 0 0 ${Math.round(4 + level * 12)}px rgba(${rgb.join(',')},.7)` : 'background: #11141b';
      const from = (src.get(f.id) || []).map((x) => x.text);
      const fr = ctx.frames?.lampDeco(f) || { cls: '', style: '', title: '', html: '' };   /* Zustands-Rahmen: Regler, Probleme */
      return `<div class="lamp${fr.cls}" role="button" tabindex="0" data-fid="${esc(f.id)}" style="${esc(fr.style)}" title="${esc(f.name + (fr.title ? ' – ' + fr.title : '') + (from.length ? ' – ' + from.join(', ') : ''))}"><span class="sw" style="${sw}"></span><b>${esc(f.name)}</b><small>U${f.universe}·${f.address} · ${level > 0.01 ? Math.round(level * 100) + ' %' : t('aus')}</small>${fr.html}${from.length ? `<small class="src">${esc(from.join(' · '))}</small>` : ''}</div>`;
    }).join('') || `<p class="muted">${t('Keine Lampen.')}</p>`;
  }

  $('#runningList').addEventListener('click', async (e) => {
    const id = e.target.closest('button[data-stop]')?.dataset.stop;
    if (id === undefined) return;
    if (!canOperate()) { askLogin(); return; }
    try { await api.call('function.stop', { id: Number(id) }); } catch (err) { banner(err.message, 'bad'); }
  });
  $('#ovList').addEventListener('click', async (e) => {
    const key = e.target.closest('button[data-release]')?.dataset.release, lv = e.target.closest('button[data-level]')?.dataset.level;
    if (key === undefined && lv === undefined) return;
    if (!canOperate()) { askLogin(); return; }
    try {
      if (lv !== undefined) await api.call('engine.level.set', { key: lv, value: 0, fixtures: [] });
      else await api.call('engine.override.clear', { key });
    } catch (err) { banner(err.message, 'bad'); }
  });
  $('#ovAll').addEventListener('click', () => ctx.releaseAll());
  $('#lampGroup').addEventListener('change', render);
  // ---- Lampe antippen: was gerade wirkt, alle Kanäle mit Wert, blinken, nur diese Lampe freigeben
  const dlg = document.createElement('dialog'); dlg.id = 'dlgLamp'; dlg.className = 'lampdlg';
  document.body.appendChild(dlg);
  let lampId = null, lampTimer = null;
  function renderLamp() {
    const f = st.show.fixtures.find((x) => x.id === lampId); if (!f) { dlg.close(); return; }
    const buf = st.store.get(f.universe), from = (lampSources(st).get(f.id) || []).map((x) => x.text);
    const sd = st.overrides?.has('qlc-simpledesk'), dt = st.overrides?.has('dmxtest');
    const chans = f.channels.map((c, i) => `<tr><td>${f.address + i}</td><td>${esc((ROLE_LABELS[c.role] || c.role || t('Kanal')) + (c.head ? ' ' + c.head : ''))}</td><td class="v">${buf[f.address - 1 + i] ?? 0}${c.caps && capIndex(c.caps, buf[f.address - 1 + i] ?? 0) >= 0 ? ` <small class="muted">${esc(c.caps[capIndex(c.caps, buf[f.address - 1 + i] ?? 0)].name)}</small>` : ''}</td></tr>`).join('');
    const body = dlg.querySelector('.lampbody');
    const html = `<p class="muted small">${t('U{u} · Adresse {address} · {n} Kanäle', { u: f.universe, address: f.address, n: f.channels.length })}</p>
      <b>${t('Wirkt gerade')}</b><ul class="lampsrc">${from.map((x) => `<li>${esc(x)}</li>`).join('') || `<li class="muted">${t('nichts – die Lampe ist frei')}</li>`}
        ${sd ? `<li class="muted small">${t('Mischpult der QLC+-Oberfläche ist aktiv (evtl. auch auf dieser Lampe)')}</li>` : ''}${dt ? `<li class="muted small">${t('Kanaltest (Mischpult) ist aktiv')}</li>` : ''}</ul>
      <table class="lampch"><thead><tr><th>DMX</th><th>${t('Kanal')}</th><th>${t('Wert')}</th></tr></thead><tbody>${chans}</tbody></table>`;
    if (body.dataset.html !== html) { body.innerHTML = html; body.dataset.html = html; }
  }
  function openLamp(id) {
    const f = st.show.fixtures.find((x) => x.id === id); if (!f) return;
    lampId = id;
    dlg.innerHTML = `<h2>${esc(f.name)}</h2><div class="lampbody"></div>
      <div class="row end"><button type="button" data-lident>${t('💡 Blinken')}</button><button type="button" data-lrel class="primary">${t('Nur diese Lampe freigeben')}</button><button type="button" data-lclose>${t('Schließen')}</button></div>`;
    renderLamp(); dlg.showModal();
    clearInterval(lampTimer); lampTimer = setInterval(() => { if (dlg.open) renderLamp(); else clearInterval(lampTimer); }, 500);
  }
  $('#lampList').addEventListener('click', (e) => { const l = e.target.closest('.lamp[data-fid]'); if (l) openLamp(l.dataset.fid); });
  $('#lampList').addEventListener('keydown', (e) => { const l = e.target.closest('.lamp[data-fid]'); if (l && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openLamp(l.dataset.fid); } });
  dlg.addEventListener('click', async (e) => {
    const f = st.show.fixtures.find((x) => x.id === lampId);
    if (e.target.closest('[data-lclose]') || e.target === dlg) { dlg.close(); return; }
    if (!f) return;
    if (e.target.closest('[data-lident]')) { try { await api.call('fixture.identify', { id: f.qlcId }); } catch (err) { banner(err.message, 'bad'); } }
    if (e.target.closest('[data-lrel]')) {
      if (!canOperate()) { askLogin(); return; }
      try { await api.call('engine.releaseFixture', { fixture: f.qlcId }); banner(t('„{name}“ freigegeben – es gelten wieder die Szenen.', { name: f.name })); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
    }
  });
  $('#lampMode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]'); if (!b) return;
    mode = b.dataset.mode; localStorage.setItem('ldc.lampMode', mode);
    for (const x of $('#lampMode').querySelectorAll('button')) x.classList.toggle('on', x === b);
    render();
  });
  for (const x of $('#lampMode').querySelectorAll('button')) x.classList.toggle('on', x.dataset.mode === mode);

  return {
    refresh() { renderGroups(); render(); },
    show(on) {
      clearInterval(timer); clearInterval(engTimer);
      if (on) engTimer = setInterval(pollEngine, 3000);
      if (on) { renderGroups(); render(); loadIo().then(render); timer = setInterval(render, 250); }
    },
  };
}
