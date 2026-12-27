// No thread spans more than one cell. Keep three minima in stable
// distance order since every thread advances the seeded random stream.
// The caller consumes the indices before starting the next query.
export function createHubNeighbors(hubs, span) {
  const cells = new Map(), near = [], distances = [];
  const cellKey = p => Math.floor(p.z / span) * 32 + Math.floor(p.x / span);
  for (let i = 0; i < hubs.length; i++) {
    const key = cellKey(hubs[i].p);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  return function neighbors(i) {
    const hub = hubs[i], key = cellKey(hub.p);
    near.length = 0;
    for (let row = key - 32; row <= key + 32; row += 32) {
      for (let k = row - 1; k <= row + 1; k++) {
        const list = cells.get(k);
        if (!list) continue;
        for (const j of list) {
          if (j === i) continue;
          const d = hubs[j].p.distanceTo(hub.p);
          if (d > span) continue;
          let n = 0;
          while (n < near.length && (distances[n] < d || (distances[n] === d && near[n] < j))) n++;
          if (n >= 3) continue;
          for (let p = Math.min(near.length, 2); p > n; p--) {
            near[p] = near[p - 1];
            distances[p] = distances[p - 1];
          }
          near[n] = j;
          distances[n] = d;
        }
      }
    }
    return near;
  };
}
