// LightDeck Console – Farbauswahl mit großer Palette, zuletzt benutzten Farben und eigenen Farben (Paletten).
// Neue Datei für LightDeck Console (Apache-2.0). Hängt sich an <input type="color" data-pop>: ein Tipp öffnet die Auswahl
// statt der Auswahl des Browsers/Geräts. Drei Reiter: Farben (Vorlagen, zuletzt benutzt, Paletten), Farbfeld (Farbton/Sättigung
// ziehen + Helligkeit) und Regler (Rot/Grün/Blau, Hex). Farbfeld und Regler wirken live: beim Ziehen kommen input-Ereignisse
// (gedrosselt), beim Loslassen change – wie bei einer Eingabe, so funktioniert der übrige Code unverändert.
// Unten: Farbe holen (Pipette, Kamera, Bild/Foto) – colorpick.js; deren Live-Vorschau geht über denselben Weg (live()).
import { t } from './i18n.js';
import { colorMix } from './colormix.js';
import { splitColor, lightHex } from './core/colorcore.js';
import { uiPrompt } from './uidialog.js';
import { pickRowHtml, mountColorPick } from './colorpick.js';

const RECENT_KEY = 'ldc.recentColors';
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const TAB_KEY = 'ldc.cpTab';
const toRgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map(hex2).join('');
function rgb2hsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
function hsv2hex(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return toHex(f(5) * 255, f(3) * 255, f(1) * 255);
}
/**
 * Bühnenfarben im Farbkreis, dazu vier Weißtöne. Ausgewählt nach Bildern der 3D-Ansicht (Kirche, alle Farb-Lampen): nur Farben,
 * die auf der Bühne klar verschieden aussehen – keine Pastell-/Weißlich-Stufen und keine dunklen Varianten (wirken wie dieselbe
 * Farbe mit weniger Helligkeit, dafür gibt es den Helligkeitsregler).
 */
const SWATCHES = [
  ['#ff0000', t('Rot')], ['#ff3000', t('Orangerot')], ['#ff6000', t('Orange')], ['#ff9000', t('Bernstein')], ['#ffbf00', t('Gold')],
  ['#ffff00', t('Gelb')], ['#a0ff00', t('Gelbgrün')], ['#00ff00', t('Grün')], ['#00ffb0', t('Türkis')], ['#00ffff', t('Cyan')],
  ['#00a0ff', t('Himmelblau')], ['#0040ff', t('Blau')], ['#2000ff', t('Kongoblau')], ['#6000ff', t('Violett')], ['#a000ff', t('Lila')],
  ['#ff00ff', t('Magenta')], ['#ff0080', t('Pink')],
  ['#ffb46b', t('Kerzenlicht')], ['#ffd9a8', t('Warmweiß')], ['#ffffff', t('Neutralweiß')], ['#dce8ff', t('Kaltweiß')],
];
export const PRESETS = SWATCHES.map(([c]) => c);
/**
 * Vorlagen mit den Zusatz-LEDs – nur, wenn die Lampen des Ziels den Kanal haben (data-chans). rgb = was Rot/Grün/Blau dazu
 * leuchten (data-extra-rgb), ex = Weiß/Amber/UV von Hand (data-extra-man). Angezeigt wird die Mischfarbe (lightHex wie colorOf).
 * amber: ob die Lampen auch Amber haben (Warmweiß dann mit Amber statt Rot/Grün).
 */
const specials = (amber) => [
  { k: 'w', need: 'w', label: 'W', name: t('Weiß (LED)'), rgb: '#000000', ex: { w: 255 } },
  { k: 'ww', need: 'w', label: 'WW', name: t('Warmweiß (LED)'), rgb: amber ? '#000000' : '#602000', ex: amber ? { w: 255, a: 90 } : { w: 255 } },
  { k: 'cw', need: 'w', label: 'KW', name: t('Kaltweiß (LED)'), rgb: '#00103c', ex: { w: 255 } },
  { k: 'a', need: 'a', label: 'A', name: t('Amber (LED)'), rgb: '#000000', ex: { a: 255 } },
  { k: 'uv', need: 'uv', label: 'UV', name: t('UV'), rgb: '#200040', ex: { uv: 255 } },
  { k: 'uvb', need: 'uv', label: 'UV+B', name: t('UV + Blau'), rgb: '#0000ff', ex: { uv: 255 } },
];
const specialHex = (sp) => { const [r, g, b] = toRgb(sp.rgb); return lightHex(r, g, b, sp.ex.w || 0, sp.ex.a || 0); };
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
  pop.className = 'colorpop'; pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', t('Farbe wählen'));
  document.body.appendChild(pop);
  let target = null, pals = null;
  const loadPals = async () => {
    try { pals = (await api.call('palette.list')).filter((p) => p.type === 'Color' && /^#[0-9a-f]{6}$/i.test(p.values?.[0] || '')).map((p) => ({ id: p.id, name: p.name, color: p.values[0].toLowerCase() })); }
    catch { pals = []; }
  };
  const sw = (c, title = c) => `<button type="button" class="cpsw" data-c="${c}" style="--c:${c}" title="${esc(title)}" aria-label="${esc(title)}"></button>`;
  /** Vorlagen mit Zusatz-LEDs, die zum Ziel passen (nicht bei Paletten – data-noauto –, dort gelten die eigenen Regler) */
  const specialList = () => {
    if (!target?.hasAttribute('data-chans') || target.hasAttribute('data-noauto')) return [];
    const ch = chans();
    return specials(ch.includes('a')).filter((sp) => ch.includes(sp.need));
  };
  let tab = ['farben', 'feld', 'regler'].includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'farben';
  // Kanäle des Ziels (data-chans="r,g,b,w,a,uv", sonst nur RGB, z. B. Wand- oder Kachelfarbe – dann auch ohne Hinweis auf Lampen-Kanäle) – nur die zeigen, die die Lampe hat. Weiß/Amber/UV stehen
  // in data-extra="w:0,a:0,uv:0"; sobald man einen hier ändert, steht er in data-extra-man (Liste „w,uv“, „1“ = alle) und gilt
  // statt der Automatik. Automatik (Projekt-Option „Weiß und Amber automatisch mitmischen“, colormix.js): Weiß/Amber zeigen den
  // Wert, den colorValues aus der Farbe rechnet (splitColor), grau mit „automatisch“; „↺ automatisch“ nimmt die Hand-Werte zurück.
  // data-noauto: Ziel ohne Automatik (z. B. Paletten – dort gelten nur die gespeicherten Werte).
  const EXT = [['w', t('Weiß')], ['a', 'Amber'], ['uv', 'UV']];
  const chans = () => (target?.dataset.chans || 'r,g,b').split(',');
  const extra = () => Object.fromEntries((target?.dataset.extra || '').split(',').filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k, Number(v) || 0]; }));
  const manKeys = () => { const m = target?.dataset.extraMan || ''; return m === '1' ? EXT.map(([k]) => k) : m.split(',').filter(Boolean); };
  const autoOn = () => !!target && colorMix().auto && !target.hasAttribute('data-noauto') && chans().includes('r') && (chans().includes('w') || chans().includes('a'));
  const isAuto = (k) => (k === 'w' || k === 'a') && autoOn() && chans().includes(k) && !manKeys().includes(k);
  const autoVals = () => {
    const man = manKeys(), sp = splitColor(toRgb(target?.value || '#ffffff'), chans().includes('w') && !man.includes('w'), chans().includes('a') && !man.includes('a'));
    return { w: Math.round(sp.w), a: Math.round(sp.a) };
  };
  const extVal = (k) => (isAuto(k) ? autoVals()[k] : extra()[k] ?? 0);
  const extSlider = (k, label, v) => `<label class="cpsl ext${isAuto(k) ? ' auto' : ''}" data-extrow="${k}"><span>${label}<small class="cpauto">${t('automatisch')}</small></span><input type="range" min="0" max="255" value="${v}" data-ext="${k}" aria-label="${label}"><input type="number" min="0" max="255" value="${v}" data-extn="${k}" aria-label="${t('{label} als Zahl', { label })}"></label>`;
  const autoRow = () => {
    if (!autoOn()) return '';
    const man = EXT.filter(([k]) => (k === 'w' || k === 'a') && chans().includes(k) && manKeys().includes(k));
    return man.length ? `<div class="cpautorow"><span class="small muted">${t('Von Hand gestellt.')}</span><button type="button" class="cpreauto" data-reauto>↺ ${t('automatisch')}</button></div>`
      : `<p class="small muted cphint">${t('Weiß und Amber mischt LightDeck aus der Farbe automatisch dazu – Regler ziehen stellt sie von Hand.')}</p>`;
  };
  let hsv = [0, 1, 1];   // Farbfeld: Farbton, Sättigung, Helligkeit (bleibt beim Ziehen erhalten, auch bei Schwarz/Weiß)
  function render() {
    const cur = (target?.value || '#ffffff').toLowerCase(), rec = recentColors();
    const [r, g, b] = toRgb(cur);
    const tabs = [['farben', t('Farben')], ['feld', t('Farbfeld')], ['regler', t('Regler')]];
    const slider = (k, label, v) => `<label class="cpsl"><span>${label}</span><input type="range" min="0" max="255" value="${v}" data-rgb="${k}" aria-label="${label}"><input type="number" min="0" max="255" value="${v}" data-rgbn="${k}" aria-label="${t('{label} als Zahl', { label })}"></label>`;
    pop.innerHTML = `<div class="cphead"><span class="cpcur" style="--c:${cur}"></span><input class="cphex" value="${cur}" maxlength="7" spellcheck="false" aria-label="${t('Farbe als Hex-Wert')}"><span class="grow"></span><button type="button" class="cpx" data-close aria-label="${t('Schließen')}">✕</button></div>
      <div class="cptabs" role="tablist">${tabs.map(([k, lbl]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}">${lbl}</button>`).join('')}</div>
      ${tab === 'feld' ? `<div class="cpfield" data-field aria-label="${t('Farbton (waagerecht) und Sättigung (senkrecht) – ziehen')}"><span class="cpmark"></span></div>
        <label class="cpsl"><span>${t('Helligkeit')}</span><input type="range" min="0" max="100" value="${Math.round(hsv[2] * 100)}" data-v aria-label="${t('Helligkeit der Farbe')}"><b class="cpv">${Math.round(hsv[2] * 100)} %</b></label>
        <p class="small muted cphint">${t('Ziehen ändert die Farbe sofort – zum Feinjustieren langsam ziehen.')}</p>`
      : tab === 'regler' ? `<div class="cpsliders">${chans().includes('r') ? slider(0, t('Rot'), r) : ''}${chans().includes('g') ? slider(1, t('Grün'), g) : ''}${chans().includes('b') ? slider(2, t('Blau'), b) : ''}
          ${EXT.filter(([k]) => chans().includes(k)).map(([k, lbl]) => extSlider(k, lbl, extVal(k))).join('')}</div>${autoRow()}
        ${EXT.some(([k]) => chans().includes(k)) || !target?.hasAttribute('data-chans') ? '' : `<p class="small muted cphint">${t('Weiß, Amber, UV usw. einer Lampe: in der Szene unter „Kanäle“.')}</p>`}`
      : `${rec.length ? `<small class="muted">${t('Zuletzt benutzt')}</small><div class="cpgrid">${rec.map((c) => sw(c)).join('')}</div>` : ''}
      <small class="muted">${t('Eigene Farben (Paletten)')}</small><div class="cpgrid">${(pals || []).map((p) => sw(p.color, p.name)).join('') || `<span class="muted small">${t('noch keine')}</span>`}
        ${canSave() ? `<button type="button" class="cpadd" data-save title="${t('Aktuelle Farbe als Palette speichern')}">${t('＋ In die Palette')}</button>` : ''}</div>
      <small class="muted">${t('Farben')}</small><div class="cpgrid big">${SWATCHES.map(([c, n]) => sw(c, n)).join('')}</div>
      ${specialList().length ? `<small class="muted">${t('Mit den Zusatz-LEDs der Lampen')}</small><div class="cpgrid big cpspecial">${specialList().map((sp) => {
        const c = specialHex(sp);
        return `<button type="button" class="cpsw sp" data-special="${sp.k}" style="--c:${c}" title="${esc(sp.name)}" aria-label="${esc(sp.name)}"><span>${sp.label}</span></button>`;
      }).join('')}</div>` : ''}`}
      ${pickRowHtml()}`;
    pop.querySelectorAll('.cpsw').forEach((b) => b.classList.toggle('on', b.dataset.special ? b.dataset.special === target?.dataset.special : !target?.dataset.special && b.dataset.c.toLowerCase() === cur));
    syncFine();
  }
  /** Anzeige von Farbfeld/Reglern an die aktuelle Farbe anpassen (ohne neu zu zeichnen) */
  function syncFine(from) {
    const cur = (target?.value || '#ffffff').toLowerCase(), rgb = toRgb(cur);
    pop.querySelector('.cpcur')?.style.setProperty('--c', cur);
    const hx = pop.querySelector('.cphex'); if (hx && from !== 'hex') hx.value = cur;
    const fld = pop.querySelector('[data-field]');
    if (fld) {
      const m = fld.querySelector('.cpmark');
      m.style.left = (hsv[0] / 360 * 100) + '%'; m.style.top = ((1 - hsv[1]) * 100) + '%'; m.style.setProperty('--c', hsv2hex(hsv[0], hsv[1], 1));
      fld.style.setProperty('--v', hsv[2]);
      const v = pop.querySelector('[data-v]'); if (v && from !== 'v') v.value = Math.round(hsv[2] * 100);
      const vb = pop.querySelector('.cpv'); if (vb) vb.textContent = Math.round(hsv[2] * 100) + ' %';
      v?.style.setProperty('--c', hsv2hex(hsv[0], hsv[1], 1));
    }
    pop.querySelectorAll('[data-rgb]').forEach((el) => {
      const k = Number(el.dataset.rgb);
      if (from !== 'rgb') el.value = rgb[k];
      const lo = rgb.slice(), hi = rgb.slice(); lo[k] = 0; hi[k] = 255;
      el.style.setProperty('--lo', toHex(...lo)); el.style.setProperty('--hi', toHex(...hi));
    });
    pop.querySelectorAll('[data-rgbn]').forEach((el) => { if (document.activeElement !== el) el.value = rgb[Number(el.dataset.rgbn)]; });
    if (target && autoOn()) {   // automatische Weiß/Amber-Werte zur Farbe mitführen
      const av = autoVals();
      pop.querySelectorAll('[data-extrow]').forEach((row) => {
        const k = row.dataset.extrow, on = isAuto(k);
        row.classList.toggle('auto', on);
        if (on) row.querySelectorAll('input').forEach((el) => { if (document.activeElement !== el) el.value = av[k]; });
      });
    }
  }
  // ---- live: Farbe setzen, input gedrosselt, change beim Loslassen
  let lastInput = 0, pendingInput = null, dirtyLive = false;
  /** Feld wiederfinden, wenn die Seite es inzwischen neu gezeichnet hat (z. B. nach change) */
  function locate() {
    if (!target || target.isConnected) return target;
    const sel = target.dataset.cpSel;
    return (target.id && document.getElementById(target.id)) || (sel && document.querySelector(sel)) || target;
  }
  function selectorOf(inp) {
    if (inp.id) return '#' + CSS.escape(inp.id);
    const own = 'input[type=color][data-pop]' + [...inp.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-pop' && a.name !== 'data-cp-sel' && !/^data-(extra|extra-man|extra-rgb|special|chans)$/.test(a.name))
      .map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') + [...inp.classList].map((c) => '.' + CSS.escape(c)).join('');
    const host = inp.closest('[data-fx],[data-grp],[data-id],[data-item]');
    const hs = host ? ['data-fx', 'data-grp', 'data-id', 'data-item'].filter((n) => host.hasAttribute(n)).map((n) => `[${n}="${CSS.escape(host.getAttribute(n))}"]`).join('') : '';
    return (hs ? hs + ' ' : '') + own;
  }
  function live(hex, final, from) {
    target = locate(); if (!target) return;
    if (from !== 'ext') dropSpecial();
    target.value = hex; dirtyLive = true;
    syncFine(from);
    const fire = () => { pendingInput = null; lastInput = performance.now(); target = locate(); target?.dispatchEvent(new Event('input', { bubbles: true })); };
    if (final) { if (pendingInput) clearTimeout(pendingInput); fire(); commit(); return; }
    const wait = 70 - (performance.now() - lastInput);
    if (wait <= 0) fire(); else if (!pendingInput) pendingInput = setTimeout(fire, wait);
  }
  function commit() {
    if (!dirtyLive || !target) return;
    dirtyLive = false;
    target = locate();
    target.dispatchEvent(new Event('change', { bubbles: true }));
    rememberColor(target.value);
  }
  // Farbfeld ziehen
  pop.addEventListener('pointerdown', (e) => {
    const fld = e.target.closest?.('[data-field]'); if (!fld) return;
    e.preventDefault(); fld.setPointerCapture?.(e.pointerId);
    const at = (ev) => {
      const r = fld.getBoundingClientRect();
      hsv[0] = Math.max(0, Math.min(359.9, (ev.clientX - r.left) / r.width * 360));
      hsv[1] = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height));
      if (hsv[2] < 0.05) hsv[2] = 1;   // bei Schwarz sähe man sonst nichts
      live(hsv2hex(...hsv), false);
    };
    at(e);
    const mv = (ev) => at(ev);
    const up = () => { fld.removeEventListener('pointermove', mv); fld.removeEventListener('pointerup', up); fld.removeEventListener('pointercancel', up); live(target.value, true); };
    fld.addEventListener('pointermove', mv); fld.addEventListener('pointerup', up); fld.addEventListener('pointercancel', up);
  });
  pop.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.v !== undefined) { hsv[2] = Number(el.value) / 100; live(hsv2hex(...hsv), false, 'v'); return; }
    if (el.dataset.ext !== undefined || el.dataset.extn !== undefined) {   // Weiß/Amber/UV
      const k = el.dataset.ext ?? el.dataset.extn, v = Math.max(0, Math.min(255, Number(el.value) || 0));
      target = locate(); if (!target) return;
      const ex = { ...extra(), [k]: v };
      target.dataset.extra = Object.entries(ex).map(([a, b]) => `${a}:${b}`).join(',');
      const man = manKeys(); if (!man.includes(k)) man.push(k);
      target.dataset.extraMan = target.dataset.extraMan === '1' ? '1' : man.join(',');   // nur dieser Kanal jetzt von Hand
      el.closest('.cpsl')?.classList.remove('auto');
      if (autoOn() && !pop.querySelector('[data-reauto]') && (k === 'w' || k === 'a')) { const h = pop.querySelector('.cpsliders + .cphint'); if (h) h.outerHTML = autoRow(); }
      pop.querySelectorAll(`[data-ext="${k}"],[data-extn="${k}"]`).forEach((x) => { if (x !== el) x.value = v; });
      live(target.value, false, 'ext'); return;
    }
    if (el.dataset.rgb !== undefined || el.dataset.rgbn !== undefined) {
      const rgb = toRgb(target.value), k = Number(el.dataset.rgb ?? el.dataset.rgbn);
      rgb[k] = Math.max(0, Math.min(255, Number(el.value) || 0));
      const hex = toHex(...rgb); hsv = rgb2hsv(rgb);
      live(hex, false, el.dataset.rgb !== undefined ? 'rgb' : 'num'); return;
    }
    if (el.classList.contains('cphex')) {
      const v = el.value.trim().replace(/^([0-9a-f]{6})$/i, '#$1');
      if (/^#[0-9a-f]{6}$/i.test(v)) { hsv = rgb2hsv(toRgb(v)); live(v.toLowerCase(), false, 'hex'); }
    }
  });
  pop.addEventListener('change', (e) => { if (e.target.closest('.colorpop') && !e.target.matches('[data-pickfile]')) live(target?.value || '#ffffff', true, e.target.classList.contains('cphex') ? 'hex' : 'rgb'); });
  let above = false;
  /** keep: beim Reiterwechsel auf derselben Seite der Farbe bleiben, solange es passt (sonst springt die Auswahl) */
  function place(keep) {
    const r = target.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
    pop.style.width = w + 'px';
    const h = pop.offsetHeight || 420, below = r.bottom + h + 8 < innerHeight;
    above = keep && above && r.top - h - 6 >= 8 ? true : !below;
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    pop.style.top = (above ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  }
  async function open(input) {
    // liegt das Farbfeld in einem offenen (modalen) Dialog, muss die Auswahl darin liegen – sonst ist sie nicht bedienbar
    const host = input.closest('dialog[open]') || document.body;
    if (pop.parentElement !== host) host.appendChild(pop);
    target = input; input.dataset.cpSel = selectorOf(input); dirtyLive = false;
    { const c = toRgb(input.value || '#ffffff'); const h = rgb2hsv(c); hsv = h[1] > 0.02 ? h : [hsv[0], h[1], h[2]]; }
    render(); pop.hidden = false; place();
    if (!pals) { await loadPals(); if (target === input && !pop.hidden) { render(); place(true); } }
  }
  const close = () => { if (pendingInput) { clearTimeout(pendingInput); pendingInput = null; target = locate(); target?.dispatchEvent(new Event('input', { bubbles: true })); } commit(); pop.hidden = true; target = null; };
  /** Vorlage mit Zusatz-LEDs zurücknehmen (andere Farbe gewählt): Hand-Werte und Rot/Grün/Blau-Rest weg */
  function dropSpecial() {
    if (!target?.dataset.special) return;
    delete target.dataset.special; delete target.dataset.extraRgb; delete target.dataset.extraMan;
  }
  function chooseSpecial(k) {
    if (!target) return;
    target = locate();
    const sp = specialList().find((x) => x.k === k); if (!sp) return;
    const ex = { ...extra(), ...sp.ex };
    target.dataset.extra = Object.entries(ex).map(([a, b]) => `${a}:${b}`).join(',');
    target.dataset.extraMan = Object.keys(sp.ex).join(',');
    target.dataset.extraRgb = sp.rgb; target.dataset.special = sp.k;
    target.value = specialHex(sp); dirtyLive = false;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    close();
  }
  function choose(c) {
    if (!target) return;
    // inzwischen neu gezeichnet (z. B. Schnellzugriff aktualisiert): das neue Feld mit derselben ID nehmen
    target = locate();
    dropSpecial();
    target.value = c; dirtyLive = false;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    rememberColor(c);
    close();
  }
  root.addEventListener('click', (e) => {
    const inp = e.target.closest?.('input[type=color][data-pop]'); if (!inp) return;
    e.preventDefault();   // statt der kleinen Auswahl des Browsers
    if (!pop.hidden && target === inp) close(); else open(inp);
  });
  // in der Browser-Auswahl gewählt: ebenfalls merken
  root.addEventListener('change', (e) => { if (e.target.matches?.('input[type=color][data-pop]')) rememberColor(e.target.value); });
  pop.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { choose(b.dataset.c); return; }
    if (b.dataset.special) { chooseSpecial(b.dataset.special); return; }
    if (b.hasAttribute('data-close')) { close(); return; }
    if (b.hasAttribute('data-reauto') && target) {   // Weiß/Amber wieder automatisch (UV bleibt, wie es ist)
      target = locate();
      const man = manKeys().filter((k) => k !== 'w' && k !== 'a');
      delete target.dataset.special; delete target.dataset.extraRgb;   // Vorlage mit Zusatz-LEDs: wieder aus der angezeigten Farbe rechnen
      if (man.length) target.dataset.extraMan = man.join(','); else delete target.dataset.extraMan;
      render(); live(target.value, true, 'ext'); return;
    }
    if (b.dataset.tab) { tab = b.dataset.tab; localStorage.setItem(TAB_KEY, tab); render(); place(true); return; }
    if (b.hasAttribute('data-save') && target) {
      const value = target.value;   /* vor der Rückfrage merken */
      const name = (await uiPrompt(t('Name der Farbe (z. B. „Kirchenrot“):'), ''));
      if (!name) return;
      try { await api.call('palette.create', { type: 'Color', name: name.trim().slice(0, 40), values: [value] }); await loadPals(); render(); banner(t('„{name}“ in die Palette aufgenommen.', { name })); setTimeout(() => banner(''), 2500); }
      catch (err) { banner(err.message, 'bad'); }
    }
  });
  /* eine eigene Rückfrage (uidialog.js) über der Farbauswahl zählt nicht als „daneben“ */
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !pick.isOpen() && !pop.contains(e.target) && e.target !== target && !e.target.closest?.('dialog.uidlg')) close(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden && !pick.isOpen() && !document.querySelector('dialog.uidlg[open]')) { close(); e.stopPropagation(); } }, true);
  // Farbe holen (Pipette, Kamera, Bild): Vorschau wie Ziehen im Farbfeld, „✓ Übernehmen“ wie Loslassen, „Abbrechen“ stellt alles wieder her
  const EXTRA_DS = ['extra', 'extraMan', 'extraRgb', 'special'];
  const pick = mountColorPick({ pop, hooks: {
    host: () => pop.parentElement,
    snapshot: () => { target = locate(); return target && { value: target.value, ds: Object.fromEntries(EXTRA_DS.map((k) => [k, target.dataset[k]])), dirty: dirtyLive, hsv: hsv.slice() }; },
    preview: (hex) => { if (!target) return; hsv = rgb2hsv(toRgb(hex)); live(hex, false, 'pick'); },
    apply: (hex) => { if (!target) return; hsv = rgb2hsv(toRgb(hex)); live(hex, true, 'pick'); if (!pop.hidden) { render(); place(true); } },
    restore: (s) => {
      target = locate(); if (!target || !s) return;
      if (pendingInput) { clearTimeout(pendingInput); pendingInput = null; }
      target.value = s.value;
      for (const k of EXTRA_DS) { if (s.ds[k] === undefined) delete target.dataset[k]; else target.dataset[k] = s.ds[k]; }
      hsv = s.hsv;
      target.dispatchEvent(new Event('input', { bubbles: true }));   /* Lampen/Szene wieder auf die vorige Farbe */
      dirtyLive = s.dirty;
      if (!pop.hidden) render();
    },
  } });
  api.on?.('palette.list', () => { pals = null; });
  return { open, close, reload: () => { pals = null; } };
}
