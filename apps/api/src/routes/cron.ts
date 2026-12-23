import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { secretsEqual } from "../auth/crypto.js";
import type { Env } from "../env.js";
import { unauthorized } from "../errors.js";

const TOKEN_GRACE_MS = 24 * 60 * 60 * 1000;

/*
 * Called daily by the cron job in vercel.json. Vercel sends a GET with
 * CRON_SECRET as a bearer token, and may occasionally skip or repeat a run;
 * deleting whatever has expired is safe either way.
 */
export function cronRouter(prisma: PrismaClient, env: Env) {
  const router = Router();

  router.get("/api/cron/cleanup", async (request, response, next) => {
    try {
      // With no secret configured nobody is allowed in.
      const header = request.get("authorization") ?? "";
      if (!env.CRON_SECRET || !secretsEqual(header, `Bearer ${env.CRON_SECRET}`)) {
        throw unauthorized("Not authorised.");
      }

      const now = new Date();
      // Expired links stay for a day, to help look into sign-in problems.
      const tokens = await prisma.magicLinkToken.deleteMany({
        where: { expiresAt: { lt: new Date(now.getTime() - TOKEN_GRACE_MS) } },
      });
      const sessions = await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
      const rateLimits = await prisma.rateLimitBucket.deleteMany({
        where: { resetAt: { lt: now } },
      });

      const deleted = {
        tokens: tokens.count,
        sessions: sessions.count,
        rateLimits: rateLimits.count,
      };
      console.log("[cron] Deleted expired rows", deleted);
      response.status(200).json({ ok: true, deleted });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
