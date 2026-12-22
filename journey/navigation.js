import { JOURNEY_SCHEMA } from './structure.js';

/* ================================================================
   NO TURN GRAMMAR ANY MORE — THE SHORT WAY IS THE ROUTE (Part A,
   2026-12-21)
   ================================================================
   The unified turn grammar used to force a rotational SENSE on every
   rest-departing nav jump from nav order alone ("going left-to-right the
   camera goes around the mushroom in one rotational sense"), and flipped
   13 of the 30 ordered pairs onto the long way round when it landed. The
   storyboard read the cost plainly: Equip -> Connect took +227.67deg where
   -132.33deg arrives at the same pose, throwing away 95.34deg of rotation
   and roughly 46% of the supplied travel distance. The rule never consulted
   the geometry, so it could not know that.
     The route is now the SHORTEST SIGNED DISPLACEMENT between the two
   compositions, resolved once in journey.js from `shortestDeltaDeg`
   (navigation-timing.js) — the one ordinary-route decision, used by the
   duration, the interpolation and every diagnostic alike. The two moves
   that keep an authored route state it where they act: the bookend wraps
   (the seam's own ceremonial lap, journey.js's WAY HOME block) and the
   route-faithful first leg (the authored Mission <-> Inspire scroll
   gesture).
     An OVERTAKEN leg now keeps the short way too, which is what the owner
   asked for in the first place ("a mid-flight change of mind is a step
   back, not a lap") — and because the leg departs from the live painted
   pose, a retarget is continuous with no snap. */

/** The rail is linear, but its two true bookends meet across a hidden seam.
 * Only Intro <-> Outro owns the authored long orbit: its camera path and its
 * hero furniture choreography were designed together for those endpoint
 * poses. Extending the wrap to a near-end chapter makes the camera inherit
 * endpoint-only scale/copy terms mid-flight, producing a visible size pulse
 * and an early hero-text appearance. Every non-bookend pair therefore stays
 * an ordinary direct jump. */
export function controlWrapDirection(fromId, targetId) {
  if (fromId === 'mission' && targetId === 'final') return -1;
  if (fromId === 'final' && targetId === 'mission') return 1;
  return 0;
}

/** Resolve legacy node aliases without changing chapter navigation state.
 *  THE ONLY PLACE ALIASES ARE APPLIED. `structure.js` declares the table;
 *  this applies it. Both doors into the router — the boot deep link and a
 *  hash that arrives afterwards (`state.js` `parseHash`) — come through
 *  here, so a rule added to the schema takes effect at both. */
export function normaliseNode(chapterId, nodeId) {
  if (!nodeId) return null;
  nodeId = JOURNEY_SCHEMA.aliases.nodes[nodeId] || nodeId;
  for (const alias of JOURNEY_SCHEMA.aliases.patterns) {
    if (alias.pattern.test(nodeId)) nodeId = nodeId.replace(alias.pattern, alias.replacement);
  }
  // the epilogue has no detail state
  if (chapterId === 'final') return null;
  return nodeId;
}
