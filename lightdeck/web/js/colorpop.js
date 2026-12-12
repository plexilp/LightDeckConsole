// LightDeck Console – Farbauswahl mit großer Palette, zuletzt benutzten Farben und eigenen Farben (Paletten).
// Neue Datei für LightDeck Console (Apache-2.0). Hängt sich an <input type="color" data-pop>: ein Tipp öffnet die Auswahl
// statt der kleinen Auswahl des Browsers; „Andere Farbe …“ öffnet weiterhin die des Browsers. Gewählt wird wie bei einer
// Eingabe (Ereignisse input und change), so funktioniert der übrige Code unverändert.

const RECENT_KEY = 'ldc.recentColors';
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return '#' + [f(0), f(8), f(4)].map((x) => hex2(x * 255)).join('');
}
/** 12 Farbtöne × 5 Helligkeiten, dazu Weißtöne (warm bis kalt) */
export const PRESETS = [
  ...[30, 45, 60, 75, 88].flatMap((l) => Array.from({ length: 12 }, (_, i) => hsl(i * 30, 100, l))),
  '#ffffff', '#fff4dc', '#ffe2b8', '#ffd9a8', '#ffb46b', '#ff9f40', '#dce8ff', '#c7dcff', '#ffbf00', '#7f00ff', '#ff00aa', '#00ffaa',
];
export const recentColors = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((c) => /^#[0-9a-f]{6}$/i.test(c)); } catch { return []; } };
export function rememberColor(c) {
  if (!/^#[0-9a-f]{6}$/i.test(c || '')) return;
  const list = [c.toLowerCase(), ...recentColors().filter((x) => x !== c.toLowerCase())].slice(0, 24);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

/**
 * @param {{api, esc, banner, root: HTMLElement, canSave?: () => boolean}} o  root: Bereich, in dem <input type=color data-pop> liegen
 */
export function mountColorPop({ api, esc, banner, root, canSave = () => true }) {
  const pop = document.createElement('div');
  pop.className = 'colorpop'; pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Farbe wählen');
  document.body.appendChild(pop);
  let target = null, pals = null;
  const loadPals = async () => {
    try { pals = (await api.call('palette.list')).filter((p) => p.type === 'Color' && /^#[0-9a-f]{6}$/i.test(p.values?.[0] || '')).map((p) => ({ id: p.id, name: p.name, color: p.values[0].toLowerCase() })); }
    catch { pals = []; }
  };
  const sw = (c, title = c) => `<button type="button" class="cpsw" data-c="${c}" style="--c:${c}" title="${esc(title)}" aria-label="${esc(title)}"></button>`;
  function render() {
    const cur = (target?.value || '#ffffff').toLowerCase(), rec = recentColors();
    pop.innerHTML = `<div class="cphead"><span class="cpcur" style="--c:${cur}"></span><b>${cur}</b><span class="grow"></span><button type="button" class="cpx" data-close aria-label="Schließen">✕</button></div>
      ${rec.length ? `<small class="muted">Zuletzt benutzt</small><div class="cpgrid">${rec.map((c) => sw(c)).join('')}</div>` : ''}
      <small class="muted">Eigene Farben (Paletten)</small><div class="cpgrid">${(pals || []).map((p) => sw(p.color, p.name)).join('') || '<span class="muted small">noch keine</span>'}
        ${canSave() ? `<button type="button" class="cpadd" data-save title="Aktuelle Farbe als Palette speichern">＋ In die Palette</button>` : ''}</div>
      <small class="muted">Farben</small><div class="cpgrid big">${PRESETS.map((c) => sw(c)).join('')}</div>
      <div class="cpfoot"><button type="button" data-native>🎨 Andere Farbe …</button></div>`;
    pop.querySelectorAll('.cpsw').forEach((b) => b.classList.toggle('on', b.dataset.c.toLowerCase() === cur));
  }
  function place() {
    const r = target.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
    pop.style.width = w + 'px';
    const h = pop.offsetHeight || 420;
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + 'px';
  }
  async function open(input) {
    // liegt das Farbfeld in einem offenen (modalen) Dialog, muss die Auswahl darin liegen – sonst ist sie nicht bedienbar
    const host = input.closest('dialog[open]') || document.body;
    if (pop.parentElement !== host) host.appendChild(pop);
    target = input; render(); pop.hidden = false; place();
    if (!pals) { await loadPals(); if (target === input && !pop.hidden) { render(); place(); } }
  }
  const close = () => { pop.hidden = true; target = null; };
  function choose(c) {
    if (!target) return;
    // inzwischen neu gezeichnet (z. B. Schnellzugriff aktualisiert): das neue Feld mit derselben ID nehmen
    if (!target.isConnected && target.id) target = document.getElementById(target.id) || target;
    target.value = c;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    rememberColor(c);
    close();
  }
  root.addEventListener('click', (e) => {
    const inp = e.target.closest?.('input[type=color][data-pop]'); if (!inp) return;
    if (inp.dataset.native) { delete inp.dataset.native; return; }   // „Andere Farbe …“: die Auswahl des Browsers
    e.preventDefault();   // statt der kleinen Auswahl des Browsers
    if (!pop.hidden && target === inp) close(); else open(inp);
  });
  // in der Browser-Auswahl gewählt: ebenfalls merken
  root.addEventListener('change', (e) => { if (e.target.matches?.('input[type=color][data-pop]')) rememberColor(e.target.value); });
  pop.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { choose(b.dataset.c); return; }
    if (b.hasAttribute('data-close')) { close(); return; }
    if (b.hasAttribute('data-native') && target) { const t = target; close(); try { t.showPicker(); } catch { t.dataset.native = '1'; t.click(); } return; }
    if (b.hasAttribute('data-save') && target) {
      const name = prompt('Name der Farbe (z. B. „Kirchenrot“):', '');
      if (!name) return;
      try { await api.call('palette.create', { type: 'Color', name: name.trim().slice(0, 40), values: [target.value] }); await loadPals(); render(); banner(`„${name}“ in die Palette aufgenommen.`); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
    }
  });
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== target) close(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { close(); e.stopPropagation(); } }, true);
  api.on?.('palette.list', () => { pals = null; });
  return { open, close, reload: () => { pals = null; } };
}
