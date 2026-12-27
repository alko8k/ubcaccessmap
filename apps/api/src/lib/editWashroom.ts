import type { Prisma, PrismaClient } from "@prisma/client";
import type { FactUpdateInput, editWashroomSchema } from "@ubc-access-map/shared";
import type { z } from "zod";
import { badRequest, notFound } from "../errors.js";

type Changes = Record<string, { from: Prisma.InputJsonValue | null; to: Prisma.InputJsonValue | null }>;

/** The stored form of one fact, from an update that covers several. */
export function factRow(facts: FactUpdateInput, value: "yes" | "no" | "unknown") {
  const date = new Date(`${facts.date}T00:00:00.000Z`);
  return {
    value,
    source: facts.source,
    // Confidence is about the value, and an unknown fact doesn't have one.
    confidence: value === "unknown" ? ("low" as const) : facts.confidence,
    lastVerifiedAt: facts.basis === "verified" ? date : null,
    reportedAt: facts.basis === "reported" ? date : null,
  };
}

/**
 * Applies an admin's correction, records it, and closes the report it answers,
 * all or nothing. Returns the names of the fields and facts that changed.
 */
export async function editWashroom(
  prisma: PrismaClient,
  washroomId: string,
  editorId: string,
  { facts, reportId, ...fields }: z.output<typeof editWashroomSchema>,
): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    // Edits to one washroom take turns, so each records the true old values.
    await tx.$queryRaw`SELECT 1 FROM "Washroom" WHERE "id" = ${washroomId} FOR NO KEY UPDATE`;
    const washroom = await tx.washroom.findUnique({
      where: { id: washroomId },
      include: { attributes: true, building: { select: { stepFreeAccess: true } } },
    });
    if (!washroom) {
      throw notFound("That washroom is not in the directory yet.");
    }

    if (reportId !== undefined) {
      const report = await tx.report.findUnique({ where: { id: reportId } });
      if (report?.washroomId !== washroomId) {
        throw badRequest("That report is about a different washroom.");
      }
      await tx.report.updateMany({
        where: { id: reportId, status: "open" },
        data: { status: "reviewed", reviewedAt: new Date() },
      });
    }

    const changes: Changes = {};
    for (const key of ["name", "floor", "directions", "hours"] as const) {
      const to = fields[key];
      if (to !== undefined && to !== washroom[key]) {
        changes[key] = { from: washroom[key], to };
      }
    }
    if (Object.keys(changes).length > 0) {
      await tx.washroom.update({ where: { id: washroomId }, data: fields });
    }

    for (const [key, value] of Object.entries(facts?.values ?? {})) {
      const to = factRow(facts!, value);
      const existing = washroom.attributes.find((attribute) => attribute.key === key);
      const from = existing && {
        value: existing.value,
        source: existing.source,
        confidence: existing.confidence,
        lastVerifiedAt: existing.lastVerifiedAt,
        reportedAt: existing.reportedAt,
      };
      const aboutBuilding = key === "stepFreeBuildingAccess";
      if (
        JSON.stringify(from) === JSON.stringify(to) &&
        (!aboutBuilding || washroom.building.stepFreeAccess === value)
      ) {
        continue;
      }
      if (aboutBuilding) {
        // The step-free filter reads the building, and every washroom in it
        // shares the fact. Updating the building first makes edits take turns.
        await tx.building.update({
          where: { id: washroom.buildingId },
          data: { stepFreeAccess: value },
        });
        await tx.washroomAttribute.updateMany({
          where: { key, washroom: { buildingId: washroom.buildingId } },
          data: to,
        });
      }
      await tx.washroomAttribute.upsert({
        where: { washroomId_key: { washroomId, key } },
        update: to,
        create: { washroomId, key, ...to },
      });
      changes[key] = { from: toJson(from ?? null), to: toJson(to) };
    }

    if (Object.keys(changes).length > 0) {
      await tx.washroomEdit.create({ data: { washroomId, editorId, reportId, changes } });
    }
    return Object.keys(changes);
  });
}

/** Dates become ISO strings, which is how they are kept in the edit history. */
function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
