import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../env.js";

const env = loadEnv({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  SESSION_SECRET: "test-session-secret",
});

function setup(count: number) {
  const upsertRating = vi.fn();
  const createReport = vi.fn().mockResolvedValue({ id: "r1", status: "open" });
  const $queryRaw = vi.fn().mockResolvedValue([{ count }]);
  const app = createApp({
    prisma: {
      $queryRaw,
      session: {
        findUnique: vi.fn().mockResolvedValue({
          expiresAt: new Date(Date.now() + 60_000),
          user: { id: "u1", displayName: "Test", email: "test@ubc.ca", emailDomain: "ubc.ca" },
        }),
      },
      washroom: {
        findUnique: vi.fn().mockResolvedValue({ id: "w1", building: { name: "Test Hall" } }),
      },
      rating: { upsert: upsertRating },
      report: { create: createReport },
    } as never,
    email: { sendMagicLink: vi.fn() },
    env,
  });
  return { app, upsertRating, createReport, $queryRaw };
}

const rating = { cleanliness: 3, privacy: 3, availability: 3, overall: 3, tags: [] };
const report = { type: "other", message: "The door is locked." };

describe("per-user write limits", () => {
  it("refuses the 61st rating in an hour without saving it", async () => {
    const { app, upsertRating } = setup(61);
    const response = await request(app)
      .put("/api/washrooms/w1/rating")
      .set("Cookie", "uam_session=token")
      .send(rating);

    expect(response.status).toBe(429);
    expect(response.body.error).toMatch(/a lot of votes/);
    expect(upsertRating).not.toHaveBeenCalled();
  });

  it("allows the 10th report in an hour and refuses the 11th without saving it", async () => {
    const send = (app: ReturnType<typeof setup>["app"]) =>
      request(app)
        .post("/api/washrooms/w1/reports")
        .set("Cookie", "uam_session=token")
        .send(report);

    expect((await send(setup(10).app)).status).toBe(201);

    const { app, createReport } = setup(11);
    const response = await send(app);
    expect(response.status).toBe(429);
    expect(response.body.error).toMatch(/10 reports an hour/);
    expect(createReport).not.toHaveBeenCalled();
  });

  it("doesn't count a report that fails validation", async () => {
    const { app, $queryRaw } = setup(1);
    const response = await request(app)
      .post("/api/washrooms/w1/reports")
      .set("Cookie", "uam_session=token")
      .send({ type: "other", message: "" });

    expect(response.status).toBe(400);
    expect($queryRaw).not.toHaveBeenCalled();
  });
});
