// Each of the three exits has at most 20 moving tube segments. One bit per
// segment records which axis cells its bounding box touches this frame.
// Clamping outliers into the end cells can admit extra candidates, never
// drop a hit. Cell size only affects how many exact tests remain.
const CELLS = 128;
export function tubeCell(x) {
  const i = Math.floor(x * 8) + CELLS / 2;
  return i < 0 ? 0 : i >= CELLS ? CELLS - 1 : i;
}

// Keep each axis in the original Float32 tables, including the rounded
// direction the distance test reads. A small outward margin compensates
// for rounding at a cell edge.
function cover(axis, base, first, count, starts, deltas, radiiSquared) {
  for (let n = 0; n < count; n++) {
    const o = first + n, bit = 1 << n;
    const start = starts[o], delta = deltas[o];
    const radius = Math.sqrt(radiiSquared[o]) + 1e-6;
    const lo = base + tubeCell(start + Math.min(delta, 0) - radius);
    const hi = base + tubeCell(start + Math.max(delta, 0) + radius);
    for (let i = lo; i <= hi; i++) axis[i] |= bit;
  }
}

export function createTubeIndex() {
  const x = new Uint32Array(3 * CELLS);
  const y = new Uint32Array(3 * CELLS);
  const z = new Uint32Array(3 * CELLS);

  return {
    clear() { x.fill(0); y.fill(0); z.fill(0); },
    addRoute(exit, first, seg) {
      const count = seg.n[exit], base = exit * CELLS;
      if (count > 32) throw new RangeError('Spore tube index supports 32 segments per exit');
      cover(x, base, first, count, seg.axA, seg.dxA, seg.r12A);
      cover(y, base, first, count, seg.ayA, seg.dyA, seg.r12A);
      cover(z, base, first, count, seg.azA, seg.dzA, seg.r12A);
    },
    candidatesAt(exit, ix, iy, iz) {
      const base = exit * CELLS;
      return x[base + ix] & y[base + iy] & z[base + iz];
    },
  };
}
