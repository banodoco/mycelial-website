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

// A single missed frame costs at most the scene's usual 50 ms. On sustained
// sub-20 fps displays a hard 50 ms ceiling would stretch growth far beyond
// its handoff. Allow the shortest of three consecutive slow intervals there,
// bounded even after suspension. Explicit travel always follows camera dt.
export function createGrowthStep() {
  let last = null, previous = 0, older = 0;
  return (t, dt, flying) => {
    const interval = last === null ? dt : t - last;
    last = t;
    const steady = Math.min(interval, previous, older, 0.2);
    older = previous;
    previous = interval;
    return flying || dt < 0.05 ? dt : Math.max(dt, steady);
  };
}
