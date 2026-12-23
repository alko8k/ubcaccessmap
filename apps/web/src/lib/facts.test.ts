import { describe, expect, it } from "vitest";
import { factSources } from "./facts.ts";

const reported = {
  value: "yes" as const,
  source: "Community report",
  confidence: "medium" as const,
  lastVerifiedAt: null,
  reportedAt: "2026-09-01T00:00:00.000Z",
};
const checked = {
  ...reported,
  source: "Checked on site",
  lastVerifiedAt: "2026-12-20T00:00:00.000Z",
  reportedAt: null,
};

describe("factSources", () => {
  it("keeps a checked fact apart from the reported ones", () => {
    expect(
      factSources([
        { key: "accessibleStall", ...reported },
        { key: "grabBars", ...checked },
        { key: "transferSpace", ...reported },
      ]),
    ).toEqual([
      { label: "Checked on site · verified Dec 2026", names: ["Grab bars"] },
      {
        label: "Community report · reported Sep 2026, not yet verified",
        names: ["Accessible stall", "Transfer space"],
      },
    ]);
  });
});
