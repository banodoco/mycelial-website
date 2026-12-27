import { createLogoMorph } from './ui/logo-morph.js';
// journey-v6 entry point — W3-A GREY-BOX PROTOTYPE.
//
// Boots after the hero's entry choreography (see the bootstrap in index.html)
// and turns the settled hero into the full five-chapter journey: ONE camera,
// ONE organism, ONE continuous reversible path (adr-d3-world-layout.md).
//
// Ownership rule that keeps the hero safe: the director does not touch the
// camera until progress leaves zero. At p = 0 the page IS the hero - same
// pose, same fog, same OrbitControls state, same DOM. The journey nav, copy
// blocks and hotspots are all at opacity 0 there.
//
//   scroll model      scroll.js    virtual, per-chapter allocations
//   progress + routes state.js
//   camera path       director.js  Spike A orbit + keyed path
//   streaming seams   seams.js     T1..T4, hysteresis + dwell
//   optics            lens.js      unified grade, full journey (W5)
//   DOM               ui.js        nav, copy, cards, hotspot proxies
//   geometry          chapters/*.js

import * as THREE from 'three';
import { createJourneyState } from './state.js';
import { createScrollModel } from './scroll.js';
import { createDirector, poseAt } from './director.js';
import { createRoutePace, ROUTE_PACE_N } from './route-pace.js';
import { createSeams } from './seams.js';
import { createLens } from './lens.js';
import { createUI } from './ui.js';
import { createRail } from './rail.js';
import { startCardWarming } from './cards/index.js';
import {
  CHAPTERS, CHAPTER_IDS, chapterAt, restProgress, startOf, HERO_REST_P,
} from './route.js';
import { HERO_INTRO_MS, DEEP_LINK_DETAIL_DELAY_MS } from './constants.js';
import { STEADY, P as P_FLAG, POSE as POSE_FLAG, CAPTURE, ASPECT, NOWARM, WARM_PROFILE } from '../flags.js';
import { reportPageError } from '../page-error.js';
import { innerSize, visibleSize } from '../visible-viewport.js';
import { startChapterEntry, snapChapterPlacements } from './chapter-entry.js';
import { registerChapterInteractions } from './chapter-interactions.js';
import { RUNTIME_CHAPTER_IDS } from './structure.js';
import { createChapterRegistry } from './chapter-registry.js';
import { createFailureGuard } from './failure-guard.js';
import { blendEase, blendEaseRate, blendPhase, blendPhaseRate } from './camera-blend.js';
import { arcLength, arcLerp, azTurn } from './camera-path.js';
import { controlWrapDirection, normaliseNode } from './navigation.js';
import {
  isBookendWrap, navigationDurationSeconds, navigationSeconds, ordinaryDeltaRad, shortestDeltaDeg,
} from './navigation-timing.js';
import { applyChapterFrame } from './frame-application.js';
import { inputPortOf } from './claim.js';
import { createTransitionController } from './transition/controller.js';
import { createHeroFieldGate } from './hero-field.js';
import { createFramePublisher } from './frame/publication.js';
import { createManifestoBranch, DEPART_SECONDS as MANIFESTO_DEPART_SECONDS } from './manifesto/branch.js';

import { compileForFrame, prepareGpuWarmup } from './boot/hero-gpu.js';
import { navCopyDeparture, ticketClock } from './ui/bands.js';

const journeyRegistry = createChapterRegistry();
export function prepareChapter(sceneApi, budgetMs, takeBusts) { return journeyRegistry.prepare(sceneApi, budgetMs, takeBusts); }
/* J04e / A02's D-A02-4. The page builds the rail with its OWN intro-handoff
   callback and hands it to boot(); `journey/ui.js` then re-points the rail's
   `navigate` at the journey and nothing ever puts it back, so after a journey
   disposal a page-owned rail would still be calling into a disposed journey.
   `journey/rail.js` has a setter and no getter, so the callback the page
   supplied is recorded HERE, at the one site that knows it, and boot()
   registers the restore. Keyed on the rail object and weak, so a rail the
   page drops is not retained by this map. */
const railPageNav = new WeakMap();
export function prepareRail(onNav) {
  const rail = createRail({ onNav, ready: false });
  railPageNav.set(rail, onNav);
  return rail;
}
const smooth01 = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/* TWO DISTANCES FROM THE HERO'S POSE, AND THEY ARE NOT THE SAME QUANTITY.
 *
 * Both used to be absolute p-literals — `p > 0.0008` down in applyFrame, and
 * `p - 0.006` in heroPresence — which made them look like two spellings of
 * one threshold sitting near each other. They are not. What they share is the
 * ANCHOR, and only the anchor is derived: HERO_REST_P is the frozen hero pose
 * the route declares (journey/route.js), so moving the hero's rest, or giving
 * it a chapter to sit behind, carries both of these with it. This is the same
 * shape journey/seams.js has used since M4 — `startOf('connect') + 0.06`, the
 * anchor from the route and the offset authored against the camera path.
 *
 * HERO_OWNED_P IS A BOUNDARY. It decides who drives the camera: below it the
 * scene is the hero's own frozen composition, above it the director owns it.
 * 0.0008 is a dead-zone hair, sibling to scroll.js's SNAP_DEAD_P — the wheel
 * delta that bought the stuck-hero defect crossed it twenty-eight times over.
 * It is read ONCE per frame and both of applyFrame's former comparisons now
 * read that one value; see the block there.
 *
 * HERO_PRESENCE_* ARE AN ENVELOPE. They are the hero furniture fading out as
 * the camera leaves, and they are composition, not a switch: the lead says
 * when the fade opens, the fade width says how it falls. The width is left
 * exactly as authored and deliberately NOT anchored on anything — it is a
 * distance, not a place, and the three flash bugs the furniture channel was
 * shaped against were fought at that curve. Only the START moves with the
 * hero.
 *
 * A NOTE ON SIDEDNESS, because the derivation makes the assumption visible
 * for the first time. Both are one-sided (`p >`, and a fade that only opens
 * upward), which is complete only while the hero's rest is the route's floor
 * — true today, since HERO_REST_P is 0. A hero placed mid-route would want
 * both to read the DISTANCE from the pose, in either direction. That is a
 * behaviour change, so it is not made here; it is written down here so the
 * next reader inherits the assumption instead of rediscovering it. */
const HERO_OWNERSHIP_EPS   = 0.0008;  // p — dead zone off the pose before the director takes over
const HERO_PRESENCE_LEAD   = 0.006;   // p — how far past the pose the furniture starts to go
const HERO_PRESENCE_FADE   = 0.05;    // p — and how far it takes to go completely (authored)
const HERO_OWNED_P         = HERO_REST_P + HERO_OWNERSHIP_EPS;
const HERO_PRESENCE_START  = HERO_REST_P + HERO_PRESENCE_LEAD;

/** The lens focal source for this frame — the ONE chapter whose leg the
 *  camera is on, asked for its own focal point (C05 slice D/E, design.md
 *  §5.3).
 *
 *  This replaced four legs written out by name, each naming a different
 *  member; they are quoted in full in
 *  docs/code-health/evidence/2026-08-21-elegance-run-01/e01/relocated/journey-journey.md
 *
 *  WHAT IS THE SAME, exactly. The handoff thresholds are ROUTE DATA and stay
 *  here: shortly (+0.02) after each chapter's range begins, `startOf(...)`
 *  (shipped values 0.40 / 0.62 / 0.87). RUNTIME_CHAPTER_IDS is
 *  ['inspire','connect','owned','final'] (structure.js), which is exactly the
 *  order the four branches ran in, and the loop `break`s on the first leg it
 *  does not skip — so at most one chapter is asked, as before. An unarmed
 *  chapter yields null on its own leg, as before.
 *
 *  WHAT MOVED INTO THE CHAPTERS: which point each one offers. Inspire's
 *  `activeWorld()`, connect's `nodeWorld('ados')` and final's `focusWorld()`
 *  are now `focus.world()` on each chapter's own descriptor, bound to the same
 *  hoisted bodies. Owned declares `focus: null` and is not asked at all — it
 *  has been returning null for the whole Owned leg since the ownership pods
 *  were retired ('pod-shared' is content-only and is not among portraits'
 *  node ids, so worldOf() never found it), so the lens keeps receiving
 *  setFocusHint(null) there. The dead string is gone; the behaviour is not.
 *
 *  MODULE SCOPE, AND A PURE FUNCTION OF ITS ARGUMENTS PLUS `startOf` AND
 *  `RUNTIME_CHAPTER_IDS`, deliberately. journey.js cannot be imported under
 *  plain node (`three` resolves through the page's import map), so
 *  tools/test-chapter-contract.mjs's I3(b) reconstitutes THIS body from these
 *  bytes and runs it. A reference copy of this loop used to live in that suite
 *  instead; it is deleted. Keep the free names to those two. */
function pickChapterFocus(chapters, frameP) {
  let focus = null;
  for (let i = 0; i < RUNTIME_CHAPTER_IDS.length; i++) {
    const id = RUNTIME_CHAPTER_IDS[i];
    const next = RUNTIME_CHAPTER_IDS[i + 1];
    if (next && frameP >= startOf(next) + 0.02) continue;
    const ch = chapters[id];
    if (ch.armed && ch.focus) focus = ch.focus.world();
    break;
  }
  return focus;
}

/* ================================================================
   The nav jump's interpolation frame (see directJumpTo)
   ================================================================
   The organism stands ON the world Y axis — measured from the live scene:
   the stipe occupies x = z = 0, y 0..3.9, radius <= 0.69 (anatomy.js
   stemRadius), and the cap sits at y 2.43..4.37 out to r ~ 2.6 (anatomy.js
   rimRad / capUnderPt). So "around the mushroom" is nothing more exotic than
   cylindrical coordinates about that axis, and a camera move authored in
   them is geometry-safe by construction rather than by correction. */
/** a -> b at ease e, interpolated AROUND the axis: azimuth the short way,
 *  horizontal radius and height lerped independently. Two properties fall
 *  straight out and are the whole reason for the form — the path's radius is
 *  never below min(|a|, |b|) horizontally, and its height never leaves
 *  [a.y, b.y]. A move between two poses that both clear the organism
 *  therefore clears it the entire way, with no corrective arc to add.
 *
 *  `az1` overrides the swept azimuth (the loop's wrap sweeps the long way
 *  round); `bow` and `rise` add a symmetric sin(PI e) swell to the radius and
 *  the height. Both swells are driven by the SAME ease the position is on, so
 *  their velocity is zero at both ends — the 2026-08-04 "weird little jump"
 *  was a lift running on linear f under a position running on smootherstep,
 *  and that shape is unreachable here. A positive `bow` only ever moves the
 *  path further from the axis, so the clearance guarantee above survives it. */
/** Length of that path — what a jump's duration is measured against. The
 *  swept arc is taken at the mean radius, which is exact for a pure orbit and
 *  within a few percent of the true spiral otherwise. */
/* The wrap path's three authored numbers (see directJumpTo's WAY HOME block).
   `let`, and reachable through window.journey.wrapTuning, only so the path can
   be swept and re-rendered without a reload — the shipped values are these. */
let WRAP_BOW = 3.2;      // world units of extra radius at mid-lap: r peaks
                         // 16.6 against 15.0 at the Final rest and 11.5 at the
                         // hero. 6.0 was tried and rejected — at r 19.3 the
                         // organism is a speck on an empty field and the move
                         // reads as backing away from the subject, not
                         // circling it.
let WRAP_RISE = 1.9;     // world units of extra height at mid-lap: y peaks 4.4,
                         // just over the cap top (4.37), so the lap gains
                         // elevation while the cap stays silhouetted against
                         // the dark. 3.6 was tried and rejected — at y 6.1 the
                         // horizon leaves frame and the shot becomes a plan
                         // view of the ground network.
let WRAP_EXTRA_S = 2.8;  // seconds added on top of the ordinary duration law,
                         // giving the wrap its 4.00 s base. NOT a licence to
                         // be slow — the ceremonial lap is ~96 units against
                         // 15.6 for the longest ordinary jump, so this runs it
                         // at 24 units/s against that jump's 13: one tempo
                         // family over a much longer path. At the shipped cap
                         // it would have been 1.20 s, i.e. 80 units/s — 6x
                         // every other transition on the site.
/* The wrap's DELIVERED-to-BASE ratio. The base above is 4.00 s at the shipped
   ~96 units; the lap the page actually plays is 5.33 s (measured, 1280x800 and
   640x400 — see journey-v6-plan and the wrap-beat model in
   tools/test-rest-composition.mjs). The difference was the retired
   'mission|final' speed row (0.75): the multiplier divided the base, so 4.00 s
   became 5.33 s. Part A (2026-12-21) deleted the whole multiplier table, so the
   division is authored here as the one declared ratio — 4/3, the exact
   reciprocal of 0.75, so the delivered seconds are IDENTICAL to the shipped
   lap and the ceremony's wall-clock, bow, rise and furniture clocks do not
   move at all. */
const WRAP_DELIVERED_DIVISOR = 4 / 3;
/* THE INTERRUPT'S MOMENTUM, priced in directJumpTo's block of that name.
   The two decays are one family, f * (1 - f)^k: a CONTINUATION spends the
   inherited rate long-tailed over the leg's first half, a REVERSAL spends it
   short-tailed and is done braking inside the first eighth. Both clamps are
   measured, not taste — and the base curve is now the front-weighted cubic
   (camera-blend.js), whose lower, earlier rate peak leaves less headroom than
   the old quintic: at k = 3 the composite ease stops being monotone above
   slope ~5.18, past which the camera would sail through its own rest and come
   back — so a continuation is capped below it. A reversal must run a little
   way against its new sense to reverse at all; its clamp is the one that
   keeps that backswing a few degrees on the widest arc this grammar forces
   (Inspire <-> Owned, 317 deg) and proportionally less on every shorter one. */
const CONTINUE_EASE_K = 3;
const REVERSAL_EASE_K = 8;
const CONTINUE_SLOPE_MAX = 5;
const REVERSAL_SLOPE_MIN = -0.55;

let WRAP_TURN = 0;       // 0 = the law's sense (each wrap continues its own
                         // seam travel — the WAY HOME block below). +/-1
                         // forces a rotational sense instead — how candidate
                         // paths were judged against each other, and how the
                         // seam can be re-judged without a reload. A forced
                         // sense whose step already sweeps long keeps its
                         // single lap, so +/-1 reproduces the retired
                         // +/-293.1deg forms for comparison.
/* THE DIRECTIONAL WINDING RULE (restored 2026-12-21). Part A made every
   ordinary jump take the geometry's SHORTEST signed displacement, and the
   ride lost the one sweep the nav row is read by: walking the row left to
   right, the camera came back round anticlockwise on every pair whose short
   arc runs backwards (Equip -> Connect -132.33, Purpose -> Equip +127.95 —
   the whole second half of the row). Ordinary jumps now take their sense
   from RAIL ORDER again — forward winds clockwise, backward anticlockwise —
   and `windDeltaRad` (navigation-timing.js) is the one place that arithmetic
   lives: it takes the forward gap modulo a whole turn for a clockwise move
   and the backward gap for an anticlockwise one, so the camera always
   travels the nominated way round even when that is the long one, and
   collapses a zero-turn gap to exactly 0 rather than to a free lap.
     Two moves do NOT read it, and each says so where it acts: the BOOKEND
   WRAP keeps its authored ceremonial lap (the WAY HOME block — the seam's
   own sense, untouched), and a ROUTE-FAITHFUL first leg rides the authored
   Mission <-> Inspire scroll gesture, which is a route coordinate rather
   than an arc. Leg-specific SHAPING — the wrap's bow/rise, the flyby's
   skim, pacing seconds — stays with its leg below. */

/* The mushroom cap, the subject the Equip -> Connect climb carries across the
   screen (camera-path.js anchorGaze). */
const EQUIP_CONNECT_ANCHOR = Object.freeze({ x: 0, y: 3.3, z: 0 });

/* The Connect -> Final flyby's authored numbers (see directJumpTo's FLYBY
   block). `let`, and reachable through window.journey.flybyTuning, only so the
   path can be swept and re-rendered without a reload — the shipped values are
   these. Geometry they answer to, measured live at 1440x900: the hero cap ends
   at r 2.65 with its swept-side rim riding y 2.4..3.15, and no other solid
   geometry on the sweep stands past r 2.65 above y 3.0 (Final's own town crests
   y 2.92 further out). */
let FLYBY_DEPTH = 6.6;    // world units of radius pulled IN at the lobe's
                          // peak. One sin(pi*e) lobe against the lerped base
                          // radius gives a single closest pass — r bottoms at
                          // ~5.0, ~2.4 clear of the rim (r 2.65) — with radial
                          // motion spread across the WHOLE move, so the
                          // velocity is banked off the specimen from the first
                          // frame (the plane read, the R3 follow-up). The
                          // first cut held r 4.0 on a flat plateau and the
                          // owner read the shouldered dive as "zooming in,
                          // almost hitting it, and then turning".
let FLYBY_LIFT = 1.0;     // world units of height added at the lobe's peak:
                          // the pass crests y ~3.5 over the rim band
                          // (2.4..3.15), under the cap top (4.37), and sets
                          // back down into Purpose's own 2.73.
/* The arc the skim's authored size was fitted to, and the floor a shorter
   leg keeps. FLYBY_DEPTH/LIFT above were measured on the ~213 deg Connect ->
   Purpose sweep the leg was authored for; a leg that sweeps less carries a
   proportionally smaller lobe (see THE SKIM IS PRICED BY THE ARC IT GETS at
   the flyby block). 3.7 rad = 212.0 deg, the shipped sweep's own magnitude,
   so the shipped leg takes an untouched 1.0 share; the floor keeps a short
   hop's turn banked rather than flat. */
const FLYBY_FULL_ARC = 3.7;       // rad — the sweep the authored pass was fitted to
const FLYBY_MIN_SHARE = 0.22;     // a short leg keeps this fraction of the lobe
let FLYBY_GAZE_Y = 3.1;   // gaze height at the pass's middle: the cap itself,
                          // on the axis — a near-level look across the rim,
                          // not the ground-level rest targets, whose lerp
                          // passes almost beneath the camera at closest
                          // approach and would pitch the view ~67deg down.
let FLYBY_EXTRA_S = 0.18; // BASE seconds added on top of the rubric, BEFORE
                          // its ceiling. Arc C made this leg a genuine
                          // symmetric rim flight (Connect <-> Purpose, both
                          // directions), so the extra is now the room the
                          // banked pass needs on top of the travel price
                          // rather than a stand-in for a slow length law. At
                          // 0.18 the ordinary ceiling (NAV.maxSeconds 3.10 s)
                          // still binds on every direct flight, and the wrap's
                          // own 4.00/5.33 s ceremony is priced separately
                          // (navigationDurationSeconds) and untouched.

/* THE TWO REVERSE LEGS GET THEIR OWN SLIGHTLY-SLOWER BEAT (2026-12-21).
   Owner direction: the ride home reads a shade more unhurried than the ride
   out on two specific legs, so each reverse leg carries a small authored
   extra seconds on top of the unified rubric — the same "authored rather than
   priced" door the flyby already uses (FLYBY_EXTRA_S), kept here as one
   named table instead of two inline literals. FORWARD stays exactly as the
   rubric prices it, so the outbound ride is untouched.

     · Inspire -> Intro (inspire -> mission): the reverse of the first leg.
       The rubric prices it at ~2.41 s; +0.14 s brings it to ~2.55 s while
       Mission -> Inspire stays brisk at ~2.20-2.30 s.

   Applied BEFORE NAV.maxSeconds, exactly as flybyExtra is, so the ceiling is
   still a real ceiling on every ordinary direct flight. It does NOT bind on
   Inspire -> Intro (2.55 s). (Purpose -> Connect used to take this door too;
   it has moved to DRAMATIC_LEG below, where the whole leg is re-timed rather
   than nudged by a beat.) */
const REVERSE_EXTRA_S = Object.freeze({
  'inspire>mission': 0.14,   // Inspire -> Intro, ~2.41 -> ~2.55 s
});

/* ================================================================
   THE DRAMATIC LEGS (2026-12-21)
   ================================================================
   Selected flights have their own timing beyond the ordinary tempo band, and
   each is authored ENTIRELY here — its extra seconds AND its own ceiling,
   because NAV.maxSeconds is the ordinary band's ceiling and these legs are
   deliberately outside it (the same "authored rather than priced" door the
   bookend wrap takes, stated in the two numbers the call site can read).

     · CONNECT <-> PURPOSE (connect <-> final), ~50% longer each way, but
       the pair is now ASYMMETRIC: the read-out leg (Connect -> Purpose) is
       the grown ceremonial beat and the ride home (Purpose -> Connect) is a
       shade brisker. The rubric prices the read-out leg at ~2.71 s (its
       145 deg sweep: the azimuth term 1.50 + 145/120) and the ride home at
       the same ~2.71 s. The owner wants the transition to breathe: ~4.20 s
       on the read-out and ~3.75 s on the ride home. (The read-out leg still
       carries its flyby allowance on top of that; the ride home does not —
       see the flyby block for why the return is the plain arc, not the
       mirrored pass.) Extra seconds are applied ON TOP of the rubric — the
       ride-home beat REVERSE_EXTRA_S used to add is folded into the reverse
       entry below, so each leg's number here is its whole authored addition
       — and the ceiling moves with the leg so the ordinary 3.10 s ceiling
       can never clamp this pair back down.
     · PURPOSE <-> INSPIRE (final <-> inspire), ~3.12 s each way. Only 9.34
       deg apart, so the rubric is floored by NAV.minSeconds (1.80 s) and the
       arrival read as a snap — the Purpose mushroom field folded down too
       fast. The extra seconds give the fold-out its own unhurried beat, and
       DRAMATIC_ARC below adds the graceful float the same ask names.
     · PURPOSE -> EQUIP (final -> equip), ~12% longer, one way only. The
       rubric prices this 250 deg counterclockwise sweep at ~3.58 s and the
       ordinary ceiling holds it at 3.10 s; the owner wants ~4.00 s, so the
       ceiling has to move with the leg for exactly the same reason it does
       on Connect <-> Purpose. Only the REVERSE (Purpose -> Equip) is
       re-timed — Equip -> Purpose keeps the ~3.10 s the family gives it.

   FORWARD AND REVERSE ARE BOTH AUTHORED HERE, so a pair reads as one
   mirrored move; an OVERTAKEN leg (a mid-flight change of mind) is not an
   ordinary click and takes none of this — it keeps the rubric's own price,
   exactly as it keeps the shortest displacement. */
const DRAMATIC_LEG = Object.freeze({
  // From Owned the rubric gives ~1.82 s to Mission and ~1.80 s to Connect.
  // Give the climb time to clear the soil without slowing any other exit.
  'owned>mission': { extraSeconds: 1.30, maxSeconds: 3.30 },
  'owned>connect': { extraSeconds: 1.00, maxSeconds: 2.80 },
  'equip>connect': { extraSeconds: 0.65, maxSeconds: 3.50 },
  'connect>final': { extraSeconds: 1.37, maxSeconds: 4.25 },   // -> ~4.20 s
  // The ride-home beat REVERSE_EXTRA_S used to carry here (0.84) is folded
  // into this number. THE RIDE HOME IS NOW A SHADE BRISKER THAN THE READ-OUT
  // (2026-12-21, owner: "make Purpose -> Connect slightly faster"): the
  // authored addition drops 1.49 -> 1.04, so ~2.71 + 1.04 -> ~3.75 s, while
  // Connect -> Purpose keeps its ~4.20 s. The two legs are deliberately no
  // longer mirror prices — the read-out is the unhurried ceremonial beat and
  // the return reads one step quicker.
  // The flyby allowance is GONE from this leg (flybyLeg is `connect -> final`
  // only now, see the flyby block), so the RUBRIC dropped too: the plain
  // 145 deg arc prices at ~2.71 s (turn 1.50 + 145/120) rather than the
  // sampled skim's ~2.87 s. Ceiling 4.40 -> 4.10 so the leg is still priced
  // by its own rubric and never clamped by the ordinary 3.10 s band.
  'final>connect': { extraSeconds: 0.54, maxSeconds: 4.10 },
  'final>inspire': { extraSeconds: 1.32, maxSeconds: 3.20 },   // 1.80 + 1.32 -> ~3.12 s
  'inspire>final': { extraSeconds: 1.32, maxSeconds: 3.20 },   // the same move mirrored
  'final>equip': { extraSeconds: 0.42, maxSeconds: 4.05 },     // 3.583 + 0.42 -> ~4.00 s
});

/* The graceful arc the SAME ask gives Purpose <-> Inspire: a subtle
   vertical/radial breathing swell (the wrap's own bow/rise family, at a
   fraction of its size) so the mushroom field folds out and the overhead
   view settles instead of snapping between two compositions 9.34 deg apart.
   Positive bow pushes the path FURTHER from the axis and positive rise lifts
   it, so neither can clip the cap: the path's radius never falls below
   min(10.35, 14.97) = 10.35 (the cap rim is 2.65) and its height never falls
   below the lower rest (2.73). Both swells are sin(PI*e) on the position's
   own ease (arcLerp), so they start and end at zero velocity and every
   settled frame is byte-identical to the un-swung path. */
const DRAMATIC_ARC = Object.freeze({
  'final>inspire': { bow: 2.0, rise: 1.5 },
  'inspire>final': { bow: 2.0, rise: 1.5 },
});

/* EQUIP_CONNECT_EXTRA_S IS RETIRED (Part A, 2026-12-21). It existed to slow a
   FORCED +227.67deg long-way orbit back down to a readable tempo — a penalty
   bolted onto the length law to pay for a route nobody had asked for. The
   route itself is gone: `shortestDeltaDeg` below sends Equip -> Connect the
   132.33deg it always should have travelled, and the unified rubric prices
   that path directly at ~2.54 s. Taxing a leg that no longer takes the long
   way would be slowing a journey nobody is on. */

/* ONE JOURNEY EVER. main.js boots once; a second boot returns the handle the
   first one published rather than building a second generation. */
let booted = false;

/* THE CHAPTERS BUILD ONE PER SLICE (2026-08-16 — Hannah: "still a little
   stagger once it's fully loaded"). boot() used to construct all four
   chapters in its own single task: measured as a 0.35 s frame freeze warm
   (1.6 s with cold GPU shader caches) landing ~10 s in, right as the settled
   hero was breathing — the visible stagger. prepareChapter() lets the loader
   spread geometry construction across painted slices on the unhurried
   path; an early input deliberately flushes it only after main.js has painted
   the short departure handoff. boot() picks up whatever was prebuilt.
   Ordering note: chapter constructors
   register animators, and the frame-order contract is spine first — the
   loader (main.js) parks a placeholder 'journey' animator before anything
   else registers, and boot's real registration replaces it IN PLACE
   (organism.js addAnimator's documented semantics), so prebuilt chapters
   still run after the spine. A caller that skips prepareChapter entirely
   (flush paths, direct boot) gets the old synchronous build inside boot(). */
export function boot(opts = {}) {
  if (booted) return window.journey;

  const sceneApi = window.sceneApi;
  /* THE LATCH IS TAKEN BEFORE THE sceneApi GUARD. A boot with no scene handle
     therefore still latches the module for good: it returns null, no handle
     escapes, and the next boot returns `window.journey` without logging a
     second time. That is today's behaviour on that path and it is preserved
     deliberately rather than tidied. */
  booted = true;

  if (!sceneApi) {
    console.error('[journey-v6] no hero scene handle — journey not started');
    return null;
  }
  const deferActivation = opts.deferActivation === true;
  let activated = false;
  let startupFailed = false;


  /* ================================================================
     State, scroll, camera
     ================================================================ */
  const journey = createJourneyState({
    onNavigate: (r) => handleRoute(r),
  });

  /* ================================================================
     THE SPINE'S ANIMATOR IS REGISTERED FIRST, ON PURPOSE
     ================================================================
     Animators run in insertion order (organism.js keeps them in a Map), and
     every chapter registers one of its own the moment it is constructed —
     'journey-final', 'journey-connect', 'journey-owned', 'spike-plumes'.
     Registering the spine here, BEFORE createLens and before `chapters`,
     makes it the first thing to run each frame, which is what lets it be the
     only writer of the camera: by the time any chapter animator (or the
     lens's focus projection) reads `camera.position`, the pose it reads is
     the pose that frame will actually present.

     Before 2026-08-09 the spine went last. On the first frame of a nav jump
     that meant every chapter animator read the DESTINATION pose placeAt had
     just written, computed its reveal against it, and was then overwritten by
     the spine's camera blend — so the frame that rendered composited a
     fully-arrived chapter with a not-yet-arrived camera. See the frame-order
     block above applyFrame for the whole mechanism and the measurements.

     spineFrame is a hoisted function declaration; nothing in it runs until
     the first rAF, long after boot() has finished defining what it closes
     over. */
  /* REPLACES main.js's parked placeholder IN ITS ORIGINAL Map SLOT
     (organism/animation.js's documented semantics), which is what keeps the
     spine ahead of every chapter animator in frame order. */
  sceneApi.addAnimator('journey', (t, dt) => spineFrame(t, dt));

  // ?steady=1 kills the documentary handheld layer (QA: pose sampling at
  // arbitrary p must be reproducible frame-to-frame). (parsed once, in
  // ../flags.js — THE flag registry)
  const director = createDirector(sceneApi, { steady: STEADY });
  const lens = createLens(sceneApi);
  lens.update(0);   // the unified grade covers the full journey; amount stays 1

  // [g] — raw (post-bloom hero baseline) vs finished, everywhere. Same key
  // as the approved spike; the raw reference at p=0 IS the hero's own look.
  // Guarded like every raw-listener key seam (M5): a modified chord is a
  // browser shortcut (Cmd+G = find next), and a key typed into a text-entry
  // control is content — neither may toggle the grade.
  globalThis.addEventListener('keydown', (e) => {
    if (e.key !== 'g' && e.key !== 'G') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    lens.setEnabled(!lens.enabled);
  });

  // One chapter per idle slice (prepareChapter below) when the loader had
  // time; anything not prebuilt lands here synchronously, so boot's contract
  // — chapters exist when it returns — is unchanged on every path.
  const chapters = journeyRegistry.build(sceneApi);

  /* THE GROUND HAND-OFF'S ONE RECONCILIATION (Arc C, 2026-12-21).
     Connect holds its own dim of the hero's ambient ground network through a
     departing flight to Purpose, and only Purpose can release it: the frame
     Final's floor dim actually reaches full ownership is the frame Connect
     may hand the floor over. Both sides are optional members (chapters without
     a held claim or without a floor dim simply do not implement them), so the
     call is a no-op on every other pairing — and it is deliberately NOT
     driven by `setBlending(false)`: Purpose's reveal can legitimately continue
     after the camera lands, and clearing on the blend edge would relight the
     web behind a camera that has not finished arriving. */
  function reconcileGroundHandoff() {
    const connect = chapters.connect, final = chapters.final;
    if (!connect || typeof connect.releasePurposeGroundHold !== 'function') return;
    const reach = final && typeof final.groundDimReach === 'number' ? final.groundDimReach : 0;
    if (reach >= 0.999) connect.releasePurposeGroundHold();
  }

  const seams = createSeams({
    camera: sceneApi.camera,
    chapters,
    missionAz: director.heroPose.az,
  });

  let detailNode = null;      // currently open node id, or null
  let detailTimer = null;
  function cancelPendingDetail() {
    if (detailTimer !== null) clearTimeout(detailTimer);
    detailTimer = null;
  }
  let ui = null;
  let manifestoBranch = null;

  function cueNavigation(kind) {
    // The hint is an answer to a blocked gesture at REST. During a camera
    // flight the moving navigator already explains the active transport, and
    // a second wave laid over it reads as a competing navigation animation.
    // An Explore press is a button, though, and always answers.
    if (kind !== 'explore' && transition.cameraStateDisagree) return false;
    const fired = !!(ui && ui.rail && ui.rail.cueNavigation
      && ui.rail.cueNavigation(kind));
    if (fired && ui.announce) {
      ui.announce('Use the navigation buttons to move between sections.');
    }
    return fired;
  }

  // The scroll model reports nothing per-EVENT any more. It used to push the
  // raw surface position straight into journeyState on every wheel delta,
  // which only worked because state.js smoothed it afterwards; now that the
  // controller owns the displayed position, the per-frame read below is the
  // one and only path from scroll to state.
  // The governor runs before the scroll animator. A delivered manual
  // delta can be waiting even when the previous frame had zero velocity.
  let scrollInputPending = false;
  const scroll = createScrollModel({
    // Production is click-only. The scroll model remains the deterministic
    // progress/placement engine used by direct chapter flights and QA, but
    // wheel, vertical touch and scroll keys stop at the transport boundary.
    onScrollAttempt: cueNavigation,
    /* A LOST-AND-RESTORED CONTEXT IS A HIDDEN TAB AS FAR AS TRAVEL IS
       CONCERNED. main.js gates the composer for the whole of a WebGL context
       loss, so the visitor watches a frozen picture for as long as it lasts.
       The journey animator keeps running behind it — which is what keeps dt
       honest, and also why nothing downstream would otherwise notice the gap
       at all: the stall bank sees ordinary frames throughout. So the latch is
       taken on the visitor's experience, not on a measured overrun, exactly
       as the return-to-visible latch is. A fling that was travelling when the
       picture stopped does not resume when it comes back. */
    subscribeBlindGap: (latch) => sceneApi.setRenderResumeHook(latch),
    // GB-3.6: an open detail consumes the first scroll intent; travel resumes
    // once the frame is clear.
    onIntent: () => {
      if (!detailNode) {
        scrollInputPending = true;
        return true;
      }
      closeDetail();
      return false;
    },
    /* THE LOOP CLOSES HERE. The model recognises "past the last rest" and
       "before the first" as wrapping and hands the direction over; the wrap
       itself is the ordinary nav jump, to the chapter on the other side of the
       seam, with its path authored (directJumpTo's WAY HOME block). Because it
       IS that jump, everything the jump already owns comes free: the state
       snaps to the destination this tick, so `chapterAt(p)` — and therefore the
       rail — moves once, directly, with no intermediate chapter to flicker
       through; the destination copy is keyed off the arrival (d1ecc23); the
       destination chapter is suppressed for the blend (a8d4518); and the URL is
       not written (239d6c7). */
    onWrap: (dir) => {
      /* A WRAP ASKED FOR AGAINST A WRAP STILL IN FLIGHT is the same ask the
         steering block answers (applyFrame): follow the scroll. It can only
         be the OPPOSING direction — the lap's own destination anchor is the
         only place the position gate passes while the lap flies — and it
         reaches here rather than the steering block only when a whole
         reversal STREAM lands inside one frame (a synthetic burst, or input
         faster than the steering's once-per-frame look), because the model's
         wrap fires from inside scroll.update(), one line before the steering
         runs. Navigating would be the harsh path with the stuck-hero bug on
         top: directJumpTo -> setOwned(true) captures `hero` from
         a camera the first lap still has mid-flight. Steering the live lap
         instead is exactly what the visitor meant, and the wrap block that
         called us raises the wall itself, so the gesture is retired the same
         way either branch. */
      const flying = transition.blend;
      if (flying && flying.wrapDir && dir === -flying.wrapDir) {
        transition.steerWrapBlend(dir);
        return;
      }
      navigateTo(dir > 0 ? 'mission' : 'final', dir);
    },
  });
  scroll.attach();
  scroll.enabled = false;

  /* ================================================================
     DOM
     ================================================================ */
  /** A prepared rail is live before the journey is activated. Keep its click
   *  on the page's intro-handoff path during that window: main.js owns the
   *  organism clock skew, buffered intent and activation boundary. Wiring the
   *  adopted rail straight to navigateTo() made its callback diverge from both
   *  wheel/touch and the hero CTA as soon as createUI called setOnNav(). */
  function handleNavIntent(id) {
    if (startupFailed) return;
    if (!activated && typeof opts.onEntry === 'function') {
      cancelPendingDetail();
      opts.onEntry(id);
      return;
    }
    navigateFromControl(id);
  }

  /* HAND THE RAIL ITS INTENT SINK — the one thing it could not be given at
     construction, because it is mounted ~11 s earlier, before this module's
     `state` existed (journey/rail.js's INTENT block; main.js -> prepareRail).
     A hover or a focus on a chapter mark now promotes that chapter in the
     rest warm queue. It goes through the same call chain `setOnNav` already
     uses — createUI adopts the prepared rail and re-points both callbacks at
     this journey — so the page-built rail and the journey-owned rail are one
     object in every entry path. A caller that builds no rail is unaffected:
     journey/ui.js only calls it when there is a prepared rail to call it on. */
  ui = createUI({
    rail: opts.rail || null,
    onIntent: (id) => state.promoteWarm(id),
    onNav: handleNavIntent,
    onReaderDepth: (id, distance, departing) => chapters[id]?.setReaderDepth?.(distance, departing),
    onOpen: (nodeId, trigger) => openDetail(nodeId, trigger),
    onClose: () => { cancelPendingDetail(); closeDetail(); },
    isDetailOpen: () => !!detailNode,
    // The chips pin DOM to world points, so they measure through the scene's
    // jitter-free lens rather than the raw one the renderer is mid-way through
    // perturbing (organism.js, STEADY PROJECTION).
    project: sceneApi.steadyProject,
    /* C05 slice D. ui.js used to reach the chapter modules through
       `window.journey.chapters` — a global this file publishes inside
       activate(), i.e. AFTER registration, which is why the label-policy pass
       was written as a frame retry. The value has existed since
       the registry build() above; passing it is the whole of §6. ui.js reads only
       DECLARED CAPABILITIES off it (`selection`, `visibility`), never a
       chapter's own fields. The global stays published and still holds these
       same objects — tools/fieldpace.js and tools/revealgates.js read it. */
    chapters,
  });


  // hotspot proxies, one per named node (GB-4.1)
  // registration order = importance (ArtCompute -> Arca -> 2RP, per Plate II)
  // and still drives the tab order. WHEN each chip stands up moved to the
  // chapter's landing cascade (2026-08-16, the Connect precedent): nodeReveal
  // ties each label to its own lip ember, so the three arrive one at a time
  // in SCREEN order (Arca left, 2RP centre, ArtCompute right) as the embers
  // ignite — chapters/inspire/index.js 5c. The gate bound below is ui's eased
  // copy value, so ember + label land timed with the intro.
  const NODE_CHAPTER = registerChapterInteractions(ui, chapters);
  for (const ch of Object.values(chapters)) {
    if (typeof ch?.setCastListener === 'function') {
      ch.setCastListener((ids) => ui.refreshLabels(ch.id, ids));
    }
  }
  /* ================================================================
     THE HERO FURNITURE — ONE AUTHORITY
     ================================================================
     The callouts follow copy visibility, including the gate that keeps
     them out of the hit tree during camera jumps. The light is continuous
     across the whole camera move. During a jump the destination is already
     selected and the route coordinate can be nearly stationary, so neither
     is a clock for the light. Scroll, wraps and direct placements retain
     their own presence and arrival rules. */
  const heroLightLayers = ['.scrim', '.spill'].map(s => document.querySelector(s)).filter(Boolean);
  let heroLight = 1;
  const calloutsEl = document.querySelector('.callouts');

  /* THE TWO TRAVEL TERMS ARE THE TRANSITION CONTROLLER'S (J01). The arrival
     gate and the departure fade are transition state — armed by a jump, run
     on the blend's own clock, reversed by a steered lap — so they live in
     journey/transition/controller.js with the rest of it, and the note that
     bought the departure term (the up-wrap scrim flash, 2026-08-16) moved
     with them. What stays here is the PAINTER: the elements, and its own
     memo of what it last put up. */
  const logoMorph = createLogoMorph(document.querySelector('.logo'));
  let heroShown = 1;      // last painted value — the exit fades from what is actually up
  let heroInert = null;

  const heroPresence = (p) => 1 - smooth01((p - HERO_PRESENCE_START) / HERO_PRESENCE_FADE);

  // Ordinary departures publish one scalar for both DOM copy and hero
  // callouts. Route progress reaches the old fade threshold much earlier
  // than the presented camera flight, which made desktop text and spores
  // vanish on separate clocks. Scroll and ceremonial wraps retain their
  // authored position/lap envelopes.
  const ordinaryDepartureOpacity = (controller) => {
    const flight = controller.railFlight;
    if (!flight || !(flight.targetP > flight.fromP)
        || Math.abs(flight.fromP - HERO_REST_P) > 0.001) return null;
    // the same seconds the section copy leaves on (ui/bands.js)
    const clock = ticketClock(flight);
    if (clock) return navCopyDeparture(clock.t, clock.dur);
    const phase = clamp01(Number(flight.phase) || 0);
    return 1 - smooth01((phase - 0.025) / 0.525);
  };

  const heroField = createHeroFieldGate(sceneApi);
  /** Paint the callouts and gate the opening field on the same frame. */
  function paintHeroFurniture(a) {
    const fadeChanged = heroInert === null || a !== heroShown;
    heroShown = a;
    heroField.set(a);
    // .spill also owns the full-width shadow below the navigation.
    // The camera phase is already eased. Capture the starting light once
    // per flight so reversing direction continues from the painted frame.
    const flight = transition.railFlight;
    const prevLight = heroLight;
    heroLight = flight?.lightFrom == null ? a
      : flight.lightFrom + (heroPresence(flight.targetP) - flight.lightFrom) * flight.phase;
    if (heroInert === null || heroLight !== prevLight) {
      for (const layer of heroLightLayers) layer.style.opacity = heroLight;
    }

    if (calloutsEl) {
      // Retire hover and keyboard access together when callouts leave.
      const inert = a < 0.05 || transition.heroExiting;
      if (fadeChanged) calloutsEl.style.opacity = a;
      if (heroInert !== inert) {
        calloutsEl.style.pointerEvents = inert ? 'none' : '';
        heroInert = inert;
      }
      const live = !inert;
      if (calloutsEl.inert === live) calloutsEl.inert = !live;
    }
  }

  // Error isolation for the spine's own subsystem calls (M5). The organism's
  // frame loop already isolates whole animators, but everything below runs
  // INSIDE the one 'journey' animator — an exception in a single chapter's
  // drive() would otherwise disable scroll, nav and copy along with it.
  // guarded() latches per name, but not on the first throw (R3): it keeps
  // calling a subsystem through occasional failures, resets on success, and
  // only disables it — every later call skipped, rest of the frame runs —
  // after a few consecutive throws in a row. See journey/failure-guard.js.
  // (Constructed here rather than beside applyFrame: the transition
  // controller below is its first consumer.)
  const guarded = createFailureGuard();

  /* ================================================================
     THE TRANSITION — ONE OWNER (J01)
     ================================================================
     Every piece of state a transition holds — the camera blend, the wrap's
     lap and its rail ticket, an ordinary click's rail flight, the
     navigation-only chapter entry clock, the state/camera disagreement flag,
     and the hero furniture's two travel terms — is inside this object. This
     file reads it and sequences it; it no longer keeps a copy.

     `input` is the model's DECISION PORT, not the model (boundaries.md §A.6
     E-A2). The controller is handed `inputPortOf(scroll)` — a two-member
     frozen surface — so there is no `scroll` identifier in its scope to
     reach `sinceInput`, `answeredAt`, `gesturePeak` or any other diagnostic
     getter through. The cancellation question it used to assemble out of two
     of those getters and a bare 50 is now one call to claimNow(), which
     answers with a discriminated `null | {dir}`.

     `placeAt` and `paintHero` are late-bound on purpose: both are this
     file's, and both are what the controller must call back into when a
     rewound lap lands or a jump arms the furniture. */
  const transition = createTransitionController({
    input: inputPortOf(scroll),
    sceneApi, director, lens, ui, chapters, guarded, chapterAt,
    placeAt: (p) => placeAt(p),
    paintHero: (a) => paintHeroFurniture(a),
    heroShownNow: () => heroShown,
    heroPresenceNow: () => heroPresence(journey.progress),
  });

  /* THE FRAME PUBLICATION (J02). One immutable value per frame, taken where
     the camera is finished, so that "the camera is complete before anything
     reads it" stops being a property of statement order alone and becomes a
     value a reader holds. See journey/frame/publication.js for what it
     carries and, more importantly, for what it must never carry.

     The capability is installed on the scene handle rather than exported,
     because that is how a chapter reaches it: chapters are built with
     sceneApi and nothing else. It is JOURNEY-SCOPED on purpose — the handle
     gains `frame` only when a journey boots, and the accessor answers null
     until the first publication, so a page-lifetime reader (the annotation
     rail, the organism's trackers, the lens's focus projection) can neither
     find it before the journey exists nor be quietly rewritten to depend on
     it. Those three run on pages that have no journey at all. */
  const framePublisher = createFramePublisher(sceneApi);
  /* A journey-scoped accessor written onto a page-lifetime handle. Installed
     exactly once — tools/test-frame-publication.mjs's `C4` is the pin. */
  sceneApi.frame = framePublisher.frame;

  // Prepare the small related-specimen extension during readiness. Clones
  // share the hero's geometry and materials, so activation allocates no field.
  manifestoBranch = createManifestoBranch(sceneApi, {
    scroll, field: Object.values(chapters).find(chapter => typeof chapter.setManifesto === 'function'),
    anchorPose: () => restPoseOf('final'),
    // Return (button or Escape) is a navigation to Manifesto's parent
    onReturn: () => navigateFromControl('final'),
    onNavigate: navigateFromControl,
  });


  // Explore CTA hands off into the journey (GB-1.1): one restrained flow
  // toward the cap, then the orbit. No reset, no reload.
  const cta = document.querySelector('.ui .cta');
  if (cta) cta.addEventListener('click', (e) => {
    e.preventDefault();
    handleNavIntent('inspire');
  });

  /* ================================================================
     Routes (adr-d6-routes.md)
     ================================================================ */
  function navigateTo(chapterId, wrap = 0) {
    // A cue that began just before the click must not keep waving through the
    // flight. The rail owns its animation class/timer and retires both here.
    if (ui && ui.rail && ui.rail.stopNavigationCue) ui.rail.stopNavigationCue();
    closeDetail();
    directJumpTo(chapterId, wrap);
  }

  /** The two bookend buttons meet across the journey's hidden seam. Reuse the
   * old scroll-loop camera path only for Intro <-> Outro; its hero furniture
   * timing is endpoint-authored, so near-end pairs must remain direct. Read
   * the logical chapter before directJumpTo() snaps state to its destination. */
  /* ================================================================
     MANIFESTO IS A PLACE IN THE NAVIGATION (2026-10-04 — Hannah: "it feels
     like manifesto isn't properly integrated into the navigation system...
     clean up all the seams")
     ================================================================
     It lives one level below Purpose, beside Ownership, and every way in or
     out of it is now the same kind of move the rest of the site makes:

       * IN. From Purpose's rest the camera simply lifts; from anywhere else
         the journey is placed on Purpose first (an ordinary flight ticket, so
         the row travels there and Purpose's world arrives on its own eased
         states) while the Manifesto's camera eases off the pose it was
         holding. Either way the row's dot travels down Purpose's right-hand
         branch to Manifesto on the opening beat, the mirror of Ownership's.
       * OUT. A Return lands back on Purpose. Any other destination — a row
         item, Ownership, the menu, the logo — is ONE descent straight onto
         that section's rest: the journey's state moves there at the press,
         exactly as a direct jump's does, so the section being left retires
         and the destination arrives WHILE the camera sinks (they used to
         change on touchdown — the "weird mushrooms" left standing around the
         hero), and the row's dot, the copy, the grade and the fog all ride
         the descent's own eased phase as they ride a camera blend's.

     The Manifesto's branch keeps the camera throughout (its pose is authored,
     not a blend); this file supplies only the tickets and the clock. */
  let manifestoPassage = null;   // { kind: 'open'|'leave', target?, ticket, look0?, look1?, look?, flight }

  function railManifesto(open, ticket = null) {
    if (ui && ui.rail && ui.rail.setManifesto) ui.rail.setManifesto(open, ticket);
  }
  function restPoseOf(chapterId) {
    const p = restProgress(chapterId);
    const pose = poseAt(p, { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 38 },
      director.heroPose, ASPECT ?? sceneApi.camera.aspect, visibleSize().width);
    const fog = director.fogAt(p);
    return { position: pose.pos, target: pose.target, fov: pose.fov, roll: pose.roll || 0,
      fogNear: fog.near, fogFar: fog.far };
  }
  function endManifestoPassage() {
    const passage = manifestoPassage;
    manifestoPassage = null;
    if (!passage) return;
    if (passage.flight) transition.endCamBlend(true);
    else guarded('lens', () => lens.setLookOverride(null));
  }
  /** One frame of the passage, after the branch has posed the camera and
   *  before anything reads the tickets (the rail, the copy, the hero). */
  function stepManifestoPassage(dt) {
    const passage = manifestoPassage;
    if (!passage) return;
    passage.ticket.elapsed = (passage.ticket.elapsed || 0) + dt;
    const phase = passage.kind === 'open'
      ? manifestoBranch.openPhase : manifestoBranch.returnPhase;
    passage.ticket.phase = phase;
    // Connect's strands and hub glows dissolve in flight time on the way in,
    // and open on the approach clock on the way out. Follow the branch clock
    // through pauses, preparation and slow frames as the rail does.
    passage.ticket.linear = passage.kind === 'open'
      ? manifestoBranch.openLinear : manifestoBranch.returnLinear;
    if (passage.look) {
      for (const k in passage.look) {
        passage.look[k] = passage.look0[k] + (passage.look1[k] - passage.look0[k]) * phase;
      }
      guarded('lens', () => lens.setLookOverride(passage.look));
    }
    if (passage.kind === 'open' && phase >= 1) {
      endManifestoPassage();
      railManifesto(true, null);
    }
  }
  /** Begin a passage that moves the journey's STATE to `chapterId` while the
   *  branch keeps the camera: the half of directJumpTo that is not the blend. */
  function placeForPassage(chapterId, kind, dstX, seconds) {
    const targetP = restProgress(chapterId);
    const flying = transition.railFlight;
    const fromP = flying ? flightProgress(flying) : journey.progress;
    const look0 = { ...lens.look };
    transition.abandonForJump();
    transition.clearHeroTerms(chapterId !== 'mission');
    // the same capture hygiene directJumpTo keeps before placing
    if (!director.owned) guarded('director', () => director.applyHeroPose());
    const ticket = { fromP, targetP, phase: 0, lightFrom: heroLight,
      // The long descent should reveal home throughout its approach, not
      // reserve all its words for an ordinary flight's final 1.3 seconds.
      manifestoHeroReturn: kind === 'leave' && chapterId === 'mission' };
    transition.beginFlight({
      railWrap: null,
      railFlight: ticket,
      chapterEntry: startChapterEntry(chapterId, chapters[chapterId], guarded),
    });
    placeAt(targetP, { snap: false, present: true });
    const look1 = lens.lookOf(targetP);
    transition.setBlending(true, dstX, seconds, chapterId, false);
    manifestoPassage = { kind, ticket, look0, look1, look: { ...look1 }, flight: true };
  }

  function enterManifesto() {
    if (manifestoBranch.active) return;   // already there: the current page
    if (ui && ui.rail && ui.rail.stopNavigationCue) ui.rail.stopNavigationCue();
    closeDetail();
    if (typeof opts.onNavigate === 'function') opts.onNavigate('manifesto');
    const settledOnPurpose = !transition.blend && !transition.railFlight && !transition.railWrap
      && Math.abs(journey.progress - restProgress('final')) < 1e-4;
    if (settledOnPurpose) {
      const ticket = { fromP: journey.progress, targetP: journey.progress, phase: 0 };
      manifestoPassage = { kind: 'open', ticket, flight: false };
      railManifesto(true, ticket);
      manifestoBranch.begin();
      return;
    }
    // From another section (or mid-flight): Purpose is placed now and its
    // world arrives under the lift; the camera departs from where it is.
    // The presented frame is banked first: placeAt lets the director write
    // Purpose's pose, and the departure must start from what was on screen.
    const cam = sceneApi.camera, fog = sceneApi.scene.fog;
    const departFrom = {
      fromP: journey.progress,
      position: cam.position.clone(), target: sceneApi.controls.target.clone(), fov: cam.fov, roll: cam.userData.journeyRoll || 0,
      fogNear: fog ? fog.near : undefined, fogFar: fog ? fog.far : undefined,
    };
    const anchor = restPoseOf('final');
    railManifesto(true, null);
    placeForPassage('final', 'open', anchor.position.x, MANIFESTO_DEPART_SECONDS);
    manifestoBranch.begin({ anchor, departFrom });
  }

  function leaveManifesto(chapterId) {
    if (ui && ui.rail && ui.rail.stopNavigationCue) ui.rail.stopNavigationCue();
    const toPurpose = chapterId === 'final';
    const descending = manifestoBranch.returning;
    // the same destination pressed again belongs to the descent on screen
    if (descending && manifestoPassage && manifestoPassage.target === chapterId) return;
    // An opening still under way is completed (its world has arrived); a
    // descent being bent is overtaken, as a jump overtakes a jump — its
    // tickets are replaced below, never landed mid-fall.
    if (manifestoPassage && !descending) endManifestoPassage();
    if (typeof opts.onNavigate === 'function') opts.onNavigate(chapterId);
    const landed = () => {
      endManifestoPassage();
      railManifesto(false, null);
    };
    const settled = Math.abs(journey.progress - restProgress(chapterId)) < 1e-4
      && !transition.railFlight;
    if (settled && !descending) {
      // The plain Return: the journey is already on Purpose; only the row's
      // dot travels, on the descent's clock.
      const ticket = { fromP: journey.progress, targetP: journey.progress, phase: 0 };
      manifestoPassage = { kind: 'leave', target: chapterId, ticket, flight: false };
      railManifesto(false, ticket);
      manifestoBranch.returnTo(landed);
      return;
    }
    /* Anywhere else — or a change of mind mid-descent (which bends the fall
       toward the new destination; it never lands first and flies on). */
    const land = { ...restPoseOf(chapterId), chapterId };
    railManifesto(false, null);
    if (!descending) {
      const seconds = manifestoBranch.secondsTo(land);
      placeForPassage(chapterId, 'leave', land.position.x, seconds);
      manifestoPassage.ticket.dur = seconds;
      manifestoBranch.returnTo(landed, { land });
    } else {
      manifestoBranch.retarget(landed, { land, home: toPurpose });
      const seconds = manifestoBranch.returnSeconds;
      placeForPassage(chapterId, 'leave', land.position.x, seconds);
      manifestoPassage.ticket.dur = seconds;
    }
    manifestoPassage.target = chapterId;
  }

  function navigateFromControl(chapterId) {
    if (startupFailed) return;
    cancelPendingDetail();
    if (chapterId === 'manifesto') {
      if (manifestoBranch) enterManifesto();
      return;
    }
    if (manifestoBranch && manifestoBranch.active) {
      leaveManifesto(chapterId);
      return;
    }
    if (typeof opts.onNavigate === 'function') opts.onNavigate(chapterId);
    /* A second bookend click belongs to the lap already on screen. Ask the
       transition that owns that lap to steer its own ticket; reconstructing
       its endpoints here from global journey.progress let an interrupted
       control path miss the live ticket and fall through to directJumpTo(),
       which installed a fresh opposite wrap at phase zero. That is the
       455px -> 356px rail snap (and the hero opacity drop) seen on reversal. */
    if (transition.steerWrapTo(restProgress(chapterId))) {
      if (ui && ui.rail && ui.rail.stopNavigationCue) ui.rail.stopNavigationCue();
      closeDetail();
      return;
    }
    const fromId = chapterAt(journey.progress).id;
    navigateTo(chapterId, controlWrapDirection(fromId, chapterId));
  }

  /* Nav = a DIRECT jump (ride-through #2, Hannah): clicking a chapter must not
     run the camera through every section in between. Journey state snaps to
     the destination immediately (seams, copy, route, scroll surface all land
     there this tick — so a cancelling scroll hands control back exactly where
     the state is, satisfying GB-3.5 trivially), while the CAMERA takes ONE
     short, direct move from where it was onto the destination pose.

     "Direct" used to mean a straight-line lerp of the POSITION with a
     sin(PI * f) vertical lift bowed over it, so the chord would not shave
     through the body. Hannah, 2026-08-04: "it first does a weird little jump
     — the camera should just transition directly." Two separate faults, both
     measured on the live page before this change:

       * the lift ran on LINEAR f while the position ran on smootherstep, so
         its vertical velocity was full at f = 0 and the horizontal velocity
         was zero. The move opened with a pure upward kick. Mission -> Owned
         climbed 0.48 world units ABOVE its own highest endpoint inside the
         first 180 ms, having travelled 0.001 of the way horizontally, then
         came back down. Same discontinuity, mirrored, on landing.
       * the blend moved the position and left the ORIENTATION the director
         had just written for the destination pose. Frame one of every jump
         therefore snapped the framing to the destination's stare while the
         camera still stood at the start: measured 48.5 deg of instant whip on
         Mission -> Connect, unwound over the following second.

     Both are gone. The move is interpolated in the organism's own cylindrical
     frame (arcLerp above) — azimuth the short way round the stipe axis, with
     radius and height carried independently — so it curves AROUND the body
     instead of bowing OVER it, and needs no lift to stay clear: the shipped
     chord could not make that promise (Inspire -> Final passed r = 2.20
     against a 2.18 rim radius, i.e. INSIDE the cap, which is exactly the
     shave the lift existed to cover). Height is now a plain monotone lerp, so
     there is no vertical excursion at all. Target and fov travel on the same
     ease and the camera is re-aimed from where it actually is, so what
     transitions is one continuous POSE rather than a position sliding under a
     fixed stare. Timing is untouched — the same smootherstep and the same
     duration law, now measured along the path actually travelled instead of
     along a chord the camera no longer follows. */
  /* The blend, the two rail tickets, the chapter-entry clock and the
     state/camera disagreement flag were eleven `let`s here. They are the
     transition controller's now (J01); the notes that describe each one
     moved with it. What remains on this side is the frame's own readback and
     the rail's interpolation of a flight ticket. */
  let presentedP = journey.progress; // QA/readback: camera-authoritative route coordinate
  const flightProgress = (flight) => flight.fromP
    + (flight.targetP - flight.fromP) * flight.phase;
  /* THE ROUTE-FAITHFUL FLIGHT IS PACED BY ITS OWN PATH (2026-08-24 — Hannah:
     "Navigating into the Inspire section from the hero moves WAY too quickly
     for some reason").

     The reason, measured: the first-leg flight presented its route coordinate
     UNIFORMLY in p under the blend's ease, but the leg's camera path is
     extremely non-uniform in p — INSPIRE_CAM.arrival holds the hero pose
     exactly through ARRIVAL_DEAD (p 0..0.045, 17% of the leg buys 0.0 world
     units of path) and its trapezoid concentrates the rest. So of the move's
     1.20 s, the first 0.38 s rendered a parked camera, and the whole 24.0-unit
     path — the longest of ANY ordinary jump — was ridden in the remaining
     ~0.7 s: peak 56.6 u/s and 269 deg/s of gaze, 0 -> 47 u/s inside 120 ms,
     against a sibling family of 15.0-45.6 u/s, 77-217 deg/s, and no jump
     opening faster than 147 u/s^2 over any 100 ms (all measured at 1440x900,
     60 fps virtual clock). 56.6 is within 1% of the 57 u/s the WRAP_EXTRA_S
     note above rules un-shippable — "4x every other transition on the site".
     Mirrored on the way home: the camera brakes 47 -> 0 in 120 ms and then
     sits parked for the blend's last 0.35 s before the hero copy breathes in.

     The cure keeps every pose ON the authored route (the point of the
     route-faithful presentation) and re-times only WHEN each p is presented:
     the blend's eased clock now advances along a per-segment METRIC sampled
     from the leg itself at arm time — poseAt is pure, which is what makes the
     sample valid — so equal fractions of eased time buy equal fractions of
     path, and the C2 envelope's zero-velocity promise holds for the move the
     eye actually sees. Re-measured: peak 38.6 u/s / 180 deg/s, opening
     176 u/s^2, motion from 0.18 s — inside the family on every axis.

     Return flights retain a small pace floor so the hero callouts have time
     to return across the route's stationary end. Departures no longer need
     that floor: ordinaryDepartureOpacity already fades the callouts on the
     flight's clock. Charging time for a stationary stretch here made Inspire
     wait before moving even though the flight had started immediately. */
  const samplePace = createRoutePace(poseAt);
  function buildRoutePace(fromP, toP, deadline = null) {
    const hero = deadline && fromP < toP ? director.departureHeroPose : director.heroPose;
    return samplePace(fromP, toP, hero,
      ASPECT ?? sceneApi.camera.aspect, visibleSize().width, deadline);
  }
  function warmFirstLeg(from, to, deadline) {
    // Sampling is resumable. Even on a browser without requestIdleCallback
    // it can use a small part of an already granted starvation budget.
    if (deadline.timeRemaining() < 2) return true;
    return buildRoutePace(restProgress(from), restProgress(to), deadline) === undefined;
  }
  /* Length of a skim-shaped flyby path — the same "priced by the path
     actually travelled" rule as buildRoutePace, sampled the same way,
     because arcLength's mean-radius estimate is taken on the generic arc
     and the pass's lobe spends most of the sweep well inside it. */
  const _skimPrev = new THREE.Vector3(), _skimCur = new THREE.Vector3();
  function skimPathLength(a, b, az1, k) {
    let len = 0;
    for (let i = 0; i <= ROUTE_PACE_N; i++) {
      const e = i / ROUTE_PACE_N;
      arcLerp(a, b, e, _skimCur, az1, 0, 0);
      const lobe = Math.sin(Math.PI * e);
      const az = Math.atan2(_skimCur.x, _skimCur.z);
      const r = Math.hypot(_skimCur.x, _skimCur.z) - k.depth * lobe;
      _skimCur.set(Math.sin(az) * r,
        _skimCur.y + k.lift * lobe, Math.cos(az) * r);
      if (i) len += _skimCur.distanceTo(_skimPrev);
      _skimPrev.copy(_skimCur);
    }
    return len;
  }
  /* The azimuth rate the overtaken flight was PAINTING at the instant it was
     overtaken, in rad/s — read from its own clock and its own ease, never
     differenced off two rendered frames, which would make the value depend on
     wherever the frame rate happened to land the interrupt. A route-faithful
     blend rides the authored route rather than a cylindrical arc and has no
     arc rate to hand on, so it reports none, which is the shipped behaviour.
     A blend whose az1 is null (a settle) declares no span either; its span is
     recovered from how far it has actually swept, which its own ease divides
     out — sound because a null az1 is the shortest way, never past a half
     turn, so the swept-so-far delta cannot have wrapped. */
  function paintedAzRate(blend, camPos) {
    if (!blend || blend.routeFaithful || !(blend.dur > 0)) return 0;
    const f = Math.min(blend.t / blend.dur, 1);
    const k = blend.easeK || CONTINUE_EASE_K;
    const rate = blend.easeSlope ? blendEaseRate(f, blend.easeSlope, k) : blendPhaseRate(blend, f);
    if (!Number.isFinite(rate) || rate === 0) return 0;
    const ease = blend.easeSlope ? blendEase(f, blend.easeSlope, k) : blendPhase(blend, f);
    const span = Number.isFinite(blend.az1) ? blend.az1
      : ease > 1e-3 ? azTurn(blend.pos0, camPos, 0) / ease : 0;
    return span * rate * (blend.play || 1) / blend.dur;
  }
  function directJumpTo(chapterId, wrap = 0) {
    const targetP = restProgress(chapterId);
    if (Math.abs(targetP - journey.progress) < 1e-4) return;
    // The rest this move DEPARTS — read before placeAt moves the state. Only
    // the wrap spends it: a rewound lap lands back on this rest
    // (steerWrapBlend / landWrapHome below).
    const fromP = journey.progress;
    const fromChapterId = chapterAt(fromP).id;
    // A click may overtake another click. Journey state is already at that
    // older flight's destination, while the rail is visibly between rests;
    // start the replacement from the visible coordinate so interruption and
    // reversal cannot produce a second jump.
    const flying = transition.railFlight;
    const overtaken = transition.blend;
    const wasRouteFaithful = !!(overtaken && overtaken.routeFaithful);
    /* A route-faithful blend's camera is at its PRESENTED coordinate, which
       is metric-paced (buildRoutePace) and therefore no longer equal to the
       rail ticket's linear phase mid-flight. A replacement that continues on
       the route must depart from where the camera actually is — starting from
       the linear coordinate would teleport it by the pacing difference. */
    const railFromP = wasRouteFaithful && Number.isFinite(overtaken.presentedP)
      ? overtaken.presentedP
      : flying ? flightProgress(flying) : fromP;
    const inspireP = restProgress('inspire');
    const at = (a, b) => Math.abs(a - b) < 1e-4;
    const onFirstLeg = railFromP >= -1e-4 && railFromP <= inspireP + 1e-4;
    /* The adjacent Mission <-> Inspire move is not a jump in the authored
       ride: it is precisely the first scroll leg. Keep an interrupted return
       on that same leg too, but never claim a generic/non-adjacent camera as
       route-faithful merely because its synthetic rail coordinate happens to
       cross this interval. */
    const routeFaithful = !wrap && onFirstLeg
      && (at(targetP, 0) || at(targetP, inspireP))
      // With no blend, the live camera is director(p); with a first-leg blend,
      // it is director(presentedP). A generic jump may cross the same numeric
      // interval but its live pose is not on the route, so never switch it.
      && (!overtaken || wasRouteFaithful);
    const liveCamera = sceneApi.camera, ctl = sceneApi.controls;
    const fog = sceneApi.scene.fog;
    const pos0 = liveCamera.position.clone(), tgt0 = ctl.target.clone(), fov0 = liveCamera.fov;
    const roll0 = liveCamera.userData.journeyRoll || 0;
    const fogN0 = fog ? fog.near : 0, fogF0 = fog ? fog.far : 0;
    // the LIVE grade, not lookOf(origin p) — a jump overtaking a jump starts
    // from a graded frame that is mid-blend and belongs to no p at all, which
    // is the same reason pos0 above is read off the camera rather than the route
    const look0 = { ...lens.look };
    // Bank the presented pose before retiring the previous clock and tickets.
    transition.abandonForJump();
    // The up-wrap retires the furniture from its actual painted value.
    if (wrap && chapterId !== 'mission') transition.armHeroExit(true);
    else if (!wrap) transition.clearHeroTerms(chapterId !== 'mission');
    // Place, arm, never replay — but WITHOUT the eased-state snap. A jump is
    // not a placement: the camera is about to travel, so the chapters' eased
    // arm states must not be thrown to their destination values while it does.
    // Seam/arming settlement is deferred to the landing (endCamBlend), which
    // is the frame the journey's state and camera agree again. Visible intro
    // clocks are deliberately excluded; they may outlive the camera move.
    // This is the WebGL half of what ui.armCopyEntry does for the copy layer.
    // This first leg already owns a complete progress-authored arrival. A
    // second navigation-only chapter clock would make its scene diverge from
    // an equal-p scroll sample even after the camera path was corrected.
    const wrapTicket = wrap ? {
      dir: wrap,
      homeP: restProgress(fromChapterId),
      targetP,
      phase: 0,
    } : null;
    // A dt=0 rest need not match the copy's last eased sample. Preserve
    // the visible source for the reversible envelope before pricing it.
    if (wrap) guarded('ui', () => ui.prepareCopyEntry(chapterId));
    /* THE LAUNCH IS ONE TRANSACTION (2026-08-30). beginFlight() raises
       `transitioning` and `cameraStateDisagree` and installs the rail ticket;
       beginBlend() is what finally gives the flight a clock that can ever
       lower them again. Everything BETWEEN the two could throw — state
       placement, the arc and pace measurement, the duration law,
       the destination grade — and nothing rolled the raise back. One throw in
       that window therefore cost the SESSION rather than the click: the two
       flags stayed up for as long as the page lived, and with
       `transitioning` stuck the director defers every responsive setView()
       and replays none of them, so the framing never answers a resize again.
       The rail keeps a departure-visibility ticket frozen at phase 0 beside
       it, and the journey's state has already been placed at the destination.

       The one throw this path states outright is the duration policy refusing
       a non-finite base — reachable only from a camera that is already NaN,
       which means the window's real cost is converting a silent corruption
       into a permanent strand. That is the worse of the two failures, and it
       is the one a rollback removes.

       dropCamBlend() IS the rollback, because it is the same ending the
       cancelled-blend path already takes: flags down, ticket and entry clock
       dropped, the chapters told the move is over and reconciled at the
       landing, the copy envelope handed back to its own rule. The state stays
       where placeAt put it, so what the visitor gets is the jump landing
       directly — the identical degradation stepCamBlend's own catch takes
       when the compositor throws mid-flight, and for the same reason.

       AND IT CATCHES RATHER THAN RE-RAISING, which is not tidiness. A control
       click is dispatched from journey/rail.js, and that listener has work
       AFTER its navigate() call — the touch path blurs the item it just
       collapsed. Letting the throw out of here would skip it and leave the
       pressed row holding focus, so the fault would cost a second, visible
       thing on the way out. The announcement is console.error, which the
       browser ring reads exactly as it reads an uncaught one. */
    /* TELL THE DESTINATION WHERE THIS FLIGHT CAME FROM (2026-12-21).
       `startChapterEntry` — the first call inside the transaction below —
       runs the destination's own `beginEntry()` and then a per-frame
       `driveEntry(f)` clock, and until now neither hook was told WHICH rest
       the camera departed: every ordinary arrival into a chapter looked the
       same to it. Connect needs the one distinction that matters to it — a
       flight arriving from PURPOSE is the long rim ride home, and its ground
       network must not start kindling while the camera is still leaving
       Purpose. The hint is announced here, immediately before the entry
       ticket is built (`beginEntry` reads it), is optional on the chapter
       contract, and is guarded like every other chapter call so a chapter
       that does not implement it is simply not told. Only ordinary direct
       flights announce: a route-faithful first leg runs no entry clock at
       all, and the bookend wrap keeps its own ceremony.
       IT SITS OUTSIDE THE ROLLBACK, deliberately: `guarded` already absorbs a
       chapter's throw, so it can neither strand a flag nor leave the launch
       transaction half-opened. */
    const entryChapter = routeFaithful ? null : chapters[chapterId];
    if (entryChapter && typeof entryChapter.noteArrival === 'function') {
      /* The flight's own seconds are NOT passed: they are priced below this
         point (the duration law runs inside the transaction) and the
         destination already owns its own entry clock
         (`entryDuration`/`driveEntry`). A chapter that needs the source needs
         nothing else, and one that needed the price would have to be handed it
         after launch anyway. */
      guarded(`chapter:${chapterId}.noteArrival`, () => entryChapter.noteArrival(fromChapterId));
    }
    let launched = false;
    try {
      transition.beginFlight({
        railWrap: wrapTicket,
        railFlight: wrap ? null : { fromP: railFromP, targetP, phase: 0, lightFrom: heroLight },
        chapterEntry: routeFaithful
          ? null
          : startChapterEntry(chapterId, chapters[chapterId], guarded),
      });
      // beginFlight first relinquishes the mobile growth camera and captures
      // its visible angle. Restoring the saved hero before that capture would
      // replace the live departure with the older boot pose on an early click.
      // Overtaken un-owned flights still need this invariant before placement.
      if (!director.owned) guarded('director', () => director.applyHeroPose());
      placeAt(targetP, { snap: false });
      // Commit the responsive hero boundary (including a pending resize)
      // before sampling. No frame reader sees the parked destination. The
      // compositor still runs director.apply at its actual coordinate below,
      // so roll, FOV and handheld history have exactly one live writer.
      director.setOwned(targetP > HERO_OWNED_P);
      const cam = restPoseOf(chapterId);
      /* THE WAY HOME (2026-08-12 — the loop; re-judged twice on 2026-09-01,
         and the second reading is the owner-confirmed final form). A wrap is
         the same transition as every other nav jump; only its PATH is
         authored. THE SEAM CONTINUES ITS OWN TRAVEL, ALL THE WAY AROUND:
         each bookend wrap turns in the sense of its own seam crossing —
         final -> mission travels FORWARD across the seam (rightward past the
         end), mission -> final travels BACKWARD (leftward past the
         beginning) — and takes the full ceremonial lap in that sense: one
         whole turn around the specimen plus the short step home. The rests
         sit at Mission -12.7deg and Final -79.6deg, a 66.9deg step, so the
         loop home sweeps +426.9deg and the top wrap -426.9deg, its exact
         mirror.
           The history, because each half was overridden once. The 2026-08-12
         law continued the sense the ride was LAST travelling (Owned -> Final,
         -151.7deg), so the loop home lapped backward (-293.1deg) and the
         round trip closed at exactly -360. The owner's 2026-09-01 grammar
         retired that premise — direction of travel governs every jump — but
         its first cut read both crossings as "forward" off nav order, which
         collapsed the loop home to the brisk +66.9deg hop and left the top
         wrap at +293.1deg. The owner rejected the collapse the same day
         ("it needed to be LOOPING... we want to keep the same ceremony; it's
         intentional that it goes around in a circle, just the other
         direction") and clarified the earlier fumbled phrasing: each wrap
         continues ITS OWN direction of travel around the circle. So the loop
         home is the forward ceremony (+426.9deg) and the top wrap is the
         mirrored ceremony (-426.9deg), reversed from the +293.1deg it held
         for one order.
           `bow` swings the lap wide before it draws in — the ride ends far out
         (r 14.97) and begins close (r 10.66), so a plain lerp would tighten
         monotonically the whole way and the return would read as an approach
         rather than a lap. `rise` lifts it over the cap and sets it back down.
         Both are sin(PI e) on the position's own ease, so both start and end at
         zero velocity (see arcLerp). Both survive the re-judgment unchanged:
         either lap still swings wide and crests once.
           The duration is the same law, with the same 0.85 s floor, given the
         reach it needs: the ceremonial lap's arc is ~96 units against ~15.6
         for the longest ordinary jump, so the shipped cap would run it 6x
         faster than any other transition — a whip, not a considered move. At
         ~96 units both crossings price at the law's own ceiling — the 4.00 s
         base, 5.33 s delivered through the mission|final default speed row —
         which is the retired lap's own stately family. */
      /* THE INSPIRE <-> EQUIP LEG IS ONE CONTINUOUS MOVEMENT (Part A,
         2026-12-21). The owner: "Image 2, 1.50-2.50s shows a broad sideways
         swing while the mushroom remains relatively distant. At 3.01-3.51s
         the cap suddenly fills the viewport and the camera dives underneath."
         That separation was authored, not incidental: this leg carried a
         `bow` that held the camera out at its wide radius for most of the
         sweep (the arc happened AT DISTANCE) and a `tgtDip` that bowed the
         gaze low so the steep pitch-up onto the underside was the move's last
         gesture. R3 asked for exactly that ("one zoom and arc at the same
         time"); the storyboard now says it reads as a swing, then a dive.
         So on THIS PAIR — and only this pair — both swells are zeroed and
         every channel rides ONE shared progression: radius, height, azimuth,
         FOV and the gaze all arrive together, and at halfway the camera has
         completed half its descent AND half its radial approach. */
      /* EQUIP'S REST IS A POSE, NOT A FORCED LAP (Part A, 2026-12-21). R3
         answered this rest's geometry (az 200deg, the one rest outside the
         -80..115deg band) by forcing every rest-departing Equip leg into one
         shared sense, so a visit's way in plus way out summed to 360deg. The
         2026-09-01 grammar kept half of that law by turning a forced SENSE
         off nav order; both are now retired in favour of the shortest signed
         displacement between the compositions, which is what a visitor reads
         as motion. Concretely: Inspire -> Equip is +100.66deg and Equip ->
         Inspire is -100.66deg (there and back), Equip -> Connect is the
         -132.31deg that actually arrives rather than the +227.67deg orbit,
         and Equip -> Owned / Equip -> Final take their own short ways. What
         remains Equip's own is the POSE (the underside rest, unchanged) and
         the chapter's own arc() gesture (its own file). */
      /* THE CONNECT -> FINAL LEG IS A RIM FLYBY (R3, the owner: "the camera
         should zoom in close by the edge of the mushroom and fly along the
         edge — keep it dynamic and interesting — and then go around the other
         side, back to where the Purpose spot currently ends"). Under the
         shortest-path law the leg now runs the SHORT way (nothing is forced
         around the far side any more), and `skim` still shapes it: one
         sin(pi*e) lobe pulls the radius in toward a single closest pass and
         lifts it over the rim, so the turn is in the velocity from the first
         frame and the pass releases outward and down into Purpose's own rest,
         which this block does not touch. (The first
         cut shouldered the radius onto a FLAT plateau — dive, hold, turn —
         and the owner read the dive as "zooming in, almost hitting it";
         see the skim block in camera-blend.js for the banked-pass law.) An
         overtaking click keeps the plain arc — a mid-flight change of mind
         rewinds. */
      /* ONE DIRECTION ONLY (restored 2026-12-21). The pass was authored for
         the Connect -> Purpose rim flight and it still reads exactly that
         way: from the aerial Connect rest the camera banks off the specimen,
         holds a single closest pass low over the rim, and releases outward
         and down onto Purpose's own rest.

         THE RETURN IS NOT ITS MIRROR, AND AUTHORING IT AS ONE WAS THE FAULT
         (the owner: it "dives/pinches WAY too close in on the mushroom
         before going back out"). Arc C made the return run the same displaced
         geometry, so the same sin(pi*e) lobe was hung on a leg that starts
         FAR and ends NEAR: r(e) = 14.97 - 6.97e - 6.6 sin(pi*e), which dips
         from 14.97 all the way IN to a local min ~6.0 at e ~ 0.39 and then
         pulls back OUT to 8.0. That is a constriction — in to the rim, then
         away — read as a multi-step dive rather than the one sweeping move
         home. The lobe only ever earns its keep as a BANKED PASS, and a leg
         whose rest is the near end cannot bank: it can only pinch.
         So `final -> connect` now takes the plain arcLerp arc, whose radius
         is a monotone lerp (14.97 -> 8.0) with NO local minimum — the clean,
         spacious, direct sweep the owner asked for. `connect -> final` is
         untouched by this clause and keeps the shipped rim flyby. An
         overtaking click keeps the plain arc either way (a mid-flight change
         of mind rewinds). */
      const flybyLeg = !wrap && !routeFaithful && !overtaken
        && fromChapterId === 'connect' && chapterId === 'final';
      /* THE EQUIP-EXIT PHASE CUBIC IS RETIRED (Part A, 2026-12-21). It existed
         to broaden the speed peak of a forced +227.67deg Equip -> Connect
         orbit — the turn nobody had asked for — and camera-blend.js's
         blendPhase/blendPhaseRate kept the `slowedEquipExit` branch for it.
         The route is the short 132.33deg now and the leg rides the ordinary
         front-weighted cubic like every other click, so the flag is not
         passed at all (a blend that never sets it takes the shipped path,
         byte-identically — see blendPhase's own early return). */
      /* ONE DECLARED SENSE PER JUMP (2026-09-01, re-homed Arc C 2026-12-21).
         The wrap takes the seam's clause (WAY HOME above): its sense is the
         crossing's own travel — the wrap dir itself — and a short step across
         the seam earns one whole extra turn in that sense, the ceremonial
         lap. Every other rest-departing jump takes `ordinaryDeltaRad`'s
         routing policy (see the block below). Two legs keep the shortest way
         on purpose: an OVERTAKEN leg (a change of mind is a step back, not a
         lap — the guard R1's reversal law depends on, and the one case
         `ordinaryDeltaRad` is told about explicitly), and a jump inside its
         own chapter (a settle, not travel — forcing a sense on a few degrees
         of azimuth would send it the long way round). A route-faithful
         first-leg flight rides the authored route and never reads az1 at
         all. */
      const seamSense = WRAP_TURN || wrap;
      const seamStep = wrap ? azTurn(pos0, cam.position, seamSense) : null;
      /* WHERE THE ORDINARY SENSE COMES FROM (Arc C, 2026-12-21). It is no
         longer decided here at all: `ordinaryDeltaRad` (navigation-timing.js)
         owns it, beside the duration that prices the arc it chooses, and it
         states the one policy in one place — an ADJACENT primary-rail pair
         (Mission/Inspire/Equip/Connect/Purpose) winds the row's way, forward
         clockwise and backward counterclockwise, which is the single
         uninterrupted sweep the five rests are authored around; everything
         else — a skip, a jump touching `owned` (the Manifesto's own branch,
         deliberately off the rail), and any interrupted/overtaken flight —
         takes the geometry's shortest signed displacement, the arc a visitor
         reads as motion.
           The row's own two ends never reach it: Intro <-> Purpose is the
           ceremonial wrap (isBookendWrap, the branch az1 takes first). */
      /* WHICH WAY THE INTERPOLATION GOES, clause by clause:
           · a SETTLE (a click into the chapter the camera is already painted
             inside) declares no az1 — a few degrees of adjustment have no
             route to choose, and spending a named sense on them would turn a
             standing adjustment into most of a lap;
           · a ROUTE-FAITHFUL first leg never reads az1 at all (it rides the
             authored Mission <-> Inspire scroll gesture, a route coordinate
             rather than an arc);
           · a BOOKEND WRAP reads the seam's own lap (the WAY HOME block);
           · every other pair is `ordinaryDeltaRad`'s — see the block above.
         An OVERTAKEN leg departs from the PAINTED pose (`pos0`/`cam.position`
         are the live camera, not the parked destination), so a mid-flight
         change of mind is a step back toward the new target rather than a
         near-full lap back around the specimen, and because the start is the
         instantaneous pose the move is continuous by construction: nothing
         snaps. */
      const az0 = Math.atan2(pos0.x, pos0.z), azDest = Math.atan2(cam.position.x, cam.position.z);
      /* ONE RESOLVED DISPLACEMENT (Arc C, 2026-12-21). One value feeds
         interpolation, timing and diagnostics — the retired code re-derived
         the winding a second time for the duration, and the two could drift. */
      const az1 = wrap && isBookendWrap(fromChapterId, chapterId)
        ? seamStep + (Math.abs(seamStep) < Math.PI ? seamSense * 2 * Math.PI : 0)
        : routeFaithful ? null
        : fromChapterId === chapterId && !overtaken ? null
        : ordinaryDeltaRad(fromChapterId, chapterId, az0, azDest, !!overtaken);
      /* NO OUTWARD BOW ON ANY EQUIP LEG (Part A, 2026-12-21 — see THE INSPIRE
         <-> EQUIP LEG IS ONE CONTINUOUS MOVEMENT above). The bow and the gaze
         dip were R3's answer to a real reading — at radius 9 an azimuth sweep
         is mostly a translation, so the swing did not read as going around —
         but the cure cost the leg its continuity: the camera stayed out at
         distance through the turn and then dived. Both swells are now zero on
         every equip leg, so azimuth, radius, height, FOV and gaze all ride
         arcLerp's single `e` and arrive together. Nothing else wears a bow:
         the wrap keeps WRAP_BOW/WRAP_RISE (its own authored lap, untouched by
         this pass) and every non-equip leg has always been 0. */
      const dramaticArc = !wrap && !overtaken
        ? DRAMATIC_ARC[`${fromChapterId}>${chapterId}`] : null;
      const rise = wrap ? WRAP_RISE : (dramaticArc ? dramaticArc.rise : 0);
      const bow = wrap ? WRAP_BOW : (dramaticArc ? dramaticArc.bow : 0);
      // Equip -> Connect already pitches down ~100 degrees as it climbs.
      // Keep only a hint of the dip so the gaze doesn't dive during the turn.
      // Look up through the soil before the cap comes into view. Only lift
      // the gaze if the previous flight actually reached the roots.
      const emerging = fromChapterId === 'owned' && chapterId === 'mission' && pos0.y < 0;
      const tgtDip = emerging ? Math.min(1.25, -pos0.y * 1.25) : 0;
      /* THE SKIM IS PRICED BY THE ARC IT GETS (2026-12-21, with the trial
         rotation). The authored FLYBY_DEPTH/FLYBY_LIFT were fitted to a
         ~213 deg sweep — a long way round the specimen where 6.6 units of
         inward pull is spread thin enough to read as a banking PASS. On a
         short leg the same lobe is a lunge: with Connect re-aimed at 240.0
         and Purpose at 280.4, the base arc is 40.4 deg over ~8 u, and 6.6 u
         of pull drags the radius from 8.0 down to 4.9 at mid-leg — nearly
         3 u INSIDE the rest radius and about 2.2 u off the rim (r 2.65),
         which is exactly the "zooming in, almost hitting it" read the R3
         follow-up retired. It is not a flyby any more; it is a dive.
         The lobe keeps its shape and its endpoints (both terms are zero at
         e = 0 and e = 1, so an unshaped or settled frame is byte-identical
         by construction) but its AUTHORED SIZE is now measured against the
         arc that carries it: a leg sweeping |az1| >= FLYBY_FULL_ARC gets the
         shipped pass untouched, and a shorter one gets a proportional share,
         floored at FLYBY_MIN_SHARE so the turn still banks rather than
         snapping flat. A 40.4 deg hop lands at the floor — a gentle rim
         lean, no dive — and the full sweep is bit-exact to the shipped
         numbers. */
      const arcAbs = az1 === null ? 0 : Math.abs(az1);
      const flybyShare = flybyLeg
        ? Math.max(FLYBY_MIN_SHARE, Math.min(1, arcAbs / FLYBY_FULL_ARC))
        : 0;
      const skim = flybyLeg ? {
        depth: FLYBY_DEPTH * flybyShare, lift: FLYBY_LIFT * flybyShare,
        gx: 0, gy: FLYBY_GAZE_Y, gz: 0,
      } : null;
      // Equip -> Connect frames the cap (see anchorGaze). An overtaken leg
      // departs from a painted pose that may not show it, so keeps the plain arc.
      const anchor = !wrap && !overtaken && fromChapterId === 'equip' && chapterId === 'connect'
        ? EQUIP_CONNECT_ANCHOR : null;
      // A route-faithful flight presents its route coordinate along the path it
      // actually rides (buildRoutePace above), not along the cylindrical arc it
      // no longer follows — the same "measured along the path actually
      // travelled" rule the arcLerp rewrite stated for every other jump.
      //
      // IT NO LONGER PRICES THE LEG (2026-12-21). The old length law charged it
      // the capped 1.20 s base / 0.33 -> 3.64 s, and the old note here called
      // that "the shipped duration is unchanged" — wrong on both counts: the
      // rubric has been the price since the 2026-09/10 split landed (the
      // comment had simply gone stale), and the gesture the visitor actually
      // rides is far longer than the 1.20 s the cap would buy. Measured on the
      // live page, Mission -> Inspire is 2.55 s of camera travel (and the
      // return is its mirror within the same tenth). The rubric prices it off
      // the two compositions, which is what keeps it in family with every
      // other ordinary click; `routePace` survives only as the PATH the
      // presentation spends, never as the price.
      const routePace = routeFaithful ? buildRoutePace(railFromP, targetP) : null;
      /* ONE PERCEPTUAL RUBRIC FOR EVERY ORDINARY CLICK (Part A, 2026-12-21).
         The duration is read off the CAMERA'S OWN GEOMETRY — the cylindrical
         RMS distance the eye travels, floored by the slowest of the three
         angular channels a turn is actually read on (azimuth, view pitch,
         FOV) and by one establishing beat — instead of a per-pair speed
         multiplier over an authored base length. That table priced the same
         motion differently depending on which two chapters it happened to be
         between, and priced a forced long way round as if it were the short
         way; navigationDistance/navigationSeconds in navigation-timing.js are
         the one home for the numbers now.
           The two REST POSES are what the rubric reads, so `pos0`/`tgt0` are
           deliberately NOT used: an interrupted flight departs from a painted
           pose that belongs to no rest, and pricing off it would charge the
           new leg for the old leg's leftover geometry. What the visitor is
           promised is the distance between the two COMPOSITIONS.
           EXCEPTIONS, and each is authored rather than priced:
             · the BOOKEND WRAP keeps its own base (its lap is one ceremony —
               bow, rise, furniture clocks — and 4.00 s of it is the whole
               point), so it is passed through navigationDurationSeconds
               untouched;
             · a ROUTE-FAITHFUL first leg keeps buildRoutePace's metric PATH
               (the camera stays on the authored Mission <-> Inspire gesture,
               sampled and paced by real path length rather than by an arc),
               but it is PRICED by the rubric like every other ordinary click:
               the retired policy ran it 3.64 s outbound (the 'mission>inspire'
               0.33 row) and 3.33 s home (the 'inspire|mission' 0.36 row), and
               the leg is the one the owner timed by hand as "faster now".
               Path and price are separate questions and are answered
               separately here;
             · a FLYBY keeps its authored extra seconds on top of the rubric
               (FLYBY_EXTRA_S): a flyby is read as the ANGLE it sweeps, and
               the rubric alone would run its ~33-unit pass near the top of
               the family's own speed band. */
      const len = routePace ? routePace.pathLen
        : skim ? skimPathLength(pos0, cam.position, az1, skim)
        : arcLength(pos0, cam.position, az1);
      /* THE WRAP'S OWN BASE, AND ITS OWN DELIVERED SECONDS. The base is the
         length law (0.85 + 0.35 + WRAP_EXTRA_S = 4.00 s at the shipped ~96
         units); the DELIVERED lap has always been 5.33 s, because the retired
         'mission|final' speed row (0.75) divided it. That row is gone with the
         rest of the multiplier table, so the division is authored HERE instead
         of being lost: WRAP_DELIVERED_DIVISOR is the delivered/base ratio the
         page actually measures (5333/4000), kept as one named constant so the
         ceremony's wall-clock is a declared value rather than a leftover.
         Nothing else about the wrap — bow, rise, its copy/hero tickets — is
         touched by this pass, and navigationDurationSeconds still validates and
         returns the product unchanged. */
      const wrapBaseDuration = wrap && isBookendWrap(fromChapterId, chapterId)
        ? (0.85 + 0.35 * Math.min(len / 20, 1) + WRAP_EXTRA_S * Math.min(len / 68, 1))
          * WRAP_DELIVERED_DIVISOR
        : 0;
      /* The two poses the rubric prices: the LIVE departure (so an interrupted
         flight is charged from where the eye actually is, and a rest click
         from its own rest — the same expression, no branch) and the
         DESTINATION REST. */
      const poseOf = (v, tgt, fov) => ({ r: Math.hypot(v.x, v.z), y: v.y, fov, position: v, target: tgt });
      const dstRest = restPoseOf(chapterId);
      /* THE DURATION DIAGNOSTIC READS THE ROUTE THAT WAS RESOLVED, not a
         second winding of its own (Arc C, 2026-12-21): `az1` is the one
         decision, so the price and the painting cannot drift. A null `az1` —
         a settle, or a route-faithful leg that rides its own coordinate —
         falls back to the shortest signed displacement between the two
         compositions, which is the arc those paths actually travel. */
      const deltaAzDeg = az1 === null
        ? shortestDeltaDeg(
            Math.atan2(pos0.x, pos0.z) * 180 / Math.PI,
            Math.atan2(dstRest.position.x, dstRest.position.z) * 180 / Math.PI)
        : az1 * 180 / Math.PI;
      const dur = wrap
        ? navigationDurationSeconds(wrapBaseDuration)
        : navigationSeconds(
            poseOf(pos0, tgt0, fov0), poseOf(dstRest.position, dstRest.target, dstRest.fov), deltaAzDeg, {
              // A flyby is priced by the path it actually flies — the sampled
              // skim, which spends most of its sweep inside the mean radius —
              // capped at NAV.maxSeconds like every other direct flight.
              distance: skim ? len : undefined,
              // ...and its authored extra shrinks with the lobe
              // (flybyShare above): a short hop gets a short lean, not the
              // full ceremony's unhurried lap. The two REVERSE legs add
              // their own small authored beat on top (REVERSE_EXTRA_S), so
              // the ride home reads a shade unhurried while the ride out
              // keeps the rubric's own price; an overtaken leg is a change of
              // mind, not an ordinary click, and takes neither.
              flybyExtra: (skim ? FLYBY_EXTRA_S * flybyShare : 0)
                + (overtaken ? 0 : REVERSE_EXTRA_S[`${fromChapterId}>${chapterId}`] || 0)
                + (overtaken ? 0 : DRAMATIC_LEG[`${fromChapterId}>${chapterId}`]?.extraSeconds || 0),
              // A dramatic leg authors its own ceiling too, so the ordinary
              // 3.10 s band can never clamp Connect <-> Purpose or
              // Purpose <-> Inspire back down (see DRAMATIC_LEG).
              maxSeconds: overtaken
                ? undefined : DRAMATIC_LEG[`${fromChapterId}>${chapterId}`]?.maxSeconds,
            });
      // Pair the camera stepper's elapsed seconds with the actual flight duration.
      if (wrapTicket) wrapTicket.dur = dur;
      else if (transition.railFlight) transition.railFlight.dur = dur;
      /* THE INTERRUPT'S MOMENTUM (2026-09-02). A replacement leg used to open
         at zero azimuth velocity: the camera was sweeping, and a fresh
         smootherstep starts flat, so an overtaking click dropped the rate to
         nothing in a single frame. Position never jumped — pos0 is the live
         camera — so nothing read as a teleport; it read as a STOP, and then a
         second start. The new leg therefore opens on the rate the interrupted
         flight was actually painting, normalised into this leg's own frame
         (rad/s over the leg's span and duration gives the ease's own units)
         and spent on blendEase's slope term, which is zero at both ends: an
         un-overtaken jump gets slope 0 and is byte-identical to the shipped
         ease, and every landing is still exact.

         The SIGN of that slope classifies the gesture, and the two are shaped
         differently on purpose (the constants block at the top of this file).
         Positive means the camera is already turning the way this leg turns —
         a CONTINUATION, which simply keeps going, long-tailed. Negative means
         the law has sent the replacement back against the motion — a
         REVERSAL, which must run a little way further in the old sense while
         it sheds that rate, then turn: short-tailed, so the brake is spent
         inside the first eighth of the flight and the turn reads as a
         decision rather than a bounce. Neither ever pauses: the rate passes
         through zero without resting there.

         A settle declares no az1, so its span is the arc it will actually
         travel; below 1e-3 rad there is no meaningful frame to normalise
         into and the leg opens flat, as it always did. */
      const azSpan = az1 === null ? azTurn(pos0, cam.position, 0) : az1;
      const azRate0 = paintedAzRate(overtaken, pos0);
      const easeSlope = azRate0 && Math.abs(azSpan) > 1e-3
        ? Math.max(REVERSAL_SLOPE_MIN,
          Math.min(CONTINUE_SLOPE_MAX, azRate0 * dur / azSpan))
        : 0;
      const easeK = easeSlope < 0 ? REVERSAL_EASE_K : CONTINUE_EASE_K;
      // THE FOG TRAVELS WITH THE CAMERA (2026-08-09). The director keys fog off
      // p, so a jump threw the whole world's depth to the destination's ramp on
      // the click frame while the camera still stood at the origin: measured on
      // Mission -> Final, the Mission pose rendered 3.6/255 brighter the instant
      // the click landed — the hero's own 7 -> 20 replaced by the epilogue's
      // 13.75 -> 60.3, so everything the Mission composition fogs to black came
      // up out of the dark and then travelled. Same fault as the reveal, in the
      // one parameter that is not geometry. Both ends are read here, not per
      // frame: p does not move during a jump, so the destination ramp is a
      // constant, and reading it live would feed the blend back into itself at
      // p = 0 exactly as the position once did (the M4 stuck camera).
      const fogN1 = cam.fogNear, fogF1 = cam.fogFar;
      // Sample the destination grade without overwriting the presented one.
      const look1 = lens.lookOf(targetP);
      transition.beginBlend({ t: 0, dur, play: 1, pos0, tgt0, fov0, roll0, fog, fogN0, fogF0, fogN1, fogF1,
        az1, bow, rise, tgtDip, skim, anchor, look0, look1, look: { ...look1 },
        // The direct descent passes through Inspire's rail coordinates,
        // but never visits its plumes. Keep their buffers out of this shot.
        directRoots: chapterId === 'owned' && fromChapterId === 'mission' && !overtaken,
        // THE INTERRUPT'S MOMENTUM (priced above): the azimuth ease's opening
        // slope and the decay that shapes it. Zero on every un-overtaken jump.
        easeSlope, easeK,
        // The lap's reverse gear (wrap only): the scroll direction that asked
        // for this move, the rest it departed — where a rewound lap places the
        // journey when it gets back (steerWrapBlend / landWrapHome) — and the
        // destination pose's camera x, kept so a steer can re-announce the
        // chapters' blend contract with whichever end the lap now lands at.
        wrapDir: wrap, homeP: wrapTicket ? wrapTicket.homeP : 0,
        routeFaithful, routeFromP: railFromP, routeTargetP: targetP, routePace,
        presentedP: routeFaithful ? railFromP : null,
        dstX: cam.position.x });
      // Past this line the flight owns a clock that can end it, so the
      // rollback below stands down and the tail arms the copy and the hero.
      launched = true;
      // Ordinary clicks now expose their camera-authored `travelP` to the copy
      // layer, so its existing scroll bands and speed/settle envelope can own the
      // whole handoff. A cyclic wrap has no monotone section coordinate across
      // its hidden seam and therefore keeps the dedicated reversible ticket.
      if (wrap) guarded('ui', () => ui.armCopyEntry(chapterId, dur));
      // ...and the hero's own furniture is timed against the same move, for the
      // same reason and on the same envelope. It is the third member of the
      // family a8d4518 (chapter geometry) and d1ecc23 (section copy) opened, and
      // the only one that had never been given a ticket.
      if (wrap) transition.armHeroEntry(chapterId, dur, { deferPaint: true });
      // The ticket and blend first become observable together. A readiness
      // callback can launch between the animator pass and the draw.
      applyFrame(targetP, 0);
      // Final latches its arrival from the seam's newly armed amountTarget.
      // Signal after the phase-zero drive, before any chapter animator runs.
      // The first leg uses the scroll contract; a failed step already landed.
      if (!routeFaithful && transition.blend) transition.setBlending(true, cam.position.x, dur, chapterId, !!wrap);
    } catch (err) {
      console.error('[journey] the jump did not launch — it lands directly:', err);
    } finally {
      if (!launched) transition.dropCamBlend();
    }
  }

  /* THE DETAIL NO LONGER HAS A HISTORY ENTRY (2026-08-11 — the URL is not a
     route any more; see state.js). Opening a card used to pushState
     `#/<chapter>/<node>` and closing used to spend that entry with
     history.back(), which needed a `detailPushed` flag to tell "we pushed
     this" from "we arrived on it" — the latter had nothing of ours behind it,
     so Back would have walked the visitor off the page. With nothing pushed
     there is nothing to spend and nothing to distinguish: every close, from
     every path (the X, Escape, a press outside, the scroll intent, a nav
     jump), closes the card DIRECTLY. history.back() is not called anywhere in
     this build. */
  function openDetail(nodeId, trigger) {
    cancelPendingDetail();
    nodeId = normaliseNode(NODE_CHAPTER[nodeId] || chapterAt(journey.progress).id, nodeId);
    if (!nodeId) return;
    if (!ui.openCard(nodeId, trigger)) return;
    detailNode = nodeId;
  }

  function closeDetail() {
    if (!detailNode) return;
    detailNode = null;
    ui.closeCard();
  }

  /** An inbound route — a hash that arrived in the address bar after boot.
   *  state.js has already taken it back out of the URL by the time this runs;
   *  all that is left is to honour it. (The boot chain below handles the
   *  arrival case, which is the common one.) */
  function handleRoute(r) {
    cancelPendingDetail();
    const node = normaliseNode(r.chapter, r.node);
    if (node) {
      if (node !== detailNode) { detailNode = node; ui.openCard(node, null); }
    } else if (detailNode) {
      detailNode = null;
      ui.closeCard();                                  // a chapter route closes the detail first
    }
    if (r.sameChapter) return;
    // Every route-driven chapter change is a DIRECT jump (D16 restage found
    // the legacy adjacent-chapter flight left the camera stuck with runaway y
    // on Back-to-Mission; direct jumps are also what Hannah asked nav to be).
    // The flight system's last caller was the footer cue's fly to the
    // end-hold; the cue went with the footer (navigation redux, 2026-08-09)
    // and the flight system went with it — nothing travels but the scrub and
    // the direct jump's own camera blend.
    directJumpTo(r.chapter);
  }

  /* ================================================================
     Per-frame
     ================================================================ */
  // (`lastChapter` lived here: the edge-detector for the route write applyFrame
  // used to make on every chapter crossing. The write is gone — see the block
  // at the foot of applyFrame — and it had no other reader.)


  /* ================================================================
     FRAME ORDER: THE CAMERA IS FINISHED BEFORE ANYTHING READS IT
     ================================================================
     Everything below the camera block reads the camera — the seams' T1/T3/T4
     predicates, every chapter's drive(), the lens's focus projection, the
     UI's hotspot projection — and so does every chapter's own animator, which
     the registration order at the top of boot() puts after this one. There is
     therefore exactly one place the pose may be written: here, at the top,
     and it must be COMPLETE before the first reader runs.

     That is a new rule as of 2026-08-09, and it is the fix for Hannah's
     "weird flash" on a nav jump (25-navigation-redux.md). A jump is a DIRECT
     jump: placeAt snaps journey state to the destination and the director
     writes the destination POSE, then the camera blend carries the camera
     back to where it actually was and eases it across. The blend used to run
     at the END of this animator, after every one of those readers and after
     every chapter animator. So on the first frame of a jump they all read the
     destination pose — a pose that was about to be overwritten in the same
     frame, and never rendered. Measured on Mission -> Final: 210,051
     triangles submitted on that frame against 12,829 at the Mission rest,
     with Final's reveal fully kindled over a camera still standing at
     Mission. One frame of the arrived epilogue, composited onto the departure
     camera. THAT is the flash.

     Stepping the blend here instead costs nothing and removes the whole
     class: a reader can no longer see a pose that is not the presented one.
     A click publishes only after installing its blend; deep links, ?p=,
     ?pose= and frozen ?capture= still place without a flight. */
  function applyFrame(p, dt) {
    /* A CANCELLED BLEND DIES BEFORE OWNERSHIP IS DECIDED (2026-08-14 —
       Hannah's stuck hero). The cancellation test used to live at the top of
       stepCamBlend, i.e. AFTER director.setOwned() and director.apply() had
       already run for this frame. That is one line too late in exactly one
       case, and it is the case that bites: when the delta that cancels the
       blend is also the delta that carries p across the ownership boundary
       (HERO_OWNED_P, 0.0008 past the hero's pose — read once, below), then
       setOwned(true) ran first and captured `hero` from a camera
       the dying blend still had mid-lap. Measured on a real wheel-driven
       down-wrap (in-page rAF-timed WheelEvents, ~17 ms apart, one case per
       fresh page) interrupted by a single 500 px delta at 1800 ms: that delta
       buys p = 0.0224, twenty-eight times the threshold, and ONE FRAME later
       `hero` was already 25.68 units and 3.76 deg of fov from the composition
       the page booted with — and stayed there for the rest of the session. A
       120 px delta at 1000 ms (p = 0.0053) does it too: 22.44 units, 6.30 deg.
       Deciding it here costs nothing (same frame, same values, so
       "control returns within one frame" is untouched) and means the camera
       is always the hero's before anyone reads it. The blend that SURVIVES is
       still stepped below, after the director has written the destination
       pose, so the composition order the frame-order block describes is
       unchanged. */
    /* A WRAP FOLLOWS THE SCROLL (2026-08-16 — Hannah: reversing mid-wrap
       "just does a harsh reset... it just goes straight to the other area
       instead of just following the direction of my scroll"). Cancelling a
       CLICK jump hands the camera back with a step, and for a click that step
       is small and earned: any scroll after a click is unambiguously the
       visitor taking over. Cancelling the wrap's lap the same way teleported
       the camera to the destination pose — up to the lap's whole 68-unit arc
       in one frame — because the state was placed at the destination the
       moment the wrap fired. So a wrap blend is never dropped by scroll input
       at all: it is STEERED. Input the model acts on sets the lap's play
       direction to the scroll's own — with the wrap, keep flying; against it,
       retrace the same authored path backwards — and the gesture is retired
       (scroll.retire) exactly as the wrap itself retires the gesture that
       fired it, so the tail of the steering flick cannot re-steer or cancel.
       A rewound lap that reaches its own first frame lands the journey back
       on the rest it departed (landWrapHome, top of spineFrame), and the
       visitor's continued reverse scroll simply carries on from there. */
    /* THE ANSWER IS THE MODEL'S, AND IT ARRIVES DISCRIMINATED (J01). This
       used to be `scroll.sinceInput < 50 && scroll.answeredAt === null`: a
       clock read, a private wall and a threshold that existed in no model.
       transition.blendCancelled() is one call to the model's decision port,
       and it answers `null` or a frozen `{dir}` — so the steering branch
       needs no second question about direction, and there is no scalar here
       to truthiness-test. It is called INSIDE this guard, never hoisted: on
       the no-blend path the model must not read its clock at all. */
    if (transition.blend) {
      const claim = transition.blendCancelled();
      // setProgress clears direction, not input freshness. The synchronous
      // launch cannot be cancelled by the gesture that just triggered it.
      if (claim && (dt > 0 || transition.blend.advanced)) {
        if (transition.blend.wrapDir && claim.dir) {
          transition.steerWrapBlend(claim.dir);
          // The steering gesture is retired on the spot — the same retirement
          // the wrap gives the gesture that fires it — so the rest of the same
          // flick cannot re-enter this block, cancel the lap, or buy a wrap of
          // its own while the lap flies. (The onWrap steering path skips this:
          // the wrap block that calls it raises the wall itself.) The model
          // owns its own gesture bookkeeping, so this stays on this side of
          // the seam rather than reaching through the controller.
          scroll.retire(claim.dir);
        } else transition.dropCamBlend();
      }
    }
    // A visible entry may deliberately outlive its camera flight. The first
    // real scroll after landing still owns the scene immediately: retire the
    // synthetic clock so this very frame goes back to the chapter's pure p
    // drive, just as dropCamBlend does while the flight is active.
    if (!transition.blend && transition.chapterEntry && transition.blendCancelled())
      transition.chapterEntry = null;
    /* ONE READ OF THE OWNERSHIP BOUNDARY, USED BY BOTH OF THE FRAME'S
       QUESTIONS ABOUT IT. These were two separate `p > 0.0008` comparisons —
       the mid-lap guard below, and setOwned's own argument — and the comment
       at the head of applyFrame turns on the fact that the delta cancelling a
       blend can be the same delta that carries p across this boundary. Two
       spellings of one boundary is how those two frames drift apart; hoisting
       it to a single evaluation is stronger than keeping the two literals in
       step, because there is now nothing to keep in step. Pure in `p`, which
       nothing between here and setOwned touches, so the frame's observable
       order is unchanged. */
    const owned = p > HERO_OWNED_P;
    /* OWNERSHIP MAY NOT BE TAKEN FROM A CAMERA A BLEND HOLDS MID-LAP
       (2026-08-16). setOwned(true) captures the hero composition from the
       LIVE camera, which is right only while the un-owned camera IS the
       hero's (director.js captureHero). A steered wrap keeps its blend alive
       through input that also moves p: a pause and a fresh same-way delta at
       the down-wrap's destination drop the wall for one frame, p crosses the
       threshold with the camera still mid-lap, and the capture bakes that lap
       frame into `hero` for the rest of the session — measured az -1.390,
       r 14.97 (the Final rest's own radius), fov 45.5 landing as the "hero"
       pose. The cancellation path never met this because dropCamBlend()
       restores the hero BEFORE ownership is decided; the steering path keeps
       the blend, so the restore has to happen here. Synchronous, and both the
       director's apply() and the surviving blend overwrite the camera later
       this same frame, so nothing of the re-asserted pose ever renders. */
    if (transition.blend && !director.owned && owned) {
      guarded('director', () => director.applyHeroPose());
    }
    director.setOwned(owned);
    // A route-faithful first-leg flight is written below by the compositor at
    // its continuously presented coordinate. Writing the parked destination
    // here first would advance handheld state twice and briefly let two camera
    // clocks disagree inside one frame.
    const blendThisFrame = transition.blend;
    const routeFaithfulThisFrame = !!(blendThisFrame && blendThisFrame.routeFaithful);
    if (owned && !routeFaithfulThisFrame) guarded('director', () => director.apply(p, dt));
    // ...and then the jump's blend composes onto that written pose. The
    // throw-abandons-the-blend rule travelled with the stepper into the
    // controller; see stepCamBlend there.
    if (transition.blend) transition.stepCamBlend(dt);
    if (manifestoBranch && manifestoBranch.active) manifestoBranch.update(dt);
    stepManifestoPassage(dt);
    // The row's dot finishes its way up to the Manifesto on the climb's own
    // clock, after the passage's opening beat has handed the rail over.
    if (manifestoBranch && ui && ui.rail && ui.rail.setManifestoArrive) {
      ui.rail.setManifestoArrive(manifestoBranch.active && !manifestoBranch.returning
        ? manifestoBranch.arrivePhase : null);
    }
    const logoAway = Math.abs(p - restProgress('mission')) > 1e-4;
    logoMorph.update(blendThisFrame, logoAway, dt,
      manifestoBranch && manifestoBranch.active ? {
        key: manifestoBranch.returning ? 'manifesto-return' : 'manifesto-open',
        phase: manifestoBranch.returning ? manifestoBranch.returnPhase : manifestoBranch.openPhase,
        away: manifestoBranch.returning && logoAway,
        reading: !manifestoBranch.returning,
      } : null);

    // Route state is parked at the destination throughout a direct click.
    // Reconstruct the coordinate actually being presented from the camera's
    // own smootherstep phase. This is the same scalar scroll supplies, so the
    // hero envelope and UI speed hold accelerate, reverse and settle with the
    // rail/camera rather than reacting to a destination snap.
    const travelP = routeFaithfulThisFrame && Number.isFinite(blendThisFrame.presentedP)
      ? blendThisFrame.presentedP
      : transition.railFlight ? flightProgress(transition.railFlight) : p;
    presentedP = travelP;
    // State remains parked at the clicked destination for routing and active
    // nav semantics. Only the route-authored adjacent flight presents its
    // synthetic coordinate to scene/chapter/lens readers, exactly as scroll.
    const frameP = routeFaithfulThisFrame ? travelP : p;

    /* THE ONE CAMERA PUBLICATION (J02). Here, and nowhere else: after
       stepCamBlend has finished composing the camera, and above the first
       reader of it. Earlier inverts the fog correction — the blend writes
       fog, and a publication taken at the top of this function would hand
       every reader the departure's ramp while the camera flew the arrival's
       (measured on Mission -> Final: the Mission pose rendered 3.6/255
       brighter the instant the click landed). Later would mean at least one
       reader had already gone to the live object.

       Nothing between stepCamBlend above and this line touches the camera.
       That is the load-bearing property, and it is what makes the frozen
       pose below equal to the pose this frame will actually present.

       `gliding` is taken here rather than at applyChapterFrame's call: the
       model's glide state is written by scroll.update(), which spineFrame
       calls once per frame above applyFrame, and nothing between this line
       and that call reaches the model at all. The value is the same one; it
       is now a member of the frame instead of a second reach for a live
       object halfway down the reader list. */
    const frame = framePublisher.publish({
      dt,
      stateP: p,
      routeP: frameP,
      presentedP: travelP,
      // An aerial return does not traverse the ordinary route's retirement
      // windows. Admit Inspire's destination now; its camera-azimuth reveal
      // still controls what resolves as the descent approaches the specimen.
      // Camera/UI travel keep their actual continuous presented coordinate.
      // A bookend lap never traverses the ordinary Inspire leg. Keep its
      // shared spore emphasis retired even as the azimuth crosses the rim.
      scenePresentedP: blendThisFrame?.wrapDir ? restProgress('final')
        : (blendThisFrame?.directRoots ||
          (manifestoPassage?.kind === 'leave' && manifestoPassage.target === 'inspire')) ? p : travelP,
      transition,
      gliding: scroll.gliding,
    });

    /* AND FROM HERE DOWN, THE FRAME IS THE ONLY COORDINATE AUTHORITY (D1).
       Every reader below this line takes its progress, its delta and its
       glide state off `frame` — never off `p`, `dt`, `frameP` or `travelP`,
       which are the publication's INPUTS and are not read again. The values
       are identical by construction (`routeP: frameP`, `presentedP: travelP`,
       `stateP: p`, `dt`) so nothing changes; what changes is that the answer
       to "which time coordinate am I in?" is now ONE object with a `seq` on
       it, instead of four live locals a later edit could re-point one at a
       time. tools/test-frame-publication.mjs C6 holds it: it reads the region
       of this function below the publish call and fails on any reappearance
       of the loose names, and it carries an enumerated allow-list of the
       live reaches that legitimately survive (below).

       WHAT DELIBERATELY STAYS LIVE HERE, and why each one cannot be a member:

         * `sceneApi.camera` — ui.js binds a PROJECTION from it
           (ui/frame-projection.js) and the publication refuses to carry a
           projection matrix (see its header, boundaries.md B.8). C5 pins the
           file-level camera allow-list this respects.
         * `transition.railWrap` / `transition.railFlight` — journey/rail.js
           and journey/ui/copy-arrival.js compare these tickets BY IDENTITY
           and read `phase` as it is mutated. A frozen copy would stop the
           rail docking and the copy carry from tracking the lap. The
           publication's own header states this refusal.
         * `transition.cameraStateDisagree` — rail.js edge-detects this flag.
           Clicks publish it alongside the blend, but Manifesto passage still
           places with a live ticket and no blend or transitionPhase.
         * `transition.chapterEntry`, `transition.stepHeroEntry/Exit` — the
           controller's own per-frame steppers, called not read. */
    guarded('seams', () => seams.update(frame.routeP, frame.scenePresentedP));
    /* Advance a navigation-only entry against what is actually visible, not
       against the camera flight's fraction. Connect is camera-gated: spending
       this clock while the gaze still hid the ground made its fronts finish in
       darkness and pop in fully lit at landing. A source pose that already
       looks down still starts at f=0 because the ticket was installed before
       placeAt; entryReady merely decides when frame time may begin accruing. */
    // Chapter-owned choreography (M4): any chapter exposing drive(p) runs it
    // here, after the seams have armed/retired it. Inspire's reveal drive
    // lives in chapters/inspire/index.js now — the spine knows no chapter's
    // internals. Each chapter is guarded individually: one broken chapter is
    // dropped, the others keep driving.
    transition.chapterEntry =
      applyChapterFrame(chapters, transition.chapterEntry, frame.routeP, frame.dt,
        frame.gliding, guarded, frame.scenePresentedP);

    /* THE GROUND HAND-OFF (Arc C, 2026-12-21). Connect holds its own dim of
       the hero's ambient ground network through a departing flight to Purpose
       (chapters/connect/index.js's `purposeGroundHold`) — its strands dissolve
       over the first ~45% of the move, and without the hold the underlying web
       returns to full brightness while the camera is still flying close to the
       mushroom. Only Purpose can release it, and the honest test is whether
       Purpose actually owns the floor yet: Final publishes how far its own
       floor dim has reached, and the release is the frame that reaches 1.
       Read AFTER the chapter frame so both sides see the same tick, and
       guarded so one broken chapter cannot take the ride down. */
    reconcileGroundHandoff();

    // Optics (W5): ONE finishing language across the whole journey. The lens
    // owns the per-leg parameter curve; the journey supplies progress and the
    // active chapter's focal source for the halation focus hint (handoff:
    // active Inspire exit, ADOS knot, primary ownership nexus, and on the
    // Final leg the nearest lit ring member — the "selected fairy-ring
    // highlight", since the travelling front has no exposed world position).
    guarded('lens', () => {
      lens.update(frame.routeP);
      // Focal-source handoff points: shortly (+0.02) after each chapter's range
      // begins, route-derived (M4; shipped values 0.40 / 0.62 / 0.87). Each
      // chapter owns its own focal anatomy — Final's is the travelling growth
      // front while it runs, else its own rest-member hint. See
      // pickChapterFocus at module scope.
      lens.setFocusHint(pickChapterFocus(chapters, frame.routeP));
    });

    const ch = chapterAt(frame.stateP);
    // Hero furniture releases as the journey leaves the Mission composition,
    // and comes back only once the camera has actually got here. PRESENCE x
    // ARRIVAL, one writer — see THE HERO FURNITURE block in boot(). max()ed
    // with the DEPARTURE term (heroExit): a jump out of the hero fades what
    // is up over the blend's opening beat instead of stepping it on the
    // click frame — the up-wrap scrim flash (2026-08-16).
    const departureOpacity = ordinaryDepartureOpacity(transition);
    paintHeroFurniture(Math.max(
      (departureOpacity === null ? heroPresence(frame.presentedP) : departureOpacity)
        * transition.stepHeroEntry(frame.dt),
      transition.stepHeroExit(frame.dt)));

    /* THE UI'S FIVE. Four of them are now the frame's own members; the three
       that are not are the enumerated residue named in the block above the
       seams call — a live camera the projection must bind, and the two rail
       tickets two files compare by identity. They are passed as the loose
       parameters they are, so that the ones that ARE frozen cannot be
       mistaken for them. ui.update()'s SIGNATURE is unchanged: its opts bag
       is also the contract tools/trace/deck.mjs drives, which is outside this
       order's allow-list, so the retirement here is of the loose READS, not
       of the parameter names. */
    guarded('ui', () => ui.update(frame.stateP, ch.id, sceneApi.camera, frame.dt,
      { cameraStateDisagree: transition.cameraStateDisagree,
        railWrap: transition.railWrap,
        railFlight: transition.railFlight,
        entryChapterId: transition.chapterEntry?.id,
        travelP: frame.presentedP,
        departureOpacity }));
    sceneApi.soundscape?.present(ch.id, ui.hotspots, manifestoBranch, frame.dt);

    /* THE RIDE WRITES NOTHING (2026-08-11, Hannah's brief). A chapter change
       used to replaceState `#/<chapter>` from right here, every time the
       scrub crossed a boundary — the visible symptom she reported, and the
       reason the address bar flickered through four routes on one wheel
       gesture. The crossing is still detected where it matters (ui.js's copy
       bands, seams.js, the rail's `chapterAt(p)`); it simply no longer has an
       opinion about the URL. Nothing replaces this block. */
  }

  /* THE SIX TRANSITION OPERATIONS LIVED HERE (J01). blendCancelled,
     dropCamBlend, steerWrapBlend, landWrapHome, endCamBlend and setBlending
     are journey/transition/controller.js's now, with every line of their
     measured rationale, and the state they read and write went with them.
     applyFrame and spineFrame call them through `transition`; the writer
     order this file is pinned on (tools/test-frame-order.mjs S1/S2) is
     unchanged, because a receiver is not a reorder. */

  /** Jump every chapter's eased state to its target (the placeAt contract). */
  function snapChapters() {
    snapChapterPlacements(chapters, guarded);
  }

  function spineFrame(t, dt) {
    // A fully rewound wrap lands before anything else runs, so the whole
    // frame — scroll, state, readers — composes at the home rest (see
    // landWrapHome for why it must not happen mid-applyFrame).
    if (transition.rewoundHome) transition.landWrapHome();
    scroll.update(dt);
    if (scrollInputPending && dt > 0) scrollInputPending = false;
    journey.setProgress(scroll.progress);
    const p = journey.update(dt);
    applyFrame(p, dt);
  }

  /* ================================================================
     Deep links (place, never replay) + QA affordances
     ================================================================ */
  /* INBOUND ONLY, AND READ EXACTLY ONCE. The URL is still a way IN — someone
     handed `#/owned/contributor-3` still lands on that card — but it stops
     being a place the site writes to, so it is read here, at boot, and then
     erased (journey.clearRoute() at the foot of this chain). An unknown or
     retired route no longer normalises to `#/mission`: there is no route to
     normalise TO, so it simply falls through to the cold-load branch and the
     hash is dropped with everything else. */
  const route = journey.parseHash();
  // A hero callout pressed before the journey booted (main.js) — the same
  // intent the browser used to record for us by writing the hash.
  const entry = opts.entry && CHAPTER_IDS.includes(opts.entry) ? opts.entry : null;

  /** Place the journey at p in one tick. `snap` is the PLACEMENT contract —
   *  every eased chapter state jumps to its target so a dt = 0 ride (deep
   *  link, ?p=, ?pose=, hidden-tab ?capture= burst) renders the finished
   *  frame. A live jump places state only: its compositor publishes phase
   *  zero. Manifesto owns a separate camera and still needs both placement
   *  passes without snapping the chapters' eased states. */
  function placeAt(p, { detail = null, snap = true, present = snap } = {}) {
    cancelPendingDetail();
    scrollInputPending = false;
    // A placement is already-arrived by definition. This also keeps a QA
    // placement issued during a flight deterministic rather than inheriting
    // that flight's synthetic chapter-entry position.
    if (snap) transition.chapterEntry = null;
    journey.snapTo(p);
    scroll.setProgress(p);
    if (!present) return;
    // force every seam up to and including the target to arm before anything
    // opens, then place the camera in the same tick so a hidden-tab capture
    // (which only runs frames in bursts) sees the finished frame
    applyFrame(p, 0);
    guarded('seams', () => seams.update(p));
    if (snap) snapChapters();
    applyFrame(p, 0);
    if (detail) {
      // The arriving card belongs to this placement only. Its delayed DOM
      // work must never interrupt a newer flight or replace another card.
      const chapter = chapterAt(p).id;
      detailTimer = setTimeout(() => {
        detailTimer = null;
        if (!startupFailed && chapterAt(journey.progress).id === chapter) openDetail(detail, null);
      }, DEEP_LINK_DETAIL_DELAY_MS);
    }
  }

  const qp = P_FLAG;
  const qpose = POSE_FLAG;
  const qcapture = CAPTURE;
  let queuedEntry = null;
  if (qcapture !== null) {
    // ?capture=<p> (M5): pixel-stable stills for capture.py. The page
    // bootstrap already froze the organism's clock at the t = 0 phase and
    // skipped the intro; here the journey places itself at exactly p (a
    // chapter id is accepted and means that chapter's rest, so capture
    // tooling can keep speaking pose names). Everything runs the dt = 0
    // deep-link path, so eased states snap and then hold.
    placeAt(CHAPTER_IDS.includes(qcapture)
      ? restProgress(qcapture)
      : clamp01(parseFloat(qcapture) || 0));
  } else if (qp !== null) {
    placeAt(clamp01(parseFloat(qp) || 0));
  } else if (qpose && CHAPTER_IDS.includes(qpose)) {
    // ?pose= places and no longer echoes itself into the hash: the flag is
    // already in the URL, and writing the route beside it was the one QA path
    // that dirtied a clean address bar on purpose.
    placeAt(restProgress(qpose));
  } else if (entry) {
    // A hero callout pressed before the delayed journey boot is a queued
    // interaction, not an inbound placement. Boot the real Mission frame now;
    // once the public handle exists below, replay it through navigateTo() so
    // camera, scene and copy all receive their normal arrival choreography.
    placeAt(0);
    queuedEntry = entry;
  } else if (route.chapter) {
    placeAt(restProgress(route.chapter), { detail: normaliseNode(route.chapter, route.node) });
  } else {
    // cold load, or a legacy/unknown route: p = 0, the director never takes the
    // camera, and one applyFrame settles the DOM state deterministically
    // instead of leaving it to CSS defaults
    placeAt(0);
  }
  // ...and the URL is clean from here on, whichever branch ran. replaceState,
  // so the deep link is not a redirect: no reload, no second history entry,
  // and the visitor's first Back still leaves for wherever they came from.
  // Runs AFTER the placement, so an arriving route is spent before it is
  // erased — including the card a `#/<chapter>/<node>` link opens, which
  // placeAt schedules DEEP_LINK_DETAIL_DELAY_MS later off the value it has
  // already read.
  journey.clearRoute();

  /* ================================================================
     Public handle
     ================================================================ */
  const state = {
    version: 'w3-a-greybox',
    journey, scroll, director, lens, chapters, seams, ui,
    hero: sceneApi,
    heroIntroSkipped: !!opts.heroIntroSkipped,
    heroIntroMs: HERO_INTRO_MS,
    /** The shared at-rest predicate (see isAtRest). */
    get atRest() { return isAtRest(); },
    /** QA: match the original flight endpoint for like-for-like profiles.
     *  Residual scrolling and chapter reveals are measured during the dwell. */
    get cameraAtRest() { return restBlocker(true) === null; },
    /** Queue rest-time preparation (see warmHiddenChapters). */
    registerRestWarmTask: (fn, options) => registerRestWarmTask(fn, options),
    /** The visitor pointed at a chapter (the rail's onIntent). Promotes it
     *  to the front of the rest warm queue, once (see promoteWarm). Named
     *  with its underscore-optional name so the export is a direct reference
     *  to the function beside line 2500 and not a second closure over `state`
     *  — `state` does not exist yet at that line. */
    promoteWarm: promoteWarm,
    /** QA: what the rest-time warm queue has done and what the GPU still
     *  lacks, per chapter (see warmHiddenChapters). Side-effect free. */
    warmReport: () => (warmProbe ? warmProbe() : null),
    get p() { return journey.progress; },
    get travelP() { return presentedP; },
    get transitionSeconds() { return transition.blend?.dur ?? 0; },
    get chapter() { return chapterAt(journey.progress).id; },
    get detail() { return detailNode; },
    /** The navigation can enter during the organism's final settle without
     *  enabling journey input yet. reveal() is latched, so activate() can
     *  safely repeat this call for early-input and reduced-motion paths. */
    revealRail() {
      if (ui.rail && ui.rail.reveal) ui.rail.reveal();
      return state;
    },
    /** Publish and enable the already-prepared journey. Safe to call once the
     *  startup readiness promise has resolved; idempotent for QA callers. */
    activate({ entry: activationEntry = null } = {}) {
      if (startupFailed) return state;
      const first = !activated;
      state.revealRail();
      /* THE COMPATIBILITY GLOBAL. Written out here on purpose:
         `tools/test-ui-closure.mjs`'s A6 reads this file's TEXT for every
         site that names the global, and a publication that scan cannot see
         is one nobody guards. `activate()` is idempotent and re-publishes. */
      if (first) {
        warmHiddenChapters();
        const target = activationEntry || queuedEntry;
        queuedEntry = null;
        if (target && target !== 'mission') navigateFromControl(target);
      }
      activated = true;
      scroll.enabled = true;
      window.journey = state;
      return state;
    },
    /** Startup failure is terminal for this page, including partial activation. */
    failStartup() {
      cancelPendingDetail();
      startupFailed = true;
      activated = false;
      scroll.enabled = false;
      if (window.journey === state) delete window.journey;
      sceneApi.addAnimator('journey', () => {});
    },
    /** A blocked scroll gesture points to the fixed chapter controls. */
    cueNavigation,
    /** QA: jump progress with no travel and no replay. */
    scrollTo(p) { placeAt(clamp01(p)); return journey.progress; },
    /** QA: navigate to a chapter exactly as a nav click does (direct jump
     *  with the camera blend). The name predates the flight system's removal
     *  and is kept so existing QA scripts still run. */
    flyTo(id) { navigateFromControl(id); },
    /** QA: fire a wrap by hand (+1 = past the end to Mission, -1 = before the
     *  start to Final) — the same call the scroll model's onWrap makes. */
    wrap(dir) { navigateTo(dir > 0 ? 'mission' : 'final', dir > 0 ? 1 : -1); },
    /** QA: the wrap path's three authored numbers, so a sweep can re-render
     *  without a reload. Shipped values live at the head of this module. */
    get wrapTuning() {
      return { bow: WRAP_BOW, rise: WRAP_RISE, extra: WRAP_EXTRA_S, turn: WRAP_TURN };
    },
    set wrapTuning(o) {
      if (!o) return;
      if (typeof o.bow === 'number') WRAP_BOW = o.bow;
      if (typeof o.rise === 'number') WRAP_RISE = o.rise;
      if (typeof o.extra === 'number') WRAP_EXTRA_S = o.extra;
      if (typeof o.turn === 'number') WRAP_TURN = o.turn;
    },
    /** QA: the Connect -> Final flyby's authored numbers, same purpose and
     *  same shipped-values rule as wrapTuning above. */
    get flybyTuning() {
      return { depth: FLYBY_DEPTH, lift: FLYBY_LIFT, gazeY: FLYBY_GAZE_Y, extra: FLYBY_EXTRA_S };
    },
    set flybyTuning(o) {
      if (!o) return;
      if (typeof o.depth === 'number') FLYBY_DEPTH = o.depth;
      if (typeof o.lift === 'number') FLYBY_LIFT = o.lift;
      if (typeof o.gazeY === 'number') FLYBY_GAZE_Y = o.gazeY;
      if (typeof o.extra === 'number') FLYBY_EXTRA_S = o.extra;
    },
    /** QA: a chapter's build-time counts (segments, points, bodies, draws
     *  per body), or null. The budget A/Bs read this rather than counting
     *  scene children by hand. */
    counts(id) { const c = chapters[id]; return (c && c.counts) || null; },
    /** QA only. Snapshot the presented frame on demand, never in the
     *  animator. Direct flights park logical p at the destination on click. */
    transitionTelemetry() {
      const p = journey.progress;
      const { x, z } = sceneApi.camera.position;
      const { blend, railWrap, railFlight, chapterEntry } = transition;
      const ticket = railWrap || railFlight;
      const flight = {
        from: chapterAt(railWrap?.homeP ?? railFlight?.fromP ?? p).id,
        to: chapterAt(ticket?.targetP ?? p).id,
        elapsed: blend?.t ?? null, duration: blend?.dur ?? null,
        phase: ticket?.phase ?? 1, active: !!blend,
      };
      // The short rail ticket retires while the Manifesto camera still climbs.
      if (manifestoBranch.active) {
        const returning = manifestoBranch.returning;
        const clock = manifestoBranch.flightClock();
        flight.from = returning ? 'manifesto' : chapterAt(clock.fromP ?? p).id;
        flight.to = returning ? manifestoPassage?.target ?? chapterAt(p).id : 'manifesto';
        flight.elapsed = clock.elapsed;
        flight.duration = clock.duration;
        flight.phase = returning ? manifestoBranch.returnPhase : manifestoBranch.progress;
        flight.active = returning || flight.phase < 1;
      }
      const result = { p, camAz: Math.atan2(x, z), flight, manifesto: manifestoBranch.transitionTelemetry() };
      for (const [id, chapter] of Object.entries(chapters)) {
        result[id] = chapter.transitionTelemetry(chapterEntry?.id === id ? chapterEntry.t : null);
      }
      return result;
    },
    /** QA: one-line audit of everything a sample point should assert. */
    debugState() {
      const p = journey.progress;
      const c = sceneApi.camera;
      const active = document.querySelector('.j-rail-slot.active .j-rail-item');
      const copy = [];
      for (const b of document.querySelectorAll('.j-block')) {
        if (parseFloat(b.style.opacity || 0) > 0.02) copy.push(b.dataset.chapter);
      }
      const heroCopy = parseFloat((document.querySelector('.ui .hero') || {}).style?.opacity ?? '1');
      if (heroCopy > 0.02) copy.unshift('mission');
      return {
        p: +p.toFixed(4),
        chapter: chapterAt(p).id,
        hash: location.hash,
        pose: [+c.position.x.toFixed(3), +c.position.y.toFixed(3), +c.position.z.toFixed(3)],
        fov: +c.fov.toFixed(2),
        fog: [+sceneApi.scene.fog.near.toFixed(2), +sceneApi.scene.fog.far.toFixed(2)],
        copy,
        nav: active ? active.dataset.chapter : null,
        detail: detailNode,
        armed: Object.keys(chapters).filter(k => chapters[k].armed),
        lens: {
          on: lens.enabled, amount: +lens.amount.toFixed(3),
          ...Object.fromEntries(Object.entries(lens.look)
            .map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])),
        },
        hotspots: ui.hotspots.filter(h => h.btn.classList.contains('vis')).map(h => h.id),
        radius: +Math.hypot(c.position.x, c.position.z).toFixed(3),
      };
    },
  };

  async function prepareGpu() {
    // Once growth has finished, prepare the next stop first (including any
    // scene-parented extra roots and Final/Manifesto lazy onBeforeCompile
    // programs). The rest queue compiles remaining chapters between frames.
    const first = chapters[RUNTIME_CHAPTER_IDS[0]];
    const extra = opts.lateBoot && !NOWARM
      ? [...(first.extraRoots || []), ...Object.values(chapters).flatMap((ch) => ch.warmPrograms || [])]
      : [];
    const target = opts.lateBoot && !NOWARM
      ? (extra.length ? [first.group, ...extra] : first.group)
      : null;
    const ready = await prepareGpuWarmup(sceneApi, {
      label: 'journey-v6', target,
      onCompiled: properties => { preparedProperties = properties; },
    });
    if (ready) performance.mark('journey-gpu-ready');
    return ready;
  }


  let preparedProperties = null;

  /* REST-TIME GPU WARMING (2026-11, hitch pass; ledger P1/P2/P5). Three
     creates a chapter's GPU resources inside the frame that first draws it:
     refreshed program variants, each texture's upload and mipmaps, and —
     the largest — every attribute and index buffer, which only a real draw
     creates. Measured on Connect->Purpose: ~4.5 MB of bufferData in one
     frame of the flight, plus Owned's 2.3 MB on its first approach. The old
     pass (one whole chapter per idle callback from activation + 7.6 s,
     deadline and flight ignored) also put 26 MB of texture uploads inside
     the first hop.

     So the work is cut into small units — a chapter's compile, then ONE
     texture, then one warm draw of at most ~WARM_DRAW_BYTES of geometry the
     GPU does not hold yet — and run in idle slices only while the camera has
     been at rest for WARM_REST_MS. Nearest chapter first, measured from
     where the journey is; a jump places p at its destination on the click
     frame, so after a flight "where it is" is where it went.

     UNITS ARE FOUND, NOT LISTED (2026-11, warmfix). The first version listed
     every chapter's units once, at activation: Purpose came out as ~340
     tiny subtree draws, most of them of geometry already uploaded, and the
     textures and objects that only exist later (photo atlases, rebuilt root
     world) were never in the list. Each unit is now the next thing the GPU
     really lacks — asked of the renderer, at every rest — so a chapter is
     a handful of units, re-scanned after every flight and every
     WARM_RESCAN_MS of rest, and the queue is done when nothing is missing.

     A unit never starts in a nearly spent idle period. A page that never
     goes idle (this is the common case on a phone whose frame fills its
     budget, and always on a software rasteriser) still gets one slice per
     WARM_STARVE_MS of rest, of at most WARM_STARVE_BUDGET_MS — a short
     slice at rest is the lesser hitch.

     A GOOD CITIZEN ON A WEAK MACHINE (2026-11, the 8 GB Mac: "Page
     Unresponsive" and stutter after the intro). The first version began
     0.3 s after the intro, ran the first unit of every slice whatever it
     cost, and pushed every chapter's residency (~50 MB of textures with
     mipmaps, ~10 MB of buffers, the 4096x1024 hover atlas that
     portrait-remix.js keeps lazy on purpose) into the visitor's first
     seconds at the Intro. Measured headless (software GL): one hover-atlas
     initTexture held the page's thread for 7.3 s. So:
       · START: not before WARM_START_MS of rest after the intro. The
         resolution governor calibrates up to calibrateAt + 2.5 s after the
         release (organism.js: intro + 1.4; performance.js's starved
         allowance), i.e. up to ~3.9 s after the intro ends; nothing here
         may land inside that window or the first visible interactive
         seconds. Any input within WARM_INPUT_QUIET_MS waits too.
       · BUDGET: a unit starts only if its estimated cost (learned from
         this machine's own units, per byte) fits what is left of the
         slice. A draw is split to fit; a unit that cannot be split (a
         compile, one texture) may run, but alone in its own slice.
       · NEED: only the chapters next to the visitor on the rail (and the
         one they are at), then Purpose. Other far chapters wait for a
         move or WARM_FAR_IDLE_MS of rest and require the normal profile.
         At the Intro only Purpose on normal devices can upload large
         textures. Elsewhere these uploads are
         limited to the current chapter and neighbours, one per slice, and
         never within WARM_LARGE_GAP_MS of another (and not at all on a
         software rasteriser, where it can block indefinitely).
      · DEVICE: navigator.deviceMemory <= 4 (Chrome caps deviceMemory at 8
        for 8-128+ GB hosts), four or fewer cores, or any unit slower than
        WARM_SLOW_UNIT_MS selects the conservative profile; a slow unit also
        backs the queue off exponentially. journey.warmReport().profile says
        which, and why.
       · RESCAN: after a drain, a new rest after a flight looks again at
         once; otherwise the rescan waits WARM_RESCAN_MS, doubling up to
         WARM_RESCAN_MAX_MS while nothing is found, and its walk stops
         between chapters when the slice's budget is spent.
       · ?nowarm=1 (flags.js NOWARM) turns all of it off, for an A/B. */
  const WARM_REST_MS = 300;
  const WARM_START_MS = 4000;
  const WARM_INPUT_QUIET_MS = 500;
  const WARM_POLL_MS = 150;
  const WARM_STARVE_MS = 500;
  const WARM_STARVE_BUDGET_MS = 6;
  const WARM_SLICE_MIN_MS = 6;
  const WARM_RESCAN_MS = 3000;
  const WARM_RESCAN_MAX_MS = 60000;
  const WARM_DRAW_BYTES = 1 << 20;
  const WARM_DRAW_OBJECTS = 160;
  const WARM_FAR_IDLE_MS = 20000;
  const WARM_COMPILE_MS = 8000;
  const WARM_LARGE_BYTES = 4 << 20;
  const WARM_LARGE_GAP_MS = 1000;
  const WARM_SLOW_UNIT_MS = 48;
  const WARM_BACKOFF_MAX_MS = 16000;
  /* The conservative profile: neighbours then Purpose, a slower cadence, and
     smaller warm draws. */
  const WARM_CONSERVATIVE = { drawBytes: 256 << 10, starveMs: 1000, starveBudgetMs: 4, far: false };
  const WARM_NORMAL = { drawBytes: WARM_DRAW_BYTES, starveMs: WARM_STARVE_MS, starveBudgetMs: WARM_STARVE_BUDGET_MS, far: true };
  // A layer no chapter uses (the colony keeps 31 for its own warm draw).
  const WARM_LAYER = 30;
  /* REST WARM TASKS. Extra rest-time preparation registers here and runs in
     the same slices, under the same rules (never mid-flight, one call per
     unit). `chapter` given: runs only while the journey rests AT that
     chapter, after that chapter's own units and the next stop's. `fn(deadline)`
     may return true for "call me again" or a promise to wait on; anything
     else is done. `repeat`: run again at every later rest there (a task
     keyed on the pose, which a resize or a new rest can change). */
  // All offscreen warm draws, including the Manifesto colony, use a
  // single pixel of the real composer's format. A scissor alone still
  // allows a full-sized multisample resolve after a draw.
  const softwareGl = /swiftshader|llvmpipe|softpipe|software/i.test(sceneApi.rendererName || '')
    && !/[?&]warmdraw=1(?:&|$)/.test(location.search);
  let warmTarget = null;
  function getWarmTarget() {
    if (softwareGl) return null;
    if (!warmTarget && sceneApi.sceneTarget) {
      warmTarget = sceneApi.sceneTarget.clone();
      warmTarget.setSize(1, 1);
    }
    return warmTarget;
  }
  const work = new Map();
  const restWarmTasks = [];
  function registerRestWarmTask(fn, { chapter = null, repeat = false, yieldAfter = false } = {}) {
    if (typeof fn === 'function') restWarmTasks.push({ fn, chapter, repeat, yieldAfter, done: false });
    return state;
  }
  /* The Manifesto press, prepared while Purpose rests (and also ahead of
     direct entry from Purpose's neighbour Connect/Owned using Purpose's rest
     anchor): flight plan, colony GPU buffers, desktop text fit. branch.prewarm
     answers true when DONE; the queue reads true as "call me again" — hence
     the negation. */
  // The flight and text can still be prepared when the driver declined a
  // link. Keep speculative colony draws on the same tiny target as the queue.
  const colonyTarget = () => work.get('final')?.compileFailure ? null : getWarmTarget();
  registerRestWarmTask(
    () => !!manifestoBranch && !manifestoBranch.prewarm({ budgetMs: 8, getWarmTarget: colonyTarget }),
    { chapter: 'final', repeat: true },
  );
  registerRestWarmTask(
    () => !!manifestoBranch && !manifestoBranch.prewarm({ budgetMs: 8, useAnchor: true, getWarmTarget: colonyTarget }),
    { chapter: 'connect', repeat: true },
  );
  // Prepare the likely next direction only, in spare time at its origin.
  for (const [chapter, to] of [['mission', 'inspire'], ['inspire', 'mission']]) {
    registerRestWarmTask(deadline => warmFirstLeg(chapter, to, deadline), { chapter, repeat: true });
  }
  /** THE ONE "AT REST" PREDICATE: no camera blend or rail/camera
   *  disagreement, the hero growth finished, no Manifesto ascent or descent
   *  under way, and no chapter entry clock still playing (it outlives its
   *  flight; applyChapterFrame drops the ticket once it completes). The warm
   *  queue below and the resolution governor (organism/performance.js
   *  canStep, through `state.atRest`) both ask it. */
  function isAtRest() { return restBlocker() === null; }
  /** What keeps the journey from resting, named for the warm report. */
  function restBlocker(cameraOnly = false) {
    if (transition.blend) return 'flight';
    if (transition.cameraStateDisagree) return 'rail/camera disagree';
    if (sceneApi.intro && sceneApi.intro.complete === false) return 'intro';
    if (manifestoBranch && manifestoBranch.active
      && (manifestoBranch.returning || manifestoBranch.progress < 1)) return 'manifesto flight';
    if (!cameraOnly && transition.chapterEntry) return 'chapter entry';
    if (!cameraOnly && scroll.enabled && (scrollInputPending || scroll.resolving || Math.abs(scroll.rate) > 1e-5)) return 'scroll';
    return null;
  }
  let warmStarted = false;
  let warmProbe = null;
  /* THE VISITOR'S INTENT, and the one thing that may move a chapter to the
     FRONT of the warm queue (see intentPick below). The rail reports it the
     moment a mark is hovered, focused or pressed, before the click starts
     a flight.
     A named destination can outrank nearby chapters. It cannot
     shorten the start delay, lift the input quiet, override
     the back-off, enlarge a slice's budget or relax the large-texture rules.
     Those are the machine's own limits and a hover is not a reason to spend
     more than the machine can afford.
     `warmWake` is filled in by the queue below, once it exists; until then
     an intent is simply remembered. */
  let warmIntent = null;
  let warmWake = null;
  function promoteWarm(id) {
    if (NOWARM || warmIntent === id) return state;
    warmIntent = id;
    warmWake?.(id);
    return state;
  }
  function warmHiddenChapters() {
    const r = sceneApi.renderer;
    if (warmStarted || !r || typeof r.compileAsync !== 'function') return;
    warmStarted = true;
    if (NOWARM) {
      warmProbe = () => ({ disabled: '?nowarm', profile: { name: 'off', why: '?nowarm' } });
      return;
    }
    let props = r.properties;
    let restored = false;
    let tried = new WeakMap();      // texture -> the version last handed to initTexture
    let drawn = new WeakSet();      // geometry this queue has warm-drawn
    /* Rail position. Owned shares Purpose's: Owned is a branch under
       Purpose and its root world and portraits are drawn on the way IN to
       Purpose (measured: 7 textures, 26 MB with mipmaps, and 1.6 MB of
       buffers inside Connect->Purpose), so from Connect both are the next
       stop, and resting at either covers the other. */
    const RAIL_ORDER = ['mission', 'inspire', 'equip', 'connect', 'final', 'owned'];
    const RAIL_POS = { mission: 0, inspire: 1, equip: 2, connect: 3, final: 4, owned: 4 };
    const pos = (id) => (id in RAIL_POS ? RAIL_POS[id] : Math.max(0, CHAPTER_IDS.indexOf(id)));
    // Purpose precedes Mission across the wrap. Owned shares that stop.
    const stops = RAIL_POS.final + 1;
    const offset = (id, here) => {
      const ahead = (pos(id) - here + stops) % stops;
      return ahead > stops / 2 ? ahead - stops : ahead;
    };
    // 0 here, 2 one stop ahead, 3 one stop back, ...; ties in rail order
    const rankOf = (id, here) => {
      const delta = offset(id, here);
      return Math.abs(delta) * 2 + (delta < 0 ? 1 : 0) + Math.max(0, RAIL_ORDER.indexOf(id)) * 0.01;
    };
    // a task for this chapter after the next stop's units; a general one
    // (card media) after both neighbours'
    const TASK_HERE_RANK = 2.5, TASK_ANY_RANK = 4.5;
    for (const id of Object.keys(chapters)) {
      const group = chapters[id] && chapters[id].group;
      const extraRoots = (chapters[id] && chapters[id].extraRoots) || [];
      if (group) work.set(id, { group, roots: [group, ...extraRoots], compiled: false, dirty: true, units: 0, draws: 0, drawBytes: 0, textures: 0, textureBytes: 0 });
    }
    let restSince = null;
    let restChapter, restWidth, restHeight, restAspect;
    const changedRest = () => restChapter !== chapterAt(journey.progress).id
      || restWidth !== visibleSize().width || restHeight !== innerSize().height
      || restAspect !== sceneApi.camera?.aspect;
    let lastSliceAt = performance.now();
    // Prefer a conservative budget on devices with limited cores or RAM.
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const profile = { name: 'normal', why: 'default', deviceMemory: nav.deviceMemory ?? null,
      cores: nav.hardwareConcurrency ?? null, backoffMs: 0, slowUnits: 0 };
    let P = WARM_NORMAL;
    const conservative = (why) => {
      if (P === WARM_CONSERVATIVE || WARM_PROFILE === 'normal') return;
      P = WARM_CONSERVATIVE; profile.name = 'conservative'; profile.why = why;
    };
    if (WARM_PROFILE === 'conservative') conservative('?warmprofile=conservative');
    else if (WARM_PROFILE === 'normal') profile.why = '?warmprofile=normal';
    else if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) conservative(`deviceMemory ${nav.deviceMemory}`);
    else if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) conservative(`${nav.hardwareConcurrency} cores`);
    /* THE COST MODEL: ms per byte per unit kind, learned from this machine's
       own units (an EWMA). Only units of WARM_LEARN_BYTES or more teach it:
       below that a unit's fixed cost (a render call, a bind) dominates and
       would read as a huge per-byte price. The priors are pessimistic, so
       the first units are small; a re-cut draw never goes below
       WARM_LEARN_BYTES / 2, where splitting further buys nothing. */
    const WARM_LEARN_BYTES = 512 << 10;
    const msPerByte = { texture: 4 / (1 << 20), draw: 6 / (1 << 20) };
    const learn = (kind, bytes, ms) => {
      if (!(bytes >= WARM_LEARN_BYTES) || !(kind in msPerByte)) return;
      msPerByte[kind] = msPerByte[kind] * 0.6 + (ms / bytes) * 0.4;
    };
    /* THE VISITOR'S HAND, as a bare timestamp for this queue alone: when
       did any input last arrive? Passive, capture-phase and page-lifetime
       like the queue; it decides nothing about the input itself (the
       manual-input claim, journey/claim.js, owns that question). */
    let inputAt = -Infinity;
    if (typeof window.addEventListener === 'function') {
      const onInput = () => { inputAt = performance.now(); };
      // Omit `pointermove`: passive mouse movement while reading or reaching
      // for the rail must not starve the rest-time warm queue indefinitely.
      for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'scroll']) {
        window.addEventListener(type, onInput, { capture: true, passive: true });
      }
    }
    const inputAgo = () => performance.now() - inputAt;
    let firstRest = true;          // the first rest after the intro waits WARM_START_MS
    let homeId = null;             // where the visitor was when warming began
    let moved = false;
    let lastLargeAt = -Infinity;
    let rescanMs = WARM_RESCAN_MS;
    let backoffFrom = 0;           // when the last slow slice ended
    // Only fonts and light assets ride the rest queue. Hotspot interaction
    // starts preview prefetches for the selected card alone.
    startCardWarming({ enqueue: job => registerRestWarmTask(() => { job(); }, { yieldAfter: true }) });

    const busy = () => !isAtRest();
    const hidden = () => typeof document !== 'undefined' && !!document.hidden;
    const lost = () => {
      const gl = typeof r.getContext === 'function' && r.getContext();
      return !!(gl && typeof gl.isContextLost === 'function' && gl.isContextLost());
    };
    /** Depth-first walk that stops once `fn` returns true. */
    const walk = (root, fn) => {
      const stack = Array.isArray(root) ? root.slice().reverse() : [root];
      while (stack.length) {
        const o = stack.pop();
        if (fn(o)) return true;
        for (let i = o.children.length - 1; i >= 0; i--) stack.push(o.children[i]);
      }
      return false;
    };
    const bytesOf = (g) => {
      let bytes = g.index ? g.index.array.byteLength : 0;
      for (const a of Object.values(g.attributes || {})) {
        bytes += ((a && (a.array || (a.data && a.data.array))) || { byteLength: 0 }).byteLength;
      }
      return bytes;
    };
    /* Does the GPU hold this geometry? Three registers a geometry (and
       uploads its attributes) the first time any draw projects it, and
       registers its own dispose listener then; nothing else here listens
       for 'dispose' on geometry. */
    // Three replaces its property map on context restoration, but old
    // geometry listeners survive. After a restore only trust draws observed
    // in the new context. At worst we warm a now-visible object once at rest.
    const onGpu = (g) => props === r.properties && (drawn.has(g) ||
      (!restored && !!g._listeners?.dispose?.length));
    function syncContext() {
      if (props === r.properties) return;
      props = r.properties;
      preparedProperties = null;
      restored = true;
      tried = new WeakMap();
      drawn = new WeakSet();
      for (const ch of work.values()) { ch.compiled = false; ch.compileFailure = null; markDirty(ch); }
      restSince = null;
    }
    /** Every texture a material samples: its own slots and its uniforms,
     *  uniform arrays included (Owned's portrait atlases are uniforms). */
    function texturesOf(m, out) {
      for (const v of Object.values(m)) if (v && v.isTexture) out.push(v);
      for (const u of Object.values(m.uniforms || {})) {
        const v = u && u.value;
        if (v && v.isTexture) out.push(v);
        else if (Array.isArray(v)) for (const t of v) if (t && t.isTexture) out.push(t);
      }
      return out;
    }
    /** A texture the GPU lacks at its current version and could take now. */
    function stale(t) {
      if (t.isRenderTargetTexture || t.isVideoTexture || !(t.version > 0)) return false;
      if (!t.image || t.image.complete === false) return false;   // asked again at a later scan
      if (props !== r.properties) return true;
      if (tried.get(t) === t.version) return false;               // tried once per version
      return !props || !(props.has ? props.has(t) : true) || props.get(t).__version !== t.version;
    }
    const large = (t) => textureBytes(t) > WARM_LARGE_BYTES;
    function staleTexture(group, deferred) {
      let found = null;
      walk(group, (o) => {
        for (const m of [].concat(o.material || [])) {
          if (!m) continue;
          for (const t of texturesOf(m, [])) {
            if (!stale(t)) continue;
            // a software rasteriser can block indefinitely inside one large
            // upload (portrait-remix.js): such a texture waits for first sight
            if (softwareGl && large(t)) { tried.set(t, t.version); continue; }
            // A draw would implicitly upload even a deferred texture.
            if (deferred && large(t)) { deferred.add(o); continue; }
            found = t; return true;
          }
        }
        return false;
      });
      return found;
    }
    /** The next ~WARM_DRAW_BYTES of geometry under `group` the GPU lacks. */
    function drawBatch(group, cap, deferred) {
      const batch = [];
      let bytes = 0;
      const seen = new Set();
      walk(group, (o) => {
        const g = o.geometry;
        if (!g || seen.has(g) || onGpu(g) || deferred?.has(o)) return false;
        seen.add(g);
        const b = bytesOf(g);
        // an object over budget on its own is a unit of its own
        if (batch.length && bytes + b > cap) return true;
        batch.push(o);
        bytes += b;
        return bytes >= cap || batch.length >= WARM_DRAW_OBJECTS;
      });
      return batch.length ? { batch, bytes, deferred } : null;
    }
    const textureBytes = (t) => ((t.image && t.image.width * t.image.height) || 0) * 4;

    /** One draw of `batch` into a 1x1 target of the scene target's format
     *  and sample count — the hero-gpu.js precedent, minus its full-size
     *  target: no pixel, viewport, scissor or TAA history a frame reads is
     *  touched. The real Scene is rendered, so fog and the program variants
     *  match, through a camera that sees only WARM_LAYER, which the batch
     *  joins for this draw; hidden ancestors and materials are shown and
     *  culling is off, so a buffer is uploaded whether or not this view, or
     *  this moment, would draw it. Everything is restored in `finally`. */
    let warmCamera = null;
    function warmDraw(batch) {
      const scene = sceneApi.scene;
      const camera = sceneApi.camera;
      const source = sceneApi.sceneTarget;
      if (!scene || !camera || !source || typeof r.render !== 'function' || typeof r.setRenderTarget !== 'function') return;
      if (!getWarmTarget()) return;
      if (!warmCamera) warmCamera = camera.clone(false);
      warmCamera.copy(camera, false);
      warmCamera.layers.set(WARM_LAYER);
      // the batch's own state first: one of them may be another's ancestor
      const objects = batch.map((o) => [o, o.layers.mask, o.visible, o.frustumCulled]);
      const shown = [], materials = [];
      for (const o of batch) {
        o.layers.enable(WARM_LAYER); o.visible = true; o.frustumCulled = false;
        for (let a = o.parent; a && a !== scene; a = a.parent) if (!a.visible) { shown.push(a); a.visible = true; }
        for (const m of [].concat(o.material || [])) if (m && m.visible === false) { materials.push(m); m.visible = true; }
      }
      const previous = r.getRenderTarget();
      try {
        r.setRenderTarget(warmTarget);
        r.render(scene, warmCamera);
      } finally {
        r.setRenderTarget(previous);
        for (const m of materials) m.visible = false;
        for (const a of shown) a.visible = false;
        for (const [o, mask, visible, culled] of objects) { o.layers.mask = mask; o.visible = visible; o.frustumCulled = culled; }
      }
    }

    // Clones share uploaded geometry, but a newly attached material still
    // needs its own program. Three sets currentProgram during compile().
    const missingProgram = (m) => m?.isMaterial && (props !== r.properties
      || (props?.has && (!props.has(m) || !props.get(m).currentProgram)));
    const needsCompile = (o) => Array.isArray(o.material)
      ? o.material.some(missingProgram) : missingProgram(o.material);

    /** The next unit chapter `ch` really needs, or null once it lacks nothing. */
    function nextUnit(ch, { drawCap = P.drawBytes, largeOk = true } = {}) {
      if (ch.compileFailure) return null;
      ch.waitingLarge = false;
      if (!ch.compiled) return { kind: 'compile' };
      if (!ch.dirty) return null;
      // At most one compile per scan, even if a driver declines a program.
      if (ch.checkMaterials) {
        if (walk(ch.roots, needsCompile)) return { kind: 'compile' };
        ch.checkMaterials = false;
      }
      const deferred = largeOk ? null : new Set();
      const t = staleTexture(ch.roots, deferred);
      if (t) return { kind: 'texture', t, bytes: textureBytes(t) };
      const b = !softwareGl && drawBatch(ch.roots, drawCap, deferred);
      if (b) return { kind: 'draw', ...b };
      // a large texture held back for later is still missing: stay dirty
      // A blocked atlas can take an entire idle slice to rediscover.
      // Let the next chapter make progress until that upload is eligible.
      if (deferred?.size) { ch.waitingLarge = true; return null; }
      ch.dirty = false;
      return null;
    }
    // The renderer polls shader readiness until every program is linked.
    // A stalled driver must not hold up the other chapters indefinitely.
    // Keep that chapter out of speculative draws until a fresh context.
    async function compileAtRest(ch) {
      const controller = new AbortController();
      let timer;
      try {
        let pending;
        // Visibility is shared with the next frame, restore it before waiting.
        const hidden = [];
        for (const root of ch.roots) {
          root.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
        }
        try {
          pending = compileForFrame(sceneApi, ch.roots.length === 1 ? ch.group : ch.roots, { signal: controller.signal });
        } finally { for (const o of hidden) o.visible = false; }
        await Promise.race([pending, new Promise(resolve => {
          timer = setTimeout(() => {
            ch.compileFailure = 'timeout';
            resolve();
            controller.abort();
          }, WARM_COMPILE_MS);
        })]);
        ch.compiled = !ch.compileFailure;
      } catch (error) {
        ch.compileFailure = 'rejected';
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }

    /** Run it. Returns a promise to wait on, or null. */
    function runUnit(ch, unit) {
      ch.units++;
      if (unit.kind === 'compile') {
        ch.checkMaterials = false;
        // Check the actual programs including external roots. Late boots
        // may have compiled only the first chapter and a few variants.
        if (props && props === preparedProperties && props.has && !walk(ch.roots, needsCompile)) {
          ch.compiled = true;
          return null;
        }
        return compileAtRest(ch);
      }
      if (unit.kind === 'texture') {
        tried.set(unit.t, unit.t.version);
        r.initTexture(unit.t);
        ch.textures++; ch.textureBytes += textureBytes(unit.t);
        report.textures++; report.textureBytes += textureBytes(unit.t);
        return null;
      }
      // marked first: a draw that throws, or is skipped, is not retried
      for (const o of unit.batch) drawn.add(o.geometry);
      warmDraw(unit.batch);
      ch.draws++; ch.drawBytes += unit.bytes;
      report.draws++; report.drawBytes += unit.bytes;
      return null;
    }

    /* QA READOUT (journey.warmReport()). Counters kept as the queue runs,
       plus a fresh count of what the GPU still lacks per chapter — a walk
       and a few property reads, nothing drawn, uploaded or queued. */
    const report = { slices: 0, units: 0, draws: 0, drawBytes: 0, textures: 0, textureBytes: 0,
      longestUnit: null, lastSkip: null, log: [] };
    const note = (entry) => { report.log.push(entry); if (report.log.length > 40) report.log.shift(); };
    const skip = (why) => { if (report.lastSkip !== why) note({ at: Math.round(performance.now()), skip: why }); report.lastSkip = why; };
    warmProbe = () => {
      const chaptersOut = {};
      for (const [id, ch] of work) {
        let geometries = 0, geometryBytes = 0, textures = 0, texBytes = 0, materials = 0;
        const seen = new Set();
        for (const root of ch.roots) {
          root.traverse((o) => {
            const g = o.geometry;
            if (g && !seen.has(g)) { seen.add(g); if (!onGpu(g)) { geometries++; geometryBytes += bytesOf(g); } }
            for (const m of [].concat(o.material || [])) {
              if (!m || seen.has(m)) continue;
              seen.add(m);
              if (missingProgram(m)) materials++;
              for (const t of texturesOf(m, [])) if (!seen.has(t)) { seen.add(t); if (stale(t)) { textures++; texBytes += textureBytes(t); } }
            }
          });
        }
        chaptersOut[id] = { compiled: props === r.properties && ch.compiled && materials === 0,
          compileFailed: ch.compileFailure === 'rejected', compileTimedOut: ch.compileFailure === 'timeout', scanned: !ch.dirty, unitsRun: ch.units,
          warmed: { draws: ch.draws, bytes: ch.drawBytes, textures: ch.textures, textureBytes: ch.textureBytes },
          missing: { materials, geometries, bytes: geometryBytes, textures, textureBytes: texBytes } };
      }
      return {
        atRest: isAtRest(), restMs: restSince === null ? 0 : Math.round(performance.now() - restSince),
        warmDraws: !softwareGl,
        profile: { ...profile, msPerMB: Object.fromEntries(Object.entries(msPerByte).map(([k, v]) => [k, +(v * (1 << 20)).toFixed(2)])) },
        rescanMs, started: !firstRest,
        slices: report.slices, units: report.units, longestUnit: report.longestUnit,
        warmed: { draws: report.draws, bytes: report.drawBytes, textures: report.textures, textureBytes: report.textureBytes },
        chapters: chaptersOut,
        tasks: restWarmTasks.filter((t) => !t.done).map((t) => t.chapter || 'any'),
        lastSkip: report.lastSkip, log: report.log.slice(),
      };
    };

    function eligible(id, here, restMs) {
      // Even on conservative devices, prepare Purpose after the neighbours.
      if (id === 'final' || Math.abs(offset(id, here)) <= 1) return true;
      return P.far && (moved || restMs >= WARM_FAR_IDLE_MS);
    }
    function largeOk(id, here) {
      // Keep Owned's lazy hover atlas and conservative phones out of
      // large uploads at Mission, even on explicit rail intent.
      return performance.now() - lastLargeAt >= WARM_LARGE_GAP_MS
        && Math.abs(offset(id, here)) <= 1
        && (here !== RAIL_POS.mission || (id === 'final' && P === WARM_NORMAL));
    }
    /* A HOVERED OR FOCUSED CHAPTER OUTRANKS ADJACENCY. It is the one
       deliberate departure from `eligible` (A GOOD CITIZEN, above), and it
       is narrow on purpose: the visitor has SAID which chapter they are
       going to, so the "far chapters wait" rule — a rule about not guessing
       — has nothing left to protect. The walk still pays its own cost
       (the first unit of a far chapter may well be its compile, and that is
       the point: it is the one the flight is about to need).
       It does NOT override the start delay, the input quiet, the back-off,
       the slice budget or the large-texture rules — those are the machine's
       limits and a hover does not raise them. It is tried BEFORE the
       adjacency walk so that a chapter far away is not starved by a
       neighbour that is merely next door. */
    function intentPick(here) {
      if (warmIntent === null) return null;
      for (const id of INTENT_ROUTE[warmIntent] || []) {
        const ch = work.get(id);
        if (!ch || (ch.compiled && !ch.dirty)) continue;
        const unit = nextUnit(ch, { largeOk: largeOk(id, here) });
        // A NEGATIVE RANK cannot collide with rankOf()'s non-negative output,
        // so this entry always wins the slice it was picked for and no other
        // comparison in the loop has to know intent exists.
        if (unit) return { rank: -1, id, ch, unit };
      }
      // Nothing left to do for it: the intent is spent, and the queue goes
      // back to ordinary adjacency. Cleared HERE rather than in the wake so
      // that a chapter whose units run over several slices keeps its place.
      warmIntent = null;
      return null;
    }

    /** The most urgent work from `hereId`, within `room` (checked between
     *  chapter walks: a rescan's walk is time-sliced at chapter grain).
     *  `{ defer: true }` when the budget ran out mid-scan. */
    function pick(hereId, room = () => true, restMs = Infinity) {
      const here = pos(hereId);
      let best = null;
      let walked = 0;
      /* INTENT FIRST, and the walk is skipped entirely when it lands: rank -1
         is below every rankOf() there is, so the loop below could not
         displace it, and walking to prove that would spend the slice's room
         on the chapters the visitor did NOT ask for. */
      const intent = intentPick(here);
      if (!intent) {
        for (const [id, ch] of work) {
          if (ch.compileFailure || (ch.compiled && !ch.dirty)) continue;
          if (!eligible(id, here, restMs)) continue;
          if (ch.waitingLarge && !largeOk(id, here)) continue;
          const rank = rankOf(id, here);
          if (best && best.rank <= rank) continue;
          if (walked > 0 && ch.compiled && !room()) return best || { defer: true };
          const unit = nextUnit(ch, { largeOk: largeOk(id, here) });
          if (ch.compiled || unit) walked++;
          if (unit) best = { rank, id, ch, unit };
        }
      } else best = intent;
      for (const task of restWarmTasks) {
        // A promoted chapter outranks every task; those ranks are ≥ 2.5.
        if (intent) break;
        if (task.done || (task.chapter !== null && task.chapter !== hereId)) continue;
        const rank = task.chapter === null ? TASK_ANY_RANK : TASK_HERE_RANK;
        if (!best || rank < best.rank) best = { rank, task };
      }
      return best;
    }

    const idle = typeof window.requestIdleCallback === 'function'
      ? (fn) => window.requestIdleCallback(fn, { timeout: WARM_STARVE_MS })
      : (fn) => requestAnimationFrame(() => setTimeout(() => fn({ didTimeout: true, timeRemaining: () => 0 }), 0));
    /* A PENDING SLEEP, named so it can be cut short. Every `later()` in the
       queue is "the next slice is this far away, come back then" — and when
       the visitor points at a chapter, that wait is exactly what should not
       be served. One id at a time is all that is needed: the queue runs one
       sleep at a time by construction, so this can only ever REPLACE the
       pending one, never stack a second. */
    let laterTimer = null;
    const later = (ms) => {
      laterTimer = setTimeout(() => { laterTimer = null; idle(slice); }, ms);
    };
    /* WHICH CHAPTERS A HOVER MEANS. Owned and the Manifesto are the two
       branches under Purpose: their own chapters' geometry is not what a
       hover on them is asking for, so Purpose is named beside them and its
       units lead. Everything else is its own chapter. */
    const INTENT_ROUTE = { owned: ['final', 'owned'], manifesto: ['final'] };
    for (const id of CHAPTER_IDS) if (!INTENT_ROUTE[id]) INTENT_ROUTE[id] = [id];
    const markDirty = (ch) => { ch.dirty = true; ch.checkMaterials = true; ch.waitingLarge = false; };
    warmWake = (intent) => {
      for (const id of INTENT_ROUTE[intent] || []) {
        const ch = work.get(id);
        // Dirty, so a chapter already compiled is looked at again — this is
        // the visitor naming it, and the queue's own "compiled and clean"
        // skip is a statement about its OWN priorities, not theirs.
        if (ch) markDirty(ch);
      }
      // Cut the pending sleep and resume at the queue's ordinary cadence.
      // Not an immediate slice: `slice` still applies the input quiet, the
      // rest settle and the starve/back-off rules, so a hover cannot buy a
      // unit the machine was not going to run anyway.
      if (laterTimer !== null) { clearTimeout(laterTimer); later(WARM_POLL_MS); }
    };
    const markAllDirty = () => { for (const ch of work.values()) markDirty(ch); };

    function parkIfHidden() {
      if (!hidden() || typeof document.addEventListener !== 'function') return false;
      restSince = null;
      skip('hidden');
      document.addEventListener('visibilitychange', () => idle(slice), { once: true });
      return true;
    }

    /** Estimated ms for a unit on this machine (Infinity: unknown, unsplittable). */
    const estimate = (unit) => (unit.kind === 'compile' ? Infinity
      : (unit.bytes || 0) * (msPerByte[unit.kind] || 0));
    const report1 = (what, error) => reportPageError(`[journey-v6] rest-time GPU warming: ${what}`, error);

    function slice(deadline) {
      if (startupFailed || parkIfHidden()) return;
      syncContext();
      const now = performance.now();
      if (busy() || lost() || hidden()) { skip(lost() ? 'context lost' : hidden() ? 'hidden' : restBlocker()); restSince = null; later(WARM_POLL_MS); return; }
      // the visitor is doing something: wait (the rest itself goes on)
      if (inputAgo() < WARM_INPUT_QUIET_MS) { skip('input'); later(WARM_INPUT_QUIET_MS - inputAgo()); return; }
      const hereId = chapterAt(journey.progress).id;
      if (restSince === null || changedRest()) {
        restSince = now;
        restChapter = hereId;
        restWidth = visibleSize().width;
        restHeight = innerSize().height;
        restAspect = sceneApi.camera?.aspect;
        rescanMs = WARM_RESCAN_MS;
        // A new rest: anything created or swapped in since is looked for again.
        markAllDirty();
        for (const t of restWarmTasks) if (t.repeat && (t.chapter === null || t.chapter === hereId)) t.done = false;
      }
      const settleMs = firstRest ? WARM_START_MS : WARM_REST_MS;
      if (now - restSince < settleMs) { skip(firstRest ? 'starting' : 'settling'); later(settleMs - (now - restSince)); return; }
      if (profile.backoffMs > 0 && now - backoffFrom < profile.backoffMs) { skip('backing off'); later(profile.backoffMs - (now - backoffFrom)); return; }
      if (firstRest) { firstRest = false; homeId = hereId; }
      if (hereId !== homeId) moved = true;
      const starved = deadline.didTimeout || now - lastSliceAt >= P.starveMs;
      if (!starved && deadline.timeRemaining() < WARM_SLICE_MIN_MS) { skip('idle period spent'); idle(slice); return; }
      // the conservative profile's slower cadence: a timed-out idle callback
      // is not by itself a licence to run
      if (deadline.didTimeout && now - lastSliceAt < P.starveMs) { later(P.starveMs - (now - lastSliceAt)); return; }
      report.slices++;
      lastSliceAt = now;
      let pending = null, ran = 0, next = null, solo = false, slow = false;
      const budget = starved ? P.starveBudgetMs : Infinity;
      const left = () => (starved ? budget - (performance.now() - now) : deadline.timeRemaining() - 1);
      const room = () => (starved ? performance.now() - now < budget : deadline.timeRemaining() >= WARM_SLICE_MIN_MS);
      const restMs = now - restSince;
      while (!pending && !solo && (ran === 0 || room()) && (next = pick(hereId, room, restMs)) && !next.defer) {
        if (next.unit) {
          // THE BUDGET, first unit included: a slice's first draw is re-cut
          // to fit it; a later unit that will not fit waits for the next
          // slice; a unit that cannot be cut runs only as a slice of its own
          let est = estimate(next.unit);
          if (ran === 0 && next.unit.kind === 'draw' && est > left() && msPerByte.draw > 0) {
            const cap = Math.max(WARM_LEARN_BYTES / 2, Math.floor(Math.max(0, left()) / msPerByte.draw));
            const b = drawBatch(next.ch.roots, Math.min(P.drawBytes, cap), next.unit.deferred);
            if (b) { next.unit = { kind: 'draw', ...b }; est = estimate(next.unit); }
          }
          const isLarge = next.unit.kind === 'texture' && next.unit.bytes > WARM_LARGE_BYTES;
          if (est > left() || isLarge) {
            if (ran > 0) break;     // its own slice, next time
            solo = true;
          }
          if (isLarge) lastLargeAt = performance.now();
        }
        const t0 = performance.now();
        let what;
        if (next.task) {
          const task = next.task;
          what = `task:${task.chapter || 'any'}`;
          try {
            if (task.yieldAfter) solo = true;
            const result = task.fn(starved ? { didTimeout: true, timeRemaining: () => Math.max(0, left()) } : deadline);
            // "again": keep it and give the slice a breath, not a spin
            if (result === true) pending = new Promise((res) => setTimeout(res, WARM_POLL_MS));
            else if (result && typeof result.then === 'function') { task.done = true; pending = result; }
            else task.done = true;
          } catch (error) { task.done = true; console.warn('[journey-v6] rest warm task failed', error); report1('a rest task failed', error); }
        } else {
          what = `${next.unit.kind}:${next.id}`;
          try { pending = runUnit(next.ch, next.unit); } catch (error) {
            next.ch.compiled = true; next.ch.dirty = false;
            console.warn('[journey-v6] rest-time GPU warming skipped a chapter', error);
            report1(`skipped ${next.id}`, error);
          }
        }
        const ms = +(performance.now() - t0).toFixed(1);
        ran++; report.units++;
        if (next.unit) learn(next.unit.kind, next.unit.bytes, ms);
        if (ms > WARM_SLOW_UNIT_MS) slow = true;
        if (!report.longestUnit || ms > report.longestUnit.ms) report.longestUnit = { what, ms };
        note({ at: Math.round(t0), here: hereId, what, ms, starved, ...(solo ? { solo } : {}), ...(next.unit && next.unit.bytes ? { bytes: next.unit.bytes } : {}) });
      }
      /* THE BACK-OFF: a unit far over budget means this machine is paying
         more than the queue can see; the next slice waits, doubling, and
         the profile turns conservative. In-budget slices halve it again. */
      if (slow) {
        profile.slowUnits++;
        profile.backoffMs = Math.min(WARM_BACKOFF_MAX_MS, Math.max(1000, profile.backoffMs * 2));
        backoffFrom = performance.now();
        conservative(`slow unit (${report.longestUnit && report.longestUnit.what})`);
      } else if (ran > 0 && profile.backoffMs > 0) {
        profile.backoffMs = profile.backoffMs <= 1000 ? 0 : profile.backoffMs / 2;
      }
      if (next && next.defer) { idle(slice); return; }
      if (!next && !pending && !solo) {
        // Nothing missing from here. Look again at the next rest after a
        // flight, or after rescanMs of this one — doubling while nothing
        // turns up (a photo atlas lands, a remix bakes: found at the next).
        skip('nothing missing');
        if (ran > 0) rescanMs = WARM_RESCAN_MS;
        const wait = rescanMs;
        rescanMs = Math.min(WARM_RESCAN_MAX_MS, rescanMs * 2);
        markAllDirty();
        waitAtRest(performance.now(), wait);
        return;
      }
      report.lastSkip = null;
      if (pending) {
        Promise.resolve(pending)
          .catch((error) => report1('a compile or task promise rejected', error))
          .then(() => idle(slice));
      }
      else idle(slice);
    }
    // Drained: a cheap timer watches for a flight (which starts a new rest)
    // and, failing one, rescans after `wait`.
    function waitAtRest(since, wait = WARM_RESCAN_MS) {
      // Rail intent can also wake a drained queue during rescan back-off.
      laterTimer = setTimeout(() => {
        laterTimer = null;
        if (startupFailed || parkIfHidden()) return;
        if (busy() || hidden() || changedRest() || props !== r.properties) { restSince = null; skip(hidden() ? 'hidden' : restBlocker()); later(WARM_POLL_MS); }
        else if (performance.now() - since >= wait) idle(slice);
        else waitAtRest(since, wait);
      }, 250);
    }
    idle(slice);
  }
  state.ready = prepareGpu();
  if (!deferActivation) state.activate();

  console.info(
    '[journey-v6] grey-box ready — %d chapters, p %s, scroll %dpx, route %s',
    CHAPTERS.length, journey.progress.toFixed(3), Math.round(scroll.total), location.hash || '(none)',
  );

  return state;
}
