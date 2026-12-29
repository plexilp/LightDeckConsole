// Attrappen der Liedtext-Programme für die Tests von Paket 5 (lightdeck/docs/KONZEPT-BEAMER.md 5.1), genau nach den dort verlinkten
// Quellen: OpenLP 3 (HTTP /api/v2/controller/live-items + WebSocket mit {results: {item, slide, blank …}}), ProPresenter 7.9+
// (/v1/presentation/slide_index mit ?chunked=true als Stream, Präsentation mit Gruppen), SongBeamer (OSC über UDP, /xremote).
// Neue Datei für LightDeck Console (Apache-2.0).
import http from 'node:http';
import dgram from 'node:dgram';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { WebSocketServer } = require('ws');

const json = (res, status, obj) => { const b = Buffer.from(JSON.stringify(obj)); res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': b.length }); res.end(b); };

/**
 * OpenLP: item = { id, title, name: 'songs'|'bibles'|'custom'…, slides: [{ tag, text }] }; setLive(item, index) schaltet,
 * WebSocket meldet die Änderung. opts.ws = false: kein WebSocket (nur Abfrage). big: Antwort größer als erlaubt.
 */
export async function startOpenLP({ httpPort, wsPort, ws = true } = {}) {
  let item = null, index = -1, counter = 0, blank = false, big = false, hits = 0;
  const live = () => {
    if (!item) return { title: '', name: '', slides: [], id: '' };
    return { title: item.title, name: item.name, type: 'ServiceItemType.Text', id: item.id, audit: '', notes: '', footer: [],
      slides: item.slides.map((s, i) => ({ tag: s.tag ?? String(i + 1), title: item.title, text: s.text || '', html: s.text || '', selected: i === index })) };
  };
  const srv = http.createServer((req, res) => {
    hits++;
    if (req.url === '/api/v2/controller/live-items') {
      if (big) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"title":"' + 'x'.repeat(5 * 1024 * 1024) + '"}'); return; }
      return json(res, 200, live());
    }
    if (req.url === '/api/v2/core/system') return json(res, 200, { websocket_port: wsPort, login_required: false });
    json(res, 404, { error: 'not found' });
  });
  await new Promise((r) => srv.listen(httpPort, '127.0.0.1', r));
  let wss = null;
  const state = () => JSON.stringify({ results: { counter, service: 'svc', slide: index, item: item?.id || '', twelve: true, isSecure: false, chordNotation: 'english', blank, theme: false, display: false, version: 3 } });
  if (ws) {
    wss = new WebSocketServer({ port: wsPort, host: '127.0.0.1' });
    wss.on('connection', (c) => c.send(state()));
  }
  const push = () => { counter++; if (wss) for (const c of wss.clients) c.send(state()); };
  return {
    setLive(it, i = 0) { item = it; index = i; blank = false; push(); },
    select(i) { index = i; push(); },
    setBlank(b) { blank = b; push(); },
    setBig(b) { big = b; push(); },
    get hits() { return hits; },
    get wsClients() { return wss ? wss.clients.size : 0; },
    async close() { if (wss) { for (const c of wss.clients) c.terminate(); await new Promise((r) => wss.close(r)); } srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); },
  };
}

/**
 * ProPresenter: pres = { uuid, name, groups: [{ name, slides: n }] }; select(index). stream = false: ?chunked=true → 404 (nur Abfrage).
 * paths: welche Wege zur Präsentation antworten ('uuid', 'active', 'current'). thumbs: Bytes Bild je Folie (Base64-Feld). bigPres: > 8 MB.
 */
export async function startProPresenter({ port, stream = true, paths = ['active', 'current'], thumbs = 20000 } = {}) {
  let pres = null, index = -1, bigPres = false;
  const streams = new Set();
  const seen = [];
  const slideIndex = () => (pres ? { presentation_index: { index, presentation_id: { uuid: pres.uuid, name: pres.name, index: 0 } } } : { presentation_index: null });
  const presentation = () => {
    if (bigPres) return { presentation: { id: { uuid: pres.uuid, name: pres.name, index: 0 }, groups: [{ name: 'Verse 1', color: null, slides: [{ enabled: true, notes: '', text: 'x', label: '', size: { width: 1920, height: 1080 }, thumbnail: 'A'.repeat(9 * 1024 * 1024) }] }] } };
    return { presentation: { id: { uuid: pres.uuid, name: pres.name, index: 0 }, has_timeline: false, presentation_path: 'C:\\x.pro', destination: 'presentation',
      groups: pres.groups.map((g) => ({ name: g.name, color: { red: 0, green: 0, blue: 1, alpha: 1 },
        slides: Array.from({ length: g.slides }, (_, i) => ({ enabled: true, notes: '', text: `${g.name} Zeile ${i + 1}`, label: '', size: { width: 1920, height: 1080 }, thumbnail: 'A'.repeat(thumbs) })) })) } };
  };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    seen.push(u.pathname + u.search);
    if (u.pathname === '/version') return json(res, 200, { name: 'ProPresenter (Attrappe)', platform: 'win', os_version: '10', host_description: 'ProPresenter 7.9' });
    if (u.pathname === '/v1/presentation/slide_index') {
      if (u.searchParams.get('chunked') === 'true') {
        if (!stream) return json(res, 404, {});
        res.writeHead(200, { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' });
        res.write(JSON.stringify(slideIndex()) + '\r\n\r\n');
        streams.add(res); req.on('close', () => streams.delete(res));
        return;
      }
      return json(res, 200, slideIndex());
    }
    if (!pres) return json(res, 404, {});
    if (u.pathname === '/v1/presentation/active' && paths.includes('active')) return json(res, 200, presentation());
    if (u.pathname === '/v1/presentation/current' && paths.includes('current')) return json(res, 200, presentation());
    if (u.pathname === '/v1/presentation/' + pres.uuid && paths.includes('uuid')) return json(res, 200, presentation());
    if (u.pathname === '/v1/status/slide') return json(res, 200, { current: { text: 'x', notes: '' }, next: { text: '', notes: '' } });
    json(res, 404, {});
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  const push = () => { for (const r of streams) r.write(JSON.stringify(slideIndex()) + '\r\n\r\n'); };
  return {
    setPresentation(p, i = 0) { pres = p; index = i; push(); },
    select(i) { index = i; push(); },
    clear() { pres = null; index = -1; push(); },
    setBig(b) { bigPres = b; },
    get streams() { return streams.size; },
    get seen() { return seen; },
    async close() { for (const r of streams) r.end(); srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); },
  };
}

// ---- OSC (nur was SongBeamer laut SongBeamer_OSC.docx schickt: Zeichenketten und Ganzzahlen)
const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
export function osc(address, ...args) {
  const tags = ',' + args.map((a) => (typeof a === 'number' ? 'i' : 's')).join('');
  const parts = [pad(Buffer.from(address)), pad(Buffer.from(tags))];
  for (const a of args) {
    if (typeof a === 'number') { const b = Buffer.alloc(4); b.writeInt32BE(a); parts.push(b); } else parts.push(pad(Buffer.from(String(a), 'utf8')));
  }
  return Buffer.concat(parts);
}
export function oscBundle(...msgs) {
  const head = Buffer.concat([pad(Buffer.from('#bundle')), Buffer.alloc(8)]);
  return Buffer.concat([head, ...msgs.map((m) => { const l = Buffer.alloc(4); l.writeInt32BE(m.length); return Buffer.concat([l, m]); })]);
}
function parseAddress(buf) { const end = buf.indexOf(0); return end < 0 ? '' : buf.subarray(0, end).toString(); }

/** SongBeamer: merkt sich den Absender von /xremote und schickt ihm Änderungen (wie das X32-Verfahren) */
export async function startSongBeamer({ port } = {}) {
  const sock = dgram.createSocket('udp4');
  let client = null, file = '', caption = '', page = 0, xremotes = 0;
  const queries = [];
  const send = (buf) => { if (client) sock.send(buf, client.port, client.address); };
  sock.on('message', (msg, rinfo) => {
    const a = parseAddress(msg);
    if (a === '/xremote') { client = rinfo; xremotes++; return; }
    queries.push(a);
    client = client || rinfo;
    if (a === '/presentation/filename') send(osc(a, file));
    if (a === '/presentation/pagecaption') send(osc(a, caption));
    if (a === '/presentation/page') send(osc(a, page));
  });
  await new Promise((r) => sock.bind(port, '127.0.0.1', r));
  return {
    show(f, cap, p) {
      file = f; caption = cap; page = p;
      send(oscBundle(osc('/presentation/filename', f), osc('/presentation/pagecaption', cap), osc('/presentation/page', p)));
    },
    page(cap, p) { caption = cap; page = p; send(osc('/presentation/pagecaption', cap)); send(osc('/presentation/page', p)); },
    raw(buf) { send(buf); },
    get client() { return client; },
    get xremotes() { return xremotes; },
    get queries() { return queries; },
    async close() { await new Promise((r) => sock.close(r)); },
  };
}
