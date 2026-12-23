// LightDeck Console – Fenster „Umgebung wählen“: Raum ohne Lampen aus sim/rooms.js, mit Reglern und Vorschau (3D oder Grundriss).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// openEnvDialog({ mode: 'new' })            → beim neuen Projekt: { key, params, venue } oder { key: 'empty' } (ohne Raum) oder null
// openEnvDialog({ mode: 'replace', show })  → im Bereich Raum: { key, params, venue, keep: 'keep'|'scale' } oder null
// Im Modus „replace“ zeigt die Vorschau die Lampen des Projekts an ihrer künftigen Stelle und nennt Lampen außerhalb des neuen Raums.
import { t, locale } from './i18n.js';
import { ROOMS, ROOM_CATS, buildRoom, roomParams, roomsByCat, scaleFixtures, lampsOutside } from '../sim/rooms.js';
import { normalizeVenue, siteBounds } from '../sim/venue.js';
import { StageView } from '../sim/stage.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v) => (Math.round(v * 100) / 100).toLocaleString(locale());

let view = null, app = null, state = null, raf = 0;

/** Lampen für die Vorschau (Kopien) an der Stelle, an der sie nach dem Wechsel stehen */
function previewLamps() {
  if (state.mode !== 'replace' || !state.show) return [];
  const list = state.show.fixtures.map((f) => ({ ...f }));
  if (state.keep === 'scale' && state.venue) {
    const pos = new Map(scaleFixtures(list, state.show.venue, state.venue).map((p) => [p.id, p]));
    for (const f of list) Object.assign(f, pos.get(f.id));
  }
  return list;
}
function rebuild(resetCam) {
  const old = state.venue;
  state.venue = state.key === 'empty' ? normalizeVenue(null) : normalizeVenue(buildRoom(state.key, state.params));
  // Vorschau: schräg von oben hinten – Wände und Decke zur Kamera hin fallen weg (Schnittbild), der ganze Raum ist zu sehen
  if (!resetCam && old) state.venue.camera = old.camera;
  else { const v = state.venue, b = siteBounds(v), span = Math.max(b.x1 - b.x0, b.z1 - b.z0, v.height * 1.2);
    state.venue.camera = { yaw: 0.5, pitch: 0.7, dist: span * 1.5, tx: (b.x0 + b.x1) / 2, ty: 0, tz: (b.z0 + b.z1) / 2 }; }
  app.show = { fixtures: previewLamps(), venue: state.venue };
  view.planReset?.();
  view.dirty = true;
  renderOutside();
}
function renderOutside() {
  const box = $('#envOutside');
  if (state.mode !== 'replace') { box.hidden = true; return; }
  const out = lampsOutside(app.show.fixtures, state.venue);
  box.hidden = !out.length;
  box.textContent = out.length ? t('Außerhalb des neuen Raums: {list}', { list: out.slice(0, 12).map((f) => f.name).join(', ') + (out.length > 12 ? ' …' : '') }) : '';
}
function renderList() {
  const empty = state.mode === 'new' ? `<h3 class="demohead">${esc(t('Leer'))}</h3><button type="button" data-env="empty" class="${state.key === 'empty' ? 'on' : ''}"><b>${esc(t('Ohne Raum'))}</b><small>${esc(t('Leeres Projekt mit der einfachen Bühne – Raum später unter Raum › Möbel & Raum wählen.'))}</small></button>` : '';
  $('#envList').innerHTML = empty + roomsByCat().map(([, label, list]) => `<h3 class="demohead">${esc(label)}</h3>`
    + list.map(([k, r]) => `<button type="button" data-env="${k}" class="${state.key === k ? 'on' : ''}" aria-pressed="${state.key === k}"><b>${esc(r.label)}</b><small>${esc(r.desc)}</small></button>`).join('')).join('');
}
function renderParams() {
  const r = ROOMS[state.key];
  $('#envName').textContent = r ? r.label : t('Ohne Raum');
  $('#envDesc').textContent = r ? (ROOM_CATS[r.cat] + ' · ' + r.desc) : '';
  $('#envParams').innerHTML = !r || !r.params.length ? `<p class="muted small">${esc(r ? t('Diese Vorlage hat keine Regler – Maße danach unter „Raum: Maße, Wände, Farben“ ändern.') : '')}</p>`
    : r.params.map((s) => (s.bool
      ? `<label class="envbool"><input type="checkbox" data-k="${s.k}" ${state.params[s.k] ? 'checked' : ''}> ${esc(s.label)}</label>`
      : `<label class="envnum"><span>${esc(s.label)}</span><input type="range" data-k="${s.k}" min="${s.min}" max="${s.max}" step="${s.step}" value="${state.params[s.k]}"><output>${fmt(state.params[s.k])}</output></label>`)).join('');
}
function choose(key) {
  state.key = key;
  state.params = ROOMS[key] ? roomParams(key) : {};
  renderList(); renderParams(); rebuild(true);
}
function loop() {
  if (!$('#dlgEnv').open) { raf = 0; return; }
  const cam = JSON.stringify(state.venue.camera) + view.mode + JSON.stringify(view.planView || {});
  if (view.dirty || cam !== state.lastCam) { view.dirty = false; state.lastCam = cam; view.draw(performance.now() / 1000); }
  raf = requestAnimationFrame(loop);
}

let wired = false;
function wire() {
  if (wired) return; wired = true;
  const dlg = $('#dlgEnv');
  $('#envList').addEventListener('click', (e) => { const b = e.target.closest('button[data-env]'); if (!b) return; choose(b.dataset.env);
    if (matchMedia('(max-width: 640px)').matches) $('#envRight').scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  $('#envParams').addEventListener('input', (e) => {
    const el = e.target.closest('[data-k]'); if (!el) return;
    const spec = ROOMS[state.key].params.find((s) => s.k === el.dataset.k);
    state.params = roomParams(state.key, { ...state.params, [spec.k]: spec.bool ? el.checked : parseFloat(el.value) });
    const out = el.parentElement.querySelector('output'); if (out) out.textContent = fmt(state.params[spec.k]);
    rebuild(['width', 'depth', 'height', 'naveWidth', 'aisleWidth', 'transeptArm'].includes(spec.k));   /* Maße: Blick neu, sonst behalten */
  });
  $('#envView').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    view.mode = b.dataset.v; view.dirty = true;
    $('#envView').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  });
  dlg.addEventListener('change', (e) => { if (e.target.name === 'envKeep') { state.keep = e.target.value; app.show.fixtures = previewLamps(); view.dirty = true; renderOutside(); } });
  $('#envOk').addEventListener('click', () => {
    const r = state.key === 'empty' ? { key: 'empty' } : { key: state.key, params: { ...state.params }, venue: buildRoom(state.key, state.params), keep: state.keep };
    state.result = r; dlg.close('ok');
  });
  dlg.addEventListener('close', () => { const done = state?.resolve; if (done) { state.resolve = null; done(dlg.returnValue === 'ok' ? state.result : null); } });
}

/**
 * @param {{mode: 'new'|'replace', show?: {fixtures, venue}, key?: string}} o
 * @returns {Promise<null | {key: string, params?: object, venue?: object, keep?: 'keep'|'scale'}>}
 */
export function openEnvDialog(o = {}) {
  wire();
  const dlg = $('#dlgEnv');
  const cur = o.show?.venue?.room?.type;
  state = { mode: o.mode || 'replace', show: o.show || null, keep: 'keep', key: '', params: {}, venue: null, result: null, lastCam: '' };
  $('#envTitle').textContent = state.mode === 'new' ? t('Neues Projekt: Umgebung wählen') : t('Umgebung laden');
  $('#envIntro').textContent = state.mode === 'new'
    ? t('Das neue Projekt beginnt mit dieser Umgebung (Raum und Möbel, noch ohne Lampen). Alles lässt sich später unter Raum ändern.')
    : t('Ersetzt nur den Raum: Maße, Wände, Farben und Möbel. Lampen, Szenen, Gruppen und Layouts bleiben.');
  $('#envLamps').hidden = state.mode !== 'replace';
  $('#envOk').textContent = state.mode === 'new' ? t('Weiter') : t('Übernehmen');
  dlg.querySelectorAll('input[name="envKeep"]').forEach((el) => { el.checked = el.value === 'keep'; });
  if (!view) {
    app = { show: { fixtures: [], venue: normalizeVenue(null) }, store: { get: () => new Uint8Array(512), lastUpdate: 0 }, blackout: false, readOnly: true,
      conflicts: new Set(), selected: null, select() {}, save() {}, fixture: () => null };
    view = new StageView($('#envCanvas'), app);
    view.opts.ambient = 0.5; view.opts.haze = 0; view.opts.labels = false;
    view.mode = '3d';
  }
  $('#envView').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === view.mode));
  choose(o.key && (ROOMS[o.key] || o.key === 'empty') ? o.key : state.mode === 'new' ? 'empty' : (ROOMS[cur] ? cur : 'kleinkunst'));
  if (state.mode === 'replace' && cur && ROOMS[cur] && o.show.venue.room?.params) { state.params = roomParams(cur, o.show.venue.room.params); renderParams(); rebuild(true); }
  return new Promise((resolve) => {
    state.resolve = resolve;
    dlg.showModal();
    requestAnimationFrame(() => { view.resize(); view.dirty = true; $('#envList button.on')?.scrollIntoView({ block: 'nearest' }); });
    if (!raf) raf = requestAnimationFrame(loop);
  });
}
