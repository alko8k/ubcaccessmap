import * as THREE from "three";
import { tinted } from "./geometry.ts";
import { deckPosts } from "./layout.ts";
import { outset } from "./outline.ts";
import type { Point } from "./math.ts";
import { box, outline, place, raised, slab, tube, type Bits } from "./shapes.ts";

const CONCRETE = "#bfbcb3";
const BRICK = "#575554";
const TIMBER = "#a8713f";
const DOORS = ["#b3202c", "#3f86a8", "#d9a02b", "#5b7f45"];
const PODIUM = 8;

/** Lays out plan shapes in metres along (s) and across (d) from a corner, matching `frame` in 9_merge.py. */
function frame(from: Point, to: Point, side: 1 | -1) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const v: Point = [-u[1] * side, u[0] * side];
  const at = (s: number, d: number): Point => [from[0] + u[0] * s + v[0] * d, from[1] + u[1] * s + v[1] * d];
  return { length, u, v, at, quad: (s0: number, s1: number, d0: number, d1: number) => [at(s0, d0), at(s1, d0), at(s1, d1), at(s0, d1)] };
}
type Frame = ReturnType<typeof frame>;

const WEST = frame([232.1, -314.3], [192.2, -292.9], -1);
const MAIN = frame([253.8, -324.7], [267.6, -280.4], 1);
const MIDDLE = frame([267.7, -274.4], [282.6, -238.3], 1);
const SOUTH = frame([283.1, -229.9], [303.3, -192.5], 1);

/** Two storeys of concrete portals along the street, with townhouse doors set back behind them. */
function addPortals(into: Bits, { at, v }: Frame, from: number, to: number, busesAt?: number) {
  const long = to - from;
  const bits: Bits = { solid: [], glass: [] };
  const { solid } = bits;
  const bays = Math.max(1, Math.round(long / 5.8));
  const wide = long / bays;
  solid.push(box(long, PODIUM - 6.4, 1.9, 0, (PODIUM + 6.4) / 2, -0.95, CONCRETE), box(long + 0.2, 0.12, 2.1, 0, PODIUM + 0.06, -0.95, "#5d5a55"));
  for (let i = 0; i <= bays; i++) solid.push(box(0.8, 6.4, 1.5, -long / 2 + Math.min(long - 0.4, Math.max(0.4, i * wide)), 3.2, -0.75, CONCRETE));
  for (let i = 0; i < bays; i++) {
    const x = -long / 2 + (i + 0.5) * wide;
    if (i === busesAt) {
      solid.push(box(wide - 0.8, 5.4, 0.3, x, 2.7, -1.45, "#17191b"), box(wide - 0.8, 1, 0.4, x, 5.9, -1.2, CONCRETE));
      continue;
    }
    const door = x - wide * 0.3;
    solid.push(
      box(1.05, 2.25, 0.14, door, 1.3, -1.56, DOORS[(i + Math.round(from)) % DOORS.length]),
      box(1.9, 0.16, 1.3, door, 2.8, -1, CONCRETE),
      box(1.7, 0.18, 1.2, door, 0.09, -0.95, CONCRETE),
      box(wide * 0.5, 0.42, 0.7, x + wide * 0.16, 0.21, -0.4, CONCRETE),
      box(wide * 0.48, 0.36, 0.5, x + wide * 0.16, 0.56, -0.4, "#3f5a2b"),
    );
  }
  place(bits, into, at((from + to) / 2, 0), [-v[0], -v[1]]);
}

/** The corner lobby: dark brick around tall glass with timber fins. */
function addLobby(into: Bits, at: Point, out: Point, long: number) {
  const bits: Bits = { solid: [], glass: [] };
  const { solid, glass } = bits;
  solid.push(box(long, 2, 1.7, 0, 7, -0.85, BRICK), box(long + 0.2, 0.14, 1.9, 0, 8.05, -0.85, "#2f2e31"), box(long, 0.35, 1.5, 0, 0.17, -0.75, BRICK));
  for (const x of [-long / 2 + 0.45, long / 2 - 0.45]) solid.push(box(0.9, 6, 1.6, x, 3, -0.8, BRICK));
  glass.push(new THREE.PlaneGeometry(long - 1.8, 5.7).translate(0, 3.2, -0.4));
  const panes = Math.round((long - 1.8) / 1.1);
  for (let i = 0; i <= panes; i++) solid.push(box(0.09, 5.7, 0.4, -(long - 1.8) / 2 + (i * (long - 1.8)) / panes, 3.2, -0.25, TIMBER));
  for (const y of [1.6, 2.9, 4.2, 5.4]) solid.push(box(long - 1.8, 0.08, 0.16, 0, y, -0.32, "#35302b"));
  place(bits, into, at, out);
}

function addRail(solid: Bits["solid"], ring: Point[], y: number) {
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const turn = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const add = (part: THREE.BufferGeometry) => solid.push(part.rotateY(turn).translate((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2));
    for (const rise of [0.55, 1.1]) add(box(length, 0.05, 0.05, 0, rise, 0, "#4d5357"));
    const posts = Math.ceil(length / 2.4);
    for (let i = 0; i < posts; i++) add(box(0.05, 1.1, 0.05, -length / 2 + (i * length) / posts, 0.55, 0, "#4d5357"));
  });
}

/** A straight flight between solid side walls, climbing from `low` to `high` along s. */
function addStair(solid: Bits["solid"], { at, quad }: Frame, low: number, high: number, d0: number, d1: number, top: number) {
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const s = (k: number) => low + ((high - low) * k) / steps;
    solid.push(raised(quad(s(i), s(i + 1), d0 + 0.2, d1 - 0.2), 0, (top * (i + 1)) / steps, i % 2 ? "#b3b0a7" : "#a9a69d"));
  }
  const long = Math.abs(high - low);
  for (const d of [d0 + 0.13, d1 - 0.13]) {
    const wall = slab(outline([[-long / 2, 0], [long / 2, 0], [long / 2, top + 1], [-long / 2, 1]]), 0.26, CONCRETE, -0.13);
    const [a, b] = [at(low, 0), at(high, 0)];
    const middle = at((low + high) / 2, d);
    solid.push(wall.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate(middle[0], 0, middle[1]));
  }
}

/**
 * The parts of Exchange Residence that plain walls can't show. The blocks
 * themselves are sections in campus.json; everything here was matched by eye
 * to the architect's published photos.
 */
export function addExchange(into: Bits) {
  const { solid } = into;
  addPortals(into, WEST, 1.5, 45.2);
  addPortals(into, MAIN, 11, 46, 2);
  addPortals(into, MIDDLE, 0.3, 39);
  addPortals(into, SOUTH, 0.3, 42.4);
  addLobby(into, MAIN.at(5.5, 0), [-MAIN.v[0], -MAIN.v[1]], 11);
  addLobby(into, MAIN.at(0, 8), [-MAIN.u[0], -MAIN.u[1]], 16);

  // Roof terraces, and the lid over the tower's glass corner
  for (const [q, top, s0, s1, d1] of [[WEST, 30, 5, 40, 17.6], [MAIN, 42, 13.5, 35, 18.2], [MIDDLE, 33, 3, 28, 19], [SOUTH, 24, 3, 31.4, 16]] as [Frame, number, number, number, number][]) addRail(solid, q.quad(s0 + 0.8, s1 - 0.8, 2.6, d1 - 1), top + 0.1);
  solid.push(raised(MAIN.quad(-1.1, 4.3, -0.9, 6), 45.8, 0.45, "#d0cec7"), raised(MAIN.quad(-0.05, 9.55, 0.25, 15.65), 49.8, 0.3, "#3a393c"));
  // Glass on the corners of each stair tower
  for (const [q, s, top] of [[MAIN, 46, 45.2], [MIDDLE, 39, 36.2], [SOUTH, 42.4, 27.2]] as [Frame, number, number][]) {
    const ring = q.quad(s - 1.8, s + 0.08, 1.52, 3.6);
    into.glass.push(raised(ring, PODIUM, top - PODIUM - 2.4, "#ffffff"));
    solid.push(raised(q.quad(s - 2, s + 0.9, 0.9, 3.9), top - 2.4, 0.3, CONCRETE));
    for (let y = PODIUM + 3; y < top - 3; y += 3) solid.push(raised(q.quad(s - 1.84, s + 0.13, 1.47, 3.64), y, 0.22, "#dedcd6"));
  }

  // The planted deck over the bus loop
  const deck: Point[] = [[197.3, -275.8], [242.3, -299.7], [249.2, -277], [249.9, -267.4], [264.9, -231.4], [269.3, -222.6], [288.9, -186.1], [262.4, -185], [216.6, -271.6]];
  solid.push(raised(deck, 6.4, 1.2, CONCRETE), raised(outset(deck, -1.6), 7.6, 0.08, "#a9a69d"));
  const across = (t: number, e: number): Point => {
    const west: Point = [216.6 + 45.8 * t, -271.6 + 86.6 * t];
    const east: Point = [246 + 42.9 * t, -283 + 96.9 * t];
    return [west[0] + (east[0] - west[0]) * e, west[1] + (east[1] - west[1]) * e];
  };
  const patch = (t0: number, t1: number, e0: number, e1: number) => [across(t0, e0), across(t1, e0), across(t1, e1), across(t0, e1)];
  solid.push(raised(patch(0.06, 0.94, 0.06, 0.24), 7.6, 0.55, "#4f5a2c"), raised(patch(0.12, 0.62, 0.3, 0.72), 7.6, 0.14, "#5d8a35"), raised(patch(0.06, 0.94, 0.84, 0.92), 7.6, 0.6, "#5b6a35"));
  deckPosts.forEach(([x, z], i) => solid.push(tube(0.42, 0.42, 6.4, x, 0, z, "#cfccc4", 14), tube(0.46, 0.46, 2.1, x, 0.5, z, i % 3 === 1 ? "#d9772b" : "#1f4f8f", 14)));

  addStair(solid, WEST_STAIR, 0, WEST_STAIR.length, 0, 3.5, PODIUM - 0.4);
  addStair(solid, SOUTH_STAIR, SOUTH_STAIR.length, 0, 0, 5, PODIUM - 0.4);
  solid.push(tinted(new THREE.BoxGeometry(5, PODIUM, 1).rotateY(-Math.atan2(SOUTH.u[1], SOUTH.u[0]) + Math.PI / 2).translate(...((p) => [p[0], PODIUM / 2, p[1]] as const)(SOUTH.at(42.3, 2.6))), CONCRETE));
}

const WEST_STAIR = frame(WEST.at(49, 1), WEST.at(49, 17.5), 1);
const SOUTH_STAIR = frame([303.3, -192.5], [314.7, -171.6], 1);
