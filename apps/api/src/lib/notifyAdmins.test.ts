import { afterEach, expect, it, vi } from "vitest";
import { loadEnv } from "../env.js";
import { notifyAdmins } from "./notifyAdmins.js";

const env = loadEnv({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  SESSION_SECRET: "test-session-secret",
  ADMIN_EMAILS: "one@ubc.ca,two@ubc.ca",
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("gives up on a mail server that never answers", async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const email = {
    sendMagicLink: vi.fn(),
    sendNotification: () => new Promise<void>(() => undefined),
  };

  const done = notifyAdmins(email, env, { subject: "New report", text: "" });
  await vi.advanceTimersByTimeAsync(5_000);
  await done;
  expect(log).toHaveBeenCalledTimes(2);
});
