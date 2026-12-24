import * as THREE from "three";
import { weathered, type Atmosphere } from "./atmosphere.ts";
import type { Campus, CampusBuilding, Section } from "./campusData.ts";
import { facadeMaterial } from "./facade.ts";
import { outset } from "./outline.ts";
import { inside, type Point } from "./math.ts";
import { addRooftops } from "./rooftops.ts";
import { partStyle, STYLES, styleOf, wallStyle } from "./styles.ts";

const signedArea = (ring: Point[]) => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
/** Height of a section's roof at a point. Flat roofs are one number, pitched ones a plane. */
export const roofAt = (section: Section, x: number, z: number) => (typeof section[0] === "number" ? section[0] : Math.max(2, section[0][0] * x + section[0][1] * z + section[0][2]));
export const sectionsOf = (building: CampusBuilding): Section[] => building.s ?? [[building.h, building.o, ...(building.i ?? [])]];

type Out = { position: number[]; normal: number[]; wall: number[]; metres: number[]; index: number[] };
type Roofs = { position: number[]; normal: number[]; color: number[] };

/** `base` is the height the wall's storeys are counted from. */
function addWall(out: Out, a: Point, b: Point, low: number, topA: number, topB: number, style: number, seed: number, base = 0) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.05) return;
  const start = out.position.length / 3;
  const top = Math.min(topA, topB);
  for (const [p, y, u] of [[a, low, 0], [b, low, length], [b, topB, length], [a, topA, 0]] as const) {
    out.position.push(p[0], y, p[1]);
    out.normal.push((b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length);
    out.metres.push(u, y - base);
    out.wall.push(length, top - base, style, seed);
  }
  out.index.push(start, start + 2, start + 1, start, start + 3, start + 2);
}

function addBattlements(out: Out, a: Point, b: Point, top: number, style: number, seed: number) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const count = Math.floor(length / 1.9);
  const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  for (let i = 0; i < count; i++) {
    const from = ((i + 0.22) / count) * length;
    const to = ((i + 0.78) / count) * length;
    const at = (along: number, back: number): Point => [a[0] + ux * along - uz * back, a[1] + uz * along + ux * back];
    const ring = [at(from, -0.12), at(to, -0.12), at(to, 0.35), at(from, 0.35)];
    ring.forEach((p, k) => addWall(out, p, ring[(k + 1) % 4], top - 0.3, top + 0.75, top + 0.75, style, -seed));
  }
}

/** The highest neighbour that hides a wall all the way along, or 0 if it stands in the open. */
function hiddenTo(sections: Section[], own: Section, a: Point, b: Point) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = ((b[1] - a[1]) / length) * 0.25;
  const nz = (-(b[0] - a[0]) / length) * 0.25;
  let least = Infinity;
  for (const t of [0.12, 0.5, 0.88]) {
    const x = a[0] + (b[0] - a[0]) * t + nx;
    const z = a[1] + (b[1] - a[1]) * t + nz;
    const next = sections.find((other) => other !== own && inside(x, z, other[1]) && !other.slice(2).some((hole) => inside(x, z, hole as Point[])));
    least = Math.min(least, next ? roofAt(next, x, z) : 0);
    if (!least) break;
  }
  return least;
}

function addRoof(roofs: Roofs, section: Section, color: THREE.Color) {
  const rings = section.slice(1) as Point[][];
  const toVectors = (ring: Point[]) => ring.map(([x, z]) => new THREE.Vector2(x, z));
  const [outer, ...holes] = rings.map(toVectors);
  const corners = [outer, ...holes].flat();
  const [slopeX, slopeZ] = typeof section[0] === "number" ? [0, 0] : section[0];
  const steep = Math.hypot(slopeX, slopeZ, 1);
  for (const face of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    const [a, b, c] = face.map((i) => corners[i]);
    const down = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
    for (const p of down ? [a, c, b] : [a, b, c]) {
      roofs.position.push(p.x, roofAt(section, p.x, p.y), p.y);
      roofs.normal.push(-slopeX / steep, 1 / steep, -slopeZ / steep);
      roofs.color.push(color.r, color.g, color.b);
    }
  }
}

const PODIUM = 7.3;
const COPINGS = ["#5d6265", "#b4b5b1", "#83888a", "#c9c7bf"].map((value) => new THREE.Color(value));

/** The metal cap along the top of a flat-roofed wall, standing up above the roof and a little proud of the wall. */
function addCoping(roofs: Roofs, sections: Section[], section: Section, color: THREE.Color) {
  const [top, ...rings] = section as [number, ...Point[][]];
  if (typeof top !== "number" || top < 3.5) return;
  rings.forEach((ring, r) => {
    const ordered = signedArea(ring) > 0 === (r === 0) ? ring : [...ring].reverse();
    const side = r ? -1 : 1;
    const outer = outset(ordered, 0.09 * side);
    const inner = outset(ordered, -0.3 * side);
    ordered.forEach((a, k) => {
      const n = (k + 1) % ordered.length;
      const b = ordered[n];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.6 || (sections.length > 1 && hiddenTo(sections, section, a, b) > top - 0.4)) return;
      const out = [(b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length];
      const face = (corners: [Point, number][], normal: number[]) => {
        for (const i of [0, 1, 2, 0, 2, 3]) {
          roofs.position.push(corners[i][0][0], corners[i][1], corners[i][0][1]);
          roofs.normal.push(...normal);
          roofs.color.push(color.r, color.g, color.b);
        }
      };
      face([[outer[k], top - 0.12], [outer[k], top + 0.34], [outer[n], top + 0.34], [outer[n], top - 0.12]], out);
      face([[outer[k], top + 0.34], [inner[k], top + 0.34], [inner[n], top + 0.34], [outer[n], top + 0.34]], [0, 1, 0]);
      face([[inner[k], top + 0.34], [inner[k], top], [inner[n], top], [inner[n], top + 0.34]], out.map((value) => -value));
    });
  });
}

function wallsAndRoofs(campus: Campus) {
  const walls: Out = { position: [], normal: [], wall: [], metres: [], index: [] };
  const roofs: Roofs = { position: [], normal: [], color: [] };
  campus.buildings.forEach((building, order) => {
    if (building.c === "CLCK" || building.s?.length === 0) return;
    const style = styleOf(building, order);
    const seed = 1 + (order % 97);
    const sections = building.roof ? [[building.h, building.o] as Section] : sectionsOf(building);
    const roofColor = new THREE.Color(STYLES[style].roof ?? ["#8a8a86", "#9b9a94", "#77787a", "#a5a29a"][order % 4]);
    const addEave = (ring: Point[], roof: number, eave: [number, number]) => {
      const slab = outset(ring, eave[0]);
      const top = roof + 0.1;
      const ordered = signedArea(slab) > 0 ? slab : [...slab].reverse();
      ordered.forEach((a, k) => addWall(walls, a, ordered[(k + 1) % ordered.length], top - eave[1], top, top, style, -seed));
      for (const y of [top - eave[1], top]) addRoof(roofs, [y, slab], new THREE.Color("#d3d3ce"));
    };
    const { eave } = STYLES[style];
    if (eave && !building.roof) addEave([...sections].sort((p, q) => Math.abs(signedArea(q[1])) - Math.abs(signedArea(p[1])))[0][1], building.h, eave);
    sections.forEach((section, s) => {
      const part = building.m && partStyle(building.m[s]);
      const partEave = part !== undefined && STYLES[part].eave;
      if (partEave) addEave(section[1], building.h && roofAt(section, 0, 0), partEave);
      const rings = section.slice(1) as Point[][];
      rings.forEach((ring, r) => {
        const ordered = signedArea(ring) > 0 === (r === 0) ? ring : [...ring].reverse();
        ordered.forEach((a, k) => {
          const b = ordered[(k + 1) % ordered.length];
          const topA = roofAt(section, a[0], a[1]);
          const topB = roofAt(section, b[0], b[1]);
          let low = building.roof ? building.h - 0.4 : 0;
          const hidden = sections.length > 1 ? hiddenTo(sections, section, a, b) : 0;
          if (hidden) low = Math.max(0, hidden - 0.3);
          // Exchange Residence's blocks stand on its podium.
          if (part !== undefined && building.m![s] !== "base") low = Math.max(low, PODIUM);
          if (Math.min(topA, topB) <= low + 0.05 && Math.max(topA, topB) <= low + 0.4) return;
          // Low steps between roofs are parapets and plant rooms, which have no windows.
          const plain = building.roof || (part === undefined && hidden > 0 && Math.min(topA, topB) - hidden < 4.6);
          const own = part ?? wallStyle(building, order, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          addWall(walls, a, b, Math.min(low, topA, topB), topA, topB, own, plain ? -seed : seed, part === undefined ? 0 : low);
          if (STYLES[own].battlements && !plain && topA === topB) addBattlements(walls, a, b, topA, own, seed);
        });
      });
      addRoof(roofs, section, part === undefined ? roofColor : new THREE.Color(STYLES[part].roof ?? "#8f8f8b"));
      if (!building.roof && !partEave && !eave && !STYLES[style].battlements) addCoping(roofs, sections, section, COPINGS[order % COPINGS.length]);
    });
  });
  return { walls, roofs };
}

export function addBuildings(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere) {
  const { walls, roofs } = wallsAndRoofs(campus);
  const wallGeometry = new THREE.BufferGeometry();
  wallGeometry.setAttribute("position", new THREE.Float32BufferAttribute(walls.position, 3));
  wallGeometry.setAttribute("normal", new THREE.Float32BufferAttribute(walls.normal, 3));
  wallGeometry.setAttribute("aWall", new THREE.Float32BufferAttribute(walls.wall, 4));
  wallGeometry.setAttribute("aMetres", new THREE.Float32BufferAttribute(walls.metres, 2));
  wallGeometry.setIndex(walls.index);
  const roofGeometry = new THREE.BufferGeometry();
  roofGeometry.setAttribute("position", new THREE.Float32BufferAttribute(roofs.position, 3));
  roofGeometry.setAttribute("normal", new THREE.Float32BufferAttribute(roofs.normal, 3));
  roofGeometry.setAttribute("color", new THREE.Float32BufferAttribute(roofs.color, 3));
  const roofMaterial = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), weathering, 1);
  for (const [geometry, material] of [[wallGeometry, facadeMaterial(weathering)], [roofGeometry, roofMaterial]] as const) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  addRooftops(scene, campus, weathering);
}
