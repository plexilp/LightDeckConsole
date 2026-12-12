// LightDeck Console – Schnellzugriff Gruppen (Bedienen): Gruppe antippen, Farbe und Helligkeit direkt setzen.
// Neue Datei für LightDeck Console (Apache-2.0). Kanalwerte aus der Farbe mit colorValues aus dem DMX Simulator,
// gesetzt mit Vorrang vor laufenden Szenen (engine.override.set), bis „Freigeben“.
import { colorValues } from '../sim/functions.js';
import { rememberColor } from './colorpop.js';

const COLORS = [['#ff0000', 'Rot'], ['#ff7a00', 'Orange'], ['#ffd400', 'Gelb'], ['#00d000', 'Grün'], ['#00e5ff', 'Cyan'],
  ['#0040ff', 'Blau'], ['#8a2be2', 'Violett'], ['#ff00c8', 'Magenta'], ['#ffc985', 'Warmweiß'], ['#ffffff', 'Weiß']];

/** @param {{api, st, $, esc, banner, askLogin, canOperate}} ctx */
export function mountQuick(ctx) {
  const { api, st, $, esc, banner, askLogin, canOperate } = ctx;
  let groupId = 'all';
  let color = '#ffffff';
  const active = new Set();       // übersteuerte Schlüssel
  let palColors = null;           // Farbpaletten aus dem Projekt (palette.list), werden beim Öffnen geladen
  const loadPalettes = () => api.call('palette.list').then((l) => {
    const next = l.filter((p) => p.type === 'Color' && p.color);
    const changed = JSON.stringify(next) !== JSON.stringify(palColors || []);
    palColors = next;
    if (changed) render(); // nur bei Änderung neu zeichnen (sonst ginge ein Tipp ins Leere)
  }).catch(() => {});
  const keyOf = (gid) => 'quick-' + gid;
  const fixturesOf = (gid) => (gid === 'all' ? st.show.fixtures : st.show.fixtures.filter((f) => (st.show.groups || []).find((g) => g.id === gid)?.fixtures.includes(f.id)));

  function render() {
    const groups = [{ id: 'all', name: 'Alle Lampen' }, ...(st.show.groups || [])];
    if (!groups.some((g) => g.id === groupId)) groupId = 'all';
    $('#qGroups').innerHTML = groups.map((g) => `<button data-g="${esc(g.id)}" class="${g.id === groupId ? 'on' : ''} ${active.has(keyOf(g.id)) ? 'act' : ''}">${esc(g.name)}</button>`).join('');
    $('#qColors').innerHTML = COLORS.map(([c, n]) => `<button data-c="${c}" title="${n}" class="${c === color ? 'on' : ''}" style="--c:${c}"></button>`).join('')
      + (palColors || []).map((p) => `<button data-c="${esc(p.color)}" class="pal ${p.color === color ? 'on' : ''}" title="Palette: ${esc(p.name)}" style="--c:${esc(p.color)};background:${esc(p.color)}">${esc(p.name)}</button>`).join('')
      + `<label class="custom" title="eigene Farbe"><input type="color" data-pop id="qCustom" value="${color}"></label>`;
    $('#qLevelVal').textContent = Math.round(Number($('#qLevel').value) / 2.55) + ' %';
  }

  let sendTimer = null, last = 0;
  function apply(gid = groupId, hex = color, lvl = Number($('#qLevel').value)) {
    groupId = gid; color = hex;
    if (!canOperate()) { askLogin(); return; }
    const level = lvl;
    const values = [];
    for (const f of fixturesOf(groupId)) {
      if (!Number.isInteger(f.qlcId)) continue;
      colorValues(f, color, level).forEach((v, ch) => { if (v !== null && v !== undefined) values.push({ fixture: f.qlcId, channel: ch, value: v }); });
    }
    if (!values.length) { banner('Diese Lampen haben keine Farb- oder Dimmerkanäle.', 'bad'); return; }
    // höchstens ~10 Befehle pro Sekunde (Helligkeit ziehen), der letzte kommt immer an
    clearTimeout(sendTimer);
    const go = () => { last = performance.now(); api.call('engine.override.set', { key: keyOf(groupId), values }).catch((e) => banner(e.message, 'bad')); };
    if (performance.now() - last > 100) go(); else sendTimer = setTimeout(go, 100);
    active.add(keyOf(groupId)); render();
  }

  $('#qGroups').addEventListener('click', (e) => { const b = e.target.closest('button[data-g]'); if (b) { groupId = b.dataset.g; render(); } });
  $('#qColors').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) { color = b.dataset.c; rememberColor(color); render(); apply(); } });
  $('#qColors').addEventListener('input', (e) => { if (e.target.id === 'qCustom') { color = e.target.value; apply(); } });
  $('#qLevel').addEventListener('input', () => { $('#qLevelVal').textContent = Math.round(Number($('#qLevel').value) / 2.55) + ' %'; apply(); });
  $('#qRelease').onclick = async () => { try { await api.call('engine.override.clear', { key: keyOf(groupId) }); } catch (e) { banner(e.message, 'bad'); } };
  $('#qReleaseAll').onclick = async () => { try { await api.call('engine.releaseAll'); } catch (e) { banner(e.message, 'bad'); } };   /* LightDeck: alles, auch Mischpult und Fader */
  $('#tQuick').onclick = () => { $('#quick').hidden = !$('#quick').hidden; $('#tQuick').classList.toggle('on', !$('#quick').hidden); render(); if (!$('#quick').hidden) loadPalettes(); };
  api.on('palette.list', () => { if (palColors) loadPalettes(); });

  api.on('engine.override', (d) => { if (!d.key.startsWith('quick-')) return; if (d.active) active.add(d.key); else active.delete(d.key); render(); });

  // Sprach-/Textbefehle: „Altar blau“, „Pfeiler warmweiß 50 Prozent“, „Links freigeben“, „alle rot“
  const WORDS = { rot: '#ff0000', orange: '#ff7a00', gelb: '#ffd400', 'grün': '#00d000', gruen: '#00d000', cyan: '#00e5ff', 'türkis': '#00e5ff',
    blau: '#0040ff', violett: '#8a2be2', lila: '#8a2be2', magenta: '#ff00c8', pink: '#ff00c8', 'warmweiß': '#ffc985', warmweiss: '#ffc985', 'weiß': '#ffffff', weiss: '#ffffff' };
  function command(text) {
    const t = ' ' + text.toLowerCase().replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const groups = [{ id: 'all', name: 'alle' }, { id: 'all', name: 'alle lampen' }, ...(st.show.groups || [])];
    const g = groups.filter((x) => t.includes(' ' + x.name.toLowerCase() + ' ')).sort((a, b) => b.name.length - a.name.length)[0];
    if (!g) return null;
    if (/ (freigeben|frei|normal|zurück) /.test(t)) {
      api.call('engine.override.clear', { key: keyOf(g.id) }).catch(() => {});
      return `${g.name}: freigegeben`;
    }
    const word = Object.keys(WORDS).filter((w) => t.includes(' ' + w + ' ')).sort((a, b) => b.length - a.length)[0];
    if (!word) return null;
    const pct = /(\d{1,3}) ?(prozent|%)/.exec(t);
    const lvl = pct ? Math.round(Math.min(100, Number(pct[1])) * 2.55) : 255;
    $('#qLevel').value = lvl;
    apply(g.id, WORDS[word], lvl);
    return `${g.name}: ${word}${pct ? ' ' + pct[1] + ' %' : ''}`;
  }

  return {
    command,
    /** Stand vom Server (engine.get) übernehmen */
    setActive(keys) { active.clear(); (keys || []).filter((k) => k.startsWith('quick-')).forEach((k) => active.add(k)); render(); },
    refresh: render,
  };
}
