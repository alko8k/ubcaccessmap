import { makeCollider, type Collider } from "./collision.ts";
import { inside, seeded, type Point } from "./math.ts";

export type CampusBuilding = { n: string | null; h: number; o: Point[]; i?: Point[][]; c?: string; roof?: 1 };
export type CampusPath = { k: string; w: number; p: Point[]; n?: string; area?: 1 };
export type CampusArea = { k: string; o: Point[] };
/** Where to stand for a building: a mapped entrance, or the side nearest a path. */
export type Door = { code: string; x: number; z: number; node: number; at: "main" | "entrance" | "side" };
export type Tree = { x: number; z: number; size: number; wood: boolean };

/** Shape of public/campus-data/campus.json. Metres; x is east, z is south. */
type CampusFile = {
  buildings: CampusBuilding[];
  paths: CampusPath[];
  areas: CampusArea[];
  trees: Point[];
  nodes: Point[];
  edges: [from: number, to: number, stairs: 0 | 1][];
  stepFree: number[];
  doors: Door[];
};

export type Campus = Omit<CampusFile, "trees" | "edges" | "stepFree"> & {
  trees: Tree[];
  links: [to: number, metres: number, stairs: 0 | 1][][];
  stepFree: Set<number>;
  collider: Collider;
};

/** Mapped trees, plus a scatter inside mapped woodland. */
function plantTrees(file: CampusFile, isBuilt: (x: number, z: number) => boolean) {
  const spacing = 11;
  const random = seeded(7);
  const trees: Tree[] = file.trees.map(([x, z]) => ({ x, z, size: 0.8 + random() * 0.5, wood: false }));
  for (const area of file.areas) {
    if (area.k !== "wood") continue;
    const xs = area.o.map((p) => p[0]);
    const zs = area.o.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += spacing) {
      for (let z = Math.min(...zs); z < Math.max(...zs); z += spacing) {
        const tx = x + random() * spacing;
        const tz = z + random() * spacing;
        if (inside(tx, tz, area.o)) trees.push({ x: tx, z: tz, size: 0.9 + random() * 0.9, wood: true });
      }
    }
  }
  return trees.filter((tree) => !isBuilt(tree.x, tree.z));
}

export function buildCampus(file: CampusFile): Campus {
  const links: Campus["links"] = file.nodes.map(() => []);
  for (const [a, b, stairs] of file.edges) {
    const metres = Math.hypot(file.nodes[a][0] - file.nodes[b][0], file.nodes[a][1] - file.nodes[b][1]);
    links[a].push([b, metres, stairs]);
    links[b].push([a, metres, stairs]);
  }
  const collider = makeCollider(file.buildings);
  const trees = plantTrees(file, (x, z) => collider.buildingAt(x, z) !== null);
  collider.addTrunks(trees);
  return { ...file, trees, links, stepFree: new Set(file.stepFree), collider };
}

export async function loadCampus(): Promise<Campus> {
  const response = await fetch("/campus-data/campus.json");
  if (!response.ok) throw new Error(`Couldn't load the campus (${response.status})`);
  return buildCampus((await response.json()) as CampusFile);
}
