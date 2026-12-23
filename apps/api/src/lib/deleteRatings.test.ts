import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { aggregateScores } from "@ubc-access-map/shared";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { deleteRating, deleteUser } from "./deleteRatings.js";
import { refreshWashroomRank } from "./refreshRank.js";

/*
 * Cascades and row locks only exist in Postgres, so these need a real,
 * migrated, disposable database:
 *   TEST_DATABASE_URL=postgresql://... npm test --workspace=api
 */
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("deleting ratings", () => {
  const prisma = databaseUrl
    ? new PrismaClient({ datasourceUrl: databaseUrl })
    : (undefined as never);
  const run = randomUUID();
  let buildingId: string;

  beforeEach(async () => {
    const building = await prisma.building.create({
      data: { sourceId: `test-${run}`, name: "Test", centroidLat: 0, centroidLng: 0, footprint: {} },
    });
    buildingId = building.id;
  });

  afterEach(async () => {
    await prisma.building.deleteMany({ where: { sourceId: `test-${run}` } });
    await prisma.user.deleteMany({ where: { emailDomain: run } });
  });

  afterAll(() => prisma.$disconnect());

  function addWashroom() {
    return prisma.washroom.create({
      data: { buildingId, name: "Test", floor: "1", directions: "", genderType: "all_gender" },
    });
  }

  function addUser() {
    return prisma.user.create({
      data: { email: `${randomUUID()}@${run}`, emailDomain: run, displayName: "Test" },
    });
  }

  async function vote(userId: string, washroomId: string, score = 5) {
    const scores = { cleanliness: score, privacy: score, availability: score, overall: score };
    const rating = await prisma.rating.create({ data: { userId, washroomId, ...scores } });
    await prisma.$transaction((tx) => refreshWashroomRank(tx, washroomId));
    return rating;
  }

  async function storedRank(id: string) {
    const { voteCount, bayesianScore, rankLetter } = await prisma.washroom.findUniqueOrThrow({
      where: { id },
    });
    return { voteCount, bayesianScore, rankLetter };
  }

  const unranked = { voteCount: 0, bayesianScore: null, rankLetter: null };

  it("clears the rank when the last rating is deleted", async () => {
    const [user, washroom] = [await addUser(), await addWashroom()];
    const rating = await vote(user.id, washroom.id);
    expect((await storedRank(washroom.id)).rankLetter).not.toBeNull();

    expect(await deleteRating(prisma, rating.id)).toBe(true);
    expect(await storedRank(washroom.id)).toEqual(unranked);
    expect(await deleteRating(prisma, rating.id)).toBe(false);
  });

  it("recomputes every washroom a deleted user voted on", async () => {
    const [leaving, staying] = [await addUser(), await addUser()];
    const [shared, solo] = [await addWashroom(), await addWashroom()];
    await vote(leaving.id, shared.id, 1);
    await vote(leaving.id, solo.id);
    const kept = await vote(staying.id, shared.id);

    expect(await deleteUser(prisma, leaving.id)).toBe(true);

    expect(await storedRank(solo.id)).toEqual(unranked);
    const { voteCount, bayesianScore, rankLetter } = aggregateScores([kept]);
    expect(await storedRank(shared.id)).toEqual({ voteCount, bayesianScore, rankLetter });
    expect(voteCount).toBe(1);
    expect(await deleteUser(prisma, leaving.id)).toBe(false);
  });

  it("ends at the right rank when many deletions run at once", async () => {
    const washrooms = [await addWashroom(), await addWashroom()];
    const users = await Promise.all(Array.from({ length: 8 }, addUser));
    const ratingIds: string[] = [];
    for (const [index, user] of users.entries()) {
      // Opposite orders, which would deadlock without a fixed lock order.
      for (const washroom of index % 2 ? washrooms : [...washrooms].reverse()) {
        ratingIds.push((await vote(user.id, washroom.id)).id);
      }
    }

    await Promise.all([
      ...users.slice(0, 4).map((user) => deleteUser(prisma, user.id)),
      ...ratingIds.slice(8).map((id) => deleteRating(prisma, id)),
    ]);

    for (const { id } of washrooms) {
      expect(await storedRank(id)).toEqual(unranked);
    }
  });
});
