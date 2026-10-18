export type MagicLinkEmail = {
  to: string;
  verifyUrl: string;
  /** The same sign-in as a 6-digit code, for the iOS app. */
  code: string;
};

export type EmailAdapter = {
  sendMagicLink(email: MagicLinkEmail): Promise<void>;
  getLatestMagicLink?(to: string): string | undefined;
  getLatestCode?(to: string): string | undefined;
};
