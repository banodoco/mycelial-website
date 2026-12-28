import * as THREE from 'three';

/** Own the named animator registry and the single shared-clock render loop. */
/* `viewSize` is the visible viewport (../visible-viewport.js visibleSize,
   passed in by organism.js); the default reads the window globals, which is
   what the node suites stub. A change of it lets a frame through both the
   hold and the rest cadence, whether or not the browser fired `resize`. */
const windowSize = () => ({ width: globalThis.innerWidth, height: globalThis.innerHeight });

/* A machine can miss its frame budget two ways, and they are not the same
   machine: it cannot DRAW the frame (GPU — the pixel ratio is the lever, and
   organism/performance.js owns it) or it cannot GET TO the frame (CPU — the
   page's own JavaScript, this loop and everything it calls). The second used
   to be paid for out of the first: a busy main thread made the frames long,
   the governor read the long frames as a weak GPU, and the display was
   dropped a notch of crispness and REMEMBERED that way. That is the wrong
   price for the wrong problem; this is the right one — the loop draws less
   often, so there is less JavaScript to run per second, and the picture
   keeps every pixel it earned.

   RELIEF SOURCE. `setReliefSource(fn)` installs a function returning 0 (no
   relief), 1 (EVERY OTHER FRAME) or 2 (30 FPS). Null — the state this loop
   shipped in — means exactly what this loop always did.

   WHY THE ANIMATORS RUN ON THE SAME GRID AS THE DRAW. A frame this loop
   skips is a frame of animator work nobody pays for, which is the entire
   saving: gating only the composer would buy nothing. And it must be the
   SAME grid, not a second one, because `dt` is the shared clock's reading
   and the three gates below it (holdRender, the rest cadence, the resize
   passthrough) already read that clock. A local accumulator would give the
   animators one timeline and the gates another, and the elapsed-jump hazard
   the holdRender comment above spells out would come straight back. So
   relief WIDENS the cadence the loop was already on: `every` frames advance
   the shared time by `every` frames' worth and run the animators ONCE, on a
   dt that is the elapsed time rather than a simulation step. Nothing counts
   frames; every consumer of `dt` integrates it, so halving the rate halves
   the work and leaves the motion identical.

   AND IT COMPOSES WITH THE REST CADENCE, NOT AGAINST IT. A phone at rest
   wants every other frame; a CPU-bound phone at rest must not then get every
   fourth. The relief grid takes the rest gate's skip as its own, so the
   interval the visitor sees is the relief interval, never its double; a rest
   HOLD (0) stays a hold, and a resize is never skipped.
   ====================================================================== */
// Half refresh at level one, 30 Hz at level two. Count missed vsyncs
// toward the target rather than skipping again after a busy callback.
const RELIEF_JITTER_S = 0.002;
export function createAnimationLifecycle({ beforeRender, render, viewSize = windowSize }) {
  const animators = new Map();
  let frozenT = null;
  let renderEnabled = true;
  /* THE SECOND GATE ON THE SAME RENDER, AND IT IS A SEPARATE BINDING ON
     PURPOSE. `renderEnabled` belongs to main.js's WebGL context-loss pair;
     this one belongs to the document's visibility and is owned here. Two
     booleans ANDed at the gate compose without either owner having to know
     about the other — one shared flag would let a tab that came back into
     view resume rendering into a context that is still lost. */
  let pageVisible = true;
  // The interval ending with the first frame back can span a suspended
  // document, a covered view, or a context loss. Keep it out of calibration.
  let sampleInterrupted = false;
  let needsFrame = false;
  /* THE THIRD GATE: A HELD FRAME (2026-10-04 — load lag). While the load
     prelude is drawn by its own worker (organism/hero-spores.js) the scene
     has nothing to show: the stream is still the worker's and the growth has
     not begun, so every composer pass draws the same graded empty frame —
     bloom, grade and all, full resolution, every frame — on a GPU the
     worker's frames also need. Measured on a loaded machine, that contention
     was the last thing that could still cost the prelude a frame while the
     journey was being built. `holdRender(true)` lets `settle` more frames
     through (so what is left on the canvas is a finished frame, TAA and all)
     and then holds it; `holdRender(false)` resumes on the next frame. The
     loop, the clock and the animators keep running, for the reasons above. */
  let held = false;
  let heldFramesLeft = 0;
  let heldW = 0, heldH = 0;
  /* THE FOURTH GATE: REST CADENCE (2026-11-11 — mobile stability). A source
     (organism/rest-cadence.js, wired in main.js) answers 1 (draw), 2 (draw
     every other frame) or 0 (hold) per frame; null = always draw. Like the
     others it gates the composer only — loop, clock and animators run on. A
     window size change always lets the frame through (the canvas was just
     reallocated and cleared). */
  let cadenceSource = null;
  let cadenceIx = 0;
  let cadenceW = 0, cadenceH = 0;
  /* The CPU-relief rate, its shared-grid phase, and the running main-thread
     cost of the last frame (0 until one has been measured). */
  let reliefSource = null;
  let gridAt = null;
  let refreshDt = 1 / 60;
  let lastVsync = null;
  let gridIx = 0;
  let workDt = 0;
  let lastJsMs = 0;

  /** Register a per-frame callback `fn(t, dt)` under `name`. Returns a
   *  handle: call it to remove exactly this registration. The handle is
   *  idempotent (safe to call more than once) and scoped to the exact
   *  `fn` it was issued for — if `name` gets re-registered later (see the
   *  same-name note below), an older handle from before that re-registration
   *  does nothing, so it can never remove a newer animator wearing the same
   *  name. A second addAnimator call with the same name replaces the
   *  callback IN PLACE (same Map key, same insertion-order slot) — this is
   *  documented, relied-upon behavior (see organism.js and journey.js) and
   *  is unchanged here. */
  function addAnimator(name, fn) {
    animators.set(name, fn);
    return function removeAnimator() {
      if (animators.get(name) === fn) animators.delete(name);
    };
  }

  /** Start the shared rAF loop. Returns a stop handle: call it to cancel
   *  the pending rAF and end the loop. Idempotent (safe to call more than
   *  once); callers that ignore the return value behave exactly as before. */
  function start() {
    const clock = new THREE.Clock();
    // R3: a single throw no longer condemns an animator outright — the
    // 'journey' animator IS the ride (scroll, camera, chapters, UI), so a
    // one-frame stumble used to end it for the rest of the page's life.
    // failCounts tracks CONSECUTIVE throws per name; a success (including
    // the very next frame's) clears it back to zero, and only
    // FAILURE_BUDGET throws in a row without an intervening success
    // retires the animator.
    const failCounts = new Map();
    const FAILURE_BUDGET = 3;
    let prevT = 0;
    let rafId = null;
    let stopped = false;
    function animate(timestamp) {
      rafId = requestAnimationFrame(animate);
      let t = clock.getElapsedTime();
      if (frozenT !== null) t = frozenT;
      // Wall time spans skipped callbacks. Only the first rAF interval after
      // work measures its cost; subsequent idle skips are not GPU stalls.
      const rawDt = frozenT === null ? Math.max(0, t - prevT) : 0;
      const rafDt = gridAt === null ? rawDt : Math.max(0, t - gridAt);
      gridAt = t;
      // Use the browser's vsync stamp rather than callback start jitter.
      // A delayed callback must not permanently shorten the target period.
      const vsyncDt = lastVsync == null || timestamp == null ? rafDt : (timestamp - lastVsync) / 1000;
      lastVsync = timestamp;
      if (vsyncDt >= 1 / 250 && vsyncDt <= 0.018) refreshDt = Math.min(1 / 60, vsyncDt);
      const relief = reliefSource && frozenT === null ? reliefSource() : 0;

      /* THE COMPOSER IS GATED HERE; THE LOOP AND THE ANIMATORS ARE NOT, AND
         THE ASYMMETRY IS THE POINT. A lost WebGL context still accepts
         composer.render() and still costs the whole frame (measured: 181
         composer renders across 3 s of forced loss), so the render is what
         has to stop. Cancelling the rAF instead would stop the SHARED CLOCK
         being observed, and the elapsed jump on resume lands past the
         resolution governor's calibration window (organism/performance.js) —
         which then calibrates off the 50 ms dt clamp floor and REMEMBERS the
         lower pixel ratio for this display on every future visit. A GPU
         hiccup lasting two seconds must not leave the site permanently
         softer. Animators keep running for the same reason: they are what
         keeps dt honest. */
      // a resize reallocates (and clears) the canvas: let a finished frame
      // through at the new size before holding again
      const view = viewSize(timestamp);
      const sized = typeof view.width === 'number';
      if (held && sized && (view.width !== heldW || view.height !== heldH)) {
        heldW = view.width; heldH = view.height;
        heldFramesLeft = Math.max(heldFramesLeft, 3);
      }
      const holdPasses = !held || heldFramesLeft > 0;
      const resized = sized && (view.width !== cadenceW || view.height !== cadenceH);
      if (resized) { cadenceW = view.width; cadenceH = view.height; }
      const every = cadenceSource ? cadenceSource() : 1;
      if (!gridIx) workDt = rafDt;
      const interval = ++gridIx;
      if (relief && !resized && !needsFrame) {
        const target = relief === 2 ? 1 / 30 : 2 * refreshDt;
        if (rawDt < target - RELIEF_JITTER_S) return;
      }
      gridIx = 0;
      prevT = t;
      const dt = Math.min(rawDt, 0.05 * interval, 0.12);
      // Rest only gates the composer. Count rAFs already skipped for relief
      // toward the rest period rather than multiplying the two periods.
      cadenceIx += relief ? Math.max(interval, Math.round(rawDt / refreshDt)) : interval;
      const cadencePasses = resized || (every > 0 && cadenceIx >= every);
      if (cadencePasses || !every) cadenceIx = 0;
      const jsStart = performance.now();
      for (const [name, fn] of animators) {
        try {
          fn(t, dt, lastJsMs, rawDt, workDt);
          failCounts.delete(name);
        }
        catch (err) {
          const count = (failCounts.get(name) || 0) + 1;
          if (count < FAILURE_BUDGET) {
            failCounts.set(name, count);
            console.error(`[organism] animator '${name}' threw (${count}/${FAILURE_BUDGET} consecutive) — continuing:`, err);
          } else {
            failCounts.delete(name);
            animators.delete(name);
            console.error(`[organism] animator '${name}' threw ${count} times in a row and was disabled — the frame loop continues without it:`, err);
          }
        }
      }
      sampleInterrupted = held || every === 0;
      if (renderEnabled && pageVisible && (needsFrame || (holdPasses && cadencePasses))) {
        if (held && heldFramesLeft > 0) heldFramesLeft--;
        beforeRender();
        render();
        needsFrame = false;
      }
      // Every animator receives the same previous total, including the draw.
      if (frozenT === null) lastJsMs = performance.now() - jsStart;
    }
    /* A HIDDEN TAB PAYS FOR NOTHING, and the gate is here rather than on the
       rAF for the reason the comment above already gives at length: parking
       the loop stops the shared clock being observed and the elapsed jump on
       resume lands past the resolution governor's calibration window, which
       then remembers a permanently softer page for this display. Every
       current engine already suspends rAF for a hidden document, so on the
       normal path this gate never fires. It exists for the paths where that
       is not true — a window occluded but still scheduling, a bfcache entry
       restored into a background tab, an engine that throttles to 1 Hz
       instead of stopping — where the composer would otherwise charge a full
       frame for a picture nobody is looking at. Registered inside start()
       and taken back off by the stop handle below, so this file's attach and
       detach counts move together. */
    const doc = typeof document === 'undefined' ? null : document;
    const onVisibility = () => {
      if (pageVisible === !doc.hidden) return;
      pageVisible = !doc.hidden;
      sampleInterrupted = true;
    };
    if (doc && doc.addEventListener) {
      pageVisible = !doc.hidden;
      doc.addEventListener('visibilitychange', onVisibility);
    }
    animate();

    return function stop() {
      if (stopped) return;
      stopped = true;
      if (doc && doc.removeEventListener) {
        doc.removeEventListener('visibilitychange', onVisibility);
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }

  return {
    animators,
    addAnimator,
    start,
    isFrozen: () => frozenT !== null,
    freezeTime(seconds = 0) {
      if (frozenT !== null && seconds === null) sampleInterrupted = true;
      frozenT = seconds === null ? null : +seconds || 0;
    },
    /** Gate the per-frame `beforeRender()`/`render()` pair. `false` stops
     *  both while the rAF loop, the shared clock and every animator keep
     *  running — see the note at the gate for why the loop stays up. This is
     *  NOT freezeTime(): that one parks the clock for the capture tooling and
     *  leaves the composer rendering every frame. */
    setRenderEnabled(on) {
      if (renderEnabled !== !!on) sampleInterrupted = true;
      renderEnabled = !!on;
    },
    canSampleFrame: () => pageVisible && renderEnabled && !held && !sampleInterrupted && frozenT === null,
    // A delayed resize or pixel-ratio change can clear the canvas even if
    // its CSS dimensions have already settled.
    invalidateFrame() { needsFrame = true; },
    /** Install (or clear, with null) the rest-cadence source: a function
     *  called once per frame returning 1 (draw), n > 1 (draw every nth
     *  frame) or 0 (hold the last frame). See the fourth gate above. */
    setCadenceSource(fn) { cadenceSource = typeof fn === 'function' ? fn : null; cadenceIx = 0; },
    /** Install (or clear, with null) the CPU-relief source: a function called
     *  once per frame returning 0, 1 or 2. See the note at the top of this
     *  file; null is exactly the loop this file ran before relief existed. */
    setReliefSource(fn) {
      reliefSource = typeof fn === 'function' ? fn : null;
      gridIx = 0;
    },
    /** Hold the last rendered frame on the canvas (after `settle` more
     *  renders), or release the hold. See the third gate above. */
    holdRender(on, settle = 3) {
      if (held !== !!on) sampleInterrupted = true;
      held = !!on;
      heldFramesLeft = held ? Math.max(0, settle | 0) : 0;
      const view = viewSize();
      if (typeof view.width === 'number') { heldW = view.width; heldH = view.height; }
    },
  };
}
