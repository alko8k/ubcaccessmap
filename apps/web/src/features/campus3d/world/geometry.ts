import * as THREE from "three";
import type { CampusArea, CampusBuilding, CampusPath } from "./campusData.ts";
import type { Point } from "./math.ts";

type Buffers = { position: number[]; normal: number[]; uv: number[]; color: number[] };
const buffers = (): Buffers => ({ position: [], normal: [], uv: [], color: [] });

function finish({ position, normal, uv, color }: Buffers) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (color.length) geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}

const signedArea = (ring: Point[]) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);

function addFlat(out: Buffers, outer: Point[], holes: Point[][], y: number, color?: THREE.Color) {
  const toVectors = (ring: Point[]) => ring.map(([x, z]) => new THREE.Vector2(x, z));
  const contour = toVectors(outer);
  const cuts = holes.map(toVectors);
  const corners = [contour, ...cuts].flat();
  for (const face of THREE.ShapeUtils.triangulateShape(contour, cuts)) {
    const [a, b, c] = face.map((index) => corners[index]);
    const facesDown = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
    for (const corner of facesDown ? [a, c, b] : [a, b, c]) {
      out.position.push(corner.x, y, corner.y);
      out.normal.push(0, 1, 0);
      out.uv.push(corner.x, corner.y);
      if (color) out.color.push(color.r, color.g, color.b);
    }
  }
}

type ColorOf = (building: CampusBuilding, index: number) => string;

/** Every building in two geometries. Wall UVs are metres, so a window texture tiles evenly. */
export function buildingGeometry(buildings: CampusBuilding[], wallColor: ColorOf, roofColor: ColorOf) {
  const walls = buffers();
  const roofs = buffers();
  buildings.forEach((building, index) => {
    const tint = new THREE.Color(wallColor(building, index));
    const bottom = building.roof ? building.h - 0.6 : 0;
    const addWalls = (ring: Point[], outward: boolean) => {
      const ordered = signedArea(ring) > 0 === outward ? ring : [...ring].reverse();
      let along = (index * 37) % 200;
      ordered.forEach((a, k) => {
        const b = ordered[(k + 1) % ordered.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 0.01) return;
        const low = [a[0], bottom, a[1], along];
        const lowEnd = [b[0], bottom, b[1], along + length];
        const high = [a[0], building.h, a[1], along];
        const highEnd = [b[0], building.h, b[1], along + length];
        for (const [x, y, z, u] of [low, high, lowEnd, lowEnd, high, highEnd]) {
          walls.position.push(x, y, z);
          walls.normal.push((b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length);
          walls.uv.push(u, y);
          walls.color.push(tint.r, tint.g, tint.b);
        }
        along += length;
      });
    };
    addWalls(building.o, true);
    building.i?.forEach((hole) => addWalls(hole, false));
    addFlat(roofs, building.o, building.i ?? [], building.h, new THREE.Color(roofColor(building, index)));
  });
  return { walls: finish(walls), roofs: finish(roofs) };
}

/** Moves a ring's edges outward by a distance, for cornices. */
export function outset(ring: Point[], distance: number): Point[] {
  const side = signedArea(ring) > 0 ? 1 : -1;
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n];
    const b = ring[(i + 1) % n];
    const before = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
    const after = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const x = (p[1] - a[1]) / before + (b[1] - p[1]) / after;
    const z = -(p[0] - a[0]) / before - (b[0] - p[0]) / after;
    const scale = (side * distance) / Math.max(0.6, (x * x + z * z) / 2);
    return [p[0] + x * scale, p[1] + z * scale];
  });
}

export function areaGeometry(areas: CampusArea[], kind: string) {
  const out = buffers();
  for (const area of areas) if (area.k === kind) addFlat(out, area.o, [], 0);
  return finish(out);
}

/** Flat ribbons with rounded joints. `grow` widens each one, for a border underneath. */
export function pathGeometry(paths: Pick<CampusPath, "p" | "w" | "area">[], grow = 0) {
  const out = buffers();
  const add = (...points: Point[]) => {
    for (const [x, z] of points) {
      out.position.push(x, 0, z);
      out.normal.push(0, 1, 0);
      out.uv.push(x, z);
    }
  };
  for (const path of paths) {
    if (path.area) continue;
    const half = path.w / 2 + grow;
    path.p.forEach((a, i) => {
      for (let k = 0; k < 8; k++) {
        const from = (k * Math.PI) / 4;
        const to = from + Math.PI / 4;
        add(a, [a[0] + half * Math.cos(to), a[1] + half * Math.sin(to)], [a[0] + half * Math.cos(from), a[1] + half * Math.sin(from)]);
      }
      const b = path.p[i + 1];
      if (!b) return;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const x = (-(b[1] - a[1]) / length) * half;
      const z = ((b[0] - a[0]) / length) * half;
      add([a[0] + x, a[1] + z], [b[0] + x, b[1] + z], [a[0] - x, a[1] - z]);
      add([a[0] - x, a[1] - z], [b[0] + x, b[1] + z], [b[0] - x, b[1] - z]);
    });
  }
  return finish(out);
}

/**
 * A layer lying on the ground. Layers never write depth, so they can't
 * flicker against each other: they paint in `order` before everything else.
 */
export function groundLayer(geometry: THREE.BufferGeometry, material: THREE.Material, order: number) {
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order - 100;
  mesh.receiveShadow = true;
  return mesh;
}

/** One flat colour on every vertex, so differently coloured parts can merge into one mesh. */
export function tinted(source: THREE.BufferGeometry, color: string) {
  const geometry = source.index ? source.toNonIndexed() : source;
  geometry.computeVertexNormals();
  const { r, g, b } = new THREE.Color(color);
  const count = geometry.attributes.position.count;
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  geometry.deleteAttribute("uv");
  return geometry;
}

type Draw = (context: CanvasRenderingContext2D) => void;

export function canvasTexture(width: number, height: number, draw: Draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function tiled(texture: THREE.Texture, x: number, y: number) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(x, y);
  return texture;
}
