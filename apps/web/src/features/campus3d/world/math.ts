export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Eases `from` towards `to` at a rate that doesn't depend on frame rate. */
export const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
export const dampAngle = (from: number, to: number, rate: number, dt: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * (1 - Math.exp(-rate * dt));

/** Repeatable random numbers, so the campus looks the same on every visit. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function hash(text: string) {
  let value = 9;
  for (const char of text) value = (value * 33 + char.charCodeAt(0)) >>> 0;
  return value;
}

export type Point = [x: number, z: number];

/** The point on segment a-b nearest p, how far along it is (0 to 1), and the distance. */
export function nearestOnSegment(x: number, z: number, a: Point, b: Point) {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1);
  const px = a[0] + t * ex;
  const pz = a[1] + t * ez;
  return { t, x: px, z: pz, distance: Math.hypot(x - px, z - pz) };
}

export function inside(x: number, z: number, ring: Point[]) {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within;
  }
  return within;
}

/** Where players start: Main Mall, looking north with the clock tower on the right. */
export const START = { x: -205.5, z: -15, heading: -2.83 };
