// chapters/final/camera.js — FINAL's camera leg (M4: chapters own their
// legs; the director composes them per route.js).
//
// Keys are authored in LEG-LOCAL t over the chapter's route span (0.85..1.00
// on the shipped route; global p in comments) — never in global p, so
// re-timing or inserting chapters never invalidates them (merge doc §5).
import * as THREE from 'three';
import { rotVecY, FINAL_ROT_Y } from '../../lib/rot-y.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const CAMERA = {
  keys: [
    // --- the rise continues (from owned/camera.js's T4 keys) into the
    //     pullback. RE-AIMED 2026-08-07 pass 1 and RE-PATHED in pass 2, with
    //     the Owned post-rest keys — the 141-deg gaze reversal the two rests
    //     mandate finishes underground, so these two keys are a SETTLE, not a
    //     pan: yaw is already ~88% of the way home at p 0.878 and only eases
    //     the rest of the way in (peak 1064 deg/p across the whole leg,
    //     against 1334 originally shipped).
    //
    //     Pass 2 carries the Owned leg's lateral swing home. z rises to match
    //     the corridor (1.800 -> 2.850, 2.250 -> 2.780) and eases into the
    //     frozen 2.700 at the rest, and y at p 0.905 lifts 1.75 -> 1.85 so
    //     the climb stays strictly monotone through the settle. THE x VALUES
    //     ARE BIT-EXACT (-10.200, -12.300) and so are both hold keys: the
    //     reveal front is pullOf(camera.position.x) and the rise mask is
    //     riseOf(the same), so the whole reveal schedule is held by holding
    //     x, and the ring/field are built from the 'final-rest' key below,
    //     which does not move. Gaze is pass 1's, carried: yaw and pitch at
    //     both keys are unchanged to 0.1 deg. See 17-final-field.md. ---
    { t: 0.18666666666666681, pos: V(-10.200, 1.05, 2.850), tgt: V(-3.976, 0.912, -2.013), fov: 50 },   // p 0.878, pitch -1.0 yaw +128
    { t: 0.3666666666666669,  pos: V(-12.300, 1.85, 2.780), tgt: V(-3.329, 1.058, -1.791), fov: 47.2 }, // p 0.905, pitch -4.5 yaw +117
    // --- FINAL rest: oblique cutaway recession from OUTSIDE the ring's west
    //     arc, gaze cutting across the ring chord. Shallow ~8.8 deg
    //     down-pitch puts the soil-line across the frame on a diagonal:
    //     fairy ring and spore sky above it, the colony in section below,
    //     the hero organism ~12.6 deg right of centre at 14.8 units — in
    //     family with the mature members, never the centre of the
    //     composition. The near arc passes behind the camera (members
    //     cleared > 3 units off the path, Spike B's clearance rule). Tilt is
    //     PITCH ONLY, never roll.
    //
    //     t 0.5 -> 0.8 (2026-08-09, Hannah's "charging up" — 18-one-species
    //     §14): the rest POSE is bit-identical, it just lands at p 0.97
    //     instead of 0.925 (route.js stops [0.8], the same edit). The
    //     approach x -12.3 -> -14.72 now takes 0.065 of p where it took
    //     0.020, which is the road the arrival ladder spends. ONLY this
    //     key's t moved: the two travel keys above hold their p AND their
    //     poses, so the p 0.878 key's tangent (which reads the p 0.905 key,
    //     not this one) is unchanged, the seam segment from Owned is
    //     bit-identical below p 0.878, and owned/leg.js's clearance sampling
    //     (p <= 0.872) cannot see this edit. The p 0.905 key's own tangent
    //     DOES read this key's p — that softens the approach curve between
    //     0.878 and 0.905 slightly, which is mid-travel and belongs to this
    //     re-pace. ---
    { t: 0.8,  pos: V(-14.72, 2.73, 2.700),  tgt: V(-3.06, 0.83, -1.94), fov: 45.5, hold: true, note: 'final-rest' },   // p 0.970
    // --- THE LEG ENDS HERE. There used to be a second hold key at t = 1.0
    //     ('final-recede', pos -17.73/3.95/3.260, tgt -5.44/2.08/-0.97, fov
    //     44) that kept pulling the camera back across the whole second half
    //     of the chapter — radius 14.97 -> 18.03 and y +1.22 over ~1,575 px
    //     of scroll. It was the FOOTER's framing key: the "Site Information"
    //     band rose over the composition through p 0.955..1 and the recede
    //     backed the field off to make room for it (17-final-field.md,
    //     2026-08-03 residual: "the near-right field bodies sit a touch hot
    //     behind the footer"). The footer was deleted in the navigation redux
    //     (26ca8d3, 25-navigation-redux.md §2) and the recede was not — so a
    //     stale, more zoomed-out framing of the epilogue stayed reachable at
    //     the very bottom of the ride, with nothing in it to frame.
    //
    //     With the key gone, keyedPose() clamps to the last key, so every
    //     p past the rest renders the Final rest EXACTLY: the epilogue rest is the
    //     resting composition, and the end-hold is a true hold of it. That is
    //     what the redux already declared ("the epilogue now simply holds its
    //     composition there") — this file was the last place it wasn't true.
    //
    //     What remains past the rest is therefore intentional and small: the
    //     fog finishes its settle (constants.js FOG_RAMP, keyed off
    //     restProgress so it moved with the rest — done by rest + 0.03) over
    //     a camera that no longer moves, and then the route holds to its
    //     full stop at TERMINAL_P. Both the rest and p = 1 are snap-commit
    //     anchors and render the same composition, so a scroll into the
    //     tail resolves to the resting composition whichever way it goes.
    //
    //     (Historical, from the recede's deletion: nothing before the then-
    //     rest moved, and the `final` golden of that era was byte-identical.
    //     The rest has since moved to p 0.97 — see the rest key's comment —
    //     and its golden was re-shot with provenance in the same commit.)
    //     Still held by holding the pose: uPull/uPullRaw are functions of
    //     camera.x, so the reveal schedule does not run past the resting
    //     frame.
  ],
};

/* ========================================================================
   ?arc=c — THE FIVE STATIONS AS ONE <360 deg CIRCLE, AND THE RIM FLYBY
   ========================================================================
   THE FAULT THIS CURES. Connect's rest (connect/camera.js) is turned by
   CONNECT_ROT_Y so the row reads as one sweep. Purpose cannot be turned the
   same way by its camera alone: its rest is authored at -79.606 deg and the
   Final field — the fairy ring, the root canopy, the horizon trees, the
   spore sky, the soil cutaway — is BAKED against that exact pose, so turning
   the camera on its own would aim the epilogue's composition at empty
   ground. Under ?arc=a the ride therefore still takes the long way round
   between Connect and Purpose (nearly a full turn: the authored +260 deg
   wrap), and that gap is the one seam the circle does not close.

   Under ?arc=c the whole chapter turns instead: FINAL_ROT_Y is applied to
   `group` (index.js) so every child — including the baked payload — rotates
   rigidly about Y, and the camera keys turn with it by the same angle. The
   eye then arrives at Connect 305.0, steps back -105.0 to Equip's own
   +200.0, and sweeps +145.0 clockwise onto Purpose at +90.0: one authored
   rim flyby with the ground turning under it, no re-bake of static/geom.

   DERIVED FROM THE REST, NEVER PASTED. The final-rest key is
   (-14.72, 2.73, 2.700) looking at (-3.06, 0.83, -1.94); its own azimuth is
   atan2(-14.72, 2.700) = -79.606 deg and the arc aims it at +90.0, so the
   rotation is the difference, +169.606 deg. ?arc=a and ?arc=orig both read
   EXACTLY 0, which is the whole safety property below.

   TWO PROPERTIES, AND THEY ARE WHY THE TURN IS SAFE.
     · LOCAL_REST_KEY is a DEEP COPY taken BEFORE the turn. Every local-space
       builder in this chapter (ring.js, canopy-levels.js, sky.js, index.js's
       REST_FOCUS) composes against the UNTURNED seat, because the geometry it
       is placing sits inside `group` and will be turned by the same angle as
       the camera; a builder that read the turned CAMERA.keys would
       double-rotate its own placement. LOCAL_REST_KEY === REST_KEY as VALUES
       at FINAL_ROT_Y = 0 (the copy is exact), so ?arc=a and ?arc=orig are
       byte-for-byte the shipped build.
     · The reveal driver and the pointer read WORLD space and must be carried
       into the chapter's local frame before use (world.js's pullOf / riseOf
       callers in index.js, interact.js's raycast): a world x read as if
       local is off by the whole turn, i.e. a reveal that lights the wrong
       part of the field. See the localCamX / localY wrappers at those sites.

   ZERO RE-BAKE. static/geom/*.bin is untouched: the turn is a live
   Object3D.rotation.y on the runtime group, exactly as Connect's own trial
   rotation already is. */
const REST_KEY = CAMERA.keys.find(k => k.note === 'final-rest');
/** The final-rest seat in the chapter's OWN LOCAL, UNTURNED frame. */
export const LOCAL_REST_KEY = {
  pos: REST_KEY.pos.clone(),
  tgt: REST_KEY.tgt.clone(),
  fov: REST_KEY.fov,
};
/* FINAL_ROT_Y is IMPORTED, not derived here (see journey/lib/rot-y.js): it is
   the one home for the arc yaw, so the three-free readers — journey/manifesto/
   pose.js and journey/portrait.js — can share the exact value this camera
   applies without reaching through a module that imports three.js. */
export { FINAL_ROT_Y };
/* TURN EVERY KEY — not just the rest — so the whole leg is one rigid motion
   of the same composition, and the interpolation between keys can never
   cross from a turned pose into an unturned one. Skipped entirely at 0, so
   ?arc=a / ?arc=orig hold the authored Vector3 objects themselves. */
if (FINAL_ROT_Y !== 0) for (const k of CAMERA.keys) {
  rotVecY(k.pos, FINAL_ROT_Y);
  rotVecY(k.tgt, FINAL_ROT_Y);
}
