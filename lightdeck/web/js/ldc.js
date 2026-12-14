// LightDeck Console – Verbindung zur API v2 (WebSocket /api/v2) mit automatischem Wiederverbinden.
// Neue Datei für LightDeck Console (Apache-2.0).
//
//   const api = new LdcClient();
//   api.on('open', (hello) => …); api.on('close', () => …); api.on('function.state', (data) => …);
//   const list = await api.call('function.list');           // wirft LdcError bei Fehlern
//   await api.subscribe(['functions', 'engine', 'universe.1']); // wird nach dem Wiederverbinden erneut abonniert
import { t, tServer } from './i18n.js';

export class LdcError extends Error {
  constructor(code, message, data = null) { super(message || code); this.code = code; this.data = data; }
}

export class LdcClient {
  constructor(url = LdcClient.defaultUrl()) {
    this.url = url;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.topics = new Set();
    this.hello = null;       // { api, role, user, login }
    this.connected = false;
    this.retry = 500;
    this.closed = false;
    this.lastMsg = 0;
    this.connect();
    // Herzschlag: eine halb offene Verbindung (Handy gesperrt, WLAN kurz weg) zeigt sonst weiter „verbunden“,
    // und Befehle kommen nie an. Alle 10 s eine kleine Anfrage; ohne Antwort wird neu verbunden.
    this.beatTimer = setInterval(() => this.heartbeat(), 10000);
    // Tab wieder vorn, Seite aus dem Browser-Speicher, Netz wieder da: sofort prüfen statt auf den Takt zu warten
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) this.heartbeat(true); });
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', (e) => { if (e.persisted) this.heartbeat(true); });
      window.addEventListener('online', () => this.heartbeat(true));
    }
  }

  /** prüft, ob die Verbindung noch lebt; sonst sofort neu verbinden (force: auch wenn gerade Nachrichten kamen) */
  heartbeat(force = false) {
    if (this.closed) return;
    if (!this.ws || this.ws.readyState === 3) return;   // getrennt: Wiederverbinden läuft schon
    if (this.ws.readyState === 0) return;
    if (!force && Date.now() - this.lastMsg < 8000) return;   // es kamen gerade Nachrichten – lebt
    this.call('auth.whoami', {}, 4000).catch((e) => { if (e.code === 'timeout') this.drop(); });
  }

  /** Verbindung sofort aufgeben (ohne auf das Schließen zu warten, das bei toter Leitung Minuten dauern kann) */
  drop() {
    const ws = this.ws; if (!ws) return;
    ws.onclose = null; ws.onmessage = null; ws.onerror = null;
    try { ws.close(); } catch (_) { /* egal */ }
    this.handleClose();
  }

  handleClose() {
    const was = this.connected;
    this.connected = false;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new LdcError('closed', t('Verbindung getrennt'))); }
    this.pending.clear();
    if (was) this.emit('close');
    if (this.closed) return;
    setTimeout(() => this.connect(), this.retry);
    this.retry = Math.min(this.retry * 2, 5000);
  }

  static defaultUrl() {
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/v2';
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return () => this.handlers.get(event).delete(fn);
  }

  emit(event, data) {
    for (const fn of this.handlers.get(event) || []) {
      try { fn(data); } catch (e) { console.error(event, e); }
    }
  }

  connect() {
    if (this.closed) return;
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onmessage = (m) => {
      this.lastMsg = Date.now();
      let msg;
      try { msg = JSON.parse(m.data); } catch (_) { return; }
      if (msg.id !== undefined && msg.id !== null && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new LdcError(msg.error.code, tServer(msg.error.message), msg.error.data || null));   // Meldung in der Sprache der Oberfläche
        else p.resolve(msg.result);
        return;
      }
      if (msg.event === 'hello') {
        this.hello = msg.data;
        this.connected = true;
        this.retry = 500;
        if (this.topics.size) this.call('subscribe', { topics: [...this.topics] }).catch(() => {});
        this.emit('hello', msg.data);
        this.emit('open', msg.data);
        return;
      }
      if (msg.event) this.emit(msg.event, msg.data);
    };
    ws.onclose = () => this.handleClose();
    ws.onerror = () => { /* onclose folgt */ };
  }

  /** Befehl senden. Ohne Antwort nach `timeout` ms: Fehler „timeout“ und die Verbindung wird geprüft. */
  call(method, params = {}, timeout = LdcClient.timeoutFor(method)) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) { reject(new LdcError('closed', t('Nicht verbunden'))); return; }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new LdcError('timeout', t('Keine Antwort vom Gerät – Verbindung wird geprüft')));
        if (method !== 'auth.whoami') this.heartbeat(true);
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /** große Vorgänge dürfen länger dauern */
  static timeoutFor(method) {
    return /^(project\.(import|export|open|new|save)|system\.(backup|restore|update)|planner\.|library\.|media\.|audio\.create|video\.create)/.test(method) ? 120000 : 6000;
  }

  /** Themen abonnieren – nur neue werden gesendet (nach dem Wiederverbinden abonniert der Client alle einmal neu) */
  async subscribe(topics) {
    const add = topics.filter((x) => !this.topics.has(x));
    add.forEach((x) => this.topics.add(x));
    if (this.connected && add.length) return this.call('subscribe', { topics: add });
    return null;
  }

  async unsubscribe(topics) {
    topics.forEach((x) => this.topics.delete(x));
    if (this.connected) return this.call('unsubscribe', { topics });
    return null;
  }

  get role() { return this.hello?.role || 'none'; }
  can(role) { return LdcClient.rank(this.role) >= LdcClient.rank(role); }
  static rank(role) { return { none: 0, guest: 1, operator: 2, technician: 3, admin: 4 }[role] ?? 0; }

  /** Anmelden per HTTP (setzt das Sitzungs-Cookie), danach neu verbinden, damit die Verbindung die Rolle bekommt. */
  async login(body) {
    const r = await fetch('/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new LdcError(j.error?.code || 'failed', tServer(j.error?.message) || t('Anmeldung fehlgeschlagen'));
    this.reconnect();
    return j;
  }

  async logout() {
    await fetch('/api/v2/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    this.reconnect();
  }

  reconnect() {
    this.retry = 100;
    try { this.ws?.close(); } catch (_) { /* egal */ }
  }
}

export const ROLE_NAMES = { none: t('nicht angemeldet'), guest: t('Gast'), operator: t('Bediener'), technician: t('Techniker'), admin: t('Admin') };
