import { describe, expect, it } from "vitest";
import { cleanAvatar, DEFAULT_AVATAR, randomAvatar } from "./avatar.ts";

describe("cleanAvatar", () => {
  it("falls back to the default for nothing, junk, and options no longer offered", () => {
    expect(cleanAvatar(null)).toEqual(DEFAULT_AVATAR);
    expect(cleanAvatar("junk")).toEqual(DEFAULT_AVATAR);
    expect(cleanAvatar({ hair: "mohawk", moves: "wheelchair", extra: 1 })).toEqual({
      ...DEFAULT_AVATAR,
      moves: "wheelchair",
    });
  });

  it("keeps a character saved before body, face and top style existed", () => {
    const { body, face, topStyle, ...old } = { ...DEFAULT_AVATAR, hair: "curly", headwear: "hijab", top: "#2f9e63" };
    expect(cleanAvatar(old)).toEqual({ ...old, body, face, topStyle });
  });
});

describe("randomAvatar", () => {
  it("never changes how the player gets around", () => {
    const current = { ...DEFAULT_AVATAR, moves: "cane" as const, umbrella: false };
    for (let i = 0; i < 50; i++) {
      const next = randomAvatar(current);
      expect(next.moves).toBe("cane");
      expect(next.umbrella).toBe(false);
      expect(cleanAvatar(next)).toEqual(next);
    }
  });
});
