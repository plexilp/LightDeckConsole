// LightDeck Console – Lampen per Sprache oder Text anlegen (Einrichten › Geräte › „🎙 Per Sprache / Text“).
// Neue Datei für LightDeck Console (Apache-2.0). Gesagtes oder Getipptes füllt Karten („Lampe 1“, „Lampe 2“ …) mit Name, Gerät,
// Modus, Anzahl, Universe, Adresse und Gruppe; was fehlt, ist markiert und lässt sich nachsagen („bei Lampe 2 Adresse 50“) oder
// direkt in der Karte ändern. Erst „Alle anlegen“ legt die Lampen an. Funktioniert mit dem Mikrofon des Browsers und genauso mit
// der Diktierfunktion der Handy-Tastatur (dann landet der Text im Eingabefeld).
import { normalize } from '../sim/voice.js';
import { nextFreeAddress } from './setup.js';
import { t, tn } from './i18n.js';

// ---------------------------------------------------------------- reine Auswertung (ohne Netz, testbar)
const KEYS = {
  name: ['name', 'heisst', 'namens', 'nenne', 'nenn', 'benennen', 'bezeichnung'],
  type: ['typ', 'type', 'modell', 'geraetetyp', 'hersteller', 'marke'],
  mode: ['modus', 'mode', 'betriebsart'],
  address: ['adresse', 'startadresse', 'dmx', 'startkanal', 'kanal'],
  universe: ['universe', 'universum', 'linie'],
  quantity: ['anzahl', 'menge'],
  group: ['gruppe', 'in', 'zur'],
};
const KEYWORD = new Map(Object.entries(KEYS).flatMap(([k, ws]) => ws.map((w) => [w, k])));
const NEW = /^(neue|neues|neuer|neuen|weitere|weiteres|noch)$/;
const LAMP = /^(lampe|lampen|geraet|geraete|scheinwerfer|strahler|leuchte|leuchten|spot|spots|par|pars)$/;
const FILL = new Set(['bitte', 'die', 'der', 'das', 'den', 'dem', 'mit', 'auf', 'ist', 'soll', 'sein', 'hat', 'und', 'eine', 'einen', 'ein', 'hinzufuegen', 'anlegen', 'dazu', 'setze', 'setzen', 'mach', 'mache', 'aendere', 'aendern', 'zu', 'bei', 'fuer', 'von']);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** ein Wort einzeln normalisieren (Zahlwörter → Ziffern, Umlaute), Original behalten */
function tokens(text) {
  return String(text || '').replace(/[„“"!?;:()]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
    .map((o) => ({ o: o.replace(/[.,]+$/, ''), n: normalize(o.replace(/[.,]+$/, '')), end: /[.,]$/.test(o) }));
}

/**
 * Text auswerten. drafts: [{name, type, mode, modeChannels, quantity, universe, address, group}], cur: Index der aktuellen Karte.
 * → { drafts, cur, said: [Beschreibung], apply, clear }
 */
export function parseSetup(text, drafts = [], cur = -1) {
  drafts = drafts.map((d) => ({ ...d }));
  const said = [];
  let apply = false, clear = false;
  const tok = tokens(text);
  const ensure = () => { if (cur < 0 || !drafts[cur]) { drafts.push({ quantity: 1 }); cur = drafts.length - 1; said.push(t('Lampe {n} neu', { n: cur + 1 })); } return drafts[cur]; };
  const isNum = (x) => /^\d+$/.test(x?.n || '');
  let i = 0;
  while (i < tok.length) {
    const w = tok[i].n, nx = tok[i + 1]?.n, nx2 = tok[i + 2]?.n;
    // fertig / abbrechen
    if (/^(fertig|uebernehmen|alle anlegen)$/.test(w) || (w === 'alles' && /^(anlegen|uebernehmen)$/.test(nx || ''))) { apply = true; i++; continue; }
    if (w === 'von' && nx === 'vorne') { clear = true; drafts = []; cur = -1; i += 2; continue; }
    // „Lampe 3 löschen“ / „lösche Lampe 3“
    if ((/^(loesche|entferne)$/.test(w) && LAMP.test(nx || '') && isNum(tok[i + 2])) || (LAMP.test(w) && isNum(tok[i + 1]) && /^(loeschen|entfernen|weg)$/.test(nx2 || ''))) {
      const n = Number(/^(loesche|entferne)$/.test(w) ? tok[i + 2].n : nx) - 1;
      if (drafts[n]) { drafts.splice(n, 1); said.push(t('Lampe {n} entfernt', { n: n + 1 })); cur = Math.min(cur, drafts.length - 1); }
      i += 3; continue;
    }
    // neue Lampe(n): „neue Lampe“, „3 neue Lampen“, „noch zwei Scheinwerfer“
    if ((NEW.test(w) && LAMP.test(nx || '')) || (isNum(tok[i]) && (LAMP.test(nx || '') || (NEW.test(nx || '') && LAMP.test(nx2 || ''))))) {
      const q = isNum(tok[i]) ? Number(w) : 1;
      drafts.push({ quantity: Math.max(1, Math.min(64, q)) }); cur = drafts.length - 1;
      said.push(q > 1 ? t('Lampe {n} neu ({count} Stück)', { n: cur + 1, count: q }) : t('Lampe {n} neu', { n: cur + 1 }));
      i += isNum(tok[i]) ? (NEW.test(nx || '') ? 3 : 2) : 2; continue;
    }
    // „Lampe 3 …“ / „bei Lampe 3 …“: diese Karte bearbeiten
    if (LAMP.test(w) && isNum(tok[i + 1]) && !KEYWORD.has(tok[i - 1]?.n || '')) {
      const n = Number(nx) - 1;
      if (drafts[n]) { cur = n; said.push(t('Lampe {n}:', { n: n + 1 })); } else said.push(t('Lampe {n} gibt es nicht', { n: n + 1 }));
      i += 2; continue;
    }
    // Vorschlag wählen: „Nummer 2“, „nimm 3“, „den zweiten“, „Vorschlag 1“
    const ORD = { erste: 1, ersten: 1, erster: 1, zweite: 2, zweiten: 2, dritte: 3, dritten: 3, vierte: 4, vierten: 4, fuenfte: 5, fuenften: 5, sechste: 6, sechsten: 6, siebte: 7, siebten: 7, achte: 8, achten: 8 };
    if ((/^(nummer|nr|nimm|wahl|auswahl|vorschlag|treffer)$/.test(w) && isNum(tok[i + 1])) || ORD[w]) {
      const n = ORD[w] || Number(nx);
      const d = ensure(); d.pick = n; if (d.type) { d.model = d.manufacturer = undefined; d.mode = undefined; } said.push(t('Vorschlag {n}', { n })); i += ORD[w] ? 1 : 2; continue;
    }
    // „8 Kanäle“ / „8 Kanal Modus“ → Modus mit so vielen Kanälen
    if (isNum(tok[i]) && /^(kanal|kanaele|kanaelen|kanalig|ch|channel)$/.test(nx || '')) {
      const d = ensure(); d.modeChannels = Number(w); d.mode = undefined; said.push(tn(Number(w), 'Modus mit 1 Kanal', 'Modus mit {n} Kanälen')); i += /^(modus|mode)$/.test(nx2 || '') ? 3 : 2; continue;
    }
    // „4 Stück“
    if (isNum(tok[i]) && /^(stueck|stk|mal)$/.test(nx || '')) { const d = ensure(); d.quantity = Math.max(1, Math.min(64, Number(w))); said.push(t('Anzahl {n}', { n: d.quantity })); i += 2; continue; }
    const key = KEYWORD.get(w);
    // „in“/„zur“ nur mit „Gruppe“ dahinter
    if (key === 'group' && (w === 'in' || w === 'zur')) { if (nx === 'gruppe') { i++; continue; } i++; continue; }
    if (!key) { i++; continue; }
    // Wert: Zahl-Angaben nehmen die erste Zahl, sonst die Wörter bis zum nächsten Schlüsselwort, „neue Lampe“ oder Satzende
    const vals = [];
    let j = i + 1;
    const numeric = key === 'address' || key === 'universe' || key === 'quantity';
    while (j < tok.length) {
      const x = tok[j].n;
      const stopKey = KEYWORD.has(x) && j > i + 1 && !((x === 'in' || x === 'zur') && tok[j + 1]?.n !== 'gruppe');
      if (stopKey || (NEW.test(x) && LAMP.test(tok[j + 1]?.n || '')) || (LAMP.test(x) && isNum(tok[j + 1]) && key !== 'type' && key !== 'name')) break;
      if (numeric && !isNum(tok[j]) && (FILL.has(x) || x === 'kanal' || x === 'nummer' || x === 'nr')) { j++; continue; }
      vals.push(tok[j]);
      j++;
      if (numeric || tok[j - 1].end) break;
    }
    const d = ensure();
    const words = vals.filter((v) => !FILL.has(v.n));
    if (key === 'name') {
      const name = words.map((v) => v.o).join(' ').trim();
      if (name) { d.name = cap(name); said.push(t('Name „{name}“', { name: d.name })); }
    } else if (key === 'type') {
      const q = words.map((v) => v.n).join(' ').trim();
      if (q) { d.type = q; d.manufacturer = d.model = undefined; d.pick = undefined; said.push(t('Gerät „{name}“', { name: q })); }
    } else if (key === 'mode') {
      const num = words.find((v) => isNum(v));
      if (num && words.length <= 2) { d.modeChannels = Number(num.n); d.mode = undefined; said.push(tn(Number(num.n), 'Modus mit 1 Kanal', 'Modus mit {n} Kanälen')); }
      else if (words.length) { d.modeWords = words.map((v) => v.n).join(' '); d.mode = undefined; said.push(t('Modus „{name}“', { name: words.map((v) => v.o).join(' ') })); }
    } else if (key === 'address' || key === 'universe' || key === 'quantity') {
      const num = words.find((v) => isNum(v));
      if (num) {
        const n = Number(num.n);
        if (key === 'address' && n >= 1 && n <= 512) { d.address = n; said.push(t('Adresse {address}', { address: n })); }
        else if (key === 'universe' && n >= 1) { d.universe = n; said.push(t('Universe {n}', { n })); }
        else if (key === 'quantity') { d.quantity = Math.max(1, Math.min(64, n)); said.push(t('Anzahl {n}', { n: d.quantity })); }
      }
    } else if (key === 'group') {
      const g = words.map((v) => v.o).join(' ').trim();
      if (g) { d.group = cap(g); said.push(t('Gruppe „{name}“', { name: d.group })); }
    }
    i = Math.max(j, i + 1);
  }
  // Nichts erkannt, aber Wörter gesagt: als Gerätesuche für die aktuelle Karte nehmen (ohne „Typ“ davor)
  if (!said.length && !apply && !clear) {
    const q = tok.filter((x) => !FILL.has(x.n) && !/^(lampe|lampen|geraet|geraete|scheinwerfer|strahler|leuchte|leuchten)$/.test(x.n)).map((x) => x.n).join(' ').trim();   // „Par“, „Spot“ gehören oft zum Modell
    if (q && /[a-z]/.test(q)) {
      const d = ensure(); d.type = q; d.manufacturer = d.model = undefined; d.pick = undefined; said.push(t('Gerät suchen: „{name}“', { name: q }));
    }
  }
  return { drafts, cur, said, apply, clear };
}

// ---------------------------------------------------------------- Oberfläche
/** @param {{api, $, esc, banner, getFixtures: () => Array, universes: () => number, reload: () => void}} ctx */
export function mountVoiceFx(ctx) {
  const { api, $, esc, banner } = ctx;
  let drafts = [], cur = -1, rec = null, busy = false;
  const lib = new Map();   // Suchtext → [{manufacturer, model}]
  const modes = new Map();   // Hersteller|Modell → {modes, type}

  /** Gerät in der Bibliothek finden: erst alle Wörter, sonst immer weniger (die meisten passenden Wörter gewinnen) */
  async function findType(q) {
    if (lib.has(q)) return lib.get(q);
    const words = q.split(' ').filter((w) => w.length > 1 || /\d/.test(w));
    let hits = [];
    // ungenau gehört („Eurolight“, „Lightmax“): Wortanfang suchen, wenn das ganze Wort nichts findet
    const stem = async (w) => {
      for (let n = w.length; n >= Math.min(w.length, 4); n--) {
        const r = await api.call('library.search', { q: w.slice(0, n), limit: 1 }).catch(() => ({ total: 0 }));
        if (r.total) return w.slice(0, n);
      }
      return w;
    };
    for (let k = 0; k < words.length; k++) if (words[k].length >= 5 && !/\d/.test(words[k])) words[k] = await stem(words[k]);
    for (let drop = 0; drop < Math.min(words.length, 3) && !hits.length; drop++) {
      const combos = drop === 0 ? [words] : words.map((_, k) => words.filter((__, m) => m !== k));
      for (const c of combos) {
        if (!c.length) continue;
        const r = await api.call('library.search', { q: c.join(' '), limit: 12 }).catch(() => ({ items: [] }));
        hits.push(...r.items.filter((x) => !hits.some((h) => h.manufacturer === x.manufacturer && h.model === x.model)));
        if (drop > 0 && hits.length >= 12) break;
      }
    }
    // passendste zuerst: die meisten gesagten Wörter im Namen, dann der kürzeste Name
    const score = (h) => { const n = normalize(h.manufacturer + ' ' + h.model); return words.filter((w) => n.includes(w)).length * 1000 - h.model.length; };
    hits.sort((a, b) => score(b) - score(a));
    // „generic dimmer“
    if (/dimmer/.test(q) && /generic|einfach|normal/.test(q)) hits.unshift({ manufacturer: 'Generic', model: 'Generic Dimmer', generic: true });
    // eindeutig, wenn genau ein Treffer alle Wörter enthält
    const full = hits.filter((h) => { const n = normalize(h.manufacturer + ' ' + h.model); return words.every((w) => n.includes(w)); });
    const res = hits.slice(0, 12);
    res.unique = full.length === 1 ? full[0] : null;
    lib.set(q, res);
    return res;
  }
  async function modesOf(m) {
    const k = m.manufacturer + '|' + m.model;
    if (!modes.has(k)) modes.set(k, m.generic ? { modes: [], type: 'Dimmer' } : await api.call('library.modes', m).catch(() => ({ modes: [] })));
    return modes.get(k);
  }
  /** Gerät und Modus der Karten auflösen (Bibliothek), Adressen vorschlagen */
  async function resolve() {
    for (const d of drafts) {
      if (d.type && !d.model) {
        d.hits = await findType(d.type);
        // gewählt per „Nummer 2“, eindeutig oder nur ein Treffer – sonst Vorschläge zeigen, bis man wählt oder genauer sagt
        const h = d.pick ? d.hits[d.pick - 1] : (d.hits.unique || (d.hits.length === 1 ? d.hits[0] : null));
        if (h) { d.manufacturer = h.manufacturer; d.model = h.model; d.generic = !!h.generic; d.pick = undefined; }
      }
      if (d.model && !d.generic) {
        const m = await modesOf(d);
        d.modeList = m.modes || [];
        if (!d.mode || !d.modeList.some((x) => x.name === d.mode)) {
          const byCh = d.modeChannels ? d.modeList.find((x) => x.channels === d.modeChannels) : null;
          const byName = d.modeWords ? d.modeList.find((x) => normalize(x.name).includes(d.modeWords) || d.modeWords.split(' ').every((w) => normalize(x.name).includes(w))) : null;
          d.mode = (byCh || byName || d.modeList[0])?.name;
        }
        d.channels = d.modeList.find((x) => x.name === d.mode)?.channels || 1;
      } else if (d.generic) d.channels = d.modeChannels || 1;
    }
    // Adressen: genannte gelten, sonst die nächste freie (nach den vorhandenen Lampen und den Karten davor)
    const taken = ctx.getFixtures().map((f) => ({ universe: f.universe, address: f.address, channels: f.channels }));
    for (const d of drafts) {
      const u = d.universe || 1, ch = d.channels || 1, q = d.quantity || 1;
      d.suggest = d.address ? null : nextFreeAddress(taken, u, ch, q);
      const a = d.address || d.suggest;
      if (a) for (let k = 0; k < q; k++) taken.push({ universe: u, address: a + k * ch, channels: ch });
    }
  }
  const missing = (d) => [!d.model && t('Gerät'), !(d.address || d.suggest) && t('Adresse')].filter(Boolean);

  function render() {
    $('#vfDrafts').innerHTML = drafts.map((d, i) => {
      const miss = missing(d);
      const hits = (d.hits || []).map((h, k) => `<option value="${k}" ${h.model === d.model && h.manufacturer === d.manufacturer ? 'selected' : ''}>${esc(h.model)} – ${esc(h.manufacturer)}</option>`).join('');
      return `<section class="vfcard ${i === cur ? 'cur' : ''} ${miss.length ? 'miss' : ''}" data-i="${i}">
        <header><b>${t('Lampe {n}', { n: i + 1 })}</b>${d.quantity > 1 ? ` <span class="muted small">× ${d.quantity}</span>` : ''}<span class="grow"></span>${miss.length ? `<span class="vfmiss">${t('fehlt: {list}', { list: miss.join(', ') })}</span>` : `<span class="vfok">${t('✓ bereit')}</span>`}<button type="button" data-vfdel="${i}" aria-label="${t('Lampe {n} entfernen', { n: i + 1 })}" title="${t('entfernen')}">✕</button></header>
        <div class="vfgrid">
          <label>${t('Name')} <input data-k="name" value="${esc(d.name || '')}" placeholder="${esc(d.model || t('Lampe {n}', { n: i + 1 }))}"></label>
          ${d.model ? `<label>${t('Gerät')} ${d.hits?.length ? `<select data-k="hit">${hits}</select>` : `<input data-k="type" value="${esc(d.type || '')}">`}</label>`
            : `<div class="vfsugg"><label>${t('Gerät')} <input data-k="type" value="${esc(d.type || '')}" placeholder="${t('Hersteller oder Modell sagen bzw. tippen')}" class="need"></label>
              ${d.hits?.length ? `<p class="small muted">${t('Vorschläge – antippen, „Nummer 2“ sagen oder genauer sagen:')}</p><ol class="vfhits">${d.hits.map((h, k) =>
                `<li><button type="button" data-vfpick="${k}"><b>${k + 1}</b> ${esc(h.model)} <small>${esc(h.manufacturer)}</small></button></li>`).join('')}</ol>`
                : d.type ? `<p class="small bad">${t('Nichts gefunden – anders sagen (z. B. nur den Hersteller) oder tippen.')}</p>` : ''}</div>`}
          ${d.modeList?.length ? `<label>${t('Modus')} <select data-k="mode">${d.modeList.map((m) => `<option value="${esc(m.name)}" ${m.name === d.mode ? 'selected' : ''}>${esc(m.name)} (${m.channels})</option>`).join('')}</select></label>` : d.generic ? `<label>${t('Kanäle')} <input data-k="modeChannels" type="number" min="1" max="512" value="${d.channels || 1}"></label>` : ''}
          <label>${t('Anzahl')} <input data-k="quantity" type="number" min="1" max="64" value="${d.quantity || 1}"></label>
          <label>${t('Universe')} <input data-k="universe" type="number" min="1" max="${Math.max(1, ctx.universes())}" value="${d.universe || 1}"></label>
          <label>${t('Adresse')} <input data-k="address" type="number" min="1" max="512" value="${d.address || ''}" placeholder="${d.suggest ? t('frei: {address}', { address: d.suggest }) : ''}" class="${d.address || d.suggest ? '' : 'need'}"></label>
          <label>${t('Gruppe')} <input data-k="group" value="${esc(d.group || '')}" placeholder="${t('optional')}"></label>
        </div></section>`;
    }).join('') || `<p class="muted small">${t('Noch keine Lampe. Sag oder tippe z. B. „Neue Lampe Typ Stairville Par 36, Name Kanzel, Adresse 40“.')}</p>`;
    const ready = drafts.length && drafts.every((d) => !missing(d).length);
    const total = drafts.reduce((n, d) => n + (d.quantity || 1), 0);
    $('#vfApply').disabled = !ready || busy;
    $('#vfApply').textContent = !drafts.length ? t('✓ Lampen anlegen') : ready ? tn(total, '✓ 1 Lampe anlegen', '✓ {n} Lampen anlegen') : t('Erst Fehlendes ergänzen');
  }

  async function take(text) {
    text = String(text || '').trim(); if (!text) return;
    const r = parseSetup(text, drafts, cur);
    drafts = r.drafts; cur = r.cur;
    $('#vfLog').textContent = t('„{text}“ → {result}', { text, result: r.said.join(' · ') || t('nichts erkannt (Beispiele oben)') });
    $('#vfLog').className = 'small ' + (r.said.length ? 'ok' : 'bad');
    await resolve(); render();
    if (r.apply) applyAll();
  }
  async function applyAll() {
    await resolve(); render();
    if (busy || !drafts.length || drafts.some((d) => missing(d).length)) { if (drafts.length) banner(t('Erst die markierten Angaben ergänzen (Gerät, Adresse).'), 'bad'); return; }
    busy = true; render();
    let made = 0;
    try {
      while (drafts.length) {
        const d = drafts[0];
        const p = { manufacturer: d.manufacturer, model: d.model, mode: d.generic ? '' : d.mode, name: (d.name || d.model).slice(0, 60), universe: d.universe || 1, address: d.address || d.suggest, quantity: d.quantity || 1 };
        if (d.generic) p.channels = d.channels || 1;
        let r;
        try { r = await api.call('fixture.add', p); }
        catch (err) {
          if (err.code === 'conflict') { banner(t('Lampe „{name}“: Adresse {address} überschneidet sich mit {names} – andere Adresse sagen oder eintragen.',
            { name: p.name, address: p.address, names: (err.data?.conflicts || []).map((c) => t('„{name}“', { name: c.name })).join(', ') }), 'bad'); }
          else banner(t('Lampe „{name}“: {error}', { name: p.name, error: err.message }), 'bad');
          break;
        }
        made += r.fixtures.length;
        if (d.group) {
          const ids = r.fixtures.map((f) => f.id);
          const groups = await api.call('group.list').catch(() => []);
          const g = groups.find((x) => x.name.toLowerCase() === d.group.toLowerCase());
          await (g ? api.call('group.update', { id: g.id, fixtures: [...new Set([...g.fixtures, ...ids])] }) : api.call('group.create', { name: d.group, fixtures: ids }))
            .catch((err) => banner(t('Gruppe „{name}“: {error}', { name: d.group, error: err.message }), 'bad'));
        }
        drafts.shift();
      }
    } finally { busy = false; }
    cur = drafts.length ? 0 : -1;
    await resolve(); render();
    ctx.reload();
    if (made) { banner(tn(made, '1 Lampe angelegt.', '{n} Lampen angelegt.')); setTimeout(() => banner(''), 3500); }
    if (!drafts.length && made) $('#dlgVoiceFx').close();
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  function listen() {
    if (!SpeechRec || !window.isSecureContext) {
      $('#vfLog').textContent = !SpeechRec ? t('Dieser Browser hat keine Spracherkennung – einfach die Diktierfunktion der Tastatur (🎤 auf der Handy-Tastatur) benutzen oder tippen.')
        : t('Das Mikrofon geht nur über https – die Diktierfunktion der Handy-Tastatur geht immer.');
      $('#vfText').focus(); return;
    }
    if (rec) { rec.stop(); return; }
    rec = new SpeechRec(); rec.lang = 'de-DE';   /* bewusst Deutsch: parseSetup versteht nur deutsche Befehle */
    rec.interimResults = true; rec.continuous = false;
    $('#vfMic').classList.add('on'); $('#vfLog').textContent = t('Ich höre zu …');
    rec.onresult = (e) => { const x = e.results[e.results.length - 1]; $('#vfText').value = x[0].transcript; if (x.isFinal) { take(x[0].transcript); $('#vfText').value = ''; } };
    rec.onerror = (e) => { $('#vfLog').textContent = e.error === 'not-allowed' ? t('Mikrofon nicht erlaubt – im Browser freigeben, oder die Diktierfunktion der Tastatur benutzen.') : e.error === 'network' ? t('Spracherkennung braucht Internet (der Browser schickt die Sprache an seinen Dienst) – ohne Internet die Diktierfunktion der Tastatur benutzen oder tippen.') : t('Spracherkennung: {error}', { error: e.error }); };
    rec.onend = () => { rec = null; $('#vfMic').classList.remove('on'); };
    rec.start();
  }

  $('#vfForm').addEventListener('submit', (e) => { e.preventDefault(); const text = $('#vfText').value; $('#vfText').value = ''; take(text); });
  $('#vfMic').onclick = listen;
  $('#vfApply').onclick = () => applyAll();
  $('#vfDrafts').addEventListener('click', (e) => {
    const del = e.target.closest('[data-vfdel]'); if (del) { drafts.splice(Number(del.dataset.vfdel), 1); cur = Math.min(cur, drafts.length - 1); resolve().then(render); return; }
    const pk = e.target.closest('[data-vfpick]');
    if (pk) {
      const d = drafts[Number(pk.closest('.vfcard').dataset.i)], h = d?.hits?.[Number(pk.dataset.vfpick)];
      if (h) { d.manufacturer = h.manufacturer; d.model = h.model; d.generic = !!h.generic; d.mode = undefined; resolve().then(render); }
      return;
    }
    const card = e.target.closest('.vfcard'); if (card && cur !== Number(card.dataset.i)) { cur = Number(card.dataset.i); document.querySelectorAll('.vfcard').forEach((c) => c.classList.toggle('cur', c === card)); }
  });
  $('#vfDrafts').addEventListener('change', async (e) => {
    const card = e.target.closest('.vfcard'), k = e.target.dataset.k; if (!card || !k) return;
    const d = drafts[Number(card.dataset.i)]; const v = e.target.value;
    if (k === 'hit') { const h = d.hits[Number(v)]; d.manufacturer = h.manufacturer; d.model = h.model; d.generic = !!h.generic; d.mode = undefined; }
    else if (k === 'type') { d.type = normalize(v); d.model = undefined; d.hits = undefined; d.pick = undefined; }
    else if (['quantity', 'universe', 'address', 'modeChannels'].includes(k)) d[k] = v === '' ? undefined : Number(v);
    else d[k] = v.trim() || undefined;
    await resolve(); render();
  });
  $('#vfClose').onclick = () => { rec?.stop(); $('#dlgVoiceFx').close(); };

  return {
    open() { drafts = []; cur = -1; $('#vfLog').textContent = ''; render(); $('#dlgVoiceFx').showModal(); $('#vfText').focus(); },
    take, applyAll, state: () => ({ drafts, cur }),
  };
}
