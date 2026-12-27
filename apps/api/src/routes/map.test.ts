import express from "express";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { UBC_CAMPUS } from "@ubc-access-map/shared";
import { mapRouter } from "./map.js";

it("ranks only matching rooms while retaining the building total and skipping raw votes", async () => {
  const building = { id: "b1", name: "Nest", _count: { washrooms: 2 } };
  const room = {
    buildingId: building.id, building, attributes: [], voteCount: 9,
    bayesianScore: 2.1, rankLetter: "D",
  };
  const findMany = vi.fn().mockResolvedValue([room]);
  const prisma = { building: { findMany: async () => [building] }, washroom: { findMany } };
  const app = express().use(mapRouter(prisma as never));
  const { west, east, south, north } = UBC_CAMPUS.bounds;
  const bounds = `west=${west}&east=${east}&south=${south}&north=${north}`;
  const response = await request(app).get(`/api/map?${bounds}&accessibleStall=yes`).expect(200);

  expect(findMany.mock.calls[0]?.[0].include).not.toHaveProperty("ratings");
  expect(findMany.mock.calls[0]?.[0].where.AND).toContainEqual({
    attributes: { some: { key: "accessibleStall", value: "yes" } },
  });
  expect(response.body.buildings).toEqual([
    expect.objectContaining({ bestRank: "D", washroomCount: 2 }),
  ]);
  expect(response.body.washrooms[0]).toMatchObject({
    voteCount: 9, bayesianScore: 2.1, rankLetter: "D", confidence: "medium",
  });
});
