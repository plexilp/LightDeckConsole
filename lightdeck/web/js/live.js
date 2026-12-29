// LightDeck Console – Bedienen & Live (Tablet/Handy/PC).
// Grundlage: DMX Live aus dem DMX Simulator (MIT), umgestellt auf die API v2 von LightDeck Console (Apache-2.0):
// Pads starten/stoppen Funktionen direkt in der Engine, Master/Blackout/Fader wirken sofort, die Bühne zeigt die echten
// Ausgangswerte (Ereignis universe.values). Layouts stehen im Projekt (Abschnitt <LightDeck>, Schlüssel "layouts").
import { t, tn, lang, LANGS, setLang, locale } from './i18n.js';   // zuerst: lädt die Sprache, bevor andere Module Texte bilden
import { evaluate } from '../sim/fixtures.js';
import { efxPoint } from '../sim/functions.js';
import { DmxStore } from '../sim/sources.js';
import { StageView } from '../sim/stage.js';
import { mountLampSelect } from './lampselect.js';
import { normalizeVenue } from '../sim/venue.js';
import { resolveFixtures } from '../sim/groups.js';
import { parseCommands, describe } from '../sim/voice.js';
import { AUTO_LAYOUT, SIZES, ACTIONS, FADER_KINDS, createLayout, fnItem, faderItem, labelItem, newPage, normalizeLayouts, itemAction, moveItem, uid } from '../sim/layouts.js';
import { LdcClient, ROLE_NAMES } from './ldc.js';
import { loadShow, simulatorExtra, applySimulatorExtra } from './show.js';
import { importSimulatorShow } from './simimport.js';
import { mountCue } from './cue.js';
import { mountSongView } from './songview.js';
import { mountPresentChip } from './presentchip.js';
import { mountShowView } from './showview.js';
import { mountSongIndex } from './songindex.js';
import { mountFnNotes } from './notes.js';
import { mountColorMix } from './colormix.js';
import { mountAiIndex } from './aiindex.js';
import { mountAiView } from './aiview.js';
import { mountTouchGuard } from './touchguard.js';
import { mountHealth } from './health.js';
import { mountNews } from './news.js';
import { mountLive } from './livearea.js';
import { mountSetup } from './setup.js';
import { mountProjects } from './projects.js';
import { mountRoom } from './room.js';
import { mountAccess } from './access.js';
import { mountQuick } from './quick.js';
import { mountConnect } from './connect.js';
import { mountSysLog } from './syslog.js';
import { openPrint } from './print.js';
import { mountFirstSteps } from './firststeps.js';
import { mountAssistants } from './assistants.js';
import { mountMusicAssist } from './musicassist.js';
import { mountMusicShow } from './musicshow.js';
import { mountColorPop } from './colorpop.js';
import { mountAlerts } from './alerts.js';
import { mountCompanion } from './companion.js';   /* Begleitdatei: LightDeck-Daten nach Speichern im originalen QLC+ zurückholen */
import { levelKey } from './lampsources.js';
import { mountHelp } from './help.js';
import { mountUpdate } from './update.js';
import { mountWidgets, normLayouts, isWidget, KEYABLE, RESERVED_KEYS, FREE_COLS } from './widgets.js';
import { folderOf, byFolder, sortedFor } from './listsort.js';
import { fnOptions } from './fnselect.js';
import { mountEmergency } from './emergency.js';
import { mountSmartHomeChip } from './smarthome.js';
import { mountConnState } from './connstate.js';
import { mountOverflow, closeOverflow } from './overflow.js';
import { emptyCard } from './pagekit.js';   /* ⓘ-Hinweise, leere Zustände (Redesign R5) */
import { mountSettings, stageQuality } from './settings.js';
import { layout, stageSide, setDeviceLayout, onLayout, mountLayout } from './layout.js';   /* Aussehen: Master-Leiste, Bühne links/rechts */
import { mountSaveState } from './savestate.js';
import { mountOrient } from './orient.js';
import { uiSelect } from './uiselect.js';
import { dialogs, uiAlert, uiConfirm, uiConfirmChoice, uiPrompt } from './uidialog.js';
import { buildAutoPages, autoSignature, copyAutoPages } from './core/autolayout.js';   /* Layout „Automatisch“ (erzeugte Seiten) */
import { swatchHtml, swatchFiller } from './scenecolor.js';
import { drawPreview } from './mxpreview.js';
import { setJumpChip } from './jumpchip.js';
import { drawerSlots } from './drawer.js';
import { mountStatusFrames } from './statusframes.js';   /* Zustands-Rahmen: Übersteuerung, Blind, Blackout/Vorrang, Überblenden */
import { mountLampFind } from './lampfind.js';   /* 🔎 Lampe finden, 💡 Licht-Test */
import { mountHealthCheck } from './healthcheck.js';   /* ✓ Bereit für die Veranstaltung? */
import { mountGlossary } from './glossary.js';   /* Erklär-Modus: ⓘ an Fachbegriffen, Hilfe › Begriffe */
import { mountMoodPack } from './moodpack.js';   /* ✨ Stimmungs-Paket (Paket 2) */
import { mountRigWizard } from './rigwizard.js';   /* 🪄 In 5 Minuten zum Licht (Paket 2) */
import { mountOpMode } from './opmode.js';   /* 🙋 Bediener-Modus (Paket 3) */
import { mountRemoteAdmin } from './remote.js';   /* 📣 Redner-Fernbedienung einrichten (Paket 3) */
import { mountTemplates } from './templates.js';   /* 📤📥 Projekt-Vorlagen (Paket 4) */
import { mountHistory } from './history.js';   /* 🕘 Änderungs-Verlauf (Paket 4) */

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND = { scene: t('Szene'), chaser: t('Chaser'), efx: t('Effekt'), collection: t('Kollektion'), matrix: t('RGB-Matrix'), show: t('Show'), audio: t('Audio'),
  video: t('Video'), script: t('Skript'), sequence: t('Sequenz'), other: t('Funktion') };
const PREFS = 'ldc.live.v1';
const LAYOUT_PREF = 'ldc.live.layout';   // gewähltes Layout je Browser
let restoringArea = false;              // Bereich nur wegen fehlender Rechte gewechselt: nicht als Wahl merken
const AREA_PREF = 'ldc.area';             // zuletzt gewählter Bereich je Browser
// Kiosk-Modus (Tablet an der Wand): /app/?kiosk=<Layout-ID> zeigt nur dieses Layout, ohne Bereiche und Menü
const KIOSK = new URLSearchParams(location.search).get('kiosk');
if (KIOSK) document.body.classList.add('kiosk');
// Pult am Bildschirm des Pi (?kiosk=pi): wie der Kiosk-Modus, das Layout stellt man von jedem Gerät aus ein (☰ › „Pi-Bildschirm“)
const PULT = KIOSK === 'pi';
if (PULT) document.body.classList.add('pult');

const api = new LdcClient();
const st = {
  show: { fixtures: [], functions: [], groups: [], venue: normalizeVenue(null) },
  store: new DmxStore(),       // Ausgangswerte aus der Engine
  running: {},                 // QLC+-Funktions-ID -> läuft
  intensity: {},               // QLC+-Funktions-ID -> 0..1
  blackout: false,
  gm: 255,
  levels: {},                  // Fader „Lampen/Gruppe“: Schlüssel (Layout-Element) -> 0..255
  filter: 'all',
  prefs: { stage: true, ...JSON.parse(localStorage.getItem(PREFS) || '{}') },
  flashing: null,
  layouts: [],
  layoutId: KIOSK || localStorage.getItem(LAYOUT_PREF) || AUTO_LAYOUT,
  pageId: null,
  editing: false,
  info: null,
  fnList: [],                  // Funktionen aus der Engine (function.list)
  area: KIOSK ? 'play' : (localStorage.getItem(AREA_PREF) || 'play'),
};
const online = () => api.connected;
const canOperate = () => online() && api.can('operator');
const canSetup = () => online() && api.can('technician');

// ------------------------------------------------------------------ Daten
let loading = null, reloadAgain = false;
let layoutsVersion = 0;   // steigt bei jeder Layout-Änderung über Ereignisse; ein älterer Ladevorgang überschreibt sie nicht
// Blickwinkel der 3D-Ansicht je Browser (localStorage), damit er auch nach dem Neuladen der Seite bleibt
let stageHomeMark = null;   // Platz des Raumbilds (#stageHome) – beim Auswählen in der Schublade wandert es dorthin (s. placeStage)
let stageModeBefore = null;   // Ansicht vor dem Einsetzen in ein Raumbild-Element mit eigener Ansicht (s. placeStage)
let showLoadedOnce = false;    // erstes Laden der Show: Blickwinkel aus dem Projekt bzw. Browser, danach den aktuellen behalten
const CAMERA_PREF = 'ldc.camera';
function savedCamera() { try { const c = JSON.parse(localStorage.getItem(CAMERA_PREF) || 'null'); return c && typeof c === 'object' ? c : null; } catch { return null; } }
function rememberCamera() { const c = st.show?.venue?.camera; if (c) localStorage.setItem(CAMERA_PREF, JSON.stringify(c)); }
// Während ein Finger oder die Maustaste unten ist, nicht neu laden/zeichnen – sonst bricht Ziehen ab (Fader, DMX-Plan,
// Gruppen-Raster, Layout) oder ein Tipp geht ins Leere. Nach dem Loslassen wird nachgeholt; hält jemand länger als 8 s, trotzdem.
const pointersDown = new Map();   // pointerId → seit wann
const afterPointer = new Set();
let afterPointerTimer = null;
window.addEventListener('pointerdown', (e) => { pointersDown.set(e.pointerId, performance.now()); }, true);
function flushAfterPointer() {
  clearTimeout(afterPointerTimer); afterPointerTimer = null;
  if (!afterPointer.size) return;
  const todo = [...afterPointer]; afterPointer.clear();
  setTimeout(() => todo.forEach((f) => f()), 30);
}
const pointerEnd = (e) => {
  pointersDown.delete(e.pointerId);
  if (pointersDown.size) return;
  flushAfterPointer();
};
window.addEventListener('pointerup', pointerEnd, true);
window.addEventListener('pointercancel', pointerEnd, true);
// Handy: App gewechselt, Bildschirm gesperrt, Fenster verlässt den Fokus – das Loslassen kommt dann oft nie an.
// Ohne Aufräumen bliebe das Neuladen (auch nach dem Wiederverbinden) liegen, bis wieder jemand tippt.
const pointersLost = () => { if (!pointersDown.size && !afterPointer.size) return; pointersDown.clear(); flushAfterPointer(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pointersLost(); });
document.addEventListener('freeze', pointersLost);   // Android-Chrome: Tab eingefroren
window.addEventListener('blur', pointersLost);
/** true = aufgeschoben (läuft nach dem Loslassen, spätestens nach 8 s) */
function deferWhilePointer(fn) {
  if (!pointersDown.size) return false;
  if (performance.now() - Math.min(...pointersDown.values()) > 8000) { pointersDown.clear(); return false; }
  afterPointer.add(fn);
  if (!afterPointerTimer) afterPointerTimer = setTimeout(() => { pointersDown.clear(); flushAfterPointer(); }, 8000);
  return true;
}

async function reloadShow() {
  if (deferWhilePointer(reloadShow)) return;
  if (loading) { reloadAgain = true; return loading; }
  loading = (async () => {
    try {
      const v = layoutsVersion;
      const { show, extra } = await loadShow(api);
      // noch nicht gespeicherte Raum-Änderungen nicht verlieren
      if (roomArea.pending) applySimulatorExtra(show, simulatorExtra(st.show));
      // Blickwinkel der 3D-Ansicht behalten (gedreht/gezoomt in diesem Browser) – sonst springt er bei jedem Neuladen zurück
      // beim Öffnen bzw. Neuladen der Seite: gespeicherter Start-Blickwinkel des Projekts (Bereich Raum › „⌂ Als Start-Blickwinkel“)
      // (vor dem ersten Laden hat st.show nur die Bühnen-Vorgabe – die darf den Blickwinkel des Projekts nicht überschreiben)
      // LightDeck Console: anderer Raum (Beispiel, neue Umgebung) → dessen eigener Blickwinkel statt des alten
      const ov = st.show?.venue, nv = show.venue;
      const sameRoom = ov && nv && ov.preset === nv.preset && ov.width === nv.width && ov.depth === nv.depth && ov.height === nv.height;
      const cam = showLoadedOnce ? (sameRoom ? ov.camera : null) : (show.venue?.homeCamera || savedCamera());
      showLoadedOnce = true;
      if (cam && show.venue?.camera) Object.assign(show.venue.camera, cam);
      st.show = show;
      // nicht übernehmen, wenn inzwischen eine eigene Änderung dazukam oder noch auf das Speichern wartet (sonst überschreibt der alte
      // Stand vom Server die Änderung, und das verzögerte Speichern schickt dann den alten Stand)
      st.layoutLive = extra.layoutLive || {};
      st.autoSrc = { songs: extra.songs || [], audio: extra.audioTriggers || null };   // Layout „Automatisch“: Lieder und Licht nach Musik
      st.chgroups = await api.call('chgroup.list').catch(() => []);   // Kanalgruppen für Fader „Kanäle“
      if (v === layoutsVersion && !savePending && !layoutsUnsaved) {
        // Stand mit Revision holen (Grundlage für das Speichern mit Konfliktschutz)
        const r = await api.call('project.extra.get', { key: 'layouts' }).catch(() => null);
        // während des Holens geändert (Antippen, Bearbeiten – im langsamen WLAN dauert das): die eigene Änderung gewinnt,
        // das Speichern mit Konfliktschutz führt sie mit dem Stand des Servers zusammen
        if (v === layoutsVersion && !savePending && !layoutsUnsaved) {
          st.layouts = normLayouts((r ? r.value : extra.layouts) || [], normalizeLayouts);
          setLayoutsBase(st.layouts, r?.rev ?? null);
        }
      } else if (layoutsUnsaved && !savePending) {
        layoutsVersion++; doSaveLayouts();   // nach Verbindungsabbruch: eigene Änderung jetzt senden (wird ggf. zusammengeführt)
      }
      await loadPiLayout();
      takeDemoLayout();
      if (st.layoutId !== AUTO_LAYOUT && !curLayout()) st.layoutId = AUTO_LAYOUT;
      await refreshState();
      liveUnis = [...new Set(st.show.fixtures.map((f) => f.universe))];
      syncLiveSubs();
      buildPads();
      await cueArea.refresh();
      liveArea.refresh();
      roomArea.refresh();
      window.dispatchEvent(new Event('ldc:show'));   /* neue Show: Farbfelder der Szenen (scenecolor.js) */
    } catch (e) {
      if (e.code !== 'closed') banner(t('Show konnte nicht geladen werden: {error}', { error: e.message }), 'bad');
    }
  })();
  await loading;
  loading = null;
  if (reloadAgain) { reloadAgain = false; return reloadShow(); }
}
async function refreshState() {
  const [list, eng] = await Promise.all([api.call('function.list'), api.call('engine.get')]);
  st.running = {}; st.intensity = {}; st.fnList = list;
  for (const f of list) { st.running[f.id] = f.running; st.intensity[f.id] = f.intensity ?? 1; }
  st.blackout = !!eng.blackout; st.gm = eng.grandMaster ?? 255; st.levels = eng.levels || {};
  quick.setActive(eng.overrides);
  st.overrides = new Set(eng.overrides || []);
  st.ovInfo = new Map(Object.entries(eng.overrideInfo || {}));   // je Übersteuerung: Reihenfolge (seq, LTP) und Kanäle
  api.call('project.info').then((i) => { $('#unsaved').hidden = !(i.modified && api.can('technician')); }).catch(() => {});
  if (!fader.dragging) setMaster(st.gm, false);
}
// Nach einem gescheiterten Befehl: echten Zustand vom Server holen und anzeigen (die Anzeige war schon „optimistisch“ umgestellt)
let resyncTimer = null;
function resync() {
  clearTimeout(resyncTimer);
  resyncTimer = setTimeout(() => {
    if (!api.connected) return;   // beim Wiederverbinden wird ohnehin alles neu geladen
    faderHold.clear();
    refreshState().then(() => { updatePads(); updateFaders(); widgets?.update?.(); }).catch(() => {});
  }, 150);
}
// Übersteuerungen (Schnellzugriff, Kanaltest, Paletten-Vorschau, Blinken) für den Bereich „Live“ mitführen
api.on('engine.override', (d) => {
  st.overrides ||= new Set(); st.ovInfo ||= new Map();
  if (d.active) { st.overrides.add(d.key); if (d.values) st.ovInfo.set(d.key, { seq: d.seq, values: d.values }); }
  else { st.overrides.delete(d.key); st.ovInfo.delete(d.key); }
  updateFaders(); frames?.update(); widgets?.update?.();
});
let reloadTimer = null;
const scheduleReload = (ms = 250) => { clearTimeout(reloadTimer); reloadTimer = setTimeout(reloadShow, typeof ms === 'number' ? ms : 250); };

// ------------------------------------------------------------------ Farben der Pads
/** mittlere Lichtfarbe einer Szene, berechnet wie auf der Bühne */
function sceneColor(scene) {
  if (!scene) return null;
  const bufs = new Map();
  const used = [];
  for (const f of st.show.fixtures) {
    const vals = scene.values[f.id];
    if (!vals) continue;
    let buf = bufs.get(f.universe);
    if (!buf) { buf = new Uint8Array(512); bufs.set(f.universe, buf); }
    f.channels.forEach((c, i) => { const a = f.address - 1 + i; if (a < 512) buf[a] = vals[i] ?? (c.role === 'dimmer' ? 255 : 0); });
    used.push(f);
  }
  let r = 0, g = 0, b = 0, w = 0, peak = 0;
  for (const f of used) {
    const s = evaluate(f, bufs.get(f.universe), 0.05); // t ohne Strobe-Blitz
    for (const h of s.heads) { r += h.rgb[0] * h.intensity; g += h.rgb[1] * h.intensity; b += h.rgb[2] * h.intensity; w += h.intensity; peak = Math.max(peak, h.intensity); }
  }
  if (w < 0.01) return null;
  const m = Math.max(r, g, b, 1e-6);
  return { rgb: [r / m, g / m, b / m].map((v) => Math.round(40 + v * 215)), level: peak };
}
const css = (c, a = 1) => (c ? `rgba(${c.rgb[0]},${c.rgb[1]},${c.rgb[2]},${a})` : `rgba(140,150,170,${a})`);

function padStyle(f) {
  const scenes = new Map(st.show.functions.filter((x) => x.type === 'scene').map((x) => [x.id, x]));
  if (f.type === 'scene') { const c = sceneColor(f); return { c, bg: `linear-gradient(160deg, ${css(c, 0.55)}, ${css(c, 0.12)})` }; }
  if (f.type === 'chaser') {
    const cols = f.steps.map((s) => sceneColor(scenes.get(s.scene)));
    const c = cols.find(Boolean) || null;
    const stops = cols.length ? cols.map((x, i) => `${css(x, 0.5)} ${Math.round((i / Math.max(1, cols.length - 1)) * 100)}%`).join(', ') : `${css(null, 0.3)} 0%, ${css(null, 0.1)} 100%`;
    return { c, bg: `linear-gradient(110deg, ${stops})` };
  }
  return { c: { rgb: [90, 230, 150] }, bg: 'linear-gradient(160deg, rgba(60,190,120,.35), rgba(30,80,60,.15))' };
}
function efxIcon(f) {
  const pts = [];
  for (let k = 0; k <= 64; k++) { const [x, y] = efxPoint(f, (k / 64) * 2 * Math.PI); pts.push(`${(x / 255 * 40).toFixed(1)},${(40 - y / 255 * 40).toFixed(1)}`); }
  return `<svg class="ico" viewBox="-2 -2 44 44"><polyline points="${pts.join(' ')}"/></svg>`;
}

// ------------------------------------------------------------------ Layouts
const curLayout = () => st.layouts.find((l) => l.id === st.layoutId) || null;
// ---- Layout „Automatisch“ (AUTO_LAYOUT): Seiten aus dem Projekt erzeugt (core/autolayout.js), nicht bearbeitbar. Neu erzeugt nur, wenn
// sich Funktionen, Ordner, Gruppen, Lieder oder Regeln für Licht nach Musik ändern (Signatur) – sonst bleiben dieselben Objekte.
// Neu geladen wird die Show gebündelt (scheduleReload nach function.list, group.list, project.extra …), danach zeichnet buildPads.
let autoCache = { sig: null, pages: [] };
const AUTO_NAMES = () => ({ all: t('Alle Funktionen'), moods: t('Stimmungen'), effects: t('Effekte'), groups: t('Gruppen'), cues: t('Abläufe & Shows'), music: t('Musik') });
function autoPages() {
  const src = { functions: st.show.functions, groups: st.show.groups || [], songs: st.autoSrc?.songs, audio: st.autoSrc?.audio, folderOf: (f) => folderOf(f, st.fnList) };
  const sig = autoSignature(src) + String(lang);
  if (sig !== autoCache.sig) {
    const names = AUTO_NAMES();
    const pages = buildAutoPages(src, { scenes: t('Szenen'), song: '🎵 {title}', matrix: t('RGB-Muster'), sequence: t('Sequenzen'), efx: t('Bewegungen'),
      collection: t('Kollektionen'), chasers: t('Abläufe'), shows: t('Shows'), targets: t('Was die Musik startet'), brightness: t('Helligkeit'), color: t('Farbe'), audio: t('Licht nach Musik') });
    autoCache = { sig, pages: pages.map((p) => ({ ...p, name: names[p.kind] })) };
    st.autoBuilds = (st.autoBuilds || 0) + 1;   // für Tests: wie oft neu erzeugt
  }
  return autoCache.pages;
}
const isAuto = () => st.layoutId === AUTO_LAYOUT && !curLayout();
/** Seiten des gewählten Layouts (eigenes oder automatisch) */
const curPages = () => curLayout()?.pages || (isAuto() ? autoPages() : []);
const curPage = () => { const l = curLayout(); if (!l) { if (!isAuto()) return null; const ps = autoPages(); return ps.find((p) => p.id === st.pageId) || ps[0]; } return l.pages.find((p) => p.id === st.pageId) || l.pages[0]; };
const fnById = (id) => st.show.functions.find((f) => f.id === id);
/** sichtbare Elemente: eigenes Layout (aktuelle Seite), Seite des Layouts „Automatisch“ oder alle Funktionen (mit Filter) */
function visibleItems() {
  const page = curPage();
  if (page && page.kind !== 'all') return page.items;
  return st.show.functions.filter((f) => st.filter === 'all' || f.type === st.filter).map((f) => ({ id: 'auto-' + f.id, type: 'fn', fn: f.id, auto: true }));
}
const itemById = (id) => visibleItems().find((it) => it.id === id);

// ------------------------------------------------------------------ Freie Anordnung (Seiten-Einstellung „frei anordnen“)
// Elemente stehen an festen Stellen in einem feinen Raster (FREE_COLS Spalten × 10-px-Zeilen), Lücken erlaubt.
// Position je Element in l.place = { id: [Spalte, Zeile, Breite, Höhe] }. Am Handy (schmal) rücken sie in Leserichtung zusammen.
const FREE_ROW = 10, FREE_GAP = 6;
const narrowMq = matchMedia('(max-width: 640px)');
narrowMq.addEventListener?.('change', () => buildPads());
const isFreePage = () => !!(curLayout() && curPage() && pageOpts().free);
// Kleinere Bildschirme als beim Bearbeiten (l.designW): „verkleinern“ (Standard), „umbrechen“ (wie am Handy) oder „seitlich schieben“
const smallMode = () => curLayout()?.small || 'scale';
const freeOn = () => {
  if (!isFreePage()) return false;
  const m = smallMode(), l = curLayout();
  if (narrowMq.matches) return m === 'scroll' && !!l?.designW && !st.editing;
  if (m === 'wrap' && !st.editing && l?.designW) return (($('#pads')?.parentElement?.clientWidth || innerWidth) - 4) >= l.designW * 0.8;
  return true;
};
/** frei angeordnet und schmaler als beim Bearbeiten: verkleinern (zoom) bzw. Originalbreite mit Wischen */
function applyFreeScale(box, free) {
  box.style.zoom = ''; box.style.width = ''; box.style.height = ''; box.style.flex = ''; box.style.gridTemplateColumns = '';
  box.classList.remove('scaled', 'hscroll');
  const l = curLayout();
  if (!free || st.editing || !l?.designW) return;
  const host = box.parentElement, avail = host.clientWidth - 4;
  if (avail >= l.designW - 8) return;
  if (smallMode() === 'scroll' || (narrowMq.matches && smallMode() === 'scroll')) {
    box.style.gridTemplateColumns = `repeat(${FREE_COLS}, ${((l.designW - FREE_GAP * (FREE_COLS - 1)) / FREE_COLS).toFixed(2)}px)`;
    box.classList.add('hscroll');
    return;
  }
  const k = Math.max(0.3, avail / l.designW);
  const top = box.getBoundingClientRect().top - host.getBoundingClientRect().top;
  box.style.flex = 'none';
  box.style.width = l.designW + 'px';
  box.style.height = Math.max(100, (host.clientHeight - top) / k) + 'px';
  box.style.zoom = String(k);
  box.classList.add('scaled');
}
// Fenstergröße geändert: „frei“ ↔ „umbrechen“ kann wechseln (dann neu aufbauen), sonst nur die Verkleinerung anpassen
new ResizeObserver(() => {
  const b = $('#pads'); if (!b || !isFreePage()) return;
  if (freeOn() !== b.classList.contains('free')) { padsSig = ''; buildPads(); }
  else if (b.classList.contains('free')) applyFreeScale(b, true);
}).observe(document.querySelector('#pads')?.parentElement || document.body);
/** Leserichtung: erst Zeile, dann Spalte; ohne Position ans Ende (Reihenfolge bleibt) */
const byPlace = (place) => (a, b) => { const A = place?.[a.id], B = place?.[b.id]; if (!A || !B) return (!A) - (!B); return A[1] - B[1] || A[0] - B[0]; };
function freeStep() {
  const box = $('#pads'), cs = getComputedStyle(box);
  const w = box.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
  return { x: (w + FREE_GAP) / FREE_COLS, y: FREE_ROW + FREE_GAP };
}
/** Standardgröße eines Elements im feinen Raster (etwa wie im normalen Raster) */
function freeSize(it, step) {
  if (it.type === 'label') return [FREE_COLS, 3];
  const one = Math.max(2, Math.min(FREE_COLS, Math.round((150 + FREE_GAP) / step.x)));
  const size = it.size || (it.type === 'fader' ? 't' : 's');
  const w = size === 'w' || size === 'b' ? Math.min(FREE_COLS, one * 2) : one;
  const h = size === 't' || size === 'b' ? 14 : 7;
  return [w, h];
}
/** Elemente ohne Position unten anfügen (nebeneinander, dann neue Zeile) – gibt die Positionen zurück */
function fillPlaces(l, page, step = freeStep()) {
  const place = { ...(l.place || {}) };
  let bottom = 0;
  for (const it of page.items) { const p = place[it.id]; if (p) bottom = Math.max(bottom, p[1] + p[3] - 1); }
  let x = 1, y = bottom + 1, rowH = 0;
  for (const it of page.items) {
    if (place[it.id]) continue;
    const [w, h] = freeSize(it, step);
    if (it.type === 'label' || x + w - 1 > FREE_COLS) { if (x > 1) { y += rowH + 1; x = 1; rowH = 0; } }
    place[it.id] = [x, y, w, h];
    if (it.type === 'label') { y += h + 1; x = 1; rowH = 0; } else { x += w + 1; rowH = Math.max(rowH, h); }
  }
  return place;
}
/**
 * Element an eine andere Stelle setzen: vor/hinter ein anderes Element bzw. direkt unter eine Überschrift.
 * Normale Seite: Reihenfolge ändern. Frei angeordnete Seite: Position ändern – das Element kommt an die Stelle, alles
 * dahinter (gleiche Zeile rechts davon und alle Zeilen darunter) rückt nach unten. So stimmt auch die Leserichtung am Handy.
 */
function relocate(it, to, after) {
  const l = curLayout(), pg = curPage(); if (!l || !pg || !to || to === it) return false;
  if (!isFreePage()) {
    pg.items.splice(pg.items.indexOf(it), 1);
    pg.items.splice(pg.items.indexOf(to) + (after ? 1 : 0), 0, it);
    return true;
  }
  const place = fillPlaces(l, pg), me = place[it.id]; if (!me || !place[to.id]) return false;
  const [w, h] = [me[2], me[3]];
  // „hinter X“ = „vor dem nächsten Element in Leserichtung“; gibt es keins, ganz unten anfügen
  const order = pg.items.filter((x) => x !== it).sort(byPlace(place));
  const before = after ? order[order.indexOf(to) + 1] : to;
  let row, col;
  if (before) { [col, row] = place[before.id]; }
  else { row = Math.max(0, ...order.map((x) => place[x.id][1] + place[x.id][3])) + 2; col = 1; }
  col = Math.max(1, Math.min(FREE_COLS - w + 1, col));
  delete place[it.id];
  const ids = new Set(pg.items.map((x) => x.id));
  for (const [id, p] of Object.entries(place)) if (ids.has(id) && (p[1] > row || (p[1] === row && p[0] >= col))) place[id] = [p[0], p[1] + h + 1, p[2], p[3]];
  place[it.id] = [col, row, w, h];
  l.place = place;
  return true;
}
/** Elemente der Seite in der Reihenfolge, wie man sie liest (frei: nach Position) */
const readingOrder = () => { const pg = curPage(); if (!pg) return []; return isFreePage() ? [...pg.items].sort(byPlace(fillPlaces(curLayout(), pg))) : pg.items; };

/** jetzige Anordnung (normales Raster) ausmessen und als freie Positionen übernehmen – beim Umschalten sieht alles gleich aus */
function measurePlaces(l, page) {
  const box = $('#pads'), br = box.getBoundingClientRect(), cs = getComputedStyle(box), step = freeStep();
  const ox = br.left + parseFloat(cs.paddingLeft || 0), oy = br.top + parseFloat(cs.paddingTop || 0) - box.scrollTop;
  const place = { ...(l.place || {}) };
  for (const it of page.items) {
    const el = box.querySelector(`[data-item="${CSS.escape(it.id)}"]`); if (!el) continue;
    const r = el.getBoundingClientRect();
    // Anfang und Ende getrennt auf das feine Raster runden (Breite = Ende − Anfang) – so überlappen Nachbarn nie
    const c = Math.max(1, Math.min(FREE_COLS, Math.round((r.left - ox) / step.x) + 1));
    const cEnd = Math.max(c, Math.min(FREE_COLS, Math.round((r.right - ox + FREE_GAP) / step.x)));
    const w = cEnd - c + 1;
    const row = Math.max(1, Math.round((r.top - oy) / step.y) + 1);
    const rEnd = Math.max(row, Math.round((r.bottom - oy + FREE_GAP) / step.y));
    const h = rEnd - row + 1;
    place[it.id] = [c, row, w, h];
  }
  return place;
}

let saveTimer = null, savePending = false;
// ---- Layouts speichern mit Konfliktschutz (V5) und ohne Verlust bei Verbindungsabbruch (V7)
// layoutsBase: der Stand vom Server, auf dem die eigenen Änderungen beruhen (je Layout als JSON), layoutsRev: seine Revision.
// Beim Speichern prüft der Server die Revision; hat ein anderes Gerät inzwischen gespeichert, werden die Layouts je Layout
// zusammengeführt: eigene Änderungen auf den neuen Server-Stand, fremde Änderungen bleiben erhalten.
let layoutsBase = new Map(), layoutsRev = null, layoutsUnsaved = false, layoutsStale = false;
const lkey = (l) => JSON.stringify(l);
function setLayoutsBase(list, rev) { layoutsBase = new Map(list.map((l) => [l.id, lkey(l)])); layoutsRev = rev ?? null; if (!savePending) rememberLayouts(); }
/** eigene Änderungen (gegenüber layoutsBase) auf den Server-Stand `server` anwenden; Rückgabe: Namen doppelt geänderter Layouts */
function mergeLayouts(server) {
  const local = new Map(st.layouts.map((l) => [l.id, l]));
  const out = [], clash = [];
  for (const sv of server) {
    const b = layoutsBase.get(sv.id), lo = local.get(sv.id);
    if (!lo) {
      if (b === undefined) out.push(sv);                       // auf dem anderen Gerät neu angelegt
      else if (lkey(sv) !== b) { out.push(sv); clash.push(sv.name); }   // hier gelöscht, dort geändert: behalten
      continue;                                                // hier gelöscht
    }
    if (b !== undefined && lkey(lo) === b) { out.push(sv); continue; }  // hier unverändert: Server-Stand
    if (b !== undefined && lkey(sv) !== b) clash.push(lo.name);         // beide geändert: eigene Fassung gilt
    out.push(lo);
  }
  const srvIds = new Set(server.map((l) => l.id));
  for (const lo of st.layouts) {
    if (srvIds.has(lo.id)) continue;
    const b = layoutsBase.get(lo.id);
    if (b !== undefined && lkey(lo) === b) continue;   // dort gelöscht, hier unverändert
    out.push(lo);                                       // hier neu (oder dort gelöscht, hier geändert)
  }
  st.layouts = out;
  return clash;
}
// ---- Rückgängig/Wiederholen im Layout-Editor: Stand vor jeder Änderung (höchstens 50)
const layoutUndo = [], layoutRedo = [];
let layoutSnap = null;   // Stand nach der letzten eigenen Änderung bzw. nach dem Laden
const snapLayouts = () => JSON.stringify(st.layouts);
function rememberLayouts() { layoutSnap = snapLayouts(); }
function layoutHistory(dir) {
  const from = dir < 0 ? layoutUndo : layoutRedo, to = dir < 0 ? layoutRedo : layoutUndo;
  if (!from.length) { banner(dir < 0 ? t('Nichts zum Rückgängigmachen.') : t('Nichts zum Wiederholen.')); setTimeout(() => banner(''), 1500); return; }
  to.push(snapLayouts());
  st.layouts = JSON.parse(from.pop());
  if (!curLayout() && st.layoutId !== AUTO_LAYOUT) st.layoutId = AUTO_LAYOUT;
  layoutSnap = snapLayouts();
  saveLayouts(true); buildPads(); updateUndoButtons();
}
function updateUndoButtons() {
  const u = document.querySelector('#editBar [data-e="undo"]'), r = document.querySelector('#editBar [data-e="redo"]');
  if (u) u.disabled = !layoutUndo.length; if (r) r.disabled = !layoutRedo.length;
}
const placeSigs = new Map();   // Layout → zuletzt gespeicherte Positionen (s. saveLayouts)
function saveLayouts(fromHistory = false) {
  // frei angeordnet und gerade bearbeitet: Breite merken, für die das Layout gebaut ist (kleinere Bildschirme verkleinern danach)
  // – nur wenn sich Positionen geändert haben (eine Einstellung am kleinen Bildschirm ändert die Bezugsbreite nicht)
  if (st.editing && isFreePage() && !narrowMq.matches) {
    const l = curLayout(), w = Math.round($('#pads')?.clientWidth || 0), sig = JSON.stringify(l?.place || {});
    if (l && w >= 320 && (!l.designW || (placeSigs.has(l.id) && placeSigs.get(l.id) !== sig))) l.designW = w;
    if (l) placeSigs.set(l.id, sig);
  }
  if (!fromHistory) {
    const now = snapLayouts();
    if (layoutSnap !== null && layoutSnap !== now) { layoutUndo.push(layoutSnap); if (layoutUndo.length > 50) layoutUndo.shift(); layoutRedo.length = 0; }
    layoutSnap = now; updateUndoButtons();
  }
  savePending = true;
  layoutsVersion++; // ein gerade laufender Ladevorgang darf die eigene Änderung nicht überschreiben
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => doSaveLayouts(), 400);
}
async function doSaveLayouts(attempt = 0) {
  savePending = true;
  try {
    // Stand ohne Revision (Laden mit Revision scheiterte, z. B. als Gast geladen und dann angemeldet): erst den Stand des Servers holen
    // und die eigenen Änderungen darauf anwenden – sonst überschriebe dieses Speichern ohne Konfliktschutz die Änderung eines anderen Geräts
    if (layoutsRev === null) {
      const r0 = await api.call('project.extra.get', { key: 'layouts' }).catch(() => null);
      if (r0 && r0.rev !== undefined && r0.rev !== null) {
        const server = normLayouts(r0.value || [], normalizeLayouts);
        mergeLayouts(server);
        setLayoutsBase(server, r0.rev);
      }
    }
    const sent = st.layouts;
    const r = await api.call('project.extra.set', { key: 'layouts', value: sent, ...(layoutsRev !== null ? { ifRev: layoutsRev } : {}) });
    setLayoutsBase(sent, r.rev);
    layoutsUnsaved = false;
  } catch (e) {
    if (e.code === 'conflict' && attempt < 3 && e.data) {
      const server = normLayouts(e.data.value || [], normalizeLayouts);
      const clash = mergeLayouts(server);
      setLayoutsBase(server, e.data.rev);
      buildPads();
      if (clash.length) banner(t('Auch auf einem anderen Gerät geändert: {names} – deine Fassung gilt, die übrigen Änderungen bleiben erhalten.', { names: clash.join(', ') }));
      return doSaveLayouts(attempt + 1);
    }
    if (e.code === 'closed' || e.code === 'timeout') { layoutsUnsaved = true; banner(t('Layout noch nicht gespeichert – wird gesendet, sobald die Verbindung wieder steht.'), 'bad'); }
    else banner(t('Layout nicht gespeichert: {error}', { error: e.message }), 'bad');
  } finally {
    savePending = false;
  }
  if (layoutsStale && !st.editing) refreshLayouts();
}
/** Layouts vom Server holen (nach einem Ereignis eines anderen Geräts); eigene, noch nicht gespeicherte Änderungen bleiben */
async function refreshLayouts() {
  if (deferWhilePointer(refreshLayouts)) return;
  layoutsStale = false;
  const v = ++layoutsVersion;
  try {
    const r = await api.call('project.extra.get', { key: 'layouts' });
    if (v !== layoutsVersion || savePending) { layoutsStale = true; return; }
    const server = normLayouts(r.value || [], normalizeLayouts);
    const dirty = st.layouts.some((l) => layoutsBase.get(l.id) !== lkey(l)) || [...layoutsBase.keys()].some((id) => !st.layouts.some((l) => l.id === id));
    if (dirty) { mergeLayouts(server); setLayoutsBase(server, r.rev); saveLayouts(); }
    else { st.layouts = server; setLayoutsBase(server, r.rev); }
    if (st.layoutId !== AUTO_LAYOUT && !curLayout()) st.layoutId = AUTO_LAYOUT;
    buildPads();
  } catch {
    // Zeitüberschreitung (Server beschäftigt): später erneut, sonst zeigte dieses Gerät die Änderung des anderen nie
    layoutsStale = true;
    setTimeout(() => { if (layoutsStale && api.connected && !savePending && !st.editing) refreshLayouts(); }, 3000);
  }
}
/** nach dem Laden eines Beispiels dessen Layout zeigen (sonst bliebe z. B. „Alle Funktionen (automatisch)“ und Seiten wie „Effekte“ unsichtbar) */
let demoLayout = null;
function takeDemoLayout() {
  if (!demoLayout || KIOSK || !st.layouts.some((l) => l.id === demoLayout)) return false;
  st.layoutId = demoLayout; localStorage.setItem(LAYOUT_PREF, demoLayout); st.pageId = null; demoLayout = null;
  return true;
}
function chooseLayout(id) {
  if (KIOSK) return; // im Kiosk-Modus fest
  st.layoutId = id; localStorage.setItem(LAYOUT_PREF, id);
  st.pageId = null;
  buildPads();
}

function renderLayoutBar() {
  const sel = $('#layoutSel');
  sel.innerHTML = `<option value="${AUTO_LAYOUT}">${t('Automatisch')}</option>` +
    st.layouts.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('') + (canSetup() ? `<option value="__new">${t('+ Neues Layout …')}</option>` : '');
  sel.value = st.layoutId;
  if (isAuto() && st.editing) st.editing = false;   // „Automatisch“ lässt sich nicht bearbeiten
  const l = curLayout(), auto = isAuto(), pages = curPages();
  $('#filters').hidden = !!l || curPage()?.kind !== 'all';
  const pb = $('#pageBar');
  pb.hidden = !(l || auto) || (pages.length < 2 && !st.editing);
  if (l || auto) {
    const pg = curPage();
    pb.innerHTML = pages.map((p) => `<button data-page="${p.id}" class="${p.id === pg.id ? 'on' : ''}">${esc(p.name)}</button>`).join('')
      + (auto ? `<span class="autohint" title="${t('Diese Seiten entstehen automatisch aus dem Projekt und bleiben aktuell. Zum Bearbeiten „⧉ Als Layout kopieren“.')}">ⓘ ${t('automatisch')}</span>` : '');
  }
  pb.classList.toggle('auto', auto);
  document.body.classList.toggle('editing', st.editing);
  $('#editBar').hidden = !st.editing;
  if (st.editing) { const o = pageOpts(); $('#pgSolo').checked = !!o.solo; $('#pgFree').checked = !!o.free; $('#pgFade').value = Number.isFinite(o.fade) ? String(o.fade) : ''; $('#pgSmallWrap').hidden = !o.free; $('#pgAuto').checked = !!l && l.autoScenes === curPage()?.id; $('#pgSmall').value = l?.small || 'scale'; $('#pgDesignW').textContent = t('gebaut für {w} px · ↔ diese Breite', { w: l?.designW || '–' }); }
  $('#tEdit').classList.toggle('on', st.editing);
  $('#tEdit').setAttribute('aria-pressed', String(!!st.editing));
  $('#tEdit').hidden = !canSetup() || isAuto();
  $('#tAutoCopy').hidden = !canSetup() || !isAuto() || !!KIOSK;   // „Automatisch“ lässt sich nicht bearbeiten – kopieren statt ✎
  $('#tSnap').hidden = !canSetup();
}

// ------------------------------------------------------------------ Pads
// Kacheln nur neu aufbauen, wenn sich ihr Inhalt wirklich ändert (sonst flackern sie bei jeder Änderung irgendwo im Projekt,
// z. B. Farbe im RGB-Muster oder Tempo – der Server meldet dann „Funktion geändert“ und die Show wird neu geladen)
let padsSig = '';
// ---- Pult am Pi: freigegebene Layouts (☰ › „Fürs Pult freigeben“, Projekt-Einstellung pultLayouts); das Pult schaltet nur zwischen diesen um
const PULT_PREF = 'ldc.pult.layout';
const layoutExists = (id) => id === AUTO_LAYOUT || st.layouts.some((l) => l.id === id);
/** freigegebene Layouts, die es (noch) gibt */
const pultList = () => (st.pultLayouts || []).filter(layoutExists);
/** Layout des Pults: zuletzt am Pult gewähltes (falls freigegeben), sonst das erste freigegebene, sonst das erste eigene, sonst „Alle Funktionen“ */
function pultLayout() {
  const list = pultList(), last = localStorage.getItem(PULT_PREF);
  if (list.length) return list.includes(last) ? last : list[0];
  return st.layouts[0]?.id || AUTO_LAYOUT;
}
async function loadPiLayout() {
  try {
    const [r, old] = await Promise.all([api.call('project.extra.get', { key: 'pultLayouts' }), api.call('project.extra.get', { key: 'piLayout' })]);
    // früher ein einzelnes Layout (piLayout) – wird als freigegebenes Layout übernommen
    st.pultLayouts = Array.isArray(r.value) ? r.value.map(String) : (typeof old.value === 'string' ? [old.value] : []);
  } catch { /* ohne Verbindung */ }
  updatePultMenu();
}
function updatePultMenu() {   // Kiosk-Fenster offen: Haken „am Bildschirm des Pi“ nachführen
  const c = document.getElementById('cnPi'); if (c) c.checked = (st.pultLayouts || []).includes(st.layoutId);
}
/** Kiosk: Auswahl der freigegebenen Layouts als Dropdown oben neben der Anmeldung (spart auf kleinen Bildschirmen eine Zeile) */
function renderPultBar() {
  const sel = $('#pultSel'); if (!sel) return;
  const list = pultList();
  sel.hidden = !PULT || list.length < 2;
  if (sel.hidden) return;
  const name = (id) => (id === AUTO_LAYOUT ? t('Automatisch') : st.layouts.find((l) => l.id === id)?.name || id);
  sel.innerHTML = list.map((id) => `<option value="${esc(id)}" ${id === st.layoutId ? 'selected' : ''}>▦ ${esc(name(id))}</option>`).join('');
}
function buildPads() {
  if (PULT) st.layoutId = pultLayout();
  renderPultBar(); updatePultMenu();
  parkStage();   // liegt das Raumbild in einem Element, vor dem Neuzeichnen zurückholen (sonst ginge es mit unter)
  try { buildPadsInner(); } finally { placeStage(); }
}
function buildPadsInner() {
  if (st.editing) { const o = pageOpts(); $('#pgSolo').checked = !!o.solo; $('#pgFade').value = Number.isFinite(o.fade) ? String(o.fade) : ''; }
  renderLayoutBar();
  const box = $('#pads');
  // ohne Verbindung: den zuletzt bekannten Stand grau und gesperrt stehen lassen (body.offline), nur ohne jeden Stand den Hinweis
  if (!online() && !(api.hello && st.show.functions.length)) { padsSig = ''; box.innerHTML = `<div class="empty">${t('Keine Verbindung zu LightDeck Console …')}</div>`; return; }
  if (!st.show.functions.length && !curLayout()) {
    padsSig = '';
    box.innerHTML = `<div class="empty">${emptyCard({ icon: '🎛', title: t('Noch nichts zum Bedienen'),
      text: t('Noch keine Szenen, Chaser oder Effekte im Projekt.') + ' ' + t('„Erste Schritte“ führt durch Lampen, Gruppen und die ersten Szenen – oder lade ein Beispielprojekt zum Ausprobieren.'),
      actions: [st.show.fixtures.length ? { attrs: 'data-moodpack', role: 'technician', label: '✨ ' + t('Stimmungs-Paket …'), primary: true }
          : { attrs: 'data-rigwizard', role: 'technician', label: '🪄 ' + t('In 5 Minuten zum Licht …'), primary: true },
        { attrs: 'data-proxy="#menu button[data-m=first]"', role: 'technician', label: '✓ ' + t('Erste Schritte') },
        { attrs: 'data-proxy="#dlgProjects button[data-m=demo]"', role: 'admin', label: '🎁 ' + t('Beispiel laden') }], topic: 'Erste Schritte' })}</div>`;
    return;
  }
  let items = visibleItems();
  const free = freeOn();
  if (isFreePage() && !free) items = [...items].sort(byPlace(curLayout()?.place));   // Handy: in Leserichtung
  let key = 0;
  const html = items.map((it) => {
    if (it.type === 'label') return `<div class="plabel" data-item="${it.id}">${esc(it.text)}</div>`;
    if (it.type === 'fader') return faderHtml(it);
    if (isWidget(it)) return widgets.html(it);
    const f = fnById(it.fn);
    const k = key < 10 ? (++key) % 10 : null;
    if (!f) return `<button class="pad missing ${it.size || 's'}" data-item="${it.id}"><span class="top"><span class="kind">${t('fehlt')}</span></span><b>${esc(it.label || t('(gelöscht)'))}</b><span class="sub">${t('Funktion gibt es nicht mehr')}</span><span class="state"></span></button>`;
    let { c, bg } = padStyle(f);
    if (it.color) { const n = parseInt(it.color.slice(1), 16); c = { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255] }; bg = `linear-gradient(160deg, ${css(c, 0.55)}, ${css(c, 0.12)})`; }
    const flash = itemAction(it, f) === 'Flash';
    return `<button class="pad ${f.type} ${it.size || 's'}" data-item="${it.id}" data-id="${f.id}" style="--padbg:${bg};--glow:${css(c, 0.9)};--edge:${css(c, 1)}">
      <span class="top"><span class="kind">${KIND[f.type]}</span>${k !== null ? `<kbd>${k}</kbd>` : ''}</span>
      ${f.type === 'efx' ? efxIcon(f) : ''}${it.pv && Number.isInteger(f.qlcFid) ? `<canvas class="mxpv padpv pending" data-mxpv="${f.qlcFid}" aria-hidden="true"></canvas>` : ''}
      <b>${it.sw && Number.isInteger(f.qlcFid) ? swatchHtml(null, f.qlcFid) : ''}${esc(it.label || f.name)}</b>
      <span class="sub">${flash ? t('⚡ halten') : f.type === 'chaser' ? tn(f.steps.length, '1 Schritt', '{n} Schritte') : f.type === 'efx' ? `${(f.duration / 1000).toFixed(1)} s` : ''}</span>
      <span class="state"></span>
    </button>`;
  }).join('') || (st.editing ? `<div class="empty">${t('Leere Seite – oben „+ Buttons“ oder „+ Überschrift“.')}</div>` : `<div class="empty">${t('Diese Seite ist leer. Mit „✎ Bearbeiten“ Buttons hinzufügen.')}</div>`);
  // Live-Werte (BPM, Regler) zählen nicht – die setzt refreshLive/updatePads direkt
  const stable = html.replace(/<span data-bpm>[^<]*<\/span>/g, '').replace(/value="\d+" data-wslider/g, 'data-wslider').replace(/<span class="wval">[^<]*<\/span>/g, '');
  const sig = JSON.stringify([stable, curLayout()?.spans || {}, curLayout()?.keys || {}, !!st.editing, free, free ? curLayout()?.place || {} : 0]);
  if (sig === padsSig && !st.editing && box.firstElementChild) { updatePads(); widgets?.refreshLive?.(); return; } /* beim Bearbeiten immer neu (Ziehen verschiebt DOM) */
  padsSig = sig;
  box.innerHTML = html;
  box.classList.toggle('free', free);
  if (isAuto()) box.dataset.auto = curPage()?.kind || ''; else delete box.dataset.auto;   // Layout „Automatisch“: Art der Seite (ldc.css)
  applyFreeScale(box, free);
  // Seiten mit Überschriften: nicht dicht auffüllen – sonst rutschen Kacheln in Lücken über ihre Überschrift
  box.classList.toggle('sections', items.some((it) => it.type === 'label'));
  if (free) {
    // frei angeordnet: jede Stelle fest; fehlende Positionen unten anfügen (beim Bearbeiten gleich merken)
    const l = curLayout(), step = freeStep(), place = fillPlaces(l, curPage(), step);
    if (st.editing && JSON.stringify(place) !== JSON.stringify(l.place || {})) { l.place = place; saveLayouts(); }
    box.style.setProperty('--fx', step.x + 'px'); box.style.setProperty('--fy', step.y + 'px');
    for (const [id, [c, r, w, h]] of Object.entries(place)) {
      const el = box.querySelector(`[data-item="${CSS.escape(id)}"]`);
      if (el) { el.style.gridColumn = `${c} / span ${w}`; el.style.gridRow = `${r} / span ${h}`; }
    }
  }
  // freie Größen (am Griff gezogen) anwenden; Fader richten sich nach der Form (breit = waagerecht)
  for (const [id, [c, r]] of free ? [] : Object.entries(curLayout()?.spans || {})) {
    const el = box.querySelector(`.pad[data-item="${CSS.escape(id)}"]`);
    if (el) { el.style.gridColumn = `span ${c}`; el.style.gridRow = `span ${r}`; }
  }
  for (const el of box.querySelectorAll('.pad.lfader')) if (free || curLayout()?.spans?.[el.dataset.item]) el.classList.toggle('horiz', el.clientWidth > el.clientHeight * 1.3);
  if (st.editing && curLayout()) for (const el of box.querySelectorAll(free ? '.pad[data-item], .plabel[data-item]' : '.pad[data-item]')) el.insertAdjacentHTML('beforeend', `<i class="rsz" title="${t('Größe ziehen')}"></i>`);
  // Tasten (je Layout) als kleines Schild am Element
  for (const [id, k] of Object.entries(curLayout()?.keys || {})) {
    const el = box.querySelector(`[data-item="${CSS.escape(id)}"]`);
    if (el) el.insertAdjacentHTML('beforeend', `<kbd class="padkey" title="${t('Taste {key}', { key: esc(k.toUpperCase()) })}">${esc(k.toUpperCase())}</kbd>`);
  }
  padSwatches.scan(); padPreviews();
  updatePads();
}
// Farbfelder der Szenen (scenecolor.js) und Vorschau der RGB-Muster (matrix.preview, je Muster einmal) auf Kacheln von „Automatisch“
const padSwatches = swatchFiller(document.querySelector('#pads'), () => st.show);
window.addEventListener('ldc:show', () => padSwatches.scan(true));
const mxPv = new Map();   // QLC+-ID → Promise<Vorschau>
api.on('function.changed', (d) => mxPv.delete(d.id));
function padPreviews() {
  for (const cv of document.querySelectorAll('#pads canvas[data-mxpv]')) {
    const id = Number(cv.dataset.mxpv);
    if (!mxPv.has(id)) mxPv.set(id, api.call('matrix.preview', { id, frames: 6 }).catch(() => null));
    mxPv.get(id).then((d) => { if (d && cv.isConnected) { cv.classList.remove('pending'); drawPreview(cv, d); } });
  }
}

// ------------------------------------------------------------------ Fader
function faderInfo(it) {
  if (it.kind === 'channels') {
    const g = (st.chgroups || []).find((x) => x.id === it.chgroup);
    return { title: it.label || g?.name || t('(fehlt)'), sub: g ? t('Kanäle') : t('fehlt'), cg: g, ok: !!g };
  }
  if (it.kind === 'level') {
    const ids = resolveFixtures(st.show.groups, it.groups || [], it.fixtures);
    const fx = st.show.fixtures.filter((f) => ids.includes(f.id));
    const gName = (st.show.groups || []).filter((g) => (it.groups || []).includes(g.id)).map((g) => g.name).join(', ');
    return { title: it.label || gName || (fx.length === 1 ? fx[0].name : tn(fx.length, '1 Lampe', '{n} Lampen')), sub: gName ? t('Gruppe') : t('Lampen'), fx, ok: fx.length > 0 };
  }
  const f = fnById(it.fn);
  return { title: it.label || f?.name || t('(fehlt)'), sub: f ? KIND[f.type] : t('fehlt'), f, ok: !!f };
}
function faderHtml(it) {
  const info = faderInfo(it);
  let c = it.kind === 'playback' && info.f ? padStyle(info.f).c : { rgb: [255, 190, 90] };
  if (it.color) { const n = parseInt(it.color.slice(1), 16); c = { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255] }; }
  const horiz = it.size === 'w';
  return `<div class="pad lfader ${it.size || 't'} ${horiz ? 'horiz' : ''} ${info.ok ? '' : 'missing'}" data-item="${it.id}" style="--glow:${css(c, 0.35)};--edge:${css(c, 0.95)}">
    <span class="top"><span class="kind">${t('Fader · {kind}', { kind: esc(info.sub) })}</span><span class="val">0%</span></span>
    <div class="track"><div class="fill"></div><div class="ghost"></div></div>
    <b title="${esc(info.title)}">${esc(info.title)}</b><span class="hint"></span>
  </div>`;
}
// ------------------------------------------------------------------ Gemeinsame Fader
// Fader mit gleichem Ziel und gleichen Einstellungen sind EIN Regler – auf allen Layouts und Geräten: gemeinsamer Schlüssel für
// Übersteuerung, Live-Stellung (layoutLive) und das kurze Festhalten beim Schieben. Kanäle: Kanalgruppe + von/bis/umkehren/freigeben,
// Helligkeit: die Lampen/Gruppen (levelKey), Wiedergabe: die Funktion.
const keyClean = (x) => String(x ?? '').replace(/[^A-Za-z0-9_-]/g, '');
function cfKey(it) {
  let key = `cf:${keyClean(it.chgroup)}:${Number(it.min ?? 0)}-${Number(it.max ?? 255)}${it.invert ? ':i' : ''}${it.release0 === false ? ':k' : ''}`;
  if (key.length > 64) { let h = 0x811c9dc5; for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } key = 'cf:h' + h.toString(16); }
  return key;
}
function shareKey(it) {
  if (it.kind === 'channels') return cfKey(it);
  if (it.kind === 'level') return levelKey(it);
  return it.kind === 'playback' ? 'fn:' + it.fn : it.id;
}
/** alle Fader aller Layouts (für „gesteuert durch …“) */
function allFaders() {
  const out = [];
  for (const l of st.layouts || []) for (const pg of l.pages || []) for (const it of pg.items || []) if (it.type === 'fader') out.push({ it, layout: l });
  return out;
}
/** Name eines Faders für den Hinweis: ‚Wand‘ (Layout Abend) – das Layout nur, wenn es nicht das aktuelle ist */
function faderWho(match) {
  const all = allFaders().filter((x) => match(x.it));
  if (!all.length) return t('anderer Fader');
  const x = all.find((y) => y.layout.id === st.layoutId) || all[0];
  const name = t('‚{name}‘', { name: faderInfo(x.it).title });
  return x.layout.id === st.layoutId ? name : t('{name} (Layout {layout})', { name, layout: x.layout.name || '' });
}
/** wer eine Übersteuerung gesetzt hat (Schlüssel → lesbarer Name) */
function overrideWho(key) {
  if (key.startsWith('cf:')) return faderWho((it) => it.kind === 'channels' && cfKey(it) === key);
  if (key.startsWith('cf-')) return faderWho((it) => it.id === key.slice(3));   // ältere Fader (Schlüssel je Element)
  if (key.startsWith('quick-')) { const gid = key.slice(6), g = (st.show.groups || []).find((x) => x.id === gid); return t('Schnellzugriff: {name}', { name: gid === 'all' ? t('Alle Lampen') : g?.name || gid }); }
  if (key.startsWith('identify-')) return t('💡 blinkt');
  if (key === 'songab') return t('Vorher/Nachher im Lied');
  if (key.startsWith('xy-')) return t('XY-Feld');
  if (key === 'dmxtest') return t('Kanaltest');
  if (key === 'palette-preview' || key === 'seqedit') return t('Vorschau');
  return t('andere Übersteuerung');
}
/** Regler hinter einer Übersteuerung bzw. einem Helligkeits-Fader (Zustands-Rahmen): Name und Farbe des Faders, falls einer */
function controllerOf(key) {
  const hit = (m) => allFaders().find((x) => m(x.it))?.it;
  const it = key.startsWith('cf:') ? hit((x) => x.kind === 'channels' && cfKey(x) === key) : key.startsWith('cf-') ? hit((x) => x.id === key.slice(3))
    : key.startsWith('lv:') ? hit((x) => x.kind === 'level' && levelKey(x) === key) : null;
  const who = key.startsWith('lv:') ? faderWho((x) => x.kind === 'level' && levelKey(x) === key) : overrideWho(key);
  return { who, color: it?.color || null };
}
/** Kanäle-Fader: werden seine Kanäle gerade von etwas anderem gesteuert (zuletzt berührt gewinnt, LTP)?
 *  → { who, g } mit g = tatsächliche Stellung (0–1) aus dem Ausgabewert, sonst null */
function faderControl(it) {
  if (it.kind === 'level') return levelControl(it);
  if (it.kind !== 'channels' || !st.ovInfo?.size) return null;
  const grp = (st.chgroups || []).find((x) => x.id === it.chgroup); if (!grp) return null;
  const own = cfKey(it), legacy = 'cf-' + it.id;
  const count = new Map(); let ghost = null;
  for (const c of grp.channels) {
    let best = null;
    for (const [key, o] of st.ovInfo) {
      if (best && o.seq <= best.seq) continue;
      const v = o.values?.find((x) => x[0] === c.fixture && x[1] === c.channel);
      if (v) best = { key, seq: o.seq, value: v[2] };
    }
    if (!best || best.key === own || best.key === legacy) continue;
    count.set(best.key, (count.get(best.key) || 0) + 1);
    if (ghost === null && c.mode !== 'fixed') {
      const lo = it.min ?? 0, hi = it.max ?? 255;
      let k = hi === lo ? (best.value >= hi ? 1 : 0) : (best.value - lo) / (hi - lo);
      k = Math.max(0, Math.min(1, k)); ghost = it.invert ? 1 - k : k;
    }
  }
  if (!count.size) return null;
  const key = [...count].sort((a, b) => b[1] - a[1])[0][0];
  return { who: overrideWho(key), g: ghost };
}
/** Helligkeits-Fader: Werte mehrerer Fader mischen sich (der hellste gilt, HTP) – Hinweis, wenn ein anderer gerade heller ist */
function levelControl(it) {
  const own = levelKey(it), mine = st.levels[own] ?? 0;
  const ids = new Set(faderInfo(it).fx.map((f) => f.id));
  let top = null;
  for (const [key, v] of Object.entries(st.levels || {})) {
    if (key === own || v <= mine || (top && v <= top.v)) continue;
    const other = allFaders().find((x) => x.it.kind === 'level' && levelKey(x.it) === key);
    if (other && faderInfo(other.it).fx.some((f) => ids.has(f.id))) top = { key, v };
  }
  return top ? { who: faderWho((x) => x.kind === 'level' && levelKey(x) === top.key), g: top.v / 255 } : null;
}
// beim Schieben gilt kurz der eigene Wert – ältere Rückmeldungen würden den Fader sonst zurückspringen lassen
const faderHold = new Map(); // gemeinsamer Schlüssel -> { v, until }
function faderValue(it) {
  const h = faderHold.get(shareKey(it));
  if (h && (faderDrag || performance.now() < h.until)) return h.v;
  if (it.kind === 'level') return st.levels[levelKey(it)] ?? 0;   // Ziel als Schlüssel: Fader mit gleichem Ziel laufen gemeinsam
  if (it.kind === 'channels') return st.layoutLive?.[cfKey(it)] ?? st.layoutLive?.[it.id] ?? 0;   // gemeinsame Stellung (alle Geräte); ältere: je Element
  const f = fnById(it.fn);
  return f ? Math.round((st.intensity[f.qlcFid] ?? 1) * 255) : undefined;
}
function updateFaders() {
  for (const el of document.querySelectorAll('.pad.lfader')) {
    const it = itemById(el.dataset.item); if (!it) continue;
    const v = faderValue(it);
    const k = (v ?? 0) / 255;
    el.style.setProperty('--k', k);
    el.querySelector('.val').textContent = v === undefined ? '–' : Math.round(k * 100) + '%';
    el.classList.toggle('on', k > 0);
    const ctl = faderControl(it);
    el.classList.toggle('ctl', !!ctl);
    el.classList.toggle('ghosted', ctl?.g != null);
    if (ctl?.g != null) el.style.setProperty('--g', ctl.g);
    const hint = el.querySelector('.hint'), txt = ctl ? t('gesteuert durch: {who}', { who: ctl.who }) : '';
    if (hint.textContent !== txt) { hint.textContent = txt; hint.title = ctl ? txt + ' – ' + t('Schieben übernimmt die Kanäle wieder (zuletzt bewegt gilt).') : ''; }
  }
}
const faderSend = new Map();
// eigene Fader-Stellungen, die der Server noch nicht hat (project.live.set wartet 300 ms bzw. ist unterwegs): ein Neuladen von
// layoutLive (Ereignis eines anderen Geräts) darf sie nicht mit dem älteren Stand des Servers überschreiben – sonst zeigte der
// Fader dauerhaft den alten Wert, obwohl das Licht dem neuen folgt
const liveOwn = new Map();
/** Werte einer Kanalgruppe: „folgt dem Fader“ = out, „fest“ = eigener Wert, sobald der Fader über 0 steht (sonst 0) */
function chgroupValues(g, pos, out) {
  return g.channels.map((c) => ({ fixture: c.fixture, channel: c.channel, value: c.mode === 'fixed' ? (pos > 0 ? c.value : 0) : out }));
}
function setFaderValue(it, v) {
  v = Math.max(0, Math.min(255, Math.round(v)));
  if (!canOperate()) return;
  if (it.kind === 'channels') {
    // beliebige Kanäle (Kanalgruppe): als Übersteuerung (hat Vorrang vor Szenen) – Bereich von/bis, umkehren, ganz unten freigeben
    // gleiche Kanalgruppe + gleiche Einstellungen = ein gemeinsamer Regler (Schlüssel cfKey, auch für die Stellung in layoutLive)
    const g = (st.chgroups || []).find((x) => x.id === it.chgroup); if (!g) return;
    const key = cfKey(it);
    faderHold.set(key, { v, until: performance.now() + 800 });
    (st.layoutLive ||= {})[key] = v; updateFaders();
    const s = faderSend.get(key) || { last: 0, timer: null };
    s.value = v; s.it = it; clearTimeout(s.timer);
    const go = () => {
      s.last = performance.now();
      const k = (it.invert ? 255 - s.value : s.value) / 255, lo = it.min ?? 0, hi = it.max ?? 255;
      const out = Math.round(lo + (hi - lo) * k);
      // Umstieg: Übersteuerung/Stellung aus der Zeit „je Element“ einmalig aufräumen
      const legacy = 'cf-' + it.id;
      if (st.overrides?.has(legacy)) { st.overrides.delete(legacy); st.ovInfo?.delete(legacy); api.call('engine.override.clear', { key: legacy }).catch(() => {}); }
      if (st.layoutLive && it.id in st.layoutLive) { delete st.layoutLive[it.id]; api.call('project.live.set', { item: it.id, value: null }).catch(() => {}); }
      const call = s.value === 0 && it.release0 !== false ? api.call('engine.override.clear', { key })
        : api.call('engine.override.set', { key, values: chgroupValues(g, s.value, out) });
      call.catch((e) => { banner(t('Fader: {error}', { error: e.message }), 'bad'); resync(); });
      clearTimeout(s.live); liveOwn.set(key, s.value);
      s.live = setTimeout(() => { const v0 = s.value; api.call('project.live.set', { item: key, value: v0 }).catch(() => {}).finally(() => { if (liveOwn.get(key) === v0) liveOwn.delete(key); }); }, 300);
    };
    if (performance.now() - s.last > 50) go(); else s.timer = setTimeout(go, 50);
    faderSend.set(key, s);
    return;
  }
  if (it.kind === 'level') {
    // Helligkeit bestimmter Lampen/Gruppen: engine.level.set mit dem Ziel als Schlüssel (alle Fader mit demselben Ziel gemeinsam)
    const ids = faderInfo(it).fx.map((f) => f.qlcId).filter(Number.isInteger);
    if (!ids.length) return;
    const key = levelKey(it);
    faderHold.set(key, { v, until: performance.now() + 800 });
    st.levels[key] = v; updateFaders(); widgets?.levelChanged?.(key); widgets?.update?.();
    const s = faderSend.get(key) || { last: 0, timer: null };
    s.value = v; clearTimeout(s.timer);
    const go = () => { s.last = performance.now(); api.call('engine.level.set', { key, fixtures: ids, value: s.value }).catch((e) => { banner(t('Fader: {error}', { error: e.message }), 'bad'); resync(); }); };
    if (performance.now() - s.last > 50) go(); else s.timer = setTimeout(go, 50);
    faderSend.set(key, s);
    return;
  }
  const f = it.kind === 'playback' ? fnById(it.fn) : null;
  if (!f) return;
  faderHold.set(shareKey(it), { v, until: performance.now() + 800 });
  st.intensity[f.qlcFid] = v / 255;
  updateFaders();
  // höchstens ~20 Befehle pro Sekunde je Fader; gesendet wird immer der zuletzt eingestellte Wert
  const s = faderSend.get(shareKey(it)) || { last: 0, timer: null };
  s.value = v;
  clearTimeout(s.timer);
  const go = () => { s.last = performance.now(); api.call('function.intensity.set', { id: f.qlcFid, value: s.value / 255 }).catch((e) => { banner(t('Fader: {error}', { error: e.message }), 'bad'); resync(); }); };
  if (performance.now() - s.last > 50) go(); else s.timer = setTimeout(go, 50);
  faderSend.set(shareKey(it), s);
}
let faderDrag = null, faderTouch = false;
// während ein Fader mit dem Finger gezogen wird, nicht scrollen
document.addEventListener('touchmove', (e) => { if (faderDrag && faderTouch && e.cancelable) e.preventDefault(); }, { passive: false });
function faderFromPointer(el, e) {
  const it = itemById(el.dataset.item);
  const r = el.querySelector('.track').getBoundingClientRect();
  const k = el.classList.contains('horiz') ? (e.clientX - r.left) / r.width : 1 - (e.clientY - r.top) / r.height;
  setFaderValue(it, Math.max(0, Math.min(1, k)) * 255);
}

const padState = (f) => (st.running[f.qlcFid] ? 'on' : 'off');
function updatePads() {
  for (const el of document.querySelectorAll('.pad[data-id]')) {
    const f = st.show.functions.find((x) => x.id === el.dataset.id);
    if (!f) continue;
    const s = padState(f);
    el.classList.toggle('on', s === 'on');
    el.querySelector('.state').textContent = s === 'on' ? t('AN') : '';
  }
  updateFaders();
  widgets?.update();
  $('#bBlackout').classList.toggle('on', st.blackout);
  document.body.classList.toggle('is-blackout', st.blackout);
  frames?.update();
}

// Einstellungen der aktuellen Seite (Bearbeiten-Leiste): nur eine Szene an, Überblendzeit
function pageOpts() { const l = curLayout(), p = curPage(); return (l && p && l.pageOpts?.[p.id]) || {}; }
async function trigger(f, on, opts = pageOpts()) {
  if (!canOperate()) { askLogin(); return; }
  try {
    st.running[f.qlcFid] = on; frames?.noteFade(f, on, opts.fade); updatePads(); // sofort anzeigen, das Ereignis bestätigt
    const fade = Number.isFinite(opts.fade) ? { fadeIn: opts.fade, fadeOut: opts.fade } : {};
    await api.call(on ? 'function.start' : 'function.stop', { id: f.qlcFid, ...(on ? fade : Number.isFinite(opts.fade) ? { fadeOut: opts.fade } : {}) });
    // „nur eine an“: erst die neue starten, dann die anderen Szenen dieser Seite ausschalten (kein dunkler Moment)
    if (on && opts.solo) {
      for (const it of curPage()?.items || []) {
        const o = it.type === 'fn' && fnById(it.fn);
        if (o && o !== f && st.running[o.qlcFid]) { st.running[o.qlcFid] = false; api.call('function.stop', { id: o.qlcFid, ...(Number.isFinite(opts.fade) ? { fadeOut: opts.fade } : {}) }).catch(resync); }
      }
      updatePads();
    }
  } catch (e) { banner(e.message, 'bad'); resync(); }
}

$('#pads').addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;   // rechte/mittlere Taste: Kontextmenü, nicht auslösen
  const el = e.target.closest('.pad, .plabel');
  if (!el) return;
  const it = itemById(el.dataset.item);
  if (st.editing) {
    if (it && !it.auto && e.target.closest('.rsz')) { startResize(e, el, it); return; }
    if (it && !it.auto) { if (e.pointerType === 'touch') armArrange(e, el, it); else startArrange(e, el, it); }
    return;
  }
  if (!el.classList.contains('pad')) return;
  if (isWidget(it)) {
    // Touch: Knöpfe der Elemente (Solo-Gruppe, Muster, Ablauf, Uhr, Tempo …) erst beim Loslassen und nur ohne Wischen auslösen;
    // XY-Feld und Regler brauchen den Finger sofort
    if (e.pointerType === 'touch' && !e.target.closest('.xyarea, input, select, label')) { widgetTap = { e, el, it, x: e.clientX, y: e.clientY }; return; }
    widgets.pointerdown(e, el, it); return;   // eigene Bedienung (z. T. auch ohne Rechte, z. B. Stoppuhr)
  }
  if (!canOperate()) { askLogin(); return; }
  if (it?.type === 'fader') {
    // Touch: nur am Griff anfassen (sonst verstellt Wischen über die Seite das Licht)
    if (e.pointerType === 'touch') {
      const r = el.querySelector('.track').getBoundingClientRect(), horiz = el.classList.contains('horiz');
      const k = faderValue(it) / 255;
      const knob = horiz ? r.left + k * r.width : r.bottom - k * r.height;
      if (Math.abs((horiz ? e.clientX : e.clientY) - knob) > 32) return;
      faderTouch = true;
    }
    faderDrag = el; el.setPointerCapture?.(e.pointerId); faderFromPointer(el, e); wake(); return;
  }
  const f = it && fnById(it.fn);
  if (!f) return;
  el.classList.add('press');
  wake();
  if (itemAction(it, f) === 'Flash') {
    // Touch: erst nach kurzem Halten aufleuchten (Wischen blitzt nicht), kurzes Tippen = kurzer Blitz
    if (e.pointerType === 'touch') { flashHold = { f, x: e.clientX, y: e.clientY, timer: setTimeout(() => { if (!flashHold) return; flashHold.on = true; st.flashing = f; trigger(f, true); }, 120) }; return; }
    st.flashing = f; trigger(f, true); return;
  }
  // Touch: erst beim Loslassen schalten – langes Drücken (0,5 s) öffnet nur das Menü, ohne das Licht zu schalten
  if (e.pointerType === 'touch') {
    touchMenuShown = false;
    touchHold = { f, x: e.clientX, y: e.clientY, timer: setTimeout(() => { touchHold = null; touchMenuShown = true; el.classList.remove('press'); openCtx(it, e.clientX, e.clientY); }, 500) };
    return;
  }
  trigger(f, padState(f) === 'off');
});
let touchHold = null, touchMenuShown = false, widgetTap = null, flashHold = null;
$('#pads').addEventListener('pointermove', (e) => {
  // Touch: wer wischt (scrollt), will nichts schalten
  if (touchHold && Math.hypot(e.clientX - touchHold.x, e.clientY - touchHold.y) > 12) { clearTimeout(touchHold.timer); touchHold = null; document.querySelectorAll('.pad.press').forEach((p) => p.classList.remove('press')); }
  if (widgetTap && Math.hypot(e.clientX - widgetTap.x, e.clientY - widgetTap.y) > 12) widgetTap = null;
  if (flashHold && !flashHold.on && Math.hypot(e.clientX - flashHold.x, e.clientY - flashHold.y) > 12) { clearTimeout(flashHold.timer); flashHold = null; document.querySelectorAll('.pad.press').forEach((p) => p.classList.remove('press')); }
  if (faderDrag) faderFromPointer(faderDrag, e); widgets.pointermove(e);
});
const release = () => {
  if (touchHold) { clearTimeout(touchHold.timer); const f = touchHold.f; touchHold = null; trigger(f, padState(f) === 'off'); }
  if (widgetTap) { const w = widgetTap; widgetTap = null; widgets.pointerdown(w.e, w.el, w.it); }   // getippt (nicht gewischt)
  if (flashHold) {
    clearTimeout(flashHold.timer);
    if (!flashHold.on) { const f = flashHold.f; trigger(f, true); setTimeout(() => trigger(f, false), 250); }   // kurz getippt: kurzer Blitz
    flashHold = null;
  }
  if (faderDrag) { const fi = itemById(faderDrag.dataset.item), h = fi && faderHold.get(shareKey(fi)); if (h) h.until = performance.now() + 800; }
  faderDrag = null; faderTouch = false;
  widgets?.release();
  document.querySelectorAll('.pad.press').forEach((p) => p.classList.remove('press'));
  const f = st.flashing; st.flashing = null;
  if (f) trigger(f, false);
};
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', () => { if (touchHold) { clearTimeout(touchHold.timer); touchHold = null; } widgetTap = null; if (flashHold) { clearTimeout(flashHold.timer); if (!flashHold.on) flashHold = null; } release(); });   // Wischen/Scrollen: nichts schalten

$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-f]'); if (!b) return;
  st.filter = b.dataset.f;
  document.querySelectorAll('#filters button').forEach((x) => x.classList.toggle('on', x === b));
  buildPads();
});

// ------------------------------------------------------------------ Layout-Auswahl und Bearbeiten (ab Techniker)
uiSelect($('#layoutSel'), { acOf: (o) => (o.value === '__new' ? 'sys' : 'play'), title: t('Layout') });   /* eigenes Auswahlfeld (uiselect.js) */
$('#layoutSel').addEventListener('change', (e) => {
  if (e.target.value === '__new') { newLayout(); return; }
  chooseLayout(e.target.value);
});
$('#pageBar').addEventListener('click', (e) => { const b = e.target.closest('button[data-page]'); if (b) { st.pageId = b.dataset.page; buildPads(); } });
// Tasten/MIDI aus Einrichten › Tasten & Regler, die in der Oberfläche wirken (Server: Ereignis input.action)
api.on('input.action', (d) => {
  if ($('#areaPlay')?.hidden || st.editing) return;   // nur in Bedienen, nicht beim Bearbeiten
  const pages = curPages();
  if ((d.action === 'page.next' || d.action === 'page.prev') && pages.length > 1) {
    const i = Math.max(0, pages.indexOf(curPage())), n = pages.length;
    st.pageId = pages[(i + (d.action === 'page.next' ? 1 : n - 1)) % n].id; buildPads();
  } else if (d.action === 'layout.next') {
    const opts = [...$('#layoutSel').options].filter((o) => o.value && o.value !== '__new' && !o.disabled);
    if (opts.length > 1) { const i = opts.findIndex((o) => o.value === $('#layoutSel').value); const v = opts[(i + 1) % opts.length].value; $('#layoutSel').value = v; $('#layoutSel').dispatchEvent(new Event('change')); }
  } else if (d.action === 'tempo.tap') {
    const el = document.querySelector('#pads .widget [data-tempo="tap"]');   // erstes Tempo-Element auf der Seite
    el?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
  }
});
async function newLayout(copyFrom = null) {
  if (!canSetup()) { askLogin(); renderLayoutBar(); return; }
  const name = (await uiPrompt(t('Name des neuen Layouts:'), copyFrom ? t('{name} (Kopie)', { name: copyFrom.name }) : t('Gottesdienst')));
  if (!name) { renderLayoutBar(); return; }
  let l;
  if (copyFrom) { l = JSON.parse(JSON.stringify(copyFrom)); l.id = createLayout().id; l.name = name; }
  else l = createLayout(name, (await uiConfirm(t('Das neue Layout gleich mit allen Szenen, Chasern und Effekten füllen?'), { ok: t('Füllen'), cancel: t('Leer anfangen') })) ? st.show.functions : []);
  if (!copyFrom) l.pages[0].name = t('Seite {n}', { n: 1 });   /* sim/layouts.js vergibt „Seite 1“ fest auf Deutsch */
  st.layouts.push(l); saveLayouts();
  chooseLayout(l.id);
  st.editing = true; buildPads();
}
/** „Automatisch“ als eigenes, bearbeitbares Layout kopieren; gibt es schon eine Kopie: überschreiben oder beide behalten */
async function copyAuto() {
  if (!canSetup()) { askLogin(); return; }
  const old = st.layouts.find((l) => l.autoCopy);
  let mode = 'new';
  if (old) {
    mode = await uiConfirmChoice(t('Es gibt schon eine Kopie: „{name}“.', { name: old.name }), { title: t('Als eigenes Layout kopieren'), ok: t('Kopieren'),
      choices: [{ value: 'over', label: t('Kopie überschreiben (Änderungen daran gehen verloren)') }, { value: 'new', label: t('Beide behalten (neue Kopie)') }], choice: 'new' });
    if (!mode) return;
  }
  const pages = copyAutoPages(autoPages(), st.show.functions, uid);
  let l;
  if (mode === 'over') { l = old; l.pages = pages; for (const k of ['keys', 'pageOpts', 'spans', 'place', 'autoScenes', 'designW']) delete l[k]; }
  else {
    const name = await uiPrompt(t('Name des neuen Layouts:'), t('{name} (Kopie)', { name: t('Automatisch') }));
    if (!name) return;
    l = { id: createLayout().id, name: name.slice(0, 60), pages, autoCopy: true };
    st.layouts.push(l);
  }
  saveLayouts();
  chooseLayout(l.id);
  banner(t('Kopiert – „{name}“ lässt sich jetzt frei bearbeiten. Neue Szenen erscheinen dort nicht mehr von selbst.', { name: l.name })); setTimeout(() => banner(''), 5000);
}
$('#tAutoCopy').onclick = () => copyAuto();
$('#tEdit').onclick = async () => {
  if (!canSetup()) { askLogin(); return; }
  if (!curLayout()) { copyAuto(); return; }
  st.editing = !st.editing;
  if (st.editing) { const l = curLayout(); if (l) placeSigs.set(l.id, JSON.stringify(l.place || {})); }   // Bezug für „Positionen geändert“
  buildPads();
};
// Seiten-Einstellungen in der Bearbeiten-Leiste
// neue Szenen automatisch auf diese Seite (der Server legt sie hinein: ldcapi_layouts.cpp); je Layout eine Seite
$('#pgAuto').addEventListener('change', (e) => {
  const l = curLayout(); if (!l) return;
  if (e.target.checked) l.autoScenes = curPage()?.id; else delete l.autoScenes;
  saveLayouts();
  banner(e.target.checked ? t('Neue Szenen kommen ab jetzt automatisch auf diese Seite.') : t('Neue Szenen kommen nicht mehr automatisch hierher.')); setTimeout(() => banner(''), 3000);
});
$('#pgDesignW').addEventListener('click', () => {   // Bezugsbreite = dieser Bildschirm (z. B. am Rechner mit Browser-Zoom gebaut)
  const l = curLayout(), w = Math.round($('#pads')?.clientWidth || 0); if (!l || w < 320) return;
  l.designW = w; saveLayouts(); buildPads();
});
$('#pgSmall').addEventListener('change', () => { const l = curLayout(); if (!l) return; if ($('#pgSmall').value === 'scale') delete l.small; else l.small = $('#pgSmall').value; saveLayouts(); });
for (const id of ['#pgSolo', '#pgFade', '#pgFree']) $(id).addEventListener('change', () => {
  const l = curLayout(), p = curPage(); if (!l || !p) return;
  const o = { ...(l.pageOpts?.[p.id] || {}) };
  if ($('#pgSolo').checked) o.solo = true; else delete o.solo;
  if ($('#pgFree').checked && !o.free) {
    // jetzt frei: so übernehmen, wie es gerade aussieht (am Handy: unten anfügen, das schmale Raster passt nicht)
    if (!narrowMq.matches) l.place = measurePlaces(l, p);
    o.free = true;
  } else if (!$('#pgFree').checked && o.free) {
    // zurück ins normale Raster: Reihenfolge wie in der freien Anordnung (Leserichtung)
    p.items = [...p.items].sort(byPlace(l.place));
    delete o.free;
  }
  if ($('#pgFade').value === '') delete o.fade; else o.fade = Number($('#pgFade').value);
  l.pageOpts = { ...(l.pageOpts || {}) };
  if (Object.keys(o).length) l.pageOpts[p.id] = o; else delete l.pageOpts[p.id];
  saveLayouts(); buildPads();
});
$('#editBar').addEventListener('click', async (e) => {
  const a = e.target.closest('button[data-e]')?.dataset.e;
  if (a === 'undo' || a === 'redo') { layoutHistory(a === 'undo' ? -1 : 1); return; }
  const l = curLayout(), pg = curPage();
  if (!a || !l) return;
  if (a === 'more') { const bar = $('#editBar'); const open = !bar.classList.contains('moreopen'); bar.classList.toggle('moreopen', open); e.target.closest('button').setAttribute('aria-expanded', String(open)); return; }
  if (a === 'done') { st.editing = false; $('#editBar').classList.remove('moreopen'); buildPads(); if (layoutsStale && !savePending) refreshLayouts(); return; }   // inzwischen auf einem anderen Gerät geändert: jetzt nachholen
  if (a === 'addFn') { openAdd(); return; }
  if (a === 'addFader') { const it = faderItem({ fn: st.show.functions[0]?.id || '' }); pg.items.push(it); saveLayouts(); buildPads(); openItem(it); return; }
  if (a === 'addWidget') { widgets.add(); return; }
  if (a === 'addLabel') { const txt = (await uiPrompt(t('Text der Überschrift:'), t('Beginn'))); if (txt) { pg.items.push(labelItem(txt)); saveLayouts(); buildPads(); } return; }
  if (a === 'addPage') { const n = (await uiPrompt(t('Name der neuen Seite:'), t('Seite {n}', { n: l.pages.length + 1 }))); if (n) { const p = newPage(n); l.pages.push(p); st.pageId = p.id; saveLayouts(); buildPads(); } return; }
  if (a === 'renamePage') { const n = (await uiPrompt(t('Seite umbenennen:'), pg.name)); if (n) { pg.name = n; saveLayouts(); buildPads(); } return; }
  if (a === 'delPage') {
    if (l.pages.length < 2) { (await uiAlert(t('Die letzte Seite kann nicht gelöscht werden.'))); return; }
    if (!(await uiConfirm(tn(pg.items.length, 'Seite „{name}“ mit 1 Element löschen?', 'Seite „{name}“ mit {n} Elementen löschen?', { name: pg.name }), { danger: true, ok: t('Löschen') }))) return;
    l.pages = l.pages.filter((p) => p !== pg); st.pageId = l.pages[0].id; saveLayouts(); buildPads(); return;
  }
  if (a === 'newLayout') { newLayout(); return; }
  if (a === 'assist') { st.editing = false; buildPads(); assistants.open('layout'); return; }
  if (a === 'copyLayout') { newLayout(l); return; }
  if (a === 'renameLayout') { const n = (await uiPrompt(t('Layout umbenennen:'), l.name)); if (n) { l.name = n; saveLayouts(); buildPads(); } return; }
  if (a === 'delLayout') {
    if (!(await uiConfirm(t('Layout „{name}“ für alle Geräte löschen?', { name: l.name }), { danger: true, ok: t('Löschen') }))) return;
    st.layouts = st.layouts.filter((x) => x !== l); saveLayouts(); st.editing = false; chooseLayout(AUTO_LAYOUT);
  }
});

// Buttons hinzufügen
function openAdd() {
  $('#addList').innerHTML = byFolder(sortedFor('steps', st.show.functions), (f) => folderOf(f, st.fnList)).map(([k, list]) => (k ? `<p class="addfolder">📁 ${esc(k)}</p>` : '')
    + list.map((f) => `<label><input type="checkbox" value="${f.id}" data-type="${f.type}"> ${esc(f.name)} <small>${KIND[f.type]}</small></label>`).join('')).join('')
    || `<p class="muted">${t('Noch keine Szenen im Projekt.')}</p>`;
  $('#dlgAdd').showModal();
}
$('#dlgAdd').addEventListener('click', (e) => {
  const sel = e.target.closest('button[data-sel]')?.dataset.sel;
  if (!sel) return;
  document.querySelectorAll('#addList input').forEach((i) => { i.checked = sel === 'none' ? false : (i.dataset.type === sel ? true : i.checked); });
});
$('#dlgAdd').addEventListener('close', () => {
  if ($('#dlgAdd').returnValue !== 'ok') return;
  const ids = [...document.querySelectorAll('#addList input:checked')].map((i) => i.value);
  const pg = curPage(); if (!pg || !ids.length) return;
  pg.items.push(...ids.map((id) => fnItem(id)));
  saveLayouts(); buildPads();
});

// Button / Überschrift bearbeiten
let editItem = null;
function openItem(it) {
  editItem = it;
  if (it.type === 'label') { $('#lbText').value = it.text; $('#dlgLabel').showModal(); return; }
  if (it.type === 'fader') { openFader(it); return; }
  if (isWidget(it)) { widgets.open(it); return; }
  $('#itFn').innerHTML = fnOptions(st.show.functions, { folder: (f) => folderOf(f, st.fnList) })   /* gruppiert nach Art und Ordner, alphabetisch */
    + (fnById(it.fn) ? '' : `<option value="" selected>${t('(gelöscht)')}</option>`);
  if (fnById(it.fn)) $('#itFn').value = it.fn;
  $('#itLabel').value = it.label || '';
  $('#itAutoColor').checked = !it.color; $('#itColor').value = it.color || '#ffb000'; $('#itColor').disabled = !it.color;
  $('#itSize').innerHTML = Object.entries(SIZES).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $('#itSize').value = it.size || 's';
  $('#itAction').innerHTML = Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $('#itAction').value = it.action || 'default';
  fnJumpChip('#itFn', '#itFnJump');
  $('#dlgItem').showModal();
}
/** Absprung-Chip unter der Funktionsauswahl (Redesign R3): „Szene „Warm“ ↗“ öffnet sie in Einrichten */
function fnJumpChip(sel, chip) {
  const f = fnById($(sel).value), q = f && Number.isInteger(f.qlcFid) ? (st.fnList || []).find((x) => x.id === f.qlcFid) : null;
  setJumpChip($(chip), q && canSetup() ? { fn: q.id } : null, q?.name, q?.type);
}
$('#itFn').addEventListener('change', () => fnJumpChip('#itFn', '#itFnJump'));
$('#fdFn').addEventListener('change', () => fnJumpChip('#fdFn', '#fdFnJump'));
$('#itAutoColor').addEventListener('change', (e) => { $('#itColor').disabled = e.target.checked; });
$('#dlgItem').addEventListener('close', () => {
  if ($('#dlgItem').returnValue !== 'ok' || !editItem) return;
  if ($('#itSize').value !== (editItem.size || 's')) clearSpan(editItem.id);   // Größe im Dialog gewählt: gilt statt der gezogenen
  Object.assign(editItem, { fn: $('#itFn').value || editItem.fn, label: $('#itLabel').value.trim(), color: $('#itAutoColor').checked ? '' : $('#itColor').value,
    size: $('#itSize').value, action: $('#itAction').value });
  saveLayouts(); buildPads();
});
const moveEdit = (dir, dlg) => { if (editItem && moveItem(curPage(), editItem.id, dir)) { saveLayouts(); buildPads(); } $(dlg).close('moved'); };
const delEdit = (dlg) => { const pg = curPage(); pg.items = pg.items.filter((x) => x !== editItem); saveLayouts(); buildPads(); $(dlg).close('deleted'); };
$('#itLeft').onclick = () => moveEdit(-1, '#dlgItem'); $('#itRight').onclick = () => moveEdit(1, '#dlgItem'); $('#itDel').onclick = () => delEdit('#dlgItem');
$('#lbLeft').onclick = () => moveEdit(-1, '#dlgLabel'); $('#lbRight').onclick = () => moveEdit(1, '#dlgLabel'); $('#lbDel').onclick = () => delEdit('#dlgLabel');
// Fader bearbeiten
function openFader(it) {
  const kindLabel = { level: t('Helligkeit (Dimmer) von Lampen/Gruppen – z. B. damit Farben sichtbar werden') };
  $('#fdKind').innerHTML = Object.entries(FADER_KINDS).map(([k, v]) => `<option value="${k}">${kindLabel[k] || v}</option>`).join(''); $('#fdKind').value = it.kind;
  $('#fdFn').innerHTML = fnOptions(st.show.functions, { folder: (f) => folderOf(f, st.fnList) }); if (fnById(it.fn)) $('#fdFn').value = it.fn;
  $('#fdFx').innerHTML = st.show.fixtures.map((f) => `<label><input type="checkbox" value="${f.id}" ${it.fixtures.includes(f.id) ? 'checked' : ''}> ${esc(f.name)} <small>U${f.universe}·${f.address}</small></label>`).join('');
  $('#fdGroups').innerHTML = (st.show.groups || []).map((g) => `<label><input type="checkbox" value="${g.id}" ${(it.groups || []).includes(g.id) ? 'checked' : ''}> ${esc(g.name)} <small>${tn(g.fixtures.length, '1 Lampe', '{n} Lampen')}</small></label>`).join('') || `<p class="muted small">${t('Keine Gruppen im Projekt.')}</p>`;
  $('#fdCg').innerHTML = (st.chgroups || []).map((g) => `<option value="${g.id}" ${g.id === it.chgroup ? 'selected' : ''}>${esc(g.name)} (${tn(g.channels.length, '1 Kanal', '{n} Kanäle')})</option>`).join('')
    || `<option value="">${t('– noch keine Kanalgruppen –')}</option>`;
  $('#fdMin').value = it.min ?? 0; $('#fdMax').value = it.max ?? 255; $('#fdInv').checked = !!it.invert; $('#fdRel0').checked = it.release0 !== false;
  $('#fdLabel').value = it.label || '';
  $('#fdAutoColor').checked = !it.color; $('#fdColor').value = it.color || '#ffbe5a'; $('#fdColor').disabled = !it.color;
  $('#fdSize').innerHTML = Object.entries(SIZES).map(([k, v]) => `<option value="${k}">${k === 'w' ? t('breit (waagerecht)') : v}</option>`).join(''); $('#fdSize').value = it.size || 't';
  syncFaderKind();
  $('#dlgFader').showModal();
}
function syncFaderKind() { const k = $('#fdKind').value; $('#fdFnWrap').hidden = k !== 'playback'; fnJumpChip('#fdFn', '#fdFnJump'); if (k !== 'playback') $('#fdFnJump').hidden = true; $('#fdFxWrap').hidden = k !== 'level'; $('#fdCgWrap').hidden = k !== 'channels'; $('#fdLvlHint').hidden = k !== 'level'; }
$('#fdKind').addEventListener('change', syncFaderKind);
$('#fdAutoColor').addEventListener('change', (e) => { $('#fdColor').disabled = e.target.checked; });
$('#dlgFader').addEventListener('close', () => {
  if ($('#dlgFader').returnValue !== 'ok' || !editItem) return;
  if ($('#fdSize').value !== (editItem.size || 't')) clearSpan(editItem.id);
  Object.assign(editItem, { kind: $('#fdKind').value, fn: $('#fdFn').value || editItem.fn, fixtures: [...document.querySelectorAll('#fdFx input:checked')].map((i) => i.value),
    groups: [...document.querySelectorAll('#fdGroups input:checked')].map((i) => i.value),
    label: $('#fdLabel').value.trim(), color: $('#fdAutoColor').checked ? '' : $('#fdColor').value, size: $('#fdSize').value });
  if (editItem.kind === 'channels') Object.assign(editItem, { chgroup: Number($('#fdCg').value) || 0, min: Number($('#fdMin').value) || 0, max: $('#fdMax').value === '' ? 255 : Number($('#fdMax').value),
    invert: $('#fdInv').checked, release0: $('#fdRel0').checked });
  saveLayouts(); buildPads();
});
$('#fdLeft').onclick = () => moveEdit(-1, '#dlgFader'); $('#fdRight').onclick = () => moveEdit(1, '#dlgFader'); $('#fdDel').onclick = () => delEdit('#dlgFader');

$('#dlgLabel').addEventListener('close', () => {
  if ($('#dlgLabel').returnValue !== 'ok' || !editItem) return;
  editItem.text = $('#lbText').value.trim() || editItem.text; saveLayouts(); buildPads();
});

// ------------------------------------------------------------------ Stimmung als Szene speichern (ab Techniker)
/** Nimmt die Werte, die gerade an die Lampen gehen (vor Master/Blackout), als neue Szene – alle leuchtenden Lampen
 *  oder nur eine Gruppe – und legt sie ins geöffnete Layout. */
async function snapshotScene() {
  if (!canSetup()) { askLogin(); return; }
  const name = (await uiPrompt(t('Name der neuen Szene:'), t('Stimmung {time}', { time: new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })));
  if (!name) return;
  let fixtures = [];
  const groups = (st.show.groups || []).filter((g) => g.fixtures.length);
  if (groups.length && (await uiConfirm(t('Nur die Lampen einer Gruppe übernehmen – oder alle leuchtenden Lampen?'), { ok: t('Nur eine Gruppe'), cancel: t('Alle Lampen') }))) {
    const pick = (await uiPrompt(t('Gruppe:') + '\n' + groups.map((g, i) => `${i + 1} = ${g.name}`).join('\n'), '1'));
    const g = groups[+pick - 1];
    if (g) fixtures = st.show.fixtures.filter((f) => g.fixtures.includes(f.id)).map((f) => f.qlcId);
  }
  try {
    const page = curPage(), lay = curLayout();
    // der Server legt die Kachel auf diese Seite (wie bei „neue Szenen hierher“) – so gibt es sie nicht doppelt
    const scene = await api.call('scene.create', { name, capture: { fixtures }, ...(page && lay ? { addTo: { layout: lay.id, page: page.id } } : {}) });
    await reloadShow();
    const nFx = new Set(scene.values.map((v) => v.fixture)).size;
    banner(page ? tn(nFx, 'Szene „{name}“ gespeichert (1 Lampe) und ins Layout gelegt. Rückgängig über ☰.', 'Szene „{name}“ gespeichert ({n} Lampen) und ins Layout gelegt. Rückgängig über ☰.', { name })
      : tn(nFx, 'Szene „{name}“ gespeichert (1 Lampe). Rückgängig über ☰.', 'Szene „{name}“ gespeichert ({n} Lampen). Rückgängig über ☰.', { name }));
    setTimeout(() => banner(''), 5000);
  } catch (e) { banner(t('Speichern fehlgeschlagen: {error}', { error: e.message }), 'bad'); }
}
$('#tSnap').onclick = snapshotScene;

// ------------------------------------------------------------------ Master, Blackout, Alles aus
const fader = { value: 255, dragging: false, lastSent: 0, timer: null };
function vertical() { const r = $('#fader').getBoundingClientRect(); return r.height >= r.width; }
function renderFader() {
  const k = fader.value / 255;
  $('#faderFill').style.setProperty('--k', k);
  $('#faderKnob').style.setProperty('--k', k);
  $('#masterVal').textContent = Math.round(k * 100) + '%';
  $('#fader').setAttribute('aria-valuenow', Math.round(k * 100));
}
function setMaster(v, send = true) {
  fader.value = Math.max(0, Math.min(255, Math.round(v)));
  renderFader();
  if (!send) return;
  if (!canOperate()) { askLogin(); setMaster(st.gm, false); return; }
  // höchstens ~20 Befehle pro Sekunde, der letzte Wert kommt immer an
  clearTimeout(fader.timer);
  const go = () => { fader.lastSent = performance.now(); api.call('engine.grandMaster.set', { value: fader.value }).catch((e) => { banner(t('Master: {error}', { error: e.message }), 'bad'); fader.lastSent = 0; resync(); }); };
  if (performance.now() - fader.lastSent > 50) go(); else fader.timer = setTimeout(go, 50);
}
function faderFromEvent(e) {
  const r = $('#fader').getBoundingClientRect();
  const k = vertical() ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
  setMaster(k * 255);
}
$('#fader').addEventListener('pointerdown', (e) => { if (!canOperate()) { askLogin(); return; } fader.dragging = true; $('#fader').setPointerCapture(e.pointerId); faderFromEvent(e); wake(); });
$('#fader').addEventListener('pointermove', (e) => { if (fader.dragging) faderFromEvent(e); });
$('#fader').addEventListener('pointerup', () => { fader.dragging = false; });
$('#fader').addEventListener('pointercancel', () => { fader.dragging = false; });   // sonst übernimmt der Regler keine Werte anderer Geräte mehr
$('#fader').addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowRight'].includes(e.key)) { setMaster(fader.value + 13); e.preventDefault(); }
  if (['ArrowDown', 'ArrowLeft'].includes(e.key)) { setMaster(fader.value - 13); e.preventDefault(); }
});
$('#fader').addEventListener('dblclick', () => setMaster(255));

async function setBlackout(on) {
  if (!canOperate()) { askLogin(); return; }
  st.blackout = on; updatePads();
  try { await api.call('engine.blackout.set', { on }); } catch (e) { banner(t('Blackout: {error}', { error: e.message }), 'bad'); resync(); }
}
const toggleBlackout = () => setBlackout(!st.blackout);
/** Alles freigeben: Gruppen-Farben (Schnellzugriff), Mischpult/Kanaltest, Blinken und Helligkeits-Fader */
async function releaseAll(quiet = false) {
  if (!canOperate()) { askLogin(); return; }
  try {
    const r = await api.call('engine.releaseAll');
    if (!quiet) { const n = r.overrides.length + r.levels.length; banner(n ? t('{n}× freigegeben – es gelten wieder die Szenen.', { n }) : t('Es war nichts übersteuert.')); setTimeout(() => banner(''), 2500); }
  } catch (e) { banner(t('Freigeben: {error}', { error: e.message }), 'bad'); }
}
/** Alles aus: alle Funktionen stoppen und alles freigeben (Gruppen-Farben, Mischpult, Fader) – Blackout bleibt, wie es ist */
async function stopAll() {
  if (!canOperate()) { askLogin(); return; }
  Object.keys(st.running).forEach((k) => { st.running[k] = false; });
  updatePads();
  try {
    // weich ausblenden mit der Zeit aus Einrichten › DMX & Eingänge (im Projekt, Standard 1,5 s)
    const af = await api.call('project.extra.get', { key: 'allOffFadeMs' }).catch(() => null);
    const fade = typeof af?.value === 'number' ? af.value : 1500;
    await Promise.all([api.call('function.stopAll', { fade }), api.call('engine.releaseAll')]);
  } catch (e) { banner(t('Alles aus: {error}', { error: e.message }), 'bad'); resync(); }
}
$('#bBlackout').onclick = toggleBlackout;
// „Alles aus“ gedrückt halten (0,4 s, Balken läuft voll) – ein versehentlicher Tipper schaltet nichts aus.
// Mit der Tastatur (Leertaste bzw. Enter auf dem Knopf) sofort.
const HOLD_MS = 400;
function holdToConfirm(btn, action, hint) {
  let timer = null, done = false;
  const cancel = () => { clearTimeout(timer); timer = null; btn.classList.remove('holding'); };
  btn.style.setProperty('--hold', HOLD_MS + 'ms');
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (!canOperate()) { askLogin(); return; }
    done = false; btn.classList.add('holding');
    timer = setTimeout(() => { timer = null; done = true; btn.classList.remove('holding'); navigator.vibrate?.(30); action(); }, HOLD_MS);
  });
  const up = () => { if (timer) { cancel(); banner(hint); setTimeout(() => banner(''), 2000); } };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointerleave', () => { if (timer) cancel(); });
  btn.addEventListener('pointercancel', () => { if (timer) cancel(); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());   // langes Drücken: kein Menü
  btn.addEventListener('click', (e) => { if (e.detail === 0) action(); });   // Tastatur
}
holdToConfirm($('#bStop'), stopAll, t('Zum Ausschalten „Alles aus“ gedrückt halten, bis der Balken voll ist.'));

// ------------------------------------------------------------------ Sprach- und Textbefehle (sim/voice.js)
/** alle Fader aus allen Layouts (für „Fader Altar auf 70“) */
function commandFaders() {
  const out = [], seen = new Set();
  for (const l of st.layouts) for (const pg of l.pages) for (const it of pg.items) {
    if (it.type !== 'fader' || seen.has(it.id)) continue;
    seen.add(it.id); out.push({ id: it.id, label: faderInfo(it).title, item: it });
  }
  return out;
}
async function runCommand(text) {
  // zuerst Gruppen-Befehle („Altar blau“, „Links freigeben“) über den Schnellzugriff
  if (canOperate()) {
    const done = quick.command(text);
    if (done) {
      $('#cmdHint').textContent = t('„{text}“ → {result}', { text, result: done });
      banner('✓ ' + done); setTimeout(() => banner(''), 3500);
      return { actions: [{ kind: 'group', text: done }], problems: [] };
    }
  }
  const faders = commandFaders();
  const { actions, problems } = parseCommands(text, { functions: st.show.functions.map((f) => ({ id: f.id, name: f.name })), faders });
  if (actions.length && !canOperate()) { askLogin(); return { actions: [], problems: [t('Zum Bedienen anmelden')] }; }
  for (const a of actions) {
    if (a.kind === 'fn') { const f = fnById(a.id); if (f) await trigger(f, a.on); }
    else if (a.kind === 'master') setMaster(a.value !== undefined ? a.value : fader.value + Math.round((a.delta / 100) * 255));
    else if (a.kind === 'blackout') { if (st.blackout !== a.on) await setBlackout(a.on); }
    else if (a.kind === 'stopAll') await stopAll();
    else if (a.kind === 'fader') { const fd = faders.find((x) => x.id === a.id); if (fd) setFaderValue(fd.item, a.value); }
  }
  const done = actions.map(describe).join(' · ');
  $('#cmdHint').textContent = t('„{text}“ → {result}', { text, result: done || '–' }) + (problems.length ? ' · ' + problems.join(' · ') : '');
  banner(actions.length ? `✓ ${done}${problems.length ? ' · ' + problems.join(' · ') : ''}` : problems.join(' · ') || t('Nicht verstanden'), actions.length ? '' : 'bad');
  if (actions.length) setTimeout(() => banner(''), 3500);
  return { actions, problems };
}
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function openCmd(focus = true) { $('#cmdBar').hidden = false; if (focus) $('#cmdText').focus(); }
function listen() {
  openCmd(false);
  if (!SpeechRec || !window.isSecureContext) {
    $('#cmdHint').textContent = !SpeechRec ? t('Spracherkennung gibt es in diesem Browser nicht (Chrome oder Edge nehmen) – Befehl einfach tippen.')
      : t('Spracherkennung braucht eine sichere Verbindung (https:// oder localhost) – Befehl einfach tippen.');
    $('#cmdText').focus(); return;
  }
  if (rec) { rec.stop(); return; }
  rec = new SpeechRec(); rec.lang = 'de-DE'; rec.interimResults = true; rec.maxAlternatives = 1;
  const btns = [$('#tVoice'), $('#cmdMic')];
  btns.forEach((b) => b.classList.add('on'));
  $('#cmdHint').textContent = t('Ich höre zu …');
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1];
    $('#cmdText').value = r[0].transcript;
    if (r.isFinal) runCommand(r[0].transcript);
  };
  rec.onerror = (e) => { $('#cmdHint').textContent = e.error === 'not-allowed' ? t('Mikrofon nicht erlaubt – im Browser freigeben oder Befehl tippen.') : t('Spracherkennung: {error}', { error: e.error }); };
  rec.onend = () => { rec = null; btns.forEach((b) => b.classList.remove('on')); };
  rec.start();
}
$('#tVoice').onclick = listen;
$('#cmdMic').onclick = listen;
$('#cmdClose').onclick = () => { $('#cmdBar').hidden = true; rec?.stop(); };
$('#cmdBar').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#cmdText').value.trim(); if (t) runCommand(t); });
window.ldcCommand = runCommand; // für Tests und die Browser-Konsole

// ------------------------------------------------------------------ Tastatur, Vollbild, Bildschirm wach halten
window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select, dialog')) return;
  // Layout bearbeiten: Strg+Z / Strg+Y (bzw. Strg+Umschalt+Z)
  if (st.editing && (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
    e.preventDefault(); layoutHistory((e.key === 'y' || e.key === 'Y' || e.shiftKey) ? 1 : -1); return;
  }
  // Kachel mit der Tastatur (Tab) gewählt: Eingabe/Leertaste schaltet sie (im Bearbeiten-Modus: Einstellungen)
  const kp = (e.key === 'Enter' || e.key === ' ') && !e.repeat && e.target.closest?.('#pads .pad[data-item]:not(.widget):not(.lfader)');
  if (kp) {
    e.preventDefault();
    const it = itemById(kp.dataset.item); if (!it) return;
    if (st.editing) { if (!it.auto) openItem(it); return; }
    if (!canOperate()) { askLogin(); return; }
    kbPad = true; pressItem(it, true); return;
  }
  if (st.area === 'cue' && cueArea.key(e)) { e.preventDefault(); return; }
  if (e.key === ' ') { stopAll(); e.preventDefault(); return; }
  if (e.key.toLowerCase() === 'b') { toggleBlackout(); return; }
  if (e.key.toLowerCase() === 's') { toggleStage(); return; }
  if (e.key.toLowerCase() === 'v') { listen(); return; }
  if (e.key === '/') { openCmd(); e.preventDefault(); return; }
  if (e.key === 'ArrowUp') { setMaster(fader.value + 13); return; }
  if (e.key === 'ArrowDown') { setMaster(fader.value - 13); return; }
  // eigene Tasten des Layouts (☰ am Element › „Taste zuweisen“)
  if (st.area === 'play' && !st.editing && !e.repeat && e.key.length === 1) {
    const id = Object.entries(curLayout()?.keys || {}).find(([, k]) => k === e.key.toLowerCase())?.[0];
    const it = id && itemById(id);
    if (it) { e.preventDefault(); pressItem(it, true); return; }
  }
  if (/^[0-9]$/.test(e.key) && !e.repeat && !st.editing) {
    const it = visibleItems().filter((x) => x.type === 'fn' && fnById(x.fn))[(+e.key + 9) % 10];
    const f = it && fnById(it.fn);
    if (!f) return;
    if (itemAction(it, f) === 'Flash') { st.flashing = f; trigger(f, true); } else trigger(f, padState(f) === 'off');
  }
});
let kbPad = false;
window.addEventListener('keyup', (e) => {
  if (kbPad && (e.key === 'Enter' || e.key === ' ')) { kbPad = false; if (st.flashing) release(); return; }
  if (/^[0-9]$/.test(e.key) && st.flashing) { release(); return; }
  if (e.key.length === 1 && st.flashing && Object.values(curLayout()?.keys || {}).includes(e.key.toLowerCase())) release();
});
/** Element per Taste oder Kontextmenü auslösen (wie Antippen) */
function pressItem(it, down) {
  if (isWidget(it)) { widgets.key(it, down); return; }
  const f = it.type === 'fn' && fnById(it.fn);
  if (!f) return;
  if (itemAction(it, f) === 'Flash') { st.flashing = f; trigger(f, true); } else trigger(f, padState(f) === 'off');
}

// ------------------------------------------------------------------ Größe per Griff (im Bearbeiten-Modus)
// Raster: Spalten (auto-fill) × Zeilen (grid-auto-rows); die neue Größe rastet auf ganze Zellen ein.
let resize = null;
function gridMetrics() {
  const box = $('#pads'), cs = getComputedStyle(box);
  const cols = cs.gridTemplateColumns.split(' ').filter(Boolean);
  return { colW: parseFloat(cols[0]) || 150, cols: cols.length, rowH: parseFloat(cs.gridAutoRows) || 30, gap: parseFloat(cs.columnGap) || 10, rgap: parseFloat(cs.rowGap) || 10 };
}
function startResize(e, el, it) {
  const r = el.getBoundingClientRect(), m = gridMetrics();
  const fp = freeOn() ? fillPlaces(curLayout(), curPage())[it.id] : null;   // frei: Ecke oben links bleibt stehen
  resize = { el, it, x: e.clientX, y: e.clientY, w: r.width, h: r.height, m, c: 0, r: 0, fp };
  try { el.setPointerCapture?.(e.pointerId); } catch { /* ohne Zeiger */ }
  el.classList.add('resizing');
  e.preventDefault();
}
window.addEventListener('pointermove', (e) => {
  if (!resize) return;
  const { m } = resize;
  const fp = resize.fp;
  // kleinste sinnvolle Größe (Pixel): Ablauf und Tempo brauchen Platz für ihre Knöpfe
  const minPx = { cue: [230, 150], song: [240, 200], tempo: [200, 110], matrix: [200, 150], xy: [150, 150] }[resize.it.type] || [0, 0];
  const minC = Math.max(1, Math.ceil((minPx[0] + m.gap) / (m.colW + m.gap))), minR = Math.max(2, Math.ceil((minPx[1] + m.rgap) / (m.rowH + m.rgap)));
  const c = Math.max(minC, Math.min(fp ? FREE_COLS - fp[0] + 1 : m.cols, Math.round((resize.w + e.clientX - resize.x + m.gap) / (m.colW + m.gap))));
  const r = Math.max(minR, Math.min(fp ? 200 : 30, Math.round((resize.h + e.clientY - resize.y + m.rgap) / (m.rowH + m.rgap))));
  if (c === resize.c && r === resize.r) return;
  resize.c = c; resize.r = r;
  resize.el.style.gridColumn = fp ? `${fp[0]} / span ${c}` : `span ${c}`; resize.el.style.gridRow = fp ? `${fp[1]} / span ${r}` : `span ${r}`;
  resize.el.dataset.size = `${c} × ${r}`;
});
window.addEventListener('pointerup', () => {
  if (!resize) return;
  const { el, it, c, r, fp } = resize; resize = null;
  el.classList.remove('resizing'); delete el.dataset.size;
  const l = curLayout(); if (!l || !c) return;
  if (fp) l.place = { ...fillPlaces(l, curPage()), [it.id]: [fp[0], fp[1], c, r] };
  else l.spans = { ...(l.spans || {}), [it.id]: [c, r] };
  saveLayouts(); buildPads();
});
/** freie Größe eines Elements entfernen (Größe aus dem Dialog gilt wieder) */
function clearSpan(id) { const l = curLayout(); if (l?.spans?.[id]) { delete l.spans[id]; if (!Object.keys(l.spans).length) delete l.spans; } }

// ------------------------------------------------------------------ Anordnen per Ziehen (im Bearbeiten-Modus)
// Antippen öffnet das Element wie bisher; ab ein paar Pixeln Bewegung wird gezogen und an der Stelle eingefügt,
// über der losgelassen wird (links/rechts von der Mitte des Ziels = davor/dahinter).
let arrange = null;
function startArrange(e, el, it, touch = false) {
  arrange = { el, it, x: e.clientX, y: e.clientY, moved: false, target: null, after: false, touch };
  try { el.setPointerCapture?.(e.pointerId); } catch { /* ohne Zeiger, z. B. Test */ }
}
// Touch im Bearbeiten-Modus: wischen = scrollen; kurz antippen = bearbeiten; kurz halten (0,3 s) = Element anheben und ziehen,
// halten und loslassen ohne zu ziehen = Menü
let armed = null;
const ARM_MS = 300;
function armArrange(e, el, it) {
  disarm(); touchMenuShown = false;
  armed = { el, it, x: e.clientX, y: e.clientY, pointerId: e.pointerId, timer: setTimeout(() => {
    const a = armed; armed = null; if (!a) return;
    a.el.classList.add('lifted');
    navigator.vibrate?.(15);
    startArrange({ clientX: a.x, clientY: a.y, pointerId: a.pointerId }, a.el, a.it, true);
  }, ARM_MS) };
}
function disarm() { if (armed) { clearTimeout(armed.timer); armed = null; } }
window.addEventListener('pointermove', (e) => {
  if (armed && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 10) disarm();   // gewischt: scrollen, nichts verschieben
});
window.addEventListener('pointerup', () => { if (armed) { const it = armed.it; disarm(); openItem(it); } });   // kurz angetippt
window.addEventListener('pointercancel', disarm);
// während ein Element angehoben ist, darf der Browser nicht scrollen
$('#pads').addEventListener('touchmove', (e) => { if (arrange?.touch && e.cancelable) e.preventDefault(); }, { passive: false });
function arrangeTarget(x, y) {
  arrange.el.style.visibility = 'hidden';
  const hitEl = document.elementFromPoint(x, y);
  arrange.el.style.visibility = '';
  const t = hitEl?.closest('#pads .pad, #pads .plabel');
  if (t && t !== arrange.el) return t;
  // in einer Lücke oder unter der letzten Kachel: die nächstgelegene nehmen (sonst lässt sich dort nichts ablegen)
  if (!hitEl?.closest('#pads')) {
    // knapp neben der Kachelfläche (z. B. über der Master-Leiste am Handy): trotzdem die nächste Kachel
    const pr = $('#pads').getBoundingClientRect();
    if (x < pr.left - 40 || x > pr.right + 40 || y < pr.top - 150 || y > pr.bottom + 150) return null;
  }
  let best = null, bd = Infinity;
  for (const el of document.querySelectorAll('#pads .pad[data-item], #pads .plabel[data-item]')) {
    if (el === arrange.el) continue;
    const r = el.getBoundingClientRect();
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (d < bd) { bd = d; best = el; }
  }
  return best;
}
// beim Ziehen am oberen/unteren Rand automatisch scrollen (am Handy kann man währenddessen nicht wischen)
function scrollerOf(el) {
  for (let n = el?.parentElement; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n;
  }
  return document.scrollingElement || document.documentElement;
}
/** sichtbarer Bereich ohne fest stehende Leisten (Kopf, Bearbeiten-Leiste, Master und Bereiche unten am Handy) */
function visibleEdges() {
  let top = 0, bottom = innerHeight;
  for (const el of document.querySelectorAll('body *')) {
    const pos = getComputedStyle(el).position; if (pos !== 'fixed' && pos !== 'sticky') continue;
    const r = el.getBoundingClientRect(); if (!r.height || r.height > innerHeight * 0.5 || el.closest('#pads')) continue;
    if (r.top > innerHeight * 0.5) bottom = Math.min(bottom, r.top);
    else if (r.bottom < innerHeight * 0.5) top = Math.max(top, r.bottom);
  }
  return { top, bottom };
}
const scrollPos = (sc) => (sc === document.scrollingElement || sc === document.documentElement ? window.scrollY : sc.scrollTop);
function autoScroll() {
  if (!arrange?.moved) return;
  const sc = arrange.scroller, isDoc = sc === document.scrollingElement || sc === document.documentElement;
  const r = isDoc ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
  arrange.edges ||= visibleEdges();
  const top = Math.max(0, r.top, arrange.edges.top), bottom = Math.min(innerHeight, r.bottom, arrange.edges.bottom), EDGE = 70;
  const y = arrange.cy;
  const v = y < top + EDGE ? -(top + EDGE - y) : y > bottom - EDGE ? (y - (bottom - EDGE)) : 0;
  if (v) {
    const before = scrollPos(sc);
    const step = Math.sign(v) * Math.min(24, 4 + Math.abs(v) / 3);
    if (isDoc) window.scrollBy(0, step); else sc.scrollTop += step;
    if (scrollPos(sc) !== before) arrangeMove(arrange.cx, arrange.cy);
  }
  arrange.raf = requestAnimationFrame(autoScroll);
}
window.addEventListener('pointermove', (e) => {
  if (!arrange) return;
  arrange.cx = e.clientX; arrange.cy = e.clientY;
  arrangeMove(e.clientX, e.clientY);
});
function arrangeMove(cx, cy) {
  arrange.scroller ||= scrollerOf(arrange.el);
  arrange.sy0 ??= scrollPos(arrange.scroller);
  const dx = cx - arrange.x, dy = cy - arrange.y + (scrollPos(arrange.scroller) - arrange.sy0);
  if (!arrange.moved && Math.hypot(dx, cy - arrange.y) < 8) return;
  if (!arrange.moved) { arrange.moved = true; arrange.raf = requestAnimationFrame(autoScroll); }
  arrange.el.classList.add('dragging');
  if (freeOn()) {
    // frei: auf das Raster einrasten, keine Einfüge-Markierung
    const st2 = freeStep(), p = fillPlaces(curLayout(), curPage(), st2)[arrange.it.id] || [1, 1, 1, 1];
    const c = Math.max(1, Math.min(FREE_COLS - p[2] + 1, p[0] + Math.round(dx / st2.x))), r = Math.max(1, p[1] + Math.round(dy / st2.y));
    arrange.free = [c, r, p[2], p[3]];
    arrange.el.style.transform = `translate(${(c - p[0]) * st2.x}px, ${(r - p[1]) * st2.y}px)`;
    return;
  }
  arrange.el.style.transform = `translate(${dx}px, ${dy}px)`;
  document.querySelectorAll('#pads .droptarget').forEach((x) => x.classList.remove('droptarget', 'after'));
  const t = arrangeTarget(cx, cy);
  arrange.target = t;
  if (t) {
    const r = t.getBoundingClientRect();
    arrange.after = t.classList.contains('plabel') || cy > r.bottom || cy < r.top ? cy > r.top + r.height / 2 : cx > r.left + r.width / 2;
    t.classList.add('droptarget'); t.classList.toggle('after', arrange.after);
  }
}
const endArrange = (cancelled = false) => {
  if (!arrange) return;
  const { el, it, moved, target, after, touch, x, y, free: freeDst, raf } = arrange;
  arrange = null;
  if (raf) cancelAnimationFrame(raf);
  el.classList.remove('dragging', 'lifted'); el.style.transform = '';
  document.querySelectorAll('#pads .droptarget').forEach((x) => x.classList.remove('droptarget', 'after'));
  if (cancelled) return;
  if (!moved) { if (touch) { touchMenuShown = true; openCtx(it, x, y); } else openItem(it); return; }
  if (freeDst) { const l = curLayout(); l.place = { ...fillPlaces(l, curPage()), [it.id]: freeDst }; saveLayouts(); buildPads(); return; }
  const pg = curPage(); if (!pg || !target) return;
  const to = pg.items.find((x) => x.id === target.dataset.item); if (!to || to === it) return;
  if (relocate(it, to, after)) { saveLayouts(); buildPads(); }
};
window.addEventListener('pointerup', () => endArrange());
// abgebrochen (z. B. der Browser scrollt doch): nichts verschieben und auch keinen Dialog öffnen
window.addEventListener('pointercancel', () => endArrange(true));

// ------------------------------------------------------------------ Anlernen: Tastatur-Taste oder MIDI/Eingang für eine Kachel
/** passende Eingangs-Aktion (Einrichten › Tasten & Regler) für ein Layout-Element, sonst null */
function learnAction(it) {
  const f = it.fn ? fnById(it.fn) : null;
  if (it.type === 'fn' && f) return { action: itemAction(it, f) === 'Flash' ? 'flash' : 'toggle', function: f.qlcFid };
  if (it.type === 'fader' && it.kind === 'playback' && f) return { action: 'fader', function: f.qlcFid };
  if (it.type === 'cue' && f) return { action: 'cue.go', function: f.qlcFid };
  if (it.type === 'song') return { action: 'song.next' };
  if (it.type === 'action') return { action: it.mode === 'stopall' ? 'stopAll' : 'blackout' };
  if (it.type === 'master') return { action: 'master' };
  return null;
}
async function learnFor(it) {
  const l = curLayout(), act = learnAction(it); if (!l || !act) return;
  const dlg = document.createElement('dialog'); dlg.className = 'learndlg';
  dlg.innerHTML = `<h2>${t('🎛 Anlernen')}</h2><p>${t('Jetzt <b>eine Taste am Controller</b> (MIDI, Taster …) oder <b>eine Taste auf der Tastatur</b> drücken.')}</p>
    <p class="muted small">${esc(t('Tastatur: gilt in diesem Layout. Controller: wirkt auch ohne offenen Browser (Einrichten › DMX & Eingänge › Tasten & Regler).'))}</p>
    <p class="learnstate muted">${t('wartet …')}</p><div class="row end"><button type="button" data-cancel>${t('Abbrechen')}</button></div>`;
  document.body.appendChild(dlg); dlg.showModal();
  let done = false;
  const finish = (msg, bad) => { if (done) return; done = true; off(); dlg.close(); dlg.remove(); if (msg) { banner(msg, bad ? 'bad' : ''); setTimeout(() => banner(''), 3500); } };
  const onKey = (e) => {
    if (e.key === 'Escape') { finish(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    e.preventDefault(); e.stopPropagation();
    const key = e.key.toLowerCase();
    if (!KEYABLE.includes(it.type)) { dlg.querySelector('.learnstate').textContent = t('Dieses Element lässt sich nur über einen Controller anlernen.'); return; }
    if (RESERVED_KEYS.includes(key)) { dlg.querySelector('.learnstate').textContent = t('„{key}“ ist belegt (Leertaste, B, S, V, /, Ziffern) – bitte eine andere.', { key: key.toUpperCase() }); return; }
    l.keys = Object.fromEntries(Object.entries(l.keys || {}).filter(([id, kk]) => id !== it.id && kk !== key));
    l.keys[it.id] = key; saveLayouts(); buildPads();
    finish(t('Taste {key} zugeordnet.', { key: key.toUpperCase() }));
  };
  const onInput = async (d) => {
    if (done || !(d.value > 0)) return;
    try {
      const r = await api.call('project.extra.get', { key: 'inputs' });
      const map = Array.isArray(r.value) ? r.value : [];
      if (map.some((m) => m.universe === d.universe && m.channel === d.channel)) { finish(t('Universe {universe}, Kanal {channel} ist schon zugeordnet (Einrichten › Tasten & Regler).', { universe: d.universe, channel: d.channel }), true); return; }
      map.push({ universe: d.universe, channel: d.channel, ...act });
      await api.call('project.extra.set', { key: 'inputs', value: map });
      finish(t('Controller-Taste (Universe {universe}, Kanal {channel}) zugeordnet.', { universe: d.universe, channel: d.channel }));
    } catch (err) { finish(err.message, true); }
  };
  window.addEventListener('keydown', onKey, true);
  const offInput = api.on('input.value', onInput);
  const off = () => { window.removeEventListener('keydown', onKey, true); if (typeof offInput === 'function') offInput(); else api.off?.('input.value', onInput); };
  api.subscribe(['input']).catch(() => {});
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-cancel]')) finish(); });
  dlg.addEventListener('cancel', () => finish());
}

// ------------------------------------------------------------------ Kontextmenü (Rechtsklick, auf Touch langes Drücken)
const ctxMenu = $('#ctxMenu');
let ctxItem = null;
function closeCtx() { ctxMenu.hidden = true; ctxItem = null; }
// Raumbild im Layout: mit der rechten Maustaste wird verschoben/gedreht – das Menü nur bei kurzem Klick ohne Bewegung
// (beim Loslassen entschieden; je nach System kommt „contextmenu“ schon beim Drücken)
let stageRc = null;
$('#pads').addEventListener('pointerdown', (e) => {
  stageRc = e.button === 2 && e.pointerType === 'mouse' && e.target.closest('.wstage [data-stagehost]') ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: false } : null;
}, true);
$('#pads').addEventListener('pointermove', (e) => {
  if (stageRc && Math.hypot(e.clientX - stageRc.x, e.clientY - stageRc.y) > 5) stageRc.moved = true;
}, true);
$('#pads').addEventListener('pointerup', (e) => {
  const rc = stageRc; stageRc = null;
  if (!rc || e.button !== 2 || rc.moved || performance.now() - rc.t > 1500) return;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wstage');
  const it = el && itemById(el.dataset.item);
  if (it && !armed && !arrange?.touch) openCtx(it, e.clientX, e.clientY);
}, true);
$('#pads').addEventListener('contextmenu', (e) => {
  const el = e.target.closest('.pad, .plabel'); if (!el) return;
  const it = itemById(el.dataset.item); if (!it) return;
  e.preventDefault();
  if (e.target.closest('.wstage [data-stagehost]') && !touchMenuShown && (e.pointerType ?? 'mouse') === 'mouse' && e.button === 2) return;   // Raumbild: Menü kommt beim Loslassen (s. o.)
  if (armed || arrange?.touch) return;   // Bearbeiten per Touch: Halten hebt an, das Menü kommt beim Loslassen
  if (touchMenuShown) return;   // auf Touch hat das lange Drücken das Menü schon geöffnet
  openCtx(it, e.clientX, e.clientY);
});
function openCtx(it, x, y) {
  ctxItem = it;
  const l = curLayout(), editable = !!l && !it.auto && canSetup();
  const f = it.type === 'fn' ? fnById(it.fn) : (it.fn && fnById(it.fn));
  const key = l?.keys?.[it.id];
  const entries = [];
  if (it.type === 'fn' && f) entries.push(['play', padState(f) === 'on' ? t('■ Ausschalten') : t('▶ Einschalten')]);
  if (editable) entries.push(['edit', t('✎ Bearbeiten …')]);
  if (f && canSetup()) entries.push(['fn', t('⚙ „{name}“ in Einrichten öffnen', { name: f.name })]);
  if (editable && KEYABLE.includes(it.type)) entries.push(['key', key ? t('⌨ Taste {key} ändern …', { key: key.toUpperCase() }) : t('⌨ Taste zuweisen …')]);
  if (editable && learnAction(it)) entries.push(['learn', t('🎛 Taste oder MIDI anlernen …')]);
  if (editable && l?.spans?.[it.id]) entries.push(['unspan', t('⤡ Größe zurücksetzen')]);
  if (editable) entries.push(['moveto', t('⤵ Verschieben nach …')], ['left', t('◀ nach vorn')], ['right', t('nach hinten ▶')], ['dup', t('⧉ Element duplizieren')], ['del', t('✕ Entfernen')]);
  if (!editable && !l && canSetup()) entries.push(['own', t('⧉ Als eigenes Layout kopieren, um Elemente zu bearbeiten …')]);
  if (KIOSK) entries.splice(0, entries.length, ...entries.filter(([k]) => k === 'play'));   // Kiosk/Pult: nur schalten, nicht bearbeiten
  if (!entries.length) { closeCtx(); return; }
  ctxMenu.innerHTML = entries.map(([k, label]) => `<button type="button" data-ctx="${k}" class="${k === 'del' ? 'danger' : ''}">${esc(label)}</button>`).join('');
  ctxMenu.hidden = false;
  const r = ctxMenu.getBoundingClientRect();
  ctxMenu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
  ctxMenu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  ctxMenu.querySelector('button')?.focus();
}
document.addEventListener('pointerdown', (e) => { if (!ctxMenu.hidden && !e.target.closest('#ctxMenu')) closeCtx(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ctxMenu.hidden) closeCtx(); }, true);
ctxMenu.addEventListener('click', async (e) => {
  const k = e.target.closest('button[data-ctx]')?.dataset.ctx; const it = ctxItem; if (!k || !it) return;
  closeCtx();
  const l = curLayout(), pg = curPage();
  if (k === 'play') { pressItem(it, true); if (st.flashing) setTimeout(release, 300); return; }
  if (k === 'edit') { openItem(it); return; }
  if (k === 'fn') {
    const f = fnById(it.fn) || fnById(it.fns?.[0]);
    if (f && Number.isInteger(f.qlcFid)) orient.jump({ fn: f.qlcFid });   /* mit Rückweg-Chip (orient.js) */
    return;
  }
  if (k === 'learn') { learnFor(it); return; }
  if (k === 'key') {
    const cur = l.keys?.[it.id] || '';
    const v = (await uiPrompt(t('Taste für dieses Element (ein Buchstabe oder Zeichen, leer = keine).\nBelegt von LightDeck: Leertaste, B, S, V, /, Ziffern.'), cur.toUpperCase()));
    if (v === null) return;
    const key = v.trim().toLowerCase();
    if (key && (key.length !== 1 || RESERVED_KEYS.includes(key))) { banner(t('Bitte ein einzelnes Zeichen, nicht Leertaste, B, S, V, / oder eine Ziffer.'), 'bad'); return; }
    l.keys = Object.fromEntries(Object.entries(l.keys || {}).filter(([id, kk]) => id !== it.id && kk !== key));
    if (key) l.keys[it.id] = key;
    saveLayouts(); buildPads(); return;
  }
  if (k === 'unspan') { clearSpan(it.id); saveLayouts(); buildPads(); return; }
  if (k === 'left' || k === 'right') {
    // eins nach vorn/hinten in Leserichtung (frei angeordnet: Position tauschen statt nur Reihenfolge)
    const order = readingOrder(), i = order.indexOf(it), j = i + (k === 'left' ? -1 : 1);
    if (i < 0 || j < 0 || j >= order.length) return;
    if (relocate(it, order[j], k === 'right')) { saveLayouts(); buildPads(); }
    return;
  }
  if (k === 'moveto') {
    // zweite Stufe: Ziele zur Auswahl – unter jede Überschrift, ganz nach oben, ganz nach unten
    ctxItem = it;
    const order = readingOrder();
    const heads = order.filter((x) => x.type === 'label' && x !== it);
    const opts = [['mv:top', t('⤒ ganz nach oben')], ...heads.map((h) => [`mv:${h.id}`, t('⤵ unter „{name}“', { name: h.text })]), ['mv:end', t('⤓ ganz nach unten')]];
    ctxMenu.innerHTML = `<small class="mhead">${t('Verschieben nach')}</small>` + opts.map(([kk, label]) => `<button type="button" data-ctx="${esc(kk)}">${esc(label)}</button>`).join('');
    ctxMenu.hidden = false;
    ctxMenu.querySelector('button')?.focus();
    return;
  }
  if (k.startsWith('mv:')) {
    const order = readingOrder().filter((x) => x !== it), dst = k.slice(3);
    const ok = dst === 'top' ? (order[0] ? relocate(it, order[0], false) : false)
      : dst === 'end' ? (order.length ? relocate(it, order[order.length - 1], true) : false)
        : relocate(it, order.find((x) => x.id === dst), true);
    if (ok) { saveLayouts(); buildPads(); document.querySelector(`#pads [data-item="${CSS.escape(it.id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  if (k === 'dup') {
    const copy = JSON.parse(JSON.stringify(it)); copy.id = 'it' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    pg.items.splice(pg.items.indexOf(it) + 1, 0, copy); saveLayouts(); buildPads(); return;
  }
  if (k === 'del') {
    if (!(await uiConfirm(t('Element aus dem Layout entfernen? (Die Szene selbst bleibt erhalten.)'), { danger: true, ok: t('Entfernen') }))) return;
    pg.items = pg.items.filter((x) => x !== it); if (l.keys) delete l.keys[it.id]; saveLayouts(); buildPads(); return;
  }
  if (k === 'own') { copyAuto(); }
});
// Vollbild: wo der Browser es nicht kann (iPad/iPhone), erklären, wie LightDeck als App ohne Adressleiste läuft
$('#tReload').onclick = () => { window.ldcReloading = true; location.reload(); };   // falls etwas hängt: Seite frisch laden (Kiosk bleibt im Vollbild-Fenster)
$('#tFull').onclick = async () => {
  const de = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  const req = de.requestFullscreen || de.webkitRequestFullscreen;
  if (req) { try { await req.call(de); if (document.fullscreenElement || document.webkitFullscreenElement) return; } catch { /* nicht erlaubt */ } }
  if (navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) { banner(t('LightDeck läuft schon als App ohne Adressleiste.')); setTimeout(() => banner(''), 3000); return; }
  $('#dlgFull').showModal();
};
// Drehen (Hoch-/Querformat): Raumbild an die neue Größe anpassen
addEventListener('orientationchange', () => setTimeout(() => { placeStage(); resizeStage(); }, 350));
// Bildschirm beim Bedienen wach halten (Handy/Tablet) – aber nur bis 10 Minuten nach der letzten Bedienung, danach darf er
// wieder dunkel werden. Am Kiosk des Pi gar nicht: dort entscheidet „Bildschirm nach 10 Minuten abschalten“ des Systems
// (sonst blieb er nach einmal Fader-Anfassen für immer an).
const WAKE_IDLE_MS = 10 * 60 * 1000;
let wakeLock = null, wakeTimer = null;
const releaseWake = () => { clearTimeout(wakeTimer); wakeTimer = null; const w = wakeLock; wakeLock = null; w?.release?.().catch?.(() => {}); };
async function wake() {
  if (PULT || !navigator.wakeLock) return;
  clearTimeout(wakeTimer); wakeTimer = setTimeout(releaseWake, WAKE_IDLE_MS);
  try {
    if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
  } catch (_) { /* nicht unterstützt */ }
}
// jede Bedienung verlängert eine bestehende Sperre (fordert aber keine neue an)
addEventListener('pointerdown', () => { if (wakeLock) { clearTimeout(wakeTimer); wakeTimer = setTimeout(releaseWake, WAKE_IDLE_MS); } }, { capture: true, passive: true });
window.ldcWake = { get held() { return !!wakeLock; }, idleMs: WAKE_IDLE_MS };

// Am Handy ist der Platz knapp: Bühne standardmäßig aus (eigene Einstellung), nur im Bereich „Raum“ immer an
const phone = () => matchMedia('(max-width: 640px)').matches;
// Einrichten auf schmaleren Bildschirmen (Tablet hochkant): Bühne standardmäßig aus – sonst bleibt für Editoren kaum Platz
const setupNarrow = () => st.area === 'setup' && !phone() && matchMedia('(max-width: 1099px)').matches;
// Auswahl im Raumbild (lampselect.js: Szenen-Editor, Sequenz-Schritt, Schnellzugriff …): Raumbild immer zeigen, ohne die gemerkte Einstellung zu ändern
// Einstellungen › Aussehen „Bühne: aus“ (layout.js) blendet sie wie der Knopf „Bühne“ aus; im Bereich Raum und beim Auswählen bleibt sie
const stageOn = () => (st.area === 'room' || document.body.classList.contains('lampselecting') ? true : phone() ? st.prefs.stagePhone === true : setupNarrow() ? st.prefs.stageSetup === true : st.prefs.stage && layout().stage !== 'off');
function toggleStage() {
  if (st.area === 'room') return;
  if (phone()) st.prefs.stagePhone = !stageOn(); else if (setupNarrow()) st.prefs.stageSetup = !stageOn();
  else if (layout().stage === 'off') { st.prefs.stage = true; setDeviceLayout({ stage: 'top' }); }   // „aus“ gewählt: Knopf holt sie oben zurück
  else st.prefs.stage = !st.prefs.stage;
  localStorage.setItem(PREFS, JSON.stringify(st.prefs)); applyStage();
}
function applyStage() { $('#tStage').classList.toggle('on', stageOn()); $('#tStage').setAttribute('aria-pressed', String(stageOn())); placeStage(); syncLiveSubs(); }
// Raumbild: oben (Höhe am Griff ziehbar, je Bereich gemerkt) oder als Element „Raumbild“ im Layout (Größe wie jede Kachel)
function resizeStage() { try { stage.resize?.(); } catch { /* Raumbild noch nicht angelegt */ } }
function parkStage() {
  const box = $('#stageBox');
  if (box && box.parentElement !== $('#stageHome')) $('#stageHome').insertBefore(box, $('#stageGrip'));
}
/** Platz oben in der Schublade, wenn ein Editor darin Lampen im Raumbild auswählt (lampselect.js setzt body.lampselect-drawer) */
const drawerStageSlot = () => (document.body.classList.contains('lampselect-drawer') ? drawerSlots()?.stage || null : null);
/** Schlüssel der gemerkten Höhe: je Bereich, in der Schublade eigener */
const stageHKey = () => (drawerStageSlot() ? 'drawer' : st.area);
/** Bühne links/rechts neben dem Inhalt (Einstellungen › Aussehen, nur Tablet quer/PC; nicht in der Schublade, nicht beim Auswählen –
    dort gilt die eigene Aufteilung aus „Im Raum auswählen“) */
const sideStage = () => (drawerStageSlot() || document.body.classList.contains('lampselecting') ? null : stageSide());
const STAGE_W_MIN = 220;
/** größte Breite der seitlichen Bühne: daneben bleiben mindestens 320 px für den Inhalt */
const stageWMax = () => Math.max(STAGE_W_MIN, Math.round(($('main > .left')?.getBoundingClientRect().width || innerWidth) - 320));
function placeSideWidth() {
  const left = $('main > .left'); if (!left) return;
  const w = st.prefs.stageW?.[st.area];
  if (w) left.style.setProperty('--stage-w', Math.max(STAGE_W_MIN, Math.min(stageWMax(), w)) + 'px'); else left.style.removeProperty('--stage-w');
}
function placeStage() {
  const box = $('#stageBox'); if (!box) return;
  const home = $('#stageHome'), dslot = drawerStageSlot();
  if (!stageHomeMark) { stageHomeMark = document.createComment('stageHome'); home.before(stageHomeMark); }
  if (dslot) { if (home.parentElement !== dslot) dslot.appendChild(home); }
  else if (home.previousSibling !== stageHomeMark) stageHomeMark.after(home);
  const host = !dslot && st.area === 'play' && !KIOSK ? document.querySelector('#pads [data-stagehost]') : null;   // Kiosk/Pult: keine Bühne
  // Raumbild-Element: eigene Ansicht (3D oder Grundriss); oben bzw. im Bereich Raum wieder die vorige
  const want = host ? (itemById(host.closest('[data-item]')?.dataset.item)?.view === 'plan' ? 'plan' : '3d') : null;
  if (want && stage.mode !== want) { stageModeBefore ??= stage.mode; stage.mode = want; }
  else if (!want && stageModeBefore) { stage.mode = stageModeBefore; stageModeBefore = null; }
  if (host) {
    if (box.parentElement !== host) host.appendChild(box);
    box.hidden = false; box.classList.add('inwidget'); box.style.height = '';
    $('#stageGrip').hidden = true;
  } else {
    parkStage();
    box.classList.remove('inwidget');
    box.hidden = !stageOn();
    const side = sideStage();
    const h = side ? 0 : st.prefs.stageH?.[stageHKey()];
    box.style.height = h ? Math.max(80, Math.min(Math.round(innerHeight * (dslot ? 0.6 : 0.8)), h)) + 'px' : '';
    $('#stageGrip').hidden = box.hidden;
    gripSide(side);
    if (side) placeSideWidth();
  }
  resizeStage();
}
/** Griff waagerecht (unter der Bühne) oder senkrecht (neben der seitlichen Bühne) beschriften */
function gripSide(side) {
  const grip = $('#stageGrip');
  if ((grip.dataset.side || '') === (side || '')) return;
  if (side) grip.dataset.side = side; else delete grip.dataset.side;
  grip.setAttribute('aria-orientation', side ? 'vertical' : 'horizontal');
  grip.setAttribute('aria-label', side ? t('Breite des Raumbilds') : t('Höhe des Raumbilds'));
  grip.title = side ? t('Ziehen: Breite des Raumbilds · Doppeltipp: zurücksetzen') : t('Ziehen: Höhe des Raumbilds · Doppeltipp: zurücksetzen');
}
// Griff am Raumbild: ziehen ändert die Höhe (oben) bzw. Breite (links/rechts, je Bereich gemerkt), Doppeltipp setzt sie zurück
{
  const grip = $('#stageGrip');
  let drag = null, lastTap = 0;
  const save = () => localStorage.setItem(PREFS, JSON.stringify(st.prefs));
  const reset = () => {
    const side = sideStage();
    const key = side ? 'stageW' : 'stageH', k = side ? st.area : stageHKey();
    if (st.prefs[key]) { delete st.prefs[key][k]; save(); }
    placeStage();
  };
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault(); grip.setPointerCapture?.(e.pointerId);
    const r = $('#stageBox').getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, h: r.height, w: r.width, side: sideStage(), moved: false };
    grip.classList.add('on');
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
    if (drag.side) {
      const dx = e.clientX - drag.x;
      const w = Math.max(STAGE_W_MIN, Math.min(stageWMax(), Math.round(drag.w + (drag.side === 'left' ? dx : -dx))));
      $('main > .left').style.setProperty('--stage-w', w + 'px'); drag.cur = w; resizeStage();
      return;
    }
    const h = Math.max(80, Math.min(Math.round(innerHeight * (drawerStageSlot() ? 0.6 : 0.8)), Math.round(drag.h + e.clientY - drag.y)));
    $('#stageBox').style.height = h + 'px'; drag.cur = h; resizeStage();
  });
  const end = (e) => {
    if (!drag) return;
    if (drag.cur && drag.side) { st.prefs.stageW = { ...(st.prefs.stageW || {}), [st.area]: drag.cur }; save(); }
    else if (drag.cur) { st.prefs.stageH = { ...(st.prefs.stageH || {}), [stageHKey()]: drag.cur }; save(); }
    // Doppeltipp am Touchscreen (dblclick kommt dort nicht überall an)
    if (e?.type === 'pointerup' && !drag.moved && e.pointerType !== 'mouse') {
      if (e.timeStamp - lastTap < 400) { lastTap = 0; reset(); } else lastTap = e.timeStamp;
    }
    drag = null; grip.classList.remove('on');
  };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  grip.addEventListener('dblclick', reset);
}
// Einstellungen › Aussehen geändert (auch die Vorgabe vom Pult) oder Bildschirm gedreht: Bühne neu einsetzen
onLayout(() => { applyStage(); requestAnimationFrame(resizeStage); });
$('#tStage').onclick = toggleStage;

// ------------------------------------------------------------------ Bereiche: Bedienen, Ablauf, Live
const ctx = { api, st, $, esc, banner: (...a) => banner(...a), askLogin: () => askLogin(), canOperate: () => canOperate(), canSetup: () => canSetup(), releaseAll: () => releaseAll(), stopAll: () => stopAll(), ensureStage: () => { if (!stageOn()) toggleStage(); } };
// Lampen im Raumbild auswählen (Szenen-Editor …): gemeinsamer Auswahl-Zustand, Chips im Raumbild, Leiste unten
ctx.getStage = () => stage;
ctx.applyStage = () => applyStage();
/** Fader aus der Auswahl im Raumbild (lampselect.js) ins Layout legen: Layout/Seite wie gewählt, ohne Layout ein neues „Fader“ */
ctx.addFader = async ({ layout, page, item }) => {
  if (!canSetup()) throw new Error(t('Nur mit Einrichte-Rechten.'));
  let l = st.layouts.find((x) => x.id === layout);
  if (!l) { l = createLayout(t('Fader'), []); st.layouts.push(l); }
  const pg = l.pages.find((p) => p.id === page) || l.pages[0];
  const it = faderItem(item);
  pg.items.push(it);
  saveLayouts(); renderLayoutBar(); buildPads();
  return { layout: l.name, page: pg.name, id: it.id };
};
ctx.lampSelect = mountLampSelect(ctx);
mountTouchGuard();   // Android: langes Drücken markiert nichts, kein Browser-Menü (Eingaben ausgenommen)
mountFnNotes(api, banner);   // Notizen je Funktion (📝 in den Editoren, im Ablauf angezeigt)
mountSongIndex(api);   // welche Abläufe/Funktionen Lieder sind (🎵 in Listen)
mountColorMix(api);   // Projekt-Option „Weiß und Amber automatisch mitmischen“
mountAiView({ api, st, kiosk: !!KIOSK });   // KI-Assistent: 3D-Bild für render_3d, Hinweis „KI zeigt gerade …“ mit Stopp
mountAiIndex(api);     // was der KI-Assistent angelegt hat (🤖 in Listen, bis „✓ übernehmen“)
ctx.songView = mountSongView(ctx);   // Lied-Ansicht: Bereich „Ablauf“ und Layout-Element „Lied“
ctx.presentChip = mountPresentChip(ctx);   // „Folgen“-Anzeige der Präsentation in Bedienen › Ablauf (Paket 5)
ctx.showView = mountShowView(ctx);   // Show abspielen: Bereich „Ablauf“ (Show), Layout-Element „Show“, Show-Schritt im Ablauf
// weitere Layout-Elemente (Solo-Gruppe, XY-Feld, RGB-Muster, Ablauf, Uhr)
var widgets = mountWidgets({ ...ctx, fnById: (id) => fnById(id), saveLayouts: () => saveLayouts(), buildPads: () => buildPads(),
  clearSpan: (id) => clearSpan(id),
  padColors: (f) => { const { c, bg } = padStyle(f); return { bg, glow: css(c, 0.9), edge: css(c, 1) }; },
  curPage: () => curPage(), pageOpts: () => pageOpts(), moveItem, wake: () => wake(), resync: () => resync(),
  setGroupLevel: (gid, v) => setFaderValue({ id: 'grp-' + gid, kind: 'level', groups: [gid], fixtures: [] }, v) });   /* Gruppe an/aus = Gruppen-Fader */
// Zustands-Rahmen (statusframes.js): vor Live und Ablauf, die sie benutzen
var frames = ctx.frames = mountStatusFrames({ ...ctx, controllerOf: (k) => controllerOf(k), cue: () => (typeof cueArea === 'undefined' ? null : cueArea?.current),
  openIo: () => { document.querySelector('#areas button[data-area="setup"]')?.click(); setupArea.showSub('io'); } });
var cueArea = mountCue(ctx);
const liveArea = mountLive(ctx);
// Wartung und Warnungen (DMX-Ausgang fehlt, Wartung fällig) – vor Einrichten, das die Betriebsstunden zeigt
const health = mountHealth(ctx, { openIo: () => { document.querySelector('#areas button[data-area="setup"]')?.click(); setupArea.showSub('io'); } });
ctx.health = health;
let newsShown = false;
// Versions-Feed und neue Fassung erkennen (lädt neu – außer gerade wird bearbeitet oder ein Fenster ist offen)
const news = mountNews(ctx, { busy: () => busyReason() });
// Smart Home (Philips Hue): Kopf-Knopf „⏹ Hue freigeben“ (vor Einrichten, das ihn auf der Seite Smart Home mitbenutzt)
ctx.smartChip = mountSmartHomeChip(ctx, { openSetup: () => { document.querySelector('#areas button[data-area="setup"]')?.click(); setupArea.showSub('smart'); } });
const setupArea = mountSetup(ctx);
// Notfall-Looks: Knopf 🆘 neben „Alles aus“ (emergency.js)
var sos = mountEmergency(ctx, { openSetup: () => { settings.open('projekt'); setTimeout(() => $('#ioEmergency')?.scrollIntoView({ block: 'center' }), 400); } });   /* Notfall-Looks: ⚙ Einstellungen › Projekt */
const projects = mountProjects(ctx);
const connect = mountConnect(ctx);
const syslog = mountSysLog(ctx);
const help = mountHelp(ctx);
window.ldcHelp = (topic) => help.open(topic);   /* ⓘ-Hinweise und leere Zustände: „In der Hilfe lesen“ (js/pagekit.js) */
window.ldcHelpDoc = (doc) => help.openDoc(doc);   /* Farbauswahl › Kamera ohne HTTPS: Anleitung HTTPS.md (js/colorpick.js) */
const update = mountUpdate(ctx);
// große Farbauswahl (zuletzt benutzt, eigene Farben, ＋ in die Palette) für alle Farbfelder mit data-pop – überall in der App
mountColorPop({ api, esc, banner: (...a) => banner(...a), root: document.body, canSave: () => canSetup() });
const alerts = mountAlerts({ api, st, banner: (...a) => banner(...a) });   // Warnungen: Neustart, Ausgang fehlt
mountCompanion({ api, banner: (...a) => banner(...a) });
const assistants = mountAssistants(ctx, {
  canSetup: () => canSetup(), askLogin: () => askLogin(),
  addLayout(l) { st.layouts.push(l); saveLayouts(); chooseLayout(l.id); showArea('play'); },
});
// Generator für Musik: „🎛 Licht nach Musik einrichten …“ und „🎬 Show aus Musik erzeugen …“ (aus Audio & Video, Licht nach Musik,
// Ton-Karte, Show-Editor über Ereignisse). Nach dem Anlegen: Seite „Musik“ in Bedienen bzw. die Show im Show-Editor öffnen
const musicAssist = mountMusicAssist(ctx, {
  async showPage(layoutId, pageId) {
    await refreshLayouts();
    if (!st.layouts.some((l) => l.id === layoutId)) return;
    chooseLayout(layoutId); st.pageId = pageId; buildPads(); showArea('play');
  },
});
const musicShow = mountMusicShow(ctx, { openShow: (id) => setupArea.openEditor?.('Show', id) });
document.addEventListener('ldc:music-assist', () => musicAssist.open());
document.addEventListener('ldc:music-show', (e) => musicShow.open(e.detail || {}));
const firstSteps = mountFirstSteps(ctx, {
  showArea: (a) => showArea(a),
  showSub: (n) => setupArea.showSub(n),
  menu: (m) => runMenu(m),
});
const roomArea = mountRoom(ctx, () => stage);
const access = mountAccess(ctx);
const quick = mountQuick(ctx);
// Zurück-Taste des Browsers/Handys: innerhalb der App zurück (Bereiche, Unterbereiche in Einrichten, offene Dialoge schließen)
let navFromHistory = false, navCur = null;
function navPush(state) {
  if (navFromHistory || KIOSK) return;
  const cur = navCur || history.state || {};
  if (cur.area === state.area && (cur.sub || '') === (state.sub || '')) return;
  if (!history.state) history.replaceState(navCur || { area: st.area, depth: 0 }, '');
  /* depth: wie viele Schritte innerhalb der App zurück möglich sind (← in der Brotkrumen-Zeile, orient.js) */
  state = { ...state, depth: (cur.depth || 0) + 1 };
  history.pushState(state, ''); navCur = state;
}
window.ldcNavDepth = () => (navCur || history.state || {}).depth || 0;
window.ldcNav = navPush;
addEventListener('popstate', (e) => {
  if (/^#einstellungen/.test(location.hash)) return;   /* Deep-Link #einstellungen/<reiter> öffnet settings.js (hashchange) */
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  if (dlg) { dlg.close('cancel'); history.pushState(navCur || { area: st.area }, ''); return; }   // erst den Dialog schließen, Stand bleibt
  const s = e.state || { area: 'play' };
  navCur = s;
  navFromHistory = true;
  try {
    showArea(s.area || 'play');
    if (s.area === 'setup' && s.sub) setupArea.showSub?.(s.sub);
  } finally { navFromHistory = false; }
});
function showArea(area) {
  const wanted = area;
  if (area !== st.area) {
    const a = ((area === 'setup' || area === 'room') && !canSetup()) ? 'play' : area;
    navPush(a === 'setup' ? { area: a, sub: setupArea.sub } : { area: a });   // Einrichten: mit dem Unterbereich, der gleich erscheint
  }
  if (KIOSK) area = 'play';
  if (!['play', 'cue', 'live', 'setup', 'room'].includes(area)) area = 'play';
  if ((area === 'setup' || area === 'room') && !canSetup()) area = 'play';
  /* merken, was gewählt wurde – auch wenn die Rechte (z. B. direkt nach dem Neuladen, vor der Anmeldung) erst einen anderen Bereich zeigen */
  if (!restoringArea && ['play', 'cue', 'live', 'setup', 'room'].includes(wanted)) localStorage.setItem(AREA_PREF, wanted);
  st.area = area;
  for (const b of document.querySelectorAll('#areas button')) b.classList.toggle('on', b.dataset.area === area);
  $('#areaPlay').hidden = area !== 'play'; $('#areaCue').hidden = area !== 'cue'; $('#areaLive').hidden = area !== 'live';
  $('#areaSetup').hidden = area !== 'setup'; $('#areaRoom').hidden = area !== 'room';
  document.body.classList.remove('area-play', 'area-cue', 'area-live', 'area-setup', 'area-room'); document.body.classList.add('area-' + area);
  if (area !== 'play' && stageModeBefore) { stage.mode = stageModeBefore; stageModeBefore = null; }   // Ansicht des Raumbild-Elements zurück, bevor der Bereich Raum seine Knöpfe setzt
  ctx.lampSelect.areaChanged(area);   // Auswahl im Raumbild (Szenen-Editor, Sequenz, Schnellzugriff) endet, bevor ein anderer Bereich das Raumbild einstellt
  roomArea.show(area === 'room');
  stage.opts.labels = area === 'room'; stage.opts.grid = area === 'room';
  if (area === 'setup') { setupArea.show(); firstSteps.card(); } else setupArea.hide?.();
  if (area !== 'play' && st.editing) { st.editing = false; buildPads(); }
  liveArea.show(area === 'live');
  applyStage();
  stage.resize?.();
  window.dispatchEvent(new Event('ldc:place'));   /* Brotkrumen, Rückweg-Chip (orient.js) */
}
$('#areas').addEventListener('click', (e) => { const b = e.target.closest('button[data-area]'); if (b) showArea(b.dataset.area); });
$('#pultSel')?.addEventListener('change', (e) => {   // Kiosk: zwischen den freigegebenen Layouts umschalten
  localStorage.setItem(PULT_PREF, e.target.value); st.pageId = null; buildPads();
});

// ------------------------------------------------------------------ Anmeldung und Rolle
function askLogin() {
  if (!online()) return;
  $('#loginInfo').textContent = api.can('operator')
    ? (api.hello?.user ? t('Angemeldet als {role} ({user}). Für mehr Rechte neu anmelden.', { role: ROLE_NAMES[api.role], user: api.hello.user })
      : t('Angemeldet als {role}. Für mehr Rechte neu anmelden.', { role: ROLE_NAMES[api.role] }))
    : t('Zum Bedienen bitte mit der PIN oder einem Konto anmelden.');
  $('#lgError').textContent = '';
  $('#lgPin').value = ''; $('#lgPass').value = '';
  $('#dlgLogin').showModal();
  $('#lgPin').focus();
}
$('#dlgLogin').addEventListener('close', async () => {
  if ($('#dlgLogin').returnValue !== 'ok') return;
  const pin = $('#lgPin').value.trim(), user = $('#lgUser').value.trim(), password = $('#lgPass').value;
  try {
    await api.login(pin ? { pin } : { user, password });
    banner('');
  } catch (e) {
    $('#lgError').textContent = e.code === 'locked' ? e.message : t('Anmeldung fehlgeschlagen.');
    $('#dlgLogin').showModal();
  }
});
$('#tUser').onclick = async () => {
  if (api.can('operator') && (await uiConfirm(api.hello?.user ? t('Angemeldet als {role} ({user}).\nAbmelden?', { role: ROLE_NAMES[api.role], user: api.hello.user }) : t('Angemeldet als {role}.\nAbmelden?', { role: ROLE_NAMES[api.role] }), { ok: t('Abmelden') }))) { await api.logout(); return; }
  if (!api.can('operator')) askLogin();
};
function applyRole() {
  const role = api.role;
  $('#roleName').textContent = online() ? (api.can('operator') ? ROLE_NAMES[role] : t('Anmelden')) : '…';
  $('#tUser').classList.toggle('guest', !api.can('operator'));
  document.body.classList.toggle('guest', online() && !api.can('operator') && !KIOSK);   /* Kopfzeile: „🔑 Anmelden“ direkt sichtbar */
  document.body.classList.toggle('readonly', !canOperate());
  for (const el of document.querySelectorAll('[data-role]')) el.hidden = !online() || !api.can(el.dataset.role);
  sos?.update();   // Knopf 🆘: ohne Looks nur für Techniker
  if (!canSetup() && st.editing) st.editing = false;
  if ((st.area === 'setup' || st.area === 'room') && !canSetup()) { restoringArea = true; try { showArea('play'); } finally { restoringArea = false; } }
  /* nach dem Neuladen: sobald die Rechte da sind, wieder auf die zuletzt gewählte Seite */
  const saved = KIOSK ? null : localStorage.getItem(AREA_PREF);
  if (saved && saved !== st.area && (saved === 'setup' || saved === 'room') && canSetup()) showArea(saved);
}

// ------------------------------------------------------------------ Menü: Import, Speichern
$('#tMenu').onclick = (e) => { e.stopPropagation(); closeOverflow(); $('#menu').hidden = !$('#menu').hidden; };
$('#tLogin').onclick = () => askLogin();
mountOverflow();   /* „⋯ Mehr“-Menüs und 🧰 Werkzeuge (js/overflow.js) */
document.addEventListener('click', (e) => { if (!e.target.closest('#menu')) $('#menu').hidden = true; });
$('#menu').addEventListener('click', (e) => {
  const m = e.target.closest('button[data-m]')?.dataset.m;
  if (!m) return;
  $('#menu').hidden = true;
  runMenu(m);
});
// selten Gebrauchtes aus dem Menü liegt im Fenster „Projekte“ (Beispielprojekt, Simulator-Import)
$('#dlgProjects').addEventListener('click', (e) => {
  const m = e.target.closest('button[data-m]')?.dataset.m;
  if (m === 'settings') return;
  if (!m) return;
  $('#dlgProjects').close();
  runMenu(m);
});
/** Kiosk-Anzeige am Pi für das aktuelle Layout an/aus (Liste „pultLayouts“ im Projekt) */
async function setPiLayout(on) {
  const id = st.layoutId, name = curLayout()?.name || t('Automatisch');
  const list = st.pultLayouts || [];
  const next = on ? [...list.filter(layoutExists).filter((x) => x !== id), id] : list.filter((x) => x !== id);
  try {
    await api.call('project.extra.set', { key: 'pultLayouts', value: next });
    st.pultLayouts = next; updatePultMenu();
    banner(on ? t('„{name}“ ist für den Kiosk freigegeben ({n} freigegeben).', { name, n: next.length }) : t('„{name}“ ist nicht mehr für den Kiosk freigegeben.', { name })); setTimeout(() => banner(''), 3500);
  } catch (err) { banner(err.message, 'bad'); }
}
async function runMenu(m) {
  if (m === 'import') $('#importFile').click();
  if (m === 'demo') { await renderDemos(); $('#dlgDemo').showModal(); }
  if (m === 'undo' || m === 'redo') {
    try { await api.call(m === 'undo' ? 'project.undo' : 'project.redo'); banner(m === 'undo' ? t('Rückgängig gemacht.') : t('Wiederholt.')); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
  }
  if (m === 'save') projects.save();
  if (m === 'projects') projects.open();
  if (m === 'history') ctx.history.open();
  if (m === 'access') settings.open('zugang');   /* früher ☰ › Zugang & PINs, jetzt ⚙ Einstellungen › Zugang */
  if (m === 'settings') settings.open();
  if (m === 'kiosk') {   // ein Fenster: Kiosk-Link (Tablets) und Anzeige am Bildschirm des Pi
    const l = curLayout();
    if (!l) { banner(t('Erst ein eigenes Layout wählen (oben in der Auswahl) – „Alle Funktionen“ hat keinen Kiosk-Link.'), 'bad'); return; }
    connect.open(l, { pi: (st.pultLayouts || []).includes(st.layoutId), setPi: setPiLayout });
  }
  if (m === 'reload') { window.ldcReloading = true; location.reload(); return; }
  if (m === 'connect') connect.open();
  if (m === 'ready') ready.open();
  if (m === 'trouble') { showArea('live'); document.getElementById('tsSection')?.scrollIntoView({ block: 'start' }); }
  if (m === 'log') syslog.open();
  if (m === 'first') firstSteps.open();
  if (m === 'assist') assistants.open();
  if (m === 'alerts') { alerts.enableNotifications().then((t) => { banner(t); setTimeout(() => banner(''), 6000); }); }
  if (m === 'help') help.open();
  if (m === 'news') news.open();
  if (m === 'update') update.open();
  if (m === 'print') openPrint(api, banner, { st });
  if (m === 'password') access.openPassword();
}
// Beispielprojekte (sim/examples.js, nach Art gruppiert) – laufen wie jede Show über die API in QLC+
async function renderDemos() {
  const box = $('#demoList'); if (box.dataset.done) return;
  const [{ EXAMPLES }, { ROOM_CATS }] = await Promise.all([import('../sim/examples.js'), import('../sim/rooms.js')]);
  box.innerHTML = Object.entries(ROOM_CATS).map(([cat, label]) => {
    const list = Object.entries(EXAMPLES).filter(([, x]) => x.cat === cat);
    return list.length ? `<h3 class="demohead">${esc(label)}</h3>` + list.map(([k, x]) => `<button type="button" data-demo="${k}"><b>${esc(x.label)}</b><small>${esc(x.desc)}</small></button>`).join('') : '';
  }).join('');
  box.dataset.done = '1';
}
$('#dlgDemo').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-demo]'); if (!b) return;
  if (!(await uiConfirm(t('Das Beispiel ersetzt das laufende Projekt (Lampen, Szenen, Layouts). Nicht gespeicherte Änderungen gehen verloren. Fortfahren?'), { danger: true, ok: t('Ersetzen') }))) return;
  $('#dlgDemo').close();
  try {
    const { EXAMPLES } = await import('../sim/examples.js');
    const { createLayout } = await import('../sim/layouts.js');
    const ex = EXAMPLES[b.dataset.demo];
    const show = ex.build();
    banner(t('Beispiel wird geladen …'));
    let layouts = show.layouts;
    if (!layouts) { const layout = createLayout(ex.layout || ex.label, show.functions); layout.pages[0].name = t('Seite {n}', { n: 1 }); layouts = [layout]; }
    demoLayout = layouts[0]?.id || null;
    const r = await importSimulatorShow(api, { ...show, layouts });
    if (takeDemoLayout()) buildPads();   /* Layouts schon neu geladen: jetzt umschalten (sonst beim Neuladen in reloadShow) */
    banner(t('Beispiel geladen: {fixtures} Lampen, {functions} Funktionen. Zum Behalten unter ☰ › Projekte speichern.', { fixtures: r.fixtures, functions: r.functions }));
    setTimeout(() => banner(''), 6000);
  } catch (err) { banner(t('Beispiel: {error}', { error: err.message }), 'bad'); }
});
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    if (!(await uiConfirm(t('Die Show ersetzt das laufende Projekt in LightDeck Console (Lampen, Szenen, Layouts).\nVorher speichern, falls es noch gebraucht wird. Fortfahren?'), { danger: true, ok: t('Ersetzen') }))) return;
    banner(t('Show wird importiert …'));
    const r = await importSimulatorShow(api, json);
    banner(t('Show importiert: {fixtures} Lampen, {functions} Funktionen, {layouts} Layouts.', { fixtures: r.fixtures, functions: r.functions, layouts: r.layouts }) + (r.warnings.length ? ' ' + t('Hinweise: {list}', { list: r.warnings.join(' · ') }) : ''));
  } catch (err) { banner(t('Import: {error}', { error: err.message }), 'bad'); }
});

// ------------------------------------------------------------------ Verbindung und Ereignisse
let bannerTimer = null;
function banner(text, kind = '', ms) {   // ms: eigene Anzeigedauer (sonst Fehler 6 s, Hinweise bis zum nächsten Banner)
  const b = $('#banner');
  if (!text) { b.hidden = true; return; }
  b.textContent = text; b.className = 'banner ' + kind; b.hidden = false;
  b.style.top = Math.max(4, Math.round(document.querySelector('header')?.getBoundingClientRect().bottom ?? 50)) + 4 + 'px';   /* überlagert, unter der Kopfzeile */
  clearTimeout(bannerTimer);
  const t = ms ?? (kind === 'bad' ? 6000 : null);
  if (t) bannerTimer = setTimeout(() => { b.hidden = true; updateMode(); }, t);
}
// Verbindungsanzeige (Punkt, „Verbindung weg – Stand vor … s“, Sperre der Bedienung, Hinweistafel) und Fehlerfänger
const saveState = mountSaveState({ api, $, openProjects: () => projects.open() });   /* „✓ gespeichert“ / „⟳ speichert …“ oben */
const conn = mountConnState({ api, $, banner, isBusy: () => !!loading || saveState.saving });
// ⚙ Einstellungen (Reiter Gerät, Projekt, Verbindung, Zugang, System); #einstellungen/<reiter> öffnet direkt
mountLayout(api);
var settings = mountSettings({ ...ctx, conn, access, setupArea, runMenu: (m) => runMenu(m), stageChanged: () => { stage.resize?.(); stage.dirty = true; }, onProjectTab: () => opMode?.renderSettings() });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-settings]'); if (b) { e.preventDefault(); settings.open(b.dataset.settings); } });
// Orientierung (Redesign R3): Einrichten-Startseite, Brotkrumen, Absprung- und Rückweg-Chips, Suche (Strg+K / 🔍)
var orient = mountOrient({ ...ctx, kiosk: !!KIOSK, setupArea, roomArea, help, settings, showArea: (a) => showArea(a), extraItems: () => glossary?.items() || [],
  openLayout: (id) => { if (!layoutExists(id)) return; chooseLayout(id); $('#layoutSel').value = st.layoutId; } });
// Paket 1 (Ideen-Sammlung 3): Lampe finden, Gesundheits-Check, Erklär-Modus
var lampFind = mountLampFind(ctx, { showArea: (a) => showArea(a), setupArea, roomArea });
var ready = mountHealthCheck(ctx, { jump: (go) => orient.jump(go), settings, runMenu: (m) => runMenu(m), lampFind });
var glossary = mountGlossary(ctx, { help, kiosk: !!KIOSK });
// Paket 3 (Ideen-Sammlung 3): Bediener-Modus „Nur das Nötigste“ und Redner-Fernbedienung
var opMode = mountOpMode(ctx, { ready, toggleBlackout, stopAll, holdToConfirm, openSos: () => $('#bSos').click(), sosVisible: () => !$('#bSos').hidden });
var remoteAdmin = ctx.remoteAdmin = mountRemoteAdmin(ctx);
ctx.templates = mountTemplates(ctx);
ctx.history = mountHistory(ctx);
$('#tReady').addEventListener('click', () => ready.open());
$('#fxFind').addEventListener('click', () => lampFind.choose('setup'));
$('#roomFind').addEventListener('click', () => lampFind.choose('room'));
// Paket 2 (Ideen-Sammlung 3): Stimmungs-Pakete und Einrichtungs-Assistent – Knöpfe mit data-moodpack / data-rigwizard überall
var moodPack = mountMoodPack({ ...ctx, onChanged: () => reloadShow() });
var rigWizard = mountRigWizard(ctx, { lampFind, ready, moodPack, showArea: (a) => showArea(a), setupArea, chooseAutoLayout: () => chooseLayout(AUTO_LAYOUT) });
document.addEventListener('click', (e) => {
  const w = e.target.closest('[data-rigwizard]'), m = e.target.closest('[data-moodpack]');
  if (!w && !m) return;
  if (!canSetup()) { askLogin(); return; }
  e.preventDefault();
  for (const d of document.querySelectorAll('dialog[open]')) if (d.id !== (w ? 'dlgRig' : 'dlgMood')) d.close();   /* Erste Schritte, Projekte … schließen */
  if (w) rigWizard.open({ fresh: w.dataset.rigwizard === 'new' });
  else moodPack.open({ pack: m.dataset.moodpack || undefined });
});
function updateMode() {
  conn.update();
  $('.master').classList.toggle('noqlc', !canOperate());
  applyRole();
  updatePads();
}

// was gerade nicht neu geladen werden darf (Bearbeitung offen) – auch für den Hinweis auf eine neue Fassung
function busyReason() {
  return st.editing ? t('Layout wird bearbeitet')
    : savePending ? t('Layout wird gespeichert')
    : document.querySelector('dialog[open]') ? t('ein Fenster ist offen')
    : document.querySelector('#scList button.draft') ? t('blind vorgemerkte Szenen')
    : document.querySelector('.cueeditor.dirty') ? t('ungespeicherte Schritte')
    : typing() ? t('Eingabe läuft') : '';
}
/** Eingabefeld mit dem Fokus (Text, Zahl, Auswahl) – beim Neuzeichnen ginge die Eingabe verloren */
function typing() {
  const a = document.activeElement;
  return !!a && a !== document.body && a.matches('textarea, select, [contenteditable="true"], input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"])')
    && !!a.closest('main');
}
let resyncs = 0, lastOpen = null;
function loadInfo() {
  return api.call('system.info').then((i) => { st.info = i; $('#aboutLine').textContent = t('{name} · API {api} · Basis QLC+ {qlc}', { name: i.name, api: i.api, qlc: i.qlcVersion }); }).catch(() => {});
}
/** nach dem Wiederverbinden: alles, was die Oberfläche zwischengespeichert hat, ist neu geladen (reloadShow) – hier der Rest */
let refreshLater = null;
function afterReconnect(info) {
  resyncs++;
  // offener Unterbereich in „Einrichten“ neu laden – nicht mitten in einer Bearbeitung oder Eingabe, dann sobald sie vorbei ist
  clearInterval(refreshLater); refreshLater = null;
  if (!busyReason()) setupArea.refresh?.();
  else {
    const t0 = Date.now();
    refreshLater = setInterval(() => {
      if (!api.connected || Date.now() - t0 > 120000) { clearInterval(refreshLater); refreshLater = null; return; }
      if (busyReason()) return;
      clearInterval(refreshLater); refreshLater = null; setupArea.refresh?.();
    }, 1500);
  }
  widgets?.refreshLive?.(); updateFaders(); updatePads();
  api.emit('resync', info);
  // Server-Neustart meldet alerts.js; sonst kurz bestätigen
  if (!info.restarted && !info.relogin && info.offlineMs > 1500) banner(t('Wieder verbunden – alles aktualisiert.'), 'ok', 2500);
}
api.on('session-lost', () => {
  if (KIOSK && !api.hello?.login) return;
  banner(t('Anmeldung abgelaufen – bitte neu anmelden.'), 'bad', 8000);
  askLogin();
});
api.on('open', async (info) => {
  lastOpen = { reconnect: !!info?.reconnect, restarted: !!info?.restarted, relogin: !!info?.relogin, offlineMs: info?.offlineMs || 0 };
  health.refresh();
  if (!newsShown) { newsShown = true; setTimeout(() => news.afterLoad(), 2500); }
  updateMode();
  if (api.role === 'none') { banner(t('Ansehen ohne Anmeldung ist abgeschaltet.')); buildPads(); askLogin(); return; }
  await api.subscribe(['functions', 'fixtures', 'engine', 'project']);
  if (!st.info || info?.restarted) loadInfo();
  await reloadShow();
  updateMode();
  if (info?.reconnect) afterReconnect(info);
});
api.on('close', () => { faderHold.clear(); updateMode(); buildPads(); });
api.on('function.state', (d) => { st.running[d.id] = d.running; updatePads(); });
api.on('function.list', () => api.call('function.list').then((l) => { st.fnList = l; }).catch(() => {}));
api.on('function.intensity', (d) => { st.intensity[d.id] = d.intensity; updateFaders(); });
api.on('function.list', scheduleReload);
api.on('fixture.list', scheduleReload);
api.on('fixture.changed', scheduleReload);
api.on('group.list', scheduleReload);
$('#unsaved').addEventListener('click', () => projects.save());
// project.state kommt bei jeder Änderung (auch Autospeichern): neu laden nur, wenn sich der Aufbau geändert hat
let projectShape = '';
api.on('project.state', (d) => {
  $('#unsaved').hidden = !(d && d.modified && api.can('technician'));
  const shape = d ? [d.loaded, d.fixtures, d.functions, d.universes, d.workspacePath].join('|') : '';
  if (shape !== projectShape) { projectShape = shape; scheduleReload(); }
});
// geänderte Szenen/Funktionen (z. B. Werte im Szenen-Editor eines anderen Geräts): gebündelt neu laden – Kachelfarben
api.on('function.changed', () => scheduleReload(700));
api.on('project.extra', (d) => {
  if (d.key === 'layouts' && (savePending || st.editing || layoutsUnsaved)) { layoutsStale = true; return; } // später nachholen (refreshLayouts)
  if (d.key === 'simulator' && performance.now() - (st.ownExtraSave || 0) < 3000) return; // eigene Raum-Änderung
  if (d.key === 'layoutLive') {   // Tempo/Submaster eines anderen Geräts
    api.call('project.extra.get', { key: 'layoutLive' }).then((r) => { st.layoutLive = { ...(r.value || {}), ...Object.fromEntries(liveOwn) }; widgets.refreshLive(); updateFaders(); }).catch(() => {});
    return;
  }
  if (d.key === 'layouts') { refreshLayouts(); return; }
  if (d.key === 'emergency') return;   // lädt emergency.js selbst
  if (d.key === 'pultLayouts' || d.key === 'piLayout') { loadPiLayout().then(() => { if (PULT) { st.pageId = null; buildPads(); } }); return; }
  scheduleReload();
});
api.on('engine.state', (d) => {
  st.blackout = !!d.blackout; st.gm = d.grandMaster;
  if (!fader.dragging && performance.now() - fader.lastSent > 600) setMaster(st.gm, false);
  updatePads();
});
api.on('engine.level', (d) => { if (d.value > 0) st.levels[d.key] = d.value; else delete st.levels[d.key]; updateFaders(); frames?.update(); widgets?.update?.(); });
api.on('universe.values', (d) => {
  if (d.b64) { const s = atob(d.b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); st.store.set(d.universe, b); }
  else if (d.values) st.store.set(d.universe, Uint8Array.from(d.values));
  else if (d.changes) { const b = st.store.get(d.universe); for (const [ch, v] of d.changes) if (ch >= 1 && ch <= 512) b[ch - 1] = v; st.store.lastUpdate = performance.now(); }
});

// ------------------------------------------------------------------ Bühne
// Bühne: überall Live-Ansicht, im Bereich „Raum“ bearbeitbar (Lampen ziehen, Raum-Editor im Grundriss)
const stage = new StageView($('#stage'), {
  get readOnly() { return st.area !== 'room' || !canSetup(); },
  get selected() { return st.area === 'room' ? roomArea.selected : null; },
  conflicts: new Set(),
  get show() { return st.show; },
  get store() { return st.preview || st.store; },   // Vorschau (Szenen-Editor): Szenenwerte über der Ausgabe
  get blackout() { return st.preview?.probe ? false : st.blackout; },   // 🎭 Probe zeigt den Schritt, auch bei Blackout
  marks: () => frames?.marks(),   // Zustands-Rahmen an Lampen (Übersteuerung, Probleme, kurz geändert)
  get roomEdit() { return roomArea.editor; },
  fixture: (id) => st.show.fixtures.find((f) => f.id === id),
  select(id) { if (st.area === 'room') roomArea.select(id); },
  // mehrere Lampen wählen, Achse sperren (Bereich „Raum“)
  isSelected: (id) => st.area === 'room' && roomArea.isSelected(id),
  selection: () => (st.area === 'room' ? roomArea.selection() : []),
  toggle(id) { if (st.area === 'room') roomArea.toggle(id); },
  selectMany(ids, add) { if (st.area === 'room') roomArea.selectMany(ids, add); },
  setPrimary(id) { if (st.area === 'room') roomArea.setPrimary(id); },
  get axis() { return st.area === 'room' ? roomArea.axis : ''; },
  get multi() { return st.area === 'room' && roomArea.multi; },
  onFixtureMoved(f) { roomArea.moved(f); },
  save() {
    rememberCamera();                            // Blickwinkel in diesem Browser merken (alle Bereiche)
    if (st.area === 'room') roomArea.save();     // im Bereich „Raum“ zusätzlich als Standard im Projekt
  },
});
stage.opts.labels = false; stage.opts.grid = false; stage.opts.haze = 0.6;

// Raumbild sparsam zeichnen (Handy: Akku, Wärme, Speicher – ein Tab, der dauernd mit voller Bildrate zeichnet, wird eher beendet):
// nur sichtbar (Tab vorn, Raumbild eingeschaltet und im Bild), flüssig nur während sich etwas tut (neue Werte, Ziehen/Drehen,
// Strobe, Bereich „Raum“), sonst 4 Bilder je Sekunde; Handys/Tablets höchstens 30 Bilder je Sekunde.
const COARSE = matchMedia('(pointer: coarse)').matches;
/* Raumbild-Qualität (⚙ Einstellungen › Dieses Gerät): hoch = immer flüssig, sparsam = höchstens 20 Bilder je Sekunde, ruhend 2 */
const frameMs = () => { const q = stageQuality(); return q === 'high' ? 0 : q === 'low' ? 1000 / 20 - 2 : (COARSE ? 1000 / 30 - 2 : 0); };
const idleFrameMs = () => (stageQuality() === 'low' ? 500 : 250);
let stageFrames = 0, lastDraw = 0, lastStoreUpd = -1, lastShowRef = null, stageActiveUntil = 0;
var stageInView = true;
if ('IntersectionObserver' in window) new IntersectionObserver((es) => { stageInView = es[es.length - 1].isIntersecting; }).observe($('#stageBox'));
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchmove']) $('#stage').addEventListener(ev, () => { stageActiveUntil = performance.now() + 1500; }, { passive: true });
// Ausgabewerte (universe.values, der größte Teil des Datenverkehrs) nur abonnieren, solange sie jemand sieht: Raumbild sichtbar,
// Bereich „Live“ oder Szenen-Vorschau. Sonst nach 15 s abbestellen – spart im vollen WLAN die meisten Daten je Gerät.
var liveUnis = [], liveIdleSince = 0;
const LIVE_KEEP_MS = 15000;
function needLive() {
  if (document.hidden) return false;
  if (st.area === 'live' || st.preview) return true;
  return !$('#stageBox').hidden && stageInView;
}
function syncLiveSubs() {
  const now = performance.now();
  if (needLive()) liveIdleSince = 0; else if (!liveIdleSince) liveIdleSince = now;
  const keep = !liveIdleSince || now - liveIdleSince < LIVE_KEEP_MS;
  const want = keep ? liveUnis.map((u) => 'universe.' + u) : [];
  const have = [...api.topics].filter((x) => x.startsWith('universe.'));
  const drop = have.filter((x) => !want.includes(x)), add = want.filter((x) => !have.includes(x));
  if (drop.length) api.unsubscribe(drop).catch(() => {});
  if (add.length) api.subscribe(add).catch(() => {});
}
setInterval(syncLiveSubs, 1000);
document.addEventListener('visibilitychange', () => syncLiveSubs());
function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden || $('#stageBox').hidden || !stageInView) {   // sichtbar: oben (eingeschaltet) oder als Element „Raumbild“ im Layout
    // lange nicht gezeigt: Zeichenfläche freigeben (Android-Chrome beendet Tabs mit viel Speicher zuerst); beim Zeigen neu
    if (!stage.released && now - lastDraw > 30000) { stage.canvas.width = 1; stage.canvas.height = 1; stage.released = true; }
    return;
  }
  if (stage.released) { stage.released = false; stage.resize(); }
  const store = st.preview || st.store;
  if (store.lastUpdate !== lastStoreUpd || st.show !== lastShowRef || stage.dirty || st.preview) stageActiveUntil = Math.max(stageActiveUntil, now + 1000);
  const active = now < stageActiveUntil || stage.animating || st.area === 'room';
  if (now - lastDraw < (active ? frameMs() : idleFrameMs())) return;
  lastDraw = now; lastStoreUpd = store.lastUpdate; lastShowRef = st.show; stage.dirty = false;
  stage.draw(now / 1000); stageFrames++;
}

applyStage(); renderFader(); updateMode(); buildPads(); showArea(KIOSK ? 'play' : (localStorage.getItem(AREA_PREF) || st.area));   /* gemerkter Bereich (updateMode hat vor der Anmeldung evtl. schon auf Bedienen gestellt) */
requestAnimationFrame(loop);
window.ldc = { api, st, settings, orient, lampFind, ready, glossary, moodPack, rigWizard, opMode, remoteAdmin, dialogs, room: roomArea, stage, frames, lampSelect: ctx.lampSelect, alerts, errors: conn.errors, conn, saveLayouts: () => saveLayouts(), dbg: () => ({ savePending, layoutsVersion, layoutsRev, layoutsUnsaved, editing: st.editing, loading: !!loading, pointers: [...pointersDown.keys()], deferred: afterPointer.size, resyncs, lastOpen, openAgo: api.lastOpen ? Math.round((Date.now() - api.lastOpen) / 1000) : null, lastDrop: api.lastDrop ? { why: api.lastDrop.why, ago: Math.round((Date.now() - api.lastDrop.at) / 1000) } : null, conn: api.state, stale: api.staleMs, stats: api.stats, frames: stageFrames }) }; // für Experimente in der Konsole und Tests

// Sprache der Oberfläche (je Gerät) – ☰ › 🌐
{
  const sel = document.getElementById('langSel');
  if (sel) {
    sel.innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === lang ? 'selected' : ''}>${v}</option>`).join('');
    sel.addEventListener('change', () => setLang(sel.value));
    sel.closest('label')?.setAttribute('translate', 'no');
  }
}

// Kanalgruppen geändert (Einrichten › Gruppen): Fader „Kanäle“ neu zeichnen
api.on('chgroup.list', (l) => { st.chgroups = l; if (!$('#areaPlay')?.hidden) buildPads(); });
