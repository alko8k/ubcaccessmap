import * as THREE from "three";
import type { CampusArea, CampusPath } from "./campusData.ts";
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

/** Stairs: ribbons whose v runs along the climb in metres, so treads cross it squarely. */
export function stairGeometry(paths: Pick<CampusPath, "p" | "w">[]) {
  const out = buffers();
  for (const { p, w } of paths) {
    let along = 0;
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const x = (-(b[1] - a[1]) / length) * (w / 2);
      const z = ((b[0] - a[0]) / length) * (w / 2);
      const next = along + length;
      const corners = [[a[0] + x, a[1] + z, 0, along], [b[0] + x, b[1] + z, 0, next], [a[0] - x, a[1] - z, w, along], [a[0] - x, a[1] - z, w, along], [b[0] + x, b[1] + z, 0, next], [b[0] - x, b[1] - z, w, next]];
      for (const [cx, cz, u, v] of corners) {
        out.position.push(cx, 0, cz);
        out.normal.push(0, 1, 0);
        out.uv.push(u, v);
      }
      along = next;
    }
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
