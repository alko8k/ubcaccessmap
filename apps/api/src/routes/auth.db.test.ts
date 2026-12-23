import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { hashSecret, randomToken } from "../auth/crypto.js";
import { createMemoryEmailAdapter } from "../email/memory.js";
import type { Env } from "../env.js";

/*
 * Races only show up against a real database, so these run when
 * TEST_DATABASE_URL points at a migrated Postgres and are skipped otherwise.
 * It is separate from DATABASE_URL so a plain `npm test` can never write to
 * whichever database the app is configured with.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;

const env: Env = {
  NODE_ENV: "test",
  PORT: 4000,
  DATABASE_URL: databaseUrl ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  API_ORIGIN: "http://localhost:4000",
  SESSION_SECRET: "test-session-secret",
  ADMIN_EMAILS: "",
  SMTP_HOST: "smtp.gmail.com",
  SMTP_PORT: 465,
  COOKIE_SECURE: false,
};

const EMAIL = "auth-db-test@student.ubc.ca";

describe.skipIf(!databaseUrl)("sign-in against a real database", () => {
  let prisma: PrismaClient;

  async function cleanUp() {
    await prisma.magicLinkToken.deleteMany({ where: { email: EMAIL } });
    await prisma.user.deleteMany({ where: { email: EMAIL } });
  }

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    await cleanUp();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanUp();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function app(client: PrismaClient = prisma, overrides: Partial<Env> = {}) {
    return createApp({
      prisma: client,
      email: createMemoryEmailAdapter(),
      env: { ...env, ...overrides },
    });
  }

  async function issueToken(expiresInMs = 60_000) {
    const token = randomToken();
    await prisma.magicLinkToken.create({
      data: {
        email: EMAIL,
        tokenHash: hashSecret(token, env.SESSION_SECRET),
        expiresAt: new Date(Date.now() + expiresInMs),
      },
    });
    return token;
  }

  const sessionCount = () => prisma.session.count({ where: { user: { email: EMAIL } } });

  it("gives parallel requests with one link exactly one session", async () => {
    const server = app();
    for (let round = 0; round < 5; round += 1) {
      const token = await issueToken();
      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          request(server).post("/api/auth/verify").send({ token }),
        ),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([200, ...Array<number>(9).fill(401)]);
      expect(await sessionCount()).toBe(round + 1);
    }
  });

  it("refuses an expired link", async () => {
    const token = await issueToken(-1000);
    const response = await request(app()).post("/api/auth/verify").send({ token });
    expect(response.status).toBe(401);
    expect(await sessionCount()).toBe(0);
  });

  it("keeps the link usable when creating the session fails", async () => {
    const token = await issueToken();
    const failing = prisma.$extends({
      query: {
        session: {
          create: () => Promise.reject(new Error("session write failed")),
        },
      },
    }) as unknown as PrismaClient;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const failed = await request(app(failing)).post("/api/auth/verify").send({ token });
    expect(failed.status).toBe(500);

    const retried = await request(app()).post("/api/auth/verify").send({ token });
    expect(retried.status).toBe(200);
    expect(await sessionCount()).toBe(1);
  });

  describe("admin access follows ADMIN_EMAILS", () => {
    const listed = { ADMIN_EMAILS: ` other@ubc.ca, ${EMAIL.toUpperCase()} ` };

    async function signIn(overrides: Partial<Env>) {
      const token = await issueToken();
      const response = await request(app(prisma, overrides))
        .post("/api/auth/verify")
        .send({ token });
      expect(response.status).toBe(200);
      const cookie = response.headers["set-cookie"]![0]!.split(";")[0]!;
      return { cookie, role: response.body.user.role as string };
    }

    const storedRole = async () =>
      (await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } })).role;

    it("takes admin away from a live session as soon as the email is removed", async () => {
      const { cookie, role } = await signIn(listed);
      expect(role).toBe("ADMIN");

      const asAdmin = await request(app(prisma, listed))
        .get("/api/admin/reports")
        .set("Cookie", cookie);
      expect(asAdmin.status).toBe(200);

      const removed = app(prisma, { ADMIN_EMAILS: "other@ubc.ca" });
      const refused = await request(removed).get("/api/admin/reports").set("Cookie", cookie);
      expect(refused.status).toBe(403);

      // Still signed in, just as an ordinary user.
      const me = await request(removed).get("/api/auth/me").set("Cookie", cookie);
      expect(me.body.user.role).toBe("USER");
    });

    it("clears the stored role at the next sign-in, and an empty list has no admins", async () => {
      await signIn(listed);
      expect(await storedRole()).toBe("ADMIN");

      const { cookie, role } = await signIn({ ADMIN_EMAILS: "" });
      expect(role).toBe("USER");
      expect(await storedRole()).toBe("USER");
      const refused = await request(app()).get("/api/admin/reports").set("Cookie", cookie);
      expect(refused.status).toBe(403);
    });
  });
});
