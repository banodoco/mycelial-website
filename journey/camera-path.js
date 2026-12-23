const azOf = (v) => Math.atan2(v.x, v.z);
const radOf = (v) => Math.hypot(v.x, v.z);

function azDelta(a, b) {
  const d = azOf(b) - azOf(a);
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
}

export function azTurn(a, b, turn) {
  const d = azDelta(a, b);
  if (turn > 0 && d < 0) return d + 2 * Math.PI;
  if (turn < 0 && d > 0) return d - 2 * Math.PI;
  return d;
}

/* `eAz` lets the AZIMUTH ALONE run on a different ease from the rest of the
   pose. Only the interrupt's momentum spends it (journey.js: THE INTERRUPT'S
   MOMENTUM) — the opening slope it carries is derived from the azimuth's own
   rate, so radius, height and every channel keyed off `e` would overshoot for
   a reason that is not theirs. Omitted, it IS `e`, so every other caller and
   every settled frame is byte-identical. */
export function arcLerp(a, b, e, out, az1, bow, rise, eAz) {
  const rA = radOf(a), rB = radOf(b);
  const d = az1 === undefined || az1 === null ? azDelta(a, b) : az1;
  const eA = eAz === undefined || eAz === null ? e : eAz;
  const az = rA < 1e-3 ? azOf(b) : rB < 1e-3 ? azOf(a) : azOf(a) + d * eA;
  const swell = bow || rise ? Math.sin(Math.PI * e) : 0;
  const r = rA + (rB - rA) * e + (bow || 0) * swell;
  const y = a.y + (b.y - a.y) * e + (rise || 0) * swell;
  return out.set(Math.sin(az) * r, y, Math.cos(az) * r);
}

export function arcLength(a, b, az1) {
  const rA = radOf(a), rB = radOf(b);
  const d = az1 === undefined || az1 === null ? azDelta(a, b) : az1;
  return Math.hypot(Math.abs(d) * 0.5 * (rA + rB), rB - rA, b.y - a.y);
}
/** Where `anchor` sits on the screen from one pose, in tangent space (NDC
 *  divided by the pose's own tan(fov/2), so two poses with different lenses
 *  compare). `out` receives [x, y]. The anchor must be in front of the eye. */
function anchorOnScreen(anchor, pos, tgt, fov, out) {
  let fx = tgt.x - pos.x, fy = tgt.y - pos.y, fz = tgt.z - pos.z;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl; fy /= fl; fz /= fl;
  const h = Math.hypot(fx, fz);
  const rx = -fz / h, rz = fx / h;                 // right = forward x world-up
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;   // right x forward
  const dx = anchor.x - pos.x, dy = anchor.y - pos.y, dz = anchor.z - pos.z;
  const k = (dx * fx + dy * fy + dz * fz) * Math.tan(fov * Math.PI / 360);
  out[0] = (dx * rx + dz * rz) / k;
  out[1] = (dx * ux + dy * uy + dz * uz) / k;
}

const _from = [0, 0], _to = [0, 0];

/** Aim a flight so `anchor` crosses the screen in a STRAIGHT LINE on the
 *  flight's own eased clock, from where the departing pose paints it to where
 *  the arriving pose does. Both screen axes then decelerate together: neither
 *  can finish early, overshoot or turn back. (Lerping the gaze point in world
 *  space instead does not survive a flight that triples its radius: distance
 *  shrinks the sideways offset long before the vertical one, and the tail of
 *  the move reads as a second, separate slide.)
 *
 *  `from` / `to` are {pos, tgt, fov}; `pos` / `fov` are the eye and lens of this
 *  frame. Writes the gaze point into `outTgt`; the eye's path is untouched.
 *  Roll is applied by the caller. At e = 0 and 1 the gaze is exactly the
 *  endpoint's. */
export function anchorGaze(anchor, from, to, pos, fov, e, outTgt) {
  anchorOnScreen(anchor, from.pos, from.tgt, from.fov, _from);
  anchorOnScreen(anchor, to.pos, to.tgt, to.fov, _to);
  // The camera-space ray that must hit the anchor...
  const k = Math.tan(fov * Math.PI / 360);
  let x = (_from[0] + (_to[0] - _from[0]) * e) * k;
  let y = (_from[1] + (_to[1] - _from[1]) * e) * k;
  const n = Math.hypot(x, y, 1);
  x /= n; y /= n;
  const z = -1 / n;
  // ...and the roll-free pitch then yaw that turn it onto the anchor.
  let dx = anchor.x - pos.x, dy = anchor.y - pos.y, dz = anchor.z - pos.z;
  const d = Math.hypot(dx, dy, dz);
  dx /= d; dy /= d; dz /= d;
  const pitch = -Math.acos(Math.max(-1, Math.min(1, dy / Math.hypot(y, z)))) - Math.atan2(z, y);
  const yaw = Math.atan2(dx, dz) - Math.atan2(x, y * Math.sin(pitch) + z * Math.cos(pitch));
  const ax = from.tgt.x - from.pos.x, ay = from.tgt.y - from.pos.y, az = from.tgt.z - from.pos.z;
  const reach0 = Math.hypot(ax, ay, az);
  const reach = reach0 + (Math.hypot(
    to.tgt.x - to.pos.x, to.tgt.y - to.pos.y, to.tgt.z - to.pos.z) - reach0) * e;
  const flat = Math.cos(pitch) * reach;
  return outTgt.set(pos.x - Math.sin(yaw) * flat, pos.y + Math.sin(pitch) * reach,
    pos.z - Math.cos(yaw) * flat);
}
