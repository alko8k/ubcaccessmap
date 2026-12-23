type Provenance = { lastVerifiedAt?: string | null; reportedAt?: string | null };

/*
 * Month and year only, because sources say things like "March 2026". Formatted
 * in UTC: the dates are stored as midnight UTC on the 1st, which is still the
 * previous month in Vancouver.
 */
const monthYear = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function format(date: string) {
  return monthYear.format(new Date(date)).replace(".", "");
}

/** Says how far a fact can be trusted, never more than its dates support. */
export function verificationLabel({ lastVerifiedAt, reportedAt }: Provenance): string {
  if (lastVerifiedAt) {
    return `verified ${format(lastVerifiedAt)}`;
  }
  return reportedAt ? `reported ${format(reportedAt)}, not yet verified` : "not yet verified";
}
