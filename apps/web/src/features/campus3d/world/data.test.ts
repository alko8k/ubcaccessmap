// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCampus, type CampusFile } from "./campusData.ts";
import { nearestRoute, type WalkRoute } from "./routes.ts";

const campus = buildCampus(JSON.parse(readFileSync("public/campus-data/campus.json", "utf8")) as CampusFile);

/** Walks a route the way the game does, sliding off whatever is in the way. Returns the metres still to go. */
function walk(route: WalkRoute) {
  let [x, z] = route.points[0];
  for (const [toX, toZ] of route.points.slice(1)) {
    for (let step = 0; step < 4000; step++) {
      const gap = Math.hypot(toX - x, toZ - z);
      if (gap < 1.2) break;
      const [nextX, nextZ] = campus.collider.move(x, z, ((toX - x) / gap) * 0.3, ((toZ - z) / gap) * 0.3, 0.5);
      if (Math.hypot(nextX - x, nextZ - z) < 0.005) break;
      [x, z] = [nextX, nextZ];
    }
  }
  return Math.hypot(route.door.x - x, route.door.z - z);
}

describe("the real campus", () => {
  it("has every building a route could need", () => {
    expect(campus.buildings.length).toBeGreaterThan(250);
    expect(campus.doors.length).toBeGreaterThan(20);
  });

  // This one is in a courtyard whose only outdoor ways in are mapped as stairs.
  const stairsOnly = campus.doors.filter((door) => door.code === "ESC");
  it("doesn't invent a route where only stairs are mapped", () => {
    expect(nearestRoute(campus, -200, -12, stairsOnly)).toBeNull();
  });

  it.each(campus.doors.filter((door) => !stairsOnly.includes(door)).map((door) => [`${door.code} ${door.at}`, door] as const))("can walk to %s without getting stuck", (_, door) => {
    const route = nearestRoute(campus, -200, -12, [door]);
    expect(route).not.toBeNull();
    expect(walk(route!)).toBeLessThan(4);
  });
});
