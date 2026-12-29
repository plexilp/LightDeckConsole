// LightDeck Console – Druckansicht (auch „Als PDF speichern“ im Druckdialog des Browsers).
// Drei Arten (Auswahl im Dialog, printdlg.js):
//   „Ablauf“            ein Ablauf Schritt für Schritt: Titel, Notizen, Funktion, bei Liedern Basis-Szene (Farben je Gruppe), Teile
//                       in Reihenfolge mit ihren Änderungen, Lied-Notizen und Besetzung – dazu Platz für eigene Notizen (Linien/Kasten).
//   „Lied(er)“          ein Lied oder alle Lieder der Bibliothek, Teil für Teil (wie ein Ablauf).
//   „Projekt-Übersicht“ Patchliste je Universe, Gruppen, Abläufe mit Notizen, Szenen/Funktionen, Paletten.
// Neue Datei für LightDeck Console (Apache-2.0). Nur lesende API-Aufrufe.
import { t, tn, locale, lang } from './i18n.js';
import { splitNote, lineupLine } from './core/notecore.js';
import { colorOf } from './core/colorcore.js';
import { ENERGY_STEP } from './core/songcore.js';
import { colorName, KINDS } from './songs.js';
import { ROLE_LABELS } from '../sim/fixtures.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const secs = (ms) => (ms >= 4294967294 ? '∞' : `${Math.round(ms / 100) / 10} s`);
/** Text für CSS content: "…" */
const cssStr = (s) => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/[\n\r]/g, ' ') + '"';

/** Standard-Einstellungen des Druckdialogs */
export const PRINT_DEFAULTS = {
  what: 'cue', cue: '', song: 'all',
  parts: { patch: true, groups: true, cues: true, scenes: true, palettes: true },
  notes: true, lineup: true, base: true, songParts: true, times: true, swatches: true, bw: false,
  space: 'm', spaceStyle: 'lines', notePage: false, songBreak: false, orient: 'portrait', size: 'normal', header: '',
};

/** Daten fürs Drucken sammeln; o.sim = Lampen der Show (st.show.fixtures: qlcId, channels mit role) zum Entschlüsseln der Farben */
export async function collectPrintData(api, o = {}) {
  const [info, fixtures, groups, functions, palettes, io] = await Promise.all([
    api.call('project.info'), api.call('fixture.list'), api.call('group.list').catch(() => []),
    api.call('function.list'), api.call('palette.list').catch(() => []), api.call('io.get').catch(() => null)]);
  const chasers = await Promise.all(functions.filter((f) => f.type === 'Chaser' || f.type === 'Sequence')
    .map((f) => api.call('cue.get', { id: f.id }).catch(() => null)));
  const [songs, fnNotes] = await Promise.all(['songs', 'fnNotes'].map((key) => api.call('project.extra.get', { key }).then((r) => r.value).catch(() => null)));
  const songList = Array.isArray(songs) ? songs : [];
  // Basis-Szenen der Lieder (Farben je Gruppe)
  const baseIds = [...new Set(songList.map((s) => s.base).filter((id) => Number.isInteger(id) && functions.some((f) => f.id === id && f.type === 'Scene')))];
  const scenes = {};
  for (const sc of await Promise.all(baseIds.map((id) => api.call('scene.get', { id }).catch(() => null)))) if (sc) scenes[sc.id] = sc;
  return { info, fixtures, groups, functions, palettes, io, chasers: chasers.filter(Boolean), songs: songList,
    fnNotes: fnNotes && typeof fnNotes === 'object' ? fnNotes : {}, scenes, sim: Array.isArray(o.sim) ? o.sim : [] };
}

// ---------------------------------------------------------------- Farben
/** Name einer Lichtfarbe für den Ausdruck („Warmweiß“, „Kaltweiß“, sonst grob wie im Lied-Editor: „blau“) */
export function lightColorName(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 30) return t('dunkel');
  const sat = (mx - mn) / mx;
  if (sat < 0.12) return t('Weiß');
  if (sat < 0.3 && b >= r) return t('Kaltweiß');
  if (sat < 0.62 && r === mx && g > b && (g - b) / (mx - mn) > 0.35) return t('Warmweiß');   // Farbton ≈ 20–50°, nicht satt
  return colorName(hex);
}
const pct = (v) => `${Math.round((Number(v) || 0) / 2.55)} %`;

/**
 * Farben einer Szene je Gruppe – wie die Karten im Szenen-Editor: jede Lampe in ihrer kleinsten Gruppe (ausdrücklich hinzugefügte
 * Gruppen zuerst), je Gruppe die Farben mit Helligkeit; Lampen ohne Gruppe einzeln.
 * @returns {{ name, items: { hex, level, hasColor, n }[], count }[]}
 */
export function sceneSummary(d, sc) {
  const byFx = new Map();
  for (const v of sc.values || []) { if (!byFx.has(v.fixture)) byFx.set(v.fixture, new Map()); byFx.get(v.fixture).set(v.channel, v.value); }
  for (const id of sc.fixtures || []) if (!byFx.has(id)) byFx.set(id, new Map());
  const groups = d.groups || [];
  const added = (sc.groups || []).map((id) => groups.find((g) => g.id === id)).filter(Boolean);
  const home = new Map();
  for (const id of byFx.keys()) {
    const g = added.find((x) => x.fixtures.includes(id)) || groups.filter((x) => x.fixtures.includes(id)).sort((a, b) => a.fixtures.length - b.fixtures.length)[0];
    if (g) home.set(id, g.id);
  }
  const sim = new Map((d.sim || []).map((f) => [f.qlcId, f]));
  const col = (id) => colorOf(sim.get(id) || { channels: [] }, byFx.get(id) || new Map());
  const summarize = (ids) => {
    const items = [];
    for (const id of ids) {
      const c = col(id), key = (c.hasColor ? c.hex : '-') + '|' + Math.round(c.level / 2.55);
      const it = items.find((x) => x.key === key);
      if (it) it.n++; else items.push({ key, hex: c.hex, level: c.level, hasColor: c.hasColor, n: 1 });
    }
    return items;
  };
  const out = [];
  for (const g of [...added, ...groups.filter((x) => !added.includes(x))]) {
    const ids = g.fixtures.filter((id) => byFx.has(id) && home.get(id) === g.id);
    if (ids.length) out.push({ name: g.name, items: summarize(ids), count: ids.length });
  }
  const fxName = new Map((d.fixtures || []).map((f) => [f.id, f.name]));
  for (const id of byFx.keys()) if (!home.has(id)) out.push({ name: fxName.get(id) || '#' + id, items: summarize([id]), count: 1 });
  return out;
}

// ---------------------------------------------------------------- Bausteine
/** Farbfeld (nur mit „Farbfelder“, nicht im Schwarz-Weiß-Druck) */
const swatch = (hex, o) => (o.swatches && !o.bw ? `<span class="sw" style="background:${esc(hex)}"></span>` : '');
function colorItem(it, o) {
  const lvl = it.level > 0 ? pct(it.level) : t('aus');
  const txt = it.hasColor && it.level > 0 ? `${esc(lightColorName(it.hex))} ${lvl}` : lvl;
  return `<span class="ci">${it.hasColor && it.level > 0 ? swatch(it.hex, o) : ''}${txt}${it.n > 1 && it.many ? ` <small>(${it.n})</small>` : ''}</span>`;
}
/** Basis-Szene: Name und je Gruppe die Farben („Alle RGB: ■ Warmweiß 70 %“) */
function baseHtml(d, s, o) {
  const fn = d.functions.find((f) => f.id === s.base);
  if (!fn) return `<div class="kv"><span class="k">${t('Basis')}</span><span class="v muted">${t('– keine –')}</span></div>`;
  const sc = d.scenes?.[s.base];
  const rows = sc ? sceneSummary(d, sc) : [];
  return `<div class="kv"><span class="k">${t('Basis')}</span><span class="v"><b>${esc(fn.name)}</b>${rows.length ? `<ul class="grp">${rows.map((r) => {
    for (const it of r.items) it.many = r.items.length > 1;
    return `<li><span class="gn">${esc(r.name)}:</span> ${r.items.map((it) => colorItem(it, o)).join(' · ')}</li>`;
  }).join('')}</ul>` : ''}</span></div>`;
}
/** Zusammenfassung der Änderungen eines Teils gegenüber der Basis – wie im Lied-Editor („+20 % · Altar gold“) */
export function partSummary(d, p) {
  const fmtE = (e) => `${e > 0 ? '+' : '−'}${Math.abs(e) * ENERGY_STEP} %`;
  const target = (c) => (c.group !== undefined && c.group !== null ? ((d.groups || []).find((g) => g.id === c.group)?.name || t('(fehlt)')) : tn((c.fixtures || []).length, '1 Lampe', '{n} Lampen'));
  const out = [];
  const e = Number(p.changes?.energy) || 0;
  if (e) out.push(fmtE(e));
  for (const c of p.changes?.colors || []) out.push(`${target(c)} ${lightColorName(c.hex)}`);
  for (const c of p.changes?.energies || []) if (Number(c.energy)) out.push(`${target(c)} ${fmtE(Number(c.energy))}`);
  for (const c of p.changes?.chans || []) out.push(`${target(c)} ${ROLE_LABELS[c.role] || c.role} ${c.value}`);
  for (const id of p.effects || []) { const f = d.functions.find((x) => x.id === id); if (f) out.push(f.name); }
  return out.length ? out.join(' · ') : t('wie Basis');
}
const partName = (p) => p.name || KINDS[p.kind]?.label || t('Teil');
const pre = (s, cls = '') => (String(s || '').trim() ? `<div class="pre ${cls}">${esc(String(s).trim())}</div>` : '');
function lineupHtml(s) {
  const rows = (s.lineup || []).filter((r) => lineupLine(r) || r.note);
  if (!rows.length) return '';
  return `<div class="kv"><span class="k">${t('Besetzung')}</span><span class="v"><table class="lu"><tbody>${rows.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.role)}</td><td>${esc(r.place)}</td><td>${esc(r.note)}</td></tr>`).join('')}</tbody></table></span></div>`;
}
/** Teile in Reihenfolge (eine Zeile je Teil mit Änderungen, Überblendzeit und Notiz; Wiederholungen ohne Notiz) */
function partsHtml(d, s, o) {
  const order = (s.order || []).map((id) => (s.parts || []).find((p) => p.id === id)).filter(Boolean);
  if (!order.length) return '';
  const seen = new Set();
  return `<div class="kv"><span class="k">${t('Teile')}</span><span class="v"><ol class="parts">${order.map((p) => {
    const again = seen.has(p.id); seen.add(p.id);
    return `<li>${o.bw ? '' : `<span class="pk" style="background:${esc(p.color || KINDS[p.kind]?.color || '#888')}"></span>`}<b>${esc(partName(p))}</b>${again ? ` <small class="muted">(${t('Wiederholung')})</small>` : ''}
      <span class="chg">– ${esc(partSummary(d, p))}</span>${o.times ? ` <small class="tm">· ${t('Überblenden {s}', { s: secs(Number(p.fadeMs) || 0) })}</small>` : ''}
      ${o.notes && !again ? pre(p.notes, 'pn') : ''}</li>`;
  }).join('')}</ol></span></div>`;
}
/** alles zu einem Lied (innerhalb eines Ablauf-Schritts) */
function songInfo(d, s, o) {
  return [o.base ? baseHtml(d, s, o) : '', o.songParts ? partsHtml(d, s, o) : '',
    o.notes && String(s.notes || '').trim() ? `<div class="kv"><span class="k">${t('Notizen')}</span><span class="v">${pre(s.notes)}</span></div>` : '',
    o.lineup ? lineupHtml(s) : ''].join('');
}
const SPACE_LINES = { s: 2, m: 4, l: 7 };
/** Platz für eigene Notizen: Linien oder leerer Kasten */
function spaceHtml(o) {
  const n = SPACE_LINES[o.space] || 0;
  if (!n) return '';
  return o.spaceStyle === 'box' ? `<div class="space box" style="height:${n * 8}mm" aria-label="${t('Platz für Notizen')}"></div>`
    : `<div class="space lines" aria-label="${t('Platz für Notizen')}">${'<div class="ln"></div>'.repeat(n)}</div>`;
}
function notePage(o) {
  const n = o.orient === 'landscape' ? 16 : 26;
  return `<section class="notepage"><h2>${t('Notizen')}</h2><div class="space lines">${'<div class="ln"></div>'.repeat(n)}</div></section>`;
}
/** ein Block: Kopf (Nummer, Titel, Funktion, Zeiten), Inhalt, Notizplatz (quer: rechts daneben) */
function block(no, title, sub, times, body, o, cls = '') {
  const space = spaceHtml(o);
  return `<section class="step ${cls} ${space ? 'hasspace' : ''}"><div class="sbody"><div class="sh"><span class="no">${esc(no)}</span><span class="st">${title}</span>${sub ? `<span class="fn">${sub}</span>` : ''}${times ? `<span class="tm">${times}</span>` : ''}</div>${body}</div>${space}</section>`;
}

/** ein Ablauf Schritt für Schritt */
function cueSheet(d, c, o) {
  const songOf = (id) => d.songs.find((s) => s.chaser === id);
  const own = songOf(c.id);
  if (own) return songSheet(d, own, o);
  let firstSong = true;
  return (c.steps || []).map((s) => {
    const sn = splitNote(s.note), song = songOf(s.function), fnn = (d.fnNotes || {})[String(s.function)];
    const title = song ? `♪ ${esc(song.title || s.name)}` : esc(sn.title || s.name || '–');
    const sub = [sn.title && sn.title !== (song?.title || s.name) && song ? esc(sn.title) : '', !song && sn.title && sn.title !== s.name ? esc(s.name) : ''].filter(Boolean).join(' · ');
    const times = o.times ? `${t('Ein {s}', { s: secs(s.fadeIn) })} · ${t('Halten {s}', { s: secs(s.hold) })}` : '';
    const body = (o.notes ? pre(sn.text, 'sn') + (fnn ? pre(t('Notiz zur Funktion: {text}', { text: fnn }), 'fnn') : '') : '') + (song ? songInfo(d, song, o) : '');
    const brk = song && o.songBreak && !firstSong;
    if (song) firstSong = false;
    return block(s.index + 1, title, sub, times, body, o, (song ? 'song' : '') + (brk ? ' brk' : ''));
  }).join('');
}
/** ein Lied: Kopf (Basis, Notizen, Besetzung), dann Teil für Teil in Reihenfolge */
function songSheet(d, s, o) {
  const head = [o.base ? baseHtml(d, s, o) : '', o.notes && String(s.notes || '').trim() ? `<div class="kv"><span class="k">${t('Notizen')}</span><span class="v">${pre(s.notes)}</span></div>` : '',
    o.lineup ? lineupHtml(s) : ''].join('');
  const order = (s.order || []).map((id) => (s.parts || []).find((p) => p.id === id)).filter(Boolean);
  const seen = new Set();
  const parts = o.songParts ? order.map((p, i) => {
    const again = seen.has(p.id); seen.add(p.id);
    const body = `<div class="chg">${o.bw ? '' : `<span class="pk" style="background:${esc(p.color || KINDS[p.kind]?.color || '#888')}"></span>`}${esc(partSummary(d, p))}</div>${o.notes ? pre(p.notes, 'pn') : ''}`;
    return block(i + 1, `<b>${esc(partName(p))}</b>${again ? ` <small class="muted">(${t('Wiederholung')})</small>` : ''}`, '', o.times ? t('Überblenden {s}', { s: secs(Number(p.fadeMs) || 0) }) : '', body, o);
  }).join('') : '';
  return `<div class="songsheet"><h2>♪ ${esc(s.title)}</h2>${head ? `<div class="songhead">${head}</div>` : ''}${parts || (o.songParts ? '' : spaceHtml(o))}</div>`;
}

/**
 * Spickzettel „wann was drücken“ (Paket 3): eine Zeile je Schritt – Nummer, Hinweis (Notiz bzw. Lied mit Teilen), was zu drücken ist
 * (Start ▶ / Weiter ▶ / läuft von selbst) und die Zeiten. Gedacht zum Ausdrucken für Ehrenamtliche am Pult.
 */
export function cheatSheet(d, c, o) {
  const songOf = (id) => d.songs.find((s) => s.chaser === id);
  const steps = c.steps || [];
  if (!steps.length) return `<p>${t('Dieser Ablauf hat noch keine Schritte.')}</p>`;
  const rows = steps.map((s, i) => {
    const sn = splitNote(s.note), song = songOf(s.function), prev = steps[i - 1];
    const auto = prev && prev.hold < 4294967294;
    const press = i === 0 ? `<b class="key">${t('Start ▶')}</b>` : auto ? `<span class="auto">${t('läuft von selbst nach {s}', { s: secs(prev.hold) })}</span>` : `<b class="key">${t('Weiter ▶')}</b>`;
    const when = [sn.title ? `<b>${esc(sn.title)}</b>` : '', song ? `♪ <b>${esc(song.title || s.name)}</b>` : (!sn.title ? `<b>${esc(s.name || '–')}</b>` : '')].filter(Boolean).join(' · ');
    const order = song ? (song.order || []).map((id) => (song.parts || []).find((p) => p.id === id)).filter(Boolean) : [];
    const parts = order.length ? `<div class="parts">${t('im Lied: {parts} – je Teil „Weiter ▶“', { parts: order.map((p) => esc(partName(p))).join(' → ') })}</div>` : '';
    const note = o.notes && sn.text ? `<div class="pre">${esc(sn.text)}</div>` : '';
    const look = sn.title && s.name && !song ? `<div class="look">→ ${esc(s.name)}</div>` : '';
    const time = o.times ? `${t('Ein {s}', { s: secs(s.fadeIn) })}<br>${s.hold >= 4294967294 ? t('bis „Weiter“') : t('Halten {s}', { s: secs(s.hold) })}` : '';
    return `<tr><td class="no">${i + 1}</td><td>${when}${look}${parts}${note}</td><td class="press">${press}</td>${o.times ? `<td class="tm">${time}</td>` : ''}</tr>`;
  }).join('');
  return `<p class="cheatkeys">${t('◀ Zurück = einen Schritt zurück · ■ Stopp = Ablauf aus · 🆘 Notfall = Rettungs-Stimmung')}</p>
    <table class="cheat"><thead><tr><th>#</th><th>${t('Wann / Hinweis')}</th><th>${t('Drücken')}</th>${o.times ? `<th>${t('Zeit')}</th>` : ''}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** Projekt-Übersicht (wie bisher): Patchliste, Gruppen, Abläufe mit Notizen, Szenen/Funktionen, Paletten */
function overview(d, parts, o) {
  const fxName = new Map(d.fixtures.map((f) => [f.id, f.name]));
  const unis = [...new Set(d.fixtures.map((f) => f.universe))].sort((a, b) => a - b);
  const uniName = (u) => d.io?.universes?.find((x) => x.universe === u)?.name || `Universe ${u}`;
  const sec = [];
  if (parts.patch) {
    sec.push(`<h2>${t('Patchliste')}</h2>` + (unis.map((u) => `<h3>${esc(uniName(u))}</h3><table><thead><tr><th>${t('Adresse')}</th><th>${t('bis')}</th><th>${t('Name')}</th><th>${t('Gerät')}</th><th>${t('Modus')}</th><th>${t('Kanäle')}</th></tr></thead><tbody>${
      d.fixtures.filter((f) => f.universe === u).sort((a, b) => a.address - b.address).map((f) => `<tr><td class="n">${f.address}</td><td class="n">${f.address + f.channels - 1}</td>
        <td><b>${esc(f.name)}</b></td><td>${esc(f.manufacturer)} ${esc(f.model)}</td><td>${esc(f.mode)}</td><td class="n">${f.channels}</td></tr>`).join('')}</tbody></table>`).join('') || `<p>${t('Keine Geräte.')}</p>`));
  }
  if (parts.groups && d.groups.length) {
    sec.push(`<h2>${t('Gruppen')}</h2><table><tbody>` + d.groups.map((g) => `<tr><td><b>${esc(g.name)}</b></td><td>${g.fixtures.map((id) => esc(fxName.get(id) || '#' + id)).join(', ')}</td></tr>`).join('') + '</tbody></table>');
  }
  if (parts.cues && d.chasers.length) {
    sec.push(`<h2>${t('Abläufe')}</h2>` + d.chasers.map((c) => `<h3>${esc(c.name)}</h3><table><thead><tr>${t('<th>#</th><th>Schritt</th><th>Notiz</th><th>Ein</th><th>Halten</th><th>Aus</th>')}</tr></thead><tbody>${
      (c.steps || []).map((s) => { const sn = splitNote(s.note), fnn = (d.fnNotes || {})[String(s.function)];
        return `<tr><td class="n">${s.index + 1}</td><td><b>${esc(s.name)}</b></td><td>${sn.title ? `<b>${esc(sn.title)}</b>` : ''}${sn.text ? `<div class="pre">${esc(sn.text)}</div>` : ''}${fnn ? `<div class="pre fnn">✎ ${esc(fnn)}</div>` : ''}</td><td class="n">${secs(s.fadeIn)}</td><td class="n">${secs(s.hold)}</td><td class="n">${secs(s.fadeOut)}</td></tr>`; }).join('')}</tbody></table>`).join(''));
    // Lieder mit Notizen und Besetzung (für Ton und Licht)
    const withNotes = (d.songs || []).filter((x) => (x.notes || '').trim() || (x.lineup || []).length || (x.parts || []).some((p) => (p.notes || '').trim()));
    if (withNotes.length) {
      sec.push(`<h2>${t('Lieder: Notizen und Besetzung')}</h2>` + withNotes.map((x) => `<h3>♪ ${esc(x.title)}</h3>${(x.notes || '').trim() ? `<p class="pre">${esc(x.notes.trim())}</p>` : ''}
        ${(x.parts || []).filter((p) => (p.notes || '').trim()).map((p) => `<p class="pre"><b>${esc(p.name)}:</b> ${esc(p.notes.trim())}</p>`).join('')}
        ${(x.lineup || []).length ? `<table><thead><tr><th>${t('Name')}</th><th>${t('Instrument / Rolle')}</th><th>${t('Platz')}</th><th>${t('Notiz')}</th></tr></thead><tbody>${x.lineup.filter((r) => lineupLine(r) || r.note).map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.role)}</td><td>${esc(r.place)}</td><td>${esc(r.note)}</td></tr>`).join('')}</tbody></table>` : ''}`).join(''));
    }
  }
  if (parts.scenes) {
    const byType = new Map();
    for (const f of d.functions) byType.set(f.type, [...(byType.get(f.type) || []), f.name]);
    const TYPES = { Scene: t('Szenen'), Chaser: t('Abläufe'), Sequence: t('Sequenzen'), RGBMatrix: t('RGB-Muster'), EFX: t('Bewegungen'), Collection: t('Kollektionen'), Show: t('Shows'), Audio: t('Audio'), Video: t('Video'), Script: t('Skripte') };
    sec.push(`<h2>${t('Funktionen')}</h2><table><tbody>` + [...byType].map(([ty, names]) => `<tr><td><b>${esc(TYPES[ty] || ty)}</b> (${names.length})</td><td>${names.map(esc).join(', ')}</td></tr>`).join('') + '</tbody></table>');
    const fnNotes = Object.entries(d.fnNotes || {}).map(([id, text]) => [d.functions.find((f) => String(f.id) === id), text]).filter(([f, text]) => f && String(text).trim());
    if (fnNotes.length) sec.push(`<h2>${t('Notizen zu Funktionen')}</h2><table><tbody>` + fnNotes.map(([f, text]) => `<tr><td><b>${esc(f.name)}</b></td><td class="pre">${esc(text)}</td></tr>`).join('') + '</tbody></table>');
  }
  if ((parts.palettes ?? parts.scenes) && d.palettes.length) sec.push(`<h2>${t('Paletten')}</h2><p>` + d.palettes.map((p) => `${p.color && !o.bw ? `<span class="sw" style="background:${esc(p.color)}"></span>` : ''}${esc(p.name)}`).join(' · ') + '</p>');
  return sec.join('\n');
}

/**
 * Druck-Dokument (HTML) nach den Einstellungen des Dialogs (PRINT_DEFAULTS).
 * @param {object} opts  what: 'cue'|'song'|'project', cue: Ablauf-ID, song: Lied-ID oder 'all', … ; bar: Knopf „Drucken“ oben (Fenster),
 *   autoPrint: Druckdialog gleich öffnen
 */
export function printDoc(d, opts = {}) {
  const o = { ...PRINT_DEFAULTS, ...opts, parts: { ...PRINT_DEFAULTS.parts, ...(opts.parts || {}) } };
  const project = d.info.name || t('Unbenanntes Projekt');
  const date = new Date().toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  let heading = project, sub = '', body = '';
  if (o.what === 'cue') {
    const c = d.chasers.find((x) => String(x.id) === String(o.cue)) || d.chasers[0];
    if (c) { heading = c.name; sub = project; body = cueSheet(d, c, o) || `<p>${t('Dieser Ablauf hat noch keine Schritte.')}</p>`; } else body = `<p>${t('(kein Ablauf im Projekt)')}</p>`;
  } else if (o.what === 'cheat') {
    const c = d.chasers.find((x) => String(x.id) === String(o.cue)) || d.chasers[0];
    if (c) { heading = t('Spickzettel: {name}', { name: c.name }); sub = project; body = cheatSheet(d, c, o); } else body = `<p>${t('(kein Ablauf im Projekt)')}</p>`;
  } else if (o.what === 'song') {
    const list = o.song === 'all' ? [...d.songs].sort((a, b) => String(a.title).localeCompare(String(b.title), locale(), { numeric: true })) : d.songs.filter((s) => s.id === o.song);
    heading = o.song === 'all' ? t('Lieder') : (list[0]?.title || t('Lieder')); sub = project;
    body = list.map((s, i) => `<div class="${o.songBreak && i ? 'brk' : ''}">${songSheet(d, s, o)}</div>`).join('') || `<p>${t('Noch keine Lieder.')}</p>`;
  } else {
    sub = t('LightDeck Console · {n} Geräte · Stand {date}', { n: d.fixtures.length, date: new Date().toLocaleString(locale()) });
    body = overview(d, o.parts, o);
  }
  if (o.notePage) body += notePage(o);
  const foot = `LightDeck Console · ${project} · ${date}`;
  const big = o.size === 'large';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(heading)} – LightDeck Console</title><style>
    @page { size: A4 ${o.orient === 'landscape' ? 'landscape' : 'portrait'}; margin: 12mm 12mm 14mm;
      @bottom-left { content: ${cssStr(foot)}; font: 8pt system-ui, sans-serif; color: #444; }
      @bottom-right { content: counter(page) " / " counter(pages); font: 8pt system-ui, sans-serif; color: #444; } }
    * { box-sizing: border-box; }
    html { background: #fff; } body { font: ${big ? '13pt/1.4' : '10.5pt/1.35'} system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #000; background: #fff; margin: 12mm; }
    header.doc { border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 8px; display: flex; flex-wrap: wrap; gap: 2px 16px; align-items: baseline; }
    h1 { font-size: ${big ? '20pt' : '17pt'}; margin: 0; } .meta { color: #333; } .free { flex-basis: 100%; font-weight: 600; font-size: 1.1em; }
    h2 { font-size: 1.3em; margin: 14px 0 6px; border-bottom: 2px solid #000; break-after: avoid; } h3 { font-size: 1.12em; margin: 10px 0 4px; break-after: avoid; }
    table { border-collapse: collapse; width: 100%; } tr { break-inside: avoid; }
    th, td { border: 1px solid #888; padding: 2px 6px; text-align: left; vertical-align: top; } th { background: ${o.bw ? '#fff' : '#eee'}; }
    td.n { text-align: right; white-space: nowrap; width: 1%; }
    .pre { white-space: pre-line; margin: 2px 0; } .fnn { color: #333; } .muted { color: #555; }
    .sw { display: inline-block; width: .85em; height: .85em; border: 1px solid #000; margin-right: 3px; vertical-align: -1px; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .pk { display: inline-block; width: .5em; height: 1em; margin-right: 4px; vertical-align: -2px; border: 1px solid #000; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .step { border: 1.5px solid #000; border-radius: 4px; padding: 5px 8px 6px; margin: 0 0 7px; break-inside: avoid; page-break-inside: avoid; }
    .step.song { border-width: 2.5px; } .brk { break-before: page; page-break-before: always; }
    .sh { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
    .no { font-weight: 800; font-size: 1.25em; min-width: 1.6em; } .st { font-weight: 700; font-size: 1.12em; } .fn { color: #333; } .tm { margin-left: auto; color: #333; white-space: nowrap; font-size: .92em; }
    .sn { margin: 2px 0 2px 2.2em; font-weight: 500; } .fnn { margin-left: 2.2em; }
    .kv { display: grid; grid-template-columns: 7.4em 1fr; gap: 6px; margin: 3px 0 0 2.2em; } .k { font-weight: 700; font-size: .88em; text-transform: uppercase; letter-spacing: .02em; color: #222; padding-top: 1px; }
    ul.grp { list-style: none; margin: 1px 0 0; padding: 0; } ul.grp li { margin: 0; } .gn { font-weight: 600; } .ci { white-space: nowrap; }
    ol.parts { margin: 0; padding-left: 1.4em; } ol.parts li { margin: 0 0 1px; } .chg { color: #111; } .pn { margin-left: .2em; font-style: italic; }
    table.lu td { border: none; border-bottom: 1px solid #bbb; padding: 1px 8px 1px 0; } table.lu { width: auto; }
    .songsheet h2 { margin-top: 4px; } .songhead { border: 1.5px solid #000; border-radius: 4px; padding: 4px 8px 6px 0; margin-bottom: 8px; break-inside: avoid; }
    .songsheet .step .chg, .songsheet .step .pn { margin-left: 2.2em; }
    .space.lines { margin: 4px 0 0 2.2em; padding-bottom: 1.5mm; } .space .ln { height: ${big ? '9mm' : '8mm'}; border-bottom: 1px solid #777; }
    .space.box { margin: 6px 0 0 2.2em; border: 1px solid #777; border-radius: 3px; }
    .notepage { break-before: page; page-break-before: always; } .notepage .space { margin-left: 0; }
    ${o.orient === 'landscape' ? `.step.hasspace { display: grid; grid-template-columns: 1fr 38%; gap: 12px; } .step.hasspace > .space { margin: 0; align-self: start; }
      .step.hasspace > .space.box { height: auto !important; min-height: 100%; }` : ''}
    table.cheat { font-size: ${big ? '1.15em' : '1em'}; } table.cheat td { padding: 5px 8px; } table.cheat td.no { font-weight: 800; font-size: 1.4em; width: 1%; text-align: center; }
    table.cheat td.press { width: 22%; white-space: nowrap; } table.cheat .key { display: inline-block; border: 2px solid #000; border-radius: 6px; padding: 2px 10px; font-size: 1.1em; }
    table.cheat .auto { font-style: italic; color: #333; } table.cheat td.tm { width: 1%; white-space: nowrap; font-size: .9em; }
    table.cheat .look, table.cheat .parts { color: #222; font-size: .92em; } .cheatkeys { font-weight: 600; margin: 0 0 6px; }
    .noprint { margin: 0 0 12px; } .noprint button { font-size: 16px; padding: 8px 14px; min-height: 40px; }
    @media print { .noprint { display: none; } body { margin: 0; } }
  </style></head><body>
    ${o.bar ? `<p class="noprint"><button onclick="print()">${t('🖨 Drucken / als PDF speichern')}</button></p>` : ''}
    <header class="doc"><h1>${esc(heading)}</h1>${sub ? `<span class="meta">${esc(sub)}</span>` : ''}${o.what === 'project' ? '' : `<span class="meta">${esc(date)}</span>`}${String(o.header || '').trim() ? `<span class="free">${esc(String(o.header).trim())}</span>` : ''}</header>
    ${body}
    ${o.autoPrint ? '<script>addEventListener("load", () => setTimeout(() => { try { print(); } catch (e) {} }, 300));</script>' : ''}
  </body></html>`;
}

/** Projekt-Übersicht als HTML-Dokument (älterer Aufruf; parts: patch, groups, cues, scenes, palettes) */
export function printHtml(d, parts = { patch: true, groups: true, cues: true, scenes: true }) {
  return printDoc(d, { what: 'project', parts: { patch: false, groups: false, cues: false, scenes: false, ...parts, palettes: parts.palettes ?? !!parts.scenes }, bar: true, notePage: false });
}

/** Druck-Dialog öffnen (Auswahl, Einstellungen, Vorschau); preset z. B. { what: 'project' }, st = Zustand der Seite (Lampen der Show) */
export async function openPrint(api, banner, o = {}) {
  const { openPrintDialog } = await import('./printdlg.js');
  return openPrintDialog(api, banner, o);
}
