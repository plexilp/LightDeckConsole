// LightDeck Console – Einrichtungs-Assistent „🪄 In 5 Minuten zum Licht“: Raum → Lampen → Anschluss → Adressen → Gruppen & Stimmungen →
// Test. Alles wird erst nach der Vorschau übernommen; das Projekt bleibt danach ungespeichert („Verwerfen“ oder mit Namen speichern).
// Neue Datei für LightDeck Console (Apache-2.0). Freigabe: Notion „Paket 2“, Ideen-Sammlung 3 Nr. 1. Rechnung: js/core/rigplan.js
// (Adressen, Plätze, Gruppen) und js/core/moodpacks.js (Grundstimmungen, über js/moodpack.js).
//
// API: fixture.list, function.list, project.info, project.new, project.extra.set („simulator“: Raum und Plätze), library.search/modes/
// definition.get/definition.store (eigener Gerätetyp „Moving Head“), fixture.add, group.create, io.get, io.dmxusb.get, io.universe.add,
// io.output.set, fixture.identify, project.save, fixture.remove/group.delete (Verwerfen ohne Admin-Rechte).
// Das Foto vom Typenschild bleibt im Browser (Objekt-URL, kein Hochladen, keine Texterkennung).
import { t, tn } from './i18n.js';
import { planAddresses, overlaps, placeLamps, groupPlan, ZONES } from './core/rigplan.js';
import { packFor, applyPack, chooserHtml, itemsHtml, lampSummary } from './moodpack.js';
import { chosenItems } from './core/moodpacks.js';
import { openEnvDialog } from './envdialog.js';
import { ROOMS, roomsByCat, roomParams, buildRoom } from '../sim/rooms.js';
import { normalizeVenue, venueForSave } from '../sim/venue.js';
import { parseQxf } from '../sim/qxf.js';
import { createFixture, parseLayout, normalizeFixture } from '../sim/fixtures.js';
import { buildCustomQxf } from '../sim/qlcexport.js';
import { loadShow } from './show.js';
import { uiConfirm } from './uidialog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STEPS = () => [t('Raum'), t('Lampen'), t('Anschluss'), t('Adressen'), t('Gruppen & Stimmungen'), t('Test')];
const ZONE_LABEL = () => ({ front: t('vorne (Frontlicht)'), back: t('hinten / über der Bühne'), wall: t('an den Wänden'), floor: t('am Boden') });

/** „weiß ich nicht“: allgemeine Gerätetypen mit Erklärung, welchen Modus man an der Lampe einstellt */
export const GENERIC = () => ({
  rgbpar: { label: t('RGB-PAR (Farbe)'), text: t('Runde LED-Lampe, die Farben mischt. An der Lampe den 3-Kanal-Modus einstellen (Anzeige oft „3CH“ oder „d3“).'),
    manufacturer: 'Generic', model: 'Generic RGB', mode: 'RGB', zone: 'back' },
  rgbw: { label: t('RGBW-PAR (Farbe + Weiß)'), text: t('LED-Lampe mit eigener weißer LED. 4-Kanal-Modus einstellen („4CH“).'),
    manufacturer: 'Generic', model: 'Generic RGBW', mode: 'RGBW', zone: 'front' },
  dimmer: { label: t('Dimmer / Halogen (nur hell–dunkel)'), text: t('Lampe ohne Farbe, z. B. Halogen-Scheinwerfer am Dimmer-Pack. 1 Kanal je Lampe.'),
    manufacturer: 'Generic', model: 'Generic Dimmer', mode: '', channels: 1, zone: 'front' },
  moving: { label: t('Moving Head (beweglich)'), text: t('Beweglicher Kopf mit Farbe. Eingestellt wird ein häufiger 12-Kanal-Modus (Pan, Tilt, Dimmer, RGBW, Zoom) – bei Bedarf später den genauen Typ wählen.'),
    preset: 'wash', zone: 'back' },
});

/**
 * @param {{api, st, $, esc, banner, canSetup}} ctx
 * @param {{lampFind, ready, moodPack, showArea, setupArea, chooseAutoLayout: () => void, projects}} o
 */
export function mountRigWizard(ctx, o) {
  const { api, st, banner } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgRig'; dlg.className = 'rigdlg'; dlg.dataset.ac = 'room';
  dlg.setAttribute('aria-labelledby', 'rwTitle');
  document.body.append(dlg);
  const back = document.createElement('button');
  back.type = 'button'; back.id = 'rwBack'; back.className = 'rwback'; back.hidden = true; back.dataset.ac = 'room';
  back.textContent = '🪄 ' + t('Zurück zum Assistenten');
  document.body.append(back);
  back.addEventListener('click', () => { back.hidden = true; reopen(); });

  let s = null;   // Zustand des Laufs
  let seq = 0;
  const fresh = () => ({ step: 0, env: { key: 'empty' }, types: [], kind: 'dmx', q: '', hits: [], hitsTotal: 0, generic: false, photo: '',
    conn: 'artnet', usb: null, io: null, pack: 'service', palette: '', on: {}, groupsOn: {}, applying: false, applied: null, tests: {}, err: '',
    previewShow: null, plan: null, groups: [], saved: '' });

  // ---------------------------------------------------------------- Vorschau-Lampen (Kanäle aus der Gerätedefinition)
  const defCache = new Map();
  async function simTemplate(ty) {
    if (ty.preset) return createFixture(ty.preset);
    if (ty.model === 'Generic Dimmer') return normalizeFixture({ type: 'custom', channels: parseLayout(Array.from({ length: ty.channels || 1 }, () => 'dimmer').join(',')), lampColor: '#ffc27a' });
    const k = ty.manufacturer + '\u0000' + ty.model;
    if (!defCache.has(k)) defCache.set(k, api.call('library.definition.get', { manufacturer: ty.manufacturer, model: ty.model }).then((r) => parseQxf(r.xml)).catch(() => null));
    const def = await defCache.get(k);
    if (!def) return normalizeFixture({ type: 'custom', channels: parseLayout(Array.from({ length: ty.channels || 1 }, () => 'other').join(',')) });
    let mi = def.modes.findIndex((m) => m.name === ty.mode);
    if (mi < 0) mi = 0;
    return normalizeFixture({ ...def.build(mi) });
  }
  /** Adressen, Plätze, Vorschau-Show (Lampen mit Platzhalter-IDs), Gruppen */
  async function computePlan() {
    const my = ++seq;
    const [list, fns, info] = await Promise.all([api.call('fixture.list').catch(() => []), api.call('function.list').catch(() => []), api.call('project.info').catch(() => ({}))]);
    const replace = list.length > 0 || fns.length > 0;
    const used = info.pool ? [{ universe: info.pool, address: 1, channels: 512 }] : [];
    const plan = planAddresses(s.types.map((ty) => ({ key: ty.key, name: ty.name, channels: ty.channels, count: ty.count })), { used });
    const pos = placeLamps(plan.lamps.map((l) => ({ zone: s.types.find((ty) => ty.key === l.key).zone })), s.env.venue || null);
    const fixtures = [];
    for (let i = 0; i < plan.lamps.length; i++) {
      const l = plan.lamps[i], ty = s.types.find((x) => x.key === l.key);
      const tpl = await simTemplate(ty);
      fixtures.push(normalizeFixture({ ...tpl, id: 'rw' + i, qlcId: i, name: l.name, universe: l.universe, address: l.address, ...pos[i] }));
    }
    const lampsForGroups = plan.lamps.map((l, i) => { const ty = s.types.find((x) => x.key === l.key); return { id: 'rw' + i, name: l.name, typeKey: ty.key, typeName: ty.short, zone: ty.zone, x: pos[i].x }; });
    const groups = groupPlan(lampsForGroups, t);
    if (my !== seq) return;
    s.plan = { ...plan, pos, replace, overlaps: overlaps(plan.lamps) };
    s.groups = groups;
    const venue = normalizeVenue(s.env.venue || null);
    s.previewShow = { fixtures, venue, groups: groups.filter((g) => s.groupsOn[g.key] !== false).map((g, i) => ({ id: 'rg' + i, name: g.name, fixtures: g.fixtures, qlcGid: i })) };
  }

  // ---------------------------------------------------------------- Zeichnen
  function stepsBar() {
    return `<ol class="rwsteps" aria-label="${esc(t('Schritte'))}">${STEPS().map((n, i) => `<li class="${i === s.step ? 'on' : i < s.step ? 'done' : ''}" ${i === s.step ? 'aria-current="step"' : ''}>
      <span class="rwn" aria-hidden="true">${i < s.step ? '✓' : i + 1}</span><span class="rwl">${esc(n)}</span></li>`).join('')}</ol>`;
  }
  function typeRow(ty, i) {
    const zones = ZONE_LABEL();
    return `<li class="rwtype" data-rwtype="${i}"><div class="rwtname"><b translate="no">${esc(ty.name)}</b><small class="muted">${esc(ty.desc)}</small></div>
      ${ty.modes?.length > 1 ? `<label class="rwmode"><span class="sr">${esc(t('Modus'))}</span><select data-rwk="mode" aria-label="${esc(t('Modus'))}">${ty.modes.map((m) => `<option value="${esc(m.name)}" ${m.name === ty.mode ? 'selected' : ''}>${esc(tn(m.channels, '{name} (1 Kanal)', '{name} ({n} Kanäle)', { name: m.name }))}</option>`).join('')}</select></label>` : `<span class="small muted rwmode">${esc(tn(ty.channels, '1 Kanal', '{n} Kanäle'))}</span>`}
      <span class="rwcount"><button type="button" data-rwcnt="-1" aria-label="${esc(t('eine weniger'))}">−</button><input type="number" inputmode="numeric" min="1" max="64" value="${ty.count}" data-rwk="count" aria-label="${esc(t('Anzahl'))}"><button type="button" data-rwcnt="1" aria-label="${esc(t('eine mehr'))}">＋</button></span>
      <label class="rwzone"><span class="sr">${esc(t('Wo hängen sie?'))}</span><select data-rwk="zone" aria-label="${esc(t('Wo hängen sie?'))}">${ZONES.map((z) => `<option value="${z}" ${z === ty.zone ? 'selected' : ''}>${esc(zones[z])}</option>`).join('')}</select></label>
      <button type="button" class="rwdel" data-rwdel="${i}" aria-label="${esc(t('„{name}“ entfernen', { name: ty.name }))}" title="${esc(t('Entfernen'))}">✕</button></li>`;
  }
  function bodyRoom() {
    const r = s.env.key !== 'empty' ? ROOMS[s.env.key] : null;
    return `<p>${esc(t('Wo hängt das Licht? Wähle einen Raum, der deinem ähnelt – Maße lassen sich mit Reglern anpassen. Daraus ergeben sich die Plätze der Lampen im Raumbild.'))}</p>
      <div class="rwroom"><span class="rwbig" aria-hidden="true">${r ? '🏛' : '▭'}</span><div><b data-rwroom>${esc(r ? r.label : t('Ohne Raum (einfache Bühne)'))}</b>
        <small class="muted">${esc(r ? r.desc : t('Der Raum kann später unter Raum › Möbel & Raum gewählt werden.'))}</small></div></div>
      <div class="row wrap"><button type="button" class="primary" data-rwenv>🏛 ${esc(r ? t('Raum anpassen …') : t('Raum wählen …'))}</button>${r ? `<button type="button" data-rwnoenv>${esc(t('Ohne Raum'))}</button>` : ''}</div>
      <h3 class="rwh">${esc(t('Schnell wählen'))}</h3>
      ${roomsByCat().map(([, label, list]) => `<p class="small muted rwcat">${esc(label)}</p><div class="rwrooms">${list.map(([k, x]) => `<button type="button" data-rwroompick="${esc(k)}" class="${s.env.key === k ? 'on' : ''}" aria-pressed="${s.env.key === k}" title="${esc(x.desc)}">${esc(x.label)}</button>`).join('')}</div>`).join('')}`;
  }
  function bodyLamps() {
    const gen = GENERIC();
    const hits = s.hits.map((h, i) => `<button type="button" data-rwhit="${i}"><b translate="no">${esc(h.model)}</b> <small translate="no">${esc(h.manufacturer)}${h.user ? ' · ' + esc(t('eigene')) : ''}</small></button>`).join('')
      + (s.hitsTotal > s.hits.length ? `<p class="muted small">${esc(t('{n} Treffer – Suche eingrenzen', { n: s.hitsTotal }))}</p>` : '')
      + (s.q && !s.hits.length ? `<p class="muted small">${esc(t('Nichts gefunden – andere Schreibweise oder „Weiß ich nicht“.'))}</p>` : '');
    return `<p>${esc(t('Welche Lampen hast du? Suche nach Hersteller oder Modell (steht auf dem Typenschild), gib die Anzahl an und wo sie hängen.'))}</p>
      <ul class="rwtypes">${s.types.map(typeRow).join('') || `<li class="muted small rwnone">${esc(t('Noch keine Lampen gewählt.'))}</li>`}</ul>
      <div class="rwfind">
        <div class="rwsearch">
          <div class="row rwkind" role="tablist" aria-label="${esc(t('Art'))}"><button type="button" role="tab" aria-selected="${s.kind === 'dmx'}" data-rwkind="dmx">DMX</button><button type="button" role="tab" aria-selected="${s.kind === 'smart'}" data-rwkind="smart">🏠 ${esc(t('Smart Home'))}</button></div>
          <input type="search" data-rwq value="${esc(s.q)}" placeholder="${esc(t('🔍 Hersteller oder Modell, z. B. „Stairville PAR“'))}" aria-label="${esc(t('Lampe suchen'))}" autocomplete="off">
          <div class="rwhits" aria-live="polite">${hits}</div>
          <button type="button" class="linkbtn" data-rwgeneric aria-expanded="${s.generic}">🤷 ${esc(t('Weiß ich nicht'))}</button>
          ${s.generic ? `<div class="rwgeneric">${Object.entries(gen).map(([k, g]) => `<button type="button" data-rwgen="${k}"><b>${esc(g.label)}</b><small class="muted">${esc(g.text)}</small></button>`).join('')}</div>` : ''}
        </div>
        <div class="rwphoto">
          <label class="rwphotobtn"><input type="file" accept="image/*" capture="environment" data-rwphoto hidden>📷 ${esc(t('Foto vom Typenschild'))}</label>
          ${s.photo ? `<img src="${esc(s.photo)}" alt="${esc(t('Foto vom Typenschild'))}" data-rwimg><button type="button" class="linkbtn" data-rwnophoto>✕ ${esc(t('Foto weg'))}</button>` : ''}
          <small class="muted">${esc(t('Nur zum Ablesen von Hersteller und Modell neben der Suche – das Foto bleibt auf diesem Gerät.'))}</small>
        </div>
      </div>`;
  }
  function bodyConn() {
    const plugs = new Set((s.io?.plugins || []).filter((p) => p.outputs?.length).map((p) => p.name));
    const usbN = s.usb?.adapters?.length || 0;
    const opt = (k, icon, label, text, avail = true) => `<label class="rwconn${s.conn === k ? ' on' : ''}${avail ? '' : ' off'}"><input type="radio" name="rwconn" value="${k}" ${s.conn === k ? 'checked' : ''} ${avail ? '' : 'disabled'}>
      <span class="rwbig" aria-hidden="true">${icon}</span><span><b>${esc(label)}</b><small class="muted">${esc(text)}</small></span></label>`;
    const canIo = api.can('admin');
    return `<p>${esc(t('Wie kommt das Signal zu den Lampen?'))}</p>
      <div class="rwconns" role="radiogroup" aria-label="${esc(t('Anschluss'))}">
      ${opt('usb', '🔌', t('USB-DMX-Adapter'), usbN ? tn(usbN, '1 Adapter erkannt ✓', '{n} Adapter erkannt ✓') : t('Kein Adapter erkannt – einstecken und „Neu suchen“.'), plugs.has('DMX USB'))}
      ${opt('artnet', '🌐', 'Art-Net', t('Netzwerk-Knoten oder Lampen mit Netzwerkanschluss (Art-Net).'), plugs.has('ArtNet'))}
      ${opt('sacn', '🌐', 'sACN (E1.31)', t('Netzwerk nach E1.31, z. B. größere Pulte und Knoten.'), plugs.has('E1.31'))}
      ${opt('smart', '🏠', t('Smart Home (Philips Hue)'), t('Hue-Lampen über die Bridge – Koppeln auf der Seite Smart Home.'), plugs.has('Smart Home'))}
      ${opt('none', '⏸', t('Später einrichten'), t('Erst alles vorbereiten, Ausgang danach unter DMX & Eingänge wählen.'))}
      </div>
      <div class="row wrap">${s.conn === 'usb' ? `<button type="button" data-rwrescan ${canIo ? '' : 'disabled'}>↻ ${esc(t('Neu suchen'))}</button>` : ''}
        ${s.conn === 'smart' ? `<button type="button" data-rwsmart>🏠 ${esc(t('Hue koppeln …'))} ↗</button>` : ''}</div>
      ${canIo ? '' : `<p class="small muted">${esc(t('Den Ausgang stellen nur Admins ein – er wird dann übersprungen.'))}</p>`}`;
  }
  function addrTable(plan) {
    return `<table class="fxtable rwaddr"><thead><tr><th>${esc(t('Lampe'))}</th><th>${esc(t('Universe'))}</th><th>${esc(t('Adresse an der Lampe'))}</th><th>${esc(t('Kanäle'))}</th></tr></thead><tbody>
      ${plan.lamps.map((l) => `<tr><td translate="no">${esc(l.name)}</td><td>${l.universe}</td><td><b class="rwad">${String(l.address).padStart(3, '0')}</b></td><td>${l.address}–${l.address + l.channels - 1}</td></tr>`).join('')}</tbody></table>`;
  }
  function bodyAddr() {
    const p = s.plan;
    if (!p) return `<p class="muted">⟳ ${esc(t('Rechne …'))}</p>`;
    return `<p>${esc(t('Die Adressen sind fortlaufend und überschneiden sich nicht. Stell an jeder Lampe die Startadresse ein (Anzeige oft „A001“ oder „d001“) – und den Modus mit der genannten Kanalzahl.'))}</p>
      ${p.overlaps.length || !p.ok ? `<p class="bad">${esc(t('Zu viele Kanäle – bitte weniger Lampen.'))}</p>` : `<p class="small ok" data-rwnooverlap>✓ ${esc(tn(p.lamps.length, '1 Lampe, Adressen ohne Überschneidung', '{n} Lampen, Adressen ohne Überschneidung'))}${p.universes > 1 ? ' · ' + esc(tn(p.universes, '1 Universe', '{n} Universes')) : ''}</p>`}
      ${addrTable(p)}
      <div class="row"><button type="button" data-rwprint>🖨 ${esc(t('Adressliste drucken'))}</button></div>`;
  }
  function bodyMoods() {
    const sh = s.previewShow;
    if (!sh) return `<p class="muted">⟳ ${esc(t('Rechne …'))}</p>`;
    const pack = packFor(sh, s.pack, s.palette, null);
    s.palette = pack.palette;
    s.packPreview = pack;
    return `<h3 class="rwh">👥 ${esc(t('Gruppen'))}</h3><p class="small muted">${esc(t('Nach Lampentyp und Platz im Raum – für Fader, Schnellzugriff und RGB-Muster.'))}</p>
      <div class="rwgroups">${s.groups.map((g) => `<label class="mpitem"><input type="checkbox" data-rwgroup="${esc(g.key)}" ${s.groupsOn[g.key] === false ? '' : 'checked'}><span class="mptext"><span class="mpname" translate="no">${esc(g.name)}</span><small class="muted">${esc(tn(g.fixtures.length, '1 Lampe', '{n} Lampen'))}</small></span></label>`).join('') || `<p class="muted small">${esc(t('Keine Gruppen nötig.'))}</p>`}</div>
      <h3 class="rwh">✨ ${esc(t('Grundstimmungen'))}</h3>
      ${chooserHtml(s.pack, s.palette, 'rw')}
      <p class="small mpsum">${esc(t('Für deine Lampen: {list}', { list: lampSummary(pack) }))}</p>
      <div class="mplist">${itemsHtml(sh, pack, s.on, 'rw')}</div>
      <p class="small muted">🎛 ${esc(t('Zum Bedienen: Layout „Automatisch“ mit Seiten für Stimmungen, Abläufe, Effekte und Gruppen.'))}</p>
      ${s.plan?.replace ? `<p class="small warn">⚠ ${esc(t('Das laufende Projekt wird dabei ersetzt (nicht gespeicherte Änderungen gehen verloren).'))}</p>` : ''}`;
  }
  function bodyTest() {
    const a = s.applied;
    if (!a) return `<p class="muted">⟳ ${esc(t('Lege an …'))}</p><p class="small" data-rwprog aria-live="polite"></p>`;
    const okN = Object.values(s.tests).filter((v) => v === 'ok').length;
    return `<div class="rdall ok" data-rwapplied="1"><span class="rdbig" aria-hidden="true">✓</span><div><b>${esc(t('Eingerichtet!'))}</b>
      <p class="small muted">${esc([tn(a.fixtures.length, '1 Lampe', '{n} Lampen'), tn(a.groups.length, '1 Gruppe', '{n} Gruppen'), a.functions ? tn(a.functions, '1 Stimmung/Effekt', '{n} Stimmungen/Effekte') : ''].filter(Boolean).join(' · '))}${a.output ? ' · ' + esc(t('Ausgang: {name}', { name: a.output })) : ''}</p></div></div>
      ${a.warn ? `<p class="small warn">⚠ ${esc(a.warn)}</p>` : ''}
      <h3 class="rwh">💡 ${esc(t('Leuchtet die richtige?'))}</h3>
      <p class="small muted">${esc(t('Tippe 💡 – die Lampe blinkt. Leuchtet die richtige, ✓ tippen; sonst ✗ (dann Adresse und Modus an der Lampe prüfen).'))}</p>
      <ul class="rwtests">${a.fixtures.map((f) => `<li class="${s.tests[f.id] || ''}" data-rwfx="${f.id}"><span class="rwtn" translate="no"><b>${esc(f.name)}</b><small class="muted">U${f.universe} · ${esc(t('Adresse {a}', { a: String(f.address).padStart(3, '0') }))}</small></span>
        <button type="button" data-rwblink="${f.id}" title="${esc(t('Blinken lassen'))}" aria-label="${esc(t('„{name}“ blinken lassen', { name: f.name }))}">💡</button>
        <button type="button" data-rwok="${f.id}" aria-pressed="${s.tests[f.id] === 'ok'}" aria-label="${esc(t('Richtig'))}">✓</button><button type="button" data-rwbad="${f.id}" aria-pressed="${s.tests[f.id] === 'bad'}" aria-label="${esc(t('Falsch'))}">✗</button>
        ${s.tests[f.id] === 'bad' ? `<small class="warn rwhint">${esc(t('Adresse {a} und Modus mit {n} Kanälen an der Lampe einstellen. Stimmt beides, Kabel und Ausgang prüfen.', { a: String(f.address).padStart(3, '0'), n: f.channels }))}</small>` : ''}</li>`).join('')}</ul>
      <p class="small muted">${esc(t('{ok} von {n} bestätigt', { ok: okN, n: a.fixtures.length }))}</p>
      <div class="row wrap"><button type="button" data-rwalltest>🔎 ${esc(t('Alle nacheinander blinken'))}</button><button type="button" data-rwready>✓ ${esc(t('Bereit für die Veranstaltung?'))}</button></div>
      <h3 class="rwh">💾 ${esc(t('Behalten oder verwerfen'))}</h3>
      <p class="small muted">${esc(t('Das Projekt ist noch nicht gespeichert. Mit Namen speichern – oder alles verwerfen und neu anfangen.'))}</p>
      <div class="row wrap rwsave"><input data-rwname value="${esc(s.saved || t('Meine Lichtanlage'))}" maxlength="60" aria-label="${esc(t('Name des Projekts'))}">
        <button type="button" class="primary" data-rwsave>💾 ${esc(t('Speichern'))}</button>${s.saved ? `<span class="ok small" data-rwsaved>✓ ${esc(t('gespeichert'))}</span>` : ''}<span class="grow"></span>
        <button type="button" class="danger" data-rwdiscard>↶ ${esc(t('Verwerfen'))}</button></div>`;
  }
  function render() {
    const bodies = [bodyRoom, bodyLamps, bodyConn, bodyAddr, bodyMoods, bodyTest];
    const last = s.step === 4, test = s.step === 5;
    const canNext = s.step !== 1 || s.types.length > 0;
    const scroll = dlg.querySelector('.rwbody')?.scrollTop || 0;
    dlg.innerHTML = `<form method="dialog"><div class="rwhead"><h2 id="rwTitle">🪄 ${esc(t('In 5 Minuten zum Licht'))}</h2>${stepsBar()}</div>
      <div class="rwbody" data-rwstep="${s.step}">${bodies[s.step]()}</div>
      <p class="small bad rwerr" aria-live="polite">${esc(s.err)}</p>
      <div class="row rwbtns">${test ? `<span class="grow"></span><button value="ok" class="primary" data-rwdone ${s.applied ? '' : 'disabled'}>${esc(t('Fertig'))}</button>`
        : `<button value="cancel" class="rwcancel">${esc(t('Abbrechen'))}</button><span class="grow"></span>${s.step ? `<button type="button" data-rwprev aria-label="${esc(t('Zurück'))}">◀<span class="rwlbl"> ${esc(t('Zurück'))}</span></button>` : ''}
        ${last ? `<button type="button" class="primary" data-rwapply ${s.previewShow && !s.applying ? '' : 'disabled'}>✓ ${esc(t('Übernehmen'))}</button>`
          : `<button type="button" class="primary" data-rwnext ${canNext ? '' : 'disabled'}>${esc(t('Weiter'))} ▶</button>`}`}</div></form>`;
    const b = dlg.querySelector('.rwbody'); if (b && scroll) b.scrollTop = scroll;
  }

  // ---------------------------------------------------------------- Lampen
  let qTimer = null;
  async function search() {
    const my = ++seq;
    const q = s.q.trim();
    if (!q && s.kind === 'dmx') { s.hits = []; s.hitsTotal = 0; rerenderHits(); return; }
    try {
      const r = await api.call('library.search', { q, limit: 40, smarthome: s.kind === 'smart' });
      if (my !== seq) return;
      s.hits = r.items; s.hitsTotal = r.total;
    } catch (e) { s.err = e.message; }
    rerenderHits();
  }
  function rerenderHits() {
    if (s.step !== 1) return;
    const input = dlg.querySelector('[data-rwq]'), pos = input?.selectionStart;
    const had = document.activeElement === input;
    render();
    const n = dlg.querySelector('[data-rwq]');
    if (had && n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) { /* */ } }
  }
  let nextKey = 1;
  function addType(ty) {
    const same = s.types.find((x) => x.manufacturer === ty.manufacturer && x.model === ty.model && x.mode === ty.mode && x.preset === ty.preset);
    if (same) { same.count = Math.min(64, same.count + 1); return; }
    const moving = ty.moving;
    const zone = ty.zone || (moving ? 'back' : s.types.length ? 'back' : 'front');
    s.types.push({ key: 'ty' + nextKey++, count: 2, zone, ...ty });
  }
  async function pickHit(h) {
    try {
      const m = await api.call('library.modes', { manufacturer: h.manufacturer, model: h.model });
      const modes = m.modes || [];
      // Vorgabe: der Modus mit den meisten Kanälen bis 16 (meist der „normale“), sonst der erste
      const best = modes.filter((x) => x.channels <= 16).sort((a, b) => b.channels - a.channels)[0] || modes[0];
      if (!best) throw new Error(t('Kein Modus gefunden'));
      addType({ manufacturer: m.manufacturer, model: m.model, mode: best.name, channels: best.channels, modes, name: m.model, short: m.model,
        desc: `${m.manufacturer} · ${m.type || ''}`.trim(), moving: /moving/i.test(m.type || ''), smart: !!h.smarthome, zone: h.smarthome ? 'wall' : undefined });
      s.q = ''; s.hits = []; s.hitsTotal = 0;
    } catch (e) { s.err = e.message; }
    render();
  }
  function pickGeneric(k) {
    const g = GENERIC()[k];
    if (g.preset) {
      const tpl = createFixture(g.preset);
      addType({ preset: g.preset, name: t('Moving Head'), short: t('Moving Heads'), desc: g.text, channels: tpl.channels.length, moving: true, zone: g.zone, generic: k });
    } else {
      addType({ manufacturer: g.manufacturer, model: g.model, mode: g.mode, channels: g.channels || ({ RGB: 3, RGBW: 4 })[g.mode] || 1,
        name: g.label.replace(/\s*\(.*\)$/, ''), short: g.label.replace(/\s*\(.*\)$/, ''), desc: g.text, zone: g.zone, generic: k });
    }
    render();
  }

  // ---------------------------------------------------------------- Anschluss
  async function loadIo() {
    const [io, usb] = await Promise.all([api.call('io.get').catch(() => null), api.call('io.dmxusb.get').catch(() => null)]);
    s.io = io; s.usb = usb;
    const has = (n) => !!io?.plugins?.some((p) => p.name === n && p.outputs?.length);
    // kluge Vorgabe: USB-Adapter steckt → USB; sonst Art-Net; Smart-Home-Lampen gewählt → Smart Home
    if (!s.connTouched) {
      if (s.types.length && s.types.every((ty) => ty.smart) && has('Smart Home')) s.conn = 'smart';
      else if (usb?.adapters?.length && has('DMX USB')) s.conn = 'usb';
      else if (has('ArtNet')) s.conn = 'artnet';
      else if (has('E1.31')) s.conn = 'sacn';
      else s.conn = 'none';
    }
  }
  const PLUGIN = { usb: 'DMX USB', artnet: 'ArtNet', sacn: 'E1.31', smart: 'Smart Home' };

  // ---------------------------------------------------------------- Drucken
  function printList() {
    const p = s.plan; if (!p) return;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t('Adressliste'))}</title><style>
      body{font:14px system-ui,sans-serif;margin:24px;color:#000} h1{font-size:20px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:6px 8px;text-align:left}
      td:nth-child(3){font-size:18px;font-weight:700}</style></head><body><h1>${esc(t('Adressliste'))}</h1>
      <p>${esc(t('Stell an jeder Lampe die Startadresse ein (Anzeige oft „A001“ oder „d001“) – und den Modus mit der genannten Kanalzahl.'))}</p>
      <table><thead><tr><th>${esc(t('Lampe'))}</th><th>${esc(t('Universe'))}</th><th>${esc(t('Adresse an der Lampe'))}</th><th>${esc(t('Kanäle'))}</th><th>${esc(t('Modus'))}</th></tr></thead><tbody>
      ${p.lamps.map((l) => { const ty = s.types.find((x) => x.key === l.key); return `<tr><td>${esc(l.name)}</td><td>${l.universe}</td><td>${String(l.address).padStart(3, '0')}</td><td>${l.address}–${l.address + l.channels - 1}</td><td>${esc(ty?.mode || tn(l.channels, '1 Kanal', '{n} Kanäle'))}</td></tr>`; }).join('')}
      </tbody></table></body></html>`;
    let ifr = document.getElementById('rwPrint');
    if (!ifr) { ifr = document.createElement('iframe'); ifr.id = 'rwPrint'; ifr.title = t('Adressliste'); ifr.setAttribute('aria-hidden', 'true'); ifr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px'; document.body.append(ifr); }
    ifr.onload = () => { try { ifr.contentWindow.print(); } catch (_) { banner(t('Drucken nicht möglich.'), 'bad'); } };
    ifr.srcdoc = html;
  }

  // ---------------------------------------------------------------- Übernehmen
  const prog = (txt) => { const el = dlg.querySelector('[data-rwprog]'); if (el) el.textContent = txt; };
  async function apply() {
    await computePlan();
    const p = s.plan;
    if (!p || p.overlaps.length || !p.ok) { s.err = t('Zu viele Kanäle – bitte weniger Lampen.'); render(); return; }
    if (p.replace) {
      if (!api.can('admin')) { s.err = t('Das Projekt ist nicht leer – ein neues Projekt beginnen dürfen nur Admins.'); render(); return; }
      if (!(await uiConfirm(t('Das laufende Projekt wird ersetzt – nicht gespeicherte Änderungen gehen verloren. Fortfahren?'), { danger: true, ok: t('Ersetzen') }))) return;
    }
    s.applying = true; s.err = ''; s.step = 5; s.applied = null; render();
    const made = { fixtures: [], groups: [], functions: 0, output: '', warn: '', pack: null, newProject: false };
    try {
      if (p.replace) { prog(t('Neues Projekt …')); await api.call('project.new'); made.newProject = true; }
      const venue = s.env.venue ? venueForSave(normalizeVenue(s.env.venue)) : null;
      // eigener Gerätetyp für „Moving Head (weiß ich nicht)“
      for (const ty of s.types.filter((x) => x.preset)) {
        const def = buildCustomQxf(createFixture(ty.preset));
        prog(t('Gerätetyp „{name}“ …', { name: ty.name }));
        await api.call('library.definition.store', { filename: def.filename, xml: def.xml });
        Object.assign(ty, { manufacturer: def.manufacturer, model: def.model, mode: def.mode });
      }
      // Universes
      const info = await api.call('project.info');
      for (let u = info.universes || 1; u < p.universes; u++) await api.call('io.universe.add', {});
      // Lampen
      const sim = {};
      for (let i = 0; i < p.lamps.length; i++) {
        const l = p.lamps[i], ty = s.types.find((x) => x.key === l.key);
        prog(t('Lampe {n} von {total}: {name}', { n: i + 1, total: p.lamps.length, name: l.name }));
        const r = await api.call('fixture.add', { manufacturer: ty.manufacturer, model: ty.model, mode: ty.mode || '', name: l.name, universe: l.universe, address: l.address,
          ...(ty.model === 'Generic Dimmer' ? { channels: ty.channels || 1 } : {}) });
        const f = r.fixtures[0];
        made.fixtures.push({ id: f.id, name: f.name, universe: l.universe, address: l.address, channels: l.channels, preview: 'rw' + i });
        const pos = p.pos[i];
        sim[String(f.id)] = { x: pos.x, y: pos.y, z: pos.z, mount: pos.mount, target: pos.target };
      }
      prog(t('Plätze im Raum …'));
      await api.call('project.extra.set', { key: 'simulator', value: { ...(venue ? { venue } : {}), fixtures: sim } });
      // Gruppen
      const idOf = new Map(made.fixtures.map((f) => [f.preview, f.id]));
      for (const g of s.groups.filter((x) => s.groupsOn[x.key] !== false)) {
        prog(t('Gruppe „{name}“ …', { name: g.name }));
        const r = await api.call('group.create', { name: g.name, fixtures: g.fixtures.map((x) => idOf.get(x)).filter(Number.isInteger) });
        made.groups.push(r.id);
      }
      // Ausgang
      if (s.conn !== 'none' && api.can('admin')) {
        const plug = s.io?.plugins?.find((x) => x.name === PLUGIN[s.conn] && x.outputs?.length);
        if (plug) {
          const line = plug.outputs[0].line;
          for (let u = 1; u <= p.universes; u++) await api.call('io.output.set', { universe: u, index: 0, plugin: plug.name, line });
          made.output = plug.name === 'ArtNet' ? 'Art-Net' : plug.name;
        } else made.warn = t('Ausgang nicht gefunden – bitte unter Einrichten › DMX & Eingänge wählen.');
      }
      // Grundstimmungen (aus dem frisch geladenen Projekt: echte IDs)
      const chosen = s.packPreview ? chosenItems(s.packPreview, s.on) : [];
      if (chosen.length) {
        prog(t('Grundstimmungen …'));
        const { show } = await loadShow(api);
        const pack = packFor(show, s.pack, s.palette, null);
        const r = await applyPack(ctx, pack, s.on, { onStep: (n) => prog(t('Lege „{name}“ an …', { name: n })) });
        made.functions = r.rec.functions.length; made.pack = r.rec;
      }
      o.chooseAutoLayout?.();
      s.applied = made;
      window.dispatchEvent(new Event('ldc:rigwizard'));
    } catch (e) {
      s.err = t('Fehler: {error}', { error: e.message });
      s.applied = made.fixtures.length ? made : null;
      if (!s.applied) s.step = 4;
    } finally { s.applying = false; }
    render();
  }
  async function discard() {
    if (!(await uiConfirm(t('Alles verwerfen, was der Assistent angelegt hat?'), { danger: true, ok: t('Verwerfen') }))) return;
    const a = s.applied;
    try {
      if (api.can('admin')) await api.call('project.new');
      else {
        if (a?.pack) { const { undoPack } = await import('./moodpack.js'); await undoPack(ctx, a.pack); }
        for (const g of a?.groups || []) await api.call('group.delete', { id: g }).catch(() => {});
        for (const f of a?.fixtures || []) await api.call('fixture.remove', { id: f.id }).catch(() => {});
      }
      banner(t('Verworfen – das Projekt ist wieder leer.')); setTimeout(() => banner(''), 4000);
      dlg.close();
      s = null;
    } catch (e) { s.err = e.message; render(); }
  }

  // ---------------------------------------------------------------- Ereignisse
  async function goStep(n) {
    s.err = '';
    if (n === 2 && !s.io) await loadIo();
    s.step = n;
    if (n >= 3) { s.plan = null; s.previewShow = null; render(); await computePlan(); }
    render();
    dlg.querySelector('.rwbody')?.scrollTo?.(0, 0);
  }
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || !s) return;
    const d = b.dataset;
    if (b.hasAttribute('data-rwnext')) { await goStep(s.step + 1); dlg.querySelector('[data-rwnext], [data-rwapply]')?.focus(); return; }
    if (b.hasAttribute('data-rwprev')) { await goStep(s.step - 1); return; }
    if (b.hasAttribute('data-rwapply')) { await apply(); return; }
    if (b.hasAttribute('data-rwenv')) {
      const env = await openEnvDialog({ mode: 'new', key: s.env.key });
      if (env) s.env = env;
      render(); return;
    }
    if (b.hasAttribute('data-rwnoenv')) { s.env = { key: 'empty' }; render(); return; }
    if (d.rwroompick) { const k = d.rwroompick, params = roomParams(k); s.env = { key: k, params, venue: buildRoom(k, params) }; render(); return; }
    if (d.rwkind) { s.kind = d.rwkind; s.hits = []; s.hitsTotal = 0; render(); search(); return; }
    if (d.rwhit !== undefined) { await pickHit(s.hits[Number(d.rwhit)]); return; }
    if (b.hasAttribute('data-rwgeneric')) { s.generic = !s.generic; render(); return; }
    if (d.rwgen) { pickGeneric(d.rwgen); return; }
    if (b.hasAttribute('data-rwnophoto')) { URL.revokeObjectURL(s.photo); s.photo = ''; render(); return; }
    if (d.rwdel !== undefined) { s.types.splice(Number(d.rwdel), 1); render(); return; }
    if (d.rwcnt) { const i = Number(b.closest('[data-rwtype]').dataset.rwtype); s.types[i].count = Math.max(1, Math.min(64, s.types[i].count + Number(d.rwcnt))); render(); return; }
    if (b.hasAttribute('data-rwrescan')) { await api.call('io.dmxusb.rescan').catch(() => {}); s.connTouched = false; await loadIo(); render(); return; }
    if (b.hasAttribute('data-rwsmart')) { dlg.close(); back.hidden = false; o.showArea('setup'); o.setupArea.showSub('smart'); return; }
    if (b.hasAttribute('data-rwprint')) { printList(); return; }
    if (d.rwpack) { s.pack = d.rwpack; s.palette = ''; s.on = {}; render(); return; }
    if (d.rwpal) { s.palette = d.rwpal; render(); return; }
    if (d.rwblink) { api.call('fixture.identify', { id: Number(d.rwblink), blinks: 4 }).catch((err) => { s.err = err.message; render(); }); return; }
    if (d.rwok || d.rwbad) { const id = Number(d.rwok || d.rwbad); s.tests[id] = d.rwok ? 'ok' : 'bad'; render(); return; }
    if (b.hasAttribute('data-rwalltest')) { dlg.close(); back.hidden = false; o.lampFind.start('test'); return; }
    if (b.hasAttribute('data-rwready')) { dlg.close(); back.hidden = false; o.ready.open(); return; }
    if (b.hasAttribute('data-rwsave')) {
      const name = dlg.querySelector('[data-rwname]').value.trim();
      if (!name) return;
      try { const r = await api.call('project.save', { name }); s.saved = r.name || name; } catch (err) { s.err = err.message; }
      render(); return;
    }
    if (b.hasAttribute('data-rwdiscard')) { await discard(); return; }
  });
  dlg.addEventListener('input', (e) => {
    if (!s) return;
    if (e.target.matches('[data-rwq]')) { s.q = e.target.value; clearTimeout(qTimer); qTimer = setTimeout(search, 220); }
  });
  dlg.addEventListener('change', (e) => {
    if (!s) return;
    const el = e.target;
    if (el.matches('[data-rwphoto]')) {
      const file = el.files?.[0]; if (!file) return;
      if (s.photo) URL.revokeObjectURL(s.photo);
      s.photo = URL.createObjectURL(file); render(); return;
    }
    if (el.name === 'rwconn') { s.conn = el.value; s.connTouched = true; render(); return; }
    if (el.dataset.rwgroup) { s.groupsOn[el.dataset.rwgroup] = el.checked; computePlan().then(() => { if (s?.step === 4) render(); }); return; }
    if (el.dataset.rwitem) { s.on[el.dataset.rwitem] = el.checked; return; }
    const row = el.closest('[data-rwtype]');
    if (row) {
      const ty = s.types[Number(row.dataset.rwtype)];
      if (el.dataset.rwk === 'count') ty.count = Math.max(1, Math.min(64, Math.round(Number(el.value)) || 1));
      if (el.dataset.rwk === 'zone') ty.zone = el.value;
      if (el.dataset.rwk === 'mode') { const m = ty.modes.find((x) => x.name === el.value); if (m) { ty.mode = m.name; ty.channels = m.channels; } }
      render();
    }
  });

  function reopen() {
    if (!s) return open();
    if (s.step === 2) loadIo().then(() => { if (s) render(); });
    render();
    if (!dlg.open) dlg.showModal();
  }
  /** @param {{fresh?: boolean}} [opts] */
  function open(opts = {}) {
    back.hidden = true;
    if (!s || opts.fresh || s.applied) s = fresh();
    render();
    if (!dlg.open) dlg.showModal();
  }
  return { open, reopen, get state() { return s; }, get dialog() { return dlg; } };
}

/** leeres Projekt? (keine Lampen, keine Funktionen) – dann bietet die Oberfläche den Assistenten an */
export async function projectEmpty(api) {
  const [fx, fn] = await Promise.all([api.call('fixture.list').catch(() => null), api.call('function.list').catch(() => null)]);
  return !!fx && !!fn && !fx.length && !fn.length;
}
