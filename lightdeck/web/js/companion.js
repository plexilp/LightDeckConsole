// LightDeck Console – Begleitdatei <Projekt>.lightdeck.json: Fehlen dem geöffneten Projekt die LightDeck-Daten (z. B. im originalen
// QLC+ gespeichert) oder sind sie älter, fragt LightDeck „Wiederherstellen?“ mit einer klaren Liste, was zurückkommt.
// Nie ungefragt: erst die Rückfrage, dann project.companion.restore. Neue Datei für LightDeck Console (Apache-2.0).
// Konzept: lightdeck/docs/KONZEPT-QLC-KOMPATIBILITAET.md, Stufe K1.
import { t, tn, locale } from './i18n.js';
import { uiConfirm } from './uidialog.js';
import { extraLabel } from './qlcexportdlg.js';

/** Text der Rückfrage aus dem Angebot (project.state „companion“) */
export function companionMessage(c) {
  const when = new Date(c.saved).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
  const head = c.reason === 'older'
    ? t('Neben diesem Projekt liegt eine neuere Begleitdatei mit LightDeck-Daten (gespeichert {when}).', { when })
    : t('Diesem Projekt fehlen die LightDeck-Daten – vermutlich wurde es im originalen QLC+ gespeichert. Die Begleitdatei daneben (gespeichert {when}) hat sie noch.', { when });
  const items = (c.summary || []).map((s) => `• ${extraLabel(s.key)}${s.count > 1 ? ` (${s.count})` : ''}${s.present ? ' – ' + t('ersetzt den Stand im Projekt') : ''}`);
  if (c.showFades) items.push('• ' + tn(c.showFades, '1 Ein-/Ausblendzeit in einer Show', '{n} Ein-/Ausblendzeiten in Shows'));
  if (c.smarthomeOutputs) items.push('• ' + tn(c.smarthomeOutputs, 'Ausgang „Smart Home“ (1 Universe)', 'Ausgang „Smart Home“ ({n} Universes)'));
  const hint = c.genericFixtures ? '\n\n' + tn(c.genericFixtures, 'Hinweis: 1 Lampe hat im originalen QLC+ ihren Gerätetyp verloren („Generic“) – bitte unter Einrichten › Lampen neu zuordnen.',
    'Hinweis: {n} Lampen haben im originalen QLC+ ihren Gerätetyp verloren („Generic“) – bitte unter Einrichten › Lampen neu zuordnen.') : '';
  return `${head}\n\n${t('Wiederherstellen:')}\n${items.join('\n')}${hint}`;
}

/** @param {{api, banner}} ctx */
export function mountCompanion({ api, banner }) {
  let asked = '';   // Zeitpunkt der Begleitdatei, zu der schon gefragt wurde
  let busy = false;
  async function offer(short) {
    if (!short?.available || busy || asked === short.saved || !api.can('technician')) return;
    busy = true; asked = short.saved;
    try {
      // project.state trägt nur die Kurzform – Einzelheiten ab Techniker
      const c = await api.call('project.companion.get');
      if (!c?.available) { busy = false; return; }
      const ok = await uiConfirm(companionMessage(c), { title: t('LightDeck-Daten wiederherstellen?'), ok: t('Wiederherstellen'), cancel: t('Nicht jetzt') });
      if (ok) {
        const r = await api.call('project.companion.restore', { saved: c.saved });
        banner(t('Wiederhergestellt: {n} Bereiche, {f} Show-Blenden, {o} Ausgänge.', { n: r.restored.length, f: r.showFades, o: r.smarthomeOutputs })
          + (r.smarthomeOutputsSkipped ? ' ' + t('Ausgang „Smart Home“ übersprungen – Ausgänge ändern darf nur ein Admin.') : ''));
        setTimeout(() => banner(''), 6000);
      } else await api.call('project.companion.dismiss');
    } catch (e) { banner(e.message, 'bad'); }
    busy = false;
  }
  api.on('project.state', (d) => { if (d?.companion) offer(d.companion); });
  api.on('open', () => api.call('project.info').then((i) => offer(i?.companion)).catch(() => {}));
  return { offer };
}
