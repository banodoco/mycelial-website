// journey/boot/tune-transport.js — THE ONE SCRUBBER (Astra R2, 2026-12-20).
//
// Loaded ONLY when `?tune=1` asked for it: main.js reaches this module
// through a dynamic import() inside its T.enabled guard, so a bare `/`
// fetches no module, builds no element and registers no listener. That is
// the production-isolation contract (audit §2.F), not an optimisation.
//
// WHY THIS FILE EXISTS. The panel used to own the transport — its own
// `playing` flag, its own `scrubbing` flag, its own polling requestAnimation
// Frame — while main.js owned a second set and organism/intro.js a third
// (`paused`, `motionMs`, the intro clock) and organism.js a fourth (scene
// elapsed, `landingPulseSec`, the spore latch). Every one of those was an
// independent clock, and a seek had to be applied to all of them out of
// band; audit §2.B/§2.E is the bill. There is now exactly ONE advancing
// clock — `positionMs` below — and ONE synchronous evaluator, `applyAt(ms)`,
// that turns its position into a frame by MOVING THE ONE GROWTH CLOCK:
//
//   applyAt(ms)
//     ├── growth (drawU, shells, specimen, plume, landing pulse)
//     │                               intro.seekToSeconds(growthSeconds)
//     ├── scene entry:                entry.renderAt(positionMs, { released, … })
//     ├── camera                      scene.setView(openingView(…)), only
//     │                               while intro still owns the camera
//     └── HUD + audio:                hud.render(frame), sound.growth(...)
//
// THE SHADOW EVALUATORS ARE GONE (Astra R2). `scene.applyLandingAt` /
// `scene.applySporesAt` / `intro.applyGrowthAt` used to be called from here
// best, while `beforeRender` and `intro-draw` ran the same state from the
// scene's own loop — three evaluators, three orders, and a seek that fought
// the next frame. There is now ONE ordered evaluator on the scene side,
// `organism/organism.js`'s `beforeRender`, which derives camera → landing →
// plume from `introApi.growthProgress` / `growthSeconds` in strict causal
// order (the camera must be written BEFORE `evaluateLanding` reads the
// projection the roots are placed with). A seek moves that clock and the
// next frame follows; this evaluator moves it synchronously so the frame is
// already correct when the renderer picks it up.
//
// THE TIMELINE IS THE AUTHORED ONE (audit §2.A). Zero is the first authored
// prelude frame — the airborne descent — not the release. The flight runs
// the entry's own published `fall` of descent, the impact gathers for its
// published `gatherMs`, the release is their sum, and the specimen's own
// work runs from there. The plume deliberately outlives the growth
// (GROWTH.spores ends at 1.111 x growthDur — 6.41025 s at the shipped
// 5.775 s), and the landing pulse runs past even that, so the tail is the
// maximum of every sequence-owned end and the timeline cannot clip one
// contributor behind another. Every duration below is READ, never
// re-declared: `fall` and `gatherMs` come off the entry the page already
// built (organism/macro-entry.js publishes them), and the growth length
// arrives as INTRO_S.

import { CONTACT_Y } from '../../organism/hero-spores.js';
import { GROWTH } from '../../organism/intro.js';

/** The entry's authored descent, in milliseconds, or the fallback for a load
 *  the entry opted out of. The entry publishes this (`__macroEntry.fall`) and
 *  it is the SAME number main.js's INTRO_S is built beside, so there is one
 *  answer per page rather than a copy per module. 4950 is the portrait
 *  branch, 4750 the landscape one. */
function flightMsFor(entry) {
  const published = Number(entry?.fall);
  if (Number.isFinite(published) && published > 0) return published;
  return typeof innerWidth === 'number' && innerHeight > innerWidth ? 4950 : 4750;
}

/** The impact-to-release beat, in milliseconds, again read from the entry
 *  (`__macroEntry.gatherMs`) — it is the entry's own convergence pulse, the
 *  beat between the spore touching down and the specimen releasing, and
 *  main.js hands the entry `preludeMsUntilStrike()`, whose whole job is to
 *  make up the difference between the impact and this much gathering. It is
 *  a literal on the entry (macro-entry.js's `gatherMs`), never duplicated
 *  here; 1200 is the same fallback as above. */
function gatherMsFor(entry) {
  const published = Number(entry?.gatherMs);
  if (Number.isFinite(published) && published > 0) return published;
  return 1200;
}

/**
 * Build the tuning-only controller. `main.js` supplies the owners it already
 * holds — the scene handle and the entry — plus the pose reader whose policy
 * belongs on the page side: `openingView(mode, p)` is the ONE opening-camera
 * solve, and re-deriving it here would be a second answer the moment either
 * is edited. Nothing is constructed until `start()` is called with a live
 * scene, and nothing at all is constructed on a bare `/`.
 *
 * @param {object} opts
 * @param {object} opts.tuning        the resolved tuning (T)
 * @param {() => object|null} opts.scene   the live sceneApi, or null
 * @param {() => object|null} opts.entry   window.__macroEntry, or null
 * @param {() => string} opts.mode         the live hero mode ('desktop'|…)
 * @param {(mode: string, progress: number) => object} opts.openingView
 *        the page's own opening solve, taking a 0..1 growth progress
 * @param {() => boolean} [opts.directorOwned]
 *        true once the journey's director owns the camera (a chapter was
 *        navigated to); the evaluator then leaves the camera alone
 * @param {number} [opts.introSeconds]    the growth length (INTRO_S)
 * @param {object|null} [opts.hud]        the HUD's render hook
 * @param {{growth:Function, update:Function}|null} [opts.sound]  the soundscape
 * @param {() => void} [opts.invalidateHistory] the TAA history drop
 * @returns {object|null} the controller, or null when it cannot be built
 */
export function createTuneTransport({
  tuning,
  scene,
  entry,
  mode,
  openingView,
  directorOwned = null,
  introSeconds = tuning?.growthDur ?? 5.775,
  hud = null,
  sound = null,
  invalidateHistory = null,
} = {}) {
  if (!tuning || typeof openingView !== 'function') return null;

  const growthDur = Math.max(0.001, Number(introSeconds) || 5.775);
  // ---- the timeline, read from its owners ONCE (§2.A) ------------------
  const flightMs = flightMsFor(entry());
  const gatherMs = gatherMsFor(entry());
  const releaseMs = flightMs + gatherMs;
  /* The sequence-owned tail, from the authored schedule. growthEndMs is the
   * growth itself; plumeEndMs is the plume's real finish (GROWTH.spores
   * spans 0.780..1.000 of the growth, painted at 1/0.667 speed, and is NOT
   * capped at the growth — that cap was B4); landingEndMs is the pulse's own
   * 6.8 s bound in organism.js. The growth end is a MAXIMUM with the plume
   * because a plasm whose authored spray ends past 1.0 must still be scrubbable
   * to its own finish. */
  const tailFromSchedule = (GROWTH.spores[1] - GROWTH.spores[0]) * 1000 / 0.667 + GROWTH.spores[0] * growthDur * 1000;
  const growthEndMs = Math.max(growthDur * 1000, tailFromSchedule);
  const landingEndMs = 6800;
  const tailMs = Math.max(growthEndMs, landingEndMs);
  const durationMs = releaseMs + tailMs;

  // ---- the one clock ---------------------------------------------------
  let positionMs = 0;
  let playing = false;
  let ready = false;
  let rafId = null;
  let lastTs = null;
  let hudApi = hud;
  // The last position the evaluator actually rendered. A seek whose
  // destination differs from it is a DISCONTINUOUS jump, and the temporal
  // history it would blend against belongs to the abandoned frame — so the
  // TAA history is invalidated there and nowhere else (Astra §2.C). Null until
  // the first frame, so the opening frame never counts as a jump.
  let renderedMs = null;
  /* HAS THE CAMERA BEEN HANDED TO THE DIRECTOR? (Astra R2; audit §2.A.)
   * `scene.releaseIntroCamera` is the one camera token this page already
   * has: main.js clears it the moment the journey claims the view, and the
   * director's own `releaseIntroCamera()` call is how a chapter takes it. So
   * the evaluator's camera write is gated on THAT, never on a second
   * ownership convention — and once a chapter is navigated to, a transport
   * frame re-states the specimen without yanking the camera back to Mission. */
  const cameraOwnedByIntro = () => !!scene()?.releaseIntroCamera;

  const clamp = (ms) => Math.min(durationMs, Math.max(0, ms));

  /** The pure reading of one absolute position. Everything a frame needs,
   *  derived from `ms` alone — never from the previous position, the
   *  direction of travel or how many replays preceded it (§2.B). */
  function timelineAt(ms) {
    const t = clamp(ms);
    const released = t >= releaseMs;
    const s = Math.max(0, t - releaseMs) / 1000;
    return {
      positionMs: t,
      durationMs,
      releaseMs,
      flightMs,
      gatherMs,
      released,
      seconds: s,
      growthSeconds: s,
      progress: s / growthDur,
      atEnd: t >= durationMs,
      /* THE LIVE PLAYBACK STATE (Astra R2; audit B9). `playing` is read from
         the one clock, never mirrored: tune-hud.js's `frame?.playing` is what
         draws ⏸ vs ▶, so a frame that omitted it left the button permanently
         reading ▶ while the sequence advanced underneath it. */
      playing,
    };
  }

  /** The live projection of the stalk foot, through the ACTIVE camera.
   *
   *  This is hero-spores.js's macroPreload.syncCamera arithmetic, verbatim
   *  (see THE HANDOFF there): the foot is the specimen's own contact point,
   *  `CONTACT_Y` — the FIRST landing site's ground y, the ONE canonical
   *  number organism/hero-spores.js exports — read through
   *  `camera.matrixWorldInverse` and the current projection, with the first
   *  frame's depth as the scale reference. The old scrubber invented
   *  `camera.position.z / pose.camZ` instead, which is not the perspective
   *  depth of the contact and left the soil detached (B6); and it projected
   *  `y = 0`, which is ~10 px from `0.031` at the shipped framing — the
   *  mismatch between bare `/` and `?tune=1` this import closes. */
  function projectContact(sceneApi) {
    const camera = sceneApi?.camera;
    if (!camera) return null;
    camera.updateMatrixWorld();
    const m = camera.matrixWorldInverse.elements;
    const p = camera.projectionMatrix.elements;
    const y = CONTACT_Y;
    const depth = -(m[14] + m[6] * y);
    if (!Number.isFinite(depth) || depth < .01) return null;
    if (projectContact.depth === undefined) projectContact.depth = depth;
    const first = Math.min(projectContact.depth, depth);
    const sx = (1 + p[0] * (m[12] + m[4] * y) / depth - p[8]) / 2;
    const sy = (1 - p[5] * (m[13] + m[5] * y) / depth + p[9]) / 2;
    const scale = first / depth;
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(scale)) return null;
    return { x: sx, y: sy, scale };
  }

  /** The one synchronous frame evaluator. Idempotent, path-independent and
   *  safe to call at any position, forward or backward. */
  function applyAt(ms) {
    const frame = timelineAt(ms);
    const sceneApi = scene();
    const macro = entry();
    // A discontinuous seek invalidates the retained temporal history so no
    // previous-frame ghost can linger (Astra §2.C; audit B3). Continuous
    // playback advances in small steps and takes no invalidation.
    if (renderedMs !== null && Math.abs(frame.positionMs - renderedMs) > 1.5
        && typeof invalidateHistory === 'function') {
      invalidateHistory();
    }
    renderedMs = frame.positionMs;

    if (sceneApi) {
      /* THE ONE GROWTH CLOCK (Astra R2; audit §2.B/§2.E). `seekToSeconds`
       * rewrites `motionMs` — the clock intro-draw advances and `now()` reads
       * — and synchronously re-paints the specimen itself: drawU, the shell
       * fades and lid, the zero-growth visibility, and the `completed` latch.
       * Everything downstream (the stalk's `shoot`, the plume's
       * `writeSporeDrawAt`, the landing's `evaluateLanding`, the camera
       * pullback that reads `growthProgress`) reads that ONE value, so there
       * is nothing left for this module to state a second time at an order of
       * its own choosing. `pause()` below is what makes the advance ours:
       * intro-draw's own real-time step is zero while this transport holds
       * the wheel. */
      sceneApi.intro?.seekToSeconds?.(frame.growthSeconds);
      /* THE CAMERA BELONGS TO WHOEVER TOOK IT (Astra R2; audit §2.A). While
       * the intro still owns the view (`releaseIntroCamera` non-null — the
       * same token main.js clears and journey/director.js calls) the opening
       * solve IS the frame's camera, and a scrub moves it. Once a chapter has
       * been navigated to, the director owns the camera: re-solving Mission
       * here would yank the visitor back, which is precisely the reported
       * "?tune=1 fights the rail". The specimen is still stated above, from
       * the same clock, whatever the camera is doing. */
      if (cameraOwnedByIntro()) {
        const p = Math.min(1, Math.max(0, frame.progress));
        sceneApi.setView(openingView(mode(), p), 0);
        sceneApi.updateCameraMatrices();
      }

      const projection = projectContact(sceneApi);
      /* ONE EVALUATOR, ONE CLOCK, FORWARD OR BACKWARD (Astra R2; audit
         B1/B7). `renderAt` takes the ABSOLUTE authored position and paints
         whichever half of the timeline it lands in — the airborne descent
         before `releaseMs`, the handoff and its fades after it — so a drag to
         t = 8.5 s from t = 1.5 s needs no separate "reach the release first"
         call: the entry freezes its own contact and root snapshot when a
         frame at or past the release asks for them, idempotently. */
      macro?.renderAt?.(frame.positionMs, {
        x: projection?.x ?? 0, y: projection?.y ?? 0,
        scale: projection?.scale ?? 1, released: frame.released,
      });
    }

    if (sound) {
      // Audio is evaluated, never latched: a backward seek must be able to
      // un-settle a completed growth (B9.8). The score reads the frame's own
      // release-relative seconds, so a rewind is heard as a rewind. THIS IS
      // THE ONE `sound.growth` CALLER under ?tune=1 — main.js stands its own
      // animator down while T.enabled (see THE AUDIO HAS ONE CLOCK there), and
      // the signature both sites use is this one.
      try { sound.growth?.(sceneApi?.intro, frame.growthSeconds, growthDur); } catch { /* non-fatal */ }
    }

    hudApi?.render?.(frame);
    return frame;
  }

  // The scene's own frame callback advances the clock (§2.E): registered as
  // an animator so it runs on the shared loop, BEFORE the render, and never
  // from a second HUD polling rAF. A background tab discards its elapsed
  // delta and preserves the explicit pause state — the loop is gated while
  // hidden, so on the first visible frame `lastTs` is reset and no delta
  // spanning the hidden interval is ever applied.
  function runFrame(ts) {
    if (lastTs == null || document.hidden) lastTs = ts;
    const dt = Math.min(50, Math.max(0, ts - lastTs));
    lastTs = ts;
    if (playing && ready) {
      positionMs = clamp(positionMs + dt);
      if (positionMs >= durationMs) playing = false;
    }
    applyAt(positionMs);
  }

  const controller = {
    get positionMs() { return positionMs; },
    get playing() { return playing; },
    get durationMs() { return durationMs; },
    get releaseMs() { return releaseMs; },
    get ready() { return ready; },
    get atEnd() { return positionMs >= durationMs; },
    /** The live camera owner, for the HUD's read-out and for tests. */
    get cameraOwner() { return cameraOwnedByIntro() ? 'intro' : 'director'; },

    /** Bind the HUD once it has mounted, and register the advance callback
     *  with the scene. Idempotent; the controller is inert until this runs
     *  (§2.E "disabled until evaluator ready"). */
    start({ hud: bound = null, addAnimator } = {}) {
      if (bound) hudApi = bound;
      if (typeof addAnimator === 'function') {
        // One registration, on the scene's OWN frame callback — never a
        // second HUD polling rAF (§2.E).
        if (rafId) rafId();
        rafId = addAnimator('tune-transport', (t) => runFrame(t * 1000));
      }
      ready = true;
      /* THE INTRO'S OWN REAL-TIME ADVANCE YIELDS TO THIS CLOCK, ONCE
       * (Astra R2; audit §2.B). `intro-draw` is still registered and still
       * runs — that is what keeps the specimen painted between seeks — but
       * its step is zero while `paused`, so the ONLY thing that moves the
       * growth is this evaluator's `seekToSeconds`. Called exactly once,
       * here, and never resumed: under ?tune=1 the transport is the clock. */
      scene()?.intro?.pause?.();
      /* PICK THE FLIGHT UP WHERE IT ALREADY IS (§2.A; 2026-12-20, "it still
       * bugs out while loading"). #macro-entry starts its own descent at the
       * document timeline the moment the page parses, and this controller is
       * only built once the scene exists — a second or two later, with the
       * spore already in the air. Opening at positionMs = 0 here would SNAP
       * THE FALLING SPORE BACK TO THE TOP MID-LOAD, which is the reported
       * bug: the entry keeps its own CSS clock, and this evaluator's next
       * frame would then disagree with it and jump the picture.
       *
       * So the entry is asked what it is already showing and that is where
       * the timeline starts, monotonically (its clock only ever advances) and
       * clamped by `clamp` to [0, durationMs]. */
      if (renderedMs === null) {
        const already = Number(entry()?.elapsedMs?.() ?? 0);
        positionMs = clamp(Number.isFinite(already) ? already : 0);
      }
      playing = true;
      lastTs = null;
      // Evaluate the opening frame at once so the panel reads true zero.
      if (ready) applyAt(positionMs);
      return true;
    },

    /** Release the intro clock and the frame callback. Every verb below is
     *  inert afterwards; nothing is torn down that the page still needs. */
    stop() {
      if (rafId) rafId();
      rafId = null;
      ready = false;
    },

    /** Seek, exactly, to an absolute position. Playing state is untouched —
     *  the callers below decide what a seek means for them (§2.E). */
    seek(ms) {
      positionMs = clamp(Number(ms) || 0);
      if (ready) applyAt(positionMs);
      return positionMs;
    },

    /** Bind (or rebind) the HUD renderer after mount. */
    bindHud(api) { hudApi = api; return hudApi; },

    /** RE-STATE THE CURRENT FRAME, READ-ONLY (Astra R1).
     *
     *  main.js's composition preview moves the camera AND the configuration
     *  the opening solve reads, but this evaluator re-solves that solve on
     *  every frame — so a preview that is not followed by a frame here would
     *  be undone by the next one. It advances nothing: the one clock keeps
     *  its position and the frame shown is the frame already held, re-derived
     *  from the state the preview just wrote. */
    refresh() { if (ready) applyAt(positionMs); return positionMs; },

    /* THE BUTTON UPDATES SYNCHRONOUSLY (Astra R2; audit B9). The scene's frame
       callback re-renders on the next animation frame anyway, but a click must
       not wait for one: each verb re-states the CURRENT frame through the HUD
       immediately, so ⏸/▶ flips on the click itself. */
    play() {
      // PLAY-AT-END WRAPS TO ZERO (Astra R2; audit B9): a finished sequence
      // restarts from the very first authored frame, and that frame is
      // applied at once — #stage dark, no specimen, the entry back at 0 ms.
      if (positionMs >= durationMs) { positionMs = 0; if (ready) applyAt(0); }
      playing = true;
      lastTs = null;
      hudApi?.render?.(timelineAt(positionMs));
      return playing;
    },

    pause() {
      playing = false;
      hudApi?.render?.(timelineAt(positionMs));
      return playing;
    },

    toggle() { return playing ? this.pause() : this.play(); },

    /** Drag & keyboard: pause IMMEDIATELY and evaluate the requested value.
     *  Release leaves it paused (§2.E). */
    scrub(ms) {
      playing = false;
      return this.seek(ms);
    },

    /** ±`deltaMs` on the AUTHORITATIVE position, not on a quantized DOM
     *  value, bounded by the endpoints (§2.E). */
    step(deltaMs) { return this.scrub(positionMs + (Number(deltaMs) || 0)); },

    /** Transport rewind: synchronously return to true zero in place. */
    rewind() { playing = false; return this.seek(0); },

    /** The inspection surface (?tune=1 only): the ACTUAL rendered state,
     *  read back from the owners — never a copy of what was requested. */
    inspect() {
      const sceneApi = scene();
      const macro = entry();
      const p = sceneApi?.intro?.growthProgress;
      const contact = macro?.contact;
      return {
        positionMs,
        durationMs,
        releaseMs,
        playing,
        ready,
        released: positionMs >= releaseMs,
        progress: Number.isFinite(p) ? p : null,
        growthSeconds: sceneApi?.intro?.growthSeconds ?? null,
        landingPulseSec: sceneApi?.landingPulseSec?.() ?? null,
        cameraOwner: cameraOwnedByIntro() ? 'intro' : 'director',
        contact: contact ? { x: contact.x, y: contact.y } : null,
        camera: sceneApi ? {
          x: sceneApi.camera.position.x,
          y: sceneApi.camera.position.y,
          z: sceneApi.camera.position.z,
          fov: sceneApi.camera.fov,
        } : null,
        sporeDrawU: sceneApi?.sporeDrawU?.() ?? null,
      };
    },
  };

  return controller;
}
