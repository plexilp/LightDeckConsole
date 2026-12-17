// LightDeck Console – KI-Assistent (MCP Stufe M3 „Ansehen“) im Browser.
// Neue Datei für LightDeck Console (Apache-2.0). Server: lightdeck/server/ldcmcp_view.cpp.
// - render_3d: Der Server schickt „mcp.snapshot.request“ { id, camera, live, universes } an alle Geräte. Ein sichtbares Gerät
//   (kein Kiosk, Seite im Vordergrund) zeichnet die 3D-Ansicht (sim/stage.js) unsichtbar in einen eigenen Canvas – mit den
//   gegebenen Werten bzw. der aktuellen Ausgabe, ohne die Live-Ansicht zu ändern – und antwortet mit „mcp.snapshot.reply“.
//   Handys und Tablets warten etwas, damit ein PC zuerst antwortet; „mcp.snapshot.done“ beendet die Anfrage auf allen Geräten.
// - preview_live: Ereignis „mcp.preview“ → Hinweis „🤖 KI zeigt gerade: …“ mit Stopp-Knopf (mcp.preview.stop) auf allen Geräten.
import { StageView } from '../sim/stage.js';
import { normalizeVenue } from '../sim/venue.js';
import { t } from './i18n.js';

const SIZE = { w: 1024, h: 640 };
/** Blickwinkel: front = vom Publikum (Standard-Blick des Raums), top = von oben, side = von der Seite (rechts) */
const CAMERAS = {
  front: (v) => Object.assign({}, v.camera),   /* Standard-Blick des Raums (Raum › Blickwinkel als Standard), sonst der des Raum-Typs */
  top: (v) => ({ yaw: 0, pitch: 1.35, dist: Math.max(v.depth * 1.45, v.width * 1.1), tx: 0, ty: 0, tz: v.depth / 2 }),
  side: (v) => ({ yaw: Math.PI / 2, pitch: 0.22, dist: Math.max(v.depth, v.width) * 1.0, tx: 0, ty: Math.min(2.5, v.height / 3), tz: v.depth / 2 }),
};

/** Bild der 3D-Ansicht als data:-URL (PNG, SIZE) – eigener Canvas außerhalb des Bildschirms */
export function renderSnapshot(st, req) {
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:-20000px;top:0;width:${SIZE.w}px;height:${SIZE.h}px;overflow:hidden;pointer-events:none`;
  const canvas = document.createElement('canvas');
  box.appendChild(canvas);
  document.body.appendChild(box);
  try {
    const venue = normalizeVenue(st.show?.venue || null);
    const show = Object.assign({}, st.show, { venue: Object.assign({}, venue, { camera: (CAMERAS[req.camera] || CAMERAS.front)(venue) }) });
    const store = req.live ? st.store : new Map(Object.entries(req.universes || {}).map(([u, a]) => [Number(u), Uint8Array.from(a)]));
    const none = () => {};
    const view = new StageView(canvas, {
      readOnly: true, selected: null, conflicts: new Set(), show, store, blackout: req.live ? !!st.blackout : false, roomEdit: null,
      fixture: (id) => show.fixtures.find((f) => f.id === id), select: none, isSelected: () => false, selection: () => [], toggle: none,
      selectMany: none, setPrimary: none, axis: '', multi: false, onFixtureMoved: none, save: none,
    });
    view.opts.labels = false; view.opts.grid = false; view.opts.haze = 0.6;
    // feste Größe unabhängig vom Gerät (ein Handy mit devicePixelRatio 3 gäbe sonst ein riesiges Bild)
    view.W = SIZE.w; view.H = SIZE.h; view.zoom = 1;
    canvas.width = SIZE.w; canvas.height = SIZE.h;
    view.ctx.setTransform(1, 0, 0, 1, 0, 0);
    view.draw(performance.now() / 1000);
    return canvas.toDataURL('image/png');
  } finally {
    box.remove();
  }
}

/**
 * @param {{api, st, kiosk: boolean}} ctx
 */
export function mountAiView({ api, st, kiosk }) {
  const done = new Set();
  api.on('mcp.snapshot.done', (d) => { done.add(d.id); if (done.size > 50) done.clear(); });
  api.on('mcp.snapshot.request', (req) => {
    if (kiosk || document.hidden || !st.show?.fixtures?.length || !req?.id) return;
    // Handy/Tablet später: ein PC (falls offen) antwortet zuerst und schont das Handy
    const small = Math.min(screen.width, screen.height) < 600, touch = matchMedia('(pointer: coarse)').matches;
    const wait = small ? 1500 : touch ? 500 : 0;
    setTimeout(() => {
      if (done.has(req.id) || document.hidden) return;
      let png;
      try { png = renderSnapshot(st, req); } catch (e) { console.warn('3D-Bild für die KI:', e); return; }
      if (done.has(req.id)) return;
      api.call('mcp.snapshot.reply', { id: req.id, png }).catch(() => {});   // andere Geräte waren schneller: egal
    }, wait);
  });

  // ---- „🤖 KI zeigt gerade: …“ mit Stopp
  const box = document.getElementById('aiPreview');
  let state = null, tick = null;
  const canStop = () => ['operator', 'technician', 'admin'].includes(api.role);
  function render() {
    if (!box) return;
    const left = state?.active ? Math.max(0, Math.round((state.end - Date.now()) / 1000)) : 0;
    box.hidden = !state?.active || left <= 0;
    if (box.hidden) { clearInterval(tick); tick = null; return; }
    box.querySelector('.aiprevtext').textContent = '🤖 ' + t('KI zeigt gerade: {name} (noch {s} s)', { name: state.name, s: left });
    box.querySelector('button').hidden = !canStop();
    if (!tick) tick = setInterval(render, 1000);
  }
  box?.querySelector('button').addEventListener('click', async () => {
    try { await api.call('mcp.preview.stop'); } catch (_) { /* keine Rechte oder schon aus */ }
    state = null; render();
  });
  /* Restzeit vom Server (Sekunden), nicht die Uhrzeit – die Uhr des Geräts kann falsch gehen */
  const take = (d) => { state = d ? Object.assign({}, d, { end: Date.now() + (Number(d.seconds) || 0) * 1000 }) : null; render(); };
  api.on('mcp.preview', take);
  api.on('open', () => api.call('mcp.preview.get').then(take).catch(() => {}));
}
