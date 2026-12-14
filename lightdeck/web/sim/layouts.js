// Layouts der Bedienoberfläche (DMX Live): mehrere Layouts mit Seiten, darauf Buttons (Funktionen) und Überschriften.
// Gespeichert auf dem Server (für alle Geräte gleich); welches Layout ein Gerät zeigt, merkt sich der Browser.
//
// Layout:  { id, name, pages: [{ id, name, items: [...] }] }
// Button:  { id, type: 'fn', fn: <Funktions-ID im Simulator>, label?: '', color?: '#rrggbb', size?: 's'|'w'|'t'|'b', action?: 'default'|'toggle'|'flash' }
// Überschrift: { id, type: 'label', text }
// Fader:   { id, type: 'fader', kind: 'playback'|'level', fn (bei playback), fixtures: [Lampen-IDs] + groups: [Gruppen-IDs] (bei level), label, color, size }
//          Gruppen werden erst beim Senden aufgelöst – neue Lampen einer Gruppe sind automatisch dabei
//   playback = Helligkeit einer Szene/eines Chasers/Effekts (startet ab > 0), level = Helligkeit bestimmter Lampen
//   size: s = normal, w = doppelt breit, t = doppelt hoch, b = groß (2×2)

import { t } from '../js/i18n.js';

export const AUTO_LAYOUT = 'auto';
export const SIZES = { s: t('normal'), w: t('breit'), t: t('hoch'), b: t('groß') };
export const ACTIONS = { default: t('wie in der Szene eingestellt'), toggle: t('umschalten (an/aus)'), flash: t('blitzen (an, solange gedrückt)') };

let seq = 1;
export const uid = (p) => p + Date.now().toString(36) + (seq++).toString(36);

export function createLayout(name, functions = []) {
  return { id: uid('ly'), name: name || t('Neues Layout'), pages: [{ id: uid('pg'), name: t('Seite 1'), items: functions.map((f) => fnItem(f.id)) }] };
}
export const fnItem = (fnId, extra = {}) => ({ id: uid('it'), type: 'fn', fn: fnId, label: '', color: '', size: 's', action: 'default', ...extra });
export const faderItem = (extra = {}) => ({ id: uid('fa'), type: 'fader', kind: 'playback', fn: '', fixtures: [], groups: [], label: '', color: '', size: 't', ...extra });
export const FADER_KINDS = { playback: t('Helligkeit einer Szene / eines Chasers / Effekts'), level: t('Helligkeit bestimmter Lampen'),
  channels: t('Beliebige Kanäle (Kanalgruppe) – z. B. Pan, Zoom, Farbrad') };
export const labelItem = (text) => ({ id: uid('it'), type: 'label', text: text || t('Überschrift') });
export const newPage = (name) => ({ id: uid('pg'), name: name || t('Seite'), items: [] });

/** aufräumen: ungültige Einträge entfernen, fehlende Felder ergänzen */
export function normalizeLayouts(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((l) => l && typeof l.id === 'string').map((l) => ({
    id: l.id, name: String(l.name || 'Layout').slice(0, 60),
    pages: (Array.isArray(l.pages) && l.pages.length ? l.pages : [newPage('Seite 1')]).map((p) => ({
      id: p.id || uid('pg'), name: String(p.name || 'Seite').slice(0, 40),
      items: (p.items || []).filter((it) => it && ['fn', 'label', 'fader'].includes(it.type)).map((it) => (it.type === 'label'
        ? { id: it.id || uid('it'), type: 'label', text: String(it.text || '').slice(0, 80) }
        : it.type === 'fader'
          ? { id: it.id || uid('fa'), type: 'fader', kind: ['level', 'channels'].includes(it.kind) ? it.kind : 'playback', fn: String(it.fn || ''),
            /* LightDeck Console: Fader auf eine Kanalgruppe – Bereich, Umkehren, bei 0 freigeben */
            ...(it.kind === 'channels' ? { chgroup: Number(it.chgroup) || 0, min: Math.max(0, Math.min(255, Number(it.min) || 0)), max: Math.max(0, Math.min(255, Number(it.max ?? 255))),
              invert: !!it.invert, release0: it.release0 !== false } : {}),
            fixtures: Array.isArray(it.fixtures) ? it.fixtures.map(String).slice(0, 200) : [],
            groups: Array.isArray(it.groups) ? it.groups.map(String).slice(0, 50) : [], label: String(it.label || '').slice(0, 40),
            color: /^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '', size: SIZES[it.size] ? it.size : 't' }
          : { id: it.id || uid('it'), type: 'fn', fn: String(it.fn || ''), label: String(it.label || '').slice(0, 40),
          color: /^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '', size: SIZES[it.size] ? it.size : 's', action: ACTIONS[it.action] ? it.action : 'default' })),
    })),
  }));
}

/** effektives Verhalten eines Buttons */
export function itemAction(item, fn) {
  if (item.action === 'flash') return 'Flash';
  if (item.action === 'toggle') return 'Toggle';
  return fn?.liveAction === 'Flash' ? 'Flash' : 'Toggle';
}

/** Element auf der Seite verschieben (dir -1 = nach vorn, +1 = nach hinten) */
export function moveItem(page, itemId, dir) {
  const i = page.items.findIndex((x) => x.id === itemId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= page.items.length) return false;
  [page.items[i], page.items[j]] = [page.items[j], page.items[i]];
  return true;
}
