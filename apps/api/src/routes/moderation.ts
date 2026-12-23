import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { editWashroomSchema } from "@ubc-access-map/shared";
import { badRequest } from "../errors.js";
import { editWashroom } from "../lib/editWashroom.js";
import { routeId } from "../lib/routeId.js";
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

  return router;
}
