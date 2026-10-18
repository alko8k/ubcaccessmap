import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { Env } from "../env.js";
import { hashSecret } from "../auth/crypto.js";
import { forbidden, unauthorized } from "../errors.js";

/**
 * The session token from the website's cookie, or from the iOS app's
 * `Authorization: Bearer` header. Both are the same kind of session.
 */
export function sessionTokenFrom(request: Request): string | undefined {
  const cookie = request.cookies?.uam_session as string | undefined;
  if (cookie) {
    return cookie;
  }
  const header = request.get("authorization");
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1];
}

export function sessionMiddleware(prisma: PrismaClient, env: Env) {
  return async (request: Request, _response: Response, next: NextFunction) => {
    try {
      const token = sessionTokenFrom(request);
      if (!token) {
        next();
        return;
      }

      const session = await prisma.session.findUnique({
        where: { tokenHash: hashSecret(token, env.SESSION_SECRET) },
        include: { user: true },
      });

      if (!session || session.expiresAt.getTime() < Date.now()) {
        next();
        return;
      }

      request.user = {
        id: session.user.id,
        displayName: session.user.displayName,
        role: session.user.role,
        emailDomain: session.user.emailDomain,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireUser(request: Request, _response: Response, next: NextFunction) {
  if (!request.user) {
    next(unauthorized());
    return;
  }

  next();
}

export function requireAdmin(request: Request, _response: Response, next: NextFunction) {
  if (!request.user) {
    next(unauthorized());
    return;
  }

  if (request.user.role !== "ADMIN") {
    next(forbidden());
    return;
  }

  next();
}
