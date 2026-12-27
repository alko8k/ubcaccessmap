import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { requestMagicLinkSchema, verifyMagicLinkSchema } from "@ubc-access-map/shared";
import type { Env } from "../env.js";
import type { EmailAdapter } from "../email/adapter.js";
import { displayNameFromEmail, emailDomain, hashSecret, randomToken } from "../auth/crypto.js";
import { createRoleResolver } from "../auth/role.js";
import { badRequest, unauthorized } from "../errors.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function authRouter(options: {
  prisma: PrismaClient;
  email: EmailAdapter;
  env: Env;
}) {
  const router = Router();
  const roleFor = createRoleResolver(options.env);
  const limiterDefaults = {
    prisma: options.prisma,
    secret: options.env.SESSION_SECRET,
    windowMs: 15 * 60 * 1000,
  };
  const emailLimiter = createRateLimiter({ ...limiterDefaults, name: "link-email", max: 5 });
  const ipLimiter = createRateLimiter({ ...limiterDefaults, name: "link-ip", max: 20 });
  // Resend's free plan sends 100 emails a day for the whole site, so one
  // connection can't use them all. Loose, because campus Wi-Fi may be shared.
  const dailyIpLimiter = createRateLimiter({
    ...limiterDefaults,
    name: "link-ip-day",
    windowMs: 24 * 60 * 60 * 1000,
    max: 40,
    message: "Too many sign-in links were requested from this network today. Try again tomorrow.",
  });

  router.post("/api/auth/request-link", async (request, response, next) => {
    try {
      const parsed = requestMagicLinkSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest("Enter a valid UBC email address.", parsed.error.flatten());
      }

      const email = parsed.data.email;
      const ip = request.ip ?? "unknown";
      await ipLimiter(ip);
      await emailLimiter(email);
      await dailyIpLimiter(ip);

      const token = randomToken();
      const tokenHash = hashSecret(token, options.env.SESSION_SECRET);

      await options.prisma.magicLinkToken.create({
        data: {
          email,
          tokenHash,
          expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS),
        },
      });

      const verifyUrl = `${options.env.WEB_ORIGIN}/auth/verify?token=${encodeURIComponent(token)}`;
      await options.email.sendMagicLink({ to: email, verifyUrl });

      response.status(200).json({
        ok: true,
        message: "If that inbox exists, a sign-in link is on its way.",
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/api/auth/verify", async (request, response, next) => {
    try {
      const parsed = verifyMagicLinkSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest("That sign-in link is invalid.");
      }

      const tokenHash = hashSecret(parsed.data.token, options.env.SESSION_SECRET);
      const sessionToken = randomToken();

      // One transaction, so a failure after the link is used up rolls that
      // back and the person can try the same link again.
      const user = await options.prisma.$transaction(async (tx) => {
        // Check and consume in one write: of several parallel requests with
        // the same link, only one can match usedAt: null.
        const now = new Date();
        const { count } = await tx.magicLinkToken.updateMany({
          where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (count !== 1) {
          throw unauthorized("That sign-in link has expired. Request a new one.");
        }

        const { email } = await tx.magicLinkToken.findUniqueOrThrow({ where: { tokenHash } });
        const signedIn = await tx.user.upsert({
          where: { email },
          update: {
            lastLoginAt: now,
            role: roleFor(email),
          },
          create: {
            email,
            emailDomain: emailDomain(email),
            displayName: displayNameFromEmail(email),
            role: roleFor(email),
            lastLoginAt: now,
          },
        });

        await tx.session.create({
          data: {
            userId: signedIn.id,
            tokenHash: hashSecret(sessionToken, options.env.SESSION_SECRET),
            expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
          },
        });
        return signedIn;
      });

      response.cookie("uam_session", sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: options.env.COOKIE_SECURE ?? options.env.NODE_ENV === "production",
        path: "/",
        maxAge: SESSION_TTL_MS,
      });

      response.status(200).json({
        user: {
          id: user.id,
          displayName: user.displayName,
          role: user.role,
          emailDomain: user.emailDomain,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/api/auth/me", (request, response) => {
    if (!request.user) {
      response.status(200).json({ user: null });
      return;
    }

    response.status(200).json({
      user: {
        id: request.user.id,
        displayName: request.user.displayName,
        role: request.user.role,
        emailDomain: request.user.emailDomain,
      },
    });
  });

  router.post("/api/auth/logout", async (request, response, next) => {
    try {
      const token = request.cookies?.uam_session as string | undefined;
      if (token) {
        await options.prisma.session.deleteMany({
          where: { tokenHash: hashSecret(token, options.env.SESSION_SECRET) },
        });
      }

      response.clearCookie("uam_session", { path: "/" });
      response.status(200).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  if (options.env.NODE_ENV !== "production") {
    router.get("/api/dev/magic-link", (request, response) => {
      const email = String(request.query.email ?? "").toLowerCase();
      response.status(200).json({
        url: options.email.getLatestMagicLink?.(email) ?? null,
      });
    });
  }

  return router;
}
