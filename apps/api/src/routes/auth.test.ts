import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createMemoryEmailAdapter } from "../email/memory.js";
import type { Env } from "../env.js";

const env: Env = {
  NODE_ENV: "test",
  PORT: 4000,
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  WEB_ORIGIN: "http://localhost:5173",
  API_ORIGIN: "http://localhost:4000",
  SESSION_SECRET: "test-session-secret",
  ADMIN_EMAILS: "",
  SMTP_HOST: "smtp.gmail.com",
  SMTP_PORT: 465,
  COOKIE_SECURE: false,
};

type Row = Record<string, unknown>;

/** Just enough of Prisma for sign-in: tokens, users and sessions in memory. */
function fakePrisma() {
  const tokens: Row[] = [];
  const users: Row[] = [];
  const sessions: Row[] = [];
  let id = 0;
  const nextId = () => `id${++id}`;

  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, value]) => {
      if (value === null) return row[key] === null || row[key] === undefined;
      if (value && typeof value === "object" && "gt" in (value as Row)) {
        return (row[key] as Date) > ((value as Row).gt as Date);
      }
      return row[key] === value;
    });

  return {
    tokens,
    sessions,
    magicLinkToken: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: nextId(), usedAt: null, codeAttempts: 0, createdAt: new Date(Date.now() + id), ...data };
        tokens.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: Row }) => tokens.find((row) => matches(row, where)) ?? null,
      findFirst: async ({ where }: { where: Row }) =>
        tokens
          .filter((row) => matches(row, where))
          .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime())[0] ?? null,
      update: async ({ where, data }: { where: Row; data: Row }) => {
        const row = tokens.find((item) => item.id === where.id)!;
        Object.assign(row, data);
        return row;
      },
    },
    user: {
      upsert: async ({ where, create }: { where: Row; create: Row }) => {
        const existing = users.find((row) => row.email === where.email);
        if (existing) return existing;
        const row = { id: nextId(), ...create };
        users.push(row);
        return row;
      },
    },
    session: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: nextId(), ...data };
        sessions.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: Row }) => {
        const session = sessions.find((row) => row.tokenHash === where.tokenHash);
        if (!session) return null;
        return { ...session, user: users.find((row) => row.id === session.userId) };
      },
      deleteMany: async ({ where }: { where: Row }) => {
        const before = sessions.length;
        for (let i = sessions.length - 1; i >= 0; i -= 1) {
          if (sessions[i]!.tokenHash === where.tokenHash) sessions.splice(i, 1);
        }
        return { count: before - sessions.length };
      },
    },
  };
}

const EMAIL = "someone@student.ubc.ca";

describe("sign-in by code (iOS app)", () => {
  let prisma: ReturnType<typeof fakePrisma>;
  let email: ReturnType<typeof createMemoryEmailAdapter>;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    prisma = fakePrisma();
    email = createMemoryEmailAdapter();
    app = createApp({ prisma: prisma as never, email, env });
  });

  async function requestCode() {
    const response = await request(app).post("/api/auth/request-link").send({ email: EMAIL });
    expect(response.status).toBe(200);
    const code = email.getLatestCode?.(EMAIL);
    expect(code).toMatch(/^\d{6}$/);
    return code!;
  }

  it("signs in with the emailed code and gives the app its token", async () => {
    const code = await requestCode();

    const response = await request(app)
      .post("/api/auth/verify")
      .send({ email: EMAIL, code, client: "ios" });

    expect(response.status).toBe(200);
    expect(response.body.user.emailDomain).toBe("student.ubc.ca");
    expect(typeof response.body.sessionToken).toBe("string");

    // The token works as a Bearer header.
    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${response.body.sessionToken}`);
    expect(me.body.user?.id).toBe(response.body.user.id);
  });

  it("never puts the token in the body for the website", async () => {
    const code = await requestCode();
    const response = await request(app).post("/api/auth/verify").send({ email: EMAIL, code });
    expect(response.status).toBe(200);
    expect(response.body.sessionToken).toBeUndefined();
    expect(response.headers["set-cookie"]?.[0]).toMatch(/uam_session=/);
  });

  it("rejects a wrong code and locks the code after five tries", async () => {
    const code = await requestCode();
    const wrong = code === "000000" ? "111111" : "000000";

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app).post("/api/auth/verify").send({ email: EMAIL, code: wrong });
      expect(response.status).toBe(401);
      expect(response.body.error).toMatch(/doesn’t match/);
    }
    const fifth = await request(app).post("/api/auth/verify").send({ email: EMAIL, code: wrong });
    expect(fifth.status).toBe(401);
    expect(fifth.body.error).toMatch(/Too many wrong codes/);

    // Even the right code no longer works.
    const right = await request(app).post("/api/auth/verify").send({ email: EMAIL, code });
    expect(right.status).toBe(401);
    expect(right.body.error).toMatch(/expired/);
  });

  it("rejects an expired code", async () => {
    const code = await requestCode();
    prisma.tokens[0]!.expiresAt = new Date(Date.now() - 1000);
    const response = await request(app).post("/api/auth/verify").send({ email: EMAIL, code });
    expect(response.status).toBe(401);
  });

  it("only accepts the code for the address it was sent to", async () => {
    const code = await requestCode();
    const response = await request(app)
      .post("/api/auth/verify")
      .send({ email: "other@student.ubc.ca", code });
    expect(response.status).toBe(401);
  });

  it("logs out a Bearer session", async () => {
    const code = await requestCode();
    const signedIn = await request(app).post("/api/auth/verify").send({ email: EMAIL, code, client: "ios" });
    const bearer = `Bearer ${signedIn.body.sessionToken}`;

    const logout = await request(app).post("/api/auth/logout").set("Authorization", bearer);
    expect(logout.status).toBe(200);
    expect(prisma.sessions).toHaveLength(0);

    const me = await request(app).get("/api/auth/me").set("Authorization", bearer);
    expect(me.body.user).toBeNull();
  });

  it("still signs in with the emailed link", async () => {
    await requestCode();
    const url = new URL(email.getLatestMagicLink!(EMAIL)!);
    const token = url.searchParams.get("token");
    const response = await request(app).post("/api/auth/verify").send({ token });
    expect(response.status).toBe(200);
    expect(response.body.sessionToken).toBeUndefined();
  });
});
