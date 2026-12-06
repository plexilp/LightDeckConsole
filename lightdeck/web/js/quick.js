// LightDeck Console – Schnellzugriff Gruppen (Bedienen): Gruppe antippen, Farbe und Helligkeit direkt setzen.
// Neue Datei für LightDeck Console (Apache-2.0). Kanalwerte aus der Farbe mit colorValues aus dem DMX Simulator,
// gesetzt mit Vorrang vor laufenden Szenen (engine.override.set), bis „Freigeben“.
import { colorValues } from '../sim/functions.js';

const COLORS = [['#ff0000', 'Rot'], ['#ff7a00', 'Orange'], ['#ffd400', 'Gelb'], ['#00d000', 'Grün'], ['#00e5ff', 'Cyan'],
  ['#0040ff', 'Blau'], ['#8a2be2', 'Violett'], ['#ff00c8', 'Magenta'], ['#ffc985', 'Warmweiß'], ['#ffffff', 'Weiß']];

/** @param {{api, st, $, esc, banner, askLogin, canOperate}} ctx */
export function mountQuick(ctx) {
  const { api, st, $, esc, banner, askLogin, canOperate } = ctx;
  let groupId = 'all';
  let color = '#ffffff';
  const active = new Set();       // übersteuerte Schlüssel
  const keyOf = (gid) => 'quick-' + gid;
  const fixturesOf = (gid) => (gid === 'all' ? st.show.fixtures : st.show.fixtures.filter((f) => (st.show.groups || []).find((g) => g.id === gid)?.fixtures.includes(f.id)));

  function render() {
    const groups = [{ id: 'all', name: 'Alle Lampen' }, ...(st.show.groups || [])];
    if (!groups.some((g) => g.id === groupId)) groupId = 'all';
    $('#qGroups').innerHTML = groups.map((g) => `<button data-g="${esc(g.id)}" class="${g.id === groupId ? 'on' : ''} ${active.has(keyOf(g.id)) ? 'act' : ''}">${esc(g.name)}</button>`).join('');
    $('#qColors').innerHTML = COLORS.map(([c, n]) => `<button data-c="${c}" title="${n}" class="${c === color ? 'on' : ''}" style="--c:${c}"></button>`).join('')
      + `<label class="custom" title="eigene Farbe"><input type="color" id="qCustom" value="${color}"></label>`;
    $('#qLevelVal').textContent = Math.round(Number($('#qLevel').value) / 2.55) + ' %';
  }

  let sendTimer = null, last = 0;
  function apply() {
    if (!canOperate()) { askLogin(); return; }
    const level = Number($('#qLevel').value);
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
  $('#qColors').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) { color = b.dataset.c; render(); apply(); } });
  $('#qColors').addEventListener('input', (e) => { if (e.target.id === 'qCustom') { color = e.target.value; apply(); } });
  $('#qLevel').addEventListener('input', () => { $('#qLevelVal').textContent = Math.round(Number($('#qLevel').value) / 2.55) + ' %'; apply(); });
  $('#qRelease').onclick = async () => { try { await api.call('engine.override.clear', { key: keyOf(groupId) }); } catch (e) { banner(e.message, 'bad'); } };
  $('#qReleaseAll').onclick = async () => { for (const k of [...active]) await api.call('engine.override.clear', { key: k }).catch(() => {}); };
  $('#tQuick').onclick = () => { $('#quick').hidden = !$('#quick').hidden; $('#tQuick').classList.toggle('on', !$('#quick').hidden); render(); };

  api.on('engine.override', (d) => { if (!d.key.startsWith('quick-')) return; if (d.active) active.add(d.key); else active.delete(d.key); render(); });

  return {
    /** Stand vom Server (engine.get) übernehmen */
    setActive(keys) { active.clear(); (keys || []).filter((k) => k.startsWith('quick-')).forEach((k) => active.add(k)); render(); },
    refresh: render,
  };
}
