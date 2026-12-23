import { PrismaClient } from "@prisma/client";
import { serverlessDatabaseUrl } from "./databaseUrl.js";

/*
 * One client per process, reused across invocations.
 *
 * On serverless a warm instance handles many requests, and constructing a
 * client per invocation would open a new connection each time. Stashing it on
 * globalThis also survives module reloads in development.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Vercel sets VERCEL. Elsewhere there is one long-lived process, and Prisma
// reads DATABASE_URL as it is.
const datasourceUrl =
  process.env.VERCEL && process.env.DATABASE_URL
    ? serverlessDatabaseUrl(process.env.DATABASE_URL)
    : undefined;

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
