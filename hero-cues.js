// Explore cues the same destinations before and after the rail handoff.
import { createCueWaves } from './journey/cue-gate.js';

const NAVIGATION_HINT = 'Use the navigation buttons to move between sections.';
function layoutCentre(node) {
  let x = node.offsetWidth / 2;
  let y = node.offsetHeight / 2;
  for (let n = node; n; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y };
}

export function attachHeroCues(root) {
  const none = { railReady() {}, unavailable() {} };
  if (!root) return none;
  const explore = root.querySelector('.hero-cue-explore');
  let rail = null;

  /* ---- the hint, until the journey's own live region exists ---- */
  const region = document.createElement('div');
  region.className = 'j-live';
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('aria-atomic', 'true');
  document.body.append(region);
  let hintTimer = null;
  const announce = (message) => {
    clearTimeout(hintTimer);
    region.textContent = '';
    hintTimer = setTimeout(() => { region.textContent = message; }, 60);
  };

  /* ---- Explore ---- */
  let shellWaves = null;
  explore?.addEventListener('click', () => {
    if (window.journey) { window.journey.cueNavigation('explore'); return; }
    if (rail) rail.cueNavigation('explore');
    else {
      if (!prebootShell?.isConnected) return;
      shellWaves ??= createCueWaves(prebootShell);
      shellWaves.launch(1);
    }
    announce(NAVIGATION_HINT);
  });

  /* ---- THE PREBOOT SHELL'S PRESSES ----
     index.html authors the rail's first-paint twin as five aria-hidden
     <span>s: a hit model, not a queue, because the shell is written before
     any module that could own a destination exists. This is the FIRST module
     that can, so it is the one that closes the seam — the same job THE
     PREBOOT DOOR does in journey/boot/entry-queue.js, and the reason the
     global below is read rather than a second queue being started here.
     ONE listener, on the shell, delegating: the five items are re-rendered by
     nothing, so five registrations would buy nothing, and a listener on the
     container survives the case where a build step reflows the markup.
     The press is forwarded through `__banodocoEntry` — the page's own
     one-chapter, last-press-wins door, which entry-queue.js adopts and then
     owns — so a press made here and a press made on the live rail are the
     same request with the same semantics. It is removed with the shell. */
  const prebootShell = document.querySelector('.j-rail-preboot');
  if (prebootShell) {
    prebootShell.addEventListener('click', (event) => {
      const item = event.target instanceof Element ? event.target.closest('[data-chapter]') : null;
      if (!item) return;
      event.preventDefault();
      const chapter = item.dataset.chapter;
      if (chapter && typeof globalThis.__banodocoEntry === 'function') globalThis.__banodocoEntry(chapter);
    });
  }

  const unavailable = () => shellWaves?.stop();
  // handoff.js marks a journey that failed to start; main.js reports a scene
  // that never existed (no handoff, so no rail) through unavailable().
  new PerformanceObserver((list, observer) => {
    if (!list.getEntriesByName('journey-fallback').length) return;
    observer.disconnect();
    unavailable();
  }).observe({ type: 'mark', buffered: true });

  /* ---- Explore's aim ----
     The navigator's hero seat is the same calc the rail positions itself
     with (journey/site.css), read through a probe so the aim never depends
     on the rail's entrance or chapter transforms. */
  const arrow = explore?.querySelector('.hero-cue-arrow');
  if (arrow) {
    // mycelial.css makes the mobile arrow vertical. A pointer change
    // can restore the desktop bearing without resizing the hero.
    const vertical = window.matchMedia?.('(pointer: coarse), (max-width: 720px), (max-width: 900px) and (orientation: portrait)');
    const aim = () => {
      if (vertical?.matches && vertical.addEventListener) return;
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;visibility:hidden;left:50%;height:0;'
        + 'bottom:calc(var(--nav-centre-bottom) + var(--nav-hero-lift));';
      document.body.append(probe);
      const seat = probe.getBoundingClientRect();
      // An SVG has no offset chain: take the button's, then the arrow's place
      // inside it (both paint under the same translate, so it cancels).
      const from = layoutCentre(explore);
      const a = arrow.getBoundingClientRect();
      const b = explore.getBoundingClientRect();
      probe.remove();
      from.x += a.left + a.width / 2 - (b.left + b.width / 2);
      from.y += a.top + a.height / 2 - (b.top + b.height / 2);
      const deg = Math.atan2(seat.top - from.y, seat.left - from.x) * 180 / Math.PI;
      // Never shallower than a diagonal. From a desktop's left column the true
      // bearing is nearly level, and a level arrow reads as "next", not as
      // "down there".
      explore.style.setProperty('--cue-aim', `${Math.min(135, Math.max(45, deg)).toFixed(1)}deg`);
    };
    vertical?.addEventListener?.('change', aim);
    aim();
    // The hero box changes with every viewport change and every reflow of the
    // copy, which are exactly the moments the bearing can change.
    new ResizeObserver(aim).observe(root.closest('.hero') || root);
  }

  return {
    railReady(live) {
      if (!live || rail) return;
      rail = live;
      if (shellWaves) {
        live.carryCue(shellWaves);
        shellWaves = null;
      }
    },
    unavailable,
  };
}
