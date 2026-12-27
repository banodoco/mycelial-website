// chapters/equip/index.js — EQUIP.
//
// THE CHAPTER THAT BUILDS NOTHING, AND WHY THAT IS THE DESIGN.
//
// Every other runtime chapter brings a world with it: Inspire's plumes and
// exits, Connect's ground network, Owned's colony, Final's field. Equip brings
// none, and the absence is the point rather than an unfinished edge. Its
// subject is the specimen the visitor has been looking at for three chapters,
// seen from underneath for the first time — the stalk that carries everything
// up, and the gills the spores leave from. Adding geometry there would put
// something between the camera and the two things the chapter exists to show.
//
// So what this module owns is small and exact:
//
//   · TWO HOTSPOTS on the organism's own anatomy, declared through the
//     `visibility` capability. They are placed in the SWAY group's local frame
//     and transformed per call, so they ride the breeze with the specimen
//     instead of sitting on a fixed world point the mushroom leans away from.
//   · THE ARRIVAL RIPPLE. The organism already answers a touch with a wave of
//     brightness travelling out through the mycelium (organism/shaders.js
//     PULSE_GLSL, driven by the 'tap-pulse' animator). This chapter speaks the
//     same language rather than inventing a second one: arriving at the rest
//     rings the STALK, and one beat later the GILLS, and hovering either
//     hotspot rings that one again. Nothing new is drawn; the specimen simply
//     answers, in the vocabulary a visitor who has tapped it already knows.
//   · NOTHING ELSE. There is no `interaction` capability (no hover zone, no
//     committed action) and no scene state to snap, which is why `counts`
//     reports what was registered rather than what was built.
//
// The camera leg — the arc around and in under the cap, and the rest pose it
// settles on — is chapters/equip/camera.js.
import { innerSize, ndcToClientY, visibleSize } from '../../../visible-viewport.js';
import * as THREE from 'three';
import { FIXED_HOTSPOTS } from '../../structure.js';
import { HOTSPOT_ARRIVAL } from '../../constants/copy.js';
import { restProgress } from '../../route.js';
import { createPlumeFade } from '../../plume-fade.js';
import { capOcclusionFor } from '../../cap-occlusion.js';

/* ------------------------------------------------------------------ */
/* The two anatomical anchors                                          */
/* ------------------------------------------------------------------ */
// Both are authored in the SWAY group's local frame — the frame the cap and
// the stipe are both children of — so `worldOf` returns the point the
// specimen is actually at this frame, breeze and tap-ringdown included. A
// world literal would have been correct only in a still frame.
//
// STALK. On the stipe's axis, in the clear band of column between the throat
// and the copy block. The stipe occupies y 0..3.91 with radius <= 0.69
// (measured on the live scene). Under the R3 steep rest the frame's whole
// lower band belongs to the copy — at 430x932 the block spans the full width
// with its top at y 634 — so the anchor has to sit HIGH on the column:
// measured at the rest, (0, 2.30, 0) projects to (269, 688), inside the block,
// and ui/hotspot-frame.js suppresses it outright (that suppression is correct
// and is not something to route around — the chapter's copy owns its area of
// the frame — but a chip that is always suppressed is a chip that does not
// exist). 2.85 projects to (262, 575) there — 59 px above the block — and to
// (820, 589) at 1440x900 and (429, 698) at 744x1133: bare column below the
// throat on all three, checked against each frame's own copy rect.
//
// The anchor is on the AXIS rather than on the near surface because the camera
// orbits it: a surface point would swing across the column as the arc comes
// round, and the chip would appear to slide off the thing it names.
const STALK_LOCAL = new THREE.Vector3(0, 2.85, 0);

// GILLS. On the cap's underside — under the steep rest the fan is a CEILING,
// so the chip's home is up in that ceiling rather than out along a lateral
// fan. The point is on the camera-far side of the throat (local -x, -z), at
// radius 1.5 against a rim radius of ~2.35 — past the throat's crowded hub,
// inside the margin — with its height the gill surface at that radius
// (anatomy.js capUnderPt: CAP_Y 3.15 plus the skirt's shallow rise). The far
// side is what keeps it INSIDE all three frames: the near-side points that
// separate nicely at 1440x900 leave the frame entirely at 430x932 (the old
// anchor projects to x 615 of 430 there). Measured at the rest it lands at
// (919, 148) @1440x900, (546, 273) @744x1133, (358, 225) @430x932 — in the
// lit ceiling on every frame, clear of the copy block on every frame.
const GILL_LOCAL = new THREE.Vector3(-0.9, 3.18, -1.2);

// THE AGENT MARKER ON A PORTRAIT PHONE (2026-10-05, Hannah: "In equip the lower one
// disappears on mobile too"). The phone copy block wraps tall and climbs the
// frame — its top at 634 px of 932 (430 wide), 520 of 844 (390), 343 of 667
// (375) — and STALK_LOCAL's mid-column point projects inside it below 430
// wide, where hotspot-frame.js's copy rule refuses the chip outright (it was
// never drawn at 390 or 375; not a regression of anything in this file). On
// a portrait phone the stalk anchor climbs the column, still on the stalk
// the chip names, until it clears the copy. 3.2 is the stalk's top, where
// it flares into the gills: measured on the live camera (sway-local
// (0, y, 0) projected), 3.2 clears the copy
// with the copy rule's 26 px leave margin on every phone from 360x780 up
// (360x780, 375x812, 390x844, 393x852, 412x915, 430x932). Not on the short
// frames — 360x740 and 375x667 — where the copy covers the whole visible
// stalk (375x667: copy top 343, stalk top at 355). The pulse rings from the
// same point the chip points at.
//
// NOT ONLY PHONES (2026-10-05, a ~1000x710 landscape window: "i cant see the
// lower one"). The landscape copy block is a fixed ~640 px wide (52-692 at
// 1000 wide) while the stalk projects near 0.6 of the width, so below ~1100
// wide the stalk sits under the copy's x-range and the mid-column point lands
// inside its margin (1000x710: copy top 463, point at 454). The stalk top
// clears it (399). It is never closer to the copy than the mid-column point,
// so the gate is simply width. Height matters too (1200x700 still lost it at
// a 1200 gate), so the gate is the HORIZONTAL clearance alone, which needs
// no height: the stalk projects at ~0.559 W and the copy ends at ~0.052 W +
// 640, so the stalk clears the copy's x-range (plus its margin) only from
// ~1290 wide. Below STALK_HIGH_BELOW_W every frame — phone, portrait tablet,
// small landscape — uses the stalk top; wider frames keep the authored
// mid-column.
const STALK_HIGH_BELOW_W = 1300;
const STALK_LOCAL_HIGH = new THREE.Vector3(0, 3.2, 0);
const stalkHigh = () => {
  const { width } = innerSize();
  return width > 0 && width < STALK_HIGH_BELOW_W;
};

// ON A PORTRAIT PHONE THE AGENT RESTS RIGHT ABOVE THE HEADING, AT EVERY
// VISIBLE HEIGHT (2026-11, owner: "Sometimes on mobile ... [it] ends up below
// the Equip sign, and other times it's above the Equip sign. It should be
// right above it consistently.") The chip rides a fixed point on the 3D stalk,
// which projects at a fixed FRACTION of the frame, while the copy block is
// anchored to the frame's BOTTOM by a fixed number of pixels — so every change
// of visible height (the iOS toolbar showing or hiding, Safari's tab bar, a
// shorter phone) slides one against the other. Measured at rest under a fake
// clock, every navigation path agreeing to +-3 px at a given size: chip bottom
// to heading top 101 px at 390x844, 64 at 390x764, 48 at 390x734, 16 at
// 375x667, and at 375x587 the anchor projects onto the heading and the copy
// rule hides the chip. So on a portrait phone the anchor's height on the
// stalk axis is SOLVED, from the live camera, to put the chip's bottom
// AGENT_GAP_PX above the heading's laid-out top, clamped to the stalk
// [STALK_Y_MIN, STALK_LOCAL_HIGH.y]. Where even the stalk top cannot clear
// the copy the copy rule still owns the frame, as before. Every other frame
// (landscape, tablets, desktop) keeps the authored anchors above.
const AGENT_GAP_PX = 24;          // chip bottom -> heading top
const AGENT_BELOW_ANCHOR_PX = 24; // icon-tab chip: anchor -> chip bottom (35 px pill, 11 above)
const STALK_Y_MIN = 0.8;   // the stalk runs 0..3.91; 1.6 still clamped at 390x844 (gap 39 px)
const portraitPhone = () => {
  const { width, height } = innerSize();
  return width < 600 && height > width;
};

/* ------------------------------------------------------------------ */
/* The arrival ripple                                                  */
/* ------------------------------------------------------------------ */
// THE TWO BEATS ARE AUTHORED IN SECONDS, and the gate that starts them is
// dimensionless. That split is deliberate and it is the conversion this file
// declares (CONTRIBUTING.md §5): the ARRIVAL GATE decides WHEN the sequence may
// begin — it is the chapter's own eased copy opacity while scrolling and the
// nav entry's 0..1 clock while flying, both of which mean "how far this arrival
// has come" and neither of which is a duration — and the GAP between the two
// rings is a wall-clock interval, because what it buys is a viewer reading one
// ring before the next one starts. Priced in gate units it would have run at
// whatever rate the wheel happened to turn.
const RIPPLE_GATE_ON = 0.30;    // arrival gate at which the stalk rings
/* THE NAV ENTRY'S OWN ONSET, IN SECONDS OF ITS CLOCK (2026-12-21).
   driveEntry is handed `chapterEntry.f`, which frame-application.js writes as
   smootherstep(elapsed / entryDuration) — so a gate-unit onset would price
   the entry's first beat against a curve whose opening stretch is nearly flat
   (gate 0.015 is 268 ms into the 2.2 s clock). The requested "one crisp beat
   sooner" is a WALL-CLOCK quantity, so it is authored as one: the stalk rings
   ENT_STALK_ONSET_S into the entry clock, and the gate that reaches it is
   derived from the same smootherstep rather than guessed. 2026-12-21 brings
   this in one beat (RIPPLE_ENTRY_BEAT_S) from the old ~280 ms, so both chips
   appear ~180 ms sooner on a nav landing while the ~0.8 s beat between them —
   and the copy-readiness gate the scroll path still reads — are untouched. */
const RIPPLE_ENTRY_BEAT_S = 0.18;   // one crisp beat, shaved off the entry onset
const ENT_STALK_ONSET_S = 0.28 - RIPPLE_ENTRY_BEAT_S;   // = 0.10 s into the 2.2 s entry clock
/** The nav entry clock's own length in seconds — the same value the contract
 *  member `entryDuration` reports, named here because the onset gate above is
 *  derived against it rather than against a copy of the literal. */
const ENTRY_DURATION_S = 2.2;
// Each marker forms with its own expanding welcome. Independent wave slots
// let the stalk finish naturally while the gills begin their next beat.
const RIPPLE_GAP_S = 0.80;
// A POINTER ring may not be re-triggered faster than this. The wave itself
// decays over about 8 s (organism.js's 'tap-pulse' parks pulseT there) and
// there is exactly ONE pointer wave, so a hover that re-armed on every
// enter would let a wobbling pointer restart the same ring forever and it
// would read as a strobe rather than as an answer. The AUTHORED ladder is
// exempt (ring's `authored` flag): its two beats are the introduction itself,
// spaced by RIPPLE_GAP_S above, and holding the second beat to a hover
// throttle would detach it from the chip it answers.
const RIPPLE_REARM_S = 1.10;
// Authored welcomes reach farther through the anatomy than a pointer tap.
// Speed stays gentle; lower spatial falloff makes the expanding front readable,
// and the gill answer remains slightly softer. Hover keeps its original profile.
const RIPPLE_STALK = [1.4, 0.65, 3.2];
const RIPPLE_GILLS = [1.5, 0.75, 2.8];

export function createEquip(sceneApi) {
  const group = new THREE.Group();
  group.name = 'equip';
  // Declared and parented like every other chapter root even though nothing is
  // ever added to it. A chapter whose `group` were a detached object would be
  // the one chapter the scene graph could not account for, and the contract's
  // "never null" would be satisfied by an object that is not in the scene.
  sceneApi.scene.add(group);

  const swayGroup = sceneApi.groups.sway;
  const camera = sceneApi.camera;
  const _w = new THREE.Vector3();

  /* The spore plume steps back while Equip is up, as it does on Connect
     (2026-10-05, Hannah: "Currently they kinda DOMINATE the actual items
     here"): full at the Equip rest, none at the Inspire and Connect rests.
     Shared with Connect so the hand-over between the two neighbours holds
     the plume steady — see journey/plume-fade.js. The same presence lets the
     cap hide the spores above it, since this is the one view from beneath
     it ("they seem to move through the mushroom") — journey/cap-occlusion.js. */
  const capOcclusion = capOcclusionFor(sceneApi);
  const KEEP_EQUIP = 0.40;
  const plumeFade = createPlumeFade(sceneApi, {
    id: 'equip',
    from: restProgress('inspire'), rest: restProgress('equip'), to: restProgress('connect'),
    // Lighter than Connect: with the cap now hiding the plume behind it, 0.20
    // left the underside bare ("makes equip look a little boring, we should
    // have a bit MORE spore noise there"); 0.65 was then "WAY too bright".
    // 0.40, with the lens fade midway too (cap-occlusion.js NEAR_LO/HI), is
    // the asked-for midpoint between the two.
    keep: KEEP_EQUIP,
    onAmount: (a) => capOcclusion.set(a),
  });

  function localOf(id) {
    if (id !== 'agent') return LOCAL_OF[id];
    const solved = portraitPhone() ? agentPhoneLocal() : null;
    return solved || (stalkHigh() ? STALK_LOCAL_HIGH : LOCAL_OF[id]);
  }

  /* The heading's LAID-OUT top (offsets, so the copy's arrival transform
     never moves the target), cached by viewport size and invalidated by
     ResizeObserver and document.fonts.ready so steady frames never force
     layout reads while late font reflows still re-seat cleanly. NaN when
     the block is not laid out. */
  let headTop = NaN, headBox = null, headDirty = true, headEl = null, headAt = -Infinity;
  const headObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { headDirty = true; })
    : null;
  globalThis.document?.fonts?.ready?.then(() => { headDirty = true; });
  function headingTop() {
    const vp = visibleSize();
    if (!headDirty && vp === headBox && headEl?.isConnected
        && (headObserver || performance.now() - headAt < 250)) return headTop;
    headBox = vp;
    if (!headObserver) headAt = performance.now();
    if (!headEl || !headEl.isConnected) {
      if (headEl) headObserver?.disconnect();
      headEl = typeof document === 'undefined' ? null
        : document.querySelector('.j-block[data-chapter="equip"] .j-h');
      if (headObserver && headEl) {
        headObserver.observe(headEl);
        const headBlockObserved = headEl.closest?.('.j-block') || headEl.parentElement;
        if (headBlockObserved) headObserver.observe(headBlockObserved);
      }
    }
    let y = 0;
    for (let el = headEl; el; el = el.offsetParent) y += el.offsetTop;
    headTop = headEl && headEl.offsetHeight > 0 ? y : NaN;
    headDirty = Number.isNaN(headTop);
    return headTop;
  }
  const _sa = new THREE.Vector3();
  const _agentPhone = new THREE.Vector3();
  function stalkScreenY(y) {
    _sa.set(0, y, 0).applyMatrix4(swayGroup.matrixWorld).project(camera);
    return ndcToClientY(_sa.y);
  }
  /** The stalk-axis point whose chip rests AGENT_GAP_PX above the heading,
   *  or null when there is nothing to solve against. Screen y falls
   *  monotonically as the point climbs the axis, but NOT affinely — the phone
   *  camera looks up the stalk from below, and a two-point interpolation over
   *  [STALK_Y_MIN, top] missed by up to 30 px — so the solve is a bisection
   *  (16 steps: under 1/1000 of a unit on the axis). */
  function agentPhoneLocal() {
    if (!swayGroup) return null;
    const top = headingTop();
    if (!(top > 0)) return null;
    let lo = STALK_Y_MIN, hi = STALK_LOCAL_HIGH.y;
    if (!(stalkScreenY(lo) - stalkScreenY(hi) > 1)) return null;   // behind, edge-on, or not yet posed
    const want = top - AGENT_GAP_PX - AGENT_BELOW_ANCHOR_PX;
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) / 2;
      if (stalkScreenY(m) > want) lo = m; else hi = m;   // still too low on screen: climb
    }
    return _agentPhone.set(0, (lo + hi) / 2, 0);
  }

  function worldOf(id) {
    // Refresh the ancestors once per query. All eighteen phone probes and
    // the final world point use this same current sway transform.
    swayGroup?.updateWorldMatrix(true, false);
    _w.copy(localOf(id) || STALK_LOCAL);
    return swayGroup ? _w.applyMatrix4(swayGroup.matrixWorld) : _w;
  }

  const NODES = FIXED_HOTSPOTS.equip;          // ['agent', 'app']
  const LOCAL_OF = { agent: STALK_LOCAL, app: GILL_LOCAL };
  const PROFILE_OF = { agent: RIPPLE_STALK, app: RIPPLE_GILLS };
  const HOVER_PROFILE_OF = { agent: [1.4, 1.5, 1.2], app: [1.5, 1.9, 0.85] };

  let armed = false;
  // NOT `blending`. tools/render-report-lib.mjs's material-flag census greps
  // `\bblending\s*[:=]` across the source, and a local of that name lands two
  // non-material sites in a count that exists to notice a THREE material flag
  // appearing or vanishing. The lifecycle member keeps its declared name;
  // only the local it writes is spelled for what it means.
  let blendOwned = false;
  let gliding = false;
  let copyEase = () => 0;
  let hot = null;
  let selected = null;

  // The arrival ladder. `stage` counts rings already spent (0 = none, 1 = the
  // stalk has rung, 2 = both). THE CLOCK IS READ, NOT ACCUMULATED: neither
  // `drive` nor `driveEntry` is handed a dt (frame-application.js passes p and
  // the entry fraction and nothing else), so the gap between the two rings is
  // measured off the wall clock the wave itself already runs on rather than
  // off a dt this seat does not receive.
  let stage = 0;
  let stalkRangAt = -Infinity;
  let lastRingAt = -Infinity;
  // When each chip's AUTHORED ring fired — the clock its label stands up on
  // (nodeReveal below). null = not yet this arrival (label held at zero);
  // -Infinity = settled by a dt = 0 placement (label standing, no replay).
  // A hover ring never writes these: it re-sounds the wave, it does not
  // re-introduce the subject.
  const revealAt = { agent: null, app: null };
  // Seconds a label takes to stand up after its ring — the chip's rise
  // (hotspot-frame reads the same clock through h.a). Matches
  // HOTSPOT_ARRIVAL.formMs, the site's marker-formation tempo.
  const RISE_S = HOTSPOT_ARRIVAL.formMs / 1000;

  const seconds = () => performance.now() / 1000;

  function ring(id, authored = false) {
    const now = seconds();
    if (!authored && now - lastRingAt < RIPPLE_REARM_S) return false;
    if (!LOCAL_OF[id] || typeof sceneApi.pulseFrom !== 'function') return false;
    lastRingAt = now;
    if (authored) revealAt[id] = now;
    const world = worldOf(id);
    // Let the marker begin condensing before its light breathes through
    // the anatomy; delaying only the wave preserves the label cadence.
    if (authored && sceneApi.welcomeFrom) sceneApi.welcomeFrom(world, PROFILE_OF[id], id === 'agent' ? 0 : 1, 0.22);
    else sceneApi.pulseFrom(world, (authored ? PROFILE_OF : HOVER_PROFILE_OF)[id]);
    return true;
  }

  /** The entry-clock gate that ENT_STALK_ONSET_S reaches, read off the
   *  smootherstep frame-application.js writes into `gate` (f = smootherstep
   *  of elapsed/entryDuration) — the inverse at the onset's own fraction of
   *  the clock, so the authored seconds and the played gate can never drift. */
  function entryOnsetGate() {
    const u = Math.min(1, Math.max(0, ENT_STALK_ONSET_S / ENTRY_DURATION_S));
    return u * u * u * (u * (u * 6 - 15) + 10);
  }

  /** Advance the arrival ladder against one dimensionless gate. Called from
   *  both drive() (scrolled arrival, gate = the copy ease) and driveEntry()
   *  (nav landing, gate = the camera-ready entry clock). Both share the
   *  same two beats; navigation needs no second copy-readiness wait. */
  function advanceIntro(gate, entering = false) {
    if (!armed || (blendOwned && !entering)) return;
    // Navigation already waits for the visible under-cap camera. Begin its
    // first marker ENT_STALK_ONSET_S into the entry clock, while the final
    // camera settle continues — the gate that reaches that instant is read off
    // the SAME smootherstep frame-application.js writes into `gate`, so the
    // beat is authored in seconds and lands on the second it names.
    // Manual scrolling retains the copy-readiness gate and blend protection.
    const onset = entering ? entryOnsetGate() : RIPPLE_GATE_ON;
    if (gate < onset * 0.5) {
      // Left the arrival: re-arm so coming back rings again — and the labels
      // sit back down with their rings, so the return is a whole replay.
      // Half the onset, not the onset itself, so a gate hovering on the
      // threshold cannot ring-reset-ring.
      stage = 0;
      revealAt.agent = revealAt.app = null;
      return;
    }
    if (stage === 0) {
      if (gate < onset) return;
      stage = 1;
      stalkRangAt = seconds();
      ring('agent', true);
      return;
    }
    if (stage === 1 && seconds() - stalkRangAt >= RIPPLE_GAP_S) {
      // The second beat is AUTHORED: it bypasses the pointer re-arm throttle
      // (see RIPPLE_REARM_S) so it lands on its own chip's rise rather than
      // 1.1 s late — and it is never dropped, because an arrival that spent
      // its first ring is still mid-introduction, and losing the gills beat
      // would leave the chapter introducing one of its two subjects.
      if (ring('app', true)) stage = 2;
    }
  }

  function entryReady() {
    const p = camera.position;
    return Math.hypot(p.x, p.z) < 8.0 && p.y > 0 && p.y < 2.6;
  }

  return {
    /* ---- core (journey/chapter-contract.js) ---- */
    id: 'equip',
    group,
    counts: { nodes: NODES.length, meshes: 0 },
    setArmed(on) {
      on = !!on;
      if (on === armed) return;
      armed = on;
      if (!on) { stage = 0; revealAt.agent = revealAt.app = null; }
    },
    get armed() { return armed; },

    /** The dt = 0 PLACEMENT settle. A deep link, a capture or a QA scrollTo
     *  must render the chapter's finished state in one frame, and the finished
     *  state of the arrival ladder is "both rings already spent" — NOT "ring
     *  twice right now". Firing here would put a travelling wave into a frame
     *  that is supposed to be still, and every capture of this pose would catch
     *  the wave at whatever radius the frozen clock happened to hold.
     *
     *  AND IT SETTLES TO WHAT *THIS* PLACEMENT'S GATE SAYS, NOT TO "ARRIVED"
     *  OUTRIGHT (2026-08-31, the owner: "when I load the page, the stuff shows
     *  in the hero for some reason — the 2 labels"). journey.js places EVERY
     *  cold load through `placeAt(0)`, and `snapChapters()` runs `snap()` on
     *  every chapter there, not on the placed one — so an unconditional settle
     *  parked `revealAt` at -Infinity at p = 0 and `nodeReveal` answered 1 at
     *  the hero. The gate below it could not close: a chip with its own reveal
     *  is read against `revealBand`, whose lo edge ui.js opens to the -1
     *  sentinel by construction, because the reveal it was built for (Connect's
     *  hub ignition) is a SCENE LIGHT and is therefore already 0 before its
     *  chapter. This ladder is not a scene light, it is a CLOCK, and a clock
     *  has no opinion about where the route is — so the p-awareness has to come
     *  from here. It comes from the ladder's own gate, at the ladder's own
     *  onset threshold, which is what makes this a settle rather than a second
     *  rule: `snap()` now lands exactly where `advanceIntro` would have left
     *  the ladder had it been driven to this p. A real placement snaps its copy
     *  in the applyFrame that runs BEFORE snapChapters (copy-arrival: `dt === 0
     *  && !railFlight` returns the band target outright), so the read is the
     *  settled gate and a ?p=/?capture= still of the Equip rest lands with both
     *  chips standing exactly as before. A nav click never reaches here — it
     *  places with `snap: false`. */
    snap() {
      const arrived = copyEase() >= RIPPLE_GATE_ON;
      stage = arrived ? 2 : 0;
      stalkRangAt = -Infinity;
      revealAt.agent = revealAt.app = arrived ? -Infinity : null;
    },

    /** NO LANDING SETTLE, AND IT MUST STAY null.
     *
     *  snapChapterLandings (chapter-entry.js) runs at EVERY camera landing. If
     *  this settled the ladder it would spend both rings the instant the camera
     *  stopped — which is exactly the state beginEntry() zeroes so the rings
     *  can play AFTER the arrival, in their authored order, with the gap
     *  between them a viewer can read. The introduction would die on every nav
     *  landing and no capture could see it, because captures are taken at
     *  dt = 0 with the ladder already settled by snap() above. */
    snapLanding: null,

    /* ---- the duck-typed entry/drive lifecycle (chapter-entry.js,
       frame-application.js — deliberately outside the declared contract) ---- */

    /** Scrolled arrival. The gate is the chapter's own eased copy opacity,
     *  which is already the site's answer to "has the camera settled here":
     *  copy-arrival.js holds it down while |dp/dt| is high and breathes it in
     *  once the ride is inside COPY_SETTLE_LO. Gating the rings on it means the
     *  ripple cannot fire past a scrubbing finger. */
    drive(p) { plumeFade.drive(p); advanceIntro(copyEase()); },

    /** A nav landing replays the introduction from the top — labels included:
     *  they sit back down so each can rise again on its own ring. */
    beginEntry() { stage = 0; revealAt.agent = revealAt.app = null; plumeFade.enter(); },
    /** The nav entry's own 0..1 clock, smootherstepped by frame-application. */
    driveEntry(f) { advanceIntro(f, true); },
    /** CAMERA-PURE, and it has to be: the entry clock must not start while the
     *  flight is still out at Inspire's radius, or the stalk would ring into a
     *  frame the stipe is barely in. "Under the cap" is a place, and the two
     *  bounds below say so without naming a chapter or reading p — the eye is
     *  inside 8.0 of the stipe axis (the Inspire rest stands at 11.0 and the
     *  Connect rest at 9.01, so neither neighbour's rest can satisfy it) and
     *  above the ground and below 2.6, under the lowest cap geometry at 2.47.
     *  The lower bound keeps Ownership departures from spending both welcomes
     *  underground before the stalk is visible. These bounds hold across the
     *  portrait fold at 744x1133 and 430x932 — checked, because journey/
     *  portrait.js's dolly is what could have lifted the eye back out. */
    entryReady,
    /** Seconds. Long enough to carry both rings and the gap between them with
     *  room after the second, so the entry does not finish mid-answer. */
    entryDuration: ENTRY_DURATION_S,
    /** Departures suppress ordinary ripples; ready destination entries may form. */
    setBlending(on, dstCamX, durS) { blendOwned = !!on; plumeFade.setBlending(on, durS); },
    setGliding(on) { gliding = !!on; },
    get gliding() { return gliding; },

    /* ---- capabilities ---- */

    /** The lens focal source. journey.js's pickChapterFocus asks the armed
     *  chapter that owns the frame, and from p 0.28 that is this one; without
     *  it the grade would lose its focal hint for the whole leg. The hovered
     *  node when there is one, the stalk otherwise — the stalk is the column
     *  the composition is built around. */
    focus: {
      world() { return worldOf(hot).clone(); },
    },

    interaction: null,

    selection: {
      /** HOVER / FOCUS / TOUCH-ARM, all three through `hot` (ui/hot-state.js
       *  unions them before this is called). The ring on entry is the whole
       *  "softly activated in the same hotspot family" behaviour: the specimen
       *  answers where the pointer is, in the wave language it already speaks.
       *  The release is unconditional — any OFF clears — matching Inspire's
       *  own setHot rather than the guarded form Owned uses. */
      setHot(id, on) {
        if (on) {
          hot = id;
          if (armed && !blendOwned) ring(id);
        } else if (hot === id) hot = null;
        else hot = on ? id : hot;
      },
      setSelected(id, on) { selected = on ? id : (selected === id ? null : selected); },
    },

    visibility: {
      /** Registration order is tab order and label stagger, authored once in
       *  structure.js. Spread, not the frozen export: structure.js deep-freezes
       *  FIXED_HOTSPOTS and a registrar must not be handed an array it might
       *  sort. */
      nodeIds: [...NODES],
      nodeWorld(id) { return worldOf(id).clone(); },
      /** THE REVEAL IS THE LADDER (R3 — this chapter used to declare
       *  `nodeReveal: null` and let both chips ride the copy ease together;
       *  the owner's direction ties each chip's appearance to its own pulse:
       *  "the items should appear going UP, and minor pulses sent through the
       *  thing they're pointing at"). Each label's clock starts the moment
       *  its AUTHORED ring fires (revealAt, written in ring()), so a chip
       *  rises out of the same instant its anatomy answers — the Connect and
       *  Inspire precedent, where nodeReveal ties each label to the event it
       *  names. The old design's settle guarantee is inherited rather than
       *  lost: the ladder itself only advances on the copy ease / entry clock
       *  (advanceIntro), so a ring — and therefore a label — still cannot
       *  fire past a scrubbing finger. A dt = 0 placement INSIDE the arrival
       *  lands settled: snap() parks both revealAt at -Infinity there, and
       *  now - (-Infinity) clamps to a standing label with no wave in frame.
       *  A placement outside it lands at null — this function is a clock and
       *  not a scene light, so nothing below it is p-aware and the whole
       *  answer at p = 0 is the one snap() left here (see snap()). A hover
       *  ring never writes revealAt — it re-sounds the wave, it does not
       *  re-run the entrance. */
      nodeReveal(id) {
        const at = revealAt[id];
        if (at === null) return 0;
        const t = Math.min(1, Math.max(0, (seconds() - at) / RISE_S));
        return t * t * (3 - 2 * t);
      },
      nodeRadius: null,
      labelPolicy: null,
      /** The flag lives here because it describes THIS chapter: two chips
       *  that form directly on the ladder's own reveal rather than waiting
       *  out Connect's 0.72 arrival floor. */
      revealDirect: true,
      revealScrub: false,
      setExcludedNodes: null,
      /** What this receives is `() => ui.copyEase('equip')` — the arrival gate
       *  drive() reads above. */
      bindCopyEase(fn) { copyEase = typeof fn === 'function' ? fn : (() => 0); },
    },

    /* ---- QA surface (unknown root keys are deliberately allowed) ---- */
    transitionTelemetry() {
      const age = sceneApi.welcomeAges();
      // welcomeAt in organism/shaders.js at the wavefront (d = speed *
      // age), relative to each wave's own amplitude. Taps use another slot.
      const ripple = NODES.map((id, i) => {
        const t = age[i];
        if (t <= 0 || t > 4) return 0;
        const [speed, falloff] = PROFILE_OF[id];
        return THREE.MathUtils.smoothstep(t, 0, 0.22) * Math.exp(-(1.15 + speed * falloff) * t);
      });
      return { ripple, age, entryReady: entryReady() };
    },
    get introStage() { return stage; },
    get hot() { return hot; },
    get selected() { return selected; },
    nodeWorldLocal: LOCAL_OF,
  };
}
