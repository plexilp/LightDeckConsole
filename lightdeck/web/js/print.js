// LightDeck Console – Druckansicht (auch „Als PDF speichern“ im Druckdialog des Browsers):
// Patchliste je Universe, Gruppen, Abläufe mit Notizen, Szenen, Paletten.
// Neue Datei für LightDeck Console (Apache-2.0). Nur lesende API-Aufrufe.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const secs = (ms) => (ms >= 4294967294 ? '∞' : `${Math.round(ms / 100) / 10} s`);

/** Daten fürs Drucken sammeln */
export async function collectPrintData(api) {
  const [info, fixtures, groups, functions, palettes, io] = await Promise.all([
    api.call('project.info'), api.call('fixture.list'), api.call('group.list').catch(() => []),
    api.call('function.list'), api.call('palette.list').catch(() => []), api.call('io.get').catch(() => null)]);
  const chasers = await Promise.all(functions.filter((f) => f.type === 'Chaser' || f.type === 'Sequence')
    .map((f) => api.call('cue.get', { id: f.id }).catch(() => null)));
  return { info, fixtures, groups, functions, palettes, io, chasers: chasers.filter(Boolean) };
}

/** HTML-Dokument zum Drucken */
export function printHtml(d, parts = { patch: true, groups: true, cues: true, scenes: true }) {
  const title = d.info.name || 'Unbenanntes Projekt';
  const fxName = new Map(d.fixtures.map((f) => [f.id, f.name]));
  const unis = [...new Set(d.fixtures.map((f) => f.universe))].sort((a, b) => a - b);
  const uniName = (u) => d.io?.universes?.find((x) => x.universe === u)?.name || `Universe ${u}`;
  const sec = [];
  if (parts.patch) {
    sec.push('<h2>Patchliste</h2>' + (unis.map((u) => `<h3>${esc(uniName(u))}</h3><table><thead><tr><th>Adresse</th><th>bis</th><th>Name</th><th>Gerät</th><th>Modus</th><th>Kanäle</th></tr></thead><tbody>${
      d.fixtures.filter((f) => f.universe === u).sort((a, b) => a.address - b.address).map((f) => `<tr><td class="n">${f.address}</td><td class="n">${f.address + f.channels - 1}</td>
        <td><b>${esc(f.name)}</b></td><td>${esc(f.manufacturer)} ${esc(f.model)}</td><td>${esc(f.mode)}</td><td class="n">${f.channels}</td></tr>`).join('')}</tbody></table>`).join('') || '<p>Keine Geräte.</p>'));
  }
  if (parts.groups && d.groups.length) {
    sec.push('<h2>Gruppen</h2><table><tbody>' + d.groups.map((g) => `<tr><td><b>${esc(g.name)}</b></td><td>${g.fixtures.map((id) => esc(fxName.get(id) || '#' + id)).join(', ')}</td></tr>`).join('') + '</tbody></table>');
  }
  if (parts.cues && d.chasers.length) {
    sec.push('<h2>Abläufe</h2>' + d.chasers.map((c) => `<h3>${esc(c.name)}</h3><table><thead><tr><th>#</th><th>Schritt</th><th>Notiz</th><th>Ein</th><th>Halten</th><th>Aus</th></tr></thead><tbody>${
      (c.steps || []).map((s) => `<tr><td class="n">${s.index + 1}</td><td><b>${esc(s.name)}</b></td><td>${esc(s.note)}</td><td class="n">${secs(s.fadeIn)}</td><td class="n">${secs(s.hold)}</td><td class="n">${secs(s.fadeOut)}</td></tr>`).join('')}</tbody></table>`).join(''));
  }
  if (parts.scenes) {
    const byType = new Map();
    for (const f of d.functions) byType.set(f.type, [...(byType.get(f.type) || []), f.name]);
    const TYPES = { Scene: 'Szenen', Chaser: 'Abläufe', Sequence: 'Sequenzen', RGBMatrix: 'RGB-Muster', EFX: 'Bewegungen', Collection: 'Kollektionen', Show: 'Shows', Audio: 'Audio', Video: 'Video', Script: 'Skripte' };
    sec.push('<h2>Funktionen</h2><table><tbody>' + [...byType].map(([t, names]) => `<tr><td><b>${esc(TYPES[t] || t)}</b> (${names.length})</td><td>${names.map(esc).join(', ')}</td></tr>`).join('') + '</tbody></table>');
    if (d.palettes.length) sec.push('<h2>Paletten</h2><p>' + d.palettes.map((p) => `${p.color ? `<span class="sw" style="background:${esc(p.color)}"></span>` : ''}${esc(p.name)}`).join(' · ') + '</p>');
  }
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(title)} – LightDeck Console</title><style>
    body { font: 11pt/1.35 system-ui, sans-serif; color: #000; margin: 16mm; }
    h1 { font-size: 18pt; margin: 0; } h2 { font-size: 14pt; margin: 18px 0 6px; border-bottom: 2px solid #000; } h3 { font-size: 12pt; margin: 12px 0 4px; }
    table { border-collapse: collapse; width: 100%; page-break-inside: auto; } tr { page-break-inside: avoid; }
    th, td { border: 1px solid #999; padding: 3px 6px; text-align: left; vertical-align: top; } th { background: #eee; }
    td.n { text-align: right; white-space: nowrap; width: 1%; } .meta { color: #444; margin-bottom: 8px; }
    .sw { display: inline-block; width: 10px; height: 10px; border: 1px solid #000; margin-right: 3px; }
    .noprint { margin: 0 0 12px; } @media print { .noprint { display: none; } body { margin: 0; } }
  </style></head><body>
    <p class="noprint"><button onclick="print()">🖨 Drucken / als PDF speichern</button></p>
    <h1>${esc(title)}</h1><p class="meta">LightDeck Console · ${d.fixtures.length} Geräte · Stand ${new Date().toLocaleString('de-DE')}</p>
    ${sec.join('\n')}</body></html>`;
}

/** Druckansicht in einem neuen Fenster öffnen */
export async function openPrint(api, banner) {
  const w = window.open('', '_blank');
  if (!w) { banner('Bitte Pop-ups für diese Seite erlauben, um die Druckansicht zu öffnen.', 'bad'); return null; }
  w.document.write('<p style="font-family:sans-serif">Wird vorbereitet …</p>');
  try {
    const html = printHtml(await collectPrintData(api));
    w.document.open(); w.document.write(html); w.document.close();
    return w;
  } catch (e) { w.close(); banner('Druckansicht: ' + e.message, 'bad'); return null; }
}
