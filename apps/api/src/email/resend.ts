import type { EmailAdapter, MagicLinkEmail } from "./adapter.js";
import { magicLinkMessage } from "./message.js";

type ResendOptions = {
  apiKey: string;
  from: string;
};

/**
 * Sends sign-in links through Resend's HTTP API.
 *
 * Mail goes out from the site's own domain with SPF and DKIM, which UBC's mail
 * filter is far more likely to trust than a personal Gmail address.
 */
export function createResendEmailAdapter({ apiKey, from }: ResendOptions): EmailAdapter {
  async function send(to: string, content: { subject: string; text: string; html?: string }) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], ...content }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Resend refused the email (${response.status}): ${await reason(response)}`);
    }
  }

  return {
    sendMagicLink: (message: MagicLinkEmail) => send(message.to, magicLinkMessage(message)),
    sendNotification: ({ to, subject, text }) => send(to, { subject, text }),
  };
}

/** Resend's explanation, with addresses removed because this ends up in logs. */
async function reason(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    name?: string;
    message?: string;
  } | null;
  if (!body) return "no details given";
  return `${body.name}: ${body.message}`.replace(/[^\s@()<>]+@[^\s@()<>]+/g, "[address]");
}
