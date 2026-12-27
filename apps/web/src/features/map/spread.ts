import type { WashroomSummary } from "@ubc-access-map/shared";

type Spot = Pick<WashroomSummary, "id" | "longitude" | "latitude">;

/**
 * Washrooms in one building often share a coordinate, so identical points are
 * fanned out around it. The offset is derived from the washroom's rank within
 * its own cluster rather than its index in the whole list, which previously
 * dragged later markers steadily off their real location.
 *
 * Returns the drawn position of every washroom, keyed by id.
 */
export function spread(washrooms: Spot[]): Map<string, [number, number]> {
  const clusters = new Map<string, Spot[]>();
  for (const washroom of washrooms) {
    const key = `${washroom.longitude},${washroom.latitude}`;
    const cluster = clusters.get(key);
    if (cluster) {
      cluster.push(washroom);
    } else {
      clusters.set(key, [washroom]);
    }
  }

  const positions = new Map<string, [number, number]>();
  for (const cluster of clusters.values()) {
    cluster.forEach(({ id, longitude, latitude }, index) => {
      if (cluster.length < 2) {
        positions.set(id, [longitude, latitude]);
        return;
      }
      const angle = (index / cluster.length) * Math.PI * 2;
      // Grows with the cluster, so dots stay far enough apart to pick one.
      const radius = Math.max(0.00006, cluster.length * 0.000011);
      positions.set(id, [
        longitude + Math.cos(angle) * radius,
        latitude + Math.sin(angle) * radius * 0.65,
      ]);
    });
  }
  return positions;
}
