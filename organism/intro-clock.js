/**
 * The scene supplies its own elapsed time. Only the legacy non-exact
 * fast-forward uses a separate rAF to prepare the next frame's skew.
 */
export function createIntroClock({
  now = () => performance.now(),
  requestFrame = callback => requestAnimationFrame(callback),
} = {}) {
  let startedAt = null;
  let accelerated = false;
  let skew = 0;
  let exact = null;

  function start() {
    if (startedAt !== null) return false;
    startedAt = now();
    return true;
  }

  function elapsedMs() {
    if (startedAt === null) return 0;
    const elapsed = now() - startedAt;
    if (!exact) return elapsed + skew;
    // Sample on the same frame as the flight. A second rAF here would
    // apply the previous frame's correction after a dropped frame.
    const delta = Math.min(exact.duration, elapsed - exact.from);
    return elapsed + delta * (exact.scale - 1);
  }

  function accelerate({ totalMs, rampMs = 480, exactDuration = false }) {
    if (accelerated || startedAt === null) return false;
    const rampT0 = now();
    const remaining = Math.max(0, totalMs - (rampT0 - startedAt));
    /* `remaining < 200` REJECTS A SHORT RAMP BUT NOT A POISONED ONE. Both
       guards above are NaN-transparent: Math.max(0, NaN) is NaN, and every
       comparison against NaN is false, so a NaN totalMs walks straight
       through this line, sets `skew` to NaN for the life of the page, and
       makes elapsedMs() return NaN forever. What that costs is not a wrong
       animation — it is a RENDER CRASH, every frame, and a silent one:
       intro.js's draw progress feeds the stem clip plane's constant, three
       uploads the clipping planes as `uniform vec4 clippingPlanes[N]`, and
       WebGLUniforms' flatten() tests for "is this a number" with
       `firstElem <= 0 || firstElem > 0` — which NaN fails. flatten then
       treats the NaN as an object and calls `.toArray()` on it, throwing
       `firstElem.toArray is not a function` inside RenderPass every frame
       (the Round 7 regression: "The interactive journey could not load").
       Neither `npm run check` nor browser-smoke can see it — live-journey's
       interaction timeout masks a per-frame render throw — so the guard has
       to be here, at the door. Requiring a finite number costs one call and
       closes the class. */
    if (!Number.isFinite(remaining) || remaining <= 0 || (!exactDuration && remaining < 200)
        || !Number.isFinite(rampMs)) return false;
    accelerated = true;
    const duration = Math.max(80, rampMs);
    if (exactDuration) {
      exact = { from: rampT0 - startedAt, duration, scale: remaining / duration };
      return true;
    }
    (function ramp() {
      const f = Math.min((now() - rampT0) / duration, 1);
      skew = remaining * (f * f * (3 - 2 * f));
      if (f < 1) requestFrame(ramp);
    })();
    return true;
  }

  return {
    start,
    elapsedMs,
    accelerate,
    get started() { return startedAt !== null; },
  };
}

// The scene caps dt at 50 ms. Explicit travel always follows camera dt.
// Ordinary growth can use the shortest of three consecutive slow intervals.
export function createGrowthStep({ macroEntry = false } = {}) {
  let last = null, previous = 0, older = 0;
  return (t, dt, flying) => {
    const interval = last === null ? dt : t - last;
    last = t;
    // A suspension must neither spend the gap nor seed the next slow run.
    if (macroEntry && interval > .25) {
      previous = older = 0;
      return dt;
    }
    const steady = Math.min(interval, previous, older, 0.2);
    const recent = Math.max(previous, older);
    older = previous;
    previous = interval;
    if (flying || dt < .05) return dt;
    if (!macroEntry) return Math.max(dt, steady);
    // Subtracting timestamps can put nominal 50 ms frames just over .05.
    // Require three genuinely slow frames and reject an isolated spike.
    // Use the slower of the two prior frames as a reference so alternating
    // 5/5/10 fps can spend each interval without losing time to the shortest.
    if (steady <= .05 + 1e-6 || interval > recent * 1.5) return dt;
    return Math.min(interval, .2);
  };
}
