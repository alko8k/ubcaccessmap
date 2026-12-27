import { expect, it } from "vitest";
import { RATING_TAGS, UBC_CAMPUS } from "./constants.js";
import { boundsQuerySchema, ubcEmailSchema, upsertRatingSchema } from "./schemas.js";

it("accepts every tag offered by the vote form", () => {
  const vote = { cleanliness: 4, privacy: 5, availability: 1, overall: 3, tags: RATING_TAGS };
  expect(upsertRatingSchema.parse(vote)).toEqual(vote);
});

it("accepts a full search field and rejects longer API requests", () => {
  const query = { ...UBC_CAMPUS.bounds, q: "a".repeat(80) };
  expect(boundsQuerySchema.safeParse(query).success).toBe(true);
  expect(boundsQuerySchema.safeParse({ ...query, q: query.q + "b" }).success).toBe(false);
});

it("accepts only UBC email domains", () => {
  const allowed = (email: string) => ubcEmailSchema.safeParse(email).success;
  expect(["jane@student.ubc.ca", "jane@ubc.ca"].every(allowed)).toBe(true);
  expect(["jane@gmail.com", "jane@ubc.ca.evil.com", "not-an-email"].some(allowed)).toBe(false);
});
