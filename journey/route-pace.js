import { Vector3 } from 'three';

export const ROUTE_PACE_N = 256;
const RETURN_FLOOR = 0.15;

/** Sample the exact Mission/Inspire path in each direction. An idle slice
 * can yield an unfinished table to the next slice or a foreground click.
 * The hero is mutated in place by the director, so identity alone cannot
 * validate a table after a responsive reframe or an interrupted return. */
export function createRoutePace(poseAt) {
  const legs = [null, null];
  const pose = { pos: new Vector3(), target: new Vector3(), fov: 38 };
  return function sample(from, to, hero, aspect, width, deadline = null) {
    const direction = to > from ? 1 : 0;
    let leg = legs[direction];
    if (!leg || leg.from !== from || leg.to !== to || leg.aspect !== aspect || leg.width !== width
      || leg.az !== hero.az || leg.r !== hero.r || leg.y !== hero.y || leg.fov !== hero.fov
      || !leg.target.equals(hero.target)) {
      leg = legs[direction] = {
        from, to, aspect, width, az: hero.az, r: hero.r, y: hero.y, fov: hero.fov,
        target: hero.target.clone(), prev: new Vector3(), next: 0, pathLen: 0,
        cum: new Float64Array(ROUTE_PACE_N + 1),
      };
    }
    if (leg.result !== undefined) return leg.result;
    const { cum, prev } = leg;
    const start = deadline && performance.now();
    for (let i = leg.next; i <= ROUTE_PACE_N; i++) {
      if (deadline && i % 8 === 0 && (deadline.timeRemaining() < 2 || performance.now() - start >= 2)) {
        leg.next = i;
        return undefined;
      }
      poseAt(from + (to - from) * (i / ROUTE_PACE_N), pose, hero, aspect, width);
      if (i) cum[i] = leg.pathLen += pose.pos.distanceTo(prev);
      prev.copy(pose.pos);
    }
    const { pathLen } = leg;
    if (!(pathLen > 1e-6)) return (leg.result = null);
    // The camera follows the raw distance. Only the published coordinate
    // spends extra time over the stationary end of a return.
    const floor = direction ? 0 : (RETURN_FLOOR * pathLen) / ROUTE_PACE_N;
    const camCum = floor ? Float64Array.from(cum) : cum;
    let total = 0, prevRaw = 0;
    for (let i = 1; i <= ROUTE_PACE_N; i++) {
      total += Math.max(cum[i] - prevRaw, floor);
      prevRaw = cum[i];
      cum[i] = total;
    }
    leg.result = { cum, total, pathLen, camCum, camTotal: pathLen };
    return leg.result;
  };
}
