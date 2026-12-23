// LightDeck Console – Einrichten › DMX &amp; Eingänge › Tasten & Regler: MIDI-Controller, Taster (z. B. über DMX/Art-Net-Eingang)
// oder OSC auf Funktionen, Ablauf, Master und Blackout legen – wie „Externer Eingang“ an den Elementen der Virtuellen Konsole.
// Neue Datei für LightDeck Console (Apache-2.0). Die Zuordnungen stehen im Projekt (project.extra "inputs") und wirken in QLC+
// auch ohne offenen Browser (lightdeck/server/ldcapi_input.cpp). „Lernen“ über das Ereignis input.value.
// Numpad: ein gewähltes Eingabegerät übernimmt der Server exklusiv (keypad.get/set, ldcapi_keypad.cpp) – seine Tasten kommen als
// Universe 0, Kanal = Linux-Tastencode, und schreiben nirgends mehr hinein.
import { t, tn, tServer } from './i18n.js';
import { infoTip } from './pagekit.js';
import { KINDS } from './songs.js';
import { fnOptions } from './fnselect.js';
import { uiConfirm } from './uidialog.js';

export const INPUT_ACTIONS = {
  toggle: { label: t('Taste: an/aus umschalten'), fn: true },
  flash: { label: t('Taste: an, solange gedrückt'), fn: true },
  fader: { label: t('Regler: Helligkeit einer Funktion'), fn: true },
  'cue.go': { label: t('Ablauf: Weiter'), fn: 'cue' },
  'cue.back': { label: t('Ablauf: Zurück'), fn: 'cue' },
  'cue.stop': { label: t('Ablauf: Stopp'), fn: 'cue' },
  master: { label: t('Regler: Master'), fn: false },
  blackout: { label: t('Taste: Blackout an/aus'), fn: false },
  stopAll: { label: t('Taste: alles aus'), fn: false },
  'page.next': { label: t('Taste: nächste Seite im Layout'), fn: false },
  'page.prev': { label: t('Taste: vorige Seite im Layout'), fn: false },
  'layout.next': { label: t('Taste: nächstes Layout'), fn: false },
  'tempo.tap': { label: t('Taste: Tempo tippen'), fn: false },
  'audio.toggle': { label: t('Taste: Licht nach Musik an/aus'), fn: false },
  // Lieder mit Teilen (ldcapi_songs.cpp): wirken auf das laufende Lied, auch im Gottesdienst-Ablauf
  'song.next': { label: t('Lied: Weiter (nächster Teil)'), fn: false },
  'song.prev': { label: t('Lied: Zurück (voriger Teil)'), fn: false },
  'song.nextSong': { label: t('Lied: nächstes Lied'), fn: false },
  'song.prevSong': { label: t('Lied: voriges Lied'), fn: false },
  'song.stop': { label: t('Lied: Stopp'), fn: false },
  'song.kind': { label: t('Lied: zu Teil-Art springen (z. B. Refrain)'), fn: 'kind' },   // gespeichert als "song.kind:<Art>"
  // Notfall-Look 1–4 (emergency.js, ldcapi_emergency.cpp): stoppt alles andere und startet den Look
  emergency: { label: t('Taste: Notfall-Look 🆘'), fn: 'emergency' },   // gespeichert als "emergency:<1–4>"
  // Shows abspielen (ldcapi_showplay.cpp): ohne Show-Wahl wirken sie auf die aktuelle Show (zuletzt gestartet)
  'show.play': { label: t('Show: Abspielen'), fn: 'show' },
  'show.pause': { label: t('Show: Pause/Fortsetzen'), fn: false },
  'show.stop': { label: t('Show: Stopp'), fn: false },
  'show.marker.next': { label: t('Show: nächster Marker'), fn: false },
  'show.marker.prev': { label: t('Show: voriger Marker'), fn: false },
  'show.marker': { label: t('Show: zu Marker Nr. … springen'), fn: 'marker' },   // gespeichert als "show.marker:<n>" (n ab 1)
};
const MARKER_MAX = 16;
/** Schlüssel in INPUT_ACTIONS zu einer gespeicherten Aktion ("song.kind:chorus" → "song.kind") */
export const actionKey = (a) => (String(a || '').startsWith('song.kind:') ? 'song.kind' : String(a || '').startsWith('emergency:') ? 'emergency'
  : String(a || '').startsWith('show.marker:') ? 'show.marker' : String(a || '').startsWith('show.play:') ? 'show.play' : a);

/** Linux-Tastencodes (Ziffernblock und ein paar übliche Tasten) → Beschriftung */
export const KEY_NAMES = { 71: '7', 72: '8', 73: '9', 74: '−', 75: '4', 76: '5', 77: '6', 78: '+', 79: '1', 80: '2', 81: '3', 82: '0', 83: t(', (Komma)'),
  96: 'Enter', 98: '/', 55: '*', 69: 'Num', 14: '⌫', 15: 'Tab', 117: '=', 121: ',', 28: t('Enter (groß)'), 1: 'Esc', 57: t('Leertaste'),
  103: '↑', 108: '↓', 105: '←', 106: '→', 102: t('Pos1'), 107: t('Ende'), 104: t('Bild ↑'), 109: t('Bild ↓'), 110: t('Einfg'), 111: t('Entf') };
export const keyName = (code) => KEY_NAMES[code] || t('Taste {code}', { code });
const DIGITS = [79, 80, 81, 75, 76, 77, 71, 72, 73];   // 1 … 9

/** @param {{api, $, esc, banner}} ctx */
export function mountInputs(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#ioInputs');
  box.innerHTML = `<h3>${t('Tasten &amp; Regler')} <small class="muted">${t('(MIDI-Controller, OSC, Taster)')}</small> ${infoTip(t('Eine Taste oder ein Regler am MIDI-Controller (oder eine OSC-Nachricht) startet eine Szene, schaltet den Ablauf weiter oder regelt einen Fader. „＋ Zuordnung“ und dann am Gerät drücken – das Pult lernt die Taste an.'), 'Tasten')}</h3>
    <p class="muted small">${t('Oben bei „Eingang“ das Gerät wählen. Dann „＋ Zuordnung“ und am Gerät eine Taste drücken oder einen Regler bewegen –\n      LightDeck erkennt sie. Die Zuordnungen werden mit dem Projekt gespeichert und wirken auch, wenn kein Browser offen ist.')}</p>
    <div class="kpcard" data-kp hidden></div>
    <table class="fxtable inmap"><thead><tr><th>${t('Eingang')}</th><th>${t('macht')}</th><th>${t('Funktion')}</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div class="row"><button type="button" data-learn class="primary">${t('＋ Zuordnung')}</button><span class="grow"></span><span class="muted small" data-state></span></div>
    <details class="inlog" data-log><summary><b>${t('📋 Eingangs-Protokoll')}</b> <small class="muted">${t('alle eingehenden Signale live – zum Prüfen, ob eine Taste ankommt')}</small></summary>
      <div class="row"><button type="button" data-logpause>${t('⏸ Anhalten')}</button><button type="button" data-logclear>${t('🗑 Leeren')}</button>
        <span class="grow"></span><span class="muted small" data-loginfo></span></div>
      <table class="fxtable inlogtable"><thead><tr><th>${t('Zeit')}</th><th>${t('Eingang')}</th><th>${t('Wert')}</th><th>${t('hat ausgelöst')}</th></tr></thead><tbody data-logrows></tbody></table>
    </details>`;
  const rows = box.querySelector('[data-rows]');
  let map = [], fns = [], learning = false, names = {}, sosNames = {};
  const leds = new Map();   // "U:K" → zuletzt gemeldete Rückmeldung (bleibt beim Neuzeichnen erhalten)   // names: "U:K" → Name aus dem Eingangsprofil
  const nameOf = (u, ch) => names[`${u}:${ch}`] || '';
  // ---- Numpad: Gerät wählen (exklusiv für LightDeck)
  const kpBox = box.querySelector('[data-kp]');
  let kp = null;
  function renderKp() {
    if (!kp?.supported) { kpBox.hidden = true; return; }
    kpBox.hidden = false;
    const devs = [...kp.devices].sort((x, y) => Number(y.keypad && !y.letters) - Number(x.keypad && !x.letters));
    const known = !kp.selected || devs.some((d) => d.id === kp.selected);
    const state = kp.active ? `<span class="ok">${t('✓ aktiv: „{name}“ – Tasten wirken nur noch hier', { name: esc(kp.name) })}</span>`
      : kp.selected ? `<span class="bad">✕ ${esc(tServer(kp.error) || t('nicht verbunden'))}</span>` : `<span class="muted">${t('aus – das Numpad tippt wie eine normale Tastatur')}</span>`;
    kpBox.innerHTML = `<h4>${t('⌨ Numpad nur für LightDeck')}</h4>
      <p class="muted small">${t('Das gewählte Gerät gehört dann ganz LightDeck: Seine Tasten schreiben nirgends mehr hinein (auch nicht am Bildschirm des Pi)\n        und lassen sich unten wie Tasten eines Controllers belegen. Steckt es nicht, übernimmt LightDeck es beim Einstecken.')}</p>
      <div class="row"><select data-kpdev aria-label="${t('Numpad wählen')}"><option value="">${t('– kein Numpad –')}</option>
        ${devs.map((d) => `<option value="${esc(d.id)}" ${d.id === kp.selected ? 'selected' : ''}>${esc(d.name)}${d.keypad && !d.letters ? t(' (Ziffernblock)') : d.letters ? t(' (Tastatur mit Buchstaben!)') : ''}</option>`).join('')}
        ${known ? '' : `<option value="${esc(kp.selected)}" selected>${t('{name} (nicht angeschlossen)', { name: esc(kp.selected.replace(/^name:/, '').replace(/\|$/, '')) })}</option>`}</select>
        <button type="button" data-kprefresh title="${t('Liste neu einlesen')}">⟳</button>
        <button type="button" data-kpdefault title="${t('Vorschlag: Enter = Ablauf weiter, − = zurück, 0 = alles aus, Komma = Blackout, 1–9 = Szenen an/aus')}">${t('Vorbelegung')}</button></div>
      <p class="small" data-kpstate>${state}</p>`;
  }
  async function loadKp() {
    try { kp = await api.call('keypad.get'); } catch { kp = null; }
    renderKp();
  }
  kpBox.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-kpdev]')) return;
    const id = e.target.value, d = kp?.devices.find((x) => x.id === id);
    if (d?.letters && !(await uiConfirm(t('„{name}“ hat Buchstaben-Tasten – ist das wirklich das Numpad? Diese Tastatur tippt danach nirgends mehr, bis du hier „kein Numpad“ wählst.', { name: d.name }), { danger: true, ok: t('Als Numpad nutzen') }))) { renderKp(); return; }
    try { kp = await api.call('keypad.set', { device: id }); renderKp(); } catch (err) { banner(err.message, 'bad'); renderKp(); }
  });
  kpBox.addEventListener('click', async (e) => {
    if (e.target.closest('[data-kprefresh]')) { loadKp(); return; }
    if (!e.target.closest('[data-kpdefault]')) return;
    const used = new Set(map.filter((m) => m.universe === 0).map((m) => m.channel));
    const cue = fns.find((f) => ['Chaser', 'Sequence'].includes(f.type));
    const scenes = fns.filter((f) => f.type === 'Scene').slice(0, 9);
    const add = [];
    if (cue) add.push([96, 'cue.go', cue.id], [74, 'cue.back', cue.id]);
    add.push([82, 'stopAll'], [83, 'blackout']);
    scenes.forEach((f, i) => add.push([DIGITS[i], 'toggle', f.id]));
    let n = 0;
    for (const [ch, action, fn] of add) {
      if (used.has(ch)) continue;
      map.push(fn === undefined ? { universe: 0, channel: ch, action } : { universe: 0, channel: ch, action, function: fn }); n++;
    }
    render(); save();
    banner(n ? tn(n, '1 Numpad-Taste belegt – unten anpassen.', '{n} Numpad-Tasten belegt – unten anpassen.') : t('Alle vorgeschlagenen Tasten sind schon belegt.'));
  });
  api.on('keypad.state', (d) => { if (kp) { kp = { ...kp, ...d }; renderKp(); } });

  const fnOpts = (kind, sel) => fnOptions(fns, { types: kind === 'cue' ? ['Chaser', 'Sequence'] : kind === 'show' ? ['Show'] : null, selected: sel, none: kind === 'show' ? t('(keine Show im Projekt)') : undefined });
  function render() {
    rows.innerHTML = map.map((m, i) => {
      const ak = actionKey(m.action), a = INPUT_ACTIONS[ak] || INPUT_ACTIONS.toggle;
      return `<tr data-i="${i}" data-key="${m.universe}:${m.channel}">
        <td class="nowrap">${m.universe === 0 ? `<b class="kpkey">⌨ ${esc(keyName(m.channel))}</b> <small class="muted">${t('Numpad')}</small> <span class="inval muted small"></span>` : `U <input class="tiny" type="number" min="1" max="64" data-k="universe" value="${m.universe}" aria-label="Universe">
          ${t('Kanal')} <input class="tiny" type="number" min="1" max="512" data-k="channel" value="${m.channel}" aria-label="${t('Kanal')}">
          <span class="led ${leds.get(`${m.universe}:${m.channel}`) > 0 ? 'on' : ''}" title="${t('Rückmeldung ans Gerät')}"></span> <span class="inval muted small"></span>${nameOf(m.universe, m.channel) ? `<br><small class="muted">${esc(nameOf(m.universe, m.channel))}</small>` : ''}`}</td>
        <td><select data-k="action" aria-label="${t('Aktion')}">${Object.entries(INPUT_ACTIONS).map(([k, v]) => `<option value="${k}" ${k === ak ? 'selected' : ''}>${v.label}</option>`).join('')}</select></td>
        <td>${a.fn === 'emergency' ? `<select data-k="sos" aria-label="${t('Notfall-Look')}">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${m.action === 'emergency:' + n ? 'selected' : ''}>${n}${sosNames[n] ? ' – ' + esc(sosNames[n]) : ''}</option>`).join('')}</select>`
          : a.fn === 'marker' ? `<select data-k="marker" aria-label="${t('Marker Nr.')}">${Array.from({ length: MARKER_MAX }, (_, k) => k + 1).map((n) => `<option value="${n}" ${m.action === 'show.marker:' + n ? 'selected' : ''}>${t('Marker {n}', { n })}</option>`).join('')}</select>`
          : a.fn === 'kind' ? `<select data-k="kind" aria-label="${t('Teil-Art')}">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${m.action === 'song.kind:' + k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>`
          : a.fn ? `<select data-k="function" aria-label="${t('Funktion')}">${fnOpts(a.fn, m.function)}</select>` : '<span class="muted">–</span>'}</td>
        <td class="nowrap"><button type="button" data-test title="${t('ausprobieren (wie Taste drücken)')}">▶</button><button type="button" data-del class="danger" title="${t('Zuordnung löschen')}">✕</button></td></tr>`;
    }).join('') || `<tr><td colspan="4" class="muted">${t('Noch keine Zuordnungen.')}</td></tr>`;
  }
  async function load() {
    try {
      const [r, list, io, sos] = await Promise.all([api.call('project.extra.get', { key: 'inputs' }), api.call('function.list'), api.call('io.get').catch(() => null),
        api.call('emergency.list').catch(() => null)]);
      map = Array.isArray(r.value) ? r.value : []; fns = list;
      sosNames = Object.fromEntries((sos?.looks || []).map((l) => [l.index, l.name]));
      names = {};
      for (const u of io?.universes || []) for (const [ch, n] of Object.entries(u.input?.channels || {})) names[`${u.universe}:${ch}`] = n;
      await api.subscribe(['input']);
      render();
      loadKp();
    } catch (e) { if (e.code !== 'closed') banner(t('Tasten & Regler: {error}', { error: e.message }), 'bad'); }
  }
  async function save() {
    try { await api.call('project.extra.set', { key: 'inputs', value: map.length ? map : null }); } catch (e) { banner(e.message, 'bad'); }
  }
  function stopLearning() { learning = false; box.querySelector('[data-state]').textContent = ''; box.querySelector('[data-learn]').textContent = t('＋ Zuordnung'); }

  box.querySelector('[data-learn]').onclick = () => {
    if (learning) { stopLearning(); return; }
    learning = true;
    box.querySelector('[data-learn]').textContent = t('Abbrechen');
    box.querySelector('[data-state]').textContent = t('Jetzt am Gerät eine Taste drücken oder einen Regler bewegen …');
  };
  api.on('input.value', (d) => {
    if (box.closest('.sub')?.hidden) return;
    if (learning) box.querySelector('[data-state]').textContent = d.universe === 0 ? t('erkannt: Numpad-Taste {key}', { key: keyName(d.channel) })
      : nameOf(d.universe, d.channel) ? t('erkannt: Universe {universe}, Kanal {channel} ({name})', { universe: d.universe, channel: d.channel, name: nameOf(d.universe, d.channel) })
        : t('erkannt: Universe {universe}, Kanal {channel}', { universe: d.universe, channel: d.channel });
    for (const tr of rows.querySelectorAll(`tr[data-key="${d.universe}:${d.channel}"]`)) {
      tr.querySelector('.inval').textContent = d.value; tr.classList.add('hit'); clearTimeout(tr._t); tr._t = setTimeout(() => tr.classList.remove('hit'), 400);
    }
    if (!learning || (d.universe === 0 && d.value === 0)) return;   // Numpad: auf das Drücken warten, nicht das Loslassen
    stopLearning();
    const known = map.find((m) => m.universe === d.universe && m.channel === d.channel);
    if (known) { banner(d.universe === 0 ? t('Numpad-Taste {key} ist schon zugeordnet.', { key: keyName(d.channel) }) : t('Universe {universe}, Kanal {channel} ist schon zugeordnet.', { universe: d.universe, channel: d.channel }), 'bad'); return; }
    // Regler vermuten, wenn der erste Wert zwischen 0 und voll liegt (Numpad: immer Taste)
    const fader = d.universe !== 0 && d.value > 0 && d.value < 127;
    map.push({ universe: d.universe, channel: d.channel, action: fader ? 'fader' : 'toggle', function: fns[0]?.id ?? 0 });
    render(); save();
  });
  rows.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); const k = e.target.dataset.k; if (!tr || !k) return;
    const m = map[Number(tr.dataset.i)];
    if (k === 'kind') m.action = 'song.kind:' + e.target.value;
    else if (k === 'sos') m.action = 'emergency:' + e.target.value;
    else if (k === 'marker') m.action = 'show.marker:' + e.target.value;
    else m[k] = k === 'action' ? (e.target.value === 'song.kind' ? 'song.kind:chorus' : e.target.value === 'emergency' ? 'emergency:1' : e.target.value === 'show.marker' ? 'show.marker:1' : e.target.value) : Number(e.target.value);
    const a = INPUT_ACTIONS[actionKey(m.action)];
    if (a.fn === 'cue' && !fns.some((f) => f.id === m.function && ['Chaser', 'Sequence'].includes(f.type))) m.function = fns.find((f) => ['Chaser', 'Sequence'].includes(f.type))?.id ?? 0;
    if (a.fn === 'show' && !fns.some((f) => f.id === m.function && f.type === 'Show')) m.function = fns.find((f) => f.type === 'Show')?.id ?? 0;
    if (!a.fn || a.fn === 'kind' || a.fn === 'emergency' || a.fn === 'marker') delete m.function; else if (m.function === undefined) m.function = fns[0]?.id ?? 0;
    render(); save();
  });
  rows.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const i = Number(tr.dataset.i), m = map[i];
    if (e.target.hasAttribute('data-del')) { map.splice(i, 1); render(); save(); }
    if (e.target.hasAttribute('data-test')) {
      try {
        const full = m.action === 'fader' || m.action === 'master' ? 255 : 127;
        await api.call('input.simulate', { universe: m.universe, channel: m.channel, value: full });
        if (m.action !== 'fader' && m.action !== 'master') setTimeout(() => api.call('input.simulate', { universe: m.universe, channel: m.channel, value: 0 }).catch(() => {}), 300);
      } catch (err) { banner(err.message, 'bad'); }
    }
  });
  api.on('input.feedback', (d) => {
    leds.set(`${d.universe}:${d.channel}`, d.value);
    for (const tr of rows.querySelectorAll(`tr[data-key="${d.universe}:${d.channel}"]`)) tr.querySelector('.led')?.classList.toggle('on', d.value > 0);
  });
  api.on('io.changed', () => { if (!box.closest('.sub')?.hidden) load(); });
  api.on('project.extra', (d) => { if ((d.key === 'inputs' || d.key === 'emergency' || !d.key) && !box.closest('.sub')?.hidden) load(); });

  // ---- Eingangs-Protokoll (ldcapi_inputlog.cpp): nur solange es aufgeklappt ist, schickt der Server die Signale (Thema "inputlog")
  const log = box.querySelector('[data-log]'), logRows = log.querySelector('[data-logrows]');
  let logEntries = [], logSeq = 0, logPaused = false, logOn = false;
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const timeOf = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}<small class="muted">.${pad(d.getMilliseconds(), 3)}</small>`; };
  function actionText(a) {
    const k = actionKey(a.action), def = INPUT_ACTIONS[k];
    let s = def ? def.label : a.action;
    if (k === 'song.kind') s += ` (${KINDS[a.action.slice(10)]?.label || a.action.slice(10)})`;
    if (k === 'emergency') { const n = Number(a.action.slice(10)); s += ` ${n}${sosNames[n] ? ' – ' + sosNames[n] : ''}`; }
    if (k === 'show.marker') s += ` ${Number(a.action.slice(12))}`;
    if (a.function) s += ` – „${a.function}“`;
    return esc(s) + (a.error ? ` <span class="bad">⚠ ${esc(tServer(a.error))}</span>` : '');
  }
  function logRow(e) {
    const src = e.universe === 0 ? `⌨ ${t('Numpad')}` : e.source ? esc(e.source) : t('Universe {u}', { u: e.universe });
    const ch = e.universe === 0 ? t('Taste {key}', { key: esc(keyName(e.channel)) }) : t('U{u} · Kanal {ch}', { u: e.universe, ch: e.channel }) + (e.name ? ` (${esc(e.name)})` : '');
    const did = e.actions?.length ? e.actions.map(actionText).join('<br>')
      : e.mapped ? `<span class="muted">${t('zugeordnet – hier nichts (z. B. beim Loslassen)')}</span>` : `<span class="muted">${t('nicht zugeordnet')}</span>`;
    return `<tr class="${e.actions?.length ? 'did' : ''}"><td class="nowrap small">${timeOf(e.time)}</td>
      <td class="small">${src}${e.via === 'test' ? ` <small class="muted">${t('(▶ ausprobiert)')}</small>` : ''}<br><small class="muted">${ch}</small></td>
      <td class="num">${e.value}</td><td class="small">${did}</td></tr>`;
  }
  function renderLog() {
    logRows.innerHTML = logEntries.map(logRow).join('') || `<tr><td colspan="4" class="muted small">${t('Noch keine Signale – am Gerät eine Taste drücken oder einen Regler bewegen.')}</td></tr>`;
    log.querySelector('[data-loginfo]').textContent = logPaused ? t('angehalten') : tn(logEntries.length, '1 Signal', '{n} Signale');
    log.querySelector('[data-logpause]').textContent = logPaused ? t('▶ Weiter') : t('⏸ Anhalten');
  }
  function addLog(list) {
    for (const e of list) if (e.seq > logSeq) { logEntries.unshift(e); logSeq = e.seq; }
    logEntries.length = Math.min(logEntries.length, 200);
  }
  async function logStart() {
    if (logOn) return;
    logOn = true;
    try {
      await api.subscribe(['inputlog']);
      const r = await api.call('input.log.get', { after: logSeq });
      addLog(r.entries); renderLog();
    } catch (e) { logOn = false; api.unsubscribe(['inputlog']).catch(() => {}); if (e.code !== 'closed') banner(t('Eingangs-Protokoll: {error}', { error: tServer(e.message) }), 'bad'); }
  }
  function logStop() {
    if (!logOn) return;
    logOn = false;
    api.unsubscribe(['inputlog']).catch(() => {});
  }
  log.addEventListener('toggle', () => { if (log.open && !logPaused) logStart(); else logStop(); if (log.open) renderLog(); });
  log.addEventListener('click', async (e) => {
    if (e.target.closest('[data-logpause]')) {
      logPaused = !logPaused;
      if (logPaused) logStop(); else await logStart();
      renderLog();
    }
    if (e.target.closest('[data-logclear]')) {
      try { await api.call('input.log.clear'); logEntries = []; renderLog(); } catch (err) { banner(tServer(err.message), 'bad'); }
    }
  });
  api.on('input.log', (d) => {
    if (d.cleared) { logEntries = []; } else if (logOn && !logPaused) addLog(d.entries || []); else return;
    renderLog();
  });
  // nach dem Wiederverbinden (abonniert ldc.js selbst neu): Verpasstes nachholen; nach einem Neustart des Servers neu beginnen
  api.on('open', async () => {
    if (!logOn) return;
    try {
      const r = await api.call('input.log.get', { after: 0 });
      if (r.seq < logSeq) { logEntries = []; logSeq = 0; }
      addLog(r.entries); renderLog();
    } catch { /* später erneut */ }
  });

  return { show: () => { load(); if (log.open && !logPaused) logStart(); }, hide: () => { stopLearning(); logStop(); } };
}
