import type { EmailAdapter } from "../email/adapter.js";
import { adminEmails, type Env } from "../env.js";

const TIMEOUT_MS = 5_000;

/**
 * Emails everyone in ADMIN_EMAILS. Never throws, and never takes longer than
 * the timeout, because the thing it announces is already saved.
 *
 * Await it: a serverless instance can be frozen as soon as it responds, which
 * would drop an email that is still being sent.
 */
export async function notifyAdmins(
  email: EmailAdapter,
  env: Env,
  message: { subject: string; text: string },
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), TIMEOUT_MS);
  });

  // One email each, so admins' addresses aren't shown to one another.
  const sends = [...adminEmails(env)].map(async (to) => {
    try {
      await Promise.race([email.sendNotification?.({ to, ...message }), timeout]);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // Mail servers quote addresses in their errors; keep those out of logs.
      console.error(
        `[email] Couldn't notify an admin: ${reason.replace(/[^\s@()<>]+@[^\s@()<>]+/g, "[address]")}`,
      );
    }
  });

  // Also handles the timeout's rejection when there is nobody to notify.
  timeout.catch(() => undefined);
  await Promise.all(sends);
  clearTimeout(timer);
}
