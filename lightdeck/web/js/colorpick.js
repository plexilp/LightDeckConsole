// LightDeck Console – Farbe holen statt wählen: Pipette (Bildschirm), Kamera mit Fadenkreuz, Farbe aus einem Bild/Foto.
// Neue Datei für LightDeck Console (Apache-2.0). Hängt sich in die Farbauswahl (colorpop.js) – damit gibt es die Knöpfe überall,
// wo ein Farbpunkt ist (Szenen, Gruppen-Farbe, Schnellzugriff, Paletten, Generator …).
// Kamera und Bild zeigen die gemessene Farbe sofort auf den Lampen (Live-Vorschau über denselben Weg wie das Farbfeld der
// Farbauswahl, höchstens 10 × je Sekunde); „✓ Übernehmen“ friert sie ein, „Abbrechen“ stellt die vorige Farbe wieder her.
// Messen und Ausgleichen: js/core/colorsample.js. Bilder bleiben im Browser (nichts wird hochgeladen), große Fotos werden verkleinert.
import { t } from './i18n.js';
import { SAMPLE_SIZE, averageRegion, emaRgb, normalizeColor, fitSize, rgbToHex } from './core/colorsample.js';

const RAW_KEY = 'ldc.cpRaw';
const PREVIEW_MS = 100;        // Live-Vorschau höchstens 10 × je Sekunde
const CAM_ALPHA = 0.25;        // Glättung der Kamera je Bild (Anteil des neuen Werts)
const LOUPE_SRC = 23;          // Lupe: so viele Bildpunkte um das Fadenkreuz, vergrößert

export const hasEyeDropper = () => typeof window !== 'undefined' && 'EyeDropper' in window;
export const cameraPossible = () => !!(window.isSecureContext && navigator.mediaDevices?.getUserMedia);

/** Knopfleiste für die Farbauswahl (Dateiwahl als <label>, damit sie auch auf iPhone/iPad sicher aufgeht) */
export function pickRowHtml() {
  return `<div class="cppick" role="group" aria-label="${t('Farbe übernehmen von …')}">
    ${hasEyeDropper() ? `<button type="button" data-pick="eye" title="${t('Pipette: Farbe vom Bildschirm nehmen')}" aria-label="${t('Pipette: Farbe vom Bildschirm nehmen')}">💧 ${t('Pipette')}</button>` : ''}
    <button type="button" data-pick="cam" title="${t('📷 Farbe mit Kamera')}" aria-label="${t('Farbe mit der Kamera messen')}">📷 ${t('Kamera')}</button>
    <label class="cppfile" title="${t('Farbe aus einem Bild')}"><input type="file" accept="image/*" data-pickfile aria-label="${t('Farbe aus einem Bild')}">🖼 ${t('Bild')}</label>
    <label class="cppfile" title="${t('Foto aufnehmen')}"><input type="file" accept="image/*" capture="environment" data-pickfile aria-label="${t('Foto aufnehmen')}">📸 ${t('Foto')}</label>
  </div>`;
}

/**
 * @param {{pop: HTMLElement, hooks: {host: () => Element, snapshot: () => any, restore: (s: any) => void, preview: (hex: string) => void,
 *   apply: (hex: string) => void}}} o
 *   preview: Live-Vorschau (wie Ziehen im Farbfeld), apply: endgültig, restore: Zustand von snapshot() wiederherstellen
 */
export function mountColorPick({ pop, hooks }) {
  const ov = document.createElement('div');
  ov.className = 'cpick'; ov.hidden = true;
  let mode = null, snap = null, raw = localStorage.getItem(RAW_KEY) === '1';
  let measured = null, hex = null, sentHex = null, lastSent = 0, sendTimer = null;
  let stream = null, raf = 0, camSeq = 0, video = null, probe = null;
  let im = null;   // Bild: { w, h, data, canvas }
  let pt = null;   // Fadenkreuz im Bild (Bildpunkte)

  const isOpen = () => !ov.hidden;
  const $ = (s) => ov.querySelector(s);

  // ---- Live-Vorschau, gedrosselt
  function sendNow() {
    sendTimer = null;
    if (!hex || hex === sentHex) return;
    sentHex = hex; lastSent = performance.now();
    hooks.preview(hex);
  }
  function schedule() {
    if (!hex || hex === sentHex || sendTimer) return;
    const wait = PREVIEW_MS - (performance.now() - lastSent);
    if (wait <= 0) sendNow(); else sendTimer = setTimeout(sendNow, wait);
  }
  function show(rgb) {
    measured = rgb;
    hex = rgbToHex(normalizeColor(rgb, { raw }));
    const sw = $('.cpksw'); if (sw) sw.style.setProperty('--c', hex);
    const hx = $('.cpkhex'); if (hx) hx.textContent = hex;
    const mh = $('.cpkmeas'); if (mh) mh.textContent = rgbToHex(rgb);
    $('.cpkcross')?.style.setProperty('--c', hex);
    const ok = $('[data-k="ok"]'); if (ok) ok.disabled = false;
    schedule();
  }

  // ---- Oberfläche
  function frame(title, body) {
    ov.innerHTML = `<div class="cpkpanel" role="dialog" aria-modal="true" aria-labelledby="cpkTitle">
      <div class="cpkhead"><b id="cpkTitle">${title}</b><span class="grow"></span><button type="button" class="cpx" data-k="cancel" aria-label="${t('Abbrechen')}">✕</button></div>
      ${body}</div>`;
  }
  const side = (help) => `<div class="cpkside">
      <div class="cpkres"><span class="cpksw" aria-hidden="true"></span><div><b class="cpkhex" aria-live="polite">–</b><small class="muted">${t('gemessen')}: <span class="cpkmeas">–</span></small></div></div>
      <label class="cpkraw"><input type="checkbox" data-raw ${raw ? 'checked' : ''}> ${t('Originalfarbe (nicht verstärkt)')}</label>
      <p class="small muted">${help}</p>
      <div class="cpkbtns"><button type="button" data-k="cancel">${t('Abbrechen')}</button><button type="button" class="primary" data-k="ok" disabled>${t('✓ Übernehmen')}</button></div>
    </div>`;
  const fileLabels = () => `<div class="cpkfiles">
      <label class="cppfile big"><input type="file" accept="image/*" data-pickfile>🖼 ${t('Bild wählen')}</label>
      <label class="cppfile big"><input type="file" accept="image/*" capture="environment" data-pickfile>📸 ${t('Foto aufnehmen')}</label></div>`;

  function openShell() {
    const host = hooks.host() || document.body;
    if (ov.parentElement !== host) host.appendChild(ov);
    if (!snap) snap = hooks.snapshot();
    ov.hidden = false;
  }
  function hint(msg, https) {
    stopCamera(); dropImage();
    mode = 'hint'; openShell();
    frame(t('📷 Farbe mit Kamera'), `<div class="cpkhint">
      <p>${msg}</p>
      ${https ? `<p class="small"><a href="#" data-help="HTTPS.md">${t('Anleitung: LightDeck Console über HTTPS')}</a></p>` : ''}
      <p class="small muted">${t('Ohne Kamera geht es mit einem Bild: Foto aufnehmen oder ein Bild wählen, dann ins Bild tippen. Das Bild bleibt auf diesem Gerät.')}</p>
      ${fileLabels()}
      <div class="cpkbtns"><button type="button" data-k="cancel">${t('Schließen')}</button></div></div>`);
    ov.querySelector('[data-pickfile]')?.focus();
  }

  // ---- Kamera
  async function openCamera() {
    if (!cameraPossible()) {
      hint(window.isSecureContext ? t('Dieser Browser kann nicht auf die Kamera zugreifen.')
        : t('Die Kamera geht im Browser nur über HTTPS (oder direkt am Gerät über localhost). Diese Verbindung ist unverschlüsselt (http).'), !window.isSecureContext);
      return;
    }
    dropImage(); stopCamera();
    mode = 'cam'; openShell();
    frame(t('📷 Farbe mit Kamera'), `<div class="cpkbody"><div class="cpkstage cam" aria-label="${t('Kamerabild mit Fadenkreuz in der Mitte')}">
        <video playsinline muted autoplay></video><span class="cpkcross" aria-hidden="true"></span><span class="cpkwait small muted">${t('Kamera startet …')}</span></div>
      ${side(t('Fadenkreuz auf etwas Farbiges richten – die Lampen zeigen die Farbe sofort.'))}</div>`);
    $('[data-k="cancel"]').focus();
    video = $('video');
    const my = ++camSeq;
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch (e) {
      if (my !== camSeq || mode !== 'cam') return;
      const n = e?.name || '';
      hint(n === 'NotAllowedError' || n === 'SecurityError' ? t('Der Zugriff auf die Kamera wurde nicht erlaubt. In den Einstellungen des Browsers für diese Seite erlauben – oder ein Foto nehmen.')
        : n === 'NotFoundError' || n === 'OverconstrainedError' ? t('Keine Kamera gefunden.')
          : t('Kamera nicht verfügbar: {msg}', { msg: e?.message || n }), false);
      return;
    }
    if (my !== camSeq || mode !== 'cam') { s.getTracks().forEach((tr) => tr.stop()); return; }
    stream = s;
    video.srcObject = s;
    video.play?.().catch(() => {});
    probe = document.createElement('canvas'); probe.width = probe.height = SAMPLE_SIZE;
    const pc = probe.getContext('2d', { willReadFrequently: true });
    let avg = null;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh || video.readyState < 2) return;
      $('.cpkwait')?.remove();
      pc.drawImage(video, vw / 2 - SAMPLE_SIZE / 2, vh / 2 - SAMPLE_SIZE / 2, SAMPLE_SIZE, SAMPLE_SIZE, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      const d = pc.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
      avg = emaRgb(avg, averageRegion(d, SAMPLE_SIZE, SAMPLE_SIZE, (SAMPLE_SIZE - 1) / 2, (SAMPLE_SIZE - 1) / 2), CAM_ALPHA);
      show(avg);
    };
    raf = requestAnimationFrame(tick);
  }
  function stopCamera() {
    camSeq++;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    stream = null;
    if (video) { video.srcObject = null; video = null; }
    probe = null;
  }

  // ---- Bild
  async function loadImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || 'image/')) { hint(t('Das ist kein Bild.'), false); return; }
    stopCamera(); dropImage();
    mode = 'img'; openShell();
    frame(t('🖼 Farbe aus Bild'), `<div class="cpkbody"><div class="cpkstage img" tabindex="0" role="application" aria-label="${t('Bild: antippen oder Fadenkreuz ziehen, Pfeiltasten verschieben')}">
        <canvas class="cpkimg"></canvas><span class="cpkcross" aria-hidden="true"></span><canvas class="cpkloupe" width="115" height="115" aria-hidden="true"></canvas>
        <span class="cpkwait small muted">${t('Bild wird geladen …')}</span></div>
      ${side(t('Ins Bild tippen oder das Fadenkreuz ziehen – die Lampen zeigen die Farbe sofort. Das Bild bleibt auf diesem Gerät.'))}</div>`);
    $('[data-k="cancel"]').focus();
    let src = null, url = null;
    try {
      if (window.createImageBitmap) src = await createImageBitmap(file);
      else {
        url = URL.createObjectURL(file);
        src = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('img')); i.src = url; });
      }
    } catch { if (url) URL.revokeObjectURL(url); if (mode === 'img') hint(t('Das Bild lässt sich nicht öffnen.'), false); return; }
    if (mode !== 'img') { src.close?.(); if (url) URL.revokeObjectURL(url); return; }
    const [w, h] = fitSize(src.width || src.naturalWidth, src.height || src.naturalHeight);
    const cv = $('.cpkimg'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(src, 0, 0, w, h);
    src.close?.(); if (url) URL.revokeObjectURL(url);
    im = { w, h, data: cx.getImageData(0, 0, w, h).data, canvas: cv };
    $('.cpkwait')?.remove();
    pt = { x: (w - 1) / 2, y: (h - 1) / 2 };
    place(); measureImage();
    $('.cpkstage').focus({ preventScroll: true });
  }
  function dropImage() { if (im) { im.canvas.width = im.canvas.height = 0; im = null; } pt = null; }
  /** Lage des (eingepassten) Bildes im Bühnen-Element */
  function box() {
    const st = $('.cpkstage'), r = st.getBoundingClientRect(), k = Math.min(r.width / im.w, r.height / im.h);
    return { r, k, ox: (r.width - im.w * k) / 2, oy: (r.height - im.h * k) / 2 };
  }
  function place() {
    if (!im || !pt) return;
    const { r, k, ox, oy } = box(), x = ox + (pt.x + 0.5) * k, y = oy + (pt.y + 0.5) * k;
    const cr = $('.cpkcross'); cr.style.left = x + 'px'; cr.style.top = y + 'px';
    // Lupe über dem Finger (oben zu wenig Platz: darunter), am Rand eingepasst
    const lp = $('.cpkloupe'), L = lp.offsetWidth || 115;
    lp.style.left = Math.max(4, Math.min(r.width - L - 4, x - L / 2)) + 'px';
    lp.style.top = (y - L - 34 >= 4 ? y - L - 34 : Math.min(r.height - L - 4, y + 34)) + 'px';
    const g = lp.getContext('2d'), z = lp.width / LOUPE_SRC, h0 = Math.floor(LOUPE_SRC / 2);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#000'; g.fillRect(0, 0, lp.width, lp.height);
    g.drawImage(im.canvas, Math.round(pt.x) - h0, Math.round(pt.y) - h0, LOUPE_SRC, LOUPE_SRC, 0, 0, lp.width, lp.height);
    const s = SAMPLE_SIZE * z, o = (lp.width - s) / 2;
    g.lineWidth = 2; g.strokeStyle = '#000'; g.strokeRect(o - 1, o - 1, s + 2, s + 2); g.strokeStyle = '#fff'; g.strokeRect(o + 1, o + 1, s - 2, s - 2);
  }
  function measureImage() { if (im && pt) show(averageRegion(im.data, im.w, im.h, pt.x, pt.y)); }
  function moveTo(clientX, clientY) {
    if (!im) return;
    const { r, k, ox, oy } = box();
    pt = { x: Math.max(0, Math.min(im.w - 1, (clientX - r.left - ox) / k)), y: Math.max(0, Math.min(im.h - 1, (clientY - r.top - oy) / k)) };
    place(); measureImage();
  }

  // ---- Schließen
  function close(ok) {
    if (!isOpen()) return;
    if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
    const had = snap, out = hex, sent = sentHex;
    stopCamera(); dropImage();
    ov.hidden = true; ov.innerHTML = ''; mode = null; snap = null; measured = null; hex = null; sentHex = null;
    if (ok && out) hooks.apply(out);
    else if (had && sent) hooks.restore(had);   // Abbrechen: vorige Farbe (nur nötig, wenn schon etwas live gezeigt wurde)
    pop.querySelector('[data-pick="cam"]')?.focus({ preventScroll: true });
  }

  // ---- Ereignisse
  ov.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-help]');
    if (a) { e.preventDefault(); if (window.ldcHelpDoc) window.ldcHelpDoc(a.dataset.help); else window.open('hilfe/' + a.dataset.help, '_blank', 'noopener'); return; }
    const b = e.target.closest('button[data-k]'); if (!b) return;
    close(b.dataset.k === 'ok');
  });
  ov.addEventListener('change', (e) => {
    if (e.target.matches('[data-raw]')) { raw = e.target.checked; localStorage.setItem(RAW_KEY, raw ? '1' : '0'); if (measured) show(measured); return; }
    if (e.target.matches('[data-pickfile]')) { const f = e.target.files?.[0]; e.target.value = ''; loadImage(f); }
  });
  ov.addEventListener('pointerdown', (e) => {
    const st = e.target.closest('.cpkstage.img'); if (!st || !im) return;
    e.preventDefault(); st.setPointerCapture?.(e.pointerId); st.focus({ preventScroll: true });
    moveTo(e.clientX, e.clientY);
    const mv = (ev) => moveTo(ev.clientX, ev.clientY);
    const up = () => { st.removeEventListener('pointermove', mv); st.removeEventListener('pointerup', up); st.removeEventListener('pointercancel', up); };
    st.addEventListener('pointermove', mv); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  });
  ov.addEventListener('keydown', (e) => {
    if (!im || !pt || !e.target.matches?.('.cpkstage.img')) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault();
    const step = Math.max(1, Math.round(Math.max(im.w, im.h) * (e.shiftKey ? 0.05 : 0.01)));
    pt = { x: Math.max(0, Math.min(im.w - 1, pt.x + d[0] * step)), y: Math.max(0, Math.min(im.h - 1, pt.y + d[1] * step)) };
    place(); measureImage();
  });
  window.addEventListener('keydown', (e) => {
    /* nur, wenn kein anderer Dialog darüber liegt (z. B. die Hilfe aus dem HTTPS-Hinweis) */
    if (e.key === 'Escape' && isOpen() && [...document.querySelectorAll('dialog[open]')].every((d) => d.contains(ov))) { e.stopPropagation(); e.preventDefault(); close(false); }
  }, true);
  window.addEventListener('resize', () => { if (mode === 'img') place(); });
  // Knöpfe in der Farbauswahl
  pop.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-pick]'); if (!b) return;
    if (b.dataset.pick === 'cam') { openCamera(); return; }
    if (b.dataset.pick === 'eye' && hasEyeDropper()) {
      try {
        const r = await new window.EyeDropper().open();
        let c = String(r?.sRGBHex || '').toLowerCase();
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); if (m) c = rgbToHex([+m[1], +m[2], +m[3]]);
        if (/^#[0-9a-f]{6}$/.test(c)) hooks.apply(c);
      } catch { /* abgebrochen (Escape) */ }
    }
  });
  pop.addEventListener('change', (e) => {
    if (!e.target.matches?.('[data-pickfile]')) return;
    const f = e.target.files?.[0]; e.target.value = ''; loadImage(f);
  });
  return { isOpen, close, openCamera, loadImage, el: ov };
}
