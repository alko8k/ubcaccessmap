import { describe, expect, it } from "vitest";
import { createEmailAdapter, createLazyEmailAdapter } from "./factory.js";
import type { Env } from "../env.js";

const productionEnvWithoutEmail: Env = {
  NODE_ENV: "production",
  PORT: 4000,
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  WEB_ORIGIN: "https://example.com",
  API_ORIGIN: "https://example.com",
  SESSION_SECRET: "test-session-secret",
  ADMIN_EMAILS: "",
  COOKIE_SECURE: true,
};

describe("email adapter construction in production without an email provider", () => {
  it("throws eagerly, which is why the long-running server fails fast", () => {
    expect(() => createEmailAdapter(productionEnvWithoutEmail)).toThrow(/RESEND_API_KEY/);
  });

  it("does not throw when built lazily, so public routes keep serving", () => {
    expect(() => createLazyEmailAdapter(productionEnvWithoutEmail)).not.toThrow();
  });

  it("still fails loudly on the request that actually needs email", () => {
    const adapter = createLazyEmailAdapter(productionEnvWithoutEmail);
    expect(() =>
      adapter.sendMagicLink({ to: "someone@student.ubc.ca", verifyUrl: "https://example.com/v" }),
    ).toThrow(/RESEND_API_KEY/);
  });
});
