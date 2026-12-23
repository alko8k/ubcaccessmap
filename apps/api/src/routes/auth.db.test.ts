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

  function app(client: PrismaClient = prisma) {
    return createApp({ prisma: client, email: createMemoryEmailAdapter(), env });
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
});
