// LightDeck Console – Gesundheits-Check „✓ Bereit für die Veranstaltung?“ (🧰 Werkzeuge, ☰ › Hilfe, Einrichten-Startseite).
// Neue Datei für LightDeck Console (Apache-2.0). Freigabe: Notion „Paket 1“, Ideen-Sammlung 3 Nr. 9 (lightdeck/docs/KONZEPT-IDEEN-3.md).
//
// Sammelt, was es schon gibt (Verbindung connstate/ldc.js, health.get, io.status, engine.get, fixture.list, project.info,
// system.backups.list, smarthome.status, https.status, project.extra „audioTriggers“ + audio.trigger.state, system.time,
// system.update.check, Akku und „Bildschirm wach halten“ des Geräts) und wertet es in js/core/healthcheck.js aus.
// Ergebnis: „Alles bereit ✓“ oder Liste nach Fehler / Warnung / Hinweis mit kurzer Erklärung und Sprung zur Stelle (orient.js) –
// sehen dürfen alle, springen zum Beheben ab Techniker (Geräte-Einstellungen dieses Browsers alle). Letzte Prüfung merkt sich der
// Browser (localStorage „ldc.ready.last“). Kein freier Speicher des Pults: dafür gibt es keine günstige Quelle in der API.
import { t, tn, locale, tServer } from './i18n.js';
import { evaluateHealth, summarize } from './core/healthcheck.js';
import { smartState } from './smarthome.js';

const LAST = 'ldc.ready.last';
const WAKE = 'ldc.wakeLock';

/** Titel und Erklärung je Prüfung (vars aus core/healthcheck.js) */
const TEXT = {
  'conn.off': () => [t('Keine Verbindung zum Pult'), t('Dieses Gerät erreicht LightDeck gerade nicht. WLAN prüfen; das Pult muss eingeschaltet sein.')],
  'conn.slow': (v) => [t('Verbindung langsam ({ms} ms)', v), t('Befehle kommen verzögert an. Näher an den WLAN-Router gehen oder das Pult per Kabel anschließen.')],
  'conn.drops': (v) => [t('Verbindung bricht ab ({n}× seit dem Öffnen)', v), t('Das WLAN ist unzuverlässig. Für die Veranstaltung besser einen festen Platz mit gutem Empfang wählen.')],
  'conn.ok': (v) => [t('Verbindung zum Pult gut ({ms} ms)', v)],
  'fx.none': () => [t('Noch keine Lampen angelegt'), t('Ohne Lampen gibt es nichts zu steuern. Unter Einrichten › Geräte anlegen.')],
  'fx.overlap': (v) => [t('Adressen überschneiden sich: „{a}“ und „{b}“ (Universe {u})', v), t('Beide Lampen benutzen dieselben DMX-Kanäle und reagieren gemeinsam. Eine Adresse ändern (an der Lampe und hier).')],
  'fx.over512': (v) => [t('„{name}“ reicht über Kanal 512 hinaus (bis {end})', v), t('Ein Universe hat nur 512 Kanäle – der Rest kommt nie an. Adresse kleiner wählen oder ein anderes Universe nehmen.')],
  'fx.addr': (v) => [tn(v.n, '1 Lampe, Adressen ohne Überschneidung', '{n} Lampen, Adressen ohne Überschneidung')],
  'fx.notype': (v) => [t('„{name}“ hat keinen Gerätetyp', v), t('Das Pult weiß nicht, welche Kanäle die Lampe hat. Gerätetyp zuordnen oder die Lampe ersetzen.')],
  'fx.generic': (v) => [tn(v.n, '1 Lampe mit allgemeinem Gerätetyp („Generic“)', '{n} Lampen mit allgemeinem Gerätetyp („Generic“)'), t('Das geht, aber mit dem echten Modell stimmen Farben und Kanäle genauer. Mit ⇄ ersetzen, wenn das Modell bekannt ist.')],
  'fx.types': () => [t('Alle Lampen haben einen Gerätetyp')],
  'fx.loaderrors': (v) => [t('Beim Laden fehlten Gerätetypen'), t('QLC+ meldete: {text}', v)],
  'fx.service': (v) => [t('Wartung fällig'), tServer(v.text || '')],
  'out.none': (v) => [t('Universe {u} hat keinen Ausgang', v), t('Die Lampen in diesem Universe bekommen kein Signal. Unter DMX & Eingänge einen Ausgang (USB-DMX, Art-Net …) wählen.')],
  'out.missing': (v) => [t('Ausgang von Universe {u} nicht gefunden', v), t('Der DMX-Adapter ist abgesteckt oder der Netzwerk-Knoten nicht erreichbar. Kabel prüfen, dann unter DMX & Eingänge neu suchen.')],
  'out.paused': (v) => [t('Ausgang von Universe {u} ist pausiert', v), t('Er sendet gerade nichts. Unter DMX & Eingänge wieder einschalten.')],
  'out.blackout': (v) => [t('Ausgang von Universe {u} ist abgedunkelt', v), t('Dieser Ausgang hat einen eigenen Blackout. Unter DMX & Eingänge aufheben.')],
  'out.noadapter': () => [t('Kein DMX-Adapter und kein Netzwerk-Ausgang'), t('Nur interne Ausgänge (Loopback) sind gewählt – echte Lampen bekommen nichts.')],
  'out.ok': (v) => [t('Ausgänge da: {names}', v)],
  'engine.blackout': () => [t('Blackout ist an'), t('Alle Lampen sind dunkel. Rechts in der Master-Leiste „Blackout“ ausschalten.')],
  'engine.master0': () => [t('Master steht auf 0'), t('Der Master dimmt alle Lampen auf dunkel. Den Master-Regler hochziehen.')],
  'proj.unnamed': () => [t('Projekt hat noch keinen Namen'), t('Ohne Namen wird nicht automatisch gespeichert. Unter Projekte einen Namen geben.')],
  'proj.unsaved': () => [t('Ungespeicherte Änderungen'), t('Jetzt speichern, damit nach einem Neustart alles wieder da ist.')],
  'proj.saved': () => [t('Projekt gespeichert')],
  'proj.autosaveoff': () => [t('Automatisch speichern ist aus'), t('Änderungen gehen bei einem Stromausfall verloren. In den Projekt-Einstellungen einschalten.')],
  'proj.autosave': () => [t('Automatisch speichern ist an')],
  'backup.none': () => [t('Noch keine Sicherung'), t('Eine Sicherung hilft, wenn das Gerät ausfällt. Unter Projekte › Automatische Sicherung anlegen.')],
  'backup.old': (v) => [t('Letzte Sicherung vor {days} Tagen', v), t('Vor der Veranstaltung eine frische Sicherung anlegen.')],
  'backup.off': () => [t('Automatische Sicherung ist aus'), t('Unter Projekte › Automatische Sicherung einschalten.')],
  'backup.ok': (v) => [v.days ? t('Letzte Sicherung vor {days} Tagen', v) : t('Sicherung von heute')],
  'smart.error': () => [t('Smart Home: Bridge nicht erreichbar'), t('Die Hue-Lampen reagieren vielleicht nicht. Bridge und Netzwerk prüfen.')],
  'smart.off': () => [t('Smart Home ist ausgeschaltet'), t('Die Hue-Lampen werden nicht mitgesteuert. Absicht? Sonst unter Smart Home einschalten.')],
  'smart.ok': () => [t('Smart Home bereit')],
  'https.down': (v) => [t('HTTPS läuft nicht'), v.error ? t('Fehler: {error}', v) : t('HTTPS ist eingeschaltet, antwortet aber nicht. Unter Einstellungen › System prüfen.')],
  'https.expired': () => [t('HTTPS-Zertifikat abgelaufen'), t('Browser warnen jetzt. Unter Einstellungen › System erneuern.')],
  'https.soon': (v) => [t('HTTPS-Zertifikat läuft in {days} Tagen ab', v), t('Es erneuert sich normalerweise selbst – sonst unter Einstellungen › System erneuern.')],
  'https.ok': () => [t('HTTPS-Zertifikat gültig')],
  'audio.off': () => [t('Licht nach Musik: kein Ton vom Mikrofon'), t('Die Regeln sind an, aber der Toneingang liefert nichts. Mikrofon prüfen (Einrichten › Audio & Video).')],
  'audio.ok': () => [t('Licht nach Musik: Toneingang läuft')],
  'dev.battery': (v) => [t('Akku dieses Geräts nur noch {pct} %', v), t('Ladekabel anschließen, bevor es losgeht.')],
  'dev.batteryok': (v) => [t('Akku dieses Geräts {pct} %', v)],
  'dev.batterylow': (v) => [t('Akku dieses Geräts {pct} %', v), t('Für eine längere Veranstaltung besser ans Ladekabel.')],
  'dev.wake': () => [t('Bildschirm geht von selbst aus'), t('Mitten in der Veranstaltung wird der Bildschirm dunkel. „Bildschirm wach halten“ einschalten.')],
  'dev.wakeok': () => [t('Bildschirm bleibt wach')],
  'dev.clock': (v) => [t('Uhrzeit weicht um {min} Minuten ab', v), t('Uhr des Pults und dieses Geräts unterscheiden sich – Zeitpläne starten dann zur falschen Zeit. Uhrzeit des Pults (Internet/Zeitserver) prüfen.')],
  'dev.clockok': () => [t('Uhrzeit von Pult und Gerät stimmt')],
  'sys.update': () => [t('Ein Update ist verfügbar'), t('Nicht direkt vor der Veranstaltung installieren – lieber danach.')],
};
const SEV = () => ({ error: [t('Fehler'), '✕'], warn: [t('Warnung'), '⚠'], info: [t('Hinweis'), 'ⓘ'] });

/**
 * @param {{api, st, $, esc, banner, canSetup, canOperate, askLogin}} ctx
 * @param {{jump: (go) => void, settings: {open: (tab) => void}, runMenu: (m) => void, lampFind: {start: Function}}} o
 */
export function mountHealthCheck(ctx, o) {
  const { api, st, esc } = ctx;
  const dlg = document.createElement('dialog');
  dlg.id = 'dlgReady'; dlg.className = 'wide readydlg'; dlg.dataset.ac = 'sys';
  dlg.setAttribute('aria-labelledby', 'rdTitle');
  document.body.append(dlg);
  let res = null, busy = false;

  const last = () => { try { return JSON.parse(localStorage.getItem(LAST) || 'null'); } catch { return null; } };
  const when = (ms) => new Date(ms).toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  /** kleine Zeile für die Startseite: „Zuletzt geprüft: …“ */
  function lastLine() {
    const l = last(); if (!l) return t('Noch nicht geprüft');
    const what = l.error || l.warn ? [l.error ? tn(l.error, '1 Fehler', '{n} Fehler') : '', l.warn ? tn(l.warn, '1 Warnung', '{n} Warnungen') : ''].filter(Boolean).join(', ') : t('alles bereit');
    return t('Zuletzt geprüft: {when} – {what}', { when: when(l.at), what });
  }

  async function gather() {
    const can = (r) => api.can(r);
    const call = (m, p) => api.call(m, p).catch(() => undefined);
    const tAsk = Date.now();
    const [fixtures, info, io, health, engine, backups, smart, https, audioCfg, audioState, time, update, battery] = await Promise.all([
      call('fixture.list'), call('project.info'), call('io.status'), call('health.get'), call('engine.get'),
      can('admin') ? call('system.backups.list') : undefined, call('smarthome.status'), can('admin') ? call('https.status') : undefined,
      call('project.extra.get', { key: 'audioTriggers' }), call('audio.trigger.state'), call('system.time'),
      can('technician') ? call('system.update.check', { refresh: false }) : undefined,
      navigator.getBattery ? navigator.getBattery().then((b) => ({ level: b.level, charging: b.charging })).catch(() => null) : null,
    ]);
    const tGot = Date.now();
    const ac = audioCfg?.value;
    return {
      now: Date.now(),
      conn: { connected: api.connected, rtt: api.rtt || 0, drops: api.stats?.drops || 0, timeouts: api.stats?.timeouts || 0 },
      fixtures, pool: info?.pool ?? null, io, warnings: health?.warnings, engine,
      project: info && can('technician') ? info : undefined,
      backups, smart: smart ? smartState(smart).key : undefined, https,
      audio: ac ? { enabled: !!ac.enabled, rules: (ac.bars || []).length, capturing: !!audioState?.capturing } : undefined,
      battery,
      wake: { supported: 'wakeLock' in navigator, on: localStorage.getItem(WAKE) === '1' },
      serverTime: time, serverTimeAt: Math.round((tAsk + tGot) / 2),
      update,
    };
  }
  async function check() {
    if (busy) return;
    busy = true;
    render(true);
    try { res = evaluateHealth(await gather()); } finally { busy = false; }
    const s = summarize(res);
    localStorage.setItem(LAST, JSON.stringify({ at: Date.now(), error: s.error, warn: s.warn, info: s.info }));
    render();
    window.dispatchEvent(new Event('ldc:ready'));   /* Startseite: „Zuletzt geprüft“ neu */
  }
  /** Sprungziel erlaubt? Geräte-Einstellungen dieses Browsers alle, alles andere ab Techniker */
  const canJump = (go) => !!go && (go.settings === 'geraet' || ctx.canSetup());
  function itemHtml(it, i) {
    const [title, text] = (TEXT[it.id] || (() => [it.id]))(it.vars || {});
    const [, icon] = SEV()[it.sev];
    const jump = canJump(it.go) ? `<button type="button" class="jchip" data-ac="sys" data-rdgo="${i}">${esc(t('Beheben'))} ↗</button>` : '';
    return `<li class="rditem ${it.sev}" data-rdid="${esc(it.id)}"><span class="rdicon" aria-hidden="true">${icon}</span>
      <div class="rdtext"><b>${esc(title)}</b>${text ? `<p class="small muted">${esc(text)}</p>` : ''}</div>${jump}</li>`;
  }
  function render(loading = false) {
    const l = last();
    let body = '';
    if (loading || !res) body = `<p class="rdbusy muted">⟳ ${esc(t('Prüfe …'))}</p>`;
    else {
      const s = summarize(res);
      const sevs = SEV();
      body = s.ready
        ? `<div class="rdall ok" data-rdready="1"><span class="rdbig">✓</span><div><b>${esc(t('Alles bereit ✓'))}</b><p class="small muted">${esc(s.info ? tn(s.info, 'Dazu 1 Hinweis.', 'Dazu {n} Hinweise.') : t('Nichts gefunden, was stören könnte.'))}</p></div></div>`
        : `<div class="rdall bad" data-rdready="0"><span class="rdbig">⚠</span><div><b>${esc([s.error ? tn(s.error, '1 Fehler', '{n} Fehler') : '', s.warn ? tn(s.warn, '1 Warnung', '{n} Warnungen') : ''].filter(Boolean).join(' · '))}</b>
            <p class="small muted">${esc(t('Bitte vor der Veranstaltung ansehen.'))}</p></div></div>`;
      for (const sev of ['error', 'warn', 'info']) {
        const list = res.issues.map((x, i) => [x, i]).filter(([x]) => x.sev === sev);
        if (!list.length) continue;
        body += `<h3 class="rdh ${sev}">${sevs[sev][1]} ${esc(sevs[sev][0])} <small class="muted">${list.length}</small></h3><ul class="rdlist">${list.map(([x, i]) => itemHtml(x, i)).join('')}</ul>`;
      }
      if (res.issues.some((x) => x.go) && !ctx.canSetup()) body += `<p class="small muted">${esc(t('Beheben können Techniker und Admins – bitte Bescheid geben.'))}</p>`;
      if (res.passed.length) {
        body += `<details class="rdpassed"><summary>✓ ${esc(tn(res.passed.length, '1 Prüfung in Ordnung', '{n} Prüfungen in Ordnung'))}</summary><ul class="rdlist">${
          res.passed.map((p) => `<li class="rditem ok" data-rdid="${esc(p.id)}"><span class="rdicon" aria-hidden="true">✓</span><div class="rdtext">${esc((TEXT[p.id] || (() => [p.id]))(p.vars || {})[0])}</div></li>`).join('')}</ul></details>`;
      }
    }
    dlg.innerHTML = `<form method="dialog"><h2 id="rdTitle">✓ ${esc(t('Bereit für die Veranstaltung?'))}</h2>
      <p class="small muted rdlast">${esc(l ? lastLine() : t('Prüft Verbindung, Ausgänge, Adressen, Gerätetypen, Speichern, Sicherung und dieses Gerät.'))}</p>
      <div class="rdbody">${body}</div>
      <div class="row wrap rdbtns"><button type="button" data-rdagain ${loading ? 'disabled' : ''}>⟳ ${esc(t('Nochmal prüfen'))}</button>
        ${ctx.canOperate() ? `<button type="button" data-rdtest title="${esc(t('Alle Lampen nacheinander kurz blinken lassen – leuchten alle?'))}">💡 ${esc(t('Licht-Test'))}</button>` : ''}
        <span class="grow"></span><button value="ok" class="primary">${esc(t('Schließen'))}</button></div></form>`;
  }
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-rdagain]')) { check(); return; }
    if (e.target.closest('[data-rdtest]')) { dlg.close(); o.lampFind.start('test'); return; }
    const b = e.target.closest('[data-rdgo]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const go = res?.issues[Number(b.dataset.rdgo)]?.go; if (!canJump(go)) return;
    dlg.close();
    if (go.settings) o.settings.open(go.settings);
    else if (go.menu) o.runMenu(go.menu);
    else o.jump(go);
  });

  function open() {
    if (!dlg.open) dlg.showModal();
    check();
  }
  // Einrichten-Startseite: Knopf ganz oben mit „Zuletzt geprüft: …“
  const home = document.getElementById('setupHome');
  if (home) {
    home.insertAdjacentHTML('afterbegin', `<button type="button" id="homeReady" class="readytile" data-ac="sys"><span class="rdbig" aria-hidden="true">✓</span>
      <span class="rttext"><b>${esc(t('Bereit für die Veranstaltung?'))}</b><small id="homeReadyLast" class="muted"></small></span><span aria-hidden="true">›</span></button>`);
    const upd = () => { const el = document.getElementById('homeReadyLast'); if (el) el.textContent = lastLine(); };
    document.getElementById('homeReady').addEventListener('click', open);
    addEventListener('ldc:ready', upd); addEventListener('ldc:place', upd); upd();
  }
  return { open, check, lastLine, get result() { return res; } };
}
