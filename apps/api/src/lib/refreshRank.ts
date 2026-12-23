import { aggregateScores } from "@ubc-access-map/shared";
import type { Prisma } from "@prisma/client";

/**
 * Recomputes the vote count, score and rank stored on a washroom.
 *
 * Call it after any change to a washroom's ratings, and only inside a
 * transaction: the row lock makes concurrent refreshes take turns, so the last
 * one to write has read every committed rating. Without it, a slow refresh
 * could overwrite a newer rank with an older one.
 */
export async function refreshWashroomRank(tx: Prisma.TransactionClient, washroomId: string) {
  const locked = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM "Washroom" WHERE "id" = ${washroomId} FOR NO KEY UPDATE
  `;
  if (locked.length === 0) {
    return null;
  }

  const ratings = await tx.rating.findMany({
    where: { washroomId },
    select: {
      cleanliness: true,
      privacy: true,
      availability: true,
      overall: true,
    },
  });

  const rank = aggregateScores(ratings);

  return tx.washroom.update({
    where: { id: washroomId },
    data: {
      voteCount: rank.voteCount,
      bayesianScore: rank.bayesianScore,
      rankLetter: rank.rankLetter,
    },
  });
}
