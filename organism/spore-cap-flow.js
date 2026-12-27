export const CAP_FLOW_RADIUS_SQ = 8.5;

// Two finite cap coordinates. Normalize by the longer component as in
// Math.hypot, so its contribution to the sum is exactly 1. This avoids
// the temporary argument storage for the variadic operation on every solve.
function scaledRadius(x, z) {
  const a = Math.abs(x), b = Math.abs(z);
  const longer = Math.max(a, b);
  if (!longer) return longer;
  const ratio = Math.min(a, b) / longer;
  return longer * Math.sqrt(1 + ratio * ratio);
}

// A browser may evaluate the two-argument norm with different rounding.
// Preserve that native operation where the normalized sum differs.
const capRadius = Math.hypot(1, 5) === scaledRadius(1, 5) && Math.hypot(3, 5) === scaledRadius(3, 5)
  ? scaledRadius : Math.hypot;

// Enclose both inverse solves on each 1/16 unit square of the authored
// cap. Skip a test only if all points in the square give the same answer.
// Heights and normals used for corrections still come from exact solves.
function capBounds(rimRad, rimYoff) {
  const scale = 16, half = 3 * scale, side = 2 * half;
  const tiles = new Array(side * side);
  const halfWidth = .5 / scale;
  const unknown = { outside: false, low: -Infinity, high: Infinity, floor: -Infinity, clearBelow: -Infinity };
  const outside = { ...unknown, outside: true };
  // The integrator requests these tiles for thousands of points per
  // frame. Keep the repeated lookup separate from the first calculation.
  function measure(i, j) {
    const x = (i + .5) / scale, cz = (j + .5) / scale;
    // Centre the search near the midpoint of the two offsets. This
    // choice only affects tightness. The initial interval covers all
    // shifts from 0 to .15, including the first iterate.
    const shift = .1125 * Math.max(0, 1 - (x * x + cz * cz) / (2.35 * 2.35));
    const cx = x + shift, r = Math.hypot(cx, cz);
    const a = Math.atan2(cz, cx), u = r / rimRad(a);
    // For R = rimRad, R >= 1.99 and |R'| <= 2.35*(.09+.09+.054).
    // Thus |grad(r/R)| = hypot(1, R'/R)/R < .53. After k passes the
    // interval encloses clamped u at iteration k and all later ones.
    // Both solves take at least four steps or reach a fixed point.
    let lo = 0, hi = 1, reach = 0;
    for (let k = 0; k < 3; k++) {
      const dx = halfWidth + Math.max(shift - .075 * (1 - hi * hi), .15 * (1 - lo * lo) - shift);
      reach = Math.sqrt(dx * dx + halfWidth * halfWidth) + 1e-5;
      lo = Math.max(0, u - .53 * reach);
      hi = Math.min(1, u + .53 * reach);
      if (lo > 1 || hi < .09) return outside;
    }
    if (r <= reach) return unknown;
    // Rays tangent to the circle give the extreme angles. The angular
    // derivatives of rimYoff and the margin factor are bounded by
    // .16 + .10 + .13 * sqrt(2/e) / .35 < .59 and .05 respectively.
    const delta = Math.asin(reach / r);
    const rim = rimYoff(a);
    const bottom = rim - .59 * delta, top = rim + .59 * delta;
    const dome = u => 3.15 + 1.22 * Math.pow(Math.cos(u * Math.PI / 2), 1.15);
    // Dome decreases with u. Bound the signed rim term at the appropriate
    // endpoint, then allow for the entire lump and margin displacement.
    const droop = .11 + .05 * Math.cos(a - 3.6);
    const minRim = bottom * Math.pow(bottom < 0 ? hi : lo, 1.6)
      - (droop + .05 * delta) * Math.max(0, (hi - .78) / .22) ** 2;
    // Both lump harmonics are attenuated by sin(πu), which is at most
    // π times the distance to either endpoint. The margin always droops.
    const lump = .064 * Math.min(1, Math.PI * Math.min(hi, 1 - lo)) + 1e-5;
    const low = dome(hi) + minRim - lump;
    // The shallow dome and rolled edge are lowest at hi. The throat
    // displaces most at lo. Include the clearance below the gills.
    const floor = 3.15 + .5 * (1 - hi) ** 1.8 + .03 + minRim
      - .11 * Math.max(0, (hi - .8) / .2) ** 2 - .36 * Math.exp(-((lo / .22) ** 2)) - .056001;
    return {
      outside: false,
      low, floor,
      // Only a tile wholly inside the skirt can exclude an edge crossing.
      clearBelow: lo > .09 && hi < 1 ? Math.min(low - .003, floor - .28) : -Infinity,
      high: dome(lo) + top * Math.pow(top < 0 ? lo : hi, 1.6) + lump
        - (droop - .05 * delta) * Math.max(0, (lo - .78) / .22) ** 2,
    };
  }
  return p => {
    const i = Math.floor(p.x * scale), j = Math.floor(p.z * scale);
    if (i < -half || i >= half || j < -half || j >= half) return unknown;
    const k = (j + half) * side + i + half;
    return tiles[k] ??= measure(i, j);
  };
}

// The cap is a solid obstacle to its own shed. Work in its moving local
// frame, steering air along the lower gill envelope before contact.
export function createCapFlow(capUnderPt, rimRad, capUnderHeight, rimYoff) {
  const underHeight = capUnderHeight ?? ((u, a) => capUnderPt(u, a).y);
  const bounds = capUnderHeight && rimYoff && capBounds(rimRad, rimYoff);
  // Pass the existing vectors and keep the result in local scratch. Passing
  // two floating-point arguments and returning a third can allocate a boxed
  // number for each on every probe in the live integrator.
  const sample = { x: 0, y: 0, z: 0 };
  function surface(x, z) {
    sample.x = x; sample.z = z;
    return sampleSurface(sample) ? sample.y : null;
  }
  function sampleSurface(p, offset) {
    const x = offset === 'x' ? p.x + .005 : p.x;
    const z = offset === 'z' ? p.z + .005 : p.z;
    let u = 0, a = 0;
    for (let j = 0; j < 4; j++) {
      const qx = x + .075 * (1 - Math.min(u * u, 1));
      a = Math.atan2(z, qx); u = capRadius(qx, z) / rimRad(a);
      // Once the clamped offset is zero and stays zero, every remaining
      // iteration would evaluate the same point.
      if (qx === x && u >= 1) break;
    }
    if (u >= 1 || u <= .09) return false;
    sample.y = underHeight(u, a) - .056;
    return true;
  }
  function topHeight(x, z) {
    let u = 0, a = 0;
    for (let j = 0; j < 6; j++) {
      const qx = x + .15 * (1 - Math.min(u * u, 1));
      a = Math.atan2(z, qx); u = capRadius(qx, z) / rimRad(a);
      // Once the clamped offset is zero and stays zero, every remaining
      // iteration would evaluate the same point.
      if (qx === x && u >= 1) break;
    }
    u = Math.min(u, 1);
    if (a < 0) a += Math.PI * 2;
    const fold = Math.atan2(Math.sin(a - 5.3), Math.cos(a - 5.3)) / .35;
    const rim = -.16 * Math.cos(a - 3.6) + .05 * Math.cos(2 * a + .7) - .13 * Math.exp(-fold * fold);
    const margin = Math.max(0, (u - .78) / .22);
    const lump = (.038 * Math.sin(u * 6.3 + a * 2.1 + 1)
      + .026 * Math.sin(u * 9.7 - a * 3.3 + 2)) * Math.sin(Math.PI * u);
    return 3.15 + 1.22 * Math.pow(Math.max(0, Math.cos(u * Math.PI / 2)), 1.15)
      + rim * Math.pow(u, 1.6) - (.11 + .05 * Math.cos(a - 3.6)) * margin * margin + lump;
  }
  function seed(p, clearance = .16, knownSurface) {
    if (p.y < 2.3 || p.y > 4.5 || p.x * p.x + p.z * p.z > CAP_FLOW_RADIUS_SQ) return;
    if (knownSurface === null) return;
    const tile = bounds && bounds(p);
    if (tile && (tile.outside || p.y > tile.high || p.y < tile.floor - clearance)) return;
    if ((!tile || p.y > tile.low) && p.y > topHeight(p.x, p.z)) return;
    const h = knownSurface === undefined ? surface(p.x, p.z) : knownSurface;
    // Only initialization: born-in-flesh samples belong below their gills.
    // No live position is ever remapped this way.
    if (h !== null && p.y > h - clearance) { p.y = h - clearance; return true; }
  }
  // Keep the single-step API for callers already working in local space.
  const single = { dt: 0, worldToCap: null };
  function advance(from, to, dt, worldToCap) {
    single.dt = dt;
    single.worldToCap = worldToCap;
    return advanceFrame(from, to, single);
  }
  // The live integrator shares one frame across all 4,200 proposals so its
  // fractional dt crosses this call boundary just once.
  function advanceFrame(from, to, frame) {
    const { dt, worldToCap } = frame;
    if (dt <= 0 || from.y < 2.2 || from.y > 4.5
      || from.x * from.x + from.z * from.z > CAP_FLOW_RADIUS_SQ) return;
    if (worldToCap) to.applyMatrix4(worldToCap);
    const tile = bounds && bounds(from);
    if (tile && from.y < tile.clearBelow) return;
    if (tile?.outside && bounds(to).outside) return;
    if (tile && from.y > tile.high && to.y > bounds(to).high) return;
    // A wholly interior tile guarantees a valid gill sample. Defer
    // that solve until we know the mote is under the upper shell.
    const interior = tile && tile.clearBelow !== -Infinity;
    const inside = interior || (!tile?.outside && sampleSurface(from));
    if (!inside && !sampleSurface(to)) return;
    if (!inside && to.y > sample.y - .06
      && to.y < topHeight(to.x, to.z)) {
      // An exterior rising mote may approach the rolled rim sideways.
      // Keep its vertical travel outside instead of entering the cap edge.
      // Leave a tiny clearance for the Float32 world-position roundtrip;
      // holding exactly at the rim can classify the next frame as inside.
      const r = capRadius(from.x, from.z), margin = r < .3 ? -.003 : .003;
      to.x = from.x + from.x / r * margin;
      to.z = from.z + from.z / r * margin;
      return true;
    }
    const top = tile && from.y < tile.low - .003 ? Infinity : topHeight(from.x, from.z);
    if (from.y >= top - .003) {
      // Exterior air may also approach the curved upper shell at the rim.
      // Limit its entering velocity; keep genuinely above-cap travel intact.
      // Away from the lump's angular seam, |dh/du| < 5 and
      // |dh/da| <= 1.17*u. Each .15*(1-u²) shift amplifies distance
      // by at most 1/(1-.30*.53), so the change in height per unit
      // is at most (5*.53 + 1.17/1.99)/(1-.30*.53) < 4.
      if (bounds && (from.z < 0) === (to.z < 0)
          && to.y - top > 4 * (Math.abs(to.x - from.x) + Math.abs(to.z - from.z)) + 1e-6) return;
      const nextTop = topHeight(to.x, to.z);
      if (to.y < nextTop && (!inside || sampleSurface(to))) {
        to.y = from.y + Math.max(to.y - from.y, nextTop - top + .003);
        return true;
      }
      return;
    }
    if (interior) sampleSurface(from);
    return correctBelow(from, to, frame, inside);
  }
  // The current sample still holds the gill height. Read it before taking
  // the two gradient samples, which reuse the same storage.
  function correctBelow(from, to, frame, inside) {
    const dt = frame.dt, h = sample.y;
    const clearance = h - from.y;
    if (clearance >= .28) return;
    const nx = sampleSurface(from, 'x') ? (sample.y - h) / .005 : 0;
    const nz = sampleSurface(from, 'z') ? (sample.y - h) / .005 : 0;
    let dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const inward = dx * nx - dy + dz * nz;
    const q = Math.max(0, Math.min(1, (clearance - .10) / .18));
    const contact = 1 - q * q * (3 - 2 * q);
    if (inward < 0) {
      const correction = -inward * contact / (1 + nx * nx + nz * nz);
      dx += correction * nx; dy -= correction; dz += correction * nz;
    }
    // A small outward air slip lets the shed leave the skirt instead of
    // accumulating against it. Its normal component is directed away too.
    const r = capRadius(from.x, from.z), slip = .075 * dt * contact;
    if (r > .1) { dx += from.x / r * slip; dz += from.z / r * slip; }
    dy -= .035 * dt * contact;
    to.set(from.x + dx, from.y + dy, from.z + dz);
    // Skip the second solve only if this step cannot close the gap.
    // On the authored cap, R >= 1.99 and |R'| <= .56. The gradient of
    // u = r/R is at most .53, so each .075*(1-u²) correction keeps
    // displacement below 1.09 times the original. The gill profile has
    // |dh/du| < 5.41 and |dh/da| <= .64*u. Extending it by clamping u
    // at 1 gives a height change <= 1.09*(5.41*.53 + .64/1.99) < 4
    // per unit even across the rim. Outside the skirt no limit applies.
    if (bounds && inside && h - to.y - Math.min(.06, clearance)
        > 4 * (Math.abs(dx) + Math.abs(dz)) + 1e-6) return true;
    if (!sampleSurface(to)) return true;
    const nextH = sample.y;
    // Curved/rolled rim can descend across an outward step. Limit that
    // proposed velocity, never snap the current position onto a surface.
    if (nextH - to.y < Math.min(.06, clearance)) {
      to.y = from.y + Math.min(dy, nextH - h);
    }
    return true;
  }
  return { surface, topHeight, seed, advance, advanceFrame };
}
