// LightDeck Console – „✨ Stimmungs-Paket“: Anlass wählen (Gottesdienst, Konzert, Theater, Vortrag, Party, Hochzeit), Palette wählen,
// Teile an- und abhaken (Vorschau mit Farbfeldern aus scenecolor.js), dann mit einem Tipp anlegen – Rückgängig als Ganzes.
// Neue Datei für LightDeck Console (Apache-2.0). Freigabe: Notion „Paket 2“, Ideen-Sammlung 3 Nr. 3. Rechnung: js/core/moodpacks.js.
//
// API: scene.create, function.speed.set, chaser.create, sequence.create + chaser.steps.set, matrix.create, efx.create, function.delete,
// project.extra.get/set („moodPackUndo“: { kind: 'moodpack', at, name, functions: [IDs] }). Muster wie js/musicapply.js: geht unterwegs etwas
// schief, wird alles bisher Angelegte gleich wieder entfernt; Rückgängig löscht nur die eigenen Funktionen (was inzwischen sonst geändert
// wurde, bleibt). Einstiege: Einrichten › Szenen, leere Zustände (data-moodpack), Einrichtungs-Assistent (rigwizard.js).
import { t, tn, locale } from './i18n.js';
import { buildPack, chosenItems, capsOf, packDefs, PACK_KEYS } from './core/moodpacks.js';
import { uniqueName } from './core/musicgen.js';
import { sceneColors, swatchHtml, colorSummaryText } from './scenecolor.js';

export const UNDO_KEY = 'moodPackUndo';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Vorschlag für die Lampen und Gruppen einer Show (st.show oder eine Vorschau-Show des Assistenten) */
export function packFor(show, key, palette, mix) {
  return buildPack(key, { fixtures: show?.fixtures || [], groups: show?.groups || [], venue: show?.venue, palette, mix, t });
}

/** Farbfeld eines Teils: Szene aus den Werten (wie in Einrichten › Szenen), sonst die Farben des Effekts */
export function itemSwatch(show, it) {
  if (it.kind === 'scene') {
    const s = sceneColors(show.fixtures, it.byLamp);
    return { html: swatchHtml(s), title: colorSummaryText(s) };
  }
  if (!it.colors?.length) return { html: `<i class="mpicon2" aria-hidden="true">${({ cue: '📋', loop: '🔁', efx: '🌀' })[it.kind] || '•'}</i>`, title: '' };
  const n = it.colors.length;
  const stops = it.colors.map((c, i) => `${c} ${(i * 100 / n).toFixed(1)}% ${((i + 1) * 100 / n).toFixed(1)}%`).join(', ');
  return { html: `<i class="scsw k-color" aria-hidden="true" style="--bg:linear-gradient(90deg, ${stops});--lv:100%"></i>`, title: '' };
}

export const KIND_LABEL = () => ({ scene: t('Szene'), cue: t('Ablauf'), loop: t('Ablauf (Schleife)'), sequence: t('Sequenz'), matrix: t('RGB-Muster'), efx: t('Bewegung') });

/** project.extra lesen, ändern, mit ifRev schreiben */
async function extraSet(api, key, value) { await api.call('project.extra.set', { key, value }); }
async function freshTaken(api) { const l = await api.call('function.list').catch(() => []); return new Set(l.map((f) => f.name)); }

/** zuletzt angelegtes Paket (oder null) */
export async function lastPack(api) {
  const r = await api.call('project.extra.get', { key: UNDO_KEY }).catch(() => null);
  return r?.value && typeof r.value === 'object' && Array.isArray(r.value.functions) ? r.value : null;
}

/**
 * Gewählte Teile anlegen.
 * @param {{api}} ctx
 * @param {object} pack  aus packFor/buildPack (mit QLC+-IDs der Lampen und Gruppen)
 * @param {Object<string, boolean>} on  Haken je Teil (fehlt = Vorgabe)
 * @returns {Promise<{rec: object, ids: Object<string, number>, counts: object}>}
 */
export async function applyPack(ctx, pack, on = {}, { onStep = () => {}, name } = {}) {
  const { api } = ctx;
  const rec = { kind: 'moodpack', at: Date.now(), name: name || pack.label, pack: pack.key, palette: pack.palette, functions: [] };
  const ids = {}, counts = { scene: 0, cue: 0, effect: 0 };
  const track = (id) => { rec.functions.push(id); return id; };
  try {
    const taken = await freshTaken(api);
    for (const it of chosenItems(pack, on)) {
      const nm = uniqueName(it.name, taken); onStep(nm);
      if (it.kind === 'scene') {
        if (!it.values.length) continue;
        const id = track((await api.call('scene.create', { name: nm, values: it.values, autoLayouts: false })).id);
        if (it.fade) await api.call('function.speed.set', { id, fadeIn: it.fade }).catch(() => {});
        ids[it.ref] = id; counts.scene++;
      } else if (it.kind === 'cue' || it.kind === 'loop') {
        const steps = it.steps.filter((s) => Number.isInteger(ids[s.ref])).map((s) => ({ function: ids[s.ref], note: s.note || '', hold: s.hold, fadeIn: s.fadeIn || 0 }));
        if (!steps.length) continue;
        track((await api.call('chaser.create', { name: nm, loop: it.kind === 'loop', steps })).id);
        counts.cue++;
      } else if (it.kind === 'sequence') {
        const sq = track((await api.call('sequence.create', { name: nm, fixtures: it.fixtures })).id);
        await api.call('chaser.steps.set', { id: sq, steps: it.steps, runOrder: 'loop' });
        counts.effect++;
      } else if (it.kind === 'matrix') {
        const m = track((await api.call('matrix.create', { name: nm, group: it.group, algorithm: it.algorithm, ...(it.matrixColors ? { colors: it.matrixColors } : {}), properties: it.props || {} })).id);
        if (it.speed) await api.call('function.speed.set', { id: m, duration: it.speed }).catch(() => {});
        counts.effect++;
      } else if (it.kind === 'efx') {
        const e = track((await api.call('efx.create', { name: nm, fixtures: it.fixtures, ...it.params })).id);
        await api.call('function.speed.set', { id: e, duration: it.duration }).catch(() => {});
        counts.effect++;
      }
    }
    await extraSet(api, UNDO_KEY, rec);
    return { rec, ids, counts };
  } catch (e) {
    await undoPack(ctx, rec).catch(() => {});
    throw e;
  }
}

/** ein Paket zurücknehmen: eigene Funktionen löschen (rückwärts: erst Abläufe, dann Szenen) */
export async function undoPack(ctx, rec) {
  const { api } = ctx;
  if (!rec) return;
  for (const id of [...(rec.functions || [])].reverse()) {
    await api.call('function.stop', { id }).catch(() => {});
    await api.call('function.delete', { id }).catch((e) => { if (e.code !== 'notfound') throw e; });
  }
  const last = await lastPack(api);
  if (last && last.at === rec.at) await extraSet(api, UNDO_KEY, null);
}

/** Zusammenfassung der Lampen: „8 Lampen: 4 Frontlicht, 3 Gegenlicht, 1 Wand · 1 Moving Head“ */
export function lampSummary(pack) {
  const n = { front: 0, back: 0, wall: 0 };
  for (const f of pack.lamps) n[pack.zones[f.id]] = (n[pack.zones[f.id]] || 0) + 1;
  const parts = [n.front ? t('{n} Frontlicht', { n: n.front }) : '', n.back ? t('{n} Gegenlicht', { n: n.back }) : '', n.wall ? t('{n} Wand', { n: n.wall }) : ''].filter(Boolean);
  const mv = pack.lamps.filter((f) => capsOf(f).moving).length, color = pack.lamps.filter((f) => capsOf(f).color).length;
  return tn(pack.lamps.length, '1 Lampe', '{n} Lampen') + (parts.length ? ': ' + parts.join(', ') : '')
    + (color < pack.lamps.length ? ' · ' + tn(pack.lamps.length - color, '1 ohne Farbmischung', '{n} ohne Farbmischung') : '')
    + (mv ? ' · ' + tn(mv, '1 Moving Head', '{n} Moving Heads') : '');
}

/**
 * Liste der Teile (Haken, Farbfeld, Name, Art) – auch im Assistenten.
 * @param {object} show  Lampen für das Farbfeld (st.show oder Vorschau)
 */
export function itemsHtml(show, pack, on, prefix = 'mp') {
  const kinds = KIND_LABEL();
  const sec = (title, list) => (list.length ? `<h4 class="mphead">${esc(title)}</h4><ul class="mpitems">${list.map((it) => {
    const sw = itemSwatch(show, it);
    const checked = on[it.key] !== undefined ? on[it.key] : it.on;
    return `<li><label class="mpitem" title="${esc(sw.title)}"><input type="checkbox" data-${prefix}item="${esc(it.key)}" ${checked ? 'checked' : ''}>${sw.html}
      <span class="mptext"><span class="mpname" translate="no">${esc(it.name)}</span><small class="muted">${esc(it.part ? t('Baustein') : kinds[it.kind])}${it.steps && it.kind !== 'sequence' ? ' · ' + esc(tn(it.steps.length, '1 Schritt', '{n} Schritte')) : ''}</small></span></label></li>`;
  }).join('')}</ul>` : '');
  const sc = pack.items.filter((i) => i.kind === 'scene' && !i.part);
  const cues = pack.items.filter((i) => i.kind === 'cue' || i.kind === 'loop' || (i.kind === 'scene' && i.part));
  const fx = pack.items.filter((i) => ['sequence', 'matrix', 'efx'].includes(i.kind));
  return sec(t('Szenen'), sc) + sec(t('Abläufe'), cues) + sec(t('Effekte'), fx);
}

/** Paket-Kacheln und Paletten-Knöpfe */
export function chooserHtml(key, palette, prefix = 'mp') {
  const defs = packDefs(t);
  const def = defs[key];
  return `<div class="mppacks" role="radiogroup" aria-label="${esc(t('Anlass'))}">${PACK_KEYS.map((k) => `<button type="button" role="radio" aria-checked="${k === key}" class="mppack${k === key ? ' on' : ''}" data-${prefix}pack="${k}" title="${esc(defs[k].desc)}">
      <span class="mpicon" aria-hidden="true">${defs[k].icon}</span><b>${esc(defs[k].label)}</b></button>`).join('')}</div>
    <p class="small muted mpdesc">${esc(def.desc)}</p>
    <div class="mppals" role="radiogroup" aria-label="${esc(t('Farben'))}">${Object.entries(def.palettes).map(([pk, p]) => `<button type="button" role="radio" aria-checked="${pk === palette}" class="mppal${pk === palette ? ' on' : ''}" data-${prefix}pal="${pk}">
      <span class="mpdots" aria-hidden="true">${['main', 'accent', 'back', 'wall'].map((c) => `<i style="background:${p[c]}"></i>`).join('')}</span>${esc(p.label)}</button>`).join('')}</div>`;
}

/**
 * Fenster „✨ Stimmungs-Paket“.
 * @param {{api, st, banner, canSetup}} ctx
 */
export function mountMoodPack(ctx) {
  const { api, st, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgMood'; dlg.className = 'wide moodpackdlg'; dlg.dataset.ac = 'scene';
  dlg.setAttribute('aria-labelledby', 'mpTitle');
  document.body.append(dlg);
  let key = 'service', palette = '', on = {}, pack = null, busy = false, done = null, last = null, mix = null;

  function rebuild() { pack = packFor(st.show, key, palette, mix); palette = pack.palette; }
  function render() {
    const lampsN = pack?.lamps.length || 0;
    const chosen = pack ? chosenItems(pack, on) : [];
    let body;
    if (done) {
      const c = done.counts;
      body = `<div class="rdall ok mpdone" data-mpdone="1"><span class="rdbig" aria-hidden="true">✓</span><div><b>${esc(t('„{name}“ angelegt', { name: done.rec.name }))}</b>
        <p class="small muted">${esc([tn(c.scene, '1 Szene', '{n} Szenen'), c.cue ? tn(c.cue, '1 Ablauf', '{n} Abläufe') : '', c.effect ? tn(c.effect, '1 Effekt', '{n} Effekte') : ''].filter(Boolean).join(' · '))}
        – ${esc(t('im Bedienen unter „Automatisch“ und in Einrichten › Szenen.'))}</p></div></div>`;
    } else if (!lampsN) {
      body = `<p class="muted">${esc(t('Es gibt noch keine Lampen. Zuerst Lampen anlegen – am einfachsten mit dem Assistenten „In 5 Minuten zum Licht“.'))}</p>
        <p><button type="button" data-rigwizard class="primary">🪄 ${esc(t('In 5 Minuten zum Licht …'))}</button></p>`;
    } else {
      body = chooserHtml(key, palette) + `<p class="small mpsum">${esc(t('Für deine Lampen: {list}', { list: lampSummary(pack) }))}</p>
        <div class="mplist">${itemsHtml(st.show, pack, on)}</div>`;
    }
    const lastLine = last && !done ? `<p class="small mplast">${esc(t('Zuletzt angelegt: „{name}“ ({when})', { name: last.name, when: new Date(last.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) }))}
      <button type="button" class="linkbtn" data-mpundo="last">↶ ${esc(t('Zurücknehmen'))}</button></p>` : '';
    dlg.innerHTML = `<form method="dialog"><h2 id="mpTitle">✨ ${esc(t('Stimmungs-Paket'))}</h2>
      <p class="small muted">${esc(t('Ein Tipp legt passende Szenen, Abläufe und Effekte für deine vorhandenen Lampen an – nach Platz (Frontlicht, Gegenlicht, Wand) und dem, was die Lampen können.'))}</p>
      ${lastLine}<div class="mpbody">${body}</div><p class="small mpinfo" aria-live="polite"></p>
      <div class="row wrap mpbtns">${done ? `<button type="button" data-mpundo="done">↶ ${esc(t('Rückgängig'))}</button><span class="grow"></span><button value="ok" class="primary">${esc(t('Fertig'))}</button>`
        : `<button value="cancel">${esc(t('Abbrechen'))}</button><span class="grow"></span>${lampsN ? `<button type="button" class="primary" data-mpapply ${chosen.length && !busy ? '' : 'disabled'}>✨ ${esc(tn(chosen.length, '1 Teil anlegen', '{n} Teile anlegen'))}</button>` : ''}`}</div></form>`;
  }
  const info = (s, bad) => { const el = dlg.querySelector('.mpinfo'); if (el) { el.textContent = s; el.classList.toggle('bad', !!bad); } };

  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    if (b.dataset.mppack) { key = b.dataset.mppack; palette = ''; on = {}; rebuild(); render(); dlg.querySelector(`[data-mppack="${key}"]`)?.focus(); return; }
    if (b.dataset.mppal) { palette = b.dataset.mppal; rebuild(); render(); dlg.querySelector(`[data-mppal="${palette}"]`)?.focus(); return; }
    if (b.hasAttribute('data-rigwizard')) { dlg.close(); return; }   /* öffnet der Lauscher in live.js */
    if (b.hasAttribute('data-mpapply')) {
      busy = true; b.disabled = true;
      try {
        done = await applyPack(ctx, pack, on, { onStep: (n) => info(t('Lege „{name}“ an …', { name: n })) });
        last = done.rec;
        render();
        ctx.onChanged?.();
      } catch (err) { info(t('Fehler: {error}', { error: err.message }), true); }
      finally { busy = false; const ab = dlg.querySelector('[data-mpapply]'); if (ab) ab.disabled = false; }
      return;
    }
    if (b.dataset.mpundo) {
      const rec = b.dataset.mpundo === 'done' ? done?.rec : last;
      if (!rec) return;
      busy = true; b.disabled = true;
      try {
        await undoPack(ctx, rec);
        banner(t('„{name}“ zurückgenommen.', { name: rec.name })); setTimeout(() => banner(''), 4000);
        done = null; last = await lastPack(api);
        rebuild(); render();
        ctx.onChanged?.();
      } catch (err) { info(t('Fehler: {error}', { error: err.message }), true); }
      finally { busy = false; }
    }
  });
  dlg.addEventListener('change', (e) => {
    const k = e.target.dataset?.mpitem; if (!k) return;
    on[k] = e.target.checked;
    const chosen = chosenItems(pack, on);
    const ab = dlg.querySelector('[data-mpapply]');
    if (ab) { ab.disabled = !chosen.length; ab.textContent = '✨ ' + tn(chosen.length, '1 Teil anlegen', '{n} Teile anlegen'); }
  });

  async function open(o = {}) {
    if (o.pack && PACK_KEYS.includes(o.pack)) key = o.pack;
    palette = o.palette || ''; on = {}; done = null;
    const [l, cm] = await Promise.all([lastPack(api), api.call('project.extra.get', { key: 'colorMix' }).catch(() => null)]);
    last = l; mix = cm?.value && typeof cm.value === 'object' ? cm.value : null;
    rebuild(); render();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector(`[data-mppack="${key}"]`)?.focus({ preventScroll: true });
  }
  return { open, get pack() { return pack; }, get done() { return done; } };
}
