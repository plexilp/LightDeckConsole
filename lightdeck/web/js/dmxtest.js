// LightDeck Console – Mischpult/Kanaltest (Einrichten): alle DMX-Adressen eines Universe als Regler (wie „Einfaches Mischpult“
// in QLC+), auch ohne Gerät dahinter. Zeigt, was QLC+ gerade ausgibt; gesetzte Werte lassen sich als Szene speichern.
// Neue Datei für LightDeck Console (Apache-2.0). API: engine.override.set/clear mit { universe, address, value }.
// Hat Vorrang vor Szenen, bis „Freigeben“ – zum Anschließen neuer Lampen und zur Fehlersuche.
import { t, tn, locale } from './i18n.js';
import { moreMenu, mi, infoTip } from './pagekit.js';
import { uiPrompt } from './uidialog.js';

const KEY = 'dmxtest';
const SIZES = [16, 32, 64, 128, 512];

/** @param {{api, $, esc, banner}} ctx */
export function mountDmxTest(ctx) {
  const { api, $, esc, banner } = ctx;
  const box = $('#setupDmx');
  box.innerHTML = `<div class="row pghead">
      <label>${t('Universe')} <select data-uni></select></label>
      <button type="button" data-page="-1" title="${t('Seite zurück')}">◀</button>
      <label>${t('ab Adresse')} <input type="number" data-start min="1" max="512" value="1" class="tiny"></label>
      <button type="button" data-page="1" title="${t('Seite weiter')}">▶</button>
      <label>${t('je Seite')} <select data-size>${SIZES.map((n) => `<option ${n === 32 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${infoTip(t('Setzt DMX-Adressen direkt – mit Vorrang vor Szenen, bis „Freigeben“. Gut zum Anschließen neuer Lampen\n      (Adresse hochziehen und schauen, welche Lampe reagiert) und zum schnellen Einleuchten. Graue Zahlen zeigen, was QLC+ gerade ausgibt.\n      Gesetzte Werte bleiben beim Blättern erhalten; beim Verlassen wird alles freigegeben.'), 'Mischpult')}
      <span class="grow"></span>
      <button type="button" data-scene title="${t('gesetzte Werte als neue Szene speichern')}">${t('Als Szene …')}</button>
      <button type="button" data-release class="primary">${t('Freigeben')}</button>
      ${moreMenu([mi('data-all="0"', '⤓', t('Seite 0'), t('alle Regler dieser Seite auf 0')), mi('data-all="255"', '⤒', t('Seite voll'), t('alle Regler dieser Seite voll'))], t('Weitere Aktionen'))}</div>
    <div class="dmxgrid" data-grid></div>`;
  const values = new Map();   // "u:addr" → Wert (gesetzt)
  let fixtures = [], universes = 1;

  const uni = () => Number(box.querySelector('[data-uni]').value) || 1;
  const size = () => Number(box.querySelector('[data-size]').value) || 32;
  const start = () => Math.max(1, Math.min(513 - size(), Number(box.querySelector('[data-start]').value) || 1));
  let out = null;   // aktuelle Ausgabe von QLC+ für das gewählte Universe
  const fxAt = (u, addr) => fixtures.find((x) => x.universe === u && addr >= x.address && addr < x.address + x.channels) || null;
  // Kanalnamen je Lampe (z. B. „Dimmer“, „Rot“) – einmal laden, dann merken
  const chNames = new Map();
  async function loadNames(list) {
    const need = list.filter((f) => !chNames.has(f.id));
    if (!need.length) return false;
    await Promise.all(need.map(async (f) => {
      chNames.set(f.id, []);
      const r = await api.call('fixture.channels.get', { id: f.id }).catch(() => null);
      if (r) chNames.set(f.id, r.channels.map((c) => c.name));
    }));
    return true;
  }
  // wie ein Mischpult: senkrechte Regler nebeneinander, je Lampe eine Gruppe mit Namen (kleine Lücke dazwischen),
  // freie Adressen ohne Lampe als eigene Gruppe
  function render() {
    const u = uni(), s = start();
    box.querySelector('[data-start]').value = s;
    const addrs = Array.from({ length: size() }, (_, i) => s + i).filter((a) => a <= 512);
    const groups = [];
    for (const a of addrs) {
      const f = fxAt(u, a), last = groups[groups.length - 1];
      if (last && last.fx === f) last.addrs.push(a); else groups.push({ fx: f, addrs: [a] });
    }
    box.querySelector('[data-grid]').innerHTML = groups.map((g) => `<div class="dgroup ${g.fx ? '' : 'free'}">
      <div class="dghead" title="${esc(g.fx ? t('{name} – Adresse {address}', { name: g.fx.name, address: g.fx.address }) : t('ohne Lampe'))}">${esc(g.fx ? g.fx.name : t('frei'))}</div>
      <div class="dstrips">${g.addrs.map((a) => {
        const v = values.get(`${u}:${a}`), o = out?.[a - 1] ?? 0;
        const ch = g.fx ? (chNames.get(g.fx.id)?.[a - g.fx.address] || t('Kanal {n}', { n: a - g.fx.address + 1 })) : '';
        return `<label class="strip ${v === undefined ? 'unset' : ''}" title="${ch ? t('Adresse {address} – {channel}', { address: a, channel: esc(ch) }) : t('Adresse {address}', { address: a })}">
          <span class="v">${v ?? o}</span><input type="range" class="vfader" min="0" max="255" value="${v ?? o}" data-addr="${a}" aria-label="${t('Adresse {address}', { address: a })}">
          <b>${a}</b><small>${esc(ch)}</small></label>`;
      }).join('')}</div></div>`).join('');
    // Kanalnamen nachladen und dann neu zeichnen (nicht während ein Regler gezogen wird)
    loadNames(groups.map((g) => g.fx).filter(Boolean)).then((changed) => { if (changed && !box.contains(document.activeElement)) render(); });
  }
  // Ausgabe von QLC+ nachführen (nur nicht gesetzte Regler, nicht während des Ziehens)
  let poll = null;
  async function refreshOut() {
    if (box.hidden) { clearInterval(poll); poll = null; return; }
    try { out = (await api.call('universe.values', { universe: uni() })).values; } catch { return; }
    for (const r of box.querySelectorAll('.strip.unset input[data-addr]')) {
      if (r === document.activeElement) continue;
      const o = out[r.dataset.addr - 1] ?? 0; r.value = o; r.closest(".strip").querySelector(".v").textContent = o;
    }
  }
  let timer = null, last = 0;
  function send() {
    clearTimeout(timer);
    const go = async () => {
      last = performance.now();
      const list = [...values].map(([k, value]) => { const [u, address] = k.split(':').map(Number); return { universe: u, address, value }; });
      try {
        if (list.length) await api.call('engine.override.set', { key: KEY, values: list });
        else await api.call('engine.override.clear', { key: KEY });
      } catch (e) { banner(e.message, 'bad'); }
    };
    if (performance.now() - last > 100) go(); else timer = setTimeout(go, 100);
  }
  async function load() {
    try {
      const [fx, info] = await Promise.all([api.call('fixture.list'), api.call('project.info')]);
      fixtures = fx; universes = Math.max(1, info.universes || 1);
      const sel = box.querySelector('[data-uni]'), cur = sel.value;
      /* ohne den Vorrat (ldcapi_pool.cpp: Universe ohne Ausgang für Lampen, die gerade nicht hängen) */
      sel.innerHTML = Array.from({ length: universes }, (_, i) => i + 1).filter((u) => u !== info.pool).map((u) => `<option value="${u}">${u}</option>`).join('');
      if (cur) sel.value = cur;
      await refreshOut().catch(() => {});
      render();
      clearInterval(poll); poll = setInterval(refreshOut, 500);
    } catch (e) { banner(e.message, 'bad'); }
  }

  // Touch (Handy/Tablet): Fader nur am Griff anfassen – sonst würde Wischen über das Pult die Werte verstellen.
  // Die Regler selbst sind auf Touch-Geräten für den Finger ausgeschaltet (CSS), hier die eigene Bedienung.
  let grab = null;
  const valueAt = (r, y) => { const b = r.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(1, (b.bottom - y) / b.height)) * 255); };
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const r = e.target.closest('.strip')?.querySelector('input.vfader'); if (!r) return;
    const b = r.getBoundingClientRect();
    const knobY = b.bottom - (Number(r.value) / 255) * b.height;
    if (Math.abs(e.clientY - knobY) > 30 || e.clientX < b.left - 14 || e.clientX > b.right + 14) return;   // nicht am Griff: scrollen
    grab = { r, dy: e.clientY - knobY };
    r.closest('.strip').classList.add('grabbed');
  });
  box.addEventListener('touchmove', (e) => {
    if (!grab || !e.cancelable) return;
    e.preventDefault();
    const touch = e.touches[0]; const v = valueAt(grab.r, touch.clientY - grab.dy);
    if (v !== Number(grab.r.value)) { grab.r.value = String(v); grab.r.dispatchEvent(new Event('input', { bubbles: true })); }
  }, { passive: false });
  const release = () => { if (grab) { grab.r.closest('.strip')?.classList.remove('grabbed'); grab.r.dispatchEvent(new Event('change', { bubbles: true })); grab = null; } };
  box.addEventListener('touchend', release); box.addEventListener('touchcancel', release);
  box.addEventListener('input', (e) => {
    const r = e.target.closest('input[data-addr]'); if (!r) return;
    values.set(`${uni()}:${r.dataset.addr}`, Number(r.value));
    r.closest('.strip').classList.remove('unset'); r.closest('.strip').querySelector('.v').textContent = r.value;
    send();
  });
  box.addEventListener('change', async (e) => {
    if (e.target.matches('[data-uni]')) { out = null; await refreshOut(); }
    if (e.target.matches('[data-uni], [data-start], [data-size]')) render();
  });
  box.addEventListener('click', (e) => {
    const el = e.target.closest?.('.ovfmenu button') || e.target;   /* ⋯-Eintrag: Klick auf Symbol/Text zählt */
    if (el.dataset.page) { box.querySelector('[data-start]').value = Math.max(1, Math.min(513 - size(), start() + Number(el.dataset.page) * size())); render(); }
    if (el.dataset.all !== undefined) {
      const u = uni(), s = start();
      for (let a = s; a < s + size() && a <= 512; a++) values.set(`${u}:${a}`, Number(el.dataset.all));
      render(); send();
    }
    if (el.hasAttribute('data-scene')) saveScene();
    if (el.hasAttribute('data-release')) { values.clear(); render(); send(); }
  });
  // gesetzte Werte als Szene: nur Adressen, hinter denen eine Lampe hängt (Szenen speichern Kanäle von Lampen)
  async function saveScene() {
    const list = [];
    for (const [k, value] of values) {
      const [u, a] = k.split(':').map(Number);
      const f = fixtures.find((x) => x.universe === u && a >= x.address && a < x.address + x.channels);
      if (f) list.push({ fixture: f.id, channel: a - f.address, value });
    }
    if (!list.length) { banner(t('Erst Regler bei Adressen mit Lampen setzen – nur die können in eine Szene.'), 'bad'); return; }
    const name = (await uiPrompt(tn(list.length, 'Neue Szene mit 1 Kanal – Name:', 'Neue Szene mit {n} Kanälen – Name:'),
      t('Mischpult {time}', { time: new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })));
    if (!name) return;
    try {
      const sc = await api.call('scene.create', { name: name.trim() });
      await api.call('scene.values.set', { id: sc.id, values: list });
      banner(list.length < values.size
        ? tn(values.size - list.length, 'Szene „{name}“ gespeichert (1 Adresse ohne Lampe weggelassen).', 'Szene „{name}“ gespeichert ({n} Adressen ohne Lampe weggelassen).', { name: sc.name })
        : t('Szene „{name}“ gespeichert.', { name: sc.name }));
      setTimeout(() => banner(''), 3000);
    } catch (e) { banner(e.message, 'bad'); }
  }
  return {
    show: load,
    /** beim Verlassen nichts übersteuert lassen */
    hide() { if (values.size) { values.clear(); send(); } },
  };
}
