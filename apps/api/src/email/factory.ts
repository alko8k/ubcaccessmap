import type { Env } from "../env.js";
import type { EmailAdapter } from "./adapter.js";
import { createMemoryEmailAdapter } from "./memory.js";
import { createResendEmailAdapter } from "./resend.js";

/** Resend only accepts senders on a domain verified in the Resend dashboard. */
const DEFAULT_RESEND_FROM = "UBC Access Map <noreply@ubcaccessmap.xyz>";

export function isEmailConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY);
}

/**
 * Picks the email adapter for the current environment.
 *
 * Falls back to the in-memory adapter when Resend has no key, so the app
 * still runs offline and in tests. That adapter logs the link instead of
 * sending it, which is only acceptable outside production — a deployed app
 * that quietly logs sign-in links is a broken login that looks healthy.
 *
 * Shared by the long-running server and the serverless entry point.
 */
export function createEmailAdapter(env: Env): EmailAdapter {
  if (env.RESEND_API_KEY) {
    const from = env.EMAIL_FROM || DEFAULT_RESEND_FROM;
    console.info(`[email] Sending sign-in links via Resend as ${from}.`);
    return createResendEmailAdapter({ apiKey: env.RESEND_API_KEY, from });
  }

  if (env.NODE_ENV === "production") {
    throw new Error(
      "RESEND_API_KEY is required in production: refusing to start with an email adapter that cannot send.",
    );
  }
  console.warn("[email] No email provider is configured. Sign-in links will be logged, not sent.");
  return createMemoryEmailAdapter();
}

/**
 * Defers adapter construction until the first send.
 *
 * The serverless entry builds its dependencies at module scope, so an eager
 * createEmailAdapter throws during cold start and takes the whole function
 * down with it — including /api/map and /api/health, which are
 * public, read-only, and have nothing to do with email. Deferring keeps those
 * serving while an unconfigured provider still fails loudly, on the sign-in
 * request that actually needs it.
 *
 * The long-running server keeps the eager check: there, failing at boot is the
 * right behaviour, because a process that starts is assumed to be healthy.
 */
export function createLazyEmailAdapter(env: Env): EmailAdapter {
  let adapter: EmailAdapter | undefined;
  const resolve = () => (adapter ??= createEmailAdapter(env));

  return {
    sendMagicLink: (message) => resolve().sendMagicLink(message),
    sendNotification: async (message) => resolve().sendNotification?.(message),
    getLatestMagicLink: (to) => resolve().getLatestMagicLink?.(to),
  };
}
