// LightDeck Console – Tests: eigene Rückfragen (web/js/uidialog.js) wie Browser-Dialoge beantworten.
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Die Oberfläche zeigt statt alert/confirm/prompt eigene Dialoge (<dialog class="uidlg">). Damit vorhandene Tests unverändert mit
// page.on('dialog', (d) => d.accept(…) / d.dismiss()) arbeiten, meldet uidialog.js jede Rückfrage über die hier bereitgestellte
// Funktion window.__ldcDialog; sie löst auf der Seite ein Ereignis 'dialog' mit einem Objekt wie Puppeteers Dialog aus
// (type(), message(), defaultValue(), accept(text?), dismiss()). Die Antwort tippt uidialog.js dann wie ein Mensch in den Dialog
// (Text ins Feld, Knopf drücken) – geprüft wird also der echte Weg. Hört niemand zu, bleibt der Dialog offen (wie ohne Test).
// Echte Browser-Dialoge (nur noch „beforeunload“) kommen weiter direkt von Puppeteer.

/** @param {import('puppeteer-core').Page} page */
export async function bridgeDialogs(page) {
  await page.exposeFunction('__ldcDialog', (info) => new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    if (!page.listenerCount('dialog')) { finish(null); return; }
    page.emit('dialog', {
      type: () => info.type,
      message: () => info.message,
      defaultValue: () => info.defaultValue ?? '',
      accept: async (text) => finish({ ok: true, value: text ?? info.defaultValue ?? '' }),
      dismiss: async () => finish({ ok: false }),
      handled: false,
    });
  }));
}
