import { outset } from "./outline.ts";
import { inside, seeded, type Point } from "./math.ts";

/**
 * The Rose Garden's layout, in metres from the middle of its ring of arches.
 * `u` runs east along the garden and `v` south towards the flag plaza. Bed,
 * hedge, and pergola positions were read off the 2016 laser scan.
 */
export const GARDEN: Point = [-383.3, -353.8];
export const GARDEN_TURN = 0.4904;
export const gardenPoint = (u: number, v: number): Point => [
  GARDEN[0] + u * Math.cos(GARDEN_TURN) + v * Math.sin(GARDEN_TURN),
  GARDEN[1] - u * Math.sin(GARDEN_TURN) + v * Math.cos(GARDEN_TURN),
];

export const RING = 2.9;
export const POTS: Point[] = [[-13.6, -8], [13.6, -8], [-13.2, 7.8], [13.2, 7.8]];
export const POT = 1.7;
/** Pergolas stand either side of the cross walk at both ends of the garden: middle, and length along `v`. */
export const PERGOLAS: Point[] = [[-16.8, -4.6], [-16.8, 4.6], [16.8, -4.6], [16.8, 4.6]];
export const PERGOLA = { wide: 2.8, long: 5 };
/** Clipped hedges: from u, to u, middle v, width, height. */
export const HEDGES: [number, number, number, number, number][] = [
  [-21, -3.4, -16.4, 1.7, 2],
  [3.4, 21, -16.4, 1.7, 2],
  [-21, -3.4, -14.5, 0.7, 0.8],
  [3.4, 21, -14.5, 0.7, 0.8],
];

/** The four rose beds around the arches: long lobes beside the walks and a step back between them. */
export const BEDS: Point[][] = [0, 1, 2, 3].map((quarter) => {
  const at = (radius: number, degrees: number): Point => [radius * Math.cos((degrees * Math.PI) / 180), radius * Math.sin((degrees * Math.PI) / 180)];
  const beside = (radius: number) => (Math.asin(1.75 / radius) * 180) / Math.PI;
  const arc = (radius: number, from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => at(radius, from + ((to - from) * i) / steps));
  const [near, far] = [beside(5.6), beside(9.9)];
  const ring = [...arc(5.6, 90 - near, near, 5), ...arc(9.9, far, 33, 3), ...arc(8.9, 36, 54, 3), ...arc(9.9, 57, 90 - far, 3)];
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][quarter];
  return ring.map(([u, v]) => [u * c - v * s, u * s + v * c]);
});

/** Where the two driveways go down into the parkade underneath. */
export const PORTALS = [-7.6, 6.2];

/** The low kerb along the south walk, holding back the planted slope. */
export const KERB: Point[] = [[-20.8, 16.9], [-14.6, 17], [-10, 16.2], [-5.7, 14.6], [-0.2, 13.3], [3.4, 13.9], [8.2, 15.2], [13, 16.8], [20.4, 17.3]];

const rectangle = (u0: number, v0: number, u1: number, v1: number): Point[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** What stops people walking through the garden's beds and the deck's columns, and how high it blocks the view. */
export function lowObstacles() {
  const place = (ring: Point[]) => ring.map(([u, v]) => gardenPoint(u, v));
  const posts = PERGOLAS.flatMap(([u, v]) => [-1, 1].flatMap((a) => [-1, 1].map((b): Point => [u + a * (PERGOLA.wide / 2 - 0.2), v + b * (PERGOLA.long / 2 - 0.6)])));
  return {
    walls: [
      ...BEDS.map((ring) => ({ ring: place(ring), h: 0.9 })),
      ...HEDGES.map(([from, to, v, wide, h]) => ({ ring: place(rectangle(from, v - wide / 2, to, v + wide / 2)), h })),
      { ring: place([...KERB, ...[...KERB].reverse()]), h: 0.5 },
      { ring: place(rectangle(-3.4, -17.4, 3.4, -17)), h: 0.9 },
      ...PORTALS.map((u) => ({ ring: place(rectangle(u - 3.4, -21.6, u + 3.4, -19)), h: 2.3 })),
    ],
    round: [
      { at: gardenPoint(0, 0), radius: RING },
      ...POTS.map(([u, v]) => ({ at: gardenPoint(u, v), radius: POT })),
      ...deckPosts.map((at) => ({ at, radius: 0.55 })),
      ...posts.map(([u, v]) => ({ at: gardenPoint(u, v), radius: 0.3 })),
    ],
  };
}

const inGarden = (x: number, z: number) => {
  const [dx, dz] = [x - GARDEN[0], z - GARDEN[1]];
  const u = dx * Math.cos(GARDEN_TURN) - dz * Math.sin(GARDEN_TURN);
  const v = dx * Math.sin(GARDEN_TURN) + dz * Math.cos(GARDEN_TURN);
  return Math.abs(u) < 22 && v > -18 && v < 12.5;
};

/** Every rose bush: where it stands in garden metres, its height, and which bed it's in. */
export const ROSES: { u: number; v: number; height: number; bed: number }[] = (() => {
  const random = seeded(71);
  const list: { u: number; v: number; height: number; bed: number }[] = [];
  const fill = (ring: Point[], bed: number, gap: number, height: number) => {
    const us = ring.map((p) => p[0]);
    const vs = ring.map((p) => p[1]);
    for (let u = Math.min(...us); u <= Math.max(...us); u += gap) {
      for (let v = Math.min(...vs); v <= Math.max(...vs); v += gap) {
        const at: Point = [u + (random() - 0.5) * gap * 0.6, v + (random() - 0.5) * gap * 0.6];
        if (inside(at[0], at[1], ring)) list.push({ u: at[0], v: at[1], height: height * (0.8 + random() * 0.4), bed });
      }
    }
  };
  BEDS.forEach((ring, bed) => fill(outset(ring, -1.05), bed, 0.72, 1.15));
  fill(Array.from({ length: 12 }, (_, i): Point => [1.75 * Math.cos((i * Math.PI) / 6), 1.75 * Math.sin((i * Math.PI) / 6)]), 4, 0.7, 1);
  for (const side of [-1, 1]) fill(rectangle(side < 0 ? -20.6 : 3.8, -15.5, side < 0 ? -3.8 : 20.6, -14.9), 5 + side, 0.75, 1.1);
  return list;
})();

/** Swaps whatever the scan found inside the garden for its roses. */
export const roseBushes = (shrubs: [number, number, number][]): [number, number, number][] => [
  ...shrubs.filter(([x, z]) => !inGarden(x, z)),
  ...ROSES.map(({ u, v, height }): [number, number, number] => [...gardenPoint(u, v), height]),
];

/** Columns under the open edge of the deck over the bus loop, beside Exchange Residence. */
export const deckPosts: Point[] = Array.from({ length: 9 }, (_, i) => [220.4 + i * 5.05, -270.2 + i * 9.6]);
