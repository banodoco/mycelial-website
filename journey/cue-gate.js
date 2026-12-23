// When a "use the navigation buttons" wave may (re)start. Shared by the live
// rail and the preboot shell (hero-cues.js), so both answer alike.
// Asking again on the same section escalates: a hop (1), a hop flashing white
// (2), then a bigger one that sweeps across and back (3 and after).
const LEVELS = ['j-rail-wave', 'j-rail-wave-2', 'j-rail-wave-3'];
/** How long the classes stay on the navigator, per level. */
export const waveMs = (count) => (count >= LEVELS.length ? 1800 : 980);
/** Remove every wave class from a navigator. */
export const clearWave = (node) => node.classList.remove(...LEVELS);
/** Start the wave for the count-th cue on a section, `elapsed` ms in. The
 *  caller has cleared any earlier wave; this restarts it from a clean style. */
export function startWave(node, count, elapsed = 0) {
  void node.offsetWidth;
  node.classList.add(LEVELS[0]);
  if (count > 1) node.classList.add(LEVELS[Math.min(count, LEVELS.length) - 1]);
  if (!(elapsed > 0)) return;
  for (const animation of node.getAnimations({ subtree: true })) {
    if (animation.animationName?.startsWith('j-rail-navigation-wave')) animation.currentTime = elapsed;
  }
}
// One action can report twice (a tap that also drags); nothing else is held.
const ECHO_MS = 120;
// Wheel events this far apart are separate flicks. A trackpad's inertia tail
// is continuous: one flick is one cue.
const WHEEL_QUIET_MS = 150;

export function createCueGate() {
  let lastCueAt = -Infinity;
  let lastWheelAt = -Infinity;
  return (kind, now) => {
    let hold = ECHO_MS;
    if (kind === 'wheel') {
      if (now - lastWheelAt < WHEEL_QUIET_MS) hold = Infinity;
      lastWheelAt = now;
    }
    if (now - lastCueAt < hold) return false;
    lastCueAt = now;
    return true;
  };
}
