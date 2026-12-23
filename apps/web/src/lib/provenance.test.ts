import { describe, expect, it } from "vitest";
import { verificationLabel } from "./provenance.ts";

describe("verificationLabel", () => {
  it("shows the month a fact was verified, not the day before in Vancouver", () => {
    expect(
      verificationLabel({ lastVerifiedAt: "2026-03-01T00:00:00.000Z", reportedAt: null }),
    ).toBe("verified Mar 2026");
  });

  it("says a community report is not verified", () => {
    expect(
      verificationLabel({ lastVerifiedAt: null, reportedAt: "2026-09-01T00:00:00.000Z" }),
    ).toBe("reported Sep 2026, not yet verified");
  });

  it("does not make up a date when there is none", () => {
    expect(verificationLabel({ lastVerifiedAt: null, reportedAt: null })).toBe("not yet verified");
  });
});
