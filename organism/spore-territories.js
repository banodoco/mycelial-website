import { EXIT_SLOT } from '../inspire-exits.js';

/** Divide the shed between the three exits as it appears from one composed
 *  camera. Rays through that fixed eye keep both borders clear at the rest,
 *  whatever the depth of the dust, and still when the live camera moves.
 *
 *  All lengths are view tangents (offset / depth), with y pointing down.
 *  A border hangs straight down from { x, y }, then bends left by `bend`
 *  so that it follows the wind between two streams. */
export function createTerritories({ eye, target, left, right, gap, feather }) {
  const fwd = target.clone().sub(eye).normalize();
  const across = fwd.clone().cross({ x: 0, y: 1, z: 0 }).normalize();
  const down = fwd.clone().cross(across);
  return { eye: eye.clone(), fwd, across, down, left, right, gap, feather, owner: -1 };
}

// Signed distance to a border, positive on its right.
function pastBorder(border, x, y) {
  const drop = Math.max(0, y - border.y);
  const slope = 2 * border.bend * drop;
  return (x - border.x + border.bend * drop * drop) / Math.sqrt(1 + slope * slope);
}

/** Set `territories.owner` to the one exit that may light this point and
 *  return its share: 1 inside the territory, falling to 0 in the valley.
 *  `grain` (0..1, fixed per spore) loosens the edge. */
export function claimSpore(territories, px, py, pz, grain) {
  const { eye, fwd, across, down, left, right, gap, feather } = territories;
  const dx = px - eye.x, dy = py - eye.y, dz = pz - eye.z;
  const depth = dx * fwd.x + dy * fwd.y + dz * fwd.z;
  const x = (dx * across.x + dy * across.y + dz * across.z) / depth;
  const y = (dx * down.x + dy * down.y + dz * down.z) / depth;
  const wander = 0.005 * Math.sin(y * 42) + 0.010 * (grain - 0.5);
  const fromLeft = pastBorder(left, x, y) + wander;
  const fromRight = pastBorder(right, x, y) + wander;
  let inside;
  if (fromRight > 0) {
    territories.owner = EXIT_SLOT.RIGHT;
    inside = fromRight;
  } else if (fromLeft > 0) {
    territories.owner = EXIT_SLOT.CENTER;
    inside = Math.min(fromLeft, -fromRight);
  } else {
    territories.owner = EXIT_SLOT.LEFT;
    inside = Math.min(-fromLeft, -fromRight);
  }
  const t = Math.max(0, Math.min(1, (inside - gap) / feather));
  return t * t * (3 - 2 * t);
}
