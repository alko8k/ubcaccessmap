import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { requestMagicLinkSchema, verifyMagicLinkSchema } from "@ubc-access-map/shared";
import { adminEmails, type Env } from "../env.js";
import type { EmailAdapter } from "../email/adapter.js";
import { randomInt } from "node:crypto";
import type { MagicLinkToken } from "@prisma/client";
import { displayNameFromEmail, emailDomain, hashSecret, randomToken, secretsEqual } from "../auth/crypto.js";
import { badRequest, unauthorized } from "../errors.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { sessionTokenFrom } from "../middleware/session.js";

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Wrong codes allowed per emailed code before it stops working. */
const MAX_CODE_ATTEMPTS = 5;

/** A 6-digit code, hashed together with the email so it only works for that address. */
function codeHash(email: string, code: string, secret: string) {
  return hashSecret(`code:${email}:${code}`, secret);
}

export function authRouter(options: {
  prisma: PrismaClient;
  email: EmailAdapter;
  env: Env;
}) {
  const router = Router();
  const emailLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
  const ipLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });
  // Guessing codes is bounded per code (MAX_CODE_ATTEMPTS) and per address.
  const verifyLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });

  router.post("/api/auth/request-link", async (request, response, next) => {
    try {
      const parsed = requestMagicLinkSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest("Enter a valid UBC email address.", parsed.error.flatten());
      }

      const email = parsed.data.email;
      ipLimiter(request.ip ?? "unknown");
      emailLimiter(email);

      const token = randomToken();
      const tokenHash = hashSecret(token, options.env.SESSION_SECRET);
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

      await options.prisma.magicLinkToken.create({
        data: {
          email,
          tokenHash,
          codeHash: codeHash(email, code, options.env.SESSION_SECRET),
          expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS),
        },
      });

      const verifyUrl = `${options.env.WEB_ORIGIN}/auth/verify?token=${encodeURIComponent(token)}`;
      await options.email.sendMagicLink({ to: email, verifyUrl, code });

      response.status(200).json({
        ok: true,
        message: "If that inbox exists, a sign-in link is on its way.",
      });
    } catch (error) {
      next(error);
    }
  });

  /** The newest unused, unexpired sign-in for an address, for code sign-in. */
  async function latestPendingSignIn(email: string) {
    return options.prisma.magicLinkToken.findFirst({
      where: { email, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Checks a code against the newest pending sign-in, counting wrong guesses. */
  async function signInByCode(email: string, code: string): Promise<MagicLinkToken> {
    verifyLimiter(email);
    const record = await latestPendingSignIn(email);
    if (!record?.codeHash) {
      throw unauthorized("That code has expired. Request a new one.");
    }
    if (secretsEqual(record.codeHash, codeHash(email, code, options.env.SESSION_SECRET))) {
      return record;
    }

    const attempts = record.codeAttempts + 1;
    await options.prisma.magicLinkToken.update({
      where: { id: record.id },
      data: {
        codeAttempts: attempts,
        // Too many wrong guesses: this code (and its link) stop working.
        ...(attempts >= MAX_CODE_ATTEMPTS ? { usedAt: new Date() } : {}),
      },
    });
    throw unauthorized(
      attempts >= MAX_CODE_ATTEMPTS
        ? "Too many wrong codes. Request a new one."
        : "That code doesn’t match. Check the email and try again.",
    );
  }

  async function signInByToken(token: string): Promise<MagicLinkToken> {
    const tokenHash = hashSecret(token, options.env.SESSION_SECRET);
    const record = await options.prisma.magicLinkToken.findUnique({
      where: { tokenHash },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw unauthorized("That sign-in link has expired. Request a new one.");
    }
    return record;
  }

  router.post("/api/auth/verify", async (request, response, next) => {
    try {
      const parsed = verifyMagicLinkSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest("That sign-in link or code is invalid.");
      }

      const body = parsed.data;
      const record =
        "token" in body
          ? await signInByToken(body.token)
          : await signInByCode(body.email, body.code);

      const admins = adminEmails(options.env);
      const user = await options.prisma.user.upsert({
        where: { email: record.email },
        update: {
          lastLoginAt: new Date(),
          role: admins.has(record.email) ? "ADMIN" : undefined,
        },
        create: {
          email: record.email,
          emailDomain: emailDomain(record.email),
          displayName: displayNameFromEmail(record.email),
          role: admins.has(record.email) ? "ADMIN" : "USER",
          lastLoginAt: new Date(),
        },
      });

      await options.prisma.magicLinkToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      const sessionToken = randomToken();
      await options.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashSecret(sessionToken, options.env.SESSION_SECRET),
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        },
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
        // The app keeps this in the Keychain and sends it as a Bearer token.
        // Browsers never get it in the body; they use the httpOnly cookie.
        ...(body.client === "ios" ? { sessionToken } : {}),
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
      const token = sessionTokenFrom(request);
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
        code: options.email.getLatestCode?.(email) ?? null,
      });
    });
  }

  return router;
}
