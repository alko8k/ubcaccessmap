import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { editWashroomSchema, submittedFactsSchema, type Submission } from "@ubc-access-map/shared";
import { badRequest } from "../errors.js";
import { editWashroom } from "../lib/editWashroom.js";
import { routeId } from "../lib/routeId.js";
import { approveSubmission, rejectSubmission } from "../lib/reviewSubmission.js";
import { requireAdmin } from "../middleware/session.js";

export function moderationRouter(prisma: PrismaClient) {
  const router = Router();

  router.patch("/api/admin/washrooms/:id", requireAdmin, async (request, response, next) => {
    try {
      const parsed = editWashroomSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          parsed.error.issues[0]?.message ?? "Invalid correction.",
          parsed.error.flatten(),
        );
      }

      const id = routeId(request.params.id) ?? "";
      const changed = await editWashroom(prisma, id, request.user!.id, parsed.data);
      response.status(200).json({ id, changed });
    } catch (error) {
      next(error);
    }
  });

  router.get("/api/admin/submissions", requireAdmin, async (_request, response, next) => {
    try {
      const submissions = await prisma.washroomSubmission.findMany({
        // Enum order, so pending ones come first.
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        include: {
          building: {
            select: { name: true, washrooms: { select: { id: true, name: true, floor: true } } },
          },
        },
      });

      response.status(200).json({
        submissions: submissions.map(
          (submission): Submission => ({
            id: submission.id,
            buildingName: submission.building.name,
            existingWashrooms: submission.building.washrooms,
            name: submission.name,
            floor: submission.floor,
            directions: submission.directions,
            genderType: submission.genderType,
            hours: submission.hours,
            facts: submittedFactsSchema.parse(submission.facts),
            status: submission.status,
            washroomId: submission.washroomId,
            createdAt: submission.createdAt.toISOString(),
          }),
        ),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/api/admin/submissions/:id/approve", requireAdmin, async (request, response, next) => {
    try {
      const id = routeId(request.params.id) ?? "";
      const washroomId = await approveSubmission(prisma, id, request.user!.id);
      response.status(200).json({ id, status: "approved", washroomId });
    } catch (error) {
      next(error);
    }
  });

  router.post("/api/admin/submissions/:id/reject", requireAdmin, async (request, response, next) => {
    try {
      const id = routeId(request.params.id) ?? "";
      await rejectSubmission(prisma, id, request.user!.id);
      response.status(200).json({ id, status: "rejected" });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
