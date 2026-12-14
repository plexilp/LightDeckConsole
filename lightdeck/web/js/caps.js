// LightDeck Console – Fähigkeiten eines Kanals (QLC+ „Capabilities“): benannte Wertebereiche wie Programme, Farbmakros,
// Geschwindigkeit, Shutter. Statt nur 0–255 gibt es eine Auswahl der Bereiche; der Regler daneben stellt fein innerhalb ein.
// Neue Datei für LightDeck Console (Apache-2.0). Die Bereiche kommen aus der Gerätedefinition (sim/qxf.js, Feld „caps“).
// Namen der Bereiche stammen aus der Gerätedatei und werden nicht übersetzt.
import { t } from './i18n.js';

const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Index des Bereichs, in dem der Wert liegt (-1 = keiner) */
export const capIndex = (caps, v) => (caps || []).findIndex((c) => v >= c.min && v <= c.max);

/** Auswahlfeld mit den Bereichen; attrs z. B. 'data-capch="3"' */
export function capSelect(caps, v, attrs = '', unset = false) {
  const i = unset ? -1 : capIndex(caps, v);
  return `<select class="capsel" ${attrs} aria-label="${escH(t('Funktion des Kanals'))}">
    ${i < 0 ? `<option value="" selected>${escH(unset ? t('– nicht gesetzt –') : t('– Wert {v} –', { v }))}</option>` : ''}
    ${caps.map((c, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${escH(c.name || t('Bereich'))} (${c.min === c.max ? c.min : `${c.min}–${c.max}`})</option>`).join('')}</select>`;
}

/** Wert beim Wählen eines Bereichs: Anfang des Bereichs (Geschwindigkeit stellt man danach mit dem Regler ein) */
export const capValue = (caps, k) => caps[k]?.min ?? 0;

/** Auswahl an einen neuen Wert anpassen (z. B. nach Ziehen am Regler) */
export function syncCapSelect(sel, caps, v) {
  if (!sel) return;
  const i = capIndex(caps, v);
  if (i >= 0) { sel.value = String(i); sel.querySelector('option[value=""]')?.remove(); }
}
