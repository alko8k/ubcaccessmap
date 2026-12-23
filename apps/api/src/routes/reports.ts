import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { createReportSchema, updateReportSchema } from "@ubc-access-map/shared";
import type { EmailAdapter } from "../email/adapter.js";
import type { Env } from "../env.js";
import { badRequest, notFound } from "../errors.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { notifyAdmins } from "../lib/notifyAdmins.js";
import { requireAdmin, requireUser } from "../middleware/session.js";
import { routeId } from "../lib/routeId.js";

export function reportRouter(prisma: PrismaClient, env: Env, email: EmailAdapter) {
  const router = Router();
  const reportLimiter = createRateLimiter({
    prisma,
    secret: env.SESSION_SECRET,
    name: "report-user",
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: "You can send up to 10 reports an hour. Try again later.",
  });

  router.post("/api/washrooms/:id/reports", requireUser, async (request, response, next) => {
    try {
      const parsed = createReportSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest("Please describe what should be corrected.", parsed.error.flatten());
      }

      const washroom = await prisma.washroom.findUnique({
        where: { id: routeId(request.params.id) ?? "" },
        include: { building: { select: { name: true } } },
      });
      if (!washroom) {
        throw notFound("That washroom is not in the directory yet.");
      }

      await reportLimiter(request.user!.id);
      const report = await prisma.report.create({
        data: {
          washroomId: washroom.id,
          userId: request.user!.id,
          type: parsed.data.type,
          message: parsed.data.message,
        },
      });

      await notifyAdmins(email, env, {
        subject: `New report: ${washroom.building.name}`,
        text: [
          `${washroom.building.name}, ${washroom.name}`,
          `Type: ${parsed.data.type.replace("_", " ")}`,
          "",
          parsed.data.message,
          "",
          `Review it: ${env.WEB_ORIGIN}/moderate`,
        ].join("\n"),
      });

      response.status(201).json({ id: report.id, status: report.status });
    } catch (error) {
      next(error);
    }
  });

  router.get("/api/admin/reports", requireAdmin, async (_request, response, next) => {
    try {
      const reports = await prisma.report.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          washroom: {
            include: { building: true },
          },
        },
      });

      response.status(200).json({
        reports: reports.map((report) => ({
          id: report.id,
          washroomId: report.washroomId,
          washroomName: report.washroom.name,
          buildingName: report.washroom.building.name,
          type: report.type,
          message: report.message,
          status: report.status,
          createdAt: report.createdAt.toISOString(),
          reviewerNote: report.reviewerNote,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/api/admin/reports/:id", requireAdmin, async (request, response, next) => {
    try {
      const parsed = updateReportSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest("Invalid moderation update.", parsed.error.flatten());
      }

      const id = routeId(request.params.id) ?? "";
      // updateMany reports a missing row as a count of 0 instead of throwing.
      const { count } = await prisma.report.updateMany({
        where: { id },
        data: {
          status: parsed.data.status,
          reviewerNote: parsed.data.reviewerNote,
          reviewedAt: new Date(),
        },
      });

      if (count === 0) {
        throw notFound("That report no longer exists.");
      }

      response.status(200).json({ id, status: parsed.data.status });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
