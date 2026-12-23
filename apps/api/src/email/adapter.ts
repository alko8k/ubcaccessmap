export type MagicLinkEmail = {
  to: string;
  verifyUrl: string;
};

export type NotificationEmail = {
  to: string;
  subject: string;
  text: string;
};

export type EmailAdapter = {
  sendMagicLink(email: MagicLinkEmail): Promise<void>;
  /** Plain text only, because the text can include what users wrote. */
  sendNotification?(email: NotificationEmail): Promise<void>;
  getLatestMagicLink?(to: string): string | undefined;
};
