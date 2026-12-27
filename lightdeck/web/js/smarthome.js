// LightDeck Console – Smart-Home-Lampen (Philips Hue, Stufe H1, lightdeck/docs/KONZEPT-SMARTHOME.md). Neue Datei (Apache-2.0).
// - Knopf „⏹ Hue freigeben“ oben im Kopf: immer sichtbar, solange LightDeck die Hue-Lampen übernommen hat (Stream läuft).
//   Antippen gibt sie sofort frei (smarthome.release). Vor dem Schließen der Seite fragt der Browser nach (beforeunload) –
//   der Stream läuft auf dem Server weiter, auch wenn die Seite zu ist.
// - Einrichten › Smart Home: Bridge suchen/eingeben, koppeln (Link-Knopf), Entertainment-Bereich wählen, „Als Lampen anlegen“,
//   Zustand, „Alle kurz blinken“. Schlüssel bleiben auf dem Server (kommen nie hier an).
// API: smarthome.status/discover/pair/forget/areas/area.set/lamps.create/release/resume/blink, Ereignis smarthome.state.
import { t, tServer } from './i18n.js';
import { infoTip } from './pagekit.js';
import { uiConfirm } from './uidialog.js';

/** nach „Entkoppeln“: LightDeck löscht nur seine Kopie – auf der Bridge bleibt der Schlüssel gültig */
const FORGET_HINT = () => t('Kopplung gelöscht. Auf der Bridge bleibt der Schlüssel von LightDeck aber gültig: in der Hue-App unter Einstellungen › Apps („lightdeck_console“) entfernen.');

const MODES = () => [['auto', t('Automatisch: Typ erkennen (Gradient-Leiste, E27-Birne …)')], ['Farbe + Weiß', t('Farbe + Weiß (Helligkeit, Rot, Grün, Blau, Farbtemperatur)')],
  ['nur Weiß', t('nur Weiß (Helligkeit, Farbtemperatur)')], ['nur Helligkeit', t('nur Helligkeit')]];

/** Modus eines Smart-Home-Geräts lesbar („7 Abschnitte“ der Gradient-Leiste in der Sprache der Oberfläche) */
const modeText = (m) => { const k = /^(\d+) Abschnitte$/.exec(m || ''); return k ? t('{n} Abschnitte', { n: Number(k[1]) }) : t(m); };

/** erkannter Typ eines Hue-Kanals (Typ-Erkennung des Plugins) als kurzer Text */
const KIND_TEXT = () => ({ gradient: t('Gradient-Leiste'), color: t('Farbe'), ct: t('nur Weiß'), dim: t('nur Helligkeit') });
const SHAPE_TEXT = () => ({ bulb: t('Birne'), strip: t('Leiste'), gradient: t('Gradient-Leiste'), spot: t('Spot'), table: t('Tischlampe'), bar: t('Play-Leiste') });
/** Kanäle eines Bereichs: Abschnitte eines Geräts (Gradient) zusammengefasst – [{ name, text }] */
export function areaLamps(channels) {
  const out = [], byDev = new Map();
  for (const c of channels || []) {
    if (c.kind === 'gradient' && Number.isInteger(c.device)) {
      if (!byDev.has(c.device)) { const e = { name: c.base || c.name, text: '', n: 0, model: c.model }; byDev.set(c.device, e); out.push(e); }
      byDev.get(c.device).n++;
      continue;
    }
    const kind = KIND_TEXT()[c.kind], shape = SHAPE_TEXT()[c.shape];
    out.push({ name: c.name, text: [c.family === 'hue-e27-color' ? t('E27 Farbe') : c.family === 'hue-e27-ct' ? t('E27 Weiß') : shape, c.family ? '' : kind, c.model].filter(Boolean).join(' · ') });
  }
  for (const e of byDev.values()) e.text = [t('Gradient-Leiste, {n} Abschnitte', { n: e.n }), e.model].filter(Boolean).join(' · ');
  return out;
}

/** Fehler-/Zustandscodes des Plugins → Text */
function errorText(code, detail) {
  const m = {
    nodtls: t('Auf diesem Gerät fehlt die Verschlüsselung für den Hue-Stream (Qt mit OpenSSL). Bitte LightDeck aktualisieren.'),
    notready: t('Erst mit der Bridge koppeln und einen Entertainment-Bereich wählen.'),
    cert: t('Die Bridge meldet sich mit einem anderen Zertifikat als beim Koppeln. Ist das wirklich deine Bridge? Sonst neu koppeln.'),
    unreachable: t('Bridge nicht erreichbar – IP-Adresse und Netzwerk prüfen.'),
    auth: t('Die Bridge kennt LightDeck nicht mehr – bitte neu koppeln.'),
    start: t('Die Bridge hat den Stream abgelehnt (läuft schon ein anderer, z. B. Hue Sync?).'),
    dtls: t('Verschlüsselte Verbindung zur Bridge kam nicht zustande.'),
    lost: t('Verbindung zur Bridge unterbrochen – LightDeck versucht es gleich wieder.'),
    areas: t('Entertainment-Bereiche konnten nicht gelesen werden.'),
    address: t('Bitte die IP-Adresse der Bridge im lokalen Netz angeben (z. B. 192.168.178.20)'),
    link: t('Der Knopf auf der Bridge wurde nicht gedrückt. Knopf drücken und innerhalb von 30 Sekunden noch einmal „Koppeln“ tippen.'),
    error: t('Die Bridge hat die Kopplung abgelehnt.'),
  };
  const s = m[code] || (code ? t('Fehler: {code}', { code }) : '');
  return detail && code !== 'link' ? `${s} (${detail})` : s;
}

/** Hinweis zum Gerät (volle Fassung von smarthome.status): Windows ohne Visual-C++-Laufzeit → kein OpenSSL, kein Hue-Stream */
export function platformHint(st) {
  return st?.hint === 'vcruntime' ? t('Für Philips Hue fehlt unter Windows die Visual-C++-Laufzeit – Installer erneut ausführen und „Smart Home (Philips Hue)“ ankreuzen.') : '';
}

/**
 * Zustand von Smart Home für Kopf-Chip, Seite Einrichten › Smart Home und Lampen-Liste (Kurzfassung von smarthome.status genügt).
 * @returns {{key: 'none'|'off'|'ready'|'on'|'hold'|'error', icon: string, label: string, text: string}}
 *   none = nicht eingerichtet (nichts zeigen), off = von Hand ausgeschaltet, ready = bereit (Hue-App steuert), on = LightDeck steuert
 *   (Stream läuft oder startet), hold = freigegeben bis „Wieder übernehmen“, error = Fehler/Bridge nicht erreichbar
 */
export function smartState(st, now = Date.now(), got = now) {
  const h = st?.backends?.find((b) => b.id === 'hue');
  if (!st?.available || !h?.paired) return { key: 'none', icon: '', label: '', text: '' };
  if (st.enabled === false) return { key: 'off', icon: '⏻', label: t('Smart Home aus'), text: t('Smart Home ist ausgeschaltet – LightDeck sendet nichts an die Hue-Lampen, die Hue-App steuert sie.') };
  if (h.state === 'failed') return { key: 'error', icon: '⚠', label: t('Fehler'), text: t('Fehler: Bridge nicht erreichbar oder Stream abgelehnt – LightDeck versucht es erneut, solange Licht an ist.') };
  if (st.inUse || h.inUse) {
    const left = h.releaseInMs >= 0 ? Math.max(0, Math.ceil((h.releaseInMs - (now - got)) / 1000)) : -1;
    return { key: 'on', icon: '●', label: left >= 0 ? t('aktiv – frei in {n} s', { n: left }) : t('aktiv – LightDeck steuert'),
      text: left >= 0 ? t('LightDeck steuert die Hue-Lampen. Alles ist aus – sie werden in {n} s freigegeben.', { n: left }) : t('LightDeck steuert die Hue-Lampen (Stream läuft). Die Hue-App kann sie solange nicht steuern.') };
  }
  if (h.hold) return { key: 'hold', icon: '⏸', label: t('freigegeben'), text: t('Von Hand freigegeben – LightDeck übernimmt die Lampen erst wieder, wenn alles aus war und neu eingeschaltet wird, oder mit „Wieder übernehmen“.') };
  return { key: 'ready', icon: '💡', label: t('bereit'), text: t('Bereit – die Hue-App steuert die Lampen. Sobald in LightDeck eine Hue-Lampe angeht, übernimmt LightDeck.') };
}

/**
 * Kopf-Chip „Smart Home“: immer sichtbar (ab Bediener), solange Smart Home eingerichtet ist – Zustand mit Symbol und Farbe, antippen
 * öffnet ein kleines Feld (Zustand, Lampen, Bridge, ⏹ Freigeben / ↺ Wieder übernehmen / ⚙ Einstellungen). Dazu die Nachfrage beim
 * Schließen, solange LightDeck die Lampen steuert.
 * @param {{api, $, esc, banner, askLogin, canOperate}} ctx  @param {{openSetup?: () => void}} [opts]
 */
export function mountSmartHomeChip(ctx, opts = {}) {
  const { api, $, banner } = ctx;
  const esc = ctx.esc || ((x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
  const chip = $('#shChip');
  const panel = document.createElement('div');
  panel.id = 'shPanel'; panel.className = 'connpanel shpanel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', t('Smart Home')); panel.hidden = true;
  ($('#connPanel')?.parentElement || document.body).append(panel);
  let state = null, got = Date.now(), full = null;
  const listeners = new Set();
  const inUse = () => !!state?.inUse && state?.enabled !== false;
  function render() {
    const s = smartState(state, Date.now(), got);
    const show = s.key !== 'none' && !!api.role && api.role !== 'none' && api.can('operator');
    chip.hidden = !show;
    chip.className = 'shchip sh-' + s.key + (chip.classList.contains('attn') ? ' attn' : '');
    chip.innerHTML = `<span aria-hidden="true" class="shico">${esc(s.icon)}</span><span class="shlong">${esc(s.key === 'on' ? s.label : t('Hue: {state}', { state: s.label }))}</span>`;
    chip.title = s.text + ' ' + t('Antippen: Einzelheiten und Freigeben');
    chip.setAttribute('aria-label', t('Smart Home: {state}', { state: s.label }));
    if (!show) panel.hidden = true;
    if (!panel.hidden) renderPanel();
    for (const f of listeners) f(state);
  }
  function renderPanel() {
    const s = smartState(state, Date.now(), got), h = (full || state)?.backends?.find((b) => b.id === 'hue') || {};
    const lamps = (full || state)?.lampCount ?? 0;
    const op = api.can('operator'), tech = api.can('technician');
    panel.innerHTML = `<b class="shpstate sh-${s.key}"><span aria-hidden="true">${esc(s.icon)}</span> ${esc(s.label)}</b>
      <p class="small">${esc(s.text)}</p>
      <dl class="cpgrid"><dt>${t('Hue-Lampen')}</dt><dd>${lamps}</dd>${h.bridgeName || h.address ? `<dt>${t('Bridge')}</dt><dd>${esc(h.bridgeName || h.address)}</dd>` : ''}</dl>
      <div class="cpbtns">${inUse() ? `<button type="button" data-shp="release" class="danger" ${op ? '' : 'disabled'}>⏹ ${t('Freigeben')}</button>` : ''}
        ${s.key === 'hold' ? `<button type="button" data-shp="resume" ${op ? '' : 'disabled'}>↺ ${t('Wieder übernehmen')}</button>` : ''}
        ${tech ? `<button type="button" data-shp="setup">⚙ ${t('Einstellungen')}</button>` : ''}
        <button type="button" data-shp="close" class="quiet">${t('Schließen')}</button></div>`;
  }
  async function load() {
    try { state = await api.call('smarthome.status'); got = Date.now(); } catch { state = null; }
    render();
  }
  async function release() {
    if (!ctx.canOperate()) { ctx.askLogin(); return; }
    try {
      state = await api.call('smarthome.release'); got = Date.now();
      render();
      banner(t('Hue-Lampen freigegeben – sie gehören wieder der Hue-App. LightDeck übernimmt sie erst wieder, wenn alles aus war und neu eingeschaltet wird.'));
      setTimeout(() => banner(''), 6000);
    } catch (e) { banner(t('Freigeben: {error}', { error: tServer(e.message) }), 'bad'); }
  }
  async function resume() {
    try { state = await api.call('smarthome.resume'); got = Date.now(); render(); } catch (e) { banner(tServer(e.message), 'bad'); }
  }
  const setPanel = async (open) => {
    panel.hidden = !open; chip.setAttribute('aria-expanded', String(open));
    if (open) {
      renderPanel();
      if (api.can('technician')) { try { full = await api.call('smarthome.status'); got = Date.now(); } catch { full = null; } renderPanel(); }
    }
  };
  chip.setAttribute('aria-haspopup', 'dialog'); chip.setAttribute('aria-expanded', 'false');
  chip.addEventListener('click', (e) => { e.stopPropagation(); setPanel(panel.hidden); });
  panel.addEventListener('click', async (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-shp]'); if (!b || b.disabled) return;
    const a = b.dataset.shp;
    if (a === 'release') { await release(); renderPanel(); }
    else if (a === 'resume') { await resume(); renderPanel(); }
    else if (a === 'setup') { setPanel(false); opts.openSetup?.(); }
    else setPanel(false);
  });
  document.addEventListener('click', (e) => { if (!panel.hidden && !e.target.closest('#shPanel, #shChip')) setPanel(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { setPanel(false); chip.focus(); } });
  // Rückwärts zählen, solange die Lampen nach „alles aus“ noch freigegeben werden
  setInterval(() => { if (state && smartState(state).key === 'on' && (state.backends || []).some((b) => b.releaseInMs >= 0)) render(); }, 1000);
  api.on('open', load);
  api.on('hello', load);
  api.on('smarthome.state', (d) => { state = d; got = Date.now(); full = null; render(); });

  // Seite schließen: der Stream läuft auf dem Server weiter. Der Browser zeigt nur seine eigene Frage („Seite verlassen?“) –
  // eigener Text ist dort nicht möglich. Daher vorher den Knopf hervorheben (Wechsel in einen anderen Tab, App im Hintergrund).
  // Ist Smart Home ausgeschaltet, fragt er nie.
  const kiosk = new URLSearchParams(location.search).has('kiosk');
  window.addEventListener('beforeunload', (e) => {
    if (!inUse() || kiosk || window.ldcReloading || !api.can('operator')) return;
    chip.classList.add('attn');
    e.preventDefault();
    e.returnValue = '';   // ältere Browser
  });
  const attn = () => { if (inUse() && !chip.hidden) { chip.classList.add('attn'); setTimeout(() => chip.classList.remove('attn'), 4000); } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') attn(); });
  window.addEventListener('pageshow', attn);
  return { load, release, state: () => state, smart: () => smartState(state, Date.now(), got), onChange: (f) => listeners.add(f) };
}

/** Einrichten › Smart Home. @param {{api, $, esc, banner, askLogin}} ctx  @param {ReturnType<typeof mountSmartHomeChip>} chip */
export function mountSmartHome(ctx, chip) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupSmart');
  let st = null, got = 0, visible = false, addr = '', mode = 'auto', pairHint = false, timer = 0;

  const hue = () => st?.backends?.find((b) => b.id === 'hue') || null;
  async function call(method, params = {}) {
    try { st = await api.call(method, params); got = Date.now(); render(); return st; } catch (e) { banner(tServer(e.message), 'bad'); return null; }
  }
  function stateLine(h) {
    if (!st?.available) return [t('Der Ausgang „Smart Home“ ist auf diesem Gerät nicht installiert'), 'bad'];
    if (!h.paired) return [t('Noch nicht mit einer Hue-Bridge gekoppelt.'), 'muted'];
    if (st.enabled === false) return [t('Smart Home ist ausgeschaltet – LightDeck sendet nichts an die Hue-Lampen, die Hue-App steuert sie.'), 'muted'];
    if (h.error && h.state !== 'idle') return [errorText(h.error, h.errorDetail), 'bad'];
    if (h.state === 'streaming') {
      const left = h.releaseInMs >= 0 ? Math.max(0, Math.ceil((h.releaseInMs - (Date.now() - got)) / 1000)) : -1;
      return [left >= 0 ? t('Hue-Stream läuft – alles aus, Lampen werden in {n} s freigegeben.', { n: left })
        : t('Hue-Stream läuft – LightDeck steuert die Hue-Lampen.'), 'on'];
    }
    if (h.inUse) return [t('Verbinde mit der Bridge …'), 'busy'];
    if (h.hold) return [t('Von Hand freigegeben – LightDeck übernimmt die Lampen erst wieder, wenn alles aus war und neu eingeschaltet wird.'), 'muted'];
    if (!h.area?.id) return [t('Gekoppelt – jetzt einen Entertainment-Bereich wählen.'), 'muted'];
    if (!h.open) return [t('Bereit. Noch ist kein Universe auf den Ausgang „Smart Home“ gestellt – unten „Als Lampen anlegen“.'), 'muted'];
    return [t('Bereit – Lampen sind frei (Hue-App und Automationen funktionieren). Der Stream startet, sobald in LightDeck eine dieser Lampen angeht.'), 'ok'];
  }
  function render() {
    if (!visible) return;
    const h = hue() || {};
    const admin = api.can('admin'), tech = api.can('technician'), op = api.can('operator');
    const [line, cls] = stateLine(h);
    const area = (h.areas || []).find((a) => a.id === h.area?.id);
    const found = (h.found || []).map((f) => `<li><b>${esc(f.name || t('Hue-Bridge'))}</b> <span class="muted">${esc(f.address)}</span>
      <button type="button" data-pair="${esc(f.address)}" data-id="${esc(f.id || '')}" data-name="${esc(f.name || '')}" ${admin && !h.pairing ? '' : 'disabled'}>${t('Koppeln')}</button></li>`).join('');
    box.innerHTML = `
      <div class="row pghead"><h3 class="shtitle">💡 ${t('Smart Home: Philips Hue')}</h3><span class="grow"></span>
        ${infoTip(t('Hue-Lampen werden wie Scheinwerfer gesteuert: Sie liegen in einem eigenen Universe, dessen Ausgang „Smart Home“ die Werte über die Hue-Bridge an die Lampen streamt (Entertainment). Gedacht für Stimmungen und ruhige Übergänge, nicht für schnelle Effekte.'), { topic: 'Smart Home' })}</div>
      ${platformHint(st) ? `<p class="bad shvchint">⚠ ${esc(platformHint(st))}</p>` : ''}
      ${h.paired ? `<label class="shenable" title="${esc(t('Aus: LightDeck startet nie einen Hue-Stream und gibt laufende sofort frei. Lampen und Szenen bleiben, der Ausgang sendet nur nichts.'))}"><input type="checkbox" id="shEnable" ${st?.enabled !== false ? 'checked' : ''} ${admin ? '' : 'disabled'}> ${t('Smart Home aktiv')}
        <span class="shstatechip shchip sh-${smartState(st, Date.now(), got).key}"><span aria-hidden="true">${esc(smartState(st, Date.now(), got).icon)}</span> ${esc(smartState(st, Date.now(), got).label)}</span></label>` : ''}
      <div class="shstate ${cls}" role="status" aria-live="polite"><span class="shdot" aria-hidden="true"></span><span>${esc(line)}</span></div>
      <div class="row shbtns">
        ${h.inUse ? `<button type="button" class="danger" data-sh="release" ${op ? '' : 'disabled'}>⏹ ${t('Hue freigeben')}</button>` : ''}
        ${h.hold ? `<button type="button" data-sh="resume" ${op ? '' : 'disabled'}>↻ ${t('Wieder übernehmen')}</button>` : ''}
        ${h.ready && st?.enabled !== false ? `<button type="button" data-sh="blink" ${tech ? '' : 'disabled'}>✨ ${t('Alle kurz blinken')}</button>` : ''}
      </div>
      <p class="muted small">${t('Der Stream läuft nur, solange in LightDeck eine der Hue-Lampen an ist. Ist alles aus, gibt LightDeck die Lampen nach {n} s wieder frei – dann funktionieren Hue-App und Automationen wieder. Schließen der Seite beendet den Stream nicht (der Server steuert weiter); dafür gibt es oben den Knopf ⏹.', { n: Math.round((st?.graceMs || 10000) / 1000) })}</p>

      <h4 class="shstep">1. ${t('Bridge')}</h4>
      ${h.paired ? `<p>✓ ${t('Gekoppelt mit {addr}', { addr: esc(h.address) })}${h.certPinned ? ` <span class="muted small">· ${t('Zertifikat der Bridge gemerkt')}</span>` : ''}
          <button type="button" class="quiet" data-sh="forget" ${admin ? '' : 'disabled'}>${t('Entkoppeln')}</button></p>`
        : `<div class="row"><button type="button" data-sh="discover" ${tech && !h.discovering ? '' : 'disabled'}>🔍 ${h.discovering ? t('Suche läuft …') : t('Bridge im Netz suchen')}</button></div>
          ${found ? `<ul class="shfound">${found}</ul>` : (h.discovering ? '' : `<p class="muted small">${t('Nichts gefunden? Die IP-Adresse steht in der Hue-App unter Einstellungen › Bridges › (i).')}</p>`)}
          <div class="row shaddr"><label>${t('IP-Adresse')} <input id="shAddr" inputmode="decimal" autocomplete="off" placeholder="192.168.178.20" value="${esc(addr)}" ${admin ? '' : 'disabled'}></label>
            <button type="button" class="primary" data-sh="pair" ${admin && !h.pairing ? '' : 'disabled'}>${h.pairing ? t('Kopple …') : t('Koppeln')}</button></div>
          <p class="shhint ${h.pairResult === 'link' ? 'bad' : 'muted'} small">${h.pairResult && h.pairResult !== 'ok' ? esc(errorText(h.pairResult, h.errorDetail))
            : (pairHint || h.pairing ? t('Jetzt den runden Knopf oben auf der Bridge drücken – LightDeck wartet darauf.') : t('Vor dem Koppeln den runden Knopf oben auf der Bridge drücken, dann innerhalb von 30 Sekunden „Koppeln“ tippen.'))}</p>
          ${admin ? '' : `<p class="muted small">${t('Koppeln dürfen nur Admins.')}</p>`}`}

      <h4 class="shstep">2. ${t('Entertainment-Bereich')}</h4>
      ${!h.paired ? `<p class="muted small">${t('Erst koppeln.')}</p>` : (h.areas || []).length ? `
        <div class="row"><label>${t('Bereich')} <select id="shArea" ${admin ? '' : 'disabled'}>${(h.areas || []).map((a) => `<option value="${esc(a.id)}" ${a.id === h.area?.id ? 'selected' : ''}>${esc(a.name)} (${a.channels.length})</option>`).join('')}
          ${h.area?.id ? '' : `<option value="" selected>${t('– wählen –')}</option>`}</select></label>
          <button type="button" class="quiet" data-sh="areas" ${tech && !h.loadingAreas ? '' : 'disabled'}>↻ ${t('Neu laden')}</button></div>
        ${area ? `<p class="small">${t('Lampen in diesem Bereich:')}</p><ul class="shareal">${areaLamps(area.channels).map((l) => `<li><b>${esc(l.name)}</b>${l.text ? ` <span class="muted small">${esc(l.text)}</span>` : ''}</li>`).join('')}</ul>` : ''}`
        : `<p class="muted small">${h.loadingAreas ? t('Lade …') : t('Keine Entertainment-Bereiche gefunden. In der Hue-App unter Einstellungen › Entertainment-Bereiche einen Bereich mit den gewünschten Lampen anlegen, dann „Neu laden“.')}</p>
          <button type="button" class="quiet" data-sh="areas" ${tech && !h.loadingAreas ? '' : 'disabled'}>↻ ${t('Neu laden')}</button>`}

      <h4 class="shstep">3. ${t('Als Lampen anlegen')}</h4>
      <p class="muted small">${t('Legt je Hue-Lampe des Bereichs ein Gerät an – in einem eigenen Universe mit dem Ausgang „Smart Home“. Danach erscheinen sie wie Scheinwerfer in Szenen, Liedern, Abläufen und im Raum.')}
        ${t('„Automatisch“ erkennt den Typ: eine Gradient-Leiste wird ein Gerät mit einem Kopf je Abschnitt (jeder Abschnitt eigene Farbe), E27-Birnen der passende Hue-Typ; unbekannte Lampen werden „Smart-Home-Lampe“ (Farbe + Weiß).')}</p>
      <div class="row"><label>${t('Modus')} <select id="shMode">${MODES().map(([v, l]) => `<option value="${esc(v)}" ${v === mode ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <button type="button" class="primary" data-sh="create" ${admin && h.ready && area?.channels.length ? '' : 'disabled'}>＋ ${t('Als Lampen anlegen')}</button></div>
      ${(st?.lamps || []).length ? `<table class="fxtable shlamps"><thead><tr><th>${t('Name')}</th><th>${t('Typ')}</th><th>${t('Universe')}</th><th>${t('Adresse')}</th><th>${t('Modus')}</th></tr></thead><tbody>
        ${st.lamps.filter((l) => !(l.head > 0)).map((l) => `<tr><td>${esc(l.name)}</td><td class="small">${esc([l.manufacturer, l.model].filter(Boolean).join(' '))}</td><td>${l.universe}</td><td>${l.address}</td><td>${esc(modeText(l.mode))}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="small"><button type="button" class="quiet linkbtn" data-help-topic="Smart Home">? ${t('Anleitung: Hue einrichten, WLED über Art-Net/sACN')}</button></p>`;
  }
  async function load() { await call('smarthome.status'); }
  box.addEventListener('input', (e) => { if (e.target.id === 'shAddr') addr = e.target.value; });
  box.addEventListener('change', async (e) => {
    if (e.target.id === 'shMode') mode = e.target.value;
    if (e.target.id === 'shEnable') {
      const on = e.target.checked;
      if (await call('smarthome.enable', { on })) { banner(on ? t('Smart Home eingeschaltet.') : t('Smart Home ausgeschaltet – die Hue-Lampen gehören jetzt der Hue-App.')); setTimeout(() => banner(''), 4000); }
      return;
    }
    if (e.target.id === 'shArea' && e.target.value) await call('smarthome.area.set', { id: e.target.value });
  });
  box.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-pair]');
    if (p && !p.disabled) { addr = p.dataset.pair; pairHint = true; await call('smarthome.pair', { address: addr, bridgeId: p.dataset.id, bridgeName: p.dataset.name }); return; }
    const b = e.target.closest('[data-sh]'); if (!b || b.disabled) return;
    const a = b.dataset.sh;
    if (a === 'release') { await chip.release(); await load(); return; }
    if (a === 'pair') { pairHint = true; await call('smarthome.pair', { address: addr.trim() }); return; }
    if (a === 'forget') {
      if (!(await uiConfirm(t('Kopplung mit der Bridge löschen? Die Lampen im Projekt bleiben, bis du neu koppelst.'), { danger: true, ok: t('Löschen') }))) return;
      if (await call('smarthome.forget')) { banner(FORGET_HINT()); setTimeout(() => banner(''), 12000); }
      return;
    }
    if (a === 'area') return;
    if (a === 'create') {
      const r = await call('smarthome.lamps.create', { mode });
      if (r) { banner(r.created ? t('{n} Hue-Lampen angelegt (Universe {u}).', { n: r.created, u: r.universe }) : t('Alle Lampen des Bereichs sind schon angelegt.')); setTimeout(() => banner(''), 5000); }
      return;
    }
    await call('smarthome.' + a);
  });
  // Ereignis an alle ist nur eine Kurzfassung (ohne Adresse, Bereiche …): die volle Fassung holen (ab Techniker)
  let reloadT = 0;
  api.on('smarthome.state', () => { if (visible) { clearTimeout(reloadT); reloadT = setTimeout(load, 150); } });
  return {
    show() {
      visible = true; render(); load();
      clearInterval(timer);
      timer = setInterval(() => { if (visible && hue()?.inUse && hue()?.releaseInMs >= 0 && !box.contains(document.activeElement)) render(); }, 1000);
    },
    hide() { visible = false; clearInterval(timer); },
  };
}
