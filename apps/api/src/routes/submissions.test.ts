import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { hashSecret } from "../auth/crypto.js";
import { loadEnv } from "../env.js";

const run = randomUUID();
const secret = "test-session-secret";
const env = loadEnv({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  SESSION_SECRET: secret,
  ADMIN_EMAILS: `admin@${run}`,
});

const valid = {
  name: `Quiet corner ${run}`,
  floor: "2",
  directions: "Up the main stairs, then left.",
  genderType: "all_gender",
  facts: { grabBars: "yes", automaticDoor: "no" },
};

/*
 * Needs a real, migrated, disposable database:
 *   TEST_DATABASE_URL=postgresql://... npm test --workspace=api
 */
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("washroom submissions", () => {
  const prisma = databaseUrl
    ? new PrismaClient({ datasourceUrl: databaseUrl })
    : (undefined as never);
  const sendNotification = vi.fn();
  const app = createApp({ prisma, email: { sendMagicLink: vi.fn(), sendNotification }, env });
  let buildingId: string;

  const as = (name: string) => ["Cookie", `uam_session=${name}-${run}`] as const;
  const submit = (body: object = valid, name = "student") =>
    request(app).post(`/api/buildings/${buildingId}/submissions`).set(...as(name)).send(body);
  const review = (id: string, decision: "approve" | "reject") =>
    request(app).post(`/api/admin/submissions/${id}/${decision}`).set(...as("admin"));

  /** Everything the public can see that mentions the submitted name. */
  async function publicMatches() {
    const map = await request(app).get("/api/map?west=-1&south=-1&east=1&north=1").expect(200);
    const search = await request(app).get(`/api/search?q=${encodeURIComponent(valid.name)}`);
    const building = map.body.buildings.find(({ id }: { id: string }) => id === buildingId);
    return {
      map: map.body.washrooms.filter(({ name }: { name: string }) => name === valid.name).length,
      search: search.body.washrooms.length,
      count: building.washroomCount,
    };
  }

  beforeEach(async () => {
    sendNotification.mockReset();
    for (const name of ["admin", "student"]) {
      await prisma.user.create({
        data: {
          email: `${name}@${run}`,
          emailDomain: run,
          displayName: name,
          sessions: {
            create: {
              tokenHash: hashSecret(`${name}-${run}`, secret),
              expiresAt: new Date(Date.now() + 60_000),
            },
          },
        },
      });
    }
    const building = await prisma.building.create({
      data: { sourceId: `test-${run}`, name: "Hall", centroidLat: 0, centroidLng: 0, footprint: {} },
    });
    buildingId = building.id;
  });

  afterEach(async () => {
    await prisma.building.deleteMany({ where: { sourceId: `test-${run}` } });
    await prisma.user.deleteMany({ where: { emailDomain: run } });
  });

  afterAll(() => prisma.$disconnect());

  it("keeps a submission off every public endpoint until an admin approves it", async () => {
    const { body: submission } = await submit().expect(201);
    expect(submission.status).toBe("pending");
    expect(await publicMatches()).toEqual({ map: 0, search: 0, count: 0 });
    await request(app).get(`/api/washrooms/${submission.id}`).expect(404);
    expect(sendNotification).toHaveBeenCalledTimes(1);

    const { body: approved } = await review(submission.id, "approve").expect(200);
    expect(await publicMatches()).toEqual({ map: 1, search: 1, count: 1 });

    const { body: detail } = await request(app).get(`/api/washrooms/${approved.washroomId}`);
    expect(detail).toMatchObject({
      name: valid.name,
      floor: "2",
      directions: valid.directions,
      genderType: "all_gender",
      hours: null,
      lastVerifiedAt: null,
    });
    const known = detail.attributes.filter(({ value }: { value: string }) => value !== "unknown");
    expect(known.map(({ key, value }: Record<string, string>) => [key, value])).toEqual([
      ["grabBars", "yes"],
      ["automaticDoor", "no"],
    ]);
    expect(detail.attributes).toHaveLength(8);
    for (const fact of detail.attributes) {
      expect(fact.lastVerifiedAt).toBeNull();
      expect(fact.reportedAt).not.toBeNull();
      expect(fact.source).toMatch(/^Community report, .* — not yet verified on site$/);
    }
  });

  it("creates one washroom however many times it is approved at once", async () => {
    const { body } = await submit().expect(201);
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => review(body.id, "approve")),
    );
    expect(responses.map(({ status }) => status)).toEqual(Array(10).fill(200));
    expect(new Set(responses.map((response) => response.body.washroomId)).size).toBe(1);
    expect(await prisma.washroom.count({ where: { buildingId } })).toBe(1);
  });

  it("lets only one of approve and reject win", async () => {
    const { body } = await submit().expect(201);
    const [approve, reject] = await Promise.all([
      review(body.id, "approve"),
      review(body.id, "reject"),
    ]);
    expect([approve!.status, reject!.status].sort()).toEqual([200, 409]);
    expect(await prisma.washroom.count({ where: { buildingId } })).toBe(
      approve!.status === 200 ? 1 : 0,
    );
  });

  it("never publishes a rejected submission", async () => {
    const { body } = await submit().expect(201);
    await review(body.id, "reject").expect(200);
    await review(body.id, "reject").expect(200);
    await review(body.id, "approve").expect(409);
    expect(await publicMatches()).toEqual({ map: 0, search: 0, count: 0 });
    await review("nope", "approve").expect(404);
  });

  it("refuses people who aren't signed in, bad data, and unknown buildings", async () => {
    await submit(valid, "nobody").expect(401);
    await submit({ ...valid, facts: { grabBars: "unknown" } }).expect(400);
    await submit({ ...valid, facts: { shower: "yes" } }).expect(400);
    await submit({ ...valid, genderType: "" }).expect(400);
    await submit({ ...valid, status: "approved" }).expect(400);
    await request(app)
      .post("/api/buildings/nope/submissions")
      .set(...as("student"))
      .send(valid)
      .expect(404);
    expect(await prisma.washroomSubmission.count({ where: { buildingId } })).toBe(0);
  });

  it("stops at 10 submissions a day, even in parallel", async () => {
    const responses = await Promise.all(Array.from({ length: 15 }, () => submit()));
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(10);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(5);
    expect(await prisma.washroomSubmission.count({ where: { buildingId } })).toBe(10);
  });
});
