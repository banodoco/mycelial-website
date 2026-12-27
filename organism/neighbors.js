// The dome and ground web connect each site to only two or three others.
// Keep those in stable distance order. Ties must follow the input order
// because the connecting lines consume the scene's seeded random stream.
export function nearestNodes(origin, nodes, count, maxDistance = Infinity) {
  const point = origin.p ?? origin;
  const nearest = [], distances = [];
  for (const other of nodes) {
    if (other === origin) continue;
    const distance = point.distanceTo(other.p ?? other);
    if (distance > maxDistance || (nearest.length === count && distance >= distances[count - 1])) continue;
    let i = Math.min(nearest.length, count - 1);
    while (i > 0 && distance < distances[i - 1]) {
      nearest[i] = nearest[i - 1];
      distances[i] = distances[i - 1];
      i--;
    }
    nearest[i] = other;
    distances[i] = distance;
  }
  return nearest;
}
