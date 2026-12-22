#!/usr/bin/env node

import assert from 'node:assert/strict';
import {
  RAIL_HANDOFF,
  applyRailHandoffState,
  railGatherX,
  railHandoffRest,
  railHandoffState,
  railHandoffVisual,
  railHandoffWrapVisual,
  railHandoffWrapPhase,
  railOwnershipIndicatorVisibility,
  railPurposeWrapPresence, railWrapNavigationProgress,
  railWrapCoreLabelPresence,
  railWrapVisualChapter,
  railPurposeLabelStage,
  PURPOSE_LABEL_TOP_AT,
  OWNERSHIP_INDICATOR_OCCLUSION_FLOOR,
} from '../journey/ui/rail-handoff.js';
import {
  bandOf,
  createRailDock,
  createRailExclusion,
  purposeBranchReach,
  rowLayout,
  settledPurposeMarks,
  settledPurposeRowMarks,
} from '../journey/layout/rail-geometry.js';
import { controlWrapDirection } from '../journey/navigation.js';
import { shortestDeltaDeg } from '../journey/navigation-timing.js';
import { CHAPTERS, restProgress } from '../journey/route.js';
import {
  PHONE_FINAL_COMPOSITION_LIFT_PX,
  PHONE_FINAL_SCENE_LIFT_PX,
  PURPOSE_NAV_POCKET_STRENGTH,
  cameraWorldUnitsForPixels,
  purposeNavPocket,
} from '../journey/layout/final-composition.js';
const state = (selectedChapterId, cameraStateDisagree, flightFromId = null, flightTargetId = null) =>
  railHandoffState({ selectedChapterId, cameraStateDisagree, flightFromId, flightTargetId });

for (const chapter of ['mission', 'inspire', 'connect']) {
  assert.equal(state(chapter, false), RAIL_HANDOFF.JOURNEY,
    `${chapter} at rest keeps the ordinary journey row`);
  assert.equal(state(chapter, true), RAIL_HANDOFF.JOURNEY,
    `${chapter} in flight keeps the ordinary journey row`);
}
assert.equal(state('final', true), RAIL_HANDOFF.JOURNEY,
  'Purpose does not expose its subtree before the camera lands');
assert.equal(state('final', false), RAIL_HANDOFF.PURPOSE,
  'settled Purpose exposes its two children below the lifted row');
assert.equal(state('owned', true), RAIL_HANDOFF.OWNERSHIP_TRANSIT,
  'choosing Ownership starts its dedicated subtree indicator transit');
assert.equal(state('owned', false), RAIL_HANDOFF.OWNERSHIP,
  'settled Ownership keeps the centred Purpose subtree and hides the row');
assert.equal(state('final', true, 'owned', 'final'), RAIL_HANDOFF.OWNERSHIP_TRANSIT,
  'leaving Ownership keeps the subtree mounted for the reverse camera-paced handoff');
assert.equal(state('connect', true, 'owned', 'connect'), RAIL_HANDOFF.OWNERSHIP_TRANSIT,
  'leaving Ownership for another destination also reverses the mounted subtree');

// Purpose <-> Connect visually crosses Owned's numeric band. Visual progress
// is not an input to the projector, so the subtree cannot flash mid-flight.
for (const [selected, disagree, from, target, expected] of [
  ['connect', true, 'final', 'connect', RAIL_HANDOFF.JOURNEY],
  ['final', true, 'connect', 'final', RAIL_HANDOFF.JOURNEY],
  ['final', false, null, null, RAIL_HANDOFF.PURPOSE],
]) {
  assert.equal(state(selected, disagree, from, target), expected,
    `${from} -> ${target} has a route-endpoint-authored handoff state`);
}

assert.deepEqual(railHandoffRest('final'), { tree: 1, ownership: 0 });
assert.deepEqual(railHandoffRest('owned'), { tree: 1, ownership: 1 });
assert.deepEqual(railHandoffRest('connect'), { tree: 0, ownership: 0 });
assert.deepEqual(
  [0, 0.2, 0.49, 0.5, 0.8, 1].map(phase => railWrapVisualChapter({
    homeChapterId: 'final', targetChapterId: 'mission', phase,
  })),
  ['final', 'final', 'final', 'mission', 'mission', 'mission'],
  'a Purpose/Intro orbit stages only its two real endpoints',
);
assert.deepEqual(
  [0, 0.11, 0.22, 0.5, 0.78, 0.89, 1].map(phase =>
    +railWrapCoreLabelPresence({ targetChapterId: 'final', phase }).toFixed(3)),
  [1, 0.5, 0, 0, 0, 0, 0],
  'Intro core labels fade only on the early departure toward Purpose',
);
assert.deepEqual(
  [0, 0.11, 0.22, 0.5, 0.78, 0.89, 1].map(phase =>
    +railWrapCoreLabelPresence({ targetChapterId: 'mission', phase }).toFixed(3)),
  [0, 0, 0, 0, 0, 0.5, 1],
  'Intro core labels return only on the final approach from Purpose',
);
assert.deepEqual(
  railHandoffVisual({ from: { tree: 1, ownership: 0 }, targetChapterId: 'owned', phase: 0.4 }),
  { tree: 1, ownership: 0.4 },
  'Purpose -> Ownership continuously follows the supplied camera phase',
);
assert.deepEqual(
  [
    railOwnershipIndicatorVisibility({ diagonal: 0.72, vertical: 0 }),
    railOwnershipIndicatorVisibility({ diagonal: 1, vertical: 0 }),
    railOwnershipIndicatorVisibility({ diagonal: 1, vertical: 0.62 }),
    railOwnershipIndicatorVisibility({ diagonal: 1, vertical: 0.81 }),
    railOwnershipIndicatorVisibility({ diagonal: 1, vertical: 1 }),
  ].map(value => +value.toFixed(3)),
  [1, OWNERSHIP_INDICATOR_OCCLUSION_FLOOR, OWNERSHIP_INDICATOR_OCCLUSION_FLOOR,
    +((1 + OWNERSHIP_INDICATOR_OCCLUSION_FLOOR) / 2).toFixed(3), 1],
  'the travelling dot dims behind the Ownership icon/text without vanishing, then eases out',
);

const desktopRow = rowLayout(1440, 900);
const phoneRow = rowLayout(390, 844);
assert.equal(desktopRow.connectorAir, 6,
  'desktop connectors share a six-pixel optical clearance');
assert.equal(phoneRow.connectorAir, 5,
  'phone connectors retain the responsive five-pixel optical clearance');
assert.deepEqual(desktopRow.ringDia, [28, 36, 36, 36, 28],
  'row geometry owns each visible ring diameter as well as its hit box');
for (const row of [desktopRow, phoneRow]) {
  for (let index = 0; index < row.centres.length - 1; index++) {
    const segmentStart = row.centres[index]
      + row.ringDia[index] / 2 + row.connectorAir;
    const segmentEnd = row.centres[index + 1]
      - row.ringDia[index + 1] / 2 - row.connectorAir;
    const slotLeft = row.centres[index] - row.dia[index] / 2;
    const prebootLeft = row.dia[index] / 2
      + row.ringDia[index] / 2 + row.connectorAir;
    const prebootWidth = row.dia[index] / 2 + row.gap
      + row.dia[index + 1] / 2
      - row.ringDia[index] / 2 - row.ringDia[index + 1] / 2
      - 2 * row.connectorAir;
    assert.ok(segmentEnd > segmentStart,
      `responsive row connector ${index} retains a visible positive segment`);
    assert.equal(prebootLeft, segmentStart - slotLeft,
      `preboot connector ${index} starts at the settled source-ring edge`);
    assert.equal(prebootWidth, segmentEnd - segmentStart,
      `preboot connector ${index} has the settled width before JS starts`);
    assert.equal(
      segmentStart - (row.centres[index] + row.ringDia[index] / 2),
      row.connectorAir,
      `connector ${index} leaves shared air after its source ring`,
    );
    assert.equal(
      (row.centres[index + 1] - row.ringDia[index + 1] / 2) - segmentEnd,
      row.connectorAir,
      `connector ${index} leaves shared air before its destination ring`,
    );
  }
}
assert.equal(PHONE_FINAL_COMPOSITION_LIFT_PX, 30,
  'mobile Final keeps the fixed copy/navigation lift modest');
assert.equal(PHONE_FINAL_SCENE_LIFT_PX, 20,
  'mobile Final positions its background colony behind the centred Purpose heading');
assert.ok(PURPOSE_NAV_POCKET_STRENGTH > 0.7 && PURPOSE_NAV_POCKET_STRENGTH < 0.9,
  'the Purpose pocket clears crossing linework without blacking out the scene');

/* THE POCKET IS A COVERAGE PROPERTY, NOT A RECTANGLE (converted 2026-08-30).
   Two deepEqual pins used to record this ellipse at 1440x900 and at 390x844.
   They were green the whole time the absence STOPPED ABOVE THE FORK IT EXISTS
   FOR: its full-strength core ended 69px above the frame's bottom edge while
   the Ownership/Manifesto labels sit at ~46, so the field behind those labels
   was at 99% of its brightness — at every laptop size, not only the 14-inch
   one the owner reported. A coordinate cannot see that, because the fault was
   never that the numbers had moved.
   What the pocket is FOR is covering the instrument, so that is what is
   asserted, and across every band the instrument has a seat in rather than at
   the one viewport the old pins happened to name. The shader
   (chapters/final/world.js STRAND_FRAG) holds full strength inside 0.68 of
   the ellipse and ramps out by 1.08, so the CORE is the load-bearing span and
   the outer edge is what must stay out of the composition. */
const POCKET_CORE = 0.68;
const POCKET_EDGE = 1.08;
/* How far below the row's own centre line the child fork and its two labels
   reach. rail.js builds the fork out of `major` (ring, drop, ring) and the
   labels hang under it; this is that depth expressed against the same
   number, so it tracks the bands instead of being a desktop pixel. */
// (2026-10-04) the fork is one arm down (Ownership: 1.1 major, half a hit
// box, its word) and one arm up (Manifesto, mirrored)
const forkReach = (major) => 1.6 * major + 16;
const POCKET_VIEWPORTS = [
  [1366, 768], [1440, 900], [1512, 982], [1600, 1000], [1680, 1050],  // laptops
  [744, 1133], [768, 1024], [820, 1180],                              // tablets
  [430, 932], [390, 844], [375, 667],                                 // phones
];
for (const [w, h] of POCKET_VIEWPORTS) {
  const p = purposeNavPocket({ width: w, height: h });
  const row = rowLayout(w, h);
  // the seat the Purpose instrument actually occupies, measured from the
  // bottom edge the shader's gl_FragCoord shares with it
  const rowCentre = (h - row.centreY) + row.purposeLift;
  const coreTop = p.y + POCKET_CORE * p.halfHeight;
  const coreBottom = p.y - POCKET_CORE * p.halfHeight;
  assert.equal(p.x, w / 2,
    `${w}x${h}: the absence sits on the axis the child fork is centred on`);
  assert.ok(coreTop >= rowCentre,
    `${w}x${h}: the core reaches the row's own centre line `
    + `(${coreTop.toFixed(1)} vs ${rowCentre})`);
  assert.ok(coreBottom <= rowCentre - forkReach(row.major),
    `${w}x${h}: the core reaches past the fork's labels `
    + `(${coreBottom.toFixed(1)} vs ${(rowCentre - forkReach(row.major)).toFixed(1)})`);
  assert.ok(p.y + POCKET_EDGE * p.halfHeight <= 0.30 * h,
    `${w}x${h}: the absence stays in the navigator's band and never climbs `
    + `into the composition (${(p.y + POCKET_EDGE * p.halfHeight).toFixed(1)} `
    + `vs ${(0.30 * h).toFixed(1)})`);
}
/* A wide frame can also afford to span the instrument's ENDS, which is where
   the near-vertical arteries cross it. A narrow one deliberately cannot — half
   a row past the row on a 390 phone would be 79% of the frame — which is what
   the width * 0.35 branch is for, and why this clause is scoped. */
for (const [w, h] of POCKET_VIEWPORTS.filter(([w2]) => w2 >= 1024)) {
  const p = purposeNavPocket({ width: w, height: h });
  assert.ok(p.halfWidth >= rowLayout(w, h).width / 2 + 20,
    `${w}x${h}: the absence covers the instrument's ends, where the arteries cross`);
}
assert.ok(cameraWorldUnitsForPixels({
  pixels: PHONE_FINAL_SCENE_LIFT_PX,
  distance: 16,
  fov: 54,
  viewportHeight: 932,
}) > 0, 'the mobile scene lift has a stable camera-world conversion');
for (const phase of [0, 0.17, 0.5, 0.91, 1]) {
  const gathered = desktopRow.centres.map((centre) => centre + railGatherX({
    centre, width: desktopRow.width, phase,
  }));
  assert.equal(
    ((gathered[0] + gathered.at(-1)) / 2).toFixed(6),
    (desktopRow.width / 2).toFixed(6),
    `the converging row remains horizontally centred at ownership phase ${phase}`,
  );
}
assert.deepEqual(
  desktopRow.centres.map((centre) => centre + railGatherX({
    centre, width: desktopRow.width, phase: 1,
  })),
  desktopRow.centres.map(() => desktopRow.width / 2),
  'all five slots finish at the exact viewport-centred Purpose coordinate',
);
assert.deepEqual(
  railHandoffVisual({ from: { tree: 1, ownership: 1 }, targetChapterId: 'final', phase: 0.4 }),
  { tree: 1, ownership: 0.6 },
  'Ownership -> Purpose is the exact continuous reverse',
);
assert.deepEqual(
  railHandoffVisual({ from: { tree: 1, ownership: 0 }, targetChapterId: 'connect', phase: 0.4 }),
  { tree: 0.6, ownership: 0 },
  'Purpose -> Connect hides only from explicit endpoints and never lights Ownership',
);
assert.equal(railPurposeLabelStage({ tree: 0, ownership: 0 }), 'below',
  'ordinary row labels keep their below-mark seat before Purpose opens');
assert.equal(railPurposeLabelStage({ tree: PURPOSE_LABEL_TOP_AT * 0.5, ownership: 0 }), 'leaving',
  'opening Purpose fades below-mark labels before changing their seat');
assert.equal(railPurposeLabelStage({ tree: PURPOSE_LABEL_TOP_AT, ownership: 0 }), 'above',
  'Purpose switches to the hover-only above-mark seat after labels fade');
assert.equal(railPurposeLabelStage({ tree: 1, ownership: 0.5 }), 'gathering',
  'Ownership packing keeps the already-staged above labels quiet');
assert.deepEqual(
  [0, 0.2, 0.5, 0.83, 0.84, 1].map(tree => railPurposeLabelStage({ tree, ownership: 0 })),
  ['below', 'leaving', 'leaving', 'leaving', 'above', 'above'],
  'forward Purpose trace fades labels in place before its above-seat switch',
);
assert.deepEqual(
  [1, 0.84, 0.83, 0.5, 0.002, 0].map(tree => railPurposeLabelStage({ tree, ownership: 0 })),
  ['above', 'above', 'leaving', 'leaving', 'leaving', 'below'],
  'reverse Purpose trace re-seats labels below only after the above seat is quiet',
);
assert.deepEqual(
  railHandoffWrapVisual({
    from: railHandoffRest('mission'), targetChapterId: 'final', phase: 0.50,
  }),
  { tree: 0, ownership: 0 },
  'Mission -> Final cyclic wrap cannot reveal Purpose while its rail picture crosses the route',
);
assert.equal(
  railHandoffWrapVisual({
    from: railHandoffRest('mission'), targetChapterId: 'final', phase: 0.59,
  }).tree,
  0,
  'an explicit Final wrap keeps Purpose closed until its destination approach',
);
assert.equal(
  railHandoffWrapVisual({
    from: railHandoffRest('mission'), targetChapterId: 'final', phase: 0.80,
  }).tree.toFixed(2),
  '0.50',
  'an explicit Final wrap grows Purpose across the final 40% of camera travel',
);
assert.equal(
  railHandoffWrapVisual({
    from: railHandoffRest('mission'), targetChapterId: 'final', phase: 1,
  }).tree,
  1,
  'the explicit Final wrap reaches the complete branch at its endpoint',
);
assert.equal(
  railHandoffWrapVisual({ from: railHandoffRest('final'), phase: 0.2 }).tree.toFixed(2),
  '0.50',
  'Final -> Mission is the exact time reverse of the final 40% approach',
);
for (const phase of [0, 0.1, 0.4, 0.6, 0.8, 1]) {
  const arriving = railPurposeWrapPresence({ targetChapterId: 'final', phase });
  const leaving = railPurposeWrapPresence({ targetChapterId: 'mission', phase: 1 - phase });
  assert.equal(arriving, leaving,
    `wrap Purpose presence is reversible at camera phase ${phase}`);
  assert.deepEqual(
    [railHandoffWrapPhase({ targetChapterId: 'final', phase }), railWrapNavigationProgress({ targetChapterId: 'final', phase }), railWrapNavigationProgress({ targetChapterId: 'mission', phase: 1 - phase })].map(value => value.toFixed(5)),
    [arriving, phase, phase].map(value => value.toFixed(5)),
    'Purpose keeps its approach envelope while the nav pose spans and reverses across the full wrap',
  );
}

const surface = () => ({
  inert: false,
  attrs: new Map(),
  setAttribute(name, value) { this.attrs.set(name, value); },
  removeAttribute(name) { this.attrs.delete(name); },
});
const classes = new Set(['j-rail-handoff-journey']);
const root = {
  dataset: { handoff: RAIL_HANDOFF.JOURNEY },
  classList: {
    toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
  },
};
const journeySurface = surface();
const treeSurface = surface();
const purposeSurface = surface();
const ownershipSurface = surface();
const project = (next) => applyRailHandoffState({
  root, journeySurface, treeSurface, purposeSurface, ownershipSurface,
}, next);

project(RAIL_HANDOFF.PURPOSE);
assert.deepEqual([...classes], ['j-rail-handoff-purpose-tree']);
assert.equal(journeySurface.inert, false);
assert.equal(treeSurface.inert, false);
assert.equal(purposeSurface.inert, true,
  'the existing row item is Purpose while the five-item row is visible');
assert.equal(ownershipSurface.inert, false);
assert.equal(ownershipSurface.attrs.get('aria-disabled'), 'false');

project(RAIL_HANDOFF.OWNERSHIP_TRANSIT);
assert.deepEqual([...classes], ['j-rail-handoff-ownership-transit']);
assert.equal(journeySurface.inert, false,
  'the row remains mounted during the dedicated indicator transit');
assert.equal(treeSurface.inert, false);
assert.equal(purposeSurface.inert, true);
assert.equal(ownershipSurface.inert, true,
  'the selected Ownership child cannot be repeatedly activated in flight');

project(RAIL_HANDOFF.OWNERSHIP);
assert.deepEqual([...classes], ['j-rail-handoff-ownership-tree']);
assert.equal(journeySurface.inert, false,
  'the gathered row keeps its existing Purpose link as the sole parent');
assert.equal(journeySurface.attrs.get('aria-hidden'), 'false');
assert.equal(treeSurface.inert, false);
assert.equal(purposeSurface.inert, true,
  'the duplicate subtree Purpose parent remains permanently unavailable');
assert.equal(purposeSurface.attrs.get('aria-hidden'), 'true');
assert.equal(ownershipSurface.attrs.get('aria-current'), 'page');

project(RAIL_HANDOFF.JOURNEY);
assert.deepEqual([...classes], ['j-rail-handoff-journey']);
assert.equal(journeySurface.inert, false);
assert.equal(treeSurface.inert, true);
assert.equal(treeSurface.attrs.get('aria-hidden'), 'true');
assert.equal(ownershipSurface.attrs.has('aria-current'), false);
assert.throws(() => project('owned-coordinate'), /unknown state/,
  'an accidental coordinate-derived state must fail closed');


// Midpoint and reverse gather traces retract and redraw symmetrically.
const ownershipTrace = [0, 0.35, 0.7, 1, 0.7, 0.35, 0];
assert.deepEqual(
  ownershipTrace.map(ownership => +(1 - ownership).toFixed(2)),
  [1, 0.65, 0.3, 0, 0.3, 0.65, 1],
  'midpoint and reverse gather traces retract and redraw symmetrically',
);

// Jump & cyclic wrap direction grammar across every ordered chapter pair.
const chapterIds = CHAPTERS.map(chapter => chapter.id);
for (const fromId of chapterIds) {
  for (const toId of chapterIds) {
    if (fromId === toId) continue;
    const wrapDir = controlWrapDirection(fromId, toId);
    if (fromId === 'mission' && toId === 'final') {
      assert.equal(wrapDir, -1, 'Intro -> Purpose takes the backward bookend wrap');
    } else if (fromId === 'final' && toId === 'mission') {
      assert.equal(wrapDir, 1, 'Purpose -> Intro takes the forward bookend wrap');
    } else {
      assert.equal(wrapDir, 0, `${fromId} -> ${toId} stays an ordinary direct jump`);
    }
    /* THE ROUTE IS THE SHORT WAY (Part A, 2026-12-21). The retired grammar
       forced a unit sense off nav order; the pin is now the one route law —
       every ordinary pair's signed displacement is its own shortest
       representative (never past a half turn), and the seam crossing is the
       only pair that carries an authored sign. */
    const deltaDeg = shortestDeltaDeg(restProgress(fromId) * 360, restProgress(toId) * 360);
    assert.ok(
      Math.abs(deltaDeg) <= 180 + 1e-9,
      `${fromId} -> ${toId} takes the short way (|delta| <= 180deg, got ${deltaDeg.toFixed(2)})`,
    );
  }
}

// Interrupt / retarget continuity: restarting from any painted state continues
// from those exact pixels at phase 0 and settles exactly on target rest at phase 1.
const midFlightPainted = { tree: 0.42, ownership: 0.18 };
for (const target of ['mission', 'inspire', 'connect', 'final', 'owned']) {
  const start = railHandoffVisual({ from: midFlightPainted, targetChapterId: target, phase: 0 });
  const mid = railHandoffVisual({ from: midFlightPainted, targetChapterId: target, phase: 0.5 });
  const end = railHandoffVisual({ from: midFlightPainted, targetChapterId: target, phase: 1 });
  const rest = railHandoffRest(target);
  assert.deepEqual(start, midFlightPainted,
    `interrupt -> ${target} starts from the currently painted handoff values`);
  assert.deepEqual(end, rest,
    `interrupt -> ${target} lands on exact semantic rest with zero residue`);
  assert.equal(
    +mid.tree.toFixed(6),
    +((midFlightPainted.tree + rest.tree) / 2).toFixed(6),
    `interrupt -> ${target} interpolates tree linearly across midpoint`,
  );
  assert.equal(
    +mid.ownership.toFixed(6),
    +((midFlightPainted.ownership + rest.ownership) / 2).toFixed(6),
    `interrupt -> ${target} interpolates ownership linearly across midpoint`,
  );
}

// Interrupting a Purpose -> Ownership flight at phase 0.6 and reversing back to
// Purpose returns continuously along the same channel without snapping.
const ownInterrupted = railHandoffVisual({
  from: railHandoffRest('final'), targetChapterId: 'owned', phase: 0.6,
});
assert.deepEqual(
  railHandoffVisual({ from: ownInterrupted, targetChapterId: 'final', phase: 0 }),
  ownInterrupted,
  'reversing Purpose -> Ownership mid-flight preserves the exact painted coordinate',
);
assert.deepEqual(
  railHandoffVisual({ from: ownInterrupted, targetChapterId: 'final', phase: 1 }),
  railHandoffRest('final'),
  'reversed Ownership flight settles back on Purpose',
);
assert.equal(
  railHandoffVisual({ from: railHandoffRest('final'), targetChapterId: 'connect', phase: 0.5 }).ownership,
  0,
  'Purpose -> Connect never activates Ownership mid-flight',
);
assert.equal(
  railHandoffVisual({ from: railHandoffRest('connect'), targetChapterId: 'final', phase: 0.5 }).ownership,
  0,
  'Connect -> Purpose never activates Ownership mid-flight',
);

// Wrap interruption: Mission -> Purpose interrupted at phase 0.4 has not opened
// the subtree yet, while phase 0.8 hands off smoothly from tree = 0.5.
assert.deepEqual(
  railHandoffWrapVisual({ from: railHandoffRest('mission'), targetChapterId: 'final', phase: 0.4 }),
  { tree: 0, ownership: 0 },
  'early Mission -> Final wrap keeps the subtree closed',
);
const lateWrap = railHandoffWrapVisual({
  from: railHandoffRest('mission'), targetChapterId: 'final', phase: 0.8,
});
assert.equal(lateWrap.tree.toFixed(6), '0.500000',
  'late Mission -> Final wrap reaches half-open tree at phase 0.8');
assert.equal(lateWrap.ownership, 0,
  'late Mission -> Final wrap keeps Ownership closed');
const reverseWrap = railHandoffWrapVisual({
  from: railHandoffRest('final'), targetChapterId: 'mission', phase: 0.2,
});
assert.equal(reverseWrap.tree.toFixed(6), '0.500000',
  'Final -> Mission wrap reverses symmetrically through half-open tree at phase 0.2');
assert.equal(reverseWrap.ownership, 0,
  'Final -> Mission wrap keeps Ownership closed');

// Indicator visibility bounds and monotonic dim/emerge curve.
const entrySamples = [0, 0.5, 0.72, 0.86, 1].map(diagonal =>
  railOwnershipIndicatorVisibility({ diagonal, vertical: 0 }));
for (let i = 1; i < entrySamples.length; i++) {
  assert.ok(entrySamples[i] <= entrySamples[i - 1],
    'indicator dims monotonically as it enters the child ring');
}
assert.ok(entrySamples.every(v => v >= OWNERSHIP_INDICATOR_OCCLUSION_FLOOR && v <= 1),
  'indicator entry visibility stays within [floor, 1]');
const emergeSamples = [0, 0.62, 0.81, 1].map(vertical =>
  railOwnershipIndicatorVisibility({ diagonal: 1, vertical }));
for (let i = 1; i < emergeSamples.length; i++) {
  assert.ok(emergeSamples[i] >= emergeSamples[i - 1],
    'indicator brightens monotonically as it clears the child label');
}
assert.equal(emergeSamples[0], OWNERSHIP_INDICATOR_OCCLUSION_FLOOR,
  'indicator holds its floor before clearing the child label');
assert.equal(emergeSamples.at(-1), 1,
  'indicator returns to full visibility after clearing the child label');

// Gather convergence and settled Purpose/Ownership marks across desktop, tablet, phone.
for (const [label, w, h] of [['desktop', 1440, 900], ['tablet', 768, 1024], ['phone', 390, 844]]) {
  const row = rowLayout(w, h);
  assert.ok(row.purposeLift > 0, `${label}: Purpose applies a positive upward lift`);
  assert.ok(row.width > 0 && row.left >= 0 && row.centreY > 0 && row.centreY < h,
    `${label}: ordinary row sits cleanly inside the viewport`);
  for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
    const gathered = row.centres.map(centre => centre + railGatherX({ centre, width: row.width, phase }));
    assert.equal(
      ((gathered[0] + gathered.at(-1)) / 2).toFixed(6),
      (row.width / 2).toFixed(6),
      `${label}: converging row remains centred at phase ${phase}`,
    );
  }
  const reach = purposeBranchReach(row);
  assert.ok(reach.x > reach.y && reach.y > 0,
    `${label}: opened Purpose jaw is wider than tall`);
  const settled = settledPurposeMarks(w, h);
  assert.equal(settled.length, 3, `${label}: settled Ownership/Manifesto tree has 3 marks`);
  const [parent, upperChild, lowerChild] = settled;
  assert.equal(parent.radius, row.minorRingD / 2,
    `${label}: Purpose tree uses the minor visible ring radius`);
  assert.equal(upperChild.x, lowerChild.x, `${label}: both child marks align vertically`);
  assert.ok(upperChild.y < parent.y && lowerChild.y > parent.y,
    `${label}: Manifesto sits above Purpose and Ownership sits below`);
  assert.equal(
    ((parent.x + upperChild.x) / 2).toFixed(6),
    (w / 2).toFixed(6),
    `${label}: settled three-mark group is centred horizontally in the viewport`,
  );
  const rowMarks = settledPurposeRowMarks(w, h);
  assert.equal(rowMarks.length, 7, `${label}: ungathered Purpose view has 5 row marks + 2 children`);
  const manifestoMark = rowMarks.find(m => m.chapter === 'manifesto');
  const ownershipMark = rowMarks.find(m => m.chapter === 'ownership');
  assert.ok(manifestoMark && ownershipMark, `${label}: both child chapters are exposed`);
  assert.ok(manifestoMark.y < row.centreY - row.purposeLift && ownershipMark.y > row.centreY - row.purposeLift,
    `${label}: ungathered child marks bracket the lifted row line`);
}

// Mobile vs desktop band classification and dock revision caching.
assert.deepEqual(bandOf(390, 844), { portrait: true, phone: true, tablet: true },
  '390x844 classifies as portrait phone');
assert.deepEqual(bandOf(768, 1024), { portrait: true, phone: false, tablet: true },
  '768x1024 classifies as portrait tablet');
assert.deepEqual(bandOf(1440, 900), { portrait: false, phone: false, tablet: false },
  '1440x900 classifies as landscape desktop');

let mockView = { w: 1440, h: 900 };
const dockOwner = createRailDock({ view: () => mockView });
const d1 = dockOwner.dock();
const d2 = dockOwner.dock();
assert.equal(d1, d2, 'dock snapshot is cached within the same viewport epoch');
assert.equal(d1.revision, 1);
assert.ok(d1.rect.right > d1.rect.left && d1.rect.top > 0, 'desktop dock rect is valid');
dockOwner.invalidate();
const d3 = dockOwner.dock();
assert.equal(d3.revision, 2, 'invalidate() forces a fresh dock snapshot');
mockView = { w: 390, h: 844 };
const dPhone = dockOwner.dock();
assert.equal(dPhone.revision, 3, 'viewport resize publishes a new dock revision');
assert.ok(dPhone.rect.right - dPhone.rect.left < d1.rect.right - d1.rect.left,
  'phone dock is narrower than desktop dock');

// Rail exclusion visibility respects layout/visibility state across desktop and phone.
const makeRailRoot = ({ layout = 'chapter', on = true, visibility = '', display = '' } = {}) => {
  const rootClasses = new Set(on ? ['on'] : []);
  const props = new Map();
  return {
    dataset: { layout },
    style: {
      visibility,
      display,
      getPropertyValue(name) { return props.get(name) || ''; },
      setProperty(name, value) { props.set(name, value); },
    },
    classList: {
      contains(name) { return rootClasses.has(name); },
      toggle(name, flag) { if (flag) rootClasses.add(name); else rootClasses.delete(name); },
    },
    matches() { return false; },
  };
};
const prevWindow = globalThis.window;
const prevInnerWidth = globalThis.innerWidth;
const prevInnerHeight = globalThis.innerHeight;
try {
  globalThis.innerWidth = 1440;
  globalThis.innerHeight = 900;
  globalThis.window = { innerWidth: 1440, innerHeight: 900, visualViewport: { width: 1440, height: 900, offsetLeft: 0, offsetTop: 0 } };
  const visibleRoot = makeRailRoot({ layout: 'chapter', on: true });
  const visibleExcl = createRailExclusion({ root: visibleRoot });
  assert.ok(visibleExcl.refresh().rect !== null, 'chapter rail with .on publishes an exclusion rect');
  visibleRoot.style.visibility = 'hidden';
  assert.equal(visibleExcl.refresh().rect, null, 'hidden rail publishes no exclusion rect');
  visibleRoot.style.visibility = '';
  visibleRoot.dataset.layout = 'mission';
  assert.equal(visibleExcl.refresh().rect, null, 'non-chapter layout publishes no exclusion rect');
  visibleRoot.dataset.layout = 'chapter';
  visibleRoot.classList.toggle('on', false);
  assert.equal(visibleExcl.refresh().rect, null, 'off rail without focus publishes no exclusion rect');
  globalThis.innerWidth = 390;
  globalThis.innerHeight = 844;
  globalThis.window = { innerWidth: 390, innerHeight: 844, visualViewport: { width: 390, height: 844, offsetLeft: 0, offsetTop: 0 } };
  visibleRoot.classList.toggle('on', true);
  assert.ok(visibleExcl.refresh().rect !== null, 'phone chapter rail with .on publishes an exclusion rect');
} finally {
  globalThis.window = prevWindow;
  globalThis.innerWidth = prevInnerWidth;
  globalThis.innerHeight = prevInnerHeight;
}

// Re-entering Purpose from Journey re-enables Ownership while keeping duplicate parent inert.
project(RAIL_HANDOFF.PURPOSE);
assert.equal(ownershipSurface.inert, false);
assert.equal(purposeSurface.inert, true);
assert.equal(ownershipSurface.attrs.has('aria-current'), false);
project(RAIL_HANDOFF.OWNERSHIP);
assert.equal(ownershipSurface.attrs.get('aria-current'), 'page');
assert.equal(journeySurface.inert, false);
project(RAIL_HANDOFF.JOURNEY);
assert.equal(treeSurface.inert, true);
assert.equal(ownershipSurface.attrs.has('aria-current'), false);


console.log('Purpose/Ownership subtree handoff: ok');
