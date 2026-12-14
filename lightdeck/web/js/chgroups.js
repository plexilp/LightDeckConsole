// LightDeck Console – Kanalgruppen (QLC+ „Channel Groups“): benannte Sammlungen einzelner Kanäle, z. B. „alle Pan“ oder
// „Zoom der Moving Heads“. Angelegt aus Lampen (alle oder eine Gruppe) und einer Kanalart. Benutzt von Layout-Fadern
// „Kanäle (Kanalgruppe)“. Neue Datei für LightDeck Console (Apache-2.0). API: chgroup.list/create/update/delete.
import { t, tn } from './i18n.js';
import { ROLE_LABELS } from '../sim/fixtures.js';

/**
 * @param {{api, st, esc, banner}} ctx
 * @param {HTMLElement} box
 */
export function mountChgroups(ctx, box) {
  const { api, st, esc, banner } = ctx;
  let list = [];
  const fxOf = (qlcId) => (st.show?.fixtures || []).find((f) => f.qlcId === qlcId);
  /** Kanäle einer Auswahl: Lampen (QLC-IDs) × Kanalart (Rolle) – Köpfe einzeln */
  function channelsFor(qlcIds, role) {
    const out = [];
    for (const id of qlcIds) (fxOf(id)?.channels || []).forEach((c, i) => { if (c.role === role) out.push({ fixture: id, channel: i }); });
    return out;
  }
  const allQlcIds = () => (st.show?.fixtures || []).map((f) => f.qlcId).filter(Number.isInteger);
  const groupQlcIds = (gid) => {
    const g = (st.show?.groups || []).find((x) => x.id === gid);
    return g ? g.fixtures.map((id) => (st.show.fixtures.find((f) => f.id === id) || {}).qlcId).filter(Number.isInteger) : [];
  };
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
  function render() {
    const src = box.querySelector('[data-cgsrc]')?.value ?? '';
    const ids = src ? groupQlcIds(src) : allQlcIds();
    const roles = rolesIn(ids);
    const role = box.querySelector('[data-cgrole]')?.value;
    box.innerHTML = `<h3>${t('Kanalgruppen')} <small class="muted">${t('(z. B. „alle Pan“ – für Fader auf beliebige Kanäle)')}</small></h3>
      <ul class="cglist">${list.map((g) => `<li data-cg="${g.id}"><b>${esc(g.name)}</b> <small class="muted">${summary(g)}</small>
        <span class="grow"></span><button type="button" data-cgren title="${t('Umbenennen')}">✎</button><button type="button" data-cgdel class="danger" title="${t('Löschen')}">✕</button></li>`).join('')
        || `<li class="muted small">${t('Noch keine Kanalgruppen.')}</li>`}</ul>
      <div class="row wrap cgnew"><input data-cgname maxlength="60" placeholder="${t('Name, z. B. „Zoom vorne“')}" aria-label="${t('Name der Kanalgruppe')}">
        <select data-cgsrc aria-label="${t('Lampen')}"><option value="">${t('alle Lampen')}</option>${(st.show?.groups || []).map((g) => `<option value="${esc(g.id)}" ${g.id === src ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
        <select data-cgrole aria-label="${t('Kanalart')}">${roles.map(([r, n]) => `<option value="${esc(r)}" ${r === role ? 'selected' : ''}>${esc(ROLE_LABELS[r] || r)} (${n})</option>`).join('') || `<option value="">${t('– keine Kanäle –')}</option>`}</select>
        <button type="button" data-cgadd class="primary">${t('＋ Kanalgruppe anlegen')}</button></div>`;
  }
  async function load() {
    try { list = await api.call('chgroup.list'); } catch { list = []; }
    render();
  }
  box.addEventListener('change', (e) => { if (e.target.matches('[data-cgsrc]')) render(); });
  box.addEventListener('click', async (e) => {
    const li = e.target.closest('[data-cg]'), g = li && list.find((x) => x.id === Number(li.dataset.cg));
    try {
      if (e.target.closest('[data-cgadd]')) {
        const src = box.querySelector('[data-cgsrc]').value, role = box.querySelector('[data-cgrole]').value;
        const chs = channelsFor(src ? groupQlcIds(src) : allQlcIds(), role);
        if (!chs.length) { banner(t('Diese Lampen haben keine solchen Kanäle.'), 'bad'); return; }
        const grp = src ? (st.show.groups || []).find((x) => x.id === src)?.name : t('alle Lampen');
        const name = box.querySelector('[data-cgname]').value.trim() || `${ROLE_LABELS[role] || role} – ${grp}`;
        await api.call('chgroup.create', { name, channels: chs });
        banner(t('Kanalgruppe „{name}“ mit {n} Kanälen angelegt.', { name, n: chs.length })); setTimeout(() => banner(''), 3000);
        await load(); return;
      }
      if (g && e.target.closest('[data-cgren]')) {
        const n = prompt(t('Neuer Name der Kanalgruppe:'), g.name)?.trim(); if (!n || n === g.name) return;
        await api.call('chgroup.update', { id: g.id, name: n }); await load(); return;
      }
      if (g && e.target.closest('[data-cgdel]')) {
        if (!confirm(t('Kanalgruppe „{name}“ löschen? Fader, die sie benutzen, wirken dann nicht mehr.', { name: g.name }))) return;
        await api.call('chgroup.delete', { id: g.id }); await load();
      }
    } catch (err) { banner(err.message, 'bad'); }
  });
  api.on('chgroup.list', (l) => { list = l; if (!box.closest('[hidden]')) render(); });
  return { load };
}
