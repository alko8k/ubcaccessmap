import type { Point } from "./math.ts";

/** Moves a ring's edges outward by a distance, for overhanging roofs. */
export function outset(ring: Point[], distance: number): Point[] {
  const area = ring.reduce((sum, p, i) => sum + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0);
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n];
    const b = ring[(i + 1) % n];
    const before = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
    const after = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const x = (p[1] - a[1]) / before + (b[1] - p[1]) / after;
    const z = -(p[0] - a[0]) / before - (b[0] - p[0]) / after;
    const scale = (Math.sign(area) * distance) / Math.max(0.6, (x * x + z * z) / 2);
    return [p[0] + x * scale, p[1] + z * scale];
  });
}
