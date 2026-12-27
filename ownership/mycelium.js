/* The standalone article owns its background. The in-journey reader uses
   the live scene instead. Keep scroll input and layout on the page, and the
   two canvases (permanent ink and breathing nodes) on one clock. */
import { createMyceliumPainter } from './mycelium-painter.js';

export function initMycelium() {
  const wrap = document.getElementById('mycelium');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let canvases = [document.getElementById('myc-net'), document.getElementById('myc-nodes')];
  let generation = 0, resizeTimer = 0, parallax = 0;
  let worker, painter, startup, lastSize;

  function ready(version) {
    if (version === generation) wrap.style.visibility = '';
  }
  function size(force = false) {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), reduced = motion.matches;
    // Toolbar and screen events can repeat a viewport that already owns a
    // complete network. Visibility changes have their own pause/resume path.
    if (!force && lastSize && w === lastSize.w && h === lastSize.h &&
        dpr === lastSize.dpr && reduced === lastSize.reduced) return null;
    // Reduced motion gets the complete still, never an incremental reveal.
    wrap.style.visibility = reduced ? 'hidden' : '';
    lastSize = { generation: ++generation, w, h, dpr, reduced, hidden: document.hidden };
    return lastSize;
  }
  function resize(force = false) {
    if (!worker && !painter) return;
    const next = size(force);
    if (!next) return;
    if (worker) worker.postMessage({ size: next });
    else painter?.resize(next);
  }
  function local() {
    if (worker) {
      clearTimeout(startup);
      worker.terminate();
      worker = null;
      // A transferred canvas cannot acquire a context back on the page.
      canvases = canvases.map(canvas => {
        const replacement = canvas.cloneNode(false);
        canvas.replaceWith(replacement);
        return replacement;
      });
    }
    painter = createMyceliumPainter(...canvases, () => ready(generation));
    for (const canvas of canvases) canvas.addEventListener?.('contextrestored', () => resize(true));
    resize(true);
  }
  if (typeof Worker === 'function' && canvases.every(canvas => canvas.transferControlToOffscreen)) {
    try {
      worker = new Worker(new URL('./mycelium-worker.js', import.meta.url), { type: 'module' });
      const owner = worker;
      const fallback = () => {
        if (worker !== owner) return;
        // A late worker failure is outside the module loader's catch.
        // Keep the article usable even if no local 2D context is available.
        try { local(); } catch (error) { console.warn('[ownership] background unavailable:', error); }
      };
      // Only bound module startup. The reveal can legitimately last much
      // longer, or wait indefinitely for a hidden tab to become visible.
      startup = setTimeout(fallback, 5000);
      worker.onmessage = event => {
        if (worker !== owner) return;
        clearTimeout(startup);
        if (event.data === 'restored') resize(true);
        else if (event.data !== 'started') ready(event.data);
      };
      worker.onerror = event => { event.preventDefault(); fallback(); };
      worker.onmessageerror = fallback;
      const surfaces = canvases.map(canvas => canvas.transferControlToOffscreen());
      worker.postMessage({ canvases: surfaces, size: size() }, surfaces);
    } catch { local(); }
  } else local();

  document.addEventListener('visibilitychange', () => {
    if (worker) worker.postMessage({ hidden: document.hidden });
    else painter?.visibility(document.hidden);
  });
  function scroll() {
    if (parallax || motion.matches) return;
    parallax = requestAnimationFrame(() => {
      parallax = 0;
      wrap.style.transform = `translate3d(0, ${window.scrollY * -0.06}px, 0)`;
    });
  }
  window.addEventListener('scroll', scroll, { passive: true });
  if (window.scrollY) scroll(); // already scrolled by the time the module arrived
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => resize(), 250);
  });
  motion.addEventListener?.('change', () => {
    clearTimeout(resizeTimer);
    cancelAnimationFrame(parallax);
    parallax = 0;
    wrap.style.transform = '';
    scroll();
    resize();
  });
}
