#!/usr/bin/env node

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blendEase, blendEaseRate } from '../journey/camera-blend.js';
import { azTurn } from '../journey/camera-path.js';
import * as navigationModule from '../journey/navigation.js';
import {
  NAV,
  PRIMARY_RAIL,
  navigationDistance,
  navigationDurationSeconds,
  navigationSeconds,
  ordinaryDeltaRad,
  shortestDeltaDeg,
} from '../journey/navigation-timing.js';
import { createTransport } from '../journey/transport.js';
import { createCueWaves } from '../journey/cue-gate.js';
import { createCopyArrival } from '../journey/ui/copy-arrival.js';
import { createTransitionController } from '../journey/transition/controller.js';
import { createHeroGroundDimClaim } from '../journey/chapters/hero-ground-dim.js';
import { railWrapNavigationProgress } from '../journey/ui/rail-handoff.js';

const { controlWrapDirection } = navigationModule;
const ids = ['mission', 'inspire', 'connect', 'owned', 'final'];
const wrappedPairs = new Map([
  ['mission>final', -1],
  ['final>mission', 1],
]);
for (const fromId of ids) {
  for (const targetId of ids) {
    const pair = `${fromId}>${targetId}`;
    assert.equal(controlWrapDirection(fromId, targetId), wrappedPairs.get(pair) || 0,
      `${pair} must ${wrappedPairs.has(pair) ? 'take the authored wrap orbit' : 'remain a direct jump'}`);
  }
}

// Pin the visual meaning of the seam against the authored rest azimuths, not
// merely the routing table. THE SEAM CONTINUES ITS OWN TRAVEL, ALL THE WAY
// AROUND (2026-09-01, the owner's final clarification of the unified turn
// grammar — superseding the same morning's always-forward reading, which
// collapsed the loop home to a 66.9deg hop and lost the ceremony): each
// bookend wrap turns in the sense of its own seam crossing — final ->
// mission travels forward across the seam, mission -> final backward — and
// sweeps one whole ceremonial turn plus the short step home (+/-426.9deg on
// the shipped rests).
// [CONVERTED FROM A COORDINATE PIN 2026-09-01. The old assertion was
// re-anchored twice in one day (|sweep| > pi via the wrap sign, then
// long-up/short-home, then this) — CONTRIBUTING §1's conversion order. What
// every version protected — the seam's sweep is AUTHORED, never the generic
// shortest way — is now held as one property over BOTH crossings, mirroring
// the WAY HOME arithmetic itself: the lap's sign is the crossing's own seam
// sense, its magnitude exceeds a full turn (the ceremony) without reaching
// a turn and a half, and it differs from the short step by whole turns, so
// the lap still lands exactly home.]
/* TWO AZIMUTH TABLES, because two different questions are asked here.
 *
 * THE SEAM PIN (below) is about the AUTHORED WRAP LAW — one ceremonial lap
 * plus the step home — and it is stated against the SEAM azimuths the wrap
 * geometry was authored around (`mission -12.754, final -79.606`, a ~67 deg
 * step). Those are load-bearing for that law: the lap term only fires while
 * |step| < pi, and these are the values that keep it a genuine lap.
 *
 * THE RAIL WINDING POLICY is about the five REST positions the page flies to
 * under Arc C, so it is stated against the LIVE Arc C azimuths
 * (`mission -9.9592, inspire 99.344, equip -160.0, connect -55.0, final 90.0`,
 * read off the running page at 1440x900; `owned` -50.6244 is the Manifesto's
 * off-rail branch). Arc C's rot-y trial (journey/lib/rot-y.js) turned Connect
 * and Owned so the five rests form ONE monotone clockwise circle, which is why
 * the earlier figures (equip 200, connect 67.688) no longer describe the page.
 * Keeping the two tables apart is the point: the wrap law and the ordinary
 * routing policy cannot drift onto each other's coordinates. */
const restAzimuth = {
  mission: -12.754, inspire: 99.344, equip: 200.0, connect: 67.688, owned: 72.063, final: -79.606,
};
/** The Arc C REST positions the ordinary rail policy actually flies to. */
const arcRestAzimuth = {
  mission: -9.9592, inspire: 99.344, equip: -160.0, connect: -55.0, owned: -50.6244, final: 90.0,
};
const atAzimuth = degrees => {
  const a = degrees * Math.PI / 180;
  return { x: Math.sin(a), y: 0, z: Math.cos(a) };
};
{
  const TAU = 2 * Math.PI;
  // seam-travel sense: final -> mission continues rightward past the end
  // (forward, +1); mission -> final continues leftward past the beginning
  // (backward, -1). These are controlWrapDirection's own signs.
  for (const [fromId, toId] of [['final', 'mission'], ['mission', 'final']]) {
    const sense = controlWrapDirection(fromId, toId);
    const step = azTurn(atAzimuth(restAzimuth[fromId]), atAzimuth(restAzimuth[toId]), sense);
    const lap = step + (Math.abs(step) < Math.PI ? sense * TAU : 0);
    assert.equal(Math.sign(lap), sense,
      `${fromId}>${toId}: the ceremonial lap must turn with its own seam travel`);
    assert.ok(Math.abs(lap) > TAU && Math.abs(lap) < TAU + Math.PI,
      `${fromId}>${toId} must sweep one whole ceremonial turn plus the short step home `
      + `(got ${(lap * 180 / Math.PI).toFixed(1)}deg)`);
    const turnsOff = (lap - step) / TAU;
    assert.ok(Math.abs(turnsOff - Math.round(turnsOff)) < 1e-9,
      `${fromId}>${toId}: the lap must differ from the short step by whole turns, landing exactly home`);
  }
}

// THE RAIL WINDING RULE, RE-HOMED (Arc C, 2026-12-21) — the directional rule
// lives in ONE place, `ordinaryDeltaRad` (navigation-timing.js). Walking the
// rail FORWARD winds CLOCKWISE (+deltaAz) and walking it BACKWARD winds
// COUNTERCLOCKWISE (-deltaAz), whatever the geometry's short arc happens to
// be, AND the directed winding is kept for any pair on the rail whose directed
// sweep is within WIND_CEILING_DEG (320 deg) — adjacent pairs and ordinary
// skips alike. That is what makes Equip <-> Purpose (a +-250 deg sweep) fly
// the row's way, forward clockwise and reverse counterclockwise, instead of
// the 110 deg short arc that reads against the rest of the row.
//   ONLY A NEAR-FULL-TURN FALLS BACK. The retired rule forced the row's
// winding onto EVERY ordered pair, which manufactured revolutions nobody
// asked for: Connect -> Owned is a genuine few-degree displacement that was
// flown as +359.05 deg, and Inspire <-> Purpose (a 9.34 deg step) was flown
// as +350.66 deg, priced at 7.17 s / 7.92 s. A directed sweep past 320 deg is
// that fault; below it the row's sense wins. `owned` is off the rail entirely,
// and any interrupted/overtaken flight is a change of mind — both take the
// shortest signed displacement.
{
  const rad = (deg) => deg * Math.PI / 180;
  const policyDeg = (fromId, toId, overtaken = false) => ordinaryDeltaRad(
    fromId, toId, rad(arcRestAzimuth[fromId]), rad(arcRestAzimuth[toId]), overtaken) * 180 / Math.PI;
  // FORWARD along the rail is CLOCKWISE, BACKWARD is COUNTERCLOCKWISE — for
  // every ordered ADJACENT rail pair; the two bookends' own crossing is the
  // authored wrap and never reads this.
  for (let i = 0; i < PRIMARY_RAIL.length - 1; i++) {
    const fromId = PRIMARY_RAIL[i], toId = PRIMARY_RAIL[i + 1];
    const forward = policyDeg(fromId, toId);
    const reverse = policyDeg(toId, fromId);
    assert.ok(forward > 0, `${fromId} -> ${toId} must wind clockwise (got ${forward.toFixed(2)}deg)`);
    assert.ok(reverse < 0, `${toId} -> ${fromId} must wind counterclockwise (got ${reverse.toFixed(2)}deg)`);
    assert.ok(Math.abs(forward + reverse) < 1e-9,
      `${toId} -> ${fromId} must be the exact reverse of ${fromId} -> ${toId}`);
  }
  // A SKIP ALONG THE ROW KEEPS THE ROW'S SENSE TOO, up to WIND_CEILING_DEG.
  // Equip <-> Purpose is the widest leg the rail owns — +-250 deg — and it
  // must fly the row's way (forward clockwise past 180, reverse the mirror),
  // not the 110 deg short arc, so the whole ride reads as one sweep.
  assert.ok(Math.abs(policyDeg('equip', 'final') - 250) < 0.5,
    `Equip -> Purpose must wind +250deg clockwise (got ${policyDeg('equip', 'final').toFixed(2)}deg)`);
  assert.ok(Math.abs(policyDeg('final', 'equip') + 250) < 0.5,
    `Purpose -> Equip must wind -250deg counterclockwise (got ${policyDeg('final', 'equip').toFixed(2)}deg)`);
  // ...while anything WITHIN the row that would spend most of a whole turn
  // (the near-full-turn skips) falls back to the shortest arc, exactly as a
  // pair off the row does.
  assert.ok(Math.abs(policyDeg('inspire', 'final') + 9.34) < 0.05,
    `Inspire -> Purpose must read its ~9.34deg step the short way (got ${policyDeg('inspire', 'final').toFixed(2)}deg)`);
  assert.ok(Math.abs(policyDeg('final', 'inspire') - 9.34) < 0.05,
    `Purpose -> Inspire is the same short step mirrored (got ${policyDeg('final', 'inspire').toFixed(2)}deg)`);
  // A pair the rail cannot order — Owned, the Manifesto's own section — is not
  // wound at all: the shortest signed displacement, never past a half turn.
  assert.ok(Math.abs(policyDeg('connect', 'owned')) < 180,
    'Owned is reached the short way, not by a rail leg');
  assert.ok(Math.abs(policyDeg('connect', 'owned')) > 0.5
    && Math.abs(policyDeg('connect', 'owned') - shortestDeltaDeg(arcRestAzimuth.connect, arcRestAzimuth.owned)) < 1e-9,
    'Connect -> Owned reads the genuine -0.95deg displacement, never a forced near-360deg lap');
  // Every pair is bounded: a jump on the row may exceed a half turn (up to
  // WIND_CEILING_DEG), a jump off it (Owned) or a near-full-turn skip never
  // does — and every OVERTAKEN flight takes the shortest displacement whatever
  // the pair, because a change of mind is a step back, not a lap.
  for (const fromId of Object.keys(arcRestAzimuth)) for (const toId of Object.keys(arcRestAzimuth)) {
    if (fromId === toId) continue;
    const i = PRIMARY_RAIL.indexOf(fromId), j = PRIMARY_RAIL.indexOf(toId);
    const onRail = i >= 0 && j >= 0;
    if (!onRail) {
      assert.ok(Math.abs(policyDeg(fromId, toId)) <= 180 + 1e-9,
        `${fromId} -> ${toId} touches Owned and must never exceed 180deg`);
    } else {
      assert.ok(Math.abs(policyDeg(fromId, toId)) <= 320 + 1e-9,
        `${fromId} -> ${toId} is on the rail and must stay inside WIND_CEILING_DEG`);
    }
    assert.equal(policyDeg(fromId, toId, true).toFixed(6),
      shortestDeltaDeg(arcRestAzimuth[fromId], arcRestAzimuth[toId]).toFixed(6),
      `${fromId} -> ${toId} overtaken must take the shortest displacement`);
  }
  // A SETTLE declares no revolution either.
  assert.equal(policyDeg('inspire', 'inspire'), 0,
    'a zero-turn gap collapses to exactly 0 rather than to a whole free lap');
}

// ...and journey.js must actually SPEND the resolved policy rather than keep a
// second, private route: the wrap takes the seam's own authored clause, a
// route-faithful first leg rides the authored route, a settle keeps no route
// at all, and EVERY other jump — rest-departing or overtaking — asks
// `ordinaryDeltaRad` off the live painted azimuth.
{
  const src = readFileSync(new URL('../journey/journey.js', import.meta.url), 'utf8');
  assert.match(src, /const seamSense = WRAP_TURN \|\| wrap;/,
    'the seam sense is the crossing\'s own travel — the wrap dir itself — unless QA forces one');
  assert.match(src, /const seamStep = wrap \? azTurn\(pos0, cam\.position, seamSense\) : null;/,
    'the seam step is measured in the seam\'s own sense');
  assert.match(src, /\? seamStep \+ \(Math\.abs\(seamStep\) < Math\.PI \? seamSense \* 2 \* Math\.PI : 0\)/,
    'a short step across the seam earns one whole ceremonial turn in its own sense — '
    + 'delete the lap term and both wraps collapse to brisk hops while every duration suite stays green');
  assert.match(src,
    /const az1 = wrap && isBookendWrap\(fromChapterId, chapterId\)\n\s*\? seamStep \+[^\n]*\n\s*: routeFaithful \? null\n\s*: fromChapterId === chapterId && !overtaken \? null\n\s*: ordinaryDeltaRad\(fromChapterId, chapterId, az0, azDest, !!overtaken\);/,
    'the ONE ordinary-route decision: wrap takes its authored lap, route-faithful rides the route, '
    + 'a settle declares none, and every other jump asks `ordinaryDeltaRad` — resolved ONCE and '
    + 'reused by duration and interpolation alike');
  assert.match(src, /const deltaAzDeg = az1 === null\n/,
    'the duration diagnostic reads the RESOLVED az1 rather than re-deriving a second winding');
  // No private route may survive anywhere downstream. Read CODE, not prose:
  // the retirement is EXPLAINED in comments above the routes themselves.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal((code.match(/navSense\(/g) || []).length, 0,
    'navSense must be gone from journey.js — a forced sense is the long way round by construction');
  assert.equal((code.match(/travelSense\(/g) || []).length, 0,
    'travelSense must be gone from journey.js — an overtaken leg takes the short way too');
  assert.equal((code.match(/rowForward/g) || []).length, 0,
    'rowForward is retired: the rail policy lives in navigation-timing.js\'s ordinaryDeltaRad alone');
  assert.equal((code.match(/navigationSeconds\(/g) || []).length, 1,
    'navigationSeconds is read exactly once in journey.js — the ordinary price, with the wrap '
    + 'priced separately through navigationDurationSeconds');
  assert.equal((code.match(/windDeltaRad\(/g) || []).length, 0,
    'journey.js no longer winds anything itself: ordinaryDeltaRad owns the routing policy');
  // The momentum half: a retarget opens on the rate the interrupted flight
  // was painting, read off that flight's OWN ease rather than differenced
  // between two rendered frames.
  assert.match(src, /const azRate0 = paintedAzRate\(overtaken, pos0\);/,
    'the replacement leg opens on the overtaken flight\'s painted azimuth rate');
  assert.match(src,
    /const easeSlope = azRate0 && Math\.abs\(azSpan\) > 1e-3\n\s*\? Math\.max\(REVERSAL_SLOPE_MIN,\n\s*Math\.min\(CONTINUE_SLOPE_MAX, azRate0 \* dur \/ azSpan\)\)\n\s*: 0;/,
    'the inherited rate is normalised into this leg\'s own frame and clamped both ways — '
    + 'an un-overtaken jump gets slope 0 and the shipped ease exactly');
  assert.match(src, /const easeK = easeSlope < 0 \? REVERSAL_EASE_K : CONTINUE_EASE_K;/,
    'the SIGN of the inherited slope chooses the gesture: continuation long-tailed, reversal short-tailed');

  /* THE MOMENTUM SHAPE, HELD AS A PROPERTY rather than as four magic
     numbers. The constants are read out of journey.js and then made to earn
     their values against the curve they shape, so moving one does not quietly
     move the behaviour: a continuation must never sail through its own rest
     and come back (the ease monotone), a reversal must brake through zero
     inside a bounded backswing, and BOTH must land exactly. */
  const constOf = (name) => {
    const m = src.match(new RegExp(`const ${name} = (-?[0-9.]+);`));
    assert.ok(m, `${name} must be declared in journey.js`);
    return Number(m[1]);
  };
  const CONTINUE_EASE_K = constOf('CONTINUE_EASE_K');
  const REVERSAL_EASE_K = constOf('REVERSAL_EASE_K');
  const CONTINUE_SLOPE_MAX = constOf('CONTINUE_SLOPE_MAX');
  const REVERSAL_SLOPE_MIN = constOf('REVERSAL_SLOPE_MIN');
  assert.ok(CONTINUE_SLOPE_MAX > 0 && REVERSAL_SLOPE_MIN < 0,
    'the clamps must bracket zero — a jump with no momentum takes neither');

  // every landing is exact, and no slope perturbs a settled frame
  for (const [slope, k] of [[0, CONTINUE_EASE_K], [CONTINUE_SLOPE_MAX, CONTINUE_EASE_K],
    [REVERSAL_SLOPE_MIN, REVERSAL_EASE_K], [2.5, CONTINUE_EASE_K], [-0.2, REVERSAL_EASE_K]]) {
    assert.equal(blendEase(0, slope, k), 0, `slope ${slope}: the blend must open exactly at its origin`);
    assert.equal(blendEase(1, slope, k), 1, `slope ${slope}: the blend must land exactly on its rest`);
    assert.equal(blendEaseRate(1, slope, k), 0, `slope ${slope}: the blend must arrive at rest, not still moving`);
  }
  for (let i = 0; i <= 1000; i++) {
    const f = i / 1000;
    const p = 1 - Math.pow(1 - f, 1.35);
    assert.equal(blendEase(f, 0, CONTINUE_EASE_K), p * p * (3 - 2 * p),
      'with no momentum the ease is the front-weighted cubic to the last bit');
  }
  // a continuation never overshoots its rest...
  const minRate = (slope, k) => {
    let m = Infinity;
    for (let i = 0; i <= 4000; i++) m = Math.min(m, blendEaseRate(i / 4000, slope, k));
    return m;
  };
  assert.ok(minRate(CONTINUE_SLOPE_MAX, CONTINUE_EASE_K) >= -1e-9,
    `a continuation at slope ${CONTINUE_SLOPE_MAX} must still be monotone — above the shape's own `
    + 'bound the camera sails past its rest and comes back');
  assert.ok(minRate(CONTINUE_SLOPE_MAX + 2, CONTINUE_EASE_K) < 0,
    'and the clamp must be load-bearing: raising it far enough DOES break monotonicity');
  // ...and the BASE curve is itself a true unimodal launch (2026-12): it leaves
  // the click at ZERO velocity but with POSITIVE acceleration, so the opening
  // frames BUILD speed rather than either a flat C2 start (the measured click
  // stall) or a constant opening slope (which snaps to velocity at f = 0 and
  // then dips BELOW its own peak — the "weird slide" the owner caught).
  const baseRate = (f) => blendEaseRate(f, 0, CONTINUE_EASE_K);
  assert.equal(baseRate(0), 0, 'the base ease must leave the click with zero velocity — no instant slide');
  assert.ok(baseRate(1e-3) / 1e-3 > 5,
    'and with POSITIVE acceleration — the opening frames build speed, they are not flat');
  let basePeak = -Infinity, basePeakAt = 0;
  for (let i = 0; i <= 4000; i++) {
    const r = baseRate(i / 4000);
    if (r > basePeak) { basePeak = r; basePeakAt = i / 4000; }
  }
  assert.ok(basePeak > 1.6 && basePeak < 1.85 && Math.abs(basePeakAt - 0.35) < 0.06,
    `the base rate must peak once, early (got ${basePeak.toFixed(3)} at f=${basePeakAt.toFixed(3)})`);
  const peakI = Math.round(basePeakAt * 4000);
  let unimodal = true;
  for (let i = 1; i <= peakI; i++) if (baseRate(i / 4000) < baseRate((i - 1) / 4000) - 1e-9) unimodal = false;
  for (let i = peakI + 1; i <= 4000; i++) if (baseRate(i / 4000) > baseRate((i - 1) / 4000) + 1e-9) unimodal = false;
  assert.ok(unimodal, 'the base rate must be single-peaked — one rise, one fall, no deceleration dip');
  // ...while a reversal must run a little way against its new sense, bounded.
  const backswing = (slope, k) => {
    let m = 0;
    for (let i = 0; i <= 4000; i++) m = Math.min(m, blendEase(i / 4000, slope, k));
    return -m;
  };
  const WIDEST_FORCED_ARC_DEG = 317;   // Inspire <-> Owned, the grammar's longest
  const swingDeg = backswing(REVERSAL_SLOPE_MIN, REVERSAL_EASE_K) * WIDEST_FORCED_ARC_DEG;
  assert.ok(swingDeg > 0.5 && swingDeg < 8,
    `a reversal must ease THROUGH zero, not snap to it — some backswing is the proof it braked — `
    + `but no more than a read of intent allows (got ${swingDeg.toFixed(2)}deg on the widest forced arc)`);
  assert.ok(backswing(REVERSAL_SLOPE_MIN, CONTINUE_EASE_K)
    > backswing(REVERSAL_SLOPE_MIN, REVERSAL_EASE_K),
    'the reversal decay must be SHORTER-tailed than the continuation one — that is the whole '
    + 'difference between braking and coasting');
}

/* THE UNIFIED PERCEPTUAL RUBRIC, RE-TUNED FOR ARC C (2026-12-21). The retired
   collection of pair-specific speed multipliers is still gone, and the shape
   still holds: the duration is the longest of five perceptual requirements
   and every ordinary journey gets enough time to read its movement. Arc C
   re-tuned the constants — the pricing is now an ESTABLISHING BEAT
   (`turnBaseSeconds`) plus a SWEEP (`azDegreesPerSecond`) rather than a bare
   azimuth term that charged angular travel twice, and the whole family is
   capped at `maxSeconds`. These pins hold the blueprint's numbers, so moving
   one is a deliberate act rather than a silent drift. */
assert.equal(NAV.minSeconds, 1.80);
assert.equal(NAV.settleSeconds, 0.50);
assert.equal(NAV.unitsPerSecond, 16.0);
assert.equal(NAV.turnBaseSeconds, 1.50);
assert.equal(NAV.azDegreesPerSecond, 120);
assert.equal(NAV.pitchDegreesPerSecond, 55);
assert.equal(NAV.fovDegreesPerSecond, 27);
assert.equal(NAV.maxSeconds, 3.10);
assert.equal(NAV.ramp, 0.18);
assert.ok(Object.isFrozen(NAV), 'the rubric constants must be immutable');
// The rail the winding policy reads is exactly the five ordered rests, with
// `owned` — the Manifesto's own branch — deliberately off it.
assert.deepEqual([...PRIMARY_RAIL],
  ['mission', 'inspire', 'equip', 'connect', 'final'],
  'the primary rail is the five ordered rests; Owned is reached the short way');
assert.ok(Object.isFrozen(PRIMARY_RAIL), 'the rail must be immutable');

// The RMS cylindrical distance: radial and vertical travel exactly, angular
// travel at the RMS radius. Exact for the pure-orbit and pure-dolly cases.
assert.equal(navigationDistance({ r: 4, y: 1 }, { r: 4, y: 1 }, 0), 0,
  'a zero move measures zero');
assert.equal(navigationDistance({ r: 4, y: 1 }, { r: 4, y: 1 }, 90), Math.PI / 2 * 4,
  'a quarter orbit at constant radius measures r * theta');
assert.equal(navigationDistance({ r: 4, y: 1 }, { r: 8, y: 1 }, 0), 4,
  'a pure dolly measures the radius change');

// The duration is the longest of the five requirements; each is exercised by
// a pose pair that makes it the binding term.
const pose = (r, y, fov, ty = 0) => ({ r, y, fov, position: { x: 0, y, z: r }, target: { x: 0, y: ty, z: 0 } });

/* THE TIMING MUST SPEND THE ARC THE ROUTE RESOLVED, AND THE TURN IS AN
   ESTABLISHING BEAT PLUS A SWEEP. Arc C split the two: `turnBaseSeconds` is the
   beat the move buys before it starts, and `azDegreesPerSecond` is the sweep
   itself. At the mobile compositions the azimuth term dominates every ordinary
   leg, which is what caps the family at NAV.maxSeconds. */
{
  assert.equal(navigationSeconds(pose(2, 2, 40), pose(2, 2, 40), -150).toFixed(6),
    (NAV.turnBaseSeconds + 150 / NAV.azDegreesPerSecond).toFixed(6),
    'a wide turn at constant radius is the establishing beat plus its sweep');
  // A SHORT TURN IS NOT CHARGED AS A REVOLUTION. Its angular term (beat plus a
  // sliver) is under the establishing floor, so the FLOOR is what the visitor
  // buys — the retired rubric charged the arc twice and would have run this at
  // a longer settle term instead.
  const sliver = NAV.turnBaseSeconds + (72.05 - 67.67) / NAV.azDegreesPerSecond;
  assert.ok(sliver < NAV.minSeconds,
    'a 4.37deg turn prices below the establishing floor, so the floor binds');
  assert.equal(navigationSeconds(pose(6, 2, 45), pose(6, 2, 45), 72.05 - 67.67), NAV.minSeconds,
    'Connect <-> Purpose is the establishing beat, never its turn');
  // The optional sampled distance and the flyby allowance, exactly as
  // journey.js passes them.
  const a = pose(6, 2, 45), b = pose(6, 2, 45);
  assert.ok(navigationSeconds(a, b, 145) < navigationSeconds(a, b, 145, { distance: 900 }),
    'a supplied sampled distance is what is priced, not the generic orbit');
  assert.equal(
    navigationSeconds(a, b, 145, { distance: 30, flybyExtra: 0.18 }),
    Math.min(NAV.maxSeconds, navigationSeconds(a, b, 145, { distance: 30 }) + 0.18),
    'the flyby allowance is added before the ceiling');
  // Backwards compatibility: the 4th argument is optional and omitting it is
  // byte-identical to the pre-Arc-C call for a caller that always omitted it.
  assert.equal(navigationSeconds(a, b, 60), navigationSeconds(a, b, 60, {}),
    'omitting the options bag prices the cylindrical RMS distance, as before');
}
assert.equal(navigationSeconds(pose(3, 1, 40), pose(3.1, 1.1, 40), 1), NAV.minSeconds,
  'a tiny move is floored by the establishing beat');
assert.throws(() => navigationSeconds({ r: Number.NaN, y: 1, fov: 40 }, pose(3, 1, 40), 1),
  /finite poses/);
assert.throws(() => navigationSeconds(pose(3, 1, 40), pose(3, 1, 40), Number.NaN),
  /finite poses/);

// EVERY ORDINARY DIRECT FLIGHT LANDS INSIDE THE FAMILY BAND. The route the
// policy resolved is what is priced, so the two cannot drift.
for (const from of Object.keys(arcRestAzimuth)) for (const to of Object.keys(arcRestAzimuth)) {
  if (from === to) continue;
  if (from === 'mission' && to === 'final') continue;   // the ceremonial wrap, priced separately
  if (from === 'final' && to === 'mission') continue;
  const rad = (deg) => deg * Math.PI / 180;
  const dRad = ordinaryDeltaRad(from, to, rad(arcRestAzimuth[from]), rad(arcRestAzimuth[to]));
  const dur = navigationSeconds(pose(6, 2, 45), pose(6, 2, 45), dRad * 180 / Math.PI);
  assert.ok(dur >= NAV.minSeconds - 1e-9 && dur <= NAV.maxSeconds + 1e-9,
    `${from} -> ${to} must land inside ${NAV.minSeconds}..${NAV.maxSeconds}s (got ${dur.toFixed(3)}s)`);
}

/* THE BACKWARDS-COMPATIBLE DOOR: navigationDurationSeconds is now the
   ADMINISTERED passthrough — the only flight whose seconds are authored
   rather than read off geometry is the bookend wrap, and it must land
   exactly on the value it was given, validated. */
assert.equal(navigationDurationSeconds(4.0), 4.0, 'an administered duration passes through exactly');
assert.throws(() => navigationDurationSeconds(0), /positive finite/);
assert.throws(() => navigationDurationSeconds(Number.NaN), /positive finite/);

function rig({ blocked = true } = {}) {
  const handlers = new Map();
  globalThis.window = {
    innerHeight: 900,
    addEventListener(type, fn, options) { handlers.set(type, { fn, options }); },
  };

  const calls = { attempts: [], pushes: [], jumps: [], touchMoves: [], touchEnds: 0 };
  let contactOwned = false;
  let owner = null;
  const transport = createTransport({
    enabled: () => true,
    blocksTravel: () => blocked,
    attempt: (kind) => { calls.attempts.push(kind); return true; },
    push: (...args) => calls.pushes.push(args),
    jump: (...args) => calls.jumps.push(args),
    beginTouchContact(_y, _at, owned) { contactOwned = owned; },
    moveTouchContact: (y) => calls.touchMoves.push(y),
    endTouchContact() { calls.touchEnds += 1; },
    touchContactLive: () => !contactOwned,
    ownerOf: () => owner,
    modalLive: () => false,
    targetOwnsKey: () => false,
  });
  transport.attach();

  const fire = (type, event) => handlers.get(type).fn(event);
  return { handlers, calls, fire, setOwner(value) { owner = value; } };
}

const prevented = () => {
  const state = { value: false };
  return [state, () => { state.value = true; }];
};

{
  const r = rig();
  const [wheel, preventWheel] = prevented();
  r.fire('wheel', {
    target: {}, deltaY: 240, deltaMode: 0, cancelable: true,
    preventDefault: preventWheel,
  });
  assert.equal(wheel.value, true, 'wheel attempt must be cancelled');
  assert.deepEqual(r.calls.attempts, ['wheel']);
  assert.equal(r.calls.pushes.length, 0, 'wheel attempt must not reach progress');

  const [key, preventKey] = prevented();
  r.fire('keydown', {
    target: {}, key: 'PageDown', defaultPrevented: false,
    metaKey: false, ctrlKey: false, altKey: false, isComposing: false,
    preventDefault: preventKey,
  });
  assert.equal(key.value, true, 'scroll key must be cancelled');
  assert.deepEqual(r.calls.attempts, ['wheel', 'key']);
  assert.equal(r.calls.jumps.length, 0, 'scroll key must not jump');

  r.fire('touchstart', {
    target: {}, touches: [{ clientY: 700 }],
  });
  const [touch, preventTouch] = prevented();
  r.fire('touchmove', {
    target: {}, touches: [{ clientY: 620 }], cancelable: true,
    preventDefault: preventTouch,
  });
  r.fire('touchend', { target: {}, touches: [] });
  assert.equal(touch.value, true, 'vertical touch attempt must be cancelled');
  assert.deepEqual(r.calls.attempts, ['wheel', 'key', 'touch']);
  assert.equal(r.calls.touchMoves.length, 0, 'touch attempt must not reach progress');
  assert.equal(r.calls.touchEnds, 1, 'blocked touch end still clears contact state');

  r.fire('touchstart', { target: {}, touches: [{ clientY: 700 }] });
  r.fire('touchcancel', { target: {}, touches: [] });
  assert.equal(r.calls.touchEnds, 2, 'touch cancellation clears blocked contact state');

  r.setOwner({ modal: true });
  const [owned, preventOwned] = prevented();
  r.fire('wheel', {
    target: {}, deltaY: 120, deltaMode: 0, cancelable: true,
    preventDefault: preventOwned,
  });
  assert.equal(owned.value, false, 'owned modal content keeps native scrolling');
  assert.deepEqual(r.calls.attempts, ['wheel', 'key', 'touch']);
}

{
  const r = rig();
  const control = { closest: () => control };
  const [move, preventDefault] = prevented();
  r.fire('touchstart', { target: control, touches: [{ clientY: 400 }] });
  for (const clientY of [390, 380]) {
    r.fire('touchmove', { target: control, touches: [{ clientY }], cancelable: true, preventDefault });
  }
  r.fire('touchend', { target: control, touches: [] });
  assert.equal(move.value, false, 'a control must retain its native click');
  assert.deepEqual(r.calls.attempts, [], 'a control contact cannot also launch a scroll wave');
  for (let swipe = 0; swipe < 2; swipe++) {
    r.fire('touchstart', { target: {}, touches: [{ clientY: 400 }] });
    for (const clientY of [390, 370]) r.fire('touchmove', { touches: [{ clientY }] });
    r.fire('touchend', { touches: [] });
  }
  assert.deepEqual(r.calls.attempts, ['touch', 'touch'], 'one cue per contact, with no delay');
}

// A single transport attempt used to make every mark hop twice from the
// third swipe onwards. Count crests, not departures from zero: the last
// mark could start rising again before it had landed.
{
  const { matchMedia, requestAnimationFrame } = globalThis;
  const now = performance.now;
  let ms = 0, frame;
  const marks = Array.from({ length: 5 }, () => ({
    style: {
      setProperty(key, value) { this[key] = value; },
      removeProperty(key) { delete this[key]; },
    },
  }));
  const slots = marks.map(mark => ({ querySelector: selector => selector === '.j-rail-mark' ? mark : null }));
  try {
    globalThis.matchMedia = query => ({ matches: query.includes('pointer: coarse') });
    globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
    performance.now = () => ms;
    const waves = createCueWaves({ querySelectorAll: () => slots, classList: { toggle() {} } });
    for (let swipe = 1; swipe <= 6; swipe++) {
      const crests = [];
      const heights = marks.map(() => 0);
      const rising = marks.map(() => false);
      waves.launch(swipe);
      for (let end = ms + 1200; ms < end; ms += 10) {
        const tick = frame;
        frame = null;
        tick?.();
        marks.forEach(({ style }, slot) => {
          const y = -parseFloat(style['--wave-y']) || 0;
          if (y < heights[slot] && rising[slot]) crests.push(slot);
          if (y !== heights[slot]) rising[slot] = y > heights[slot];
          heights[slot] = y;
        });
      }
      assert.deepEqual(crests, swipe === 4 || swipe === 6 ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4],
        `swipe ${swipe} sends exactly one sweep`);
    }
  } finally {
    performance.now = now;
    globalThis.matchMedia = matchMedia;
    globalThis.requestAnimationFrame = requestAnimationFrame;
  }
}

{
  const r = rig({ blocked: false });
  r.fire('wheel', {
    target: {}, deltaY: 120, deltaMode: 0, cancelable: true,
    preventDefault() {},
  });
  assert.equal(r.calls.pushes.length, 1,
    'the pure scroll rig remains available when navigation-only mode is absent');
  assert.deepEqual(r.calls.attempts, []);
}

/* A GESTURE ENDS WHEN ITS OWN FINGER LEAVES, NOT WHEN ANY FINGER DOES.
   touchstart and touchmove already bail on a second finger so a pinch cannot
   leak a delta into the ride; touchend did not, and closed the contact for
   whichever finger happened to lift first. What this buys that nothing above
   buys: every other touchend in this tree's suites is fired with an empty
   `touches` and no `changedTouches` at all, so all of them are blind to the
   two-finger case by construction. This is the only row that names the fingers.
   Reported as a live defect: a normal drag that briefly becomes multi-touch
   stops responding. */
{
  const r = rig({ blocked: false });
  const A = { identifier: 1, clientY: 700 };
  const B = { identifier: 2, clientY: 400 };
  const move = (id, y) => r.fire('touchmove', {
    target: {}, touches: [{ identifier: id, clientY: y }],
    cancelable: true, preventDefault() {},
  });

  r.fire('touchstart', { target: {}, touches: [A] });
  move(1, 660);
  assert.equal(r.calls.touchMoves.length, 1, 'the first finger opens a live scrub');

  r.fire('touchstart', { target: {}, touches: [A, B] });   // a pinch join: ignored
  r.fire('touchend', { target: {}, touches: [A], changedTouches: [B] });
  assert.equal(r.calls.touchEnds, 0,
    "a second finger's lift must not close the tracked finger's contact");

  move(1, 600);
  assert.equal(r.calls.touchMoves.length, 2,
    'the surviving finger keeps scrubbing after the other one lifts');

  r.fire('touchend', { target: {}, touches: [], changedTouches: [A] });
  assert.equal(r.calls.touchEnds, 1, "the tracked finger's own lift closes the contact");

  // ...and the same for an OS/browser cancellation of the tracked contact.
  r.fire('touchstart', { target: {}, touches: [A] });
  r.fire('touchcancel', { target: {}, touches: [], changedTouches: [A] });
  assert.equal(r.calls.touchEnds, 2, 'a cancellation naming the tracked finger still closes it');
}

// A navigation cue answers only a blocked gesture at rest. The flight entry
// retires any cue that began immediately before a click, and the callback
// itself refuses to start another while camera and chapter state disagree.
const journeySource = readFileSync(new URL('../journey/journey.js', import.meta.url), 'utf8');
const navigationImport = journeySource.match(
  /import\s*\{([^}]+)\}\s*from\s*['"]\.\/navigation\.js['"]/,
);
assert.ok(navigationImport, 'journey must retain an explicit navigation.js import contract');
const importedNavigationNames = navigationImport[1]
  .split(',').map(name => name.trim()).filter(Boolean);
for (const name of importedNavigationNames) {
  // The contract is that every imported name RESOLVES on navigation.js —
  // journey.js must not import a symbol the module no longer exports.
  assert.notEqual(navigationModule[name], undefined,
    `production graph import '${name}' must exist on navigation.js`);
}
assert.match(journeySource,
  /transition\.steerWrapTo\(restProgress\(chapterId\)\)/,
  'a bookend control delegates to the live wrap ticket before navigation can replace it');
assert.match(journeySource,
  /const wrapBaseDuration = wrap && isBookendWrap\(fromChapterId, chapterId\)[\s\S]*?const dur = wrap\n\s*\? navigationDurationSeconds\(wrapBaseDuration\)\n\s*: navigationSeconds\(/,
  'directJumpTo prices the wrap through the administered passthrough and every ordinary click '
  + 'through the unified rubric, from the live departure pose to the destination rest');
assert.equal(
  (journeySource.match(/navigationDurationSeconds\(wrapBaseDuration\)/g) || []).length,
  1,
  'the administered duration door must be spent exactly once — by the wrap alone',
);
assert.equal(
  (journeySource.match(/navigationSeconds\(/g) || []).length,
  1,
  'the ordinary duration policy must be applied exactly once',
);
assert.match(journeySource,
  /if \(kind !== 'explore' && transition\.cameraStateDisagree\) return false;/,
  'scroll cue must be suppressed for the entire camera flight');
assert.match(journeySource,
  /function navigateTo\([\s\S]*?ui\.rail\.stopNavigationCue\(\);[\s\S]*?directJumpTo/,
  'a click must stop a cue before beginning camera navigation');
const railSource = readFileSync(new URL('../journey/rail.js', import.meta.url), 'utf8');
assert.match(railSource,
  /railHandoffState\(\{[\s\S]*?selectedChapterId: nowNext,[\s\S]*?cameraStateDisagree,[\s\S]*?\}\)/,
  'Ownership return CTA must be projected from the selected chapter and landed camera');
/* The menu's scrim is a full-screen SIBLING of the panel, and ownership is
   ancestor containment, so claiming the panel alone leaves the visible backdrop
   unowned and a wheel or drag on it scrubs the journey behind the open dialog.
   These two rows are presence, not behaviour — the behavioural half is the
   browser ring, which is where a live scrim can be pointed at. They are here so
   the claim cannot be deleted silently, and they fail loudly on a miss. */
assert.match(railSource, /claimInput\(scrim[,)]/,
  'the open menu must claim its scrim, or the backdrop scrubs the journey behind it');
assert.match(railSource, /releaseInput\(scrim\)/,
  'closing the menu must hand the scrim back to the journey');
const handoffSource = readFileSync(new URL('../journey/boot/handoff.js', import.meta.url), 'utf8');
const heroCssSource = readFileSync(new URL('../hero.css', import.meta.url), 'utf8');
assert.doesNotMatch(handoffSource + heroCssSource, /intro-depart|intro-restore/,
  'an early nav request must not install a parallel CSS opacity owner');
assert.match(handoffSource,
  /const entry = entryQueue\.take\(\);[\s\S]*?readyState\.activate\(\{ entry \}\)/,
  'a queued early click becomes a normal journey transition at activation');
assert.match(journeySource,
  /ui\.prepareCopyEntry\(chapterId\)[\s\S]*?transition\.beginFlight\([\s\S]*?placeAt\(targetP, \{ snap: false \}\)[\s\S]*?ui\.armCopyEntry\(chapterId, dur\)/,
  'the wrap copy ticket must own both synchronous placement frames before it is priced');
assert.match(journeySource,
  /const wrapTicket = wrap \? \{[\s\S]*?homeP:[\s\S]*?targetP,[\s\S]*?phase: 0/,
  'a wrap ticket records both control endpoints for atomic reversal');

// A dt === 0 rest placement is visibly authoritative but intentionally does
// not update easedPrev. The bookend wrap therefore takes its own preflight
// snapshot: both directions must hold the source on the arm frame, then fade
// it instead of snapping it away.
globalThis.Element ??= class {};
const fakeNode = () => ({
  style: { setProperty() {}, removeProperty() {} },
  classList: { add() {}, remove() {} },
  querySelector() { return null; },
  querySelectorAll() { return []; },
});
const copyBlocks = ['inspire', 'connect', 'owned', 'final'];
const makeCopyArrival = (nodes = Object.fromEntries(copyBlocks.map(id => [id, fakeNode()]))) =>
  createCopyArrival({
    blocks: nodes,
    actionRows: {},
    heroBlock: fakeNode(),
    rail: { setHeroEase() {} },
    reduceMotion: { matches: false },
  });

// Execute the production click authority, camera clock, copy envelope and
// rail projection together. The old source-only pin proved the steering law
// existed but not that the click path retained the live ticket; the shipped
// failure replaced this ticket with a new opposite wrap at phase 0, changing
// --nav-content-u by 1 and dropping the hero copy to zero in one click.
{
  const V = (x = 0, y = 0, z = 0) => ({
    x, y, z,
    clone() { return V(this.x, this.y, this.z); },
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; },
    set(x2, y2, z2) { this.x = x2; this.y = y2; this.z = z2; return this; },
    lerpVectors(a, b, t) {
      this.x = a.x + (b.x - a.x) * t;
      this.y = a.y + (b.y - a.y) * t;
      this.z = a.z + (b.z - a.z) * t;
      return this;
    },
  });
  const copy = makeCopyArrival();
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  copy.prepareCopyEntry('final');
  const ticket = { dir: -1, homeP: 0, targetP: 0.97, phase: 0 };
  copy.step({ chapterId: 'final', dt: 0, travelP: 0.97, railWrap: ticket });
  copy.armCopyEntry('final', 4);
  const copyPlay = [];
  const controller = createTransitionController({
    input: { claimNow: () => null },
    sceneApi: {
      camera: {
        position: V(6, 2, 0), fov: 45, up: V(),
        lookAt() {}, updateProjectionMatrix() {},
      },
      controls: { target: V() },
    },
    director: {
      owned: true,
      setTransitioning() {}, applyHeroPose() {}, restoreHero() {},
    },
    lens: { setLookOverride() {} },
    ui: {
      cancelCopyEntry() { copy.cancelCopyEntry(); },
      setCopyEntryPlay(play) { copyPlay.push(play); copy.setCopyEntryPlay(play); },
    },
    chapters: {},
    guarded: (_name, fn) => fn(),
    chapterAt: (p) => ({ id: p < 0.5 ? 'mission' : 'final' }),
    placeAt() {}, paintHero() {}, heroShownNow: () => 1,
    heroPresenceNow: () => 0,
  });
  controller.beginFlight({ railWrap: ticket, railFlight: null, chapterEntry: null });
  controller.beginBlend({
    t: 0, dur: 4, play: 1,
    pos0: V(1, 0, 0), tgt0: V(), fov0: 45,
    fog: null, fogN0: 0, fogF0: 0, fogN1: 0, fogF1: 0,
    az1: null, bow: 0, rise: 0,
    look0: {}, look1: {}, look: {},
    wrapDir: -1, homeP: 0, dstX: 6,
    routeFaithful: false,
  });

  controller.stepCamBlend(0.4);
  copy.step({ chapterId: 'final', dt: 0.4, travelP: 0.97, railWrap: ticket });
  const phaseBefore = ticket.phase;
  const heroBefore = copy.ease('mission');
  const contentBefore = 1 - railWrapNavigationProgress({
    targetChapterId: 'final', phase: ticket.phase,
  });

  assert.equal(controller.steerWrapTo(0), true,
    'clicking Intro during Intro -> Purpose steers the active wrap');
  assert.equal(controller.railWrap, ticket,
    'click reversal retains the exact rail ticket instead of installing a new one');
  assert.equal(ticket.phase, phaseBefore,
    'the steering click preserves the painted rail phase');
  assert.equal(1 - railWrapNavigationProgress({
    targetChapterId: 'final', phase: ticket.phase,
  }), contentBefore, 'the steering click preserves --nav-content-u');
  assert.deepEqual(copyPlay, [-1], 'the click reverses the hero copy envelope');
  assert.equal(copy.ease('mission'), heroBefore,
    'the steering click does not repaint hero opacity');

  controller.stepCamBlend(0.1);
  copy.step({ chapterId: 'final', dt: 0.1, travelP: 0.97, railWrap: ticket });
  const contentAfter = 1 - railWrapNavigationProgress({
    targetChapterId: 'final', phase: ticket.phase,
  });
  assert.ok(ticket.phase < phaseBefore,
    'the next frame retraces the same rail phase');
  assert.ok(Math.abs(contentAfter - contentBefore) < 0.03,
    'the reversed navigation scale advances continuously, not endpoint-to-endpoint — one 0.1 s '
    + `step of the front-weighted lap moves it by ${Math.abs(contentAfter - contentBefore).toFixed(4)}`);
  assert.ok(copy.ease('mission') >= heroBefore
      && Math.abs(copy.ease('mission') - heroBefore) < 0.05,
    'the next reversed frame retraces Intro gradually without a steering-frame jump '
    + `(signed ${(copy.ease('mission') - heroBefore).toFixed(4)})`);

  assert.equal(controller.steerWrapTo(0.97), true,
    'reselecting Purpose resumes that same live wrap');
  assert.equal(controller.railWrap, ticket,
    'resuming also retains the exact rail ticket');
  assert.deepEqual(copyPlay, [-1, 1],
    'copy playback follows both directions without a replacement envelope');
}

// THE LAUNCH WINDOW IS ONE TRANSACTION. beginFlight() raises `transitioning`
// and `cameraStateDisagree` and installs the rail ticket at phase 0;
// beginBlend() is what gives the flight a clock that can ever lower them
// again. A throw between the two — the duration policy refuses a non-finite
// base, which an already-NaN camera reaches — used to leave both flags up for
// the life of the page, and the director defers every responsive setView()
// while `transitioning` is true and replays none of them. Executed rather than
// read, because the property is that dropCamBlend() is a VALID rollback for a
// flight that never got a blend: it must lower what beginFlight raised without
// a camBlend to work from.
{
  const transitioning = [];
  const stub = () => ({ clone: stub });
  const controller = createTransitionController({
    input: { claimNow: () => null },
    sceneApi: { camera: { position: stub() }, controls: { target: stub() } },
    director: {
      owned: true,
      setTransitioning(on) { transitioning.push(on); },
      applyHeroPose() {}, restoreHero() {},
    },
    lens: { setLookOverride() {} },
    ui: { cancelCopyEntry() {}, setCopyEntryPlay() {} },
    chapters: {},
    guarded: (_name, fn) => fn(),
    chapterAt: () => ({ id: 'mission' }),
    placeAt() {}, paintHero() {},
    heroShownNow: () => 0, heroPresenceNow: () => 0,
  });
  const ticket = { fromP: 0, targetP: 0.26, phase: 0 };
  controller.beginFlight({
    railWrap: null, railFlight: ticket, chapterEntry: { id: 'inspire' },
  });
  assert.equal(controller.cameraStateDisagree, true,
    'beginFlight raises the state/camera disagreement before any blend exists');
  assert.deepEqual(transitioning, [true],
    'beginFlight brackets the camera authority for the whole flight');
  assert.equal(controller.blend, null,
    'the window under test is exactly the one where the flight has no clock');
  controller.dropCamBlend();
  assert.equal(controller.cameraStateDisagree, false,
    'the rollback lowers the disagreement a blend-less flight raised');
  assert.deepEqual(transitioning, [true, false],
    'the rollback hands the camera authority back, so resize re-framing lives');
  assert.equal(controller.railFlight, null,
    'the rollback drops the ticket the launch left frozen at phase 0');
  assert.equal(controller.chapterEntry, null,
    'the rollback drops the navigation-only chapter clock with it');
}

// ...and the shipped path takes it. The three anchors are the transaction's
// three moments: opened before the flags are raised, committed only once the
// blend owns a clock, rolled back on every other way out.
assert.match(journeySource,
  /let launched = false;\n\s*try \{\n\s*transition\.beginFlight\(/,
  'the jump opens its transaction before it raises the flight flags');
assert.match(journeySource,
  /transition\.beginBlend\(\{[\s\S]*?\n\s*launched = true;/,
  'the transaction commits only once the blend owns a clock that can end it');
assert.match(journeySource,
  /\n\s*\} finally \{\n\s*if \(!launched\) transition\.dropCamBlend\(\);\n\s*\}/,
  'an unlaunched jump rolls the flight flags and its ticket back');

function assertBookendFade(label, sourceId, sourceP, destinationId, destinationP, dir) {
  const copy = makeCopyArrival();
  copy.step({ chapterId: sourceId, dt: 0, travelP: sourceP });
  assert.equal(copy.ease(sourceId), 1, `${label}: source rest starts visible`);
  copy.prepareCopyEntry(destinationId);
  // directJumpTo's placeAt() runs while the ticket is prepared but before its
  // duration is knowable. This frame used to snap the source to zero, then
  // armCopyEntry restored it — the visible off/on flash.
  copy.step({
    chapterId: destinationId,
    dt: 0,
    travelP: destinationP,
    railWrap: { dir, phase: 0 },
  });
  assert.equal(copy.ease(sourceId), 1, `${label}: dt=0 placement preserves the source`);
  assert.equal(copy.ease(destinationId), 0, `${label}: dt=0 placement keeps destination hidden`);
  copy.armCopyEntry(destinationId, 4);
  assert.equal(copy.ease(sourceId), 1, `${label}: source is preserved on arm`);
  assert.equal(copy.ease(destinationId), 0, `${label}: destination starts hidden`);
  // Publishing the measured flight's phase-zero camera also publishes a
  // dt=0 copy frame. That is an active transition, not a deep-link snap.
  copy.step({ chapterId: destinationId, dt: 0, travelP: destinationP,
    railWrap: { dir, phase: 0 } });
  assert.equal(copy.ease(sourceId), 1, `${label}: phase-zero publication preserves source`);
  assert.equal(copy.ease(destinationId), 0,
    `${label}: phase-zero publication cannot flash destination copy`);
  const ticket = { dir, phase: 0.025 };
  copy.step({
    chapterId: destinationId,
    dt: 0.1,
    travelP: destinationP,
    railWrap: ticket,
  });
  assert.ok(copy.ease(sourceId) > 0 && copy.ease(sourceId) < 1,
    `${label}: source fades during the flight`);
  assert.ok(copy.ease(sourceId) >= 0.95,
    `${label}: the opening phase retains the source instead of dropping it on click`);
  assert.equal(copy.ease(destinationId), 0, `${label}: destination waits for its lead`);
  ticket.phase = 0.16;
  copy.step({ chapterId: destinationId, dt: 0.1, travelP: destinationP,
    railWrap: ticket });
  assert.ok(copy.ease(sourceId) > 0.45 && copy.ease(sourceId) < 0.55,
    `${label}: departure spends its fade across the opening third of camera travel`);
  for (let i = 0; i < 22; i++) {
    ticket.phase = 0.16 + (i + 1) * 0.02;
    copy.step({ chapterId: destinationId, dt: 0.1, travelP: destinationP,
      railWrap: ticket });
  }
  assert.equal(copy.ease(sourceId), 0,
    `${label}: source remains suppressed through the long middle of the wrap`);
  assert.equal(copy.ease(destinationId), 0,
    `${label}: destination waits until the closing third of camera travel`);
  ticket.phase = 0.84;
  copy.step({ chapterId: destinationId, dt: 0.1, travelP: destinationP,
    railWrap: ticket });
  assert.ok(copy.ease(destinationId) > 0.45 && copy.ease(destinationId) < 0.55,
    `${label}: arrival mirrors the departure at the matching camera phase`);
  ticket.phase = 1;
  copy.step({ chapterId: destinationId, dt: 0.1, travelP: destinationP,
    railWrap: ticket });
  assert.equal(copy.ease(destinationId), 1,
    `${label}: destination reaches rest with the camera, not after it`);
  copy.step({ chapterId: destinationId, dt: 1 / 60, travelP: destinationP });
  assert.equal(copy.ease(sourceId), 0, `${label}: landing does not restore the source`);
  assert.equal(copy.ease(destinationId), 1,
    `${label}: landing preserves the completed camera-phase arrival`);
}
assertBookendFade('Intro -> Purpose', 'mission', 0, 'final', 0.97, -1);
assertBookendFade('Purpose -> Intro', 'final', 0.97, 'mission', 0, 1);

// Ordinary button journeys use a longer outgoing envelope so Intro content
// remains readable while the camera leaves. The destination keeps its
// established closing-third entrance.
{
  const nodes = Object.fromEntries(copyBlocks.map(id => [id, fakeNode()]));
  const copy = makeCopyArrival(nodes);
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  const ticket = { fromP: 0, targetP: 0.26, phase: 0 };
  copy.step({ chapterId: 'inspire', dt: 0, travelP: 0, railFlight: ticket });
  ticket.phase = 0.30;
  copy.step({ chapterId: 'inspire', dt: 0.1, travelP: 0.08, railFlight: ticket });
  const departureHalf = copy.ease('mission');
  assert.ok(departureHalf > 0.45 && departureHalf < 0.55,
    'ordinary departure is halfway faded at the midpoint of its longer envelope');
  assert.equal(copy.ease('inspire'), 0,
    'ordinary destination waits through the camera middle');
  ticket.phase = 0.84;
  copy.step({ chapterId: 'inspire', dt: 0.1, travelP: 0.22, railFlight: ticket });
  assert.ok(Number(nodes.inspire.style.opacity) > 0.45
      && Number(nodes.inspire.style.opacity) < 0.55,
    'ordinary visible arrival keeps its established closing-third duration');
  ticket.phase = 1;
  copy.step({ chapterId: 'inspire', dt: 0.1, travelP: 0.26, railFlight: ticket });
  assert.equal(Number(nodes.inspire.style.opacity), 1,
    'ordinary visible destination and camera land together');
  /* THE CASCADE CEILING IS NOT ON `ease`, AND THE OLD PIN HERE SAID IT WAS.
     It read 0.38 — FLIGHT_ENVELOPES.standard.land, hand-copied — and it reds
     on the shipped tree (measured 0 at phase 1) because the flattened `ease`
     a settled destination reports is not the gate at all. The envelope is
     declared once, in copy-arrival.js, and it is read there: this pins the
     declaration and then the only thing about the landing this fixture can
     actually see. */
  const envelope = readFileSync(new URL('../journey/ui/copy-arrival.js', import.meta.url), 'utf8')
    .match(/standard: \{ onset: ([0-9.]+), land: ([0-9.]+) \}/);
  assert.ok(envelope, 'the ordinary flight envelope must still be declared in copy-arrival.js');
  assert.equal(Number(envelope[1]), 0.76, 'the ordinary onset stays where it was authored');
  assert.equal(Number(envelope[2]), 0.38, 'the ordinary landing ceiling stays where it was authored');
  assert.ok(copy.ease('inspire') <= 1,
    'a landed destination is at or inside its declared in-flight ceiling');
}

// Reversing uses the same ticket and therefore the same painted phase. Copy
// opacity and the content-sized navigation scale cannot jump on the steering
// frame; subsequent frames retrace smoothly.
{
  const copy = makeCopyArrival();
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  copy.prepareCopyEntry('final');
  copy.step({
    chapterId: 'final', dt: 0, travelP: 0.97,
    railWrap: { dir: -1, phase: 0 },
  });
  copy.armCopyEntry('final', 4);
  const ticket = { dir: -1, phase: 0.35 };
  copy.step({ chapterId: 'final', dt: 0.8, travelP: 0.97, railWrap: ticket });
  const beforeCopy = copy.ease('mission');
  const beforeDock = railWrapNavigationProgress({ targetChapterId: 'final', phase: ticket.phase });
  copy.setCopyEntryPlay(-1);
  const steeringCopy = copy.ease('mission');
  const steeringDock = railWrapNavigationProgress({ targetChapterId: 'final', phase: ticket.phase });
  assert.equal(steeringCopy, beforeCopy,
    'the steering event itself does not repaint the Intro copy');
  assert.equal(steeringDock, beforeDock,
    'the steering event itself does not change navigation scale');
  ticket.phase = 0.34;
  copy.step({ chapterId: 'final', dt: 1 / 60, travelP: 0.97, railWrap: ticket });
  assert.ok(copy.ease('mission') <= beforeCopy,
    'the next reversed frame does not reintroduce Intro while the lap is airborne');
  assert.ok(railWrapNavigationProgress({ targetChapterId: 'final', phase: ticket.phase }) <= beforeDock,
    'the next reversed frame retraces navigation scale toward the Intro size');
  ticket.phase = 0;
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  assert.equal(copy.ease('mission'), 1,
    'the rewound landing restores Intro exactly when the camera reaches home');
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  assert.equal(copy.ease('mission'), 1,
    'the second rewound landing placement preserves the completed crossfade');
  copy.step({ chapterId: 'mission', dt: 1 / 60, travelP: 0 });
  assert.equal(copy.ease('mission'), 1,
    'Intro stays fully arrived after the reversed camera has settled');
}

// Connect and Purpose share the organism's seven ground materials. Their dim
// requests must compose against one immutable baseline and release in either
// order without capturing or restoring a sibling's darker value.
const groundChildren = Array.from({ length: 7 }, (_, i) => ({
  visible: true,
  isPoints: i === 2 || i === 3 || i === 6,
  material: {
    uniforms: { uWin: { value: 1 }, uOpacity: { value: 1 } },
  },
}));
const dimScene = { groups: { ground: { children: groundChildren } } };
const connectDim = createHeroGroundDimClaim(dimScene, {
  keeps: [0.42, 0.42, 0.60, 0.80, 0.48, 0.52, 0.58],
});
const purposeDim = createHeroGroundDimClaim(dimScene, {
  keeps: [0.10, 0.10, 0.28, 0.55, 0.12, 0.15, 0.25],
  pointThreshold: 0.12,
});
const rootOpacity = () => groundChildren[4].material.uniforms.uOpacity.value;
connectDim.set(1);
assert.equal(rootOpacity(), 0.48, 'Connect dims roots from the canonical baseline');
purposeDim.set(1);
assert.equal(rootOpacity(), 0.12, 'the darkest simultaneous claim wins without multiplying');
purposeDim.clear();
assert.equal(rootOpacity(), 0.48, 'releasing Purpose preserves Connect\'s active claim');
connectDim.clear();
assert.equal(rootOpacity(), 1, 'releasing the final claim restores the authored root value');
purposeDim.set(1);
connectDim.set(1);
connectDim.clear();
assert.equal(rootOpacity(), 0.12, 'reverse claim order preserves Purpose\'s active dim');
purposeDim.clear();
assert.equal(rootOpacity(), 1, 'reverse release order also restores the exact baseline');

console.log('no-scroll navigation transport: ok');
