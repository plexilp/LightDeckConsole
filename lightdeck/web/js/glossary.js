// LightDeck Console – Erklär-Modus: Begriffsliste (Hilfe › Begriffe, Suche Strg+K) und ⓘ an Fachbegriffen in Überschriften und Spalten.
// Neue Datei für LightDeck Console (Apache-2.0). Freigabe: Notion „Paket 1“, Ideen-Sammlung 3 Nr. 8 (lightdeck/docs/KONZEPT-IDEEN-3.md).
//
// - GLOSSARY(): je Begriff Name (übersetzt), Fachwort (z. B. „Chaser“, nicht übersetzt) und ein, zwei einfache Sätze.
// - Einstellung je Gerät „Erklärungen zeigen“ (⚙ › Dieses Gerät, localStorage „ldc.explain“). Vorgabe: an – LightDeck richtet sich an
//   Ehrenamtliche ohne Licht-Vorwissen; die ⓘ sind klein, wer die Begriffe kennt, schaltet sie einmal aus. Im Kiosk nie.
// - ⓘ-Stellen (PLACES): feste Überschriften/Spaltenköpfe aus index.html und den Modulen, dazu in der Brotkrumen-Zeile der Begriff der
//   Einrichten-Seite (Szenen → „Szene“ …). Nie an selbst vergebenen Namen. Die ⓘ hängt ein MutationObserver (gebündelt) an,
//   das Antippen öffnet die kleine Erklärung aus js/pagekit.js (infoTip) mit „📖 Alle Begriffe“.
import { t } from './i18n.js';

export const EXPLAIN = 'ldc.explain';
/** Erklärungen auf diesem Gerät zeigen? (Vorgabe an) */
export const explainOn = () => localStorage.getItem(EXPLAIN) !== '0';

/** alle Begriffe (Reihenfolge = Begriffsliste) */
export const GLOSSARY = () => [
  { id: 'universe', name: t('Universe'), alias: 'DMX Universe', text: t('Ein Universe ist ein DMX-Strang mit 512 Kanälen – meist ein Kabel oder ein Netzwerk-Ausgang. Für mehr als 512 Kanäle braucht es ein zweites Universe.') },
  { id: 'address', name: t('DMX-Adresse'), alias: 'DMX Address', text: t('Die Adresse ist der erste Kanal einer Lampe in ihrem Universe (1–512). Sie wird an der Lampe eingestellt und muss hier genauso stehen.') },
  { id: 'channel', name: t('Kanal'), alias: 'Channel', text: t('Ein Kanal ist ein Wert von 0 bis 255 für eine Eigenschaft der Lampe, z. B. Helligkeit, Rot oder Schwenken. Eine Lampe belegt meist mehrere Kanäle hintereinander.') },
  { id: 'mode', name: t('Modus'), alias: 'Mode', text: t('Viele Lampen können mit unterschiedlich vielen Kanälen arbeiten (z. B. 3 oder 8). Der Modus hier muss zur Einstellung an der Lampe passen.') },
  { id: 'fixturetype', name: t('Gerätetyp'), alias: 'Fixture Definition', text: t('Die Beschreibung eines Lampenmodells: welche Kanäle es hat und was sie tun. Ohne passenden Gerätetyp weiß das Pult nicht, wie es die Lampe steuert.') },
  { id: 'output', name: t('Ausgang'), alias: 'Output', text: t('Der Weg, auf dem das Licht zu den Lampen kommt: USB-DMX-Adapter, Art-Net oder sACN. Ohne Ausgang bleiben die Lampen dunkel.') },
  { id: 'function', name: t('Funktion'), alias: 'Function', text: t('Oberbegriff für alles, was Licht macht: Szene, Ablauf, Sequenz, Kollektion, RGB-Muster, Bewegung, Show, Skript, Audio.') },
  { id: 'scene', name: t('Szene'), alias: 'Scene', text: t('Ein gespeichertes Lichtbild: feste Farben und Helligkeiten für bestimmte Lampen, z. B. „Gottesdienst hell“.') },
  { id: 'chaser', name: t('Ablauf'), alias: 'Chaser', text: t('Spielt Szenen Schritt für Schritt nacheinander – von Hand mit „Weiter“ oder von selbst nach Zeit.') },
  { id: 'sequence', name: t('Sequenz'), alias: 'Sequence', text: t('Wie ein Ablauf, aber jeder Schritt speichert sein Licht direkt im Schritt – ohne eigene Szene.') },
  { id: 'collection', name: t('Kollektion'), alias: 'Collection', text: t('Startet mehrere Funktionen gleichzeitig mit einem Knopf, z. B. eine Szene und ein Lauflicht.') },
  { id: 'rgbmatrix', name: t('RGB-Muster'), alias: 'RGB Matrix', text: t('Lässt Farben über mehrere Lampen laufen: Lauflicht, Regenbogen, Farbwellen.') },
  { id: 'efx', name: t('Bewegung'), alias: 'EFX', text: t('Lässt Moving Heads Kreise, Achten oder Linien fahren, ohne jede Position einzeln einzustellen.') },
  { id: 'show', name: t('Show'), alias: 'Show', text: t('Legt Funktionen auf eine Zeitleiste, auch passend zu Musik – sie läuft dann von selbst ab.') },
  { id: 'palette', name: t('Palette'), alias: 'Palette', text: t('Eine gespeicherte Farbe oder Position zum Wiederverwenden. Ändert man die Palette, ändern sich alle Szenen mit, die sie benutzen.') },
  { id: 'group', name: t('Gruppe'), alias: 'Fixture Group', text: t('Mehrere Lampen unter einem Namen, z. B. „Altar“. So lassen sie sich zusammen schalten und einfärben.') },
  { id: 'chgroup', name: t('Kanalgruppe'), alias: 'Channel Group', text: t('Bestimmte Kanäle mehrerer Lampen zusammen auf einem Regler, z. B. alle Schwenk-Kanäle (Pan).') },
  { id: 'layout', name: t('Layout'), alias: 'Virtual Console', text: t('Die Bedienoberfläche mit Knöpfen und Fadern unter „Bedienen“. Jedes Tablet kann ein anderes Layout zeigen.') },
  { id: 'override', name: t('Übersteuerung'), alias: 'Override', text: t('Ein Wert, den du gerade von Hand setzt (Fader, Gruppen-Farbe, Mischpult). Er hat Vorrang vor laufenden Szenen, bis du ihn freigibst.') },
  { id: 'blackout', name: t('Blackout'), alias: 'Blackout', text: t('Macht alle Lampen sofort dunkel, ohne die laufenden Szenen zu beenden. Wieder aus – und alles leuchtet wie vorher.') },
  { id: 'grandmaster', name: t('Master'), alias: 'Grand Master', text: t('Der Master-Regler dimmt alle Lampen zusammen – praktisch, um am Ende alles langsam herunterzufahren.') },
  { id: 'precedence', name: t('Vorrang'), alias: 'HTP / LTP', text: t('Regelt, wer gewinnt, wenn zwei Funktionen denselben Kanal setzen: bei Helligkeit der höhere Wert (HTP), bei Farbe und Bewegung der zuletzt gesetzte (LTP).') },
  { id: 'fade', name: t('Überblenden'), alias: 'Fade', text: t('Statt hart umzuschalten, geht das Licht in der eingestellten Zeit weich in den nächsten Zustand über.') },
  { id: 'pool', name: t('Vorrat'), alias: 'Pool', text: t('Lampen im Vorrat hängen gerade nicht. Sie behalten Szenenwerte, Gruppen und Platz im Raum und lassen sich später wieder einsetzen.') },
  { id: 'artnet', name: 'Art-Net', alias: 'Art-Net', text: t('Ein Weg, DMX über das Netzwerk (Kabel oder WLAN) zu schicken – z. B. an einen Netzwerk-Knoten oder LED-Streifen mit WLED.') },
  { id: 'sacn', name: 'sACN', alias: 'E1.31', text: t('Wie Art-Net ein Weg, DMX über das Netzwerk zu schicken. Viele LED-Controller und Pulte können beides.') },
  { id: 'feedback', name: t('Rückmeldung'), alias: 'Feedback', text: t('Das Pult schickt Zustände an ein Bedienteil zurück, z. B. leuchtende Tasten oder Motor-Fader am MIDI-Controller.') },
];

/** Stellen für die ⓘ: Element (CSS), dessen erster Text mit dem (übersetzten) Wort beginnt → Begriff */
const PLACES = () => [
  ['#setupPatch thead th', t('Gerät'), 'fixturetype'],
  ['#setupPatch thead th', t('Universe'), 'universe'],
  ['#setupPatch thead th', t('Adresse'), 'address'],
  ['#setupPatch thead th', t('Kanäle'), 'channel'],
  ['#setupIo .iotable thead th', t('Universe'), 'universe'],
  ['#setupIo h3.iostep', t('2. Ausgänge je Universe'), 'output'],
  ['#dlgChan thead th', t('Überblenden'), 'fade'],
  ['#dlgChan thead th', t('Vorrang'), 'precedence'],
  ['#ovSection > h3', t('Übersteuert'), 'override'],
  ['#areaSetup h3', t('Kanalgruppen'), 'chgroup'],
];
/** Begriff der Einrichten-Seite (Brotkrumen-Zeile) */
const SUB_TERM = { patch: 'address', types: 'fixturetype', groups: 'group', io: 'universe', dmx: 'channel', scenes: 'scene', matrix: 'rgbmatrix',
  efx: 'efx', pal: 'palette', chaser: 'chaser', seq: 'sequence', coll: 'collection', show: 'show', fn: 'function' };

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** ⓘ-Knopf zu einem Begriff (wie infoTip aus pagekit.js, mit Titel und „Alle Begriffe“) */
export function termTip(g) {
  return `<button type="button" class="itip gtip" data-gterm="${g.id}" data-tiptitle="${escHtml(g.name)}" data-tip="${escHtml(g.text)}" aria-label="${escHtml(t('Erklärung'))}: ${escHtml(g.name)}">ⓘ</button>`;
}
const firstText = (el) => { for (const n of el.childNodes) { if (n.nodeType === 3 && n.textContent.trim()) return n.textContent.trim(); if (n.nodeType === 1) return n.textContent.trim(); } return ''; };

/**
 * @param {{api, st, $, esc}} ctx
 * @param {{help, kiosk: boolean}} o
 */
export function mountGlossary(ctx, o) {
  const { st, $ } = ctx;
  let terms = null;
  const all = () => (terms ||= GLOSSARY());
  const byId = (id) => all().find((g) => g.id === id);
  const on = () => !o.kiosk && explainOn();

  // ---------------------------------------------------------------- ⓘ an den Stellen
  function apply() {
    pending = false;
    if (!on()) { for (const b of document.querySelectorAll('.gtip.gmark')) b.remove(); return; }
    for (const [sel, word, id] of PLACES()) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.querySelector(':scope > .gtip') || !firstText(el).startsWith(word)) continue;
        const g = byId(id); if (!g) continue;
        el.insertAdjacentHTML('beforeend', ' ' + termTip(g).replace('class="itip gtip"', 'class="itip gtip gmark"'));
      }
    }
    crumbTerm();
  }
  function crumbTerm() {
    const bar = $('#crumbBar'); if (!bar) return;
    let box = $('#crumbTerm');
    if (!box) { box = document.createElement('span'); box.id = 'crumbTerm'; box.className = 'crumbterm'; $('#crumbs').after(box); }
    const sub = st.area === 'setup' ? document.querySelector('#setupNav button.on')?.dataset.sub : null;
    const id = on() ? SUB_TERM[sub] : null;
    if ((box.dataset.term || '') === (id || '')) return;
    box.dataset.term = id || '';
    box.innerHTML = id ? termTip(byId(id)).replace('class="itip gtip"', 'class="itip gtip gmark"') : '';
  }
  let pending = false;
  const later = () => { if (pending) return; pending = true; setTimeout(apply, 250); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  addEventListener('ldc:place', later);
  apply();

  // ---------------------------------------------------------------- Einstellung je Gerät
  const sw = $('#stExplain');
  if (sw) {
    sw.checked = explainOn();
    sw.addEventListener('change', () => { localStorage.setItem(EXPLAIN, sw.checked ? '1' : '0'); apply(); });
  }

  // ---------------------------------------------------------------- Hilfe › Begriffe
  function render(focus) {
    const body = $('#hlBody');
    body.dataset.loading = 'gloss';   /* eine noch ladende Anleitung (help.js) überschreibt die Begriffe dann nicht */
    body.innerHTML = `<h2>📖 ${escHtml(t('Begriffe'))}</h2><p class="muted">${escHtml(t('Fachwörter aus LightDeck in einfachen Worten. Oben suchen oder einen Begriff aufklappen. Die ⓘ an Überschriften lassen sich unter ⚙ Einstellungen › Dieses Gerät ausschalten („Erklärungen zeigen“).'))}</p>`
      + all().map((g) => `<details class="hsec gloss" data-gterm="${g.id}"${g.id === focus ? ' open' : ''}><summary><b>${escHtml(g.name)}</b>${g.alias && g.alias !== g.name ? ` <span class="muted small" translate="no">${escHtml(g.alias)}</span>` : ''}</summary><p>${escHtml(g.text)}</p></details>`).join('');
    $('#hlSearch').value = ''; body.classList.remove('searching'); body.dataset.empty = '';
    $('#hlAll').textContent = t('Alle aufklappen');
    $('#hlBack').hidden = false;
    body.scrollTop = 0;
    if (focus) setTimeout(() => body.querySelector(`details[data-gterm="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: 'center' }), 30);
  }
  function open(focus) {
    const d = $('#dlgHelp');
    if (!d.open) d.showModal();
    render(focus);
  }
  window.ldcGlossary = open;
  $('#hlTerms')?.addEventListener('click', () => render());
  return {
    open, apply, terms: all, get on() { return on(); },
    /** Treffer für die Suche (orient.js) */
    items: () => all().map((g) => ({ k: 'term', label: g.name, sub: g.alias !== g.name ? g.alias : '', kind: t('Begriff'), ac: 'sys', q: `${g.name} ${g.alias}`, run: () => open(g.id) })),
  };
}
