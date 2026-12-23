import type { MagicLinkEmail } from "./adapter.js";

/** The sign-in email itself, shared by every adapter that really sends mail. */
export function magicLinkMessage({ verifyUrl }: MagicLinkEmail) {
  return {
    subject: "Your UBC Access Map sign-in link",
    text: [
      "Here is your sign-in link for UBC Access Map:",
      "",
      verifyUrl,
      "",
      "The link works once and expires in 15 minutes.",
      "If you did not request it, you can ignore this email — no account is created until the link is used.",
    ].join("\n"),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#16181a">',
      "<p>Here is your sign-in link for UBC Access Map:</p>",
      `<p><a href="${verifyUrl}" style="display:inline-block;padding:10px 16px;background:#6d4aa8;color:#fff;border-radius:4px;text-decoration:none">Sign in</a></p>`,
      '<p style="color:#5c6469;font-size:13px">The link works once and expires in 15 minutes.</p>',
      '<p style="color:#5c6469;font-size:13px">If you did not request it, you can ignore this email — no account is created until the link is used.</p>',
      `<p style="color:#8b9297;font-size:12px;word-break:break-all">${verifyUrl}</p>`,
      "</div>",
    ].join(""),
  };
}
