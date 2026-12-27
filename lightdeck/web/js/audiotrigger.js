// LightDeck Console – Licht nach Musik (Einrichten › Audio & Video): Lautstärke und Frequenzbänder vom Toneingang des Geräts
// starten Funktionen oder regeln ihre Helligkeit – wie die Audio-Trigger der Virtuellen Konsole von QLC+.
// Neue Datei für LightDeck Console (Apache-2.0). Gespeichert im Projekt (project.extra "audioTriggers"), ausgewertet in QLC+
// (lightdeck/server/ldcapi_audiotrigger.cpp), auch ohne offenen Browser. Pegel live über das Ereignis audio.levels.

import { t } from './i18n.js';
import { audioDeviceName, audioLinkHtml } from './audiosetup.js';
import { fnOptions } from './fnselect.js';

const BAND_HINT = { 1: [t('alles')], 2: [t('Bass'), t('Höhen')], 3: [t('Bass'), t('Mitten'), t('Höhen')], 4: [t('Bass'), t('tiefe Mitten'), t('hohe Mitten'), t('Höhen')] };
const barName = (i, bands) => (i === 0 ? t('Lautstärke') : BAND_HINT[bands]?.[i - 1] ? t('Band {n} ({hint})', { n: i, hint: BAND_HINT[bands][i - 1] }) : t('Band {n}', { n: i }));

/** @param {{api, $, esc, banner}} ctx */
export function mountAudioTrigger(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#audioTrig');
  box.innerHTML = `<h3>${t('Licht nach Musik')}</h3>
    <p class="muted small">${t('Braucht ein Mikrofon oder einen Toneingang am Gerät (z. B. USB-Mikrofon am Pi). Ist ein Pegel über der oberen Schwelle,\n      geht die Funktion an, unter der unteren wieder aus. „Helligkeit“ regelt die Funktion mit dem Pegel. Wirkt auch ohne offenen Browser.')}</p>
    <div class="row"><label><input type="checkbox" data-on> ${t('eingeschaltet')}</label>
      <label>${t('Bänder')} <select data-bands>${[1, 2, 3, 4, 6, 8, 16].map((n) => `<option>${n}</option>`).join('')}</select></label>
      <span>${t('Toneingang')}: <b data-in>…</b></span> ${audioLinkHtml(t('Ton-Einstellungen …'))}<span class="grow"></span><span data-cap class="muted small"></span></div>
    <div class="meters" data-meters></div>
    <table class="fxtable"><thead><tr><th>${t('Pegel')}</th><th>${t('Funktion')}</th><th>${t('Art')}</th><th>${t('Schwellen')}</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <div class="row"><button type="button" data-add>${t('＋ Regel')}</button>
      <button type="button" data-musicassist title="${t('Assistent: Toneingang, Stimmung, Lampen – fertige Regeln, Effekte und eine Bedienen-Seite')}">${t('🎛 Licht nach Musik einrichten …')}</button></div>`;
  let cfg = { enabled: false, bands: 4, bars: [] }, fns = [];
  const rows = box.querySelector('[data-rows]');

  async function load() {
    try {
      const [r, list, dev, st] = await Promise.all([api.call('project.extra.get', { key: 'audioTriggers' }), api.call('function.list'),
        api.call('audio.devices').catch(() => null), api.call('audio.trigger.state').catch(() => null)]);
      cfg = { enabled: false, bands: 4, bars: [], ...(r.value || {}) };
      fns = list.filter((f) => !['Audio', 'Video'].includes(f.type));
      await api.subscribe(['audio']);
      box.querySelector('[data-in]').textContent = dev ? audioDeviceName(dev, 'input') : '–';
      box.querySelector('[data-cap]').textContent = st?.capturing ? t('● hört zu') : '';
      render();
    } catch (e) { if (e.code !== 'closed') banner(t('Licht nach Musik: {error}', { error: e.message }), 'bad'); }
  }
  function render() {
    box.querySelector('[data-on]').checked = !!cfg.enabled;
    box.querySelector('[data-bands]').value = String(cfg.bands);
    box.querySelector('[data-meters]').innerHTML = Array.from({ length: cfg.bands + 1 }, (_, i) => `<div class="meter"><i data-m="${i}"></i><small>${i === 0 ? t('Laut') : i}</small></div>`).join('');
    const barOpts = (sel) => Array.from({ length: cfg.bands + 1 }, (_, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${barName(i, cfg.bands)}</option>`).join('');
    rows.innerHTML = cfg.bars.map((b, i) => `<tr data-i="${i}">
      <td><select data-k="bar" aria-label="${t('Pegel')}">${barOpts(b.bar)}</select></td>
      <td><select data-k="function" aria-label="${t('Funktion')}">${fnOptions(fns, { selected: b.function })}</select></td>
      <td><select data-k="action"><option value="trigger" ${b.action !== 'fader' ? 'selected' : ''}>${t('an ab Schwelle')}</option><option value="fader" ${b.action === 'fader' ? 'selected' : ''}>${t('Helligkeit')}</option></select></td>
      <td class="nowrap">${b.action === 'fader' ? '<span class="muted">–</span>' : t('unter {min} aus,\n        ab {max} an', { min: `<input type="number" class="tiny" data-k="min" min="0" max="255" value="${b.min ?? 120}">`,
          max: `<input type="number" class="tiny" data-k="max" min="1" max="255" value="${b.max ?? 180}">` })}</td>
      <td><button type="button" data-del class="danger" title="${t('Regel löschen')}">✕</button></td></tr>`).join('') || `<tr><td colspan="5" class="muted">${t('Noch keine Regeln – „＋ Regel“.')}</td></tr>`;
  }
  async function save() {
    try { await api.call('project.extra.set', { key: 'audioTriggers', value: cfg }); } catch (e) { banner(e.message, 'bad'); }
    setTimeout(async () => { const st = await api.call('audio.trigger.state').catch(() => null); box.querySelector('[data-cap]').textContent = st?.capturing ? t('● hört zu') : (cfg.enabled ? t('kein Toneingang gefunden?') : ''); }, 800);
  }
  box.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.matches('[data-on]')) cfg.enabled = el.checked;
    else if (el.matches('[data-bands]')) { cfg.bands = Number(el.value); cfg.bars.forEach((b) => { b.bar = Math.min(b.bar, cfg.bands); }); }
    else {
      const tr = el.closest('tr[data-i]'); const k = el.dataset.k; if (!tr || !k) return;
      const b = cfg.bars[Number(tr.dataset.i)];
      b[k] = k === 'action' ? el.value : Number(el.value);
      if (b.action === 'trigger' && b.min > b.max) b.min = b.max;
    }
    render(); save();
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-musicassist]')) { document.dispatchEvent(new CustomEvent('ldc:music-assist')); return; }
    if (e.target.matches('[data-add]')) {
      if (!fns.length) { banner(t('Erst eine Szene oder andere Funktion anlegen.'), 'bad'); return; }
      cfg.bars.push({ bar: Math.min(1, cfg.bands), function: fns[0].id, action: 'trigger', min: 120, max: 180 });
      if (cfg.bars.length === 1) cfg.enabled = true;
      render(); save(); return;
    }
    const tr = e.target.closest('tr[data-i]');
    if (tr && e.target.matches('[data-del]')) { cfg.bars.splice(Number(tr.dataset.i), 1); render(); save(); }
  });
  api.on('project.extra', (d) => { if (d?.key === 'audioTriggers' && !box.closest('.sub')?.hidden) load(); });   /* z. B. nach dem Assistenten */
  api.on('audio.levels', (d) => {
    if (box.closest('.sub')?.hidden) return;
    d.levels.forEach((v, i) => { const m = box.querySelector(`[data-m="${i}"]`); if (m) m.style.height = (v / 255 * 100) + '%'; });
  });
  return { show: load };
}
