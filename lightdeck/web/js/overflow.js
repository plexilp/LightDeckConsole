// LightDeck Console – „⋯ Mehr“-Menüs und das Werkzeug-Menü 🧰 (Redesign R1, Knopf-Stufen).
// Neue Datei für LightDeck Console (Apache-2.0).
//
// Markup: <span class="ovf"><button class="ovfbtn" aria-haspopup="menu" aria-expanded="false">⋯ Mehr</button>
//           <div class="ovfmenu" role="menu"><button role="menuitem">…</button> …</div></span>
// - Antippen öffnet/schließt; ein Eintrag führt seine Aktion aus (eigener Klick-Handler am Knopf) und schließt das Menü
// - schließt bei Tipp daneben, Escape (Fokus zurück auf den Knopf) und wenn der Knopf weggescrollt wird; bei Größenänderung neu ausgerichtet
// - Pfeiltasten ↑/↓, Pos1/Ende wandern durch die Einträge
// - Lage: fest am Knopf (position: fixed), damit kein scrollender Bereich das Menü abschneidet; rechtsbündig, wenn rechts der Platz fehlt
// Die Knöpfe behalten ihre IDs: Tests und Tastenkürzel lösen sie weiter direkt aus (element.click()).

const items = (menu) => [...menu.querySelectorAll(':scope > button, :scope > a')].filter((b) => !b.hidden && !b.disabled && b.offsetParent !== null);

export function closeOverflow(except = null) {
  for (const w of document.querySelectorAll('.ovf.open')) {
    if (w === except) continue;
    w.classList.remove('open');
    w.querySelector('.ovfbtn')?.setAttribute('aria-expanded', 'false');
  }
}

function place(wrap) {
  const btn = wrap.querySelector('.ovfbtn'), menu = wrap.querySelector('.ovfmenu');
  if (!btn || !menu || getComputedStyle(menu).position !== 'fixed') return;
  const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
  menu.style.maxHeight = '';
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = r.right - mw;                     // rechtsbündig am Knopf
  if (left < 8) left = Math.min(r.left, vw - mw - 8);
  left = Math.max(8, left);
  let top = r.bottom + 6;
  const below = vh - top - 8, above = r.top - 14;
  if (mh > below && above > below) { top = Math.max(8, r.top - 6 - Math.min(mh, above)); menu.style.maxHeight = above + 'px'; }
  else menu.style.maxHeight = Math.max(120, below) + 'px';
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

let openedAt = 0;
export function openOverflow(wrap, focusFirst = false) {
  openedAt = performance.now();
  closeOverflow(wrap);
  document.getElementById('menu')?.setAttribute('hidden', '');   // ☰ zu
  wrap.classList.add('open');
  wrap.querySelector('.ovfbtn')?.setAttribute('aria-expanded', 'true');
  place(wrap);
  if (focusFirst) items(wrap.querySelector('.ovfmenu'))[0]?.focus();
}

export function mountOverflow() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('.ovfbtn');
    if (btn) {
      const wrap = btn.closest('.ovf');
      if (wrap.classList.contains('open')) closeOverflow(); else openOverflow(wrap, e.detail === 0);
      return;
    }
    const inMenu = e.target.closest?.('.ovfmenu');
    if (inMenu && e.target.closest('button, a')) { closeOverflow(); return; }   // Eintrag gewählt (seine Aktion läuft schon)
    if (!inMenu) closeOverflow();
  });
  document.addEventListener('keydown', (e) => {
    const wrap = document.querySelector('.ovf.open'); if (!wrap) return;
    const menu = wrap.querySelector('.ovfmenu');
    if (e.key === 'Escape') { e.stopPropagation(); closeOverflow(); wrap.querySelector('.ovfbtn')?.focus(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const list = items(menu); if (!list.length) return;
    e.preventDefault(); e.stopPropagation();
    const i = list.indexOf(document.activeElement);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
    list[n].focus();
  }, true);
  addEventListener('resize', () => { const w = document.querySelector('.ovf.open'); if (w) place(w); });   /* Drehen, Tastatur: neu ausrichten */
  // Scrollen der Seite/eines Bereichs: Menü stünde sonst neben seinem Knopf – schließen (Scrollen im Menü selbst bleibt)
  // (nur wenn der Knopf mitwandert und nicht gleich nach dem Öffnen – das Fokussieren des ersten Eintrags kann kurz scrollen)
  document.addEventListener('scroll', (e) => {
    const wrap = document.querySelector('.ovf.open'); if (!wrap || performance.now() - openedAt < 400) return;
    const el = e.target.nodeType === 9 ? document.documentElement : e.target;
    if (el.contains?.(wrap) && !el.closest?.('.ovfmenu')) closeOverflow();
  }, true);
}
