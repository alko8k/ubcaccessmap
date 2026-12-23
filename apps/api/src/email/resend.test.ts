import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmailAdapter } from "./factory.js";
import type { Env } from "../env.js";

const env: Env = {
  NODE_ENV: "production",
  PORT: 4000,
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  WEB_ORIGIN: "https://example.com",
  API_ORIGIN: "https://example.com",
  SESSION_SECRET: "test-session-secret",
  ADMIN_EMAILS: "",
  SMTP_HOST: "smtp.gmail.com",
  SMTP_PORT: 465,
  RESEND_API_KEY: "re_test_key",
  COOKIE_SECURE: true,
};

const message = {
  to: "someone@student.ubc.ca",
  verifyUrl: "https://example.com/auth/verify?token=abc",
};

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("sending sign-in links through Resend", () => {
  it("posts the link from the site's own domain, using the API key", async () => {
    const fetchMock = stubFetch(Response.json({ id: "email-id" }));

    await createEmailAdapter(env).sendMagicLink(message);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer re_test_key");

    const body = JSON.parse(String(init?.body));
    expect(body.from).toBe("UBC Access Map <noreply@ubcaccessmap.xyz>");
    expect(body.to).toEqual([message.to]);
    expect(body.text).toContain(message.verifyUrl);
    expect(body.html).toContain(message.verifyUrl);
  });

  it("is preferred over SMTP, and never reuses the SMTP sender address", async () => {
    const fetchMock = stubFetch(Response.json({ id: "email-id" }));

    await createEmailAdapter({
      ...env,
      SMTP_USER: "someone@gmail.com",
      SMTP_PASS: "app-password",
      SMTP_FROM: "UBC Access Map <someone@gmail.com>",
    }).sendMagicLink(message);

    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body.from).toBe("UBC Access Map <noreply@ubcaccessmap.xyz>");
  });

  it("uses EMAIL_FROM when it is set", async () => {
    const fetchMock = stubFetch(Response.json({ id: "email-id" }));

    await createEmailAdapter({ ...env, EMAIL_FROM: "Map <hi@example.com>" }).sendMagicLink(message);

    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body)).from).toBe("Map <hi@example.com>");
  });

  it("fails with Resend's reason, without logging a student's address", async () => {
    stubFetch(
      Response.json(
        { name: "validation_error", message: `Domain not verified; cannot send to ${message.to}` },
        { status: 403 },
      ),
    );

    const error: Error = await createEmailAdapter(env)
      .sendMagicLink(message)
      .then(() => expect.unreachable(), (reason) => reason);

    expect(error.message).toMatch(/403.*validation_error.*Domain not verified/);
    expect(error.message).not.toContain(message.to);
  });

  it("sends notifications as plain text, so what users write is never read as HTML", async () => {
    const fetchMock = stubFetch(Response.json({ id: "email-id" }));

    await createEmailAdapter(env).sendNotification!({ to: "a@ubc.ca", subject: "Hi", text: "<b>" });

    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      from: "UBC Access Map <noreply@ubcaccessmap.xyz>",
      to: ["a@ubc.ca"],
      subject: "Hi",
      text: "<b>",
    });
  });

  it("still fails when the error body is not JSON", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 502 }));

    await expect(createEmailAdapter(env).sendMagicLink(message)).rejects.toThrow(/502/);
  });
});
