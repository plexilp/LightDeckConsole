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
    this.hello = null;       // { api, role, user, login, started }
    this.connected = false;
    this.closed = false;
    this.lastMsg = 0;        // letzte Nachricht vom Server (Lebenszeichen)
    this.lastOpen = 0;       // seit wann die aktuelle Verbindung steht
    this.offlineSince = Date.now();   // seit wann keine Verbindung (für „Stand vor … s“)
    this.attempts = 0;       // Verbindungsversuche seit der letzten stehenden Verbindung (für den Abstand)
    this.retryAt = 0;        // nächster Versuch (ms seit 1970), 0 = keiner geplant
    this.retryTimer = null;
    this.connectTimer = null;
    this.probe = null;       // laufende Prüfung „lebt die Verbindung?“
    this.wantLogout = false; // selbst abgemeldet: kein Hinweis „Sitzung abgelaufen“
    this.intentional = false; // selbst neu verbunden (Anmelden/Abmelden): kein Hinweis „wieder verbunden“
    this.stats = { connects: 0, drops: 0, timeouts: 0 };
    this.lastDrop = null;    // letzter Abbruch { why, at } – zur Fehlersuche (dbg)
    this.strikes = 0;        // Prüfungen ohne Antwort hintereinander
    this.connect();
    // Herzschlag: eine halb offene Verbindung (Handy gesperrt, WLAN kurz weg, Proxy hängt) zeigt sonst weiter „verbunden“,
    // und Befehle kommen nie an. Kam IDLE_MS nichts, eine kleine Anfrage; ohne Antwort nach PROBE_MS wird geprüft, ob überhaupt noch
    // etwas ankommt: kamen Ereignisse, aber keine Antwort → Senden geht nicht mehr, neu verbinden. Kam gar nichts, kann auch der Server
    // nur beschäftigt sein (Pi speichert, rechnet Lieder) – dann erst nach DEAD_MS Stille aufgeben (tote Verbindung nach ~13–16 s erkannt,
    // nach dem Aufwachen des Handys sofort). Der Server sendet selbst alle 5 s einen Ping (Steuerrahmen, im Browser unsichtbar).
    this.beatTimer = setInterval(() => this.heartbeat(), 2000);
    // Tab wieder vorn, Seite aus dem Browser-Speicher, Netz wieder da, Fenster wieder aktiv: sofort prüfen bzw. sofort verbinden
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
      // Android-Chrome friert Hintergrund-Tabs ein (Page Lifecycle): beim Auftauen sofort prüfen/verbinden
      document.addEventListener('resume', () => this.wake());
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', (e) => { if (e.persisted) this.wake(); });
      window.addEventListener('online', () => this.wake());
      window.addEventListener('focus', () => this.wake());
      // Gerät meldet „kein Netz“ (WLAN aus, Flugmodus): die Verbindung ist sicher weg – nicht erst auf die Prüfung warten
      window.addEventListener('offline', () => { if (this.ws) this.drop('offline'); });
    }
  }

  static get IDLE_MS() { return 5000; }
  static get PROBE_MS() { return 4000; }
  /** so lange darf gar nichts kommen, bevor eine Verbindung ohne Antwort auf die Prüfung als tot gilt */
  static get DEAD_MS() { return 12000; }
  /** Frist der Prüfung: im langsamen WLAN (hohe Antwortzeiten) großzügiger, damit keine lebende Verbindung grundlos neu aufgebaut
   *  wird (das kostet dort ein komplettes Neuladen) – 4 bis 8 s */
  probeTimeout(base = LdcClient.PROBE_MS) { return Math.round(Math.min(8000, Math.max(base, 2000 + 3 * (this.rtt || 0)))); }
  /** Zustand für die Anzeige: 'open' | 'connecting' | 'offline' */
  get state() { return this.connected ? 'open' : (this.ws && this.ws.readyState <= 1 ? 'connecting' : 'offline'); }
  /** Millisekunden seit dem letzten Lebenszeichen (verbunden) bzw. seit dem Verbindungsverlust */
  get staleMs() { return this.connected ? Date.now() - this.lastMsg : Date.now() - this.offlineSince; }

  /** Seite wieder sichtbar/aktiv, Netz wieder da: getrennt → sofort verbinden; verbunden → sofort prüfen */
  wake() {
    if (this.closed) return;
    if (!this.ws || this.ws.readyState >= 2) { this.connectNow(); return; }
    if (this.ws.readyState === 0) return;   // Verbindungsaufbau läuft (hat eine eigene Frist)
    // lange nichts gehört (Handy war gesperrt, Zeitgeber im Hintergrund gedrosselt): kurz prüfen, tote Leitung schnell aufgeben
    this.heartbeat(true, Date.now() - this.lastMsg > 20000 ? this.probeTimeout(2500) : this.probeTimeout());
  }

  /** sofort neu verbinden (geplanten Versuch vorziehen) */
  connectNow() {
    if (this.closed) return;
    if (this.ws && this.ws.readyState <= 1) return;   // nie mehr als eine Verbindung
    this.attempts = Math.min(this.attempts, 1);
    this.connect();
  }

  /** prüft, ob die Verbindung noch lebt; sonst sofort neu verbinden (force: auch wenn gerade Nachrichten kamen) */
  heartbeat(force = false, probeMs = this.probeTimeout()) {
    if (this.closed || !this.connected || !this.ws || this.ws.readyState !== 1) return;
    if (this.probe) return;
    if (!force && Date.now() - this.lastMsg < LdcClient.IDLE_MS) return;   // es kamen gerade Nachrichten – lebt
    // läuft ein großer Vorgang (Projekt öffnen, Sicherung), antwortet der Server evtl. länger nicht – dann großzügiger prüfen
    const long = [...this.pending.values()].some((p) => p.heavy);
    const ws = this.ws, sent = Date.now();
    let again = false;
    this.probe = this.call('auth.whoami', {}, long ? 15000 : probeMs)
      .then(() => { this.strikes = 0; })
      .catch((e) => {
        if (e.code !== 'timeout' || this.ws !== ws) return;
        this.stats.timeouts++;
        const heard = this.lastMsg >= sent, silent = Date.now() - this.lastMsg;
        // gar nichts kam: Server evtl. nur beschäftigt (eine Anfrage nach der anderen) – erst nach langer Stille aufgeben
        if (!heard && silent < LdcClient.DEAD_MS) { again = true; return; }
        // eben kam etwas (z. B. die späte Antwort auf einen langen Befehl): die Antwort auf die Prüfung steht vermutlich dahinter – einmal nachfragen
        if (heard && silent < 1500 && this.strikes++ < 1) { again = true; return; }
        this.drop(heard ? 'probe-unanswered' : 'probe-silent');
      })
      .finally(() => { this.probe = null; if (again && this.ws === ws) this.heartbeat(true); });
  }

  /** Verbindung sofort aufgeben (ohne auf das Schließen zu warten, das bei toter Leitung Minuten dauern kann) */
  drop(why = 'drop') {
    const ws = this.ws; if (!ws) return;
    this.lastDrop = { why, at: Date.now() };
    ws.onclose = null; ws.onmessage = null; ws.onerror = null; ws.onopen = null;
    try { ws.close(); } catch (_) { /* egal */ }
    this.stats.drops++;
    this.handleClose();
  }

  handleClose() {
    const was = this.connected;
    this.connected = false;
    this.ws = null;
    this.strikes = 0;
    clearTimeout(this.connectTimer); this.connectTimer = null;
    if (was) this.offlineSince = Math.max(this.lastMsg, this.lastOpen) || Date.now();
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new LdcError('closed', t('Verbindung getrennt'))); }
    this.pending.clear();
    if (was) this.emit('close');
    if (this.closed) return;
    this.scheduleRetry();
    this.emit('state', this.state);
  }

  /** nächster Versuch mit wachsendem Abstand (0,5 s … 10 s) und Zufall, damit nach einem Neustart nicht alle Geräte gleichzeitig kommen */
  scheduleRetry() {
    clearTimeout(this.retryTimer);
    const base = Math.min(10000, 500 * 2 ** Math.min(this.attempts, 5));
    const delay = this.attempts === 0 ? 150 + Math.random() * 350 : base * (0.5 + Math.random() * 0.5);
    this.retryAt = Date.now() + delay;
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this.connect(); }, delay);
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
    // ein fehlerhafter Empfänger darf die anderen nicht aufhalten; auch asynchrone Fehler landen beim Fehlerfänger
    for (const fn of [...(this.handlers.get(event) || [])]) {
      try {
        const r = fn(data);
        if (r && typeof r.catch === 'function') r.catch((e) => this.reportError(e, event));
      } catch (e) { this.reportError(e, event); }
    }
  }

  /** Fehler eines Ereignis-Empfängers (die Oberfläche setzt hier ihren Fehlerfänger ein) */
  reportError(e, where) {
    if (e instanceof LdcError && (e.code === 'closed' || e.code === 'timeout')) return;   // Verbindung: zeigt die Verbindungsanzeige
    if (typeof this.onError === 'function') this.onError(e, where); else console.error(where, e);
  }

  connect() {
    if (this.closed) return;
    clearTimeout(this.retryTimer); this.retryTimer = null; this.retryAt = 0;
    if (this.ws && this.ws.readyState <= 1) return;   // nie mehr als eine Verbindung
    let ws;
    try { ws = new WebSocket(this.url); } catch (_) { this.attempts++; this.scheduleRetry(); return; }
    this.ws = ws;
    this.attempts++;
    this.stats.connects++;
    // Verbindungsaufbau hängt (Handy im Funkloch, Proxy antwortet nicht): nach 8 s aufgeben und neu versuchen,
    // statt auf das TCP-Zeitlimit des Systems (oft über eine Minute) zu warten. Steht die Leitung schon (onopen) und nur die
    // Begrüßung fehlt, ist der Server erreichbar, aber beschäftigt (Pi lädt ein Projekt, alle Geräte melden sich gleichzeitig):
    // dann länger warten, statt immer wieder neu anzufangen.
    clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => { if (this.ws === ws && !this.connected) this.drop('connect-timeout'); }, 8000);
    ws.onopen = () => {
      if (this.ws !== ws || this.connected) return;
      clearTimeout(this.connectTimer);
      this.connectTimer = setTimeout(() => { if (this.ws === ws && !this.connected) this.drop('hello-timeout'); }, 25000);
    };
    ws.onmessage = (m) => {
      if (this.ws !== ws) return;
      this.lastMsg = Date.now();
      let msg;
      try { msg = JSON.parse(m.data); } catch (_) { return; }
      if (msg.id !== undefined && msg.id !== null && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (!p.heavy) { const ms = Date.now() - p.sent; this.rtt = this.rtt ? this.rtt * 0.8 + ms * 0.2 : ms; }   // mittlere Antwortzeit
        if (msg.error) p.reject(new LdcError(msg.error.code, tServer(msg.error.message), msg.error.data || null));   // Meldung in der Sprache der Oberfläche
        else p.resolve(msg.result);
        return;
      }
      if (msg.event === 'hello') { this.onHello(msg.data || {}); return; }
      if (msg.event) this.emit(msg.event, msg.data);
    };
    ws.onclose = () => { if (this.ws === ws) this.handleClose(); };
    ws.onerror = () => { /* onclose folgt */ };
    this.emit('state', this.state);
  }

  /** Begrüßung: Verbindung steht (bzw. Rolle geändert). Meldet Neustart des Servers und abgelaufene Anmeldung. */
  onHello(d) {
    const prev = this.hello;
    const first = !this.connected;
    this.hello = d;
    if (first) {
      clearTimeout(this.connectTimer); this.connectTimer = null;
      this.connected = true;
      this.attempts = 0;
      this.lastOpen = Date.now();
      if (this.topics.size) this.call('subscribe', { topics: [...this.topics], encoding: 'base64' }).catch(() => {});
    }
    const info = {
      ...d,
      reconnect: first && !!prev,                                         // nicht die erste Verbindung dieser Seite
      relogin: first && this.intentional,                                 // selbst neu verbunden (Anmelden/Abmelden)
      restarted: !!(prev && prev.started && d.started && prev.started !== d.started),   // Server neu gestartet → alles neu laden
      offlineMs: first && prev ? Date.now() - this.offlineSince : 0,
    };
    // vorher angemeldet, jetzt weniger Rechte, ohne sich abzumelden: Sitzung abgelaufen (oder Server neu gestartet)
    const lost = prev && !this.wantLogout && LdcClient.rank(prev.role) >= LdcClient.rank('operator') && LdcClient.rank(d.role) < LdcClient.rank(prev.role);
    this.wantLogout = false;
    if (first) this.intentional = false;
    this.emit('hello', d);
    if (first) this.emit('open', info);
    if (lost) this.emit('session-lost', { before: prev.role, now: d.role });
    this.emit('state', this.state);
  }

  /** Befehl senden. Ohne Antwort nach `timeout` ms: Fehler „timeout“ und die Verbindung wird geprüft. */
  // Ohne Verbindung schlägt jeder Befehl sofort fehl (Code „closed“) – nichts wird für später aufgehoben:
  // ein Lichtbefehl, der Sekunden später ankommt, wäre gefährlicher als einer, der gar nicht ankommt.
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
      this.pending.set(id, { resolve, reject, timer, heavy: LdcClient.HEAVY.test(method), sent: Date.now() });
      try { this.ws.send(JSON.stringify({ id, method, params })); } catch (e) {
        clearTimeout(timer); this.pending.delete(id);
        reject(new LdcError('closed', t('Nicht verbunden')));
      }
    });
  }

  /** Vorgänge, während derer der Server einige Sekunden gar nicht antworten kann (Herzschlag wartet dann länger) */
  static get HEAVY() { return /^(project\.(import|open|new|merge|save)|system\.(backup|restore|update))/; }
  /** große Vorgänge dürfen länger dauern */
  static timeoutFor(method) {
    return /^(project\.(import|export|open|new|save)|system\.(backup|restore|update)|planner\.|library\.|media\.|audio\.create|video\.create)/.test(method) ? 120000 : 6000;
  }

  /** Themen abonnieren – nur neue werden gesendet (nach dem Wiederverbinden abonniert der Client alle einmal neu) */
  async subscribe(topics) {
    const add = topics.filter((x) => !this.topics.has(x));
    add.forEach((x) => this.topics.add(x));
    if (this.connected && add.length) return this.call('subscribe', { topics: add, encoding: 'base64' });   // ganze Universes kompakt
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
    this.wantLogout = true;
    await fetch('/api/v2/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    this.reconnect();
  }

  /** neu verbinden (z. B. nach dem Anmelden, damit die Verbindung die neue Rolle bekommt) */
  reconnect() {
    this.attempts = 0;
    this.intentional = true;
    if (this.ws && this.ws.readyState <= 1) { this.drop('relogin'); return; }
    this.connectNow();
  }
}

export const ROLE_NAMES = { none: t('nicht angemeldet'), guest: t('Gast'), operator: t('Bediener'), technician: t('Techniker'), admin: t('Admin') };
