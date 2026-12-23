// LightDeck Console – eigene Gerätedefinitionen im Browser anlegen (für Lampen, die nicht in der Bibliothek stehen).
// Neue Datei für LightDeck Console (Apache-2.0). Baut die .qxf mit dem Generator des DMX Simulators (sim/qlcexport.js)
// und legt sie per library.definition.store in die Benutzerbibliothek.
import { ROLE_LABELS, PRESETS, PRESET_LABELS, parseLayout } from '../sim/fixtures.js';
import { buildCustomQxf } from '../sim/qlcexport.js';
import { t, tn } from './i18n.js';
import { uiConfirm } from './uidialog.js';

const MOVING = new Set(['pan', 'tilt', 'panFine', 'tiltFine']);

/** Dateiname, den die API annimmt (einfacher Name auf .qxf) */
export function defFilename(manufacturer, model) {
  const clean = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9._ -]+/g, '-').replace(/-+/g, '-').replace(/^[^A-Za-z0-9]+/, '').trim();
  const base = (clean(manufacturer) + '-' + clean(model)).replace(/^-+|-+$/g, '').slice(0, 70) || 'Eigenes-Geraet';
  return base + '.qxf';
}

/**
 * Baut die Definition: Generator des Simulators, danach Hersteller, Modell, Modus und Kanalnamen eintragen.
 * @param {{manufacturer, model, mode?, type?, beamAngle?, panRange?, tiltRange?, channels: {role, head, name?}[]}} d
 */
export function buildDefinition(d) {
  const f = { type: d.type || 'custom', channels: d.channels.map((c) => ({ role: c.role, head: c.head || 0 })),
    beamAngle: d.beamAngle || 25, zoomMin: d.beamAngle || 10, zoomMax: d.beamAngle || 35, panRange: d.panRange || 540, tiltRange: d.tiltRange || 270 };
  const gen = buildCustomQxf(f);
  const doc = new DOMParser().parseFromString(gen.xml, 'application/xml');
  const set = (tag, text) => { const el = doc.getElementsByTagName(tag)[0]; if (el) el.textContent = text; };
  set('Manufacturer', d.manufacturer); set('Model', d.model); set('Author', 'LightDeck Console');
  // eigene Kanalnamen (eindeutig halten, QLC+ verknüpft Modus und Kanal über den Namen)
  const root = doc.documentElement;
  const chans = [...root.children].filter((e) => e.localName === 'Channel');
  const mode = [...root.children].find((e) => e.localName === 'Mode');
  const used = new Set();
  chans.forEach((el, i) => {
    let name = (d.channels[i].name || '').trim() || el.getAttribute('Name');
    let n = 2; const base = name;
    while (used.has(name.toLowerCase())) name = `${base} (${n++})`;
    used.add(name.toLowerCase());
    el.setAttribute('Name', name);
    const cap = [...el.children].find((c) => c.localName === 'Capability');
    if (cap && el.getAttribute('Preset') === null && !cap.nextElementSibling && cap.getAttribute('Min') === '0') cap.textContent = name;
    const ref = [...mode.children].find((c) => c.localName === 'Channel' && c.getAttribute('Number') === String(i));
    if (ref) ref.textContent = name;
  });
  const modeName = (d.mode || '').trim() || t('{n} Kanal', { n: d.channels.length });
  mode.setAttribute('Name', modeName);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE FixtureDefinition>\n' + new XMLSerializer().serializeToString(root) + '\n';
  return { manufacturer: d.manufacturer, model: d.model, mode: modeName, filename: defFilename(d.manufacturer, d.model), xml };
}

/**
 * Dialog „Eigenes Gerät anlegen“.
 * @param {{api, $, esc, banner}} ctx
 * @param {(def: {manufacturer, model, mode}) => void} onStored  danach z. B. direkt ins Patchen
 */
export function mountFixtureDef(ctx, onStored) {
  const { api, $, esc } = ctx;
  let rows = [];
  const roleOptions = Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  $('#fdTemplate').innerHTML = `<option value="">${t('– leer beginnen –')}</option>`
    + Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(PRESET_LABELS[k] || p.label)}</option>`).join('');

  function render() {
    const multi = rows.some((r) => r.head);
    $('#fdRows').innerHTML = rows.map((r, i) => `<tr data-i="${i}">
      <td class="num">${i + 1}</td>
      <td><select data-k="role" aria-label="${t('Funktion Kanal {n}', { n: i + 1 })}">${roleOptions}</select></td>
      <td><input data-k="name" value="${esc(r.name || '')}" placeholder="${esc(ROLE_LABELS[r.role] || '')}" maxlength="40" aria-label="${t('Name Kanal {n}', { n: i + 1 })}"></td>
      <td><input data-k="head" type="number" min="0" max="64" value="${r.head || 0}" title="${t('Kopf/Segment (0 = ganzes Gerät)')}" aria-label="${t('Kopf Kanal {n}', { n: i + 1 })}" class="tiny"></td>
      <td class="row nowrap"><button type="button" data-act="up" title="${t('nach oben')}" ${i ? '' : 'disabled'}>↑</button><button type="button" data-act="del" title="${t('Kanal entfernen')}">✕</button></td>
    </tr>`).join('') || `<tr><td colspan="5" class="muted">${t('Noch keine Kanäle – unten „＋ Kanal“ oder eine Vorlage wählen.')}</td></tr>`;
    [...$('#fdRows').querySelectorAll('select[data-k="role"]')].forEach((s, i) => { s.value = rows[i].role; });
    const moving = rows.some((r) => MOVING.has(r.role));
    $('#fdMoveWrap').hidden = !moving;
    $('#fdInfo').textContent = tn(rows.length, '1 Kanal', '{n} Kanäle')
      + (multi ? tn(Math.max(...rows.map((r) => r.head || 0)), ', 1 Kopf/Segment', ', {n} Köpfe/Segmente') : '') + (moving ? t(', bewegliches Gerät') : '');
  }

  $('#fdRows').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const r = rows[Number(tr.dataset.i)], k = e.target.dataset.k;
    if (k === 'role') r.role = e.target.value;
    else if (k === 'name') r.name = e.target.value;
    else if (k === 'head') r.head = Math.max(0, Math.min(64, parseInt(e.target.value, 10) || 0));
    render();
  });
  $('#fdRows').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const i = Number(b.closest('tr').dataset.i);
    if (b.dataset.act === 'del') rows.splice(i, 1);
    else if (b.dataset.act === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
    render();
  });
  $('#fdAddCh').onclick = () => {
    if (rows.length >= 512) return;
    const last = rows[rows.length - 1];
    rows.push({ role: last ? 'other' : 'dimmer', head: last?.head || 0, name: '' });
    render();
    $('#fdRows').querySelector('tr:last-child select')?.focus();
  };
  $('#fdTemplate').addEventListener('change', async () => {
    const p = PRESETS[$('#fdTemplate').value];
    if (!p) return;
    if (rows.length && !(await uiConfirm(t('Die bisherigen Kanäle durch die Vorlage ersetzen?'), { danger: true, ok: t('Ersetzen') }))) { $('#fdTemplate').value = ''; return; }
    rows = parseLayout(p.layout).map((c) => ({ ...c, name: '' }));
    if (p.beamAngle) $('#fdBeam').value = p.beamAngle;
    if (!$('#fdModel').value.trim()) $('#fdModel').value = (PRESET_LABELS[$('#fdTemplate').value] || p.label).replace(/\s*\(.*\)$/, '');
    render();
  });

  function open() {
    rows = [];
    $('#fdManu').value = ''; $('#fdModel').value = ''; $('#fdMode').value = ''; $('#fdBeam').value = 25;
    $('#fdPan').value = 540; $('#fdTilt').value = 270; $('#fdTemplate').value = ''; $('#fdMsg').textContent = '';
    render();
    $('#dlgFxDef').showModal();
    $('#fdManu').focus();
  }

  $('#fdSave').onclick = async () => {
    const msg = (text) => { $('#fdMsg').textContent = text; $('#fdMsg').className = 'small bad'; };
    const manufacturer = $('#fdManu').value.trim(), model = $('#fdModel').value.trim();
    if (!manufacturer || !model) return msg(t('Bitte Hersteller und Modell eintragen.'));
    if (!rows.length) return msg(t('Bitte mindestens einen Kanal anlegen.'));
    const heads = rows.filter((r) => r.head);
    if (heads.length && heads.length !== rows.length && rows.some((r) => !r.head && r.role !== 'dimmer' && !MOVING.has(r.role) && r.role !== 'ptSpeed' && r.role !== 'strobe'))
      return msg(t('Bei Geräten mit Köpfen/Segmenten: Farbkanäle bitte jeweils einem Kopf zuordnen (Spalte „Kopf“).'));
    try {
      const hits = await api.call('library.search', { q: model, limit: 200 });
      if (hits.items.some((h) => h.manufacturer.toLowerCase() === manufacturer.toLowerCase() && h.model.toLowerCase() === model.toLowerCase()))
        return msg(t('„{name}“ gibt es schon in der Bibliothek. Bitte einen anderen Modellnamen wählen (z. B. mit „v2“).', { name: `${manufacturer} ${model}` }));
      const def = buildDefinition({ manufacturer, model, mode: $('#fdMode').value, beamAngle: Number($('#fdBeam').value) || 25,
        panRange: Number($('#fdPan').value) || 540, tiltRange: Number($('#fdTilt').value) || 270, channels: rows });
      await api.call('library.definition.store', { filename: def.filename, xml: def.xml });
      $('#dlgFxDef').close('ok');
      onStored?.(def);
    } catch (e) { msg(e.code === 'forbidden' ? t('Eigene Geräte anlegen darf nur ein Admin.') : e.message); }
  };

  return { open };
}
