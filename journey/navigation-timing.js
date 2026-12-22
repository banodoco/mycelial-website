/* Button-led camera pacing — ONE perceptual rubric for ordinary navigation.
 *
 * Hannah, 2026-08-15: "do we have some concept of, like, the terminal
 * velocity? You know, the natural velocity to go from one section to
 * another." A jump is a CAMERA move, so its price is read off the camera's
 * own geometry rather than off a per-pair multiplier table: how far the eye
 * travels (cylindrical RMS distance: radial, vertical and angular at the
 * changing radius) against one brisk metres-per-second, floored by the
 * slowest of the three ANGULAR channels a turn is actually read on —
 * azimuth, view pitch, FOV — and never shorter than one establishing beat.
 *
 * The retired form was a collection of pair-specific speed multipliers over
 * each leg's authored base duration (DEFAULT_NAVIGATION_SPEED 0.45,
 * MIN_NAVIGATION_SECONDS 2.6, and the route/direction rows). That priced the
 * SAME motion differently depending on which chapter it happened to be
 * between, and it priced a forced long way round as if it were the short
 * way. The rubric below prices the path the camera actually flies.
 *
 * PRESERVATION EXCEPTION. The two bookend wraps (Mission <-> Purpose) are a
 * single authored ceremony — one lap plus the step home, with its own
 * furniture choreography — so their base seconds are passed through
 * unchanged and the geometry here is never consulted for them. Their rubric
 * value is still computable (navigationSeconds), just not played.
 */
export const NAV = Object.freeze({
  minSeconds: 1.80,          // even a short hop has to establish its destination
  settleSeconds: 0.50,       // the hand-over beat every arrival owns
  unitsPerSecond: 16.0,      // brisk linear travel, world units / s
  /* ESTABLISHING BEAT + TURN ALLOWANCE (Arc C, 2026-12-21). The retired
     rubric charged angular travel twice — once through the RMS distance and
     once through a bare `|deltaAz| / speed` term — and the larger of the two
     won, so a 145 deg pass at Purpose's own radius paid for the same arc two
     ways and landed at 3.36 s. The two constants below split that price the
     way the visitor reads the move: `turnBaseSeconds` is the beat the turn
     buys before it starts (a real camera move has a moment of settling into
     the new heading) and `azDegreesPerSecond` is the sweep itself at a
     comfortably under-half-turn-per-second rate. 145 deg therefore prices at
     1.50 + 145/120 = 2.71 s before any flyby allowance. */
  turnBaseSeconds: 1.50,     // the establishing beat every turned move buys
  azDegreesPerSecond: 120,   // average azimuth ceiling — big turns must not whip
  pitchDegreesPerSecond: 55, // aerial <-> under-cap pitch changes
  fovDegreesPerSecond: 27,   // sudden lens changes
  /* THE ORDINARY CEILING. Every direct flight is capped here so the family
     keeps one tempo band; the bookend wrap is NOT priced by this rubric (it
     is passed through navigationDurationSeconds untouched). */
  maxSeconds: 3.10,
  ramp: 0.18,                // the shared trapezoid (lib/ease.js RAMP)
});

/** Signed shortest angular displacement from `from` to `to`, in degrees,
 *  on [-180, +180]. THE ONE route decision for ordinary jumps: resolved
 *  once, then used for the duration, the interpolation and any diagnostic.
 *  A forced long way round is never a per-pair special case any more —
 *  Equip -> Connect used to spin +227.67deg where -132.33deg is the same
 *  arrival. */
export function shortestDeltaDeg(from, to) {
  return ((to - from + 540) % 360 + 360) % 360 - 180;
}

/** The two bookend wraps are the only moves that keep an authored route:
 *  Mission <-> Purpose crosses the rail's hidden seam on a full ceremonial
 *  lap. navSense/controlWrapDirection in navigation.js own that clause;
 *  this is the same pair, stated where the timing reads it. */
export function isBookendWrap(fromId, toId) {
  return (fromId === 'mission' && toId === 'final')
    || (fromId === 'final' && toId === 'mission');
}

/* ---- THE PRIMARY RAIL, AND THE ONE ROUTING POLICY (Arc C, 2026-12-21) ----
   `owned` is deliberately NOT on this rail. It is the Manifesto's own
   chapter — a branch off Connect that the row does not order — so a jump
   touching it has no row sense to force and keeps the geometry's short way.

   The rule is ONE half-turn-sized guard over the row's own winding, not a
   pair-by-pair table. Walking the rail FORWARD winds CLOCKWISE and walking
   it BACKWARD winds COUNTERCLOCKWISE — the single uninterrupted sweep the
   five rests are authored around — and an ordinary jump keeps that directed
   arc whenever it is no more than `WIND_CEILING_DEG` (320 deg) the long way,
   so every adjacent pair AND every ordinary skip along the row flies the way
   the row is read (Equip <-> Purpose, a +-250 deg sweep, is the one skip big
   enough to need it, and it now winds CW forward / CCW reverse, crisply
   capped by NAV.maxSeconds).

   ONLY A NEAR-FULL-TURN FALLS BACK TO SHORTEST. The retired rule forced the
   row's winding onto EVERY ordered pair, which manufactured revolutions
   nobody asked for: mobile Connect -> Owned is a genuine -0.95 deg
   displacement and was flown as +359.05 deg, and Inspire -> Purpose (a
   9.34 deg step on the rail's own geometry) was flown as +350.66 deg, priced
   at 7.17 s / 7.92 s. Both are the same fault — a wind that would spend most
   of a whole turn to travel a few degrees — so the guard is stated where the
   arc is: a directed sweep past 320 deg is a silly spin, and that jump (and
   only that jump) takes the shortest signed displacement instead. */
export const PRIMARY_RAIL = Object.freeze([
  'mission', 'inspire', 'equip', 'connect', 'final',
]);

/** The directed sweep past which a jump stops winding and takes the shortest
 *  way instead. 320 deg leaves the entire authored row — whose widest leg is
 *  Equip <-> Purpose at +-250 deg — winding the row's way, and catches only
 *  the near-full-turn skips (Inspire <-> Purpose, Connect <-> Owned) that
 *  would otherwise fly 350-359 deg to arrive a few degrees away. */
export const WIND_CEILING_DEG = 320;

/** The signed azimuth displacement, in RADIANS, an ordinary jump should
 *  fly: the row's directed winding for any pair on the primary rail whose
 *  directed sweep is within WIND_CEILING_DEG (forward clockwise, backward
 *  counterclockwise), the shortest signed arc for anything else — a jump
 *  touching `owned` (deliberately off the rail), a near-full-turn skip, and
 *  any interrupted/overtaken flight. THE ONE route decision —
 *  interpolation, duration and diagnostics all read this one value. */
export function ordinaryDeltaRad(fromId, toId, fromAz, toAz, overtaken = false) {
  const i = PRIMARY_RAIL.indexOf(fromId);
  const j = PRIMARY_RAIL.indexOf(toId);
  if (!overtaken && i >= 0 && j >= 0) {
    const directed = windDeltaRad(fromAz, toAz, j > i);
    if (Math.abs(directed) * 180 / Math.PI <= WIND_CEILING_DEG) return directed;
  }
  return shortestDeltaDeg(fromAz * 180 / Math.PI, toAz * 180 / Math.PI) * Math.PI / 180;
}

/* ================================================================
   THE DIRECTIONAL WINDING RULE (restored 2026-12-21)
   ================================================================
   ONE home for the sense of an ORDINARY jump, read off rail order rather
   than off the shortest arc. Part A (2026-12-21) made every ordinary jump
   take `shortestDeltaDeg` — the geometry's own short way — and in doing so
   it flipped the legibility the visitor navigates by: walking the nav row
   left to right, the camera came back round the other way wherever the
   short arc happened to run backwards (Equip 200.00 -> Connect 67.67 is
   -132.33 deg the short way, and Purpose 72.05 -> Equip 200.00 is
   +127.95), and the ride read as two gears instead of one.

   THE RULE. Walking the rail FORWARD (toIndex > fromIndex) always winds
   CLOCKWISE in the repo's cylindrical convention, and walking it BACKWARD
   always winds COUNTERCLOCKWISE — the single uninterrupted sweep the five
   rests were authored around:

       Intro   -12.75 -> Inspire  99.34   +112.10   (clockwise)
       Inspire  99.34 -> Equip   200.00   +100.66   (clockwise)
       Equip   200.00 -> Connect  67.67   +227.67   (clockwise, past 360)
       Connect  67.67 -> Purpose  72.05   +  4.37   (clockwise)

   and the mirror of each on the way home. The four angular gaps are the
   "winding direction" the felt-navigation pass was built on; the two
   twenty-degree-scale gaps (Equip/Connect 227.67 deg, Connect/Purpose
   4.37 deg) are why `azDegreesPerSecond` is what it is — see NAV above.

   IDENTICAL AZIMUTHS DECLARE NO WINDING. `raw` is taken modulo a whole
   turn, so a destination that shares the departure's azimuth reads 0 (or a
   whole turn) rather than an arbitrary sense: both are collapsed to exactly
   zero, because a jump that travels no azimuth must not spend 360 deg of
   spin to arrive where it already stood.

   THE BOOKEND WRAP IS NOT PRICED HERE. Mission <-> Purpose crosses the
   rail's hidden seam on its own ceremonial lap and keeps its authored
   route (journey.js's WAY HOME block); its sense is the seam crossing's
   own, not the row's. `isBookendWrap` is the pair, stated once. */
export function windDeltaRad(fromAz, toAz, clockwise) {
  const TAU = 2 * Math.PI;
  const raw = clockwise
    ? ((toAz - fromAz) % TAU + TAU) % TAU
    : ((fromAz - toAz) % TAU + TAU) % TAU;
  if (raw < 1e-4 || TAU - raw < 1e-4) return 0;
  return clockwise ? raw : -raw;
}

const DEG = Math.PI / 180;
const isFinitePose = (p) => p && Number.isFinite(p.r) && Number.isFinite(p.y) && Number.isFinite(p.fov);

/** Cylindrical camera distance for a move that turns by `deltaAzDeg`:
 *  radial and vertical travel exactly, angular travel at the RMS radius
 *  (exact for a linear radius ramp, within a few percent of a spiral). */
export function navigationDistance(a, b, deltaAzDeg) {
  const theta = deltaAzDeg * DEG;
  const rRms = Math.sqrt((a.r * a.r + a.r * b.r + b.r * b.r) / 3);
  return Math.hypot(b.r - a.r, b.y - a.y, rRms * theta);
}

/** The view pitch of a pose, in degrees — how far above the eye the aim sits.
 *  Read off position/target rather than off a stored angle, so a caller may
 *  pass a fractional pose (interrupted flight, sampled path) unchanged. */
export function viewPitchDeg(pose) {
  const p = pose.position, t = pose.target;
  return Math.atan2(t.y - p.y, Math.hypot(t.x - p.x, t.z - p.z)) * 180 / Math.PI;
}

/** The ordinary navigation duration: the longest of the five perceptual
 *  requirements — establish, travel, azimuth turn, pitch change, lens
 *  change — capped at NAV.maxSeconds and never shorter than NAV.minSeconds.
 *
 *  `options` is OPTIONAL, so every existing caller keeps its exact shipped
 *  arithmetic:
 *    · `distance`   the path length the camera actually flies. A flyby's
 *                   sampled `skimPathLength()` is not a full-radius orbit
 *                   (the pass spends most of its sweep well inside the mean
 *                   radius, so pricing it off navigationDistance() charges
 *                   for a sweep nobody takes). Omitted, the cylindrical
 *                   RMS distance is used, as before.
 *    · `flybyExtra` authored seconds added on top of the rubric, for the one
 *                   leg that is read as the ANGLE it sweeps rather than as
 *                   the metres it covers. Applied BEFORE the ceiling, so the
 *                   cap is a real ceiling on every ordinary direct flight.
 *    · `maxSeconds` the ceiling itself, for a leg the owner has re-timed
 *                   out of the family tempo band ON PURPOSE (the two
 *                   dramatic legs, journey.js's DRAMATIC_LEG). Omitted —
 *                   every ordinary click — the ceiling is NAV.maxSeconds. */
export function navigationSeconds(a, b, deltaAzDeg, { distance, flybyExtra = 0, maxSeconds } = {}) {
  if (!isFinitePose(a) || !isFinitePose(b) || !Number.isFinite(deltaAzDeg)) {
    throw new TypeError('navigationSeconds needs two finite poses and a signed deltaAzDeg');
  }
  const len = Number.isFinite(distance) ? distance : navigationDistance(a, b, deltaAzDeg);
  // A pose with no readable aim (a synthetic fixture) declares no pitch change.
  const deltaPitch = a.position && a.target && b.position && b.target
    ? Math.abs(viewPitchDeg(b) - viewPitchDeg(a)) : 0;
  const deltaFov = Math.abs(b.fov - a.fov);
  const seconds = Math.max(
    NAV.minSeconds,
    NAV.settleSeconds + len / NAV.unitsPerSecond,
    NAV.turnBaseSeconds + Math.abs(deltaAzDeg) / NAV.azDegreesPerSecond,
    deltaPitch / NAV.pitchDegreesPerSecond,
    deltaFov / NAV.fovDegreesPerSecond,
  );
  const ceiling = Number.isFinite(maxSeconds) ? maxSeconds : NAV.maxSeconds;
  return Math.min(ceiling, seconds + (Number.isFinite(flybyExtra) ? flybyExtra : 0));
}

/** The peak azimuth SPEED a linear-angle move on the shared trapezoid will
 *  paint: the ramp's normalised slope is 3/2, so |deltaAz| * 1.5 / seconds.
 *  Kept here so the acceptance criterion (< 64 deg/s) has one home. */
export function peakAzDegreesPerSecond(deltaAzDeg, seconds) {
  return Math.abs(deltaAzDeg) * 1.5 / seconds;
}

/** BACKWARDS-COMPATIBLE DOOR, kept for the one caller that still speaks the
 *  old vocabulary: an ADMINISTERED duration — a flight whose seconds are
 *  already authored rather than read off the camera's geometry. The bookend
 *  wrap is the only such flight: its single ceremonial lap plus its step home
 *  is choreographed as a whole (bow, rise, its own furniture clocks) and must
 *  not be re-priced per frame by the rubric. Validates and returns the base
 *  unchanged. Every ordinary click is priced by navigationSeconds(). */
export function navigationDurationSeconds(baseDuration) {
  if (!(baseDuration > 0) || !Number.isFinite(baseDuration)) {
    throw new TypeError(`baseDuration must be a positive finite number; got ${baseDuration}`);
  }
  return baseDuration;
}
