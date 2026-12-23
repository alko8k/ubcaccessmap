import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { createSubmissionSchema } from "@ubc-access-map/shared";
import type { EmailAdapter } from "../email/adapter.js";
import type { Env } from "../env.js";
import { badRequest, notFound } from "../errors.js";
import { notifyAdmins } from "../lib/notifyAdmins.js";
import { routeId } from "../lib/routeId.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { requireUser } from "../middleware/session.js";

export function submissionRouter(prisma: PrismaClient, env: Env, email: EmailAdapter) {
  const router = Router();
  const submissionLimiter = createRateLimiter({
    prisma,
    secret: env.SESSION_SECRET,
    name: "submission-user",
    windowMs: 24 * 60 * 60 * 1000,
    max: 10,
    message: "You can add up to 10 washrooms a day. Try again tomorrow.",
  });

  router.post("/api/buildings/:id/submissions", requireUser, async (request, response, next) => {
    try {
      const parsed = createSubmissionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          "Check the washroom’s name, floor, type and directions.",
          parsed.error.flatten(),
        );
      }

      const building = await prisma.building.findUnique({
        where: { id: routeId(request.params.id) ?? "" },
        select: { id: true, name: true },
      });
      if (!building) {
        throw notFound("That building is not on the map.");
      }

      await submissionLimiter(request.user!.id);
      const submission = await prisma.washroomSubmission.create({
        data: { ...parsed.data, buildingId: building.id, submitterId: request.user!.id },
      });

      await notifyAdmins(email, env, {
        subject: `New washroom to review: ${building.name}`,
        text: [
          `${building.name}, floor ${parsed.data.floor}: ${parsed.data.name}`,
          "",
          parsed.data.directions,
          "",
          `Review it: ${env.WEB_ORIGIN}/moderate`,
        ].join("\n"),
      });

      response.status(201).json({ id: submission.id, status: submission.status });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
