// organism/performance.js — the pixel ratio: what we REMEMBER about a display
// (createPixelRatioPolicy) and how we DECIDE what it can afford
// (createAdaptiveResolution). The two are one story and share one storage key,
// which is why they share a file: the decision below is the thing the policy
// above remembers, and a remembered decision is what stops the decision from
// ever being visible again.

// THE TWO NUMBERS THAT DEFINE WHAT A REMEMBERED VERDICT MEANS. The budget is
// the frame cost (ms) the calibration requires the settled page to clear, and
// the projection is the intro-to-settled overhead factor it multiplies the
// measured average by (both derivations live in the FLUIDITY / UNDERESTIMATES
// comments inside createAdaptiveResolution — these are the same numbers,
// named, not new tuning). They are named at module level because the STORAGE
// KEY below includes them: a remembered verdict is only as good as the rule
// that produced it, and the key is how the memory knows which rule that was.
//
// WHY THE KEY CARRIES THE RULE (2026-08-25, frame-pacing order — Hannah:
// scrolling "feels a little bit stuttery and non-smooth"). A stored verdict
// is applied at the first frame and `calDone = policy.stored !== null` skips
// calibration for the life of the entry — which is the design: a remembered
// decision is what stops the decision from ever being visible again. But the
// entry never said WHICH decision rule produced it, so the day the budget or
// the projection is re-tuned (it has been re-tuned before: the FLUIDITY
// comment below is the 24 ms -> 20 ms tightening, prompted by Hannah's own
// "?pr=1.5 feels noticeably smoother" — the memory happened to ship the same
// day, so no stale verdicts existed THEN), every display already carrying a
// verdict silently keeps the old rule's answer forever. What that costs was
// measured on 2026-08-25 (headless Chrome, Metal, M-series, host load ~3-4):
// pinned pr=2 on a display this pipeline affords 1.5 runs the settled page at
// a flat ~30 fps — raf-dt p50 33.4 ms, 92% of frames over 25 ms, idle and
// scrolling alike — while 1.5 holds p99 = 18.5 ms. A 30 fps plateau clamps
// nothing, so it sits forever below the catastrophic backstop's ~20 fps
// horizon: a permanent mis-calibration no instrument here would ever surface.
// Folding the rule into the key makes any future re-tune re-calibrate each
// display exactly once (masked, during the choreography — the normal path)
// instead of silently resurrecting a verdict the current rule never issued.
// Old-rule entries linger unread in localStorage; a few bytes, harmless.
// NOTE this only re-validates against a changed RULE. A verdict stale against
// a changed WORLD — the page growing costlier per frame, the host slowing —
// is the authored one-way trade above and is deliberately left alone.
const CAL_BUDGET_MS = 20;
const CAL_PROJECTION = 1.35;
// THE THIRD TERM OF THE RULE, and the reason it is a string rather than a
// number: WHICH FRAMES the average was taken from. Until 2026-09-01 the answer
// was "whatever the shared clock saw from t = 0", and that stopped being the
// intro the day organism/hero-spores.js's prelude arrived: the clock now starts
// when createScene runs, which is SECONDS before the intro is released, so the
// samples were the mushroom's own boot — module evaluation, the scene build,
// the journey's chapter slices and its shader warm draws — measured as if they
// were this machine's steady frame cost. Measured on a cold 1440x900 load, that
// window's median frame is 17-83 ms and its 90th percentile 83 ms against a
// 20 ms budget (evidence/r12-stutter §2), so a machine that holds 60 fps at
// rest could be sentenced on the strength of the page's own start-up and, via
// remember() below, sentenced PERMANENTLY for that display. The clamped-frame
// guard did not save it: boot frames land at 20-49 ms, under the 0.05 ceiling,
// so they read as clean load rather than as stalls.
// Sampling now begins when the intro does (see `bootSettled`), which is what
// `calibrateAt = intro + 1.4` — "the callout power-up" — always meant.
// Folding that into the key is the same mechanism the note above describes for
// the budget and the projection: every display carrying a verdict from the old
// sampling window re-calibrates exactly once, masked, on its next visit,
// instead of keeping an answer the current rule would never have issued.
const CAL_SAMPLE_WINDOW = 'intro';

/* ==================== the CPU/GPU load separation ======================
   A CPU-bound machine must not be punished for missing a GPU budget it never
   missed: the pixel ratio is a GPU LEVER, and dropping it under CPU load
   trades the last notch of crispness for a cost that was never the problem.
   These are that separation, named once. */
// A main-thread callback averaging this or more, on a frame that MEASURED
// over budget, is the page's own JavaScript being the frame (see `frame`).
const CAL_CPU_MS = 10;
// ...and it must be at least this share of the frame interval: on a clean
// 60 Hz desktop the callback is ~2-4 ms of a 16.7 ms frame, so 0.6 is a wide
// margin — the separation only fires when the callback IS the frame.
const CAL_CPU_SHARE = 0.6;
const WATCH_WINDOW_S = 2.5;
const WATCH_BAD_DT_MS = 22;
const RELIEF_MAX = 2;
// A KEY MACHINE, NOT A DISPLAY. This is the pixel ratio's own calibration
// (a per-display verdict) and it is deliberately NOT the storage key above:
// a CPU-relief verdict is a property of what this machine is doing right now,
// and the one-way ratchet above is exactly the failure mode a cadence cap
// would inherit from it.
const RELIEF_KEY = 'gs-cpu-relief';

/* THE CEILING IS A CONSTANT, NOT A BUDGET (2026-11-12 — an 8 GB Mac where
   every reload booted slower than the last). Every render target this page
   keeps is screen-sized, so its GPU memory goes with the square of the pixel
   ratio: a 1462x727 window at 2 is 4.25 MP of backing store and ~370 MB of
   targets (a 4x HalfFloat colour + 4x depth renderbuffer, three more
   HalfFloat textures, the canvas); at 1.5 it is 2.39 MP and 56% of that.
   On a desktop that ceiling is 1.5, one constant rather than a memory
   heuristic (navigator.deviceMemory is coarse, Chrome-only, and says
   nothing about free memory). It also holds a remembered calibration of 2
   to 1.5; one already at 1.5 or below is untouched. At 1.5 the 4x MSAA and the temporal accumulation still resolve
   the fine gill lines; what is lost is the last notch of crispness, the
   same trade the owner A/B'd as "noticeably smoother" (FLUIDITY below).
   A phone's screen is small (390x844 at 2 is 1.3 MP), so a coarse pointer
   keeps 2. `?pr=` still pins any ratio; the governor below still steps
   down from here, never up. */
export const DESKTOP_MAX_PR = 1.5;
export const TOUCH_MAX_PR = 2;

/** The ratio a display starts at: the pin, else the remembered verdict or
 *  the screen's own, whichever is lower, under the device's ceiling. Pure. */
export function initialPixelRatio({ pinPr = null, stored = null, dpr = 1, coarse = false }) {
  if (pinPr !== null) return pinPr;
  const ceiling = coarse ? TOUCH_MAX_PR : DESKTOP_MAX_PR;
  return Math.min(stored !== null ? stored : dpr, dpr, ceiling);
}

/** Resolve and persist the display-specific pixel-ratio calibration. */
export function createPixelRatioPolicy(pinPr) {
  const storeKey = (() => {
    try {
      return 'gs-pr-cal:' + screen.width + 'x' + screen.height + '@' + devicePixelRatio
        + ':' + CAL_BUDGET_MS + 'x' + CAL_PROJECTION + '/' + CAL_SAMPLE_WINDOW; // the rule that gives the verdict its meaning
    }
    catch { return null; } // screen/devicePixelRatio unavailable: no cal key, falls through to live pinPr/default below
  })();
  const stored = (() => {
    try {
      const v = parseFloat(localStorage.getItem(storeKey));
      return Number.isFinite(v) && v >= 1 && v <= 3 ? v : null;
    } catch { return null; } // privacy mode / no storage: no calibration to read, falls through to live pinPr/default below
  })();
  function remember(v) {
    try { localStorage.setItem(storeKey, String(v)); } catch { /* private mode */ }
  }
  return {
    stored,
    initial: initialPixelRatio({
      pinPr, stored, dpr: devicePixelRatio,
      coarse: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    }),
    remember,
  };
}

/** Remember the last relief level, not a count of bad windows. Both positive
 *  levels restart at level one; only fresh evidence can restore level two. */
export function createCpuReliefPolicy() {
  const stored = (() => {
    try {
      const v = parseInt(localStorage.getItem(RELIEF_KEY), 10);
      return Number.isFinite(v) && v > 0 ? Math.min(RELIEF_MAX, v) : 0;
    } catch { return 0; } // privacy mode / no storage: no relief to remember
  })();
  function remember(level) {
    try { localStorage.setItem(RELIEF_KEY, String(level)); } catch { /* private mode */ }
  }
  return {
    stored,
    initial: stored > 0 ? 1 : 0,
    remember,
  };
}

// ---- adaptive resolution: keep weak GPUs smooth ----
// The pipeline (4x MSAA + bloom + TAA at up to 2x DPR) is heavy for older
// hardware. If the frame budget is blown for a sustained window, step the
// pixel ratio down a notch and re-check. One-way ratchet — it never steps
// back up, so there is no visible resolution flicker; on machines that hold
// 60fps it never engages at all.
//
// ...AND ONE-TIME STALLS ARE NOT GPU LOAD (2026-08-16 — Hannah: "a visual
// shift and then a lag... smooth other than that", consistently a few seconds
// after the settled hero). The page's own cold-start work — the journey's
// chapter-build slices and shader warm renders, each a 100-450 ms main-thread
// stall landing 8-13 s in — used to pollute exactly the windows this governor
// judges, so it misread "cold start" as "weak GPU" and stepped the ratchet on
// a machine that holds 60 fps at steady state: measured at DPR 2, 2 -> 1.75
// -> 1.5 -> 1.25 across the 10-22 s window, each step a one-frame sharpness
// snap (the size sync flushes the TAA history) plus a target-reallocation
// hitch — the reported shift-then-lag, made PERMANENT by the one-way ratchet.
// Two guards, both preserving the governor's real job:
//   · a window containing a FEW clamped frames (dt at the 0.05 ceiling —
//     stalls, not sustained load) casts no verdict. A genuinely dying GPU is
//     still caught: sustained sub-20 fps clamps the MAJORITY of its frames,
//     and that window still counts. Sustained 25-40 fps has no clamped
//     frames at all and still counts.
//   · one bad window is a strike, not a verdict — the visible step needs two
//     CONSECUTIVE bad windows (5 s of genuinely missed budget), so a stray
//     spike the clamp test misses still cannot trip it.
// ...AND THE DECISION IS TAKEN ONCE, DURING THE CHOREOGRAPHY (2026-08-17 —
// Hannah, the third round on the same report: a consistent glitch "5 seconds
// after the full hero view is done"). Reactive stepping can never win on a
// machine that genuinely misses budget at full DPR: the cold-start stalls
// void the intro windows (correctly — they are stalls, not load), so the
// ratchet's first honest verdict is forced PAST the settle, and with the
// two-strike guard it lands at exactly settle + ~5 s — a visible sharpness
// snap on a still frame, every load, at the most attentive moment there is.
// So the governor no longer reacts its way down. It CALIBRATES: through the
// intro it samples only clean frames (clamped dt = a one-time stall, skipped),
// and at `calibrateAt` — the callout power-up, the last stretch where the
// whole frame is still visibly in motion — it computes the pixel ratio the
// measured budget actually affords (frame cost ~ pr², so pr * sqrt(20/avg),
// floored to the 0.25 grid — one notch conservative beats a second visible
// step) and applies the WHOLE drop in one masked adjustment. After that the
// windowed ratchet remains only as a drift backstop, always two consecutive
// clean bad windows, so a settled frame is never re-graded on a fluke.
/**
 * Build the per-frame adaptive-resolution governor. Returns the frame function
 * to register as an animator; the caller owns whether to register it at all
 * (a pinned `?pr=` means no governor exists, rather than a governor that
 * declines to act — a governor that runs and always decides nothing is a
 * harder thing to reason about than one that was never built).
 *
 * THE MACHINE. Two states, and the mode is `calDone`:
 *   CALIBRATING — accumulates clean frame costs (`calSum`/`calN`). Leaves on
 *                 one of two events: the deadline passing with a full quota,
 *                 or the grace deadline passing without one (`starved`).
 *                 Entered at most once per page, and skipped entirely when the
 *                 display already has a remembered verdict.
 *   WATCHING    — terminal. Scores 2.5 s windows and needs two consecutive
 *                 majority-clamped ones to step. `perfStrikes` is the only
 *                 binding here with three write sites (increment, reset after
 *                 a step, reset on any good window); that is the two-strike
 *                 counter, inherited verbatim, and collapsing it would be a
 *                 semantic rewrite rather than a reshaping.
 * The transition is one-way and the pixel ratio is a one-way ratchet, so
 * neither state can be re-entered — which is what makes a visible resolution
 * change impossible after the first one.
 *
 * HAZARD: this runs inside the frame loop, which catches and permanently
 * disables an animator that throws (see ./animation.js). A throw in here is
 * therefore silent — the resolution simply stops adapting, with no error
 * anywhere. Keep the body total: arithmetic and renderer calls that cannot
 * reject.
 *
 * @param {object}   deps
 * @param {object}   deps.renderer     WebGLRenderer whose pixel ratio is governed.
 * @param {object}   deps.policy       createPixelRatioPolicy() result — `stored` decides
 *        whether this visit calibrates at all, `remember` records the verdict.
 * @param {function} deps.syncSizes    Re-sync every size-dependent consumer after a
 *        pixel-ratio change (organism/renderer.js createViewportSync's `sync`).
 * @param {number}   deps.calibrateAt  Seconds AFTER SAMPLING BEGINS at which the
 *        one masked calibration decision is taken. Sampling begins when
 *        `bootSettled()` first returns true, not at shared-clock zero — the
 *        two were the same thing before the prelude existed, and
 *        CAL_SAMPLE_WINDOW above is the whole story of why they are not now.
 * @param {function} [deps.introComplete] Has the four-second wait for rest warming become eligible?
 * @param {function} [deps.bootSettled] Returns true once the page's own
 *        start-up has stopped polluting the frame times — in practice, once
 *        the intro has been released. Omitted, every frame counts, which is
 *        the pre-2026-09-01 behaviour and is kept only so this parameter is a
 *        pure addition for any other caller.
 * @param {boolean} [deps.saveCalibrationOnly] Save the first measurement for
 *        the next visit. Sustained overload can still step down in this one.
 * @param {function} [deps.canStep] Returns false while a step would land in
 *        visible motion (a camera flight). Any resolution change decided then is
 *        held and applied on the first frame it returns true. Omitted, a step
 *        applies when decided, as before.
 * THE THIRD ARGUMENT IS THE FIX. `dt` is the frame INTERVAL — how long the
 * display took — and `jsMs` is the MAIN-THREAD CALLBACK COST of the frame
 * that just finished: what the page's own JavaScript did. They are different
 * numbers about different machines, and conflating them is what used to cost
 * a CPU-bound desktop its resolution (see the header). `jsMs` omitted or 0
 * means "no CPU reading", and every decision below is then exactly the
 * decision this governor made before it existed.
 *
 * @param {object}   [deps.cpuPolicy]  createCpuReliefPolicy() result — the
 *        relief memory (see the watch below).
 * @param {function} [deps.onCpuBound] Receives each relief level change, including recovery to zero.
 * @returns {function} `frame(t, dt, jsMs, rawDt, workDt)` — raw elapsed and
 *        first post-work rAF interval in seconds, before the motion clamp.
 */
export function createAdaptiveResolution({ renderer, policy, syncSizes, calibrateAt,
                                           bootSettled = null, introComplete = null, canStep = null, saveCalibrationOnly = false,
                                           cpuPolicy = null, onCpuBound = null, canSample = null }) {
  let perfTime = 0, perfFrames = 0, perfClamped = 0, perfStrikes = 0;
  let perfWork = 0, perfJs = 0, watchBad = 0;
  // Keep the actual target. The first calibration can request a larger
  // change than the later quarter-step backstop.
  let pendingRatio = null;
  function applyRatio(target) {
    if (canStep && !canStep()) { pendingRatio = target; return; }
    pendingRatio = null;
    if (target < renderer.getPixelRatio()) {
      renderer.setPixelRatio(target);
      syncSizes();
    }
    policy.remember(renderer.getPixelRatio());
  }
  /* The shared-clock reading at which sampling actually began — the first
     frame after bootSettled() went true, NOT t = 0. `calibrateAt` is measured
     from here, which is what restores its authored meaning (see
     CAL_SAMPLE_WINDOW). Null until that frame arrives. */
  let calZero = null, previousTime = null;
  let calDeadline = calibrateAt + 2.5;
  // A remembered calibration (applied at renderer construction) IS the
  // calibration: skip the per-visit measurement entirely so no step can occur —
  // only the catastrophic backstop below stays armed, and its steps update the
  // memory.
  let calSum = 0, calN = 0, calDone = policy.stored !== null;
  let calJsSum = 0, stalledJs = 0, stalledN = 0;
  // The current level is also the last level published to the frame loop.
  let relief = cpuPolicy?.initial ?? 0;
  if (relief) onCpuBound?.(relief);
  function requestRelief(level) {
    if (relief === level) return;
    relief = level;
    cpuPolicy?.remember(level);
    onCpuBound?.(level);
  }

  return function frame(t, dt, jsMs = 0, rawDt = dt, workDt = rawDt) {
    if (canSample) {
      const elapsed = previousTime === null ? 0 : t - previousTime;
      previousTime = t;
      if (!canSample()) {
        // Preserve the time we still need to collect actual drawing samples.
        if (calZero !== null && !calDone) calZero += elapsed;
        return;
      }
    }
    if (rawDt <= 0) return;
    if (bootSettled && !bootSettled()) return;
    if (!calDone) {
      /* NOT ONE SAMPLE FROM THE BOOT WINDOW. While the prelude is still
         carrying the page and the mushroom is still arriving, this loop's
         frame times are the cost of BUILDING the page, not of drawing it, and
         a verdict taken from them is both wrong and permanent. The caller
         says when that window has closed; a caller that does not say is
         trusted exactly as before, so this stays a pure addition. */
      if (calZero === null) calZero = t;
      const tc = t - calZero;
      // Keep isolated stalls out of the clean sample, but don't discard
      // their CPU evidence when the entire calibration is starved.
      if (workDt < 0.0499) {
        calSum += workDt;
        calJsSum += jsMs;
        calN++;
      } else {
        stalledJs += Math.min(jsMs, 50);
        stalledN++;
      }
      // Past the grace deadline, clamped frames can justify CPU relief,
      // but only the sustained-load watch can lower the pixel ratio.
      // A skipped or accelerated intro can finish before its nominal end.
      // Bound the grace period by actual completion so the first rest slice
      // (WARM_START_MS = 4000) cannot become part of the calibration sample.
      if (introComplete?.()) calDeadline = Math.min(calDeadline, tc + 3.9);
      if (tc < calDeadline && (tc < calibrateAt || calN < 30)) return;
      const starved = calN < 30;
      calDone = true;
      /* THE INTRO UNDERESTIMATES THE SETTLED PAGE (2026-08-17 — Hannah, on the
         stubborn residual: "it flashes a TINY bit lighter and stalls just
         before it does", still at settle + ~5 s. That pairing is a resolution
         step at rest: the stall is the size sync reallocating every target,
         and the light flash is the TAA history flush — one un-accumulated
         frame renders the thin bright filaments brighter before the average
         re-converges. It kept firing because calibration measures the INTRO's
         workload, and the settled page runs more per frame: the journey spine,
         four chapter animators and the ui tracker all start at boot. A machine
         that passes the audition can still miss the budget at the show, and
         the old post-settle backstop then stepped it — stall plus flash — at
         the most attentive moment there is. Two changes close it:
           · the calibration decision projects the measured average forward by
             1.25x for the journey's post-boot per-frame overhead, so machines
             near the line take their (masked) step during the choreography;
           · the post-settle ratchet no longer steps for a missed 24 ms budget
             AT ALL. Missing 60 fps at rest on this slow ambient scene is
             invisible; the correction was the only visible artifact. The one
             post-settle step left is the catastrophic case — a majority of
             frames at the 50 ms clamp, i.e. the page is at ~20 fps and
             genuinely unusable — where a one-frame flash is mercy. */
      /* FLUIDITY OVER THE LAST NOTCH OF SHARPNESS (2026-08-17 — Hannah, A/B on
         her own retina machine: "?pr=1.5 feels noticeably smoother" than the
         pr=2 the old 24 ms budget let stand. A machine that misses 60 fps only
         slightly was being held at full resolution and paid in a permanent
         light stutter — the wrong trade for a slow ambient scene whose motion
         is its whole point. The calibration budget is therefore 20 ms (a ~50
         fps floor with headroom, which reads as smooth on this content) and
         the post-boot projection 1.35x, both of which only bite machines that
         were already missing 60: a machine averaging under ~14.8 ms projected
         still clears 20 and keeps full retina untouched. */
      const measured = starved ? 50 : (calSum / calN) * 1000;
      const projected = measured * CAL_PROJECTION;
      const pr = renderer.getPixelRatio();
      /* CPU-BOUND IS NOT GPU-BOUND, AND THE PRICE IS DIFFERENT. This frame
         MEASURED over budget AND the main-thread callback is most of it: the
         page's own JavaScript is what this machine cannot afford, and the
         pixel ratio is the wrong lever for it. Classify — which may raise the
         frame cadence — and return WITHOUT touching the ratio or the memory.
         This branch is the one the old arithmetic could not express, and it
         is asked FIRST, so a CPU-bound machine can never reach the ratio
         block below as a side effect of it.

         The condition is deliberately narrow: a measured miss (the 16.7 ms
         desktop this whole fix exists for is INSIDE budget and never gets
         here — its projected-over-budget test is the other, older bug, fixed
         at the `measured <= CAL_BUDGET_MS` line below), a callback over
         CAL_CPU_MS, and a callback that is at least CAL_CPU_SHARE of the
         interval. `jsMs` alone is not enough — a 12 ms callback on a 40 ms
         frame is a slow display — and `dt` alone is not enough; that is
         exactly the GPU. */
      const jsAvg = starved && stalledN ? stalledJs / stalledN : calJsSum / calN;
      if (onCpuBound && measured > CAL_BUDGET_MS
          && jsAvg >= CAL_CPU_MS && jsAvg >= CAL_CPU_SHARE * measured) {
        requestRelief(Math.min(RELIEF_MAX, relief + 1));
        return;
      }
      if (starved) return;
      if (measured > CAL_BUDGET_MS && pr > 1) {
        const afford = pr * Math.sqrt(CAL_BUDGET_MS / projected);
        const target = Math.max(1, Math.floor(afford / 0.25) * 0.25);
        if (saveCalibrationOnly) return policy.remember(target);
        return applyRatio(target);
      }
      policy.remember(pr);
      return;
    }
    // A cold visit can reach calibration just as the visitor presses
    // Explore. Resizing here would stall the flight and clear TAA history.
    if (pendingRatio !== null) return applyRatio(pendingRatio);
    // A returning visitor may already have a saved ratio. Never count the
    // loading and growth frames as two windows of sustained overload.
    if (saveCalibrationOnly && canStep && !canStep()) {
      perfTime = perfFrames = perfClamped = perfStrikes = perfWork = perfJs = watchBad = 0;
      return;
    }
    // One wall-clock window, two independent strike counters. Only the
    // first rAF after a draw is evidence of load, not intentional idle time.
    perfTime += rawDt;
    perfWork += workDt;
    perfJs += jsMs;
    perfFrames++;
    if (workDt >= 0.0499) perfClamped++;
    if (perfTime < WATCH_WINDOW_S) return;
    const dtAvg = perfWork * 1000 / perfFrames;
    const jsAvg = perfJs / perfFrames;
    const clamped = perfClamped > perfFrames / 2;
    perfTime = perfWork = perfJs = perfFrames = perfClamped = 0;
    if (onCpuBound && dtAvg > WATCH_BAD_DT_MS && jsAvg >= CAL_CPU_SHARE * dtAvg) {
      perfStrikes = 0;
      if (++watchBad >= 2) {
        watchBad = 0;
        requestRelief(Math.min(RELIEF_MAX, relief + 1));
      }
      return;
    }
    watchBad = 0;
    if (relief && jsAvg <= CAL_BUDGET_MS) requestRelief(relief - 1);
    const pr = renderer.getPixelRatio();
    if (clamped && pr > 1) {
      if (++perfStrikes < 2) return;
      perfStrikes = 0;
      applyRatio(Math.max(1, pr - 0.25));
    } else {
      perfStrikes = 0;
    }
  };
}
