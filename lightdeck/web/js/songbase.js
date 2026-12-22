// LightDeck Console – „Szene im Lied“ (Redesign R4): die Basis-Szene eines Lieds als kompakte Karte direkt im Lied-Editor bearbeiten –
// je Gruppe Farbe (mit Weiß/Amber/UV über die Farbauswahl) und Helligkeit, Ausnahmen je Lampe eingeklappt (Farbe, Helligkeit, Kanäle).
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-REDESIGN.md, Abschnitt 3.
//
// Gleiche Bausteine wie der Szenen-Editor (scenegroups.js: Karten-Aufteilung, Gruppen-Farbe, „eigene Farbe“, Kanalwerte zu Farbe +
// Helligkeit). Geschrieben wird in die Basis-Szene selbst (scene.values.set); der Lied-Editor rechnet danach die Teil-Szenen neu.
// Benutzen mehrere Lieder dieselbe Szene, ist die Karte gesperrt, bis man „Trotzdem hier ändern“ oder „⧉ Kopie für dieses Lied“ wählt.
import { colorOf } from './core/colorcore.js';
import { syncExtra } from './colormix.js';
import { sceneByFx, channelName, chanAttrs, differs, grpSub, groupLayout, groupInfo, quickValues } from './scenegroups.js';
import { capSelect, capValue, syncCapSelect } from './caps.js';
import { t, tn } from './i18n.js';
import { setBlindSource, glowLamps, isShown } from './statusframes.js';   /* Zustands-Rahmen */

/**
 * @param {{api, st, esc, banner}} ctx
 * @param {{fixtures: () => object[], groups: () => object[], onEdited: (sceneId: number) => void}} o
 *   fixtures/groups = fixture.list/group.list des Lied-Editors; onEdited nach dem Speichern eigener Änderungen
 * @returns {{el: HTMLElement, show: Function, reload: Function, external: Function, flush: Function, busy: () => boolean}}
 */
export function mountBaseCard(ctx, o) {
  const { api, st, esc, banner } = ctx;
  const el = document.createElement('div');
  el.className = 'sgbc';
  el.dataset.basecard = '';
  let sceneId = null, scene = null, loadSeq = 0;
  let info = { shared: [], key: '' };      // shared: Titel der anderen Lieder mit dieser Basis; key: Lied+Szene (für „Trotzdem ändern“)
  const unlocked = new Set();              // Lied+Szene, für die „Trotzdem hier ändern“ gewählt wurde (bis zum Neuladen der Seite)
  const openEx = new Set();                // aufgeklappte „Ausnahmen je Lampe“ (Gruppen-ID, 'single')
  const simFx = (qid) => st.show?.fixtures?.find((f) => f.qlcId === qid);
  const fxOf = (qid) => o.fixtures().find((f) => f.id === qid);
  const locked = () => info.shared.length > 0 && !unlocked.has(info.key);
  // ---- Vorher/Nachher (Zustands-Rahmen): Stand beim Öffnen der Szene merken; „◐ Vorher“ legt ihn während der Vorschau als Übersteuerung
  //      (Schlüssel „songab“) über die geänderten Kanäle, „◑ Nachher“ gibt sie frei – so sieht man im Raum beide Stände im Wechsel
  const AB_KEY = 'songab';
  let orig = null, origId = null, before = false, edited = false;
  const vkey = (v) => v.fixture + ':' + v.channel;
  function changedVals() {
    if (!scene || !orig || origId !== sceneId) return [];
    const out = [];
    for (const v of scene.values) { const o = orig.get(vkey(v)); if (o !== v.value) out.push({ fixture: v.fixture, channel: v.channel, value: o ?? 0 }); }
    return out;
  }
  async function setBefore(on) {
    const vals = on ? changedVals() : [];
    before = on && vals.length > 0;
    try { if (before) await api.call('engine.override.set', { key: AB_KEY, values: vals }); else await api.call('engine.override.clear', { key: AB_KEY }); }
    catch (e) { before = false; banner(e.message, 'bad'); }
    renderCmp();
  }
  function renderCmp() {
    const box = el.querySelector('[data-bcmp]'); if (!box) return;
    const n = changedVals().length, pv = !!o.previewing?.();
    box.hidden = !n;
    el.classList.toggle('cmpbefore', before);
    const sig = JSON.stringify([n > 0, pv, before]);
    if (box._sig === sig) return;
    box._sig = sig;
    box.innerHTML = `<span class="muted small">${before ? t('zu sehen: Vorher (beim Öffnen)') : t('zu sehen: Nachher (deine Änderung)')}</span>
      <span class="sfcmp" role="group" aria-label="${t('Vorher/Nachher in der Vorschau')}"><button type="button" data-bcab="1" class="toggle ${before ? 'on' : ''}" aria-pressed="${before}" ${pv ? '' : `disabled title="${t('Erst „▶ Basis anspielen“ oder einen Teil anspielen')}"`}>◐ ${t('Vorher')}</button><button type="button" data-bcab="0" class="toggle ${before ? '' : 'on'}" aria-pressed="${!before}" ${pv ? '' : 'disabled'}>◑ ${t('Nachher')}</button></span>`;
  }
  // Vorschau beendet, Karte weg: „Vorher“ nicht stehen lassen
  setInterval(() => { if (before && (!o.previewing?.() || !isShown(el))) setBefore(false); else if (isShown(el)) renderCmp(); }, 700);
  // Blind-Leiste: geändert, aber das Publikum sieht es nicht (die Basis läuft nicht)
  setBlindSource('songbase', () => edited && scene && isShown(el) && !o.previewing?.() && !(st.running && st.running[sceneId]) ? t('Basis läuft nicht') : false);

  // ---------------------------------------------------------------- Laden
  async function load() {
    const my = ++loadSeq, id = sceneId;
    if (!Number.isInteger(id)) { scene = null; render(); return; }
    try {
      const sc = await api.call('scene.get', { id });
      if (my !== loadSeq || id !== sceneId) return;
      scene = sc;
      if (origId !== id) { orig = new Map(sc.values.map((v) => [vkey(v), v.value])); origId = id; edited = false; }
      if (pending.size) patchLocal([...pending.values()]);
    } catch (e) { if (my === loadSeq) { scene = null; if (e.code !== 'closed') banner(e.message, 'bad'); } }
    render();
  }
  /**
   * Karte für eine Szene zeigen (nach jedem Neuzeichnen des Lied-Editors).
   * @param {number|null} id  Basis-Szene
   * @param {{shared: string[], key: string}} inf
   */
  function show(id, inf) {
    const was = JSON.stringify(info);
    info = inf || { shared: [], key: '' };
    if (id !== sceneId) { if (before) setBefore(false); flush(); sceneId = Number.isInteger(id) ? id : null; scene = null; render(); load(); return; }
    /* gleiche Szene: nur neu zeichnen, wenn sich die Freigabe geändert hat oder die Karte nicht im Lied-Editor hing (sonst ginge ein
       gerade gezogener Regler verloren) */
    if (was !== JSON.stringify(info) || !el.firstChild) render();
  }

  // ---------------------------------------------------------------- Zeichnen
  function lampRow(id, vals, grp) {
    const fx = fxOf(id); if (!fx) return '';
    const sf = simFx(id), col = colorOf(sf, vals), quick = sf && (col.hasColor || col.hasDimmer);
    const own = grp && differs(col, grp);
    return `<section class="scfx sgbcfx" data-bfx="${id}">
      <div class="scrow">${col.hasColor ? `<input type="color" data-pop data-bfcol value="${col.hex}" ${chanAttrs([sf], [vals])} aria-label="${t('Farbe {name}', { name: esc(fx.name) })}">` : `<span class="nocolor" title="${t('ohne Farbe')}"></span>`}
        <span class="scname"><b translate="no">${esc(fx.name)}</b>${own ? ` <small class="ownbadge">${t('eigene Farbe')}</small>` : ''}</span>
        ${quick ? `<label class="lvl" title="${t('Helligkeit')}"><input type="range" data-bflvl min="0" max="255" value="${col.level}" aria-label="${t('Helligkeit {name}', { name: esc(fx.name) })}"><b>${Math.round(col.level / 2.55)} %</b></label>` : '<span></span>'}</div>
      <details class="more"><summary>${t('Kanäle')}</summary><div class="chans">${Array.from({ length: fx.channels }, (_, ch) => {
        const has = vals.has(ch), v = vals.get(ch) ?? 0, caps = sf?.channels?.[ch]?.caps;
        return `<label class="${has ? '' : 'unset'}${caps ? ' hascaps' : ''}"><span>${esc(channelName(sf, ch))}</span><input type="range" min="0" max="255" value="${v}" data-bch="${ch}" aria-label="${esc(fx.name)} · ${esc(channelName(sf, ch))}"><b>${has ? v : '–'}</b>${caps ? capSelect(caps, v, `data-bcap="${ch}"`, !has) : ''}</label>`;
      }).join('')}</div></details></section>`;
  }
  function render() {
    if (sceneId === null) { el.innerHTML = ''; el.hidden = true; return; }
    el.hidden = false;
    if (!scene) { el.innerHTML = `<p class="muted small">${t('Lädt …')}</p>`; return; }
    const groups = o.groups(), byFx = sceneByFx(scene);
    const { cards, single } = groupLayout(byFx, groups, scene.groups);
    const isLocked = locked();
    const warn = info.shared.length ? `<div class="sgbcwarn ${isLocked ? 'lock' : ''}" role="note" data-bcwarn>
        <span>⚠ ${t('Diese Szene benutzen auch: {list}. Änderungen hier ändern auch diese Lieder.', { list: `<b translate="no">${info.shared.map(esc).join(', ')}</b>` })}</span>
        <span class="row"><button type="button" class="${isLocked ? 'primary' : ''}" data-basecopy title="${t('Eine eigene Kopie der Basis nur für dieses Lied anlegen, zuordnen und hier bearbeiten')}">⧉ ${t('Kopie für dieses Lied')}</button>
          ${isLocked ? `<button type="button" data-bcunlock>${t('Trotzdem hier ändern')}</button>` : ''}</span></div>` : '';
    const grpHtml = cards.map(({ g, ids, chosen }) => {
      const { grp, nOwn } = groupInfo(ids, byFx, simFx);
      const exOpen = openEx.has(g.id);
      return `<section class="scgcard sgbcg" data-bg="${g.id}" data-ids="${ids.join(',')}">
        <div class="scrow">${grp.hasColor ? `<input type="color" data-pop data-bgcol value="${grp.hex}" ${chanAttrs(ids.map(simFx), ids.map((id) => byFx.get(id) || new Map()))} aria-label="${t('Farbe Gruppe {name}', { name: esc(g.name) })}">` : '<span class="nocolor"></span>'}
          <span class="scname"><b translate="no">${esc(g.name)}</b><small class="muted">${grpSub(ids.length, nOwn, chosen)}</small></span>
          <label class="lvl" title="${t('Helligkeit für alle')}"><input type="range" data-bglvl min="0" max="255" value="${grp.level}" aria-label="${t('Helligkeit Gruppe {name}', { name: esc(g.name) })}"><b>${Math.round(grp.level / 2.55)} %</b></label></div>
        <details class="sgbcex" data-bex="${g.id}" ${exOpen ? 'open' : ''}><summary>${t('Ausnahmen je Lampe')}${nOwn ? ` · <span class="ownbadge">${tn(nOwn, '1 mit eigener Farbe', '{n} mit eigener Farbe')}</span>` : ''}</summary>
          ${exOpen ? ids.map((id) => lampRow(id, byFx.get(id) || new Map(), grp)).join('') : ''}</details></section>`;
    }).join('');
    const singleOpen = !cards.length || openEx.has('single');
    const singleHtml = single.length ? `<details class="sgbcex" data-bex="single" ${singleOpen ? 'open' : ''}><summary>${cards.length ? t('Einzelne Lampen') : t('Lampen')} (${single.length})</summary>
        ${singleOpen ? single.map((id) => lampRow(id, byFx.get(id) || new Map(), null)).join('') : ''}</details>` : '';
    el.innerHTML = `${warn}<div class="sgbccmp row wrap" data-bcmp hidden></div><div class="sgbcbody ${isLocked ? 'locked' : ''}" ${isLocked ? 'inert' : ''}>${grpHtml + singleHtml
      || `<p class="muted small">${t('Diese Szene hat noch keine Lampen – „Im Szenen-Editor öffnen“ und Lampen oder Gruppen hinzufügen.')}</p>`}</div>`;
    renderCmp();
  }
  /** Ausnahmen werden erst beim Aufklappen gezeichnet (lange Lampenlisten bremsen sonst jedes Neuzeichnen) */
  el.addEventListener('toggle', (e) => {
    const d = e.target; if (!(d instanceof HTMLDetailsElement) || d.dataset.bex === undefined) return;
    const k = d.dataset.bex === 'single' ? 'single' : Number(d.dataset.bex);
    if (d.open === openEx.has(k)) return;
    if (d.open) openEx.add(k); else openEx.delete(k);
    if (d.open) render();
  }, true);

  // ---------------------------------------------------------------- Ändern: Werte sammeln und gedrosselt senden (immer nur eine Sendung)
  const pending = new Map();
  let timer = null, inFlight = null;
  function patchLocal(values) {
    if (!scene) return;
    const map = new Map(scene.values.map((v) => [v.fixture + ':' + v.channel, v]));
    for (const v of values) map.set(v.fixture + ':' + v.channel, { fixture: v.fixture, channel: v.channel, value: v.value });
    scene.values = [...map.values()];
    for (const v of values) if (!scene.fixtures.includes(v.fixture)) scene.fixtures.push(v.fixture);
  }
  function queue(fixture, channel, value) {
    const v = { fixture, channel, value };
    pending.set(fixture + ':' + channel, v);
    patchLocal([v]);
    edited = true; glowLamps([fixture]);
    if (before) setBefore(false);   // wer ändert, will die Änderung sehen
    if (!timer) timer = setTimeout(send, 120);
  }
  async function send() {
    timer = null;
    if (inFlight) { await inFlight.catch(() => {}); if (timer || !pending.size) return; }
    const id = sceneId;
    if (!pending.size || id === null) return;
    const values = [...pending.values()]; pending.clear();
    inFlight = api.call('scene.values.set', { id, values });
    try {
      const r = await inFlight;
      if (id === sceneId) { scene = r; if (pending.size) patchLocal([...pending.values()]); }
      o.onEdited?.(id);
    } catch (e) {
      if (e.code === 'closed' || e.code === 'timeout') { for (const v of values) { const k = v.fixture + ':' + v.channel; if (!pending.has(k)) pending.set(k, v); } }
      banner(e.message, 'bad');
    } finally { inFlight = null; }
    if (pending.size && !timer && api.connected) timer = setTimeout(send, 120);
  }
  async function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (pending.size) await send();
    while (inFlight) await inFlight.catch(() => {});
  }
  const pct = (inp) => { const b = inp.parentElement.querySelector('b'); if (b) b.textContent = Math.round(Number(inp.value) / 2.55) + ' %'; };
  /** Farbe + Helligkeit (aus Farbfeld/Regler einer Zeile) auf eine Lampe; Regler ihrer Zeile mitführen */
  function applyLamp(id, colorInput, level) {
    const sf = simFx(id); if (!sf) return;
    quickValues(sf, colorInput, level).forEach((v, ch) => queue(id, ch, v));
  }
  el.addEventListener('input', (e) => {
    const x = e.target; if (!scene || locked()) return;
    const card = x.closest('[data-bg]');
    if (card && (x.matches('[data-bgcol]') || x.matches('[data-bglvl]'))) {   // Gruppe: alle ihre Lampen (wie im Szenen-Editor)
      const col = card.querySelector('[data-bgcol]'), lvl = card.querySelector('[data-bglvl]');
      const level = Number(lvl?.value ?? 255);
      if (lvl) pct(lvl);
      for (const id of card.dataset.ids.split(',').map(Number)) {
        const row = card.querySelector(`[data-bfx="${id}"]`), rc = row?.querySelector('[data-bfcol]'), rl = row?.querySelector('[data-bflvl]');
        if (rc && col) { rc.value = col.value; syncExtra(col, rc); }
        if (rl) { rl.value = level; pct(rl); }
        applyLamp(id, col || rc, level);
      }
      return;
    }
    const row = x.closest('[data-bfx]'); if (!row) return;
    const id = Number(row.dataset.bfx);
    if (x.matches('[data-bfcol]') || x.matches('[data-bflvl]')) {
      const lvl = row.querySelector('[data-bflvl]');
      if (lvl) pct(lvl);
      applyLamp(id, row.querySelector('[data-bfcol]'), Number(lvl?.value ?? 255));
      return;
    }
    if (x.matches('[data-bch]')) {
      const ch = Number(x.dataset.bch);
      x.nextElementSibling.textContent = x.value; x.parentElement.classList.remove('unset');
      queue(id, ch, Number(x.value));
      const cs = x.parentElement.querySelector('select[data-bcap]');
      if (cs) syncCapSelect(cs, simFx(id)?.channels?.[ch]?.caps, Number(x.value));
    }
  });
  let renderTimer = null;
  el.addEventListener('change', (e) => {
    const x = e.target; if (!scene || locked()) return;
    if (x.matches('select[data-bcap]') && x.value !== '') {
      const row = x.closest('[data-bfx]'), id = Number(row.dataset.bfx), ch = Number(x.dataset.bcap);
      const v = capValue(simFx(id)?.channels?.[ch]?.caps || [], Number(x.value));
      const r = row.querySelector(`[data-bch="${ch}"]`); if (r) { r.value = v; r.nextElementSibling.textContent = v; r.parentElement.classList.remove('unset'); }
      queue(id, ch, v);
      return;
    }
    /* nach dem Loslassen: „eigene Farbe“, Gruppen-Farbe neu zeigen – nicht, solange die Farbauswahl offen ist */
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => { if (!document.querySelector('.colorpop:not([hidden])') && !pending.size) render(); }, 600);
  });
  el.addEventListener('click', (e) => {
    const ab = e.target.closest('[data-bcab]');
    if (ab && !ab.disabled) { setBefore(ab.dataset.bcab === '1'); return; }
    if (!e.target.closest('[data-bcunlock]')) return;
    unlocked.add(info.key); render();
  });

  return {
    el,
    show,
    /** frisch laden (nach dem Szenen-Editor in der Schublade) */
    reload: () => load(),
    /** Szene anderswo geändert (Ereignis function.changed): neu laden, außer es war die eigene Änderung oder man stellt gerade */
    external(d) {
      if (!scene || d.id !== sceneId || d.rev === scene.rev || pending.size || inFlight || timer) return;
      if (document.querySelector('.colorpop:not([hidden])') || (el.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
      load();
    },
    flush,
    busy: () => !!(pending.size || inFlight || timer),
    get sceneId() { return sceneId; },
    get scene() { return scene; },
  };
}
