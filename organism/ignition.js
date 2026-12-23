// Distance spans the lip through the high sky. Leave room for the
// last staggered spore's crest to decay completely by x = 1.
const W = 0.12, JIT = 0.06;
const SPAN = 1.58;
// The crest swells over RISE, then melts over up to TAIL of the front's travel.
const RISE = 0.18, TAIL = 0.90;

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

export function ignitionCrest(x, offset = 0, stagger = 0) {
  const lag = offset + stagger * JIT;
  const age = ignitionFront(x) - lag;
  if (age <= RISE) return smoothstep01(age / RISE);
  // A late spore has less travel left, so its tail shortens to reach zero by
  // x = 1. The front brakes into x = 1, so the root of the travel left runs
  // close to clock time: fading along it keeps a late tail from rushing.
  const room = SPAN - lag;
  const peak = Math.sqrt(room - RISE);
  const end = Math.sqrt(Math.max(0, room - RISE - TAIL));
  const u = clamp01((peak - Math.sqrt(Math.max(0, room - age))) / (peak - end));
  // The quartic leaves the peak and lands on rest with no corner.
  const v = 1 - u;
  return v * v * v * (1 + 3 * u);
}
