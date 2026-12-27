import type { Prisma, PrismaClient, WashroomSubmission } from "@prisma/client";
import { ACCESSIBILITY_KEYS, submittedFactsSchema } from "@ubc-access-map/shared";
import { conflict, notFound } from "../errors.js";

/**
 * Settles a pending submission. Returns null if this call settled it, or the
 * submission if an earlier one did.
 *
 * The status is checked and changed in one UPDATE. A second approval waits for
 * the first to commit, then matches no row, so only one can create a washroom.
 */
async function settle(
  tx: Prisma.TransactionClient,
  id: string,
  reviewerId: string,
  status: "approved" | "rejected",
): Promise<WashroomSubmission | null> {
  const { count } = await tx.washroomSubmission.updateMany({
    where: { id, status: "pending" },
    data: { status, reviewerId, reviewedAt: new Date() },
  });
  if (count === 1) {
    return null;
  }

  const settled = await tx.washroomSubmission.findUnique({ where: { id } });
  if (!settled) {
    throw notFound("That submission no longer exists.");
  }
  if (settled.status !== status) {
    throw conflict(`That submission was already ${settled.status}.`);
  }
  return settled;
}

/**
 * Publishes a submission and returns its washroom's id. Approving it again
 * returns the same washroom. Null means that washroom has since been deleted.
 */
export async function approveSubmission(
  prisma: PrismaClient,
  id: string,
  reviewerId: string,
): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    const earlier = await settle(tx, id, reviewerId, "approved");
    if (earlier) {
      return earlier.washroomId;
    }

    const submission = await tx.washroomSubmission.findUniqueOrThrow({ where: { id } });
    const facts = submittedFactsSchema.parse(submission.facts);
    const month = submission.createdAt.toLocaleDateString("en-CA", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

    // An admin approving a report hasn't checked it on site, so no fact here
    // gets a verification date.
    const washroom = await tx.washroom.create({
      data: {
        buildingId: submission.buildingId,
        name: submission.name,
        floor: submission.floor,
        directions: submission.directions,
        genderType: submission.genderType,
        hours: submission.hours,
        attributes: {
          create: ACCESSIBILITY_KEYS.map((key) => ({
            key,
            value: facts[key] ?? "unknown",
            source: `Community report, ${month} — not yet verified on site`,
            confidence: facts[key] ? "medium" : "low",
            reportedAt: submission.createdAt,
          })),
        },
      },
    });
    if (facts.stepFreeBuildingAccess) {
      // Fills a gap only: a community report doesn't overrule a known value.
      await tx.building.updateMany({
        where: { id: submission.buildingId, stepFreeAccess: "unknown" },
        data: { stepFreeAccess: facts.stepFreeBuildingAccess },
      });
    }
    await tx.washroomSubmission.update({ where: { id }, data: { washroomId: washroom.id } });
    return washroom.id;
  });
}

export async function rejectSubmission(
  prisma: PrismaClient,
  id: string,
  reviewerId: string,
): Promise<void> {
  await prisma.$transaction((tx) => settle(tx, id, reviewerId, "rejected"));
}
