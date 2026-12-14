// LightDeck Console – Szenen automatisch aus den Programmen eines Kanals erzeugen (wie der Palette-Generator / Funktions-
// Assistent von QLC+ für Farb- und Goboräder): je benanntem Bereich (Capability) eine Szene, z. B. „Gobo 3“, „Farbwechsel langsam“.
// Neue Datei für LightDeck Console (Apache-2.0). API: scene.create, function.path.set, chaser.create.
// Lampen derselben Art bekommen denselben Kanal; bei anderen Lampenarten wird der Bereich über den gleichen Namen gefunden.
import { t, tn } from './i18n.js';
import { ROLE_LABELS } from '../sim/fixtures.js';

/**
 * @param {{api, st, esc, banner}} ctx
 * @param {() => Promise<void>} onDone  Szenenliste neu laden
 */
export function openCapScenes(ctx, onDone) {
  const { api, st, esc, banner } = ctx;
  const fxAll = (st.show?.fixtures || []).filter((f) => Number.isInteger(f.qlcId));
  const groups = st.show?.groups || [];
  const dlg = document.createElement('dialog');
  dlg.className = 'capscenes wide';
  document.body.append(dlg);
  let src = '', chKey = '';
  const fixturesOf = () => (src ? fxAll.filter((f) => (groups.find((g) => g.id === src)?.fixtures || []).includes(f.id)) : fxAll);
  /** Kanäle mit Programmen: Schlüssel = Kanalname (gleiche Namen bei gleicher Lampenart) */
  function channelChoices() {
    const m = new Map();
    for (const f of fixturesOf()) f.channels.forEach((c) => {
      if (!c.caps) return;
      const k = c.name || c.role;
      if (!m.has(k)) m.set(k, { key: k, label: `${c.name || ROLE_LABELS[c.role] || c.role}`, caps: c.caps, n: 0 });
      m.get(k).n++;
    });
    return [...m.values()];
  }
  function render() {
    const chs = channelChoices();
    if (!chs.some((c) => c.key === chKey)) chKey = chs[0]?.key || '';
    const ch = chs.find((c) => c.key === chKey);
    dlg.innerHTML = `<h2>🪄 ${t('Szenen aus Programmen erzeugen')}</h2>
      <p class="muted small">${t('Je Bereich eines Kanals (Programm, Farbe auf dem Farbrad, Gobo …) entsteht eine Szene mit diesem Wert. Die Bereiche stammen aus der Gerätedatei.')}</p>
      <div class="two"><label>${t('Lampen')} <select data-src><option value="">${t('alle Lampen')}</option>${groups.map((g) => `<option value="${esc(g.id)}" ${g.id === src ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
        <label>${t('Kanal')} <select data-ch>${chs.map((c) => `<option value="${esc(c.key)}" ${c.key === chKey ? 'selected' : ''}>${esc(c.label)} (${tn(c.n, '1 Lampe', '{n} Lampen')})</option>`).join('') || `<option value="">${t('– keine Kanäle mit Programmen –')}</option>`}</select></label></div>
      ${ch ? `<div class="capchk"><label class="check"><input type="checkbox" data-all checked> <b>${t('alle')}</b></label>
        ${ch.caps.map((c, i) => `<label class="check"><input type="checkbox" data-cap="${i}" checked> ${esc(c.name || t('Bereich'))} <small class="muted">(${c.min}–${c.max})</small></label>`).join('')}</div>
        <div class="two"><label>${t('Namen beginnen mit')} <input data-prefix maxlength="30" value="${esc(ch.label)}"></label><label>${t('Ordner')} <input data-folder maxlength="60" value="${esc(ch.label)}"></label></div>
        <label class="check"><input type="checkbox" data-chase> ${t('zusätzlich einen Ablauf mit allen erzeugten Szenen')}</label>` : `<p class="muted">${t('Diese Lampen haben keine Kanäle mit benannten Bereichen.')}</p>`}
      <div class="row end"><button type="button" data-close>${t('Abbrechen')}</button><button type="button" data-go class="primary" ${ch ? '' : 'disabled'}>${t('Erzeugen')}</button></div>`;
  }
  async function generate() {
    const ch = channelChoices().find((c) => c.key === chKey); if (!ch) return;
    const picks = [...dlg.querySelectorAll('[data-cap]:checked')].map((i) => ch.caps[Number(i.dataset.cap)]);
    if (!picks.length) { banner(t('Bitte mindestens einen Bereich wählen.'), 'bad'); return; }
    const prefix = dlg.querySelector('[data-prefix]').value.trim(), folder = dlg.querySelector('[data-folder]').value.trim();
    const taken = new Set((st.fnList || []).map((f) => f.name));
    const ids = [];
    dlg.querySelector('[data-go]').disabled = true;
    try {
      for (const cap of picks) {
        const values = [];
        for (const f of fixturesOf()) f.channels.forEach((c, i) => {
          if ((c.name || c.role) !== chKey || !c.caps) return;
          const own = c.caps.find((x) => x.name === cap.name) || c.caps.find((x) => x.min === cap.min);   // andere Lampenart: gleicher Name
          if (own) values.push({ fixture: f.qlcId, channel: i, value: own.min });
        });
        if (!values.length) continue;
        let name = `${prefix ? prefix + ' – ' : ''}${cap.name || `${cap.min}–${cap.max}`}`.slice(0, 60);
        for (let k = 2; taken.has(name); k++) name = `${name.slice(0, 55)} (${k})`;
        taken.add(name);
        const sc = await api.call('scene.create', { name, values });
        if (folder) await api.call('function.path.set', { id: sc.id, path: folder }).catch(() => {});
        ids.push(sc.id);
      }
      if (dlg.querySelector('[data-chase]')?.checked && ids.length) {
        const c = await api.call('chaser.create', { name: (prefix || t('Programme')) + ' – ' + t('Ablauf'), steps: ids.map((id) => ({ function: id })) });
        if (folder) await api.call('function.path.set', { id: c.id, path: folder }).catch(() => {});
      }
      dlg.close();
      banner(tn(ids.length, '1 Szene erzeugt.', '{n} Szenen erzeugt.') + (folder ? ' ' + t('Ordner „{name}“.', { name: folder }) : '')); setTimeout(() => banner(''), 4000);
      await onDone?.();
    } catch (err) { banner(err.message, 'bad'); dlg.querySelector('[data-go]').disabled = false; }
  }
  dlg.addEventListener('change', (e) => {
    if (e.target.matches('[data-src]')) { src = e.target.value; render(); }
    else if (e.target.matches('[data-ch]')) { chKey = e.target.value; render(); }
    else if (e.target.matches('[data-all]')) dlg.querySelectorAll('[data-cap]').forEach((c) => { c.checked = e.target.checked; });
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === dlg) dlg.close();
    else if (e.target.closest('[data-go]')) generate();
  });
  dlg.addEventListener('close', () => dlg.remove());
  render();
  dlg.showModal();
}
