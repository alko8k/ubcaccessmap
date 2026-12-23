import { describe, expect, it } from "vitest";
import { toWashroomDetail } from "./serialize.js";

const march = new Date("2026-03-01T00:00:00.000Z");
const september = new Date("2026-09-01T00:00:00.000Z");

type Fact = { key: string; source: string; lastVerifiedAt: Date | null; reportedAt: Date | null };

function washroom(attributes: Fact[]) {
  return {
    id: "w1",
    building: { name: "Nest", code: "NEST", centroidLat: 49, centroidLng: -123 },
    ratings: [],
    attributes: attributes.map((fact) => ({ value: "yes", confidence: "medium", ...fact })),
  } as unknown as Parameters<typeof toWashroomDetail>[0];
}

const checked = { key: "grabBars", source: "Walkthrough", lastVerifiedAt: march, reportedAt: null };
const reported = {
  key: "accessibleStall",
  source: "Community report",
  lastVerifiedAt: null,
  reportedAt: september,
};

describe("fact provenance", () => {
  it("serves facts that were never verified", () => {
    const detail = toWashroomDetail(washroom([reported]));
    expect(detail.attributes[0]).toMatchObject({
      lastVerifiedAt: null,
      reportedAt: september.toISOString(),
    });
    expect(detail).toMatchObject({
      lastVerifiedAt: null,
      reportedAt: september.toISOString(),
      attributeSource: "Community report",
    });
  });

  it("does not let one checked fact vouch for the unverified ones", () => {
    for (const facts of [
      [checked, reported],
      [reported, checked],
    ]) {
      expect(toWashroomDetail(washroom(facts))).toMatchObject({
        lastVerifiedAt: null,
        attributeSource: "Community report",
      });
    }
  });

  it("keeps the date when every fact was checked", () => {
    expect(toWashroomDetail(washroom([checked]))).toMatchObject({
      lastVerifiedAt: march.toISOString(),
      reportedAt: null,
    });
  });
});
