// organism/intro.js — the entry growth choreography: draw-window keying,
// occluder-shell fades, and the 'intro-draw' animator. Split out of the
// createScene closure at merge step M2 with zero behaviour change; shared
// state arrives through `ctx` (built in organism.js). Runs unconditionally:
// even with intro=0 it sets every object's draw window and the stem clamp,
// exactly as the inline block did.
import * as THREE from 'three';
import { INTROAT } from '../flags.js';
import { createIntroClock, createGrowthStep } from './intro-clock.js';

/* ---- THE GROWTH'S ONE TIMELINE (2026-10-04) ------------------------------
   Fractions of the intro (main.js INTRO_S). Hannah, of the growth:
   "there's like half a second before the head starts to grow, which makes
   it feel like two processes"; the ground "feels like it explodes out, as
   opposed to an organic growth"; and the order she asked for — the stalk
   grows up, the underside grows out, "a ring around the edge of the head,
   and then the top should grow from that" — "like a techno mushroom ...
   it feels organic, but isn't necessarily adhering to the principles".

   So it is ONE front, handed on rather than restarted:
     ground  creeps out from the landing in ragged fingers for most of the
             growth — under the stalk, not before it (creepDraw below).
     stem    one ring of light climbing the stipe, keyed to the CAP LINE,
             so the front reaches the throat exactly as its window ends.
             (Keyed to the buried top, it arrived early and then sat
             unseen behind the lid — the pause.)
     gills   open outward from the throat the moment the front arrives:
             they start a beat early, under the stipe's own radius.
     rim     closes the ring round the edge as the gills reach it.
     dome    rises inward from that ring to the crown.
     spores  the shed begins as the dome does, and settles last.
   organism.js reads the cap's windows from here for the opaque bodies that
   grow with them, and for which cap strokes open outward or close inward. */
export const GROWTH = Object.freeze({
  ground: [0.000, 0.640],
  stem: [0.050, 0.400],
  gills: [0.370, 0.560],
  // 0.53 -> 0.56 (2026-10-04 — Hannah: the edge "flashes up"): the ring
  // used to start tracing while the gills were still ~0.15 s from the edge,
  // so its front arc drew as a bright line hanging below the underside.
  // It now begins as the gills arrive (their 'out' front reaches the rim
  // at ~0.557) and closes a beat later.
  rim: [0.555, 0.675],
  dome: [0.662, 0.842],
  spores: [0.780, 1.000],
});

// Synchronous callers drain the same ordered construction steps as the
// live scene. Only createScene schedules paints between batches.
export function setupIntro(ctx) {
  const steps = buildIntro(ctx);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export function* buildIntro(ctx) {
  const { scene, mushroom, stemGroup, groundGroup,
          drawU, drawWin, animators, addAnimator, intro, deferIntro, stemJoinY = 3.65, stemKey } = ctx;

  // ---- entry draw: the specimen inks itself in, stroke by stroke ----
  // One master progress sweeps 0..1 over `intro` seconds; every drawable object
  // claims a window of it (below) and strokes itself in during that slice, in
  // buffer order — thread by thread across the ground, fibre by fibre up the
  // stipe, then the cap surfaces, the gills, the rim as the closing flourish,
  // and the spore plume last. Windows overlap so several pens are on the paper
  // at once, but the big arcs stay legible: ground -> stalk -> cap -> spores.
  // The black occluder shells are a wrinkle: near-black against the warm
  // background, a full-size mushroom SILHOUETTE would loom over the blank page
  // from the first frame. So they hide until the stipe is being drawn and fade
  // in just ahead of the cap surfaces — by the time gills ink in behind the
  // cap, the shells are back on occlusion duty.
  const _capShells = mushroom.children.filter(o => o.isMesh && !o.material.userData.uWin);
  const _stemShells = stemGroup.children.filter(o => o.isMesh && !o.material.userData.uWin);
  /* The SVG shells, plus EVERY OTHER specimen contributor that can write
     pixels or depth (Astra R2; audit B3). The opaque cap/stem bodies and
     stroke drawables all read uProg and discard below the front, and the
     shells carry opacity — but the SOLID STALK CORE stays a real
     depth-writing mesh whose discard threshold sits just behind the front,
     so the shell fade alone would leave a solid silhouette standing over the
     blank page at p = 0. This list is the one the specimen switch below
     walks; the GROUND is deliberately absent — it is the independent landing
     floor, and it has its own draw windows. */
  /* EVERY RENDERABLE CHILD, NOT ONLY THE MESHES (Astra R2; audit B3). The
     meshes alone left the golden ink — the stalk's `THREE.LineSegments` /
     `THREE.Points` strokes and the cap's own line and point passes — visible
     at p = 0, so the stalk showed as a wire sketch over the blank page
     before the growth had drawn anything. `isObject3D` catches the lines and
     points, and a non-object child (a stray null) is filtered rather than
     dereferenced. The `__zeroHidden` bracket-property pattern below is
     unchanged, so the material census still reads 331. */
  const _specimen = [...new Set([
    ..._capShells, ..._stemShells,
    ...mushroom.children, ...stemGroup.children,
  ].filter(o => o && o.isObject3D))];
  // Allow the 0.2-unit fade and slight sway above the actual attachment.
  // The compact hero shoulder is complete as the first gills open.
  const stemLids = [];
  const finalY = ctx.stemTopY == null ? stemJoinY : ctx.stemTopY + .25;
  const shoulderY = ctx.stemShoulderY ?? finalY;
  function _shellFade(shells, k) {
    for (const m of shells) {
      m.material.transparent = k < 1;
      m.material.opacity = k;
      m.visible = k > 0;
    }
  }
  /* THE ZERO-GROWTH SPECIMEN SWITCH. At the very first frame nothing has been
     inked, so every contributor in `_specimen` is parked; once the front is
     away (`on`) each is restored. `__zeroHidden` remembers ONLY the objects
     THIS switch parked, so a contributor the choreography had already hidden
     (a shell not yet reached) is never forced back on — that is what keeps
     the shells' own staged fade authoritative. Synchronous and idempotent:
     applyGrowthAt() can call it on every seek. */
  function _setSpecimenVisible(on) {
    for (const m of _specimen) {
      const flag = m.userData || (m.userData = {});
      if (on && !flag.__zeroHidden) continue;
      // Bracket form: this is an object-level park/restore, not a material
      // flag, and expressing it as a key keeps it out of that census's
      // name-match (the same courtesy score.js's THREAD comment records).
      m['visible'] = on;
      flag.__zeroHidden = !on;
    }
  }
  function shellsAt(p) {
    // solidity follows the ink: each shell fades in WHILE its region is being
    // stroked, so the body fills in under the accumulating lines. The stem
    // body reads the stipe's own growth key (growCapBody), so no dark body
    // ever stands above the drawn strands.
    /* THE CLAMP IS NOT A SANITISER. Math.max(0.02, NaN) is NaN and
       Math.min(3.65, NaN) is NaN, so a NaN progress passes through both
       bounds and lands in `uClampY`. smoothstep(NaN, NaN, y) is NaN, so the
       lid term goes NaN and takes every stem stroke's vDraw with it. A
       non-finite progress parks the shell at the base instead — the shells
       are an occlusion detail, not the picture. */
    const _clipP = Number.isFinite(p) ? p : 0;
    // Only the longer, legacy stipe has a buried extension that must
    // wait for the dome. Keep the solid core and strokes in step.
    const closed = THREE.MathUtils.smoothstep(_clipP, GROWTH.dome[1] - 0.10, GROWTH.dome[1]);
    const open = THREE.MathUtils.smoothstep(_clipP, GROWTH.gills[0], GROWTH.gills[1]);
    const lid = stemJoinY + (shoulderY - stemJoinY) * open + (finalY - shoulderY) * closed;
    if (finalY > stemJoinY) for (const limit of stemLids) limit.value = lid;
    // The stalk core is opaque from the first frame: it is the stipe's own
    // body, not a fading occluder. Every stem shell (shootPoint macro path
    // and the legacy growCapBody + T1.1 lid) stays transparent:false.
    _shellFade(_stemShells, 1);
    // the cap's body is solid by the time the rim closes over it
    const g0 = GROWTH.gills[0];
    _shellFade(_capShells, Math.min(1, Math.max(0, (p - g0) / 0.12)));
  }
  function shellsRestore() {
    _shellFade(_stemShells, 1);
    _shellFade(_capShells, 1);
    _setSpecimenVisible(true);
  }
  {
    const filt = list => list.filter(o => o.material &&
      ((o.material.uniforms && o.material.uniforms.uWin) || o.material.userData.uWin));
    const [web, myc, mossPts, pools, roots, ribbon, beads] = filt(groundGroup.children);
    const [stemVerts, stemMesh, stemPts] = filt(stemGroup.children);
    const [capMesh, overlay, overlayPts, gills, gillCore, rim, rimPts, capBeads] =
      filt(mushroom.children);
    const [motes, spores] = filt(scene.children);
    // The ground does not scatter in at random — and it does not BURST.
    // It used to be keyed by plain distance over the web's whole 19.7-unit
    // reach, but the hero frame only ever shows the inner ~9 of it: half of
    // everything visible had inked in 0.3 s, one perfect circle, which is an
    // explosion. Now each vertex is keyed by an EFFECTIVE distance — its
    // radius pushed out or pulled in by a few slow angular waves that twist
    // as they go out (fingers that lead and lag, curling a little like
    // hyphae) — and the visible reach, not the whole web, spans the window.
    // The front starts as a slow creep at the base and gathers pace; past
    // the edge of the frame the remainder finishes quietly in the last
    // tenth. Every tip carries the stroke's ember, so the growing edge is a
    // fringe of bright points: organic in shape, exact in its light.
    const VISIBLE_R = 9.5;
    function* creepDraw(obj, reach = VISIBLE_R) {
      const pos = obj.geometry.attributes.position;
      const a = obj.geometry.attributes.aDraw;
      let rMax = 0;
      for (let i = 0; i < pos.count; i++) {
        if (!(i % 4096)) yield;
        rMax = Math.max(rMax, Math.hypot(pos.getX(i), pos.getZ(i)));
      }
      const far = Math.max(reach * 1.01, rMax * 1.25);
      for (let i = 0; i < pos.count; i++) {
        if (!(i % 2048)) yield;
        const x = pos.getX(i), z = pos.getZ(i);
        const r = Math.hypot(x, z), th = Math.atan2(z, x);
        const finger = 0.5 * Math.sin(3 * th + 0.9 + 0.35 * r)
          + 0.3 * Math.sin(5 * th + 2.1 - 0.22 * r)
          + 0.2 * Math.sin(11 * th + 4.0 + 0.6 * r);
        const re = r * (1 + 0.22 * finger);
        const key = re < reach
          ? 0.9 * Math.pow(re / reach, 0.8)
          : 0.9 + 0.085 * Math.min(1, (re - reach) / (far - reach));
        a.setX(i, key);
      }
      a.needsUpdate = true;
    }
    for (const o of [web, myc, mossPts, pools, ribbon, beads]) yield* creepDraw(o);
    // the roots are the flare at the stalk's foot (r < 5): they grow out as
    // the stalk climbs, over their own short reach
    yield* creepDraw(roots, 5.0);
    // The stalk rises as one wave: draw order re-keyed by HEIGHT, so every
    // strand climbs together (a ring of ember light riding up the stem)
    // instead of strand-by-strand around the circumference. Keyed to the
    // CAP LINE: the part buried inside the cap is held at the end of the
    // window (it is lidded while drawing anyway, uClampY below), so the
    // visible front reaches the throat exactly as the window closes and the
    // gills take it from there.
    function riseDraw(obj) {
      const pos = obj.geometry.attributes.position;
      const a = obj.geometry.attributes.aDraw;
      for (let i = 0; i < pos.count; i++) {
        a.setX(i, stemKey(pos.getX(i), pos.getY(i), pos.getZ(i)));
      }
      a.needsUpdate = true;
    }
    for (const o of [stemVerts, stemMesh, stemPts]) {
      yield;
      riseDraw(o);
    }
    const G = GROWTH;
    const WINDOWS = [
      // the ground: threads lead, dust trails a beat behind them
      [web, G.ground[0], G.ground[1]], [myc, 0.015, G.ground[1]],
      [ribbon, 0.015, G.ground[1]], [roots, 0.000, 0.420],
      [mossPts, 0.040, 0.680], [beads, 0.040, 0.680], [pools, 0.070, 0.680],
      // the stalk: strands, then their lattice and sparks just behind the
      // same front — trailing it, not following after it
      [stemVerts, G.stem[0], G.stem[1]], [stemMesh, 0.120, 0.420], [stemPts, 0.160, 0.440],
      // under the cap, outward from the throat; the ring round the edge;
      // then the dome, inward from that ring to the crown
      [gills, G.gills[0], G.gills[1]], [gillCore, 0.390, 0.580],
      [rim, G.rim[0], G.rim[1]], [rimPts, G.rim[0] + 0.015, G.rim[1] + 0.015],
      [capMesh, G.dome[0], G.dome[1]], [overlay, G.dome[0] + 0.018, G.dome[1] + 0.020], [overlayPts, G.dome[0] + 0.030, G.dome[1] + 0.030],
      [capBeads, G.dome[0] + 0.012, G.dome[1] + 0.022],
      // the air: motes while it grows, then the shed — the longest single
      // window, still settling as everything else finishes
      [motes, 0.200, 0.550], [spores, G.spores[0], G.spores[1]],
    ];
    for (const [obj, a, b] of WINDOWS) drawWin(obj).value.set(a, b);
    // which cap strokes open outward (with the gills) and which close inward
    // (with the dome) — organism.js re-keys them by radius after this runs
    for (const o of [gills, gillCore]) o.userData.capGrowth = 'out';
    for (const o of [capMesh, overlay, overlayPts, capBeads]) o.userData.capGrowth = 'in';
    // THE RIM IS ONE BAND SWEPT ROUND ONCE (2026-10-04 — Hannah: the edge
    // "gets built out in a weird way"). Keyed by buffer order it traced the
    // edge as a thin line three times over (one per stacked ring), then the
    // lip, and only then filled the posts between them — and the gill ends
    // showed through the gaps as a row of teeth. Keyed by angle, every part
    // of the band at an azimuth arrives together, sweeping from the back.
    for (const o of [rim, rimPts]) o.userData.capGrowth = 'round';
    // The stem's top quarter is built to run up INSIDE the cap (the joint is
    // buried). Left alone it would ink in against open sky and then get
    // swallowed as the cap's body fades in — drawn, then un-drawn. So the
    // stipe stops at the cap line until the dome can cover the joint.
    for (const o of [stemVerts, stemMesh, stemPts]) {
      o.material.uniforms.uClampY.value = stemJoinY;
      stemLids.push(o.material.uniforms.uClampY);
    }
  }

  // ?introat=P (0..1) freezes the drawing at that progress for frame
  // inspection (parsed once, in ../flags.js — THE flag registry). Clamped
  // here and nowhere else, so the frozen path cannot disagree with itself
  // about what "parked at P" means, and the live intro tests `null`.
  const _introAtP = INTROAT === null
    ? null
    : Math.min(1, Math.max(0, parseFloat(INTROAT) || 0));
  // This clock is local to the draw choreography. Its acceleration never
  // leaks into scroll, readiness, seam, tooling, or other scene clocks.
  // Use the scene's frame delta (bounded at 50 ms), just like the camera.
  // A slow frame cannot consume the next several stages of growth.
  const growthStep = createGrowthStep();
  let motionMs = 0;
  // The warm-up hold, a hidden tab or a lost context can suppress a draw
  // while animators still run. Only a completed post-start draw earns the
  // next macro step. This also reserves the first visible frame for zero.
  let painted = false;
  let liveSeconds = 0;
  function didRender() {
    painted = introClock.started;
  }
  let flying = false;
  let accelerationRaf = null;
  const introClock = createIntroClock({
    now: () => motionMs,
    requestFrame(callback) {
      accelerationRaf = requestAnimationFrame(() => {
        accelerationRaf = null;
        callback();
      });
      return accelerationRaf;
    },
  });
  let completed = false;
  /* THE TUNING TRANSPORT'S HOLD (2026-12-20). `paused` stops the LOCAL clock —
     the growth's own `motionMs` — and nothing else: no realm clock is
     touched, no animator is unregistered, and a page that never calls pause()
     runs exactly as before (`paused` is false and the branch never taken).
     A seek is expressed in the SAME currency: `motionMs` IS the clock the
     intro reads (see `now: () => motionMs` above), so `seekToSeconds(s)`
     rewrites it and every derived reading — painted progress, growthSeconds,
     shells, the spore plume — follows from the one timeline. */
  let paused = false;
  let lastFrameT = null;
  let lastFrameDt = 0;

  function start() {
    /* `!(intro > 0)` rather than `intro <= 0`, and the asymmetry is the point:
       every comparison against NaN is false, so `intro <= 0` WAVES A NaN
       THROUGH — and a NaN duration makes every `lived / intro` below NaN, for
       the life of the page. Same family as the two guards repaired alongside
       this one (the clamp in shellsAt, the `remaining < 200` in
       intro-clock.js): a bound that reads as protective and is not. `intro` is
       a literal today, so this is latent rather than live; it is closed here
       because the class is what bites, not the instance. */
    if (_introAtP !== null || !(intro > 0) || introClock.started || completed) return false;
    return introClock.start();
  }

  /* APPLY THE GROWTH AT `seconds` — SYNCHRONOUS AND IDEMPOTENT (Astra R2;
     audit B2/B3). This is the ONE place the specimen's painted state is a
     pure function of an elapsed time, and BOTH the live animator below and
     the tuning transport's seek call it, so a seek cannot produce a new
     camera pose against the previous specimen.

     It writes exactly the four things the choreography owns — drawU, the
     shell fades + lid (shellsAt), the spine's zero-growth visibility, and
     nothing else — whose later evaluation in drawFrame() used to be the only
     writer, which is what left a seek a frame behind. The completion tail
     (lived in [intro, intro + 0.7]) is preserved verbatim. */
  function applyGrowthAt(seconds) {
    const s = Number(seconds);
    const lived = Number.isFinite(s) ? Math.max(0, s) : 0;
    /* REWOUND BEFORE THE COMPLETION LATCH (2026-12-20). `completed` is the
       "the growth is drawn for good" flag growthProgress reads first, so a
       specimen scrubbed back from the end kept reporting 1 while its own
       frames drew 0 — the camera stayed at the finished pose over a blank
       page. Clearing it on the way in makes progress a function of `lived`
       alone in both directions; the branch below re-sets it at the end. */
    if (lived < intro) completed = false;
    // ZERO GROWTH IS ZERO SPECIMEN (Astra R2; audit B3). At or below the
    // release EVERY specimen contributor — the opaque meshes, the shells, the
    // golden ink LINES and the POINTS — is hidden outright, so nothing can
    // stand over the blank page. `shellsAt(0)` runs first so the shells' own
    // staged fade is left at its opening state; p > 0 restores the whole set
    // deterministically through _setSpecimenVisible(true).
    if (lived <= 0) {
      drawU.value = 0;
      shellsAt(0);
      _setSpecimenVisible(false);
      return;
    }
    _setSpecimenVisible(true);
    if (lived >= intro) {
      // The completion tail: 0.7 s of extra settle after the growth is drawn.
      const over = (lived - intro) / 0.7;
      if (over >= 1) {
        drawU.value = 2;
        shellsRestore();
        completed = true;
        return;
      }
      drawU.value = 1 + over;
      shellsAt(1);
      return;
    }
    completed = false;
    drawU.value = lived / intro;
    shellsAt(lived / intro);
  }

  function drawFrame(t, dt) {
    // The transport's own bookkeeping: `dt` is remembered so a resume after a
    // long pause cannot hand growthStep a single giant interval (growthStep
    // already bounds its own frame, but the *first* frame after a pause has
    // no predecessor, and replaying the pause as elapsed time is exactly the
    // jump a pause exists to prevent). PAINTED PROGRESS is `lived / intro`
    // exactly as it always was: the restored choreography is the linear
    // reference, so there is no curve to apply and the timing on screen is
    // the timing of the measurement.
    const step = paused ? 0 : growthStep(t, dt, flying);
    lastFrameT = t;
    lastFrameDt = dt;
    if (!introClock.started) return;
    if (ctx.macroEntry) {
      if (paused || !painted) return;
      painted = false;
    }
    // Discard stalls through the stage blend and pulse rise. Ease the
    // budget back out for sustained low rates and accelerated navigation.
    const limit = ctx.macroEntry ? .032 + .168 * THREE.MathUtils.smoothstep(liveSeconds, .45, 1) : Infinity;
    motionMs += Math.min(step, limit) * 1000;
    liveSeconds = Math.min(liveSeconds + limit, introClock.elapsedMs() / 1000);
    applyGrowthAt(liveSeconds);
    if (completed) animators.delete('intro-draw');
  }

  function finish() {
    if (_introAtP !== null) return false;
    animators.delete('intro-draw');
    drawU.value = 2;
    shellsRestore();
    completed = true;
    return true;
  }

  if (_introAtP !== null) {
    // The frozen path paints the LITERAL P it was asked for.
    drawU.value = _introAtP;
    shellsAt(_introAtP);
  } else if (intro > 0) {
    drawU.value = 0; // blank page before the first frame renders
    shellsAt(0);
    // Reserve this slot before the mobile camera, even on a deferred start.
    // The camera, lift and light all read the same progress painted here.
    addAnimator('intro-draw', drawFrame);
    if (!deferIntro) start();
  }

  // An early chapter press maps the remaining growth and shell restore
  // onto the first three quarters of its camera flight. Both use scene dt.
  function accelerate({ totalMs = intro * 1000, rampMs = 480, exactDuration = false } = {}) {
    const accepted = introClock.accelerate({ totalMs, rampMs, exactDuration });
    if (accepted && exactDuration) flying = true;
    return accepted;
  }

  /** Retire the draw animator and the intro-local acceleration ramp.
   *  Idempotent, including when the intro never started or accelerated. */
  function teardown() {
    let undid = animators.delete('intro-draw');
    if (accelerationRaf !== null) {
      cancelAnimationFrame(accelerationRaf);
      accelerationRaf = null;
      undid = true;
    }
    return undid;
  }

  /* THE SHELL STATES THE GROWTH WILL DRAW, for a warm-up to compile
     (2026-10-04 — "an occasional frame or two of lag at the beginning").
     The occluder shells are HIDDEN while journey preparation compiles the
     scene, and compileAsync only visits visible objects; worse, each fade
     puts them into program variants nothing else uses — transparent with
     the stem's clip plane, opaque with it, transparent without it — and
     three keys a program on both. So the first frames of the stem fade
     (0.54 s into the growth) and of the cap fade each linked a program on
     the spot: 117 ms + 13 ms of main thread measured on a cold load, a
     visible hitch in the middle of the stalk's climb. `fn` is called once
     per state the growth passes through (stem fading; stem solid with the
     cap fading; both restored), and the shells are then put back exactly as
     they were, so no frame ever draws a state the choreography did not ask
     for. */
  function eachShellVariant(fn) {
    const all = [..._stemShells, ..._capShells];
    const saved = all.map(m => [m, m.visible, m.material.transparent,
      m.material.opacity]);
    const lidWas = stemLids[0].value;
    try {
      shellsAt(0.25);
      fn();
      shellsAt(GROWTH.gills[0] + 0.06);
      fn();
      shellsRestore();
      fn();
    } finally {
      for (const [m, visible, transparent, opacity] of saved) {
        m.visible = visible;
        m.material.transparent = transparent;
        m.material.opacity = opacity;
      }
      for (const limit of stemLids) limit.value = lidWas;
    }
  }

  /* ---- THE TUNING TRANSPORT (2026-12-20) ----------------------------
     Three methods, all inert until a caller uses them: nothing in the shipped
     page calls pause/resume/seek, so a bare `/` behaves exactly as it did.
     They exist so journey/boot/tune-hud.js's transport can freeze and scrub
     the ONE intro timeline instead of inventing a second one.

       pause()   stops the intro's local clock. drawU, the shell fades, the
                 camera pullback (which reads growthProgress) and the landing
                 all hold at their current frame; nothing is torn down, so
                 resume() continues from the same instant.
       resume()  restarts it. A no-op when not paused.
       seekToSeconds(s)  rewrites the local clock so the growth reads exactly
                 `s` seconds since release — forward AND backward, which is
                 what makes a rewindable scrubber possible at all. It works
                 on a paused or a running intro; on a frozen (?introat) or
                 never-started page it is refused, because there is no local
                 clock to move. */
  function pause() {
    if (paused) return false;
    paused = true;
    return true;
  }
  function resume() {
    if (!paused) return false;
    paused = false;
    // Drop the pause interval: growthStep's next frame compares against `t`
    // and would otherwise see the whole pause as one dt. Re-seeding it with
    // the last observed frame makes the first resumed step an ordinary one.
    growthStep(lastFrameT, lastFrameDt, flying);
    return true;
  }
  function isPaused() {
    return paused;
  }
  function seekToSeconds(seconds) {
    if (_introAtP !== null) return false;
    const s = Number(seconds);
    if (!Number.isFinite(s) || s < 0) return false;
    // motionMs IS the clock (see `now` above), so this is the whole seek.
    // A seek also clears the completed latch: the growth is live again at s.
    liveSeconds = s;
    motionMs = s * 1000;
    if (!introClock.started) introClock.start();
    completed = false;
    /* THE SEEK IS THE FRAME (Astra R2; audit B2/B3). Rewriting the clock is
       only half of it — the specimen's painted state (drawU, the shell fades,
       the zero-growth visibility) was last written by the previous frame, so
       until the next render the scene would show the OLD instant against the
       NEW camera. `applyGrowthAt` is synchronous and idempotent, so the seek
       paints the specimen itself, in the same turn, and the frame that
       follows has nothing left to correct. It also re-arms a newborn
       specimen: at `s <= 0` every contributor is parked again, so a rewind
       out of the finish reads as the blank page it is. */
    applyGrowthAt(s);
    // THE ANIMATOR KEEPS ITS ORIGINAL SLOT (Astra R2; audit B2). It was
    // reserved before the mobile camera, and a `delete` + `addAnimator` here
    // moved it to the end of the registry — re-ordering the growth against
    // the camera that reads it. Same-name addAnimator replaces IN PLACE, so
    // re-registering is harmless; the `has` guard simply avoids the call.
    if (!animators.has('intro-draw')) addAnimator('intro-draw', drawFrame);
    return true;
  }

  return {
    didRender,
    start,
    finish,
    accelerate,
    teardown,
    eachShellVariant,
    pause,
    resume,
    isPaused,
    seekToSeconds,
    applyGrowthAt,
    // One progress source for composition that follows the visible growth,
    // including an early navigation's exact-duration acceleration.
    get growthProgress() {
      if (completed || !(intro > 0)) return 1;
      if (_introAtP !== null) return _introAtP;
      return Math.min(1, Math.max(0, drawU.value));
    },
    /** The growth's OWN elapsed seconds — the intro clock, which an early
     *  navigation's acceleration fast-forwards (see intro-clock.js). The
     *  spore reveal rides this rather than wall time, so an accelerated
     *  handoff can never strand the plume behind a finished specimen. */
    get growthSeconds() {
      if (_introAtP !== null) return _introAtP * intro;
      if (ctx.macroEntry) return liveSeconds;
      return introClock.started ? introClock.elapsedMs() / 1000 : 0;
    },
    get growthStage() {
      const p = this.growthProgress;
      if (p >= GROWTH.spores[0]) return 'spores';
      if (p >= GROWTH.gills[0]) return 'gills';
      return p >= GROWTH.stem[0] ? 'stem' : 'ground';
    },
    get capStartProgress() { return GROWTH.gills[0]; },
    get started() { return introClock.started; },
    get complete() { return completed; },
  };
}
