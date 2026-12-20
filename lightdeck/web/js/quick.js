// LightDeck Console – Schnellzugriff Gruppen (Bedienen): Gruppe antippen, Farbe und Helligkeit direkt setzen.
// Neue Datei für LightDeck Console (Apache-2.0). Kanalwerte aus der Farbe mit colorValues aus dem DMX Simulator,
// gesetzt mit Vorrang vor laufenden Szenen (engine.override.set), bis „Freigeben“.
// „👆 Im Raum auswählen“: Lampen im Raumbild antippen (lampselect.js) – Farbe, Helligkeit, Palette und Kanäle der Leiste (und die
// Farbknöpfe hier) übersteuern dann genau diese Lampen live (eigener Schlüssel „quick-sel“, gesammelt bis „Freigeben“).
import { colorValues } from '../sim/functions.js';
import { rememberColor } from './colorpop.js';
import { normalize, matchName } from '../sim/voice.js';
import { t, tn } from './i18n.js';

const COLORS = [['#ff0000', t('Rot')], ['#ff7a00', t('Orange')], ['#ffd400', t('Gelb')], ['#00d000', t('Grün')], ['#00e5ff', t('Cyan')],
  ['#0040ff', t('Blau')], ['#8a2be2', t('Violett')], ['#ff00c8', t('Magenta')], ['#ffc985', t('Warmweiß')], ['#ffffff', t('Weiß')]];

/** @param {{api, st, $, esc, banner, askLogin, canOperate}} ctx */
export function mountQuick(ctx) {
  const { api, st, $, esc, banner, askLogin, canOperate } = ctx;
  let groupId = 'all';
  let color = '#ffffff';
  const lastColor = new Map();   // zuletzt gewählte Farbe je Gruppe (für „Gruppe 50 %“ ohne Farbe)
  const active = new Set();       // übersteuerte Schlüssel
  let palColors = null;           // Farbpaletten aus dem Projekt (palette.list), werden beim Öffnen geladen
  const loadPalettes = () => api.call('palette.list').then((l) => {
    const next = l.filter((p) => p.type === 'Color' && p.color);
    const changed = JSON.stringify(next) !== JSON.stringify(palColors || []);
    palColors = next;
    if (changed) render(); // nur bei Änderung neu zeichnen (sonst ginge ein Tipp ins Leere)
  }).catch(() => {});
  const keyOf = (gid) => 'quick-' + gid;
  const lsel = ctx.lampSelect;
  let pick = false;
  const selVals = new Map();      // übersteuerte Kanäle der Auswahl im Raumbild: "fixture:channel" → { fixture, channel, value }
  const SEL_KEY = 'quick-sel';
  const fixturesOf = (gid) => (gid === 'all' ? st.show.fixtures : st.show.fixtures.filter((f) => (st.show.groups || []).find((g) => g.id === gid)?.fixtures.includes(f.id)));

  function render() {
    const groups = [{ id: 'all', name: t('Alle Lampen') }, ...(st.show.groups || [])];
    if (!groups.some((g) => g.id === groupId)) groupId = 'all';
    $('#qGroups').innerHTML = groups.map((g) => `<button data-g="${esc(g.id)}" class="${g.id === groupId ? 'on' : ''} ${active.has(keyOf(g.id)) ? 'act' : ''}">${esc(g.name)}</button>`).join('');
    $('#qColors').innerHTML = COLORS.map(([c, n]) => `<button data-c="${c}" title="${n}" class="${c === color ? 'on' : ''}" style="--c:${c}"></button>`).join('')
      + (palColors || []).map((p) => `<button data-c="${esc(p.color)}" class="pal ${p.color === color ? 'on' : ''}" title="${t('Palette: {name}', { name: esc(p.name) })}" style="--c:${esc(p.color)};background:${esc(p.color)}">${esc(p.name)}</button>`).join('')
      + `<label class="custom" title="${t('eigene Farbe')}"><input type="color" data-pop id="qCustom" value="${color}"></label>`;
    $('#qLevelVal').textContent = Math.round(Number($('#qLevel').value) / 2.55) + ' %';
    let pk = $('#qPick');
    if (!pk && lsel) {
      $('#qGroups').insertAdjacentHTML('beforebegin', `<div class="row wrap qpickrow"><button type="button" id="qPick" aria-pressed="false" title="${t('Lampen im Raumbild antippen (Grundriss: Rahmen ziehen) und gemeinsam färben – nichts wird verschoben')}">👆 ${t('Im Raum auswählen')}</button><span id="qPickInfo" class="muted small"></span></div>`);
      pk = $('#qPick');
    }
    if (pk) {
      pk.classList.toggle('on', pick); pk.setAttribute('aria-pressed', String(pick));
      const n = pick ? lsel.ids.size : 0;
      $('#qPickInfo').textContent = pick ? (n ? tn(n, '1 Lampe gewählt – Farbe und Helligkeit gelten für sie.', '{n} Lampen gewählt – Farbe und Helligkeit gelten für sie.') : t('Lampen im Raumbild antippen.')) : '';
      $('#qGroups').classList.toggle('dim', pick && n > 0);
    }
    syncPick();
  }

  // ---- Auswahl im Raumbild (lampselect.js): live übersteuern
  const selFixtures = () => [...(lsel?.ids || [])].map((id) => st.show.fixtures.find((f) => f.id === id)).filter((f) => f && Number.isInteger(f.qlcId));
  const selActive = () => pick && !!lsel?.isActive(room) && lsel.ids.size > 0;
  let selTimer = null, selLast = 0;
  function sendSel() {
    if (!canOperate()) { askLogin(); return; }
    clearTimeout(selTimer);
    const go = () => { selLast = performance.now(); api.call('engine.override.set', { key: SEL_KEY, values: [...selVals.values()] }).catch((e) => banner(e.message, 'bad')); };
    if (performance.now() - selLast > 100) go(); else selTimer = setTimeout(go, 100);
    active.add(SEL_KEY);
  }
  const put = (fixture, channel, value) => { if (value !== null && value !== undefined) selVals.set(fixture + ':' + channel, { fixture, channel, value }); };
  function applySel(hex, lvl) {
    color = hex; lastColor.set(SEL_KEY, hex);
    for (const f of selFixtures()) colorValues(f, hex, lvl).forEach((v, ch) => put(f.qlcId, ch, v));
    if (!selVals.size) { banner(t('Diese Lampen haben keine Farb- oder Dimmerkanäle.'), 'bad'); return; }
    sendSel();
  }
  const room = {
    visible: () => pick && st.area === 'play' && !$('#quick').hidden && !$('#areaPlay').hidden,
    onChange: () => render(),
    palettes: () => (palColors || []).map((p) => ({ id: p.id, label: p.name })),
    colorInfo(ids) {
      const fx = [...ids].map((id) => st.show.fixtures.find((f) => f.id === id)).filter(Boolean);
      const roles = new Set(fx.flatMap((f) => f.channels.map((c) => c.role)));
      return { hex: color, level: Number($('#qLevel').value), chans: ['red', 'green', 'blue'].some((r) => roles.has(r)) ? 'r,g,b' : '' };
    },
    chanValues(ids) {
      const out = {};
      for (const id of ids) {
        const f = st.show.fixtures.find((x) => x.id === id); if (!f) continue;
        f.channels.forEach((c, ch) => { const v = selVals.get(f.qlcId + ':' + ch); if (v && out[c.role] === undefined) out[c.role] = v.value; });
      }
      return out;
    },
    async apply(o) {
      if (o.kind === 'color' || o.kind === 'level') { $('#qLevel').value = o.level; applySel(o.hex, o.level); render(); return; }
      if (o.kind === 'chan') {
        for (const f of selFixtures()) f.channels.forEach((c, ch) => { if (c.role === o.role) put(f.qlcId, ch, o.value); });
        sendSel(); return;
      }
      if (o.kind === 'palette') {
        try {
          const values = await api.call('palette.values', { id: o.palette, fixtures: selFixtures().map((f) => f.qlcId) });
          if (!values.length) { banner(t('Diese Lampen haben keine passenden Kanäle für die Palette.'), 'bad'); return; }
          for (const v of values) put(v.fixture, v.channel, v.value);
          sendSel();
        } catch (e) { banner(e.message, 'bad'); }
      }
    },
  };
  function syncPick() {
    if (!lsel) return;
    const want = room.visible();
    if (want && !lsel.isActive(room)) { lsel.activate(room); if (!palColors) loadPalettes(); }
    else if (!want && lsel.isActive(room)) lsel.deactivate(room);
  }

  let sendTimer = null, last = 0;
  function apply(gid = groupId, hex = color, lvl = Number($('#qLevel').value)) {
    groupId = gid; color = hex; lastColor.set(gid, hex);
    if (!canOperate()) { askLogin(); return; }
    const level = lvl;
    const values = [];
    for (const f of fixturesOf(groupId)) {
      if (!Number.isInteger(f.qlcId)) continue;
      colorValues(f, color, level).forEach((v, ch) => { if (v !== null && v !== undefined) values.push({ fixture: f.qlcId, channel: ch, value: v }); });
    }
    if (!values.length) { banner(t('Diese Lampen haben keine Farb- oder Dimmerkanäle.'), 'bad'); return; }
    // höchstens ~10 Befehle pro Sekunde (Helligkeit ziehen), der letzte kommt immer an
    clearTimeout(sendTimer);
    const go = () => { last = performance.now(); api.call('engine.override.set', { key: keyOf(groupId), values }).catch((e) => banner(e.message, 'bad')); };
    if (performance.now() - last > 100) go(); else sendTimer = setTimeout(go, 100);
    active.add(keyOf(groupId)); render();
  }

  $('#qGroups').addEventListener('click', (e) => { const b = e.target.closest('button[data-g]'); if (b) { groupId = b.dataset.g; render(); } });
  // Auswahl im Raumbild aktiv und nicht leer: Farbknöpfe und Helligkeit gelten für die gewählten Lampen statt der Gruppe
  $('#qColors').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) { color = b.dataset.c; rememberColor(color); if (selActive()) { applySel(color, Number($('#qLevel').value)); render(); } else { render(); apply(); } } });
  $('#qColors').addEventListener('input', (e) => { if (e.target.id === 'qCustom') { color = e.target.value; if (selActive()) applySel(color, Number($('#qLevel').value)); else apply(); } });
  $('#qLevel').addEventListener('input', () => { $('#qLevelVal').textContent = Math.round(Number($('#qLevel').value) / 2.55) + ' %'; if (selActive()) applySel(color, Number($('#qLevel').value)); else apply(); });
  $('#quick').addEventListener('click', (e) => { if (e.target.closest('#qPick')) { pick = !pick; render(); } });
  $('#qRelease').onclick = async () => { try { await api.call('engine.override.clear', { key: pick ? SEL_KEY : keyOf(groupId) }); if (pick) selVals.clear(); } catch (e) { banner(e.message, 'bad'); } };
  $('#qReleaseAll').onclick = async () => { try { await api.call('engine.releaseAll'); } catch (e) { banner(e.message, 'bad'); } };   /* LightDeck: alles, auch Mischpult und Fader */
  $('#tQuick').onclick = () => { $('#quick').hidden = !$('#quick').hidden; $('#tQuick').classList.toggle('on', !$('#quick').hidden); $('#tQuick').setAttribute('aria-pressed', String(!$('#quick').hidden)); render(); if (!$('#quick').hidden) loadPalettes(); };
  api.on('palette.list', () => { if (palColors) loadPalettes(); });

  api.on('engine.override', (d) => {
    if (!d.key.startsWith('quick-')) return;
    if (d.active) active.add(d.key); else { active.delete(d.key); if (d.key === SEL_KEY) selVals.clear(); }   // freigegeben (auch „Alles freigeben“)
    render();
  });

  // Sprach-/Textbefehle: „Altar blau“, „Pfeiler warmweiß 50 Prozent“, „Orgel Scheinwerfer 100 %“, „Links freigeben“, „alle rot“.
  // Gruppen-Namen unscharf wie bei Szenen (Bindestrich egal, „Orgelscheinwerfer“ = „Orgel-Scheinwerfer“, kleine Hörfehler).
  const WORDS = { rot: '#ff0000', orange: '#ff7a00', gelb: '#ffd400', gruen: '#00d000', cyan: '#00e5ff', tuerkis: '#00e5ff',
    blau: '#0040ff', violett: '#8a2be2', lila: '#8a2be2', magenta: '#ff00c8', pink: '#ff00c8', warmweiss: '#ffc985', weiss: '#ffffff' };
  function command(text) {
    const s = ' ' + normalize(text) + ' ';
    const has = (re) => re.test(s);
    let g = null;
    if (/ alle (lampen )?/.test(s)) g = { id: 'all', name: t('Alle Lampen') };   // „alle rot“ – nicht „alles aus“ (das ist Alles aus)
    else {
      const m = matchName(st.show.groups || [], text);
      if (!m.hit || m.score < 0.75) return null;
      // passt eine Szene besser („Gottesdienst an“), ist sie gemeint
      const fn = matchName(st.show.functions || [], text);
      if (fn.hit && fn.score > m.score) return null;
      g = m.hit;
    }
    if (has(/ (freigeben|frei|normal|zurueck) /)) {
      api.call('engine.override.clear', { key: keyOf(g.id) }).catch(() => {});
      return t('{name}: freigegeben', { name: g.name });
    }
    const word = Object.keys(WORDS).filter((w) => s.includes(' ' + w + ' ')).sort((a, b) => b.length - a.length)[0];
    // Zahl: „… 50 Prozent“, sonst eine Zahl, die nicht zum Gruppennamen gehört („Scheinwerfer 2 50“)
    const nameNums = normalize(g.name).split(' ').filter((w) => /^\d+$/.test(w));
    const pm = / (\d{1,3}) prozent /.exec(s);
    const nums = s.trim().split(' ').filter((w) => /^\d{1,3}$/.test(w));
    nameNums.forEach((n) => { const i = nums.indexOf(n); if (i >= 0) nums.splice(i, 1); });
    const pct = pm ? Number(pm[1]) : (nums.length ? Number(nums[nums.length - 1]) : null);
    const off = g.id !== 'all' && has(/ (aus|ausschalten|ausmachen|dunkel) /), on = g.id !== 'all' && has(/ (an|ein|einschalten|anmachen|voll) /);
    if (!word && pct === null && !off && !on) return null;   // nur der Name – nichts zu tun
    const lvl = off ? 0 : pct !== null ? Math.round(Math.min(100, pct) * 2.55) : 255;
    const hex = word ? WORDS[word] : (lastColor.get(g.id) || '#ffffff');
    $('#qLevel').value = lvl;
    apply(g.id, hex, lvl);
    const what = [word, off ? t('aus') : pct !== null ? Math.min(100, pct) + ' %' : on ? t('an') : ''].filter(Boolean).join(' ');
    return `${g.name}: ${what}`;
  }

  return {
    command,
    /** Stand vom Server (engine.get) übernehmen */
    setActive(keys) { active.clear(); (keys || []).filter((k) => k.startsWith('quick-')).forEach((k) => active.add(k)); render(); },
    refresh: render,
  };
}
