// LightDeck Console – Druckansicht (auch „Als PDF speichern“ im Druckdialog des Browsers):
// Patchliste je Universe, Gruppen, Abläufe mit Notizen, Szenen, Paletten.
// Neue Datei für LightDeck Console (Apache-2.0). Nur lesende API-Aufrufe.
import { t, locale, lang } from './i18n.js';
import { splitNote, lineupLine } from './core/notecore.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const secs = (ms) => (ms >= 4294967294 ? '∞' : `${Math.round(ms / 100) / 10} s`);

/** Daten fürs Drucken sammeln */
export async function collectPrintData(api) {
  const [info, fixtures, groups, functions, palettes, io] = await Promise.all([
    api.call('project.info'), api.call('fixture.list'), api.call('group.list').catch(() => []),
    api.call('function.list'), api.call('palette.list').catch(() => []), api.call('io.get').catch(() => null)]);
  const chasers = await Promise.all(functions.filter((f) => f.type === 'Chaser' || f.type === 'Sequence')
    .map((f) => api.call('cue.get', { id: f.id }).catch(() => null)));
  const [songs, fnNotes] = await Promise.all(['songs', 'fnNotes'].map((key) => api.call('project.extra.get', { key }).then((r) => r.value).catch(() => null)));
  return { info, fixtures, groups, functions, palettes, io, chasers: chasers.filter(Boolean), songs: Array.isArray(songs) ? songs : [], fnNotes: fnNotes && typeof fnNotes === 'object' ? fnNotes : {} };
}

/** HTML-Dokument zum Drucken */
export function printHtml(d, parts = { patch: true, groups: true, cues: true, scenes: true }) {
  const title = d.info.name || t('Unbenanntes Projekt');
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
        return `<tr><td class="n">${s.index + 1}</td><td><b>${esc(s.name)}</b></td><td>${sn.title ? `<b>${esc(sn.title)}</b>` : ''}${sn.text ? `<div class="pre">${esc(sn.text)}</div>` : ''}${fnn ? `<div class="pre fnn">📝 ${esc(fnn)}</div>` : ''}</td><td class="n">${secs(s.fadeIn)}</td><td class="n">${secs(s.hold)}</td><td class="n">${secs(s.fadeOut)}</td></tr>`; }).join('')}</tbody></table>`).join(''));
    // Lieder mit Notizen und Besetzung (für Ton und Licht)
    const withNotes = (d.songs || []).filter((x) => (x.notes || '').trim() || (x.lineup || []).length || (x.parts || []).some((p) => (p.notes || '').trim()));
    if (withNotes.length) {
      sec.push(`<h2>${t('Lieder: Notizen und Besetzung')}</h2>` + withNotes.map((x) => `<h3>🎵 ${esc(x.title)}</h3>${(x.notes || '').trim() ? `<p class="pre">${esc(x.notes.trim())}</p>` : ''}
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
    if (d.palettes.length) sec.push(`<h2>${t('Paletten')}</h2><p>` + d.palettes.map((p) => `${p.color ? `<span class="sw" style="background:${esc(p.color)}"></span>` : ''}${esc(p.name)}`).join(' · ') + '</p>');
  }
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)} – LightDeck Console</title><style>
    body { font: 11pt/1.35 system-ui, sans-serif; color: #000; margin: 16mm; }
    h1 { font-size: 18pt; margin: 0; } h2 { font-size: 14pt; margin: 18px 0 6px; border-bottom: 2px solid #000; } h3 { font-size: 12pt; margin: 12px 0 4px; }
    table { border-collapse: collapse; width: 100%; page-break-inside: auto; } tr { page-break-inside: avoid; }
    th, td { border: 1px solid #999; padding: 3px 6px; text-align: left; vertical-align: top; } th { background: #eee; }
    td.n { text-align: right; white-space: nowrap; width: 1%; } .meta { color: #444; margin-bottom: 8px; }
    .pre { white-space: pre-line; margin: 2px 0; } .fnn { color: #444; }
    .sw { display: inline-block; width: 10px; height: 10px; border: 1px solid #000; margin-right: 3px; }
    .noprint { margin: 0 0 12px; } @media print { .noprint { display: none; } body { margin: 0; } }
  </style></head><body>
    <p class="noprint"><button onclick="print()">${t('🖨 Drucken / als PDF speichern')}</button></p>
    <h1>${esc(title)}</h1><p class="meta">${t('LightDeck Console · {n} Geräte · Stand {date}', { n: d.fixtures.length, date: new Date().toLocaleString(locale()) })}</p>
    ${sec.join('\n')}</body></html>`;
}

/** Druckansicht in einem neuen Fenster öffnen */
export async function openPrint(api, banner) {
  const w = window.open('', '_blank');
  if (!w) { banner(t('Bitte Pop-ups für diese Seite erlauben, um die Druckansicht zu öffnen.'), 'bad'); return null; }
  w.document.write(`<p style="font-family:sans-serif">${t('Wird vorbereitet …')}</p>`);
  try {
    const html = printHtml(await collectPrintData(api));
    w.document.open(); w.document.write(html); w.document.close();
    return w;
  } catch (e) { w.close(); banner(t('Druckansicht: {error}', { error: e.message }), 'bad'); return null; }
}
