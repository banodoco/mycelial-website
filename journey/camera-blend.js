import { applyCameraRoll } from './camera-roll.js';
import { anchorGaze, arcLerp } from './camera-path.js';

/** The route-faithful flight's presented coordinate for eased phase `e`.
 *  With a pace table (journey.js buildRoutePace) the phase advances along the
 *  leg's own sampled path metric, so equal eased time buys equal path and the
 *  hero-end dead band can no longer park the camera for a third of the move
 *  (measured 0.38 s parked, then 24 units in ~0.7 s — see the block at
 *  buildRoutePace). Without one — a degenerate leg, or a fixture-built blend —
 *  it falls back to the shipped linear map. Monotone by construction: the
 *  metric is a nonnegative per-segment sum; stationary departure samples
 *  consume no time. */
export function routePaceP(blend, e, raw = false) {
  if (e <= 0) return blend.routeFromP;
  if (e >= 1) return blend.routeTargetP;
  const pace = blend.routePace;
  if (!pace) {
    return blend.routeFromP + (blend.routeTargetP - blend.routeFromP) * e;
  }
  // `raw` selects the floor-free table the CAMERA rides (see buildRoutePace)
  const cum = raw ? pace.camCum : pace.cum, n = cum.length - 1;
  const u = e * (raw ? pace.camTotal : pace.total);
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] < u) lo = m; else hi = m;
  }
  const span = cum[hi] - cum[lo];
  let f = (lo + (span > 0 ? (u - cum[lo]) / span : 1)) / n;
  if (f < 0) f = 0; else if (f > 1) f = 1;
  return blend.routeFromP + (blend.routeTargetP - blend.routeFromP) * f;
}

/* THE BLEND'S OWN CLOCK, declared once here so journey.js can read a live
   flight's rate off the very curve the stepper spends — two spellings of one
   ease is exactly how an interrupt's momentum would come to disagree with the
   motion it is supposed to continue.

   THE FRONT-WEIGHTED CUBIC (2026-12). The base is smootherstep — p^2(3-2p),
   C2 at both ends — but run on p = 1 - (1-f)^1.35 rather than on f itself.
   The exponent pulls the move forward: the phase leaves rest with ZERO
   velocity (e'(0) = 0, so it does NOT snap off the click) yet POSITIVE
   acceleration (e''(0) = 10.9), so the opening frames BUILD speed instead of
   the plain quintic's C2-flat start (e'(0) = e''(0) = 0 — the measured click
   stall). Its rate is strictly unimodal: one rise to a single peak (~1.86 at
   f ~ 0.33), then one C2 cushion home (e(1) = 1, e'(1) = e''(1) = 0), with
   no deceleration dip and no backswing — unlike a constant opening slope
   (slope * f * (1-f)^k), which snaps to velocity at f = 0 and then dips
   BELOW its own peak before climbing again (the "weird slide" the owner
   caught). The optional `slope` term remains the interrupt's momentum, still
   zero at BOTH ends: f = 0 and f = 1 evaluate to exactly 0 and 1, so a
   settled frame stays exact and a blend with no slope is this base curve to
   the last bit. `k` sets how fast that term decays — see THE INTERRUPT'S
   MOMENTUM in journey.js for why a continuation and a reversal want
   different decays. */
export function blendEase(f, slope, k) {
  const q = 1 - f;
  const p = 1 - Math.pow(q, 1.35);
  const s = p * p * (3 - 2 * p);
  return slope ? s + slope * f * Math.pow(q, k) : s;
}

/** d(blendEase)/df — the ease's own rate, in ease units per unit phase. */
export function blendEaseRate(f, slope, k) {
  const q = 1 - f;
  const p = 1 - Math.pow(q, 1.35);
  const r = 6 * p * (1 - p) * 1.35 * Math.pow(q, 0.35);
  return slope ? r + slope * Math.pow(q, k - 1) * (q - k * f) : r;
}

/* THE LAP HOME KEEPS ITS EXPOSURE (2026-11, owner on Purpose -> Intro: "a
   very gentle shift in light"). Measured at 640x400 under a fake clock, mean
   frame luma ran 59.6 at the Purpose rest, fell to 19.5 at 67% of the 5.33 s
   lap and climbed back to 34.4 at the Intro rest: 43% darker than either end,
   then a 15/255 rebound — the lights dimming and coming back. Lighting the
   Intro web earlier (final/index.js RELIGHT_FROM) lifts the valley to 23.4;
   the rest is framing, not light — mid-lap the camera has left the colony
   and the Intro mushroom is still small in frame, over an unlit stretch of
   field. So, like an eye adapting, the lens's pre-tonemap gain carries a
   bridge over exactly that stretch: zero to 47% of the lap, up to
   1 + LAP_HOME_LIFT by 63%, back to zero (with zero slope, C1 at every
   join) by 86% — so nothing moves after landing and the rest look is
   untouched. Shaped from the measured deficit: luma then runs ~34 from 48%
   of the lap to landing (min 33.0, rebound < 1.5). Desktop-measured; on a
   portrait phone the valley's depth is unmeasured. */
const LAP_HOME_LIFT = 0.42;
const LAP_HOME_RISE = [0.47, 0.63];
const LAP_HOME_FALL = 0.86;
export function lapHomeBridge(f) {
  const [a, p] = LAP_HOME_RISE;
  if (!(f > a) || f >= LAP_HOME_FALL) return 0;
  if (f < p) return Math.sin(0.5 * Math.PI * (f - a) / (p - a)) ** 2;
  return Math.cos(0.5 * Math.PI * (f - p) / (LAP_HOME_FALL - p)) ** 2;
}

/** Shared camera/rail/wordmark phase for a flight. */
export function blendPhase(blend, f) {
  const e = blendEase(f);
  if (!blend.slowedEquipExit) return e;
  // The climb out from under the cap turns through ~228 degrees. Broaden
  // the speed peak and save a little more of the turn for after the tilt.
  // Cubic zeros keep both velocity and acceleration at rest at either end.
  const q = f * (1 - f);
  return e + q ** 3 * (6 - 20 * f);
}

/** Match the painted phase when another click inherits this flight's turn. */
export function blendPhaseRate(blend, f) {
  const r = blendEaseRate(f);
  if (!blend.slowedEquipExit) return r;
  const q = f * (1 - f);
  // Only the equip-shape's own derivative; the base rate is already `r`.
  return r + q * q * (3 * (1 - 2 * f) * (6 - 20 * f) - 20 * q);
}

/** Build the frame-critical direct-jump camera compositor once. */
export function createCameraBlendStepper(sceneApi, director, lens, guarded, onEnd) {
  const dstPos = sceneApi.camera.position.clone();
  const dstTgt = sceneApi.controls.target.clone();
  const from = { pos: null, tgt: null, fov: 0 };
  const to = { pos: dstPos, tgt: dstTgt, fov: 0 };

  return function stepCameraBlend(blend, railMotion, dt) {
    blend.t += dt * blend.play;
    if (blend.t < 0) blend.t = 0;
    const f = Math.min(blend.t / blend.dur, 1);
    // The first outward leg's distance table skips its authored stationary
    // prelude, so the quintic starts moving promptly.
    // Rail and camera share this phase so the wordmark stays synchronized.
    const e = blendPhase(blend, f);
    // The rail consumes the camera's exact eased clock for both ordinary
    // clicks and cyclic wraps. Journey progress itself is already parked at
    // the destination during a direct flight, so it cannot supply this phase.
    if (railMotion) {
      railMotion.phase = e;
      /* ...and the LINEAR flight fraction f = t / dur, the coordinate the
         chapter contracts are authored in (Connect's network dissolve and
         Final's Purpose -> Intro relight both used to invert a retired
         quintic out of `phase`, which is now the front-weighted cubic — the
         wrong curve, so an accelerated flight could hold a dissolve past its
         own window). ONE value, read by the frame publication. */
      railMotion.linear = f;
      // ...and its seconds, for the readers that price fades in time
      // (NAVIGATION COPY TIMING, journey/ui/bands.js)
      railMotion.elapsed = blend.t;
    }
    /* Mission <-> Inspire is already an authored, reversible camera gesture.
       An adjacent nav click must present that same route coordinate rather
       than replacing it with the generic jump arc: the mushroom's apparent
       acceleration on scroll is the arrival camera's dead-band + trap/az
       easing, not a mesh clock. Publish the exact compositor coordinate so
       every later frame reader can consume the same value. */
    if (blend.routeFaithful) {
      blend.presentedP = routePaceP(blend, e);
      const camP = routePaceP(blend, e, true);
      director.apply(camP, dt);
      guarded('lens', () => lens.setLookOverride(lens.lookOf(camP)));
      if (f >= 1) onEnd(true);
      return;
    }
    const cam = sceneApi.camera, ctl = sceneApi.controls;
    if (!director.owned) director.applyHeroPose();
    dstPos.copy(cam.position);
    dstTgt.copy(ctl.target);
    const roll = (blend.roll0 || 0) * (1 - e) + (cam.userData?.journeyRoll || 0) * e;
    const fv = blend.fov0 * (1 - e) + cam.fov * e;
    /* THE AZIMUTH ALONE CARRIES THE INTERRUPT'S MOMENTUM (journey.js prices
       it). Every other channel — radius, height, fov, fog, the target and the
       grade, and the rail phase published above — keeps the shared phase;
       a blend with no slope makes eAz identical to e. */
    const eAz = blend.easeSlope ? blendEase(f, blend.easeSlope, blend.easeK) : e;
    arcLerp(blend.pos0, dstPos, e, cam.position, blend.az1, blend.bow, blend.rise, eAz);
    if (blend.anchor) {
      from.pos = blend.pos0; from.tgt = blend.tgt0; from.fov = blend.fov0;
      to.fov = cam.fov;            // still the destination's lens at this point
      anchorGaze(blend.anchor, from, to, cam.position, fv, e, ctl.target);
    } else ctl.target.lerpVectors(blend.tgt0, dstTgt, e);
    /* The gaze-height swell on the Equip legs and the ascent from
       Ownership to Mission (priced in directJumpTo). Same sin(pi*e) family as `bow`/`rise` above, driven by the
       SAME ease as the target it perturbs, so its velocity is zero at both
       ends and a settled or dt = 0 frame is byte-identical by construction. */
    if (blend.tgtDip) ctl.target.y += blend.tgtDip * Math.sin(Math.PI * e);
    /* The banked pass of the shaped Connect -> Final leg (directJumpTo's
       FLYBY block prices it; absent from every other jump and from fixture
       blends). ONE sin(pi*e) lobe — the same swell family as `bow`/`rise`
       above, on the position's own ease — pulls the radius IN toward a
       single closest pass and lifts the height over the rim. No plateau and
       no shoulders: the first cut held a flat skim between two quintic
       shoulders, which concentrated all radial motion in the entry — the
       velocity aimed AT the specimen, then turned — and the owner read it as
       "zooming in, almost hitting it, and then turning ... it should feel
       like a PLANE flying around something". With the lobe, radial change is
       spread across the whole move and the azimuth sweep is in the velocity
       from the first frame, so curvature changes continuously and the path
       never aims at what it is passing — the tangency trace in the R3
       evidence measures the velocity holding >=60deg off the specimen the
       entire approach. The gaze eases onto the cap on the lobe's SQUARE
       (zero slope at both ends, one smooth in-and-out). Every term is zero
       at e = 0 and e = 1, so endpoints, settled frames and dt = 0 frames are
       byte-identical to the unshaped arc by construction — the arcLerp rule.
       The radius term moves INWARD, so unlike a positive `bow` it does not
       inherit arcLerp's clearance-by-construction guarantee; its clearance
       is measured instead, on the live scene, in the same evidence. */
    if (blend.skim) {
      const k = blend.skim, lobe = Math.sin(Math.PI * e), wG = lobe * lobe;
      const az = Math.atan2(cam.position.x, cam.position.z);
      const r = Math.hypot(cam.position.x, cam.position.z) - k.depth * lobe;
      cam.position.set(Math.sin(az) * r,
        cam.position.y + k.lift * lobe, Math.cos(az) * r);
      ctl.target.set(ctl.target.x * (1 - wG) + k.gx * wG,
        ctl.target.y * (1 - wG) + k.gy * wG,
        ctl.target.z * (1 - wG) + k.gz * wG);
    }
    applyCameraRoll(cam, ctl.target, roll);
    if (fv !== cam.fov) { cam.fov = fv; cam.updateProjectionMatrix(); }
    if (blend.fog) {
      blend.fog.near = blend.fogN0 + (blend.fogN1 - blend.fogN0) * e;
      blend.fog.far = blend.fogF0 + (blend.fogF1 - blend.fogF0) * e;
    }
    for (const k in blend.look) {
      blend.look[k] = blend.look0[k] + (blend.look1[k] - blend.look0[k]) * e;
    }
    // THE LAP HOME KEEPS ITS EXPOSURE (see LAP_HOME_LIFT). Purpose -> Intro
    // only: a wrap whose authored target lies behind its start.
    if (blend.wrapDir && blend.routeTargetP < blend.routeFromP) {
      blend.look.gain *= 1 + LAP_HOME_LIFT * lapHomeBridge(f);
    }
    guarded('lens', () => lens.setLookOverride(blend.look));
    if (f >= 1) onEnd(true);
  };
}
