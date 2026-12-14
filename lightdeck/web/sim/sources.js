import { parseChannelsValues } from './qlcparse.js';
import { t } from '../js/i18n.js';
export { parseChannelsValues };

// DMX-Quellen: Bridge (Art-Net/sACN über server.js), QLC+-Web-API direkt, oder manuell (Fader im Browser)

export class DmxStore {
  constructor() { this.universes = new Map(); this.lastUpdate = 0; this.frames = 0; }
  get(u) {
    let b = this.universes.get(u);
    if (!b) { b = new Uint8Array(512); this.universes.set(u, b); }
    return b;
  }
  set(u, data, offset = 0) { this.get(u).set(data, offset); this.lastUpdate = performance.now(); this.frames++; }
  clear() { for (const b of this.universes.values()) b.fill(0); }
}

/** Verbindung zum eigenen server.js (empfängt Art-Net/sACN von QLC+). */
export class BridgeSource {
  constructor(store, url, onStatus, getUniverses = () => [], onLive = null) {
    this.store = store; this.url = url; this.onStatus = onStatus; this.getUniverses = getUniverses; this.onLive = onLive; this.closed = false; this.connect();
    // dem Server mitteilen, welche Universen gepatcht sind (für die serverseitige QLC+-Abfrage)
    this.uniTimer = setInterval(() => this.sendUniverses(), 2000);
  }
  sendUniverses(force) {
    if (this.ws?.readyState !== 1) return;
    const list = JSON.stringify(this.getUniverses());
    if (!force && list === this.lastList) return;
    this.lastList = list;
    this.ws.send(`{"type":"universes","list":${list}}`);
  }
  connect() {
    if (this.closed) return;
    this.onStatus({ state: 'connecting', text: t('Verbinde mit Bridge …') });
    let ws;
    try { ws = new WebSocket(this.url); } catch (e) { this.onStatus({ state: 'error', text: t('Ungültige Bridge-Adresse') }); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => { this.onStatus({ state: 'ok', text: t('Bridge verbunden – warte auf Daten') }); this.sendUniverses(true); };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        const s = JSON.parse(ev.data);
        if (s.type === 'live') { this.onLive?.(s); return; }
        if (s.type === 'status') {
          let text, state;
          if (s.qlc) { // Server-Betrieb: QLC+ läuft daneben
            state = s.qlc.state === 'verbunden' ? 'live' : 'error';
            text = s.qlc.state === 'verbunden' ? t('QLC+ verbunden (Universe {list})', { list: s.qlc.universes.join(', ') }) : t('QLC+ auf dem Server nicht erreichbar – startet noch?');
            const other = s.senders.filter((x) => !x.startsWith('qlc'));
            if (other.length) text += ' · ' + other.join(' · ');
          } else {
            state = s.senders.length ? 'live' : 'ok';
            text = s.senders.length ? t('Empfange: {list}', { list: s.senders.join(' · ') }) : t('Bridge verbunden – noch keine DMX-Daten von QLC+');
          }
          this.onStatus({ state, text, detail: s });
        }
        return;
      }
      const v = new DataView(ev.data);
      const u = v.getUint16(0);
      this.store.set(u, new Uint8Array(ev.data, 2, 512));
    };
    ws.onclose = () => {
      if (this.closed) return;
      this.onStatus({ state: 'error', text: t('Bridge nicht erreichbar – läuft „npm start“? Neuer Versuch …') });
      this.timer = setTimeout(() => this.connect(), 2000);
    };
  }
  close() { this.closed = true; clearTimeout(this.timer); clearInterval(this.uniTimer); this.ws?.close(); }
}

/**
 * Direkt an die Weboberfläche von QLC+ (Start mit „qlcplus -w“ bzw. Option „Web-Zugriff“).
 * Fragt zyklisch „QLC+API|getChannelsValues|<Universe>|1|512“ ab.
 * Antwort: QLC+API|getChannelsValues|Kanal|Wert|Typ[|Override]|Kanal|Wert|…
 */
export class QlcWebSource {
  constructor(store, url, getUniverses, onStatus) {
    this.store = store; this.url = url; this.getUniverses = getUniverses; this.onStatus = onStatus;
    this.closed = false; this.queue = []; this.pending = null; this.connect();
  }
  connect() {
    if (this.closed) return;
    this.onStatus({ state: 'connecting', text: t('Verbinde mit QLC+ …') });
    let ws;
    try { ws = new WebSocket(this.url); } catch (e) { this.onStatus({ state: 'error', text: t('Ungültige QLC+-Adresse') }); return; }
    this.ws = ws;
    ws.onopen = () => { this.onStatus({ state: 'live', text: t('QLC+ Web-API verbunden') }); this.pending = null; this.pump(); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string' || !ev.data.startsWith('QLC+API|getChannelsValues|')) return;
      const u = this.pending; this.pending = null;
      if (u) this.store.set(u, parseChannelsValues(ev.data));
      this.lastReply = performance.now();
      this.pump();
    };
    ws.onclose = () => {
      if (this.closed) return;
      this.onStatus({ state: 'error', text: t('QLC+ nicht erreichbar – QLC+ mit Web-Zugriff (-w) gestartet? Neuer Versuch …') });
      this.timer = setTimeout(() => this.connect(), 2000);
    };
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => { // Antwort verloren -> weitermachen
      if (this.pending && performance.now() - this.sentAt > 1000) { this.pending = null; this.pump(); }
    }, 500);
  }
  pump() {
    if (this.closed || this.pending || this.ws?.readyState !== 1) return;
    if (!this.queue.length) {
      this.queue = [...this.getUniverses()];
      if (!this.queue.length) this.queue = [1];
      // ca. 30 Abfragen pro Sekunde und Universe-Runde
      const wait = Math.max(0, 33 - (performance.now() - (this.roundStart || 0)));
      this.roundStart = performance.now() + wait;
      setTimeout(() => this.send(), wait);
      return;
    }
    this.send();
  }
  send() {
    if (this.closed || this.ws?.readyState !== 1 || this.pending) return;
    const u = this.queue.shift();
    if (!u) { this.pump(); return; }
    this.pending = u; this.sentAt = performance.now();
    this.ws.send(`QLC+API|getChannelsValues|${u}|1|512`);
  }
  close() { this.closed = true; clearTimeout(this.timer); clearInterval(this.watchdog); this.ws?.close(); }
}
