import nodemailer from "nodemailer";
import type { EmailAdapter, MagicLinkEmail } from "./adapter.js";
import { magicLinkMessage } from "./message.js";

type SmtpOptions = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
};

/**
 * Sends sign-in links over SMTP.
 *
 * Configured for Gmail by default, which needs an App Password rather than the
 * account password (Google blocks plain password auth). Gmail also caps sending
 * at roughly 500 messages a day. Production uses Resend instead (see resend.ts)
 * so that mail comes from the site's own domain.
 */
export function createSmtpEmailAdapter(options: SmtpOptions): EmailAdapter {
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: options.port === 465,
    auth: { user: options.user, pass: options.pass },
  });

  return {
    async sendMagicLink(message: MagicLinkEmail) {
      await transporter.sendMail({
        from: options.from,
        to: message.to,
        ...magicLinkMessage(message),
      });
    },
    async sendNotification({ to, subject, text }) {
      await transporter.sendMail({ from: options.from, to, subject, text });
    },
  };
}
