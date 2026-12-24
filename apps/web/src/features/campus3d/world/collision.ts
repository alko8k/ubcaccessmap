import type { CampusBuilding } from "./campusData.ts";
import { inside, nearestOnSegment, type Point } from "./math.ts";

type Wall = { a: Point; b: Point; h: number };
type Trunk = { x: number; z: number; size: number };
type Spot = { x: number; y: number; z: number };

const CELL = 20;
const REACH = 2;
const TRUNK = 0.35;

/** Walls and tree trunks in a grid, so each step only checks what is close by. */
export function makeCollider(buildings: CampusBuilding[]) {
  const walls = new Map<string, Wall[]>();
  const trunks = new Map<string, Trunk[]>();
  const cell = (value: number) => Math.floor(value / CELL);
  const put = <T,>(grid: Map<string, T[]>, i: number, j: number, item: T) => {
    const key = `${i},${j}`;
    const list = grid.get(key);
    if (list) list.push(item);
    else grid.set(key, [item]);
  };
  const near = <T,>(grid: Map<string, T[]>, x: number, z: number) => grid.get(`${cell(x)},${cell(z)}`) ?? [];

  function addWalls(ring: Point[], h: number) {
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      const wall = { a, b, h };
      for (let i = cell(Math.min(a[0], b[0]) - REACH); i <= cell(Math.max(a[0], b[0]) + REACH); i++) {
        for (let j = cell(Math.min(a[1], b[1]) - REACH); j <= cell(Math.max(a[1], b[1]) + REACH); j++) put(walls, i, j, wall);
      }
    });
  }

  const solids = buildings
    .filter((building) => !building.roof)
    .map((building) => {
      for (const ring of [building.o, ...(building.i ?? [])]) addWalls(ring, building.h);
      const xs = building.o.map((p) => p[0]);
      const zs = building.o.map((p) => p[1]);
      return { building, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    });

  function buildingAt(x: number, z: number): CampusBuilding | null {
    const hit = solids.find(
      ({ building, x0, x1, z0, z1 }) =>
        x > x0 && x < x1 && z > z0 && z < z1 && inside(x, z, building.o) && !building.i?.some((hole) => inside(x, z, hole)),
    );
    return hit?.building ?? null;
  }

  return {
    buildingAt,

    addTrunks(list: Trunk[]) {
      for (const trunk of list) {
        const reach = REACH + TRUNK * trunk.size;
        for (let i = cell(trunk.x - reach); i <= cell(trunk.x + reach); i++) {
          for (let j = cell(trunk.z - reach); j <= cell(trunk.z + reach); j++) put(trunks, i, j, trunk);
        }
      }
    },

    /** Low walls and hedges: people stop at them, but the camera sees over. */
    addWalls,

    addRound(list: { at: Point; radius: number }[]) {
      this.addTrunks(list.map(({ at, radius }) => ({ x: at[0], z: at[1], size: radius / TRUNK })));
    },

    /** Moves a circle, sliding along whatever it hits. */
    move(startX: number, startZ: number, dx: number, dz: number, radius: number): Point {
      let x = startX;
      let z = startZ;
      const push = (px: number, pz: number, gap: number) => {
        const distance = Math.hypot(x - px, z - pz);
        if (distance < gap && distance > 1e-6) {
          x = px + ((x - px) / distance) * gap;
          z = pz + ((z - pz) / distance) * gap;
        }
      };
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.8)));
      for (let step = 0; step < steps; step++) {
        const oldX = x;
        const oldZ = z;
        x += dx / steps;
        z += dz / steps;
        for (let pass = 0; pass < 3; pass++) {
          for (const trunk of near(trunks, x, z)) push(trunk.x, trunk.z, radius + TRUNK * trunk.size);
          for (const wall of near(walls, x, z)) {
            const hit = nearestOnSegment(x, z, wall.a, wall.b);
            push(hit.x, hit.z, radius);
          }
        }
        if (buildingAt(x, z) && !buildingAt(oldX, oldZ)) {
          x = oldX;
          z = oldZ;
        }
      }
      return [x, z];
    },

    /** How far along from a to b the view stays clear of walls, 0 to 1. */
    sight(a: Spot, b: Spot) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 8));
      const seen = new Set<Wall>();
      let clear = 1;
      for (let i = 0; i <= steps; i++) {
        for (const wall of near(walls, a.x + (dx * i) / steps, a.z + (dz * i) / steps)) {
          if (seen.has(wall)) continue;
          seen.add(wall);
          const ex = wall.b[0] - wall.a[0];
          const ez = wall.b[1] - wall.a[1];
          const cross = dx * ez - dz * ex;
          if (Math.abs(cross) < 1e-9) continue;
          const along = ((wall.a[0] - a.x) * ez - (wall.a[1] - a.z) * ex) / cross;
          const across = ((wall.a[0] - a.x) * dz - (wall.a[1] - a.z) * dx) / cross;
          if (along > 0 && along < clear && across >= 0 && across <= 1 && a.y + (b.y - a.y) * along < wall.h) clear = along;
        }
      }
      return clear;
    },
  };
}

export type Collider = ReturnType<typeof makeCollider>;
