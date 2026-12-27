// LightDeck Console – gemeinsame Bausteine der Musik-Generatoren (js/musicassist.js, js/musicshow.js): Stimmung, Farbpalette,
// Gruppenwahl, Schrittleiste, Ergebnis mit „Rückgängig“. Neue Datei für LightDeck Console (Apache-2.0).
import { t, tn } from './i18n.js';
import { PALETTES } from './core/musicgen.js';
import { lampsFor } from './musicapply.js';

export const MOOD_LABEL = () => ({ calm: t('ruhig'), mid: t('mittel'), party: t('Party') });
export const MOOD_HINT = () => ({
  calm: t('sanfte Übergänge, langsamer Farbwechsel, reagiert nur auf deutliche Stellen'),
  mid: t('Farbwechsel und Lauflicht im Takt, Funkeln bei den Höhen'),
  party: t('schnell und kräftig: Lauflicht, Blitze, Funkeln in Regenbogenfarben'),
});
export const PALETTE_LABEL = () => ({ party: t('Party (bunt)'), warm: t('Warm'), cold: t('Kalt / Meer'), sunset: t('Sonnenuntergang'), fire: t('Feuer'), church: t('Kirche (dezent)') });
export const KIND_LABEL = () => ({ quiet: t('ruhig'), mid: t('mittel'), loud: t('laut'), build: t('Aufbau'), drop: t('Drop'), break: t('Break') });
export const EFFECT_LABEL = () => ({ wave: t('Farbwelle'), sparkle: t('Funkeln'), chase: t('Lauflicht im Takt'), strobe: t('Wechselblitz im Takt') });

/** Stimmung als drei große Knöpfe */
export function moodPicker(sel) {
  const L = MOOD_LABEL(), H = MOOD_HINT();
  return `<div class="mgmoods" role="radiogroup" aria-label="${t('Stimmung')}">${Object.keys(L).map((k) => `<button type="button" role="radio" data-mood="${k}" aria-checked="${k === sel}" class="${k === sel ? 'on' : ''}">
    <b>${{ calm: '🌙', mid: '🎵', party: '🎉' }[k]} ${L[k]}</b><small>${H[k]}</small></button>`).join('')}</div>`;
}
/** Farbpalette: Vorlagen + vier eigene Farben */
export function palettePicker(name, colors) {
  const L = PALETTE_LABEL();
  return `<div class="mgpal"><div class="mgpresets">${Object.entries(PALETTES).map(([k, c]) => `<button type="button" data-pal="${k}" class="${k === name ? 'on' : ''}" title="${L[k]}">
      <span class="asstrip">${c.map((x) => `<i style="background:${x}"></i>`).join('')}</span> ${L[k]}</button>`).join('')}</div>
    <div class="mgcolors">${t('Farben:')} ${colors.map((c, i) => `<input type="color" data-col="${i}" value="${c}" aria-label="${t('Farbe {n}', { n: i + 1 })}">`).join('')}</div></div>`;
}
/** Gruppen als Häkchen */
export function groupPicker(groups, chosen, esc) {
  return groups.length ? `<div class="aschecks">${groups.map((g) => `<label class="aschk"><input type="checkbox" data-grp="${esc(g.key)}" ${chosen.includes(g.key) ? 'checked' : ''}>
      ${esc(g.name)} <small class="muted">(${g.fixtures.length})</small></label>`).join('')}</div>`
    : `<p class="muted small">${t('Keine Gruppen mit Farb-Lampen – es werden alle Farb-Lampen genommen (RGB-Muster brauchen eine Gruppe und entfallen).')}</p>`;
}
/** einzelne Lampen (statt aller Lampen der Gruppen): Häkchen je Farb-Lampe; state.lamps = null heißt „wie die Gruppen“ */
export function lampPicker(st, state, esc) {
  const all = lampsFor(st);
  const inGroups = new Set(lampsFor(st, state.groups).map((f) => f.id));
  const on = (f) => (state.lamps ? state.lamps.includes(f.id) : inGroups.has(f.id));
  return `<details class="mglamps" ${state.lamps || state.lampsOpen ? 'open' : ''}><summary>${t('Einzelne Lampen wählen …')} <small class="muted" data-lampsum>${lampSummary(state)}</small></summary>
    <div class="row"><button type="button" data-lamps="all">${t('alle')}</button><button type="button" data-lamps="none">${t('keine')}</button>
      <button type="button" data-lamps="groups">${t('wie die Gruppen')}</button></div>
    <div class="aschecks">${all.map((f) => `<label class="aschk"><input type="checkbox" data-lamp="${esc(f.id)}" ${on(f) ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}</div>
    <p class="muted small">${t('Gilt für Szenen und Sequenzen; RGB-Muster laufen weiter auf den gewählten Gruppen.')}</p></details>`;
}
const lampSummary = (state) => (state.lamps ? tn(state.lamps.length, '1 Lampe gewählt', '{n} Lampen gewählt') : t('(sonst alle Lampen der gewählten Gruppen)'));

/** Schrittleiste */
export function stepBar(steps, cur) {
  return `<ol class="mgsteps">${steps.map((s, i) => `<li class="${i === cur ? 'on' : i < cur ? 'done' : ''}"><button type="button" data-goto="${i}" ${i > cur ? 'disabled' : ''}>${i + 1}. ${s}</button></li>`).join('')}</ol>`;
}
/** Klicks/Änderungen der gemeinsamen Bausteine auf den Zustand anwenden; true = behandelt */
export function handlePickers(e, state) {
  const m = e.target.closest('[data-mood]');
  if (m) { state.mood = m.dataset.mood; return true; }
  const p = e.target.closest('[data-pal]');
  if (p) { state.palName = p.dataset.pal; state.palette = [...PALETTES[p.dataset.pal]]; return true; }
  if (e.type === 'change' && e.target.matches('[data-col]')) { state.palette[Number(e.target.dataset.col)] = e.target.value; state.palName = ''; return true; }
  const lb = e.type === 'click' && e.target.closest('[data-lamps]');
  if (lb) {
    state.lampsOpen = true;
    state.lamps = lb.dataset.lamps === 'groups' ? null : lb.dataset.lamps === 'none' ? [] : lampsFor(state.st).map((f) => f.id);
    return true;
  }
  if (e.type === 'change' && e.target.matches('[data-lamp]')) {
    const box = e.target.closest('.mglamps');
    state.lamps = [...box.querySelectorAll('[data-lamp]:checked')].map((i) => i.dataset.lamp);
    const sum = box.querySelector('[data-lampsum]'); if (sum) sum.textContent = lampSummary(state);
    return true;
  }
  if (e.type === 'change' && e.target.matches('[data-grp]')) {
    const k = e.target.dataset.grp;
    state.groups = e.target.checked ? [...new Set([...state.groups, k])] : state.groups.filter((x) => x !== k);
    return true;
  }
  return false;
}
export const fmtSec = (ms) => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
