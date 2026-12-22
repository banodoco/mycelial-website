// chapters/equip/camera.js — EQUIP's camera leg (M4: chapters own their legs;
// the director composes them per route.js).
//
// THE BRIEF, in the owner's words: clicking Equip should carry the camera from
// the front-facing view AROUND the specimen to the back and the underside, and
// settle in a stable, composed, upward-looking view beneath the cap. Two things
// have to be legible from that rest — the STALK, and the GILLS the spores leave
// from — and it must never read as gimmick, vertigo, or a cramped box.
//
// One piece, exactly the shipped path:
//
//   arc      the Inspire -> Equip gesture, authored in GESTURE-LOCAL u
//            (0 = the Inspire rest, 1 = the Equip rest); the composer maps
//            global p over [restProgress('inspire') .. restProgress('equip')]
//            onto u. No roll, and azimuth / radius / height / fov / gaze all
//            evolve TOGETHER on one shared trapezoid, so every channel peaks
//            together and lands together (the law connect/camera.js restates:
//            one movement, not two). Since Part A (2026-12-21) that is
//            literally one clock — see the note on arc() below — where the
//            azimuth used to ride its own azEase breath and the gaze bowed
//            through a cap-flank PIN.
//
//   keys     the rest hold, in LEG-LOCAL t over the chapter's route span
//            (0.26..0.38 on the shipped route). Never authored in global p, so
//            re-timing or inserting chapters cannot invalidate it.
//
// THE DEPARTURE IS NOT HERE, and that is deliberate. Equip -> Connect is
// connect/camera.js's own `approach()` gesture, composed from THIS rest instead
// of the Inspire rest — see the `from` parameter there. That leg's shape,
// its PIN2 gaze bow and the pre-existence lead it is tuned against all belong
// to the chapter it arrives at; re-authoring a second copy of them here would
// have given Connect two owners for one movement.
import * as THREE from 'three';
import { trapEase } from '../../lib/ease.js';
import { INSPIRE } from '../inspire/camera.js';

const DEG = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// EQUIP rest — the underside pose.
//
// AZIMUTH 200, AND THE POSE IS THE POINT — NOT THE TURN COUNT. This is the
// underside rest: behind and below the specimen. Under Part A (2026-12-21) the
// way the camera gets here is no longer forced to be one rotational sense — a
// click resolves the shortest signed displacement between the two COMPOSITIONS
// (navigation-timing.js `shortestDeltaDeg`), so Inspire -> Equip turns +100.66
// deg and comes back -100.66, which is why a visit reads as there-and-back
// rather than as a lap that must be completed. The azimuth itself is unchanged:
// 200 is behind the specimen, the front the visitor booted on is out of frame,
// and the steep underside view this chapter is built around is intact. `hold:
// true` on the rest key still forces a zero tangent, so the camera comes to a
// full stop here rather than whipping through.
//
// WHY NOT FURTHER ROUND. Two ceilings, both measured on the built frame:
//   · Inspire's exit furniture closes on a windowed azimuth ramp — its master
//     carries a `far` term of 1 - smoothstep(150, 220) (inspire/index.js), so
//     the rim-link web and strand furniture are at 0.33 of full here and gone
//     by 220. Past that the specimen loses the filigree that makes the gill fan
//     read as structure rather than as a flat disc.
//   · The cap LEANS toward geometry azimuth 3.6 rad, i.e. camera az 244, where
//     the rim droops lowest (rimYoff's -0.16*lean term, anatomy.js). Standing
//     under the drooping side puts the near margin between the eye and the
//     gills; 200 keeps the near rim lifted enough to see under it while still
//     being behind the specimen.
//
// THE EYE IS BELOW THE RIM AND THAT — NOT THE AIM — IS WHAT BUYS "FROM BELOW".
// The lowest cap geometry sits at world y 2.47; the eye is at 0.85, more than
// one and a half units under it, and at r 2.4 it stands ON the rim's own
// footprint (rim radius ~2.35-2.6), so the fan is not a subject ahead of the
// camera but a ceiling over it. This is the same finding the phone Inspire
// close-up records in journey/portrait.js ("'from below' is bought by `rise` —
// the EYE below every release lip — not by the aim"), taken to where this
// chapter was always pointed.
//
// THE PITCH IS STEEP ON PURPOSE (R3, the owner's direction: "facing up at a
// really high angle, almost into the sky, but covered by the underside of it —
// an extreme angle, and a lot more elegant"). The look axis climbs 49.2 deg,
// against the 21.3 the previous rest held. That earlier shallow ceiling was
// borrowed from Connect — its ground network resolves on `forward.y`, the
// downward component of the look axis (connect/index.js resolveNow), and every
// degree of pitch here is route progress the Equip -> Connect leg spends
// unwinding before the network can draw. The borrowing is now repaid in
// measurement instead of shallowness: with this pose the resolve's first draw
// and full arrival were re-measured over the whole leg by the property sweep
// in tools/test-connect-motion.mjs — all eleven compositions — and both still
// land before the rest, with the monotone rise that sweep demands. The
// steeper start costs leg progress, not the guarantee.
//
// The pose itself, judged on rendered 1440x900 frames with copy and chips
// live (the survey walked r 3.4 -> 1.9, pitch 37 -> 60): at r 2.8 the frame is
// still a specimen seen from below; at r 1.9 / 60 deg the near lattice starts
// to abstract. r 2.4 with the aim at (0.45, 3.85, 0) is the seat between —
// the gill fan radiates corner to corner overhead like a lit ceiling, the far
// rim sweeps the lower right into open dark, and the stalk rises just right of
// centre from the frame's bottom edge to the throat, anchoring the headline's
// own corner. The 0.45 of aim-x is composition, not geometry: it seats the
// throat on the frame's right third and hands the copy block the calmer
// left field under the fan's fading edge.
//
// fov 56 rather than the Inspire rest's 40: at r 2.4 the widening is what
// keeps both the throat and a long run of the fan inside one frame without
// dollying back out from under the canopy. It is also on the way to Connect's
// 62, so the leg out of here keeps opening rather than turning around.
export const EQUIP = { az: 200 * DEG, r: 2.4, y: 0.85, target: V(0.45, 3.85, 0), fov: 56 };

/** The Inspire -> Equip gesture. `u` is gesture-local (0 = the Inspire rest,
 *  1 = the Equip rest); the composer maps global p over
 *  [restProgress('inspire') .. restProgress('equip')] onto u.
 *
 *  ONE CONTINUOUS MOVEMENT (Part A, 2026-12-21). This gesture used to run on
 *  TWO clocks — `azEase` for the azimuth (the trapezoid plus the windowed
 *  orbit-breath) and `trapEase` for everything else — with the gaze bowed
 *  through the cap-flank PIN waypoint. The storyboard read the result as two
 *  moves: "a broad sideways swing while the mushroom remains relatively
 *  distant ... then the cap suddenly fills the viewport and the camera dives
 *  underneath". The two clocks were the separation: the azimuth was already
 *  most of the way round while radius and height had barely started.
 *
 *  Now every channel — azimuth, radius, height, FOV and the gaze — rides ONE
 *  shared `trapEase(u, RAMP)`, and the gaze is a straight lerp between the two
 *  authored targets. At halfway the camera has completed half its descent AND
 *  half its radial approach, and the arrival is one gesture rather than an arc
 *  followed by a dive. `INSPIRE` is read live from its own module (imported
 *  above), so the arrival rest may be re-framed by its owner without this leg
 *  going stale.
 *
 *  The reverse runs the SAME samples played back-to-front, so the geometry is
 *  identical in both directions by construction, not by a second derivation. */
function arc(u, out) {
  const m = trapEase(u);
  const az = INSPIRE.az + (EQUIP.az - INSPIRE.az) * m;
  const r = INSPIRE.r + (EQUIP.r - INSPIRE.r) * m;
  const y = INSPIRE.y + (EQUIP.y - INSPIRE.y) * m;
  out.pos.set(Math.sin(az) * r, y, Math.cos(az) * r);
  out.target.lerpVectors(INSPIRE.target, EQUIP.target, m);
  out.fov = INSPIRE.fov + (EQUIP.fov - INSPIRE.fov) * m;
  return out;
}

export const CAMERA = {
  arc,
  keys: [
    // The rest key MUST equal EQUIP exactly, in every channel: the arc owns p
    // below the rest and connect/camera.js's approach owns p at and above it,
    // so any disagreement between the three parameterisations is a hard cut at
    // the seam. (Inspire's own file records what that costs when it is allowed
    // to drift — a half-finished pass left its key on a retired azimuth and
    // snapped 37 deg across one frame.) If you re-aim this rest, re-derive
    // pos = (sin az, y, cos az) * r here in the same edit.
    //
    // Nothing evaluates this key today — the director runs the analytic
    // gestures from the hero all the way to the Owned rest and only reaches the
    // keyed spline above it. It is declared for the same reason Inspire's is:
    // it is the arc's landing and the approach's departure, and a seam with no
    // written-down pose is a seam nobody can check.
    { t: 0.5, pos: V(-0.8208, 0.8500, -2.2553), tgt: V(0.45, 3.85, 0), fov: 56, hold: true, note: 'equip-rest' },
  ],
};
