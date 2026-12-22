// journey/lib/rot-y.js — THE GROUND-PLANE Y ROTATION, ONE HOME.
//
// Every chapter's rest pose is stored as a world XZ pair and its azimuth is
// DERIVED (`Math.atan2(pos.x, pos.z)`, the convention the director's arcLerp
// and navigation-timing.windDeltaRad both use: +Z is forward, positive
// azimuth winds clockwise seen from above). That means re-aiming a chapter is
// a rotation of its authored world constants — the camera leg, the ground
// network it looks at, and every label anchored on that network must all turn
// by the SAME angle, or the eye lands beside its subject instead of on it.
//
// This is the 2026-12-21 TRIAL that rotates Connect (+Owned) by +172.3131 deg
// so the five rest stations form ONE monotone <360 deg clockwise circle
// (Mission -12.2 -> Inspire +99.3 -> Equip +200.0 -> Connect +240.0 ->
// Purpose +280.4). It is deliberately LIVE-ONLY: the baked geometry under
// static/geom is untouched and every caller applies this rotation to the
// loaded groups and their published world positions, so deleting the call
// sites restores the shipped composition byte-for-byte.
//
// RIGHT-HANDEDNESS. `Object3D.rotation.y = a` (Three.js, right-handed, Y up)
// maps a local point to world
//
//     x' =  x*cos(a) + z*sin(a)
//     z' = -x*sin(a) + z*cos(a)
//
// which is exactly `rotXZ` below, and which advances the azimuth by `a`:
//
//     atan2(x', z') = atan2(x, z) + a
//
// so `rotXZ(p, +rotY)` and `group.rotation.y = +rotY` are the same motion,
// and a pose rotated by `rotXZ` still reads back its own azimuth through the
// derived path (`A1.az`, `D1.az`, `windDeltaRad`) without a single literal
// being touched.

/** Rotate a point about the world Y axis by `a` radians (right-handed).
 *  Writes into `out` when given, else returns a fresh [x, z] pair. */
export function rotXZ(x, z, a, out) {
  const c = Math.cos(a), s = Math.sin(a);
  const rx = x * c + z * s;
  const rz = -x * s + z * c;
  if (out) { out[0] = rx; out[1] = rz; return out; }
  return [rx, rz];
}

/** Rotate a THREE.Vector3 on the spot about the world Y axis (y untouched). */
export function rotVecY(v, a) {
  const x = v.x, z = v.z;
  const [rx, rz] = rotXZ(x, z, a);
  v.x = rx; v.z = rz;
  return v;
}

/** Azimuth of a world XZ point, in the director's own convention. */
export function azimuthOf(x, z) {
  return Math.atan2(x, z);
}

/* ---- ?arc= — WHICH TRIAL COMPOSITION THE RIDE IS AIMED AT ----------------
   THE ONE READER of the `arc` query parameter, and the reason the rotation
   above is a value rather than a constant. Three arc layouts ship side by
   side; the URL picks one, and a bare `/` gets the default ('c'):

     ?arc=c     (DEFAULT)  Connect 305.0, Owned 309.4, and Purpose + Manifesto
                            turned by their own FINAL_ROT_Y so Connect ->
                            Purpose is an authored +145 deg rim flyby. This is
                            the 2026-12-21 trial the file above documents,
                            promoted from a URL flag to the shipped default.
     ?arc=a                Connect 240.0, Owned 244.4, Purpose untouched at
                            -79.606 — the five rests as one monotone <360 deg
                            clockwise circle.
     ?arc=orig             every rotation zeroed: Connect back at its authored
                            67.69 deg and Purpose at its authored -79.606 —
                            byte-for-byte the composition that shipped.

   Read ONCE per module graph (both chapter camera legs call it at import),
   so a reload is what changes it and no live switch can leave the camera
   aimed at one arc and the ground rotated to another. */
export const ARC_MODES = ['c', 'a', 'orig'];
export function getArcMode() {
  const q = typeof globalThis !== 'undefined' && globalThis.location
    ? globalThis.location.search : '';
  const arc = new URLSearchParams(q || '').get('arc');
  return arc === 'a' ? 'a' : arc === 'orig' ? 'orig' : 'c';
}

/* ---- FINAL_ROT_Y — the yaw ?arc=c applies to FINAL, as a VALUE ------------
   THE ONE HOME for this derivation. `?arc=c` turns the whole Final chapter so
   its rest lands at +90.0 deg; every other arc reads exactly 0. It is
   computed here (not in a chapter camera) so a THREE-FREE reader — the
   Manifesto pose and journey/portrait.js, both of which must run under a
   plain `node` suite with no three.js — can import the same number the Final
   camera applies, with no second copy of the arithmetic to drift.

   The 90.0 target and the authored azimuth (`atan2(-14.72, 2.700)`, the
   Final rest's world XZ) are the only literals; both are Final's own and are
   restated here beside the ?arc= table that gives them their meaning. */
/** The authored azimuth of the final rest, in degrees (atan2(x, z)). */
export const ORIG_FINAL_AZ_DEG = Math.atan2(-14.72, 2.700) * 180 / Math.PI;  // -79.606
export const FINAL_ROT_Y = getArcMode() === 'c'
  ? (90.0 - ORIG_FINAL_AZ_DEG) * Math.PI / 180
  : 0;
