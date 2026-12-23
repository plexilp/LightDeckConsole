// LightDeck Console – Versions-Feed („Neuigkeiten“) und neue Fassung erkennen.
// build.json (schreibt die CI) enthält die letzten Änderungen; nach einem Update zeigt die Seite einmal, was neu ist.
// Läuft auf dem Gerät eine neue Fassung (system.info.build anders als beim Laden), lädt die Seite selbst neu –
// sonst liefe nach einem Update die alte Oberfläche weiter (offener Tab, Handy holt Tab aus dem Speicher).
// Neue Datei für LightDeck Console (Apache-2.0).
import { t, locale } from './i18n.js';

const SEEN = 'ldc.news.seen';
const when = (d) => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };

/** Titel einer Änderung: Kopf (bis zum ersten „:“ bzw. „;“) fett, Rest normal */
export function splitTitle(title) {
  const s = String(title || '');
  const m = s.match(/^(.{6,90}?)([:;]| – )\s*(.*)$/);
  return m ? [m[1], m[3]] : [s, ''];
}

/**
 * @param {{api, $, esc, banner}} ctx
 * @param {{ busy: () => string }} opts  busy(): Grund, warum jetzt nicht neu geladen werden soll ('' = darf)
 */
export function mountNews(ctx, opts) {
  const { api, esc, banner } = ctx;
  let info = null, loadedBuild = null;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgNews'; dlg.className = 'wide';
  document.body.append(dlg);

  async function loadInfo() {
    try { const r = await fetch('build.json', { cache: 'no-store' }); info = r.ok ? await r.json() : null; } catch { info = null; }
    return info;
  }
  const item = (c) => { const [h, rest] = splitTitle(c.title); return `<li><small class="muted">${esc(when(c.date))}</small><b>${esc(h)}</b>${rest ? `<span>${esc(rest)}</span>` : ''}</li>`; };
  function show(title, list, note = '') {
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${note}
      ${list.length ? `<ol class="newslist">${list.map(item).join('')}</ol>` : `<p class="muted">${t('Für diese Fassung gibt es keine Liste der Änderungen (selbst gebaut).')}</p>`}
      <div class="row"><span class="grow"></span><button value="ok" class="primary">${t('Schließen')}</button></div></form>`;
    if (!dlg.open) dlg.showModal();
  }
  async function open() {
    await loadInfo();
    show(t('Neuigkeiten'), info?.changes || [], info?.date ? `<p class="muted small">${t('Diese Fassung: {date} · {commit}', { date: esc(when(info.date)), commit: esc(String(info.commit || '').slice(0, 7)) })}</p>` : '');
  }
  // nach einem Update einmal zeigen, was seit dem letzten Besuch dazugekommen ist
  async function afterLoad() {
    await loadInfo();
    if (!info?.commit) return;
    const seen = localStorage.getItem(SEEN);
    localStorage.setItem(SEEN, info.commit);
    if (!seen || seen === info.commit) return;
    const list = [];
    for (const c of info.changes || []) { if (c.commit === seen) break; list.push(c); }
    if (list.length) show(t('Neu in dieser Fassung'), list.slice(0, 20));
  }

  // neue Fassung auf dem Gerät? Dann neu laden (oder Hinweis, wenn gerade etwas offen ist)
  let reloadAsked = false;
  async function checkBuild() {
    try {
      const b = (await api.call('system.info')).build || '';
      if (loadedBuild === null) { loadedBuild = b; return; }
      if (!b || b === loadedBuild || reloadAsked) return;
      const why = opts.busy();
      // neu laden mit ?v=<Fassung>: umgeht auch Zwischenspeicher unterwegs (Proxy) für die Startseite
      const go = () => { const u = new URL(location.href); u.searchParams.set('v', b.slice(0, 7)); window.ldcReloading = true; location.replace(u.toString()); };
      if (!why) {
        banner(t('Neue Fassung von LightDeck – die Seite lädt neu …'));
        setTimeout(go, 1200);
      } else {
        reloadAsked = true;
        banner(t('Neue Fassung von LightDeck installiert – bitte neu laden, sobald es passt ({why}).', { why }));
        const bn = document.querySelector('#banner');
        const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'newsReload'; btn.textContent = t('↻ Jetzt neu laden');
        btn.addEventListener('click', go);
        bn?.append(' ', btn);
      }
    } catch { /* getrennt – beim Wiederverbinden erneut */ }
  }
  api.on('open', checkBuild);
  if (api.connected) checkBuild();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && api.connected) checkBuild(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted && api.connected) checkBuild(); });   // aus dem Zwischenspeicher des Browsers zurück

  return { open, afterLoad, checkBuild };
}
