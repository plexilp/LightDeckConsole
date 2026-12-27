// LightDeck Console – Einrichten › Lieder: Lied-Bibliothek mit Teilen (Intro, Strophe, Refrain …), Basis-Stimmung und Reihenfolge.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-LIEDER-AUSWAHL.md, Teil A (Stufe A1).
//
// Daten (Projekt, Schlüssel "songs"): [{ id, title, folder, base, chaser, parts: [{ id, kind, name, color, changes, fadeMs,
//   effects: [Funktions-IDs], scene, coll, notes? }], order: [Teil-IDs, Wiederholungen erlaubt], notes?, lineup? }]
//   notes (Lied) / parts[].notes (Teil) = Notizen für Ton und Licht, im Betrieb im Ablauf und in der Lied-Ansicht zu sehen;
//   lineup = Besetzung [{ name, role, place, note }] (wer spielt was, wo – z. B. für Mikros und Spots auf Solisten). Optional.
//   changes = { energy: Stufen (±10 % je Stufe, alle Lampen), energies: [{ group | fixtures: [QLC-IDs], energy: Stufen }],
//     colors: [{ group | fixtures: [QLC-IDs], hex, level }], chans: [{ group | fixtures: [QLC-IDs], role: Kanalart, value: 0–255 }] }
//   „energies“ und „chans“ (Energie bzw. Kanäle je Gruppe/Auswahl) sind optional – ältere Lieder haben sie nicht. Kanäle werden über die
//   Kanalart (role, z. B. strobe, white) gemerkt, nicht über die Kanalnummer: so passen sie auch nach einem Modus-Wechsel der Lampe,
//   nach Änderungen der Basis und nach Export/Import (dort werden nur Lampen- und Gruppen-IDs umgeschrieben).
// Abbildung auf QLC+ (alles läuft in QLC+, auch ohne Browser): je Teil mit Änderungen eine echte Szene „<Lied> › <Teil>“ =
// Werte der Basis-Szene mit den Änderungen (berechnet, damit ein Teil auch dunkler sein kann – eine HTP-Kollektion könnte das
// nicht); mit Effekten eine Kollektion „<Lied> › <Teil> ✦“ = Teil-Szene + Effekte. Das Lied ist ein Ablauf „Lied: <Titel>“ mit
// den Teilen in der Reihenfolge als Schritte (Halten ∞, Überblendzeit je Teil). Ändert sich die Basis, werden die Teil-Szenen neu
// berechnet – die eigenen Änderungen eines Teils bleiben.
// API: project.extra.get/set, function.list/rename/delete/path.set/start/stop, scene.get/create/values.set, collection.create/update,
// chaser.create/steps.set, group.list, fixture.list. Weitergeben (Export/Import als .ldcsong): songtransfer.js.
// Redesign R4: Anspielen oben (Basis/Teil, eine Vorschau, folgt der Basis), Basis direkt im Lied (songbase.js), „⧉ Kopie für dieses
// Lied“, Szenen-Editor als Schublade (ctx.openSceneDrawer, drawer.js), „Mehr“-Abschnitte je Gerät gemerkt (morefold.js).
import { KIND_DEFS, ENERGY_STEP, normT, hasChanges, targetIds, computePart, newPart as coreNewPart, nextPartName, buildSong as coreBuildSong, ownIds, materializeSteps, applyLook } from './core/songcore.js';   // gemeinsamer Kern (auch im Server, MCP)
import { colorMix } from './colormix.js';
import { ROLE_LABELS } from '../sim/fixtures.js';
import { listTools, byFolder } from './listsort.js';
import { fnOptions, byName } from './fnselect.js';
import { t, tn } from './i18n.js';
import { cleanLineup, cleanText, SONG_NOTES_MAX, PART_NOTES_MAX, LINEUP_MAX } from './core/notecore.js';
import { exportSongs, mountSongImport } from './songtransfer.js';
import { mountSongLibrary } from './songlibrary.js';
import { isAiSong, onAiIndex, acceptButton, acceptAi } from './aiindex.js';
import { jumpChip } from './jumpchip.js';
import { mountBaseCard } from './songbase.js';
import { foldHtml } from './morefold.js';
import { drawerOpen } from './drawer.js';
import { uiConfirm, uiPrompt } from './uidialog.js';

/** Arten von Teilen (Schlüssel bleibt gleich, Anzeige übersetzt) mit Standardfarbe der Kachel */
export const KINDS = {
  intro: { label: t('Intro'), color: KIND_DEFS.intro.color },
  verse: { label: t('Strophe'), color: KIND_DEFS.verse.color },
  prechorus: { label: t('Pre-Chorus'), color: KIND_DEFS.prechorus.color },
  chorus: { label: t('Refrain'), color: KIND_DEFS.chorus.color },
  bridge: { label: t('Bridge'), color: KIND_DEFS.bridge.color },
  instrumental: { label: t('Instrumental'), color: KIND_DEFS.instrumental.color },
  outro: { label: t('Outro'), color: KIND_DEFS.outro.color },
  ending: { label: t('Schluss'), color: KIND_DEFS.ending.color },
};
const EFFECT_TYPES = ['RGBMatrix', 'EFX', 'Chaser', 'Sequence'];

/** grober Name einer Farbe („blau“) – liegt jetzt in scenecolor.js (auch für die Farbfelder der Szenen) */
export { colorName } from './scenecolor.js';
import { colorName } from './scenecolor.js';

export { hasChanges, computePart };   // aus dem gemeinsamen Kern (js/core/songcore.js)

/**
 * @param {{api, st, $, esc, banner, lampSelect}} ctx
 * @param {(type: string, id: number) => void} openEditor  Funktion im passenden Editor öffnen (Szenen-Editor)
 */
export function mountSongs(ctx, openEditor) {
  const { api, st, $, esc, banner } = ctx;
  const box = $('#setupSongs');
  box.innerHTML = `<div class="row"><button type="button" data-new class="primary">＋ ${t('Lied')}</button>
      <label>${t('Neues Lied wie …')} <select data-like aria-label="${t('Neues Lied wie …')}"></select></label>
      <span class="grow"></span><span class="muted small" data-info></span>
      <button type="button" data-expall title="${t('Alle angezeigten Lieder mit ihren Szenen, Effekten und Lampen als Datei herunterladen')}">⬇ ${t('Alle exportieren')}</button>
      <button type="button" data-import title="${t('Lieder aus einer .ldcsong-Datei übernehmen')}">⬆ ${t('Lied importieren …')}</button>
      <button type="button" data-libins title="${t('Lied aus der Bibliothek auf diesem Gerät einfügen (mit Szenen, Effekten und Lampen)')}">⬇ ${t('Aus der Bibliothek einfügen …')}</button></div>
    <div class="sgpvbar" data-pvbar role="status" aria-live="polite" hidden></div>
    <div class="scgrid sggrid"><ul class="sclist" data-list aria-label="${t('Lieder')}"></ul><div class="sgedit" data-edit></div></div>`;
  const q = (k) => box.querySelector(`[data-${k}]`);
  let songs = [], rev = null, cur = null, selPart = null, selOrder = -1;
  let fns = [], scenes = [], groups = [], fixtures = [];
  let pick = false;   // Lampen im Raumbild wählen (für Farbe einer Auswahl)

  const simFx = (qid) => st.show?.fixtures?.find((f) => f.qlcId === qid);
  const env = () => ({ fixtures, groups, simFx, colorMix: colorMix() });
  const fnName = (id) => fns.find((f) => f.id === id)?.name;
  const allOwn = () => new Set(songs.flatMap((s) => [...ownIds(s)]));

  // ---------------------------------------------------------------- Laden und Speichern
  // Fehler beim Laden (Verbindung weg) werfen, statt mit einer leeren Liste weiterzumachen: sonst überschriebe das nächste Speichern
  // (neues Lied, Import) alle Lieder im Server mit der leeren bzw. kleinen Liste
  async function loadData() { applyData(await api.call('project.extra.get', { key: 'songs' })); }
  function applyData(r) {
    songs = Array.isArray(r?.value) ? r.value : [];
    rev = r?.rev ?? null;
    unsaved = false;
    for (const s of songs) { s.parts ||= []; s.order ||= []; for (const p of s.parts) { p.changes ||= {}; p.effects ||= []; } }
    calcScenes();
  }
  async function loadFns() {
    const [f, g, fx] = await Promise.all([api.call('function.list'), api.call('group.list').catch(() => []), api.call('fixture.list').catch(() => [])]);
    fns = f; groups = g; fixtures = fx;
    calcScenes();
  }
  /* Basis-Auswahl: Szenen, die keinem Lied als Teil gehören – nach jedem Laden der Lieder neu (sonst fehlten Szenen, die nur ein
     inzwischen gelöschtes Lied als Teil benutzt hatte) */
  function calcScenes() { const own = allOwn(); scenes = fns.filter((x) => x.type === 'Scene' && !own.has(x.id)); }
  let saveChain = Promise.resolve(), busy = 0;   // busy: eigenes Speichern/Berechnen läuft (Ereignisse davon nicht neu laden)
  let unsaved = false;   // letztes Speichern ist gescheitert (Verbindung weg): beim nächsten Öffnen erst die eigenen Änderungen senden
  // gen: zählt eigene Änderungen. Ein Neuladen vom Server (Öffnen, Ereignis eines anderen Geräts) übernimmt seinen Stand nur, wenn
  // während des Holens nichts geändert wurde – sonst überschriebe der ältere Stand die eben gemachte Änderung (langsames WLAN, Pi)
  let gen = 0;
  const dbg = { applies: 0, renders: 0, skipped: 0 };
  window.ldcSongsDbg = () => ({ ...dbg, scenes: scenes.map((f) => f.id).slice(0, 40), own: [...allOwn()].slice(0, 40), gen, busy, unsaved, pendingCommit: !!pendingCommit, noteTimer: !!noteTimer, cur: cur?.title ?? null, selPart });
  /** Stand vom Server übernehmen, wenn seit g0 nichts Eigenes dazukam; true = übernommen */
  function adopt(r, g0) {
    if (gen !== g0 || busy || pendingCommit || noteTimer || unsaved) { dbg.skipped++; return false; }
    const id = cur?.id; applyData(r); cur = songs.find((x) => x.id === id) || null; dbg.applies++;
    return true;
  }
  function save() {
    gen++;
    const value = JSON.parse(JSON.stringify(songs));
    for (const x of value) { if (x.lineup) { x.lineup = cleanLineup(x.lineup); if (!x.lineup.length) delete x.lineup; } if (typeof x.notes === 'string') { x.notes = cleanText(x.notes, SONG_NOTES_MAX); if (!x.notes) delete x.notes; } }
    busy++;
    saveChain = saveChain.then(async () => {
      try { const r = await api.call('project.extra.set', { key: 'songs', value }); rev = r.rev; unsaved = false; } catch (e) { unsaved = true; banner(e.message, 'bad'); }
      finally { busy--; }
    });
    return saveChain;
  }

  // ---------------------------------------------------------------- QLC+-Funktionen berechnen (Teil-Szenen, Kollektionen, Lied-Ablauf)
  function uniqueName(want, ownId) {
    const taken = new Set(fns.filter((f) => f.id !== ownId).map((f) => f.name));
    let n = want.slice(0, 120);
    for (let i = 2; taken.has(n); i++) n = `${want.slice(0, 110)} (${i})`;
    return n;
  }
  const exists = (id, type) => fns.some((f) => f.id === id && (!type || f.type === type));
  const folderPath = (s) => (t('Lieder') + '/' + String(s.title || '').replace(/\//g, '-')).slice(0, 110);
  async function ensurePath(id, s) {
    const f = fns.find((x) => x.id === id), path = folderPath(s);
    if (f && (f.path || '') !== path) { await api.call('function.path.set', { id, path }).catch(() => {}); f.path = path; }
  }
  /** ein Lied in QLC+ abbilden: gemeinsamer Kern (materializeSteps, js/core/songcore.js – gleiche Schritte wie im Server), hier mit await api.call */
  async function materialize(s) {
    const gen = materializeSteps(s, { t, env, setFns: (list) => { fns = list; } });
    let r = gen.next();
    while (!r.done) {
      const op = r.value;
      let res, err = null;
      try { res = await api.call(op.method, op.params || {}); } catch (e) { err = e; }
      r = err && !op.soft ? gen.throw(err) : gen.next(err ? undefined : res);
    }
    if (r.value) await save();
    window.dispatchEvent(new CustomEvent('ldc:song-materialized', { detail: s.id }));
  }
  // nacheinander berechnen (sonst legen zwei schnelle Änderungen dieselbe Szene doppelt an)
  let matChain = Promise.resolve(), commitTimer = null, pendingCommit = null;
  const runMaterialize = (s) => { busy++; return (matChain = matChain.then(() => materialize(s)).catch((e) => { if (e.code !== 'closed') banner(e.message, 'bad'); }).finally(() => { busy--; })); };
  /** Änderung am offenen Lied: speichern und (kurz verzögert) in QLC+ abbilden */
  function commit(now = false) {
    const s = cur; if (!s) return Promise.resolve();
    gen++;
    clearTimeout(commitTimer);
    pendingCommit = s;
    const go = async () => { pendingCommit = null; await save(); await runMaterialize(s); renderPartsQuiet(); await followPreview(); };
    if (now) return go();
    commitTimer = setTimeout(go, 350);
    return Promise.resolve();
  }
  async function flush() { if (noteTimer) await noteSave(true); if (pendingCommit) { clearTimeout(commitTimer); const s = pendingCommit; pendingCommit = null; await save(); await runMaterialize(s); } await matChain; }

  // ---------------------------------------------------------------- Liste
  let tools = null;
  function renderList() {
    tools ??= listTools(q('list'), 'songs', renderList);
    const shown = tools.apply(songs, (s) => s.title, () => 0);
    const groupsF = byFolder(shown, (s) => s.folder || '');
    const heads = groupsF.length > 1 || (groupsF[0] && groupsF[0][0]);
    q('list').innerHTML = groupsF.map(([k, list]) => (heads ? `<li class="scfolder"><span>${k ? '📁 ' + esc(k) : t('Ohne Ordner')}</span><small class="muted">${list.length}</small></li>` : '')
      + list.map((s) => `<li><button type="button" data-song="${esc(s.id)}" class="${cur?.id === s.id ? 'on' : ''}" translate="no">${isAiSong(s.id) ? '🤖 ' : ''}🎵 ${esc(s.title)} <small class="muted">${tn(s.parts.length, '1 Teil', '{n} Teile')}</small></button></li>`).join('')).join('')
      || `<li class="muted small">${songs.length ? t('Nichts gefunden.') : t('Noch keine Lieder – „＋ Lied“.')}</li>`;
    q('like').innerHTML = `<option value="">${t('– Vorlage wählen –')}</option>` + [...songs].sort((a, b) => byName(a.title, b.title)).map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
    q('like').disabled = !songs.length;
    q('info').textContent = tn(songs.length, '1 Lied', '{n} Lieder');
  }

  // ---------------------------------------------------------------- Editor
  const kindOpts = (sel) => Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.label}</option>`).join('');
  const targetName = (c) => (c.group !== undefined && c.group !== null ? (groups.find((g) => g.id === c.group)?.name || t('(fehlt)')) : tn((c.fixtures || []).length, '1 Lampe', '{n} Lampen'));
  const fmtE = (e) => (e ? `${e > 0 ? '+' : '−'}${Math.abs(e) * ENERGY_STEP} %` : '±0');
  /** Zusammenfassung der Änderungen gegenüber der Basis („+30 % · Bühne blau · Bühne −30 % · 3 Lampen Strobe 200 · Farbwelle“) */
  function summary(p) {
    const out = [];
    const e = Number(p.changes?.energy) || 0;
    if (e) out.push(fmtE(e));
    for (const c of p.changes?.colors || []) out.push(`${targetName(c)} ${colorName(c.hex)}`);
    for (const c of p.changes?.energies || []) if (Number(c.energy)) out.push(`${targetName(c)} ${fmtE(Number(c.energy))}`);
    for (const c of p.changes?.chans || []) out.push(`${targetName(c)} ${ROLE_LABELS[c.role] || c.role} ${c.value}`);
    for (const id of p.effects || []) if (fnName(id)) out.push(fnName(id));
    return out.length ? out.join(' · ') : t('wie Basis');
  }
  function render() {
    dbg.renders++;
    renderList();
    const ed = q('edit');
    if (!cur) { ed.innerHTML = `<p class="muted">${songs.length ? t('Links ein Lied wählen oder ein neues anlegen.') : t('Ein Lied wird einmal gepflegt (Basis-Stimmung, Teile wie Strophe und Refrain, Reihenfolge) und im Planer für jeden Gottesdienst benutzt.')}</p>`; return; }
    const s = cur;
    const nLu = (s.lineup || []).length, hasNotes = !!(s.notes || '').trim();
    ed.innerHTML = `<div class="row sghead"><label class="grow">${t('Titel')} <input data-title value="${esc(s.title)}" maxlength="120" translate="no"></label>
        <label>${t('Ordner')} <input data-folder value="${esc(s.folder || '')}" maxlength="60" class="sgfolder" list="sgFolders" translate="no"></label>
        <datalist id="sgFolders">${[...new Set(songs.map((x) => x.folder).filter(Boolean))].sort(byName).map((f) => `<option value="${esc(f)}"></option>`).join('')}</datalist>
        <span class="ovf"><button type="button" class="ovfbtn" aria-haspopup="menu" aria-expanded="false" title="${t('Weitere Aktionen für dieses Lied')}" aria-label="${t('Weitere Aktionen für dieses Lied')}">⋯</button>
          <div class="ovfmenu" role="menu">
            <button type="button" role="menuitem" data-dup title="${t('Kopie anlegen')}">⧉ <span class="lbl">${t('Duplizieren')}</span></button>
            <button type="button" role="menuitem" data-export title="${t('Lied mit Szenen, Effekten und Lampen als Datei herunterladen (auf einem anderen Gerät importierbar)')}">⬇ <span class="lbl">${t('Exportieren')}</span></button>
            <button type="button" role="menuitem" data-libput title="${t('Lied mit Szenen, Effekten und Lampen auf diesem Gerät ablegen – für alle Projekte')}">⬆ <span class="lbl">${t('In die Bibliothek')}</span></button>
            <button type="button" role="menuitem" data-recalc title="${t('Teil-Szenen aus der aktuellen Basis neu berechnen')}">⟳ <span class="lbl">${t('neu berechnen')}</span></button>
            <button type="button" role="menuitem" data-del class="danger" title="${t('Lied mit seinen Teil-Szenen und dem Lied-Ablauf löschen')}">🗑 <span class="lbl">${t('Löschen')}</span></button></div></span></div>
      <div class="row sgplay" data-playrow role="group" aria-label="${t('Anspielen')}"></div>
      <div class="row aimarkrow" data-aimark hidden></div>
      <div class="sgcols">
        <div class="sgcol">
          <section class="sgsec sgbase" data-ac="scene"><h4>1. ${t('Basis')} <span class="jchips inl" data-basechip></span></h4>
            <p class="muted small sghint">ⓘ ${t('Die Grundstimmung des Lieds. Alle Teile bauen darauf auf – ändert man sie, ziehen die Teile mit.')}</p>
            <div class="row sgbaserow"><select data-base aria-label="${t('Basis-Szene')}">${fnOptions(scenes, { selected: s.base, empty: t('– Szene wählen –') })}</select>
              <span class="ovf"><button type="button" class="ovfbtn" aria-haspopup="menu" aria-expanded="false" title="${t('Neue Basis anlegen')}" aria-label="${t('Neue Basis anlegen')}">＋</button>
                <div class="ovfmenu" role="menu">
                  <button type="button" role="menuitem" data-capture title="${t('Das Licht, wie es gerade ist, als neue Szene speichern und als Basis nehmen')}">📷 <span class="lbl">${t('aktuelles Licht übernehmen')}</span></button>
                  <button type="button" role="menuitem" data-newscene title="${t('Neue leere Szene anlegen und im Szenen-Editor öffnen')}">＋ <span class="lbl">${t('neue Szene')}</span></button></div></span></div>
            <div class="jchips" data-baseinfo></div>
            <div class="row sgbasebtns" data-basebtns></div>
            <div data-copynote></div>
            <div data-basecardhost></div>
          </section>
          <section class="sgsec" data-ac="song"><h4>2. ${t('Teile')}</h4>
            <div class="sgtiles" data-tiles></div>
            <div class="row"><label>＋ ${t('Teil')} <select data-addpart aria-label="${t('Teil hinzufügen')}"><option value="">${t('– Vorlage –')}</option>${kindOpts('')}</select></label></div>
          </section>
        </div>
        <div class="sgcol">
          <section class="sgsec sgpart" data-part></section>
          <section class="sgsec"><h4>3. ${t('Reihenfolge')}</h4><div class="jchips" data-chaserchip></div>
            <p class="muted small">ⓘ ${t('Teile unten antippen, um sie anzuhängen. Wiederholungen sind erlaubt. Ziehen (PC) oder antippen und ◀ ▶ verschiebt.')}</p>
            <ol class="sgorder" data-order></ol>
            <div class="row sgordtools"><button type="button" data-omv="-1" aria-label="${t('nach vorne')}">◀</button><button type="button" data-omv="1" aria-label="${t('nach hinten')}">▶</button>
              <button type="button" data-orm aria-label="${t('aus der Reihenfolge nehmen')}">✕</button><span class="grow"></span><span class="muted small" data-ocount></span></div>
            <div class="sgadd" data-oadd></div>
          </section>
        </div>
      </div>
      ${foldHtml('song.notes', `<b>4. ${t('Notizen & Besetzung')}</b> <small class="muted">${[hasNotes ? '📝' : '', nLu ? tn(nLu, '1 Person', '{n} Personen') : ''].filter(Boolean).join(' · ')}</small>`, `
        <p class="muted small">ⓘ ${t('Für Ton und Licht: erscheint im Betrieb im Ablauf und in der Lied-Ansicht. Notizen je Teil stehen beim Teil.')}</p>
        <label class="sgnotelbl">📝 ${t('Notizen zum Lied')}<textarea data-snotes rows="3" maxlength="${SONG_NOTES_MAX}" placeholder="${t('z. B. Gitarre steigt erst im 2. Refrain ein, Schluss a cappella')}">${esc(s.notes || '')}</textarea></label>
        <h5 class="sgluh">🎤 ${t('Besetzung')} <small class="muted" data-lucount></small></h5>
        <div class="sglineup" data-lineup></div>
        <div class="row"><button type="button" data-luadd>＋ ${t('Person')}</button>
          <button type="button" data-lucopy title="${t('Besetzung eines anderen Lieds übernehmen')}" ${songs.some((x) => x !== s && (x.lineup || []).length) ? '' : 'hidden'}>⧉ ${t('Besetzung von …')}</button>
          <select data-lufrom hidden aria-label="${t('Besetzung von …')}"></select></div>
        <datalist id="sgLuNames"></datalist><datalist id="sgLuRoles"></datalist><datalist id="sgLuPlaces"></datalist>`, 'sgsec sgnotes')}`;
    q('basecardhost').append(baseCard.el);
    renderBase();
    renderParts();
    renderLineup();
    renderAiMark();
  }
  // ---------------------------------------------------------------- Besetzung (wer spielt was, wo)
  const ROLE_SUGGEST = () => [t('Gesang'), t('Chor'), t('Gitarre'), t('E-Gitarre'), t('Bass'), t('Schlagzeug'), t('Cajon'), t('Klavier'), t('Keyboard'), t('Orgel'), t('Geige'), t('Flöte'), t('Saxofon'), t('Trompete'), t('Moderation')];
  const PLACE_SUGGEST = () => [t('vorne Mitte'), t('vorne links'), t('vorne rechts'), t('hinten links'), t('hinten rechts'), t('Empore'), t('am Flügel')];
  function luOptions(key, extra) {
    const set = new Set();
    for (const x of songs) for (const r of x.lineup || []) if (r[key]) set.add(r[key]);
    for (const v of extra) set.add(v);
    return [...set].sort(byName).slice(0, 300).map((v) => `<option value="${esc(v)}"></option>`).join('');
  }
  function renderLineup() {
    const el = q('lineup'); if (!el || !cur) return;
    const s = cur, list = s.lineup || [];
    el.innerHTML = list.map((r, i) => `<div class="sglurow" data-li="${i}">
        <input data-lu="name" value="${esc(r.name || '')}" maxlength="60" list="sgLuNames" placeholder="${t('Name')}" aria-label="${t('Name, Person {n}', { n: i + 1 })}" translate="no">
        <input data-lu="role" value="${esc(r.role || '')}" maxlength="60" list="sgLuRoles" placeholder="${t('Instrument / Rolle')}" aria-label="${t('Instrument / Rolle, Person {n}', { n: i + 1 })}" translate="no">
        <input data-lu="place" value="${esc(r.place || '')}" maxlength="60" list="sgLuPlaces" placeholder="${t('Platz (optional)')}" aria-label="${t('Platz, Person {n}', { n: i + 1 })}" translate="no">
        <input data-lu="note" value="${esc(r.note || '')}" maxlength="120" placeholder="${t('Notiz (z. B. Mikro 4, Spot)')}" aria-label="${t('Notiz, Person {n}', { n: i + 1 })}" translate="no">
        <span class="sglubtn"><button type="button" data-lumv="-1" ${i ? '' : 'disabled'} aria-label="${t('Person {n} nach oben', { n: i + 1 })}">▲</button><button type="button" data-lumv="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="${t('Person {n} nach unten', { n: i + 1 })}">▼</button><button type="button" data-lurm aria-label="${t('Person {n} entfernen', { n: i + 1 })}">✕</button></span></div>`).join('')
      || `<p class="muted small">${t('Noch niemand eingetragen – „＋ Person“.')}</p>`;
    q('lucount').textContent = list.length ? `(${list.length})` : '';
    q('luadd').disabled = list.length >= LINEUP_MAX;
    box.querySelector('#sgLuNames').innerHTML = luOptions('name', []);
    box.querySelector('#sgLuRoles').innerHTML = luOptions('role', ROLE_SUGGEST());
    box.querySelector('#sgLuPlaces').innerHTML = luOptions('place', PLACE_SUGGEST());
  }
  // Notizen und Besetzung ändern das Licht nicht: nur speichern (kurz verzögert beim Tippen), nicht neu berechnen
  let noteTimer = null;
  function noteSave(now) {
    gen++;
    clearTimeout(noteTimer); noteTimer = null;
    if (now) return save();
    noteTimer = setTimeout(() => { noteTimer = null; save(); }, 600);
    return Promise.resolve();
  }
  const tidyLineup = (s) => { s.lineup = cleanLineup(s.lineup); if (!s.lineup.length) delete s.lineup; };
  /** „🤖 von KI ✓ übernehmen“ im Lied-Editor (übernimmt das Lied und seine Teil-Szenen/Abläufe) */
  function renderAiMark() {
    const el = q('aimark'); if (!el) return;
    const on = !!cur && isAiSong(cur.id);
    el.hidden = !on;
    el.innerHTML = on ? acceptButton(`data-aiaccept="${esc(cur.id)}"`) + `<span class="muted small">${t('Die KI hat dieses Lied angelegt. Prüfen und übernehmen – oder einfach ändern.')}</span>` : '';
  }
  onAiIndex(() => { if (!box.hidden) { renderList(); renderAiMark(); } });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-aiaccept]'); if (!b) return;
    const s = songs.find((x) => x.id === b.dataset.aiaccept); if (!s) return;
    try { await acceptAi(api, { songs: [s.id], functions: [...ownIds(s)] }); } catch (err) { banner(err.message, 'bad'); }
  });
  /* Neuzeichnen im Hintergrund (nach dem Berechnen, beim Öffnen): unveränderte Bereiche bleiben stehen – sonst ginge eine Auswahl
     oder ein Klick, der gerade in diesem Moment passiert, auf dem ersetzten Element verloren (langsamer Pi, volles WLAN) */
  let quietRender = false;
  const setHtml = (el, html) => { if (quietRender && el._ldcHtml === html) return; el._ldcHtml = html; el.innerHTML = html; };
  function renderPartsQuiet() { quietRender = true; try { renderParts(); } finally { quietRender = false; } }
  function renderParts() {
    if (!cur || !q('tiles')) return;
    const s = cur;
    if (selPart && !s.parts.some((p) => p.id === selPart)) selPart = null;
    selPart ??= s.parts[0]?.id ?? null;
    /* jede Kachel mit eigenem „✕“ zum Entfernen (auch auf dem Handy sichtbar, nicht erst im Teil-Editor) */
    setHtml(q('tiles'), s.parts.map((p) => `<div class="sgtilew"><button type="button" class="sgtile ${p.id === selPart ? 'on' : ''} ${isPreview(p) ? 'pv' : ''}" data-tile="${esc(p.id)}" style="--c:${esc(p.color || '#888')}">
        <small>${KINDS[p.kind]?.label || ''}${isPreview(p) ? ` · <span class="sgpvtag">▶ ${t('Vorschau')}</span>` : ''}</small><b translate="no">${esc(p.name)}</b><span class="sgsum">${esc(summary(p))}</span></button>
        <button type="button" class="sgtilerm" data-tilerm="${esc(p.id)}" aria-label="${t('Teil „{name}“ entfernen', { name: esc(p.name) })}" title="${t('Teil „{name}“ entfernen', { name: esc(p.name) })}">✕</button></div>`).join('')
      || `<p class="muted small">${t('Noch keine Teile – „＋ Teil“.')}</p>`);
    // Reihenfolge
    if (selOrder >= s.order.length) selOrder = s.order.length - 1;
    setHtml(q('order'), s.order.map((pid, i) => { const p = s.parts.find((x) => x.id === pid); return p ? `<li draggable="true" data-oi="${i}" class="${i === selOrder ? 'on' : ''}" style="--c:${esc(p.color || '#888')}"><button type="button" data-osel="${i}" translate="no">${i + 1}. ${esc(p.name)}</button></li>` : ''; }).join('')
      || `<li class="muted small">${t('Noch leer.')}</li>`);
    setHtml(q('oadd'), s.parts.map((p) => `<button type="button" data-oadd="${esc(p.id)}" style="--c:${esc(p.color || '#888')}" translate="no">＋ ${esc(p.name)}</button>`).join(''));
    for (const k of ['omv', 'orm']) box.querySelectorAll(`[data-${k}]`).forEach((b) => { b.disabled = selOrder < 0; });
    q('ocount').textContent = tn(s.order.length, '1 Schritt', '{n} Schritte');
    renderChips();
    renderPart();
    renderBase();
    renderPlay();
  }
  /** Absprung-Chips (Redesign R3): Basis-Szene und Lied-Ablauf */
  function renderChips() {
    const s = cur; if (!s) return;
    const fnOf = (id) => fns.find((f) => f.id === id);
    const base = exists(s.base, 'Scene') ? fnOf(s.base) : null;
    setHtml(q('basechip'), base ? jumpChip({ fn: base.id, raw: true }, base.name, 'Scene', { attrs: 'data-editbase' }) : '');
    const ch = Number.isInteger(s.chaser) ? fnOf(s.chaser) : null;
    setHtml(q('chaserchip'), ch ? jumpChip({ fn: ch.id, raw: true }, ch.name, ch.type) : '');
  }
  /** Brotkrumen (Redesign R3, orient.js): Lied › Teil */
  function where() {
    if (!cur) return [];
    const p = curPart();
    return [{ label: cur.title, go: { song: cur.id } }, ...(p ? [{ label: p.name, go: { song: cur.id, part: p.id } }] : [])];
  }
  let want = null;   // per Absprung gewünschtes Lied/Teil – gilt, sobald die Lieder geladen sind
  function applyWant() {
    if (!want) return false;
    const s = songs.find((x) => x.id === want.id);
    if (s) { cur = s; selPart = want.part || null; selOrder = -1; }
    want = null;
    return !!s;
  }
  function renderPart() {
    const el = q('part'); if (!el) return;
    /* tippt man gerade in den Teil-Notizen, bleibt das Feld nach dem Neuzeichnen im Fokus */
    const ae = document.activeElement, keep = ae && ae.matches?.('[data-pnotes]') && el.contains(ae) ? { a: ae.selectionStart, b: ae.selectionEnd, part: selPart } : null;
    renderPartInner(el);
    if (keep && keep.part === selPart) { const ta = el.querySelector('[data-pnotes]'); if (ta) { ta.focus(); try { ta.setSelectionRange(keep.a, keep.b); } catch { /* egal */ } } }
  }
  function renderPartInner(el) {
    const p = cur?.parts.find((x) => x.id === selPart);
    if (!p) { setHtml(el, `<h4>${t('Teil')}</h4><p class="muted small">${t('Erst einen Teil anlegen.')}</p>`); return; }
    const e = Number(p.changes.energy) || 0;
    const effectFns = fns.filter((f) => EFFECT_TYPES.includes(f.type) && !allOwn().has(f.id) && !(p.effects || []).includes(f.id));
    const nMore = (p.changes.energies || []).length + (p.changes.chans || []).length + (p.effects || []).length + (p.notes ? 1 : 0);
    const more = `
      <div class="sgmoregrp"><b>${t('Energie je Gruppe')}</b>
      ${(p.changes.energies || []).map((c, i) => `<div class="row sgerow" data-ei="${i}"><span class="grow" translate="no">${esc(targetName(c))}</span>
        <button type="button" data-een="-1" aria-label="${t('{name} dunkler', { name: esc(targetName(c)) })}">−</button><span class="sgev">${fmtE(Number(c.energy) || 0)}</span>
        <button type="button" data-een="1" aria-label="${t('{name} heller', { name: esc(targetName(c)) })}">＋</button>
        <button type="button" data-erm aria-label="${t('Energie entfernen')}">✕</button></div>`).join('')}
      <div class="row"><select data-egroup aria-label="${t('Energie für Gruppe')}"><option value="">＋ ${t('Energie für Gruppe …')}</option>${groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select>
        <button type="button" data-esel title="${t('Energie nur für die im Raumbild gewählten Lampen')}">＋ ${t('Energie für Auswahl')}</button></div></div>
      <div class="sgcolors sgchans"><b>${t('Kanäle')}</b>
        ${(p.changes.chans || []).map((c, i) => `<div class="row sgcrow" data-hi="${i}"><span class="grow" translate="no">${esc(targetName(c))} · ${esc(ROLE_LABELS[c.role] || c.role)}</span>
          <input type="range" min="0" max="255" value="${Number(c.value) || 0}" data-hval aria-label="${esc(targetName(c))} · ${esc(ROLE_LABELS[c.role] || c.role)}"><b class="sgev">${Number(c.value) || 0}</b>
          <button type="button" data-hrm aria-label="${t('Kanal entfernen')}">✕</button></div>`).join('')}
        <p class="muted small">ⓘ ${t('Lampen im Raumbild wählen (🎯), dann in der Leiste „🎚 Kanäle …“ – z. B. Strobe oder Weiß nur für diese Lampen.')}</p></div>
      <div class="sgfx"><b>${t('Effekte')}</b>
        ${(p.effects || []).map((id) => `<span class="sgchip" translate="no">${esc(fnName(id) || t('(gelöscht)'))}<button type="button" data-fxrm="${id}" aria-label="${t('Effekt entfernen')}">✕</button></span>`).join('')}
        <select data-fxadd aria-label="${t('Effekt dazu')}">${fnOptions(effectFns, { empty: '＋ ' + t('Effekt dazu …') })}</select></div>
      <label class="sgnotelbl">📝 ${t('Notizen zu diesem Teil')}<textarea data-pnotes rows="2" maxlength="${PART_NOTES_MAX}" placeholder="${t('z. B. Chor hoch, mehr Hall')}">${esc(p.notes || '')}</textarea></label>`;
    setHtml(el, `<div class="row sgphrow"><h4 style="--c:${esc(p.color)}" class="sgph">${t('Teil')}: <span translate="no">${esc(p.name)}</span></h4><span class="grow"></span>
        <button type="button" data-prm class="danger" title="${t('Teil aus dem Lied entfernen – auch aus der Reihenfolge')}">✕ ${t('Teil entfernen')}</button></div>
      <div class="row"><label>${t('Name')} <input data-pname value="${esc(p.name)}" maxlength="40" translate="no"></label>
        <label>${t('Art')} <select data-pkind>${kindOpts(p.kind)}</select></label>
        <label>${t('Kachelfarbe')} <input type="color" data-pop data-pcolor value="${esc(p.color || '#888888')}"></label></div>
      ${partChips(p)}
      <div class="row sgsumrow"><span class="sgsum" data-psum>${esc(summary(p))}</span><span class="grow"></span>
        <button type="button" data-preset ${hasChanges(p) || p.effects.length ? '' : 'disabled'} title="${t('Alle Änderungen dieses Teils verwerfen')}">↺ ${t('wie Basis')}</button></div>
      <p class="muted small sghint">ⓘ ${t('Ein Teil ist die Basis mit Änderungen: heller/dunkler, andere Farben. Die Basis selbst bleibt, wie sie ist.')}</p>
      <div class="row sgenergy"><b>${t('Energie')}</b><button type="button" data-en="-1" aria-label="${t('dunkler')}">− ${t('dunkler')}</button>
        <span class="sgev" data-ev>${fmtE(e)}</span>
        <button type="button" data-en="1" aria-label="${t('heller')}">＋ ${t('heller')}</button></div>
      <div class="sgcolors"><b>${t('Farbe')}</b>
        ${(p.changes.colors || []).map((c, i) => `<div class="row sgcrow" data-ci="${i}"><span class="grow" translate="no">${esc(targetName(c))}</span>
          <input type="color" data-pop data-ccol value="${esc(c.hex || '#ffffff')}" aria-label="${t('Farbe für {name}', { name: esc(targetName(c)) })}">
          <button type="button" data-crm aria-label="${t('Farbe entfernen')}">✕</button></div>`).join('')}
        <div class="row"><select data-cgroup aria-label="${t('Farbe für Gruppe')}"><option value="">＋ ${t('Farbe für Gruppe …')}</option>${groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select>
          <button type="button" data-pick class="${pick ? 'on' : ''}" aria-pressed="${pick}" title="${t('Lampen im Raumbild antippen und unten über die Leiste färben')}">🎯 ${t('Lampen im Raumbild')}</button></div></div>
      ${foldHtml('song.partmore', `${t('Mehr: Energie je Gruppe, Kanäle, Effekte, Notiz')}${nMore ? ` <span class="chip" data-ac="song">${nMore}</span>` : ''}`, more)}
      <div class="row"><label>${t('Überblendzeit (s)')} <input type="number" data-pfade min="0" max="60" step="0.5" value="${(Number(p.fadeMs) || 0) / 1000}" class="tiny"></label>
        <span class="grow"></span>
        <button type="button" data-ptry title="${t('Diesen Teil als Vorschau in QLC+ abspielen – es läuft immer nur eine Vorschau')}">${tryLabel(p)}</button></div>`);
    syncPick();
  }
  /** Licht dieses Teils als Absprung-Chips: Teil-Szene und Effekte */
  function partChips(p) {
    const fnOf = (id) => fns.find((f) => f.id === id);
    const list = [p.scene, ...(p.effects || [])].map(fnOf).filter(Boolean);
    /* Effekte (RGB-Muster, Bewegung, Kollektion) öffnen als Schublade über dem Lied (Redesign R5), die Teil-Szene springt wie bisher */
    const chip = (f) => (['RGBMatrix', 'EFX', 'Collection'].includes(f.type) && ctx.openFnDrawer
      ? `<button type="button" class="jchip" data-ac="fx" data-drawerfn="${f.id}" data-drawerhint="${esc(t('Effekt im Lied „{name}“', { name: cur?.title || '' }))}" title="${esc(t('{what} hier bearbeiten (Schublade)', { what: f.name }))}"><span translate="no">${esc(f.name)}</span> ✎</button>`
      : jumpChip({ fn: f.id, raw: true }, f.name, f.type));
    return list.length ? `<div class="jchips" data-partchips><span class="muted small">${t('Licht dieses Teils:')}</span>${list.map(chip).join('')}</div>` : '';
  }
  const partFn = (p) => p.coll ?? p.scene ?? (exists(cur?.base) ? cur.base : null);
  // ---------------------------------------------------------------- Basis: Chip, „von N Liedern benutzt“, Karte „Szene im Lied“, Kopie
  const usersOf = (id) => songs.filter((x) => x.base === id);
  let lastCopy = null;   // { song, from, to, name, fromName } – „⧉ Kopie für dieses Lied“ rückgängig machen
  const baseCard = mountBaseCard(ctx, { fixtures: () => fixtures, groups: () => groups, onEdited: () => scheduleBaseRecalc(300),
    previewing: () => !!(preview && cur && preview.song === cur.id) });   /* Vorher/Nachher nur während der Vorschau dieses Lieds */
  function renderBase() {
    const s = cur; if (!s || !q('basebtns')) return;
    const has = exists(s.base, 'Scene');
    const others = has ? usersOf(s.base).filter((x) => x !== s) : [];
    setHtml(q('baseinfo'), has ? (others.length ? `<span class="chip" data-ac="song" data-baseusers title="${esc(others.map((x) => x.title).join(', '))}">🎵 ${tn(others.length + 1, 'von 1 Lied benutzt', 'von {n} Liedern benutzt')}</span>` : '')
      : `<span class="chip" data-ac="danger">⚠ ${t('Lied hat kein Licht – Basis wählen')}</span>`);
    setHtml(q('basebtns'), has ? `<button type="button" data-basedrawer title="${t('Den großen Szenen-Editor über dem Lied öffnen – „Fertig“ führt zurück')}">⤢ ${t('Im Szenen-Editor öffnen')}</button>
      ${others.length ? '' : `<button type="button" data-basecopy title="${t('Eine eigene Kopie der Basis nur für dieses Lied anlegen, zuordnen und hier bearbeiten')}">⧉ ${t('Kopie für dieses Lied')}</button>`}` : '');   /* geteilt: im Hinweis der Karte */
    const lc = lastCopy && lastCopy.song === s.id && s.base === lastCopy.to ? lastCopy : null;
    setHtml(q('copynote'), lc ? `<div class="sgcopynote" role="status">✓ ${t('Kopie „{name}“ angelegt – nur dieses Lied benutzt sie.', { name: `<b translate="no">${esc(lc.name)}</b>` })}
      <button type="button" data-copyundo title="${t('Wieder die vorige Basis nehmen und die Kopie löschen')}">↶ ${t('Rückgängig')}</button></div>` : '');
    baseCard.show(has ? s.base : null, { shared: others.map((x) => x.title), key: `${s.id}:${s.base}` });
  }
  /** Basis geändert (Karte, anderes Gerät, Szenen-Editor): Teil-Szenen neu berechnen, Vorschau nachführen */
  let baseTimer = null;
  function scheduleBaseRecalc(ms = 600) {
    clearTimeout(baseTimer);
    baseTimer = setTimeout(() => { const s = cur; if (s) runMaterialize(s).then(() => { renderPartsQuiet(); return followPreview(); }); }, ms);
  }
  /** „⧉ Kopie für dieses Lied“: Basis duplizieren als „<Lied> – Basis“ (Ordner des Lieds), zuordnen, Teile neu berechnen, Karte frei */
  async function copyBase(s) {
    await flush(); await baseCard.flush();
    if (!exists(s.base, 'Scene')) return;
    await loadFns();
    const from = s.base, fromName = fnName(from);
    const c = await api.call('function.duplicate', { id: from, name: uniqueName(t('{title} – Basis', { title: s.title })) });
    await api.call('function.path.set', { id: c.id, path: folderPath(s) }).catch(() => {});
    s.base = c.id;
    lastCopy = { song: s.id, from, to: c.id, name: c.name, fromName };
    await loadFns();
    render();
    await commit(true);   // speichern, Teil-Szenen aus der Kopie berechnen, Vorschau folgt
    banner(t('Kopie „{name}“ ist jetzt die Basis dieses Lieds.', { name: c.name })); setTimeout(() => banner(''), 3000);
  }
  async function undoCopy(s) {
    const lc = lastCopy; if (!lc || lc.song !== s.id) return;
    await flush(); await baseCard.flush();
    lastCopy = null;
    if (s.base === lc.to) s.base = exists(lc.from, 'Scene') ? lc.from : null;
    render();
    await commit(true);
    if (!songs.some((x) => x.base === lc.to) && exists(lc.to)) await api.call('function.delete', { id: lc.to }).catch(() => {});
    await loadFns(); render();
    banner(t('Wieder „{name}“ als Basis.', { name: lc.fromName || '' })); setTimeout(() => banner(''), 2500);
  }
  /** großer Szenen-Editor als Schublade über dem Lied (setup.js → drawer.js); „Fertig“ → Karte und Teile frisch */
  async function openBaseDrawer(s) {
    if (!exists(s.base, 'Scene') || !ctx.openSceneDrawer) { openEditor('Scene', s.base); return; }
    await flush(); await baseCard.flush();
    syncPick();
    ctx.openSceneDrawer(s.base, {
      title: t('Basis von „{title}“', { title: s.title }),
      hint: usersOf(s.base).length > 1 ? t('ändert auch: {list}', { list: usersOf(s.base).filter((x) => x !== s).map((x) => x.title).join(', ') }) : '',
      onDone: async () => { await loadFns().catch(() => {}); if (cur) { renderPartsQuiet(); baseCard.reload(); scheduleBaseRecalc(50); } },
    });
  }
  // ---------------------------------------------------------------- Vorschau: immer nur eine (Basis oder ein Teil), sichtbar in der Leiste oben
  // preview = { id: Funktion, song, kind: 'base' | 'part', part, base: Basis beim Start, label, own: von hier gestartet (sonst lief sie
  //   schon, z. B. im laufenden Lied – dann nicht stoppen) }
  let preview = null, switching = 0;
  const isPreview = (p) => !!(preview && cur && preview.kind === 'part' && preview.song === cur.id && preview.part === p.id);
  const isBasePreview = () => !!(preview && cur && preview.kind === 'base' && preview.song === cur.id);
  const tryLabel = (p) => (isPreview(p) ? '■ ' + t('Vorschau beenden') : '▶ ' + t('Anspielen'));
  const running = (id) => !!(st.running && st.running[id]);
  /** warten, bis eine gestoppte Funktion wirklich aus ist (QLC+ stoppt im nächsten Takt) – sonst startet ein sofortiger Neustart nicht */
  async function waitStopped(id) {
    for (let i = 0; i < 40; i++) {
      const f = await api.call('function.get', { id }).catch(() => null);
      if (!f || !f.running) return;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  async function startPreview(s, p, kind = 'part') {
    const id = kind === 'base' ? (exists(s.base, 'Scene') ? s.base : null) : partFn(p);
    if (id === null) { banner(t('Erst eine Basis wählen.'), 'bad'); return; }
    const was = await stopPreview(null, true);
    if (was === id) await waitStopped(id);
    const own = was === id || !running(id);
    if (own) await api.call('function.start', { id });
    preview = { id, song: s.id, kind, part: kind === 'part' ? p.id : null, base: s.base, label: kind === 'base' ? `${s.title} › ${t('Basis')}` : `${s.title} › ${p.name}`, own };
    renderPreview();
  }
  /** Vorschau beenden (die Funktion nur stoppen, wenn sie für die Vorschau gestartet wurde); gibt die gestoppte Funktion zurück */
  async function stopPreview(note, quick) {
    const pv = preview; if (!pv) return null;
    preview = null;
    renderPreview();
    if (pv.own) await api.call('function.stop', quick ? { id: pv.id, fadeOut: 0 } : { id: pv.id }).catch(() => {});
    if (note) { banner(note); setTimeout(() => banner(''), 3000); }
    return pv.own ? pv.id : null;
  }
  /**
   * Vorschau folgt der Basis (Redesign R4, Nachtrag): läuft eine Vorschau dieses Lieds und hat sich die Basis geändert (andere Szene
   * gewählt, Kopie, Teil-Szene neu berechnet), sauber umschalten – alte Funktion sofort aus, neue an (kein Mischen über HTP).
   * Gleiche Funktion mit neuer Basis (Teil-Szene neu berechnet): neu starten.
   */
  let following = Promise.resolve();
  const followPreview = () => (following = following.then(doFollow).catch((e) => { if (e.code !== 'closed') banner(e.message, 'bad'); }));
  async function doFollow() {
    const pv = preview, s = cur;
    if (!pv || !s || pv.song !== s.id) return;
    let want = null;
    if (pv.kind === 'base') want = exists(s.base, 'Scene') ? s.base : null;
    else { const p = s.parts.find((x) => x.id === pv.part); want = p ? partFn(p) : null; }
    if (want === pv.id && pv.base === s.base) return;
    if (want === null) { await stopPreview(); return; }
    switching++;
    try {
      if (pv.own) await api.call('function.stop', { id: pv.id, fadeOut: 0 }).catch(() => {});
      let own;
      if (want === pv.id) { own = pv.own; if (own) { await waitStopped(want); await api.call('function.start', { id: want, fadeIn: 0 }); } }
      else { own = !running(want); if (own) await api.call('function.start', { id: want, fadeIn: 0 }); }
      if (preview === pv) preview = { ...pv, id: want, base: s.base, own };
    } finally { switching--; }
    renderPreview();
  }
  /** Kopf des Lied-Editors: „▶ Basis anspielen“, „▶ Teil „…“ anspielen“, ■ Stopp */
  function renderPlay() {
    const el = q('playrow'), s = cur; if (!el || !s) return;
    const p = curPart(), hasBase = exists(s.base, 'Scene'), baseOn = isBasePreview(), partOn = !!p && isPreview(p);
    setHtml(el, `<button type="button" data-playbase class="toggle ${baseOn ? 'on' : ''}" aria-pressed="${baseOn}" ${hasBase ? '' : 'disabled'} title="${t('Nur die Basis-Szene als Vorschau in QLC+ abspielen')}">▶ ${t('Basis anspielen')}</button>
      <button type="button" data-playpart class="toggle ${partOn ? 'on' : ''}" aria-pressed="${partOn}" ${p && partFn(p) !== null ? '' : 'disabled'} title="${t('Den gewählten Teil als Vorschau in QLC+ abspielen')}" translate="no">▶ ${p ? t('Teil „{name}“ anspielen', { name: esc(p.name) }) : t('Teil anspielen')}</button>
      <button type="button" data-pvoff ${preview ? '' : 'disabled'} aria-label="${t('Vorschau beenden')}" title="${t('Vorschau beenden')}">■ ${t('Stopp')}</button>
      <span class="muted small sghint">ⓘ ${t('Es läuft immer nur eine Vorschau.')}</span>`);
  }
  /** Leiste „Vorschau läuft: …“ / „Läuft live: …“, Kacheln und Knopf des Teils */
  function renderPreview() {
    const bar = q('pvbar'); if (!bar) return;
    const live = ctx.songView?.state;
    const liveOn = !!(live?.running && live.song);
    const liveTxt = liveOn ? `${live.title}${live.name ? ' › ' + live.name : ''}` : '';
    const sig = JSON.stringify([preview?.label, liveTxt]);
    if (bar._sig !== sig) {
      bar._sig = sig;
      bar.hidden = !preview && !liveOn;
      bar.innerHTML = (preview ? `<div class="sgpvrow pv"><span class="grow">▶ ${t('Vorschau läuft:')} <b translate="no">${esc(preview.label)}</b></span>
          <button type="button" data-pvstop class="primary">■ ${t('Vorschau beenden')}</button></div>` : '')
        + (liveOn ? `<div class="sgpvrow live"><span class="grow">🎵 ${t('Läuft live:')} <b translate="no">${esc(liveTxt)}</b></span>
          <small class="muted">${preview ? t('Vorschau und Live-Licht mischen sich.') : t('Bedienen › Ablauf')}</small></div>` : '');
    }
    if ([...box.querySelectorAll('[data-tile]')].some((tile) => { const p = cur?.parts.find((x) => x.id === tile.dataset.tile); return p && tile.classList.contains('pv') !== isPreview(p); })) renderParts();
    const b = q('part')?.querySelector('[data-ptry]'), p = curPart();
    if (b && p) b.textContent = tryLabel(p);
    renderPlay();
  }
  const kindLabel = (kind) => KINDS[kind]?.label || t('Teil');
  const newPart = (s, kind) => coreNewPart(s, kind, kindLabel(kind));

  // ---------------------------------------------------------------- Lampen im Raumbild (lampselect.js): Farbe für eine Auswahl
  const lsel = ctx.lampSelect;
  const selQids = () => [...(lsel?.ids || [])].map((id) => st.show?.fixtures?.find((f) => f.id === id)?.qlcId).filter(Number.isInteger);
  const sameSet = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
  const curPart = () => cur?.parts.find((x) => x.id === selPart);
  /** Ziel für die gewählten Lampen: genau eine Gruppe → die Gruppe (folgt späteren Änderungen der Gruppe), sonst die Lampen */
  const targetFor = (qids) => { const g = groups.find((x) => sameSet(x.fixtures || [], qids)); return g ? { group: g.id } : { fixtures: [...qids] }; };
  const pickConsumer = {
    visible: () => pick && !!curPart() && !box.hidden && !$('#areaSetup').hidden && !drawerOpen(),   /* Schublade: der Szenen-Editor wählt */
    onChange() {},
    palettes: () => [],
    colorInfo(ids) {
      const qids = [...ids].map((id) => st.show?.fixtures?.find((f) => f.id === id)?.qlcId);
      const c = curPart()?.changes.colors?.find((x) => x.fixtures && sameSet(x.fixtures, qids));
      return c ? { hex: c.hex, level: c.level ?? 255 } : {};
    },
    /** „Kanäle …“: Werte dieses Teils für genau diese Lampen */
    chanValues(ids) {
      const qids = [...ids].map((id) => st.show?.fixtures?.find((f) => f.id === id)?.qlcId).filter(Number.isInteger), out = {};
      for (const c of curPart()?.changes.chans || []) if (sameSet(targetIds(c, groups), qids)) out[c.role] = c.value;
      return out;
    },
    apply(o) {
      const p = curPart(); const qids = selQids(); if (!p || !qids.length || o.kind === 'palette') return;
      if (o.kind === 'chan') {
        p.changes.chans ||= [];
        const c = p.changes.chans.find((x) => x.role === o.role && sameSet(targetIds(x, groups), qids));
        if (c) c.value = o.value; else p.changes.chans.push({ ...targetFor(qids), role: o.role, value: o.value });
        const sum = q('psum'); if (sum) sum.textContent = summary(p);
        commit();
        clearTimeout(pickRender); pickRender = setTimeout(() => { if (!document.querySelector('.colorpop:not([hidden])')) renderPart(); }, 900);
        return;
      }
      p.changes.colors ||= [];
      let c = p.changes.colors.find((x) => x.fixtures && sameSet(x.fixtures, qids));
      if (!c) { c = { fixtures: qids, hex: o.hex || '#ffffff' }; p.changes.colors.push(c); }
      if (o.kind === 'color') c.hex = o.hex;
      if (o.kind === 'level') c.level = o.level;
      const sum = q('psum'); if (sum) sum.textContent = summary(p);
      commit();
      clearTimeout(pickRender); pickRender = setTimeout(() => { if (!document.querySelector('.colorpop:not([hidden])')) renderPart(); }, 900);
    },
  };
  let pickRender = null;
  function syncPick() {
    if (!lsel) return;
    const want = pickConsumer.visible();
    if (want && !lsel.isActive(pickConsumer)) lsel.activate(pickConsumer);
    else if (!want && lsel.isActive(pickConsumer)) lsel.deactivate(pickConsumer);
  }

  // ---------------------------------------------------------------- Bedienung
  async function open(id) {
    await flush(); await baseCard.flush();
    cur = songs.find((s) => s.id === id) || null;
    selPart = null; selOrder = -1;
    render();
    window.dispatchEvent(new Event('ldc:where'));
    if (cur) { await runMaterialize(cur); renderParts(); }   // Basis kann sich geändert haben → Teil-Szenen neu berechnen
  }
  /** neues Lied (noch nicht gespeichert): wie „like“ oder mit Strophe + Refrain in der Reihenfolge S R S R (gemeinsamer Kern) */
  const buildSong = (title, like, base) => coreBuildSong(title, like, base, kindLabel);
  /**
   * Lieder anlegen, ohne den Lied-Editor zu öffnen (für den Planer: „🎵＋ Alle neuen Lieder anlegen“). Gleiche Vorgaben wie „＋ Lied“.
   * @param {{title: string, base?: number|null}[]} list  base: Szene als Basis (sonst keine)
   * @returns {Promise<object[]>} die Lieder (vorhandene mit gleichem Titel werden nicht doppelt angelegt) – mit Lied-Ablauf (chaser)
   */
  async function createSongs(list) {
    await flush();
    await loadData(); await loadFns();
    const out = [], made = [];
    for (const it of list || []) {
      const title = String(it?.title || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!title) continue;
      const known = songs.find((x) => normT(x.title) === normT(title)) || made.find((x) => normT(x.title) === normT(title));
      if (known) { out.push(known); continue; }
      const base = Number.isInteger(it.base) && exists(it.base, 'Scene') ? it.base : null;
      const s = buildSong(title, null, base);
      if (Number.isInteger(it.look) && exists(it.look)) applyLook(s, it.look);   /* gewählte Stimmung, die keine Szene ist, als Effekt */
      songs.push(s); made.push(s); out.push(s);
    }
    if (made.length) {
      await save();
      for (const s of made) await runMaterialize(s);
      await loadFns();
      if (!box.hidden) render();
    }
    return out;
  }
  ctx.songs = { create: (o) => createSongs([o]).then((r) => r[0] || null), createMany: createSongs };
  async function newSong(title, like) {
    const s = buildSong(title, like);
    songs.push(s);
    cur = s; selPart = null; selOrder = -1;
    render();
    await commit(true);
    return s;
  }
  /**
   * Teil aus dem Lied entfernen (nach Rückfrage): aus parts und überall aus der Reihenfolge, Lied-Ablauf neu bauen, dann die
   * Teil-Szene/-Kollektion löschen (nicht die Basis und nichts, was ein anderer Teil oder ein anderes Lied noch benutzt).
   */
  async function removePart(s, p) {
    const n = s.order.filter((pid) => pid === p.id).length;
    if (!(await uiConfirm(n ? tn(n, 'Teil „{name}“ entfernen? Er steht 1-mal in der Reihenfolge und wird dort auch entfernt.', 'Teil „{name}“ entfernen? Er steht {n}-mal in der Reihenfolge und wird dort auch entfernt.', { name: p.name })
      : t('Teil „{name}“ entfernen?', { name: p.name }), { danger: true, ok: t('Entfernen') }))) return;
    /* während der Rückfrage kann die Liste neu geladen worden sein (anderes Gerät): mit dem aktuellen Stand weiter */
    s = songs.find((x) => x.id === s.id); p = s?.parts.find((x) => x.id === p.id);
    if (!s || !p) return;
    if (preview && preview.song === s.id && preview.part === p.id) await stopPreview();
    await flush();
    s.parts = s.parts.filter((x) => x !== p);
    s.order = s.order.filter((pid) => pid !== p.id);
    if (selPart === p.id) selPart = null;
    selOrder = -1;
    renderParts();
    await commit(true);   // speichern und Lied-Ablauf ohne den Teil neu bauen
    const used = new Set(songs.flatMap((x) => [x.base, ...x.parts.flatMap((y) => [y.scene, y.coll])]));
    for (const id of [p.scene, p.coll]) if (Number.isInteger(id) && !used.has(id) && exists(id)) await api.call('function.delete', { id }).catch(() => {});
    await loadFns();
    renderParts();
    banner(t('Teil „{name}“ entfernt.', { name: p.name })); setTimeout(() => banner(''), 2500);
  }
  async function deleteSong(s) {
    await flush();
    fns = await api.call('function.list');
    for (const id of ownIds(s)) if (exists(id)) await api.call('function.delete', { id }).catch(() => {});
    songs = songs.filter((x) => x !== s);
    if (cur === s) cur = null;
    await save();
    render();
  }

  // ---------------------------------------------------------------- Weitergeben (songtransfer.js)
  async function doExport(list) {
    if (!list.length) { banner(t('Keine Lieder zum Exportieren.'), 'bad'); return; }
    const name = await exportSongs(api, list);
    banner(t('„{name}“ heruntergeladen.', { name })); setTimeout(() => banner(''), 3000);
  }
  /** importierte Lied-Einträge (IDs schon umgeschrieben) anhängen; replaceIds: vorhandene Lieder, die ersetzt werden */
  async function addImported(entries, replaceIds) {
    await flush();
    const curId = cur?.id;
    await loadData(); await loadFns();
    cur = songs.find((x) => x.id === curId) || null;
    const keep = new Set(entries.flatMap((s) => [s.base, ...ownIds(s)]));   // weiterbenutzte Funktionen (reuseFunctions) nicht mit dem alten Lied löschen
    for (const id of replaceIds) {
      const old = songs.find((x) => x.id === id); if (!old) continue;
      for (const fid of ownIds(old)) if (exists(fid) && !keep.has(fid)) await api.call('function.delete', { id: fid }).catch(() => {});
      songs = songs.filter((x) => x !== old);
      if (cur === old) cur = null;
    }
    songs.push(...entries);
    await save();
    fns = await api.call('function.list');
    for (const s of entries) {
      for (const id of ownIds(s)) {
        await ensurePath(id, s);
        // ersetzt: „ (2)“ der übernommenen Funktionen wieder weg, wenn der Name jetzt frei ist
        const f = fns.find((x) => x.id === id), want = f?.name.replace(/ \(\d+\)$/, '');
        if (f && want !== f.name && !fns.some((x) => x.name === want)) { await api.call('function.rename', { id, name: want }).catch(() => {}); f.name = want; }
      }
    }
    await loadFns();
    render();
  }
  const songImport = mountSongImport(ctx, { songs: () => songs, add: addImported });
  const songLib = mountSongLibrary(ctx, { songImport });

  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    try {
      if (b.matches('[data-new]')) { const title = (await uiPrompt(t('Titel des Lieds:'), '')); if (title?.trim()) { await loaded; await newSong(title.trim()); } return; }
      /* Öffnen lädt noch (langsames WLAN): erst den frischen Stand abwarten – sonst änderte bzw. speicherte man den alten
         (z. B. inzwischen anderswo gelöschte Lieder kämen mit dem nächsten Speichern zurück) */
      if (showing) await loaded;
      if (b.dataset.song) { await open(b.dataset.song); return; }
      if (b.matches('[data-import]')) { await flush(); songImport.open(); return; }
      if (b.matches('[data-libins]')) { await flush(); await songLib.open(); return; }
      if (b.matches('[data-expall]')) { await flush(); await doExport(tools ? tools.apply(songs, (x) => x.title, () => 0) : songs); return; }
      const s = cur; if (!s) return;
      // Anspielen oben (Redesign R4): Basis bzw. gewählter Teil, immer nur eine Vorschau
      if (b.matches('[data-playbase]')) { await flush(); await baseCard.flush(); if (isBasePreview()) await stopPreview(); else await startPreview(s, null, 'base'); return; }
      if (b.matches('[data-playpart]')) { const p = curPart(); if (!p) return; await flush(); if (isPreview(p)) await stopPreview(); else await startPreview(s, p); return; }
      if (b.matches('[data-pvoff]')) { await stopPreview(); return; }
      if (b.matches('[data-basecopy]')) { await copyBase(s); return; }
      if (b.matches('[data-copyundo]')) { await undoCopy(s); return; }
      if (b.matches('[data-basedrawer]')) { await openBaseDrawer(s); return; }
      if (b.matches('[data-dup]')) { const title = (await uiPrompt(t('Titel der Kopie:'), t('{name} (Kopie)', { name: s.title }))); if (title?.trim()) await newSong(title.trim(), s); return; }
      if (b.matches('[data-export]')) { await flush(); await doExport([s]); return; }
      if (b.matches('[data-libput]')) { await flush(); await songLib.store(s); return; }
      if (b.matches('[data-del]')) { if ((await uiConfirm(t('Lied „{name}“ mit seinen Teil-Szenen und dem Lied-Ablauf löschen? Die Basis-Szene bleibt.', { name: s.title }), { danger: true, ok: t('Löschen') }))) { const now = songs.find((x) => x.id === s.id); if (now) await deleteSong(now); } return; }
      if (b.matches('[data-capture]')) {
        await loadFns();
        const sc = await api.call('scene.create', { name: uniqueName(t('{title} (Basis)', { title: s.title })), capture: {} });
        s.base = sc.id; await loadFns(); render(); await commit(true);
        banner(t('Basis „{name}“ aus dem aktuellen Licht angelegt.', { name: sc.name })); setTimeout(() => banner(''), 3000);
        return;
      }
      if (b.matches('[data-newscene]')) {
        await loadFns();
        const sc = await api.call('scene.create', { name: uniqueName(t('{title} (Basis)', { title: s.title })) });
        s.base = sc.id; await save(); openEditor('Scene', sc.id); return;
      }
      if (b.matches('[data-recalc]')) { await flush(); await runMaterialize(s); renderParts(); banner(t('Teil-Szenen neu berechnet.')); setTimeout(() => banner(''), 2000); return; }
      if (b.dataset.tilerm) { const p = s.parts.find((x) => x.id === b.dataset.tilerm); if (p) await removePart(s, p); return; }
      if (b.dataset.tile) { selPart = b.dataset.tile; renderParts(); window.dispatchEvent(new Event('ldc:where')); return; }
      if (b.dataset.oadd) { s.order.push(b.dataset.oadd); selOrder = s.order.length - 1; renderParts(); commit(); return; }
      if (b.dataset.osel !== undefined) { const i = Number(b.dataset.osel); selOrder = selOrder === i ? -1 : i; renderParts(); return; }
      if (b.dataset.omv && selOrder >= 0) {
        const j = selOrder + Number(b.dataset.omv);
        if (j >= 0 && j < s.order.length) { [s.order[selOrder], s.order[j]] = [s.order[j], s.order[selOrder]]; selOrder = j; renderParts(); commit(); }
        return;
      }
      if (b.matches('[data-orm]') && selOrder >= 0) { s.order.splice(selOrder, 1); selOrder = Math.min(selOrder, s.order.length - 1); renderParts(); commit(); return; }
      if (b.matches('[data-luadd]')) {
        s.lineup = (s.lineup || []).concat([{ name: '', role: '', place: '', note: '' }]).slice(0, LINEUP_MAX);
        renderLineup(); q('lineup').querySelector('.sglurow:last-child [data-lu="name"]')?.focus(); return;
      }
      if (b.dataset.lumv || b.matches('[data-lurm]')) {
        const i = Number(b.closest('[data-li]').dataset.li), list = s.lineup || [];
        if (b.dataset.lumv) { const j = i + Number(b.dataset.lumv); if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]; }
        else list.splice(i, 1);
        tidyLineup(s); renderLineup(); noteSave(true); return;
      }
      if (b.matches('[data-lucopy]')) {
        const sel = q('lufrom');
        sel.innerHTML = `<option value="">${t('– Lied wählen –')}</option>` + songs.filter((x) => x !== s && (x.lineup || []).length).sort((a, c) => byName(a.title, c.title)).map((x) => `<option value="${esc(x.id)}">${esc(x.title)} (${(x.lineup || []).length})</option>`).join('');
        sel.hidden = false; sel.focus(); return;
      }
      const p = curPart(); if (!p) return;
      if (b.dataset.en) { p.changes.energy = Math.max(-9, Math.min(10, (Number(p.changes.energy) || 0) + Number(b.dataset.en))); renderParts(); commit(); return; }
      if (b.matches('[data-preset]')) { p.changes = {}; p.effects = []; renderParts(); commit(); return; }
      if (b.dataset.een) {
        const c = p.changes.energies?.[Number(b.closest('[data-ei]').dataset.ei)]; if (!c) return;
        c.energy = Math.max(-10, Math.min(10, (Number(c.energy) || 0) + Number(b.dataset.een))); renderParts(); commit(); return;
      }
      if (b.matches('[data-erm]')) { p.changes.energies.splice(Number(b.closest('[data-ei]').dataset.ei), 1); renderParts(); commit(); return; }
      if (b.matches('[data-hrm]')) { p.changes.chans.splice(Number(b.closest('[data-hi]').dataset.hi), 1); renderParts(); commit(); lsel?.refresh(); return; }
      if (b.matches('[data-esel]')) {
        const qids = selQids();
        if (!pick || !qids.length) {
          if (!pick) { pick = true; renderPart(); }
          banner(t('Erst Lampen im Raumbild antippen, dann „＋ Energie für Auswahl“.')); setTimeout(() => banner(''), 3000); return;
        }
        p.changes.energies ||= [];
        if (!p.changes.energies.some((x) => sameSet(targetIds(x, groups), qids))) p.changes.energies.push({ ...targetFor(qids), energy: -3 });
        renderParts(); commit(); return;
      }
      if (b.matches('[data-crm]')) { p.changes.colors.splice(Number(b.closest('[data-ci]').dataset.ci), 1); renderParts(); commit(); return; }
      if (b.dataset.fxrm) { p.effects = p.effects.filter((id) => id !== Number(b.dataset.fxrm)); renderParts(); commit(); return; }
      if (b.matches('[data-pick]')) { pick = !pick; renderPart(); return; }
      if (b.matches('[data-ptry]')) {
        await flush();
        if (isPreview(p)) await stopPreview(); else await startPreview(s, p);
        return;
      }
      if (b.matches('[data-prm]')) { await removePart(s, p); return; }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('change', async (e) => {
    if (showing) await loaded;   /* siehe oben: erst den frischen Stand */
    const el = e.target, s = cur;
    try {
      if (el.matches('[data-like]')) {
        const like = songs.find((x) => x.id === el.value); el.value = ''; if (!like) return;
        const title = (await uiPrompt(t('Titel des neuen Lieds (Teile und Reihenfolge wie „{name}“):', { name: like.title }), ''));
        if (title?.trim()) await newSong(title.trim(), like);
        return;
      }
      if (!s) return;
      if (el.matches('[data-title]')) { const v = el.value.trim(); if (v) { s.title = v.slice(0, 120); renderList(); commit(); } else el.value = s.title; return; }
      if (el.matches('[data-folder]')) { s.folder = el.value.trim().slice(0, 60); renderList(); commit(); return; }
      if (el.matches('[data-base]')) { s.base = el.value === '' ? null : Number(el.value); render(); commit(); return; }
      if (el.matches('[data-snotes]')) { s.notes = cleanText(el.value, SONG_NOTES_MAX); if (!s.notes) delete s.notes; noteSave(true); return; }
      if (el.matches('[data-lu]')) { noteSave(true); return; }   /* bereinigt wird beim Speichern (save) – die Zeilen hier behalten ihre Nummern */
      if (el.matches('[data-lufrom]')) {
        const from = songs.find((x) => x.id === el.value); el.hidden = true; if (!from) return;
        const have = new Set((s.lineup || []).map((r) => (r.name + '|' + r.role).toLowerCase()));
        s.lineup = (s.lineup || []).concat((from.lineup || []).filter((r) => !have.has((r.name + '|' + r.role).toLowerCase())).map((r) => ({ ...r })));
        tidyLineup(s); renderLineup(); noteSave(true); return;
      }
      if (el.matches('[data-addpart]')) { if (!el.value) return; const p = newPart(s, el.value); selPart = p.id; el.value = ''; renderParts(); commit(); return; }
      const p = curPart(); if (!p) return;
      if (el.matches('[data-pnotes]')) { p.notes = cleanText(el.value, PART_NOTES_MAX); if (!p.notes) delete p.notes; noteSave(true); return; }
      if (el.matches('[data-pname]')) { const v = el.value.trim(); if (v) p.name = v.slice(0, 40); renderParts(); commit(); return; }
      if (el.matches('[data-pkind]')) {
        const old = KINDS[p.kind];
        if (p.color === old?.color) p.color = KINDS[el.value].color;   // Standardfarbe folgt der Art
        if (p.name === old?.label || p.name.startsWith(old?.label + ' ')) p.name = nextPartName({ parts: s.parts.filter((x) => x !== p) }, kindLabel(el.value));
        p.kind = el.value; renderParts(); commit(); return;
      }
      if (el.matches('[data-pcolor]')) { p.color = el.value; renderParts(); save(); return; }
      if (el.matches('[data-ccol]')) { renderParts(); return; }   // Wert kam schon über input
      if (el.matches('[data-cgroup]')) {
        if (el.value === '') return;
        const gid = Number(el.value);
        p.changes.colors ||= [];
        if (!p.changes.colors.some((c) => c.group === gid)) p.changes.colors.push({ group: gid, hex: '#0040ff' });
        renderParts(); commit(); return;
      }
      if (el.matches('[data-egroup]')) {
        if (el.value === '') return;
        const gid = Number(el.value);
        p.changes.energies ||= [];
        if (!p.changes.energies.some((c) => c.group === gid)) p.changes.energies.push({ group: gid, energy: -3 });
        renderParts(); commit(); return;
      }
      if (el.matches('[data-hval]')) { renderParts(); lsel?.refresh(); return; }   // Wert kam schon über input
      if (el.matches('[data-fxadd]')) { if (el.value === '') return; p.effects.push(Number(el.value)); renderParts(); commit(); return; }
      if (el.matches('[data-pfade]')) { p.fadeMs = Math.round(Math.max(0, Math.min(60, Number(el.value) || 0)) * 1000); commit(); return; }
    } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('[data-snotes]') && cur) { cur.notes = el.value.slice(0, SONG_NOTES_MAX); noteSave(); return; }
    if (el.matches('[data-pnotes]')) { const p = curPart(); if (p) { p.notes = el.value.slice(0, PART_NOTES_MAX); noteSave(); } return; }
    if (el.matches('[data-lu]') && cur) {
      const r = cur.lineup?.[Number(el.closest('[data-li]').dataset.li)]; if (!r) return;
      r[el.dataset.lu] = el.value; noteSave(); return;
    }
    if (el.matches('[data-hval]')) {
      const p = curPart(); const c = p?.changes.chans?.[Number(el.closest('[data-hi]').dataset.hi)]; if (!c) return;
      c.value = Number(el.value); el.nextElementSibling.textContent = el.value;
      const sum = q('psum'); if (sum) sum.textContent = summary(p);
      commit(); return;
    }
    if (!el.matches('[data-ccol]')) return;
    const p = curPart(); const c = p?.changes.colors?.[Number(el.closest('[data-ci]').dataset.ci)]; if (!c) return;
    c.hex = el.value;
    const sum = q('psum'); if (sum) sum.textContent = summary(p);
    commit();
  });
  // Reihenfolge per Ziehen (Maus am PC); auf dem Handy über Antippen + ◀ ▶
  let dragFrom = -1;
  box.addEventListener('dragstart', (e) => { const li = e.target.closest?.('[data-oi]'); if (!li) return; dragFrom = Number(li.dataset.oi); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); });
  box.addEventListener('dragover', (e) => { if (dragFrom >= 0 && e.target.closest?.('[data-oi]')) e.preventDefault(); });
  box.addEventListener('drop', (e) => {
    const li = e.target.closest?.('[data-oi]'); if (!li || dragFrom < 0 || !cur) return;
    e.preventDefault();
    const to = Number(li.dataset.oi), [x] = cur.order.splice(dragFrom, 1);
    cur.order.splice(to, 0, x); selOrder = to; dragFrom = -1; renderParts(); commit();
  });
  box.addEventListener('dragend', () => { dragFrom = -1; });

  // von außen: anderswo gespeichert, Funktionen geändert, Basis geändert, laufende Funktionen
  api.on('project.extra', async (d) => {
    if (box.hidden || (d.key && d.key !== 'songs') || pendingCommit || busy || noteTimer) return;
    const g0 = gen;
    const r = await api.call('project.extra.get', { key: 'songs' }).catch(() => null);
    if (!r || r.rev === rev) return;
    if (box.contains(document.activeElement) && document.activeElement.matches('textarea, select, input')) return;   /* nicht mitten im Tippen/Auswählen neu zeichnen */
    /* während des Ladens geändert (Klick, Eingabe) oder eigene Änderung noch nicht gespeichert: nichts überschreiben */
    if (adopt(r, g0)) render();
  });
  /* anderswo Funktionen angelegt/gelöscht/umbenannt (anderes Gerät, Szenen-Editor, KI): Auswahllisten (Basis, Effekte) auffrischen –
     sonst fehlte eine eben angelegte Szene in der Basis-Auswahl, bis man die Seite neu öffnet */
  let listTimer = null;
  /* was die Auswahllisten zeigen (Basis-Szenen, Effekte, Gruppen) – neu gezeichnet wird nur, wenn sich daran etwas geändert hat:
     eigene Teil-Szenen/Abläufe (Berechnen) ändern nichts Sichtbares, und ein Neuzeichnen mitten im Klicken/Auswählen ginge verloren */
  const listSig = () => { const own = allOwn(); return JSON.stringify([fns.filter((f) => !own.has(f.id) && (f.type === 'Scene' || EFFECT_TYPES.includes(f.type))).map((f) => [f.id, f.name, f.type, f.path || '']),
    groups.map((g) => [g.id, g.name])]); };
  api.on('function.list', () => {
    if (box.hidden) return;
    clearTimeout(listTimer);
    listTimer = setTimeout(async () => {
      if (box.hidden || busy || pendingCommit || noteTimer) return;
      if (box.contains(document.activeElement) && document.activeElement.matches('textarea, select, input')) return;   /* nicht mitten im Tippen */
      const before = listSig();
      await loadFns().catch(() => {});
      if (box.hidden || listSig() === before) return;
      if (busy || pendingCommit || noteTimer) { listTimer = setTimeout(() => { if (!box.hidden && !busy && !pendingCommit && !noteTimer) render(); }, 600); return; }
      render();
    }, 300);
  });
  /* Basis geändert (hier in der Karte, im Szenen-Editor, auf einem anderen Gerät): Karte frisch, Teile neu berechnen, Vorschau folgt */
  api.on('function.changed', (d) => {
    if (box.hidden || !cur || d.id !== cur.base) return;
    baseCard.external(d);
    scheduleBaseRecalc(600);
  });
  /* Vorschau von außen beendet (Live › Stopp, „Alles aus“, anderes Gerät): Leiste weg – nicht beim eigenen Umschalten (Vorschau folgt
     der Basis: alte Funktion aus, neue an); kurz warten, ob sie gleich wieder läuft (Neustart derselben Funktion) */
  api.on('function.state', (d) => {
    if (!preview || d.id !== preview.id || d.running || switching) return;
    const pv = preview;
    setTimeout(() => { if (preview === pv && !switching && !running(pv.id)) { preview = null; renderPreview(); } }, 400);
  });
  ctx.songView?.onChange(() => renderPreview());   /* „Läuft live: …“ */
  setInterval(() => {
    if (lsel?.isActive(pickConsumer) && !pickConsumer.visible()) lsel.deactivate(pickConsumer);
    // Lieder bzw. Einrichten verlassen → Vorschau aus (sonst bliebe sie unbemerkt an)
    if (preview && (box.hidden || box.closest('[hidden]'))) stopPreview(t('Vorschau beendet (Lieder verlassen).'));
  }, 500);
  window.addEventListener('pagehide', () => { stopPreview(); });
  q('pvbar').addEventListener('click', (e) => { if (e.target.closest('[data-pvstop]')) stopPreview(); });

  // aus dem Planer: „als Lied anlegen“
  window.addEventListener('ldc:song-create', (e) => {
    const title = String(e.detail || '').trim(); if (!title) return;
    document.querySelector('#areas button[data-area="setup"]')?.click();
    document.querySelector('#setupNav button[data-sub="songs"]')?.click();
    (async () => {
      await shown;
      const known = songs.find((s) => normT(s.title) === normT(title));
      if (known) await open(known.id); else await newSong(title);
    })().catch((err) => banner(err.message, 'bad'));
  });

  let shown = Promise.resolve(), loaded = Promise.resolve(), showing = false;   // loaded: Stand geholt und gezeichnet (shown: auch berechnet)
  return {
    show() {
      showing = true;
      let done; loaded = new Promise((r) => { done = r; });
      const ready = () => { showing = false; done(); };
      shown = (async () => {
        try {
          await flush();
          if (unsaved) await save();   /* Speichern scheiterte (Verbindung weg): eigene Änderungen nicht mit dem alten Stand überschreiben */
          const g0 = gen;
          const r = await api.call('project.extra.get', { key: 'songs' });
          await loadFns();
          adopt(r, g0);   /* inzwischen geklickt (neues Lied, Teil …): der eigene Stand ist neuer */
          applyWant();
          render();
          window.dispatchEvent(new Event('ldc:where'));   /* Brotkrumen (orient.js) */
          renderPreview();
          ready();
          if (cur) { await runMaterialize(cur); renderPartsQuiet(); }
        } catch (err) { if (err.code !== 'closed') banner(t('Lieder: {error}', { error: err.message }), 'bad'); }
        finally { ready(); }
      })();
      return shown;
    },
    select(id) { const s = songs.find((x) => x.chaser === id); if (s) open(s.id); },
    /** Lied (und Teil) öffnen – auch bevor die Lieder geladen sind (Absprung, Rückweg, Suche); show() folgt */
    openAt(id, part) {
      want = { id, part };
      if (songs.some((x) => x.id === id) && !box.closest('[hidden]')) { applyWant(); render(); window.dispatchEvent(new Event('ldc:where')); }
    },
    where,
  };
}
