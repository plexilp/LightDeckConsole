// LightDeck Console – Zeitpläne (Einrichten): zu festen Zeiten Funktionen starten/stoppen, Ablauf weiter, alles aus, Blackout.
// Neue Datei für LightDeck Console (Apache-2.0). Gespeichert im Projekt (project.extra "schedules"), ausgeführt vom Server.
// API: project.extra.get/set, function.list, system.time; Ereignis schedule.fired.
import { t } from './i18n.js';
import { fnOptions as fnSelectOptions } from './fnselect.js';
import { pageHead, emptyCard, infoTip } from './pagekit.js';
import { uiConfirm } from './uidialog.js';

const DAYS = [t('Mo'), t('Di'), t('Mi'), t('Do'), t('Fr'), t('Sa'), t('So')];
const ACTIONS = { start: t('starten'), stop: t('stoppen'), cue: t('Ablauf: weiter'), stopAll: t('alles aus'), blackoutOn: t('Blackout an'), blackoutOff: t('Blackout aus') };
const needsFunction = (a) => a === 'start' || a === 'stop' || a === 'cue';
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** lesbare Zusammenfassung, z. B. „So 09:30 – „Einlass“ starten“ */
export function scheduleText(s, fnName = (id) => '#' + id) {
  const days = !s.days?.length ? t('täglich') : s.days.length === 5 && [1, 2, 3, 4, 5].every((d) => s.days.includes(d)) ? t('Mo–Fr') : s.days.slice().sort().map((d) => DAYS[d - 1]).join(', ');
  const action = ACTIONS[s.action] || s.action;
  return needsFunction(s.action) ? t('{days} {time} – „{name}“ {action}', { days, time: s.time, name: fnName(s.function), action })
    : t('{days} {time} – {action}', { days, time: s.time, action });
}

/** @param {{api, $, esc, banner}} ctx */
export function mountSchedules(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupSched');
  box.innerHTML = `${pageHead({ primary: `<button class="primary" data-new>${t('＋ Neuer Zeitplan')}</button>`,
      tip: t('Das Gerät führt die Zeitpläne selbst aus – auch wenn kein Browser offen ist. Sie gehören zum Projekt (bitte speichern).'), topic: 'Zeitpläne',
      info: '<span class="muted small" data-clock></span>' })}
    <div data-emptybox></div>
    <table class="fxtable sched"><thead><tr><th>${t('An')}</th><th>${t('Name')}</th><th>${t('Tage')}</th><th>${t('Uhrzeit')}</th><th>${t('Aktion')}</th><th>${t('Funktion')}</th><th></th></tr></thead><tbody data-rows></tbody></table>`;
  const rows = box.querySelector('[data-rows]');
  let list = [], fns = [];

  async function load() {
    try {
      const [extra, f, tm] = await Promise.all([api.call('project.extra.get', { key: 'schedules' }), api.call('function.list'), api.call('system.time').catch(() => null)]);
      list = Array.isArray(extra.value) ? extra.value : [];
      fns = f;
      render();
      if (tm) {
        // Gerät und Browser in derselben Zeitzone: Abweichung der Uhren zeigen (Pi ohne Netz hat evtl. eine falsche Uhr)
        const sameZone = new Date().getTimezoneOffset() === -tm.utcOffset / 60;
        const diffMin = Math.abs(new Date(tm.local).getTime() - Date.now()) / 60000;
        const clock = `${DAYS[tm.weekday - 1]} ${esc(tm.local.slice(11, 16))}`;
        box.querySelector('[data-clock]').innerHTML = (tm.timeZone ? t('Uhr des Geräts: {clock} ({zone})', { clock, zone: esc(tm.timeZone) }) : t('Uhr des Geräts: {clock}', { clock }))
          + (sameZone && diffMin > 3 ? ` <b class="bad">${t('– weicht von der Uhr dieses Browsers ab!')}</b>` : '');
      }
    } catch (e) { banner(e.message, 'bad'); }
  }
  function fnOptions(s) {
    const pick = s.action === 'cue' ? fns.filter((f) => f.type === 'Chaser' || f.type === 'Sequence') : fns;
    return fnSelectOptions(pick, { selected: s.function, empty: '–' });
  }
  function render() {
    rows.innerHTML = list.map((s, i) => `<tr data-i="${i}" class="${s.enabled === false ? 'off' : ''}">
      <td><input type="checkbox" data-k="enabled" ${s.enabled === false ? '' : 'checked'} aria-label="${t('aktiv')}"></td>
      <td><input data-k="name" value="${esc(s.name || '')}" maxlength="40" aria-label="${t('Name')}"></td>
      <td class="days">${DAYS.map((d, j) => `<button type="button" data-day="${j + 1}" class="${s.days?.includes(j + 1) ? 'on' : ''}">${d}</button>`).join('')}</td>
      <td><input type="time" data-k="time" value="${esc(s.time || '09:00')}" aria-label="${t('Uhrzeit')}"></td>
      <td><select data-k="action">${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}" ${k === s.action ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td>${needsFunction(s.action) ? `<select data-k="function" aria-label="${t('Funktion')}">${fnOptions(s)}</select>` : ''}</td>
      <td><button type="button" data-del title="${t('Zeitplan löschen')}">✕</button></td></tr>`).join('')
      || '';
    rows.closest('table').hidden = !list.length;
    box.querySelector('[data-emptybox]').innerHTML = list.length ? '' : emptyCard({ icon: '⏰', title: t('Noch keine Zeitpläne'),
      text: t('Noch keine Zeitpläne. Beispiel: sonntags 09:30 „Einlass“ starten, 12:00 alles aus.') + ' ' + t('Das Gerät führt die Zeitpläne selbst aus – auch wenn kein Browser offen ist. Sie gehören zum Projekt (bitte speichern).'),
      actions: [{ attrs: 'data-proxy="#setupSched [data-new]"', label: '＋ ' + t('Ersten Zeitplan anlegen'), primary: true }, { attrs: 'data-example', label: '📄 ' + t('Beispiel laden') }], topic: 'Zeitpläne' });
  }
  // eigene Speicherungen: währenddessen und kurz danach keine Ereignisse übernehmen (sonst überschreibt ein älterer Stand neue Eingaben)
  let saving = 0, lastSave = 0;
  async function save() {
    saving++;
    try { await api.call('project.extra.set', { key: 'schedules', value: JSON.parse(JSON.stringify(list)) }); } catch (e) { banner(e.message, 'bad'); load(); }
    finally { saving--; lastSave = Date.now(); }
  }

  box.addEventListener('click', async (e) => {
    if (e.target.closest('[data-example]')) {   /* Beispiel: sonntags 09:30 erste Szene an, 12:00 alles aus */
      const first = fns.find((f) => f.type === 'Scene');
      list.push({ id: newId(), name: t('Einlass'), enabled: true, days: [7], time: '09:30', action: 'start', function: first ? first.id : null },
        { id: newId(), name: t('Ende'), enabled: true, days: [7], time: '12:00', action: 'stopAll', function: null });
      render(); save(); return;
    }
    if (e.target.closest('[data-new]')) {
      const first = fns.find((f) => f.type === 'Scene');
      list.push({ id: newId(), name: t('Neuer Zeitplan'), enabled: true, days: [7], time: '09:30', action: 'start', function: first ? first.id : null });
      render(); save(); return;
    }
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const s = list[Number(tr.dataset.i)];
    const day = e.target.closest('button[data-day]');
    if (day) {
      const d = Number(day.dataset.day);
      s.days = s.days?.includes(d) ? s.days.filter((x) => x !== d) : [...(s.days || []), d].sort();
      render(); save(); return;
    }
    if (e.target.closest('button[data-del]')) {
      if (!(await uiConfirm(t('Zeitplan „{name}“ löschen?', { name: s.name }), { danger: true, ok: t('Löschen') }))) return;
      const at = list.indexOf(s); if (at < 0) return;   /* inzwischen neu geladen */
      list.splice(at, 1); render(); save();
    }
  });
  box.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const s = list[Number(tr.dataset.i)], k = e.target.dataset.k; if (!k) return;
    if (k === 'enabled') s.enabled = e.target.checked;
    else if (k === 'function') s.function = e.target.value === '' ? null : Number(e.target.value);
    else s[k] = e.target.value;
    if (k === 'action' && needsFunction(s.action) && s.action === 'cue' && !fns.some((f) => f.id === s.function && (f.type === 'Chaser' || f.type === 'Sequence'))) s.function = null;
    render(); save();
  });
  // von anderen Geräten geändert (die eigene Änderung kommt ebenfalls als Ereignis – dann nicht neu zeichnen)
  api.on('project.extra', async (d) => {
    if ((d?.key !== 'schedules' && d?.key !== null) || box.hidden || saving || Date.now() - lastSave < 1500) return;
    const r = await api.call('project.extra.get', { key: 'schedules' }).catch(() => null);
    if (r && JSON.stringify(r.value || []) !== JSON.stringify(list)) load();
  });
  api.on('schedule.fired', (d) => { banner(d.ok ? t('Zeitplan „{name}“ ausgeführt.', { name: d.name }) : t('Zeitplan „{name}“ ausgeführt – mit Fehler (siehe Protokoll).', { name: d.name }), d.ok ? '' : 'bad'); setTimeout(() => banner(''), 5000); });
  return { show: load };
}
