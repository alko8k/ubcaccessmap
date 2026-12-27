import { describe, expect, it } from "vitest";
import { spread } from "./spread.ts";

const at = (id: string, longitude: number, latitude: number) => ({ id, longitude, latitude });

describe("spread", () => {
  it("leaves a washroom alone at its own coordinate", () => {
    const positions = spread([at("a", -123.25, 49.26), at("b", -123.24, 49.26)]);
    expect(positions.get("a")).toEqual([-123.25, 49.26]);
    expect(positions.get("b")).toEqual([-123.24, 49.26]);
  });

  it("fans co-located washrooms around the shared point, by order within the cluster", () => {
    const positions = spread([
      at("a", -123.25, 49.26),
      at("elsewhere", -123.24, 49.26),
      at("b", -123.25, 49.26),
    ]);
    expect(positions.get("a")).toEqual([-123.25 + 0.00006, 49.26]);
    expect(positions.get("b")![0]).toBeCloseTo(-123.25 - 0.00006, 10);
    expect(positions.get("b")![1]).toBeCloseTo(49.26, 10);
    expect(positions.get("elsewhere")).toEqual([-123.24, 49.26]);
  });

  it("keeps dots apart when a building has many washrooms", () => {
    const points = [...spread(Array.from({ length: 31 }, (_, i) => at(`${i}`, -123.25, 49.26))).values()];
    const gap = Math.hypot(points[1][0] - points[0][0], (points[1][1] - points[0][1]) / 0.65);
    // About one dot's width at the zoom a selected washroom is shown at.
    expect(gap).toBeGreaterThan(0.00006);
  });
});
