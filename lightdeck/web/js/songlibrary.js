// LightDeck Console – Einrichten › Lieder: Lieder-Bibliothek auf dem Gerät (für alle Projekte).
// Neue Datei für LightDeck Console (Apache-2.0). API: library.songs.list/get/put (Techniker), library.songs.rename/delete (Admin).
// Gespeichert wird im Format des Lied-Exports (.ldcsong mit Szenen, Effekten, Lampen – songtransfer.js). Einfügen läuft über den
// Dialog „Lied importieren“ (Lampen zuordnen oder neu anlegen, gleiche Titel), nur eben ohne Datei.
import { t, tn, tServer, locale } from './i18n.js';
import { buildSongFile } from './songtransfer.js';
import { uiConfirm, uiPrompt } from './uidialog.js';

/**
 * @param {{api, esc, banner}} ctx
 * @param {{ songImport: { openData: (data: object, name: string) => Promise<void> } }} host
 */
export function mountSongLibrary(ctx, host) {
  const { api, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgSongLib'; dlg.className = 'impdef pmerge sglib'; dlg.dataset.ac = 'song';
  dlg.innerHTML = `<h2>📚 ${t('Lieder-Bibliothek auf diesem Gerät')}</h2>
    <p class="muted small">${t('Lieder, die hier liegen, kannst du in jedes Projekt einfügen – mit ihren Szenen, Effekten und Lampen. Die Bibliothek gehört zum Gerät, nicht zum Projekt.')}</p>
    <div class="pmhead"><input type="search" data-q placeholder="${t('Lied suchen …')}" aria-label="${t('Lied suchen')}"><span class="muted small" data-count></span></div>
    <div class="sglibwrap"><ul class="sglist" data-list aria-label="${t('Lieder in der Bibliothek')}"></ul><div class="sgpv" data-pv aria-live="polite"></div></div>
    <div class="row end pmfoot"><span class="grow"></span>
      <button type="button" data-ren hidden>✎ ${t('Umbenennen')}</button><button type="button" class="danger" data-del hidden>🗑 ${t('Löschen')}</button>
      <button type="button" class="primary" data-ins disabled>⬇ ${t('Einfügen')}</button><button type="button" data-close>${t('Schließen')}</button></div>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  let items = [], cur = null, curData = null, seq = 0;
  const admin = () => api.can?.('admin') ?? true;
  const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }); };

  function renderList() {
    const q = $('[data-q]').value.trim().toLowerCase();
    const vis = items.filter((x) => !q || x.name.toLowerCase().includes(q));
    $('[data-list]').innerHTML = vis.map((x) => `<li><button type="button" data-file="${esc(x.file)}" class="${cur?.file === x.file ? 'on' : ''}">
        <b translate="no">🎵 ${esc(x.name)}</b><small class="muted">${esc(when(x.saved))}</small></button></li>`).join('')
      || `<li class="muted small">${items.length ? t('Nichts gefunden.') : t('Noch keine Lieder in der Bibliothek. Im Lied über ⋯ › „⬆ In die Bibliothek“ ablegen.')}</li>`;
    $('[data-count]').textContent = tn(items.length, '1 Lied', '{n} Lieder');
  }
  function renderPreview() {
    const box = $('[data-pv]');
    $('[data-ins]').disabled = !curData; $('[data-ren]').hidden = !cur || !admin(); $('[data-del]').hidden = !cur || !admin();
    if (!cur) { box.innerHTML = `<p class="muted small">${t('Ein Lied wählen, um seine Teile zu sehen.')}</p>`; return; }
    if (!curData) { box.innerHTML = `<p class="muted small">${t('Lädt …')}</p>`; return; }
    box.innerHTML = curData.songs.map((s) => {
      const parts = new Map((s.parts || []).map((p) => [p.id, p]));
      const order = (s.order || []).map((id) => parts.get(id)).filter(Boolean);
      return `<h3 translate="no">🎵 ${esc(s.title)}</h3>
        <ol class="sgparts">${(order.length ? order : s.parts || []).map((p) => `<li><span class="sgdot" style="background:${/^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#888'}"></span><span translate="no">${esc(p.name || p.kind || '')}</span></li>`).join('')}</ol>`;
    }).join('') + `<p class="muted small">${t('Gespeichert am {date}', { date: esc(when(cur.saved)) })}</p>`;
  }
  async function refresh() {
    try { items = (await api.call('library.songs.list')).songs; } catch (e) { banner(tServer(e.message), 'bad'); items = []; }
    if (cur && !items.some((x) => x.file === cur.file)) { cur = null; curData = null; }
    renderList(); renderPreview();
  }
  async function pick(file) {
    cur = items.find((x) => x.file === file) || null; curData = null;
    renderList(); renderPreview();
    if (!cur) return;
    const my = ++seq;
    try { const r = await api.call('library.songs.get', { file }); if (my === seq) curData = r.data; }
    catch (e) { if (my === seq) banner(tServer(e.message), 'bad'); }
    if (my === seq) renderPreview();
  }

  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.file) { pick(b.dataset.file); return; }
    try {
      if (b.matches('[data-ins]') && curData) { const name = cur.name; dlg.close(); await host.songImport.openData(curData, name); return; }
      if (b.matches('[data-ren]') && cur) {
        const name = await uiPrompt(t('Neuer Name in der Bibliothek:'), cur.name); if (!name?.trim() || name.trim() === cur.name) return;
        const r = await api.call('library.songs.rename', { file: cur.file, name: name.trim() });
        cur = { ...cur, file: r.file }; await refresh(); await pick(r.file); return;
      }
      if (b.matches('[data-del]') && cur) {
        if (!(await uiConfirm(t('„{name}“ aus der Bibliothek löschen? Projekte, in die das Lied schon eingefügt wurde, behalten es.', { name: cur.name }), { danger: true, ok: t('Löschen') }))) return;
        await api.call('library.songs.delete', { file: cur.file });
        cur = null; curData = null; await refresh();
      }
    } catch (err) { banner(tServer(err.message), 'bad'); }
  });
  $('[data-q]').addEventListener('input', renderList);

  return {
    async open() { cur = null; curData = null; $('[data-q]').value = ''; dlg.showModal(); $('[data-close]').focus(); await refresh(); },   /* Fokus nicht ins Suchfeld: am Handy ginge sonst die Tastatur auf */
    /** Lied mit Szenen, Effekten und Lampen in die Bibliothek legen (gleicher Name: neuer Name oder – Admin – überschreiben) */
    async store(song) {
      let name = song.title;
      const data = await buildSongFile(api, [song]);
      for (;;) {
        try {
          const r = await api.call('library.songs.put', { name, data });
          banner(t('„{name}“ liegt jetzt in der Bibliothek auf diesem Gerät.', { name: r.name })); setTimeout(() => banner(''), 3500);
          return r;
        } catch (e) {
          if (e.code !== 'exists') throw e;
          if (admin() && await uiConfirm(t('In der Bibliothek gibt es „{name}“ schon. Überschreiben?', { name }), { danger: true, ok: t('Überschreiben'), cancel: t('Anderer Name') })) {
            const r = await api.call('library.songs.put', { name, data, overwrite: true });
            banner(t('„{name}“ in der Bibliothek überschrieben.', { name: r.name })); setTimeout(() => banner(''), 3500);
            return r;
          }
          const next = await uiPrompt(t('In der Bibliothek gibt es „{name}“ schon. Unter welchem Namen ablegen?', { name }), `${name} (2)`);
          if (!next?.trim()) return null;
          name = next.trim();
        }
      }
    },
  };
}
