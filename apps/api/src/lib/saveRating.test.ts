import { expect, it, vi } from "vitest";
import { saveRating } from "./saveRating.js";

it("propagates rank failures through the same transaction as the vote", async () => {
  const vote = { cleanliness: 4, privacy: 3, availability: 5, overall: 4, tags: [] };
  const tx = {
    rating: { upsert: vi.fn(), findMany: vi.fn().mockResolvedValue([vote]) },
    $queryRaw: vi.fn().mockResolvedValue([{ id: "w1" }]),
    washroom: { update: vi.fn().mockRejectedValue(new Error("rank update failed")) },
  };
  const prisma = { $transaction: vi.fn((run: (client: typeof tx) => Promise<void>) => run(tx)) };

  await expect(saveRating(prisma as never, "u1", "w1", vote)).rejects.toThrow("rank update failed");
  expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  expect(tx.rating.upsert).toHaveBeenCalledWith({
    where: { userId_washroomId: { userId: "u1", washroomId: "w1" } },
    update: vote,
    create: { userId: "u1", washroomId: "w1", ...vote },
  });
  expect(tx.washroom.update).toHaveBeenCalledWith({
    where: { id: "w1" },
    data: expect.objectContaining({ voteCount: 1 }),
  });
});
