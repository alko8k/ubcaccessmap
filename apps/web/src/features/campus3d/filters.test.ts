import { describe, expect, it } from "vitest";
import { cleanFilter, FILTER_NAMES, nextFilter } from "./filters.ts";

describe("filters", () => {
  it("falls back to none for anything it doesn't know", () => {
    expect(cleanFilter("pixel")).toBe("pixel");
    for (const value of [null, undefined, 3, "toString", "gone"]) expect(cleanFilter(value)).toBe("none");
  });

  it("steps through every filter and back to the start", () => {
    let name = FILTER_NAMES[0];
    const seen = FILTER_NAMES.map(() => (name = nextFilter(name)));
    expect(new Set(seen).size).toBe(FILTER_NAMES.length);
    expect(name).toBe(FILTER_NAMES[0]);
  });
});
