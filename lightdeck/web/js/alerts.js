// LightDeck Console – Warnungen aufs Gerät: Server neu gestartet (z. B. Update) und „Ausgang zu den Lampen fehlt“.
// Neue Datei für LightDeck Console (Apache-2.0). Hinweis-Leiste und Vibration; auf Wunsch auch als Mitteilung des Systems
// (Notification), solange die Seite offen ist – auch im Hintergrund-Tab, soweit der Browser sie dort laufen lässt.
import { t } from './i18n.js';
import { setHeldOutputs } from './statusframes.js';

/** @param {{api, st, banner}} ctx */
export function mountAlerts({ api, st, banner }) {
  let lastStarted = Number(localStorage.getItem('ldc.serverStarted')) || 0;
  // Universes mit mindestens einem Ausgang beim letzten Blick (null = noch kein Blick). Gewarnt wird nur, wenn ein Ausgang
  // wegfällt – nicht, wenn ein Universe ohne Ausgang erst jetzt Lampen bekommt (Projekt geladen, Lampe angelegt): das zeigt
  // der Hinweis „kein Ausgang“ im Live-Bereich, und als „hat keinen Ausgang mehr“ verdeckte es andere Hinweise
  let hadOutput = null;
  const log = [];
  function notify(text) {
    log.unshift({ at: new Date(), text }); log.length = Math.min(log.length, 20);
    banner('⚠ ' + text, 'bad');
    navigator.vibrate?.([200, 100, 200]);
    try {
      if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || !document.hasFocus())) new Notification('LightDeck Console', { body: text, tag: 'ldc-alert' });
    } catch { /* Mitteilungen nicht möglich */ }
  }
  api.on('hello', (d) => {
    if (!d?.started) return;
    // gemerkter Stand je Gerät: mehrere offene Tabs warnen nur einmal
    const prev = Number(localStorage.getItem('ldc.serverStarted')) || lastStarted;
    if (prev && d.started !== prev) notify(t('LightDeck wurde neu gestartet (z. B. nach einem Update) – laufende Szenen sind aus, Master und Blackout zurückgesetzt.'));
    lastStarted = d.started; localStorage.setItem('ldc.serverStarted', String(d.started));
  });
  async function checkIo() {
    try {
      const list = await api.call('io.status');
      const used = new Set((st.show?.fixtures || []).map((f) => f.universe));
      if (hadOutput) for (const x of list) if (!x.outputs && hadOutput.has(x.universe) && used.has(x.universe)) notify(t('Universe {u} hat keinen Ausgang mehr – die Lampen bekommen nichts (USB-DMX-Adapter abgezogen?).', { u: x.universe }));
      hadOutput = new Set(list.filter((x) => x.outputs).map((x) => x.universe));
      // pausierte / einzeln abgedunkelte Ausgänge → Hinweis-Band (statusframes.js)
      setHeldOutputs(list.flatMap((x) => (x.held || []).map((h) => ({ universe: x.universe, ...h }))));
    } catch { /* ohne Verbindung */ }
  }
  api.on('io.changed', () => setTimeout(checkIo, 300));
  api.on('open', () => setTimeout(checkIo, 2500));
  setInterval(checkIo, 30000);
  return {
    log: () => log,
    /** Mitteilungen des Systems erlauben (fragt den Browser) */
    async enableNotifications() {
      if (!('Notification' in window)) return t('Dieser Browser kann keine Mitteilungen anzeigen.');
      if (!window.isSecureContext) return t('Mitteilungen gehen nur über https (z. B. die Adresse mit Domain), nicht über die IP-Adresse.');
      const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      return p === 'granted' ? t('Mitteilungen sind an – Warnungen kommen auch, wenn die App im Hintergrund ist (solange sie offen ist).') : t('Mitteilungen wurden nicht erlaubt (in den Einstellungen des Browsers änderbar).');
    },
    check: checkIo,
  };
}
