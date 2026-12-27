// LightDeck Console – Karte „Ton“ unter Einrichten › DMX & Eingänge: Tonausgang mit Puffer, Toneingang mit Abtastrate/Kanälen
// und Pegel-Vorschau – wie der Ton-Dialog von QLC+ 5. Die Werte gelten für das Gerät (nicht fürs Projekt).
// Medien und „Licht nach Musik“ zeigen nur den gewählten Ein-/Ausgang und verlinken hierher (Ereignis „ldc:open-audio“).
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-QLC-KOMPATIBILITAET.md, Stufe K4.
import { t } from './i18n.js';
import { uiSelect } from './uiselect.js';

const RATES = [8000, 11025, 22050, 32000, 44100, 48000];

/** Gerätename zur gespeicherten Kennung (leer = Standard) */
export function audioDeviceName(d, kind) {
  const id = d?.[kind] || '';
  if (!id) return t('Standard');
  return d.devices?.find((x) => x.id === id)?.name || id;
}

/** Knopf-Text „Ton-Einstellungen …“ (öffnet die Karte) */
export function audioLinkHtml(label) {
  return `<button type="button" class="quiet linkbtn" data-open-audio>🔊 ${label}</button>`;
}

/** Klick auf [data-open-audio] irgendwo in root → Karte öffnen */
export function wireAudioLinks(root) {
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-audio]')) document.dispatchEvent(new CustomEvent('ldc:open-audio'));
  });
}

/** @param {{api, esc, banner}} ctx  @param {HTMLElement} box */
export function mountAudioSetup(ctx, box) {
  const { api, esc, banner } = ctx;
  let dev = null, previewOn = false, previewTimer = 0, level = 0;
  function render() {
    const admin = api.can('admin'), dis = admin ? '' : 'disabled';
    const opts = (kind) => `<option value="">${t('Standard')}</option>` + (dev?.devices || []).filter((x) => x[kind])
      .map((x) => `<option value="${esc(x.id)}" ${x.id === dev[kind] ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    box.innerHTML = `<h3 class="iostep">🔊 ${t('Ton')} <small class="muted">${t('(gilt für dieses Gerät, nicht fürs Projekt)')}</small></h3>
      ${dev ? `<div class="audiogrid">
        <fieldset><legend>${t('Tonausgang')}</legend>
          <label>${t('Gerät')} <select data-a="output" ${dis} aria-label="${t('Tonausgang des Geräts')}">${opts('output')}</select></label>
          <label>${t('Puffer')} <span class="nowrap"><input data-a="outputBufferMs" type="number" min="10" max="1000" step="10" value="${dev.outputBufferMs}" ${dis} class="tiny" aria-label="${t('Puffer in Millisekunden')}"> ms</span></label>
          <p class="muted small">${t('Größerer Puffer: weniger Aussetzer, aber später. Gilt für die nächste Wiedergabe.')}</p></fieldset>
        <fieldset><legend>${t('Toneingang')}</legend>
          <label>${t('Gerät')} <select data-a="input" ${dis} aria-label="${t('Toneingang')}">${opts('input')}</select></label>
          <label>${t('Abtastrate')} <select data-a="sampleRate" ${dis} aria-label="${t('Abtastrate')}">${RATES.map((r) => `<option value="${r}" ${r === dev.sampleRate ? 'selected' : ''}>${r} Hz</option>`).join('')}</select></label>
          <label>${t('Kanäle')} <select data-a="channels" ${dis} aria-label="${t('Kanäle')}"><option value="1" ${dev.channels === 1 ? 'selected' : ''}>${t('Mono')}</option><option value="2" ${dev.channels === 2 ? 'selected' : ''}>${t('Stereo')}</option></select></label>
          <div class="row audiolevel"><button type="button" data-preview aria-pressed="${previewOn}" ${api.can('technician') ? '' : 'disabled'}>🎙 ${previewOn ? t('Pegel-Anzeige aus') : t('Pegel prüfen')}</button>
            <meter data-level min="0" max="255" low="160" high="230" optimum="100" value="${level}" aria-label="${t('Pegel am Toneingang')}"></meter></div>
          <p class="muted small">${t('Den Toneingang (z. B. ein USB-Mikrofon) nutzt „Licht nach Musik“ (Einrichten › Medien).')}</p>
          ${box.closest('dialog') ? '' : `<button type="button" data-musicassist>${t('🎛 Licht nach Musik einrichten …')}</button>`}</fieldset>
      </div>` : `<p class="muted small">${t('Ton-Einstellungen sieht man ab der Rolle Techniker – bitte anmelden.')}</p>`}`;
    for (const sel of box.querySelectorAll('select')) uiSelect(sel, { title: sel.getAttribute('aria-label') });   /* eigenes Auswahlfeld */
  }
  async function load() {
    try { dev = await api.call('audio.devices'); previewOn = !!dev.preview; } catch { dev = null; }
    render();
  }
  box.addEventListener('change', async (e) => {
    const k = e.target.dataset.a; if (!k) return;
    let v = e.target.value;
    if (k !== 'output' && k !== 'input') v = Number(v);
    if (k === 'outputBufferMs' && !(v >= 10 && v <= 1000)) { banner(t('Puffer: 10 bis 1000 ms'), 'bad'); return; }
    if (k === 'outputBufferMs') v = Math.round(v / 10) * 10;
    try { dev = await api.call('audio.device.set', { [k]: v }); banner(t('Ton-Einstellung gespeichert.')); setTimeout(() => banner(''), 2500); } catch (err) { banner(err.message, 'bad'); }
    render();
  });
  box.addEventListener('click', async (e) => {
    if (e.target.closest('[data-musicassist]')) { document.dispatchEvent(new CustomEvent('ldc:music-assist')); return; }
    if (!e.target.closest('[data-preview]')) return;
    previewOn = !previewOn; level = 0;
    try {
      await api.subscribe(['audio']);
      await api.call('audio.input.preview', { on: previewOn });
    } catch (err) { banner(err.message, 'bad'); previewOn = false; }
    clearTimeout(previewTimer);
    if (previewOn) previewTimer = setTimeout(() => { previewOn = false; level = 0; render(); }, 60000);   /* Server beendet nach 60 s */
    render();
  });
  api.on('audio.levels', (d) => {
    if (!previewOn || !Array.isArray(d?.levels)) return;
    level = d.levels[0] || 0;
    const m = box.querySelector('[data-level]'); if (m) m.value = level;
  });
  return { load, get previewOn() { return previewOn; } };
}
