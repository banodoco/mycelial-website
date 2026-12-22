// Explore cues the same destinations before and after the rail handoff.
const NAVIGATION_HINT = 'Use the navigation buttons to move between sections.';
// rail.js cueNavigation(): the class stays 980ms (0.68s wave plus the 65ms
// stagger across five marks) and a second cue inside 1s is ignored.
const WAVE_MS = 980;
const WAVE_COOLDOWN_MS = 1000;
const WAVE_ANIMATION = 'j-rail-navigation-wave';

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
  let shellWave = null;   // { shell, startedAt, timer } while the shell waves
  let lastShellWaveAt = -Infinity;
  const endShellWave = () => {
    if (!shellWave) return;
    clearTimeout(shellWave.timer);
    shellWave.shell.classList.remove('j-rail-wave');
    shellWave = null;
  };
  const waveShell = () => {
    const shell = document.querySelector('.j-rail-preboot');
    if (!shell) return false;
    const now = performance.now();
    if (now - lastShellWaveAt < WAVE_COOLDOWN_MS) return false;
    lastShellWaveAt = now;
    endShellWave();
    void shell.offsetWidth;
    shell.classList.add('j-rail-wave');
    shellWave = { shell, startedAt: now, timer: setTimeout(endShellWave, WAVE_MS) };
    return true;
  };
  // The handoff removes the shell in the same task that hands us the rail.
  // Carry an unfinished wave across: same class, animations seeked to the
  // elapsed time, removed when the shell's would have been.
  const carryShellWave = (live) => {
    if (!shellWave || !live.root) return;
    const elapsed = performance.now() - shellWave.startedAt;
    endShellWave();
    if (elapsed >= WAVE_MS || live.root.classList.contains('j-rail-wave')) return;
    live.root.classList.add('j-rail-wave');
    for (const animation of live.root.getAnimations({ subtree: true })) {
      if (animation.animationName === WAVE_ANIMATION) animation.currentTime = elapsed;
    }
    setTimeout(() => live.root.classList.remove('j-rail-wave'), WAVE_MS - elapsed);
  };

  explore?.addEventListener('click', () => {
    if (window.journey) { window.journey.cueNavigation(); return; }
    const fired = rail ? rail.cueNavigation() : waveShell();
    if (fired) announce(NAVIGATION_HINT);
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

  const unavailable = endShellWave;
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
    const aim = () => {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;visibility:hidden;left:50%;height:0;'
        + 'bottom:calc(var(--nav-centre-bottom) + var(--nav-hero-lift));';
      document.body.append(probe);
      const seat = probe.getBoundingClientRect();
      probe.remove();
      // An SVG has no offset chain: take the button's, then the arrow's place
      // inside it (both paint under the same translate, so it cancels).
      const from = layoutCentre(explore);
      const a = arrow.getBoundingClientRect();
      const b = explore.getBoundingClientRect();
      from.x += a.left + a.width / 2 - (b.left + b.width / 2);
      from.y += a.top + a.height / 2 - (b.top + b.height / 2);
      const deg = Math.atan2(seat.top - from.y, seat.left - from.x) * 180 / Math.PI;
      // Never shallower than a diagonal. From a desktop's left column the true
      // bearing is nearly level, and a level arrow reads as "next", not as
      // "down there".
      explore.style.setProperty('--cue-aim', `${Math.min(135, Math.max(45, deg)).toFixed(1)}deg`);
    };
    aim();
    // The hero box changes with every viewport change and every reflow of the
    // copy, which are exactly the moments the bearing can change.
    new ResizeObserver(aim).observe(root.closest('.hero') || root);
  }

  return {
    railReady(live) {
      if (!live || rail) return;
      rail = live;
      carryShellWave(live);
    },
    unavailable,
  };
}
