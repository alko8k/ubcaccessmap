import { createHmac } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { tooManyRequests } from "../errors.js";

export type RateLimiterOptions = {
  prisma: Pick<PrismaClient, "$queryRaw">;
  /** Keys the HMAC, so the table never holds a raw email, IP, or user id. */
  secret: string;
  /** Separates this limiter's counts from every other limiter's. */
  name: string;
  windowMs: number;
  max: number;
  /** Shown to the user when they are over the limit. */
  message?: string;
};

/*
 * Fixed-window limiter with its counts in Postgres, so every serverless
 * instance shares them. Await the returned function before doing the work it
 * guards; it throws a 429 once `key` has been used `max` times in the window.
 *
 * Counting is one upsert. Postgres locks the row for it, so parallel requests
 * each get a different count and none can slip past. A single statement also
 * needs no session state, so it is safe through a transaction pooler. The
 * window is timed by the database clock, not the instances' clocks.
 *
 * It fails closed: if the query fails, the error propagates and the request is
 * refused with a 500. Everything guarded needs the same database anyway, and
 * letting sign-in through uncounted would expose people's inboxes.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const { prisma, secret, name, windowMs, max, message } = options;

  return async function consume(key: string): Promise<void> {
    const digest = createHmac("sha256", secret).update(`${name}:${key}`).digest("hex");
    const bucketKey = `${name}:${digest}`;

    // Refused attempts don't extend the window, and the count stops at max + 1.
    const [bucket] = await prisma.$queryRaw<Array<{ count: number }>>`
      INSERT INTO "RateLimitBucket" AS b ("key", "count", "resetAt")
      VALUES (${bucketKey}, 1, now() + ${windowMs}::int * interval '1 millisecond')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN b."resetAt" <= now() THEN 1
          ELSE LEAST(b."count" + 1, ${max}::int + 1)
        END,
        "resetAt" = CASE
          WHEN b."resetAt" <= now() THEN EXCLUDED."resetAt"
          ELSE b."resetAt"
        END
      RETURNING "count"
    `;

    if (!bucket) {
      throw new Error(`Rate limiter "${name}" returned no count.`);
    }

    if (bucket.count > max) {
      throw tooManyRequests(message);
    }
  };
}
