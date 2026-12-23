import type { PrismaClient } from "@prisma/client";
import { refreshWashroomRank } from "./refreshRank.js";

/*
 * The only safe ways to remove ratings. Ranks are stored on Washroom, so
 * deleting a Rating directly, or a User (which cascades to their ratings),
 * leaves a rank based on votes that no longer exist.
 */

/** Deletes one rating and refreshes its washroom's rank. False if it was already gone. */
export async function deleteRating(prisma: PrismaClient, ratingId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const rating = await tx.rating.findUnique({
      where: { id: ratingId },
      select: { washroomId: true },
    });
    if (!rating) {
      return false;
    }

    const { count } = await tx.rating.deleteMany({ where: { id: ratingId } });
    await refreshWashroomRank(tx, rating.washroomId);
    return count > 0;
  });
}

/** Deletes a user, their ratings, and refreshes every rank they voted on. */
export async function deleteUser(prisma: PrismaClient, userId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // Holding the user row blocks new votes from them, so none can be cascaded
    // away without its washroom being in the list below.
    const locked = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return false;
    }

    const rated = await tx.rating.findMany({
      where: { userId },
      select: { washroomId: true },
      // One order for everyone, so two deletions can't deadlock on washrooms.
      orderBy: { washroomId: "asc" },
    });
    await tx.user.delete({ where: { id: userId } });
    for (const { washroomId } of rated) {
      await refreshWashroomRank(tx, washroomId);
    }
    return true;
  });
}
