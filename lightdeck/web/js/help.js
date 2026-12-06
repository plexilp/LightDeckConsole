// LightDeck Console – Hilfe in der App: zeigt die Anleitungen aus web/hilfe/*.md an.
// Neue Datei für LightDeck Console (Apache-2.0). Kleiner Markdown-Anzeiger für genau das, was die Anleitungen nutzen:
// Überschriften, Absätze, Listen (auch nummeriert, mit eingerückten Zeilen), Code-Blöcke, Tabellen, Zitate, **fett**, *kursiv*, `Code`, Links.

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function inline(text) {
  const codes = [];
  let s = escHtml(text).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
      const local = /^[A-Za-z0-9_-]+\.md$/.test(href);
      return local ? `<a href="#" data-doc="${href}">${t}</a>` : `<a href="${href}" target="_blank" rel="noopener">${t}</a>`;
    });
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

/** Markdown → HTML (nur das, was die Anleitungen brauchen) */
export function renderMarkdown(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) { out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); i++; continue; }
    if (/^\s*```/.test(line)) {
      const ind = line.indexOf('`'); const code = []; i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++].slice(ind));
      i++; out.push(`<pre><code>${escHtml(code.join('\n'))}</code></pre>`); continue;
    }
    if (/^>\s?/.test(line)) {
      const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${inline(q.join(' '))}</blockquote>`); continue;
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if ((m = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line))) {
      const ordered = /\d/.test(m[2]); const items = [];
      while (i < lines.length) {
        const l = lines[i];
        const im = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(l);
        if (im && im[1].length <= m[1].length) { items.push([im[3]]); i++; continue; }
        if (l.trim() && (/^\s{2,}/.test(l) || im) && items.length) { items[items.length - 1].push(l); i++; continue; }
        if (!l.trim() && i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1]) && items.length) { items[items.length - 1].push(''); i++; continue; }
        break;
      }
      // Inhalt eines Punkts: erste Zeile + eingerückte Folgezeilen (darin evtl. Code-Blöcke oder Unterlisten)
      const li = items.map((it) => {
        const rest = it.slice(1);
        if (!rest.length) return `<li>${inline(it[0])}</li>`;
        const ind = Math.min(...rest.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
        const sub = rest.map((l) => l.slice(ind)).join('\n');
        const textLines = sub.split('\n');
        const firstBlock = textLines.findIndex((l) => /^(```|[-*]\s|\d+\.\s|\|)/.test(l));
        const lead = (firstBlock < 0 ? textLines : textLines.slice(0, firstBlock)).join(' ').trim();
        const blocks = firstBlock < 0 ? '' : renderMarkdown(textLines.slice(firstBlock).join('\n'));
        return `<li>${inline(it[0] + (lead ? ' ' + lead : ''))}${blocks}</li>`;
      });
      out.push(ordered ? `<ol>${li.join('')}</ol>` : `<ul>${li.join('')}</ul>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*```|>|\s*\||\s*([-*]|\d+\.)\s)/.test(lines[i])) para.push(lines[i++].trim());
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`); else i++;
  }
  return out.join('\n');
}

/** @param {{$, banner}} ctx */
export function mountHelp(ctx) {
  const { $, banner } = ctx;
  async function show(doc = 'ANLEITUNG.md') {
    try {
      const r = await fetch(`hilfe/${doc}`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(`Hilfe nicht gefunden (${r.status})`);
      $('#hlBody').innerHTML = renderMarkdown(await r.text());
      $('#hlBack').hidden = doc === 'ANLEITUNG.md';
      $('#hlBody').scrollTop = 0;
    } catch (e) { banner(e.message, 'bad'); }
  }
  $('#hlBody').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-doc]'); if (!a) return;
    e.preventDefault(); show(a.dataset.doc);
  });
  $('#hlBack').onclick = () => show();
  return { open() { $('#dlgHelp').showModal(); show(); } };
}
