// LightDeck Console – „🎛 Licht nach Musik einrichten …“: Assistent für Live-Musik in vier Schritten – Toneingang und Pegel,
// Stimmung, Lampen und Farben, Vorschlag (alles bearbeitbar) – und „Übernehmen“ als eine Aktion mit „Rückgängig“.
// Neue Datei für LightDeck Console (Apache-2.0). Vorschlag: js/core/musicgen.js (liveProposal), Anlegen: js/musicapply.js.
// Erreichbar aus Einrichten › Audio & Video, „Licht nach Musik“ und der Karte 🔊 Ton (Ereignis „ldc:music-assist“).
import { t, tn } from './i18n.js';
import { mountAudioSetup } from './audiosetup.js';
import { liveProposal, resolveLive, bandIndex, PALETTES } from './core/musicgen.js';
import { applyLive, undoRun, colorGroups, createScene, lampsFor } from './musicapply.js';
import { uiPrompt } from './uidialog.js';
import { moodPicker, palettePicker, groupPicker, lampPicker, stepBar, handlePickers } from './musicui.js';
import { fnOptions } from './fnselect.js';

const BAND_HINT = () => ({ 1: [t('alles')], 2: [t('Bass'), t('Höhen')], 3: [t('Bass'), t('Mitten'), t('Höhen')], 4: [t('Bass'), t('tiefe Mitten'), t('hohe Mitten'), t('Höhen')] });
const BANDS = [1, 2, 3, 4, 6, 8, 16];   // wie Einrichten › Licht nach Musik (audiotrigger.js) und musicgen.js
const barName = (i, bands) => (i === 0 ? t('Lautstärke') : BAND_HINT()[bands]?.[i - 1] ? t('Band {n} ({hint})', { n: i, hint: BAND_HINT()[bands][i - 1] }) : t('Band {n}', { n: i }));

/** @param {{api, st, esc, banner}} ctx  @param {{ showPage?: (layoutId, pageId) => void }} hooks */
export function mountMusicAssist(ctx, hooks = {}) {
  const { api, st, esc, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgMusicAssist'; dlg.className = 'assist musicgen'; dlg.dataset.ac = 'show';
  dlg.innerHTML = `<h2>${t('🎛 Licht nach Musik einrichten')}</h2><div data-steps></div><div class="asbody" data-body></div>
    <div class="row end mgfoot"><span class="muted small grow" data-info></span><button type="button" data-close>${t('Schließen')}</button>
      <button type="button" data-back>${t('◂ Zurück')}</button><button type="button" class="primary" data-next>${t('Weiter ▸')}</button></div>`;
  document.body.appendChild(dlg);
  const q = (s) => dlg.querySelector(s);
  const STEPS = [t('Ton'), t('Stimmung'), t('Lampen & Farben'), t('Vorschlag')];
  let step = 0, state = null, prop = null, fns = [], audioCfg = null, result = null, busy = false, adopt = [];
  const audioBox = document.createElement('div');
  audioBox.className = 'mgaudio';
  const audio = mountAudioSetup(ctx, audioBox);
  const names = () => ({ pulse: t('Bass-Puls'), colors: t('Farbwechsel nach Musik'), chase: t('Lauflicht'), sparkle: t('Funkeln'), wave: t('Farbwelle'),
    page: t('Musik'), fmt: (what, group) => t('{effect} – {group}', { effect: what, group }) });
  const key = () => JSON.stringify([state.mood, state.palette, state.groups]);

  function build() {
    const groups = colorGroups(st).filter((g) => state.groups.includes(g.key));
    prop = liveProposal({ mood: state.mood, groups, palette: state.palette, names: names(), taken: new Set((st.fnList || []).map((f) => f.name)),
      bands: state.bands });
    prop.built = key();
  }

  function render() {
    q('[data-steps]').innerHTML = result ? '' : stepBar(STEPS, step);
    const body = q('[data-body]');
    q('[data-info]').textContent = '';
    q('[data-back]').hidden = step === 0 || !!result;
    q('[data-next]').hidden = !!result;
    q('[data-next]').textContent = step === 3 ? t('✓ Übernehmen') : t('Weiter ▸');
    if (result) { renderResult(body); return; }
    if (step === 0) {
      body.innerHTML = `<p class="muted small">${t('LightDeck hört über den Toneingang des Geräts mit (z. B. ein USB-Mikrofon am Pi). Wähle den Eingang und prüfe den Pegel: bei Musik sollte die Anzeige deutlich ausschlagen, aber nicht dauernd ganz oben stehen.')}</p>`;
      body.appendChild(audioBox);
      audio.load();
    } else if (step === 1) {
      body.innerHTML = `<p class="muted small">${t('Wie soll das Licht auf die Musik reagieren? Die Schwellen und Tempi passen sich an – alles lässt sich im Vorschlag noch ändern.')}</p>${moodPicker(state.mood)}`;
    } else if (step === 2) {
      body.innerHTML = `<h3>${t('Gruppen')}</h3>${groupPicker(colorGroups(st), state.groups, esc)}${lampPicker(st, state, esc)}<h3>${t('Farbpalette')}</h3>${palettePicker(state.palName, state.palette)}`;
    } else renderProposal(body);
  }

  function renderProposal(body) {
    if (!prop || prop.built !== key()) build();
    const own = prop.functions.map((f) => ({ id: f.key, name: f.name }));
    const bands = prop.bands;
    const target = (sel) => `<optgroup label="${t('Neu (aus diesem Vorschlag)')}">${own.map((f) => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>
      ${fnOptions(fns, { selected: typeof sel === 'number' ? sel : null })}`;
    const groups = colorGroups(st);
    const kindIcon = { scene: '💡', sequence: '🔁', matrix: '🌈' };
    const kindName = { scene: t('Szene (Helligkeit folgt dem Bass)'), sequence: t('Sequenz'), matrix: t('RGB-Muster') };
    body.innerHTML = `<p class="muted small">${t('Das wird angelegt. Häkchen weg = weglassen; Namen, Ziele und Schwellen lassen sich hier ändern. Pegel 0–255: die Funktion geht ab der oberen Schwelle an und unter der unteren wieder aus.')}</p>
      <div class="row"><label>${t('Bänder')} <select data-bands>${BANDS.map((n) => `<option value="${n}" ${n === bands ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <span class="muted small">${t('so fein teilt der Toneingang die Musik auf (Bass … Höhen); ändern ordnet die Auslöser neu zu und gilt für alle Regeln')}</span></div>
      <h3>${t('Funktionen')}</h3><div class="row"><button type="button" data-newscene>${t('＋ Szene …')}</button>
        <span class="muted small">${t('eigene Szene anlegen und im Szenen-Editor einstellen – sie kommt als Auslöser (Lautstärke) und als Kachel dazu')}</span></div><table class="astable mgtable" data-kind="fn"><tbody>${prop.functions.map((f, i) => `<tr data-f="${i}">
        <td><input type="checkbox" data-fon ${f.on ? 'checked' : ''} aria-label="${t('anlegen')}"></td>
        <td>${kindIcon[f.kind]}</td><td><input data-fname value="${esc(f.name)}" maxlength="60" aria-label="${t('Name')}"></td>
        <td class="small muted">${kindName[f.kind]}${f.kind === 'matrix' ? ` · ${esc(f.algorithm)} <select data-fgroup aria-label="${t('Gruppe')}">${groups.map((g) => `<option value="${esc(g.key)}" ${g.key === f.group ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}
          <span class="asstrip">${f.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span></td></tr>`).join('')}</tbody></table>
      <h3>${t('Auslöser (Licht nach Musik)')}</h3><table class="astable mgtable" data-kind="tr"><tbody>${prop.triggers.map((tr, i) => `<tr data-t="${i}">
        <td><input type="checkbox" data-ton ${tr.on ? 'checked' : ''} aria-label="${t('anlegen')}"></td>
        <td><select data-tband aria-label="${t('Pegel')}">${Array.from({ length: bands + 1 }, (_, b) => `<option value="${b}" ${b === tr.band ? 'selected' : ''}>${barName(b, bands)}</option>`).join('')}</select></td>
        <td><select data-tfn aria-label="${t('Funktion')}">${target(tr.fn)}</select></td>
        <td><select data-tact aria-label="${t('Art')}"><option value="trigger" ${tr.action === 'trigger' ? 'selected' : ''}>${t('an ab Schwelle')}</option><option value="fader" ${tr.action === 'fader' ? 'selected' : ''}>${t('Helligkeit')}</option></select></td>
        <td class="nowrap">${tr.action === 'fader' ? '<span class="muted">–</span>' : `<input type="number" class="tiny" data-tmin min="0" max="255" value="${tr.min}" aria-label="${t('untere Schwelle')}"> – <input type="number" class="tiny" data-tmax min="1" max="255" value="${tr.max}" aria-label="${t('obere Schwelle')}">`}</td></tr>`).join('')}</tbody></table>
      <h3>${t('Bedienen-Seite')}</h3><div class="row"><label class="aschk"><input type="checkbox" data-pon ${prop.page.on ? 'checked' : ''}> ${t('neue Seite anlegen:')}</label>
        <input data-pname value="${esc(prop.page.name)}" maxlength="40" aria-label="${t('Name der Seite')}">
        <span class="muted small">${t('mit der Kachel „Licht nach Musik“ (an/aus, Pegel) und je einer Kachel pro Funktion')}</span></div>`;
    summary();
  }
  /** Anzahl der Bänder ändern: Auslöser mit ihrer Rolle (Bass, Mitten, Höhen) neu zuordnen; von Hand gewählte Bänder bleiben, höchstens
   *  auf das letzte Band begrenzt (Lautstärke = 0 bleibt) */
  function setBands(n) {
    if (!BANDS.includes(n) || n === prop.bands) return;
    for (const tr of prop.triggers) {
      if (tr.role && tr.band === bandIndex(tr.role, prop.bands)) tr.band = bandIndex(tr.role, n);
      else tr.band = Math.min(tr.band, n);
    }
    prop.bands = state.bands = n;
  }
  function summary() {
    const r = resolveLive(prop);
    q('[data-info]').textContent = [tn(r.functions.length, '1 Funktion', '{n} Funktionen'), tn(r.triggers.length, '1 Auslöser', '{n} Auslöser'), r.page ? t('1 Seite') : ''].filter(Boolean).join(' · ');
    q('[data-next]').disabled = !r.functions.length && !r.triggers.length && !r.page;
  }

  function renderResult(body) {
    const r = result;
    body.innerHTML = `<div class="mgresult"><p><b>${t('✓ Eingerichtet.')}</b> ${esc([tn(r.rec.functions.length, '1 Funktion', '{n} Funktionen'), tn(r.rec.bars.length, '1 Auslöser', '{n} Auslöser'), r.rec.page ? t('Seite „{name}“', { name: r.pageName }) : ''].filter(Boolean).join(' · '))}</p>
      <p class="muted small">${t('„Licht nach Musik“ ist eingeschaltet. Feinheiten: Einrichten › Audio & Video › Licht nach Musik. Tipp: erst mit echter Musik die Schwellen nachstellen.')}</p>
      <div class="row">${r.rec.page && hooks.showPage ? `<button type="button" class="primary" data-gopage>${t('▸ Zur Seite „{name}“', { name: esc(r.pageName) })}</button>` : ''}
        <button type="button" data-undo>${t('↶ Rückgängig')}</button></div></div>`;
  }

  async function next() {
    if (step < 3) {
      if (step === 2 && !st.show?.fixtures?.length) { q('[data-info]').textContent = t('Im Projekt gibt es noch keine Lampen.'); return; }
      if (step === 2 && state.lamps && !state.lamps.length) { q('[data-info]').textContent = t('Bitte mindestens eine Lampe wählen.'); return; }
      step++; render(); return;
    }
    if (busy) return;
    busy = true; q('[data-next]').disabled = true;
    try {
      const r = resolveLive(prop);
      const out = await applyLive(ctx, r, { groupKeys: state.groups, lampIds: state.lamps, adopt, onStep: (n) => { q('[data-info]').textContent = t('Lege „{name}“ an …', { name: n }); } });
      result = { ...out, pageName: r.page?.name || '' };
      if (audio.previewOn) await api.call('audio.input.preview', { on: false }).catch(() => {});
      banner(t('Licht nach Musik eingerichtet.')); setTimeout(() => banner(''), 4000);
      render();
    } catch (e) {
      q('[data-info]').textContent = e.message === 'no-lamps' ? t('Keine passenden Lampen in den gewählten Gruppen.') : t('Fehler: {error} – nichts wurde angelegt.', { error: e.message });
    } finally { busy = false; q('[data-next]').disabled = false; }
  }

  /** „＋ Szene“: Szene in Farbe 1 auf den gewählten Lampen anlegen, im Szenen-Editor (Schublade) einstellen, dann zurück hierher */
  async function newScene() {
    const name = await uiPrompt(t('Name der neuen Szene:'), t('Musik: eigene Szene'));
    if (!name?.trim()) return;
    try {
      const sc = await createScene(ctx, name.trim(), lampsFor(st, state.groups, state.lamps), [state.palette[0]], 255);
      adopt.push(sc.id);
      fns.push({ id: sc.id, name: sc.name, type: 'Scene' });
      prop.triggers.push({ key: 't' + prop.triggers.length + 'x', on: true, role: 'volume', band: 0, fn: sc.id, action: 'trigger', min: 120, max: 175 });
      prop.page.items.push(sc.id);
      if (ctx.openSceneDrawer) {
        dlg.close();
        ctx.openSceneDrawer(sc.id, { title: sc.name, hint: t('Szene für „Licht nach Musik“ einstellen – „Fertig“ führt zurück zum Assistenten.'),
          onClose: () => { if (!dlg.open) dlg.showModal(); render(); } });
      } else render();
    } catch (err) { q('[data-info]').textContent = err.message === 'no-lamps' ? t('Keine passenden Lampen in den gewählten Gruppen.') : err.message; }
  }

  dlg.addEventListener('click', async (e) => {
    if (e.target.closest('[data-close]')) { dlg.close(); return; }
    if (e.target.closest('[data-back]')) { step = Math.max(0, step - 1); render(); return; }
    if (e.target.closest('[data-next]')) { next(); return; }
    const g = e.target.closest('[data-goto]'); if (g && !g.disabled) { step = Number(g.dataset.goto); render(); return; }
    if (e.target.closest('[data-undo]')) {
      try { await undoRun(ctx, result.rec); banner(t('Zurückgenommen – alles vom Assistenten Angelegte ist wieder weg.')); setTimeout(() => banner(''), 4000); dlg.close(); }
      catch (err) { q('[data-info]').textContent = err.message; }
      return;
    }
    if (e.target.closest('[data-newscene]')) { newScene(); return; }
    if (e.target.closest('[data-gopage]')) { dlg.close(); hooks.showPage(result.rec.page.layout, result.rec.page.page); return; }
    if (handlePickers(e, state)) render();
  });
  dlg.addEventListener('change', (e) => {
    if (handlePickers(e, state)) { if (!e.target.matches('[data-lamp]')) render(); return; }
    if (!prop || step !== 3) return;
    const el = e.target;
    const fr = el.closest('tr[data-f]'), tr = el.closest('tr[data-t]');
    if (fr) {
      const f = prop.functions[Number(fr.dataset.f)];
      if (el.matches('[data-fon]')) f.on = el.checked;
      if (el.matches('[data-fname]')) f.name = el.value.trim().slice(0, 60) || f.name;
      if (el.matches('[data-fgroup]')) f.group = el.value;
    } else if (tr) {
      const x = prop.triggers[Number(tr.dataset.t)];
      if (el.matches('[data-ton]')) x.on = el.checked;
      if (el.matches('[data-tband]')) x.band = Number(el.value);
      if (el.matches('[data-tfn]')) x.fn = /^\d+$/.test(el.value) ? Number(el.value) : el.value;
      if (el.matches('[data-tact]')) { x.action = el.value; if (x.action === 'fader') { x.min = 0; x.max = 255; } else { x.min = 120; x.max = 180; } }
      if (el.matches('[data-tmin]')) x.min = Math.max(0, Math.min(255, Number(el.value) || 0));
      if (el.matches('[data-tmax]')) x.max = Math.max(1, Math.min(255, Number(el.value) || 1));
      if (x.min > x.max) x.min = x.max;
    } else if (el.matches('[data-bands]')) { setBands(Number(el.value)); renderProposal(q('[data-body]')); return; }
    else if (el.matches('[data-pon]')) prop.page.on = el.checked;
    else if (el.matches('[data-pname]')) prop.page.name = el.value.trim().slice(0, 40) || prop.page.name;
    if (el.matches('[data-fname], [data-tact], [data-fon]')) renderProposal(q('[data-body]')); else summary();
  });
  dlg.addEventListener('close', () => { if (audio.previewOn) api.call('audio.input.preview', { on: false }).catch(() => {}); });

  return {
    async open() {
      if (!api.can('technician')) { ctx.askLogin?.(); return; }
      const groups = colorGroups(st);
      state = { st, mood: 'mid', palName: 'party', palette: [...PALETTES.party], groups: groups.map((g) => g.key), lamps: null };
      step = 0; prop = null; result = null; adopt = [];
      [fns, audioCfg] = await Promise.all([api.call('function.list').then((l) => l.filter((f) => !['Audio', 'Video', 'Show'].includes(f.type))).catch(() => []),
        api.call('project.extra.get', { key: 'audioTriggers' }).then((r) => r.value).catch(() => null)]);
      state.bands = BANDS.includes(audioCfg?.bands) ? audioCfg.bands : 4;   // wie eingestellt, sonst 4
      render();
      dlg.showModal();
    },
  };
}
