import { describe, expect, it } from "vitest";
import { buildCampus, type Door } from "./campusData.ts";
import { nearestRoute, progress, streetAt } from "./routes.ts";

const door = (code: string, x: number, z: number, node: number): Door => ({ code, x, z, node, at: "main" });

/*
 * Two ways from (0,0) to (40,0): straight up some stairs, or the long way
 * round by (20,30). A building fills (10..30, -30..-10).
 */
const campus = buildCampus({
  buildings: [{ n: "Hall", h: 10, o: [[10, -30], [30, -30], [30, -10], [10, -10]] }],
  paths: [{ k: "pedestrian", w: 6, n: "Main Mall", p: [[0, 0], [40, 0]] }],
  areas: [],
  trees: [[-20, 0, 11, 3, 0]],
  shrubs: [],
  props: [],
  skyline: [],
  nodes: [[0, 0], [40, 0], [20, 30], [500, 500]],
  edges: [[0, 1, 1], [0, 2, 0], [2, 1, 0]],
  stepFree: [0, 1, 2],
  doors: [],
});

describe("nearestRoute", () => {
  it("takes the long way round instead of the stairs", () => {
    const route = nearestRoute(campus, 0, 0, [door("A", 40, 0, 1)])!;
    expect(route.points).toContainEqual([20, 30]);
    expect(route.length).toBeCloseTo(2 * Math.hypot(20, 30));
  });

  it("picks the door that is the shorter walk", () => {
    const doors = [door("FAR", 40, 0, 1), door("NEAR", 20, 32, 2)];
    expect(nearestRoute(campus, 0, 0, doors)?.door.code).toBe("NEAR");
  });

  it("returns null when nothing can be reached", () => {
    expect(nearestRoute(campus, 0, 0, [door("CUT OFF", 500, 500, 3)])).toBeNull();
    expect(nearestRoute(campus, 0, 0, [])).toBeNull();
  });

  it("counts down along the route", () => {
    const route = nearestRoute(campus, 0, 0, [door("A", 40, 0, 1)])!;
    const halfway = progress(route, 20, 30);
    expect(halfway.off).toBeCloseTo(0);
    expect(halfway.left).toBeCloseTo(route.length / 2);
  });
});

describe("collider", () => {
  it("stops at a wall, even at a sprint, and slides along it", () => {
    const [x, z] = campus.collider.move(20, -5, 3, -20, 0.5);
    expect(z).toBeCloseTo(-9.5);
    expect(x).toBeGreaterThan(20);
  });

  it("stops at a tree", () => {
    const [x] = campus.collider.move(-15, 0, -4.9, 0, 0.5);
    expect(x).toBeGreaterThan(-19.5);
  });

  it("blocks the camera behind a building but not above it", () => {
    const from = { x: 20, y: 2, z: 0 };
    expect(campus.collider.sight(from, { x: 20, y: 3, z: -20 })).toBeCloseTo(0.5);
    expect(campus.collider.sight(from, { x: 20, y: 60, z: -20 })).toBe(1);
  });
});

it("names the street only when close to it", () => {
  expect(streetAt(campus, 20, 5)).toBe("Main Mall");
  expect(streetAt(campus, 20, 60)).toBe("");
});
