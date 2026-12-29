// LightDeck Console – „🕘 Verlauf“: wer hat wann was geändert (Filter Bereich, Gerät, Zeit, Suche) und „Auf Stand von … zurück“
// (Projekt-Versionen mit Unterschieden, Zurücksetzen nur Admin). Neue Datei für LightDeck Console (Apache-2.0).
// Server: lightdeck/server/ldcapi_history.cpp + ldchistory.cpp (history.list, project.version.diff), project.version.restore (ldcapi.cpp).
import { t, tn, tServer, locale } from './i18n.js';
import { uiConfirm } from './uidialog.js';
import { uiSelect } from './uiselect.js';

/** Bereiche: Einzahl, Mehrzahl, Bereichsfarbe */
const AREAS = () => ({
  scene: [t('Szene'), (n) => t('{n} Szenen', { n }), 'scene'], cue: [t('Ablauf'), (n) => t('{n} Abläufe', { n }), 'cue'], sequence: [t('Sequenz'), (n) => t('{n} Sequenzen', { n }), 'cue'],
  efx: [t('Bewegung'), (n) => t('{n} Bewegungen', { n }), 'fx'], matrix: [t('RGB-Muster'), (n) => t('{n} RGB-Muster', { n }), 'fx'], collection: [t('Kollektion'), (n) => t('{n} Kollektionen', { n }), 'cue'],
  show: [t('Show'), (n) => t('{n} Shows', { n }), 'show'], script: [t('Skript'), (n) => t('{n} Skripte', { n }), 'sys'], media: [t('Audio/Video'), (n) => t('{n} Audio/Video', { n }), 'show'],
  function: [t('Funktion'), (n) => t('{n} Funktionen', { n }), 'scene'], fixture: [t('Lampe'), (n) => t('{n} Lampen', { n }), 'room'], group: [t('Gruppe'), (n) => t('{n} Gruppen', { n }), 'room'],
  chgroup: [t('Kanalgruppe'), (n) => t('{n} Kanalgruppen', { n }), 'room'], palette: [t('Palette'), (n) => t('{n} Paletten', { n }), 'scene'], song: [t('Lied'), (n) => t('{n} Lieder', { n }), 'song'],
  layout: [t('Layout'), (n) => t('{n} Layouts', { n }), 'play'], plan: [t('Plan'), (n) => t('{n} Pläne', { n }), 'cue'], room: [t('Raum'), (n) => t('{n} Räume', { n }), 'room'],
  project: [t('Projekt'), (n) => t('{n} Projekte', { n }), 'sys'], settings: [t('Einstellung'), (n) => t('{n} Einstellungen', { n }), 'sys'], outputs: [t('Ausgänge'), (n) => t('{n} Ausgänge', { n }), 'sys'],
  library: [t('Bibliothek'), (n) => t('{n} Bibliothek', { n }), 'sys'], remote: [t('Fernbedienung'), (n) => t('{n} Fernbedienungen', { n }), 'sys'], access: [t('Zugang'), (n) => t('{n} Zugänge', { n }), 'sys'],
  smarthome: [t('Smart Home'), (n) => t('{n} Smart Home', { n }), 'sys'], emergency: [t('Notfall-Look'), (n) => t('{n} Notfall-Looks', { n }), 'sys'],
});
const ACTS = () => ({
  created: t('angelegt'), changed: t('geändert'), renamed: t('umbenannt'), duplicated: t('dupliziert'), deleted: t('gelöscht'), added: t('hinzugefügt'),
  replaced: t('Typ ersetzt'), pooled: t('in den Vorrat gelegt'), saved: t('gespeichert'), opened: t('geöffnet'), new: t('neu begonnen'),
  imported: t('geladen'), merged: t('Teile übernommen'), undo: t('rückgängig gemacht'), redo: t('wiederhergestellt'), restored: t('auf alten Stand zurückgesetzt'),
});
const TIMES = () => [['today', t('Heute')], ['7', t('7 Tage')], ['30', t('30 Tage')], ['', t('Alles')]];

/** ein Eintrag als Satz, z. B. „Szene „Advent“ geändert“, „3 Lampen dupliziert“ */
export function describe(e) {
  const a = AREAS()[e.area] || [e.area, (n) => `${n} ${e.area}`, 'sys'], act = ACTS()[e.act] || e.act;
  const nm = (s) => `„${s}“`;
  if (e.n > 1 && (!e.name || e.act === 'duplicated' || e.act === 'added' || e.act === 'pooled' || e.act === 'merged'))
    return `${a[1](e.n)} ${act}` + (e.act === 'merged' && e.to ? ` (${nm(e.to)})` : '');
  if (e.act === 'renamed' && e.to) return t('{what} {from} → {to} umbenannt', { what: a[0], from: nm(e.name), to: nm(e.to) });
  if (e.act === 'duplicated' && e.to) return t('{what} {from} dupliziert → {to}', { what: a[0], from: nm(e.name), to: nm(e.to) });
  if (e.area === 'project' && e.act === 'merged') return t('Teile übernommen{from}', { from: e.to ? ` (${nm(e.to)})` : '' }) + (e.n ? ` · ${tn(e.n, '1 neu', '{n} neu')}` : '');
  if (e.area === 'settings' && e.name) return `${a[0]} ${act} (${e.name})`;
  return [a[0], e.name ? nm(e.name) : '', act].filter(Boolean).join(' ') + (e.act === 'restored' && e.to ? ` (${e.to})` : '');
}

/** @param {{api, esc, banner, canSetup, askLogin}} ctx */
export function mountHistory(ctx) {
  const { api, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgHistory'; dlg.className = 'wide histdlg'; dlg.dataset.ac = 'sys';
  document.body.append(dlg);
  let filter = { area: '', device: '', time: '7', q: '' }, data = null, versions = [], project = '', diffs = {};
  const fmtTime = (iso) => new Date(iso).toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const since = () => {
    if (filter.time === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
    return filter.time ? Date.now() - Number(filter.time) * 86400000 : 0;
  };

  function entryHtml(e) {
    const a = AREAS()[e.area];
    const who = [e.user || t('ohne Anmeldung'), e.role !== e.user ? e.role : '', e.device].filter(Boolean).join(' · ');
    return `<li data-ac="${a?.[2] || 'sys'}"><span class="histtime">${esc(fmtTime(e.time))}</span>
      <span class="histtext"><b>${esc(describe(e))}</b>${e.count > 1 ? ` <small class="muted">${esc(t('×{n}', { n: e.count }))}</small>` : ''}
      <small class="muted">${esc(who)}</small></span></li>`;
  }
  function diffHtml(v) {
    const d = diffs[v.version];
    if (!d) return '';
    if (d.error) return `<p class="small bad">${esc(d.error)}</p>`;
    const part = (label, x) => {
      const bits = [x.back ? t('{n} kommen zurück', { n: x.back }) : '', x.lost ? t('{n} fallen weg', { n: x.lost }) : '', x.changed ? t('{n} anders', { n: x.changed }) : ''].filter(Boolean);
      const names = [...(x.backNames || []).map((n) => '+ ' + n), ...(x.lostNames || []).map((n) => '− ' + n), ...(x.changedNames || []).map((n) => '~ ' + n)].slice(0, 8);
      return `<li><b>${esc(label)}:</b> ${esc(bits.length ? bits.join(', ') : t('gleich'))}${names.length ? ` <small class="muted" translate="no">${esc(names.join(' · '))}</small>` : ''}</li>`;
    };
    return `<ul class="small histdiff">${part(t('Funktionen'), d.functions)}${part(t('Lampen'), d.fixtures)}${part(t('Lieder'), d.songs)}</ul>`;
  }
  function render() {
    const areas = data?.areas || [], devices = data?.devices || [];
    const A = AREAS();
    const admin = api.can?.('admin') ?? true;
    dlg.innerHTML = `<form method="dialog"><h2>🕘 ${esc(t('Verlauf'))} <small class="muted">${esc(project ? t('· {name}', { name: project }) : t('· noch nicht gespeichert'))}</small></h2>
      <p class="muted small">${esc(t('Wer hat wann was geändert – auf diesem Pult, von allen Geräten. Bedienen (Starten, Regler, Ablauf weiter) steht hier nicht.'))}</p>
      <div class="row wrap histfilter">
        <select data-hf="area" aria-label="${esc(t('Bereich'))}"><option value="">${esc(t('Alle Bereiche'))}</option>${areas.map((a) => `<option value="${esc(a)}" data-ac="${A[a]?.[2] || 'sys'}" ${a === filter.area ? 'selected' : ''}>${esc(A[a]?.[0] || a)}</option>`).join('')}</select>
        <select data-hf="device" aria-label="${esc(t('Gerät'))}"><option value="">${esc(t('Alle Geräte'))}</option>${devices.map((d) => `<option value="${esc(d)}" ${d === filter.device ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
        <select data-hf="time" aria-label="${esc(t('Zeitraum'))}">${TIMES().map(([v, l]) => `<option value="${v}" ${v === filter.time ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <input type="search" data-hq value="${esc(filter.q)}" placeholder="${esc(t('Suchen …'))}" aria-label="${esc(t('Verlauf durchsuchen'))}"></div>
      <ul class="histlist" data-hlist>${(data?.entries || []).map(entryHtml).join('') || `<li class="muted small">${esc(t('Keine Änderungen in diesem Zeitraum.'))}</li>`}</ul>
      ${data && data.total > data.entries.length ? `<p class="small muted">${esc(t('{n} von {total} Einträgen', { n: data.entries.length, total: data.total }))}</p>` : ''}
      <details class="histver" data-hver ${versions.length ? '' : 'hidden'}><summary><b>↶ ${esc(t('Auf Stand von … zurück'))}</b> <small class="muted">${esc(tn(versions.length, '1 Version', '{n} Versionen'))}</small></summary>
        <p class="small muted">${esc(t('Gespeicherte Stände dieses Projekts. Vor dem Zurücksetzen wird der jetzige Stand als Version aufgehoben.'))}</p>
        <ul class="pjlist">${versions.map((v) => `<li data-hv="${esc(v.version)}"><div class="pjrow"><b>${esc(new Date(v.time).toLocaleString(locale()))}</b>
          <small class="muted">${esc(v.kind === 'auto' ? t('Autosave') : t('von Hand'))}</small><span class="grow"></span>
          <button type="button" data-hdiff>${esc(t('Unterschiede'))}</button>${admin ? `<button type="button" class="danger" data-hrestore>${esc(t('↶ Zurück auf diesen Stand'))}</button>` : ''}</div>${diffHtml(v)}</li>`).join('')}</ul></details>
      <div class="row end wrap"><button type="button" data-hreload>⟳ ${esc(t('Aktualisieren'))}</button><span class="grow"></span><button value="ok">${esc(t('Schließen'))}</button></div></form>`;
    for (const sel of dlg.querySelectorAll('select[data-hf]')) uiSelect(sel, { title: sel.getAttribute('aria-label') });
  }
  async function load(keepVersions) {
    try {
      data = await api.call('history.list', { area: filter.area, device: filter.device, q: filter.q, since: since(), limit: 300 });
      project = data.project || '';
      if (!keepVersions) versions = project ? await api.call('project.versions.list', { name: project }).catch(() => []) : [];
    } catch (e) { banner(tServer(e.message), 'bad'); }
    const open = dlg.querySelector('[data-hver]')?.open;
    render();
    if (open) dlg.querySelector('[data-hver]').open = true;
  }
  let qTimer = 0;
  dlg.addEventListener('input', (e) => {
    if (!e.target.matches('[data-hq]')) return;
    filter.q = e.target.value; clearTimeout(qTimer);
    qTimer = setTimeout(async () => { const pos = e.target.selectionStart; await load(true); const q = dlg.querySelector('[data-hq]'); q.focus(); q.setSelectionRange(pos, pos); }, 300);
  });
  dlg.addEventListener('change', (e) => { const k = e.target.dataset.hf; if (k) { filter[k] = e.target.value; load(true); } });
  dlg.addEventListener('click', async (e) => {
    if (e.target.closest('[data-hreload]')) { load(false); return; }
    const li = e.target.closest('[data-hv]'); if (!li) return;
    const version = li.dataset.hv;
    if (e.target.closest('[data-hdiff]')) {
      try { diffs[version] = await api.call('project.version.diff', { name: project, version }); }
      catch (err) { diffs[version] = { error: tServer(err.message) }; }
      render(); dlg.querySelector('[data-hver]').open = true; return;
    }
    if (e.target.closest('[data-hrestore]')) {
      const v = versions.find((x) => x.version === version);
      let d = diffs[version];
      if (!d) { try { d = diffs[version] = await api.call('project.version.diff', { name: project, version }); } catch { d = null; } }
      const sum = d && !d.error ? '\n' + [t('Funktionen'), t('Lampen'), t('Lieder')].map((l, i) => { const x = [d.functions, d.fixtures, d.songs][i]; return `${l}: +${x.back} −${x.lost} ~${x.changed}`; }).join('\n') : '';
      if (!(await uiConfirm(t('Projekt „{name}“ auf den Stand vom {time} zurücksetzen?\nDer jetzige Stand wird vorher als Version aufgehoben.', { name: project, time: new Date(v.time).toLocaleString(locale()) }) + sum, { danger: true, ok: t('Zurücksetzen') }))) return;
      try {
        const r = await api.call('project.version.restore', { name: project, version, confirm: true });
        banner(t('Zurückgesetzt. Der vorige Stand ist als Version aufgehoben ({version}).', { version: r.savedAs }), '', 8000);
        diffs = {};
        setTimeout(() => load(false), 800);
      } catch (err) { banner(tServer(err.message), 'bad'); }
    }
  });

  async function open() {
    if (!ctx.canSetup()) { ctx.askLogin(); return; }
    diffs = {}; data = null; versions = [];
    render();
    if (!dlg.open) dlg.showModal();
    await load(false);
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-history]')) { e.preventDefault(); open(); } });
  return { open };
}
