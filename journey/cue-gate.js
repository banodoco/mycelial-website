// The "use the navigation buttons" wave: when a new one may start, and how the
// running ones are drawn. Shared by the live rail and the preboot shell
// (hero-cues.js), so both answer alike.
// Asking again on the same section escalates: a hop (1), a hop flashing white
// (2), then bigger white hops (3 and after). Each gesture sends one sweep;
// the next gesture, not a timer, sends it back. Overlapping sweeps add.

const CLASSES = ['j-rail-wave', 'j-rail-wave-2', 'j-rail-wave-3'];
// lift (px) and pop (added scale) per level, one mark's hop and the delay to
// the next mark (ms). `knee` is how far overlapping waves may exceed level 3.
// A thumb covers part of the screen and a phone's marks are small: there the
// wave jumps higher and quicker, and even the first one glows.
const PHONE = {
  lift: [15, 15, 21], pop: [0.14, 0.14, 0.22], hop: 340, stagger: 65,
  liftKnee: 3, popKnee: 0.03, glow: 1,
};
const DESK = {
  lift: [7, 7, 11], pop: [0.035, 0.035, 0.1], hop: 420, stagger: 75,
  liftKnee: 1.5, popKnee: 0.015, glow: 0,
};
const LAST_SLOT = 4;

const smooth = (x) => x * x * (3 - 2 * x);
/** One hop, 0 → 1 → 0, flat at both ends so sums of them never jerk. */
const hopAt = (ms, hop) => {
  const u = ms / hop;
  if (u <= 0 || u >= 1) return 0;
  return u < 0.4 ? smooth(u / 0.4) : 1 - smooth((u - 0.4) / 0.6);
};
/** Linear up to `full`, then eases into at most `full + knee`. */
const capped = (sum, full, knee) => (sum <= full
  ? sum : full + knee * (1 - Math.exp((full - sum) / knee)));

/** The waves running on one navigator. Frames are requested only while there
 *  is at least one, and the last one leaves no class or inline style behind. */
export function createCueWaves(node) {
  let waves = [];          // { level, reverse, startAt, stoppedAt, fadeMs }
  let marks = null;        // [{ slot, mark, name }] while waves run
  let frame = 0;

  const phone = matchMedia('(pointer: coarse), (max-width: 720px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const readMarks = () => Array.from(node.querySelectorAll('.j-rail-list > .j-rail-slot'), (slot, index) => ({
    slot: index,
    mark: slot.querySelector('.j-rail-mark'),
    name: slot.querySelector('.j-rail-name'),
  }));

  function classes() {
    const top = waves.reduce((most, w) => Math.max(most, w.level), 0);
    CLASSES.forEach((name, i) => node.classList.toggle(name, i === 0 ? top > 0 : top === i + 1));
  }

  function paint(still) {
    const now = performance.now();
    const t = phone.matches ? PHONE : DESK;
    const duration = t.hop + LAST_SLOT * t.stagger;
    const before = waves.length;
    for (let i = before - 1; i >= 0; i--) {
      const w = waves[i];
      if (w.stoppedAt === undefined ? now - w.startAt >= duration
        : now - w.stoppedAt >= w.fadeMs) waves.splice(i, 1);
    }
    if (waves.length !== before) classes();
    for (const { slot, mark, name } of marks) {
      let lift = 0, pop = 0, white = 0, warm = 0;
      for (const w of waves) {
        // Navigation freezes the current pose before fading it. A mark that
        // hasn't been reached yet must not start hopping under the press.
        const age = (w.stoppedAt ?? now) - w.startAt;
        const step = w.reverse ? LAST_SLOT - slot : slot;
        let p = hopAt(age - step * t.stagger, t.hop);
        if (!p) continue;
        if (w.stoppedAt !== undefined) p *= 1 - smooth((now - w.stoppedAt) / w.fadeMs);
        lift += p * t.lift[w.level - 1];
        pop += p * t.pop[w.level - 1];
        if (w.level > 1) white = Math.max(white, p);
        else warm = Math.max(warm, p * t.glow);
      }
      if (lift && !still) {
        mark.style.setProperty('--wave-y', `${(-capped(lift, t.lift[2], t.liftKnee)).toFixed(2)}px`);
        mark.style.setProperty('--wave-scale', (1 + capped(pop, t.pop[2], t.popKnee)).toFixed(4));
      } else {
        mark.style.removeProperty('--wave-y');
        mark.style.removeProperty('--wave-scale');
      }
      // Desaturating and brightening gold reads as parchment white, and is
      // the identity at zero, so the flash joins each mark's own ink cleanly.
      const lit = !still && (white > 0.002 || warm > 0.002)
        ? `saturate(${(1 - 0.75 * white).toFixed(3)}) brightness(${(1 + 0.7 * white + 0.25 * warm).toFixed(3)})`
          + ` drop-shadow(0 0 7px rgba(255, 244, 214, ${(0.95 * white).toFixed(3)}))`
          + ` drop-shadow(0 0 4px rgba(255, 186, 84, ${(0.6 * warm).toFixed(3)}))`
        : '';
      mark.style.filter = lit;
      if (name) name.style.filter = lit;
    }
  }

  const request = () => { frame = requestAnimationFrame(tick); };
  function tick() {
    paint(reduced.matches);
    if (waves.length) request();
    else { frame = 0; marks = null; }
  }

  return {
    launch(count) {
      const level = Math.min(count, CLASSES.length);
      const reverse = level === 3 && count % 2 === 0;
      waves.push({ level, reverse, startAt: performance.now() });
      marks ??= readMarks();
      classes();
      if (!frame) request();
    },
    moveTo(live) {
      node = live;
      if (!waves.length) return;
      marks = readMarks();
      classes();
      paint(reduced.matches);
    },
    /** Settle every wave over `fadeMs` (0: at once). */
    stop(fadeMs = 0) {
      if (!waves.length) return;
      const now = performance.now();
      if (fadeMs > 0) {
        for (const w of waves) if (w.stoppedAt === undefined) Object.assign(w, { stoppedAt: now, fadeMs });
        return;
      }
      cancelAnimationFrame(frame);
      frame = 0;
      waves = [];
      classes();
      paint(true);
      marks = null;
    },
  };
}
