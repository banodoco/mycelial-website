// Distance spans the lip through the high sky. Leave room for the
// last staggered spore's crest to decay completely by x = 1.
const W = 0.12, TAIL = 0.40, JIT = 0.06;
const SPAN = 1 + W + TAIL + JIT;

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function smoothstep01(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

export function ignitionFront(x) {
  // Hermite slopes 1.1 and 0 keep the lip bright by 70 ms and peak
  // at the stream tip (offset 0.5) just before the next 540 ms beat.
  return SPAN * x * (1.1 + x * (0.8 - 0.9 * x));
}

export function ignitionAge(x, arc, riseStart, stagger) {
  const offset = clamp01((arc - riseStart) / (1 - riseStart));
  return ignitionFront(x) - offset - stagger * JIT;
}

export function ignitionLight(age) {
  return smoothstep01(age / W);
}

export function ignitionCrest(age, light = ignitionLight(age)) {
  return light * (1 - smoothstep01((age - W) / TAIL));
}
