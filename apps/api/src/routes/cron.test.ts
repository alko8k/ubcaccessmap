import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../env.js";

const secret = "test-cron-secret-value";

function setup(cronSecret?: string) {
  const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
  const app = createApp({
    prisma: {
      magicLinkToken: { deleteMany },
      session: { deleteMany },
      rateLimitBucket: { deleteMany },
    } as never,
    email: { sendMagicLink: vi.fn() },
    env: loadEnv({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      SESSION_SECRET: "test-session-secret",
      CRON_SECRET: cronSecret,
    }),
  });
  return { app, deleteMany };
}

describe("GET /api/cron/cleanup", () => {
  it.each([
    ["no header", secret, undefined],
    ["the wrong secret", secret, "Bearer test-cron-secret-wrong"],
    ["the secret without Bearer", secret, secret],
    ["CRON_SECRET unset", undefined, "Bearer undefined"],
    ["CRON_SECRET empty", "", "Bearer "],
  ])("refuses with %s and deletes nothing", async (_case, cronSecret, header) => {
    const { app, deleteMany } = setup(cronSecret);
    const call = request(app).get("/api/cron/cleanup");
    const response = await (header === undefined ? call : call.set("Authorization", header));

    expect(response.status).toBe(401);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it("reports what it deleted when authorised", async () => {
    const { app } = setup(secret);
    const response = await request(app)
      .get("/api/cron/cleanup")
      .set("Authorization", `Bearer ${secret}`);

    expect(response.status).toBe(200);
    expect(response.body.deleted).toEqual({ tokens: 1, sessions: 1, rateLimits: 1 });
  });
});
