import type { EmailAdapter, MagicLinkEmail } from "./adapter.js";

export function createMemoryEmailAdapter(): EmailAdapter {
  const latest = new Map<string, string>();
  const latestCodes = new Map<string, string>();

  return {
    async sendMagicLink(email: MagicLinkEmail) {
      latest.set(email.to.toLowerCase(), email.verifyUrl);
      latestCodes.set(email.to.toLowerCase(), email.code);
      console.info(`[email:memory] magic link for ${email.to}: ${email.verifyUrl} (code ${email.code})`);
    },
    getLatestMagicLink(to: string) {
      return latest.get(to.toLowerCase());
    },
    getLatestCode(to: string) {
      return latestCodes.get(to.toLowerCase());
    },
  };
}
