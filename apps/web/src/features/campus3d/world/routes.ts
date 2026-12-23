import type { Campus, Door } from "./campusData.ts";
import { nearestOnSegment, type Point } from "./math.ts";

export type WalkRoute = { door: Door; points: Point[]; /** Metres walked by each point. */ walked: number[]; length: number };

function search(campus: Campus, start: number) {
  const metres = new Float64Array(campus.nodes.length).fill(Infinity);
  const previous = new Int32Array(campus.nodes.length).fill(-1);
  const heap: [number, number][] = [[0, start]];
  metres[start] = 0;
  const swap = (i: number, j: number) => ([heap[i], heap[j]] = [heap[j], heap[i]]);
  while (heap.length) {
    const [reached, node] = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let child = 2 * i + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
        if (heap[child][0] >= heap[i][0]) break;
        swap(child, i);
        i = child;
      }
    }
    if (reached > metres[node]) continue;
    for (const [next, length, stairs] of campus.links[node]) {
      if (stairs || reached + length >= metres[next]) continue;
      metres[next] = reached + length;
      previous[next] = node;
      heap.push([metres[next], next]);
      for (let i = heap.length - 1; i && heap[(i - 1) >> 1][0] > heap[i][0]; i = (i - 1) >> 1) swap(i, (i - 1) >> 1);
    }
  }
  return { metres, previous };
}

function measure(points: Point[]) {
  const walked = [0];
  for (let i = 1; i < points.length; i++) {
    walked.push(walked[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  return walked;
}

/**
 * Walks to the nearest of the given doors, or null if none can be reached.
 *
 * It avoids every staircase MAPPED in OpenStreetMap, and knows nothing about
 * slopes, kerbs, or steps nobody has mapped. The interface must say "avoids
 * mapped stairs" and never "step-free".
 */
export function nearestRoute(campus: Campus, x: number, z: number, doors: Door[]): WalkRoute | null {
  let start = -1;
  let closest = Infinity;
  for (const node of campus.stepFree) {
    const distance = Math.hypot(campus.nodes[node][0] - x, campus.nodes[node][1] - z);
    if (distance < closest) {
      closest = distance;
      start = node;
    }
  }
  if (start < 0) return null;
  const { metres, previous } = search(campus, start);
  const door = doors
    .filter((option) => Number.isFinite(metres[option.node]))
    .sort((a, b) => metres[a.node] - metres[b.node])[0];
  if (!door) return null;

  let points: Point[] = [[door.x, door.z]];
  for (let node = door.node; node >= 0; node = previous[node]) points.push(campus.nodes[node]);
  points.push([x, z]);
  points.reverse();
  // Starting between two path corners can double back past the player. Skip that stub.
  for (let i = Math.min(5, points.length - 1); i > 1; i--) {
    const hit = nearestOnSegment(x, z, points[i - 1], points[i]);
    if (hit.distance < 4) {
      points = [[x, z], [hit.x, hit.z], ...points.slice(i)];
      break;
    }
  }
  const walked = measure(points);
  return { door, points, walked, length: walked[walked.length - 1] };
}

/** How much of the route is left from a point, and how far off it that point is. */
export function progress(route: WalkRoute, x: number, z: number) {
  let off = Infinity;
  let done = 0;
  for (let i = 1; i < route.points.length; i++) {
    const hit = nearestOnSegment(x, z, route.points[i - 1], route.points[i]);
    if (hit.distance < off) {
      off = hit.distance;
      done = route.walked[i - 1] + hit.t * (route.walked[i] - route.walked[i - 1]);
    }
  }
  return { off, left: route.length - done };
}

export function pointAlong(route: WalkRoute, metres: number): Point {
  let i = 1;
  while (i < route.walked.length - 1 && route.walked[i] < metres) i++;
  const [a, b] = [route.points[i - 1], route.points[i]];
  const t = Math.min(1, Math.max(0, (metres - route.walked[i - 1]) / (route.walked[i] - route.walked[i - 1] || 1)));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** The named street or walk a point is on or beside, or "". */
export function streetAt(campus: Campus, x: number, z: number) {
  let best = 18;
  let name = "";
  for (const path of campus.paths) {
    if (!path.n) continue;
    for (let i = 1; i < path.p.length; i++) {
      const { distance } = nearestOnSegment(x, z, path.p[i - 1], path.p[i]);
      if (distance < best) {
        best = distance;
        name = path.n;
      }
    }
  }
  return name;
}
