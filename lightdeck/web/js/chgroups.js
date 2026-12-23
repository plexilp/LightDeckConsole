// LightDeck Console – Kanalgruppen (QLC+ „Channel Groups“): benannte Sammlungen einzelner Kanäle, z. B. „alle Pan“ oder
// „Zoom der Moving Heads“. Angelegt aus Lampen (alle oder eine Gruppe) und einer Kanalart. Benutzt von Layout-Fadern
// „Kanäle (Kanalgruppe)“. Neue Datei für LightDeck Console (Apache-2.0). API: chgroup.list/create/update/delete.
// Je Kanal: „folgt dem Fader“ (mode follow) oder „fest“ (mode fixed, value 0–255, gilt, sobald der Fader über 0 steht) – z. B.
// Dimmer folgt, Warmweiß fest 255 (Eurolite LED Theatre COB 200 WW/CW: ohne Weiß bleibt die Lampe sonst dunkel).
import { t, tn } from './i18n.js';
import { ROLE_LABELS } from '../sim/fixtures.js';
import { uiConfirm, uiPrompt } from './uidialog.js';

/**
 * @param {{api, st, esc, banner}} ctx
 * @param {HTMLElement} box
 */
export function mountChgroups(ctx, box) {
  const { api, st, esc, banner } = ctx;
  let list = [];
  const open = new Set();   // Gruppen-IDs mit aufgeklappten Kanälen
  const fxOf = (qlcId) => (st.show?.fixtures || []).find((f) => f.qlcId === qlcId);
  /** Kanäle einer Auswahl: Lampen (QLC-IDs) × Kanalart (Rolle) – Köpfe einzeln */
  function channelsFor(qlcIds, role) {
    const out = [];
    for (const id of qlcIds) (fxOf(id)?.channels || []).forEach((c, i) => { if (c.role === role) out.push({ fixture: id, channel: i }); });
    return out;
  }
  /** Vorlage „Dimmer + Weiß voll“: Dimmer folgt dem Fader, Weiß (und Amber mit „warm“ im Namen) fest 255, Kaltweiß fest 0.
   *  Lampen ohne Dimmer: Weiß folgt dem Fader (sonst wäre es unabhängig von der Stellung voll). */
  function dimmerWhiteFor(qlcIds) {
    const out = [];
    const cold = /cold|cool|kalt|\bcw\b|koud|froid|fr[ií]o|zimn/i, warm = /warm|\bww\b|chaud|c[aá]lid|ciep/i;
    for (const id of qlcIds) {
      const chans = fxOf(id)?.channels || [];
      const hasDim = chans.some((c) => c.role === 'dimmer');
      chans.forEach((c, i) => {
        const n = c.name || '';
        if (c.role === 'dimmer') out.push({ fixture: id, channel: i, mode: 'follow' });
        else if (c.role === 'white' || (c.role === 'amber' && warm.test(n))) {
          out.push(hasDim ? { fixture: id, channel: i, mode: 'fixed', value: cold.test(n) && !warm.test(n) ? 0 : 255 } : { fixture: id, channel: i, mode: 'follow' });
        }
      });
    }
    return out;
  }
  const allQlcIds = () => (st.show?.fixtures || []).map((f) => f.qlcId).filter(Number.isInteger);
  // Lampengruppen aus QLC+ (group.list, von Einrichten › Gruppen übergeben) – so ist eine eben angelegte Gruppe sofort wählbar
  let qlcGroups = null;
  const lampGroups = () => qlcGroups || (st.show?.groups || [])
    .map((g) => ({ id: g.id, name: g.name, fixtures: g.fixtures.map((id) => (st.show.fixtures.find((f) => f.id === id) || {}).qlcId).filter(Number.isInteger) }));
  const groupQlcIds = (gid) => lampGroups().find((x) => String(x.id) === String(gid))?.fixtures || [];
  function rolesIn(qlcIds) {
    const r = new Map();
    for (const id of qlcIds) for (const c of fxOf(id)?.channels || []) r.set(c.role, (r.get(c.role) || 0) + 1);
    return [...r.entries()].filter(([role]) => role !== 'other').sort((a, b) => (ROLE_LABELS[a[0]] || a[0]).localeCompare(ROLE_LABELS[b[0]] || b[0]));
  }
  function summary(g) {
    const fx = new Set(g.channels.map((c) => c.fixture));
    const roles = [...new Set(g.channels.map((c) => fxOf(c.fixture)?.channels?.[c.channel]?.role).filter(Boolean))].map((r) => ROLE_LABELS[r] || r);
    return `${tn(g.channels.length, '1 Kanal', '{n} Kanäle')} · ${tn(fx.size, '1 Lampe', '{n} Lampen')}${roles.length ? ' · ' + esc(roles.join(', ')) : ''}`;
  }
  const chLabel = (c) => {
    const f = fxOf(c.fixture), ch = f?.channels?.[c.channel];
    return { fx: f?.name || `#${c.fixture}`, ch: (ch?.name && ch.name !== ROLE_LABELS[ch.role] ? ch.name + ' · ' : '') + (ROLE_LABELS[ch?.role] || t('Kanal {n}', { n: c.channel + 1 })) };
  };
  /** Kanäle einer Gruppe mit Auswahl „folgt dem Fader“ / „fest: Wert“ */
  function editorHtml(g) {
    return `<div class="cgedit" data-cgedit-of="${g.id}">
      <p class="small muted">${t('Je Kanal: „folgt dem Fader“ (0–100 %) oder „fest“ – der feste Wert gilt, sobald der Fader über 0 steht. Ganz unten wird alles freigegeben. Beispiel Eurolite LED Theatre COB 200 WW/CW: Dimmer folgt, Warmweiß fest 255, Kaltweiß fest 0.')}</p>
      ${g.channels.map((c) => {
        const l = chLabel(c), fixed = c.mode === 'fixed', v = fixed ? c.value : 255;
        return `<div class="cgrow" data-k="${c.fixture}:${c.channel}"><span class="cgch"><b>${esc(l.fx)}</b> <small class="muted">${esc(l.ch)}</small></span>
          <span class="cgctl"><select data-cgmode aria-label="${t('Verhalten des Kanals')}"><option value="follow" ${fixed ? '' : 'selected'}>${t('folgt dem Fader')}</option><option value="fixed" ${fixed ? 'selected' : ''}>${t('fest')}</option></select>
          <input type="number" data-cgval min="0" max="255" step="1" value="${v}" ${fixed ? '' : 'hidden'} aria-label="${t('Fester Wert (0–255)')}">
          <input type="range" data-cgrange min="0" max="255" step="1" value="${v}" ${fixed ? '' : 'hidden'} aria-label="${t('Fester Wert (0–255)')}"></span></div>`;
      }).join('')}</div>`;
  }
  async function saveModes(g, ed) {
    const channels = g.channels.map((c) => {
      const row = ed.querySelector(`[data-k="${c.fixture}:${c.channel}"]`);
      if (!row || row.querySelector('[data-cgmode]').value !== 'fixed') return { fixture: c.fixture, channel: c.channel, mode: 'follow' };
      const value = Math.max(0, Math.min(255, Math.round(Number(row.querySelector('[data-cgval]').value) || 0)));
      return { fixture: c.fixture, channel: c.channel, mode: 'fixed', value };
    });
    await api.call('chgroup.update', { id: g.id, channels });
  }
  function render() {
    const src = box.querySelector('[data-cgsrc]')?.value ?? '';
    const ids = src ? groupQlcIds(src) : allQlcIds();
    const roles = rolesIn(ids);
    const role = box.querySelector('[data-cgrole]')?.value;
    box.innerHTML = `<h3>${t('Kanalgruppen')} <small class="muted">${t('(z. B. „alle Pan“ – für Fader auf beliebige Kanäle)')}</small></h3>
      <ul class="cglist">${list.map((g) => `<li data-cg="${g.id}"><b>${esc(g.name)}</b> <small class="muted">${summary(g)}</small>
        <span class="cgbtns"><button type="button" data-cgedit class="${open.has(g.id) ? 'on' : ''}" aria-expanded="${open.has(g.id)}" title="${t('Kanäle: folgen dem Fader oder fester Wert')}">⚙</button><button type="button" data-cgren title="${t('Umbenennen')}">✎</button><button type="button" data-cgdel class="danger" title="${t('Löschen')}">✕</button></span>
        ${open.has(g.id) ? editorHtml(g) : ''}</li>`).join('')
        || `<li class="muted small">${t('Noch keine Kanalgruppen.')}</li>`}</ul>
      <div class="row wrap cgnew"><input data-cgname maxlength="60" placeholder="${t('Name, z. B. „Zoom vorne“')}" aria-label="${t('Name der Kanalgruppe')}">
        <select data-cgsrc aria-label="${t('Lampen')}"><option value="">${t('alle Lampen')}</option>${lampGroups().map((g) => `<option value="${g.id}" ${String(g.id) === src ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
        <select data-cgrole aria-label="${t('Kanalart')}">${roles.map(([r, n]) => `<option value="${esc(r)}" ${r === role ? 'selected' : ''}>${esc(ROLE_LABELS[r] || r)} (${n})</option>`).join('') || `<option value="">${t('– keine Kanäle –')}</option>`}</select>
        <button type="button" data-cgadd class="primary">${t('＋ Kanalgruppe anlegen')}</button>
        <button type="button" data-cgpreset title="${t('Dimmer folgen dem Fader, Weiß/Warmweiß fest 255, Kaltweiß fest 0 – für Lampen, die nur mit Dimmer dunkel bleiben')}">${t('＋ Dimmer + Weiß voll')}</button></div>`;
  }
  /** @param {object[]} [groups] Lampengruppen aus group.list (QLC+-IDs) */
  async function load(groups) {
    if (groups) qlcGroups = groups;
    try { list = await api.call('chgroup.list'); } catch { list = []; }
    render();
  }
  box.addEventListener('input', (e) => {
    const row = e.target.closest('.cgrow'); if (!row) return;
    if (e.target.matches('[data-cgrange]')) row.querySelector('[data-cgval]').value = e.target.value;
    else if (e.target.matches('[data-cgval]')) row.querySelector('[data-cgrange]').value = e.target.value;
  });
  box.addEventListener('change', async (e) => {
    if (e.target.matches('[data-cgsrc]')) { render(); return; }
    const ed = e.target.closest('[data-cgedit-of]'); if (!ed) return;
    const row = e.target.closest('.cgrow');
    if (row && e.target.matches('[data-cgmode]')) for (const el of row.querySelectorAll('[data-cgval], [data-cgrange]')) el.hidden = e.target.value !== 'fixed';
    const g = list.find((x) => x.id === Number(ed.dataset.cgeditOf)); if (!g) return;
    try { await saveModes(g, ed); } catch (err) { banner(err.message, 'bad'); }
  });
  box.addEventListener('click', async (e) => {
    const li = e.target.closest('[data-cg]'), g = li && list.find((x) => x.id === Number(li.dataset.cg));
    try {
      if (g && e.target.closest('[data-cgedit]')) {
        if (open.has(g.id)) open.delete(g.id); else open.add(g.id);
        render(); return;
      }
      const preset = e.target.closest('[data-cgpreset]');
      if (preset || e.target.closest('[data-cgadd]')) {
        const src = box.querySelector('[data-cgsrc]').value, role = box.querySelector('[data-cgrole]').value;
        const ids = src ? groupQlcIds(src) : allQlcIds();
        const chs = preset ? dimmerWhiteFor(ids) : channelsFor(ids, role);
        if (!chs.length) { banner(preset ? t('Diese Lampen haben keine Dimmer- oder Weiß-Kanäle.') : t('Diese Lampen haben keine solchen Kanäle.'), 'bad'); return; }
        const grp = src ? lampGroups().find((x) => String(x.id) === src)?.name : t('alle Lampen');
        const name = box.querySelector('[data-cgname]').value.trim() || `${preset ? t('Dimmer + Weiß') : ROLE_LABELS[role] || role} – ${grp}`;
        const made = await api.call('chgroup.create', { name, channels: chs });
        if (preset && made?.id !== undefined) open.add(made.id);
        banner(t('Kanalgruppe „{name}“ mit {n} Kanälen angelegt.', { name, n: chs.length })); setTimeout(() => banner(''), 3000);
        await load(); return;
      }
      if (g && e.target.closest('[data-cgren]')) {
        const n = (await uiPrompt(t('Neuer Name der Kanalgruppe:'), g.name))?.trim(); if (!n || n === g.name) return;
        await api.call('chgroup.update', { id: g.id, name: n }); await load(); return;
      }
      if (g && e.target.closest('[data-cgdel]')) {
        if (!(await uiConfirm(t('Kanalgruppe „{name}“ löschen? Fader, die sie benutzen, wirken dann nicht mehr.', { name: g.name }), { danger: true, ok: t('Löschen') }))) return;
        await api.call('chgroup.delete', { id: g.id }); await load();
      }
    } catch (err) { banner(err.message, 'bad'); }
  });
  api.on('chgroup.list', (l) => { list = l; if (!box.closest('[hidden]')) render(); });
  return { load };
}
