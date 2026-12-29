/* ==================================================================== *
 * organism/hero-spores.js — THE SEEDING FIELD, AND THE ONE AIRBORNE PRELUDE.
 *
 * WHAT IS LEFT HERE, after the legacy WebGL preload layer was removed.
 * This module is now two things and nothing else:
 *
 *   1. THE SINGLETON  `heroSpores`, the handle main.js, journey/boot/
 *      handoff.js and organism/organism.js speak. There is exactly ONE
 *      airborne prelude on the page and it is the MACRO ENTRY
 *      (organism/macro-entry.js) — a classic, import-free script index.html
 *      runs ahead of this module. It paints the falling spore and its roots
 *      as pre-rendered planes and owns the whole first-paint choreography;
 *      macroPreload() below is the thin adapter that exposes that entry
 *      behind the boot, prelude-exit, adopt and syncCamera surface asked of it.
 *      On every path where __macroEntry is absent (a `?nointro`/`?capture`/
 *      `?introat`/reduced-motion load, a `#/…` deep link) the singleton is
 *      noopPreload(): the same surface, no canvas, no loop, no worker, no
 *      GPU. The removed `createPreload()`/`preludeWorker()` layer is what
 *      used to run on those paths; it is gone and nothing references it.
 *
 *   2. THE SEEDING FIELD  createHeroSporeField(), the SAME through-current
 *      of spores rebuilt as a THREE.Points inside the organism's scene
 *      through ctx's own makePoints — so it inherits the bloom, the film
 *      grade, the tap pulse and the fog the mushroom's own shed has. It is
 *      called by organism.js. It takes no `three` import: the builder comes
 *      down on `ctx`. What follows describes that field — the only field
 *      this module still integrates.
 *
 * WHY THIS FILE IMPORTS NOTHING HEAVY. The rule this graph lives under:
 * nothing that imports `three`, and nothing that imports something that
 * does. Every import is a LEAF with no imports of its own —
 * journey/boot/hero-mode.js for the viewport modes, visible-viewport.js for
 * the box, organism/network-skeleton.js for the ground data — and the
 * module is loaded by its OWN <script type="module"> in index.html. Keeping
 * the import graph a handful of leaves is what keeps a field the scene's
 * own frames can lean on cheap to reach.
 *
 * THE FIELD, in the order a visitor reads it, once the scene adopts it:
 *
 *   STREAM    a broad current of spores crossing the hero: in from the
 *             top-left, through the upper and middle frame — at reduced
 *             brightness behind the copy — and OUT past the right edge.
 *             Most spores belong to that larger world and simply pass
 *             through. Three depth bands, ONE WIND — a coherent gust field
 *             with gusts and lulls that the whole river breathes with —
 *             gentle per-particle curl, and a few brighter HERO spores
 *             riding inside the flow, the same grain as the mushroom's own
 *             shed, only lit harder.
 *   SETTLING  during a lull, a hero spore riding low in the current loses
 *             lift and FLUTTERS down — a slow falling-leaf descent with
 *             lateral sway, decelerating into a soft settle at one of the
 *             real ground network's own points (site 0 IS the mushroom
 *             origin). Its glow swells as it settles — ignition is a
 *             landing, not a strike. The rest of the current keeps
 *             travelling right past it: the landings are chance, not a
 *             schedule the sky obeys.
 *
 *   The machine is elastic, not a five-second movie. sceneReady can arrive
 *   at any time. The opening descent keeps its pace, causality (cloud ->
 *   landing -> ground) is always preserved, and a slow load holds
 *   gracefully — the current keeps flowing (every recycle is a fresh draw,
 *   so it never reads as a loop) and occasional extra spores peel away.
 *
 * THE FRAME IS CAMERA-RELATIVE AND THEN FROZEN, and that is the whole
 * trick. A particle is stored as `(a, b, d)`: two offsets across the hero
 * camera's view plane and one depth along its forward axis. At adoption
 * the basis is FROZEN at the hero pose and every later position is derived
 * through it, so the field is world-static from then on: the journey's
 * camera flies away from it and finds it again on the way back, exactly as
 * it does the mushroom's own shed. The landing sites are WORLD points
 * (network-skeleton.js) pushed through the same camera, which is what
 * makes the field's ground and the loaded scene's ground the same place on
 * screen.
 *
 * WHAT IS DELIBERATELY THE SAME AS organism/spores.js, one for one:
 *   size draw      Math.pow(rand(), 1.8) * 0.072 + 0.019
 *   tone draw      0.64 + Math.pow(rand(), 1.9) * 0.36   (through heat())
 *   base speed     0.028 + rand() * 0.055
 *   size law       psize * twinkle * (300 / depth) * (1 + 1.35 * blur),
 *                  with the MIN_PT 1.7 floor and its area dimming
 *   twinkle        0.85 + 0.15 * sin(time * 1.4 + seed * 7)
 *   depth-of-field blur = |depth - 9.5| / 8, swelling the sprite and
 *                  dimming it by 1 - 0.55 * blur
 *   blending       additive, no depth write
 *
 * WHAT IS DELIBERATELY DIFFERENT: direction (a through-current riding the
 * same left-to-right wind with a gentle descent, entering off the top-left
 * and leaving past the right edge), restraint (opacity 1.05 against the
 * shed's 2.4 — "the headline remains dominant and calm"), and the landing
 * choreography above, which the shed does not have.
 * ==================================================================== */

import { createHeroMode, growthView } from '../journey/boot/hero-mode.js';
// The viewport geometry, for readView() and createHeroSporeField()'s compose.
import { visibleSize } from '../visible-viewport.js';
// The landing sites — the three world points at the base of the specimen,
// one of which is the mushroom origin CONTACT_Y publishes. A leaf.
import { LANDING_SITES } from './network-skeleton.js';
// The page's error channel, for createHeroSporeField's render-hold ceiling
// (a leaf too).
import { reportPageError } from '../page-error.js';

/* ---------------------------------------------------------------- *
 * COMPOSITION — the through-current. One aim per viewport mode.
 * ---------------------------------------------------------------- *
 * THE SPEC'S FIRST LAW (hero-loading v3 §2): the first frame must read
 * as a living current passing THROUGH the world, not particles aimed at
 * a target. The stream is authored in the streamline coordinate: every
 * particle travels a near-shared NDC slope (`fall` x aspect — the depth
 * cancels, because a world step scales x and y by the same 1/depth), so
 * a particle is identified for all time by `q`: the NDC height it will
 * have when it reaches `xOut`. Both edges of the run are OFF-SCREEN —
 * xIn past the left edge, xOut past the right — so the current enters
 * already in motion, exits still in motion, and the recycle teleport
 * happens where nobody can see it. Every respawn takes fresh draws, so
 * however long the scene takes, the field never reads as a loop.
 *
 *   nA     ambient spore count — the current's tiny bodies. Above the
 *          spec's ~300-700 desktop STARTING point, deliberately: judged
 *          against the reference renders, 700 still read as a starfield,
 *          and the spec's own words are "the exact count is secondary to
 *          the perception of a continuous moving volume". Two draw
 *          calls, no textures — the budget holds.
 *   nH     reserved midground stream slots, drawn from the same size and
 *          light family as ambient spores; landing selection reads the whole
 *          stream so no separate visible landing cast is introduced.
 *   land   how many of the hero spores peel away and land.
 *   sparse, faint  phones only (2026-10-18, owner: the opening stream
 *          "looks weird on mobile"; leave the single spore that falls,
 *          with at most a light, sparse presence behind it). One stream
 *          member in `sparse` carries light, at `faint` of it, so ~45
 *          faint motes drift where ~460 bodies poured. Every member still
 *          moves, because the landing is chosen from all of them: its
 *          pick, path and timing do not change.
 *   xIn    NDC x a particle enters at (off-frame upper-left)
 *   xOut   NDC x the recycle fires at (off-frame right)
 *   e      [lo, hi] NDC y ENTRY window, measured AT xIn. The current is
 *          authored as a fan: it pours in through this window off the
 *          top-left, and each particle's own `fall` spreads the body as
 *          it crosses — dense and coherent upstream, feathered and wide
 *          downstream, the way the reference cloud reads. Both draws are
 *          bell-shaped, so the current has a body and no rims.
 *   fall   [lo, hi] world descent per unit of rightward travel (NDC
 *          slope is fall x aspect), drawn per particle. Shallow on
 *          landscape — a drift, not a dive; steeper on portrait so the
 *          diagonal still reads on a frame taller than it is wide.
 *   depth  [near, far] view depth in world units, split into three
 *          bands by BANDS below.
 *   gain   speed multiplier over the shed's own base draw. Far above the
 *          shed's own 2.2: a CURRENT has to read as travel, not twinkle
 *          — the near band crosses at ~60 px/s at 1440x900, the far band
 *          drifts, and the spread is most of the depth cue.
 *   dpr    pixel-ratio ceiling for THIS layer
 *   lum    per-mode light scale on the ambient bodies. 1 on desktop —
 *          the full weather — and under 1 on the portrait modes, whose
 *          narrower sky puts the same current much closer to the copy.
 *
 * Every aim below was set by shooting the mode and looking.
 */
const COMPOSITION = {
  // 1440x900. The current pours in over the headline's shoulder, fans
  // across the upper and middle of the frame, and leaves at the right
  // edge. The lower-right quarter — where the mushroom will stand —
  // stays meaningfully dark until the landings light it.
  // Counts were raised again (1450 -> 2900 on desktop) when the grain was
  // brought down to the scene's own size family: the weather the owner
  // approved is carried by NUMBER and LIGHT now, not by oversized bodies
  // — the reference river is dense and fine-grained, and so is the shed
  // this current must read as one species with.
  desktop: {
    nA: 2900, nH: 8, land: 1, earlyLanding: true, sourceOffset: [-0.105, 0.133], xIn: -1.42, xOut: 1.42, e: [0.50, 1.14],
    fall: [0.10, 0.28], depth: [6.2, 15.5], gain: 6.0, dpr: 2, lum: 1,
  },
  // Landscape under aspect 1.55 — iPads on their side, narrow laptop
  // windows. Same reading, a shade steeper for the shorter frame.
  deskNarrow: {
    nA: 2600, nH: 8, land: 1, earlyLanding: true, sourceOffset: [-0.105, 0.133], xIn: -1.42, xOut: 1.42, e: [0.50, 1.12],
    fall: [0.12, 0.32], depth: [6.2, 15.5], gain: 6.0, dpr: 2, lum: 1,
  },
  // Short landscape (a phone on its side; a very shallow window).
  compact: {
    nA: 850, nH: 5, land: 1, sparse: 10, faint: 0.75, xIn: -1.40, xOut: 1.40, e: [0.46, 1.06],
    fall: [0.08, 0.26], depth: [6.2, 15.0], gain: 5.2, dpr: 1.5, lum: 0.9,
  },
  // iPad portrait, 744x1133. Steeper: from the upper-left edge across
  // the copy column's shoulder and out the right side above the specimen.
  // Portrait has less sky, so the weather is scaled back (`lum`): full
  // desktop light over a narrower band would swamp the column of copy.
  tablet: {
    nA: 950, nH: 6, land: 1, xIn: -1.36, xOut: 1.38, e: [0.58, 1.16],
    fall: [0.35, 0.80], depth: [6.5, 15.5], gain: 4.8, dpr: 1.5, lum: 0.85,
  },
  // Phone portrait, 430x932. The steepest and sparsest — the current
  // crosses the copy column (few dots, dimmed by the corridor) and exits
  // to the right around mid-height. It remains a travelling current.
  mobile: {
    nA: 620, nH: 5, land: 1, sparse: 10, faint: 0.75, landFromBottom: true, openingFall: 4.65, xIn: -1.34, xOut: 1.36, e: [0.58, 1.18],
    fall: [0.50, 1.05], depth: [6.5, 15.5], gain: 4.4, dpr: 1.5, lum: 0.8,
  },
};

/* The three depth bands (spec §2: "at least three depth bands"). Fractions
 * of the ambient population, each with its own slice of the composition's
 * depth range and its own light/speed scale — tiny dim distant bodies, a
 * denser midground flow, and a few blurred foreground passers-by. `d0/d1`
 * are fractions of [depth.near, depth.far]; `lum` scales the seeded colour
 * (not the draw — same dust, carrying less light); `vel` scales speed. */
const BANDS = [
  // `size` scales the size draw — and it is now a PARITY knob, not a
  // weather knob. Measured off the loaded scene at 1440x900 (thr-40 blob
  // sweep over the shed's own drift grain): the scene's dust bodies sit
  // at ~1.1 px median equivalent diameter, p90 ~3.5-4.4 px. The previous
  // multipliers (far 2.05 / mid 1.35) rendered this current at a 5.35 px
  // MEDIAN — the owner's "way larger than the ones coming from the
  // mushroom", and a size discontinuity at the adoption seam, since these
  // are the very particles the scene inherits. The far multiplier below
  // is depth compensation only: psize x 1.28 x (300 / ~12.9) lands the
  // far band's rendered pixels on the shed's own family; the midground
  // rides the shed draw untouched; the near passers-by are allowed to
  // render modestly larger through nothing but their closeness (300/d and
  // the DOF swell — no multiplier). The weather that the bigger bodies
  // used to carry is restored by COUNT (nA) and LIGHT (`lum`), which is
  // how the reference river reads: dense and fine-grained, never chunky.
  // The far band's floored sprites pay the 1.7-px area dimming, so its
  // luminance leads — many dim fine bodies summing into a cloud.
  { share: 0.50, d0: 0.52, d1: 0.92, lum: 2.60, vel: 0.80, size: 1.28 }, // far haze
  { share: 0.38, d0: 0.18, d1: 0.52, lum: 2.30, vel: 1.00, size: 1.0 },  // the body
  { share: 0.12, d0: 0.00, d1: 0.18, lum: 1.25, vel: 1.20, size: 1.0 },  // near, blurred
];
// Reserved midground stream slots use the same particle family as the shed.
const HERO_DEPTH = [0.20, 0.40];    // fractions of the depth range: midground
// The current dims as it travels: brightness eases off across the run so
// the upstream body reads denser than the feathered downstream fan — the
// reference cloud's own falloff — while every particle still visibly
// crosses the right edge at well over half its light. Applied in
// advance(). (0.45 on the first pass; the reference river stays bright
// through most of its run, so the falloff was gentled with the bands.)
const TRAVEL_DIM = 0.32;
// A gentle curl — the transverse ripple that keeps the body of the
// current from reading as ruled lines.
const WOB_AMP = 0.055;              // world units of transverse ripple
const WOB_FREQ = [0.35, 1.0];       // Hz range, drawn per particle
// The coherent gust field (see advance's header): the wave's depth over
// the shared gust, and the lift the whole river breathes with. 0.72 is
// the gust functions' own working mean on both sides of the seam.
const GUST_WAVE = 0.24;             // spatial gust wave over the shared gust
const GUST_LIFT = 0.30;             // world units/s of lift at full gust swing

// organism/organism.js builds the shed with makePoints(..., 2.4). The
// brief's words are "the headline remains dominant and calm", and one
// global gain is the honest knob for that.
const OPACITY = 1.05;

// The opening spore gets the same time on cold and cached loads. Its first
// second overlaps the layer fade-in, leaving at least 2.6 s in full view.
// The phone path starts behind the heading and travels further. Subsequent
// particles on unusually slow loads can still respond to wind and readiness.
const OPENING_FALL_S = 3.65;
const PEEL_AT = [0.65, 1.85, 3.15];
const FLUT_S = [2.05, 2.25, 2.40];  // base flutter durations, priced by drop
const FLUT_MIN_S = 1.85;        // the shortest a settle may be, compressed or not
const LULL_THR = 0.60;          // the wind is a lull below this gust value
const LULL_WAIT = 0.9;          // longest a ripe settle waits for its lull
const SWAY_CYC = 1.5;           // falling-leaf sway cycles per descent
const SWAY_AMP = 0.13;          // world units of lateral sway at the widest
const BLOOM_IN_U = 0.74;        // the settling spore's glow swells from here
/* THE CHOSEN SPORE IS SEEN BEFORE IT FALLS (2026-10-03 — Hannah: the spore
 * that plants the mushroom "is supposed to light up... but it doesn't light
 * up in a visual way"). It used to jump from stream light to 1.45x in ONE
 * frame as its descent began — on a ~2 px sprite, inside a current of
 * hundreds — so the eye never found it, and its light then stepped down
 * again (2.4 -> 1.62) on the impact frame. Recruitment now warms the
 * existing member while it descends immediately. Its light and readable
 * core resolve gradually, swell near the site, and collapse from exactly
 * the light it arrived with. The old kindling time is retained in the
 * descent budget so removing the wait does not rush the landing. */
const KINDLE_S = 0.80;         // former kindle budget, now spent descending
const LONE_APPEAR_S = 0.6;     // phones: an unlit member chosen to land comes into the light as it starts to fall
const SPORE_RECRUIT_S = 2.4;   // independent light/core fade
const KINDLE_FAST_S = 0.45;    // compressed budget when the scene is ready
const KINDLE_LIGHT = 2.4;       // the light it carries through its descent
const LAND_LIGHT = 3.3;         // ...swelling to this as it settles
const KINDLE_HEAT = 0.55;       // how far its tone warms toward white-hot
const LAND_HEAT = 0.80;         // ...and how far by the moment it lands
const HOT_TONE = 0.99;          // the heat() stop "white-hot" means
const LAND_COLLAPSE_S = 0.55;   // the landed spore's light sinks into the ground
const RESPAWN_S = 2.6;          // then the spent hero slot retires permanently
const RATE_FAST = 1.9;          // compression when the scene is already ready
const EXTRA_PEEL_S = 5.4;       // elastic hold: occasional extra landings
// The settle glow: a landing swells a soft bloom at the site and the
// ground around it glimmers awake outward at the filaments' own creeping
// pace — an ignition, never a strike. (These slots were the impact
// flash + spark ring; same parked banks, same draw call, re-timed.)
const RING_N = 9;               // 1 bloom + 8 ground glimmers per settle
const RING_BANKS = 2;           // two settles may overlap in the elastic hold
const RING_S = 0.90;            // seconds of settle-glow life
const RING_R = 0.62;            // world radius the glimmers reach
// The descent carries NO comet trail. The v3 intensity pass strung
// embers along the peel bezier because a 1-second dive needed a tail to
// be legible; a 2-second flutter is followable on its own, and a comet
// grammar fights the weightless read the settle now lives on. The parked
// slots STAY — same points buffer, same draw call, dark — so the
// draw-call and uniform pins hold without accounting games; a future
// shimmer wake can light them again if the film asks for one.
const TRAIL_N = 12;             // parked slots per bank (dark; see above)
const TRAIL_BANKS = 3;          // concurrent descents (compression overlaps)
// The glimmer ring's own tempo: how fast the ground light spreads from a
// landing, read by advance()'s settle-glow pass.
const NET_GROW_V = 1.85;        // world units / second of filament creep

/* ---------------------------------------------------------------- *
 * THE PALETTE, IN THE WORKING COLOR SPACE.
 * ---------------------------------------------------------------- *
 * organism/random.js's heat() lerps five THREE.Colors. three r169 has
 * ColorManagement enabled, so `new THREE.Color(0x421c05)` converts
 * sRGB -> Linear-sRGB on construction and lerpColors() interpolates in
 * linear. Reproducing that here — rather than lerping the hexes — is
 * what makes a preload spore and a scene spore the same colour.
 */
const PALETTE_SRGB = [0x421c05, 0xb96b1c, 0xf5a63c, 0xffdfae, 0xfff3e0];
const HEAT_STOPS = [0, 0.35, 0.65, 0.88, 1];

function srgbToLinear(c) {
  return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
}

const PALETTE_LINEAR = PALETTE_SRGB.map((hex) => [
  srgbToLinear(((hex >> 16) & 255) / 255),
  srgbToLinear(((hex >> 8) & 255) / 255),
  srgbToLinear((hex & 255) / 255),
]);

/** organism/random.js heat(), in linear space, writing into `out`. */
function heatLinear(t, out, at) {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  let i = 0;
  while (i < 3 && x >= HEAT_STOPS[i + 1]) i++;
  const lo = PALETTE_LINEAR[i], hi = PALETTE_LINEAR[i + 1];
  const f = (x - HEAT_STOPS[i]) / (HEAT_STOPS[i + 1] - HEAT_STOPS[i]);
  out[at] = lo[0] + (hi[0] - lo[0]) * f;
  out[at + 1] = lo[1] + (hi[1] - lo[1]) * f;
  out[at + 2] = lo[2] + (hi[2] - lo[2]) * f;
}

/* ---------------------------------------------------------------- *
 * THE FIELD — construction and integration. One law, both renderers.
 * ---------------------------------------------------------------- */

/** The same LCG family as the hero's own rand (organism/random.js) on its
 *  own seed, so this field can never consume a draw from the scene's
 *  deterministic stream. Every geometry in organism.js is positioned off
 *  that stream in construction order; one extra draw would move all of it. */
function makeRng(seed) {
  let s = seed >>> 0;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  // Read or restore the generator's position, so a field that is carried
  // across a seam keeps drawing the same future.
  rand.state = (v) => { if (v !== undefined) s = v >>> 0; return s; };
  return rand;
}

/** Resolve the hero camera's view-plane geometry for a mode. Reads
 *  journey/boot/hero-mode.js's own tables — never a second copy of them.
 *  `createHeroMode()` is a pure factory: `viewFor` and `resolve` are the
 *  only things touched here, and neither mount() nor adopt() is called,
 *  so nothing is published to <body> from this module. */
function readView(heroMode) {
  const mode = heroMode.resolve();
  const lifted = typeof document !== 'undefined'
    && document.body.classList.contains('hero-growth-lift');
  const v = growthView(heroMode.viewFor(mode), mode, lifted ? 0 : 1);
  return {
    mode,
    // organism/renderer.js: position (0.15 + panX, camY, camZ), target
    // (panX, targetY, 0), and the hero's camAzimuth is 0.
    camX: 0.15 + v.panX, camY: v.camY, camZ: v.camZ,
    tgtX: v.panX, tgtY: v.targetY,
    tanHalfFov: Math.tan(v.fov * Math.PI / 360),
    aspect: visibleSize().width / visibleSize().height,
  };
}

/** The camera's orthonormal basis at the hero pose: forward, right, up. */
function basisOf(view) {
  let fx = view.tgtX - view.camX, fy = view.tgtY - view.camY, fz = -view.camZ;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  /* right = normalize(forward x worldUp), AND THE SIGN IS THE WHOLE FILE.
     This shipped as (fz, 0, -fx) — the NEGATED cross product — and because
     `up` below is derived from `right`, both axes came out flipped and the
     adopted field was POINT-REFLECTED THROUGH THE SCREEN CENTRE. Measured
     on the seam frame at 1440x900: the on-screen band jumped 87px DOWN and
     98px right, individual particles moved a median 974px, and the drift
     reversed from +21.2px/1.5s (left to right) to -21.2px (right to left)
     — the owner's report, both halves of it, from one minus sign. Corrected,
     the two projections of the same particle agree to 0.000px at desktop,
     430x932 and 744x1133 alike. See the parity note in project(). */
  let rx = -fz, ry = 0, rz = fx;          // cross(f, (0,1,0)) = (-fz, 0, fx)
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  // up = right x forward
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  return { fx, fy, fz, rx, ry, rz, ux, uy, uz };
}

/** WORLD -> the camera's view-plane frame `(a, b, d)`. The exact inverse
 *  of project() in createHeroSporeField — same basis, same origin — which
 *  is what makes a landing site or a skeleton vertex authored in world
 *  coordinates land on the same pixel in both renderers. */
function worldToFrame(view, B, x, y, z, out, at) {
  const px = x - view.camX, py = y - view.camY, pz = z - view.camZ;
  out[at] = px * B.rx + py * B.ry + pz * B.rz;
  out[at + 1] = px * B.ux + py * B.uy + pz * B.uz;
  out[at + 2] = px * B.fx + py * B.fy + pz * B.fz;
}

/** The share of its light stream member i carries: 1 except on phones,
 *  where one member in `sparse` keeps `faint` of it and the rest are dark. */
function streamShare(c, i) {
  return !c.sparse ? 1 : i % c.sparse === 0 ? c.faint : 0;
}

/** Seed (or re-seed) one STREAM particle — ambient or hero. `atEntry`
 *  places it on the inflow edge (the recycle case); otherwise it is
 *  scattered along the stream, which is what makes the composition
 *  complete on the very first painted frame instead of sweeping in from
 *  the corner while somebody reads it. Ring slots never come through
 *  here after construction; their light is choreography (advance). */
function seedOne(F, i, c, rand, atEntry) {
  const i3 = i * 3;
  const hero = i >= F.nA && i < F.nA + F.nH;
  const ring = i >= F.nA + F.nH;
  const x = atEntry ? c.xIn : c.xIn + (c.xOut - c.xIn) * rand();
  // THE STREAM HAS NO EDGE. A uniform draw across [lo, hi] gives it two
  // visible rims and reads as a beam; three summed draws give an
  // Irwin-Hall bell, so occupancy tapers to nothing at the band's limits
  // and the current has a body and no boundary. Same trick, same reason,
  // as the release arc's single-peaked density in organism/spores.js.
  const bell = (rand() + rand() + rand() - 1.5) / 1.5;
  // THE FAN: entry height and descent are two independent bell draws — the
  // current pours through a coherent window at the top-left and spreads as
  // it crosses, dense upstream and feathered downstream. `q` stores the
  // ENTRY height: with `fallJ` it is the particle's streamline identity.
  // A CORE within the fan: 62% of the bodies draw from a tighter window
  // high in the entry band, so the current has a legible river running
  // its middle with haze feathered around it — a moving volume with a
  // spine, not an even wash.
  const core = rand() < 0.62;
  const eMid = core ? c.e[0] + (c.e[1] - c.e[0]) * 0.62 : (c.e[0] + c.e[1]) / 2;
  const eHalf = (c.e[1] - c.e[0]) * (core ? 0.19 : 0.5);
  const e0 = eMid + bell * eHalf;
  const bell2 = (rand() + rand() + rand() - 1.5) / 1.5;
  const fMid = core ? c.fall[0] + (c.fall[1] - c.fall[0]) * 0.45 : (c.fall[0] + c.fall[1]) / 2;
  const fHalf = (c.fall[1] - c.fall[0]) * (core ? 0.22 : 0.5);
  const fallJ = fMid + bell2 * fHalf;
  // band assignment: hero spores ride the midground; ambient spores draw
  // their band from BANDS' shares. Ring slots sit parked at depth 10.
  let dLo, dHi, lum = 1, vel = 1, szMul = 1, band = 3;
  if (hero) {
    dLo = HERO_DEPTH[0]; dHi = HERO_DEPTH[1];
  } else if (ring) {
    dLo = 0.3; dHi = 0.3;
  } else {
    const r = rand();
    band = r < BANDS[0].share ? 0 : r < BANDS[0].share + BANDS[1].share ? 1 : 2;
    ({ d0: dLo, d1: dHi, lum, vel, size: szMul } = BANDS[band]);
  }
  const span = c.depth[1] - c.depth[0];
  const depth = c.depth[0] + span * (dLo + (dHi - dLo) * rand());
  const y = e0 - fallJ * F.aspect * (x - c.xIn);
  const halfH = depth * F.tanHalfFov;
  F.frame[i3] = x * halfH * F.aspect;
  F.frame[i3 + 1] = y * halfH;
  F.frame[i3 + 2] = depth;
  F.q[i] = e0;
  F.fallJ[i] = fallJ;
  F.band[i] = ring ? 4 : band;
  F.fade[i] = ring ? 0 : streamShare(c, i);
  // Every stream slot uses the shed's own size, tone, and speed family. A
  // landing is selected from this ordinary family. Recruitment makes the
  // selected member followable while it descends from its stream position.
  F.size[i] = ring ? 0.030 : (Math.pow(rand(), 1.8) * 0.072 + 0.019) * szMul;
  F.tone[i] = ring ? 0.78 + rand() * 0.14 : 0.64 + Math.pow(rand(), 1.9) * 0.36;
  F.speed[i] = (0.028 + rand() * 0.055) * c.gain * vel;
  F.seed[i] = rand() * Math.PI * 2;
  F.wobF[i] = WOB_FREQ[0] + (WOB_FREQ[1] - WOB_FREQ[0]) * rand();
  heatLinear(F.tone[i], F.color, i3);
  // The river carries more light than its haze: core bodies get a lift
  // over their band's own luminance, so the spine of the current is what
  // the eye reads first. Landing light is applied during descent, so the
  // ordinary stream particle remains continuous until it peels away.
  const lg = ring ? 1 : lum * (c.lum || 1) * (core ? 1.25 : 1);
  F.color[i3] *= lg; F.color[i3 + 1] *= lg; F.color[i3 + 2] *= lg;
  F.attrsDirty = true;
}

/** Settle-glow slot construction: the bloom is a larger, warm sprite;
 *  the ground glimmers are small embers. All parked dark until a settle
 *  claims them. */
function seedRings(F, rand) {
  for (let b = 0; b < RING_BANKS; b++) {
    for (let k = 0; k < RING_N; k++) {
      const i = F.nA + F.nH + b * RING_N + k;
      const i3 = i * 3;
      F.size[i] = k === 0 ? 0.115 : 0.032 + rand() * 0.018;
      F.tone[i] = k === 0 ? 0.97 : 0.78 + rand() * 0.14;
      F.seed[i] = rand() * Math.PI * 2;
      F.fade[i] = 0;
      F.band[i] = 4;
      heatLinear(F.tone[i], F.color, i3);
      F.frame[i3] = 0; F.frame[i3 + 1] = 0; F.frame[i3 + 2] = 10;
    }
  }
}

/** Trail slot construction: parked ember slots, dark for the whole run —
 *  the flutter descent carries no comet tail (see the TRAIL_N note). They
 *  are still seeded with real sizes and tones so the buffers, the draw
 *  call and the attribute census stay exactly as the pins expect. */
function seedTrails(F, rand) {
  for (let b = 0; b < TRAIL_BANKS; b++) {
    for (let k = 0; k < TRAIL_N; k++) {
      const i = F.nA + F.nH + RING_BANKS * RING_N + b * TRAIL_N + k;
      const i3 = i * 3;
      F.size[i] = 0.130 - k * 0.0070 + rand() * 0.010;
      F.tone[i] = 0.80 + rand() * 0.12;
      F.seed[i] = rand() * Math.PI * 2;
      F.fade[i] = 0;
      F.band[i] = 4;
      heatLinear(F.tone[i], F.color, i3);
      F.frame[i3] = 0; F.frame[i3 + 1] = 0; F.frame[i3 + 2] = 10;
    }
  }
}

/** The landing sites and each site's ring-spark end points, in frame
 *  coordinates. Recomputed on reframe: world -> frame is affine, so a
 *  spark's flight can interpolate between two projected endpoints. */
function frameAnchors(F, view) {
  const B = basisOf(view);
  for (let s = 0; s < LANDING_SITES.length; s++) {
    const [x, y, z] = LANDING_SITES[s];
    worldToFrame(view, B, x, y, z, F.sites, s * 3);
    for (let k = 0; k < RING_N - 1; k++) {
      const a = (k / (RING_N - 1)) * Math.PI * 2 + s * 0.7;
      worldToFrame(view, B,
        x + Math.cos(a) * RING_R, y, z + Math.sin(a) * RING_R * 0.8,
        F.ringEnds, (s * (RING_N - 1) + k) * 3);
    }
  }
}

/** Build the field for the current composition. */
function createField(view, seed) {
  const c = COMPOSITION[view.mode] || COMPOSITION.desktop;
  const rand = makeRng(seed);
  const n = c.nA + c.nH + RING_BANKS * RING_N + TRAIL_BANKS * TRAIL_N;
  const F = {
    n, nA: c.nA, nH: c.nH, comp: c, rand,
    tanHalfFov: view.tanHalfFov,
    aspect: view.aspect,
    frame: new Float32Array(n * 3),      // (a, b, d) in the camera's view plane
    color: new Float32Array(n * 3),      // linear working-space rgb (unfaded base)
    size: new Float32Array(n),
    tone: new Float32Array(n),
    speed: new Float32Array(n),
    seed: new Float32Array(n),
    q: new Float32Array(n),
    // Each particle's world descent per unit of rightward travel. A world
    // step of (1, -fallJ) becomes (1 / (halfH * aspect), -fallJ / halfH)
    // in NDC, so the on-screen slope is fallJ * aspect and the depth
    // cancels — one aim at every depth, breathed by SLOPE_JIT.
    fallJ: new Float32Array(n),
    // The choreography's light multiplier: 1 for the stream, the collapse
    // ramp for a landed spore, the burst envelope for ring slots. Both
    // renderers multiply it into the light, so the seam carries it too.
    fade: new Float32Array(n),
    wobF: new Float32Array(n),
    band: new Uint8Array(n),
    // frame-space anchors: the three landing sites and their spark ends
    sites: new Float32Array(LANDING_SITES.length * 3),
    ringEnds: new Float32Array(LANDING_SITES.length * (RING_N - 1) * 3),
    // ---- the elastic choreography's state, ON the field, so whichever
    // renderer is integrating carries it forward ----
    t: 0,
    sceneReady: false,
    released: false,
    retired: new Uint8Array(n),
    landings: [],          // {hi, site, tPeel, dur, state, p0, p3, swayA, phase, impactAt}
    rings: [],             // {site, bank, t0}
    ringBank: 0,
    lastImpactAt: -1,
    firstImpactAt: -1,
    nextExtraAt: -1,
    attrsDirty: true,
    cutoffApplied: false,
  };
  frameAnchors(F, view);
  for (let i = 0; i < c.nA + c.nH; i++) seedOne(F, i, c, rand, false);
  seedRings(F, rand);
  seedTrails(F, rand);
  frameAnchors(F, view);
  planLandings(F);
  return F;
}

/** The initial landing plan: one ordinary stream spore peels at PEEL_AT
 *  (site 0 — the mushroom origin). */
function planLandings(F) {
  F.landings.length = 0;
  for (let k = 0; k < F.comp.land; k++) {
    F.landings.push({
      hi: F.nA + k, site: k % LANDING_SITES.length,
      tPeel: F.comp.earlyLanding && k === 0 ? 0 : PEEL_AT[k],
      dur: k === 0 ? (F.comp.openingFall || OPENING_FALL_S) : FLUT_S[k],
      state: 0, impactAt: 0, swayA: SWAY_AMP, phase: 0,
      p0: [0, 0, 0], p3: [0, 0, 0],
    });
  }
}

/** Claim a visible spore riding UPSTREAM of this patch of ground — to its
 *  left, in the wind's own direction (2026-10-03 — Hannah: the spore "should
 *  be from the left side, it should feel like it's been blown down by the
 *  wind"). The wind keeps carrying it right while it loses lift, so the
 *  settle reads as weather delivering it, not a drop from overhead. If the
 *  river has nothing upstream right now, a spore nearly overhead will do;
 *  a missing candidate delays the settle and never recruits a distant one. */
const UPWIND = [0.10, 0.48];    // NDC x the spore rides left of its site
const UPWIND_AIM = 0.26;        // ...preferring about this far
function pickPeeler(F, site) {
  const s3 = site * 3;
  const sxN = F.sites[s3] / (F.sites[s3 + 2] * F.tanHalfFov * F.aspect);
  const syN = F.sites[s3 + 1] / (F.sites[s3 + 2] * F.tanHalfFov);
  // three tiers, best first: upwind; overhead (never downwind of the site
  // unless nothing else is in the sky — a spore drifting LEFT onto its site
  // is flying against the wind every other particle rides); then anything.
  const best = [-1, -1, -1], bestScore = [Infinity, Infinity, Infinity];
  const offer = (tier, i, score) => {
    if (score < bestScore[tier]) { bestScore[tier] = score; best[tier] = i; }
  };
  for (let i = 0; i < F.nA + F.nH; i++) {
    if (F.retired[i] || heldByLanding(F, i)) continue;
    const i3 = i * 3;
    const halfH = F.frame[i3 + 2] * F.tanHalfFov;
    const xN = F.frame[i3] / (halfH * F.aspect);
    const yN = F.frame[i3 + 1] / halfH;
    const drop = yN - syN;
    if (xN < -0.92 || xN > 1 || Math.abs(yN) > 1 || drop < 0.03) continue;
    // Prefer the current's own body: a far-haze spore is fogged and
    // area-dimmed, a near one is a defocused blur — either makes the one
    // particle the visitor is meant to follow the hardest one to see.
    const bandCost = F.band[i] === 0 || F.band[i] === 2 ? 0.35 : 0;
    const lead = sxN - xN;
    if (F.comp.landFromBottom) {
      // Peel from the central strand behind the phone's hero heading,
      // choosing its lowest available member at the same horizontal position.
      // The current itself is unchanged;
      // this ordinary member bends toward the ground only after kindling.
      if (Math.abs(xN) <= 0.06 && yN >= -0.15 && yN <= 0.4
          && drop >= 0.18) {
        offer(0, i, yN + 0.12 * Math.abs(xN) + bandCost * 0.15);
      }
      continue;
    }
    const upwindDrop = 0.85;
    // the stream runs high on the left (it descends as it travels), so an
    // upwind settle is allowed a longer fall than an overhead one
    if (lead >= UPWIND[0] && lead <= UPWIND[1] && drop >= 0.12 && drop <= upwindDrop) {
      offer(0, i, Math.abs(lead - UPWIND_AIM) + 0.6 * Math.abs(drop - 0.45) + bandCost);
    } else if (lead >= -0.10 && lead < UPWIND[0] && drop <= 0.80) {
      offer(1, i, Math.hypot(lead, drop) + bandCost);
    } else if (Math.abs(lead) <= 0.45 && drop <= 0.80) {
      offer(2, i, Math.hypot(lead, drop) + bandCost);
    }
  }
  const original = best[0] >= 0 ? best[0] : best[1] >= 0 ? best[1] : best[2];
  if (original < 0 || !F.comp.sourceOffset) return original;
  // Move desktop recruitment a little up and left within the real current.
  // Start from the established picker, then select a neighbouring grain;
  // never teleport a particle or delay ignition waiting for an exact point.
  const at = original * 3, half = F.frame[at + 2] * F.tanHalfFov;
  const originX = F.frame[at] / (half * F.aspect), originY = F.frame[at + 1] / half;
  const targetX = originX + F.comp.sourceOffset[0];
  const targetY = originY + F.comp.sourceOffset[1];
  let selected = original, score = Infinity;
  for (let i = 0; i < F.nA + F.nH; i++) {
    if (F.retired[i] || heldByLanding(F, i)) continue;
    const k = i * 3, h = F.frame[k + 2] * F.tanHalfFov;
    const x = F.frame[k] / (h * F.aspect), y = F.frame[k + 1] / h;
    if (x < -0.92 || x >= originX || y <= originY || y > 1 || y < syN + 0.03
        || originX - x > 0.25 || y - originY > 0.30) continue;
    const distance = Math.hypot((x - targetX) * F.aspect, y - targetY);
    if (distance < score) { score = distance; selected = i; }
  }
  return selected;
}

/** The flutter: aim a settle from the spore's current position down to
 *  its site. There is no dive and no bezier any more — the descent is a
 *  falling leaf: the spore loses lift, sinks with a decaying lateral
 *  sway, and decelerates into the settle. The path is authored, not
 *  steered: the sway envelope is zero at both ends, so the spore leaves
 *  exactly from its streamline and arrives exactly at the site, and the
 *  wind's remaining carry (p0 -> site, eased off as it descends) is what
 *  closes the horizontal gap — which stays small, because pickPeeler
 *  chooses a spore already hanging nearly above the site. Returns the
 *  descent's frame-space drop, which prices the flutter's duration. */
function aimFlutter(F, L, src, srcAt) {
  const s3 = L.site * 3;
  L.p0[0] = src[srcAt]; L.p0[1] = src[srcAt + 1]; L.p0[2] = src[srcAt + 2];
  L.p3[0] = F.sites[s3]; L.p3[1] = F.sites[s3 + 1]; L.p3[2] = F.sites[s3 + 2];
  // the sway plane scales with the drop: a short settle sways narrow
  L.swayA = SWAY_AMP * Math.min(1.25, Math.max(0.55,
    (L.p0[1] - L.p3[1]) / (0.55 * L.p0[2] * F.tanHalfFov)));
  L.phase = F.seed[L.hi];
  // the velocity the current was carrying it at (frame units / s, at the
  // wind's working mean) — the descent leaves with it, so there is no kink
  // where the spore stops being stream and starts being settle
  const v = F.speed[L.hi] * 0.72;
  L.v0x = v;
  L.v0y = -v * F.fallJ[L.hi];
  // the PATH prices the flutter now: an upwind settle travels as well as falls
  return Math.max(0.001, Math.hypot((L.p3[0] - L.p0[0]) * 0.6, L.p0[1] - L.p3[1]));
}

/** Where a settling spore is at descent parameter u — one closed form,
 *  evaluated by both renderers through advance(). Blown down, not dropped:
 *  horizontal carry leaves at the stream velocity and eases to rest; the
 *  descent travels from recruitment and settles softly onto its site.
 *  Horizontally the wind's carry leads — it keeps drifting right and eases
 *  off while the vertical journey keeps a steady middle pace. On top rides the
 *  falling-leaf sway, zero at both ends, with a small vertical bob at each
 *  swing's end. */
const FLUT_POS = [0, 0, 0];   // flutterAt's per-frame scratch
function hermite(p0, p1, m0, u) {
  const u2 = u * u, u3 = u2 * u;
  return p0 * (2 * u3 - 3 * u2 + 1) + p1 * (3 * u2 - 2 * u3) + m0 * (u3 - 2 * u2 + u);
}
// Begin moving immediately at a gentle pace, ease into the descent, then
// settle softly. This envelope changes speed, not recruitment or impact time.
function descentAt(p0, p1, u) {
  const into = 0.30, out = 0.18, start = 0.4;
  const cruise = 1 / (1 - 0.5 * out - 0.5 * into * (1 - start));
  const entryDistance = 0.5 * into * (1 + start);
  let travel;
  if (u < into) {
    const t = u / into;
    travel = cruise * (start * u + (1 - start) * into * (t ** 3 - 0.5 * t ** 4));
  } else if (u <= 1 - out) {
    travel = cruise * (entryDistance + u - into);
  } else {
    const t = (u - (1 - out)) / out;
    travel = cruise * (entryDistance + 1 - out - into + out * (t - t ** 3 + 0.5 * t ** 4));
  }
  return p0 + (p1 - p0) * travel;
}

function flutterAt(F, L, u, out) {
  const ph = SWAY_CYC * 6.2832 * u + L.phase;
  const env = Math.sin(Math.PI * u);
  const sway = L.swayA * 0.6 * Math.sin(ph) * env * env;
  const dx = L.p3[0] - L.p0[0];
  // tangent = velocity x duration; capped so a short carry never overshoots
  const mx = Math.min((L.v0x || 0) * L.dur, Math.max(0, 1.6 * dx));
  out[0] = hermite(L.p0[0], L.p3[0], mx, u) + sway;
  out[1] = descentAt(L.p0[1], L.p3[1], u)
    + L.swayA * 0.22 * Math.cos(2 * ph) * env * env;
  const s = u * u * (3 - 2 * u);
  out[2] = L.p0[2] + (L.p3[2] - L.p0[2]) * s;
}

/** Advance the whole field by `dt` seconds under `gust`. This is the one
 *  integrator; the preload canvas and the scene-side Points both call it,
 *  which is why the handoff cannot move a particle — and why a landing
 *  that happens across the seam is the same landing on both sides.
 *
 *  THE WIND IS ONE WIND. `gust` is the frame's shared gust value
 *  (preloadGust before the scene, the organism's breeze after), and it
 *  reaches every particle through the same local law: a slow wave
 *  traveling with the flow (GUST_WAVE) so a gust visibly MOVES through
 *  the river, and a lift term (GUST_LIFT) so the whole current rises a
 *  little under a gust and sags in a lull. That shared breath is what
 *  lets a settle read as CAUSED: the river slackens, and a spore that
 *  was riding low happens to lose its lift. */
function advance(F, dt, gust) {
  const c = F.comp;
  const kindleLight = c.landFromBottom ? 1.6 : KINDLE_LIGHT;
  const landingLight = c.landFromBottom ? 2.2 : LAND_LIGHT;
  const step = Math.min(dt, 0.05);
  F.t += step;
  const rate = F.sceneReady ? RATE_FAST : 1;

  // Apply the release cutoff once, at the release boundary. Any stream
  // particle already outside the viewport cannot be allowed to drift back
  // into view; particles currently visible are left alone to finish their
  // natural path. Active landing particles are excluded so an in-progress
  // visible settle keeps its causality.
  if (F.released && !F.cutoffApplied) {
    for (let i = 0; i < F.nA + F.nH; i++) {
      if (F.retired[i] || heldByLanding(F, i)) continue;
      const i3 = i * 3;
      const halfH = F.frame[i3 + 2] * F.tanHalfFov;
      const xNdc = F.frame[i3] / (halfH * F.aspect);
      const yNdc = F.frame[i3 + 1] / halfH;
      if (xNdc < -1 || xNdc > 1 || yNdc < -1 || yNdc > 1) {
        F.retired[i] = 1;
        F.fade[i] = 0;
      }
    }
    F.cutoffApplied = true;
  }

  // ---- the stream: ambient + hero spores not currently settling ----
  for (let i = 0; i < F.nA + F.nH; i++) {
    const i3 = i * 3;
    if (F.retired[i] || (F.band[i] === 3 && pinnedByLanding(F, i))) continue;
    const d = F.frame[i3 + 2];
    const halfH0 = d * F.tanHalfFov;
    const xN0 = F.frame[i3] / (halfH0 * F.aspect);
    // the local wind: the shared gust, waved through the current
    const wind = gust * (1 + GUST_WAVE * Math.sin(xN0 * 1.9 - F.t * 0.55 + d * 0.20));
    const v = F.speed[i] * wind * step;
    F.frame[i3] += v;
    F.frame[i3 + 1] -= v * F.fallJ[i];
    // the river breathes with the wind: lift under gusts, sag in lulls —
    // one coherent swell, not per-particle noise
    F.frame[i3 + 1] += (wind - 0.72) * GUST_LIFT * step;
    // gentle curl: a bounded transverse ripple (the derivative of a sine,
    // so it never walks a particle off its streamline's neighbourhood)
    F.frame[i3 + 1] += Math.cos(F.t * F.wobF[i] * 6.28 + F.seed[i]) * WOB_AMP * F.speed[i] * step * 9;
    // The shed's wind carries 0.17 of z per unit of x, toward the viewer.
    // Keeping it here is what stops the stream reading as a flat plane.
    F.frame[i3 + 2] = Math.max(c.depth[0] * 0.8, d - v * 0.17);
    const halfH = F.frame[i3 + 2] * F.tanHalfFov;
    const xNdc = F.frame[i3] / (halfH * F.aspect);
    // The current dims across its run — upstream body, downstream feather
    // (TRAVEL_DIM) — but never below half light: every ambient spore is
    // still visibly travelling when it crosses the right edge. Hero spores
    // keep full light; the eye is meant to hold onto them.
    if (F.band[i] < 3) {
      const u = Math.min(1, Math.max(0, (xNdc - c.xIn) / (c.xOut - c.xIn)));
      F.fade[i] = 1 - TRAVEL_DIM * u * u * (3 - 2 * u);
      if (c.sparse) F.fade[i] *= streamShare(c, i);
    }
    // Once growth begins this is a finite cloud: departing spores stay gone.
    if (xNdc > c.xOut) {
      if (F.released) {
        F.retired[i] = 1;
        F.fade[i] = 0;
      } else seedOne(F, i, c, F.rand, true);
    }
  }

  // ---- the settles ----
  for (const L of F.landings) {
    if (L.state === 3) continue;
    if (L.state === 0) {
      const opening = L === F.landings[0];
      if (!opening && rate > 1 && L.tPeel > F.t + 0.15) L.tPeel = F.t + 0.15;
      if (F.t >= L.tPeel
          && (opening || rate > 1 || gust < LULL_THR || F.t >= L.tPeel + LULL_WAIT)) {
        // THE SETTLE CHOOSES ITS SPORE AT THE LAST MOMENT: whichever free
        // stream spore is riding low, close to the site — the one
        // for whom losing lift RIGHT NOW would deliver it here. A fixed
        // cast member could be anywhere, and a spore hauled in from the
        // far corner is a meteor, exactly the grammar the spec rules out.
        const peeler = pickPeeler(F, L.site);
        if (peeler < 0 || F.released) continue;
        L.hi = peeler;
        L.state = 1;
        L.kAt = F.t;
        L.t0 = F.t;
        L.aimed = true;
        const drop = aimFlutter(F, L, F.frame, peeler * 3);
        if (!opening) {
          const halfH = F.frame[peeler * 3 + 2] * F.tanHalfFov;
          L.dur *= Math.min(1.25, Math.max(0.85, (drop / halfH) / 0.45));
          if (rate > 1) L.dur /= 1.15;
          L.dur = (rate > 1 ? KINDLE_FAST_S : KINDLE_S) + Math.max(FLUT_MIN_S, L.dur);
        }
        kindleBegin(F, L);
      }
      continue;
    }
    const hi3 = L.hi * 3;
    if (L.state === 1) {
      const u = Math.min(1, (F.t - L.t0) / L.dur);
      flutterAt(F, L, u, FLUT_POS);
      F.frame[hi3] = FLUT_POS[0];
      F.frame[hi3 + 1] = FLUT_POS[1];
      F.frame[hi3 + 2] = FLUT_POS[2];
      // it carries the kindled light down with a soft shimmer on its own
      // sway beat (a leaf catching the light as it turns), and the glow
      // swells AS it settles — ignition is a landing, not a strike
      const sb = u > BLOOM_IN_U ? (u - BLOOM_IN_U) / (1 - BLOOM_IN_U) : 0;
      const sw = sb * sb;
      F.fade[L.hi] = kindleLight
        + 0.22 * Math.sin(2 * (SWAY_CYC * 6.2832 * u + L.phase)) * Math.sin(Math.PI * u)
        + (landingLight - kindleLight) * sw;
      // Carry the same visual recruitment through the start of falling,
      // so reaching t0 cannot suddenly reveal a fully lit, larger core.
      const recruit = smooth01((F.t - L.kAt) / SPORE_RECRUIT_S);
      F.fade[L.hi] = L.fade0 + (F.fade[L.hi] - L.fade0) * recruit;
      // On phones it rises from its share to its full light as it
      // starts to fall: continuous on the recruitment frame, today's spore after.
      if (c.sparse && L.share0 !== undefined && L.share0 < 1) {
        F.fade[L.hi] *= L.share0 + (1 - L.share0) * smooth01((F.t - L.kAt) / LONE_APPEAR_S);
      }
      kindleTint(F, L, (KINDLE_HEAT + (LAND_HEAT - KINDLE_HEAT) * sw) * recruit);
      if (u >= 1) {
        L.state = 2;
        L.impactAt = F.t;
        L.landFade = F.fade[L.hi];
        F.lastImpactAt = F.t;
        if (F.firstImpactAt < 0) F.firstImpactAt = F.t;
        spawnRing(F, L.site);
      }
      continue;
    }
    // state 2: the light sinks slowly into the ground it just woke —
    // from the swollen brightness the settle arrived at — and then the
    // The selected stream slot retires with its light spent in the soil.
    const since = F.t - L.impactAt;
    // from exactly the light it landed with — no step on the impact frame
    const sink = Math.max(0, 1 - since / LAND_COLLAPSE_S);
    F.fade[L.hi] = (L.landFade || LAND_LIGHT) * sink * sink;
    if (since > RESPAWN_S) {
      L.state = 3;
      F.retired[L.hi] = 1;
      F.fade[L.hi] = 0;
    }
  }

  // ---- the elastic hold: occasional extra peels while nothing releases —
  // the world stays alive on a slow load without ever restarting ----
  if (!F.released && F.firstImpactAt >= 0
      && F.landings.every((L) => L.state >= 2)) {
    if (F.nextExtraAt < 0) {
      F.nextExtraAt = F.t + EXTRA_PEEL_S * (0.8 + 0.4 * F.rand());
    } else if (F.t >= F.nextExtraAt) {
      F.nextExtraAt = -1;
      F.landings.push({
        hi: F.nA, site: (F.landings.length) % LANDING_SITES.length,
        tPeel: F.t + 0.1, dur: 2.2, t0: 0, state: 0, impactAt: 0,
        swayA: SWAY_AMP, phase: 0,
        p0: [0, 0, 0], p3: [0, 0, 0],
      });
    }
  }

  // ---- the settle glows ----
  for (let r = F.rings.length - 1; r >= 0; r--) {
    const R = F.rings[r];
    const u = (F.t - R.t0) / RING_S;
    const base = F.nA + F.nH + R.bank * RING_N;
    if (u >= 1) {
      for (let k = 0; k < RING_N; k++) F.fade[base + k] = 0;
      F.rings.splice(r, 1);
      continue;
    }
    const s3 = R.site * 3;
    // the bloom: a soft swell of warmth under the settled spore —
    // rising as the light sinks in, breathing back down. No flash: its
    // attack is slower than the collapse it answers, so the eye reads
    // one continuous handing-down of light, not an impact.
    F.frame[base * 3] = F.sites[s3];
    F.frame[base * 3 + 1] = F.sites[s3 + 1];
    F.frame[base * 3 + 2] = F.sites[s3 + 2];
    const swell = u < 0.24
      ? Math.sin((u / 0.24) * Math.PI / 2)
      : Math.cos(((u - 0.24) / 0.76) * Math.PI / 2);
    F.fade[base] = 1.05 * swell * swell;
    // the ground answers at its own pace: fixed glimmer points scattered
    // to RING_R light up in sequence as the filaments' creeping front
    // (NET_GROW_V — the same law the skeleton wakes under) passes them,
    // then sink with the bloom. Nothing flies: the ground is waking, not
    // being sprayed.
    const creep = (F.t - R.t0) * NET_GROW_V;
    const sink = Math.pow(1 - u, 1.2);
    for (let k = 1; k < RING_N; k++) {
      const i3 = (base + k) * 3;
      const e3 = (R.site * (RING_N - 1) + (k - 1)) * 3;
      const fk = 0.35 + 0.65 * ((k - 1) / (RING_N - 2));
      F.frame[i3] = F.sites[s3] + (F.ringEnds[e3] - F.sites[s3]) * fk;
      F.frame[i3 + 1] = F.sites[s3 + 1] + (F.ringEnds[e3 + 1] - F.sites[s3 + 1]) * fk;
      F.frame[i3 + 2] = F.sites[s3 + 2] + (F.ringEnds[e3 + 2] - F.sites[s3 + 2]) * fk;
      const litK = Math.min(1, Math.max(0, (creep - fk * RING_R) / 0.30));
      F.fade[base + k] = 0.60 * litK * sink;
    }
  }
}

function heldByLanding(F, i) {
  for (const L of F.landings) {
    if (L.hi === i && (L.state === 1 || L.state === 2)) return true;
  }
  return false;
}

/** Position belongs to its descent immediately upon recruitment, then to
 *  its landing site. Brightening runs independently of that motion. */
function pinnedByLanding(F, i) {
  for (const L of F.landings) {
    if (L.hi === i && ((L.state === 1 && F.t >= L.t0) || L.state === 2)) return true;
  }
  return false;
}

const KINDLE_SCRATCH = [0, 0, 0];
/** Remember the claimed spore's own colour, and the white-hot it warms
 *  toward at the same luminance scale (its band's light). The slot retires
 *  after its landing and is never reseeded, so the tint never leaks. */
function kindleBegin(F, L) {
  const i3 = L.hi * 3;
  L.size0 = F.size[L.hi];
  // On phones the member carried only its stream share of light (often
  // none): remember that share, and start the envelope from ordinary
  // stream light so the spore itself looks as it always has.
  L.share0 = F.comp.sparse ? streamShare(F.comp, L.hi) : 1;
  L.fade0 = L.share0 === 1 ? F.fade[L.hi] : L.share0 > 0 ? F.fade[L.hi] / L.share0 : 1;
  L.c0 = [F.color[i3], F.color[i3 + 1], F.color[i3 + 2]];
  heatLinear(F.tone[L.hi], KINDLE_SCRATCH, 0);
  const lg = KINDLE_SCRATCH[1] > 0 ? L.c0[1] / KINDLE_SCRATCH[1] : 1;
  heatLinear(HOT_TONE, KINDLE_SCRATCH, 0);
  L.cHot = KINDLE_SCRATCH.map((v) => v * lg);
}
function kindleTint(F, L, h) {
  const i3 = L.hi * 3;
  // Recruit an ordinary member first, then gently resolve its small core
  // during kindling. Desktop uses a smaller core than phones while
  // retaining the same gradual recruitment and light envelope.
  // Nothing moves or changes size on the selection frame.
  const k = smooth01(h / KINDLE_HEAT);
  const size = L.size0 + (Math.max(L.size0, F.comp.landFromBottom ? 0.10 : 0.075) - L.size0) * k;
  if (Math.abs(F.size[L.hi] - size) > 1e-7) {
    F.size[L.hi] = size; F.attrsDirty = true;
  }
  for (let c = 0; c < 3; c++) F.color[i3 + c] = L.c0[c] + (L.cHot[c] - L.c0[c]) * h;
}
function smooth01(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

function spawnRing(F, site) {
  F.rings.push({ site, bank: F.ringBank, t0: F.t });
  F.ringBank = (F.ringBank + 1) % RING_BANKS;
}

/** The gust the shed rides, in the transitional layer only.
 *  organism/organism.js's `breeze()` IS the wind of this site and the
 *  migrated field below reads it directly off ctx. This is a stand-in for
 *  the seconds before that module exists — same working mean (0.72), and
 *  it stops being consulted the moment the scene does.
 *  Reshaped for the wind-settle grammar: two slow incommensurate cycles
 *  beat against each other under a light flutter, so the wind has real
 *  GUSTS (cresting ~1.06) and real LULLS (sagging ~0.38) every several
 *  seconds instead of a shallow shimmer — the lulls are when settling
 *  spores lose their lift (LULL_THR), and the crests are when the whole
 *  river visibly quickens and lifts (GUST_WAVE / GUST_LIFT). */
function preloadGust(t) {
  return 0.72 + 0.30 * Math.sin(t * 0.82 + 2.9) * Math.sin(t * 0.31 + 0.4)
    + 0.04 * Math.sin(t * 1.61);
}

/* ---------------------------------------------------------------- *
 * THE SCENE-SIDE RENDER HOLD. createHeroSporeField holds the composer while
 * it waits for a field to adopt (the worker path's deferred carry); this is
 * the scene-side last resort, counted from the intro's release. If, for any
 * reason this file has not thought of, the hold is still on that long after
 * the growth began, the composer is released and the event is recorded. It
 * is a little longer than the prelude's own teardown plus its watchdog, so
 * it can only fire when both have failed.
 * ---------------------------------------------------------------- */
const HOLD_CEILING_MS = 7000;

/** The field's seed — one number for the page, its worker and the scene, so
 *  every copy of the field is the same field. */
const PRELUDE_SEED = 0x5be1;

/* ---------------------------------------------------------------- *
 * THE SINGLETON.
 * ---------------------------------------------------------------- *
 * THE ONE AIRBORNE PRELUDE IS THE MACRO ENTRY (organism/macro-entry.js),
 * a classic, import-free script index.html runs before this module. It
 * paints the falling spore and the roots as pre-rendered planes and owns
 * the whole first-paint choreography; this module's job is only to expose
 * that entry behind the API main.js, journey/boot/handoff.js and
 * organism.js already speak (see macroPreload below).
 *
 * THERE IS NO SECOND PRELUDE. The legacy WebGL spore intro that used to
 * live here — createPreload(), its worker half (preludeWorker +
 * organism/hero-spores-worker.js), its raw-GL drawing core and shader
 * pair — has been removed: the macro entry superseded it, and the paths
 * that still evaluated it (`?nointro=1`, `#/inspire`, `?capture`,
 * `?introat`, reduced motion) only ever composed a canvas the scene then
 * discarded. When __macroEntry is absent the module therefore exposes an
 * INERT stand-in (noopPreload): the same surface, no canvas, no loop, no
 * work. HALF TWO — createHeroSporeField() — is untouched: it is the scene's
 * own THREE.Points copy of the field and is unrelated to the removed layer.
 * ---------------------------------------------------------------- */
// The compositor entry owns the only airborne spore. The mushroom's
// own shed supplies all subsequent spores. Keep the existing boot API so
// audio, keyboard navigation and the GPU-readiness gate share one clock.
function macroPreload(entry) {
  let firstDepth;
  return {
    mode: 'macro',
    get contact() { return entry.contact; },
    dustField: entry.dustField,
    get projectingDust() { return entry.released && !entry.gone && !entry.parked; },
    takeRoots: () => entry.takeRoots?.(),
    boot() { performance.mark('hero-spores-live'); },
    get ownsFrame() { return !entry.released && !entry.gone; },
    preludeLandingStatus: () => entry.status(),
    preludeMsUntilStrike: () => entry.gather(),
    /* `true` IS THE USER'S GESTURE, AND ONLY THAT (Astra R2; audit B7 root
       cause D). Every call below is an exit from the prelude, and an exit
       taken before the spore has touched down used to fade the still-falling
       spore out from under the visitor — the reported mid-air disappearance.
       The entry decides that for itself now (see `strike()` in
       organism/macro-entry.js), so an ordinary handover passes nothing and
       keeps the flight alive until it lands. Only an explicit fast handoff —
       a chapter request the visitor actually made — accelerates it. */
    preludeStrike: (fast = false) => entry.strike(fast),
    /* Each of these is an exit from the prelude. They take NO argument: the
       one decision they used to be handed (may this exit destroy the entry?)
       lives on the entry as `retainOnExit`, set once by main.js from the URL
       — see PARK / DISPOSE in organism/macro-entry.js. */
    preludeAbandon: () => entry.dismiss(),
    preludeFadeGround: () => entry.dismiss(),
    preludeDismiss: () => entry.dismiss(),
    stop: entry.stop,
    adopt() {},
    /* The macro entry owns the only airborne prelude, so there is no
       preload field to carry across the seam: organism/organism.js skips
       createHeroSporeField() entirely on this path (macroEntry is true).
       The method exists so the singleton's surface is uniform; `null`
       matches what handOff() returns when there is no carry. */
    handOff: () => null,
    syncCamera(camera, projection, seconds, groundSpan) {
      if (!entry.released || entry.gone) return;
      camera.updateMatrixWorld();
      const m = camera.matrixWorldInverse.elements, p = projection.elements;
      const y = CONTACT_Y;
      const depth = -(m[14] + m[6] * y);
      if (!Number.isFinite(depth) || depth < .01) return entry.stop();
      firstDepth ??= depth;
      const sx = (1 + p[0] * (m[12] + m[4] * y) / depth - p[8]) / 2;
      const sy = (1 - p[5] * (m[13] + m[5] * y) / depth + p[9]) / 2;
      const scale = firstDepth / depth;
      if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(scale)) return;
      entry.grow(sx, sy, scale, seconds, groundSpan);
    },
  };
}

/* THE CONTACT POINT, PUBLISHED (Astra R2; audit B5). The specimen meets the
   ground at the first landing site's own y, and main.js and this module must
   project to the SAME place: `y = 0` and `y = 0.031` are ~10 px apart at the
   shipped framing, which is the mismatch between `/` and `?tune=1` this
   export closes. One home, read by syncCamera below, by main.js's contact
   projection, and by whatever the growth needs next. */
export const CONTACT_Y = LANDING_SITES[0][1];

/** The inert stand-in, for every load that is NOT the macro entry's: a
 *  QA/deep-link/capture/reduced-motion path where __macroEntry is absent.
 *  It holds the singleton's whole surface so main.js, handoff.js and
 *  organism.js read it without a branch, and it does nothing at all — no
 *  canvas, no animation frame, no worker, no GPU. Every status answer is
 *  the settled one the callers already handle: nothing has landed and
 *  nothing is pending, so journey/boot/handoff.js releases on the short
 *  bound rather than waiting on a landing that cannot come; the strike is
 *  now; and no roots were traced. */
function noopPreload() {
  return {
    mode: 'none',
    boot() {},
    stop() {},
    adopt() {},
    syncCamera() {},
    get ownsFrame() { return false; },
    get failed() { return false; },
    preludeLandingStatus: () => ({
      firstImpact: false, firstImpactAt: -1, impactAgeSeconds: 0,
      falling: false, pending: false, released: false,
    }),
    preludeMsUntilStrike: () => 0,
    preludeStrike() {},
    preludeAbandon() {},
    preludeFadeGround() {},
    preludeDismiss() {},
    /* No preload canvas exists on this path, so there is no live field to
       hand the scene. `null` is the documented signal for exactly that:
       createHeroSporeField() then seeds its OWN field from readView()
       (organism/hero-spores.js § HALF TWO) instead of adopting one. This
       is the ONLY caller — organism/organism.js:2701 — and it runs only
       when heroSpores.mode !== 'macro', i.e. here. */
    handOff: () => null,
    takeRoots: () => null,
  };
}

export const heroSpores = globalThis.__macroEntry ? macroPreload(globalThis.__macroEntry) : noopPreload();

// A module script is deferred by definition, so the parser has already
// reached </body> and #stage exists. boot() is guarded and idempotent
// either way; the `document` test is only so the tools that PARSE this
// tree in node can also import it without a DOM.
if (typeof document !== 'undefined') heroSpores.boot();

/* ---------------------------------------------------------------- *
 * HALF TWO — the same field inside the organism's scene.
 * ---------------------------------------------------------------- */

/**
 * Rebuild the preload stream as a THREE.Points in the hero scene, at the
 * exact state the preload layer is holding, and keep advancing it under
 * the organism's OWN wind.
 *
 * THE BASIS IS FROZEN HERE and never re-read. Before this call the view
 * plane follows the viewport, because composing is what that phase is
 * for; after it the field is world-static, so the journey's camera can
 * leave the hero and come back to find the same air. That is the same
 * contract the mushroom's shed has, and it is why a chapter boundary
 * moves nothing.
 *
 * @param ctx  organism.js's shared context — `makePoints`, `pushC`,
 *             `scene`, `addAnimator` and `breeze` come down on it, which
 *             is what lets this module stay free of `three`.
 * @param carried  the preload's live field + view + `fadeDelay` (seconds to
 *             hold before the crossfade begins — handOff() sets it to the
 *             remainder of that layer's entry ramp), or null (the scene
 *             booted without a preload: seed a fresh one off the same law)
 * @param fadeSeconds  the crossfade beat, matched to handOff()'s own
 */
export function createHeroSporeField(ctx, carried, fadeSeconds = 0) {
  const { makePoints, pushC, scene, addAnimator, breeze } = ctx;
  const heroMode = carried ? null : createHeroMode();
  const view = carried ? carried.view : readView(heroMode);
  const F = carried ? carried.field : createField(view, PRELUDE_SEED);
  const B = basisOf(view);
  const origin = [view.camX, view.camY, view.camZ];

  const pos = [], col = [], siz = [];
  for (let i = 0; i < F.n; i++) {
    pos.push(0, 0, 0);
    pushC(col, F.tone[i]);
    siz.push(F.size[i]);
  }
  const pts = makePoints(pos, col, siz, OPACITY);
  // Nothing keys a draw window onto this object, so it keeps makePoints'
  // parked default (-2, -1) and is fully inked from the first frame. That
  // is the point: this air was already here when the visitor arrived, and
  // the intro draws the MUSHROOM into it.
  pts.frustumCulled = false;
  const buf = pts.geometry.attributes.position;
  const colAttr = pts.geometry.attributes.color;

  /** The scene-side half of the choreography's light: the same
   *  F.color x F.fade the preload canvas uploads, written into this
   *  Points' own colour attribute — one brightness law, two renderers,
   *  so a landing collapse or a ring burst is identical on both sides of
   *  the seam. (This also keeps a recycled particle's fresh tone, which
   *  the build-time colours alone would not.) */
  function inkFades() {
    const carr = colAttr.array;
    for (let i = 0; i < F.n; i++) {
      const i3 = i * 3, f = F.fade[i];
      carr[i3] = F.color[i3] * f;
      carr[i3 + 1] = F.color[i3 + 1] * f;
      carr[i3 + 2] = F.color[i3 + 2] * f;
    }
    colAttr.needsUpdate = true;
  }
  inkFades();

  /* THE PARITY THIS FUNCTION OWES, stated because nothing else states it and
     it failed silently once. `basisOf` returns the camera's OWN axes, so a
     particle at view-plane offsets (a, b) and depth d lands in camera space
     at exactly (a, b, -d) — and the scene's perspective camera then divides
     by d * tanHalfFov, which is the preload VERT's own `halfH`. The two
     renderers therefore put the same particle on the same pixel, and the
     seam moves nothing. Break the basis (a sign, a swapped axis, a stale
     fov) and NOTHING ERRORS: the field simply re-composes somewhere else the
     instant the mushroom arrives. The invariant to check after any edit here
     is per-particle screen parity, not that the stream still looks composed. */
  function project() {
    const arr = buf.array;
    for (let i = 0; i < F.n; i++) {
      const i3 = i * 3;
      const a = F.frame[i3], b = F.frame[i3 + 1], d = F.frame[i3 + 2];
      arr[i3] = origin[0] + B.fx * d + B.rx * a + B.ux * b;
      arr[i3 + 1] = origin[1] + B.fy * d + B.ry * a + B.uy * b;
      arr[i3 + 2] = origin[2] + B.fz * d + B.rz * a + B.uz * b;
    }
    buf.needsUpdate = true;
  }
  project();
  scene.add(pts);

  /* The complementary half of handOff()'s linear fade — and it is priced
     on the WALL CLOCK, not on the frame loop's `t`, because the thing it
     has to stay level with is the preload's own wall-clock ramp. Two
     consequences, both wanted: ?capture= freezes the scene clock at t = 0
     with dt = 0 and this ramp still completes, so a frozen frame is shot
     at full brightness rather than at nothing; and the ramp is over
     inside a second, long before organism/intro.js's fast-forward skews
     performance.now(), so it never reads that skew. */
  const gain = pts.material.uniforms.uOpacity;
  const fadeMs = fadeSeconds * 1000;
  /* handOff()'s own wait, carried across so BOTH halves of the crossfade start
     on the same frame. It is the remainder of the preload layer's entry ramp,
     and it is non-zero only when the scene beat that ramp to the screen;
     through it the preload is still the only thing drawing this field, so
     holding the gain at 0 shows exactly the entry already in progress. Zero on
     every capture (?capture= waits for readiness, by which time the ramp is
     long finished), which is what keeps the note above true: a frozen frame is
     still shot at full brightness. */
  const delayMs = (carried && carried.fadeDelay > 0) ? carried.fadeDelay * 1000 : 0;
  let fadeFrom = performance.now() + delayMs;
  let fadeLen = fadeMs;
  let fading = fadeMs > 0;
  if (fading) gain.value = 0;

  /* THE DEFERRED CARRY. A carry may arrive `deferred`: the right field
     SHAPE, but not yet the live one — the caller is still producing it by
     the time the scene wants to seed. Until it is adopted this object is
     held dark and still — nothing to integrate, nothing to draw — and the
     scene's render hold (ctx.holdRender) keeps the frame clear for it. Once
     begin() lands (the caller having copied the field in), the pair of
     linear fades starts on the wall-clock instant both halves were given,
     and for the length of that crossfade this copy rides the field's own
     gust so the two pictures of each spore stay on top of each other until
     the carried half is gone. Every live caller today passes a plain
     (non-deferred) carry; the branch stays because the contract allows one. */
  let adopted = !(carried && carried.deferred);
  let gustEpoch0 = 0;
  let gustUntil = -Infinity;
  if (!adopted) {
    gain.value = 0;
    fading = false;
    // nothing in the scene moves until this field is adopted and the growth
    // begins, so its composer holds a finished frame instead of redrawing it
    // (organism/animation.js holdRender — the worker shares this GPU)
    if (typeof ctx.holdRender === 'function') ctx.holdRender(true, 1);
    carried.whenAdopted(({ fadeFromEpoch, fadeMs: ms, epoch0 }) => {
      // ONE release, owned here: a second begin (which the preload side
      // already rules out) changes nothing
      if (adopted) return;
      if (typeof ctx.holdRender === 'function') ctx.holdRender(false);
      adopted = true;
      fadeFrom = fadeFromEpoch - performance.timeOrigin;
      fadeLen = ms;
      fading = ms > 0;
      gustEpoch0 = epoch0;
      gustUntil = fadeFrom + ms;
      if (!fading) gain.value = OPACITY;
      project();
      inkFades();
    });
  }

  // Registered after 'spore-drift' so the two sheds are integrated in one
  // pass, before any journey-layer animator reads positions. The gust is
  // the organism's own breeze() — from here on there is one wind and one
  // copy of it, and the transitional stand-in above is out of the picture.
  addAnimator('hero-spore-drift', (t, dt) => {
    if (!adopted) {
      // THE LAST RESORT (HOLD_CEILING_MS): the growth was released long ago
      // and this field is still waiting, so the composer is still held. Ask
      // the preload side to settle (its fallback door reports and begins);
      // if even that finds nothing to settle, release the hold here.
      const at = carried && typeof carried.releasedAt === 'function' ? carried.releasedAt() : -1;
      if (at >= 0 && performance.now() - at > HOLD_CEILING_MS) {
        const settled = typeof carried.settle === 'function'
          && carried.settle(`the scene was still held ${HOLD_CEILING_MS} ms after the growth began`);
        if (!adopted) {
          if (!settled) reportPageError('[hero-spores] render hold released by its ceiling');
          if (typeof ctx.holdRender === 'function') ctx.holdRender(false);
          adopted = true;
          gain.value = OPACITY;
          project();
          inkFades();
        }
      }
      if (!adopted) return;
    }
    if (fading) {
      const p = Math.min(1, Math.max(0, (performance.now() - fadeFrom) / fadeLen));
      gain.value = OPACITY * p;
      if (p >= 1) fading = false;
    }
    if (!F.preloadDriven) {
      const nowMs = performance.now();
      const gust = nowMs < gustUntil
        ? preloadGust((performance.timeOrigin + nowMs - gustEpoch0) / 1000)
        : 0.72 + 0.28 * breeze(t);
      advance(F, dt, gust);
    }
    project();
    inkFades();
  });

  return { points: pts, field: F };
}
