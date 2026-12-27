// LightDeck Console – Attrappe einer Philips-Hue-Bridge für die API-Tests (Apache-2.0).
// - HTTPS (CLIP v2 + Kopplung über /api) mit selbst signiertem Zertifikat, auf Wunsch mit anderem Zertifikat (Pinning prüfen),
// - DTLS-Empfänger (UDP, PSK) über `openssl s_server -dtls1_2` – zählt HueStream-Nachrichten und liest die letzten Werte,
// - mDNS-Antwort (_hue._tcp) an einem festen Port (LightDeck fragt dort, wenn LDC_SMARTHOME_MDNS gesetzt ist).
// Jede HTTPS-Antwort schließt die Verbindung: so prüft LightDeck das Zertifikat bei jeder Anfrage neu.
import https from 'node:https';
import dgram from 'node:dgram';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export const AREA_ID = '1a2b3c4d-0000-4000-8000-123456789abc';
const LIGHTS = ['Stehlampe', 'Decke', 'Regal'];

/**
 * Echte Geräte wie beim User (addRealDevices): Gradient Lightstrip (7 Abschnitte = 7 Entertainment-Kanäle eines Entertainment-Dienstes)
 * und zwei E27-Birnen „White and Color Ambiance“ – in einem zweiten Bereich. Aufbau wie CLIP v2 (aiohue: device.product_data,
 * light.gradient.points_capable, entertainment.owner/renderer_reference/segments, entertainment_configuration.channels[].members[].index).
 * Kanal-IDs absichtlich nicht in Abschnitt-Reihenfolge (Abschnitt 0 = Kanal 7 … Abschnitt 6 = Kanal 1).
 */
export const AREA2_ID = '2b3c4d5e-0000-4000-8000-123456789abc';
export const REAL = {
  gradient: { light: 'light-grad', ent: 'ent-grad', dev: 'dev-grad', name: 'TV-Leiste', model: 'LCX004', product: 'Hue gradient lightstrip', arch: 'hue_lightstrip', segments: 7 },
  bulbs: [
    { light: 'light-e27a', ent: 'ent-e27a', dev: 'dev-e27a', name: 'Sofa links', model: 'LCA001', product: 'Hue color lamp', arch: 'sultan_bulb', channel: 0 },
    { light: 'light-e27b', ent: 'ent-e27b', dev: 'dev-e27b', name: 'Sofa rechts', model: 'LCA006', product: 'Hue color lamp', arch: 'sultan_bulb', channel: 8 },
  ],
  /** Hue-Kanal eines Abschnitts der Gradient-Leiste */
  segmentChannel: (seg) => 7 - seg,
};
const colorFeatures = { color: { xy: { x: 0.45, y: 0.41 }, gamut_type: 'C', gamut: { red: { x: 0.6915, y: 0.3083 }, green: { x: 0.17, y: 0.7 }, blue: { x: 0.1532, y: 0.0475 } } },
  dimming: { brightness: 100, min_dim_level: 0.2 }, on: { on: true } };
function realResources() {
  const g = REAL.gradient;
  const channels = [
    ...REAL.bulbs.map((b) => ({ channel_id: b.channel, position: { x: b.channel ? 0.8 : -0.8, y: 0.5, z: 0 }, members: [{ service: { rid: b.ent, rtype: 'entertainment' }, index: 0 }] })),
    ...Array.from({ length: g.segments }, (_, seg) => ({ channel_id: REAL.segmentChannel(seg), position: { x: -0.6 + seg * 0.2, y: 0.8, z: -0.1 },
      members: [{ service: { rid: g.ent, rtype: 'entertainment' }, index: seg }] })),
  ].sort((a, b) => a.channel_id - b.channel_id);
  const area = { id: AREA2_ID, type: 'entertainment_configuration', metadata: { name: 'TV-Ecke' }, configuration_type: 'screen', channels,
    light_services: [g, ...REAL.bulbs].map((x) => ({ rid: x.light, rtype: 'light' })) };
  const ent = [{ id: g.ent, type: 'entertainment', owner: { rid: g.dev, rtype: 'device' }, renderer: true, renderer_reference: { rid: g.light, rtype: 'light' },
    segments: { configurable: false, max_segments: g.segments, segments: Array.from({ length: g.segments }, (_, i) => ({ start: i * 3, length: 3 })) } },
  ...REAL.bulbs.map((b) => ({ id: b.ent, type: 'entertainment', owner: { rid: b.dev, rtype: 'device' }, renderer: true, renderer_reference: { rid: b.light, rtype: 'light' },
    segments: { configurable: false, max_segments: 1, segments: [{ start: 0, length: 1 }] } }))];
  const lights = [{ id: g.light, type: 'light', owner: { rid: g.dev, rtype: 'device' }, metadata: { name: g.name, archetype: g.arch }, ...colorFeatures,
    color_temperature: { mirek: 366, mirek_valid: true, mirek_schema: { mirek_minimum: 153, mirek_maximum: 500 } },
    gradient: { points: [], points_capable: 5, mode: 'interpolated_palette', mode_values: ['interpolated_palette', 'random_pixelated'], pixel_count: 21 } },
  ...REAL.bulbs.map((b) => ({ id: b.light, type: 'light', owner: { rid: b.dev, rtype: 'device' }, metadata: { name: b.name, archetype: b.arch }, ...colorFeatures,
    color_temperature: { mirek: 366, mirek_valid: true, mirek_schema: { mirek_minimum: 153, mirek_maximum: 500 } } }))];
  const devices = [g, ...REAL.bulbs].map((x) => ({ id: x.dev, type: 'device', metadata: { name: x.name, archetype: x.arch },
    product_data: { model_id: x.model, manufacturer_name: 'Signify Netherlands B.V.', product_name: x.product, product_archetype: x.arch, certified: true, software_version: '1.122.8' },
    services: [{ rid: x.light, rtype: 'light' }, { rid: x.ent, rtype: 'entertainment' }] }));
  return { area, ent, lights, devices };
}

function makeCert(dir, cn, name) {
  const key = join(dir, name + '.key'), crt = join(dir, name + '.crt');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', crt,
    '-days', '30', '-subj', '/CN=' + cn], { stdio: 'ignore' });
  return { key: readFileSync(key), cert: readFileSync(crt) };
}

function dnsName(n) {
  const parts = n.split('.').filter(Boolean).map((l) => Buffer.concat([Buffer.from([Buffer.byteLength(l)]), Buffer.from(l)]));
  return Buffer.concat([...parts, Buffer.from([0])]);
}
function rr(name, type, data) {
  const h = Buffer.alloc(10);
  h.writeUInt16BE(type, 0); h.writeUInt16BE(0x8001, 2); h.writeUInt32BE(120, 4); h.writeUInt16BE(data.length, 8);
  return Buffer.concat([dnsName(name), h, data]);
}

/**
 * @param {{ httpsPort: number, dtlsPort: number, mdnsPort: number }} o
 */
export async function startHueMock(o) {
  const dir = mkdtempSync(join(tmpdir(), 'huemock-'));
  const certs = { good: makeCert(dir, 'ecb5fafffe1a2b3c', 'good'), other: makeCert(dir, 'ecb5fafffe1a2b3c', 'other') };
  const st = {
    username: 'ldcTest' + randomBytes(20).toString('hex'),     // 47 Zeichen wie bei der Bridge (40 + Präfix)
    clientkey: randomBytes(16).toString('hex').toUpperCase(),
    linkUntil: 0, pairs: 0, starts: 0, stops: 0, active: false, events: [], unauthorized: 0,
    frames: 0, last: null, buf: Buffer.alloc(0), real: false,
  };
  const log = (e) => st.events.push({ t: Date.now(), e });

  // o.keepAlive: Verbindung offen lassen wie eine echte Bridge (LightDeck muss das Zertifikat auch bei Wiederverwendung prüfen)
  const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...(o.keepAlive ? {} : { Connection: 'close' }) }); res.end(JSON.stringify(body)); };
  const server = https.createServer({ ...certs.good }, (req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = req.url || '';
      if (req.method === 'POST' && url === '/api') {
        const b = JSON.parse(body || '{}');
        if (Date.now() > st.linkUntil) return json(res, 200, [{ error: { type: 101, address: '', description: 'link button not pressed' } }]);
        if (!b.generateclientkey || !/^lightdeck_console#/.test(b.devicetype || '')) return json(res, 200, [{ error: { type: 7, description: 'invalid value' } }]);
        st.pairs++; log('pair');
        return json(res, 200, [{ success: { username: st.username, clientkey: st.clientkey } }]);
      }
      if (url.startsWith('/clip/v2/')) {
        if (req.headers['hue-application-key'] !== st.username) { st.unauthorized++; return json(res, 403, { errors: [{ description: 'unauthorized user' }], data: [] }); }
        if (req.method === 'GET' && url === '/clip/v2/resource/entertainment_configuration') {
          const real = st.real ? [{ ...realResources().area, status: st.active ? 'active' : 'inactive' }] : [];
          return json(res, 200, { errors: [], data: [{ id: AREA_ID, type: 'entertainment_configuration', metadata: { name: 'Wohnzimmer' }, configuration_type: 'screen',
            status: st.active ? 'active' : 'inactive',
            channels: LIGHTS.map((_, i) => ({ channel_id: i, position: { x: i - 1, y: 0, z: 0 }, members: [{ service: { rid: 'ent-' + i, rtype: 'entertainment' }, index: 0 }] })),
            light_services: LIGHTS.map((_, i) => ({ rid: 'light-' + i, rtype: 'light' })) }, ...real] });
        }
        if (req.method === 'GET' && url === '/clip/v2/resource/entertainment') {
          return json(res, 200, { errors: [], data: LIGHTS.map((_, i) => ({ id: 'ent-' + i, type: 'entertainment', owner: { rid: 'dev-' + i, rtype: 'device' },
            renderer: true, renderer_reference: { rid: 'light-' + i, rtype: 'light' } })).concat(st.real ? realResources().ent : []) });
        }
        if (req.method === 'GET' && url === '/clip/v2/resource/light') {
          return json(res, 200, { errors: [], data: LIGHTS.map((n, i) => ({ id: 'light-' + i, type: 'light', metadata: { name: n } })).concat(st.real ? realResources().lights : []) });
        }
        // Geräte gibt es nur mit den echten Geräten (die drei alten Lampen bleiben ohne Angaben → allgemeiner Gerätetyp)
        if (req.method === 'GET' && url === '/clip/v2/resource/device' && st.real) return json(res, 200, { errors: [], data: realResources().devices });
        if (req.method === 'PUT' && (url === '/clip/v2/resource/entertainment_configuration/' + AREA_ID || (st.real && url === '/clip/v2/resource/entertainment_configuration/' + AREA2_ID))) {
          const b = JSON.parse(body || '{}');
          if (b.action === 'start') { st.starts++; st.active = true; log('start'); }
          else if (b.action === 'stop') { st.stops++; st.active = false; log('stop'); }
          else return json(res, 400, { errors: [{ description: 'invalid action' }], data: [] });
          return json(res, 200, { errors: [], data: [{ rid: AREA_ID, rtype: 'entertainment_configuration' }] });
        }
        return json(res, 404, { errors: [{ description: 'not found' }], data: [] });
      }
      json(res, 404, {});
    });
  });
  await new Promise((r) => server.listen(o.httpsPort, '127.0.0.1', r));

  // DTLS-Empfänger: openssl gibt die entschlüsselten Daten auf stdout aus (HueStream-Nachrichten hintereinander)
  // LDC_HUE_DTLS_RECV: eigener Empfänger (plugins/smarthome/test/huedtlsrecv, Zeilen „F <hex>“) – unter Windows nötig
  const recv = process.env.LDC_HUE_DTLS_RECV;
  const dtls = recv ? spawn(recv, [String(o.dtlsPort), st.username, st.clientkey.toLowerCase()], { stdio: ['pipe', 'pipe', 'pipe'] })
    : spawn('openssl', ['s_server', '-dtls1_2', '-4', '-accept', String(o.dtlsPort), /* -4: nur IPv4 (Windows: IPv6-Sockets nehmen kein IPv4 an) */ '-nocert', '-psk', st.clientkey.toLowerCase(),
      '-psk_identity', st.username, '-cipher', 'PSK-AES128-GCM-SHA256', '-quiet'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let dtlsErr = '', dtlsExit = null;
  dtls.stderr.on('data', (d) => { dtlsErr = (dtlsErr + d).slice(-2000); });
  dtls.on('exit', (code, sig) => { dtlsExit = sig || code; });
  const MAGIC = Buffer.from('HueStream');
  let lines = '';
  dtls.stdout.on('data', (d) => {
    if (recv) {   // Zeilen „F <hex>“ in Bytes zurückverwandeln
      lines += d;
      const parts = lines.split(/\r?\n/); lines = parts.pop();
      d = Buffer.concat(parts.filter((l) => l.startsWith('F ')).map((l) => Buffer.from(l.slice(2).trim(), 'hex')));
    }
    st.buf = Buffer.concat([st.buf, d]);
    for (;;) {
      const a = st.buf.indexOf(MAGIC);
      if (a < 0) { st.buf = st.buf.subarray(Math.max(0, st.buf.length - 8)); return; }
      const b = st.buf.indexOf(MAGIC, a + 9);
      if (b < 0) { st.buf = st.buf.subarray(a); return; }
      const f = st.buf.subarray(a, b);
      st.buf = st.buf.subarray(b);
      st.frames++;
      if (f.length >= 52) {
        const ch = {};
        for (let i = 52; i + 7 <= f.length; i += 7) ch[f[i]] = { x: f.readUInt16BE(i + 1) / 65535, y: f.readUInt16BE(i + 3) / 65535, bri: f.readUInt16BE(i + 5) / 65535 };
        st.last = { version: f[9], colorSpace: f[14], area: f.subarray(16, 52).toString('latin1'), channels: ch, length: f.length };
      }
    }
  });

  // mDNS: jede Anfrage bekommt PTR + SRV + TXT + A (Bridge auf 127.0.0.1:httpsPort)
  const mdns = dgram.createSocket('udp4');
  mdns.on('message', (msg, rinfo) => {
    if (msg.length < 12) return;
    const inst = 'Hue Bridge - 1A2B3C._hue._tcp.local', host = 'ecb5fa1a2b3c.local';
    const head = Buffer.from([0, 0, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 3]);
    const srv = Buffer.alloc(6); srv.writeUInt16BE(0, 0); srv.writeUInt16BE(0, 2); srv.writeUInt16BE(o.httpsPort, 4);
    const kv = ['bridgeid=ecb5fafffe1a2b3c', 'modelid=BSB002'].map((s) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)]));
    const pkt = Buffer.concat([head, rr('_hue._tcp.local', 12, dnsName(inst)), rr(inst, 33, Buffer.concat([srv, dnsName(host)])),
      rr(inst, 16, Buffer.concat(kv)), rr(host, 1, Buffer.from([127, 0, 0, 1]))]);
    mdns.send(pkt, rinfo.port, rinfo.address);
  });
  await new Promise((r) => mdns.bind(o.mdnsPort, '127.0.0.1', r));

  // DTLS-Empfänger wirklich bereit? Erst zurückkehren, wenn er seinen UDP-Port hält – sonst gehen die ersten Nachrichten
  // (und der Handshake) eines frühen Streams ins Leere. Eigener Empfänger meldet „bereit“, bei openssl (-quiet: keine Ausgabe)
  // unter Linux in /proc/net/udp nachsehen; beendet er sich (Port belegt …), sofort mit seiner Meldung abbrechen.
  const portHex = ':' + o.dtlsPort.toString(16).toUpperCase().padStart(4, '0');
  const udpBound = () => { try { return readFileSync('/proc/net/udp', 'utf8').split('\n').some((l) => l.trim().split(/\s+/)[1]?.endsWith(portHex)); } catch { return null; } };
  for (let t0 = Date.now(); ; await new Promise((r) => setTimeout(r, 50))) {
    if (dtlsExit !== null) throw new Error(`DTLS-Empfänger beendet (${dtlsExit}): ${dtlsErr.slice(-300)}`);
    const bound = recv ? /bereit auf/.test(dtlsErr) : udpBound();
    if (bound === true || (bound === null && Date.now() - t0 > 500)) break;   /* ohne /proc (macOS): kurze feste Wartezeit */
    if (Date.now() - t0 > 10000) throw new Error('DTLS-Empfänger nach 10 s nicht bereit: ' + dtlsErr.slice(-300));
  }

  return {
    st,
    pressLink: (ms = 30000) => { st.linkUntil = Date.now() + ms; },
    /** zweiter Bereich mit Gradient Lightstrip und zwei E27-Birnen (wie beim User) */
    addRealDevices: () => { st.real = true; },
    /** anderes Zertifikat (z. B. fremdes Gerät unter derselben IP) bzw. wieder das alte */
    useCert: (which) => { server.setSecureContext(certs[which]); server.closeAllConnections?.(); },   // neue Verbindungen = neues Zertifikat
    dtlsLog: () => dtlsErr,
    /** Prüft den DTLS-Empfänger selbst mit `openssl s_client` (Fehlersuche: liegt es an der Attrappe oder an LightDeck?) */
    async selfTest() {
      if (recv) return { ok: true, note: 'eigener Qt-Empfänger (LDC_HUE_DTLS_RECV), Gegenprobe mit openssl entfällt' };
      // eigener s_server auf Port+10 (derselbe Aufruf wie oben): der echte Empfänger bleibt frei für LightDeck
      const port = o.dtlsPort + 10;
      const srv = spawn('openssl', ['s_server', '-dtls1_2', '-4', '-accept', String(port), '-nocert', '-psk', st.clientkey.toLowerCase(),
        '-psk_identity', st.username, '-cipher', 'PSK-AES128-GCM-SHA256', '-quiet'], { stdio: ['pipe', 'pipe', 'pipe'] });
      let got = Buffer.alloc(0), server = '';
      srv.stdout.on('data', (d) => { got = Buffer.concat([got, d]); }); srv.stderr.on('data', (d) => { server += d; });
      await new Promise((r) => setTimeout(r, 500));
      const c = spawn('openssl', ['s_client', '-dtls1_2', '-4', '-connect', '127.0.0.1:' + port, '-psk', st.clientkey.toLowerCase(),
        '-psk_identity', st.username, '-cipher', 'PSK-AES128-GCM-SHA256', '-quiet'], { stdio: ['pipe', 'pipe', 'pipe'] });
      let client = '';
      c.stdout.on('data', (d) => { client += d; }); c.stderr.on('data', (d) => { client += d; });
      for (let i = 0; i < 12 && got.indexOf('HueStream') < 0; i++) { await new Promise((r) => setTimeout(r, 250)); c.stdin.write('HueStream-Probe\n'); }
      c.kill(); srv.kill();
      await new Promise((r) => setTimeout(r, 300));
      return { ok: got.indexOf('HueStream') >= 0, bytes: got.length, client: client.replace(/\s+/g, ' ').slice(0, 300), server: server.replace(/\s+/g, ' ').slice(0, 300) };
    },
    async stop() {
      dtls.kill(); mdns.close();
      await new Promise((r) => server.close(r));
      server.closeAllConnections?.();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/**
 * Fremdes Gerät, das sich als Bridge ausgibt (anderes Zertifikat): antwortet auf die Kopplung immer „Knopf nicht gedrückt“ (101)
 * und merkt sich jede Anfrage samt Kopfzeilen – darin darf nie der Schlüssel der echten Bridge stehen.
 */
export async function startFakeBridge(port) {
  const dir = mkdtempSync(join(tmpdir(), 'huefake-'));
  const requests = [];
  const server = https.createServer({ ...makeCert(dir, 'ecb5fafffe999999', 'fake') }, (req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.writeHead(200, { 'Content-Type': 'application/json' });   // Verbindung bleibt offen (Wiederverwendung möglich)
      res.end(JSON.stringify(req.url === '/api' ? [{ error: { type: 101, address: '', description: 'link button not pressed' } }] : { errors: [], data: [] }));
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { requests, async stop() { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); rmSync(dir, { recursive: true, force: true }); } };
}
