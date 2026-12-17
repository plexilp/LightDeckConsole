// LightDeck Console – Markierung „🤖 von KI“: was der KI-Assistent (MCP) angelegt hat, bis ein Mensch es übernimmt oder ändert.
// Neue Datei für LightDeck Console (Apache-2.0). Quelle: project.extra „aiCreated“ = { functions: { "<id>": { session, time, entry,
// client } }, songs: { "<Lied-ID>": … } } (Server: lightdeck/server/ldcmcp_changes.cpp). „✓ übernehmen“ = mcp.marks.accept.
// Genutzt in fnselect.js (Auswahlfelder), scenes.js (Liste und Editor) und songs.js (Liste und Editor).
import { t } from './i18n.js';

let fns = new Set(), songs = new Set();
const subs = new Set();

/** hat die KI diese Funktion angelegt (und noch niemand übernommen)? */
export const isAiFn = (id) => fns.has(Number(id));
/** hat die KI dieses Lied angelegt? */
export const isAiSong = (id) => songs.has(String(id));
/** Zeichen vor dem Namen */
export const AI_MARK = '🤖';
/** bei jeder Änderung der Markierungen aufrufen */
export function onAiIndex(fn) { subs.add(fn); return () => subs.delete(fn); }

export function setAiMarks(v) {
  fns = new Set(Object.keys(v?.functions || {}).map(Number));
  songs = new Set(Object.keys(v?.songs || {}));
  for (const fn of subs) { try { fn(); } catch (e) { console.error(e); } }
}

/** Knopf „✓ übernehmen“ (HTML) für eine Funktion bzw. ein Lied */
export const acceptButton = (attr) => `<span class="aimark" title="${t('Von der KI angelegt – bitte prüfen')}">🤖 ${t('von KI')}</span><button type="button" class="aiaccept" ${attr}>✓ ${t('übernehmen')}</button>`;

/** Markierung entfernen (ab Techniker) */
export function acceptAi(api, { functions = [], songs: s = [] }) {
  return api.call('mcp.marks.accept', { functions, songs: s });
}

/** beim Verbinden und bei jeder Änderung von „aiCreated“ (auch von anderen Geräten) neu laden */
export function mountAiIndex(api) {
  let seq = 0;
  const load = async () => {
    const my = ++seq;
    const r = await api.call('project.extra.get', { key: 'aiCreated' }).catch(() => null);
    if (my === seq && r) setAiMarks(r.value);
  };
  api.on('hello', load);
  api.on('project.extra', (d) => { if (!d?.key || d.key === 'aiCreated') load(); });
  return { load };
}
