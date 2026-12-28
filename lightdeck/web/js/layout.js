// LightDeck Console – Einstellungen › Dieses Gerät › Aussehen: Master-Leiste links/rechts, Bühne oben/links/rechts/aus.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Jedes Gerät merkt seine Wahl in localStorage („ldc.layout“). Ein Admin kann eine Vorgabe für alle Geräte auf dem Pult speichern
// (ui.defaults.set, lightdeck/server/ldcapi_uidefaults.cpp, nicht im Projekt). Geräte ohne eigene Wahl übernehmen sie – je Punkt.
// Die zuletzt gelesene Vorgabe liegt zusätzlich in „ldc.layout.server“, damit die Seite schon vor der Verbindung richtig aussieht.
// Wirkung: Klassen am body (lay-master-left, lay-stage-left/right/off). Links/rechts greift nur ab Tablet quer bzw. PC (WIDE, CSS in
// ldc.css „Aussehen“); auf dem Handy und hochkant bleibt die Bühne oben und die Master-Leiste unten. Breite der Bühne: live.js (Griff).
const DEV = 'ldc.layout', SRV = 'ldc.layout.server';
/** erlaubte Werte je Punkt (der erste ist die eingebaute Vorgabe) – gleich wie auf dem Server */
export const LAYOUT_KEYS = { master: ['right', 'left'], stage: ['top', 'left', 'right', 'off'] };
/** ab hier gelten links/rechts (Tablet quer, PC) – gleiche Grenze wie in ldc.css */
export const WIDE = '(min-width: 700px) and (min-aspect-ratio: 1/1)';
export const wideLayout = () => matchMedia(WIDE).matches;

function clean(o) {
  const r = {};
  for (const [k, vals] of Object.entries(LAYOUT_KEYS)) if (vals.includes(o?.[k])) r[k] = o[k];
  return r;
}
function read(key) { try { return clean(JSON.parse(localStorage.getItem(key) || '{}')); } catch { return {}; } }

let device = read(DEV), server = read(SRV);
const listeners = new Set();

/** eigene Wahl dieses Geräts (nur die gesetzten Punkte) */
export const layoutDevice = () => ({ ...device });
/** Vorgabe des Pults (nur die gesetzten Punkte) */
export const layoutServer = () => ({ ...server });
/** was gilt: eigene Wahl vor Vorgabe vor eingebauter Vorgabe */
export function layout() {
  const r = {};
  for (const [k, vals] of Object.entries(LAYOUT_KEYS)) r[k] = device[k] ?? server[k] ?? vals[0];
  return r;
}
/** Bühne gerade seitlich (links/rechts) – nur auf breiten Bildschirmen */
export const stageSide = () => { const s = layout().stage; return (s === 'left' || s === 'right') && wideLayout() ? s : null; };
export function onLayout(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function apply() {
  const l = layout(), b = document.body.classList;
  b.toggle('lay-master-left', l.master === 'left');
  for (const s of ['left', 'right', 'off']) b.toggle('lay-stage-' + s, l.stage === s);
  for (const f of listeners) { try { f(l); } catch (e) { console.error(e); } }
}
/** eigene Wahl ändern, z. B. { stage: 'left' } */
export function setDeviceLayout(patch) {
  device = clean({ ...device, ...patch });
  localStorage.setItem(DEV, JSON.stringify(device));
  apply();
}
/** „Auf Vorgabe zurücksetzen“: eigene Wahl vergessen */
export function resetDeviceLayout() { device = {}; localStorage.removeItem(DEV); apply(); }
/** Vorgabe vom Pult übernehmen (Antwort auf ui.defaults.get oder Ereignis ui.defaults) */
export function setServerLayout(o) {
  const next = clean(o || {});
  if (JSON.stringify(next) === JSON.stringify(server)) return;
  server = next;
  if (Object.keys(server).length) localStorage.setItem(SRV, JSON.stringify(server)); else localStorage.removeItem(SRV);
  apply();
}
/** mit dem Pult verbinden: Vorgabe nach jeder Begrüßung lesen, Änderungen anderer Geräte sofort übernehmen */
export function mountLayout(api) {
  const load = () => api.call('ui.defaults.get').then((r) => setServerLayout(r?.defaults)).catch(() => { /* ältere Fassung ohne Vorgabe */ });
  api.on('hello', load);
  if (api.hello) load();
  api.on('ui.defaults', (d) => setServerLayout(d?.defaults));
  matchMedia(WIDE).addEventListener?.('change', apply);
}

apply();
