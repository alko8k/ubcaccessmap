import { makeCollider, type Collider } from "./collision.ts";
import { lowObstacles, roseBushes } from "./layout.ts";
import { clamp, type Point } from "./math.ts";
import type { PartName } from "./styles.ts";

/** Part of a building under one roof: its height (or the plane a*x + b*z + c for a pitched roof), outline, and holes. */
export type Section = [roof: number | [a: number, b: number, c: number], outline: Point[], ...holes: Point[][]];
/** `s` lists the parts, or is empty when landmarks.ts draws it; `m` names the walls of each part. */
export type CampusBuilding = { n: string | null; h: number; o: Point[]; i?: Point[][]; c?: string; roof?: 1; s?: Section[]; m?: PartName[] };
export type CampusPath = { k: string; w: number; p: Point[]; n?: string; area?: 1 };
export type CampusArea = { k: string; o: Point[] };
/** Where to stand for a building: a mapped entrance, or the side nearest a path. */
export type Door = { code: string; x: number; z: number; node: number; at: "main" | "entrance" | "side" };
/** `height` and crown `radius` in metres; `size` scales the trunk players bump into. */
export type Tree = { x: number; z: number; height: number; radius: number; conifer: boolean; size: number };
export type PropKind = "bench" | "rack" | "lamp" | "bollard" | "hydrant" | "bin" | "fountain" | "flag" | "pole" | "goddess" | "cairn";
export type Prop = [kind: PropKind, x: number, z: number, facing?: number];

/** Shape of public/campus-data/campus.json. Metres; x is east, z is south. */
type CampusFile = {
  buildings: CampusBuilding[];
  paths: CampusPath[];
  areas: CampusArea[];
  trees: [x: number, z: number, height: number, radius: number, conifer: 0 | 1][];
  shrubs: [x: number, z: number, height: number][];
  props: Prop[];
  /** Degrees the land rises above the horizon, every half degree clockwise from north, near to far. */
  skyline: number[][];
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

export function buildCampus(file: CampusFile): Campus {
  const links: Campus["links"] = file.nodes.map(() => []);
  for (const [a, b, stairs] of file.edges) {
    const metres = Math.hypot(file.nodes[a][0] - file.nodes[b][0], file.nodes[a][1] - file.nodes[b][1]);
    links[a].push([b, metres, stairs]);
    links[b].push([a, metres, stairs]);
  }
  const collider = makeCollider(file.buildings);
  const trees = file.trees
    .map(([x, z, height, radius, conifer]): Tree => ({ x, z, height, radius, conifer: conifer === 1, size: clamp(height / 11, 0.4, 1.7) }))
    .filter((tree) => !collider.buildingAt(tree.x, tree.z));
  collider.addTrunks(trees);
  const low = lowObstacles();
  for (const { ring, h } of low.walls) collider.addWalls(ring, h);
  collider.addRound(low.round);
  return { ...file, trees, shrubs: roseBushes(file.shrubs), links, stepFree: new Set(file.stepFree), collider };
}

export async function loadCampus(): Promise<Campus> {
  const response = await fetch("/campus-data/campus.json");
  if (!response.ok) throw new Error(`Couldn't load the campus (${response.status})`);
  return buildCampus((await response.json()) as CampusFile);
}
