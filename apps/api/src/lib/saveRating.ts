import type { PrismaClient } from "@prisma/client";
import type { UpsertRatingInput } from "@ubc-access-map/shared";
import { refreshWashroomRank } from "./refreshRank.js";

export async function saveRating(
  prisma: PrismaClient,
  userId: string,
  washroomId: string,
  rating: UpsertRatingInput,
) {
  // Map filters read the stored rank, so both writes must commit together.
  await prisma.$transaction(async (tx) => {
    await tx.rating.upsert({
      where: { userId_washroomId: { userId, washroomId } },
      update: rating,
      create: { userId, washroomId, ...rating },
    });
    await refreshWashroomRank(tx, washroomId);
  });
}
