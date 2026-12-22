import { visibleSize } from '../../visible-viewport.js';
import { mobileLandingY } from '../layout/rail-geometry.js';
import { LANDING_SITES } from '../../organism/network-skeleton.js';
import { desktopShift, getTuning, scaleFov } from './tune.js';

/* ==================================================================== *
 * journey/boot/hero-mode.js — THE VIEWPORT MODE AND EVERYTHING KEYED BY
 * IT. Lifted out of main.js by B01; the tables below are byte-for-byte
 * the values main.js carried, with their provenance.
 *
 * WHY THIS IS ONE OWNER AND NOT THREE TABLES. `mode` was a `let` in the
 * page entry with five tables beside it — compositions, the Mission
 * truck, world anchors, the live tracker set, and a `mode-*` class on
 * <body> — each keyed by it and each written from a different place. A
 * reader asking "what changes when the viewport crosses a breakpoint?"
 * had to find five answers. There is one here.
 *
 * THE MACHINE (G3). States: the five modes — `desktop`, `deskNarrow`,
 * `compact`, `tablet`, `mobile`. `current` is the binding that encodes
 * the state and it has ONE write site, inside `adopt()`. Events:
 * `resolve()` (pure — what does this viewport measure as, right now),
 * `mount()` (publish the boot mode to <body>), `adopt(mode)` (the
 * transition: take the new mode, re-anchor the trackers, swap the
 * class). Readers: `current()`, `viewFor(mode)`, `tracks`.
 *
 * WHAT THIS IS NOT. It is NOT the viewport authority the replan reserves
 * `aspectProfile` in journey/frame/publication.js for. `getMode()`'s
 * <=620-portrait band is the THIRD copy of a table whose other two were
 * deduped this week (journey/layout/rail-geometry.js, journey/rail.js);
 * this order NAMED it rather than forking it, and building the real
 * authority is a design change that belongs with the frame-publication
 * work. A fourth, DIFFERENT 620 lives in journey/boot/handoff.js's
 * `departMs` — width only, no portrait test — and is not this table.
 * See OPEN-ITEMS D2.
 *
 * THE ORDER main.js CALLS THESE IN IS LOAD-BEARING, and is preserved
 * from the file this came out of: construct (resolve + build trackers)
 * -> createScene(viewFor(current), trackers) -> mount(). The <body>
 * class is published AFTER the scene is built, which is where it was.
 * ==================================================================== */

// --- responsive camera compositions, keyed by mode ---
const VIEWS = {
  // Composition restage (2026-08-19): pan the organism + its projected
  // annotations left by roughly 5-8vw, while the DOM hero copy stays put.
  // A slightly elevated, more distant Intro camera makes the canopy shallower
  // and quieter beside the copy. Chapter cameras retain their own framing.
  desktop: { panX: -1.65, camY: 2.78, camZ: 11.2, targetY: 2.42, fov: 38 },
  compact: { panX: -1.82, camY: 2.72, camZ: 11.9, targetY: 2.52, fov: 38 },  // short landscape (phones)
  deskNarrow: { panX: -1.27, camY: 2.72, camZ: 12.3, targetY: 2.47, fov: 38 }, // landscape aspect < 1.55 (iPads)
  // Prior optical centring pass (ending at panX +0.45): the earlier
  // +0.33 landed the ensemble's geometric bounds on centre, but the bright
  // spore plume and the label column both weight the right side. Another
  // ~11px of leftward screen travel centres the visible energy of the set,
  // not merely its outer box. (2026-08-17, Hannah: "the way on mobile we hide the
  // main button and centre align the mushroom with the labels — do the same
  // on tablet"). Same pass as mobile's below: the CTA is gone (hero.css ≤900
  // portrait block), the labels ride runs (RAIL.tablet), and the pan walks
  // the specimen left until the ENSEMBLE reads centred — measured
  // at 768x1024: cap left rim 142, INSPIRE tag right 640, midpoint 391 at
  // panX 0.25; ~91.5 px/unit at this framing puts the optical centre at 0.45.
  // 1.00 -> 0.32 (2026-08-30, owner on iPad Mini portrait: the hero mushroom
  // is "off to one side" and the band should be recomposed like mobile rather
  // than squeezed from desktop). NOTE THE COMMENT ABOVE ARGUED FOR 0.45 AND
  // THE ROW SHIPPED 1.00 — the two had already parted company, and 1.00 is
  // 55px further left than its own stated target. Re-solved against the
  // referent the phone row uses, because that is the one the owner has stated
  // twice: THE STALK SITS ON THE EQUIP CONTROL ("right in the middle of the
  // Equip button ... the feng shui is important", 2026-08-27, mobile: 63).
  // Measured at 744x1133 by the same column-luminance band that pins the
  // phone, Equip's slot centre at x 372: panX 1.00 puts the stalk at 302
  // (70px left, cap rim running off the left edge with 218px of empty right
  // margin), 0.38 at 365, 0.32 at 372 exactly, 0.26 at 378. The plume still
  // weights the right, and it now does the job the old comment wanted of it —
  // counterweighting a cap whose raw margins are 161/125 — instead of being
  // paid for twice. THE CORRECTION IS IN panX AND NOT IN MISSION_RIGHT_PX on
  // purpose: the truck is authored in CSS pixels and converted through
  // innerHeight, so a 69px truck would have carried four times the tablet
  // band's height sensitivity for a composition that does not need any.
  tablet:  { panX: 0.32, camY: 2.72, camZ: 12.0, targetY: 3.82, fov: 50 },
  // Mobile portrait horizontal centring lives in world panX (not CSS-pixel
  // MISSION_RIGHT_PX) so the mushroom silhouette and stalk stay centred over
  // the Equip rail mark across every phone height without innerHeight drift.
  mobile:  { panX: -0.09, camY: 2.95, camZ: 11.5, targetY: 4.50, fov: 64 },
};

/* Mission composition truck, in CSS pixels rather than world units. The
   visual correction is projection-authored, while each responsive view uses a
   different distance/FOV, so viewFor() converts these values through the
   active projection. Moving panX trucks camera and target together: organism,
   particles, bloom and ground all move as one projection while DOM copy/nav
   remain fixed. Portrait keeps only a restrained nudge so the wide cap and
   stipe do not crowd the phone/tablet edge. */
const MISSION_RIGHT_PX = Object.freeze({
  desktop: 20,
  /* 45 -> 75 (2026-08-25, owner: "maybe 30px to the right" on iPad Mini horizontal).
     It is a collision, not a preference: measured at 1024x768 the cap rim cut
     through the word "art" in the headline -- clearance -23.3px, taken from the
     union of the h1's TEXT-NODE rects, because the <h1> box is the wrap column
     and measuring the box hides it. +20 still touches at -3.5px; +30 clears at
     +6.3px; +40 gives visible air. Incidentally closes most of the aspect-1.55
     mode cliff (798.1 vs 795.2px, residual 2.9px) -- the 11.4% scale jump across
     that seam survives and is a separate fix.
     deskNarrow is every landscape window under aspect 1.55, not "iPad": a laptop
     dragged narrow gets this too, and hero-mode.js already refuses device hooks
     ("Physical screen inches are not a web layout input"). */
  deskNarrow: 75,
  compact: 36,
  tablet: 26,
  /* Mobile centring is authored directly in world-space VIEWS.mobile.panX so
     it stays invariant across tall (390x844, 430x932) and short (375x667)
     portrait phones without CSS-pixel-to-world height drift. */
  mobile: 0,
});

// --- per-mode world anchors for the HUD callouts (tuned against screenshots) ---
const ANCHORS = {
  desktop: {
    // inspire raised back up the plume's sweep (2026-08-16, Hannah: the
    // leader should point "higher into the spores, like similar angle to
    // the connect one"): from here the dot sits up-RIGHT of the label's
    // top centre by roughly its drop distance, so the leader reads as one
    // 45° diagonal — CONNECT's angle, mirrored top-down.
    inspire: [3.63, 3.97, -0.50],
    equip:   [0.06, 1.60, 0.22],
    connect: [0.55, 0.04, 1.15],
  },
  compact: {
    inspire: [2.37, 3.20, -1.09], // measured in-plume, clear of the nav
    equip:   [0.05, 0.50, 0.25],
    connect: [0.50, 0.04, 1.60],
  },
  deskNarrow: {
    inspire: [3.50, 3.90, -0.47], // up the plume sweep, same reasoning as desktop
    equip:   [0.06, 1.60, 0.22],
    connect: [0.55, 0.04, 1.15],
  },
  tablet: {
    inspire: [2.52, 3.50, -0.17], // measured in-plume (tablet portrait)
    equip:   [0.06, 1.30, 0.22],
    connect: [0.30, 0.04, 1.30],
  },
  mobile: {
    // raised off the rim exit into the plume's MIDDLE (2026-08-17, Hannah:
    // the tag "should be pointing into the middle of the spores and have a
    // nice angle to it") — the label holds its slot under the side rail
    // (tuckSep in RAIL below), so the anchor alone sets the leader's angle;
    // this projection aims for ~45° at 375x812.
    inspire: [3.20, 4.45, -1.60],
    // equip 1.55 -> 1.25 (2026-08-17, Hannah: "push all the labels down a
    // little bit"): EQUIP's label sits ON its stem row (riseEquip 0), so the
    // whole balanced column is slid by sliding this anchor down the stem —
    // INSPIRE hangs tuckSep above it and CONNECT's rise (RAIL below) came
    // down in step, so the 74px beat survives the shift.
    equip:   [0.06, 1.25, 0.22],
    connect: [-0.12, 0.04, 1.15],
  },
};

// --- breakpoint detection: portrait phones/tablets get their own compositions ---
// The frame is the visible viewport (../../visible-viewport.js), the one box
// the canvas and the DOM share; on desktop it is innerWidth x innerHeight.
function getMode() {
  const { width: w, height: h } = visibleSize();
  const portrait = h > w;
  if (w <= 620 && portrait) return 'mobile';
  if (w <= 900 && portrait) return 'tablet';
  if (!portrait && h <= 560) return 'compact';
  if (!portrait && w / h < 1.55) return 'deskNarrow';
  return 'desktop';
}

// deskNarrow spans aspects 1.25–1.55: interpolate the framing with aspect so
// the right-side callouts keep edge clearance all the way down to 4:3 iPads
function viewFor(mode, tuningOverride) {
  const T = tuningOverride || getTuning();
  const { width: frameW, height: frameH } = visibleSize();
  const v = { ...VIEWS[mode] };
  /* THE HERO'S SIZE IS ONE FOV (Astra R1, the ?tune=1 Hero scale slider).
     Applied FIRST, so every reading below — worldPerPixel, the mobile rest
     pitch, the landscape balance field, the Mission truck and the desktop
     shift's own projection — is computed through the framing the camera will
     actually have. That is what keeps the mushroom, the spores, the roots,
     the glow and the callout anchors scaling TOGETHER about the frame centre
     instead of each drifting by its own factor, and it is why the shift
     sliders stay exact in vw/vh at any scale: their offsets are projected
     through this same fov. At the shipped 1.00 it is `v.fov` unchanged. */
  v.fov = scaleFov(v.fov, T.heroScale);
  if (mode === 'deskNarrow') {
    const t = Math.min(1, Math.max(0, (1.55 - frameW / frameH) / 0.3));
    v.panX = -1.27 + 0.3 * t;
    v.camZ = 12.3 + 0.9 * t;
  }
  if (mode === 'mobile') {
    const t = Math.min(1, Math.max(0, (frameW / frameH - 0.44) / 0.16));
    // base 4.75 -> 4.50 (2026-08-17, Hannah's vertical rebalance: "too much
    // deadspace between the mushroom and text") — LOWERING the look-at
    // lifts the specimen on screen (measured ~55px per unit, and the sign
    // is the trap: a higher target renders the scene lower). The further
    // 0.40 drop (2026-08-27) lifts the phone specimen about 22px so its body
    // reads centrally while the stalk remains aligned with the Equip control.
    // 3.45 -> 3.09 (2026-08-30): the same deadspace had reopened at the TOP.
    // Judged on rendered 430x932 / 390x844 frames against the two pieces of
    // furniture the silhouette is balanced between — the sub's last baseline
    // (y 360) and the navigator's icon row (y 783) — the shipped pose left a
    // 59px black band under the copy while the root flare was buried in the
    // lit ground. The ladder was shot at 0 / +12 / +23 / +35px of lift: +35
    // closes the gap under the copy to 24px and reads top-heavy, +12 still
    // carries visible dead air, and +23 (this value) puts a deliberate 36px
    // of air under the copy AND a clean dark band between the flare and the
    // row. Horizontal composition is untouched — panX and the Equip stalk
    // alignment are a different axis and were not re-solved here.
    // Apply the downward composition shift after the responsive target is
    // resolved, moving camera and target together to preserve the angle.
    const lowerBy = 0.625;
    v.camY += lowerBy;
    v.targetY = 3.13 + 1.65 * t + lowerBy;
    v.camZ = 11.35 + 3.60 * t;
    // Keep the visible mushroom body (stalk base to cap tip) visually centred
    // between Explore and the chapter icons on both compact (375x667) and tall
    // (390x844, 430x932) portrait phones, leaving the spore landing to
    // growthView below.
    const restPitchDownPx = 7 + 18 * (1 - t);
    v.targetY += restPitchDownPx * 2 * v.camZ * Math.tan(v.fov * Math.PI / 360) / frameH;
  }
  /* ONE LANDSCAPE HERO BALANCE FIELD. Physical screen inches are not a web
     layout input: display scaling and window chrome give the same laptop many
     possible CSS widths. Author the requested rightward composition in screen
     space instead. It eases from the reviewed 1024px landscape pose to the
     full 75px correction at 1200px, then holds—no device rectangle, no upper
     cutoff, and no one-pixel cliff. Converting pixels through the active FOV
     keeps the visible correction stable while deskNarrow changes distance. */
  if (frameW > frameH && mode !== 'compact') {
    let mix = (frameW - 1024) / (1200 - 1024);
    mix = Math.max(0, Math.min(1, mix));
    mix = mix * mix * (3 - 2 * mix);
    const worldPerPixel = 2 * v.camZ * Math.tan(v.fov * Math.PI / 360) / frameH;
    v.panX -= 75 * mix * worldPerPixel;
  }
  /* The camera/target truck is the Mission boundary condition captured by the
     journey director. Consequently scroll and the route-faithful direct-click
     compositor depart from (and return to) this exact shifted pose, while the
     analytic Inspire arrival still lands bit-exactly on its existing rest.

     EVERY MODE'S POSE IS A LIVE FUNCTION OF innerHeight, INCLUDING THE TWO
     THAT LOOK FIXED. The conversion below is correct and deliberate: a
     perspective camera at a fixed vertical FOV sees the same world height at
     every viewport size, so world-per-pixel is that span over the frame height,
     and dividing by it is what makes MISSION_RIGHT_PX deliver its authored
     number of CSS PIXELS at any frame height. What that costs is a stale
     pose: `panX` is spent in world units, so a viewport whose height changes
     WITHOUT a breakpoint crossing leaves the camera holding an offset that
     now projects to a different pixel count. Measured on tablet across the
     iPad band (744 wide, 1024 -> 1366) the stale pose lands the stalk 9.0px
     left of where a fresh load at 1366 puts it; compact across 560 -> 320 is
     15.4px. This is why main.js's resize handler re-eases the camera on EVERY
     resize and not only on a breakpoint crossing — a set naming a subset of
     the modes lived here until 2026-08-30 and excluded exactly the two that
     had no other height term to hide behind. */
  const missionShiftPx = MISSION_RIGHT_PX[mode] || 0;
  const missionWorldPerPixel = 2 * v.camZ * Math.tan(v.fov * Math.PI / 360)
    / frameH;
  v.panX -= missionShiftPx * missionWorldPerPixel;
  /* Coordinated desktop camera truck (Astra R1). The reviewed composition is
     shifted left and up by a measured fraction of viewport width/height,
     projected through the active FOV so the authored CSS-pixel displacement
     holds at every aspect. Positive panX moves the subject left; dropping
     both camY and targetY lifts the subject while preserving pitch. */
  /* BOTH DESKTOP MODES TAKE THE TRUCK (2026-12-20). `deskNarrow` is the same
     landscape composition one aspect below 'desktop' — see isDeskComposed in
     journey/boot/tune.js, which owns the rule — so gating this on the exact
     'desktop' mode left every window between 1.25 and 1.55 aspect with the
     sliders doing nothing at all, which is what "the hero shift left doesn't
     work" was. Compact, portrait, tablet and mobile are excluded by the rule
     itself, exactly as before. */
  if (mode === 'desktop' || mode === 'deskNarrow') {
    const shift = desktopShift(frameW, frameH, T);
    const U = 2 * v.camZ * Math.tan(v.fov * Math.PI / 360) / frameH;
    v.panX += shift.x * frameW * U;
    v.camY -= shift.y * frameH * U;
    v.targetY -= shift.y * frameH * U;
  }
  return v;
}

const MODE_CLASSES = ['mode-desktop', 'mode-tablet', 'mode-mobile',
  'mode-compact', 'mode-deskNarrow'];

export function createHeroMode() {
  let current = getMode();

  // live tracker state the scene projects to screen space every frame
  const tracks = {
    connect: { pos: ANCHORS[current].connect.slice(), el: document.getElementById('co-connect') },
    inspire: { pos: ANCHORS[current].inspire.slice(), el: document.getElementById('co-inspire') },
    // STABLE CALLOUTS (Hannah, 2026-08-05): all three are static world anchors.
    //
    // equip used to carry `sway: true`, which pinned it to swayGroup.matrixWorld
    // so it rode the breeze with the stalk — measured at 7.4-12.6 px of
    // horizontal travel, and the one callout that visibly moved. Hannah asked for
    // all three to hold still, so the flag is gone and this is now the anchor's
    // REST position, which (swayGroup being rotation-only, at the origin) is also
    // its sway pivot. The leader still lands on the stalk at every phase of the
    // breeze — the stalk's own excursion at this height is ~0.054 world units,
    // far narrower than the stalk. Full reasoning, measurements and the rejected
    // alternatives are in organism/furniture.js registerTrackers.
    equip:   { pos: ANCHORS[current].equip.slice(),   el: document.getElementById('co-equip') },
  };

  /** Publish the boot mode. Separate from construction because main.js
   *  builds the scene between the two, and the <body> class has always
   *  landed after the scene rather than before it. */
  function mount() {
    document.body.classList.add('mode-' + current);
  }

  /** THE TRANSITION, and the only write site `current` has: take the new
   *  mode, re-anchor the three trackers onto its world anchors, and swap
   *  the class. The caller eases the camera itself, before this, because
   *  the scene handle is the page's and not this module's — the order is
   *  main.js's old applyMode(), unchanged. */
  function adopt(mode) {
    current = mode;
    for (const key of ['inspire', 'equip', 'connect']) {
      const a = ANCHORS[mode][key];
      tracks[key].pos[0] = a[0];
      tracks[key].pos[1] = a[1];
      tracks[key].pos[2] = a[2];
    }
    document.body.classList.remove(...MODE_CLASSES);
    document.body.classList.add('mode-' + mode);
  }

  return {
    tracks,
    current: () => current,
    resolve: getMode,
    viewFor,
    mount,
    adopt,
  };
}

/** Start the landing just above Equip, then pan and pitch with the growth
 * beat to the exact established hero composition. Both the prelude and the
 * real scene consume this solve, including before the rail DOM exists. */
export function growthView(view, mode, progress) {
  if (mode !== 'mobile') return { ...view };
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const ease = p * p * (3 - 2 * p);
  if (p === 1) return { ...view };
  const vp = visibleSize();
  const macroContact = globalThis.__macroEntry?.contact;
  const ndcY = Number.isFinite(macroContact?.y)
    ? 1 - 2 * macroContact.y
    : 1 - 2 * (mobileLandingY(vp.width, vp.top + vp.height) - vp.top) / vp.height;
  // At panX=0 the landing and Equip share the viewport centre. The renderer
  // keeps its eye 0.15 units right of its target; include that in the pitch
  // solve so the prelude and real camera project the same world landing.
  const distance = Math.hypot(view.camZ, 0.15);
  const groundPitch = Math.atan2(LANDING_SITES[0][1] - view.camY, distance);
  const pitch = groundPitch - Math.atan(ndcY * Math.tan(view.fov * Math.PI / 360));
  const initialTargetY = view.camY + distance * Math.tan(pitch);
  return { ...view, panX: view.panX * ease,
    targetY: initialTargetY + (view.targetY - initialTargetY) * ease };
}
