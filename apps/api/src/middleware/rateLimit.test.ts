import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../env.js";
import { createRateLimiter } from "./rateLimit.js";

const secret = "test-session-secret";
const env = loadEnv({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  SESSION_SECRET: secret,
});

describe("createRateLimiter", () => {
  function limiterReturning(count: number) {
    const $queryRaw = vi.fn().mockResolvedValue([{ count }]);
    const consume = createRateLimiter({
      prisma: { $queryRaw } as never,
      secret,
      name: "test",
      windowMs: 1000,
      max: 5,
      message: "Slow down.",
    });
    return { consume, $queryRaw };
  }

  it("allows the last request inside the limit and refuses the next with a 429", async () => {
    await expect(limiterReturning(5).consume("a")).resolves.toBeUndefined();
    await expect(limiterReturning(6).consume("a")).rejects.toMatchObject({
      status: 429,
      message: "Slow down.",
    });
  });

  it("never sends the raw key to the database", async () => {
    const { consume, $queryRaw } = limiterReturning(1);
    await consume("someone@student.ubc.ca");
    expect(JSON.stringify($queryRaw.mock.calls)).not.toContain("someone");
  });

  it("refuses sign-in and sends no email when the limiter query fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const email = { sendMagicLink: vi.fn() };
    const create = vi.fn();
    const app = createApp({
      prisma: {
        $queryRaw: vi.fn().mockRejectedValue(new Error("database down")),
        magicLinkToken: { create },
      } as never,
      email,
      env,
    });

    const response = await request(app)
      .post("/api/auth/request-link")
      .send({ email: "someone@student.ubc.ca" });

    expect(response.status).toBe(500);
    expect(create).not.toHaveBeenCalled();
    expect(email.sendMagicLink).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

/*
 * The atomicity guarantee only exists in Postgres, so these need a real,
 * migrated, disposable database:
 *   TEST_DATABASE_URL=postgresql://... npm test --workspace=api
 */
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("rate limiter against Postgres", () => {
  // Two clients and two apps stand in for two serverless instances.
  const clients = databaseUrl
    ? [0, 1].map(() => new PrismaClient({ datasourceUrl: databaseUrl }))
    : [];

  beforeEach(async () => {
    await clients[0]!.rateLimitBucket.deleteMany();
  });

  afterAll(async () => {
    await clients[0]!.rateLimitBucket.deleteMany();
    await clients[0]!.magicLinkToken.deleteMany({ where: { email: { startsWith: "limit-test" } } });
    await Promise.all(clients.map((client) => client.$disconnect()));
  });

  function statusCounts(responses: Array<{ status: number }>) {
    const counts: Record<number, number> = {};
    for (const { status } of responses) {
      counts[status] = (counts[status] ?? 0) + 1;
    }
    return counts;
  }

  function sendInParallel(total: number, emailFor: (index: number) => string) {
    const apps = clients.map((prisma) =>
      createApp({ prisma, email: { sendMagicLink: async () => undefined }, env }),
    );
    return Promise.all(
      Array.from({ length: total }, (_, index) =>
        request(apps[index % 2]!)
          .post("/api/auth/request-link")
          .send({ email: emailFor(index) }),
      ),
    );
  }

  it("lets exactly 5 parallel requests per email through across two instances", async () => {
    const responses = await sendInParallel(20, () => "limit-test@student.ubc.ca");
    expect(statusCounts(responses)).toEqual({ 200: 5, 429: 15 });
  });

  it("lets exactly 20 parallel requests per IP through across two instances", async () => {
    const responses = await sendInParallel(40, (i) => `limit-test-${i}@student.ubc.ca`);
    expect(statusCounts(responses)).toEqual({ 200: 20, 429: 20 });
  });

  it("starts a new window once the old one has passed", async () => {
    const consume = createRateLimiter({
      prisma: clients[0]!,
      secret,
      name: "test",
      windowMs: 60_000,
      max: 1,
    });

    await consume("a");
    await expect(consume("a")).rejects.toMatchObject({ status: 429 });
    await consume("b");

    await clients[0]!.rateLimitBucket.updateMany({ data: { resetAt: new Date(Date.now() - 1) } });
    await consume("a");
    await expect(consume("a")).rejects.toMatchObject({ status: 429 });
  });
});
