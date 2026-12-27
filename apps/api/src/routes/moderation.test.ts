import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { hashSecret } from "../auth/crypto.js";
import { loadEnv } from "../env.js";

const secret = "test-session-secret";
const run = randomUUID();
const env = loadEnv({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  SESSION_SECRET: secret,
  ADMIN_EMAILS: `admin@${run},two@${run}`,
});

const reported = {
  values: { grabBars: "no" },
  source: "Community report, December 2026",
  basis: "reported",
  date: "2026-12-01",
  confidence: "medium",
};

describe("admin endpoints", () => {
  // Anything but a session lookup throws, so a request that gets past the
  // guard can't pass for a refused one.
  function appFor(name: "student" | "admin" | null) {
    const user = { id: "u1", displayName: "Test", email: `${name}@${run}`, emailDomain: run };
    return createApp({
      prisma: {
        session: {
          findUnique: async () =>
            name && { expiresAt: new Date(Date.now() + 60_000), user },
        },
      } as never,
      email: { sendMagicLink: vi.fn() },
      env,
    });
  }

  const endpoints = [
    ["get", "/api/admin/reports"],
    ["patch", "/api/admin/reports/r1"],
    ["patch", "/api/admin/washrooms/w1"],
    ["get", "/api/admin/submissions"],
    ["post", "/api/admin/submissions/s1/approve"],
    ["post", "/api/admin/submissions/s1/reject"],
  ] as const;

  it.each(endpoints)("refuses %s %s to everyone but admins", async (method, path) => {
    const send = (name: "student" | null) =>
      request(appFor(name))[method](path).set("Cookie", "uam_session=token").send({ name: "New" });
    expect((await send(null)).status).toBe(401);
    expect((await send("student")).status).toBe(403);
  });

  it.each([
    ["nothing to change", { reportId: "r1" }],
    ["a misspelled field", { nmae: "Level 2" }],
    ["a verified unknown", { facts: { ...reported, basis: "verified", values: { grabBars: "unknown" } } }],
    ["high confidence in an unchecked fact", { facts: { ...reported, confidence: "high" } }],
    ["a future date", { facts: { ...reported, date: "2999-01-01" } }],
    ["a date that doesn't exist", { facts: { ...reported, date: "2026-02-30" } }],
    ["a missing source", { facts: { ...reported, source: "  " } }],
    ["a fact that doesn't exist", { facts: { ...reported, values: { shower: "yes" } } }],
  ])("refuses %s", async (_name, body) => {
    const response = await request(appFor("admin"))
      .patch("/api/admin/washrooms/w1")
      .set("Cookie", "uam_session=token")
      .send(body);
    expect(response.status).toBe(400);
  });
});

/*
 * Needs a real, migrated, disposable database:
 *   TEST_DATABASE_URL=postgresql://... npm test --workspace=api
 */
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("moderation against Postgres", () => {
  const prisma = databaseUrl
    ? new PrismaClient({ datasourceUrl: databaseUrl })
    : (undefined as never);
  const sendNotification = vi.fn();
  const app = createApp({ prisma, email: { sendMagicLink: vi.fn(), sendNotification }, env });
  let washroomId: string;
  let adminId: string;

  async function signIn(name: string) {
    const user = await prisma.user.create({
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
    return user.id;
  }

  const as = (name: string) => ["Cookie", `uam_session=${name}-${run}`] as const;
  const edit = (body: object, id = washroomId) =>
    request(app).patch(`/api/admin/washrooms/${id}`).set(...as("admin")).send(body);
  const sendReport = () =>
    request(app)
      .post(`/api/washrooms/${washroomId}/reports`)
      .set(...as("student"))
      .send({ type: "incorrect_access", message: "There are no grab bars." });
  const facts = async () => {
    const { body } = await request(app).get(`/api/washrooms/${washroomId}`);
    return Object.fromEntries(body.attributes.map(({ key, ...fact }: { key: string }) => [key, fact]));
  };

  beforeEach(async () => {
    sendNotification.mockReset();
    adminId = await signIn("admin");
    await signIn("student");
    const building = await prisma.building.create({
      data: {
        sourceId: `test-${run}`,
        name: "Test Hall",
        centroidLat: 0,
        centroidLng: 0,
        footprint: {},
        washrooms: {
          create: {
            name: "Level 1",
            floor: "1",
            directions: "Left",
            genderType: "all_gender",
            hours: "Daytime",
            attributes: {
              create: ["accessibleStall", "grabBars"].map((key) => ({
                key,
                value: "yes" as const,
                source: "Walkthrough",
                confidence: "medium" as const,
                lastVerifiedAt: new Date("2026-03-01T00:00:00.000Z"),
              })),
            },
          },
        },
      },
      include: { washrooms: true },
    });
    washroomId = building.washrooms[0]!.id;
  });

  afterEach(async () => {
    await prisma.building.deleteMany({ where: { sourceId: `test-${run}` } });
    await prisma.user.deleteMany({ where: { emailDomain: run } });
  });

  afterAll(() => prisma.$disconnect());

  it("keeps the step-free fact the same for the building, its washrooms, and the filter", async () => {
    const { buildingId } = await prisma.washroom.findUniqueOrThrow({ where: { id: washroomId } });
    await prisma.building.update({ where: { id: buildingId }, data: { stepFreeAccess: "yes" } });
    const row = { key: "stepFreeBuildingAccess", value: "unknown" as const, source: "UBC", confidence: "low" as const };
    await prisma.washroomAttribute.create({ data: { ...row, washroomId } });
    const other = await prisma.washroom.create({
      data: {
        buildingId, name: "Level 2", floor: "2", directions: "", genderType: "mens",
        attributes: { create: row },
      },
    });
    const stepFree = async () => {
      const { body } = await request(app).get(
        "/api/map?west=-1&south=-1&east=1&north=1&stepFreeBuildingAccess=yes",
      );
      return body.washrooms.map(({ id }: { id: string }) => id);
    };

    expect(await stepFree()).toEqual([washroomId, other.id]);
    expect((await facts()).stepFreeBuildingAccess).toMatchObject({
      value: "yes",
      source: "Building record",
      lastVerifiedAt: null,
    });

    const response = await edit({ facts: { ...reported, values: { stepFreeBuildingAccess: "no" } } });
    expect(response.body.changed).toEqual(["stepFreeBuildingAccess"]);
    expect(await stepFree()).toEqual([]);
    const { body } = await request(app).get(`/api/washrooms/${other.id}`);
    expect(body.buildingStepFreeAccess).toBe("no");
    expect(body.attributes[0]).toMatchObject({ value: "no", source: reported.source });
  });

  it("corrects a washroom from a report, closes the report, and records the change", async () => {
    const reportId = (await sendReport()).body.id as string;

    const response = await edit({ name: "Level 1 east", hours: "", facts: reported, reportId });
    expect(response.status).toBe(200);
    expect(response.body.changed).toEqual(["name", "hours", "grabBars"]);

    expect(await prisma.washroom.findUnique({ where: { id: washroomId } })).toMatchObject({
      name: "Level 1 east",
      hours: null,
      floor: "1",
      directions: "Left",
    });
    expect(await facts()).toEqual({
      accessibleStall: {
        value: "yes",
        source: "Walkthrough",
        confidence: "medium",
        lastVerifiedAt: "2026-03-01T00:00:00.000Z",
        reportedAt: null,
      },
      // A report replaces the old verification date as well as the value.
      grabBars: {
        value: "no",
        source: "Community report, December 2026",
        confidence: "medium",
        lastVerifiedAt: null,
        reportedAt: "2026-12-01T00:00:00.000Z",
      },
    });

    const report = await prisma.report.findUniqueOrThrow({
      where: { id: reportId },
      include: { edits: true },
    });
    expect(report.status).toBe("reviewed");
    expect(report.reviewedAt).not.toBeNull();
    expect(report.edits).toHaveLength(1);
    expect(report.edits[0]).toMatchObject({
      editorId: adminId,
      changes: {
        name: { from: "Level 1", to: "Level 1 east" },
        grabBars: {
          from: { value: "yes", lastVerifiedAt: "2026-03-01T00:00:00.000Z" },
          to: { value: "no", lastVerifiedAt: null },
        },
      },
    });
  });

  it("records a fact checked on site as verified, and adds one that was missing", async () => {
    await edit({
      facts: { ...reported, values: { transferSpace: "yes" }, basis: "verified", confidence: "high" },
    }).expect(200);
    expect((await facts()).transferSpace).toMatchObject({
      value: "yes",
      confidence: "high",
      lastVerifiedAt: "2026-12-01T00:00:00.000Z",
      reportedAt: null,
    });
  });

  it("changes nothing when the report belongs to another washroom", async () => {
    await edit({ name: "Changed", reportId: "nope" }).expect(400);
    await edit({ name: "Changed" }, "nope").expect(404);
    const washroom = await prisma.washroom.findUnique({ where: { id: washroomId } });
    expect(washroom?.name).toBe("Level 1");
    expect(await prisma.washroomEdit.count({ where: { washroomId } })).toBe(0);
  });

  it("answers 404 for a report that doesn't exist", async () => {
    const response = await request(app)
      .patch("/api/admin/reports/nope")
      .set(...as("admin"))
      .send({ status: "reviewed" });
    expect(response.status).toBe(404);
  });

  it("emails each admin about a new report, without saying who sent it", async () => {
    await sendReport().expect(201);
    expect(sendNotification.mock.calls.map(([message]) => message.to)).toEqual([
      `admin@${run}`,
      `two@${run}`,
    ]);
    const { subject, text } = sendNotification.mock.calls[0]![0];
    expect(subject).toBe("New report: Test Hall");
    expect(text).toContain("There are no grab bars.");
    expect(text).toContain(`${env.WEB_ORIGIN}/moderate`);
    expect(text).not.toContain("student");
  });

  it("still saves the report when the email fails, and keeps addresses out of the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    sendNotification.mockRejectedValue(new Error("550 no such user two@ubc.ca"));
    await sendReport().expect(201);
    expect(await prisma.report.count({ where: { washroomId } })).toBe(1);
    expect(log.mock.calls.flat().join()).toContain("550 no such user [address]");
    expect(log.mock.calls.flat().join()).not.toContain("two@ubc.ca");
    log.mockRestore();
  });
});
