import * as THREE from 'three';

// Collapse the cap's connected graph instead of keeping isolated eighth
// edges. Endpoints remain real hero vertices, and the draw stays within the
// previous segment budget. Built once, shared by every aerial instance.
export function connectedLineIndex(geometry, stride = 8) {
  const p = geometry.attributes.position, base = geometry.index;
  const count = base ? base.count : p.count;
  const at = i => base ? base.getX(i) : i;
  const budget = Math.ceil(count / (2 * stride));
  // Each search pass visits the same dense range of vertex IDs. Reuse the
  // lookup table and reject a candidate as soon as it exceeds the budget.
  const remap = new Int32Array(p.count);
  function collapse(cell, limit = Infinity) {
    remap.fill(-1);
    const cells = new Map(), seen = new Set(), out = [];
    const vertex = i => {
      if (remap[i] !== -1) return remap[i];
      const x = Math.round(p.getX(i) / cell), y = Math.round(p.getY(i) / cell), z = Math.round(p.getZ(i) / cell);
      // Three signed 16-bit coordinates fit exactly in a JS number.
      const key = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 32768
        ? (x * 65536 + y) * 65536 + z : `${x},${y},${z}`;
      const v = cells.get(key) ?? i;
      if (v === i) cells.set(key, i);
      remap[i] = v;
      return v;
    };
    for (let i = 0; i < count; i += 2) {
      const a = vertex(at(i)), b = vertex(at(i + 1));
      if (a === b) continue;
      const key = Math.min(a, b) * p.count + Math.max(a, b);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(a, b);
        if (out.length / 2 > limit) return null;
      }
    }
    return out;
  }
  geometry.computeBoundingBox();
  let low = 0, high = geometry.boundingBox.getSize(new THREE.Vector3()).length();
  let indices = collapse(high);
  for (let i = 0; i < 12; i++) {
    const cell = (low + high) / 2, candidate = collapse(cell, budget);
    if (!candidate) low = cell;
    else {
      high = cell;
      indices = candidate;
    }
  }
  const length = (a, b) => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b));
  let original = 0, reduced = 0;
  for (let i = 0; i < count; i += 2) original += length(at(i), at(i + 1));
  for (let i = 0; i < indices.length; i += 2) reduced += length(indices[i], indices[i + 1]);
  return {
    index: new THREE.BufferAttribute(Uint32Array.from(indices), 1),
    gain: reduced > 0 ? original / reduced : 1,
  };
}
