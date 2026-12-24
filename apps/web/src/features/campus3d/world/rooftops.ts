import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weathered, type Weathering } from "./atmosphere.ts";
import { roofAt, sectionsOf } from "./buildings.ts";
import type { Campus } from "./campusData.ts";
import { inside, seeded, type Point } from "./math.ts";
import { box, tube } from "./shapes.ts";
import { STYLES, styleOf } from "./styles.ts";

const STEEL = "#a5a9a9";
const VENTS = "#4b4f51";
/** Ordinary rooftop equipment, each about its real size and standing at the origin. */
const KINDS = [
  () => [box(2.6, 1.3, 1.7, 0, 0.85, 0, STEEL), box(2.4, 0.2, 1.5, 0, 0.1, 0, VENTS), ...[-0.6, 0.6].map((x) => tube(0.45, 0.45, 0.12, x, 1.5, 0, VENTS, 14)), ...[0.45, 0.7, 0.95, 1.2].map((y) => box(2.2, 0.1, 0.04, 0, y, 0.87, VENTS))],
  () => [box(4.6, 0.55, 0.6, 0, 0.75, 0, "#b5b8b7"), box(0.6, 1.1, 0.6, 2.2, 0.55, 0, "#b5b8b7"), box(0.6, 1.1, 0.6, -2.2, 0.55, 0, "#b5b8b7"), ...[-1.5, -0.5, 0.5, 1.5].map((x) => box(0.05, 0.62, 0.67, x, 0.75, 0, "#8b8f8f"))],
  () => [tube(0.16, 0.16, 1.2, 0, 0, 0, STEEL), tube(0.3, 0.3, 0.12, 0, 1.2, 0, VENTS), tube(0.1, 0.1, 0.7, 0.8, 0, 0.3, VENTS), tube(0.1, 0.1, 0.7, 1.2, 0, 0.3, VENTS)],
  () => [box(2.2, 0.35, 1.4, 0, 0.17, 0, "#d2d2cd"), box(2, 0.12, 1.2, 0, 0.4, 0, "#6f8b96")],
];

/** Air handlers, ducts, vents, and skylights on flat roofs. Their spots are made up; the scan only shows the larger plant rooms. */
export function addRooftops(scene: THREE.Scene, campus: Campus, weathering: Weathering) {
  const random = seeded(404);
  const spots: THREE.Matrix4[][] = KINDS.map(() => []);
  const dummy = new THREE.Object3D();
  campus.buildings.forEach((building, order) => {
    if (building.roof || building.c === "CLCK" || building.c === "CHAN" || STYLES[styleOf(building, order)].battlements) return;
    const sections = sectionsOf(building);
    for (const section of sections) {
      const top = section[0];
      if (typeof top !== "number" || top < 7) continue;
      const ring = section[1];
      const holes = section.slice(2) as Point[][];
      const xs = ring.map((p) => p[0]);
      const zs = ring.map((p) => p[1]);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      let [turn, longest] = [0, 0];
      ring.forEach((a, k) => {
        const b = ring[(k + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length > longest) [longest, turn] = [length, -Math.atan2(b[1] - a[1], b[0] - a[0])];
      });
      const free = (x: number, z: number) => inside(x, z, ring) && !holes.some((hole) => inside(x, z, hole)) && !sections.some((other) => other !== section && inside(x, z, other[1]) && roofAt(other, x, z) > top);
      const tries = Math.min(26, Math.round(((x1 - x0) * (z1 - z0)) / 70));
      const taken: Point[] = [];
      for (let i = 0; i < tries; i++) {
        const [x, z] = [x0 + random() * (x1 - x0), z0 + random() * (z1 - z0)];
        const clear = [0, 1, 2, 3, 4, 5, 6, 7].every((k) => free(x + 3.4 * Math.cos(k * 0.785), z + 3.4 * Math.sin(k * 0.785)));
        if (!clear || taken.some((p) => Math.hypot(p[0] - x, p[1] - z) < 6)) continue;
        taken.push([x, z]);
        dummy.position.set(x, top, z);
        dummy.rotation.y = turn + (random() < 0.3 ? Math.PI / 2 : 0);
        dummy.updateMatrix();
        spots[Math.floor(random() * KINDS.length)].push(dummy.matrix.clone());
      }
    }
  });
  const material = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }), weathering, 0.9, "props");
  KINDS.forEach((parts, kind) => {
    const batch = new THREE.InstancedMesh(mergeGeometries(parts()), material, spots[kind].length);
    spots[kind].forEach((matrix, i) => batch.setMatrixAt(i, matrix));
    batch.castShadow = batch.receiveShadow = true;
    scene.add(batch);
  });
}
