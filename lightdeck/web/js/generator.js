// LightDeck Console – Generator: Lauflicht, Farbwechsel, Wechselblinken, Regenbogen aus einer Gruppe erzeugen.
// Neue Datei für LightDeck Console (Apache-2.0). Die Erzeugung stammt aus dem DMX Simulator (sim/functions.js, generate);
// angelegt wird über die API: je Schritt eine Szene (scene.create), dazu ein Lauflicht (chaser.create, wiederholend).
import { generate, GENERATORS } from '../sim/functions.js';
import { t, tn } from './i18n.js';

/** @param {{api, st, $, esc, banner}} ctx */
export function mountGenerator(ctx) {
  const { api, st, $, esc, banner } = ctx;

  function open() {
    $('#genKind').innerHTML = Object.entries(GENERATORS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    $('#genGroup').innerHTML = `<option value="">${t('einzeln auswählen …')}</option>` + (st.show.groups || []).map((g) => `<option value="${g.id}">${t('Gruppe: {name} ({n})', { name: esc(g.name), n: g.fixtures.length })}</option>`).join('');
    $('#genFixtures').innerHTML = st.show.fixtures.map((f) => `<label><input type="checkbox" value="${f.id}"> ${esc(f.name)}</label>`).join('');
    $('#genInfo').textContent = '';
    $('#dlgGen').showModal();
  }
  $('#genGroup').addEventListener('change', (e) => {
    const g = (st.show.groups || []).find((x) => x.id === e.target.value);
    document.querySelectorAll('#genFixtures input').forEach((i) => { i.checked = g ? g.fixtures.includes(i.value) : i.checked; });
  });

  /** freien Namen finden (QLC+ verlangt eindeutige Funktionsnamen) */
  function freeBase(base, count) {
    const taken = new Set((st.fnList || []).map((f) => f.name));
    const clash = (b) => taken.has(b) || Array.from({ length: count }, (_, k) => k).some((k) => [...taken].some((x) => x.startsWith(b + ' ')));
    if (!clash(base)) return base;
    for (let n = 2; n < 100; n++) if (!clash(`${base} (${n})`)) return `${base} (${n})`;
    return `${base} ${Date.now() % 10000}`;
  }

  $('#dlgGen').addEventListener('close', async () => {
    if ($('#dlgGen').returnValue !== 'ok') return;
    const kind = $('#genKind').value;
    const ids = [...document.querySelectorAll('#genFixtures input:checked')].map((i) => i.value);
    const fixtures = st.show.fixtures.filter((f) => ids.includes(f.id));
    const colors = [...document.querySelectorAll('#genColors span')].filter((s) => s.querySelector('input[type=checkbox]').checked).map((s) => s.querySelector('input[type=color]').value);
    if (!fixtures.length) { banner(t('Bitte Lampen oder eine Gruppe auswählen.'), 'bad'); return; }
    const toMs = (v) => Math.max(0, Math.round(Number(v || 0) * 1000));
    const name = freeBase($('#genName').value.trim() || GENERATORS[kind].replace(/\s*\(.*\)$/, ''), 64);
    const created = generate({ kind, name, fixtures, colors, hold: toMs($('#genHold').value), fade: toMs($('#genFade').value) });
    const scenes = created.filter((f) => f.type === 'scene'), chaser = created.find((f) => f.type === 'chaser');
    try {
      banner(tn(scenes.length, 'Erzeuge 1 Szene …', 'Erzeuge {n} Szenen …'));
      const qlcOf = new Map();
      for (const s of scenes) {
        const values = [];
        for (const f of fixtures) (s.values[f.id] || []).forEach((v, ch) => { if (v !== null && v !== undefined) values.push({ fixture: f.qlcId, channel: ch, value: v }); });
        const r = await api.call('scene.create', { name: s.name, values });
        qlcOf.set(s.id, r.id);
      }
      const c = await api.call('chaser.create', { name: chaser.name, loop: true,
        steps: chaser.steps.map((stp) => ({ function: qlcOf.get(stp.scene), fadeIn: stp.fadeIn, hold: stp.hold })) });
      banner(tn(c.count, '„{name}“ erzeugt (1 Schritt) – als Kachel unter „Alle Funktionen“, im Ablauf oder im Layout nutzbar.', '„{name}“ erzeugt ({n} Schritte) – als Kachel unter „Alle Funktionen“, im Ablauf oder im Layout nutzbar.', { name: c.name }));
      setTimeout(() => banner(''), 5000);
    } catch (e) { banner(t('Generator: {error}', { error: e.message }), 'bad'); }
  });

  return { open };
}
