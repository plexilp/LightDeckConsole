// LightDeck Console – Dialog „Für originales QLC+ exportieren“: Warnliste (Show-Blenden, Gerätetypen mit unpassendem Namen,
// Smart Home, LightDeck-Daten), Wahl „einrechnen“/„nur warnen“ (Vorgabe aus ⚙ Einstellungen › Projekt), Umbenennen, ZIP herunterladen.
// Neue Datei für LightDeck Console (Apache-2.0). Konzept: lightdeck/docs/KONZEPT-QLC-KOMPATIBILITAET.md, Stufe K1.
import { t, tn } from './i18n.js';
import { uiPrompt } from './uidialog.js';
import { makeZip } from './zip.js';
import { analyzeExport, buildQlcExportFiles, safeName } from './qlcexport.js';

export const EXPORT_PREF_KEY = 'qlcExport';   // project.extra: { showFades: 'bake' | 'warn' }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const secs = (ms) => (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' s';
const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Namen der LightDeck-Daten für Menschen */
export function extraLabel(k) {
  const L = { layouts: t('Layouts'), songs: t('Lieder'), songMoods: t('Lied-Stimmungen'), simulator: t('Raum und Lampen-Positionen'),
    smarthome: t('Smart-Home-Zuordnung'), inputs: t('Tasten & Regler'), schedules: t('Zeitpläne'), servicePlans: t('Gottesdienst-Abläufe'),
    emergency: t('Notfall-Looks'), audioTriggers: t('Licht nach Musik'), chgroupModes: t('Kanalgruppen-Arten'), fnNotes: t('Notizen'),
    presentation: t('Präsentation'), pultLayouts: t('Pult-Layouts'), gradients: t('Farbverläufe'), colorMix: t('Farbmischung'),
    allOffFadeMs: t('Ausblendzeit „Alles aus“'), qlcExport: t('Export-Einstellung'), grandMaster: t('Master'), showGrid: t('Show-Raster'),
    showMarkers: t('Show-Marken'), showStepAuto: t('Show-Schritte'), layoutLive: t('Live-Werte der Layouts'), aiCreated: t('KI-Vermerke') };
  return L[k] || k;
}

let dlg = null;
/** @param {{api, banner}} ctx */
export async function openQlcExport(ctx) {
  const { api, banner } = ctx;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'dlgQlcExport';
    dlg.className = 'wide qxdlg';
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  let data = null, info = null, choice = 'bake';
  async function load() {
    const [ex, inf, pref] = await Promise.all([api.call('project.export', { definitions: true, companion: true }), api.call('project.info'),
      api.call('project.extra.get', { key: EXPORT_PREF_KEY }).catch(() => null)]);
    data = ex; info = inf;
    choice = pref?.value?.showFades === 'warn' ? 'warn' : 'bake';
  }
  function warnings(a) {
    const w = [];
    if (a.showItems.length) w.push(tn(a.showItems.length, '1 Show-Eintrag mit eigener Ein-/Ausblendzeit', '{n} Show-Einträge mit eigener Ein-/Ausblendzeit')
      + ' – ' + (choice === 'bake' ? t('eingerechnet (Kopien der Funktionen)') : t('im originalen QLC+ mit den Zeiten der Funktion')));
    for (const u of a.smartHome) w.push(t('Universe {u} „{name}“: den Ausgang „Smart Home“ gibt es im originalen QLC+ nicht', { u: u.id, name: u.name }));
    if (a.lightdeck.length) w.push(t('Nur in LightDeck: {list} – stehen in der Begleitdatei', { list: a.lightdeck.map(extraLabel).join(', ') }));
    for (const d of a.rename) w.push(t('Gerätetyp „{m} {model}“: QLC+ findet ihn neben der Projektdatei nicht (Zeichen / \\ : * ? " < > | im Namen) – bitte installieren', { m: d.manufacturer, model: d.model }));
    return w;
  }
  function render() {
    const a = analyzeExport(data.xml);
    dlg.innerHTML = `<form method="dialog">
      <h2>⬇ ${t('Für originales QLC+ exportieren')}</h2>
      <p class="muted small">${t('Eine ZIP-Datei mit dem Projekt, den eigenen Gerätetypen und einer Anleitung – zum Öffnen in QLC+ 4.12 oder 5. Daten, die nur LightDeck kennt, stecken in der Begleitdatei und kommen beim Öffnen in LightDeck zurück.')}</p>
      ${a.defs.length ? `<p>${tn(a.defs.length, '1 eigener Gerätetyp liegt bei.', '{n} eigene Gerätetypen liegen bei.')}</p>` : ''}
      ${a.rename.length ? `<fieldset class="qxrename"><legend>${t('Gerätetypen umbenennen')}</legend>
        <p class="muted small">${t('Diese Namen enthalten Zeichen, die als Dateiname nicht gehen. QLC+ findet sie dann nur, wenn man sie installiert. Umbenennen ändert den Gerätetyp auch in LightDeck.')}</p>
        <ul>${a.rename.map((d, i) => `<li><span>${esc(d.manufacturer)} · <b>${esc(d.model)}</b></span> <button type="button" data-ren="${i}">✎ ${t('Umbenennen …')}</button></li>`).join('')}</ul></fieldset>` : ''}
      ${a.showItems.length ? `<fieldset class="qxfades"><legend>${t('Ein-/Ausblendzeiten in Shows')}</legend>
        <p class="muted small">${t('Das originale QLC+ kennt keine eigene Ein-/Ausblendzeit je Show-Eintrag.')}</p>
        <ul class="qxlist">${a.showItems.map((s) => `<li>${t('Show „{show}“: „{fn}“ bei {at}', { show: esc(s.showName), fn: esc(s.fnName), at: clock(s.start) })}
          <small class="muted">${[s.fadeIn !== null ? t('ein {s}', { s: secs(s.fadeIn) }) : '', s.fadeOut !== null ? t('aus {s}', { s: secs(s.fadeOut) }) : ''].filter(Boolean).join(' · ')}</small></li>`).join('')}</ul>
        <label class="prchk"><input type="radio" name="qxFade" value="bake" ${choice === 'bake' ? 'checked' : ''}> <span>${t('einrechnen')} <small class="muted">${t('(Kopien der Funktionen mit diesen Zeiten – für Szenen genau)')}</small></span></label>
        <label class="prchk"><input type="radio" name="qxFade" value="warn" ${choice === 'warn' ? 'checked' : ''}> <span>${t('nur warnen')} <small class="muted">${t('(Show nutzt die Zeiten der Funktion)')}</small></span></label></fieldset>` : ''}
      ${warnings(a).length ? `<fieldset><legend>${t('Was das originale QLC+ nicht kennt')}</legend><ul class="qxwarn">${warnings(a).map((w) => `<li>⚠ ${esc(w)}</li>`).join('')}</ul></fieldset>`
        : `<p class="muted">${t('Alles im Projekt versteht auch das originale QLC+.')}</p>`}
      <div class="row dlgbtns"><button value="cancel" class="secondary">${t('Abbrechen')}</button><span class="grow"></span>
        <button type="button" class="primary" data-zip>⬇ ${t('ZIP herunterladen')}</button></div></form>`;
  }
  try { await load(); } catch (e) { banner(e.message, 'bad'); return; }
  render();
  dlg.onchange = (e) => { if (e.target.name === 'qxFade') { choice = e.target.value; render(); } };
  dlg.onclick = async (e) => {
    const ren = e.target.closest('[data-ren]');
    if (ren) {
      const d = analyzeExport(data.xml).rename[Number(ren.dataset.ren)];
      const model = await uiPrompt(t('Neuer Name für „{model}“ (ohne / \\ : * ? " < > |):', { model: d.model }), safeName(d.model), { ok: t('Umbenennen'), maxLength: 80 });
      if (model === null || model === undefined) return;
      const man = safeName(d.manufacturer), mod = safeName(model);
      if (!mod) return;
      try {
        await api.call('library.definition.rename', { manufacturer: d.manufacturer, model: d.model, newManufacturer: man, newModel: mod });
        await load(); render();
      } catch (err) { banner(err.message, 'bad'); }
      return;
    }
    if (!e.target.closest('[data-zip]')) return;
    try {
      const a = analyzeExport(data.xml);
      const name = info.name || 'lightdeck-projekt';
      const { files } = buildQlcExportFiles({ name, xml: data.xml, companion: data.companion, bake: choice === 'bake', warnings: warnings(a) });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(makeZip(files));
      link.download = `${safeName(name) || 'lightdeck-projekt'}-qlcplus.zip`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      window.ldcLastQlcExport = files.map((f) => f.name);   // für Tests: welche Dateien im ZIP stecken
      dlg.close();
      banner(t('ZIP für das originale QLC+ erstellt.')); setTimeout(() => banner(''), 3000);
    } catch (err) { banner(err.message, 'bad'); }
  };
  if (!dlg.open) dlg.showModal();
}
