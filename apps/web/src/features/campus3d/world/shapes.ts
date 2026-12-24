import * as THREE from "three";
import { tinted } from "./geometry.ts";
import type { Point } from "./math.ts";

export type Shape = THREE.BufferGeometry;
/** Parts waiting to be merged into one painted mesh and one glass mesh. */
export type Bits = { solid: Shape[]; glass: Shape[] };

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
export const tube = (top: number, bottom: number, h: number, x: number, y: number, z: number, color: string, sides = 10) =>
  tinted(new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + h / 2, z), color);
export const outline = (points: Point[]) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
/** An upright shape (x across, y up) given thickness along z. */
export const slab = (shape: THREE.Shape, thick: number, color: string, z: number) => tinted(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, z), color);
/** A plan outline (x, z) raised from `y` to `y + tall`, with holes cut out. */
export function raised(ring: Point[], y: number, tall: number, color: string, holes: Point[][] = []) {
  const shape = outline(ring.map(([x, z]) => [x, -z]));
  shape.holes = holes.map((hole) => new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  return tinted(new THREE.ExtrudeGeometry(shape, { depth: tall, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), color);
}

/** Moves shapes built around the origin (x along a wall, z out of it) to a spot on a wall. */
export function place(bits: Bits, into: Bits, at: Point, out: Point) {
  const turn = Math.atan2(out[0], out[1]);
  for (const key of ["solid", "glass"] as const) for (const shape of bits[key]) into[key].push(shape.rotateY(turn).translate(at[0], 0, at[1]));
}
