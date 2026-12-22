/* ==================================================================== *
 * journey/boot/tune.js — THE ROUND-1 MOTION CONFIGURATION, ITS
 * VALIDATION, AND THE SHARED CURVE MATHEMATICS.
 *
 * WHY IT EXISTS. Round 1 lets the organism earn its acceleration: the
 * ground collects, the front gathers pace, the stalk, rim, dome and shed
 * arrive as one accumulating gesture. That decision lives in nine timing
 * numbers (plus the three composition values the panel previews live), and
 * THREE layers have to agree on them — the intro's painted
 * progress (organism/intro.js), the organism's ground/landing machinery
 * and canvas handoff (organism/macro-entry.js, organism/organism.js), and
 * the audio, which has to know WHEN each painted moment happens in real
 * seconds (journey/audio/soundscape.js).
 *
 * Before this file, "when" had no inverse: every consumer re-derived a
 * fraction from elapsed seconds, which is only correct while progress IS
 * elapsed fraction. The moment the master curve bends, the mapping has a
 * direction and an inverse, and a second copy of either is a second
 * answer. So the curve, its inverse and the schedule that composes them
 * live here, once, beside the numbers they are derived from.
 *
 * ZERO DEPENDENCIES, DELIBERATELY. No imports, no DOM writes, no event
 * listeners, no timers, no Three. This module is the leaf of the graph —
 * organism/, journey/ and the tools can all reach it without dragging
 * anything in, and tools/test-intro-lifecycle.mjs stages it directly.
 *
 * `k = 0` IS THE LINEAR REFERENCE. momentum(u, 0) === u and
 * inverseMomentum(p, 0) === p exactly, so every legacy caller that omits
 * the ramp keeps the timing it always had, and any A/B can turn the whole
 * intervention off with one parameter.
 * ==================================================================== */

/** ROUND-2 defaults, applied on ordinary visits. `?tune=1` surfaces the
 *  controls; it never changes these values.
 *
 *  Round 2 does not add drama, it removes the WAITING. The ground now opens
 *  at .45 of average velocity instead of .20 and the growth at .65 instead
 *  of .45, so the front is already moving on the frame the canvas releases
 *  it, and the handoff no longer retires the painted material before its
 *  replacement has developed. `sporeScale: 1.00` is the value that lets the
 *  plume finish at completion instead of being forced visible on the last
 *  frame — see growthSchedule(). */
export const DEFAULTS = Object.freeze({
  groundDur: 6.20,
  groundRamp: 0,
  pulseAmp: 0.76,
  intermediary: 0.10,
  growthDur: 5.775,
  growthRamp: 0,
  sporeScale: 1.00,
  heroLeftVw: 2.40,
  heroUpVh: 1.70,
  heroScale: 1.11,
  heroTextScale: 1.15,
});

/* THE ONE SCHEMA — ordered as the HUD renders it, grouped Ground /
   Growth / Composition. Each row is everything a slider needs (range,
   step, unit, default) and everything the parser needs (key, min, max),
   so the HUD, the query-string reader and the "Reset" action can never
   disagree about what a parameter is. */
export const SCHEMA = Object.freeze([
  Object.freeze({
    key: 'groundDur', label: 'Ground duration', group: 'Ground',
    min: 3.5, max: 8, step: 0.05, unit: 's', default: DEFAULTS.groundDur,
  }),
  Object.freeze({
    key: 'groundRamp', label: 'Ground ramp', group: 'Ground',
    min: 0, max: 0.95, step: 0.01, unit: '', default: DEFAULTS.groundRamp,
  }),
  Object.freeze({
    key: 'pulseAmp', label: 'Pulse amplitude', group: 'Ground',
    min: 0, max: 1.5, step: 0.01, unit: '', default: DEFAULTS.pulseAmp,
  }),
  Object.freeze({
    key: 'intermediary', label: 'Intermediary', group: 'Ground',
    min: 0, max: 1.5, step: 0.05, unit: 'x', default: DEFAULTS.intermediary,
  }),
  Object.freeze({
    key: 'growthDur', label: 'Growth duration', group: 'Growth',
    min: 4.5, max: 9, step: 0.05, unit: 's', default: DEFAULTS.growthDur,
  }),
  Object.freeze({
    key: 'growthRamp', label: 'Growth ramp', group: 'Growth',
    min: 0, max: 0.85, step: 0.01, unit: '', default: DEFAULTS.growthRamp,
  }),
  Object.freeze({
    key: 'sporeScale', label: 'Spore scale', group: 'Growth',
    min: 0.75, max: 2, step: 0.05, unit: 'x', default: DEFAULTS.sporeScale,
  }),
  Object.freeze({
    key: 'heroLeftVw', label: 'Hero shift left', group: 'Composition',
    min: 0, max: 7, step: 0.1, unit: 'vw', default: DEFAULTS.heroLeftVw,
  }),
  Object.freeze({
    key: 'heroUpVh', label: 'Hero lift', group: 'Composition',
    min: 0, max: 5, step: 0.1, unit: 'vh', default: DEFAULTS.heroUpVh,
  }),
  Object.freeze({
    key: 'heroScale', label: 'Hero scale', group: 'Composition',
    min: 0.70, max: 1.35, step: 0.01, unit: '\u00d7', default: DEFAULTS.heroScale,
  }),
  /* THE HERO COPY SCALE — the one composition value that touches the page's
     TYPE rather than the camera. It multiplies ONLY the hero block's own
     text (h1, sub, cues) through the `--hero-text-scale` custom property, and
     leaves the logo and the nav rail at 100%: those are page chrome, not the
     hero, and scaling them here would be a second, quieter layout decision
     nobody asked for. At 1.00 the CSS computes bit-for-bit as before. */
  Object.freeze({
    key: 'heroTextScale', label: 'Hero text scale', group: 'Composition',
    min: 0.70, max: 1.35, step: 0.01, unit: '\u00d7', default: DEFAULTS.heroTextScale,
  }),
]);

/* ---- the curve --------------------------------------------------------
   One master progress curve, bent exactly once, at the point where the
   intro paints `p`. The geometric windows (organism/intro.js GROWTH) are
   untouched fractions of that painted progress, so bending the curve
   redistributes TIME between the existing beats instead of rewriting the
   choreography. */

/** Clamp to the unit interval. */
export function sat(x) {
  return Math.max(0, Math.min(1, x));
}

/** Cubic smoothstep on a saturating ramp: 0 at or below `a`, 1 at or
 *  above `b`. Used for every fade and gate, so no caller has to remember
 *  GLSL's edge-order rule. */
export function S(a, b, x) {
  const u = sat((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}

/** THE MASTER CURVE. `u` is raw elapsed fraction, `k` the ramp.
 *
 *  `u * (1 - k + k * u)` — a parabola through (0,0) and (1,1) with
 *  derivative `1 - k + 2ku`, i.e. POSITIVE VELOCITY EVERYWHERE and
 *  CONSTANT POSITIVE ACCELERATION for k > 0. That is the whole point:
 *  the growth never stalls and never reverses, it only starts slower and
 *  finishes faster. At k = .55 the front runs from .45x to 1.55x average
 *  velocity; on the ground, k = .80 gives .20x to 1.80x. k = 0 is the
 *  linear reference. */
export function momentum(u, k) {
  u = sat(u);
  return u * (1 - k + k * u);
}

/** ITS EXACT INVERSE: the elapsed fraction at which the painted progress
 *  reaches `p`. Positive root of `k*u^2 + (1-k)u - p = 0`, written in the
 *  cancellation-free form `2p / (a + sqrt(a^2 + 4kp))` with `a = 1 - k`
 *  (the textbook form loses precision as p -> 0). `k = 0` short-circuits
 *  to `p`, which is also what keeps the identity from becoming 0/0. */
export function inverseMomentum(p, k) {
  p = sat(p);
  const a = 1 - k;
  return k === 0 ? p : (2 * p) / (a + Math.sqrt(a * a + 4 * k * p));
}

/* ---- configuration ---------------------------------------------------- */

/** One raw parameter through the schema's validation.
 *  Missing, empty and non-finite values are REJECTED (null — the caller
 *  keeps its default); finite values are clamped to the schema range.
 *  An explicit zero is a VALUE, not an absence: `?growthRamp=0` asks for
 *  the linear reference and gets it. */
function coerce(raw, min, max) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : null;
  }
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : null;
}

/** Build a configuration from the URL, optionally overridden by an
 *  explicit draft. Returns a FRESH frozen object every call, so a HUD can
 *  preview values without touching the page's cached configuration, and
 *  no consumer can mutate what another one reads. */
export function createTuning(overrides = null) {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  const values = { ...DEFAULTS };
  for (const { key, min, max } of SCHEMA) {
    const value = coerce(params.get(key), min, max);
    if (value !== null) values[key] = value;
  }
  if (overrides) {
    for (const { key, min, max } of SCHEMA) {
      if (!Object.hasOwn(overrides, key)) continue;
      const value = coerce(overrides[key], min, max);
      if (value !== null) values[key] = value;
    }
  }
  const enabled = overrides && Object.hasOwn(overrides, 'enabled')
    ? overrides.enabled === true
    : params.get('tune') === '1';
  return Object.freeze({ ...values, enabled });
}

let _cached = null;

/** THE configuration the page runs on. Parsed once, cached and frozen, so
 *  every reader — intro, organism, macro entry, hero mode, audio — sees
 *  the same numbers. `enabled` is `?tune=1`, and only controls
 *  visibility of the HUD: the values travel in the URL either way. */
export function getTuning() {
  if (_cached === null) _cached = createTuning();
  return _cached;
}

/* ---- the three derived readings -------------------------------------- */

/** THE HERO'S SIZE, AS ONE FOV. Growing the specimen is a narrower field of
 *  view: `s` = 1.20 frames the scene exactly as a 1/1.20-tangent FOV would,
 *  so the mushroom, its spores, roots, arena and every screen-anchored
 *  callout scale TOGETHER about the frame centre — nothing is re-laid-out,
 *  and a slider at 1 is exactly the authored camera (the `s === 1` branch
 *  returns `baseFov` bit-for-bit, not a rounded re-derivation).
 *
 *  The vertical FOV is the one that scales because three.js's PerspectiveCamera
 *  takes a vertical FOV and the compositions below are all written against it;
 *  the horizontal framing then follows the viewport's own aspect exactly as it
 *  always did, so `desktopShift`'s vw/vh offsets stay exact in vw/vh. */
export function scaleFov(baseFov, scale) {
  const s = Number(scale);
  if (!Number.isFinite(s) || s <= 0 || s === 1) return baseFov;
  return 2 * Math.atan(Math.tan(baseFov * Math.PI / 360) / s) * 180 / Math.PI;
}

/** IS THIS VIEWPORT A DESKTOP-COMPOSED LANDSCAPE? — the ONE home of the
 *  composition rule (Astra R1).
 *
 *  THE ASPECT FLOOR WAS THE BUG (2026-12-20, "the hero shift left doesn't
 *  work"). This read `w / h >= 1.55`, which is `hero-mode.js`'s `desktop`
 *  TEST — but `deskNarrow` is the same landscape composition one aspect
 *  below it, and the reviewed truck applies to both: a MacBook with a
 *  sidebar open is ~1.44, a 1280x800 window is 1.60 but a 1180x820 one is
 *  1.44, and every one of them silently ignored `heroLeftVw`/`heroUpVh` and
 *  the truck below. So the floor is 1.25 — the aspect `deskNarrow` itself
 *  fades out at (see its own interpolation) — and above it the same
 *  `S(1024, 1200, w)` weight does the easing, which is what keeps the
 *  correction continuous across the whole landscape band instead of
 *  switching on at one aspect. Portrait, tablet, mobile and the short
 *  landscape `compact` band (h <= 560) stay out, as they always were. */
export function isDeskComposed(w, h) {
  return w > h && h > 560 && w / h >= 1.25;
}

/** The desktop hero's landing shift, in world units, for one viewport: the
 *  projection weight times the tuned vw/vh offsets, so a slider of 0 is
 *  exactly the unshifted composition. */
export function desktopShift(w, h, T = getTuning()) {
  const weight = isDeskComposed(w, h) ? S(1024, 1200, w) : 0;
  return {
    x: weight * T.heroLeftVw / 100,
    y: weight * T.heroUpVh / 100,
  };
}

/** THE SCHEDULE — the painted curve and its inverse, composed with the
 *  duration caps, for every consumer that has to convert between the
 *  intro clock and the picture.
 *
 *  `timeAt(p)` is the intro-clock second (since growth release) at which
 *  painted progress reaches `p`: the audio's whole synchronisation
 *  contract. `sporeStart`/`sporeDur` come from it, so the shed begins at
 *  the painted moment the plume takes over and lasts as long as the
 *  sporeScale asks — capped so that even extreme slider combinations
 *  finish inside the existing lifecycle, which is what keeps the
 *  completion comparison in organism/intro.js honest. `groundDur` is
 *  capped the same way, below the growth it precedes. */
export function growthSchedule(T = getTuning()) {
  const D = T.growthDur;
  const k = T.growthRamp;
  const timeAt = p => D * inverseMomentum(p, k);
  const sporeStart = timeAt(0.780);
  const sporeDur = Math.min(
    (D - sporeStart) * T.sporeScale,
    D + 0.70 - sporeStart,
  );
  return Object.freeze({
    growthDur: D,
    growthRamp: k,
    groundDur: Math.min(T.groundDur, D - 0.12),
    groundRamp: T.groundRamp,
    timeAt,
    sporeStart,
    sporeDur,
  });
}
