// LightDeck Console – Verbindung zur API v2 (WebSocket /api/v2) mit automatischem Wiederverbinden.
// Neue Datei für LightDeck Console (Apache-2.0).
//
//   const api = new LdcClient();
//   api.on('open', (hello) => …); api.on('close', () => …); api.on('function.state', (data) => …);
//   const list = await api.call('function.list');           // wirft LdcError bei Fehlern
//   await api.subscribe(['functions', 'engine', 'universe.1']); // wird nach dem Wiederverbinden erneut abonniert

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
    this.connect();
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
      let msg;
      try { msg = JSON.parse(m.data); } catch (_) { return; }
      if (msg.id !== undefined && msg.id !== null && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new LdcError(msg.error.code, msg.error.message, msg.error.data || null));
        else p.resolve(msg.result);
        return;
      }
      if (msg.event === 'hello') {
        this.hello = msg.data;
        this.connected = true;
        this.retry = 500;
        if (this.topics.size) this.call('subscribe', { topics: [...this.topics] }).catch(() => {});
        this.emit('open', msg.data);
        return;
      }
      if (msg.event) this.emit(msg.event, msg.data);
    };
    ws.onclose = () => {
      const was = this.connected;
      this.connected = false;
      for (const p of this.pending.values()) p.reject(new LdcError('closed', 'Verbindung getrennt'));
      this.pending.clear();
      if (was) this.emit('close');
      if (this.closed) return;
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 5000);
    };
    ws.onerror = () => { /* onclose folgt */ };
  }

  call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) { reject(new LdcError('closed', 'Nicht verbunden')); return; }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async subscribe(topics) {
    topics.forEach((t) => this.topics.add(t));
    if (this.connected) return this.call('subscribe', { topics });
    return null;
  }

  async unsubscribe(topics) {
    topics.forEach((t) => this.topics.delete(t));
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
    if (!r.ok) throw new LdcError(j.error?.code || 'failed', j.error?.message || 'Anmeldung fehlgeschlagen');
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

export const ROLE_NAMES = { none: 'nicht angemeldet', guest: 'Gast', operator: 'Bediener', technician: 'Techniker', admin: 'Admin' };
