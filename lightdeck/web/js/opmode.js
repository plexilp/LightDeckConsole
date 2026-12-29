// LightDeck Console – Bediener-Modus „Nur das Nötigste“ (Ideen-Sammlung 3, Nr. 4; Notion „Paket 3“).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Freigaben stehen im Projekt (project.extra „operatorMode“ = { enabled, functions: [QLC+-IDs] }), einstellbar ab Techniker in
// ⚙ Einstellungen › Projekt › „🙋 Bediener-Modus“. Ist er an, zeigt jedes Gerät mit der Rolle Bediener statt der ganzen Oberfläche
// eine einfache Ansicht: große Kacheln der freigegebenen Stimmungen, je freigegebenem Ablauf Jetzt/Als Nächstes mit ◀ Zurück /
// Weiter ▶, unten Blackout, „Alles aus“ (gedrückt halten) und 🆘 Notfall, oben Verbindung und Ergebnis des Gesundheits-Checks.
// Ein Gerät lässt sich auch fest auf diese Ansicht stellen (⚙ › Dieses Gerät, localStorage „ldc.opmode“), verlassen ab Techniker.
// Der Server lässt Bedienern im Bediener-Modus ohnehin nur die Freigaben zu (lightdeck/server/ldcapi_operator.cpp).
import { t, tn, tServer } from './i18n.js';
import { summarize } from './core/healthcheck.js';
import { byName } from './fnselect.js';

const DEVICE = 'ldc.opmode';
const CUE_TYPES = new Set(['Chaser', 'Sequence']);
const TYPE_ICON = { Scene: '🎨', Chaser: '📋', Sequence: '📋', EFX: '🌀', RGBMatrix: '🌈', Collection: '🗂', Show: '🎬', Audio: '🔊', Video: '🎞', Script: '📜' };

/** Freigaben aus dem Projekt lesen (fehlerfest) */
export function normalizeOpMode(v) {
  const o = v && typeof v === 'object' ? v : {};
  const ids = Array.isArray(o.functions) ? [...new Set(o.functions.filter((x) => Number.isInteger(x) && x >= 0))] : [];
  return { enabled: !!o.enabled, functions: ids };
}

/**
 * @param {{api, st, $, esc, banner, askLogin, canOperate, canSetup}} ctx
 * @param {{ready, toggleBlackout: () => void, stopAll: () => void, holdToConfirm: (btn, action, hint) => void, openSos: () => void, sosVisible: () => boolean}} o
 */
export function mountOpMode(ctx, o) {
  const { api, st, $, esc, banner } = ctx;
  let mode = { enabled: false, functions: [] };
  const cues = new Map();   // Ablauf-ID → cue.get (Schritte, läuft, Schritt)
  let active = false;

  const view = document.createElement('div');
  view.id = 'opView'; view.className = 'opview'; view.hidden = true;
  view.setAttribute('role', 'region'); view.setAttribute('aria-label', t('Bediener-Modus'));
  view.innerHTML = `<div class="ophead"><span class="dot" data-opdot></span><b class="optitle">${esc(t('Bedienen'))}</b>
      <span class="grow"></span><button type="button" class="opready" data-opready></button><button type="button" class="opuser" data-opuser></button>
      <button type="button" class="opexit" data-opexit hidden>✕ <span class="lbl">${esc(t('Bediener-Modus verlassen'))}</span></button></div>
    <div class="opbody" data-opbody></div>
    <div class="opbar"><button type="button" class="opbig blackout" data-opbo>${esc(t('Blackout'))}</button>
      <button type="button" class="opbig stop" data-opstop title="${esc(t('Gedrückt halten: alles aus'))}">■ ${esc(t('Alles aus'))}</button>
      <button type="button" class="opbig sos" data-opsos hidden>🆘 ${esc(t('Notfall'))}</button></div>`;
  document.body.append(view);
  o.holdToConfirm(view.querySelector('[data-opstop]'), () => o.stopAll(), t('Zum Ausschalten „Alles aus“ gedrückt halten, bis der Balken voll ist.'));

  const device = () => localStorage.getItem(DEVICE) === '1';
  const fnOf = (id) => (st.fnList || []).find((f) => f.id === id);
  const released = () => mode.functions.map(fnOf).filter(Boolean);

  function shouldShow() {
    if (!api.connected && !active) return false;
    return device() || (api.role === 'operator' && mode.enabled);
  }
  async function loadMode() {
    try { mode = normalizeOpMode((await api.call('project.extra.get', { key: 'operatorMode' })).value); } catch { /* alter Stand bleibt */ }
    await loadCues();
    apply();
  }
  async function loadCues() {
    const ids = released().filter((f) => CUE_TYPES.has(f.type)).map((f) => f.id);
    for (const id of [...cues.keys()]) if (!ids.includes(id)) cues.delete(id);
    await Promise.all(ids.map((id) => api.call('cue.get', { id }).then((c) => cues.set(id, c)).catch(() => {})));
  }

  // ---------------------------------------------------------------- Ansicht
  const stepLabel = (c, i) => { const s = c?.steps?.[i]; if (!s) return ''; const title = String(s.note || '').split('\n')[0].trim(); return `${i + 1}. ${title || s.name || ''}`; };
  const stepNote = (c, i) => String(c?.steps?.[i]?.note || '').split('\n').slice(1).join(' ').trim();
  function cueCard(f) {
    const c = cues.get(f.id);
    const run = !!c?.running, step = run ? c.step : -1, next = run ? step + 1 : 0;
    const cur = run ? stepLabel(c, step) : t('noch nicht gestartet');
    const nxt = c?.steps?.[next] ? stepLabel(c, next) : (run ? t('Ende des Ablaufs') : '–');
    const note = run ? stepNote(c, step) : '';
    return `<section class="opcue ${run ? 'on' : ''}" data-opcue="${f.id}"><div class="opcuehead"><span aria-hidden="true">📋</span><b translate="no">${esc(f.name)}</b>
        ${c ? `<small class="muted">${esc(tn(c.count || 0, '1 Schritt', '{n} Schritte'))}</small>` : ''}</div>
      <div class="opnow"><span class="lbl">${esc(t('Jetzt'))}</span><b translate="no">${esc(cur)}</b>${note ? `<span class="opnote" translate="no">${esc(note)}</span>` : ''}</div>
      <div class="opnext"><span class="lbl">${esc(t('Als Nächstes'))}</span><span translate="no">${esc(nxt)}</span></div>
      <div class="opcuectl"><button type="button" data-opcueact="back" ${run ? '' : 'disabled'} aria-label="${esc(t('Zurück'))}">◀ <span class="lbl">${esc(t('Zurück'))}</span></button>
        <button type="button" class="go" data-opcueact="go">${esc(run ? t('Weiter ▶') : t('Start ▶'))}</button>
        <button type="button" data-opcueact="stop" ${run ? '' : 'disabled'} aria-label="${esc(t('Stopp'))}">■</button></div></section>`;
  }
  function tile(f) {
    const on = !!st.running?.[f.id];
    return `<button type="button" class="optile ${on ? 'on' : ''}" data-opfn="${f.id}" aria-pressed="${on}"><span class="opico" aria-hidden="true">${TYPE_ICON[f.type] || '💡'}</span>
      <b translate="no">${esc(f.name)}</b><small>${esc(on ? t('an – antippen zum Ausschalten') : t('aus'))}</small></button>`;
  }
  let bodySig = '';
  function render() {
    if (!active) return;
    const list = released();
    const cueFns = list.filter((f) => CUE_TYPES.has(f.type)), others = list.filter((f) => !CUE_TYPES.has(f.type));
    let html;
    if (!list.length) {
      html = `<div class="opempty"><b>${esc(t('Noch nichts freigegeben'))}</b><p class="muted">${esc(mode.enabled
        ? t('Ein Techniker wählt unter ⚙ Einstellungen › Projekt › Bediener-Modus, welche Stimmungen und Abläufe hier erscheinen.')
        : t('Der Bediener-Modus ist für dieses Projekt noch nicht eingerichtet (⚙ Einstellungen › Projekt › Bediener-Modus).'))}</p></div>`;
    } else {
      html = (cueFns.length ? `<div class="opcues">${cueFns.map(cueCard).join('')}</div>` : '')
        + (others.length ? `<div class="optiles">${others.map(tile).join('')}</div>` : '');
    }
    if (html !== bodySig) { bodySig = html; view.querySelector('[data-opbody]').innerHTML = html; }
    const conn = api.connected;
    view.querySelector('[data-opdot]').className = 'dot ' + (conn ? 'ok' : 'bad');
    view.querySelector('[data-opdot]').title = conn ? t('verbunden') : t('keine Verbindung');
    const bo = view.querySelector('[data-opbo]');
    bo.classList.toggle('on', !!st.blackout); bo.setAttribute('aria-pressed', String(!!st.blackout));
    view.querySelector('[data-opsos]').hidden = !o.sosVisible();
    const u = view.querySelector('[data-opuser]');
    const roleName = { operator: t('Bediener'), technician: t('Techniker'), admin: t('Admin') }[api.role];
    u.textContent = api.hello?.user && roleName ? `👤 ${roleName} · ${t('Abmelden')}` : `🔑 ${t('Anmelden')}`;
    view.querySelector('[data-opexit]').hidden = !device();
    renderReady();
  }
  function renderReady() {
    const b = view.querySelector('[data-opready]');
    const res = o.ready?.result;
    if (!res) { b.textContent = '✓ ' + t('Bereit?'); b.className = 'opready'; return; }
    const s = summarize(res);
    b.className = 'opready ' + (s.ready ? 'ok' : s.error ? 'bad' : 'warn');
    b.textContent = s.ready ? '✓ ' + t('Alles bereit') : '⚠ ' + [s.error ? tn(s.error, '1 Fehler', '{n} Fehler') : '', s.warn ? tn(s.warn, '1 Warnung', '{n} Warnungen') : ''].filter(Boolean).join(' · ');
  }

  function apply() {
    const want = shouldShow();
    if (want !== active) {
      active = want;
      document.body.classList.toggle('opmode', active);
      view.hidden = !active;
      bodySig = '';
      if (active) {
        loadCues().then(render); o.ready?.check?.();
      }
    }
    // eben angemeldet: eine noch offene Anmelde-Abfrage (von vor der Anmeldung) verdeckte sonst die Kacheln
    const lg = $('#dlgLogin'); if (active && lg?.open && api.can('operator') && !lg.querySelector('#lgPin')?.value) lg.close('cancel');
    render();
  }

  // ---------------------------------------------------------------- Bedienen
  async function call(method, params) {
    if (!ctx.canOperate()) { ctx.askLogin(); return null; }
    try { return await api.call(method, params); } catch (e) { banner(tServer(e.message), 'bad'); return null; }
  }
  view.addEventListener('click', async (e) => {
    const fn = e.target.closest('[data-opfn]');
    if (fn) {
      const id = Number(fn.dataset.opfn), on = !st.running?.[id];
      const r = await call(on ? 'function.start' : 'function.stop', { id });
      if (r) { st.running[id] = on; render(); }
      return;
    }
    const ca = e.target.closest('[data-opcueact]');
    if (ca && !ca.disabled) {
      const id = Number(ca.closest('[data-opcue]').dataset.opcue), act = ca.dataset.opcueact;
      ca.disabled = true; setTimeout(() => { ca.disabled = false; }, 350);   /* doppelter Tipp schaltet nicht zwei Schritte */
      const r = await call('cue.' + act, { id });
      const c = cues.get(id);
      if (r && c) { c.running = r.running; c.step = r.step; render(); }
      return;
    }
    if (e.target.closest('[data-opbo]')) { o.toggleBlackout(); setTimeout(render, 50); return; }
    if (e.target.closest('[data-opsos]')) { o.openSos(); return; }
    if (e.target.closest('[data-opready]')) { o.ready?.open?.(); return; }
    if (e.target.closest('[data-opuser]')) {
      if (api.can('operator') && api.hello?.user) { await api.logout(); return; }
      ctx.askLogin(); return;
    }
    if (e.target.closest('[data-opexit]')) { setDevice(false); }
  });
  // Präsentations-Fernbedienung/Tastatur: Weiter/Zurück im ersten freigegebenen Ablauf
  document.addEventListener('keydown', (e) => {
    if (!active || e.target.closest?.('input, textarea, select, dialog')) return;
    const first = released().find((f) => CUE_TYPES.has(f.type)); if (!first) return;
    const act = ['PageDown', 'ArrowRight', 'Enter'].includes(e.key) ? 'go' : ['PageUp', 'ArrowLeft'].includes(e.key) ? 'back' : '';
    if (!act) return;
    e.preventDefault(); e.stopImmediatePropagation();
    view.querySelector(`[data-opcue="${first.id}"] [data-opcueact="${act}"]`)?.click();
  }, true);

  function setDevice(on) {
    if (!on && device() && !ctx.canSetup()) { banner(t('Zum Verlassen des Bediener-Modus bitte als Techniker anmelden.'), 'bad', 4000); ctx.askLogin(); syncDeviceSwitch(); return; }
    localStorage.setItem(DEVICE, on ? '1' : '0');
    syncDeviceSwitch();
    apply();
  }
  const syncDeviceSwitch = () => { const c = $('#stOpDevice'); if (c) c.checked = device(); };
  $('#stOpDevice')?.addEventListener('change', (e) => setDevice(e.target.checked));
  syncDeviceSwitch();

  // ---------------------------------------------------------------- Einstellung „Bediener-Freigaben“ (⚙ › Projekt, ab Techniker)
  const GROUPS = () => [['scene', t('Stimmungen (Szenen)'), (f) => f.type === 'Scene'], ['cue', t('Abläufe'), (f) => CUE_TYPES.has(f.type)],
    ['other', t('Effekte und Weiteres'), (f) => f.type !== 'Scene' && !CUE_TYPES.has(f.type)]];
  function renderSettings() {
    const box = $('#stOpMode'); if (!box) return;
    if (!ctx.canSetup()) { box.innerHTML = ''; return; }
    const fns = (st.fnList || []).slice().sort((a, b) => byName(a.name, b.name));
    const sel = new Set(mode.functions);
    box.innerHTML = `<div class="strow"><span class="stlbl">${esc(t('Bediener-Modus an'))}<small class="muted">${esc(t('Bediener sehen dann nur große Knöpfe für die Freigaben, Blackout, Alles aus und Notfall – kein Einrichten.'))}</small></span>
        <label class="stctl tgl"><input type="checkbox" id="opmOn" role="switch" ${mode.enabled ? 'checked' : ''} aria-label="${esc(t('Bediener-Modus an'))}"></label></div>
      <p class="muted small">${esc(t('Auch der Server lässt Bedienern dann nur diese Funktionen und Abläufe zu. Techniker und Admins sehen weiter alles.'))} <span data-opmcount></span></p>
      ${GROUPS().map(([k, label, test]) => { const list = fns.filter(test); return list.length ? `<fieldset class="opmgrp"><legend>${esc(label)}</legend>${list.map((f) => `<label class="check opmfn"><input type="checkbox" data-opmfn="${f.id}" ${sel.has(f.id) ? 'checked' : ''}> <span translate="no">${esc(f.name)}</span></label>`).join('')}</fieldset>` : ''; }).join('')
        || `<p class="muted small">${esc(t('Noch keine Funktionen im Projekt.'))}</p>`}`;
    countLine();
  }
  const countLine = () => { const el = $('#stOpMode [data-opmcount]'); if (el) el.textContent = tn(mode.functions.length, '1 Freigabe.', '{n} Freigaben.'); };
  let saveChain = Promise.resolve();
  function saveMode() {
    const value = { enabled: mode.enabled, functions: mode.functions };
    saveChain = saveChain.then(() => api.call('project.extra.set', { key: 'operatorMode', value })).catch((e) => banner(tServer(e.message), 'bad'));
    return saveChain;
  }
  document.addEventListener('change', (e) => {
    if (e.target.id === 'opmOn') { mode.enabled = e.target.checked; saveMode(); apply(); return; }
    const id = e.target.dataset?.opmfn; if (id === undefined) return;
    const n = Number(id);
    mode.functions = e.target.checked ? [...new Set([...mode.functions, n])] : mode.functions.filter((x) => x !== n);
    countLine(); saveMode(); loadCues().then(render);
  });

  // ---------------------------------------------------------------- Ereignisse
  api.on('open', () => loadMode());
  api.on('close', () => apply());
  api.on('hello', () => setTimeout(apply, 0));
  api.on('project.extra', (d) => { if (!d?.key || d.key === 'operatorMode') loadMode(); });
  api.on('function.list', () => setTimeout(() => loadCues().then(render), 300));
  api.on('function.state', (d) => { const c = cues.get(d.id); if (c) { c.running = d.running; if (!d.running) c.step = -1; } render(); });
  api.on('engine.state', () => render());
  api.on('cue.state', (d) => { const c = cues.get(d.id); if (c) { c.running = d.running; c.step = d.step; c.paused = !!d.paused; render(); } });
  api.on('function.changed', (d) => { if (cues.has(d?.id)) api.call('cue.get', { id: d.id }).then((c) => { cues.set(d.id, c); render(); }).catch(() => {}); });
  addEventListener('ldc:ready', () => renderReady());
  setInterval(() => { if (active) render(); }, 1000);

  return {
    apply, renderSettings,
    get active() { return active; },
    get mode() { return mode; },
  };
}
